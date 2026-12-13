import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { deviceGroups } from "./devicegroups.ts";
import type { MeshDevice, Place } from "./api.ts";

type CasePlace = { id: string; name: string; mac?: boolean; ssh?: string; ok: boolean };
type CaseDevice = { id: string; name: string; online: boolean; place?: string };
const { cases } = JSON.parse(fs.readFileSync(new URL("./devicegroups.cases.json", import.meta.url), "utf8"));

for (const c of cases)
  test(`deviceGroups: ${c.name}`, () => {
    const places = (c.places as CasePlace[]).map((p): Place => ({ id: p.id, name: p.name, mac: p.mac, ssh: p.ssh, default: false, tasks: 0, status: { ok: p.ok, checkedAt: 0 } }));
    const devices = (c.devices as CaseDevice[]).map((d): MeshDevice => ({ id: d.id, name: d.name, ip: null, online: d.online, lastSeen: null, place: d.place ?? null }));
    const g = deviceGroups(places, devices);
    assert.deepEqual(g.server.map((p) => p.id), c.server);
    assert.deepEqual(g.rows, c.rows);
  });
