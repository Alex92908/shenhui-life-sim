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
  id: "landing-test-building", osmId: 1, name: null, kind: "office", levels: 10, height: roofHeight, enterable: null,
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

const campWorld = await createPhysicsWorld();
addGroundPlane(campWorld, 50);
const camping = createAviationAndSportsSystem(new THREE.Scene(), () => 0, undefined, undefined, campWorld);
camping.start("camping", { x: 0, z: 0 });
const doorway = camping.interactAtCamp(-3.75, -0.7);
assert.ok(doorway?.kind === "tent" && doorway.entering);
const exit = camping.interactAtCamp(doorway.x, doorway.z);
assert.ok(exit?.kind === "tent" && !exit.entering);
assert.ok(camping.getCampView(doorway.x, doorway.z, Math.PI), "camera fits inside the tent");
assert.equal(camping.getCampView(exit.x, exit.z, 0), null, "outside returns to street camera");
const chair = camping.interactAtCamp(1.95, 0.7);
assert.ok(chair?.kind === "seat" && chair.seat.seatY === 0.45);
const camper = createPlayerCapsule(campWorld, -3.75, -0.2);
const walkIntoTent = () => {
  for (let i = 0; i < 180; i++) {
    camper.move(0, -1, 3.0);
    campWorld.step(1 / 60);
  }
};
walkIntoTent();
assert.ok(camper.position().z < -2.5 && camper.position().z > -5, "entry is open and the rear wall blocks walking");
camping.stop();
walkIntoTent();
assert.ok(camper.position().z < -5, "closing the campsite clears its collision");
camping.dispose();
campWorld.dispose();
console.log("PASS campsite door traversal, chair, interior camera, and collision cleanup");

const dive = createAviationAndSportsSystem(new THREE.Scene(), () => 4);
const entry = dive.start("scuba_diving", { x: 50, z: 60, returnPoint: { x: 20, z: 30 } });
assert.deepEqual([entry.spawnX, entry.spawnZ], [50, 60], "dive spawns at the checked sea coordinate");
let swimmer;
for (let i = 0; i < 400; i++) {
  swimmer = dive.update(1 / 60, { x: 50, z: 60 }, null,
    { moveX: 1, moveZ: 0, ascend: false, descend: false, camYaw: 0 }).overridePlayerPos!;
}
assert.ok(swimmer && swimmer.x > 51 && Math.hypot(swimmer.x - 50, swimmer.z - 60) <= 8.001 && swimmer.y < -1);
const oldYaw = swimmer.yaw;
let rising;
for (let i = 0; i < 240; i++) {
  rising = dive.update(1 / 60, { x: 50, z: 60 }, null,
    { moveX: 0, moveZ: 0, ascend: true, descend: false, camYaw: 0, yawInput: 1 }).overridePlayerPos!;
}
assert.ok(rising && rising.y > swimmer.y && rising.y <= -0.95 && rising.yaw > oldYaw);
let sinking;
let bottomMotion;
for (let i = 0; i < 360; i++) {
  const frame = dive.update(1 / 60, { x: 50, z: 60 }, null,
    { moveX: 0, moveZ: 0, ascend: false, descend: true, camYaw: 0 });
  sinking = frame.overridePlayerPos!;
  bottomMotion = frame.scubaMotion;
}
assert.ok(sinking && Math.abs(sinking.y - (-6 + 0.09)) < 0.001 && bottomMotion?.grounded);
const offBottom = dive.update(1 / 60, { x: 50, z: 60 }, null,
  { moveX: 0, moveZ: 0, ascend: true, descend: false, camYaw: 0 });
assert.equal(offBottom.scubaMotion?.grounded, false, "ascending leaves the seabed stance");

dive.requestScubaLanding();
for (let i = 0; i < 400; i++) {
  bottomMotion = dive.update(1 / 60, { x: 50, z: 60 }, null,
    { moveX: 0, moveZ: 0, ascend: false, descend: false, camYaw: 0 }).scubaMotion;
}
assert.equal(bottomMotion?.grounded, true, "one press engages a standing landing without holding C");
assert.equal(bottomMotion?.floorY, -6, "standing uses the rendered seabed datum");

const ashore = dive.stop();
assert.deepEqual([ashore?.returnX, ashore?.returnZ], [20, 30]);
dive.dispose();
console.log("PASS scuba underwater movement, dive boundary, and shore return");

const reefScene = new THREE.Scene();
const reef = createAviationAndSportsSystem(reefScene, () => 0);
const reefOrigin = { x: 0, z: 0 };
const stillDive = { moveX: 0, moveZ: 0, ascend: false, descend: false, camYaw: 0 };
const reefFrame = (input = stillDive) => reef.update(1 / 60, reefOrigin, null, input);

reef.start("scuba_diving", reefOrigin);
let sharkCue = "";
for (let i = 0; i < 360 && !sharkCue; i++) {
  reefFrame();
  sharkCue = reef.snapshot().spearfishing!.sharkWarning;
}
assert.match(sharkCue, /蓄势/, "the shark warns the diver before committing to a charge");
const oxygenAtWarning = reef.snapshot().spearfishing!.oxygenPct;
let biteToast = "";
for (let i = 0; i < 240 && !biteToast; i++) {
  const frame = reefFrame();
  if (frame.toast?.includes("被鲨鱼咬中")) biteToast = frame.toast;
}
assert.match(biteToast, /损失/);
assert.ok(reef.snapshot().spearfishing!.oxygenPct < oxygenAtWarning - 20, "a diver who stays in the charge path loses oxygen");
const afterBite = reef.snapshot().spearfishing!.oxygenPct;
for (let i = 0; i < 90; i++) reefFrame();
assert.ok(reef.snapshot().spearfishing!.oxygenPct > afterBite - 4, "one charge cannot hit again during recovery");

reef.stop();
reef.start("scuba_diving", reefOrigin);
sharkCue = "";
for (let i = 0; i < 480 && !sharkCue; i++) {
  reefFrame();
  sharkCue = reef.snapshot().spearfishing!.sharkWarning;
}
assert.match(sharkCue, /蓄势/);
const dodgeOxygen = reef.snapshot().spearfishing!.oxygenPct;
assert.match(reef.triggerSecondaryAction().toast, /脚蹼冲刺/, "F dodges rather than gathering during a warning");
for (let i = 0; i < 240 && reef.snapshot().spearfishing!.sharkDodges === 0; i++) {
  reefFrame({ ...stillDive, moveX: 1, descend: true });
}
assert.equal(reef.snapshot().spearfishing!.sharkDodges, 1, "moving away from the committed path avoids the charge");
assert.ok(reef.snapshot().spearfishing!.oxygenPct > dodgeOxygen - 8, "a successful dodge incurs only normal oxygen use");
reef.dispose();
console.log("PASS scuba shark warning, dodge, single-hit charge, and oxygen loss");

const huntSys = createAviationAndSportsSystem(new THREE.Scene(), () => 0);
huntSys.start("hunting", { x: 0, z: 0 });
huntSys.update(0.05, { x: 0, z: 3.2 }, null, { moveX: 0, moveZ: 0, ascend: false, descend: false, camYaw: Math.PI });
const initialHunt = huntSys.snapshot().hunting!;
assert.ok(initialHunt.nearestPreyDist >= 18, `wildlife should start spread out clear of targets (got ${initialHunt.nearestPreyDist}m)`);
assert.equal(initialHunt.chasingCount, 0, "wildlife should not be panicking before hunter approaches");

// Walk right up to the first red fox (-18.5, -24.0) to spook & chase it!
for (let i = 0; i < 45; i++) {
  huntSys.update(0.05, { x: -18.5, z: -20.0 }, null, { moveX: 0, moveZ: 0, ascend: false, descend: false, camYaw: Math.PI });
}
const chasedHunt = huntSys.snapshot().hunting!;
assert.ok(chasedHunt.chasingCount >= 1, "approaching wildlife should trigger fleeing/chasing");

// Aim camera ray straight at the center Olympic target (0, 1.18, -14.5) and fire!
huntSys.setHuntingControl?.({
  aimOrigin: { x: 0, y: 1.6, z: 2.0 },
  aimDir: { x: 0, y: (1.18 - 1.6) / 16.5, z: -16.5 / 16.5 },
  aiming: true,
  holdDraw: true,
});
for (let i = 0; i < 12; i++) {
  huntSys.update(0.05, { x: 0, z: 2.0 }, null, { moveX: 0, moveZ: 0, ascend: false, descend: false, camYaw: Math.PI });
}
assert.equal(huntSys.snapshot().hunting!.lockedName, "奥运五环草靶", "camera crosshair ray should lock onto target");
huntSys.setHuntingControl?.({ holdDraw: false });
for (let i = 0; i < 30; i++) {
  huntSys.update(0.05, { x: 0, z: 2.0 }, null, { moveX: 0, moveZ: 0, ascend: false, descend: false, camYaw: Math.PI });
}
assert.ok(huntSys.snapshot().hunting!.targetsHit >= 1, "camera-crosshair arrow with gravity compensation should hit the target");
huntSys.dispose();
console.log("PASS hunting wildlife spread, chasing flee AI, and camera-crosshair ballistic aiming");
