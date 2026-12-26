/**
 * scripts/cliHelpAgent.js
 *
 * Help printers for agent-first JSON CLI subcommands (DEV-425):
 *   gripm next, gripm task, gripm evidence, gripm check
 */

export function printNextHelp() {
  console.log(`
  gripm next - Return highest-priority actionable tasks

  Usage:
    gripm next [options]

  Options:
    --status <status>        Filter by status (e.g. draft, doing, review)
    --priority <priority>    Filter by priority (urgent, high, medium, low)
    --limit <n>              Maximum number of tasks to return (default: 5)
    --repo, -r <path>        Target repository root (default: current directory)
    --json                   Emit compact structured JSON output
    --help, -h               Show this help
`);
}

export function printTaskHelp() {
  console.log(`
  gripm task - Read or atomically update a single task

  Usage:
    gripm task <ID> [--repo <path>] [--json]
    gripm task update <ID> [options]

  Update Options:
    --status <status>        New status (draft, doing, review, ready, blocked, dismissed, ideas)
    --priority <priority>    New priority (urgent, high, medium, low)
    --title <title>          Updated task title
    --sprint <name>          Assign sprint
    --milestone <name>       Assign milestone
    --claim <agent>          Actor ID to stamp claimed_by (e.g. "claude:dev-1")
    --check-ac <index>       1-indexed Acceptance Criterion to mark checked (- [x])
    --check-all-acs          Mark all Acceptance Criteria checked
    --force                  Bypass Gatekeeper transition checks
    --repo, -r <path>        Target repository root (default: current directory)
    --json                   Emit compact structured JSON output
    --help, -h               Show this help
`);
}

export function printEvidenceHelp() {
  console.log(`
  gripm evidence - Collect deterministic task or taskless diff evidence

  Usage:
    gripm evidence <ID> [--repo <path>] [--json]
    gripm evidence --base <ref> [--repo <path>] [--json]
    gripm evidence --diff [--base <ref>] [--repo <path>] [--json]

  Description:
    With a task ID, collects git diff stats, task ACs, cached gate runs, and health summary.
    In taskless mode (--base <ref> or --diff), collects branch, base ref, changed files,
    diffstat, and repo health summary without requiring a backlog task file.

  Options:
    --base <ref>             Git base ref for taskless diff evidence (e.g. main, HEAD~1)
    --diff                   Run taskless diff evidence (defaults base ref to main or HEAD)
    --repo, -r <path>        Target repository root (default: current directory)
    --json                   Emit compact structured JSON output
    --help, -h               Show this help
`);
}

export function printCheckHelp() {
  console.log(`
  gripm check - Execute declarative executable AC checks for a task

  Usage:
    gripm check <ID> [options]

  Description:
    Runs declarative [check: ...] acceptance criteria checks attached to <ID>.
    Exits 0 if all checks pass, or 1 if any check fails or the task is missing.

  Options:
    --ac <index>             Run only a specific 1-indexed Acceptance Criterion check
    --auto-check             Mark passing ACs as checked (- [x]) automatically
    --repo, -r <path>        Target repository root (default: current directory)
    --json                   Emit compact structured JSON output
    --help, -h               Show this help
`);
}
