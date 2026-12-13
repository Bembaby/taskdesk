import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';
import { capOutput } from './capout.ts';

/** A child whose stdout keeps streaming until it is killed (a login profile that prints without end). */
function endless() {
  const child = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough(), killed: [] as unknown[] });
  const kill = (sig?: unknown) => {
    child.killed.push(sig);
    return true;
  };
  return Object.assign(child, { kill });
}

test('keeps the output under the cap and stops nothing below it', () => {
  const c = endless();
  const out = capOutput(c, [c.stdout, c.stderr], 10);
  c.stdout.write('hello');
  c.stderr.write('abc');
  assert.equal(out.text, 'helloabc');
  assert.equal(out.over, false);
  assert.deepEqual(c.killed, []);
});

test('a child that streams past the cap is SIGKILLed and nothing more is kept', () => {
  const c = endless();
  const out = capOutput(c, [c.stdout], 64 * 1024);
  const chunk = Buffer.alloc(4096, 'x');
  for (let i = 0; i < 1000; i++) c.stdout.write(chunk); // 4 MB, far past the cap
  assert.equal(out.over, true);
  assert.equal(out.text.length, 64 * 1024);
  assert.deepEqual(c.killed, ['SIGKILL']);
});

test('exactly the cap is not over it', () => {
  const c = endless();
  const out = capOutput(c, [c.stdout], 8);
  c.stdout.write('12345678');
  assert.equal(out.over, false);
  c.stdout.write('9');
  assert.equal(out.over, true);
  assert.equal(out.text, '12345678');
});

test('a real process that prints without end is ended', async () => {
  const child = spawn('yes', [], { stdio: ['ignore', 'pipe', 'ignore'] });
  const out = capOutput(child, [child.stdout], 1024 * 1024);
  const [code, signal] = (await new Promise((r) => child.once('exit', (...a) => r(a)))) as [number | null, string | null];
  assert.equal(code, null);
  assert.equal(signal, 'SIGKILL');
  assert.equal(out.over, true);
  assert.ok(out.text.length <= 1024 * 1024);
});
