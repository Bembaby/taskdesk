// The decision stack on every client (docs/cards.md "Decision stack"): which card shows, in which order, what it waits
// for, the counts. Pure. The iPhone (ios/Taskdesk/Stack.swift) and Android (Stack.kt) port these rules and run the
// cases of stack.cases.json, like web/stack.test.ts: change them together.
import type { ChatEvent, StackCard, StackData } from './api.ts';

export type StackEv = Extract<ChatEvent, { kind: 'stack' }>;

/** A card that waits for the person: open, or brought back by the agent. */
export const waitingCard = (c: Pick<StackCard, 'state'>) => c.state === 'open' || c.state === 'back';
/** Every card the person sees in the order (not the withdrawn ones). */
export const shownCards = (s: StackData) => s.cards.filter((c) => c.state !== 'withdrawn');

/** The stack that waits for the person: the newest one not closed, not rewound, with a card that waits. */
export function openStackOf(events: ChatEvent[]): StackEv | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.kind === 'stack' && !e.hidden && !e.closed && e.cards.some(waitingCard)) return e;
  }
  return null;
}

/** The waiting cards in the order the person goes through them: the stack's order, the skipped ones at the end (in the
 *  order they were skipped). */
export function queueOf(s: StackData, skipped: string[] = []): string[] {
  const wait = s.cards.filter(waitingCard).map((c) => c.id);
  const later = skipped.filter((id) => wait.includes(id));
  return [...wait.filter((id) => !later.includes(id)), ...later];
}

/** The card on screen: `at` when the person moved to it (also a decided one, to see or change it), else the first that
 *  waits. null: nothing waits and nothing was picked. */
export function currentOf(s: StackData, skipped: string[] = [], at?: string | null): StackCard | null {
  const shown = shownCards(s);
  if (at) {
    const c = shown.find((x) => x.id === at);
    if (c) return c;
  }
  const first = queueOf(s, skipped)[0];
  return first ? (shown.find((c) => c.id === first) ?? null) : null;
}

/** After a pick or a skip: the next waiting card after `from` in the queue (wrapping), else the first one, else null. */
export function nextAfter(s: StackData, skipped: string[], from: string | null): string | null {
  const q = queueOf(s, skipped).filter((id) => id !== from);
  if (!q.length) return null;
  const order = shownCards(s).map((c) => c.id);
  const at = from ? order.indexOf(from) : -1;
  return q.find((id) => order.indexOf(id) > at && !skipped.includes(id)) ?? q[0];
}

/** ←: the card before `from` in the stack's order (decided ones too), or null at the start. */
export function previousOf(s: StackData, from: string | null): string | null {
  const order = shownCards(s).map((c) => c.id);
  const i = from ? order.indexOf(from) : order.length;
  return i > 0 ? order[i - 1] : null;
}

/** The cards this one waits for (its `after`) that are not decided yet. It can still be decided. */
export function waitsFor(s: StackData, c: StackCard): string[] {
  return (c.after ?? []).filter((id) => {
    const o = s.cards.find((x) => x.id === id);
    return !!o && waitingCard(o);
  });
}

export type StackCounts = { total: number; waiting: number; decided: number; running: number; done: number; failed: number; withdrawn: number };

export function countsOf(s: StackData): StackCounts {
  const n = (f: (c: StackCard) => boolean) => s.cards.filter(f).length;
  return {
    total: shownCards(s).length,
    waiting: n(waitingCard),
    // decided in the wide sense: the person's part is done (it may run, be done or have failed since)
    decided: n((c) => c.state === 'decided' || c.state === 'running' || c.state === 'done' || c.state === 'failed'),
    running: n((c) => c.state === 'running'),
    done: n((c) => c.state === 'done'),
    failed: n((c) => c.state === 'failed'),
    withdrawn: n((c) => c.state === 'withdrawn'),
  };
}

/** "10 of 31": the card's place among the shown cards. */
export function positionOf(s: StackData, id: string): { n: number; of: number } {
  const order = shownCards(s);
  return { n: order.findIndex((c) => c.id === id) + 1, of: order.length };
}

/** The word for a card's state in the overview (the clients translate it). */
export const STATE_WORD: Record<StackCard['state'], string> = {
  open: 'open',
  back: 'came back',
  decided: 'decided',
  running: 'running',
  done: 'done',
  failed: 'failed',
  withdrawn: 'withdrawn',
};

/** The stack's one line when folded in the chat: "18 done · 3 running · 2 wait". Zero counts are left out. */
export function stackLine(s: StackData): string {
  const c = countsOf(s);
  const decidedOnly = c.decided - c.running - c.done - c.failed;
  const parts: string[] = [];
  if (c.done) parts.push(`${c.done} done`);
  if (c.running) parts.push(`${c.running} running`);
  if (decidedOnly) parts.push(`${decidedOnly} decided`);
  if (c.failed) parts.push(`${c.failed} failed`);
  if (c.waiting) parts.push(`${c.waiting} wait${c.waiting === 1 ? 's' : ''}`);
  if (c.withdrawn) parts.push(`${c.withdrawn} withdrawn`);
  return parts.join(' · ') || 'empty';
}

/** Whether Undo (or "Change") is offered on a decided card: while the agent has not started it. Running or done ones
 *  ask the agent instead (the server decides; the button says "Ask to undo"). */
export const undoKind = (c: StackCard): 'undo' | 'ask' | null => (!c.decision ? null : c.state === 'decided' ? 'undo' : c.state === 'withdrawn' ? null : 'ask');
