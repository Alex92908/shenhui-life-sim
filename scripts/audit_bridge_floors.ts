// Run with standalone/node_modules/.bin/tsx scripts/audit_bridge_floors.ts
// Check geometry and collision generation per source tile. This does not simulate a vehicle.
import { readFileSync, readdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import type { SliceRoad } from "../client/src/world2/cityData";
import { prepareElevatedRoadPlan, buildElevatedRoadGeometry } from "../client/src/world2/render/elevatedRoads";

const root = "client/public/world2/cities/full/tiles/";
const seen = new Set<string>();
const failures: Record<string,string[]> = {};
let quads = 0;
const tiles = readdirSync(root).filter(f => f.endsWith(".json.gz")).sort();
for (const file of tiles) {
  const {roads}: {roads:SliceRoad[]} = JSON.parse(gunzipSync(readFileSync(root + file)).toString());
  const spans = roads.filter(r => {
    if (!r.bridge || r.bridge === "no" || r.points.length < 2 || seen.has(r.id) ||
        !/^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|living_street)(_link)?$/.test(r.kind)) return false;
    const length = r.points.slice(1).reduce((d,[x,z],i) => d + Math.hypot(x-r.points[i]![0],z-r.points[i]![1]),0);
    return length >= 150 || /大桥|大橋|Bridge/i.test(r.name ?? "");
  });
  if (!spans.length) continue;
  const {profiles:plans,profileBounds} = prepareElevatedRoadPlan(roads);
  const byId = new Map(plans.map(p => [p.road.id,p]));
  for (const road of spans) {
    seen.add(road.id);
    if (seen.size % 1000 === 0) console.error(seen.size);
    const p = byId.get(road.id);
    const fail = (why:string) => (failures[why] ??= []).push(road.id);
    if (!p) {fail("missing"); continue;}
    const box = profileBounds.get(p)!;
    const peers = plans.filter(other => {
      const b = profileBounds.get(other)!;
      return p !== other && box.minX <= b.maxX && box.maxX >= b.minX && box.minZ <= b.maxZ && box.maxZ >= b.minZ;
    });
    const {deck,floor} = buildElevatedRoadGeometry(p,peers);
    if (!floor.length || floor.length !== deck.length || floor.length !== (p.road.points.length-1)*18) fail("length");
    else {
      quads += floor.length/18;
      for (let i=0; i<floor.length; i++) {
        const delta = Math.abs(deck[i]! - floor[i]!);
        if (!Number.isFinite(delta) || delta > (i%3===1 ? 0.1 : 1e-6)) {fail("alignment"); break;}
      }
    }
  }
}
console.log(JSON.stringify({tiles:tiles.length, ways:seen.size, quads, failures},null,2));
if (Object.keys(failures).length) process.exitCode=1;
