---
name: gripm
description: Gripm skill for agile management and Backlog.md. Guides AI agents and LLMs (Antigravity, Cursor, Claude Code) to query, pick, update, verify, and complete backlog tasks using the agent-first JSON CLI or slim MCP server.
---

# Gripm Agent Skill

This skill instructs AI agents and LLMs to interact with **gripm** (*"grip-em"*), the local-first agile cockpit and execution engine compatible with the **Backlog.md** standard.

---

## 1. CLI-First Workflow (Lowest Token Overhead)

When you have terminal access, prefer compact `--json` CLI subcommands (~200 tokens per call, deterministic `0` / `1` exit codes):

- `gripm next [--status draft|doing|review] [--priority ...] [--limit N] --json` - Pick highest-priority actionable tasks.
- `gripm task <ID> --json` - Read full task details and acceptance criteria.
- `gripm task update <ID> [--status ...] [--priority ...] [--claim <agent>] [--check-ac <index>] --json` - Atomically update a task via `BacklogService`.
- `gripm evidence <ID> --json` - Collect task review evidence (git diff, ACs, cached gates, health).
- `gripm evidence --base main --json` / `gripm evidence --diff --json` - Taskless diff evidence (works even when `backlog/tasks/` does not exist).
- `gripm check <ID> [--ac <index>] [--auto-check] --json` - Run declarative executable AC checks.
- `gripm add "<title>"`, `gripm audit --json`, `gripm archive --dry-run`, `gripm export --check`.

---

## 2. Slim MCP Server (6 Default Tools + Full Opt-in)

Gripm ships a standalone MCP server over `stdio` (`bin/gripm-mcp.js`). It defaults to **slim mode (6 tools)** to minimize context usage while remaining 100% backwards compatible with all 27 classic tool names via `tools/call`. Pass `--tools full` (or set `GRIPM_MCP_TOOLS=full`) to expose the full 27-tool catalog in `tools/list`.

### Configuration Examples

```json
{
  "mcpServers": {
    "gripm": {
      "command": "npx",
      "args": ["-y", "-p", "@gripm/board", "gripm-mcp", "--repo", "/path/to/your/project"]
    }
  }
}
```

### Default Slim Tools (`tools/list`)

| Tool | Actions / Purpose |
| :--- | :--- |
| **`gripm_open_board`** | Opens the embedded interactive Kanban board inside MCP Apps (`aux_pane` / `global`). |
| **`gripm_task`** | `list` \| `next` \| `get` \| `create` \| `update` \| `bulk_update` \| `archive` |
| **`gripm_review`** | `evidence` \| `check_ac` \| `approve` \| `request_changes` \| `format_pr` \| `publish_pr` \| `import_github_issue` |
| **`gripm_context`** | `domain` \| `health` \| `stats` \| `projects` |
| **`gripm_release`** | `list` \| `sync` \| `export` |
| **`gripm_retro`** | `list` \| `create` |

---

## 3. Agent Interaction Rules

1. Move a task to `doing` (with `actorId` / `--claim`) before modifying code in tracked mode.
2. Verify acceptance criteria with executable checks before ticking `- [x]`.
3. Development finishes at `review` -> QA certifies `ready`. Never promote a task to `done` without an actual production release deploy.
4. `gripm playbook sync` only synchronizes Playbook materials into a project - it does not install `@gripm/playbook` as a standalone CLI.
