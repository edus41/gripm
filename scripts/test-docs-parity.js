#!/usr/bin/env node

/**
 * scripts/test-docs-parity.js
 *
 * Mechanical docs-to-code parity test (DEV-427):
 * 1. Every CLI subcommand documented in README.md exists in scripts/cliHelp.js and scripts/gripm-runner.js.
 * 2. The 6 default slim MCP tool names documented in README.md and llms.txt match SLIM_TOOL_NAMES in scripts/mcpSchemasSlim.ts.
 * 3. llms.txt and public/llms.txt are byte-identical.
 * 4. README.md, README.es.md, llms.txt, .agents/skills/gripm/SKILL.md, and AGENTS.md contain zero unicode em-dashes/en-dashes.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SLIM_TOOL_NAMES, SLIM_TOOLS } from './mcpSchemasSlim.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const readmeEn = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
const readmeEs = fs.readFileSync(path.join(ROOT, 'README.es.md'), 'utf8');
const llmsRoot = fs.readFileSync(path.join(ROOT, 'llms.txt'), 'utf8');
const llmsPublic = fs.readFileSync(path.join(ROOT, 'public', 'llms.txt'), 'utf8');
const skillMd = fs.readFileSync(path.join(ROOT, '.agents', 'skills', 'gripm', 'SKILL.md'), 'utf8');
const agentsMd = fs.readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf8');
const cliHelpSrc = fs.readFileSync(path.join(ROOT, 'scripts', 'cliHelp.js'), 'utf8');
const runnerSrc = fs.readFileSync(path.join(ROOT, 'scripts', 'gripm-runner.js'), 'utf8');

// 1. Extract CLI subcommands from README.md CLI Reference table
const cliSectionMatch = readmeEn.match(/## CLI Reference[\s\S]*?(?=\n<details>|\n---)/);
assert.ok(cliSectionMatch, 'README.md must contain a "## CLI Reference" section');

const documentedCommands = new Set();
for (const line of cliSectionMatch[0].split(/\r?\n/)) {
  const m = line.match(/^\|\s*`gripm\s+([a-z][a-z0-9-]*)[^`]*`\s*\|/);
  if (m) {
    documentedCommands.add(m[1]);
  }
}
assert.ok(documentedCommands.size >= 10, `Expected >= 10 documented CLI subcommands in README.md, found ${documentedCommands.size}`);

// Extract KNOWN_COMMANDS from scripts/gripm-runner.js
const knownCmdsMatch = runnerSrc.match(/KNOWN_COMMANDS\s*=\s*\[([^\]]+)\]/);
assert.ok(knownCmdsMatch, 'scripts/gripm-runner.js must declare KNOWN_COMMANDS');
const runnerCommands = new Set(
  Array.from(knownCmdsMatch[1].matchAll(/'([a-z0-9-]+)'/g)).map((m) => m[1])
);

for (const cmd of documentedCommands) {
  assert.ok(
    runnerCommands.has(cmd),
    `CLI subcommand "gripm ${cmd}" documented in README.md is missing from KNOWN_COMMANDS in scripts/gripm-runner.js`
  );
  assert.ok(
    cliHelpSrc.includes(`gripm ${cmd}`),
    `CLI subcommand "gripm ${cmd}" documented in README.md is missing from scripts/cliHelp.js`
  );
}

// 2. Assert slim MCP tools in README.md and llms.txt match SLIM_TOOL_NAMES 1:1
assert.equal(SLIM_TOOLS.length, 6, `SLIM_TOOLS must export exactly 6 tools, got ${SLIM_TOOLS.length}`);
assert.deepEqual(
  SLIM_TOOLS.map((t) => t.name),
  [...SLIM_TOOL_NAMES],
  'SLIM_TOOLS names must match SLIM_TOOL_NAMES'
);

const readmeSlimMatch = readmeEn.match(/### Default Slim MCP Tools \(6 Tools\)[\s\S]*?(?=\n<details>)/);
assert.ok(readmeSlimMatch, 'README.md must contain "### Default Slim MCP Tools (6 Tools)" section');
const readmeSlimTools = Array.from(readmeSlimMatch[0].matchAll(/^\|\s*`(gripm_[a-z_]+)`\s*\|/gm)).map((m) => m[1]);
assert.deepEqual(
  readmeSlimTools,
  [...SLIM_TOOL_NAMES],
  `README.md slim MCP table mismatch: got [${readmeSlimTools.join(', ')}]`
);

const llmsSlimMatch = llmsRoot.match(/## Default Slim MCP Tools \(6 Tools\)[\s\S]*?(?=\n## )/);
assert.ok(llmsSlimMatch, 'llms.txt must contain "## Default Slim MCP Tools (6 Tools)" section');
const llmsSlimTools = Array.from(llmsSlimMatch[0].matchAll(/^-\s+`(gripm_[a-z_]+)`\s+-/gm)).map((m) => m[1]);
assert.deepEqual(
  llmsSlimTools,
  [...SLIM_TOOL_NAMES],
  `llms.txt slim MCP list mismatch: got [${llmsSlimTools.join(', ')}]`
);

// 3. llms.txt and public/llms.txt must be byte-identical
assert.equal(llmsRoot, llmsPublic, 'llms.txt and public/llms.txt must be byte-identical');

// 4. Zero em-dashes or en-dashes in user-facing docs
for (const [label, content] of [
  ['README.md', readmeEn],
  ['README.es.md', readmeEs],
  ['llms.txt', llmsRoot],
  ['.agents/skills/gripm/SKILL.md', skillMd],
  ['AGENTS.md', agentsMd]
]) {
  assert.ok(!/[\u2014\u2013]/.test(content), `${label} must not contain unicode em-dash or en-dash`);
}

// 5. AGENTS.md must not contain legacy anti-CLI rule
assert.ok(!/Regla Anti-Scripts Sueltos/i.test(agentsMd), 'AGENTS.md must not contain legacy "Regla Anti-Scripts Sueltos"');

console.log(
  `✅ Docs-to-code parity verified (${documentedCommands.size} CLI subcommands, ${SLIM_TOOL_NAMES.length} slim MCP tools, llms.txt synced, 0 em-dashes).`
);
