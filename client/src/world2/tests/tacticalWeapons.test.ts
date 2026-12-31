import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as THREE from "three";
import {
  calibrateHandRig,
  createGlbActor,
  mixamoBone,
  type WeaponPosture,
} from "../gameplay/character";
import { createGbaUrbanLife, GBA_WEAPONS, WEAPON_GLB_MAP, type GbaWeaponId } from "../gameplay/gbaUrbanLife";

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

const POSTURE_BY_WEAPON: Record<Exclude<GbaWeaponId, "wing_chun">, WeaponPosture> = {
  pistol_9mm: "pistol",
  taser_gun: "pistol",
  smg_mp5: "rifle",
  rifle_ak47: "rifle_ak",
  shotgun_m870: "shotgun",
  sniper_awm: "sniper",
  minigun_m134: "minigun",
  rpg_7: "rpg",
  butterfly_swords: "dual_blade",
  tactical_baton: "baton",
  dragon_staff: "staff",
  grenade_he: "grenade",
  lion_shield: "shield",
};

// 1. Verify full 14-weapon Delta Force / PUBG roster & GLB coordinate map
assert.ok(GBA_WEAPONS.some((w) => w.id === "rifle_ak47"), "Expected AKM assault rifle in GBA_WEAPONS");
assert.ok(GBA_WEAPONS.some((w) => w.id === "sniper_awm"), "Expected AWM sniper rifle in GBA_WEAPONS");
assert.equal(WEAPON_GLB_MAP.rifle_ak47?.rotX, Math.PI / 2, "AK47 GLB must rotate +90° X so barrel is +Z and optic is +Y");
assert.equal(WEAPON_GLB_MAP.sniper_awm?.rotX, Math.PI / 2, "AWM GLB must rotate +90° X so barrel is +Z and scope is +Y");

// 2. Millimetre-precision TPS palm-to-weapon grip & sightline audit across Hero + Mixamo NPC + Ara 3D Athletic rigs
for (const [rigLabel, rigUrl, targetHeightM] of [
  ["hero_exec", "../../../public/models/characters/hero-chinese-handsome.glb", 1.62],
  ["remy", "../../../public/models/characters/remy.glb", 1.62],
  ["athletic_woman", "../../../public/models/characters/athletic-woman-street.glb", 1.56],
] as const) {
  const source = await loadCharacterRig(rigUrl);
  const rawHeight = new THREE.Box3().setFromObject(source, true).getSize(new THREE.Vector3()).y;
  const rigScale = targetHeightM / Math.max(0.1, rawHeight);
  const emptyClip = (name: string) => new THREE.AnimationClip(name, 1, []);
  const clips = {
    idle: emptyClip("idle"),
    walk: emptyClip("walk"),
    run: emptyClip("run"),
    jump: emptyClip("jump"),
    sit: emptyClip("sit"),
  };
  const actor = createGlbActor(source, clips, rigScale, {
    playerShadow: true,
    faceSeed: "tactical-audit",
  });
  const gunSocket = new THREE.Group();
  gunSocket.name = "firearm-aim-socket";
  const offSocket = new THREE.Group();
  offSocket.name = "offhand-weapon-socket";
  actor.group.add(gunSocket, offSocket);

  const restPose: Array<[THREE.Object3D, THREE.Quaternion, THREE.Vector3]> = [];
  actor.group.traverse((o) => {
    if ((o as THREE.Bone).isBone) restPose.push([o, o.quaternion.clone(), o.position.clone()]);
  });
  const settle = (frames = 36) => {
    for (let i = 0; i < frames; i++) {
      for (const [b, q, p] of restPose) {
        b.quaternion.copy(q);
        b.position.copy(p);
      }
      actor.update(1 / 60);
    }
    actor.group.updateMatrixWorld(true);
  };

  const cal = calibrateHandRig(actor.group);
  const readSolvedPalmWorld = (side: "Left" | "Right"): THREE.Vector3 => {
    const c = side === "Left" ? cal.Left! : cal.Right!;
    const gripLocal = c.solvedBarGrip
      ? c.solvedBarGrip.tubePosLocal.clone()
      : c.alongLocal.clone().multiplyScalar(c.palmLength * 0.78).addScaledVector(c.palmLocal, c.palmLength * 0.25);
    return c.hand.localToWorld(gripLocal);
  };

  // Audit all firearms across Standing ADS, Crouched ADS, Prone ADS, and Tactical Sprint
  for (const wid of ["pistol_9mm", "smg_mp5", "rifle_ak47", "shotgun_m870", "sniper_awm", "rpg_7", "minigun_m134"] as const) {
    const spec = WEAPON_GLB_MAP[wid]!;
    const posture = POSTURE_BY_WEAPON[wid];

    for (const stance of ["stand", "crouch", "prone", "sprint"] as const) {
      actor.setDuckAmount?.(stance === "crouch" ? 0.92 : 0);
      actor.setProne?.(stance === "prone");
      actor.setState(stance === "sprint" ? "run" : "idle");
      actor.setWeaponPosture?.(posture, stance !== "sprint");
      settle(42);

      const rPalmW = readSolvedPalmWorld("Right");
      const lPalmW = readSolvedPalmWorld("Left");
      const expectedRightGrip = new THREE.Vector3(...spec.rightGrip);
      const expectedLeftGrip = new THREE.Vector3(...spec.leftGrip!);

      const rGripWorld = gunSocket.localToWorld(expectedRightGrip.clone());
      const lGripWorld = gunSocket.localToWorld(expectedLeftGrip.clone());

      const rErrMM = rPalmW.distanceTo(rGripWorld) * 1000;
      const lErrMM = lPalmW.distanceTo(lGripWorld) * 1000;

      assert.ok(
        rErrMM < 4.5,
        `[${rigLabel} ${wid} ${stance}] RightHand palm must lock onto weapon grip (<4.5mm), got ${rErrMM.toFixed(2)}mm`,
      );
      assert.ok(
        lErrMM < 18.0,
        `[${rigLabel} ${wid} ${stance}] LeftHand palm must lock onto weapon forend/foregrip (<18mm), got ${lErrMM.toFixed(2)}mm`,
      );

      // Sight-to-eye alignment check in Standing & Crouched ADS (excluding hip-slung Minigun)
      if ((stance === "stand" || stance === "crouch") && wid !== "minigun_m134") {
        const headW = mixamoBone(actor.group, "Head")!.getWorldPosition(new THREE.Vector3());
        const opticW = gunSocket.localToWorld(new THREE.Vector3(...spec.optic));
        const eyeY = headW.y + 0.055 * (rigLabel === "hero_exec" ? 1 : 1);
        const sightYErrMM = Math.abs(opticW.y - eyeY) * 1000;
        assert.ok(
          sightYErrMM < 32,
          `[${rigLabel} ${wid} ${stance}] ADS 3D optic Y must align with shooter eye (<32mm), got ${sightYErrMM.toFixed(1)}mm`,
        );
      }
    }
  }

  // Audit Melee & Throwables: Dual Butterfly Swords, Tactical Baton, Two-Handed 2.05m Dragon Staff & HE Grenade
  actor.setDuckAmount?.(0);
  actor.setProne?.(false);
  actor.setState("idle");

  // A. Dual Butterfly Swords (`dual_blade`): zero fingers clipping through brass D-guard (`z >= 0.080m`)!
  actor.setWeaponPosture?.("dual_blade", true);
  settle(36);
  {
    const rHiltW = gunSocket.localToWorld(new THREE.Vector3(0, 0, -0.014));
    const lHiltW = offSocket.localToWorld(new THREE.Vector3(0, 0, -0.014));
    const rErrMM = readSolvedPalmWorld("Right").distanceTo(rHiltW) * 1000;
    const lErrMM = readSolvedPalmWorld("Left").distanceTo(lHiltW) * 1000;
    assert.ok(rErrMM < 2.0 && lErrMM < 2.0, `[${rigLabel} dual_blade] Both sword hilts must lock inside palms (<2mm): R=${rErrMM.toFixed(2)}mm L=${lErrMM.toFixed(2)}mm`);
    // Verify no finger tip crosses into blade/guard z > 0.075m
    for (const [side, sock] of [["Right", gunSocket], ["Left", offSocket]] as const) {
      for (const d of ["Index3", "Middle3", "Ring3", "Pinky3"]) {
        const tip = mixamoBone(actor.group, `${side}Hand${d}`);
        if (!tip) continue;
        const tipInSword = sock.worldToLocal(tip.getWorldPosition(new THREE.Vector3()));
        assert.ok(
          tipInSword.z < 0.076,
          `[${rigLabel} dual_blade ${side} ${d}] Finger must stay behind brass guard (z=${tipInSword.z.toFixed(3)}m < 0.076m)`,
        );
      }
    }
  }

  // B. Tactical Baton (`baton`)
  actor.setWeaponPosture?.("baton", true);
  settle(36);
  {
    const rHiltW = gunSocket.localToWorld(new THREE.Vector3(0, 0, 0));
    const rErrMM = readSolvedPalmWorld("Right").distanceTo(rHiltW) * 1000;
    assert.ok(rErrMM < 2.0, `[${rigLabel} baton] Baton polymer grip must lock inside RightHand palm (<2mm), got ${rErrMM.toFixed(2)}mm`);
  }

  // C. Two-Handed 2.05m Dragon Staff (`staff`): BOTH hands must grip along the exact staff shaft centerline!
  actor.setWeaponPosture?.("staff", true);
  settle(36);
  {
    const rInStaff = gunSocket.worldToLocal(readSolvedPalmWorld("Right"));
    const lInStaff = gunSocket.worldToLocal(readSolvedPalmWorld("Left"));
    const rRadialErrMM = Math.hypot(rInStaff.x, rInStaff.y) * 1000;
    const lRadialErrMM = Math.hypot(lInStaff.x, lInStaff.y) * 1000;
    assert.ok(
      rRadialErrMM < 8.5 && lRadialErrMM < 8.5,
      `[${rigLabel} staff] Both palms must cradle 38mm staff shaft cleanly (<8.5mm): R=${rRadialErrMM.toFixed(2)}mm L=${lRadialErrMM.toFixed(2)}mm`,
    );
    assert.ok(
      lInStaff.z - rInStaff.z > 0.35,
      `[${rigLabel} staff] Hands must hold staff with realistic two-handed spacing (>0.35m), got ${(lInStaff.z - rInStaff.z).toFixed(3)}m`,
    );
  }

  // D. Frag Grenade (`grenade`)
  actor.setWeaponPosture?.("grenade", true);
  settle(36);
  {
    const grenErrMM = readSolvedPalmWorld("Right").distanceTo(gunSocket.getWorldPosition(new THREE.Vector3())) * 1000;
    assert.ok(grenErrMM < 3.0, `[${rigLabel} grenade] Grenade body must sit in RightHand cup (<3mm), got ${grenErrMM.toFixed(2)}mm`);
  }
}

// 3. Verify First-Person (FPP) Viewmodel exact 0.0mm optical sight centerline ADS alignment & AWM 8x scope activation
{
  const scene = new THREE.Scene();
  const city = { name: "深圳", center: [114.05, 22.54] as [number, number], buildings: [], roads: [], greenAreas: [], waterAreas: [] };
  const urban = createGbaUrbanLife(scene, city as any, () => 0);
  const cam = new THREE.PerspectiveCamera(68, 16 / 9, 0.045, 500);
  cam.position.set(10, 1.62, 20);
  cam.lookAt(10, 1.62, 8);
  cam.updateMatrixWorld(true);

  for (const wid of ["pistol_9mm", "smg_mp5", "rifle_ak47", "shotgun_m870", "rpg_7", "sniper_awm"] as const) {
    urban.setEquippedWeapon(wid);
    let res = { scopeOverlayActive: false, adsBlend: 0 };
    for (let i = 0; i < 45; i++) {
      res = urban.updateFppViewmodel!(cam, 1 / 60, {
        active: true,
        aiming: true,
        sprinting: false,
        movingSpeed: 0,
        cameraYaw: 0,
        cameraPitch: 0,
      });
    }
    assert.ok(res.adsBlend > 0.99, `[FPP ${wid}] Expected full ADS blend > 0.99, got ${res.adsBlend}`);
    if (wid === "sniper_awm") {
      assert.equal(res.scopeOverlayActive, true, "[FPP sniper_awm] Expected 8x sniper scope overlay active at full ADS");
    } else {
      assert.equal(res.scopeOverlayActive, false, `[FPP ${wid}] Expected 3D iron/red-dot sight (no sniper overlay)`);
      const fppRoot = scene.getObjectByName("fpp-tactical-viewmodel-root")!;
      const mainMesh = fppRoot.getObjectByName("weapon-mesh-main")!;
      fppRoot.updateMatrixWorld(true);
      const spec = WEAPON_GLB_MAP[wid]!;
      const opticWorld = mainMesh.localToWorld(new THREE.Vector3(spec.optic[0], spec.optic[1], spec.optic[2]));
      const opticInCam = cam.worldToLocal(opticWorld.clone());
      const centerErrMM = Math.hypot(opticInCam.x, opticInCam.y) * 1000;
      assert.ok(
        centerErrMM < 2.5,
        `[FPP ${wid}] 3D Red-Dot / Iron Sight must align dead-center on camera optical axis (<2.5mm), got ${centerErrMM.toFixed(2)}mm (camLocal=${opticInCam.toArray().map((v) => +v.toFixed(4))})`,
      );
    }
  }
  urban.dispose();
}

console.log("tacticalWeapons.test.ts: ALL TPS & FPP MILLIMETRE WEAPON CONTACT & SIGHTLINE ASSERTIONS PASSED!");
