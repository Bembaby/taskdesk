// The screenshot button of the preview and the server browser: the picture of the marked area goes straight into
// the task's reply box (Chat listens for SHOT_EVENT, an image chip like a pasted one), and a short note at the bottom
// says so. Without a task (the server browser on New task) it is saved as a download instead.

/** A screenshot for a task's reply box: `{ taskId, file }`. */
export const SHOT_EVENT = 'taskdesk:shot';
export type ShotDetail = { taskId: string; file: File };

export function shotName(now: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `screenshot-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}.png`;
}

/** A PNG file from base64 data, named for when it was taken. */
export function shotFile(base64: string, now = new Date()): File {
  const bin = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return new File([bin], shotName(now), { type: 'image/png' });
}

/** Into the reply box (or saved, without a task); `note` is the short line at the bottom of the window. */
export function attachShot(taskId: string | null | undefined, file: File, note: (text: string) => void, t: (s: string) => string) {
  if (taskId) {
    window.dispatchEvent(new CustomEvent<ShotDetail>(SHOT_EVENT, { detail: { taskId, file } }));
    note(t('Screenshot attached to the chat'));
    return;
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  note(t('Screenshot saved as a download'));
}

/** The app's short note at the bottom (App's toast). */
export const flashNote = (text: string) => window.dispatchEvent(new CustomEvent('taskdesk:flash', { detail: text }));
