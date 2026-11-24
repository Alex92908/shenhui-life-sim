import { Raycaster, Vector3 } from "three";
import assert from "node:assert/strict";
import { buildGreaterBayWorld, buildMappedAerialBackdrop } from "../render/regionWorld";
import type { FullCityTileIndex, RegionWorldData, SliceCity } from "../cityData";

const cell: RegionWorldData = {
  buildings: Array.from({ length: 1_200 }, (_, i) => {
    const x = (i % 80) * 12;
    const z = Math.floor(i / 80) * 12;
    return i % 2 ? [18, x, z, x, z+8, x+8, z+8, x+8, z] : [18, x, z, x+8, z, x+8, z+8, x, z+8];
  }),
  roads: [],
};
const world = buildGreaterBayWorld(
  { version: 1, cellSizeM: 8_000, cells: ["0,0"] },
  async () => cell,
);

world.update({ x: 0, z: 0 });
let timersRanWhileBuilding = false;
await new Promise<void>((resolve) => setTimeout(() => {
  timersRanWhileBuilding = world.group.children.length === 0;
  resolve();
}, 0));
assert.ok(timersRanWhileBuilding, "distant building geometry must yield to the browser event loop");

for (let i = 0; i < 100 && world.group.children.length === 0; i++) {
  await new Promise((resolve) => setTimeout(resolve, 2));
}
assert.equal(world.group.children.length, 1, "the streamed cell must finish and attach");
world.group.updateMatrixWorld(true);
for (const x of [4, 16]) {
  const roof = new Raycaster(new Vector3(x, 24, 4), new Vector3(0,-1,0)).intersectObject(world.group)[0];
  const wall = new Raycaster(new Vector3(x, 6,-4), new Vector3(0,0,1)).intersectObject(world.group)[0];
  assert.equal(roof?.distance, 6, "roof is visible from above for either OSM ring winding");
  assert.equal(wall?.distance, 4, "facade faces the street");
  assert.ok(wall?.normal && wall.normal.z < -.99, "facade lighting follows the wall normal");
}
world.dispose();
console.log("regionWorld: distant cell generation yields before attaching its geometry");

const requested: string[] = [];
const index: FullCityTileIndex = { version: 1, cellSizeM: 2_000, cells: ["3,0", "4,0", "5,0"],
  origin: { lat: 22.54875, lon: 113.9515 }, source: "test" };
const aerial = buildMappedAerialBackdrop(index, { version: 1, cellSizeM: 8_000, cells: ["0,0"] }, async (key) => {
  requested.push(key);
  return {
    buildings: [{ height: 12, footprint: [[8040, 10], [8050, 10], [8050, 20], [8040, 20], [8040, 10]] }],
    roads: [],
  } as unknown as SliceCity;
});
aerial.update({ x: 8100, z: 400 });
await new Promise((resolve) => setTimeout(resolve, 0));
assert.deepEqual(requested, ["4,0", "5,0"], "aerial detail fills only cells missing regional fabric");
const rendered = aerial.group.children.flatMap((child) => child.children);
assert.equal(rendered.length, 1, "a building shared by two detail tiles is only rendered once");
aerial.dispose();
assert.equal(aerial.group.children.length, 0, "closing the aerial view frees its geometry");
