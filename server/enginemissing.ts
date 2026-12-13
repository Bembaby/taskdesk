// An engine that is not installed where its session starts. Claude Code (claudebin.ts finds it): a session this
// service starts itself is checked before it starts (`claudePreflight`). The Codex CLI (bundled with
// @openai/codex-sdk, `codexBin` in providers.ts): the SDK's own words become the person's text (`engineMissing`).
// "is not installed" keeps both out of bug report offers (`notABug`); neither is retried. Tests enginemissing*.test.ts.

export const CLAUDE_NOT_INSTALLED =
  'Claude Code is not installed here, so the agent cannot start. Install it (on a computer the welcome tour does it, or: curl -fsSL https://claude.ai/install.sh | bash), then press Resume.';
export const CODEX_NOT_INSTALLED =
  'The Codex CLI is not installed here (it comes with Taskdesk), so the agent cannot start. Pick another model for this task (Model…, ⌘⇧M) or install Taskdesk again, then press Resume.';

/** The Codex SDK's words when its CLI binary for this machine is not there (`findCodexPath`). */
const SDK_NO_CODEX = /^Unable to locate Codex CLI binaries\b/;

/** The person's text for an SDK error that means the engine is not installed, else null (the error stays as it is). */
export function engineMissing(error: string): string | null {
  return SDK_NO_CODEX.test(error.trim()) ? CODEX_NOT_INSTALLED : null;
}

/**
 * Before a Claude Code session starts: it needs Claude Code on this machine when this service starts the process
 * itself. Another place (an SSH machine, the person's Mac) or the run-as wrapper starts it there, with its own install.
 * `TASKDESK_CLAUDE` set to a bare name (`claude`) is looked up on the PATH by the spawn itself: not checked here.
 */
export function claudePreflight(o: { startsHere: boolean; installed: boolean; forced?: string }): string | null {
  if (!o.startsHere || o.installed) return null;
  if (o.forced && !o.forced.includes('/')) return null;
  return CLAUDE_NOT_INSTALLED;
}
