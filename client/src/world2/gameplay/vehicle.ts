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
import { createTransportAudio, playVehicleImpact, wakeSound } from "../../sound";
import { createGLTFLoader } from "./modelLoader";
import { batchVehicleBody, createVehicleWheelRig, simplifyVehicleGlass } from "./vehicleRig";
import type { BikeRiderContactPoints, Vec3Like } from "./character";
import { alignRideSeat, buildRideContacts, fitCabinRiderScale, sampleRideContacts, UTILITY_STEERING, type VehicleContacts } from "./rideContacts";
import { computeOpenPilotLateral, LongitudinalPidController, planLocalRoadChain, sampleRouteLookahead, type AvPoint2D, type RouteProjection } from "./openPilotL4";
import { DETAILED_SEDAN_URL, fitSedanSteering, fitSedanWipers, finishSedan, SEDAN_WIPER_PIVOT, SEDAN_WIPER_ORIENTATION } from "./sedanFinish";
import { matchesKeyAction } from "./keybindings";
import { createDozerSoil } from "./dozerSoil";
import { PLAYER_HEIGHT, type VehicleSpec } from "../physics";
import { roadWidth } from "../render/roads";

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
  setCollisionGroups?(groups: number): void;
  setParked?(parked: boolean): void;
  setEnabled?(enabled: boolean): void;
  configure(spec: VehicleSpec): void;
  place(x: number, z: number, heading: number, floorY?: number): void;
  liftToFloor?(floorY: number): void;
  snapToFloor?(floorY: number): void;
}

export const VEHICLE_TOP_SPEED_KMH = 40;
export const CAR_GLB_URL = DETAILED_SEDAN_URL;

interface RideDef {
  name: string;
  url: string;
  length: number;
  spec: VehicleSpec;
  reverseModel?: boolean;
  railModel?: boolean;
  watercraft?: "speedboat" | "yacht";
  luxuryStyle?: {
    paintHex: number;
    accentHex: number;
    gtWing?: boolean;
    hoodOrnament?: boolean;
    wideStance?: boolean;
  };
}
const isHighResSedanRide = (ride: RideDef): boolean =>
  !ride.watercraft && (ride.url === CAR_GLB_URL || ride.url.endsWith("graphite-sedan.glb"));
export const ARMORED_RIDE_NAME = "装甲巡逻车";
const armoredSpec = (length: number): VehicleSpec => ({
  width: 2.72, height: 2.72, length, maxSpeedKmh: 46, acceleration: 3.4, steerRate: 0.68, massKg: 15000,
});
const carSpec = (width: number, height: number, length: number, maxSpeedKmh: number, acceleration: number, steerRate: number): VehicleSpec => ({ width, height, length, maxSpeedKmh, acceleration, steerRate });
const RIDE_TYPES: RideDef[] = [
  // GTA 6 realistic proportions (~4.65 m sedan / ~1.44 m roof vs ~1.8 m character)
  // All player land vehicles use high-detail multi-material GLBs (51k street-optimized sedan);
  // watercraft use custom clearcoat PBR hulls with animated wake foam & wave bobbing.
  { name: "轿车", url: CAR_GLB_URL, length: 4.65, spec: carSpec(1.92, 1.44, 4.65, 48, 7.2, 1.15), reverseModel: true },
  {
    name: "法拉利红 · 湾区超跑 GT",
    url: "./models/vehicles/mid-engine-supercar-street.glb",
    length: 4.58,
    spec: carSpec(2.02, 1.24, 4.58, 86, 12.2, 1.44),
    luxuryStyle: { paintHex: 0xc8102e, accentHex: 0x11151d, gtWing: true, wideStance: true },
  },
  {
    name: "兰博基尼黄 · 飓风超跑",
    url: "./models/vehicles/rear-engine-sports-coupe-street.glb",
    length: 4.56,
    spec: carSpec(2.04, 1.22, 4.56, 90, 12.8, 1.46),
    luxuryStyle: { paintHex: 0xf5b800, accentHex: 0x161922, gtWing: true, wideStance: true },
  },
  {
    name: "蒂芙尼蓝 · 保时捷 Taycan",
    url: "./models/vehicles/electric-fastback-street.glb",
    length: 4.78,
    spec: carSpec(1.98, 1.32, 4.78, 82, 11.4, 1.38),
    luxuryStyle: { paintHex: 0x2ec4b6, accentHex: 0x0f172a, gtWing: false, wideStance: true },
  },
  {
    name: "珠光白 · 迈巴赫 S680",
    url: "./models/vehicles/luxury-limousine-street.glb",
    length: 5.08,
    spec: carSpec(1.96, 1.48, 5.08, 74, 9.6, 1.24),
    luxuryStyle: { paintHex: 0xf4f6fb, accentHex: 0xd4af37, hoodOrnament: true },
  },
  {
    name: "曜石金 · 劳斯莱斯幻影",
    url: "./models/vehicles/luxury-limousine-street.glb",
    length: 5.22,
    spec: carSpec(2.00, 1.54, 5.22, 70, 9.2, 1.18),
    luxuryStyle: { paintHex: 0x10141c, accentHex: 0xe6c15a, hoodOrnament: true },
  },
  { name: "前海超跑 GT", url: "./models/vehicles/grand-tourer-street.glb", length: 4.62, spec: carSpec(1.96, 1.30, 4.62, 76, 10.6, 1.38), luxuryStyle: { paintHex: 0x1d4ed8, accentHex: 0x111827, gtWing: true, wideStance: true } },
  { name: "豪华行政商务车", url: "./models/vehicles/passenger-van-street.glb", length: 4.95, spec: carSpec(1.98, 1.85, 4.95, 52, 7.4, 1.15) },
  { name: "治安铁骑警车", url: CAR_GLB_URL, length: 4.65, spec: carSpec(1.92, 1.48, 4.65, 64, 8.8, 1.28), reverseModel: true },
  { name: ARMORED_RIDE_NAME, url: "./models/vehicles/armored-carrier-street.glb", length: 7.4, spec: armoredSpec(7.4) },
  { name: "湾警特勤冲锋车", url: "./models/vehicles/police-command-truck-street.glb", length: 7.85, spec: carSpec(2.4, 3.34, 7.85, 60, 8.2, 1.22) },
  { name: "出租车", url: CAR_GLB_URL, length: 4.65, spec: carSpec(1.92, 1.46, 4.65, 48, 6.8, 1.15), reverseModel: true },
  { name: "RoboTaxi 无人出租", url: CAR_GLB_URL, length: 4.65, spec: carSpec(1.92, 1.48, 4.65, 46, 6.6, 1.15), reverseModel: true },
  { name: "海湾豪华快艇", url: "", length: 6.8, spec: carSpec(2.35, 1.45, 6.8, 62, 8.5, 1.35), watercraft: "speedboat" },
  { name: "维港豪华游艇", url: "", length: 12.6, spec: carSpec(3.6, 3.1, 12.6, 46, 5.4, 0.85), watercraft: "yacht" },
  { name: "面包车", url: "./models/vehicles/crew-van-street.glb", length: 5.21, spec: carSpec(1.98, 2.11, 5.21, 38, 5, 0.95) },
  { name: "配送货车", url: "./models/vehicles/electric-delivery-street.glb", length: 5.36, spec: carSpec(2.06, 2.54, 5.36, 35, 4.5, 0.9) },
  { name: "货车", url: "./models/vehicles/rigid-box-truck-street.glb", length: 6.57, spec: carSpec(2.4, 3.36, 6.57, 32, 4, 0.8) },
  { name: "大型货车", url: "./models/vehicles/tipper-8x4-street.glb", length: 8.08, spec: carSpec(2.54, 3.21, 8.08, 28, 3.4, 0.65) },
  { name: "城市公交", url: "./models/vehicles/city-bus-street.glb", length: 12.17, spec: carSpec(2.6, 3.19, 12.17, 32, 3.8, 0.7) },
  { name: "双层观光巴士", url: "./models/vehicles/double-decker-bus-street.glb", length: 11.13, spec: carSpec(2.6, 4.35, 11.13, 36, 4.2, 0.72) },
  { name: "地铁列车", url: "./models/train/gba-metro-car.glb?v=2", length: 14.8, spec: carSpec(3.0, 3.8, 14.8, 80, 5, 0.32), railModel: true },
  { name: "高铁列车", url: "./models/train/gba-hsr-cr400af.glb?v=2", length: 16.8, spec: carSpec(3.32, 4.0, 16.8, 160, 7, 0.28), railModel: true },
  { name: "摩托车", url: "./models/vehicles/sport-touring-motorcycle-street.glb", length: 2.1, spec: carSpec(0.85, 1.45, 2.1, 55, 7, 1.7) },
  { name: "重机街跑摩托", url: "./models/world/vehicles/sport-motorcycle.glb", length: 2.15, spec: carSpec(0.86, 1.42, 2.15, 62, 8.2, 1.75) },
  { name: "踏板摩托", url: "./models/vehicles/vino-scooter-street.glb", length: 1.8, spec: carSpec(0.75, 1.25, 1.8, 48, 5.5, 1.6) },
  { name: "自行车", url: "./models/vehicles/city-bicycle.glb", length: 1.8, spec: carSpec(0.65, 1.55, 1.8, 22, 2.4, 1.7) },
  { name: "电动车", url: "./models/vehicles/vino-scooter-street.glb", length: 1.76, spec: carSpec(0.74, 1.25, 1.76, 38, 6.8, 1.85) },
  { name: "电助力自行车", url: "./models/vehicles/ebike.glb", length: 1.8, spec: carSpec(0.7, 1.5, 1.8, 25, 3.1, 1.5) },
  { name: "挖掘机", url: "./models/vehicles/excavator-street.glb", length: 4.6, spec: carSpec(2.4, 2.8, 4.6, 12, 2, 0.5) },
  { name: "推土机", url: "./models/vehicles/bulldozer-rigged.glb?v=5", length: 4.8, spec: { ...carSpec(2.7, 2.2, 4.8, 12, 2.9, 0.92), tracked: true } },
  { name: "拖拉机", url: "./models/vehicles/tractor-street.glb", length: 4.2, spec: carSpec(2, 2.2, 4.2, 20, 2.5, 0.65) },
];

export interface VehicleControllerOpts {
  scene: THREE.Scene;
  createVehicle: (x: number, z: number, heading: number, spec: VehicleSpec) => VehicleBodyLike;
  spawn: { x: number; z: number; heading: number };
  getPlayerPos: () => Vec3Like;
  getTimeOfDay?: () => number;
  resolveSpawn?: (position: Vec3Like, spec: VehicleSpec) => { x: number; z: number; heading: number; floorY?: number } | null;
  inRoadTunnel?: () => boolean;
  groundHeightAt?: (x: number, z: number) => number;
  shoreHeightAt?: (x: number, z: number) => number;
  exitFloor?: (x: number, z: number, floorY: number) => number | null;
  recoverEmbedded?: (position: Vec3Like, heading: number, spec: VehicleSpec) =>
    { x: number; z: number; heading: number; floorY: number } | null;
  onRecover?: () => void;
  warmObject?: (object: THREE.Object3D, ready: () => void) => void;
  boost?: () => boolean;
  carGlbUrl?: string;
  rightHandDrive?: boolean;
  /** Actor group used as the visible rider for two-wheel and board modes. */
  rider?: THREE.Object3D;
  stick?: { readonly current: { x: number; y: number } };
  autoForward?: () => boolean;
  onStopAutoForward?: () => void;
  /** Optional L4 Autonomous Driving (FSD) path points in world coordinates. */
  getAutopilotRoute?: () => ReadonlyArray<{ x: number; z: number } | readonly [number, number]>;
  /** Optional active destination when route graph is still loading or has a plaza gap. */
  getAutopilotDestination?: () => { x: number; z: number } | null;
  /** Real-time traffic & signal light perception for L4 rule compliance. */
  getAutopilotTraffic?: (pos: { x: number; z: number }, heading: number) => {
    redLightDist: number | null;
    redLightRemainingSec?: number | null;
    leadVehicleDist: number | null;
    leadVehicleSpeedKmh: number;
    leadVehicleLateral: number;
    leftLaneClear: boolean;
    rightLaneClear: boolean;
  };
  /** Nearby static road signs/poles/barriers and pedestrians for L4 collision avoidance. */
  getAutopilotObstacles?: (pos: { x: number; z: number }, radius: number) => ReadonlyArray<{
    x: number;
    z: number;
    radius: number;
    kind: "pedestrian" | "sign" | "pole" | "building";
  }>;
  /** Nearby roads for free-cruise L4 lane keeping when no destination waypoint is set. */
  getElevatedDeckCenter?: (x: number, z: number, floorY?: number) => { x: number; z: number; y: number; dirX: number; dirZ: number; halfW: number } | null;
  getDeckHeightAt?: (x: number, z: number, floorY?: number) => number | null;
  getNearbyRoads?: () => ReadonlyArray<{ kind: string; points: [number, number][]; layer?: number; bridge?: string | null; widthM?: number | null }>;
  /** Shoreline / coastal water geofence so L4 Autopilot NEVER drives into water. */
  isWater?: (x: number, z: number) => boolean;
  /** Building footprint check so L4 Autopilot steers around walls instead of colliding. */
  isBlocked?: (x: number, z: number, radius?: number) => boolean;
  onAutopilotArrive?: () => void;
  onHorn?: (pos: { x: number; z: number }) => void;
  onDozerWork?: (pos: { x: number; z: number }) => void;
  onEnter?: (riderMounted: boolean) => void;
  onExit?: () => void;
}

export interface AutopilotTelemetry {
  active: boolean;
  modeLabel: string;
  targetSpeedKmh: number;
  remainingMeters: number;
  steerAngleDeg: number;
}

export interface VehicleController {
  readonly driving: boolean;
  readonly inRoadTunnel?: boolean;
  readonly meshKind: "glb" | "primitive" | "loading";
  readonly vehicleName: string;
  readonly vehicleSpec: VehicleSpec;
  readonly body: VehicleBodyLike;
  readonly carGroup: THREE.Group;
  /** Smoothed camera focus point (damps bridge ramp triangle-seam vertical micro-jitter). */
  cameraFocus?(): Vec3Like;
  readonly autopilot: boolean;
  setAutopilot(enabled: boolean): boolean;
  toggleAutopilot(): boolean;
  autopilotTelemetry(): AutopilotTelemetry;
  riderContactPoints(): BikeRiderContactPoints | null;
  alignRiderToSeat(): void;
  /** Re-syncs rider scale, cabin headroom/prop clearance & seat lock after live Character Studio edits. */
  syncRiderFit(): void;
  setRider(rider: THREE.Object3D | undefined): void;
  /** E near the parked vehicle (<= 4.5 m) enters; E while driving exits. */
  tryEnter(): boolean;
  /** GTA-style instant carjack boarding at a hijacked ambient traffic pose. */
  boardAtPose(x: number, z: number, heading: number, rideTypeName?: string, appearance?: { visual: THREE.Object3D; seat?: THREE.Vector3 | null; floorY?: number; length?: number; armored?: boolean }): boolean;
  /** True when the active ride is a speedboat or yacht. */
  readonly isWatercraft: boolean;
  aimMountedWeapon(target: THREE.Vector3, dt: number): { origin: THREE.Vector3; direction: THREE.Vector3 } | null;
  exit(options?: { escorted?: boolean }): boolean;
  previewExitPosition(): Vec3Like | null;
  /** Where the player steps out after exit() — read right after exit(). */
  getExitPosition(): Vec3Like;
  nearestDistance(playerPos: Vec3Like): number;
  cycleType(): string | null;
  selectType(name: string): string | null;
  availableTypes(): string[];
  stow?(): boolean;
  isStowed?(): boolean;
  setPedalInput?(gas: boolean, brake: boolean): void;
  cycleHeadlights?(): "off" | "low" | "high";
  getHeadlightMode?(): "off" | "low" | "high";
  toggleWipers?(): boolean;
  getWipersOn?(): boolean;
  toggleDoor?(): boolean;
  getDoorOpen?(): boolean;
  honkHorn?(): void;
  toggleDozerBlade(): boolean;
  placeDozerSoil(): boolean;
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
      if (isHighResSedanRide(ride)) {
        fitSedanSteering(model);
        fitSedanWipers(model);
      }
      if (ride.name !== ARMORED_RIDE_NAME) batchVehicleBody(model);
      model.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.isMesh) mesh.receiveShadow = true;
      });
      const visual = new THREE.Group();
      const inner = new THREE.Group();
      inner.rotation.y = Math.PI / 2;
      inner.add(model);
      const isHighResSedan = ride.url === CAR_GLB_URL || ride.url.endsWith("graphite-sedan.glb");
      if (isHighResSedan) {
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

/**
 * High-detail multi-material PBR watercraft (speedboat / luxury flybridge yacht)
 * built along +Z forward with clearcoat gelcoat hull, teakwood deck, tinted wraparound
 * marine glass, chrome railings, navigation lights, and twin outboard/stern drives.
 */
function buildWatercraftMesh(kind: "speedboat" | "yacht"): { root: THREE.Group; seat: THREE.Vector3 } {
  const root = new THREE.Group();
  const isYacht = kind === "yacht";
  const hullLen = isYacht ? 12.6 : 6.8;
  const hullW = isYacht ? 3.55 : 2.3;
  const hullH = isYacht ? 1.45 : 0.92;

  const gelcoatWhite = new THREE.MeshPhysicalMaterial({
    color: 0xf6f8fb, roughness: 0.16, metalness: 0.08, clearcoat: 0.9, clearcoatRoughness: 0.12,
  });
  const navyAccent = new THREE.MeshPhysicalMaterial({
    color: isYacht ? 0x102542 : 0x0f3b6e, roughness: 0.22, metalness: 0.28, clearcoat: 0.85,
  });
  const teakWood = new THREE.MeshStandardMaterial({
    color: 0xa67449, roughness: 0.62, metalness: 0.04,
  });
  const marineGlass = new THREE.MeshPhysicalMaterial({
    color: 0x0b1f33, roughness: 0.08, metalness: 0.35, transparent: true, opacity: 0.78, clearcoat: 1.0,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe6edf4, roughness: 0.14, metalness: 0.92,
  });
  const cushionMat = new THREE.MeshStandardMaterial({
    color: 0xf1ece1, roughness: 0.72, metalness: 0.02,
  });
  const engineMat = new THREE.MeshStandardMaterial({
    color: 0x1a2029, roughness: 0.32, metalness: 0.65,
  });

  // Tapered V-hull shape extruded along Y then oriented so +Z is pointed bow
  const halfW = hullW * 0.5;
  const halfL = hullLen * 0.5;
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-halfW * 0.86, -halfL);
  hullShape.lineTo(halfW * 0.86, -halfL);
  hullShape.quadraticCurveTo(halfW * 1.04, -halfL * 0.05, halfW * 0.88, halfL * 0.38);
  hullShape.quadraticCurveTo(halfW * 0.52, halfL * 0.84, 0, halfL);
  hullShape.quadraticCurveTo(-halfW * 0.52, halfL * 0.84, -halfW * 0.88, halfL * 0.38);
  hullShape.quadraticCurveTo(-halfW * 1.04, -halfL * 0.05, -halfW * 0.86, -halfL);

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: hullH,
    bevelEnabled: true,
    bevelThickness: isYacht ? 0.22 : 0.14,
    bevelSize: isYacht ? 0.18 : 0.12,
    bevelSegments: 4,
    curveSegments: 16,
  });
  hullGeo.rotateX(Math.PI / 2);
  const hull = new THREE.Mesh(hullGeo, gelcoatWhite);
  hull.position.y = hullH + 0.08;
  hull.castShadow = true;
  hull.receiveShadow = true;
  root.add(hull);

  // Navy waterline stripe
  const stripeGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: isYacht ? 0.34 : 0.22,
    bevelEnabled: false,
    curveSegments: 14,
  });
  stripeGeo.rotateX(Math.PI / 2);
  stripeGeo.scale(1.015, 1, 1.012);
  const stripe = new THREE.Mesh(stripeGeo, navyAccent);
  stripe.position.y = hullH * 0.58;
  root.add(stripe);

  // Teakwood deck inset
  const deckGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 0.07,
    bevelEnabled: false,
    curveSegments: 14,
  });
  deckGeo.rotateX(Math.PI / 2);
  deckGeo.scale(0.86, 1, 0.88);
  const deck = new THREE.Mesh(deckGeo, teakWood);
  deck.position.y = hullH + 0.14;
  deck.receiveShadow = true;
  root.add(deck);

  // Swim platform at stern
  const swimDeck = new THREE.Mesh(new THREE.BoxGeometry(hullW * 0.82, 0.12, isYacht ? 1.15 : 0.65), teakWood);
  swimDeck.position.set(0, hullH * 0.48, -halfL - (isYacht ? 0.42 : 0.22));
  root.add(swimDeck);

  // Twin outboard / stern drives
  for (const sx of [-hullW * 0.22, hullW * 0.22]) {
    const motor = new THREE.Mesh(new THREE.BoxGeometry(isYacht ? 0.42 : 0.28, isYacht ? 0.72 : 0.65, isYacht ? 0.62 : 0.42), engineMat);
    motor.position.set(sx, hullH * 0.62, -halfL - (isYacht ? 0.22 : 0.32));
    root.add(motor);
  }

  // Port (red) and Starboard (green) navigation lights
  const portLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xff2a2a, toneMapped: false }),
  );
  portLight.position.set(-halfW * 0.76, hullH + 0.32, halfL * 0.48);
  const stbdLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0x20ff78, toneMapped: false }),
  );
  stbdLight.position.set(halfW * 0.76, hullH + 0.32, halfL * 0.48);
  root.add(portLight, stbdLight);

  if (isYacht) {
    // Luxury multi-deck main salon cabin
    const salon = new THREE.Mesh(new THREE.BoxGeometry(hullW * 0.74, 1.15, hullLen * 0.42), gelcoatWhite);
    salon.position.set(0, hullH + 0.68, -0.35);
    salon.castShadow = true;
    root.add(salon);

    // Panoramic tinted salon glass band
    const salonGlass = new THREE.Mesh(new THREE.BoxGeometry(hullW * 0.76, 0.56, hullLen * 0.38), marineGlass);
    salonGlass.position.set(0, hullH + 0.78, -0.25);
    root.add(salonGlass);

    // Sloped forward windshield
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(hullW * 0.72, 0.72, 1.35), marineGlass);
    windshield.position.set(0, hullH + 0.72, hullLen * 0.16);
    windshield.rotation.x = -0.46;
    root.add(windshield);

    // Upper flybridge helm deck + radar arch
    const flybridge = new THREE.Mesh(new THREE.BoxGeometry(hullW * 0.62, 0.22, hullLen * 0.28), gelcoatWhite);
    flybridge.position.set(0, hullH + 1.32, -0.55);
    root.add(flybridge);

    const arch = new THREE.Mesh(new THREE.TorusGeometry(hullW * 0.32, 0.08, 10, 22, Math.PI), gelcoatWhite);
    arch.position.set(0, hullH + 1.45, -1.25);
    arch.rotation.x = -0.22;
    root.add(arch);

    // Radar dome on top of arch
    const radar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.16, 16), gelcoatWhite);
    radar.position.set(0, hullH + 2.6, -1.5);
    root.add(radar);

    // Foredeck sun-lounger cushions
    const sunpad = new THREE.Mesh(new THREE.BoxGeometry(hullW * 0.52, 0.14, 2.5), cushionMat);
    sunpad.position.set(0, hullH + 0.22, halfL * 0.52);
    root.add(sunpad);

    // Chrome bow railings
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 4.4, 8), chromeMat);
      rail.rotation.x = Math.PI / 2;
      rail.rotation.z = side * 0.16;
      rail.position.set(side * halfW * 0.58, hullH + 0.56, halfL * 0.56);
      root.add(rail);
    }
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.38, 32), chromeMat);
    pedestal.position.set(0, hullH + 1.62, -0.1);
    root.add(pedestal);
    const cushion = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.33, 12, 28), cushionMat);
    cushion.rotation.z = Math.PI / 2;
    cushion.scale.z = 2.1;
    cushion.position.set(0, hullH + 1.86, -0.1);
    root.add(cushion);
    return { root, seat: new THREE.Vector3(0, hullH + 2.01, -0.1) };
  }

  // Speedboat cockpit console, wraparound windshield, luxury seats & wake tower
  const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(hullW * 0.62, 0.52, 0.95), gelcoatWhite);
  consoleBox.position.set(0, hullH + 0.36, 0.65);
  root.add(consoleBox);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(hullW * 0.72, 0.44, 0.85), marineGlass);
  windshield.position.set(0, hullH + 0.58, 0.85);
  windshield.rotation.x = -0.52;
  root.add(windshield);

  // Captain & passenger sport seats + aft sunbed
  for (const sx of [-0.46, 0.46]) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.46, 0.52), cushionMat);
    seat.position.set(sx, hullH + 0.32, -0.32);
    root.add(seat);
  }
  const aftBed = new THREE.Mesh(new THREE.BoxGeometry(hullW * 0.74, 0.26, 1.25), cushionMat);
  aftBed.position.set(0, hullH + 0.26, -1.78);
  root.add(aftBed);

  // Chrome wakeboard tower arch
  const wakeArch = new THREE.Mesh(new THREE.TorusGeometry(hullW * 0.42, 0.045, 8, 20, Math.PI), chromeMat);
  wakeArch.position.set(0, hullH + 0.45, -0.55);
  wakeArch.rotation.x = -0.18;
  root.add(wakeArch);

  return { root, seat: new THREE.Vector3(-0.46, hullH + 0.58, -0.32) };
}

export function createVehicleController(opts: VehicleControllerOpts): VehicleController {
  let selectedIndex = 0;
  const initialRide = RIDE_TYPES[selectedIndex]!;
  let capturedRide: RideDef | null = null;
  const currentRide = () => capturedRide ?? RIDE_TYPES[selectedIndex]!;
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
  inner.rotation.order = "YXZ";
  inner.rotation.y = Math.PI / 2;
  group.add(inner);

  // Keep one shadow-free cone attached so switching modes does not change
  // the scene's light count or trigger a shader recompile.
  const headSpot = new THREE.SpotLight(0xfff4d2, 0, 30, 0.38, 0.72, 1.4);
  headSpot.name = "player-vehicle-headlight";
  headSpot.castShadow = false;
  inner.add(headSpot, headSpot.target);
  let headlampModel: THREE.Object3D | null = null;
  let headlampMaterials: THREE.MeshStandardMaterial[] = [];
  const ownedHeadlampMaterials = new WeakSet<THREE.MeshStandardMaterial>();
  const layoutNightLights = (ride: RideDef, length = ride.length) => {
    const front = length / 2;
    const height = Math.min(1.35, Math.max(0.44, ride.spec.height * 0.45));
    headSpot.position.set(0, height, front + 0.06);
    headSpot.target.position.set(0, 0.08, front + 12);
  };
  layoutNightLights(initialRide);

  // Soft Ground Contact Shadow (Ambient Occlusion decal under vehicle chassis)
  const aoCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  if (aoCanvas && typeof aoCanvas.getContext === "function") {
    aoCanvas.width = 128;
    aoCanvas.height = 128;
    const aoCtx = aoCanvas.getContext("2d");
    if (aoCtx && typeof aoCtx.createRadialGradient === "function") {
      const grad = aoCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
      grad.addColorStop(0, "rgba(5, 8, 12, 0.78)");
      grad.addColorStop(0.55, "rgba(8, 12, 18, 0.45)");
      grad.addColorStop(1, "rgba(10, 15, 22, 0)");
      aoCtx.fillStyle = grad;
      aoCtx.fillRect(0, 0, 128, 128);
    }
  }
  const aoTex = aoCanvas ? new THREE.CanvasTexture(aoCanvas) : null;
  const contactShadowGeo = new THREE.PlaneGeometry(2.35, 4.9);
  contactShadowGeo.rotateX(-Math.PI / 2);
  const contactShadowMat = new THREE.MeshBasicMaterial({
    ...(aoTex ? { map: aoTex } : { color: 0x05080c }),
    transparent: true,
    opacity: aoTex ? 0.88 : 0.36,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
  contactShadow.position.y = 0.024;
  inner.add(contactShadow);

  // Animated V-shaped white water wake foam behind speedboats & luxury yachts
  const waterWakeGroup = new THREE.Group();
  waterWakeGroup.name = "vehicle-water-wake";
  const wakeMat = new THREE.MeshBasicMaterial({
    color: 0xeef9ff,
    transparent: true,
    opacity: 0.58,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const wakeGeo = new THREE.PlaneGeometry(0.95, 11.5);
  wakeGeo.rotateX(-Math.PI / 2);
  const wakeLeft = new THREE.Mesh(wakeGeo, wakeMat);
  wakeLeft.position.set(-1.35, 0.06, -7.8);
  wakeLeft.rotation.y = 0.24;
  const wakeRight = new THREE.Mesh(wakeGeo, wakeMat);
  wakeRight.position.set(1.35, 0.06, -7.8);
  wakeRight.rotation.y = -0.24;
  const wakeCenter = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 9.2).rotateX(-Math.PI / 2), wakeMat);
  wakeCenter.position.set(0, 0.05, -7.2);
  waterWakeGroup.add(wakeLeft, wakeRight, wakeCenter);
  waterWakeGroup.visible = false;
  inner.add(waterWakeGroup);

  // 3D L4 Autonomous Driving (FSD) Holographic Road Carpet & Sensor Ring
  const fsdCarpetGroup = new THREE.Group();
  // --- GTA 6 Cockpit Hardware: Dual Animated 3D Wipers, Swinging Driver Door, Dynamic Low/High Beam & Cabin Dome Light ---
  let pedalGas = false;
  let pedalBrake = false;
  let headlightMode: "off" | "low" | "high" = "low";
  let wipersOn = false;
  let wiperPhase = 0;
  let doorOpen = false;
  let doorAngle = 0;
  let doorAutoCloseTimer = 0;

  const cockpitGroup = new THREE.Group();
  cockpitGroup.name = "vehicle-cockpit-hardware";
  let wiperModel: THREE.Object3D | null = null;
  let wiperPivots: THREE.Object3D[] = [];

  let doorHinge: THREE.Object3D | undefined;
  let doorModel: THREE.Object3D | null = null;
  let boundDoorSide = 0;
  let doorSide = opts.rightHandDrive ? -1 : 1;
  const cycleDoor = () => {
    doorOpen = true;
    doorAutoCloseTimer = 1.05;
    playDoorLatchSfx(true);
  };

  // Keep cabinDomeLight detached from scene graph so Three.js doesn't compile
  // extra cabin lights into every city PBR fragment shader.
  const cabinDomeLight = new THREE.PointLight(0xffe0a3, 0, 4.5, 1.6);
  inner.add(cockpitGroup);

  let cockpitAudioCtx: AudioContext | null = null;
  const getCockpitAudioCtx = (): AudioContext | null => {
    if (typeof window === "undefined") return null;
    if (!cockpitAudioCtx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctor) cockpitAudioCtx = new Ctor();
    }
    if (cockpitAudioCtx?.state === "suspended") void cockpitAudioCtx.resume();
    return cockpitAudioCtx;
  };

  const playCarHornSfx = () => {
    const ctx = getCockpitAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const freq of [420, 528]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, now);
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(1450, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.085, now + 0.02);
      gain.gain.setValueAtTime(0.08, now + 0.22);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.30);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.32);
    }
  };

  const playDoorLatchSfx = (opening: boolean) => {
    const ctx = getCockpitAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(opening ? 190 : 120, now);
    osc.frequency.exponentialRampToValueAtTime(opening ? 320 : 48, now + 0.09);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  };
  fsdCarpetGroup.name = "vehicle-fsd-carpet";
  const fsdRingGeo = new THREE.RingGeometry(2.3, 2.52, 48);
  fsdRingGeo.rotateX(-Math.PI / 2);
  const fsdRingMat = new THREE.MeshBasicMaterial({
    color: 0x00f0ff,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const fsdRing = new THREE.Mesh(fsdRingGeo, fsdRingMat);
  fsdRing.position.y = 0.04;

  const fsdLaneGeo = new THREE.PlaneGeometry(1.52, 11.5, 1, 12);
  fsdLaneGeo.rotateX(-Math.PI / 2);
  const fsdLaneMat = new THREE.MeshBasicMaterial({
    color: 0x00e5ff,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const fsdLaneCarpet = new THREE.Mesh(fsdLaneGeo, fsdLaneMat);
  fsdLaneCarpet.position.set(0, 0.045, 8.2);

  // Chevrons along the FSD holographic lane carpet
  const fsdChevrons: THREE.Mesh[] = [];
  const chevGeo = new THREE.RingGeometry(0.45, 0.65, 3);
  chevGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 4; i++) {
    const chev = new THREE.Mesh(
      chevGeo,
      new THREE.MeshBasicMaterial({
        color: 0x78ffff,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    chev.position.set(0, 0.052, 4.0 + i * 2.6);
    fsdChevrons.push(chev);
    fsdCarpetGroup.add(chev);
  }
  fsdCarpetGroup.add(fsdRing, fsdLaneCarpet);
  fsdCarpetGroup.visible = false;
  inner.add(fsdCarpetGroup);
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
  sparks.name = "vehicle-impact-sparks";
  sparks.frustumCulled = false;
  sparks.visible = false;
  opts.scene.add(sparks);
  opts.warmObject?.(sparks, () => {});
  let sparksTime = 0;
  opts.scene.add(group);
  let meshKind: VehicleController["meshKind"] = "loading";
  let parkingCollisionPending = true;
  let disposed = false;
  let modelRoot: THREE.Object3D | null = null;
  let crankPivot: THREE.Group | null = null;
  let bicycleFork: THREE.Group | null = null;
  let steeringWheel: THREE.Group | null = null;
  let pedalPlatforms: THREE.Object3D[] = [];
  let wheelRig: ReturnType<typeof createVehicleWheelRig> | null = null;
  let bladeWorking = false;
  let soil: ReturnType<typeof createDozerSoil> | undefined;
  let soilBounds: { x: number; z: number; y: number } | undefined;
  type Carriageway = { ax: number; az: number; dx: number; dz: number; lengthSq: number; exclusion: number };
  let soilCarriageways: Carriageway[] = [];
  let nextWorkEvent = 0;
  const cuttingEdge = new THREE.Vector3();
  const soilSpaceClear = (x: number, z: number, carriageways = soilCarriageways) =>
    !opts.isWater?.(x, z) && !opts.isBlocked?.(x, z, 2.2) &&
    (opts.getDeckHeightAt?.(x, z) ?? 0) < 0.45 &&
    !carriageways.some(({ ax, az, dx, dz, lengthSq, exclusion }) => {
      const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / lengthSq, 0, 1);
      return (x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2 < exclusion ** 2;
    });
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
    steering: THREE.Group | null;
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
    doorOpen = false;
    doorAutoCloseTimer = 0;
    // Hide shadow & wipers/cockpit hardware until the GLB body finishes loading (zero floating wipers/shadow!)
    inner.visible = false;
    body.setEnabled?.(false);
    parkingCollisionPending = true;
    detachModel();
    crankPivot = null;
    bicycleFork = null;
    steeringWheel = null;
    pedalPlatforms = [];
    wheelRig = null;
    mountPoint = null;
    bikeContacts = null;
    pedalPhase = 0;
    const cached = modelCache.get(ride.name);
    if (cached) {
      detachModel();
      modelCache.delete(ride.name);
      modelCache.set(ride.name, cached);
      modelRoot = cached.model;
      crankPivot = cached.crank;
      bicycleFork = cached.fork;
      steeringWheel = cached.steering;
      if (steeringWheel) steeringWheel.rotation.set(0, 0, 0);
      pedalPlatforms = cached.pedals;
      wheelRig = cached.wheels;
      mountPoint = cached.seat;
      bikeContacts = cached.contacts;
      if (crankPivot) crankPivot.rotation.x = 0;
      inner.add(modelRoot);
      inner.visible = true;
      meshKind = "glb";
      return;
    }
    if (ride.watercraft) {
      detachModel();
      const built = buildWatercraftMesh(ride.watercraft);
      const fitted = built.root;
      const helm = buildRideContacts(fitted, fitted, ride.name, opts.rightHandDrive, built.seat);
      mountPoint = helm.seat;
      bikeContacts = helm.contacts;
      steeringWheel = fitted.getObjectByName(UTILITY_STEERING) as THREE.Group;
      inner.add(fitted);
      inner.visible = true;
      modelRoot = fitted;
      modelCache.set(ride.name, {
        model: fitted, crank: null, fork: null, steering: steeringWheel, pedals: [],
        wheels: createVehicleWheelRig(fitted, fitted), seat: mountPoint, contacts: bikeContacts,
      });
      meshKind = "glb";
      return;
    }
    const modelUrl = isHighResSedanRide(ride) ? "./models/vehicles/graphite-sedan-hinged.glb" : ride.url;
    void gltfLoader.loadAsync(modelUrl).then((gltf) => {
      if (disposed || serial !== loadSerial) {
        disposeVehicleModel(gltf.scene);
        return;
      }
      const model = gltf.scene;
      simplifyVehicleGlass(model);
      const safeBox3 = (rootObj: THREE.Object3D): THREE.Box3 => {
        rootObj.updateMatrixWorld(true);
        const out = new THREE.Box3();
        const pt = new THREE.Vector3();
        rootObj.traverse((node) => {
          if (!(node instanceof THREE.Mesh)) return;
          const pos = node.geometry?.getAttribute("position");
          if (!pos) return;
          for (let i = 0; i < pos.count; i++) {
            const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
            if (!Number.isFinite(vx) || !Number.isFinite(vy) || !Number.isFinite(vz)) continue;
            if (Math.abs(vx) > 1e5 || Math.abs(vy) > 1e5 || Math.abs(vz) > 1e5) continue;
            pt.set(vx, vy, vz).applyMatrix4(node.matrixWorld);
            out.expandByPoint(pt);
          }
        });
        return out.isEmpty() ? new THREE.Box3().setFromObject(rootObj) : out;
      };
      const sourceBox = safeBox3(model);
      const sourceSize = sourceBox.getSize(new THREE.Vector3());
      // Convert models authored lengthwise along X to our local +Z forward.
      if (sourceSize.x > sourceSize.z * 1.12) model.rotation.y = -Math.PI / 2;
      if (ride.reverseModel) model.rotation.y += Math.PI;
      const box = safeBox3(model);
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
      const box2 = safeBox3(model);
      const c = box2.getCenter(new THREE.Vector3());
      model.position.set(-c.x, -box2.min.y, -c.z);
      const fitted = new THREE.Group();
      fitted.add(model);
      fitted.updateMatrixWorld(true);
      const isHighResSedan = isHighResSedanRide(ride);
      let steering = isHighResSedan ? fitSedanSteering(model, opts.rightHandDrive) : null;
      const bindings = buildRideContacts(fitted, model, isHighResSedan ? "driver" : ride.name, opts.rightHandDrive);
      steering ??= fitted.getObjectByName(UTILITY_STEERING) as THREE.Group | undefined ?? null;
      const wheels = createVehicleWheelRig(fitted, model);
      if (isHighResSedan) {
        finishSedan(model, fitted, ride.name === "出租车" ? "taxi" : ride.name.startsWith("RoboTaxi") ? "robotaxi" : "private", ride.length);
      }
      // Bespoke luxury/supercar metallic clearcoat paint, low-wide stance, carbon GT wing & hood ornament
      if (ride.luxuryStyle) {
        const { paintHex, accentHex, gtWing, hoodOrnament, wideStance } = ride.luxuryStyle;
        if (wideStance && isHighResSedan) {
          model.scale.x *= 1.07;
          model.scale.y *= 0.89;
        }
        const paintCol = new THREE.Color(paintHex);
        model.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          const next = mats.map((m) => {
            const std = m as THREE.MeshStandardMaterial;
            const n = (std?.name || o.name || "").toLowerCase();
            if (!std || !("color" in std) || (!isHighResSedan && !n.startsWith("paint")) ||
                /(glass|window|tire|wheel|rim|lamp|light|chrome|interior|seat)/i.test(n)) return m;
            const cloned = std.clone();
            // Clear dark charcoal base map so bespoke Ferrari Red / Lambo Yellow / Tiffany Blue
            // render in true blazing showroom color instead of dark plum!
            cloned.map = null;
            cloned.color.copy(paintCol);
            cloned.roughness = 0.14;
            cloned.metalness = 0.34;
            cloned.needsUpdate = true;
            return cloned;
          });
          o.material = Array.isArray(o.material) ? next : next[0]!;
        });
        const accentMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.22, metalness: 0.82 });
        if (gtWing && isHighResSedan) {
          const wingGroup = new THREE.Group();
          const blade = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.045, 0.28), accentMat);
          blade.position.set(0, 1.18, -ride.length * 0.44);
          blade.rotation.x = 0.12;
          for (const sx of [-0.56, 0.56]) {
            const strut = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.14), accentMat);
            strut.position.set(sx, 1.04, -ride.length * 0.43);
            const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.14, 0.34), accentMat);
            endplate.position.set(sx > 0 ? 0.89 : -0.89, 1.18, -ride.length * 0.44);
            wingGroup.add(strut, endplate);
          }
          // Front carbon aero splitter
          const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.04, 0.22), accentMat);
          splitter.position.set(0, 0.22, ride.length * 0.48);
          wingGroup.add(blade, splitter);
          fitted.add(wingGroup);
        }
        if (hoodOrnament && isHighResSedan) {
          const goldMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.15, metalness: 0.95 });
          const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.06, 10), goldMat);
          pedestal.position.set(0, 0.94, ride.length * 0.46);
          const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), goldMat);
          emblem.position.set(0, 1.01, ride.length * 0.46);
          // Champagne waist trim strips on both doors
          for (const sx of [-0.97, 0.97]) {
            const trim = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.04, ride.length * 0.68), goldMat);
            trim.position.set(sx, 0.72, 0);
            fitted.add(trim);
          }
          fitted.add(pedestal, emblem);
        }
      }
      if (ride.name !== ARMORED_RIDE_NAME) batchVehicleBody(model);
      if (bindings.fork) wheels.bindFrontAxleTo(bindings.fork);
      let shadowCasters = 0;
      fitted.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.visible) {
          const isMainShell = m.name === "vehicle-solid-batch" || m.name === "vehicle-body-batch";
          const vertCount = m.geometry?.attributes?.position?.count ?? 0;
          const shouldCast = isMainShell || (shadowCasters < 4 && vertCount >= 400);
          m.castShadow = shouldCast;
          if (shouldCast) shadowCasters++;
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
        detachModel();
        bikeContacts = bindings.contacts;
        mountPoint = bindings.seat;
        crankPivot = bindings.crank;
        bicycleFork = bindings.fork;
        steeringWheel = steering;
        pedalPlatforms = bindings.pedals;
        wheelRig = wheels;
        inner.add(fitted);
        inner.visible = true;
        modelRoot = fitted;
        modelCache.set(ride.name, {
          model: fitted, crank: crankPivot, fork: bicycleFork, steering: steeringWheel, pedals: pedalPlatforms,
          wheels, seat: mountPoint, contacts: bikeContacts,
        });
        while (modelCache.size > 3) {
          const oldest = modelCache.keys().next().value!;
          disposeVehicleModel(modelCache.get(oldest)!.model);
          modelCache.delete(oldest);
        }
        meshKind = "glb";
        // Boarding can precede the arrival of the real model and its cabin.
        if (riderMounted && driving) applyMountedRiderFit(ride);
      };
      if (opts.warmObject) opts.warmObject(fitted, attach);
      else attach();
    }).catch((error: unknown) => {
      if (disposed || serial !== loadSerial) return;
      console.warn(`[world2] vehicle GLB unavailable (${ride.url})`, error);
      if (selectedIndex === 0) {
        modelRoot = primitiveCar();
        inner.add(modelRoot);
        inner.visible = true;
      }
      meshKind = "primitive";
    });
  };
  loadRideModel(initialRide);

  const rideAudio = createTransportAudio();
  const keys = new Set<string>();
  let driving = false;
  let stowed = false;
  let riderMounted = false;
  let autopilotActive = false;
  let fsdModeLabel = "待命";
  let fsdTargetSpeedKmh = 36;
  let fsdRemainingMeters = 0;
  let fsdSteerDeg = 0;
  let fsdPulsePhase = 0;
  let fsdStuckSec = 0;
  let fsdProgressX = 0;
  let fsdProgressZ = 0;
  let fsdProgressTimer = 0;
  let fsdWallBypassSec = 0;
  let fsdMacroTimer = 0;
  let fsdMacroX = 0;
  let fsdMacroZ = 0;
  let fsdRepeatStuckCount = 0;
  let fsdLastStuckX = Infinity;
  let fsdLastStuckZ = Infinity;
  let fsdReverseSec = 0;
  let fsdReverseSpotX = Infinity;
  let fsdReverseSpotZ = Infinity;
  let fsdReverseSpotCount = 0;
  let fsdReverseCooldownSec = 0;
  let fsdBlockedStillSec = 0;
  let fsdClosestDestM = Infinity;
  let fsdNoCloserSec = 0;
  let fsdEscapeSec = 0;
  let fsdEscapeHeading = 0;
  let fsdLeadWaitSec = 0;
  let fsdReverseSteer = 1;
  let fsdSpinSec = 0;
  let fsdBreakoutSec = 0;
  let fsdSmoothedSteer = 0;
  let fsdSmoothedAvoidance = 0;
  let fsdDodgeBiasM = 0;
  let fsdDodgeHoldSec = 0;
  let fsdPedWaitSec = 0;
  let fsdPedHonked = false;
  let fsdRouteSegIdx = 0;
  let fsdRouteSig = "";
  let fsdLocalChain: AvPoint2D[] = [];
  let fsdLocalChainAge = 99;
  let lastEmbedCheckAt = 0;
  let suspPitch = 0;
  let suspRoll = 0;
  let lastDeckContact = -Infinity;
  let prevSpeedMs = 0;
  const fsdLonPid = new LongitudinalPidController();
  let activeRider: THREE.Object3D | undefined = opts.rider;
  let standingScale = activeRider?.scale.clone();
  const stowedCabinProps: THREE.Object3D[] = [];

  const restoreStowedCabinProps = () => {
    while (stowedCabinProps.length > 0) {
      const p = stowedCabinProps.pop();
      if (p) p.visible = true;
    }
  };

  const applyMountedRiderFit = (ride: (typeof RIDE_TYPES)[number]) => {
    if (!activeRider) return;
    restoreStowedCabinProps();
    const base = standingScale ?? activeRider.scale.clone();
    const isStandingDeck = ride.name === "滑板车" || ride.name === "滑板" || ride.name === "轮滑";
    const isTwoWheeler =
      ride.name === "自行车" ||
      ride.name === "电动车" ||
      ride.name === "电助力自行车" ||
      ride.name === "摩托车" ||
      ride.name === "重机街跑摩托" ||
      ride.name === "踏板摩托";

    if (isHighResSedanRide(ride)) {
      // Enclosed cabin: scale proportionally to actual car length (so 3.8m hijacked street sedans
      // and 4.65m player sedans share identical cabin headroom and steering-wheel reach!).
      const lenRatio = THREE.MathUtils.clamp(ride.length / 4.65, 0.80, 1.08);
      const safeY = Math.min(0.68, 0.68 / Math.max(0.95, base.y)) * lenRatio;
      const safeXZ = Math.min(0.69, 0.69 / Math.max(0.95, base.x)) * lenRatio;
      activeRider.scale.set(base.x * safeXZ, base.y * safeY, base.z * safeXZ);
    } else if (bikeContacts?.driver) {
      const scale = bikeContacts.compactCabin ? 0.75 : 0.82;
      fitCabinRiderScale(activeRider, base.x * scale, base.y * scale, base.z * scale, bikeContacts.headroom, 0.015);
    } else if (isTwoWheeler) {
      // Keep helmet/headwear & backpack visible on open 2-wheelers, while clamping extreme
      // height/build so knees & hands lock cleanly onto handlebars, saddle, and pedals.
      const clampY = Math.max(0.92, Math.min(1.05, base.y));
      const clampXZ = Math.max(0.90, Math.min(1.06, base.x));
      activeRider.scale.set(clampXZ, clampY, clampXZ);
    } else {
      activeRider.scale.copy(base);
    }

    if (isHighResSedanRide(ride) || bikeContacts?.driver) {
      activeRider.traverse((obj) => {
        if ((obj.name === "hero-identity-props" || obj.name === "hero-identity-gear") && obj.visible) {
          obj.visible = false;
          stowedCabinProps.push(obj);
        }
      });
    }

    if (isStandingDeck) {
      activeRider.position.set(0, 0.14, -0.04);
    } else {
      activeRider.position.set(0, Math.max(0.06, ride.spec.height * 0.07), -0.12);
      if (mountPoint) activeRider.position.copy(mountPoint).add(new THREE.Vector3(0, -0.70, 0.028));
    }
    activeRider.rotation.set(0, 0, 0);
    activeRider.visible = true;
    const driverSeatTarget = () => {
      if (!mountPoint) return null;
      if (!isStandingDeck && isHighResSedanRide(ride)) {
        const lenRatio = THREE.MathUtils.clamp(ride.length / 4.65, 0.80, 1.08);
        return mountPoint.clone().add(new THREE.Vector3(0, 0.082 * lenRatio, 0.106 * lenRatio));
      }
      if (!isStandingDeck && bikeContacts?.driver) {
        return mountPoint.clone().add(new THREE.Vector3(0, 0.015, 0.045));
      }
      return mountPoint;
    };
    const alignedTarget = driverSeatTarget();
    if (alignedTarget && !isStandingDeck) {
      alignRideSeat(activeRider, alignedTarget);
    } else if (!isStandingDeck && ride.spec.height < 1.38) {
      activeRider.position.y -= 0.26;
    }
  };
  const exitPos = { x: opts.spawn.x, y: 0, z: opts.spawn.z };
  const onKeyDown = (e: KeyboardEvent) => {
    const key = e.key.toLowerCase();
    if (e.defaultPrevented || (e.target instanceof HTMLElement &&
      (e.target.isContentEditable || e.target.matches("input, textarea, select") ||
        e.target.matches("button") && (key === " " || key === "enter")))) return;
    if (matchesKeyAction(e.key, "autopilot") && driving && !e.repeat) {
      controller.toggleAutopilot();
    }
    if (e.code === "KeyU" && driving && wheelRig?.blade && !e.repeat) {
      e.preventDefault();
      controller.toggleDozerBlade();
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
  let smoothedVisualY: number | null = null;
  let lastSyncMs = performance.now();
  let terrainPitch = 0;
  let terrainRoll = 0;
  let wheelSurface: ((x: number, z: number) => number) | undefined;
  let parkedWheelFit: { rig: ReturnType<typeof createVehicleWheelRig>; x: number; y: number; z: number; heading: number; nextCheck: number } | undefined;
  const syncMesh = () => {
    const ride = currentRide();
    const p = body.renderPosition?.() ?? body.position();
    const nowMs = performance.now();
    const syncDt = Math.min(0.05, Math.max(0.004, (nowMs - lastSyncMs) * 0.001));
    lastSyncMs = nowMs;
    let bobY = 0;
    if (ride.watercraft) {
      const t = nowMs * 0.0022;
      const spd = Math.abs(body.speedKmh());
      bobY = Math.sin(t) * 0.09 + Math.cos(t * 1.7) * 0.04;
      inner.rotation.x = THREE.MathUtils.clamp(-spd * 0.0028 + Math.sin(t * 1.1) * 0.025, -0.14, 0.06);
      inner.rotation.z = Math.cos(t * 0.9) * 0.03;
      waterWakeGroup.visible = driving && spd > 2.5;
      if (waterWakeGroup.visible) {
        const wakeScale = THREE.MathUtils.clamp(spd / 32, 0.35, 1.55);
        waterWakeGroup.scale.set(
          ride.watercraft === "yacht" ? 1.45 : 1.0,
          1,
          wakeScale * (0.92 + Math.sin(t * 6.5) * 0.08),
        );
        waterWakeGroup.position.z = -ride.length * 0.45 + 3.2;
        wakeMat.opacity = THREE.MathUtils.clamp(0.18 + spd * 0.012, 0.18, 0.65);
      }
      contactShadow.visible = false;
    } else {
      inner.rotation.x = 0;
      inner.rotation.z = 0;
      waterWakeGroup.visible = false;
      contactShadow.visible = true;
    }
    // Ground asphalt sits at ROAD_Y = 0.042m above physics y=0; lift ground-level vehicles
    // onto the rendered road plane so motorcycle/scooter/car tires never sink into the asphalt.
    const isTwoWheel = /摩托|踏板|自行车|电动车/.test(ride.name);
    const roadLift = !opts.inRoadTunnel?.() && !ride.watercraft && (p.y - ride.spec.height / 2) < 0.25 ? (isTwoWheel ? 0.056 : 0.044) : 0;
    let rawVisualY = p.y - ride.spec.height / 2 + roadLift + bobY;
    const heading = body.renderHeading?.() ?? body.heading();
    terrainPitch = 0;
    terrainRoll = 0;
    let followsSlope = false;
    wheelSurface = undefined;
    if (!ride.watercraft && opts.groundHeightAt) {
      const floor = p.y - ride.spec.height / 2;
      const sampleTerrain = opts.groundHeightAt;
      const center = sampleTerrain(p.x, p.z);
      const shore = opts.shoreHeightAt?.(p.x, p.z) ?? 0;
      // A short coping or a turn in the seawall may not extend under all
      // four hubs. Never fit a tilted chassis to the seabed beyond the lip.
      const ground = shore > 0 && shore >= center
        ? (x: number, z: number) => Math.max(sampleTerrain(x, z), shore)
        : sampleTerrain;
      const centerDeck = opts.getDeckHeightAt?.(p.x, p.z, floor) ?? null;
      const onDeck = centerDeck !== null && centerDeck > center + 0.12 && Math.abs(floor - centerDeck) < 0.65;
      const centerSurface = onDeck ? centerDeck : center;
      if (Math.abs(floor - centerSurface) < 0.95 || (!driving && centerDeck === null && floor > centerSurface)) {
        // A parked chassis can retain an elevated physics floor (0.8–2.0 m) after
        // exiting near a curb/pole/traffic bump or before relief tiles settle.
        // Anchor its visual base flush to the current rendered ground/deck surface.
        rawVisualY = centerSurface + (onDeck ? 0 : roadLift);
        wheelSurface = onDeck
          ? (x, z) => opts.getDeckHeightAt?.(x, z, floor) ?? ground(x, z)
          : (x, z) => ground(x, z) + roadLift;
        const cos = Math.cos(heading), sin = Math.sin(heading);
        const halfAxle = ride.spec.length * 0.33;
        const halfTrack = ride.spec.width * 0.40;
        const contact = (along: number, across: number) => {
          const x = p.x + along * cos + across * sin;
          const z = p.z + along * sin - across * cos;
          return onDeck ? opts.getDeckHeightAt?.(x, z, floor) ?? ground(x, z) : ground(x, z);
        };
        const fl = contact(halfAxle, -halfTrack), fr = contact(halfAxle, halfTrack);
        const rl = contact(-halfAxle, -halfTrack), rr = contact(-halfAxle, halfTrack);
        const rise = (fl + fr - rl - rr) * 0.5;
        const camber = (fr + rr - fl - rl) * 0.5;
        terrainPitch = -Math.atan2(rise, halfAxle * 2);
        terrainRoll = Math.atan2(camber * Math.cos(terrainPitch), halfTrack * 2);
        followsSlope = Math.abs(rise) + Math.abs(camber) > 0.035;
        if (followsSlope) rawVisualY = (fl + fr + rl + rr) * 0.25 + (onDeck ? 0 : roadLift);
      }
      inner.rotation.x = terrainPitch;
      inner.rotation.z = terrainRoll;
    }
    if (smoothedVisualY === null || followsSlope || ride.watercraft || Math.abs(rawVisualY - smoothedVisualY) > 0.65) {
      smoothedVisualY = rawVisualY;
    } else {
      // Damp high-frequency vertical micro-jitter from trimesh bridge ramp triangle seams
      smoothedVisualY = THREE.MathUtils.damp(smoothedVisualY, rawVisualY, 18, syncDt);
    }
    if (!ride.watercraft && opts.shoreHeightAt) {
      smoothedVisualY = Math.max(smoothedVisualY, opts.shoreHeightAt(p.x, p.z));
    }
    group.position.set(p.x, smoothedVisualY, p.z);
    if (!ride.watercraft && opts.groundHeightAt) {
      const groundBelow = opts.groundHeightAt(p.x, p.z);
      const deckBelow = opts.getDeckHeightAt?.(p.x, p.z, p.y - ride.spec.height / 2) ?? null;
      const surfaceBelow = deckBelow !== null && deckBelow > groundBelow + 0.12 ? deckBelow : groundBelow + roadLift;
      // Keep the AO contact shadow pinned flush to the true surface underneath (never floating in mid-air!)
      const airGap = Math.max(0, smoothedVisualY - surfaceBelow);
      contactShadow.position.y = 0.024 - airGap;
      contactShadow.visible = airGap < 0.45;
      const sedanShadow = inner.getObjectByName("car-contact-shadow");
      if (sedanShadow) {
        sedanShadow.position.y = 0.025 - airGap;
        sedanShadow.visible = airGap < 0.45;
      }
    }
    // Physics heading 0 = +x east; three rotation.y = -heading (see above).
    group.rotation.y = -heading;
    if (!driving && wheelRig && (
      parkedWheelFit?.rig !== wheelRig || parkedWheelFit.x !== p.x || parkedWheelFit.z !== p.z ||
      parkedWheelFit.y !== p.y || parkedWheelFit.heading !== heading || nowMs >= parkedWheelFit.nextCheck
    )) {
      // A parked truck's four wheels use the same contact samples until it
      // moves or a streamed surface changes below it.
      wheelRig.fitGround(wheelSurface);
      parkedWheelFit = { rig: wheelRig, x: p.x, y: p.y, z: p.z, heading, nextCheck: nowMs + 250 };
    }
  };
  syncMesh();
  let nextRecoveryCheck = 0;
  const recoverEmbedded = () => {
    const safe = opts.recoverEmbedded?.(body.position(), body.heading(), currentRide().spec);
    if (!safe) return;
    body.place(safe.x, safe.z, safe.heading, safe.floorY);
    syncMesh();
    opts.onRecover?.();
  };

  const findExitPosition = (): { position: Vec3Like; side: number } | null => {
    const ride = currentRide();
    const p = body.position();
    const floorY = Math.max(0, p.y - ride.spec.height / 2);
    const h = body.heading();
    const sideX = -Math.sin(h), sideZ = Math.cos(h);
    const forwardX = Math.cos(h), forwardZ = Math.sin(h);
    const side = ride.spec.width / 2 + 0.78;
    const length = ride.spec.length / 2 + 0.85;
    const preferredSide = opts.rightHandDrive ? side : -side;
    const candidates = [[preferredSide, 0.2], [-preferredSide, 0.2], [side, -ride.spec.length * 0.35],
      [-side, -ride.spec.length * 0.35], [0, -length], [0, length], [side, -length], [-side, -length]];
    for (const [across, along] of candidates) {
      const x = p.x + sideX * across! + forwardX * along!;
      const z = p.z + sideZ * across! + forwardZ * along!;
      // At road level, sample the floor at the landing point. Preserve a
      // bridge deck only when the parked vehicle is above the terrain.
      const deck = floorY > (opts.groundHeightAt?.(p.x, p.z) ?? 0) + 0.35 ? floorY : 0;
      const y = opts.exitFloor ? opts.exitFloor(x, z, deck) : floorY;
      if (y === null) continue;
      return { position: { x, y, z }, side: Math.sign(across!) };
    }
    // A nearby car can block the usual door positions. Try other positions
    // just outside the vehicle footprint, keeping the same landing checks.
    if (opts.exitFloor) {
      const deck = floorY > (opts.groundHeightAt?.(p.x, p.z) ?? 0) + 0.35 ? floorY : 0;
      for (const along of [ride.spec.length * 0.32, 0, -ride.spec.length * 0.32]) {
        for (const across of [preferredSide, -preferredSide]) {
          const x = p.x + sideX * across + forwardX * along;
          const z = p.z + sideZ * across + forwardZ * along;
          const y = opts.exitFloor(x, z, deck);
          if (y !== null) return { position: { x, y, z }, side: Math.sign(across) };
        }
      }
    }
    return null;
  };

  const controller: VehicleController = {
    get inRoadTunnel() { return !!opts.inRoadTunnel?.(); },
    get driving() {
      return driving;
    },
    get meshKind() {
      return meshKind;
    },
    get vehicleSpec() { return currentRide().spec; },
    get vehicleName() { return currentRide().name; },
    get isWatercraft() { return Boolean(currentRide().watercraft); },
    aimMountedWeapon(target, dt) {
      if (!driving || currentRide().name !== ARMORED_RIDE_NAME) return null;
      const turret = modelRoot?.getObjectByName("Turret");
      const gun = turret?.getObjectByName("Gun");
      const muzzle = gun?.getObjectByName("armored-muzzle");
      if (!turret?.parent || !gun || !muzzle) return null;
      const localTarget = turret.parent.worldToLocal(target.clone()).sub(turret.position);
      const targetYaw = Math.atan2(localTarget.x, localTarget.z);
      const yawDelta = Math.atan2(Math.sin(targetYaw - turret.rotation.y), Math.cos(targetYaw - turret.rotation.y));
      turret.rotation.y += THREE.MathUtils.clamp(yawDelta, -dt * 4.8, dt * 4.8);
      const gunTarget = turret.worldToLocal(target.clone()).sub(gun.position);
      const pitch = Math.atan2(gunTarget.y, Math.hypot(gunTarget.x, gunTarget.z));
      gun.rotation.x = THREE.MathUtils.damp(gun.rotation.x, -THREE.MathUtils.clamp(pitch, -0.24, 0.55), 17, dt);
      return {
        origin: muzzle.getWorldPosition(new THREE.Vector3()),
        direction: new THREE.Vector3(0, 0, 1).applyQuaternion(gun.getWorldQuaternion(new THREE.Quaternion())),
      };
    },
    get carGroup() { return group; },
    cameraFocus() {
      const p = body.renderPosition?.() ?? body.position();
      const ride = currentRide();
      const y = smoothedVisualY !== null ? smoothedVisualY + ride.spec.height * 0.5 : p.y;
      return { x: p.x, y, z: p.z };
    },
    get autopilot() { return autopilotActive; },
    setAutopilot(enabled: boolean) {
      if (!driving && enabled) return false;
      autopilotActive = enabled;
      fsdCarpetGroup.visible = enabled && driving;
      if (!enabled) {
        fsdModeLabel = "已接管";
        fsdRouteSegIdx = 0;
        fsdRouteSig = "";
        fsdStuckSec = 0;
        fsdReverseSec = 0;
        fsdReverseSpotCount = 0;
        fsdReverseCooldownSec = 0;
        fsdBlockedStillSec = 0;
        fsdClosestDestM = Infinity;
        fsdNoCloserSec = 0;
        fsdEscapeSec = 0;
      } else {
        fsdModeLabel = "L4 智驾领航";
        fsdStuckSec = 0;
        fsdReverseSec = 0;
        fsdReverseSpotCount = 0;
        fsdReverseCooldownSec = 0;
        fsdBlockedStillSec = 0;
        fsdClosestDestM = Infinity;
        fsdNoCloserSec = 0;
        fsdEscapeSec = 0;
        // If the car was summoned off-road (e.g. inside a courtyard/plaza >12m from the
        // planned OSM road route), place it cleanly onto the nearest road lane point aligned
        // with the route direction so L4 Autopilot never drives into courtyard walls.
        const rawRoute = opts.getAutopilotRoute?.();
        if (rawRoute && rawRoute.length >= 2) {
          const toXY = (pt: { x: number; z: number } | readonly [number, number]) =>
            Array.isArray(pt) ? { x: pt[0], z: pt[1] } : (pt as { x: number; z: number });
          const p = body.position();
          const startPt = toXY(rawRoute[0]!);
          const nextPt = toXY(rawRoute[1]!);
          const distToRouteStart = Math.hypot(startPt.x - p.x, startPt.z - p.z);
          if (distToRouteStart > 12 && distToRouteStart < 140) {
            const laneHeading = Math.atan2(nextPt.z - startPt.z, nextPt.x - startPt.x);
            const laneY = opts.groundHeightAt?.(startPt.x, startPt.z) ?? p.y;
            body.place(startPt.x, startPt.z, laneHeading, laneY);
          }
        }
      }
      return autopilotActive;
    },
    toggleAutopilot() {
      return controller.setAutopilot(!autopilotActive);
    },
    autopilotTelemetry() {
      return {
        active: autopilotActive,
        modeLabel: fsdModeLabel,
        targetSpeedKmh: fsdTargetSpeedKmh,
        remainingMeters: Math.round(fsdRemainingMeters),
        steerAngleDeg: Math.round(fsdSteerDeg),
      };
    },
    riderContactPoints() {
      return bikeContacts ? sampleRideContacts(bikeContacts, Boolean(bikeContacts.driver || isHighResSedanRide(currentRide()))) : null;
    },
    toggleDozerBlade() {
      if (!driving || !wheelRig?.blade) return false;
      bladeWorking = !bladeWorking;
      return bladeWorking;
    },
    placeDozerSoil() {
      if (!driving || !wheelRig?.blade || Math.abs(body.speedKmh()) > 0.9) return false;
      const p = body.position();
      const yaw = group.rotation.y + Math.PI / 2;
      const x = p.x + Math.sin(yaw) * 4.5, z = p.z + Math.cos(yaw) * 4.5;
      const y = opts.groundHeightAt?.(x, z) ?? 0;
      const carriageways: Carriageway[] = [];
      for (const road of opts.getNearbyRoads?.() ?? []) {
        if ((road.layer ?? 0) !== 0 || road.bridge || !/^(motorway|trunk|primary|secondary|tertiary|residential|living_street|unclassified|service)(?:_link)?$/.test(road.kind)) continue;
        const exclusion = roadWidth(road.kind, road.widthM) / 2 + 2.8, range = exclusion + 22;
        for (let i = 1; i < road.points.length; i++) {
          const [ax, az] = road.points[i - 1]!, [bx, bz] = road.points[i]!;
          if (x < Math.min(ax, bx) - range || x > Math.max(ax, bx) + range ||
              z < Math.min(az, bz) - range || z > Math.max(az, bz) + range) continue;
          const dx = bx - ax, dz = bz - az, lengthSq = dx * dx + dz * dz;
          if (lengthSq > 0.001) carriageways.push({ ax, az, dx, dz, lengthSq, exclusion });
        }
      }
      if (!soilSpaceClear(x, z, carriageways) || Math.abs((opts.groundHeightAt?.(p.x, p.z) ?? 0) - y) > 0.24) return false;
      soilBounds = { x, z, y };
      soilCarriageways = carriageways;
      soil ??= createDozerSoil(opts.scene, opts.groundHeightAt ?? (() => 0));
      soil.place(x, z, yaw);
      return true;
    },
    alignRiderToSeat() {
      if (riderMounted && mountPoint && activeRider) {
        const ride = currentRide();
        const isStanding = ride.name === "游艇" || ride.name === "快艇";
        const lenRatio = THREE.MathUtils.clamp(ride.length / 4.65, 0.80, 1.08);
        const target = !isStanding && isHighResSedanRide(ride)
          ? mountPoint.clone().add(new THREE.Vector3(0, 0.082 * lenRatio, 0.106 * lenRatio))
          : !isStanding && bikeContacts?.driver
            ? mountPoint.clone().add(new THREE.Vector3(0, 0.015, 0.045))
            : mountPoint;
        alignRideSeat(activeRider, target);
      }
    },
    syncRiderFit() {
      if (!activeRider) return;
      if (!driving || !riderMounted) {
        standingScale = activeRider.scale.clone();
        restoreStowedCabinProps();
      } else {
        applyMountedRiderFit(currentRide());
      }
    },
    setRider(nextRider: THREE.Object3D | undefined) {
      if (activeRider && activeRider !== nextRider && activeRider.parent === inner) {
        restoreStowedCabinProps();
        inner.remove(activeRider);
      }
      activeRider = nextRider;
      standingScale = activeRider?.scale.clone();
    },
    body,
    nearestDistance(playerPos: Vec3Like) {
      if (stowed) return Infinity;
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
      const playerPos = opts.getPlayerPos();
      let spawn = opts.resolveSpawn?.(playerPos, ride.spec) ?? null;
      if (opts.resolveSpawn && !spawn) {
        if (ride.watercraft) {
          // Watercraft (especially 12.6 m yacht) shouldn't be blocked by tight urban road-curb checks
          spawn = {
            x: playerPos.x + 6.8,
            z: playerPos.z + 6.8,
            heading: 0,
            floorY: opts.groundHeightAt?.(playerPos.x + 6.8, playerPos.z + 6.8) ?? 0,
          };
        } else {
          return null;
        }
      }
      if (selectedIndex !== nextIndex) {
        damage = 0;
        scrape.visible = false;
      }
      selectedIndex = nextIndex;
      capturedRide = null;
      stowed = false;
      group.visible = true;
      body.setEnabled?.(true);
      body.configure(ride.spec);
      if (spawn) body.place(spawn.x, spawn.z, spawn.heading, spawn.floorY);
      layoutNightLights(ride);
      loadRideModel(ride);
      syncMesh();
      return ride.name;
    },
    availableTypes() { return RIDE_TYPES.map((ride) => ride.name); },
    stow() {
      if (driving) controller.exit();
      stowed = true;
      group.visible = false;
      body.setEnabled?.(false);
      body.place(0, 0, 0, -500);
      return true;
    },
    isStowed() {
      return stowed;
    },
    setPedalInput(gas: boolean, brake: boolean) {
      pedalGas = gas;
      pedalBrake = brake;
    },
    cycleHeadlights() {
      headlightMode = headlightMode === "off" ? "low" : headlightMode === "low" ? "high" : "off";
      return headlightMode;
    },
    getHeadlightMode() {
      return headlightMode;
    },
    toggleWipers() {
      wipersOn = !wipersOn;
      return wipersOn;
    },
    getWipersOn() {
      return wipersOn;
    },
    toggleDoor() {
      doorSide = opts.rightHandDrive ? -1 : 1;
      doorOpen = !doorOpen;
      doorAutoCloseTimer = 0;
      playDoorLatchSfx(doorOpen);
      return doorOpen;
    },
    getDoorOpen() {
      return doorOpen;
    },
    honkHorn() {
      playCarHornSfx();
      const { x, z } = body.position();
      opts.onHorn?.({ x, z });
    },
    tryEnter() {
      if (stowed || driving || meshKind === "loading" || !modelRoot) return false;
      if (controller.nearestDistance(opts.getPlayerPos()) > 4.5) return false;
      previousPosition.copy(body.position());
      driving = true;
      const player = opts.getPlayerPos();
      const parked = body.position();
      const heading = body.heading();
      const across = -(player.x - parked.x) * Math.sin(heading) + (player.z - parked.z) * Math.cos(heading);
      doorSide = Math.abs(across) > 0.45 ? -Math.sign(across) : (opts.rightHandDrive ? -1 : 1);
      if (isHighResSedanRide(currentRide())) cycleDoor();
      body.setEnabled?.(true);
      body.setParked?.(false);
      wakeSound();
      riderMounted = Boolean(activeRider);
      if (riderMounted && activeRider) {
        standingScale = activeRider.scale.clone();
        inner.add(activeRider);
        applyMountedRiderFit(currentRide());
      }
      opts.onEnter?.(riderMounted);
      return true;
    },
    boardAtPose(x: number, z: number, heading: number, rideTypeName?: string, appearance?: { visual: THREE.Object3D; seat?: THREE.Vector3 | null; floorY?: number; length?: number; armored?: boolean }) {
      if (driving) return false;
      const nextIndex = rideTypeName ? RIDE_TYPES.findIndex((ride) => ride.name === rideTypeName) : selectedIndex;
      if (nextIndex < 0 || (!appearance && !modelRoot && nextIndex === selectedIndex)) return false;
      const switchedRide = nextIndex !== selectedIndex;
      selectedIndex = nextIndex;
      if (appearance) {
        const base = RIDE_TYPES[nextIndex]!;
        const length = appearance.length ?? base.length;
        const spec = appearance.armored ? armoredSpec(length) : { ...base.spec, length };
        capturedRide = { ...base, length, spec };
      } else if (switchedRide) capturedRide = null;
      if (switchedRide || appearance) {
        damage = 0;
        scrape.visible = false;
        body.configure(currentRide().spec);
        layoutNightLights(currentRide());
        if (!appearance) loadRideModel(currentRide());
      }
      if (appearance) {
        ++loadSerial;
        detachModel();
        const visual = appearance.visual.clone(true);
        for (const name of ["armored-siren-left", "armored-siren-right"]) visual.getObjectByName(name)?.removeFromParent();
        const model = appearance.armored ? visual : visual.getObjectByName("courier-scooter-body") ??
          visual.getObjectByName("police-cabin-model") ?? visual.children[0] ?? visual;
        visual.getObjectByName("traffic-driver-silhouette")?.removeFromParent();
        visual.getObjectByName("traffic-vehicle-occupant")?.removeFromParent();
        visual.getObjectByName("police-cabin-crew")?.removeFromParent();
        // The traffic model may be reused while the player still drives this vehicle.
        const textures = new Map<THREE.Texture, THREE.Texture>();
        const cloneMaterial = (source: THREE.Material) => {
          const material = source.clone();
          for (const [key, value] of Object.entries(material)) {
            if (!(value instanceof THREE.Texture)) continue;
            if (!textures.has(value)) textures.set(value, value.clone());
            Reflect.set(material, key, textures.get(value));
          }
          return material;
        };
        visual.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) return;
          object.geometry = object.geometry.clone();
          object.material = Array.isArray(object.material) ? object.material.map(cloneMaterial) : cloneMaterial(object.material);
        });
        visual.visible = true;
        visual.position.set(0, 0, 0);
        // Traffic visuals already face local +Z, like the player vehicle models.
        visual.rotation.set(0, 0, 0);
        const fitted = new THREE.Group();
        fitted.add(visual);
        modelRoot = fitted;
        meshKind = "glb";
        const ride = currentRide();
        steeringWheel = isHighResSedanRide(ride) ? fitSedanSteering(model, opts.rightHandDrive) : null;
        const bindings = buildRideContacts(fitted, model, isHighResSedanRide(ride) ? "driver"
          : appearance.armored ? "装甲巡逻车" : ride.name, opts.rightHandDrive);
        if (!steeringWheel) steeringWheel = fitted.getObjectByName(UTILITY_STEERING) as THREE.Group | undefined ?? null;
        crankPivot = bindings.crank;
        bicycleFork = bindings.fork;
        pedalPlatforms = bindings.pedals;
        wheelRig = createVehicleWheelRig(fitted, model);
        if (bicycleFork) wheelRig.bindFrontAxleTo(bicycleFork);
        bikeContacts = bindings.contacts;
        mountPoint = bindings.seat ?? appearance.seat?.clone() ?? null;
        inner.add(fitted);
      }
      stowed = false;
      group.visible = true;
      inner.visible = Boolean(modelRoot);
      // Boarding a car on an elevated road must preserve the player's level.
      // Never snap a ground car to the bridge overhead or relocate a boat.
      const player = opts.getPlayerPos();
      const deck = appearance?.floorY == null && !currentRide().watercraft &&
        (player.x - x) ** 2 + (player.z - z) ** 2 <= 4.5 ** 2
        ? opts.getDeckHeightAt?.(x, z, player.y - PLAYER_HEIGHT / 2) : null;
      const floorY = appearance?.floorY ?? deck ?? opts.groundHeightAt?.(x, z) ?? 0;
      smoothedVisualY = null;
      body.place(x, z, heading, floorY);
      syncMesh();
      previousPosition.copy(body.position());
      driving = true;
      body.setEnabled?.(true);
      body.setParked?.(false);
      wakeSound();
      const ride = currentRide();
      riderMounted = Boolean(activeRider);
      if (riderMounted && activeRider) {
        standingScale = activeRider.scale.clone();
        inner.add(activeRider);
        applyMountedRiderFit(ride);
      }
      opts.onEnter?.(riderMounted);
      return true;
    },
    previewExitPosition() {
      return driving ? findExitPosition()?.position ?? null : null;
    },
    exit({ escorted = false } = {}) {
      if (!driving || opts.inRoadTunnel?.()) return false;
      recoverEmbedded();
      const ride = currentRide();
      const p = body.position();
      const floorY = Math.max(0, p.y - ride.spec.height / 2);
      const exit = findExitPosition();
      let out = exit?.position;
      const exitSide = exit?.side ?? 0;
      if (!out && escorted) out = { x: p.x, y: floorY, z: p.z };
      if (!out) {
        body.drive(0, 0, true);
        return false;
      }
      if (exitSide && isHighResSedanRide(ride)) {
        doorSide = -exitSide;
        cycleDoor();
      }
      driving = false;
      autopilotActive = false;
      fsdCarpetGroup.visible = false;
      // Settle the car cleanly onto the ground or active bridge deck BEFORE locking RigidBodyType.Fixed
      // so exiting mid-bounce or after brushing a curb/traffic car never freezes the vehicle in mid-air!
      if (!ride.watercraft && opts.groundHeightAt) {
        const cur = body.position();
        const curFloor = cur.y - ride.spec.height / 2;
        const groundY = opts.groundHeightAt(cur.x, cur.z);
        const deckY = opts.getDeckHeightAt?.(cur.x, cur.z, curFloor) ?? null;
        const targetFloor = deckY !== null && Math.abs(curFloor - deckY) < 1.55 ? deckY : groundY;
        if (Math.abs(curFloor - targetFloor) > 0.03) {
          body.snapToFloor?.(targetFloor);
        }
      }
      body.setParked?.(true);
      syncMesh();
      if (!modelRoot) body.setEnabled?.(false);
      rideAudio.dispose();
      body.drive(0, 0, true);
      if (riderMounted && activeRider) {
        opts.scene.add(activeRider);
        restoreStowedCabinProps();
        if (standingScale) activeRider.scale.copy(standingScale);
        activeRider.visible = true;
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
      if (stowed) return;
      if (!driving && wheelRig?.blade) {
        bladeWorking = false;
        wheelRig.blade.update(false, 0, 0, dt);
      }
      if (parkingCollisionPending && !driving && modelRoot && inner.visible) {
        // A model may appear while someone is standing in the reserved parking space.
        const parked = body.position();
        const player = opts.getPlayerPos();
        const spec = currentRide().spec;
        const dx = player.x - parked.x;
        const dz = player.z - parked.z;
        const cos = Math.cos(body.heading());
        const sin = Math.sin(body.heading());
        const overlapsPlayer = Math.abs(player.y - parked.y) < 2 &&
          Math.abs(dx * cos + dz * sin) < spec.length / 2 + 0.45 &&
          Math.abs(-dx * sin + dz * cos) < spec.width / 2 + 0.45;
        if (!overlapsPlayer) {
          body.setEnabled?.(true);
          parkingCollisionPending = false;
        }
      }
      const now = performance.now();
      const hour = opts.getTimeOfDay?.() ?? 12;
      const isNight = hour < 6.3 || hour >= 17.7;
      const ride = currentRide();
      const lampsOn = (isNight || opts.inRoadTunnel?.()) && headlightMode !== "off" && !ride.watercraft &&
        !/^(自行车|滑板车|滑板|轮滑)$/.test(ride.name) && (driving || modelRoot !== null);
      const highBeam = headlightMode === "high";
      headSpot.intensity = lampsOn ? (highBeam ? 185 : 104) : 0;
      headSpot.angle = highBeam ? 0.27 : 0.38;
      headSpot.distance = highBeam ? 49 : 29;
      headSpot.target.position.y = highBeam ? 0.46 : 0.08;
      if (headlampModel !== modelRoot) {
        headlampModel = modelRoot;
        headlampMaterials = [];
        const lenses = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();
        modelRoot?.traverse((node) => {
          if (!(node instanceof THREE.Mesh)) return;
          const fit = (material: THREE.Material): THREE.Material => {
            if (!(material instanceof THREE.MeshStandardMaterial) ||
                (!/^(headlamp|headlight)(?:[ ._-]|$)/i.test(material.name) &&
                 !/headlamp_reflector|projector_optical|transparent_headlamp_lens/i.test(node.name))) return material;
            let lens = lenses.get(material);
            if (!lens) {
              lens = ownedHeadlampMaterials.has(material) ? material : material.clone();
              ownedHeadlampMaterials.add(lens);
              lens.emissive.setHex(0xfff0d7);
              lens.toneMapped = false;
              lenses.set(material, lens);
              headlampMaterials.push(lens);
            }
            return lens;
          };
          node.material = Array.isArray(node.material) ? node.material.map(fit) : fit(node.material);
        });
      }
      for (const lens of headlampMaterials) lens.emissiveIntensity = lampsOn ? (highBeam ? 6 : 3.5) : 0;
      const isCarLike = isHighResSedanRide(currentRide());
      cockpitGroup.visible = isCarLike;
      if (isCarLike) {
        if (modelRoot !== doorModel || doorSide !== boundDoorSide) {
          if (doorHinge) doorHinge.rotation.y = 0;
          doorHinge = modelRoot?.getObjectByName(doorSide > 0 ? "Sedan_Door_Left" : "Sedan_Door_Right");
          doorAngle = 0;
          doorModel = modelRoot;
          boundDoorSide = doorSide;
        }
        if (doorOpen && Math.abs(body.speedKmh()) > 9) {
          doorOpen = false;
          playDoorLatchSfx(false);
        }
        if (doorAutoCloseTimer > 0) {
          doorAutoCloseTimer = Math.max(0, doorAutoCloseTimer - dt);
          if (doorAutoCloseTimer === 0 && doorOpen) {
            doorOpen = false;
            playDoorLatchSfx(false);
          }
        }
        const targetDoorAngle = doorOpen ? -doorSide * 1.04 : 0;
        doorAngle = THREE.MathUtils.damp(doorAngle, targetDoorAngle, 9, dt);
        if (doorHinge) doorHinge.rotation.y = doorAngle;
        cabinDomeLight.intensity = doorOpen ? 4.2 : 0;

        if (wiperModel !== modelRoot) {
          wiperModel = modelRoot;
          wiperPivots = modelRoot?.getObjectsByProperty("name", SEDAN_WIPER_PIVOT) ?? [];
          wiperPhase = 0;
        }
        if (wiperPivots.length) {
          // Finish the current sweep and return to the cowl when switched off.
          if (wipersOn || wiperPhase > 0) {
            wiperPhase += dt * 5.6;
            if (wiperPhase >= Math.PI * 2) wiperPhase = wipersOn ? wiperPhase % (Math.PI * 2) : 0;
          }
          const sweep = (1 - Math.cos(wiperPhase)) * 0.49;
          for (const pivot of wiperPivots) {
            pivot.quaternion.copy(SEDAN_WIPER_ORIENTATION);
            pivot.rotateZ(sweep * Number(pivot.userData.sweepSign));
          }
        }


      }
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
        if (groundHeight && !currentRide().watercraft) {
          const spec = currentRide().spec;
          const heading = body.heading();
          const floor = groundHeight(position.x, position.z);
          const wheelFloor = position.y - spec.height / 2;
          const deck = opts.getDeckHeightAt?.(position.x, position.z, wheelFloor) ?? null;
          // Any parked car floating > 0.05 m above ground (and not resting on an elevated bridge deck)
          // immediately settles onto the surface instead of waiting for a > 2.0 m cliff gap!
          if (wheelFloor > floor + 0.05 && deck === null) {
            if (body.snapToFloor) body.snapToFloor(floor);
            else body.place(position.x, position.z, heading, floor);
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
      let brake = keys.has(" ") || (pedalBrake && Math.abs(body.speedKmh()) > 2);
      const reverse = keys.has("s") || keys.has("arrowdown") || pedalBrake;
      const gasPressed = keys.has("w") || keys.has("arrowup") || pedalGas;
      const manualSteer = keys.has("a") || keys.has("arrowleft") || keys.has("d") || keys.has("arrowright") || Math.abs(steer) > 0.28;
      if (autopilotActive && (brake || reverse || manualSteer)) {
        autopilotActive = false;
        fsdCarpetGroup.visible = false;
        fsdModeLabel = "驾驶员已接管";
      }

      if (autopilotActive) {
        fsdCarpetGroup.visible = true;
        fsdCarpetGroup.rotation.y = 0;
        fsdPulsePhase += dt * 4.2;
        fsdRing.scale.setScalar(1 + Math.sin(fsdPulsePhase) * 0.08);
        for (let i = 0; i < fsdChevrons.length; i++) {
          const c = fsdChevrons[i]!;
          const progress = ((fsdPulsePhase * 0.45 + i * 0.25) % 1);
          c.position.z = 3.2 + progress * 9.5;
          (c.material as THREE.MeshBasicMaterial).opacity = Math.sin(progress * Math.PI) * 0.72;
        }

        const pos = body.position();
        const heading = body.heading();
        const speedKmh = Math.abs(body.speedKmh());
        const fwdX = Math.cos(heading);
        const fwdZ = Math.sin(heading);
        const rightX = -fwdZ;
        const rightZ = fwdX;
        const rawRoute = opts.getAutopilotRoute?.() ?? [];
        const route = rawRoute.map((pt) =>
          Array.isArray(pt) ? { x: pt[0], z: pt[1] } : (pt as { x: number; z: number }),
        );
        const dest = opts.getAutopilotDestination?.() ?? null;
        const roads = opts.getNearbyRoads?.() ?? [];
        let lookTarget: { x: number; z: number } | null = null;
        let roadSpeedLimitKmh = 40;

        // Detect nearest road speed limit (China urban road rules) — fast local AABB reject
        let nearestRoadDistSq = 28 * 28;
        for (const r of roads) {
          if (/footway|steps|path|pedestrian/i.test(r.kind)) continue;
          const pts = r.points;
          if (pts.length === 0) continue;
          const p0 = pts[0]!;
          const pEnd = pts[pts.length - 1]!;
          if (Math.abs(p0[0] - pos.x) > 420 && Math.abs(pEnd[0] - pos.x) > 420) continue;
          if (Math.abs(p0[1] - pos.z) > 420 && Math.abs(pEnd[1] - pos.z) > 420) continue;
          for (let i = 0; i < pts.length; i += 2) {
            const pt = pts[i]!;
            const dSq = (pt[0] - pos.x) ** 2 + (pt[1] - pos.z) ** 2;
            if (dSq < nearestRoadDistSq) {
              nearestRoadDistSq = dSq;
              if (/motorway|trunk/i.test(r.kind)) roadSpeedLimitKmh = 58;
              else if (/primary/i.test(r.kind)) roadSpeedLimitKmh = 46;
              else if (/secondary/i.test(r.kind)) roadSpeedLimitKmh = 38;
              else if (/tertiary/i.test(r.kind)) roadSpeedLimitKmh = 32;
              else roadSpeedLimitKmh = 26;
            }
          }
        }

        // Critically damped speed-scaled lookahead (9.2–21.5 m): eliminates S-curve hunting
        // oscillation on straight & curved urban roads while still tracking 90° turns cleanly!
        const lookaheadM = THREE.MathUtils.clamp(9.2 + (speedKmh / 3.6) * 1.15, 9.2, 21.5);
        let activeProjection: RouteProjection | null = null;
        if (fsdReverseCooldownSec > 0) fsdReverseCooldownSec = Math.max(0, fsdReverseCooldownSec - dt);

        // Unconditional Curbside Arrival (applies to BOTH GPS route AND local chain fallback!):
        // Landmark/skyscraper centers sit 25–45m inside building footprints off the street.
        // Never spin in circles outside the destination — stop & park cleanly at the curb!
        if (dest) {
          const destDirectM = Math.hypot(dest.x - pos.x, dest.z - pos.z);
          if (destDirectM < fsdClosestDestM - 1.5) {
            fsdClosestDestM = destDirectM;
            fsdNoCloserSec = 0;
          } else {
            fsdNoCloserSec += dt;
          }
          const destInBuilding = Boolean(opts.isBlocked?.(dest.x, dest.z, 1.4));
          const arrivedCurbside =
            destDirectM <= 14.0 ||
            (destInBuilding && destDirectM <= 42.0) ||
            (destDirectM <= 50.0 && fsdNoCloserSec >= 2.0) ||
            (destDirectM <= 52.0 && fsdReverseSec > 0);
          if (arrivedCurbside) {
            autopilotActive = false;
            fsdCarpetGroup.visible = false;
            fsdModeLabel = destDirectM <= 14.0 ? "已到达目的地" : "已平稳抵达目的地路边";
            body.drive(0, 0, true, false);
            opts.onAutopilotArrive?.();
            return;
          }
        } else {
          fsdClosestDestM = Infinity;
          fsdNoCloserSec = 0;
        }

        // Detect whether `route` is a genuine multi-segment GPS road trajectory (>=3 pts)
        // vs a raw 2-point straight-line fallback across buildings/plazas.
        const isTrueGpsRoute = route.length >= 3 || (route.length === 2 && Math.hypot(route[1]!.x - route[0]!.x, route[1]!.z - route[0]!.z) <= 55);

        const activeRideSpec = currentRide();
        // True wheel-bottom elevation (pos.y is rigidbody center = floorY + height / 2!)
        const wheelFloorY = pos.y - activeRideSpec.spec.height * 0.5;
        const elevDeck = !activeRideSpec.watercraft
          ? (opts.getElevatedDeckCenter?.(pos.x, pos.z, wheelFloorY) ?? null)
          : null;
        const onElevatedDeck = Boolean(elevDeck) || wheelFloorY >= 0.35;

        // On elevated bridges/ramps, track exact bridge centerline (0m offset)
        // so one-way viaduct ramps NEVER scrape the right-hand concrete guardrail!
        const deckLaneOffset = onElevatedDeck ? 0 : 0.95;
        let useLocalChainFallback = !isTrueGpsRoute;
        if (isTrueGpsRoute) {
          fsdModeLabel = "🛰️ L4 GPS 轨迹领航 (NOA)";
          const sig = `${route.length}:${Math.round(route[0]!.x)},${Math.round(route[0]!.z)}:${Math.round(route[route.length - 1]!.x)},${Math.round(route[route.length - 1]!.z)}`;
          if (sig !== fsdRouteSig) {
            fsdRouteSig = sig;
            fsdRouteSegIdx = 0;
          }
          activeProjection = sampleRouteLookahead(pos, route, fsdRouteSegIdx, lookaheadM, deckLaneOffset);
          fsdRouteSegIdx = activeProjection.segIdx;
          const routeTail = route[route.length - 1]!;
          const tailStraight = dest ? Math.hypot(dest.x - routeTail.x, dest.z - routeTail.z) : 0;
          const destDirectM = dest ? Math.hypot(dest.x - pos.x, dest.z - pos.z) : activeProjection.remainingM;
          const destInBuilding = dest ? Boolean(opts.isBlocked?.(dest.x, dest.z, 1.4)) : false;
          fsdRemainingMeters = activeProjection.remainingM + (tailStraight > 120 ? tailStraight * 1.22 : 0);
          // Curbside Arrival: landmark/building coordinates often sit at the building center 25–60m off-road.
          // Once the car reaches the curbside drop-off at the end of the road route, park cleanly instead of
          // steering into the building facade!
          const reachedCurbsideDropoff =
            (tailStraight <= 80 && activeProjection.remainingM < 14.0) ||
            (destInBuilding && destDirectM < 48.0 && activeProjection.remainingM < 22.0);
          if (fsdRemainingMeters < 10.0 || reachedCurbsideDropoff) {
            autopilotActive = false;
            fsdCarpetGroup.visible = false;
            fsdModeLabel = reachedCurbsideDropoff ? "已到达目的地路边" : "已到达目的地";
            body.drive(0, 0, true, false);
            opts.onAutopilotArrive?.();
            return;
          }
          // If we reached the end of an intermediate multi-leg GPS chunk while the next leg is
          // loading in the worker, NEVER lock lookTarget behind us at the finished leg tail —
          // smoothly continue forward via connected local road chain until the next leg arrives!
          if (activeProjection.remainingM < 35 && tailStraight > 80) {
            activeProjection = null;
            useLocalChainFallback = true;
          } else {
            lookTarget = activeProjection.lookTarget;
          }
        }
        if (useLocalChainFallback) {
          if (dest) {
            fsdRemainingMeters = Math.hypot(dest.x - pos.x, dest.z - pos.z);
            if (fsdRemainingMeters < 12.0) {
              autopilotActive = false;
              fsdCarpetGroup.visible = false;
              fsdModeLabel = "已到达目的地";
              body.drive(0, 0, true, false);
              opts.onAutopilotArrive?.();
              return;
            }
            fsdModeLabel = "🛰️ L4 路网链式领航";
          } else {
            fsdModeLabel = "🤖 L4 城市道路巡航 (FSD)";
            fsdRemainingMeters = 0;
          }
          // Connected OSM Road-Chain Cruise: plan once and keep following until near chain end (NEVER replan every frame during reverse!)
          fsdLocalChainAge += dt;
          const tailPt = fsdLocalChain.length >= 2 ? fsdLocalChain[fsdLocalChain.length - 1]! : null;
          const nearChainEnd = !tailPt || Math.hypot(tailPt.x - pos.x, tailPt.z - pos.z) < 28;
          if (fsdReverseSec <= 0 && (fsdLocalChain.length < 2 || nearChainEnd || fsdLocalChainAge > 18.0) && fsdLocalChainAge >= 0.45) {
            fsdLocalChain = planLocalRoadChain(pos, heading, dest, roads, opts.isWater);
            fsdLocalChainAge = 0;
            fsdRouteSegIdx = 0;
          } else if (fsdLocalChain.length < 2 && fsdReverseSec <= 0 && fsdLocalChainAge === dt) {
            // Immediate first-activation plan
            fsdLocalChain = planLocalRoadChain(pos, heading, dest, roads, opts.isWater);
            fsdLocalChainAge = 0;
            fsdRouteSegIdx = 0;
          }
          if (fsdLocalChain.length >= 2) {
            activeProjection = sampleRouteLookahead(pos, fsdLocalChain, fsdRouteSegIdx, lookaheadM, 0.95);
            fsdRouteSegIdx = activeProjection.segIdx;
            lookTarget = activeProjection.lookTarget;
          } else if (dest) {
            const ddx = dest.x - pos.x;
            const ddz = dest.z - pos.z;
            const dd = Math.max(1, Math.hypot(ddx, ddz));
            lookTarget = { x: pos.x + (ddx / dd) * 24, z: pos.z + (ddz / dd) * 24 };
          } else {
            lookTarget = { x: pos.x + fwdX * 24, z: pos.z + fwdZ * 24 };
          }
        }

        // When physically driving ON an elevated bridge/ramp, smoothly clamp ONLY the lateral
        // deviation of lookTarget inside the deck corridor (continuous, zero threshold toggling!)
        // so curves & off-ramps steer smoothly with zero steering oscillation and zero rail scraping.
        if (onElevatedDeck && elevDeck && lookTarget) {
          const toLookX = lookTarget.x - pos.x;
          const toLookZ = lookTarget.z - pos.z;
          const refX = Math.hypot(toLookX, toLookZ) > 1 ? toLookX : fwdX;
          const refZ = Math.hypot(toLookX, toLookZ) > 1 ? toLookZ : fwdZ;
          const sign = elevDeck.dirX * refX + elevDeck.dirZ * refZ >= 0 ? 1 : -1;
          const dux = elevDeck.dirX * sign;
          const duz = elevDeck.dirZ * sign;
          const rx = -duz;
          const rz = dux;
          const targetAlong = Math.max(10, (lookTarget.x - elevDeck.x) * dux + (lookTarget.z - elevDeck.z) * duz);
          const targetLat = (lookTarget.x - elevDeck.x) * rx + (lookTarget.z - elevDeck.z) * rz;
          const safeMargin = Math.max(0.65, elevDeck.halfW - 1.45);
          if (Math.abs(targetLat) > safeMargin * 0.55) {
            const clampedLat = THREE.MathUtils.clamp(targetLat, -safeMargin * 0.55, safeMargin * 0.55);
            lookTarget = {
              x: elevDeck.x + dux * targetAlong + rx * clampedLat,
              z: elevDeck.z + duz * targetAlong + rz * clampedLat,
            };
          }
          fsdSmoothedAvoidance = 0;
        }

        // Anti-orbit breakout runs BEFORE 9-ray occupancy planner so recovery STILL avoids walls & water!
        if (fsdBreakoutSec > 0) {
          fsdBreakoutSec = Math.max(0, fsdBreakoutSec - dt);
          if (dest) {
            const ddx = dest.x - pos.x;
            const ddz = dest.z - pos.z;
            const dd = Math.max(1, Math.hypot(ddx, ddz));
            lookTarget = { x: pos.x + (ddx / dd) * 28, z: pos.z + (ddz / dd) * 28 };
          } else {
            lookTarget = { x: pos.x + fwdX * 28, z: pos.z + fwdZ * 28 };
          }
          activeProjection = null;
          fsdModeLabel = "🛣️ L4 自动回正拉直";
        }

        // Prevent close-range waypoint orbiting: if lookTarget is inside our turning radius (<10.5m)
        // and off-heading while far from destination, extend it forward so the car never circles it!
        if (lookTarget && (fsdRemainingMeters === 0 || fsdRemainingMeters > 16)) {
          const ldx = lookTarget.x - pos.x;
          const ldz = lookTarget.z - pos.z;
          const ld = Math.hypot(ldx, ldz);
          if (ld < 10.5 && ld > 0.1) {
            const lang = Math.atan2(ldz, ldx);
            const lerr = Math.abs(Math.atan2(Math.sin(lang - heading), Math.cos(lang - heading)));
            if (lerr > 0.7) {
              lookTarget = { x: pos.x + (ldx / ld) * 16, z: pos.z + (ldz / ld) * 16 };
            }
          }
        }

        // ── Tesla FSD 9-Ray Occupancy Trajectory Planner (Evaluates 9 candidate headings) ──
        // Replaces naive reactive bumping: probes [-52°, ..., 0°, ..., +52°] against buildings,
        // construction enclosures, and water/rivers. Steers cleanly down the widest collision-free
        // corridor; if ALL forward rays are blocked, executes a true 3-point reverse-and-turn!
        // When driving ON TOP of an elevated bridge/ramp, NEVER trigger ground-level pier/pole/water
        // blocks directly underneath the bridge deck!
        const isPointBlocked = (px: number, pz: number, r = 1.25): boolean => {
          if (onElevatedDeck) return false;
          if (!activeRideSpec.watercraft && wheelFloorY < 1.5 && opts.isWater?.(px, pz)) return true;
          if (opts.isBlocked?.(px, pz, r)) return true;
          return false;
        };
        const rayClearDist = (ang: number, maxD = 13.0): number => {
          const rx = Math.cos(ang);
          const rz = Math.sin(ang);
          for (const d of [2.8, 5.2, 7.8, 10.4, maxD]) {
            if (isPointBlocked(pos.x + rx * d, pos.z + rz * d, 1.15)) return d - 2.2;
          }
          return maxD;
        };
        let fsdUsedRayBypass = false;
        if (fsdEscapeSec > 0 && fsdReverseSec <= 0) {
          fsdEscapeSec = Math.max(0, fsdEscapeSec - dt);
          lookTarget = { x: pos.x + Math.cos(fsdEscapeHeading) * 20, z: pos.z + Math.sin(fsdEscapeHeading) * 20 };
          activeProjection = null;
          fsdModeLabel = "🧭 FSD 沿开阔车道脱困";
        }
        if (fsdReverseSec <= 0 && lookTarget) {
          const desiredAng = Math.atan2(lookTarget.z - pos.z, lookTarget.x - pos.x);
          const centerClear = rayClearDist(heading, 13.0);
          if (centerClear < 8.5) {
            const rayOffsets = [-0.90, -0.66, -0.42, -0.21, 0, 0.21, 0.42, 0.66, 0.90];
            let bestAng = heading;
            let bestScore = -Infinity;
            let bestClear = 0;
            for (const off of rayOffsets) {
              const cand = heading + off;
              const clear = rayClearDist(cand, 13.0);
              if (clear > bestClear) bestClear = clear;
              if (clear < 5.5) continue;
              const diff = Math.abs(Math.atan2(Math.sin(cand - desiredAng), Math.cos(cand - desiredAng)));
              const score = clear * 1.4 - diff * 5.2 - Math.abs(off) * 1.1;
              if (score > bestScore) {
                bestScore = score;
                bestAng = cand;
              }
            }
            if (bestScore > -Infinity) {
              // Steer smoothly down the open collision-free corridor & disable conflicting Stanley pull!
              lookTarget = { x: pos.x + Math.cos(bestAng) * 12, z: pos.z + Math.sin(bestAng) * 12 };
              activeProjection = null;
              fsdUsedRayBypass = true;
              fsdModeLabel = "🧠 FSD 视觉规划绕行";
            } else if (bestClear < 5.2) {
              const nearDestM = dest ? Math.hypot(dest.x - pos.x, dest.z - pos.z) : Infinity;
              // If already curbside next to a landmark/building destination (<55m), arrive & park cleanly!
              if (dest && nearDestM < 55.0) {
                autopilotActive = false;
                fsdCarpetGroup.visible = false;
                fsdModeLabel = "已平稳抵达目的地路边";
                body.drive(0, 0, true, false);
                opts.onAutopilotArrive?.();
                return;
              }
              // Only trigger 3-point reverse when genuinely physically stalled (<2.8 km/h for >=1.1s
              // or hard nose-in <2.6m) AND off cooldown (6s). On an open divided avenue while moving,
              // steer down the widest side angle instead of slamming reverse and spinning in place!
              if (Math.abs(speedKmh) < 2.8) fsdBlockedStillSec += dt;
              else fsdBlockedStillSec = Math.max(0, fsdBlockedStillSec - dt * 2);
              const physicallyStalled = (fsdBlockedStillSec >= 1.1 || bestClear < 2.6) && fsdReverseCooldownSec <= 0;
              if (!physicallyStalled) {
                let bestSideAng = heading;
                let maxSideOpen = -1;
                for (const off of [-Math.PI * 0.45, Math.PI * 0.45, -Math.PI * 0.65, Math.PI * 0.65, -Math.PI * 0.3, Math.PI * 0.3]) {
                  const c = rayClearDist(heading + off, 16.0);
                  if (c > maxSideOpen) {
                    maxSideOpen = c;
                    bestSideAng = heading + off;
                  }
                }
                lookTarget = { x: pos.x + Math.cos(bestSideAng) * 16, z: pos.z + Math.sin(bestSideAng) * 16 };
                activeProjection = null;
                fsdUsedRayBypass = true;
                fsdModeLabel = "🧠 FSD 平滑绕障";
              } else {
                const sameSpot = Math.hypot(pos.x - fsdReverseSpotX, pos.z - fsdReverseSpotZ) < 20.0;
                if (sameSpot) {
                  fsdReverseSpotCount++;
                } else {
                  fsdReverseSpotX = pos.x;
                  fsdReverseSpotZ = pos.z;
                  fsdReverseSpotCount = 1;
                }
                // Anti-spin loop protection: if >=2 reversals happen within 20m, advance route index
                // forward and lock an open-road escape heading so we drive away instead of spinning!
                if (fsdReverseSpotCount >= 2) {
                  fsdRouteSegIdx = Math.min(Math.max(0, route.length - 2), fsdRouteSegIdx + 3);
                  let escapeAng = heading + Math.PI * 0.5;
                  let maxOpen = -1;
                  for (const off of [-Math.PI * 0.5, Math.PI * 0.5, -Math.PI * 0.75, Math.PI * 0.75, Math.PI, -Math.PI * 0.35, Math.PI * 0.35]) {
                    const c = rayClearDist(heading + off, 18.0);
                    if (c > maxOpen) {
                      maxOpen = c;
                      escapeAng = heading + off;
                    }
                  }
                  fsdEscapeHeading = escapeAng;
                  fsdEscapeSec = 3.6;
                  fsdReverseSpotCount = 0;
                }
                const leftOpen = rayClearDist(heading - Math.PI * 0.5, 11.0) + rayClearDist(heading - Math.PI * 0.75, 11.0);
                const rightOpen = rayClearDist(heading + Math.PI * 0.5, 11.0) + rayClearDist(heading + Math.PI * 0.75, 11.0);
                const openSide = leftOpen >= rightOpen ? -1 : 1;
                fsdReverseSteer = -openSide;
                fsdReverseSec = 1.35;
                fsdReverseCooldownSec = 6.0;
                fsdBlockedStillSec = 0;
                fsdLocalChain = [];
                fsdModeLabel = "🔄 FSD 三点倒车换向";
              }
            } else {
              fsdBlockedStillSec = Math.max(0, fsdBlockedStillSec - dt * 2);
            }
          }
        }

        // ── Real-Time L4 Sensor Fusion: Traffic Lights, Vehicles, Pedestrians, Construction & Road Signs ──
        const trafficSense = opts.getAutopilotTraffic?.(pos, heading);
        const obstacles = opts.getAutopilotObstacles?.(pos, 26) ?? [];

        let waitingForRule = false;
        let hazardSpeedCapKmh = roadSpeedLimitKmh;
        let lateralAvoidanceM = 0;
        let emergencyStop = false;

        // 1. Red-light compliance with live countdown seconds (stop cleanly 4 m before stop line)
        if (trafficSense && trafficSense.redLightDist !== null) {
          const d = trafficSense.redLightDist;
          const remSec = trafficSense.redLightRemainingSec ?? null;
          const countdownSuffix = remSec !== null ? ` · ${remSec}s` : "";
          if (d <= 6.2) {
            emergencyStop = true;
            waitingForRule = true;
            hazardSpeedCapKmh = 0;
            fsdModeLabel = `🚦 L4 红灯停车等待${countdownSuffix}`;
          } else {
            const smoothCap = Math.max(4, (d - 4.5) * 2.6);
            if (smoothCap < hazardSpeedCapKmh) {
              hazardSpeedCapKmh = smoothCap;
              fsdModeLabel = `🚦 L4 前方红灯减速${countdownSuffix}`;
            }
            if (d <= 10 && speedKmh < 3) {
              waitingForRule = true;
              fsdModeLabel = `🚦 L4 红灯停车等待${countdownSuffix}`;
            }
          }
        }

        // 2. Leading vehicle ACC & safe AEB (stops cleanly 9.5m behind stopped cars, and
        // automatically bypasses/overtakes if a stopped or head-on NPC vehicle deadlocks > 1.4s!)
        if (trafficSense && trafficSense.leadVehicleDist !== null) {
          const d = trafficSense.leadVehicleDist;
          if (d <= 9.5) {
            fsdLeadWaitSec += dt;
            if (d <= 6.8) {
              if (fsdLeadWaitSec >= 1.4 && trafficSense.leadVehicleSpeedKmh < 3 && trafficSense.redLightDist === null) {
                // Deadlock breaker: head-on truck or stalled NPC blocking lane > 1.4s ->
                // steer around laterally first; if boxed in > 3.2s, reverse & swing around!
                const openSide = trafficSense.leadVehicleLateral >= 0 ? -1 : 1;
                if (fsdLeadWaitSec >= 3.2) {
                  fsdReverseSteer = -openSide;
                  fsdReverseSec = 1.05;
                  fsdDodgeBiasM = openSide * 2.2;
                  fsdDodgeHoldSec = 2.0;
                  fsdLeadWaitSec = 0;
                  fsdModeLabel = "🔄 FSD 倒车绕行死锁前车";
                } else {
                  lateralAvoidanceM += openSide * 2.6;
                  hazardSpeedCapKmh = Math.min(hazardSpeedCapKmh, 14);
                  fsdModeLabel = "↪️ FSD 侧移绕行前方来车";
                }
              } else {
                // Hard AEB bumper protection for initial 1.4s
                emergencyStop = true;
                waitingForRule = true;
                hazardSpeedCapKmh = 0;
                fsdModeLabel = "🛑 L4 前车防追尾急停";
              }
            } else if (trafficSense.leadVehicleSpeedKmh < 8 && trafficSense.leftLaneClear && trafficSense.redLightDist === null) {
              lateralAvoidanceM -= 2.4;
              hazardSpeedCapKmh = Math.min(hazardSpeedCapKmh, 16);
              fsdModeLabel = "↪️ L4 安全借道超车";
            } else if (fsdLeadWaitSec >= 1.2 && d > 6.8) {
              lateralAvoidanceM += trafficSense.leadVehicleLateral >= 0 ? -2.6 : 2.6;
              hazardSpeedCapKmh = Math.min(hazardSpeedCapKmh, 16);
              fsdModeLabel = "↪️ L4 智能绕行前车";
            } else {
              emergencyStop = true;
              waitingForRule = true;
              hazardSpeedCapKmh = 0;
              fsdModeLabel = "🚗 L4 礼让前车停车";
            }
          } else {
            fsdLeadWaitSec = Math.max(0, fsdLeadWaitSec - dt * 2);
            if (d <= 28) {
              const followCap = Math.max(trafficSense.leadVehicleSpeedKmh * 0.88, (d - 8.5) * 2.0);
              if (followCap < hazardSpeedCapKmh) {
                hazardSpeedCapKmh = followCap;
                if (!waitingForRule) fsdModeLabel = "🚗 L4 智能跟车巡航";
              }
            }
          }
        } else {
          fsdLeadWaitSec = 0;
        }

        // 3. Pedestrian yield (with deadlock-free polite horn + slow lateral bypass after 1.6s!),
        // construction enclosure bypass & static pillar / pole / sign avoidance
        const rideSpec = currentRide().spec;
        let maxLatClamp = 1.8;
        let pedInFront = false;
        for (const obs of obstacles) {
          const dx = obs.x - pos.x;
          const dz = obs.z - pos.z;
          const forward = dx * fwdX + dz * fwdZ;
          const lateral = dx * rightX + dz * rightZ; // + = right, - = left
          const lookahead = obs.kind === "building" ? Math.max(18, obs.radius + 13) : 15;
          if (forward < -obs.radius * 0.4 || forward > lookahead) continue;
          const safeHalfWidth = Math.max(1.15, rideSpec.width * 0.56) + obs.radius;
          if (obs.kind === "pedestrian") {
            if (forward > 0.3 && forward < 9.5 && Math.abs(lateral) < safeHalfWidth + 0.40) {
              pedInFront = true;
              if (fsdPedWaitSec < 1.6) {
                emergencyStop = true;
                waitingForRule = true;
                hazardSpeedCapKmh = 0;
                fsdModeLabel = "🚶 L4 礼让行人";
              } else {
                // Pedestrian stood still > 1.6s -> polite horn once + slow safe lateral bypass!
                if (!fsdPedHonked) {
                  fsdPedHonked = true;
                  opts.onHorn?.(pos);
                }
                const pushDir = lateral >= 0 ? -1 : 1;
                maxLatClamp = Math.max(maxLatClamp, 2.6);
                lateralAvoidanceM += pushDir * 2.2;
                hazardSpeedCapKmh = Math.min(hazardSpeedCapKmh, 13);
                fsdModeLabel = "↪️ L4 缓行绕过前方行人";
              }
            }
          } else if (obs.kind === "building") {
            if (forward > 0.2 && Math.abs(lateral) < safeHalfWidth + 0.5) {
              const pushDir = lateral >= 0 ? -1 : 1;
              const clearance = safeHalfWidth + 0.8 - Math.abs(lateral);
              maxLatClamp = Math.max(maxLatClamp, Math.min(5.2, safeHalfWidth + 0.9));
              lateralAvoidanceM += pushDir * Math.max(1.8, clearance);
              hazardSpeedCapKmh = Math.min(hazardSpeedCapKmh, 20);
              if (!waitingForRule) fsdModeLabel = "🚧 L4 绕行前方施工围挡";
              // Only reverse-escape if bumper is actually about to touch the construction barrier
              if (forward < obs.radius + 1.2 && Math.abs(lateral) < obs.radius * 0.72) {
                emergencyStop = true;
                hazardSpeedCapKmh = 0;
                fsdReverseSec = Math.max(fsdReverseSec, 1.05);
                fsdReverseSteer = pushDir;
                fsdModeLabel = "🛑 L4 围挡急停绕行";
              }
            }
          } else if (forward > 0.35 && forward < 14.0) {
            // Skip ground-level pole/pier avoidance when driving on an elevated bridge ramp or deck
            if (!onElevatedDeck) {
              // Proactively steer left/right around bridge piers, utility poles & road signs
              // strictly inside our front bumper corridor (never panic-swerve for sidewalk poles!)
              const hitHalf = rideSpec.width * 0.48 + obs.radius + 0.15;
              if (Math.abs(lateral) < hitHalf) {
                const leftBlocked = isPointBlocked(obs.x - rightX * 2.4, obs.z - rightZ * 2.4, 0.85);
                const rightBlocked = isPointBlocked(obs.x + rightX * 2.4, obs.z + rightZ * 2.4, 0.85);
                const pushDir = leftBlocked && !rightBlocked
                  ? 1
                  : rightBlocked && !leftBlocked
                    ? -1
                    : lateral >= 0 ? -1 : 1;
                const urgency = 1 - forward / 14.0;
                const neededShift = Math.min(2.2, Math.max(1.25, hitHalf + 0.35 - Math.abs(lateral)));
                maxLatClamp = Math.max(maxLatClamp, 2.4);
                lateralAvoidanceM += pushDir * neededShift * (0.65 + urgency * 0.35);
                hazardSpeedCapKmh = Math.min(hazardSpeedCapKmh, forward < 6.0 ? 20 : 28);
                if (!waitingForRule) fsdModeLabel = "🛡️ L4 左右偏移绕行立柱";
              }
            }
          }
        }
        if (pedInFront) {
          fsdPedWaitSec += dt;
        } else {
          fsdPedWaitSec = 0;
          fsdPedHonked = false;
        }
        // Hold brief lateral bypass offset after a pillar/obstacle reverse-escape so we steer
        // cleanly around the obstacle without swinging into the opposite curb!
        if (fsdDodgeHoldSec > 0) {
          if (fsdReverseSec <= 0) fsdDodgeHoldSec = Math.max(0, fsdDodgeHoldSec - dt);
          if (fsdDodgeHoldSec > 0 && fsdReverseSec <= 0) {
            maxLatClamp = Math.max(maxLatClamp, 2.2);
            lateralAvoidanceM += fsdDodgeBiasM * Math.min(1, fsdDodgeHoldSec / 0.6);
            hazardSpeedCapKmh = Math.min(hazardSpeedCapKmh, 24);
            if (!waitingForRule) fsdModeLabel = "↪️ FSD 侧移绕过障碍立柱";
          } else if (fsdDodgeHoldSec <= 0) {
            fsdDodgeBiasM = 0;
          }
        }
        lateralAvoidanceM = THREE.MathUtils.clamp(lateralAvoidanceM, -maxLatClamp, maxLatClamp);
        // Fast response (7.5/s) when actively dodging a pillar/obstacle, smooth decay (3.2/s) back to center!
        const avoidDampRate = Math.abs(lateralAvoidanceM) > Math.abs(fsdSmoothedAvoidance) + 0.25 ? 7.5 : 3.2;
        fsdSmoothedAvoidance = THREE.MathUtils.damp(fsdSmoothedAvoidance, lateralAvoidanceM, avoidDampRate, dt);
        lateralAvoidanceM = Math.abs(fsdSmoothedAvoidance) < 0.08 ? 0 : fsdSmoothedAvoidance;

        // Helper: locate a clear, CONNECTED through-road lane (never dead-end service stubs!)
        // advancing PAST any blocking wall/overhang toward destination with verified open asphalt ahead
        const findNearestClearRoadPose = (minAwayM = 0): { x: number; z: number; heading: number } | null => {
          const minAwaySq = minAwayM * minAwayM;
          const destDistNow = dest ? Math.hypot(dest.x - pos.x, dest.z - pos.z) : Infinity;
          const searchPass = (maxR: number, arteriesOnly: boolean, requireProgress: boolean): { x: number; z: number; heading: number } | null => {
            let bestDistSq = maxR * maxR;
            let bestPose: { x: number; z: number; heading: number } | null = null;
            for (const r of roads) {
              if ((r.layer ?? 0) !== 0 || r.bridge) continue;
              if (/footway|steps|path|pedestrian|cycleway|bridleway|track|corridor|service|living_street/i.test(r.kind)) continue;
              if (arteriesOnly && !/trunk|primary|secondary|tertiary/i.test(r.kind)) continue;
              for (let i = 0; i < r.points.length - 1; i++) {
                const [ax, az] = r.points[i]!;
                const [bx, bz] = r.points[i + 1]!;
                const dx = bx - ax, dz = bz - az;
                const len2 = dx * dx + dz * dz;
                if (len2 < 100) continue; // skip tiny <10m dead-end stubs!
                const t = Math.max(0.15, Math.min(0.85, ((pos.x - ax) * dx + (pos.z - az) * dz) / len2));
                const px = ax + dx * t;
                const pz = az + dz * t;
                const dSq = (px - pos.x) ** 2 + (pz - pos.z) ** 2;
                if (dSq < minAwaySq || dSq >= bestDistSq) continue;
                if (requireProgress && dest && Math.hypot(dest.x - px, dest.z - pz) >= destDistNow - 8) continue;
                if (isPointBlocked(px, pz, 1.55)) continue;
                let h = Math.atan2(dz, dx);
                if (dest) {
                  const toDestX = dest.x - px, toDestZ = dest.z - pz;
                  if (toDestX * Math.cos(h) + toDestZ * Math.sin(h) < 0) h += Math.PI;
                }
                // Verify at least 10m ahead along the chosen road heading is NOT blocked or water!
                if (isPointBlocked(px + Math.cos(h) * 6, pz + Math.sin(h) * 6, 1.25)) continue;
                if (isPointBlocked(px + Math.cos(h) * 11, pz + Math.sin(h) * 11, 1.25)) continue;
                bestDistSq = dSq;
                bestPose = { x: px, z: pz, heading: h };
              }
            }
            return bestPose;
          };
          return (
            searchPass(220, true, true) ??
            searchPass(220, false, true) ??
            searchPass(220, true, false) ??
            searchPass(220, false, false)
          );
        };

        const recoverToNearestRoad = () => {
          let roadPose: { x: number; z: number; heading: number } | null = null;
          // Priority 1: Advance cleanly 32–120m FORWARD along the active GPS route past any
          // blocking building overhang, tunnel wall, or ramp onto verified open asphalt ahead!
          if (isTrueGpsRoute && route.length >= 2) {
            for (const advanceM of [32, 56, 85, 120]) {
              const proj = sampleRouteLookahead(pos, route, fsdRouteSegIdx, advanceM, 0.95);
              const rx = proj.lookTarget.x;
              const rz = proj.lookTarget.z;
              if (Math.hypot(rx - pos.x, rz - pos.z) < 18) continue;
              const h = proj.pathHeading;
              if (
                !isPointBlocked(rx, rz, 1.55) &&
                !isPointBlocked(rx + Math.cos(h) * 7, rz + Math.sin(h) * 7, 1.25) &&
                !isPointBlocked(rx + Math.cos(h) * 13, rz + Math.sin(h) * 13, 1.25)
              ) {
                roadPose = { x: rx, z: rz, heading: h };
                break;
              }
            }
          }
          // Priority 2: Nearest clear through-road at least 20m away making progress toward dest
          roadPose ??= findNearestClearRoadPose(20) ?? findNearestClearRoadPose(0);
          if (roadPose) {
            const groundY = opts.groundHeightAt ? opts.groundHeightAt(roadPose.x, roadPose.z) : 0;
            const deckY = opts.getDeckHeightAt?.(roadPose.x, roadPose.z, wheelFloorY) ?? null;
            const ny = deckY !== null ? Math.max(groundY, deckY + 0.04) : groundY;
            body.place(roadPose.x, roadPose.z, roadPose.heading, ny);
            fsdProgressX = roadPose.x;
            fsdProgressZ = roadPose.z;
            fsdMacroX = roadPose.x;
            fsdMacroZ = roadPose.z;
          } else if (lookTarget) {
            const adx = lookTarget.x - pos.x;
            const adz = lookTarget.z - pos.z;
            const ad = Math.max(1, Math.hypot(adx, adz));
            const jumpDist = Math.min(28, ad);
            const nx = pos.x + (adx / ad) * jumpDist;
            const nz = pos.z + (adz / ad) * jumpDist;
            const nHeading = Math.atan2(adz, adx);
            const groundY = opts.groundHeightAt ? opts.groundHeightAt(nx, nz) : 0;
            const deckY = opts.getDeckHeightAt?.(nx, nz, wheelFloorY) ?? null;
            const ny = deckY !== null ? Math.max(groundY, deckY + 0.04) : groundY;
            body.place(nx, nz, nHeading, ny);
            fsdProgressX = nx;
            fsdProgressZ = nz;
            fsdMacroX = nx;
            fsdMacroZ = nz;
          }
          fsdRepeatStuckCount = 0;
          fsdReverseSec = 0;
          fsdStuckSec = 0;
          fsdDodgeBiasM = 0;
          fsdDodgeHoldSec = 0;
          fsdWallBypassSec = 0;
          fsdMacroTimer = 0;
          fsdLocalChain = [];
          fsdRouteSegIdx = 0;
          fsdRouteSig = "";
          fsdModeLabel = "⚡ FSD 脱困越障重入主路";
        };

        // Global FSD Displacement + Wall/Courtyard Trap Watchdog (runs even when pacing at 20 km/h along a wall!)
        if (!waitingForRule) {
          if (fsdUsedRayBypass) fsdWallBypassSec += dt;
          else fsdWallBypassSec = Math.max(0, fsdWallBypassSec - dt * 1.5);

          if (fsdMacroTimer === 0) {
            fsdMacroX = pos.x;
            fsdMacroZ = pos.z;
          }
          fsdMacroTimer += dt;

          if (fsdWallBypassSec >= 3.0) {
            // Stuck pacing along a building facade / courtyard wall -> advance past obstruction onto open road!
            recoverToNearestRoad();
          } else if (fsdMacroTimer >= 3.5) {
            const macroMovedM = Math.hypot(pos.x - fsdMacroX, pos.z - fsdMacroZ);
            fsdMacroX = pos.x;
            fsdMacroZ = pos.z;
            fsdMacroTimer = 0.001;
            if (macroMovedM < 6.0) {
              // Back-and-forth pacing or boxed in against a wall without net travel -> advance past onto open road!
              recoverToNearestRoad();
            }
          }

          if (fsdProgressTimer === 0) {
            fsdProgressX = pos.x;
            fsdProgressZ = pos.z;
          }
          fsdProgressTimer += dt;
          if (fsdProgressTimer >= 1.8) {
            const movedM = Math.hypot(pos.x - fsdProgressX, pos.z - fsdProgressZ);
            fsdProgressX = pos.x;
            fsdProgressZ = pos.z;
            fsdProgressTimer = 0.001;
            if (movedM < 1.25) {
              if (Math.hypot(pos.x - fsdLastStuckX, pos.z - fsdLastStuckZ) < 14) {
                fsdRepeatStuckCount++;
              } else {
                fsdRepeatStuckCount = 1;
              }
              fsdLastStuckX = pos.x;
              fsdLastStuckZ = pos.z;
              if (fsdRepeatStuckCount >= 2) {
                recoverToNearestRoad();
              } else {
                // Attempt 1: 3-point turn swinging nose toward the more open side + hold lateral bypass
                const leftOpen = rayClearDist(heading - Math.PI * 0.5, 11.0);
                const rightOpen = rayClearDist(heading + Math.PI * 0.5, 11.0);
                const openSide = leftOpen >= rightOpen ? -1 : 1;
                fsdReverseSteer = -openSide;
                fsdReverseSec = 1.05;
                fsdDodgeBiasM = openSide * 1.45;
                fsdDodgeHoldSec = 1.5;
                fsdStuckSec = 0;
              }
            } else if (movedM > 4.5) {
              fsdRepeatStuckCount = 0;
            }
          }
        } else {
          fsdProgressTimer = 0;
          fsdMacroTimer = 0;
          fsdWallBypassSec = 0;
        }

        if (fsdReverseSec > 0) {
          fsdReverseSec = Math.max(0, fsdReverseSec - dt);
          fsdModeLabel = "🔄 FSD 三点倒车换向";
          throttle = -0.72;
          // Turn wheel 0.72 while reversing to actually swing the front nose 45-70° toward open road!
          steer = fsdReverseSteer * 0.72;
          brake = false;
          fsdSteerDeg = steer * 32;
          fsdTargetSpeedKmh = 12;
          // Early exit reverse as soon as nose is lined up with open road & target (< 55° off)
          if (lookTarget && fsdReverseSec < 1.05) {
            const targAng = Math.atan2(lookTarget.z - pos.z, lookTarget.x - pos.x);
            const hErr = Math.abs(Math.atan2(Math.sin(targAng - heading), Math.cos(targAng - heading)));
            if (hErr < 0.95 && rayClearDist(heading, 8.5) >= 6.5) {
              fsdReverseSec = 0;
            }
          }
          if (fsdReverseSec === 0) {
            // NEVER reset fsdRouteSegIdx back to 0 (which puts the target BEHIND the car and causes infinite loops!).
            // Instead advance past the trapped segment so the car immediately drives forward along the route.
            if (route.length > 2) {
              fsdRouteSegIdx = Math.min(route.length - 2, fsdRouteSegIdx + 1);
            }
            fsdStuckSec = 0;
            fsdSpinSec = 0;
            fsdBreakoutSec = 1.15;
          }
        } else if (lookTarget) {
          // 1) True 3-Point K-Turn: if target is BEHIND the car (> 100° off heading),
          // NEVER drive forward in a wide donut — immediately reverse-swing nose toward target!
          const targAngNow = Math.atan2(lookTarget.z - pos.z, lookTarget.x - pos.x);
          const headingErrNow = Math.atan2(Math.sin(targAngNow - heading), Math.cos(targAngNow - heading));
          if (!waitingForRule && speedKmh < 14 && Math.abs(headingErrNow) > 1.75 && fsdBreakoutSec <= 0) {
            fsdReverseSteer = headingErrNow >= 0 ? -1 : 1; // reverse steer opposite to target side swings nose toward target!
            fsdReverseSec = 1.25;
            fsdSpinSec = 0;
            fsdModeLabel = "🔄 FSD 掉头三点换向";
          }

          if (!waitingForRule && speedKmh < 1.5) {
            fsdStuckSec += dt;
            if (fsdStuckSec >= 0.85) {
              const leftOpen = rayClearDist(heading - Math.PI * 0.45, 11.0);
              const rightOpen = rayClearDist(heading + Math.PI * 0.45, 11.0);
              const openSide = leftOpen >= rightOpen ? -1 : 1;
              fsdReverseSec = 1.0;
              fsdReverseSteer = -openSide;
              fsdDodgeBiasM = openSide * 1.45;
              fsdDodgeHoldSec = 1.5;
              fsdStuckSec = 0;
            }
          } else {
            fsdStuckSec = Math.max(0, fsdStuckSec - dt * 2.5);
          }

          // Slow down sharply on tight turns (> 32°) so turning radius stays small and NEVER orbits!
          const turnSpeedCap = Math.abs(headingErrNow) > 0.55
            ? Math.max(8, 22 - Math.abs(headingErrNow) * 10)
            : hazardSpeedCapKmh;

          const avCmd = computeOpenPilotLateral(
            {
              x: pos.x,
              z: pos.z,
              heading,
              speedMs: speedKmh / 3.6,
              wheelbaseM: Math.max(1.5, rideSpec.length * 0.62),
            },
            lookTarget,
            onElevatedDeck ? 0 : lateralAvoidanceM,
            Math.min(rideSpec.maxSpeedKmh, hazardSpeedCapKmh, turnSpeedCap),
            activeProjection,
            deckLaneOffset, // Exact match with sampleRouteLookahead (0m centered on bridges/ramps, 0.95m on ground roads!)
          );
          const maxSteerCap = fsdBreakoutSec > 0 ? 0.42 : 1.0;
          const rawSteer = Math.abs(avCmd.steer) < 0.045 ? 0 : THREE.MathUtils.clamp(avCmd.steer, -maxSteerCap, maxSteerCap);
          // Slew-rate limiter (instead of phase-laggy low-pass damp) eliminates left-right steering hunting!
          const maxSteerStep = 1.45 * dt;
          fsdSmoothedSteer += THREE.MathUtils.clamp(rawSteer - fsdSmoothedSteer, -maxSteerStep, maxSteerStep);
          steer = fsdSmoothedSteer;
          // Fast Anti-Donut Watchdog: if sustained hard turning (> 0.55) lasts > 1.35s (even at low speed!),
          // skip trapped waypoint & recover cleanly onto open road so L4 NEVER spins in circles!
          if (!waitingForRule && Math.abs(steer) > 0.55 && speedKmh > 0.5 && fsdBreakoutSec <= 0) {
            fsdSpinSec += dt;
            if (fsdSpinSec >= 1.35) {
              fsdSpinSec = 0;
              fsdRepeatStuckCount++;
              fsdRouteSegIdx = Math.min(Math.max(0, route.length - 1), fsdRouteSegIdx + 2);
              fsdLocalChain = [];
              fsdBreakoutSec = 1.6;
              if (fsdRepeatStuckCount >= 2) {
                recoverToNearestRoad();
              }
            }
          } else {
            fsdSpinSec = Math.max(0, fsdSpinSec - dt * 2.5);
          }
          fsdSteerDeg = steer * 32;
          fsdLaneCarpet.rotation.y = -steer * 0.25;

          fsdTargetSpeedKmh = emergencyStop ? 0 : Math.round(avCmd.targetSpeedKmh);
          if (emergencyStop || fsdTargetSpeedKmh <= 1) {
            fsdLonPid.reset();
            throttle = 0;
            brake = true;
          } else {
            const lon = fsdLonPid.step(fsdTargetSpeedKmh, speedKmh, dt);
            throttle = lon.throttle;
            brake = lon.brake;
          }
        }
      } else {
        // Manual Self-Driving AR Navigation (🚗 自驾导航): keep glowing cyan 3D navigation carpet
        // & animated chevrons pointing toward the upcoming GPS route turn while manually steering!
        const manualDest = opts.getAutopilotDestination?.() ?? null;
        const manualRawRoute = opts.getAutopilotRoute?.() ?? [];
        const hasManualNav = Boolean(manualDest) || manualRawRoute.length >= 2;
        fsdCarpetGroup.visible = hasManualNav;
        if (hasManualNav) {
          fsdPulsePhase += dt * 4.2;
          fsdRing.scale.setScalar(1 + Math.sin(fsdPulsePhase) * 0.06);
          for (let i = 0; i < fsdChevrons.length; i++) {
            const c = fsdChevrons[i]!;
            const progress = ((fsdPulsePhase * 0.45 + i * 0.25) % 1);
            c.position.z = 3.2 + progress * 9.5;
            (c.material as THREE.MeshBasicMaterial).opacity = Math.sin(progress * Math.PI) * 0.72;
          }
          const mPos = body.position();
          const mHeading = body.heading();
          let mTarget: { x: number; z: number } | null = manualDest;
          if (manualRawRoute.length >= 2) {
            const mRoute = manualRawRoute.map((pt) =>
              Array.isArray(pt) ? { x: pt[0], z: pt[1] } : (pt as { x: number; z: number }),
            );
            const proj = sampleRouteLookahead(mPos, mRoute, 0, 18, 0.45);
            mTarget = proj.lookTarget;
          }
          if (mTarget) {
            const targAng = Math.atan2(mTarget.z - mPos.z, mTarget.x - mPos.x);
            const diff = Math.atan2(Math.sin(targAng - mHeading), Math.cos(targAng - mHeading));
            fsdCarpetGroup.rotation.y = THREE.MathUtils.damp(
              fsdCarpetGroup.rotation.y,
              THREE.MathUtils.clamp(-diff, -0.85, 0.85),
              8,
              dt,
            );
          }
        } else {
          fsdCarpetGroup.rotation.y = 0;
        }
        const automatic = opts.autoForward?.() === true;
        if (automatic && (reverse || brake || throttle < -0.12)) opts.onStopAutoForward?.();
        if (gasPressed || (automatic && !reverse && !brake && throttle >= -0.12)) throttle += 1;
        if (reverse) throttle -= 1;
        if (keys.has("a") || keys.has("arrowleft")) steer -= 1;
        if (keys.has("d") || keys.has("arrowright")) steer += 1;
      }
      const name = currentRide().name;
      const voice = /^(自行车|电助力自行车|滑板车|滑板|轮滑)$/.test(name) ? "bicycle"
        : name === "电动车" ? "electric" : name.includes("摩托") ? "motorcycle"
        : currentRide().railModel ? "rail" : "car";
      rideAudio.update(voice, body.speedKmh());
      body.drive(steer, throttle, brake, keys.has("shift") || opts.boost?.() === true);
      // Anti-tunnel bridge-ramp/deck lock: prevents a dynamic rigidbody from clipping under a
      // zero-thickness trimesh ramp leading edge or falling through a bridge deck seam!
      // Only engages when the deck is within 1.45 m above the car (never pulls ground cars up to 5.3 m overpasses).
      // Seamless momentum-preserving ramp/bridge deck elevation assist:
      // 1) Prevents a lockRotations() cuboid from snagging on ramp lips or tunneling under thin trimesh ramps.
      // 2) Uses body.liftToFloor() (never body.place()) so forward speed & steering stay 100% fluid!
      // 3) Uses true wheel-bottom floorY (postPos.y - height/2) so ground cars under 5.3m overpasses are NEVER pulled up!
      let postPos = body.position();
      const postHeading = body.heading();
      const activeRide = currentRide();
      let postFloorY = postPos.y - activeRide.spec.height * 0.5;
      let postDeckY: number | null = null;
      if (!activeRide.watercraft) {
        postDeckY = opts.getDeckHeightAt?.(postPos.x, postPos.z, postFloorY) ?? null;
        const ground = opts.groundHeightAt?.(postPos.x, postPos.z);
        // A missing sample at a tile seam must not teleport the car beneath the bridge.
        if (postDeckY !== null) lastDeckContact = performance.now();
        if (ground !== undefined && postFloorY > ground + 0.65 && postDeckY === null &&
            performance.now() - lastDeckContact > 750 && body.snapToFloor) {
          // Recover vehicles popped upward by curb/vehicle collisions or stranded on obsolete streamed surfaces.
          // Preserve horizontal velocity when returning to supported terrain.
          body.snapToFloor(ground);
          postPos = body.position();
          postFloorY = postPos.y - activeRide.spec.height * 0.5;
        }
        // Engage anti-tunnel lift only when truly sinking > 0.09 m below the deck (not 1.5 cm,
        // which previously fought Rapier's contact solver every frame on sloped bridge ramps!).
        if (postDeckY !== null && postDeckY > postFloorY + 0.09 && postDeckY - postFloorY < 1.55) {
          body.liftToFloor?.(postDeckY);
          postPos = body.position();
          postFloorY = postPos.y - activeRide.spec.height * 0.5;
        }
      }
      const movingForward = throttle >= -0.05;
      // Only enforce ground-level water/pier/pole barriers when strictly on ground (NOT on any
      // elevated bridge deck or ramp entry!); also check 1.8m ahead so entering a ramp mouth
      // never triggers a ground-level barrier rollback that kills speed from 48 -> 0 km/h.
      const aheadDeckY = !activeRide.watercraft
        ? (opts.getDeckHeightAt?.(postPos.x + Math.cos(postHeading) * 1.8, postPos.z + Math.sin(postHeading) * 1.8, postFloorY) ?? null)
        : null;
      const onBridgeNow = postFloorY >= 0.14 ||
        (postDeckY !== null && postDeckY >= 0.02 && Math.abs(postDeckY - postFloorY) < 1.55) ||
        (aheadDeckY !== null && aheadDeckY >= 0.04 && Math.abs(aheadDeckY - postFloorY) < 1.55);
      // The chassis can rise over curbs. Only a reachable road deck supports a
      // car over water, in either gear. Keep the pier lookahead separate.
      const supported = postDeckY !== null || aheadDeckY !== null ||
        (postFloorY > 0.14 && performance.now() - lastDeckContact < 750);
      const hitWater = !supported && !activeRide.watercraft && opts.isWater?.(postPos.x, postPos.z);
      const hitBarrier = !onBridgeNow && movingForward && opts.isBlocked?.(postPos.x, postPos.z, Math.max(0.75, activeRide.spec.width * 0.44));
      // Recovery uses the previous local pose. A streamed move or vehicle relocation
      // must never make the prior driving location a rollback destination.
      const previousPoseNearby = Math.hypot(previousPosition.x - postPos.x, previousPosition.z - postPos.z) <= 12;
      if (previousPoseNearby && ((hitWater && !opts.isWater?.(previousPosition.x, previousPosition.z)) ||
          (hitBarrier && !opts.isBlocked?.(previousPosition.x, previousPosition.z, 0.55)))) {
        const bdx = previousPosition.x - postPos.x;
        const bdz = previousPosition.z - postPos.z;
        const bd = Math.hypot(bdx, bdz);
        const pushX = bd > 1e-3 ? previousPosition.x + (bdx / bd) * 0.65 : previousPosition.x;
        const pushZ = bd > 1e-3 ? previousPosition.z + (bdz / bd) * 0.65 : previousPosition.z;
        const groundY = opts.groundHeightAt ? opts.groundHeightAt(pushX, pushZ) : 0;
        const pushDeckY = opts.getDeckHeightAt?.(pushX, pushZ, postFloorY) ?? null;
        const safeY = pushDeckY !== null ? Math.max(groundY, pushDeckY + 0.04) : groundY;
        if (hitWater && opts.isWater?.(pushX, pushZ)) {
          body.place(previousPosition.x, previousPosition.z, postHeading, opts.groundHeightAt?.(previousPosition.x, previousPosition.z) ?? 0);
        } else {
          body.place(pushX, pushZ, postHeading, safeY);
        }
        postPos = body.position();
        postFloorY = postPos.y - activeRide.spec.height * 0.5;
        if (autopilotActive && fsdReverseSec <= 0) {
          const openSide = fsdReverseSteer >= 0 ? -1 : 1;
          fsdReverseSec = 1.0;
          fsdReverseSteer = -openSide;
          fsdDodgeBiasM = openSide * 1.45;
          fsdDodgeHoldSec = 1.5;
          fsdLocalChain = [];
          fsdModeLabel = hitWater ? "🌊 FSD 岸线防涉水换向" : "🔄 FSD 立柱/障碍倒车侧移绕行";
        }
      }
      // Anti-wall-trap guard: every 0.30s verify the vehicle hasn't clipped inside a building/podium
      if (opts.recoverEmbedded && now - lastEmbedCheckAt >= 300) {
        lastEmbedCheckAt = now;
        const safe = opts.recoverEmbedded(body.position(), body.heading(), currentRide().spec);
        if (safe) {
          body.place(safe.x, safe.z, safe.heading, safe.floorY);
          fsdLocalChain = [];
          fsdRouteSegIdx = 0;
          fsdReverseSec = 0;
          opts.onRecover?.();
        }
      }
      previousPosition.copy(group.position);
      const previousYaw = group.rotation.y;
      if (!activeRide.watercraft) {
        const center = opts.groundHeightAt?.(postPos.x, postPos.z);
        if (center !== undefined && center > postFloorY + 0.09) body.liftToFloor?.(center);
      }
      syncMesh();
      // Dynamic spring-damper vehicle suspension: acceleration squat, braking nose-dive & cornering body roll!
      const curSpeedMs = body.speedKmh() / 3.6;
      const longAccel = THREE.MathUtils.clamp((curSpeedMs - prevSpeedMs) / Math.max(0.016, dt), -14, 14);
      prevSpeedMs = curSpeedMs;
      const isTwoWheel = /^(自行车|电助力自行车|滑板车|滑板|轮滑|电动车|踏板摩托|摩托车)$/.test(currentRide().name);
      const targetPitch = (isTwoWheel
        ? THREE.MathUtils.clamp(-longAccel * 0.0045, -0.04, 0.04)
        : THREE.MathUtils.clamp(-longAccel * (longAccel > 0 ? 0.002 : 0.0065), -0.018, 0.055));
      // 2-wheelers lean INTO the turn; 4-wheel cars have subtle, silky luxury-sedan body roll (zero left-right wobble!)
      const speedFactor = Math.min(1, Math.abs(curSpeedMs) / 12);
      const targetRoll = isTwoWheel
        ? THREE.MathUtils.clamp(-steer * speedFactor * 0.22, -0.24, 0.24)
        : autopilotActive && Math.abs(steer) < 0.28
          ? 0
          : THREE.MathUtils.clamp(steer * speedFactor * (autopilotActive ? 0.005 : 0.016), -0.02, 0.02);
      suspPitch = THREE.MathUtils.damp(suspPitch, targetPitch, 6.5, dt);
      suspRoll = THREE.MathUtils.damp(suspRoll, targetRoll, 5.2, dt);
      if (!activeRide.watercraft) {
        inner.rotation.x = terrainPitch + suspPitch;
        inner.rotation.z = terrainRoll + suspRoll;
      }
      const hit = body.consumeImpact?.() ?? 0;
      if (Math.abs(hit) > 2.25 && now - lastHitTime > 350) {
        lastHitTime = now;
        damage = Math.min(1, damage + Math.abs(hit) * 0.13);
        const ride = currentRide();
        scrape.position.set(ride.spec.width * 0.23, ride.spec.height * 0.46, Math.sign(hit) * (ride.length / 2 + 0.005));
        scrape.rotation.y = hit < 0 ? Math.PI : 0;
        scrape.scale.setScalar(0.58 + damage * 0.52);
        // Keep legacy 5-line wireframe scrape permanently hidden (sparks + vehicleDamage.ts handle physical damage cleanly)
        scrape.visible = false;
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
      const nearby = dx * dx + dz * dz < 25;
      const displacement = nearby ? distance : 0;
      const yawChange = group.rotation.y - previousYaw;
      const yawDelta = nearby ? Math.atan2(Math.sin(yawChange), Math.cos(yawChange)) : 0;
      wheelRig?.update(displacement, steer, dt, yawDelta);
      wheelRig?.fitGround(wheelSurface);
      const blade = wheelRig?.blade;
      if (blade) {
        blade.update(bladeWorking, throttle, steer, dt);
        const workArea = soilBounds;
        if (bladeWorking && blade.lowered && soil && workArea && throttle > 0 &&
            soil.push(blade.cuttingEdge(cuttingEdge), group.rotation.y + Math.PI / 2, displacement, (x, z) =>
              Math.hypot(x - workArea.x, z - workArea.z) < 22 &&
              Math.abs((opts.groundHeightAt?.(x, z) ?? 0) - workArea.y) < 0.24 && soilSpaceClear(x, z)) && now >= nextWorkEvent) {
          nextWorkEvent = now + 650;
          opts.onDozerWork?.(cuttingEdge);
        }
      }
      if (steeringWheel) {
        const axis = steeringWheel.name === UTILITY_STEERING ? "z" : "x";
        steeringWheel.rotation[axis] = THREE.MathUtils.damp(steeringWheel.rotation[axis], -steer * 0.65, 11, dt);
      }
      if (bikeContacts?.accelerator) {
        const pedal = bikeContacts.accelerator;
        pedal.rotation.x = THREE.MathUtils.damp(pedal.rotation.x, Math.max(0, throttle) * 0.24, 12, dt);
      }
      if (bicycleFork) bicycleFork.rotation.y = THREE.MathUtils.damp(bicycleFork.rotation.y, -steer * 0.27, 12, dt);
      if (crankPivot) {
        const cadence = throttle > 0.03 && displacement > 0.0002
          ? THREE.MathUtils.clamp(body.speedKmh() / 12, 0.25, 1.65) : 0;
        pedalPhase = (pedalPhase + dt * cadence * Math.PI * 2) % (Math.PI * 2);
        crankPivot.rotation.x = pedalPhase;
        for (const platform of pedalPlatforms) platform.rotation.x = -pedalPhase;
      }
    },
    dispose() {
      soil?.dispose();
      disposed = true;
      rideAudio.dispose();
      opts.scene.remove(sparks);
      sparksGeometry.dispose();
      sparkMaterial.dispose();
      crackShape.dispose();
      crackMaterial.dispose();
      contactShadowGeo.dispose();
      contactShadowMat.dispose();
      wakeGeo.dispose();
      wakeMat.dispose();
      aoTex?.dispose();
      fsdRingGeo.dispose();
      fsdRingMat.dispose();
      fsdLaneGeo.dispose();
      fsdLaneMat.dispose();
      chevGeo.dispose();
      for (const c of fsdChevrons) (c.material as THREE.Material).dispose();
      loadSerial++;
      detachModel();
      for (const cached of modelCache.values()) disposeVehicleModel(cached.model);
      for (const model of loadingRides) disposeVehicleModel(model);
      loadingRides.clear();
      modelCache.clear();
      if (activeRider && activeRider.parent === inner) opts.scene.add(activeRider);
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
    if (object instanceof THREE.InstancedMesh) object.dispose();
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
