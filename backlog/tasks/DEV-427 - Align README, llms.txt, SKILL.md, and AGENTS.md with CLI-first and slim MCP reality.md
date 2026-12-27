---
id: DEV-427
title: "Align README, llms.txt, SKILL.md, and AGENTS.md with CLI-first + slim MCP reality and add docs parity test"
status: done
releasedAt: "v1.16.0"
claimed_by: "antigravity:35bf2ca6-601a-4b85-9298-23f9fac351c5"
created_date: '2026-12-26'
updated_date: '2026-12-26'
labels:
  - "docs"
  - "unhobble"
  - "dx"
  - "testing"
dependencies:
  - DEV-425
  - DEV-426
priority: high
type: improvement
estimate: 3
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
### Problem Statement
Documentation must be 100% faithful to the actual shipped code, simple, and crystal clear for a new user: what Gripm Board is, what `init` creates by default vs. opt-in modules, when to use the CLI (`--json`) vs. slim MCP (6 tools) vs. `--tools full`, and how to use it in 60 seconds. Additionally, the repository's own `AGENTS.md` still contains legacy all-caps compliance boosters and an anti-CLI rule ("Regla Anti-Scripts Sueltos") that contradicts the CLI-first direction.

### Bounded Scope & PO Decisions (Gate R1)
- Update `README.md`, `README.es.md`, `llms.txt`, `public/llms.txt`, and `.agents/skills/gripm/SKILL.md` so they are simple, clear, and 100% faithful to:
  - The CLI-first commands (`next`, `task`, `evidence`, `check`, plus `init`, `add`, `archive`, `export`, `audit`, `mcp`, `import`).
  - The default slim MCP surface (6 tools) and `--tools full` / `GRIPM_MCP_TOOLS=full` backwards-compatible mode.
  - Zero unicode em-dashes or en-dashes.
- Clean `AGENTS.md` to remove the anti-CLI rule and excessive all-caps boosters while keeping essential non-discoverable repo invariants and verification commands concise.
- Add a mechanical docs-to-code parity test in `scripts/` wired into `scripts/run-tests.js` (`npm test`) that verifies:
  - Every CLI subcommand documented in `README.md` exists in `cliHelp.js` / `gripm-runner.js`.
  - The slim MCP tool names documented in `README.md` and `llms.txt` match the exact 6 tool names exported by the slim schema.
  - `llms.txt` and `public/llms.txt` stay in sync.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria

<!-- AC:BEGIN -->
- [x] #1 `README.md` and `README.es.md` clearly explain what Gripm Board does, default vs. opt-in features, CLI-first commands (`next`, `task`, `evidence`, `check`), and slim MCP (6 tools) vs. `--tools full`, with zero em-dashes.
- [x] #2 `llms.txt`, `public/llms.txt`, and `.agents/skills/gripm/SKILL.md` accurately reflect the 6 default slim MCP tools, `--tools full`, and CLI-first commands.
- [x] #3 `AGENTS.md` is concise, removes the anti-CLI prohibition and excessive all-caps boosters, and preserves core repo invariants and verification commands.
- [x] #4 A mechanical docs-to-code parity test runs in `npm test` and asserts 1:1 alignment between documented CLI subcommands / slim MCP tools and the live implementation.
- [x] #5 Full Verification Pyramid (`tsc --noEmit`, `npm run build`, `npm test`, `npm run backlog:check`, `npm run audit:repo -- --strict`, `npm run publish:check`, `node scripts/verify-changes.js --all`) passes with exit code 0 and Health Score 100/100.
<!-- AC:END -->
