// Settings › Environments: where agents run, as a map (the default) or as the list (PlacesDialog in web/Places.tsx).
// The map (pure parts in web/envmap.ts): the device you use on the left, this server or computer in the middle, the
// other environments (SSH machines, your linked computer) on the right; each line says how it connects and whether it
// is in use. Drag to move, the buttons or + − 0 to zoom, arrows pick a machine, its details and actions show below.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent, type ReactElement } from "react";
import { api, type Place } from "./api.ts";
import { AUTO, PlacesDialog, placeSub, usePlaces } from "./Places.tsx";
import { buildGraph, CLIENT, fitView, layoutGraph, matchNodes, routeOf, zoomAt, type LinkState, type MapNode, type NodeIcon } from "./envmap.ts";
import { I } from "./icons.tsx";
import { amAdmin } from "./team.ts";
import { hubLabel, isServerMode } from "./mode.ts";
import { record } from "./undo.ts";
import { serverText, useT } from "./i18n.ts";
import { Badge, Button, IconButton, Segmented, SkeletonRows } from "./ui.tsx";
import { Input } from "./components/ui/input.tsx";
import { inOverlay } from "./typing.ts";

type View = "map" | "list";
const VIEW_KEY = "taskdesk-environments-view";
const inElectron = navigator.userAgent.includes("Electron");
const onPhone = /iPhone|Android/.test(navigator.userAgent);

/** The page: its title with the Map/List switch (M, L), then the map or the list. */
export function EnvironmentsPage({ flash }: { flash: (text: string) => void }) {
  const tr = useT();
  const [view, setView] = useState<View>(() => (localStorage.getItem(VIEW_KEY) === "list" ? "list" : "map"));
  const [adding, setAdding] = useState(false);
  const pick = (v: View) => {
    setView(v);
    setAdding(false);
    localStorage.setItem(VIEW_KEY, v);
  };
  const add = () => {
    pick("list");
    setAdding(true); // after pick: pick resets it
  };
  const switcher = (
    <Segmented
      as="span"
      label={tr("Environments")}
      value={view}
      onChange={pick}
      options={[
        { value: "map", label: tr("Map"), tip: tr("Map · M") },
        { value: "list", label: tr("List"), tip: tr("List · L") },
      ]}
    />
  );
  return (
    <div
      className="envs-page"
      onKeyDown={(e) => {
        const t = e.target as HTMLElement;
        if (e.metaKey || e.ctrlKey || e.altKey || inOverlay(e.nativeEvent) || t.closest("input, textarea, select, [contenteditable]")) return;
        if (e.key === "m" || e.key === "l") {
          e.preventDefault();
          pick(e.key === "m" ? "map" : "list");
        }
      }}
    >
      {view === "map" ? (
        <>
          <div className="mpage-head envs-head">
            <h2>{tr("Environments")}</h2>
            {switcher}
            <span className="mrow-fill" />
            {amAdmin() && (
              <Button variant="ghost" size="sm" onClick={add} tip={tr("A machine you reach with SSH (key login), with an AI CLI installed and signed in")}>
                <I.plus /> {tr("Add environment")}
              </Button>
            )}
          </div>
          <EnvironmentsMap flash={flash} />
        </>
      ) : (
        <PlacesDialog onClose={() => pick("map")} onDone={flash} title={<>{tr("Environments")} {switcher}</>} startAdding={adding} />
      )}
    </div>
  );
}

const ICON: Record<NodeIcon, () => ReactElement> = { laptop: () => <I.laptop />, globe: () => <I.globe />, phone: () => <I.phone />, server: () => <I.server /> };
const STATE_TEXT: Record<LinkState, string> = { use: "In use", standby: "Standby", off: "Offline" };

export function EnvironmentsMap({ flash }: { flash: (text: string) => void }) {
  const tr = useT();
  const { places, reload, setPlaces } = usePlaces();
  const admin = amAdmin();
  const viewRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [v, setV] = useState({ s: 1, x: 0, y: 0 });
  const moved = useRef(false);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  useEffect(() => setConfirmRemove(null), [sel]);

  // Fresh states every 30 s while the map is open: a machine that goes away turns its line to dashed.
  useEffect(() => {
    const t = setInterval(() => void reload(true), 30_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const el = viewRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    // Ctrl/⌘ + wheel (a trackpad pinch) zooms the map, not the page: React's wheel listener is passive, so a native one.
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      moved.current = true;
      const r = el.getBoundingClientRect();
      setV((cur) => zoomAt(cur, e.deltaY < 0 ? 1.1 : 1 / 1.1, { x: e.clientX - r.left, y: e.clientY - r.top }));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => (ro.disconnect(), el.removeEventListener("wheel", wheel));
  }, []);

  const route = routeOf(location.hostname);
  const graph = useMemo(
    () =>
      buildGraph(
        (places ?? []).map((p) => ({ ...p, name: serverText(p.name) })),
        { name: tr("This device"), icon: onPhone ? "phone" : inElectron ? "laptop" : "globe", route: tr(route === "local" ? (inElectron && isServerMode() ? "Taskdesk network" : "Same device") : route === "tailscale" ? "Tailscale" : "Internet") },
        tr(hubLabel()),
      ),
    [places, route, tr],
  );
  const dir = size.w && size.w < 600 ? "col" : "row";
  const layout = useMemo(() => layoutGraph(graph, dir, { client: tr("This app"), hub: tr(isServerMode() ? "This server" : "This computer"), env: tr("Other environments") }), [graph, dir, tr]);
  const canvasH = dir === "col" ? Math.min(560, layout.height + 16) : Math.min(460, Math.max(240, layout.height + 24));
  const fit = () => {
    moved.current = false;
    setV(fitView({ w: size.w, h: canvasH }, { w: layout.width, h: layout.height }));
  };
  useEffect(() => {
    if (!moved.current) fit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.w, layout.width, layout.height, canvasH]);

  const found = useMemo(() => matchNodes(graph.nodes, q), [graph, q]);
  const searching = q.trim() !== "";
  const zoom = (f: number) => {
    moved.current = true;
    setV((cur) => zoomAt(cur, f, { x: size.w / 2, y: canvasH / 2 }));
  };
  const order = graph.nodes.map((n) => n.id);
  const step = (d: number) => setSel((s) => order[Math.min(order.length - 1, Math.max(0, (s ? order.indexOf(s) : -1) + d))] ?? null);

  const node = graph.nodes.find((n) => n.id === sel) ?? null;
  const machines = graph.nodes.filter((n) => n.kind !== "client");
  const online = machines.filter((n) => n.state !== "off").length;
  const autoDefault = !!places?.find((p) => p.id === AUTO)?.default;

  const makeDefault = (p: Place) => {
    const was = places?.find((x) => x.default)?.id ?? "mac";
    if (was !== p.id) record(tr("New tasks run on {name}", { name: p.name }), () => api.defaultPlace(was).then(() => reload()));
    setPlaces((l) => l?.map((x) => ({ ...x, default: x.id === p.id })) ?? l);
    flash(tr("New tasks run on {name}.", { name: p.name }));
    api.defaultPlace(p.id).catch((e) => (flash((e as Error).message), reload()));
  };
  const remove = (p: Place) => {
    setSel(null);
    setPlaces((l) => l?.filter((x) => x.id !== p.id) ?? l);
    api.removePlace(p.id).catch((e) => (flash((e as Error).message), reload()));
  };

  const keys = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest("input")) return;
    if (e.key === "+" || e.key === "=") zoom(1.2);
    else if (e.key === "-") zoom(1 / 1.2);
    else if (e.key === "0") fit();
    else if (e.key === "ArrowRight" || e.key === "ArrowDown") step(1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") step(-1);
    else if (e.key === "Escape" && sel) {
      e.stopPropagation();
      setSel(null);
    } else return;
    e.preventDefault();
  };
  const down = (e: RPointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    drag.current = { x: e.clientX, y: e.clientY, vx: v.x, vy: v.y };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const move = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    moved.current = true;
    setV((cur) => ({ ...cur, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y }));
  };

  return (
    <div className="envmap" onKeyDown={keys}>
      <div className="envmap-bar">
        <span className="envmap-search">
          <I.search />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Find an environment")} aria-label={tr("Find an environment")} onKeyDown={(e) => e.key === "Enter" && setSel([...found].find((id) => id !== CLIENT) ?? null)} />
        </span>
        <span className="mrow-fill" />
        <IconButton label={tr("Check again")} tip={tr("Check the environments again")} size="sm" onClick={() => void reload(true)}>
          <I.refresh />
        </IconButton>
      </div>
      <div
        ref={viewRef}
        className={`envmap-view ${dir} ${drag.current ? "grabbing" : ""}`}
        style={{ height: canvasH }}
        role="group"
        aria-label={tr("Map of the environments")}
        tabIndex={0}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        {places === null ? (
          <SkeletonRows rows={2} label={tr("Checking the environments…")} className="set-skel" />
        ) : (
          <div className="envmap-stage" style={{ width: layout.width, height: layout.height, transform: `translate(${v.x}px, ${v.y}px) scale(${v.s})` }}>
            <svg /* design-lint: allow the map draws its lines, not an icon */ className="envmap-lines" width={layout.width} height={layout.height} aria-hidden="true">
              {layout.edges.map((e) => (
                <path key={`${e.from}-${e.to}`} d={e.d} className={`envmap-line ${e.state} ${searching && !(found.has(e.from) && found.has(e.to)) ? "dim" : ""}`} />
              ))}
            </svg>
            {layout.titles.map((t) => (
              <span key={t.text} className="envmap-title" style={{ left: t.x, top: t.y }}>
                {t.text}
              </span>
            ))}
            {layout.edges.map((e) =>
              e.mid ? (
                <span key={`l-${e.from}-${e.to}`} className={`envmap-label ${e.state} ${searching && !(found.has(e.from) && found.has(e.to)) ? "dim" : ""}`} style={{ left: e.mid.x, top: e.mid.y }}>
                  {e.label}
                </span>
              ) : null,
            )}
            {graph.nodes.map((n) => {
              const b = layout.boxes[n.id];
              if (!b) return null;
              const Icon = ICON[n.icon];
              return (
                <button /* design-lint: allow a map node is a card placed on the canvas, not a toolbar button */
                  key={n.id}
                  type="button"
                  className={`envmap-node ${n.kind} ${n.state} ${sel === n.id ? "on" : ""} ${searching && !found.has(n.id) ? "dim" : ""}`}
                  style={{ left: b.x, top: b.y, width: b.w, height: b.h }}
                  aria-pressed={sel === n.id}
                  aria-label={`${n.name}, ${tr(STATE_TEXT[n.state])}`}
                  data-tip={n.kind === "client" ? tr("You use Taskdesk here") : undefined}
                  onClick={() => setSel(sel === n.id ? null : n.id)}
                >
                  <span className="envmap-ico">
                    <Icon />
                    {n.kind !== "client" && <span className={`envmap-dot ${n.state}`} />}
                  </span>
                  <span className="envmap-text">
                    <span className="envmap-name">{n.name}</span>
                    {n.kind !== "client" && (
                      <span className="envmap-sub">
                        {n.place && !n.place.status.ok ? tr("Offline") : n.tasks ? tr("{n} tasks running", { n: n.tasks }) : tr("Standby")}
                        {(n.isDefault || (autoDefault && n.kind === "hub")) && ` · ${tr(n.isDefault ? "New tasks" : "Auto")}`}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      <div className="envmap-foot">
        <span className="envmap-legend" aria-label={tr("Legend")}>
          {(["use", "standby", "off"] as const).map((s) => (
            <span key={s} className="envmap-key">
              <svg /* design-lint: allow a legend line, drawn like the map lines */ width="24" height="6" aria-hidden="true">
                <line x1="0" y1="3" x2="24" y2="3" className={`envmap-line ${s}`} />
              </svg>
              {tr(STATE_TEXT[s])}
            </span>
          ))}
        </span>
        <span className="mrow-fill" />
        <span className="envmap-zoom">
          <IconButton label={tr("Zoom out")} tip={tr("Zoom out · −")} size="sm" onClick={() => zoom(1 / 1.2)}>
            <span aria-hidden="true">−</span>
          </IconButton>
          <IconButton label={tr("Zoom in")} tip={tr("Zoom in · +")} size="sm" onClick={() => zoom(1.2)}>
            <I.plus />
          </IconButton>
          <IconButton label={tr("Fit the map")} tip={tr("Fit the map · 0")} size="sm" onClick={fit}>
            <I.expand />
          </IconButton>
        </span>
      </div>
      <div className="envmap-detail" aria-live="polite">
        {!node || node.kind === "client" ? (
          <span className="envmap-count">
            {tr(machines.length === 1 ? "1 environment" : "{n} environments", { n: machines.length })}
            {machines.length > 0 && ` · ${tr("{n} online", { n: online })}`}
            {node?.kind === "client" && ` · ${tr("You use Taskdesk on this device; it reaches {hub} over {route}.", { hub: graph.nodes[1]?.name ?? "", route: graph.edges[0]?.label ?? "" })}`}
          </span>
        ) : (
          <>
            <span className="envmap-detail-text">
              <span className="envmap-detail-name">
                {node.name} <Badge tone={node.state === "use" ? "ok" : "neutral"}>{tr(STATE_TEXT[node.state])}</Badge>
                {node.isDefault && <Badge tone="outline">{tr("New tasks run here")}</Badge>}
              </span>
              {node.place && <span className="envmap-detail-sub">{placeSub(node.place as Place)}</span>}
            </span>
            <span className="mrow-fill" />
            {admin && node.place && !node.isDefault && !node.place.mac && (
              <Button size="sm" onClick={() => makeDefault(node.place as Place)}>
                {tr("Use for new tasks")}
              </Button>
            )}
            {admin && node.place && node.kind === "env" && !node.place.mac && node.tasks === 0 && (
              <Button size="sm" variant={confirmRemove === node.id ? "danger" : "ghost"} onClick={() => (confirmRemove === node.id ? remove(node.place as Place) : setConfirmRemove(node.id))}>
                {confirmRemove === node.id ? tr("Click again to remove") : tr("Remove")}
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
