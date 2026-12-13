import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';

const { tildePath } = await import('./tools.ts');

test('tildePath: only a real home-dir prefix becomes ~', () => {
  const home = path.join('/', 'home', 'deploy');
  assert.equal(tildePath(path.join(home, 'work'), home), `~${path.sep}work`);
  assert.equal(tildePath(home, home), '~');
  // The same text mid-path is not a home dir; String.replace would have rewritten it to /srv~/work.
  assert.equal(tildePath(path.join('/', 'srv', 'home', 'deploy', 'work'), home), path.join('/', 'srv', 'home', 'deploy', 'work'));
  assert.equal(tildePath(path.join('/srv', 'work'), home), path.join('/srv', 'work'));
  // /home/deployx shares the text but not the boundary.
  assert.equal(tildePath(`${home}x`, home), `${home}x`);
  assert.equal(tildePath(undefined, home), '');
});
