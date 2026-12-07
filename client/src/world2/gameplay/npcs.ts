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
import type { PhysicsWorld } from "../physics";
import { NPCS } from "../../data";
import type { Npc } from "../../data";
import { chatReply, greetLine, memOf, scheduleOf } from "../../npc";
import type { ChatAction, ChatOutcome, DayContext, MemMap, NpcMem } from "../../npc";
import { addAccessory } from "../../figure";
import type { CharacterActor, CharacterRig, Vec3Like } from "./character";
import { alignRideSeat, buildRideContacts, sampleRideContacts } from "./rideContacts";
import { createGLTFLoader } from "./modelLoader";
import type { SliceFixture, SliceRoad } from "../cityData";
import { isElevatedRoad, roadWidth, sidewalkWidth } from "../render/roads";
import { isInsideTicketedScenicPark } from "../render/gbaScenicParks";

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
  update(dt: number, focus?: Vec3Like): void;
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
  if (cityId === "hk") {
    const s0 = anchors.street[0] ?? anchors.plaza;
    const s1 = anchors.street[1] ?? anchors.plaza;
    const s2 = anchors.street[2] ?? anchors.plaza;
    return [
      { npc: identity(byName("阿May")), role: "commuter", home: anchors.residential, waypoints: [anchors.residential, anchors.office] },
      { npc: identity(byName("华哥")), role: "shopkeeper", home: anchors.shop, post: anchors.shop },
      { npc: identity(byName("强哥")), role: "courier", home: s0, waypoints: [s0, anchors.office, s1, anchors.shop] },
      { npc: identity(byName("婆婆珍")), role: "shopkeeper", home: anchors.plaza, post: anchors.plaza },
      { npc: identity(byName("船长辉")), role: "wanderer", home: anchors.plaza, waypoints: [anchors.plaza, s2] },
      { npc: identity(byName("肥妈")), role: "wanderer", home: anchors.residential, waypoints: [anchors.residential, anchors.plaza] },
    ];
  }
  if (cityId === "hz") {
    const s0 = anchors.street[0] ?? anchors.plaza;
    const s1 = anchors.street[1] ?? anchors.plaza;
    const s2 = anchors.street[2] ?? anchors.plaza;
    return [
      { npc: identity(byName("林婶")), role: "commuter", home: anchors.residential, waypoints: [anchors.residential, anchors.shop] },
      { npc: identity(byName("郭叔")), role: "shopkeeper", home: anchors.shop, post: anchors.shop },
      { npc: identity(byName("阿海")), role: "wanderer", home: anchors.plaza, waypoints: [anchors.plaza, s0] },
      { npc: identity(byName("秀姐")), role: "shopkeeper", home: anchors.residential, post: anchors.residential },
      { npc: identity(byName("小黄")), role: "commuter", home: anchors.residential, waypoints: [anchors.residential, anchors.office, s1] },
      { npc: identity(byName("何伯")), role: "wanderer", home: anchors.plaza, waypoints: [anchors.plaza, s2] },
    ];
  }
  const street = anchors.street;
  const s0 = street[0] ?? anchors.plaza;
  const s1 = street[1] ?? anchors.plaza;
  const s2 = street[2] ?? anchors.plaza;
  const s3 = street[3] ?? anchors.plaza;
  return [
    { npc: identity(byName("小美")), role: "commuter", home: anchors.residential, waypoints: [anchors.residential, anchors.office] },
    { npc: identity(byName("阿琳")), role: "commuter", home: anchors.residential, waypoints: [anchors.residential, anchors.office] },
    { npc: identity(byName("陈伯")), role: "guard", home: anchors.plaza, waypoints: [anchors.plaza, s0, anchors.office, s1] },
    { npc: identity(byName("大芬姐")), role: "shopkeeper", home: anchors.shop, post: anchors.shop },
    { npc: identity(byName("子健")), role: "wanderer", home: anchors.plaza },
    { npc: identity(byName("Lisa")), role: "wanderer", home: anchors.office },
    { npc: identity(byName("阿强")), role: "courier", home: anchors.shop, waypoints: [anchors.shop, anchors.office] },
    { npc: xiaoHui, role: "courier", home: anchors.shop, waypoints: [anchors.shop, s2, anchors.office, s3] },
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
  rig: CharacterRig;
  /** Optional extra rigs. NPCs select Michelle/Remy from their authored
   *  gender profile; unknown profiles use a stable fallback. */
  rigs?: CharacterRig[];
  crowd: CrowdLike | null;
  nav: NavMeshLike | null;
  /** Uses the shared streamed building index to discard paths through walls. */
  isRoadBlocked?: (a: [number, number], b: [number, number]) => boolean;
  /** Runtime point obstacle check (e.g. 3D scenic ticket booths) so NPCs never step inside walls. */
  isObstaclePoint?: (x: number, z: number, pad?: number) => boolean;
  /** Reuses the live traffic signal phase when an NPC approaches a crossing. */
  isPedestrianCrossingOpen?: (point: { x: number; z: number }, heading: number) => boolean;
  cast: NpcCastEntry[];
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
  hijackCourierScooter(playerPos: { x: number; z: number }, maxDist?: number): {
    x: number;
    z: number;
    heading: number;
    riderName: string;
  } | null;
  /** Pair two nearby NPCs into a live armed street duel (fist / knife / staff / pistol). */
  startStreetBrawl(origin: Vec3Like, weapon?: NpcBrawlWeapon): { fighterA: string; fighterB: string; weapon: NpcBrawlWeapon } | null;
  /** Cause nearby pedestrians to panic, dodge, and sprint away from gunfire/explosions/carjacking. */
  triggerCombatPanic(origin: { x: number; z: number }, radius: number, isExplosion?: boolean): number;
  update(dt: number, focus?: Vec3Like): void;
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
  setLocalRoads(roads: readonly SliceRoad[], focus: Vec3Like, crossings?: readonly SliceFixture[]): boolean;
  /** Called when 120 ambulance finishes on-site treatment & transports an injured NPC to hospital. */
  resolveInjuredNear(x: number, z: number, radius?: number): string | null;
  dispose(): void;
}

interface LiveNpc {
  entry: NpcCastEntry;
  actor: CharacterActor;
  mem: NpcMem;
  agentId: number | null;
  /** Kinematic fallback position when there is no Crowd. */
  pos: Vec3Like;
  target: Vec3Like | null;
  waypointIdx: number;
  dwellUntil: number;
  talkedToday: boolean;
  lastSpeed: number;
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
  courierScooter: THREE.Group | null;
  courierBindings: ReturnType<typeof buildRideContacts> | null;
  playerDetourSide: -1 | 0 | 1;
  playerDetourUntil: number;
}

const WALK_SPEED = 2.35;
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
      root.add(model);
      return root;
    }).catch(() => null);
  }
  return courierScooterPromise;
}

/** Crisp PBR insulated food delivery box mounted on the rear rack of a courier e-bike. */
function createCourierDeliveryBox(brandColor: number): THREE.Group {
  const g = new THREE.Group();
  const boxMat = new THREE.MeshStandardMaterial({ color: brandColor, roughness: 0.42, metalness: 0.08 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x181f29, roughness: 0.65, metalness: 0.25 });
  const stripeMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const mainBox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.44), boxMat);
  mainBox.position.set(0, 0.23, 0);
  mainBox.castShadow = false;
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.055, 0.46), trimMat);
  lid.position.set(0, 0.445, 0);
  const rack = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.04, 0.42), trimMat);
  rack.position.set(0, 0.02, 0);
  const reflectiveStripe = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.05, 0.45), stripeMat);
  reflectiveStripe.position.set(0, 0.25, 0);
  g.add(rack, mainBox, reflectiveStripe, lid);
  return g;
}

/** Attach a courier safety helmet with visor onto the NPC's head bone. */
function attachCourierHelmet(actorGroup: THREE.Object3D, brandColor: number): void {
  const head = actorGroup.getObjectByName("mixamorig:Head") ?? actorGroup.getObjectByName("Head");
  if (!head) return;
  const helmet = new THREE.Group();
  const shellMat = new THREE.MeshPhysicalMaterial({
    color: brandColor,
    roughness: 0.22,
    metalness: 0.12,
    clearcoat: 0.85,
  });
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1220,
    roughness: 0.08,
    metalness: 0.45,
    transparent: true,
    opacity: 0.82,
    clearcoat: 1.0,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.128, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), shellMat);
  dome.position.set(0, 0.108, -0.005);
  const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.126, 0.126, 0.068, 14, 1, true, -Math.PI * 0.34, Math.PI * 0.68), visorMat);
  visor.position.set(0, 0.088, 0.015);
  helmet.add(dome, visor);
  head.add(helmet);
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

/** Attach crisp, low-draw-call PBR street accessories & dynamic outfit/hair/silhouette diversity
 *  across all 3 GLB rigs (remy, athletic_man, npc_boss) so street NPCs never look like clones. */
function attachStreetAccessories(actorGroup: THREE.Object3D, seed: number, gender: "male" | "female" = "male"): void {
  const head = actorGroup.getObjectByName("mixamorig:Head") ?? actorGroup.getObjectByName("Head");
  const spine = actorGroup.getObjectByName("mixamorig:Spine2") ?? actorGroup.getObjectByName("Spine2");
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
  let hasSculptedHair = false;

  actorGroup.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const childLower = (child.name || "").toLowerCase();
    // Randomly toggle glasses on npc_boss.glb so half wear glasses and half don't
    if (childLower.includes("glasses")) {
      child.visible = (seed % 2) === 0;
      return;
    }
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    const clonedMats = mats.map((m) => {
      const std = m as THREE.MeshStandardMaterial;
      if (!std || !("color" in std)) return m;
      const n = (std.name || child.name || "").toLowerCase();
      if (/hair/.test(n)) hasSculptedHair = true;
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

  // Only attach primitive ponytail/bun on rigs that don't already have sculpted long hair (never on athletic_man.glb!)
  if (head && !hasSculptedHair && (gender === "female" || archetype === 1)) {
    const hairMat = new THREE.MeshStandardMaterial({ color: hairCol, roughness: 0.78 });
    if (seed % 2 === 0) {
      const pony = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.22, 6, 10), hairMat);
      pony.position.set(0, 0.04, -0.14);
      pony.rotation.x = 0.28;
      head.add(pony);
    } else {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), hairMat);
      bun.position.set(0, 0.16, -0.09);
      head.add(bun);
    }
  }

  // Archetype 2 & 3: Aviator sunglasses
  if (head && (archetype === 2 || archetype === 3 || archetype === 7)) {
    const glasses = new THREE.Group();
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x11161d, metalness: 0.7, roughness: 0.25 });
    const lensMat = new THREE.MeshPhysicalMaterial({ color: 0x060b12, roughness: 0.08, metalness: 0.55, clearcoat: 1.0 });
    for (const sx of [-0.036, 0.036]) {
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.028, 0.014), lensMat);
      lens.position.set(sx, 0.085, 0.098);
      glasses.add(lens);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.008, 0.012), frameMat);
    bridge.position.set(0, 0.092, 0.102);
    glasses.add(bridge);
    head.add(glasses);
  }

  // Archetype 2: Streetwear baseball cap; Archetype 3: Security peaked cap; Archetype 4: Engineer yellow hard hat; Archetype 5: Bucket hat
  if (head && archetype === 2) {
    const capMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.65, metalness: 0.05 });
    const cap = new THREE.Group();
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.108, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), capMat);
    crown.position.set(0, 0.118, -0.006);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.012, 0.095), capMat);
    brim.position.set(0, 0.128, 0.092);
    brim.rotation.x = 0.08;
    cap.add(crown, brim);
    head.add(cap);
  } else if (head && archetype === 3) {
    // Security / patrol peaked cap with gold emblem
    const navyMat = new THREE.MeshStandardMaterial({ color: 0x0f223d, roughness: 0.55 });
    const badgeMat = new THREE.MeshStandardMaterial({ color: 0xf4c430, metalness: 0.85, roughness: 0.25 });
    const cap = new THREE.Group();
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.10, 0.065, 14), navyMat);
    top.position.set(0, 0.155, 0);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.012, 0.095), new THREE.MeshStandardMaterial({ color: 0x0a0d12, roughness: 0.2 }));
    brim.position.set(0, 0.125, 0.095);
    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.028, 0.012), badgeMat);
    badge.position.set(0, 0.158, 0.104);
    cap.add(top, brim, badge);
    head.add(cap);
  } else if (head && archetype === 4) {
    // Construction / utility engineer yellow safety hard hat
    const hatMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.28, metalness: 0.12 });
    const hat = new THREE.Group();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.122, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hatMat);
    dome.position.set(0, 0.115, 0);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.014, 16), hatMat);
    brim.position.set(0, 0.118, 0.015);
    hat.add(dome, brim);
    head.add(hat);
  } else if (head && archetype === 5) {
    // Cantonese sun / bucket hat
    const bucketMat = new THREE.MeshStandardMaterial({ color: 0xd6c7ae, roughness: 0.8 });
    const hat = new THREE.Group();
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.112, 0.08, 14), bucketMat);
    crown.position.set(0, 0.145, 0);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.158, 0.172, 0.012, 16), bucketMat);
    brim.position.set(0, 0.115, 0);
    hat.add(crown, brim);
    head.add(hat);
  } else if (head && archetype === 7) {
    // Over-ear wireless headphones
    const hpMat = new THREE.MeshStandardMaterial({ color: 0x181c24, roughness: 0.35, metalness: 0.6 });
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.012, 8, 18, Math.PI), hpMat);
    band.position.set(0, 0.095, 0);
    head.add(band);
    for (const sx of [-0.105, 0.105]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.024, 12), hpMat);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(sx, 0.068, 0);
      head.add(cup);
    }
  }

  // Torso vests & bags
  if (spine && archetype === 4) {
    // Hi-vis fluorescent neon safety vest
    const vestMat = new THREE.MeshStandardMaterial({ color: 0xbef264, emissive: new THREE.Color(0x4d7c0f), emissiveIntensity: 0.25, roughness: 0.55 });
    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.42, 0.23), vestMat);
    vest.position.set(0, 0.02, 0);
    spine.add(vest);
  } else if (spine && (archetype === 0 || archetype === 6)) {
    // Sleek commuter backpack (varied neutral/accent colors, only on ~25% of pedestrians)
    const packPalette = [0x1e2530, 0x334155, 0x0f766e, 0x4b5563, 0x78350f, 0x1e3a5f];
    const packMat = new THREE.MeshStandardMaterial({
      color: packPalette[(seed >> 2) % packPalette.length]!,
      roughness: 0.72,
      metalness: 0.08,
    });
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.30, 0.11), packMat);
    pack.position.set(0, 0.04, -0.145);
    spine.add(pack);
  } else if (spine && archetype === 1 && gender === "male") {
    // Executive crossbody tote bag
    const toteMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.48, metalness: 0.15 });
    const tote = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.24), toteMat);
    tote.position.set(0.21, -0.14, 0.02);
    spine.add(tote);
  }
}

export function createNpcGroup(opts: NpcGroupOpts): NpcGroup {
  const dayCtx: DayContext = { day: 1, cityKey: "sz", playerName: opts.playerName ?? "小文" };
  const live: LiveNpc[] = [];
  const pedestrianClearance = opts.physics ? new opts.physics.rapier.Capsule(0.57, 0.44) : null;
  let localNetworkMode = false;
  let localNodes = new Map<string, { point: Vec3Like; neighbors: Set<string> }>();
  let localCrossings: [number, number][] = [];

  const npcVisScratch: Array<{ n: LiveNpc; d2: number }> = [];
  const npcVisibleSet = new Set<LiveNpc>();
  const npcAnimAcc = new WeakMap<LiveNpc, number>();
  const MAX_VISIBLE_NPCS = 12;
  const NPC_VIEW_RADIUS = 68;

  const rigs = opts.rigs && opts.rigs.length > 0 ? opts.rigs : [opts.rig];
  const femaleRig = rigs.find((r) => r.variant === "athletic_man" || r.variant === "michelle");
  const bossRig = rigs.find((r) => r.variant === "npc_boss");
  const maleRig = rigs.find((r) => r.variant === "remy") ?? rigs.find((r) => r.variant !== "athletic_man" && r.variant !== "michelle" && r.variant !== "hero_exec") ?? rigs[0]!;
  let femaleModelCount = 0;
  let bossModelCount = 0;
  for (let i = 0; i < opts.cast.length; i++) {
    const entry = opts.cast[i]!;
    const npc = entry.npc;
    const gender = npc.gender ?? "male";
    const seed = hashName(npc.name + ":" + i);
    const isCourier = entry.role === "courier" || /外卖|骑手|跑腿/.test(npc.job);
    // Distribute 3 distinct multi-material GLB rigs (remy + athletic_man + npc_boss) across the crowd
    // while keeping heavy skinned rigs capped for 60–100+ FPS hygiene!
    const useFemaleRig = gender === "female" && Boolean(femaleRig) && femaleModelCount < 6;
    const preferBoss =
      !useFemaleRig &&
      !isCourier &&
      gender === "male" &&
      Boolean(bossRig) &&
      bossModelCount < 5 &&
      (/老板|经理|高管|金融|律师|保安|教头|店长|商务|主管/.test(npc.job) || seed % 3 === 0);
    if (useFemaleRig) femaleModelCount++;
    if (preferBoss) bossModelCount++;
    const rig = useFemaleRig ? femaleRig! : preferBoss ? bossRig! : maleRig;
    const courierBrandColor = COURIER_BRAND_COLORS[seed % COURIER_BRAND_COLORS.length]!;
    const actor = rig.createActor({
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
    else if (isCourier) attachCourierHelmet(actor.group, courierBrandColor);
    else attachStreetAccessories(actor.group, seed, gender);
    actor.group.position.set(entry.home.x, 0, entry.home.z);
    // The shopkeeper faces out of the shop, toward the counter.
    if (entry.role === "shopkeeper") actor.setFacing(Math.PI);
    opts.scene.add(actor.group);
    let courierScooter: THREE.Group | null = null;
    if (isCourier) {
      const scooterRoot = new THREE.Group();
      scooterRoot.name = `courier-ebike-${npc.name}`;
      scooterRoot.position.set(entry.home.x, 0, entry.home.z);
      const deliveryBox = createCourierDeliveryBox(courierBrandColor);
      deliveryBox.position.set(0, 0.72, -0.58);
      scooterRoot.add(deliveryBox);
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
      playerDetourSide: 0,
      playerDetourUntil: 0,
    };
    if (courierScooter) {
      const targetRoot = courierScooter;
      targetRoot.add(actor.group);
      actor.group.position.set(0, 0, 0);
      actor.group.rotation.y = 0;
      void loadCourierScooterTemplate().then((tpl) => {
        if (!tpl || !targetRoot.parent) return;
        const clone = tpl.clone(true);
        targetRoot.add(clone);
        targetRoot.updateMatrixWorld(true);
        const scooterModel = clone.children[0] ?? clone;
        person.courierBindings = buildRideContacts(targetRoot, scooterModel, "电动车");
      });
    }
    live.push(person);
    if (opts.physics) {
      const { rapier, world } = opts.physics;
      const rigid = world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(person.pos.x, 0.79, person.pos.z));
      const shape = world.createCollider(rapier.ColliderDesc.capsule(0.51, 0.28), rigid);
      person.collisionBody = rigid;
      opts.physics.onVehicleImpact(shape, (direction, speed) => {
        if (person.fall) return;
        const nowMs = performance.now();
        const severe = speed >= 3.2;
        const downMs = severe ? 24_000 : 2_600;
        person.fall = {
          until: nowMs + downMs,
          x: direction.x * Math.min(4.2, speed * 0.45),
          z: direction.z * Math.min(4.2, speed * 0.45),
          angle: Math.sign(direction.x * Math.cos(actor.group.rotation.y) - direction.z * Math.sin(actor.group.rotation.y)) || 1,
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
  const nearestRoadNode = (pos: Vec3Like): string | null => {
    let nearest: string | null = null;
    let best = Infinity;
    for (const [key, node] of localNodes) {
      const d = (node.point.x - pos.x) ** 2 + (node.point.z - pos.z) ** 2;
      if (d < best) { best = d; nearest = key; }
    }
    return nearest;
  };

  const pickNextTarget = (n: LiveNpc): Vec3Like | null => {
    const { role } = n.entry;
    const wps = n.entry.waypoints ?? [];
    if (role === "shopkeeper") return null;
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
      const nearbyNodes = [...localNodes.entries()].filter(([k, node]) => {
        if (k === currentKey) return false;
        const d = Math.hypot(node.point.x - n.pos.x, node.point.z - n.pos.z);
        return d >= 8 && d <= 65;
      });
      if (nearbyNodes.length > 0) {
        const chosen = nearbyNodes[Math.floor(Math.random() * nearbyNodes.length)]!;
        n.previousRoadNode = currentKey;
        return { ...chosen[1].point };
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
    hijackCourierScooter(playerPos: { x: number; z: number }, maxDist = 5.2) {
      const nowMs = performance.now();
      let best: LiveNpc | null = null;
      let bestD = maxDist;
      for (const n of live) {
        if (!n.courierScooter || n.deadUntil > nowMs) continue;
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
      opts.scene.remove(best.courierScooter);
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
      return { x, z, heading, riderName: best.entry.npc.name };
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
    update(dt: number, focus?: Vec3Like) {
      if (!localNetworkMode) opts.crowd?.update(dt);
      const nowMs = performance.now();
      // Hard budget on simultaneously visible SkinnedMesh NPCs (closest 12 within 68m)
      // prevents sudden 120 -> 30-40 FPS draw-call cliffs when stepping onto busy avenues!
      npcVisibleSet.clear();
      if (focus) {
        npcVisScratch.length = 0;
        const maxR2 = NPC_VIEW_RADIUS * NPC_VIEW_RADIUS;
        for (let i = 0; i < live.length; i++) {
          const item = live[i]!;
          const dx = item.pos.x - focus.x;
          const dz = item.pos.z - focus.z;
          const d2 = dx * dx + dz * dz;
          if (d2 <= maxR2) {
            const prio = (item.injuredUntil > nowMs || item.speakingUntil > nowMs) ? d2 * 0.25 : d2;
            npcVisScratch.push({ n: item, d2: prio });
          }
        }
        if (npcVisScratch.length > MAX_VISIBLE_NPCS) {
          npcVisScratch.sort((a, b) => a.d2 - b.d2);
          npcVisScratch.length = MAX_VISIBLE_NPCS;
        }
        for (let i = 0; i < npcVisScratch.length; i++) {
          npcVisibleSet.add(npcVisScratch[i]!.n);
        }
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
        if (n.fall && n.fall.until > nowMs) {
          n.collisionBody?.setEnabled(false);
          n.pos.x += n.fall.x * dt;
          n.pos.z += n.fall.z * dt;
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
              n.pos.x += (rdx / rdist) * chase;
              n.pos.z += (rdz / rdist) * chase;
              n.lastSpeed = 2.6;
              n.actor.setState("run");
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
            n.collisionBody?.setNextKinematicTranslation({ x: n.pos.x, y: gy + 0.79, z: n.pos.z });
            n.actor.update(dt);
            continue;
          }
        }
        // If the NPC's destination is right underneath the player, pick a fresh waypoint immediately
        // instead of orbiting the player forever.
        if (focus && n.target && Math.hypot(n.target.x - focus.x, n.target.z - focus.z) < 1.85) {
          n.target = null;
          n.dwellUntil = 0;
        }
        // --- movement ---
        if (!localNetworkMode && n.agentId !== null && opts.crowd) {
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
            n.target = null;
            n.dwellUntil = nowMs + (localNetworkMode ? 350 + Math.random() * 800 : 2000 + Math.random() * 4000);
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
          const crossing = localCrossings.find(([x, z]) => Math.hypot(n.target!.x - x, n.target!.z - z) <= 1.5);
          const crossingOpen = !crossing || !opts.isPedestrianCrossingOpen ||
            opts.isPedestrianCrossingOpen({ x: crossing[0], z: crossing[1] }, Math.atan2(dx, dz));
          if (!crossingOpen) {
            n.lastSpeed = 0;
          } else {
          const moveSpeed = n.courierScooter ? COURIER_RIDE_SPEED : WALK_SPEED;
          const step = moveSpeed * dt;
          if (d <= Math.max(step, 0.4)) {
            n.pos.x = n.target.x; n.pos.y = n.target.y; n.pos.z = n.target.z;
            n.target = null;
            n.lastSpeed = 0;
            n.dwellUntil = nowMs + (localNetworkMode ? 350 + Math.random() * 800 : 2000 + Math.random() * 4000);
          } else {
            n.pos.x += (dx / d) * step;
            n.pos.z += (dz / d) * step;
            n.lastSpeed = moveSpeed;
            n.actor.setFacing(Math.atan2(dx, dz));
          }
          }
        } else {
          n.lastSpeed = 0;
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
                candX = focus.x + ux * minDist;
                candZ = focus.z + uz * minDist;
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
        if (opts.isObstaclePoint && nowMs - (n.lastRelocateMs ?? 0) > 1500 && opts.isObstaclePoint(n.pos.x, n.pos.z, 0.45) && localNodes.size > 0) {
          n.lastRelocateMs = nowMs;
          let bestPt: Vec3Like | null = null;
          let bestD2 = Infinity;
          for (const node of localNodes.values()) {
            const dx = node.point.x - n.pos.x;
            const dz = node.point.z - n.pos.z;
            const d2 = dx * dx + dz * dz;
            if (d2 < bestD2 && !opts.isObstaclePoint(node.point.x, node.point.z, 0.65)) {
              bestD2 = d2;
              bestPt = node.point;
              if (d2 < 64) break;
            }
          }
          if (bestPt) {
            n.pos.x = bestPt.x;
            n.pos.z = bestPt.z;
            n.target = null;
            n.previousRoadNode = null;
          }
        }
        // Soft NPC-to-NPC personal-space separation so pedestrians never overlap/clip through each other
        for (const other of live) {
          if (other === n) continue;
          const sdx = n.pos.x - other.pos.x;
          const sdz = n.pos.z - other.pos.z;
          const sd2 = sdx * sdx + sdz * sdz;
          if (sd2 > 1e-4 && sd2 < 0.62 * 0.62) {
            const sd = Math.sqrt(sd2);
            const push = (0.62 - sd) * 0.35;
            const nx = n.pos.x + (sdx / sd) * push;
            const nz = n.pos.z + (sdz / sd) * push;
            if (!opts.isObstaclePoint || !opts.isObstaclePoint(nx, nz, 0.55)) {
              n.pos.x = nx;
              n.pos.z = nz;
            }
          }
        }
        // Stagger Rapier WASM vehicle-clearance intersection queries (1-in-4 frames, within 32m of focus)
        // so 20+ panicked fleeing NPCs NEVER burn 25ms/frame + 25MB/s WASM GC churn!
        const checkVehicleClearance =
          Boolean(opts.physics && pedestrianClearance) &&
          (n.pos.x !== beforeX || n.pos.z !== beforeZ) &&
          (!focus || Math.hypot(n.pos.x - focus.x, n.pos.z - focus.z) <= 32) &&
          (((Math.floor(nowMs / 16) + n.entry.npc.name.charCodeAt(0)) & 3) === 0);
        if (checkVehicleClearance && opts.physics && pedestrianClearance) {
          const moveX = n.pos.x - beforeX, moveZ = n.pos.z - beforeZ;
          const floor = opts.groundHeight?.(n.pos.x, n.pos.z) ?? 0;
          const block = opts.physics.world.intersectionWithShape(
            { x: n.pos.x, y: floor + 0.87, z: n.pos.z }, { x: 0, y: 0, z: 0, w: 1 },
            pedestrianClearance, undefined, undefined, undefined, n.collisionBody,
            (candidate) => {
              if (!opts.physics?.isVehicleCollider(candidate)) return false;
              const position = candidate.translation();
              return (position.x - beforeX) * moveX + (position.z - beforeZ) * moveZ >= 0;
            },
          );
          if (block) {
            // Sidestep laterally around parked cars instead of freezing in place
            const mLen = Math.hypot(moveX, moveZ) || 1;
            const sideSign = (n.entry.npc.name.charCodeAt(0) % 2 === 0 ? 1 : -1);
            n.pos.x = beforeX + (-moveZ / mLen) * sideSign * 0.55;
            n.pos.z = beforeZ + (moveX / mLen) * sideSign * 0.55;
            n.lastSpeed = 0;
            n.target = null;
            n.previousRoadNode = null;
            n.dwellUntil = nowMs + 220;
          }
        }
        // --- pick the next destination when idle (after a dwell) ---
        if (!n.target && nowMs >= n.dwellUntil && n.entry.role !== "shopkeeper") {
          const next = pickNextTarget(n);
          if (next) setTarget(n, next);
        }
        // --- distance culling & hard visible budget (caps SkinnedMesh draw calls on busy streets!) ---
        const distToFocus = focus ? Math.hypot(n.pos.x - focus.x, n.pos.z - focus.z) : 0;
        const barredCourier = Boolean(n.courierScooter) && isInsideTicketedScenicPark(n.pos.x, n.pos.z);
        const inViewRange = !barredCourier && (!focus || npcVisibleSet.has(n));
        if (n.courierScooter && n.courierScooter.visible !== inViewRange) n.courierScooter.visible = inViewRange;
        if (n.actor.group.visible !== inViewRange) {
          n.actor.group.visible = inViewRange;
          n.collisionBody?.setEnabled(inViewRange);
        }
        if (!inViewRange) {
          continue;
        }
        // --- animation LOD & placement (60Hz <22m, 30Hz 22-44m, 15Hz 44-68m) ---
        const isFleeing = n.fleeUntil > nowMs && Boolean(n.fleeDir);
        const groundY = opts.groundHeight?.(n.pos.x, n.pos.z) ?? 0;
        const animInterval = distToFocus < 22 ? 1 / 60 : distToFocus < 44 ? 1 / 30 : 1 / 15;
        const acc = (npcAnimAcc.get(n) ?? animInterval) + dt;
        const shouldTickAnim = acc >= animInterval;
        let seatAlign: (() => void) | undefined;
        if (n.courierScooter) {
          // Transfer any world yaw written by setFacing() onto the scooter root, keeping rider local yaw = 0
          if (Math.abs(n.actor.group.rotation.y) > 1e-4) {
            n.courierScooter.rotation.y = n.actor.group.rotation.y;
            n.actor.group.rotation.y = 0;
          }
          if (n.actor.group.parent !== n.courierScooter) {
            n.courierScooter.add(n.actor.group);
            n.actor.group.position.set(0, 0, 0);
            n.actor.group.rotation.y = 0;
          }
          n.courierScooter.position.set(n.pos.x, groundY, n.pos.z);
          if (shouldTickAnim) {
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
          n.actor.setState(isFleeing ? "run" : n.lastSpeed > 0.1 ? "walk" : "idle");
          n.actor.group.position.set(n.pos.x, groundY, n.pos.z);
        }
        n.collisionBody?.setNextKinematicTranslation({ x: n.pos.x, y: groundY + 0.79, z: n.pos.z });
        if (shouldTickAnim) {
          npcAnimAcc.set(n, 0);
          n.actor.update(Math.min(0.1, acc), seatAlign);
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
      const nodes = new Map<string, { point: Vec3Like; neighbors: Set<string> }>();
      localCrossings = crossings.filter((fixture) => fixture.kind === "crossing" &&
        Math.hypot(fixture.position[0] - focus.x, fixture.position[1] - focus.z) <= 680)
        .map((fixture) => fixture.position);
      const ensureNode = (point: Vec3Like) => {
        const key = roadNodeKey(point.x, point.z);
        let node = nodes.get(key);
        if (!node) { node = { point, neighbors: new Set() }; nodes.set(key, node); }
        return key;
      };
      for (const road of roads) {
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
          const off = sidewalk > 0 ? (roadWidth(road.kind, road.widthM) + sidewalk) / 2 : 0;
          const ox = off ? (-dz / length) * off : 0;
          const oz = off ? (dx / length) * off : 0;
          const steps = Math.max(1, Math.ceil(length / 30));
          for (let step = 0; step < steps; step++) {
            const t0 = step / steps, t1 = (step + 1) / steps;
            const ap: [number, number] = [p[0] + dx * t0 + ox, p[1] + dz * t0 + oz];
            const bp: [number, number] = [p[0] + dx * t1 + ox, p[1] + dz * t1 + oz];
            const mx = (ap[0] + bp[0]) / 2, mz = (ap[1] + bp[1]) / 2;
            if (Math.hypot(mx - focus.x, mz - focus.z) > 680 || opts.isRoadBlocked?.(ap, bp)) continue;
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
        if (crossing.kind !== "crossing") continue;
        const [x, z] = crossing.position;
        if (Math.hypot(x - focus.x, z - focus.z) > 680) continue;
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
      if (nodes.size === 0) return false;
      localNetworkMode = true;
      localNodes = nodes;
      const ranked = [...nodes.entries()].sort((a, b) =>
        Math.hypot(a[1].point.x - focus.x, a[1].point.z - focus.z) - Math.hypot(b[1].point.x - focus.x, b[1].point.z - focus.z));
      for (let i = 0; i < live.length; i++) {
        const n = live[i]!;
        if (n.entry.role === "shopkeeper") continue;
        if (Math.hypot(n.pos.x - focus.x, n.pos.z - focus.z) > 135) {
          const [, node] = ranked[(i * 5 + 2) % Math.min(ranked.length, 24)]!;
          n.pos.x = node.point.x; n.pos.y = node.point.y; n.pos.z = node.point.z;
          const gy = opts.groundHeight?.(n.pos.x, n.pos.z) ?? 0;
          n.actor.group.position.set(n.pos.x, gy, n.pos.z);
          n.collisionBody?.setTranslation({ x: n.pos.x, y: gy + 0.79, z: n.pos.z }, true);
        }
        n.target = null;
        n.dwellUntil = 0;
        n.waypointIdx = 0;
        const next = pickNextTarget(n);
        if (next) setTarget(n, next);
      }
      return true;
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
      for (const n of live) {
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
