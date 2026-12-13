// Local speech models on disk: downloaded on the person's click from the pinned
// Hugging Face revision, resumed after a stop or a restart (a fixed .part name), checked by size and SHA-256 before
// use. A copy the Hugging Face cache already holds is linked instead of downloaded again. One folder
// for the whole machine (<data>/speech/models): the models are public files, every person of a server shares them.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { DATA_DIR } from '../store.ts';
import { SILERO, modelUrl, speechModel, type SpeechModel } from './catalog.ts';

type ModelFile = Pick<SpeechModel, 'id' | 'revision' | 'filename' | 'size' | 'sha256'>;
export type ModelState = 'downloadable' | 'downloading' | 'verifying' | 'installed';

export const MODELS_DIR = process.env.TASKDESK_SPEECH_MODELS || path.join(DATA_DIR, 'speech', 'models');
const fileOf = (m: ModelFile) => path.join(MODELS_DIR, path.basename(m.filename));
const okOf = (m: ModelFile) => `${fileOf(m)}.ok`;

type Running = { downloaded: number; verifying: boolean; abort: AbortController; done: Promise<string>; error?: string };
const running = new Map<string, Running>();
/** The last failed download per model (shown once in the list, cleared by the next try). */
const failed = new Map<string, string>();

/** Copies of the same pinned file elsewhere on this machine: Hugging Face's cache. */
function knownCopies(m: ModelFile): string[] {
  const home = os.homedir();
  const hf = process.env.HF_HUB_CACHE || path.join(process.env.HF_HOME || path.join(home, '.cache', 'huggingface'), 'hub');
  return [path.join(hf, `models--${m.id.replace('/', '--')}`, 'snapshots', m.revision, m.filename)];
}

const sizeOf = (p: string) => {
  try {
    return fs.statSync(p).size;
  } catch {
    return -1;
  }
};

async function sha256Of(p: string): Promise<string> {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(p)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

/** The file is there, full size and was checked once (its hash is in the .ok file next to it). Cheap: no hashing. */
export function isReady(m: ModelFile): boolean {
  if (sizeOf(fileOf(m)) !== m.size) return false;
  try {
    return fs.readFileSync(okOf(m), 'utf8').trim() === m.sha256;
  } catch {
    return false;
  }
}

/** The checked file's path, or null. */
export const installedPath = (m: ModelFile): string | null => (isReady(m) ? fileOf(m) : null);

export function stateOf(id: string): { state: ModelState; downloaded?: number; error?: string } {
  const r = running.get(id);
  if (r) return { state: r.verifying ? 'verifying' : 'downloading', downloaded: r.downloaded };
  const m = id === SILERO.id ? SILERO : speechModel(id);
  if (m && isReady(m)) return { state: 'installed' };
  const error = failed.get(id);
  return { state: 'downloadable', ...(error ? { error } : {}), ...(m && sizeOf(`${fileOf(m)}.part`) > 0 ? { downloaded: sizeOf(`${fileOf(m)}.part`) } : {}) };
}

/** Bytes the downloaded models take. */
export function usedBytes(): number {
  try {
    return fs.readdirSync(MODELS_DIR).reduce((s, f) => s + Math.max(0, sizeOf(path.join(MODELS_DIR, f))), 0);
  } catch {
    return 0;
  }
}

export async function fetchInto(m: ModelFile, part: string, r: Pick<Running, 'downloaded' | 'abort'>): Promise<void> {
  const start = Math.max(0, sizeOf(part));
  if (start >= m.size) return;
  const res = await fetch(modelUrl(m), { headers: start ? { range: `bytes=${start}-` } : {}, signal: r.abort.signal, redirect: 'follow' });
  if (start && res.status !== 206) {
    // The server ignored the range: start over.
    fs.rmSync(part, { force: true });
    if (res.status !== 200) throw new Error(`Download failed (HTTP ${res.status})`);
  } else if (!res.ok) throw new Error(`Download failed (HTTP ${res.status})`);
  if (!res.body) throw new Error('Download failed (no body)');
  const out = fs.createWriteStream(part, { flags: res.status === 206 ? 'a' : 'w', mode: 0o644 });
  r.downloaded = res.status === 206 ? start : 0;
  const body = res.body as unknown as AsyncIterable<Uint8Array>;
  // pipeline: a write error (disk full, a folder in the file's place) rejects here instead of crashing the service.
  await pipeline(async function* () {
    for await (const chunk of body) {
      r.downloaded += chunk.byteLength;
      if (r.downloaded > m.size) throw new Error('Download failed (bigger than expected)');
      yield chunk;
    }
  }, out);
}

/** Downloads (or links) a model and checks it. One run per model; a second call joins it. Resolves with the path. */
export function download(m: ModelFile): Promise<string> {
  const known = running.get(m.id);
  if (known) return known.done;
  const ready = installedPath(m);
  if (ready) return Promise.resolve(ready);
  failed.delete(m.id);
  const r: Running = { downloaded: 0, verifying: false, abort: new AbortController(), done: Promise.resolve('') };
  running.set(m.id, r);
  r.done = (async () => {
    fs.mkdirSync(MODELS_DIR, { recursive: true, mode: 0o755 });
    const file = fileOf(m);
    const part = `${file}.part`;
    // The file is already here (copied in by hand, or a check that never finished): check it instead of a new download.
    if (sizeOf(file) === m.size) {
      r.verifying = true;
      if ((await sha256Of(file)) === m.sha256) {
        fs.writeFileSync(okOf(m), m.sha256);
        return file;
      }
      fs.rmSync(file, { force: true });
      r.verifying = false;
    }
    // A copy already on this machine: hard link (or copy) it instead of 1 GB more traffic.
    for (const copy of knownCopies(m)) {
      if (sizeOf(copy) !== m.size) continue;
      r.verifying = true;
      if ((await sha256Of(copy)) !== m.sha256) continue;
      fs.rmSync(file, { force: true });
      try {
        fs.linkSync(copy, file);
      } catch {
        fs.copyFileSync(copy, file);
      }
      fs.writeFileSync(okOf(m), m.sha256);
      return file;
    }
    r.verifying = false;
    for (let attempt = 0; ; attempt++) {
      try {
        await fetchInto(m, part, r);
        break;
      } catch (e) {
        if (r.abort.signal.aborted || attempt >= 3) throw e;
        await new Promise((ok) => setTimeout(ok, 2000 * (attempt + 1)));
      }
    }
    if (sizeOf(part) !== m.size) throw new Error('Download failed (wrong size)');
    r.verifying = true;
    if ((await sha256Of(part)) !== m.sha256) {
      fs.rmSync(part, { force: true });
      throw new Error('Download failed (the file did not match its checksum)');
    }
    fs.renameSync(part, file);
    fs.writeFileSync(okOf(m), m.sha256);
    return file;
  })();
  r.done.then(
    () => running.delete(m.id),
    (e: Error) => {
      running.delete(m.id);
      if (!r.abort.signal.aborted) {
        failed.set(m.id, e.message);
        console.error(`[speech] ${m.id}: ${e.message}`);
      }
    },
  );
  return r.done;
}

/** Stops a running download; the bytes so far stay for the next try. */
export function cancel(id: string): boolean {
  const r = running.get(id);
  if (!r) return false;
  r.abort.abort();
  return true;
}

/** Deletes a model's files (and a half download). */
export function remove(m: ModelFile): void {
  cancel(m.id);
  for (const f of [fileOf(m), `${fileOf(m)}.part`, okOf(m)]) fs.rmSync(f, { force: true });
  failed.delete(m.id);
}

/** Silero's voice detector, downloaded with the first model. */
export const sileroPath = () => installedPath(SILERO);
export const ensureSilero = () => download(SILERO).catch(() => null);
