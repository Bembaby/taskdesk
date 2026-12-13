// Fresh scheduled runs (WorkflowJob.fresh) that end with an open card (#1812): two overlapping ones must not clobber
// each other in Task.freshCards, or an answer to the older card would land in the wrong (or the task's cold) session.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'td-freshcards-'));
process.env.TASKDESK_DATA = path.join(dir, 'data');
fs.mkdirSync(process.env.TASKDESK_DATA, { recursive: true });

const { freshCardFor, withoutFreshCard } = await import('./runner.ts');

const fr = (jobId: string, sessionId: string) => ({ jobId, sessionId, lastUuid: null, startedAt: 100 });

test('freshCardFor: finds the run whose session the card names; null when it names none, or there is nothing to search', () => {
  const a = fr('j1', 'session-a');
  const b = fr('j2', 'session-b');
  assert.equal(freshCardFor([a, b], 'session-b'), b);
  assert.equal(freshCardFor([a, b], 'session-c'), null, 'no run has this session');
  assert.equal(freshCardFor([a, b], undefined), null, 'no card names a fresh session at all');
  assert.equal(freshCardFor(null, 'session-a'), null);
  assert.equal(freshCardFor([], 'session-a'), null);
});

test('withoutFreshCard: takes only the matched run out; the others (#1812) stay; null once none are left', () => {
  const a = fr('j1', 'session-a');
  const b = fr('j2', 'session-b');
  assert.deepEqual(withoutFreshCard([a, b], a), [b]);
  assert.deepEqual(withoutFreshCard([a, b], b), [a]);
  assert.equal(withoutFreshCard([a], a), null, 'the last one leaves null, not []');
  assert.deepEqual(withoutFreshCard([a, b], null), [a, b], 'nothing matched: the list is untouched');
  assert.equal(withoutFreshCard(null, a), null);
});

// The regression itself, against Task.freshCards directly (store.ts), the way afterTurn and runTurn read and write it:
// job A's run ends with a card and is recorded; before it is answered, job B's run also ends with its own card.
// Before the fix freshCards was a single slot, so B's afterTurn silently overwrote A's entry.
test("two fresh runs that each end with an open card: the second does not drop the first's (#1812)", async () => {
  const store = await import('./store.ts');
  type Ask = Extract<ReturnType<typeof store.getEvents>[number], { kind: 'ask' }>;
  const t = store.createTask({ prompt: 'p', cwd: dir, model: 'm' });
  const a = fr('job-a', 'session-a');
  const b = fr('job-b', 'session-b');
  const cardA = store.addEvent(t.id, { kind: 'ask', question: 'A?', options: [], links: [], commands: [], freshSession: a.sessionId }) as Ask;
  // afterTurn's write for job A's run ending with that card open (server/runner.ts).
  store.updateTask(t.id, { freshRun: null, freshCards: [a] });
  // Job B's run starts and also ends with a card of its own, before A is answered.
  const cardB = store.addEvent(t.id, { kind: 'ask', question: 'B?', options: [], links: [], commands: [], freshSession: b.sessionId }) as Ask;
  const priorToB = (store.getTask(t.id)?.freshCards ?? []).filter((c) => c.sessionId !== b.sessionId);
  store.updateTask(t.id, { freshRun: null, freshCards: [...priorToB, b] });

  // A's card must still resolve to A's session: the person has not answered it yet.
  const cards = store.getTask(t.id)?.freshCards ?? null;
  assert.equal(freshCardFor(cards, cardA.freshSession), a, "A's run is still found after B also left a card");
  assert.equal(freshCardFor(cards, cardB.freshSession), b);

  // The person answers A (older card): runTurn resumes A's session and leaves B's card findable for its own answer.
  const matched = freshCardFor(cards, cardA.freshSession);
  assert.equal(matched, a);
  const after = withoutFreshCard(cards, matched);
  assert.deepEqual(after, [b], "B's open card is untouched by A's answer");
});
