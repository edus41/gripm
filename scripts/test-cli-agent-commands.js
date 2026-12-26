#!/usr/bin/env node

/**
 * scripts/test-cli-agent-commands.js
 *
 * Black-box CLI tests for DEV-425 agent-first JSON subcommands:
 *   - gripm next --json
 *   - gripm task <ID> --json and gripm task update <ID> ... --json
 *   - gripm evidence <ID> --json and taskless gripm evidence --base <ref> --json / --diff --json
 *   - gripm check <ID> --json (exit 0 on pass, exit 1 on failure)
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RUNNER = path.join(ROOT, 'bin', 'gripm.js');

const gitEnv = {
  ...process.env,
  GIT_TERMINAL_PROMPT: '0',
  GIT_ASKPASS: 'echo',
  GIT_AUTHOR_NAME: 'Gripm Test',
  GIT_AUTHOR_EMAIL: 'test@gripm.local',
  GIT_COMMITTER_NAME: 'Gripm Test',
  GIT_COMMITTER_EMAIL: 'test@gripm.local'
};

function runGripm(cliArgs, cwd) {
  return spawnSync(process.execPath, [RUNNER, ...cliArgs], {
    cwd,
    encoding: 'utf8',
    env: gitEnv
  });
}

function initGitRepo(dir) {
  execFileSync('git', ['init', '-b', 'main'], { cwd: dir, env: gitEnv, stdio: 'pipe' });
  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({
      name: 'agent-cli-test',
      version: '1.0.0',
      scripts: {
        'ok-check': 'node -e "process.exit(0)"',
        'fail-check': 'node -e "process.exit(1)"'
      }
    }, null, 2),
    'utf8'
  );
  execFileSync('git', ['add', '.'], { cwd: dir, env: gitEnv, stdio: 'pipe' });
  execFileSync('git', ['commit', '-m', 'chore: init'], { cwd: dir, env: gitEnv, stdio: 'pipe' });
}

const tmpTracked = fs.mkdtempSync(path.join(os.tmpdir(), 'gripm-cli-agent-tracked-'));
const tmpTaskless = fs.mkdtempSync(path.join(os.tmpdir(), 'gripm-cli-agent-taskless-'));

try {
  // --- 1. Tracked repo tests ---
  initGitRepo(tmpTracked);
  const tasksDir = path.join(tmpTracked, 'backlog', 'tasks');
  fs.mkdirSync(tasksDir, { recursive: true });

  fs.writeFileSync(
    path.join(tasksDir, 'DEV-001 - Low priority task.md'),
    '---\nid: DEV-001\ntitle: "Low priority task"\nstatus: draft\npriority: low\ntype: feature\n---\n\n## Acceptance Criteria\n\n<!-- AC:BEGIN -->\n- [ ] #1 AC low\n<!-- AC:END -->\n',
    'utf8'
  );
  fs.writeFileSync(
    path.join(tasksDir, 'DEV-002 - Urgent passing checks.md'),
    '---\nid: DEV-002\ntitle: "Urgent passing checks"\nstatus: draft\npriority: urgent\ntype: feature\n---\n\n## Acceptance Criteria\n\n<!-- AC:BEGIN -->\n- [ ] #1 Passes script [check: script:ok-check]\n<!-- AC:END -->\n',
    'utf8'
  );
  fs.writeFileSync(
    path.join(tasksDir, 'DEV-003 - Failing check task.md'),
    '---\nid: DEV-003\ntitle: "Failing check task"\nstatus: doing\npriority: high\ntype: bug\n---\n\n## Acceptance Criteria\n\n<!-- AC:BEGIN -->\n- [ ] #1 Fails script [check: script:fail-check]\n<!-- AC:END -->\n',
    'utf8'
  );

  // AC #1: gripm next --json orders by priority (urgent -> high -> low)
  const nextRes = runGripm(['next', '--json', '--repo', tmpTracked], tmpTracked);
  assert.equal(nextRes.status, 0, nextRes.stderr || nextRes.stdout);
  const nextJson = JSON.parse(nextRes.stdout);
  assert.equal(nextJson.ok, true);
  assert.deepEqual(nextJson.items.map((i) => i.id), ['DEV-002', 'DEV-003', 'DEV-001']);

  const nextFiltered = runGripm(['next', '--status', 'doing', '--limit', '1', '--json', '--repo', tmpTracked], tmpTracked);
  assert.equal(nextFiltered.status, 0, nextFiltered.stderr || nextFiltered.stdout);
  assert.deepEqual(JSON.parse(nextFiltered.stdout).items.map((i) => i.id), ['DEV-003']);

  // AC #2: gripm task <ID> --json and gripm task update <ID> ... --json
  const getRes = runGripm(['task', 'DEV-002', '--json', '--repo', tmpTracked], tmpTracked);
  assert.equal(getRes.status, 0, getRes.stderr || getRes.stdout);
  assert.equal(JSON.parse(getRes.stdout).task.id, 'DEV-002');

  const missingRes = runGripm(['task', 'DEV-999', '--json', '--repo', tmpTracked], tmpTracked);
  assert.equal(missingRes.status, 1, 'Missing task ID must exit 1');
  assert.equal(JSON.parse(missingRes.stdout).ok, false);

  const updRes = runGripm([
    'task', 'update', 'DEV-002',
    '--status', 'doing',
    '--priority', 'high',
    '--claim', 'agent:cli-test',
    '--check-ac', '1',
    '--json',
    '--repo', tmpTracked
  ], tmpTracked);
  assert.equal(updRes.status, 0, updRes.stderr || updRes.stdout);
  const updJson = JSON.parse(updRes.stdout);
  assert.equal(updJson.ok, true);
  assert.equal(updJson.task.status, 'doing');
  assert.equal(updJson.task.priority, 'p1');
  assert.equal(updJson.task.claimedBy, 'agent:cli-test');
  assert.equal(updJson.task.acceptanceCriteriaList[0].checked, true);

  // AC #3a: gripm evidence <ID> --json (task-bound)
  const taskEvRes = runGripm(['evidence', 'DEV-002', '--json', '--repo', tmpTracked], tmpTracked);
  assert.equal(taskEvRes.status, 0, taskEvRes.stderr || taskEvRes.stdout);
  const taskEvJson = JSON.parse(taskEvRes.stdout);
  assert.equal(taskEvJson.ok, true);
  assert.equal(taskEvJson.mode, 'task');
  assert.equal(taskEvJson.task.id, 'DEV-002');
  assert.equal(taskEvJson.evidence.git.available, true);

  // AC #4: gripm check <ID> --json (0 on pass, 1 on fail)
  const checkPass = runGripm(['check', 'DEV-002', '--json', '--repo', tmpTracked], tmpTracked);
  assert.equal(checkPass.status, 0, checkPass.stderr || checkPass.stdout);
  const checkPassJson = JSON.parse(checkPass.stdout);
  assert.equal(checkPassJson.ok, true);
  assert.equal(checkPassJson.passed, 1);
  assert.equal(checkPassJson.failed, 0);

  const checkFail = runGripm(['check', 'DEV-003', '--json', '--repo', tmpTracked], tmpTracked);
  assert.equal(checkFail.status, 1, 'Failing AC check must exit 1');
  const checkFailJson = JSON.parse(checkFail.stdout);
  assert.equal(checkFailJson.ok, false);
  assert.equal(checkFailJson.failed, 1);

  // --- 2. Taskless repo tests (ZERO backlog/tasks directory) ---
  initGitRepo(tmpTaskless);
  assert.equal(fs.existsSync(path.join(tmpTaskless, 'backlog')), false);
  execFileSync('git', ['checkout', '-b', 'feat/sample'], { cwd: tmpTaskless, env: gitEnv, stdio: 'pipe' });
  fs.writeFileSync(path.join(tmpTaskless, 'hello.js'), 'export const hello = () => "world";\n', 'utf8');
  execFileSync('git', ['add', 'hello.js'], { cwd: tmpTaskless, env: gitEnv, stdio: 'pipe' });
  execFileSync('git', ['commit', '-m', 'feat: add hello'], { cwd: tmpTaskless, env: gitEnv, stdio: 'pipe' });

  // AC #3b: gripm evidence --base main --json and --diff --json without backlog/tasks/
  const baseEvRes = runGripm(['evidence', '--base', 'main', '--json', '--repo', tmpTaskless], tmpTaskless);
  assert.equal(baseEvRes.status, 0, baseEvRes.stderr || baseEvRes.stdout);
  const baseEvJson = JSON.parse(baseEvRes.stdout);
  assert.equal(baseEvJson.ok, true);
  assert.equal(baseEvJson.mode, 'taskless');
  assert.equal(baseEvJson.branch, 'feat/sample');
  assert.equal(baseEvJson.baseRef, 'main');
  assert.ok(baseEvJson.changedFiles.includes('hello.js'), 'changedFiles must include hello.js');
  assert.ok(baseEvJson.diffstat.insertions >= 1);
  assert.equal(typeof baseEvJson.health?.score, 'number');

  const diffEvRes = runGripm(['evidence', '--diff', '--json', '--repo', tmpTaskless], tmpTaskless);
  assert.equal(diffEvRes.status, 0, diffEvRes.stderr || diffEvRes.stdout);
  assert.equal(JSON.parse(diffEvRes.stdout).mode, 'taskless');

  // AC #5: gripm --help documents next, task, evidence, check
  const helpRes = runGripm(['--help'], tmpTracked);
  assert.equal(helpRes.status, 0);
  for (const cmd of ['gripm next', 'gripm task', 'gripm evidence', 'gripm check']) {
    assert.ok(helpRes.stdout.includes(cmd), `gripm --help must document "${cmd}"`);
  }

  console.log('✅ Agent-first CLI black-box tests passed (next, task, evidence, taskless diff, check).');
} finally {
  fs.rmSync(tmpTracked, { recursive: true, force: true });
  fs.rmSync(tmpTaskless, { recursive: true, force: true });
}
