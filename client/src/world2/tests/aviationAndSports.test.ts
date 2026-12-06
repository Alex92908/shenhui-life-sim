import assert from "node:assert/strict";
import * as THREE from "three";
import { createFootballGoal, PORTABLE_GOAL } from "../render/footballGoal";
import { addBuildingColliders, addGroundPlane, createPhysicsWorld, createPlayerCapsule } from "../physics";
import {
  AVIATION_SPORT_CATALOG,
  createAviationAndSportsSystem,
} from "../render/aviationAndSports";

assert.equal(AVIATION_SPORT_CATALOG.length, 23, "Expected 23 aviation, skating, skiing, sports & outdoor modes");

const scene = new THREE.Scene();
const sys = createAviationAndSportsSystem(scene, () => 0);

for (const item of AVIATION_SPORT_CATALOG) {
  const startRes = sys.start(item.id, { x: 10, z: 20 });
  assert.ok(startRes.toast.length > 0, `Start toast missing for ${item.id}`);
  assert.equal(sys.snapshot().mode, item.id);

  // Step 20 frames with forward + ascend input
  for (let i = 0; i < 20; i++) {
    sys.update(0.05, { x: 10, z: 20 }, null, {
      moveX: 0.2,
      moveZ: -0.8,
      ascend: true,
      descend: false,
      camYaw: 0,
    });
  }

  const actRes = sys.triggerAction();
  assert.ok(actRes.toast.length > 0, `Action toast missing for ${item.id}`);
  const secRes = sys.triggerSecondaryAction();
  assert.ok(secRes.toast.length > 0, `Secondary action toast missing for ${item.id}`);

  if (item.id === "drone") {
    const cam1 = sys.toggleDroneCamera();
    assert.equal(cam1.active, false);
    const cam2 = sys.toggleDroneCamera();
    assert.equal(cam2.active, true);
  }

  const stopRes = sys.stop();
  assert.ok(stopRes && stopRes.toast.length > 0, `Stop failed for ${item.id}`);
  assert.equal(sys.snapshot().mode, "none");
}

sys.dispose();
console.log(`PASS aviationAndSports: all ${AVIATION_SPORT_CATALOG.length}/11 3D aviation, skating, surfing & ball sports verified`);

const roofHeight = 36;
const world = await createPhysicsWorld();
addBuildingColliders(world, [{
  id: "landing-test-building", osmId: 1, name: null, kind: "office", levels: 10, height: roofHeight,
  footprint: [[-10, -10], [10, -10], [10, 10], [-10, 10]],
}]);
world.step(1 / 60);
const rooftop = createAviationAndSportsSystem(new THREE.Scene(), () => 0, world.castBuildingRay);
const controls = { moveX: 0, moveZ: 0, ascend: false, descend: true, camYaw: 0 };
rooftop.start("helicopter", { x: 0, y: roofHeight, z: 0 });
let flight = rooftop.update(0.05, { x: 0, z: 0 }, null, controls);
assert.ok(flight.overridePlayerPos!.y > roofHeight + 10, "takeoff starts above the roof");
for (let i = 0; i < 100; i++) flight = rooftop.update(0.05, { x: 0, z: 0 }, null, controls);
assert.ok(Math.abs(flight.overridePlayerPos!.y - roofHeight) < 0.3, "helicopter reaches roof instead of hovering at clearance height");
rooftop.update(0.05, { x: 0, z: 0 }, null, { ...controls, descend: false });
assert.ok(Math.abs((rooftop.stop()?.returnFloorY ?? 0) - roofHeight) < 0.001,
  "ending flight while landed preserves the roof elevation");
rooftop.dispose();
world.dispose();
console.log("PASS helicopter touchdown and roof-height exit on a Rapier building collider");

// Shot segments can cross an entire panel during one frame.
const goal = createFootballGoal(new THREE.Vector3(11, 0, 23), Math.PI / 2, PORTABLE_GOAL);
const local = (x: number, y: number, z: number) =>
  goal.toLocal(goal.toWorld(new THREE.Vector3(x, y, z)));
assert.equal(goal.sweep(local(0, 1, 1), local(0, 1, -0.5)), 1, "goal mouth stays open");
assert.ok(goal.sweep(local(0, 1, 1), local(0, 1, -6)) < 1, "back net catches a fast shot");
assert.ok(goal.sweep(local(6, 1, -1), local(0, 1, -1)) < 1, "side net blocks an outside shot");
assert.ok(goal.sweep(local(0, 5, -1), local(0, 1, -1)) < 1, "roof net blocks a descending shot");
assert.ok(goal.sweep(local(3.6, 1, 1), local(3.6, 1, -0.5)) < 1, "front post blocks the ball");

const pitchWorld = await createPhysicsWorld();
addGroundPlane(pitchWorld, 50);
const pitch = createAviationAndSportsSystem(new THREE.Scene(), () => 0, undefined, undefined, pitchWorld);
pitch.start("football", { x: 0, z: 0 });
const walker = createPlayerCapsule(pitchWorld, 0, -7);
const walkTowardNet = () => {
  for (let i = 0; i < 180; i++) {
    walker.move(0, -1, 4);
    pitchWorld.step(1 / 60);
  }
};
walkTowardNet();
assert.ok(walker.position().z < -8.5, "player can enter via the goal mouth");
assert.ok(walker.position().z > -10.3, "back net stops the walking player");
pitch.stop();
walkTowardNet();
assert.ok(walker.position().z < -10.5, "temporary net collider is removed when football ends");
pitch.dispose();
pitchWorld.dispose();
console.log("PASS football goal mouth, ball sweeps, player collision, and portable goal cleanup");
