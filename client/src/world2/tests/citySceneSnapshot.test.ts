import assert from "node:assert/strict";
import { createCitySceneSnapshot, createCitySceneSnapshotSteps } from "../citySceneSnapshot";
import { createEmptySliceCity, prepareStreetSurface } from "../cityData";
import type { SliceCity } from "../cityData";

const base = {
  ...createEmptySliceCity(),
  buildings: [{ id: "base-building" }],
  roads: [{ id: "shared-road" }, { id: "base-road" }],
  fixtures: [], greenAreas: [], waterways: [], streetLines: [],
} as unknown as SliceCity;
const detail = {
  ...createEmptySliceCity(),
  buildings: [{ id: "detail-building" }],
  roads: [{ id: "shared-road" }, { id: "detail-road" }],
  fixtures: [{ id: "fixture" }], greenAreas: [{ id: "park" }],
  waterways: [{ id: "river" }], streetLines: [{ id: "wall", kind: "wall", points: [[10, 0], [10, 15]] }],
} as unknown as SliceCity;

const snapshot = createCitySceneSnapshot(base, [detail], 7, "2,3");
assert.equal(snapshot.revision, 7);
assert.equal(snapshot.centerKey, "2,3");
assert.deepEqual(new Set(snapshot.city.roads.map((item) => item.id)), new Set(["shared-road", "base-road", "detail-road"]));
assert.equal(snapshot.buildingIds.has("detail-building"), true);
assert.equal(snapshot.roadIds.has("shared-road"), true);
assert.equal(snapshot.fixtureIds.has("fixture"), true);
assert.equal(snapshot.greenAreaIds.has("park"), true);
assert.equal(snapshot.waterwayIds.has("river"), true);
assert.equal(snapshot.streetLineIds.has("wall"), true);
console.log("citySceneSnapshot: one merged city view owns IDs for every outdoor layer");

const steps = createCitySceneSnapshotSteps(base, [detail], 7, "2,3");
let result = steps.next();
let yields = 0;
while (!result.done) {
  yields++;
  result = steps.next();
}
assert.ok(yields > 2);
assert.deepEqual(result.value, snapshot);

// Tree is in another grid cell. Its crown still has to clear the wall.
const shop = createCitySceneSnapshot({
  ...createEmptySliceCity(),
  buildings: [{ id: "shop", footprint: [[33,1],[39,1],[39,8],[33,8],[33,1]] }],
  roads: [{ id: "street", kind: "primary", points: [[28,0],[48,0]] }],
} as unknown as SliceCity, [], 8, "1,0");
assert.ok(shop.buildingIds.has("shop"));
assert.equal(shop.canopy.overlaps(30, 4, 4), true);
assert.equal(shop.canopy.overlaps(36, 4, 0), true);
assert.equal(shop.canopy.overlaps(30, 4, 2), false);

// The Xiaobei footpaths cross the covered Donghao channel, just before its open reach.
const channel = [329433956, 329291536].map(osmId => ({
  id: "w" + osmId, osmId, kind: "river" as const, name: "东濠涌", points: [],
}));
const surface = prepareStreetSurface({ ...createEmptySliceCity(), waterways: channel });
assert.deepEqual(surface.waterways, [channel[1]]);
