import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'td-resumejob-'));
process.env.TZ = 'UTC';
process.env.TASKDESK_DATA = dir;
process.env.HOME = dir;
const people = ['ana', 'bob'].map((id, i) => ({
  id, name: id, logins: [`${id}@example.com`], linuxUser: `td-${id}`, admin: false,
  git: { name: id, email: `${id}@example.com` }, gateway: { port: 7400 + i }, accountOrder: [], allowAgentWake: 'no',
}));
fs.writeFileSync(path.join(dir, 'people.json'), JSON.stringify({ people }));
const store = await import('./store.ts');
const { addJob } = await import('./addjob.ts');
const { callApi } = await import('./tools.ts');
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));

test("Resume uses the owner's current zone for the first run unless the job has its own", async (t) => {
  let now = Date.parse('2026-12-14T08:00:00Z');
  t.mock.method(Date, 'now', () => now);
  const la = 'America/Los_Angeles';
  const caller = (person: string) => ({ person, actor: { kind: 'person', person } } as const);
  const zone = async (owner: string, timeZone: string) => {
    assert.equal((await callApi(caller(owner), 'POST', '/api/settings', { timeZone })).status, 200);
  };
  const daily = (owner: string, tz?: string) => {
    const { id } = store.createTask({ owner, cwd: dir, prompt: 'Daily', model: 'sonnet' });
    addJob(id, { cron: '0 9 * * *', prompt: 'Daily', title: 'Daily', tz });
    const job = () => store.getTask(id)!.workflow!.jobs[0];
    const post = async (action: string) => {
      assert.equal((await callApi(caller(owner), 'POST', `/api/tasks/${id}/${action}`, { jobId: job().id })).status, 200);
    };
    return { id, job, post };
  };

  // Jobs created before the app first reports a zone follow the person.
  const legacy = daily('ana');
  const pinned = daily('ana', la);
  const other = daily('bob');
  const overdue = daily('ana');
  await zone('ana', la);
  await zone('bob', la);
  now = Date.parse('2026-12-14T13:00:00Z');
  const west = Date.parse('2026-12-14T17:00:00Z');
  const east = Date.parse('2026-12-14T14:00:00Z');
  for (const task of [legacy, pinned, other, overdue]) {
    assert.equal(task.job().nextRunAt, west);
    await task.post('pause-job');
  }
  await zone('ana', 'America/New_York');
  assert.ok(store.flushTasks());
  const reloaded: typeof store = await import(new URL('./store.ts?restart', import.meta.url).href);
  const saved = reloaded.getTask(legacy.id)!.workflow!.jobs[0];
  assert.equal(saved.nextRunAt, east);
  assert.ok(saved.paused);
  for (const task of [legacy, pinned, other]) {
    assert.ok(task.job().paused);
    await task.post('resume-job');
    assert.equal(task.job().paused, null);
    assert.equal(task.job().nextRunAt, task === legacy ? east : west);
  }
  assert.equal(legacy.job().tz, undefined);
  now = Date.parse('2026-12-14T16:00:00Z');
  assert.equal(overdue.job().nextRunAt, east);
  await zone('ana', la);
  assert.equal(legacy.job().nextRunAt, east, 'leave active runs already due alone');
  assert.equal(overdue.job().nextRunAt, west, 'a paused run can be in the future again');
  assert.ok(overdue.job().paused);
  now = Date.parse('2026-12-14T18:00:00Z');
  await legacy.post('resume-job');
  assert.equal(legacy.job().nextRunAt, east, 'repeating Resume must not skip a run already due');
  await overdue.post('resume-job');
  assert.equal(overdue.job().nextRunAt, Date.parse('2026-12-15T17:00:00Z'), 'skip the run missed while paused');
});
