import assert from "node:assert/strict";
import { FullCityTileStreamer } from "../fullCityTiles";
import type { SliceCity } from "../cityData";
import { planExplorationRoute, routeProgress } from "../gameplay/explorationRoute";
import { mapCellKeys, rankAtlasSearch } from "../data/explorationAtlas";

const city = { buildings: [], roads: [] } as unknown as SliceCity;
let emitted = 0;
const streamer = new FullCityTileStreamer(
  { version: 1, cellSizeM: 2_000, origin: { lat: 0, lon: 0 }, cells: ["0,0"], source: "test" },
  async () => city,
  () => { emitted++; },
);

streamer.update({ x: 0, z: 0 });
await new Promise((resolve) => setTimeout(resolve, 0));
const afterLoad = emitted;
assert.ok(afterLoad > 0, "the initial loaded city tile must be emitted");

for (let frame = 0; frame < 120; frame++) streamer.update({ x: frame / 100, z: 0 });
assert.equal(emitted, afterLoad, "stable per-frame focus updates must not rebuild the city");

streamer.dispose();
console.log("fullCityTiles: cached city emits only when its desired tile set changes");

const transitions: Array<[string, number]> = [];
let resolveNextCenter!: (city: SliceCity) => void;
const nextCenter = new Promise<SliceCity>((resolve) => { resolveNextCenter = resolve; });
const transitionStreamer = new FullCityTileStreamer(
  { version: 1, cellSizeM: 2_000, origin: { lat: 0, lon: 0 }, cells: ["0,0", "1,0", "2,0"], source: "test" },
  (key) => key === "1,0" ? nextCenter : Promise.resolve({ ...city }),
  (center, tiles) => { transitions.push([center, tiles.length]); },
);
transitionStreamer.update({ x: 1000, z: 1000 });
await Promise.resolve();
assert.deepEqual(transitions.at(-1), ["0,0", 1]);
const transitionCount = transitions.length;
transitionStreamer.update({ x: 3950, z: 1000 });
await Promise.resolve();
assert.equal(transitions.length, transitionCount, "a prefetched neighbor must not replace the active city");
resolveNextCenter({ ...city });
await Promise.resolve();
assert.deepEqual(transitions.at(-1), ["1,0", 2]);
transitionStreamer.dispose();

const roads: SliceCity["roads"] = [
  { id: "a", osmId: 1, name: null, kind: "residential", oneway: 1, points: [[1800, 0], [2000, 0]] },
  { id: "b", osmId: 2, name: null, kind: "residential", oneway: 1, points: [[2000, 0], [2180, 0]] },
  { id: "stairs", osmId: 3, name: null, kind: "steps", points: [[2180, 0], [2180, 122]] },
  { id: "overpass", osmId: 4, name: null, kind: "secondary", bridge: "yes", layer: 1, points: [[2000, -120], [2000, 120]] },
];
const start = { x: 1840, z: 0 }, end = { x: 2150, z: 0 };
assert.deepEqual(planExplorationRoute(roads, start, end, "drive"), [[1840, 0], [2000, 0], [2150, 0]]);
assert.deepEqual(planExplorationRoute(roads, end, start, "drive"), []);
assert.deepEqual(planExplorationRoute(roads, start, { x: 2180, z: 122 }, "drive"), []);
assert.deepEqual(planExplorationRoute(roads, start, { x: 2180, z: 122 }, "walk").at(-1), [2180, 122]);
assert.deepEqual(planExplorationRoute(roads, start, { x: 2000, z: 120 }, "drive"), []);
assert.equal(routeProgress([[0, 0], [100, 0], [100, 100]], { x: 60, z: 8 }).remaining, 140);
assert.deepEqual(mapCellKeys([1900, 100, 2100, 150], new Set(["0,0", "1,0"]), 2), ["0,0", "1,0"]);
assert.equal(mapCellKeys([0, 0, 30_000, 40_000], new Set(), 16), null);
const places = [{ name: "越秀公园东门", x: 10, z: 0 }, { name: "越秀公园", x: 100, z: 0 }, { name: "越秀公园", x: 104, z: 1 }];
assert.deepEqual(rankAtlasSearch(places, "越秀公园", { x: 0, z: 0 }), [places[1], places[0]]);
const park = { name: "盧廉若公園", simplifiedName: "卢廉若公园", x: 12, z: 34 };
assert.deepEqual(rankAtlasSearch([park], "卢廉若公园", { x: 0, z: 0 }), [park]);
console.log("exploration atlas: cross-cell routing, one-way streets, pedestrian links and bridges match the OSM topology");
