import assert from "node:assert/strict";
import * as THREE from "three";
import { createEmptySliceCity, type SliceRoad } from "../cityData";
import { clearGroundRoadGuardRails } from "../citySceneSnapshot";
import { addGroundPlane, addStreetLineColliders, createPhysicsWorld, createPlayerCapsule, createVehicle } from "../physics";
import { buildElevatedRoadGeometry, createElevatedRoads, planElevatedRoads } from "../render/elevatedRoads";

const way = (id: string, kind: string, points: [number, number][], bridge: string | null, layer: number): SliceRoad =>
  ({ id, osmId: id.length, name: id, kind, points, bridge, layer });
const main = way("walkway", "footway", [[-22, 0], [0, 0], [22, 0]], "yes", 1);
const stairs = way("north stairs", "steps", [[0, 0], [0, 12]], null, 0);
const street = way("street underneath", "primary", [[0, -50], [0, 50]], null, 0);
const roads = [main, stairs, street];
const profiles = planElevatedRoads(roads);
const profile = profiles.find(({ road }) => road === stairs)!;
assert.ok(profile.stairs, "a mapped staircase joins its footbridge even with a different layer tag");
assert.equal(profile.heights[0], 5.3);
assert.equal(profile.heights[1], 0);
const stairsGeometry = buildElevatedRoadGeometry(profile);
assert.ok(stairsGeometry.deck.length > 30 * 18, "one 5.3 m flight has over 30 modeled steps");
assert.notEqual(stairsGeometry.deck.length, stairsGeometry.floor.length, "the walking mesh follows the stair nosings");

const walkway = buildElevatedRoadGeometry(profiles.find(({ road }) => road.id === main.id)!);
for (let i = 0; i < walkway.rails.length; i += 18) {
  const [x, y, z] = walkway.rails.slice(i, i + 3);
  assert.ok(!(Math.abs(x!) < 0.65 && z! > 0 && y! > 4.9), "the rail cannot cross the open staircase mouth");
}
assert.ok(walkway.rails.length > 0, "the outer bridge edges retain their rail");

const upper = way("upper flight", "steps", [[0, 0], [0, 6]], null, 0);
const landing = way("switchback landing", "footway", [[0, 6], [2, 6]], null, 0);
const lower = way("lower flight", "steps", [[2, 6], [2, 12]], null, 0);
const switchback = planElevatedRoads([lower, landing, upper, street, main]);
const upperHeight = switchback.find(({ road }) => road === upper)!.heights[1]!;
const lowerHeight = switchback.find(({ road }) => road === lower)!.heights[0]!;
const landingHeights = switchback.find(({ road }) => road === landing)!.heights;
assert.ok(upperHeight > 2.5 && upperHeight < 2.8, "shared landing stays halfway up the two flights");
assert.deepEqual(landingHeights, [upperHeight, lowerHeight]);
assert.ok(Math.abs(upperHeight - lowerHeight) < 0.01, "the landing is level between stairways");

const world = await createPhysicsWorld();
const scene = new THREE.Scene();
const bridges = createElevatedRoads(scene, world, roads);
for (let i = 0; i < 5; i++) bridges.update(0, 10, true);
const player = createPlayerCapsule(world, 0, 11.5, 0.08);
for (let i = 0; i < 480; i++) {
  player.move(0, -1, 2.1);
  world.step(1 / 60);
}
const p = player.position();
assert.ok(p.z < 0.85 && p.y > 4.9, `walk across the modeled staircase into the open landing (${JSON.stringify(p)})`);
bridges.dispose();
player.dispose?.();
world.dispose();

// Regression: bent steep footbridge staircase (Hong Kong Hoi Wang Rd r627699906 pattern)
// must be smoothly climbable all the way around the bend onto the 5.3 m upper deck.
const bentMain = way("bent-main", "footway", [[-24, 0], [0, 0], [20, 0]], "yes", 1);
const bentStair = way("bent-stair", "footway", [[0, 0], [1.64, -3.25], [8.61, -2.03]], "yes", 1);
const bentStreet = way("bent-street", "primary", [[-14, -50], [-14, 50]], null, 0);
const bentWorld = await createPhysicsWorld();
bentWorld.world.createCollider(bentWorld.rapier.ColliderDesc.cuboid(50, 0.5, 50).setTranslation(0, -0.5, 0));
const bentScene = new THREE.Scene();
const bentBridges = createElevatedRoads(bentScene, bentWorld, [bentMain, bentStair, bentStreet]);
for (let i = 0; i < 6; i++) bentBridges.update(4, -2, true);
const bentPlayer = createPlayerCapsule(bentWorld, 9.2, -2.03, 0);
for (let i = 0; i < 30; i++) bentWorld.step(1 / 60);
for (const goal of [[1.64, -3.25], [0, 0]] as const) {
  for (let i = 0; i < 300; i++) {
    const pos = bentPlayer.position();
    const dx = goal[0] - pos.x, dz = goal[1] - pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.45) break;
    bentPlayer.move(dx / dist, dz / dist, 2.8);
    bentWorld.step(1 / 60);
  }
}
const bentTop = bentPlayer.position();
assert.ok(bentTop.y > 5.8 && Math.hypot(bentTop.x, bentTop.z) < 0.8, `climb bent steep staircase onto upper deck (${JSON.stringify(bentTop)})`);
bentBridges.dispose();
bentPlayer.dispose?.();
bentWorld.dispose();
console.log("PASS shared-node stair access, clear railing opening and physical ascent");

const crossing = way("surface-highway", "primary", [[0, -30], [0, 30]], null, 0);
const driveway = way("service-driveway", "service", [[28, -12], [28, 12]], null, 0);
const raised = way("crossing-viaduct", "motorway", [[-20, 0], [20, 0]], "yes", 1);
const clearStreet = clearGroundRoadGuardRails({
  ...createEmptySliceCity(), roads: [crossing, raised, driveway],
  streetLines: [
    { id: "cross-lanes", osmId: 1, kind: "guard_rail", points: [[-18, 0], [18, 0]] },
    { id: "driveway-fence", osmId: 3, kind: "fence", points: [[20, 0], [36, 0]] },
    { id: "parallel-rail", osmId: 2, kind: "guard_rail", points: [[8, -12], [8, 12]] },
  ],
});
assert.equal(clearStreet.streetLines?.[0]?.runs?.length, 2);
assert.equal(clearStreet.streetLines?.[2]?.runs, undefined, "parallel rails remain continuous");
const crossingWorld = await createPhysicsWorld();
try {
  addStreetLineColliders(crossingWorld, clearStreet.streetLines ?? []);
  crossingWorld.step(1 / 60);
  const ray = (x: number, z: number, dx: number, dz: number) =>
    crossingWorld.world.castRay(new crossingWorld.rapier.Ray({ x, y: 0.5, z }, { x: dx, y: 0, z: dz }), 6, true);
  assert.equal(ray(0, -3, 0, 1), null, "traffic under the viaduct can cross the old rail position");
  assert.equal(ray(28, -3, 0, 1), null, "the mapped service driveway stays open");
  assert.ok(ray(35, -3, 0, 1), "the fence outside the driveway remains solid");
  assert.ok(ray(-12, -3, 0, 1), "the outer rail survives");
  assert.ok(ray(6, 5, 1, 0), "the parallel roadside rail remains solid");
  addGroundPlane(crossingWorld, 40);
  const car = createVehicle(crossingWorld, 0, -8, Math.PI / 2);
  for (let frame = 0; frame < 150; frame++) {
    car.drive(0, 1, false);
    crossingWorld.step(1 / 60);
  }
  assert.ok(car.position().z > 3, "the vehicle crosses the old barrier in normal driving physics");
} finally { crossingWorld.dispose(); }

const ramp = way("ramp", "motorway_link", [[0, 0], [0, 12]], "yes", 1);
const rampMesh = buildElevatedRoadGeometry({
  road: ramp, heights: [4, 7], widths: [4, 4], stairs: false,
  approaches: [{ x: 0, z: 0, dx: 0, dz: 1, width: 5, height: 4, grade: 0.25, length: 8 }],
});
assert.ok(rampMesh.rails.length > 0, "rails outside the merge stay in place");
assert.deepEqual(rampMesh.railColliders, rampMesh.rails, "visible rails and collision use the same geometry");
for (let i = 0; i < rampMesh.rails.length; i += 18) {
  assert.ok(rampMesh.rails[i + 2]! >= 7.8, "sloped junction mouth stays open");
}
console.log("PASS underpass carriageway, connected ramp opening, and matching rail colliders");
