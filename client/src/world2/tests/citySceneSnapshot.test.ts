import assert from "node:assert/strict";
import { createCitySceneSnapshot, createCitySceneSnapshotSteps } from "../citySceneSnapshot";
import { createEmptySliceCity } from "../cityData";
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
