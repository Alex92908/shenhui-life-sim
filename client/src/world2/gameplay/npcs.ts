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
import type { SliceFixture, SliceRoad } from "../cityData";
import { isElevatedRoad, roadWidth, sidewalkWidth } from "../render/roads";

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
  update(dt: number): void;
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
  /** Reuses the live traffic signal phase when an NPC approaches a crossing. */
  isPedestrianCrossingOpen?: (point: { x: number; z: number }, heading: number) => boolean;
  cast: NpcCastEntry[];
  playerName?: string;
  memories?: MemMap;
  onTalk?: (name: string, action: ChatAction, outcome: ChatOutcome) => void;
}

export interface NpcGroup {
  readonly actors: NpcActorState[];
  /** Stable live pedestrian positions for traffic yielding (no per-frame copy). */
  pedestrianPositions(): readonly Vec3Like[];
  update(dt: number): void;
  nearest(pos: Vec3Like, radius: number): NpcActorState | null;
  talk(id: string, action: ChatAction): { reply: string; relDelta: number } | null;
  greet(id: string): string | null;
  /** Animate a small head movement while browser TTS speaks the NPC line. */
  speak(id: string, durationSec: number): void;
  memories(): MemMap;
  /** Send a courier to a point (delivery task: pickup, then dropoff). */
  sendCourierTo(point: Vec3Like): string | null;
  /** Rebase ambient pedestrians onto the currently streamed city's local roads. */
  setLocalRoads(roads: readonly SliceRoad[], focus: Vec3Like, crossings?: readonly SliceFixture[]): boolean;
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
}

const WALK_SPEED = 1.4;
const TALK_RADIUS = 2.5;

export function createNpcGroup(opts: NpcGroupOpts): NpcGroup {
  const dayCtx: DayContext = { day: 1, cityKey: "sz", playerName: opts.playerName ?? "小文" };
  const live: LiveNpc[] = [];
  const pedestrianClearance = opts.physics ? new opts.physics.rapier.Capsule(0.57, 0.44) : null;
  let localNetworkMode = false;
  let localNodes = new Map<string, { point: Vec3Like; neighbors: Set<string> }>();
  let localCrossings: [number, number][] = [];

  const rigs = opts.rigs && opts.rigs.length > 0 ? opts.rigs : [opts.rig];
  for (let i = 0; i < opts.cast.length; i++) {
    const entry = opts.cast[i]!;
    const npc = entry.npc;
    const gender = npc.gender ?? "male";
    const wantedVariant = gender === "female" ? "michelle" : "remy";
    const rig = rigs.find((candidate) => candidate.variant === wantedVariant) ?? rigs[i % rigs.length]!;
    const actor = rig.createActor({
      shirt: npc.shirt,
      pants: npc.pants,
      faceSeed: npc.name,
      accessory: npc.accessory,
      gender,
      build: npc.build,
      height: npc.height,
      skinTone: npc.skinTone,
      hairColor: npc.hairColor,
      faceStyle: npc.faceStyle,
      hairStyle: npc.hairStyle,
    });
    // The GLB actor applies outfit colors and accessories too; primitive
    // fallback actors still use the shared 1.0 accessory builder here.
    if (!actor.isGlb) addAccessory(actor.group, npc.accessory);
    actor.group.position.set(entry.home.x, 0, entry.home.z);
    // The shopkeeper faces out of the shop, toward the counter.
    if (entry.role === "shopkeeper") actor.setFacing(Math.PI);
    opts.scene.add(actor.group);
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
    };
    live.push(person);
    if (opts.physics) {
      const { rapier, world } = opts.physics;
      const rigid = world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(person.pos.x, 0.79, person.pos.z));
      const shape = world.createCollider(rapier.ColliderDesc.capsule(0.51, 0.28), rigid);
      person.collisionBody = rigid;
      opts.physics.onVehicleImpact(shape, (direction, speed) => {
        if (person.fall) return;
        person.fall = {
          until: performance.now() + 3_000,
          x: direction.x * Math.min(3, speed * 0.4),
          z: direction.z * Math.min(3, speed * 0.4),
          angle: Math.sign(direction.x * Math.cos(actor.group.rotation.y) - direction.z * Math.sin(actor.group.rotation.y)) || 1,
        };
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
      const options = currentKey ? [...(localNodes.get(currentKey)?.neighbors ?? [])] : [];
      const forward = options.filter((key) => key !== n.previousRoadNode);
      const pool = forward.length ? forward : options;
      const nextKey = pool[Math.floor(Math.random() * pool.length)];
      if (nextKey) {
        n.previousRoadNode = currentKey;
        return { ...localNodes.get(nextKey)!.point };
      }
      return null;
    }
    if (role === "guard" || role === "commuter" || role === "courier") {
      if (wps.length === 0) return null;
      const next = wps[n.waypointIdx % wps.length]!;
      n.waypointIdx += 1;
      return { ...next };
    }
    // Wanderer: a random nearby point (Recast randomPointNear when present).
    if (opts.nav) {
      const p = opts.nav.randomPointNear(n.pos.x, n.pos.z, 30);
      if (p) return { x: p[0], y: 0, z: p[1] };
      return null; // off-mesh here — stay put, retry next dwell
    }
    const a = Math.random() * Math.PI * 2;
    const r = 8 + Math.random() * 20;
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
    update(dt: number) {
      if (!localNetworkMode) opts.crowd?.update(dt);
      const nowMs = performance.now();
      for (const n of live) {
        const actorGroup = n.actor.group;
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
          n.dwellUntil = nowMs + 350;
          actorGroup.rotation.z = 0;
          n.collisionBody?.setEnabled(true);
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
          const step = WALK_SPEED * dt;
          if (d <= Math.max(step, 0.4)) {
            n.pos.x = n.target.x; n.pos.y = n.target.y; n.pos.z = n.target.z;
            n.target = null;
            n.lastSpeed = 0;
            n.dwellUntil = nowMs + (localNetworkMode ? 350 + Math.random() * 800 : 2000 + Math.random() * 4000);
          } else {
            n.pos.x += (dx / d) * step;
            n.pos.z += (dz / d) * step;
            n.lastSpeed = WALK_SPEED;
            n.actor.setFacing(Math.atan2(dx, dz));
          }
          }
        } else {
          n.lastSpeed = 0;
        }
        if (opts.physics && pedestrianClearance && (n.pos.x !== beforeX || n.pos.z !== beforeZ)) {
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
            n.pos.x = beforeX; n.pos.z = beforeZ;
            n.lastSpeed = 0;
            if (localNetworkMode) {
              n.target = null;
              n.dwellUntil = nowMs + 360;
            }
          }
        }
        // --- pick the next destination when idle (after a dwell) ---
        if (!n.target && nowMs >= n.dwellUntil && n.entry.role !== "shopkeeper") {
          const next = pickNextTarget(n);
          if (next) setTarget(n, next);
        }
        // --- animation + placement ---
        n.actor.setState(n.lastSpeed > 0.1 ? "walk" : "idle");
        const groundY = opts.groundHeight?.(n.pos.x, n.pos.z) ?? 0;
        n.actor.group.position.set(n.pos.x, groundY, n.pos.z);
        n.collisionBody?.setNextKinematicTranslation({ x: n.pos.x, y: groundY + 0.79, z: n.pos.z });
        n.actor.update(dt);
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
        if (Math.hypot(n.pos.x - focus.x, n.pos.z - focus.z) > 460) {
          const [, node] = ranked[(i * 7) % Math.min(ranked.length, 24)]!;
          n.pos.x = node.point.x; n.pos.y = node.point.y; n.pos.z = node.point.z;
          n.actor.group.position.set(n.pos.x, 0, n.pos.z);
          n.collisionBody?.setTranslation({ x: n.pos.x, y: (opts.groundHeight?.(n.pos.x, n.pos.z) ?? 0) + 0.79, z: n.pos.z }, true);
        }
        n.target = null;
        n.dwellUntil = 0;
        n.waypointIdx = 0;
      }
      return true;
    },
    dispose() {
      for (const n of live) {
        if (n.collisionBody) opts.physics?.world.removeRigidBody(n.collisionBody);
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
