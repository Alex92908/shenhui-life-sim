import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as THREE from "three";
import {
  createCharacterController,
  createGlbActor,
  mixamoBone,
} from "../gameplay/character";
import { createCityLawSystem, type PoliceShotEvent } from "../gameplay/cityLaw";
import { createGbaUrbanLife } from "../gameplay/gbaUrbanLife";
import { createVehicleDamageSystem } from "../gameplay/vehicleDamage";
import { createEmptySliceCity } from "../cityData";
import { addBuildingColliders, createPhysicsWorld } from "../physics";

async function loadCharacterRig(relPath: string): Promise<THREE.Group> {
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
    if (n.name) obj.name = THREE.PropertyBinding.sanitizeNodeName(n.name);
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
  const lToe = mixamoBone(root, "LeftToeBase")!;
  const head = mixamoBone(root, "Head")!;
  const minY = lToe.getWorldPosition(new THREE.Vector3()).y - 0.03;
  const maxY = head.getWorldPosition(new THREE.Vector3()).y + 0.16;
  const proxyGeo = new THREE.BoxGeometry(0.4, maxY - minY, 0.3);
  proxyGeo.translate(0, (minY + maxY) * 0.5, 0);
  root.add(new THREE.Mesh(proxyGeo, new THREE.MeshBasicMaterial()));
  root.updateMatrixWorld(true);
  return root;
}

const emptyClip = (name: string) => new THREE.AnimationClip(name, 1, []);
const clips = {
  idle: emptyClip("idle"),
  walk: emptyClip("walk"),
  run: emptyClip("run"),
  jump: emptyClip("jump"),
  sit: emptyClip("sit"),
};

// 1. Aim-Locked Strafing & Moving-While-Shooting Locomotion Verification
{
  const source = await loadCharacterRig("../../../public/models/characters/hero-chinese-handsome.glb");
  const rawH = new THREE.Box3().setFromObject(source, true).getSize(new THREE.Vector3()).y;
  let lastState = "idle";
  const actor = createGlbActor(source, clips, 1.62 / Math.max(0.1, rawH), { playerShadow: false });
  const origSetState = actor.setState.bind(actor);
  actor.setState = (st) => {
    lastState = st;
    origSetState(st);
  };

  let bodyX = 0;
  let bodyZ = 0;
  let vx = 0;
  let vz = 0;
  const stick = { x: 1.0, y: -0.4 }; // Strafing right + backing up while ADS aiming!
  const camYaw = 0.45;
  const injectedWindow = typeof globalThis.window === "undefined";
  if (injectedWindow) {
    (globalThis as unknown as { window: EventTarget }).window = new EventTarget();
  }
  const ctrl = createCharacterController({
    body: {
      position: () => ({ x: bodyX, y: 0.9, z: bodyZ }),
      velocity: () => ({ x: vx, y: 0, z: vz }),
      move: (dx, dz, spd) => {
        vx = dx * spd;
        vz = dz * spd;
        bodyX += vx * (1 / 60);
        bodyZ += vz * (1 / 60);
      },
      jump: () => {},
      grounded: () => true,
    },
    actor,
    getCameraYaw: () => camYaw,
    isAimLocked: () => true,
    stick,
  });

  for (let i = 0; i < 30; i++) {
    actor.triggerWeaponAction?.("fire");
    ctrl.update(1 / 60);
  }
  assert.equal(lastState, "walk", "Moving & shooting must preserve live 'walk' locomotion instead of freezing into 'idle'");
  const expectedFacing = camYaw + Math.PI;
  const angleDiff = Math.abs(Math.atan2(Math.sin(actor.group.rotation.y - expectedFacing), Math.cos(actor.group.rotation.y - expectedFacing)));
  assert.ok(angleDiff < 0.06, `ADS strafing must stay locked to camera crosshair facing (diff=${angleDiff.toFixed(4)} rad)`);
  ctrl.dispose();
  if (injectedWindow) {
    delete (globalThis as unknown as { window?: unknown }).window;
  }
}

// 2. Anatomical Hit-Zone Wound Patch, Multi-Joint Collapse & 3D CQC Grapple Pose
{
  const source = await loadCharacterRig("../../../public/models/characters/remy.glb");
  const rawH = new THREE.Box3().setFromObject(source, true).getSize(new THREE.Vector3()).y;
  const actor = createGlbActor(source, clips, 1.62 / Math.max(0.1, rawH), { playerShadow: false });

  actor.triggerHitFlinch?.("torso", 1);
  actor.update(1 / 60);
  let woundFound = false;
  actor.group.traverse((n) => {
    if (n.name === "actor-wound-stain") woundFound = true;
  });
  assert.ok(woundFound, "Torso gunshot must attach a 3D crimson wound stain to the struck anatomical bone");

  // Verify CQC suspect_pinned locks both wrists behind the lumbar back (local Z < 0)
  actor.setCqcGrapplePose?.("suspect_pinned", 0.5);
  for (let i = 0; i < 20; i++) actor.update(1 / 60);
  actor.group.updateMatrixWorld(true);
  const rHandPinned = actor.group.worldToLocal(mixamoBone(actor.group, "RightHand")!.getWorldPosition(new THREE.Vector3()));
  const lHandPinned = actor.group.worldToLocal(mixamoBone(actor.group, "LeftHand")!.getWorldPosition(new THREE.Vector3()));
  assert.ok(rHandPinned.z < -0.02 && lHandPinned.z < -0.02, `CQC pinned pose must lock wrists behind back (rZ=${rHandPinned.z.toFixed(3)}, lZ=${lHandPinned.z.toFixed(3)})`);
  actor.setCqcGrapplePose?.("none", 0);

  // Multiple hits can attach sibling meshes to the same bone.
  for (let i = 0; i < 3; i++) actor.triggerHitFlinch?.("torso", 1);
  // Verify multi-joint crumple collapse (hips drop near floor, knees bend, group.rotation.z stays 0 — NOT stiff board tipping!)
  actor.setCollapsed?.(true, 1);
  for (let i = 0; i < 45; i++) actor.update(1 / 60);
  actor.group.updateMatrixWorld(true);
  const hipsCollapsed = actor.group.worldToLocal(mixamoBone(actor.group, "Hips")!.getWorldPosition(new THREE.Vector3()));
  const lKneeRot = mixamoBone(actor.group, "LeftLeg")!.rotation.x;
  assert.equal(actor.group.rotation.z, 0, "Collapsed NPC must NOT tip actorGroup.rotation.z like a rigid cardboard cutout");
  assert.ok(hipsCollapsed.y < 0.35, `Collapsed pelvis must rest down on pavement (hips.y=${hipsCollapsed.y.toFixed(3)}m)`);
  assert.ok(Math.abs(lKneeRot) > 0.25, `Collapsed knee must flex organically instead of staying straight (knee=${lKneeRot.toFixed(3)} rad)`);
  actor.setCollapsed?.(false);
  assert.equal(actor.group.getObjectByName("actor-wound-stain"), undefined);
  actor.update(1 / 60);
}

// 3. Rapier Building Wall Raycast Normal, Wall Crater & Expanding Blood Pool
{
  const phys = await createPhysicsWorld();
  addBuildingColliders(phys, [
    {
      id: "wall-test-tower",
      osmId: 1,
      name: "测试大厦",
      kind: "commercial",
      height: 18,
      levels: 5,
      enterable: null,
      footprint: [
        [-4, 10],
        [4, 10],
        [4, 16],
        [-4, 16],
        [-4, 10],
      ],
    },
  ]);
  phys.step(1 / 60);
  const hit = phys.castBuildingRayWithNormal({ x: 0, y: 2.2, z: 0 }, { x: 0, y: 0, z: 1 }, 30);
  assert.ok(hit, "Expected weapon ray to hit Rapier building facade");
  assert.ok(Math.abs(hit.point.z - 10) < 0.05, `Expected hit on front wall z=10, got z=${hit.point.z.toFixed(3)}`);
  assert.ok(hit.normal.z < -0.9, `Expected outward wall normal facing shooter (-Z), got nz=${hit.normal.z.toFixed(3)}`);

  const scene = new THREE.Scene();
  const urban = createGbaUrbanLife(scene, createEmptySliceCity(), () => 0);
  for (let i = 0; i < 72; i++) {
    urban.spawnBuildingImpact?.(hit, i % 5 === 0 ? "explosive" : "bullet");
  }
  const fxGroup = scene.getObjectByName("gta6-gba-urban-life")!;
  let wallDecalMeshes = 0;
  fxGroup.traverse((n) => {
    if ((n as THREE.Mesh).isMesh && (n as THREE.Mesh).geometry instanceof THREE.PlaneGeometry) {
      wallDecalMeshes++;
    }
  });
  assert.ok(wallDecalMeshes >= 60 && wallDecalMeshes <= 66, `Wall damage decals must pool cleanly at <=64 slots (got ${wallDecalMeshes})`);

  // Verify expanding crimson blood pool on lethal hit
  urban.spawnBloodBurst({ x: 2, y: 1.1, z: 3 }, 1.5, { lethal: true, dirX: 0, dirZ: 1, headshot: true });
  let maxPoolScaleBefore = 0;
  fxGroup.traverse((n) => {
    if ((n as THREE.Mesh).isMesh && (n as THREE.Mesh).geometry instanceof THREE.CircleGeometry) {
      maxPoolScaleBefore = Math.max(maxPoolScaleBefore, n.scale.x);
    }
  });
  for (let i = 0; i < 180; i++) urban.update(1 / 60, { x: 0, z: 0 }, 14, true);
  let maxPoolScaleAfter = 0;
  fxGroup.traverse((n) => {
    if ((n as THREE.Mesh).isMesh && (n as THREE.Mesh).geometry instanceof THREE.CircleGeometry) {
      maxPoolScaleAfter = Math.max(maxPoolScaleAfter, n.scale.x);
    }
  });
  assert.ok(maxPoolScaleAfter > maxPoolScaleBefore * 3.2 && maxPoolScaleAfter > 0.75, `Lethal blood pool must expand realistically (${maxPoolScaleBefore.toFixed(2)}m -> ${maxPoolScaleAfter.toFixed(2)}m)`);
  urban.dispose();

  // 4. Vehicle Glass Shatter vs Metal Panel Bullet Holes & Explosion
  const vehScene = new THREE.Scene();
  const vehDmg = createVehicleDamageSystem(vehScene);
  const trafficCar = new THREE.Group();
  const bodyPanel = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 0.9, 4.4),
    new THREE.MeshStandardMaterial({ name: "CarPaint", color: 0x334155 }),
  );
  bodyPanel.position.set(0, 0.65, 8);
  const windshield = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.55, 0.12),
    new THREE.MeshStandardMaterial({ name: "WindshieldGlass", color: 0x93c5fd, transparent: true, opacity: 0.45 }),
  );
  windshield.name = "front-windshield-glass";
  windshield.position.set(0, 1.32, 6.2);
  trafficCar.add(bodyPanel, windshield);
  vehScene.add(trafficCar);
  trafficCar.updateMatrixWorld(true);

  const glassShot = vehDmg.hitScanVehicles(
    new THREE.Vector3(0, 1.32, 0),
    new THREE.Vector3(0, 0, 1),
    30,
    36,
    [trafficCar],
    false,
  );
  assert.ok(glassShot.hit && glassShot.material === "glass", `Expected windshield hit to classify as 'glass', got ${glassShot.material}`);

  let metalExploded = false;
  for (let s = 0; s < 5; s++) {
    const bodyShot = vehDmg.hitScanVehicles(
      new THREE.Vector3(0, 0.65, 0),
      new THREE.Vector3(0, 0, 1),
      30,
      48,
      [trafficCar],
      false,
    );
    assert.ok(bodyShot.hit && bodyShot.material === "metal");
    if (bodyShot.exploded) metalExploded = true;
  }
  assert.ok(metalExploded, "Sustained gunfire on street traffic vehicle must ignite hood smoke & detonate at 0 HP");
  assert.ok(trafficCar.getObjectByName("vehicle-bullet-hole"), "3D bullet-hole decals must be stamped onto traffic car");
  assert.ok(trafficCar.getObjectByName("vehicle-engine-fire-smoke"), "Smoking/exploded traffic car must mount 3D engine smoke/flame group");
  vehDmg.dispose();

  // 5. Police Tactical Cover, LOS Wall Occlusion, CQC Grapple Breakout & SZ->HK Border Jurisdiction
  let crossedFrom = "";
  let crossedTo = "";
  const shots: PoliceShotEvent[] = [];
  let grappleActiveSeen = false;
  let grappleBrokeFree = false;

  const law = createCityLawSystem(scene, () => 0, {
    jurisdiction: "mainland",
    physics: phys,
    onArrest: () => {},
    onFine: () => {},
    onFireExtinguished: () => {},
    onFireHeatDamage: () => {},
    onJurisdictionCrossed: (f, t) => {
      crossedFrom = f;
      crossedTo = t;
    },
    onGrappleState: (active, _prog, _pos, broke) => {
      if (active) {
        assert.ok(_pos && Math.hypot(_pos.x, _pos.z) <= 0.75, "Grappling requires arm’s reach after collision resolution");
        grappleActiveSeen = true;
      }
      if (broke) grappleBrokeFree = true;
    },
    onPoliceShoot: (_dmg, _from, _mil, ev) => {
      if (ev) shots.push(ev);
    },
  });

  // 5a. SZ -> HK Border Crossing clears Mainland patrol pursuit!
  law.reportOffense(2, "深圳南山街头鸣枪", { x: 0, z: 0 });
  assert.equal(law.snapshot().wantedStars, 2);
  assert.equal(law.snapshot().jurisdiction, "mainland");
  law.setJurisdiction?.("hk");
  assert.equal(law.snapshot().wantedStars, 0, "Crossing border from Shenzhen into Hong Kong must stop Mainland local patrol pursuit");
  assert.equal(crossedFrom, "mainland");
  assert.equal(crossedTo, "hk");

  // 5b. HK 3★ Tactical Police Squad Cover + Suppressive Ducking + LOS Concrete Wall Cover Blocking!
  law.reportOffense(3, "香港油麻地持械火拼", { x: 0, z: 0 });
  for (let i = 0; i < 240; i++) {
    law.update(1 / 30, { x: 0, y: 0, z: 0 }, 0, false, false, false);
  }
  assert.ok(
    law.snapshot().tacticalOfficerCount >= 2,
    `3★ standoff must deploy >=2 armed tactical cover officers behind angled cruisers (got ${law.snapshot().tacticalOfficerCount})`,
  );
  assert.ok((law.combatTargets?.().length ?? 0) >= 2, "Armed tactical officers must appear as live 3D combatTargets");

  // Move player behind the Rapier building wall (wall is x in [-4..4], z in [10..16]; officers are near z < 8, player hides at z = 19)
  shots.length = 0;
  for (let i = 0; i < 160; i++) {
    law.update(1 / 30, { x: 0, y: 0, z: 19 }, 0, false, false, false);
  }
  if (shots.length > 0) {
    assert.ok(
      shots.some((s) => s.blockedByCover === "concrete" && s.damage === 0),
      `Rapier building wall between officer and player must physically block police bullets (shots=${JSON.stringify(shots.slice(0, 2))})`,
    );
  }

  // 5c. 1★ Close-Quarters CQC Grapple Takedown & Martial Breakout Counter-Throw!
  law.clearWanted();
  law.reportOffense(1, "街头推搡巡警", { x: 0, z: 0 });
  for (let i = 0; i < 360; i++) {
    law.update(1 / 30, { x: 0, y: 0, z: 0 }, 0, false, false, false);
    if (law.snapshot().grappleActive) break;
  }
  assert.ok(grappleActiveSeen && law.snapshot().grappleActive, "1★ arresting officer within arm’s reach must enter 3D CQC wrist-lock grapple");
  assert.equal(law.snapshot().cuffsLocked, false, "Player must NOT be forcibly handcuffed/disarmed during the CQC grapple breakout window");
  law.attemptGrappleBreakout?.();
  law.attemptGrappleBreakout?.();
  law.attemptGrappleBreakout?.();
  assert.ok(grappleBrokeFree, "Pressing breakout 3 times must counter-throw the officer and break free from CQC grapple");
  assert.equal(law.snapshot().cuffsLocked, false, "Handcuffs must remain unlocked after successful CQC breakout");

  law.dispose();
  phys.dispose();
}

console.log("ALL COMBAT & SYSTEMIC REALISM TESTS PASSED!");
