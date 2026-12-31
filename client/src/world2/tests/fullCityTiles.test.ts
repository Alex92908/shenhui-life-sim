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

// The street under the player can belong to any quadrant of a corner.
const cornerLoads: string[] = [];
const cornerViews: string[][] = [];
const corner = new FullCityTileStreamer(
  { version: 1, cellSizeM: 2000, origin: { lat: 0, lon: 0 },
    cells: ["0,0","-1,0","0,-1","-1,-1"], source: "test" },
  async key => { cornerLoads.push(key); return { ...city, source: key }; },
  (_, tiles) => cornerViews.push(tiles.map(t => t.source).sort()),
);
corner.update({ x: 5, z: 6 });
await Promise.resolve();
assert.deepEqual(cornerViews.at(-1), ["-1,-1","-1,0","0,-1","0,0"]);
const viewCount = cornerViews.length;
for (const x of [-5, 120, 330, 280]) corner.update({ x, z: 20 });
assert.equal(cornerViews.length, viewCount);
assert.equal(cornerLoads.length, 4);
corner.update({ x: 450, z: 20 });
assert.deepEqual(cornerViews.at(-1), ["0,-1","0,0"]);
corner.dispose();

const coastViews: string[] = [];
const coast = new FullCityTileStreamer(
  { version: 1, cellSizeM: 2000, origin: { lat: 0, lon: 0 }, cells: ["-1,-1"], source: "test" },
  async () => city,
  (key, tiles) => { if (tiles.length) coastViews.push(key); },
);
coast.update({ x: 12, z: 15 });
await Promise.resolve();
assert.deepEqual(coastViews, ["-1,-1"]);
coast.dispose();

// On long spans, load the next coast before the nearby deck disappears.
const bridgeKeys: string[] = [];
const spanStreamer = new FullCityTileStreamer(
  { version: 1, cellSizeM: 2000, origin: { lat: 0, lon: 0 }, cells: ["0,0","1,0"], source: "bridge" },
  async key => { bridgeKeys.push(key); return city; }, () => {},
);
spanStreamer.update({x: 1300, z: 1000});
await new Promise(resolve => setTimeout(resolve, 0));
assert.deepEqual(bridgeKeys, ["0,0"]);
spanStreamer.update({x: 1300, z: 1000}, true);
await new Promise(resolve => setTimeout(resolve, 0));
assert.deepEqual(bridgeKeys, ["0,0","1,0"]);
spanStreamer.dispose();
