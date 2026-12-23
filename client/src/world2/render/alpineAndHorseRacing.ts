import * as THREE from "three";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { createGLTFLoader } from "../gameplay/modelLoader";
import { playHoofbeat } from "../audio/gameFeelAudio";
import type { Vec3Like } from "../gameplay/character";

export type AlpineHorseMode =
  | "none"
  | "horse_ride"
  | "horse_race"
  | "alpine_glide_race"
  | "wingsuit_race"
  | "wingsuit_free"
  | "skydive_plane"
  | "skydive_wingsuit";

export interface AlpineHorseSnapshot {
  mode: AlpineHorseMode;
  speedKmh: number;
  altitudeM: number;
  stamina: number; // 0-100 for horse
  ringIndex: number;
  totalRings: number;
  rank: number; // 1-4
  elapsedSec: number;
  finished: boolean;
  rewardEarned: number;
  parachuteDeployed: boolean;
  inPlane: boolean;
  dropzoneDistM: number;
  hint: string;
}

const REAL_HORSE_URL = "./models/world/animals/bay-horse-street.glb";
const REAL_WINGSUIT_URL = "./models/world/wingsuit-pro.glb?v=3";
const REAL_PARACHUTE_URL = "./models/world/parachute-canopy-pro.glb?v=1";
const REAL_SKYDIVE_PLANE_URL = "./models/world/skydive-plane.glb?v=1";

interface AnimatedHorseInstance {
  root: THREE.Group;
  seat: THREE.Object3D;
  leftRein: THREE.Object3D;
  rightRein: THREE.Object3D;
  leftStirrup: THREE.Object3D;
  rightStirrup: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  clips: {
    idle?: THREE.AnimationAction;
    walk?: THREE.AnimationAction;
    trot?: THREE.AnimationAction;
    gallop?: THREE.AnimationAction;
  };
  activeClip: "idle" | "walk" | "trot" | "gallop";
  coatHex: number;
  saddleHex: number;
}

let horseGltfPromise: Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] } | null> | null = null;
function loadRealHorseGltf(): Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] } | null> {
  if (!horseGltfPromise) {
    horseGltfPromise = createGLTFLoader()
      .loadAsync(REAL_HORSE_URL)
      .then((gltf) => ({ scene: gltf.scene, animations: gltf.animations }))
      .catch(() => null);
  }
  return horseGltfPromise;
}

function attachRealHorseModel(
  inst: AnimatedHorseInstance,
  tpl: { scene: THREE.Group; animations: THREE.AnimationClip[] },
): void {
  const cloned = SkeletonUtils.clone(tpl.scene) as THREE.Group;
  // Normalize horse height to ~1.72m at ears & face +Z
  const rawBox = new THREE.Box3().setFromObject(cloned);
  const rawSize = rawBox.getSize(new THREE.Vector3());
  if (rawSize.x > rawSize.z * 1.15) cloned.rotation.y = Math.PI / 2;
  const scale = 1.72 / Math.max(0.2, rawSize.y);
  cloned.scale.setScalar(scale);
  const fitted = new THREE.Box3().setFromObject(cloned);
  const center = fitted.getCenter(new THREE.Vector3());
  cloned.position.set(-center.x, -fitted.min.y, -center.z);

  // Subtle coat tinting per thoroughbred (preserving realistic fur PBR texture & shading)
  const coatColor = new THREE.Color(inst.coatHex);
  cloned.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const nextMats = mats.map((m) => {
      if (!(m instanceof THREE.MeshStandardMaterial)) return m;
      const c = m.clone();
      c.color.copy(coatColor);
      c.roughness = Math.min(0.68, Math.max(0.36, c.roughness));
      return c;
    });
    obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0]!;
  });

  // Real equestrian tack set fitted to the normalized 1.72m thoroughbred's anatomical back (top y ≈ 1.24m, z ≈ -0.22m behind withers & mane)
  const tackGroup = new THREE.Group();
  tackGroup.name = "horse-equestrian-tack";
  const padMat = new THREE.MeshStandardMaterial({ color: inst.saddleHex === 0x3b2314 ? 0x991b1b : inst.saddleHex, roughness: 0.76, metalness: 0.04, side: THREE.DoubleSide });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.45, metalness: 0.4 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x3d2112, roughness: 0.36, metalness: 0.14 });
  const darkLeatherMat = new THREE.MeshStandardMaterial({ color: 0x24130a, roughness: 0.44, metalness: 0.12 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xd4d8e0, roughness: 0.22, metalness: 0.88 });

  // 1. Quilted saddle pad (numnah) draped cleanly OVER the horse's back (top y = 1.265m)
  const pad = new THREE.Mesh(
    new THREE.CylinderGeometry(0.255, 0.255, 0.56, 20, 1, true, -Math.PI * 0.42, Math.PI * 0.84),
    padMat,
  );
  pad.rotation.set(-Math.PI / 2, 0, 0);
  pad.scale.set(0.92, 1.0, 1.0);
  pad.position.set(0, 1.015, -0.22);
  tackGroup.add(pad);

  // Gold edge piping along the rear of the saddle pad
  const padTrim = new THREE.Mesh(
    new THREE.TorusGeometry(0.257, 0.008, 8, 20, Math.PI * 0.84),
    trimMat,
  );
  padTrim.rotation.set(0, 0, Math.PI * 0.08);
  padTrim.scale.set(0.92, 1.0, 1.0);
  padTrim.position.set(0, 1.015, -0.49);
  tackGroup.add(padTrim);

  // 2. Sculpted mahogany leather racing saddle seat + pommel + cantle + left/right flaps
  const saddleSeat = new THREE.Mesh(
    new THREE.CylinderGeometry(0.266, 0.266, 0.40, 20, 1, true, -Math.PI * 0.28, Math.PI * 0.56),
    leatherMat,
  );
  saddleSeat.rotation.set(-Math.PI / 2, 0, 0);
  saddleSeat.scale.set(0.92, 1.0, 1.0);
  saddleSeat.position.set(0, 1.022, -0.22);
  tackGroup.add(saddleSeat);

  // Raised curved cantle (sleek English saddle rear arch directly behind rider's pelvis)
  const cantle = new THREE.Mesh(new THREE.TorusGeometry(0.122, 0.021, 10, 18, Math.PI), leatherMat);
  cantle.rotation.set(-0.42, 0, 0);
  cantle.position.set(0, 1.245, -0.37);
  tackGroup.add(cantle);

  // Raised pommel (sleek front arch behind withers)
  const pommel = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.019, 10, 18, Math.PI), leatherMat);
  pommel.rotation.set(0.28, 0, 0);
  pommel.position.set(0, 1.24, -0.05);
  tackGroup.add(pommel);

  // Left & right contoured leather saddle flaps + girth strap + stirrup leathers + brushed steel stirrups
  for (const side of [-1, 1] as const) {
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.34, 0.32), leatherMat);
    flap.position.set(side * 0.215, 1.07, -0.19);
    flap.rotation.z = side * 0.16;
    tackGroup.add(flap);

    // Stirrup leather strap hugging the saddle flap cleanly down to the stirrup iron
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.42, 0.022), darkLeatherMat);
    strap.position.set(side * 0.238, 0.98, -0.16);
    strap.rotation.z = side * 0.05;
    tackGroup.add(strap);

    // Brushed steel stirrup iron (马镫) right beside the horse's lower ribcage
    const iron = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.008, 8, 16), steelMat);
    iron.rotation.y = Math.PI / 2;
    iron.position.set(side * 0.255, 0.78, -0.16);
    tackGroup.add(iron);
  }

  // Snug leather girth strap wrapping cleanly under the chest
  const girth = new THREE.Mesh(new THREE.TorusGeometry(0.242, 0.016, 8, 24), darkLeatherMat);
  girth.scale.set(0.90, 1.08, 1.0);
  girth.position.set(0, 0.99, -0.14);
  tackGroup.add(girth);

  // 3. Leather bridle / headstall (马笼头/马勒) + steel bit rings + dual curved leather reins (双侧缰绳)
  const noseband = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.011, 8, 18), darkLeatherMat);
  noseband.rotation.x = Math.PI * 0.32;
  noseband.position.set(0, 1.34, 0.88);
  tackGroup.add(noseband);

  const browband = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.011, 8, 18), darkLeatherMat);
  browband.rotation.x = Math.PI * 0.25;
  browband.position.set(0, 1.56, 0.68);
  tackGroup.add(browband);

  for (const side of [-1, 1] as const) {
    // Cheekpiece strap connecting browband to bit ring
    const cheekCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.095, 1.55, 0.68),
      new THREE.Vector3(side * 0.092, 1.43, 0.78),
      new THREE.Vector3(side * 0.085, 1.31, 0.86),
    ]);
    tackGroup.add(new THREE.Mesh(new THREE.TubeGeometry(cheekCurve, 8, 0.0085, 6, false), darkLeatherMat));

    // Silver bit ring at the corner of the horse's mouth
    const bitRing = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0055, 8, 14), steelMat);
    bitRing.rotation.y = Math.PI / 2;
    bitRing.position.set(side * 0.088, 1.30, 0.86);
    tackGroup.add(bitRing);

    // Continuous curved leather rein (缰绳) from the bit ring smoothly back to the rider's low equestrian hands!
    const reinCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.088, 1.30, 0.86),
      new THREE.Vector3(side * 0.13, 1.28, 0.56),
      new THREE.Vector3(side * 0.15, 1.33, 0.28),
      new THREE.Vector3(side * 0.14, 1.40, 0.04),
    ]);
    tackGroup.add(new THREE.Mesh(new THREE.TubeGeometry(reinCurve, 14, 0.0085, 6, false), darkLeatherMat));
  }

  inst.root.add(cloned, tackGroup);
  // Rider sits DEEP & FLUSH inside the leather saddle (z = -0.22), low hands holding reins above withers, heels down in stirrups!
  inst.seat.position.set(0, 1.28, -0.22);
  inst.leftRein.position.set(0.14, 1.40, 0.04);
  inst.rightRein.position.set(-0.14, 1.40, 0.04);
  inst.leftStirrup.position.set(0.255, 0.78, -0.16);
  inst.rightStirrup.position.set(-0.255, 0.78, -0.16);

  const mixer = new THREE.AnimationMixer(cloned);
  const findClip = (re: RegExp) => tpl.animations.find((c) => re.test(c.name));
  const idleC = findClip(/^idle$/i) ?? tpl.animations[0];
  const walkC = findClip(/^walk$/i);
  const trotC = findClip(/^trot$/i);
  const gallopC = findClip(/^gallop$/i);
  if (idleC) inst.clips.idle = mixer.clipAction(idleC);
  if (walkC) inst.clips.walk = mixer.clipAction(walkC);
  if (trotC) inst.clips.trot = mixer.clipAction(trotC);
  if (gallopC) inst.clips.gallop = mixer.clipAction(gallopC);
  inst.mixer = mixer;
  inst.clips.idle?.play();
  inst.activeClip = "idle";
}

function updateHorseAnimation(inst: AnimatedHorseInstance, dt: number, speedMps: number): void {
  if (!inst.mixer) return;
  const absSpd = Math.abs(speedMps);
  const desired: "idle" | "walk" | "trot" | "gallop" =
    absSpd > 9.5 ? "gallop" : absSpd > 4.0 ? "trot" : absSpd > 0.4 ? "walk" : "idle";
  if (desired !== inst.activeClip) {
    const prev = inst.clips[inst.activeClip];
    const next = inst.clips[desired] ?? inst.clips.gallop ?? inst.clips.idle;
    if (next && next !== prev) {
      next.reset().fadeIn(0.18).play();
      prev?.fadeOut(0.18);
      inst.activeClip = desired;
    }
  }
  const active = inst.clips[inst.activeClip];
  if (active) {
    active.timeScale =
      desired === "gallop" ? Math.max(0.85, absSpd / 13.5) : desired === "trot" ? Math.max(0.8, absSpd / 6.5) : 1.0;
  }
  inst.mixer.update(dt);
}

/** Load the Blender-sculpted inflated 3D airfoil Wingsuit + BASE rig GLB. */
let wingsuitGltfPromise: Promise<THREE.Group | null> | null = null;
let parachuteGltfPromise: Promise<THREE.Group | null> | null = null;
let skydivePlaneGltfPromise: Promise<THREE.Group | null> | null = null;
function loadRealWingsuitGltf(): Promise<THREE.Group | null> {
  if (!wingsuitGltfPromise) {
    wingsuitGltfPromise = createGLTFLoader()
      .loadAsync(REAL_WINGSUIT_URL)
      .then((gltf) => {
        // Blender +Y forward maps to Three.js -Z; flip 180° around Y so nose/head faces +Z flight direction
        gltf.scene.rotation.y = Math.PI;
        gltf.scene.scale.setScalar(1.22);
        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });
        return gltf.scene;
      })
      .catch(() => null);
  }
  return wingsuitGltfPromise;
}

function loadRealParachuteGltf(): Promise<THREE.Group | null> {
  if (!parachuteGltfPromise) {
    parachuteGltfPromise = createGLTFLoader()
      .loadAsync(REAL_PARACHUTE_URL)
      .then((gltf) => {
        gltf.scene.rotation.y = Math.PI;
        gltf.scene.scale.setScalar(1.15);
        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });
        return gltf.scene;
      })
      .catch(() => null);
  }
  return parachuteGltfPromise;
}

function loadRealSkydivePlaneGltf(): Promise<THREE.Group | null> {
  if (!skydivePlaneGltfPromise) {
    skydivePlaneGltfPromise = createGLTFLoader()
      .loadAsync(REAL_SKYDIVE_PLANE_URL)
      .then((gltf) => {
        gltf.scene.rotation.y = Math.PI;
        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });
        return gltf.scene;
      })
      .catch(() => null);
  }
  return skydivePlaneGltfPromise;
}

function buildWingsuitRig(): {
  group: THREE.Group;
  pilotPivot: THREE.Group;
  chutePivot: THREE.Group;
  contrails: THREE.Group;
  seat: THREE.Object3D;
  prepare(): void;
} {
  const group = new THREE.Group();
  group.rotation.order = "YXZ";
  const pilotPivot = new THREE.Group();
  group.add(pilotPivot);
  // Dynamic wingtip vapor contrails (ONLY shown during high-speed wingsuit glide; hidden immediately on chute deploy!)
  const contrails = new THREE.Group();
  const trailMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.30,
    depthWrite: false,
  });
  const trailGeo = new THREE.ConeGeometry(0.06, 4.4, 8, 1, true);
  trailGeo.rotateX(-Math.PI / 2);
  for (const sx of [-1, 1]) {
    const t = new THREE.Mesh(trailGeo, trailMat);
    t.position.set(sx * 1.80, 0.02, -2.95);
    contrails.add(t);
  }
  pilotPivot.add(contrails);

  const chutePivot = new THREE.Group();
  chutePivot.visible = false;
  chutePivot.position.set(0, 0.25, 0);
  group.add(chutePivot);
  const seat = new THREE.Object3D();
  seat.position.set(0, 0.08, 0.05);
  group.add(seat);
  let requested = false;
  return { group, pilotPivot, chutePivot, contrails, seat, prepare() {
    if (requested) return;
    requested = true;
    void loadRealWingsuitGltf().then((tpl) => {
      if (tpl && group.parent?.parent) pilotPivot.add(tpl.clone(true));
    });
    void loadRealParachuteGltf().then((tpl) => {
      if (tpl && group.parent?.parent) chutePivot.add(tpl.clone(true));
    });
  } };

}

export interface AlpineAndHorseController {
  startHorseRide(origin: Vec3Like, yaw: number): void;
  startHorseRace(origin: Vec3Like, yaw: number): void;
  startAlpineGlideRace(origin: Vec3Like, yaw: number): void;
  startWingsuit(origin: Vec3Like, yaw: number, race?: boolean): void;
  startPlaneSkydive(origin: Vec3Like, yaw: number, useWingsuit?: boolean): void;
  jumpFromPlane(): boolean;
  deployParachute(): boolean;
  stop(): { exitPos: Vec3Like; reward: number } | null;
  isActive(): boolean;
  snapshot(): AlpineHorseSnapshot;
  update(
    dt: number,
    input: { forward: number; turn: number; boost: boolean; climb: boolean },
    groundHeightAt: (x: number, z: number) => number,
    onReward?: (amount: number, msg: string) => void,
  ): {
    pos: Vec3Like;
    yaw: number;
    pitch: number;
    roll: number;
    prone: boolean;
    hideCivilianActor?: boolean;
    parachuteDeployed?: boolean;
    inPlane?: boolean;
    landed?: boolean;
    seatWorldPos: THREE.Vector3;
    horseContacts?: {
      leftRein: THREE.Vector3;
      rightRein: THREE.Vector3;
      leftStirrup: THREE.Vector3;
      rightStirrup: THREE.Vector3;
    };
  } | null;
  dispose(): void;
}

export function createAlpineAndHorseController(scene: THREE.Scene): AlpineAndHorseController {
  const root = new THREE.Group();
  root.name = "world2-alpine-and-horse";
  root.visible = false;
  scene.add(root);

  const makeHorseSlot = (coatHex: number, saddleHex: number): AnimatedHorseInstance => {
    const hRoot = new THREE.Group();
    const seat = new THREE.Object3D();
    seat.position.set(0, 1.28, -0.22);
    const leftRein = new THREE.Object3D();
    leftRein.position.set(0.14, 1.40, 0.04);
    const rightRein = new THREE.Object3D();
    rightRein.position.set(-0.14, 1.40, 0.04);
    const leftStirrup = new THREE.Object3D();
    leftStirrup.position.set(0.255, 0.78, -0.16);
    const rightStirrup = new THREE.Object3D();
    rightStirrup.position.set(-0.255, 0.78, -0.16);
    hRoot.add(seat, leftRein, rightRein, leftStirrup, rightStirrup);
    root.add(hRoot);
    return { root: hRoot, seat, leftRein, rightRein, leftStirrup, rightStirrup, mixer: null, clips: {}, activeClip: "idle", coatHex, saddleHex };
  };

  // Real animated GLB thoroughbreds (bay player horse + 3 rival coats)
  const playerHorse = makeHorseSlot(0xffffff, 0x3b2314);
  // Pooled turf/dust kick-up particles behind hooves during trot & gallop (zero per-frame allocations)
  const hoofDustMat = new THREE.MeshBasicMaterial({ color: 0xc2b280, transparent: true, opacity: 0.55, depthWrite: false });
  const hoofDustGeo = new THREE.SphereGeometry(0.11, 6, 5);
  const hoofDust: Array<{ mesh: THREE.Mesh; life: number; vx: number; vy: number; vz: number }> = [];
  for (let i = 0; i < 12; i++) {
    const m = new THREE.Mesh(hoofDustGeo, hoofDustMat);
    m.visible = false;
    root.add(m);
    hoofDust.push({ mesh: m, life: 0, vx: 0, vy: 0, vz: 0 });
  }
  let hoofDustCursor = 0;
  let hoofSoundTimer = 0;
  let hoofAlt = false;
  const rivalSpecs: Array<{ coat: number; saddle: number; lane: number; speed: number }> = [
    { coat: 0x6b6b6b, saddle: 0xdc2626, lane: -3.6, speed: 16.4 },
    { coat: 0xffe4c4, saddle: 0x2563eb, lane: 3.6, speed: 17.5 },
    { coat: 0x9a7b62, saddle: 0x16a34a, lane: 7.2, speed: 18.4 },
  ];
  const rivalHorses = rivalSpecs.map((s) => {
    const inst = makeHorseSlot(s.coat, s.saddle);
    inst.root.visible = false;
    return { inst, laneOffset: s.lane, progress: 2.0, baseSpeed: s.speed, phase: Math.random() * 4 };
  });

  let horseAssetsRequested = false;
  const prepareHorses = () => {
    if (horseAssetsRequested) return;
    horseAssetsRequested = true;
    void loadRealHorseGltf().then((tpl) => {
      if (!tpl || !root.parent) return;
      attachRealHorseModel(playerHorse, tpl);
      for (const r of rivalHorses) attachRealHorseModel(r.inst, tpl);
    });
  };

  // Oval Racecourse Turf + White Rails (shown during horse_race)
  const raceTrackGroup = new THREE.Group();
  raceTrackGroup.visible = false;
  root.add(raceTrackGroup);
  const trackMat = new THREE.MeshStandardMaterial({ color: 0x2e6f3e, roughness: 0.92, metalness: 0.0 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
  const straightTrack = new THREE.Mesh(new THREE.BoxGeometry(20, 0.06, 440), trackMat);
  straightTrack.position.set(0, 0.03, 210);
  straightTrack.receiveShadow = true;
  raceTrackGroup.add(straightTrack);
  for (const sx of [-10.2, 10.2]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.05, 440), railMat);
    rail.position.set(sx, 0.55, 210);
    raceTrackGroup.add(rail);
  }
  const gantryMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.35, metalness: 0.4 });
  const gantryTop = new THREE.Mesh(new THREE.BoxGeometry(21.5, 1.3, 1.1), gantryMat);
  gantryTop.position.set(0, 5.4, 400);
  raceTrackGroup.add(gantryTop);
  for (const sx of [-10.4, 10.4]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 5.6, 10), railMat);
    post.position.set(sx, 2.8, 400);
    raceTrackGroup.add(post);
  }

  // Alpine Paraglider Wing (horizontal overhead arched ram-air canopy + suspension risers)
  const gliderGroup = new THREE.Group();
  gliderGroup.visible = false;
  root.add(gliderGroup);
  const wingMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.36, metalness: 0.08, side: THREE.DoubleSide });
  const wingTrimMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.38, side: THREE.DoubleSide });
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
  const canopy = new THREE.Mesh(
    new THREE.CylinderGeometry(3.8, 3.8, 2.3, 20, 1, true, -Math.PI * 0.36, Math.PI * 0.72),
    wingMat,
  );
  canopy.rotation.set(-Math.PI / 2, 0, 0);
  canopy.position.set(0, -1.2, 0);
  gliderGroup.add(canopy);
  for (const sx of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 2.3), wingTrimMat);
    tip.position.set(sx * 3.45, 0.35, 0);
    tip.rotation.z = -sx * 0.62;
    gliderGroup.add(tip);
    const riser = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 3.1, 6), lineMat);
    riser.position.set(sx * 1.15, 0.45, 0);
    riser.rotation.z = -sx * 0.48;
    gliderGroup.add(riser);
  }
  const gliderSeat = new THREE.Object3D();
  gliderSeat.position.set(0, -1.1, 0);
  gliderGroup.add(gliderSeat);

  // Real 3D Wingsuit + Parachute rig
  const wingsuit = buildWingsuitRig();
  wingsuit.group.visible = false;
  root.add(wingsuit.group);

  // Twin-Turboprop Skydiving Dropzone Jump Plane (420m altitude cruise + open jump door)
  const skydivePlaneGroup = new THREE.Group();
  skydivePlaneGroup.visible = false;
  root.add(skydivePlaneGroup);
  let planeRequested = false;
  const preparePlane = () => {
    if (planeRequested) return;
    planeRequested = true;
    void loadRealSkydivePlaneGltf().then((tpl) => {
      if (tpl && root.parent) skydivePlaneGroup.add(tpl.clone(true));
    });
  };

  // Glowing Ground Dropzone (DZ) Bullseye Target Ring for skydiving landing challenge
  const dropzoneGroup = new THREE.Group();
  dropzoneGroup.visible = false;
  root.add(dropzoneGroup);
  const dzOuter = new THREE.Mesh(
    new THREE.RingGeometry(18, 22, 36),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, toneMapped: false, transparent: true, opacity: 0.78 }),
  );
  dzOuter.rotation.x = -Math.PI / 2;
  dzOuter.position.y = 0.25;
  dropzoneGroup.add(dzOuter);
  const dzInner = new THREE.Mesh(
    new THREE.RingGeometry(5.5, 9.0, 32),
    new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, toneMapped: false, transparent: true, opacity: 0.88 }),
  );
  dzInner.rotation.x = -Math.PI / 2;
  dzInner.position.y = 0.28;
  dropzoneGroup.add(dzInner);
  const dzBeacon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.6, 2.2, 52, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }),
  );
  dzBeacon.position.y = 26;
  dropzoneGroup.add(dzBeacon);

  // Thermal checkpoint rings (shared by Alpine Gliding Race & Wingsuit Race)
  const ringsGroup = new THREE.Group();
  ringsGroup.visible = false;
  root.add(ringsGroup);
  const ringMeshes: THREE.Mesh[] = [];
  const ringPositions: THREE.Vector3[] = [];
  const ringGeo = new THREE.TorusGeometry(9.5, 0.55, 10, 28);
  for (let i = 0; i < 8; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: i === 7 ? 0xfacc15 : 0x22d3ee, toneMapped: false });
    const ring = new THREE.Mesh(ringGeo, mat);
    ringsGroup.add(ring);
    ringMeshes.push(ring);
    ringPositions.push(new THREE.Vector3());
  }

  let mode: AlpineHorseMode = "none";
  const pos = new THREE.Vector3();
  const trackOrigin = new THREE.Vector3();
  let trackYaw = 0;
  let yaw = 0;
  let speed = 0;
  let verticalVel = 0;
  let stamina = 100;
  let ringIndex = 0;
  let elapsedSec = 0;
  let finished = false;
  let rewardEarned = 0;
  let rank = 1;
  let parachuteDeployed = false;
  let parachuteInflate = 0;
  let inPlane = false;
  const planePos = new THREE.Vector3();
  let planeYaw = 0;
  const dropzonePos = new THREE.Vector3();
  const seatWorld = new THREE.Vector3();
  const leftReinWorld = new THREE.Vector3();
  const rightReinWorld = new THREE.Vector3();
  const leftStirrupWorld = new THREE.Vector3();
  const rightStirrupWorld = new THREE.Vector3();

  const hideAll = () => {
    root.visible = false;
    playerHorse.root.visible = false;
    raceTrackGroup.visible = false;
    gliderGroup.visible = false;
    wingsuit.group.visible = false;
    wingsuit.chutePivot.visible = false;
    wingsuit.contrails.visible = false;
    wingsuit.pilotPivot.rotation.set(0, 0, 0);
    wingsuit.pilotPivot.position.set(0, 0, 0);
    skydivePlaneGroup.visible = false;
    dropzoneGroup.visible = false;
    parachuteDeployed = false;
    parachuteInflate = 0;
    inPlane = false;
    ringsGroup.visible = false;
    for (const r of rivalHorses) r.inst.root.visible = false;
  };

  const setupAerialRings = (origin: Vec3Like, startYaw: number, startAlt: number, spacingM: number) => {
    const fwdX = Math.sin(startYaw);
    const fwdZ = Math.cos(startYaw);
    const rightX = Math.cos(startYaw);
    const rightZ = -Math.sin(startYaw);
    for (let i = 0; i < 8; i++) {
      const dist = (i + 1) * spacingM;
      const sway = Math.sin(i * 0.92) * 36;
      const alt = Math.max(24, origin.y + startAlt - 12 - i * 12);
      const rp = ringPositions[i]!;
      rp.set(origin.x + fwdX * dist + rightX * sway, alt, origin.z + fwdZ * dist + rightZ * sway);
      ringMeshes[i]!.position.copy(rp);
      ringMeshes[i]!.rotation.set(0, startYaw, 0);
      ringMeshes[i]!.visible = true;
    }
  };

  return {
    startHorseRide(origin, startYaw) {
      prepareHorses();
      hideAll();
      mode = "horse_ride";
      root.visible = true;
      playerHorse.root.visible = true;
      pos.set(origin.x, origin.y, origin.z);
      yaw = startYaw;
      speed = 0;
      stamina = 100;
      elapsedSec = 0;
      finished = false;
      rewardEarned = 0;
      rank = 1;
      playerHorse.root.position.copy(pos);
      playerHorse.root.rotation.set(0, yaw, 0);
    },
    startHorseRace(origin, startYaw) {
      prepareHorses();
      hideAll();
      mode = "horse_race";
      root.visible = true;
      playerHorse.root.visible = true;
      raceTrackGroup.visible = true;
      trackOrigin.set(origin.x, origin.y, origin.z);
      trackYaw = startYaw;
      raceTrackGroup.position.copy(trackOrigin);
      raceTrackGroup.rotation.set(0, trackYaw, 0);
      pos.copy(trackOrigin);
      yaw = startYaw;
      speed = 8;
      stamina = 100;
      elapsedSec = 0;
      finished = false;
      rewardEarned = 0;
      rank = 1;
      for (const r of rivalHorses) {
        r.progress = 2.0;
        r.inst.root.visible = true;
      }
    },
    startAlpineGlideRace(origin, startYaw) {
      // Launch directly into the real Blender-sculpted 3D Wingsuit Alpine Race (no fake ribbon canopy!)
      hideAll();
      mode = "wingsuit_race";
      root.visible = true;
      wingsuit.group.visible = true;
      ringsGroup.visible = true;
      yaw = startYaw;
      pos.set(origin.x, origin.y + 165, origin.z);
      speed = 46;
      verticalVel = -4.0;
      ringIndex = 0;
      elapsedSec = 0;
      finished = false;
      rewardEarned = 0;
      rank = 1;
      setupAerialRings(origin, startYaw, 165, 120);
    },
    startWingsuit(origin, startYaw, race = true) {
      wingsuit.prepare();
      hideAll();
      mode = race ? "wingsuit_race" : "wingsuit_free";
      root.visible = true;
      wingsuit.group.visible = true;
      ringsGroup.visible = race;
      yaw = startYaw;
      pos.set(origin.x, origin.y + 165, origin.z);
      speed = 46; // ~165 km/h wingsuit cruise!
      verticalVel = -4.2;
      ringIndex = 0;
      elapsedSec = 0;
      finished = false;
      rewardEarned = 0;
      rank = 1;
      if (race) setupAerialRings(origin, startYaw, 165, 125);
    },
    startPlaneSkydive(origin, startYaw, useWingsuit = false) {
      preparePlane();
      wingsuit.prepare();
      hideAll();
      mode = useWingsuit ? "skydive_wingsuit" : "skydive_plane";
      root.visible = true;
      skydivePlaneGroup.visible = true;
      dropzoneGroup.visible = true;
      wingsuit.group.visible = true;
      wingsuit.contrails.visible = false;
      inPlane = true;
      parachuteDeployed = false;
      parachuteInflate = 0;
      yaw = startYaw;
      planeYaw = startYaw;
      const startAlt = origin.y + 420;
      planePos.set(origin.x, startAlt, origin.z);
      // Place the glowing Dropzone landing target 260m ahead of the jump run
      dropzonePos.set(origin.x + Math.sin(startYaw) * 260, origin.y, origin.z + Math.cos(startYaw) * 260);
      dropzoneGroup.position.copy(dropzonePos);
      // Position pilot standing ready at the open right jump door step
      const rightX = Math.cos(planeYaw);
      const rightZ = -Math.sin(planeYaw);
      pos.set(planePos.x + rightX * 1.45, planePos.y - 0.15, planePos.z + rightZ * 1.45);
      speed = 40; // ~144 km/h jump plane cruise
      verticalVel = 0;
      elapsedSec = 0;
      finished = false;
      rewardEarned = 0;
      rank = 1;
      skydivePlaneGroup.position.copy(planePos);
      skydivePlaneGroup.rotation.set(0, planeYaw, 0);
    },
    jumpFromPlane() {
      if ((mode !== "skydive_plane" && mode !== "skydive_wingsuit") || !inPlane) return false;
      inPlane = false;
      // Kick outward from right jump door with clean separation from the fuselage
      const rightX = Math.cos(planeYaw);
      const rightZ = -Math.sin(planeYaw);
      pos.x += rightX * 2.2;
      pos.z += rightZ * 2.2;
      pos.y -= 1.2;
      yaw = planeYaw;
      speed = mode === "skydive_wingsuit" ? 44 : 20;
      verticalVel = mode === "skydive_wingsuit" ? -5.0 : -14.0;
      return true;
    },
    deployParachute() {
      if (mode !== "wingsuit_race" && mode !== "wingsuit_free" && mode !== "skydive_plane" && mode !== "skydive_wingsuit") return false;
      if (inPlane || parachuteDeployed) return false;
      parachuteDeployed = true;
      parachuteInflate = 0.14;
      wingsuit.chutePivot.visible = true;
      wingsuit.contrails.visible = false;
      wingsuit.chutePivot.scale.setScalar(0.14);
      return true;
    },
    stop() {
      if (mode === "none") return null;
      const out = { exitPos: { x: pos.x, y: Math.max(0, pos.y), z: pos.z }, reward: rewardEarned };
      mode = "none";
      hideAll();
      return out;
    },
    isActive: () => mode !== "none",
    snapshot: () => ({
      mode,
      speedKmh: Math.round(Math.abs(speed) * 3.6),
      altitudeM: Math.round(pos.y),
      stamina: Math.round(stamina),
      ringIndex,
      totalRings: 8,
      rank,
      elapsedSec,
      finished,
      rewardEarned,
      parachuteDeployed,
      inPlane,
      dropzoneDistM: Math.round(Math.hypot(pos.x - dropzonePos.x, pos.z - dropzonePos.z)),
      hint:
        mode === "horse_race"
          ? "🐎 沙田/跑马地赛马：W 加速 · A/D 换道 · Shift/Space 策马冲刺 · Esc 退出"
          : mode === "horse_ride"
          ? "🐎 纯血骏马载具：WASD 驰骋 · Shift 疾驰 · Esc 下马"
          : (mode === "skydive_plane" || mode === "skydive_wingsuit") && inPlane
          ? `✈️ 跳伞专机 420m 巡航中：按 Space 跃出机舱（${mode === "skydive_wingsuit" ? "翼装跳伞" : "高空自由落体跳伞"}）· Esc 退出`
          : mode === "skydive_plane" || mode === "skydive_wingsuit" || mode === "wingsuit_race" || mode === "wingsuit_free"
          ? parachuteDeployed
            ? "🪂 7 气室冲压主伞降落中：A/D 拉棒转向 · S/Space 刹车雀降 · 瞄准地面靶心着陆"
            : mode === "skydive_plane"
            ? "🪂 高空自由落体中：WASD 空中控姿滑移 · 按 P 拉伞开伞（45m 自动开伞）"
            : mode === "wingsuit_race"
            ? "🦅 翼装穿环赛：W 俯冲(220km/h) · A/D 侧倾压弯 · P 拉伞开伞 · Esc 退出"
            : "🦅 翼装自由飞行：W 俯冲加速 · A/D 压弯 · S 拉起滑翔 · P 拉伞开伞降落"
          : mode === "alpine_glide_race"
          ? "🪂 高山滑翔竞速：A/D 盘旋转向 · W 俯冲加速 · S/Space 迎风爬升穿环 · Esc 降落"
          : "",
    }),
    update(dt, input, groundHeightAt, onReward) {
      if (mode === "none") return null;
      const step = Math.min(0.05, Math.max(0.001, dt));
      elapsedSec += step;

      if (mode === "horse_ride" || mode === "horse_race") {
        const wantsSprint = input.boost && stamina > 6;
        const maxSpd = wantsSprint ? 21.5 : 15.2;
        if (wantsSprint && input.forward > 0) stamina = Math.max(0, stamina - step * 22);
        else stamina = Math.min(100, stamina + step * 14);

        const targetSpd = input.forward > 0 ? maxSpd * input.forward : input.forward < 0 ? -4.0 : 0;
        speed = THREE.MathUtils.damp(speed, targetSpd, 4.5, step);
        yaw -= input.turn * (1.85 - Math.min(0.7, Math.abs(speed) / 35)) * step;

        pos.x += Math.sin(yaw) * speed * step;
        pos.z += Math.cos(yaw) * speed * step;
        const gy = mode === "horse_race" ? trackOrigin.y + 0.06 : groundHeightAt(pos.x, pos.z);
        pos.y = THREE.MathUtils.damp(pos.y, gy, 16, step);

        updateHorseAnimation(playerHorse, step, speed);
        playerHorse.root.position.set(pos.x, pos.y, pos.z);
        playerHorse.root.rotation.set(0, yaw, -input.turn * Math.min(0.18, Math.abs(speed) * 0.01));

        // Gait-synced hoofbeat SFX + turf dust kick-up particles behind hooves
        const absSpdH = Math.abs(speed);
        if (absSpdH > 1.8) {
          hoofSoundTimer -= step;
          if (hoofSoundTimer <= 0) {
            playHoofbeat(hoofAlt);
            hoofAlt = !hoofAlt;
            hoofSoundTimer = absSpdH > 11 ? 0.19 : absSpdH > 5 ? 0.28 : 0.44;
            const d = hoofDust[hoofDustCursor++ % hoofDust.length]!;
            d.life = 0.55;
            const sideOff = (hoofAlt ? 0.22 : -0.22);
            d.mesh.position.set(
              pos.x - Math.sin(yaw) * 0.72 + Math.cos(yaw) * sideOff,
              pos.y + 0.14,
              pos.z - Math.cos(yaw) * 0.72 - Math.sin(yaw) * sideOff,
            );
            d.vx = (Math.random() - 0.5) * 0.8 - Math.sin(yaw) * 1.4;
            d.vy = 0.9 + Math.random() * 0.6;
            d.vz = (Math.random() - 0.5) * 0.8 - Math.cos(yaw) * 1.4;
            d.mesh.scale.setScalar(0.6);
            d.mesh.visible = true;
          }
        }
        for (const d of hoofDust) {
          if (d.life <= 0) continue;
          d.life -= step;
          if (d.life <= 0) {
            d.mesh.visible = false;
          } else {
            d.mesh.position.x += d.vx * step;
            d.mesh.position.y += d.vy * step;
            d.mesh.position.z += d.vz * step;
            d.vy -= 2.4 * step;
            d.mesh.scale.setScalar(0.6 + (0.55 - d.life) * 2.2);
          }
        }

        if (mode === "horse_race") {
          const fwdX = Math.sin(trackYaw);
          const fwdZ = Math.cos(trackYaw);
          const rightX = Math.cos(trackYaw);
          const rightZ = -Math.sin(trackYaw);
          const playerProgress = (pos.x - trackOrigin.x) * fwdX + (pos.z - trackOrigin.z) * fwdZ;
          let aheadCount = 0;
          for (const r of rivalHorses) {
            const surge = 1 + 0.14 * Math.sin(elapsedSec * 1.3 + r.phase);
            const rSpd = r.baseSpeed * surge;
            r.progress += rSpd * step;
            updateHorseAnimation(r.inst, step, rSpd);
            r.inst.root.position.set(
              trackOrigin.x + fwdX * r.progress + rightX * r.laneOffset,
              trackOrigin.y + 0.06,
              trackOrigin.z + fwdZ * r.progress + rightZ * r.laneOffset,
            );
            r.inst.root.rotation.set(0, trackYaw, 0);
            if (r.progress > playerProgress) aheadCount++;
          }
          rank = aheadCount + 1;
          if (!finished && playerProgress >= 400) {
            finished = true;
            rewardEarned = rank === 1 ? 2400 : rank === 2 ? 1400 : 800;
            onReward?.(rewardEarned, `🏆 赛马冲线！获得第 ${rank} 名（用时 ${elapsedSec.toFixed(1)}s），奖金 +¥${rewardEarned}！`);
          }
        }

        playerHorse.root.updateMatrixWorld(true);
        playerHorse.seat.getWorldPosition(seatWorld);
        playerHorse.leftRein.getWorldPosition(leftReinWorld);
        playerHorse.rightRein.getWorldPosition(rightReinWorld);
        playerHorse.leftStirrup.getWorldPosition(leftStirrupWorld);
        playerHorse.rightStirrup.getWorldPosition(rightStirrupWorld);
        return {
          pos: { x: pos.x, y: pos.y, z: pos.z },
          yaw,
          pitch: 0,
          roll: -input.turn * 0.08,
          prone: false,
          seatWorldPos: seatWorld,
          horseContacts: {
            leftRein: leftReinWorld,
            rightRein: rightReinWorld,
            leftStirrup: leftStirrupWorld,
            rightStirrup: rightStirrupWorld,
          },
        };
      }

      // Wingsuit Flying & Airplane Skydiving (420m Jump Plane -> Freefall / Wingsuit Glide -> 7-cell Ram-Air Parachute Landing!)
      if (mode === "wingsuit_race" || mode === "wingsuit_free" || mode === "skydive_plane" || mode === "skydive_wingsuit") {
        // Keep the twin-turboprop jump plane cruising smoothly across the sky
        if (skydivePlaneGroup.visible) {
          planePos.x += Math.sin(planeYaw) * 40 * step;
          planePos.z += Math.cos(planeYaw) * 40 * step;
          skydivePlaneGroup.position.copy(planePos);
          skydivePlaneGroup.rotation.set(0, planeYaw, Math.sin(elapsedSec * 0.6) * 0.03);
        }

        // Phase 0: Riding inside the jump plane at 420m altitude, standing on the open door step ready to jump!
        if (inPlane) {
          const rightX = Math.cos(planeYaw);
          const rightZ = -Math.sin(planeYaw);
          pos.set(planePos.x + rightX * 1.45, planePos.y - 0.15, planePos.z + rightZ * 1.45);
          yaw = planeYaw;
          speed = 40;
          verticalVel = 0;
          wingsuit.group.position.copy(pos);
          wingsuit.group.rotation.set(0, yaw + Math.PI * 0.5, 0);
          wingsuit.pilotPivot.rotation.x = -Math.PI * 0.48; // Standing upright on the door step!
          wingsuit.pilotPivot.position.y = -0.35;
          wingsuit.contrails.visible = false;
          wingsuit.group.updateMatrixWorld(true);
          wingsuit.seat.getWorldPosition(seatWorld);
          return {
            pos: { x: pos.x, y: pos.y, z: pos.z },
            yaw,
            pitch: 0,
            roll: 0,
            prone: false,
            hideCivilianActor: true,
            parachuteDeployed: false,
            inPlane: true,
            seatWorldPos: seatWorld,
          };
        }

        const gy = groundHeightAt(pos.x, pos.z);
        const agl = pos.y - gy;
        const autoDeployAgl = mode === "skydive_plane" ? 48 : 28;
        // Automatic Activation Device (AAD): auto-deploy safety parachute at low altitude!
        if (!parachuteDeployed && agl < autoDeployAgl) {
          parachuteDeployed = true;
          parachuteInflate = 0.14;
          wingsuit.chutePivot.visible = true;
          wingsuit.contrails.visible = false;
          onReward?.(0, `🪂 高度低于 ${autoDeployAgl}m，AAD 自动拉伞开伞！准备雀降着陆…`);
        }

        if (parachuteDeployed) {
          wingsuit.contrails.visible = false;
          parachuteInflate = Math.min(1, parachuteInflate + step * 1.25);
          wingsuit.chutePivot.visible = true;
          wingsuit.chutePivot.scale.set(
            0.25 + 0.75 * parachuteInflate,
            0.35 + 0.65 * parachuteInflate,
            0.25 + 0.75 * parachuteInflate,
          );
          yaw -= input.turn * 1.35 * step;
          const flaring = input.climb || input.forward < 0;
          const targetSpd = flaring ? 5.8 : input.forward > 0 ? 12.2 : 9.0; // ~21..44 km/h under canopy
          speed = THREE.MathUtils.damp(speed, targetSpd, 3.2, step);
          const targetVy = flaring ? -1.45 : -3.6;
          verticalVel = THREE.MathUtils.damp(verticalVel, targetVy, 3.8, step);

          pos.x += Math.sin(yaw) * speed * step;
          pos.z += Math.cos(yaw) * speed * step;
          pos.y = Math.max(gy + 0.9, pos.y + verticalVel * step);

          const roll = -input.turn * 0.24;
          wingsuit.group.position.copy(pos);
          wingsuit.group.rotation.set(0, yaw, roll);
          // Smoothly rotate pilot from prone horizontal to upright hanging under risers
          wingsuit.pilotPivot.rotation.x = THREE.MathUtils.damp(wingsuit.pilotPivot.rotation.x, -Math.PI * 0.44, 5.2, step);
          wingsuit.pilotPivot.position.y = THREE.MathUtils.damp(wingsuit.pilotPivot.position.y, -0.35, 5.2, step);

          wingsuit.group.updateMatrixWorld(true);
          wingsuit.seat.getWorldPosition(seatWorld);
          const landed = pos.y <= gy + 1.05;
          if (landed && !finished && (mode === "skydive_plane" || mode === "skydive_wingsuit")) {
            finished = true;
            const dzDist = Math.hypot(pos.x - dropzonePos.x, pos.z - dropzonePos.z);
            rewardEarned = dzDist < 24 ? 1800 : dzDist < 70 ? 1200 : 600;
            const grade = dzDist < 24 ? "🎯 靶心正中完美着陆" : dzDist < 70 ? "🪂 精准着陆" : "🪂 安全雀降着陆";
            onReward?.(rewardEarned, `${grade}（距靶心 ${Math.round(dzDist)}m）！跳伞奖励 +¥${rewardEarned}！`);
          }
          return {
            pos: { x: pos.x, y: pos.y, z: pos.z },
            yaw,
            pitch: 0,
            roll,
            prone: false,
            hideCivilianActor: true,
            parachuteDeployed: true,
            landed,
            seatWorldPos: seatWorld,
          };
        }

        // Classic Freefall (skydive_plane) vs High-Speed Wingsuit Glide
        const isFreefall = mode === "skydive_plane";
        wingsuit.contrails.visible = !isFreefall;
        yaw -= input.turn * (isFreefall ? 1.55 : 1.95) * step;
        const targetSpd = isFreefall
          ? (input.forward > 0 ? 32 : input.forward < 0 ? 8 : 18) // body-track horizontal speed
          : (input.forward > 0 ? 61 : input.forward < 0 ? 34 : 46); // 122..220 km/h wingsuit
        speed = THREE.MathUtils.damp(speed, targetSpd, 2.8, step);
        const targetVy = isFreefall
          ? (input.forward > 0 ? -54 : input.climb || input.forward < 0 ? -36 : -46) // ~165..195 km/h terminal freefall
          : (input.climb || input.forward < 0 ? 4.5 : input.forward > 0 ? -9.5 : -3.4);
        verticalVel = THREE.MathUtils.damp(verticalVel, targetVy, 2.6, step);

        pos.x += Math.sin(yaw) * speed * step;
        pos.z += Math.cos(yaw) * speed * step;
        pos.y = Math.max(gy + 5, pos.y + verticalVel * step);

        const pitch = isFreefall
          ? THREE.MathUtils.clamp(input.forward * 0.25 + 0.12, -0.3, 0.45)
          : THREE.MathUtils.clamp(-verticalVel * 0.038, -0.45, 0.42);
        const roll = -input.turn * (isFreefall ? 0.45 : 0.68);
        wingsuit.group.position.copy(pos);
        wingsuit.group.rotation.set(pitch, yaw, roll);
        wingsuit.pilotPivot.rotation.x = THREE.MathUtils.damp(wingsuit.pilotPivot.rotation.x, 0, 8, step);
        wingsuit.pilotPivot.position.y = THREE.MathUtils.damp(wingsuit.pilotPivot.position.y, 0, 8, step);

        if (mode === "wingsuit_race" && !finished && ringIndex < ringPositions.length) {
          const target = ringPositions[ringIndex]!;
          if (pos.distanceTo(target) < 18) {
            ringMeshes[ringIndex]!.visible = false;
            ringIndex++;
            verticalVel = 7.2; // Thermal boost
            if (ringIndex >= ringPositions.length) {
              finished = true;
              rewardEarned = 2200;
              onReward?.(rewardEarned, `🦅 翼装飞行极限穿环赛完赛！（8/8 环 · 用时 ${elapsedSec.toFixed(1)}s），奖金 +¥2,200！按 P 拉伞开伞降落！`);
            }
          }
        }

        wingsuit.group.updateMatrixWorld(true);
        wingsuit.seat.getWorldPosition(seatWorld);
        return {
          pos: { x: pos.x, y: pos.y, z: pos.z },
          yaw,
          pitch,
          roll,
          prone: true,
          hideCivilianActor: true,
          parachuteDeployed: false,
          seatWorldPos: seatWorld,
        };
      }

      // Alpine Paragliding Race
      yaw -= input.turn * 1.45 * step;
      const targetSpd = input.forward > 0 ? 34 : input.forward < 0 ? 18 : 25;
      speed = THREE.MathUtils.damp(speed, targetSpd, 2.2, step);
      const lift = input.climb ? 3.2 : input.forward > 0 ? -4.2 : -1.5;
      verticalVel = THREE.MathUtils.damp(verticalVel, lift, 3.0, step);

      pos.x += Math.sin(yaw) * speed * step;
      pos.z += Math.cos(yaw) * speed * step;
      pos.y = Math.max(groundHeightAt(pos.x, pos.z) + 4, pos.y + verticalVel * step);

      gliderGroup.position.copy(pos);
      const pitch = THREE.MathUtils.clamp(-verticalVel * 0.04, -0.35, 0.35);
      const roll = -input.turn * 0.42;
      gliderGroup.rotation.set(pitch, yaw, roll);

      if (!finished && ringIndex < ringPositions.length) {
        const target = ringPositions[ringIndex]!;
        if (pos.distanceTo(target) < 16) {
          ringMeshes[ringIndex]!.visible = false;
          ringIndex++;
          verticalVel = 5.5;
          if (ringIndex >= ringPositions.length) {
            finished = true;
            rewardEarned = 1800;
            onReward?.(rewardEarned, `🪂 高山滑翔穿环赛完赛！（8/8 环 · 用时 ${elapsedSec.toFixed(1)}s），冠军奖金 +¥1,800！`);
          }
        }
      }

      gliderGroup.updateMatrixWorld(true);
      gliderSeat.getWorldPosition(seatWorld);
      return { pos: { x: pos.x, y: pos.y, z: pos.z }, yaw, pitch, roll, prone: false, seatWorldPos: seatWorld };
    },
    dispose() {
      root.removeFromParent();
    },
  };
}
