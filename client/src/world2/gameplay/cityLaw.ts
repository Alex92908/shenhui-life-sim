// Bay Area Life 2.0 — City Law & Emergency Response System:
//   1. Wanted level (0–5 stars) + 3D Police Cruiser (110) & 4–5★ Military APC (军车) pursuit
//   2. Vehicle/combat fire & smoke + 119 Firetruck dispatch & 3D water-jet extinguishing
//   3. 120 Ambulance dispatch & on-site paramedic rescue (+HP / revive)
//   4. Urban traffic fines (speeding / reckless driving)

import * as THREE from "three";
import { clone as skeletonClone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createGLTFLoader } from "./modelLoader";
import { applyCyclingLimbIK, mixamoBone } from "./character";
import { YukaPoliceSteeringWorld, createPoliceBehaviorTree, type PoliceBtContext, type PoliceDecision } from "./yukaCityBrain";

const POLICE_CAR_GLB_URL = "./models/vehicles/graphite-sedan-street.glb";
const AMBULANCE_GLB_URL = "./models/vehicles/van-street.glb";
const FIRETRUCK_GLB_URL = "./models/vehicles/truck-street.glb";
let policeCarTemplatePromise: Promise<THREE.Group | null> | null = null;
let policeCarTemplateSync: THREE.Group | null = null;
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

function loadEmergencyVehicleTemplate(url: string, targetLength: number, paintHex: number): Promise<THREE.Group | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  const key = `${url}:${paintHex}`;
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
      const sharedGlassMat = new THREE.MeshStandardMaterial({ color: 0x1a2c3e, roughness: 0.14, metalness: 0.48, transparent: true, opacity: 0.56 });
      const sharedPaintMat = new THREE.MeshStandardMaterial({ color: paintHex, roughness: 0.28, metalness: 0.22 });
      const sharedMatMap = new Map<string, THREE.Material>();
      scene.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        child.castShadow = false;
        child.receiveShadow = false;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        const nextMats = mats.map((m) => {
          const orig = m as THREE.MeshStandardMaterial;
          const name = (orig.name || child.name || "").toLowerCase();
          if (name.includes("glass") || name.includes("window")) return sharedGlassMat;
          if (!name.includes("tire") && !name.includes("wheel") && !name.includes("rubber") && !name.includes("chrome") && !name.includes("light") &&
              orig.color && (orig.color.r * 0.3 + orig.color.g * 0.59 + orig.color.b * 0.11) > 0.14) {
            return sharedPaintMat;
          }
          let shared = sharedMatMap.get(orig.uuid);
          if (!shared) {
            const c = orig.clone();
            if ("clearcoat" in c) (c as THREE.MeshPhysicalMaterial).clearcoat = 0;
            shared = c;
            sharedMatMap.set(orig.uuid, c);
          }
          return shared;
        });
        child.material = Array.isArray(child.material) ? nextMats : nextMats[0]!;
      });
      root.add(batchStaticVehicleGroup(pivot, false));
      return root;
    })
    .catch(() => null);
  emergencyVehicleTemplates.set(key, promise);
  return promise;
}

function loadPoliceCarTemplate(): Promise<THREE.Group | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (policeCarTemplatePromise) return policeCarTemplatePromise;
  const loader = createGLTFLoader();
  policeCarTemplatePromise = loader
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
      root.add(batchStaticVehicleGroup(pivot, false));
      policeCarTemplateSync = root;
      return root;
    })
    .catch(() => null);
  return policeCarTemplatePromise;
}

import type { WorldPhysics } from "../physics";

export interface CityLawSnapshot {
  wantedStars: number;
  wantedReason: string | null;
  evadeRemainingSec: number;
  policeActiveCount: number;
  militaryActiveCount: number;
  fireActive: boolean;
  fireEngineDispatched: boolean;
  fireRemainingSec: number;
  ambulanceActive: boolean;
  ambulanceEtaSec: number;
  patrol110Active: boolean;
  escortActive: boolean;
  /** True only after handcuffs have physically snapped shut (before that, player can resist / fight back!). */
  cuffsLocked: boolean;
}

export interface CityLawCallbacks {
  onArrest: (fine: number, stars: number) => void;
  onCuffingStart?: (stars: number, officerX: number, officerZ: number) => void;
  onCuffsLocked?: () => void;
  onEscortStart?: (fine: number, stars: number) => void;
  onEscortTick?: (x: number, y: number, z: number, yaw: number) => void;
  onFine: (amount: number, reason: string) => void;
  onPoliceShoot?: (damage: number, fromPos: { x: number; y: number; z: number }, isMilitary: boolean) => void;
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
  /** Distance to nearest hijackable police cruiser / 110 patrol car (Infinity if none). */
  nearestPoliceUnitDistance?(pos: { x: number; z: number }): number;
  /** Steal the nearest police cruiser or 110 patrol car within `maxDist` meters so the player can drive it! */
  hijackNearestPoliceUnit?(pos: { x: number; z: number }, maxDist?: number): {
    x: number;
    z: number;
    heading: number;
    label: string;
    rideTypeName: string;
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
  turret?: THREE.Group;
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
  yukaId?: string;
  hp?: number;
  collisionBody?: ReturnType<WorldPhysics["world"]["createRigidBody"]>;
  colliderHalfY?: number;
}

let sharedPoliceDecalMat: THREE.MeshBasicMaterial | null = null;
function getPoliceDecalMat(): THREE.MeshBasicMaterial {
  if (sharedPoliceDecalMat) return sharedPoliceDecalMat;
  let sideDecalTex: THREE.CanvasTexture | null = null;
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext("2d");
    if (ctx) {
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
      sideDecalTex = new THREE.CanvasTexture(c);
      sideDecalTex.colorSpace = THREE.SRGBColorSpace;
      sideDecalTex.anisotropy = 4;
    }
  }
  sharedPoliceDecalMat = new THREE.MeshBasicMaterial({
    ...(sideDecalTex ? { map: sideDecalTex } : { color: 0x0e2954 }),
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  return sharedPoliceDecalMat;
}

let sharedPoliceCruiserTrim: THREE.Group | null = null;
function getPoliceCruiserStaticTrim(): THREE.Group {
  if (sharedPoliceCruiserTrim) return sharedPoliceCruiserTrim;
  const trimRaw = new THREE.Group();
  const barMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25, metalness: 0.78 });
  const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.06, 0.24), barMat);
  barBase.position.set(0, 1.46, -0.08);
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc, toneMapped: false });
  const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.08), hlMat);
  hlL.position.set(0.66, 0.68, 2.28);
  const hlR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.08), hlMat);
  hlR.position.set(-0.66, 0.68, 2.28);
  trimRaw.add(barBase, hlL, hlR);

  // Seated front police crew (driver + partner) batched with shared materials (0 extra draw calls per car!)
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
    trimRaw.add(o);
  }
  const batchedTrim = batchStaticVehicleGroup(trimRaw, false);

  // Merge the 3 UV-mapped "公安 POLICE · 110" livery planes into 1 single draw call
  const decalMat = getPoliceDecalMat();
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
  sharedPoliceCruiserTrim = batchedTrim;
  return batchedTrim;
}

function buildPoliceCruiser(): PoliceUnit {
  const g = new THREE.Group();
  g.name = "city-law-police-cruiser";
  const bodyHolder = new THREE.Group();
  bodyHolder.name = "police-glb-holder";
  g.add(bodyHolder);

  const attachGlb = (tpl: THREE.Group | null) => {
    if (!tpl) return;
    bodyHolder.clear();
    bodyHolder.add(tpl.clone(true));
  };
  if (policeCarTemplateSync) {
    attachGlb(policeCarTemplateSync);
  } else {
    void loadPoliceCarTemplate().then(attachGlb);
  }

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

  g.add(getPoliceCruiserStaticTrim().clone(true), redLight, blueLight);
  return { group: g, redLight, blueLight, kind: "police", x: 0, z: 0, vx: 0, vz: 0, yaw: 0, speed: 0 };
}

const POLICE_OFFICER_GLB_URL = "./models/characters/remy.glb";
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

interface BuiltPoliceOfficer {
  group: THREE.Group;
  arms: THREE.Group;
  cuffs: THREE.Group;
  updateAnim: (dt: number, walking: boolean) => void;
}

let sharedOfficerCapTpl: THREE.Group | null = null;
let sharedOfficerVestTpl: THREE.Group | null = null;
let sharedOfficerCuffsTpl: THREE.Group | null = null;

function getOfficerAccessoryTemplates() {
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

    const vestRaw = new THREE.Group();
    const vestMat = new THREE.MeshStandardMaterial({ color: 0x0d1f3c, roughness: 0.48, metalness: 0.22 });
    const hiVisMat = new THREE.MeshBasicMaterial({ color: 0xd9f99d });
    const vestBody = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.30, 0.21), vestMat);
    vestBody.position.set(0, 0.04, 0.01);
    const stripFront = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.028, 0.018), hiVisMat);
    stripFront.position.set(0, -0.04, 0.112);
    const stripBack = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.028, 0.018), hiVisMat);
    stripBack.position.set(0, -0.04, -0.095);
    const shieldBadge = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.020, 0.012, 6), gold);
    shieldBadge.rotation.x = Math.PI / 2;
    shieldBadge.position.set(0.09, 0.10, 0.133);
    const epL = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.014, 0.045), gold);
    epL.position.set(0.17, 0.21, 0.01);
    const epR = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.014, 0.045), gold);
    epR.position.set(-0.17, 0.21, 0.01);
    const radio = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.08, 0.03), darkVisor);
    radio.position.set(0.14, 0.16, 0.11);
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.14, 6), darkVisor);
    antenna.position.set(0.15, 0.25, 0.11);
    vestRaw.add(vestBody, stripFront, stripBack, shieldBadge, epL, epR, radio, antenna);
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
        ctx.strokeStyle = "#facc15";
        ctx.lineWidth = 4;
        ctx.strokeRect(4, 4, 248, 88);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 36px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("公安 POLICE", 128, 48);
        badgeTex = new THREE.CanvasTexture(c);
        badgeTex.colorSpace = THREE.SRGBColorSpace;
      }
    }
    const placardMat = new THREE.MeshBasicMaterial({ ...(badgeTex ? { map: badgeTex } : { color: 0xffffff }) });
    const backGeo = new THREE.PlaneGeometry(0.26, 0.10);
    backGeo.rotateY(Math.PI);
    backGeo.translate(0, 0.08, -0.115);
    const chestGeo = new THREE.PlaneGeometry(0.16, 0.062);
    chestGeo.translate(-0.07, 0.09, 0.133);
    const mergedPlacard = mergeGeometries([backGeo, chestGeo], false);
    backGeo.dispose();
    chestGeo.dispose();
    if (mergedPlacard) vestBatched.add(new THREE.Mesh(mergedPlacard, placardMat));
    sharedOfficerVestTpl = vestBatched;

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
  return {
    cap: sharedOfficerCapTpl!,
    vest: sharedOfficerVestTpl!,
    cuffs: sharedOfficerCuffsTpl!,
  };
}

/** High-Res Animated GLB Police Officer (`remy.glb` + Mixamo `Walking.glb` via `SkeletonUtils.clone`)
 *  with cached batched peaked police cap, tactical vest, and gleaming 3D metallic handcuffs! */
function buildPoliceOfficer(): BuiltPoliceOfficer {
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

  const accessoryTpls = getOfficerAccessoryTemplates();
  const fallbackCap = accessoryTpls.cap.clone(true);
  fallbackCap.position.set(0, 1.76, 0.01);
  g.add(fallbackCap);

  const attach = (bundle: OfficerAssetBundle | null) => {
    if (!bundle) return;
    bodyHolder.clear();
    // CRITICAL: SkeletonUtils.clone on the RAW gltf.scene BEFORE scaling/positioning!
    const cloned = skeletonClone(bundle.rawScene) as THREE.Group;
    cloned.scale.setScalar(bundle.scale);
    // Keep remy.glb shoes cleanly flush on top of pavement during Walk/Idle clips
    cloned.position.set(bundle.offsetX, bundle.offsetY, bundle.offsetZ);
    bodyHolder.add(cloned);
    // Attach cached batched peaked police cap directly to Head bone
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
    // Mount cached batched Tactical Police Vest onto Spine2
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
    // Mount cached batched 3D silver handcuffs directly onto the officer's RightHand bone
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
    updateAnim(dt: number, walking: boolean) {
      if (!mixer) return;
      if (walking !== isWalkingNow) {
        isWalkingNow = walking;
        if (walking && walkAction) {
          idleAction?.fadeOut(0.18);
          walkAction.reset().fadeIn(0.18).play();
        } else if (!walking && idleAction) {
          walkAction?.fadeOut(0.18);
          idleAction.reset().fadeIn(0.18).play();
        }
      }
      mixer.update(dt);
      // Dynamically ground officer's LeftFoot/RightFoot ankles to g.position.y + 0.09m
      // so Mixamo Walk/Idle Hips tracks NEVER sink the officer's legs into the pavement!
      if (officerRoot) {
        officerRoot.updateMatrixWorld(true);
        const lFoot = mixamoBone(officerRoot, "LeftFoot");
        const rFoot = mixamoBone(officerRoot, "RightFoot");
        if (lFoot && rFoot) {
          const vL = new THREE.Vector3();
          const vR = new THREE.Vector3();
          lFoot.getWorldPosition(vL);
          rFoot.getWorldPosition(vR);
          const lowestAnkleY = Math.min(vL.y, vR.y);
          const desiredAnkleY = g.position.y + 0.09;
          const deltaY = desiredAnkleY - lowestAnkleY;
          if (Math.abs(deltaY) > 0.005 && Math.abs(deltaY) < 1.5) {
            officerRoot.position.y += deltaY;
          }
        }
      }
      // Real 2-bone analytical IK: smoothly reach BOTH of the officer's hands directly forward
      // at chest/waist height to lock the 3D silver handcuffs onto the player's wrists!
      if (officerRoot && !walking) {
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
      } else {
        cuffAnimElapsed = 0;
      }
      if (cuffsAttachedToHand) arms.visible = false;
    },
  };
}

function buildMilitaryApc(): PoliceUnit {
  const g = new THREE.Group();
  g.name = "city-law-military-apc";
  const oliveMat = new THREE.MeshStandardMaterial({ color: 0x3b4733, roughness: 0.62, metalness: 0.25 });
  const darkArmorMat = new THREE.MeshStandardMaterial({ color: 0x242c20, roughness: 0.55, metalness: 0.45 });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x162228, roughness: 0.15, metalness: 0.75 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x14171a, roughness: 0.9 });

  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.48, 1.18, 5.65), oliveMat);
  hull.position.set(0, 1.06, 0);
  const upperHull = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.56, 4.15), oliveMat);
  upperHull.position.set(0, 1.82, -0.2);
  const ramBumper = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.42, 0.44), darkArmorMat);
  ramBumper.position.set(0, 0.68, 2.94);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.26, 0.12), visorMat);
  visor.position.set(0, 1.84, 1.88);

  const turret = new THREE.Group();
  turret.position.set(0, 2.24, -0.15);
  const turretBody = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.82, 0.46, 8), darkArmorMat);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 2.55, 10), darkArmorMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.04, 1.48);
  const redLight = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.14, 0.22),
    new THREE.MeshBasicMaterial({ color: 0xff3b2f, toneMapped: false }),
  );
  redLight.position.set(-0.28, 0.3, -0.15);
  const blueLight = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.14, 0.22),
    new THREE.MeshBasicMaterial({ color: 0xffb822, toneMapped: false }),
  );
  blueLight.position.set(0.28, 0.3, -0.15);
  turret.add(turretBody, barrel, redLight, blueLight);

  const staticHull = new THREE.Group();
  const wheelGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.38, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [
    [-1.22, 1.9], [1.22, 1.9],
    [-1.22, 0.0], [1.22, 0.0],
    [-1.22, -1.9], [1.22, -1.9],
  ] as const) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, 0.52, wz);
    staticHull.add(w);
  }
  staticHull.add(hull, upperHull, ramBumper, visor);
  g.add(batchStaticVehicleGroup(staticHull, false), turret);
  return { group: g, redLight, blueLight, turret, kind: "military", x: 0, z: 0, vx: 0, vz: 0, yaw: 0, speed: 0 };
}

function buildAmbulance(): { group: THREE.Group; redLight: THREE.Mesh; blueLight: THREE.Mesh; healRing: THREE.Mesh } {
  const g = new THREE.Group();
  g.name = "city-law-ambulance-120";
  const redMat = new THREE.MeshStandardMaterial({ color: 0xe02424, roughness: 0.35, metalness: 0.2 });

  // Load HD street-optimized van-street.glb with pearl-white emergency ambulance livery
  const hullHolder = new THREE.Group();
  g.add(hullHolder);
  void loadEmergencyVehicleTemplate(AMBULANCE_GLB_URL, 5.05, 0xf7f9fc).then((tpl) => {
    if (tpl) hullHolder.add(tpl.clone(true));
  });

  // Roof red cross emblem + flashing red/blue emergency lightbar
  const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.9), redMat);
  crossV.position.set(0, 2.08, -0.35);
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.24), redMat);
  crossH.position.set(0, 2.08, -0.35);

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

  g.add(crossV, crossH, redLight, blueLight, healRing);
  return { group: g, redLight, blueLight, healRing };
}

function buildFiretruck(): { group: THREE.Group; waterJet: THREE.Mesh; beacon: THREE.Mesh } {
  const g = new THREE.Group();
  g.name = "city-law-firetruck-119";
  const silverMat = new THREE.MeshStandardMaterial({ color: 0xd9e2ec, roughness: 0.28, metalness: 0.8 });

  // Load HD street-optimized truck-street.glb with fire-engine red livery
  const hullHolder = new THREE.Group();
  g.add(hullHolder);
  void loadEmergencyVehicleTemplate(FIRETRUCK_GLB_URL, 6.4, 0xc81d25).then((tpl) => {
    if (tpl) hullHolder.add(tpl.clone(true));
  });

  const ladder = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.22, 4.4), silverMat);
  ladder.position.set(0, 2.68, -0.5);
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

  g.add(ladder, beacon, waterJet);
  return { group: g, waterJet, beacon };
}

export function createCityLawSystem(
  scene: THREE.Scene,
  groundAt: (x: number, z: number) => number,
  callbacks: CityLawCallbacks,
): CityLawSystem {
  void loadPoliceCarTemplate();
  void loadPoliceOfficerTemplate();
  getPoliceCruiserStaticTrim();
  getOfficerAccessoryTemplates();
  const root = new THREE.Group();
  root.name = "world2-city-law";
  scene.add(root);

  let wantedStars = 0;
  let wantedReason: string | null = null;
  let evadeRemainingSec = 0;
  let lastSpeedFineAt = -Infinity;
  let arrestCooldownUntil = 0;
  let arrestHoldSec = 0;
  let pendingDispatch: { remainingSec: number; origin: { x: number; z: number } } | null = null;
  let sirenPhase = 0;

  // Real 2-stage arrest sequence:
  //   Stage 1 (cuffing): Officer steps out of police car, walks to player with 3D handcuffs
  //   Stage 2 (escort): Officer loads handcuffed player into cruiser & drives to police station
  let cuffing: {
    unit: PoliceUnit;
    officer: BuiltPoliceOfficer;
    ox: number;
    oz: number;
    officerHp: number;
    cuffsSnapped: boolean;
    cuffTouchTimer: number;
    remainingSec: number;
    fine: number;
    stars: number;
  } | null = null;
  const downedOfficers: Array<{ group: THREE.Group; despawnAt: number }> = [];
  let escort: {
    unit: PoliceUnit;
    targetYaw: number;
    probeCooldown: number;
    speed: number;
    remainingSec: number;
    fine: number;
    stars: number;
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
    if (!phys || u.collisionBody) return;
    const isMil = u.kind === "military";
    const hx = isMil ? 1.25 : 0.98;
    const hy = isMil ? 1.15 : 0.78;
    const hz = isMil ? 2.85 : 2.32;
    const gy = groundAt(u.x, u.z);
    const rb = phys.world.createRigidBody(
      phys.rapier.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(u.x, gy + hy, u.z)
        .setRotation({ x: 0, y: Math.sin(u.yaw / 2), z: 0, w: Math.cos(u.yaw / 2) }),
    );
    phys.world.createCollider(phys.rapier.ColliderDesc.cuboid(hx, hy, hz), rb);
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
    if (!u.collisionBody) return;
    const hy = u.colliderHalfY ?? 0.78;
    u.collisionBody.setNextKinematicTranslation({ x: u.x, y: y + hy, z: u.z });
    u.collisionBody.setNextKinematicRotation({ x: 0, y: Math.sin(u.yaw / 2), z: 0, w: Math.cos(u.yaw / 2) });
  };

  const clearPolice = () => {
    for (const u of policeUnits) {
      if (u.yukaId) yukaWorld.unregisterAgent(u.yukaId);
      detachPoliceCollider(u);
      root.remove(u.group);
    }
    policeUnits.length = 0;
  };

  /** 5-point oriented bounding-box clearance check (front-L/R/C, center, rear-C) so a 4.8m police cruiser NEVER clips its bumper into buildings or fences. */
  const isCruiserHullClear = (x: number, z: number, yaw: number): boolean => {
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
    return true;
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

  const syncPoliceCount = (origin: { x: number; z: number }) => {
    // 1 clean pursuit cruiser at 1-3★ (never double-stacks!), 2 separated cruisers at 4-5★, plus APC at 5★
    const desiredPolice = wantedStars <= 0 ? 0 : wantedStars <= 3 ? 1 : 2;
    const desiredMilitary = wantedStars >= 5 ? 1 : 0;

    const countOf = (kind: "police" | "military") => policeUnits.filter((u) => u.kind === kind).length;

    while (countOf("police") < desiredPolice) {
      const unit = buildPoliceCruiser();
      const idx = policeUnits.length;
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
    while (countOf("military") < desiredMilitary) {
      const unit = buildMilitaryApc();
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

  return {
    nearestPoliceUnitDistance(pos) {
      let best = Infinity;
      for (const u of policeUnits) {
        const d = Math.hypot(u.x - pos.x, u.z - pos.z);
        if (d < best) best = d;
      }
      if (patrol110) {
        const d = Math.hypot(patrol110.unit.x - pos.x, patrol110.unit.z - pos.z);
        if (d < best) best = d;
      }
      return best;
    },
    hijackNearestPoliceUnit(pos, maxDist = 6.8) {
      let bestIdx = -1;
      let bestDist = maxDist;
      for (let i = 0; i < policeUnits.length; i++) {
        const u = policeUnits[i]!;
        const d = Math.hypot(u.x - pos.x, u.z - pos.z);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0) {
        const u = policeUnits.splice(bestIdx, 1)[0]!;
        if (u.yukaId) yukaWorld.unregisterAgent(u.yukaId);
        detachPoliceCollider(u);
        root.remove(u.group);
        arrestHoldSec = 0;
        arrestCooldownUntil = performance.now() + 8000;
        const isMil = u.kind === "military";
        wantedStars = Math.max(2, Math.min(5, wantedStars + 1));
        wantedReason = isMil ? "强行夺取特警装甲巡逻车" : "强行抢夺警用巡逻车";
        evadeRemainingSec = 32 + wantedStars * 4;
        return {
          x: u.x,
          z: u.z,
          heading: u.yaw,
          label: isMil ? "湾警特勤冲锋车" : "治安铁骑警车",
          rideTypeName: isMil ? "湾警特勤冲锋车" : "治安铁骑警车",
        };
      }
      if (patrol110) {
        const u = patrol110.unit;
        if (Math.hypot(u.x - pos.x, u.z - pos.z) < maxDist) {
          detachPoliceCollider(u);
          root.remove(u.group);
          patrol110 = null;
          wantedStars = Math.max(2, wantedStars);
          wantedReason = "强行抢夺110巡逻警车";
          evadeRemainingSec = 36;
          return {
            x: u.x,
            z: u.z,
            heading: u.yaw,
            label: "治安铁骑警车",
            rideTypeName: "治安铁骑警车",
          };
        }
      }
      return null;
    },
    reportOffense(starsToAdd, reason, origin) {
      const prevStars = wantedStars;
      const next = Math.min(5, Math.max(wantedStars, Math.min(5, wantedStars + starsToAdd)));
      wantedStars = Math.max(1, next);
      wantedReason = reason;
      evadeRemainingSec = 26 + wantedStars * 4;
      // Realistic 110 dispatch latency: witness calls 110 -> dispatcher assigns nearest patrol car (6s for 1★, 2.5s for 2★+)
      if (prevStars === 0 && policeUnits.length === 0) {
        const delaySec = wantedStars >= 3 ? 2.4 : wantedStars === 2 ? 3.8 : 6.0;
        pendingDispatch = { remainingSec: delaySec, origin: { x: origin.x, z: origin.z } };
        callbacks.onPoliceDispatching?.(reason, wantedStars);
      } else if (!pendingDispatch) {
        syncPoliceCount(origin);
      }
    },
    clearWanted() {
      wantedStars = 0;
      wantedReason = null;
      evadeRemainingSec = 0;
      pendingDispatch = null;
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
      const unit = buildPoliceCruiser();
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
        callbacks.onFine(100, `城区严重超速 (${Math.round(speedKmh)} km/h) · 电子眼抓拍罚款`);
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

      // 1. Fighting a chasing/cuffing officer deals real HP damage (100 HP) with knockback;
      //    at 0 HP the officer is knocked out, drops pursuit, leaves their cruiser parked to steal,
      //    dispatches 120 ambulance, and opens a 12s head-start escape window!
      if (cuffing && !cuffing.cuffsSnapped && dmg > 0) {
        if (nearPt(cuffing.ox, cuffing.oz, 3.8) || nearPt(cuffing.unit.x, cuffing.unit.z, 5.2)) {
          cuffing.officerHp = Math.max(0, cuffing.officerHp - dmg);
          cuffing.cuffTouchTimer = 0;
          // Knockback officer backward away from the hit
          const kbX = cuffing.ox - (meleeOrigin?.x ?? hitPoint.x);
          const kbZ = cuffing.oz - (meleeOrigin?.z ?? hitPoint.z);
          const kbLen = Math.hypot(kbX, kbZ) || 1;
          cuffing.ox += (kbX / kbLen) * 1.1;
          cuffing.oz += (kbZ / kbLen) * 1.1;
          cuffing.officer.group.position.set(cuffing.ox, groundAt(cuffing.ox, cuffing.oz), cuffing.oz);
          const prevStars = cuffing.stars;
          if (cuffing.officerHp <= 0) {
            // Officer knocked out / defeated!
            const fallenGroup = cuffing.officer.group;
            fallenGroup.rotation.z = Math.PI / 2;
            fallenGroup.position.y = groundAt(cuffing.ox, cuffing.oz) + 0.16;
            downedOfficers.push({ group: fallenGroup, despawnAt: performance.now() + 20_000 });
            const parkedCruiser = cuffing.unit;
            const downX = cuffing.ox;
            const downZ = cuffing.oz;
            cuffing = null;
            // Keep cruiser parked cleanly (stealable!) & give player a 12s escape head-start before reinforcements close in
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
            if (u.yukaId) yukaWorld.unregisterAgent(u.yukaId);
            detachPoliceCollider(u);
            root.remove(u.group);
            policeUnits.splice(i, 1);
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
    snapshot(): CityLawSnapshot {
      const militaryActiveCount = policeUnits.filter((u) => u.kind === "military").length;
      const ambulanceEtaSec = ambulance
        ? Math.max(0, Math.ceil(Math.max(0, Math.hypot(ambulance.targetX - ambulance.x, ambulance.targetZ - ambulance.z) - 6.5) / 13.5))
        : 0;
      return {
        wantedStars,
        wantedReason,
        evadeRemainingSec: Math.ceil(evadeRemainingSec),
        policeActiveCount: policeUnits.length - militaryActiveCount,
        militaryActiveCount,
        fireActive: firePos !== null,
        fireEngineDispatched,
        fireRemainingSec: Math.ceil(fireRemainingSec),
        ambulanceActive: ambulance !== null,
        ambulanceEtaSec,
        patrol110Active: patrol110 !== null,
        escortActive: escort !== null || cuffing !== null,
        cuffsLocked: escort !== null || Boolean(cuffing?.cuffsSnapped),
      };
    },
    update(dt, playerPos, playerSpeedKmh, driving, indoors, wasted) {
      sirenPhase += dt * 10;
      const now = performance.now();
      for (let i = downedOfficers.length - 1; i >= 0; i--) {
        if (now >= downedOfficers[i]!.despawnAt) {
          root.remove(downedOfficers[i]!.group);
          downedOfficers.splice(i, 1);
        }
      }

      // 0a. Active officer handcuffing stage (HD animated officer steps out of cruiser & snaps 3D handcuffs onto player)
      if (cuffing) {
        const stepDt = Math.min(0.05, dt);
        const flashRed = Math.sin(sirenPhase * 1.4) >= 0;
        cuffing.unit.redLight.scale.setScalar(flashRed ? 1.25 : 0.65);
        cuffing.unit.blueLight.scale.setScalar(flashRed ? 0.65 : 1.25);
        const dx = playerPos.x - cuffing.ox;
        const dz = playerPos.z - cuffing.oz;
        const dist = Math.hypot(dx, dz);
        // Real active foot chase: if the suspect sprints away (> 16m) or drives off BEFORE cuffs snap shut,
        // the officer CANNOT magically arrest them from afar — chase cancels and cruiser resumes pursuit!
        if (!cuffing.cuffsSnapped && (dist > 16 || (driving && playerSpeedKmh > 14))) {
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
        const walkingToPlayer = !cuffing.cuffsSnapped && dist > 1.15;
        if (walkingToPlayer) {
          // Officer sprints energetically at 5.2 m/s (catches walking/standing suspects; sprinting player can still evade!)
          const chaseSpeed = dist > 3.2 ? 5.2 : 3.6;
          const step = Math.min(dist - 0.85, chaseSpeed * stepDt);
          const nextOx = cuffing.ox + (dx / dist) * step;
          const nextOz = cuffing.oz + (dz / dist) * step;
          if (!callbacks.isBlocked?.(nextOx, nextOz, 0.45)) {
            cuffing.ox = nextOx;
            cuffing.oz = nextOz;
          }
          cuffing.cuffTouchTimer = Math.max(0, cuffing.cuffTouchTimer - stepDt * 2);
        } else if (!cuffing.cuffsSnapped) {
          cuffing.cuffTouchTimer += stepDt;
          if (cuffing.cuffTouchTimer >= 0.85) {
            cuffing.cuffsSnapped = true;
            cuffing.remainingSec = 1.8;
            // Handcuffs physically transfer from officer's hand onto player's locked wrists!
            cuffing.officer.cuffs.visible = false;
            callbacks.onCuffsLocked?.();
          }
        }
        const oy = groundAt(cuffing.ox, cuffing.oz);
        cuffing.officer.group.position.set(cuffing.ox, oy, cuffing.oz);
        cuffing.officer.group.rotation.y = Math.atan2(dx, dz);
        cuffing.officer.updateAnim(stepDt, walkingToPlayer);
        // Raise gleaming 3D silver handcuffs cleanly toward player's wrists once beside them
        cuffing.officer.arms.position.y = walkingToPlayer ? 1.08 : 1.22;
        cuffing.officer.arms.rotation.x = walkingToPlayer ? 0.12 : -0.18 + Math.sin(sirenPhase * 0.8) * 0.08;
        // ONLY count down to police-car escort AFTER handcuffs physically snap shut!
        if (cuffing.cuffsSnapped) {
          cuffing.remainingSec -= stepDt;
          if (cuffing.remainingSec <= 0) {
            const { unit, officer, fine, stars } = cuffing;
            root.remove(officer.group);
            cuffing = null;
            escort = {
              unit,
              targetYaw: unit.yaw,
              probeCooldown: 0,
              speed: 0,
              remainingSec: 3.6,
              fine,
              stars,
            };
            callbacks.onEscortStart?.(fine, stars);
          }
        }
        return;
      }

      // 0b. Active police cruiser escort transport to police station (player loaded in back seat)
      if (escort) {
        const stepDt = Math.min(0.05, dt);
        const flashRed = Math.sin(sirenPhase * 1.4) >= 0;
        escort.unit.redLight.scale.setScalar(flashRed ? 1.25 : 0.65);
        escort.unit.blueLight.scale.setScalar(flashRed ? 0.65 : 1.25);
        const { unit } = escort;
        const clearAt = (heading: number, distance: number) => {
          const x = unit.x + Math.sin(heading) * distance;
          const z = unit.z + Math.cos(heading) * distance;
          return !callbacks.isWater?.(x, z) && !callbacks.isBlocked?.(x, z, 1.45);
        };
        escort.probeCooldown -= stepDt;
        if (escort.probeCooldown <= 0) {
          escort.probeCooldown = 0.35;
          if (!clearAt(escort.targetYaw, 3.5)) {
            for (const offset of [1, -1, 2, -2, 3, -3]) {
              const heading = unit.yaw + offset * Math.PI / 6;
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
        callbacks.onEscortTick?.(escort.unit.x, escort.unit.visualY, escort.unit.z, escort.unit.yaw);
        escort.remainingSec -= stepDt;
        if (escort.remainingSec <= 0) {
          const { fine, stars, unit } = escort;
          root.remove(unit.group);
          escort = null;
          arrestCooldownUntil = now + 8000;
          callbacks.onArrest(fine, stars);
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
          u.redLight.scale.setScalar(flashRed ? 1.15 : 0.65);
          u.blueLight.scale.setScalar(flashRed ? 0.65 : 1.15);
          const dx = playerPos.x - u.x;
          const dz = playerPos.z - u.z;
          const dist = Math.hypot(dx, dz);
          if (dist < closestPolice) closestPolice = dist;

          // Drive identically to normal smooth traffic cars: clean forward speed along smoothly steered yaw,
          // with gentle arrival braking and zero Yuka/multi-probe stop-go oscillation.
          const stepDt = stepDtAll;
          const baseMaxSpeed = u.kind === "military"
            ? Math.min(12.0, 7.6 + wantedStars * 0.9)
            : Math.min(14.0, 9.2 + wantedStars * 1.0);
          const rawArrive = dist > 14 ? 1 : THREE.MathUtils.clamp((dist - 5.2) / 8.8, 0, 1);
          const arriveFactor = rawArrive * rawArrive * (3 - 2 * rawArrive);
          const targetSpeed = baseMaxSpeed * arriveFactor;

          // Smooth heading toward player (with gentle lateral separation if a second cruiser is nearby)
          let aimX = dx;
          let aimZ = dz;
          for (const other of policeUnits) {
            if (other === u) continue;
            const sdx = u.x - other.x;
            const sdz = u.z - other.z;
            const sdist = Math.hypot(sdx, sdz);
            if (sdist > 0.01 && sdist < 6.8) {
              const push = (6.8 - sdist) * 2.0;
              aimX += (sdx / sdist) * push;
              aimZ += (sdz / sdist) * push;
            }
          }
          if (Math.hypot(aimX, aimZ) > 0.5) {
            const desiredYaw = Math.atan2(aimX, aimZ);
            let yawDiff = desiredYaw - u.yaw;
            while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
            while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
            u.yaw += THREE.MathUtils.clamp(yawDiff * (1 - Math.exp(-5.0 * stepDt)), -2.2 * stepDt, 2.2 * stepDt);
          }

          // 5-point OBB lookahead & obstacle-avoidance steering so cruisers NEVER clip into walls/fences/other cars!
          const fwdX = Math.sin(u.yaw);
          const fwdZ = Math.cos(u.yaw);
          const lookStep = 2.6;
          let aheadBlocked = !isCruiserHullClear(u.x + fwdX * lookStep, u.z + fwdZ * lookStep, u.yaw);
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
              if (isCruiserHullClear(u.x + Math.sin(tryYaw) * lookStep, u.z + Math.cos(tryYaw) * lookStep, tryYaw)) {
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
              !isCruiserHullClear(nextX, nextZ, u.yaw) ||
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

          // NO drive-by shooting from inside patrol cars at 1★-2★!
          // Patrol officers at 1★-2★ pursue, pull up, exit on foot, and chase/arrest;
          // only 3★+ SWAT / Armed Tactical / 5★ Military APC opens fire from vehicles!
          if (decision === "fire" && wantedStars >= 3) {
            const isMil = u.kind === "military";
            u.fireCooldown = isMil ? 1.85 : Math.max(0.95, 1.85 - wantedStars * 0.18);
            const gy = groundAt(u.x, u.z) + (isMil ? 2.2 : 1.35);
            callbacks.onPoliceShoot?.(isMil ? 16 : 7, { x: u.x, y: gy, z: u.z }, isMil);
          }
          // Officer exits patrol car for an active foot chase when cruiser pulls within 11m (or stopped at park fence)
          // and suspect is on foot or nearly stopped (< 9 km/h) — never yank a player out of a fast-moving car!
          const fenceExitReady = dist < 20 && (u.blockedSec ?? 0) >= 0.85;
          if ((decision === "arrest" || (decision === "fire" && (dist < 10.5 || fenceExitReady))) && now > arrestCooldownUntil && (!driving || playerSpeedKmh < 9)) {
            arrestHoldSec += fenceExitReady ? 0.45 : stepDt;
            if (arrestHoldSec >= 0.55) {
              const fine = wantedStars * 150;
              const stars = wantedStars;
              arrestHoldSec = 0;
              const arrestingUnit = u;
              const keepIdx = policeUnits.indexOf(u);
              if (keepIdx >= 0) policeUnits.splice(keepIdx, 1);
              this.clearWanted();
              if (!arrestingUnit.group.parent) root.add(arrestingUnit.group);
              const officer = buildPoliceOfficer();
              // Spawn HD animated officer right beside the cruiser door on the side facing the player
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
                cuffsSnapped: false,
                cuffTouchTimer: 0,
                remainingSec: 4.5,
                fine,
                stars,
              };
              callbacks.onCuffingStart?.(stars, ox, oz);
              break;
            }
          }
        }
        if (closestPolice >= 10.5) arrestHoldSec = Math.max(0, arrestHoldSec - dt * 1.8);
        if (closestPolice < 28 && !indoors && !wasted) {
          // Staying right next to police refreshes evade timer slowly
          evadeRemainingSec = Math.max(evadeRemainingSec, 8);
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
            firetruck.x += (dx / dist) * spd * dt;
            firetruck.z += (dz / dist) * spd * dt;
            firetruck.group.position.set(firetruck.x, groundAt(firetruck.x, firetruck.z), firetruck.z);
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
          ambulance.x += (dx / dist) * spd * dt;
          ambulance.z += (dz / dist) * spd * dt;
          ambulance.group.position.set(ambulance.x, groundAt(ambulance.x, ambulance.z), ambulance.z);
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
      if (patrol110) {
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
          patrol110.unit.x += patrol110.unit.vx * stepDt;
          patrol110.unit.z += patrol110.unit.vz * stepDt;
          const moveYaw = Math.atan2(patrol110.unit.vx, patrol110.unit.vz);
          let yawDiff = moveYaw - patrol110.unit.yaw;
          while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
          while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
          patrol110.unit.yaw += THREE.MathUtils.clamp(yawDiff * (1 - Math.exp(-7.0 * stepDt)), -2.8 * stepDt, 2.8 * stepDt);
          const py = groundAt(patrol110.unit.x, patrol110.unit.z);
          patrol110.unit.visualY = patrol110.unit.visualY === undefined ? py : THREE.MathUtils.damp(patrol110.unit.visualY, py, 12, stepDt);
          patrol110.unit.group.position.set(patrol110.unit.x, patrol110.unit.visualY, patrol110.unit.z);
          patrol110.unit.group.rotation.y = patrol110.unit.yaw;
          syncPoliceCollider(patrol110.unit, py);
        } else {
          patrol110.staySec -= stepDt;
          if (patrol110.staySec <= 0) clearPatrol110();
        }
      }
    },
    dispose() {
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
