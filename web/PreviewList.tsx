// The Preview tab's list: every page this task showed in the preview (Task.previews and the chat's links) and the dev
// servers of its .taskdesk/launch.json (server/devservers.ts), each with Open, and the servers with Start, Restart
// and Stop. It shows when the Preview tab opens without a page, and from the list button in the page's head.
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, type ChatEvent, type Task } from "./api.ts";
import { collectArtifacts } from "./artifacts.ts";
import { logTail, type DevServer, type DevServerList } from "./devservers.ts";
import { I } from "./icons.tsx";
import { ago } from "./md.tsx";
import { useT } from "./i18n.ts";
import { shortUrl } from "./filetree.ts";
import { Button, Dot, IconButton } from "./ui.tsx";

export type PreviewLink = { url: string; label: string };

export function PreviewList({ task, events, current, onOpen, onBack }: { task: Task; events: ChatEvent[] | undefined; current: string | null; onOpen: (l: PreviewLink) => void; onBack: (() => void) | null }) {
  const tr = useT();
  const pages = useMemo(
    () => collectArtifacts((events ?? []) as Parameters<typeof collectArtifacts>[0], task.previews ?? []).filter((it): it is Extract<typeof it, { kind: "preview" }> => it.kind === "preview"),
    [events, task.previews],
  );
  const [dev, setDev] = useState<DevServerList | null>(null);
  const [busy, setBusy] = useState<Record<string, string>>({});
  const [err, setErr] = useState<Record<string, { error: string; log: string }>>({});
  const load = useCallback(() => {
    api.devServers(task.id).then(setDev, () => setDev({ root: null, servers: [], errors: [] }));
  }, [task.id]);
  // While it shows: again every 5 s, so a server the agent starts or stops shows its state.
  useEffect(() => {
    load();
    const t = setInterval(() => document.visibilityState === "visible" && load(), 5000);
    return () => clearInterval(t);
  }, [load]);
  const run = async (s: DevServer, kind: "start" | "restart" | "stop") => {
    if (busy[s.name]) return;
    setBusy((b) => ({ ...b, [s.name]: kind }));
    setErr((e) => {
      const n = { ...e };
      delete n[s.name];
      return n;
    });
    try {
      if (kind === "stop") await api.devServerStop(task.id, s.name);
      else {
        const r = kind === "start" ? await api.devServerStart(task.id, s.name) : await api.devServerRestart(task.id, s.name);
        if (!r.ok) setErr((e) => ({ ...e, [s.name]: { error: r.error ?? tr("The server did not start."), log: logTail(r.log) } }));
        else if (r.url) onOpen({ url: r.url, label: s.name });
      }
    } catch (e) {
      setErr((x) => ({ ...x, [s.name]: { error: (e as Error).message, log: "" } }));
    } finally {
      setBusy((b) => {
        const n = { ...b };
        delete n[s.name];
        return n;
      });
      load();
    }
  };
  const servers = dev?.servers.filter((s) => s.configured || s.running) ?? [];
  return (
    <div className="pl">
      <div className="sp-bar">
        {onBack && (
          <IconButton size="sm" onClick={onBack} tip={tr("Back to the page")} label={tr("Back to the page")}>
            <I.back />
          </IconButton>
        )}
        <span className="pl-title">{tr("Pages and dev servers")}</span>
        <span className="sp-fill" />
        <IconButton size="sm" onClick={load} tip={tr("Reload")} label={tr("Reload")}>
          <I.reload />
        </IconButton>
      </div>
      <section className="pl-sec" aria-label={tr("Dev servers")}>
        <h3>{tr("Dev servers")}</h3>
        {!dev && <p className="pl-note">{tr("Loading…")}</p>}
        {dev && !servers.length && <p className="pl-note">{tr("No dev servers yet. An agent adds them to .taskdesk/launch.json when it runs one.")}</p>}
        {servers.map((s) => (
          <div key={s.name} className="pl-row">
            <Dot tone={s.running ? "ok" : "muted"} label={s.running ? tr("Running") : tr("Stopped")} />
            <Button variant="ghost" size="sm" className="pl-main" disabled={!s.running || !s.url} onClick={() => s.url && onOpen({ url: s.url, label: s.name })} tip={s.running ? tr("Open in the preview") : tr("Start it first")}>
              <span className="pl-name">{s.name}</span>
              <span className="pl-sub">{s.running ? (s.port ? `:${s.port}` : s.url ?? "") : tr("Stopped")}</span>
            </Button>
            {s.running ? (
              <>
                <Button size="sm" busy={busy[s.name] === "restart"} disabled={!!busy[s.name] && busy[s.name] !== "restart"} onClick={() => void run(s, "restart")}>
                  {tr("Restart")}
                </Button>
                <Button size="sm" variant="ghost" busy={busy[s.name] === "stop"} disabled={!!busy[s.name] && busy[s.name] !== "stop"} onClick={() => void run(s, "stop")}>
                  {tr("Stop")}
                </Button>
              </>
            ) : (
              <Button size="sm" busy={busy[s.name] === "start"} disabled={!s.configured} onClick={() => void run(s, "start")}>
                {tr("Start")}
              </Button>
            )}
            {err[s.name] && (
              <div className="pl-err">
                <p>{err[s.name].error}</p>
                {err[s.name].log && <pre>{err[s.name].log}</pre>}
              </div>
            )}
          </div>
        ))}
        {dev?.errors.map((e) => <p key={e} className="pl-note err">{e}</p>)}
      </section>
      <section className="pl-sec" aria-label={tr("Pages")}>
        <h3>{tr("Pages")}</h3>
        {!pages.length && <p className="pl-note">{tr("No pages yet. Pages the agent shows you in the preview stay here.")}</p>}
        {pages.map((p) => (
          <div key={p.key} className={`pl-row${p.url === current ? " on" : ""}`}>
            <I.artifact />
            <Button variant="ghost" size="sm" className="pl-main" onClick={() => onOpen({ url: p.url, label: p.title })} tip={tr("Open in the preview")}>
              <span className="pl-name">{p.title}</span>
              <span className="pl-sub">{shortUrl(p.url, task.cwd)}</span>
            </Button>
            <span className="pl-when">{ago(p.at)}</span>
          </div>
        ))}
      </section>
    </div>
  );
}

