import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { createGLTFLoader } from "./modelLoader";
import { GBA_COMPANIONS, type CompanionSpec } from "./lifeProgression";

const COMPANION_OUTFIT_TINTS: Record<string, number> = {
  lin_zhixia: 0x0284c7,
  chen_jiaxin: 0xbe123c,
  zhou_mingxuan: 0x047857,
  he_siyu: 0x7c3aed,
};

export interface CompanionFollowerSystem {
  readonly active: boolean;
  readonly activeCompanion: CompanionSpec | null;
  summon(companionId: string, playerPos: { x: number; y: number; z: number }): { toast: string };
  dismiss(): { toast: string };
  interact(playerPos: { x: number; z: number }): { ok: boolean; companionId: string; affinityGain: number; moodGain: number; toast: string };
  update(
    dt: number,
    playerPos: { x: number; y: number; z: number },
    playerYaw: number,
    groundYAt: (x: number, z: number) => number,
    hideForVehicle: boolean,
  ): void;
  dispose(): void;
}

export function createCompanionFollowerSystem(scene: THREE.Scene): CompanionFollowerSystem {
  const root = new THREE.Group();
  root.name = "world2-3d-companion";
  root.visible = false;
  scene.add(root);

  // Floating subtle heart/halo marker above companion when active
  const ringMarker = new THREE.Mesh(
    new THREE.RingGeometry(0.45, 0.56, 24),
    new THREE.MeshBasicMaterial({ color: 0xf472b6, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false }),
  );
  ringMarker.rotation.x = -Math.PI / 2;
  ringMarker.position.y = 0.06;
  root.add(ringMarker);

  const actorHolder = new THREE.Group();
  root.add(actorHolder);

  let active = false;
  let activeCompanion: CompanionSpec | null = null;
  const pos = new THREE.Vector3();
  let yaw = 0;
  let walkPhase = 0;
  let loadedCompanionId = "";
  let leftLegBone: THREE.Object3D | null = null;
  let rightLegBone: THREE.Object3D | null = null;
  let leftArmBone: THREE.Object3D | null = null;
  let rightArmBone: THREE.Object3D | null = null;

  const ensureModel = (compId: string) => {
    if (loadedCompanionId === compId && actorHolder.children.length > 0) return;
    loadedCompanionId = compId;
    while (actorHolder.children.length > 0) actorHolder.remove(actorHolder.children[0]!);
    leftLegBone = rightLegBone = leftArmBone = rightArmBone = null;

    const outfitHex = COMPANION_OUTFIT_TINTS[compId] ?? 0x0284c7;
    const isMale = compId === "zhou_mingxuan";
    const modelUrl = isMale ? "./models/characters/remy.glb" : "./models/characters/band_asian_girl.glb";
    const targetHeightM = isMale ? 1.78 : 1.70;
    void createGLTFLoader()
      .loadAsync(modelUrl)
      .then((gltf) => {
        if (loadedCompanionId !== compId) return;
        const model = cloneSkinned(gltf.scene);
        // Normalize exact standing height to realistic human scale (prevents giant raw GLB scale!)
        model.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(model);
        const rawH = Math.max(0.1, box.max.y - box.min.y);
        const normScale = targetHeightM / rawH;
        model.scale.setScalar(normScale);
        model.position.y = -box.min.y * normScale;
        model.traverse((obj) => {
          const n = obj.name.toLowerCase();
          if (!leftLegBone && n.includes("leftupleg")) leftLegBone = obj;
          if (!rightLegBone && n.includes("rightupleg")) rightLegBone = obj;
          if (!leftArmBone && n.includes("leftarm") && !n.includes("fore")) leftArmBone = obj;
          if (!rightArmBone && n.includes("rightarm") && !n.includes("fore")) rightArmBone = obj;
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.frustumCulled = false;
            mesh.castShadow = false;
            mesh.receiveShadow = true;
            if (mesh.material && !Array.isArray(mesh.material)) {
              const mat = mesh.material.clone() as THREE.MeshStandardMaterial;
              const mName = (mat.name || mesh.name || "").toLowerCase();
              if (mName.includes("shirt") || mName.includes("top") || mName.includes("jacket") || mName.includes("bodymat") || mName.includes("cloth")) {
                mat.color.lerp(new THREE.Color(outfitHex), 0.55);
              }
              mesh.material = mat;
            }
          }
        });
        // Lower T-pose arms naturally to relaxed standing posture (axis-tuned for both remy.glb & band_asian_girl.glb)
        if (leftArmBone) {
          leftArmBone.rotation.set(0.08, 0, isMale ? 1.24 : 1.32);
        }
        if (rightArmBone) {
          rightArmBone.rotation.set(0.08, 0, isMale ? -1.24 : -1.32);
        }
        actorHolder.add(model);
      })
      .catch(() => {
        // Fallback silently if offline
      });
  };

  return {
    get active() {
      return active;
    },
    get activeCompanion() {
      return activeCompanion;
    },

    summon(companionId, playerPos) {
      const spec = GBA_COMPANIONS.find((c) => c.id === companionId) ?? GBA_COMPANIONS[0]!;
      activeCompanion = spec;
      active = true;
      pos.set(playerPos.x + 1.8, playerPos.y, playerPos.z + 1.4);
      root.position.copy(pos);
      root.visible = true;
      ensureModel(spec.id);
      return {
        toast: `💕 ${spec.avatar} ${spec.name} 已来到你身边同行！漫步湾区街头可随时互动升温（最爱：${spec.favoriteSpot}）`,
      };
    },

    dismiss() {
      const name = activeCompanion?.name ?? "伴侣";
      active = false;
      activeCompanion = null;
      root.visible = false;
      return { toast: `👋 ${name} 挥手告别，约好下次再一起逛湾区！` };
    },

    interact(playerPos) {
      if (!active || !activeCompanion) {
        return { ok: false, companionId: "", affinityGain: 0, moodGain: 0, toast: "" };
      }
      const d = Math.hypot(pos.x - playerPos.x, pos.z - playerPos.z);
      if (d > 6.5) {
        return { ok: false, companionId: activeCompanion.id, affinityGain: 0, moodGain: 0, toast: "" };
      }
      const lines = [
        `「今天湾区海风真舒服，和你一起散步太治愈啦！」`,
        `「待会要不要顺路去 ${activeCompanion.favoriteSpot} 打卡？」`,
        `「刚看到你的穿搭超有型，帮我拍张合照发湾区动态吧！」`,
      ];
      const line = lines[Math.floor(Math.random() * lines.length)]!;
      return {
        ok: true,
        companionId: activeCompanion.id,
        affinityGain: 6,
        moodGain: 12,
        toast: `💕 ${activeCompanion.name}：${line}（好感 +6，心情 +12）`,
      };
    },

    update(dt, playerPos, playerYaw, groundYAt, hideForVehicle) {
      if (!active) {
        root.visible = false;
        return;
      }
      root.visible = !hideForVehicle;
      if (hideForVehicle) return;

      const cdt = Math.min(0.05, Math.max(0.001, dt));
      // Target comfortable side-by-side spot 1.9m right-rear of player
      const targetX = playerPos.x + Math.cos(playerYaw) * 1.45 - Math.sin(playerYaw) * 1.25;
      const targetZ = playerPos.z - Math.sin(playerYaw) * 1.45 - Math.cos(playerYaw) * 1.25;
      const dx = targetX - pos.x;
      const dz = targetZ - pos.z;
      const dist = Math.hypot(dx, dz);

      let movingSpeed = 0;
      if (dist > 28) {
        // Snap smoothly if player fast-traveled across city
        pos.set(targetX, groundYAt(targetX, targetZ), targetZ);
      } else if (dist > 0.45) {
        movingSpeed = Math.min(6.4, Math.max(1.8, dist * 2.1));
        const step = Math.min(dist, movingSpeed * cdt);
        pos.x += (dx / dist) * step;
        pos.z += (dz / dist) * step;
        const desiredYaw = Math.atan2(dx, dz);
        const diff = Math.atan2(Math.sin(desiredYaw - yaw), Math.cos(desiredYaw - yaw));
        yaw += diff * Math.min(1, cdt * 7.5);
      } else {
        // Face player gently when idle
        const lookPlayer = Math.atan2(playerPos.x - pos.x, playerPos.z - pos.z);
        const diff = Math.atan2(Math.sin(lookPlayer - yaw), Math.cos(lookPlayer - yaw));
        yaw += diff * Math.min(1, cdt * 3.5);
      }

      pos.y = groundYAt(pos.x, pos.z);
      root.position.copy(pos);
      actorHolder.rotation.y = yaw;

      // Subtle procedural walk cycle on Mixamo rig bones
      if (movingSpeed > 0.4) {
        walkPhase += cdt * (5.2 + movingSpeed * 0.65);
        const swing = Math.sin(walkPhase) * 0.42;
        if (leftLegBone) leftLegBone.rotation.x = swing;
        if (rightLegBone) rightLegBone.rotation.x = -swing;
        if (leftArmBone) leftArmBone.rotation.x = -swing * 0.6;
        if (rightArmBone) rightArmBone.rotation.x = swing * 0.6;
      } else {
        if (leftLegBone) leftLegBone.rotation.x *= 0.85;
        if (rightLegBone) rightLegBone.rotation.x *= 0.85;
        if (leftArmBone) leftArmBone.rotation.x *= 0.85;
        if (rightArmBone) rightArmBone.rotation.x *= 0.85;
      }
    },

    dispose() {
      scene.remove(root);
    },
  };
}

// ---------------------------------------------------------------------------
// 🎱 Realistic 2D Physics Snooker / 8-Ball Billiards Engine
// ---------------------------------------------------------------------------

export interface BilliardBall {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  label: string;
  potted: boolean;
  isCue: boolean;
}

export const BILLIARD_TABLE_W = 520;
export const BILLIARD_TABLE_H = 260;
export const BILLIARD_BALL_R = 9;
export const BILLIARD_POCKETS: ReadonlyArray<{ x: number; y: number }> = [
  { x: 14, y: 14 },
  { x: BILLIARD_TABLE_W / 2, y: 10 },
  { x: BILLIARD_TABLE_W - 14, y: 14 },
  { x: 14, y: BILLIARD_TABLE_H - 14 },
  { x: BILLIARD_TABLE_W / 2, y: BILLIARD_TABLE_H - 10 },
  { x: BILLIARD_TABLE_W - 14, y: BILLIARD_TABLE_H - 14 },
];

export function createInitialBilliardBalls(): BilliardBall[] {
  const rx = 355;
  const cy = BILLIARD_TABLE_H / 2;
  const sp = BILLIARD_BALL_R * 2.08;
  return [
    { id: 0, x: 130, y: cy, vx: 0, vy: 0, color: "#f8fafc", label: "", potted: false, isCue: true },
    { id: 1, x: rx, y: cy, vx: 0, vy: 0, color: "#ef4444", label: "1", potted: false, isCue: false },
    { id: 2, x: rx + sp * 0.88, y: cy - sp * 0.52, vx: 0, vy: 0, color: "#facc15", label: "2", potted: false, isCue: false },
    { id: 3, x: rx + sp * 0.88, y: cy + sp * 0.52, vx: 0, vy: 0, color: "#3b82f6", label: "3", potted: false, isCue: false },
    { id: 4, x: rx + sp * 1.76, y: cy - sp, vx: 0, vy: 0, color: "#a855f7", label: "4", potted: false, isCue: false },
    { id: 5, x: rx + sp * 1.76, y: cy, vx: 0, vy: 0, color: "#111827", label: "8", potted: false, isCue: false },
    { id: 6, x: rx + sp * 1.76, y: cy + sp, vx: 0, vy: 0, color: "#10b981", label: "6", potted: false, isCue: false },
  ];
}

export function stepBilliardsPhysics(balls: BilliardBall[], dt: number): { moving: boolean; pottedIds: number[]; scratch: boolean } {
  const pottedIds: number[] = [];
  let scratch = false;
  const pad = 16;
  const drag = Math.pow(0.28, dt);

  for (const b of balls) {
    if (b.potted) continue;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.vx *= drag;
    b.vy *= drag;
    if (Math.hypot(b.vx, b.vy) < 4) {
      b.vx = 0;
      b.vy = 0;
    }
    // Cushion bounce
    if (b.x < pad + BILLIARD_BALL_R) {
      b.x = pad + BILLIARD_BALL_R;
      b.vx = Math.abs(b.vx) * 0.84;
    } else if (b.x > BILLIARD_TABLE_W - pad - BILLIARD_BALL_R) {
      b.x = BILLIARD_TABLE_W - pad - BILLIARD_BALL_R;
      b.vx = -Math.abs(b.vx) * 0.84;
    }
    if (b.y < pad + BILLIARD_BALL_R) {
      b.y = pad + BILLIARD_BALL_R;
      b.vy = Math.abs(b.vy) * 0.84;
    } else if (b.y > BILLIARD_TABLE_H - pad - BILLIARD_BALL_R) {
      b.y = BILLIARD_TABLE_H - pad - BILLIARD_BALL_R;
      b.vy = -Math.abs(b.vy) * 0.84;
    }
  }

  // Elastic ball-to-ball collisions
  for (let i = 0; i < balls.length; i++) {
    const a = balls[i]!;
    if (a.potted) continue;
    for (let j = i + 1; j < balls.length; j++) {
      const b = balls[j]!;
      if (b.potted) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minD = BILLIARD_BALL_R * 2;
      if (dist > 0.001 && dist < minD) {
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = (minD - dist) * 0.5;
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        b.x += nx * overlap;
        b.y += ny * overlap;
        const dvx = a.vx - b.vx;
        const dvy = a.vy - b.vy;
        const impact = dvx * nx + dvy * ny;
        if (impact > 0) {
          const imp = impact * 0.96;
          a.vx -= imp * nx;
          a.vy -= imp * ny;
          b.vx += imp * nx;
          b.vy += imp * ny;
        }
      }
    }
  }

  // Pocket checks
  for (const b of balls) {
    if (b.potted) continue;
    for (const p of BILLIARD_POCKETS) {
      if (Math.hypot(b.x - p.x, b.y - p.y) < 18) {
        if (b.isCue) {
          scratch = true;
          b.x = 130;
          b.y = BILLIARD_TABLE_H / 2;
          b.vx = 0;
          b.vy = 0;
        } else {
          b.potted = true;
          b.vx = 0;
          b.vy = 0;
          pottedIds.push(b.id);
        }
        break;
      }
    }
  }

  const moving = balls.some((b) => !b.potted && Math.hypot(b.vx, b.vy) > 4);
  return { moving, pottedIds, scratch };
}

// ---------------------------------------------------------------------------
// ⛳ Golf Swing / 🥊 Boxing Ring / 🧗 Coastal Rock Climbing Helpers
// ---------------------------------------------------------------------------

export function evaluateGolfShot(powerPct: number, timingErrPct: number, remainingYards: number, windYards: number): {
  carryYards: number;
  newRemainingYards: number;
  label: string;
} {
  const maxCarry = remainingYards > 90 ? 225 : remainingYards > 25 ? 110 : 35;
  const accuracyFactor = Math.max(0.55, 1 - Math.abs(timingErrPct) * 0.012);
  const carryYards = Math.max(4, Math.round((powerPct / 100) * maxCarry * accuracyFactor + windYards));
  const newRemainingYards = Math.abs(remainingYards - carryYards);
  const label = newRemainingYards <= 3 ? "⛳ 进洞！完美一击！" : newRemainingYards <= 12 ? "🎯 稳上果岭！" : "🏌️ 飞行稳健";
  return { carryYards, newRemainingYards: newRemainingYards <= 3 ? 0 : newRemainingYards, label };
}
