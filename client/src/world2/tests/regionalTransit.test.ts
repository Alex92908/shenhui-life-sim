import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import type { SliceCity } from "../cityData";
import { isCoastalWater, type CoastData } from "../render/mappedCoast";
import { ringContains, ringDistance } from "../render/shoreGeometry";
import { metroTrackPlan, railService, railServiceCopy, regionalRailDestinations, stationAccess, type MetroAccessData } from "../data/metroAccess";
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
