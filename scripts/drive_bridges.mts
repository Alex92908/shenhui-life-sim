// python3 scripts/bridge_routes.py /tmp/routes.json
// standalone/node_modules/.bin/tsx scripts/drive_bridges.mts /tmp/routes.json 0 1 all > runs.jsonl
// Optional final "portals" mode drives isolated tunnel profiles. Never merge
// its results into the normal bridge audit until live terrain cutouts exist.
import { gunzipSync } from "node:zlib";
import { mappedPath } from "../client/src/world2/render/mappedBores";
import { tunnelChains } from "../client/src/world2/data/tunnelInventory";
import { boreContact, portalContact, bridgePortals, roadTunnel } from "../client/src/world2/render/roadTunnel";
import type { SliceCity } from "../client/src/world2/cityData";
import { readFileSync } from "node:fs";
import { Scene } from "three";
import type { SliceRoad } from "../client/src/world2/cityData";
import {
  DEFAULT_VEHICLE_SPEC,
  createPhysicsWorld,
  createGroundTileGrid,
  createVehicle,
} from "../client/src/world2/physics";
import {
  createElevatedRoads,
  planElevatedRoads,
} from "../client/src/world2/render/elevatedRoads";

type P = [number, number];
const {
  ways,
  targets,
  adj,
  interior,
}: {
  interior: Record<string, Record<string, number>[]>;
  ways: Record<string, SliceRoad>;
  targets: string[];
  adj: Record<string, string[][]>;
} = JSON.parse(readFileSync(process.argv[2]!, "utf8"));
// JOINS=/tmp/ends.json extends the missing ends using the directed
// matches from review_bridge_tunnels.py. Keep older baseline modes separate.
type Match = {roads:string; into:boolean; x:number; z:number; id:number};
const matches:Match[] = process.env.JOINS ? JSON.parse(readFileSync(process.env.JOINS,"utf8")) : [];
function connectingBore(match?:Match) {
  if (!match) return;
  const path=mappedPath(tunnelChains.find(row=>row.ids[0]===match.id)!)!;
  const first=distance(path.points[0]!,[match.x,match.z])<=.05;
  if(!first && distance(path.points.at(-1)!,[match.x,match.z])>.05)throw Error("stale bore endpoint");
  return {path,forward:first===match.into};
}
const slow = process.argv[7] === "slow";
const shard = Number(process.argv[3]),
  total = Number(process.argv[4]);
const distance = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const ends = (r: SliceRoad, dir: number) =>
  dir === 1 ? r.points : r.points.slice().reverse();
// A built deck may include part of the surveyed adjacent ground way.
// Trim that duplicate length, retaining the full slope and any ground
// remaining beyond its toe. Never bridge a gap by snapping to a nearby road.
function trimOverlap(points: P[], toe: P): P[] {
  if (distance(points[0]!, toe) < 0.01) return points;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!;
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const t = ((toe[0] - a[0]) * dx + (toe[1] - a[1]) * dz) / (dx * dx + dz * dz);
    if (t >= 0 && t <= 1 && distance(toe, [a[0] + t * dx, a[1] + t * dz]) < 0.01)
      return [toe, ...points.slice(i)];
  }
  return points;
}
const named = (id: string) => /大桥|大橋|Bridge/i.test(ways[id]!.name ?? "");
const used = new Set<string>();
function extend(
  id: string,
  dir: number,
  seen: Set<string>,
  same: boolean,
  side: number,
) {
  const a = ways[id]!,
    ps = ends(a, dir),
    end = ps.at(-1)!,
    before = ps.at(-2)!;
  let best = -2,
    next: string | undefined,
    sign = 1;
  for (const j of adj[id]?.[dir === 1 ? 1 : 0] ?? []) {
    if (seen.has(j)) continue;
    const b = ways[j]!;
    if (
      same &&
      (a.name !== b.name ||
        !adj[j] ||
        (!a.name && a.kind !== b.kind) ||
        !goal.has(j))
    )
      continue;
    const d = distance(end, b.points[0]!) < 0.36 ? 1 : -1;
    if (b.oneway && b.oneway !== d * side) continue;
    const q = d === 1 ? b.points[1]! : b.points.at(-2)!;
    const score =
      ((end[0] - before[0]) * (q[0] - end[0]) +
        (end[1] - before[1]) * (q[1] - end[1])) /
      (distance(before, end) * distance(end, q) || 1);
    if (score > best && score > -0.35) {
      best = score;
      next = j;
      sign = d;
    }
  }
  let join: number | undefined;
  if (!same)
    for (const [j, k] of Object.entries(
      interior[id]?.[dir === 1 ? 1 : 0] ?? {},
    )) {
      if (seen.has(j)) continue;
      const b = ways[j]!;
      for (const d of [-1, 1]) {
        if (b.oneway && b.oneway !== d * side) continue;
        const q = b.points[k + d]!;
        const score =
          ((end[0] - before[0]) * (q[0] - end[0]) +
            (end[1] - before[1]) * (q[1] - end[1])) /
          (distance(before, end) * distance(end, q) || 1);
        if (score > best && score > -0.35) {
          best = score;
          next = j;
          sign = d;
          join = k;
        }
      }
    }
  return next ? { id: next, dir: sign, join } : null;
}
const goal = new Set(targets);
const jobs: { id: string; dir: number }[][] = [];
for (const id of targets
  .filter((id) => process.argv[5] === "all" || named(id))
  .sort((a, b) => Number(named(b)) - Number(named(a)))) {
  for (const dir of ways[id]!.oneway ? [ways[id]!.oneway!] : [1, -1]) {
    if (used.has(id + ":" + dir)) continue;
    const chain = [{ id, dir }],
      seen = new Set([id]);
    for (const side of [1, -1]) {
      while (true) {
        const tip = side === 1 ? chain.at(-1)! : chain[0]!;
        // Walk backwards by reversing the incident one-way check as well.
        const n = extend(tip.id, tip.dir * side, seen, true, side);
        if (!n) break;
        n.dir *= side;
        if (used.has(n.id + ":" + n.dir)) break;
        seen.add(n.id);
        if (side === 1) chain.push(n);
        else chain.unshift(n);
      }
    }
    for (const r of chain) used.add(r.id + ":" + r.dir);
    jobs.push(chain);
  }
}
const only = process.argv[6]
  ? new Set(readFileSync(process.argv[6], "utf8").trim().split("\n"))
  : null;
const profiles = new Map<string, NonNullable<ReturnType<typeof roadTunnel>>>();
if (process.argv[8] === "portals") {
  const tiles: SliceCity[] = ["-1_13","-1_14","-22_20"].map(k =>
    JSON.parse(gunzipSync(readFileSync("client/public/world2/cities/full/tiles/"+k+".json.gz")).toString()));
  for (const spec of bridgePortals) {
    const feature = tiles.flatMap(t => t.underground ?? []).find(t => t.osmId === spec.osmId)!;
    const tunnel = roadTunnel(feature)!;
    const approach = tiles.flatMap(t => t.roads).find(r => r.id === spec.approach)!;
    const bridge = ways[spec.bridge]!;
    if (approach.oneway !== 1 || bridge.oneway !== 1 ||
        distance(approach.points.at(spec.entry ? -1 : 0)!,tunnel.points.at(spec.entry ? 0 : -1)!) > 0.03 ||
        distance(bridge.points.at(spec.entry ? 0 : -1)!,tunnel.points.at(spec.entry ? -1 : 0)!) > 0.03)
      throw Error("Mismatch at portal "+spec.osmId);
    ways[approach.id] = approach;
    ways[feature.id] = { ...bridge, id: feature.id, osmId: spec.osmId, bridge: null, layer: -1,
      tunnel: "yes", points: tunnel.points, widthM: tunnel.width, lanes: spec.lanes };
    profiles.set(feature.id,tunnel);
  }
}
for (const [index, chain] of jobs.entries()) {
  if (index % total !== shard) continue;
  if (only && !only.has(chain[0]!.id + ":" + chain[0]!.dir)) continue;
  const key = chain.map(c=>c.id+":"+c.dir).join(" ");
  const links = matches.filter(m=>m.roads===key);
  if(process.env.JOINS_ONLY && !links.length)continue;
  const before=connectingBore(links.find(m=>!m.into));
  const after=connectingBore(links.find(m=>m.into));
  const first = chain[0]!,
    last = chain.at(-1)!;
  const ids = new Set(chain.map((c) => c.id));
  const entry = extend(first.id, -first.dir, ids, false, -1),
    exit = extend(last.id, last.dir, ids, false, 1);
  if ((before && entry) || (after && exit)) throw Error("duplicate approach "+key);
  if (entry) entry.dir *= -1;
  const portal = [...profiles.entries()].find(([,t]) => t.spec.entry ? first.id === t.spec.bridge : last.id === t.spec.bridge);
  if (profiles.size && !portal) continue;
  if (portal) {
    const [id, {spec}] = portal;
    if (spec.entry ? entry : exit) throw Error("Already connected "+id);
    const through = {id,dir:1};
    const access = {id:spec.approach,dir:1};
    if (spec.entry) chain.unshift(access,through);
    else chain.push(through,access);
  }
  const route = [...(entry ? [entry] : []), ...chain, ...(exit ? [exit] : [])];
  for (const c of route) {
    ids.add(c.id);
    for (const j of adj[c.id]?.flat() ?? []) ids.add(j);
  }
  const roads = [...ids].map((i) => ways[i]!);
  const plans = planElevatedRoads(roads);
  let tunnelStart = Infinity, tunnelEnd = Infinity;
  let start = 0,
    finish = 0;
  const line: { x: number; z: number; y: number; s: number; w: number }[] = [];
  for (const c of route) {
    const profile = profiles.get(c.id);
    if (profile) {
      tunnelStart = line.at(-1)!.s;
      tunnelEnd = tunnelStart + profile.total;
    }
    const p = plans.find((o) => o.road.id === c.id);
    let points = ends(p?.road ?? ways[c.id]!, c.dir);
    if (!p && (c === entry || c === exit) && c.join === undefined) {
      const target = c === entry ? first : last;
      const deck = plans.find(o => o.road.id === target.id);
      if (deck) {
        const toe = ends(deck.road, target.dir).at(c === entry ? 0 : -1)!;
        points = c === entry ? trimOverlap([...points].reverse(), toe).reverse() : trimOverlap(points, toe);
      }
    }
    const join = c === entry ? entry.join : c === exit ? exit.join : undefined;
    const index =
      join === undefined
        ? -1
        : points.findIndex(
            (q) => distance(q, ways[c.id]!.points[join]!) < 0.01,
          );
    if (join !== undefined && index < 0)
      throw Error("Missing approach node " + c.id);
    for (let i = 0; i < points.length; i++) {
      if (index >= 0 && (c === entry ? i > index : i < index)) continue;
      const [x, z] = points[i]!,
        j = c.dir === 1 ? i : points.length - 1 - i;
      const prev = line.at(-1),
        d = prev ? Math.hypot(x - prev.x, z - prev.z) : 0;
      if (prev && d < 0.001) continue;
      line.push({
        x,
        z,
        y: profile?.heights[j] ?? p?.heights[j] ?? 0,
        s: (prev?.s ?? 0) + d,
        w: profile?.width ?? p?.widths[j] ?? 7,
      });
    }
    if (c === entry) start = line.at(-1)!.s;
    if (c === last) finish = line.at(-1)!.s;
  }
  // Use up to 32 m of the actual tunnel at either end. A short tunnel
  // still needs space behind the starting point to stay in its shell.
  function continuation(link:{path:Bore;forward:boolean},ahead:boolean) {
    const {path,forward}=link;
    const end=ahead?line.at(-1)!:line[0]!;
    const points=[];
    for(let j=0;j<path.points.length;j++){
      const i=forward===ahead?j:path.points.length-1-j;
      const [x,z]=path.points[i]!;
      if(!j){
        if(Math.hypot(x-end.x,z-end.z)>.05 || Math.abs(end.y)>.10) throw Error("broken joint "+key);
        continue;
      }
      const d=forward===ahead?path.distances[i]!:path.total-path.distances[i]!;
      if(d>path.total-2) break;
      points.push({x,z,y:path.heights[i]!,s:end.s+(ahead?d:-d),w:path.widths?.[i]??path.width});
      if(d>=32)break;
    }
    if((points.length===0)||Math.abs(points.at(-1)!.s-end.s)<10)throw Error("short approach "+key);
    return points;
  }
  if(before)line.unshift(...continuation(before,false).reverse());
  if(after)line.push(...continuation(after,true));
  const length = line.at(-1)!.s;
  const from = before ? Math.max(-32,line[0]!.s) : portal?.[1].spec.entry ? Math.max(0,tunnelStart-15) : Math.max(0, start - 7),
    to = after ? Math.min(length,finish+32) : portal && !portal[1].spec.entry ? Math.min(length,tunnelEnd+15) : Math.min(length, finish + 7);
  let at = 1;
  function point(s: number) {
    while (at < line.length - 1 && line[at]!.s < s) at++;
    while (at > 1 && line[at - 1]!.s > s) at--;
    const a = line[at - 1]!,
      b = line[at]!,
      t = Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s)));
    return {
      x: a.x + t * (b.x - a.x),
      z: a.z + t * (b.z - a.z),
      y: a.y + t * (b.y - a.y),
      w: a.w + t * (b.w - a.w),
    };
  }
  const a = point(from),
    b = point(from + 2),
    h = Math.atan2(b.z - a.z, b.x - a.x);
  const world = await createPhysicsWorld();
  const surfaceGroups = 0x00010001, undergroundGroups = 0x00020002;
  for (const t of new Set([portal?.[1],before?.path,after?.path])) {
    if(!t)continue;
    const floor = world.world.createCollider(world.rapier.ColliderDesc.trimesh(
      t.positions,t.indices,world.rapier.TriMeshFlags.FIX_INTERNAL_EDGES).setCollisionGroups(undergroundGroups).setFriction(0.9));
    world.markWalkableSlope(floor);
  }
  const ground = createGroundTileGrid(world, portal ? surfaceGroups : undefined);
  ground.update(a);
  const runtime = createElevatedRoads(new Scene(), world, roads);
  const car = createVehicle(world, a.x, a.z, h);
  for (let i = 0; i < Math.ceil(roads.length / 6) + 2; i++)
    runtime.update(a.x, a.z, true);
  car.place(a.x, a.z, h, a.y + 0.042);
  let leftBore=!before, enteredBore=!after;
  if(before)car.setCollisionGroups(undergroundGroups);
  // Keep a second parked car directly above the bore. Its ground must
  // remain solid while the test car descends and crosses underneath it.
  const surface = portal ? point((tunnelStart+tunnelEnd)/2) : null;
  const parked = surface ? createVehicle(world,surface.x,surface.z,0) : null;
  parked?.setCollisionGroups(surfaceGroups);
  parked?.setParked(false);
  let surfaceDrift = 0;
  let s = from,
    stalled = 0,
    status = "timeout",
    maxError = 0;
  for (let f = 0; f < (to - from) * (slow ? 32 : 18) + 400; f++) {
    const pos = car.position();
    if(before && !leftBore && boreContact(before.path,pos.x,pos.z).inset<.6){
      car.setCollisionGroups(surfaceGroups);
      leftBore=true;
    }
    if(after && !enteredBore && s>finish-10 && portalContact(after.path,pos.x,pos.z,
       pos.y-DEFAULT_VEHICLE_SPEC.height/2,car.heading(),DEFAULT_VEHICLE_SPEC.width)){
      car.setCollisionGroups(undergroundGroups);
      enteredBore=true;
    }
    if (portal) {
      car.setCollisionGroups(s > tunnelStart + 4 && s < tunnelEnd - 4 ? undergroundGroups : surfaceGroups);
      ground.update(pos,surface!);
      surfaceDrift = Math.max(surfaceDrift, Math.abs(parked!.position().y - DEFAULT_VEHICLE_SPEC.height/2));
      if (surfaceDrift > 0.1) throw Error("Lost surface support");
    }
    if (f % 18 === 0) {
      if (!portal) ground.update(pos);
      runtime.update(pos.x, pos.z, true);
    }
    let dist = Infinity,
      best = s;
    for (let t = s; t <= Math.min(to + 0.1, s + 1); t += 0.1) {
      const p = point(t),
        d = (pos.x - p.x) ** 2 + (pos.z - p.z) ** 2;
      if (d < dist) {
        dist = d;
        best = t;
      }
    }
    if (best > s) stalled = 0;
    else stalled++;
    s = best;
    const p = point(s);
    const error = Math.abs(
      pos.y - DEFAULT_VEHICLE_SPEC.height / 2 - p.y - 0.042,
    );
    maxError = Math.max(maxError, error);
    if (error > 1.1) {
      status = "height";
      break;
    }
    if (dist > (p.w / 2) ** 2) {
      status = "edge";
      break;
    }
    if (stalled > 105) {
      status = "blocked";
      break;
    }
    if (s >= to - 0.3) {
      status = portal ? (portal[1].spec.entry ? exit : entry) ? "profile-only" : "open-end"
        : !leftBore || !enteredBore ? "no-switch"
        : (entry || before) && (exit || after) ? "passed" : "open-end";
      break;
    }
    const q = point(s + 5);
    const turn = Math.atan2(q.z - pos.z, q.x - pos.x) - car.heading();
    car.drive(
      Math.max(-1, Math.min(1, 4 * Math.atan2(Math.sin(turn), Math.cos(turn)))),
      slow ? 0.26 : 0.75,
      false,
    );
    world.step(1 / 60);
  }
  console.log(
    JSON.stringify({
      name: ways[first.id]!.name,
      portal: portal?.[1].spec,
      joins: links.length ? {before:before?.path.spec.osmId, after:after?.path.spec.osmId, leftBore, enteredBore} : undefined,
      surfaceDrift: portal ? +surfaceDrift.toFixed(4) : undefined,
      chain,
      entry,
      exit,
      metres: Math.round(to - from),
      travelled: Math.round(s - from),
      status,
      throttle: slow ? 0.26 : 0.75,
      maxError: +maxError.toFixed(2),
      end: car.position(),
    }),
  );
  runtime.dispose();
  world.dispose();
}
