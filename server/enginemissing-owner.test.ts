// A shared server: the run-as wrapper starts each person's Claude Code as them (runas.ts), with the server's own
// install. The service user having no Claude Code of its own is no reason to stop the turn (enginemissing.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { until } from './testuntil.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'td-enginemissing-owner-'));
const data = path.join(dir, 'data');
const log = path.join(dir, 'log');
const work = path.join(dir, 'work');
for (const d of [data, log, work]) fs.mkdirSync(d);
process.env.TASKDESK_DATA = data;
process.env.HOME = dir;
process.env.TASKDESK_PEOPLE_HOME = log;
process.env.TASKDESK_MODE = 'server';
process.env.TASKDESK_CRASH_RETRIES = '0';
process.env.TASKDESK_ACCOUNT_USAGE = 'off';
process.env.TASKDESK_SECRETS_DIR = path.join(dir, 'secrets');
for (const k of Object.keys(process.env)) if (k.startsWith('TASKDESK_ACCOUNT_') && k !== 'TASKDESK_ACCOUNT_USAGE') delete process.env[k];
process.env.TASKDESK_ACCOUNT_TEST_TOKEN = 'tok-test-123';
process.env.TASKDESK_ACCOUNT_TEST_EMAIL = 'team@example.com';
process.env.TASKDESK_ACCOUNT_TEST_SHARED = '*';
// The wrapper records each start and fails like a session that ends at once.
fs.writeFileSync(path.join(dir, 'sudo'), `#!/bin/bash\n[ "$1" = -n ] || exit 1\nshift\nexec "$@"\n`, { mode: 0o755 });
fs.writeFileSync(path.join(dir, 'taskdesk-as'), `#!/bin/bash\necho "$*" >> '${log}/started'\nexit 1\n`, { mode: 0o755 });
process.env.TASKDESK_RUNAS_SUDO = path.join(dir, 'sudo');
process.env.TASKDESK_RUNAS_WRAPPER = path.join(dir, 'taskdesk-as');
// No Claude Code for the service user itself.
process.env.TASKDESK_CLAUDE = path.join(dir, 'no-claude');

const person = (id: string, name: string, admin: boolean) => ({ id, name, logins: [`${id}@example.com`], linuxUser: `td-${id}`, admin, git: { name, email: `${id}@example.com` }, gateway: { port: 1 }, accountOrder: [], allowAgentWake: 'notify' });
fs.writeFileSync(path.join(data, 'people.json'), JSON.stringify({ people: [person('sam', 'Sam', true)] }));
fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ name: 'Server' }));

const store = await import('./store.ts');
const { send } = await import('./runner.ts');
const { CLAUDE_NOT_INSTALLED } = await import('./enginemissing.ts');

test('a person\'s session through the run-as wrapper is not checked against the service user\'s Claude Code', async () => {
  const task = store.createTask({ prompt: 'p', cwd: work, model: 'opus', owner: 'sam', createdBy: { kind: 'person', person: 'sam' } });
  await send(task.id, 'hello', 'continue', 'person', undefined, { person: 'sam' });
  await until('the wrapper was asked to start the session', () => fs.existsSync(path.join(log, 'started')));
  await until('the turn ended', () => !store.getTask(task.id)!.busy);
  const errors = store.getEvents(task.id).filter((e) => e.kind === 'error').map((e) => (e.kind === 'error' ? e.text : ''));
  assert.ok(!errors.includes(CLAUDE_NOT_INSTALLED), errors.join('\n'));
});
