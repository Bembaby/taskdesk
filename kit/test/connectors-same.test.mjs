// `register` skips `claude mcp remove`/`add-json` when the wanted config matches ~/.claude.json
// (lib/connectors.mjs `same`): the comparison must see nested keys, not only top-level ones.
// Run: node --test test/*.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { same } from '../lib/connectors.mjs'

test('same: key order does not matter, at any level', () => {
  const a = { type: 'stdio', command: 'node', args: ['bin', 'run', 'x'], env: { TASKDESK_KIT_HOME: '/cfg/a', LANG: 'en' } }
  const b = { env: { LANG: 'en', TASKDESK_KIT_HOME: '/cfg/a' }, args: ['bin', 'run', 'x'], command: 'node', type: 'stdio' }
  assert.equal(same(a, b), true)
})

test('same: a changed nested value is a change (a key allowlist would serialize env as {})', () => {
  const a = { type: 'stdio', command: 'node', args: ['bin', 'run', 'x'], env: { TASKDESK_KIT_HOME: '/cfg/a' } }
  assert.equal(same(a, { ...a, env: { TASKDESK_KIT_HOME: '/cfg/b' } }), false)
  assert.equal(same(a, { ...a, env: { TASKDESK_KIT_HOME: '/cfg/a', EXTRA: '1' } }), false)
  assert.equal(same(a, { type: 'stdio', command: 'node', args: ['bin', 'run', 'x'] }), false, 'env gone counts too')
})

test('same: a key only one side has is a change', () => {
  // The old allowlist compared a's keys against b's serialization: a key only in b was dropped and read as "same".
  assert.equal(same({ type: 'http', url: 'https://x/mcp' }, { type: 'http', url: 'https://x/mcp', headersHelper: 'h' }), false)
  assert.equal(same({ type: 'http', url: 'https://x/mcp' }, { url: 'https://x/mcp', type: 'http' }), true)
  assert.equal(same({ type: 'http', url: 'https://x/mcp' }, { type: 'http', url: 'https://y/mcp' }), false)
})
