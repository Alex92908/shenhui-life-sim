import { garageFloor } from "../render/parkingAccess";
import { entranceLocal } from "../render/stationStairs";
import { railInTunnel } from "../gameplay/railSchedule";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createCitySceneSnapshot } from "../citySceneSnapshot";
import { createEmptySliceCity, prepareStreetSurface, type SliceCity } from "../cityData";
import { isCoastalWater, type CoastData } from "../render/mappedCoast";
import { ringContains, ringDistance } from "../render/shoreGeometry";
import { elevatedStationBuilding, metroTrackPlan, railService, railServiceCopy, regionalRailDestinations, stationAccess, type MetroAccessData } from "../data/metroAccess";
import { createCurbPlacement } from "../render/curbPlacement";
import { locateMetroEntrance } from "../render/metroEntrances";

function load(region: string): MetroAccessData {
  const url = new URL(`../../../public/world2/cities/transit/${region}-rail.json.gz`, import.meta.url);
  return JSON.parse(gunzipSync(readFileSync(url)).toString());
}

for (const region of ["dg", "fs", "gz", "hk", "hz", "jm", "mo", "zh", "zq", "zs"]) {
  const data = load(region);
  assert.ok(Object.keys(data.stations).length >= 2, region);
  for (const [pair, [primary, track]] of Object.entries(data.connections)) {
    const [a, b] = pair.split("|") as [string, string];
    for (const [line, points] of [[primary, track] as const, ...Object.entries(data.parallelConnections?.[pair] ?? {})]) {
      assert.ok(data.stations[a]?.levels[line], `${region} / ${a} / ${line}`);
      assert.ok(data.stations[b]?.levels[line], `${region} / ${b} / ${line}`);
      assert.ok(points.length > 1 && points.every((point) => point.every(Number.isFinite)), `${region} / ${pair}`);
    }
  }
}

const hk = load("hk");
const stops = ["九龍", "香港"].map((name) => ({ ...hk.stations[name]!, name }));
for (const line of ["東涌綫", "機場快綫"]) {
  assert.deepEqual(regionalRailDestinations(hk, "九龍", line).get("香港"), ["九龍", "香港"]);
  const forward = metroTrackPlan(hk, stops, line);
  const reverse = metroTrackPlan(hk, [...stops].reverse(), line);
  assert.ok(forward.matchedLine && reverse.matchedLine);
  assert.equal(forward.fromLine, line);
  assert.equal(reverse.toLine, line);
  assert.deepEqual(forward.path, [...reverse.path].reverse());
}
assert.equal(metroTrackPlan(hk, stops, "荃灣綫").matchedLine, false);
assert.ok(regionalRailDestinations(hk, "荔景", "東涌綫").has("青衣"));
console.log("PASS mapped station pairs for all ten regional packs and bidirectional parallel services");

for (const region of ["zh", "zs", "jm"]) {
  const data = load(region);
  const lines = new Set(Object.values(data.connections).map(([line]) => line));
  for (const extras of Object.values(data.parallelConnections ?? {})) for (const line of Object.keys(extras)) lines.add(line);
  assert.deepEqual([...lines], ["广珠城际"], `${region} passenger rail is intercity`);
  assert.equal(railService(region), "intercity");
}
assert.equal(railService("gz"), "metro");
assert.equal(railServiceCopy("intercity").barrier.includes("地铁"), false);
assert.match(railServiceCopy("intercity").hallSign, /检票口/);
assert.match(railServiceCopy("metro").gateVerb, /刷卡过闸/);
console.log("PASS Zhuhai, Zhongshan and Jiangmen stay labelled as intercity rail");

type XY = [number, number];
const dataUrl = (path: string) => new URL(`../../../public/world2/cities/${path}`, import.meta.url);
function readGzip<T>(path: string): T {
  return JSON.parse(gunzipSync(readFileSync(dataUrl(path))).toString());
}
const hubs = readGzip<{
  airports: Record<string, { name: string; door: [number, number, number, number, number | null] }>;
  ferries: Record<string, { stops: { name: string; approach: XY; berth: XY }[] }>;
}>("transit/hubs.json.gz");
const coast = readGzip<CoastData>("bay-coast.json.gz");

function assertPublicLanding(name: string, x: number, z: number) {
  assert.ok(!isCoastalWater(coast, x, z), `${name} is in the sea`);
  const cellX = Math.floor(x / 2000), cellZ = Math.floor(z / 2000);
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    const path = `full/tiles/${cellX + dx}_${cellZ + dz}.json.gz`;
    if (!existsSync(dataUrl(path))) continue;
    const tile = readGzip<SliceCity>(path);
    for (const b of tile.buildings) {
      assert.ok(!ringContains(b.footprint, x, z) && ringDistance(b.footprint, x, z) > 0.75,
        `${name} overlaps ${b.name ?? b.id}`);
    }
  }
}
for (const airport of Object.values(hubs.airports)) {
  const [x, z, nx, nz] = airport.door;
  assertPublicLanding(airport.name, x, z);
  assertPublicLanding(airport.name + " 出门", x + nx * 1.5, z + nz * 1.5);
}
for (const route of Object.values(hubs.ferries)) for (const stop of route.stops) {
  assertPublicLanding(stop.name, ...stop.approach);
  assert.ok(Math.hypot(stop.approach[0] - stop.berth[0], stop.approach[1] - stop.berth[1]) < 160,
    `${stop.name} must stay near the mapped pier`);
}
console.log("PASS airport and ferry approaches avoid adjacent-tile building shells and sea");

const tileCache = new Map<string, SliceCity | null>();
const curbCache = new Map<string, ReturnType<typeof createCurbPlacement>>();
function cityTile(x: number, z: number) {
  const key = `${Math.floor(x / 2000)}_${Math.floor(z / 2000)}`;
  if (tileCache.has(key)) return { key, tile: tileCache.get(key) ?? null };
  const path = `full/tiles/${key}.json.gz`;
  const tile = existsSync(dataUrl(path)) ? readGzip<SliceCity>(path) : null;
  tileCache.set(key, tile);
  return { key, tile };
}
function curbFor(key: string, tile: SliceCity) {
  const cached = curbCache.get(key);
  if (cached) return cached;
  const curb = createCurbPlacement();
  for (const road of tile.roads ?? []) curb.addRoad(road);
  curbCache.set(key, curb);
  return curb;
}
function streetEntrance(data: MetroAccessData, name: string, line: string) {
  const station = data.stations[name];
  if (!station) return null;
  const access = stationAccess(data, name, station, line)[0];
  if (!access) return null;
  const { key, tile } = cityTile(access.x, access.z);
  if (!tile) return null;
  return locateMetroEntrance(tile, curbFor(key, tile), access, (x, z) => isCoastalWater(coast, x, z));
}
function assertPlayableRide(region: string, data: MetroAccessData) {
  for (const [pair, [line]] of Object.entries(data.connections).slice(0, 24)) {
    const [left, right] = pair.split("|") as [string, string];
    const stops = [left, right].map((name) => {
      const station = data.stations[name];
      return station ? { name, x: station.x, z: station.z } : null;
    });
    if (stops.some((stop) => !stop)) continue;
    const ride = stops as { name: string; x: number; z: number }[];
    const forward = metroTrackPlan(data, ride, line);
    const back = metroTrackPlan(data, [...ride].reverse(), line);
    if (!forward.matchedLine || !back.matchedLine || forward.path.length < 2) continue;
    const entrances = [left, right].map((name) => streetEntrance(data, name, line));
    if (entrances.every((entry) => entry && !isCoastalWater(coast, entry.x, entry.z))) {
      console.log(`PASS ${region} ${left} ↔ ${right} on ${line} can be entered from the street`);
      return;
    }
  }
  assert.fail(`${region} has no street-accessible return ride in the first 24 connections`);
}
for (const region of ["dg", "fs", "gz", "hk", "hz", "jm", "mo", "zh", "zq", "zs"]) assertPlayableRide(region, load(region));
const shenzhenUrl = new URL("../../../public/world2/cities/shenzhen-metro-access.json.gz", import.meta.url);
if (existsSync(shenzhenUrl)) assertPlayableRide("sz", JSON.parse(gunzipSync(readFileSync(shenzhenUrl)).toString()));

// Source coverage is per edge, including parallel services and reversed rides.
// A missing match may never be silently borrowed from an adjacent track.
for (const region of ["dg","fs","gz","hk","hz","jm","mo","zh","zq","zs","sz"]) {
  const pack: MetroAccessData = region==="sz" ? readGzip("shenzhen-metro-access.json.gz") : load(region);
  for (const [pair,[line,points]] of Object.entries(pack.connections)) {
    const stops=pair.split("|").map(name=>({ name, ...pack.stations[name]! }));
    for(const [service,track] of [[line,points] as const,...Object.entries(pack.parallelConnections?.[pair]??{})]) {
      const tags=pack.trackCover?.[pair]?.[service];
      assert.ok(tags && /^[UBS?]+$/.test(tags) && tags.length===track.length-1,region+pair);
      const plan=metroTrackPlan(pack,stops,service);
      const back=metroTrackPlan(pack,[...stops].reverse(),service);
      assert.equal(plan.trackCover,tags,region+pair);
      assert.equal(back.trackCover,[...tags].reverse().join(""),region+pair);
      assert.equal(plan.path.length,plan.trackCover.length+1);
      for(let i=1;i<tags.length;i++) {
        if(["UB","BU","US","SU"].includes(tags.slice(i-1,i+1)))
          assert.equal(plan.altitudes[i],0,region+pair);
      }
    }
  }
}
// Independently documented links fill only unknown edges. Keep the
// mixed bridge and underground alignment at Barra under review.
assert.match(load("mo").trackCover!["海洋|馬會"]!["氹仔線"]!, /^B+$/);
assert.match(load("mo").trackCover!["運動場|馬會"]!["氹仔線"]!, /^B+$/);
assert.match(load("hk").trackCover!["會展|金鐘"]!["東鐵綫"]!, /^U+$/);
assert.match(load("gz").trackCover!["南村万博|磨碟沙"]!["广州地铁18号线"]!, /^U+$/);
assert.match((readGzip("shenzhen-metro-access.json.gz") as MetroAccessData).trackCover!["大运|金源"]!["16"]!, /^U+$/);
assert.match(load("mo").trackCover!["橫琴|蓮花"]!["橫琴線"]!,/^U+B+$/);
assert.match(load("hk").trackCover!["海洋公園|金鐘"]!["南港島綫"]!,/^B+U+$/);
assert.match(load("hk").trackCover!["利東|海怡半島"]!["南港島綫"]!,/^U+$/);
assert.equal(railInTunnel([30,100],"BU",.299,-5),false);
assert.equal(railInTunnel([30,100],"BU",.30,0),true);
assert.equal(railInTunnel([30,100],"U?",.70,-5),true);
assert.equal(railInTunnel([30,100],"UB",1,-5),false);


const szAccess = readGzip<MetroAccessData>("shenzhen-metro-access.json.gz");
for (const [name, line, ref, flight] of [
  ["坪洲", "1", "A", "plaza"],
  ["塘尾", "11", "B", "up"],
] as const) {
  const access = stationAccess(szAccess, name, szAccess.stations[name]!, line).find(e => e.ref === ref);
  assert.ok(access?.mapped);
  const { key, tile } = cityTile(access.x, access.z);
  assert.ok(tile);
  const street = prepareStreetSurface(tile);
  const buildings = street.buildings.filter(b => !elevatedStationBuilding(szAccess, b));
  const { city } = createCitySceneSnapshot(createEmptySliceCity(), [{ ...street, buildings }], 1, key);
  const door = locateMetroEntrance(city, curbFor(key + ":street", city), access, (x, z) => isCoastalWater(coast, x, z));
  assert.equal(door?.flight, flight, name);
  assert.ok(door && Math.hypot(door.x - access.x, door.z - access.z) < .01, JSON.stringify(door));
  for (const offset of [-1, 0, 3.9]) {
    const local = entranceLocal(door, door.x + Math.sin(door.yaw) * offset, door.z + Math.cos(door.yaw) * offset);
    assert.ok(Math.abs(local.front - offset) < .001 && Math.abs(local.across) < .001);
  }
}
assert.equal(garageFloor(1), 0);
assert.equal(garageFloor(0), 0);
assert.equal(garageFloor(-10), -1.675);
assert.equal(garageFloor(-20), -3.35);
assert.equal(garageFloor(-30), -3.35);
console.log("PASS mapped sunken plaza, elevated landing, street return direction and garage ramp");
