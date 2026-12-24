// Bay Area Life 2.0 — Stage 1 slice: NPC group (6–10 people).
//
// Brain from 1.0's npc.ts (personaOf / scheduleOf / chatReply /
// greetLine — pure logic, reused as-is); legs via Recast Crowd when it
// exists, with a kinematic straight-line fallback so the slice still
// walks before nav.ts lands. SEAM: NavMeshLike / CrowdLike are
// structural mirrors of the nav.ts contracts (buildNavMesh /
// createCrowd). NPC simulation stays CLIENT-SIDE in the slice (audit
// §2.5: server-side NPCs are a Stage 2 decision).
//
// Cast (8, from 1.0's NPCS so personas/schedules match the neighbours
// lee already knows): 2 commuters, 1 patrolling guard, 1 shopkeeper
// stationed in the shop, 2 wanderers, 2 couriers tied to the delivery
// task. Each NPC gets a Quaternius GLB clone when the rig loaded, else
// a makeFigure body with a faceSpecFor(name) face.

import * as THREE from "three";
import { actorHeading } from "./actorFacing";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { PhysicsWorld } from "../physics";
import { setGroundedKinematicTarget } from "./kinematicGround";
import { NPCS } from "../../data";
import type { Npc } from "../../data";
import { chatReply, greetLine, memOf, scheduleOf } from "../../npc";
import type { ChatAction, ChatOutcome, DayContext, MemMap, NpcMem } from "../../npc";
import { addAccessory } from "../../figure";
import type { CharacterActor, CharacterRig, CharacterVariant, Vec3Like } from "./character";
import { applyCyclingLimbIK, loadCharacterRig } from "./character";
import { alignRideSeat, buildRideContacts, sampleRideContacts } from "./rideContacts";
import { createGLTFLoader } from "./modelLoader";
import { simplifyVehicleGlass } from "./vehicleRig";
import type { SliceFixture, SliceRoad } from "../cityData";
import { isElevatedRoad, roadWidth, sidewalkWidth, SIDEWALK_Y } from "../render/roads";
import { browserFrameCallbacks, type WorldFrameCallbacks } from "../render/worldFrameQueue";
import { attachWearableToActor } from "./wearableAccessories";
import { isInsideTicketedScenicPark } from "../render/gbaScenicParks";
import { generateProceduralGbaCitizens } from "./npcIdentityGenerator";

export type NpcRole = "commuter" | "guard" | "shopkeeper" | "wanderer" | "courier";

/**
 * Structural mirrors of the nav.ts contracts — tuple points, exactly as
 * built by buildNavMesh / createCrowd: findPath takes [x, z] pairs,
 * randomPointNear returns [x, z] | null (off-mesh), Crowd.position
 * returns [x, z].
 */
export interface NavMeshLike {
  findPath(from: [number, number], to: [number, number]): [number, number][];
  randomPointNear(x: number, z: number, r: number): [number, number] | null;
}
export interface CrowdLike {
  addAgent(x: number, z: number): number;
  goto(id: number, x: number, z: number): void;
  position(id: number): [number, number];
  update(dt: number, focus?: Vec3Like, visible?: boolean): void;
  /** Notify street NPCs of rainy weather so pedestrians briskly hurry / seek shelter. */
  setRainy?(active: boolean): void;
}

export interface NpcCastEntry {
  npc: Npc;
  role: NpcRole;
  /** Where the NPC starts / returns to. */
  home: Vec3Like;
  /** Patrol / commute endpoints. Guards loop them; commuters ping-pong. */
  waypoints?: Vec3Like[];
  /** Shopkeeper post (inside the shop). Defaults to home. */
  post?: Vec3Like;
}

export interface SliceAnchors {
  office: Vec3Like;
  shop: Vec3Like;
  plaza: Vec3Like;
  residential: Vec3Like;
  street: Vec3Like[];
}

/**
 * The slice cast, built from 1.0's NPCS. The second courier ("小辉")
 * is a new local Npc record — personaOf/scheduleOf are deterministic
 * from name+job, so he gets a real persona without a 1.0 entry.
 */
export function buildSliceCast(anchors: SliceAnchors, cityId: "sz" | "hk" | "hz" = "sz"): NpcCastEntry[] {
  const byName = (name: string): Npc => {
    const n = NPCS.find((x) => x.name === name);
    if (!n) throw new Error(`[world2] NPCS has no ${name}`);
    return n;
  };
  const xiaoHui: Npc = {
    name: "小辉",
    job: "外卖骑手",
    emoji: "🛵",
    color: 0x22c55e,
    line: "刚入行三个月，跑单全靠导航，熟客都说他笑起来像刚出锅的包子。",
    outfit: "绿色骑手服 + 头盔，保温箱不离身",
    shirt: 0x22c55e,
    pants: 0x2e3440,
    accessory: "helmet",
    gender: "male", build: "slim", height: 1.03, skinTone: 0xd9a06f, hairColor: 0x201a18, faceStyle: "freckles", hairStyle: "cropped",
    behavior: "commute",
    preferTypes: ["food", "transit"],
    cities: ["sz"],
  };
  // Explicit character sheets keep gender, body proportions and coloring
  // tied to identity across sessions/cities; no round-robin model assignment.
  const visual: Record<string, Pick<Npc, "gender" | "build" | "height" | "skinTone" | "hairColor" | "faceStyle" | "hairStyle">> = {
    "小美": { gender: "female", build: "slim", height: 0.98, skinTone: 0xe8b88a, hairColor: 0x3b2922, faceStyle: "freckles", hairStyle: "ponytail" },
    "阿琳": { gender: "female", build: "average", height: 1.02, skinTone: 0xf2c79b, hairColor: 0x241c18, faceStyle: "glasses", hairStyle: "bun" },
    "陈伯": { gender: "male", build: "heavy", height: 0.96, skinTone: 0xc98d5f, hairColor: 0x55504b, faceStyle: "glasses", hairStyle: "cropped" },
    "大芬姐": { gender: "female", build: "heavy", height: 0.94, skinTone: 0xd9a06f, hairColor: 0x1a1a22, faceStyle: "none", hairStyle: "curls" },
    "子健": { gender: "male", build: "slim", height: 1.04, skinTone: 0xe8b88a, hairColor: 0x2b2118, faceStyle: "none", hairStyle: "curls" },
    "Lisa": { gender: "female", build: "slim", height: 1.05, skinTone: 0xf6d7b0, hairColor: 0x8a5a2e, faceStyle: "none", hairStyle: "long" },
    "阿强": { gender: "male", build: "broad", height: 1.02, skinTone: 0xc98d5f, hairColor: 0x1a1a22, faceStyle: "beard", hairStyle: "cropped" },
    "林婶": { gender: "female", build: "heavy", height: 0.93, skinTone: 0xd9a06f, hairColor: 0x2b2118, faceStyle: "glasses", hairStyle: "bun" },
    "郭叔": { gender: "male", build: "heavy", height: 0.95, skinTone: 0xc98d5f, hairColor: 0x4a3226, faceStyle: "beard", hairStyle: "cropped" },
    "阿海": { gender: "male", build: "broad", height: 1.03, skinTone: 0xc98d5f, hairColor: 0x2b2118, faceStyle: "beard", hairStyle: "curls" },
    "秀姐": { gender: "female", build: "average", height: 1.01, skinTone: 0xe8b88a, hairColor: 0x2b2118, faceStyle: "freckles", hairStyle: "ponytail" },
    "小黄": { gender: "male", build: "average", height: 1.04, skinTone: 0xd9a06f, hairColor: 0x1a1a22, faceStyle: "none", hairStyle: "cropped" },
    "何伯": { gender: "male", build: "heavy", height: 0.92, skinTone: 0xc98d5f, hairColor: 0x6b6b6b, faceStyle: "glasses", hairStyle: "cropped" },
    "华哥": { gender: "male", build: "average", height: 1.01, skinTone: 0xd9a06f, hairColor: 0x2b2118, faceStyle: "none", hairStyle: "curls" },
    "阿May": { gender: "female", build: "slim", height: 1.04, skinTone: 0xf2c79b, hairColor: 0x241c18, faceStyle: "glasses", hairStyle: "long" },
    "强哥": { gender: "male", build: "broad", height: 1.02, skinTone: 0xd9a06f, hairColor: 0x4a3226, faceStyle: "beard", hairStyle: "curls" },
    "婆婆珍": { gender: "female", build: "heavy", height: 0.91, skinTone: 0xc98d5f, hairColor: 0x55504b, faceStyle: "glasses", hairStyle: "bun" },
    "船长辉": { gender: "male", build: "broad", height: 1.05, skinTone: 0xc98d5f, hairColor: 0x241c18, faceStyle: "beard", hairStyle: "cropped" },
    "肥妈": { gender: "female", build: "heavy", height: 0.92, skinTone: 0xd9a06f, hairColor: 0x1a1a22, faceStyle: "none", hairStyle: "long" },
  };
  const identity = (npc: Npc): Npc => ({ ...npc, ...visual[npc.name] });
  // Additional authored GBA street crowd citizens (commuters, shoppers, tourists,
  // engineers, joggers, students, aunties & couriers) so city sidewalks feel truly
  // lively ("人山人海") while keeping distinct, stable physical identities.
  const buildCrowdExtras = (city: "sz" | "hk" | "hz", spots: Vec3Like[]): NpcCastEntry[] => {
    const pick = (i: number) => spots[i % Math.max(1, spots.length)] ?? anchors.plaza;
    const extras: Array<{ npc: Npc; role: NpcRole }> = [
      { role: "commuter", npc: { name: "林浩", job: "算法工程师", emoji: "💻", color: 0x2563eb, line: "刚开完需求评审，下楼买杯冰美式续命。", outfit: "深蓝Polo + 休闲裤", shirt: 0x1e3a5f, pants: 0x1f2937, accessory: "glasses", gender: "male", build: "average", height: 1.02, skinTone: 0xe2b48b, hairColor: 0x1d1917, faceStyle: "glasses", hairStyle: "cropped", behavior: "commute", preferTypes: ["office", "food"], cities: [city] } },
      { role: "commuter", npc: { name: "周怡", job: "产品经理", emoji: "📱", color: 0xe11d48, line: "今天天气真好，顺路去万象天地逛一圈。", outfit: "米白针织衫 + 阔腿裤", shirt: 0xf3e8d8, pants: 0x334155, accessory: "none", gender: "female", build: "slim", height: 0.99, skinTone: 0xf1c79d, hairColor: 0x2b1e18, faceStyle: "none", hairStyle: "long", behavior: "commute", preferTypes: ["shop", "office"], cities: [city] } },
      { role: "wanderer", npc: { name: "吴叔", job: "退休教师", emoji: "🍵", color: 0x475569, line: "饭后走一走，湾区这几年变化真是日新月异。", outfit: "浅灰衬衫 + 卡其裤", shirt: 0x94a3b8, pants: 0x6b5b4b, accessory: "cap", gender: "male", build: "average", height: 0.96, skinTone: 0xd2996d, hairColor: 0x5c5854, faceStyle: "glasses", hairStyle: "cropped", behavior: "wander", preferTypes: ["plaza", "park"], cities: [city] } },
      { role: "wanderer", npc: { name: "郑琪", job: "摄影博主", emoji: "📷", color: 0xf59e0b, line: "这边街景光线绝了，拍几张城市街拍发小红书。", outfit: "焦糖外套 + 牛仔裤", shirt: 0xb45309, pants: 0x2b4560, accessory: "cap", gender: "female", build: "slim", height: 1.01, skinTone: 0xebbc91, hairColor: 0x3f271b, faceStyle: "freckles", hairStyle: "ponytail", behavior: "wander", preferTypes: ["plaza", "shop"], cities: [city] } },
      { role: "commuter", npc: { name: "许明", job: "金融分析师", emoji: "💼", color: 0x0f172a, line: "刚从高新区出来，准备坐地铁回福田。", outfit: "深灰西装 + 领带", shirt: 0x334155, pants: 0x111827, accessory: "glasses", gender: "male", build: "broad", height: 1.05, skinTone: 0xdca77a, hairColor: 0x171514, faceStyle: "glasses", hairStyle: "cropped", behavior: "commute", preferTypes: ["office", "transit"], cities: [city] } },
      { role: "wanderer", npc: { name: "唐欣", job: "大学生", emoji: "🎒", color: 0xec4899, line: "周末和同学约在附近喝手打柠檬茶！", outfit: "樱花粉卫衣 + 运动裤", shirt: 0xf472b6, pants: 0x374151, accessory: "none", gender: "female", build: "slim", height: 0.97, skinTone: 0xf5cfb0, hairColor: 0x221b18, faceStyle: "none", hairStyle: "ponytail", behavior: "wander", preferTypes: ["shop", "food"], cities: [city] } },
      { role: "commuter", npc: { name: "阿杰", job: "同城物流专员", emoji: "📦", color: 0x0284c7, line: "午高峰单子爆了，一路绿灯最爽！", outfit: "蓝色冲锋衣 + 休闲裤", shirt: 0x0284c7, pants: 0x1e293b, accessory: "cap", gender: "male", build: "slim", height: 1.01, skinTone: 0xd09262, hairColor: 0x1c1715, faceStyle: "none", hairStyle: "cropped", behavior: "commute", preferTypes: ["food", "office"], cities: [city] } },
      { role: "wanderer", npc: { name: "方姨", job: "街坊邻居", emoji: "🛍️", color: 0x16a34a, line: "刚去菜市场买了新鲜烧鹅，顺路逛逛。", outfit: "薄荷绿上衣 + 黑裤", shirt: 0x2e7d62, pants: 0x1f2937, accessory: "none", gender: "female", build: "heavy", height: 0.94, skinTone: 0xd8a074, hairColor: 0x2a2320, faceStyle: "glasses", hairStyle: "bun", behavior: "wander", preferTypes: ["shop", "residential"], cities: [city] } },
      { role: "commuter", npc: { name: "梁宇", job: "硬件架构师", emoji: "🔧", color: 0x0ea5e9, line: "下午去华强北拿样片，先在街口走两步。", outfit: "藏青夹克 + 深蓝牛仔", shirt: 0x1d4ed8, pants: 0x1e3a5f, accessory: "none", gender: "male", build: "broad", height: 1.04, skinTone: 0xd59a6b, hairColor: 0x1a1715, faceStyle: "beard", hairStyle: "cropped", behavior: "commute", preferTypes: ["office", "transit"], cities: [city] } },
      { role: "wanderer", npc: { name: "沈悦", job: "设计师", emoji: "🎨", color: 0x8b5cf6, line: "路边的花树和玻璃幕墙配起来很有质感。", outfit: "薰衣草衬衫 + 白裤", shirt: 0x7c3aed, pants: 0xe2e8f0, accessory: "none", gender: "female", build: "average", height: 1.00, skinTone: 0xefc296, hairColor: 0x312119, faceStyle: "none", hairStyle: "curls", behavior: "wander", preferTypes: ["plaza", "shop"], cities: [city] } },
      { role: "commuter", npc: { name: "高翔", job: "健身教练", emoji: "🏃", color: 0xef4444, line: "每天街区慢跑五公里，状态拉满！", outfit: "暗红运动衫 + 黑色运动裤", shirt: 0xb91c1c, pants: 0x111827, accessory: "cap", gender: "male", build: "broad", height: 1.06, skinTone: 0xc98b5b, hairColor: 0x181513, faceStyle: "none", hairStyle: "cropped", behavior: "commute", preferTypes: ["park", "plaza"], cities: [city] } },
      { role: "wanderer", npc: { name: "罗薇", job: "湾区游客", emoji: "🗺️", color: 0x14b8a6, line: "从广州坐高铁过来玩，这边街道好干净啊。", outfit: "海蓝连衣裙 + 帆布鞋", shirt: 0x0d9488, pants: 0x1e293b, accessory: "cap", gender: "female", build: "slim", height: 0.98, skinTone: 0xf2c8a0, hairColor: 0x261d19, faceStyle: "none", hairStyle: "long", behavior: "wander", preferTypes: ["plaza", "park"], cities: [city] } },
      { role: "commuter", npc: { name: "蔡老板", job: "跨境贸易商", emoji: "🤝", color: 0x64748b, line: "刚谈完一笔深港物流单，今晚请客喝早茶。", outfit: "浅卡其西装 + 深裤", shirt: 0xa8967c, pants: 0x27272a, accessory: "none", gender: "male", build: "heavy", height: 1.00, skinTone: 0xd39869, hairColor: 0x2b2623, faceStyle: "beard", hairStyle: "cropped", behavior: "commute", preferTypes: ["office", "food"], cities: [city] } },
      { role: "wanderer", npc: { name: "叶彤", job: "咖啡师", emoji: "☕", color: 0xd97706, line: "今天的手冲耶加雪菲香气特别足，欢迎来尝！", outfit: "燕麦围裙装 + 深棕裤", shirt: 0xd6bfa2, pants: 0x3f2e22, accessory: "none", gender: "female", build: "average", height: 0.99, skinTone: 0xebc095, hairColor: 0x38251a, faceStyle: "freckles", hairStyle: "bun", behavior: "wander", preferTypes: ["food", "shop"], cities: [city] } },
      { role: "commuter", npc: { name: "赵磊", job: "前端开发", emoji: "🎧", color: 0x059669, line: "戴着耳机通勤，感觉整条街都是BGM。", outfit: "墨绿卫衣 + 黑裤", shirt: 0x15803d, pants: 0x18181b, accessory: "cap", gender: "male", build: "slim", height: 1.03, skinTone: 0xe3b58c, hairColor: 0x1f1a17, faceStyle: "none", hairStyle: "curls", behavior: "commute", preferTypes: ["office", "transit"], cities: [city] } },
      { role: "wanderer", npc: { name: "韩雪", job: "律师", emoji: "⚖️", color: 0x4f46e5, line: "趁午休出来晒晒太阳，透透气。", outfit: "靛蓝衬衫 + 西裤", shirt: 0x3730a3, pants: 0x1e293b, accessory: "glasses", gender: "female", build: "slim", height: 1.03, skinTone: 0xf4cca6, hairColor: 0x1c1715, faceStyle: "glasses", hairStyle: "long", behavior: "wander", preferTypes: ["office", "plaza"], cities: [city] } },
    ];
    return extras.map((item, idx) => ({
      npc: item.npc,
      role: item.role,
      home: pick(idx),
      waypoints: [pick(idx), pick(idx + 2), pick(idx + 4)],
    }));
  };
  if (cityId === "hk") {
    const s0 = anchors.street[0] ?? anchors.plaza;
    const s1 = anchors.street[1] ?? anchors.plaza;
    const s2 = anchors.street[2] ?? anchors.plaza;
    const spots = [s0, s1, s2, anchors.plaza, anchors.office, anchors.residential, anchors.shop];
    return [
      { npc: identity(byName("阿May")), role: "commuter", home: anchors.residential, waypoints: [anchors.residential, anchors.office] },
      { npc: identity(byName("华哥")), role: "shopkeeper", home: anchors.shop, post: anchors.shop },
      { npc: identity(byName("强哥")), role: "courier", home: s0, waypoints: [s0, anchors.office, s1, anchors.shop] },
      { npc: identity(byName("婆婆珍")), role: "shopkeeper", home: anchors.plaza, post: anchors.plaza },
      { npc: identity(byName("船长辉")), role: "wanderer", home: anchors.plaza, waypoints: [anchors.plaza, s2] },
      { npc: identity(byName("肥妈")), role: "wanderer", home: anchors.residential, waypoints: [anchors.residential, anchors.plaza] },
      ...buildCrowdExtras("hk", spots),
      ...generateProceduralGbaCitizens("hk", spots, 6),
    ];
  }
  if (cityId === "hz") {
    const s0 = anchors.street[0] ?? anchors.plaza;
    const s1 = anchors.street[1] ?? anchors.plaza;
    const s2 = anchors.street[2] ?? anchors.plaza;
    const spots = [s0, s1, s2, anchors.plaza, anchors.office, anchors.residential, anchors.shop];
    return [
      { npc: identity(byName("林婶")), role: "commuter", home: anchors.residential, waypoints: [anchors.residential, anchors.shop] },
      { npc: identity(byName("郭叔")), role: "shopkeeper", home: anchors.shop, post: anchors.shop },
      { npc: identity(byName("阿海")), role: "wanderer", home: anchors.plaza, waypoints: [anchors.plaza, s0] },
      { npc: identity(byName("秀姐")), role: "shopkeeper", home: anchors.residential, post: anchors.residential },
      { npc: identity(byName("小黄")), role: "commuter", home: anchors.residential, waypoints: [anchors.residential, anchors.office, s1] },
      { npc: identity(byName("何伯")), role: "wanderer", home: anchors.plaza, waypoints: [anchors.plaza, s2] },
      ...buildCrowdExtras("hz", spots),
      ...generateProceduralGbaCitizens("hz", spots, 6),
    ];
  }
  const street = anchors.street;
  const s0 = street[0] ?? anchors.plaza;
  const s1 = street[1] ?? anchors.plaza;
  const s2 = street[2] ?? anchors.plaza;
  const s3 = street[3] ?? anchors.plaza;
  const spots = [...street, anchors.plaza, anchors.office, anchors.residential, anchors.shop];
  return [
    { npc: identity(byName("小美")), role: "commuter", home: anchors.residential, waypoints: [anchors.residential, anchors.office] },
    { npc: identity(byName("阿琳")), role: "commuter", home: anchors.residential, waypoints: [anchors.residential, anchors.office] },
    { npc: identity(byName("陈伯")), role: "guard", home: anchors.plaza, waypoints: [anchors.plaza, s0, anchors.office, s1] },
    { npc: identity(byName("大芬姐")), role: "shopkeeper", home: anchors.shop, post: anchors.shop },
    { npc: identity(byName("子健")), role: "wanderer", home: anchors.plaza },
    { npc: identity(byName("Lisa")), role: "wanderer", home: anchors.office },
    { npc: identity(byName("阿强")), role: "courier", home: anchors.shop, waypoints: [anchors.shop, anchors.office] },
    { npc: xiaoHui, role: "courier", home: anchors.shop, waypoints: [anchors.shop, s2, anchors.office, s3] },
    ...buildCrowdExtras("sz", spots),
    ...generateProceduralGbaCitizens("sz", spots, 8),
  ];
}

export interface NpcActorState {
  id: string;
  name: string;
  job: string;
  role: NpcRole;
  emoji: string;
  schedule: string;
  rel: number;
  position: Vec3Like;
}

export type NpcBrawlWeapon = "fist" | "knife" | "staff" | "pistol";

export interface NpcBrawlEvent {
  attackerName: string;
  targetName: string;
  weapon: NpcBrawlWeapon;
  from: Vec3Like;
  to: Vec3Like;
  damage: number;
  killed: boolean;
}

export interface NpcGroupOpts {
  scene: THREE.Scene;
  physics?: PhysicsWorld;
  groundHeight?: (x: number, z: number) => number;
  roadFrames?: WorldFrameCallbacks;
  appearanceFrames?: WorldFrameCallbacks;
  rig: CharacterRig;
  /** Prepare pedestrian and vehicle assets ahead of their first visible draw. */
  warmObject?: (object: THREE.Object3D, onReady: () => void, priority?: boolean | "street", prepareMorphs?: boolean) => (() => void) | void;
  streetVariants?: readonly CharacterVariant[];
  crowd: CrowdLike | null;
  nav: NavMeshLike | null;
  /** Uses the shared streamed building index to discard paths through walls. */
  isRoadBlocked?: (a: [number, number], b: [number, number]) => boolean;
  /** Runtime point obstacle check (e.g. 3D scenic ticket booths) so NPCs never step inside walls. */
  isObstaclePoint?: (x: number, z: number, pad?: number) => boolean;
  /** Reuses the live traffic signal phase when an NPC approaches a crossing. */
  isPedestrianCrossingOpen?: (point: { x: number; z: number }, heading: number) => boolean;
  cast: NpcCastEntry[];
  deliveryStops?: { shop: Vec3Like; customer: Vec3Like };
  playerName?: string;
  memories?: MemMap;
  onTalk?: (name: string, action: ChatAction, outcome: ChatOutcome) => void;
  onBrawlHit?: (event: NpcBrawlEvent) => void;
  /** Fired when a vehicle knocks down & injures a pedestrian so 120 ambulance can dispatch. */
  onNpcVehicleInjured?: (info: { name: string; x: number; z: number; severe: boolean }) => void;
}

export interface NpcCombatTarget {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  hp: number;
  alive: boolean;
}

export interface NpcGroup {
  readonly actors: NpcActorState[];
  /** Stable live pedestrian positions for traffic yielding (no per-frame copy). */
  pedestrianPositions(): readonly Vec3Like[];
  combatTargets(): NpcCombatTarget[];
  hitNpc(id: string, damage: number, impulse: { x: number; z: number }): {
    hit: boolean;
    killed: boolean;
    hp: number;
    name: string;
    position: Vec3Like;
    retaliates: boolean;
    loot?: { cash: number; weaponId?: string; weaponName?: string };
  } | null;
  /** GTA-style hijack of a nearby courier NPC's e-bike (<= maxDist m). */
  nearbyCourierScooters(pos: { x: number; z: number }, maxDist?: number): Array<{ id: string; label: string; dist: number; x: number; z: number }>;
  hijackCourierScooter(playerPos: { x: number; z: number }, maxDist?: number, targetId?: string): {
    x: number;
    z: number;
    heading: number;
    riderName: string;
    floorY: number;
    visual: THREE.Group;
    seat: THREE.Vector3 | null;
  } | null;
  /** Pair two nearby NPCs into a live armed street duel (fist / knife / staff / pistol). */
  startStreetBrawl(origin: Vec3Like, weapon?: NpcBrawlWeapon): { fighterA: string; fighterB: string; weapon: NpcBrawlWeapon } | null;
  /** Cause nearby pedestrians to panic, dodge, and sprint away from gunfire/explosions/carjacking. */
  triggerCombatPanic(origin: { x: number; z: number }, radius: number, isExplosion?: boolean): number;
  update(dt: number, focus?: Vec3Like, visible?: boolean): void;
  /** Notify street NPCs of rainy weather so pedestrians briskly hurry / seek shelter. */
  setRainy?(active: boolean): void;
  nearest(pos: Vec3Like, radius: number): NpcActorState | null;
  talk(id: string, action: ChatAction): { reply: string; relDelta: number } | null;
  greet(id: string): string | null;
  /** Animate a small head movement while browser TTS speaks the NPC line. */
  speak(id: string, durationSec: number): void;
  memories(): MemMap;
  /** Send a courier to a point (delivery task: pickup, then dropoff). */
  sendCourierTo(point: Vec3Like): string | null;
  /** Update the player's display name live so all street NPCs address the player by their chosen name. */
  setPlayerName(name: string): void;
  /** Rebase ambient pedestrians onto the currently streamed city's local roads. */
  setLocalRoads(roads: readonly SliceRoad[], focus: Vec3Like, crossings?: readonly SliceFixture[]): void;
  setPerfMode?(enabled: boolean): void;
  /** Called when 120 ambulance finishes on-site treatment & transports an injured NPC to hospital. */
  resolveInjuredNear(x: number, z: number, radius?: number): string | null;
  dispose(): void;
}

interface LiveNpc {
  entry: NpcCastEntry;
  actor: CharacterActor;
  mem: NpcMem;
  agentId: number | null;
  injuredUntil?: number;
  /** Kinematic fallback position when there is no Crowd. */
  pos: Vec3Like;
  target: Vec3Like | null;
  waypointIdx: number;
  dwellUntil: number;
  talkedToday: boolean;
  lastSpeed: number;
  visualPace?: number;
  walking?: boolean;
  speakingUntil: number;
  head: THREE.Object3D | null;
  headBaseRotation: THREE.Euler | null;
  previousRoadNode: string | null;
  collisionBody?: ReturnType<PhysicsWorld["world"]["createRigidBody"]>;
  fall: { until: number; x: number; z: number; angle: number } | null;
  hp: number;
  deadUntil: number;
  rival: LiveNpc | null;
  brawlWeapon: NpcBrawlWeapon;
  nextStrikeAt: number;
  fleeUntil: number;
  fleeDir: { x: number; z: number } | null;
  lastRelocateMs?: number;
  lastIdleGestureWindow?: number;
  courierScooter: THREE.Group | null;
  courierBindings: ReturnType<typeof buildRideContacts> | null;
  delivery: DeliveryState | null;
  playerDetourSide: -1 | 0 | 1;
  playerDetourUntil: number;
  shadowMeshes: THREE.Mesh[];
  castsShadow: boolean;
}

interface DeliveryState {
  lid: THREE.Group;
  parcel: THREE.Mesh;
  start: number;
  loaded: boolean;
  stop: Vec3Like | null;
  partner: CharacterActor | null;
  shopkeeper?: CharacterActor;
  customer?: CharacterActor;
  partnerPosition: THREE.Vector3;
}

const DELIVERY_DURATION = 4.8;
const DELIVERY_RIDER = new THREE.Vector3(-0.72, -0.16, -0.61);
const DELIVERY_STOCK = new THREE.Vector3(0, 0.85, -0.58);
const DELIVERY_CARRY = new THREE.Vector3(-0.89, 1.00, -0.43);
const DELIVERY_EXCHANGE = new THREE.Vector3(-1.20, 1.03, -0.64);

const WALK_SPEED = 1.42;
const COURIER_RIDE_SPEED = 4.6;
const FLEE_SPEED = 4.6;
const TALK_RADIUS = 2.5;

const COURIER_SCOOTER_URL = "./models/vehicles/vino-scooter-street.glb";
const COURIER_BRAND_COLORS = [0xfacc15, 0x0284c7, 0x16a34a] as const; // Meituan yellow, Eleme blue, Dingdong green
let courierScooterPromise: Promise<THREE.Group | null> | null = null;

function loadCourierScooterTemplate(): Promise<THREE.Group | null> {
  if (!courierScooterPromise) {
    const loader = createGLTFLoader();
    courierScooterPromise = loader.loadAsync(COURIER_SCOOTER_URL).then((gltf) => {
      const model = gltf.scene;
      simplifyVehicleGlass(model);
      const sourceSize = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
      if (sourceSize.x > sourceSize.z * 1.12) model.rotation.y -= Math.PI / 2;
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const scale = 1.76 / Math.max(size.x, size.z, 0.01);
      model.scale.multiplyScalar(scale);
      const fitted = new THREE.Box3().setFromObject(model);
      const center = fitted.getCenter(new THREE.Vector3());
      model.position.set(-center.x, -fitted.min.y, -center.z);
      model.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = false;
          mesh.receiveShadow = false;
        }
      });
      const root = new THREE.Group();
      root.name = "courier-scooter-template";
      root.add(model);
      return root;
    }).catch(() => null);
  }
  return courierScooterPromise;
}

/** Crisp PBR insulated food delivery box mounted on the rear rack of a courier e-bike. */
function createCourierDeliveryBox(brandColor: number) {
  const g = new THREE.Group();
  const boxMat = new THREE.MeshStandardMaterial({ color: brandColor, roughness: 0.42, metalness: 0.08 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x181f29, roughness: 0.65, metalness: 0.25 });
  const stripeMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const walls: THREE.BufferGeometry[] = [];
  for (const x of [-0.215, 0.215]) walls.push(new THREE.BoxGeometry(0.03, 0.4, 0.44).translate(x, 0.23, 0));
  for (const z of [-0.205, 0.205]) walls.push(new THREE.BoxGeometry(0.40, 0.4, 0.03).translate(0, 0.23, z));
  const mainBox = new THREE.Mesh(mergeGeometries(walls)!, boxMat);
  for (const wall of walls) wall.dispose();
  const lid = new THREE.Group();
  lid.position.set(0, 0.435, -0.22);
  const lidPanel = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.055, 0.46), trimMat);
  lidPanel.position.z = 0.22;
  lid.add(lidPanel);
  const rack = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.04, 0.42), trimMat);
  rack.position.set(0, 0.02, 0);
  const strips: THREE.BufferGeometry[] = [];
  for (const x of [-0.232, 0.232]) strips.push(new THREE.BoxGeometry(0.004, 0.045, 0.44).translate(x, 0.25, 0));
  for (const z of [-0.222, 0.222]) strips.push(new THREE.BoxGeometry(0.46, 0.045, 0.004).translate(0, 0.25, z));
  const reflectiveStripe = new THREE.Mesh(mergeGeometries(strips)!, stripeMat);
  for (const strip of strips) strip.dispose();
  const parcel = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.19, 0.23),
    new THREE.MeshStandardMaterial({ color: 0xb38a59, roughness: 0.88 }));
  parcel.position.set(0, 0.84, -0.58);
  parcel.visible = false;
  g.add(rack, mainBox, reflectiveStripe, lid);
  return { box: g, lid, parcel, start: 0, loaded: false, stop: null, partner: null, partnerPosition: new THREE.Vector3() } satisfies DeliveryState & { box: THREE.Group };
}

const STREET_SHIRT_PALETTE = [
  0x1e293b, 0x0f766e, 0x991b1b, 0x1d4ed8, 0xd97706, 0x4f46e5, 0x374151, 0x047857, 0xbe123c, 0xf8fafc,
];
const STREET_PANTS_PALETTE = [
  0x111827, 0x1f2937, 0x1e3a5f, 0x3f3f46, 0x292524, 0x334155, 0x44403c,
];
const STREET_SKIN_PALETTE = [0xf5d2b8, 0xeac09f, 0xddb08d, 0xc99672, 0xf9dcc4];
const STREET_HAIR_PALETTE = [0x171717, 0x291e16, 0x3d2817, 0x523a28, 0x1e2430, 0x6b4f35];

function hashName(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) {
    h ^= name.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const DYNAMIC_OUTFIT_PALETTE = [
  0xf8fafc, 0xf43f5e, 0x10b981, 0xf59e0b, 0x3b82f6, 0x8b5cf6, 0xec4899, 0x14b8a6,
  0xea580c, 0x84cc16, 0x06b6d4, 0x6366f1, 0xd97706, 0xbe123c, 0x334155, 0xe2d5c3,
];
const DYNAMIC_SHOE_PALETTE = [0xf8fafc, 0x18181b, 0x7c2d12, 0x1e3a8a, 0x991b1b, 0x475569];
const DYNAMIC_HAIR_PALETTE = [0x141414, 0x3b2417, 0x6e4228, 0x9a6b3e, 0x262b38, 0x5c2323, 0x8a8a90, 0x2c1c12];

function attachHueShift(mat: THREE.MeshStandardMaterial, hueShiftRad: number, satScale: number, valScale: number): void {
  mat.customProgramCacheKey = () => `npc-hue-${Math.round(hueShiftRad * 100)}-${Math.round(satScale * 10)}-${Math.round(valScale * 10)}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNpcHue = { value: hueShiftRad };
    shader.uniforms.uNpcSat = { value: satScale };
    shader.uniforms.uNpcVal = { value: valScale };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uNpcHue;
uniform float uNpcSat;
uniform float uNpcVal;
vec3 npcShiftHsv(vec3 c, float dh, float ds, float dv) {
  float cosA = cos(dh), sinA = sin(dh);
  vec3 k = vec3(0.57735);
  vec3 rot = c * cosA + cross(k, c) * sinA + k * dot(k, c) * (1.0 - cosA);
  float luma = dot(rot, vec3(0.299, 0.587, 0.114));
  vec3 sat = mix(vec3(luma), rot, ds);
  return clamp(sat * dv, 0.0, 1.0);
}`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
  diffuseColor.rgb = npcShiftHsv(diffuseColor.rgb, uNpcHue, uNpcSat, uNpcVal);`,
      );
  };
  mat.needsUpdate = true;
}

/** Apply street outfit variation and the accessories supported by the rig. */
function attachStreetAccessories(actorGroup: THREE.Object3D, seed: number): void {
  const archetype = seed % 8;
  const accentColor = DYNAMIC_OUTFIT_PALETTE[seed % DYNAMIC_OUTFIT_PALETTE.length]!;
  const hairCol = DYNAMIC_HAIR_PALETTE[(seed >> 11) % DYNAMIC_HAIR_PALETTE.length]!;
  const shoeCol = DYNAMIC_SHOE_PALETTE[(seed >> 7) % DYNAMIC_SHOE_PALETTE.length]!;

  // Dynamic GPU outfit/hair/shoe variation + hue-shift for baked multi-material GLBs (athletic_man & npc_boss)
  const outfitColor = new THREE.Color(accentColor);
  const pantsColor = new THREE.Color(STREET_PANTS_PALETTE[(seed >> 3) % STREET_PANTS_PALETTE.length]!);
  const hairColor = new THREE.Color(hairCol);
  const shoeColor = new THREE.Color(shoeCol);
  const hueRad = ((seed % 12) / 12) * Math.PI * 2;
  const satScale = 0.72 + ((seed >> 4) % 5) * 0.16;
  const valScale = 0.78 + ((seed >> 6) % 5) * 0.12;
  let hasAuthoredGlasses = false;

  actorGroup.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const childLower = (child.name || "").toLowerCase();
    // Randomly toggle glasses on npc_boss.glb so half wear glasses and half don't
    if (childLower.includes("glasses")) {
      hasAuthoredGlasses = true;
      child.visible = (seed % 2) === 0;
      return;
    }
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    const clonedMats = mats.map((m) => {
      const std = m as THREE.MeshStandardMaterial;
      if (!std || !("color" in std)) return m;
      const n = (std.name || child.name || "").toLowerCase();
      if (/(top|shirt|torso|jacket|hoodie|sweater|cloth|outfit|avaturn_look)/i.test(n)) {
        const c = std.clone();
        if (/(outfit|avaturn_look)/i.test(n) && c.map) {
          // Baked denim/suit texture: real GPU hue-shift transforms 1 outfit into 12+ distinct styles!
          attachHueShift(c, hueRad, satScale, valScale);
        } else {
          c.color.lerp(outfitColor, 0.78);
        }
        return c;
      }
      if (/(bottom|pant|jean|trouser|short)/i.test(n)) {
        const c = std.clone();
        c.color.lerp(pantsColor, 0.75);
        return c;
      }
      if (/hair/i.test(n)) {
        const c = std.clone();
        c.color.lerp(hairColor, 0.68);
        return c;
      }
      if (/shoe|boot/i.test(n)) {
        const c = std.clone();
        c.color.lerp(shoeColor, 0.75);
        return c;
      }
      return m;
    });
    child.material = Array.isArray(child.material) ? clonedMats : clonedMats[0]!;
  });

  // Clean zero-clipping PBR pedestrian rule: use Blender-authored sculpted wearables bound to
  // real Mixamo bones (Spine2 / Hand / Head) in muted urban colors — never primitive Sphere/Box caps!
  const PACK_COLORS = [0x1b1f26, 0x1e2d40, 0x363a42, 0x3b4439] as const;
  const TOTE_COLORS = [0x78350f, 0x1e293b, 0x881337, 0xd6bfa2] as const;
  if (archetype === 4 || archetype === 6) {
    attachWearableToActor(actorGroup, "backpack", PACK_COLORS[(seed >> 5) % PACK_COLORS.length]);
  } else if (archetype === 1 || archetype === 5) {
    attachWearableToActor(actorGroup, "tote", TOTE_COLORS[(seed >> 4) % TOTE_COLORS.length]);
  }
  if (!hasAuthoredGlasses && (seed % 5) === 0) {
    attachWearableToActor(actorGroup, "glasses_smart", 0x111827);
  }
}

export function createNpcGroup(opts: NpcGroupOpts): NpcGroup {
  const dayCtx: DayContext = { day: 1, cityKey: "sz", playerName: opts.playerName ?? "小文" };
  const live: LiveNpc[] = [];
  const deliveryHand = new THREE.Vector3();
  const deliveryPole = new THREE.Vector3(-0.42, 0.85, -0.15);
  const deliveryWorld = new THREE.Vector3();
  const deliveryPartnerHand = new THREE.Vector3();
  const finishDelivery = (delivery: DeliveryState, completed: boolean) => {
    if (completed) delivery.loaded = !delivery.loaded;
    delivery.start = 0;
    delivery.stop = null;
    delivery.lid.rotation.x = 0;
    delivery.parcel.visible = delivery.loaded;
    delivery.parcel.position.copy(DELIVERY_STOCK);
    if (delivery.partner) delivery.partner.group.visible = false;
    delivery.partner = null;
  };
  const finishWaypoint = (n: LiveNpc, nowMs: number, dwell: number) => {
    n.target = null;
    n.dwellUntil = nowMs + dwell;
    const { delivery, courierScooter } = n;
    if (!delivery?.stop || !courierScooter || !n.courierBindings || delivery.start ||
        Math.hypot(delivery.stop.x - n.pos.x, delivery.stop.z - n.pos.z) > 0.85) return;
    const yaw = Math.abs(n.actor.group.rotation.y) > 1e-4 ? n.actor.group.rotation.y : courierScooter.rotation.y;
    courierScooter.rotation.y = yaw;
    n.actor.group.rotation.y = 0;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    for (const side of [1, -1]) {
      const blocked = [-0.72, -1.62].some((x) => {
        const z = -0.61;
        return opts.isObstaclePoint?.(n.pos.x + cos * x * side + sin * z, n.pos.z - sin * x * side + cos * z, 0.42);
      });
      if (blocked) continue;
      delivery.partnerPosition.set(-1.62 * side, -0.16, -0.61);
      delivery.start = nowMs;
      n.dwellUntil = nowMs + (DELIVERY_DURATION + 0.2) * 1000;
      return;
    }
    delivery.stop = null;
  };
  let warmedCourierTemplate: Promise<THREE.Group | null> | undefined;
  const prepareCourierScooter = () => warmedCourierTemplate ??= loadCourierScooterTemplate().then((template) => {
    if (!template || !opts.warmObject) return template;
    return new Promise<THREE.Group>((resolve) => opts.warmObject!(template, () => resolve(template), true));
  });
  const pedestrianClearance = opts.physics ? new opts.physics.rapier.Capsule(0.57, 0.44) : null;
  let localNetworkMode = false;
  let npcRainy = false;
  const setRainy = (active: boolean) => { npcRainy = active; };
  let localNodes = new Map<string, { point: Vec3Like; neighbors: Set<string> }>();
  const sidewalkCellSize = 24;
  const sidewalkCellKey = (x: number, z: number) => `${x},${z}`;
  type SidewalkSpan = { x: number; z: number; ux: number; uz: number; length: number; halfRoad: number; width: number };
  let sidewalkSpans = new Map<string, SidewalkSpan[]>();
  const sidewalkSurface = (x: number, z: number) => {
    const spans = sidewalkSpans.get(sidewalkCellKey(Math.floor(x / sidewalkCellSize), Math.floor(z / sidewalkCellSize)));
    let paved = false;
    for (const span of spans ?? []) {
      const dx = x - span.x, dz = z - span.z;
      const along = dx * span.ux + dz * span.uz;
      if (along < 0 || along > span.length) continue;
      const offset = Math.abs(dx * span.uz - dz * span.ux);
      if (offset < span.halfRoad - 0.08) return 0;
      if (offset <= span.halfRoad + span.width + 0.08) paved = true;
    }
    return paved ? SIDEWALK_Y : 0;
  };
  let sidewalkCells = new Map<string, Vec3Like[]>();
  let nextPedestrianPlacementAt = 0;
  let nextPedestrianIndex = 0;
  let localCrossings: [number, number][] = [];
  const roadFrames = opts.roadFrames ?? browserFrameCallbacks;
  const appearanceFrames = opts.appearanceFrames ?? browserFrameCallbacks;
  let appearanceFrame = 0;
  let appearanceFocus: Vec3Like | undefined;
  let roadBuildFrame = 0;

  const npcVisScratch: Array<{ n: LiveNpc; d2: number }> = [];
  const npcVisibleSet = new Set<LiveNpc>();
  const npcShadowSet = new Set<LiveNpc>();
  const npcAnimAcc = new WeakMap<LiveNpc, number>();
  const readyPedestrians = new WeakSet<LiveNpc>();
  const pendingPedestrians = new WeakSet<LiveNpc>();
  const deferredPedestrians = new WeakMap<LiveNpc, { variant: CharacterVariant; replace(rig: CharacterRig): void }>();
  const loadedPedestrianRigs = new Map<CharacterVariant, CharacterRig>();
  let disposed = false;
  let warmingPedestrian: LiveNpc | undefined;
  let cancelPedestrianWarmup: (() => void) | undefined;
  const pedestrianWarmRadius2 = 105 ** 2;
  const preparePedestrian = (person: LiveNpc) => {
    const deferred = deferredPedestrians.get(person);
    if (deferred) {
      const rig = loadedPedestrianRigs.get(deferred.variant);
      if (!rig) {
        pendingPedestrians.add(person);
        void loadCharacterRig(deferred.variant).then((loaded) => {
          if (disposed) return;
          loadedPedestrianRigs.set(deferred.variant, loaded);
          pendingPedestrians.delete(person);
        });
        return;
      }
      deferredPedestrians.delete(person);
      if (rig.kind === "glb") deferred.replace(rig);
    }
    if (!opts.warmObject) return;
    warmingPedestrian = person;
    const cancel = opts.warmObject(person.actor.group, () => {
      readyPedestrians.add(person);
      warmingPedestrian = undefined;
      cancelPedestrianWarmup = undefined;
    }, "street", true);
    // A warmup can finish inline when every variant is already resident.
    if (warmingPedestrian === person) cancelPedestrianWarmup = cancel || undefined;
  };
  const MAX_VISIBLE_NPCS = 8;
  const NPC_VIEW_RADIUS = 58;
  let perfMode = false;

  const variants = opts.streetVariants ?? [];
  const femaleVariants = variants.filter((v) =>
    v === "athletic_man" || v === "carla_street" || v === "claudia_street");
  const maleVariants = variants.filter((v) => v === "asian_male_street" || v === "eric_street");
  const routesByFace = new Map<CharacterVariant, Vec3Like[][]>();
  for (let i = 0; i < opts.cast.length; i++) {
    const entry = opts.cast[i]!;
    const npc = entry.npc;
    const gender = npc.gender ?? "male";
    const seed = hashName(npc.name + ":" + i);
    const isCourier = entry.role === "courier" || /外卖|骑手|跑腿/.test(npc.job);
    const isSeniorMale = gender === "male" && (/伯|叔|爷|老|船长/.test(npc.name) || /退休|老师傅|茶楼/.test(npc.job));
    const isSeniorFemale = gender === "female" && (/婶|婆|妈|姨|大芬/.test(npc.name) || /退休|阿婆/.test(npc.job));
    const route = [entry.home, ...(entry.waypoints ?? [])];
    const candidates = gender === "female" ? femaleVariants : maleVariants;
    const preferred: CharacterVariant | undefined = isSeniorFemale && variants.includes("senior_auntie") ? "senior_auntie"
      : isSeniorMale && variants.includes("eric_street") ? "eric_street" : undefined;
    let variant = preferred ?? candidates[seed % candidates.length];
    let lowestOverlap = Infinity;
    for (let offset = 0; offset < candidates.length && !preferred; offset++) {
      const candidate = candidates[(seed + offset) % candidates.length]!;
      const assigned = routesByFace.get(candidate) ?? [];
      let overlap = 0;
      for (const previous of assigned) {
        const homeDistance = Math.hypot(entry.home.x - previous[0]!.x, entry.home.z - previous[0]!.z);
        let routeDistance = Infinity;
        for (const point of route) {
          for (const other of previous) {
            routeDistance = Math.min(routeDistance, Math.hypot(point.x - other.x, point.z - other.z));
          }
        }
        // Nearby starting points are the most likely place to see duplicates
        // together. Shared destinations also count, once per pair of NPCs.
        overlap += 4 * (1 - Math.min(1, homeDistance / 120)) ** 2 +
          (1 - Math.min(1, routeDistance / 120)) ** 2;
      }
      if (overlap >= lowestOverlap) continue;
      variant = candidate;
      lowestOverlap = overlap;
      if (overlap === 0) break;
    }
    if (variant) {
      const assigned = routesByFace.get(variant) ?? [];
      assigned.push(route);
      routesByFace.set(variant, assigned);
    }
    const courierBrandColor = COURIER_BRAND_COLORS[seed % COURIER_BRAND_COLORS.length]!;
    const shadowMeshes: THREE.Mesh[] = [];
    const makeActor = (rig: CharacterRig) => {
      const actor = rig.createActor({
        streetPedestrian: !isCourier,
        shirt: isCourier ? (npc.shirt ?? courierBrandColor) : (npc.shirt ?? STREET_SHIRT_PALETTE[seed % STREET_SHIRT_PALETTE.length]),
        pants: npc.pants ?? STREET_PANTS_PALETTE[(seed >> 3) % STREET_PANTS_PALETTE.length],
        faceSeed: npc.name,
        accessory: npc.accessory,
        gender,
        build: npc.build ?? (["slim", "average", "broad", "heavy"] as const)[(seed >> 5) % 4],
        height: npc.height ?? (0.89 + ((seed >> 7) % 19) * 0.01),
        skinTone: npc.skinTone ?? STREET_SKIN_PALETTE[(seed >> 9) % STREET_SKIN_PALETTE.length],
        hairColor: npc.hairColor ?? STREET_HAIR_PALETTE[(seed >> 11) % STREET_HAIR_PALETTE.length],
        faceStyle: npc.faceStyle,
        hairStyle: npc.hairStyle,
      });
      // The GLB actor applies outfit colors and accessories too; primitive
      // fallback actors still use the shared 1.0 accessory builder here.
      if (!actor.isGlb) addAccessory(actor.group, npc.accessory);
      else if (isCourier) attachWearableToActor(actor.group, "helmet", courierBrandColor === 0x16a34a ? 0xf1f5f9 : courierBrandColor);
      else attachStreetAccessories(actor.group, seed);
      // Cache shadow-casting meshes once so only the closest 4 NPCs (<16m) cast shadows,
      // cutting ~200 SkinnedMesh shadow-pass draw calls per frame on crowded avenues!
      actor.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          if (obj.castShadow) shadowMeshes.push(obj);
          obj.castShadow = false;
          obj.receiveShadow = false;
        }
      });
      return actor;
    };
    const actor = makeActor(opts.rig);
    actor.group.position.set(entry.home.x, 0, entry.home.z);
    // The shopkeeper faces out of the shop, toward the counter.
    if (entry.role === "shopkeeper") actor.setFacing(Math.PI);
    actor.group.visible = !opts.warmObject;
    opts.scene.add(actor.group);
    let courierScooter: THREE.Group | null = null;
    let delivery: LiveNpc["delivery"] = null;
    if (isCourier) {
      const scooterRoot = new THREE.Group();
      scooterRoot.name = `courier-ebike-${npc.name}`;
      scooterRoot.visible = false;
      scooterRoot.position.set(entry.home.x, 0, entry.home.z);
      const cargo = createCourierDeliveryBox(courierBrandColor);
      cargo.box.position.set(0, 0.72, -0.58);
      scooterRoot.add(cargo.box, cargo.parcel);
      delivery = cargo;
      opts.scene.add(scooterRoot);
      courierScooter = scooterRoot;
    }
    const agentId = entry.role === "shopkeeper" ? null : opts.crowd?.addAgent(entry.home.x, entry.home.z) ?? null;
    const person: LiveNpc = {
      entry,
      actor,
      mem: memOf(opts.memories ?? {}, npc.name),
      agentId,
      pos: { ...entry.home },
      target: null,
      waypointIdx: 0,
      dwellUntil: 0,
      talkedToday: false,
      lastSpeed: 0,
      speakingUntil: 0,
      head: actor.group.getObjectByName("mixamorig:Head") ?? actor.group.getObjectByName("Head") ?? null,
      headBaseRotation: null,
      previousRoadNode: null,
      fall: null,
      hp: 100,
      deadUntil: 0,
      rival: null,
      brawlWeapon: "fist",
      nextStrikeAt: 0,
      fleeUntil: 0,
      fleeDir: null,
      courierScooter,
      courierBindings: null,
      delivery,
      playerDetourSide: 0,
      playerDetourUntil: 0,
      shadowMeshes,
      castsShadow: false,
    };
    if (courierScooter) {
      const targetRoot = courierScooter;
      targetRoot.add(actor.group);
      actor.group.position.set(0, 0, 0);
      actor.group.rotation.y = 0;
      void prepareCourierScooter().then((tpl) => {
        if (!tpl || !targetRoot.parent) return;
        const clone = tpl.clone(true);
        targetRoot.add(clone);
        targetRoot.updateMatrixWorld(true);
        const scooterModel = clone.children[0] ?? clone;
        scooterModel.name = "courier-scooter-body";
        person.courierBindings = buildRideContacts(targetRoot, scooterModel, "电动车");
      });
    }
    if (variant && opts.warmObject) {
      deferredPedestrians.set(person, { variant, replace(rig) {
        const previous = person.actor;
        const parent = previous.group.parent;
        shadowMeshes.length = 0;
        const next = makeActor(rig);
        next.group.position.copy(previous.group.position);
        // Copy the actual forward heading. Copying a quaternion into an
        // XYZ Euler can introduce X/Z half turns, reversing subsequent walks.
        next.setFacing(actorHeading(previous.group.quaternion));
        next.group.visible = false;
        previous.group.visible = false;
        previous.group.removeFromParent();
        previous.dispose();
        if (parent) parent.add(next.group);
        else opts.scene.add(next.group);
        person.actor = next;
        person.head = next.group.getObjectByName("mixamorig:Head") ?? next.group.getObjectByName("Head") ?? null;
        person.headBaseRotation = null;
      } });
    }
    live.push(person);
    if (opts.physics) {
      const { rapier, world } = opts.physics;
      const rigid = world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(person.pos.x, 0.79, person.pos.z));
      const shape = world.createCollider(rapier.ColliderDesc.capsule(0.51, 0.28), rigid);
      person.collisionBody = rigid;
      if (opts.warmObject) rigid.setEnabled(false);
      opts.physics.onVehicleImpact(shape, (direction, speed) => {
        if (person.fall) return;
        const nowMs = performance.now();
        const severe = speed >= 3.2;
        const downMs = severe ? 24_000 : 2_600;
        person.fall = {
          until: nowMs + downMs,
          x: direction.x * Math.min(4.2, speed * 0.45),
          z: direction.z * Math.min(4.2, speed * 0.45),
          angle: Math.sign(direction.x * Math.cos(person.actor.group.rotation.y) - direction.z * Math.sin(person.actor.group.rotation.y)) || 1,
        };
        if (severe) {
          person.hp = Math.max(0, person.hp - Math.round(speed * 12));
          person.deadUntil = nowMs + downMs;
          person.collisionBody?.setEnabled(false);
          opts.onNpcVehicleInjured?.({
            name: person.entry.npc.name,
            x: person.pos.x,
            z: person.pos.z,
            severe: true,
          });
        }
        person.target = null;
        person.lastSpeed = 0;
      });
    }
  }

  const roadNodeKey = (x: number, z: number) => `${Math.round(x / 2)}:${Math.round(z / 2)}`;
  const nearestSidewalkPoint = (pos: Vec3Like, available?: (point: Vec3Like) => boolean): Vec3Like | null => {
    const cellX = Math.floor(pos.x / sidewalkCellSize);
    const cellZ = Math.floor(pos.z / sidewalkCellSize);
    let nearest: Vec3Like | null = null;
    let best = Infinity;
    const consider = (point: Vec3Like) => {
      const distance2 = (point.x - pos.x) ** 2 + (point.z - pos.z) ** 2;
      if (distance2 >= best || (available && !available(point))) return;
      best = distance2;
      nearest = point;
    };
    for (let radius = 0; radius <= 3; radius++) {
      for (let x = cellX - radius; x <= cellX + radius; x++) {
        for (let z = cellZ - radius; z <= cellZ + radius; z++) {
          if (Math.max(Math.abs(x - cellX), Math.abs(z - cellZ)) !== radius) continue;
          for (const point of sidewalkCells.get(sidewalkCellKey(x, z)) ?? []) consider(point);
        }
      }
      const reach = Math.min(
        pos.x - (cellX - radius) * sidewalkCellSize,
        (cellX + radius + 1) * sidewalkCellSize - pos.x,
        pos.z - (cellZ - radius) * sidewalkCellSize,
        (cellZ + radius + 1) * sidewalkCellSize - pos.z,
      );
      if (best < reach ** 2) return nearest;
    }
    // A scheduled NPC can be beyond the currently streamed pavement.
    for (const { point } of localNodes.values()) consider(point);
    return nearest;
  };
  const nearestRoadNode = (pos: Vec3Like): string | null => {
    const point = nearestSidewalkPoint(pos);
    return point ? roadNodeKey(point.x, point.z) : null;
  };

  const pickNextTarget = (n: LiveNpc): Vec3Like | null => {
    const { role } = n.entry;
    const wps = n.entry.waypoints ?? [];
    if (role === "shopkeeper") return null;
    const { delivery } = n;
    if (delivery && n.courierBindings && opts.deliveryStops) {
      const destination = delivery.loaded ? opts.deliveryStops.customer : opts.deliveryStops.shop;
      delivery.stop = null;
      if (!localNetworkMode) {
        delivery.stop = destination;
        return destination;
      }
      const start = nearestRoadNode(n.pos);
      const firstNode = start ? localNodes.get(start) : undefined;
      if (start && firstNode) {
        const route = [start];
        const parents = new Map<string, string>([[start, start]]);
        let best = start;
        let bestDistance = Math.hypot(firstNode.point.x - destination.x, firstNode.point.z - destination.z);
        for (let i = 0; i < route.length && i < 256; i++) {
          const key = route[i]!;
          const node = localNodes.get(key)!;
          const distance = Math.hypot(node.point.x - destination.x, node.point.z - destination.z);
          if (distance < bestDistance) {
            best = key;
            bestDistance = distance;
          }
          for (const neighbor of node.neighbors) {
            if (parents.has(neighbor)) continue;
            parents.set(neighbor, key);
            route.push(neighbor);
          }
        }
        const approach = Math.hypot(firstNode.point.x - n.pos.x, firstNode.point.z - n.pos.z);
        let hop = best;
        if (approach > 1.4) hop = start;
        else while (hop !== start && parents.get(hop) !== start) hop = parents.get(hop)!;
        if (bestDistance <= 24 || hop !== start) {
          const point = localNodes.get(hop)!.point;
          if (hop === best && bestDistance <= 24) delivery.stop = point;
          return point;
        }
      }
    }
    if (localNetworkMode && localNodes.size) {
      const currentKey = nearestRoadNode(n.pos);
      const currentNode = currentKey ? localNodes.get(currentKey) : undefined;
      const distToNode = currentNode ? Math.hypot(currentNode.point.x - n.pos.x, currentNode.point.z - n.pos.z) : Infinity;
      // If the NPC is far from the nearest sidewalk node, walk to that node first
      if (currentNode && distToNode > 3.5) {
        return { ...currentNode.point };
      }
      const options = currentNode ? [...currentNode.neighbors] : [];
      const forward = options.filter((key) => key !== n.previousRoadNode);
      const pool = forward.length ? forward : options;
      const nextKey = pool[Math.floor(Math.random() * pool.length)];
      if (nextKey) {
        n.previousRoadNode = currentKey;
        return { ...localNodes.get(nextKey)!.point };
      }
      // Disconnected node fallback: pick any other node within 12–65m so the NPC never freezes
      const nearbyNodes: Vec3Like[] = [];
      for (let x = Math.floor((n.pos.x - 65) / sidewalkCellSize); x <= Math.floor((n.pos.x + 65) / sidewalkCellSize); x++) {
        for (let z = Math.floor((n.pos.z - 65) / sidewalkCellSize); z <= Math.floor((n.pos.z + 65) / sidewalkCellSize); z++) {
          for (const point of sidewalkCells.get(sidewalkCellKey(x, z)) ?? []) {
            const d2 = (point.x - n.pos.x) ** 2 + (point.z - n.pos.z) ** 2;
            if (d2 >= 8 ** 2 && d2 <= 65 ** 2 && roadNodeKey(point.x, point.z) !== currentKey) nearbyNodes.push(point);
          }
        }
      }
      if (nearbyNodes.length > 0) {
        const chosen = nearbyNodes[Math.floor(Math.random() * nearbyNodes.length)]!;
        n.previousRoadNode = currentKey;
        return { ...chosen };
      }
    }
    if (role === "guard" || role === "commuter" || role === "courier") {
      if (wps.length > 0) {
        const next = wps[n.waypointIdx % wps.length]!;
        n.waypointIdx += 1;
        if (Math.hypot(next.x - n.pos.x, next.z - n.pos.z) > 1.5) {
          return { ...next };
        }
      }
    }
    // Wanderer or fallback: a random nearby point (Recast randomPointNear when present).
    if (opts.nav) {
      const p = opts.nav.randomPointNear(n.pos.x, n.pos.z, 30);
      if (p && Math.hypot(p[0] - n.pos.x, p[1] - n.pos.z) > 1.5) {
        return { x: p[0], y: 0, z: p[1] };
      }
    }
    const a = Math.random() * Math.PI * 2;
    const r = 8 + Math.random() * 18;
    return { x: n.pos.x + Math.cos(a) * r, y: 0, z: n.pos.z + Math.sin(a) * r };
  };

  const setTarget = (n: LiveNpc, t: Vec3Like) => {
    n.target = t;
    if (!localNetworkMode && n.agentId !== null) {
      opts.crowd?.goto(n.agentId, t.x, t.z);
    }
  };

  const pedestrianPositions = live.map((n) => n.pos);
  const group: NpcGroup = {
    pedestrianPositions() { return pedestrianPositions; },
    combatTargets() {
      const nowMs = performance.now();
      return live.map((n) => ({
        id: n.entry.npc.name,
        name: n.entry.npc.name,
        x: n.pos.x,
        y: opts.groundHeight?.(n.pos.x, n.pos.z) ?? 0,
        z: n.pos.z,
        hp: n.hp,
        alive: n.deadUntil <= nowMs,
      }));
    },
    hitNpc(id: string, damage: number, impulse: { x: number; z: number }) {
      const n = live.find((item) => item.entry.npc.name === id);
      if (!n) return null;
      const nowMs = performance.now();
      if (n.deadUntil > nowMs) return null;
      n.hp = Math.max(0, n.hp - Math.max(1, damage));
      const killed = n.hp <= 0;
      const pushScale = killed ? 6.4 : 3.5;
      const len = Math.hypot(impulse.x, impulse.z) || 1;
      const dx = impulse.x / len;
      const dz = impulse.z / len;
      const durationMs = killed ? 16_000 : 1_800;
      n.fall = {
        until: nowMs + durationMs,
        x: dx * pushScale,
        z: dz * pushScale,
        angle: Math.sign(dx * Math.cos(n.actor.group.rotation.y) - dz * Math.sin(n.actor.group.rotation.y)) || 1,
      };
      if (killed) {
        n.deadUntil = nowMs + durationMs;
      } else {
        // Surviving civilians immediately flee away from the attacker
        n.fleeUntil = nowMs + 10_000;
        n.fleeDir = { x: dx, z: dz };
      }
      n.target = null;
      n.lastSpeed = 0;
      const groundY = opts.groundHeight?.(n.pos.x, n.pos.z) ?? 0;
      let loot: { cash: number; weaponId?: string; weaponName?: string } | undefined;
      if (killed) {
        const cash = n.entry.role === "guard" ? 180 + Math.floor(Math.random() * 140)
          : n.entry.role === "courier" ? 65 + Math.floor(Math.random() * 85)
          : 45 + Math.floor(Math.random() * 135);
        let weaponId: string | undefined;
        let weaponName: string | undefined;
        if (n.entry.role === "guard") {
          weaponId = Math.random() < 0.55 ? "pistol_9mm" : "taser_gun";
          weaponName = weaponId === "pistol_9mm" ? "9mm 战术手枪" : "高压战术电击枪";
        } else if (n.brawlWeapon === "pistol") {
          weaponId = "pistol_9mm";
          weaponName = "9mm 战术手枪";
        } else if (n.brawlWeapon === "knife") {
          weaponId = "butterfly_knives";
          weaponName = "佛山咏春八斩刀";
        } else if (n.brawlWeapon === "staff") {
          weaponId = "dragon_pole";
          weaponName = "少林齐眉长棍";
        } else if (Math.random() < 0.25) {
          weaponId = "smg_mp5";
          weaponName = "MP5 战术冲锋枪";
        }
        loot = { cash, weaponId, weaponName };
      }
      return {
        hit: true,
        killed,
        hp: n.hp,
        name: n.entry.npc.name,
        position: { x: n.pos.x, y: groundY + 1.0, z: n.pos.z },
        retaliates: !killed && (n.entry.role === "guard" || Math.random() < 0.45),
        loot,
      };
    },
    nearbyCourierScooters(pos, maxDist = 5.2) {
      const now = performance.now();
      return live.flatMap((n) => {
        if (!n.courierScooter?.visible || !n.courierBindings || n.deadUntil > now) return [];
        const { x, z } = n.pos;
        const dist = Math.hypot(x - pos.x, z - pos.z);
        return dist < maxDist ? [{ id: n.courierScooter.uuid, label: `${n.entry.npc.name}的外卖电动车`, dist, x, z }] : [];
      });
    },
    hijackCourierScooter(playerPos: { x: number; z: number }, maxDist = 5.2, targetId?: string) {
      const nowMs = performance.now();
      let best: LiveNpc | null = null;
      let bestD = maxDist;
      for (const n of live) {
        if (!n.courierScooter?.visible || !n.courierBindings || n.deadUntil > nowMs ||
            (targetId && n.courierScooter.uuid !== targetId)) continue;
        const d = Math.hypot(n.pos.x - playerPos.x, n.pos.z - playerPos.z);
        if (d < bestD) {
          bestD = d;
          best = n;
        }
      }
      if (!best || !best.courierScooter) return null;
      const x = best.pos.x;
      const z = best.pos.z;
      const heading = Math.PI / 2 - best.courierScooter.rotation.y;
      opts.scene.add(best.actor.group);
      best.actor.group.position.set(x, opts.groundHeight?.(x, z) ?? 0, z);
      best.actor.group.rotation.y = best.courierScooter.rotation.y;
      const visual = best.courierScooter;
      if (best.delivery) {
        finishDelivery(best.delivery, false);
        best.delivery.parcel.visible = false;
        for (const partner of [best.delivery.shopkeeper, best.delivery.customer]) {
          partner?.group.removeFromParent();
          partner?.dispose();
        }
        best.delivery = null;
      }
      const seat = best.courierBindings?.seat ?? null;
      opts.scene.remove(visual);
      best.courierScooter = null;
      best.courierBindings = null;
      best.actor.setBikePedaling(0);
      // Knock the courier off and send them running in panic
      const outX = Math.cos(heading + Math.PI / 2);
      const outZ = Math.sin(heading + Math.PI / 2);
      best.pos.x += outX * 1.4;
      best.pos.z += outZ * 1.4;
      best.fleeUntil = nowMs + 12_000;
      best.fleeDir = { x: outX, z: outZ };
      best.target = null;
      return { x, z, heading, floorY: visual.position.y, riderName: best.entry.npc.name, visual, seat };
    },
    startStreetBrawl(origin: Vec3Like, weapon?: NpcBrawlWeapon) {
      const nowMs = performance.now();
      const candidates = live
        .filter((n) => n.entry.role !== "shopkeeper" && n.deadUntil <= nowMs && !n.fall)
        .sort(
          (a, b) =>
            Math.hypot(a.pos.x - origin.x, a.pos.z - origin.z) -
            Math.hypot(b.pos.x - origin.x, b.pos.z - origin.z),
        );
      if (candidates.length < 2) return null;
      const a = candidates[0]!;
      const b = candidates[1]!;
      const pool: readonly NpcBrawlWeapon[] = ["fist", "knife", "staff", "pistol"];
      const chosen = weapon ?? pool[Math.floor(Math.random() * pool.length)]!;
      // Place the two fighters near the player so the street duel is immediately visible
      const groundY = opts.groundHeight?.(origin.x + 4, origin.z + 4) ?? 0;
      if (Math.hypot(a.pos.x - origin.x, a.pos.z - origin.z) > 25) {
        a.pos.x = origin.x + 4.5;
        a.pos.z = origin.z + 3.0;
        a.pos.y = groundY;
      }
      const sep = chosen === "pistol" ? 7.5 : 2.6;
      b.pos.x = a.pos.x + sep;
      b.pos.z = a.pos.z;
      b.pos.y = opts.groundHeight?.(b.pos.x, b.pos.z) ?? groundY;
      a.hp = 100;
      b.hp = 100;
      a.rival = b;
      b.rival = a;
      a.brawlWeapon = chosen;
      b.brawlWeapon = chosen;
      a.nextStrikeAt = nowMs + 400;
      b.nextStrikeAt = nowMs + 950;
      return { fighterA: a.entry.npc.name, fighterB: b.entry.npc.name, weapon: chosen };
    },
    triggerCombatPanic(origin: { x: number; z: number }, radius: number, isExplosion = false): number {
      const nowMs = performance.now();
      let panicked = 0;
      for (const n of live) {
        if (n.deadUntil > nowMs || n.entry.role === "shopkeeper") continue;
        const dx = n.pos.x - origin.x;
        const dz = n.pos.z - origin.z;
        const dist = Math.hypot(dx, dz);
        if (dist > radius) continue;
        const len = dist > 0.1 ? dist : 1;
        const jitter = (Math.random() - 0.5) * 0.7;
        const cosJ = Math.cos(jitter);
        const sinJ = Math.sin(jitter);
        const ux = dx / len;
        const uz = dz / len;
        n.fleeDir = { x: ux * cosJ - uz * sinJ, z: ux * sinJ + uz * cosJ };
        n.fleeUntil = nowMs + (isExplosion ? 12_500 : 8_000) + Math.random() * 3_500;
        n.target = null;
        panicked++;
      }
      return panicked;
    },
    get actors(): NpcActorState[] {
      return live.map((n) => ({
        id: n.entry.npc.name,
        name: n.entry.npc.name,
        job: n.entry.npc.job,
        role: n.entry.role,
        emoji: n.entry.npc.emoji,
        schedule: scheduleOf(n.entry.npc),
        rel: n.mem.rel,
        position: { ...n.pos },
      }));
    },
    setRainy,
    setPerfMode(enabled: boolean) {
      perfMode = enabled;
    },
    update(dt: number, focus?: Vec3Like, visible = true) {
      appearanceFocus = focus;
      if (!visible) {
        if (appearanceFrame) appearanceFrames.cancel(appearanceFrame);
        appearanceFrame = 0;
        for (let i = 0; i < live.length; i++) {
          const n = live[i]!;
          if (n.actor.group.visible) n.actor.group.visible = false;
          if (n.courierScooter && n.courierScooter.visible) n.courierScooter.visible = false;
        }
        return;
      }
      if (!localNetworkMode) opts.crowd?.update(dt);
      const nowMs = performance.now();
      if (focus && localNetworkMode && nowMs >= nextPedestrianPlacementAt) {
        nextPedestrianPlacementAt = nowMs + 260;
        // Move at most one inactive pedestrian per interval, onto a free sidewalk
        // near the edge of the visible area. Existing pedestrians keep walking.
        for (let i = 0; i < live.length; i++) {
          const index = (nextPedestrianIndex + i) % live.length;
          const n = live[index]!;
          if (n.entry.role === "shopkeeper" || n.courierScooter || n.delivery?.start ||
              n.rival || n.fall || n.fleeUntil > nowMs || n.speakingUntil > nowMs ||
              n.deadUntil > nowMs || n.actor.group.visible ||
              (n.pos.x - focus.x) ** 2 + (n.pos.z - focus.z) ** 2 <= 78 ** 2) continue;
          const phase = hashName(n.entry.npc.name) * 2.39996;
          const ring = 46 + (index % 8);
          const targetX = focus.x + Math.cos(phase) * ring;
          const targetZ = focus.z + Math.sin(phase) * ring;
          let best: Vec3Like | undefined;
          let bestScore = Infinity;
          for (let cx = Math.floor((focus.x - 56) / sidewalkCellSize); cx <= Math.floor((focus.x + 56) / sidewalkCellSize); cx++) {
            for (let cz = Math.floor((focus.z - 56) / sidewalkCellSize); cz <= Math.floor((focus.z + 56) / sidewalkCellSize); cz++) {
              for (const point of sidewalkCells.get(sidewalkCellKey(cx, cz)) ?? []) {
                const d2 = (point.x - focus.x) ** 2 + (point.z - focus.z) ** 2;
                if (d2 < 36 ** 2 || d2 > 56 ** 2) continue;
                const score = (point.x - targetX) ** 2 + (point.z - targetZ) ** 2;
                if (score >= bestScore || live.some((other) => other !== n &&
                    (other.pos.x - point.x) ** 2 + (other.pos.z - point.z) ** 2 < 5 ** 2) ||
                    opts.isObstaclePoint?.(point.x, point.z, 0.65)) continue;
                best = point;
                bestScore = score;
              }
            }
          }
          nextPedestrianIndex = (index + 1) % live.length;
          if (best) {
            n.pos = { ...best };
            n.target = null;
            n.previousRoadNode = null;
            n.dwellUntil = nowMs + 240 + (index % 11) * 80;
            n.lastRelocateMs = nowMs;
          }
          break;
        }
      }
      // Hard budget on simultaneously visible SkinnedMesh NPCs (closest 12 within 68m)
      // prevents sudden 120 -> 30-40 FPS draw-call cliffs when stepping onto busy avenues!
      npcVisibleSet.clear();
      npcShadowSet.clear();
      let nearestColdPedestrian: LiveNpc | undefined;
      let nearestColdDistance2 = pedestrianWarmRadius2;
      if (focus) {
        npcVisScratch.length = 0;
        const maxR2 = NPC_VIEW_RADIUS * NPC_VIEW_RADIUS;
        for (let i = 0; i < live.length; i++) {
          const item = live[i]!;
          const dx = item.pos.x - focus.x;
          const dz = item.pos.z - focus.z;
          const d2 = dx * dx + dz * dz;
          if (opts.warmObject && !warmingPedestrian && !appearanceFrame && d2 < nearestColdDistance2 && !readyPedestrians.has(item) && !pendingPedestrians.has(item)) {
            nearestColdPedestrian = item;
            nearestColdDistance2 = d2;
          }
          if (d2 <= maxR2) {
            // Hysteresis (0.72x bias for already-visible NPCs) prevents visibility-cap boundary flickering!
            const hyst = item.actor.group.visible ? 0.72 : 1.0;
            const prio = (((item.injuredUntil ?? 0) > nowMs || item.speakingUntil > nowMs) ? d2 * 0.25 : d2) * hyst;
            npcVisScratch.push({ n: item, d2: prio });
          }
        }
        npcVisScratch.sort((a, b) => a.d2 - b.d2);
        const capNow = perfMode ? 6 : MAX_VISIBLE_NPCS;
        if (npcVisScratch.length > capNow) {
          npcVisScratch.length = capNow;
        }
        for (let i = 0; i < npcVisScratch.length; i++) {
          const entry = npcVisScratch[i]!;
          npcVisibleSet.add(entry.n);
          if (i < 4 && entry.d2 < 16 * 16) npcShadowSet.add(entry.n);
        }
      }
      if (!focus && opts.warmObject && !warmingPedestrian && !appearanceFrame) {
        nearestColdPedestrian = live.find((n) => !readyPedestrians.has(n) && !pendingPedestrians.has(n));
      }
      if (nearestColdPedestrian) {
        const person = nearestColdPedestrian;
        appearanceFrame = appearanceFrames.request(() => {
          appearanceFrame = 0;
          const near = appearanceFocus;
          if (!disposed && (!near || (person.pos.x - near.x) ** 2 + (person.pos.z - near.z) ** 2 <= pedestrianWarmRadius2)) {
            preparePedestrian(person);
          }
        });
      }
      const npcTickFrame = (Math.floor(nowMs / 16) & 3);
      for (let npcIdx = 0; npcIdx < live.length; npcIdx++) {
        const n = live[npcIdx]!;
        const actorGroup = n.actor.group;
        const preVisible = !focus || npcVisibleSet.has(n);
        // Throttle far off-screen NPC simulation to 1/4 rate (~15Hz) and skip per-frame Rapier WASM calls
        // when out of view — cuts `npcs` CPU phase from 17-24ms down to <2ms!
        if (!preVisible && !n.rival && !(n.fleeUntil > nowMs) && !n.fall) {
          if (actorGroup.visible) {
            actorGroup.visible = false;
            if (n.courierScooter) n.courierScooter.visible = false;
            n.collisionBody?.setEnabled(false);
          }
          if (((npcIdx + npcTickFrame) & 3) !== 0) continue;
        }
        const beforeX = n.pos.x, beforeZ = n.pos.z;
        const previousYaw = actorGroup.rotation.y;
        let turningForRoute = false;
        if (n.fall && n.fall.until > nowMs) {
          if (n.delivery?.start) finishDelivery(n.delivery, false);
          n.collisionBody?.setEnabled(false);
          const x = beforeX + n.fall.x * dt;
          const z = beforeZ + n.fall.z * dt;
          if (!opts.isObstaclePoint?.(x, z, 0.45)) {
            n.pos.x = x;
            n.pos.z = z;
          }
          n.fall.x *= Math.exp(-dt * 4);
          n.fall.z *= Math.exp(-dt * 4);
          const angle = n.fall.until - nowMs > 520 ? n.fall.angle * 1.46 : 0;
          actorGroup.rotation.z = THREE.MathUtils.damp(actorGroup.rotation.z, angle, 7, dt);
          actorGroup.position.set(n.pos.x, (opts.groundHeight?.(n.pos.x, n.pos.z) ?? 0) + Math.abs(Math.sin(actorGroup.rotation.z)) * 0.18, n.pos.z);
          n.actor.setState("idle");
          continue;
        }
        if (n.fall) {
          n.fall = null;
          if (n.deadUntil > 0 && n.deadUntil <= nowMs) {
            n.deadUntil = 0;
            n.hp = 100;
          }
          n.dwellUntil = nowMs + 350;
          actorGroup.rotation.z = 0;
          n.collisionBody?.setEnabled(true);
        }
        // --- NPC-vs-NPC street brawl / armed duel AI ---
        if (n.rival) {
          const opp = n.rival;
          if (opp.deadUntil > nowMs || opp.hp <= 0) {
            n.rival = null;
          } else {
            const rdx = opp.pos.x - n.pos.x;
            const rdz = opp.pos.z - n.pos.z;
            const rdist = Math.hypot(rdx, rdz) || 0.001;
            const idealRange = n.brawlWeapon === "pistol" ? 7.0 : n.brawlWeapon === "staff" ? 2.4 : 1.7;
            n.actor.setFacing(Math.atan2(rdx, rdz));
            if (rdist > idealRange + 0.4) {
              const chase = 2.6 * dt;
              const x = beforeX + (rdx / rdist) * chase;
              const z = beforeZ + (rdz / rdist) * chase;
              if (!opts.isObstaclePoint?.(x, z, 0.6)) {
                n.pos.x = x;
                n.pos.z = z;
                n.lastSpeed = 2.6;
                n.actor.setState("run");
              } else {
                n.lastSpeed = 0;
                n.actor.setState("idle");
              }
            } else {
              n.lastSpeed = 0;
              n.actor.setState("idle");
              if (nowMs >= n.nextStrikeAt && !opp.fall) {
                n.nextStrikeAt = nowMs + (n.brawlWeapon === "pistol" ? 900 : 1150) + Math.random() * 400;
                const dmg = n.brawlWeapon === "pistol" ? 30 : n.brawlWeapon === "knife" ? 26 : n.brawlWeapon === "staff" ? 24 : 18;
                const res = group.hitNpc(opp.entry.npc.name, dmg, { x: rdx, z: rdz });
                const fromY = (opts.groundHeight?.(n.pos.x, n.pos.z) ?? 0) + 1.05;
                if (res) {
                  opts.onBrawlHit?.({
                    attackerName: n.entry.npc.name,
                    targetName: opp.entry.npc.name,
                    weapon: n.brawlWeapon,
                    from: { x: n.pos.x, y: fromY, z: n.pos.z },
                    to: res.position,
                    damage: dmg,
                    killed: res.killed,
                  });
                  if (res.killed) {
                    n.rival = null;
                    opp.rival = null;
                  }
                }
              }
            }
            const gy = opts.groundHeight?.(n.pos.x, n.pos.z) ?? 0;
            n.actor.group.position.set(n.pos.x, gy, n.pos.z);
            if (n.collisionBody) setGroundedKinematicTarget(n.collisionBody, { x: n.pos.x, y: gy + 0.79, z: n.pos.z });
            n.actor.update(dt);
            continue;
          }
        }
        // If the NPC's destination is right underneath the player, pick a fresh waypoint immediately
        // instead of orbiting the player forever.
        if (focus && n.target && n.target !== n.delivery?.stop && Math.hypot(n.target.x - focus.x, n.target.z - focus.z) < 1.85) {
          n.target = null;
          n.dwellUntil = 0;
        }
        // --- movement ---
        if (n.delivery?.start && n.fleeUntil <= nowMs) {
          n.lastSpeed = 0;
        } else if (!localNetworkMode && n.agentId !== null && opts.crowd) {
          const [px, pz] = opts.crowd.position(n.agentId);
          const dx = px - n.pos.x;
          const dz = pz - n.pos.z;
          const moved = Math.hypot(dx, dz);
          n.lastSpeed = dt > 0 ? moved / dt : 0;
          n.pos.x = px; n.pos.y = 0; n.pos.z = pz;
          if (moved > 0.05) {
            n.actor.setFacing(Math.atan2(dx, dz));
          }
          // Crowd arrival: the crowd stops at its destination — clear the
          // target so a new one gets picked after a dwell.
        if (n.target && Math.hypot(n.target.x - px, n.target.z - pz) < 0.6) {
            finishWaypoint(n, nowMs, localNetworkMode ? 350 + Math.random() * 800 : 2000 + Math.random() * 4000);
          }
        } else if (n.fleeUntil > nowMs && n.fleeDir) {
          // GTA-style panic sprint away from threat (gunfire / explosion / carjacking)
          const step = FLEE_SPEED * dt;
          n.pos.x += n.fleeDir.x * step;
          n.pos.z += n.fleeDir.z * step;
          n.lastSpeed = FLEE_SPEED;
          n.actor.setFacing(Math.atan2(n.fleeDir.x, n.fleeDir.z));
          n.actor.setState("run");
        } else if (n.target) {
          // Kinematic fallback (no Crowd yet): straight line at 1.4 m/s.
          const dx = n.target.x - n.pos.x;
          const dz = n.target.z - n.pos.z;
          const d = Math.hypot(dx, dz);
          const heading = Math.atan2(dx, dz);
          const crossing = localCrossings.find(([x, z]) => Math.hypot(n.target!.x - x, n.target!.z - z) <= 1.5);
          const crossingOpen = !crossing || !opts.isPedestrianCrossingOpen ||
            opts.isPedestrianCrossingOpen({ x: crossing[0], z: crossing[1] }, heading);
          const headingDelta = heading - previousYaw;
          turningForRoute = preVisible && !n.courierScooter && d > 0.1 && Math.cos(headingDelta) < 0.5;
          if (turningForRoute) {
            n.actor.setFacing(heading);
            n.lastSpeed = 0;
          } else if (!crossingOpen) {
            n.lastSpeed = 0;
          } else {
            const paceFactor = (0.86 + (((n.entry.npc.name.charCodeAt(0) * 17) % 31) / 100)) * (npcRainy ? 1.28 : 1.0);
            const moveSpeed = n.courierScooter ? COURIER_RIDE_SPEED : WALK_SPEED * paceFactor;
            const step = moveSpeed * dt;
            if (d <= step) {
              n.pos.x = n.target.x; n.pos.y = n.target.y; n.pos.z = n.target.z;
              n.lastSpeed = 0;
              finishWaypoint(n, nowMs, localNetworkMode ? 350 + Math.random() * 800 : 2000 + Math.random() * 4000);
            } else {
              n.pos.x += (dx / d) * step;
              n.pos.z += (dz / d) * step;
              n.lastSpeed = moveSpeed;
              n.actor.setFacing(heading);
            }
          }
        } else {
          n.lastSpeed = 0;
        }
        // Real right-hand-side sidewalk passing etiquette:
        // Oncoming pedestrians smoothly sidestep to their RIGHT instead of shoving each other backwards ("人推着人走路")!
        if (preVisible && !n.courierScooter && n.lastSpeed > 0.05) {
          const moveDx = n.pos.x - beforeX;
          const moveDz = n.pos.z - beforeZ;
          const moveD = Math.hypot(moveDx, moveDz);
          if (moveD > 1e-4) {
            const fwdX = moveDx / moveD;
            const fwdZ = moveDz / moveD;
            const rightX = -fwdZ;
            const rightZ = fwdX;
            let latPush = 0;
            for (let oi = 0; oi < npcVisScratch.length; oi++) {
              const other = npcVisScratch[oi]!.n;
              if (other === n) continue;
              const toOx = other.pos.x - n.pos.x;
              const toOz = other.pos.z - n.pos.z;
              const d2 = toOx * toOx + toOz * toOz;
              if (d2 < 1e-4 || d2 > 2.2 * 2.2) continue;
              const ahead = toOx * fwdX + toOz * fwdZ;
              const lateral = toOx * rightX + toOz * rightZ;
              if (ahead > -0.35 && ahead < 2.2 && Math.abs(lateral) < 0.95) {
                // Keep-right passing: step right unless the other person is already strongly to our right
                const passSide = lateral > 0.22 ? -1 : 1;
                const urgency = THREE.MathUtils.clamp((2.2 - Math.max(0, ahead)) / 2.2, 0.2, 1.0);
                latPush += passSide * (0.95 - Math.abs(lateral)) * 1.85 * urgency;
              }
            }
            if (latPush !== 0) {
              const clamped = THREE.MathUtils.clamp(latPush, -1.6, 1.6);
              const candX = n.pos.x + rightX * clamped * dt;
              const candZ = n.pos.z + rightZ * clamped * dt;
              if (!opts.isObstaclePoint || !opts.isObstaclePoint(candX, candZ, 0.55)) {
                n.pos.x = candX;
                n.pos.z = candZ;
                const finalDx = n.pos.x - beforeX;
                const finalDz = n.pos.z - beforeZ;
                if (finalDx * finalDx + finalDz * finalDz > 1e-6) {
                  n.actor.setFacing(Math.atan2(finalDx, finalDz));
                }
              }
            }
          }
        }
        // Committed tangential detour steering around the player:
        // NPCs smoothly walk PAST the player in a natural arc instead of pushing, freezing, or orbiting in place!
        if (focus && (n.pos.x !== beforeX || n.pos.z !== beforeZ)) {
          const toPlayerX = focus.x - beforeX;
          const toPlayerZ = focus.z - beforeZ;
          const distP = Math.hypot(toPlayerX, toPlayerZ);
          const moveX = n.pos.x - beforeX;
          const moveZ = n.pos.z - beforeZ;
          const moveLen = Math.hypot(moveX, moveZ);
          const detourRadius = n.courierScooter ? 3.8 : 3.0;
          const clearance = n.courierScooter ? 1.85 : 1.35;
          const minDist = n.courierScooter ? 1.65 : 1.12;
          if (moveLen > 1e-4 && distP < detourRadius) {
            const fwdX = moveX / moveLen;
            const fwdZ = moveZ / moveLen;
            const rightX = -fwdZ;
            const rightZ = fwdX;
            const along = toPlayerX * fwdX + toPlayerZ * fwdZ;
            const lateral = toPlayerX * rightX + toPlayerZ * rightZ;
            if (along > -0.35 && along < detourRadius && Math.abs(lateral) < clearance) {
              if (nowMs > n.playerDetourUntil || n.playerDetourSide === 0) {
                let side: -1 | 1 =
                  Math.abs(lateral) >= 0.12
                    ? (lateral >= 0 ? -1 : 1)
                    : (n.entry.npc.name.charCodeAt(0) % 2 === 0 ? 1 : -1);
                if (
                  opts.isObstaclePoint &&
                  opts.isObstaclePoint(beforeX + rightX * side * 1.4, beforeZ + rightZ * side * 1.4, 0.55) &&
                  !opts.isObstaclePoint(beforeX - rightX * side * 1.4, beforeZ - rightZ * side * 1.4, 0.55)
                ) {
                  side = (side === 1 ? -1 : 1);
                }
                n.playerDetourSide = side;
                n.playerDetourUntil = nowMs + 2200;
              }
              const urgency = THREE.MathUtils.clamp(1 - Math.abs(lateral) / clearance, 0.25, 1);
              const prox = THREE.MathUtils.clamp(1 - Math.max(0, along) / detourRadius, 0.2, 1);
              const sideWeight = THREE.MathUtils.clamp(0.45 + 0.65 * urgency * prox, 0.45, 0.92);
              const fwdWeight = Math.max(0.45, 1 - 0.45 * sideWeight);
              let dirX = fwdX * fwdWeight + rightX * n.playerDetourSide * sideWeight;
              let dirZ = fwdZ * fwdWeight + rightZ * n.playerDetourSide * sideWeight;
              const dirLen = Math.hypot(dirX, dirZ) || 1;
              dirX /= dirLen;
              dirZ /= dirLen;
              let candX = beforeX + dirX * moveLen;
              let candZ = beforeZ + dirZ * moveLen;
              // Keep hard personal-space buffer so NPC never clips into or pushes the player
              const awayX = candX - focus.x;
              const awayZ = candZ - focus.z;
              const awayD = Math.hypot(awayX, awayZ);
              if (awayD < minDist) {
                const ux = awayD > 1e-4 ? awayX / awayD : rightX * n.playerDetourSide;
                const uz = awayD > 1e-4 ? awayZ / awayD : rightZ * n.playerDetourSide;
                const separation = Math.min(minDist - awayD, dt * 0.85);
                candX += ux * separation;
                candZ += uz * separation;
              }
              if (!opts.isObstaclePoint || !opts.isObstaclePoint(candX, candZ, 0.55)) {
                n.pos.x = candX;
                n.pos.z = candZ;
                const actX = candX - beforeX;
                const actZ = candZ - beforeZ;
                const actLen = Math.hypot(actX, actZ);
                if (actLen > 1e-3) {
                  n.lastSpeed = dt > 0 ? Math.min(n.courierScooter ? COURIER_RIDE_SPEED : WALK_SPEED, actLen / dt) : WALK_SPEED;
                  n.actor.setFacing(Math.atan2(actX, actZ));
                }
                if (!localNetworkMode && n.agentId !== null && opts.crowd) {
                  opts.crowd.goto(
                    n.agentId,
                    focus.x + fwdX * 3.2 + rightX * n.playerDetourSide * (clearance + 0.5),
                    focus.z + fwdZ * 3.2 + rightZ * n.playerDetourSide * (clearance + 0.5),
                  );
                }
              } else {
                // Boxed against a wall on both sides: pause cleanly without spinning
                n.pos.x = beforeX;
                n.pos.z = beforeZ;
                n.lastSpeed = 0;
              }
            } else if (nowMs > n.playerDetourUntil) {
              n.playerDetourSide = 0;
            }
          } else if (distP >= detourRadius + 0.6 && nowMs > n.playerDetourUntil) {
            n.playerDetourSide = 0;
          }
        }
        if (opts.isObstaclePoint && (n.pos.x !== beforeX || n.pos.z !== beforeZ) && opts.isObstaclePoint(n.pos.x, n.pos.z, 0.6)) {
          n.pos.x = beforeX;
          n.pos.z = beforeZ;
          n.target = null;
          n.previousRoadNode = null;
          if (n.fleeDir) n.fleeDir = { x: -n.fleeDir.x, z: -n.fleeDir.z };
          n.lastSpeed = 0;
        }
        // Self-recovery: if an NPC ever spawned or got nudged inside a building wall, relocate cleanly onto the nearest clear sidewalk node
        // Throttled to once per 1.5s per NPC so panicked/fleeing crowds NEVER scan all localNodes every frame (fixes 25ms CPU spikes!)
        if (opts.isObstaclePoint && localNodes.size > 0 && nowMs - (n.lastRelocateMs ?? 0) > 1500) {
          n.lastRelocateMs = nowMs;
          const bestPt = opts.isObstaclePoint(n.pos.x, n.pos.z, 0.45)
            ? nearestSidewalkPoint(n.pos, (point) => !opts.isObstaclePoint?.(point.x, point.z, 0.65))
            : null;
          if (bestPt) {
            n.pos.x = bestPt.x;
            n.pos.z = bestPt.z;
            n.target = null;
            n.previousRoadNode = null;
          }
        }
        // Apply separation as a velocity. Applying a fixed displacement per
        // neighbour made walkers jerk twice as far per second at 120 Hz.
        if (preVisible && !turningForRoute && !n.delivery?.start && !n.courierScooter) {
          let separationX = 0;
          let separationZ = 0;
          for (let oi = 0; oi < npcVisScratch.length; oi++) {
            const other = npcVisScratch[oi]!.n;
            if (other === n) continue;
            const dx = n.pos.x - other.pos.x;
            const dz = n.pos.z - other.pos.z;
            const distance2 = dx * dx + dz * dz;
            if (distance2 <= 1e-4 || distance2 >= 0.95 * 0.95) continue;
            const distance = Math.sqrt(distance2);
            const side = n.entry.npc.name < other.entry.npc.name ? 1 : -1;
            const strength = (0.95 - distance) / distance;
            separationX += (dx * 0.45 - dz * side * 0.85) * strength;
            separationZ += (dz * 0.45 + dx * side * 0.85) * strength;
          }
          const separation = Math.hypot(separationX, separationZ);
          if (separation > 0) {
            const step = dt * Math.min(2, 0.78 / separation);
            const x = n.pos.x + separationX * step;
            const z = n.pos.z + separationZ * step;
            if (!opts.isObstaclePoint?.(x, z, 0.55)) {
              n.pos.x = x;
              n.pos.z = z;
            }
          }
        }
        // Solid vehicle-clearance check against ALL nearby trucks, buses, traffic cars & player vehicles
        // (1-in-3 frames within 42m — an NPC walks <=7cm in 3 frames, so zero truck clipping at 1/3 WASM cost!)
        const distFocusM = focus ? Math.hypot(n.pos.x - focus.x, n.pos.z - focus.z) : 0;
        const checkVehicleClearance =
          Boolean(opts.physics && pedestrianClearance) &&
          (n.pos.x !== beforeX || n.pos.z !== beforeZ) &&
          (!focus || distFocusM <= 42) &&
          (((Math.floor(nowMs / 16) + n.entry.npc.name.charCodeAt(0)) % 3) === 0);
        const physics = opts.physics;
        if (checkVehicleClearance && physics && pedestrianClearance) {
          const floor = opts.groundHeight?.(n.pos.x, n.pos.z) ?? 0;
          const block = physics.world.intersectionWithShape(
            { x: n.pos.x, y: floor + 0.87, z: n.pos.z }, { x: 0, y: 0, z: 0, w: 1 },
            pedestrianClearance, undefined, undefined, undefined, n.collisionBody,
            (candidate) => physics.isVehicleCollider(candidate),
          );
          if (block) {
            // Revert outside the vehicle and sidestep LATERALLY off the driving lane onto the sidewalk
            // instead of bouncing straight back in front of the truck bumper and deadlocking traffic!
            n.pos.x = beforeX;
            n.pos.z = beforeZ;
            const blockedVehiclePos = block.translation();
            const awayX = beforeX - blockedVehiclePos.x;
            const awayZ = beforeZ - blockedVehiclePos.z;
            const awayD = Math.hypot(awayX, awayZ) || 1;
            const ux = awayX / awayD;
            const uz = awayZ / awayD;
            const prefSide = (n.entry.npc.name.charCodeAt(0) % 2 === 0) ? 1 : -1;
            let chosenSide = prefSide;
            const tryStep = (s: number) => ({
              sx: beforeX + (ux * 0.65 - uz * s) * 1.45 * dt,
              sz: beforeZ + (uz * 0.65 + ux * s) * 1.45 * dt,
              dx: beforeX + ux * 1.4 + (-uz * s) * 4.2,
              dz: beforeZ + uz * 1.4 + (ux * s) * 4.2,
            });
            let pick = tryStep(prefSide);
            if (opts.isObstaclePoint && opts.isObstaclePoint(pick.sx, pick.sz, 0.55)) {
              chosenSide = -prefSide;
              pick = tryStep(chosenSide);
            }
            if (!opts.isObstaclePoint || !opts.isObstaclePoint(pick.sx, pick.sz, 0.55)) {
              n.pos.x = pick.sx;
              n.pos.z = pick.sz;
            }
            n.lastSpeed = 0;
            n.previousRoadNode = null;
            n.dwellUntil = 0;
            if (!opts.isObstaclePoint || !opts.isObstaclePoint(pick.dx, pick.dz, 0.55)) {
              setTarget(n, { x: pick.dx, y: 0, z: pick.dz });
            } else {
              n.target = null;
            }
          }
        }
        // --- pick the next destination when idle (after a dwell) ---
        if (!n.target && !n.delivery?.start && n.entry.role !== "shopkeeper") {
          if (nowMs >= n.dwellUntil) {
            const next = pickNextTarget(n);
            if (next) setTarget(n, next);
          } else if (preVisible && n.fleeUntil <= nowMs && !n.courierScooter) {
            // Start each gesture once per dwell window. Repeated calls reload
            // and retarget the clip on every frame.
            const window = Math.floor(nowMs / 5500 + n.pos.x * 0.13);
            const slot = ((window % 7) + 7) % 7;
            if (n.lastIdleGestureWindow !== window && (slot === 0 || slot === 2 || slot === 4)) {
              n.lastIdleGestureWindow = window;
              if (slot === 0) {
                // Find a nearby idle partner once for this gesture window.
                for (const other of live) {
                  if (other === n || other.target || other.courierScooter || other.fleeUntil > nowMs) continue;
                  const cdx = other.pos.x - n.pos.x;
                  const cdz = other.pos.z - n.pos.z;
                  const distanceSquared = cdx * cdx + cdz * cdz;
                  if (distanceSquared > 0.9 ** 2 && distanceSquared < 3.6 ** 2) {
                    n.actor.setFacing(Math.atan2(cdx, cdz));
                    n.actor.playGesture?.("greet", false);
                    break;
                  }
                }
              } else if (slot === 2) {
                n.actor.playGesture?.("text", false);
              } else if (slot === 4) {
                n.actor.playGesture?.("look", false);
              }
            }
          }
        }
        if (n.target) n.lastIdleGestureWindow = undefined;
        // --- distance culling & hard visible budget (caps SkinnedMesh draw calls on busy streets!) ---
        const distToFocus = focus ? Math.hypot(n.pos.x - focus.x, n.pos.z - focus.z) : 0;
        const barredCourier = Boolean(n.courierScooter) && isInsideTicketedScenicPark(n.pos.x, n.pos.z);
        const delivery = n.delivery;
        const deliveryTime = delivery?.start ? (nowMs - delivery.start) / 1000 : 0;
        if (delivery?.start && (deliveryTime >= DELIVERY_DURATION || n.fleeUntil > nowMs)) {
          finishDelivery(delivery, deliveryTime >= DELIVERY_DURATION);
          if (n.fleeUntil <= nowMs) n.actor.group.rotation.y = 0;
        }
        const inViewRange = (!opts.warmObject || readyPedestrians.has(n)) && !barredCourier &&
          (!n.courierScooter || Boolean(n.courierBindings)) && (!focus || npcVisibleSet.has(n));
        if (n.courierScooter && n.courierScooter.visible !== inViewRange) n.courierScooter.visible = inViewRange;
        if (n.actor.group.visible !== inViewRange) {
          n.actor.group.visible = inViewRange;
          n.collisionBody?.setEnabled(inViewRange);
        }
        if (!inViewRange) {
          continue;
        }
        const wantShadow = !focus || npcShadowSet.has(n);
        if (n.castsShadow !== wantShadow) {
          n.castsShadow = wantShadow;
          for (let sm = 0; sm < n.shadowMeshes.length; sm++) n.shadowMeshes[sm]!.castShadow = wantShadow;
        }
        // Nearby walkers update with the display. Distance LOD remains for the
        // rest of the crowd, including expensive seated rider IK.
        const isFleeing = n.fleeUntil > nowMs && Boolean(n.fleeDir);
        const groundY = opts.groundHeight?.(n.pos.x, n.pos.z) ?? 0;
        const animInterval = !perfMode && !n.courierScooter && distToFocus < 14
          ? 0
          : distToFocus < 20 ? 1 / 30 : distToFocus < 34 ? 1 / 20 : 1 / 10;
        const acc = (npcAnimAcc.get(n) ?? animInterval) + dt;
        const shouldTickAnim = acc >= animInterval;
        let seatAlign: (() => void) | undefined;
        if (n.courierScooter) {
          // Transfer any world yaw written by setFacing() onto the scooter root, keeping rider local yaw = 0
          if (!delivery?.start && Math.abs(n.actor.group.rotation.y) > 1e-4) {
            n.courierScooter.rotation.y = n.actor.group.rotation.y;
            n.actor.group.rotation.y = 0;
          }
          if (n.actor.group.parent !== n.courierScooter) {
            n.courierScooter.add(n.actor.group);
            n.actor.group.position.set(0, 0, 0);
            n.actor.group.rotation.y = 0;
          }
          // Raise scooter cleanly above the 0.14m concrete sidewalk curb / asphalt deck so wheels never sink
          n.courierScooter.position.set(n.pos.x, groundY + 0.16, n.pos.z);
          if (delivery?.start) {
            const partnerRole = delivery.loaded ? "customer" : "shopkeeper";
            delivery.partner ??= delivery[partnerRole] ?? null;
            if (!delivery.partner && distToFocus < 26) {
              const clerk = partnerRole === "shopkeeper";
              const partner = opts.rig.createActor({
                faceSeed: `${n.entry.npc.name}-${partnerRole}`,
                shirt: clerk ? 0x725648 : 0x3d536e,
                pants: 0x242832,
                gender: clerk ? "female" : "male",
              });
              partner.group.name = clerk ? "delivery-shop-clerk" : "delivery-customer";
              partner.group.traverse((node) => { if (node instanceof THREE.Mesh) node.castShadow = false; });
              n.courierScooter.add(partner.group);
              delivery[partnerRole] = delivery.partner = partner;
            }
            const side = delivery.partnerPosition.x < 0 ? 1 : -1;
            const phase = delivery.loaded ? DELIVERY_DURATION - deliveryTime : deliveryTime;
            const lidOpen = THREE.MathUtils.smoothstep(phase, 1.95, 2.5)
              * (1 - THREE.MathUtils.smoothstep(phase, 3.95, 4.45));
            delivery.lid.rotation.x = -lidOpen * 1.65;
            const exchange = THREE.MathUtils.smoothstep(phase, 0.35, 1.05);
            const carry = THREE.MathUtils.smoothstep(phase, 1.12, 1.95);
            const stow = THREE.MathUtils.smoothstep(phase, 2.55, 3.85);
            const parcelPosition = delivery.parcel.position;
            parcelPosition.set(-1.38, 0.92, DELIVERY_EXCHANGE.z).lerp(DELIVERY_EXCHANGE, exchange);
            parcelPosition.lerp(DELIVERY_CARRY, carry).lerp(DELIVERY_STOCK, stow);
            parcelPosition.y += Math.sin(stow * Math.PI) * 0.48;
            parcelPosition.x *= side;
            delivery.parcel.visible = true;
            n.actor.group.position.copy(DELIVERY_RIDER);
            n.actor.group.position.x *= side;
            const turn = THREE.MathUtils.smoothstep(phase, 1.35, 1.95);
            n.actor.setFacing(THREE.MathUtils.lerp(-Math.PI / 2, Math.PI / 2, turn) * side);
            n.actor.setBikePedaling(0);
            n.actor.setState("idle");
            if (delivery.partner) {
              delivery.partner.group.visible = distToFocus < 26;
              delivery.partner.group.position.copy(delivery.partnerPosition);
              delivery.partner.setFacing(side * Math.PI / 2);
            }
          } else if (shouldTickAnim) {
            n.actor.group.rotation.y = 0;
            if (distToFocus < 26 && n.courierBindings?.contacts && n.courierBindings.seat) {
              n.courierScooter.updateMatrixWorld(true);
              const contacts = sampleRideContacts(n.courierBindings.contacts);
              const seat = n.courierBindings.seat;
              n.actor.setBikePedaling(1, "电动车", contacts);
              seatAlign = () => alignRideSeat(n.actor.group, seat);
            } else {
              n.actor.setBikePedaling(0);
              n.actor.setState("sit");
              n.actor.group.position.set(0, 0.14, -0.18);
            }
          }
        } else {
          if (n.actor.group.parent !== opts.scene) opts.scene.add(n.actor.group);
          n.actor.setBikePedaling(0);
          const dx = n.pos.x - beforeX;
          const dz = n.pos.z - beforeZ;
          const distance = Math.hypot(dx, dz);
          const pace = Math.min(distance / Math.max(0.001, dt), isFleeing ? FLEE_SPEED : 2.15);
          n.visualPace = turningForRoute ? 0 : THREE.MathUtils.damp(n.visualPace ?? pace, pace, 14, dt);
          n.walking = n.visualPace > (n.walking ? 0.10 : 0.24);
          // Separation and obstacle avoidance can redirect the actual step
          // after route steering. A walking pose must face the committed step.
          const takingStep = distance > 0.001 && pace > 0.10;
          const heading = takingStep ? Math.atan2(dx, dz) : n.actor.group.rotation.y;
          const yawDelta = heading - previousYaw;
          const turn = Math.atan2(Math.sin(yawDelta), Math.cos(yawDelta));
          const maxLag = Math.PI / 3;
          const turnStep = THREE.MathUtils.clamp(turn, -dt * 7, dt * 7);
          n.actor.group.rotation.y = takingStep
            ? heading - THREE.MathUtils.clamp(turn - turnStep, -maxLag, maxLag)
            : previousYaw + turnStep;
          n.actor.setLocomotionSpeed?.(n.visualPace, true);
          n.actor.setState(n.walking ? (isFleeing ? "run" : "walk") : "idle");
          n.actor.group.position.set(n.pos.x, Math.max(groundY, sidewalkSurface(n.pos.x, n.pos.z)), n.pos.z);
        }
        if (n.collisionBody) setGroundedKinematicTarget(n.collisionBody, { x: n.pos.x, y: groundY + 0.79, z: n.pos.z });
        if (shouldTickAnim) {
          npcAnimAcc.set(n, 0);
          n.actor.update(Math.min(0.1, acc), seatAlign);
          if (delivery?.start && distToFocus < 26) {
            const phase = delivery.loaded ? DELIVERY_DURATION - deliveryTime : deliveryTime;
            const partner = delivery.partner;
            partner?.update(Math.min(0.1, acc));
            delivery.parcel.getWorldPosition(deliveryWorld);
            if (phase >= 0.85 && phase <= 3.85) {
              deliveryHand.copy(deliveryWorld);
              deliveryHand.y -= 0.065;
              n.actor.group.worldToLocal(deliveryHand);
              applyCyclingLimbIK(n.actor.group, "Right", "Arm", "ForeArm", "Hand", -1, deliveryHand, deliveryPole);
            }
            if (partner && phase <= 1.26) {
              deliveryPartnerHand.copy(deliveryWorld);
              deliveryPartnerHand.y += 0.045;
              partner.group.worldToLocal(deliveryPartnerHand);
              applyCyclingLimbIK(partner.group, "Right", "Arm", "ForeArm", "Hand", -1, deliveryPartnerHand, deliveryPole);
            }
          }
        } else {
          npcAnimAcc.set(n, acc);
        }
        if (n.head) {
          if (nowMs < n.speakingUntil) {
            n.headBaseRotation ??= n.head.rotation.clone();
            const t = nowMs / 115;
            n.head.rotation.x = n.headBaseRotation.x + Math.sin(t) * 0.045;
            n.head.rotation.y = n.headBaseRotation.y + Math.sin(t * 0.63) * 0.035;
          } else if (n.headBaseRotation) {
            n.head.rotation.copy(n.headBaseRotation);
            n.headBaseRotation = null;
          }
        }
      }
    },
    nearest(pos: Vec3Like, radius: number) {
      let best: LiveNpc | null = null;
      let bestD = radius;
      for (const n of live) {
        const d = Math.hypot(n.pos.x - pos.x, n.pos.z - pos.z);
        if (d < bestD) {
          bestD = d;
          best = n;
        }
      }
      if (!best) return null;
      return {
        id: best.entry.npc.name,
        name: best.entry.npc.name,
        job: best.entry.npc.job,
        role: best.entry.role,
        emoji: best.entry.npc.emoji,
        schedule: scheduleOf(best.entry.npc),
        rel: best.mem.rel,
        position: { ...best.pos },
      };
    },
    talk(id: string, action: ChatAction) {
      const n = live.find((x) => x.entry.npc.name === id);
      if (!n) return null;
      const outcome = chatReply(n.entry.npc, n.mem, action, dayCtx, n.talkedToday);
      n.talkedToday = true;
      n.mem.talks += 1;
      n.mem.rel = Math.max(-100, Math.min(100, n.mem.rel + outcome.relDelta));
      n.mem.lastTopic = action;
      if (outcome.note) n.mem.note = outcome.note;
      opts.onTalk?.(n.entry.npc.name, action, outcome);
      return { reply: outcome.reply, relDelta: outcome.relDelta };
    },
    greet(id: string) {
      const n = live.find((x) => x.entry.npc.name === id);
      if (!n) return null;
      return greetLine(n.entry.npc, n.mem, dayCtx);
    },
    memories() {
      return Object.fromEntries(live.map((n) => [n.entry.npc.name, { ...n.mem }]));
    },
    speak(id: string, durationSec: number) {
      const n = live.find((x) => x.entry.npc.name === id);
      if (n) n.speakingUntil = performance.now() + Math.max(0, durationSec) * 1000;
    },
    setPlayerName(name: string) {
      const cleaned = name.trim().slice(0, 12);
      if (cleaned) dayCtx.playerName = cleaned;
    },
    sendCourierTo(point: Vec3Like) {
      const courier = live.find((x) => x.entry.role === "courier");
      if (!courier) return null;
      courier.dwellUntil = 0;
      setTarget(courier, { ...point });
      return courier.entry.npc.name;
    },
    setLocalRoads(roads: readonly SliceRoad[], focus: Vec3Like, crossings: readonly SliceFixture[] = []) {
      if (roadBuildFrame) roadFrames.cancel(roadBuildFrame);
      const build = buildNetwork();
      const advance = () => {
        roadBuildFrame = 0;
        const started = performance.now();
        do {
          if (build.next().done) return;
        } while (performance.now() - started < 1.4);
        roadBuildFrame = roadFrames.request(advance);
      };
      roadBuildFrame = roadFrames.request(advance);

      function* buildNetwork() {
        const nodes = new Map<string, { point: Vec3Like; neighbors: Set<string> }>();
        const surfaceCells = new Map<string, SidewalkSpan[]>();
        const crossingPoints: [number, number][] = [];
        const cells = new Map<string, Vec3Like[]>();
        const ensureNode = (point: Vec3Like) => {
          const key = roadNodeKey(point.x, point.z);
          let node = nodes.get(key);
          if (!node) {
            node = { point, neighbors: new Set() };
            nodes.set(key, node);
            const cell = sidewalkCellKey(Math.floor(point.x / sidewalkCellSize), Math.floor(point.z / sidewalkCellSize));
            const bucket = cells.get(cell);
            if (bucket) bucket.push(point);
            else cells.set(cell, [point]);
          }
          return key;
        };
        for (const road of roads) {
          yield;
          if ((road.layer ?? 0) !== 0 || isElevatedRoad(road)) continue;
          if (/motorway|trunk|construction|steps/i.test(road.kind)) continue;
          for (let i = 1; i < road.points.length; i++) {
            const p = road.points[i - 1]!;
            const q = road.points[i]!;
            const dx = q[0] - p[0], dz = q[1] - p[1];
            const length = Math.hypot(dx, dz);
            if (length < 1.5) continue;
            // Keep pedestrians slightly off the road centreline. Footways are
            // already walkable paths; road centre lines get a curb-side offset.
            const sidewalk = sidewalkWidth(road.kind);
            const halfRoad = roadWidth(road.kind, road.widthM) / 2;
            const off = sidewalk > 0 ? halfRoad + sidewalk / 2 : 0;
            const ox = off ? (-dz / length) * off : 0;
            const oz = off ? (dx / length) * off : 0;
            const steps = Math.max(1, Math.ceil(length / 30));
            for (let step = 0; step < steps; step++) {
              yield;
              const t0 = step / steps, t1 = (step + 1) / steps;
              const ap: [number, number] = [p[0] + dx * t0 + ox, p[1] + dz * t0 + oz];
              const bp: [number, number] = [p[0] + dx * t1 + ox, p[1] + dz * t1 + oz];
              const mx = (ap[0] + bp[0]) / 2, mz = (ap[1] + bp[1]) / 2;
              if (Math.hypot(mx - focus.x, mz - focus.z) > 680) continue;
              if (sidewalk > 0) {
                const span = { x: ap[0] - ox, z: ap[1] - oz, ux: dx / length, uz: dz / length,
                  length: length / steps, halfRoad, width: sidewalk };
                const reach = halfRoad + sidewalk;
                const endX = bp[0] - ox, endZ = bp[1] - oz;
                for (let cx = Math.floor((Math.min(span.x, endX) - reach) / sidewalkCellSize);
                     cx <= Math.floor((Math.max(span.x, endX) + reach) / sidewalkCellSize); cx++) {
                  for (let cz = Math.floor((Math.min(span.z, endZ) - reach) / sidewalkCellSize);
                       cz <= Math.floor((Math.max(span.z, endZ) + reach) / sidewalkCellSize); cz++) {
                    const key = sidewalkCellKey(cx, cz);
                    const bucket = surfaceCells.get(key);
                    if (bucket) bucket.push(span);
                    else surfaceCells.set(key, [span]);
                  }
                }
              }
              if (opts.isRoadBlocked?.(ap, bp)) continue;
              if (opts.isObstaclePoint && (opts.isObstaclePoint(ap[0], ap[1], 0.72) || opts.isObstaclePoint(bp[0], bp[1], 0.72))) continue;
              const a = ensureNode({ x: ap[0], y: 0, z: ap[1] });
              const b = ensureNode({ x: bp[0], y: 0, z: bp[1] });
              if (a !== b) { nodes.get(a)!.neighbors.add(b); nodes.get(b)!.neighbors.add(a); }
            }
          }
        }
        // The pavement graph follows road edges; explicit OSM crossing nodes
        // join the two sides at safe mapped locations.
        for (const crossing of crossings) {
          yield;
          if (crossing.kind !== "crossing") continue;
          const [x, z] = crossing.position;
          if (Math.hypot(x - focus.x, z - focus.z) > 680) continue;
          crossingPoints.push(crossing.position);
          const nearby: { key: string; node: { point: Vec3Like; neighbors: Set<string> }; d: number }[] = [];
          const gx = Math.round(x / 2), gz = Math.round(z / 2);
          for (let ox = -5; ox <= 5; ox++) for (let oz = -5; oz <= 5; oz++) {
            const key = `${gx + ox}:${gz + oz}`;
            const node = nodes.get(key);
            if (!node) continue;
            const d = Math.hypot(node.point.x - x, node.point.z - z);
            if (d <= 9) nearby.push({ key, node, d });
          }
          nearby.sort((a, b) => a.d - b.d);
          nearby.length = Math.min(nearby.length, 6);
          if (nearby.length < 2) continue;
          const center = ensureNode({ x, y: 0, z });
          for (const { key, node } of nearby) {
            if (!opts.isRoadBlocked?.([x, z], [node.point.x, node.point.z])) {
              nodes.get(center)!.neighbors.add(key);
              node.neighbors.add(center);
            }
          }
        }
        if (nodes.size === 0) return;
        localNetworkMode = true;
        localNodes = nodes;
        sidewalkCells = cells;
        sidewalkSpans = surfaceCells;
        localCrossings = crossingPoints;
      }
    },
    resolveInjuredNear(x: number, z: number, radius = 16) {
      let rescued: LiveNpc | null = null;
      let bestD = radius;
      for (const n of live) {
        if (!n.fall && n.deadUntil <= 0) continue;
        const d = Math.hypot(n.pos.x - x, n.pos.z - z);
        if (d < bestD) {
          bestD = d;
          rescued = n;
        }
      }
      if (!rescued) return null;
      // Patient loaded into 120 ambulance & transported: reset safely onto a distant sidewalk node
      rescued.fall = null;
      rescued.deadUntil = 0;
      rescued.hp = 100;
      rescued.actor.group.rotation.z = 0;
      rescued.collisionBody?.setEnabled(true);
      const farNode = [...localNodes.values()].find((nd) => Math.hypot(nd.point.x - x, nd.point.z - z) > 45);
      if (farNode) {
        rescued.pos.x = farNode.point.x;
        rescued.pos.z = farNode.point.z;
        rescued.target = null;
      }
      return rescued.entry.npc.name;
    },
    dispose() {
      disposed = true;
      if (roadBuildFrame) roadFrames.cancel(roadBuildFrame);
      if (appearanceFrame) appearanceFrames.cancel(appearanceFrame);
      cancelPedestrianWarmup?.();
      for (const n of live) {
        n.delivery?.shopkeeper?.dispose();
        n.delivery?.customer?.dispose();
        if (n.collisionBody) opts.physics?.world.removeRigidBody(n.collisionBody);
        if (n.courierScooter) opts.scene.remove(n.courierScooter);
        opts.scene.remove(n.actor.group);
        n.actor.dispose();
      }
      live.length = 0;
    },
  };
  // Seed first destinations so the street is alive from frame one.
  for (const n of live) {
    if (n.entry.role === "shopkeeper") continue;
    const next = pickNextTarget(n);
    if (next) setTarget(n, next);
  }
  return group;
}

export { TALK_RADIUS };
