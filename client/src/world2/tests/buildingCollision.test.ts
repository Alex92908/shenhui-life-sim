import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import RAPIER from "@dimforge/rapier3d-compat";
import { addBuildingColliders, addGroundPlane, addScenicTreeCollider, addScenicWallCollider, addStreetLineColliders, createPlayerCapsule, createPhysicsWorld, createVehicle } from "../physics";
import { setGroundedKinematicTarget } from "../gameplay/kinematicGround";
import { createEmptySliceCity, mergeFullCityTiles, type SliceCity, type SliceBuilding } from "../cityData";
import { matchesPunchedGroundComponent } from "../render/gbaProBlocks";

const removedPair = {
  minX: 0, maxX: 10, minZ: 0, maxZ: 22,
  walls: [[0, 0, 10, 0], [0, 0, 0, 22], [10, 0, 10, 22], [0, 22, 10, 22]] as [number, number, number, number][],
};
assert.ok(matchesPunchedGroundComponent(
  { minX: 0, maxX: 10, minZ: 0, maxZ: 12 }, [[0, 0], [10, 0], [10, 12], [0, 12]], removedPair,
), "a culled mesh containing adjacent buildings removes their matching individual colliders");
assert.equal(matchesPunchedGroundComponent(
  { minX: 2, maxX: 7, minZ: 3, maxZ: 16 }, [[2, 3], [7, 3], [7, 16], [2, 16]], removedPair,
), false, "a separate building inside the removed component's bounds keeps its collider");

const city = JSON.parse(readFileSync(new URL("../data/slice-city.json", import.meta.url), "utf8")) as SliceCity;
{
  const physics = await createPhysicsWorld();
  try {
    const origin = { x: 0, y: 2, z: 0 };
    const forward = { x: 0, y: 0, z: 1 };
    const corner = physics.world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.1, 0.5, 0.1).setTranslation(0.3, 2, 2)
        .setSensor(true).setCollisionGroups(0),
    );
    physics.markCameraOccluder(corner);
    physics.step(1 / 60);
    const hit = physics.castBuildingCamera(origin, forward, 5, 0.4);
    assert.ok(hit !== null && hit > 0 && hit < 2, "the near-plane sweep catches a projecting corner");
    assert.equal(physics.castBuildingRay({ ...origin, x: 0.3 }, forward, 5), null);
    assert.equal(physics.castSurfaceObstacleRay(origin, forward, 5, 0.4), null);
    assert.equal(physics.castBuildingCamera(origin, { x: 0, y: 0, z: -1 }, 5, 0.4), null);
    corner.setEnabled(false);
    physics.step(1 / 60);
    assert.equal(physics.castBuildingCamera(origin, forward, 5, 0.4), null);
  } finally {
    physics.dispose();
  }
}
console.log("PASS the third-person camera catches a facade corner without adding a movement obstacle");
const base = city.buildings[0]!;
const lShape: SliceBuilding = { ...base, height: 10, footprint: [[0,0],[8,0],[8,2],[2,2],[2,8],[0,8],[0,0]] };
const diamond: SliceBuilding = { ...base, height: 10, footprint: [[20,0],[24,4],[20,8],[16,4],[20,0]] };
for (const reversed of [false, true]) {
  const world = await createPhysicsWorld();
  try {
    const entry: SliceBuilding = { ...diamond, footprint: [[30,0],[42,0],[42,10],[30,10],[30,0]],
      enterable: { role: "shop", note: "E enters the linked indoor scene" } };
    const buildings = [lShape, diamond, entry].map((b) => ({ ...b, footprint: reversed ? [...b.footprint].reverse() : b.footprint }));
    addBuildingColliders(world, buildings);
    world.step(1 / 60);
    const down = (x: number, z: number) => world.world.castRay(new RAPIER.Ray({ x, y: 20, z }, { x: 0, y: -1, z: 0 }), 30, true);
    assert.ok(down(1, 6), "L-shaped wing must have a roof collider");
    assert.ok(down(6, 1));
    assert.equal(down(6, 6), null, "L-shaped recess must not contain an invisible box");
    assert.ok(down(20, 4));
    for (const x of [33, 36, 39]) {
      const threshold = world.castBuildingRay({ x, y: 1, z: -3 }, { x: 0, y: 0, z: 1 }, 5);
      assert.ok(threshold !== null && Math.abs(threshold - 3) < 0.01, "E-triggered entrance cannot let players walk into the building shell");
    }
    assert.equal(down(16.5, 0.5), null, "outside diagonal wall must remain clear");
    const wall = world.world.castRay(new RAPIER.Ray({ x: 6, y: 1, z: 6 }, { x: -1, y: 0, z: 0 }), 10, true);
    assert.ok(wall);
    assert.ok(Math.abs(wall.timeOfImpact - 4) < 0.01, "recess wall must match x=2");
    addGroundPlane(world, 100);
    const player = createPlayerCapsule(world, 6, 6);
    player.move(-1, 0, 3);
    for (let frame = 0; frame < 120; frame++) world.step(1 / 60);
    assert.ok(player.position().x > 2.2 && player.position().x < 2.6,
      `capsule should stop at the actual recess wall, got x=${player.position().x}`);
    assert.ok(Math.abs(player.position().z - 6) < 0.1);
    const car = createVehicle(world, 36, -10, Math.PI / 2);
    car.drive(0, 1, false, true);
    for (let frame = 0; frame < 150; frame++) world.step(1 / 60);
    assert.ok(car.position().z < -1.9, "the boosted car stops outside the shop facade");
    const stoppedZ = car.position().z;
    car.drive(0, -1, false);
    for (let frame = 0; frame < 90; frame++) world.step(1 / 60);
    assert.ok(car.position().z < stoppedZ - 0.7, "the driver can reverse away from the facade");
  } finally { world.dispose(); }
}
console.log("PASS concave and rotated building collision, both footprint windings");

{
  const world = await createPhysicsWorld();
  try {
    const podium: SliceBuilding = {
      ...base, id: "b1415166820", height: 22,
      footprint: [[21650, 26967], [21652, 26967], [21652, 26986], [21650, 26986]],
    };
    addBuildingColliders(world, [podium]);
    world.step(1 / 60);
    const direction = { x: 0.9458, y: 0, z: -0.3248 };
    const through = { x: 21648.5, y: 7.4, z: 26977.5 };
    assert.equal(world.castBuildingRay(through, direction, 6), null, "the mapped elevated access lane clears the podium wall");
    assert.ok(world.castBuildingRay({ ...through, y: 1 }, direction, 6) !== null, "the ground floor keeps its wall");
    assert.ok(world.castBuildingRay({ ...through, z: 26969 }, direction, 6) !== null, "the side of the vehicle passage stays solid");
  } finally {
    world.dispose();
  }
}
console.log("PASS podium passage opens the elevated road and keeps its surrounding walls");

{
  const world = await createPhysicsWorld();
  try {
    addGroundPlane(world, 80);
    const wall: SliceBuilding = { ...base, height: 6, footprint: [[0, -40], [0.35, -40], [0.35, 40], [0, 40], [0, -40]] };
    addBuildingColliders(world, [wall]);
    world.step(1 / 60);
    const car = createVehicle(world, -0.92, -20, Math.PI / 2);
    for (let frame = 0; frame < 70; frame++) {
      car.drive(0, 1, false);
      world.step(1 / 60);
    }
    const heading = car.heading();
    car.drive(-1, 0.7, false);
    for (let frame = 0; frame < 50; frame++) world.step(1 / 60);
    assert.ok(car.position().x < -0.2, `wall-hugging turn entered the wall at x=${car.position().x}`);
    assert.ok(Math.abs(car.heading() - heading) < 0.12, `heading yawed into the wall: ${car.heading()} from ${heading}`);
  } finally { world.dispose(); }
}
console.log("PASS a car pressed against a wall does not yaw into it");

{
  const world = await createPhysicsWorld();
  try {
    addGroundPlane(world, 80);
    const car = createVehicle(world, 0, 0, 0);
    car.place(0, 0, 0, 28);
    car.snapToFloor(0);
    assert.ok(car.position().y < 2, "an unsupported car returns to ground level");
    assert.ok(Math.abs(car.renderPosition().y - car.position().y) < 0.01,
      "the camera does not interpolate through the sky after recovery");
  } finally { world.dispose(); }
}
console.log("PASS unsupported vehicle elevation recovery");

{
  const world = await createPhysicsWorld();
  try {
    const actor = world.world.createRigidBody(world.rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0, 0));
    setGroundedKinematicTarget(actor, { x: 10, y: 25, z: 0 });
    world.step(1 / 60);
    assert.ok(Math.abs(actor.linvel().y) < 0.01, "streaming relocation must not launch nearby bodies");
    setGroundedKinematicTarget(actor, { x: 10.02, y: 25, z: 0 });
    world.step(1 / 60);
    assert.ok(actor.translation().x > 10, "ordinary movement still uses the kinematic target");
  } finally { world.dispose(); }
}
console.log("PASS streamed kinematic relocation has no vertical impulse");

{
  const world = await createPhysicsWorld();
  try {
    addGroundPlane(world, 60);
    for (const x of [-6, 6]) {
      addScenicWallCollider(world, {
        position: { x, y: 0, z: 0 },
        quaternion: { x: 0, y: 0, z: 0, w: 1 },
        scale: { x: 8 },
      }, 2.97, 0.48);
    }
    addScenicTreeCollider(world, 6, 0, 5, 1, false);
    world.step(1 / 60);
    const forward = { x: 0, y: 0, z: 1 };
    assert.ok(world.castBuildingRay({ x: 6, y: 1.8, z: -4 }, forward, 8) !== null);
    assert.equal(world.castBuildingRay({ x: 0, y: 1.8, z: -4 }, forward, 8), null);
    assert.ok(world.castBuildingRay({ x: 6, y: 1.8, z: 2 }, forward, 5) !== null);
    const player = createPlayerCapsule(world, 6, -4);
    player.move(0, 1, 4);
    for (let frame = 0; frame < 120; frame++) world.step(1 / 60);
    assert.ok(player.position().z < -0.5, "player capsule must stop outside the scenic wall");
  } finally { world.dispose(); }
}
console.log("PASS scenic wall and tree camera collision, open gate and blocked walking");

{
  const fenceTile = {
    ...createEmptySliceCity(),
    streetLines: [{ id: "boundary-fence", osmId: 1, kind: "fence" as const,
      points: [[-10, 0], [0, 0], [10, 0]] as [number, number][] }],
  };
  const gateTile = {
    ...createEmptySliceCity(),
    fixtures: [{ id: "lift-gate", osmId: 2, kind: "barrier", subkind: "lift_gate",
      name: null, position: [0, 0] as [number, number] }],
  };
  const snapshot = mergeFullCityTiles(createEmptySliceCity(), [fenceTile, gateTile]);
  const world = await createPhysicsWorld();
  try {
    addStreetLineColliders(world, snapshot.streetLines ?? []);
    world.step(1 / 60);
    const cast = (x: number) => world.world.castRay(new RAPIER.Ray({ x, y: 0.7, z: -3 }, { x: 0, y: 0, z: 1 }), 6, true);
    assert.equal(cast(0), null, "the entrance stays clear across neighboring tile boundaries");
    assert.equal(cast(2.9), null, "the opening preserves the mapped lift gate width");
    assert.ok(cast(4), "the adjacent fence remains solid");
  } finally { world.dispose(); }
}
console.log("PASS a gate in a neighboring tile opens the matching physical fence");
