import assert from "node:assert/strict";
import * as THREE from "three";
import { GBA_LIFE_PATHS } from "../gameplay/gbaUrbanLife";
import {
  ALL_DEEP_CAREER_IDS,
  createGbaCareerGameplaySystem,
  GRASSROOTS_CAREER_CATALOG,
  isDeepCareerId,
  STREET_STALL_CATALOG,
  type DeepCareerId,
} from "../gameplay/gbaCareerGameplay";

// 1. Catalog parity & zero duplicate IDs across GBA_LIFE_PATHS, stalls, and grassroots careers
const pathIds = GBA_LIFE_PATHS.map((p) => p.id);
assert.equal(new Set(pathIds).size, pathIds.length, "GBA_LIFE_PATHS must have zero duplicate IDs");
for (const path of GBA_LIFE_PATHS) {
  assert.equal(isDeepCareerId(path.id), true, `GBA_LIFE_PATHS career "${path.id}" must have 3D deep career gameplay`);
}
for (const stall of STREET_STALL_CATALOG) {
  assert.equal(isDeepCareerId(stall.id), true, `Street stall "${stall.id}" must be registered`);
}
for (const gr of GRASSROOTS_CAREER_CATALOG) {
  assert.equal(isDeepCareerId(gr.id), true, `Grassroots career "${gr.id}" must be registered`);
}
assert.equal(ALL_DEEP_CAREER_IDS.length, 58, `Expected 58 total 3D careers, got ${ALL_DEEP_CAREER_IDS.length}`);

// 2. End-to-end 3D gameplay test for EVERY SINGLE ONE of the 55 careers
const scene = new THREE.Scene();
const sys = createGbaCareerGameplaySystem(scene, () => 0);
const careerRoot = scene.getObjectByName("world2-deep-career-3d");
assert.ok(careerRoot, "Career 3D root group must be attached to scene");

let completedCount = 0;
let spatialCount = 0;
let rhythmCount = 0;

for (const careerId of ALL_DEEP_CAREER_IDS) {
  const playerPos = { x: 120, z: -240 };
  const startRes = sys.start(careerId, playerPos, 0.35);
  assert.equal(startRes.ok, true, `Career "${careerId}" failed to start: ${startRes.toast}`);
  assert.equal(sys.active, true, `Career "${careerId}" should be active after start`);
  assert.ok(careerRoot.children.length > 0, `Career "${careerId}" must spawn a 3D station/prop/beacon in scene`);

  // Verify every mesh in the spawned 3D station has finite world coordinates
  careerRoot.updateMatrixWorld(true);
  let meshCount = 0;
  careerRoot.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      meshCount++;
      assert.ok(
        Number.isFinite(node.position.x) && Number.isFinite(node.position.y) && Number.isFinite(node.position.z),
        `Career "${careerId}" spawned mesh with non-finite position`,
      );
    }
  });
  assert.ok(meshCount > 0, `Career "${careerId}" must contain at least one 3D Mesh`);

  const initialSnap = sys.snapshot();
  assert.equal(initialSnap.active, true);
  assert.equal(initialSnap.careerId, careerId);
  assert.ok(initialSnap.title.length > 0, `Career "${careerId}" missing title`);
  assert.ok(initialSnap.stageLabel.length > 0, `Career "${careerId}" missing stageLabel`);
  assert.ok(initialSnap.hint.length > 0, `Career "${careerId}" missing hint`);
  assert.ok(initialSnap.totalSteps >= 1, `Career "${careerId}" should have >= 1 stage`);
  assert.ok(initialSnap.sweetMin < initialSnap.sweetMax, `Career "${careerId}" invalid sweet spot`);

  const isSpatial = initialSnap.distanceM !== undefined;
  if (isSpatial) {
    spatialCount++;
    assert.ok((initialSnap.distanceM ?? 0) >= 70 && (initialSnap.distanceM ?? 0) <= 130, `Spatial career "${careerId}" beacon distance out of range: ${initialSnap.distanceM}`);
  } else {
    rhythmCount++;
    assert.ok(initialSnap.totalSteps >= 2, `Rhythm career "${careerId}" should have >= 2 stages`);
  }

  let finished = false;
  let finalReward = 0;
  let finalXp = 0;
  let finalRating: string | undefined;

  if (isSpatial) {
    const wp = sys.getActiveWaypoint();
    assert.ok(wp, `Spatial career "${careerId}" must expose active waypoint`);
    // Arrival within <= 4.5m triggers automatic completion in update()
    const arrive = sys.update(0.2, { x: wp.x, z: wp.z });
    assert.ok(arrive && arrive.finished, `Spatial career "${careerId}" did not finish on arrival`);
    finished = true;
    finalReward = arrive.rewardYuan ?? 0;
    finalXp = arrive.xpGain ?? 0;
    finalRating = arrive.rating;
  } else {
    for (let guard = 0; guard < 12; guard++) {
      // Timing/rhythm career: advance until needle enters sweet spot
      for (let tick = 0; tick < 200; tick++) {
        sys.update(0.02, playerPos);
        const s = sys.snapshot();
        if (s.needle >= s.sweetMin && s.needle <= s.sweetMax) break;
      }
      const act = sys.triggerAction();
      assert.equal(act.handled, true, `Career "${careerId}" step ${guard} triggerAction should be handled`);
      if (act.finished) {
        finished = true;
        finalReward = act.rewardYuan ?? 0;
        finalXp = act.xpGain ?? 0;
        finalRating = act.rating;
        break;
      }
    }
  }

  assert.equal(finished, true, `Career "${careerId}" did not finish within expected stages`);
  assert.ok(finalReward > 0, `Career "${careerId}" must grant positive rewardYuan, got ${finalReward}`);
  assert.ok(finalXp > 0, `Career "${careerId}" must grant positive xpGain, got ${finalXp}`);
  assert.ok(finalRating === "S" || finalRating === "A" || finalRating === "B", `Career "${careerId}" invalid rating: ${finalRating}`);
  assert.equal(sys.active, false, `Career "${careerId}" should deactivate after completion`);
  assert.equal(careerRoot.children.length, 0, `Career "${careerId}" leaked 3D meshes after completion`);
  completedCount++;
}

assert.equal(completedCount, 58);

// 3. Street Stall Chengguan Patrol + Pack-Up & Evade (躲城管) for all 4 stalls
for (const stall of STREET_STALL_CATALOG) {
  const pos = { x: 0, z: 0 };
  const sRes = sys.start(stall.id, pos, 0);
  assert.equal(sRes.ok, true);
  // Complete 1 step so stall buffers earnings
  sys.update(0.05, pos);
  const step1 = sys.triggerAction();
  assert.equal(step1.handled, true);

  // Advance clock until Chengguan patrol spawns (spawns around 6.5–12.5s)
  let alerted = false;
  for (let i = 0; i < 60; i++) {
    sys.update(0.3, pos);
    const snap = sys.snapshot();
    if (snap.chengguanAlert) {
      alerted = true;
      assert.ok(snap.chengguanDistM < 40, `Chengguan distance should be < 40m, got ${snap.chengguanDistM}`);
      break;
    }
  }
  assert.equal(alerted, true, `Stall "${stall.id}" should trigger Chengguan patrol alert`);
  const evade = sys.packUpAndEvade();
  assert.equal(evade.handled, true);
  assert.equal(evade.finished, true);
  assert.ok((evade.rewardYuan ?? 0) > 0, `Stall "${stall.id}" packUpAndEvade should preserve buffered earnings`);
  assert.equal(sys.active, false);
  assert.equal(careerRoot.children.length, 0, `Stall "${stall.id}" leaked Chengguan/stall meshes after evade`);
}

// 4. Indoors support & rejection
const indoorLive = sys.start("livestream_star", { x: 0, z: 0 }, 0, { indoors: true });
assert.equal(indoorLive.ok, true, "livestream_star must work indoors");
assert.equal(sys.snapshot().allowIndoors, true);
sys.cancel();
assert.equal(sys.active, false);

const indoorStall = sys.start("stall_bbq", { x: 0, z: 0 }, 0, { indoors: true });
assert.equal(indoorStall.ok, false, "Outdoor roadside BBQ stall must reject indoors");

// 5. 4-Tier Empire Upgrade Progression
const testCareer: DeepCareerId = "cantonese_chef";
const u2 = sys.upgradeTier(testCareer, 10000);
assert.equal(u2.ok, true);
assert.equal(u2.newTier.tier, 2);
assert.equal(u2.cost, 600);
const u3 = sys.upgradeTier(testCareer, 10000);
assert.equal(u3.ok, true);
assert.equal(u3.newTier.tier, 3);
assert.equal(u3.cost, 1800);
const u4 = sys.upgradeTier(testCareer, 10000);
assert.equal(u4.ok, true);
assert.equal(u4.newTier.tier, 4);
assert.equal(u4.cost, 4800);
const uMax = sys.upgradeTier(testCareer, 10000);
assert.equal(uMax.ok, false, "Tier 4 career should not upgrade further");

// 6. Clean dispose
sys.dispose();
assert.equal(scene.getObjectByName("world2-deep-career-3d"), undefined, "Dispose must detach career root from scene");

console.log(`PASS careerGameplay: all ${completedCount} 3D careers verified (${rhythmCount} rhythm/station + ${spatialCount} spatial/beacon), 4/4 Chengguan evades, indoor rules & 4-tier empire upgrades`);
