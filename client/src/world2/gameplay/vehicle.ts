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
import { computeOpenPilotLateral, LongitudinalPidController, planLocalRoadChain, sampleRouteLookahead, type AvPoint2D, type RouteProjection } from "./openPilotL4";
import { DETAILED_SEDAN_URL, finishSedan } from "./sedanFinish";
import { matchesKeyAction } from "./keybindings";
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
const carSpec = (width: number, height: number, length: number, maxSpeedKmh: number, acceleration: number, steerRate: number): VehicleSpec => ({ width, height, length, maxSpeedKmh, acceleration, steerRate });
const RIDE_TYPES: RideDef[] = [
  // GTA 6 realistic proportions (~4.65 m sedan / ~1.44 m roof vs ~1.8 m character)
  // All player land vehicles use high-detail multi-material GLBs (51k street-optimized sedan);
  // watercraft use custom clearcoat PBR hulls with animated wake foam & wave bobbing.
  { name: "轿车", url: CAR_GLB_URL, length: 4.65, spec: carSpec(1.92, 1.44, 4.65, 48, 7.2, 1.15), reverseModel: true },
  {
    name: "法拉利红 · 湾区超跑 GT",
    url: CAR_GLB_URL,
    length: 4.58,
    spec: carSpec(2.02, 1.24, 4.58, 86, 12.2, 1.44),
    reverseModel: true,
    luxuryStyle: { paintHex: 0xc8102e, accentHex: 0x11151d, gtWing: true, wideStance: true },
  },
  {
    name: "兰博基尼黄 · 飓风超跑",
    url: CAR_GLB_URL,
    length: 4.56,
    spec: carSpec(2.04, 1.22, 4.56, 90, 12.8, 1.46),
    reverseModel: true,
    luxuryStyle: { paintHex: 0xf5b800, accentHex: 0x161922, gtWing: true, wideStance: true },
  },
  {
    name: "蒂芙尼蓝 · 保时捷 Taycan",
    url: CAR_GLB_URL,
    length: 4.78,
    spec: carSpec(1.98, 1.32, 4.78, 82, 11.4, 1.38),
    reverseModel: true,
    luxuryStyle: { paintHex: 0x2ec4b6, accentHex: 0x0f172a, gtWing: false, wideStance: true },
  },
  {
    name: "珠光白 · 迈巴赫 S680",
    url: CAR_GLB_URL,
    length: 5.08,
    spec: carSpec(1.96, 1.48, 5.08, 74, 9.6, 1.24),
    reverseModel: true,
    luxuryStyle: { paintHex: 0xf4f6fb, accentHex: 0xd4af37, hoodOrnament: true },
  },
  {
    name: "曜石金 · 劳斯莱斯幻影",
    url: CAR_GLB_URL,
    length: 5.22,
    spec: carSpec(2.00, 1.54, 5.22, 70, 9.2, 1.18),
    reverseModel: true,
    luxuryStyle: { paintHex: 0x10141c, accentHex: 0xe6c15a, hoodOrnament: true },
  },
  { name: "前海超跑 GT", url: CAR_GLB_URL, length: 4.62, spec: carSpec(1.96, 1.30, 4.62, 76, 10.6, 1.38), reverseModel: true, luxuryStyle: { paintHex: 0x1d4ed8, accentHex: 0x111827, gtWing: true, wideStance: true } },
  { name: "豪华行政商务车", url: "./models/vehicles/van-street.glb", length: 4.95, spec: carSpec(1.98, 1.85, 4.95, 52, 7.4, 1.15) },
  { name: "治安铁骑警车", url: CAR_GLB_URL, length: 4.65, spec: carSpec(1.92, 1.48, 4.65, 64, 8.8, 1.28), reverseModel: true },
  { name: "湾警特勤冲锋车", url: "./models/vehicles/van-street.glb", length: 4.85, spec: carSpec(2.02, 1.94, 4.85, 60, 8.2, 1.22) },
  { name: "出租车", url: CAR_GLB_URL, length: 4.65, spec: carSpec(1.92, 1.46, 4.65, 48, 6.8, 1.15), reverseModel: true },
  { name: "RoboTaxi 无人出租", url: CAR_GLB_URL, length: 4.65, spec: carSpec(1.92, 1.48, 4.65, 46, 6.6, 1.15), reverseModel: true },
  { name: "海湾豪华快艇", url: "", length: 6.8, spec: carSpec(2.35, 1.45, 6.8, 62, 8.5, 1.35), watercraft: "speedboat" },
  { name: "维港豪华游艇", url: "", length: 12.6, spec: carSpec(3.6, 3.1, 12.6, 46, 5.4, 0.85), watercraft: "yacht" },
  { name: "面包车", url: "./models/vehicles/van-street.glb", length: 4.4, spec: carSpec(1.9, 1.8, 4.4, 38, 5, 0.95) },
  { name: "配送货车", url: "./models/vehicles/delivery-street.glb", length: 4.4, spec: carSpec(1.9, 1.9, 4.4, 35, 4.5, 0.9) },
  { name: "货车", url: "./models/vehicles/truck-street.glb", length: 5.6, spec: carSpec(2.2, 2.5, 5.6, 32, 4, 0.8) },
  { name: "大型货车", url: "./models/world/vehicles/heavy_truck.glb", length: 8.5, spec: carSpec(2.5, 3.2, 8.5, 28, 3.4, 0.65) },
  { name: "城市公交", url: "./models/world/vehicles/city_bus.glb", length: 7.6, spec: carSpec(2.5, 3.1, 7.6, 32, 3.8, 0.7) },
  { name: "双层观光巴士", url: "./models/world/vehicles/city_bus.glb", length: 8.2, spec: carSpec(2.52, 3.35, 8.2, 36, 4.2, 0.72) },
  { name: "地铁列车", url: "./models/train/train-electric-subway-a.glb", length: 10, spec: carSpec(3, 3.2, 10, 80, 5, 0.32), railModel: true },
  { name: "高铁列车", url: "./models/train/train-electric-bullet-a.glb", length: 12, spec: carSpec(3.2, 3.4, 12, 120, 7, 0.28), railModel: true },
  { name: "摩托车", url: "./models/vehicles/sport-touring-motorcycle-street.glb", length: 2.1, spec: carSpec(0.85, 1.45, 2.1, 55, 7, 1.7) },
  { name: "重机街跑摩托", url: "./models/world/vehicles/sport-motorcycle.glb", length: 2.15, spec: carSpec(0.86, 1.42, 2.15, 62, 8.2, 1.75) },
  { name: "踏板摩托", url: "./models/vehicles/vino-scooter-street.glb", length: 1.8, spec: carSpec(0.75, 1.25, 1.8, 48, 5.5, 1.6) },
  { name: "自行车", url: "./models/vehicles/city-bicycle.glb", length: 1.8, spec: carSpec(0.65, 1.55, 1.8, 22, 2.4, 1.7) },
  { name: "电动车", url: "./models/vehicles/vino-scooter-street.glb", length: 1.76, spec: carSpec(0.74, 1.25, 1.76, 25, 3.1, 1.5) },
  { name: "电助力自行车", url: "./models/vehicles/ebike.glb", length: 1.8, spec: carSpec(0.7, 1.5, 1.8, 25, 3.1, 1.5) },
  { name: "挖掘机", url: "./models/world/vehicles/tracked_excavator.glb", length: 4.6, spec: carSpec(2.4, 2.8, 4.6, 12, 2, 0.5) },
  { name: "推土机", url: "./models/world/vehicles/tracked_bulldozer.glb", length: 4.8, spec: carSpec(2.7, 2.2, 4.8, 10, 1.8, 0.45) },
  { name: "拖拉机", url: "./models/world/vehicles/farm_tractor.glb", length: 4.2, spec: carSpec(2, 2.2, 4.2, 20, 2.5, 0.65) },
];

export interface VehicleControllerOpts {
  scene: THREE.Scene;
  createVehicle: (x: number, z: number, heading: number, spec: VehicleSpec) => VehicleBodyLike;
  spawn: { x: number; z: number; heading: number };
  getPlayerPos: () => Vec3Like;
  getTimeOfDay?: () => number;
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
  /** Optional L4 Autonomous Driving (FSD) path points in world coordinates. */
  getAutopilotRoute?: () => ReadonlyArray<{ x: number; z: number } | readonly [number, number]>;
  /** Optional active destination when route graph is still loading or has a plaza gap. */
  getAutopilotDestination?: () => { x: number; z: number } | null;
  /** Real-time traffic & signal light perception for L4 rule compliance. */
  getAutopilotTraffic?: (pos: { x: number; z: number }, heading: number) => {
    redLightDist: number | null;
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
  getNearbyRoads?: () => ReadonlyArray<{ kind: string; points: [number, number][] }>;
  /** Shoreline / coastal water geofence so L4 Autopilot NEVER drives into water. */
  isWater?: (x: number, z: number) => boolean;
  /** Building footprint check so L4 Autopilot steers around walls instead of colliding. */
  isBlocked?: (x: number, z: number, radius?: number) => boolean;
  onAutopilotArrive?: () => void;
  onHorn?: (pos: { x: number; z: number }) => void;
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
  readonly meshKind: "glb" | "primitive" | "loading";
  readonly vehicleName: string;
  readonly body: VehicleBodyLike;
  readonly carGroup: THREE.Group;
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
  boardAtPose(x: number, z: number, heading: number, rideTypeName?: string): boolean;
  /** True when the active ride is a speedboat or yacht. */
  readonly isWatercraft: boolean;
  exit(): boolean;
  /** Where the player steps out after exit() — read right after exit(). */
  getExitPosition(): Vec3Like;
  nearestDistance(playerPos: Vec3Like): number;
  cycleType(): string | null;
  selectType(name: string): string | null;
  availableTypes(): string[];
  setPedalInput?(gas: boolean, brake: boolean): void;
  cycleHeadlights?(): "off" | "low" | "high";
  getHeadlightMode?(): "off" | "low" | "high";
  toggleWipers?(): boolean;
  getWipersOn?(): boolean;
  toggleDoor?(): boolean;
  getDoorOpen?(): boolean;
  honkHorn?(): void;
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
    return { root, seat: new THREE.Vector3(0, hullH + 1.45, -0.1) };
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

  // Night headlights, taillights, and road illumination beam (+Z in inner is forward)
  const nightLights = new THREE.Group();
  nightLights.name = "vehicle-night-lights";
  const headLensGeo = new THREE.BoxGeometry(0.24, 0.12, 0.06);
  const headLensMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc, toneMapped: false });
  const tailLensGeo = new THREE.BoxGeometry(0.24, 0.11, 0.06);
  const tailLensMat = new THREE.MeshBasicMaterial({ color: 0xff261b, toneMapped: false });
  const headLeft = new THREE.Mesh(headLensGeo, headLensMat);
  const headRight = new THREE.Mesh(headLensGeo, headLensMat);
  const tailLeft = new THREE.Mesh(tailLensGeo, tailLensMat);
  const tailRight = new THREE.Mesh(tailLensGeo, tailLensMat);
  const beamCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  if (beamCanvas) {
    beamCanvas.width = 128;
    beamCanvas.height = 256;
    const beamCtx = beamCanvas.getContext("2d");
    if (beamCtx) {
      const grad = beamCtx.createLinearGradient(0, 256, 0, 0);
      grad.addColorStop(0, "rgba(255, 245, 200, 0.48)");
      grad.addColorStop(0.45, "rgba(255, 240, 185, 0.22)");
      grad.addColorStop(1, "rgba(255, 235, 170, 0)");
      beamCtx.fillStyle = grad;
      beamCtx.beginPath();
      beamCtx.moveTo(46, 256);
      beamCtx.lineTo(82, 256);
      beamCtx.lineTo(126, 0);
      beamCtx.lineTo(2, 0);
      beamCtx.closePath();
      beamCtx.fill();
    }
  }
  const beamTex = beamCanvas ? new THREE.CanvasTexture(beamCanvas) : null;
  if (beamTex) beamTex.colorSpace = THREE.SRGBColorSpace;
  const beamGeo = new THREE.PlaneGeometry(5.6, 13.5);
  beamGeo.rotateX(-Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({
    ...(beamTex ? { map: beamTex } : { color: 0xfff2c0 }),
    transparent: true,
    opacity: beamTex ? 0.85 : 0.25,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const roadBeam = new THREE.Mesh(beamGeo, beamMat);
  roadBeam.renderOrder = 3;
  const headSpot = new THREE.SpotLight(0xfff4d2, 3.2, 26, Math.PI / 4.2, 0.55, 1.4);
  headSpot.castShadow = false;
  nightLights.add(headLeft, headRight, tailLeft, tailRight, roadBeam, headSpot, headSpot.target);
  nightLights.visible = false;
  inner.add(nightLights);

  const layoutNightLights = (ride: RideDef) => {
    const nonMotor = /^(自行车|滑板车|滑板|轮滑)$/.test(ride.name);
    const singleLamp = /^(摩托车|踏板摩托|电动车|电助力自行车)$/.test(ride.name);
    const halfW = singleLamp ? 0 : Math.max(0.22, ride.spec.width * 0.34);
    const halfL = ride.length * 0.5 + 0.02;
    const lampY = Math.min(0.95, Math.max(0.42, ride.spec.height * 0.45));
    headLeft.position.set(-halfW * 0.82, lampY, halfL - 0.06);
    headRight.position.set(halfW * 0.82, lampY, halfL - 0.06);
    headRight.visible = !singleLamp;
    tailLeft.position.set(-halfW * 0.78, lampY * 0.96, -halfL + 0.08);
    tailRight.position.set(halfW * 0.78, lampY * 0.96, -halfL + 0.08);
    tailRight.visible = !singleLamp;
    roadBeam.position.set(0, 0.045, halfL + 6.6);
    roadBeam.scale.set(singleLamp ? 0.55 : 1, 1, singleLamp ? 0.72 : 1);
    headSpot.position.set(0, lampY + 0.15, halfL);
    headSpot.target.position.set(0, 0, halfL + 14);
    nightLights.userData.disabled = nonMotor;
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
  const wiperMat = new THREE.MeshStandardMaterial({ color: 0x111418, roughness: 0.45, metalness: 0.65 });
  const makeWiper = (x: number) => {
    const pivot = new THREE.Group();
    // Tuck wipers flush & nearly horizontal along the lower windshield cowl (never sticking above roof/A-pillars!)
    pivot.position.set(x, 0.87, 0.86);
    pivot.rotation.x = -0.62;
    pivot.rotation.z = -1.28;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.36, 0.014), wiperMat);
    arm.position.y = 0.18;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.30, 0.010), wiperMat);
    blade.position.set(0.008, 0.24, 0.006);
    pivot.add(arm, blade);
    return pivot;
  };
  const wiperLeft = makeWiper(0.30);
  const wiperRight = makeWiper(-0.18);
  cockpitGroup.add(wiperLeft, wiperRight);

  // Hinged left-side driver door panel (swings 0° -> 62° smoothly on boarding/exiting/button!)
  const driverDoorPivot = new THREE.Group();
  driverDoorPivot.position.set(0.95, 0.72, 0.66);
  const doorSkinMat = new THREE.MeshPhysicalMaterial({ color: 0x1e293b, roughness: 0.2, metalness: 0.65, clearcoat: 0.9 });
  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.66, 1.08), doorSkinMat);
  doorPanel.position.set(0, 0, -0.54);
  const doorGlass = new THREE.Mesh(
    new THREE.BoxGeometry(0.03, 0.36, 0.88),
    new THREE.MeshPhysicalMaterial({ color: 0x101c2a, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.55 }),
  );
  doorGlass.position.set(-0.02, 0.46, -0.50);
  const doorHandle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.14), new THREE.MeshStandardMaterial({ color: 0xdbe2ea, metalness: 0.9, roughness: 0.2 }));
  doorHandle.position.set(0.04, 0.18, -0.84);
  driverDoorPivot.add(doorPanel, doorGlass, doorHandle);
  driverDoorPivot.visible = false;
  cockpitGroup.add(driverDoorPivot);

  // Warm interior dome light (illuminates cabin when door opens) + Dynamic Headlight PointLight (penetrates night streets!)
  const cabinDomeLight = new THREE.PointLight(0xffe0a3, 0, 4.5, 1.6);
  cabinDomeLight.position.set(0, 1.24, 0.05);
  const headlightPoint = new THREE.PointLight(0xfff4d6, 0, 32, 1.4);
  headlightPoint.position.set(0, 0.85, 4.8);
  cockpitGroup.add(cabinDomeLight, headlightPoint);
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
    // Hide shadow & wipers/cockpit hardware until the GLB body finishes loading (zero floating wipers/shadow!)
    inner.visible = false;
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
      inner.visible = true;
      meshKind = "glb";
      return;
    }
    if (ride.watercraft) {
      const built = buildWatercraftMesh(ride.watercraft);
      const fitted = built.root;
      mountPoint = built.seat;
      inner.add(fitted);
      inner.visible = true;
      modelRoot = fitted;
      modelCache.set(ride.name, {
        model: fitted, crank: null, fork: null, pedals: [],
        wheels: createVehicleWheelRig(fitted, fitted), seat: built.seat, contacts: null,
      });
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
      const isHighResSedan = isHighResSedanRide(ride);
      const bindings = buildRideContacts(fitted, model, isHighResSedan ? "driver" : ride.name);
      const wheels = createVehicleWheelRig(fitted, model);
      if (isHighResSedan) {
        finishSedan(model, fitted, ride.name === "出租车" ? "taxi" : ride.name.startsWith("RoboTaxi") ? "robotaxi" : "private", ride.length);
      }
      // Bespoke luxury/supercar metallic clearcoat paint, low-wide stance, carbon GT wing & hood ornament
      if (ride.luxuryStyle) {
        const { paintHex, accentHex, gtWing, hoodOrnament, wideStance } = ride.luxuryStyle;
        if (wideStance) {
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
            if (!std || !("color" in std) || /(glass|window|tire|wheel|rim|lamp|light|chrome|interior|seat)/i.test(n)) return m;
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
        if (gtWing) {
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
        if (hoodOrnament) {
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
        inner.visible = true;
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
        inner.visible = true;
      }
      meshKind = "primitive";
    });
  };
  loadRideModel(initialRide);

  const rideAudio = createTransportAudio();
  const keys = new Set<string>();
  let driving = false;
  let riderMounted = false;
  let autopilotActive = false;
  let fsdModeLabel = "待命";
  let fsdTargetSpeedKmh = 36;
  let fsdRemainingMeters = 0;
  let fsdSteerDeg = 0;
  let fsdPulsePhase = 0;
  let fsdStuckSec = 0;
  let fsdReverseSec = 0;
  let fsdLeadWaitSec = 0;
  let fsdReverseSteer = 1;
  let fsdSpinSec = 0;
  let fsdBreakoutSec = 0;
  let fsdSmoothedSteer = 0;
  let fsdRouteSegIdx = 0;
  let fsdRouteSig = "";
  let fsdLocalChain: AvPoint2D[] = [];
  let fsdLocalChainAge = 99;
  let lastEmbedCheckAt = 0;
  let suspPitch = 0;
  let suspRoll = 0;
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
      ride.name === "踏板摩托";

    if (isHighResSedanRide(ride)) {
      // Enclosed cabin: strict headroom & shoulder clearance so tall builds, hats, helmets,
      // and backpacks NEVER clip through the roof, windshield, or seat backrest.
      const safeY = Math.min(0.68, 0.68 / Math.max(0.95, base.y));
      const safeXZ = Math.min(0.69, 0.69 / Math.max(0.95, base.x));
      activeRider.scale.set(base.x * safeXZ, base.y * safeY, base.z * safeXZ);
      activeRider.traverse((obj) => {
        if ((obj.name === "hero-identity-props" || obj.name === "hero-identity-gear") && obj.visible) {
          obj.visible = false;
          stowedCabinProps.push(obj);
        }
      });
    } else if (isTwoWheeler) {
      // Keep helmet/headwear & backpack visible on open 2-wheelers, while clamping extreme
      // height/build so knees & hands lock cleanly onto handlebars, saddle, and pedals.
      const clampY = Math.max(0.92, Math.min(1.05, base.y));
      const clampXZ = Math.max(0.90, Math.min(1.06, base.x));
      activeRider.scale.set(clampXZ, clampY, clampXZ);
    } else {
      activeRider.scale.copy(base);
    }

    if (isStandingDeck) {
      activeRider.position.set(0, 0.14, -0.04);
    } else {
      activeRider.position.set(0, Math.max(0.06, ride.spec.height * 0.07), -0.12);
      if (mountPoint) activeRider.position.copy(mountPoint).add(new THREE.Vector3(0, -0.70, 0.028));
    }
    activeRider.rotation.set(0, 0, 0);
    activeRider.visible = true;
    if (mountPoint && !isStandingDeck) {
      alignRideSeat(activeRider, mountPoint);
    }
  };
  const exitPos = { x: opts.spawn.x, y: 0, z: opts.spawn.z };
  const onKeyDown = (e: KeyboardEvent) => {
    const key = e.key.toLowerCase();
    if (e.defaultPrevented || (e.target instanceof HTMLElement &&
      (e.target.isContentEditable || e.target.matches("input, textarea, select") ||
        e.target.matches("button") && (key === " " || key === "enter")))) return;
    if (matchesKeyAction(e.key, "horn") && driving && !e.repeat) {
      wakeSound();
      sfx("horn");
      const p = body.position();
      opts.onHorn?.({ x: p.x, z: p.z });
    }
    if (matchesKeyAction(e.key, "autopilot") && driving && !e.repeat) {
      controller.toggleAutopilot();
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
    const ride = RIDE_TYPES[selectedIndex]!;
    const p = body.renderPosition?.() ?? body.position();
    let bobY = 0;
    if (ride.watercraft) {
      const t = performance.now() * 0.0022;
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
    group.position.set(p.x, p.y - ride.spec.height / 2 + bobY, p.z);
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
    get isWatercraft() { return Boolean(RIDE_TYPES[selectedIndex]!.watercraft); },
    get carGroup() { return group; },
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
      } else {
        fsdModeLabel = "L4 智驾领航";
        fsdStuckSec = 0;
        fsdReverseSec = 0;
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
      return bikeContacts ? sampleRideContacts(bikeContacts, isHighResSedanRide(RIDE_TYPES[selectedIndex]!)) : null;
    },
    alignRiderToSeat() {
      if (riderMounted && mountPoint && activeRider) alignRideSeat(activeRider, mountPoint);
    },
    syncRiderFit() {
      if (!activeRider) return;
      if (!driving || !riderMounted) {
        standingScale = activeRider.scale.clone();
        restoreStowedCabinProps();
      } else {
        applyMountedRiderFit(RIDE_TYPES[selectedIndex]!);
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
      body.configure(ride.spec);
      if (spawn) body.place(spawn.x, spawn.z, spawn.heading, spawn.floorY);
      layoutNightLights(ride);
      loadRideModel(ride);
      syncMesh();
      return ride.name;
    },
    availableTypes() { return RIDE_TYPES.map((ride) => ride.name); },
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
    },
    tryEnter() {
      if (driving || meshKind === "loading") return false;
      if (controller.nearestDistance(opts.getPlayerPos()) > 4.5) return false;
      driving = true;
      doorOpen = true;
      doorAutoCloseTimer = 0.85;
      playDoorLatchSfx(true);
      body.setParked?.(false);
      wakeSound();
      riderMounted = (Boolean(mountPoint) || ["摩托车", "踏板摩托", "自行车", "电动车", "滑板车", "滑板", "轮滑"].includes(RIDE_TYPES[selectedIndex]!.name)) && Boolean(activeRider);
      if (riderMounted && activeRider) {
        standingScale = activeRider.scale.clone();
        inner.add(activeRider);
        applyMountedRiderFit(RIDE_TYPES[selectedIndex]!);
      }
      opts.onEnter?.(riderMounted);
      return true;
    },
    boardAtPose(x: number, z: number, heading: number, rideTypeName?: string) {
      if (driving) return false;
      if (rideTypeName) {
        const nextIndex = RIDE_TYPES.findIndex((ride) => ride.name === rideTypeName);
        if (nextIndex >= 0 && nextIndex !== selectedIndex) {
          damage = 0;
          scrape.visible = false;
          selectedIndex = nextIndex;
          const ride = RIDE_TYPES[selectedIndex]!;
          body.configure(ride.spec);
          layoutNightLights(ride);
          loadRideModel(ride);
        }
      }
      const floorY = opts.groundHeightAt?.(x, z) ?? 0;
      body.place(x, z, heading, floorY);
      syncMesh();
      driving = true;
      body.setParked?.(false);
      wakeSound();
      const ride = RIDE_TYPES[selectedIndex]!;
      riderMounted = (Boolean(mountPoint) || Boolean(ride.watercraft) || ["摩托车", "踏板摩托", "自行车", "电动车", "滑板车", "滑板", "轮滑"].includes(ride.name)) && Boolean(activeRider);
      if (riderMounted && activeRider) {
        standingScale = activeRider.scale.clone();
        inner.add(activeRider);
        applyMountedRiderFit(ride);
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
      autopilotActive = false;
      fsdCarpetGroup.visible = false;
      body.setParked?.(true);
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
      const now = performance.now();
      const hour = opts.getTimeOfDay?.() ?? 12;
      const isNight = hour < 6.3 || hour >= 17.7;
      const showLights = isNight && !nightLights.userData.disabled;
      if (nightLights.visible !== showLights) nightLights.visible = showLights;
      if (showLights) {
        headSpot.intensity = driving ? 3.4 : 1.1;
        roadBeam.visible = driving;
      }
      const isCarLike = isHighResSedanRide(RIDE_TYPES[selectedIndex]!);
      cockpitGroup.visible = isCarLike;
      if (isCarLike) {
        const rideStyle = RIDE_TYPES[selectedIndex]!.luxuryStyle;
        doorSkinMat.color.setHex(rideStyle ? rideStyle.paintHex : 0x1e293b);
        if (doorAutoCloseTimer > 0) {
          doorAutoCloseTimer = Math.max(0, doorAutoCloseTimer - dt);
          if (doorAutoCloseTimer === 0 && doorOpen) {
            doorOpen = false;
            playDoorLatchSfx(false);
          }
        }
        const targetDoorAngle = doorOpen ? -1.08 : 0;
        doorAngle = THREE.MathUtils.damp(doorAngle, targetDoorAngle, 9, dt);
        // Hide synthetic box door panel (the real GLB sedan has sealed molded doors);
        // use warm cabin welcome dome light + audio latch chime for clean realism.
        driverDoorPivot.visible = false;
        cabinDomeLight.intensity = doorOpen ? 4.2 : 0;

        if (wipersOn) {
          wiperPhase += dt * 5.6;
          const sweep = Math.sin(wiperPhase) * 0.72 - 0.15;
          wiperLeft.rotation.z = sweep;
          wiperRight.rotation.z = sweep;
        } else {
          wiperLeft.rotation.z = THREE.MathUtils.damp(wiperLeft.rotation.z, -0.82, 8, dt);
          wiperRight.rotation.z = THREE.MathUtils.damp(wiperRight.rotation.z, -0.82, 8, dt);
        }

        // Real GTA 6 low/high beam illumination + road penetration
        if (headlightMode === "off") {
          headlightPoint.intensity = 0;
          nightLights.visible = false;
        } else if (headlightMode === "high") {
          nightLights.visible = true;
          headSpot.intensity = 6.2;
          roadBeam.visible = true;
          headlightPoint.color.setHex(0xeef6ff);
          headlightPoint.distance = 48;
          headlightPoint.intensity = 24;
          beamMat.opacity = 0.52;
        } else if (driving || showLights) {
          nightLights.visible = true;
          headSpot.intensity = driving ? 3.8 : 1.4;
          roadBeam.visible = driving;
          headlightPoint.color.setHex(0xfff1d0);
          headlightPoint.distance = 30;
          headlightPoint.intensity = driving ? 12 : 4;
          beamMat.opacity = 0.30;
        } else {
          headlightPoint.intensity = 0;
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
      let brake = keys.has(" ") || (pedalBrake && Math.abs(body.speedKmh()) > 2);
      const reverse = keys.has("s") || keys.has("arrowdown") || pedalBrake;
      const gasPressed = keys.has("w") || keys.has("arrowup") || pedalGas;
      if (isCarLike) {
        tailLensMat.color.setHex(brake || reverse ? 0xff1122 : 0xc82228);
      }
      const manualSteer = keys.has("a") || keys.has("arrowleft") || keys.has("d") || keys.has("arrowright") || Math.abs(steer) > 0.28;
      if (autopilotActive && (brake || reverse || manualSteer)) {
        autopilotActive = false;
        fsdCarpetGroup.visible = false;
        fsdModeLabel = "驾驶员已接管";
      }

      if (autopilotActive) {
        fsdCarpetGroup.visible = true;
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

        // Detect nearest road speed limit (China urban road rules)
        let nearestRoadDistSq = 28 * 28;
        for (const r of roads) {
          if (/footway|steps|path|pedestrian/i.test(r.kind)) continue;
          for (let i = 0; i < r.points.length; i += 2) {
            const pt = r.points[i]!;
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

        // Tight urban arc-length lookahead (9.5–18.0 m) hugs every 90° intersection cleanly at 25–38 km/h
        const lookaheadM = THREE.MathUtils.clamp(9.5 + (speedKmh / 3.6) * 0.65, 9.5, 18.0);
        let activeProjection: RouteProjection | null = null;

        // Detect whether `route` is a genuine multi-segment GPS road trajectory (>=3 pts)
        // vs a raw 2-point straight-line fallback across buildings/plazas.
        const isTrueGpsRoute = route.length >= 3 || (route.length === 2 && Math.hypot(route[1]!.x - route[0]!.x, route[1]!.z - route[0]!.z) <= 55);

        if (isTrueGpsRoute) {
          fsdModeLabel = "🛰️ L4 GPS 轨迹领航 (NOA)";
          const sig = `${route.length}:${Math.round(route[0]!.x)},${Math.round(route[0]!.z)}:${Math.round(route[route.length - 1]!.x)},${Math.round(route[route.length - 1]!.z)}`;
          if (sig !== fsdRouteSig) {
            fsdRouteSig = sig;
            fsdRouteSegIdx = 0;
          }
          activeProjection = sampleRouteLookahead(pos, route, fsdRouteSegIdx, lookaheadM, 1.65);
          fsdRouteSegIdx = activeProjection.segIdx;
          fsdRemainingMeters = activeProjection.remainingM;
          if (fsdRemainingMeters < 10.0) {
            autopilotActive = false;
            fsdCarpetGroup.visible = false;
            fsdModeLabel = "已到达目的地";
            body.drive(0, 0, true, false);
            opts.onAutopilotArrive?.();
            return;
          }
          lookTarget = activeProjection.lookTarget;
        } else {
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
          // Connected OSM Road-Chain Cruise: plan once and keep following until near chain end (NEVER reset every 2.4s!)
          fsdLocalChainAge += dt;
          const tailPt = fsdLocalChain.length >= 2 ? fsdLocalChain[fsdLocalChain.length - 1]! : null;
          const nearChainEnd = !tailPt || Math.hypot(tailPt.x - pos.x, tailPt.z - pos.z) < 28;
          if (fsdLocalChain.length < 2 || nearChainEnd || fsdLocalChainAge > 18.0) {
            fsdLocalChain = planLocalRoadChain(pos, heading, dest, roads, opts.isWater);
            fsdLocalChainAge = 0;
            fsdRouteSegIdx = 0;
          }
          if (fsdLocalChain.length >= 2) {
            activeProjection = sampleRouteLookahead(pos, fsdLocalChain, fsdRouteSegIdx, lookaheadM, 1.65);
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

        // Hard Water / Shoreline Geofence & Building Wall Probe: NEVER drive into water or walls!
        if (opts.isWater) {
          const waterAhead =
            opts.isWater(pos.x + fwdX * 6, pos.z + fwdZ * 6) ||
            opts.isWater(pos.x + fwdX * 12, pos.z + fwdZ * 12) ||
            (lookTarget ? opts.isWater(lookTarget.x, lookTarget.z) : false);
          if (waterAhead) {
            fsdModeLabel = "🌊 L4 岸线防落水保护";
            fsdReverseSec = Math.max(fsdReverseSec, 1.4);
            fsdReverseSteer = fsdReverseSteer >= 0 ? -1 : 1;
            fsdLocalChain = [];
          }
        }
        if (opts.isBlocked && fsdReverseSec <= 0) {
          const wallAhead = opts.isBlocked(pos.x + fwdX * 6.5, pos.z + fwdZ * 6.5, 1.4);
          if (wallAhead) {
            const leftClear = !opts.isBlocked(pos.x + (fwdX * 0.6 - rightX * 0.8) * 6.5, pos.z + (fwdZ * 0.6 - rightZ * 0.8) * 6.5, 1.4);
            const rightClear = !opts.isBlocked(pos.x + (fwdX * 0.6 + rightX * 0.8) * 6.5, pos.z + (fwdZ * 0.6 + rightZ * 0.8) * 6.5, 1.4);
            if (leftClear && !rightClear) {
              lookTarget = { x: pos.x + (fwdX * 0.4 - rightX * 0.9) * 14, z: pos.z + (fwdZ * 0.4 - rightZ * 0.9) * 14 };
              fsdModeLabel = "🛡️ L4 建筑避障左绕";
            } else if (rightClear) {
              lookTarget = { x: pos.x + (fwdX * 0.4 + rightX * 0.9) * 14, z: pos.z + (fwdZ * 0.4 + rightZ * 0.9) * 14 };
              fsdModeLabel = "🛡️ L4 建筑避障右绕";
            } else {
              fsdReverseSec = Math.max(fsdReverseSec, 1.2);
              fsdReverseSteer = fsdReverseSteer >= 0 ? -1 : 1;
              fsdLocalChain = [];
            }
          }
        }

        // ── Real-Time L4 Sensor Fusion: Traffic Lights, Vehicles, Pedestrians & Road Signs ──
        const trafficSense = opts.getAutopilotTraffic?.(pos, heading);
        const obstacles = opts.getAutopilotObstacles?.(pos, 18) ?? [];

        let waitingForRule = false;
        let hazardSpeedCapKmh = roadSpeedLimitKmh;
        let lateralAvoidanceM = 0;
        let emergencyStop = false;

        // 1. Red-light compliance (stop cleanly 4 m before stop line)
        if (trafficSense && trafficSense.redLightDist !== null) {
          const d = trafficSense.redLightDist;
          if (d <= 6.2) {
            emergencyStop = true;
            waitingForRule = true;
            hazardSpeedCapKmh = 0;
            fsdModeLabel = "🚦 L4 红灯停车等待";
          } else {
            const smoothCap = Math.max(4, (d - 4.5) * 2.6);
            if (smoothCap < hazardSpeedCapKmh) {
              hazardSpeedCapKmh = smoothCap;
              fsdModeLabel = "🚦 L4 前方红灯减速";
            }
            if (d <= 10 && speedKmh < 3) waitingForRule = true;
          }
        }

        // 2. Leading vehicle ACC & smart safe overtaking (passes left when clear, or auto-bypasses right after 1.5s!)
        if (trafficSense && trafficSense.leadVehicleDist !== null) {
          const d = trafficSense.leadVehicleDist;
          if (d <= 6.5) {
            fsdLeadWaitSec += dt;
            if (trafficSense.leadVehicleSpeedKmh < 8 && trafficSense.leftLaneClear && trafficSense.redLightDist === null) {
              lateralAvoidanceM -= 2.2;
              hazardSpeedCapKmh = Math.min(hazardSpeedCapKmh, 20);
              fsdModeLabel = "↪️ L4 安全借道超车";
            } else if (fsdLeadWaitSec >= 1.4) {
              // Never deadlock forever behind a slow/stopped vehicle or scooter: bypass cleanly to the open side
              lateralAvoidanceM += trafficSense.leadVehicleLateral >= 0 ? -2.2 : 2.2;
              hazardSpeedCapKmh = Math.min(hazardSpeedCapKmh, 20);
              fsdModeLabel = "↪️ L4 智能绕行";
            } else {
              emergencyStop = true;
              waitingForRule = true;
              hazardSpeedCapKmh = 0;
              fsdModeLabel = "🚗 L4 礼让前车停车";
            }
          } else {
            fsdLeadWaitSec = Math.max(0, fsdLeadWaitSec - dt * 2);
            if (d <= 20) {
              const followCap = Math.max(trafficSense.leadVehicleSpeedKmh * 0.92, (d - 5.5) * 2.2);
              if (followCap < hazardSpeedCapKmh) {
                hazardSpeedCapKmh = followCap;
                if (!waitingForRule) fsdModeLabel = "🚗 L4 智能跟车巡航";
              }
            }
          }
        } else {
          fsdLeadWaitSec = 0;
        }

        // 3. Pedestrian yield & static road-sign / pole / shelter avoidance
        for (const obs of obstacles) {
          const dx = obs.x - pos.x;
          const dz = obs.z - pos.z;
          const forward = dx * fwdX + dz * fwdZ;
          const lateral = dx * rightX + dz * rightZ; // + = right, - = left
          if (forward < 0.4 || forward > 15) continue;
          const safeHalfWidth = 1.08 + obs.radius;
          if (obs.kind === "pedestrian") {
            if (forward < 10.0 && Math.abs(lateral) < safeHalfWidth + 0.45) {
              emergencyStop = true;
              waitingForRule = true;
              hazardSpeedCapKmh = 0;
              fsdModeLabel = "🚶 L4 礼让行人";
            }
          } else if (Math.abs(lateral) < safeHalfWidth && forward < 10.5) {
            // Only dodge obstacles actually inside our lane (ignore sidewalk poles & streetlamps!)
            const urgency = 1 - forward / 10.5;
            const pushDir = lateral >= 0 ? -1 : 1;
            lateralAvoidanceM += pushDir * (safeHalfWidth + 0.4 - Math.abs(lateral)) * (0.45 + urgency * 0.35);
            hazardSpeedCapKmh = Math.min(hazardSpeedCapKmh, 22);
            if (!waitingForRule) fsdModeLabel = "🛡️ L4 避让前方障碍";
          }
        }
        lateralAvoidanceM = THREE.MathUtils.clamp(lateralAvoidanceM, -1.6, 1.6);

        if (fsdReverseSec > 0) {
          fsdReverseSec = Math.max(0, fsdReverseSec - dt);
          fsdModeLabel = "L4 智驾倒车脱困";
          throttle = -0.65;
          steer = fsdReverseSteer * 0.85;
          brake = false;
          fsdSteerDeg = steer * 30;
          fsdTargetSpeedKmh = 10;
          if (fsdReverseSec === 0) {
            fsdRouteSegIdx = 0;
        fsdRouteSig = "";
            fsdStuckSec = 0;
          }
        } else if (lookTarget) {
          if (!waitingForRule && speedKmh < 1.2) {
            fsdStuckSec += dt;
            if (fsdStuckSec >= 1.6) {
              fsdReverseSec = 1.3;
              fsdReverseSteer = fsdReverseSteer * -1;
              fsdStuckSec = 0;
            }
          } else {
            fsdStuckSec = Math.max(0, fsdStuckSec - dt * 2.5);
          }

          // Anti-orbit watchdog: if full-lock turning persists >2.2s while moving, break out straight toward destination!
          if (fsdBreakoutSec > 0) {
            fsdBreakoutSec = Math.max(0, fsdBreakoutSec - dt);
            if (dest) {
              const ddx = dest.x - pos.x;
              const ddz = dest.z - pos.z;
              const dd = Math.max(1, Math.hypot(ddx, ddz));
              lookTarget = { x: pos.x + (ddx / dd) * 34, z: pos.z + (ddz / dd) * 34 };
            } else {
              lookTarget = { x: pos.x + fwdX * 34, z: pos.z + fwdZ * 34 };
            }
            fsdModeLabel = "🛣️ L4 自动回正拉直";
          }

          const rideSpec = RIDE_TYPES[selectedIndex]!.spec;
          const avCmd = computeOpenPilotLateral(
            {
              x: pos.x,
              z: pos.z,
              heading,
              speedMs: speedKmh / 3.6,
              wheelbaseM: Math.max(1.5, rideSpec.length * 0.62),
            },
            lookTarget,
            lateralAvoidanceM,
            Math.min(rideSpec.maxSpeedKmh, hazardSpeedCapKmh),
            activeProjection,
          );
          const maxSteerCap = fsdBreakoutSec > 0 ? 0.45 : 1.0;
          fsdSmoothedSteer = THREE.MathUtils.damp(
            fsdSmoothedSteer,
            THREE.MathUtils.clamp(avCmd.steer, -maxSteerCap, maxSteerCap),
            9.0,
            dt,
          );
          steer = fsdSmoothedSteer;
          if (Math.abs(steer) > 0.78 && speedKmh > 2.5 && fsdBreakoutSec <= 0) {
            fsdSpinSec += dt;
            if (fsdSpinSec >= 3.5) {
              fsdSpinSec = 0;
              fsdRouteSegIdx = 0;
              fsdRouteSig = "";
              fsdBreakoutSec = 1.6;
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
        fsdCarpetGroup.visible = false;
        const automatic = opts.autoForward?.() === true;
        if (automatic && (reverse || brake || throttle < -0.12)) opts.onStopAutoForward?.();
        if (gasPressed || (automatic && !reverse && !brake && throttle >= -0.12)) throttle += 1;
        if (reverse) throttle -= 1;
        if (keys.has("a") || keys.has("arrowleft")) steer -= 1;
        if (keys.has("d") || keys.has("arrowright")) steer += 1;
      }
      const name = RIDE_TYPES[selectedIndex]!.name;
      const voice = /^(自行车|电助力自行车|滑板车|滑板|轮滑)$/.test(name) ? "bicycle"
        : name === "电动车" ? "electric" : name.includes("摩托") ? "motorcycle"
        : RIDE_TYPES[selectedIndex]!.railModel ? "rail" : "car";
      rideAudio.update(voice, body.speedKmh());
      body.drive(steer, throttle, brake, keys.has("shift") || opts.boost?.() === true);
      // Anti-wall-trap guard: every 0.30s verify the vehicle hasn't clipped inside a building/podium
      if (opts.recoverEmbedded && now - lastEmbedCheckAt >= 300) {
        lastEmbedCheckAt = now;
        const safe = opts.recoverEmbedded(body.position(), body.heading(), RIDE_TYPES[selectedIndex]!.spec);
        if (safe) {
          body.place(safe.x, safe.z, safe.heading, safe.floorY);
          fsdLocalChain = [];
          fsdRouteSegIdx = 0;
          fsdReverseSec = 0;
          opts.onRecover?.();
        }
      }
      previousPosition.copy(group.position);
      syncMesh();
      // Dynamic spring-damper vehicle suspension: acceleration squat, braking nose-dive & cornering body roll!
      const curSpeedMs = body.speedKmh() / 3.6;
      const longAccel = THREE.MathUtils.clamp((curSpeedMs - prevSpeedMs) / Math.max(0.016, dt), -14, 14);
      prevSpeedMs = curSpeedMs;
      const isTwoWheel = /^(自行车|电助力自行车|滑板车|滑板|轮滑|电动车|踏板摩托|摩托车)$/.test(RIDE_TYPES[selectedIndex]!.name);
      const targetPitch = isTwoWheel
        ? THREE.MathUtils.clamp(-longAccel * 0.0045, -0.04, 0.04)
        : THREE.MathUtils.clamp(-longAccel * 0.0065, -0.055, 0.055);
      // 2-wheelers lean INTO the turn; 4-wheel cars roll slightly OUTWARD on suspension springs
      const speedFactor = Math.min(1, Math.abs(curSpeedMs) / 10);
      const targetRoll = isTwoWheel
        ? THREE.MathUtils.clamp(-steer * speedFactor * 0.24, -0.26, 0.26)
        : THREE.MathUtils.clamp(steer * speedFactor * 0.048, -0.055, 0.055);
      suspPitch = THREE.MathUtils.damp(suspPitch, targetPitch, 9.5, dt);
      suspRoll = THREE.MathUtils.damp(suspRoll, targetRoll, 9.5, dt);
      inner.rotation.x = suspPitch;
      inner.rotation.z = suspRoll;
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
      headLensGeo.dispose();
      headLensMat.dispose();
      tailLensGeo.dispose();
      tailLensMat.dispose();
      beamGeo.dispose();
      beamMat.dispose();
      beamTex?.dispose();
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
