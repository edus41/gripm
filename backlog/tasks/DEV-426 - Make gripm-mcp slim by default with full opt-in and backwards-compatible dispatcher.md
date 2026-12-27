---
id: DEV-426
title: "Make gripm-mcp slim by default (6 tools) with full opt-in and backwards-compatible dispatcher"
status: done
releasedAt: "v1.16.0"
claimed_by: "antigravity:35bf2ca6-601a-4b85-9298-23f9fac351c5"
created_date: '2026-12-26'
updated_date: '2026-12-26'
labels:
  - "mcp"
  - "agents"
  - "unhobble"
  - "performance"
dependencies: []
priority: high
type: improvement
estimate: 5
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
Exposing 27 eager MCP tool schemas on every agent conversation wastes thousands of context tokens per turn and degrades tool selection accuracy. At the same time, existing prompts, scripts, and users relying on classic tool names (`gripm_list_tasks`, `gripm_get_task`, etc.) must not break on upgrade.

### Bounded Scope & PO Decisions (Gate R1)
- Make `slim` mode the **default** tool surface for `gripm-mcp` (`tools/list`), exposing **6 high-level tools**:
  1. `gripm_open_board` (embedded interactive MCP App cockpit)
  2. `gripm_task` (`action`: `list` | `next` | `get` | `create` | `update` | `bulk_update` | `archive`)
  3. `gripm_review` (`action`: `evidence` | `check_ac` | `approve` | `request_changes` | `format_pr` | `publish_pr` | `import_github_issue`)
  4. `gripm_context` (`action`: `domain` | `health` | `stats` | `projects`)
  5. `gripm_release` (`action`: `list` | `sync` | `export`)
  6. `gripm_retro` (`action`: `list` | `create`)
- **Full backwards compatibility (two layers):**
  - Passing `--tools full` (or setting `GRIPM_MCP_TOOLS=full`) exposes the complete classic 27-tool catalog in `tools/list` (plus the 5 embedded app helpers when needed) exactly as before.
  - Even in default `slim` mode, `tools/call` still dispatches all classic tool names (`gripm_list_tasks`, `gripm_get_task`, `gripm_create_task`, `gripm_update_task`, `gripm_app_*`, etc.) transparently so existing agent prompts, MCP App UI calls, and tests never break.
- Keep all new and modified modules strictly under 500 LOC.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `gripm-mcp` defaults to `slim` mode and returns exactly 6 tools in `tools/list` (`gripm_open_board`, `gripm_task`, `gripm_review`, `gripm_context`, `gripm_release`, `gripm_retro`).
- [x] #2 Each of the 6 slim tools dispatches its supported `action` values end-to-end against `BacklogService` and existing handlers with parity to the classic tools.
- [x] #3 `gripm-mcp --tools full` and `GRIPM_MCP_TOOLS=full` expose the full classic 27-tool catalog in `tools/list`.
- [x] #4 In default `slim` mode, calling classic tool names (`gripm_list_tasks`, `gripm_get_task`, `gripm_app_list_tasks`, etc.) via `tools/call` still succeeds without error (100% backwards-compatible runtime dispatch).
- [x] #5 Automated MCP tests verify both `slim` (6 tools), `full` (27 tools), and legacy fallback dispatch; all files stay strictly under 500 LOC and full `npm test` + `npm run build` pass.
<!-- AC:END -->
