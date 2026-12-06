import { createFootballGoal, FOOTBALL_RADIUS, PORTABLE_GOAL } from "./footballGoal";
import type { PhysicsWorld } from "../physics";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { applyCyclingLimbIK, mixamoBone } from "../gameplay/character";
import { createGLTFLoader } from "../gameplay/modelLoader";
import {
  createBobberAndHook,
  createFishingCoolerBox,
  createFishingLine,
  createLandingNet,
  createRealisticFish,
} from "./fishingKit";

function batchHelicopterBody(model: THREE.Group) {
  model.updateWorldMatrix(true, true);
  const inverseRoot = model.matrixWorld.clone().invert();
  const batches = new Map<THREE.Material, THREE.Mesh[]>();
  const retainedGeometries = new Set<THREE.BufferGeometry>();
  const replacedGeometries = new Set<THREE.BufferGeometry>();
  model.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || Array.isArray(object.material) ||
        object.material.transparent || object.children.length || !object.visible) return;
    for (let parent: THREE.Object3D | null = object; parent && parent !== model; parent = parent.parent) {
      if (!parent.visible || /rotor|^door_/i.test(parent.name)) return;
    }
    const batch = batches.get(object.material) ?? [];
    batch.push(object);
    batches.set(object.material, batch);
  });
  for (const [material, meshes] of batches) {
    if (meshes.length < 2) continue;
    const pieces = meshes.map((mesh) => {
      const geometry = mesh.geometry.clone();
      // The GLBs store quantized positions and normals. Expand them before baking transforms.
      for (const name of ["position", "normal", "tangent"]) {
        const attribute = geometry.getAttribute(name);
        if (!attribute || attribute.array instanceof Float32Array) continue;
        const values = new Float32Array(attribute.count * attribute.itemSize);
        for (let vertex = 0; vertex < attribute.count; vertex++) {
          for (let component = 0; component < attribute.itemSize; component++) {
            values[vertex * attribute.itemSize + component] = attribute.getComponent(vertex, component);
          }
        }
        geometry.setAttribute(name, new THREE.BufferAttribute(values, attribute.itemSize));
      }
      return geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverseRoot, mesh.matrixWorld));
    });
    const geometry = mergeGeometries(pieces);
    for (const piece of pieces) piece.dispose();
    if (!geometry) continue;
    model.add(new THREE.Mesh(geometry, material));
    for (const mesh of meshes) {
      replacedGeometries.add(mesh.geometry);
      mesh.removeFromParent();
    }
  }
  model.traverse((object) => {
    if (object instanceof THREE.Mesh) retainedGeometries.add(object.geometry);
  });
  for (const geometry of replacedGeometries) {
    if (!retainedGeometries.has(geometry)) geometry.dispose();
  }
}

export type AviationSportMode =
  | "none"
  | "airplane"
  | "helicopter"
  | "flying_car"
  | "drone"
  | "hot_air_balloon"
  | "paraglider"
  | "skateboard"
  | "roller_skates"
  | "surfing"
  | "kayak"
  | "coastal_cycling"
  | "skiing"
  | "basketball"
  | "football"
  | "pingpong"
  | "badminton"
  | "camping"
  | "wild_fishing"
  | "wild_hiking"
  | "expedition"
  | "hunting"
  | "beach_concert"
  | "scuba_diving";

export type AviationSportCategory = "aviation" | "action" | "sports" | "outdoor";

export interface AviationSportMeta {
  id: Exclude<AviationSportMode, "none">;
  category: AviationSportCategory;
  name: string;
  emoji: string;
  tagline: string;
  actionLabel: string;
  secondaryActionLabel: string;
  accent: string;
}

export const AVIATION_SPORT_CATALOG: ReadonlyArray<AviationSportMeta> = [
  // Aviation & Drone (4)
  {
    id: "airplane",
    category: "aviation",
    name: "乘坐客机 · 湾区云端航线",
    emoji: "✈️",
    tagline: "驾驶/乘坐双发喷气客机冲上云霄，140m 高空俯瞰大湾区天际线与尾迹云特效",
    actionLabel: "🛫 爬升 [空格]",
    secondaryActionLabel: "油门增推 [F]",
    accent: "#0ea5e9",
  },
  {
    id: "helicopter",
    category: "aviation",
    name: "乘坐直升机 · 城市低空观光",
    emoji: "🚁",
    tagline: "垂直起降双发观光直升机，旋翼气流特效，自由悬停穿梭摩天楼群",
    actionLabel: "⬆️ 垂直拉升 [空格]",
    secondaryActionLabel: "🔥 悬停俯冲特技 [F]",
    accent: "#ef4444",
  },
  {
    id: "flying_car",
    category: "aviation",
    name: "飞行汽车 eVTOL · 陆空两栖",
    emoji: "🛸",
    tagline: "四旋翼青光脉冲智能飞行汽车，一键垂直起飞跨越堵车高架",
    actionLabel: "🚀 垂直爬升 [空格]",
    secondaryActionLabel: "⚡ 脉冲加速 [F]",
    accent: "#06b6d4",
  },
  {
    id: "drone",
    category: "aviation",
    name: "放飞无人机 · 3D 航拍视角",
    emoji: "🎮",
    tagline: "起飞四旋翼航拍无人机自由盘旋，支持高空航拍镜头与闪光打卡",
    actionLabel: "📸 航拍打卡 [F]",
    secondaryActionLabel: "短时加速",
    accent: "#8b5cf6",
  },
  {
    id: "hot_air_balloon",
    category: "aviation",
    name: "湾区观光热气球 · 云海飘浮",
    emoji: "🎈",
    tagline: "乘坐巨型红金彩条热气球吊篮，点火拉升零抖动俯瞰湾区日出云海",
    actionLabel: "🔥 点火拉升 [空格]",
    secondaryActionLabel: "📸 云端打卡 [F]",
    accent: "#f97316",
  },
  {
    id: "paraglider",
    category: "aviation",
    name: "大鹏海岸滑翔伞 · 乘风翱翔",
    emoji: "🪂",
    tagline: "展开彩色拱形滑翔伞翼从海崖起飞，乘上升气流俯瞰玻璃海与海岸公路",
    actionLabel: "⬆️ 乘气流爬升 [空格]",
    secondaryActionLabel: "🌀 螺旋特技 [F]",
    accent: "#06b6d4",
  },
  // Street Action & Surfing (3)
  {
    id: "skateboard",
    category: "action",
    name: "街头滑板 · 豚跳尖翻",
    emoji: "🛹",
    tagline: "脚踏 3D 枫木长板疾速刷街，豚跳尖翻触发金色落地火花特效",
    actionLabel: "⚡ 豚跳尖翻 [空格]",
    secondaryActionLabel: "🔥 极速冲刺 [F]",
    accent: "#f97316",
  },
  {
    id: "roller_skates",
    category: "action",
    name: "霓虹轮滑 · 花式疾行",
    emoji: "🛼",
    tagline: "双脚霓虹流光单排轮滑鞋，360° 旋转绽放霓虹粒子拖尾",
    actionLabel: "🌀 360° 旋转 [空格]",
    secondaryActionLabel: "✨ 霓虹加速 [F]",
    accent: "#ec4899",
  },
  {
    id: "surfing",
    category: "action",
    name: "海滨冲浪 · 浪尖腾空",
    emoji: "🏄",
    tagline: "大梅沙真实海岸 3D 卷浪切浪，浪尖腾空激起爆裂浪花特效",
    actionLabel: "🌊 浪尖腾空 [空格]",
    secondaryActionLabel: "💦 贴浪切水 [F]",
    accent: "#0284c7",
  },
  {
    id: "kayak",
    category: "action",
    name: "深圳湾皮划艇 · 破浪划桨",
    emoji: "🛶",
    tagline: "驾驶流线型 3D 海洋皮划艇在碧蓝海面挥桨冲刺，偶遇白鹭浮标打卡",
    actionLabel: "🛶 双桨冲刺 [空格]",
    secondaryActionLabel: "🌊 激流回旋 [F]",
    accent: "#0891b2",
  },
  {
    id: "coastal_cycling",
    category: "action",
    name: "环海绿道公路骑行 · 破风竞速",
    emoji: "🚴",
    tagline: "骑上 3D 碳纤维公路车在滨海绿道高速破风，摇车冲刺与抬车头特技",
    actionLabel: "🚴 摇车破风 [空格]",
    secondaryActionLabel: "⚡ 抬车头特技 [F]",
    accent: "#16a34a",
  },
  {
    id: "skiing",
    category: "action",
    name: "高山粉雪滑雪 · 飞台大跳台",
    emoji: "⛷️",
    tagline: "脚踏双板在 3D 粉雪赛道回转旗门高速滑降，飞台 360° 腾空激起雪浪",
    actionLabel: "⛷️ 飞台大跳台 [空格]",
    secondaryActionLabel: "❄️ 极速速降 [F]",
    accent: "#38bdf8",
  },
  // Ball Sports (4)
  {
    id: "basketball",
    category: "sports",
    name: "街头篮球 · 3D 三分投篮",
    emoji: "🏀",
    tagline: "步入 3D 户外半场篮球场，真实抛物线跳投三分与烈焰暴扣特效",
    actionLabel: "🏀 跳投三分 [空格]",
    secondaryActionLabel: "🔥 烈焰暴扣 [F]",
    accent: "#ea580c",
  },
  {
    id: "football",
    category: "sports",
    name: "绿茵足球 · 点球弧线破门",
    emoji: "⚽",
    tagline: "3D 绿茵球门与动态扑救门将，香蕉弧线球与倒挂金钩轰破死角",
    actionLabel: "⚽ 弧线射门 [空格]",
    secondaryActionLabel: "⚡ 倒挂金钩 [F]",
    accent: "#16a34a",
  },
  {
    id: "pingpong",
    category: "sports",
    name: "乒乓球 · 3D 桌面爆冲对拉",
    emoji: "🏓",
    tagline: "国球标准蓝台实时对拉，正手爆冲与弧圈旋球火花四溅",
    actionLabel: "🏓 暴冲扣杀 [空格]",
    secondaryActionLabel: "🌀 弧圈旋球 [F]",
    accent: "#2563eb",
  },
  {
    id: "badminton",
    category: "sports",
    name: "羽毛球 · 3D 跳起扣杀",
    emoji: "🏸",
    tagline: "3D 翠绿羽毛球场隔网拉吊，起跳劈杀与网前放小球光效",
    actionLabel: "🏸 跳起杀球 [空格]",
    secondaryActionLabel: "🎯 网前小球 [F]",
    accent: "#10b981",
  },
  // Outdoor Wilderness (5)
  {
    id: "camping",
    category: "outdoor",
    name: "户外露营 · 篝火烧烤与星空",
    emoji: "🏕️",
    tagline: "3D 奢华三角天幕帐篷与跃动篝火火星，烤串回血并放飞金色孔明灯",
    actionLabel: "🔥 添柴烤串 [空格]",
    secondaryActionLabel: "🏮 放飞孔明灯 [F]",
    accent: "#d97706",
  },
  {
    id: "wild_fishing",
    category: "outdoor",
    name: "户外野钓 · 溪畔跃鱼甩竿",
    emoji: "🎣",
    tagline: "山野水岸木栈道抛竿垂钓，3D 金色大鱼跃水与水花飞溅赚赏金",
    actionLabel: "🎣 抛竿/提竿 [空格]",
    secondaryActionLabel: "🍤 打窝诱鱼 [F]",
    accent: "#0891b2",
  },
  {
    id: "wild_hiking",
    category: "outdoor",
    name: "户外爬山 · 登顶云海日出",
    emoji: "🏔️",
    tagline: "沿 3D 登山石阶一路冲顶观景亭，触发金色日出佛光特效",
    actionLabel: "🥾 冲刺登顶 [空格]",
    secondaryActionLabel: "🌅 山顶打卡 [F]",
    accent: "#15803d",
  },
  {
    id: "expedition",
    category: "outdoor",
    name: "湾区远行 · 跨城背包徒步",
    emoji: "🎒",
    tagline: "背上行囊开启跨城远行打卡，燃放信号弹点亮里程碑赚旅途赏金",
    actionLabel: "🧭 徒步推进 [空格]",
    secondaryActionLabel: "🎆 信号弹休整 [F]",
    accent: "#7c3aed",
  },
  {
    id: "hunting",
    category: "outdoor",
    name: "户外狩猎 · 3D 丛林拉弓射箭",
    emoji: "🏹",
    tagline: "瞄准丛林移动野猪与梅花鹿靶标，发射发光 3D 箭矢命中爆星",
    actionLabel: "🏹 拉弓射箭 [空格]",
    secondaryActionLabel: "🔍 鹰眼锁定 [F]",
    accent: "#b45309",
  },
  {
    id: "beach_concert",
    category: "outdoor",
    name: "海滨篝火音乐节 · 霓虹舞台",
    emoji: "🎸",
    tagline: "滨海露营霓虹音浪舞台与跃动均衡器灯柱，弹唱粤语金曲引爆荧光海",
    actionLabel: "🎸 弹唱金曲 [空格]",
    secondaryActionLabel: "🎆 荧光棒合唱 [F]",
    accent: "#db2777",
  },
  {
    id: "scuba_diving",
    category: "outdoor",
    name: "大鹏珊瑚礁深海潜水 · 海龟共游",
    emoji: "🤿",
    tagline: "潜入 3D 碧蓝海底珊瑚礁秘境，伴随上升气泡流与 3D 巨型海龟水下摄影",
    actionLabel: "🤿 深潜探礁 [空格]",
    secondaryActionLabel: "📸 水下拍海龟 [F]",
    accent: "#0284c7",
  },
];

export interface AviationSportSnapshot {
  mode: AviationSportMode;
  altitudeM: number;
  speedKmh: number;
  score: number;
  aiScore?: number;
  combo: number;
  flightPosition?: { x: number; z: number; yaw: number };
  droneCameraActive: boolean;
  droneTelemetry?: {
    altM: number;
    distM: number;
    speedKmh: number;
    hSpeedMps: number;
    vSpeedMps: number;
    headingDeg: number;
    pitchDeg: number;
    rollDeg: number;
    gimbalPitchDeg: number;
    batteryPct: number;
    batteryVolts: number;
    remainMin: number;
    satellites: number;
    signalBars: number;
    signalDbm: number;
    flightMode: "N-MODE" | "S-MODE" | "RTH";
    flightTimeSec: number;
    stickL: { x: number; y: number };
    stickR: { x: number; y: number };
    relX: number;
    relZ: number;
    droneYaw: number;
  };
  airlinerModel?: "b787" | "a350" | "a380";
  lastEventText: string;
}

export interface AviationSportUpdateResult {
  overridePlayerPos?: { x: number; y: number; z: number; yaw: number };
  droneCamPos?: { x: number; y: number; z: number; lookX: number; lookY: number; lookZ: number };
  sportsPose?: "none" | "bball_dribble" | "bball_shoot" | "bball_dunk" | "football_kick" | "football_bicycle" | "pp_ready" | "pp_swing" | "badm_ready" | "badm_smash" | "fishing_hold" | "fishing_cast" | "archery_draw" | "guitar_play" | "hiking_pole" | "camp_roast";
  /** Normalized 0..1 progress of the current active sports swing/shot/kick for phase-locked 2-bone IK. */
  sportsActionT?: number;
  toast?: string;
  rewardMood?: number;
  rewardYuan?: number;
}

export interface SportRigState {
  mode: AviationSportMode;
  speedMps: number;
  roll: number;
  crankAngle: number;
  strideZ: number;
  paddle: THREE.Object3D | null;
  skiPoles: readonly THREE.Object3D[];
  trickTimer: number;
  elapsed: number;
}

export interface AviationAndSportsSystem {
  start(
    mode: Exclude<AviationSportMode, "none">,
    origin: { x: number; y?: number; z: number },
  ): { spawnX: number; spawnZ: number; toast: string };
  stop(): { returnX: number; returnZ: number; returnFloorY?: number; toast: string; landedAtFlightPos?: boolean } | null;
  triggerAction(): { toast: string; scored?: boolean; rewardYuan?: number; rewardMood?: number; restoreEnergy?: boolean };
  triggerSecondaryAction(): { toast: string; scored?: boolean; rewardYuan?: number; rewardMood?: number; restoreEnergy?: boolean };
  triggerDescend(): { toast: string };
  toggleDroneCamera(): { active: boolean; toast: string };
  returnDroneHome?(): { active: boolean; toast: string };
  cycleAirlinerModel?(): { model: "b787" | "a350" | "a380"; toast: string };
  /** Returns the rigid child seatSocket (Ferris-Wheel-grade motion binding, ZERO 1-frame jitter!). */
  getMountSeatSocket(): THREE.Object3D | null;
  /** Returns live sport rig telemetry (crank angle, paddle, ski poles, stride) for real-time 2-bone IK binding. */
  getSportRigState?(): SportRigState;
  update(
    dt: number,
    playerPos: { x: number; z: number },
    actorGroup: THREE.Object3D | null | undefined,
    input: { moveX: number; moveZ: number; ascend: boolean; descend: boolean; camYaw: number; yawInput?: number; allowHighDetail?: boolean },
  ): AviationSportUpdateResult;
  snapshot(): AviationSportSnapshot;
  dispose(): void;
}

interface VfxParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
}

export function createAviationAndSportsSystem(
  scene: THREE.Scene,
  groundHeightAt: (x: number, z: number) => number,
  castBuildingRay?: (origin: THREE.Vector3, direction: THREE.Vector3, distance: number) => number | null,
  castSurfaceObstacleRay?: (
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    distance: number,
    radius?: number,
  ) => { toi: number; normal: { x: number; y: number; z: number } } | null,
  physics?: PhysicsWorld,
): AviationAndSportsSystem {
  const root = new THREE.Group();
  root.name = "world2-aviation-and-sports";
  scene.add(root);

  let mode: AviationSportMode = "none";
  let elapsed = 0;
  let score = 0;
  let aiScore = 0;
  let combo = 0;
  let lastEventText = "";
  let droneCameraActive = false;
  let droneRthActive = false;
  let droneFlightSec = 0;
  let droneBatteryPct = 100;
  let droneVSpeedMps = 0;
  let dronePitchDeg = 0;
  let droneRollDeg = 0;
  let droneStickLX = 0;
  let droneStickLY = 0;
  let droneStickRX = 0;
  let droneStickRY = 0;
  let airlinerModel: "b787" | "a350" | "a380" = "b787";
  let boostTimer = 0;
  let baitBonus = false;
  let eagleEyeTimer = 0;
  let hikeStepPct = 0;
  let trekKm = 0;

  // Shared kinematic state (zero per-frame allocations)
  const craftPos = new THREE.Vector3();
  const droneNextPosition = new THREE.Vector3();
  const droneTravelDirection = new THREE.Vector3();
  const down = new THREE.Vector3(0, -1, 0);
  let craftYaw = 0;
  let craftSpeedMps = 0;
  const helicopterVelocity = new THREE.Vector2();
  let helicopterClimbMps = 0;
  let flightTurnRate = 0;
  let flightPitch = 0;
  let flightRoll = 0;
  let craftAltOffset = 0;
  let trickTimer = 0;
  let trickType: "none" | "ollie" | "spin" | "surf_air" = "none";
  const returnAnchor = { x: 0, z: 0 };
  const courtAnchor = { x: 0, y: 0, z: 0 };

  // ---------------------------------------------------------------------------
  // 0. Pooled 3D Visual FX Engine (48 particles + expanding shockwave/splash ring)
  // ---------------------------------------------------------------------------
  const vfxGroup = new THREE.Group();
  root.add(vfxGroup);
  const vfxGeo = new THREE.OctahedronGeometry(0.16, 0);
  const vfxPool: VfxParticle[] = [];
  for (let i = 0; i < 48; i++) {
    const m = new THREE.Mesh(
      vfxGeo,
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.9 }),
    );
    m.visible = false;
    vfxGroup.add(m);
    vfxPool.push({ mesh: m, vel: new THREE.Vector3(), life: 0, maxLife: 0.8, gravity: 7.5 });
  }
  let vfxCursor = 0;

  const vfxRing = new THREE.Mesh(
    new THREE.RingGeometry(0.5, 0.95, 28),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0, side: THREE.DoubleSide }),
  );
  vfxRing.rotation.x = -Math.PI / 2;
  vfxRing.visible = false;
  vfxGroup.add(vfxRing);
  let vfxRingT = -1;

  const spawnVfxBurst = (
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count = 14,
    speed = 5.5,
    gravity = 7.5,
    ringColor?: number,
  ) => {
    for (let i = 0; i < count; i++) {
      const p = vfxPool[vfxCursor]!;
      vfxCursor = (vfxCursor + 1) % vfxPool.length;
      p.mesh.position.set(x, y, z);
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.45 + Math.random() * 0.75);
      p.vel.set(Math.cos(ang) * spd, speed * (0.4 + Math.random() * 0.85), Math.sin(ang) * spd);
      p.maxLife = 0.55 + Math.random() * 0.45;
      p.life = p.maxLife;
      p.gravity = gravity;
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(colorHex);
      mat.opacity = 0.95;
      p.mesh.scale.setScalar(0.8 + Math.random() * 0.7);
      p.mesh.visible = true;
    }
    if (ringColor !== undefined) {
      vfxRing.position.set(x, y + 0.08, z);
      (vfxRing.material as THREE.MeshBasicMaterial).color.setHex(ringColor);
      vfxRing.visible = true;
      vfxRingT = 0;
    }
  };

  // ---------------------------------------------------------------------------
  // 1. ✈️ Commercial Airliner (Jetliner)
  // ---------------------------------------------------------------------------
  const airplaneGroup = new THREE.Group();
  airplaneGroup.visible = false;
  root.add(airplaneGroup);
  const bodyWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.45, roughness: 0.22 });
  const accentBlue = new THREE.MeshStandardMaterial({ color: 0x0284c7, metalness: 0.5, roughness: 0.25 });
  const darkGlass = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.85, roughness: 0.12 });
  const engineMetal = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.78, roughness: 0.28 });

  const fuselage = new THREE.Mesh(new THREE.LatheGeometry([
    [0.02, -13], [0.32, -12.4], [0.72, -11], [1.18, -9], [1.48, -6],
    [1.54, 7], [1.48, 8.6], [1.22, 10.2], [0.81, 11.6], [0.39, 12.5], [0.02, 12.9],
  ].map(([r, z]) => new THREE.Vector2(r, z)), 64), bodyWhite);
  fuselage.rotation.x = Math.PI / 2;
  const airfoil = (outline: readonly (readonly [number, number])[], depth: number, paint: THREE.Material) => {
    const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 3 });
    geometry.rotateX(-Math.PI / 2);
    return new THREE.Mesh(geometry, paint);
  };
  const wing = airfoil([[-10.4, -3.8], [-10.4, -5.15], [-1.4, -2.4], [1.4, -2.4], [10.4, -5.15], [10.4, -3.8], [1.4, 2.8], [-1.4, 2.8]], 0.18, bodyWhite);
  wing.position.y = -0.62;
  const stabilizer = airfoil([[-4.3, -10.6], [-4.3, -11.7], [4.3, -11.7], [4.3, -10.6], [0, -8.5]], 0.12, bodyWhite);
  stabilizer.position.y = 0.23;
  const fin = airfoil([[0.2, -8.5], [3.7, -11.1], [3.7, -12], [0.2, -12.3]], 0.17, accentBlue);
  fin.rotation.z = Math.PI / 2;
  const windowGeometry = new THREE.SphereGeometry(1, 16, 12);
  for (const side of [-1, 1]) {
    const cockpit = new THREE.Mesh(windowGeometry, darkGlass);
    cockpit.scale.set(0.96, 0.34, 0.92);
    cockpit.rotation.set(-0.27, side * 0.27, side * -0.32);
    cockpit.position.set(side * 0.55, 0.84, 10.25);
    airplaneGroup.add(cockpit);
    const windows = new THREE.InstancedMesh(windowGeometry, darkGlass, 19);
    const window = new THREE.Object3D();
    window.scale.set(0.07, 0.165, 0.12);
    for (let index = 0; index < windows.count; index++) {
      window.position.set(side * 1.49, 0.29, -6 + index * 0.69);
      window.updateMatrix();
      windows.setMatrixAt(index, window.matrix);
    }
    airplaneGroup.add(windows);

    const pod = new THREE.Mesh(new THREE.LatheGeometry([
      [0, -1.55], [0.39, -1.52], [0.68, -1.0], [0.80, 0.62],
      [0.76, 1.24], [0.66, 1.43], [0.56, 1.4], [0.54, 1.03], [0, 1.03],
    ].map(([r, z]) => new THREE.Vector2(r, z)), 40), engineMetal);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(side * 4.35, -1.16, -0.1);
    const fan = new THREE.Mesh(new THREE.CircleGeometry(0.54, 32), darkGlass);
    fan.position.set(pod.position.x, pod.position.y, 0.95);
    airplaneGroup.add(pod, fan);
  }
  const navRed = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  navRed.position.set(-10.37, -0.48, -4.02);
  const navGreen = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
  navGreen.position.set(10.37, -0.48, -4.02);
  const airplaneSeatSocket = new THREE.Object3D();
  airplaneSeatSocket.position.set(-0.43, -0.6, 8.22);
  airplaneGroup.add(fuselage, wing, stabilizer, fin, navRed, navGreen, airplaneSeatSocket);

  // ---------------------------------------------------------------------------
  // 2. 🚁 Sightseeing Helicopter
  // ---------------------------------------------------------------------------
  let helicopterCeiling = 220;
  let helicopterSkidOffset = -0.10;
  let helicopterRoofContact: number | undefined;
  const heliGroup = new THREE.Group();
  heliGroup.visible = false;
  root.add(heliGroup);
  const heliRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.42, roughness: 0.28 });
  const heliCabin = new THREE.Mesh(new THREE.SphereGeometry(1.65, 48, 32), heliRed);
  heliCabin.scale.set(0.95, 0.82, 1.55);
  heliCabin.position.set(0, 1.5, 0.4);
  const heliCanopy = new THREE.Mesh(
    new THREE.SphereGeometry(1.5, 48, 32),
    new THREE.MeshStandardMaterial({ color: 0x172b3d, metalness: 0.55, roughness: 0.18 }),
  );
  heliCanopy.scale.set(0.92, 0.74, 1.15);
  heliCanopy.position.set(0, 1.65, 1.15);
  const tailBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.42, 5.2, 32), heliRed);
  tailBoom.rotation.x = Math.PI / 2;
  tailBoom.position.set(0, 1.65, -3.8);
  const heliSkids = new THREE.Group();
  for (const sx of [-1.15, 1.15]) {
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.2, 8), engineMetal);
    skid.rotation.x = Math.PI / 2;
    skid.position.set(sx, 0.16, 0.4);
    heliSkids.add(skid);
  }
  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 3.05, 0.2);
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.35 });
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.06, 0.28), bladeMat);
  const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 8.6), bladeMat);
  const rotorDisc = new THREE.Mesh(
    new THREE.RingGeometry(1.2, 4.3, 28),
    new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.22, side: THREE.DoubleSide }),
  );
  rotorDisc.rotation.x = -Math.PI / 2;
  mainRotor.add(b1, b2, rotorDisc);
  const tailRotor = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.5, 0.16), bladeMat);
  tailRotor.position.set(0.32, 1.72, -6.2);
  const heliSeatSocket = new THREE.Object3D();
  heliSeatSocket.position.set(-0.44, 0.52, 0.91);
  heliGroup.add(heliCabin, heliCanopy, tailBoom, heliSkids, mainRotor, tailRotor, heliSeatSocket);

  // ---------------------------------------------------------------------------
  // 3. 🛸 eVTOL Flying Car (Sculpted XPeng X2 / AeroHT Clearcoat PBR Airframe)
  // ---------------------------------------------------------------------------
  const evtolGroup = new THREE.Group();
  evtolGroup.visible = false;
  root.add(evtolGroup);

  // Bespoke XPeng AeroHT (小鹏汇天) Champagne-Titanium & Obsidian Land-Air Hypercar
  // Completely distinct from street sedans: sculpted wedge hypercar + 4 rolling aero turbine wheels
  // + obsidian fighter-jet canopy + cyan LED visor + 4 foldable carbon-fiber overhead coaxial rotor arms!
  const evPaintMat = new THREE.MeshPhysicalMaterial({
    color: 0xd6cfc2, // champagne-titanium metallic silver
    roughness: 0.16,
    metalness: 0.72,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const evCarbonMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.30,
    metalness: 0.45,
    clearcoat: 0.5,
  });
  const evGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b192c,
    roughness: 0.06,
    metalness: 0.35,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.90,
  });
  const evCyanMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const evTailMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });

  // Sculpted low-slung hypercar wedge body (side profile extruded laterally with smooth bevels)
  const hullProfile = new THREE.Shape();
  hullProfile.moveTo(2.45, 0.46); // razor-low aero nose (+Z forward)
  hullProfile.quadraticCurveTo(2.22, 0.84, 1.35, 0.94); // sculpted hood
  hullProfile.quadraticCurveTo(0.35, 1.02, -1.25, 1.06); // sleek hypercar shoulder line
  hullProfile.quadraticCurveTo(-2.15, 1.06, -2.42, 0.78); // fastback ducktail
  hullProfile.lineTo(-2.32, 0.34); // rear diffuser exit
  hullProfile.lineTo(2.20, 0.30); // flat underbody tray
  hullProfile.quadraticCurveTo(2.42, 0.34, 2.45, 0.46);
  const hullGeo = new THREE.ExtrudeGeometry(hullProfile, {
    depth: 1.56,
    bevelEnabled: true,
    bevelThickness: 0.24,
    bevelSize: 0.14,
    bevelSegments: 7,
    curveSegments: 24,
  });
  hullGeo.center();
  hullGeo.rotateY(-Math.PI / 2);
  const evBody = new THREE.Mesh(hullGeo, evPaintMat);
  evBody.position.set(0, 0.70, 0.0);

  // Obsidian carbon-fiber front splitter, side aero skirts & rear diffuser
  const evSkirt = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.14, 4.45), evCarbonMat);
  evSkirt.position.set(0, 0.28, -0.02);
  const evDiffuser = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.28, 0.32), evCarbonMat);
  evDiffuser.position.set(0, 0.42, -2.35);

  // Teardrop obsidian panoramic canopy dome (sleek fighter-jet profile, completely distinct from sedans!)
  const canopyGeo = new THREE.SphereGeometry(1, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.5);
  canopyGeo.scale(0.84, 0.62, 1.72);
  const evCanopy = new THREE.Mesh(canopyGeo, evGlassMat);
  evCanopy.position.set(0, 0.92, -0.10);

  // Low-profile carbon roof rotor housing pod + glowing cyan side light blades
  const evRoofPod = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.12, 1.64), evCarbonMat);
  evRoofPod.position.set(0, 1.48, -0.12);
  const evRoofCyan = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.03, 1.56), evCyanMat);
  evRoofCyan.position.set(0, 1.50, -0.12);

  // Signature wraparound cyan nose LED visor & crimson rear lightblade
  const frontLed = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 1.58, 6, 12), evCyanMat);
  frontLed.rotation.z = Math.PI / 2;
  frontLed.position.set(0, 0.58, 2.44);
  const rearLed = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 1.62, 6, 12), evTailMat);
  rearLed.rotation.z = Math.PI / 2;
  rearLed.position.set(0, 0.84, -2.44);

  // 4 sculpted futuristic aero turbine wheels (rolling smoothly on land!)
  const evWheels: THREE.Object3D[] = [];
  const evTireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 22);
  evTireGeo.rotateZ(Math.PI / 2);
  const evRimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.30, 16);
  evRimGeo.rotateZ(Math.PI / 2);
  const evRimRingGeo = new THREE.TorusGeometry(0.22, 0.016, 8, 20);
  evRimRingGeo.rotateY(Math.PI / 2);
  for (const [wx, wz] of [[-0.96, 1.46], [0.96, 1.46], [-0.96, -1.44], [0.96, -1.44]] as const) {
    const wg = new THREE.Group();
    wg.position.set(wx, 0.36, wz);
    const tire = new THREE.Mesh(evTireGeo, bladeMat);
    const rim = new THREE.Mesh(evRimGeo, engineMetal);
    const cyanAccent = new THREE.Mesh(evRimRingGeo, evCyanMat);
    cyanAccent.position.x = Math.sign(wx) * 0.15;
    wg.add(tire, rim, cyanAccent);
    evtolGroup.add(wg);
    evWheels.push(wg);
  }

  // 4 foldable carbon-fiber overhead rotor arms + coaxial twin blades + red/green nav LEDs + blur discs
  const evRotors: THREE.Object3D[] = [];
  const evFoldArms: Array<{ pivot: THREE.Group; foldedY: number; deployedY: number; blurDisc: THREE.Mesh }> = [];
  const evArmDefs: Array<{ sx: number; sz: number; foldedY: number; deployedY: number }> = [
    { sx: -1, sz: 1, foldedY: Math.PI * 0.5, deployedY: 0.48 },
    { sx: 1, sz: 1, foldedY: -Math.PI * 0.5, deployedY: -0.48 },
    { sx: -1, sz: -1, foldedY: -Math.PI * 0.5, deployedY: -0.48 },
    { sx: 1, sz: -1, foldedY: Math.PI * 0.5, deployedY: 0.48 },
  ];
  for (const cfg of evArmDefs) {
    const pivot = new THREE.Group();
    pivot.position.set(cfg.sx * 0.50, 1.50, cfg.sz * 0.56);
    pivot.rotation.y = cfg.foldedY;
    const boom = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.085, 0.14), evCarbonMat);
    boom.position.set(cfg.sx * 0.96, 0.12, 0);
    boom.rotation.z = cfg.sx * 0.11;
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.40, 16), evCarbonMat);
    motor.position.set(cfg.sx * 1.88, 0.24, 0);
    const navRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.12, 0.018, 8, 18),
      new THREE.MeshBasicMaterial({ color: cfg.sx > 0 ? 0x22c55e : 0xef4444 }),
    );
    navRing.rotation.x = Math.PI / 2;
    navRing.position.set(cfg.sx * 1.88, 0.34, 0);
    const rotorHub = new THREE.Group();
    rotorHub.position.set(cfg.sx * 1.88, 0.45, 0);
    const bladeA = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.018, 0.10), evCarbonMat);
    const bladeB = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.018, 1.82), evCarbonMat);
    bladeB.position.y = -0.065;
    const blurDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.94, 24),
      new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false }),
    );
    blurDisc.rotation.x = -Math.PI / 2;
    blurDisc.position.y = 0.01;
    blurDisc.visible = false;
    rotorHub.add(bladeA, bladeB, blurDisc);
    pivot.add(boom, motor, navRing, rotorHub);
    evtolGroup.add(pivot);
    evRotors.push(rotorHub);
    evFoldArms.push({ pivot, foldedY: cfg.foldedY, deployedY: cfg.deployedY, blurDisc });
  }
  const evtolSeatSocket = new THREE.Object3D();
  evtolSeatSocket.position.set(0, 0.56, 0.05);
  evtolGroup.add(evBody, evSkirt, evDiffuser, evCanopy, evRoofPod, evRoofCyan, frontLed, rearLed, evtolSeatSocket);

  // ---------------------------------------------------------------------------
  // 4. 🎮 Quadcopter Camera Drone (DJI Mavic style)
  // ---------------------------------------------------------------------------
  const droneGroup = new THREE.Group();
  droneGroup.visible = false;
  root.add(droneGroup);
  const droneCore = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), engineMetal);
  droneCore.scale.set(0.34, 0.15, 0.51);
  const battery = new THREE.Mesh(new THREE.CapsuleGeometry(0.128, 0.36, 8, 24), bladeMat);
  battery.rotation.x = Math.PI / 2;
  battery.position.set(0, 0.043, -0.11);
  const droneGimbal = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), darkGlass);
  droneGimbal.position.set(0, -0.12, 0.38);
  const droneProps: THREE.Object3D[] = [];
  for (const [dx, dz, col] of [[-0.62, 0.52, 0x22c55e], [0.62, 0.52, 0x22c55e], [-0.62, -0.52, 0xef4444], [0.62, -0.52, 0xef4444]] as const) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.06, 0.08), bladeMat);
    arm.position.set(dx * 0.55, 0, dz * 0.55);
    arm.rotation.y = Math.atan2(dx, dz);
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.025, 0.07), bodyWhite);
    p.position.set(dx, 0.09, dz);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 6), new THREE.MeshBasicMaterial({ color: col }));
    led.position.set(dx, -0.05, dz);
    droneGroup.add(arm, p, led);
    droneProps.push(p);
  }
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.087, 0.065, 32), darkGlass);
  lens.rotation.x = Math.PI / 2;
  lens.position.set(0, -0.12, 0.525);
  droneGroup.add(droneCore, battery, droneGimbal, lens);

  // 3D Handheld DJI-Style RC Controller held in front of pilot's hands during drone mode
  const droneControllerGroup = new THREE.Group();
  droneControllerGroup.visible = false;
  root.add(droneControllerGroup);
  const rcBodyMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.35 });
  const rcScreenMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const rcBody = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.042, 0.16), rcBodyMat);
  const rcScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.095), rcScreenMat);
  rcScreen.rotation.x = -Math.PI / 2;
  rcScreen.position.set(0, 0.024, 0.01);
  droneControllerGroup.add(rcBody, rcScreen);
  for (const sx of [-0.095, 0.095]) {
    const stickBase = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.012, 12), engineMetal);
    stickBase.position.set(sx, 0.024, 0.02);
    const stickStem = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.032, 8), engineMetal);
    stickStem.position.set(sx, 0.04, 0.02);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.007, 0.11, 6), bladeMat);
    ant.position.set(sx * 0.72, 0.055, -0.078);
    ant.rotation.x = -0.35;
    droneControllerGroup.add(stickBase, stickStem, ant);
  }
  const lastPilotPos = { x: 0, z: 0 };

  const flightVisuals = {
    airplane: { url: "boeing-787.glb", group: airplaneGroup, seat: airplaneSeatSocket },
    airplaneA350: { url: "airbus-a350.glb", group: airplaneGroup, seat: airplaneSeatSocket },
    airplaneA380: { url: "airbus-a380.glb", group: airplaneGroup, seat: airplaneSeatSocket },
    helicopter: { url: "helicopter-lod1.glb", group: heliGroup, seat: heliSeatSocket },
    helicopterDetail: { url: "helicopter-lod0.glb", group: heliGroup, seat: heliSeatSocket },
    evtol: { url: "../graphite-sedan-street.glb", group: evtolGroup, seat: evtolSeatSocket },
    drone: { url: "camera-drone-lod0.glb", group: droneGroup, seat: null },
  };
  type FlightVisual = keyof typeof flightVisuals;
  const pendingFlightVisuals = new Set<FlightVisual>();
  const loadedFlightVisuals = new Map<FlightVisual, THREE.Group>();
  let disposed = false;
  let helicopterDetailRequested = false;
  let heliMainAngle = 0;
  let heliTailAngle = 0;
  let evtolArmDeploy = 0;
  const helicopterRotors: Array<{ main?: THREE.Object3D; tail?: THREE.Object3D }> = [];
  const hdDroneRotors: THREE.Object3D[] = [];
  const hdEvtolRotors: THREE.Object3D[] = [];
  const hdEvtolArms: Array<{ pivot: THREE.Group; foldedY: number; deployedY: number; blurDisc: THREE.Mesh }> = [];

  // Shared radial propeller motion-blur disc material (makes fast-spinning blades look realistic at 60Hz)
  let propBlurTex: THREE.CanvasTexture | null = null;
  const createPropBlurMat = (tint = 0xe2e8f0, opacity = 0.42) => {
    if (!propBlurTex && typeof document !== "undefined") {
      const c = document.createElement("canvas");
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext("2d");
      if (ctx) {
        const cx = 128;
        const cy = 128;
        ctx.clearRect(0, 0, 256, 256);
        // Subtle swept motion-blur disc
        const rg = ctx.createRadialGradient(cx, cy, 12, cx, cy, 124);
        rg.addColorStop(0.0, "rgba(255,255,255,0.02)");
        rg.addColorStop(0.28, "rgba(203,213,225,0.22)");
        rg.addColorStop(0.84, "rgba(226,232,240,0.34)");
        rg.addColorStop(0.95, "rgba(255,255,255,0.58)");
        rg.addColorStop(1.0, "rgba(255,255,255,0.0)");
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(cx, cy, 124, 0, Math.PI * 2);
        ctx.fill();
        // Two soft opposing motion-blur blade streaks
        for (let b = 0; b < 2; b++) {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(b * Math.PI);
          const lg = ctx.createLinearGradient(0, -18, 0, 18);
          lg.addColorStop(0, "rgba(255,255,255,0.0)");
          lg.addColorStop(0.5, "rgba(241,245,249,0.55)");
          lg.addColorStop(1, "rgba(255,255,255,0.0)");
          ctx.fillStyle = lg;
          ctx.beginPath();
          ctx.moveTo(10, -5);
          ctx.lineTo(120, -20);
          ctx.lineTo(120, 20);
          ctx.lineTo(10, 5);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        propBlurTex = new THREE.CanvasTexture(c);
        propBlurTex.colorSpace = THREE.SRGBColorSpace;
      }
    }
    return new THREE.MeshBasicMaterial({
      map: propBlurTex,
      color: tint,
      transparent: true,
      opacity,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
  };

  // Continuous Web Audio flight propulsion synthesizer (drone buzz, helicopter blade-slap, eVTOL hum, jet roar)
  type FlightAudioKind = "drone" | "helicopter" | "flying_car" | "airplane";
  interface FlightAudioRig {
    ctx: AudioContext;
    kind: FlightAudioKind;
    master: GainNode;
    osc1: OscillatorNode;
    osc2: OscillatorNode;
    osc3: OscillatorNode;
    lfo: OscillatorNode;
    lfoGain: GainNode;
    noiseFilter: BiquadFilterNode;
    noiseGain: GainNode;
    noiseSrc: AudioBufferSourceNode;
  }
  let flightAudio: FlightAudioRig | null = null;
  let flightAudioCtx: AudioContext | null = null;

  const stopFlightAudio = () => {
    if (!flightAudio) return;
    const rig = flightAudio;
    flightAudio = null;
    try {
      const now = rig.ctx.currentTime;
      rig.master.gain.cancelScheduledValues(now);
      rig.master.gain.setTargetAtTime(0.0001, now, 0.04);
      window.setTimeout(() => {
        try {
          rig.osc1.stop();
          rig.osc2.stop();
          rig.osc3.stop();
          rig.lfo.stop();
          rig.noiseSrc.stop();
          rig.master.disconnect();
        } catch {
          // ignore already-stopped nodes
        }
      }, 180);
    } catch {
      // ignore audio teardown errors
    }
  };

  const ensureFlightAudio = (kind: FlightAudioKind): FlightAudioRig | null => {
    if (typeof window === "undefined") return null;
    if (flightAudio && flightAudio.kind === kind) {
      if (flightAudio.ctx.state === "suspended") void flightAudio.ctx.resume();
      return flightAudio;
    }
    stopFlightAudio();
    try {
      if (!flightAudioCtx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return null;
        flightAudioCtx = new Ctor();
      }
      const ctx = flightAudioCtx;
      if (ctx.state === "suspended") void ctx.resume();

      const master = ctx.createGain();
      master.gain.setValueAtTime(0.001, ctx.currentTime);
      master.connect(ctx.destination);

      // Loopable 2-second white-noise buffer for blade-slap / prop-wash / jet rush
      const bufLen = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;

      const noiseFilter = ctx.createBiquadFilter();
      const noiseGain = ctx.createGain();
      noiseSrc.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(master);

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const osc3 = ctx.createOscillator();
      const g1 = ctx.createGain();
      const g2 = ctx.createGain();
      const g3 = ctx.createGain();

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = "sine";

      if (kind === "drone") {
        // 4-motor brushless quadcopter harmonic buzz + high-RPM prop-wash
        osc1.type = "sawtooth";
        osc2.type = "triangle";
        osc3.type = "sine";
        osc1.frequency.value = 196;
        osc2.frequency.value = 394;
        osc3.frequency.value = 602;
        g1.gain.value = 0.16;
        g2.gain.value = 0.14;
        g3.gain.value = 0.06;
        noiseFilter.type = "bandpass";
        noiseFilter.frequency.value = 1150;
        noiseFilter.Q.value = 1.4;
        noiseGain.gain.value = 0.22;
        lfo.frequency.value = 26;
        lfoGain.gain.value = 0.03;
      } else if (kind === "helicopter") {
        // Classic Bell-407 rhythmic main-rotor "whup-whup-whup" + turboshaft turbine whine
        osc1.type = "triangle";
        osc2.type = "sine";
        osc3.type = "sawtooth";
        osc1.frequency.value = 54;
        osc2.frequency.value = 108;
        osc3.frequency.value = 490;
        g1.gain.value = 0.28;
        g2.gain.value = 0.12;
        g3.gain.value = 0.04;
        noiseFilter.type = "lowpass";
        noiseFilter.frequency.value = 320;
        noiseFilter.Q.value = 2.2;
        noiseGain.gain.value = 0.55;
        lfo.frequency.value = 13.8;
        lfoGain.gain.value = 0.36;
      } else if (kind === "flying_car") {
        // Refined Shenzhen eVTOL multi-rotor electric hum + clean inverter whine
        osc1.type = "triangle";
        osc2.type = "sine";
        osc3.type = "sine";
        osc1.frequency.value = 142;
        osc2.frequency.value = 284;
        osc3.frequency.value = 680;
        g1.gain.value = 0.22;
        g2.gain.value = 0.14;
        g3.gain.value = 0.05;
        noiseFilter.type = "bandpass";
        noiseFilter.frequency.value = 640;
        noiseFilter.Q.value = 0.9;
        noiseGain.gain.value = 0.20;
        lfo.frequency.value = 18;
        lfoGain.gain.value = 0.05;
      } else {
        // Commercial twin-turbofan jet roar + fan-blade hum
        osc1.type = "sine";
        osc2.type = "triangle";
        osc3.type = "sine";
        osc1.frequency.value = 96;
        osc2.frequency.value = 192;
        osc3.frequency.value = 310;
        g1.gain.value = 0.14;
        g2.gain.value = 0.07;
        g3.gain.value = 0.03;
        noiseFilter.type = "lowpass";
        noiseFilter.frequency.value = 420;
        noiseFilter.Q.value = 0.7;
        noiseGain.gain.value = 0.62;
        lfo.frequency.value = 4.5;
        lfoGain.gain.value = 0.04;
      }

      // Soft lowpass on harmonic oscillators so drone/rotor sounds warm, never harsh
      const toneFilter = ctx.createBiquadFilter();
      toneFilter.type = "lowpass";
      toneFilter.frequency.value = kind === "drone" ? 1350 : kind === "flying_car" ? 1100 : 750;
      osc1.connect(g1);
      osc2.connect(g2);
      osc3.connect(g3);
      g1.connect(toneFilter);
      g2.connect(toneFilter);
      g3.connect(toneFilter);
      toneFilter.connect(master);

      lfo.connect(lfoGain);
      lfoGain.connect(noiseGain.gain);

      osc1.start();
      osc2.start();
      osc3.start();
      lfo.start();
      noiseSrc.start();

      flightAudio = { ctx, kind, master, osc1, osc2, osc3, lfo, lfoGain, noiseFilter, noiseGain, noiseSrc };
      return flightAudio;
    } catch {
      return null;
    }
  };

  const playSportActionSfx = (kind: "lantern" | "campfire" | "ball_hit" | "bow_twang" | "guitar_chord" | "splash" | "whoosh") => {
    if (typeof window === "undefined") return;
    try {
      if (!flightAudioCtx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        flightAudioCtx = new Ctor();
      }
      const ctx = flightAudioCtx;
      if (ctx.state === "suspended") void ctx.resume();
      const now = ctx.currentTime;

      const makeNoiseBurst = (dur: number, filterType: BiquadFilterType, freqStart: number, freqEnd: number, gainPeak: number) => {
        const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const flt = ctx.createBiquadFilter();
        flt.type = filterType;
        flt.frequency.setValueAtTime(freqStart, now);
        flt.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(gainPeak, now + dur * 0.15);
        g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
        src.connect(flt);
        flt.connect(g);
        g.connect(ctx.destination);
        src.start(now);
        src.stop(now + dur + 0.02);
      };

      if (kind === "lantern") {
        // Warm paper-lantern ignition whoosh + gentle rising breeze + soft pentatonic harmonic glow
        makeNoiseBurst(0.85, "bandpass", 280, 720, 0.09);
        for (const [idx, freq] of [392.0, 523.25, 659.25].entries()) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(freq, now + idx * 0.09);
          g.gain.setValueAtTime(0.0008, now + idx * 0.09);
          g.gain.linearRampToValueAtTime(0.04, now + idx * 0.09 + 0.06);
          g.gain.exponentialRampToValueAtTime(0.0005, now + idx * 0.09 + 0.9);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(now + idx * 0.09);
          osc.stop(now + idx * 0.09 + 0.95);
        }
      } else if (kind === "campfire") {
        makeNoiseBurst(0.42, "bandpass", 650, 1400, 0.11);
      } else if (kind === "bow_twang") {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(210, now);
        osc.frequency.exponentialRampToValueAtTime(88, now + 0.24);
        g.gain.setValueAtTime(0.14, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.28);
        makeNoiseBurst(0.22, "highpass", 1800, 900, 0.07);
      } else if (kind === "guitar_chord") {
        for (const [idx, freq] of [196, 246.94, 293.66, 392, 493.88].entries()) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(freq, now + idx * 0.025);
          g.gain.setValueAtTime(0.055, now + idx * 0.025);
          g.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.025 + 0.75);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(now + idx * 0.025);
          osc.stop(now + idx * 0.025 + 0.8);
        }
      } else if (kind === "splash") {
        makeNoiseBurst(0.45, "lowpass", 1600, 320, 0.12);
      } else if (kind === "ball_hit") {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(165, now);
        osc.frequency.exponentialRampToValueAtTime(58, now + 0.11);
        g.gain.setValueAtTime(0.16, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.15);
      } else {
        makeNoiseBurst(0.32, "bandpass", 520, 1280, 0.085);
      }
    } catch {
      // ignore audio errors in headless environments
    }
  };

  // Real 3D glowing Kongming Sky Lanterns rising gently into the sky when released
  const skyLanterns: Array<{ group: THREE.Group; vx: number; vy: number; vz: number; life: number }> = [];
  const spawnSkyLantern = (x: number, y: number, z: number) => {
    const lg = new THREE.Group();
    lg.position.set(x, y, z);
    const paper = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.16, 0.52, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.9, side: THREE.DoubleSide }),
    );
    const topCap = new THREE.Mesh(
      new THREE.CircleGeometry(0.24, 12),
      new THREE.MeshBasicMaterial({ color: 0xf97316, side: THREE.DoubleSide }),
    );
    topCap.rotation.x = -Math.PI / 2;
    topCap.position.y = 0.26;
    const flameCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xfef08a }),
    );
    flameCore.position.y = -0.14;
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.012, 6, 14),
      new THREE.MeshBasicMaterial({ color: 0x451a03 }),
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = -0.26;
    lg.add(paper, topCap, flameCore, rim);
    root.add(lg);
    skyLanterns.push({
      group: lg,
      vx: (Math.random() - 0.5) * 0.7,
      vy: 1.85 + Math.random() * 0.65,
      vz: (Math.random() - 0.5) * 0.7,
      life: 16,
    });
  };

  const updateFlightAudio = (
    kind: FlightAudioKind,
    speedRatio: number,
    climbRatio: number,
    boost: boolean,
    distAtten = 1,
  ) => {
    const rig = ensureFlightAudio(kind);
    if (!rig) return;
    const now = rig.ctx.currentTime;
    const load = Math.min(1.4, Math.max(0, speedRatio) * 0.65 + Math.max(0, climbRatio) * 0.45 + (boost ? 0.35 : 0));
    const descendDrop = climbRatio < -0.1 ? 0.88 : 1.0;
    const pitchMul = (1 + load * 0.32) * descendDrop;

    if (kind === "drone") {
      rig.osc1.frequency.setTargetAtTime(196 * pitchMul, now, 0.06);
      rig.osc2.frequency.setTargetAtTime(394 * pitchMul, now, 0.06);
      rig.osc3.frequency.setTargetAtTime(602 * pitchMul, now, 0.06);
      rig.noiseFilter.frequency.setTargetAtTime(1050 + load * 650, now, 0.06);
      rig.master.gain.setTargetAtTime(Math.min(0.11, (0.055 + load * 0.032) * distAtten), now, 0.07);
    } else if (kind === "helicopter") {
      rig.osc1.frequency.setTargetAtTime(52 * (1 + load * 0.16), now, 0.08);
      rig.osc2.frequency.setTargetAtTime(104 * (1 + load * 0.18), now, 0.08);
      rig.osc3.frequency.setTargetAtTime(480 * (1 + load * 0.24), now, 0.08);
      rig.lfo.frequency.setTargetAtTime(13.5 + load * 3.2, now, 0.08);
      rig.noiseFilter.frequency.setTargetAtTime(280 + load * 190, now, 0.08);
      rig.master.gain.setTargetAtTime(0.12 + load * 0.04, now, 0.08);
    } else if (kind === "flying_car") {
      // Lower-pitched EV drivetrain hum when driving on asphalt (distAtten < 0.5),
      // transitioning smoothly into full multi-rotor eVTOL tone when airborne.
      const groundPitch = distAtten < 0.5 ? 0.58 : 1.0;
      rig.osc1.frequency.setTargetAtTime(142 * pitchMul * groundPitch, now, 0.07);
      rig.osc2.frequency.setTargetAtTime(284 * pitchMul * groundPitch, now, 0.07);
      rig.osc3.frequency.setTargetAtTime(680 * pitchMul * (distAtten < 0.5 ? 0.52 : 1.0), now, 0.07);
      rig.noiseFilter.frequency.setTargetAtTime((distAtten < 0.5 ? 320 : 580) + load * 420, now, 0.07);
      rig.master.gain.setTargetAtTime((0.085 + load * 0.035) * Math.min(1, Math.max(0.15, distAtten)), now, 0.08);
    } else {
      rig.osc1.frequency.setTargetAtTime(92 * (1 + load * 0.28), now, 0.1);
      rig.osc2.frequency.setTargetAtTime(184 * (1 + load * 0.28), now, 0.1);
      rig.noiseFilter.frequency.setTargetAtTime(340 + load * 380, now, 0.1);
      rig.master.gain.setTargetAtTime(0.095 + load * 0.045, now, 0.1);
    }
  };

  const disposeFlightVisual = (model: THREE.Group) => {
    const textures = new Set<THREE.Texture>();
    const materials = new Set<THREE.Material>();
    const geometries = new Set<THREE.BufferGeometry>();
    model.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      geometries.add(object.geometry);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
    });
    for (const material of materials) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
      material.dispose();
    }
    for (const texture of textures) texture.dispose();
    for (const geometry of geometries) geometry.dispose();
    model.removeFromParent();
  };

  const loadFlightVisual = (kind: FlightVisual) => {
    if (typeof window === "undefined" || pendingFlightVisuals.has(kind) || loadedFlightVisuals.has(kind)) return;
    const { url, group, seat } = flightVisuals[kind];
    pendingFlightVisuals.add(kind);
    const assetPath = url.startsWith("../")
      ? `./models/vehicles/${url.slice(3)}`
      : `./models/world/vehicles/flight/${url}`;
    void createGLTFLoader().loadAsync(assetPath).then(({ scene: model }) => {
      if (disposed) {
        disposeFlightVisual(model);
        return;
      }
      if (kind === "airplane" || kind === "airplaneA350" || kind === "airplaneA380") {
        // Real Boeing 787 / Airbus A350 / Airbus A380 GLBs have nose at +X, tail fin at -X:
        // rotate -PI/2 around Y so nose points exact +Z forward, then normalize to realistic scale.
        model.rotation.y = -Math.PI / 2;
        model.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(model);
        const sz = box.getSize(new THREE.Vector3());
        const targetLen = kind === "airplaneA380" ? 34.0 : kind === "airplaneA350" ? 31.0 : 28.5;
        const scale = targetLen / Math.max(1, sz.z);
        model.scale.setScalar(scale);
        model.updateMatrixWorld(true);
        const scaledCenter = new THREE.Box3().setFromObject(model).getCenter(new THREE.Vector3());
        model.position.sub(scaledCenter);
        model.traverse((node) => {
          if (!(node instanceof THREE.Mesh)) return;
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          for (const m of mats) {
            const std = m as THREE.MeshStandardMaterial;
            if (!std || !("roughness" in std)) continue;
            std.roughness = Math.min(std.roughness, 0.28);
            std.metalness = Math.max(std.metalness, 0.22);
            std.needsUpdate = true;
          }
        });
        const expectedKind: FlightVisual =
          airlinerModel === "a350" ? "airplaneA350" : airlinerModel === "a380" ? "airplaneA380" : "airplane";
        model.visible = kind === expectedKind;
      } else if (kind === "helicopter" || kind === "helicopterDetail") {
        const mainObj = model.getObjectByName("main_rotor");
        const tailObj = model.getObjectByName("tail_rotor");
        if (mainObj) {
          const mainDisc = new THREE.Mesh(new THREE.CircleGeometry(4.55, 32), createPropBlurMat(0xe2e8f0, 0.34));
          mainDisc.rotation.x = -Math.PI / 2;
          mainDisc.position.y = 0.04;
          mainObj.add(mainDisc);
        }
        if (tailObj) {
          const tailDisc = new THREE.Mesh(new THREE.CircleGeometry(0.84, 24), createPropBlurMat(0xe2e8f0, 0.36));
          tailDisc.rotation.y = Math.PI / 2;
          tailObj.add(tailDisc);
        }
        helicopterRotors.push({ main: mainObj, tail: tailObj });
        // Align pilot seat socket inside the HD GLB front cockpit seat (head cleanly below roof, feet on pedals)
        heliSeatSocket.position.set(-0.34, 0.54, 0.96);
        // Keep cockpit and door glass translucent for the exterior view.
        model.traverse((node) => {
          if (!(node instanceof THREE.Mesh)) return;
          node.castShadow = false;
          node.receiveShadow = false;
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          for (const m of mats) {
            const name = (m.name || "").toLowerCase();
            const std = m as THREE.MeshStandardMaterial;
            if ("clearcoat" in std) (std as THREE.MeshPhysicalMaterial).clearcoat = 0;
            if (name.includes("glass") || node.name.toLowerCase().includes("glass")) {
              // Alpha blending already provides visibility through the canopy. Transmission
              // would render the surrounding city again into a separate refraction buffer.
              if ("transmission" in std) (std as THREE.MeshPhysicalMaterial).transmission = 0;
              std.transparent = true;
              std.opacity = 0.28;
              std.depthWrite = false;
              std.roughness = 0.08;
              std.metalness = 0.15;
              std.needsUpdate = true;
            }
          }
        });
        batchHelicopterBody(model);
        const skidY = new THREE.Box3().setFromObject(model).min.y;
        if (Number.isFinite(skidY)) helicopterSkidOffset = -skidY;
      } else if (kind === "evtol") {
        // XPeng AeroHT (小鹏汇天) Land-Air Supercar Flying Car:
        // Real 4-wheeled metallic PBR electric coupe + foldable carbon-fiber roof rotor arms & coaxial blades!
        // graphite-sedan-street.glb front points along -X -> rotate +PI/2 so headlights point exact +Z forward.
        model.rotation.y = Math.PI / 2;
        model.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(model);
        const center = box.getCenter(new THREE.Vector3());
        model.position.set(-center.x, -box.min.y, -center.z);
        const roofY = box.max.y - box.min.y - 0.04;

        // Low-profile matte carbon roof rotor housing pod + subtle cyan aero accent
        const podMat = new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.28, metalness: 0.45, clearcoat: 0.7 });
        const armCarbonMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.55 });
        const roofPod = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.14, 1.72), podMat);
        roofPod.position.set(0, roofY + 0.05, -0.06);
        const roofAccent = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.03, 1.66), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
        roofAccent.position.set(0, roofY + 0.08, -0.06);
        evtolGroup.add(roofPod, roofAccent);

        // 4 foldable carbon-fiber rotor arms with coaxial twin blades, green/red aviation nav LEDs & prop-blur discs
        const evtolBlurMat = createPropBlurMat(0xbae6fd, 0.46);
        const armConfigs: Array<{ sx: number; sz: number; foldedY: number; deployedY: number }> = [
          { sx: -1, sz: 1, foldedY: Math.PI * 0.5, deployedY: 0.52 },
          { sx: 1, sz: 1, foldedY: -Math.PI * 0.5, deployedY: -0.52 },
          { sx: -1, sz: -1, foldedY: -Math.PI * 0.5, deployedY: -0.52 },
          { sx: 1, sz: -1, foldedY: Math.PI * 0.5, deployedY: 0.52 },
        ];
        for (const cfg of armConfigs) {
          const pivot = new THREE.Group();
          pivot.position.set(cfg.sx * 0.52, roofY + 0.08, cfg.sz * 0.58);
          pivot.rotation.y = cfg.foldedY;
          // Angled carbon boom extending outward (1.85 m) & slightly upward
          const boom = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.09, 0.14), armCarbonMat);
          boom.position.set(cfg.sx * 0.92, 0.12, 0);
          boom.rotation.z = cfg.sx * 0.12;
          // Vertical electric motor nacelle + aviation nav LED ring (red left / green right)
          const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.42, 16), podMat);
          motor.position.set(cfg.sx * 1.82, 0.24, 0);
          const navRing = new THREE.Mesh(
            new THREE.TorusGeometry(0.12, 0.018, 8, 18),
            new THREE.MeshBasicMaterial({ color: cfg.sx > 0 ? 0x22c55e : 0xef4444 }),
          );
          navRing.rotation.x = Math.PI / 2;
          navRing.position.set(cfg.sx * 1.82, 0.34, 0);
          // Coaxial spinning twin carbon blades + translucent high-speed blur disc
          const rotorHub = new THREE.Group();
          rotorHub.position.set(cfg.sx * 1.82, 0.46, 0);
          const bladeA = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.018, 0.11), armCarbonMat);
          const bladeB = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.018, 1.78), armCarbonMat);
          bladeB.position.y = -0.07;
          const blurDisc = new THREE.Mesh(new THREE.CircleGeometry(0.92, 24), evtolBlurMat.clone());
          blurDisc.rotation.x = -Math.PI / 2;
          blurDisc.position.y = 0.01;
          rotorHub.add(bladeA, bladeB, blurDisc);
          pivot.add(boom, motor, navRing, rotorHub);
          evtolGroup.add(pivot);
          hdEvtolRotors.push(rotorHub);
          hdEvtolArms.push({ pivot, foldedY: cfg.foldedY, deployedY: cfg.deployedY, blurDisc });
        }
      } else {
        model.rotation.y = Math.PI;
        model.position.y = -0.2;
        const droneBlurMat = createPropBlurMat(0xe2e8f0, 0.48);
        for (const name of ["rotor_FL", "rotor_FR", "rotor_RL", "rotor_RR"]) {
          const rotor = model.getObjectByName(name);
          if (rotor) {
            const blurDisc = new THREE.Mesh(new THREE.CircleGeometry(0.22, 24), droneBlurMat);
            blurDisc.rotation.x = -Math.PI / 2;
            blurDisc.position.y = 0.015;
            rotor.add(blurDisc);
            hdDroneRotors.push(rotor);
          }
        }
      }
      for (const child of group.children) {
        if (child === seat || child.name.startsWith("flight-hd-")) continue;
        child.visible = false;
      }
      model.name = `flight-hd-${kind}`;
      group.add(model);
      loadedFlightVisuals.set(kind, model);
    }).catch((error) => {
      console.warn(`[world2] Failed to load ${url}:`, error);
    }).finally(() => pendingFlightVisuals.delete(kind));
  };

  // ---------------------------------------------------------------------------
  // 5. 🛹 Skateboard / 🛼 Roller Skates / 🏄 Surfboard (Zero fake wave tubes!)
  // ---------------------------------------------------------------------------
  const skateGroup = new THREE.Group();
  skateGroup.visible = false;
  root.add(skateGroup);
  const skateSeatSocket = new THREE.Object3D();
  // Unified origin socket at deck ground; full-body sideways surf/skate IK runs in motionBinding.ts
  skateSeatSocket.position.set(0, 0, 0);
  const deckMat = new THREE.MeshPhysicalMaterial({ color: 0xf97316, roughness: 0.22, metalness: 0.12, clearcoat: 0.88 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.92 });
  // Full-size street maple deck (0.26m x 0.86m) clearly elevated at y=0.145m above asphalt
  const skateDeck = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.024, 0.64), deckMat);
  skateDeck.position.y = 0.145;
  const gripTop = new THREE.Mesh(new THREE.BoxGeometry(0.242, 0.006, 0.62), gripMat);
  gripTop.position.y = 0.159;
  for (const dir of [-1, 1] as const) {
    const kick = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.024, 18, 1, false, 0, Math.PI), deckMat);
    kick.rotation.y = dir > 0 ? 0 : Math.PI;
    kick.rotation.x = -dir * 0.30;
    kick.position.set(0, 0.165, dir * 0.32);
    skateGroup.add(kick);
    // Bright polished aluminum truck hanger, baseplate & kingpin axle
    const baseplate = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.018, 0.11), engineMetal);
    baseplate.position.set(0, 0.126, dir * 0.24);
    const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.072, 10), engineMetal);
    hanger.position.set(0, 0.086, dir * 0.24);
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.28, 10), engineMetal);
    axle.rotation.z = Math.PI / 2;
    axle.position.set(0, 0.056, dir * 0.24);
    skateGroup.add(baseplate, hanger, axle);
  }
  const skateWheels: THREE.Object3D[] = [];
  const wheelGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.044, 18);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelHubGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.048, 12);
  wheelHubGeo.rotateZ(Math.PI / 2);
  const wheelMat = new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.25, roughness: 0.25, clearcoat: 0.6 });
  const wheelHubMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.65, roughness: 0.25 });
  for (const [wx, wz] of [[-0.135, 0.24], [0.135, 0.24], [-0.135, -0.24], [0.135, -0.24]] as const) {
    const wg = new THREE.Group();
    wg.position.set(wx, 0.056, wz);
    wg.add(new THREE.Mesh(wheelGeo, wheelMat), new THREE.Mesh(wheelHubGeo, wheelHubMat));
    skateGroup.add(wg);
    skateWheels.push(wg);
  }
  skateGroup.add(skateDeck, gripTop, skateSeatSocket);

  const rollerGroup = new THREE.Group();
  rollerGroup.visible = false;
  root.add(rollerGroup);
  const rollerSeatSocket = new THREE.Object3D();
  // Unified origin socket at ground; left/right feet lock directly inside the two inline skate boots via 2-bone IK
  rollerSeatSocket.position.set(0, 0, 0);
  const neonWheelMat = new THREE.MeshPhysicalMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 0.45, roughness: 0.2, clearcoat: 0.7 });
  const skateBootMat = new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.24, metalness: 0.2, clearcoat: 0.8 });
  const skateStrapMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35 });
  const rollerBoots: THREE.Group[] = [];
  const rollerWheels: THREE.Object3D[] = [];
  const rollerWheelGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.026, 14);
  rollerWheelGeo.rotateZ(Math.PI / 2);
  for (const rx of [-0.095, 0.095]) {
    const bootGrp = new THREE.Group();
    bootGrp.position.set(rx, 0, 0.03);
    // Generous fitted hardshell inline boot enveloping any hero sneaker cleanly (zero clipping)
    const bootShell = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.21, 8, 14), skateBootMat);
    bootShell.rotation.x = Math.PI / 2;
    bootShell.scale.set(1.06, 1.0, 1.04);
    bootShell.position.set(0, 0.155, 0.035);
    const ankleCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.084, 0.19, 14), skateBootMat);
    ankleCuff.position.set(0, 0.235, -0.045);
    const buckle = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.086, 0.034, 14), skateStrapMat);
    buckle.position.set(0, 0.275, -0.045);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.042, 0.36), engineMetal);
    frame.position.set(0, 0.078, 0.01);
    bootGrp.add(bootShell, ankleCuff, buckle, frame);
    for (const wz of [-0.125, -0.042, 0.042, 0.125]) {
      const rw = new THREE.Mesh(rollerWheelGeo, neonWheelMat);
      rw.position.set(0, 0.044, wz + 0.01);
      bootGrp.add(rw);
      rollerWheels.push(rw);
    }
    rollerGroup.add(bootGrp);
    rollerBoots.push(bootGrp);
  }
  rollerGroup.add(rollerSeatSocket);

  const surfGroup = new THREE.Group();
  surfGroup.visible = false;
  root.add(surfGroup);
  const surfSeatSocket = new THREE.Object3D();
  // Unified origin socket at water/board base; sideways surf carving IK locks feet onto the deck
  surfSeatSocket.position.set(0, 0, 0);
  // Sculpted fiberglass shortboard with pointed nose, swallow tail, clearcoat & 3 thruster fins
  const surfShape = new THREE.Shape();
  surfShape.moveTo(0, 1.24); // pointed nose
  surfShape.bezierCurveTo(0.29, 0.88, 0.33, 0.10, 0.25, -0.84);
  surfShape.lineTo(0.15, -1.08);
  surfShape.lineTo(0, -0.98); // swallow tail notch
  surfShape.lineTo(-0.15, -1.08);
  surfShape.lineTo(-0.25, -0.84);
  surfShape.bezierCurveTo(-0.33, 0.10, -0.29, 0.88, 0, 1.24);
  const surfGeo = new THREE.ExtrudeGeometry(surfShape, {
    depth: 0.048,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.02,
    bevelSegments: 4,
    curveSegments: 20,
  });
  surfGeo.rotateX(-Math.PI / 2);
  const surfBoard = new THREE.Mesh(
    surfGeo,
    new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, roughness: 0.12, metalness: 0.08, clearcoat: 1.0, clearcoatRoughness: 0.05 }),
  );
  surfBoard.position.y = 0.09;
  const surfStripe = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.015, 2.08), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 }));
  surfStripe.position.set(0, 0.15, 0.04);
  const finMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35 });
  for (const [fx, fz] of [[0, -0.88], [-0.12, -0.78], [0.12, -0.78]] as const) {
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 4), finMat);
    fin.rotation.x = Math.PI + 0.3;
    fin.scale.set(0.22, 1, 1.3);
    fin.position.set(fx, 0.01, fz);
    surfGroup.add(fin);
  }
  surfGroup.add(surfBoard, surfStripe, surfSeatSocket);

  // Soft feathered radial V-wake & foam spray trailing behind kayak & surfboard (NO hard geometric circle/rectangle!)
  const surfWaveGroup = new THREE.Group();
  surfWaveGroup.visible = false;
  root.add(surfWaveGroup);
  let wakeFoamTex: THREE.CanvasTexture | null = null;
  if (typeof document !== "undefined") {
    const wc = document.createElement("canvas");
    wc.width = 256;
    wc.height = 512;
    const wctx = wc.getContext("2d");
    if (wctx) {
      wctx.clearRect(0, 0, 256, 512);
      const drawPlume = (x0: number, y0: number, x1: number, y1: number, w: number, alpha: number) => {
        const g = wctx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, `rgba(240, 250, 255, ${alpha})`);
        g.addColorStop(0.55, `rgba(215, 242, 255, ${alpha * 0.5})`);
        g.addColorStop(1, "rgba(215, 242, 255, 0)");
        wctx.strokeStyle = g;
        wctx.lineWidth = w;
        wctx.lineCap = "round";
        wctx.beginPath();
        wctx.moveTo(x0, y0);
        wctx.quadraticCurveTo((x0 + x1) * 0.5, (y0 + y1) * 0.48, x1, y1);
        wctx.stroke();
      };
      drawPlume(128, 70, 42, 480, 38, 0.42);
      drawPlume(128, 70, 214, 480, 38, 0.42);
      drawPlume(128, 120, 128, 495, 58, 0.28);
      const rg = wctx.createRadialGradient(128, 110, 10, 128, 120, 96);
      rg.addColorStop(0, "rgba(245, 252, 255, 0.48)");
      rg.addColorStop(0.55, "rgba(220, 244, 255, 0.16)");
      rg.addColorStop(1, "rgba(220, 244, 255, 0)");
      wctx.fillStyle = rg;
      wctx.fillRect(0, 0, 256, 260);
      wakeFoamTex = new THREE.CanvasTexture(wc);
      wakeFoamTex.colorSpace = THREE.SRGBColorSpace;
    }
  }
  const wakeMat = new THREE.MeshBasicMaterial({
    map: wakeFoamTex ?? undefined,
    color: 0xffffff,
    transparent: true,
    opacity: 0.48,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const wakeTail = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5.4), wakeMat);
  wakeTail.rotation.x = -Math.PI / 2;
  wakeTail.position.set(0, 0.035, -1.55);
  surfWaveGroup.add(wakeTail);

  // ---------------------------------------------------------------------------
  // 6. 🏀 Basketball / ⚽ Football / 🏓 Ping-Pong / 🏸 Badminton 3D Courts
  // ---------------------------------------------------------------------------
  const courtGroup = new THREE.Group();
  courtGroup.visible = false;
  root.add(courtGroup);

  const bballGroup = new THREE.Group();
  bballGroup.visible = false;
  courtGroup.add(bballGroup);
  // Portable pro half-court (auto-hidden when standing on a real city park basketball court!)
  const bPortableCourt = new THREE.Group();
  const bCourt = new THREE.Mesh(new THREE.BoxGeometry(16, 0.06, 16), new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.68, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  bCourt.position.set(0, 0.04, 0);
  const bPaint = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.07, 5.8), new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.65, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  bPaint.position.set(0, 0.05, -4.6);
  const bLineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const bThreeArc = new THREE.Mesh(new THREE.RingGeometry(5.95, 6.08, 36, 1, 0, Math.PI), bLineMat);
  bThreeArc.rotation.x = -Math.PI / 2;
  bThreeArc.position.set(0, 0.095, -6.1);
  // Pro hydraulic NBA/FIBA basketball stanchion + tempered glass backboard + woven white nylon net
  const bStanchionPad = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.0, 0.32), new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.55 }));
  bStanchionPad.position.set(0, 1.0, -7.25);
  const bPole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.55, 12), engineMetal);
  bPole.position.set(0, 1.85, -7.25);
  const bBoom = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.92), engineMetal);
  bBoom.position.set(0, 3.35, -6.82);
  const bBoard = new THREE.Mesh(
    new THREE.BoxGeometry(1.86, 1.12, 0.06),
    new THREE.MeshPhysicalMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.42, roughness: 0.08, metalness: 0.1, clearcoat: 1.0 }),
  );
  bBoard.position.set(0, 3.40, -6.42);
  const bShooterSq = new THREE.Mesh(new THREE.RingGeometry(0.26, 0.30, 4), bLineMat);
  bShooterSq.rotation.z = Math.PI / 4;
  bShooterSq.scale.set(1.25, 0.95, 1);
  bShooterSq.position.set(0, 3.24, -6.38);
  const bRim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.024, 10, 24), new THREE.MeshStandardMaterial({ color: 0xf97316, metalness: 0.55, roughness: 0.28 }));
  bRim.rotation.x = Math.PI / 2;
  bRim.position.set(0, 3.05, -6.10);
  const bNet = new THREE.Mesh(
    new THREE.CylinderGeometry(0.23, 0.14, 0.46, 14, 5, true),
    new THREE.MeshBasicMaterial({ color: 0xf8fafc, wireframe: true, transparent: true, opacity: 0.82 }),
  );
  bNet.position.set(0, 2.82, -6.10);
  bPortableCourt.add(bCourt, bPaint, bThreeArc, bStanchionPad, bPole, bBoom, bBoard, bShooterSq, bRim, bNet);

  const bBall = new THREE.Mesh(new THREE.SphereGeometry(FOOTBALL_RADIUS, 18, 16), new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.52 }));
  bBall.position.set(0, 1.1, 2.0);
  // Real 3D humanoid opponent NPCs (lazy-loaded remy.glb — ZERO low-poly capsule pills!)
  const bDefender = new THREE.Group();
  bDefender.position.set(1.4, 0, -3.2);
  bballGroup.add(bPortableCourt, bBall, bDefender);

  const activeRimLocal = new THREE.Vector3(0, 3.05, -6.1);
  const lastBallPlayerLocal = new THREE.Vector3(0, 0, 2.2);

  const fballGroup = new THREE.Group();
  fballGroup.visible = false;
  courtGroup.add(fballGroup);
  // Portable FIFA penalty pitch & netted goal (auto-hidden when standing on a real city park soccer pitch!)
  const fPortablePitch = new THREE.Group();
  const fTurf = new THREE.Mesh(new THREE.BoxGeometry(20, 0.06, 22), new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  fTurf.position.set(0, 0.04, 0);
  const fBoxLine = new THREE.Mesh(new THREE.RingGeometry(4.8, 4.92, 4), bLineMat);
  fBoxLine.rotation.x = -Math.PI / 2;
  fBoxLine.rotation.z = Math.PI / 4;
  fBoxLine.scale.set(1.5, 0.95, 1);
  fBoxLine.position.set(0, 0.08, -5.2);
  const goalMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.35, roughness: 0.28 });
  const goalNetMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, wireframe: true, transparent: true, opacity: 0.68, side: THREE.DoubleSide });
  const gLeft = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 2.5, 10), goalMat);
  gLeft.position.set(-3.6, 1.25, -8.5);
  const gRight = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 2.5, 10), goalMat);
  gRight.position.set(3.6, 1.25, -8.5);
  const gCross = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 7.3, 10), goalMat);
  gCross.rotation.z = Math.PI / 2;
  gCross.position.set(0, 2.5, -8.5);
  const gBackNet = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 2.5, 16, 6), goalNetMat);
  gBackNet.position.set(0, 1.25, -10.3);
  const gTopNet = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.8, 16, 4), goalNetMat);
  gTopNet.rotation.x = Math.PI / 2;
  gTopNet.position.set(0, 2.5, -9.4);
  const gSideNetL = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.5, 4, 6), goalNetMat);
  gSideNetL.rotation.y = Math.PI / 2;
  gSideNetL.position.set(-3.6, 1.25, -9.4);
  const gSideNetR = gSideNetL.clone();
  gSideNetR.position.x = 3.6;
  fPortablePitch.add(fTurf, fBoxLine, gLeft, gRight, gCross, gBackNet, gTopNet, gSideNetL, gSideNetR);

  const keeper = new THREE.Group();
  keeper.position.set(0, 0, -7.8);
  // Classic black-and-white patterned soccer ball
  let soccerBallTex: THREE.CanvasTexture | null = null;
  if (typeof document !== "undefined") {
    const sc = document.createElement("canvas");
    sc.width = 128;
    sc.height = 64;
    const sctx = sc.getContext("2d");
    if (sctx) {
      sctx.fillStyle = "#f8fafc";
      sctx.fillRect(0, 0, 128, 64);
      sctx.fillStyle = "#111827";
      for (let y = 8; y < 64; y += 22) {
        for (let x = ((y / 22) % 2) * 14; x < 128; x += 28) {
          sctx.beginPath();
          sctx.arc(x + 8, y, 6.5, 0, Math.PI * 2);
          sctx.fill();
        }
      }
      soccerBallTex = new THREE.CanvasTexture(sc);
      soccerBallTex.colorSpace = THREE.SRGBColorSpace;
    }
  }
  const fBall = new THREE.Mesh(
    new THREE.SphereGeometry(FOOTBALL_RADIUS, 18, 16),
    new THREE.MeshStandardMaterial({ map: soccerBallTex, color: 0xffffff, roughness: 0.36 }),
  );
  fBall.position.set(0, 0.16, 2.0);
  const fDefender = new THREE.Group();
  fDefender.position.set(-2.2, 0, -3.4);
  fballGroup.add(fPortablePitch, keeper, fBall, fDefender);

  type SportsNpcRole = "bball_def" | "football_def" | "keeper" | "pingpong" | "badminton";
  interface SportsNpcRig {
    role: SportsNpcRole;
    root: THREE.Group;
    model: THREE.Group;
    mixer: THREE.AnimationMixer;
    idleAction?: THREE.AnimationAction;
    walkAction?: THREE.AnimationAction;
    activeClip: "idle" | "walk";
    swingTimer: number;
    jumpTimer: number;
    diveTimer: number;
    diveDir: number;
    prevX: number;
    prevZ: number;
  }
  const sportsNpcRigs = new Map<SportsNpcRole, SportsNpcRig>();
  const _npcIkTarget = new THREE.Vector3();
  const _npcIkPole = new THREE.Vector3();
  const _playerHandWorld = new THREE.Vector3();

  // Live realistic rally & shot state for the 4 ball sports
  let rallyDir: "idle_serve" | "to_opponent" | "to_player" = "idle_serve";
  let rallyHits = 0;
  let rallyPower = false;
  let rallyCurveSign = 1;
  let lastPlayerYaw = Math.PI;
  let lastPlayerMoveX = 0;
  let sportsActionTimer = 0;
  let sportsActionDuration = 0.55;
  let pendingBallEventToast = "";
  let pendingBallRewardYuan = 0;
  let footballGoal = createFootballGoal(new THREE.Vector3(0, 0, -8.5), 0, PORTABLE_GOAL);
  let portableGoalColliders: ReturnType<typeof footballGoal.addColliders> = [];
  let shotHitTargetX = 0;
  let shotIsOnTarget = false;
  let keeperCaught = false;
  let footballHold = 0;
  const shotFrom = new THREE.Vector3();
  const shotTo = new THREE.Vector3();
  const keeperLocal = new THREE.Vector3();
  const clearPortableGoal = () => {
    if (physics) for (const collider of portableGoalColliders) physics.world.removeCollider(collider, true);
    portableGoalColliders = [];
  };
  const footballAimX = (from: THREE.Vector3, yaw: number) => {
    const start = footballGoal.toLocal(shotFrom.copy(from));
    const next = footballGoal.toLocal(shotTo.copy(from).add(new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw))));
    const dz = next.z - start.z;
    return start.z > 0 && dz < -0.001 ? start.x - (next.x - start.x) * start.z / dz : null;
  };
  const footballMouthLimit = () => footballGoal.halfWidth - footballGoal.postRadius - FOOTBALL_RADIUS;
  const startFootballShot = (targetX: number | null, power: boolean) => {
    ballFlightT = 0;
    footballHold = 0;
    shotIsOnTarget = false;
    keeperCaught = false;
    ballPowerShot = power;
    shotHitTargetX = targetX ?? 0;
    rallyCurveSign = shotHitTargetX < 0 ? 1 : -1;
    ballStart.copy(fBall.position);
    if (power) ballStart.y = 1.32;
    if (targetX === null) {
      ballEnd.copy(ballStart).add(new THREE.Vector3(Math.sin(lastPlayerYaw) * 9, 0, Math.cos(lastPlayerYaw) * 9));
    } else {
      const start = footballGoal.toLocal(shotFrom.copy(ballStart));
      const depth = footballGoal.depth + 0.1;
      const x = targetX + (targetX - start.x) * depth / Math.max(0.5, start.z);
      ballEnd.copy(footballGoal.toWorld(shotTo.set(x, power ? 1.7 : 0.95, -depth)));
      const keeperRig = sportsNpcRigs.get("keeper");
      if (keeperRig) {
        keeperRig.diveDir = targetX >= footballGoal.toLocal(keeperLocal.copy(keeper.position)).x ? -1 : 1;
        keeperRig.diveTimer = 0.78;
      }
    }
  };
  // 3D Landing-Zone Ring (for Ping-Pong / Badminton receiving) & Ground Aim Arrow (for Football / Basketball alignment)
  const rallyRingMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false });
  const rallyTargetRing = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.28, 24), rallyRingMat);
  rallyTargetRing.rotation.x = -Math.PI / 2;
  rallyTargetRing.visible = false;
  courtGroup.add(rallyTargetRing);
  const aimArrowGroup = new THREE.Group();
  const aimArrowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false });
  const aimShaft = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 1.8), aimArrowMat);
  aimShaft.rotation.x = -Math.PI / 2;
  aimShaft.position.set(0, 0.09, 1.15);
  const aimTip = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.42, 3), aimArrowMat);
  aimTip.rotation.x = Math.PI / 2;
  aimTip.position.set(0, 0.09, 2.2);
  aimArrowGroup.add(aimShaft, aimTip);
  aimArrowGroup.visible = false;
  courtGroup.add(aimArrowGroup);

  let sportsNpcLoaded = false;
  const ensureSportsHumanNpcs = () => {
    if (sportsNpcLoaded || typeof window === "undefined") return;
    sportsNpcLoaded = true;
    const loader = createGLTFLoader();
    void Promise.all([
      loader.loadAsync("./models/characters/remy.glb"),
      loader.loadAsync("./models/characters/anims/Standing_Idle.glb").catch(() => null),
      loader.loadAsync("./models/characters/anims/Walking.glb").catch(() => null),
    ]).then(([gltf, idleGltf, walkGltf]) => {
      if (disposed) return;
      const base = gltf.scene;
      // NEVER play remy.glb's own embedded `mixamo.com` clip (it bends the torso/head wildly!) —
      // use the clean Mixamo Standing_Idle.glb & Walking.glb clips just like cityLaw.ts & npcs.ts!
      const idleClip = idleGltf?.animations?.[0] ?? null;
      const walkClip = walkGltf?.animations?.[0] ?? null;
      const box = new THREE.Box3().setFromObject(base);
      const h = Math.max(0.5, box.max.y - box.min.y);
      const normScale = 1.78 / h;
      const attachHuman = (
        role: SportsNpcRole,
        target: THREE.Group,
        jerseyHex: number,
        handProp?: THREE.Object3D,
      ) => {
        // Use SkeletonUtils.clone so every opponent gets an independent, fully-skinned animated skeleton!
        const clone = cloneSkinned(base) as THREE.Group;
        clone.scale.setScalar(normScale);
        clone.position.y = -box.min.y * normScale;
        clone.traverse((n) => {
          if (!(n instanceof THREE.Mesh)) return;
          n.castShadow = false;
          n.receiveShadow = true;
          const mats = Array.isArray(n.material) ? n.material : [n.material];
          const next = mats.map((m) => {
            const c = m.clone() as THREE.MeshStandardMaterial;
            const mn = (c.name || n.name || "").toLowerCase();
            if (mn.includes("top") || mn.includes("shirt") || mn.includes("torso") || mn.includes("jacket") || mn.includes("sweater")) {
              c.color?.setHex(jerseyHex);
            }
            return c;
          });
          n.material = Array.isArray(n.material) ? next : next[0]!;
        });
        target.add(clone);
        // Bind opponent paddle/racket directly onto their live RightHand bone (never floating in mid-air!)
        if (handProp) {
          const rightHand = mixamoBone(clone, "RightHand");
          if (rightHand) {
            rightHand.updateWorldMatrix(true, false);
            const ws = new THREE.Vector3();
            rightHand.getWorldScale(ws);
            const inv = 1 / Math.max(0.01, (ws.x + ws.y + ws.z) / 3);
            handProp.removeFromParent();
            handProp.position.set(0, 0.04 * inv, 0.02 * inv);
            handProp.rotation.set(0.35, 0, 0);
            handProp.scale.setScalar(inv);
            rightHand.add(handProp);
          }
        }
        const mixer = new THREE.AnimationMixer(clone);
        let idleAction: THREE.AnimationAction | undefined;
        let walkAction: THREE.AnimationAction | undefined;
        if (idleClip) {
          idleAction = mixer.clipAction(idleClip);
          idleAction.play();
        }
        if (walkClip && walkClip !== idleClip) {
          walkAction = mixer.clipAction(walkClip);
          walkAction.setEffectiveWeight(0);
          walkAction.play();
        }
        // Sample idle pose ONCE and ground the live skinned feet flush on top of the court/turf (y = 0.05)
        // so Standing_Idle.glb's Hips track NEVER sinks the NPC knee-deep into the pitch!
        mixer.update(0.02);
        target.updateMatrixWorld(true);
        const lToe = mixamoBone(clone, "LeftToeBase") ?? mixamoBone(clone, "LeftFoot");
        const rToe = mixamoBone(clone, "RightToeBase") ?? mixamoBone(clone, "RightFoot");
        if (lToe && rToe) {
          const rootY = target.getWorldPosition(new THREE.Vector3()).y;
          const minFootY = Math.min(
            lToe.getWorldPosition(new THREE.Vector3()).y,
            rToe.getWorldPosition(new THREE.Vector3()).y,
          );
          const soleThickness = mixamoBone(clone, "LeftToeBase") ? 0.045 : 0.11;
          clone.position.y += (rootY + 0.05) - (minFootY - soleThickness);
        } else {
          clone.position.y += 0.58;
        }
        sportsNpcRigs.set(role, {
          role,
          root: target,
          model: clone,
          mixer,
          idleAction,
          walkAction,
          activeClip: "idle",
          swingTimer: 0,
          jumpTimer: 0,
          diveTimer: 0,
          diveDir: 1,
          prevX: target.position.x,
          prevZ: target.position.z,
        });
      };
      attachHuman("bball_def", bDefender, 0xdc2626);
      attachHuman("football_def", fDefender, 0x2563eb);
      attachHuman("keeper", keeper, 0xeab308);
      attachHuman("pingpong", ppOpponent, 0xe11d48, oppPaddle);
      attachHuman("badminton", badmOpponent, 0x10b981, oppRacket);
    }).catch(() => {});
  };

  const updateSportsNpcRig = (role: SportsNpcRole, dt: number) => {
    const rig = sportsNpcRigs.get(role);
    if (!rig) return;
    const speed = dt > 1e-4 ? Math.hypot(rig.root.position.x - rig.prevX, rig.root.position.z - rig.prevZ) / dt : 0;
    rig.prevX = rig.root.position.x;
    rig.prevZ = rig.root.position.z;
    const wantWalk = speed > 0.35 && rig.diveTimer <= 0 && rig.jumpTimer <= 0;
    if (rig.walkAction && rig.idleAction) {
      if (wantWalk && rig.activeClip !== "walk") {
        rig.activeClip = "walk";
        rig.walkAction.setEffectiveWeight(1);
        rig.walkAction.reset().crossFadeFrom(rig.idleAction, 0.16, false).play();
      } else if (!wantWalk && rig.activeClip !== "idle") {
        rig.activeClip = "idle";
        rig.idleAction.setEffectiveWeight(1);
        rig.idleAction.reset().crossFadeFrom(rig.walkAction, 0.18, false).play();
      }
      if (wantWalk) rig.walkAction.timeScale = THREE.MathUtils.clamp(speed / 2.2, 0.7, 1.8);
    }
    rig.mixer.update(dt);

    // Procedural real-sport skeletal overlays on top of live remy.glb animation
    // Use `rig.root` (meter scale = 1.0) for 2-bone IK targets, and absolute `=` on spine (never `+=`!)
    const { root: npcRoot, model } = rig;
    const spine = mixamoBone(npcRoot, "Spine");
    if (rig.jumpTimer > 0) rig.jumpTimer = Math.max(0, rig.jumpTimer - dt);
    if (rig.swingTimer > 0) rig.swingTimer = Math.max(0, rig.swingTimer - dt);
    if (rig.diveTimer > 0) rig.diveTimer = Math.max(0, rig.diveTimer - dt);

    if (role === "bball_def") {
      // Defensive crouch + arms up; leaps high with both hands raised to contest jump shots!
      const jumpP = rig.jumpTimer > 0 ? Math.sin((1 - rig.jumpTimer / 0.65) * Math.PI) : 0;
      npcRoot.position.y = jumpP * 0.68;
      if (spine) { spine.rotation.x = 0.16 - jumpP * 0.16; spine.rotation.y = 0; }
      const handY = 1.28 + jumpP * 0.78;
      applyCyclingLimbIK(npcRoot, "Left", "Arm", "ForeArm", "Hand", 1, _npcIkTarget.set(0.32, handY, 0.34), _npcIkPole.set(0.45, 0.95, 0.05));
      applyCyclingLimbIK(npcRoot, "Right", "Arm", "ForeArm", "Hand", -1, _npcIkTarget.set(-0.32, handY, 0.34), _npcIkPole.set(-0.45, 0.95, 0.05));
    } else if (role === "keeper") {
      // Goalkeeper ready crouch -> full horizontal diving save!
      if (rig.diveTimer > 0) {
        const dp = Math.sin((1 - rig.diveTimer / 0.78) * Math.PI);
        model.rotation.z = rig.diveDir * dp * 1.18;
        npcRoot.position.y = dp * 0.42;
        if (spine) { spine.rotation.x = 0.08; spine.rotation.y = 0; }
        applyCyclingLimbIK(npcRoot, "Left", "Arm", "ForeArm", "Hand", 1, _npcIkTarget.set(0.16, 1.98, 0.24), _npcIkPole.set(0.38, 1.4, 0.1));
        applyCyclingLimbIK(npcRoot, "Right", "Arm", "ForeArm", "Hand", -1, _npcIkTarget.set(-0.16, 1.98, 0.24), _npcIkPole.set(-0.38, 1.4, 0.1));
      } else {
        model.rotation.z *= Math.exp(-8 * dt);
        npcRoot.position.y = 0;
        if (spine) { spine.rotation.x = 0.22; spine.rotation.y = 0; }
        applyCyclingLimbIK(npcRoot, "Left", "Arm", "ForeArm", "Hand", 1, _npcIkTarget.set(0.38, 1.02, 0.36), _npcIkPole.set(0.48, 0.85, -0.05));
        applyCyclingLimbIK(npcRoot, "Right", "Arm", "ForeArm", "Hand", -1, _npcIkTarget.set(-0.38, 1.02, 0.36), _npcIkPole.set(-0.48, 0.85, -0.05));
      }
    } else if (role === "pingpong") {
      const st = rig.swingTimer > 0 ? 1 - rig.swingTimer / 0.42 : 0;
      const whip = st > 0 ? Math.sin(st * Math.PI) : 0;
      if (spine) {
        spine.rotation.x = 0.18;
        spine.rotation.y = st > 0 ? (st - 0.4) * 0.72 : 0;
      }
      applyCyclingLimbIK(
        npcRoot,
        "Right",
        "Arm",
        "ForeArm",
        "Hand",
        -1,
        _npcIkTarget.set(-0.28 + whip * 0.38, 0.98 + whip * 0.24, 0.32 + whip * 0.20),
        _npcIkPole.set(-0.42, 0.86, -0.14),
      );
      applyCyclingLimbIK(npcRoot, "Left", "Arm", "ForeArm", "Hand", 1, _npcIkTarget.set(0.28, 0.98, 0.26), _npcIkPole.set(0.38, 0.86, -0.12));
    } else if (role === "badminton") {
      const st = rig.swingTimer > 0 ? 1 - rig.swingTimer / 0.48 : 0;
      const whip = st > 0 ? Math.sin(st * Math.PI) : 0;
      if (spine) {
        spine.rotation.x = 0.10;
        spine.rotation.y = st > 0 ? (st - 0.38) * 0.75 : 0;
      }
      applyCyclingLimbIK(
        npcRoot,
        "Right",
        "Arm",
        "ForeArm",
        "Hand",
        -1,
        _npcIkTarget.set(-0.26 + whip * 0.34, 1.20 + (st < 0.45 ? whip * 0.74 : (1 - st) * 0.28), 0.34 + whip * 0.16),
        _npcIkPole.set(-0.42, 1.15, -0.14),
      );
      applyCyclingLimbIK(npcRoot, "Left", "Arm", "ForeArm", "Hand", 1, _npcIkTarget.set(0.30, 1.12, 0.26), _npcIkPole.set(0.42, 0.95, -0.12));
    }
  };

  // Authentic ITTF competition ping-pong table standing directly on real ground (NO fake red floor slab!)
  const ppGroup = new THREE.Group();
  ppGroup.visible = false;
  courtGroup.add(ppGroup);
  const ppTop = new THREE.Mesh(
    new THREE.BoxGeometry(1.525, 0.045, 2.74),
    new THREE.MeshPhysicalMaterial({ color: 0x1e40af, roughness: 0.28, metalness: 0.08, clearcoat: 0.35 }),
  );
  ppTop.position.set(0, 0.76, 0);
  // Crisp white ITTF table border & center line
  const ppCenterLine = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.004, 2.72), bLineMat);
  ppCenterLine.position.set(0, 0.785, 0);
  for (const sx of [-0.75, 0.75]) {
    const sideBorder = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.004, 2.74), bLineMat);
    sideBorder.position.set(sx, 0.785, 0);
    ppGroup.add(sideBorder);
  }
  for (const sz of [-1.36, 1.36]) {
    const endBorder = new THREE.Mesh(new THREE.BoxGeometry(1.525, 0.004, 0.022), bLineMat);
    endBorder.position.set(0, 0.785, sz);
    ppGroup.add(endBorder);
  }
  // Steel undercarriage legs & crossbar support frame
  const ppLegMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.55, roughness: 0.35 });
  for (const [lx, lz] of [[-0.64, -1.05], [0.64, -1.05], [-0.64, 1.05], [0.64, 1.05]] as const) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.74, 10), ppLegMat);
    leg.position.set(lx, 0.37, lz);
    ppGroup.add(leg);
  }
  for (const lz of [-1.05, 1.05]) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.28, 8), ppLegMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0.24, lz);
    ppGroup.add(bar);
  }
  // Metal net posts + translucent white woven nylon mesh net + top white tape
  for (const sx of [-0.84, 0.84]) {
    const clamp = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.20, 8), engineMetal);
    clamp.position.set(sx, 0.86, 0);
    ppGroup.add(clamp);
  }
  const ppNet = new THREE.Mesh(
    new THREE.PlaneGeometry(1.68, 0.155, 24, 4),
    new THREE.MeshBasicMaterial({ color: 0xe2e8f0, wireframe: true, transparent: true, opacity: 0.72, side: THREE.DoubleSide }),
  );
  ppNet.position.set(0, 0.86, 0);
  const ppNetTape = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.016, 0.01), bLineMat);
  ppNetTape.position.set(0, 0.94, 0);
  const ppBall = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 10), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
  ppBall.position.set(0, 0.98, 0.5);
  // Real 3D humanoid opponent (remy.glb) holding a red paddle bound to RightHand bone!
  const ppOpponent = new THREE.Group();
  ppOpponent.position.set(0, 0, -1.95);
  const oppPaddle = new THREE.Group();
  const oppPaddleHandle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.016, 0.11, 10),
    new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.6 }),
  );
  oppPaddleHandle.position.y = 0.05;
  const oppPaddleBlade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.085, 0.014, 16),
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45 }),
  );
  oppPaddleBlade.rotation.x = Math.PI / 2;
  oppPaddleBlade.position.y = 0.17;
  oppPaddle.add(oppPaddleHandle, oppPaddleBlade);
  oppPaddle.position.set(-0.34, 1.05, 0.36);
  ppOpponent.add(oppPaddle);
  ppGroup.add(ppTop, ppCenterLine, ppNet, ppNetTape, ppBall, ppOpponent);

  // Authentic Badminton net & court boundary lines directly on real ground (NO giant green box!)
  const badmGroup = new THREE.Group();
  badmGroup.visible = false;
  courtGroup.add(badmGroup);
  for (const sx of [-3.05, 3.05]) {
    const bLine = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.01, 13.4), bLineMat);
    bLine.position.set(sx, 0.03, 0);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 1.58, 10), engineMetal);
    post.position.set(sx, 0.79, 0);
    badmGroup.add(bLine, post);
  }
  for (const sz of [-6.7, 6.7]) {
    const eLine = new THREE.Mesh(new THREE.BoxGeometry(6.15, 0.01, 0.05), bLineMat);
    eLine.position.set(0, 0.03, sz);
    badmGroup.add(eLine);
  }
  const badmNet = new THREE.Mesh(
    new THREE.PlaneGeometry(6.1, 0.76, 28, 6),
    new THREE.MeshBasicMaterial({ color: 0xf8fafc, wireframe: true, transparent: true, opacity: 0.68, side: THREE.DoubleSide }),
  );
  badmNet.position.set(0, 1.18, 0);
  const badmTape = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.04, 0.016), bLineMat);
  badmTape.position.set(0, 1.56, 0);
  const shuttle = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.16, 10), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  shuttle.position.set(0, 2.0, 2.0);
  const badmOpponent = new THREE.Group();
  badmOpponent.position.set(0, 0, -4.4);
  const oppRacket = new THREE.Group();
  oppRacket.position.set(-0.32, 1.18, 0.34);
  oppRacket.rotation.x = 0.35;
  const oppRacketShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.42, 8), engineMetal);
  oppRacketShaft.position.y = 0.20;
  const oppRacketRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.11, 0.009, 8, 18),
    new THREE.MeshStandardMaterial({ color: 0x10b981, metalness: 0.5, roughness: 0.25 }),
  );
  oppRacketRim.scale.set(0.84, 1.15, 1);
  oppRacketRim.position.y = 0.52;
  oppRacket.add(oppRacketShaft, oppRacketRim);
  badmOpponent.add(oppRacket);
  badmGroup.add(badmNet, badmTape, shuttle, badmOpponent);

  // ---------------------------------------------------------------------------
  // 7. 🏕️ Grounded Real-World Outdoor Props (ZERO fake floor slabs, ZERO fake NPCs!)
  // ---------------------------------------------------------------------------
  // 7a. Glamping Canvas Dome Tent + Timber Camp Furniture + Stone BBQ Campfire (HD PBR)
  const campGroup = new THREE.Group();
  campGroup.visible = false;
  courtGroup.add(campGroup);
  const canvasMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.78, side: THREE.DoubleSide });
  const tentTrimMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.72 });
  const tentDome = new THREE.Mesh(
    new THREE.SphereGeometry(2.2, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.52),
    canvasMat,
  );
  tentDome.scale.set(1.15, 0.94, 1.35);
  tentDome.position.set(-3.4, 0.02, -2.6);
  // External crossed fiberglass tent ribs & brass lantern hanging at entrance
  const tentRibMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.45, roughness: 0.35 });
  for (const ry of [0.35, -0.35]) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(2.22, 0.028, 8, 28, Math.PI), tentRibMat);
    rib.scale.set(1.15, 0.94, 1.35);
    rib.rotation.y = ry;
    rib.position.set(-3.4, 0.04, -2.6);
    campGroup.add(rib);
  }
  const tentDoor = new THREE.Mesh(
    new THREE.CircleGeometry(0.88, 20, 0, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 }),
  );
  tentDoor.position.set(-3.4, 0.05, 0.28);
  const tentLantern = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.09, 0.22, 12),
    new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 1.4, roughness: 0.2 }),
  );
  tentLantern.position.set(-3.4, 1.55, 0.36);
  // Folding wooden camp table & 2 camp chairs beside the fire
  const campWoodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.68 });
  const campTableTop = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.05, 0.68), campWoodMat);
  campTableTop.position.set(2.2, 0.56, -1.6);
  const campTableLegL = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.56, 8), tentRibMat);
  campTableLegL.position.set(1.75, 0.28, -1.6);
  const campTableLegR = campTableLegL.clone();
  campTableLegR.position.x = 2.65;
  campGroup.add(tentLantern, campTableTop, campTableLegL, campTableLegR);
  for (const cx of [-1.85, 1.85]) {
    const chairSeat = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.05, 0.52), tentTrimMat);
    chairSeat.position.set(cx, 0.42, 0.15);
    const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.52, 0.05), tentTrimMat);
    chairBack.position.set(cx, 0.68, 0.38);
    chairBack.rotation.x = -0.18;
    campGroup.add(chairSeat, chairBack);
  }
  // Natural stone ring + glowing charcoal ember bed + BBQ grill grate + crossed logs + flame
  const stoneRingMat = new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.92 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.19, 1), stoneRingMat);
    rock.scale.set(1.2, 0.65, 1.0);
    rock.position.set(Math.cos(a) * 0.76, 0.10, -1.6 + Math.sin(a) * 0.76);
    campGroup.add(rock);
  }
  const emberBed = new THREE.Mesh(
    new THREE.CircleGeometry(0.62, 18),
    new THREE.MeshStandardMaterial({ color: 0x7c2d12, emissive: 0xea580c, emissiveIntensity: 0.95, roughness: 0.85 }),
  );
  emberBed.rotation.x = -Math.PI / 2;
  emberBed.position.set(0, 0.04, -1.6);
  const grillRing = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.018, 8, 24), engineMetal);
  grillRing.rotation.x = Math.PI / 2;
  grillRing.position.set(0, 0.42, -1.6);
  campGroup.add(emberBed, grillRing);
  const logMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.92 });
  for (let i = 0; i < 5; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.88, 10), logMat);
    log.rotation.z = Math.PI / 2.3;
    log.rotation.y = (i / 5) * Math.PI;
    log.position.set(0, 0.18, -1.6);
    campGroup.add(log);
  }
  const flameOuter = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.02, 16), new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.84 }));
  flameOuter.position.set(0, 0.62, -1.6);
  const flameInner = new THREE.Mesh(new THREE.ConeGeometry(0.20, 0.68, 14), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
  flameInner.position.set(0, 0.48, -1.6);
  const campLight = new THREE.PointLight(0xfb923c, 3.0, 20);
  campLight.position.set(0, 1.4, -1.6);
  campGroup.add(tentDome, tentDoor, flameOuter, flameInner, campLight);

  // 7b. Real Shoreline Wooden Pier + Fishing Gear (cooler box, landing net, bobber+hook, taut line & HD Koi fish)
  const fishGroup = new THREE.Group();
  fishGroup.visible = false;
  courtGroup.add(fishGroup);
  const pierWoodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.82 });
  const pierPostMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.88 });
  for (let i = 0; i < 9; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.08, 0.28), pierWoodMat);
    plank.position.set(0, 0.04, 2.5 - i * 0.34);
    fishGroup.add(plank);
  }
  for (const px of [-1.45, 1.45]) {
    for (const pz of [-0.15, 2.35]) {
      const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.10, 0.62, 12), pierPostMat);
      bollard.position.set(px, 0.31, pz);
      fishGroup.add(bollard);
    }
  }
  const fishCooler = createFishingCoolerBox();
  fishCooler.position.set(0.95, 0.08, 1.55);
  fishCooler.rotation.y = -0.35;
  const fishNet = createLandingNet();
  fishNet.position.set(-0.98, 0.08, 1.45);
  fishNet.rotation.set(0.24, 0.42, 0.16);
  const bobber = createBobberAndHook();
  bobber.position.set(0, 0.12, -3.2);
  const wildFishingLine = createFishingLine();
  const wildFishRig = createRealisticFish(0xf59e0b, 0xfde047, 1.35);
  const wildFish = wildFishRig.group;
  wildFish.visible = false;
  const wildSwimFish = [
    { rig: createRealisticFish(0x38bdf8, 0xbae6fd, 1.0), r: 1.1, spd: 0.95, phase: 0.2 },
    { rig: createRealisticFish(0xf59e0b, 0xfde047, 1.15), r: 1.5, spd: -0.82, phase: 2.3 },
    { rig: createRealisticFish(0xf43f5e, 0xfda4af, 0.92), r: 0.85, spd: 1.2, phase: 4.1 },
  ];
  for (const sf of wildSwimFish) {
    sf.rig.group.position.set(0, -0.15, -3.2);
    fishGroup.add(sf.rig.group);
  }
  fishGroup.add(fishCooler, fishNet, bobber, wildFishingLine.line, wildFish);

  // 7c. Real Wutong Mountain Carved Granite Trail Steps + Timber Trailhead Arch
  const hikeGroup = new THREE.Group();
  hikeGroup.visible = false;
  courtGroup.add(hikeGroup);
  const graniteMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.86 });
  for (let s = 0; s < 8; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 0.65), graniteMat);
    step.position.set(0, 0.08 + s * 0.11, -1.2 - s * 0.72);
    hikeGroup.add(step);
  }
  const trailWoodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.82 });
  for (const sx of [-1.45, 1.45]) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 2.65, 12), trailWoodMat);
    pillar.position.set(sx, 1.32, -1.1);
    hikeGroup.add(pillar);
  }
  const archBeam = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.24, 0.20), trailWoodMat);
  archBeam.position.set(0, 2.55, -1.1);
  const trailSign = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.34, 0.08), new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.55 }));
  trailSign.position.set(0, 2.55, -0.98);
  const sunHalo = new THREE.Object3D();
  hikeGroup.add(archBeam, trailSign, sunHalo);

  // 7d. Real Greenway Stainless Milestone Pillar + Timber Rest Bench
  const expGroup = new THREE.Group();
  expGroup.visible = false;
  courtGroup.add(expGroup);
  const milePillar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.55, 16), engineMetal);
  milePillar.position.set(1.9, 0.78, -2.5);
  const mileCap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.16, 16), new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x059669, emissiveIntensity: 0.4 }));
  mileCap.position.set(1.9, 1.62, -2.5);
  const benchSeat = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.08, 0.48), trailWoodMat);
  benchSeat.position.set(-2.2, 0.46, -2.2);
  const benchBack = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.42, 0.06), trailWoodMat);
  benchBack.position.set(-2.2, 0.72, -2.44);
  expGroup.add(milePillar, mileCap, benchSeat, benchBack);

  // 7e. Real Outdoor Archery Range (Olympic straw bullseye targets on wooden tripods — NO fake meadow box or box animals!)
  const huntGroup = new THREE.Group();
  huntGroup.visible = false;
  courtGroup.add(huntGroup);
  const preyTargets: THREE.Group[] = [];
  const tripodWoodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.82 });
  const preyHighlightMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, wireframe: true });
  for (let i = 0; i < 2; i++) {
    const pg = new THREE.Group();
    pg.position.set(i === 0 ? -2.8 : 2.8, 0, -8.0 - i * 3.0);
    // Wooden A-frame archery stand
    for (const sx of [-0.42, 0.42]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 1.68, 8), tripodWoodMat);
      leg.position.set(sx, 0.80, 0);
      leg.rotation.z = sx > 0 ? 0.16 : -0.16;
      pg.add(leg);
    }
    const backLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, 1.65, 8), tripodWoodMat);
    backLeg.position.set(0, 0.78, -0.45);
    backLeg.rotation.x = 0.28;
    // Layered Olympic archery bullseye target (white -> black -> blue -> red -> gold)
    const strawBoss = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.14, 24), new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.92 }));
    strawBoss.rotation.x = Math.PI / 2;
    strawBoss.position.set(0, 1.18, 0.04);
    const ringColors = [0xf8fafc, 0x0f172a, 0x0284c7, 0xdc2626, 0xfacc15];
    const ringRadii = [0.52, 0.42, 0.32, 0.22, 0.11];
    for (let r = 0; r < ringColors.length; r++) {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(ringRadii[r]!, 24), new THREE.MeshBasicMaterial({ color: ringColors[r]! }));
      disc.position.set(0, 1.18, 0.115 + r * 0.003);
      pg.add(disc);
    }
    const pRing = new THREE.Mesh(new THREE.RingGeometry(0.64, 0.72, 20), preyHighlightMat);
    pRing.name = "eagle-ring";
    pRing.position.set(0, 1.18, 0.14);
    pRing.visible = false;
    pg.add(backLeg, strawBoss, pRing);
    huntGroup.add(pg);
    preyTargets.push(pg);
  }
  const arrowMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, 0.95, 8),
    new THREE.MeshBasicMaterial({ color: 0xfef08a }),
  );
  arrowMesh.rotation.x = Math.PI / 2;
  arrowMesh.visible = false;
  huntGroup.add(arrowMesh);

  // ---------------------------------------------------------------------------
  // 8. 🎈 Hot Air Balloon, 🪂 Paraglider, 🛶 Kayak, 🚴 Road Bike, 🎸 Concert, 🤿 Scuba
  // ---------------------------------------------------------------------------
  // 8a. 🎈 Hot Air Balloon (16-Gore Teardrop Ripstop Envelope + Woven Wicker Basket + Twin Burner)
  const balloonGroup = new THREE.Group();
  balloonGroup.visible = false;
  root.add(balloonGroup);
  const balloonSeatSocket = new THREE.Object3D();
  balloonSeatSocket.position.set(0, 0.12, 0);

  // Procedural 16-gore striped ripstop nylon envelope texture
  let envelopeTex: THREE.CanvasTexture | null = null;
  let wickerTex: THREE.CanvasTexture | null = null;
  if (typeof document !== "undefined") {
    const ec = document.createElement("canvas");
    ec.width = 1024;
    ec.height = 512;
    const ectx = ec.getContext("2d");
    if (ectx) {
      const goreColors = ["#c81e2b", "#f8f4e8", "#1d4ed8", "#f59e0b"];
      const gores = 16;
      const gw = ec.width / gores;
      for (let g = 0; g < gores; g++) {
        const baseCol = goreColors[g % goreColors.length]!;
        const x0 = g * gw;
        // Subtle cylindrical shading across each inflated gore panel
        const grad = ectx.createLinearGradient(x0, 0, x0 + gw, 0);
        grad.addColorStop(0, "rgba(0,0,0,0.20)");
        grad.addColorStop(0.18, "rgba(255,255,255,0.06)");
        grad.addColorStop(0.5, "rgba(255,255,255,0.12)");
        grad.addColorStop(0.82, "rgba(255,255,255,0.06)");
        grad.addColorStop(1, "rgba(0,0,0,0.22)");
        ectx.fillStyle = baseCol;
        ectx.fillRect(x0, 0, gw + 1, ec.height);
        ectx.fillStyle = grad;
        ectx.fillRect(x0, 0, gw + 1, ec.height);
      }
      // Crisp decorative equator chevron band (no floating torus donut!)
      ectx.fillStyle = "#111827";
      ectx.fillRect(0, 212, ec.width, 6);
      ectx.fillRect(0, 294, ec.width, 6);
      for (let g = 0; g < gores; g++) {
        const x0 = g * gw;
        ectx.fillStyle = g % 2 === 0 ? "#fbbf24" : "#fef3c7";
        ectx.beginPath();
        ectx.moveTo(x0, 256);
        ectx.lineTo(x0 + gw * 0.5, 218);
        ectx.lineTo(x0 + gw, 256);
        ectx.lineTo(x0 + gw * 0.5, 294);
        ectx.closePath();
        ectx.fill();
      }
      // Horizontal stitched load-tape panel seams
      ectx.strokeStyle = "rgba(15,23,42,0.26)";
      ectx.lineWidth = 2;
      for (let y = 48; y < ec.height; y += 52) {
        ectx.beginPath();
        ectx.moveTo(0, y);
        ectx.lineTo(ec.width, y);
        ectx.stroke();
      }
      // Vertical load-tape seams between gores
      ectx.strokeStyle = "rgba(15,23,42,0.34)";
      ectx.lineWidth = 3;
      for (let g = 0; g <= gores; g++) {
        ectx.beginPath();
        ectx.moveTo(g * gw, 0);
        ectx.lineTo(g * gw, ec.height);
        ectx.stroke();
      }
      // Nomex dark heat-resistant throat band at bottom
      ectx.fillStyle = "#1e293b";
      ectx.fillRect(0, ec.height - 34, ec.width, 34);
      envelopeTex = new THREE.CanvasTexture(ec);
      envelopeTex.colorSpace = THREE.SRGBColorSpace;
      envelopeTex.wrapS = THREE.RepeatWrapping;
      envelopeTex.anisotropy = 4;
    }

    const wc = document.createElement("canvas");
    wc.width = 256;
    wc.height = 256;
    const wctx = wc.getContext("2d");
    if (wctx) {
      wctx.fillStyle = "#8a5a2b";
      wctx.fillRect(0, 0, 256, 256);
      // Horizontal woven rattan reeds
      for (let y = 0; y < 256; y += 8) {
        for (let x = 0; x < 256; x += 16) {
          const offset = ((y / 8) % 2) * 8;
          const rx = (x + offset) % 256;
          const g = wctx.createLinearGradient(rx, y, rx, y + 7);
          g.addColorStop(0, "#c8965a");
          g.addColorStop(0.5, "#a36c36");
          g.addColorStop(1, "#6b421c");
          wctx.fillStyle = g;
          wctx.fillRect(rx + 1, y + 1, 14, 6);
        }
      }
      // Subtle vertical rattan stakes
      wctx.fillStyle = "rgba(62,36,14,0.35)";
      for (let x = 0; x < 256; x += 16) {
        wctx.fillRect(x, 0, 2, 256);
      }
      wickerTex = new THREE.CanvasTexture(wc);
      wickerTex.colorSpace = THREE.SRGBColorSpace;
      wickerTex.wrapS = THREE.RepeatWrapping;
      wickerTex.wrapT = THREE.RepeatWrapping;
      wickerTex.repeat.set(2, 1.4);
      wickerTex.anisotropy = 4;
    }
  }

  // Authentic teardrop hot-air balloon profile (LatheGeometry with 16 scalloped gore ribs)
  const teardropPts: THREE.Vector2[] = [
    new THREE.Vector2(1.12, 3.25), // open throat mouth
    new THREE.Vector2(1.38, 3.85),
    new THREE.Vector2(2.05, 4.75),
    new THREE.Vector2(2.95, 5.85),
    new THREE.Vector2(3.85, 7.10),
    new THREE.Vector2(4.48, 8.40),
    new THREE.Vector2(4.72, 9.65), // widest equator
    new THREE.Vector2(4.56, 10.85),
    new THREE.Vector2(3.98, 11.95),
    new THREE.Vector2(3.02, 12.82),
    new THREE.Vector2(1.80, 13.38),
    new THREE.Vector2(0.65, 13.66),
    new THREE.Vector2(0.0, 13.74), // crown top
  ];
  const envelopeGeo = new THREE.LatheGeometry(teardropPts, 64);
  // Subtle 16-gore scalloped pillow inflation along circumference
  const envPos = envelopeGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < envPos.count; i++) {
    const vx = envPos.getX(i);
    const vy = envPos.getY(i);
    const vz = envPos.getZ(i);
    const r = Math.hypot(vx, vz);
    if (r > 0.25) {
      const theta = Math.atan2(vz, vx);
      const bulge = 1 + 0.024 * Math.abs(Math.sin(theta * 8)) * THREE.MathUtils.smoothstep(vy, 3.3, 6.2);
      envPos.setX(i, vx * bulge);
      envPos.setZ(i, vz * bulge);
    }
  }
  envelopeGeo.computeVertexNormals();
  const envelope = new THREE.Mesh(
    envelopeGeo,
    new THREE.MeshStandardMaterial({
      map: envelopeTex,
      color: envelopeTex ? 0xffffff : 0xdc2626,
      emissive: 0xff7a1a,
      emissiveIntensity: 0.14,
      roughness: 0.52,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }),
  );
  // Crown deflation cap ring
  const crownCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.52, 0.08, 20),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 }),
  );
  crownCap.position.y = 13.73;

  // Hollow woven wicker gondola basket (4 walls + wood floor + padded leather bolster rim + skids + propane tanks)
  const basketGroup = new THREE.Group();
  const wickerMat = new THREE.MeshStandardMaterial({
    map: wickerTex,
    color: wickerTex ? 0xffffff : 0x9a6432,
    roughness: 0.90,
    metalness: 0.02,
  });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x4a2511, roughness: 0.58, metalness: 0.05 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3618, roughness: 0.82 });
  const bw = 1.78, bd = 1.56, bh = 1.08, wallT = 0.09;
  const bFloor = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.10, bd), woodMat);
  bFloor.position.y = 0.05;
  const wallF = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, wallT), wickerMat);
  wallF.position.set(0, 0.08 + bh / 2, bd / 2 - wallT / 2);
  const wallB = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, wallT), wickerMat);
  wallB.position.set(0, 0.08 + bh / 2, -bd / 2 + wallT / 2);
  const wallL = new THREE.Mesh(new THREE.BoxGeometry(wallT, bh, bd - wallT * 2), wickerMat);
  wallL.position.set(-bw / 2 + wallT / 2, 0.08 + bh / 2, 0);
  const wallR = new THREE.Mesh(new THREE.BoxGeometry(wallT, bh, bd - wallT * 2), wickerMat);
  wallR.position.set(bw / 2 - wallT / 2, 0.08 + bh / 2, 0);
  basketGroup.add(bFloor, wallF, wallB, wallL, wallR);
  // Hardwood bottom skids
  for (const sx of [-0.66, 0.66]) {
    const skid = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, bd + 0.12), woodMat);
    skid.position.set(sx, -0.02, 0);
    basketGroup.add(skid);
  }
  // Padded leather bolster rails along top edge of basket
  const rimY = 0.08 + bh + 0.03;
  for (const rz of [-bd / 2 + 0.045, bd / 2 - 0.045]) {
    const rail = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, bw - 0.10, 6, 12), leatherMat);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(0, rimY, rz);
    basketGroup.add(rail);
  }
  for (const rx of [-bw / 2 + 0.045, bw / 2 - 0.045]) {
    const rail = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, bd - 0.10, 6, 12), leatherMat);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(rx, rimY, 0);
    basketGroup.add(rail);
  }
  // Corner vertical leather reinforcements & 2 brushed-aluminum propane tanks inside rear corners
  const tankMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.34, metalness: 0.72 });
  for (const [tx, tz] of [[-0.64, -0.52], [0.64, -0.52]] as const) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.88, 16), tankMat);
    tank.position.set(tx, 0.54, tz);
    const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.12, 10), new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.3, metalness: 0.8 }));
    valve.position.set(tx, 1.02, tz);
    basketGroup.add(tank, valve);
  }

  // Stainless steel burner frame + twin burner coils suspended cleanly on 4 corner uprights
  const burnerFrameY = 2.38;
  const burnerFrame = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.06, 0.86), engineMetal);
  burnerFrame.position.y = burnerFrameY;
  const burnerCoils = new THREE.Group();
  burnerCoils.position.y = burnerFrameY + 0.14;
  for (const bx of [-0.18, 0.18]) {
    const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.24, 16, 1, true), engineMetal);
    coil.position.x = bx;
    burnerCoils.add(coil);
  }
  // Layered volumetric burner flame (outer warm orange + inner bright white-blue jet core)
  const burnerFlame = new THREE.Group();
  burnerFlame.position.y = burnerFrameY + 0.28;
  const outerFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.24, 0.92, 16),
    new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.82, depthWrite: false }),
  );
  outerFlame.position.y = 0.44;
  const innerFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.12, 0.58, 12),
    new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.95, depthWrite: false }),
  );
  innerFlame.position.y = 0.28;
  burnerFlame.add(outerFlame, innerFlame);

  // Connect 4 basket corners -> burner frame uprights -> 8 splayed steel cables to envelope throat
  const addStrut = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, radius: number, mat: THREE.Material) => {
    const start = new THREE.Vector3(ax, ay, az);
    const end = new THREE.Vector3(bx, by, bz);
    const len = start.distanceTo(end);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 8), mat);
    mesh.position.copy(start).lerp(end, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.sub(start).normalize());
    balloonGroup.add(mesh);
  };
  const corners: Array<[number, number]> = [[-0.82, -0.71], [0.82, -0.71], [-0.82, 0.71], [0.82, 0.71]];
  const framePts: Array<[number, number]> = [[-0.41, -0.41], [0.41, -0.41], [-0.41, 0.41], [0.41, 0.41]];
  for (let i = 0; i < 4; i++) {
    const [cx, cz] = corners[i]!;
    const [fx, fz] = framePts[i]!;
    // Padded corner upright pole from basket rim to burner frame
    addStrut(cx, rimY - 0.05, cz, fx, burnerFrameY, fz, 0.032, leatherMat);
    // Twin splayed steel suspension cables from burner frame up to the envelope throat ring
    const baseAngle = Math.atan2(fz, fx);
    for (const dAng of [-0.24, 0.24]) {
      const ang = baseAngle + dAng;
      addStrut(fx, burnerFrameY, fz, Math.cos(ang) * 1.12, 3.30, Math.sin(ang) * 1.12, 0.014, engineMetal);
    }
  }
  balloonGroup.add(basketGroup, burnerFrame, burnerCoils, burnerFlame, envelope, crownCap, balloonSeatSocket);

  // 8b. 🪂 Coastal Paraglider (Overhead Arched 14-Cell Ram-Air Wing + Harness + Taut Risers)
  const paragliderGroup = new THREE.Group();
  paragliderGroup.visible = false;
  root.add(paragliderGroup);
  const paraSeatSocket = new THREE.Object3D();
  paraSeatSocket.position.set(0, 0.08, 0);

  // Crisp multi-color striped ram-air canopy texture
  let paraTex: THREE.CanvasTexture | null = null;
  if (typeof document !== "undefined") {
    const pc = document.createElement("canvas");
    pc.width = 512;
    pc.height = 256;
    const pctx = pc.getContext("2d");
    if (pctx) {
      // Base ivory-white with vibrant cyan/coral/navy aerodynamic stripes across chord
      pctx.fillStyle = "#f8fafc";
      pctx.fillRect(0, 0, 512, 256);
      pctx.fillStyle = "#0ea5e9";
      pctx.fillRect(0, 0, 512, 74);
      pctx.fillStyle = "#f97316";
      pctx.fillRect(0, 74, 512, 34);
      pctx.fillStyle = "#0f172a";
      pctx.fillRect(0, 212, 512, 44);
      // Wingtip accents
      pctx.fillStyle = "#ef4444";
      pctx.fillRect(0, 0, 52, 256);
      pctx.fillRect(460, 0, 52, 256);
      // 14 ram-air cell rib seams
      pctx.strokeStyle = "rgba(15,23,42,0.34)";
      pctx.lineWidth = 2;
      for (let c = 0; c <= 14; c++) {
        const cx = (c / 14) * 512;
        pctx.beginPath();
        pctx.moveTo(cx, 0);
        pctx.lineTo(cx, 256);
        pctx.stroke();
      }
      paraTex = new THREE.CanvasTexture(pc);
      paraTex.colorSpace = THREE.SRGBColorSpace;
      paraTex.anisotropy = 4;
    }
  }

  // Parametric overhead arched crescent ram-air canopy (center y=4.65m ABOVE pilot, wingtips x=±4.6m y=3.55m)
  const paraSpanSegs = 28;
  const paraChordSegs = 8;
  const wingCenterY = 4.65;
  const archDrop = 1.10;
  const halfSpan = 4.6;
  const canopyPoint = (u: number, v: number, isTop: boolean): [number, number, number] => {
    // u in [-1, 1] across span; v in [0, 1] from leading edge (+Z) to trailing edge (-Z)
    const archAngle = u * 0.62;
    const x = Math.sin(archAngle) * (halfSpan / Math.sin(0.62));
    const yBase = wingCenterY - (1 - Math.cos(archAngle)) * (archDrop / (1 - Math.cos(0.62)));
    // Elliptical crescent chord tapering smoothly toward wingtips
    const chord = 2.15 * Math.sqrt(Math.max(0.18, 1 - u * u * 0.78));
    const sweepBack = u * u * 0.62;
    const z = (0.45 - v) * chord - sweepBack;
    // Airfoil camber + cell pillow bulge
    const camber = Math.sin(v * Math.PI) * 0.24 * (1 - Math.abs(u) * 0.35);
    const cellBulge = Math.abs(Math.sin(u * Math.PI * 7)) * 0.055 * Math.sin(v * Math.PI);
    const thickness = isTop ? camber + cellBulge : camber * 0.22;
    return [x, yBase + thickness, z];
  };
  const paraPos: number[] = [];
  const paraUv: number[] = [];
  const paraIdx: number[] = [];
  const pushSurface = (isTop: boolean) => {
    const baseVertex = paraPos.length / 3;
    for (let i = 0; i <= paraSpanSegs; i++) {
      const u = (i / paraSpanSegs) * 2 - 1;
      for (let j = 0; j <= paraChordSegs; j++) {
        const v = j / paraChordSegs;
        const [px, py, pz] = canopyPoint(u, v, isTop);
        paraPos.push(px, py, pz);
        paraUv.push(i / paraSpanSegs, v);
      }
    }
    const stride = paraChordSegs + 1;
    for (let i = 0; i < paraSpanSegs; i++) {
      for (let j = 0; j < paraChordSegs; j++) {
        const a = baseVertex + i * stride + j;
        const b = baseVertex + (i + 1) * stride + j;
        const c = baseVertex + (i + 1) * stride + j + 1;
        const d = baseVertex + i * stride + j + 1;
        if (isTop) paraIdx.push(a, b, c, a, c, d);
        else paraIdx.push(a, c, b, a, d, c);
      }
    }
  };
  pushSurface(true);
  pushSurface(false);
  const paraWingGeo = new THREE.BufferGeometry();
  paraWingGeo.setAttribute("position", new THREE.Float32BufferAttribute(paraPos, 3));
  paraWingGeo.setAttribute("uv", new THREE.Float32BufferAttribute(paraUv, 2));
  paraWingGeo.setIndex(paraIdx);
  paraWingGeo.computeVertexNormals();
  const paraWing = new THREE.Mesh(
    paraWingGeo,
    new THREE.MeshStandardMaterial({
      map: paraTex,
      color: paraTex ? 0xffffff : 0x0ea5e9,
      roughness: 0.45,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }),
  );

  // Sleek contoured paraglider backpack + snug seated sling hugging the pilot's actual hips (y≈0.58) & back (y≈0.62..1.18)
  const harnessMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.62, metalness: 0.08 });
  const harnessAccent = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 });
  // Rounded ergonomic reserve parachute backpack snug against upper/mid back
  const reservePack = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.34, 8, 16), harnessMat);
  reservePack.scale.set(1.18, 1.0, 0.68);
  reservePack.position.set(0, 0.94, -0.22);
  reservePack.rotation.x = -0.10;
  const packAccent = new THREE.Mesh(new THREE.CapsuleGeometry(0.185, 0.06, 6, 14), harnessAccent);
  packAccent.scale.set(1.18, 1.0, 0.70);
  packAccent.position.set(0, 1.04, -0.23);
  // Contoured under-hip fabric seat sling right beneath seated pilot's hips (no floating box below feet!)
  const seatSling = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.24, 6, 14), harnessMat);
  seatSling.rotation.z = Math.PI / 2;
  seatSling.scale.set(0.45, 1.0, 1.35);
  seatSling.position.set(0, 0.54, 0.02);
  paragliderGroup.add(reservePack, packAccent, seatSling);

  // 12 taut suspension lines fanning cleanly UPWARD from pilot's left/right shoulder carabiners to overhead canopy
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.2 });
  for (const side of [-1, 1] as const) {
    const riserOrigin = new THREE.Vector3(side * 0.24, 1.24, -0.04);
    // Snug shoulder & hip webbing strap from seat sling up to carabiner
    const harnessAnchor = new THREE.Vector3(side * 0.20, 0.58, -0.02);
    const riserLen = harnessAnchor.distanceTo(riserOrigin);
    const riserMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, riserLen, 6), harnessAccent);
    riserMesh.position.copy(harnessAnchor).lerp(riserOrigin, 0.5);
    riserMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), riserOrigin.clone().sub(harnessAnchor).normalize());
    paragliderGroup.add(riserMesh);

    for (const uFrac of [0.16, 0.46, 0.78]) {
      for (const vFrac of [0.22, 0.66]) {
        const [tx, ty, tz] = canopyPoint(side * uFrac, vFrac, false);
        const target = new THREE.Vector3(tx, ty, tz);
        const len = riserOrigin.distanceTo(target);
        const line = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, len, 5), lineMat);
        line.position.copy(riserOrigin).lerp(target, 0.5);
        line.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), target.clone().sub(riserOrigin).normalize());
        paragliderGroup.add(line);
      }
    }
  }
  paragliderGroup.add(paraWing, paraSeatSocket);

  // 8c. 🛶 Sleek Sculpted Sea-Touring Kayak + Contoured Coaming + Curved Spoon Paddle
  const kayakGroup = new THREE.Group();
  kayakGroup.visible = false;
  root.add(kayakGroup);
  const kayakSeatSocket = new THREE.Object3D();
  // Unified origin socket at waterline; motionBinding.ts seats paddler deep inside cockpit & IK-locks hands to paddle
  kayakSeatSocket.position.set(0, 0, 0);
  // Sculpted double-ended sea-kayak hull with upturned bow/stern rocker & hydrodynamic V-chine
  const kShape = new THREE.Shape();
  kShape.moveTo(0, 2.48); // razor-tapered bow
  kShape.bezierCurveTo(0.18, 1.98, 0.39, 1.05, 0.38, 0.05);
  kShape.bezierCurveTo(0.37, -0.95, 0.20, -1.92, 0, -2.42); // sleek tapered stern
  kShape.bezierCurveTo(-0.20, -1.92, -0.37, -0.95, -0.38, 0.05);
  kShape.bezierCurveTo(-0.39, 1.05, -0.18, 1.98, 0, 2.48);
  const kHullGeo = new THREE.ExtrudeGeometry(kShape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.095,
    bevelSize: 0.055,
    bevelSegments: 6,
    curveSegments: 28,
  });
  kHullGeo.rotateX(-Math.PI / 2);
  // Apply subtle upward bow/stern rocker curve so the kayak slices waves cleanly instead of looking flat
  const kPos = kHullGeo.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < kPos.count; i++) {
    const px = kPos.getX(i);
    const py = kPos.getY(i);
    const pz = kPos.getZ(i);
    const absZ = Math.abs(pz);
    const rocker = Math.max(0, (absZ - 1.15) / 1.35);
    const crown = py > 0.14 ? (1 - Math.min(1, (px * px) / 0.16)) * 0.055 : 0;
    const vBottom = py < 0.06 ? Math.abs(px) * 0.14 : 0;
    kPos.setY(i, py + rocker * rocker * 0.16 + crown + vBottom);
  }
  kHullGeo.computeVertexNormals();
  const kayakHullMat = new THREE.MeshPhysicalMaterial({ color: 0x0284c7, roughness: 0.14, metalness: 0.12, clearcoat: 1.0, clearcoatRoughness: 0.06 });
  const kayakHull = new THREE.Mesh(kHullGeo, kayakHullMat);
  kayakHull.position.y = 0.05;
  // Crisp white shearline accent trim & tapered racing stripe along bow/stern decks
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.24 });
  const bowStripe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.012, 1.45), trimMat);
  bowStripe.position.set(0, 0.415, 1.25);
  bowStripe.rotation.x = -0.05;
  const sternStripe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.012, 1.38), trimMat);
  sternStripe.position.set(0, 0.41, -1.25);
  sternStripe.rotation.x = 0.05;
  // Flush rubberized dry-storage hatches (bow & stern) + elastic deck bungee cords
  const hatchMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.55 });
  const bowHatch = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.155, 0.025, 20), hatchMat);
  bowHatch.position.set(0, 0.418, 1.24);
  const sternHatch = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.175, 0.025, 20), hatchMat);
  sternHatch.scale.set(0.92, 1, 1.28);
  sternHatch.position.set(0, 0.412, -1.24);
  const bungeeMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 });
  for (const bz of [0.82, 1.56, -0.86, -1.58]) {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.44, 6), bungeeMat);
    cord.rotation.z = Math.PI / 2;
    cord.position.set(0, 0.425, bz);
    kayakGroup.add(cord);
  }
  // Contoured recessed cockpit coaming, dark interior well & curved ergonomic seatback
  const coaming = new THREE.Mesh(
    new THREE.TorusGeometry(0.32, 0.036, 14, 32),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.42 }),
  );
  coaming.rotation.x = Math.PI / 2;
  coaming.scale.set(0.84, 1.44, 1);
  coaming.position.set(0, 0.42, -0.05);
  const kayakWell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.26, 0.24, 24),
    new THREE.MeshStandardMaterial({ color: 0x070b14, roughness: 0.94 }),
  );
  kayakWell.scale.set(0.80, 1, 1.40);
  kayakWell.position.set(0, 0.30, -0.05);
  // Curved half-cylinder ergonomic backrest (replaces boxy orange brick!)
  const kayakBackrest = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.23, 0.22, 18, 1, true, Math.PI * 0.72, Math.PI * 0.56),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6, side: THREE.DoubleSide }),
  );
  kayakBackrest.position.set(0, 0.44, -0.18);
  // Double-bladed carbon kayak paddle with drip rings & sculpted asymmetric spoon blades
  const kayakPaddle = new THREE.Group();
  kayakPaddle.position.set(0, 0.56, 0.34);
  const paddleShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 2.18, 12), engineMetal);
  paddleShaft.rotation.z = Math.PI / 2;
  const bladeColorMat = new THREE.MeshPhysicalMaterial({ color: 0xf97316, roughness: 0.2, metalness: 0.08, clearcoat: 0.85 });
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, -0.018);
  bladeShape.bezierCurveTo(0.14, -0.085, 0.36, -0.098, 0.48, -0.045);
  bladeShape.quadraticCurveTo(0.52, 0, 0.48, 0.045);
  bladeShape.bezierCurveTo(0.36, 0.098, 0.14, 0.085, 0, 0.018);
  bladeShape.closePath();
  const spoonGeo = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.004, bevelSegments: 2, curveSegments: 14 });
  spoonGeo.translate(0, 0, -0.006);
  const dripRingGeo = new THREE.TorusGeometry(0.026, 0.007, 8, 16);
  dripRingGeo.rotateY(Math.PI / 2);
  for (const side of [-1, 1] as const) {
    const blade = new THREE.Mesh(spoonGeo, bladeColorMat);
    blade.position.set(side * 0.88, 0, 0);
    if (side < 0) blade.rotation.y = Math.PI;
    blade.rotation.x = side > 0 ? 0.36 : -0.36;
    const drip = new THREE.Mesh(dripRingGeo, hatchMat);
    drip.position.set(side * 0.76, 0, 0);
    kayakPaddle.add(blade, drip);
  }
  kayakPaddle.add(paddleShaft);
  kayakGroup.add(kayakHull, bowStripe, sternStripe, bowHatch, sternHatch, coaming, kayakWell, kayakBackrest, kayakPaddle, kayakSeatSocket);

  // 8d. 🚴 Carbon-Fiber Diamond-Frame Road Bike + Spoked Wheels + Rotating Crankset & Pedals
  const bikeGroup = new THREE.Group();
  bikeGroup.visible = false;
  root.add(bikeGroup);
  const bikeSeatSocket = new THREE.Object3D();
  // Unified origin socket at bike ground; motionBinding.ts locks hips to saddle, hands to bars, feet to rotating pedals!
  bikeSeatSocket.position.set(0, 0, 0);
  const bikeFrameMat = new THREE.MeshPhysicalMaterial({ color: 0x10b981, metalness: 0.55, roughness: 0.22, clearcoat: 0.9 });
  const bikeTube = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, r = 0.024, mat: THREE.Material = bikeFrameMat) => {
    const s = new THREE.Vector3(ax, ay, az);
    const e = new THREE.Vector3(bx, by, bz);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, s.distanceTo(e), 10), mat);
    m.position.copy(s).lerp(e, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), e.sub(s).normalize());
    bikeGroup.add(m);
  };
  // Authentic tubular diamond frame: bottom bracket (z=0.02) -> head tube -> seat tube -> forks -> stays
  bikeTube(0, 0.36, 0.02, 0, 0.86, -0.26, 0.024); // seat tube
  bikeTube(0, 0.86, -0.26, 0, 0.90, 0.44, 0.022); // top tube
  bikeTube(0, 0.36, 0.02, 0, 0.84, 0.46, 0.028); // aero down tube
  bikeTube(0, 0.80, 0.48, 0, 0.98, 0.43, 0.024); // head tube
  for (const sx of [-0.045, 0.045]) {
    bikeTube(sx, 0.82, 0.47, sx, 0.36, 0.72, 0.016); // front fork blades
    bikeTube(sx, 0.36, 0.02, sx, 0.36, -0.74, 0.014); // chainstays
    bikeTube(sx, 0.82, -0.24, sx, 0.36, -0.74, 0.013); // seatstays
  }
  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.045, 0.28), bladeMat);
  saddle.position.set(0, 0.94, -0.27);
  // Rotating crankset with chainring, opposed crank arms & self-leveling left/right pedals
  const bikeCrankGroup = new THREE.Group();
  bikeCrankGroup.position.set(0, 0.36, 0.02);
  const crank = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.022, 18), engineMetal);
  crank.rotation.z = Math.PI / 2;
  crank.position.set(0.045, 0, 0);
  bikeCrankGroup.add(crank);
  const bikePedals: THREE.Mesh[] = [];
  for (const side of [-1, 1] as const) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.16, 0.026), engineMetal);
    arm.position.set(side * 0.075, side * 0.075, 0);
    const pedal = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.022, 0.11), bladeMat);
    pedal.position.set(side * 0.135, side * 0.145, 0);
    bikeCrankGroup.add(arm, pedal);
    bikePedals.push(pedal);
  }
  const bikeBar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.50, 10), bladeMat);
  bikeBar.rotation.z = Math.PI / 2;
  bikeBar.position.set(0, 1.00, 0.45);
  // Spoked deep-section carbon wheels with metallic hubs & brake rotors
  const makeRoadWheel = (zPos: number) => {
    const wg = new THREE.Group();
    wg.position.set(0, 0.36, zPos);
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.028, 10, 28), bladeMat);
    tire.rotation.y = Math.PI / 2;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.305, 0.016, 8, 28), engineMetal);
    rim.rotation.y = Math.PI / 2;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.09, 12), engineMetal);
    hub.rotation.z = Math.PI / 2;
    wg.add(tire, rim, hub);
    for (let s = 0; s < 6; s++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.60, 4), engineMetal);
      spoke.rotation.x = (s * Math.PI) / 6;
      wg.add(spoke);
    }
    return wg;
  };
  const bikeWheelF = makeRoadWheel(0.72);
  const bikeWheelR = makeRoadWheel(-0.74);
  bikeGroup.add(saddle, bikeCrankGroup, bikeBar, bikeWheelF, bikeWheelR, bikeSeatSocket);

  // 8e. 🎸 Beach Bonfire Music Festival Stage (Metallic Truss Rig + Spotlights + PA Speakers + Live Crowd)
  const concertGroup = new THREE.Group();
  concertGroup.visible = false;
  courtGroup.add(concertGroup);
  const stageDeck = new THREE.Mesh(
    new THREE.BoxGeometry(11.6, 0.45, 6.8),
    new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.45, metalness: 0.25 }),
  );
  stageDeck.position.set(0, 0.225, -4.6);
  const trussMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.78, roughness: 0.26 });
  for (const tx of [-5.4, 5.4]) {
    for (const tz of [-1.5, -7.6]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 5.4, 10), trussMat);
      col.position.set(tx, 2.7, tz);
      concertGroup.add(col);
    }
    // Dual PA line-array speaker towers flanking stage
    const paBox = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.4, 0.75), new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 }));
    paBox.position.set(tx * 0.92, 1.65, -2.2);
    concertGroup.add(paBox);
  }
  const topTruss = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.26, 0.26), trussMat);
  topTruss.position.set(0, 5.2, -1.6);
  const backTruss = topTruss.clone();
  backTruss.position.z = -7.5;
  const stageArch = new THREE.Mesh(
    new THREE.TorusGeometry(5.2, 0.16, 12, 32, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xec4899, emissive: 0xec4899, emissiveIntensity: 0.95, roughness: 0.2 }),
  );
  stageArch.position.set(0, 0.45, -7.2);
  const stageSpotMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false });
  const stageSpots: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const beam = new THREE.Mesh(new THREE.ConeGeometry(1.5, 5.4, 14, 1, true), stageSpotMat);
    beam.position.set(-3.3 + i * 2.2, 2.6, -2.2);
    beam.rotation.x = 0.24;
    concertGroup.add(beam);
    stageSpots.push(beam);
  }
  const eqBars: THREE.Mesh[] = [];
  const eqColors = [0xec4899, 0xa855f7, 0x38bdf8, 0xfacc15, 0x22c55e];
  for (let i = 0; i < 5; i++) {
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 2.0, 0.22),
      new THREE.MeshStandardMaterial({ color: eqColors[i]!, emissive: eqColors[i]!, emissiveIntensity: 0.85, roughness: 0.25 }),
    );
    bar.position.set((i - 2) * 1.4, 1.45, -7.2);
    concertGroup.add(bar);
    eqBars.push(bar);
  }
  concertGroup.add(stageDeck, topTruss, backTruss, stageArch);

  // 8f. 🤿 Dapeng Coral Reef Scuba Diving (Articulated Sea Turtle + Branching Corals + Swaying Kelp + Caustics)
  const scubaGroup = new THREE.Group();
  scubaGroup.visible = false;
  courtGroup.add(scubaGroup);
  const seaTurtle = new THREE.Group();
  const turtleShell = new THREE.Mesh(
    new THREE.SphereGeometry(0.76, 24, 16),
    new THREE.MeshPhysicalMaterial({ color: 0x15803d, roughness: 0.28, clearcoat: 0.65 }),
  );
  turtleShell.scale.set(1.08, 0.38, 1.32);
  const turtleRim = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.06, 10, 28), new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.45 }));
  turtleRim.rotation.x = Math.PI / 2;
  turtleRim.scale.set(1.06, 1.28, 1);
  const turtleSkinMat = new THREE.MeshPhysicalMaterial({ color: 0x4ade80, roughness: 0.42, clearcoat: 0.35 });
  const turtleHead = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), turtleSkinMat);
  turtleHead.scale.set(0.85, 0.72, 1.15);
  turtleHead.position.set(0, -0.02, 1.14);
  const turtleFrontFlippers: THREE.Mesh[] = [];
  for (const side of [-1, 1] as const) {
    const frontFlipper = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 10), turtleSkinMat);
    frontFlipper.scale.set(1.55, 0.16, 0.52);
    frontFlipper.position.set(side * 1.05, -0.06, 0.35);
    frontFlipper.rotation.y = side * -0.38;
    turtleFrontFlippers.push(frontFlipper);
    const rearFlipper = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 8), turtleSkinMat);
    rearFlipper.scale.set(1.15, 0.14, 0.65);
    rearFlipper.position.set(side * 0.56, -0.08, -0.92);
    rearFlipper.rotation.y = side * 0.45;
    seaTurtle.add(frontFlipper, rearFlipper);
  }
  seaTurtle.add(turtleShell, turtleRim, turtleHead);
  seaTurtle.position.set(0, 1.8, -3.5);
  scubaGroup.add(seaTurtle);
  // Vibrant branching coral reef clusters & swaying kelp fronds on seabed
  const coralColors = [0xf43f5e, 0xf97316, 0xa855f7, 0x06b6d4, 0xec4899, 0xfacc15];
  for (let c = 0; c < 6; c++) {
    const ang = (c / 6) * Math.PI * 2 + 0.4;
    const rad = 2.6 + (c % 2) * 1.4;
    const coralMat = new THREE.MeshStandardMaterial({ color: coralColors[c]!, roughness: 0.62 });
    const coral = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42 + (c % 3) * 0.14, 1), coralMat);
    coral.scale.set(1.2, 0.75 + (c % 2) * 0.5, 1.1);
    coral.position.set(Math.cos(ang) * rad, 0.26, -2.2 + Math.sin(ang) * rad);
    scubaGroup.add(coral);
  }
  const kelpFronds: THREE.Mesh[] = [];
  const kelpMat = new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.55, side: THREE.DoubleSide });
  for (let k = 0; k < 8; k++) {
    const ka = (k / 8) * Math.PI * 2;
    const kr = 3.2 + (k % 3) * 0.9;
    const kelp = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.07, 1.9 + (k % 3) * 0.5, 6), kelpMat);
    kelp.position.set(Math.cos(ka) * kr, 0.95, -2.2 + Math.sin(ka) * kr);
    scubaGroup.add(kelp);
    kelpFronds.push(kelp);
  }

  // Lazy-loaded HD GLB outdoor scenery, wildlife & cheering concert crowd (browser-only, zero startup cost)
  const outdoorLoaded = new Set<string>();
  const outdoorMixers: THREE.AnimationMixer[] = [];
  const ensureOutdoorHdAssets = (kind: string) => {
    if (typeof window === "undefined" || outdoorLoaded.has(kind)) return;
    outdoorLoaded.add(kind);
    const loader = createGLTFLoader();
    const placeGlb = (
      url: string,
      parent: THREE.Group,
      placements: Array<{ x: number; y: number; z: number; h: number; ry?: number; animate?: boolean }>,
    ) => {
      void loader.loadAsync(url).then((gltf) => {
        if (disposed) return;
        const box = new THREE.Box3().setFromObject(gltf.scene);
        const rawH = Math.max(0.2, box.max.y - box.min.y);
        for (const p of placements) {
          const clone = cloneSkinned(gltf.scene) as THREE.Group;
          const sc = p.h / rawH;
          clone.scale.setScalar(sc);
          clone.position.set(p.x, p.y - box.min.y * sc, p.z);
          if (p.ry !== undefined) clone.rotation.y = p.ry;
          clone.traverse((n) => {
            if (n instanceof THREE.Mesh) {
              n.castShadow = false;
              n.receiveShadow = true;
            }
          });
          parent.add(clone);
          if (p.animate && gltf.animations && gltf.animations.length > 0) {
            const mx = new THREE.AnimationMixer(clone);
            mx.clipAction(gltf.animations[0]!).play();
            outdoorMixers.push(mx);
          }
        }
      }).catch(() => {});
    };

    if (kind === "camping") {
      placeGlb("./models/world/vegetation/old_olive_tree.glb", campGroup, [
        { x: -6.2, y: 0, z: -4.8, h: 5.4, ry: 0.4 },
        { x: 5.8, y: 0, z: -4.2, h: 4.8, ry: 2.1 },
      ]);
      placeGlb("./models/world/vegetation/roadside-shrub.glb", campGroup, [
        { x: -5.2, y: 0, z: 0.5, h: 1.0, ry: 0.8 },
        { x: 4.5, y: 0, z: -0.4, h: 0.9, ry: 1.9 },
      ]);
    } else if (kind === "wild_fishing") {
      placeGlb("./models/world/animals/Koi.glb", fishGroup, [
        { x: -0.9, y: -0.08, z: -3.2, h: 0.28, ry: 0.8, animate: true },
        { x: 0.8, y: -0.10, z: -3.9, h: 0.32, ry: -1.2, animate: true },
      ]);
      placeGlb("./models/world/animals/Duck.glb", fishGroup, [
        { x: -2.4, y: 0.02, z: -3.4, h: 0.45, ry: 0.9, animate: true },
      ]);
    } else if (kind === "wild_hiking" || kind === "expedition") {
      const grp = kind === "wild_hiking" ? hikeGroup : expGroup;
      placeGlb("./models/world/vegetation/old_olive_tree.glb", grp, [
        { x: -4.2, y: 0, z: -3.8, h: 5.2, ry: 0.7 },
        { x: 4.4, y: 0, z: -5.2, h: 5.6, ry: 2.4 },
      ]);
      placeGlb("./models/world/vegetation/roadside-shrub.glb", grp, [
        { x: -2.8, y: 0, z: -1.8, h: 0.95, ry: 0.3 },
        { x: 2.9, y: 0, z: -3.0, h: 1.05, ry: 1.7 },
      ]);
    } else if (kind === "hunting") {
      placeGlb("./models/world/animals/Deer.glb", huntGroup, [
        { x: -4.8, y: 0, z: -9.5, h: 1.55, ry: 0.65, animate: true },
      ]);
      placeGlb("./models/world/animals/Stag.glb", huntGroup, [
        { x: 4.9, y: 0, z: -11.5, h: 1.85, ry: -0.8, animate: true },
      ]);
      placeGlb("./models/world/vegetation/gba-banyan.glb", huntGroup, [
        { x: -7.5, y: 0, z: -8.5, h: 7.2, ry: 0.5 },
        { x: 7.8, y: 0, z: -9.8, h: 6.8, ry: 2.2 },
      ]);
    } else if (kind === "beach_concert") {
      // Load 4 real cheering remy.glb festival fans facing the stage
      void Promise.all([
        loader.loadAsync("./models/characters/remy.glb"),
        loader.loadAsync("./models/characters/anims/Cheering.glb").catch(() => null),
        loader.loadAsync("./models/characters/anims/Clapping.glb").catch(() => null),
      ]).then(([gltf, cheerGltf, clapGltf]) => {
        if (disposed) return;
        const box = new THREE.Box3().setFromObject(gltf.scene);
        const sc = 1.74 / Math.max(0.5, box.max.y - box.min.y);
        const clips = [cheerGltf?.animations?.[0], clapGltf?.animations?.[0]].filter(Boolean) as THREE.AnimationClip[];
        const fanSpots = [
          { x: -3.2, z: 2.4, col: 0xec4899 },
          { x: -1.6, z: 3.6, col: 0x38bdf8 },
          { x: 1.8, z: 3.4, col: 0xfacc15 },
          { x: 3.4, z: 2.2, col: 0xa855f7 },
        ];
        for (let i = 0; i < fanSpots.length; i++) {
          const fs = fanSpots[i]!;
          const fan = cloneSkinned(gltf.scene) as THREE.Group;
          fan.scale.setScalar(sc);
          fan.position.set(fs.x, -box.min.y * sc, fs.z);
          fan.rotation.y = Math.PI + (fs.x > 0 ? -0.25 : 0.25);
          fan.traverse((n) => {
            if (!(n instanceof THREE.Mesh)) return;
            n.castShadow = false;
            const mats = Array.isArray(n.material) ? n.material : [n.material];
            n.material = mats.map((m) => {
              const c = m.clone() as THREE.MeshStandardMaterial;
              if ((c.name || n.name || "").toLowerCase().includes("top")) c.color?.setHex(fs.col);
              return c;
            });
          });
          concertGroup.add(fan);
          if (clips.length > 0) {
            const mx = new THREE.AnimationMixer(fan);
            const act = mx.clipAction(clips[i % clips.length]!);
            act.time = i * 0.4;
            act.play();
            outdoorMixers.push(mx);
          }
        }
      }).catch(() => {});
    } else if (kind === "scuba_diving") {
      placeGlb("./models/world/animals/Koi.glb", scubaGroup, [
        { x: -2.2, y: 1.3, z: -2.8, h: 0.32, ry: 0.4, animate: true },
        { x: 2.4, y: 1.6, z: -3.4, h: 0.28, ry: -0.7, animate: true },
        { x: 0.5, y: 0.9, z: -1.8, h: 0.26, ry: 1.4, animate: true },
      ]);
    }
  };

  // 8g. ⛷️ Alpine Powder Skiing (Carving Skis Above Snow + Alpine Ski Boots + Hand-Aligned Poles)
  const skiGroup = new THREE.Group();
  skiGroup.visible = false;
  root.add(skiGroup);
  const skiSeatSocket = new THREE.Object3D();
  // Unified origin socket at snow base; motionBinding.ts locks feet inside ski boots & hands onto ski pole grips!
  skiSeatSocket.position.set(0, 0, 0);
  skiGroup.add(skiSeatSocket);
  const skiMat = new THREE.MeshPhysicalMaterial({ color: 0x0284c7, roughness: 0.16, metalness: 0.35, clearcoat: 0.95 });
  const skiStripeMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.25 });
  const skiBootMat = new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.28, clearcoat: 0.7 });
  const skiPoleGroups: THREE.Group[] = [];
  for (const sx of [-0.14, 0.14]) {
    // Wide carving alpine ski cleanly above snow top
    const ski = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.028, 1.66), skiMat);
    ski.position.set(sx, 0.02, -0.02);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.026, 0.30), skiStripeMat);
    tip.position.set(sx, 0.072, 0.90);
    tip.rotation.x = -0.46;
    const binding = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.048, 0.36), engineMetal);
    binding.position.set(sx, 0.052, -0.02);
    // Chunky alpine ski boot clipped into the binding cleanly enveloping any hero sneaker
    const skiBoot = new THREE.Mesh(new THREE.CapsuleGeometry(0.084, 0.21, 6, 12), skiBootMat);
    skiBoot.rotation.x = Math.PI / 2;
    skiBoot.position.set(sx, 0.125, 0.035);
    const skiCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.085, 0.23, 12), skiBootMat);
    skiCuff.position.set(sx, 0.215, -0.045);
    skiCuff.rotation.x = 0.18;
    // Ski pole pivoted at the hand grip (x=±0.28, y=0.92, z=0.36) angled cleanly back & slightly out
    const poleGrp = new THREE.Group();
    poleGrp.position.set(sx * 2.0, 0.92, 0.36);
    poleGrp.rotation.set(0.44, 0, sx > 0 ? 0.12 : -0.12);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.016, 0.14, 8), skiStripeMat);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.006, 1.12, 8), engineMetal);
    shaft.position.y = -0.58;
    const basket = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.009, 6, 14), bladeMat);
    basket.rotation.x = Math.PI / 2;
    basket.position.y = -1.04;
    poleGrp.add(grip, shaft, basket);
    skiPoleGroups.push(poleGrp);
    skiGroup.add(ski, tip, binding, skiBoot, skiCuff, poleGrp);
  }
  const skiSlopeGroup = new THREE.Group();
  skiSlopeGroup.visible = false;
  root.add(skiSlopeGroup);
  const snowField = new THREE.Mesh(
    new THREE.BoxGeometry(34, 0.08, 36),
    new THREE.MeshStandardMaterial({ color: 0xf0f9ff, roughness: 0.72, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
  );
  snowField.position.set(0, 0.05, -6.0);
  skiSlopeGroup.add(snowField);
  for (let i = 0; i < 6; i++) {
    const fCol = i % 2 === 0 ? 0xef4444 : 0x2563eb;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.9, 8), new THREE.MeshStandardMaterial({ color: fCol }));
    pole.position.set((i % 2 === 0 ? -4.2 : 4.2), 1.0, 4.0 - i * 4.2);
    skiSlopeGroup.add(pole);
  }

  const sportRigState: SportRigState = {
    mode: "none",
    speedMps: 0,
    roll: 0,
    crankAngle: 0,
    strideZ: 0,
    paddle: null,
    skiPoles: skiPoleGroups,
    trickTimer: 0,
    elapsed: 0,
  };

  // Projectile flight state for ball sports, wild fish & hunting arrows
  let ballFlightT = -1;
  let ballWillScore = false;
  let ballPowerShot = false;
  let lastPrimaryActionElapsed = -99;
  let lastSecondaryActionElapsed = -99;
  const ballStart = new THREE.Vector3();
  const ballEnd = new THREE.Vector3();

  const hideAllVisuals = () => {
    clearPortableGoal();
    footballHold = 0;
    airplaneGroup.visible = false;
    heliGroup.visible = false;
    evtolGroup.visible = false;
    droneGroup.visible = false;
    droneControllerGroup.visible = false;
    skateGroup.visible = false;
    rollerGroup.visible = false;
    surfGroup.visible = false;
    surfWaveGroup.visible = false;
    courtGroup.visible = false;
    bballGroup.visible = false;
    fballGroup.visible = false;
    ppGroup.visible = false;
    badmGroup.visible = false;
    rallyTargetRing.visible = false;
    aimArrowGroup.visible = false;
    campGroup.visible = false;
    fishGroup.visible = false;
    hikeGroup.visible = false;
    expGroup.visible = false;
    huntGroup.visible = false;
    balloonGroup.visible = false;
    paragliderGroup.visible = false;
    kayakGroup.visible = false;
    bikeGroup.visible = false;
    concertGroup.visible = false;
    scubaGroup.visible = false;
    skiGroup.visible = false;
    skiSlopeGroup.visible = false;
  };

  return {
    start(nextMode, origin) {
      hideAllVisuals();
      mode = nextMode;
      if (nextMode === "airplane" || nextMode === "helicopter" || nextMode === "drone") loadFlightVisual(nextMode);
      score = 0;
      aiScore = 0;
      combo = 0;
      trickTimer = 0;
      trickType = "none";
      ballFlightT = -1;
      lastPrimaryActionElapsed = -99;
      lastSecondaryActionElapsed = -99;
      rallyDir = "idle_serve";
      rallyHits = 0;
      rallyPower = false;
      sportsActionTimer = 0;
      pendingBallEventToast = "";
      pendingBallRewardYuan = 0;
      boostTimer = 0;
      baitBonus = false;
      eagleEyeTimer = 0;
      hikeStepPct = 0;
      trekKm = 0;
      droneCameraActive = false;
      returnAnchor.x = origin.x;
      returnAnchor.z = origin.z;

      const gy = groundHeightAt(origin.x, origin.z);
      craftYaw = 0;
      craftSpeedMps = 0;
      helicopterVelocity.set(0, 0);
      helicopterClimbMps = 0;
      flightTurnRate = 0;
      flightPitch = 0;
      flightRoll = 0;

      if (nextMode === "airplane") {
        craftAltOffset = 68;
        craftSpeedMps = 28;
        craftPos.set(origin.x, gy + craftAltOffset, origin.z);
        airplaneGroup.visible = true;
        airplaneGroup.position.copy(craftPos);
        spawnVfxBurst(craftPos.x, craftPos.y, craftPos.z, 0x38bdf8, 18, 8, 1.5, 0x38bdf8);
        lastEventText = "✈️ 已登机起飞！W/S 增减速，A/D 转向，空格爬升，C 下降。";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }
      if (nextMode === "hot_air_balloon") {
        craftAltOffset = 28;
        craftSpeedMps = 4;
        craftPos.set(origin.x, gy + craftAltOffset, origin.z);
        balloonGroup.visible = true;
        balloonGroup.position.copy(craftPos);
        spawnVfxBurst(craftPos.x, craftPos.y + 2.5, craftPos.z, 0xf97316, 16, 4.5, -2.5, 0xfacc15);
        lastEventText = "🎈 湾区观光热气球已点火升空！空格点火拉升，F 云端打卡，Shift 缓降！";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }
      if (nextMode === "paraglider") {
        craftAltOffset = 46;
        craftSpeedMps = 14;
        craftPos.set(origin.x, gy + craftAltOffset, origin.z);
        paragliderGroup.visible = true;
        paragliderGroup.position.copy(craftPos);
        spawnVfxBurst(craftPos.x, craftPos.y, craftPos.z, 0x22d3ee, 16, 5.5, 1.2, 0x06b6d4);
        lastEventText = "🪂 海岸滑翔伞已乘风起飞！WASD 御风滑翔，空格乘上升气流爬升，F 螺旋特技！";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }
      if (nextMode === "kayak") {
        craftAltOffset = 0.08;
        craftSpeedMps = 0;
        craftPos.set(origin.x, gy + 0.08, origin.z);
        kayakGroup.visible = true;
        kayakGroup.position.copy(craftPos);
        surfWaveGroup.visible = true;
        surfWaveGroup.position.set(origin.x, gy, origin.z);
        spawnVfxBurst(origin.x, gy + 0.3, origin.z, 0x7dd3fc, 16, 5.5, 8, 0x06b6d4);
        lastEventText = "🛶 深圳湾皮划艇已下水！WASD 自由划行，空格双桨冲刺，F 激流回旋！";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }
      if (nextMode === "coastal_cycling") {
        craftAltOffset = 0.02;
        craftSpeedMps = 0;
        craftPos.set(origin.x, gy + 0.02, origin.z);
        bikeGroup.visible = true;
        bikeGroup.position.copy(craftPos);
        lastEventText = "🚴 碳纤维公路车已就位绿道！WASD 骑行，空格摇车破风冲刺，F 抬车头特技！";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }
      if (nextMode === "skiing") {
        skiGroup.visible = true;
        skiSlopeGroup.visible = true;
        skiSlopeGroup.position.set(origin.x, gy, origin.z);
        craftPos.set(origin.x, gy + 0.06, origin.z);
        spawnVfxBurst(origin.x, gy + 0.5, origin.z, 0xe0f2fe, 18, 6, 8, 0x38bdf8);
        lastEventText = "⛷️ 已踏上双板进入 3D 粉雪回转赛道！WASD 压弯滑降，空格飞台大跳台，F 极速速降！";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }
      if (nextMode === "helicopter") {
        helicopterRoofContact = undefined;
        const top = Math.max(gy, origin.y ?? gy) + 5;
        const surface = castBuildingRay?.(droneNextPosition.set(origin.x, top, origin.z), down, top - gy);
        craftAltOffset = 22 + (surface == null ? 0 : top - surface - gy);
        craftPos.set(origin.x, gy + craftAltOffset, origin.z);
        helicopterCeiling = Math.max(220, craftAltOffset + 60);
        heliGroup.visible = true;
        heliGroup.position.copy(craftPos);
        spawnVfxBurst(craftPos.x, craftPos.y - 2, craftPos.z, 0xe2e8f0, 16, 6, 1.2, 0xe2e8f0);
        lastEventText = "🚁 观光直升机已悬停起飞！WASD 操纵周期变距杆，Q/E 脚蹬转机头，空格/C 控制总距。";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }
      if (nextMode === "flying_car") {
        // Start grounded in Land-Driving mode on 4 wheels; hold Space anytime to unfold rotor arms & take off vertically!
        craftAltOffset = 0;
        craftSpeedMps = 0;
        evtolArmDeploy = 0;
        craftPos.set(origin.x, gy, origin.z);
        evtolGroup.visible = true;
        evtolGroup.position.copy(craftPos);
        spawnVfxBurst(craftPos.x, craftPos.y + 0.8, craftPos.z, 0x22d3ee, 16, 6, 1.5, 0x22d3ee);
        lastEventText = "🚗🛸 陆空一体飞行超跑已就位！WASD 陆地驾驶，按住「空格」展开车顶旋翼垂直起飞，「C」降回路面行驶！";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }
      if (nextMode === "drone") {
        lastPilotPos.x = origin.x;
        lastPilotPos.z = origin.z;
        // Spawn the drone 4.5 m in front of the pilot at 2.6 m height so it is immediately
        // visible in frame (not 10 m straight overhead off-screen!).
        const fwdX = origin.x + Math.sin(craftYaw) * 4.5;
        const fwdZ = origin.z + Math.cos(craftYaw) * 4.5;
        const roof = castBuildingRay?.(droneNextPosition.set(fwdX, gy + 120, fwdZ), down, 120) ?? null;
        craftAltOffset = roof === null ? 2.6 : THREE.MathUtils.clamp(122 - roof, 2.6, 120);
        craftPos.set(fwdX, gy + craftAltOffset, fwdZ);
        droneGroup.visible = true;
        droneGroup.position.copy(craftPos);
        droneControllerGroup.visible = true;
        droneControllerGroup.position.set(origin.x + Math.sin(craftYaw) * 0.36, gy + 1.14, origin.z + Math.cos(craftYaw) * 0.36);
        droneControllerGroup.rotation.set(-0.42, craftYaw, 0);
        droneCameraActive = true;
        droneRthActive = false;
        droneFlightSec = 0;
        droneBatteryPct = 98;
        droneVSpeedMps = 0;
        dronePitchDeg = 0;
        droneRollDeg = 0;
        droneStickLX = 0;
        droneStickLY = 0;
        droneStickRX = 0;
        droneStickRY = 0;
        spawnVfxBurst(craftPos.x, craftPos.y, craftPos.z, 0xa855f7, 12, 4, 0.5);
        lastEventText = "🎮 3D 航拍无人机已起飞！WASD 操控飞行，空格上升、C 下降，右下角遥控器实时显示雷达与视角切换！";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }
      if (nextMode === "skateboard") {
        skateGroup.visible = true;
        craftPos.set(origin.x, gy, origin.z);
        skateGroup.position.copy(craftPos);
        skateGroup.rotation.set(0, craftYaw, 0);
        lastEventText = "🛹 已踏上 3D 枫木长板！空格豚跳尖翻，F 极速冲刺火花！";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }
      if (nextMode === "roller_skates") {
        rollerGroup.visible = true;
        craftPos.set(origin.x, gy, origin.z);
        rollerGroup.position.copy(craftPos);
        rollerGroup.rotation.set(0, craftYaw, 0);
        lastEventText = "🛼 已换上霓虹轮滑鞋！空格 360° 旋转，F 霓虹加速！";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }
      if (nextMode === "surfing") {
        surfGroup.visible = true;
        surfWaveGroup.visible = true;
        surfWaveGroup.position.set(origin.x, gy, origin.z);
        craftPos.set(origin.x, gy + 0.15, origin.z);
        spawnVfxBurst(origin.x, gy + 0.4, origin.z, 0x7dd3fc, 16, 6, 8, 0x38bdf8);
        lastEventText = "🏄 已抵达大梅沙冲浪区！空格浪尖腾空，F 贴浪切水！";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }

      // Courts & Outdoor Wilderness Venues
      courtGroup.visible = true;
      courtAnchor.x = origin.x;
      courtAnchor.y = gy;
      courtAnchor.z = origin.z;
      courtGroup.position.set(origin.x, gy, origin.z);

      if (nextMode === "basketball") {
        bballGroup.visible = true;
        ensureSportsHumanNpcs();
        // Reuse any existing real city park basketball hoop within 28 m (never spawn a duplicate hoop!)
        let nearestRim: { x: number; y: number; z: number } | null = null;
        let bestD2 = 28 * 28;
        scene.traverse((obj) => {
          if (obj.name === "park-bball-hoop" && obj.userData?.rimPos) {
            const rp = obj.userData.rimPos as { x: number; y: number; z: number };
            const d2 = (rp.x - origin.x) ** 2 + (rp.z - origin.z) ** 2;
            if (d2 < bestD2) {
              bestD2 = d2;
              nearestRim = rp;
            }
          }
        });
        if (nearestRim) {
          const rp = nearestRim as { x: number; y: number; z: number };
          bPortableCourt.visible = false;
          activeRimLocal.set(rp.x - courtAnchor.x, rp.y - courtAnchor.y, rp.z - courtAnchor.z);
          bDefender.position.set(activeRimLocal.x * 0.65, 0, activeRimLocal.z * 0.65);
          lastEventText = "🏀 已使用公园现成真实球场开打！空格「跳投三分」，F 键「烈焰暴扣」！";
          return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
        }
        bPortableCourt.visible = true;
        activeRimLocal.set(0, 3.05, -6.1);
        bDefender.position.set(1.4, 0, -3.2);
        lastEventText = "🏀 已步入 3D 街头篮球场！空格「跳投三分」，F 键「烈焰暴扣」！";
        return { spawnX: origin.x, spawnZ: origin.z + 3.2, toast: lastEventText };
      }
      if (nextMode === "football") {
        fballGroup.visible = true;
        ensureSportsHumanNpcs();
        fBall.position.set(0, 0.15, 0);
        // Reuse any existing real city park soccer goal within 45 m (never spawn a duplicate green box!)
        let nearestGoal: THREE.Object3D | undefined;
        let bestD2 = 45 * 45;
        scene.traverse((obj) => {
          if (obj.name !== "park-soccer-goal" || !obj.userData.goalDimensions) return;
          const gp = obj.getWorldPosition(new THREE.Vector3());
          const d2 = (gp.x - origin.x) ** 2 + (gp.z - origin.z) ** 2;
          if (d2 < bestD2) {
            bestD2 = d2;
            nearestGoal = obj;
          }
        });
        if (nearestGoal) {
          const gp = nearestGoal.getWorldPosition(new THREE.Vector3());
          const yaw = Math.atan2(nearestGoal.matrixWorld.elements[8], nearestGoal.matrixWorld.elements[10]);
          fPortablePitch.visible = false;
          const mouth = gp.sub(new THREE.Vector3(courtAnchor.x, courtAnchor.y, courtAnchor.z));
          footballGoal = createFootballGoal(mouth, yaw, nearestGoal.userData.goalDimensions);
          footballGoal.toWorld(keeper.position.set(0, 0, 0.65));
          footballGoal.toWorld(fDefender.position.set(0, 0, 4));
          lastEventText = "⚽ 已使用公园真实足球场开踢！空格「弧线射门」，F 键「倒挂金钩」！";
          return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
        }
        fPortablePitch.visible = true;
        footballGoal = createFootballGoal(new THREE.Vector3(0, 0, -8.5), 0, PORTABLE_GOAL);
        if (physics) {
          portableGoalColliders = createFootballGoal(
            new THREE.Vector3(origin.x, gy, origin.z - 8.5), 0, PORTABLE_GOAL,
          ).addColliders(physics);
        }
        keeper.position.set(0, 0, -7.8);
        fDefender.position.set(-2.2, 0, -3.4);
        lastEventText = "⚽ 已站上 3D 绿茵点球点！空格「弧线射门」，F 键「倒挂金钩」！";
        return { spawnX: origin.x, spawnZ: origin.z + 3.5, toast: lastEventText };
      }
      if (nextMode === "pingpong") {
        ppGroup.visible = true;
        ensureSportsHumanNpcs();
        lastEventText = "🏓 已就位 3D 国球蓝台！空格「暴冲扣杀」，F 键「弧圈旋球」！";
        return { spawnX: origin.x, spawnZ: origin.z + 2.05, toast: lastEventText };
      }
      if (nextMode === "badminton") {
        badmGroup.visible = true;
        ensureSportsHumanNpcs();
        lastEventText = "🏸 已步入 3D 羽毛球场！空格「跳起杀球」，F 键「网前小球」！";
        return { spawnX: origin.x, spawnZ: origin.z + 3.8, toast: lastEventText };
      }
      if (nextMode === "camping") {
        campGroup.visible = true;
        ensureOutdoorHdAssets("camping");
        spawnVfxBurst(origin.x, gy + 1.0, origin.z - 1.5, 0xf97316, 16, 4.5, -2.5, 0xf59e0b);
        lastEventText = "🏕️ 已抵达杨梅坑山海露营地！空格「添柴烤串」，F 键「放飞孔明灯」！";
        return { spawnX: origin.x, spawnZ: origin.z + 3.2, toast: lastEventText };
      }
      if (nextMode === "wild_fishing") {
        fishGroup.visible = true;
        ensureOutdoorHdAssets("wild_fishing");
        lastEventText = "🎣 已抵达深圳湾滨海木栈道钓台！空格「抛竿/提竿」，F 键「打窝诱鱼」！";
        return { spawnX: origin.x, spawnZ: origin.z + 1.8, toast: lastEventText };
      }
      if (nextMode === "wild_hiking") {
        hikeGroup.visible = true;
        ensureOutdoorHdAssets("wild_hiking");
        lastEventText = "🏔️ 已抵达梧桐山登山石阶步道起点！空格「冲刺登顶」，F 键「山顶打卡」！";
        return { spawnX: origin.x, spawnZ: origin.z + 2.4, toast: lastEventText };
      }
      if (nextMode === "expedition") {
        expGroup.visible = true;
        ensureOutdoorHdAssets("expedition");
        lastEventText = "🎒 已抵达莲花山生态绿道远行起点！空格「徒步推进」，F 键「信号弹休整」！";
        return { spawnX: origin.x, spawnZ: origin.z + 2.6, toast: lastEventText };
      }
      if (nextMode === "hunting") {
        huntGroup.visible = true;
        ensureOutdoorHdAssets("hunting");
        lastEventText = "🏹 已抵达仙湖山林射箭靶场！空格「拉弓射箭」，F 键「鹰眼锁定」！";
        return { spawnX: origin.x, spawnZ: origin.z + 3.2, toast: lastEventText };
      }
      if (nextMode === "beach_concert") {
        concertGroup.visible = true;
        ensureOutdoorHdAssets("beach_concert");
        spawnVfxBurst(origin.x, gy + 2.5, origin.z - 4.0, 0xec4899, 20, 6, 3, 0xa855f7);
        lastEventText = "🎸 已抵达小梅沙海滨篝火音乐节舞台！空格「弹唱金曲」，F 键「荧光棒合唱」！";
        return { spawnX: origin.x, spawnZ: origin.z + 2.2, toast: lastEventText };
      }
      scubaGroup.visible = true;
      ensureOutdoorHdAssets("scuba_diving");
      spawnVfxBurst(origin.x, gy + 1.2, origin.z - 2.0, 0x38bdf8, 20, 4.5, -2.5, 0x06b6d4);
      lastEventText = "🤿 已潜入大鹏珊瑚礁海底秘境！空格「深潜探礁」，F 键「水下拍海龟」！";
      return { spawnX: origin.x, spawnZ: origin.z + 3.2, toast: lastEventText };
    },

    stop() {
      if (mode === "none") return null;
      const prev = mode;
      mode = "none";
      droneCameraActive = false;
      droneRthActive = false;
      stopFlightAudio();
      hideAllVisuals();
      const label = AVIATION_SPORT_CATALOG.find((c) => c.id === prev)?.name ?? "活动";
      const keepCurrentPos =
        prev === "airplane" ||
        prev === "helicopter" ||
        prev === "flying_car" ||
        prev === "hot_air_balloon" ||
        prev === "paraglider" ||
        prev === "kayak" ||
        prev === "coastal_cycling" ||
        prev === "skateboard" ||
        prev === "roller_skates" ||
        prev === "surfing" ||
        prev === "skiing";
      const pilotedAir =
        prev === "airplane" ||
        prev === "helicopter" ||
        prev === "flying_car" ||
        prev === "hot_air_balloon" ||
        prev === "paraglider";
      const landX = keepCurrentPos && Number.isFinite(craftPos.x) ? craftPos.x : returnAnchor.x;
      const landZ = keepCurrentPos && Number.isFinite(craftPos.z) ? craftPos.z : returnAnchor.z;
      return {
        returnX: landX,
        returnZ: landZ,
        landedAtFlightPos: keepCurrentPos,
        returnFloorY: prev === "helicopter" ? helicopterRoofContact : undefined,
        toast: pilotedAir
          ? `🛬 已安全降落并结束「${label}」${score > 0 ? `（本次得分 ${score}）` : ""}！`
          : `✅ 已结束「${label}」${score > 0 ? `（本次得分 ${score}）` : ""}，回到街头！`,
      };
    },

    toggleDroneCamera() {
      droneCameraActive = !droneCameraActive;
      return {
        active: droneCameraActive,
        toast: droneCameraActive ? "📷 已切换至无人机高空航拍镜头！" : "👁️ 已切回地面人物操控视角！",
      };
    },
    returnDroneHome() {
      if (mode !== "drone") return { active: false, toast: "" };
      droneRthActive = !droneRthActive;
      return {
        active: droneRthActive,
        toast: droneRthActive ? "🏠 已启动智能一键返航 (RTH)，无人机正自动飞回飞手上方！" : "🎮 已取消返航，恢复手动操控！",
      };
    },
    cycleAirlinerModel() {
      const order: Array<"b787" | "a350" | "a380"> = ["b787", "a350", "a380"];
      airlinerModel = order[(order.indexOf(airlinerModel) + 1) % order.length]!;
      const activeKey: FlightVisual =
        airlinerModel === "a350" ? "airplaneA350" : airlinerModel === "a380" ? "airplaneA380" : "airplane";
      loadFlightVisual(activeKey);
      for (const k of ["airplane", "airplaneA350", "airplaneA380"] as const) {
        const m = loadedFlightVisuals.get(k);
        if (m) m.visible = k === activeKey;
      }
      const label = airlinerModel === "b787" ? "波音 787 梦想客机" : airlinerModel === "a350" ? "空客 A350 宽体客机" : "空客 A380 双层巨无霸";
      return { model: airlinerModel, toast: `✈️ 已切换客机机型：${label}` };
    },

    getMountSeatSocket() {
      if (mode === "airplane") return airplaneSeatSocket;
      if (mode === "helicopter") return heliSeatSocket;
      if (mode === "flying_car") return evtolSeatSocket;
      if (mode === "hot_air_balloon") return balloonSeatSocket;
      if (mode === "paraglider") return paraSeatSocket;
      if (mode === "kayak") return kayakSeatSocket;
      if (mode === "coastal_cycling") return bikeSeatSocket;
      if (mode === "skateboard") return skateSeatSocket;
      if (mode === "roller_skates") return rollerSeatSocket;
      if (mode === "surfing") return surfSeatSocket;
      if (mode === "skiing") return skiSeatSocket;
      return null;
    },

    getSportRigState() {
      sportRigState.mode = mode;
      sportRigState.speedMps = craftSpeedMps;
      sportRigState.roll = flightRoll;
      sportRigState.crankAngle = bikeCrankGroup.rotation.x;
      sportRigState.strideZ = rollerBoots.length === 2 ? rollerBoots[1]!.position.z - 0.03 : 0;
      sportRigState.paddle = mode === "kayak" ? kayakPaddle : null;
      sportRigState.skiPoles = skiPoleGroups;
      sportRigState.trickTimer = trickTimer;
      sportRigState.elapsed = elapsed;
      return sportRigState;
    },

    triggerDescend() {
      if (mode === "airplane" || mode === "helicopter" || mode === "flying_car" || mode === "drone" || mode === "hot_air_balloon" || mode === "paraglider") {
        craftAltOffset = Math.max(mode === "airplane" ? 18 : 3, craftAltOffset - 12);
        spawnVfxBurst(craftPos.x, craftPos.y - 1.5, craftPos.z, 0x94a3b8, 10, 4, 2);
        return { toast: `⬇️ 已平稳下降至海拔 ${Math.round(craftAltOffset)}m！` };
      }
      return { toast: "" };
    },

    triggerAction() {
      if (mode === "none") return { toast: "" };
      if (elapsed - lastPrimaryActionElapsed < 0.45) return { toast: "" };
      if (
        (mode === "skateboard" || mode === "roller_skates" || mode === "surfing" || mode === "skiing") &&
        trickTimer > 0.08
      ) {
        return { toast: "" };
      }
      lastPrimaryActionElapsed = elapsed;
      if (mode === "airplane" || mode === "helicopter" || mode === "flying_car" || mode === "hot_air_balloon" || mode === "paraglider") {
        craftAltOffset = Math.min(mode === "helicopter" ? helicopterCeiling : 180, craftAltOffset + 14);
        score += 10;
        const fxCol = mode === "hot_air_balloon" ? 0xf97316 : mode === "paraglider" ? 0x22d3ee : 0x38bdf8;
        spawnVfxBurst(craftPos.x, craftPos.y - 1, craftPos.z, fxCol, 14, 6, 1.5, fxCol);
        return { toast: `🚀 拉升至海拔 ${Math.round(craftAltOffset)}m，平稳俯瞰湾区壮丽全景！`, rewardMood: 4 };
      }
      if (mode === "kayak") {
        boostTimer = 1.6;
        combo += 1;
        score += 25;
        spawnVfxBurst(craftPos.x, craftPos.y + 0.3, craftPos.z, 0x7dd3fc, 16, 6, 8, 0x06b6d4);
        return { toast: `🛶 双桨破浪加速冲刺！水花飞溅 +25 分 (Combo x${combo})`, scored: true, rewardMood: 8 };
      }
      if (mode === "coastal_cycling") {
        boostTimer = 1.8;
        combo += 1;
        score += 30;
        spawnVfxBurst(craftPos.x, craftPos.y + 0.3, craftPos.z, 0x22c55e, 14, 6, 7, 0x16a34a);
        return { toast: `🚴 摇车破风高速冲刺！绿道疾驰 +30 分 (Combo x${combo})`, scored: true, rewardMood: 8 };
      }
      if (mode === "beach_concert") {
        sportsActionDuration = 0.72;
        sportsActionTimer = sportsActionDuration;
        combo += 1;
        score += 35;
        playSportActionSfx("guitar_chord");
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 2.8, courtAnchor.z - 4.5, 0xec4899, 24, 6.5, 2.5, 0xa855f7);
        return { toast: `🎸 吉他弹唱粤语金曲《海阔天空》！霓虹音浪炸裂 +¥30！`, scored: true, rewardYuan: 30, rewardMood: 15 };
      }
      if (mode === "scuba_diving") {
        sportsActionDuration = 0.78;
        sportsActionTimer = sportsActionDuration;
        combo += 1;
        score += 40;
        playSportActionSfx("splash");
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 1.5, courtAnchor.z - 2.5, 0x7dd3fc, 22, 4.5, -3.2, 0x0284c7);
        return { toast: `🤿 深潜探索大鹏五彩珊瑚礁！气泡流升腾，发现珍稀海星 +¥45！`, scored: true, rewardYuan: 45, rewardMood: 14 };
      }
      if (mode === "drone") {
        score += 25;
        combo += 1;
        spawnVfxBurst(craftPos.x, craftPos.y, craftPos.z, 0xfef08a, 16, 5, 0.5, 0xa855f7);
        return {
          toast: `📸 航拍大片已保存！当前海拔 ${Math.round(craftAltOffset)}m（累计航拍 ${combo} 张，+¥30）`,
          scored: true,
          rewardYuan: 30,
          rewardMood: 8,
        };
      }
      if (mode === "skateboard") {
        trickTimer = 0.72;
        trickType = "ollie";
        combo += 1;
        score += 30 * Math.min(combo, 5);
        spawnVfxBurst(skateGroup.position.x, skateGroup.position.y + 0.2, skateGroup.position.z, 0xfacc15, 16, 5.5, 9, 0xf97316);
        return { toast: `🛹 Ollie 豚跳 360° 尖翻火花四溅！+${30 * Math.min(combo, 5)} 分 (Combo x${combo})`, scored: true, rewardMood: 6 };
      }
      if (mode === "roller_skates") {
        trickTimer = 0.75;
        trickType = "spin";
        combo += 1;
        score += 25 * Math.min(combo, 5);
        spawnVfxBurst(rollerGroup.position.x, rollerGroup.position.y + 0.2, rollerGroup.position.z, 0xf472b6, 16, 5.5, 6, 0xec4899);
        return { toast: `🛼 霓虹轮滑 360° 花式旋转！+${25 * Math.min(combo, 5)} 分 (Combo x${combo})`, scored: true, rewardMood: 6 };
      }
      if (mode === "surfing") {
        trickTimer = 0.85;
        trickType = "surf_air";
        combo += 1;
        score += 40 * Math.min(combo, 5);
        spawnVfxBurst(surfGroup.position.x, surfGroup.position.y + 0.4, surfGroup.position.z, 0x7dd3fc, 22, 7.5, 10, 0x38bdf8);
        return { toast: `🌊 浪尖腾空飞跃成功！爆裂水花 +${40 * Math.min(combo, 5)} 分 (Combo x${combo})`, scored: true, rewardMood: 8 };
      }
      if (mode === "skiing") {
        trickTimer = 0.82;
        trickType = "surf_air";
        combo += 1;
        score += 45 * Math.min(combo, 5);
        spawnVfxBurst(skiGroup.position.x, skiGroup.position.y + 0.4, skiGroup.position.z, 0xe0f2fe, 24, 7.5, 9, 0x38bdf8);
        return { toast: `⛷️ 飞台大跳台 360° 抓板落地！雪浪翻涌 +${45 * Math.min(combo, 5)} 分 (Combo x${combo})`, scored: true, rewardMood: 10 };
      }

      // Outdoor Wilderness Primary Actions
      if (mode === "camping") {
        sportsActionDuration = 0.76;
        sportsActionTimer = sportsActionDuration;
        combo += 1;
        score += 20;
        playSportActionSfx("campfire");
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 1.2, courtAnchor.z - 1.5, 0xf97316, 20, 5.0, -3.2, 0xfacc15);
        return {
          toast: `🔥 添柴烤串滋滋冒油！篝火火星冲天，心情与体力恢复（第 ${combo} 轮，+¥20）`,
          scored: true,
          rewardMood: 14,
          rewardYuan: 20,
          restoreEnergy: true,
        };
      }
      if (mode === "wild_fishing") {
        sportsActionDuration = 0.82;
        sportsActionTimer = sportsActionDuration;
        playSportActionSfx("splash");
        ballFlightT = 0;
        ballStart.set(0, 0.2, -3.6);
        ballEnd.set(0, 0.8, 1.5);
        const rare = baitBonus || Math.random() < 0.35;
        baitBonus = false;
        const yuan = rare ? 180 : 85;
        combo += 1;
        score += rare ? 50 : 25;
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 0.4, courtAnchor.z - 3.6, 0x7dd3fc, 20, 6.5, 9, 0x38bdf8);
        return {
          toast: rare
            ? `🐟 哇！野生大金鲳跃出水面！钓获珍稀鱼王 +¥${yuan}（累计 ${combo} 尾）`
            : `🎣 提竿成功！钓起鲜活山溪鲈鱼 +¥${yuan}（累计 ${combo} 尾）`,
          scored: true,
          rewardYuan: yuan,
          rewardMood: 12,
        };
      }
      if (mode === "wild_hiking") {
        sportsActionDuration = 0.72;
        sportsActionTimer = sportsActionDuration;
        hikeStepPct = Math.min(100, hikeStepPct + 35);
        combo += 1;
        score += 30;
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 2.2, courtAnchor.z - 4.0, 0x22c55e, 14, 5, 4, 0xfde047);
        return {
          toast: hikeStepPct >= 100
            ? `🏔️ 成功冲顶 100%！站上云海观景亭俯瞰万山，奖励 +¥60！`
            : `🥾 沿山野石阶大步冲刺！当前登顶进度 ${hikeStepPct}%`,
          scored: true,
          rewardYuan: hikeStepPct >= 100 ? 60 : 15,
          rewardMood: 10,
        };
      }
      if (mode === "expedition") {
        sportsActionDuration = 0.72;
        sportsActionTimer = sportsActionDuration;
        trekKm += 5;
        combo += 1;
        score += 35;
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 1.5, courtAnchor.z - 3.0, 0xa855f7, 16, 6, 3, 0x7c3aed);
        return {
          toast: `🧭 湾区跨城远行推进至 ${trekKm} km！点亮沿途补给里程碑 +¥40！`,
          scored: true,
          rewardYuan: 40,
          rewardMood: 10,
        };
      }
      if (mode === "hunting") {
        sportsActionDuration = 0.78;
        sportsActionTimer = sportsActionDuration;
        playSportActionSfx("bow_twang");
        ballFlightT = 0;
        const target = preyTargets[combo % preyTargets.length]!;
        ballStart.set(0, 1.4, 2.8);
        ballEnd.set(target.position.x, target.position.y, target.position.z);
        const hit = eagleEyeTimer > 0 || Math.random() < 0.82;
        if (hit) {
          combo += 1;
          score += 50;
          spawnVfxBurst(courtAnchor.x + target.position.x, courtAnchor.y + 1.2, courtAnchor.z + target.position.z, 0xfacc15, 22, 7.5, 6, 0xef4444);
          return {
            toast: `🏹 正中红心！精准命中丛林猎物目标（连中 x${combo}，赏金 +¥90）`,
            scored: true,
            rewardYuan: 90,
            rewardMood: 12,
          };
        }
        combo = 0;
        return { toast: "🏹 箭矢擦肩而过！按 F 开启鹰眼锁定再射一箭！" };
      }

      // Ball Sports Primary Shots
      if (mode === "basketball") {
        // Real basketball: you MUST face the hoop & shake the remy.glb defender; your actual facing angle determines trajectory!
        if (ballFlightT >= 0 || sportsActionTimer > 0.12) return { toast: "🏀 篮球正在空中飞行，盯紧篮筐！" };
        playSportActionSfx("ball_hit");
        const dxRim = activeRimLocal.x - lastBallPlayerLocal.x;
        const dzRim = activeRimLocal.z - lastBallPlayerLocal.z;
        const distToRim = Math.hypot(dxRim, dzRim);
        const rimAngle = Math.atan2(dxRim, dzRim);
        const angleErr = Math.atan2(Math.sin(lastPlayerYaw - rimAngle), Math.cos(lastPlayerYaw - rimAngle));
        const absErrDeg = Math.abs(angleErr) * (180 / Math.PI);
        const isThree = distToRim >= 6.0;
        const defDist = Math.hypot(bDefender.position.x - lastBallPlayerLocal.x, bDefender.position.z - lastBallPlayerLocal.z);
        const contested = defDist < 1.85;
        const defRig = sportsNpcRigs.get("bball_def");
        if (defRig) defRig.jumpTimer = 0.65;
        // Real directional accuracy: aligned within 22 deg -> true swish (unless tightly contested), off-angle -> physically misses to that side!
        const lateralMiss = absErrDeg <= 22 ? 0 : Math.sign(angleErr) * Math.min(2.6, (absErrDeg - 18) * 0.045);
        const contestMiss = contested && Math.random() < 0.45 ? (Math.random() < 0.5 ? -0.48 : 0.48) : 0;
        const totalOffset = lateralMiss !== 0 ? lateralMiss : contestMiss;
        ballWillScore = Math.abs(totalOffset) < 0.24 && distToRim <= 12.5;
        ballFlightT = 0;
        ballPowerShot = false;
        sportsActionDuration = 0.78;
        sportsActionTimer = sportsActionDuration;
        ballStart.set(lastBallPlayerLocal.x, 2.08, lastBallPlayerLocal.z);
        // Aimed off-direction shot flies where the player is actually facing
        const perpX = Math.cos(rimAngle);
        const perpZ = -Math.sin(rimAngle);
        ballEnd.set(
          activeRimLocal.x + perpX * totalOffset,
          activeRimLocal.y,
          activeRimLocal.z + perpZ * totalOffset,
        );
        if (ballWillScore) {
          const pts = isThree ? 3 : 2;
          combo += 1;
          score += pts;
          pendingBallRewardYuan = isThree ? 18 : 12;
          pendingBallEventToast = isThree
            ? `🏀 精准瞄筐三分空心刷网！+${pts} 分（距离 ${distToRim.toFixed(1)}m，连进 ${combo} 球，+¥18）`
            : `🏀 精准中投空心命中！+${pts} 分（距离 ${distToRim.toFixed(1)}m，连进 ${combo} 球，+¥12）`;
          return { toast: isThree ? "🏀 正面瞄筐起跳三分！" : "🏀 瞄准篮筐急停跳投！", scored: true, rewardYuan: pendingBallRewardYuan, rewardMood: 8 };
        }
        combo = 0;
        aiScore += 2;
        pendingBallEventToast = absErrDeg > 22
          ? `🏀 朝向偏了 ${Math.round(absErrDeg)}° 投偏了！请面向篮筐对准绿色箭头再投（比分 ${score}:${aiScore}）`
          : `🏀 防守贴脸干扰弹筐打铁！用 A/D 晃开对手再投（比分 ${score}:${aiScore}）`;
        return { toast: absErrDeg > 22 ? "🏀 没对准篮筐，球偏了出去…" : "🏀 防守扑防干扰，球砸向篮筐…" };
      }
      if (mode === "football") {
        // Real football: kicks strictly along player's ACTUAL facing direction into the goal; live keeper dives to intercept!
        if (footballHold > 0) return { toast: "" };
        if (ballFlightT >= 0 || sportsActionTimer > 0.12) return { toast: "⚽ 足球正在飞向球门！" };
        playSportActionSfx("ball_hit");
        const targetX = footballAimX(fBall.position, lastPlayerYaw);
        startFootballShot(targetX, false);
        sportsActionDuration = 0.62;
        sportsActionTimer = sportsActionDuration;
        return { toast: "⚽ 大力弧线抽射！" };
      }
      if (mode === "pingpong") {
        if (sportsActionTimer > 0.12) return { toast: "" };
        if (rallyDir === "idle_serve") {
          playSportActionSfx("ball_hit");
          sportsActionDuration = 0.44;
          sportsActionTimer = sportsActionDuration;
          rallyDir = "to_opponent";
          rallyHits = 1;
          rallyPower = true;
          ballFlightT = 0;
          ballStart.set(THREE.MathUtils.clamp(lastBallPlayerLocal.x, -0.75, 0.75), 0.96, 1.32);
          const aimSide = Math.abs(lastPlayerMoveX) > 0.1 ? lastPlayerMoveX * 0.64 : (-ppOpponent.position.x * 0.85);
          ballEnd.set(THREE.MathUtils.clamp(aimSide, -0.68, 0.68), 0.92, -1.28);
          return { toast: "🏓 干脆发球爆冲！盯住台面光圈，按 A/D 移位接回球！" };
        }
        if (rallyDir === "to_player") {
          const reachX = Math.abs(lastBallPlayerLocal.x - ballEnd.x);
          if (ballFlightT < 0.40) {
            return { toast: "🏓 挥拍太早了！等台面光圈变绿（球过网弹台）再击球！" };
          }
          if (reachX > 0.88) {
            return { toast: `🏓 站位偏了 ${reachX.toFixed(1)}m 没够到！快按 A/D 站到光圈前接球！` };
          }
          playSportActionSfx("ball_hit");
          sportsActionDuration = 0.44;
          sportsActionTimer = sportsActionDuration;
          rallyDir = "to_opponent";
          rallyHits += 1;
          rallyPower = true;
          ballStart.copy(ppBall.position);
          const aimSide = Math.abs(lastPlayerMoveX) > 0.1
            ? lastPlayerMoveX * 0.66
            : (ppOpponent.position.x > 0 ? -0.60 : 0.60);
          ballEnd.set(THREE.MathUtils.clamp(aimSide, -0.68, 0.68), 0.90, -1.30);
          ballFlightT = 0;
          spawnVfxBurst(courtAnchor.x + ballStart.x, courtAnchor.y + ballStart.y, courtAnchor.z + ballStart.z, 0xfde047, 10, 4.5, 5, 0x3b82f6);
          return { toast: `🏓 精准到位爆冲回击！（已对拉 ${rallyHits} 拍）` };
        }
        return { toast: "🏓 球已过网飞向对手，准备接回球！" };
      }
      if (mode === "badminton") {
        if (sportsActionTimer > 0.12) return { toast: "" };
        if (rallyDir === "idle_serve") {
          playSportActionSfx("ball_hit");
          sportsActionDuration = 0.52;
          sportsActionTimer = sportsActionDuration;
          rallyDir = "to_opponent";
          rallyHits = 1;
          rallyPower = true;
          ballFlightT = 0;
          ballStart.set(THREE.MathUtils.clamp(lastBallPlayerLocal.x, -2.5, 2.5), 2.15, 3.2);
          const aimSide = Math.abs(lastPlayerMoveX) > 0.1 ? lastPlayerMoveX * 2.4 : (-badmOpponent.position.x * 0.75);
          ballEnd.set(THREE.MathUtils.clamp(aimSide, -2.6, 2.6), 1.45, -4.4);
          return { toast: "🏸 高远发球过网！跑向地面光圈准备接球反杀！" };
        }
        if (rallyDir === "to_player") {
          const reach = Math.hypot(lastBallPlayerLocal.x - ballEnd.x, lastBallPlayerLocal.z - ballEnd.z);
          if (ballFlightT < 0.42) {
            return { toast: "🏸 起跳太早了！等落点光圈变绿再起跳重杀！" };
          }
          if (reach > 1.75) {
            return { toast: `🏸 离落点光圈还有 ${reach.toFixed(1)}m！快用 WASD 跑进圈内接球！` };
          }
          playSportActionSfx("ball_hit");
          sportsActionDuration = 0.52;
          sportsActionTimer = sportsActionDuration;
          rallyDir = "to_opponent";
          rallyHits += 1;
          rallyPower = true;
          ballStart.copy(shuttle.position);
          const aimSide = Math.abs(lastPlayerMoveX) > 0.1
            ? lastPlayerMoveX * 2.5
            : (badmOpponent.position.x > 0 ? -2.3 : 2.3);
          ballEnd.set(THREE.MathUtils.clamp(aimSide, -2.7, 2.7), 0.35, -4.8);
          ballFlightT = 0;
          spawnVfxBurst(courtAnchor.x + ballStart.x, courtAnchor.y + ballStart.y, courtAnchor.z + ballStart.z, 0x34d399, 12, 5.5, 6, 0x10b981);
          return { toast: `🏸 精准跑位起跳重杀！（已对拉 ${rallyHits} 拍）` };
        }
        return { toast: "🏸 羽球飞向对方半场，准备下一拍！" };
      }
      return { toast: "" };
    },

    triggerSecondaryAction() {
      if (mode === "none") return { toast: "" };
      if (elapsed - lastSecondaryActionElapsed < 0.45) return { toast: "" };
      lastSecondaryActionElapsed = elapsed;
      boostTimer = 2.2;
      if (mode === "airplane" || mode === "helicopter" || mode === "flying_car" || mode === "hot_air_balloon" || mode === "paraglider") {
        const boostTarget = mode === "airplane" ? 165 : mode === "flying_car" ? 88 : mode === "helicopter" ? 78 : mode === "hot_air_balloon" ? 12 : 42;
        craftSpeedMps = Math.max(craftSpeedMps + (mode === "airplane" ? 45 : 22), boostTarget);
        if (mode === "helicopter") {
          helicopterVelocity.set(Math.sin(craftYaw) * craftSpeedMps, Math.cos(craftYaw) * craftSpeedMps);
        }
        score += 25;
        const col = mode === "paraglider" ? 0x22d3ee : 0xf97316;
        spawnVfxBurst(craftPos.x, craftPos.y, craftPos.z, col, 24, 9, 1.2, 0x38bdf8);
        return {
          toast: mode === "hot_air_balloon"
            ? `📸 热气球云端全景大片已保存！+¥35 & 心情大涨！`
            : mode === "paraglider"
              ? `🌀 海岸滑翔伞 360° 螺旋特技！气流呼啸 +25 分！`
              : `🔥 加力涡轮全开！蓝焰尾迹划破云端（+25 分）`,
          scored: true,
          rewardYuan: mode === "hot_air_balloon" ? 35 : 0,
          rewardMood: 10,
        };
      }
      if (mode === "kayak" || mode === "coastal_cycling") {
        trickTimer = 0.75;
        combo += 1;
        score += 35;
        const col = mode === "kayak" ? 0x38bdf8 : 0xfacc15;
        spawnVfxBurst(craftPos.x, craftPos.y + 0.4, craftPos.z, col, 20, 7, 7, col);
        return {
          toast: mode === "kayak" ? `🌊 皮划艇 360° 激流回旋！浪花四溅 +35 分！` : `⚡ 公路车帅气抬车头 Wheelie 特技！+35 分！`,
          scored: true,
          rewardMood: 10,
        };
      }
      if (mode === "beach_concert") {
        score += 50;
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 3.5, courtAnchor.z - 4.0, 0xfacc15, 28, 7.5, 1.8, 0xec4899);
        return { toast: `🎆 全场观众举起荧光棒万人大合唱！气氛直冲云霄 +¥50！`, scored: true, rewardYuan: 50, rewardMood: 20 };
      }
      if (mode === "scuba_diving") {
        score += 55;
        spawnVfxBurst(courtAnchor.x + seaTurtle.position.x, courtAnchor.y + seaTurtle.position.y, courtAnchor.z + seaTurtle.position.z, 0xfef08a, 24, 5, -2.5, 0x38bdf8);
        return { toast: `📸 成功抓拍 3D 巨型海龟水下大片！获海洋摄影奖 +¥80！`, scored: true, rewardYuan: 80, rewardMood: 18 };
      }
      if (mode === "drone") {
        craftAltOffset = Math.min(110, craftAltOffset + 12);
        score += 20;
        spawnVfxBurst(craftPos.x, craftPos.y, craftPos.z, 0xc084fc, 16, 5, 0.5, 0xa855f7);
        return { toast: `✨ 无人机智能环绕拉升至 ${Math.round(craftAltOffset)}m，电影感大片运镜！`, scored: true, rewardMood: 6 };
      }
      if (mode === "skateboard" || mode === "roller_skates" || mode === "surfing" || mode === "skiing") {
        score += 35;
        combo += 1;
        const p =
          mode === "skateboard"
            ? skateGroup.position
            : mode === "roller_skates"
              ? rollerGroup.position
              : mode === "skiing"
                ? skiGroup.position
                : surfGroup.position;
        const col = mode === "skiing" ? 0xe0f2fe : mode === "surfing" ? 0x38bdf8 : mode === "roller_skates" ? 0xf472b6 : 0xf97316;
        spawnVfxBurst(p.x, p.y + 0.3, p.z, col, 24, 7.5, 7, col);
        return { toast: mode === "skiing" ? `❄️ 粉雪极速速降切雪飘逸！+35 分 (Combo x${combo})` : `🔥 极速氮气冲刺特效爆发！+35 分 (Combo x${combo})`, scored: true, rewardMood: 8 };
      }
      if (mode === "basketball" || mode === "football" || mode === "pingpong" || mode === "badminton") {
        if (mode === "basketball") {
          if (ballFlightT >= 0) return { toast: "🏀 篮球正在空中飞行！" };
          const distToRim = Math.hypot(activeRimLocal.x - lastBallPlayerLocal.x, activeRimLocal.z - lastBallPlayerLocal.z);
          if (distToRim > 5.0) {
            return { toast: `🏀 离篮筐还有 ${distToRim.toFixed(1)}m，先带球冲进禁区（<5m）再按 F 暴扣！` };
          }
          playSportActionSfx("ball_hit");
          const defRig = sportsNpcRigs.get("bball_def");
          if (defRig) defRig.jumpTimer = 0.65;
          ballFlightT = 0;
          ballPowerShot = true;
          ballWillScore = true;
          sportsActionDuration = 0.72;
          sportsActionTimer = sportsActionDuration;
          combo += 1;
          score += 2;
          ballStart.set(lastBallPlayerLocal.x, 2.42, lastBallPlayerLocal.z);
          ballEnd.set(activeRimLocal.x, activeRimLocal.y, activeRimLocal.z);
          pendingBallEventToast = `🔥 突破禁区腾空战斧暴扣！+2 分 +¥25（连进 ${combo} 球）`;
          return { toast: "🔥 腾空起飞战斧暴扣！", scored: true, rewardYuan: 25, rewardMood: 14 };
        }
        if (mode === "football") {
          if (footballHold > 0) return { toast: "" };
          if (ballFlightT >= 0) return { toast: "⚽ 足球正在飞向球门！" };
          playSportActionSfx("ball_hit");
          const keeperX = footballGoal.toLocal(keeperLocal.copy(keeper.position)).x;
          startFootballShot(Math.min(2.45, footballMouthLimit() * 0.72) * (keeperX >= 0 ? -1 : 1), true);
          sportsActionDuration = 0.74;
          sportsActionTimer = sportsActionDuration;
          return { toast: "⚡ 腾空倒挂金钩凌空抽射！" };
        }
        if (mode === "pingpong") {
          if (rallyDir === "idle_serve" || (rallyDir === "to_player" && ballFlightT >= 0.30)) {
            playSportActionSfx("ball_hit");
            sportsActionDuration = 0.44;
            sportsActionTimer = sportsActionDuration;
            const wasInFlight = rallyDir === "to_player" && ballFlightT >= 0;
            rallyDir = "to_opponent";
            rallyHits += 1;
            rallyPower = true;
            ballStart.copy(wasInFlight ? ppBall.position : new THREE.Vector3(THREE.MathUtils.clamp(lastBallPlayerLocal.x, -0.75, 0.75), 0.96, 1.32));
            const targetX = ppOpponent.position.x >= 0 ? -0.66 : 0.66;
            ballEnd.set(targetX, 0.90, -1.26);
            ballFlightT = 0;
            spawnVfxBurst(courtAnchor.x + ballStart.x, courtAnchor.y + ballStart.y, courtAnchor.z + ballStart.z, 0x38bdf8, 12, 5, 5, 0x2563eb);
            return { toast: `🌀 正手大角度侧旋弧圈球！（已对拉 ${rallyHits} 拍）` };
          }
          return { toast: "🏓 等来球过网后再拉弧圈！" };
        }
        // Badminton net drop shot
        if (rallyDir === "idle_serve" || (rallyDir === "to_player" && ballFlightT >= 0.32)) {
          playSportActionSfx("ball_hit");
          sportsActionDuration = 0.48;
          sportsActionTimer = sportsActionDuration;
          const wasInFlight = rallyDir === "to_player" && ballFlightT >= 0;
          rallyDir = "to_opponent";
          rallyHits += 1;
          rallyPower = false;
          ballStart.copy(wasInFlight ? shuttle.position : new THREE.Vector3(THREE.MathUtils.clamp(lastBallPlayerLocal.x, -2.5, 2.5), 1.9, 2.8));
          const targetX = badmOpponent.position.x >= 0 ? -2.1 : 2.1;
          ballEnd.set(targetX, 0.25, -1.65);
          ballFlightT = 0;
          spawnVfxBurst(courtAnchor.x + ballStart.x, courtAnchor.y + ballStart.y, courtAnchor.z + ballStart.z, 0x34d399, 12, 4.5, 6, 0x10b981);
          return { toast: `🎯 轻巧网前搓放小球！（已对拉 ${rallyHits} 拍）` };
        }
        return { toast: "🏸 等羽球过网后再放网前小球！" };
      }
      if (mode === "camping") {
        score += 40;
        playSportActionSfx("lantern");
        for (let i = 0; i < 3; i++) {
          spawnSkyLantern(
            courtAnchor.x + (i - 1) * 0.9,
            courtAnchor.y + 1.5 + i * 0.25,
            courtAnchor.z - 1.4 + (Math.random() - 0.5) * 0.8,
          );
        }
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 2.2, courtAnchor.z - 1.5, 0xfde047, 16, 3.2, -2.5, 0xf59e0b);
        return { toast: `🏮 放飞金色祈愿孔明灯！暖光灯笼缓缓升空，心情大幅提升！`, scored: true, rewardMood: 18 };
      }
      if (mode === "wild_fishing") {
        baitBonus = true;
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 0.3, courtAnchor.z - 3.6, 0xfacc15, 16, 4.5, 7, 0x06b6d4);
        return { toast: `🍤 秘制窝料打窝成功！水下鱼群聚集，下一竿必中珍稀大鱼！`, rewardMood: 6 };
      }
      if (mode === "wild_hiking") {
        score += 45;
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 4.5, courtAnchor.z - 9.5, 0xfde047, 26, 7, 1.5, 0xf59e0b);
        return { toast: `🌅 山顶观景亭日出佛光打卡成功！+¥50 & 心情大涨！`, scored: true, rewardYuan: 50, rewardMood: 16 };
      }
      if (mode === "expedition") {
        score += 30;
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 3.0, courtAnchor.z - 3.0, 0xf43f5e, 24, 8, 2.5, 0xa855f7);
        return { toast: `🎆 燃放远行信号弹并扎营休整！体力与心情瞬间回满！`, scored: true, rewardMood: 16, restoreEnergy: true };
      }
      if (mode === "hunting") {
        playSportActionSfx("bow_twang");
        eagleEyeTimer = 8.0;
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 1.5, courtAnchor.z - 7.5, 0xfacc15, 16, 5, 2, 0xfacc15);
        return { toast: `🔍 鹰眼追踪已开启（8 秒内必中红心）！猎物轮廓已金色高亮！`, rewardMood: 6 };
      }
      return { toast: "" };
    },

    update(dt, playerPos, actorGroup, input) {
      elapsed += dt;
      if (boostTimer > 0) boostTimer = Math.max(0, boostTimer - dt);
      if (eagleEyeTimer > 0) eagleEyeTimer = Math.max(0, eagleEyeTimer - dt);

      // Update pooled 3D VFX particles & expanding shockwave/splash ring
      for (let i = 0; i < vfxPool.length; i++) {
        const p = vfxPool[i]!;
        if (p.life <= 0) continue;
        p.life -= dt;
        if (p.life <= 0) {
          p.mesh.visible = false;
          continue;
        }
        p.vel.y -= p.gravity * dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        p.mesh.rotation.x += dt * 6;
        p.mesh.rotation.y += dt * 8;
        const frac = p.life / p.maxLife;
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = frac * 0.95;
        p.mesh.scale.setScalar(Math.max(0.1, frac * 1.1));
      }
      if (vfxRingT >= 0) {
        vfxRingT += dt * 1.9;
        if (vfxRingT >= 1) {
          vfxRingT = -1;
          vfxRing.visible = false;
        } else {
          vfxRing.scale.setScalar(1 + vfxRingT * 4.2);
          (vfxRing.material as THREE.MeshBasicMaterial).opacity = (1 - vfxRingT) * 0.8;
        }
      }

      // Gently float released 3D Kongming sky lanterns upward into the night sky
      for (let i = skyLanterns.length - 1; i >= 0; i--) {
        const ln = skyLanterns[i]!;
        ln.life -= dt;
        if (ln.life <= 0) {
          ln.group.removeFromParent();
          skyLanterns.splice(i, 1);
        } else {
          ln.group.position.x += (ln.vx + Math.sin(elapsed * 1.4 + i) * 0.35) * dt;
          ln.group.position.y += ln.vy * dt;
          ln.group.position.z += (ln.vz + Math.cos(elapsed * 1.2 + i) * 0.35) * dt;
          ln.group.rotation.z = Math.sin(elapsed * 2.0 + i) * 0.08;
        }
      }

      if (mode === "none") return {};

      // 1. Socket-Mounted Vehicle, Flight & Gliding Sport Modes (100% rigid socket mount, ZERO walking or jitter!)
      if (
        mode === "airplane" ||
        mode === "helicopter" ||
        mode === "flying_car" ||
        mode === "hot_air_balloon" ||
        mode === "paraglider" ||
        mode === "kayak" ||
        mode === "coastal_cycling" ||
        mode === "skateboard" ||
        mode === "roller_skates" ||
        mode === "surfing" ||
        mode === "skiing"
      ) {
        const isPlane = mode === "airplane";
        const isHelicopter = mode === "helicopter";
        const isBalloon = mode === "hot_air_balloon";
        const isPara = mode === "paraglider";
        const isGliderSport = mode === "skateboard" || mode === "roller_skates" || mode === "surfing" || mode === "skiing";
        const isSurface = mode === "kayak" || mode === "coastal_cycling" || isGliderSport;
        const turnRate = isPlane ? 0.95 : isBalloon ? 0.6 : isGliderSport ? 2.25 : 1.9;
        const steer = Math.abs(input.moveX) > 0.05 ? input.moveX : 0;
        const forwardSpeed = isHelicopter
          ? helicopterVelocity.x * Math.sin(craftYaw) + helicopterVelocity.y * Math.cos(craftYaw)
          : 0;
        const forwardFlight = THREE.MathUtils.smoothstep(forwardSpeed, 8, 24);
        if (isSurface) {
          craftYaw -= steer * turnRate * dt;
        } else {
          // Pedals turn the aircraft in hover. In forward flight the bank
          // curves the flight path, and pedals have less authority over heading.
          const wantedTurnRate = isHelicopter
            ? (input.yawInput ?? 0) * THREE.MathUtils.lerp(1.05, 0.24, forwardFlight) +
              9.81 * Math.tan(flightRoll) / Math.max(12, forwardSpeed) * forwardFlight
            : steer * turnRate;
          flightTurnRate = THREE.MathUtils.damp(flightTurnRate, wantedTurnRate, 8, dt);
          craftYaw -= flightTurnRate * dt;
        }
        const boostBonus = boostTimer > 0
          ? (isPlane ? 55 : mode === "flying_car" ? 28 : mode === "helicopter" ? 26 : isSurface ? 7.5 : 16)
          : 0;
        const targetSpeed = isPlane
          ? 75 + boostBonus + (input.moveZ < -0.1 ? 50 : input.moveZ > 0.1 ? -28 : 0)
          : isBalloon
            ? (-input.moveZ) * 12 + 3.5
            : isPara
              ? 18 + boostBonus * 0.6 + (-input.moveZ) * 10
              : mode === "kayak"
                ? (-input.moveZ) * 11 + boostBonus
                : mode === "coastal_cycling"
                  ? (-input.moveZ) * 16 + boostBonus
                  : mode === "skateboard"
                    ? (-input.moveZ) * 14.5 + boostBonus
                    : mode === "roller_skates"
                      ? (-input.moveZ) * 13.5 + boostBonus
                      : mode === "surfing"
                        ? (-input.moveZ) * 15 + boostBonus + 3.2
                        : mode === "skiing"
                          ? (-input.moveZ) * 17 + boostBonus
                          : mode === "flying_car"
                            ? (-input.moveZ) * 60 + (input.moveZ < -0.05 ? boostBonus : 0)
                            : (-input.moveZ) * 52 + (input.moveZ < -0.05 ? boostBonus : 0);
        // Smooth coasting momentum for skateboard / roller skates / surfboard / kayak / skis
        const accelLerp = isGliderSport ? (Math.abs(input.moveZ) > 0.05 ? 3.2 : 1.15) : 3.5;
        if (isHelicopter) {
          const collective = Number(input.ascend) - Number(input.descend);
          helicopterClimbMps = THREE.MathUtils.damp(
            helicopterClimbMps, collective * (collective > 0 ? 22 : 20), 3.8, dt,
          );
          craftAltOffset = THREE.MathUtils.clamp(craftAltOffset + helicopterClimbMps * dt, 0, helicopterCeiling);
        } else {
          craftSpeedMps += (targetSpeed - craftSpeedMps) * Math.min(1, dt * accelLerp);
        }
        if (!isSurface && !isHelicopter) {
          if (input.ascend) craftAltOffset = Math.min(isPlane ? 280 : 220, craftAltOffset + (isPlane ? 34 : 22) * dt);
          if (input.descend) craftAltOffset = Math.max(isPlane ? 22 : mode === "flying_car" ? 0 : 3, craftAltOffset - (isPlane ? 30 : 20) * dt);
        }

        let trickLiftY = 0;
        let trickSpin = 0;
        if (trickTimer > 0) {
          trickTimer = Math.max(0, trickTimer - dt);
          if (isGliderSport) {
            const p = 1 - trickTimer / (trickType === "surf_air" ? 0.85 : 0.72);
            trickLiftY = Math.sin(p * Math.PI) * (trickType === "surf_air" ? 2.1 : 1.25);
            trickSpin = p * Math.PI * 2;
          }
        }

        const evtolOnGround = mode === "flying_car" && craftAltOffset <= 0.35;
        const forwardX = Math.sin(craftYaw);
        const forwardZ = Math.cos(craftYaw);
        let nextX = craftPos.x;
        let nextZ = craftPos.z;
        if (isHelicopter) {
          const magnitude = Math.max(1, Math.hypot(input.moveX, input.moveZ));
          const ahead = (input.moveZ > 0 ? -input.moveZ * 15 : targetSpeed) / magnitude;
          const across = input.moveX * THREE.MathUtils.lerp(16, 5, forwardFlight) / magnitude;
          // Keep the velocity in world axes so a pedal turn in hover does
          // not drag an already moving helicopter sideways with the nose.
          helicopterVelocity.x = THREE.MathUtils.damp(helicopterVelocity.x, forwardX * ahead - forwardZ * across, 2.2, dt);
          helicopterVelocity.y = THREE.MathUtils.damp(helicopterVelocity.y, forwardZ * ahead + forwardX * across, 2.2, dt);
          craftSpeedMps = helicopterVelocity.length();
          nextX += helicopterVelocity.x * dt;
          nextZ += helicopterVelocity.y * dt;
        } else {
          nextX += forwardX * craftSpeedMps * dt;
          nextZ += forwardZ * craftSpeedMps * dt;
        }
        const groundBelow = groundHeightAt(nextX, nextZ);
        let nextY = isSurface
          ? groundBelow + trickLiftY + (
              mode === "kayak"
                ? 0.05 + Math.sin(elapsed * 3.0) * 0.035
                : mode === "surfing"
                  ? 0.05 + Math.sin(elapsed * 3.4) * 0.045
                  : mode === "skiing"
                    ? 0.095
                    : 0.01
            )
          : evtolOnGround
            ? groundBelow
            : groundBelow + craftAltOffset + (isHelicopter ? 0 : Math.sin(elapsed * 1.8) * 0.14);

        // Solid volumetric obstacle collision for ALL 6 surface action sports (cycling, skateboard, roller skates,
        // surfing, kayak, skiing) so riders NEVER clip through thin tree trunks, poles, cars, buildings, or fences!
        if (isSurface && (castSurfaceObstacleRay || castBuildingRay)) {
          const dx = nextX - craftPos.x;
          const dz = nextZ - craftPos.z;
          const travel = Math.hypot(dx, dz);
          if (travel > 0.0005) {
            const dirX = dx / travel;
            const dirZ = dz / travel;
            const sweepRadius =
              mode === "coastal_cycling" ? 0.52
              : mode === "kayak" || mode === "surfing" ? 0.72
              : 0.44;
            const forwardPad =
              mode === "coastal_cycling" ? 0.45
              : mode === "kayak" || mode === "surfing" ? 0.48
              : 0.18;
            // Center above ground so the swept sphere clears flat ground while catching trunks (0..1.66m), cars & fences
            const rayY = groundBelow + sweepRadius + 0.32;
            const maxDist = travel + forwardPad;
            let bestHit: { toi: number; nx: number; nz: number } | null = null;
            droneNextPosition.set(craftPos.x, rayY, craftPos.z);
            droneTravelDirection.set(dirX, 0, dirZ);
            if (castSurfaceObstacleRay) {
              const hit = castSurfaceObstacleRay(droneNextPosition, droneTravelDirection, maxDist, sweepRadius);
              if (hit) bestHit = { toi: hit.toi, nx: hit.normal.x, nz: hit.normal.z };
            } else if (castBuildingRay) {
              const toi = castBuildingRay(droneNextPosition, droneTravelDirection, maxDist + sweepRadius);
              if (toi !== null) bestHit = { toi, nx: -dirX, nz: -dirZ };
            }
            if (bestHit) {
              // Attempt smooth tangent wall-slide along the obstacle; stop cleanly if cornered
              const nLen = Math.hypot(bestHit.nx, bestHit.nz);
              let slid = false;
              if (nLen > 0.2) {
                const nx = bestHit.nx / nLen;
                const nz = bestHit.nz / nLen;
                const into = dx * nx + dz * nz;
                if (into < 0) {
                  const slideX = dx - nx * into;
                  const slideZ = dz - nz * into;
                  const slideDist = Math.hypot(slideX, slideZ);
                  if (slideDist > 0.001) {
                    droneNextPosition.set(craftPos.x, rayY, craftPos.z);
                    droneTravelDirection.set(slideX / slideDist, 0, slideZ / slideDist);
                    const slideBlocked = castSurfaceObstacleRay
                      ? castSurfaceObstacleRay(droneNextPosition, droneTravelDirection, slideDist + forwardPad, sweepRadius) !== null
                      : castBuildingRay!(droneNextPosition, droneTravelDirection, slideDist + forwardPad + sweepRadius) !== null;
                    if (!slideBlocked) {
                      nextX = craftPos.x + slideX;
                      nextZ = craftPos.z + slideZ;
                      craftSpeedMps *= 0.86;
                      slid = true;
                    }
                  }
                }
              }
              if (!slid) {
                nextX = craftPos.x;
                nextZ = craftPos.z;
                craftSpeedMps *= 0.2;
              }
            }
          }
        }

        // Solid building collision for all aircraft & flying cars (airliner, helicopter, eVTOL, balloon, paraglider)
        // so they NEVER clip through skyscrapers or sink through rooftops!
        helicopterRoofContact = undefined;
        if (!isSurface && castBuildingRay) {
          const craftRadius =
            mode === "airplane" ? 11.5
            : mode === "helicopter" ? 5.2
            : mode === "flying_car" ? 2.4
            : 3.2;
          const rayY = Math.max(craftPos.y + 0.9, groundBelow + 1.1);
          droneNextPosition.set(nextX, isHelicopter ? rayY : Math.max(nextY + 0.9, groundBelow + 1.1), nextZ);
          droneTravelDirection.set(droneNextPosition.x - craftPos.x, droneNextPosition.y - rayY, droneNextPosition.z - craftPos.z);
          const travel = droneTravelDirection.length();
          const forwardHit = travel > 0.001
            ? castBuildingRay(
                droneNextPosition.set(craftPos.x, rayY, craftPos.z),
                droneTravelDirection.divideScalar(travel),
                travel + craftRadius,
              )
            : null;
          if (forwardHit !== null) {
            nextX = craftPos.x;
            nextZ = craftPos.z;
            if (isHelicopter) {
              helicopterVelocity.set(0, 0);
              craftSpeedMps = 0;
            } else if (isPlane) {
              // Auto-climb cleanly over skyscrapers instead of clipping or stalling
              craftAltOffset = Math.min(280, craftAltOffset + 36 * dt);
              nextY = groundHeightAt(nextX, nextZ) + craftAltOffset;
            } else {
              craftSpeedMps = 0;
            }
          }
          // Roof clearance check: prevent aircraft from descending inside a building mass
          const probeTopY = isHelicopter ? Math.max(craftPos.y + 1, nextY + 1) : Math.max(nextY + 45, groundBelow + 180);
          const roofDist = castBuildingRay(droneNextPosition.set(nextX, probeTopY, nextZ), down, probeTopY - groundBelow);
          if (roofDist !== null) {
            const roofY = probeTopY - roofDist;
            const roofMargin = mode === "airplane" ? 8.5 : isHelicopter ? helicopterSkidOffset : 0.35;
            if (nextY <= roofY + roofMargin + 0.002 && (craftPos.y >= roofY - 1.5 || !evtolOnGround)) {
              nextY = roofY + roofMargin;
              craftAltOffset = Math.max(craftAltOffset, nextY - groundHeightAt(nextX, nextZ));
              if (isHelicopter && helicopterClimbMps <= 0) {
                craftAltOffset = nextY - groundHeightAt(nextX, nextZ);
                helicopterCeiling = Math.max(helicopterCeiling, craftAltOffset + 60);
                helicopterClimbMps = 0;
                if (craftSpeedMps < 0.8) helicopterRoofContact = roofY;
              }
            }
          }
        }
        craftPos.set(nextX, nextY, nextZ);

        const bankRoll = (helicopterRoofContact === undefined ? input.moveX : 0) * (isHelicopter ? 0.29 : isPlane || isPara ? -0.34 : isGliderSport ? -0.24 : isSurface ? -0.14 : -0.2);
        const wheeliePitch = trickTimer > 0 && mode === "coastal_cycling" ? -0.45 : 0;
        const pitchTilt = helicopterRoofContact !== undefined ? 0 : wheeliePitch || (isPlane ? (input.ascend ? -0.15 : input.descend ? 0.12 : 0) : isSurface ? 0 : (-input.moveZ) * 0.14);

        flightPitch = THREE.MathUtils.damp(flightPitch, pitchTilt, 7, dt);
        flightRoll = THREE.MathUtils.damp(flightRoll, bankRoll, 7, dt);
        if (mode === "airplane") {
          airplaneGroup.position.copy(craftPos);
          airplaneGroup.rotation.set(flightPitch, craftYaw, flightRoll);
          updateFlightAudio("airplane", Math.abs(craftSpeedMps) / 140, input.ascend ? 1 : input.descend ? -0.6 : 0, boostTimer > 0);
        } else if (mode === "helicopter") {
          heliGroup.position.copy(craftPos);
          heliGroup.rotation.set(flightPitch, craftYaw, flightRoll, "YXZ");
          const standard = loadedFlightVisuals.get("helicopter");
          if (standard && input.allowHighDetail && !helicopterDetailRequested) {
            helicopterDetailRequested = true;
            loadFlightVisual("helicopterDetail");
          }
          const detailed = loadedFlightVisuals.get("helicopterDetail");
          if (standard) standard.visible = !detailed || !input.allowHighDetail;
          if (detailed) detailed.visible = Boolean(input.allowHighDetail);
          heliMainAngle = (heliMainAngle + dt * (boostTimer > 0 ? 46 : 34)) % (Math.PI * 2);
          heliTailAngle = (heliTailAngle + dt * 44) % (Math.PI * 2);
          mainRotor.rotation.y = heliMainAngle;
          tailRotor.rotation.x = heliTailAngle;
          for (const rotor of helicopterRotors) {
            if (rotor.main) rotor.main.rotation.y = heliMainAngle;
            if (rotor.tail) rotor.tail.rotation.x = heliTailAngle;
          }
          updateFlightAudio("helicopter", Math.abs(craftSpeedMps) / 70, input.ascend ? 1 : input.descend ? -0.6 : 0, boostTimer > 0);
        } else if (mode === "flying_car") {
          const airborne = craftAltOffset > 0.35 || input.ascend;
          evtolArmDeploy = THREE.MathUtils.damp(evtolArmDeploy, airborne ? 1 : 0, 5.5, dt);
          evtolGroup.position.copy(craftPos);
          // Flat & planted on 4 wheels during road driving; sleek pitch/bank tilt once airborne!
          evtolGroup.rotation.set(
            evtolOnGround ? 0 : flightPitch,
            craftYaw,
            evtolOnGround ? 0 : flightRoll,
          );
          const evSpin = dt * (boostTimer > 0 ? 58 : 42) * evtolArmDeploy;
          for (let i = 0; i < evRotors.length; i++) evRotors[i]!.rotation.y += evSpin * (i % 2 === 0 ? 1 : -1);
          const evWheelSpin = (craftSpeedMps * dt) / 0.36;
          if (evtolOnGround) {
            for (let i = 0; i < evWheels.length; i++) evWheels[i]!.rotation.x += evWheelSpin;
          }
          for (const arm of evFoldArms) {
            arm.pivot.rotation.y = THREE.MathUtils.lerp(arm.foldedY, arm.deployedY, evtolArmDeploy);
            const mat = arm.blurDisc.material as THREE.MeshBasicMaterial;
            mat.opacity = evtolArmDeploy * 0.42;
            arm.blurDisc.visible = evtolArmDeploy > 0.15;
          }
          if (airborne || evtolArmDeploy > 0.1) {
            updateFlightAudio("flying_car", Math.abs(craftSpeedMps) / 80, input.ascend ? 1 : input.descend ? -0.6 : 0, boostTimer > 0, Math.max(0.55, evtolArmDeploy));
          } else if (Math.abs(craftSpeedMps) > 0.25 || Math.abs(input.moveZ) > 0.05) {
            // Ground EV drivetrain motor hum + inverter whine scaled smoothly by road speed
            const groundSpeedRatio = Math.min(1.2, Math.abs(craftSpeedMps) / 26);
            const groundGain = Math.min(0.46, 0.18 + groundSpeedRatio * 0.28);
            updateFlightAudio("flying_car", groundSpeedRatio, 0, boostTimer > 0, groundGain);
          } else {
            stopFlightAudio();
          }
        } else if (mode === "hot_air_balloon") {
          balloonGroup.position.copy(craftPos);
          balloonGroup.rotation.set(0, craftYaw, Math.sin(elapsed * 0.9) * 0.04);
          burnerFlame.scale.set(1, input.ascend || boostTimer > 0 ? 1.65 : 0.75 + Math.sin(elapsed * 12) * 0.2, 1);
        } else if (mode === "paraglider") {
          paragliderGroup.position.copy(craftPos);
          paragliderGroup.rotation.set(pitchTilt, craftYaw + (boostTimer > 0 ? elapsed * 3.5 : 0), bankRoll);
        } else if (mode === "kayak") {
          kayakGroup.position.copy(craftPos);
          kayakGroup.rotation.set(0, craftYaw + (trickTimer > 0 ? (1 - trickTimer / 0.75) * Math.PI * 2 : 0), flightRoll);
          const paddling = Math.abs(craftSpeedMps) > 0.45;
          const paddleFreq = paddling ? (boostTimer > 0 ? 7.6 : 4.8) : 1.4;
          const phase = elapsed * paddleFreq;
          // Realistic alternating sea-kayak stroke: dip blade deeply below waterline (rz ±0.74 rad)
          // and sweep front-to-back underwater, then lift cleanly for recovery!
          const dip = Math.cos(phase);
          const sweep = Math.sin(phase);
          kayakPaddle.position.set(
            -dip * (paddling ? 0.14 : 0.03),
            (paddling ? 0.54 : 0.56) - Math.abs(dip) * (paddling ? 0.05 : 0.01),
            0.34 + Math.cos(phase * 2) * (paddling ? 0.05 : 0.01),
          );
          kayakPaddle.rotation.y = -sweep * (paddling ? 0.58 : 0.12);
          kayakPaddle.rotation.z = dip * (paddling ? 0.74 : 0.22);
          surfWaveGroup.position.set(craftPos.x, groundBelow, craftPos.z);
          surfWaveGroup.rotation.y = craftYaw;
          wakeMat.opacity = Math.min(0.62, 0.16 + Math.abs(craftSpeedMps) * 0.045);
        } else if (mode === "skateboard") {
          skateGroup.position.copy(craftPos);
          skateGroup.rotation.set(trickTimer > 0 ? Math.sin(trickSpin) * 0.35 : 0, craftYaw + trickSpin, flightRoll);
          const wheelRot = (craftSpeedMps * dt) / 0.055;
          for (let i = 0; i < skateWheels.length; i++) skateWheels[i]!.rotation.x += wheelRot;
        } else if (mode === "roller_skates") {
          rollerGroup.position.copy(craftPos);
          const glideSway = Math.abs(craftSpeedMps) > 0.5 ? Math.sin(elapsed * 5.2) * 0.11 : 0;
          rollerGroup.rotation.set(0, craftYaw + trickSpin, flightRoll + glideSway);
          const rwRot = (craftSpeedMps * dt) / 0.042;
          for (let i = 0; i < rollerWheels.length; i++) rollerWheels[i]!.rotation.x += rwRot;
          if (rollerBoots.length === 2) {
            const strideZ = Math.abs(craftSpeedMps) > 0.5 ? Math.sin(elapsed * 5.2) * 0.12 : 0;
            rollerBoots[0]!.position.z = 0.03 + strideZ;
            rollerBoots[1]!.position.z = 0.03 - strideZ;
          }
        } else if (mode === "surfing") {
          surfGroup.position.copy(craftPos);
          surfGroup.rotation.set(Math.sin(elapsed * 2.8) * 0.07 + (trickTimer > 0 ? -0.22 : 0), craftYaw + trickSpin, flightRoll);
          surfWaveGroup.position.set(craftPos.x, groundBelow, craftPos.z);
          surfWaveGroup.rotation.y = craftYaw;
          wakeMat.opacity = Math.min(0.62, 0.24 + Math.abs(craftSpeedMps) * 0.03);
        } else if (mode === "skiing") {
          skiGroup.position.copy(craftPos);
          const carveSway = Math.abs(craftSpeedMps) > 0.6 ? Math.sin(elapsed * 4.4) * 0.12 : 0;
          skiGroup.rotation.set(0, craftYaw + trickSpin, flightRoll + carveSway);
          const poleSwing = Math.abs(craftSpeedMps) > 0.6 ? Math.sin(elapsed * 4.4) : 0;
          for (let i = 0; i < skiPoleGroups.length; i++) {
            const sideSign = i === 0 ? -1 : 1;
            const phase = sideSign * poleSwing;
            skiPoleGroups[i]!.position.set(
              sideSign * 0.28,
              0.92 + Math.max(0, phase) * 0.05,
              0.36 + phase * 0.08,
            );
            skiPoleGroups[i]!.rotation.set(0.44 - phase * 0.22, 0, sideSign * 0.12);
          }
        } else {
          bikeGroup.position.copy(craftPos);
          bikeGroup.rotation.set(pitchTilt, craftYaw, bankRoll);
          bikeWheelF.rotation.x += craftSpeedMps * dt * 2.8;
          bikeWheelR.rotation.x += craftSpeedMps * dt * 2.8;
          bikeCrankGroup.rotation.x += craftSpeedMps * dt * 1.65;
          for (let i = 0; i < bikePedals.length; i++) bikePedals[i]!.rotation.x = -bikeCrankGroup.rotation.x;
        }

        return {
          overridePlayerPos: {
            x: craftPos.x,
            y: craftPos.y,
            z: craftPos.z,
            yaw: craftYaw,
          },
        };
      }

      // 2. Drone Mode
      if (mode === "drone") {
        lastPilotPos.x = playerPos.x;
        lastPilotPos.z = playerPos.z;
        const pilotYaw = actorGroup ? actorGroup.rotation.y : input.camYaw + Math.PI;
        const pilotGround = groundHeightAt(playerPos.x, playerPos.z);
        droneControllerGroup.visible = true;
        droneControllerGroup.position.set(
          playerPos.x + Math.sin(pilotYaw) * 0.36,
          pilotGround + 1.14,
          playerPos.z + Math.cos(pilotYaw) * 0.36,
        );
        droneControllerGroup.rotation.set(-0.42, pilotYaw, 0);
        const magnitude = Math.max(1, Math.hypot(input.moveX, input.moveZ));
        const hasManualInput = Math.abs(input.moveX) > 0.08 || Math.abs(input.moveZ) > 0.08 || input.ascend || input.descend;
        if (hasManualInput && droneRthActive) droneRthActive = false;

        let fwd = -input.moveZ / magnitude;
        let strafe = input.moveX / magnitude;
        const sinY = Math.sin(input.camYaw);
        const cosY = Math.cos(input.camYaw);
        const dSpeed = boostTimer > 0 ? 28 : 18;
        let x = craftPos.x + (-sinY * fwd + cosY * strafe) * dSpeed * dt;
        let z = craftPos.z + (-cosY * fwd - sinY * strafe) * dSpeed * dt;
        let vCmd = (input.ascend ? 14 : 0) - (input.descend ? 12 : 0);

        if (droneRthActive) {
          const toHomeX = lastPilotPos.x - craftPos.x;
          const toHomeZ = lastPilotPos.z - craftPos.z;
          const homeDist = Math.hypot(toHomeX, toHomeZ);
          if (homeDist > 4.5) {
            const rthSpd = Math.min(22, homeDist * 1.4);
            x = craftPos.x + (toHomeX / homeDist) * rthSpd * dt;
            z = craftPos.z + (toHomeZ / homeDist) * rthSpd * dt;
            fwd = 0.7;
            strafe = 0;
            vCmd = craftAltOffset < 18 ? 6 : 0;
          } else {
            // Hover gently 4.5 m above the pilot and finish RTH
            vCmd = craftAltOffset > 5.2 ? -6 : 0;
            if (craftAltOffset <= 5.5) droneRthActive = false;
          }
        }

        const ground = groundHeightAt(x, z);
        const desiredAltitude = THREE.MathUtils.clamp(craftAltOffset + vCmd * dt, 2.0, 120);
        const prevAlt = craftAltOffset;
        droneNextPosition.set(x, ground + desiredAltitude, z);
        droneTravelDirection.subVectors(droneNextPosition, craftPos);
        const travel = droneTravelDirection.length();
        const hit = travel > 0.001
          ? castBuildingRay?.(craftPos, droneTravelDirection.divideScalar(travel), travel + 0.58) ?? null
          : null;
        craftSpeedMps = hit === null && dt > 0 ? Math.hypot(x - craftPos.x, z - craftPos.z) / dt : 0;
        if (hit === null) {
          craftPos.copy(droneNextPosition);
          craftAltOffset = desiredAltitude;
        }
        droneVSpeedMps = dt > 0 ? (craftAltOffset - prevAlt) / dt : 0;
        droneFlightSec += dt;
        const drainRate = 0.045 + (craftSpeedMps / 28) * 0.035 + (Math.abs(droneVSpeedMps) > 1 ? 0.02 : 0);
        droneBatteryPct = Math.max(8, droneBatteryPct - drainRate * dt);
        dronePitchDeg = THREE.MathUtils.damp(dronePitchDeg, -fwd * 18, 8, dt);
        droneRollDeg = THREE.MathUtils.damp(droneRollDeg, strafe * 18, 8, dt);
        // Mode-2 RC sticks: Left = Throttle/Vert + Yaw, Right = Pitch/Fwd + Roll/Strafe
        droneStickLY = THREE.MathUtils.damp(droneStickLY, input.ascend ? 0.9 : input.descend ? -0.9 : 0, 10, dt);
        droneStickLX = THREE.MathUtils.damp(droneStickLX, 0, 10, dt);
        droneStickRY = THREE.MathUtils.damp(droneStickRY, fwd, 10, dt);
        droneStickRX = THREE.MathUtils.damp(droneStickRX, strafe, 10, dt);
        droneGroup.position.copy(craftPos);
        craftYaw = input.camYaw + Math.PI;
        droneGroup.rotation.set(fwd * 0.18, input.camYaw, -strafe * 0.18);
        const rotors = hdDroneRotors.length ? hdDroneRotors : droneProps;
        const droneSpin = dt * (boostTimer > 0 ? 78 : 62);
        for (let i = 0; i < rotors.length; i++) rotors[i]!.rotateY(droneSpin * (i === 0 || i === 3 ? 1 : -1));
        const pilotDist = Math.hypot(craftPos.x - lastPilotPos.x, craftPos.z - lastPilotPos.z);
        const distAtten = droneCameraActive ? 1.0 : Math.max(0.18, 1 - pilotDist / 90);
        updateFlightAudio(
          "drone",
          Math.abs(craftSpeedMps) / 24,
          droneVSpeedMps / 14,
          boostTimer > 0,
          distAtten,
        );

        if (droneCameraActive) {
          // 3rd-person follow cam 2.4 m behind & 0.65 m above the quadcopter so the drone itself
          // is clearly visible in frame alongside the panoramic aerial cityscape ahead!
          return {
            droneCamPos: {
              x: craftPos.x + Math.sin(input.camYaw) * 2.4,
              y: craftPos.y + 0.65,
              z: craftPos.z + Math.cos(input.camYaw) * 2.4,
              lookX: craftPos.x - Math.sin(input.camYaw) * 24,
              lookY: Math.max(0, craftPos.y - 4.2),
              lookZ: craftPos.z - Math.cos(input.camYaw) * 24,
            },
          };
        }
        return {};
      }

      // 4. Outdoor Wilderness Venue Animations
      if (mode === "camping") {
        flameOuter.scale.set(1 + Math.sin(elapsed * 14) * 0.12, 0.9 + Math.abs(Math.sin(elapsed * 11)) * 0.35, 1 + Math.cos(elapsed * 13) * 0.12);
        flameInner.scale.set(1, 0.85 + Math.abs(Math.cos(elapsed * 15)) * 0.3, 1);
      } else if (mode === "wild_fishing") {
        bobber.position.y = 0.12 + Math.sin(elapsed * 4.5) * 0.05;
        const pLocalX = playerPos.x - courtAnchor.x;
        const pLocalZ = playerPos.z - courtAnchor.z;
        const endPt = wildFish.visible ? wildFish.position : bobber.position;
        wildFishingLine.setEndpoints(pLocalX + 0.24, 2.25, pLocalZ - 1.15, endPt.x, endPt.y + (wildFish.visible ? 0.05 : 0.22), endPt.z);
        wildFishRig.tailPivot.rotation.y = Math.sin(elapsed * 24) * 0.42;
        for (let i = 0; i < wildSwimFish.length; i++) {
          const sf = wildSwimFish[i]!;
          const ang = elapsed * sf.spd + sf.phase;
          sf.rig.group.position.set(Math.cos(ang) * sf.r, -0.14 + Math.sin(elapsed * 2.4 + i) * 0.05, -3.2 + Math.sin(ang) * sf.r);
          sf.rig.group.rotation.y = -ang + (sf.spd > 0 ? 0 : Math.PI);
          sf.rig.tailPivot.rotation.y = Math.sin(elapsed * 12 + i) * 0.32;
        }
      } else if (mode === "wild_hiking") {
        sunHalo.rotation.z = elapsed * 0.8;
      } else if (mode === "hunting") {
        for (let i = 0; i < preyTargets.length; i++) {
          const pg = preyTargets[i]!;
          pg.position.x = Math.sin(elapsed * (1.1 + i * 0.45) + i * 2.1) * 5.2;
          const ring = pg.getObjectByName("eagle-ring");
          if (ring) ring.visible = eagleEyeTimer > 0;
        }
      } else if (mode === "beach_concert") {
        for (let i = 0; i < eqBars.length; i++) {
          const h = 0.7 + Math.abs(Math.sin(elapsed * (4.2 + i * 1.1) + i)) * 2.4;
          eqBars[i]!.scale.set(1, h, 1);
          eqBars[i]!.position.y = 0.45 + h;
        }
        for (let i = 0; i < stageSpots.length; i++) {
          stageSpots[i]!.rotation.z = Math.sin(elapsed * 1.6 + i * 1.3) * 0.28;
        }
      } else if (mode === "scuba_diving") {
        const ang = elapsed * 0.55;
        seaTurtle.position.set(Math.cos(ang) * 4.5, 2.2 + Math.sin(elapsed * 1.6) * 0.45, -2.0 + Math.sin(ang) * 4.5);
        seaTurtle.rotation.y = -ang;
        const flap = Math.sin(elapsed * 3.4) * 0.38;
        if (turtleFrontFlippers[0]) turtleFrontFlippers[0].rotation.z = flap;
        if (turtleFrontFlippers[1]) turtleFrontFlippers[1].rotation.z = -flap;
        for (let k = 0; k < kelpFronds.length; k++) {
          kelpFronds[k]!.rotation.z = Math.sin(elapsed * 1.8 + k * 0.9) * 0.16;
        }
      }
      for (let i = 0; i < outdoorMixers.length; i++) {
        outdoorMixers[i]!.update(dt);
      }

      // 5. Ball Sports & Projectiles (Basketball, Football, Ping-Pong, Badminton, Wild Fish, Arrow)
      if (actorGroup) lastPlayerYaw = actorGroup.rotation.y;
      lastPlayerMoveX = input.moveX;
      if (sportsActionTimer > 0) sportsActionTimer = Math.max(0, sportsActionTimer - dt);
      const actionT = sportsActionTimer > 0 ? THREE.MathUtils.clamp(1 - sportsActionTimer / Math.max(0.05, sportsActionDuration), 0, 1) : 0;
      let frameToast: string | undefined;
      let frameRewardYuan: number | undefined;
      let frameRewardMood: number | undefined;
      rallyTargetRing.visible = false;
      aimArrowGroup.visible = false;

      if (mode === "basketball") {
        lastBallPlayerLocal.set(playerPos.x - courtAnchor.x, 0, playerPos.z - courtAnchor.z);
        // Real human defender actively tracks between player & rim (shake them with WASD!)
        const targetDefX = THREE.MathUtils.lerp(activeRimLocal.x, lastBallPlayerLocal.x, 0.58);
        const targetDefZ = THREE.MathUtils.lerp(activeRimLocal.z, lastBallPlayerLocal.z, 0.55);
        bDefender.position.x = THREE.MathUtils.damp(bDefender.position.x, targetDefX, 2.3, dt);
        bDefender.position.z = THREE.MathUtils.damp(bDefender.position.z, targetDefZ, 2.3, dt);
        bDefender.lookAt(playerPos.x, courtAnchor.y, playerPos.z);
        updateSportsNpcRig("bball_def", dt);
        if (ballFlightT < 0) {
          const rimAng = Math.atan2(activeRimLocal.x - lastBallPlayerLocal.x, activeRimLocal.z - lastBallPlayerLocal.z);
          const angErr = Math.abs(Math.atan2(Math.sin(lastPlayerYaw - rimAng), Math.cos(lastPlayerYaw - rimAng)));
          aimArrowGroup.visible = true;
          aimArrowGroup.position.set(lastBallPlayerLocal.x, 0.04, lastBallPlayerLocal.z);
          aimArrowGroup.rotation.y = lastPlayerYaw;
          aimArrowMat.color.setHex(angErr <= 0.38 ? 0x22c55e : 0xf59e0b);
        }
      }
      if (mode === "football") {
        lastBallPlayerLocal.set(playerPos.x - courtAnchor.x, 0, playerPos.z - courtAnchor.z);
        const keeperRig = sportsNpcRigs.get("keeper");
        const keeperLimit = footballMouthLimit() - 0.25;
        const desiredKeeperX = keeperRig && keeperRig.diveTimer > 0
          ? THREE.MathUtils.clamp(shotHitTargetX, -keeperLimit, keeperLimit)
          : Math.sin(elapsed * 2.1) * Math.min(1.9, keeperLimit);
        footballGoal.toLocal(keeperLocal.copy(keeper.position));
        const keeperX = THREE.MathUtils.damp(keeperLocal.x, desiredKeeperX, keeperRig && keeperRig.diveTimer > 0 ? 5.2 : 3.0, dt);
        footballGoal.toWorld(keeper.position.set(keeperX, 0, 0.65));
        keeper.lookAt(playerPos.x, courtAnchor.y, playerPos.z);
        footballGoal.toWorld(fDefender.position.set(Math.cos(elapsed * 1.6) * 2.4, 0, 4));
        fDefender.lookAt(playerPos.x, courtAnchor.y, playerPos.z);
        updateSportsNpcRig("keeper", dt);
        updateSportsNpcRig("football_def", dt);
        if (ballFlightT < 0) {
          const targetX = footballAimX(lastBallPlayerLocal, lastPlayerYaw);
          const onGoal = targetX !== null && Math.abs(targetX) <= footballMouthLimit();
          aimArrowGroup.visible = true;
          aimArrowGroup.position.set(lastBallPlayerLocal.x, 0.04, lastBallPlayerLocal.z);
          aimArrowGroup.rotation.y = lastPlayerYaw;
          aimArrowMat.color.setHex(onGoal ? 0x22c55e : 0xf59e0b);
        }
      }
      if (mode === "pingpong") {
        lastBallPlayerLocal.set(playerPos.x - courtAnchor.x, 0, playerPos.z - courtAnchor.z);
        const oppTargetX = rallyDir === "to_opponent"
          ? THREE.MathUtils.clamp(ballEnd.x, -0.78, 0.78)
          : Math.sin(elapsed * 1.7) * 0.35;
        ppOpponent.position.x = THREE.MathUtils.damp(ppOpponent.position.x, oppTargetX, rallyPower ? 3.8 : 5.2, dt);
        ppOpponent.lookAt(playerPos.x, courtAnchor.y, playerPos.z);
        updateSportsNpcRig("pingpong", dt);
        if (rallyDir === "to_player" && ballFlightT >= 0) {
          const inReach = Math.abs(lastBallPlayerLocal.x - ballEnd.x) <= 0.88 && ballFlightT >= 0.40;
          rallyTargetRing.visible = true;
          rallyTargetRing.scale.setScalar(0.85);
          rallyTargetRing.position.set(ballEnd.x, 0.795, ballEnd.z * 0.75);
          rallyRingMat.color.setHex(inReach ? 0x22c55e : 0xfacc15);
        }
      }
      if (mode === "badminton") {
        lastBallPlayerLocal.set(playerPos.x - courtAnchor.x, 0, playerPos.z - courtAnchor.z);
        const oppTargetX = rallyDir === "to_opponent"
          ? THREE.MathUtils.clamp(ballEnd.x, -2.7, 2.7)
          : Math.sin(elapsed * 1.3) * 0.9;
        const oppTargetZ = rallyDir === "to_opponent"
          ? THREE.MathUtils.clamp(ballEnd.z - 0.35, -5.8, -1.5)
          : -4.2;
        badmOpponent.position.x = THREE.MathUtils.damp(badmOpponent.position.x, oppTargetX, rallyPower ? 2.4 : 3.4, dt);
        badmOpponent.position.z = THREE.MathUtils.damp(badmOpponent.position.z, oppTargetZ, 2.8, dt);
        badmOpponent.lookAt(playerPos.x, courtAnchor.y, playerPos.z);
        updateSportsNpcRig("badminton", dt);
        if (rallyDir === "to_player" && ballFlightT >= 0) {
          const inReach = Math.hypot(lastBallPlayerLocal.x - ballEnd.x, lastBallPlayerLocal.z - ballEnd.z) <= 1.75 && ballFlightT >= 0.42;
          rallyTargetRing.visible = true;
          rallyTargetRing.scale.setScalar(2.6);
          rallyTargetRing.position.set(ballEnd.x, 0.06, ballEnd.z);
          rallyRingMat.color.setHex(inReach ? 0x22c55e : 0xfacc15);
        }
      }

      if (ballFlightT >= 0) {
        const flightSpeed =
          mode === "pingpong" ? (rallyPower ? 1.55 : 1.18)
          : mode === "badminton" ? (rallyPower ? 1.25 : 0.88)
          : mode === "hunting" ? 1.85
          : 1.15;
        const prevT = ballFlightT;
        ballFlightT += dt * flightSpeed;
        if (mode === "football") {
          const t = Math.min(1, ballFlightT);
          const arc = Math.sin(t * Math.PI);
          const from = footballGoal.toLocal(shotFrom.copy(prevT === 0 ? ballStart : fBall.position));
          const to = footballGoal.toLocal(shotTo.copy(ballStart).lerp(ballEnd, t));
          to.x += arc * 0.65 * rallyCurveSign;
          to.y += arc * (ballPowerShot ? 0.50 : 1.15);
          const hit = footballGoal.sweep(from, to);
          // Count a goal only after the entire ball passes the open mouth.
          const line = -FOOTBALL_RADIUS;
          if (from.z > line && to.z <= line && (line - from.z) / (to.z - from.z) <= hit) {
            const crossing = (line - from.z) / (to.z - from.z);
            const x = THREE.MathUtils.lerp(from.x, to.x, crossing);
            const y = THREE.MathUtils.lerp(from.y, to.y, crossing);
            if (Math.abs(x) <= footballMouthLimit() && y >= FOOTBALL_RADIUS && y <= footballGoal.height - footballGoal.postRadius - FOOTBALL_RADIUS) {
              const keeperX = footballGoal.toLocal(keeperLocal.copy(keeper.position)).x;
              keeperCaught = Math.abs(keeperX - x) < 0.92;
              shotIsOnTarget = true;
              if (keeperCaught) {
                to.lerpVectors(from, to, crossing);
                ballFlightT = 1;
              }
            }
          }
          if (hit < 1 && !keeperCaught) {
            to.lerpVectors(from, to, Math.max(0, hit - 0.001));
            ballFlightT = 1;
          }
          fBall.position.copy(footballGoal.toWorld(to));
          fBall.rotation.z += dt * 16;
        }
        if (ballFlightT >= 1) {
          if (mode === "basketball") {
            ballFlightT = -1;
            if (pendingBallEventToast) {
              frameToast = pendingBallEventToast;
              pendingBallEventToast = "";
            }
            if (ballWillScore) {
              spawnVfxBurst(courtAnchor.x + ballEnd.x, courtAnchor.y + ballEnd.y, courtAnchor.z + ballEnd.z, 0xfacc15, 22, 6.8, 7, 0xf97316);
            }
          } else if (mode === "football") {
            ballFlightT = -1;
            footballHold = 0.7;
            if (shotIsOnTarget && !keeperCaught) {
              combo += 1;
              score += ballPowerShot ? 2 : 1;
              frameRewardYuan = ballPowerShot ? 35 : 20;
              frameRewardMood = ballPowerShot ? 16 : 10;
              frameToast = ballPowerShot
                ? `⚡ 倒挂金钩破门！GOAL！（比分 ${score}:${aiScore}，+¥35）`
                : `⚽ 精准兜射直挂死角破门！GOAL！（比分 ${score}:${aiScore}，+¥20）`;
              spawnVfxBurst(courtAnchor.x + fBall.position.x, courtAnchor.y + fBall.position.y, courtAnchor.z + fBall.position.z, 0x22c55e, 26, 7.5, 6, 0xfacc15);
            } else if (keeperCaught) {
              combo = 0;
              aiScore += 1;
              frameToast = `🧤 门将鱼跃扑救将球挡出！瞄准另一侧空角再射（比分 ${score}:${aiScore}）`;
            } else {
              combo = 0;
              frameToast = `⚽ 射偏出界了！调整身体朝向让绿色瞄准箭头对准球门再踢！`;
            }
          } else if (mode === "pingpong" || mode === "badminton") {
            const isPP = mode === "pingpong";
            if (rallyDir === "to_opponent") {
              const oppPos = isPP ? ppOpponent.position : badmOpponent.position;
              const oppReach = isPP
                ? Math.abs(oppPos.x - ballEnd.x)
                : Math.hypot(oppPos.x - ballEnd.x, oppPos.z - ballEnd.z);
              const maxOppReach = isPP ? (rallyPower ? 0.56 : 0.72) : (rallyPower ? 1.35 : 1.75);
              if (oppReach <= maxOppReach && rallyHits < 7) {
                // Real AI opponent swings their RightHand paddle/racket and sends a return!
                const oppRig = sportsNpcRigs.get(isPP ? "pingpong" : "badminton");
                if (oppRig) oppRig.swingTimer = isPP ? 0.42 : 0.48;
                rallyDir = "to_player";
                rallyPower = false;
                ballStart.copy(ballEnd);
                if (isPP) {
                  ballEnd.set(THREE.MathUtils.clamp((Math.random() - 0.5) * 1.25, -0.66, 0.66), 0.94, 1.32);
                } else {
                  ballEnd.set(THREE.MathUtils.clamp((Math.random() - 0.5) * 4.4, -2.5, 2.5), 1.45, 2.4 + Math.random() * 2.2);
                }
                ballFlightT = 0;
              } else {
                // Player hit an unreachable winner!
                rallyDir = "idle_serve";
                ballFlightT = -1;
                combo += 1;
                score += 1;
                frameRewardYuan = isPP ? 12 : 14;
                frameRewardMood = 8;
                frameToast = isPP
                  ? `🏓 精彩制胜分（${rallyHits} 拍对拉拿下）！比分 ${score}:${aiScore}（+¥12）`
                  : `🏸 漂亮杀球得分（${rallyHits} 拍拉吊拿下）！比分 ${score}:${aiScore}（+¥14）`;
                spawnVfxBurst(courtAnchor.x + ballEnd.x, courtAnchor.y + ballEnd.y, courtAnchor.z + ballEnd.z, isPP ? 0xfde047 : 0x34d399, 18, 5.5, 6, 0x3b82f6);
              }
            } else if (rallyDir === "to_player") {
              // Player missed the incoming return -> AI scores!
              rallyDir = "idle_serve";
              ballFlightT = -1;
              combo = 0;
              aiScore += 1;
              frameToast = isPP
                ? `🏓 没来得及接住回球，对手得分！（比分 ${score}:${aiScore}，按空格重新发球）`
                : `🏸 羽球落地未接到，对手得分！（比分 ${score}:${aiScore}，按空格重新发球）`;
            } else {
              ballFlightT = -1;
            }
          } else {
            ballFlightT = -1;
            wildFish.visible = false;
            arrowMesh.visible = false;
          }
        } else {
          const t = ballFlightT;
          const bx = ballStart.x + (ballEnd.x - ballStart.x) * t;
          const bz = ballStart.z + (ballEnd.z - ballStart.z) * t;
          if (mode === "basketball") {
            const peakH = ballPowerShot ? 1.35 : 3.1;
            // On a swish, dip cleanly through the hoop net on the last 15% of flight
            const swishDip = ballWillScore && t > 0.85 ? -((t - 0.85) / 0.15) * 0.72 : 0;
            const by = ballStart.y + (ballEnd.y - ballStart.y) * t + Math.sin(t * Math.PI) * peakH + swishDip;
            bBall.position.set(bx, by, bz);
            bBall.rotation.x += dt * 14;
          } else if (mode === "pingpong") {
            // Authentic ping-pong trajectory: arcs cleanly over net (y=0.94) and bounces on receiving table at t=0.68!
            const tableY = 0.805;
            const by = t < 0.68
              ? THREE.MathUtils.lerp(ballStart.y, tableY, t / 0.68) + Math.sin((t / 0.68) * Math.PI) * (rallyPower ? 0.34 : 0.46)
              : THREE.MathUtils.lerp(tableY, ballEnd.y, (t - 0.68) / 0.32) + Math.sin(((t - 0.68) / 0.32) * Math.PI) * 0.14;
            ppBall.position.set(bx, by, bz);
          } else if (mode === "badminton") {
            const peakH = rallyPower ? 1.85 : 3.2;
            const by = ballStart.y + (ballEnd.y - ballStart.y) * t + Math.sin(t * Math.PI) * peakH;
            shuttle.position.set(bx, by, bz);
            shuttle.rotation.x = Math.PI * 0.32 + t * 1.45;
          } else if (mode === "wild_fishing") {
            const by = ballStart.y + (ballEnd.y - ballStart.y) * t + Math.sin(t * Math.PI) * 2.8;
            wildFish.visible = true;
            wildFish.position.set(bx, by, bz);
            wildFish.rotation.z = t * Math.PI * 2;
          } else if (mode === "hunting") {
            const by = ballStart.y + (ballEnd.y - ballStart.y) * t + Math.sin(t * Math.PI) * 1.2;
            arrowMesh.visible = true;
            arrowMesh.position.set(bx, by, bz);
          }
        }
      } else {
        if (mode === "basketball") {
          // Bounce basketball directly beneath the player's LIVE RightHand bone world position!
          const rHand = actorGroup ? mixamoBone(actorGroup, "RightHand") : undefined;
          const bouncePhase = Math.abs(Math.sin(elapsed * 6.2));
          if (rHand) {
            rHand.getWorldPosition(_playerHandWorld);
            const handLocalX = _playerHandWorld.x - courtAnchor.x;
            const handLocalZ = _playerHandWorld.z - courtAnchor.z;
            const handLocalY = Math.max(0.45, _playerHandWorld.y - courtAnchor.y - 0.12);
            bBall.position.set(handLocalX, 0.15 + bouncePhase * (handLocalY - 0.15), handLocalZ);
          } else {
            const pYaw = actorGroup ? actorGroup.rotation.y : 0;
            const handOffX = Math.cos(pYaw) * -0.30 + Math.sin(pYaw) * 0.34;
            const handOffZ = -Math.sin(pYaw) * -0.30 + Math.cos(pYaw) * 0.34;
            bBall.position.set(lastBallPlayerLocal.x + handOffX, 0.15 + bouncePhase * 0.75, lastBallPlayerLocal.z + handOffZ);
          }
          bBall.rotation.x += dt * 4;
        } else if (mode === "football") {
          footballHold = Math.max(0, footballHold - dt);
          if (footballHold === 0) {
            // Place soccer ball cleanly in front of the player's right kicking foot!
            const pYaw = actorGroup ? actorGroup.rotation.y : 0;
            fBall.position.set(
              lastBallPlayerLocal.x + Math.sin(pYaw) * 0.48 - Math.cos(pYaw) * 0.12,
              0.15,
              lastBallPlayerLocal.z + Math.cos(pYaw) * 0.48 + Math.sin(pYaw) * 0.12,
            );
            const from = footballGoal.toLocal(shotFrom.set(lastBallPlayerLocal.x, 0.15, lastBallPlayerLocal.z));
            const to = footballGoal.toLocal(shotTo.copy(fBall.position));
            fBall.position.copy(footballGoal.toWorld(to.lerpVectors(from, to, footballGoal.sweep(from, to))));
          }
        } else if (mode === "pingpong") {
          // Ball held ready on player's side awaiting serve ([Space] or [F])
          ppBall.position.set(THREE.MathUtils.clamp(lastBallPlayerLocal.x, -0.68, 0.68), 0.96 + Math.sin(elapsed * 4.0) * 0.04, 1.32);
        } else if (mode === "badminton") {
          // Shuttle held ready on player's side awaiting serve ([Space] or [F])
          shuttle.position.set(THREE.MathUtils.clamp(lastBallPlayerLocal.x, -2.4, 2.4), 1.35 + Math.sin(elapsed * 3.5) * 0.05, 3.1);
        }
      }

      if (mode === "basketball") {
        const dribbleBounce = Math.abs(Math.sin(elapsed * 6.2));
        return {
          sportsPose: sportsActionTimer > 0 ? (ballPowerShot ? "bball_dunk" : "bball_shoot") : "bball_dribble",
          sportsActionT: sportsActionTimer > 0 ? actionT : dribbleBounce,
          toast: frameToast,
          rewardYuan: frameRewardYuan,
          rewardMood: frameRewardMood,
        };
      }
      if (mode === "football") {
        return {
          sportsPose: sportsActionTimer > 0 ? (ballPowerShot ? "football_bicycle" : "football_kick") : "none",
          sportsActionT: actionT,
          toast: frameToast,
          rewardYuan: frameRewardYuan,
          rewardMood: frameRewardMood,
        };
      }
      if (mode === "pingpong") {
        return {
          sportsPose: sportsActionTimer > 0 ? "pp_swing" : "pp_ready",
          sportsActionT: actionT,
          toast: frameToast,
          rewardYuan: frameRewardYuan,
          rewardMood: frameRewardMood,
        };
      }
      if (mode === "badminton") {
        return {
          sportsPose: sportsActionTimer > 0 ? "badm_smash" : "badm_ready",
          sportsActionT: actionT,
          toast: frameToast,
          rewardYuan: frameRewardYuan,
          rewardMood: frameRewardMood,
        };
      }
      if (mode === "wild_fishing") {
        return {
          sportsPose: sportsActionTimer > 0 || (ballFlightT >= 0 && ballFlightT < 0.5) ? "fishing_cast" : "fishing_hold",
          sportsActionT: actionT,
        };
      }
      if (mode === "hunting") {
        return { sportsPose: "archery_draw", sportsActionT: actionT };
      }
      if (mode === "beach_concert") {
        return { sportsPose: "guitar_play", sportsActionT: actionT };
      }
      if (mode === "wild_hiking" || mode === "expedition") {
        return { sportsPose: "hiking_pole", sportsActionT: actionT };
      }
      if (mode === "camping") {
        return { sportsPose: "camp_roast", sportsActionT: actionT };
      }
      return {};
    },

    snapshot() {
      return {
        mode,
        altitudeM: Math.max(0, Math.round(craftAltOffset)),
        speedKmh: Math.round(Math.abs(craftSpeedMps) * 3.6),
        score,
        aiScore,
        combo,
        droneCameraActive,
        airlinerModel,
        ...(mode === "airplane" || mode === "helicopter" || mode === "flying_car" || mode === "drone" ||
          mode === "hot_air_balloon" || mode === "paraglider"
          ? { flightPosition: { x: craftPos.x, z: craftPos.z, yaw: craftYaw } } : {}),
        ...(mode === "drone" ? (() => {
          const distM = Math.round(Math.hypot(craftPos.x - lastPilotPos.x, craftPos.z - lastPilotPos.z));
          const headingDeg = ((Math.round((craftYaw * 180) / Math.PI) % 360) + 360) % 360;
          const signalDbm = Math.max(-92, Math.round(-48 - distM * 0.028));
          const signalBars = distM < 250 ? 5 : distM < 550 ? 4 : distM < 900 ? 3 : distM < 1400 ? 2 : 1;
          const sats = Math.min(24, Math.max(14, 17 + Math.floor(craftAltOffset / 18)));
          const battPct = Math.round(droneBatteryPct);
          const batteryVolts = Number((13.6 + (droneBatteryPct / 100) * 3.2).toFixed(1));
          const remainMin = Math.max(1, Math.round((droneBatteryPct / 100) * 32));
          return {
            droneTelemetry: {
              altM: Number(Math.max(0, craftAltOffset).toFixed(1)),
              distM,
              speedKmh: Math.round(Math.abs(craftSpeedMps) * 3.6),
              hSpeedMps: Number(Math.abs(craftSpeedMps).toFixed(1)),
              vSpeedMps: Number(droneVSpeedMps.toFixed(1)),
              headingDeg,
              pitchDeg: Math.round(dronePitchDeg),
              rollDeg: Math.round(droneRollDeg),
              gimbalPitchDeg: -15,
              batteryPct: battPct,
              batteryVolts,
              remainMin,
              satellites: sats,
              signalBars,
              signalDbm,
              flightMode: (droneRthActive ? "RTH" : boostTimer > 0 ? "S-MODE" : "N-MODE") as "N-MODE" | "S-MODE" | "RTH",
              flightTimeSec: Math.floor(droneFlightSec),
              stickL: { x: droneStickLX, y: droneStickLY },
              stickR: { x: droneStickRX, y: droneStickRY },
              relX: craftPos.x - lastPilotPos.x,
              relZ: craftPos.z - lastPilotPos.z,
              droneYaw: craftYaw,
            },
          };
        })() : {}),
        lastEventText,
      };
    },

    dispose() {
      clearPortableGoal();
      disposed = true;
      stopFlightAudio();
      if (propBlurTex) {
        propBlurTex.dispose();
        propBlurTex = null;
      }
      for (const model of loadedFlightVisuals.values()) disposeFlightVisual(model);
      loadedFlightVisuals.clear();
      root.removeFromParent();
    },
  };
}
