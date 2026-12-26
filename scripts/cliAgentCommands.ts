/**
 * scripts/cliAgentCommands.ts
 *
 * Agent-first JSON CLI subcommands (DEV-425):
 *   - gripm next [--status ...] [--priority ...] [--limit N] [--repo <path>] [--json]
 *   - gripm task <ID> [--repo <path>] [--json]
 *   - gripm task update <ID> [--status ...] [--priority ...] [--claim <agent>] [--check-ac <index>] [--json]
 *   - gripm check <ID> [--ac <index>] [--auto-check] [--repo <path>] [--json]
 */

import fs from 'node:fs';
import path from 'node:path';
import { BacklogService } from '../server/services/backlogService.ts';
import { AcCheckValidationError, runAcCheck } from '../server/services/acCheckRunner.ts';
import { normalizePriority, normalizeStatus } from './backlogMdParser.ts';
import { resolveProjectIdentity } from './registryConfig.js';
import { printCheckHelp, printNextHelp, printTaskHelp } from './cliHelpAgent.js';
import type { ProjectMeta } from '../server/types.ts';
import type { AcCheckSpec } from '../src/types/evidence.ts';

interface TaskAcItem {
  index: number;
  text: string;
  checked?: boolean;
  check?: AcCheckSpec;
}

interface CliTaskRecord {
  id?: string;
  code?: string;
  title?: string;
  status?: string;
  priority?: string;
  type?: string;
  milestone?: string;
  targetSprint?: string;
  claimedBy?: string;
  acceptanceCriteriaList?: TaskAcItem[];
  acceptanceCriteria?: TaskAcItem[];
}

const PRIORITY_RANK: Record<string, number> = {
  p0: 0,
  urgent: 0,
  critical: 0,
  p1: 1,
  high: 1,
  p2: 2,
  medium: 2,
  p3: 3,
  low: 3
};

const ACTIONABLE_STATUS_RANK: Record<string, number> = {
  doing: 0,
  review: 1,
  draft: 2,
  blocked: 3
};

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

function resolveCliProject(repoArg?: string): ProjectMeta {
  const repoPath = path.resolve(repoArg || process.cwd());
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

export function sortActionableTasks<T extends { id?: string; code?: string; status?: string; priority?: string }>(tasks: T[]): T[] {
  return [...tasks].sort((a, b) => {
    const pA = PRIORITY_RANK[String(a.priority || 'medium').toLowerCase()] ?? 4;
    const pB = PRIORITY_RANK[String(b.priority || 'medium').toLowerCase()] ?? 4;
    if (pA !== pB) return pA - pB;

    const sA = ACTIONABLE_STATUS_RANK[String(a.status || 'draft').toLowerCase()] ?? 9;
    const sB = ACTIONABLE_STATUS_RANK[String(b.status || 'draft').toLowerCase()] ?? 9;
    if (sA !== sB) return sA - sB;

    const idA = String(a.code || a.id || '');
    const idB = String(b.code || b.id || '');
    return idA.localeCompare(idB, undefined, { numeric: true });
  });
}

function toCompactTask(task: CliTaskRecord) {
  const acList = task.acceptanceCriteriaList || task.acceptanceCriteria || [];
  return {
    id: task.code || task.id || '',
    title: task.title || '',
    status: task.status || 'draft',
    priority: task.priority || 'medium',
    type: task.type || 'feature',
    milestone: task.milestone || task.targetSprint || null,
    claimedBy: task.claimedBy || null,
    acDone: acList.filter(a => a.checked).length,
    acTotal: acList.length
  };
}

function emitCliError(asJson: boolean, message: string): void {
  if (asJson) {
    console.log(JSON.stringify({ ok: false, error: message }, null, 2));
  } else {
    console.error(`  x ${message}`);
  }
  process.exitCode = 1;
}

export function runNextCommand(args: string[] = []): void {
  if (args.includes('--help') || args.includes('-h')) {
    printNextHelp();
    return;
  }

  const asJson = args.includes('--json');
  const repoArg = getFlagValue(args, ['--repo', '-r']);
  const statusArg = getFlagValue(args, ['--status']);
  const priorityArg = getFlagValue(args, ['--priority']);
  const limitArg = getFlagValue(args, ['--limit', '-n']);

  let limit = 5;
  if (limitArg !== undefined) {
    const parsed = Number.parseInt(limitArg, 10);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      emitCliError(asJson, `Invalid --limit value '${limitArg}'. Must be a positive integer.`);
      return;
    }
    limit = parsed;
  }

  const project = resolveCliProject(repoArg);
  let tasks = BacklogService.listTasks(project, { includeDeleted: false }) as CliTaskRecord[];

  if (statusArg) {
    const normStatus = normalizeStatus(statusArg);
    tasks = tasks.filter(t => normalizeStatus(t.status || 'draft') === normStatus);
  } else {
    const actionable = new Set(['draft', 'doing', 'review', 'blocked']);
    tasks = tasks.filter(t => actionable.has(normalizeStatus(t.status || 'draft')));
  }

  if (priorityArg) {
    const normPriority = normalizePriority(priorityArg);
    tasks = tasks.filter(t => normalizePriority(t.priority || 'medium') === normPriority);
  }

  const ordered = sortActionableTasks(tasks);
  const sliced = ordered.slice(0, limit).map(toCompactTask);

  if (asJson) {
    console.log(JSON.stringify({
      ok: true,
      project: { id: project.id, name: project.name, storage: project.storageType },
      total: ordered.length,
      showing: sliced.length,
      items: sliced
    }, null, 2));
    return;
  }

  if (sliced.length === 0) {
    console.log('  No actionable tasks found.');
    return;
  }

  console.log(`  Next actionable tasks (${sliced.length}/${ordered.length}):`);
  for (const item of sliced) {
    console.log(`  - [${item.id}] (${item.status}/${item.priority}) ${item.title} [${item.acDone}/${item.acTotal} AC]`);
  }
}

export function runTaskCommand(args: string[] = []): void {
  if (args.includes('--help') || args.includes('-h')) {
    printTaskHelp();
    return;
  }

  const asJson = args.includes('--json');
  const repoArg = getFlagValue(args, ['--repo', '-r']);
  const valueFlags = new Set([
    '--repo', '-r', '--status', '--priority', '--title', '-t',
    '--sprint', '-s', '--milestone', '--claim', '--check-ac'
  ]);
  const positionals = getPositionalArgs(args, valueFlags);
  const cleanPos = positionals[0] === 'task' ? positionals.slice(1) : positionals;

  const project = resolveCliProject(repoArg);

  if (cleanPos[0] === 'update') {
    const taskId = cleanPos[1];
    if (!taskId) {
      emitCliError(asJson, 'Usage: gripm task update <ID> [--status ...] [--priority ...] [--claim <agent>] [--check-ac <index>] [--json]');
      return;
    }

    const statusArg = getFlagValue(args, ['--status']);
    const priorityArg = getFlagValue(args, ['--priority']);
    const titleArg = getFlagValue(args, ['--title', '-t']);
    const sprintArg = getFlagValue(args, ['--sprint', '-s']);
    const milestoneArg = getFlagValue(args, ['--milestone']);
    const claimArg = getFlagValue(args, ['--claim']);
    const checkAcArg = getFlagValue(args, ['--check-ac']);
    const checkAllAcs = args.includes('--check-all-acs');
    const force = args.includes('--force');

    const updates: Record<string, unknown> = {};
    if (statusArg) updates.status = statusArg;
    if (priorityArg) updates.priority = priorityArg;
    if (titleArg) updates.title = titleArg;
    if (sprintArg) updates.sprint = sprintArg;
    if (milestoneArg) updates.milestone = milestoneArg;
    if (claimArg) updates.claimedBy = claimArg;
    if (checkAllAcs) updates.checkAllAcs = true;

    try {
      if (checkAcArg !== undefined) {
        const idx = Number.parseInt(checkAcArg, 10);
        if (!Number.isInteger(idx) || idx < 1) {
          emitCliError(asJson, `Invalid --check-ac index '${checkAcArg}'. Must be a positive integer.`);
          return;
        }
        const current = BacklogService.getTask(project, taskId).task as CliTaskRecord;
        const acList = current.acceptanceCriteriaList || current.acceptanceCriteria || [];
        const targetAc = acList.find(a => a.index === idx);
        if (!targetAc) {
          emitCliError(asJson, `Acceptance criterion #${idx} not found on task '${taskId}'.`);
          return;
        }
        if (!targetAc.checked) {
          updates.toggleAcIndex = idx;
        }
      }

      const res = BacklogService.updateTask(project, taskId, updates, {
        actorId: claimArg,
        force
      });

      if (asJson) {
        console.log(JSON.stringify({
          ok: true,
          task: res.updatedTask,
          ...(res.warning ? { warning: res.warning } : {})
        }, null, 2));
      } else {
        const updated = res.updatedTask as CliTaskRecord;
        console.log(`  Updated [${updated.code || updated.id}] (${updated.status}/${updated.priority}) - ${updated.title}`);
      }
    } catch (err: unknown) {
      emitCliError(asJson, err instanceof Error ? err.message : String(err));
    }
    return;
  }

  const taskId = cleanPos[0];
  if (!taskId) {
    emitCliError(asJson, 'Usage: gripm task <ID> [--json] | gripm task update <ID> [options]');
    return;
  }

  try {
    const res = BacklogService.getTask(project, taskId);
    if (asJson) {
      console.log(JSON.stringify({ ok: true, project: res.project, task: res.task }, null, 2));
    } else {
      const t = res.task as CliTaskRecord;
      const acList = t.acceptanceCriteriaList || t.acceptanceCriteria || [];
      console.log(`  [${t.code || t.id}] (${t.status}/${t.priority}) - ${t.title}`);
      if (acList.length > 0) {
        for (const ac of acList) {
          console.log(`    ${ac.checked ? '[x]' : '[ ]'} #${ac.index} ${ac.text}`);
        }
      }
    }
  } catch (err: unknown) {
    emitCliError(asJson, err instanceof Error ? err.message : String(err));
  }
}

export async function runCheckCommand(args: string[] = []): Promise<void> {
  if (args.includes('--help') || args.includes('-h')) {
    printCheckHelp();
    return;
  }

  const asJson = args.includes('--json');
  const autoCheck = args.includes('--auto-check');
  const repoArg = getFlagValue(args, ['--repo', '-r']);
  const acArg = getFlagValue(args, ['--ac']);
  const positionals = getPositionalArgs(args, new Set(['--repo', '-r', '--ac']));
  const taskId = positionals[0] === 'check' ? positionals[1] : positionals[0];

  if (!taskId) {
    emitCliError(asJson, 'Usage: gripm check <ID> [--ac <index>] [--auto-check] [--repo <path>] [--json]');
    return;
  }

  const project = resolveCliProject(repoArg);
  let task: CliTaskRecord;
  try {
    task = BacklogService.getTask(project, taskId).task as CliTaskRecord;
  } catch (err: unknown) {
    emitCliError(asJson, err instanceof Error ? err.message : String(err));
    return;
  }

  const acList = task.acceptanceCriteriaList || task.acceptanceCriteria || [];
  const targetIndices: number[] = [];

  if (acArg !== undefined) {
    const idx = Number.parseInt(acArg, 10);
    if (!Number.isInteger(idx) || idx < 1) {
      emitCliError(asJson, `Invalid --ac value '${acArg}'. Must be a positive integer.`);
      return;
    }
    targetIndices.push(idx);
  } else {
    for (const ac of acList) {
      if (ac.check) targetIndices.push(ac.index);
    }
  }

  const results: Array<{
    acIndex: number;
    status: string;
    exitCode: number | null;
    summary: string;
    command: string;
    acChecked: boolean;
  }> = [];
  let passed = 0;
  let failed = 0;

  for (const acIndex of targetIndices) {
    try {
      const outcome = await runAcCheck(project, task.code || task.id || taskId, acIndex, { autoCheck });
      const ok = outcome.run.status === 'pass' && outcome.run.exitCode === 0;
      if (ok) passed++; else failed++;
      results.push({
        acIndex,
        status: outcome.run.status,
        exitCode: outcome.run.exitCode,
        summary: outcome.run.summary,
        command: outcome.run.command,
        acChecked: outcome.acChecked
      });
    } catch (err: unknown) {
      failed++;
      const message = err instanceof Error ? err.message : String(err);
      const run = err instanceof AcCheckValidationError ? err.run : undefined;
      results.push({
        acIndex,
        status: run?.status || 'error',
        exitCode: run?.exitCode ?? 1,
        summary: message,
        command: run?.command || '',
        acChecked: false
      });
    }
  }

  const allPassed = failed === 0;
  if (!allPassed) {
    process.exitCode = 1;
  }

  const payload = {
    ok: allPassed,
    taskId: task.code || task.id || taskId,
    totalChecks: results.length,
    passed,
    failed,
    results
  };

  if (asJson) {
    console.log(JSON.stringify(payload, null, 2));
  } else {
    console.log(`  AC Checks [${payload.taskId}]: ${passed}/${results.length} passed, ${failed} failed`);
    for (const r of results) {
      console.log(`    - AC #${r.acIndex} [${r.status}]: ${r.summary}`);
    }
  }
}
