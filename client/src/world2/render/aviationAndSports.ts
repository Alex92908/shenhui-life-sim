import { attachFishingRod, disposeFishingRod, updateFishingRod } from "../gameplay/fishingRod";
import { campsiteBedPose, campsiteInteraction, campsiteView, createCampsite, nearestCampChair, type CampInteraction } from "./campsite";
import type { BenchSeat } from "./streetAmenities";
import { FISHING_CAST_DISTANCE } from "./outdoorVenue";
import { createFootballGoal, FOOTBALL_RADIUS, PORTABLE_GOAL } from "./footballGoal";
import type { PhysicsWorld } from "../physics";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { applyCyclingLimbIK, mixamoBone, rotateBoneToward, type BikeRiderContactPoints } from "../gameplay/character";
import { createGLTFLoader } from "../gameplay/modelLoader";
import { buildRideContacts, sampleRideContacts, type VehicleContacts } from "../gameplay/rideContacts";
import { fitSedanSteering } from "../gameplay/sedanFinish";
import { batchVehicleBody, createVehicleWheelRig, simplifyVehicleGlass } from "../gameplay/vehicleRig";
import type { WorldEventBus } from "../gameplay/worldEventBus";
import {
  CONCERT_SONG_LIST,
  createConcertSongPlayer,
  type ConcertBandMix,
  type ConcertBandRole,
  type ConcertPlayerState,
  type ConcertSongMeta,
} from "../audio/concertSongs";
export { CONCERT_SONG_LIST, type ConcertBandMix, type ConcertBandRole, type ConcertPlayerState, type ConcertSongMeta };
import {
  createBobberAndHook,
  createFishingCoolerBox,
  createFishingLine,
  createKeepnet,
  createLandingNet,
  createRealisticFish,
  createRodStand,
} from "./fishingKit";

function batchStaticMeshes(model: THREE.Group) {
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
    tagline: "瞄准丛林移动野狼、赤狐、梅花鹿与五环靶标，发射发光 3D 箭矢命中爆星",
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
    name: "大鹏珊瑚礁深海叉鱼 · 潜海捕鲜",
    emoji: "🔱",
    tagline: "WASD 潜游，R/C 改变深度。留意礁鲨冲刺的方向，用 A/D 横游或换深度躲避。空格发射鱼叉，F 冲刺或互动。",
    actionLabel: "🔱 发射鱼叉 [空格]",
    secondaryActionLabel: "🫧 冲刺/采珠 [F]",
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
  flyingCarPreparing?: boolean;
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
  wildFishing?: {
    phase: "ready" | "baiting" | "charging" | "casting" | "waiting" | "nibble" | "bite" | "fighting" | "netting" | "keepnet";
    castPower: number;
    aimAngleDeg: number;
    fightProgress: number;
    lineTension: number;
    fishSurging: boolean;
    keepnetCount: number;
    rodOnStand: boolean;
    hasBait: boolean;
    speciesName: string;
  };
  concert?: ConcertPlayerState;
  hunting?: {
    charging: boolean;
    chargePct: number;
    aimPitchDeg: number;
    eagleEye: boolean;
    boarsHit: number;
    snakesHit: number;
    deerHit: number;
    targetsHit: number;
    lockedName: string;
    lockedDist: number;
    nearestPreyName: string;
    nearestPreyDist: number;
    nearestPreyBearing: string;
    chasingCount: number;
  };
  spearfishing?: {
    oxygenPct: number;
    depthM: number;
    grouperCaught: number;
    fishCaught: number;
    lobsterCaught: number;
    crabCaught: number;
    pearlsFound: number;
    lockedName: string;
    nearGatherPrompt: string;
    sharkWarning: string;
    sharkDodges: number;
    harpoonState: "ready" | "flying" | "reeling";
  };
  helicopterLanded?: boolean;
  helicopterRoofBelowM?: number;
  parkedHelicopter?: { x: number; y: number; z: number; yaw: number; roofY?: number } | null;
  campTableItems?: Array<{ slotIdx: number; foodId: string; label: string; energy: number; mood: number }>;
  lastEventText: string;
}

export interface AviationSportUpdateResult {
  overridePlayerPos?: { x: number; y: number; z: number; yaw: number };
  scubaMotion?: { effort: number; pitch: number; roll: number; strafe: number; boosting: boolean; grounded: boolean; floorY: number };
  droneCamPos?: { x: number; y: number; z: number; lookX: number; lookY: number; lookZ: number };
  sportsPose?: "none" | "bball_dribble" | "bball_shoot" | "bball_dunk" | "football_kick" | "football_bicycle" | "pp_ready" | "pp_swing" | "badm_ready" | "badm_smash" | "fishing_hold" | "fishing_cast" | "fishing_bait" | "fishing_fight" | "fishing_net" | "fishing_keepnet" | "archery_draw" | "guitar_play" | "bass_play" | "keys_play" | "drums_play" | "spearfishing" | "hiking_pole" | "camp_roast" | "camp_eat" | "camp_eat_steak" | "camp_eat_oyster" | "camp_eat_wing" | "camp_eat_corn" | "camp_drink_beer";
  /** Normalized 0..1 progress of the current active sports swing/shot/kick for phase-locked 2-bone IK. */
  sportsActionT?: number;
  fishingReelSpeed?: number;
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

export const GUITAR_NOTES = ["Do", "Re", "Mi", "Fa", "Sol", "La", "Si", "高音 Do"] as const;
const GUITAR_PITCHES = [60, 62, 64, 65, 67, 69, 71, 72] as const;

export interface AviationAndSportsSystem {
  start(
    mode: Exclude<AviationSportMode, "none">,
    origin: { x: number; y?: number; z: number; yaw?: number; returnPoint?: { x: number; z: number } },
  ): { spawnX: number; spawnZ: number; toast: string };
  stop(): { returnX: number; returnZ: number; returnFloorY?: number; toast: string; landedAtFlightPos?: boolean } | null;
  interactAtCamp(x: number, z: number): CampInteraction | null;
  getCampView(x: number, z: number, yaw: number): {x: number; y: number; z: number} | null;
  toggleCampTentZipper?(force?: boolean): boolean;
  isCampTentZipped?(): boolean;
  setCampBedCovered?(covered: boolean): boolean;
  getCampBedPose?(): { x: number; y: number; z: number; yaw: number; exitX: number; exitZ: number; shoeX?: number; shoeY?: number; shoeZ?: number; shoeYaw?: number } | null;
  serveCampFood?(item: { foodId: string; label: string; energy: number; mood: number }): { ok: boolean; toast: string };
  consumeCampFood?(slotIdx?: number): { ok: boolean; label?: string; energy?: number; mood?: number; toast: string };
  eatCampFood?(itemName: string, foodId?: string): { toast: string };
  nearestActivitySeat?(x: number, z: number, maxDist?: number): BenchSeat | null;
  setWildFishingControl?(ctrl: { aimDir?: number; holdAction?: boolean; toggleRodStand?: boolean; triggerBait?: boolean }): void;
  setHuntingControl?(ctrl: {
    aimPitchDir?: number;
    holdDraw?: boolean;
    aiming?: boolean;
    aimOrigin?: { x: number; y: number; z: number };
    aimDir?: { x: number; y: number; z: number };
  }): void;
  requestScubaLanding(): void;
  clipScubaCamera(target: THREE.Vector3, view: THREE.Vector3): void;
  playGuitarNote(index: number): void;
  playConcertSong?(songId?: string): { title: string; toast: string };
  toggleConcertSong?(): { playing: boolean; toast: string };
  nextConcertSong?(): { title: string; toast: string };
  toggleConcertBandPart?(part: keyof ConcertBandMix): { bandMix: ConcertBandMix; toast: string };
  setConcertBandRole?(role: ConcertBandRole): { role: ConcertBandRole; toast: string };
  addConcertCustomSong?(name: string, objectUrl: string): { title: string; toast: string };
  triggerAction(): { toast: string; scored?: boolean; rewardYuan?: number; rewardMood?: number; restoreEnergy?: boolean };
  triggerSecondaryAction(): { toast: string; scored?: boolean; rewardYuan?: number; rewardMood?: number; restoreEnergy?: boolean };
  triggerDescend(): { toast: string };
  toggleDroneCamera(): { active: boolean; toast: string };
  returnDroneHome?(): { active: boolean; toast: string };
  disembarkHelicopter?(): { returnX: number; returnZ: number; returnFloorY?: number; toast: string } | null;
  boardParkedHelicopter?(): { spawnX: number; spawnZ: number; toast: string } | null;
  isNearParkedHelicopter?(x: number, y: number, z: number, maxDist?: number): boolean;
  cycleAirlinerModel?(): { model: "b787" | "a350" | "a380"; toast: string };
  /** Returns the rigid child seatSocket (Ferris-Wheel-grade motion binding, ZERO 1-frame jitter!). */
  updateFishingLine(actor: THREE.Object3D | null | undefined): void;
  getMountSeatSocket(): THREE.Object3D | null;
  getFlyingCarDriverContacts(): BikeRiderContactPoints | null;
  /** Returns live sport rig telemetry (crank angle, paddle, ski poles, stride) for real-time 2-bone IK binding. */
  getSportRigState?(): SportRigState;
  update(
    dt: number,
    playerPos: { x: number; z: number },
    actorGroup: THREE.Object3D | null | undefined,
    input: { moveX: number; moveZ: number; ascend: boolean; descend: boolean; camYaw: number; camPitch?: number; yawInput?: number; allowHighDetail?: boolean },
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
  worldBus?: WorldEventBus,
  rightHandDrive = false,
  warmFlightObject?: (model: THREE.Object3D, ready: () => void) => void,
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
  let surfaceSlopePitch = 0;
  let flightRoll = 0;

  const sampleLandDeck = (x: number, z: number, refY: number, terrainY: number) => {
    let y = terrainY;
    let nx = 0;
    let ny = 1;
    let nz = 0;
    if (physics) {
      const rayStartY = Math.max(refY, terrainY) + 1.25;
      const deckRay = new physics.rapier.Ray({ x, y: rayStartY, z }, { x: 0, y: -1, z: 0 });
      const deckHit = physics.world.castRayAndGetNormal(
        deckRay,
        4.5,
        true,
        undefined,
        undefined,
        undefined,
        undefined,
        (col) => !col.isSensor() && col.shapeType() !== physics.rapier.ShapeType.Capsule,
      );
      if (deckHit && Math.abs(deckHit.normal.y) >= 0.45) {
        const hitY = rayStartY - deckHit.timeOfImpact;
        if (hitY >= terrainY - 0.1 && hitY <= Math.max(refY, terrainY) + 1.05) {
          const sign = deckHit.normal.y < 0 ? -1 : 1;
          nx = deckHit.normal.x * sign;
          ny = deckHit.normal.y * sign;
          nz = deckHit.normal.z * sign;
          // Pedestrian overpass central wheel ramps (`buffers.ramp`) sit +0.035m..+0.042m
          // above the smooth `buffers.floor` walk collider; add matching clearance on inclined
          // elevated decks so wheels, boards, skates, and feet ride flush ON TOP of the ramp.
          const rampOffset = hitY > terrainY + 0.05 && ny < 0.996 ? 0.045 : 0;
          y = Math.max(terrainY, hitY + rampOffset);
        }
      }
    }
    return { y, nx, ny, nz };
  };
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
  let helicopterRoofBelowM: number | undefined;
  let parkedHelicopter: { x: number; y: number; z: number; yaw: number; roofY?: number } | null = null;
  let parkedHeliRoofCollider: ReturnType<PhysicsWorld["world"]["createCollider"]> | null = null;
  const clearParkedHeliRoofCollider = () => {
    if (parkedHeliRoofCollider && physics) {
      try { physics.world.removeCollider(parkedHeliRoofCollider, true); } catch { /* ignore */ }
    }
    parkedHeliRoofCollider = null;
  };
  const ensureParkedHeliRoofSlab = (x: number, roofY: number, z: number) => {
    clearParkedHeliRoofCollider();
    if (!physics || roofY <= groundHeightAt(x, z) + 1.2) return;
    parkedHeliRoofCollider = physics.world.createCollider(
      physics.rapier.ColliderDesc.cuboid(14, 0.45, 14).setTranslation(x, roofY - 0.45, z),
    );
  };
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
  let evtolDriverContacts: VehicleContacts | null = null;
  let evtolWheelRig: ReturnType<typeof createVehicleWheelRig> | null = null;
  evtolSeatSocket.position.set(rightHandDrive ? -0.41 : 0.41, 0.68, 0.48);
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

  const ensureAudioCtx = (): AudioContext | null => {
    if (typeof window === "undefined") return null;
    try {
      if (!flightAudioCtx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return null;
        flightAudioCtx = new Ctor();
      }
      if (flightAudioCtx.state === "suspended") void flightAudioCtx.resume();
      return flightAudioCtx;
    } catch {
      return null;
    }
  };

  const concertPlayer = createConcertSongPlayer({
    getAudioCtx: ensureAudioCtx,
    onStrum: (intensity) => {
      if (mode !== "beach_concert") return;
      sportsActionDuration = 0.28;
      sportsActionTimer = Math.max(sportsActionTimer, 0.24 * intensity);
    },
  });

  const playGuitarNote = (index: number) => {
    const midi = GUITAR_PITCHES[index];
    if (mode !== "beach_concert" || midi === undefined) return;
    sportsActionDuration = 0.24;
    sportsActionTimer = sportsActionDuration;
    const ctx = ensureAudioCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const role = concertPlayer.getState().playerRole;
      if (role === "drums") {
        // Real 8-piece drum kit pads: Kick, Snare, Closed Hat, Open Hat, High Tom, Low Tom, Crash, Ride
        if (index === 0 || index === 4 || index === 5) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          const startHz = index === 0 ? 130 : index === 4 ? 210 : 145;
          const endHz = index === 0 ? 44 : index === 4 ? 110 : 72;
          osc.type = "sine";
          osc.frequency.setValueAtTime(startHz, now);
          osc.frequency.exponentialRampToValueAtTime(endHz, now + 0.14);
          gain.gain.setValueAtTime(0.28, now);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
          osc.connect(gain).connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.24);
          osc.onended = () => { osc.disconnect(); gain.disconnect(); };
        } else {
          const dur = index === 6 ? 0.65 : index === 7 ? 0.42 : index === 3 ? 0.28 : index === 1 ? 0.15 : 0.06;
          const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
          const buf = ctx.createBuffer(1, len, ctx.sampleRate);
          const ch = buf.getChannelData(0);
          for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
          const src = ctx.createBufferSource();
          src.buffer = buf;
          const flt = ctx.createBiquadFilter();
          flt.type = index === 1 ? "bandpass" : "highpass";
          flt.frequency.value = index === 1 ? 1650 : index === 6 ? 3400 : 5800;
          const gain = ctx.createGain();
          gain.gain.setValueAtTime(index === 1 ? 0.20 : 0.14, now);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
          src.connect(flt).connect(gain).connect(ctx.destination);
          src.start(now);
          src.stop(now + dur + 0.02);
          src.onended = () => { src.disconnect(); flt.disconnect(); gain.disconnect(); };
        }
        return;
      }
      if (role === "bass") {
        // Deep punchy 1-octave-lower electric fingered bass (sawtooth + sub sine + resonant lowpass)
        const hz = 440 * 2 ** ((midi - 24 - 69) / 12);
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.001, now);
        env.gain.exponentialRampToValueAtTime(0.24, now + 0.01);
        env.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
        const flt = ctx.createBiquadFilter();
        flt.type = "lowpass";
        flt.frequency.setValueAtTime(720, now);
        flt.frequency.exponentialRampToValueAtTime(190, now + 0.55);
        const saw = ctx.createOscillator();
        saw.type = "sawtooth";
        saw.frequency.value = hz;
        const sub = ctx.createOscillator();
        sub.type = "sine";
        sub.frequency.value = hz;
        saw.connect(flt).connect(env);
        sub.connect(env);
        env.connect(ctx.destination);
        saw.start(now);
        sub.start(now);
        saw.stop(now + 0.68);
        sub.stop(now + 0.68);
        saw.onended = () => { saw.disconnect(); sub.disconnect(); flt.disconnect(); env.disconnect(); };
        return;
      }
      if (role === "keys") {
        // Shimmering Rhodes Electric Piano (fundamental sine + warm bell tine overtone + gentle sustain)
        const hz = 440 * 2 ** ((midi - 69) / 12);
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.001, now);
        env.gain.exponentialRampToValueAtTime(0.18, now + 0.012);
        env.gain.exponentialRampToValueAtTime(0.06, now + 0.45);
        env.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
        env.connect(ctx.destination);
        const fund = ctx.createOscillator();
        fund.type = "sine";
        fund.frequency.value = hz;
        const tine = ctx.createOscillator();
        tine.type = "triangle";
        tine.frequency.value = hz * 3.0;
        const tineGain = ctx.createGain();
        tineGain.gain.setValueAtTime(0.16, now);
        tineGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        fund.connect(env);
        tine.connect(tineGain).connect(env);
        fund.start(now);
        tine.start(now);
        fund.stop(now + 1.28);
        tine.stop(now + 0.25);
        fund.onended = () => { fund.disconnect(); tine.disconnect(); tineGain.disconnect(); env.disconnect(); };
        return;
      }
      // Acoustic steel-string guitar pluck (triangle + bright sawtooth harmonic + body lowpass sweep)
      const hz = 440 * 2 ** ((midi - 69) / 12);
      const envelope = ctx.createGain();
      envelope.gain.setValueAtTime(0.001, now);
      envelope.gain.exponentialRampToValueAtTime(0.18, now + 0.006);
      envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.92);
      const flt = ctx.createBiquadFilter();
      flt.type = "lowpass";
      flt.frequency.setValueAtTime(Math.min(4600, hz * 5.5), now);
      flt.frequency.exponentialRampToValueAtTime(Math.max(460, hz * 1.6), now + 0.85);
      flt.connect(envelope).connect(ctx.destination);
      const osc1 = ctx.createOscillator();
      osc1.type = "triangle";
      osc1.frequency.value = hz;
      const osc2 = ctx.createOscillator();
      osc2.type = "sawtooth";
      osc2.frequency.value = hz * 2;
      const g2 = ctx.createGain();
      g2.gain.value = 0.20;
      osc1.connect(flt);
      osc2.connect(g2).connect(flt);
      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.95);
      osc2.stop(now + 0.95);
      osc1.onended = () => { osc1.disconnect(); osc2.disconnect(); g2.disconnect(); flt.disconnect(); envelope.disconnect(); };
    } catch {
      // Audio is optional on browsers with Web Audio disabled.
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
    void createGLTFLoader().loadAsync(assetPath).then(async ({ scene: model }) => {
      if (disposed) {
        disposeFlightVisual(model);
        return;
      }
      // A clear canopy should not trigger a second render of the entire city.
      simplifyVehicleGlass(model);
      let visual = model;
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
        batchStaticMeshes(model);
        const skidY = new THREE.Box3().setFromObject(model).min.y;
        if (Number.isFinite(skidY)) helicopterSkidOffset = -skidY;
      } else if (kind === "evtol") {
        const assembly = new THREE.Group();
        assembly.add(model);
        visual = assembly;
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
        assembly.add(roofPod, roofAccent);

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
          assembly.add(pivot);
          hdEvtolRotors.push(rotorHub);
          hdEvtolArms.push({ pivot, foldedY: cfg.foldedY, deployedY: cfg.deployedY, blurDisc });
        }
        fitSedanSteering(model, rightHandDrive);
        const bindings = buildRideContacts(assembly, model, "driver", rightHandDrive);
        const wheelRig = createVehicleWheelRig(assembly, model);
        batchVehicleBody(model);
        assembly.name = "flight-hd-evtol";
        if (warmFlightObject) await new Promise<void>((ready) => warmFlightObject(assembly, ready));
        if (disposed) {
          wheelRig.dispose();
          disposeFlightVisual(assembly);
          return;
        }
        evtolDriverContacts = bindings.contacts;
        if (bindings.seat) evtolSeatSocket.position.copy(bindings.seat).add(new THREE.Vector3(0, 0.10, 0));
        evtolWheelRig = wheelRig;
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
      visual.name = `flight-hd-${kind}`;
      group.add(visual);
      loadedFlightVisuals.set(kind, visual);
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

  // Organic tapered 3D curling ocean wave surface (smooth bell-tapered ends, ZERO flat prism caps!)
  const surfCurlWave = new THREE.Group();
  surfCurlWave.visible = false;
  const wSegU = 34;
  const wSegV = 14;
  const wPos = new Float32Array((wSegU + 1) * (wSegV + 1) * 3);
  const wCol = new Float32Array((wSegU + 1) * (wSegV + 1) * 3);
  const wIdx: number[] = [];
  const deepC = new THREE.Color(0x0369a1);
  const faceC = new THREE.Color(0x0ea5e9);
  const lipC = new THREE.Color(0xe0f2fe);
  const tmpC = new THREE.Color();
  for (let iu = 0; iu <= wSegU; iu++) {
    const u = iu / wSegU; // 0..1 along wave length (z = -8..+8)
    const z = (u - 0.5) * 16.0;
    const envelope = Math.pow(Math.sin(u * Math.PI), 0.72); // smooth taper to 0 at both ends
    const ripple = Math.sin(u * Math.PI * 5) * 0.08 * envelope;
    for (let iv = 0; iv <= wSegV; iv++) {
      const v = iv / wSegV; // 0 = trough base, 0.75 = curling peak, 1.0 = back slope into sea
      let px = 0;
      let py = 0;
      if (v <= 0.68) {
        const s = v / 0.68; // concave barrel face rising and curling toward +x
        px = 3.2 * (1 - s) + Math.sin(s * Math.PI) * 0.45 * envelope + (s > 0.75 ? (s - 0.75) * 2.4 * envelope : 0);
        py = Math.pow(s, 1.15) * (2.35 + ripple) * envelope;
      } else {
        const s = (v - 0.68) / 0.32; // smooth back slope rolling down into ocean
        px = 0.6 * envelope - s * 3.8;
        py = Math.cos(s * Math.PI * 0.5) * (2.35 + ripple) * envelope;
      }
      const k = iu * (wSegV + 1) + iv;
      wPos[k * 3] = px;
      wPos[k * 3 + 1] = py;
      wPos[k * 3 + 2] = z;
      if (v < 0.52) {
        tmpC.copy(deepC).lerp(faceC, v / 0.52);
      } else if (v < 0.78) {
        tmpC.copy(faceC).lerp(lipC, (v - 0.52) / 0.26);
      } else {
        tmpC.copy(lipC).lerp(deepC, (v - 0.78) / 0.22);
      }
      wCol[k * 3] = tmpC.r;
      wCol[k * 3 + 1] = tmpC.g;
      wCol[k * 3 + 2] = tmpC.b;
    }
  }
  for (let iu = 0; iu < wSegU; iu++) {
    for (let iv = 0; iv < wSegV; iv++) {
      const a = iu * (wSegV + 1) + iv;
      const b = a + 1;
      const c = (iu + 1) * (wSegV + 1) + iv;
      const d = c + 1;
      wIdx.push(a, c, b, b, c, d);
    }
  }
  const waveWallGeo = new THREE.BufferGeometry();
  waveWallGeo.setAttribute("position", new THREE.BufferAttribute(wPos, 3));
  waveWallGeo.setAttribute("color", new THREE.BufferAttribute(wCol, 3));
  waveWallGeo.setIndex(wIdx);
  waveWallGeo.computeVertexNormals();
  const waveWallMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.14,
    metalness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: 0.84,
    side: THREE.DoubleSide,
  });
  const surfWaveWall = new THREE.Mesh(waveWallGeo, waveWallMat);
  // Tapered rolling whitewater foam crest following the wave's natural envelope
  const surfFoamCrest = new THREE.Group();
  const foamBlobMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xe0f2fe,
    emissiveIntensity: 0.22,
    roughness: 0.72,
    transparent: true,
    opacity: 0.88,
  });
  const foamBlobGeo = new THREE.SphereGeometry(0.32, 10, 8);
  for (let i = 0; i < 11; i++) {
    const u = 0.12 + (i / 10) * 0.76;
    const env = Math.pow(Math.sin(u * Math.PI), 0.78);
    const blob = new THREE.Mesh(foamBlobGeo, foamBlobMat);
    blob.position.set(0.75 * env, 2.28 * env, (u - 0.5) * 15.2);
    blob.scale.set(0.85 * env, 0.65 * env, 2.4 * env);
    surfFoamCrest.add(blob);
  }
  surfCurlWave.add(surfWaveWall, surfFoamCrest);
  // Position curling wave cleanly behind/beside the surfer so the board carves across the translucent face
  surfCurlWave.position.set(-3.1, -0.04, -0.6);
  surfCurlWave.rotation.y = 0.22;
  surfWaveGroup.add(surfCurlWave);

  // ---------------------------------------------------------------------------
  // 6. 🏀 Basketball / ⚽ Football / 🏓 Ping-Pong / 🏸 Badminton 3D Courts
  // ---------------------------------------------------------------------------
  const courtGroup = new THREE.Group();
  courtGroup.visible = false;
  root.add(courtGroup);

  const bballGroup = new THREE.Group();
  bballGroup.visible = false;
  courtGroup.add(bballGroup);
  // Portable pro half-court (elevated +0.16m plinth prevents OSM park footpaths from z-overlapping!)
  const bPortableCourt = new THREE.Group();
  bPortableCourt.position.y = 0.16;
  const bCourt = new THREE.Mesh(new THREE.BoxGeometry(16, 0.22, 16), new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.68, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  bCourt.position.set(0, -0.04, 0);
  const bPaint = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.07, 5.8), new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.65, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  bPaint.position.set(0, 0.05, -4.6);
  const bLineMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const bThreeArc = new THREE.Mesh(new THREE.RingGeometry(5.95, 6.08, 36, 1, Math.PI, Math.PI), bLineMat);
  bThreeArc.rotation.x = -Math.PI / 2;
  bThreeArc.position.set(0, 0.11, -6.1);
  // Pro FIBA/NBA court lines: baseline, sidelines, key perimeter box, free-throw line + semi-circle & restricted arc
  const addBballLine = (w: number, d: number, x: number, z: number) => {
    const ln = new THREE.Mesh(new THREE.BoxGeometry(w, 0.012, d), bLineMat);
    ln.position.set(x, 0.11, z);
    bPortableCourt.add(ln);
  };
  addBballLine(15.6, 0.07, 0, -7.55); // baseline
  addBballLine(15.6, 0.07, 0, 7.55); // half-court line
  addBballLine(0.07, 15.1, -7.8, 0); // left sideline
  addBballLine(0.07, 15.1, 7.8, 0); // right sideline
  addBballLine(5.06, 0.07, 0, -1.7); // free-throw line
  addBballLine(0.07, 5.85, -2.5, -4.6); // left key lane line
  addBballLine(0.07, 5.85, 2.5, -4.6); // right key lane line
  const bFreeThrowArc = new THREE.Mesh(new THREE.RingGeometry(1.74, 1.82, 28, 1, Math.PI, Math.PI), bLineMat);
  bFreeThrowArc.rotation.x = -Math.PI / 2;
  bFreeThrowArc.position.set(0, 0.112, -1.7);
  const bRestrictedArc = new THREE.Mesh(new THREE.RingGeometry(1.18, 1.25, 24, 1, Math.PI, Math.PI), bLineMat);
  bRestrictedArc.rotation.x = -Math.PI / 2;
  bRestrictedArc.position.set(0, 0.112, -6.1);
  bPortableCourt.add(bFreeThrowArc, bRestrictedArc);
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
  // Portable FIFA penalty pitch & netted goal (elevated +0.16m plinth prevents OSM footpath bleed-through!)
  const fPortablePitch = new THREE.Group();
  fPortablePitch.position.y = 0.16;
  const fTurf = new THREE.Mesh(new THREE.BoxGeometry(20, 0.22, 22), new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  fTurf.position.set(0, -0.04, 0);
  // Crisp FIFA rectangular pitch markings: goal line, touchlines, 18-yard box, 6-yard goal box, penalty spot & arc
  const addFballLine = (w: number, d: number, x: number, z: number) => {
    const ln = new THREE.Mesh(new THREE.BoxGeometry(w, 0.016, d), bLineMat);
    ln.position.set(x, 0.105, z);
    fPortablePitch.add(ln);
  };
  addFballLine(19.6, 0.09, 0, -8.5); // goal line
  addFballLine(0.09, 19.2, -9.8, 1.1); // left touchline
  addFballLine(0.09, 19.2, 9.8, 1.1); // right touchline
  addFballLine(14.4, 0.09, 0, -0.9); // 18-yard box front
  addFballLine(0.09, 7.6, -7.2, -4.7); // 18-yard box left
  addFballLine(0.09, 7.6, 7.2, -4.7); // 18-yard box right
  addFballLine(8.6, 0.09, 0, -5.3); // 6-yard goal box front
  addFballLine(0.09, 3.2, -4.3, -6.9); // 6-yard goal box left
  addFballLine(0.09, 3.2, 4.3, -6.9); // 6-yard goal box right
  const fPenaltySpot = new THREE.Mesh(new THREE.CircleGeometry(0.20, 16), bLineMat);
  fPenaltySpot.rotation.x = -Math.PI / 2;
  fPenaltySpot.position.set(0, 0.108, -3.2);
  const fPenaltyArc = new THREE.Mesh(new THREE.RingGeometry(2.55, 2.66, 24, 1, Math.PI, Math.PI), bLineMat);
  fPenaltyArc.rotation.x = -Math.PI / 2;
  fPenaltyArc.position.set(0, 0.108, -0.9);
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
  fPortablePitch.add(fTurf, fPenaltySpot, fPenaltyArc, gLeft, gRight, gCross, gBackNet, gTopNet, gSideNetL, gSideNetR);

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
  let campEatTimer = 0;
  let campEatPose: "camp_eat" | "camp_eat_steak" | "camp_eat_oyster" | "camp_eat_wing" | "camp_eat_corn" | "camp_drink_beer" = "camp_eat";
  const CAMP_EAT_DUR = 2.8;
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

  // Pro BWF emerald PVC tournament badminton court mat, regulation 1.55m net & full service markings (+0.16m plinth)
  const badmGroup = new THREE.Group();
  badmGroup.visible = false;
  badmGroup.position.y = 0.16;
  courtGroup.add(badmGroup);
  const badmMat = new THREE.Mesh(
    new THREE.BoxGeometry(6.9, 0.20, 14.2),
    new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.62, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
  );
  badmMat.position.set(0, -0.064, 0);
  badmGroup.add(badmMat);
  for (const sx of [-3.05, 3.05]) {
    const bLine = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.01, 13.4), bLineMat);
    bLine.position.set(sx, 0.04, 0);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 1.58, 10), engineMetal);
    post.position.set(sx, 0.79, 0);
    badmGroup.add(bLine, post);
  }
  for (const sx of [-2.59, 2.59]) {
    const sLine = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.01, 13.4), bLineMat);
    sLine.position.set(sx, 0.04, 0);
    badmGroup.add(sLine);
  }
  for (const sz of [-6.7, -5.94, -1.98, 1.98, 5.94, 6.7]) {
    const eLine = new THREE.Mesh(new THREE.BoxGeometry(6.14, 0.01, 0.045), bLineMat);
    eLine.position.set(0, 0.04, sz);
    badmGroup.add(eLine);
  }
  for (const cz of [-4.34, 4.34]) {
    const cLine = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.01, 4.72), bLineMat);
    cLine.position.set(0, 0.04, cz);
    badmGroup.add(cLine);
  }
  const badmNet = new THREE.Mesh(
    new THREE.PlaneGeometry(6.1, 0.76, 28, 6),
    new THREE.MeshBasicMaterial({ color: 0xf8fafc, wireframe: true, transparent: true, opacity: 0.72, side: THREE.DoubleSide }),
  );
  badmNet.position.set(0, 1.17, 0);
  const badmTape = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.04, 0.016), bLineMat);
  badmTape.position.set(0, 1.55, 0);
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
  const camp = createCampsite(physics);
  const campGroup = camp.group;
  campGroup.visible = false;
  courtGroup.add(campGroup);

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
  const fishingStool = new THREE.Group();
  fishingStool.position.set(0.98, 0.08, 1.45);
  const stoolSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.18, 0.045, 24), pierWoodMat);
  stoolSeat.position.y = 0.38;
  fishingStool.add(stoolSeat);
  for (const x of [-0.11, 0.11]) for (const z of [-0.11, 0.11]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.027, 0.36, 12), pierPostMat);
    leg.position.set(x, 0.18, z);
    fishingStool.add(leg);
  }
  fishGroup.add(fishingStool);
  const fishCooler = createFishingCoolerBox();
  fishCooler.position.set(0.98, 0.08, 2.10);
  fishCooler.rotation.y = -0.35;
  const fishRodStand = createRodStand();
  fishRodStand.position.set(0.32, 0.08, 0.06);
  const supportedRod = new THREE.Group();
  supportedRod.position.set(0, .58, .13);
  supportedRod.rotation.x = -1.33;
  supportedRod.visible = false;
  fishRodStand.add(supportedRod);
  const fishKeepnet = createKeepnet();
  fishKeepnet.group.position.set(0.71, 0.76, 0.86);
  fishKeepnet.group.scale.y = 0.66;
  const netRack = new THREE.Mesh(new THREE.CylinderGeometry(.018, .025, .67, 12), pierPostMat);
  netRack.position.set(.71, .415, 1.06);
  const netFoot = new THREE.Mesh(new THREE.BoxGeometry(.29, .038, .21), pierPostMat);
  netFoot.position.set(.71, .105, 1.06);
  fishGroup.add(netRack, netFoot);
  const fishNet = createLandingNet();
  const fishNetRestPos = new THREE.Vector3(-0.98, 0.08, 1.45);
  const fishNetRestRot = new THREE.Euler(0.24, 0.42, 0.16);
  fishNet.position.copy(fishNetRestPos);
  fishNet.rotation.copy(fishNetRestRot);
  const bobber = createBobberAndHook();
  bobber.position.set(0, 0.12, -3.2);
  // Subtle 3D water aim reticle + expanding ripple ring for free cast aiming & bobber dunk ("黑漂")
  const castAimRing = new THREE.Mesh(
    new THREE.RingGeometry(0.24, 0.34, 28),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72, side: THREE.DoubleSide }),
  );
  castAimRing.rotation.x = -Math.PI / 2;
  castAimRing.position.set(0, 0.06, -4.8);
  const bobberRipple = new THREE.Mesh(
    new THREE.RingGeometry(0.14, 0.22, 24),
    new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.0, side: THREE.DoubleSide }),
  );
  bobberRipple.rotation.x = -Math.PI / 2;
  bobberRipple.position.set(0, 0.05, -3.2);
  const wildFishingLine = createFishingLine();
  const wildRodTip = new THREE.Vector3();
  let fishingActor: THREE.Object3D | null | undefined;
  const fishingSplash = new THREE.Vector3();

  // 8-stage realistic wild fishing state machine (baiting -> aim/charge -> cast -> wait/stand -> nibble -> bite -> fight -> hand-held net -> hand-to-keepnet!)
  type WildFishPhase = "ready" | "baiting" | "charging" | "casting" | "waiting" | "nibble" | "bite" | "fighting" | "netting" | "keepnet";
  let wfPhase: WildFishPhase = "ready";
  let wfPhaseT = 0;
  let wfAimAngle = 0; // radians: -0.78..+0.78 (-45..+45 deg)
  let wfCastPower = 0.48; // 0..1 -> 2.6m..9.2m
  let wfCastDir = 1;
  let wfHasBait = false;
  let wfAutoCastAfterBait = false;
  let wfCastStart = new THREE.Vector3(0, 1.3, 1.2);
  let wfCastTarget = new THREE.Vector3(0, 0.05, -4.8);
  let wfWaitDuration = 2.6;
  let wfBiteWindow = 2.6;
  let wfReelPulse = 0;
  let wfFightProgress = 0; // 0..100
  let wfLineTension = 0; // 0..100
  let wfFishSurging = false;
  let wfSurgeTimer = 1.4;
  let wfKeepnetCount = 0;
  let wfRodOnStand = false;
  let wfHoldAction = false;
  let wfPrevHoldAction = false;
  let wfAimInput = 0;
  let wfSpecies = { name: "山溪鲈鱼", color: 0x38bdf8, yuan: 85, rare: false };
  let wfPendingReward: { toast: string; rewardYuan?: number; rewardMood?: number } | null = null;
  const wfFishStartPos = new THREE.Vector3();
  const wfNetStartPos = new THREE.Vector3();
  const wfHandLocal = new THREE.Vector3();
  const wfNetAimTarget = new THREE.Vector3();
  const wfNetDir = new THREE.Vector3();
  const wfUpAxis = new THREE.Vector3(0, 1, 0);
  const wfSetHookBaitVisible = (visible: boolean) => {
    const baitObj = bobber.getObjectByName("hook-bait");
    if (baitObj) baitObj.visible = visible;
  };
  const wfStartBaiting = (autoCast = false) => {
    wfPhase = "baiting";
    wfPhaseT = 0;
    wfAutoCastAfterBait = autoCast;
    wfRodOnStand = false;
    castAimRing.visible = false;
    lastEventText = "🪱 正在给鱼钩挂上鲜活虾饵...";
  };
  const wfWaterY = () => 0.045 - courtAnchor.y;
  const wfPickSpecies = (rare: boolean) => {
    const pool = rare
      ? [
          { name: "野生大金鲳", color: 0xf59e0b, yuan: 195, rare: true },
          { name: "深圳湾红古鱼王", color: 0xf43f5e, yuan: 230, rare: true },
          { name: "金鳞大锦鲤", color: 0xfb923c, yuan: 260, rare: true },
        ]
      : [
          { name: "鲜活山溪鲈鱼", color: 0x38bdf8, yuan: 85, rare: false },
          { name: "野生海鲫鱼", color: 0x94a3b8, yuan: 75, rare: false },
          { name: "青背黑鲷", color: 0x34d399, yuan: 110, rare: false },
        ];
    return pool[Math.floor(Math.random() * pool.length)]!;
  };
  const wfLaunchCast = (power01: number) => {
    const dist = 2.6 + THREE.MathUtils.clamp(power01, 0.05, 1) * 6.6;
    const tip = fishingActor?.getObjectByName("sports-fishing-rod-tip");
    if (tip) fishGroup.worldToLocal(tip.getWorldPosition(wfCastStart));
    else wfCastStart.set(0.12, 1.55, 1.1);
    wfCastTarget.set(Math.sin(wfAimAngle) * dist, wfWaterY(), -Math.cos(wfAimAngle) * dist);
    wfPhase = "casting";
    wfPhaseT = 0;
    wfRodOnStand = false;
    sportsActionDuration = 0.72;
    sportsActionTimer = sportsActionDuration;
    playSportActionSfx("whoosh");
    lastEventText = `🎣 甩竿入水（${dist.toFixed(1)}m · 偏角 ${Math.round((wfAimAngle * 180) / Math.PI)}°），静候浮漂鱼讯...`;
  };
  const wfResetToReady = () => {
    wfPhase = "ready";
    wfPhaseT = 0;
    wfFightProgress = 0;
    wfReelPulse = 0;
    wfLineTension = 0;
    wfFishSurging = false;
    wfRodOnStand = false;
    wildFish.visible = false;
    bobber.visible = false;
    castAimRing.visible = true;
    bobberRipple.visible = false;
    fishNet.position.copy(fishNetRestPos);
    fishNet.rotation.copy(fishNetRestRot);
  };
  let scubaYaw = 0;
  const scubaOffset = new THREE.Vector2();
  const scubaVelocity = new THREE.Vector3();
  const scubaSeabedY = -6;
  let scubaDepth = -2.1;
  let scubaGrounded = false;
  let scubaLandingRequested = false;
  let scubaRoll = 0;
  let scubaTrim = 0.72;
  let scubaStrafe = 0;
  const reefSwimCenter = new THREE.Vector2();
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
  fishGroup.add(fishCooler, fishRodStand, fishKeepnet.group, fishNet, bobber, castAimRing, bobberRipple, wildFishingLine.line, wildFish);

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
  // Warm night-visible range lighting so targets & roaming wildlife are clearly visible day AND night!
  const huntNightLight = new THREE.PointLight(0xffd28a, 3.2, 34, 1.3);
  huntNightLight.position.set(0, 6.5, -10.5);
  huntGroup.add(huntNightLight);

  const preyTargets: THREE.Group[] = [];
  const tripodWoodMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.86 });
  const ironBoltMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.78, roughness: 0.32 });
  const preyHighlightMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, wireframe: true });

  // High-res procedural CanvasTextures for woven coiled straw bale & realistic matte Olympic target paper
  let strawTex: THREE.CanvasTexture | null = null;
  let targetFaceTex: THREE.CanvasTexture | null = null;
  if (typeof document !== "undefined") {
    const sc = document.createElement("canvas");
    sc.width = 256; sc.height = 256;
    const sctx = sc.getContext("2d");
    if (sctx) {
      sctx.fillStyle = "#c29b59";
      sctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 650; i++) {
        const y = (i * 19) % 256;
        sctx.strokeStyle = i % 3 === 0 ? "#a47c3c" : i % 3 === 1 ? "#d6b475" : "#8b662c";
        sctx.lineWidth = 1.4;
        sctx.beginPath();
        sctx.moveTo(0, y);
        sctx.bezierCurveTo(85, y + ((i % 5) - 2) * 2, 170, y - ((i % 4) - 1) * 2, 256, y);
        sctx.stroke();
      }
      // Twine lashing bands
      sctx.strokeStyle = "#5c4020";
      sctx.lineWidth = 3;
      for (let x = 24; x < 256; x += 48) {
        sctx.beginPath(); sctx.moveTo(x, 0); sctx.lineTo(x, 256); sctx.stroke();
      }
      strawTex = new THREE.CanvasTexture(sc);
      strawTex.wrapS = strawTex.wrapT = THREE.RepeatWrapping;
    }

    const tc = document.createElement("canvas");
    tc.width = 512; tc.height = 512;
    const tctx = tc.getContext("2d");
    if (tctx) {
      // Matte off-white target paper square backing
      tctx.fillStyle = "#ece9df";
      tctx.fillRect(0, 0, 512, 512);
      // Subtle paper grain
      tctx.fillStyle = "rgba(120,105,80,0.06)";
      for (let i = 0; i < 900; i++) {
        tctx.fillRect((i * 73) % 512, (i * 131) % 512, 2, 2);
      }
      const cx = 256, cy = 256;
      const zones: Array<[number, string, string]> = [
        [232, "#f3f1ea", "#334155"],
        [186, "#1e293b", "#64748b"],
        [140, "#0284c7", "#0f172a"],
        [94, "#dc2626", "#0f172a"],
        [48, "#eab308", "#713f12"],
      ];
      for (const [r, fill, stroke] of zones) {
        tctx.beginPath();
        tctx.arc(cx, cy, r, 0, Math.PI * 2);
        tctx.fillStyle = fill;
        tctx.fill();
        tctx.lineWidth = 2.5;
        tctx.strokeStyle = stroke;
        tctx.stroke();
        // Inner 10-ring half-zone divider line (official WA archery target!)
        tctx.beginPath();
        tctx.arc(cx, cy, r - 23, 0, Math.PI * 2);
        tctx.lineWidth = 1.4;
        tctx.strokeStyle = r === 186 ? "rgba(255,255,255,0.45)" : "rgba(15,23,42,0.45)";
        tctx.stroke();
      }
      // Tiny center X-ring bullseye cross
      tctx.strokeStyle = "#713f12";
      tctx.lineWidth = 1.8;
      tctx.beginPath(); tctx.moveTo(cx - 7, cy); tctx.lineTo(cx + 7, cy); tctx.moveTo(cx, cy - 7); tctx.lineTo(cx, cy + 7); tctx.stroke();
      // 4 brass corner target pins
      for (const [px, py] of [[24, 24], [488, 24], [24, 488], [488, 488]] as const) {
        tctx.beginPath(); tctx.arc(px, py, 8, 0, Math.PI * 2);
        tctx.fillStyle = "#b45309"; tctx.fill();
        tctx.beginPath(); tctx.arc(px - 2, py - 2, 3, 0, Math.PI * 2);
        tctx.fillStyle = "#fef08a"; tctx.fill();
      }
      targetFaceTex = new THREE.CanvasTexture(tc);
    }
  }
  const strawMat = new THREE.MeshStandardMaterial({ color: 0xd4b274, map: strawTex, roughness: 0.94 });
  const targetPaperMat = new THREE.MeshStandardMaterial({ color: 0xf8f6f0, map: targetFaceTex, roughness: 0.78 });

  for (let i = 0; i < 3; i++) {
    const pg = new THREE.Group();
    pg.position.set(i === 0 ? -3.6 : i === 1 ? 0 : 3.6, 0, i === 1 ? -11.5 : -9.0);
    // Sturdy square-timber A-frame stand with horizontal cross-brace & iron pivot bolt
    for (const sx of [-0.46, 0.46]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.068, 1.82, 0.056), tripodWoodMat);
      leg.position.set(sx, 0.86, -0.04);
      leg.rotation.z = sx > 0 ? 0.16 : -0.16;
      leg.rotation.x = -0.10;
      pg.add(leg);
    }
    const crossBrace = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.068, 0.048), tripodWoodMat);
    crossBrace.position.set(0, 0.62, 0.02);
    const backLeg = new THREE.Mesh(new THREE.BoxGeometry(0.062, 1.85, 0.052), tripodWoodMat);
    backLeg.position.set(0, 0.84, -0.52);
    backLeg.rotation.x = 0.34;
    const pivotBolt = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.18, 10), ironBoltMat);
    pivotBolt.rotation.z = Math.PI / 2;
    pivotBolt.position.set(0, 1.72, -0.12);
    // Thick coiled straw boss bale + square matte archery target paper pinned on front
    const strawBoss = new THREE.Mesh(new THREE.CylinderGeometry(0.60, 0.60, 0.22, 32), strawMat);
    strawBoss.rotation.x = Math.PI / 2;
    strawBoss.position.set(0, 1.18, 0.02);
    const targetSheet = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.96, 0.014), targetPaperMat);
    targetSheet.position.set(0, 1.18, 0.135);
    pg.add(crossBrace, pivotBolt, targetSheet);
    const pRing = new THREE.Mesh(new THREE.RingGeometry(0.64, 0.72, 20), preyHighlightMat);
    pRing.name = "eagle-ring";
    pRing.position.set(0, 1.18, 0.14);
    pRing.visible = false;
    pg.add(backLeg, strawBoss, pRing);
    huntGroup.add(pg);
    preyTargets.push(pg);
  }
  const create3DArrow = () => {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.008, 0.80, 8),
      new THREE.MeshStandardMaterial({ color: 0xd6b57c, roughness: 0.52 }),
    );
    shaft.rotation.x = Math.PI / 2;
    const head = new THREE.Mesh(
      new THREE.ConeGeometry(0.022, 0.095, 4),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.88, roughness: 0.22 }),
    );
    head.rotation.x = Math.PI / 2;
    head.position.z = 0.445;
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.011, 0.010, 0.024, 8),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.3 }),
    );
    collar.rotation.x = Math.PI / 2;
    collar.position.z = 0.39;
    const redFletch = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.65, side: THREE.DoubleSide });
    const whiteFletch = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65, side: THREE.DoubleSide });
    for (let f = 0; f < 3; f++) {
      const vane = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.036, 0.115), f === 0 ? whiteFletch : redFletch);
      const a = (f * Math.PI * 2) / 3;
      vane.position.set(Math.sin(a) * 0.018, Math.cos(a) * 0.018, -0.32);
      vane.rotation.z = -a;
      g.add(vane);
    }
    g.add(shaft, head, collar);
    return g;
  };
  const arrowMesh = create3DArrow();
  arrowMesh.visible = false;
  huntGroup.add(arrowMesh);

  // Pool of 14 physical 3D arrows (flying + stuck in bullseye targets, boars, snakes, or mountain slope!)
  interface HuntArrow {
    mesh: THREE.Group;
    state: "idle" | "flying" | "stuck";
    pos: THREE.Vector3;
    vel: THREE.Vector3;
    power: number;
    life: number;
    stuckTarget: THREE.Object3D | null;
  }
  const huntArrows: HuntArrow[] = Array.from({ length: 14 }, () => {
    const mesh = create3DArrow();
    mesh.visible = false;
    huntGroup.add(mesh);
    return {
      mesh,
      state: "idle",
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      power: 0.7,
      life: 0,
      stuckTarget: null,
    };
  });
  let huntArrowCursor = 0;

  // Live 3D parabolic aiming arc + glowing impact reticle for archery aiming & charging
  const HUNT_ARC_PTS = 20;
  const huntAimPositions = new Float32Array(HUNT_ARC_PTS * 3);
  const huntAimGeo = new THREE.BufferGeometry();
  huntAimGeo.setAttribute("position", new THREE.BufferAttribute(huntAimPositions, 3));
  const huntAimMat = new THREE.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.78 });
  const huntAimLine = new THREE.Line(huntAimGeo, huntAimMat);
  huntAimLine.visible = false;
  huntAimLine.frustumCulled = false;
  huntGroup.add(huntAimLine);

  const huntAimReticle = new THREE.Mesh(
    new THREE.RingGeometry(0.16, 0.25, 24),
    new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.88 }),
  );
  huntAimReticle.visible = false;
  huntGroup.add(huntAimReticle);

  // Roaming, chaseable wild animals spread across a wide forest & meadow preserve:
  // 3x Gray Wolves (野狼), 3x Red Foxes (赤狐), 3x Red Deer (梅花鹿)
  type HuntAnimalState = "idle" | "wander" | "alert" | "flee" | "dead";
  type HuntAnimMode = "idle" | "walk" | "run" | "dead";
  interface HuntAnimal {
    kind: "wolf" | "fox" | "deer";
    name: string;
    group: THREE.Group;
    fallbackMesh: THREE.Group;
    eagleRing: THREE.Mesh;
    mixer: THREE.AnimationMixer | null;
    clips: {
      idle: THREE.AnimationAction | null;
      walk: THREE.AnimationAction | null;
      run: THREE.AnimationAction | null;
    };
    animMode: HuntAnimMode;
    homeX: number;
    homeZ: number;
    roamR: number;
    walkSpeed: number;
    runSpeed: number;
    detectR: number;
    spookR: number;
    hitRadius: number;
    hitCenterY: number;
    maxHp: number;
    hp: number;
    rewardYuan: number;
    aiState: HuntAnimalState;
    stateTimer: number;
    waypointX: number;
    waypointZ: number;
    velX: number;
    velZ: number;
    heading: number;
    stamina: number;
    weaveSeed: number;
    deadTimer: number;
    fleeDirX: number;
    fleeDirZ: number;
    hitFlashTimer: number;
  }
  const huntAnimals: HuntAnimal[] = [];
  const makeWolfFallback = () => {
    const g = new THREE.Group();
    const fur = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.88 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.62, 6, 10), fur);
    body.rotation.x = Math.PI / 2;
    body.position.set(0, 0.56, 0);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.36, 8), fur);
    head.rotation.x = Math.PI / 2;
    head.position.set(0, 0.64, 0.52);
    g.add(body, head);
    return g;
  };
  const makeFoxFallback = () => {
    const g = new THREE.Group();
    const fur = new THREE.MeshStandardMaterial({ color: 0xc2591a, roughness: 0.84 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.44, 6, 10), fur);
    body.rotation.x = Math.PI / 2;
    body.position.set(0, 0.36, 0);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.10, 0.38, 8), fur);
    tail.rotation.x = -Math.PI / 2.2;
    tail.position.set(0, 0.34, -0.44);
    g.add(body, tail);
    return g;
  };
  const makeDeerFallback = () => {
    const g = new THREE.Group();
    const fur = new THREE.MeshStandardMaterial({ color: 0x9a643b, roughness: 0.85 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.72, 6, 12), fur);
    body.rotation.x = Math.PI / 2;
    body.position.set(0, 0.92, 0);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.55, 8), fur);
    neck.position.set(0, 1.24, 0.42);
    neck.rotation.x = 0.35;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), fur);
    head.scale.set(0.8, 0.85, 1.35);
    head.position.set(0, 1.48, 0.56);
    g.add(body, neck, head);
    return g;
  };

  // Wide ecological territory (22m–68m from archery line), zero clumping, clear of targets!
  const animalConfigs: Array<{
    kind: "wolf" | "fox" | "deer";
    name: string;
    hx: number;
    hz: number;
    roamR: number;
    walkSpd: number;
    runSpd: number;
    detectR: number;
    spookR: number;
    hitR: number;
    hitY: number;
    hp: number;
    yuan: number;
  }> = [
    // Red Foxes — nimble woodland edge runners (22–34m out)
    { kind: "fox", name: "山野赤狐", hx: -18.5, hz: -24.0, roamR: 26, walkSpd: 1.9, runSpd: 8.2, detectR: 16.5, spookR: 10.5, hitR: 0.72, hitY: 0.42, hp: 1, yuan: 100 },
    { kind: "fox", name: "丛林红狐", hx: 19.5, hz: -27.5, roamR: 26, walkSpd: 2.0, runSpd: 8.4, detectR: 16.5, spookR: 10.5, hitR: 0.72, hitY: 0.42, hp: 1, yuan: 105 },
    { kind: "fox", name: "灵动银狐", hx: 29.0, hz: -18.0, roamR: 24, walkSpd: 2.1, runSpd: 8.6, detectR: 17.0, spookR: 11.0, hitR: 0.72, hitY: 0.42, hp: 1, yuan: 110 },
    // Red Deer — shy, graceful long-distance runners across open meadow (32–54m out)
    { kind: "deer", name: "山林梅花鹿", hx: -26.0, hz: -36.0, roamR: 32, walkSpd: 1.55, runSpd: 9.2, detectR: 21.0, spookR: 13.5, hitR: 0.96, hitY: 0.98, hp: 2, yuan: 130 },
    { kind: "deer", name: "林间雄鹿", hx: 23.0, hz: -42.0, roamR: 34, walkSpd: 1.50, runSpd: 9.5, detectR: 22.0, spookR: 14.0, hitR: 1.02, hitY: 1.08, hp: 2, yuan: 150 },
    { kind: "deer", name: "苍岭麋鹿", hx: -7.0, hz: -52.0, roamR: 32, walkSpd: 1.60, runSpd: 9.0, detectR: 21.0, spookR: 13.5, hitR: 0.96, hitY: 0.98, hp: 2, yuan: 135 },
    // Gray Wolves — alert predators prowling deeper flanks (42–62m out)
    { kind: "wolf", name: "山林野狼", hx: -34.0, hz: -48.0, roamR: 36, walkSpd: 2.15, runSpd: 8.9, detectR: 20.0, spookR: 12.5, hitR: 0.88, hitY: 0.64, hp: 2, yuan: 145 },
    { kind: "wolf", name: "雪岭灰狼", hx: 31.0, hz: -50.0, roamR: 36, walkSpd: 2.20, runSpd: 9.1, detectR: 20.5, spookR: 12.5, hitR: 0.90, hitY: 0.66, hp: 2, yuan: 155 },
    { kind: "wolf", name: "丛林孤狼", hx: 6.0, hz: -62.0, roamR: 34, walkSpd: 2.25, runSpd: 9.0, detectR: 20.0, spookR: 12.0, hitR: 0.88, hitY: 0.64, hp: 2, yuan: 140 },
  ];

  const setHuntAnimalAnim = (a: HuntAnimal, next: HuntAnimMode, speedRatio = 1) => {
    if (!a.mixer) return;
    if (next === "dead") {
      if (a.animMode !== "dead") {
        a.clips.idle?.fadeOut(0.2);
        a.clips.walk?.fadeOut(0.2);
        a.clips.run?.fadeOut(0.2);
        a.animMode = "dead";
      }
      return;
    }
    const targetAction =
      next === "run" ? (a.clips.run ?? a.clips.walk ?? a.clips.idle)
      : next === "walk" ? (a.clips.walk ?? a.clips.run ?? a.clips.idle)
      : (a.clips.idle ?? a.clips.walk);
    if (!targetAction) return;
    if (a.animMode !== next) {
      const prevAction =
        a.animMode === "run" ? (a.clips.run ?? a.clips.walk ?? a.clips.idle)
        : a.animMode === "walk" ? (a.clips.walk ?? a.clips.run ?? a.clips.idle)
        : a.animMode === "idle" ? (a.clips.idle ?? a.clips.walk)
        : null;
      if (prevAction && prevAction !== targetAction) prevAction.fadeOut(0.22);
      targetAction.reset().fadeIn(0.22).play();
      a.animMode = next;
    }
    targetAction.timeScale = next === "idle" ? 0.85 : THREE.MathUtils.clamp(speedRatio, 0.65, 1.85);
  };

  for (let i = 0; i < animalConfigs.length; i++) {
    const cfg = animalConfigs[i]!;
    const ag = new THREE.Group();
    ag.position.set(cfg.hx, 0, cfg.hz);
    const fallback = cfg.kind === "wolf" ? makeWolfFallback() : cfg.kind === "fox" ? makeFoxFallback() : makeDeerFallback();
    ag.add(fallback);
    const eRing = new THREE.Mesh(
      new THREE.RingGeometry(cfg.hitR * 0.78, cfg.hitR * 0.98, 24),
      new THREE.MeshBasicMaterial({ color: cfg.kind === "wolf" ? 0xf97316 : cfg.kind === "fox" ? 0x22c55e : 0xfacc15, side: THREE.DoubleSide }),
    );
    eRing.rotation.x = -Math.PI / 2;
    eRing.position.y = 0.08;
    eRing.visible = false;
    ag.add(eRing);
    huntGroup.add(ag);
    huntAnimals.push({
      kind: cfg.kind,
      name: cfg.name,
      group: ag,
      fallbackMesh: fallback,
      eagleRing: eRing,
      mixer: null,
      clips: { idle: null, walk: null, run: null },
      animMode: "idle",
      homeX: cfg.hx,
      homeZ: cfg.hz,
      roamR: cfg.roamR,
      walkSpeed: cfg.walkSpd,
      runSpeed: cfg.runSpd,
      detectR: cfg.detectR,
      spookR: cfg.spookR,
      hitRadius: cfg.hitR,
      hitCenterY: cfg.hitY,
      maxHp: cfg.hp,
      hp: cfg.hp,
      rewardYuan: cfg.yuan,
      aiState: i % 2 === 0 ? "wander" : "idle",
      stateTimer: 1.5 + (i % 4) * 1.1,
      waypointX: cfg.hx + Math.cos(i * 1.7) * 8,
      waypointZ: cfg.hz + Math.sin(i * 1.7) * 8,
      velX: 0,
      velZ: 0,
      heading: i * 0.9,
      stamina: 1,
      weaveSeed: i * 2.13 + 0.7,
      deadTimer: 0,
      fleeDirX: 0,
      fleeDirZ: -1,
      hitFlashTimer: 0,
    });
  }

  // Hunting aiming & charging state
  let huntCharging = false;
  let huntWasHolding = false;
  let huntHoldDraw = false;
  let huntAimingActive = false;
  let huntAimPitchDir = 0;
  let huntCharge = 0; // 0..1
  let huntAimPitch = 0.06; // radians
  let huntHasCameraRay = false;
  const huntCamRayOrigin = new THREE.Vector3();
  const huntCamRayDir = new THREE.Vector3(0, 0, -1);
  const huntAimPoint = new THREE.Vector3();
  let huntWolvesHit = 0;
  let huntFoxesHit = 0;
  let huntDeerHit = 0;
  let huntTargetsHit = 0;
  let huntLockedName = "";
  let huntLockedDist = 0;
  let huntNearestPreyName = "";
  let huntNearestPreyDist = 0;
  let huntNearestPreyBearing = "";
  let huntChasingCount = 0;
  let huntPendingReward: { toast: string; rewardYuan: number; rewardMood: number } | null = null;
  const _huntStart = new THREE.Vector3();
  const _huntNext = new THREE.Vector3();
  const _huntRayLocalOrigin = new THREE.Vector3();
  const _huntRayLocalDir = new THREE.Vector3();

  const huntSlopeY = (localX: number, localZ: number) =>
    groundHeightAt(courtAnchor.x + localX, courtAnchor.z + localZ) - courtAnchor.y;

  /**
   * Resolve exact 3D target point under the screen crosshair ray (with smooth magnetic
   * aim-assist on moving wildlife + Olympic targets so shooting while chasing feels crisp).
   */
  const resolveHuntAimTarget = (
    startLocal: THREE.Vector3,
    fallbackYaw: number,
  ): { point: THREE.Vector3; lockedName: string; lockedDist: number } => {
    if (huntHasCameraRay) {
      _huntRayLocalOrigin.copy(huntCamRayOrigin).sub(courtAnchor);
      _huntRayLocalDir.copy(huntCamRayDir).normalize();

      // 1. Check alive wildlife along camera crosshair ray (generous assist cone for moving prey)
      let bestT = Infinity;
      let bestAnimal: HuntAnimal | null = null;
      const assistBoost = eagleEyeTimer > 0 ? 1.85 : 1.38;
      for (const a of huntAnimals) {
        if (a.deadTimer > 0) continue;
        const ax = a.group.position.x;
        const ay = a.group.position.y + a.hitCenterY;
        const az = a.group.position.z;
        const rx = ax - _huntRayLocalOrigin.x;
        const ry = ay - _huntRayLocalOrigin.y;
        const rz = az - _huntRayLocalOrigin.z;
        const t = rx * _huntRayLocalDir.x + ry * _huntRayLocalDir.y + rz * _huntRayLocalDir.z;
        if (t < 1.5 || t > 115) continue;
        const px = _huntRayLocalOrigin.x + _huntRayLocalDir.x * t;
        const py = _huntRayLocalOrigin.y + _huntRayLocalDir.y * t;
        const pz = _huntRayLocalOrigin.z + _huntRayLocalDir.z * t;
        const perp = Math.hypot(px - ax, py - ay, pz - az);
        // Scale assist slightly with distance so 40m running shots remain fair and fun
        const coneR = a.hitRadius * assistBoost + t * 0.014;
        if (perp <= coneR && t < bestT) {
          bestT = t;
          bestAnimal = a;
        }
      }
      if (bestAnimal) {
        // Subtle predictive lead for running animals so aiming right on them lands cleanly!
        const distToBow = Math.hypot(
          bestAnimal.group.position.x - startLocal.x,
          bestAnimal.group.position.z - startLocal.z,
        );
        const leadSec = Math.min(0.28, distToBow / 48) * 0.55;
        huntAimPoint.set(
          bestAnimal.group.position.x + bestAnimal.velX * leadSec,
          bestAnimal.group.position.y + bestAnimal.hitCenterY,
          bestAnimal.group.position.z + bestAnimal.velZ * leadSec,
        );
        return { point: huntAimPoint, lockedName: bestAnimal.name, lockedDist: Math.round(distToBow) };
      }

      // 2. Check Olympic bullseye targets along camera crosshair ray
      let bestTarget: THREE.Group | null = null;
      let bestTargetT = Infinity;
      for (const pg of preyTargets) {
        const tx = pg.position.x;
        const ty = pg.position.y + 1.18;
        const tz = pg.position.z;
        const rx = tx - _huntRayLocalOrigin.x;
        const ry = ty - _huntRayLocalOrigin.y;
        const rz = tz - _huntRayLocalOrigin.z;
        const t = rx * _huntRayLocalDir.x + ry * _huntRayLocalDir.y + rz * _huntRayLocalDir.z;
        if (t < 1.5 || t > 85) continue;
        const px = _huntRayLocalOrigin.x + _huntRayLocalDir.x * t;
        const py = _huntRayLocalOrigin.y + _huntRayLocalDir.y * t;
        const pz = _huntRayLocalOrigin.z + _huntRayLocalDir.z * t;
        if (Math.hypot(px - tx, py - ty, pz - tz) <= 0.85 && t < bestTargetT) {
          bestTargetT = t;
          bestTarget = pg;
        }
      }
      if (bestTarget) {
        const distToBow = Math.hypot(bestTarget.position.x - startLocal.x, bestTarget.position.z - startLocal.z);
        huntAimPoint.set(bestTarget.position.x, bestTarget.position.y + 1.18, bestTarget.position.z + 0.08);
        return { point: huntAimPoint, lockedName: "奥运五环草靶", lockedDist: Math.round(distToBow) };
      }

      // 3. Otherwise converge at terrain intersection or 55m down the crosshair ray
      let hitT = 55;
      for (let t = 4; t <= 75; t += 2.5) {
        const px = _huntRayLocalOrigin.x + _huntRayLocalDir.x * t;
        const py = _huntRayLocalOrigin.y + _huntRayLocalDir.y * t;
        const pz = _huntRayLocalOrigin.z + _huntRayLocalDir.z * t;
        if (py <= huntSlopeY(px, pz) + 0.08) {
          hitT = t;
          break;
        }
      }
      huntAimPoint.copy(_huntRayLocalOrigin).addScaledVector(_huntRayLocalDir, hitT);
      return { point: huntAimPoint, lockedName: "", lockedDist: 0 };
    }

    // Fallback when no camera ray (e.g. headless tests)
    const cosP = Math.cos(huntAimPitch);
    const sinP = Math.sin(huntAimPitch);
    huntAimPoint.set(
      startLocal.x + Math.sin(fallbackYaw) * cosP * 32,
      startLocal.y + sinP * 32,
      startLocal.z + Math.cos(fallbackYaw) * cosP * 32,
    );
    return { point: huntAimPoint, lockedName: "", lockedDist: 0 };
  };

  const huntFireArrow = (power: number, actorObj: THREE.Object3D | null | undefined, fallbackPos: { x: number; z: number }) => {
    const p = THREE.MathUtils.clamp(power, 0.30, 1.0);
    const yaw = actorObj ? actorObj.rotation.y : lastPlayerYaw;
    const lHand = actorObj ? mixamoBone(actorObj, "LeftHand") : undefined;
    if (lHand) {
      lHand.getWorldPosition(_huntStart);
      huntGroup.worldToLocal(_huntStart);
    } else {
      const lx = fallbackPos.x - courtAnchor.x;
      const lz = fallbackPos.z - courtAnchor.z;
      _huntStart.set(lx, huntSlopeY(lx, lz) + 1.42, lz);
    }
    // Crisp, fast bow velocity (30–62 m/s) so chasing shots across 35–55m feel responsive!
    const speed = 30 + p * 32;
    const resolved = resolveHuntAimTarget(_huntStart, yaw);
    const dx = resolved.point.x - _huntStart.x;
    const dy = resolved.point.y - _huntStart.y;
    const dz = resolved.point.z - _huntStart.z;
    const dist = Math.max(1.0, Math.hypot(dx, dy, dz));
    const flightTime = Math.min(1.8, dist / speed);
    // Automatic ballistic gravity compensation so crosshair dot = exact impact!
    const compensatedDy = dy + 0.5 * 9.8 * flightTime * flightTime;
    const invLen = 1 / Math.max(0.001, Math.hypot(dx, compensatedDy, dz));
    const dirX = dx * invLen;
    const dirY = compensatedDy * invLen;
    const dirZ = dz * invLen;

    const slot = huntArrows[huntArrowCursor % huntArrows.length]!;
    huntArrowCursor++;
    if (slot.mesh.parent !== huntGroup) huntGroup.add(slot.mesh);
    slot.state = "flying";
    slot.power = p;
    slot.life = 0;
    slot.stuckTarget = null;
    slot.pos.copy(_huntStart).addScaledVector(_huntNext.set(dirX, dirY, dirZ), 0.35);
    slot.vel.set(dirX * speed, dirY * speed, dirZ * speed);
    slot.mesh.visible = true;
    slot.mesh.position.copy(slot.pos);
    slot.mesh.lookAt(
      courtAnchor.x + slot.pos.x + dirX,
      courtAnchor.y + slot.pos.y + dirY,
      courtAnchor.z + slot.pos.z + dirZ,
    );
    sportsActionDuration = 0.46;
    sportsActionTimer = sportsActionDuration * 0.56;
    playSportActionSfx("bow_twang");
  };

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

  // ---- Full 4-Piece Live Band Stage Rig (Drum Kit, Electric Bass + Amp, 88-Key Synth, Vocal Mic & Monitors) ----
  const stageY = 0.45;
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.88, roughness: 0.18 });
  const brassMat = new THREE.MeshPhysicalMaterial({ color: 0xf59e0b, metalness: 0.85, roughness: 0.22, clearcoat: 0.5 });
  const drumShellMat = new THREE.MeshPhysicalMaterial({ color: 0xb91c1c, roughness: 0.22, metalness: 0.18, clearcoat: 0.9 });
  const drumHeadMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.72 });
  const ampBlackMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.78 });
  const ampGrillMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.92, metalness: 0.15 });

  // 1) 🥁 Full 3D Drum Kit (rear-center stage)
  const drumKitGroup = new THREE.Group();
  drumKitGroup.position.set(0, stageY, -4.75);
  const kickDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.46, 24), drumShellMat);
  kickDrum.rotation.x = Math.PI / 2;
  kickDrum.position.set(0, 0.38, 0);
  const kickFrontHead = new THREE.Mesh(new THREE.CircleGeometry(0.34, 24), drumHeadMat);
  kickFrontHead.position.set(0, 0.38, 0.235);
  const kickRim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.018, 8, 24), chromeMat);
  kickRim.position.set(0, 0.38, 0.23);
  for (const [tx, ty, tr] of [[-0.20, 0.86, 0.15], [0.20, 0.84, 0.165]] as const) {
    const tom = new THREE.Mesh(new THREE.CylinderGeometry(tr, tr, 0.20, 18), drumShellMat);
    tom.position.set(tx, ty, -0.02);
    tom.rotation.x = 0.24;
    const tHead = new THREE.Mesh(new THREE.CircleGeometry(tr * 0.94, 18), drumHeadMat);
    tHead.rotation.x = -Math.PI / 2 + 0.24;
    tHead.position.set(tx, ty + 0.10, 0.0);
    drumKitGroup.add(tom, tHead);
  }
  const snare = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.14, 18), chromeMat);
  snare.position.set(-0.46, 0.68, -0.22);
  const snareHead = new THREE.Mesh(new THREE.CircleGeometry(0.17, 18), drumHeadMat);
  snareHead.rotation.x = -Math.PI / 2;
  snareHead.position.set(-0.46, 0.755, -0.22);
  const snareStand = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.62, 8), chromeMat);
  snareStand.position.set(-0.46, 0.31, -0.22);
  const floorTom = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.42, 20), drumShellMat);
  floorTom.position.set(0.54, 0.44, -0.18);
  const floorTomHead = new THREE.Mesh(new THREE.CircleGeometry(0.23, 20), drumHeadMat);
  floorTomHead.rotation.x = -Math.PI / 2;
  floorTomHead.position.set(0.54, 0.655, -0.18);
  const hiHatStrike = new THREE.Vector3(0.33, 0.96, -0.14);
  for (const [cx, cy, cz, cr, tilt] of [
    [0.46, 0.96, -0.14, 0.19, 0.04],
    [-0.52, 1.32, 0.16, 0.24, 0.22],
    [0.64, 1.24, 0.12, 0.27, -0.18],
  ] as const) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.015, cy, 8), chromeMat);
    pole.position.set(cx, cy * 0.5, cz);
    const cym = new THREE.Mesh(new THREE.ConeGeometry(cr, 0.032, 22), brassMat);
    cym.position.set(cx, cy, cz);
    cym.rotation.z = tilt;
    drumKitGroup.add(pole, cym);
  }
  const throneSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.07, 16), ampBlackMat);
  throneSeat.position.set(0, 0.52, -0.78);
  const thronePost = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.50, 8), chromeMat);
  thronePost.position.set(0, 0.25, -0.78);
  drumKitGroup.add(kickDrum, kickFrontHead, kickRim, snare, snareHead, snareStand, floorTom, floorTomHead, throneSeat, thronePost);
  concertGroup.add(drumKitGroup);

  // 2) 🎸 Bass Amp Stack & Electric Bass Rig (stage left)
  const bassRigGroup = new THREE.Group();
  bassRigGroup.position.set(-2.65, stageY, -3.55);
  bassRigGroup.rotation.y = 0.28;
  const bassCab = new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.08, 0.46), ampBlackMat);
  bassCab.position.set(-0.35, 0.54, -0.42);
  const bassGrill = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.94, 0.03), ampGrillMat);
  bassGrill.position.set(-0.35, 0.54, -0.18);
  const bassHead = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.26, 0.36), ampBlackMat);
  bassHead.position.set(-0.35, 1.21, -0.42);
  const bassLed = new THREE.Mesh(
    new THREE.SphereGeometry(0.018, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
  );
  bassLed.position.set(-0.08, 1.21, -0.23);
  bassRigGroup.add(bassCab, bassGrill, bassHead, bassLed);
  concertGroup.add(bassRigGroup);

  // 3) 🎹 88-Key Digital Stage Keyboard / Synth on X-Stand (stage right)
  const keysRigGroup = new THREE.Group();
  keysRigGroup.position.set(2.55, stageY, -3.45);
  keysRigGroup.rotation.y = -0.32;
  const keyBody = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.11, 0.38), ampBlackMat);
  keyBody.position.set(0, 0.88, 0);
  const whiteKeys = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.03, 0.16), drumHeadMat);
  whiteKeys.position.set(0, 0.945, 0.08);
  const blackKeys = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.035, 0.085), ampBlackMat);
  blackKeys.position.set(0, 0.955, 0.02);
  const oled = new THREE.Mesh(
    new THREE.PlaneGeometry(0.18, 0.055),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
  );
  oled.rotation.x = -Math.PI / 2;
  oled.position.set(0, 0.942, -0.10);
  for (const side of [-1, 1]) {
    const legA = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.05, 8), chromeMat);
    legA.position.set(side * 0.44, 0.44, 0);
    legA.rotation.x = 0.48;
    const legB = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.05, 8), chromeMat);
    legB.position.set(side * 0.44, 0.44, 0);
    legB.rotation.x = -0.48;
    keysRigGroup.add(legA, legB);
  }
  keysRigGroup.add(keyBody, whiteKeys, blackKeys, oled);
  concertGroup.add(keysRigGroup);

  // 4) 🎤 Chrome Vocal Mic Stand + Twin Angled Stage Floor Monitors (front-center)
  const micStand = new THREE.Group();
  micStand.position.set(0.32, stageY, -1.75);
  const micBase = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.03, 18), ampBlackMat);
  micBase.position.y = 0.015;
  const micPole = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.013, 1.48, 10), chromeMat);
  micPole.position.y = 0.74;
  const micBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.44, 8), chromeMat);
  micBoom.position.set(-0.14, 1.50, 0.08);
  micBoom.rotation.z = 1.18;
  const micHead = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 10), chromeMat);
  micHead.position.set(-0.32, 1.56, 0.12);
  micStand.add(micBase, micPole, micBoom, micHead);
  concertGroup.add(micStand);
  for (const mx of [-0.95, 0.95]) {
    const wedge = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.28, 0.38), ampBlackMat);
    wedge.position.set(mx, stageY + 0.13, -1.55);
    wedge.rotation.x = -0.42;
    concertGroup.add(wedge);
  }
  const concertBandmates: Array<{
    role: ConcertBandRole;
    group: THREE.Group;
    instrument?: THREE.Group;
    sticks?: THREE.Mesh[];
  }> = [];
  const bandWrist = new THREE.Vector3();
  const bandPole = new THREE.Vector3();
  const bandAcross = new THREE.Vector3();
  const bandForward = new THREE.Vector3();
  const bandNormal = new THREE.Vector3();
  const bandBasis = new THREE.Matrix4();
  const bandRotation = new THREE.Quaternion();
  const bandParentRotation = new THREE.Quaternion();
  const bandContact = new THREE.Vector3();
  const bandStickAxis = new THREE.Vector3();
  const drumImpactAngle = -0.42;
  const drumStickLength = 0.40;
  const drumStickTipReach = drumStickLength * 2 / 3;
  const drumStickImpact = new THREE.Vector3(0, Math.sin(drumImpactAngle), Math.cos(drumImpactAngle));
  const drumGripDirection = new THREE.Vector3();
  const drumPalm = new THREE.Vector3();
  const drumGripWorld = new THREE.Vector3();
  const drumThumbWorld = new THREE.Vector3();
  const drumGripOffset = new THREE.Vector3();
  const drumGrips = new WeakMap<THREE.Object3D, {
    fulcrum: THREE.Vector3;
    upperRest: THREE.Quaternion;
    foreRest: THREE.Quaternion;
  }>();
  const stickUp = new THREE.Vector3(0, 1, 0);
  const poseBandHand = (
    actor: THREE.Group, side: "Left" | "Right", instrument: THREE.Object3D,
    contact: THREE.Vector3, forward: THREE.Vector3, palm: THREE.Vector3, curl: number,
  ) => {
    const hand = mixamoBone(actor, `${side}Hand`);
    const knuckle = mixamoBone(actor, `${side}HandMiddle1`);
    if (!hand?.parent || !knuckle) return;
    const sign = side === "Left" ? 1 : -1;
    instrument.updateWorldMatrix(true, false);
    bandForward.copy(forward).transformDirection(instrument.matrixWorld);
    bandNormal.copy(palm).transformDirection(instrument.matrixWorld);
    bandAcross.crossVectors(bandForward, bandNormal).normalize();
    bandNormal.crossVectors(bandAcross, bandForward);
    const palmLength = hand.getWorldPosition(bandWrist).distanceTo(knuckle.getWorldPosition(bandPole));
    bandWrist.copy(contact).applyMatrix4(instrument.matrixWorld).addScaledVector(bandForward, -palmLength);
    actor.worldToLocal(bandWrist);
    const invScale = 1 / actor.scale.y;
    applyCyclingLimbIK(actor, side, "Arm", "ForeArm", "Hand", sign, bandWrist,
      bandPole.set(sign * 0.48 * invScale, 0.90 * invScale, 0.10 * invScale));
    bandBasis.makeBasis(bandAcross, bandForward, bandNormal);
    bandRotation.setFromRotationMatrix(bandBasis);
    hand.parent.getWorldQuaternion(bandParentRotation);
    hand.quaternion.copy(bandParentRotation.invert().multiply(bandRotation));
    for (const finger of ["Index", "Middle", "Ring", "Pinky", "Thumb"]) {
      for (const joint of [1, 2, 3]) {
        const bone = mixamoBone(actor, `${side}Hand${finger}${joint}`);
        if (!bone) continue;
        const rest = (bone.userData.concertRestX ??= bone.rotation.x) as number;
        bone.rotation.x = rest + curl * (finger === "Thumb" ? 0.45 : joint === 1 ? 0.75 : 1);
      }
    }
  };
  const bandFromQ = new THREE.Quaternion();
  const bandToQ = new THREE.Quaternion();
  const bandWorldQ = new THREE.Quaternion();
  const bandScratch = new THREE.Vector3();
  const bandBasisQ = (across: THREE.Vector3, up: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion => {
    const ux = bandForward.copy(across).normalize();
    const uy = bandNormal.copy(up).normalize();
    const uz = bandAcross.crossVectors(ux, uy).normalize();
    ux.crossVectors(uy, uz).normalize();
    return out.setFromRotationMatrix(bandBasis.makeBasis(ux, uy, uz));
  };
  // Exact 1:1 copy of protagonist `guitar_play` in character.ts (normalized by actor.scale.y)
  const poseBandGuitarHand = (
    actor: THREE.Group,
    side: "Left" | "Right",
    instrument: THREE.Object3D,
    slide: number,
    strum: number,
  ) => {
    const fretting = side === "Left";
    const hand = mixamoBone(actor, `${side}Hand`);
    const knuckle = mixamoBone(actor, `${side}HandMiddle1`);
    if (!hand || !knuckle) return;
    instrument.updateWorldMatrix(true, false);
    actor.updateMatrixWorld(true);
    const invSc = 1 / Math.max(0.001, actor.scale.y);
    // Exact protagonist palm + wrist offset in guitar local space -> world -> actor local space
    bandContact.set(
      fretting ? 0.33 + slide : -0.02,
      fretting ? 0.185 : -0.015 + strum * 0.75,
      fretting ? 0.068 : 0.108,
    );
    bandWrist.copy(bandContact).add(
      fretting
        ? bandScratch.set(0.015, -0.082, -0.015)
        : bandScratch.set(-0.115, 0.055, 0.035),
    );
    actor.worldToLocal(instrument.localToWorld(bandWrist));
    // Exact protagonist elbow poles (right elbow in front & above upper bout; left elbow below & forward)
    applyCyclingLimbIK(
      actor,
      side,
      "Arm",
      "ForeArm",
      "Hand",
      fretting ? 1 : -1,
      bandWrist,
      bandPole.set((fretting ? 0.32 : -0.50) * invSc, (fretting ? 0.88 : 1.18) * invSc, (fretting ? 0.18 : 0.22) * invSc),
    );
    const index = mixamoBone(actor, `${side}HandIndex1`);
    const pinky = mixamoBone(actor, `${side}HandPinky1`);
    if (index && pinky && hand.parent) {
      hand.updateWorldMatrix(true, true);
      const curAcross = index.getWorldPosition(bandContact).sub(pinky.getWorldPosition(bandScratch));
      const curUp = knuckle.getWorldPosition(bandStickAxis).sub(hand.getWorldPosition(bandScratch));
      if (curAcross.lengthSq() > 1e-6 && curUp.lengthSq() > 1e-6) {
        bandBasisQ(curAcross, curUp, bandFromQ).invert();
        if (fretting) {
          bandContact.set(0.84, 0.54, 0).transformDirection(instrument.matrixWorld);
          bandStickAxis.set(-0.50, 0.82, 0.28).transformDirection(instrument.matrixWorld);
        } else {
          bandContact.set(0.32, 0.92, -0.20).transformDirection(instrument.matrixWorld);
          bandStickAxis.set(0.86, -0.45, -0.22).transformDirection(instrument.matrixWorld);
        }
        bandBasisQ(bandContact, bandStickAxis, bandToQ);
        hand.getWorldQuaternion(bandWorldQ);
        hand.parent.getWorldQuaternion(bandParentRotation).invert();
        hand.quaternion.copy(bandParentRotation.multiply(bandToQ).multiply(bandFromQ).multiply(bandWorldQ));
      }
    }
    const curl = fretting ? 0.58 : 0.45;
    for (const finger of ["Index", "Middle", "Ring", "Pinky", "Thumb"]) {
      for (const joint of [1, 2, 3]) {
        const bone = mixamoBone(actor, `${side}Hand${finger}${joint}`);
        if (!bone) continue;
        const rest = (bone.userData.concertRestX ??= bone.rotation.x) as number;
        bone.rotation.x = rest + curl * (finger === "Thumb" ? 0.45 : joint === 1 ? 0.75 : 1);
      }
    }
  };
  const seatConcertDrummer = (actor: THREE.Group) => {
    const hips = mixamoBone(actor, "Hips");
    if (!hips) return;
    const hipWorld = new THREE.Vector3();
    const seatWorld = drumKitGroup.localToWorld(throneSeat.position.clone().add(new THREE.Vector3(0, 0.145, 0)));
    const hipLocal = concertGroup.worldToLocal(hips.getWorldPosition(hipWorld));
    actor.position.add(concertGroup.worldToLocal(seatWorld).sub(hipLocal));
    actor.updateMatrixWorld(true);
    for (const side of ["Left", "Right"] as const) {
      const sign = side === "Left" ? 1 : -1;
      const ankle = new THREE.Vector3(side === "Right" ? -0.10 : 0.22, 0.095, -0.40);
      const knee = ankle.clone().setY(0.57).setZ(-0.30);
      actor.worldToLocal(drumKitGroup.localToWorld(knee));
      actor.worldToLocal(drumKitGroup.localToWorld(ankle));
      applyCyclingLimbIK(actor, side, "UpLeg", "Leg", "Foot", sign, ankle, knee);
      const foot = mixamoBone(actor, `${side}Foot`);
      const toe = mixamoBone(actor, `${side}ToeBase`);
      if (foot && toe) {
        const toeTarget = foot.getWorldPosition(new THREE.Vector3());
        toeTarget.add(new THREE.Vector3(0, -0.055, 0.16).transformDirection(drumKitGroup.matrixWorld));
        rotateBoneToward(actor, foot, toe, toeTarget);
      }
    }
  };
  const poseDrumGrip = (
    actor: THREE.Group, side: "Left" | "Right", lift: number, stickAngle: number,
  ) => {
    const hand = mixamoBone(actor, `${side}Hand`);
    const upper = mixamoBone(actor, `${side}Arm`);
    const fore = mixamoBone(actor, `${side}ForeArm`);
    const index = mixamoBone(actor, `${side}HandIndex2`);
    const thumb = mixamoBone(actor, `${side}HandThumb3`);
    if (!hand?.parent || !upper || !fore || !index || !thumb) return;
    const sign = side === "Left" ? 1 : -1;
    const pitch = -0.10 + (stickAngle - drumImpactAngle) * 0.64;
    // The stick exits toward the thumb; the butt runs diagonally toward the heel of the palm.
    drumGripDirection.set(0.48 * sign, Math.sin(pitch), Math.cos(pitch));
    drumPalm.set(0.13 * sign, -1, 0);
    drumKitGroup.updateWorldMatrix(true, false);
    for (const finger of ["Index", "Middle", "Ring", "Pinky", "Thumb"]) {
      for (const joint of [1, 2, 3]) {
        const bone = mixamoBone(actor, `${side}Hand${finger}${joint}`);
        if (!bone) continue;
        const rest = (bone.userData.concertRestX ??= bone.rotation.x) as number;
        const support = finger !== "Thumb" && finger !== "Index";
        const curl = support ? 1.15 - lift * 0.18 : finger === "Thumb" ? 0.44 : 1.02;
        bone.rotation.x = rest + curl * (joint === 1 ? 0.92 : joint === 2 ? 1 : 0.52);
      }
    }

    let grip = drumGrips.get(hand);
    if (!grip) {
      index.getWorldPosition(drumGripWorld).lerp(thumb.getWorldPosition(drumThumbWorld), 0.35);
      grip = {
        fulcrum: hand.worldToLocal(drumGripWorld.clone()),
        upperRest: upper.quaternion.clone(),
        foreRest: fore.quaternion.clone(),
      };
      drumGrips.set(hand, grip);
    }
    bandForward.copy(drumGripDirection).transformDirection(drumKitGroup.matrixWorld);
    bandNormal.copy(drumPalm).transformDirection(drumKitGroup.matrixWorld);
    bandAcross.crossVectors(bandForward, bandNormal).normalize();
    bandNormal.crossVectors(bandAcross, bandForward);
    bandBasis.makeBasis(bandAcross, bandForward, bandNormal);
    bandRotation.setFromRotationMatrix(bandBasis);

    // Start from the same arm pose each frame so IK cannot accumulate twist.
    upper.quaternion.copy(grip.upperRest);
    fore.quaternion.copy(grip.foreRest);
    drumGripOffset.copy(grip.fulcrum).multiply(hand.getWorldScale(drumThumbWorld)).applyMatrix4(bandBasis);
    bandWrist.copy(bandContact).applyMatrix4(drumKitGroup.matrixWorld).sub(drumGripOffset);
    actor.worldToLocal(bandWrist);
    const invScale = 1 / actor.scale.y;
    applyCyclingLimbIK(actor, side, "Arm", "ForeArm", "Hand", sign, bandWrist,
      bandPole.set(sign * 0.25 * invScale, 0.63 * invScale, 0.055 * invScale));
    hand.parent.getWorldQuaternion(bandParentRotation);
    hand.quaternion.copy(bandParentRotation.invert().multiply(bandRotation));
    hand.localToWorld(drumGripWorld.copy(grip.fulcrum));
    drumKitGroup.worldToLocal(bandContact.copy(drumGripWorld));
  };
  const keysForward = new THREE.Vector3(0, -0.22, 1);
  const downwardPalm = new THREE.Vector3(0, -1, 0);
  const fretForward = new THREE.Vector3(-0.45, 1, 0.20);
  const fretPalm = new THREE.Vector3(0, 0, -1);
  const pluckForward = new THREE.Vector3(0.85, -0.50, -0.15);
  const CONCERT_ROLE_SPOTS: Record<ConcertBandRole, { x: number; y: number; z: number; yaw: number }> = {
    vocal_guitar: { x: 0, y: stageY, z: -2.15, yaw: 0 },
    drums: { x: 0, y: stageY - 0.34, z: -5.52, yaw: 0 },
    bass: { x: -2.35, y: stageY, z: -3.20, yaw: 0.30 },
    keys: { x: 2.67, y: stageY, z: -3.80, yaw: -0.32 },
  };

  // 8f. 🔱 Dapeng Coral Reef Spearfishing & Marine Ecosystem (Blender Draco PBR Reefs, Kelp, Turtles, Fish, Lobsters, Crabs, Clams)
  const scubaGroup = new THREE.Group();
  scubaGroup.visible = false;
  courtGroup.add(scubaGroup);
  // 3-Tier Underwater Sanctuary terrain heightfield (local Y relative to scubaSeabedY = -6m):
  //   0..52m   : Sunlit Shallow Coral Reef (-6m world)
  //   52..135m : Sloping Kelp Canyon & Continental Shelf (-6m -> -16m world)
  //   135..220m: Deep Blue Hole & Abyssal Trench (-16m -> -28m world)
  const seabedLocalY = (x: number, z: number): number => {
    const dist = Math.hypot(x, z);
    let tierDrop = 0;
    if (dist > 52) {
      const shelfT = THREE.MathUtils.clamp((dist - 52) / 83, 0, 1);
      tierDrop -= shelfT * shelfT * (3 - 2 * shelfT) * 10.0;
    }
    if (dist > 135) {
      const abyssT = THREE.MathUtils.clamp((dist - 135) / 85, 0, 1);
      tierDrop -= abyssT * abyssT * (3 - 2 * abyssT) * 12.0;
    }
    const fade = Math.max(0.25, 1 - dist / 260);
    const ripple = (Math.sin(x * 0.42 + Math.cos(z * 0.28) * 1.3) * 0.24
      + Math.sin(x * 0.14 - z * 0.16) * 0.58
      + Math.cos(dist * 0.18) * 0.34) * fade;
    return tierDrop + ripple;
  };
  // Vast 480x480m undulating seabed with animated procedural sunlight caustics
  const seabedGeo = new THREE.PlaneGeometry(480, 480, 96, 96);
  const sbPos = seabedGeo.attributes.position!;
  const sbColors = new Float32Array(sbPos.count * 3);
  const cShallow = new THREE.Color(0xc2b280);
  const cShelf = new THREE.Color(0x4f767c);
  const cAbyss = new THREE.Color(0x162b3c);
  const tmpCol = new THREE.Color();
  for (let i = 0; i < sbPos.count; i++) {
    const sx = sbPos.getX(i);
    const sy = sbPos.getY(i);
    // PlaneGeometry is rotated -PI/2 around X, so local world Z = -sy
    const wz = -sy;
    const h = seabedLocalY(sx, wz);
    sbPos.setZ(i, h);
    const dist = Math.hypot(sx, wz);
    if (dist < 58) tmpCol.copy(cShallow);
    else if (dist < 140) tmpCol.copy(cShallow).lerp(cShelf, (dist - 58) / 82);
    else tmpCol.copy(cShelf).lerp(cAbyss, Math.min(1, (dist - 140) / 85));
    sbColors[i * 3] = tmpCol.r;
    sbColors[i * 3 + 1] = tmpCol.g;
    sbColors[i * 3 + 2] = tmpCol.b;
  }
  seabedGeo.setAttribute("color", new THREE.BufferAttribute(sbColors, 3));
  seabedGeo.computeVertexNormals();
  let seabedCausticsTex: THREE.CanvasTexture | null = null;
  if (typeof document !== "undefined") {
    const cc = document.createElement("canvas");
    cc.width = 256; cc.height = 256;
    const cctx = cc.getContext("2d");
    if (cctx) {
      cctx.fillStyle = "#c8d0c4";
      cctx.fillRect(0, 0, 256, 256);
      cctx.strokeStyle = "rgba(225, 252, 255, 0.52)";
      cctx.lineWidth = 2.4;
      for (let i = 0; i < 32; i++) {
        const cx = ((i * 67) % 256);
        const cy = ((i * 113) % 256);
        const r = 16 + (i % 5) * 8;
        cctx.beginPath();
        cctx.arc(cx, cy, r, 0, Math.PI * 2);
        cctx.stroke();
      }
      seabedCausticsTex = new THREE.CanvasTexture(cc);
      seabedCausticsTex.wrapS = seabedCausticsTex.wrapT = THREE.RepeatWrapping;
      seabedCausticsTex.repeat.set(32, 32);
    }
  }
  const seabed = new THREE.Mesh(
    seabedGeo,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: seabedCausticsTex ?? undefined,
      roughness: 0.86,
      metalness: 0.04,
    }),
  );
  seabed.rotation.x = -Math.PI / 2;
  seabed.receiveShadow = true;
  scubaGroup.add(seabed);

  // Volumetric underwater sunlight shafts (God Rays) descending from the surface into the reef & kelp canyon
  const godRayGeo = new THREE.ConeGeometry(4.2, 22, 10, 1, true);
  const godRayMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.085,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const godRays: THREE.Mesh[] = [];
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2 + 0.3;
    const radius = i < 6 ? 12 + i * 5 : 48 + (i - 6) * 14;
    const ray = new THREE.Mesh(godRayGeo, godRayMat);
    ray.position.set(Math.cos(angle) * radius, 4.5, Math.sin(angle) * radius);
    ray.rotation.z = 0.16;
    ray.rotation.x = -0.10;
    scubaGroup.add(ray);
    godRays.push(ray);
  }

  // Deep-sea hydrothermal vents & glowing fissures in the outer Blue Hole (-18m..-26m)
  const ventRockMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.92 });
  const ventGlowMat = new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.72 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.45;
    const r = 148 + (i % 3) * 18;
    const vx = Math.cos(a) * r;
    const vz = Math.sin(a) * r;
    const vy = seabedLocalY(vx, vz);
    const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 2.4, 5.2, 8), ventRockMat);
    chimney.position.set(vx, vy + 2.2, vz);
    const ember = new THREE.Mesh(new THREE.SphereGeometry(0.75, 8, 6), ventGlowMat);
    ember.position.set(vx, vy + 4.7, vz);
    scubaGroup.add(chimney, ember);
  }

  const reefRocks: THREE.Box3[] = [];
  const reefCameraRay = new THREE.Ray();
  const reefCameraHit = new THREE.Vector3();
  const reefCameraBox = new THREE.Box3();
  const hitsReefRock = (x: number, y: number, z: number) => reefRocks.some((rock) => {
    if (y + 0.85 < rock.min.y || y + 0.12 > rock.max.y) return false;
    const closestX = THREE.MathUtils.clamp(x, rock.min.x, rock.max.x);
    const closestZ = THREE.MathUtils.clamp(z, rock.min.z, rock.max.z);
    return (x - closestX) ** 2 + (z - closestZ) ** 2 < 0.27 ** 2;
  });

  // Rising regulator bubble pool (fast StandardMaterial — zero `transmission` so Three.js NEVER double-renders the whole scene!)
  const bubbleMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    roughness: 0.12,
    metalness: 0.22,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const scubaBubbles = Array.from({ length: 18 }, (_, i) => {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.025 + (i % 4) * 0.014, 8, 6), bubbleMat);
    b.position.set((i % 5) - 2, (i * 0.35) % 4.5, -2);
    scubaGroup.add(b);
    return { mesh: b, phase: i * 0.47, speed: 0.85 + (i % 4) * 0.25, ox: (Math.sin(i * 2.3) * 0.35), oz: (Math.cos(i * 1.9) * 0.35) };
  });

  // Protected Green Sea Turtles (populated with Blender sea_turtle_hd.glb)
  const seaTurtle = new THREE.Group();
  seaTurtle.position.set(0, 3.2, -3.5);
  scubaGroup.add(seaTurtle);
  const seaTurtle2 = new THREE.Group();
  seaTurtle2.position.set(-4.2, 2.7, -2.2);
  scubaGroup.add(seaTurtle2);

  // Majestic Oceanic Manta Rays (protected wildlife)
  const mantaRay1 = new THREE.Group();
  mantaRay1.position.set(-8.0, 4.2, -10.0);
  scubaGroup.add(mantaRay1);
  const mantaRay2 = new THREE.Group();
  mantaRay2.position.set(10.0, 4.6, -12.0);
  scubaGroup.add(mantaRay2);

  // Sunken Merchant Shipwreck Relic Anchor + Warm Amber Glow + Hull Bubble Stream
  const shipwreckGroup = new THREE.Group();
  shipwreckGroup.position.set(-10.5, 0.0, -11.5);
  shipwreckGroup.rotation.set(0.04, 0.72, 0.14);
  scubaGroup.add(shipwreckGroup);
  const wreckBubbles = Array.from({ length: 8 }, (_, i) => {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.032 + (i % 3) * 0.018, 8, 6), bubbleMat);
    scubaGroup.add(b);
    return {
      mesh: b,
      phase: i * 0.72,
      speed: 0.65 + (i % 3) * 0.18,
      ox: -10.5 + (Math.sin(i * 1.7) * 2.2),
      oz: -11.5 + (Math.cos(i * 2.1) * 1.8),
    };
  });

  // Moon Jellyfish Swarm drifting around the shipwreck & god-rays
  const jellyfishSpecs: Array<{ x: number; y: number; z: number; phase: number; amp: number; scale: number }> = [
    { x: -7.2, y: 3.1, z: -8.6, phase: 0.2, amp: 0.55, scale: 1.0 },
    { x: -12.8, y: 3.6, z: -9.8, phase: 1.5, amp: 0.62, scale: 1.15 },
    { x: -9.0, y: 4.1, z: -14.2, phase: 2.8, amp: 0.50, scale: 0.92 },
    { x: 4.8, y: 3.5, z: -9.2, phase: 3.9, amp: 0.58, scale: 1.05 },
    { x: -3.6, y: 3.8, z: -13.0, phase: 4.7, amp: 0.48, scale: 0.88 },
    { x: 8.6, y: 3.3, z: -5.4, phase: 5.4, amp: 0.54, scale: 1.10 },
  ];
  const jellyfishSwarm = jellyfishSpecs.map((spec) => {
    const g = new THREE.Group();
    g.position.set(spec.x, spec.y, spec.z);
    scubaGroup.add(g);
    return { group: g, ...spec };
  });

  // Swaying kelp forest anchors spread across the 42m reef sanctuary
  const kelpFronds: THREE.Group[] = [];
  const kelpLayout: Array<{ x: number; z: number; h: number; ry: number }> = [
    { x: -5.4, z: -4.2, h: 3.4, ry: 0.3 }, { x: -3.8, z: -8.5, h: 3.9, ry: 1.4 },
    { x: 2.2, z: -7.4, h: 3.6, ry: 0.8 }, { x: 6.4, z: -4.6, h: 3.5, ry: 1.9 },
    { x: 7.2, z: 2.2, h: 3.2, ry: 2.7 }, { x: -7.0, z: 2.8, h: 3.3, ry: 0.5 },
    { x: -13.5, z: -9.0, h: 4.2, ry: 1.1 }, { x: -11.0, z: 10.5, h: 3.8, ry: 2.4 },
    { x: 13.0, z: -11.0, h: 4.4, ry: 0.6 }, { x: 14.5, z: 8.5, h: 3.7, ry: 1.7 },
    { x: 0.5, z: -16.5, h: 4.1, ry: 2.9 }, { x: -1.5, z: 14.0, h: 3.6, ry: 0.2 },
    { x: -20.0, z: -2.0, h: 4.3, ry: 1.3 }, { x: 21.0, z: -3.5, h: 4.0, ry: 2.1 },
    { x: -16.0, z: -18.0, h: 4.5, ry: 0.9 }, { x: 17.0, z: 16.0, h: 4.0, ry: 2.5 },
  ];
  for (const kl of kelpLayout) {
    const kg = new THREE.Group();
    kg.position.set(kl.x, 0, kl.z);
    kg.rotation.y = kl.ry;
    scubaGroup.add(kg);
    kelpFronds.push(kg);
  }

  // Harvestable Giant Pearl Clams (8×), Spiral Sea Conchs (8×) & Sunken Shipwreck Treasure Chests (2×)
  interface ReefGatherable {
    kind: "clam" | "conch" | "chest";
    name: string;
    yuan: number;
    group: THREE.Group;
    beacon: THREE.Mesh;
    pos: THREE.Vector3;
    harvested: boolean;
    respawnTimer: number;
  }
  const clamBeaconMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.65 });
  const conchBeaconMat = new THREE.MeshBasicMaterial({ color: 0xfb7185, transparent: true, opacity: 0.60 });
  const chestBeaconMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.82 });
  const reefClams: ReefGatherable[] = (
    [
      ["clam", "砗磲珍珠贝", 120, -3.2, -3.2], ["clam", "砗磲珍珠贝", 120, 3.6, -4.0],
      ["clam", "砗磲珍珠贝", 120, -1.2, -9.8], ["clam", "砗磲珍珠贝", 120, 9.5, -2.5],
      ["clam", "砗磲珍珠贝", 120, -10.5, 4.2], ["clam", "砗磲珍珠贝", 120, 5.2, 10.4],
      ["clam", "砗磲珍珠贝", 120, -15.0, -12.0], ["clam", "砗磲珍珠贝", 120, 14.5, -13.5],
      ["conch", "黄金法螺", 95, 2.2, -2.2], ["conch", "红唇大海螺", 95, -4.8, 1.6],
      ["conch", "黄金法螺", 95, 6.8, -8.5], ["conch", "红唇大海螺", 95, -8.2, -6.4],
      ["conch", "黄金法螺", 95, 1.4, 7.6], ["conch", "红唇大海螺", 95, 12.2, 5.8],
      ["conch", "黄金法螺", 95, -13.5, 11.2], ["conch", "红唇大海螺", 95, -6.0, -16.2],
      ["chest", "沉船古董宝箱", 380, -8.0, -9.2], ["chest", "海盗金币宝箱", 420, -13.2, -13.4],
      // Mid-shelf kelp canyon pickups (-10m..-16m)
      ["clam", "深海黑珍珠贝", 320, 74.0, -32.0], ["conch", "蓝洞帝王海螺", 260, -78.0, 28.0],
      ["chest", "沉船青花瓷宝箱", 680, 92.0, 44.0], ["clam", "巨藻林红珊瑚珍宝", 450, -88.0, -54.0],
      // Deep-sea Blue Hole & hydrothermal vent treasures (-18m..-26m)
      ["chest", "蓝洞深海沉船金库", 1280, 152.0, -48.0], ["chest", "热泉黑曜石宝箱", 980, -158.0, 42.0],
      ["clam", "深渊皇冠大珍珠", 760, 46.0, 162.0], ["chest", "南海古商船金条箱", 1580, -42.0, -168.0],
    ] as const
  ).map(([kind, name, yuan, x, z]) => {
    const group = new THREE.Group();
    const localFloorY = Math.hypot(x, z) <= 52 ? 0 : seabedLocalY(x, z);
    const pos = new THREE.Vector3(x, localFloorY + 0.08, z);
    group.position.copy(pos);
    const beacon = new THREE.Mesh(
      new THREE.TorusGeometry(kind === "chest" ? 0.62 : 0.42, kind === "chest" ? 0.032 : 0.024, 8, 22),
      kind === "chest" ? chestBeaconMat : kind === "clam" ? clamBeaconMat : conchBeaconMat,
    );
    beacon.rotation.x = Math.PI / 2;
    beacon.position.y = kind === "chest" ? 0.85 : 0.55;
    group.add(beacon);
    scubaGroup.add(group);
    return { kind, name, yuan, group, beacon, pos, harvested: false, respawnTimer: 0 };
  });

  // Huntable Marine Prey Pool (24 live targets across the 42m reef sanctuary:
  // 6 Groupers, 6 Tropical Reef Fish, 5 Spiny Lobsters, 5 Reef Crabs, 2 Blacktip Reef Sharks)
  interface MarinePrey {
    kind: "grouper" | "fish" | "lobster" | "crab" | "shark";
    name: string;
    yuan: number;
    pts: number;
    group: THREE.Group;
    radius: number;
    baseY: number;
    orbitCenter: THREE.Vector2;
    orbitRx: number;
    orbitRz: number;
    speed: number;
    phase: number;
    alive: boolean;
    respawnTimer: number;
    fleeTimer: number;
  }
  const marinePrey: MarinePrey[] = [];
  const preySpecs: Array<Pick<MarinePrey, "kind" | "name" | "yuan" | "pts" | "radius" | "baseY" | "orbitRx" | "orbitRz" | "speed"> & { cx: number; cz: number; phase: number }> = [
    // Groupers (mid-water reef cruisers)
    { kind: "grouper", name: "东星斑", yuan: 140, pts: 60, radius: 0.68, baseY: 2.0, cx: -2.0, cz: -4.2, orbitRx: 4.5, orbitRz: 3.4, speed: 0.45, phase: 0.2 },
    { kind: "grouper", name: "红东星斑", yuan: 160, pts: 65, radius: 0.68, baseY: 2.6, cx: 6.0, cz: -7.0, orbitRx: 5.2, orbitRz: 4.0, speed: 0.48, phase: 2.1 },
    { kind: "grouper", name: "珊瑚石斑", yuan: 140, pts: 60, radius: 0.68, baseY: 1.6, cx: -8.5, cz: 3.0, orbitRx: 5.0, orbitRz: 3.8, speed: 0.42, phase: 4.0 },
    { kind: "grouper", name: "金点石斑", yuan: 150, pts: 60, radius: 0.68, baseY: 3.0, cx: 9.5, cz: 6.5, orbitRx: 5.5, orbitRz: 4.2, speed: 0.46, phase: 5.3 },
    { kind: "grouper", name: "深海青斑", yuan: 180, pts: 75, radius: 0.72, baseY: 2.2, cx: -12.0, cz: -12.0, orbitRx: 6.0, orbitRz: 4.8, speed: 0.44, phase: 1.2 },
    { kind: "grouper", name: "巨型龙趸", yuan: 210, pts: 85, radius: 0.78, baseY: 1.9, cx: 13.0, cz: -11.5, orbitRx: 5.8, orbitRz: 4.5, speed: 0.38, phase: 3.1 },
    // Deep-sea shelf & Blue Hole giant marine prey (-10m..-22m)
    { kind: "grouper", name: "深海蓝洞巨型龙趸", yuan: 480, pts: 140, radius: 0.95, baseY: -5.5, cx: 84.0, cz: -36.0, orbitRx: 14.0, orbitRz: 11.0, speed: 0.34, phase: 0.9 },
    { kind: "grouper", name: "南海深渊蓝鳍金枪鱼", yuan: 520, pts: 160, radius: 0.92, baseY: -11.5, cx: -142.0, cz: 36.0, orbitRx: 18.0, orbitRz: 15.0, speed: 0.56, phase: 2.4 },
    { kind: "grouper", name: "热泉帝王石斑", yuan: 420, pts: 130, radius: 0.88, baseY: -14.0, cx: 148.0, cz: -52.0, orbitRx: 16.0, orbitRz: 12.0, speed: 0.32, phase: 4.1 },
    // Tropical Reef Fish (fast colorful schoolers)
    { kind: "fish", name: "黄金蝴蝶鱼", yuan: 75, pts: 35, radius: 0.52, baseY: 2.8, cx: 0.5, cz: -3.4, orbitRx: 4.8, orbitRz: 3.6, speed: 0.76, phase: 0.8 },
    { kind: "fish", name: "蓝吊珊瑚鱼", yuan: 80, pts: 35, radius: 0.52, baseY: 2.3, cx: -6.0, cz: -8.0, orbitRx: 5.2, orbitRz: 3.8, speed: 0.82, phase: 1.9 },
    { kind: "fish", name: "赤鲷热带鱼", yuan: 85, pts: 40, radius: 0.52, baseY: 1.8, cx: 7.6, cz: -1.6, orbitRx: 4.6, orbitRz: 4.2, speed: 0.72, phase: 3.4 },
    { kind: "fish", name: "翡翠鹦嘴鱼", yuan: 90, pts: 40, radius: 0.52, baseY: 3.2, cx: -4.0, cz: 9.5, orbitRx: 5.6, orbitRz: 4.0, speed: 0.78, phase: 4.9 },
    { kind: "fish", name: "金线鲷", yuan: 85, pts: 40, radius: 0.52, baseY: 2.5, cx: 14.0, cz: 2.0, orbitRx: 5.0, orbitRz: 4.4, speed: 0.74, phase: 2.6 },
    { kind: "fish", name: "银鲳群鱼", yuan: 95, pts: 45, radius: 0.52, baseY: 3.0, cx: -14.0, cz: -3.0, orbitRx: 5.5, orbitRz: 4.0, speed: 0.80, phase: 5.7 },
    // Spiny Lobsters (highly visible crimson lobsters crawling on sand/reefs)
    { kind: "lobster", name: "大鹏青龙虾", yuan: 220, pts: 90, radius: 0.72, baseY: 0.22, cx: -2.6, cz: -3.2, orbitRx: 2.2, orbitRz: 1.8, speed: 0.26, phase: 0.6 },
    { kind: "lobster", name: "珊瑚大龙虾", yuan: 240, pts: 95, radius: 0.72, baseY: 0.22, cx: 4.2, cz: -3.0, orbitRx: 2.4, orbitRz: 2.0, speed: 0.24, phase: 3.5 },
    { kind: "lobster", name: "波士顿锦绣龙虾", yuan: 260, pts: 100, radius: 0.75, baseY: 0.22, cx: -9.5, cz: -7.5, orbitRx: 2.8, orbitRz: 2.2, speed: 0.22, phase: 1.7 },
    { kind: "lobster", name: "深海红龙虾", yuan: 250, pts: 95, radius: 0.72, baseY: 0.22, cx: 10.5, cz: 4.5, orbitRx: 2.6, orbitRz: 2.4, speed: 0.25, phase: 4.8 },
    { kind: "lobster", name: "礁石大虾王", yuan: 280, pts: 110, radius: 0.78, baseY: 0.22, cx: -3.0, cz: 11.0, orbitRx: 2.5, orbitRz: 2.0, speed: 0.23, phase: 2.4 },
    // Reef Crabs (animated crabs scuttling across the sandy seafloor)
    { kind: "crab", name: "深海花蟹", yuan: 110, pts: 50, radius: 0.64, baseY: 0.18, cx: 1.4, cz: -2.8, orbitRx: 2.4, orbitRz: 2.0, speed: 0.34, phase: 1.3 },
    { kind: "crab", name: "蓝钳梭子蟹", yuan: 120, pts: 55, radius: 0.64, baseY: 0.18, cx: -4.2, cz: 1.4, orbitRx: 2.5, orbitRz: 2.1, speed: 0.36, phase: 4.4 },
    { kind: "crab", name: "黄金面包蟹", yuan: 135, pts: 60, radius: 0.66, baseY: 0.18, cx: 8.2, cz: -9.2, orbitRx: 2.8, orbitRz: 2.2, speed: 0.32, phase: 0.5 },
    { kind: "crab", name: "红壳石蟹", yuan: 125, pts: 55, radius: 0.64, baseY: 0.18, cx: -11.0, cz: 6.2, orbitRx: 2.6, orbitRz: 2.2, speed: 0.35, phase: 2.9 },
    { kind: "crab", name: "大鹏膏蟹", yuan: 145, pts: 65, radius: 0.66, baseY: 0.18, cx: 5.5, cz: 12.0, orbitRx: 2.4, orbitRz: 2.0, speed: 0.33, phase: 5.1 },
    // Outer-Reef Blacktip Reef Sharks (high-value deep-sea patrol predators around the shipwreck & drop-off)
    { kind: "shark", name: "黑鳍礁鲨", yuan: 320, pts: 140, radius: 1.08, baseY: 3.1, cx: -11.5, cz: -12.0, orbitRx: 10.5, orbitRz: 8.5, speed: 0.36, phase: 0.4 },
    { kind: "shark", name: "深海灰礁鲨", yuan: 360, pts: 160, radius: 1.12, baseY: 3.5, cx: 12.0, cz: -10.0, orbitRx: 11.5, orbitRz: 9.0, speed: 0.34, phase: 3.6 },
  ];
  for (const sp of preySpecs) {
    const g = new THREE.Group();
    g.position.set(sp.cx + Math.cos(sp.phase) * sp.orbitRx, sp.baseY, sp.cz + Math.sin(sp.phase) * sp.orbitRz);
    g.name = sp.name;
    scubaGroup.add(g);
    marinePrey.push({
      kind: sp.kind,
      name: sp.name,
      yuan: sp.yuan,
      pts: sp.pts,
      group: g,
      radius: sp.radius,
      baseY: sp.baseY,
      orbitCenter: new THREE.Vector2(sp.cx, sp.cz),
      orbitRx: sp.orbitRx,
      orbitRz: sp.orbitRz,
      speed: sp.speed,
      phase: sp.phase,
      alive: true,
      respawnTimer: 0,
      fleeTimer: 0,
    });
  }

  const sharkAttackPath = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
    new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.8, depthWrite: false }),
  );
  sharkAttackPath.visible = false;
  sharkAttackPath.frustumCulled = false;
  scubaGroup.add(sharkAttackPath);
  const sharkDirection = new THREE.Vector3();
  const sharkDiverTarget = new THREE.Vector3();
  const sharkMouth = new THREE.Vector3();
  const sharkClosest = new THREE.Vector3();
  let attackingShark: MarinePrey | null = null;
  let sharkWarningTime = 0;
  let sharkChargeDistance = 0;
  let sharkCooldown = 0;
  let sharkDodges = 0;
  let scubaEmergencyAscent = false;

  // 3D Spearfishing Laser Sight, Lock-On Reticle, Flying Harpoon & Nylon Tether Line
  const spearAimGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, 1)]);
  const spearAimLine = new THREE.Line(
    spearAimGeo,
    new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55 }),
  );
  spearAimLine.frustumCulled = false;
  scubaGroup.add(spearAimLine);

  const spearLockRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.46, 0.032, 10, 28),
    new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.88 }),
  );
  spearLockRing.visible = false;
  scubaGroup.add(spearLockRing);

  const spearProjectile = new THREE.Group();
  const spearShaftMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.010, 0.010, 1.35, 8),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.14 }),
  );
  spearShaftMesh.rotation.x = Math.PI / 2;
  const spearTipMesh = new THREE.Mesh(
    new THREE.ConeGeometry(0.032, 0.16, 6),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.85, roughness: 0.18 }),
  );
  spearTipMesh.rotation.x = Math.PI / 2;
  spearTipMesh.position.z = 0.72;
  spearProjectile.add(spearShaftMesh, spearTipMesh);
  spearProjectile.visible = false;
  scubaGroup.add(spearProjectile);

  const spearTetherGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const spearTetherLine = new THREE.Line(
    spearTetherGeo,
    new THREE.LineBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.82 }),
  );
  spearTetherLine.visible = false;
  spearTetherLine.frustumCulled = false;
  scubaGroup.add(spearTetherLine);

  // Spearfishing runtime state
  let spearState: "ready" | "flying" | "reeling" = "ready";
  const spearPos = new THREE.Vector3();
  const spearVel = new THREE.Vector3();
  const spearOriginLocal = new THREE.Vector3();
  let spearFlightDist = 0;
  let spearCaughtPrey: MarinePrey | null = null;
  let spearLockedPrey: MarinePrey | null = null;
  let spearLockedLabel = "";
  let scubaNearGatherPrompt = "";
  let scubaOxygen = 100;
  let scubaDashTimer = 0;
  let scubaGrouperCaught = 0;
  let scubaFishCaught = 0;
  let scubaLobsterCaught = 0;
  let scubaCrabCaught = 0;
  let scubaPearlsFound = 0;
  let scubaPendingReward: { toast: string; rewardYuan: number; rewardMood: number } | null = null;

  // Lazy-loaded HD GLB outdoor scenery, wildlife & cheering concert crowd (browser-only, zero startup cost)
  const outdoorLoaded = new Set<string>();
  const outdoorMixers: THREE.AnimationMixer[] = [];
  const concertGrooveFans: Array<{ group: THREE.Group; baseY: number; baseYaw: number; phase: number }> = [];
  const ensureOutdoorHdAssets = (kind: string) => {
    if (typeof window === "undefined" || outdoorLoaded.has(kind)) return;
    outdoorLoaded.add(kind);
    const loader = createGLTFLoader();
    const placeGlb = (
      url: string,
      parent: THREE.Group,
      placements: Array<{ x: number; y: number; z: number; h: number; ry?: number; animate?: boolean }>,
      reef = false,
    ) => {
      void loader.loadAsync(url).then((gltf) => {
        if (disposed) return;
        const box = new THREE.Box3().setFromObject(gltf.scene);
        const rawH = Math.max(0.2, box.max.y - box.min.y);
        const rockBounds: THREE.Box3[] = [];
        if (reef) {
          gltf.scene.traverse((node) => {
            if (node instanceof THREE.Mesh && !Array.isArray(node.material) && /^(ReefRock|CorallineAlgae)$/.test(node.material.name)) {
              rockBounds.push(new THREE.Box3().setFromObject(node));
            }
          });
          batchStaticMeshes(gltf.scene);
        }
        for (const p of placements) {
          const clone = cloneSkinned(gltf.scene) as THREE.Group;
          const sc = (reef ? 0.78 : 1) * p.h / rawH;
          clone.scale.setScalar(sc);
          clone.position.set(p.x, p.y - box.min.y * sc, p.z);
          if (p.ry !== undefined) clone.rotation.y = p.ry;
          if (reef) {
            clone.updateMatrix();
            for (const bounds of rockBounds) reefRocks.push(bounds.clone().applyMatrix4(clone.matrix));
          }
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
      placeGlb("./models/world/animals/koi-pond.glb", fishGroup, [
        { x: -0.9, y: -0.08, z: -3.2, h: 0.28, ry: 0.8, animate: true },
        { x: 0.8, y: -0.10, z: -3.9, h: 0.32, ry: -1.2, animate: true },
      ]);
      placeGlb("./models/world/animals/mallard-pond.glb", fishGroup, [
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
      // Attach authentic street-optimized PBR rigged wildlife models (Wolf, Red Fox, Red Deer)
      // with full Idle / Walk / Run animation blending and ground shadows!
      const attachAnimalGlb = (
        url: string,
        targets: HuntAnimal[],
        targetHeights: number[],
        tintHex?: number,
      ) => {
        void loader.loadAsync(url).then((gltf) => {
          if (disposed) return;
          const box = new THREE.Box3().setFromObject(gltf.scene);
          const srcH = Math.max(0.05, box.max.y - box.min.y);
          for (let idx = 0; idx < targets.length; idx++) {
            const animal = targets[idx]!;
            const targetH = targetHeights[idx] ?? targetHeights[0] ?? 1.0;
            const sc = targetH / srcH;
            const clone = cloneSkinned(gltf.scene) as THREE.Group;
            clone.scale.setScalar(sc);
            clone.position.set(0, -box.min.y * sc, 0);
            clone.traverse((n) => {
              if (n instanceof THREE.Mesh) {
                n.castShadow = true;
                n.receiveShadow = true;
                if (tintHex !== undefined) {
                  const mats = Array.isArray(n.material) ? n.material : [n.material];
                  const tinted = mats.map((m) => {
                    const cm = (m as THREE.MeshStandardMaterial).clone();
                    if (cm.color) cm.color.lerp(new THREE.Color(tintHex), 0.38);
                    return cm;
                  });
                  n.material = Array.isArray(n.material) ? tinted : tinted[0]!;
                }
              }
            });
            animal.fallbackMesh.visible = false;
            animal.group.add(clone);
            if (gltf.animations && gltf.animations.length > 0) {
              const mx = new THREE.AnimationMixer(clone);
              const findClip = (re: RegExp) => gltf.animations.find((c) => re.test(c.name.split("|").pop() ?? c.name));
              const idleClip = findClip(/^idle$/i) ?? findClip(/idle/i) ?? gltf.animations[0]!;
              const walkClip = findClip(/^walk$/i) ?? findClip(/trot|walk/i) ?? idleClip;
              const runClip = findClip(/^run$/i) ?? findClip(/gallop|run|trot/i) ?? walkClip;
              animal.mixer = mx;
              animal.clips = {
                idle: mx.clipAction(idleClip),
                walk: mx.clipAction(walkClip),
                run: mx.clipAction(runClip),
              };
              animal.animMode = "idle";
              animal.clips.idle?.play();
              outdoorMixers.push(mx);
            }
          }
        }).catch(() => {});
      };
      attachAnimalGlb("./models/world/animals/gray-wolf-street.glb", huntAnimals.filter((a) => a.kind === "wolf"), [0.84, 0.90, 0.80]);
      attachAnimalGlb("./models/world/animals/red-fox-street.glb", huntAnimals.filter((a) => a.kind === "fox"), [0.54, 0.56, 0.52]);
      attachAnimalGlb("./models/world/animals/red-deer-street.glb", huntAnimals.filter((a) => a.kind === "deer"), [1.46, 1.72, 1.54]);
    } else if (kind === "beach_concert") {
      // Load the onstage bandmates (band_man, band_asian_girl, band_kana, remy) + unique festival audience
      // models (cyberpunk_hero, alina_woman, asian_woman, lady_black_dress, nurse_woman, band_dancer)
      // so there are ZERO duplicate clones in the crowd and ZERO twins of the onstage band!
      void Promise.all([
        loader.loadAsync("./models/characters/remy.glb"),
        loader.loadAsync("./models/characters/band_man.glb").catch(() => null),
        loader.loadAsync("./models/characters/band_asian_girl.glb").catch(() => null),
        loader.loadAsync("./models/characters/band_kana.glb").catch(() => null),
        loader.loadAsync("./models/characters/band_dancer.glb").catch(() => null),
        loader.loadAsync("./models/characters/cyberpunk_hero.glb").catch(() => null),
        loader.loadAsync("./models/characters/alina_woman.glb").catch(() => null),
        loader.loadAsync("./models/characters/asian_woman.glb").catch(() => null),
        loader.loadAsync("./models/characters/lady_black_dress.glb").catch(() => null),
        loader.loadAsync("./models/characters/nurse_woman.glb").catch(() => null),
        loader.loadAsync("./models/characters/anims/Cheering.glb").catch(() => null),
        loader.loadAsync("./models/characters/anims/Clapping.glb").catch(() => null),
      ]).then(([remyGltf, manGltf, asianGirlGltf, kanaGltf, dancerGltf, cyberGltf, alinaGltf, asianWomanGltf, blackDressGltf, nurseGltf, cheerGltf, clapGltf]) => {
        if (disposed) return;
        const gltf = remyGltf;
        const remyBox = new THREE.Box3().setFromObject(gltf.scene);
        const remySc = 1.74 / Math.max(0.5, remyBox.max.y - remyBox.min.y);

        // Compute exact standing scale & ground offset using skeleton Head <-> Foot height
        // (immune to stray armature root boxes) with Box3 fallback.
        const fitCharacterToHeight = (rootObj: THREE.Group, targetH: number, groundTargetY: number): { sc: number; footMinY: number } => {
          rootObj.scale.setScalar(1);
          rootObj.position.set(0, 0, 0);
          rootObj.updateMatrixWorld(true);
          const headB = mixamoBone(rootObj, "Head");
          const lfB = mixamoBone(rootObj, "LeftFoot");
          const rfB = mixamoBone(rootObj, "RightFoot");
          let rawH = 0;
          let footMinY = 0;
          if (headB && (lfB || rfB)) {
            const hp = new THREE.Vector3();
            const lfp = new THREE.Vector3();
            const rfp = new THREE.Vector3();
            headB.getWorldPosition(hp);
            if (lfB) lfB.getWorldPosition(lfp);
            if (rfB) rfB.getWorldPosition(rfp);
            const fy = lfB && rfB ? Math.min(lfp.y, rfp.y) : lfB ? lfp.y : rfp.y;
            const span = hp.y - fy;
            if (span > 0.05) {
              rawH = span / 0.855; // Head joint sits at ~85.5% of total standing height from ankle
              footMinY = fy - rawH * 0.048; // ankle -> sole offset
            }
          }
          if (rawH <= 0.05) {
            const b = new THREE.Box3().setFromObject(rootObj);
            rawH = Math.max(0.2, b.max.y - b.min.y);
            footMinY = b.min.y;
          }
          const sc = targetH / rawH;
          rootObj.scale.setScalar(sc);
          rootObj.position.y = groundTargetY - footMinY * sc;
          rootObj.traverse((n) => {
            if (n instanceof THREE.Mesh) {
              n.castShadow = false;
              n.receiveShadow = true;
              n.frustumCulled = false;
            }
          });
          return { sc, footMinY };
        };

        // Retarget Mixamo Cheering/Clapping tracks to any Mixamo skeleton (including Sketchfab _09 suffixes)
        // and strip Hips.position so cheering/clapping fans NEVER sink into the sand!
        const retargetMixamoClip = (clip: THREE.AnimationClip | undefined, targetRoot: THREE.Object3D): THREE.AnimationClip | null => {
          if (!clip) return null;
          const outTracks: THREE.KeyframeTrack[] = [];
          for (const tr of clip.tracks) {
            if (/Hips\.position$/i.test(tr.name)) continue;
            const dot = tr.name.indexOf(".");
            if (dot < 0) continue;
            const rawBone = tr.name.slice(0, dot);
            const prop = tr.name.slice(dot);
            const matched = mixamoBone(targetRoot, rawBone);
            if (!matched) continue;
            const clonedTrack = tr.clone();
            clonedTrack.name = `${matched.name}${prop}`;
            outTracks.push(clonedTrack);
          }
          if (outTracks.length === 0) return null;
          return new THREE.AnimationClip(clip.name, clip.duration, outTracks);
        };
        const rawClips = [cheerGltf?.animations?.[0], clapGltf?.animations?.[0]].filter(Boolean) as THREE.AnimationClip[];
        const styleRemyNpc = (
          rootObj: THREE.Group,
          look: { top: number; bottom: number; hair: number; skinTint: number; heightScale: number; widthScale?: number; accessory?: "shades" | "glasses" | "headphones" },
        ) => {
          rootObj.scale.set(
            rootObj.scale.x * (look.widthScale ?? 1) * look.heightScale,
            rootObj.scale.y * look.heightScale,
            rootObj.scale.z * (look.widthScale ?? 1) * look.heightScale,
          );
          rootObj.traverse((n) => {
            if (!(n instanceof THREE.Mesh)) return;
            n.castShadow = false;
            n.frustumCulled = false;
            const mats = Array.isArray(n.material) ? n.material : [n.material];
            const meshL = (n.name || "").toLowerCase();
            const cloned = mats.map((m) => {
              const c = m.clone() as THREE.MeshStandardMaterial;
              const matL = (c.name || "").toLowerCase();
              if (matL.includes("top") || meshL.includes("top") || meshL.includes("shirt")) c.color?.setHex(look.top);
              else if (matL.includes("bottom") || meshL.includes("bottom") || meshL.includes("pant")) c.color?.setHex(look.bottom);
              else if (matL.includes("hair") || meshL.includes("hair")) c.color?.setHex(look.hair);
              else if (matL.includes("body") || matL.includes("skin") || meshL.includes("body")) c.color?.multiply(new THREE.Color(look.skinTint));
              return c;
            });
            n.material = Array.isArray(n.material) ? cloned : cloned[0]!;
          });
          const headBone = mixamoBone(rootObj, "Head");
          if (headBone && look.accessory) {
            const acc = new THREE.Group();
            const invS = 1 / Math.max(0.001, remySc * look.heightScale);
            acc.scale.setScalar(invS);
            if (look.accessory === "shades" || look.accessory === "glasses") {
              const lensMat = new THREE.MeshStandardMaterial({
                color: look.accessory === "shades" ? 0x0f172a : 0x38bdf8,
                metalness: 0.75,
                roughness: 0.15,
                transparent: look.accessory === "glasses",
                opacity: look.accessory === "glasses" ? 0.35 : 1,
              });
              for (const lx of [-0.035, 0.035]) {
                const lens = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.025, 0.010), lensMat);
                lens.position.set(lx, 0.095, 0.106);
                acc.add(lens);
              }
              const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.006, 0.008), new THREE.MeshStandardMaterial({ color: 0x1e293b }));
              bridge.position.set(0, 0.097, 0.106);
              acc.add(bridge);
            }
            headBone.add(acc);
          }
        };

        // Stage Audience: 7 completely distinct festival-goers in 2 curved rows
        // (ZERO duplicate Remy clones and ZERO twins of the 4 onstage bandmates!)
        const fanSpots: Array<{
          x: number;
          z: number;
          model: "cyberpunk" | "alina" | "black_dress" | "dancer" | "asian_woman" | "nurse" | "remy";
          h: number;
          clipIdx: number;
          top: number;
          bottom: number;
          hair: number;
          skinTint: number;
          heightScale: number;
          widthScale: number;
          accessory?: "shades" | "glasses";
        }> = [
          // Front row (4 unique models)
          { x: -3.2, z: 2.7, model: "cyberpunk", h: 1.78, clipIdx: 0, top: 0x38bdf8, bottom: 0x0f172a, hair: 0x141414, skinTint: 0xf7dfc9, heightScale: 1.0, widthScale: 1.0 },
          { x: -1.1, z: 3.0, model: "alina", h: 1.68, clipIdx: 0, top: 0xec4899, bottom: 0x1e293b, hair: 0x1c1410, skinTint: 0xfff0e5, heightScale: 1.0, widthScale: 1.0 },
          { x: 1.1, z: 3.0, model: "black_dress", h: 1.70, clipIdx: 1, top: 0xf43f5e, bottom: 0x0f172a, hair: 0x111827, skinTint: 0xfff0e5, heightScale: 1.0, widthScale: 1.0 },
          { x: 3.2, z: 2.7, model: "dancer", h: 1.76, clipIdx: 0, top: 0x10b981, bottom: 0x334155, hair: 0x1c1410, skinTint: 0xf5d9c2, heightScale: 1.0, widthScale: 1.0 },
          // Second row (3 unique models, zero repeats)
          { x: -2.4, z: 4.3, model: "asian_woman", h: 1.67, clipIdx: 1, top: 0xf97316, bottom: 0x1e293b, hair: 0x2c1b12, skinTint: 0xffe8d6, heightScale: 1.0, widthScale: 1.0 },
          { x: 0.0, z: 4.5, model: "nurse", h: 1.66, clipIdx: 1, top: 0xfacc15, bottom: 0x334155, hair: 0x3b2314, skinTint: 0xfff0e4, heightScale: 1.0, widthScale: 1.0 },
          { x: 2.4, z: 4.3, model: "remy", h: 1.75, clipIdx: 0, top: 0xa855f7, bottom: 0x0f172a, hair: 0x111827, skinTint: 0xf2d3ba, heightScale: 1.01, widthScale: 1.0, accessory: "shades" },
        ];
        for (let i = 0; i < fanSpots.length; i++) {
          const fs = fanSpots[i]!;
          const customSrc =
            fs.model === "cyberpunk" ? cyberGltf
            : fs.model === "alina" ? alinaGltf
            : fs.model === "black_dress" ? blackDressGltf
            : fs.model === "dancer" ? dancerGltf
            : fs.model === "asian_woman" ? asianWomanGltf
            : fs.model === "nurse" ? nurseGltf
            : null;
          const fan = cloneSkinned((customSrc ?? gltf).scene) as THREE.Group;
          if (customSrc) {
            fitCharacterToHeight(fan, fs.h, 0);
            fan.position.x = fs.x;
            fan.position.z = fs.z;
          } else {
            fan.scale.setScalar(remySc);
            fan.position.set(fs.x, Math.max(0, -remyBox.min.y * remySc), fs.z);
            styleRemyNpc(fan, fs);
          }
          // Face cleanly toward the center of the stage (0, -2.5)
          fan.rotation.y = Math.atan2(-fs.x, -2.5 - fs.z);
          concertGroup.add(fan);
          // Prefer embedded animated clip on custom GLBs (e.g. alina, asian_woman, dancer), else retarget Mixamo Cheering/Clapping
          const embeddedClip = customSrc?.animations?.find((c) => c.duration > 0.25 && !/a-?pose|t-?pose/i.test(c.name));
          const retargeted = embeddedClip ? null : (rawClips.length > 0 ? retargetMixamoClip(rawClips[fs.clipIdx % rawClips.length], fan) : null);
          const playClip = embeddedClip ?? retargeted;
          if (playClip) {
            const mx = new THREE.AnimationMixer(fan);
            const act = mx.clipAction(playClip);
            act.time = i * 0.37;
            act.play();
            outdoorMixers.push(mx);
          } else {
            concertGrooveFans.push({
              group: fan,
              baseY: fan.position.y,
              baseYaw: fan.rotation.y,
              phase: i * 0.95,
            });
          }
        }

        // Spawn 4 distinct modern Asian/contemporary bandmates standing FLUSH on stageDeck (y = stageY):
        // - Drummer: band_man.glb (modern standing man, 66-bone Mixamo rig, seated on drum throne + drumstick IK)
        // - Bassist: band_asian_girl.glb (realistic Asian female, 66-bone Mixamo rig, electric bass 2-bone IK)
        // - Keyboardist: band_kana.glb (modern Asian female Kana, 66-bone Mixamo rig, 88-key keyboard 2-bone IK)
        // - Vocalist/Guitarist (when player switches roles): remy.glb with shades + acoustic guitar
        const bandDefs: Array<{
          role: ConcertBandRole;
          gltfSrc: typeof remyGltf | null;
          isCustomPbr: boolean;
          targetH: number;
          x: number;
          y: number;
          z: number;
          ry: number;
          top: number;
          bottom: number;
          hair: number;
          skinTint: number;
          heightScale: number;
          widthScale: number;
          accessory?: "shades" | "glasses" | "headphones";
        }> = [
          { role: "vocal_guitar", gltfSrc: remyGltf, isCustomPbr: false, targetH: 1.74, x: 0, y: stageY, z: -2.15, ry: 0, top: 0xf43f5e, bottom: 0x0f172a, hair: 0x141414, skinTint: 0xfff0e4, heightScale: 1.00, widthScale: 0.98, accessory: "shades" },
          { role: "drums", gltfSrc: manGltf ?? remyGltf, isCustomPbr: Boolean(manGltf), targetH: 1.78, x: 0, y: stageY, z: -5.52, ry: 0, top: 0xb91c1c, bottom: 0x1e293b, hair: 0x0f0f12, skinTint: 0xf2d3ba, heightScale: 1.04, widthScale: 1.00 },
          { role: "bass", gltfSrc: asianGirlGltf ?? remyGltf, isCustomPbr: Boolean(asianGirlGltf), targetH: 1.68, x: -2.35, y: stageY, z: -3.20, ry: 0.30, top: 0x1e293b, bottom: 0x334155, hair: 0x2d1e15, skinTint: 0xffede0, heightScale: 1.01, widthScale: 1.00 },
          { role: "keys", gltfSrc: kanaGltf ?? remyGltf, isCustomPbr: Boolean(kanaGltf), targetH: 1.66, x: 2.67, y: stageY, z: -3.80, ry: -0.32, top: 0x0284c7, bottom: 0x1e293b, hair: 0x3d2417, skinTint: 0xf8e2ce, heightScale: 0.96, widthScale: 0.94 },
        ];
        for (const bd of bandDefs) {
          const srcScene = bd.gltfSrc?.scene ?? gltf.scene;
          const mate = cloneSkinned(srcScene) as THREE.Group;
          let mateSc = remySc;
          let mateFootMinY = 0;
          if (bd.isCustomPbr) {
            const fitted = fitCharacterToHeight(mate, bd.targetH, bd.y);
            mateSc = fitted.sc;
            mateFootMinY = fitted.footMinY;
            mate.position.x = bd.x;
            mate.position.z = bd.z;
          } else {
            mate.scale.setScalar(remySc);
            const groundY = bd.y + Math.max(0, -remyBox.min.y * remySc);
            mate.position.set(bd.x, groundY, bd.z);
            styleRemyNpc(mate, bd);
            mateSc = remySc * bd.heightScale;
          }
          mate.rotation.y = bd.ry;
          let instrument: THREE.Group | undefined;
          let sticks: THREE.Mesh[] | undefined;
          if (bd.role === "drums") {
            const material = new THREE.MeshStandardMaterial({ color: 0xe6c896, roughness: 0.55 });
            const geometry = new THREE.CylinderGeometry(0.005, 0.007, drumStickLength, 12);
            sticks = [new THREE.Mesh(geometry, material), new THREE.Mesh(geometry, material)];
            drumKitGroup.add(...sticks);
          }
          if (bd.role === "bass" || bd.role === "vocal_guitar") {
            const bassG = instrument = new THREE.Group();
            if (bd.role === "bass") {
              // Exact same gloss-black double-cutaway 4-string Electric Bass as the player's `bass_play`!
              const bassBodyMat = new THREE.MeshPhysicalMaterial({ color: 0x111827, roughness: 0.14, metalness: 0.25, clearcoat: 1.0 });
              const pickGuardMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28 });
              const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.14 });
              const bodyMain = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.185, 0.046, 22), bassBodyMat);
              bodyMain.rotation.x = Math.PI / 2;
              bodyMain.scale.set(0.95, 1.0, 1.12);
              bodyMain.position.set(-0.08, -0.05, 0.0);
              const upperHorn = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.13, 6, 10), bassBodyMat);
              upperHorn.rotation.z = -0.65;
              upperHorn.position.set(0.06, 0.10, 0.0);
              const lowerHorn = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.09, 6, 10), bassBodyMat);
              lowerHorn.rotation.z = -1.35;
              lowerHorn.position.set(0.11, -0.06, 0.0);
              const pickguard = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.008, 18), pickGuardMat);
              pickguard.rotation.x = Math.PI / 2;
              pickguard.scale.set(1.05, 1.0, 0.82);
              pickguard.position.set(0.01, -0.02, 0.024);
              const pickup1 = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.095, 0.014), chromeMat);
              pickup1.rotation.z = -0.92;
              pickup1.position.set(-0.02, -0.01, 0.030);
              const pickup2 = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.095, 0.014), chromeMat);
              pickup2.rotation.z = -0.92;
              pickup2.position.set(-0.10, -0.06, 0.030);
              const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.088, 0.016), chromeMat);
              bridge.rotation.z = -0.92;
              bridge.position.set(-0.17, -0.10, 0.030);
              for (let k = 0; k < 3; k++) {
                const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.016, 10), chromeMat);
                knob.rotation.x = Math.PI / 2;
                knob.position.set(-0.07 + k * 0.036, -0.14 + k * 0.012, 0.030);
                bassG.add(knob);
              }
              const neck = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.72, 0.022), new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.42 }));
              neck.rotation.z = -0.92;
              neck.position.set(0.38, 0.22, 0.008);
              const headstock = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.15, 0.022), bassBodyMat);
              headstock.rotation.z = -0.92;
              headstock.position.set(0.68, 0.40, 0.008);
              const strings = new THREE.BufferGeometry();
              const paths: number[] = [];
              for (let i = 0; i < 4; i++) {
                const spread = (i - 1.5) * 0.0085;
                paths.push(-0.17 - spread * 0.56, -0.10 + spread * 0.83, 0.039,
                  0.66 - spread * 0.56, 0.39 + spread * 0.83, 0.039);
              }
              strings.setAttribute("position", new THREE.Float32BufferAttribute(paths, 3));
              bassG.add(bodyMain, upperHorn, lowerHorn, pickguard, pickup1, pickup2, bridge, neck, headstock,
                new THREE.LineSegments(strings, new THREE.LineBasicMaterial({ color: 0xd1d5db })));
            } else {
              // Exact same sunburst double-bout 6-string Acoustic Guitar as the player's `guitar_play`!
              const bodyLower = new THREE.Mesh(
                new THREE.CylinderGeometry(0.18, 0.19, 0.08, 22),
                new THREE.MeshPhysicalMaterial({ color: 0xd97706, roughness: 0.18, clearcoat: 0.9 }),
              );
              bodyLower.rotation.x = Math.PI / 2;
              bodyLower.scale.set(0.92, 1.0, 1.08);
              bodyLower.position.set(-0.08, -0.06, 0.0);
              const bodyUpper = new THREE.Mesh(
                new THREE.CylinderGeometry(0.135, 0.14, 0.08, 20),
                new THREE.MeshPhysicalMaterial({ color: 0xb45309, roughness: 0.22, clearcoat: 0.85 }),
              );
              bodyUpper.rotation.x = Math.PI / 2;
              bodyUpper.position.set(0.06, 0.04, 0.0);
              const hole = new THREE.Mesh(new THREE.CircleGeometry(0.052, 18), new THREE.MeshBasicMaterial({ color: 0x0f172a }));
              hole.position.set(-0.02, -0.01, 0.044);
              const neck = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.58, 0.024), new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.5 }));
              neck.rotation.z = -0.92;
              neck.position.set(0.32, 0.18, 0.01);
              const headstock = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.12, 0.024), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 }));
              headstock.rotation.z = -0.92;
              headstock.position.set(0.56, 0.33, 0.01);
              const strings = new THREE.BufferGeometry();
              const paths: number[] = [];
              for (let i = 0; i < 6; i++) {
                const spread = (i - 2.5) * 0.005;
                paths.push(-0.153 - spread * 0.56, -0.102 + spread * 0.83, 0.049,
                  0.55 - spread * 0.56, 0.35 + spread * 0.83, 0.049);
              }
              strings.setAttribute("position", new THREE.Float32BufferAttribute(paths, 3));
              bassG.add(bodyLower, bodyUpper, hole, neck, headstock,
                new THREE.LineSegments(strings, new THREE.LineBasicMaterial({ color: 0xa59a83 })));
            }
            const invSc = 1 / Math.max(0.001, mateSc);
            bassG.scale.setScalar(invSc);
            bassG.position.set(-0.08 * invSc, mateFootMinY + 1.03 * invSc, 0.28 * invSc);
            mate.add(bassG);
          }
          concertGroup.add(mate);
          if (bd.role === "drums") seatConcertDrummer(mate);
          concertBandmates.push({ role: bd.role, group: mate, instrument, sticks });
        }
      }).catch(() => {});
    } else if (kind === "scuba_diving") {
      // Load real Blender-sculpted Draco PBR marine GLBs across the expansive 42m coral reef sanctuary!
      placeGlb("./models/world/marine/coral_reef_cluster.glb", scubaGroup, [
        { x: -4.8, y: 0.0, z: -4.2, h: 1.95, ry: 0.4 },
        { x: 4.6, y: 0.0, z: -4.8, h: 2.15, ry: 1.8 },
        { x: -1.4, y: 0.0, z: -10.5, h: 2.40, ry: 2.9 },
        { x: 6.2, y: 0.0, z: 2.4, h: 1.85, ry: 0.9 },
        { x: -6.4, y: 0.0, z: 3.2, h: 1.90, ry: 4.1 },
        { x: 11.5, y: 0.0, z: -8.5, h: 2.55, ry: 5.2 },
        { x: -12.5, y: 0.0, z: -9.2, h: 2.65, ry: 1.2 },
        { x: 13.0, y: 0.0, z: 6.5, h: 2.35, ry: 3.5 },
        { x: -11.8, y: 0.0, z: 9.8, h: 2.45, ry: 2.1 },
        { x: 2.5, y: 0.0, z: 12.2, h: 2.20, ry: 4.8 },
        { x: -18.5, y: 0.0, z: -1.5, h: 2.80, ry: 0.7 },
        { x: 19.0, y: 0.0, z: -2.0, h: 2.75, ry: 3.9 },
        { x: -8.5, y: 0.0, z: -18.0, h: 2.90, ry: 2.4 },
        { x: 9.5, y: 0.0, z: -17.5, h: 2.85, ry: 5.5 },
      ], true);
      // Attach ruffled swaying kelp forest fronds onto kelpFronds anchors
      void loader.loadAsync("./models/world/marine/kelp_forest_frond.glb").then((gltf) => {
        if (disposed) return;
        const box = new THREE.Box3().setFromObject(gltf.scene);
        const rawH = Math.max(0.2, box.max.y - box.min.y);
        for (let i = 0; i < kelpFronds.length; i++) {
          const clone = cloneSkinned(gltf.scene) as THREE.Group;
          const sc = (kelpLayout[i]?.h ?? 3.5) / rawH;
          clone.scale.setScalar(sc);
          clone.position.y = -box.min.y * sc;
          clone.traverse((n) => {
            if (n instanceof THREE.Mesh) { n.castShadow = false; n.receiveShadow = true; }
          });
          kelpFronds[i]!.add(clone);
        }
      }).catch(() => {});
      // Attach sculpted Green Sea Turtles onto seaTurtle & seaTurtle2
      void loader.loadAsync("./models/world/marine/sea_turtle_hd.glb").then((gltf) => {
        if (disposed) return;
        const box = new THREE.Box3().setFromObject(gltf.scene);
        const rawW = Math.max(0.2, box.max.z - box.min.z);
        for (const [grp, targetLen] of [[seaTurtle, 1.45], [seaTurtle2, 1.20]] as const) {
          const clone = cloneSkinned(gltf.scene) as THREE.Group;
          clone.scale.setScalar(targetLen / rawW);
          clone.traverse((n) => {
            if (n instanceof THREE.Mesh) { n.castShadow = false; n.receiveShadow = true; }
          });
          grp.add(clone);
        }
      }).catch(() => {});
      // Attach the reef shells used by the pearl and conch interactions.
      void loader.loadAsync("./models/world/marine/giant-clam.glb").then((gltf) => {
        if (disposed) return;
        const box = new THREE.Box3().setFromObject(gltf.scene);
        const rawH = Math.max(0.1, box.max.y - box.min.y);
        for (const item of reefClams.filter((c) => c.kind === "clam")) {
          const clone = cloneSkinned(gltf.scene) as THREE.Group;
          const sc = 0.92 / rawH;
          clone.scale.setScalar(sc);
          clone.position.y = -box.min.y * sc;
          clone.traverse((n) => {
            if (n instanceof THREE.Mesh) { n.castShadow = false; n.receiveShadow = true; }
          });
          item.group.add(clone);
        }
      }).catch(() => {});
      void loader.loadAsync("./models/world/marine/giant-triton-shell.glb").then((gltf) => {
        if (disposed) return;
        const box = new THREE.Box3().setFromObject(gltf.scene);
        const rawH = Math.max(0.1, box.max.y - box.min.y);
        for (const item of reefClams.filter((c) => c.kind === "conch")) {
          const clone = cloneSkinned(gltf.scene) as THREE.Group;
          const sc = 0.72 / rawH;
          clone.scale.setScalar(sc);
          clone.position.y = -box.min.y * sc;
          clone.traverse((n) => {
            if (n instanceof THREE.Mesh) { n.castShadow = false; n.receiveShadow = true; }
          });
          item.group.add(clone);
        }
      }).catch(() => {});
      // Attach the animated reef fish and seafloor wildlife.
      const attachPreyGlb = (url: string, kind: MarinePrey["kind"], targetSize: number) => {
        void loader.loadAsync(url).then((gltf) => {
          if (disposed) return;
          const box = new THREE.Box3().setFromObject(gltf.scene);
          const span = Math.max(0.1, Math.max(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z));
          const sc = targetSize / span;
          const targets = marinePrey.filter((p) => p.kind === kind);
          targets.forEach((prey, idx) => {
            const clone = cloneSkinned(gltf.scene) as THREE.Group;
            clone.scale.setScalar(sc);
            clone.position.y = kind === "lobster" || kind === "crab" ? -box.min.y * sc : 0;
            clone.traverse((n) => {
              if (n instanceof THREE.Mesh) {
                n.castShadow = false;
                n.receiveShadow = true;
                n.frustumCulled = false;
              }
            });
            prey.group.add(clone);
            if (gltf.animations && gltf.animations.length > 0) {
              const mx = new THREE.AnimationMixer(clone);
              const act = mx.clipAction(gltf.animations[0]!);
              act.time = idx * 0.45;
              act.play();
              outdoorMixers.push(mx);
            }
          });
        }).catch(() => {});
      };
      attachPreyGlb("./models/world/marine/giant-grouper.glb", "grouper", 0.96);
      attachPreyGlb("./models/world/marine/blue-tang-fish.glb", "fish", 0.68);
      attachPreyGlb("./models/world/marine/spiny-lobster.glb", "lobster", 1.15);
      attachPreyGlb("./models/world/marine/blue-crab.glb", "crab", 0.92);
      attachPreyGlb("./models/world/marine/blacktip-reef-shark.glb", "shark", 2.65);

      // Load Sunken Merchant Shipwreck hull into shipwreckGroup
      void loader.loadAsync("./models/world/marine/sunken_shipwreck.glb").then((gltf) => {
        if (disposed) return;
        const box = new THREE.Box3().setFromObject(gltf.scene);
        const rawH = Math.max(0.5, box.max.y - box.min.y);
        const sc = 4.9 / rawH;
        const clone = cloneSkinned(gltf.scene) as THREE.Group;
        clone.scale.setScalar(sc);
        clone.position.y = -box.min.y * sc - 0.18;
        clone.traverse((n) => {
          if (n instanceof THREE.Mesh) { n.castShadow = false; n.receiveShadow = true; n.frustumCulled = false; }
        });
        shipwreckGroup.add(clone);
      }).catch(() => {});

      // Load Sunken Treasure Chests beside the shipwreck
      void loader.loadAsync("./models/world/marine/sunken_treasure_chest.glb").then((gltf) => {
        if (disposed) return;
        const box = new THREE.Box3().setFromObject(gltf.scene);
        const rawH = Math.max(0.1, box.max.y - box.min.y);
        const sc = 0.95 / rawH;
        reefClams.filter((c) => c.kind === "chest").forEach((item, idx) => {
          const clone = cloneSkinned(gltf.scene) as THREE.Group;
          clone.scale.setScalar(sc);
          clone.position.y = -box.min.y * sc;
          clone.rotation.y = idx === 0 ? 0.65 : -1.1;
          clone.traverse((n) => {
            if (n instanceof THREE.Mesh) { n.castShadow = false; n.receiveShadow = true; }
          });
          item.group.add(clone);
        });
      }).catch(() => {});

      // Load Majestic Oceanic Manta Rays (3.6m & 3.1m wingspan)
      void loader.loadAsync("./models/world/marine/giant-manta-ray.glb").then((gltf) => {
        if (disposed) return;
        const box = new THREE.Box3().setFromObject(gltf.scene);
        const rawW = Math.max(0.2, box.max.x - box.min.x);
        for (const [grp, targetSpan] of [[mantaRay1, 3.6], [mantaRay2, 3.1]] as const) {
          const clone = cloneSkinned(gltf.scene) as THREE.Group;
          clone.scale.setScalar(targetSpan / rawW);
          clone.traverse((n) => {
            if (n instanceof THREE.Mesh) { n.castShadow = false; n.receiveShadow = true; n.frustumCulled = false; }
          });
          grp.add(clone);
          const clip = gltf.animations[0];
          if (clip) {
            const mixer = new THREE.AnimationMixer(clone);
            const action = mixer.clipAction(clip);
            action.time = grp === mantaRay1 ? 0 : clip.duration / 2;
            action.timeScale = 0.65;
            action.play();
            outdoorMixers.push(mixer);
          }
        }
      }).catch(() => {});

      // Load Moon Jellyfish Swarm
      void loader.loadAsync("./models/world/marine/moon-jellyfish.glb").then((gltf) => {
        if (disposed) return;
        const box = new THREE.Box3().setFromObject(gltf.scene);
        const rawH = Math.max(0.1, box.max.y - box.min.y);
        for (const jf of jellyfishSwarm) {
          const clone = cloneSkinned(gltf.scene) as THREE.Group;
          const sc = (0.95 * jf.scale) / rawH;
          clone.scale.setScalar(sc);
          clone.traverse((n) => {
            if (n instanceof THREE.Mesh) { n.castShadow = false; n.receiveShadow = false; }
          });
          jf.group.add(clone);
        }
      }).catch(() => {});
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
    camp.clear();
    clearPortableGoal();
    footballHold = 0;
    airplaneGroup.visible = false;
    if (mode === "none" && parkedHelicopter) {
      heliGroup.visible = true;
      heliGroup.position.set(parkedHelicopter.x, parkedHelicopter.y, parkedHelicopter.z);
      heliGroup.rotation.set(0, parkedHelicopter.yaw, 0, "YXZ");
    } else {
      heliGroup.visible = false;
    }
    evtolGroup.visible = false;
    droneGroup.visible = false;
    droneControllerGroup.visible = false;
    skateGroup.visible = false;
    rollerGroup.visible = false;
    surfGroup.visible = false;
    surfWaveGroup.visible = false;
    surfCurlWave.visible = false;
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
      if (nextMode === "wild_fishing" && !supportedRod.children.length) attachFishingRod(supportedRod);
      if (nextMode === "airplane" || nextMode === "helicopter" || nextMode === "drone") loadFlightVisual(nextMode);
      if (nextMode === "flying_car") loadFlightVisual("evtol");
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
      returnAnchor.x = origin.returnPoint?.x ?? origin.x;
      returnAnchor.z = origin.returnPoint?.z ?? origin.z;

      const gy = nextMode === "scuba_diving" ? scubaSeabedY : groundHeightAt(origin.x, origin.z);
      craftYaw = 0;
      craftSpeedMps = 0;
      helicopterVelocity.set(0, 0);
      helicopterClimbMps = 0;
      flightTurnRate = 0;
      flightPitch = 0;
      surfaceSlopePitch = 0;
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
        surfCurlWave.visible = false;
        surfWaveGroup.position.set(origin.x, gy, origin.z);
        spawnVfxBurst(origin.x, gy + 0.3, origin.z, 0x7dd3fc, 16, 5.5, 8, 0x06b6d4);
        lastEventText = "🛶 深圳湾皮划艇已下水！WASD 自由划行，空格双桨冲刺，F 激流回旋！";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }
      if (nextMode === "coastal_cycling") {
        craftAltOffset = 0.02;
        craftSpeedMps = 0;
        const startDeck = sampleLandDeck(origin.x, origin.z, origin.y ?? gy, gy);
        craftPos.set(origin.x, startDeck.y + 0.02, origin.z);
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
        const startDeck = sampleLandDeck(origin.x, origin.z, origin.y ?? gy, gy);
        craftPos.set(origin.x, startDeck.y + 0.01, origin.z);
        skateGroup.position.copy(craftPos);
        skateGroup.rotation.set(0, craftYaw, 0, "YXZ");
        lastEventText = "🛹 已踏上 3D 枫木长板！空格豚跳尖翻，F 极速冲刺火花！";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }
      if (nextMode === "roller_skates") {
        rollerGroup.visible = true;
        const startDeck = sampleLandDeck(origin.x, origin.z, origin.y ?? gy, gy);
        craftPos.set(origin.x, startDeck.y + 0.01, origin.z);
        rollerGroup.position.copy(craftPos);
        rollerGroup.rotation.set(0, craftYaw, 0, "YXZ");
        lastEventText = "🛼 已换上霓虹轮滑鞋！空格 360° 旋转，F 霓虹加速！";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }
      if (nextMode === "surfing") {
        surfGroup.visible = true;
        surfWaveGroup.visible = true;
        surfCurlWave.visible = true;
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
        camp.activate(courtAnchor);
        ensureOutdoorHdAssets("camping");
        spawnVfxBurst(origin.x, gy + 1.0, origin.z - 1.5, 0xf97316, 16, 4.5, -2.5, 0xf59e0b);
        lastEventText = "🏕️ 已抵达杨梅坑山海露营地！靠近帐篷或座椅按 E，空格添柴，F 放飞孔明灯！";
        return { spawnX: origin.x, spawnZ: origin.z + 3.2, toast: lastEventText };
      }
      if (nextMode === "wild_fishing") {
        fishGroup.visible = true;
        wildFishingLine.line.visible = false;
        const yaw = origin.yaw ?? 0;
        fishGroup.rotation.y = yaw;
        wfAimAngle = 0;
        wfCastPower = 0.48;
        wfKeepnetCount = 0;
        wfHasBait = false;
        wfAutoCastAfterBait = false;
        wfSetHookBaitVisible(false);
        wfHoldAction = false;
        wfPrevHoldAction = false;
        wfAimInput = 0;
        wfPendingReward = null;
        fishKeepnet.clearFish();
        wfResetToReady();
        bobber.position.set(0, wfWaterY(), -FISHING_CAST_DISTANCE);
        ensureOutdoorHdAssets("wild_fishing");
        lastEventText = "🎣 按 B 先挂鱼饵，A/D 自由瞄准落点，按住空格蓄力抛竿，F 打窝诱鱼！";
        return { spawnX: origin.x + Math.sin(yaw) * 1.45, spawnZ: origin.z + Math.cos(yaw) * 1.45, toast: lastEventText };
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
        huntCharging = false;
        huntWasHolding = false;
        huntHoldDraw = false;
        huntAimingActive = false;
        huntCharge = 0;
        huntAimPitch = 0.06;
        huntLockedName = "";
        huntLockedDist = 0;
        huntPendingReward = null;
        for (const a of huntArrows) {
          a.state = "idle";
          a.mesh.visible = false;
          a.stuckTarget = null;
          if (a.mesh.parent !== huntGroup) huntGroup.add(a.mesh);
        }
        for (let i = 0; i < huntAnimals.length; i++) {
          const animal = huntAnimals[i]!;
          animal.hp = animal.maxHp;
          animal.deadTimer = 0;
          animal.aiState = i % 2 === 0 ? "wander" : "idle";
          animal.stateTimer = 1.6 + (i % 4) * 1.0;
          animal.stamina = 1;
          animal.velX = 0;
          animal.velZ = 0;
          animal.waypointX = animal.homeX + Math.cos(i * 1.9) * 10;
          animal.waypointZ = animal.homeZ + Math.sin(i * 1.9) * 10;
          animal.group.visible = true;
          animal.group.rotation.set(0, animal.heading, 0);
          animal.group.position.set(animal.homeX, huntSlopeY(animal.homeX, animal.homeZ), animal.homeZ);
          setHuntAnimalAnim(animal, "idle");
        }
        for (let i = 0; i < preyTargets.length; i++) {
          const pg = preyTargets[i]!;
          const tx = i === 0 ? -4.2 : i === 1 ? 0 : 4.2;
          const tz = i === 1 ? -14.5 : -12.0;
          pg.position.set(tx, huntSlopeY(tx, tz), tz);
        }
        ensureOutdoorHdAssets("hunting");
        lastEventText = "🏹 已进入山林狩猎场！右键瞄准、左键/空格蓄力松手放箭，WASD 自由追逐山林野狼、赤狐与梅花鹿，F 开鹰眼！";
        return { spawnX: origin.x, spawnZ: origin.z + 3.2, toast: lastEventText };
      }
      if (nextMode === "beach_concert") {
        concertGroup.visible = true;
        concertPlayer.setPlayerRole("vocal_guitar");
        ensureOutdoorHdAssets("beach_concert");
        spawnVfxBurst(origin.x, gy + 2.5, origin.z - 4.0, 0xec4899, 20, 6, 3, 0xa855f7);
        lastEventText = "🎸 已登上篝火音乐节舞台 C 位！身后全编制乐队已就位，可随时切换角色（主唱/鼓手/贝斯/键盘）！";
        return { spawnX: origin.x, spawnZ: origin.z - 2.15, toast: lastEventText };
      }
      scubaGroup.visible = true;
      ensureOutdoorHdAssets("scuba_diving");
      scubaYaw = (origin.yaw ?? 0) + Math.PI;
      scubaOffset.set(0, 0);
      scubaVelocity.set(0, 0, 0);
      scubaDepth = -2.1;
      scubaGrounded = false;
      scubaLandingRequested = false;
      scubaRoll = 0;
      scubaTrim = 0.72;
      scubaStrafe = 0;
      spearState = "ready";
      spearCaughtPrey = null;
      spearLockedPrey = null;
      spearLockedLabel = "";
      spearProjectile.visible = false;
      spearTetherLine.visible = false;
      scubaOxygen = 100;
      scubaDashTimer = 0;
      attackingShark = null;
      sharkAttackPath.visible = false;
      sharkWarningTime = 0;
      sharkChargeDistance = 0;
      sharkCooldown = 3.5;
      sharkDodges = 0;
      scubaEmergencyAscent = false;
      scubaGrouperCaught = 0;
      scubaFishCaught = 0;
      scubaLobsterCaught = 0;
      scubaCrabCaught = 0;
      scubaPearlsFound = 0;
      scubaPendingReward = null;
      for (const p of marinePrey) {
        p.alive = true;
        p.respawnTimer = 0;
        p.fleeTimer = 0;
        p.group.visible = true;
      }
      for (const c of reefClams) {
        c.harvested = false;
        c.respawnTimer = 0;
        c.group.scale.setScalar(1);
      }
      reefSwimCenter.set(Math.sin(scubaYaw) * 4.4, Math.cos(scubaYaw) * 4.4);
      spawnVfxBurst(origin.x, gy + 1.2, origin.z - 2.0, 0x38bdf8, 20, 4.5, -2.5, 0x06b6d4);
      lastEventText = "🔱 已潜入大鹏珊瑚礁渔场！WASD 潜游，R/C 上浮下潜，空格「发射鱼叉」捕鱼虾，F「冲刺/采珠/拍海龟」！";
      return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
    },

    interactAtCamp(x, z) {
      return mode === "camping" ? campsiteInteraction(courtAnchor, x, z) : null;
    },

    getCampView(x, z, yaw) {
      return mode === "camping" ? campsiteView(courtAnchor, x, z, yaw) : null;
    },

    toggleCampTentZipper(force) {
      if (mode !== "camping") return false;
      return camp.toggleZipper(force);
    },

    isCampTentZipped() {
      return mode === "camping" ? camp.isZipped() : false;
    },

    setCampBedCovered(covered) {
      if (mode !== "camping") return false;
      return camp.setBedCovered(covered);
    },

    getCampBedPose() {
      return mode === "camping" ? campsiteBedPose(courtAnchor) : null;
    },
    serveCampFood(item: { foodId: string; label: string; energy: number; mood: number }) {
      if (mode !== "camping") return { ok: false, toast: "" };
      const placed = camp.serveFoodOnTable(item.foodId, item.label, item.energy, item.mood);
      if (!placed) {
        return { ok: false, toast: "🍽️ 露营餐桌已摆满 6 份美食，先坐下吃掉一份再点单吧！" };
      }
      playSportActionSfx("campfire");
      spawnVfxBurst(courtAnchor.x + 3.35, courtAnchor.y + 1.05, courtAnchor.z - 1.15, 0xf97316, 14, 2.2, 2.0, 0xfef08a);
      lastEventText = `🍽️ 「${item.label}」已烤好装盘端上露营餐桌！点击餐桌上的美食即可坐下享用。`;
      return { ok: true, toast: lastEventText };
    },
    consumeCampFood(slotIdx?: number) {
      if (mode !== "camping") return { ok: false, toast: "" };
      const eaten = camp.consumeFoodFromTable(slotIdx);
      if (!eaten) {
        return { ok: false, toast: "🍽️ 餐桌上已经吃光啦！点开「🍖 烧烤点单」再买几份吧！" };
      }
      campEatPose =
        eaten.foodId === "steak" ? "camp_eat_steak"
          : eaten.foodId === "oyster" ? "camp_eat_oyster"
            : eaten.foodId === "wings" ? "camp_eat_wing"
              : eaten.foodId === "corn" ? "camp_eat_corn"
                : eaten.foodId === "beer" ? "camp_drink_beer"
                  : "camp_eat";
      campEatTimer = CAMP_EAT_DUR;
      score += 25;
      lastEventText = eaten.foodId === "beer"
        ? `🍺 端起桌上的一杯「${eaten.label}」仰头畅饮！桌面已少一杯（精力 +${eaten.energy}，心情 +${eaten.mood}）`
        : `😋 拿起桌上的「${eaten.label}」大口享用！已吃完这一盘（精力 +${eaten.energy}，心情 +${eaten.mood}）`;
      return { ok: true, label: eaten.label, energy: eaten.energy, mood: eaten.mood, toast: lastEventText };
    },
    eatCampFood(itemName: string, foodId = "lamb") {
      if (mode !== "camping") return { toast: "" };
      camp.serveFoodOnTable(foodId, itemName, 18, 10);
      const res = this.consumeCampFood?.();
      return { toast: res?.toast ?? `😋 正在品尝「${itemName}」！` };
    },

    nearestActivitySeat(x, z, maxDist = 5.5) {
      if (mode === "camping") return nearestCampChair(courtAnchor, x, z, maxDist);
      if (mode === "wild_fishing") {
        const stoolWorld = new THREE.Vector3(0.98, 0.08, 1.45);
        fishGroup.localToWorld(stoolWorld);
        if (Math.hypot(x - stoolWorld.x, z - stoolWorld.z) <= maxDist) {
          const yaw = fishGroup.rotation.y + Math.PI;
          return {
            x: stoolWorld.x,
            z: stoolWorld.z,
            floorY: courtAnchor.y + 0.08,
            seatY: courtAnchor.y + 0.46,
            yaw,
            exitX: stoolWorld.x - Math.sin(yaw) * 0.55,
            exitZ: stoolWorld.z - Math.cos(yaw) * 0.55,
          };
        }
      }
      return null;
    },

    setWildFishingControl(ctrl) {
      if (mode !== "wild_fishing") return;
      if (ctrl.aimDir !== undefined) wfAimInput = ctrl.aimDir;
      if (ctrl.holdAction !== undefined) wfHoldAction = ctrl.holdAction;
      if (ctrl.toggleRodStand && (wfPhase === "waiting" || wfPhase === "nibble")) {
        wfRodOnStand = !wfRodOnStand;
        lastEventText = wfRodOnStand ? "🪜 鱼竿已架在炮台支架上，轻松守漂等黑漂！" : "🎣 已手持鱼竿准备刺鱼！";
      }
      if (ctrl.triggerBait && wfPhase === "ready") {
        wfStartBaiting(false);
      }
    },

    setHuntingControl(ctrl) {
      if (mode !== "hunting") return;
      if (ctrl.aimPitchDir !== undefined) huntAimPitchDir = ctrl.aimPitchDir;
      if (ctrl.holdDraw !== undefined) huntHoldDraw = ctrl.holdDraw;
      if (ctrl.aiming !== undefined) huntAimingActive = ctrl.aiming;
      if (ctrl.aimOrigin && ctrl.aimDir) {
        huntCamRayOrigin.set(ctrl.aimOrigin.x, ctrl.aimOrigin.y, ctrl.aimOrigin.z);
        huntCamRayDir.set(ctrl.aimDir.x, ctrl.aimDir.y, ctrl.aimDir.z).normalize();
        huntHasCameraRay = true;
        huntAimPitch = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(huntCamRayDir.y, -0.7, 0.7)), -0.55, 0.65);
      }
    },

    clipScubaCamera(target, view) {
      if (mode !== "scuba_diving" || reefRocks.length === 0) return;
      reefCameraRay.origin.copy(target).sub(courtAnchor);
      reefCameraRay.direction.subVectors(view, target).normalize();
      const desired = view.distanceTo(target);
      let distance = desired;
      for (const rock of reefRocks) {
        reefCameraBox.copy(rock).expandByScalar(0.17);
        if (reefCameraBox.containsPoint(reefCameraRay.origin)) continue;
        if (!reefCameraRay.intersectBox(reefCameraBox, reefCameraHit)) continue;
        const hit = reefCameraHit.distanceTo(reefCameraRay.origin);
        if (hit < distance) distance = Math.max(0.43, hit - 0.23);
      }
      if (distance < desired) view.copy(target).addScaledVector(reefCameraRay.direction, distance);
    },

    requestScubaLanding() {
      if (mode === "scuba_diving" && !scubaGrounded) scubaLandingRequested = true;
    },

    playGuitarNote,

    updateFishingLine(actor) {
      if (mode !== "wild_fishing") return;
      fishingActor = actor;
      const showLine = Boolean(actor) && wfPhase !== "ready" && wfPhase !== "charging" && wfPhase !== "keepnet" && wfPhase !== "baiting";
      wildFishingLine.line.visible = showLine;
      supportedRod.visible = wfRodOnStand && showLine;
      if (!actor || !showLine) return;
      if (supportedRod.visible) updateFishingRod(supportedRod, 1, 0);
      let rodTip = actor.userData._cachedRodTip as THREE.Object3D | undefined;
      let root = rodTip;
      while (root?.parent && root !== actor) root = root.parent;
      if (root !== actor) {
        rodTip = actor.getObjectByName("sports-fishing-rod-tip") ?? undefined;
        actor.userData._cachedRodTip = rodTip;
      }
      if (supportedRod.visible) rodTip = supportedRod.getObjectByName("sports-fishing-rod-tip") ?? rodTip;
      if (!rodTip) {
        wildFishingLine.line.visible = false;
        return;
      }
      const end = wildFish.visible ? wildFish.position : bobber.position;
      fishGroup.worldToLocal(rodTip.getWorldPosition(wildRodTip));
      wildFishingLine.line.visible = wildRodTip.distanceToSquared(end) < 160;
      const sag = wfPhase === "fighting" ? 0.02 : wfPhase === "bite" ? 0.04 : 0.20;
      wildFishingLine.setEndpoints(wildRodTip.x, wildRodTip.y, wildRodTip.z, end.x, end.y + (wildFish.visible ? 0.05 : 0.18), end.z, sag);
    },

    stop() {
      if (mode === "none") return null;
      const prev = mode;
      mode = "none";
      droneCameraActive = false;
      droneRthActive = false;
      concertPlayer.stop();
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
      if (prev === "helicopter") {
        const landedOnRoof = helicopterRoofContact !== undefined;
        const landedOnGround = craftAltOffset <= 0.65;
        if (landedOnRoof || landedOnGround) {
          const floorY = helicopterRoofContact ?? groundHeightAt(landX, landZ);
          parkedHelicopter = {
            x: landX,
            y: craftPos.y,
            z: landZ,
            yaw: craftYaw,
            roofY: landedOnRoof ? helicopterRoofContact : undefined,
          };
          heliGroup.visible = true;
          heliGroup.position.set(parkedHelicopter.x, parkedHelicopter.y, parkedHelicopter.z);
          heliGroup.rotation.set(0, parkedHelicopter.yaw, 0, "YXZ");
          if (landedOnRoof && helicopterRoofContact !== undefined) {
            ensureParkedHeliRoofSlab(landX, helicopterRoofContact, landZ);
          }
          // Step cleanly beside the cabin door when disembarking
          const exitX = landX + Math.cos(craftYaw) * 2.8;
          const exitZ = landZ - Math.sin(craftYaw) * 2.8;
          return {
            returnX: exitX,
            returnZ: exitZ,
            landedAtFlightPos: true,
            returnFloorY: landedOnRoof ? helicopterRoofContact : floorY,
            toast: landedOnRoof
              ? `🚁 直升机已停稳在 ${Math.round(floorY)}m 楼顶！你可以自由在天台走动，走近机身按 E 可重新上机起飞！`
              : `🚁 直升机已停稳！你可以自由下机走动，走近机身按 E 可重新登机起飞！`,
          };
        }
      }
      return {
        returnX: landX,
        returnZ: landZ,
        landedAtFlightPos: keepCurrentPos,
        returnFloorY: prev === "helicopter"
          ? helicopterRoofContact
          : (keepCurrentPos && Number.isFinite(craftPos.y) && craftPos.y > groundHeightAt(landX, landZ) + 0.35 ? craftPos.y : undefined),
        toast: pilotedAir
          ? `🛬 已安全降落并结束「${label}」${score > 0 ? `（本次得分 ${score}）` : ""}！`
          : `✅ 已结束「${label}」${score > 0 ? `（本次得分 ${score}）` : ""}，回到街头！`,
      };
    },

    disembarkHelicopter() {
      if (mode !== "helicopter") return null;
      const onRoof = helicopterRoofContact !== undefined;
      const onGround = craftAltOffset <= 1.2;
      if (!onRoof && !onGround) {
        return null;
      }
      const res = this.stop();
      return res ? { returnX: res.returnX, returnZ: res.returnZ, returnFloorY: res.returnFloorY, toast: res.toast } : null;
    },

    boardParkedHelicopter() {
      if (!parkedHelicopter) return null;
      const p = parkedHelicopter;
      parkedHelicopter = null;
      clearParkedHeliRoofCollider();
      hideAllVisuals();
      mode = "helicopter";
      const gy = groundHeightAt(p.x, p.z);
      craftPos.set(p.x, p.y, p.z);
      craftYaw = p.yaw;
      craftAltOffset = Math.max(0.1, p.y - gy);
      helicopterCeiling = Math.max(220, craftAltOffset + 80);
      helicopterVelocity.set(0, 0);
      helicopterClimbMps = 0;
      helicopterRoofContact = p.roofY;
      craftSpeedMps = 0;
      flightPitch = 0;
      surfaceSlopePitch = 0;
      flightRoll = 0;
      heliGroup.visible = true;
      heliGroup.position.copy(craftPos);
      heliGroup.rotation.set(0, craftYaw, 0, "YXZ");
      loadFlightVisual("helicopter");
      spawnVfxBurst(craftPos.x, craftPos.y + 1.5, craftPos.z, 0xef4444, 14, 5, 1.5, 0xfacc15);
      lastEventText = "🚁 已重新登上直升机！按空格拉升起飞，WASD 悬停平移，C 下降降落！";
      return { spawnX: p.x, spawnZ: p.z, toast: lastEventText };
    },

    isNearParkedHelicopter(x: number, y: number, z: number, maxDist = 6.0) {
      if (mode !== "none" || !parkedHelicopter) return false;
      const dx = x - parkedHelicopter.x;
      const dy = y - (parkedHelicopter.roofY ?? parkedHelicopter.y);
      const dz = z - parkedHelicopter.z;
      return dx * dx + dz * dz <= maxDist * maxDist && Math.abs(dy) <= 4.5;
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

    getFlyingCarDriverContacts() {
      return mode === "flying_car" && evtolDriverContacts ? sampleRideContacts(evtolDriverContacts, true) : null;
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
        const st = concertPlayer.getState();
        if (!st.playing) {
          const song = concertPlayer.play(st.currentSongId);
          spawnVfxBurst(courtAnchor.x, courtAnchor.y + 2.8, courtAnchor.z - 4.5, 0xec4899, 24, 6.5, 2.5, 0xa855f7);
          return { toast: `🎸 开始完整演奏《${song.title}》！+¥30（可在上方歌单随时切歌）`, scored: true, rewardYuan: 30, rewardMood: 15 };
        }
        playSportActionSfx("guitar_chord");
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 2.8, courtAnchor.z - 4.5, 0xec4899, 24, 6.5, 2.5, 0xa855f7);
        return { toast: `🎸 热情加花扫弦 +¥30！继续完整演奏中（按 1–8 可叠加即兴音符）`, scored: true, rewardYuan: 30, rewardMood: 15 };
      }
      if (mode === "scuba_diving") {
        if (spearState !== "ready") {
          return { toast: "🔱 正在回收鱼叉拉鱼中，稍等半秒..." };
        }
        sportsActionDuration = 0.42;
        sportsActionTimer = sportsActionDuration;
        const diverYLocal = scubaDepth - scubaSeabedY;
        const sinY = Math.sin(scubaYaw), cosY = Math.cos(scubaYaw);
        // Start spear cleanly at front-right speargun muzzle (never inside diver's back or hips!)
        spearOriginLocal.set(
          scubaOffset.x + sinY * 1.48 - cosY * 0.34,
          diverYLocal + 1.08,
          scubaOffset.y + cosY * 1.48 + sinY * 0.34,
        );
        spearPos.copy(spearOriginLocal);
        if (spearLockedPrey && spearLockedPrey.alive) {
          spearVel.copy(spearLockedPrey.group.position).sub(spearPos).normalize().multiplyScalar(17.5);
        } else {
          spearVel.set(sinY, -0.10, cosY).normalize().multiplyScalar(17.5);
        }
        spearState = "flying";
        spearFlightDist = 0;
        spearCaughtPrey = null;
        spearProjectile.position.copy(spearPos);
        spearProjectile.lookAt(
          courtAnchor.x + spearPos.x + spearVel.x,
          courtAnchor.y + spearPos.y + spearVel.y,
          courtAnchor.z + spearPos.z + spearVel.z,
        );
        spearProjectile.visible = true;
        spearTetherLine.visible = true;
        playSportActionSfx("splash");
        spawnVfxBurst(courtAnchor.x + spearPos.x, courtAnchor.y + spearPos.y, courtAnchor.z + spearPos.z, 0xe0f2fe, 14, 4.0, -2.0, 0x38bdf8);
        return { toast: spearLockedPrey ? `🔱 鱼叉出膛！直刺锁定的【${spearLockedPrey.name}】！` : "🔱 鱼叉呼啸射出！气泡尾迹划破珊瑚礁！" };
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
        if (wfPhase === "ready" || wfPhase === "charging") {
          wfLaunchCast(wfCastPower);
          return { toast: lastEventText, scored: true };
        }
        if (wfPhase === "waiting") {
          // Early retrieve -> pull line back to re-cast
          wfResetToReady();
          lastEventText = "🎣 已收回鱼线，A/D 调整角度后重新蓄力抛竿！";
          return { toast: lastEventText };
        }
        if (wfPhase === "nibble" || wfPhase === "bite") {
          // Hook set! Transition into active fish-fighting (遛鱼)!
          const isBite = wfPhase === "bite";
          const rare = baitBonus || (isBite && Math.random() < 0.42);
          baitBonus = false;
          wfSpecies = wfPickSpecies(rare);
          wildFishRig.bodyMat.color.setHex(wfSpecies.color);
          wfPhase = "fighting";
          wfPhaseT = 0;
          wfRodOnStand = false;
          wfFightProgress = isBite ? 24 : 14;
          wfLineTension = 32;
          wfFishSurging = false;
          wfSurgeTimer = 1.2 + Math.random() * 1.1;
          wildFish.visible = true;
          wildFish.position.set(bobber.position.x, wfWaterY() - 0.16, bobber.position.z);
          bobber.visible = false;
          sportsActionDuration = 0.55;
          sportsActionTimer = sportsActionDuration;
          playSportActionSfx("splash");
          fishGroup.localToWorld(fishingSplash.copy(wildFish.position));
          spawnVfxBurst(fishingSplash.x, fishingSplash.y + 0.12, fishingSplash.z, 0x7dd3fc, 22, 6.2, 8.5, 0x38bdf8);
          lastEventText = `⚡ 刺鱼中钩！是「${wfSpecies.name}」！按住/连按空格收线遛鱼，红灯发力时注意松手卸力！`;
          return { toast: lastEventText, scored: true };
        }
        if (wfPhase === "fighting") {
          // Tap Space also gives a crisp reel pump during fighting
          wfReelPulse = 0.24;
          wfFightProgress = Math.min(100, wfFightProgress + (wfFishSurging ? 6 : 12));
          wfLineTension = Math.min(100, wfLineTension + (wfFishSurging ? 18 : 9));
          playSportActionSfx("splash");
          return { toast: `🎣 收线遛鱼中（进度 ${Math.round(wfFightProgress)}% · 张力 ${Math.round(wfLineTension)}%）` };
        }
        return { toast: lastEventText };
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
        // Quick-tap Space fires a 68% power snap-shot; holding Space charges smoothly 0->100%!
        if (!huntCharging) {
          huntFireArrow(0.68, null, { x: courtAnchor.x, z: courtAnchor.z + 3.2 });
          lastEventText = "🏹 嗖！箭矢破空而出！（按住空格蓄力满弓威力更大、射程更远）";
        }
        return { toast: lastEventText };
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
        // Realistic jump-shot squaring: auto-align shoulders to the hoop within a generous 78° front arc;
        // only true off-angle/backward shots or tight defender contests miss!
        const lateralMiss = absErrDeg <= 78 ? 0 : Math.sign(angleErr) * Math.min(2.2, (absErrDeg - 72) * 0.04);
        const contestMiss = contested && Math.random() < 0.35 ? (Math.random() < 0.5 ? -0.45 : 0.45) : 0;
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
        pendingBallEventToast = absErrDeg > 78
          ? `🏀 背筐朝向偏了 ${Math.round(absErrDeg)}° 投偏了！请朝篮筐方向再起跳（得分 ${score}）`
          : `🏀 防守贴脸干扰弹筐打铁！用 A/D 晃开对手再投（得分 ${score}）`;
        return { toast: absErrDeg > 78 ? "🏀 背对篮筐，球偏了出去…" : "🏀 防守扑防干扰，球砸向篮筐…" };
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
        const diverLocal = new THREE.Vector3(scubaOffset.x, scubaDepth - scubaSeabedY, scubaOffset.y);
        if (attackingShark?.alive) {
          scubaDashTimer = 1.45;
          playSportActionSfx("splash");
          return { toast: "🫧 脚蹼冲刺！配合 A/D 横游，避开鲨鱼的冲刺路线。" };
        }
        // 1. Check nearby Giant Pearl Clam, Spiral Sea Conch, or Sunken Shipwreck Treasure Chest (within 4.8m!)
        const nearItem = reefClams.find((c) => !c.harvested && c.pos.distanceTo(diverLocal) < 4.8);
        if (nearItem) {
          nearItem.harvested = true;
          nearItem.respawnTimer = nearItem.kind === "chest" ? 35 : 20;
          nearItem.beacon.visible = false;
          nearItem.group.scale.setScalar(0.80);
          scubaPearlsFound += 1;
          score += nearItem.kind === "chest" ? 130 : nearItem.kind === "clam" ? 75 : 55;
          combo += 1;
          playSportActionSfx("splash");
          spawnVfxBurst(
            courtAnchor.x + nearItem.pos.x,
            courtAnchor.y + nearItem.pos.y + 0.55,
            courtAnchor.z + nearItem.pos.z,
            nearItem.kind === "chest" ? 0xf59e0b : 0xfef08a,
            nearItem.kind === "chest" ? 34 : 24,
            5.8,
            -2.0,
            nearItem.kind === "chest" ? 0xfef08a : 0x38bdf8,
          );
          return {
            toast: nearItem.kind === "chest"
              ? `💰 开启沉船遗迹【${nearItem.name}】！打捞古董金币 +¥${nearItem.yuan}（累计宝藏 ${scubaPearlsFound}）`
              : nearItem.kind === "clam"
                ? `🦪 采获大鹏深海【${nearItem.name}】夜明珠！+¥${nearItem.yuan}（累计珍贝 ${scubaPearlsFound}）`
                : `🐚 拾取大鹏海底【${nearItem.name}】！+¥${nearItem.yuan}（累计珍贝 ${scubaPearlsFound}）`,
            scored: true,
            rewardYuan: nearItem.yuan,
            rewardMood: nearItem.kind === "chest" ? 24 : 18,
          };
        }
        // 2. Check nearby Oceanic Manta Ray or Green Sea Turtle for Wildlife Photography
        const mantaDist = Math.min(mantaRay1.position.distanceTo(diverLocal), mantaRay2.position.distanceTo(diverLocal));
        if (mantaDist < 6.5) {
          score += 95;
          combo += 1;
          const mPos = mantaRay1.position.distanceTo(diverLocal) < mantaRay2.position.distanceTo(diverLocal) ? mantaRay1.position : mantaRay2.position;
          spawnVfxBurst(courtAnchor.x + mPos.x, courtAnchor.y + mPos.y, courtAnchor.z + mPos.z, 0x38bdf8, 26, 5.5, -2.0, 0xfef08a);
          return { toast: `📸 抓拍深海巨型蝠鲼（魔鬼鱼）掠过沉船！获水下摄影金奖 +¥120！`, scored: true, rewardYuan: 120, rewardMood: 20 };
        }
        const turtleDist = Math.min(seaTurtle.position.distanceTo(diverLocal), seaTurtle2.position.distanceTo(diverLocal));
        if (turtleDist < 4.5) {
          score += 60;
          combo += 1;
          spawnVfxBurst(courtAnchor.x + seaTurtle.position.x, courtAnchor.y + seaTurtle.position.y, courtAnchor.z + seaTurtle.position.z, 0xfef08a, 22, 4.8, -2.2, 0x38bdf8);
          return { toast: `📸 抓拍大鹏绿海龟水下大片！获海洋生态摄影奖 +¥85！`, scored: true, rewardYuan: 85, rewardMood: 16 };
        }
        // 3. Otherwise trigger an Underwater Fin-Kick Dash boost!
        scubaDashTimer = 1.45;
        playSportActionSfx("splash");
        spawnVfxBurst(courtAnchor.x + diverLocal.x, courtAnchor.y + diverLocal.y + 0.5, courtAnchor.z + diverLocal.z, 0x7dd3fc, 20, 5.5, -2.8, 0xe0f2fe);
        return { toast: `🫧 脚蹼强力蹬水冲刺！潜泳加速中，贴近鱼群或砗磲贝更轻松！`, rewardMood: 6 };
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
        const ascend = input.ascend && !(mode === "flying_car" && pendingFlightVisuals.has("evtol"));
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
          if (ascend) craftAltOffset = Math.min(isPlane ? 280 : 220, craftAltOffset + (isPlane ? 34 : 22) * dt);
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
        // Sample walkable elevated bridge / pedestrian overpass / stair ramp decks via Rapier raycast
        // so skateboard, roller skates, cycling & skiing smoothly climb, pitch-align, and ride across overpasses!
        const terrainBelow = groundHeightAt(nextX, nextZ);
        let groundBelow = terrainBelow;
        let targetSlopePitch = 0;
        const isLandWheeled =
          mode === "skateboard" || mode === "roller_skates" || mode === "coastal_cycling" || mode === "skiing";
        if (isLandWheeled) {
          const deck = sampleLandDeck(nextX, nextZ, craftPos.y, terrainBelow);
          groundBelow = deck.y;
          if (deck.ny < 0.996 && trickLiftY <= 0.08) {
            targetSlopePitch = THREE.MathUtils.clamp(
              Math.atan2(forwardX * deck.nx + forwardZ * deck.nz, deck.ny),
              -0.58,
              0.58,
            );
          }
        }
        surfaceSlopePitch = THREE.MathUtils.damp(surfaceSlopePitch, targetSlopePitch, 11, dt);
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
            // Center above active bridge/ground deck so the swept sphere clears ramps while catching vertical walls/poles/railings
            const rayY = Math.max(craftPos.y, groundBelow) + sweepRadius + 0.42;
            const maxDist = travel + forwardPad;
            let bestHit: { toi: number; nx: number; nz: number } | null = null;
            droneNextPosition.set(craftPos.x, rayY, craftPos.z);
            droneTravelDirection.set(dirX, 0, dirZ);
            if (castSurfaceObstacleRay) {
              const hit = castSurfaceObstacleRay(droneNextPosition, droneTravelDirection, maxDist, sweepRadius);
              if (hit && hit.normal.y < 0.48) bestHit = { toi: hit.toi, nx: hit.normal.x, nz: hit.normal.z };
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
        helicopterRoofBelowM = undefined;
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
          let forwardHit = travel > 0.001
            ? castBuildingRay(
                droneNextPosition.set(craftPos.x, rayY, craftPos.z),
                droneTravelDirection.divideScalar(travel),
                travel + craftRadius,
              )
            : null;
          if (mode === "flying_car" && travel > 0.001 && forwardHit === null) {
            // The chassis and unfolded rotors can hit a wall beside the centre ray.
            const halfWidth = 0.95 + 1.85 * evtolArmDeploy;
            const sideX = Math.cos(craftYaw) * halfWidth;
            const sideZ = -Math.sin(craftYaw) * halfWidth;
            const roofY = craftPos.y + 1.15;
            const probeY = roofY + 0.45 * evtolArmDeploy;
            forwardHit = castBuildingRay(droneNextPosition.set(craftPos.x, roofY, craftPos.z),
              droneTravelDirection, travel + craftRadius)
              ?? castBuildingRay(droneNextPosition.set(craftPos.x, craftPos.y + 0.35, craftPos.z),
                droneTravelDirection, travel + craftRadius)
              ?? castBuildingRay(droneNextPosition.set(craftPos.x + sideX, probeY, craftPos.z + sideZ),
              droneTravelDirection, travel + craftRadius)
              ?? castBuildingRay(droneNextPosition.set(craftPos.x - sideX, probeY, craftPos.z - sideZ),
                droneTravelDirection, travel + craftRadius);
          }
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
              if (mode === "flying_car") {
                nextY = craftPos.y;
                craftAltOffset = Math.max(0, nextY - groundHeightAt(nextX, nextZ));
              }
            }
          }
          // Roof clearance & touchdown check: probe straight downward against Rapier + GBA Pro-Blocks + 100 Landmarks!
          // Probe from +18m above helicopter across center + nose + tail so fuselage/skids NEVER sink into rooftops!
          const probeTopY = isHelicopter ? Math.max(craftPos.y + 18, nextY + 18) : Math.max(nextY + 45, groundBelow + 180);
          const probeLen = Math.max(2, probeTopY - groundBelow);
          let roofDist = castBuildingRay(droneNextPosition.set(nextX, probeTopY, nextZ), down, probeLen);
          if (isHelicopter) {
            const hx = Math.sin(craftYaw);
            const hz = Math.cos(craftYaw);
            for (const off of [2.4, -2.8]) {
              const d = castBuildingRay(droneNextPosition.set(nextX + hx * off, probeTopY, nextZ + hz * off), down, probeLen);
              if (d !== null && (roofDist === null || d < roofDist)) roofDist = d;
            }
          }
          if (roofDist !== null) {
            const roofY = probeTopY - roofDist;
            if (isHelicopter && roofY > groundBelow + 1.5) {
              helicopterRoofBelowM = Math.max(0, Math.round((nextY - roofY) * 10) / 10);
            }
            const roofMargin = mode === "airplane" ? 8.5 : isHelicopter ? helicopterSkidOffset : 0.35;
            const aboveRoof = mode === "flying_car"
              ? craftPos.y >= roofY - 0.35
              : craftPos.y >= roofY - 12 || !evtolOnGround;
            if (nextY <= roofY + roofMargin + 0.08 && aboveRoof) {
              nextY = roofY + roofMargin;
              craftAltOffset = Math.max(craftAltOffset, nextY - groundHeightAt(nextX, nextZ));
              if (isHelicopter && helicopterClimbMps <= 0.15) {
                craftAltOffset = nextY - groundHeightAt(nextX, nextZ);
                helicopterCeiling = Math.max(helicopterCeiling, craftAltOffset + 80);
                helicopterClimbMps = 0;
                helicopterVelocity.multiplyScalar(Math.max(0, 1 - dt * 6));
                if (craftSpeedMps < 2.8) helicopterRoofContact = roofY;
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
          const airborne = craftAltOffset > 0.35 || ascend;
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
          for (let i = 0; i < hdEvtolRotors.length; i++) hdEvtolRotors[i]!.rotation.y += evSpin * (i % 2 === 0 ? 1 : -1);
          const evWheelSpin = (craftSpeedMps * dt) / 0.36;
          if (evtolOnGround) {
            for (let i = 0; i < evWheels.length; i++) evWheels[i]!.rotation.x += evWheelSpin;
          }
          evtolWheelRig?.update(evtolOnGround ? craftSpeedMps * dt : 0, evtolOnGround ? steer : 0, dt);
          for (const arm of loadedFlightVisuals.has("evtol") ? hdEvtolArms : evFoldArms) {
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
          skateGroup.rotation.set(
            surfaceSlopePitch + (trickTimer > 0 ? Math.sin(trickSpin) * 0.35 : 0),
            craftYaw + trickSpin,
            flightRoll,
            "YXZ",
          );
          const wheelRot = (craftSpeedMps * dt) / 0.055;
          for (let i = 0; i < skateWheels.length; i++) skateWheels[i]!.rotation.x += wheelRot;
        } else if (mode === "roller_skates") {
          rollerGroup.position.copy(craftPos);
          const glideSway = Math.abs(craftSpeedMps) > 0.5 ? Math.sin(elapsed * 5.2) * 0.11 : 0;
          rollerGroup.rotation.set(surfaceSlopePitch, craftYaw + trickSpin, flightRoll + glideSway, "YXZ");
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
          surfCurlWave.visible = true;
          surfCurlWave.position.y = -0.04 + Math.sin(elapsed * 2.4) * 0.12;
          surfFoamCrest.position.x = Math.sin(elapsed * 3.2) * 0.08;
          surfFoamCrest.position.y = Math.cos(elapsed * 3.2) * 0.06;
          wakeMat.opacity = Math.min(0.62, 0.24 + Math.abs(craftSpeedMps) * 0.03);
        } else if (mode === "skiing") {
          skiGroup.position.copy(craftPos);
          const carveSway = Math.abs(craftSpeedMps) > 0.6 ? Math.sin(elapsed * 4.4) * 0.12 : 0;
          skiGroup.rotation.set(surfaceSlopePitch, craftYaw + trickSpin, flightRoll + carveSway, "YXZ");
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
          bikeGroup.rotation.set(surfaceSlopePitch + pitchTilt, craftYaw, bankRoll, "YXZ");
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
        camp.update(elapsed);
      } else if (mode === "wild_fishing") {
        const waterY = wfWaterY();
        wfPhaseT += dt;

        // Free cast aiming (A/D or Left/Right) while ready or charging
        if ((wfPhase === "ready" || wfPhase === "charging") && wfAimInput !== 0) {
          wfAimAngle = THREE.MathUtils.clamp(wfAimAngle + wfAimInput * dt * 1.15, -0.78, 0.78);
        }
        // Hold-to-charge Space cast flow (auto-bait first if unbaited -> charge power -> release -> cast!)
        if (wfPhase === "ready" && wfHoldAction && !wfPrevHoldAction) {
          if (!wfHasBait) {
            wfStartBaiting(true);
          } else {
            wfPhase = "charging";
            wfPhaseT = 0;
            wfCastPower = 0.12;
            wfCastDir = 1;
          }
        } else if (wfPhase === "baiting") {
          // Show bobber+hook suspended in front of hands while player threads pink 3D shrimp bait onto hook!
          const t = Math.min(1, wfPhaseT / 0.92);
          bobber.visible = true;
          const rHand = actorGroup ? mixamoBone(actorGroup, "RightHand") : undefined;
          if (rHand) {
            rHand.getWorldPosition(_playerHandWorld);
            fishGroup.worldToLocal(wfHandLocal.copy(_playerHandWorld));
            bobber.position.set(wfHandLocal.x, wfHandLocal.y + 0.56, wfHandLocal.z - 0.08);
          } else {
            bobber.position.set(0.02, 1.52, 1.05);
          }
          if (t >= 0.48 && !wfHasBait) {
            wfHasBait = true;
            wfSetHookBaitVisible(true);
            fishGroup.localToWorld(fishingSplash.copy(bobber.position));
            spawnVfxBurst(fishingSplash.x, fishingSplash.y - 0.55, fishingSplash.z, 0xfb7185, 8, 1.8, 3, 0xfde047);
          }
          if (t >= 1) {
            bobber.visible = false;
            if (wfAutoCastAfterBait) {
              wfAutoCastAfterBait = false;
              if (wfHoldAction) {
                wfPhase = "charging";
                wfPhaseT = 0;
                wfCastPower = 0.15;
                wfCastDir = 1;
              } else {
                wfLaunchCast(wfCastPower);
              }
            } else {
              wfPhase = "ready";
              wfPhaseT = 0;
              lastEventText = "🪱 鲜活虾饵已挂钩！A/D 瞄准落点，按住空格蓄力抛竿！";
            }
          }
        } else if (wfPhase === "charging") {
          wfCastPower += wfCastDir * dt * 0.92;
          if (wfCastPower >= 1) { wfCastPower = 1; wfCastDir = -1; }
          if (wfCastPower <= 0.1) { wfCastPower = 0.1; wfCastDir = 1; }
          if (!wfHoldAction) {
            wfLaunchCast(wfCastPower);
          }
        }
        wfPrevHoldAction = wfHoldAction;

        // Update 3D water aim ring while ready/charging
        castAimRing.visible = wfPhase === "ready" || wfPhase === "charging";
        if (castAimRing.visible) {
          const dist = 2.6 + wfCastPower * 6.6;
          castAimRing.position.set(Math.sin(wfAimAngle) * dist, waterY + 0.03, -Math.cos(wfAimAngle) * dist);
          const pulse = 1 + Math.sin(elapsed * 6) * 0.08;
          castAimRing.scale.setScalar(pulse);
          (castAimRing.material as THREE.MeshBasicMaterial).color.setHex(wfPhase === "charging" ? 0xfacc15 : 0x38bdf8);
        }

        if (wfPhase === "casting") {
          const t = Math.min(1, wfPhaseT / 0.62);
          bobber.visible = true;
          bobber.position.set(
            THREE.MathUtils.lerp(wfCastStart.x, wfCastTarget.x, t),
            THREE.MathUtils.lerp(wfCastStart.y, wfCastTarget.y, t) + Math.sin(t * Math.PI) * 1.65,
            THREE.MathUtils.lerp(wfCastStart.z, wfCastTarget.z, t),
          );
          if (t >= 1) {
            wfPhase = "waiting";
            wfPhaseT = 0;
            wfWaitDuration = baitBonus ? 1.5 + Math.random() * 1.0 : 2.4 + Math.random() * 2.0;
            wfRodOnStand = supportedRod.children.length > 0;
            playSportActionSfx("splash");
            fishGroup.localToWorld(fishingSplash.copy(bobber.position));
            spawnVfxBurst(fishingSplash.x, fishingSplash.y + 0.06, fishingSplash.z, 0x7dd3fc, 12, 3.2, 6, 0x38bdf8);
          }
        } else if (wfPhase === "waiting") {
          bobber.visible = true;
          bobber.position.set(wfCastTarget.x, waterY + Math.sin(elapsed * 3.6) * 0.018, wfCastTarget.z);
          bobberRipple.visible = true;
          bobberRipple.position.set(bobber.position.x, waterY + 0.02, bobber.position.z);
          const rp = (elapsed * 0.6) % 1;
          bobberRipple.scale.setScalar(0.8 + rp * 1.2);
          (bobberRipple.material as THREE.MeshBasicMaterial).opacity = (1 - rp) * 0.35;
          if (wfPhaseT >= wfWaitDuration) {
            wfPhase = "nibble";
            wfPhaseT = 0;
            lastEventText = "👀 浮漂轻轻点动了！准备提竿...";
          }
        } else if (wfPhase === "nibble") {
          // 2 distinct realistic nibbles ("点漂") before the deep dunk ("黑漂")
          const dip = Math.max(0, Math.sin(wfPhaseT * 10.5)) * 0.065;
          bobber.position.set(wfCastTarget.x + Math.sin(wfPhaseT * 8) * 0.02, waterY - dip, wfCastTarget.z);
          bobberRipple.visible = true;
          bobberRipple.position.set(bobber.position.x, waterY + 0.02, bobber.position.z);
          const rp = (wfPhaseT * 1.8) % 1;
          bobberRipple.scale.setScalar(0.9 + rp * 2.2);
          (bobberRipple.material as THREE.MeshBasicMaterial).opacity = (1 - rp) * 0.65;
          if (wfPhaseT >= 1.15) {
            wfPhase = "bite";
            wfPhaseT = 0;
            wfBiteWindow = 2.8;
            playSportActionSfx("splash");
            fishGroup.localToWorld(fishingSplash.copy(bobber.position));
            spawnVfxBurst(fishingSplash.x, fishingSplash.y + 0.08, fishingSplash.z, 0x38bdf8, 16, 4.2, 7, 0xfacc15);
            lastEventText = "⚡ 黑漂了！！浮漂被拖入水下，快按 [空格] 刺鱼！";
          }
        } else if (wfPhase === "bite") {
          // REAL "黑漂" — bobber yanked deep underwater (-0.28m) and dragged sideways!
          const yank = Math.min(1, wfPhaseT / 0.18);
          bobber.position.set(
            wfCastTarget.x + Math.sin(wfPhaseT * 14) * 0.10,
            waterY - 0.28 * yank - Math.abs(Math.sin(wfPhaseT * 12)) * 0.05,
            wfCastTarget.z - 0.18 * yank,
          );
          bobberRipple.visible = true;
          bobberRipple.position.set(bobber.position.x, waterY + 0.03, bobber.position.z);
          const rp = (wfPhaseT * 2.6) % 1;
          bobberRipple.scale.setScalar(1.0 + rp * 3.4);
          (bobberRipple.material as THREE.MeshBasicMaterial).opacity = (1 - rp) * 0.85;
          if (wfPhaseT >= wfBiteWindow) {
            // Missed bite -> bobber pops back up
            wfPhase = "waiting";
            wfPhaseT = 0;
            wfWaitDuration = 2.0 + Math.random() * 1.5;
            lastEventText = "😅 慢了一拍，鱼吃饵跑了！继续守漂等待下一口...";
          }
        } else if (wfPhase === "fighting") {
          // Active fish fight (遛鱼): fish darts & surges; holding Space reels it toward the dock!
          wfReelPulse = Math.max(0, wfReelPulse - dt);
          wfSurgeTimer -= dt;
          if (wfSurgeTimer <= 0) {
            wfFishSurging = !wfFishSurging;
            wfSurgeTimer = wfFishSurging ? (0.85 + Math.random() * 0.65) : (1.25 + Math.random() * 0.9);
          }
          if (wfHoldAction) {
            wfFightProgress = Math.min(100, wfFightProgress + (wfFishSurging ? 13 : 29) * dt);
            wfLineTension = Math.min(100, wfLineTension + (wfFishSurging ? 48 : 17) * dt);
          } else {
            wfFightProgress = Math.max(0, wfFightProgress - (wfFishSurging ? 9 : 2.5) * dt);
            wfLineTension = Math.max(6, wfLineTension - 34 * dt);
          }
          const frac = wfFightProgress / 100;
          const curDist = THREE.MathUtils.lerp(Math.hypot(wfCastTarget.x, wfCastTarget.z), 1.35, frac);
          const dart = Math.sin(elapsed * (wfFishSurging ? 7.2 : 3.4)) * (1 - frac * 0.65) * 1.35;
          const fx = Math.sin(wfAimAngle) * curDist + Math.cos(wfAimAngle) * dart;
          const fz = -Math.cos(wfAimAngle) * curDist + Math.sin(wfAimAngle) * dart;
          const fy = waterY - 0.16 + Math.sin(elapsed * 9) * 0.11;
          wildFish.visible = true;
          wildFish.position.set(fx, fy, fz);
          wildFish.rotation.set(0, Math.atan2(dart * 0.4, wfFishSurging ? -1 : 1), Math.sin(elapsed * 18) * 0.25);
          bobberRipple.visible = true;
          bobberRipple.position.set(fx, waterY + 0.03, fz);
          const rp = (elapsed * 3.0) % 1;
          bobberRipple.scale.setScalar(1.0 + rp * 3.2);
          (bobberRipple.material as THREE.MeshBasicMaterial).opacity = (1 - rp) * 0.8;

          if (wfLineTension >= 100) {
            playSportActionSfx("whoosh");
            wfResetToReady();
            lastEventText = "💥 切线跑鱼了！大鱼发力变红时记得松开空格卸力！";
          } else if (wfFightProgress >= 100) {
            // Fish exhausted at dock edge -> launch 3D Landing Net scoop ("抄网动作")!
            wfPhase = "netting";
            wfPhaseT = 0;
            wfFishStartPos.copy(wildFish.position);
            wfNetStartPos.copy(fishNet.position);
            playSportActionSfx("splash");
            fishGroup.localToWorld(fishingSplash.copy(wildFish.position));
            spawnVfxBurst(fishingSplash.x, fishingSplash.y + 0.15, fishingSplash.z, 0x7dd3fc, 20, 5.5, 8, 0x38bdf8);
            lastEventText = `🥅 鱼已溜翻到岸边！正在伸出抄网抄起「${wfSpecies.name}」...`;
          }
        } else if (wfPhase === "netting") {
          // Physical Hand-Bound Landing Net scooping fish from the water up to the pier!
          const t = Math.min(1, wfPhaseT / 1.35);
          bobberRipple.visible = false;
          const lHand = actorGroup ? mixamoBone(actorGroup, "LeftHand") : undefined;
          if (lHand) {
            lHand.getWorldPosition(_playerHandWorld);
            fishGroup.worldToLocal(wfHandLocal.copy(_playerHandWorld));
          } else {
            wfHandLocal.set(-0.22, 0.96, 1.15);
          }
          if (t < 0.48) {
            // LeftHand grips net handle and plunges the aluminum hoop straight under the thrashing fish!
            const u = THREE.MathUtils.smoothstep(t, 0, 0.48);
            fishNet.position.lerpVectors(wfNetStartPos, wfHandLocal, u);
            wfNetAimTarget.set(wfFishStartPos.x, waterY - 0.14, wfFishStartPos.z);
            wfNetDir.subVectors(wfNetAimTarget, fishNet.position).normalize();
            fishNet.quaternion.setFromUnitVectors(wfUpAxis, wfNetDir);
            wildFish.position.set(wfFishStartPos.x, waterY - 0.08 + Math.sin(elapsed * 22) * 0.04, wfFishStartPos.z);
          } else {
            // LeftHand lifts the landing net smoothly up onto the dock with the fish nestled inside the hoop!
            const u = THREE.MathUtils.smoothstep(t, 0.48, 1);
            fishNet.position.copy(wfHandLocal);
            wfNetAimTarget.set(
              THREE.MathUtils.lerp(wfFishStartPos.x, wfHandLocal.x + 0.18, u),
              THREE.MathUtils.lerp(waterY - 0.14, wfHandLocal.y + 0.24, u),
              THREE.MathUtils.lerp(wfFishStartPos.z, wfHandLocal.z - 0.95, u),
            );
            wfNetDir.subVectors(wfNetAimTarget, fishNet.position).normalize();
            fishNet.quaternion.setFromUnitVectors(wfUpAxis, wfNetDir);
            // Position the caught fish right inside the moving net hoop!
            wildFish.position.copy(fishNet.position).addScaledVector(wfNetDir, 1.36);
            wildFish.position.y -= 0.08;
            wildFish.rotation.set(0.15, Math.atan2(wfNetDir.x, wfNetDir.z), Math.sin(elapsed * 22) * 0.35);
          }
          if (t >= 1) {
            wfPhase = "keepnet";
            wfPhaseT = 0;
            wfFishStartPos.copy(wildFish.position);
            lastEventText = `🧺 提竿摘钩取鱼，正将「${wfSpecies.name}」放入鱼护...`;
          }
        } else if (wfPhase === "keepnet") {
          // Hand-carried transfer from lifted net -> player turns right -> drops fish straight into keepnet!
          const t = Math.min(1, wfPhaseT / 1.75);
          // Smoothly set landing net back onto its dock resting rack
          fishNet.position.lerp(fishNetRestPos, Math.min(1, dt * 4.5));
          fishNet.rotation.set(
            THREE.MathUtils.lerp(fishNet.rotation.x, fishNetRestRot.x, dt * 5),
            THREE.MathUtils.lerp(fishNet.rotation.y, fishNetRestRot.y, dt * 5),
            THREE.MathUtils.lerp(fishNet.rotation.z, fishNetRestRot.z, dt * 5),
          );
          const lHand = actorGroup ? mixamoBone(actorGroup, "LeftHand") : undefined;
          if (lHand) {
            lHand.getWorldPosition(_playerHandWorld);
            fishGroup.worldToLocal(wfHandLocal.copy(_playerHandWorld));
          } else {
            wfHandLocal.set(0.35, 1.05, 0.95);
          }
          const hoopX = fishKeepnet.group.position.x;
          const hoopY = fishKeepnet.group.position.y + 0.08 * fishKeepnet.group.scale.y;
          const hoopZ = fishKeepnet.group.position.z - 0.10;
          const grasp = actorGroup ? mixamoBone(actorGroup, "LeftHandMiddle1") : undefined;
          if (grasp) fishGroup.worldToLocal(grasp.getWorldPosition(wfHandLocal));
          if (t < 0.34) {
            // Grab fish out of net into LeftHand
            const u = THREE.MathUtils.smoothstep(t, 0, 0.34);
            wildFish.position.lerpVectors(wfFishStartPos, wfHandLocal, u);
            wildFish.rotation.set(0.2, 0.4, Math.sin(elapsed * 20) * 0.25);
          } else if (t < 0.72) {
            // Carry the fish at the hand. The handoff target is the live hoop.
            const u = THREE.MathUtils.smoothstep(t, 0.34, 0.72);
            wildFish.position.copy(wfHandLocal);
            wildFish.position.y -= 0.06;
            wildFish.rotation.set(0.35, u * Math.PI * 0.9, Math.sin(elapsed * 18) * 0.2);
          } else {
            // Release fish straight down through the open keepnet hoop into the water!
            const u = THREE.MathUtils.smoothstep(t, 0.72, 1);
            wildFish.position.set(
              THREE.MathUtils.lerp(wfHandLocal.x, hoopX, u),
              THREE.MathUtils.lerp(wfHandLocal.y - 0.06, hoopY - 0.21, u),
              THREE.MathUtils.lerp(wfHandLocal.z, hoopZ, u),
            );
            wildFish.rotation.set(Math.PI * 0.48, 0, 0);
          }
          if (t >= 1) {
            wfKeepnetCount += 1;
            wfHasBait = false;
            wfSetHookBaitVisible(false);
            combo += 1;
            score += wfSpecies.rare ? 50 : 25;
            fishKeepnet.addCaughtFish(wfSpecies.color);
            playSportActionSfx("splash");
            fishGroup.localToWorld(fishingSplash.set(hoopX, hoopY, hoopZ));
            spawnVfxBurst(fishingSplash.x, fishingSplash.y + 0.1, fishingSplash.z, 0x34d399, 16, 4.0, 6, 0x38bdf8);
            wfPendingReward = {
              toast: wfSpecies.rare
                ? `🧺 已将珍稀「${wfSpecies.name}」放入鱼护！+¥${wfSpecies.yuan}（鱼护共 ${wfKeepnetCount} 尾）`
                : `🧺 成功抄网取鱼并放入鱼护！「${wfSpecies.name}」+¥${wfSpecies.yuan}（鱼护共 ${wfKeepnetCount} 尾）`,
              rewardYuan: wfSpecies.yuan,
              rewardMood: 14,
            };
            lastEventText = wfPendingReward.toast;
            wfResetToReady();
          }
        }

        wildFishRig.tailPivot.rotation.y = Math.sin(elapsed * (wfPhase === "fighting" ? 32 : 20)) * 0.45;
        for (let i = 0; i < wildSwimFish.length; i++) {
          const sf = wildSwimFish[i]!;
          const ang = elapsed * sf.spd + sf.phase;
          const targetX = (wfPhase === "waiting" || wfPhase === "nibble") ? bobber.position.x : 0;
          const targetZ = (wfPhase === "waiting" || wfPhase === "nibble") ? bobber.position.z : -3.8;
          const r = wfPhase === "nibble" ? sf.r * 0.42 : sf.r;
          sf.rig.group.position.set(targetX + Math.cos(ang) * r, waterY - 0.28 + Math.sin(elapsed * 2.4 + i) * 0.05, targetZ + Math.sin(ang) * r);
          sf.rig.group.rotation.y = -ang + (sf.spd > 0 ? 0 : Math.PI);
          sf.rig.tailPivot.rotation.y = Math.sin(elapsed * 12 + i) * 0.32;
        }
      } else if (mode === "wild_hiking") {
        sunHalo.rotation.z = elapsed * 0.8;
      } else if (mode === "hunting") {
        // Keep courtAnchor.y synced to live terrain DEM (fixes targets/animals sinking after cross-city teleport!)
        const liveGroundY = groundHeightAt(courtAnchor.x, courtAnchor.z);
        if (Math.abs(liveGroundY - courtAnchor.y) > 0.02) {
          courtAnchor.y = liveGroundY;
          courtGroup.position.y = liveGroundY;
        }
        // 1. Keep 3 Olympic bullseye practice targets planted solidly on terrain
        for (let i = 0; i < preyTargets.length; i++) {
          const pg = preyTargets[i]!;
          const tx = i === 0 ? -4.2 : i === 1 ? 0 : 4.2;
          const tz = i === 1 ? -14.5 : -12.0;
          pg.position.set(tx, huntSlopeY(tx, tz), tz);
          const ring = pg.getObjectByName("eagle-ring");
          if (ring) ring.visible = eagleEyeTimer > 0;
        }

        // 2. Living Wildlife AI: idle / wander / alert / wide-range chaseable flee / separation
        const timeScale = eagleEyeTimer > 0 ? 0.34 : 1.0;
        const playerLocalX = playerPos.x - courtAnchor.x;
        const playerLocalZ = playerPos.z - courtAnchor.z;
        const playerYawRef = actorGroup ? actorGroup.rotation.y : lastPlayerYaw;
        let nearestDist = Infinity;
        let nearestAnimal: HuntAnimal | null = null;
        let activeFleeCount = 0;

        for (let i = 0; i < huntAnimals.length; i++) {
          const a = huntAnimals[i]!;
          a.eagleRing.visible = eagleEyeTimer > 0 && a.deadTimer <= 0;
          if (a.deadTimer > 0) {
            a.deadTimer = Math.max(0, a.deadTimer - dt);
            setHuntAnimalAnim(a, "dead");
            a.group.rotation.z = THREE.MathUtils.lerp(a.group.rotation.z, Math.PI * 0.48, Math.min(1, dt * 6.5));
            a.group.rotation.x = THREE.MathUtils.lerp(a.group.rotation.x, 0, Math.min(1, dt * 6));
            if (a.deadTimer <= 0) {
              // Respawn cleanly at an open distant spot away from player
              const respawnAng = elapsed * 0.7 + i * 2.1;
              const rx = a.homeX + Math.cos(respawnAng) * 14;
              const rz = a.homeZ + Math.sin(respawnAng) * 14;
              a.hp = a.maxHp;
              a.aiState = "wander";
              a.stateTimer = 3.0;
              a.stamina = 1;
              a.velX = 0;
              a.velZ = 0;
              a.group.rotation.set(0, a.heading, 0);
              a.group.position.set(rx, huntSlopeY(rx, rz), rz);
              setHuntAnimalAnim(a, "idle");
            }
            continue;
          }

          a.group.rotation.z = THREE.MathUtils.lerp(a.group.rotation.z, 0, Math.min(1, dt * 7));
          const ax = a.group.position.x;
          const az = a.group.position.z;
          const toPlayerX = playerLocalX - ax;
          const toPlayerZ = playerLocalZ - az;
          const distPlayer = Math.hypot(toPlayerX, toPlayerZ);

          if (distPlayer < nearestDist) {
            nearestDist = distPlayer;
            nearestAnimal = a;
          }

          // State transitions driven by player proximity & chasing
          if (a.aiState === "flee") {
            activeFleeCount++;
            a.stamina = Math.max(0.28, a.stamina - dt * 0.11);
            // Keep fleeing as long as the player is actively chasing within 34m!
            if (distPlayer < 34) {
              a.stateTimer = Math.max(a.stateTimer, 2.2);
            } else {
              a.stateTimer -= dt;
              if (a.stateTimer <= 0) {
                a.aiState = "idle";
                a.stateTimer = 2.0 + Math.random() * 2.2;
              }
            }
          } else {
            a.stamina = Math.min(1.0, a.stamina + dt * 0.16);
            if (distPlayer < a.spookR) {
              a.aiState = "flee";
              a.stateTimer = 4.5;
              const awayLen = Math.max(0.01, distPlayer);
              a.fleeDirX = -toPlayerX / awayLen;
              a.fleeDirZ = -toPlayerZ / awayLen;
              activeFleeCount++;
            } else if (distPlayer < a.detectR) {
              if (a.aiState !== "alert") {
                a.aiState = "alert";
                a.stateTimer = 1.05; // Brief tense freeze before bolting!
              } else {
                a.stateTimer -= dt;
                if (a.stateTimer <= 0) {
                  a.aiState = "flee";
                  a.stateTimer = 4.2;
                  const awayLen = Math.max(0.01, distPlayer);
                  a.fleeDirX = -toPlayerX / awayLen;
                  a.fleeDirZ = -toPlayerZ / awayLen;
                }
              }
            } else if (a.aiState === "alert") {
              a.aiState = "wander";
              a.stateTimer = 3.5;
            }
          }

          // Compute desired steering velocity (world-local XZ)
          let desiredVx = 0;
          let desiredVz = 0;
          if (a.aiState === "idle") {
            a.stateTimer -= dt;
            if (a.stateTimer <= 0) {
              // Pick a new natural distant waypoint within territory
              const ang = Math.random() * Math.PI * 2;
              const dist = 7 + Math.random() * (a.roamR * 0.72);
              a.waypointX = a.homeX + Math.cos(ang) * dist;
              a.waypointZ = a.homeZ + Math.sin(ang) * dist;
              a.aiState = "wander";
              a.stateTimer = 4.0 + Math.random() * 4.5;
            }
          } else if (a.aiState === "alert") {
            // Freeze & turn head/body to watch the approaching hunter
            const lookAng = Math.atan2(toPlayerX, toPlayerZ);
            let diff = lookAng - a.heading;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            a.heading += diff * Math.min(1, dt * 6.0);
          } else if (a.aiState === "wander") {
            a.stateTimer -= dt;
            const wx = a.waypointX - ax;
            const wz = a.waypointZ - az;
            const wDist = Math.hypot(wx, wz);
            if (wDist < 1.8 || a.stateTimer <= 0) {
              a.aiState = "idle";
              a.stateTimer = 1.8 + Math.random() * 2.8;
            } else {
              desiredVx = (wx / wDist) * a.walkSpeed;
              desiredVz = (wz / wDist) * a.walkSpeed;
            }
          } else if (a.aiState === "flee") {
            // Dynamically steer away from the chasing player with organic evasive weaving
            const awayLen = Math.max(0.01, distPlayer);
            const awayX = -toPlayerX / awayLen;
            const awayZ = -toPlayerZ / awayLen;
            const weave = Math.sin(elapsed * 1.45 + a.weaveSeed) * 0.36;
            const cosW = Math.cos(weave);
            const sinW = Math.sin(weave);
            let fx = awayX * cosW - awayZ * sinW;
            let fz = awayX * sinW + awayZ * cosW;
            // Soft outer preserve boundary (110m radius) so fleeing prey curves along the woods instead of vanishing
            const distFromAnchor = Math.hypot(ax, az);
            if (distFromAnchor > 96) {
              const pull = THREE.MathUtils.clamp((distFromAnchor - 96) / 18, 0, 0.85);
              fx = fx * (1 - pull) + (-ax / distFromAnchor) * pull;
              fz = fz * (1 - pull) + (-az / distFromAnchor) * pull;
              const fl = Math.max(0.01, Math.hypot(fx, fz));
              fx /= fl;
              fz /= fl;
            }
            // Speed tapers with stamina so a sprinting hunter can genuinely catch up!
            const fleeSpeed = a.runSpeed * (0.56 + 0.44 * a.stamina);
            desiredVx = fx * fleeSpeed;
            desiredVz = fz * fleeSpeed;
          }

          // Personal-space separation between animals (ZERO clumping or clipping!)
          for (let j = 0; j < huntAnimals.length; j++) {
            if (i === j) continue;
            const other = huntAnimals[j]!;
            if (other.deadTimer > 0) continue;
            const sx = ax - other.group.position.x;
            const sz = az - other.group.position.z;
            const sd = Math.hypot(sx, sz);
            const minSep = 5.2;
            if (sd < minSep && sd > 0.001) {
              const push = ((minSep - sd) / minSep) * 4.5;
              desiredVx += (sx / sd) * push;
              desiredVz += (sz / sd) * push;
            }
          }

          // Keep wildlife well clear of the Olympic archery targets lane
          for (const pg of preyTargets) {
            const tx = ax - pg.position.x;
            const tz = az - pg.position.z;
            const td = Math.hypot(tx, tz);
            if (td < 6.8 && td > 0.001) {
              const push = ((6.8 - td) / 6.8) * 5.0;
              desiredVx += (tx / td) * push;
              desiredVz += (tz / td) * push;
            }
          }

          // Smooth velocity damping & position integration
          const accel = a.aiState === "flee" ? 6.5 : 4.2;
          a.velX = THREE.MathUtils.lerp(a.velX, desiredVx, Math.min(1, dt * accel));
          a.velZ = THREE.MathUtils.lerp(a.velZ, desiredVz, Math.min(1, dt * accel));
          const moveSpd = Math.hypot(a.velX, a.velZ);
          const nx = THREE.MathUtils.clamp(ax + a.velX * dt * timeScale, -112, 112);
          const nz = THREE.MathUtils.clamp(az + a.velZ * dt * timeScale, -112, 112);
          const ny = huntSlopeY(nx, nz);
          a.group.position.set(nx, ny, nz);

          if (moveSpd > 0.25) {
            const targetHeading = Math.atan2(a.velX, a.velZ);
            let hDiff = targetHeading - a.heading;
            while (hDiff > Math.PI) hDiff -= Math.PI * 2;
            while (hDiff < -Math.PI) hDiff += Math.PI * 2;
            a.heading += hDiff * Math.min(1, dt * (a.aiState === "flee" ? 8.5 : 5.0));
          }
          a.group.rotation.y = a.heading;

          // Subtle terrain slope pitch so animals climb & descend hillsides naturally
          const aheadY = huntSlopeY(nx + Math.sin(a.heading) * 0.9, nz + Math.cos(a.heading) * 0.9);
          const slopePitch = THREE.MathUtils.clamp(Math.atan2(ny - aheadY, 0.9), -0.32, 0.32);
          a.group.rotation.x = THREE.MathUtils.lerp(a.group.rotation.x, slopePitch, Math.min(1, dt * 6));

          // Drive Idle / Walk / Run skeletal animation clips smoothly by actual ground speed!
          if (moveSpd > a.walkSpeed * 1.65) {
            setHuntAnimalAnim(a, "run", (moveSpd / a.runSpeed) * 1.25 * timeScale);
          } else if (moveSpd > 0.35) {
            setHuntAnimalAnim(a, "walk", (moveSpd / a.walkSpeed) * 1.05 * timeScale);
          } else {
            setHuntAnimalAnim(a, "idle", timeScale);
          }
        }

        // Update nearest prey compass tracker for hunting & chasing
        huntChasingCount = activeFleeCount;
        if (nearestAnimal) {
          huntNearestPreyName = nearestAnimal.name;
          huntNearestPreyDist = Math.round(nearestDist);
          const angleToPrey = Math.atan2(nearestAnimal.group.position.x - playerLocalX, nearestAnimal.group.position.z - playerLocalZ);
          let rel = angleToPrey - playerYawRef;
          while (rel > Math.PI) rel -= Math.PI * 2;
          while (rel < -Math.PI) rel += Math.PI * 2;
          huntNearestPreyBearing =
            Math.abs(rel) < 0.45 ? "正前方"
            : Math.abs(rel) > Math.PI - 0.45 ? "正后方"
            : rel > 0 ? "左侧" : "右侧";
        } else {
          huntNearestPreyName = "";
          huntNearestPreyDist = 0;
          huntNearestPreyBearing = "";
        }

        // 3. Aim pitch + hold-to-charge bow draw + release physical arrow!
        if (huntAimPitchDir !== 0 && !huntHasCameraRay) {
          huntAimPitch = THREE.MathUtils.clamp(huntAimPitch + huntAimPitchDir * dt * 0.85, -0.26, 0.52);
        }
        if (huntHoldDraw) {
          if (!huntWasHolding) {
            huntCharging = true;
            huntCharge = 0.14;
          } else {
            huntCharge = Math.min(1, huntCharge + dt * 1.25);
          }
        } else if (huntWasHolding && huntCharging) {
          huntCharging = false;
          huntFireArrow(huntCharge, actorGroup, playerPos);
          huntCharge = 0;
        }
        huntWasHolding = huntHoldDraw;

        // 4. Camera-crosshair target lock-on (zero desync between crosshair & arrow impact!)
        const aimYaw = actorGroup ? actorGroup.rotation.y : lastPlayerYaw;
        const lHand = actorGroup ? mixamoBone(actorGroup, "LeftHand") : undefined;
        if (lHand) {
          lHand.getWorldPosition(_huntStart);
          huntGroup.worldToLocal(_huntStart);
        } else {
          const lx = playerPos.x - courtAnchor.x;
          const lz = playerPos.z - courtAnchor.z;
          _huntStart.set(lx, huntSlopeY(lx, lz) + 1.42, lz);
        }
        const resolvedAim = resolveHuntAimTarget(_huntStart, aimYaw);
        huntLockedName = resolvedAim.lockedName;
        huntLockedDist = resolvedAim.lockedDist;
        huntAimLine.visible = false;
        huntAimReticle.visible = false;

        // 5. Simulate all flying & stuck 3D arrows with real gravity, physical sticking & wildlife startle!
        for (let i = 0; i < huntArrows.length; i++) {
          const ar = huntArrows[i]!;
          if (ar.state === "idle") continue;
          ar.life += dt;
          if (ar.state === "stuck") {
            if (ar.life > 18) {
              ar.state = "idle";
              ar.mesh.visible = false;
              if (ar.mesh.parent !== huntGroup) huntGroup.add(ar.mesh);
            }
            continue;
          }
          const subSteps = 3;
          const sdt = dt / subSteps;
          let impacted = false;
          for (let s = 0; s < subSteps && !impacted; s++) {
            ar.vel.y -= 9.8 * sdt;
            ar.pos.addScaledVector(ar.vel, sdt);
            ar.mesh.position.copy(ar.pos);
            ar.mesh.lookAt(
              courtAnchor.x + ar.pos.x + ar.vel.x,
              courtAnchor.y + ar.pos.y + ar.vel.y,
              courtAnchor.z + ar.pos.z + ar.vel.z,
            );

            // Check hit against wolves, red foxes & deer!
            for (const a of huntAnimals) {
              if (a.deadTimer > 0) continue;
              const d = Math.hypot(
                ar.pos.x - a.group.position.x,
                ar.pos.y - (a.group.position.y + a.hitCenterY),
                ar.pos.z - a.group.position.z,
              );
              if (d <= a.hitRadius * 1.15) {
                impacted = true;
                ar.state = "stuck";
                ar.life = 0;
                a.group.attach(ar.mesh);
                const dmg = ar.power >= 0.68 || eagleEyeTimer > 0 ? 2 : 1;
                a.hp -= dmg;
                const wx = courtAnchor.x + a.group.position.x;
                const wy = courtAnchor.y + a.group.position.y + a.hitCenterY;
                const wz = courtAnchor.z + a.group.position.z;
                // Startle nearby animals within 18m when an arrow hits!
                for (const other of huntAnimals) {
                  if (other === a || other.deadTimer > 0) continue;
                  const od = Math.hypot(other.group.position.x - a.group.position.x, other.group.position.z - a.group.position.z);
                  if (od < 18) {
                    other.aiState = "flee";
                    other.stateTimer = 4.0;
                  }
                }
                if (a.hp <= 0) {
                  a.deadTimer = 10.0;
                  a.aiState = "dead";
                  setHuntAnimalAnim(a, "dead");
                  combo += 1;
                  score += a.rewardYuan;
                  if (a.kind === "wolf") huntWolvesHit += 1;
                  else if (a.kind === "fox") huntFoxesHit += 1;
                  else huntDeerHit += 1;
                  spawnVfxBurst(wx, wy, wz, 0xef4444, 24, 6.5, 6, 0xfacc15);
                  const msg = `🏹 一箭猎杀「${a.name}」！赏金 +¥${a.rewardYuan}（连中 x${combo}）`;
                  lastEventText = msg;
                  huntPendingReward = { toast: msg, rewardYuan: a.rewardYuan, rewardMood: 14 };
                } else {
                  a.aiState = "flee";
                  a.stateTimer = 6.0;
                  a.stamina = 0.85;
                  spawnVfxBurst(wx, wy, wz, 0xf97316, 14, 5.0, 4, 0xfef08a);
                  lastEventText = `🏹 命中「${a.name}」！它受惊逃窜了，快追上去补一箭！`;
                }
                break;
              }
            }
            if (impacted) break;

            // Check hit against Olympic bullseye straw targets!
            for (const pg of preyTargets) {
              const dx = ar.pos.x - pg.position.x;
              const dy = ar.pos.y - (pg.position.y + 1.18);
              const dz = ar.pos.z - pg.position.z;
              if (Math.abs(dz) <= 0.48 && Math.hypot(dx, dy) <= 0.65) {
                impacted = true;
                ar.state = "stuck";
                ar.life = 0;
                pg.attach(ar.mesh);
                const rDist = Math.hypot(dx, dy);
                const rings = rDist < 0.14 ? 10 : rDist < 0.26 ? 9 : rDist < 0.38 ? 8 : 6;
                const yuan = rings === 10 ? 90 : rings === 9 ? 70 : rings === 8 ? 55 : 40;
                combo += 1;
                score += rings * 10;
                huntTargetsHit += 1;
                spawnVfxBurst(
                  courtAnchor.x + pg.position.x,
                  courtAnchor.y + pg.position.y + 1.18,
                  courtAnchor.z + pg.position.z + 0.15,
                  0xfacc15, 20, 6.0, 5, 0xef4444,
                );
                const msg = rings === 10
                  ? `🎯 正中十环红心！箭矢稳稳钉在草靶上 +¥${yuan}（连中 x${combo}）`
                  : `🎯 命中草靶 ${rings} 环！+¥${yuan}（连中 x${combo}）`;
                lastEventText = msg;
                huntPendingReward = { toast: msg, rewardYuan: yuan, rewardMood: 10 };
                break;
              }
            }
            if (impacted) break;

            // Check impact with mountain slope terrain — nearby animals hear the arrow thud & spook!
            const gY = huntSlopeY(ar.pos.x, ar.pos.z);
            if (ar.pos.y <= gY + 0.04 || ar.life > 4.2) {
              impacted = true;
              ar.state = "stuck";
              ar.life = 0;
              ar.pos.y = gY + 0.04;
              ar.mesh.position.copy(ar.pos);
              for (const a of huntAnimals) {
                if (a.deadTimer > 0) continue;
                const ad = Math.hypot(a.group.position.x - ar.pos.x, a.group.position.z - ar.pos.z);
                if (ad < 12) {
                  a.aiState = "flee";
                  a.stateTimer = 4.5;
                }
              }
              spawnVfxBurst(courtAnchor.x + ar.pos.x, courtAnchor.y + ar.pos.y + 0.1, courtAnchor.z + ar.pos.z, 0x84cc16, 8, 3.0, 4);
              break;
            }
          }
        }
      } else if (mode === "beach_concert") {
        const ccState = concertPlayer.getState();
        const grooveSpd = ccState.playing ? 6.4 : 2.6;
        const drumBeat = ccState.elapsedSec * (CONCERT_SONG_LIST.find((song) => song.id === ccState.currentSongId)?.bpm ?? 108) / 60;
        for (let i = 0; i < eqBars.length; i++) {
          const h = (ccState.playing ? 1.1 : 0.65) + Math.abs(Math.sin(elapsed * (grooveSpd + i * 1.1) + i)) * (ccState.playing ? 2.6 : 1.4);
          eqBars[i]!.scale.set(1, h, 1);
          eqBars[i]!.position.y = 0.45 + h;
        }
        for (let i = 0; i < stageSpots.length; i++) {
          stageSpots[i]!.rotation.z = Math.sin(elapsed * (ccState.playing ? 2.4 : 1.4) + i * 1.3) * 0.30;
        }
        // Sync 3D Drum Kit, Bass Rig, Keyboard Rig & live bandmates to bandMix toggles & beat!
        drumKitGroup.visible = ccState.bandMix.drums;
        bassRigGroup.visible = ccState.bandMix.bass;
        keysRigGroup.visible = ccState.bandMix.keys;
        for (const bm of concertBandmates) {
          const trackOn = bm.role === "vocal_guitar" ? true : ccState.bandMix[bm.role];
          // Vacate whichever band slot the player is currently playing (NPC auto-fills all other 3 slots!)
          bm.group.visible = trackOn && bm.role !== ccState.playerRole;
          for (const stick of bm.sticks ?? []) stick.visible = bm.group.visible;
          if (!bm.group.visible) continue;
          const beat = elapsed * grooveSpd;
          const head = mixamoBone(bm.group, "Head");
          if (head) {
            const nod = bm.sticks ? Math.sin(drumBeat * Math.PI * 2) * 0.018 : Math.sin(beat * 2) * 0.09;
            head.rotation.x = THREE.MathUtils.damp(head.rotation.x, 0.04 + (ccState.playing ? nod : 0), 10, dt);
          }
          for (const side of ["Left", "Right"] as const) {
            const left = side === "Left";
            const phase = beat * 2 + (left ? 0 : Math.PI);
            if (bm.sticks) {
              const lift = concertPlayer.drumStrokeLift(left ? "hat" : "snare");
              const angle = drumImpactAngle + lift * (left ? 0.59 : 1.32);
              bandContact.copy(left ? hiHatStrike : snareHead.position);
              if (!left) {
                bandContact.x += 0.08;
                bandContact.z += 0.05;
              }
              bandContact.y += 0.006 + lift * (left ? 0.018 : 0.058);
              bandContact.z -= lift * (left ? 0.005 : 0.023);
              bandContact.addScaledVector(drumStickImpact, -drumStickTipReach);
              bandStickAxis.set(0, Math.sin(angle), Math.cos(angle));
              poseDrumGrip(bm.group, side, lift, angle);
              const stick = bm.sticks[left ? 0 : 1]!;
              stick.position.copy(bandContact).addScaledVector(bandStickAxis, drumStickTipReach - drumStickLength / 2);
              stick.quaternion.setFromUnitVectors(stickUp, bandStickAxis);
            } else if (bm.role === "keys") {
              const lift = ccState.playing ? (1 + Math.cos(phase)) * 0.013 : 0.014;
              const shift = ccState.playing ? Math.sin(beat) * 0.045 : 0;
              poseBandHand(bm.group, side, whiteKeys, bandContact.set((left ? 0.22 : -0.22) + shift, 0.052 + lift, 0.032),
                keysForward, downwardPalm, 0.22);
            } else if (bm.instrument) {
              const slide = ccState.playing ? Math.sin(beat * 0.65) * 0.045 : 0;
              const pluck = ccState.playing ? Math.sin(phase) * 0.042 : 0;
              poseBandGuitarHand(bm.group, side, bm.instrument, slide, pluck);
            }
          }
        }
      } else if (mode === "scuba_diving") {
        const ang = elapsed * 0.45;
        const diverYLocal = scubaDepth - scubaSeabedY;
        const sinY = Math.sin(scubaYaw), cosY = Math.cos(scubaYaw);
        const cx = reefSwimCenter.x = THREE.MathUtils.damp(reefSwimCenter.x, scubaOffset.x + sinY * 3.8, 1.1, dt);
        const cz = reefSwimCenter.y = THREE.MathUtils.damp(reefSwimCenter.y, scubaOffset.y + cosY * 3.8, 1.1, dt);

        // 1. Glide protected Green Sea Turtles & Oceanic Manta Rays serenely over the coral reef & shipwreck
        seaTurtle.position.set(cx + Math.cos(ang) * 3.2, 3.4 + Math.sin(ang * 1.4) * 0.42, cz + Math.sin(ang) * 2.6);
        seaTurtle.rotation.y = Math.atan2(-Math.sin(ang) * 3.2, Math.cos(ang) * 2.6);
        seaTurtle.rotation.z = Math.sin(elapsed * 2.2) * 0.08;
        const ang2 = -elapsed * 0.36 + 2.1;
        seaTurtle2.position.set(Math.cos(ang2) * 4.5, 2.8 + Math.cos(ang2 * 1.3) * 0.35, -3.2 + Math.sin(ang2) * 3.4);
        seaTurtle2.rotation.y = Math.atan2(Math.sin(ang2) * 4.5, -Math.cos(ang2) * 3.4);

        const mAng1 = elapsed * 0.22;
        const m1x = -8.5 + Math.cos(mAng1) * 11.0;
        const m1z = -10.5 + Math.sin(mAng1) * 8.5;
        const m1dx = -Math.sin(mAng1) * 11.0;
        const m1dz = Math.cos(mAng1) * 8.5;
        mantaRay1.position.set(m1x, 4.2 + Math.sin(mAng1 * 2.0) * 0.55, m1z);
        mantaRay1.rotation.y = Math.atan2(m1dx, m1dz);
        mantaRay1.rotation.z = -0.16 + Math.sin(elapsed * 1.6) * 0.06;
        mantaRay1.rotation.x = Math.cos(elapsed * 1.6) * 0.05;

        const mAng2 = -elapsed * 0.18 + 2.4;
        const m2x = 6.0 + Math.cos(mAng2) * 14.5;
        const m2z = -8.0 + Math.sin(mAng2) * 11.5;
        const m2dx = Math.sin(mAng2) * 14.5;
        const m2dz = -Math.cos(mAng2) * 11.5;
        mantaRay2.position.set(m2x, 4.7 + Math.cos(mAng2 * 1.8) * 0.60, m2z);
        mantaRay2.rotation.y = Math.atan2(m2dx, m2dz);
        mantaRay2.rotation.z = 0.14 + Math.sin(elapsed * 1.4 + 1.2) * 0.06;

        // 1b. Pulse Moon Jellyfish & rise Shipwreck Hull Bubbles
        for (const jf of jellyfishSwarm) {
          const pulse = Math.sin(elapsed * 2.2 + jf.phase);
          jf.group.position.y = jf.y + Math.sin(elapsed * 0.85 + jf.phase) * jf.amp;
          jf.group.position.x = jf.x + Math.cos(elapsed * 0.45 + jf.phase) * 0.35;
          jf.group.scale.set(1 + pulse * 0.12, 1 - pulse * 0.16, 1 + pulse * 0.12);
          jf.group.rotation.y = elapsed * 0.35 + jf.phase;
        }
        for (const wb of wreckBubbles) {
          wb.phase = (wb.phase + dt * wb.speed) % 5.4;
          const by = 0.6 + wb.phase;
          wb.mesh.position.set(
            wb.ox + Math.sin(elapsed * 1.8 + wb.phase * 1.6) * 0.24,
            by,
            wb.oz + Math.cos(elapsed * 1.5 + wb.phase * 1.6) * 0.24,
          );
          wb.mesh.visible = by < 5.8;
        }

        // Animate shimmering underwater sunlight caustics & volumetric god rays
        if (seabedCausticsTex) {
          seabedCausticsTex.offset.set(elapsed * 0.045, Math.sin(elapsed * 0.35) * 0.08);
        }
        godRayMat.opacity = 0.065 + Math.sin(elapsed * 1.15) * 0.025;
        // 2. Sway kelp and rise regulator bubbles.
        for (let k = 0; k < kelpFronds.length; k++) {
          kelpFronds[k]!.rotation.z = Math.sin(elapsed * 1.5 + k * 0.85) * 0.11;
          kelpFronds[k]!.rotation.x = Math.cos(elapsed * 1.2 + k * 0.65) * 0.07;
        }
        for (const b of scubaBubbles) {
          b.phase = (b.phase + dt * b.speed) % 4.6;
          const by = diverYLocal + 0.55 + b.phase;
          b.mesh.position.set(
            scubaOffset.x + b.ox + Math.sin(elapsed * 2.5 + b.phase * 2) * 0.16,
            by,
            scubaOffset.y + b.oz + Math.cos(elapsed * 2.1 + b.phase * 2) * 0.16,
          );
          b.mesh.visible = by < 5.6;
        }
        const diverLocalNow = new THREE.Vector3(scubaOffset.x, diverYLocal, scubaOffset.y);
        let nearGather: ReefGatherable | null = null;
        let nearGatherDist = 4.8;
        for (const c of reefClams) {
          if (c.harvested) {
            c.respawnTimer -= dt;
            if (c.respawnTimer <= 0) {
              c.harvested = false;
              c.beacon.visible = true;
              c.group.scale.setScalar(1);
            }
          } else {
            c.beacon.position.y = 0.55 + Math.sin(elapsed * 3.0 + c.pos.x) * 0.10;
            const d = c.pos.distanceTo(diverLocalNow);
            if (d < nearGatherDist) {
              nearGatherDist = d;
              nearGather = c;
            }
          }
        }
        scubaNearGatherPrompt = nearGather
          ? nearGather.kind === "chest"
            ? `💰 按 F 开启${nearGather.name} (+¥${nearGather.yuan})`
            : nearGather.kind === "clam"
              ? `🦪 按 F 采${nearGather.name}夜明珠 (+¥${nearGather.yuan})`
              : `🐚 按 F 拾取${nearGather.name} (+¥${nearGather.yuan})`
          : Math.min(mantaRay1.position.distanceTo(diverLocalNow), mantaRay2.position.distanceTo(diverLocalNow)) < 6.5
            ? `📸 按 F 抓拍巨型蝠鲼 (+¥120)`
            : "";

        // 3. Animate all 12 huntable marine prey (Groupers, Tropical Fish, Lobsters, Crabs)
        for (const prey of marinePrey) {
          if (prey === attackingShark) continue;
          if (!prey.alive) {
            if (spearCaughtPrey !== prey) {
              prey.respawnTimer -= dt;
              if (prey.respawnTimer <= 0) {
                prey.alive = true;
                prey.group.visible = true;
                prey.phase = Math.random() * Math.PI * 2;
              }
            }
            continue;
          }
          if (prey.fleeTimer > 0) prey.fleeTimer = Math.max(0, prey.fleeTimer - dt);
          const spdMult = prey.fleeTimer > 0 ? 2.4 : 1.0;
          prey.phase += dt * prey.speed * spdMult;
          const nx = prey.orbitCenter.x + Math.cos(prey.phase) * prey.orbitRx;
          const nz = prey.orbitCenter.y + Math.sin(prey.phase) * prey.orbitRz;
          const ny = prey.kind === "lobster" || prey.kind === "crab"
            ? prey.baseY
            : prey.baseY + Math.sin(prey.phase * 1.7) * 0.45;
          const dx = nx - prey.group.position.x;
          const dz = nz - prey.group.position.z;
          if (prey.kind === "shark") {
            prey.group.position.x += THREE.MathUtils.clamp(dx, -dt * 4.5, dt * 4.5);
            prey.group.position.y = THREE.MathUtils.damp(prey.group.position.y, ny, 3, dt);
            prey.group.position.z += THREE.MathUtils.clamp(dz, -dt * 4.5, dt * 4.5);
          } else {
            prey.group.position.set(nx, ny, nz);
          }
          if (dx * dx + dz * dz > 1e-6) {
            prey.group.rotation.y = Math.atan2(dx, dz) + (prey.kind === "crab" ? Math.PI / 2 : 0);
          }
          if (prey.kind === "grouper" || prey.kind === "fish" || prey.kind === "shark") {
            prey.group.rotation.z = Math.sin(elapsed * (prey.kind === "shark" ? 4.8 : 9.5) + prey.phase) * (prey.kind === "shark" ? 0.06 : 0.08);
          }
        }

        sharkDiverTarget.copy(diverLocalNow).y += 0.65;
        sharkCooldown = Math.max(0, sharkCooldown - dt);
        if (attackingShark && (!attackingShark.alive || scubaDepth >= -1.35 || scubaEmergencyAscent)) {
          attackingShark = null;
          sharkAttackPath.visible = false;
          sharkCooldown = 5;
        }
        if (!attackingShark && sharkCooldown === 0 && scubaDepth < -1.35 && !scubaEmergencyAscent) {
          let nearestDist = 15;
          for (const prey of marinePrey) {
            if (prey.kind !== "shark" || !prey.alive || prey.fleeTimer > 0 ||
                (typeof window !== "undefined" && prey.group.children.length === 0)) continue;
            const distance = prey.group.position.distanceTo(sharkDiverTarget);
            if (distance < 3.5 || distance >= nearestDist) continue;
            nearestDist = distance;
            attackingShark = prey;
          }
          if (attackingShark) {
            const origin = attackingShark.group.position;
            sharkDirection.subVectors(sharkDiverTarget, origin).normalize();
            attackingShark.group.rotation.set(
              -Math.asin(sharkDirection.y), Math.atan2(sharkDirection.x, sharkDirection.z), 0, "YXZ",
            );
            sharkWarningTime = 1.35;
            sharkChargeDistance = nearestDist + 1.5;
            const path = sharkAttackPath.geometry.attributes.position as THREE.BufferAttribute;
            path.setXYZ(0, origin.x, origin.y, origin.z);
            sharkClosest.copy(origin).addScaledVector(sharkDirection, sharkChargeDistance);
            path.setXYZ(1, sharkClosest.x, sharkClosest.y, sharkClosest.z);
            path.needsUpdate = true;
            sharkAttackPath.visible = true;
            playSportActionSfx("whoosh");
            for (const prey of marinePrey) {
              if ((prey.kind === "fish" || prey.kind === "grouper") && prey.group.position.distanceToSquared(origin) < 36) {
                prey.fleeTimer = 2.6;
              }
            }
            worldBus?.emit({
              type: "wildlife_attack", radius: 12, severity: 0.35, actorName: attackingShark.name,
              pos: { x: courtAnchor.x + origin.x, y: courtAnchor.y + origin.y, z: courtAnchor.z + origin.z },
            });
          }
        }
        let sharkToast: string | undefined;
        if (attackingShark) {
          if (sharkWarningTime > 0) {
            sharkWarningTime = Math.max(0, sharkWarningTime - dt);
            sharkAttackPath.material.opacity = 0.48 + Math.sin(elapsed * 18) * 0.27;
            if (sharkWarningTime === 0) {
              sharkAttackPath.visible = false;
              const origin = attackingShark.group.position;
              spawnVfxBurst(courtAnchor.x + origin.x, courtAnchor.y + origin.y, courtAnchor.z + origin.z,
                0x9de9ee, 12, 3.5, -1.5, 0xe0f2fe);
            }
          } else {
            const shark = attackingShark;
            const origin = shark.group.position;
            const step = Math.min(dt * 10.5, sharkChargeDistance);
            sharkMouth.copy(origin).addScaledVector(sharkDirection, 0.68);
            const along = THREE.MathUtils.clamp(sharkClosest.subVectors(sharkDiverTarget, sharkMouth).dot(sharkDirection), 0, step);
            sharkClosest.copy(sharkMouth).addScaledVector(sharkDirection, along);
            origin.addScaledVector(sharkDirection, step);
            sharkChargeDistance -= step;
            const bitDiver = sharkClosest.distanceToSquared(sharkDiverTarget) < 0.9 * 0.9;
            if (bitDiver || sharkChargeDistance <= 0) {
              attackingShark = null;
              sharkCooldown = bitDiver ? 7 : 5.5;
              if (bitDiver) {
                scubaOxygen = Math.max(12, scubaOxygen - 24);
                scubaEmergencyAscent = scubaOxygen === 12;
                combo = 0;
                sharkToast = scubaEmergencyAscent ? "🦈 氧气告急，正在紧急上浮！" : "🦈 被鲨鱼咬中，损失最多 24% 氧气！";
                const pos = { x: courtAnchor.x + diverLocalNow.x, y: courtAnchor.y + sharkDiverTarget.y, z: courtAnchor.z + diverLocalNow.z };
                spawnVfxBurst(pos.x, pos.y, pos.z, 0xe8a2a6, 18, 4.4, -1.8, 0xf8d7dc);
                playSportActionSfx("splash");
                worldBus?.emit({ type: "wildlife_attack", pos, radius: 9, severity: 0.8, actorName: shark.name });
              } else {
                sharkDodges++;
                score += 20;
                sharkToast = "🫧 躲开了鲨鱼冲刺！+20 分";
              }
            }
          }
        }
        if (sharkToast && !scubaPendingReward) {
          scubaPendingReward = { toast: sharkToast, rewardYuan: 0, rewardMood: 0 };
        }

        // 4. Auto-lock nearest prey in diver's forward aiming cone & start laser cleanly at front-right speargun muzzle!
        const aimOrigin = new THREE.Vector3(
          scubaOffset.x + sinY * 1.48 - cosY * 0.34,
          diverYLocal + 1.08,
          scubaOffset.y + cosY * 1.48 + sinY * 0.34,
        );
        const aimDir = new THREE.Vector3(sinY, -0.08, cosY).normalize();
        let bestPrey: MarinePrey | null = null;
        let bestScore = Infinity;
        for (const prey of marinePrey) {
          if (!prey.alive) continue;
          const toP = prey.group.position.clone().sub(aimOrigin);
          const dist = toP.length();
          if (dist < 0.7 || dist > 12.5) continue;
          const dot = toP.divideScalar(dist).dot(aimDir);
          if (dot > 0.76) {
            const metric = dist * (1.25 - dot);
            if (metric < bestScore) {
              bestScore = metric;
              bestPrey = prey;
            }
          }
        }
        spearLockedPrey = bestPrey;
        if (bestPrey) {
          const d = bestPrey.group.position.distanceTo(aimOrigin);
          spearLockedLabel = `${bestPrey.name} (${d.toFixed(1)}m · ¥${bestPrey.yuan})`;
          spearLockRing.visible = true;
          spearLockRing.position.copy(bestPrey.group.position);
          spearLockRing.lookAt(courtAnchor.x + aimOrigin.x, courtAnchor.y + aimOrigin.y, courtAnchor.z + aimOrigin.z);
          spearLockRing.scale.setScalar(0.92 + Math.sin(elapsed * 9) * 0.10);
        } else {
          spearLockedLabel = "";
          spearLockRing.visible = false;
        }
        const aimEnd = bestPrey ? bestPrey.group.position : aimOrigin.clone().addScaledVector(aimDir, 6.5);
        const aimAttr = spearAimGeo.attributes.position as THREE.BufferAttribute;
        aimAttr.setXYZ(0, aimOrigin.x, aimOrigin.y, aimOrigin.z);
        aimAttr.setXYZ(1, aimEnd.x, aimEnd.y, aimEnd.z);
        aimAttr.needsUpdate = true;
        // Hide 3D laser beam in favor of clean center-screen Underwater Crosshair Reticle in World2App.tsx
        spearAimLine.visible = false;

        // 5. Flying & Reeling 3D Harpoon Physics + Hit Detection
        if (spearState === "flying") {
          const step = spearVel.clone().multiplyScalar(dt);
          spearPos.add(step);
          spearFlightDist += step.length();
          spearProjectile.position.copy(spearPos);
          // Check hit against all live marine prey
          for (const prey of marinePrey) {
            if (!prey.alive) continue;
            const d = spearPos.distanceTo(prey.group.position);
            if (d <= prey.radius + 0.34) {
              prey.alive = false;
              prey.respawnTimer = 7.5;
              spearCaughtPrey = prey;
              spearState = "reeling";
              playSportActionSfx("splash");
              spawnVfxBurst(courtAnchor.x + spearPos.x, courtAnchor.y + spearPos.y, courtAnchor.z + spearPos.z, 0xfacc15, 22, 5.5, -2.2, 0x38bdf8);
              break;
            } else if (d <= prey.radius + 1.4) {
              prey.fleeTimer = 2.0;
            }
          }
          if (spearState === "flying" && (spearFlightDist >= 8.8 || spearPos.y <= 0.05)) {
            spearState = "reeling";
          }
        } else if (spearState === "reeling") {
          const toDiver = aimOrigin.clone().sub(spearPos);
          const dist = toDiver.length();
          if (dist < 0.85) {
            spearState = "ready";
            spearProjectile.visible = false;
            spearTetherLine.visible = false;
            if (spearCaughtPrey) {
              const p = spearCaughtPrey;
              p.group.visible = false;
              spearCaughtPrey = null;
              combo += 1;
              score += p.pts;
              if (p.kind === "grouper" || p.kind === "shark") scubaGrouperCaught += 1;
              else if (p.kind === "fish") scubaFishCaught += 1;
              else if (p.kind === "lobster") scubaLobsterCaught += 1;
              else scubaCrabCaught += 1;
              const msg = `🔱 精准叉中【${p.name}】并拉回鱼篓！+¥${p.yuan}（连中 x${combo}）`;
              lastEventText = msg;
              scubaPendingReward = { toast: msg, rewardYuan: p.yuan, rewardMood: 14 };
            }
          } else {
            spearPos.addScaledVector(toDiver.divideScalar(dist), Math.min(dist, dt * 13.5));
            spearProjectile.position.copy(spearPos);
            if (spearCaughtPrey) {
              spearCaughtPrey.group.position.copy(spearPos);
            }
          }
        }
        if (spearTetherLine.visible) {
          const tAttr = spearTetherGeo.attributes.position as THREE.BufferAttribute;
          tAttr.setXYZ(0, aimOrigin.x, aimOrigin.y, aimOrigin.z);
          tAttr.setXYZ(1, spearPos.x, spearPos.y, spearPos.z);
          tAttr.needsUpdate = true;
        }
      }
      for (let i = 0; i < outdoorMixers.length; i++) {
        outdoorMixers[i]!.update(dt);
      }
      if (mode === "beach_concert" && concertGrooveFans.length > 0) {
        for (let i = 0; i < concertGrooveFans.length; i++) {
          const f = concertGrooveFans[i]!;
          f.group.position.y = f.baseY + Math.abs(Math.sin(elapsed * 4.2 + f.phase)) * 0.042;
          f.group.rotation.z = Math.sin(elapsed * 2.1 + f.phase) * 0.042;
          f.group.rotation.y = f.baseYaw + Math.sin(elapsed * 1.4 + f.phase) * 0.085;
        }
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
              frameToast = `🧤 门将鱼跃扑救将球挡出！瞄准另一侧空角再射（进球 ${score}）`;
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
            const tn = Math.min(1, t + 0.04);
            const nx = ballStart.x + (ballEnd.x - ballStart.x) * tn;
            const nz = ballStart.z + (ballEnd.z - ballStart.z) * tn;
            const ny = ballStart.y + (ballEnd.y - ballStart.y) * tn + Math.sin(tn * Math.PI) * 1.2;
            arrowMesh.visible = true;
            arrowMesh.position.set(bx, by, bz);
            arrowMesh.lookAt(courtAnchor.x + nx, courtAnchor.y + ny, courtAnchor.z + nz);
          }
        }
      } else {
        if (mode === "basketball") {
          // Bounce basketball dynamically off the floor beneath the player's LIVE RightHand bone world position!
          const rHand = actorGroup ? mixamoBone(actorGroup, "RightHand") : undefined;
          const bouncePhase = Math.abs(Math.sin(elapsed * 7.2));
          if (rHand) {
            rHand.getWorldPosition(_playerHandWorld);
            const handLocalX = _playerHandWorld.x - courtAnchor.x;
            const handLocalZ = _playerHandWorld.z - courtAnchor.z;
            const handLocalY = Math.max(0.45, _playerHandWorld.y - courtAnchor.y - 0.10);
            bBall.position.set(handLocalX, 0.13 + bouncePhase * (handLocalY - 0.13), handLocalZ);
          } else {
            const pYaw = actorGroup ? actorGroup.rotation.y : 0;
            const handOffX = Math.cos(pYaw) * -0.30 + Math.sin(pYaw) * 0.34;
            const handOffZ = -Math.sin(pYaw) * -0.30 + Math.cos(pYaw) * 0.34;
            bBall.position.set(lastBallPlayerLocal.x + handOffX, 0.13 + bouncePhase * 0.82, lastBallPlayerLocal.z + handOffZ);
          }
          bBall.rotation.x += dt * 5.2;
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
        const reward = wfPendingReward;
        wfPendingReward = null;
        const pose = wfPhase === "baiting"
          ? "fishing_bait"
          : wfPhase === "casting" || wfPhase === "charging"
            ? "fishing_cast"
            : wfPhase === "fighting"
              ? "fishing_fight"
              : wfPhase === "netting"
                ? "fishing_net"
                : wfPhase === "keepnet"
                  ? "fishing_keepnet"
                  : "fishing_hold";
        const poseT = wfPhase === "baiting"
          ? Math.min(1, wfPhaseT / 0.92)
          : wfPhase === "charging"
            ? wfCastPower * 0.34
            : wfPhase === "fighting"
              ? wfLineTension / 100
              : wfPhase === "netting"
                ? Math.min(1, wfPhaseT / 1.35)
                : wfPhase === "keepnet"
                  ? Math.min(1, wfPhaseT / 1.75)
                  : actionT;
        return {
          sportsPose: wfRodOnStand ? "none" : pose,
          sportsActionT: poseT,
          fishingReelSpeed: wfPhase === "fighting" && (wfHoldAction || wfReelPulse > 0)
            ? (wfFishSurging ? 5.5 : 10.5) : 0,
          ...(reward ? reward : {}),
        };
      }
      if (mode === "hunting") {
        const reward = huntPendingReward;
        huntPendingReward = null;
        const huntPoseT = huntCharging
          ? 0.06 + huntCharge * 0.36
          : sportsActionTimer > 0
            ? 0.44 + actionT * 0.56
            : huntAimingActive
              ? 0.08
              : 0;
        return {
          sportsPose: "archery_draw",
          sportsActionT: huntPoseT,
          ...(reward ? reward : {}),
        };
      }
      if (mode === "beach_concert") {
        concertPlayer.update(dt);
        const ccState = concertPlayer.getState();
        const spot = CONCERT_ROLE_SPOTS[ccState.playerRole];
        return {
          overridePlayerPos: {
            x: courtAnchor.x + spot.x,
            y: courtAnchor.y + spot.y,
            z: courtAnchor.z + spot.z,
            yaw: spot.yaw,
          },
          sportsPose:
            ccState.playerRole === "drums"
              ? "drums_play"
              : ccState.playerRole === "keys"
                ? "keys_play"
                : ccState.playerRole === "bass"
                  ? "bass_play"
                  : "guitar_play",
          sportsActionT: actionT,
        };
      }
      if (mode === "scuba_diving") {
        const turn = input.yawInput ?? 0;
        if (Math.abs(turn) > 0.01) {
          scubaYaw += turn * dt * 2.35;
        } else if (Number.isFinite(input.camYaw)) {
          const diff = input.camYaw + Math.PI - scubaYaw;
          scubaYaw += Math.atan2(Math.sin(diff), Math.cos(diff)) * (1 - Math.exp(-13 * dt));
        }
        const sin = Math.sin(scubaYaw), cos = Math.cos(scubaYaw);
        if (input.ascend || scubaEmergencyAscent) {
          scubaGrounded = false;
          scubaLandingRequested = false;
        }
        if (scubaDashTimer > 0) scubaDashTimer = Math.max(0, scubaDashTimer - dt);
        const boosting = scubaDashTimer > 0;
        const dashMult = boosting ? 1.65 : 1.0;
        const ascending = input.ascend || scubaEmergencyAscent;
        const manualVertical = Number(ascending) - Number(!ascending && (input.descend || scubaLandingRequested));
        const moveStrength = Math.hypot(input.moveX, input.moveZ);
        const maxSpeed = (scubaGrounded ? 2.85 : 4.65) * dashMult;
        const strafe = input.moveX / Math.max(1, moveStrength);
        const forward = boosting && moveStrength < 0.1 ? 1 : input.moveZ / Math.max(1, moveStrength);
        const strafeSpeed = strafe * maxSpeed * 0.94;
        const surgeSpeed = forward * maxSpeed * (forward < 0 ? 0.78 : 1);
        const braking = !boosting && moveStrength < 0.05;
        const swimResponse = braking ? 16 : 12;
        scubaVelocity.x = THREE.MathUtils.damp(scubaVelocity.x, -cos * strafeSpeed + sin * surgeSpeed, swimResponse, dt);
        scubaVelocity.z = THREE.MathUtils.damp(scubaVelocity.z, sin * strafeSpeed + cos * surgeSpeed, swimResponse, dt);
        // Look-aligned 3D free swimming: when swimming forward without manual ascend/descend keys,
        // follow camera pitch smoothly so looking down dives deeper and looking up surfaces naturally!
        const lookPitch = Number.isFinite(input.camPitch) ? input.camPitch! : 0;
        const lookVerticalSpeed =
          manualVertical === 0 && forward > 0.1 && Math.abs(lookPitch) > 0.08
            ? -Math.sin(lookPitch) * surgeSpeed * 0.72
            : 0;
        const verticalSpeed = scubaEmergencyAscent ? 3.2 : (manualVertical < 0 ? 3.1 : 2.9) * (boosting ? 1.25 : 1);
        const targetVy = manualVertical !== 0 ? manualVertical * verticalSpeed : lookVerticalSpeed;
        scubaVelocity.y = THREE.MathUtils.damp(scubaVelocity.y, targetVy, 12, dt);
        const localDepth = scubaDepth - scubaSeabedY;
        const nextX = scubaOffset.x + scubaVelocity.x * dt;
        const nextZ = scubaOffset.y + scubaVelocity.z * dt;
        if (!hitsReefRock(nextX, localDepth, scubaOffset.y)) scubaOffset.x = nextX;
        else scubaVelocity.x = 0;
        if (!hitsReefRock(scubaOffset.x, localDepth, nextZ)) scubaOffset.y = nextZ;
        else scubaVelocity.z = 0;
        const maxDiveRadius = typeof window !== "undefined" ? 220 : 8;
        scubaOffset.clampLength(0, maxDiveRadius);
        const nextDepth = scubaDepth + scubaVelocity.y * dt;
        const bootClearance = 0.09;
        const diveDistNow = scubaOffset.length();
        const floorHereY = scubaSeabedY + (diveDistNow <= 52 ? 0 : seabedLocalY(scubaOffset.x, scubaOffset.y));
        const bottom = floorHereY + bootClearance;
        const clampedDepth = THREE.MathUtils.clamp(nextDepth, bottom, -0.95);
        if (!hitsReefRock(scubaOffset.x, clampedDepth - scubaSeabedY, scubaOffset.y)) scubaDepth = clampedDepth;
        if (!input.ascend && scubaDepth <= bottom + 0.001) {
          scubaGrounded = true;
          scubaLandingRequested = false;
        }
        if (nextDepth !== scubaDepth) scubaVelocity.y = 0;
        scubaStrafe = THREE.MathUtils.damp(scubaStrafe, strafe, 10, dt);
        scubaRoll = THREE.MathUtils.damp(scubaRoll, -turn * 0.25 + strafe * 0.34, 9, dt);
        const trimTarget = 0.72 + Math.max(0, forward) * 0.62 - Math.max(0, -forward) * 0.24
          - scubaVelocity.y * 0.19 + (boosting ? 0.12 : 0);
        scubaTrim = THREE.MathUtils.damp(scubaTrim, THREE.MathUtils.clamp(trimTarget, 0.28, 1.63), 9, dt);
        // Live scuba oxygen tank management (refills smoothly near surface y > -1.35m)
        if (scubaDepth > -1.35) {
          scubaEmergencyAscent = false;
          scubaOxygen = Math.min(100, scubaOxygen + dt * 26);
        } else scubaOxygen = Math.max(12, scubaOxygen - dt * 1.1);
        const reward = scubaPendingReward;
        scubaPendingReward = null;
        return {
          overridePlayerPos: { x: courtAnchor.x + scubaOffset.x, y: scubaDepth, z: courtAnchor.z + scubaOffset.y, yaw: scubaYaw },
          sportsPose: "spearfishing",
          sportsActionT: actionT,
          scubaMotion: {
            effort: Math.min(1, scubaVelocity.length() / maxSpeed + (boosting ? 0.25 : 0)),
            grounded: scubaGrounded,
            floorY: scubaSeabedY,
            pitch: scubaTrim,
            roll: scubaRoll,
            strafe: scubaStrafe,
            boosting,
          },
          ...(reward ? reward : {}),
        };
      }
      if (mode === "wild_hiking" || mode === "expedition") {
        return { sportsPose: "hiking_pole", sportsActionT: actionT };
      }
      if (mode === "camping") {
        if (campEatTimer > 0) {
          campEatTimer = Math.max(0, campEatTimer - dt);
          const eatT = THREE.MathUtils.clamp(1 - campEatTimer / CAMP_EAT_DUR, 0, 1);
          return { sportsPose: campEatPose, sportsActionT: eatT };
        }
        return { sportsPose: sportsActionTimer > 0 ? "camp_roast" : "none", sportsActionT: actionT };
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
        ...(mode === "wild_fishing" ? {
          wildFishing: {
            phase: wfPhase,
            castPower: Math.round(wfCastPower * 100),
            aimAngleDeg: Math.round((wfAimAngle * 180) / Math.PI),
            fightProgress: Math.round(wfFightProgress),
            lineTension: Math.round(wfLineTension),
            fishSurging: wfFishSurging,
            keepnetCount: wfKeepnetCount,
            rodOnStand: wfRodOnStand,
            hasBait: wfHasBait,
            speciesName: wfSpecies.name,
          },
        } : {}),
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
        ...(mode === "beach_concert" ? { concert: concertPlayer.getState() } : {}),
        ...(mode === "hunting" ? {
          hunting: {
            charging: huntCharging,
            chargePct: Math.round(huntCharge * 100),
            aimPitchDeg: Math.round((huntAimPitch * 180) / Math.PI),
            eagleEye: eagleEyeTimer > 0,
            boarsHit: huntWolvesHit,
            snakesHit: huntFoxesHit,
            deerHit: huntDeerHit,
            targetsHit: huntTargetsHit,
            lockedName: huntLockedName,
            lockedDist: huntLockedDist,
            nearestPreyName: huntNearestPreyName,
            nearestPreyDist: huntNearestPreyDist,
            nearestPreyBearing: huntNearestPreyBearing,
            chasingCount: huntChasingCount,
          },
        } : {}),
        ...(mode === "scuba_diving" ? {
          spearfishing: {
            oxygenPct: Math.round(scubaOxygen),
            depthM: Math.max(0.5, Math.round(Math.abs(scubaDepth) * 10) / 10),
            grouperCaught: scubaGrouperCaught,
            fishCaught: scubaFishCaught,
            lobsterCaught: scubaLobsterCaught,
            crabCaught: scubaCrabCaught,
            pearlsFound: scubaPearlsFound,
            lockedName: spearLockedLabel,
            nearGatherPrompt: scubaNearGatherPrompt,
            sharkWarning: scubaEmergencyAscent ? "氧气告急 · 紧急上浮"
              : attackingShark ? (() => {
                const dx = attackingShark.group.position.x - scubaOffset.x;
                const dz = attackingShark.group.position.z - scubaOffset.y;
                const forward = dx * Math.sin(scubaYaw) + dz * Math.cos(scubaYaw);
                const side = dx * Math.cos(scubaYaw) - dz * Math.sin(scubaYaw);
                const direction = Math.abs(side) > Math.abs(forward)
                  ? (side > 0 ? "右侧" : "左侧") : (forward > 0 ? "前方" : "后方");
                return `${direction} · ${attackingShark.name}${sharkWarningTime > 0 ? "蓄势" : "冲刺中"} · A/D 横游，R/C 换深度，F 加速`;
              })() : "",
            sharkDodges,
            harpoonState: spearState,
          },
        } : {}),
        ...(mode === "helicopter" ? {
          helicopterLanded: helicopterRoofContact !== undefined || craftAltOffset <= 0.85,
          helicopterRoofBelowM,
        } : {}),
        ...(parkedHelicopter ? { parkedHelicopter: { ...parkedHelicopter } } : {}),
        ...(mode === "camping" ? { campTableItems: camp.getTableItems() } : {}),
        flyingCarPreparing: mode === "flying_car" && pendingFlightVisuals.has("evtol"),
        lastEventText,
      };
    },

    playConcertSong(songId?: string) {
      const song = concertPlayer.play(songId);
      score += 20;
      spawnVfxBurst(courtAnchor.x, courtAnchor.y + 2.8, courtAnchor.z - 4.5, 0xfacc15, 20, 6.0, 2.0, 0xec4899);
      return { title: song.title, toast: `🎵 正在完整演奏《${song.title}》（${song.artistStyle} · ${song.bpm} BPM）` };
    },
    toggleConcertSong() {
      const playingNow = concertPlayer.toggle();
      return { playing: playingNow, toast: playingNow ? "▶️ 已继续演奏歌曲！" : "⏸️ 已暂停伴奏，可随时继续或换歌。" };
    },
    nextConcertSong() {
      const song = concertPlayer.next();
      spawnVfxBurst(courtAnchor.x, courtAnchor.y + 2.8, courtAnchor.z - 4.5, 0x38bdf8, 18, 5.5, 2.0, 0xa855f7);
      return { title: song.title, toast: `⏭️ 已切换下一首：《${song.title}》` };
    },
    toggleConcertBandPart(part: keyof ConcertBandMix) {
      const bandMix = concertPlayer.toggleBandPart(part);
      const label = part === "drums" ? "🥁 架子鼓手" : part === "bass" ? "🎸 电贝斯手" : part === "keys" ? "🎹 键盘手" : "🎤 主旋律";
      return {
        bandMix,
        toast: bandMix[part] ? `${label} 已加入舞台合奏！` : `${label} 已静音休整（可随时重新开启）`,
      };
    },
    setConcertBandRole(role: ConcertBandRole) {
      concertPlayer.setPlayerRole(role);
      const label =
        role === "vocal_guitar" ? "🎸 吉他主唱（舞台 C 位）"
          : role === "drums" ? "🥁 架子鼓手（舞台后中鼓台）"
            : role === "bass" ? "🎸 电贝斯手（舞台左侧音箱位）"
              : "🎹 键盘手（舞台右侧合成器位）";
      return {
        role,
        toast: `🎵 你已切换担任 ${label}！其余 3 个乐队位置已由 NPC 乐手自动补位（联机时好友可共同选位合奏）！`,
      };
    },
    addConcertCustomSong(name: string, objectUrl: string) {
      const meta = concertPlayer.addCustomFile(name, objectUrl);
      return { title: meta.title, toast: `🎧 已导入并开始现场播放本地歌曲：《${meta.title}》！` };
    },

    dispose() {
      supportedRod.removeFromParent();
      disposeFishingRod(supportedRod);
      fishKeepnet.clearFish();
      clearParkedHeliRoofCollider();
      camp.clear();
      clearPortableGoal();
      disposed = true;
      evtolWheelRig?.dispose();
      concertPlayer.stop();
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
