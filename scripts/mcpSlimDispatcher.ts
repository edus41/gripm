/**
 * scripts/mcpSlimDispatcher.ts
 *
 * Action dispatcher for the 5 consolidated slim MCP tools (DEV-426):
 *   gripm_task, gripm_review, gripm_context, gripm_release, gripm_retro
 * (gripm_open_board is handled directly by mcpAppHandlers.ts).
 */

import { BacklogService } from '../server/services/backlogService.ts';
import { normalizePriority, normalizeStatus } from './backlogMdParser.ts';
import { sortActionableTasks } from './cliAgentCommands.ts';
import { handleMcpTaskToolCall } from './mcpHandlers/taskToolHandlers.ts';
import { handleMcpProjectHealthToolCall } from './mcpHandlers/projectHealthToolHandlers.ts';
import { handleMcpEvidenceToolCall } from './mcpEvidenceHandlers.ts';
import { handleMcpContextToolCall } from './mcpContextHandlers.ts';
import { handleMcpGithubToolCall } from './mcpGithubHandlers.ts';
import { type RegistryData, resolveTargetProject } from './mcpWorkspaceResolver.ts';

const SLIM_DISPATCH_TOOL_NAMES = new Set([
  'gripm_task',
  'gripm_review',
  'gripm_context',
  'gripm_release',
  'gripm_retro'
]);

export function isSlimMcpTool(name: string): boolean {
  return SLIM_DISPATCH_TOOL_NAMES.has(name);
}

function requireAction(toolName: string, args: Record<string, unknown>, allowed: readonly string[]): string {
  const action = typeof args.action === 'string' ? args.action.trim() : '';
  if (!action || !allowed.includes(action)) {
    throw new Error(
      `[MCP Validation] Invalid or missing 'action' for ${toolName}: expected one of [${allowed.join(', ')}], received '${String(args.action ?? '')}'.`
    );
  }
  return action;
}

function handleSlimTaskNext(args: Record<string, unknown>, registry: RegistryData): unknown {
  const targetProject = resolveTargetProject(registry, args);
  if (!targetProject) throw new Error('No registered gripm projects found.');

  let limit = 5;
  if (args.limit !== undefined) {
    if (typeof args.limit !== 'number' || !Number.isInteger(args.limit) || args.limit <= 0) {
      throw new Error(`[MCP Validation] Invalid parameter 'limit': must be a positive integer, received '${args.limit}'.`);
    }
    limit = args.limit;
  }

  let tasks = BacklogService.listTasks(targetProject, { includeDeleted: false }) as Array<{
    id?: string;
    code?: string;
    title?: string;
    status?: string;
    priority?: string;
    type?: string;
    milestone?: string;
    targetSprint?: string;
    claimedBy?: string;
    acceptanceCriteriaList?: Array<{ checked?: boolean }>;
    acceptanceCriteria?: Array<{ checked?: boolean }>;
  }>;

  if (typeof args.status === 'string' && args.status.trim()) {
    const s = normalizeStatus(args.status);
    tasks = tasks.filter(t => normalizeStatus(t.status || 'draft') === s);
  } else {
    const actionable = new Set(['draft', 'doing', 'review', 'blocked']);
    tasks = tasks.filter(t => actionable.has(normalizeStatus(t.status || 'draft')));
  }

  if (typeof args.priority === 'string' && args.priority.trim()) {
    const p = normalizePriority(args.priority);
    tasks = tasks.filter(t => normalizePriority(t.priority || 'medium') === p);
  }

  const ordered = sortActionableTasks(tasks);
  const sliced = ordered.slice(0, limit).map(t => {
    const acList = t.acceptanceCriteriaList || t.acceptanceCriteria || [];
    return {
      id: t.code || t.id,
      title: t.title,
      status: t.status,
      priority: t.priority,
      type: t.type,
      milestone: t.milestone || t.targetSprint || null,
      claimedBy: t.claimedBy || null,
      acDone: acList.filter(a => a.checked).length,
      acTotal: acList.length
    };
  });

  return {
    projectId: targetProject.id,
    projectName: targetProject.name,
    total: ordered.length,
    showing: sliced.length,
    items: sliced
  };
}

export async function handleSlimMcpToolCall(
  name: string,
  args: Record<string, unknown>,
  registry: RegistryData,
  rootDir: string
): Promise<unknown> {
  if (name === 'gripm_task') {
    const action = requireAction(name, args, ['list', 'next', 'get', 'create', 'update', 'bulk_update', 'archive']);
    if (action === 'next') return handleSlimTaskNext(args, registry);
    const map: Record<string, string> = {
      list: 'gripm_list_tasks',
      get: 'gripm_get_task',
      create: 'gripm_create_task',
      update: 'gripm_update_task',
      bulk_update: 'gripm_bulk_update_tasks',
      archive: 'gripm_archive_tasks'
    };
    return handleMcpTaskToolCall(map[action], args, registry);
  }

  if (name === 'gripm_review') {
    const action = requireAction(name, args, [
      'evidence', 'check_ac', 'approve', 'request_changes', 'format_pr', 'publish_pr', 'import_github_issue'
    ]);
    if (action === 'evidence') {
      return handleMcpEvidenceToolCall('gripm_get_task_evidence', args, registry);
    }
    if (action === 'check_ac') {
      return handleMcpEvidenceToolCall('gripm_run_ac_check', args, registry);
    }
    if (action === 'approve' || action === 'request_changes') {
      return handleMcpEvidenceToolCall('gripm_review_task', { ...args, decision: action }, registry);
    }
    const ghMap: Record<string, string> = {
      format_pr: 'gripm_format_pr_evidence',
      publish_pr: 'gripm_publish_pr_evidence',
      import_github_issue: 'gripm_import_github_issue'
    };
    return handleMcpGithubToolCall(ghMap[action], args, registry);
  }

  if (name === 'gripm_context') {
    const action = requireAction(name, args, ['domain', 'health', 'stats', 'projects']);
    if (action === 'domain') {
      return handleMcpContextToolCall('gripm_get_product_context', args, registry);
    }
    if (action === 'health') {
      return handleMcpProjectHealthToolCall('gripm_get_repo_health', args, registry, rootDir);
    }
    if (action === 'stats') {
      return handleMcpTaskToolCall('gripm_get_stats', args, registry);
    }
    return handleMcpTaskToolCall('gripm_list_projects', args, registry);
  }

  if (name === 'gripm_release') {
    const action = requireAction(name, args, ['list', 'sync', 'export']);
    if (action === 'list') {
      return handleMcpProjectHealthToolCall('gripm_list_releases', args, registry, rootDir);
    }
    if (action === 'sync') {
      return handleMcpTaskToolCall('gripm_sync_backlog', args, registry);
    }
    return handleMcpTaskToolCall('gripm_export_backlog', args, registry);
  }

  if (name === 'gripm_retro') {
    const action = requireAction(name, args, ['list', 'create']);
    const classic = action === 'list' ? 'gripm_list_retros' : 'gripm_create_retro';
    return handleMcpProjectHealthToolCall(classic, args, registry, rootDir);
  }

  throw new Error(`Unknown slim tool: ${name}`);
}
