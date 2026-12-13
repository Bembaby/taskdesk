// The map on Settings › Environments (web/EnvironmentsMap.tsx): pure parts, tested in envmap.test.ts. The device
// you use Taskdesk on connects to this server or computer; it runs agents itself and reaches the other environments
// (machines over SSH, your linked computer). Each line says how it connects and whether it is in use.

/** A place where agents run, as GET /api/places has it (web/api.ts Place). */
export type MapPlace = { id: string; name: string; ssh?: string; mac?: boolean; default: boolean; tasks: number; status: { ok: boolean; error?: string; cpus?: number; memAvailableMb?: number; memTotalMb?: number } };

/** In use: tasks run there (or it is your own connection); standby: reachable, idle; offline: not reachable. */
export type LinkState = "use" | "standby" | "off";
export type NodeKind = "client" | "hub" | "env";
export type NodeIcon = "laptop" | "globe" | "phone" | "server";
export type MapNode = { id: string; kind: NodeKind; name: string; icon: NodeIcon; state: LinkState; tasks: number; isDefault: boolean; via?: string; place?: MapPlace };
export type MapEdge = { from: string; to: string; label: string; state: LinkState };
export type Graph = { nodes: MapNode[]; edges: MapEdge[] };

export const CLIENT = "client";
const AUTO = "auto";
const HUB = "mac";

/** How this page reaches the service: the same machine, a tailnet name, or an address on the internet. */
export function routeOf(host: string): "local" | "tailscale" | "web" {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h === "::1" || /^127\./.test(h)) return "local";
  if (h.endsWith(".ts.net") || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h)) return "tailscale";
  return "web";
}

export const placeState = (p: MapPlace): LinkState => (!p.status.ok ? "off" : p.tasks > 0 ? "use" : "standby");

/** The device, the hub and every other environment; Auto is a choice for new tasks, not a machine, so it is no node. */
export function buildGraph(places: MapPlace[], client: { name: string; icon: NodeIcon; route: string }, hubFallback: string): Graph {
  const hubPlace = places.find((p) => p.id === HUB);
  const hub: MapNode = {
    id: HUB,
    kind: "hub",
    name: hubPlace?.name ?? hubFallback,
    icon: "server",
    state: hubPlace ? placeState(hubPlace) : "standby",
    tasks: hubPlace?.tasks ?? 0,
    isDefault: !!hubPlace?.default,
    via: client.route,
    place: hubPlace,
  };
  const envs: MapNode[] = places
    .filter((p) => p.id !== HUB && p.id !== AUTO)
    .map((p) => ({ id: p.id, kind: "env", name: p.name, icon: p.mac ? "laptop" : "server", state: placeState(p), tasks: p.tasks, isDefault: p.default, via: p.mac ? "Linked" : "SSH", place: p }));
  const me: MapNode = { id: CLIENT, kind: "client", name: client.name, icon: client.icon, state: "use", tasks: 0, isDefault: false };
  return {
    nodes: [me, hub, ...envs],
    edges: [{ from: CLIENT, to: HUB, label: client.route, state: "use" }, ...envs.map((e) => ({ from: HUB, to: e.id, label: e.via ?? "", state: e.state }))],
  };
}

export type Box = { x: number; y: number; w: number; h: number };
export type PlacedEdge = MapEdge & { d: string; mid?: { x: number; y: number } };
export type Layout = { dir: "row" | "col"; boxes: Record<string, Box>; edges: PlacedEdge[]; titles: { text: string; x: number; y: number }[]; width: number; height: number };

const PAD = 28;
const H = 64;
const GAP = 18;
const W = { client: 168, hub: 212, env: 212 };

/** Columns side by side (row), or one column under the other (col) where the room is narrow. Titles name the columns. */
export function layoutGraph(g: Graph, dir: "row" | "col", titles: { client: string; hub: string; env: string }): Layout {
  const boxes: Record<string, Box> = {};
  const client = g.nodes.find((n) => n.kind === "client");
  const hub = g.nodes.find((n) => n.kind === "hub");
  const envs = g.nodes.filter((n) => n.kind === "env");
  const out: Layout["titles"] = [];
  if (!client || !hub) return { dir, boxes, edges: [], titles: out, width: 0, height: 0 };
  if (dir === "row") {
    const top = PAD + 30;
    const block = Math.max(H, envs.length * H + Math.max(0, envs.length - 1) * GAP);
    const mid = top + block / 2;
    const linkGap = 104;
    boxes[client.id] = { x: PAD, y: mid - H / 2, w: W.client, h: H };
    const hx = PAD + W.client + linkGap;
    boxes[hub.id] = { x: hx, y: mid - H / 2, w: W.hub, h: H };
    const ex = hx + W.hub + linkGap;
    const ey = top + (block - (envs.length * H + Math.max(0, envs.length - 1) * GAP)) / 2;
    envs.forEach((n, i) => (boxes[n.id] = { x: ex, y: ey + i * (H + GAP), w: W.env, h: H }));
    out.push({ text: titles.client, x: PAD, y: PAD }, { text: titles.hub, x: hx, y: PAD });
    if (envs.length) out.push({ text: titles.env, x: ex, y: PAD });
    const width = (envs.length ? ex + W.env : hx + W.hub) + PAD;
    return { dir, boxes, edges: g.edges.map((e) => rowEdge(e, boxes)), titles: out, width, height: top + block + PAD };
  }
  // Narrow: the device on top, the hub under it, the other environments as a tree below the hub.
  const w = W.hub;
  boxes[client.id] = { x: PAD, y: PAD, w, h: H };
  boxes[hub.id] = { x: PAD, y: PAD + H + 56, w, h: H };
  const start = boxes[hub.id].y + H + 26;
  envs.forEach((n, i) => (boxes[n.id] = { x: PAD + 32, y: start + i * (H + GAP), w: w - 32, h: H }));
  const height = (envs.length ? start + envs.length * (H + GAP) - GAP : boxes[hub.id].y + H) + PAD;
  return { dir, boxes, edges: g.edges.map((e) => colEdge(e, boxes)), titles: out, width: PAD * 2 + w, height };
}

function rowEdge(e: MapEdge, b: Record<string, Box>): PlacedEdge {
  const a = b[e.from], z = b[e.to];
  const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = z.x, y2 = z.y + z.h / 2;
  const mx = (x1 + x2) / 2;
  return { ...e, d: `M${x1} ${y1} C${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`, mid: { x: mx, y: (y1 + y2) / 2 } };
}

function colEdge(e: MapEdge, b: Record<string, Box>): PlacedEdge {
  const a = b[e.from], z = b[e.to];
  if (e.from === CLIENT) {
    const x = a.x + a.w / 2;
    return { ...e, d: `M${x} ${a.y + a.h} V${z.y}`, mid: { x, y: (a.y + a.h + z.y) / 2 } };
  }
  const x = a.x + 16;
  return { ...e, d: `M${x} ${a.y + a.h} V${z.y + z.h / 2} H${z.x}` };
}

/** Scale and offset so the whole map fits the view, never larger than 1:1, centred. */
export function fitView(view: { w: number; h: number }, content: { w: number; h: number }, margin = 12): { s: number; x: number; y: number } {
  if (!content.w || !content.h || !view.w || !view.h) return { s: 1, x: 0, y: 0 };
  const s = Math.min(1, (view.w - margin * 2) / content.w, (view.h - margin * 2) / content.h);
  const k = Math.max(0.3, s);
  return { s: k, x: (view.w - content.w * k) / 2, y: (view.h - content.h * k) / 2 };
}

/** Zoom by a step around a point of the view, kept between 0.3 and 2. */
export function zoomAt(v: { s: number; x: number; y: number }, factor: number, at: { x: number; y: number }): { s: number; x: number; y: number } {
  const s = Math.min(2, Math.max(0.3, v.s * factor));
  const k = s / v.s;
  return { s, x: at.x - (at.x - v.x) * k, y: at.y - (at.y - v.y) * k };
}

/** The nodes a search finds: its words in the name or the connection, any case. Empty: all. */
export function matchNodes(nodes: MapNode[], q: string): Set<string> {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return new Set(nodes.map((n) => n.id));
  return new Set(nodes.filter((n) => words.every((w) => `${n.name} ${n.via ?? ""} ${n.place?.ssh ?? ""}`.toLowerCase().includes(w))).map((n) => n.id));
}
