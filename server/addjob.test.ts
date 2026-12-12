// One scheduled job added in code (addjob.ts): the agent's `schedule` tool and New task's Repeat share its rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'td-addjob-'));
process.env.HOME = dir;
process.env.TASKDESK_DATA = path.join(dir, 'data');
fs.mkdirSync(process.env.TASKDESK_DATA, { recursive: true });

const { addJob, checkCron, isOneDateCron } = await import('./addjob.ts');
const store = await import('./store.ts');
const { callApi } = await import('./tools.ts');
const { LOCAL_CTX } = await import('./ctx.ts');

test('a cron is valid, recurring and at most once an hour without a gate', () => {
  const ok = checkCron(' 0  9 * * 1-5 ');
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.cron, '0 9 * * 1-5');
    assert.ok(ok.next > Date.now());
  }
  assert.deepEqual(checkCron('nope'), { ok: false, why: 'invalid' });
  assert.deepEqual(checkCron('0 9 24 12 *'), { ok: false, why: 'one-date' });
  assert.equal(isOneDateCron('0 9 24 12 *'), true);
  const often = checkCron('*/20 * * * *');
  assert.equal(often.ok, false);
  if (!often.ok) assert.equal(often.why, 'often');
  assert.equal(checkCron('*/20 * * * *', 'test -f /tmp/x').ok, true, 'a gate allows more than once an hour');
  assert.equal(checkCron('15 * * * *').ok, true, 'once an hour is fine');
});

test('name-job checks the gate that will remain after the edit', async () => {
  const t = store.createTask({ prompt: 'Check', cwd: dir, model: 'sonnet' });
  const gate = 'echo TASKDESK_SKIP';
  addJob(t.id, { cron: '*/5 * * * *', gate, title: 'Check', prompt: 'Check', tz: 'UTC' });
  const job = () => store.getTask(t.id)!.workflow!.jobs[0];
  const before = { ...job() };
  const events = store.getEvents(t.id).length;
  const edit = (patch: Record<string, unknown>) => callApi(LOCAL_CTX, 'POST', `/api/tasks/${t.id}/name-job`, { jobId: before.id, ...patch });

  for (const patch of [{ gate: '' }, { gate: '  ' }, { gate: '', cron: '*/10 * * * *', title: 'Changed' }]) {
    const result = await edit(patch);
    assert.equal(result.status, 400, JSON.stringify(patch));
    assert.match((result.body as { error: string }).error, /more than once an hour/);
    assert.deepEqual(job(), before);
    assert.equal(store.getEvents(t.id).length, events, 'no success activity');
  }

  assert.equal((await edit({ title: 'Daily check', about: 'Check for changes' })).status, 200);
  assert.deepEqual(job(), { ...before, title: 'Daily check', about: 'Check for changes' });
  assert.equal((await edit({ cron: ' */10   * * * * ' })).status, 200);
  assert.equal(job().cron, '*/10 * * * *');
  assert.equal(job().gate, gate);
  assert.equal((await edit({ cron: '0 * * * *', gate: '' })).status, 200);
  assert.equal(job().gate, undefined);
  const hourly = { ...job() };
  assert.equal((await edit({ gate, tz: 'Europe/Berlin' })).status, 200);
  assert.deepEqual(job(), { ...hourly, gate });
  assert.equal((await edit({ gate: '' })).status, 200);
  assert.deepEqual(job(), hourly);
  assert.equal((await edit({ gate, cron: '*/5 * * * *' })).status, 200);
  assert.equal(job().gate, gate);
});

test('a person’s job: fresh runs with every connector; the same cron again replaces it and keeps its id', () => {
  const t = store.createTask({ prompt: 'Summarize my inbox', cwd: dir, model: 'sonnet' });
  addJob(t.id, { cron: '0 9 * * 1-5', prompt: 'Summarize my inbox', fresh: true, connectors: null, about: 'Summarizes the inbox', title: 'Inbox summary' });
  const j = store.getTask(t.id)!.workflow!.jobs;
  assert.equal(j.length, 1);
  assert.equal(j[0].fresh, true);
  assert.equal(j[0].connectors, undefined, 'no list: every connector of the task');
  assert.equal(j[0].about, 'Summarizes the inbox');
  assert.equal(j[0].title, 'Inbox summary');
  addJob(t.id, { cron: '0 9 * * 1-5', prompt: 'Summarize my inbox', connectors: [] });
  const again = store.getTask(t.id)!.workflow!.jobs;
  assert.equal(again.length, 1);
  assert.equal(again[0].id, j[0].id);
  assert.deepEqual(again[0].connectors, []);
  assert.ok(store.getEvents(t.id).some((e) => e.kind === 'activity' && e.text.startsWith('Scheduled 0 9 * * 1-5')));
});
