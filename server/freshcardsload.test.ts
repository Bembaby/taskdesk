// A tasks.json written before #1812 has Task.freshCards as a single FreshRun object, not a list. load() must read
// that as a one-item list, so the card it names still resolves instead of silently never matching again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'td-freshcardsload-'));
const data = path.join(dir, 'data');
fs.mkdirSync(path.join(data, 'events'), { recursive: true });
process.env.TASKDESK_DATA = data;
process.env.HOME = dir;
process.env.TASKDESK_MOBILE = '0';

const oldShapeFreshCards = { jobId: 'job-a', sessionId: 'session-a', lastUuid: null, startedAt: 100 };
const task = {
  id: 't-old-freshcards', title: 'Old task', prompt: 'p', cwd: dir, model: 'm', status: 'input', busy: false,
  pending: 'ask', sessionId: null, autoTurns: 0, costUsd: 0, createdAt: 1, updatedAt: 1, viewAt: 1, queue: [], lastMode: 'continue',
  freshCards: oldShapeFreshCards,
};
fs.writeFileSync(path.join(data, 'tasks.json'), JSON.stringify([task]));

// load() runs once, at this first import: the file above is what it reads.
const store = await import('./store.ts');
const { freshCardFor } = await import('./runner.ts');

test('a single-object freshCards from before #1812 loads as a one-item list, not dropped or left as an object', () => {
  const loaded = store.getTask('t-old-freshcards')?.freshCards;
  assert.ok(Array.isArray(loaded), `expected an array, got ${JSON.stringify(loaded)}`);
  assert.deepEqual(loaded, [oldShapeFreshCards]);
  assert.deepEqual(freshCardFor(loaded, 'session-a'), oldShapeFreshCards, 'the old card still resolves to its run');
});
