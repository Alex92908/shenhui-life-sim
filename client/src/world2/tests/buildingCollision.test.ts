import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import RAPIER from "@dimforge/rapier3d-compat";
import { addBuildingColliders, addGroundPlane, addScenicTreeCollider, addScenicWallCollider, addStreetLineColliders, createPlayerCapsule, createPhysicsWorld, createVehicle } from "../physics";
import { createEmptySliceCity, mergeFullCityTiles, type SliceCity, type SliceBuilding } from "../cityData";
const city = JSON.parse(readFileSync(new URL("../data/slice-city.json", import.meta.url), "utf8")) as SliceCity;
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
