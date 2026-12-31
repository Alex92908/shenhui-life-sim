/**
 * GTA 6 Vehicle Damage System:
 *   1. Raycast-accurate 3D metallic bullet-hole decals stamped directly onto vehicle panels
 *   2. Ricochet spark bursts on every bullet impact
 *   3. Progressive vehicle HP (100 -> <45 HP hood smoke/fire -> 0 HP dramatic fireball explosion + charred wreck!)
 */
import * as THREE from "three";
import { ensureObjectBvh } from "./bvhAccelerator";

export interface VehicleHitResult {
  hit: boolean;
  hp: number;
  smoking: boolean;
  exploded: boolean;
  material?: "metal" | "glass" | "tire";
  hitRoot?: THREE.Object3D;
  hitPoint?: THREE.Vector3;
  carCenter?: THREE.Vector3;
}

interface TrackedVehicleState {
  hp: number;
  exploded: boolean;
  joltTimer: number;
  joltRoll: number;
  decals: THREE.Mesh[];
  smokeGroup: THREE.Group | null;
}

let sharedBulletHoleMat: THREE.MeshBasicMaterial | null = null;
let sharedGlassShatterMat: THREE.MeshBasicMaterial | null = null;
const sharedBulletHoleGeo = new THREE.PlaneGeometry(0.11, 0.11);
const sharedGlassHoleGeo = new THREE.PlaneGeometry(0.28, 0.28);

function getGlassShatterMat(): THREE.MeshBasicMaterial {
  if (sharedGlassShatterMat) return sharedGlassShatterMat;
  let tex: THREE.CanvasTexture | null = null;
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = 96;
    c.height = 96;
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.strokeStyle = "rgba(225, 245, 255, 0.92)";
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + (i % 2) * 0.15;
        const r = 24 + (i % 3) * 10;
        ctx.beginPath();
        ctx.moveTo(48, 48);
        ctx.lineTo(48 + Math.cos(a) * r, 48 + Math.sin(a) * r);
        ctx.stroke();
      }
      for (const rad of [11, 21, 32]) {
        ctx.strokeStyle = "rgba(205, 236, 255, 0.68)";
        ctx.beginPath();
        ctx.arc(48, 48, rad, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(6, 10, 16, 0.96)";
      ctx.beginPath();
      ctx.arc(48, 48, 7.5, 0, Math.PI * 2);
      ctx.fill();
      tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
    }
  }
  sharedGlassShatterMat = new THREE.MeshBasicMaterial({
    ...(tex ? { map: tex } : { color: 0xdbeafe }),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    side: THREE.DoubleSide,
  });
  return sharedGlassShatterMat;
}

function getBulletHoleMat(): THREE.MeshBasicMaterial {
  if (sharedBulletHoleMat) return sharedBulletHoleMat;
  let tex: THREE.CanvasTexture | null = null;
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext("2d");
    if (ctx) {
      // Soft scorch halo
      const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
      g.addColorStop(0, "rgba(10, 10, 12, 1.0)");
      g.addColorStop(0.28, "rgba(18, 18, 22, 0.96)");
      g.addColorStop(0.42, "rgba(210, 220, 232, 0.92)"); // ragged metallic entry rim
      g.addColorStop(0.56, "rgba(42, 34, 28, 0.58)");    // gunpowder scorch ring
      g.addColorStop(1, "rgba(20, 20, 24, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
      // Tiny radial cracks around bullet impact
      ctx.strokeStyle = "rgba(225, 235, 245, 0.72)";
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        ctx.beginPath();
        ctx.moveTo(32 + Math.cos(a) * 8, 32 + Math.sin(a) * 8);
        ctx.lineTo(32 + Math.cos(a) * 19, 32 + Math.sin(a) * 19);
        ctx.stroke();
      }
      tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
    }
  }
  sharedBulletHoleMat = new THREE.MeshBasicMaterial({
    ...(tex ? { map: tex } : { color: 0x111111 }),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    side: THREE.DoubleSide,
  });
  return sharedBulletHoleMat;
}

export interface VehicleDamageSystem {
  /** Cast a weapon ray against candidate vehicle roots; stamps bullet holes & handles smoke/explosion. */
  hitScanVehicles(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDist: number,
    damage: number,
    vehicleRoots: THREE.Object3D[],
    isExplosive?: boolean,
  ): VehicleHitResult;
  /** Reset damage state for a newly spawned / repaired vehicle root. */
  resetVehicle(root: THREE.Object3D): void;
  /** Animate active sparks, hood smoke/flames, and explosion fireballs. */
  update(dt: number): void;
  dispose(): void;
}

export function createVehicleDamageSystem(scene: THREE.Scene): VehicleDamageSystem {
  const fxRoot = new THREE.Group();
  fxRoot.name = "world2-vehicle-damage-fx";
  scene.add(fxRoot);

  const states = new WeakMap<THREE.Object3D, TrackedVehicleState>();
  const activeSmokers = new Set<THREE.Object3D>();
  const activeJolts = new Set<THREE.Object3D>();
  const raycaster = new THREE.Raycaster();
  (raycaster as THREE.Raycaster & { firstHitOnly?: boolean }).firstHitOnly = true;
  const activeFx: Array<{
    mesh: THREE.Object3D;
    age: number;
    dur: number;
    kind: "spark" | "glass_shard" | "fireball" | "ring";
    vx?: number;
    vy?: number;
    vz?: number;
  }> = [];

  const sparkGeo = new THREE.BoxGeometry(0.035, 0.035, 0.14);
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffc857, toneMapped: false });
  const glassShardGeo = new THREE.BoxGeometry(0.045, 0.045, 0.012);
  const glassShardMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.88, toneMapped: false });
  const fireballGeo = new THREE.SphereGeometry(1, 16, 12);
  const ringGeo = new THREE.RingGeometry(0.6, 1.15, 24);
  ringGeo.rotateX(-Math.PI / 2);

  const getState = (root: THREE.Object3D): TrackedVehicleState => {
    let st = states.get(root);
    if (!st) {
      st = { hp: 100, exploded: false, joltTimer: 0, joltRoll: 0, decals: [], smokeGroup: null };
      states.set(root, st);
    }
    return st;
  };

  const spawnGlassShards = (pos: THREE.Vector3, normal: THREE.Vector3) => {
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(glassShardGeo, glassShardMat);
      m.position.copy(pos);
      m.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      const vx = normal.x * 2.8 + (Math.random() - 0.5) * 3.8;
      const vy = Math.abs(normal.y) * 1.8 + 1.4 + Math.random() * 2.6;
      const vz = normal.z * 2.8 + (Math.random() - 0.5) * 3.8;
      fxRoot.add(m);
      activeFx.push({ mesh: m, age: 0, dur: 0.52 + Math.random() * 0.22, kind: "glass_shard", vx, vy, vz });
    }
  };

  const spawnSparks = (pos: THREE.Vector3, normal: THREE.Vector3) => {
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(sparkGeo, sparkMat);
      m.position.copy(pos);
      const vx = normal.x * 3.5 + (Math.random() - 0.5) * 4.5;
      const vy = Math.abs(normal.y) * 2.5 + 1.5 + Math.random() * 3.2;
      const vz = normal.z * 3.5 + (Math.random() - 0.5) * 4.5;
      m.lookAt(pos.x + vx, pos.y + vy, pos.z + vz);
      fxRoot.add(m);
      activeFx.push({ mesh: m, age: 0, dur: 0.24 + Math.random() * 0.14, kind: "spark", vx, vy, vz });
    }
  };

  const makeSoftPuffTex = (inner: string, mid: string, outer: string) => {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    const g = ctx.createRadialGradient(32, 32, 3, 32, 32, 30);
    g.addColorStop(0, inner);
    g.addColorStop(0.52, mid);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const smokePuffTex = makeSoftPuffTex("rgba(28,32,38,0.72)", "rgba(42,46,54,0.34)", "rgba(42,46,54,0)");
  const flamePuffTex = makeSoftPuffTex("rgba(255,220,110,0.92)", "rgba(255,105,24,0.58)", "rgba(255,80,10,0)");

  const ensureHoodSmoke = (root: THREE.Object3D, st: TrackedVehicleState) => {
    if (st.smokeGroup) return;
    const g = new THREE.Group();
    g.name = "vehicle-engine-fire-smoke";
    g.position.set(0, 1.05, 1.35);
    const smokeMat = new THREE.SpriteMaterial({
      ...(smokePuffTex ? { map: smokePuffTex } : { color: 0x2a2d32 }),
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const flameMat = new THREE.SpriteMaterial({
      ...(flamePuffTex ? { map: flamePuffTex } : { color: 0xff6b1a }),
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    for (let i = 0; i < 5; i++) {
      const puff = new THREE.Sprite(i < 2 ? flameMat : smokeMat);
      puff.position.set((Math.random() - 0.5) * 0.28, i * 0.28, (Math.random() - 0.5) * 0.28);
      puff.scale.setScalar(i < 2 ? 0.55 : 0.75 + i * 0.14);
      puff.userData.phase = i * 1.1;
      g.add(puff);
    }
    root.add(g);
    st.smokeGroup = g;
    activeSmokers.add(root);
  };

  const triggerExplosion = (root: THREE.Object3D, st: TrackedVehicleState, center: THREE.Vector3) => {
    st.exploded = true;
    ensureHoodSmoke(root, st);
    // Char vehicle body panels dark metallic soot
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.name === "vehicle-bullet-hole" || obj.parent?.name === "vehicle-engine-fire-smoke") return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (std && "color" in std && !std.transparent) {
          std.color.multiplyScalar(0.28);
          std.roughness = 0.88;
        }
      }
    });
    // Expanding bright fireball sphere + ground shockwave ring
    const fbMat = new THREE.MeshBasicMaterial({ color: 0xff7b1a, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false });
    const fb = new THREE.Mesh(fireballGeo, fbMat);
    fb.position.copy(center).add(new THREE.Vector3(0, 0.9, 0));
    fb.scale.setScalar(0.6);
    fxRoot.add(fb);
    activeFx.push({ mesh: fb, age: 0, dur: 0.78, kind: "fireball" });

    const rMat = new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });
    const ring = new THREE.Mesh(ringGeo, rMat);
    ring.position.set(center.x, center.y + 0.14, center.z);
    ring.scale.setScalar(0.8);
    fxRoot.add(ring);
    activeFx.push({ mesh: ring, age: 0, dur: 0.62, kind: "ring" });

    // Heavy flying fiery debris sparks
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(sparkGeo, sparkMat);
      m.position.copy(center).add(new THREE.Vector3(0, 0.8, 0));
      const a = Math.random() * Math.PI * 2;
      const spd = 4.5 + Math.random() * 6.5;
      fxRoot.add(m);
      activeFx.push({ mesh: m, age: 0, dur: 0.65 + Math.random() * 0.35, kind: "spark", vx: Math.cos(a) * spd, vy: 5.5 + Math.random() * 5.0, vz: Math.sin(a) * spd });
    }
  };

  return {
    hitScanVehicles(origin, direction, maxDist, damage, vehicleRoots, isExplosive = false) {
      const validRoots = vehicleRoots.filter((r) => r && r.visible);
      if (!validRoots.length) return { hit: false, hp: 100, smoking: false, exploded: false };
      raycaster.set(origin, direction.clone().normalize());
      raycaster.near = 0.25;
      raycaster.far = maxDist;

      let bestHit: { hit: THREE.Intersection; root: THREE.Object3D } | null = null;
      for (const root of validRoots) {
        let hits: THREE.Intersection[];
        try {
          ensureObjectBvh(root);
          const meshes: THREE.Mesh[] = [];
          root.traverse((obj) => {
            if (
              (obj as THREE.Mesh).isMesh &&
              obj.visible &&
              obj.name !== "vehicle-bullet-hole" &&
              obj.name !== "car-contact-shadow"
            ) {
              meshes.push(obj as THREE.Mesh);
            }
          });
          if (!meshes.length) continue;
          hits = raycaster.intersectObjects(meshes, false);
        } catch {
          continue;
        }
        for (const h of hits) {
          if (!bestHit || h.distance < bestHit.hit.distance) {
            bestHit = { hit: h, root };
          }
          break;
        }
      }
      if (!bestHit) return { hit: false, hp: 100, smoking: false, exploded: false };

      const { hit, root } = bestHit;
      const st = getState(root);
      const worldNormal = hit.face
        ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize()
        : direction.clone().negate();

      const carCenter = new THREE.Vector3();
      root.getWorldPosition(carCenter);

      // Classify hit automotive component: tempered window glass vs rubber tire vs steel body panel
      const hitMesh = hit.object as THREE.Mesh;
      const hitMats = Array.isArray(hitMesh.material) ? hitMesh.material : [hitMesh.material];
      const isGlassHit =
        /glass|window|windshield|visor/i.test(hitMesh.name) ||
        hitMats.some((m) => m && (/glass|window|windshield/i.test(m.name) || (m.transparent && m.opacity < 0.86)));
      const isTireHit =
        !isGlassHit &&
        (/wheel|tire|tyre/i.test(hitMesh.name) || hit.point.y - carCenter.y < 0.36);
      const hitMaterial: "metal" | "glass" | "tire" = isGlassHit ? "glass" : isTireHit ? "tire" : "metal";

      // Stamp 3Dspiderweb glass crack OR ragged metallic bullet-hole decal directly onto the hit panel!
      const decal = new THREE.Mesh(
        isGlassHit ? sharedGlassHoleGeo : sharedBulletHoleGeo,
        isGlassHit ? getGlassShatterMat() : getBulletHoleMat(),
      );
      decal.name = "vehicle-bullet-hole";
      const localPt = root.worldToLocal(hit.point.clone().addScaledVector(worldNormal, 0.015));
      const localTarget = root.worldToLocal(hit.point.clone().addScaledVector(worldNormal, 0.5));
      decal.position.copy(localPt);
      decal.lookAt(localTarget);
      decal.rotateZ(Math.random() * Math.PI * 2);
      root.add(decal);
      st.decals.push(decal);
      if (st.decals.length > 28) {
        const oldest = st.decals.shift()!;
        oldest.removeFromParent();
      }

      if (isGlassHit) {
        spawnGlassShards(hit.point, worldNormal);
      } else {
        spawnSparks(hit.point, worldNormal);
      }

      // Micro chassis suspension jolt on kinetic impact
      st.joltTimer = 0.22;
      st.joltRoll = (Math.random() < 0.5 ? 1 : -1) * (isExplosive ? 0.09 : 0.028);
      activeJolts.add(root);

      const effDmg = isExplosive ? Math.max(105, damage) : Math.max(14, damage * 0.72);
      st.hp = Math.max(0, st.hp - effDmg);
      const smoking = st.hp <= 48;
      if (smoking) ensureHoodSmoke(root, st);

      let justExploded = false;
      if (st.hp <= 0 && !st.exploded) {
        triggerExplosion(root, st, carCenter);
        justExploded = true;
      }
      return {
        hit: true,
        hp: Math.round(st.hp),
        smoking,
        exploded: justExploded,
        material: hitMaterial,
        hitRoot: root,
        hitPoint: hit.point.clone(),
        carCenter,
      };
    },
    resetVehicle(root) {
      const st = states.get(root);
      if (!st) return;
      for (const d of st.decals) d.removeFromParent();
      st.decals.length = 0;
      if (st.smokeGroup) {
        st.smokeGroup.removeFromParent();
        st.smokeGroup = null;
      }
      activeSmokers.delete(root);
      st.hp = 100;
      st.exploded = false;
    },
    update(dt) {
      const step = Math.min(0.05, dt);
      // Animate chassis suspension impact jolt
      for (const root of activeJolts) {
        const st = states.get(root);
        if (!st || st.joltTimer <= 0) {
          root.rotation.z = 0;
          activeJolts.delete(root);
          continue;
        }
        st.joltTimer = Math.max(0, st.joltTimer - step);
        root.rotation.z = Math.sin((st.joltTimer / 0.22) * Math.PI * 2) * st.joltRoll;
        if (st.joltTimer <= 0) {
          root.rotation.z = 0;
          activeJolts.delete(root);
        }
      }
      // Animate rising engine smoke & flames on critically damaged cars
      for (const root of activeSmokers) {
        const st = states.get(root);
        if (!st?.smokeGroup || !root.parent) {
          activeSmokers.delete(root);
          continue;
        }
        for (const child of st.smokeGroup.children) {
          const ph = ((child.userData.phase as number) ?? 0) + step * 2.4;
          child.userData.phase = ph;
          const cycle = ph % 1;
          child.position.y = 0.05 + cycle * 1.9;
          child.scale.setScalar(0.55 + cycle * 1.15);
        }
      }
      // Animate sparks, fireball spheres & shockwave rings
      for (let i = activeFx.length - 1; i >= 0; i--) {
        const f = activeFx[i]!;
        f.age += step;
        const p = f.age / f.dur;
        if (p >= 1) {
          fxRoot.remove(f.mesh);
          if (f.kind === "fireball" || f.kind === "ring") {
            ((f.mesh as THREE.Mesh).material as THREE.Material).dispose();
          }
          activeFx.splice(i, 1);
          continue;
        }
        if (f.kind === "spark" || f.kind === "glass_shard") {
          f.vy = (f.vy ?? 0) - 14 * step;
          f.mesh.position.x += (f.vx ?? 0) * step;
          f.mesh.position.y += (f.vy ?? 0) * step;
          f.mesh.position.z += (f.vz ?? 0) * step;
          if (f.kind === "glass_shard") {
            f.mesh.rotation.x += 9 * step;
            f.mesh.rotation.y += 11 * step;
          }
        } else if (f.kind === "fireball") {
          f.mesh.scale.setScalar(0.6 + Math.sin(p * Math.PI * 0.65) * 4.4);
          ((f.mesh as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - p);
        } else if (f.kind === "ring") {
          f.mesh.scale.setScalar(0.8 + p * 7.5);
          ((f.mesh as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - p) * 0.9);
        }
      }
    },
    dispose() {
      for (const f of activeFx) fxRoot.remove(f.mesh);
      activeFx.length = 0;
      activeSmokers.clear();
      activeJolts.clear();
      sparkGeo.dispose();
      sparkMat.dispose();
      glassShardGeo.dispose();
      glassShardMat.dispose();
      fireballGeo.dispose();
      ringGeo.dispose();
      smokePuffTex?.dispose();
      flamePuffTex?.dispose();
      fxRoot.removeFromParent();
    },
  };
}
