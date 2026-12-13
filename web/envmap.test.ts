import assert from "node:assert/strict";
import { test } from "node:test";
import { buildGraph, fitView, layoutGraph, matchNodes, placeState, routeOf, zoomAt, type MapPlace } from "./envmap.ts";

const ok = { ok: true, cpus: 4 };
const places: MapPlace[] = [
  { id: "auto", name: "Auto", default: true, tasks: 0, status: ok },
  { id: "mac", name: "This server", default: false, tasks: 2, status: ok },
  { id: "gpu", name: "GPU box", ssh: "me@gpu.example.com", default: false, tasks: 0, status: ok },
  { id: "old", name: "Old box", ssh: "me@old.example.com", default: false, tasks: 0, status: { ok: false, error: "timeout" } },
  { id: "pc", name: "Work laptop", mac: true, default: false, tasks: 1, status: ok },
];
const client = { name: "This device", icon: "laptop" as const, route: "Tailscale" };
const titles = { client: "This app", hub: "This server", env: "Other environments" };

test("how the page reaches the service", () => {
  assert.equal(routeOf("localhost"), "local");
  assert.equal(routeOf("127.0.0.1"), "local");
  assert.equal(routeOf("[::1]"), "local");
  assert.equal(routeOf("box.tailXXXX.ts.net"), "tailscale");
  assert.equal(routeOf("100.64.0.7"), "tailscale");
  assert.equal(routeOf("100.200.0.7"), "web"); // private-scan: allow a made-up address just outside the tailnet range, for the test
  assert.equal(routeOf("taskdesk.example.com"), "web");
});

test("a place is in use, on standby or offline", () => {
  assert.equal(placeState(places[1]), "use");
  assert.equal(placeState(places[2]), "standby");
  assert.equal(placeState(places[3]), "off");
});

test("the graph: the device, the hub and the other machines; Auto is no node", () => {
  const g = buildGraph(places, client, "This server");
  assert.deepEqual(g.nodes.map((n) => n.id), ["client", "mac", "gpu", "old", "pc"]);
  assert.deepEqual(g.edges.map((e) => [e.from, e.to, e.label, e.state]), [
    ["client", "mac", "Tailscale", "use"],
    ["mac", "gpu", "SSH", "standby"],
    ["mac", "old", "SSH", "off"],
    ["mac", "pc", "Linked", "use"],
  ]);
  assert.equal(g.nodes.find((n) => n.id === "pc")?.icon, "laptop");
});

test("without a hub place yet the hub still shows, with its fallback name", () => {
  const g = buildGraph([], client, "This computer");
  assert.deepEqual(g.nodes.map((n) => [n.id, n.name]), [["client", "This device"], ["mac", "This computer"]]);
});

test("row layout: three columns, no overlap, edges from right to left", () => {
  const l = layoutGraph(buildGraph(places, client, "x"), "row", titles);
  const b = l.boxes;
  assert.ok(b.client.x + b.client.w < b.mac.x);
  assert.ok(b.mac.x + b.mac.w < b.gpu.x);
  assert.ok(b.gpu.y + b.gpu.h <= b.old.y && b.old.y + b.old.h <= b.pc.y);
  assert.equal(b.client.y, b.mac.y);
  assert.ok(l.width >= b.gpu.x + b.gpu.w && l.height >= b.pc.y + b.pc.h);
  assert.equal(l.titles.length, 3);
  assert.ok(l.edges.every((e) => e.d.startsWith("M") && e.mid));
});

test("row layout with only the hub: two columns", () => {
  const l = layoutGraph(buildGraph(places.slice(0, 2), client, "x"), "row", titles);
  assert.deepEqual(Object.keys(l.boxes), ["client", "mac"]);
  assert.equal(l.titles.length, 2);
});

test("column layout: stacked, the others indented under the hub", () => {
  const l = layoutGraph(buildGraph(places, client, "x"), "col", titles);
  const b = l.boxes;
  assert.ok(b.client.y + b.client.h < b.mac.y);
  assert.ok(b.mac.y + b.mac.h < b.gpu.y && b.gpu.x > b.mac.x);
  assert.ok(l.width < 360);
});

test("fit: never above 1:1, centred, not below 0.3", () => {
  assert.deepEqual(fitView({ w: 1000, h: 400 }, { w: 500, h: 200 }), { s: 1, x: 250, y: 100 });
  const f = fitView({ w: 524, h: 224 }, { w: 1000, h: 200 });
  assert.equal(f.s, 0.5);
  assert.equal(fitView({ w: 100, h: 100 }, { w: 2000, h: 2000 }).s, 0.3);
});

test("zoom keeps the point under the cursor in place", () => {
  const v = zoomAt({ s: 1, x: 0, y: 0 }, 2, { x: 100, y: 50 });
  assert.deepEqual(v, { s: 2, x: -100, y: -50 });
  assert.equal(zoomAt({ s: 2, x: 0, y: 0 }, 2, { x: 0, y: 0 }).s, 2);
});

test("search: words in the name, the connection or the SSH address", () => {
  const g = buildGraph(places, client, "x");
  assert.equal(matchNodes(g.nodes, "").size, 5);
  assert.deepEqual([...matchNodes(g.nodes, "gpu")], ["gpu"]);
  assert.deepEqual([...matchNodes(g.nodes, "ssh box")].sort(), ["gpu", "old"]);
  assert.deepEqual([...matchNodes(g.nodes, "old.example")], ["old"]);
});
