// lib/leveldb.mjs: log records (blocks, fragments, padding, CRC), write batches, the MANIFEST, and a
// write-then-read round trip on a small database built here.
// Run: node --test test/*.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { crc32c, decodeBatch, encodeBatch, logRecord, readDb, readLog, unsnappy, writeDb } from '../lib/leveldb.mjs'

const varint = n => {
  const out = []
  while (n >= 0x80) {
    out.push((n % 128) | 0x80)
    n = Math.floor(n / 128)
  }
  out.push(n)
  return Buffer.from(out)
}
const lp = s => Buffer.concat([varint(Buffer.byteLength(s)), Buffer.from(s)])

/** A database as LevelDB leaves it: CURRENT, a MANIFEST (log 3, last sequence `seq`) and log 000003. */
function makeDb(batches, seq) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-ldb-'))
  const edit = Buffer.concat([varint(1), lp('leveldb.BytewiseComparator'), varint(2), varint(3), varint(3), varint(4), varint(4), varint(seq)])
  fs.writeFileSync(path.join(dir, 'MANIFEST-000002'), logRecord(0, edit))
  fs.writeFileSync(path.join(dir, 'CURRENT'), 'MANIFEST-000002\n')
  let log = Buffer.alloc(0)
  for (const b of batches) log = Buffer.concat([log, logRecord(log.length, b)])
  fs.writeFileSync(path.join(dir, '000003.log'), log)
  return dir
}

test('crc32c matches the reference value', () => {
  assert.equal(crc32c(Buffer.from('123456789')), 0xe3069283)
})

test('a write batch encodes and decodes', () => {
  const b = encodeBatch(41, [
    { key: 'accountUuid', value: '"a"' },
    { key: 'oauthState', value: null },
  ])
  const { entries, lastSeq } = decodeBatch(b)
  assert.equal(lastSeq, 42)
  assert.deepEqual(
    entries.map(e => [e.key, e.value?.toString() ?? null, e.seq]),
    [
      ['accountUuid', '"a"', 41],
      ['oauthState', null, 42],
    ],
  )
})

test('records split across blocks and pad short block ends, as LevelDB writes them', () => {
  const big = Buffer.alloc(80000, 7)
  let log = logRecord(0, Buffer.from('first'))
  log = Buffer.concat([log, logRecord(log.length, big)])
  // fill up to 3 bytes before a block end, so the next record must pad
  const fill = 32768 * 3 - 3 - log.length - 7
  log = Buffer.concat([log, logRecord(log.length, Buffer.alloc(fill, 1))])
  assert.equal(log.length % 32768, 32768 - 3)
  log = Buffer.concat([log, logRecord(log.length, Buffer.from('last'))])
  const r = readLog(log)
  assert.equal(r.clean, true)
  assert.deepEqual(
    r.records.map(x => x.length),
    [5, 80000, fill, 4],
  )
  assert.ok(r.records[1].equals(big))
})

test('trailing block-end zero padding is clean; truncated padding is not', () => {
  const payload = Buffer.alloc(32768 - 3 - 7, 1)
  const record = logRecord(0, payload)
  assert.equal(record.length, 32768 - 3)
  // Full 3-byte zero block padding up to the 32 KiB boundary is valid and clean.
  const padded = Buffer.concat([record, Buffer.alloc(3)])
  assert.deepEqual({ end: readLog(padded).end, clean: readLog(padded).clean }, { end: 32768, clean: true })
  // Truncated block padding (only 2 of 3 bytes) is a torn tail.
  const truncated = Buffer.concat([record, Buffer.alloc(2)])
  assert.deepEqual({ end: readLog(truncated).end, clean: readLog(truncated).clean }, { end: 32768 - 3, clean: false })
})

test('a torn or zero-filled tail is reported, so nothing is appended after it', () => {
  const log = logRecord(0, Buffer.from('ok'))
  assert.equal(readLog(Buffer.concat([log, Buffer.from([1, 2, 3])])).clean, false)
  assert.equal(readLog(Buffer.concat([log, Buffer.alloc(64)])).clean, false)
  const bad = Buffer.from(log)
  bad[bad.length - 1] ^= 1
  assert.equal(readLog(bad).records.length, 0)
})

test('write then read: new values win, deletes remove, other keys stay', () => {
  const dir = makeDb(
    [
      encodeBatch(1, [
        { key: 'accountUuid', value: '"old"' },
        { key: 'oauthState', value: '"x"' },
        { key: 'permissionStorage', value: '{"a":1}' },
      ]),
      encodeBatch(4, [{ key: 'accountUuid', value: '"older-overwritten"' }]),
      encodeBatch(5, [{ key: 'accountUuid', value: '"old"' }]),
    ],
    3,
  )
  const before = readDb(dir)
  assert.equal(before.lastSeq, 5)
  assert.equal(before.values.get('accountUuid'), '"old"')
  writeDb(dir, [
    { key: 'accountUuid', value: '"new"' },
    { key: 'oauthState', value: null },
  ])
  const after = readDb(dir)
  assert.equal(after.lastSeq, 7)
  assert.equal(after.values.get('accountUuid'), '"new"')
  assert.equal(after.values.has('oauthState'), false)
  assert.equal(after.values.get('permissionStorage'), '{"a":1}')
  assert.equal(after.logClean, true)
  fs.rmSync(dir, { recursive: true })
})

test('writeDb refuses a log with a torn tail', () => {
  const dir = makeDb([encodeBatch(1, [{ key: 'k', value: '"v"' }])], 0)
  fs.appendFileSync(path.join(dir, '000003.log'), Buffer.from([9, 9]))
  assert.throws(() => writeDb(dir, [{ key: 'k', value: '"w"' }]), /torn tail/)
  fs.rmSync(dir, { recursive: true })
})

test('snappy: literals and back-references', () => {
  // "abcabcabcabc": literal "abc", then copy 9 bytes from offset 3 (1-byte-offset form)
  const s = Buffer.from([12, (3 - 1) << 2, 0x61, 0x62, 0x63, 0x01 | ((9 - 4) << 2), 3])
  assert.equal(unsnappy(s).toString(), 'abcabcabcabc')
})
