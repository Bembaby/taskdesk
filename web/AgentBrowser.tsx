// Settings › Agent browser on a server: the Chrome on this server that agents use for websites. Its live view, the
// network exit each site goes through (GET/POST /api/browser/routes, server/browsernet.ts) and the sites whose sign-ins
// are wiped after each task (GET/POST /api/browser/sensitive, server/sensitive.ts; only an admin changes that list).
// A single computer shows MacBrowserDialog (web/Browser.tsx) under the same name.
import { useEffect, useState } from "react";
import { api, type SensitiveSites } from "./api.ts";
import { useT } from "./i18n.ts";
import { amAdmin } from "./team.ts";
import { SetGroup, SetRow, SetTitle } from "./Settings.tsx";
import { Input } from "./components/ui/input.tsx";
import { Button, Notice, Select } from "./ui.tsx";

type Routes = { defaultExit: string; exits: string[]; sites: Record<string, string>; careful: string[] };

/** A site as people type it: a host name without scheme, path or "www.". Empty when it is no host name. */
export function siteOf(text: string): string {
  const h = text.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/[/?#].*$/, "").replace(/:\d+$/, "").replace(/^www\./, "");
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h) ? h : "";
}

export function AgentBrowserPage({ flash, onOpenLive }: { flash: (text: string) => void; onOpenLive: () => void }) {
  const tr = useT();
  const [routes, setRoutes] = useState<Routes | null>(null);
  const [sensitive, setSensitive] = useState<SensitiveSites | null>(null);
  const [error, setError] = useState("");
  const [newSite, setNewSite] = useState("");
  const [newExit, setNewExit] = useState("careful");
  const [newSensitive, setNewSensitive] = useState("");
  const [busy, setBusy] = useState("");

  const load = () => {
    setError("");
    api.browserRoutes().then((r) => {
      setRoutes(r);
      // The exit a new site goes to: careful where the server has it, else its first exit.
      setNewExit((x) => (r.exits.includes(x) ? x : r.exits.includes("careful") ? "careful" : r.exits[0] ?? ""));
    }, (e: Error) => setError(e.message));
    api.sensitiveSites().then(setSensitive, () => setSensitive({ sites: [], canEditSites: false }));
  };
  useEffect(load, []);

  // The routes hold for everyone on the server: an admin changes them here (agents still move a site that hits a check).
  const admin = amAdmin();
  const exitName = (exit: string) =>
    exit === "careful" ? tr("Careful: home internet address, paced like a person") : exit === "default" ? tr("Default") : exit;
  const exitOptions = (routes?.exits ?? []).map((x) => ({ value: x, label: exitName(x) }));

  const route = async (site: string, exit: string) => {
    setBusy(site);
    try {
      const r = await api.browserRoute(site, exit);
      setRoutes(r);
      flash(exit === "default" ? tr("{site} uses the default exit again", { site }) : tr("{site} goes out through {exit}", { site, exit }));
      return true;
    } catch (e) {
      flash((e as Error).message);
      return false;
    } finally {
      setBusy("");
    }
  };

  const addRoute = async () => {
    const site = siteOf(newSite);
    if (!site) return flash(tr("Type a site such as example.com"));
    if (await route(site, newExit)) setNewSite("");
  };

  const saveSensitive = async (sites: string[]) => {
    setBusy("sensitive");
    try {
      setSensitive(await api.setSensitiveSites({ sites }));
      return true;
    } catch (e) {
      flash((e as Error).message);
      return false;
    } finally {
      setBusy("");
    }
  };

  const addSensitive = async () => {
    const site = siteOf(newSensitive);
    if (!site || !sensitive) return flash(tr("Type a site such as example.com"));
    if (sensitive.sites.includes(site)) return setNewSensitive("");
    if (await saveSensitive([...sensitive.sites, site])) setNewSensitive("");
  };

  const moved = Object.entries(routes?.sites ?? {}).sort(([a], [b]) => a.localeCompare(b));
  const defaultText = routes ? (routes.defaultExit.startsWith("direct") ? tr("The server's own internet address") : tr("The server's default proxy")) : "";

  return (
    <>
      <SetTitle title={tr("Agent browser")} sub={tr("The Chrome on this server that agents use for websites. Sign-ins made there stay for later tasks.")} />
      <SetGroup>
        <SetRow label={tr("Live view")} sub={tr("Watch the agents, sign in to a site yourself, paste a key")}>
          <Button variant="primary" size="sm" onClick={onOpenLive} tip={tr("Open the live view · ⇧B")} kbd="⇧B">
            {tr("Open")}
          </Button>
        </SetRow>
      </SetGroup>

      {error && (
        <Notice tone="danger" action={<Button variant="outline" size="sm" onClick={load}>{tr("Try again")}</Button>}>
          {error}
        </Notice>
      )}

      <SetGroup
        title={tr("Network exit per site")}
        foot={admin ? undefined : tr("Only an admin changes this list.")}
        tip={tr("A site with a hard bot check (Cloudflare and similar) works better through the careful exit. Agents may move a site there themselves when they hit a check.")}
      >
        <SetRow label={tr("All other sites")} status={routes ? defaultText : tr("Loading…")} />
        {moved.map(([site, exit]) => (
          <SetRow key={site} label={site} status={admin ? undefined : exitName(exit)}>
            {admin && (
              <>
                <Select value={exit} options={exitOptions.some((o) => o.value === exit) ? exitOptions : [...exitOptions, { value: exit, label: exit }]} onChange={(x) => void route(site, x)} ariaLabel={tr("Exit for {site}", { site })} disabled={busy === site} />
                <Button variant="outline" size="sm" disabled={busy === site} onClick={() => void route(site, "default")} tip={tr("Back to the default exit")}>
                  {tr("Remove")}
                </Button>
              </>
            )}
          </SetRow>
        ))}
        {admin && routes && routes.exits.length > 0 && newExit && (
          <SetRow label={tr("Add a site")}>
            <Input value={newSite} onChange={(e) => setNewSite(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void addRoute()} placeholder="example.com" aria-label={tr("Site address")} className="w-44" />
            {exitOptions.length > 1 && <Select value={newExit} options={exitOptions} onChange={setNewExit} ariaLabel={tr("Exit")} />}
            <Button size="sm" disabled={!newSite.trim() || !!busy} onClick={() => void addRoute()}>
              {tr("Add")}
            </Button>
          </SetRow>
        )}
      </SetGroup>

      <SetGroup
        title={tr("Sign out after each task")}
        tip={tr("Production dashboards and other sensitive sites: their sign-ins are deleted when a task's turn ends, so no agent stays signed in.")}
        foot={sensitive && !sensitive.canEditSites ? tr("Only an admin changes this list.") : undefined}
      >
        {!sensitive ? (
          <SetRow label={tr("Loading…")} />
        ) : sensitive.sites.length === 0 ? (
          <SetRow label={tr("No sites yet")} />
        ) : (
          sensitive.sites.map((site) => (
            <SetRow key={site} label={site}>
              {sensitive.canEditSites && (
                <Button variant="outline" size="sm" disabled={busy === "sensitive"} onClick={() => void saveSensitive(sensitive.sites.filter((s) => s !== site))}>
                  {tr("Remove")}
                </Button>
              )}
            </SetRow>
          ))
        )}
        {sensitive?.canEditSites && (
          <SetRow label={tr("Add a site")}>
            <Input value={newSensitive} onChange={(e) => setNewSensitive(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void addSensitive()} placeholder="dashboard.example.com" aria-label={tr("Site address")} className="w-52" />
            <Button size="sm" disabled={!newSensitive.trim() || busy === "sensitive"} onClick={() => void addSensitive()}>
              {tr("Add")}
            </Button>
          </SetRow>
        )}
      </SetGroup>
    </>
  );
}
