import { test } from "node:test";
import assert from "node:assert/strict";
import { KEEP_MS, loadCardDraft, saveCardDraft } from "./carddraft.ts";

function mem() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
    m,
  };
}

test("a card's draft comes back per card and part", () => {
  const s = mem();
  saveCardDraft("a", "pages", { at: 1, states: [{ picked: [], other: "Ja", skipped: false }] }, s);
  saveCardDraft("a", "fields", ["x"], s);
  assert.deepEqual(loadCardDraft("a", "pages", s), { at: 1, states: [{ picked: [], other: "Ja", skipped: false }] });
  assert.deepEqual(loadCardDraft("a", "fields", s), ["x"]);
  assert.equal(loadCardDraft("b", "pages", s), undefined);
  saveCardDraft("a", "fields", undefined, s);
  assert.equal(loadCardDraft("a", "fields", s), undefined);
});

test("old drafts go, a broken one reads as none", () => {
  const s = mem();
  saveCardDraft("old", "fields", ["x"], s, 1000);
  s.setItem("carddraft:bad:fields", "{");
  assert.equal(loadCardDraft("bad", "fields", s), undefined);
  saveCardDraft("new", "fields", ["y"], s, 1000 + KEEP_MS + 1);
  assert.equal(loadCardDraft("old", "fields", s), undefined);
  assert.equal(s.m.has("carddraft:bad:fields"), false);
  assert.deepEqual(loadCardDraft("new", "fields", s), ["y"]);
});
