// Settings › Default folder (POST /api/settings {defaultFolder}): only an existing folder in the home folder, kept as
// `~/…`; null or '' clears it. The folder choice itself is tested in folderpick.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'td-defaultfolder-'));
fs.mkdirSync(path.join(dir, 'data', 'events'), { recursive: true });
process.env.TASKDESK_DATA = path.join(dir, 'data');
process.env.HOME = dir;
process.env.TASKDESK_MOBILE = '0';
process.env.TASKDESK_CLAUDE = path.join(dir, 'no-claude');

const { callApi } = await import('./tools.ts');
const { LOCAL_CTX } = await import('./ctx.ts');
const { getSettings } = await import('./settings.ts');

test('default folder: a folder in home is kept as ~/…, others are refused, null clears it', async () => {
  const inside = fs.mkdtempSync(path.join(os.homedir(), 'project-'));
  try {
    const r = await callApi(LOCAL_CTX, 'POST', '/api/settings', { defaultFolder: inside });
    assert.equal(r.status, 200);
    assert.equal(getSettings().defaultFolder, `~/${path.basename(inside)}`);
    assert.equal((await callApi(LOCAL_CTX, 'POST', '/api/settings', { defaultFolder: '/' })).status, 400);
    assert.equal((await callApi(LOCAL_CTX, 'POST', '/api/settings', { defaultFolder: '~/no-such-folder-td' })).status, 400);
    assert.equal((await callApi(LOCAL_CTX, 'POST', '/api/settings', { defaultFolder: 3 })).status, 400);
    assert.equal(getSettings().defaultFolder, `~/${path.basename(inside)}`);
    assert.equal((await callApi(LOCAL_CTX, 'POST', '/api/settings', { defaultFolder: null })).status, 200);
    assert.equal(getSettings().defaultFolder, null);
  } finally {
    fs.rmSync(inside, { recursive: true, force: true });
  }
});
