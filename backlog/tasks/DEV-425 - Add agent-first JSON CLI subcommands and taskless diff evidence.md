---
id: DEV-425
title: "Add agent-first JSON CLI subcommands (next, task, evidence, check) and taskless diff evidence"
status: done
releasedAt: "v1.16.0"
claimed_by: "antigravity:35bf2ca6-601a-4b85-9298-23f9fac351c5"
created_date: '2026-12-26'
updated_date: '2026-12-26'
labels:
  - "cli"
  - "agents"
  - "unhobble"
  - "evidence"
dependencies: []
priority: high
type: feature
estimate: 5
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
Coding agents with terminal access can operate a local-first backlog far more efficiently through compact `--json` CLI commands (~200 tokens) than by loading dozens of eager MCP tool schemas on every turn. Additionally, maintenance changes and PR-first teams need deterministic diff evidence without being forced to create a Markdown task file for every small fix.

### Bounded Scope & PO Decisions (Gate R1)
- Extend the `gripm` CLI entrypoint (`bin/gripm.js` / `scripts/gripm-runner.js` / `scripts/gripm-cli.ts`) with four agent-first subcommands supporting `--json` and deterministic exit codes (`0` success, `1` failure):
  - `gripm next [--status draft|doing|review] [--priority ...] [--limit N] [--json]`: returns the highest-priority actionable task(s) with compact structured fields.
  - `gripm task <ID> [--json]` and `gripm task update <ID> [--status ...] [--priority ...] [--claim <agent>] [--check-ac <index>] [--json]`: atomic read/update backed by `BacklogService`.
  - `gripm evidence <ID> [--json]` and **taskless mode** `gripm evidence --base <ref> [--json]` (default `main` when `--diff` is passed): returns deterministic review evidence (changed files, diffstat, ACs if task-bound, repo health/gate summary) without requiring a task file in taskless mode.
  - `gripm check <ID> [--json]`: executes declarative executable acceptance checks for `<ID>` and exits `0` if all pass or `1` if any fail.
- Preserve 100% backwards compatibility with all existing CLI commands (`init`, `add`, `archive`, `export`, `audit`, `mcp`, `import`, `playbook sync`) and keep all files strictly under 500 LOC.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `gripm next --json` returns actionable tasks ordered by priority with valid JSON output and exit code 0.
- [x] #2 `gripm task <ID> --json` and `gripm task update <ID> --status ... --json` read and atomically mutate tasks using `BacklogService` with proper exit codes on missing/invalid IDs.
- [x] #3 `gripm evidence <ID> --json` returns structured task review evidence, and `gripm evidence --base <ref> --json` (taskless mode) returns structured branch/diff evidence without requiring a backlog task file.
- [x] #4 `gripm check <ID> --json` runs declarative executable AC checks for `<ID>` and exits `0` on pass or `1` on failure.
- [x] #5 Help output (`gripm --help`) accurately documents the new commands, all modified/new files stay strictly under 500 LOC, and black-box CLI tests pass inside `npm test`.
<!-- AC:END -->
