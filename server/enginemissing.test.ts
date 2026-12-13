// An engine that is not installed (Claude Code, the Codex CLI): the person reads what is missing and how to go on,
// never the SDK's raw words, no retry and no offer to report a Taskdesk bug. A session another process starts (an
// SSH place here, the run-as wrapper in enginemissing-owner.test.ts) is not checked: that machine has its own install.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { until } from './testuntil.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'td-enginemissing-'));
const data = path.join(dir, 'data');
const work = path.join(dir, 'work');
const bin = path.join(dir, 'bin');
for (const d of [data, work, bin]) fs.mkdirSync(d);
process.env.TASKDESK_DATA = data;
process.env.HOME = dir;
process.env.TASKDESK_MOBILE = '0';
process.env.TASKDESK_ACCOUNT_USAGE = 'off';
delete process.env.TASKDESK_MODE;
// Claude Code is not on this machine: the forced path does not exist.
const NO_CLAUDE = path.join(dir, 'no-claude');
process.env.TASKDESK_CLAUDE = NO_CLAUDE;
// A fake ssh that only records that it was asked and fails (the SSH machine is not reachable).
const sshLog = path.join(dir, 'ssh.log');
fs.writeFileSync(path.join(bin, 'ssh'), `#!/bin/sh\necho "$@" >> '${sshLog}'\nexit 255\n`, { mode: 0o755 });
process.env.PATH = `${bin}:${process.env.PATH}`;
fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ name: 'Alex' }));
fs.writeFileSync(path.join(data, 'places.json'), JSON.stringify([{ id: 'box', name: 'Box', ssh: 'box.example.com', home: dir }]));

const { engineMissing, claudePreflight, CLAUDE_NOT_INSTALLED, CODEX_NOT_INSTALLED } = await import('./enginemissing.ts');
const { notABug } = await import('./bugreport.ts');
const { crashRetryDelay, send, turnErrorText } = await import('./runner.ts');
const store = await import('./store.ts');

const SDK_NO_CLAUDE = 'Claude Code native binary not found at claude. Please ensure Claude Code is installed via native installer or specify a valid path with options.pathToClaudeCodeExecutable.';
const SDK_NO_CODEX = 'Unable to locate Codex CLI binaries. Ensure @openai/codex is installed with optional dependencies.';
const SDK_NO_CODEX_TRIPLE = 'Unable to locate Codex CLI binaries for aarch64-unknown-linux-musl. Ensure @openai/codex is installed with optional dependencies.';

const errorsOf = (id: string) => store.getEvents(id).filter((e) => e.kind === 'error').map((e) => (e.kind === 'error' ? e.text : ''));
const turn = async (input: { place?: string } = {}) => {
  const task = store.createTask({ prompt: 'p', cwd: work, model: 'opus', ...input });
  await send(task.id, 'hello', 'continue', 'person');
  await until('the task waits on the error', () => store.getTask(task.id)!.pending === 'error');
  return task.id;
};

test('engineMissing: the Codex SDK\'s words for a missing CLI become the person\'s text', () => {
  assert.equal(engineMissing(SDK_NO_CODEX), CODEX_NOT_INSTALLED);
  assert.equal(engineMissing(`${SDK_NO_CODEX_TRIPLE}\n`), CODEX_NOT_INSTALLED);
});

test('engineMissing: every other error stays as it is, also Claude Code\'s words (another process may have started it)', () => {
  for (const e of [SDK_NO_CLAUDE, 'Claude Code process exited with code 1', 'ENOSPC: no space left on device, write', 'API Error: 401 Unauthorized', 'I could not find the Codex CLI binaries, so I rebuilt them.', '']) assert.equal(engineMissing(e), null, e);
});

test('a turn\'s error: a missing Codex CLI in the person\'s words, everything else as before', () => {
  assert.equal(turnErrorText(SDK_NO_CODEX, null), CODEX_NOT_INSTALLED);
  assert.equal(turnErrorText('Claude Code process exited with code 1', null), 'Claude Code process exited with code 1');
  assert.equal(turnErrorText(SDK_NO_CLAUDE, null), SDK_NO_CLAUDE);
});

test('the texts say what is missing and how to go on', () => {
  assert.match(CLAUDE_NOT_INSTALLED, /^Claude Code is not installed/);
  assert.match(CLAUDE_NOT_INSTALLED, /Resume/);
  assert.match(CODEX_NOT_INSTALLED, /^The Codex CLI is not installed/);
  assert.match(CODEX_NOT_INSTALLED, /another model/);
  assert.match(CODEX_NOT_INSTALLED, /Resume/);
  assert.doesNotMatch(CLAUDE_NOT_INSTALLED + CODEX_NOT_INSTALLED, /pathToClaudeCodeExecutable|optional dependencies/);
});

test('claudePreflight: a session that starts here needs Claude Code here; one another process starts does not', () => {
  assert.equal(claudePreflight({ startsHere: true, installed: false }), CLAUDE_NOT_INSTALLED);
  assert.equal(claudePreflight({ startsHere: true, installed: true }), null);
  assert.equal(claudePreflight({ startsHere: false, installed: false }), null);
  // TASKDESK_CLAUDE=claude: the spawn looks the name up on the PATH, as before.
  assert.equal(claudePreflight({ startsHere: true, installed: false, forced: 'claude' }), null);
  assert.equal(claudePreflight({ startsHere: true, installed: false, forced: '/opt/x/claude' }), CLAUDE_NOT_INSTALLED);
});

test('no Taskdesk bug and no retry for the texts; Claude Code\'s raw words from elsewhere still offer a report', () => {
  for (const e of [CLAUDE_NOT_INSTALLED, CODEX_NOT_INSTALLED]) {
    assert.ok(notABug(e), e);
    assert.equal(crashRetryDelay(e, 1, 2), null, e);
  }
  assert.equal(notABug(SDK_NO_CLAUDE), false, 'a broken server setup (the wrapper, ssh) is worth a report');
});

test('a task on a computer without Claude Code: the error says so before the session starts, no bug report card, no retry', async () => {
  const id = await turn();
  assert.equal(store.getTask(id)!.status, 'input');
  // Without the check the SDK would start and say "native binary not found at …".
  assert.deepEqual(errorsOf(id), [CLAUDE_NOT_INSTALLED]);
  const events = store.getEvents(id);
  assert.ok(!events.some((e) => e.kind === 'ask'), 'no "Report this error to the Taskdesk team?" card');
  assert.ok(!events.some((e) => e.kind === 'status' && /Trying again/.test(e.text)), 'no retry');
});

test('a claude file that cannot run counts as not installed: checked before the session starts', async () => {
  const plain = path.join(dir, 'plain-claude');
  fs.writeFileSync(plain, 'not a program\n', { mode: 0o644 });
  process.env.TASKDESK_CLAUDE = plain;
  try {
    // Without the check the SDK says "exists but failed to launch".
    assert.deepEqual(errorsOf(await turn()), [CLAUDE_NOT_INSTALLED]);
  } finally {
    process.env.TASKDESK_CLAUDE = NO_CLAUDE;
  }
});

test('a task on an SSH place is not checked here: the place has its own Claude Code', async () => {
  const id = await turn({ place: 'box' });
  assert.ok(fs.existsSync(sshLog), 'the turn went on to the SSH machine');
  assert.ok(!errorsOf(id).includes(CLAUDE_NOT_INSTALLED), errorsOf(id).join('\n'));
});

test('TASKDESK_CLAUDE=claude (a bare name) is not checked: the spawn finds it on the PATH, as before', async () => {
  const started = path.join(dir, 'claude-started');
  fs.writeFileSync(path.join(bin, 'claude'), `#!/bin/sh\necho started >> '${started}'\nexit 1\n`, { mode: 0o755 });
  process.env.TASKDESK_CLAUDE = 'claude';
  try {
    const task = store.createTask({ prompt: 'p', cwd: work, model: 'opus' });
    await send(task.id, 'hello', 'continue', 'person');
    await until('the session started with the claude on the PATH', () => fs.existsSync(started));
    await until('the turn ended', () => !store.getTask(task.id)!.busy);
    assert.ok(!errorsOf(task.id).includes(CLAUDE_NOT_INSTALLED), errorsOf(task.id).join('\n'));
  } finally {
    process.env.TASKDESK_CLAUDE = NO_CLAUDE;
    fs.rmSync(path.join(bin, 'claude'));
  }
});
