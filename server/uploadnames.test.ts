// Two files with the same name that arrive in the same millisecond (two attachments of one email, two pasted
// screenshots) must each keep their own bytes: the second must not overwrite the first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'td-upn-'));
process.env.TASKDESK_DATA = path.join(dir, 'data');
process.env.HOME = dir;
process.env.TASKDESK_MOBILE = '0';

const ch = await import('./channels.ts');

test('two same-named files saved in one millisecond are two files', () => {
  const realNow = Date.now;
  Date.now = () => 1_800_000_000_000;
  try {
    const a = ch.saveFile(Buffer.from('first'), 'image.png', 'em', null);
    const b = ch.saveFile(Buffer.from('second'), 'image.png', 'em', null);
    assert.notEqual(a, b);
    assert.equal(fs.readFileSync(a, 'utf8'), 'first');
    assert.equal(fs.readFileSync(b, 'utf8'), 'second');
  } finally {
    Date.now = realNow;
  }
});
