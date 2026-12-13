// A data file that does not read (cut off, a hand edit, a disk error) must not be saved over with an empty list: the
// next save would wipe what the person had. It moves to `<file>.broken-<time>`, where they or an admin can repair it,
// and the module starts empty. A missing file is no error: callers check ENOENT first. Tests: setaside.test.ts.
import fs from 'node:fs';
import path from 'node:path';

export function setAside(file: string, err: unknown): string {
  const to = `${file}.broken-${Date.now()}`;
  fs.renameSync(file, to);
  console.error(`[taskdesk] ${path.basename(file)} does not read (${(err as Error).message}); kept as ${to}`);
  return to;
}

/** A data file that parses but holds no object (null, a list, plain text: a hand edit, another tool) reads as empty,
 *  with one log line, so a module that reads it at start or on every request does not throw. */
export const isPlainObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export function objectOf(v: unknown, file: string): Record<string, unknown> {
  if (isPlainObject(v)) return v;
  console.error(`[taskdesk] ${path.basename(file)} is not an object; read as empty`);
  return {};
}
