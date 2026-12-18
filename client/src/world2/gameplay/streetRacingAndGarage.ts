import * as THREE from "three";
import { createGLTFLoader } from "./modelLoader";
import { batchVehicleBody, simplifyVehicleGlass } from "./vehicleRig";

export type RaceCircuitId = "macau_gp" | "shennan_night" | "taimoshan_drift";

export interface RaceCircuitSpec {
  id: RaceCircuitId;
  name: string;
  city: string;
  subtitle: string;
  badge: string;
  prizeYuan: number;
  aiBaseSpeedMps: number;
  origin: { x: number; z: number };
  /** Relative checkpoint offsets (meters from origin) forming a closed/point-to-point circuit */
  waypoints: ReadonlyArray<{ dx: number; dz: number }>;
}

export const GBA_RACE_CIRCUITS: readonly RaceCircuitSpec[] = [
  {
    id: "macau_gp",
    name: "澳门东望洋格兰披治 GT 赛",
    city: "澳门",
    subtitle: "葡京弯 → 东望洋高速直道 → 发夹弯冲刺",
    badge: "🏁 GT 街道赛",
    prizeYuan: 1800,
    aiBaseSpeedMps: 21.5,
    origin: { x: 0, z: 0 },
    waypoints: [
      { dx: 0, dz: -22 },
      { dx: 48, dz: -95 },
      { dx: 135, dz: -125 },
      { dx: 195, dz: -65 },
      { dx: 180, dz: 25 },
      { dx: 105, dz: 85 },
      { dx: 30, dz: 68 },
      { dx: 0, dz: 0 },
    ],
  },
  {
    id: "shennan_night",
    name: "深南大道极速夜赛",
    city: "深圳",
    subtitle: "高新园直道极速冲刺 · 氮气全开对决",
    badge: "🌃 午夜极速",
    prizeYuan: 1500,
    aiBaseSpeedMps: 22.8,
    origin: { x: 0, z: 0 },
    waypoints: [
      { dx: 0, dz: -120 },
      { dx: 18, dz: -260 },
      { dx: 110, dz: -320 },
      { dx: 210, dz: -250 },
      { dx: 200, dz: -110 },
      { dx: 105, dz: -35 },
      { dx: 0, dz: 0 },
    ],
  },
  {
    id: "taimoshan_drift",
    name: "香港大帽山弯道漂移赛",
    city: "香港",
    subtitle: "连续五连发夹弯 · 漂移积攒氮气与特技分",
    badge: "⛰️ 山道漂移",
    prizeYuan: 2000,
    aiBaseSpeedMps: 19.8,
    origin: { x: 0, z: 0 },
    waypoints: [
      { dx: 45, dz: -75 },
      { dx: -35, dz: -145 },
      { dx: 62, dz: -215 },
      { dx: -25, dz: -285 },
      { dx: 85, dz: -330 },
      { dx: 155, dz: -240 },
      { dx: 105, dz: -120 },
      { dx: 0, dz: 0 },
    ],
  },
];

export interface GarageCarSpec {
  id: string;
  name: string;
  brand: string;
  price: number;
  baseSpeedMul: number;
  baseHandlingMul: number;
  defaultColor: string;
  icon: string;
}

export const GBA_GARAGE_CARS: readonly GarageCarSpec[] = [
  { id: "byd_seal_gt", name: "湾区海豹 GT 电动轿跑", brand: "深圳智造", price: 0, baseSpeedMul: 1.0, baseHandlingMul: 1.0, defaultColor: "#0ea5e9", icon: "⚡" },
  { id: "hk_jdm_rx", name: "九龙湾 JDM 宽体漂移车", brand: "港风改装", price: 2400, baseSpeedMul: 1.12, baseHandlingMul: 1.18, defaultColor: "#f59e0b", icon: "🔥" },
  { id: "macau_gt3", name: "东望洋 GT3 碳纤赛道版", brand: "赛道限量", price: 5200, baseSpeedMul: 1.24, baseHandlingMul: 1.25, defaultColor: "#ef4444", icon: "🏎️" },
  { id: "gz_exec_s", name: "珠江新城行政 V8 旗舰", brand: "奢华商务", price: 4600, baseSpeedMul: 1.16, baseHandlingMul: 1.12, defaultColor: "#1e293b", icon: "🚘" },
  { id: "gba_hyper_x", name: "大湾区幻影 Hyper-X 超跑", brand: "旗舰定制", price: 9800, baseSpeedMul: 1.35, baseHandlingMul: 1.32, defaultColor: "#a855f7", icon: "🚀" },
];

export const GARAGE_PAINTS: ReadonlyArray<{ id: string; name: string; hex: string }> = [
  { id: "sky", name: "深蓝极光", hex: "#0ea5e9" },
  { id: "crimson", name: "东望洋烈焰红", hex: "#dc2626" },
  { id: "gold", name: "维港香槟金", hex: "#f59e0b" },
  { id: "emerald", name: "翡翠赛车绿", hex: "#10b981" },
  { id: "pearl", name: "珠光皓白", hex: "#f8fafc" },
  { id: "obsidian", name: "曜石哑光黑", hex: "#1e293b" },
  { id: "violet", name: "赛博霓虹紫", hex: "#8b5cf6" },
  { id: "rose", name: "樱花金属粉", hex: "#ec4899" },
];

export interface GarageState {
  ownedCars: string[];
  selectedCarId: string;
  paintHex: string;
  engineLv: number; // 1..3
  handlingLv: number; // 1..3
  nitroLv: number; // 1..3
  wins: number;
  bestTimesSec: Record<string, number>;
}

const GARAGE_STORAGE_KEY = "world2_garage_v1";

export function defaultGarageState(): GarageState {
  return {
    ownedCars: ["byd_seal_gt"],
    selectedCarId: "byd_seal_gt",
    paintHex: "#0ea5e9",
    engineLv: 1,
    handlingLv: 1,
    nitroLv: 1,
    wins: 0,
    bestTimesSec: {},
  };
}

export function loadGarageState(): GarageState {
  try {
    const raw = localStorage.getItem(GARAGE_STORAGE_KEY);
    if (!raw) return defaultGarageState();
    const parsed = JSON.parse(raw) as Partial<GarageState>;
    return {
      ...defaultGarageState(),
      ...parsed,
      ownedCars: Array.isArray(parsed.ownedCars) && parsed.ownedCars.length ? parsed.ownedCars : ["byd_seal_gt"],
      bestTimesSec: parsed.bestTimesSec && typeof parsed.bestTimesSec === "object" ? parsed.bestTimesSec : {},
    };
  } catch {
    return defaultGarageState();
  }
}

export function saveGarageState(state: GarageState): void {
  try {
    localStorage.setItem(GARAGE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function getActiveVehicleTuning(garage: GarageState): {
  speedMul: number;
  handlingMul: number;
  nitroCapacityMul: number;
  paintHex: string;
  carName: string;
} {
  const car = GBA_GARAGE_CARS.find((c) => c.id === garage.selectedCarId) ?? GBA_GARAGE_CARS[0]!;
  return {
    speedMul: car.baseSpeedMul + (garage.engineLv - 1) * 0.1,
    handlingMul: car.baseHandlingMul + (garage.handlingLv - 1) * 0.1,
    nitroCapacityMul: 1 + (garage.nitroLv - 1) * 0.25,
    paintHex: garage.paintHex || car.defaultColor,
    carName: car.name,
  };
}

export interface StreetRaceHudState {
  active: boolean;
  circuitId: RaceCircuitId | null;
  circuitName: string;
  checkpoint: number;
  totalCheckpoints: number;
  rank: number;
  totalRacers: number;
  elapsedSec: number;
  nitroPct: number;
  nitroActive: boolean;
  driftScore: number;
  speedKmh: number;
  finished: boolean;
  finishToast: string;
  rewardYuan: number;
}

interface AiRacer {
  name: string;
  group: THREE.Group;
  pos: THREE.Vector3;
  yaw: number;
  waypointIdx: number;
  speedMps: number;
  lateralOffset: number;
  progress: number;
  finished: boolean;
}

export interface StreetRacingSystem {
  readonly active: boolean;
  startRace(circuitId: RaceCircuitId, playerPos: { x: number; y: number; z: number }, forwardYaw?: number): { toast: string };
  stopRace(): void;
  triggerNitro(active: boolean): void;
  update(
    dt: number,
    playerPos: { x: number; y: number; z: number },
    playerYaw: number,
    playerSpeedMps: number,
    groundYAt: (x: number, z: number) => number,
  ): {
    hud: StreetRaceHudState;
    boostSpeedMul: number;
    finishedRewardYuan: number;
    toast: string;
  };
  getHudState(): StreetRaceHudState;
  dispose(): void;
}

const RIVAL_COLORS = [0xef4444, 0xf59e0b, 0x10b981] as const;
const RIVAL_NAMES = ["东望洋车神·阿豪", "深南午夜·K哥", "大帽山拓海"] as const;

export function createStreetRacingSystem(scene: THREE.Scene): StreetRacingSystem {
  const root = new THREE.Group();
  root.name = "world2-street-racing";
  root.visible = false;
  scene.add(root);

  // Active checkpoint glowing 3D gate arch
  const gateGroup = new THREE.Group();
  const pillarGeo = new THREE.CylinderGeometry(0.28, 0.34, 6.2, 12);
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0284c7, emissiveIntensity: 0.75, roughness: 0.25, metalness: 0.5 });
  const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
  leftPillar.position.set(-5.8, 3.1, 0);
  const rightPillar = new THREE.Mesh(pillarGeo, pillarMat);
  rightPillar.position.set(5.8, 3.1, 0);
  const topBar = new THREE.Mesh(
    new THREE.BoxGeometry(12.2, 0.85, 0.6),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.7, roughness: 0.25 }),
  );
  topBar.position.set(0, 6.1, 0);
  const beaconBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 1.25, 32, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false }),
  );
  beaconBeam.position.set(0, 16, 0);
  gateGroup.add(leftPillar, rightPillar, topBar, beaconBeam);
  root.add(gateGroup);

  let active = false;
  let circuit: RaceCircuitSpec | null = null;
  let worldWaypoints: THREE.Vector3[] = [];
  let checkpointIdx = 0;
  let elapsedSec = 0;
  let nitroPct = 100;
  let nitroRequested = false;
  let driftScore = 0;
  let lastYaw = 0;
  let finished = false;
  let finishToast = "";
  let rewardYuan = 0;
  let rewardEmitted = false;
  const rivals: AiRacer[] = [];

  const clearRivals = () => {
    for (const r of rivals) root.remove(r.group);
    rivals.length = 0;
  };

  const spawnRivals = (origin: { x: number; y: number; z: number }, spec: RaceCircuitSpec) => {
    clearRivals();
    const firstWp = worldWaypoints[0] ?? new THREE.Vector3(origin.x, origin.y, origin.z - 80);
    const startYaw = Math.atan2(firstWp.x - origin.x, firstWp.z - origin.z);
    const gridSlots = [
      { lat: -4.8, fwd: 9.0 },
      { lat: 4.8, fwd: 14.5 },
      { lat: -4.8, fwd: 20.5 },
    ];
    for (let i = 0; i < 3; i++) {
      const grp = new THREE.Group();
      const slot = gridSlots[i]!;
      const lat = slot.lat;
      const startX = origin.x + Math.cos(startYaw) * lat + Math.sin(startYaw) * slot.fwd;
      const startZ = origin.z - Math.sin(startYaw) * lat + Math.cos(startYaw) * slot.fwd;
      grp.position.set(startX, origin.y, startZ);
      grp.rotation.y = startYaw;
      root.add(grp);

      // Load real street-optimized sedan GLB with distinct racing tint
      const tint = RIVAL_COLORS[i]!;
      void createGLTFLoader()
        .loadAsync("./models/vehicles/graphite-sedan-street.glb")
        .then((gltf) => {
          if (!root.children.includes(grp)) return;
          const clone = gltf.scene.clone(true);
          clone.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              const m = child as THREE.Mesh;
              m.castShadow = false;
              m.receiveShadow = false;
              if (m.material && !Array.isArray(m.material)) {
                const mat = m.material.clone() as THREE.MeshStandardMaterial;
                if (mat.color) {
                  const lum = mat.color.r * 0.3 + mat.color.g * 0.6 + mat.color.b * 0.1;
                  if (lum > 0.14 && lum < 0.72) {
                    mat.color.setHex(tint);
                    mat.roughness = 0.22;
                    mat.metalness = 0.55;
                  }
                }
                m.material = mat;
              }
            }
          });
          simplifyVehicleGlass(clone);
          // Batch the static body while retaining the authored model.
          batchVehicleBody(clone);
          grp.add(clone);
        })
        .catch(() => {
          // Graceful fallback if offline
        });

      rivals.push({
        name: RIVAL_NAMES[i]!,
        group: grp,
        pos: new THREE.Vector3(startX, origin.y, startZ),
        yaw: startYaw,
        waypointIdx: 0,
        speedMps: spec.aiBaseSpeedMps * (0.92 + i * 0.065),
        lateralOffset: lat * 0.55,
        progress: 0,
        finished: false,
      });
    }
  };

  const placeGateAt = (idx: number) => {
    const wp = worldWaypoints[idx];
    if (!wp) return;
    const prev = idx > 0 ? worldWaypoints[idx - 1]! : wp;
    const yaw = idx > 0 ? Math.atan2(wp.x - prev.x, wp.z - prev.z) : 0;
    gateGroup.position.copy(wp);
    gateGroup.rotation.y = yaw;
    const isFinal = idx === worldWaypoints.length - 1;
    pillarMat.color.setHex(isFinal ? 0xef4444 : 0x0ea5e9);
    pillarMat.emissive.setHex(isFinal ? 0xdc2626 : 0x0284c7);
  };

  const computeRank = (playerPos: { x: number; z: number }): number => {
    const nextWp = worldWaypoints[Math.min(checkpointIdx, worldWaypoints.length - 1)];
    const distToNext = nextWp ? Math.hypot(nextWp.x - playerPos.x, nextWp.z - playerPos.z) : 0;
    const playerProg = checkpointIdx * 1000 - distToNext;
    let rank = 1;
    for (const r of rivals) {
      if (r.progress > playerProg) rank += 1;
    }
    return rank;
  };

  const getHudState = (): StreetRaceHudState => ({
    active,
    circuitId: circuit?.id ?? null,
    circuitName: circuit?.name ?? "",
    checkpoint: checkpointIdx,
    totalCheckpoints: worldWaypoints.length,
    rank: 1,
    totalRacers: 4,
    elapsedSec,
    nitroPct: Math.round(nitroPct),
    nitroActive: nitroRequested && nitroPct > 2,
    driftScore: Math.round(driftScore),
    speedKmh: 0,
    finished,
    finishToast,
    rewardYuan,
  });

  return {
    get active() {
      return active;
    },

    startRace(circuitId, playerPos, forwardYaw = 0) {
      const spec = GBA_RACE_CIRCUITS.find((c) => c.id === circuitId) ?? GBA_RACE_CIRCUITS[0]!;
      circuit = spec;
      active = true;
      finished = false;
      rewardEmitted = false;
      finishToast = "";
      rewardYuan = 0;
      checkpointIdx = 0;
      elapsedSec = 0;
      nitroPct = 100;
      driftScore = 0;
      nitroRequested = false;

      // Rotate circuit waypoints to extend straight ahead of the player's camera direction
      const cosY = Math.cos(forwardYaw);
      const sinY = Math.sin(forwardYaw);
      worldWaypoints = spec.waypoints.map((w) => {
        const rx = w.dx * cosY + w.dz * sinY;
        const rz = -w.dx * sinY + w.dz * cosY;
        return new THREE.Vector3(playerPos.x + rx, playerPos.y, playerPos.z + rz);
      });
      root.visible = true;
      placeGateAt(0);
      spawnRivals(playerPos, spec);
      return {
        toast: `🏁 「${spec.name}」正式发车！穿过前方蓝色光柱检查点，按住 Shift 释放氮气加速！`,
      };
    },

    stopRace() {
      active = false;
      finished = false;
      circuit = null;
      nitroRequested = false;
      root.visible = false;
      clearRivals();
    },

    triggerNitro(on: boolean) {
      nitroRequested = on;
    },

    update(dt, playerPos, playerYaw, playerSpeedMps, groundYAt) {
      if (!active || !circuit) {
        return { hud: getHudState(), boostSpeedMul: 1, finishedRewardYuan: 0, toast: "" };
      }
      const clampedDt = Math.min(0.05, Math.max(0.001, dt));
      let toast = "";
      let finishedRewardYuan = 0;

      if (!finished) {
        elapsedSec += clampedDt;
        // Drift detection: fast turning while moving > 8 m/s
        const yawDelta = Math.abs(Math.atan2(Math.sin(playerYaw - lastYaw), Math.cos(playerYaw - lastYaw)));
        lastYaw = playerYaw;
        const yawRate = yawDelta / clampedDt;
        if (Math.abs(playerSpeedMps) > 8 && yawRate > 0.75) {
          driftScore += yawRate * Math.abs(playerSpeedMps) * clampedDt * 8;
          nitroPct = Math.min(100, nitroPct + clampedDt * 18);
        }

        // Nitro consumption / passive regen
        if (nitroRequested && nitroPct > 1) {
          nitroPct = Math.max(0, nitroPct - clampedDt * 28);
        } else {
          nitroPct = Math.min(100, nitroPct + clampedDt * 6);
        }

        // Update AI rivals smoothly along the checkpoint spline; brake & park cleanly past finish line (never orbit player!)
        for (const r of rivals) {
          if (r.finished) {
            r.speedMps = Math.max(0, r.speedMps - clampedDt * 14);
            if (r.speedMps > 0.1) {
              r.pos.x += Math.sin(r.yaw) * r.speedMps * clampedDt;
              r.pos.z += Math.cos(r.yaw) * r.speedMps * clampedDt;
              r.pos.y = groundYAt(r.pos.x, r.pos.z);
              r.group.position.copy(r.pos);
            }
            continue;
          }
          const wp = worldWaypoints[Math.min(r.waypointIdx, worldWaypoints.length - 1)];
          if (!wp) continue;
          const isFinalWp = r.waypointIdx === worldWaypoints.length - 1;
          const tx = wp.x + (isFinalWp ? r.lateralOffset * 2.4 : r.lateralOffset);
          const tz = wp.z;
          const dx = tx - r.pos.x;
          const dz = tz - r.pos.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 14) {
            if (isFinalWp) {
              r.finished = true;
              r.progress = worldWaypoints.length * 1000;
              continue;
            }
            r.waypointIdx += 1;
          }
          const targetYaw = Math.atan2(dx, dz);
          const diff = Math.atan2(Math.sin(targetYaw - r.yaw), Math.cos(targetYaw - r.yaw));
          r.yaw += diff * Math.min(1, clampedDt * 4.5);
          const step = r.speedMps * clampedDt;
          r.pos.x += Math.sin(r.yaw) * step;
          r.pos.z += Math.cos(r.yaw) * step;
          // Enforce solid car-to-player & car-to-car separation (min 5.8m) so bumpers never even graze!
          const pdx = r.pos.x - playerPos.x;
          const pdz = r.pos.z - playerPos.z;
          const pDist = Math.hypot(pdx, pdz);
          if (pDist < 5.8) {
            const nx = pDist > 0.01 ? pdx / pDist : 1;
            const nz = pDist > 0.01 ? pdz / pDist : 0;
            r.pos.x = playerPos.x + nx * 5.8;
            r.pos.z = playerPos.z + nz * 5.8;
          }
          for (const other of rivals) {
            if (other === r) continue;
            const odx = r.pos.x - other.pos.x;
            const odz = r.pos.z - other.pos.z;
            const oDist = Math.hypot(odx, odz);
            if (oDist < 5.2) {
              const nx = oDist > 0.01 ? odx / oDist : 1;
              const nz = oDist > 0.01 ? odz / oDist : 0;
              const push = (5.2 - oDist) * 0.5;
              r.pos.x += nx * push;
              r.pos.z += nz * push;
              other.pos.x -= nx * push;
              other.pos.z -= nz * push;
            }
          }
          r.pos.y = groundYAt(r.pos.x, r.pos.z);
          r.group.position.copy(r.pos);
          r.group.rotation.y = r.yaw;
          r.progress = r.waypointIdx * 1000 - dist;
        }

        // Check player passing current gate
        const curWp = worldWaypoints[checkpointIdx];
        if (curWp) {
          curWp.y = groundYAt(curWp.x, curWp.z);
          gateGroup.position.y = curWp.y;
          const distGate = Math.hypot(curWp.x - playerPos.x, curWp.z - playerPos.z);
          if (distGate < 13.5) {
            checkpointIdx += 1;
            if (checkpointIdx >= worldWaypoints.length) {
              finished = true;
              const rank = computeRank(playerPos);
              const driftBonus = Math.min(800, Math.round(driftScore * 0.25));
              const rankMul = rank === 1 ? 1.0 : rank === 2 ? 0.65 : rank === 3 ? 0.4 : 0.2;
              rewardYuan = Math.round(circuit.prizeYuan * rankMul) + driftBonus;
              finishToast = `🏆 冲线！第 ${rank} 名完赛「${circuit.name}」（用时 ${elapsedSec.toFixed(1)}s，漂移分 ${Math.round(driftScore)}，奖金 +¥${rewardYuan}）`;
              toast = finishToast;
              if (!rewardEmitted) {
                rewardEmitted = true;
                finishedRewardYuan = rewardYuan;
              }
            } else {
              placeGateAt(checkpointIdx);
              toast = `⚡ 通过检查点 ${checkpointIdx}/${worldWaypoints.length}！`;
            }
          }
        }
      }

      const rank = computeRank(playerPos);
      const nitroActive = !finished && nitroRequested && nitroPct > 2;
      const hud: StreetRaceHudState = {
        active,
        circuitId: circuit.id,
        circuitName: circuit.name,
        checkpoint: checkpointIdx,
        totalCheckpoints: worldWaypoints.length,
        rank,
        totalRacers: 4,
        elapsedSec,
        nitroPct: Math.round(nitroPct),
        nitroActive,
        driftScore: Math.round(driftScore),
        speedKmh: Math.round(Math.abs(playerSpeedMps) * 3.6),
        finished,
        finishToast,
        rewardYuan,
      };
      return {
        hud,
        boostSpeedMul: nitroActive ? 1.45 : 1.0,
        finishedRewardYuan,
        toast,
      };
    },

    getHudState,

    dispose() {
      clearRivals();
      scene.remove(root);
    },
  };
}
