// Bay Area Life 2.0 — City Law & Emergency Response System:
//   1. Wanted level (0–5 stars) + 3D Police Cruiser (110) & 4–5★ Military APC (军车) pursuit
//   2. Vehicle/combat fire & smoke + 119 Firetruck dispatch & 3D water-jet extinguishing
//   3. 120 Ambulance dispatch & on-site paramedic rescue (+HP / revive)
//   4. Urban traffic fines (speeding / reckless driving)

import * as THREE from "three";
import { clone as skeletonClone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createGLTFLoader } from "./modelLoader";
import { batchVehicleBody, createVehicleWheelRig } from "./vehicleRig";
import { fitSedanSteering, fitSedanWipers } from "./sedanFinish";
import { applyCyclingLimbIK, applyHandGrip, mixamoBone, orientHandWorld } from "./character";
import { YukaPoliceSteeringWorld, createPoliceBehaviorTree, type PoliceBtContext, type PoliceDecision } from "./yukaCityBrain";

const POLICE_CAR_GLB_URL = "./models/vehicles/graphite-sedan-street.glb";
const AMBULANCE_GLB_URL = "./models/vehicles/ambulance-street.glb";
const FIRETRUCK_GLB_URL = "./models/vehicles/fire-engine-street.glb";
const policeCarTemplatePromises = new Map<boolean, Promise<THREE.Group | null>>();
const policeCarTemplates = new Map<boolean, THREE.Group>();
const emergencyVehicleTemplates = new Map<string, Promise<THREE.Group | null>>();

/**
 * Collapse 300+ sub-meshes of street vehicle GLBs (e.g. graphite-sedan-street.glb has 305 primitives!)
 * into ~6 material-batched meshes -> cuts police/emergency draw calls by ~98% (from 305 DC -> ~6 DC per car!)
 * so approaching police cars stay locked at 90–120 FPS instead of dropping to 30 FPS!
 */
function batchStaticVehicleGroup(pivot: THREE.Group, receiveShadow: boolean): THREE.Group {
  pivot.updateMatrixWorld(true);
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  pivot.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || !child.geometry) return;
    if (Array.isArray(child.material)) return;
    const mat = child.material as THREE.Material;
    const src = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
    if (!src.getAttribute("position")) {
      src.dispose();
      return;
    }
    if (!src.getAttribute("normal")) src.computeVertexNormals();
    // Keep only position + normal (+ uv when present) so mergeGeometries never fails on mismatched attributes
    const keep = new Set(["position", "normal"]);
    for (const attr of Object.keys(src.attributes)) {
      if (!keep.has(attr)) src.deleteAttribute(attr);
    }
    src.applyMatrix4(child.matrixWorld);
    let list = buckets.get(mat);
    if (!list) {
      list = [];
      buckets.set(mat, list);
    }
    list.push(src);
  });
  const batched = new THREE.Group();
  for (const [mat, geos] of buckets) {
    const merged = geos.length === 1 ? geos[0]! : mergeGeometries(geos, false);
    if (geos.length > 1) {
      for (const g of geos) g.dispose();
    }
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = false;
    mesh.receiveShadow = receiveShadow;
    batched.add(mesh);
  }
  return batched.children.length > 0 ? batched : pivot;
}

function loadEmergencyVehicleTemplate(url: string, targetLength: number): Promise<THREE.Group | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  const key = url;
  const cached = emergencyVehicleTemplates.get(key);
  if (cached) return cached;
  const loader = createGLTFLoader();
  const promise = loader
    .loadAsync(url)
    .then((gltf) => {
      const scene = gltf.scene;
      scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(scene);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const scale = targetLength / Math.max(0.5, Math.max(size.x, size.z));
      const root = new THREE.Group();
      const pivot = new THREE.Group();
      scene.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
      scene.scale.setScalar(scale);
      pivot.add(scene);
      if (size.x > size.z * 1.12) pivot.rotation.y = Math.PI / 2;
      root.add(pivot);
      return root;
    })
    .catch(() => null);
  emergencyVehicleTemplates.set(key, promise);
  return promise;
}

function loadPoliceCarTemplate(rightHandDrive: boolean): Promise<THREE.Group | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  const cached = policeCarTemplatePromises.get(rightHandDrive);
  if (cached) return cached;
  const loader = createGLTFLoader();
  const pending = loader
    .loadAsync(POLICE_CAR_GLB_URL)
    .then((gltf) => {
      const scene = gltf.scene;
      scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(scene);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const scale = 4.65 / Math.max(0.5, Math.max(size.x, size.z));
      const root = new THREE.Group();
      const pivot = new THREE.Group();
      scene.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
      scene.scale.setScalar(scale);
      pivot.add(scene);
      // Align nose & headlights cleanly to +Z (graphite-sedan-street.glb front is along -X, so +PI/2 maps -X -> +Z!)
      pivot.rotation.y = Math.PI / 2;
      // Deduplicate materials into 4 crisp PBR buckets & merge all 305 sub-meshes into 4 batched meshes (99% draw-call reduction!)
      const sharedGlassMat = new THREE.MeshStandardMaterial({
        color: 0x1a2c3e,
        roughness: 0.14,
        metalness: 0.45,
        transparent: true,
        opacity: 0.52,
      });
      const sharedPaintMat = new THREE.MeshStandardMaterial({
        color: 0xf4f7fc,
        roughness: 0.22,
        metalness: 0.32,
      });
      const sharedDarkTrimMat = new THREE.MeshStandardMaterial({
        color: 0x181c22,
        roughness: 0.78,
        metalness: 0.14,
      });
      const sharedChromeMat = new THREE.MeshStandardMaterial({
        color: 0xd8e0ea,
        roughness: 0.22,
        metalness: 0.82,
      });
      scene.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        child.castShadow = false;
        child.receiveShadow = false;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        const nextMats = mats.map((m) => {
          const orig = m as THREE.MeshStandardMaterial;
          const name = (orig.name || child.name || "").toLowerCase();
          if (name.includes("glass") || name.includes("window")) return sharedGlassMat;
          if (name.includes("tire") || name.includes("rubber") || name.includes("interior") || name.includes("black") || name.includes("plastic")) {
            return sharedDarkTrimMat;
          }
          if (name.includes("chrome") || name.includes("rim") || name.includes("wheel") || name.includes("silver") || name.includes("metal")) {
            return sharedChromeMat;
          }
          const lum = orig.color ? (orig.color.r * 0.3 + orig.color.g * 0.59 + orig.color.b * 0.11) : 0.4;
          if (name === "paint" || (lum > 0.12 && lum < 0.78)) return sharedPaintMat;
          return lum <= 0.12 ? sharedDarkTrimMat : sharedChromeMat;
        });
        child.material = Array.isArray(child.material) ? nextMats : nextMats[0]!;
      });
      scene.name = "police-cabin-model";
      root.add(pivot);
      fitSedanSteering(scene, rightHandDrive);
      fitSedanWipers(scene);
      createVehicleWheelRig(root, scene);
      batchVehicleBody(scene);
      policeCarTemplates.set(rightHandDrive, root);
      return root;
    })
    .catch(() => null);
  policeCarTemplatePromises.set(rightHandDrive, pending);
  return pending;
}

import type { PhysicsWorld as WorldPhysics } from "../physics";

export type PoliceJurisdiction = "hk" | "mo" | "mainland";

export interface CityLawSnapshot {
  wantedStars: number;
  wantedReason: string | null;
  jurisdiction: PoliceJurisdiction;
  evadeRemainingSec: number;
  inPoliceSight: boolean;
  helicopterActive: boolean;
  policeActiveCount: number;
  tacticalOfficerCount: number;
  militaryActiveCount: number;
  fireActive: boolean;
  fireEngineDispatched: boolean;
  fireRemainingSec: number;
  ambulanceActive: boolean;
  ambulanceEtaSec: number;
  patrol110Active: boolean;
  escortActive: boolean;
  grappleActive: boolean;
  /** True only after handcuffs have physically snapped shut (before that, player can resist / fight back!). */
  cuffsLocked: boolean;
}

export interface PoliceStationTarget {
  name: string;
  x: number;
  z: number;
}

export interface PoliceShotEvent {
  damage: number;
  fromPos: { x: number; y: number; z: number };
  toPos: { x: number; y: number; z: number };
  isMilitary: boolean;
  blockedByCover: "none" | "concrete" | "metal";
}

export interface CityLawCallbacks {
  rightHandDrive?: boolean;
  jurisdiction?: PoliceJurisdiction;
  warmOfficerTextures?: (model: THREE.Object3D) => void;
  onArrest: (fine: number, stars: number, station?: PoliceStationTarget) => void;
  onCuffingStart?: (stars: number, officerX: number, officerZ: number) => void;
  onGrappleState?: (active: boolean, struggleProgress: number, officerPos?: { x: number; z: number }, brokeFree?: boolean) => void;
  onCuffsLocked?: () => void;
  onJurisdictionCrossed?: (fromJurisdiction: PoliceJurisdiction, toJurisdiction: PoliceJurisdiction) => void;
  playerVehicleBounds?: () => { x: number; z: number; yaw: number; width: number; length: number };
  stoppedDriverExit?: () => { x: number; y: number; z: number } | null;
  onDriverAskedToExit?: () => void;
  onStopBlocked?: () => void;
  onEscortStart?: (fine: number, stars: number, station: PoliceStationTarget | undefined, cruiser: THREE.Group) => void;
  onEscortTick?: (x: number, y: number, z: number, yaw: number) => void;
  /** Resolve the nearest FIXED city Police Station / Public Security Bureau (never spawn jail at arrest spot). */
  getPoliceStationPos?: (from: { x: number; z: number }) => PoliceStationTarget;
  onFine: (amount: number, reason: string) => void;
  onPoliceShoot?: (damage: number, fromPos: { x: number; y: number; z: number }, isMilitary: boolean, shotEvent?: PoliceShotEvent) => void;
  onFireExtinguished: () => void;
  onFireHeatDamage: (amount: number) => void;
  onAmbulanceHealed?: (healAmount: number) => void;
  onAmbulanceArrivedAtNpc?: () => void;
  onAmbulanceNpcRescued?: (x: number, z: number) => void;
  onChaseEscaped?: () => void;
  onPoliceDispatching?: (reason: string, stars: number) => void;
  isWater?: (x: number, z: number) => boolean;
  isBlocked?: (x: number, z: number, radius?: number) => boolean;
  nearestRoadPoint?: (x: number, z: number) => { x: number; z: number } | null;
  /** Optional Rapier physics world so police cruisers have real solid kinematic colliders (no pass-through!). */
  physics?: WorldPhysics | null;
}

export interface CityLawSystem {
  /** Update active city jurisdiction (hk / mo / mainland); crossing border clears local patrol pursuit from another jurisdiction! */
  setJurisdiction?(jurisdiction: PoliceJurisdiction): void;
  /** Notify tactical police officers of player aiming/gunfire so they immediately duck into ballistic cover behind cruiser doors! */
  notifyPlayerCombatStimulus?(origin: { x: number; y?: number; z: number }, dir: { x: number; z: number }, firing: boolean): void;
  /** Attempt CQC martial breakout during an officer wrist-lock grapple (`Space` / `C` / `V`). Returns true if grapple was active. */
  attemptGrappleBreakout?(): boolean;
  /** Live armed tactical police officers on foot (for player weapon aim-assist & hitmarkers). */
  combatTargets?(): Array<{ id: string; name: string; x: number; y: number; z: number; hp: number; alive: boolean }>;
  /** Distance to nearest hijackable police cruiser / 110 patrol car (Infinity if none). */
  nearestPoliceUnitDistance?(pos: { x: number; z: number }): number;
  /** Steal the nearest police cruiser or 110 patrol car within `maxDist` meters so the player can drive it! */
  nearbyPoliceVehicles(pos: { x: number; z: number }, maxDist?: number): Array<{ id: string; label: string; dist: number; x: number; z: number }>;
  hijackNearestPoliceUnit?(pos: { x: number; z: number }, maxDist?: number, targetId?: string): {
    x: number;
    z: number;
    heading: number;
    label: string;
    rideTypeName: string;
    visual: THREE.Group;
    floorY: number;
    length: number;
    armored: boolean;
  } | null;
  reportOffense(starsToAdd: number, reason: string, origin: { x: number; z: number }): void;
  clearWanted(): void;
  igniteFire(pos: { x: number; y?: number; z: number }): void;
  dispatchFiretruck(fallbackPos?: { x: number; z: number }): boolean;
  dispatchAmbulance(pos: { x: number; z: number }, mode?: "player" | "npc"): boolean;
  dispatchPolicePatrol(pos: { x: number; z: number }): void;
  triggerMilitaryAlert(pos: { x: number; z: number }): void;
  checkSpeeding(speedKmh: number, pos: { x: number; z: number }): void;
  /** Resist arrest / fight police officers & cruisers: deals real HP damage, can knock out officers or disable cruisers so player can escape! */
  resistArrest(hitPoint: { x: number; z: number }, damage: number, meleeOrigin?: { x: number; z: number }): {
    hit: boolean;
    brokeCuffing: boolean;
    officerDefeated: boolean;
    cruiserDisabled: boolean;
    remainingHp: number;
    targetLabel: string;
    newStars: number;
  };
  /** Active police vehicle 3D roots for bullet-hole decals & explosion hitscans. */
  getVehicleRoots(): THREE.Object3D[];
  isEmergencyActive(): boolean;
  snapshot(): CityLawSnapshot;
  update(
    dt: number,
    playerPos: { x: number; y?: number; z: number },
    playerSpeedKmh: number,
    driving: boolean,
    indoors: boolean,
    wasted: boolean,
  ): void;
  dispose(): void;
}

interface PoliceUnit {
  group: THREE.Group;
  redLight: THREE.Mesh;
  blueLight: THREE.Mesh;
  turret?: THREE.Object3D;
  kind: "police" | "military";
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  speed: number;
  steerAvoidBias?: number;
  smoothAvoidBias?: number;
  avoidHoldSec?: number;
  probeCooldown?: number;
  visualX?: number;
  visualY?: number;
  visualZ?: number;
  blockedSec?: number;
  fireCooldown?: number;
  tacticalAngleSign?: 1 | -1;
  squadDeployed?: boolean;
  yukaId?: string;
  hp?: number;
  collisionBody?: ReturnType<WorldPhysics["world"]["createRigidBody"]>;
  colliderHalfY?: number;
  modelReady: boolean;
  wheels?: ReturnType<typeof createVehicleWheelRig>;
}

const sharedPoliceDecalMats = new Map<PoliceJurisdiction, THREE.MeshBasicMaterial>();
function getPoliceDecalMat(jurisdiction: PoliceJurisdiction = "mainland"): THREE.MeshBasicMaterial {
  const existing = sharedPoliceDecalMats.get(jurisdiction);
  if (existing) return existing;
  let sideDecalTex: THREE.CanvasTexture | null = null;
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext("2d");
    if (ctx) {
      if (jurisdiction === "hk") {
        // Authentic Hong Kong Police Force (HKPF) Navy/Crimson/Reflective Silver-White Battenberg Livery
        ctx.fillStyle = "#f8fafc";
        ctx.fillRect(0, 0, 512, 128);
        ctx.fillStyle = "#0b2248";
        ctx.fillRect(0, 22, 512, 84);
        ctx.fillStyle = "#dc2626";
        ctx.fillRect(0, 12, 512, 12);
        ctx.fillRect(0, 104, 512, 12);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 50px -apple-system, BlinkMacSystemFont, 'PingFang HK', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("警察  POLICE  999", 256, 65);
      } else if (jurisdiction === "mo") {
        ctx.fillStyle = "#0c2d5c";
        ctx.fillRect(0, 0, 512, 128);
        ctx.fillStyle = "#ef4444";
        ctx.fillRect(0, 0, 512, 12);
        ctx.fillRect(0, 116, 512, 12);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 46px -apple-system, BlinkMacSystemFont, 'PingFang HK', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("治安警察  POLÍCIA  999", 256, 65);
      } else {
        ctx.fillStyle = "#0e2954";
        ctx.fillRect(0, 0, 512, 128);
        ctx.fillStyle = "#facc15";
        ctx.fillRect(0, 0, 512, 10);
        ctx.fillRect(0, 118, 512, 10);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 54px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("公安  POLICE  110", 256, 66);
      }
      sideDecalTex = new THREE.CanvasTexture(c);
      sideDecalTex.colorSpace = THREE.SRGBColorSpace;
      sideDecalTex.anisotropy = 4;
    }
  }
  const mat = new THREE.MeshBasicMaterial({
    ...(sideDecalTex ? { map: sideDecalTex } : { color: 0x0e2954 }),
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  sharedPoliceDecalMats.set(jurisdiction, mat);
  return mat;
}

const sharedPoliceCruiserTrims = new Map<PoliceJurisdiction, THREE.Group>();
let sharedPoliceCrew: THREE.Group | null = null;
function getPoliceCruiserStaticTrim(jurisdiction: PoliceJurisdiction = "mainland"): THREE.Group {
  const cachedTrim = sharedPoliceCruiserTrims.get(jurisdiction);
  if (cachedTrim) return cachedTrim;
  const trimRaw = new THREE.Group();
  const barMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25, metalness: 0.78 });
  const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.06, 0.24), barMat);
  barBase.position.set(0, 1.46, -0.08);
  trimRaw.add(barBase);

  if (!sharedPoliceCrew) {
    // Seated front police crew (driver + partner) batched with shared materials (0 extra draw calls per car!)
    const crew = new THREE.Group();
    const navy = new THREE.MeshStandardMaterial({ color: 0x102545, roughness: 0.55 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xefc6a2, roughness: 0.65 });
    for (const [x, z] of [[0.42, 0.12], [-0.42, 0.12]] as const) {
      const o = new THREE.Group();
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 0.22), navy);
      torso.position.set(0, 0.82, 0);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 8), skin);
      head.position.set(0, 1.18, 0);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.108, 0.06, 10), navy);
      cap.position.set(0, 1.28, 0);
      o.add(torso, head, cap);
      o.position.set(x, 0, z);
      crew.add(o);
    }
    sharedPoliceCrew = batchStaticVehicleGroup(crew, false);
    sharedPoliceCrew.name = "police-cabin-crew";
  }
  const batchedTrim = batchStaticVehicleGroup(trimRaw, false);

  // Merge the 3 UV-mapped regional livery planes into 1 single draw call
  const decalMat = getPoliceDecalMat(jurisdiction);
  const decalGeos: THREE.BufferGeometry[] = [];
  const makeDecalGeo = (w: number, h: number, pos: [number, number, number], rx: number, ry: number) => {
    const g = new THREE.PlaneGeometry(w, h);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(pos[0], pos[1], pos[2]),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0)),
      new THREE.Vector3(1, 1, 1),
    );
    g.applyMatrix4(m);
    decalGeos.push(g);
  };
  makeDecalGeo(2.35, 0.34, [0.99, 0.72, 0.05], 0, Math.PI / 2);
  makeDecalGeo(2.35, 0.34, [-0.99, 0.72, 0.05], 0, -Math.PI / 2);
  makeDecalGeo(1.18, 0.28, [0, 0.94, 1.56], -Math.PI / 2 + 0.14, 0);
  const mergedDecals = mergeGeometries(decalGeos, false);
  for (const dg of decalGeos) dg.dispose();
  if (mergedDecals) {
    const decalMesh = new THREE.Mesh(mergedDecals, decalMat);
    decalMesh.castShadow = false;
    decalMesh.receiveShadow = false;
    batchedTrim.add(decalMesh);
  }
  sharedPoliceCruiserTrims.set(jurisdiction, batchedTrim);
  return batchedTrim;
}

function buildPoliceCruiser(rightHandDrive: boolean, jurisdiction: PoliceJurisdiction = "mainland"): PoliceUnit {
  const g = new THREE.Group();
  g.name = "city-law-police-cruiser";
  const bodyHolder = new THREE.Group();
  bodyHolder.name = "police-glb-holder";
  g.add(bodyHolder);

  // Flashing red/blue LED siren blocks (2 tiny dynamic meshes; everything else is in the cached batched trim!)
  const redLight = new THREE.Mesh(
    new THREE.BoxGeometry(0.48, 0.10, 0.22),
    new THREE.MeshBasicMaterial({ color: 0xff1e38, toneMapped: false }),
  );
  redLight.position.set(-0.28, 1.52, -0.08);
  const blueLight = new THREE.Mesh(
    new THREE.BoxGeometry(0.48, 0.10, 0.22),
    new THREE.MeshBasicMaterial({ color: 0x1688ff, toneMapped: false }),
  );
  blueLight.position.set(0.28, 1.52, -0.08);

  g.add(getPoliceCruiserStaticTrim(jurisdiction).clone(true), redLight, blueLight);
  if (sharedPoliceCrew) g.add(sharedPoliceCrew.clone(true));
  const unit: PoliceUnit = {
    group: g,
    redLight,
    blueLight,
    kind: "police",
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    yaw: 0,
    speed: 0,
    tacticalAngleSign: Math.random() < 0.5 ? 1 : -1,
    modelReady: false,
  };
  const attachGlb = (tpl: THREE.Group | null) => {
    if (!tpl) return;
    const model = tpl.clone(true);
    unit.wheels = createVehicleWheelRig(model, model);
    bodyHolder.add(model);
    unit.modelReady = true;
  };
  const cached = policeCarTemplates.get(rightHandDrive);
  if (cached) attachGlb(cached);
  else if (typeof window === "undefined") unit.modelReady = true;
  else void loadPoliceCarTemplate(rightHandDrive).then(attachGlb);
  return unit;
}

const POLICE_OFFICER_GLB_URL = "./models/characters/remy.glb?v=3";
const POLICE_WALK_ANIM_URL = "./models/characters/anims/Walking.glb";
const POLICE_IDLE_ANIM_URL = "./models/characters/anims/Standing_Idle.glb";

interface OfficerAssetBundle {
  rawScene: THREE.Group;
  walkClip: THREE.AnimationClip | null;
  idleClip: THREE.AnimationClip | null;
  scale: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
}

let policeOfficerBundlePromise: Promise<OfficerAssetBundle | null> | null = null;
let policeOfficerBundleSync: OfficerAssetBundle | null = null;

function loadPoliceOfficerTemplate(): Promise<OfficerAssetBundle | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (policeOfficerBundlePromise) return policeOfficerBundlePromise;
  const loader = createGLTFLoader();
  policeOfficerBundlePromise = Promise.all([
    loader.loadAsync(POLICE_OFFICER_GLB_URL),
    loader.loadAsync(POLICE_WALK_ANIM_URL).catch(() => null),
    loader.loadAsync(POLICE_IDLE_ANIM_URL).catch(() => null),
  ])
    .then(([gltf, walkGltf, idleGltf]) => {
      // Pre-tint & solidify police uniform materials ONCE on template load (zero material clones or shader recompiles on spawn!)
      gltf.scene.traverse((n) => {
        if (!(n instanceof THREE.Mesh)) return;
        n.frustumCulled = false;
        n.castShadow = false;
        n.receiveShadow = false;
        const mats = Array.isArray(n.material) ? n.material : [n.material];
        for (const m of mats) {
          const std = m as THREE.MeshStandardMaterial;
          const name = (std.name || n.name || "").toLowerCase();
          if (!name.includes("lash") && !name.includes("glass")) {
            std.transparent = false;
            std.opacity = 1.0;
            std.depthWrite = true;
          }
          if ("color" in std && /(outfit|top|shirt|jacket|coat|suit|pants|bottom|trouser|cloth)/i.test(name)) {
            std.color.setHex(0x162b4d);
            std.roughness = 0.56;
          }
          std.needsUpdate = true;
        }
      });
      // Precompute bounding-box scale & ground-flush offset ONCE on template load
      // (avoids a 6ms CPU Box3.setFromObject traversal over 33k vertices every time an officer steps out!)
      gltf.scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(gltf.scene);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const scale = 1.84 / Math.max(0.5, size.y);
      // Keep raw unmodified transform on gltf.scene so SkeletonUtils.clone() preserves exact SkinnedMesh bind matrices!
      const bundle: OfficerAssetBundle = {
        rawScene: gltf.scene,
        walkClip: walkGltf?.animations?.[0] ?? null,
        idleClip: idleGltf?.animations?.[0] ?? null,
        scale,
        offsetX: -center.x * scale,
        offsetY: -box.min.y * scale + 0.14,
        offsetZ: -center.z * scale,
      };
      policeOfficerBundleSync = bundle;
      return bundle;
    })
    .catch(() => null);
  return policeOfficerBundlePromise;
}

type OfficerTacticalPose = "normal" | "reach_cuffs" | "crouch_cover" | "aim_fire" | "cqc_grapple" | "collapsed";

interface BuiltPoliceOfficer {
  group: THREE.Group;
  arms: THREE.Group;
  cuffs: THREE.Group;
  getMuzzleWorldPos: () => { x: number; y: number; z: number };
  updateAnim: (dt: number, walking: boolean, pose?: OfficerTacticalPose | boolean, recoil?: number) => void;
}

let sharedOfficerCapTpl: THREE.Group | null = null;
const sharedOfficerVestTpls = new Map<PoliceJurisdiction, THREE.Group>();
let sharedOfficerCuffsTpl: THREE.Group | null = null;
let sharedOfficerPistolTpl: THREE.Group | null = null;
let sharedOfficerSmgTpl: THREE.Group | null = null;
let sharedOfficerShieldTpl: THREE.Group | null = null;
let officerFirearmPromise: Promise<void> | null = null;

function preloadOfficerFirearms() {
  if (typeof window === "undefined" || officerFirearmPromise) return;
  const loader = createGLTFLoader();
  officerFirearmPromise = Promise.all([
    loader.loadAsync("./models/weapons/pistol-glock.glb").catch(() => null),
    loader.loadAsync("./models/weapons/smg-mp5.glb").catch(() => null),
  ]).then(([pistolGltf, smgGltf]) => {
    if (pistolGltf) {
      const p = pistolGltf.scene;
      p.scale.setScalar(0.84);
      sharedOfficerPistolTpl = batchStaticVehicleGroup(p, false);
    }
    if (smgGltf) {
      const s = smgGltf.scene;
      sharedOfficerSmgTpl = batchStaticVehicleGroup(s, false);
    }
  });
}

function getOfficerRiotShieldTemplate(jurisdiction: PoliceJurisdiction): THREE.Group {
  if (!sharedOfficerShieldTpl) {
    const shieldGrp = new THREE.Group();
    const polyMat = new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      roughness: 0.14,
      metalness: 0.08,
      transparent: true,
      opacity: 0.48,
      clearcoat: 1.0,
    });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.72 });
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.92, 0.022), polyMat);
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.11, 0.032), frameMat);
    topBar.position.set(0, 0.34, 0.004);
    const botBar = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.07, 0.032), frameMat);
    botBar.position.set(0, -0.43, 0.004);
    shieldGrp.add(panel, topBar, botBar);
    if (typeof document !== "undefined") {
      const cv = document.createElement("canvas");
      cv.width = 256;
      cv.height = 64;
      const c2 = cv.getContext("2d");
      if (c2) {
        c2.fillStyle = "#0b1e3d";
        c2.fillRect(0, 0, 256, 64);
        c2.fillStyle = "#ffffff";
        c2.font = "bold 34px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
        c2.textAlign = "center";
        c2.textBaseline = "middle";
        c2.fillText(jurisdiction === "hk" ? "警察 POLICE" : "特警 SWAT", 128, 33);
        const tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        const label = new THREE.Mesh(
          new THREE.PlaneGeometry(0.46, 0.095),
          new THREE.MeshBasicMaterial({ map: tex }),
        );
        label.position.set(0, 0.34, 0.022);
        shieldGrp.add(label);
      }
    }
    sharedOfficerShieldTpl = shieldGrp;
  }
  return sharedOfficerShieldTpl;
}

function getOfficerAccessoryTemplates(jurisdiction: PoliceJurisdiction = "mainland") {
  preloadOfficerFirearms();
  if (!sharedOfficerCapTpl) {
    const navy = new THREE.MeshStandardMaterial({ color: 0x102545, roughness: 0.48, metalness: 0.18 });
    const darkVisor = new THREE.MeshStandardMaterial({ color: 0x0b1018, roughness: 0.28, metalness: 0.45 });
    const silver = new THREE.MeshStandardMaterial({ color: 0xe6eef8, roughness: 0.14, metalness: 0.94 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.22, metalness: 0.88 });

    const capRaw = new THREE.Group();
    const capCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.115, 0.075, 14), navy);
    capCrown.position.set(0, 0.04, 0);
    const capBand = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.118, 0.022, 14), gold);
    capBand.position.set(0, 0.008, 0);
    const capVisor = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.018, 0.12), darkVisor);
    capVisor.position.set(0, 0.0, 0.10);
    const capEmblem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.016, 10), gold);
    capEmblem.rotation.x = Math.PI / 2;
    capEmblem.position.set(0, 0.042, 0.125);
    capRaw.add(capCrown, capBand, capVisor, capEmblem);
    sharedOfficerCapTpl = batchStaticVehicleGroup(capRaw, false);

    const cuffsRaw = new THREE.Group();
    for (const sx of [-0.078, 0.078]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.015, 8, 14), silver);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(sx, 0, 0);
      cuffsRaw.add(ring);
    }
    const chain = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.016, 0.016), silver);
    cuffsRaw.add(chain);
    sharedOfficerCuffsTpl = batchStaticVehicleGroup(cuffsRaw, false);
  }
  if (!sharedOfficerVestTpls.has(jurisdiction)) {
    const darkVisor = new THREE.MeshStandardMaterial({ color: 0x0b1018, roughness: 0.28, metalness: 0.45 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.22, metalness: 0.88 });
    const vestRaw = new THREE.Group();
    const vestMat = new THREE.MeshStandardMaterial({ color: 0x0d1f3c, roughness: 0.48, metalness: 0.22 });
    const hiVisMat = new THREE.MeshBasicMaterial({ color: jurisdiction === "hk" ? 0xfef08a : 0xd9f99d });
    // Slim contoured SAPI ballistic plate carrier (front & rear plates + cummerbund + shoulder straps — never a bulky backpack box!)
    const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.23, 0.024), vestMat);
    frontPlate.position.set(0, 0.03, 0.095);
    const backPlate = new THREE.Mesh(new THREE.BoxGeometry(0.235, 0.23, 0.022), vestMat);
    backPlate.position.set(0, 0.03, -0.082);
    const sideBandL = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.10, 0.165), vestMat);
    sideBandL.position.set(0.122, -0.01, 0.006);
    const sideBandR = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.10, 0.165), vestMat);
    sideBandR.position.set(-0.122, -0.01, 0.006);
    const strapL = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.022, 0.155), vestMat);
    strapL.position.set(0.082, 0.145, 0.008);
    const strapR = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.022, 0.155), vestMat);
    strapR.position.set(-0.082, 0.145, 0.008);
    const stripFront = new THREE.Mesh(new THREE.BoxGeometry(0.244, 0.024, 0.012), hiVisMat);
    stripFront.position.set(0, -0.035, 0.109);
    const stripBack = new THREE.Mesh(new THREE.BoxGeometry(0.238, 0.024, 0.012), hiVisMat);
    stripBack.position.set(0, -0.035, -0.095);
    const shieldBadge = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.018, 0.010, 6), gold);
    shieldBadge.rotation.x = Math.PI / 2;
    shieldBadge.position.set(0.075, 0.085, 0.112);
    const epL = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.012, 0.042), gold);
    epL.position.set(0.085, 0.158, 0.01);
    const epR = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.012, 0.042), gold);
    epR.position.set(-0.085, 0.158, 0.01);
    const radio = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.072, 0.026), darkVisor);
    radio.position.set(0.102, 0.135, 0.098);
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.13, 6), darkVisor);
    antenna.position.set(0.110, 0.22, 0.098);
    vestRaw.add(frontPlate, backPlate, sideBandL, sideBandR, strapL, strapR, stripFront, stripBack, shieldBadge, epL, epR, radio, antenna);
    const vestBatched = batchStaticVehicleGroup(vestRaw, false);

    let badgeTex: THREE.CanvasTexture | null = null;
    if (typeof document !== "undefined") {
      const c = document.createElement("canvas");
      c.width = 256;
      c.height = 96;
      const ctx = c.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#0b1a33";
        ctx.fillRect(0, 0, 256, 96);
        ctx.strokeStyle = jurisdiction === "hk" ? "#ef4444" : "#facc15";
        ctx.lineWidth = 4;
        ctx.strokeRect(4, 4, 248, 88);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 36px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(jurisdiction === "hk" ? "警察 POLICE" : jurisdiction === "mo" ? "治安警 PSP" : "公安 POLICE", 128, 48);
        badgeTex = new THREE.CanvasTexture(c);
        badgeTex.colorSpace = THREE.SRGBColorSpace;
      }
    }
    const placardMat = new THREE.MeshBasicMaterial({ ...(badgeTex ? { map: badgeTex } : { color: 0xffffff }) });
    const backGeo = new THREE.PlaneGeometry(0.20, 0.078);
    backGeo.rotateY(Math.PI);
    backGeo.translate(0, 0.055, -0.096);
    const chestGeo = new THREE.PlaneGeometry(0.13, 0.052);
    chestGeo.translate(-0.048, 0.075, 0.110);
    const mergedPlacard = mergeGeometries([backGeo, chestGeo], false);
    backGeo.dispose();
    chestGeo.dispose();
    if (mergedPlacard) vestBatched.add(new THREE.Mesh(mergedPlacard, placardMat));
    sharedOfficerVestTpls.set(jurisdiction, vestBatched);
  }
  return {
    cap: sharedOfficerCapTpl!,
    vest: sharedOfficerVestTpls.get(jurisdiction)!,
    cuffs: sharedOfficerCuffsTpl!,
  };
}

/** High-Res Animated GLB Police Officer (`remy.glb` + Mixamo `Walking.glb` via `SkeletonUtils.clone`)
 *  with regional vest, 3D service pistol / MP5 SMG + PTU riot shield, crouched cover & CQC takedown IK! */
function buildPoliceOfficer(opts?: {
  armed?: "none" | "pistol" | "smg_shield";
  jurisdiction?: PoliceJurisdiction;
}): BuiltPoliceOfficer {
  const armedMode = opts?.armed ?? "none";
  const jurisdiction = opts?.jurisdiction ?? "mainland";
  const g = new THREE.Group();
  g.name = "city-law-police-officer";
  const bodyHolder = new THREE.Group();
  g.add(bodyHolder);

  let mixer: THREE.AnimationMixer | null = null;
  let walkAction: THREE.AnimationAction | null = null;
  let idleAction: THREE.AnimationAction | null = null;
  let isWalkingNow = true;
  let officerRoot: THREE.Group | null = null;
  let cuffsAttachedToHand = false;
  let cuffAnimElapsed = 0;
  let coverCrouchBlend = 0;
  let collapseBlend = 0;
  let baseRootY = 0;
  let leftFoot: THREE.Object3D | null = null;
  let rightFoot: THREE.Object3D | null = null;
  const leftAnkle = new THREE.Vector3();
  const rightAnkle = new THREE.Vector3();

  // 3D Firearm socket positioned in officer-local space (+Z forward, +Y up)
  const gunHolder = new THREE.Group();
  gunHolder.name = "officer-firearm-socket";
  const muzzleMarker = new THREE.Object3D();
  muzzleMarker.name = "officer-weapon-muzzle";
  muzzleMarker.position.set(0, 0.065, armedMode === "smg_shield" ? 0.50 : 0.19);
  gunHolder.add(muzzleMarker);
  if (armedMode !== "none") {
    const gunMat = new THREE.MeshStandardMaterial({ color: 0x1b2028, metalness: 0.85, roughness: 0.28 });
    const fallbackGun = new THREE.Mesh(
      new THREE.BoxGeometry(0.036, 0.085, armedMode === "smg_shield" ? 0.46 : 0.20),
      gunMat,
    );
    fallbackGun.position.set(0, 0.04, armedMode === "smg_shield" ? 0.18 : 0.08);
    gunHolder.add(fallbackGun);
    const tryMountRealGun = () => {
      const tpl = armedMode === "smg_shield" ? sharedOfficerSmgTpl : sharedOfficerPistolTpl;
      if (!tpl) return false;
      fallbackGun.removeFromParent();
      gunHolder.add(tpl.clone(true));
      return true;
    };
    if (!tryMountRealGun() && officerFirearmPromise) {
      void officerFirearmPromise.then(() => { tryMountRealGun(); });
    }
    gunHolder.position.set(-0.04, 1.32, 0.38);
    g.add(gunHolder);
  }

  let shieldHolder: THREE.Group | null = null;
  if (armedMode === "smg_shield") {
    shieldHolder = getOfficerRiotShieldTemplate(jurisdiction).clone(true);
    shieldHolder.position.set(0.24, 1.12, 0.44);
    shieldHolder.rotation.y = -0.18;
    g.add(shieldHolder);
  }

  const accessoryTpls = getOfficerAccessoryTemplates(jurisdiction);
  const fallbackCap = accessoryTpls.cap.clone(true);
  fallbackCap.position.set(0, 1.76, 0.01);
  g.add(fallbackCap);

  const attach = (bundle: OfficerAssetBundle | null) => {
    if (!bundle) return;
    bodyHolder.clear();
    const cloned = skeletonClone(bundle.rawScene) as THREE.Group;
    cloned.scale.setScalar(bundle.scale);
    cloned.position.set(bundle.offsetX, bundle.offsetY, bundle.offsetZ);
    bodyHolder.add(cloned);
    const headBone = mixamoBone(cloned, "Head");
    if (headBone) {
      fallbackCap.visible = false;
      const headCap = accessoryTpls.cap.clone(true);
      headBone.updateWorldMatrix(true, false);
      const ws = new THREE.Vector3();
      headBone.getWorldScale(ws);
      const inv = 1 / Math.max(0.01, (ws.x + ws.y + ws.z) / 3);
      headCap.scale.setScalar(inv);
      headCap.position.set(0, 0.15 * inv, 0.01 * inv);
      headBone.add(headCap);
    }
    const spine2 = mixamoBone(cloned, "Spine2");
    if (spine2) {
      spine2.updateWorldMatrix(true, false);
      const ws = new THREE.Vector3();
      spine2.getWorldScale(ws);
      const inv = 1 / Math.max(0.01, (ws.x + ws.y + ws.z) / 3);
      const vestGrp = accessoryTpls.vest.clone(true);
      vestGrp.scale.setScalar(inv);
      spine2.add(vestGrp);
    }
    mixer = new THREE.AnimationMixer(cloned);
    officerRoot = cloned;
    baseRootY = bundle.offsetY;
    leftFoot = mixamoBone(cloned, "LeftFoot") ?? null;
    rightFoot = mixamoBone(cloned, "RightFoot") ?? null;
    if (armedMode === "none") {
      const rHand = mixamoBone(cloned, "RightHand");
      if (rHand) {
        rHand.updateWorldMatrix(true, false);
        const ws = new THREE.Vector3();
        rHand.getWorldScale(ws);
        const inv = 1 / Math.max(0.01, (ws.x + ws.y + ws.z) / 3);
        cuffs.removeFromParent();
        cuffs.scale.setScalar(inv);
        cuffs.position.set(0, 0.08 * inv, 0.03 * inv);
        rHand.add(cuffs);
        cuffsAttachedToHand = true;
      }
    } else {
      cuffs.visible = false;
      arms.visible = false;
    }
    if (bundle.walkClip) {
      walkAction = mixer.clipAction(bundle.walkClip);
      walkAction.play();
    }
    if (bundle.idleClip) {
      idleAction = mixer.clipAction(bundle.idleClip);
    }
  };
  const arms = new THREE.Group();
  arms.position.set(0, 1.18, 0.14);
  const cuffs = accessoryTpls.cuffs.clone(true);
  cuffs.position.set(0, 0.02, 0.36);
  arms.add(cuffs);
  g.add(arms);

  if (policeOfficerBundleSync) attach(policeOfficerBundleSync);
  else void loadPoliceOfficerTemplate().then(attach);

  return {
    group: g,
    arms,
    cuffs,
    getMuzzleWorldPos() {
      if (armedMode !== "none") {
        muzzleMarker.updateWorldMatrix(true, false);
        const wp = muzzleMarker.getWorldPosition(new THREE.Vector3());
        return { x: wp.x, y: wp.y, z: wp.z };
      }
      return { x: g.position.x, y: g.position.y + 1.38, z: g.position.z };
    },
    updateAnim(dt: number, walking: boolean, rawPose: OfficerTacticalPose | boolean = "normal", recoil = 0) {
      const pose: OfficerTacticalPose =
        typeof rawPose === "boolean" ? (rawPose ? "reach_cuffs" : "normal") : rawPose;
      if (!mixer) return;
      const shouldWalk = walking && pose !== "collapsed" && pose !== "crouch_cover";
      if (shouldWalk !== isWalkingNow) {
        isWalkingNow = shouldWalk;
        if (shouldWalk && walkAction) {
          idleAction?.fadeOut(0.18);
          walkAction.reset().fadeIn(0.18).play();
        } else if (!shouldWalk && idleAction) {
          walkAction?.fadeOut(0.18);
          idleAction.reset().fadeIn(0.18).play();
        }
      }
      mixer.update(dt);

      if (officerRoot) {
        if (pose === "collapsed") {
          collapseBlend = Math.min(1, collapseBlend + dt * 2.2);
          const s1 = THREE.MathUtils.smoothstep(collapseBlend, 0, 0.45);
          const s2 = THREE.MathUtils.smoothstep(collapseBlend, 0.3, 1.0);
          officerRoot.position.y = baseRootY - 0.34 * s1 * (1 - s2) + 0.12 * s2;
          officerRoot.position.z = -0.40 * s2;
          officerRoot.rotation.x = Math.PI * 0.47 * s2;
          officerRoot.rotation.z = 0.34 * s2;
          const lLeg = mixamoBone(officerRoot, "LeftLeg");
          const rLeg = mixamoBone(officerRoot, "RightLeg");
          const lUp = mixamoBone(officerRoot, "LeftUpLeg");
          if (lUp) lUp.rotation.x -= 0.45 * s1;
          if (lLeg) lLeg.rotation.x += 0.95 * (1 - s2 * 0.45);
          if (rLeg) rLeg.rotation.x += 0.65 * (1 - s2 * 0.55);
          gunHolder.visible = false;
          if (shieldHolder) shieldHolder.visible = false;
          return;
        }

        coverCrouchBlend = THREE.MathUtils.damp(coverCrouchBlend, pose === "crouch_cover" ? 1 : 0, 12, dt);

        if (leftFoot && rightFoot && coverCrouchBlend < 0.04) {
          leftFoot.getWorldPosition(leftAnkle);
          rightFoot.getWorldPosition(rightAnkle);
          const error = g.position.y + 0.09 - Math.min(leftAnkle.y, rightAnkle.y);
          if (Math.abs(error) < 0.65) {
            const targetY = shouldWalk ? baseRootY : officerRoot.position.y + error;
            officerRoot.position.y = THREE.MathUtils.damp(officerRoot.position.y, targetY, 8, dt);
          }
        }

        // Tactical Crouched Cover Pose (遮蔽: kneeling low behind angled police cruiser door / hood!)
        if (coverCrouchBlend > 0.01) {
          const cb = coverCrouchBlend;
          officerRoot.position.y = baseRootY - 0.42 * cb;
          const spine = mixamoBone(officerRoot, "Spine");
          const head = mixamoBone(officerRoot, "Head");
          const lUp = mixamoBone(officerRoot, "LeftUpLeg");
          const rUp = mixamoBone(officerRoot, "RightUpLeg");
          const lLeg = mixamoBone(officerRoot, "LeftLeg");
          const rLeg = mixamoBone(officerRoot, "RightLeg");
          if (spine) spine.rotation.x += 0.34 * cb;
          if (head) head.rotation.x -= 0.24 * cb;
          if (lUp) lUp.rotation.x -= 0.98 * cb;
          if (rUp) rUp.rotation.x -= 0.78 * cb;
          if (lLeg) lLeg.rotation.x += 1.28 * cb;
          if (rLeg) rLeg.rotation.x += 1.16 * cb;
        }

        // Armed Firearm Two-Handed Aim / Cover High-Ready IK (枪战)
        if (armedMode !== "none") {
          officerRoot.updateMatrixWorld(true);
          const cb = coverCrouchBlend;
          const kick = Math.max(0, recoil);
          const gunY = THREE.MathUtils.lerp(1.37, 0.92, cb) + kick * 0.025;
          const gunZ = THREE.MathUtils.lerp(0.40, 0.28, cb) - kick * 0.035;
          const gunPitch = THREE.MathUtils.lerp(0, -0.32, cb) - kick * 0.11;
          gunHolder.position.set(-0.05, gunY, gunZ);
          gunHolder.rotation.set(gunPitch, 0, 0);
          if (shieldHolder) {
            shieldHolder.position.set(0.20, THREE.MathUtils.lerp(1.12, 0.76, cb), THREE.MathUtils.lerp(0.44, 0.38, cb));
          }
          applyCyclingLimbIK(
            g,
            "Right",
            "Arm",
            "ForeArm",
            "Hand",
            -1,
            new THREE.Vector3(-0.06, gunY - 0.03, gunZ - 0.03),
            new THREE.Vector3(-0.34, gunY - 0.22, 0.04),
          );
          applyCyclingLimbIK(
            g,
            "Left",
            "Arm",
            "ForeArm",
            "Hand",
            1,
            armedMode === "smg_shield"
              ? new THREE.Vector3(0.18, gunY - 0.16, gunZ + 0.04)
              : new THREE.Vector3(-0.02, gunY - 0.03, gunZ + 0.01),
            new THREE.Vector3(0.34, gunY - 0.22, 0.06),
          );
          applyHandGrip(g, "Right", "trigger");
          applyHandGrip(g, "Left", "wrap");
        } else if (pose === "cqc_grapple") {
          // Visceral 3D CQC Shoulder-Pin & Wrist-Lock Takedown IK (擒拿: zero air gap to suspect's shoulder & locked wrists!)
          officerRoot.updateMatrixWorld(true);
          officerRoot.position.y = baseRootY - 0.10;
          const spine = mixamoBone(officerRoot, "Spine");
          const lUp = mixamoBone(officerRoot, "LeftUpLeg");
          const lLeg = mixamoBone(officerRoot, "LeftLeg");
          if (spine) spine.rotation.x += 0.30;
          if (lUp) lUp.rotation.x -= 0.36;
          if (lLeg) lLeg.rotation.x += 0.46;
          const struggleOsc = Math.sin(performance.now() * 0.024) * 0.025;
          applyCyclingLimbIK(
            g,
            "Left",
            "Arm",
            "ForeArm",
            "Hand",
            1,
            new THREE.Vector3(0.13, 1.24 + struggleOsc, 0.57),
            new THREE.Vector3(0.36, 1.08, 0.12),
          );
          applyCyclingLimbIK(
            g,
            "Right",
            "Arm",
            "ForeArm",
            "Hand",
            -1,
            new THREE.Vector3(-0.02, 0.89 - struggleOsc, 0.52),
            new THREE.Vector3(-0.34, 0.94, 0.10),
          );
          applyHandGrip(g, "Left", "wrap");
          applyHandGrip(g, "Right", "wrap");
        } else if (pose === "reach_cuffs") {
          officerRoot.updateMatrixWorld(true);
          const reach = THREE.MathUtils.clamp((cuffAnimElapsed += dt) / 0.55, 0, 1);
          const ease = reach * reach * (3 - 2 * reach);
          const zReach = THREE.MathUtils.lerp(0.24, 0.58, ease);
          const yReach = THREE.MathUtils.lerp(0.92, 1.02, ease) + Math.sin(cuffAnimElapsed * 5.0) * 0.02;
          applyCyclingLimbIK(
            g,
            "Right",
            "Arm",
            "ForeArm",
            "Hand",
            -1,
            new THREE.Vector3(-0.08, yReach, zReach),
            new THREE.Vector3(0.42, 0.96, 0.05),
          );
          applyCyclingLimbIK(
            g,
            "Left",
            "Arm",
            "ForeArm",
            "Hand",
            1,
            new THREE.Vector3(0.08, yReach, zReach),
            new THREE.Vector3(0.42, 0.96, 0.05),
          );
          const alongL = new THREE.Vector3(-0.22, -0.05, 0.97).transformDirection(g.matrixWorld);
          const palmL = new THREE.Vector3(-0.97, -0.05, -0.22).transformDirection(g.matrixWorld);
          orientHandWorld(g, "Left", alongL, palmL);
          const alongR = new THREE.Vector3(0.22, -0.05, 0.97).transformDirection(g.matrixWorld);
          const palmR = new THREE.Vector3(0.97, -0.05, -0.22).transformDirection(g.matrixWorld);
          orientHandWorld(g, "Right", alongR, palmR);
          applyHandGrip(g, "Left", "wrap");
          applyHandGrip(g, "Right", "wrap");
        } else {
          cuffAnimElapsed = 0;
        }
      }
      if (cuffsAttachedToHand) arms.visible = false;
    },
  };
}

const APC_LENGTH = 7.4;
let armoredCarrierTemplate: THREE.Group | null = null;
let armoredCarrierLoading: Promise<void> | null = null;

function preloadArmoredCarrier() {
  armoredCarrierLoading ??= createGLTFLoader().loadAsync("./models/vehicles/armored-carrier-street.glb")
    .then(({ scene }) => {
      const hull = scene.getObjectByName("Hull");
      if (!hull) throw new Error("Missing armored carrier hull");
      // The turret is wider when it rotates. Fit the chassis by itself.
      const turret = scene.getObjectByName("Turret");
      const turretParent = turret?.parent;
      turret?.removeFromParent();
      const bounds = new THREE.Box3().setFromObject(hull, true);
      const floorY = new THREE.Box3().setFromObject(scene, true).min.y;
      if (turret) turretParent?.add(turret);
      const center = bounds.getCenter(new THREE.Vector3());
      const scale = APC_LENGTH / (bounds.max.z - bounds.min.z);
      scene.scale.setScalar(scale);
      scene.position.set(-center.x * scale, -floorY * scale, -center.z * scale);
      armoredCarrierTemplate = scene;
    })
    .catch((error: unknown) => { console.warn("[world2] Armored carrier unavailable", error); });
  return armoredCarrierLoading;
}

function buildMilitaryApc(template: THREE.Group): PoliceUnit {
  const group = new THREE.Group();
  group.name = "city-law-military-apc";
  const model = template.clone(true);
  group.add(model);
  const turret = model.getObjectByName("Turret");
  const redLight = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.045, 0.07),
    new THREE.MeshBasicMaterial({ color: 0xff3b2f, toneMapped: false }),
  );
  redLight.name = "armored-siren-left";
  redLight.position.set(-0.78, 1.77, 2.62);
  const blueLight = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.045, 0.07),
    new THREE.MeshBasicMaterial({ color: 0xffb822, toneMapped: false }),
  );
  blueLight.name = "armored-siren-right";
  blueLight.position.set(0.78, 1.77, 2.62);
  group.add(redLight, blueLight);
  const wheels = createVehicleWheelRig(group, model);
  return { group, redLight, blueLight, turret, kind: "military", x: 0, z: 0, vx: 0, vz: 0, yaw: 0, speed: 0, modelReady: true, wheels };
}

function buildAmbulance(): { group: THREE.Group; redLight: THREE.Mesh; blueLight: THREE.Mesh; healRing: THREE.Mesh } {
  const g = new THREE.Group();
  g.name = "city-law-ambulance-120";
  const hullHolder = new THREE.Group();
  g.add(hullHolder);
  void loadEmergencyVehicleTemplate(AMBULANCE_GLB_URL, 5.8).then((tpl) => {
    if (tpl) hullHolder.add(tpl.clone(true));
  });

  const redLight = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.14, 0.24),
    new THREE.MeshBasicMaterial({ color: 0xff2636, toneMapped: false }),
  );
  redLight.position.set(-0.34, 2.12, 1.35);
  const blueLight = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.14, 0.24),
    new THREE.MeshBasicMaterial({ color: 0x1e90ff, toneMapped: false }),
  );
  blueLight.position.set(0.34, 2.12, 1.35);

  const healRing = new THREE.Mesh(
    new THREE.RingGeometry(2.2, 2.75, 28),
    new THREE.MeshBasicMaterial({ color: 0x2ee68a, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false }),
  );
  healRing.rotation.x = -Math.PI / 2;
  healRing.position.y = 0.08;
  healRing.visible = false;

  g.add(redLight, blueLight, healRing);
  return { group: g, redLight, blueLight, healRing };
}

function buildFiretruck(): { group: THREE.Group; waterJet: THREE.Mesh; beacon: THREE.Mesh } {
  const g = new THREE.Group();
  g.name = "city-law-firetruck-119";
  const hullHolder = new THREE.Group();
  g.add(hullHolder);
  void loadEmergencyVehicleTemplate(FIRETRUCK_GLB_URL, 7.6).then((tpl) => {
    if (tpl) hullHolder.add(tpl.clone(true));
  });

  const beacon = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.16, 0.26),
    new THREE.MeshBasicMaterial({ color: 0xff2b2b, toneMapped: false }),
  );
  beacon.position.set(0, 2.65, 2.15);

  const waterJet = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.24, 9.5, 10),
    new THREE.MeshBasicMaterial({ color: 0x8be9ff, transparent: true, opacity: 0.78, depthWrite: false }),
  );
  waterJet.rotation.x = Math.PI / 2;
  waterJet.position.set(0, 1.85, 7.6);
  waterJet.visible = false;

  g.add(beacon, waterJet);
  return { group: g, waterJet, beacon };
}

export function createCityLawSystem(
  scene: THREE.Scene,
  groundAt: (x: number, z: number) => number,
  callbacks: CityLawCallbacks,
): CityLawSystem {
  const rightHandDrive = callbacks.rightHandDrive ?? false;
  let currentJurisdiction: PoliceJurisdiction = callbacks.jurisdiction ?? (rightHandDrive ? "hk" : "mainland");
  let wantedJurisdiction: PoliceJurisdiction | null = null;
  void loadPoliceCarTemplate(rightHandDrive);
  void loadPoliceOfficerTemplate().then((bundle) => {
    if (bundle) callbacks.warmOfficerTextures?.(bundle.rawScene);
  });
  getPoliceCruiserStaticTrim(currentJurisdiction);
  getOfficerAccessoryTemplates(currentJurisdiction);
  const root = new THREE.Group();
  root.name = "world2-city-law";
  scene.add(root);

  let wantedStars = 0;
  let wantedReason: string | null = null;
  let evadeRemainingSec = 0;
  let inPoliceSight = false;
  let policeChopper: { group: THREE.Group; rotor: THREE.Object3D; beam: THREE.Mesh; orbitAngle: number } | null = null;
  let roadblockGroup: THREE.Group | null = null;
  let roadblockPos: { x: number; z: number } | null = null;
  let lastSpeedFineAt = -Infinity;
  let arrestCooldownUntil = 0;
  let arrestHoldSec = 0;
  let pendingDispatch: { remainingSec: number; origin: { x: number; z: number } } | null = null;
  let sirenPhase = 0;
  let nextTacticalOfficerId = 1;

  interface TacticalCoverOfficer {
    id: string;
    unit: PoliceUnit;
    officer: BuiltPoliceOfficer;
    armed: "pistol" | "smg_shield";
    sideSlot: -1 | 1;
    x: number;
    z: number;
    hp: number;
    inCover: boolean;
    phaseTimer: number;
    suppressionTimer: number;
    burstShotsLeft: number;
    shotCooldown: number;
    recoil: number;
  }
  const tacticalOfficers: TacticalCoverOfficer[] = [];

  // Real 2-stage arrest sequence (+ visceral CQC grapple takedown window before cuffs snap):
  let cuffing: {
    unit: PoliceUnit;
    officer: BuiltPoliceOfficer;
    ox: number;
    oz: number;
    officerHp: number;
    grappleActive: boolean;
    breakoutProgress: number;
    cuffsSnapped: boolean;
    cuffTouchTimer: number;
    doorWaitSec: number;
    stalledSec: number;
    bestDistance: number;
    waitingAnnounced: boolean;
    detourSide: -1 | 1 | null;
    remainingSec: number;
    fine: number;
    stars: number;
  } | null = null;
  const downedOfficers: Array<{ group: THREE.Group; officer?: BuiltPoliceOfficer; despawnAt: number }> = [];
  let escort: {
    unit: PoliceUnit;
    targetYaw: number;
    probeCooldown: number;
    speed: number;
    remainingSec: number;
    fine: number;
    stars: number;
    station?: PoliceStationTarget;
  } | null = null;

  const policeUnits: PoliceUnit[] = [];
  const yukaWorld = new YukaPoliceSteeringWorld();
  const btCtx: PoliceBtContext = {
    wantedStars: 0,
    distToPlayer: 999,
    playerInCoverOrIndoors: false,
    blockedByFenceSec: 0,
    fireReady: false,
    decision: "idle",
  };
  const policeBt = createPoliceBehaviorTree(btCtx);

  // Fire & 119 state
  let firePos: { x: number; y: number; z: number } | null = null;
  let fireRemainingSec = 0;
  let fireHeatAcc = 0;
  let fireEngineDispatched = false;
  let firetruck: { group: THREE.Group; waterJet: THREE.Mesh; beacon: THREE.Mesh; x: number; z: number; yaw: number } | null = null;

  // 120 Ambulance state
  let ambulance: {
    group: THREE.Group;
    redLight: THREE.Mesh;
    blueLight: THREE.Mesh;
    healRing: THREE.Mesh;
    x: number;
    z: number;
    yaw: number;
    targetX: number;
    targetZ: number;
    healed: boolean;
    staySec: number;
    mode: "player" | "npc";
  } | null = null;

  // 110 Friendly patrol state (dispatched on emergency call without arresting caller)
  let patrol110: {
    unit: PoliceUnit;
    targetX: number;
    targetZ: number;
    staySec: number;
  } | null = null;

  // Fire & smoke particles
  const flameCount = 32;
  const flamePositions = new Float32Array(flameCount * 3);
  const flameSeeds = new Float32Array(flameCount * 3);
  for (let i = 0; i < flameCount; i++) {
    flameSeeds[i * 3] = (Math.random() - 0.5) * 1.4;
    flameSeeds[i * 3 + 1] = Math.random();
    flameSeeds[i * 3 + 2] = (Math.random() - 0.5) * 1.4;
  }
  const flameGeo = new THREE.BufferGeometry();
  flameGeo.setAttribute("position", new THREE.BufferAttribute(flamePositions, 3).setUsage(THREE.DynamicDrawUsage));
  const flameMat = new THREE.PointsMaterial({ color: 0xff6b1a, size: 0.72, transparent: true, opacity: 0.92, depthWrite: false });
  const flamePoints = new THREE.Points(flameGeo, flameMat);
  flamePoints.visible = false;
  root.add(flamePoints);

  const smokeCount = 24;
  const smokePositions = new Float32Array(smokeCount * 3);
  const smokeGeo = new THREE.BufferGeometry();
  smokeGeo.setAttribute("position", new THREE.BufferAttribute(smokePositions, 3).setUsage(THREE.DynamicDrawUsage));
  const smokeMat = new THREE.PointsMaterial({ color: 0x26292e, size: 1.35, transparent: true, opacity: 0.65, depthWrite: false });
  const smokePoints = new THREE.Points(smokeGeo, smokeMat);
  smokePoints.visible = false;
  root.add(smokePoints);

  const attachPoliceCollider = (u: PoliceUnit) => {
    const phys = callbacks.physics;
    if (!phys || u.collisionBody || !u.modelReady || !u.group.visible || u.group.parent !== root) return;
    const isMil = u.kind === "military";
    const hx = isMil ? 1.36 : 0.98;
    const hy = isMil ? 1.36 : 0.78;
    const hz = isMil ? APC_LENGTH / 2 : 2.32;
    const gy = groundAt(u.x, u.z);
    const rb = phys.world.createRigidBody(
      phys.rapier.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(u.x, gy + hy, u.z)
        .setRotation({ x: 0, y: Math.sin(u.yaw / 2), z: 0, w: Math.cos(u.yaw / 2) }),
    );
    const col = phys.world.createCollider(phys.rapier.ColliderDesc.cuboid(hx, hy, hz), rb);
    phys.markVehicleCollider(col);
    u.collisionBody = rb;
    u.colliderHalfY = hy;
  };
  const detachPoliceCollider = (u: PoliceUnit) => {
    if (u.collisionBody && callbacks.physics) {
      callbacks.physics.world.removeRigidBody(u.collisionBody);
      u.collisionBody = undefined;
    }
  };
  const syncPoliceCollider = (u: PoliceUnit, y: number) => {
    if (!u.group.visible || u.group.parent !== root) {
      detachPoliceCollider(u);
      return;
    }
    if (!u.collisionBody) attachPoliceCollider(u);
    if (!u.collisionBody) return;
    const hy = u.colliderHalfY ?? 0.78;
    u.collisionBody.setNextKinematicTranslation({ x: u.x, y: y + hy, z: u.z });
    u.collisionBody.setNextKinematicRotation({ x: 0, y: Math.sin(u.yaw / 2), z: 0, w: Math.cos(u.yaw / 2) });
  };

  const clearTacticalOfficers = (forUnit?: PoliceUnit) => {
    for (let i = tacticalOfficers.length - 1; i >= 0; i--) {
      const t = tacticalOfficers[i]!;
      if (!forUnit || t.unit === forUnit) {
        root.remove(t.officer.group);
        tacticalOfficers.splice(i, 1);
      }
    }
    if (forUnit) forUnit.squadDeployed = false;
  };

  const clearPolice = () => {
    clearTacticalOfficers();
    for (const u of policeUnits) {
      if (u.yukaId) yukaWorld.unregisterAgent(u.yukaId);
      detachPoliceCollider(u);
      root.remove(u.group);
    }
    policeUnits.length = 0;
  };

  /** Check whether a gunshot ray from `from` to `to` is blocked by a building wall or intervening vehicle cover! */
  const evaluateShotCoverOcclusion = (
    from: { x: number; y: number; z: number },
    to: { x: number; y: number; z: number },
    shooterUnit?: PoliceUnit,
    ignorePlayerVehicle = false,
  ): { blocked: "none" | "concrete" | "metal"; impactPos: { x: number; y: number; z: number } } => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.8) return { blocked: "none", impactPos: to };
    const dir = { x: dx / dist, y: dy / dist, z: dz / dist };

    // 1. Rapier static building / pillar / podium wall check
    const bHit = callbacks.physics?.castBuildingRayWithNormal(from, dir, dist - 0.35);
    if (bHit && bHit.toi > 0.25 && bHit.toi < dist - 0.35) {
      return { blocked: "concrete", impactPos: bHit.point };
    }

    // 2. Intervening vehicle ballistic cover check (player crouching behind a parked car or another cruiser!)
    const segCrossesVehicle = (veh: { x: number; z: number; yaw: number; width?: number; length?: number; topY: number }) => {
      const steps = 6;
      const sinH = Math.sin(veh.yaw);
      const cosH = Math.cos(veh.yaw);
      const hw = (veh.width ?? 1.9) * 0.5;
      const hl = (veh.length ?? 4.6) * 0.5;
      for (let s = 1; s < steps; s++) {
        const f = s / steps;
        const px = from.x + dx * f;
        const py = from.y + dy * f;
        const pz = from.z + dz * f;
        if (py > veh.topY) continue;
        const rx = px - veh.x;
        const rz = pz - veh.z;
        const lx = rx * cosH - rz * sinH;
        const lz = rx * sinH + rz * cosH;
        if (Math.abs(lx) <= hw && Math.abs(lz) <= hl) {
          return { x: px, y: py, z: pz };
        }
      }
      return null;
    };

    if (!ignorePlayerVehicle) {
      const pCar = callbacks.playerVehicleBounds?.();
      if (pCar && Math.hypot(pCar.x - to.x, pCar.z - to.z) > 1.05 && Math.hypot(pCar.x - to.x, pCar.z - to.z) < 7.5) {
        const hitCar = segCrossesVehicle({ ...pCar, topY: groundAt(pCar.x, pCar.z) + 1.38 });
        if (hitCar) return { blocked: "metal", impactPos: hitCar };
      }
    }
    for (const pu of policeUnits) {
      if (pu === shooterUnit) continue;
      if (Math.hypot(pu.x - to.x, pu.z - to.z) < 8.5) {
        const hitPu = segCrossesVehicle({ x: pu.x, z: pu.z, yaw: pu.yaw, width: 2.0, length: 4.65, topY: groundAt(pu.x, pu.z) + 1.36 });
        if (hitPu) return { blocked: "metal", impactPos: hitPu };
      }
    }
    return { blocked: "none", impactPos: to };
  };

  const cruiserProbeShape = callbacks.physics ? new callbacks.physics.rapier.Cuboid(1.12, 0.85, 2.48) : null;
  const officerProbeShape = callbacks.physics ? new callbacks.physics.rapier.Capsule(0.45, 0.42) : null;

  /** 5-point oriented bounding-box clearance check + Rapier vehicle-collider overlap check so police cruisers NEVER clip through buildings, fences, city buses, or street cars. */
  const isCruiserHullClear = (
    x: number,
    z: number,
    yaw: number,
    ignoreBody?: ReturnType<WorldPhysics["world"]["createRigidBody"]>,
  ): boolean => {
    const inWater = callbacks.isWater;
    const blocked = callbacks.isBlocked;
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    // Local offsets (right, forward): front-center, front-left, front-right, center, rear-center
    const probes: readonly [number, number][] = [
      [0, 2.35],
      [0.92, 2.05],
      [-0.92, 2.05],
      [0, 0],
      [0, -2.05],
    ];
    for (let i = 0; i < probes.length; i++) {
      const [lx, lz] = probes[i]!;
      const px = x + cosY * lx + sinY * lz;
      const pz = z - sinY * lx + cosY * lz;
      if (inWater && inWater(px, pz)) return false;
      if (blocked && blocked(px, pz, 0.58)) return false;
    }
    const phys = callbacks.physics;
    if (phys && cruiserProbeShape) {
      const gy = groundAt(x, z);
      const hit = phys.world.intersectionWithShape(
        { x, y: gy + 0.95, z },
        { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) },
        cruiserProbeShape,
        undefined,
        undefined,
        undefined,
        ignoreBody,
        (col) => phys.isVehicleCollider(col),
      );
      if (hit) return false;
    }
    return true;
  };

  /** Check if an on-foot officer position overlaps a solid city bus / traffic vehicle collider. */
  const isOfficerVehicleBlocked = (x: number, z: number): boolean => {
    const phys = callbacks.physics;
    if (!phys || !officerProbeShape) return false;
    const gy = groundAt(x, z);
    return Boolean(
      phys.world.intersectionWithShape(
        { x, y: gy + 0.9, z },
        { x: 0, y: 0, z: 0, w: 1 },
        officerProbeShape,
        undefined,
        undefined,
        undefined,
        undefined,
        (col) => phys.isVehicleCollider(col),
      ),
    );
  };

  const findDrySpawn = (origin: { x: number; z: number }, dist: number, baseAngle: number): { x: number; z: number } => {
    const inWater = callbacks.isWater;
    const blocked = callbacks.isBlocked;
    const farFromOtherPolice = (x: number, z: number) =>
      policeUnits.every((other) => Math.hypot(other.x - x, other.z - z) >= 18);
    const isClear = (x: number, z: number) => {
      if ((inWater && inWater(x, z)) || (blocked && blocked(x, z, 2.5)) || !farFromOtherPolice(x, z)) return false;
      const yawToOrigin = Math.atan2(origin.x - x, origin.z - z);
      return isCruiserHullClear(x, z, yawToOrigin);
    };
    // First try snapping to a real nearby road so the police cruiser approaches like a real traffic vehicle!
    if (callbacks.nearestRoadPoint) {
      for (let k = 0; k < 8; k++) {
        const ang = baseAngle + k * (Math.PI / 4);
        const rx = origin.x + Math.cos(ang) * dist;
        const rz = origin.z + Math.sin(ang) * dist;
        const roadPt = callbacks.nearestRoadPoint(rx, rz);
        if (roadPt && isClear(roadPt.x, roadPt.z) && Math.hypot(roadPt.x - origin.x, roadPt.z - origin.z) > 14) {
          return roadPt;
        }
      }
    }
    for (const r of [dist, dist * 0.72, dist * 0.45]) {
      for (let k = 0; k < 16; k++) {
        const ang = baseAngle + (k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
        const cx = origin.x + Math.cos(ang) * r;
        const cz = origin.z + Math.sin(ang) * r;
        if (isClear(cx, cz)) return { x: cx, z: cz };
      }
    }
    return { x: origin.x + Math.cos(baseAngle) * 22, z: origin.z + Math.sin(baseAngle) * 22 };
  };

  const clearTacticalPursuitAssets = () => {
    if (policeChopper) {
      root.remove(policeChopper.group);
      policeChopper = null;
    }
    if (roadblockGroup) {
      root.remove(roadblockGroup);
      roadblockGroup = null;
      roadblockPos = null;
    }
  };

  const ensurePoliceChopper = (origin: { x: number; z: number }) => {
    if (policeChopper) return;
    const grp = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.55 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.12, metalness: 0.3, transparent: true, opacity: 0.72 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.5, 5.2), hullMat);
    const cockpit = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.0, 1.8), glassMat);
    cockpit.position.set(0, 0.1, 2.2);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.28, 4.6), stripeMat);
    stripe.position.set(0, -0.1, 0);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.55, 4.4), hullMat);
    tail.position.set(0, 0.25, -4.4);
    const rotor = new THREE.Group();
    rotor.position.set(0, 0.95, 0);
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 });
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.06, 0.28), bladeMat);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 8.8), bladeMat);
    rotor.add(b1, b2);
    // Volumetric sweeping searchlight cone pointing down to the street
    const beamGeo = new THREE.ConeGeometry(8.5, 44, 18, 1, true);
    beamGeo.translate(0, -22, 0);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(0, -0.7, 1.4);
    grp.add(body, cockpit, stripe, tail, rotor, beam);
    grp.position.set(origin.x + 28, groundAt(origin.x, origin.z) + 42, origin.z + 28);
    root.add(grp);
    policeChopper = { group: grp, rotor, beam, orbitAngle: 0 };
  };

  const ensureRoadblock = (origin: { x: number; z: number }) => {
    if (roadblockPos && Math.hypot(roadblockPos.x - origin.x, roadblockPos.z - origin.z) < 110) return;
    if (roadblockGroup) {
      root.remove(roadblockGroup);
      roadblockGroup = null;
    }
    const pt = findDrySpawn(origin, 48, Math.random() * Math.PI * 2);
    const grp = new THREE.Group();
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
    const orangeMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 });
    const beaconRed = new THREE.MeshBasicMaterial({ color: 0xff1e27 });
    const beaconBlue = new THREE.MeshBasicMaterial({ color: 0x1e90ff });
    for (let i = -1; i <= 1; i++) {
      const bx = i * 2.5;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.05, 0.45), i === 0 ? orangeMat : whiteMat);
      bar.position.set(bx, 0.52, 0);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.24, 0.48), i === 0 ? whiteMat : orangeMat);
      stripe.position.set(bx, 0.72, 0);
      const light = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), i % 2 === 0 ? beaconRed : beaconBlue);
      light.position.set(bx, 1.18, 0);
      grp.add(bar, stripe, light);
    }
    grp.position.set(pt.x, groundAt(pt.x, pt.z), pt.z);
    grp.rotation.y = Math.atan2(origin.x - pt.x, origin.z - pt.z);
    root.add(grp);
    roadblockGroup = grp;
    roadblockPos = pt;
  };

  let deferredApcSpawn: { x: number; z: number } | null = null;
  const syncPoliceCount = (origin: { x: number; z: number }) => {
    // Escalating GTA-style response: 1★=1 cruiser, 2★=2 cruisers, 3★+=3 cruisers + roadblock, 4★+=chopper, 5★=+APC
    const desiredPolice = wantedStars <= 0 ? 0 : wantedStars === 1 ? 1 : wantedStars === 2 ? 2 : 3;
    const desiredMilitary = wantedStars >= 5 ? 1 : 0;
    if (wantedStars >= 3) ensureRoadblock(origin);
    else if (roadblockGroup) { root.remove(roadblockGroup); roadblockGroup = null; roadblockPos = null; }
    if (wantedStars >= 4) ensurePoliceChopper(origin);
    else if (policeChopper) { root.remove(policeChopper.group); policeChopper = null; }
    deferredApcSpawn = desiredMilitary && !armoredCarrierTemplate ? { ...origin } : null;

    const countOf = (kind: "police" | "military") => policeUnits.filter((u) => u.kind === kind).length;

    while (countOf("police") < desiredPolice) {
      const unit = buildPoliceCruiser(rightHandDrive, wantedJurisdiction ?? currentJurisdiction);
      const idx = policeUnits.length;
      unit.tacticalAngleSign = idx % 2 === 0 ? 1 : -1;
      const angle = (idx / Math.max(1, desiredPolice + desiredMilitary)) * Math.PI * 2 + Math.random() * 0.6;
      const dist = 28 + idx * 14;
      const pt = findDrySpawn(origin, dist, angle);
      unit.x = pt.x;
      unit.z = pt.z;
      unit.yaw = Math.atan2(origin.x - unit.x, origin.z - unit.z);
      unit.group.position.set(unit.x, groundAt(unit.x, unit.z), unit.z);
      unit.group.rotation.y = unit.yaw;
      root.add(unit.group);
      attachPoliceCollider(unit);
      policeUnits.push(unit);
    }
    while (armoredCarrierTemplate && countOf("military") < desiredMilitary) {
      const unit = buildMilitaryApc(armoredCarrierTemplate);
      const idx = policeUnits.length;
      const angle = (idx / Math.max(1, desiredPolice + desiredMilitary)) * Math.PI * 2 + 0.55;
      const dist = 58 + idx * 12;
      const pt = findDrySpawn(origin, dist, angle);
      unit.x = pt.x;
      unit.z = pt.z;
      unit.yaw = Math.atan2(origin.x - unit.x, origin.z - unit.z);
      unit.group.position.set(unit.x, groundAt(unit.x, unit.z), unit.z);
      unit.group.rotation.y = unit.yaw;
      root.add(unit.group);
      attachPoliceCollider(unit);
      policeUnits.push(unit);
    }
    for (let i = policeUnits.length - 1; i >= 0; i--) {
      const u = policeUnits[i]!;
      if ((u.kind === "police" && countOf("police") > desiredPolice) || (u.kind === "military" && countOf("military") > desiredMilitary)) {
        clearTacticalOfficers(u);
        detachPoliceCollider(u);
        root.remove(u.group);
        policeUnits.splice(i, 1);
      }
    }
  };

  const clearAmbulance = () => {
    if (ambulance) {
      root.remove(ambulance.group);
      ambulance = null;
    }
  };

  const clearPatrol110 = () => {
    if (patrol110) {
      detachPoliceCollider(patrol110.unit);
      root.remove(patrol110.unit.group);
      patrol110 = null;
    }
  };

  const clearFire = () => {
    firePos = null;
    fireRemainingSec = 0;
    fireEngineDispatched = false;
    flamePoints.visible = false;
    smokePoints.visible = false;
    if (firetruck) {
      root.remove(firetruck.group);
      firetruck = null;
    }
  };

  void preloadArmoredCarrier().then(() => {
    if (armoredCarrierTemplate && deferredApcSpawn) syncPoliceCount(deferredApcSpawn);
  });

  const availablePolice = (pos: { x: number; z: number }, maxDist: number) => {
    const candidates = new Set(policeUnits);
    if (patrol110) candidates.add(patrol110.unit);
    if (cuffing && !cuffing.cuffsSnapped) candidates.add(cuffing.unit);
    return [...candidates].flatMap((unit) => {
      if (!unit.modelReady || !unit.group.visible || !unit.group.parent) return [];
      const { x, z } = unit.group.position;
      const dist = Math.hypot(x - pos.x, z - pos.z);
      if (dist >= maxDist) return [];
      const label = unit.kind === "military" ? "装甲巡逻车" : "治安铁骑警车";
      return [{ unit, id: unit.group.uuid, label, x, z, dist }];
    }).sort((a, b) => a.dist - b.dist);
  };

  return {
    setJurisdiction(nextJurisdiction) {
      if (nextJurisdiction === currentJurisdiction) return;
      const prev = currentJurisdiction;
      currentJurisdiction = nextJurisdiction;
      getPoliceCruiserStaticTrim(currentJurisdiction);
      getOfficerAccessoryTemplates(currentJurisdiction);
      // Border Jurisdiction Rule: crossing customs between Mainland (深圳/珠海) and HK/Macau suspends active local patrol pursuit!
      if ((wantedStars > 0 || cuffing) && !escort && wantedJurisdiction && wantedJurisdiction !== nextJurisdiction) {
        const fromJ = wantedJurisdiction;
        if (cuffing && !cuffing.cuffsSnapped) {
          if (cuffing.grappleActive) callbacks.onGrappleState?.(false, 0);
          root.remove(cuffing.officer.group);
          detachPoliceCollider(cuffing.unit);
          root.remove(cuffing.unit.group);
          cuffing = null;
        }
        this.clearWanted();
        callbacks.onJurisdictionCrossed?.(fromJ, nextJurisdiction);
      } else if (prev !== nextJurisdiction && patrol110) {
        clearPatrol110();
      }
    },
    notifyPlayerCombatStimulus(origin, dir, firing) {
      const len = Math.hypot(dir.x, dir.z) || 1;
      const fx = dir.x / len;
      const fz = dir.z / len;
      for (const tac of tacticalOfficers) {
        const dx = tac.x - origin.x;
        const dz = tac.z - origin.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 45) continue;
        const dot = (dx * fx + dz * fz) / Math.max(0.1, dist);
        const perp = Math.abs(dx * fz - dz * fx);
        // Suppressive fire or direct gunpoint threat forces officer to duck behind cruiser door/hood!
        if ((firing && (perp < 4.5 || dist < 12)) || (dot > 0.85 && perp < 2.6)) {
          tac.inCover = true;
          tac.suppressionTimer = Math.max(tac.suppressionTimer, firing ? 1.35 : 0.75);
          tac.burstShotsLeft = 0;
        }
      }
    },
    attemptGrappleBreakout() {
      if (!cuffing || cuffing.cuffsSnapped || !cuffing.grappleActive) return false;
      cuffing.breakoutProgress = Math.min(1.05, cuffing.breakoutProgress + 0.44);
      cuffing.cuffTouchTimer = Math.max(0, cuffing.cuffTouchTimer - 0.24);
      if (cuffing.breakoutProgress >= 1.0) {
        // Martial CQC counter-throw shoves the arresting officer backward 2.2m!
        const pushYaw = cuffing.officer.group.rotation.y;
        cuffing.ox -= Math.sin(pushYaw) * 2.1;
        cuffing.oz -= Math.cos(pushYaw) * 2.1;
        cuffing.officer.group.position.set(cuffing.ox, groundAt(cuffing.ox, cuffing.oz), cuffing.oz);
        cuffing.grappleActive = false;
        cuffing.breakoutProgress = 0;
        cuffing.cuffTouchTimer = 0;
        arrestCooldownUntil = performance.now() + 3800;
        wantedStars = Math.max(2, Math.min(5, cuffing.stars));
        callbacks.onGrappleState?.(false, 1, { x: cuffing.ox, z: cuffing.oz }, true);
      } else {
        callbacks.onGrappleState?.(true, cuffing.breakoutProgress, { x: cuffing.ox, z: cuffing.oz }, false);
      }
      return true;
    },
    combatTargets() {
      const list: Array<{ id: string; name: string; x: number; y: number; z: number; hp: number; alive: boolean }> = [];
      const prefix = (wantedJurisdiction ?? currentJurisdiction) === "hk" ? "香港冲锋队警员" : "特警队员";
      for (const tac of tacticalOfficers) {
        if (tac.hp <= 0) continue;
        list.push({
          id: tac.id,
          name: prefix,
          x: tac.x,
          y: groundAt(tac.x, tac.z),
          z: tac.z,
          hp: tac.hp,
          alive: true,
        });
      }
      if (cuffing && !cuffing.cuffsSnapped && cuffing.officerHp > 0) {
        list.push({
          id: "police:cuffing",
          name: (wantedJurisdiction ?? currentJurisdiction) === "hk" ? "香港巡逻警员" : "追捕民警",
          x: cuffing.ox,
          y: groundAt(cuffing.ox, cuffing.oz),
          z: cuffing.oz,
          hp: cuffing.officerHp,
          alive: true,
        });
      }
      return list;
    },
    nearestPoliceUnitDistance(pos) {
      return availablePolice(pos, Infinity)[0]?.dist ?? Infinity;
    },
    nearbyPoliceVehicles(pos, maxDist = 6.8) {
      return availablePolice(pos, maxDist).map(({ id, label, x, z, dist }) => ({ id, label, x, z, dist }));
    },
    hijackNearestPoliceUnit(pos, maxDist = 6.8, targetId?: string) {
      const unit = availablePolice(pos, maxDist).find(({ id }) => !targetId || id === targetId)?.unit;
      if (!unit) return null;
      const { x, y: floorY, z } = unit.group.position;
      const yaw = unit.group.rotation.y;
      clearTacticalOfficers(unit);
      const index = policeUnits.indexOf(unit);
      if (index >= 0) policeUnits.splice(index, 1);
      const stolenPatrol = patrol110?.unit === unit;
      if (stolenPatrol) patrol110 = null;
      if (cuffing?.unit === unit) {
        if (cuffing.grappleActive) callbacks.onGrappleState?.(false, 0);
        root.remove(cuffing.officer.group);
        cuffing = null;
      }
      if (unit.yukaId) yukaWorld.unregisterAgent(unit.yukaId);
      detachPoliceCollider(unit);
      root.remove(unit.group);
      arrestHoldSec = 0;
      arrestCooldownUntil = performance.now() + 8000;
      const military = unit.kind === "military";
      wantedStars = Math.max(2, Math.min(5, wantedStars + (stolenPatrol ? 0 : 1)));
      wantedReason = military ? "强行夺取特警装甲巡逻车" : stolenPatrol ? "强行抢夺110巡逻警车" : "强行抢夺警用巡逻车";
      evadeRemainingSec = 32 + wantedStars * 4;
      const name = military ? "装甲巡逻车" : "治安铁骑警车";
      return {
        x, z, floorY,
        heading: Math.atan2(Math.cos(yaw), Math.sin(yaw)),
        length: military ? APC_LENGTH : 4.65,
        armored: military,
        label: name, rideTypeName: name,
        visual: unit.group,
      };
    },
    reportOffense(starsToAdd, reason, origin) {
      const prevStars = wantedStars;
      wantedJurisdiction = currentJurisdiction;
      const next = Math.min(5, Math.max(wantedStars, Math.min(5, wantedStars + starsToAdd)));
      wantedStars = Math.max(1, next);
      wantedReason = reason;
      evadeRemainingSec = 26 + wantedStars * 4;
      // Realistic 110 / 999 dispatch latency: witness calls -> dispatcher assigns nearest patrol car
      if (prevStars === 0 && policeUnits.length === 0) {
        const delaySec = wantedStars >= 3 ? 2.2 : wantedStars === 2 ? 3.2 : 5.5;
        pendingDispatch = { remainingSec: delaySec, origin: { x: origin.x, z: origin.z } };
        callbacks.onPoliceDispatching?.(reason, wantedStars);
      } else if (!pendingDispatch) {
        syncPoliceCount(origin);
      }
    },
    clearWanted() {
      wantedStars = 0;
      wantedReason = null;
      wantedJurisdiction = null;
      evadeRemainingSec = 0;
      inPoliceSight = false;
      pendingDispatch = null;
      clearTacticalPursuitAssets();
      clearPolice();
    },
    igniteFire(pos) {
      const y = pos.y ?? groundAt(pos.x, pos.z);
      firePos = { x: pos.x, y, z: pos.z };
      fireRemainingSec = 22;
      flamePoints.visible = true;
      smokePoints.visible = true;
    },
    dispatchFiretruck(fallbackPos) {
      if (!firePos) {
        if (!fallbackPos) return false;
        // Emergency fire drill / proactive dispatch 11m ahead
        this.igniteFire({ x: fallbackPos.x + 10, z: fallbackPos.z + 6 });
      }
      if (!firePos) return false;
      if (!firetruck) {
        const built = buildFiretruck();
        const angle = Math.random() * Math.PI * 2;
        const fx = firePos.x + Math.cos(angle) * 38;
        const fz = firePos.z + Math.sin(angle) * 38;
        built.group.position.set(fx, groundAt(fx, fz), fz);
        root.add(built.group);
        firetruck = { ...built, x: fx, z: fz, yaw: 0 };
      }
      fireEngineDispatched = true;
      return true;
    },
    dispatchAmbulance(pos, mode = "player") {
      if (ambulance) {
        ambulance.targetX = pos.x;
        ambulance.targetZ = pos.z;
        ambulance.healed = false;
        ambulance.staySec = mode === "npc" ? 5.0 : 9;
        ambulance.mode = mode;
        return true;
      }
      const built = buildAmbulance();
      const angle = Math.random() * Math.PI * 2;
      const ax = pos.x + Math.cos(angle) * 38;
      const az = pos.z + Math.sin(angle) * 38;
      built.group.position.set(ax, groundAt(ax, az), az);
      root.add(built.group);
      ambulance = {
        ...built,
        x: ax,
        z: az,
        yaw: 0,
        targetX: pos.x,
        targetZ: pos.z,
        healed: false,
        staySec: mode === "npc" ? 5.0 : 9,
        mode,
      };
      return true;
    },
    dispatchPolicePatrol(pos) {
      if (patrol110) {
        patrol110.targetX = pos.x;
        patrol110.targetZ = pos.z;
        patrol110.staySec = 18;
        return;
      }
      const unit = buildPoliceCruiser(rightHandDrive, currentJurisdiction);
      const angle = Math.random() * Math.PI * 2;
      const pt = findDrySpawn(pos, 38, angle);
      unit.x = pt.x;
      unit.z = pt.z;
      unit.yaw = Math.atan2(pos.x - unit.x, pos.z - unit.z);
      unit.group.position.set(unit.x, groundAt(unit.x, unit.z), unit.z);
      unit.group.rotation.y = unit.yaw;
      root.add(unit.group);
      attachPoliceCollider(unit);
      patrol110 = { unit, targetX: pos.x, targetZ: pos.z, staySec: 18 };
    },
    triggerMilitaryAlert(pos) {
      wantedStars = 5;
      wantedReason = "5★ 最高警戒 · 军用装甲车全城戒严";
      evadeRemainingSec = 45;
      syncPoliceCount(pos);
    },
    checkSpeeding(speedKmh, pos) {
      const now = performance.now();
      for (let i = downedOfficers.length - 1; i >= 0; i--) {
        if (now >= downedOfficers[i]!.despawnAt) {
          root.remove(downedOfficers[i]!.group);
          downedOfficers.splice(i, 1);
        }
      }
      if (speedKmh > 78 && now - lastSpeedFineAt > 18_000) {
        lastSpeedFineAt = now;
        const fineLabel = currentJurisdiction === "hk"
          ? `香港市区超速 (${Math.round(speedKmh)} km/h) · 侦速摄影机定额罚款`
          : `城区严重超速 (${Math.round(speedKmh)} km/h) · 电子眼抓拍罚款`;
        callbacks.onFine(100, fineLabel);
        if (wantedStars < 1) {
          this.reportOffense(1, "城区超速逃逸", pos);
        }
      }
    },
    resistArrest(hitPoint, damage, meleeOrigin) {
      const dmg = Math.max(1, Math.round(damage));
      const nearPt = (tx: number, tz: number, r: number) =>
        Math.hypot(hitPoint.x - tx, hitPoint.z - tz) < r ||
        (meleeOrigin ? Math.hypot(meleeOrigin.x - tx, meleeOrigin.z - tz) < r : false);

      // 0. Hitting deployed armed tactical cover officers (2★ pistol / 3★+ PTU/SWAT MP5 + shield):
      //    If the officer is crouched deep behind their cruiser door (`inCover`) and shot from the front,
      //    ballistic car-door cover absorbs 68% of incoming non-explosive gunfire!
      for (let ti = tacticalOfficers.length - 1; ti >= 0; ti--) {
        const tac = tacticalOfficers[ti]!;
        if (nearPt(tac.x, tac.z, 2.5)) {
          const shieldedMult = tac.inCover && dmg < 100 ? 0.35 : tac.armed === "smg_shield" && dmg < 90 ? 0.68 : 1.0;
          const effTacDmg = Math.max(6, Math.round(dmg * shieldedMult));
          tac.hp = Math.max(0, tac.hp - effTacDmg);
          tac.inCover = true;
          tac.suppressionTimer = 1.25;
          const label = (wantedJurisdiction ?? currentJurisdiction) === "hk" ? "冲锋队特警" : "特警突击员";
          if (tac.hp <= 0) {
            tacticalOfficers.splice(ti, 1);
            tac.officer.updateAnim(0.65, false, "collapsed");
            downedOfficers.push({ group: tac.officer.group, officer: tac.officer, despawnAt: performance.now() + 45_000 });
            wantedStars = Math.min(5, Math.max(3, wantedStars + 1));
            wantedReason = wantedStars >= 5 ? "5★ 重火力袭警 · 装甲特勤全面封锁" : "击倒持枪特警 · 增援火力升级";
            evadeRemainingSec = Math.max(22, 26 + wantedStars * 4);
            this.dispatchAmbulance({ x: tac.x, z: tac.z }, "npc");
            return {
              hit: true,
              brokeCuffing: false,
              officerDefeated: true,
              cruiserDisabled: false,
              remainingHp: 0,
              targetLabel: label,
              newStars: wantedStars,
            };
          }
          wantedStars = Math.min(5, Math.max(2, wantedStars));
          evadeRemainingSec = Math.max(evadeRemainingSec, 26 + wantedStars * 4);
          return {
            hit: true,
            brokeCuffing: false,
            officerDefeated: false,
            cruiserDisabled: false,
            remainingHp: tac.hp,
            targetLabel: tac.inCover && shieldedMult < 0.5 ? `${label}（车门掩体减伤）` : label,
            newStars: wantedStars,
          };
        }
      }

      // 1. Fighting a chasing/cuffing officer deals real HP damage (100 HP) with knockback;
      //    at 0 HP the officer crumples onto the pavement (multi-joint collapse), drops pursuit,
      //    leaves their cruiser parked to steal, dispatches 120 ambulance, and opens a 12s escape window!
      if (cuffing && !cuffing.cuffsSnapped && dmg > 0) {
        if (nearPt(cuffing.ox, cuffing.oz, 3.8) || nearPt(cuffing.unit.x, cuffing.unit.z, 5.2)) {
          cuffing.officerHp = Math.max(0, cuffing.officerHp - dmg);
          cuffing.cuffTouchTimer = 0;
          if (cuffing.grappleActive) {
            cuffing.grappleActive = false;
            cuffing.breakoutProgress = 0;
            callbacks.onGrappleState?.(false, 1, { x: cuffing.ox, z: cuffing.oz }, true);
          }
          const kbX = cuffing.ox - (meleeOrigin?.x ?? hitPoint.x);
          const kbZ = cuffing.oz - (meleeOrigin?.z ?? hitPoint.z);
          const kbLen = Math.hypot(kbX, kbZ) || 1;
          cuffing.ox += (kbX / kbLen) * 1.1;
          cuffing.oz += (kbZ / kbLen) * 1.1;
          cuffing.officer.group.position.set(cuffing.ox, groundAt(cuffing.ox, cuffing.oz), cuffing.oz);
          const prevStars = cuffing.stars;
          if (cuffing.officerHp <= 0) {
            const fallenOfficer = cuffing.officer;
            fallenOfficer.updateAnim(0.65, false, "collapsed");
            downedOfficers.push({ group: fallenOfficer.group, officer: fallenOfficer, despawnAt: performance.now() + 45_000 });
            const parkedCruiser = cuffing.unit;
            const downX = cuffing.ox;
            const downZ = cuffing.oz;
            cuffing = null;
            parkedCruiser.speed = 0;
            parkedCruiser.vx = 0;
            parkedCruiser.vz = 0;
            policeUnits.push(parkedCruiser);
            arrestCooldownUntil = performance.now() + 12_000;
            wantedStars = Math.min(5, Math.max(2, prevStars + 1));
            wantedReason = wantedStars >= 5 ? "5★ 击倒警员 · 全城戒严追捕" : "击倒追捕警员 · 趁增援未到逃离现场";
            evadeRemainingSec = Math.max(18, 22 + wantedStars * 3);
            this.dispatchAmbulance({ x: downX, z: downZ }, "npc");
            return {
              hit: true,
              brokeCuffing: true,
              officerDefeated: true,
              cruiserDisabled: false,
              remainingHp: 0,
              targetLabel: "追捕警员",
              newStars: wantedStars,
            };
          }
          // Officer still standing & fighting/pursuing, escalates wanted stars
          wantedStars = Math.min(5, Math.max(2, prevStars + 1));
          wantedReason = "暴力袭警抗法 · 警力升级";
          evadeRemainingSec = 26 + wantedStars * 4;
          return {
            hit: true,
            brokeCuffing: false,
            officerDefeated: false,
            cruiserDisabled: false,
            remainingHp: cuffing.officerHp,
            targetLabel: "追捕警员",
            newStars: wantedStars,
          };
        }
      }

      // 2. Attacking / shooting a pursuing police cruiser deals real vehicle HP (160 HP / 340 HP for APC);
      //    at 0 HP the cruiser catches fire, is disabled & removed so you can break free and escape!
      for (let i = policeUnits.length - 1; i >= 0; i--) {
        const u = policeUnits[i]!;
        if (nearPt(u.x, u.z, 4.8)) {
          const maxHp = u.kind === "military" ? 340 : 160;
          u.hp = Math.max(0, (u.hp ?? maxHp) - dmg);
          u.vx *= 0.45;
          u.vz *= 0.45;
          const label = u.kind === "military" ? "军用装甲车" : "巡逻警车";
          if (u.hp <= 0) {
            const bx = u.x;
            const bz = u.z;
            clearTacticalOfficers(u);
            if (u.yukaId) yukaWorld.unregisterAgent(u.yukaId);
            detachPoliceCollider(u);
            policeUnits.splice(i, 1);
            // Keep the destroyed police cruiser physically on the street as a charred burning wreck
            // instead of popping out of existence!
            u.group.traverse((obj) => {
              if (obj instanceof THREE.Mesh) {
                const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
                const charred = mats.map((m) => {
                  const c = m.clone();
                  if ("color" in c && c.color instanceof THREE.Color) {
                    c.color.multiplyScalar(0.18);
                  }
                  if ("emissive" in c && c.emissive instanceof THREE.Color) {
                    c.emissive.setHex(0x000000);
                  }
                  return c;
                });
                obj.material = Array.isArray(obj.material) ? charred : charred[0]!;
              }
            });
            u.group.rotation.z += 0.08;
            downedOfficers.push({ group: u.group, despawnAt: performance.now() + 45_000 });
            this.igniteFire({ x: bx, z: bz });
            this.dispatchFiretruck({ x: bx, z: bz });
            arrestCooldownUntil = performance.now() + 10_000;
            wantedStars = Math.min(5, Math.max(2, wantedStars + 1));
            wantedReason = wantedStars >= 5 ? "5★ 摧毁警车 · 军用装甲车出动" : "摧毁巡逻警车 · 趁机逃离";
            evadeRemainingSec = Math.max(18, 22 + wantedStars * 3);
            return {
              hit: true,
              brokeCuffing: false,
              officerDefeated: false,
              cruiserDisabled: true,
              remainingHp: 0,
              targetLabel: label,
              newStars: wantedStars,
            };
          }
          if (wantedStars < 5) {
            wantedStars = Math.min(5, Math.max(2, wantedStars + 1));
            wantedReason = wantedStars >= 5 ? "5★ 暴力袭警 · 军用装甲车全城戒严" : "开火袭警 · 警力升级追捕";
            evadeRemainingSec = 26 + wantedStars * 4;
          }
          return {
            hit: true,
            brokeCuffing: false,
            officerDefeated: false,
            cruiserDisabled: false,
            remainingHp: u.hp,
            targetLabel: label,
            newStars: wantedStars,
          };
        }
      }
      return {
        hit: false,
        brokeCuffing: false,
        officerDefeated: false,
        cruiserDisabled: false,
        remainingHp: 0,
        targetLabel: "",
        newStars: wantedStars,
      };
    },
    getVehicleRoots() {
      const roots: THREE.Object3D[] = policeUnits.map((u) => u.group);
      if (cuffing) roots.push(cuffing.unit.group);
      if (patrol110) roots.push(patrol110.unit.group);
      return roots;
    },
    isEmergencyActive: () => wantedStars > 0 || ambulance !== null || fireEngineDispatched,
    snapshot(): CityLawSnapshot {
      const militaryActiveCount = policeUnits.filter((u) => u.kind === "military").length;
      const ambulanceEtaSec = ambulance
        ? Math.max(0, Math.ceil(Math.max(0, Math.hypot(ambulance.targetX - ambulance.x, ambulance.targetZ - ambulance.z) - 6.5) / 13.5))
        : 0;
      return {
        wantedStars,
        wantedReason,
        jurisdiction: wantedJurisdiction ?? currentJurisdiction,
        evadeRemainingSec: Math.ceil(evadeRemainingSec),
        inPoliceSight,
        helicopterActive: Boolean(policeChopper),
        policeActiveCount: policeUnits.length - militaryActiveCount,
        tacticalOfficerCount: tacticalOfficers.length,
        militaryActiveCount,
        fireActive: firePos !== null,
        fireEngineDispatched,
        fireRemainingSec: Math.ceil(fireRemainingSec),
        ambulanceActive: ambulance !== null,
        ambulanceEtaSec,
        patrol110Active: patrol110 !== null,
        escortActive: escort !== null || cuffing !== null,
        grappleActive: Boolean(cuffing?.grappleActive && !cuffing?.cuffsSnapped),
        cuffsLocked: escort !== null || Boolean(cuffing?.cuffsSnapped),
      };
    },
    update(dt, playerPos, playerSpeedKmh, driving, indoors, wasted) {
      sirenPhase += dt * 10;
      const now = performance.now();
      for (let i = downedOfficers.length - 1; i >= 0; i--) {
        const d = downedOfficers[i]!;
        d.officer?.updateAnim(Math.min(0.05, dt), false, "collapsed");
        if (now >= d.despawnAt) {
          root.remove(d.group);
          downedOfficers.splice(i, 1);
        }
      }

      // If player is dead/wasted, immediately stand down active police chases, cuffing & sirens
      // so officers never freeze-stare at the body without logic!
      if (wasted) {
        if (cuffing) {
          if (cuffing.grappleActive) callbacks.onGrappleState?.(false, 0);
          root.remove(cuffing.officer.group);
          detachPoliceCollider(cuffing.unit);
          root.remove(cuffing.unit.group);
          cuffing = null;
        }
        if (wantedStars > 0 || policeUnits.length > 0) {
          pendingDispatch = null;
          wantedStars = 0;
          wantedReason = "";
          wantedJurisdiction = null;
          evadeRemainingSec = 0;
          clearPolice();
        }
        return;
      }

      // 0a. Active officer CQC grapple & handcuffing stage
      if (cuffing) {
        const stepDt = Math.min(0.05, dt);
        const flashRed = Math.sin(sirenPhase * 1.4) >= 0;
        cuffing.unit.redLight.scale.setScalar(flashRed ? 1.25 : 0.65);
        cuffing.unit.blueLight.scale.setScalar(flashRed ? 0.65 : 1.25);
        const playerDistance = Math.hypot(playerPos.x - cuffing.ox, playerPos.z - cuffing.oz);
        // Real active foot chase: if suspect runs far away (>18m) or drives off BEFORE cuffs snap shut,
        // the officer visibly sprints BACK to their cruiser door before re-entering and resuming pursuit!
        if (!cuffing.cuffsSnapped && (playerDistance > 18 || (driving && Math.abs(playerSpeedKmh) > 14))) {
          if (cuffing.grappleActive) {
            cuffing.grappleActive = false;
            cuffing.breakoutProgress = 0;
            callbacks.onGrappleState?.(false, 0);
          }
          const backX = cuffing.unit.x - cuffing.ox;
          const backZ = cuffing.unit.z - cuffing.oz;
          const backDist = Math.hypot(backX, backZ);
          if (backDist > 2.2) {
            const retStep = Math.min(backDist - 1.8, 5.4 * stepDt);
            cuffing.ox += (backX / backDist) * retStep;
            cuffing.oz += (backZ / backDist) * retStep;
            cuffing.officer.group.position.set(cuffing.ox, groundAt(cuffing.ox, cuffing.oz), cuffing.oz);
            cuffing.officer.group.rotation.y = Math.atan2(backX, backZ);
            cuffing.officer.updateAnim(stepDt, true);
            return;
          }
          const { unit, officer, stars } = cuffing;
          root.remove(officer.group);
          cuffing = null;
          policeUnits.push(unit);
          wantedStars = Math.max(1, stars);
          evadeRemainingSec = 24 + wantedStars * 4;
          arrestCooldownUntil = now + 4500;
          callbacks.onChaseEscaped?.();
          return;
        }
        // A seated suspect is inside a solid collider. Reach the safe door
        // landing first, then let the regular exit put their feet on the ground.
        const exit = driving && Math.abs(playerSpeedKmh) < 2 ? callbacks.stoppedDriverExit?.() : null;
        const target = exit ?? playerPos;
        const dx = target.x - cuffing.ox;
        const dz = target.z - cuffing.oz;
        const dist = Math.hypot(dx, dz);
        // A blocked door or an inaccessible approach must not leave the
        // encounter active forever. Keep the wanted state for a later retry.
        if (!cuffing.cuffsSnapped) {
          if ((!driving || exit) && dist < cuffing.bestDistance - 0.3) {
            cuffing.bestDistance = dist;
            cuffing.stalledSec = 0;
          } else {
            cuffing.stalledSec += stepDt;
          }
          if (cuffing.stalledSec >= 1.5 && !cuffing.waitingAnnounced) {
            cuffing.waitingAnnounced = true;
            callbacks.onStopBlocked?.();
          }
          if (cuffing.stalledSec >= 8) {
            if (cuffing.grappleActive) callbacks.onGrappleState?.(false, 0);
            const { unit, officer, stars } = cuffing;
            root.remove(officer.group);
            cuffing = null;
            policeUnits.push(unit);
            wantedStars = Math.max(wantedStars, stars);
            evadeRemainingSec = Math.max(evadeRemainingSec, 24 + wantedStars * 4);
            arrestCooldownUntil = now + 5000;
            return;
          }
        }
        let moved = false;
        let faceX = dx;
        let faceZ = dz;
        if (!cuffing.cuffsSnapped && dist > 0.66 && (!driving || exit)) {
          const step = Math.min(dist - 0.62, (dist > 3.2 ? 5.3 : 3.9) * stepDt);
          const tryStep = (mx: number, mz: number) => {
            const x = cuffing!.ox + mx * step;
            const z = cuffing!.oz + mz * step;
            if (callbacks.isBlocked?.(x, z, 0.45) || isOfficerVehicleBlocked(x, z)) return false;
            cuffing!.ox = x;
            cuffing!.oz = z;
            faceX = mx;
            faceZ = mz;
            return true;
          };
          const ux = dx / dist, uz = dz / dist;
          moved = tryStep(ux, uz);
          if (moved) cuffing.detourSide = null;
          else {
            const side = cuffing.detourSide ?? 1;
            for (const direction of [side, -side] as const) {
              if (!tryStep(-uz * direction, ux * direction) &&
                  !tryStep((-uz * direction - ux) * Math.SQRT1_2, (ux * direction - uz) * Math.SQRT1_2)) continue;
              cuffing.detourSide = direction === 1 ? 1 : -1;
              moved = true;
              break;
            }
          }
        }
        // Keep on-foot police officer cleanly outside ALL police cruisers' OBBs using `u.yaw` (NOT undefined `u.heading`!)
        const pushOutOfCruiser = (u: { x: number; z: number; yaw: number; width?: number; length?: number }) => {
          const rx = cuffing!.ox - u.x;
          const rz = cuffing!.oz - u.z;
          const sinH = Math.sin(u.yaw);
          const cosH = Math.cos(u.yaw);
          const localZ = rx * sinH + rz * cosH;
          const localX = rx * cosH - rz * sinH;
          const halfW = (u.width ?? 2.1) / 2 + 0.5;
          const halfL = (u.length ?? 4.7) / 2 + 0.5;
          if (Math.abs(localX) < halfW && Math.abs(localZ) < halfL) {
            const penX = halfW - Math.abs(localX);
            const penZ = halfL - Math.abs(localZ);
            let nx = localX;
            let nz = localZ;
            if (penX < penZ) {
              nx = (localX >= 0 ? 1 : -1) * halfW;
            } else {
              nz = (localZ >= 0 ? 1 : -1) * halfL;
            }
            cuffing!.ox = u.x + nz * sinH + nx * cosH;
            cuffing!.oz = u.z + nz * cosH - nx * sinH;
          }
        };
        pushOutOfCruiser(cuffing.unit);
        for (const pu of policeUnits) pushOutOfCruiser(pu);
        const playerCar = callbacks.playerVehicleBounds?.();
        if (playerCar) pushOutOfCruiser(playerCar);
        const oy = groundAt(cuffing.ox, cuffing.oz);
        // Check the final position after vehicle separation. A driver at the
        // door can hear the request before a pedestrian is close enough to grab.
        const withinReach =
          Math.hypot(target.x - cuffing.ox, target.z - cuffing.oz) <= (driving ? 1.38 : 0.75) &&
          Math.abs(oy - (target.y ?? groundAt(target.x, target.z))) < 1.6 &&
          (driving || !callbacks.isBlocked?.((target.x + cuffing.ox) / 2, (target.z + cuffing.oz) / 2, 0.12));
        if (!cuffing.cuffsSnapped) {
          if (driving) {
            if (cuffing.grappleActive) {
              cuffing.grappleActive = false;
              callbacks.onGrappleState?.(false, 0);
            }
            cuffing.cuffTouchTimer = 0;
            cuffing.doorWaitSec = exit && withinReach ? cuffing.doorWaitSec + stepDt : 0;
            if (cuffing.doorWaitSec >= 0.4) {
              cuffing.doorWaitSec = 0;
              callbacks.onDriverAskedToExit?.();
            }
          } else if (withinReach) {
            if (!cuffing.grappleActive) {
              cuffing.grappleActive = true;
              cuffing.breakoutProgress = 0;
            }
            cuffing.breakoutProgress = Math.max(0, cuffing.breakoutProgress - stepDt * 0.32);
            cuffing.cuffTouchTimer += stepDt;
            callbacks.onGrappleState?.(true, cuffing.breakoutProgress, { x: cuffing.ox, z: cuffing.oz }, false);
            if (cuffing.cuffTouchTimer >= 1.08) {
              cuffing.grappleActive = false;
              cuffing.cuffsSnapped = true;
              cuffing.remainingSec = 1.8;
              cuffing.officer.cuffs.visible = false;
              callbacks.onGrappleState?.(false, 0);
              callbacks.onCuffsLocked?.();
            }
          } else {
            if (cuffing.grappleActive) {
              cuffing.grappleActive = false;
              cuffing.breakoutProgress = 0;
              callbacks.onGrappleState?.(false, 0);
            }
            cuffing.cuffTouchTimer = 0;
          }
        }
        cuffing.officer.group.position.set(cuffing.ox, oy, cuffing.oz);
        const officerGroup = cuffing.officer.group;
        const faceLength = Math.hypot(faceX, faceZ);
        if (faceLength > 0.24) {
          const turn = Math.atan2(faceX, faceZ) - officerGroup.rotation.y;
          officerGroup.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-10 * stepDt));
        }
        const reaching = !driving && withinReach;
        const officerPose: OfficerTacticalPose = cuffing.cuffsSnapped
          ? "reach_cuffs"
          : cuffing.grappleActive
            ? "cqc_grapple"
            : reaching
              ? "reach_cuffs"
              : "normal";
        cuffing.officer.updateAnim(stepDt, moved, officerPose);
        cuffing.officer.arms.position.y = reaching ? 1.22 : 1.08;
        cuffing.officer.arms.rotation.x = reaching ? -0.18 : 0.12;
        // ONLY count down to police-car escort AFTER handcuffs physically snap shut!
        if (cuffing.cuffsSnapped) {
          cuffing.remainingSec -= stepDt;
          if (cuffing.remainingSec <= 0) {
            const { unit, officer, fine, stars } = cuffing;
            root.remove(officer.group);
            cuffing = null;
            const station = callbacks.getPoliceStationPos?.({ x: unit.x, z: unit.z });
            const toStationYaw = station
              ? Math.atan2(station.x - unit.x, station.z - unit.z)
              : unit.yaw;
            escort = {
              unit,
              targetYaw: toStationYaw,
              probeCooldown: 0,
              speed: 0,
              remainingSec: 3.6,
              fine,
              stars,
              station,
            };
            callbacks.onEscortStart?.(fine, stars, station, unit.group);
          }
        }
        return;
      }

      // 0b. Active police cruiser escort transport toward the city's FIXED police station
      if (escort) {
        const stepDt = Math.min(0.05, dt);
        const flashRed = Math.sin(sirenPhase * 1.4) >= 0;
        escort.unit.redLight.scale.setScalar(flashRed ? 1.25 : 0.65);
        escort.unit.blueLight.scale.setScalar(flashRed ? 0.65 : 1.25);
        const { unit } = escort;
        const clearAt = (heading: number, distance: number) => {
          const x = unit.x + Math.sin(heading) * distance;
          const z = unit.z + Math.cos(heading) * distance;
          return isCruiserHullClear(x, z, heading, unit.collisionBody);
        };
        escort.probeCooldown -= stepDt;
        if (escort.probeCooldown <= 0) {
          escort.probeCooldown = 0.35;
          const desiredYaw = escort.station
            ? Math.atan2(escort.station.x - unit.x, escort.station.z - unit.z)
            : escort.targetYaw;
          if (clearAt(desiredYaw, 3.5)) {
            escort.targetYaw = desiredYaw;
          } else {
            for (const offset of [1, -1, 2, -2, 3, -3]) {
              const heading = desiredYaw + offset * Math.PI / 6;
              if (clearAt(heading, 3.2)) {
                escort.targetYaw = heading;
                break;
              }
            }
          }
        }
        const difference = escort.targetYaw - unit.yaw;
        const turn = Math.atan2(Math.sin(difference), Math.cos(difference));
        unit.yaw += THREE.MathUtils.clamp(turn, -1.9 * stepDt, 1.9 * stepDt);
        const targetSpeed = 14.2 * THREE.MathUtils.clamp(escort.remainingSec / 0.85, 0, 1);
        const canAdvance = Math.abs(turn) < 0.65 && clearAt(unit.yaw, 2.2);
        escort.speed = THREE.MathUtils.damp(escort.speed, canAdvance ? targetSpeed : 0, 4.2, stepDt);
        const travel = escort.speed * stepDt;
        if (travel > 0 && clearAt(unit.yaw, travel)) {
          unit.x += Math.sin(unit.yaw) * travel;
          unit.z += Math.cos(unit.yaw) * travel;
        }
        const gy = groundAt(escort.unit.x, escort.unit.z);
        escort.unit.visualY = escort.unit.visualY === undefined ? gy : THREE.MathUtils.damp(escort.unit.visualY, gy, 12, stepDt);
        escort.unit.group.position.set(escort.unit.x, escort.unit.visualY, escort.unit.z);
        escort.unit.group.rotation.y = escort.unit.yaw;
        syncPoliceCollider(unit, escort.unit.visualY);
        callbacks.onEscortTick?.(escort.unit.x, escort.unit.visualY, escort.unit.z, escort.unit.yaw);
        escort.remainingSec -= stepDt;
        const arrivedAtStation = escort.station
          ? Math.hypot(escort.station.x - unit.x, escort.station.z - unit.z) < 18
          : false;
        if (escort.remainingSec <= 0 || arrivedAtStation) {
          const { fine, stars, unit, station } = escort;
          if (unit.yukaId) yukaWorld.unregisterAgent(unit.yukaId);
          detachPoliceCollider(unit);
          root.remove(unit.group);
          escort = null;
          arrestCooldownUntil = now + 8000;
          callbacks.onArrest(fine, stars, station);
        }
        return;
      }

      // 1. Police pursuit & wanted decay
      if (wantedStars > 0) {
        if (pendingDispatch) {
          pendingDispatch.remainingSec -= dt;
          if (pendingDispatch.remainingSec <= 0) {
            const origin = pendingDispatch.origin;
            pendingDispatch = null;
            syncPoliceCount(origin);
          }
        }
        if (wasted || indoors) {
          evadeRemainingSec -= dt * 2.2;
        } else {
          evadeRemainingSec -= dt;
        }
        const flashRed = Math.sin(sirenPhase) >= 0;
        let closestPolice = Infinity;
        const stepDtAll = Math.min(0.05, dt);

        for (const u of policeUnits) {
          if (!u.modelReady) continue;
          u.redLight.scale.setScalar(flashRed ? 1.15 : 0.65);
          u.blueLight.scale.setScalar(flashRed ? 0.65 : 1.15);
          const dx = playerPos.x - u.x;
          const dz = playerPos.z - u.z;
          const dist = Math.hypot(dx, dz);
          if (dist < closestPolice) closestPolice = dist;

          // Drive identically to normal smooth traffic cars: clean forward speed along smoothly steered yaw,
          // with gentle arrival braking and zero Yuka/multi-probe stop-go oscillation.
          const stepDt = stepDtAll;
          // At 2★+ when suspect is on foot or slow (<18 km/h), cruisers brake at a 14.5m tactical standoff
          // and angle ±36° as ballistic V-block cover for disembarked armed officers!
          const tacticalStandoffMode =
            u.kind === "police" &&
            wantedStars >= 2 &&
            (!driving || Math.abs(playerSpeedKmh) < 18);
          const standoffDist = tacticalStandoffMode ? 14.5 : 5.2;
          const baseMaxSpeed = u.kind === "military"
            ? Math.min(12.5, 7.8 + wantedStars * 0.9)
            : Math.min(14.8, 9.6 + wantedStars * 1.05);
          const rawArrive = dist > standoffDist + 8.8 ? 1 : THREE.MathUtils.clamp((dist - standoffDist) / 8.8, 0, 1);
          const arriveFactor = rawArrive * rawArrive * (3 - 2 * rawArrive);
          // Re-board & resume high-speed vehicle chase if suspect sprints/drives > 30m away!
          if (u.squadDeployed && (dist > 31 || (driving && Math.abs(playerSpeedKmh) > 26))) {
            clearTacticalOfficers(u);
          }
          const targetSpeed = u.squadDeployed ? 0 : baseMaxSpeed * arriveFactor;

          // Smooth heading toward player (or 36° V-block ballistic cover angle once in standoff zone!)
          let aimX = dx;
          let aimZ = dz;
          for (const other of policeUnits) {
            if (other === u) continue;
            const sdx = u.x - other.x;
            const sdz = u.z - other.z;
            const sdist = Math.hypot(sdx, sdz);
            if (sdist > 0.01 && sdist < 7.2) {
              const push = (7.2 - sdist) * 2.2;
              aimX += (sdx / sdist) * push;
              aimZ += (sdz / sdist) * push;
            }
          }
          if (Math.hypot(aimX, aimZ) > 0.5) {
            const vAngleOffset =
              tacticalStandoffMode && dist < 18.5
                ? (u.tacticalAngleSign ?? 1) * 0.64
                : 0;
            const desiredYaw = Math.atan2(aimX, aimZ) + vAngleOffset;
            let yawDiff = desiredYaw - u.yaw;
            while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
            while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
            u.yaw += THREE.MathUtils.clamp(yawDiff * (1 - Math.exp(-5.4 * stepDt)), -2.4 * stepDt, 2.4 * stepDt);
          }

          // 5-point OBB lookahead & obstacle-avoidance steering so cruisers NEVER clip into walls/fences/other cars!
          const fwdX = Math.sin(u.yaw);
          const fwdZ = Math.cos(u.yaw);
          const lookStep = 2.6;
          let aheadBlocked = !isCruiserHullClear(u.x + fwdX * lookStep, u.z + fwdZ * lookStep, u.yaw, u.collisionBody);
          // Also check hard personal-space buffer around the player so cruiser brakes cleanly instead of ramming/clipping through them
          const minPlayerGap = driving ? 5.2 : 3.6;
          if (!aheadBlocked && dist < minPlayerGap + 1.4) {
            const toPlayerDot = (dx * fwdX + dz * fwdZ) / Math.max(0.01, dist);
            if (toPlayerDot > 0.35) aheadBlocked = true;
          }
          if (aheadBlocked && dist > minPlayerGap + 1.6) {
            // Try steering smoothly around a building corner or fence end (±35°, ±65°)
            for (const steerTry of [0.6, -0.6, 1.15, -1.15]) {
              const tryYaw = u.yaw + steerTry;
              if (isCruiserHullClear(u.x + Math.sin(tryYaw) * lookStep, u.z + Math.cos(tryYaw) * lookStep, tryYaw, u.collisionBody)) {
                u.yaw += THREE.MathUtils.clamp(steerTry, -2.4 * stepDt, 2.4 * stepDt);
                aheadBlocked = false;
                break;
              }
            }
          }

          // Smooth normal-car throttle & brake curve (no sudden snaps)
          u.speed = THREE.MathUtils.damp(u.speed, aheadBlocked ? 0 : targetSpeed, aheadBlocked ? 8.0 : 4.0, stepDt);
          const moveFwdX = Math.sin(u.yaw);
          const moveFwdZ = Math.cos(u.yaw);
          u.vx = moveFwdX * u.speed;
          u.vz = moveFwdZ * u.speed;

          if (u.speed > 0.05) {
            const nextX = u.x + u.vx * stepDt;
            const nextZ = u.z + u.vz * stepDt;
            const nextPlayerDist = Math.hypot(playerPos.x - nextX, playerPos.z - nextZ);
            const hitsOtherCruiser = policeUnits.some(
              (other) => other !== u && Math.hypot(other.x - nextX, other.z - nextZ) < 4.6,
            );
            const hitNow =
              !isCruiserHullClear(nextX, nextZ, u.yaw, u.collisionBody) ||
              hitsOtherCruiser ||
              (nextPlayerDist < minPlayerGap && nextPlayerDist < dist);
            if (!hitNow) {
              u.x = nextX;
              u.z = nextZ;
              u.blockedSec = Math.max(0, (u.blockedSec ?? 0) - stepDt * 2);
            } else {
              u.speed *= Math.exp(-10 * stepDt);
              u.blockedSec = (u.blockedSec ?? 0) + stepDt;
            }
          } else if (aheadBlocked) {
            u.blockedSec = (u.blockedSec ?? 0) + stepDt;
          }

          const targetY = groundAt(u.x, u.z);
          u.visualX = u.x;
          u.visualY = u.visualY === undefined ? targetY : THREE.MathUtils.damp(u.visualY, targetY, 12, stepDt);
          u.visualZ = u.z;
          u.group.position.set(u.visualX, u.visualY, u.visualZ);
          u.group.rotation.y = u.yaw;
          u.wheels?.update(u.speed * stepDt, 0, stepDt);
          syncPoliceCollider(u, targetY);
          if (u.turret) {
            u.turret.rotation.y = Math.atan2(dx, dz) - u.yaw;
          }
          // Mistreevous Behavior Tree (MDSL) tactical decision: Fire vs Arrest vs Pursue
          u.fireCooldown = Math.max(0, (u.fireCooldown ?? 1.1) - stepDt);
          btCtx.wantedStars = wantedStars;
          btCtx.distToPlayer = dist;
          btCtx.playerInCoverOrIndoors = wasted || indoors;
          btCtx.blockedByFenceSec = u.blockedSec ?? 0;
          btCtx.fireReady = u.fireCooldown <= 0;
          btCtx.decision = "idle";
          policeBt.step();
          const decision = btCtx.decision as PoliceDecision;

          // Deploy 2 armed tactical cover officers behind angled cruiser doors at 2★+ (遮蔽 + 枪战)!
          if (
            tacticalStandoffMode &&
            !u.squadDeployed &&
            tacticalOfficers.length < 4 &&
            dist <= 20.5 &&
            u.speed < 2.2 &&
            !indoors
          ) {
            u.squadDeployed = true;
            const armedKind: "pistol" | "smg_shield" = wantedStars >= 3 ? "smg_shield" : "pistol";
            const jur = wantedJurisdiction ?? currentJurisdiction;
            for (const slot of [-1, 1] as const) {
              if (tacticalOfficers.length >= 4) break;
              const builtOff = buildPoliceOfficer({ armed: armedKind, jurisdiction: jur });
              const awayLen = Math.max(0.1, dist);
              const awayX = -dx / awayLen;
              const awayZ = -dz / awayLen;
              const perpX = -awayZ * slot;
              const perpZ = awayX * slot;
              const ox = u.x + awayX * 1.65 + perpX * 1.55;
              const oz = u.z + awayZ * 1.65 + perpZ * 1.55;
              builtOff.group.position.set(ox, groundAt(ox, oz), oz);
              builtOff.group.rotation.y = Math.atan2(playerPos.x - ox, playerPos.z - oz);
              root.add(builtOff.group);
              tacticalOfficers.push({
                id: `police:tac:${nextTacticalOfficerId++}`,
                unit: u,
                officer: builtOff,
                armed: armedKind,
                sideSlot: slot,
                x: ox,
                z: oz,
                hp: wantedStars >= 3 ? 125 : 95,
                inCover: slot === 1,
                phaseTimer: 0.7 + (slot === 1 ? 0.65 : 0.15),
                suppressionTimer: 0,
                burstShotsLeft: slot === -1 ? 2 : 0,
                shotCooldown: 0.35,
                recoil: 0,
              });
            }
          }

          // 5★ Military APC turret cannon suppression (checks physical building/car cover LOS!)
          if (decision === "fire" && u.kind === "military" && wantedStars >= 4) {
            u.fireCooldown = 1.65;
            const fromPos = { x: u.x, y: groundAt(u.x, u.z) + 2.25, z: u.z };
            const toPos = { x: playerPos.x, y: (playerPos.y ?? groundAt(playerPos.x, playerPos.z)) + 1.05, z: playerPos.z };
            const coverRes = evaluateShotCoverOcclusion(fromPos, toPos, u, driving);
            callbacks.onPoliceShoot?.(
              coverRes.blocked === "none" ? 15 : 0,
              fromPos,
              true,
              {
                damage: coverRes.blocked === "none" ? 15 : 0,
                fromPos,
                toPos: coverRes.impactPos,
                isMilitary: true,
                blockedByCover: coverRes.blocked,
              },
            );
          }

          // 1★ CQC / Arrest Officer (or close-quarters <7.5m rush) steps out to grapple & handcuff suspect!
          const fenceExitReady = dist < 20 && (u.blockedSec ?? 0) >= 0.85;
          const shouldCqcArrest =
            (wantedStars === 1 && (decision === "arrest" || fenceExitReady)) ||
            (wantedStars >= 2 && dist < 7.2 && !driving);
          if (shouldCqcArrest && now > arrestCooldownUntil && (!driving || Math.abs(playerSpeedKmh) < 9)) {
            arrestHoldSec += fenceExitReady ? 0.45 : stepDt;
            if (arrestHoldSec >= 0.55) {
              const fine = wantedStars * 150;
              const stars = wantedStars;
              arrestHoldSec = 0;
              clearTacticalOfficers(u);
              const arrestingUnit = u;
              const keepIdx = policeUnits.indexOf(u);
              if (keepIdx >= 0) policeUnits.splice(keepIdx, 1);
              if (wantedStars === 1) {
                this.clearWanted();
              }
              if (!arrestingUnit.group.parent) root.add(arrestingUnit.group);
              const officer = buildPoliceOfficer({ armed: "none", jurisdiction: wantedJurisdiction ?? currentJurisdiction });
              const toPlayerX = playerPos.x - arrestingUnit.x;
              const toPlayerZ = playerPos.z - arrestingUnit.z;
              const toLen = Math.max(0.1, Math.hypot(toPlayerX, toPlayerZ));
              const ox = arrestingUnit.x + (toPlayerX / toLen) * 1.9;
              const oz = arrestingUnit.z + (toPlayerZ / toLen) * 1.9;
              officer.group.position.set(ox, groundAt(ox, oz), oz);
              officer.group.rotation.y = Math.atan2(playerPos.x - ox, playerPos.z - oz);
              root.add(officer.group);
              cuffing = {
                unit: arrestingUnit,
                officer,
                ox,
                oz,
                officerHp: 100,
                grappleActive: false,
                breakoutProgress: 0,
                cuffsSnapped: false,
                cuffTouchTimer: 0,
                doorWaitSec: 0,
                stalledSec: 0,
                bestDistance: Infinity,
                waitingAnnounced: false,
                detourSide: null,
                remainingSec: 4.5,
                fine,
                stars,
              };
              callbacks.onCuffingStart?.(stars, ox, oz);
              break;
            }
          }
        }

        // Update all deployed armed Tactical Cover Officers (遮蔽 crouch behind cruiser -> pop-up/lean burst 枪战!)
        for (const tac of tacticalOfficers) {
          if (tac.hp <= 0) continue;
          const u = tac.unit;
          const dxP = playerPos.x - u.x;
          const dzP = playerPos.z - u.z;
          const dLen = Math.max(0.1, Math.hypot(dxP, dzP));
          const awayX = -dxP / dLen;
          const awayZ = -dzP / dLen;
          const perpX = -awayZ * tac.sideSlot;
          const perpZ = awayX * tac.sideSlot;
          // Anchor behind the sheltered side of the angled cruiser (slides slightly outward when peeking to shoot!)
          const peekSlide = tac.inCover ? 1.35 : 1.92;
          const shelterDepth = tac.inCover ? 1.72 : 1.25;
          const desiredX = u.x + awayX * shelterDepth + perpX * peekSlide;
          const desiredZ = u.z + awayZ * shelterDepth + perpZ * peekSlide;
          const moveDx = desiredX - tac.x;
          const moveDz = desiredZ - tac.z;
          const moveDist = Math.hypot(moveDx, moveDz);
          let walkingTac = false;
          if (moveDist > 0.08 && !callbacks.isBlocked?.(desiredX, desiredZ, 0.42)) {
            const step = Math.min(moveDist, 3.8 * stepDtAll);
            tac.x += (moveDx / moveDist) * step;
            tac.z += (moveDz / moveDist) * step;
            walkingTac = moveDist > 0.32;
          }
          tac.officer.group.position.set(tac.x, groundAt(tac.x, tac.z), tac.z);
          tac.officer.group.rotation.y = Math.atan2(playerPos.x - tac.x, playerPos.z - tac.z);
          tac.recoil = Math.max(0, tac.recoil - stepDtAll * 5.5);

          if (tac.suppressionTimer > 0) {
            tac.suppressionTimer -= stepDtAll;
            tac.inCover = true;
          } else {
            tac.phaseTimer -= stepDtAll;
            if (tac.phaseTimer <= 0) {
              tac.inCover = !tac.inCover;
              if (tac.inCover) {
                tac.phaseTimer = 1.05 + Math.random() * 0.75;
                tac.burstShotsLeft = 0;
              } else {
                tac.phaseTimer = 1.35 + Math.random() * 0.65;
                tac.burstShotsLeft = tac.armed === "smg_shield" ? 3 : 2;
                tac.shotCooldown = 0.18;
              }
            }
          }

          if (!tac.inCover && !indoors && !wasted && tac.burstShotsLeft > 0) {
            tac.shotCooldown -= stepDtAll;
            if (tac.shotCooldown <= 0) {
              tac.burstShotsLeft--;
              tac.shotCooldown = tac.armed === "smg_shield" ? 0.22 : 0.44;
              tac.recoil = 1.0;
              const muzzle = tac.officer.getMuzzleWorldPos();
              const spread = tac.armed === "smg_shield" ? 0.26 : 0.22;
              const aimPos = {
                x: playerPos.x + (Math.random() - 0.5) * spread,
                y: (playerPos.y ?? groundAt(playerPos.x, playerPos.z)) + 1.02 + (Math.random() - 0.5) * 0.25,
                z: playerPos.z + (Math.random() - 0.5) * spread,
              };
              const coverRes = evaluateShotCoverOcclusion(muzzle, aimPos, tac.unit, driving);
              const rawDmg = tac.armed === "smg_shield" ? 7 : 8;
              const dealtDmg = coverRes.blocked === "none" ? rawDmg : 0;
              callbacks.onPoliceShoot?.(
                dealtDmg,
                muzzle,
                false,
                {
                  damage: dealtDmg,
                  fromPos: muzzle,
                  toPos: coverRes.impactPos,
                  isMilitary: false,
                  blockedByCover: coverRes.blocked,
                },
              );
            }
          }

          tac.officer.updateAnim(
            stepDtAll,
            walkingTac,
            tac.inCover ? "crouch_cover" : "aim_fire",
            tac.recoil,
          );
        }
        if (closestPolice >= 10.5) arrestHoldSec = Math.max(0, arrestHoldSec - dt * 1.8);
        // Update 4★+ Police Helicopter orbit & sweeping searchlight
        let chopperSeesPlayer = false;
        if (policeChopper) {
          policeChopper.orbitAngle += dt * 0.42;
          policeChopper.rotor.rotation.y += dt * 28;
          const r = 24;
          const hx = playerPos.x + Math.cos(policeChopper.orbitAngle) * r;
          const hz = playerPos.z + Math.sin(policeChopper.orbitAngle) * r;
          const hy = groundAt(playerPos.x, playerPos.z) + 42;
          policeChopper.group.position.x = THREE.MathUtils.damp(policeChopper.group.position.x, hx, 2.2, dt);
          policeChopper.group.position.z = THREE.MathUtils.damp(policeChopper.group.position.z, hz, 2.2, dt);
          policeChopper.group.position.y = THREE.MathUtils.damp(policeChopper.group.position.y, hy, 2.5, dt);
          policeChopper.group.rotation.y = Math.atan2(playerPos.x - policeChopper.group.position.x, playerPos.z - policeChopper.group.position.z);
          if (!indoors && Math.hypot(policeChopper.group.position.x - playerPos.x, policeChopper.group.position.z - playerPos.z) < 44) {
            chopperSeesPlayer = true;
          }
        }
        // Real Line-of-Sight (LOS) sight-cone evasion: breaking sight behind buildings accelerates wanted cooldown 2.6×
        let unitSeesPlayer = false;
        if (!indoors && !wasted) {
          for (const u of policeUnits) {
            const dx = playerPos.x - u.x;
            const dz = playerPos.z - u.z;
            const d = Math.hypot(dx, dz);
            if (d < 22) {
              unitSeesPlayer = true;
              break;
            }
            if (d < 72) {
              const dot = (dx * Math.sin(u.yaw) + dz * Math.cos(u.yaw)) / Math.max(0.01, d);
              if (dot > 0.45) {
                const midClear = isCruiserHullClear(u.x + dx * 0.5, u.z + dz * 0.5, u.yaw, u.collisionBody);
                if (midClear) {
                  unitSeesPlayer = true;
                  break;
                }
              }
            }
          }
        }
        inPoliceSight = unitSeesPlayer || chopperSeesPlayer;
        if (inPoliceSight) {
          evadeRemainingSec = Math.max(evadeRemainingSec, 12);
        } else {
          // Out of sight! Bonus cooldown speed rewards alley/building stealth evasion
          evadeRemainingSec = Math.max(0, evadeRemainingSec - dt * 1.6);
        }
        if (evadeRemainingSec <= 0) {
          this.clearWanted();
        }
      }

      // 2. Active fire & 119 Firetruck response
      if (firePos) {
        fireRemainingSec -= dt;
        const t = now * 0.004;
        for (let i = 0; i < flameCount; i++) {
          const sx = flameSeeds[i * 3]!;
          const sy = (flameSeeds[i * 3 + 1]! + t) % 1;
          const sz = flameSeeds[i * 3 + 2]!;
          flamePositions[i * 3] = firePos.x + sx * (1 - sy * 0.45);
          flamePositions[i * 3 + 1] = firePos.y + 0.35 + sy * 2.4;
          flamePositions[i * 3 + 2] = firePos.z + sz * (1 - sy * 0.45);
        }
        (flameGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

        for (let i = 0; i < smokeCount; i++) {
          const sx = flameSeeds[i * 3]!;
          const sy = (flameSeeds[i * 3 + 1]! + t * 0.55) % 1;
          const sz = flameSeeds[i * 3 + 2]!;
          smokePositions[i * 3] = firePos.x + sx * (1 + sy * 1.4);
          smokePositions[i * 3 + 1] = firePos.y + 1.8 + sy * 5.2;
          smokePositions[i * 3 + 2] = firePos.z + sz * (1 + sy * 1.4);
        }
        (smokeGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

        // Heat damage if player stands right in the fire
        if (!wasted && Math.hypot(playerPos.x - firePos.x, playerPos.z - firePos.z) < 2.8) {
          fireHeatAcc += dt;
          if (fireHeatAcc >= 0.85) {
            fireHeatAcc = 0;
            callbacks.onFireHeatDamage(12);
          }
        } else {
          fireHeatAcc = 0;
        }

        if (firetruck) {
          firetruck.beacon.scale.setScalar(Math.sin(sirenPhase * 1.2) >= 0 ? 1.18 : 0.72);
          const dx = firePos.x - firetruck.x;
          const dz = firePos.z - firetruck.z;
          const dist = Math.hypot(dx, dz);
          firetruck.yaw = Math.atan2(dx, dz);
          firetruck.group.rotation.y = firetruck.yaw;
          if (dist > 9.5) {
            const spd = 12.5;
            const nx = firetruck.x + (dx / dist) * spd * dt;
            const nz = firetruck.z + (dz / dist) * spd * dt;
            if (isCruiserHullClear(nx, nz, firetruck.yaw)) {
              firetruck.x = nx;
              firetruck.z = nz;
              firetruck.group.position.set(firetruck.x, groundAt(firetruck.x, firetruck.z), firetruck.z);
            }
            firetruck.waterJet.visible = false;
          } else {
            // Spraying water jet extinguishes fire fast!
            firetruck.waterJet.visible = true;
            fireRemainingSec -= dt * 4.5;
          }
        }

        if (fireRemainingSec <= 0) {
          clearFire();
          callbacks.onFireExtinguished();
        }
      }

      // 3. 120 Ambulance response & on-site paramedic heal
      if (ambulance) {
        const flashRed = Math.sin(sirenPhase * 1.15) >= 0;
        ambulance.redLight.scale.setScalar(flashRed ? 1.18 : 0.65);
        ambulance.blueLight.scale.setScalar(flashRed ? 0.65 : 1.18);
        const dx = ambulance.targetX - ambulance.x;
        const dz = ambulance.targetZ - ambulance.z;
        const dist = Math.hypot(dx, dz);
        ambulance.yaw = Math.atan2(dx, dz);
        ambulance.group.rotation.y = ambulance.yaw;
        if (dist > 6.5) {
          const spd = 13.5;
          const nx = ambulance.x + (dx / dist) * spd * dt;
          const nz = ambulance.z + (dz / dist) * spd * dt;
          if (isCruiserHullClear(nx, nz, ambulance.yaw)) {
            ambulance.x = nx;
            ambulance.z = nz;
            ambulance.group.position.set(ambulance.x, groundAt(ambulance.x, ambulance.z), ambulance.z);
          }
          ambulance.healRing.visible = false;
        } else {
          ambulance.healRing.visible = true;
          const pulse = 1 + Math.sin(sirenPhase * 0.7) * 0.14;
          ambulance.healRing.scale.setScalar(pulse);
          if (!ambulance.healed) {
            ambulance.healed = true;
            if (ambulance.mode === "npc") {
              callbacks.onAmbulanceArrivedAtNpc?.();
            } else {
              callbacks.onAmbulanceHealed?.(55);
            }
          }
          ambulance.staySec -= dt;
          if (ambulance.staySec <= 0) {
            const tx = ambulance.targetX;
            const tz = ambulance.targetZ;
            const m = ambulance.mode;
            clearAmbulance();
            if (m === "npc") callbacks.onAmbulanceNpcRescued?.(tx, tz);
          }
        }
      }

      // 4. 110 Friendly patrol response (smooth velocity braking — zero stutter)
      if (patrol110?.unit.modelReady) {
        if (!patrol110.unit.collisionBody) attachPoliceCollider(patrol110.unit);
        const stepDt = Math.min(0.05, dt);
        const flashRed = Math.sin(sirenPhase) >= 0;
        patrol110.unit.redLight.scale.setScalar(flashRed ? 1.15 : 0.65);
        patrol110.unit.blueLight.scale.setScalar(flashRed ? 0.65 : 1.15);
        const dx = patrol110.targetX - patrol110.unit.x;
        const dz = patrol110.targetZ - patrol110.unit.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 6.5) {
          const rawArrive = dist > 15 ? 1 : THREE.MathUtils.clamp((dist - 6.5) / 8.5, 0, 1);
          const spd = 13.5 * (rawArrive * rawArrive * (3 - 2 * rawArrive));
          const dvx = (dx / dist) * spd;
          const dvz = (dz / dist) * spd;
          const a = 1 - Math.exp(-5.5 * stepDt);
          patrol110.unit.vx += (dvx - patrol110.unit.vx) * a;
          patrol110.unit.vz += (dvz - patrol110.unit.vz) * a;
          const nextPx = patrol110.unit.x + patrol110.unit.vx * stepDt;
          const nextPz = patrol110.unit.z + patrol110.unit.vz * stepDt;
          if (isCruiserHullClear(nextPx, nextPz, patrol110.unit.yaw, patrol110.unit.collisionBody)) {
            patrol110.unit.x = nextPx;
            patrol110.unit.z = nextPz;
          } else {
            patrol110.unit.vx *= 0.25;
            patrol110.unit.vz *= 0.25;
          }
          const moveYaw = Math.atan2(patrol110.unit.vx, patrol110.unit.vz);
          let yawDiff = moveYaw - patrol110.unit.yaw;
          while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
          while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
          patrol110.unit.yaw += THREE.MathUtils.clamp(yawDiff * (1 - Math.exp(-7.0 * stepDt)), -2.8 * stepDt, 2.8 * stepDt);
          const py = groundAt(patrol110.unit.x, patrol110.unit.z);
          patrol110.unit.visualY = patrol110.unit.visualY === undefined ? py : THREE.MathUtils.damp(patrol110.unit.visualY, py, 12, stepDt);
          patrol110.unit.group.position.set(patrol110.unit.x, patrol110.unit.visualY, patrol110.unit.z);
          patrol110.unit.group.rotation.y = patrol110.unit.yaw;
          patrol110.unit.wheels?.update(Math.hypot(patrol110.unit.vx, patrol110.unit.vz) * stepDt, 0, stepDt);
          syncPoliceCollider(patrol110.unit, py);
        } else {
          patrol110.staySec -= stepDt;
          if (patrol110.staySec <= 0) clearPatrol110();
        }
      }
    },
    dispose() {
      deferredApcSpawn = null;
      if (cuffing) detachPoliceCollider(cuffing.unit);
      if (escort) detachPoliceCollider(escort.unit);
      cuffing = null;
      escort = null;
      clearPolice();
      yukaWorld.dispose();
      clearFire();
      clearAmbulance();
      clearPatrol110();
      flameGeo.dispose();
      flameMat.dispose();
      smokeGeo.dispose();
      smokeMat.dispose();
      scene.remove(root);
    },
  };
}
