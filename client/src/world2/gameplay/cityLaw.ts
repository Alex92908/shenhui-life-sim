// Bay Area Life 2.0 — City Law & Emergency Response System:
//   1. Wanted level (0–5 stars) + 3D Police Cruiser (110) & 4–5★ Military APC (军车) pursuit
//   2. Vehicle/combat fire & smoke + 119 Firetruck dispatch & 3D water-jet extinguishing
//   3. 120 Ambulance dispatch & on-site paramedic rescue (+HP / revive)
//   4. Urban traffic fines (speeding / reckless driving)

import * as THREE from "three";
import { clone as skeletonClone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { createGLTFLoader } from "./modelLoader";
import { applyCyclingLimbIK, mixamoBone } from "./character";
import { YukaPoliceSteeringWorld, createPoliceBehaviorTree, type PoliceBtContext, type PoliceDecision } from "./yukaCityBrain";

const POLICE_CAR_GLB_URL = "./models/vehicles/graphite-sedan-street.glb";
const AMBULANCE_GLB_URL = "./models/vehicles/van-street.glb";
const FIRETRUCK_GLB_URL = "./models/vehicles/truck-street.glb";
let policeCarTemplatePromise: Promise<THREE.Group | null> | null = null;
let policeCarTemplateSync: THREE.Group | null = null;
const emergencyVehicleTemplates = new Map<string, Promise<THREE.Group | null>>();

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
      scene.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        child.castShadow = false;
        child.receiveShadow = true;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        const nextMats = mats.map((m) => {
          const orig = m as THREE.MeshStandardMaterial;
          const name = (orig.name || child.name || "").toLowerCase();
          if (name.includes("glass") || name.includes("window")) {
            return new THREE.MeshStandardMaterial({ color: 0x1a2c3e, roughness: 0.14, metalness: 0.48, transparent: true, opacity: 0.56 });
          }
          if (name.includes("tire") || name.includes("wheel") || name.includes("rubber") || name.includes("chrome") || name.includes("light")) {
            return orig.clone();
          }
          if (orig.color && (orig.color.r * 0.3 + orig.color.g * 0.59 + orig.color.b * 0.11) > 0.14) {
            return new THREE.MeshStandardMaterial({ color: paintHex, roughness: 0.28, metalness: 0.22 });
          }
          return orig.clone();
        });
        child.material = Array.isArray(child.material) ? nextMats : nextMats[0]!;
      });
      root.add(pivot);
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
      // Convert to fast lightweight MeshStandardMaterial (65-85+ FPS) with glossy pearl-white police livery
      scene.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        child.castShadow = false;
        child.receiveShadow = false;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        const nextMats = mats.map((m) => {
          const orig = m as THREE.MeshStandardMaterial;
          const name = (orig.name || child.name || "").toLowerCase();
          if (name.includes("glass") || name.includes("window")) {
            return new THREE.MeshStandardMaterial({
              color: 0x1a2c3e,
              roughness: 0.14,
              metalness: 0.45,
              transparent: true,
              opacity: 0.52,
            });
          }
          if (name === "paint" || (!name.includes("tire") && !name.includes("wheel") && !name.includes("light") && orig.color && (orig.color.r * 0.3 + orig.color.g * 0.59 + orig.color.b * 0.11) > 0.12 && (orig.color.r * 0.3 + orig.color.g * 0.59 + orig.color.b * 0.11) < 0.72)) {
            return new THREE.MeshStandardMaterial({
              color: 0xf4f7fc,
              roughness: 0.22,
              metalness: 0.32,
            });
          }
          const cloned = orig.clone();
          if ("clearcoat" in cloned) (cloned as THREE.MeshPhysicalMaterial).clearcoat = 0;
          return cloned;
        });
        child.material = Array.isArray(child.material) ? nextMats : nextMats[0]!;
      });
      root.add(pivot);
      policeCarTemplateSync = root;
      return root;
    })
    .catch(() => null);
  return policeCarTemplatePromise;
}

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
  isWater?: (x: number, z: number) => boolean;
  isBlocked?: (x: number, z: number, radius?: number) => boolean;
  nearestRoadPoint?: (x: number, z: number) => { x: number; z: number } | null;
}

export interface CityLawSystem {
  reportOffense(starsToAdd: number, reason: string, origin: { x: number; z: number }): void;
  clearWanted(): void;
  igniteFire(pos: { x: number; y?: number; z: number }): void;
  dispatchFiretruck(fallbackPos?: { x: number; z: number }): boolean;
  dispatchAmbulance(pos: { x: number; z: number }): boolean;
  dispatchPolicePatrol(pos: { x: number; z: number }): void;
  triggerMilitaryAlert(pos: { x: number; z: number }): void;
  checkSpeeding(speedKmh: number, pos: { x: number; z: number }): void;
  /** Resist arrest / shoot police officer or cruiser: breaks active cuffing & escalates wanted stars! */
  resistArrest(hitPoint: { x: number; z: number }, damage: number): { hit: boolean; brokeCuffing: boolean; newStars: number };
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
  probeCooldown?: number;
  blockedSec?: number;
  fireCooldown?: number;
  yukaId?: string;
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

  // Sleek aerodynamic roof LED police lightbar (mounted cleanly atop sedan roof y=1.46)
  const barMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25, metalness: 0.78 });
  const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.06, 0.24), barMat);
  barBase.position.set(0, 1.46, -0.08);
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

  // Crisp high-res "公安 POLICE · 110" livery stripes on both flanks & front hood (shared cached material)
  const decalMat = getPoliceDecalMat();
  const leftStripe = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 0.34), decalMat);
  leftStripe.rotation.y = Math.PI / 2;
  leftStripe.position.set(0.99, 0.72, 0.05);
  const rightStripe = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 0.34), decalMat);
  rightStripe.rotation.y = -Math.PI / 2;
  rightStripe.position.set(-0.99, 0.72, 0.05);
  const hoodDecal = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.28), decalMat);
  hoodDecal.rotation.x = -Math.PI / 2 + 0.14;
  hoodDecal.position.set(0, 0.94, 1.56);

  // Twin bright white LED headlights on front nose (+Z) so forward direction is unmistakable
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc, toneMapped: false });
  const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.08), hlMat);
  hlL.position.set(0.66, 0.68, 2.28);
  const hlR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.08), hlMat);
  hlR.position.set(-0.66, 0.68, 2.28);

  // Seated police crew inside the cruiser cabin (driver + front passenger + rear seat escort)
  // so the patrol car visibly has uniformed officers sitting inside through the windshield & windows!
  const makeCabinOfficer = (x: number, z: number, withCap = true) => {
    const o = new THREE.Group();
    const navy = new THREE.MeshStandardMaterial({ color: 0x102545, roughness: 0.55 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xefc6a2, roughness: 0.65 });
    const hair = new THREE.MeshStandardMaterial({ color: 0x1a1614, roughness: 0.8 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.25, metalness: 0.85 });
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 0.22), navy);
    torso.position.set(0, 0.82, 0);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.08, 10), skin);
    neck.position.set(0, 1.06, 0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 12), skin);
    head.position.set(0, 1.18, 0);
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.108, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
    hairCap.position.set(0, 1.19, -0.01);
    o.add(torso, neck, head, hairCap);
    if (withCap) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.108, 0.06, 14), navy);
      cap.position.set(0, 1.28, 0);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.016, 0.10), new THREE.MeshStandardMaterial({ color: 0x0b1018, roughness: 0.3 }));
      visor.position.set(0, 1.25, 0.09);
      const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.012, 10), gold);
      badge.rotation.x = Math.PI / 2;
      badge.position.set(0, 1.28, 0.115);
      o.add(cap, visor, badge);
    }
    o.position.set(x, 0, z);
    return o;
  };
  const driverCabin = makeCabinOfficer(0.42, 0.12, true);
  driverCabin.name = "police-cabin-driver";
  const partnerCabin = makeCabinOfficer(-0.42, 0.12, true);
  const rearOfficerL = makeCabinOfficer(0.40, -0.78, true);
  const rearOfficerR = makeCabinOfficer(-0.40, -0.78, true);

  g.add(barBase, redLight, blueLight, leftStripe, rightStripe, hoodDecal, hlL, hlR, driverCabin, partnerCabin, rearOfficerL, rearOfficerR);
  return { group: g, redLight, blueLight, kind: "police", x: 0, z: 0, vx: 0, vz: 0, yaw: 0, speed: 0 };
}

const POLICE_OFFICER_GLB_URL = "./models/characters/remy.glb";
const POLICE_WALK_ANIM_URL = "./models/characters/anims/Walking.glb";
const POLICE_IDLE_ANIM_URL = "./models/characters/anims/Standing_Idle.glb";

interface OfficerAssetBundle {
  rawScene: THREE.Group;
  walkClip: THREE.AnimationClip | null;
  idleClip: THREE.AnimationClip | null;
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
      // Keep raw unmodified gltf.scene so SkeletonUtils.clone() preserves exact SkinnedMesh bind matrices!
      const bundle: OfficerAssetBundle = {
        rawScene: gltf.scene,
        walkClip: walkGltf?.animations?.[0] ?? null,
        idleClip: idleGltf?.animations?.[0] ?? null,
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

/** High-Res Animated GLB Police Officer (`hero_exec.glb` + Mixamo `Walking.glb` via `SkeletonUtils.clone`)
 *  with peaked police cap, gold badge, and gleaming 3D metallic handcuffs! */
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

  const navy = new THREE.MeshStandardMaterial({ color: 0x102545, roughness: 0.48, metalness: 0.18 });
  const darkVisor = new THREE.MeshStandardMaterial({ color: 0x0b1018, roughness: 0.28, metalness: 0.45 });
  const silver = new THREE.MeshStandardMaterial({ color: 0xe6eef8, roughness: 0.14, metalness: 0.94 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.22, metalness: 0.88 });

  const makeCap = () => {
    const cap = new THREE.Group();
    const capCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.115, 0.075, 18), navy);
    capCrown.position.set(0, 0.04, 0);
    const capBand = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.118, 0.022, 18), gold);
    capBand.position.set(0, 0.008, 0);
    const capVisor = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.018, 0.12), darkVisor);
    capVisor.position.set(0, 0.0, 0.10);
    const capEmblem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.016, 12), gold);
    capEmblem.rotation.x = Math.PI / 2;
    capEmblem.position.set(0, 0.042, 0.125);
    cap.add(capCrown, capBand, capVisor, capEmblem);
    return cap;
  };

  const fallbackCap = makeCap();
  fallbackCap.position.set(0, 1.76, 0.01);
  g.add(fallbackCap);

  const attach = (bundle: OfficerAssetBundle | null) => {
    if (!bundle) return;
    bodyHolder.clear();
    // CRITICAL: SkeletonUtils.clone on the RAW gltf.scene BEFORE scaling/positioning!
    const cloned = skeletonClone(bundle.rawScene) as THREE.Group;
    cloned.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(cloned);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const scale = 1.84 / Math.max(0.5, size.y);
    cloned.scale.setScalar(scale);
    // Keep remy.glb shoes cleanly flush on top of pavement during Walk/Idle clips
    cloned.position.set(-center.x * scale, -box.min.y * scale + 0.14, -center.z * scale);
    // Force 100% solid opaque rendering (fixes any transparent/ghost SkinnedMesh materials!)
    cloned.traverse((n) => {
      if (!(n instanceof THREE.Mesh)) return;
      n.frustumCulled = false;
      n.castShadow = false;
      n.receiveShadow = false;
      const mats = Array.isArray(n.material) ? n.material : [n.material];
      const nextMats = mats.map((m) => {
        const clonedMat = m.clone() as THREE.MeshStandardMaterial;
        const name = (clonedMat.name || n.name || "").toLowerCase();
        if (!name.includes("lash") && !name.includes("glass")) {
          clonedMat.transparent = false;
          clonedMat.opacity = 1.0;
          clonedMat.depthWrite = true;
        }
        if ("color" in clonedMat && /(outfit|top|shirt|jacket|coat|suit|pants|bottom|trouser|cloth)/i.test(name)) {
          clonedMat.color.setHex(0x162b4d);
          clonedMat.roughness = 0.56;
        }
        clonedMat.needsUpdate = true;
        return clonedMat;
      });
      n.material = Array.isArray(n.material) ? nextMats : nextMats[0]!;
    });
    bodyHolder.add(cloned);
    // Attach peaked police cap directly to Head bone if present so it moves with walking animation
    const headBone = mixamoBone(cloned, "Head");
    if (headBone) {
      fallbackCap.visible = false;
      const headCap = makeCap();
      headBone.updateWorldMatrix(true, false);
      const ws = new THREE.Vector3();
      headBone.getWorldScale(ws);
      const inv = 1 / Math.max(0.01, (ws.x + ws.y + ws.z) / 3);
      headCap.scale.setScalar(inv);
      headCap.position.set(0, 0.15 * inv, 0.01 * inv);
      headBone.add(headCap);
    }
    // Mount HD Tactical Police Vest ("公安 POLICE" chest/back patch + gold epaulets + badge + radio) onto Spine2
    const spine2 = mixamoBone(cloned, "Spine2");
    if (spine2) {
      spine2.updateWorldMatrix(true, false);
      const ws = new THREE.Vector3();
      spine2.getWorldScale(ws);
      const inv = 1 / Math.max(0.01, (ws.x + ws.y + ws.z) / 3);
      const vestGrp = new THREE.Group();
      vestGrp.scale.setScalar(inv);
      const vestMat = new THREE.MeshStandardMaterial({ color: 0x0d1f3c, roughness: 0.48, metalness: 0.22 });
      const hiVisMat = new THREE.MeshBasicMaterial({ color: 0xd9f99d });
      const vestBody = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.30, 0.21), vestMat);
      vestBody.position.set(0, 0.04, 0.01);
      // Reflective neon-lime police strips across chest & back
      const stripFront = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.028, 0.018), hiVisMat);
      stripFront.position.set(0, -0.04, 0.112);
      const stripBack = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.028, 0.018), hiVisMat);
      stripBack.position.set(0, -0.04, -0.095);
      // Crisp "公安 POLICE" chest & back placards
      const badgeTex = (() => {
        if (typeof document === "undefined") return null;
        const c = document.createElement("canvas");
        c.width = 256;
        c.height = 96;
        const ctx = c.getContext("2d");
        if (!ctx) return null;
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
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        return t;
      })();
      const placardMat = new THREE.MeshBasicMaterial({ ...(badgeTex ? { map: badgeTex } : { color: 0xffffff }) });
      const backPatch = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.10), placardMat);
      backPatch.rotation.y = Math.PI;
      backPatch.position.set(0, 0.08, -0.115);
      const chestPatch = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.062), placardMat);
      chestPatch.position.set(-0.07, 0.09, 0.133);
      // Gold metallic chest shield badge + twin shoulder epaulets + tactical shoulder radio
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
      vestGrp.add(vestBody, stripFront, stripBack, backPatch, chestPatch, shieldBadge, epL, epR, radio, antenna);
      spine2.add(vestGrp);
    }
    mixer = new THREE.AnimationMixer(cloned);
    officerRoot = cloned;
    // Mount 3D silver handcuffs directly onto the officer's RightHand bone so they NEVER float in mid-air!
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
  // Gleaming 3D metallic handcuffs (declared BEFORE attach() so RightHand mount never hits TDZ!)
  const arms = new THREE.Group();
  arms.position.set(0, 1.18, 0.14);
  const cuffs = new THREE.Group();
  cuffs.position.set(0, 0.02, 0.36);
  for (const sx of [-0.078, 0.078]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.015, 12, 20), silver);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(sx, 0, 0);
    cuffs.add(ring);
  }
  const chain = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.016, 0.016), silver);
  cuffs.add(chain);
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
  hull.castShadow = true;
  const upperHull = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.56, 4.15), oliveMat);
  upperHull.position.set(0, 1.82, -0.2);
  upperHull.castShadow = true;
  const ramBumper = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.42, 0.44), darkArmorMat);
  ramBumper.position.set(0, 0.68, 2.94);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.26, 0.12), visorMat);
  visor.position.set(0, 1.84, 1.88);

  const turret = new THREE.Group();
  turret.position.set(0, 2.24, -0.15);
  const turretBody = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.82, 0.46, 8), darkArmorMat);
  turretBody.castShadow = true;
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

  const wheelGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.38, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [
    [-1.22, 1.9], [1.22, 1.9],
    [-1.22, 0.0], [1.22, 0.0],
    [-1.22, -1.9], [1.22, -1.9],
  ] as const) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, 0.52, wz);
    g.add(w);
  }
  g.add(hull, upperHull, ramBumper, visor, turret);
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
  const root = new THREE.Group();
  root.name = "world2-city-law";
  scene.add(root);

  let wantedStars = 0;
  let wantedReason: string | null = null;
  let evadeRemainingSec = 0;
  let lastSpeedFineAt = -Infinity;
  let arrestCooldownUntil = 0;
  let arrestHoldSec = 0;
  let sirenPhase = 0;

  // Real 2-stage arrest sequence:
  //   Stage 1 (cuffing): Officer steps out of police car, walks to player with 3D handcuffs
  //   Stage 2 (escort): Officer loads handcuffed player into cruiser & drives to police station
  let cuffing: {
    unit: PoliceUnit;
    officer: BuiltPoliceOfficer;
    ox: number;
    oz: number;
    cuffsSnapped: boolean;
    cuffTouchTimer: number;
    remainingSec: number;
    fine: number;
    stars: number;
  } | null = null;
  let escort: {
    unit: PoliceUnit;
    dirX: number;
    dirZ: number;
    remainingSec: number;
    fine: number;
    stars: number;
  } | null = null;

  const policeUnits: PoliceUnit[] = [];
  const yukaWorld = new YukaPoliceSteeringWorld();
  let nextYukaId = 1;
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

  const clearPolice = () => {
    for (const u of policeUnits) {
      if (u.yukaId) yukaWorld.unregisterAgent(u.yukaId);
      root.remove(u.group);
    }
    policeUnits.length = 0;
  };

  const findDrySpawn = (origin: { x: number; z: number }, dist: number, baseAngle: number): { x: number; z: number } => {
    const inWater = callbacks.isWater;
    const blocked = callbacks.isBlocked;
    const farFromOtherPolice = (x: number, z: number) =>
      policeUnits.every((other) => Math.hypot(other.x - x, other.z - z) >= 18);
    const isClear = (x: number, z: number) =>
      (!inWater || !inWater(x, z)) && (!blocked || !blocked(x, z, 2.2)) && farFromOtherPolice(x, z);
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
      policeUnits.push(unit);
    }
    for (let i = policeUnits.length - 1; i >= 0; i--) {
      const u = policeUnits[i]!;
      if ((u.kind === "police" && countOf("police") > desiredPolice) || (u.kind === "military" && countOf("military") > desiredMilitary)) {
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
    reportOffense(starsToAdd, reason, origin) {
      const next = Math.min(5, Math.max(wantedStars, Math.min(5, wantedStars + starsToAdd)));
      wantedStars = Math.max(1, next);
      wantedReason = reason;
      evadeRemainingSec = 26 + wantedStars * 4;
      syncPoliceCount(origin);
    },
    clearWanted() {
      wantedStars = 0;
      wantedReason = null;
      evadeRemainingSec = 0;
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
    dispatchAmbulance(pos) {
      if (ambulance) {
        ambulance.targetX = pos.x;
        ambulance.targetZ = pos.z;
        ambulance.healed = false;
        ambulance.staySec = 9;
        return true;
      }
      const built = buildAmbulance();
      const angle = Math.random() * Math.PI * 2;
      const ax = pos.x + Math.cos(angle) * 36;
      const az = pos.z + Math.sin(angle) * 36;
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
        staySec: 9,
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
      unit.x = pos.x + Math.cos(angle) * 38;
      unit.z = pos.z + Math.sin(angle) * 38;
      unit.group.position.set(unit.x, groundAt(unit.x, unit.z), unit.z);
      root.add(unit.group);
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
      if (speedKmh > 78 && now - lastSpeedFineAt > 18_000) {
        lastSpeedFineAt = now;
        callbacks.onFine(100, `城区严重超速 (${Math.round(speedKmh)} km/h) · 电子眼抓拍罚款`);
        if (wantedStars < 1) {
          this.reportOffense(1, "城区超速逃逸", pos);
        }
      }
    },
    resistArrest(hitPoint, damage) {
      // 1. If an officer is walking up to cuff the player (before cuffs snap shut), fighting back breaks arrest!
      if (cuffing && !cuffing.cuffsSnapped && damage > 0) {
        const dOfficer = Math.hypot(hitPoint.x - cuffing.ox, hitPoint.z - cuffing.oz);
        const dUnit = Math.hypot(hitPoint.x - cuffing.unit.x, hitPoint.z - cuffing.unit.z);
        if (dOfficer < 5.5 || dUnit < 6.5) {
          const prevStars = cuffing.stars;
          const unit = cuffing.unit;
          root.remove(cuffing.officer.group);
          cuffing = null;
          arrestCooldownUntil = performance.now() + 5500;
          // Push cruiser back into active pursuit & escalate wanted stars (up to 5★ Military APC!)
          policeUnits.push(unit);
          wantedStars = Math.min(5, Math.max(2, prevStars + 1));
          wantedReason = wantedStars >= 5 ? "5★ 暴力袭警 · 军用装甲车全城戒严" : "暴力袭警抗法 · 特警增援追捕";
          evadeRemainingSec = 32 + wantedStars * 5;
          syncPoliceCount(hitPoint);
          return { hit: true, brokeCuffing: true, newStars: wantedStars };
        }
      }
      // 2. Shooting/hitting a pursuing police cruiser escalates wanted level & sparks recoil
      for (const u of policeUnits) {
        if (Math.hypot(hitPoint.x - u.x, hitPoint.z - u.z) < 5.5) {
          u.vx *= 0.4;
          u.vz *= 0.4;
          if (wantedStars < 5) {
            wantedStars = Math.min(5, Math.max(2, wantedStars + 1));
            wantedReason = wantedStars >= 5 ? "5★ 暴力袭警 · 军用装甲车全城戒严" : "开火袭警 · 警力升级追捕";
            evadeRemainingSec = 30 + wantedStars * 5;
            syncPoliceCount(hitPoint);
          }
          return { hit: true, brokeCuffing: false, newStars: wantedStars };
        }
      }
      return { hit: false, brokeCuffing: false, newStars: wantedStars };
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

      // 0a. Active officer handcuffing stage (HD animated officer steps out of cruiser & snaps 3D handcuffs onto player)
      if (cuffing) {
        const stepDt = Math.min(0.05, dt);
        const flashRed = Math.sin(sirenPhase * 1.4) >= 0;
        cuffing.unit.redLight.scale.setScalar(flashRed ? 1.25 : 0.65);
        cuffing.unit.blueLight.scale.setScalar(flashRed ? 0.65 : 1.25);
        const dx = playerPos.x - cuffing.ox;
        const dz = playerPos.z - cuffing.oz;
        const dist = Math.hypot(dx, dz);
        const walkingToPlayer = dist > 0.64;
        if (walkingToPlayer) {
          const step = Math.min(dist - 0.60, 3.0 * stepDt);
          cuffing.ox += (dx / dist) * step;
          cuffing.oz += (dz / dist) * step;
        } else if (!cuffing.cuffsSnapped) {
          cuffing.cuffTouchTimer += stepDt;
          if (cuffing.cuffTouchTimer >= 0.55) {
            cuffing.cuffsSnapped = true;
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
        cuffing.remainingSec -= stepDt;
        if (cuffing.remainingSec <= 0) {
          const { unit, officer, fine, stars } = cuffing;
          root.remove(officer.group);
          cuffing = null;
          // Pick a dry-land departure direction away from water
          let bestHeading = unit.yaw + Math.PI * 0.35;
          if (callbacks.isWater) {
            for (let k = 0; k < 12; k++) {
              const cand = unit.yaw + k * (Math.PI / 6);
              const tx = unit.x + Math.sin(cand) * 28;
              const tz = unit.z + Math.cos(cand) * 28;
              if (!callbacks.isWater(tx, tz)) { bestHeading = cand; break; }
            }
          }
          unit.yaw = bestHeading;
          unit.group.rotation.y = bestHeading;
          escort = {
            unit,
            dirX: Math.sin(bestHeading),
            dirZ: Math.cos(bestHeading),
            remainingSec: 3.6,
            fine,
            stars,
          };
          callbacks.onEscortStart?.(fine, stars);
        }
        return;
      }

      // 0b. Active police cruiser escort transport to police station (player loaded in back seat)
      if (escort) {
        const flashRed = Math.sin(sirenPhase * 1.4) >= 0;
        escort.unit.redLight.scale.setScalar(flashRed ? 1.25 : 0.65);
        escort.unit.blueLight.scale.setScalar(flashRed ? 0.65 : 1.25);
        const speed = escort.remainingSec > 0.7 ? 14.2 : 14.2 * (escort.remainingSec / 0.7);
        const nextX = escort.unit.x + escort.dirX * speed * dt;
        const nextZ = escort.unit.z + escort.dirZ * speed * dt;
        if (callbacks.isWater && callbacks.isWater(nextX, nextZ)) {
          // Turn inland smoothly instead of driving into the sea
          const turned = escort.unit.yaw + Math.PI * 0.45;
          escort.unit.yaw = turned;
          escort.dirX = Math.sin(turned);
          escort.dirZ = Math.cos(turned);
        } else {
          escort.unit.x = nextX;
          escort.unit.z = nextZ;
        }
        const gy = groundAt(escort.unit.x, escort.unit.z);
        escort.unit.group.position.set(escort.unit.x, gy, escort.unit.z);
        escort.unit.group.rotation.y = escort.unit.yaw;
        callbacks.onEscortTick?.(escort.unit.x, gy, escort.unit.z, escort.unit.yaw);
        escort.remainingSec -= dt;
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
        if (wasted || indoors) {
          evadeRemainingSec -= dt * 2.2;
        } else {
          evadeRemainingSec -= dt;
        }
        const flashRed = Math.sin(sirenPhase) >= 0;
        let closestPolice = Infinity;
        // Sync active police cruisers with Yuka autonomous steering world (Arrive + Separation)
        const stepDtAll = Math.min(0.05, dt);
        for (const u of policeUnits) {
          if (!u.yukaId) u.yukaId = `pol_${nextYukaId++}`;
          const maxSpd = u.kind === "military"
            ? Math.min(12.2, 7.6 + wantedStars * 0.9)
            : Math.min(14.5, 9.2 + wantedStars * 1.1);
          const ag = yukaWorld.registerAgent(u.yukaId, u.x, u.z, maxSpd);
          ag.vehicle.maxSpeed = maxSpd;
          ag.vehicle.position.set(u.x, 0, u.z);
          ag.vehicle.velocity.set(u.vx, 0, u.vz);
        }
        yukaWorld.step(stepDtAll, playerPos);

        for (const u of policeUnits) {
          u.redLight.scale.setScalar(flashRed ? 1.15 : 0.65);
          u.blueLight.scale.setScalar(flashRed ? 0.65 : 1.15);
          const dx = playerPos.x - u.x;
          const dz = playerPos.z - u.z;
          const dist = Math.hypot(dx, dz);
          if (dist < closestPolice) closestPolice = dist;
          // Yuka autonomous steering vector blended with smooth arrival & obstacle feeler
          const stepDt = stepDtAll;
          const dirX = dist > 1e-4 ? dx / dist : 0;
          const dirZ = dist > 1e-4 ? dz / dist : 1;
          const baseMaxSpeed = u.kind === "military"
            ? Math.min(12.2, 7.6 + wantedStars * 0.9)
            : Math.min(14.5, 9.2 + wantedStars * 1.1);
          // Smoothly brake from 13m down to a clean 4.2m stop beside the player
          const rawArrive = dist > 13 ? 1 : THREE.MathUtils.clamp((dist - 4.2) / 8.8, 0, 1);
          const arriveFactor = rawArrive * rawArrive * (3 - 2 * rawArrive); // smoothstep
          const yukaAgent = u.yukaId ? yukaWorld.agents.get(u.yukaId) : undefined;
          let desiredVx = yukaAgent ? yukaAgent.vehicle.velocity.x * arriveFactor : dirX * baseMaxSpeed * arriveFactor;
          let desiredVz = yukaAgent ? yukaAgent.vehicle.velocity.z * arriveFactor : dirZ * baseMaxSpeed * arriveFactor;

          // Throttled 3-ray obstacle & shoreline feeler (every 0.12s — zero per-frame hitching/stuttering!)
          u.probeCooldown = (u.probeCooldown ?? 0) - stepDt;
          if (u.probeCooldown <= 0 && arriveFactor > 0.02) {
            u.probeCooldown = 0.12;
            const isHaz = (px: number, pz: number) =>
              Boolean(callbacks.isWater?.(px, pz)) || Boolean(callbacks.isBlocked?.(px, pz, 1.8));
            const probeX = u.x + dirX * 4.2;
            const probeZ = u.z + dirZ * 4.2;
            if (isHaz(probeX, probeZ)) {
              const leftX = -dirZ;
              const leftZ = dirX;
              const rightX = dirZ;
              const rightZ = -dirX;
              const leftClear = !isHaz(u.x + (dirX * 0.5 + leftX * 0.86) * 4.5, u.z + (dirZ * 0.5 + leftZ * 0.86) * 4.5);
              const rightClear = !isHaz(u.x + (dirX * 0.5 + rightX * 0.86) * 4.5, u.z + (dirZ * 0.5 + rightZ * 0.86) * 4.5);
              u.steerAvoidBias = leftClear ? 1 : rightClear ? -1 : 0;
            } else {
              u.steerAvoidBias = 0;
            }
          }
          if (u.steerAvoidBias) {
            const sideX = -dirZ * u.steerAvoidBias;
            const sideZ = dirX * u.steerAvoidBias;
            desiredVx = (dirX * 0.35 + sideX * 0.94) * baseMaxSpeed * arriveFactor * 0.72;
            desiredVz = (dirZ * 0.35 + sideZ * 0.94) * baseMaxSpeed * arriveFactor * 0.72;
          }

          // Car-to-car separation repulsion so multiple police units NEVER overlap or stack!
          for (const other of policeUnits) {
            if (other === u) continue;
            const sdx = u.x - other.x;
            const sdz = u.z - other.z;
            const sdist = Math.hypot(sdx, sdz);
            if (sdist > 0.01 && sdist < 6.8) {
              const push = (6.8 - sdist) * 2.2;
              desiredVx += (sdx / sdist) * push;
              desiredVz += (sdz / sdist) * push;
            }
          }

          const velAlpha = 1 - Math.exp(-5.0 * stepDt);
          u.vx += (desiredVx - u.vx) * velAlpha;
          u.vz += (desiredVz - u.vz) * velAlpha;
          u.speed = Math.hypot(u.vx, u.vz);
          if (u.speed > 0.08) {
            const nextX = u.x + u.vx * stepDt;
            const nextZ = u.z + u.vz * stepDt;
            const hitObstacle = Boolean(callbacks.isWater?.(nextX, nextZ)) || Boolean(callbacks.isBlocked?.(nextX, nextZ, 1.5));
            if (!hitObstacle) {
              u.x = nextX;
              u.z = nextZ;
              u.blockedSec = Math.max(0, (u.blockedSec ?? 0) - stepDt * 2);
            } else {
              // Realistic barrier/curb bump deceleration; if blocked by a park fence near player, officer exits on foot!
              u.vx *= 0.35;
              u.vz *= 0.35;
              u.blockedSec = (u.blockedSec ?? 0) + stepDt;
            }
            const moveYaw = Math.atan2(u.vx, u.vz);
            let yawDiff = moveYaw - u.yaw;
            while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
            while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
            u.yaw += yawDiff * (1 - Math.exp(-6.5 * stepDt));
          }
          u.group.position.set(u.x, groundAt(u.x, u.z), u.z);
          u.group.rotation.y = u.yaw;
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

          if (decision === "fire") {
            const isMil = u.kind === "military";
            u.fireCooldown = isMil ? 1.85 : Math.max(0.95, 1.85 - wantedStars * 0.18);
            const gy = groundAt(u.x, u.z) + (isMil ? 2.2 : 1.35);
            callbacks.onPoliceShoot?.(isMil ? 16 : 7, { x: u.x, y: gy, z: u.z }, isMil);
          }
          // Arrest when behavior tree decides "arrest" (cruiser closes within 9.5m OR stopped at park fence within 22m)
          const fenceExitReady = dist < 22 && (u.blockedSec ?? 0) >= 0.85;
          if ((decision === "arrest" || (decision === "fire" && (dist < 9.5 || fenceExitReady))) && now > arrestCooldownUntil && (!driving || playerSpeedKmh < 18)) {
            arrestHoldSec += fenceExitReady ? 0.5 : stepDt;
            if (arrestHoldSec >= 0.45) {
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
            callbacks.onAmbulanceHealed?.(55);
          }
          ambulance.staySec -= dt;
          if (ambulance.staySec <= 0) clearAmbulance();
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
          patrol110.unit.yaw = Math.atan2(patrol110.unit.vx, patrol110.unit.vz);
          patrol110.unit.group.position.set(patrol110.unit.x, groundAt(patrol110.unit.x, patrol110.unit.z), patrol110.unit.z);
          patrol110.unit.group.rotation.y = patrol110.unit.yaw;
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
