// Bay Area Life 2.0 — Stage 1 slice: drivable vehicle.
//
// Wiring on top of physics.createVehicle — the body owns motion and
// collision; this file owns enter/exit, the car mesh, input, and the
// 40 km/h园区限速. SEAM: VehicleBodyLike is a structural mirror of the
// physics.ts VehicleBody contract (position / heading / speedKmh /
// drive). The real createVehicle satisfies it by shape; when physics.ts
// lands, delete the local interface and import the real type.
//
// Car mesh: tries ./models/car/sedan.glb first (the Kenney Car Kit GLB
// already in client/public/models/car/, same load-or-fallback pattern as
// MapView's loadModel). If it fails to load, a primitive car body
// (boxes + cylinder wheels) stands in — the slice stays drivable either
// way. Which one rendered is reported via controller.meshKind.

import * as THREE from "three";
import { createTransportAudio, playVehicleImpact, sfx, wakeSound } from "../../sound";
import { createGLTFLoader } from "./modelLoader";
import { batchVehicleBody, createVehicleWheelRig, simplifyVehicleGlass } from "./vehicleRig";
import type { BikeRiderContactPoints, Vec3Like } from "./character";
import { alignRideSeat, buildRideContacts, sampleRideContacts, type VehicleContacts } from "./rideContacts";
import { DETAILED_SEDAN_URL, finishSedan } from "./sedanFinish";
import type { VehicleSpec } from "../physics";

/**
 * Structural mirror of the physics.ts VehicleBody contract.
 * Heading: 0 = +x (east), increasing toward +z (south); forward is
 * (cos h, 0, sin h), so a three.js mesh needs rotation.y = -heading
 * (physics.ts headingToQuaternion). drive() takes brake as a BOOLEAN.
 * Collision stops the car — physics handles it; this controller only
 * stops asking for throttle at the 40 km/h cap.
 */
export interface VehicleBodyLike {
  position(): Vec3Like;
  renderPosition?(): Vec3Like;
  heading(): number;
  renderHeading?(): number;
  speedKmh(): number;
  drive(steer: number, throttle: number, brake: boolean, boost?: boolean): void;
  consumeImpact?(): number;
  setParked?(parked: boolean): void;
  configure(spec: VehicleSpec): void;
  place(x: number, z: number, heading: number, floorY?: number): void;
}

export const VEHICLE_TOP_SPEED_KMH = 40;
export const CAR_GLB_URL = DETAILED_SEDAN_URL;

interface RideDef { name: string; url: string; length: number; spec: VehicleSpec; reverseModel?: boolean; railModel?: boolean }
const carSpec = (width: number, height: number, length: number, maxSpeedKmh: number, acceleration: number, steerRate: number): VehicleSpec => ({ width, height, length, maxSpeedKmh, acceleration, steerRate });
const RIDE_TYPES: RideDef[] = [
  // This GLB's nose/grille is on source -X. After the long-axis fit rotates
  // it into local +Z, it still needs a half-turn to face the physics +Z
  // forward axis (and therefore +X at heading 0).
  { name: "轿车", url: CAR_GLB_URL, length: 4.2, spec: carSpec(1.8, 1.2, 4.2, 40, 6, 1.1), reverseModel: true },
  { name: "出租车", url: CAR_GLB_URL, length: 4.2, spec: carSpec(1.8, 1.32, 4.2, 44, 6, 1.1), reverseModel: true },
  { name: "RoboTaxi 无人出租", url: CAR_GLB_URL, length: 4.2, spec: carSpec(1.8, 1.32, 4.2, 42, 6, 1.1), reverseModel: true },
  { name: "面包车", url: "./models/vehicles/van-street.glb", length: 4.4, spec: carSpec(1.9, 1.8, 4.4, 38, 5, 0.95) },
  { name: "配送货车", url: "./models/vehicles/delivery-street.glb", length: 4.4, spec: carSpec(1.9, 1.9, 4.4, 35, 4.5, 0.9) },
  { name: "货车", url: "./models/vehicles/truck-street.glb", length: 5.6, spec: carSpec(2.2, 2.5, 5.6, 32, 4, 0.8) },
  { name: "大型货车", url: "./models/world/vehicles/heavy_truck.glb", length: 8.5, spec: carSpec(2.5, 3.2, 8.5, 28, 3.4, 0.65) },
  { name: "城市公交", url: "./models/world/vehicles/city_bus.glb", length: 7.6, spec: carSpec(2.5, 3.1, 7.6, 32, 3.8, 0.7) },
  { name: "地铁列车", url: "./models/train/train-electric-subway-a.glb", length: 10, spec: carSpec(3, 3.2, 10, 80, 5, 0.32), railModel: true },
  { name: "高铁列车", url: "./models/train/train-electric-bullet-a.glb", length: 12, spec: carSpec(3.2, 3.4, 12, 120, 7, 0.28), railModel: true },
  { name: "绿皮火车", url: "./models/world/vehicles/Train.glb", length: 8, spec: carSpec(2.8, 3.0, 8, 80, 5, 0.35), railModel: true },
  { name: "校车", url: "./models/world/vehicles/SchoolBus.glb", length: 6.2, spec: carSpec(2.4, 2.8, 6.2, 30, 4, 0.75) },
  { name: "救护车", url: "./models/world/vehicles/Ambulance.glb", length: 5.3, spec: carSpec(2, 2.4, 5.3, 45, 6, 1) },
  { name: "摩托车", url: "./models/vehicles/sport-touring-motorcycle-street.glb", length: 2.1, spec: carSpec(0.85, 1.45, 2.1, 55, 7, 1.7) },
  { name: "踏板摩托", url: "./models/vehicles/vino-scooter-street.glb", length: 1.8, spec: carSpec(0.75, 1.25, 1.8, 48, 5.5, 1.6) },
  { name: "自行车", url: "./models/vehicles/city-bicycle.glb", length: 1.8, spec: carSpec(0.65, 1.55, 1.8, 22, 2.4, 1.7) },
  { name: "电动车", url: "./models/vehicles/vino-scooter-street.glb", length: 1.76, spec: carSpec(0.74, 1.25, 1.76, 25, 3.1, 1.5) },
  { name: "电助力自行车", url: "./models/vehicles/ebike.glb", length: 1.8, spec: carSpec(0.7, 1.5, 1.8, 25, 3.1, 1.5) },
  { name: "滑板车", url: "./models/world/vehicles/KickScooter.glb", length: 1.2, spec: carSpec(0.5, 1.35, 1.2, 18, 2.5, 1.8) },
  { name: "滑板", url: "./models/world/vehicles/Skateboard.glb", length: 0.85, spec: carSpec(0.38, 0.22, 0.85, 16, 2, 2.2) },
  { name: "轮滑", url: "./models/world/vehicles/InlineSkates.glb", length: 0.7, spec: carSpec(0.45, 0.25, 0.7, 14, 1.8, 2.4) },
  { name: "挖掘机", url: "./models/world/vehicles/tracked_excavator.glb", length: 4.6, spec: carSpec(2.4, 2.8, 4.6, 12, 2, 0.5) },
  { name: "推土机", url: "./models/world/vehicles/tracked_bulldozer.glb", length: 4.8, spec: carSpec(2.7, 2.2, 4.8, 10, 1.8, 0.45) },
  { name: "工程自卸车", url: "./models/world/vehicles/site_dumper.glb", length: 5.1, spec: carSpec(2.5, 2.8, 5.1, 18, 2.4, 0.6) },
  { name: "拖拉机", url: "./models/world/vehicles/farm_tractor.glb", length: 4.2, spec: carSpec(2, 2.2, 4.2, 20, 2.5, 0.65) },
];

export interface VehicleControllerOpts {
  scene: THREE.Scene;
  createVehicle: (x: number, z: number, heading: number, spec: VehicleSpec) => VehicleBodyLike;
  spawn: { x: number; z: number; heading: number };
  getPlayerPos: () => Vec3Like;
  resolveSpawn?: (position: Vec3Like, spec: VehicleSpec) => { x: number; z: number; heading: number; floorY?: number } | null;
  groundHeightAt?: (x: number, z: number) => number;
  exitFloor?: (x: number, z: number, floorY: number) => number | null;
  recoverEmbedded?: (position: Vec3Like, heading: number, spec: VehicleSpec) =>
    { x: number; z: number; heading: number; floorY: number } | null;
  onRecover?: () => void;
  warmObject?: (object: THREE.Object3D, ready: () => void) => void;
  boost?: () => boolean;
  carGlbUrl?: string;
  /** Actor group used as the visible rider for two-wheel and board modes. */
  rider?: THREE.Object3D;
  stick?: { readonly current: { x: number; y: number } };
  autoForward?: () => boolean;
  onStopAutoForward?: () => void;
  onEnter?: (riderMounted: boolean) => void;
  onExit?: () => void;
}

export interface VehicleController {
  readonly driving: boolean;
  readonly meshKind: "glb" | "primitive" | "loading";
  readonly vehicleName: string;
  readonly body: VehicleBodyLike;
  riderContactPoints(): BikeRiderContactPoints | null;
  alignRiderToSeat(): void;
  /** E near the parked vehicle (<= 4.5 m) enters; E while driving exits. */
  tryEnter(): boolean;
  exit(): boolean;
  /** Where the player steps out after exit() — read right after exit(). */
  getExitPosition(): Vec3Like;
  nearestDistance(playerPos: Vec3Like): number;
  cycleType(): string | null;
  selectType(name: string): string | null;
  availableTypes(): string[];
  update(dt: number): void;
  dispose(): void;
}

const gltfLoader = createGLTFLoader();
const remoteRideTemplates = new Map<string, Promise<THREE.Group | null>>();

/** Load the same authored vehicle mesh used by the local ride controller for
 * remote players. The returned model shares cached GPU resources. */
export async function createRemoteRideVisual(name: string): Promise<THREE.Group | null> {
  const ride = RIDE_TYPES.find((item) => item.name === name);
  if (!ride) return null;
  let pending = remoteRideTemplates.get(ride.name);
  if (!pending) {
    pending = gltfLoader.loadAsync(ride.url).then((gltf) => {
      const model = gltf.scene;
      simplifyVehicleGlass(model);
      const sourceSize = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
      if (sourceSize.x > sourceSize.z * 1.12) model.rotation.y = -Math.PI / 2;
      if (ride.reverseModel) model.rotation.y += Math.PI;
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      if (ride.railModel) {
        model.scale.set(
          ride.spec.width / Math.max(0.001, size.x),
          ride.spec.height / Math.max(0.001, size.y),
          ride.length / Math.max(0.001, size.z),
        );
      } else {
        model.scale.multiplyScalar(ride.length / Math.max(0.001, size.x, size.z));
      }
      const scaled = new THREE.Box3().setFromObject(model);
      const center = scaled.getCenter(new THREE.Vector3());
      model.position.set(-center.x, -scaled.min.y, -center.z);
      batchVehicleBody(model);
      model.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.isMesh) mesh.receiveShadow = true;
      });
      const visual = new THREE.Group();
      const inner = new THREE.Group();
      inner.rotation.y = Math.PI / 2;
      inner.add(model);
      if (ride.url === CAR_GLB_URL) {
        finishSedan(model, inner, ride.name === "出租车" ? "taxi" : ride.name.startsWith("RoboTaxi") ? "robotaxi" : "private", ride.length);
      }
      visual.add(inner);
      return visual;
    }).catch((error: unknown) => {
      console.warn(`[world2] remote vehicle GLB unavailable (${ride.url})`, error);
      return null;
    });
    remoteRideTemplates.set(ride.name, pending);
  }
  const template = await pending;
  return template?.clone(true) ?? null;
}

function primitiveCar(): THREE.Group {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: 0x2f6fb5, roughness: 0.4, metalness: 0.3 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1c2733, roughness: 0.6 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fc4d8, roughness: 0.15, metalness: 0.4 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.55, 4.2), paint);
  body.position.y = 0.55;
  body.castShadow = true;
  g.add(body);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 2.0), glass);
  cabin.position.set(0, 1.05, -0.2);
  cabin.castShadow = true;
  g.add(cabin);
  const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 16);
  for (const [x, z] of [[-0.85, 1.35], [0.85, 1.35], [-0.85, -1.35], [0.85, -1.35]] as const) {
    const wheel = new THREE.Mesh(wheelGeo, dark);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(x, 0.34, z);
    wheel.castShadow = true;
    g.add(wheel);
  }
  return g;
}

export function createVehicleController(opts: VehicleControllerOpts): VehicleController {
  let selectedIndex = 0;
  const initialRide = RIDE_TYPES[selectedIndex]!;
  const resolved = opts.resolveSpawn?.(opts.getPlayerPos(), initialRide.spec);
  const initialSpawn = resolved ?? opts.spawn;
  const body = opts.createVehicle(initialSpawn.x, initialSpawn.z, initialSpawn.heading, initialRide.spec);
  if (resolved?.floorY) body.place(resolved.x, resolved.z, resolved.heading, resolved.floorY);
  body.setParked?.(true);
  const group = new THREE.Group();
  // The car model is built length-along-Z (Kenney kit / primitive);
  // physics forward at heading 0 is +x, so the model lives in an inner
  // group turned 90° (rotation.y = π/2 maps +z to +x). Assumption: the
  // model's front is its +z end (MapView's fittedClone treats +Z as
  // forward the same way); if the car drives backwards in the browser,
  // flip this to -π/2.
  const inner = new THREE.Group();
  inner.rotation.y = Math.PI / 2;
  group.add(inner);
  const crackShape = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([
    -0.13, 0.05, 0, 0.02, -0.03, 0, 0.02, -0.03, 0, 0.14, 0.025, 0,
    -0.09, 0.014, 0, -0.25, -0.09, 0, 0.04, -0.025, 0, 0.21, -0.08, 0,
    0.015, -0.03, 0, -0.01, -0.125, 0,
  ], 3));
  const crackMaterial = new THREE.LineBasicMaterial({ color: 0xbfc3bc, transparent: true, opacity: 0.5 });
  const scrape = new THREE.LineSegments(crackShape, crackMaterial);
  scrape.visible = false;
  inner.add(scrape);
  let damage = 0;
  let lastHitTime = 0;
  const sparksGeometry = new THREE.BufferGeometry();
  const sparksPositions = new Float32Array(20 * 3);
  const velocities = new Float32Array(sparksPositions.length);
  const sparksAttribute = new THREE.BufferAttribute(sparksPositions, 3).setUsage(THREE.DynamicDrawUsage);
  sparksGeometry.setAttribute("position", sparksAttribute);
  const sparkMaterial = new THREE.PointsMaterial({ size: 0.07, color: 0xffb255, transparent: true, depthWrite: false });
  const sparks = new THREE.Points(sparksGeometry, sparkMaterial);
  sparks.frustumCulled = false;
  sparks.visible = false;
  opts.scene.add(sparks);
  let sparksTime = 0;
  opts.scene.add(group);
  let meshKind: VehicleController["meshKind"] = "loading";
  let disposed = false;
  let modelRoot: THREE.Object3D | null = null;
  let crankPivot: THREE.Group | null = null;
  let bicycleFork: THREE.Group | null = null;
  let pedalPlatforms: THREE.Object3D[] = [];
  let wheelRig: ReturnType<typeof createVehicleWheelRig> | null = null;
  let mountPoint: THREE.Vector3 | null = null;
  let bikeContacts: VehicleContacts | null = null;
  let pedalPhase = 0;
  let loadSerial = 0;
  // Controller-owned prepared models: retain three recent rides, including
  // their rig nodes. Never share these mutable scenes with NPC controllers.
  const modelCache = new Map<string, {
    model: THREE.Object3D;
    crank: THREE.Group | null;
    fork: THREE.Group | null;
    pedals: THREE.Object3D[];
    wheels: ReturnType<typeof createVehicleWheelRig>;
    seat: THREE.Vector3 | null;
    contacts: VehicleContacts | null;
  }>();
  const loadingRides = new Set<THREE.Object3D>();
  const detachModel = () => {
    if (!modelRoot) return;
    inner.remove(modelRoot);
    if (![...modelCache.values()].some((entry) => entry.model === modelRoot)) {
      disposeVehicleModel(modelRoot);
    }
    modelRoot = null;
  };
  const loadRideModel = (ride: RideDef) => {
    const serial = ++loadSerial;
    meshKind = "loading";
    detachModel();
    crankPivot = null;
    bicycleFork = null;
    pedalPlatforms = [];
    wheelRig = null;
    mountPoint = null;
    bikeContacts = null;
    pedalPhase = 0;
    const cached = modelCache.get(ride.name);
    if (cached) {
      modelCache.delete(ride.name);
      modelCache.set(ride.name, cached);
      modelRoot = cached.model;
      crankPivot = cached.crank;
      bicycleFork = cached.fork;
      pedalPlatforms = cached.pedals;
      wheelRig = cached.wheels;
      mountPoint = cached.seat;
      bikeContacts = cached.contacts;
      if (crankPivot) crankPivot.rotation.x = 0;
      inner.add(modelRoot);
      meshKind = "glb";
      return;
    }
    void gltfLoader.loadAsync(ride.url).then((gltf) => {
      if (disposed || serial !== loadSerial) {
        disposeVehicleModel(gltf.scene);
        return;
      }
      const model = gltf.scene;
      simplifyVehicleGlass(model);
      const sourceBox = new THREE.Box3().setFromObject(model);
      const sourceSize = sourceBox.getSize(new THREE.Vector3());
      // Convert models authored lengthwise along X to our local +Z forward.
      if (sourceSize.x > sourceSize.z * 1.12) model.rotation.y = -Math.PI / 2;
      if (ride.reverseModel) model.rotation.y += Math.PI;
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const longest = Math.max(size.x, size.z);
      let modelScaleY = 1;
      if (ride.railModel) {
        model.scale.set(
          ride.spec.width / Math.max(0.001, size.x),
          ride.spec.height / Math.max(0.001, size.y),
          ride.length / Math.max(0.001, size.z),
        );
      } else {
        const k = ride.length / Math.max(0.001, longest);
        modelScaleY = k;
        model.scale.multiplyScalar(k);
      }
      const box2 = new THREE.Box3().setFromObject(model);
      const c = box2.getCenter(new THREE.Vector3());
      model.position.set(-c.x, -box2.min.y, -c.z);
      const fitted = new THREE.Group();
      fitted.add(model);
      fitted.updateMatrixWorld(true);
      const bindings = buildRideContacts(fitted, model, ride.url === CAR_GLB_URL ? "driver" : ride.name);
      const wheels = createVehicleWheelRig(fitted, model);
      if (ride.url === CAR_GLB_URL) {
        finishSedan(model, fitted, ride.name === "出租车" ? "taxi" : ride.name.startsWith("RoboTaxi") ? "robotaxi" : "private", ride.length);
      }
      batchVehicleBody(model);
      if (bindings.fork) wheels.bindFrontAxleTo(bindings.fork);
      fitted.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.castShadow = true;
          m.receiveShadow = true;
        }
      });
      if (ride.name.startsWith("RoboTaxi")) {
        const lidar = new THREE.Group();
        lidar.position.y = Math.max(1.2, size.y * modelScaleY * 0.78);
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.08, 16), new THREE.MeshStandardMaterial({ color: 0x202b34, metalness: 0.65, roughness: 0.35 }));
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.11, 16), new THREE.MeshStandardMaterial({ color: 0x4edbe0, emissive: 0x0b6870, emissiveIntensity: 1.2, metalness: 0.3, roughness: 0.2 }));
        lens.position.y = 0.08;
        base.castShadow = lens.castShadow = true;
        lidar.add(base, lens);
        model.add(lidar);
      }
      loadingRides.add(fitted);
      const attach = () => {
        if (!loadingRides.delete(fitted)) return;
        if (disposed || serial !== loadSerial) {
          disposeVehicleModel(fitted);
          return;
        }
        bikeContacts = bindings.contacts;
        mountPoint = bindings.seat;
        crankPivot = bindings.crank;
        bicycleFork = bindings.fork;
        pedalPlatforms = bindings.pedals;
        wheelRig = wheels;
        inner.add(fitted);
        modelRoot = fitted;
        modelCache.set(ride.name, {
          model: fitted, crank: crankPivot, fork: bicycleFork, pedals: pedalPlatforms,
          wheels, seat: mountPoint, contacts: bikeContacts,
        });
        while (modelCache.size > 3) {
          const oldest = modelCache.keys().next().value!;
          disposeVehicleModel(modelCache.get(oldest)!.model);
          modelCache.delete(oldest);
        }
        meshKind = "glb";
      };
      if (opts.warmObject) opts.warmObject(fitted, attach);
      else attach();
    }).catch((error: unknown) => {
      if (disposed || serial !== loadSerial) return;
      console.warn(`[world2] vehicle GLB unavailable (${ride.url})`, error);
      if (selectedIndex === 0) {
        modelRoot = primitiveCar();
        inner.add(modelRoot);
      }
      meshKind = "primitive";
    });
  };
  loadRideModel(initialRide);

  const rideAudio = createTransportAudio();
  const keys = new Set<string>();
  let driving = false;
  let riderMounted = false;
  const standingScale = opts.rider?.scale.clone();
  const exitPos = { x: opts.spawn.x, y: 0, z: opts.spawn.z };
  const onKeyDown = (e: KeyboardEvent) => {
    const key = e.key.toLowerCase();
    if (e.defaultPrevented || (e.target instanceof HTMLElement &&
      (e.target.isContentEditable || e.target.matches("input, textarea, select") ||
        e.target.matches("button") && (key === " " || key === "enter")))) return;
    if (key === "h" && driving && !e.repeat) {
      wakeSound();
      sfx("horn");
    }
    keys.add(key);
  };
  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.key.toLowerCase());
  };
  const clearKeys = () => keys.clear();
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", clearKeys);

  const previousPosition = new THREE.Vector3();
  const syncMesh = () => {
    const p = body.renderPosition?.() ?? body.position();
    group.position.set(p.x, p.y - RIDE_TYPES[selectedIndex]!.spec.height / 2, p.z);
    // Physics heading 0 = +x east; three rotation.y = -heading (see above).
    group.rotation.y = -(body.renderHeading?.() ?? body.heading());
  };
  syncMesh();
  let nextRecoveryCheck = 0;
  const recoverEmbedded = () => {
    const safe = opts.recoverEmbedded?.(body.position(), body.heading(), RIDE_TYPES[selectedIndex]!.spec);
    if (!safe) return;
    body.place(safe.x, safe.z, safe.heading, safe.floorY);
    syncMesh();
    opts.onRecover?.();
  };

  const controller: VehicleController = {
    get driving() {
      return driving;
    },
    get meshKind() {
      return meshKind;
    },
    get vehicleName() { return RIDE_TYPES[selectedIndex]!.name; },
    riderContactPoints() {
      return bikeContacts ? sampleRideContacts(bikeContacts, RIDE_TYPES[selectedIndex]!.url === CAR_GLB_URL) : null;
    },
    alignRiderToSeat() {
      if (riderMounted && mountPoint && opts.rider) alignRideSeat(opts.rider, mountPoint);
    },
    body,
    nearestDistance(playerPos: Vec3Like) {
      const p = body.position();
      return Math.hypot(playerPos.x - p.x, playerPos.z - p.z);
    },
    cycleType() {
      if (driving) return null;
      return controller.selectType(RIDE_TYPES[(selectedIndex + 1) % RIDE_TYPES.length]!.name);
    },
    selectType(name: string) {
      if (driving) return null;
      const nextIndex = RIDE_TYPES.findIndex((ride) => ride.name === name);
      if (nextIndex < 0) return null;
      const ride = RIDE_TYPES[nextIndex]!;
      const spawn = opts.resolveSpawn?.(opts.getPlayerPos(), ride.spec);
      if (opts.resolveSpawn && !spawn) return null;
      if (selectedIndex !== nextIndex) {
        damage = 0;
        scrape.visible = false;
      }
      selectedIndex = nextIndex;
      body.configure(ride.spec);
      if (spawn) body.place(spawn.x, spawn.z, spawn.heading, spawn.floorY);
      loadRideModel(ride);
      syncMesh();
      return ride.name;
    },
    availableTypes() { return RIDE_TYPES.map((ride) => ride.name); },
    tryEnter() {
      if (driving || meshKind === "loading") return false;
      if (controller.nearestDistance(opts.getPlayerPos()) > 4.5) return false;
      driving = true;
      body.setParked?.(false);
      wakeSound();
      riderMounted = (Boolean(mountPoint) || ["摩托车", "踏板摩托", "自行车", "电动车", "滑板车", "滑板", "轮滑"].includes(RIDE_TYPES[selectedIndex]!.name)) && Boolean(opts.rider);
      if (riderMounted && opts.rider) {
        inner.add(opts.rider);
        const ride = RIDE_TYPES[selectedIndex]!;
        if (standingScale && ride.url === CAR_GLB_URL) {
          // Crop-top haircut and accessories extend above the head joint.
          // This cabin's scale is set by its seat-to-headlining clearance.
          opts.rider.scale.copy(standingScale).multiplyScalar(0.69);
        }
        opts.rider.position.set(0, Math.max(0.06, ride.spec.height * 0.07), -0.12);
        if (mountPoint) opts.rider.position.copy(mountPoint).add(new THREE.Vector3(0, -0.70, 0.028));
        // Preserve the bicycle's established forward alignment. The character
        // root faces the fitted vehicle's +Z heading in this rig; rotating it
        // by PI here put the rider's hands and knees toward the rear wheel.
        opts.rider.rotation.set(0, 0, 0);
        opts.rider.visible = true;
      }
      opts.onEnter?.(riderMounted);
      return true;
    },
    exit() {
      if (!driving) return false;
      recoverEmbedded();
      const ride = RIDE_TYPES[selectedIndex]!;
      const p = body.position();
      const floorY = Math.max(0, p.y - ride.spec.height / 2);
      const h = body.heading();
      const sideX = -Math.sin(h), sideZ = Math.cos(h);
      const forwardX = Math.cos(h), forwardZ = Math.sin(h);
      const side = ride.spec.width / 2 + 0.78;
      const length = ride.spec.length / 2 + 0.85;
      const candidates = [[side, 0.2], [-side, 0.2], [side, -ride.spec.length * 0.35],
        [-side, -ride.spec.length * 0.35], [0, -length], [0, length], [side, -length], [-side, -length]];
      let out: Vec3Like | undefined;
      for (const [across, along] of candidates) {
        const x = p.x + sideX * across! + forwardX * along!;
        const z = p.z + sideZ * across! + forwardZ * along!;
        // At road level, sample the floor at the landing point. Preserve a
        // bridge deck only when the parked vehicle is above the terrain.
        const deck = floorY > (opts.groundHeightAt?.(p.x, p.z) ?? 0) + 0.35 ? floorY : 0;
        const y = opts.exitFloor ? opts.exitFloor(x, z, deck) : floorY;
        if (y === null) continue;
        out = { x, y, z };
        break;
      }
      if (!out) {
        body.drive(0, 0, true);
        return false;
      }
      driving = false;
      body.setParked?.(true);
      rideAudio.dispose();
      body.drive(0, 0, true);
      if (riderMounted && opts.rider) {
        opts.scene.add(opts.rider);
        if (standingScale) opts.rider.scale.copy(standingScale);
        opts.rider.visible = true;
        riderMounted = false;
      }
      opts.onExit?.();
      // The caller (World2App) respawns the player capsule at the exit
      // position (getExitPosition) right after exit() returns true —
      // the physics contract has no teleport.
      exitPos.x = out.x;
      exitPos.y = out.y;
      exitPos.z = out.z;
      return true;
    },
    getExitPosition() {
      return { ...exitPos };
    },
    update(dt: number) {
      const now = performance.now();
      if (now >= nextRecoveryCheck) {
        nextRecoveryCheck = now + 280;
        recoverEmbedded();
      }
      if (sparks.visible) {
        sparksTime -= dt;
        sparks.visible = sparksTime > 0;
        sparkMaterial.opacity = Math.max(0, sparksTime / 0.34);
        for (let i = 0; i < sparksPositions.length; i += 3) {
          for (let j = 0; j < 3; j++) sparksPositions[i + j]! += velocities[i + j]! * dt;
          velocities[i + 1]! -= 9.8 * dt;
        }
        sparksAttribute.needsUpdate = true;
      }
      if (!driving) {
        const position = body.position();
        const groundHeight = opts.groundHeightAt;
        if (groundHeight) {
          const spec = RIDE_TYPES[selectedIndex]!.spec;
          const heading = body.heading();
          const cos = Math.cos(heading), sin = Math.sin(heading);
          let floor = groundHeight(position.x, position.z);
          for (const along of [-spec.length / 2, spec.length / 2]) {
            for (const across of [-spec.width / 2, spec.width / 2]) {
              floor = Math.max(floor, groundHeight(position.x + along * cos - across * sin, position.z + along * sin + across * cos));
            }
          }
          // A fixed parked body cannot settle when a higher slope tile streams in.
          // Only lift it, since the terrain height excludes elevated decks.
          if (floor > position.y - spec.height / 2 + 0.04) body.place(position.x, position.z, heading, floor);
        }
        syncMesh();
        return;
      }
      let throttle = opts.stick?.current.y ?? 0;
      let steer = opts.stick?.current.x ?? 0;
      const brake = keys.has(" ");
      const reverse = keys.has("s") || keys.has("arrowdown");
      const automatic = opts.autoForward?.() === true;
      if (automatic && (reverse || brake || throttle < -0.12)) opts.onStopAutoForward?.();
      if (keys.has("w") || keys.has("arrowup") || (automatic && !reverse && !brake && throttle >= -0.12)) throttle += 1;
      if (reverse) throttle -= 1;
      if (keys.has("a") || keys.has("arrowleft")) steer -= 1;
      if (keys.has("d") || keys.has("arrowright")) steer += 1;
      const name = RIDE_TYPES[selectedIndex]!.name;
      const voice = /^(自行车|电助力自行车|滑板车|滑板|轮滑)$/.test(name) ? "bicycle"
        : name === "电动车" ? "electric" : name.includes("摩托") ? "motorcycle"
        : RIDE_TYPES[selectedIndex]!.railModel ? "rail" : "car";
      rideAudio.update(voice, body.speedKmh());
      body.drive(steer, throttle, brake, keys.has("shift") || opts.boost?.() === true);
      previousPosition.copy(group.position);
      syncMesh();
      const hit = body.consumeImpact?.() ?? 0;
      if (Math.abs(hit) > 2.25 && now - lastHitTime > 350) {
        lastHitTime = now;
        damage = Math.min(1, damage + Math.abs(hit) * 0.13);
        const ride = RIDE_TYPES[selectedIndex]!;
        scrape.position.set(ride.spec.width * 0.23, ride.spec.height * 0.46, Math.sign(hit) * (ride.length / 2 + 0.005));
        scrape.rotation.y = hit < 0 ? Math.PI : 0;
        scrape.scale.setScalar(0.58 + damage * 0.52);
        scrape.visible = true;
        const position = inner.localToWorld(scrape.position.clone());
        for (let i = 0; i < sparksPositions.length; i += 3) {
          sparksPositions.set([position.x, position.y, position.z], i);
          velocities.set([(Math.random() - 0.5) * 3.9, 0.8 + Math.random() * 2.4, (Math.random() - 0.5) * 3.9], i);
        }
        sparksTime = 0.34;
        sparks.visible = true;
        sparksAttribute.needsUpdate = true;
        playVehicleImpact(Math.abs(hit));
      }
      const dx = group.position.x - previousPosition.x;
      const dz = group.position.z - previousPosition.z;
      const distance = dx * Math.cos(group.rotation.y) - dz * Math.sin(group.rotation.y);
      const displacement = Math.abs(distance) < 5 ? distance : 0;
      wheelRig?.update(displacement, steer, dt);
      if (bicycleFork) bicycleFork.rotation.y = THREE.MathUtils.damp(bicycleFork.rotation.y, -steer * 0.42, 12, dt);
      if (crankPivot) {
        const cadence = throttle > 0.03 && displacement > 0.0002
          ? THREE.MathUtils.clamp(body.speedKmh() / 12, 0.25, 1.65) : 0;
        pedalPhase = (pedalPhase + dt * cadence * Math.PI * 2) % (Math.PI * 2);
        crankPivot.rotation.x = pedalPhase;
        for (const platform of pedalPlatforms) platform.rotation.x = -pedalPhase;
      }
    },
    dispose() {
      disposed = true;
      rideAudio.dispose();
      opts.scene.remove(sparks);
      sparksGeometry.dispose();
      sparkMaterial.dispose();
      crackShape.dispose();
      crackMaterial.dispose();
      loadSerial++;
      detachModel();
      for (const cached of modelCache.values()) disposeVehicleModel(cached.model);
      for (const model of loadingRides) disposeVehicleModel(model);
      loadingRides.clear();
      modelCache.clear();
      if (opts.rider && opts.rider.parent !== opts.scene) opts.scene.add(opts.rider);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", clearKeys);
      opts.scene.remove(group);
    },
  };
  return controller;
}

/** Only for scenes owned by this controller, never shared templates. */
function disposeVehicleModel(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    geometries.add(mesh.geometry);
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) textures.add(value);
      }
    }
  });
  for (const texture of textures) texture.dispose();
  for (const material of materials) material.dispose();
  for (const geometry of geometries) geometry.dispose();
}
