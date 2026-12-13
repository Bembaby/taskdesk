// The accounts lock (lib/accounts.mjs) creates CONFIG_DIR when it does not exist yet (fresh install or
// custom TASKDESK_KIT_HOME), skips while another process holds a live lock, and clears a stale lock.
// Run: node --test test/accounts.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ckaccounts-')))
const kitHome = path.join(root, 'nested', 'kit')
const lockDir = path.join(kitHome, 'accounts.lock')
process.env.HOME = root
process.env.TASKDESK_KIT_HOME = kitHome
const accounts = await import('../lib/accounts.mjs')

test('renewSaved creates missing CONFIG_DIR instead of throwing ENOENT on lock()', async () => {
  fs.rmSync(kitHome, { recursive: true, force: true })
  assert.equal(fs.existsSync(kitHome), false)

  const res = await accounts.renewSaved({
    io: {
      read: () => null,
      write: () => {},
      live: () => null,
    },
  })

  assert.deepEqual(res, [])
  assert.equal(fs.existsSync(kitHome), true)
  assert.equal(fs.existsSync(lockDir), false, 'lock is released after renewSaved')
})

test('use() creates missing CONFIG_DIR instead of throwing ENOENT on withLock()', async () => {
  fs.rmSync(kitHome, { recursive: true, force: true })
  assert.equal(fs.existsSync(kitHome), false)

  await assert.rejects(() => accounts.use('missing@example.com'), /No saved account "missing@example\.com"/)
  assert.equal(fs.existsSync(kitHome), true)
  assert.equal(fs.existsSync(lockDir), false, 'lock is released after use() throws')
})

test('renewSaved skips while a live accounts.lock directory exists', async () => {
  fs.mkdirSync(lockDir, { recursive: true })
  let readCalled = false
  try {
    const res = await accounts.renewSaved({
      io: {
        read: () => {
          readCalled = true
          return null
        },
        write: () => {},
        live: () => null,
      },
    })
    assert.deepEqual(res, [])
    assert.equal(readCalled, false)
    assert.equal(fs.existsSync(lockDir), true, 'live lock is left untouched')
  } finally {
    fs.rmSync(lockDir, { recursive: true, force: true })
  }
})

test('renewSaved clears a stale accounts.lock directory and proceeds', async () => {
  fs.mkdirSync(lockDir, { recursive: true })
  const stale = new Date(Date.now() - 5 * 60 * 1000)
  fs.utimesSync(lockDir, stale, stale)

  const res = await accounts.renewSaved({
    io: {
      read: () => null,
      write: () => {},
      live: () => null,
    },
  })

  assert.deepEqual(res, [])
  assert.equal(fs.existsSync(lockDir), false, 'stale lock is replaced and released')
})

test.after(() => fs.rmSync(root, { recursive: true, force: true }))
