import assert from "node:assert/strict";
import * as THREE from "three";
import type { SliceRoad } from "../cityData";
import { createPhysicsWorld, createPlayerCapsule } from "../physics";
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
console.log("PASS shared-node stair access, clear railing opening and physical ascent");
