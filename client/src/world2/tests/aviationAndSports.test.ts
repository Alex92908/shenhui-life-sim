import assert from "node:assert/strict";
import * as THREE from "three";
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
