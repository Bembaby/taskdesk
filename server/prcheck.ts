// "Done" means shipped: a done card (report_done) has Archive on it, so it must not come while the task's pull request
// is still open. report_done (tools.ts) reads the GitHub PRs its summary and links name and asks GitHub for their state
// with the person's own `gh` login (multiplayer: as the person). A PR that is still open turns the report back to the
// agent: merge it where the rules allow, else ask for the merge on a question card. Unknown states (no gh, no login,
// offline, no access) never block.
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { cleanEnv } from './env.ts';
import { GH_OUT_CAP, capOutput } from './capout.ts';
import type { Person } from './people.ts';
import { runAs } from './runas.ts';

export type PrRef = { repo: string; num: number; url: string };

const PR_URL = /https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/pull\/(\d+)/g;
const SAFE = /^[A-Za-z0-9_.-]+$/;

/** The GitHub pull requests named in these texts (summary, link URLs), each once, at most 5. */
export function prRefs(texts: string[]): PrRef[] {
  const out = new Map<string, PrRef>();
  for (const t of texts) {
    for (const m of t.matchAll(PR_URL)) {
      const [, owner, name, n] = m;
      if (!SAFE.test(owner) || !SAFE.test(name) || [owner, name].some((p) => p === '.' || p === '..')) continue;
      const repo = `${owner}/${name}`;
      const num = Number(n);
      const key = `${repo.toLowerCase()}#${num}`;
      if (!out.has(key)) out.set(key, { repo, num, url: `https://github.com/${repo}/pull/${num}` });
    }
  }
  return [...out.values()].slice(0, 5);
}

/** `gh api repos/o/r/pulls/n --jq .state` output: "open", "closed", or null for anything else. */
export function parseState(out: string): 'open' | 'closed' | null {
  const s = out.trim().split('\n').pop()?.trim();
  return s === 'open' || s === 'closed' ? s : null;
}

/** The state of one PR as the person's `gh` sees it; null when it cannot tell. */
function prState(person: Person | undefined, ref: PrRef): Promise<'open' | 'closed' | null> {
  const api = `repos/${ref.repo}/pulls/${ref.num}`;
  return new Promise((resolve) => {
    let settled = false;
    const done = (v: 'open' | 'closed' | null) => {
      if (!settled) {
        settled = true;
        resolve(v);
      }
    };
    if (person) {
      let child: ReturnType<typeof runAs>;
      try {
        child = runAs(person, 'pty', ['-c', 'exec gh api "$1" --jq .state 2>/dev/null', 'taskdesk-pr', api], {
          cwd: path.join(process.env.TASKDESK_PEOPLE_HOME ?? '/home', person.linuxUser),
          unit: `td-pr-${randomUUID().replace(/-/g, '').slice(0, 12)}`,
        });
      } catch {
        return done(null);
      }
      const out = capOutput(child, [child.stdout], GH_OUT_CAP);
      child.stderr?.resume();
      const timer = setTimeout(() => (child.kill(), done(null)), 15_000);
      child.once('error', () => (clearTimeout(timer), done(null)));
      child.once('exit', (code) => (clearTimeout(timer), done(code === 0 && !out.over ? parseState(out.text) : null)));
      return;
    }
    execFile('gh', ['api', api, '--jq', '.state'], { env: cleanEnv(), timeout: 15_000 }, (err, out) => done(err ? null : parseState(String(out))));
  });
}

/** The PRs among `refs` that are still open (not merged, not closed). */
export async function openPrs(person: Person | undefined, refs: PrRef[]): Promise<PrRef[]> {
  const states = await Promise.all(refs.map((r) => prState(person, r)));
  return refs.filter((_, i) => states[i] === 'open');
}
