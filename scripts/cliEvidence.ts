/**
 * scripts/cliEvidence.ts
 *
 * Subcommand `gripm evidence [<ID> | --base <ref> | --diff] [--repo <path>] [--json]` (DEV-425).
 * Supports both task-bound evidence and taskless diff evidence (works without backlog/tasks/).
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { BacklogService } from '../server/services/backlogService.ts';
import { getTaskEvidence } from '../server/services/evidenceService.ts';
import { scanCodebase } from '../server/services/auditService.ts';
import { resolveProjectIdentity } from './registryConfig.js';
import { printEvidenceHelp } from './cliHelpAgent.js';
import type { ProjectMeta } from '../server/types.ts';
import type { EvidenceGitFileStat } from '../src/types/evidence.ts';

const GIT_TIMEOUT_MS = 5_000;
const MAX_DIFF_BYTES = 24 * 1024;
const MAX_DIFF_LINES = 300;

function runGit(repoPath: string, gitArgs: string[]): string | null {
  try {
    return execFileSync('git', gitArgs, {
      cwd: repoPath,
      encoding: 'utf8',
      timeout: GIT_TIMEOUT_MS,
      maxBuffer: 4 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: '0',
        GIT_ASKPASS: 'echo',
        GIT_PAGER: 'cat'
      }
    });
  } catch {
    return null;
  }
}

function getFlagValue(args: string[], flags: string[]): string | undefined {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    for (const flag of flags) {
      if (arg === flag && args[i + 1] && !args[i + 1].startsWith('-')) {
        return args[i + 1];
      }
      if (arg.startsWith(`${flag}=`)) {
        return arg.slice(flag.length + 1);
      }
    }
  }
  return undefined;
}

function getPositionalArgs(args: string[], valueFlags: Set<string>): string[] {
  const out: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (valueFlags.has(arg)) {
      i++;
      continue;
    }
    if (!arg.startsWith('-')) {
      out.push(arg);
    }
  }
  return out;
}

function parseNumstat(raw: string | null, map: Map<string, EvidenceGitFileStat>): void {
  if (!raw) return;
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = line.split('\t');
    if (parts.length < 3) continue;
    const ins = parts[0] === '-' ? 0 : Number.parseInt(parts[0], 10) || 0;
    const del = parts[1] === '-' ? 0 : Number.parseInt(parts[1], 10) || 0;
    const filePath = parts.slice(2).join('\t').trim();
    if (!filePath) continue;
    const existing = map.get(filePath);
    if (existing) {
      existing.insertions += ins;
      existing.deletions += del;
    } else {
      map.set(filePath, { path: filePath, status: 'modified', insertions: ins, deletions: del });
    }
  }
}

function mapStatusCode(xy: string): EvidenceGitFileStat['status'] {
  if (xy === '??') return 'untracked';
  if (xy.includes('R')) return 'renamed';
  if (xy.includes('D')) return 'deleted';
  if (xy.includes('A')) return 'added';
  return 'modified';
}

function capDiff(raw: string): { snippet: string; truncated: boolean } {
  if (!raw) return { snippet: '', truncated: false };
  let truncated = false;
  let text = raw;
  const lines = text.split(/\r?\n/);
  if (lines.length > MAX_DIFF_LINES) {
    text = lines.slice(0, MAX_DIFF_LINES).join('\n');
    truncated = true;
  }
  if (Buffer.byteLength(text, 'utf8') > MAX_DIFF_BYTES) {
    text = Buffer.from(text, 'utf8').subarray(0, MAX_DIFF_BYTES).toString('utf8');
    truncated = true;
  }
  return { snippet: text, truncated };
}

function refExists(repoPath: string, ref: string): boolean {
  return runGit(repoPath, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]) !== null;
}

function resolveDefaultBaseRef(repoPath: string): string | null {
  for (const candidate of ['main', 'master', 'HEAD']) {
    if (refExists(repoPath, candidate)) return candidate;
  }
  return null;
}

async function collectHealthSummary(repoPath: string) {
  try {
    const report = await scanCodebase(repoPath);
    return {
      score: report.score,
      totalFilesScanned: report.summary.totalFilesScanned,
      locViolationsCount: report.summary.locViolationsCount,
      suppressionsCount: report.summary.suppressionsCount,
      todosCount: report.summary.todosCount,
      testFramework: report.summary.testFramework
    };
  } catch {
    return null;
  }
}

export async function collectTasklessEvidence(repoPath: string, explicitBase?: string) {
  const resolvedRepo = path.resolve(repoPath);
  const inside = runGit(resolvedRepo, ['rev-parse', '--is-inside-work-tree']);
  if (!inside || inside.trim() !== 'true') {
    throw new Error(`Directory is not a git repository: ${resolvedRepo}`);
  }

  let baseRef: string | null = null;
  if (explicitBase) {
    if (!refExists(resolvedRepo, explicitBase)) {
      throw new Error(`Base git ref '${explicitBase}' does not exist in ${resolvedRepo}.`);
    }
    baseRef = explicitBase;
  } else {
    baseRef = resolveDefaultBaseRef(resolvedRepo);
  }

  const branch =
    runGit(resolvedRepo, ['rev-parse', '--abbrev-ref', 'HEAD'])?.trim() ||
    runGit(resolvedRepo, ['symbolic-ref', '--short', 'HEAD'])?.trim() ||
    null;

  const fileMap = new Map<string, EvidenceGitFileStat>();
  if (baseRef && baseRef !== 'HEAD') {
    parseNumstat(runGit(resolvedRepo, ['diff', '--numstat', `${baseRef}...HEAD`]), fileMap);
  }
  parseNumstat(runGit(resolvedRepo, ['diff', '--cached', '--numstat']), fileMap);
  parseNumstat(runGit(resolvedRepo, ['diff', '--numstat']), fileMap);

  const porcelain = runGit(resolvedRepo, ['status', '--porcelain']);
  if (porcelain) {
    for (const line of porcelain.split(/\r?\n/)) {
      if (line.length < 4) continue;
      const xy = line.slice(0, 2);
      const rawFile = line.slice(3).trim();
      const arrowIdx = rawFile.indexOf(' -> ');
      const filePath = arrowIdx !== -1 ? rawFile.slice(arrowIdx + 4) : rawFile;
      const status = mapStatusCode(xy);
      const existing = fileMap.get(filePath);
      if (existing) {
        existing.status = status;
      } else {
        fileMap.set(filePath, { path: filePath, status, insertions: 0, deletions: 0 });
      }
    }
  }

  const files = Array.from(fileMap.values()).sort((a, b) => a.path.localeCompare(b.path));
  let insertions = 0;
  let deletions = 0;
  for (const f of files) {
    insertions += f.insertions;
    deletions += f.deletions;
  }

  const parts: string[] = [];
  if (baseRef && baseRef !== 'HEAD') {
    const branchDiff = runGit(resolvedRepo, ['diff', '--no-color', `${baseRef}...HEAD`])?.trim();
    if (branchDiff) parts.push(branchDiff);
  }
  const staged = runGit(resolvedRepo, ['diff', '--cached', '--no-color'])?.trim();
  const unstaged = runGit(resolvedRepo, ['diff', '--no-color'])?.trim();
  if (staged) parts.push(staged);
  if (unstaged) parts.push(unstaged);

  const { snippet, truncated } = capDiff(parts.join('\n'));
  const health = await collectHealthSummary(resolvedRepo);

  return {
    ok: true,
    mode: 'taskless' as const,
    repoPath: resolvedRepo,
    branch,
    baseRef,
    changedFiles: files.map(f => f.path),
    diffstat: {
      totalFiles: files.length,
      insertions,
      deletions,
      files
    },
    diffSnippet: snippet,
    truncated,
    health,
    collectedAt: new Date().toISOString()
  };
}

function buildProjectMeta(repoPath: string): ProjectMeta {
  const identity = resolveProjectIdentity(repoPath);
  const hasMd = fs.existsSync(path.join(repoPath, 'backlog', 'tasks'));
  const hasJson = fs.existsSync(path.join(repoPath, '.gripm', 'backlog.json'));
  return {
    id: identity.id,
    name: identity.name,
    codePrefix: identity.codePrefix,
    repoPath,
    storageType: hasMd || !hasJson ? 'markdown' : 'json',
    backlogDir: 'backlog',
    createdAt: new Date().toISOString()
  };
}

export async function runEvidenceCommand(args: string[] = []): Promise<void> {
  if (args.includes('--help') || args.includes('-h')) {
    printEvidenceHelp();
    return;
  }

  const asJson = args.includes('--json');
  const repoArg = getFlagValue(args, ['--repo', '-r']);
  const baseArg = getFlagValue(args, ['--base']);
  const diffMode = args.includes('--diff');
  const repoPath = path.resolve(repoArg || process.cwd());
  const positionals = getPositionalArgs(args, new Set(['--repo', '-r', '--base']));
  const taskId = positionals[0] === 'evidence' ? positionals[1] : positionals[0];

  const emitError = (message: string) => {
    if (asJson) {
      console.log(JSON.stringify({ ok: false, error: message }, null, 2));
    } else {
      console.error(`  x ${message}`);
    }
    process.exitCode = 1;
  };

  try {
    if (baseArg || diffMode || !taskId) {
      const payload = await collectTasklessEvidence(repoPath, baseArg);
      if (asJson) {
        console.log(JSON.stringify(payload, null, 2));
      } else {
        console.log(`  Evidence (taskless) - branch: ${payload.branch || 'detached'}, base: ${payload.baseRef || 'working-tree'}`);
        console.log(`  Files changed: ${payload.diffstat.totalFiles} (+${payload.diffstat.insertions} / -${payload.diffstat.deletions})`);
        if (payload.health) {
          console.log(`  Health score: ${payload.health.score}/100 (LOC violations: ${payload.health.locViolationsCount})`);
        }
      }
      return;
    }

    const project = buildProjectMeta(repoPath);
    const lookup = BacklogService.getTask(project, taskId);
    const task = lookup.task;
    const claimedBy = typeof task?.claimedBy === 'string' ? task.claimedBy : null;
    const evidence = getTaskEvidence(repoPath, task.code || task.id || taskId, claimedBy);
    const health = await collectHealthSummary(repoPath);
    const acList = task.acceptanceCriteriaList || task.acceptanceCriteria || [];

    const payload = {
      ok: true,
      mode: 'task' as const,
      task: {
        id: task.code || task.id,
        title: task.title,
        status: task.status,
        priority: task.priority,
        claimedBy,
        acDone: acList.filter((a: { checked?: boolean }) => a.checked).length,
        acTotal: acList.length,
        acceptanceCriteria: acList
      },
      evidence,
      health
    };

    if (asJson) {
      console.log(JSON.stringify(payload, null, 2));
    } else {
      console.log(`  Evidence [${payload.task.id}] (${payload.task.status}) - ${payload.task.title}`);
      console.log(`  Branch: ${evidence.git.branch || 'n/a'} | Files: ${evidence.git.totalFiles} (+${evidence.git.insertions}/-${evidence.git.deletions})`);
      console.log(`  ACs: ${payload.task.acDone}/${payload.task.acTotal} | Cached gates: ${Object.keys(evidence.gates || {}).length}`);
      if (health) {
        console.log(`  Health score: ${health.score}/100`);
      }
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    emitError(message);
  }
}
