// Settings › Profile on the phone apps: the person's own name and "Task names in the app's language" (routes/settings.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'td-profileroutes-'));
process.env.TASKDESK_DATA = path.join(dir, 'data');
process.env.HOME = dir;
process.env.TASKDESK_MOBILE = '0';

const { getSettings } = await import('./settings.ts');
const { callApi } = await import('./tools.ts');
const { LOCAL_CTX } = await import('./ctx.ts');

test('POST /api/settings/name saves the person\'s own name; never an agent, never a bad name', async () => {
  const r = await callApi(LOCAL_CTX, 'POST', '/api/settings/name', { name: 'Kim' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { name: 'Kim' });
  assert.equal(getSettings(null).name, 'Kim');
  assert.equal((await callApi(LOCAL_CTX, 'POST', '/api/settings/name', { name: 'two\nlines' })).status, 400);
  assert.equal((await callApi(LOCAL_CTX, 'POST', '/api/settings/name', {})).status, 400);
  assert.equal((await callApi({ ...LOCAL_CTX, via: 'task-1' }, 'POST', '/api/settings/name', { name: 'Agent' })).status, 403);
  assert.equal(getSettings(null).name, 'Kim');
});

test('POST /api/settings/names-in-app-language toggles namesInAppLanguage; /api/me reports it', async () => {
  const on = await callApi(LOCAL_CTX, 'POST', '/api/settings/names-in-app-language', { on: true });
  assert.deepEqual(on.body, { on: true });
  assert.equal(getSettings(null).namesInAppLanguage, true);
  assert.equal(((await callApi(LOCAL_CTX, 'GET', '/api/me')).body as { namesInAppLanguage?: boolean }).namesInAppLanguage, true);
  const off = await callApi(LOCAL_CTX, 'POST', '/api/settings/names-in-app-language', { on: false });
  assert.deepEqual(off.body, { on: false });
  assert.equal((await callApi(LOCAL_CTX, 'POST', '/api/settings/names-in-app-language', { on: 'yes' })).status, 400);
});
