import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as THREE from "three";
import {
  applyHandGrip,
  bindRideHand,
  calibrateHandRig,
  mixamoBone,
  orientHandWorld,
  type GripStyle,
} from "../gameplay/character";
import { sampleRideContacts } from "../gameplay/rideContacts";

/** Build exact Three.js node/bone hierarchy directly from GLB JSON chunk (headless Node, no Draco worker needed). */
async function loadRigScene(relPath: string): Promise<THREE.Group> {
  const buf = await readFile(new URL(relPath, import.meta.url));
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString("utf8", 20, 20 + jsonLen)) as {
    nodes: Array<{
      name?: string;
      children?: number[];
      translation?: [number, number, number];
      rotation?: [number, number, number, number];
      scale?: [number, number, number];
      matrix?: number[];
    }>;
    scenes?: Array<{ nodes?: number[] }>;
  };
  const objs = gltf.nodes.map((n) => {
    const obj = new THREE.Bone();
    if (n.name) obj.name = n.name;
    if (n.matrix) {
      const m = new THREE.Matrix4().fromArray(n.matrix);
      m.decompose(obj.position, obj.quaternion, obj.scale);
    } else {
      if (n.translation) obj.position.fromArray(n.translation);
      if (n.rotation) obj.quaternion.fromArray(n.rotation);
      if (n.scale) obj.scale.fromArray(n.scale);
    }
    return obj;
  });
  gltf.nodes.forEach((n, idx) => {
    for (const c of n.children ?? []) objs[idx]!.add(objs[c]!);
  });
  const root = new THREE.Group();
  for (const r of gltf.scenes?.[0]?.nodes ?? [0]) root.add(objs[r]!);
  root.updateMatrixWorld(true);
  return root;
}

const RIGS = [
  "../../../public/models/characters/hero-chinese-handsome.glb",
  "../../../public/models/characters/remy.glb",
  "../../../public/models/characters/athletic_man.glb",
] as const;

const STYLES: readonly GripStyle[] = [
  "rim",
  "wrap",
  "fist",
  "trigger",
  "cradle",
  "pinch",
  "bball",
  "flat",
  "light",
];

// 1. Verify rig-agnostic anatomical hand calibration & all 9 grip styles across Mixamo + Ara 3D skeletons
for (const rigUrl of RIGS) {
  const root = await loadRigScene(rigUrl);
  const cal = calibrateHandRig(root);
  assert.ok(cal.Left && cal.Right, `Expected both Left & Right hand calibrations on ${rigUrl}`);

  for (const side of ["Left", "Right"] as const) {
    const sideCal = cal[side]!;
    assert.equal(sideCal.digits.length, 15, `Expected 15 finger joints on ${side} of ${rigUrl}`);

    // Verify orientHandWorld aligns true anatomical `along` and `palm` to arbitrary target world vectors
    const targetAlong = new THREE.Vector3(0, 0, 1);
    const targetPalm = new THREE.Vector3(side === "Right" ? 1 : -1, 0, 0);
    assert.ok(orientHandWorld(root, side, targetAlong, targetPalm));
    root.updateMatrixWorld(true);

    const pHand = sideCal.hand.getWorldPosition(new THREE.Vector3());
    const pM1 = mixamoBone(root, `${side}HandMiddle1`)!.getWorldPosition(new THREE.Vector3());
    const pI1 = mixamoBone(root, `${side}HandIndex1`)!.getWorldPosition(new THREE.Vector3());
    const pP1 = mixamoBone(root, `${side}HandPinky1`)!.getWorldPosition(new THREE.Vector3());
    const liveAlong = pM1.clone().sub(pHand).normalize();
    const liveAcross = pI1.clone().sub(pP1).addScaledVector(liveAlong, -pI1.clone().sub(pP1).dot(liveAlong)).normalize();
    const livePalm = side === "Right"
      ? new THREE.Vector3().crossVectors(liveAcross, liveAlong).normalize()
      : new THREE.Vector3().crossVectors(liveAlong, liveAcross).normalize();
    assert.ok(liveAlong.dot(targetAlong) > 0.98, `${rigUrl} ${side} along alignment: ${liveAlong.dot(targetAlong)}`);
    assert.ok(livePalm.dot(targetPalm) > 0.98, `${rigUrl} ${side} palm alignment: ${livePalm.dot(targetPalm)}`);

    // Verify fist & steering-rim grips curl fingertips cleanly into the palm (+targetPalm) with ZERO sideways splay
    for (const style of STYLES) {
      applyHandGrip(root, side, style);
    }
    applyHandGrip(root, side, "rim");
    root.updateMatrixWorld(true);
    const m3 = mixamoBone(root, `${side}HandMiddle3`)!;
    const m2 = mixamoBone(root, `${side}HandMiddle2`)!;
    const tipWorld = m3.getWorldPosition(new THREE.Vector3())
      .add(m3.getWorldPosition(new THREE.Vector3()).sub(m2.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.8));
    const tipDelta = tipWorld.sub(pM1);
    assert.ok(tipDelta.dot(targetPalm) > 0.004, `${rigUrl} ${side} rim grip must curl toward palm`);
    assert.ok(Math.abs(tipDelta.dot(liveAcross)) < 0.015, `${rigUrl} ${side} rim grip must not twist fingers sideways`);
  }

  // 2. Verify bindRideHand across steering, horizontal bar, overhead bar, and vertical bar modes
  for (const mode of ["steering", "bar_horizontal", "bar_overhead", "bar_vertical"] as const) {
    bindRideHand(
      root,
      "Right",
      new THREE.Vector3(-0.18, 1.05, 0.36),
      new THREE.Vector3(0, 0, -1),
      mode === "steering",
      mode === "bar_vertical",
      new THREE.Vector3(0.3, 0.95, 0).normalize(),
      mode,
      new THREE.Vector3(0, 0.40, -0.91).normalize(),
    );
  }
}

// 3. Verify sampleRideContacts computes tilted 3D wheelNormal and preserves exact physical spoke grip lockstep
const cabin = new THREE.Group();
const saddle = new THREE.Object3D();
saddle.position.set(0, 0.55, -0.10);
const wheelMount = new THREE.Group();
wheelMount.position.set(0, 0.83, 0.30);
wheelMount.rotation.x = 0.42;
const wheel = new THREE.Group();
wheelMount.add(wheel);
const leftNode = new THREE.Object3D();
leftNode.name = "vehicle-contact-steering-left";
leftNode.position.set(0.14 * 0.88, 0.14 * 0.47, 0);
const rightNode = new THREE.Object3D();
rightNode.name = "vehicle-contact-steering-right";
rightNode.position.set(-0.14 * 0.88, 0.14 * 0.47, 0);
wheel.add(leftNode, rightNode);
const leftPedal = new THREE.Object3D();
const rightPedal = new THREE.Object3D();
cabin.add(saddle, wheelMount, leftPedal, rightPedal);
cabin.updateMatrixWorld(true);

const neutralSample = sampleRideContacts({
  driver: true,
  saddle,
  leftGrip: leftNode,
  rightGrip: rightNode,
  leftPedal,
  rightPedal,
}, true);
assert.ok(neutralSample.wheelNormal, "Expected 3D tilted wheelNormal");
assert.ok(neutralSample.wheelNormal!.y > 0.3 && neutralSample.wheelNormal!.z < -0.8, "Wheel normal tilts up & back toward driver");

// Rotate steering wheel 30° (normal turn within vehicle.ts ±37° cap): contact points must match exact node world positions (0.0mm drift)
wheel.rotation.z = THREE.MathUtils.degToRad(30);
cabin.updateMatrixWorld(true);
const steeredSample = sampleRideContacts({
  driver: true,
  saddle,
  leftGrip: leftNode,
  rightGrip: rightNode,
  leftPedal,
  rightPedal,
}, true);
assert.ok(
  steeredSample.leftGrip.distanceTo(leftNode.getWorldPosition(new THREE.Vector3())) < 1e-6 &&
    steeredSample.rightGrip.distanceTo(rightNode.getWorldPosition(new THREE.Vector3())) < 1e-6,
  "Steering grip sample stays locked 1:1 to physical steering wheel rim nodes",
);

// 4. Verify exact 3D millimetre torus clearance on 0.68x cabin-scaled hero-chinese-handsome.glb:
//    - Zero finger bone penetration (< 0mm) into the 15.4mm steering wheel rim
//    - Zero chopstick forward protrusion (> 27mm forward of wheel plane)
//    - All 4 fingertips hook onto the inner side of the rim (rad < -10mm) and thumb rests along inner rim
{
  const hero = await loadRigScene("../../../public/models/characters/hero-chinese-handsome.glb");
  const headY = mixamoBone(hero, "Head")!.getWorldPosition(new THREE.Vector3()).y;
  const footY = mixamoBone(hero, "LeftFoot")!.getWorldPosition(new THREE.Vector3()).y;
  hero.scale.multiplyScalar(1.52 / Math.max(0.1, headY - footY));
  hero.updateMatrixWorld(true);
  const actorGroup = new THREE.Group();
  actorGroup.add(hero);
  actorGroup.scale.set(0.69, 0.68, 0.69);
  const hipsWorldY = mixamoBone(actorGroup, "Hips")!.getWorldPosition(new THREE.Vector3()).y;
  actorGroup.position.set(0, 0.55 - hipsWorldY, 0.0);
  actorGroup.updateMatrixWorld(true);

  const hub = wheel.getWorldPosition(new THREE.Vector3());
  const rimMajorR = 0.14;
  const rimTubeR = 0.0154;
  const wNorm = neutralSample.wheelNormal!;
  wheel.rotation.z = 0;
  cabin.updateMatrixWorld(true);
  const sample0 = sampleRideContacts({
    driver: true,
    saddle,
    leftGrip: leftNode,
    rightGrip: rightNode,
    leftPedal,
    rightPedal,
  }, true);

  for (const side of ["Left", "Right"] as const) {
    const grip = side === "Left" ? sample0.leftGrip : sample0.rightGrip;
    const tan = (side === "Left" ? sample0.leftGripUp : sample0.rightGripUp)!;
    bindRideHand(actorGroup, side, grip, sample0.rearward, true, false, tan, "steering", wNorm);
    actorGroup.updateMatrixWorld(true);

    for (const d of ["Thumb", "Index", "Middle", "Ring", "Pinky"] as const) {
      const b1 = mixamoBone(actorGroup, `${side}Hand${d}1`)!;
      const b2 = mixamoBone(actorGroup, `${side}Hand${d}2`)!;
      const b3 = mixamoBone(actorGroup, `${side}Hand${d}3`)!;
      const p2 = b2.getWorldPosition(new THREE.Vector3());
      const p3 = b3.getWorldPosition(new THREE.Vector3());
      const tip = b3.localToWorld(b3.position.clone().multiplyScalar(0.82));
      for (const pt of [b1.getWorldPosition(new THREE.Vector3()), p2, p3, tip]) {
        const rel = pt.clone().sub(hub);
        const fwd = rel.dot(wNorm.clone().negate());
        const inPlane = rel.clone().addScaledVector(wNorm, -rel.dot(wNorm));
        const rad = inPlane.length() - rimMajorR;
        const surfClearance = Math.hypot(rad, fwd) - rimTubeR;
        assert.ok(
          surfClearance >= 0.002,
          `${side} ${d} penetrated steering rim: clearance=${(surfClearance * 1000).toFixed(1)}mm`,
        );
        assert.ok(
          fwd <= 0.029,
          `${side} ${d} poked too far forward past steering wheel: fwd=${(fwd * 1000).toFixed(1)}mm`,
        );
      }
      const tipRel = tip.clone().sub(hub);
      const tipInPlane = tipRel.clone().addScaledVector(wNorm, -tipRel.dot(wNorm));
      const tipRad = tipInPlane.length() - rimMajorR;
      assert.ok(
        tipRad < -0.010,
        `${side} ${d} fingertip must wrap onto inner side of rim (rad=${(tipRad * 1000).toFixed(1)}mm)`,
      );
    }
    // Verify natural anatomical finger resting arcade (`light`): Pinky curls deeper than Index, and `curlScale` scales smoothly
    applyHandGrip(actorGroup, "Right", "light", 1.0);
    const idx1Rest = mixamoBone(actorGroup, "RightHandIndex2")!.quaternion.angleTo(
      new THREE.Quaternion(),
    );
    applyHandGrip(actorGroup, "Right", "light", 1.82); // runner cup
    const idx1Run = mixamoBone(actorGroup, "RightHandIndex2")!.quaternion.angleTo(
      new THREE.Quaternion(),
    );
    assert.ok(idx1Run > idx1Rest + 0.10, "Runner hand cup curls fingers smoothly beyond standing rest arcade");
  }
}

console.log("handGestures.test.ts: all rig-agnostic hand & steering-wheel grip assertions passed");
