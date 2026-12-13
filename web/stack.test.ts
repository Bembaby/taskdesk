// The decision stack's shared rules: every case of stack.cases.json (the phone apps run the same file).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as S from './stack.ts';
import type { ChatEvent, StackData } from './api.ts';

type Case = { name: string; fn: string; skipped?: string[]; at?: string | null; from?: string | null; card?: string; events?: ChatEvent[]; want: unknown };
const file = JSON.parse(fs.readFileSync(new URL('./stack.cases.json', import.meta.url), 'utf8')) as { stack: StackData; cases: Case[] };

for (const c of file.cases) {
  test(c.name, () => {
    const s = file.stack;
    const card = (id: string) => s.cards.find((x) => x.id === id)!;
    const got = (() => {
      switch (c.fn) {
        case 'queueOf':
          return S.queueOf(s, c.skipped);
        case 'currentOf':
          return S.currentOf(s, c.skipped, c.at)?.id ?? null;
        case 'nextAfter':
          return S.nextAfter(s, c.skipped ?? [], c.from ?? null);
        case 'previousOf':
          return S.previousOf(s, c.from ?? null);
        case 'waitsFor':
          return S.waitsFor(s, card(c.card!));
        case 'countsOf':
          return S.countsOf(s);
        case 'positionOf':
          return S.positionOf(s, c.card!);
        case 'stackLine':
          return S.stackLine(s);
        case 'undoKind':
          return S.undoKind(card(c.card!));
        case 'openStackOf':
          return S.openStackOf(c.events!)?.id ?? null;
        default:
          throw new Error(`unknown fn ${c.fn}`);
      }
    })();
    assert.deepEqual(got, c.want);
  });
}
