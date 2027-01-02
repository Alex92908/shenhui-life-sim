import { browserFrameCallbacks, type WorldFrameCallbacks } from "../render/worldFrameQueue";
import * as THREE from "three";
import { BusRouteSpatialIndex, type BusRouteAssignment, type MappedBusRoute } from "../data/busRoutes";
import { attachBusLedDisplays } from "../data/gbaTransitLivery";
import { createGLTFLoader } from "./modelLoader";
import { BORE_GROUPS, STREET_GROUPS } from "../physics";
import { mappedChain, mappedPath } from "../render/mappedBores";
import { tunnelConnectorWidth } from "../render/roads";
import tunnelTraffic from "../data/tunnelTraffic.json";
import type { SliceCity, SliceRoad } from "../cityData";
import type { PhysicsWorld } from "../physics";
import { setGroundedKinematicTarget } from "./kinematicGround";
import type { NpcCombatTarget } from "./npcs";
import { loadCharacterRig, type CharacterActor, type CharacterRig, type CharacterVariant } from "./character";
import { alignRideSeat, buildRideContacts, fitCabinRiderScale, sampleRideContacts } from "./rideContacts";
import { attachWearableToActor } from "./wearableAccessories";
import { batchVehicleBody, createVehicleWheelRig, simplifyVehicleGlass } from "./vehicleRig";
import { DETAILED_SEDAN_URL, finishSedan, fitSedanSteering, getCarContactShadowTex } from "./sedanFinish";
import { isElevatedRoad, roadLaneCount, carriagewayWidth } from "../render/roads";
import { eligibleRouteRoad } from "./explorationRoute";
import { isInsideWowReplicaPark } from "../render/gbaBuildingKit";
import { isInsideTicketedScenicPark } from "../render/gbaScenicParks";

type TrafficVehicleId =
  | "sedan" | "taxi" | "robotaxi"
  | "fastback" | "limousine" | "gt" | "supercar" | "coupe" | "mpv"
  | "van" | "cargovan" | "delivery" | "boxdelivery" | "truck" | "flatbedtruck" | "heavytruck" | "ambulance"
  | "motorcycle" | "bus" | "doubledeck" | "bicycle" | "ebike";
const TRAFFIC_ROSTER: TrafficVehicleId[] = [
  // Keep indices 0..3 intact for deterministic traffic signal & bumper-gap unit tests
  "sedan", "ebike", "taxi", "robotaxi",
  "fastback", "mpv", "limousine", "bus", "gt", "delivery",
  "cargovan", "coupe", "doubledeck", "van", "supercar", "boxdelivery",
  "motorcycle", "truck", "sedan", "flatbedtruck", "bicycle", "fastback",
  "ambulance", "mpv", "ebike", "heavytruck", "coupe", "sedan",
];
const MODEL_URLS: Record<TrafficVehicleId, string> = {
  sedan: DETAILED_SEDAN_URL,
  taxi: DETAILED_SEDAN_URL,
  robotaxi: DETAILED_SEDAN_URL,
  fastback: "./models/vehicles/electric-fastback-street.glb",
  limousine: "./models/vehicles/luxury-limousine-street.glb",
  gt: "./models/vehicles/grand-tourer-street.glb",
  supercar: "./models/vehicles/mid-engine-supercar-street.glb",
  coupe: "./models/vehicles/rear-engine-sports-coupe-street.glb",
  mpv: "./models/vehicles/passenger-van-street.glb",
  van: "./models/vehicles/crew-van-street.glb",
  cargovan: "./models/vehicles/van-street.glb?v=2",
  delivery: "./models/vehicles/electric-delivery-street.glb",
  boxdelivery: "./models/vehicles/delivery-street.glb?v=2",
  truck: "./models/vehicles/rigid-box-truck-street.glb",
  flatbedtruck: "./models/vehicles/truck-street.glb?v=2",
  heavytruck: "./models/vehicles/tipper-8x4-street.glb",
  ambulance: "./models/vehicles/ambulance-street.glb",
  motorcycle: "./models/vehicles/sport-touring-motorcycle-street.glb",
  bus: "./models/vehicles/city-bus-street.glb",
  doubledeck: "./models/vehicles/double-decker-bus-street.glb",
  bicycle: "./models/vehicles/city-bicycle.glb",
  ebike: "./models/vehicles/vino-scooter-street.glb",
};
const MODEL_LENGTHS: Record<TrafficVehicleId, number> = {
  sedan: 3.8, taxi: 3.8, robotaxi: 3.8,
  fastback: 4.75, limousine: 5.15, gt: 4.65, supercar: 4.55, coupe: 4.45, mpv: 5.05,
  van: 5.21, cargovan: 4.95, delivery: 5.36, boxdelivery: 5.45,
  truck: 6.57, flatbedtruck: 6.45, heavytruck: 8.08, ambulance: 5.65,
  motorcycle: 2.1, bus: 12.17, doubledeck: 11.8,
  bicycle: 1.8, ebike: 1.8,
};
const STREET_PAINT_PALETTE = [
  0xf8fafc, // Pearl Glacier White (Tesla / BYD Han)
  0x2563eb, // Gulf Sapphire Blue (Xiaomi SU7 / BMW)
  0x1e293b, // Obsidian Graphite Metallic
  0x4d6b53, // Olive Sage Metallic (SU7 / NIO)
  0x991b1b, // Soul Crystal Crimson Red
  0x94a3b8, // Liquid Titanium Silver
  0x0e7490, // Ocean Cyan Metallic (BYD Seal)
  0xb45309, // Champagne Sunset Bronze
  0x065f46, // Emerald Touring Green (AITO / Zeekr)
  0x334155, // Midnight Slate Blue
  0xd97706, // Solar Amber GT
  0xd6c7b2, // Desert Cashmere Beige
  0x5b21b6, // Deep Amethyst Metallic
  0x0f172a, // Piano Jet Black
  0x7c90a0, // Ice Mist Blue-Silver
  0xbe123c, // Carmine Rose Metallic
] as const;
const LOGISTICS_LIVERY_PALETTE = [
  0xf8fafc, // Cold-Chain Clean White
  0x18181b, // SF Express Jet Black
  0xea580c, // Huolala / Lalamove Vibrant Orange
  0x1d4ed8, // Sinotrans / Express Blue
  0xb91c1c, // JD Logistics Crimson
  0x15803d, // China Post / EMS Forest Green
  0xcbd5e1, // Brushed Aluminum Silver Cargo
  0xfacc15, // City Engineering Yellow
] as const;
const trafficPaintSwatchCache = new WeakMap<THREE.MeshStandardMaterial, Map<number, THREE.MeshStandardMaterial>>();
const loader = createGLTFLoader();
const TWO_WHEEL_NAMES: Partial<Record<TrafficVehicleId, string>> = {
  bicycle: "自行车", ebike: "电动车", motorcycle: "摩托车",
};

const CABIN_DRIVER_TYPES: Partial<Record<TrafficVehicleId, string>> = {
  sedan: "driver", taxi: "driver", fastback: "蒂芙尼蓝 · 保时捷 Taycan", limousine: "珠光白 · 迈巴赫 S680",
  gt: "前海超跑 GT", supercar: "法拉利红 · 湾区超跑 GT", coupe: "兰博基尼黄 · 飓风超跑", mpv: "豪华行政商务车",
  van: "面包车", cargovan: "面包车", delivery: "配送货车", boxdelivery: "配送货车", ambulance: "面包车",
  truck: "货车", flatbedtruck: "货车", heavytruck: "大型货车", bus: "城市公交", doubledeck: "双层观光巴士",
};
const PASSENGER_SEDAN = "./models/vehicles/graphite-sedan-hinged.glb";

function disposeModel(root: THREE.Object3D): void {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) material.dispose();
  });
}

/** Use the same corridor for braking and detecting a standstill. */
export function pedestrianClearance(width: number, player: boolean) {
  return width / 2 + (player ? 0.6 : 0.5);
}

// Keep the full padded scooter collider (0.50 m half-width) off the kerb.
export function cycleLaneOffset(width: number) {
  return Math.max(0, width / 2 - 1.05);
}

export function permitsBus(kind: string, width: number) {
  return width >= 6 && /^(motorway|trunk|primary|secondary|tertiary)(_link)?$/.test(kind);
}
function busModel(id: string) { return id === "bus" || id === "doubledeck"; }
interface Route {
  busAllowed: boolean;
  roadId: string;
  points: [number, number][];
  cumulative: number[];
  length: number;
  oneWay: boolean;
  width: number;
  laneOffset: number;
  elevated: boolean;
  bore?: { id: number; heights: number[] };
}

// The vehicle path is the same sampled polyline as the Rapier tunnel shell.
// Never split it at surface intersections, even where a road crosses at y=0.
const permissions: Record<string, number> = tunnelTraffic;
function* motorTunnels(features: SliceCity["underground"]) {
  const seen = new Set<number>();
  for (const feature of features ?? []) {
    if (feature.kind !== "road_tunnel") continue;
    const chain = mappedChain(feature);
    if (!chain) continue;
    const id = chain.ids[0]!, flags = permissions[id];
    if (flags === undefined || seen.has(id)) continue;
    seen.add(id);
    const path = mappedPath(chain);
    if (!path) continue;
    const width = path.widths ? Math.min(...path.widths) : path.width;
    const oneWay = !!(flags & 1);
    if (!oneWay && width < 6) continue;
    yield {
      roadId: "ug"+id, width, oneWay, busAllowed: width >= 6 && !!(flags & 2),
      points: path.points, cumulative: path.distances, length: path.total,
      laneOffset: Math.max(0,(width-4.4)/2), elevated: false,
      bore: { id, heights: path.heights },
    } satisfies Route;
  }
}

function floorOnRoute(route: Route, distance: number) {
  const h = route.bore!.heights, s = route.cumulative;
  let lo=0, hi=s.length-1;
  while (hi-lo>1) {
    const mid=(lo+hi)>>1;
    if (s[mid]! < distance) lo=mid; else hi=mid;
  }
  return THREE.MathUtils.lerp(h[lo]!,h[hi]!,THREE.MathUtils.clamp((distance-s[lo]!)/(s[hi]!-s[lo]!),0,1));
}

function makeRoute(road: SliceRoad, extended = false): Route | null {
  if (extended ? !eligibleRouteRoad(road, "drive") || Boolean(road.tunnel && road.tunnel !== "no")
    : (road.layer ?? 0) !== 0 || road.bridge || /footway|pedestrian|path|steps|cycleway|bridleway|service|track|corridor/i.test(road.kind)) return null;
  const points = road.oneway === -1 ? [...road.points].reverse() : road.points;
  if (points.length < 2) return null;
  const cumulative = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    cumulative.push(cumulative[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = cumulative[cumulative.length - 1] ?? 0;
  const oneWay = road.oneway === 1 || road.oneway === -1;
  const width = carriagewayWidth(road);
  const lanes = roadLaneCount(road);
  const laneOffset = width * (0.5 - 0.5 / lanes);
  return length >= (extended ? 0.05 : 4) ? { roadId: road.id, busAllowed: permitsBus(road.kind, width), points, cumulative, length, oneWay, width, laneOffset, elevated: isElevatedRoad(road) } : null;
}

/** OSM ways are stored in one arbitrary digitising direction. Build the
 * opposite carriage direction explicitly so ordinary two-way streets do
 * not render as a convoy all travelling with the mapper's line direction. */
function reverseRoute(route: Route): Route {
  const points = [...route.points].reverse();
  const cumulative = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    cumulative.push(cumulative[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return { ...route, points, cumulative, length: route.length,
    bore: route.bore && { id: route.bore.id, heights: [...route.bore.heights].reverse() } };
}

type TrafficGraph = { directions: Route[]; nextRoute: Map<Route, Route | null>; outgoingByRoute: Map<Route, Route[]> };

function* createRouteGraphSteps(roads: SliceRoad[], extended = false, features?: SliceCity["underground"]): Generator<void, TrafficGraph, void> {
  const routes: Route[] = [];
  const nodeKey = (x: number, z: number) => `${Math.round(x * 2)},${Math.round(z * 2)}`;
  const roadAtNode = new Map<string, string>();
  const junctionNodes = new Set<string>();
  const bores: Route[] = [];
  const mouths = new Set<string>();
  for (const route of motorTunnels(features)) {
    bores.push(route);
    for (const p of [route.points[0]!,route.points.at(-1)!]) {
      mouths.add(nodeKey(...p));
      junctionNodes.add(nodeKey(...p));
    }
    yield;
  }
  const approaches = new Set<SliceRoad>();
  const constructionEnds = new Set<string>();
  for (const road of roads) {
    if (road.kind === "construction" && road.points.length >= 2) {
      constructionEnds.add(road.points[0]!.join(","));
      constructionEnds.add(road.points.at(-1)!.join(","));
      continue;
    }
    // Include bridges immediately adjoining the portals (e.g. Ká Hó), and
    // short open cuts. Layer alone must never connect an overpass to a bore.
    if (mouths.size && road.points.length >= 2 &&
        (mouths.has(nodeKey(...road.points[0]!)) || mouths.has(nodeKey(...road.points.at(-1)!))) &&
        (isElevatedRoad(road) || tunnelConnectorWidth(road) !== null)) approaches.add(road);
    if (extended || approaches.has(road) ? eligibleRouteRoad(road, "drive") && (!road.tunnel || road.tunnel === "no") :
      (road.layer ?? 0) === 0 && !road.bridge && !/footway|pedestrian|path|steps|cycleway|bridleway|service|track|corridor/i.test(road.kind)) {
      for (const [x, z] of road.points) {
        const key = nodeKey(x, z);
        const neighbor = roadAtNode.get(key);
        if (neighbor === undefined) roadAtNode.set(key, road.id);
        else if (neighbor !== road.id) junctionNodes.add(key);
      }
    }
    yield;
  }
  for (const road of roads) {
    if (road.kind === "construction") continue;
    const approach = approaches.has(road);
    const source = approach && !isElevatedRoad(road) ? {...road,layer:0,widthM:tunnelConnectorWidth(road)} : road;
    let start = 0;
    for (let i = 1; i < road.points.length; i++) {
      const [x, z] = road.points[i]!;
      if (i < road.points.length - 1 && !junctionNodes.has(nodeKey(x, z))) continue;
      const route = makeRoute({ ...source, points: road.points.slice(start, i + 1) }, extended || approach);
      if (route) routes.push(route);
      start = i;
      yield;
    }
    yield;
  }
  routes.push(...bores);
  const directions: Route[] = [];
  for (const route of routes) {
    directions.push(route);
    if (!route.oneWay) directions.push(reverseRoute(route));
    yield;
  }
  const startBins = new Map<string, Route[]>();
  const binKey = (x: number, z: number) => `${Math.floor(x / 2)},${Math.floor(z / 2)}`;
  for (const route of directions) {
    const start = route.points[0]!;
    const key = binKey(start[0], start[1]);
    const bin = startBins.get(key) ?? [];
    bin.push(route);
    startBins.set(key, bin);
    yield;
  }
  const nextRoute = new Map<Route, Route | null>();
  const outgoingByRoute = new Map<Route, Route[]>();
  const closed = new Set<Route>();
  for (const route of directions) {
    const end = route.points.at(-1)!;
    const prev = route.points.at(-2)!;
    const hx = end[0] - prev[0];
    const hz = end[1] - prev[1];
    const hLen = Math.hypot(hx, hz) || 1;
    const [bx, bz] = binKey(end[0], end[1]).split(",").map(Number) as [number, number];
    const outgoing: Route[] = [];
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      for (const candidate of startBins.get(`${bx + dx},${bz + dz}`) ?? []) {
        const start = candidate.points[0]!;
        if (route.bore && route.roadId === candidate.roadId) continue;
        const tolerance = route.bore || candidate.bore ? 0.04 : extended && (route.elevated || candidate.elevated) ? 0.24 : 1.5;
        if (candidate !== route && Math.hypot(end[0] - start[0], end[1] - start[1]) <= tolerance) outgoing.push(candidate);
      }
    }
    let best: Route | null = null;
    let bestScore = -Infinity;
    for (const candidate of outgoing) {
      const start = candidate.points[0]!;
      const next = candidate.points[1]!;
      const dx = next[0] - start[0];
      const dz = next[1] - start[1];
      const len = Math.hypot(dx, dz) || 1;
      const continuity = (hx * dx + hz * dz) / (hLen * len);
      const score = continuity + (continuity > 0 && candidate.roadId === route.roadId ? 0.11 : 0) + Math.random() * 0.08;
      if (score > bestScore) { best = candidate; bestScore = score; }
    }
    if (!best && route.oneWay && constructionEnds.size && constructionEnds.has(end.join(","))) closed.add(route);
    nextRoute.set(route, best);
    outgoingByRoute.set(route, outgoing);
    yield;
  }
  // Do not seed traffic into one-way stubs ending at a mapped construction
  // boundary. Propagate upstream only until a usable alternative remains.
  if (closed.size) {
    const incoming = new Map<Route, Route[]>();
    for (const route of directions) {
      const exits = outgoingByRoute.get(route)!;
      for (const exit of exits) {
        let predecessors = incoming.get(exit);
        if (!predecessors) incoming.set(exit, predecessors = []);
        predecessors.push(route);
      }
      yield;
    }
    for (const stub of closed) {
      for (const from of incoming.get(stub) ?? []) {
        const open = outgoingByRoute.get(from)!.filter(r => !closed.has(r));
        outgoingByRoute.set(from, open);
        if (nextRoute.get(from) === stub) nextRoute.set(from, open[0] ?? null);
        if (from.oneWay && !open.length) closed.add(from);
      }
      yield;
    }
    return { directions: directions.filter(r => !closed.has(r)), nextRoute, outgoingByRoute };
  }
  return { directions, nextRoute, outgoingByRoute };
}

function createRouteGraph(roads: SliceRoad[], features?: SliceCity["underground"]) {
  const work = createRouteGraphSteps(roads, false, features);
  let result = work.next();
  while (!result.done) result = work.next();
  return result.value;
}

function closestRoutePose(route: Route, focus: { x: number; z: number }): { distance: number; distanceSquared: number } {
  let bestDistance = 0;
  let bestSquared = Infinity;
  for (let i = 1; i < route.points.length; i++) {
    const a = route.points[i - 1]!;
    const b = route.points[i]!;
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const lengthSquared = dx * dx + dz * dz;
    const t = lengthSquared > 1e-6
      ? THREE.MathUtils.clamp(((focus.x - a[0]) * dx + (focus.z - a[1]) * dz) / lengthSquared, 0, 1)
      : 0;
    const px = a[0] + dx * t, pz = a[1] + dz * t;
    const squared = (px - focus.x) ** 2 + (pz - focus.z) ** 2;
    if (squared < bestSquared) {
      bestSquared = squared;
      bestDistance = route.cumulative[i - 1]! + Math.sqrt(lengthSquared) * t;
    }
  }
  return { distance: bestDistance, distanceSquared: bestSquared };
}

function routePoint(route: Route, distance: number, lane: number): [number, number] {
  const d = THREE.MathUtils.clamp(distance, 0, route.length);
  let i = 1;
  if (route.bore) {
    let hi=route.cumulative.length-1;
    while (i<hi) {
      const mid=(i+hi)>>1;
      if (route.cumulative[mid]! < d) i=mid+1; else hi=mid;
    }
  } else while (i < route.cumulative.length - 1 && route.cumulative[i]! < d) i++;
  const a = route.points[i - 1]!;
  const b = route.points[i]!;
  const segment = Math.max(0.001, route.cumulative[i]! - route.cumulative[i - 1]!);
  const t = (d - route.cumulative[i - 1]!) / segment;
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz) || 1;
  const normal = [-dz / len, dx / len] as const;
  const offsetAt = (index: number): [number, number] => {
    const point = route.points[index]!;
    const before = route.points[Math.max(0, index - 1)]!;
    const after = route.points[Math.min(route.points.length - 1, index + 1)]!;
    const inLen = Math.hypot(point[0] - before[0], point[1] - before[1]);
    const outLen = Math.hypot(after[0] - point[0], after[1] - point[1]);
    if (inLen < 1e-4 || outLen < 1e-4) {
      return [point[0] + normal[0] * lane, point[1] + normal[1] * lane];
    }
    const inN: [number, number] = [-(point[1] - before[1]) / inLen, (point[0] - before[0]) / inLen];
    const outN: [number, number] = [-(after[1] - point[1]) / outLen, (after[0] - point[0]) / outLen];
    let mx = inN[0] + outN[0];
    let mz = inN[1] + outN[1];
    const ml = Math.hypot(mx, mz);
    if (ml < 1e-4) return [point[0] + outN[0] * lane, point[1] + outN[1] * lane];
    mx /= ml;
    mz /= ml;
    const scale = THREE.MathUtils.clamp(lane / Math.max(0.35, mx * outN[0] + mz * outN[1]), -Math.abs(lane) * 2, Math.abs(lane) * 2);
    return [point[0] + mx * scale, point[1] + mz * scale];
  };
  const oa = offsetAt(i - 1);
  const ob = offsetAt(i);
  return [THREE.MathUtils.lerp(oa[0], ob[0], t), THREE.MathUtils.lerp(oa[1], ob[1], t)];
}

function pointOnRoute(route: Route, distance: number, lane: number): { x: number; z: number; yaw: number } {
  const p = routePoint(route, distance, lane);
  const before = routePoint(route, distance - 0.8, lane);
  const after = routePoint(route, distance + 0.8, lane);
  const dx = after[0] - before[0];
  const dz = after[1] - before[1];
  return { x: p[0], z: p[1], yaw: Math.atan2(dx, dz) };
}

/** Ambient road traffic for the playable slice, using the shipped Kenney vehicles. */
export interface TrafficSignal { x: number; z: number; yaw: number }

export interface TrafficBlockedEvent {
  stage: "honk" | "bypass" | "confront";
  modelId: string;
  x: number;
  z: number;
  message: string;
}

export function createTraffic(
  scene: THREE.Scene,
  roads: SliceRoad[],
  signals: TrafficSignal[] = [],
  options: {
    frameCallbacks?: WorldFrameCallbacks;
    warmObject?: (object: THREE.Object3D, onReady: () => void, priority?: "street", prepareMorphs?: boolean) => (() => void) | void;
    physics?: PhysicsWorld;
    underground?: SliceCity["underground"];
    activeBore?: () => number | undefined;
    rightHandDrive?: boolean;
    onTrafficBlocked?: (ev: TrafficBlockedEvent) => void;
    playerVehiclePosition?: () => { x: number; z: number } | null;
    groundHeightAt?: (x: number, z: number) => number;
    deckHeightAt?: (roadId: string, x: number, z: number) => number | null;
    onDriverCounterHit?: (driver: { x: number; z: number; name: string }) => void;
  } = {},
) {
  const frameCallbacks = options.frameCallbacks ?? browserFrameCallbacks;
  const laneSign = options.rightHandDrive ? -1 : 1;
  const laneFor = (route: Route, cycle: boolean) => laneSign *
    (cycle ? cycleLaneOffset(route.width) : route.laneOffset);
  let elapsed = 0;
  let seededNearFocus = false;
  let lastGlobalBlockMsgAt = -10;
  const HONK_LINES = [
    "📢 「嘀嘀——！靓仔你点停车嘎？挡住成条路啦，快啲挪开！」",
    "📢 「嘀嘀！兄弟车停路中间干嘛呢？后面堵一长排了！」",
    "📢 「嘀嘀——！急着接单呢，麻烦让一下道行不行！」",
    "📢 「喂！马路不是你家停车场啊，快点开走！」",
  ];
  const TWO_WHEEL_HONK_LINES = [
    "🛵 「大哥借过借过！外卖超时要扣钱啦！」",
    "🛵 「嘀嘀！让个缝嘛靓仔，赶着送单呢！」",
  ];
  const CONFRONT_LINES = [
    "🤬 车主拉手刹推门下车理论：「喂！你到底走不走啊？再堵路我拍视频举报违停啦！」",
    "🤬 司机气冲冲下车敲窗：「靓仔你搞乜嘢啊？成条大路畀你顶死晒，快啲移车！」",
  ];
  let activeSignals = signals;
  let busRouteIndex: BusRouteSpatialIndex | null = null;
  let { directions, nextRoute, outgoingByRoute } = createRouteGraph(roads,options.underground);
  const tunnelGroups = new Map<number,THREE.Group>();
  const crossing = new Map<THREE.Group,number>();
  // A detached group is rendered only with its own tunnel, even when the
  // mapped road directly above has the same simulated elevation.
  function placeInLayer(group: THREE.Group, id?: number) {
    let parent: THREE.Object3D = scene;
    if (id !== undefined) {
      let root = tunnelGroups.get(id);
      if (!root) { root = new THREE.Group(); root.userData.bore = id; root.name = "traffic-bore-"+id; tunnelGroups.set(id,root); }
      parent = root;
    }
    if (group.parent !== parent) {
      const old = group.parent;
      parent.add(group);
      if (old && old !== scene && !old.children.length) tunnelGroups.delete(old.userData.bore);
    }
  }
  const count = Math.min(34, Math.max(4, directions.length));
  // Shared soft contact patch keeps traffic grounded without a shadow-map
  // pass for every vehicle.
  const shadowPixels = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const r = Math.hypot((x + 0.5) / 32 - 1, (y + 0.5) / 32 - 1);
    const i = (y * 64 + x) * 4;
    shadowPixels[i] = 8; shadowPixels[i + 1] = 12; shadowPixels[i + 2] = 18;
    shadowPixels[i + 3] = Math.round(175 * (1 - THREE.MathUtils.smoothstep(r, 0.45, 1)));
  }
  const trafficShadowTexture = new THREE.DataTexture(shadowPixels, 64, 64);
  trafficShadowTexture.needsUpdate = true;
  const trafficShadowGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const trafficShadowMaterial = new THREE.MeshBasicMaterial({
    map: trafficShadowTexture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
  });
  const actors = Array.from({ length: count }, (_, index) => {
    const modelId = TRAFFIC_ROSTER[index % TRAFFIC_ROSTER.length]!;
    const candidates = busModel(modelId) ? directions.filter(r => r.busAllowed) :
      modelId === "ebike" || modelId === "bicycle" ? directions.filter(r=>!r.bore) : directions;
    const route = candidates[index % Math.max(1, candidates.length)] ?? null;
    const group = new THREE.Group();
    group.name = `traffic-${modelId}-${index}`;
    group.visible = false;
    const contact = new THREE.Mesh(trafficShadowGeometry, trafficShadowMaterial);
    contact.name = "traffic-contact-shadow";
    contact.position.y = 0.005;
    contact.scale.set(modelId === "bicycle" || modelId === "ebike" ? 0.72 : 2.35, 1, MODEL_LENGTHS[modelId] * 1.06);
    group.add(contact);
    scene.add(group);
    const physics = options.physics;
    const narrow = modelId === "bicycle" || modelId === "ebike";
    const motorcycle = modelId === "motorcycle";
    const boxBody = modelId === "boxdelivery" || modelId === "flatbedtruck";
    const width = boxBody ? 2.4 : modelId === "cargovan" ? 1.98 : narrow ? 0.72 : motorcycle ? 0.95 : modelId === "heavytruck" || busModel(modelId) ? 2.5 : modelId === "truck" ? 2.1 : 1.82;
    const height = boxBody ? 3.3 : modelId === "cargovan" ? 2.45 : narrow ? 1.15 : motorcycle ? 1.35 : modelId === "doubledeck" ? 4.3 : modelId === "bus" ? 3.1 : modelId === "van" ? 2.11 : modelId === "delivery" ? 2.54 : modelId === "truck" || modelId === "heavytruck" ? 3.36 : 1.62;
    const blocker = physics ? new physics.rapier.Cuboid(width / 2 + 0.14, height / 2, MODEL_LENGTHS[modelId] / 2 + 0.28) : null;
    const collisionBody = physics
      ? physics.world.createRigidBody(physics.rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -10, 0))
      : null;
    const collisionShape = collisionBody && physics
      ? physics.world.createCollider(
        physics.rapier.ColliderDesc.cuboid(width / 2, height / 2, MODEL_LENGTHS[modelId] / 2)
          .setFriction(0.55)
          .setRestitution(0),
        collisionBody,
      ) : null;
    if (physics && collisionShape) physics.markVehicleCollider(collisionShape);
    collisionBody?.setEnabled(false);
    const actor = {
      group,
      collisionBody, collisionShape, collisionLayer: STREET_GROUPS,
      leavingBore: undefined as number | undefined,
      blocker,
      width,
      height,
      cycle: narrow,
      cabinDriver: CABIN_DRIVER_TYPES[modelId] ?? null,
      castsShadow: false,
      collisionEnabled: false,
      loaded: false,
      animationElapsed: 0,
      route,
      distance: route ? ((index * 0.37 + 0.25) / count) * route.length : 0,
      connector: new THREE.Vector2(),
      turnFromYaw: null as number | null,
      speed: TRAFFIC_ROSTER[index % TRAFFIC_ROSTER.length] === "motorcycle" ? 8 : TRAFFIC_ROSTER[index % TRAFFIC_ROSTER.length] === "bicycle" || TRAFFIC_ROSTER[index % TRAFFIC_ROSTER.length] === "ebike" ? 3.8 : 4.5 + (index % 4) * 1.2,
      currentSpeed: 0,
      stoppedAtEnd: 0,
      fallUntil: 0,
      fallSide: 1,
      blockedSec: 0,
      nextProbeAt: 0,
      bypassOffset: 0,
      targetBypassOffset: 0,
      bypassClearSec: 0,
      lastHonkAt: -10,
      bypassAnnounced: false,
      confronting: false,
      busRoute: null as BusRouteAssignment | null,
      busStopDwell: 0,
      lastBusStopIdx: -1,
      busSeed: index * 17 + 3,
      confrontAnnounced: false,
      driverExit: null as THREE.Vector3 | null,
      driverStep: 0,
      driverGestureAt: 0,
      driverHp: 100,
      driverDownUntil: 0,
      counterAt: 0,
      driverFightUntil: 0,
      panicBoostUntil: 0,
      explodedUntil: 0,
      tireDamagedUntil: 0,
      modelId,
      rider: null as CharacterActor | null,
      riderReady: false,
      cancelRiderWarmup: undefined as (() => void) | undefined,
      bindings: null as ReturnType<typeof buildRideContacts> | null,
      visual: null as THREE.Group | null,
      crankAngle: 0,
      lidar: null as THREE.Group | null,
      nightLights: null as THREE.Group | null,
      tailLamps: [] as THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>[],
      wheelRig: null as ReturnType<typeof createVehicleWheelRig> | null,
    };
    if (physics && collisionShape && (narrow || motorcycle)) {
      physics.onVehicleImpact(collisionShape, (direction) => {
        if (actor.fallUntil > elapsed) return;
        actor.fallUntil = elapsed + 4.8;
        actor.fallSide = Math.sign(direction.x * Math.cos(group.rotation.y) - direction.z * Math.sin(group.rotation.y)) || 1;
        actor.currentSpeed = 0;
      });
    }
    return actor;
  });

  let riderRig: CharacterRig | null = null;
  let driverVariants: readonly CharacterVariant[] = [];
  const driverRigs = new Map<CharacterVariant, CharacterRig>();
  const requestedDriverRigs = new Set<CharacterVariant>();
  const lampLensGeo = new THREE.BoxGeometry(0.22, 0.11, 0.05);
  const headLampMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc, toneMapped: false });
  const tailLampMat = new THREE.MeshBasicMaterial({ color: 0x9e160d, toneMapped: false });
  const brakeLampMat = new THREE.MeshBasicMaterial({ color: 0xff3826, toneMapped: false });
  const trafficBeamCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  if (trafficBeamCanvas) {
    trafficBeamCanvas.width = 96;
    trafficBeamCanvas.height = 192;
    const trafficBeamCtx = trafficBeamCanvas.getContext("2d");
    if (trafficBeamCtx) {
      const grad = trafficBeamCtx.createLinearGradient(0, 192, 0, 0);
      grad.addColorStop(0, "rgba(255, 244, 195, 0.44)");
      grad.addColorStop(0.5, "rgba(255, 238, 175, 0.18)");
      grad.addColorStop(1, "rgba(255, 232, 160, 0)");
      trafficBeamCtx.fillStyle = grad;
      trafficBeamCtx.beginPath();
      trafficBeamCtx.moveTo(34, 192);
      trafficBeamCtx.lineTo(62, 192);
      trafficBeamCtx.lineTo(94, 0);
      trafficBeamCtx.lineTo(2, 0);
      trafficBeamCtx.closePath();
      trafficBeamCtx.fill();
      // Feather the raster mask in both directions. Straight mask edges
      // showed as pale rectangles sliding over the road at night.
      trafficBeamCtx.globalCompositeOperation = "destination-in";
      const sideFalloff = trafficBeamCtx.createLinearGradient(0, 0, 96, 0);
      sideFalloff.addColorStop(0, "#fff0");
      sideFalloff.addColorStop(0.24, "#fff");
      sideFalloff.addColorStop(0.76, "#fff");
      sideFalloff.addColorStop(1, "#fff0");
      trafficBeamCtx.fillStyle = sideFalloff;
      trafficBeamCtx.fillRect(0, 0, 96, 192);
    }
  }
  const trafficBeamTex = trafficBeamCanvas ? new THREE.CanvasTexture(trafficBeamCanvas) : null;
  if (trafficBeamTex) trafficBeamTex.colorSpace = THREE.SRGBColorSpace;
  const trafficBeamGeo = new THREE.PlaneGeometry(4.4, 9.5);
  trafficBeamGeo.rotateX(-Math.PI / 2);
  const trafficBeamMat = new THREE.MeshBasicMaterial({
    ...(trafficBeamTex ? { map: trafficBeamTex } : { color: 0xfff2c0 }),
    transparent: true,
    opacity: trafficBeamTex ? 0.78 : 0.22,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  type TrafficActor = (typeof actors)[number];
  type StreetRide = { actor: TrafficActor; phase: "pickup" | "riding" | "dropoff";
    journey?: { next: Map<Route, Route>; last: Route; stopAt: number } };
  const matchRoute = (initial: Route, candidates = directions) => candidates.find((route) => route.roadId === initial.roadId &&
    route.points[0]?.[0] === initial.points[0]?.[0] && route.points[0]?.[1] === initial.points[0]?.[1] &&
    route.length === initial.length);
  function* planPassengerJourney(initial: Route, start: number, destination: { x: number; z: number }, bus: boolean, graph: Pick<TrafficGraph, "directions" | "outgoingByRoute">) {
    let source = graph.outgoingByRoute.has(initial) ? initial : matchRoute(initial, graph.directions);
    let from = start;
    if (!source) {
      const position = pointOnRoute(initial, start, 0);
      let nearest = 2.5 ** 2;
      for (const candidate of graph.directions) {
        if (candidate.roadId !== initial.roadId) continue;
        const snap = closestRoutePose(candidate, position);
        if (snap.distanceSquared >= nearest) continue;
        const at = pointOnRoute(candidate, snap.distance, 0);
        if (Math.cos(position.yaw - at.yaw) < 0.7) continue;
        source = candidate;
        from = snap.distance;
        nearest = snap.distanceSquared;
      }
    }
    if (!source) return null;
    const queue = [source];
    const previous = new Map<Route, Route | null>([[source, null]]);
    const distance = new Map<Route, number>([[source, -from]]);
    let best: { last: Route; stopAt: number; score: number } | null = null;
    let visited = 0;
    for (const route of queue) {
      if ((++visited & 63) === 0) yield;
      const travel = distance.get(route)!;
      const near = closestRoutePose(route, destination);
      if (near.distanceSquared < 330 ** 2 && route.length > 4 && !route.elevated) {
        const stopAt = THREE.MathUtils.clamp(near.distance, 1, route.length - 0.55);
        const score = Math.sqrt(near.distanceSquared) * 4 + (travel + stopAt) * 0.014;
        if (travel + stopAt > 7 && (!best || score < best.score)) best = { last: route, stopAt, score };
      }
      for (const next of graph.outgoingByRoute.get(route) ?? []) {
        // Passenger routing still uses the street camera and needs a safe
        // street drop-off. Do not hand it an isolated underground segment.
        if (next.bore || (bus && !next.busAllowed)) continue;
        if (previous.has(next)) continue;
        previous.set(next, route);
        distance.set(next, travel + route.length);
        queue.push(next);
      }
    }
    if (!best) return null;
    const next = new Map<Route, Route>();
    let step = best.last;
    for (let prior = previous.get(step); prior; prior = previous.get(step)) {
      next.set(prior, step);
      step = prior;
    }
    return { source, from, journey: { next, last: best.last, stopAt: best.stopAt } };
  }
  const passengerRouteJob = async <T>(work: Generator<void, T, void>, active: () => boolean): Promise<T | null> => {
    let start = performance.now();
    while (active()) {
      const step = work.next();
      if (step.done) return step.value;
      if (performance.now() - start >= 2) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        start = performance.now();
      }
    }
    return null;
  };
  let streetRide: StreetRide | null = null;
  const passengerDoor = (actor: TrafficActor) => {
    const visual = actor.visual;
    if (!visual) return undefined;
    return visual.getObjectByName(options.rightHandDrive ? "Sedan_Door_Left" : "Sedan_Door_Right") ??
      visual.getObjectByName(options.rightHandDrive ? "Door_L" : "Door_R");
  };
  const poseDriver = (actor: TrafficActor, rider: CharacterActor) => {
    const seat = actor.bindings?.seat, contacts = actor.bindings?.contacts;
    if (!seat || !contacts) return;
    rider.stopGesture?.();
    rider.setWeaponPosture?.("none");
    const scale = actor.cabinDriver === "driver" ? 0.75 * MODEL_LENGTHS[actor.modelId] / 4.2
      : contacts.compactCabin ? 0.76 : 0.90;
    rider.group.rotation.set(0, 0, 0);
    // Commercial cabs (van, delivery, truck, heavytruck) already ship an authored Driver_Hip
    // socket at exact pelvis height — never add +14cm on top of it (which launches heads through
    // the roof and stretches legs straight!). Only sedan/taxi (cushion-level seat) and bus need lift.
    const seatLift = actor.modelId === "bus"
      ? 0.075
      : (actor.modelId === "sedan" || actor.modelId === "taxi" || actor.modelId === "robotaxi")
        ? 0.055
        : 0.0;
    fitCabinRiderScale(rider.group, scale, scale, scale, contacts.headroom, seatLift);
    const poseSeat = seat.clone().add(new THREE.Vector3(0, seatLift, 0.055));
    rider.group.position.copy(poseSeat);
    actor.group.updateMatrixWorld(true);
    rider.setState("sit");
    rider.setBikePedaling(1, "轿车", sampleRideContacts(contacts, true));
    // Advance past the full 0.22s Sitting_Idle crossfade (character.ts clamps each stepDt to 0.05s)
    // so every ambient traffic driver's pelvis, legs, and hands settle 100% onto the steering wheel!
    for (let step = 0; step < 6; step++) {
      rider.update(0.05, () => alignRideSeat(rider.group, poseSeat));
    }
  };
  const driverWorldPosition = (actor: TrafficActor) => actor.rider!.group.getWorldPosition(new THREE.Vector3());
  const findDriverExit = (actor: TrafficActor) => {
    const seat = actor.bindings?.seat;
    if (!seat) return null;
    for (const side of [Math.sign(seat.x) || 1, -(Math.sign(seat.x) || 1)]) {
      const exit = new THREE.Vector3(side * (actor.width / 2 + 0.48), 0, seat.z);
      const worldPos = actor.group.localToWorld(exit.clone());
      const ground = options.groundHeightAt?.(worldPos.x, worldPos.z) ?? actor.group.position.y;
      const physics = options.physics;
      const blocked = physics?.world.intersectionWithShape(
        { x: worldPos.x, y: ground + 0.9, z: worldPos.z }, { x: 0, y: 0, z: 0, w: 1 },
        new physics.rapier.Capsule(0.54, 0.27), undefined, undefined, undefined, actor.collisionBody ?? undefined,
      );
      if (!blocked) return exit.setY(ground - actor.group.position.y);
    }
    return null;
  };
  const RIDER_SHIRTS = [0x1e3a5f, 0x2563eb, 0x0f766e, 0x374151, 0x7c2d12, 0xb45309, 0x4338ca, 0x15803d, 0x9f1239, 0xe2e8f0, 0xd97706, 0x475569] as const;
  const RIDER_PANTS = [0x1e293b, 0x27272a, 0x334155, 0x1f2937, 0x3f3f46, 0x44403c, 0x1e3a5f] as const;
  const RIDER_HAIR = [0x171412, 0x221c18, 0x2f231b, 0x3c2c20, 0x1a1a22, 0x4a3728, 0x55504b] as const;
  const RIDER_SKIN = [0xf1c79d, 0xe8b88a, 0xdfa97b, 0xd49a6a, 0xc98d5f] as const;
  const RIDER_BUILDS = ["slim", "average", "average", "broad"] as const;
  const hashRiderSeed = (s: string) => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return Math.abs(h);
  };
  const attachTrafficRider = (actor: (typeof actors)[number]) => {
    const seat = actor.bindings?.seat;
    const contacts = actor.bindings?.contacts;
    if (!riderRig || !actor.visual || !seat || !contacts || actor.rider) return;
    const seed = hashRiderSeed(actor.group.name);
    const isCommercialCab = actor.modelId === "bus" || actor.modelId === "truck" || actor.modelId === "boxdelivery" || actor.modelId === "flatbedtruck" || actor.modelId === "heavytruck";
    const variant = isCommercialCab ? driverVariants[0] : driverVariants[seed % driverVariants.length];
    let pickedRig = riderRig;
    if (variant) {
      const loaded = driverRigs.get(variant);
      if (loaded?.kind === "glb") pickedRig = loaded;
      if (!requestedDriverRigs.has(variant)) {
        requestedDriverRigs.add(variant);
        void loadCharacterRig(variant).then((rig) => {
          if (!disposed) driverRigs.set(variant, rig);
        });
      }
    }
    const isFemale = pickedRig.variant === "athletic_woman_street" || pickedRig.variant === "athletic_man" ||
      pickedRig.variant === "asian_girl_street" || pickedRig.variant === "band_kana" ||
      pickedRig.variant === "senior_auntie" || pickedRig.variant === "michelle" ||
      pickedRig.variant === "carla_street" || pickedRig.variant === "claudia_street";
    const rider = pickedRig.createActor({
      faceSeed: actor.group.name,
      gender: isFemale ? "female" : "male",
      shirt: RIDER_SHIRTS[seed % RIDER_SHIRTS.length],
      pants: RIDER_PANTS[(seed >> 3) % RIDER_PANTS.length],
      hairColor: RIDER_HAIR[(seed >> 6) % RIDER_HAIR.length],
      skinTone: RIDER_SKIN[(seed >> 9) % RIDER_SKIN.length],
      build: RIDER_BUILDS[(seed >> 12) % RIDER_BUILDS.length],
      height: isFemale ? 0.92 + ((seed >> 14) % 10) * 0.01 : 0.94 + ((seed >> 14) % 13) * 0.01,
    });
    let helmetReady: Promise<void> | undefined;
    if (actor.modelId === "ebike") {
      // Delivery rider helmets: Meituan yellow, Eleme blue, or crisp pearl white (never green headgear!)
      const helmetColors = [0xfacc15, 0x0284c7, 0xf1f5f9] as const;
      const idx = Math.max(0, actors.indexOf(actor));
      helmetReady = attachWearableToActor(rider.group, "helmet", helmetColors[idx % helmetColors.length]);
    } else if (actor.modelId === "motorcycle") {
      const motoHelmets = [0x181c24, 0xf1f5f9, 0x991b1b, 0x1e3a5f] as const;
      helmetReady = attachWearableToActor(rider.group, "helmet", motoHelmets[seed % motoHelmets.length]);
    }
    rider.group.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) mesh.castShadow = false;
    });
    rider.group.name = "traffic-vehicle-occupant";
    rider.group.userData.trafficRig = pickedRig.variant;
    rider.group.visible = false;
    actor.visual.add(rider.group);
    rider.setState("sit");
    if (actor.cabinDriver) poseDriver(actor, rider);
    actor.rider = rider;
    const ready = () => {
      actor.riderReady = true;
      actor.cancelRiderWarmup = undefined;
    };
    const prepare = () => {
      if (disposed) return;
      if (options.warmObject) {
        const cancel = options.warmObject(rider.group, ready, "street", true);
        if (!actor.riderReady) actor.cancelRiderWarmup = cancel || undefined;
      } else ready();
    };
    if (helmetReady) void helmetReady.then(prepare, prepare);
    else prepare();
  };
  let disposed = false;
  let routeBuildGeneration = 0;
  let routeBuildRaf = 0;
  let routeBuildStartedAt = 0;
  let routeBuildElapsedMs = 0;
  let routeBuildMaxBatchMs = 0;
  let routeBuilding = false;
  let perfMode = false;
  let emergencySirenPos: { x: number; z: number } | null = null;
  let visibleThisFrame = 0;
  const templates = new Map<TrafficVehicleId, THREE.Object3D>();
  const requestedModels = new Set<TrafficVehicleId>();
  let nextModelRequestAt = 0;
  const ensureTrafficModel = (modelId: TrafficVehicleId) => {
    requestedModels.add(modelId);
    const url = modelId === "taxi" ? PASSENGER_SEDAN : MODEL_URLS[modelId];
    void loader.loadAsync(url).then((gltf) => {
      const tunedMaterials = new Map<string, THREE.Material>();
      gltf.scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        const tuneMaterial = (source: THREE.Material): THREE.Material => {
          if (!(source instanceof THREE.MeshStandardMaterial)) return source;
          const label = `${source.name} ${mesh.name}`.toLowerCase();
          const type = /glass|window|windshield|windscreen|灯罩/.test(label) ? "glass"
            : /tire|tyre|rubber|轮胎/.test(label) ? "rubber"
            : /paint|body|livery|box_white|skin|exterior|车身|车漆/.test(label) ? "paint" : "default";
          const key = `${source.uuid}:${type}`;
          const prior = tunedMaterials.get(key);
          if (prior) return prior;
          const material = source.clone();
          tunedMaterials.set(key, material);
          // Keep the authored paint colors and texture maps, while making the
          // physical response legible under the game's outdoor environment.
          material.envMapIntensity = Math.max(material.envMapIntensity, 0.75);
          if (type === "glass") {
            material.roughness = Math.min(material.roughness, 0.24);
            material.metalness = Math.min(material.metalness, 0.16);
            material.envMapIntensity = Math.max(material.envMapIntensity, 1.15);
          } else if (type === "rubber") {
            material.roughness = Math.max(material.roughness, 0.88);
            material.metalness = 0;
            } else if (type === "paint") {
              material.roughness = THREE.MathUtils.clamp(material.roughness, 0.18, 0.28);
              material.metalness = THREE.MathUtils.clamp(material.metalness, 0.14, 0.34);
              material.envMapIntensity = Math.max(material.envMapIntensity, 1.25);
            }
          return material;
        };
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(tuneMaterial)
          : tuneMaterial(mesh.material);
      });
      simplifyVehicleGlass(gltf.scene);
      templates.set(modelId, gltf.scene);
      if (disposed) { disposeModel(gltf.scene); return; }
      const attachModel = () => {
      if (disposed) return;
      for (const actor of actors) {
        if (actor.modelId !== modelId) continue;
        const model = gltf.scene.clone(true);
        // These Quaternius vehicle GLBs are authored with their long axis on
        // local +X; the traffic controller follows local +Z.
        const sourceSize = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
        if (sourceSize.x > sourceSize.z * 1.12) model.rotation.y += -Math.PI / 2;
        const detailed = MODEL_URLS[modelId] === DETAILED_SEDAN_URL;
        if (detailed) model.rotation.y += Math.PI;
        const box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        const scale = MODEL_LENGTHS[modelId] / Math.max(size.x, size.z, 0.01);
        model.scale.multiplyScalar(scale);
        const fitted = new THREE.Box3().setFromObject(model);
        const center = fitted.getCenter(new THREE.Vector3());
        model.position.set(-center.x, -fitted.min.y, -center.z);
        const visual = new THREE.Group();
        visual.add(model);
        const rideName = actor.cabinDriver ?? TWO_WHEEL_NAMES[modelId];
        if (detailed) fitSedanSteering(model, options.rightHandDrive);
        if (rideName) actor.bindings = buildRideContacts(visual, model, rideName, options.rightHandDrive);
        actor.wheelRig = createVehicleWheelRig(visual, model);
        const actorIdx = actors.indexOf(actor);
        const isCommercialTruckOrVan =
          modelId === "van" || modelId === "cargovan" || modelId === "delivery" ||
          modelId === "boxdelivery" || modelId === "truck" || modelId === "flatbedtruck" || modelId === "heavytruck";
        const paintHex = isCommercialTruckOrVan
          ? LOGISTICS_LIVERY_PALETTE[(actorIdx * 5 + modelId.length * 3) % LOGISTICS_LIVERY_PALETTE.length]!
          : STREET_PAINT_PALETTE[(actorIdx * 7 + modelId.length * 5) % STREET_PAINT_PALETTE.length]!;
        if (detailed) {
          finishSedan(
            model,
            visual,
            modelId === "taxi" ? "taxi" : modelId === "robotaxi" ? "robotaxi" : "private",
            MODEL_LENGTHS[modelId],
            paintHex,
            Boolean(options.rightHandDrive),
          );
        } else if (modelId !== "bus" && modelId !== "doubledeck" && modelId !== "ambulance") {
          const paintCol = new THREE.Color(paintHex);
          model.traverse((obj) => {
            const m = obj as THREE.Mesh;
            if (!m.isMesh) return;
            const mats = Array.isArray(m.material) ? m.material : [m.material];
            const next = mats.map((mat) => {
              if (!(mat instanceof THREE.MeshStandardMaterial)) return mat;
              const lbl = `${mat.name} ${m.name}`.toLowerCase();
              const isExcludedPart = /glass|window|windshield|tire|tyre|rubber|wheel|rim|spoke|chrome|lamp|light|signal|brake|interior|seat|dash|dark|black|trim|grille|plate|chain|pedal|saddle|grip/.test(lbl);
              if (!isExcludedPart && (/paint|body|car|exterior|shell|hood|door|fender|roof|chassis|cab|cargo|box|panel|fairing|tank|frame|scooter|van|truck|primary|main/.test(lbl) || mats.length <= 2)) {
                let bucket = trafficPaintSwatchCache.get(mat);
                if (!bucket) {
                  bucket = new Map();
                  trafficPaintSwatchCache.set(mat, bucket);
                }
                const hit = bucket.get(paintHex);
                if (hit) return hit;
                const cloned = mat.clone();
                cloned.color.lerp(paintCol, isCommercialTruckOrVan ? 0.80 : 0.76);
                cloned.roughness = isCommercialTruckOrVan ? 0.34 : 0.20;
                cloned.metalness = isCommercialTruckOrVan ? 0.18 : 0.36;
                cloned.envMapIntensity = 1.35;
                bucket.set(paintHex, cloned);
                return cloned;
              }
              return mat;
            });
            m.material = Array.isArray(m.material) ? next : next[0]!;
          });
        }
        if (modelId === "ebike") {
          // Mount a crisp insulated delivery food box (Meituan yellow / Eleme blue / Dingdong green) on street e-bikes
          const brandColors = [0xfacc15, 0x0284c7, 0x16a34a] as const;
          const brandColor = brandColors[actors.indexOf(actor) % brandColors.length]!;
          const boxGroup = new THREE.Group();
          const boxMat = new THREE.MeshStandardMaterial({ color: brandColor, roughness: 0.42, metalness: 0.08 });
          const trimMat = new THREE.MeshStandardMaterial({ color: 0x181f29, roughness: 0.65, metalness: 0.25 });
          const stripeMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
          const box = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.41, 0.43), boxMat);
          box.position.set(0, 0.22, 0);
          box.castShadow = false;
          const lid = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.05, 0.45), trimMat);
          lid.position.set(0, 0.43, 0);
          const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.048, 0.44), stripeMat);
          stripe.position.set(0, 0.24, 0);
          boxGroup.add(box, stripe, lid);
          boxGroup.position.set(0, 0.72, -0.58);
          visual.add(boxGroup);
        }
        if (!detailed && !TWO_WHEEL_NAMES[modelId]) {
          const shadowTex = getCarContactShadowTex();
          if (shadowTex && !visual.getObjectByName("car-contact-shadow")) {
            const contactShadow = new THREE.Mesh(
              new THREE.PlaneGeometry(Math.max(2.1, actor.width * 1.16), MODEL_LENGTHS[modelId] * 1.08),
              new THREE.MeshBasicMaterial({
                map: shadowTex,
                transparent: true,
                depthWrite: false,
                polygonOffset: true,
                polygonOffsetFactor: -1,
              }),
            );
            contactShadow.name = "car-contact-shadow";
            contactShadow.rotation.x = -Math.PI / 2;
            contactShadow.position.set(0, 0.024, 0);
            visual.add(contactShadow);
          }
        }
        const signFrame = modelId === "bus" ? new THREE.Group() : null;
        if (signFrame) {
          signFrame.name = "bus-sign-frame";
          model.updateMatrix();
          model.matrix.decompose(signFrame.position,signFrame.quaternion,signFrame.scale);
        }
        batchVehicleBody(visual);
        if (signFrame) visual.add(signFrame);
        if (actor.bindings?.fork) actor.wheelRig.bindFrontAxleTo(actor.bindings.fork);
        actor.visual = visual;
        visual.traverse((object) => {
          const mesh = object as THREE.Mesh;
          if (mesh.isMesh) mesh.castShadow = false;
        });
        actor.group.add(visual);
        if (modelId !== "bicycle") {
          const lamps = new THREE.Group();
          lamps.name = "traffic-night-lights";
          const single = modelId === "motorcycle" || modelId === "ebike";
          const halfW = single ? 0 : Math.max(0.24, actor.width * 0.34);
          const halfL = MODEL_LENGTHS[modelId] * 0.5;
          const lampY = Math.min(0.88, Math.max(0.42, actor.height * 0.42));
          // Keep child indices intact for brake-lamp telemetry while hiding generic floating
          // BoxGeometry lamp blocks outside GLB bumpers; street GLBs already have real 3D lamp housings!
          const hlL = new THREE.Mesh(lampLensGeo, headLampMat);
          hlL.position.set(-halfW, lampY, halfL - 0.12);
          hlL.visible = false;
          lamps.add(hlL);
          if (!single) {
            const hlR = new THREE.Mesh(lampLensGeo, headLampMat);
            hlR.position.set(halfW, lampY, halfL - 0.12);
            hlR.visible = false;
            lamps.add(hlR);
          }
          const tlL = new THREE.Mesh(lampLensGeo, tailLampMat);
          tlL.position.set(-halfW, lampY * 0.95, -halfL + 0.08);
          tlL.visible = false;
          lamps.add(tlL);
          actor.tailLamps.push(tlL);
          if (!single) {
            const tlR = new THREE.Mesh(lampLensGeo, tailLampMat);
            tlR.position.set(halfW, lampY * 0.95, -halfL + 0.08);
            tlR.visible = false;
            lamps.add(tlR);
            actor.tailLamps.push(tlR);
          }
          const cone = new THREE.Mesh(trafficBeamGeo, trafficBeamMat);
          cone.position.set(0, 0.051, halfL + 4.6);
          cone.scale.set(single ? 0.55 : 1, 1, single ? 0.7 : 1);
          cone.renderOrder = 3;
          lamps.add(cone);
          lamps.visible = false;
          actor.group.add(lamps);
          actor.nightLights = lamps;
        }
        if (modelId === "robotaxi") {
          const lidar = new THREE.Group();
          lidar.position.set(0, Math.max(1.35, size.y * scale * 0.8), -0.05);
          const base = new THREE.Mesh(
            new THREE.CylinderGeometry(0.16, 0.2, 0.09, 16),
            new THREE.MeshStandardMaterial({ color: 0x1b2632, metalness: 0.65, roughness: 0.32 }),
          );
          const lens = new THREE.Mesh(
            new THREE.CylinderGeometry(0.12, 0.12, 0.12, 16),
            new THREE.MeshStandardMaterial({ color: 0x3fc6d4, emissive: 0x0a5664, metalness: 0.25, roughness: 0.2 }),
          );
          lens.position.y = 0.1;
          base.castShadow = lens.castShadow = false;
          lidar.add(base, lens);
          model.add(lidar);
          actor.lidar = lidar;
        }
        actor.loaded = true;
        if (modelId === "bus" || modelId === "doubledeck") assignRealBusRoute(actor);
      }
      };
      if (options.warmObject) options.warmObject(gltf.scene, attachModel);
      else attachModel();
    }).catch(() => console.warn(`[world2] traffic model unavailable: ${url}`));
  };

  const nearbyVehicles = (pos: { x: number; z: number }, maxDist: number, passengerOnly = false) => {
      const LABEL_MAP: Record<TrafficVehicleId, string> = {
        sedan: "家用轿车",
        taxi: "深圳出租车",
        robotaxi: "无人驾驶出租车",
        fastback: "纯电轿跑",
        limousine: "行政豪华轿车",
        gt: "豪华 GT 轿跑",
        supercar: "中置超级跑车",
        coupe: "双门运动跑车",
        mpv: "豪华商务 MPV",
        van: "商务面包车",
        cargovan: "货运面包车",
        delivery: "新能源配送车",
        boxdelivery: "同城快运厢货",
        truck: "厢式货车",
        flatbedtruck: "重型货运卡车",
        heavytruck: "重型工程车",
        ambulance: "120 急救救护车",
        motorcycle: "运动摩托车",
        bus: "城市大巴",
        doubledeck: "双层观光巴士",
        bicycle: "城市单车",
        ebike: "电动踏板车",
      };
    return actors.flatMap((actor) => {
      if (actor.route?.bore || !actor.group.visible || !actor.loaded || !actor.visual || streetRide?.actor === actor) return [];
      if (passengerOnly && (!actor.route || !actor.bindings?.seat || actor.driverExit || !passengerDoor(actor))) return [];
      const { x, z } = actor.group.position;
      const dist = Math.hypot(x - pos.x, z - pos.z);
      return dist < maxDist ? [{
        id: actor.group.uuid,
        modelId: actor.modelId,
        label: actor.modelId === "bus" && actor.busRoute
          ? `${actor.busRoute.ref}路公交 (→${actor.busRoute.terminus.replace(/(?:公交站|巴士站|总站|總站)$/u, "")})`
          : LABEL_MAP[actor.modelId],
        dist,
        x,
        z,
      }] : [];
    }).sort((a, b) => a.dist - b.dist);
  };

  const assignRealBusRoute = (actor: (typeof actors)[number]) => {
    if (actor.modelId !== "bus" || !busRouteIndex || !actor.visual) return;
    const px = actor.route ? routePoint(actor.route, actor.distance, 0)[0] : actor.group.position.x;
    const pz = actor.route ? routePoint(actor.route, actor.distance, 0)[1] : actor.group.position.z;
    const assigned = busRouteIndex.pickNear(px, pz, actor.busSeed, 1600);
    if (!assigned) return;
    if (actor.busRoute?.ref === assigned.ref && actor.busRoute?.terminus === assigned.terminus) return;
    actor.busRoute = assigned;
    actor.lastBusStopIdx = -1;
    attachBusLedDisplays(actor.visual, assigned.ref, assigned.terminus, "#0ea5e9");
  };

  return {
    setBusRoutes(routes: readonly MappedBusRoute[]) {
      busRouteIndex = routes.length ? new BusRouteSpatialIndex(routes) : null;
      for (const actor of actors) if (actor.modelId === "bus") assignRealBusRoute(actor);
    },
    setRiderRig(rig: CharacterRig, variants: readonly CharacterVariant[] = []) {
      riderRig = rig;
      driverVariants = variants;
    },
    get stats() { return { vehicles: actors.length, routeDirections: directions.length, routeBuilding, routeBuildElapsedMs: routeBuilding ? performance.now() - routeBuildStartedAt : routeBuildElapsedMs, routeBuildMaxBatchMs, types: [...new Set(actors.map((actor) => actor.modelId))] }; },
    tunnelGroup: (id: number) => tunnelGroups.get(id),
    crossing,
    setRoads(nextRoads: SliceRoad[], focus: { x: number; z: number }, fixtures?: readonly { kind: string; position: [number, number] }[], features?: SliceCity["underground"]) {
      const generation = ++routeBuildGeneration;
      if (routeBuildRaf) frameCallbacks.cancel(routeBuildRaf);
      routeBuilding = true;
      routeBuildStartedAt = performance.now();
      routeBuildElapsedMs = 0;
      routeBuildMaxBatchMs = 0;
      function* setup(): Generator<void, { graph: TrafficGraph; signals: TrafficSignal[]; poses: Array<{ route: Route; distance: number; distanceSquared: number }> }, void> {
        const graphWork = createRouteGraphSteps(nextRoads, false, features);
        let graphResult = graphWork.next();
        while (!graphResult.done) { yield; graphResult = graphWork.next(); }
        const graph = graphResult.value;
        const signals: TrafficSignal[] = [];
        for (const fixture of fixtures ?? []) {
          if (fixture.kind !== "traffic_signal") { yield; continue; }
          const [x, z] = fixture.position;
          let yaw = 0, bestDistanceSquared = Infinity;
          let segmentCount = 0;
          for (const road of nextRoads) {
            for (let i = 1; i < road.points.length; i++) {
              const a = road.points[i - 1]!, b = road.points[i]!;
              const dx = b[0] - a[0], dz = b[1] - a[1];
              const length2 = dx * dx + dz * dz;
              if (length2 >= 1) {
                const t = THREE.MathUtils.clamp(((x - a[0]) * dx + (z - a[1]) * dz) / length2, 0, 1);
                const offsetX = x - a[0] - t * dx;
                const offsetZ = z - a[1] - t * dz;
                const distanceSquared = offsetX * offsetX + offsetZ * offsetZ;
                if (distanceSquared < bestDistanceSquared) {
                  bestDistanceSquared = distanceSquared;
                  yaw = Math.atan2(dx, dz);
                }
              }
              if (++segmentCount % 32 === 0) yield;
            }
          }
          signals.push({ x, z, yaw });
          yield;
        }
        const poses: Array<{ route: Route; distance: number; distanceSquared: number }> = [];
        for (const route of graph.directions) {
          poses.push({ route, ...closestRoutePose(route, focus) });
          yield;
        }
        return { graph, signals, poses };
      }
      const work = setup();
      const finish = (result: { graph: TrafficGraph; signals: TrafficSignal[]; poses: Array<{ route: Route; distance: number; distanceSquared: number }> }) => {
        if (disposed || generation !== routeBuildGeneration) return;
        routeBuildRaf = 0;
        routeBuilding = false;
        routeBuildElapsedMs = performance.now() - routeBuildStartedAt;
        directions = result.graph.directions;
        nextRoute = result.graph.nextRoute;
        outgoingByRoute = result.graph.outgoingByRoute;
        if (fixtures) activeSignals = result.signals;
        const nearby = result.poses.filter((item) => item.distanceSquared <= 3_200 ** 2 && item.route.length >= 22).sort((a, b) => a.distanceSquared - b.distanceSquared);
        const all = nearby.length ? nearby : result.poses;
        const busPool = all.filter(p => p.route.busAllowed);
        const cyclePool = all.filter(p => !p.route.bore);
        for (let i = 0; i < actors.length; i++) {
          const actor = actors[i]!;
          if (streetRide?.actor === actor && actor.route) {
            if (!streetRide.journey) actor.route = matchRoute(actor.route) ?? actor.route;
            continue;
          }
          if (actor.route && actor.group.visible) {
            const retained = matchRoute(actor.route);
            if (retained && (retained.bore || nextRoute.get(retained)?.bore)) { actor.route = retained; continue; }
          }
          const pool = busModel(actor.modelId) ? busPool : actor.cycle ? cyclePool : all;
          const candidate = pool.length ? pool[i % pool.length]! : null;
          actor.route = candidate?.route ?? null;
          actor.collisionBody?.setEnabled(false);
          actor.collisionEnabled = false;
          actor.leavingBore = undefined;
          crossing.delete(actor.group);
          actor.distance = candidate?.distance ?? 0;
          actor.currentSpeed = 0;
          actor.stoppedAtEnd = 0;
          actor.fallUntil = 0;
          actor.driverExit = null;
          actor.driverStep = 0;
          actor.confronting = false;
          actor.blockedSec = 0;
          actor.driverHp = 100;
          actor.counterAt = 0;
          actor.driverFightUntil = 0;
          actor.driverDownUntil = 0;
          if (actor.cabinDriver && actor.rider) poseDriver(actor, actor.rider);
          actor.group.rotation.z = 0;
          actor.connector.set(0, 0);
          actor.turnFromYaw = null;
          actor.group.visible = false;
        }
        seededNearFocus = false;
      };
      const buildBatch = () => {
        routeBuildRaf = 0;
        if (disposed || generation !== routeBuildGeneration) return;
        const started = performance.now();
        let result = work.next();
        while (!result.done && performance.now() - started < 3) result = work.next();
        routeBuildMaxBatchMs = Math.max(routeBuildMaxBatchMs, performance.now() - started);
        if (result.done) finish(result.value);
        else routeBuildRaf = frameCallbacks.request(buildBatch);
      };
      if (typeof requestAnimationFrame === "function") routeBuildRaf = frameCallbacks.request(buildBatch);
      else {
        let result = work.next();
        while (!result.done) result = work.next();
        finish(result.value);
      }
    },
    update(dt: number, focus?: { x: number; y?: number; z: number }, exterior = true, pedestrians: readonly { x: number; z: number }[] = [], hour = 12, _scenicRide = false) {
      elapsed += Math.max(0, dt);
      const activeBore = options.activeBore?.();
      const isNight = hour < 6.3 || hour >= 17.7;
      const trafficFrameSeq = Math.floor(elapsed * 60);
      const recycleNearFocus = (
        actor: (typeof actors)[number],
        targetFocus: { x: number; z: number },
        actorSeed: number,
        minDist = 26,
        maxDist = 128,
      ): boolean => {
        if (directions.length <= 4) return false;
        const minD2 = minDist * minDist;
        const maxD2 = maxDist * maxDist;
        const n = directions.length;
        const startIdx = Math.abs(actorSeed * 17 + Math.floor(elapsed * 7)) % n;
        let best: { route: Route; dist: number; score: number } | null = null;
        const step = Math.max(1, Math.floor(n / 48));
        for (let checked = 0; checked < Math.min(n, 48); checked++) {
          const route = directions[(startIdx + checked * step) % n]!;
          if ((route.bore && actor.cycle) || (busModel(actor.modelId) && !route.busAllowed) || route.length < 14) continue;
          const frac = ((actorSeed * 0.37 + checked * 0.23) % 0.72) + 0.14;
          const dist = route.length * frac;
          const [ptX, ptZ] = routePoint(route, dist, laneFor(route, actor.cycle));
          if (isInsideWowReplicaPark(ptX, ptZ) || isInsideTicketedScenicPark(ptX, ptZ)) continue;
          const d2 = (ptX - targetFocus.x) ** 2 + (ptZ - targetFocus.z) ** 2;
          if (d2 < minD2 || d2 > maxD2) continue;
          // Ensure safe spacing from all other vehicles
          let crowded = false;
          for (const other of actors) {
            if (other === actor || !other.route) continue;
            const odx = other.group.position.x - ptX;
            const odz = other.group.position.z - ptZ;
            if (odx * odx + odz * odz < 13 * 13) {
              crowded = true;
              break;
            }
          }
          if (crowded) continue;
          // Strongly prioritize wide multi-lane arterial avenues (24–92m from player) so
          // boulevards feel continuously bustling instead of vehicles hiding in back alleys!
          const d = Math.sqrt(d2);
          const arterialBonus = route.width >= 12 ? 50 : route.width >= 8.5 ? 32 : 0;
          const score = Math.abs(d - 52) - (nextRoute.get(route) ? 18 : 0) - arterialBonus;
          if (!best || score < best.score) {
            best = { route, dist, score };
            if (score < -24) break;
          }
        }
        if (!best) return false;
        actor.route = best.route;
        actor.distance = best.dist;
        actor.connector.set(0, 0);
        actor.turnFromYaw = null;
        actor.stoppedAtEnd = 0;
        actor.bypassOffset = 0;
        actor.targetBypassOffset = 0;
        actor.currentSpeed = actor.speed * 0.8;
        const pose = pointOnRoute(best.route, best.dist, laneFor(best.route, actor.cycle));
        const roadY = actor.modelId === "motorcycle" || actor.modelId === "bicycle" || actor.modelId === "ebike" ? 0.095 : 0.054;
        actor.group.position.set(pose.x, (options.groundHeightAt?.(pose.x, pose.z) ?? 0) + roadY, pose.z);
        actor.group.rotation.y = pose.yaw;
        return true;
      };
      // On first frame with a street focus, cluster traffic onto avenues around the player
      // so streets immediately feel alive with multi-lane Bay Area traffic.
      if (focus && !seededNearFocus && directions.length > 4) {
        seededNearFocus = true;
        for (let i = 0; i < actors.length; i++) {
          const actor = actors[i]!;
          if (!actor.route || streetRide?.actor === actor) continue;
          const d2 = (actor.group.position.x - focus.x) ** 2 + (actor.group.position.z - focus.z) ** 2;
          if (d2 > 115 * 115) {
            recycleNearFocus(actor, focus, i + 1, 22, 118);
          }
        }
      }
      if (exterior && !focus) {
        for (const actor of actors) {
          if (actor.route && !requestedModels.has(actor.modelId)) ensureTrafficModel(actor.modelId);
        }
      }
      if (exterior && focus && elapsed >= nextModelRequestAt) {
        nextModelRequestAt = elapsed + 0.18;
        let nearestModel: TrafficVehicleId | undefined;
        let distance2 = 132 ** 2;
        for (const actor of actors) {
          if (!actor.route || requestedModels.has(actor.modelId)) continue;
          const d2 = (actor.group.position.x - focus.x) ** 2 + (actor.group.position.z - focus.z) ** 2;
          if (d2 >= distance2) continue;
          distance2 = d2;
          nearestModel = actor.modelId;
        }
        if (nearestModel) ensureTrafficModel(nearestModel);
      }
      // Hard budget on simultaneously visible traffic vehicles (closest 16 within 112m) + max 2 detailed SkinnedMesh cabin drivers (<12m)
      // keeps bustling multi-lane GBA avenues lively while maintaining 60+ FPS!
      let closest = Infinity;
      let shadowActor: (typeof actors)[number] | null = null;
      const visibleBudgetSet = new Set<(typeof actors)[number]>();
      const detailedDriverSet = new Set<(typeof actors)[number]>();
      if (focus) {
        const candidates: Array<{ actor: (typeof actors)[number]; d2: number }> = [];
        const maxR2 = 88 * 88;
        for (const actor of actors) {
          if (!actor.route || !actor.loaded) continue;
          const d2 = (actor.group.position.x - focus.x) ** 2 + (actor.group.position.z - focus.z) ** 2;
          if (d2 <= maxR2) {
            // Hysteresis (0.72x bias for currently-visible vehicles) eliminates visibility-cap boundary blinking!
            candidates.push({ actor, d2: actor.group.visible ? d2 * 0.72 : d2 });
            if (actor.group.visible && d2 < Math.min(closest, 24 ** 2)) {
              closest = d2;
              shadowActor = actor;
            }
          }
        }
        candidates.sort((a, b) => a.d2 - b.d2);
        const visCap = Math.min(perfMode ? 4 : 5, candidates.length);
        let detailedDrivers = 0;
        for (let i = 0; i < visCap; i++) {
          const c = candidates[i]!;
          visibleBudgetSet.add(c.actor);
          // Only mount 15-mesh SkinnedMesh cabin driver inside tinted windows within 11m (max 1 car)
          if (c.actor.cabinDriver && c.d2 < 11 ** 2 && detailedDrivers < 1) {
            detailedDriverSet.add(c.actor);
            detailedDrivers++;
          }
        }
      }
      let actorIdx = 0;
      if (perfMode) visibleThisFrame = 0;
      for (const actor of actors) {
        actorIdx++;
        if (!actor.route || !actor.loaded) continue;
        const fallen = actor.fallUntil > elapsed;
        actor.group.rotation.z = THREE.MathUtils.damp(actor.group.rotation.z, fallen ? actor.fallSide * 1.14 : 0, fallen ? 7 : 3.5, dt);
        if (fallen) continue;
        const previousRoute = actor.route;
        const previousBypass = actor.bypassOffset;
        const previousPitch = actor.group.rotation.x;
        const previousDistance = actor.distance;
        const previousTurn = actor.turnFromYaw;
        const cx = actor.connector.x, cz = actor.connector.y;
        const previousX = actor.group.position.x, previousY = actor.group.position.y, previousZ = actor.group.position.z;
        const previousYaw = actor.group.rotation.y;
        const pose = pointOnRoute(actor.route, actor.distance, laneFor(actor.route, actor.cycle) + actor.bypassOffset);
        const previousSpeed = actor.currentSpeed;
        let targetSpeed = actor.speed;
        let clearDistance = Infinity;
        const forwardX = Math.sin(pose.yaw), forwardZ = Math.cos(pose.yaw);
        for (const other of actors) {
          if (other === actor || !other.group.visible || Math.abs(other.group.position.y - previousY) > 2.7) continue;
          if (other.route?.bore?.id !== actor.route.bore?.id &&
              ((actor.route.bore && Math.min(actor.distance,actor.route.length-actor.distance)>12) ||
               (other.route?.bore && Math.min(other.distance,other.route.length-other.distance)>12))) continue;
          const dx = other.group.position.x - pose.x, dz = other.group.position.z - pose.z;
          const ahead = dx * forwardX + dz * forwardZ;
          const lateral = Math.abs(dx * forwardZ - dz * forwardX);
          if (ahead <= 0 || ahead >= 24) continue;
          // At a junction a broadside bus occupies its full length across our lane.
          const angle = other.group.rotation.y - pose.yaw;
          const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
          const projectedLength = c * MODEL_LENGTHS[other.modelId] + s * other.width;
          const projectedWidth = s * MODEL_LENGTHS[other.modelId] + c * other.width;
          const bumperGap = ahead - (MODEL_LENGTHS[actor.modelId] + projectedLength) * 0.5;
          if (lateral < (actor.width + projectedWidth) / 2 + 0.22) {
            clearDistance = Math.min(clearDistance, Math.max(0, bumperGap - 1.35));
          }
        }
        const journey = streetRide?.actor === actor ? streetRide.journey : undefined;
        const nextFor = (route: Route): Route | null => {
          const next = journey ? journey.next.get(route) : nextRoute.get(route);
          if ((actor.cycle || streetRide?.actor === actor) && next?.bore) return outgoingByRoute.get(route)?.find(r=>!r.bore) ?? null;
          if (!busModel(actor.modelId) || next?.busAllowed) return next ?? null;
          return outgoingByRoute.get(route)?.find(r => r.busAllowed) ?? null;
        };
        const upcoming = nextFor(actor.route);
        if (journey?.last === actor.route) clearDistance = Math.min(clearDistance, Math.max(0, journey.stopAt - actor.distance));
        const left = actor.route.length - actor.distance;
        if (upcoming && left > 0 && left < 20) {
          const needed = MODEL_LENGTHS[actor.modelId] + 2.4;
          if (actors.some((other) => other !== actor && other.group.visible && other.route === upcoming &&
            other.distance - MODEL_LENGTHS[other.modelId] / 2 < needed &&
            Math.abs(laneFor(upcoming, actor.cycle) - laneFor(upcoming, other.cycle)) < (actor.width + other.width) / 2 + 0.2)) {
            clearDistance = Math.min(clearDistance, Math.max(0, left - MODEL_LENGTHS[actor.modelId] / 2 - 2));
          }
        }
        if (streetRide?.actor !== actor && actor.distance >= actor.route.length - 0.001 && !upcoming) {
          targetSpeed = 0;
          actor.stoppedAtEnd += dt;
          // Never leave buses/trucks deadlocked forever at incomplete OSM endpoints:
          // smoothly turn onto the return/adjacent lane after 0.6s even while visible!
          if (actor.stoppedAtEnd > 0.6) {
            const endPose = pointOnRoute(actor.route, actor.route.length, laneFor(actor.route, actor.cycle));
            const reverse = directions.find((r) => {
              if (r.bore || (busModel(actor.modelId) && !r.busAllowed) || r === actor.route || r.length < 15) return false;
              const start = r.points[0]!;
              // A neighbouring viaduct can be many metres above this road.
              // Never interpolate a U-turn through empty space or across levels.
              if (r.elevated || actor.route!.elevated || actor.route!.bore) return false;
              return Math.hypot(start[0] - endPose.x, start[1] - endPose.z) < 36;
            });
            if (reverse) {
              const nextStart = routePoint(reverse, 0, laneFor(reverse, actor.cycle));
              actor.route = reverse;
              actor.distance = 0;
              actor.connector.set(endPose.x - nextStart[0], endPose.z - nextStart[1]);
              actor.turnFromYaw = endPose.yaw;
              actor.stoppedAtEnd = 0;
            } else if (actor.stoppedAtEnd > 2.0 && focus && !actor.group.visible) {
              const replacements = directions.filter((route) => !route.bore && (!busModel(actor.modelId) || route.busAllowed) && route !== actor.route && route.length > 35 && nextRoute.get(route));
              let best: { route: Route; distance: number; score: number } | null = null;
              for (const route of replacements) {
                const point = routePoint(route, 12, laneFor(route, actor.cycle));
                const distance = Math.hypot(point[0] - focus.x, point[1] - focus.z);
                const score = Math.abs(110 - distance);
                if (distance > 75 && (!best || score < best.score)) best = { route, distance: 12, score };
              }
              if (best) {
                actor.route = best.route;
                actor.distance = best.distance;
                actor.connector.set(0, 0);
                actor.turnFromYaw = null;
                if (actor.modelId === "bus") assignRealBusRoute(actor);
              }
              actor.stoppedAtEnd = 0;
            }
          }
        } else {
          actor.stoppedAtEnd = 0;
        }
        let waitingForSignal = false;
        if (!actor.route.bore) for (const signal of activeSignals) {
          const dx = signal.x - pose.x;
          const dz = signal.z - pose.z;
          const forward = dx * Math.sin(pose.yaw) + dz * Math.cos(pose.yaw);
          const lateral = Math.abs(dx * Math.cos(pose.yaw) - dz * Math.sin(pose.yaw));
          if (forward < 0 || forward > 14 || lateral > 6) continue;
          const axis = Math.abs(Math.cos(pose.yaw - signal.yaw)) >= Math.SQRT1_2 ? 0 : 1;
          const phase = elapsed % 12;
          const green = axis === 0 ? phase < 4.8 : phase >= 6 && phase < 10.8;
          if (!green) {
            const stopOffset = MODEL_LENGTHS[actor.modelId] / 2 + 1;
            waitingForSignal ||= forward <= stopOffset + 0.85;
            clearDistance = Math.min(clearDistance, Math.max(0, forward - stopOffset));
          }
        }
        // Street buses assigned to a real 11-city OSM route briefly pause at mapped bus stops along their path.
        if (!actor.route.bore && actor.modelId === "bus" && actor.busRoute && streetRide?.actor !== actor) {
          if (actor.busStopDwell > 0) {
            actor.busStopDwell = Math.max(0, actor.busStopDwell - dt);
            targetSpeed = 0;
            waitingForSignal = true;
          } else {
            const stops = actor.busRoute.stops;
            for (let si = 0; si < stops.length; si++) {
              if (si === actor.lastBusStopIdx) continue;
              const [, sx, sz] = stops[si]!;
              if (Math.hypot(sx - pose.x, sz - pose.z) < 11) {
                actor.lastBusStopIdx = si;
                actor.busStopDwell = 2.6;
                targetSpeed = 0;
                waitingForSignal = true;
                break;
              }
            }
          }
        }
        // Yield to pedestrians occupying the vehicle's path. This covers
        // the player on foot plus the nearby simulated crowd. A mounted
        // passenger is inside the car and must not stop it as a pedestrian.
        let yieldingToPerson = false;
        let yieldingToPlayer = false;
        for (let pedestrianIndex = -1; pedestrianIndex < pedestrians.length; pedestrianIndex++) {
          const pedestrian = pedestrianIndex < 0
            ? streetRide && streetRide.phase !== "pickup" ? undefined : focus
            : pedestrians[pedestrianIndex]!;
          if (!pedestrian) continue;
          if (actor.route.bore && (pedestrianIndex >= 0 || activeBore !== actor.route.bore.id)) continue;
          if (!actor.route.bore && pedestrianIndex < 0 && activeBore) continue;
          const dx = pedestrian.x - pose.x;
          const dz = pedestrian.z - pose.z;
          const forward = dx * Math.sin(pose.yaw) + dz * Math.cos(pose.yaw);
          const lateral = Math.abs(dx * Math.cos(pose.yaw) - dz * Math.sin(pose.yaw));
          const safeStop = MODEL_LENGTHS[actor.modelId] / 2 + (pedestrianIndex < 0 ? 1.45 : 1.0);
          // Only yield to people actually inside the vehicle's driving lane — never slam on brakes for sidewalk pedestrians!
          const safeLat = pedestrianClearance(actor.width, pedestrianIndex < 0);
          if (forward >= -0.8 && forward < 12.5 && lateral < safeLat) {
            yieldingToPerson = true;
            if (pedestrianIndex < 0 && forward <= safeStop + 0.35) yieldingToPlayer = true;
            // Anti-standoff: if stuck waiting for a pedestrian > 2.2s (or any crosswalk pedestrian
            // blocking the player's passenger ride), creep smoothly instead of permanent gridlock.
            const isPlayerRideHere = streetRide?.actor === actor && streetRide.phase === "riding";
            const curbCreep = pedestrianIndex >= 0 && actor.blockedSec > 2.2 && (isPlayerRideHere || lateral > actor.width * 0.36) ? 2.0 : 0;
            const desired = forward <= safeStop ? curbCreep : Math.max(curbCreep, (forward - safeStop) * 1.15);
            targetSpeed = Math.min(targetSpeed, desired);
          }
        }
        const passengerStop = streetRide?.actor === actor && streetRide.phase !== "riding";
        // Real urban traffic etiquette: yield & slow down when 110/119/120 emergency sirens pass nearby
        const sirenYield =
          emergencySirenPos !== null &&
          Math.hypot(actor.group.position.x - emergencySirenPos.x, actor.group.position.z - emergencySirenPos.z) < 34;
        targetSpeed = actor.driverExit || passengerStop || actor.explodedUntil > elapsed
          ? 0
          : actor.tireDamagedUntil > elapsed
            ? Math.min(targetSpeed * 0.42, 2.4)
            : actor.panicBoostUntil > elapsed
              ? Math.min(actor.speed * 1.92, Math.max(targetSpeed, clearDistance * 1.25))
              : Math.min(sirenYield ? Math.min(targetSpeed, 2.2) : targetSpeed, clearDistance * 0.95);
        const maxDecel = yieldingToPerson ? actor.speed * dt * 4.8 : actor.speed * dt * 2.2;
        actor.currentSpeed += THREE.MathUtils.clamp(targetSpeed - actor.currentSpeed, -maxDecel, actor.speed * dt * 0.8);
        let advance = actor.driverExit ? 0 : Math.min(actor.currentSpeed * dt, clearDistance);
        if (dt > 0) actor.currentSpeed = advance / dt;
        while (advance > 0 && actor.route) {
          if (journey?.last === actor.route) {
            actor.distance = Math.min(journey.stopAt, actor.distance + advance);
            break;
          }
          const remaining = actor.route.length - actor.distance;
          if (advance < remaining) {
            actor.distance += advance;
            advance = 0;
          } else {
            const currentRoute: Route = actor.route;
            const oldPose = pointOnRoute(currentRoute, currentRoute.length, laneFor(currentRoute, actor.cycle));
            advance -= remaining;
            const next: Route | null = nextFor(currentRoute);
            if (!next) {
              // Unconnected mapped endpoints are cul-de-sacs or incomplete
              // OSM data. Stop there instead of wrapping across the map.
              actor.distance = currentRoute.length;
              advance = 0;
              break;
            }
            actor.route = next;
            actor.distance = 0;
            const nextPosition = routePoint(next, 0, laneFor(next, actor.cycle));
            actor.connector.set(oldPose.x - nextPosition[0], oldPose.z - nextPosition[1]);
            actor.turnFromYaw = oldPose.yaw;
          }
        }
        const route = actor.route;
        if (!route) continue;
        actor.bypassOffset = THREE.MathUtils.damp(actor.bypassOffset, actor.targetBypassOffset, 2.8, dt);
        const p = pointOnRoute(route, actor.distance, laneFor(route, actor.cycle) + actor.bypassOffset);
        const blend = 1 - THREE.MathUtils.smoothstep(actor.distance, 0, 5);
        const roadY = actor.modelId === "motorcycle" || actor.modelId === "bicycle" || actor.modelId === "ebike" ? 0.095 : 0.054;
        const ground = route.bore ? 0 : options.groundHeightAt?.(p.x, p.z) ?? 0;
        const deck = route.elevated ? options.deckHeightAt?.(route.roadId, p.x, p.z) : ground;
        if (route.elevated && deck == null) {
          actor.route = previousRoute;
          actor.distance = previousDistance;
          actor.bypassOffset = previousBypass;
          actor.group.rotation.x = previousPitch;
          actor.turnFromYaw = previousTurn;
          actor.connector.set(cx, cz);
          actor.currentSpeed = 0;
          // The bridge mesh and collider may still be streaming. Do not leave
          // a vehicle suspended at its last deck height while support is absent.
          actor.group.visible = false;
          if (actor.rider) actor.rider.group.visible = false;
          crossing.delete(actor.group);
          if (actor.collisionEnabled) {
            actor.collisionBody?.setEnabled(false);
            actor.collisionEnabled = false;
          }
          continue;
        }
        const visualX = p.x + actor.connector.x * blend;
        const visualZ = p.z + actor.connector.y * blend;
        const surfaceY = route.bore ? floorOnRoute(route,actor.distance) : !route.elevated ? (options.groundHeightAt?.(visualX, visualZ) ?? ground) : (deck ?? ground);
        actor.group.position.set(visualX, surfaceY + roadY, visualZ);
        const yawDelta = actor.turnFromYaw === null ? 0 : Math.atan2(Math.sin(actor.turnFromYaw - p.yaw), Math.cos(actor.turnFromYaw - p.yaw));
        const bypassYaw = THREE.MathUtils.clamp((actor.targetBypassOffset - actor.bypassOffset) * 0.14, -0.32, 0.32);
        actor.group.rotation.y = p.yaw + yawDelta * blend + bypassYaw;
        let targetPitch = 0;
        if (route.bore) {
          const span = Math.max(2,MODEL_LENGTHS[actor.modelId]);
          targetPitch = Math.atan2(floorOnRoute(route,actor.distance-span/2)-floorOnRoute(route,actor.distance+span/2),span);
        } else if (route.elevated && deck != null && options.deckHeightAt) {
          const halfSpan = Math.min(1.8, Math.max(0.6, MODEL_LENGTHS[actor.modelId] * 0.35));
          const pAhead = pointOnRoute(route, Math.min(route.length, actor.distance + halfSpan), laneFor(route, actor.cycle) + actor.bypassOffset);
          const pBehind = pointOnRoute(route, Math.max(0, actor.distance - halfSpan), laneFor(route, actor.cycle) + actor.bypassOffset);
          const dAhead = options.deckHeightAt(route.roadId, pAhead.x, pAhead.z) ?? deck;
          const dBehind = options.deckHeightAt(route.roadId, pBehind.x, pBehind.z) ?? deck;
          const span = Math.hypot(pAhead.x - pBehind.x, pAhead.z - pBehind.z);
          if (span > 0.2) targetPitch = THREE.MathUtils.clamp(Math.atan2(dBehind - dAhead, span), -0.34, 0.34);
        }
        actor.group.rotation.x = THREE.MathUtils.damp(actor.group.rotation.x, targetPitch, 10, dt);
        const distanceSquared = focus
          ? (actor.group.position.x - focus.x) ** 2 + (actor.group.position.z - focus.z) ** 2 : 0;
        const requiresRider = Boolean(TWO_WHEEL_NAMES[actor.modelId]);
        // Recycle distant off-screen vehicles (>118m from player) back onto nearby avenues
        // so streets stay continuously bustling as the player walks or drives across the city.
        if (focus && streetRide?.actor !== actor && !actor.group.visible && distanceSquared > 118 * 118 && elapsed > 1.5 && (trafficFrameSeq + actorIdx) % 12 === 0) {
          recycleNearFocus(actor, focus, actorIdx, 28, 108);
        }
        const maxTrafficDist = requiresRider ? 46 : 86;
        const relevantForView = !focus || visibleBudgetSet.has(actor);
        if (exterior && (streetRide?.actor === actor || actor.driverExit ||
            (relevantForView && distanceSquared <= (requiresRider ? 52 ** 2 : 13 ** 2)))) {
          attachTrafficRider(actor);
        }
        let show =
          exterior &&
          distanceSquared <= maxTrafficDist ** 2 &&
          relevantForView &&
          (!requiresRider || actor.riderReady);
        // Heavy buses/trucks check Rapier vehicle collisions every 2 frames so they NEVER ghost through police cruisers!
        const isHeavyVehicle = busModel(actor.modelId) || actor.modelId === "truck" || actor.modelId === "boxdelivery" || actor.modelId === "flatbedtruck" || actor.modelId === "heavytruck";
        const shouldCheckPhysics =
          !actor.collisionEnabled ||
          distanceSquared <= 42 * 42 ||
          (isHeavyVehicle ? (trafficFrameSeq + actorIdx) % 2 === 0 : (trafficFrameSeq + actorIdx) % 6 === 0);
        let blockedByPlayerVehicle = false;
        let blockedByScenery = false;
        const approachingElevated = route.elevated ||
          ((journey ? journey.next.get(route) : nextRoute.get(route))?.elevated === true && route.length - actor.distance < MODEL_LENGTHS[actor.modelId] + 4);
        const isPlayerRide = streetRide?.actor === actor && streetRide.phase === "riding";
        if (actor.collisionBody && options.physics && actor.blocker && show && shouldCheckPhysics) {
          const yaw = actor.group.rotation.y;
          const position = { x: actor.group.position.x, y: actor.group.position.y + actor.height / 2 + 0.066, z: actor.group.position.z };
          const rotation = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
          const moveX = position.x - previousX, moveZ = position.z - previousZ;
          const blocked = options.physics.world.intersectionWithShape(position, rotation, actor.blocker,
            undefined, route.bore ? BORE_GROUPS : STREET_GROUPS, undefined, actor.collisionBody, (collider) => {
              // Bore walls and pavement are one trimesh. The route follows
              // the pavement, so the slope itself is not a stopped vehicle.
              if (route.bore && !options.physics!.isVehicleCollider(collider)) return false;
              // Deck trimeshes have no parent body. Skip only the supporting
              // pavement, keeping barriers, piers and unrelated levels solid.
              if (approachingElevated || previousRoute.elevated) {
                const deckId = options.physics!.deckRoadId(collider);
                if (deckId && (deckId === route.roadId || deckId === previousRoute.roadId ||
                  (upcoming?.roadId === deckId && left < MODEL_LENGTHS[actor.modelId] + 4))) return false;
              }
              // A following car can touch the expanded rear safety box.
              // Allow separation from it, while keeping the forward and
              // lateral clearances and all static obstacles active.
              if (!actor.collisionEnabled || !options.physics!.isVehicleCollider(collider) || moveX * moveX + moveZ * moveZ < 1e-8) return true;
              const from = collider.translation();
              return (from.x - previousX) * moveX + (from.z - previousZ) * moveZ >= 0;
            });
          if (blocked) {
            blockedByScenery = !!blocked.parent()?.isFixed();
            const car = options.playerVehiclePosition?.();
            const hit = car && blocked.translation();
            blockedByPlayerVehicle = !!(car && hit && Math.hypot(car.x - hit.x, car.z - hit.z) < 1.25);
            actor.currentSpeed = 0;
            if (actor.collisionEnabled) {
              actor.route = previousRoute;
              actor.distance = previousDistance;
              actor.bypassOffset = previousBypass;
              actor.group.rotation.x = previousPitch;
              actor.turnFromYaw = previousTurn;
              actor.connector.set(cx, cz);
              actor.group.position.set(previousX, previousY, previousZ);
              actor.group.rotation.y = previousYaw;
            } else {
              // A new actor must never appear inside the parked player car.
              // Move the pending spawn along the road and retry next frame.
              actor.distance = Math.min(route.length, actor.distance + 1.4);
              show = false;
            }
          }
        }
        // 3-Stage Realistic Blockage Reaction (only when blocked by a parked car/player, NOT red lights!):
        // Stage 1 (1.2s): Honk horn & shout Cantonese/Bay Area complaint
        // Stage 2 (2.2s): Probe left/right lane & smoothly steer around the blocking obstacle
        // Stage 3 (5.2s still pinned): Driver exits car door & stands outside arguing/gesturing!
        // Also allow the player's active passenger ride to detect stalls behind NPCs/scooters and detour!
        const stalledByBlocker = show && !waitingForSignal && (
          isPlayerRide
            ? actor.currentSpeed < 0.35 && (yieldingToPerson || clearDistance < 4.5)
            : streetRide?.actor !== actor && (blockedByPlayerVehicle || (yieldingToPlayer && actor.currentSpeed < 0.25))
        );
        const avoidScenery = blockedByScenery && !waitingForSignal && !passengerStop && !actor.driverExit;
        if (stalledByBlocker || avoidScenery) {
          actor.blockedSec += dt;
          actor.bypassClearSec = 0;
          const nearPlayer = Boolean(focus) && distanceSquared <= 28 * 28;
          // Stage 1: Honk & shout
          if (stalledByBlocker && !isPlayerRide && actor.blockedSec >= 1.2 && nearPlayer && elapsed - actor.lastHonkAt > 6.5 && elapsed - lastGlobalBlockMsgAt > 3.2) {
            actor.lastHonkAt = elapsed;
            lastGlobalBlockMsgAt = elapsed;
            const pool = TWO_WHEEL_NAMES[actor.modelId] ? TWO_WHEEL_HONK_LINES : HONK_LINES;
            const msg = pool[Math.floor(elapsed * 7 + actorIdx) % pool.length]!;
            options.onTrafficBlocked?.({
              stage: "honk",
              modelId: actor.modelId,
              x: actor.group.position.x,
              z: actor.group.position.z,
              message: msg,
            });
          }
          // Stage 2: Intelligent lane-change detour around the blocking vehicle
          if (!route.bore && !actor.driverExit && actor.blockedSec >= (avoidScenery ? 0.35 : isPlayerRide ? 1.6 : 2.2) && elapsed >= actor.nextProbeAt && options.physics && actor.blocker) {
            actor.nextProbeAt = elapsed + 0.55;
            const base = laneFor(route, actor.cycle);
            const physics = options.physics, shape = actor.blocker;
            const clearAt = (offset: number, ahead: number) => {
              const test = pointOnRoute(route, actor.distance + ahead, base + offset);
              const clear = pedestrianClearance(actor.width, true);
              if (focus && Math.hypot(test.x - focus.x, test.z - focus.z) < clear) return false;
              if (pedestrians.some(p => Math.hypot(test.x - p.x, test.z - p.z) < clear)) return false;
              return !physics.world.intersectionWithShape(
                { x: test.x, y: actor.group.position.y + actor.height / 2 + 0.066, z: test.z },
                { x: 0, y: Math.sin(test.yaw / 2), z: 0, w: Math.cos(test.yaw / 2) },
                shape, undefined, undefined, undefined, actor.collisionBody ?? undefined,
              );
            };
            const steps = TWO_WHEEL_NAMES[actor.modelId] ? [0.75, 1.25, 1.9, 2.6] : [1, 1.8, 2.5, 3.2];
            probe: for (const step of steps) {
              for (const dir of [-laneSign, laneSign]) {
                const testOff = dir * step;
                if (Math.abs(base + testOff) + actor.width / 2 + 0.16 > route.width / 2 ||
                    Math.abs(testOff - actor.bypassOffset) < 0.3) continue;
                if (!clearAt((actor.bypassOffset + testOff) / 2, 0) || !clearAt(testOff, 0) ||
                    !clearAt(testOff, 1.6) || !clearAt(testOff, 3.2)) continue;
                actor.targetBypassOffset = testOff;
                if (stalledByBlocker && nearPlayer && !actor.bypassAnnounced && elapsed - lastGlobalBlockMsgAt > 2.4) {
                  actor.bypassAnnounced = true;
                  lastGlobalBlockMsgAt = elapsed;
                  options.onTrafficBlocked?.({
                    stage: "bypass",
                    modelId: actor.modelId,
                    x: actor.group.position.x,
                    z: actor.group.position.z,
                    message: TWO_WHEEL_NAMES[actor.modelId]
                      ? "🛵 骑手按了两声喇叭，灵巧地绕开了你的车！"
                      : "🚗 车主骂了两句，打转向灯变道绕开了你的车！",
                  });
                }
                break probe;
              }
            }
          }
          // Stage 3: Completely pinned (> 5.2s) -> driver steps out beside the door to confront!
          if (!route.bore && stalledByBlocker && !isPlayerRide && actor.blockedSec >= 5.2 && nearPlayer && actor.cabinDriver && riderRig && actor.bindings?.contacts &&
              Math.abs(actor.targetBypassOffset) < 0.5 && (actor.driverExit || (actor.driverExit = findDriverExit(actor)))) {
            actor.confronting = true;
            if (!actor.confrontAnnounced && elapsed - lastGlobalBlockMsgAt > 2.5) {
              actor.confrontAnnounced = true;
              lastGlobalBlockMsgAt = elapsed;
              const msg = CONFRONT_LINES[actorIdx % CONFRONT_LINES.length]!;
              options.onTrafficBlocked?.({
                stage: "confront",
                modelId: actor.modelId,
                x: actor.group.position.x,
                z: actor.group.position.z,
                message: msg,
              });
            }
          }
        } else {
          actor.blockedSec = Math.max(0, actor.blockedSec - dt * 1.5);
          if (actor.blockedSec < 0.2) {
            actor.confronting = false;
            actor.confrontAnnounced = false;
            actor.bypassAnnounced = false;
          }
          if (Math.abs(actor.targetBypassOffset) > 0.1 && actor.currentSpeed > 1.2) {
            actor.bypassClearSec += dt;
            // After cruising smoothly past the obstacle for 2.6s, merge cleanly back into normal lane
            if (actor.bypassClearSec >= 2.6) {
              actor.targetBypassOffset = 0;
              actor.bypassClearSec = 0;
            }
          }
        }
        if (isInsideWowReplicaPark(actor.group.position.x, actor.group.position.z)) {
          show = false;
          actor.distance = Math.min(route.length, actor.distance + 24);
        }
        if (
          (actor.modelId === "ebike" || actor.modelId === "delivery") &&
          isInsideTicketedScenicPark(pose.x, pose.z)
        ) {
          show = false;
        }
        if (show && focus && (actor.modelId === "motorcycle" || actor.modelId === "ebike")) {
          const d2w = Math.hypot(actor.group.position.x - focus.x, actor.group.position.z - focus.z);
          if (d2w > (perfMode ? 42 : 54)) show = false;
        }
        if (perfMode && show) {
          const dFocus = focus ? Math.hypot(actor.group.position.x - focus.x, actor.group.position.z - focus.z) : 0;
          if (dFocus > 72 || visibleThisFrame >= 6) {
            show = false;
          } else {
            visibleThisFrame++;
          }
        }
        if (streetRide?.actor === actor) show = exterior;
        const travel = actor.route;
        // While the front and rear bumpers straddle a portal, draw the
        // same moving vehicle on both sides of the depth-tested opening.
        const halfLength = MODEL_LENGTHS[actor.modelId]/2;
        const deep = travel?.bore && Math.min(actor.distance,travel.length-actor.distance) > halfLength;
        if (travel !== previousRoute) actor.leavingBore = previousRoute.bore?.id;
        if (actor.distance > halfLength) actor.leavingBore = undefined;
        const atGate = travel?.bore?.id ?? actor.leavingBore ??
          (travel && travel.length-actor.distance < halfLength ? nextFor(travel)?.bore?.id : undefined);
        if (show && !deep && atGate !== undefined) crossing.set(actor.group,atGate);
        else crossing.delete(actor.group);
        placeInLayer(actor.group,deep ? travel.bore?.id : undefined);
        const groups = travel?.bore ? BORE_GROUPS : STREET_GROUPS;
        if (actor.collisionShape && actor.collisionLayer !== groups) {
          actor.collisionShape.setCollisionGroups(groups);
          actor.collisionLayer = groups;
        }
        actor.group.visible = show;
        if (actor.nightLights) actor.nightLights.visible = show && (isNight || !!travel?.bore);
        if (show && (isNight || travel?.bore)) {
          const braking = actor.currentSpeed < 0.35 || previousSpeed - actor.currentSpeed > dt * 0.8;
          for (const lamp of actor.tailLamps) lamp.material = braking ? brakeLampMat : tailLampMat;
        }
        const detailedDriver = actor.cabinDriver && show && (streetRide?.actor === actor || actor.driverExit || (focus ? detailedDriverSet.has(actor) : distanceSquared < 18 ** 2));
        if (detailedDriver) attachTrafficRider(actor);
        if (actor.rider) actor.rider.group.visible = actor.riderReady && Boolean(actor.cabinDriver ? detailedDriver : show);
        if (actor.cabinDriver && actor.rider) {
          const rider = actor.rider;
          const exit = actor.driverExit;
          const seat = actor.bindings?.seat;
          if (exit && seat) {
            const down = actor.driverDownUntil > elapsed;
            const stayingOutside = actor.confronting || actor.driverFightUntil > elapsed || down;
            const wasOutside = actor.driverStep >= 0.5;
            actor.driverStep = THREE.MathUtils.clamp(actor.driverStep + (stayingOutside ? 1 : -1) * dt * 1.8, 0, 1);
            const outside = actor.driverStep >= 0.5;
            if (actor.driverStep === 0) {
              actor.driverExit = null;
              actor.driverHp = 100;
              actor.counterAt = 0;
              poseDriver(actor, rider);
            } else if (!outside) {
              if (wasOutside) poseDriver(actor, rider);
            } else {
              // The street vehicle models often have sealed doors. Stage the
              // seated and exterior poses independently so no bone crosses the shell.
              rider.setBikePedaling(0);
              rider.group.scale.setScalar(0.98);
              rider.group.position.copy(exit);
              rider.group.rotation.z = down ? -Math.PI * 0.47 : 0;
              if (!show) actor.counterAt = 0;
              rider.setState("idle");
              if (focus) {
                const driver = driverWorldPosition(actor);
                rider.setFacing(Math.atan2(focus.x - driver.x, focus.z - driver.z) - actor.group.rotation.y);
                if (!down && actor.driverStep === 1 && elapsed > actor.driverGestureAt && elapsed > actor.driverFightUntil) {
                  rider.playGesture?.("wave");
                  actor.driverGestureAt = elapsed + 2.8;
                }
                if (show && actor.counterAt > 0 && elapsed >= actor.counterAt) {
                  actor.counterAt = 0;
                  if (!down && Math.hypot(focus.x - driver.x, focus.z - driver.z) <= 1.85) {
                    options.onDriverCounterHit?.({ x: driver.x, z: driver.z, name: "下车司机" });
                  }
                }
              }
              rider.update(dt);
            }
          }
        }
        const castsShadow = actor === shadowActor && show;
        if (castsShadow !== actor.castsShadow) {
          actor.castsShadow = castsShadow;
          actor.group.traverse((object) => {
            const mesh = object as THREE.Mesh;
            // Ambient street traffic skips shadow-map casting (45+ meshes per GLB!) so dense HK/Macau avenues stay 60+ FPS
            if (mesh.isMesh) mesh.castShadow = false;
          });
        }
        if (actor.collisionBody) {
          if (show !== actor.collisionEnabled) {
            actor.collisionEnabled = show;
            actor.collisionBody.setEnabled(show);
            if (show) {
              actor.collisionBody.setTranslation({ x: actor.group.position.x, y: actor.group.position.y - roadY + actor.height / 2, z: actor.group.position.z }, true);
              actor.collisionBody.setRotation({ x: 0, y: Math.sin(actor.group.rotation.y / 2), z: 0, w: Math.cos(actor.group.rotation.y / 2) }, true);
            }
          }
          if (show) {
            setGroundedKinematicTarget(actor.collisionBody, { x: actor.group.position.x, y: actor.group.position.y - roadY + actor.height / 2, z: actor.group.position.z });
            actor.collisionBody.setNextKinematicRotation({ x: 0, y: Math.sin(actor.group.rotation.y / 2), z: 0, w: Math.cos(actor.group.rotation.y / 2) });
          }
        }
        if (!actor.group.visible) {
          actor.animationElapsed = 0;
          continue;
        }
        actor.animationElapsed += dt;
        const riderInterval = distanceSquared <= 24 ** 2 ? 1 / 30 : distanceSquared <= 48 ** 2 ? 1 / 15 : 1 / 6;
        if (actor.animationElapsed < riderInterval) continue;
        const animationDt = actor.animationElapsed;
        actor.animationElapsed = 0;
        const turn = THREE.MathUtils.clamp(-yawDelta * blend, -0.28, 0.28);
        if (!actor.cabinDriver && actor.rider?.group.visible && actor.bindings?.contacts && actor.bindings.seat) {
          const { crank, pedals, fork, contacts, seat } = actor.bindings;
          if (fork) fork.rotation.y = THREE.MathUtils.damp(fork.rotation.y, turn, 12, animationDt);
          if (crank) {
            actor.crankAngle = (actor.crankAngle + animationDt * actor.currentSpeed * 1.25) % (Math.PI * 2);
            crank.rotation.x = actor.crankAngle;
            for (const pedal of pedals) pedal.rotation.x = -actor.crankAngle;
          }
          actor.rider.setBikePedaling(1, TWO_WHEEL_NAMES[actor.modelId], sampleRideContacts(contacts));
          actor.rider.update(animationDt, () => alignRideSeat(actor.rider!.group, seat));
        }
        if (actor.lidar) actor.lidar.rotation.y += animationDt * 2.4;
        actor.wheelRig?.update(animationDt * actor.currentSpeed, turn, animationDt);
      }
    },
    isPedestrianCrossingOpen(point: { x: number; z: number }, heading: number): boolean {
      let nearest: TrafficSignal | null = null;
      let best = 18 * 18;
      for (const signal of activeSignals) {
        const d = (signal.x - point.x) ** 2 + (signal.z - point.z) ** 2;
        if (d < best) { best = d; nearest = signal; }
      }
      if (!nearest) return true;
      // A pedestrian crossing perpendicular to the signal's road axis gets
      // the other phase of the same 12 second junction cycle.
      const axis = Math.abs(Math.cos(heading - nearest.yaw)) >= Math.SQRT1_2 ? 1 : 0;
      const phase = elapsed % 12;
      return axis === 0 ? phase < 4.8 : phase >= 6 && phase < 10.8;
    },
    /**
     * Real-time L4 perception: detects upcoming red lights, leading vehicles in-lane,
     * and adjacent lane clearance for safe adaptive cruise & overtaking.
     */
    getAutopilotPerception(pos: { x: number; z: number }, heading: number): {
      redLightDist: number | null;
      redLightRemainingSec: number | null;
      leadVehicleDist: number | null;
      leadVehicleSpeedKmh: number;
      leadVehicleLateral: number;
      leftLaneClear: boolean;
      rightLaneClear: boolean;
    } {
      const fwdX = Math.cos(heading);
      const fwdZ = Math.sin(heading);
      const rightX = -fwdZ;
      const rightZ = fwdX;
      const yaw = Math.atan2(fwdX, fwdZ);

      let redLightDist: number | null = null;
      let redLightRemainingSec: number | null = null;
      const phase = elapsed % 12;
      for (const signal of activeSignals) {
        const dx = signal.x - pos.x;
        const dz = signal.z - pos.z;
        const forward = dx * fwdX + dz * fwdZ;
        const lateral = Math.abs(dx * rightX + dz * rightZ);
        if (forward < 1.5 || forward > 22 || lateral > 7.5) continue;
        const axis = Math.abs(Math.cos(yaw - signal.yaw)) >= Math.SQRT1_2 ? 0 : 1;
        const green = axis === 0 ? phase < 4.8 : phase >= 6 && phase < 10.8;
        if (!green && (redLightDist === null || forward < redLightDist)) {
          redLightDist = forward;
          const rem = axis === 0 ? 12 - phase : (phase < 6 ? 6 - phase : 18 - phase);
          redLightRemainingSec = Math.max(1, Math.ceil(rem));
        }
      }

      let leadVehicleDist: number | null = null;
      let leadVehicleSpeedKmh = 0;
      let leadVehicleLateral = 0;
      let leftLaneClear = true;
      let rightLaneClear = true;

      for (const actor of actors) {
        if (!actor.group.visible) continue;
        const dx = actor.group.position.x - pos.x;
        const dz = actor.group.position.z - pos.z;
        const forward = dx * fwdX + dz * fwdZ;
        const lateral = dx * rightX + dz * rightZ; // + = right, - = left
        const halfLen = (MODEL_LENGTHS[actor.modelId]) * 0.5 + 1.2;
        const clearForward = forward - halfLen;
        if (forward > -4 && forward < 26) {
          if (Math.abs(lateral) < 2.35 && forward > 0.5) {
            const dist = Math.max(0.5, clearForward);
            if (leadVehicleDist === null || dist < leadVehicleDist) {
              leadVehicleDist = dist;
              leadVehicleSpeedKmh = actor.currentSpeed * 3.6;
              leadVehicleLateral = lateral;
            }
          }
          if (lateral <= -1.8 && lateral >= -5.2 && forward > -6 && forward < 22) {
            leftLaneClear = false;
          }
          if (lateral >= 1.8 && lateral <= 5.2 && forward > -6 && forward < 22) {
            rightLaneClear = false;
          }
        }
      }

      return {
        redLightDist,
        redLightRemainingSec,
        leadVehicleDist,
        leadVehicleSpeedKmh,
        leadVehicleLateral,
        leftLaneClear,
        rightLaneClear,
      };
    },
    /**
     * GTA-style street carjacking: finds the nearest visible ambient NPC vehicle within maxDist,
     * pulls it out of ambient traffic, and returns its exact pose + matching player ride type.
     */
    combatTargets(): NpcCombatTarget[] {
      return actors.flatMap((actor) => {
        if (!actor.group.visible || !actor.rider || actor.driverStep < 0.9 || actor.driverHp <= 0) return [];
        const position = driverWorldPosition(actor);
        return [{ id: `driver:${actor.group.name}`, name: "下车司机", ...position, hp: actor.driverHp, alive: true }];
      });
    },
    hitDriver(id: string, damage: number, retaliates: boolean) {
      const actor = actors.find((candidate) => `driver:${candidate.group.name}` === id);
      if (!actor?.rider || !actor.group.visible || actor.driverStep < 0.9 || actor.driverHp <= 0) return null;
      const rider = actor.rider;
      const position = driverWorldPosition(actor);
      actor.driverHp = Math.max(0, actor.driverHp - damage);
      const killed = actor.driverHp === 0;
      rider.stopGesture?.();
      if (killed) {
        actor.counterAt = 0;
        actor.driverDownUntil = elapsed + 12;
      } else if (retaliates && actor.counterAt === 0 && elapsed > actor.driverFightUntil - 2.0) {
        actor.driverFightUntil = elapsed + 3.2;
        actor.counterAt = elapsed + 0.34;
        rider.setWeaponPosture?.("none");
        rider.triggerWeaponAction?.("melee");
      }
      return { hit: true, killed, hp: actor.driverHp, name: "下车司机", position, retaliates: false, loot: undefined };
    },
    nearbyVehicles(playerPos: { x: number; z: number }, maxDist = 6.2) {
      return nearbyVehicles(playerPos, maxDist);
    },
    nearestVisibleVehicle(playerPos: { x: number; z: number }, maxDist = 6.2) {
      return nearbyVehicles(playerPos, maxDist)[0] ?? null;
    },
    nearestPassengerVehicle(playerPos: { x: number; z: number }) {
      return nearbyVehicles(playerPos, 6.2, true)[0] ?? null;
    },
    hailPassengerVehicle(playerPos: { x: number; z: number }) {
      const choice = nearbyVehicles(playerPos, 6.2, true)[0];
      const actor = choice && actors.find((candidate) => candidate.group.uuid === choice.id);
      const driverSeat = actor?.bindings?.seat;
      const door = actor && passengerDoor(actor);
      if (streetRide || !choice || !actor?.visual || !driverSeat || !door) return null;
      const ride: StreetRide = { actor, phase: "pickup" };
      streetRide = ride;
      const seat = driverSeat.clone();
      const side = -(Math.sign(driverSeat.x) || (options.rightHandDrive ? -1 : 1));
      seat.x = side * Math.max(0.29, Math.abs(driverSeat.x));
      // Commercial cabs (van/delivery/truck/heavytruck) already derive driverSeat from authored
      // Driver_Hip at exact pelvis height, so keep passenger lift minimal (+0.02m) so heads never
      // poke through the van roof and knees bend naturally into the footwell!
      const compactCabin = Boolean(actor.bindings?.contacts?.compactCabin);
      const isCommercialCab = actor.modelId === "van" || actor.modelId === "cargovan" || actor.modelId === "delivery" || actor.modelId === "truck" || actor.modelId === "boxdelivery" || actor.modelId === "flatbedtruck" || actor.modelId === "heavytruck";
      seat.y += isCommercialCab ? 0.02 : compactCabin ? 0.045 : 0.045;
      seat.z += isCommercialCab ? 0.02 : 0.015;
      const pedalLocal = actor.bindings?.contacts?.leftPedal
        ? actor.visual.worldToLocal(actor.bindings.contacts.leftPedal.getWorldPosition(new THREE.Vector3()))
        : null;
      const footwellY = pedalLocal ? pedalLocal.y + 0.04 : seat.y - 0.48;
      const footwellZ = pedalLocal ? pedalLocal.z : seat.z + 0.48;
      const passengerScale = actor.cabinDriver === "driver"
        ? 0.75 * MODEL_LENGTHS[actor.modelId] / 4.2
        : compactCabin ? 0.76 : 0.90;
      const restAngle = door.rotation.y;
      const entry = new THREE.Vector3(side * (actor.width / 2 + 0.7), 0, seat.z);
      return {
        label: choice.label,
        fare: 12,
        cabin: actor.visual,
        seat,
        footwellY,
        footwellZ,
        entry,
        side,
        halfLength: MODEL_LENGTHS[actor.modelId] / 2,
        scale: passengerScale,
        position: actor.group.position,
        yaw: () => actor.group.rotation.y,
        stopped: () => actor.currentSpeed < 0.25,
        onElevatedRoad: () => actor.route?.elevated === true,
        openDoor(amount: number) { door.rotation.y = restAngle - side * 1.15 * amount; },
        async setDestination(destination: { x: number; z: number }, extraRoads?: SliceRoad[]) {
          if (!actor.route) return false;
          const active = () => !disposed && streetRide === ride && ride.phase !== "dropoff";
          const graph = extraRoads ? await passengerRouteJob(createRouteGraphSteps(extraRoads, true), active) : { directions, outgoingByRoute };
          if (!graph || !active() || !actor.route) return false;
          // A journey can be re-planned in motion. Re-read the car's road
          // after loading the tiles, and retry if it changes during search.
          for (let attempt = 0; attempt < 3; attempt++) {
            const source: Route = actor.route;
            const planned = await passengerRouteJob(planPassengerJourney(source, actor.distance, destination, busModel(actor.modelId), graph), active);
            if (!active() || !planned) return false;
            if (actor.route !== source) continue;
            const currentDistance = planned.source === source ? actor.distance :
              closestRoutePose(planned.source, pointOnRoute(source, actor.distance, 0)).distance;
            if (planned.journey.last === planned.source && currentDistance >= planned.journey.stopAt) return false;
            actor.distance = currentDistance;
            actor.route = planned.source;
            ride.journey = planned.journey;
            ride.phase = "riding";
            return true;
          }
          return false;
        },
        arrived: () => !!ride.journey && actor.route === ride.journey.last &&
          actor.distance >= ride.journey.stopAt - 0.32 && actor.currentSpeed < 0.3,
        stop() { ride.phase = "dropoff"; },
        resume() { ride.journey = undefined; ride.phase = "riding"; },
        release() {
          door.rotation.y = restAngle;
          if (streetRide === ride) streetRide = null;
        },
      };
    },
    hijackNearestVehicle(playerPos: { x: number; z: number }, maxDist = 6.2, targetId?: string): {
      x: number;
      z: number;
      heading: number;
      rideTypeName: string;
      label: string;
      visual: THREE.Object3D;
      length: number;
    } | null {
      let bestIdx = -1;
      let bestDist = maxDist;
      for (let i = 0; i < actors.length; i++) {
        const a = actors[i]!;
        if (a.route?.bore || !a.group.visible || !a.loaded || !a.visual || streetRide?.actor === a || (targetId && a.group.uuid !== targetId)) continue;
        const d = Math.hypot(a.group.position.x - playerPos.x, a.group.position.z - playerPos.z);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      if (bestIdx < 0) return null;
      const target = actors[bestIdx]!;
      const visual = target.visual!;
      const x = target.group.position.x;
      const z = target.group.position.z;
      // Convert traffic yaw (sin/cos) to vehicle body heading (cos/sin)
      const yaw = target.group.rotation.y;
      const heading = Math.atan2(Math.cos(yaw), Math.sin(yaw));
      const modelId = target.modelId;
      // Remove ambient actor cleanly so player's hijacked vehicle takes its exact spot
      target.group.visible = false;
      if (target.collisionBody) {
        options.physics?.world.removeRigidBody(target.collisionBody);
        target.collisionBody = null;
      }
      crossing.delete(target.group);
      target.route = null;
      const rideTypeName =
        modelId === "motorcycle" ? "摩托车"
        : modelId === "ebike" ? "电动车"
        : modelId === "bicycle" ? "自行车"
        : modelId === "robotaxi" ? "RoboTaxi 无人出租"
        : modelId === "taxi" ? "出租车"
        : target.cabinDriver && target.cabinDriver !== "driver" ? target.cabinDriver
        : "轿车";
      const label =
        modelId === "taxi" ? "出租车"
        : modelId === "robotaxi" ? "RoboTaxi 无人出租"
        : modelId === "bus" ? "城市公交"
        : modelId === "van" || modelId === "delivery" ? "厢式货车"
        : modelId === "truck" || modelId === "heavytruck" ? "重型货车"
        : modelId === "motorcycle" ? "街车摩托"
        : modelId === "ebike" ? "电动踏板车"
        : modelId === "bicycle" ? "单车"
        : "路人轿车";
      return { x, z, heading, rideTypeName, label, visual, length: MODEL_LENGTHS[modelId] };
    },
    /** Live traffic congestion hotspots for traffic-aware A* navigation routing. */
    getCongestionZones(): { x: number; z: number; radius: number; penalty: number }[] {
      const zones: { x: number; z: number; radius: number; penalty: number }[] = [];
      for (const actor of actors) {
        if (!actor.group.visible) continue;
        // Stopped or slow-moving traffic adds real congestion cost to its road segment
        const isSlow = actor.stoppedAtEnd > 0.35 || actor.speed < 4.5;
        zones.push({
          x: actor.group.position.x,
          z: actor.group.position.z,
          radius: isSlow ? 32 : 22,
          penalty: isSlow ? 2.4 : 0.75,
        });
        if (zones.length >= 48) break;
      }
      return zones;
    },
    setEmergencySirenPos(pos: { x: number; z: number } | null) {
      emergencySirenPos = pos;
    },
    /** All currently visible & loaded ambient traffic vehicle roots so weapon raycasts hit EVERY street car! */
    getVehicleRoots(): THREE.Object3D[] {
      const roots: THREE.Object3D[] = [];
      for (let i = 0; i < actors.length; i++) {
        const a = actors[i]!;
        if (a.group.visible && a.loaded) roots.push(a.group);
      }
      return roots;
    },
    /** Trigger realistic traffic vehicle reaction when struck by bullets or explosives. */
    notifyVehicleShot(
      root: THREE.Object3D,
      shotOpts: { smoking: boolean; exploded: boolean; tireHit?: boolean },
    ): boolean {
      const actor = actors.find((a) => a.group === root || a.visual === root);
      if (!actor) return false;
      if (shotOpts.exploded) {
        actor.explodedUntil = elapsed + 24;
        actor.currentSpeed = 0;
        actor.panicBoostUntil = 0;
      } else if (shotOpts.tireHit) {
        actor.tireDamagedUntil = elapsed + 14;
        actor.targetBypassOffset = (Math.random() < 0.5 ? -1 : 1) * 1.35;
      } else if (shotOpts.smoking) {
        // Critically burning engine stalls to a stop!
        actor.explodedUntil = elapsed + 8;
        actor.currentSpeed *= 0.25;
      } else {
        // Terrified street driver slams the gas & swerves to flee gunfire!
        actor.panicBoostUntil = elapsed + 7.5;
        if (Math.abs(actor.targetBypassOffset) < 0.3) {
          actor.targetBypassOffset = (Math.random() < 0.5 ? -1 : 1) * 1.15;
        }
      }
      return true;
    },
    setPerfMode(enabled: boolean) {
      perfMode = enabled;
    },
    dispose() {
      disposed = true;
      routeBuildGeneration++;
      if (routeBuildRaf) frameCallbacks.cancel(routeBuildRaf);
      routeBuildRaf = 0;
      routeBuilding = false;
      for (const actor of actors) {
        if (actor.collisionBody) options.physics?.world.removeRigidBody(actor.collisionBody);
        actor.wheelRig?.dispose();
        actor.visual?.traverse((object) => {
          const mesh = object as THREE.Mesh;
          if (mesh.isMesh && ["vehicle-body-batch", "sedan-front-emblem", "taxi-roof-light"].includes(mesh.name)) {
            mesh.geometry.dispose();
            if (mesh.name !== "vehicle-body-batch" && !Array.isArray(mesh.material)) mesh.material.dispose();
          }
        });
        actor.cancelRiderWarmup?.();
        actor.rider?.dispose();
        actor.group.removeFromParent();
      }
      crossing.clear();
      tunnelGroups.clear();
      for (const template of templates.values()) disposeModel(template);
      trafficShadowGeometry.dispose(); trafficShadowMaterial.dispose(); trafficShadowTexture.dispose();
      lampLensGeo.dispose(); headLampMat.dispose(); tailLampMat.dispose(); brakeLampMat.dispose();
      trafficBeamGeo.dispose(); trafficBeamMat.dispose(); trafficBeamTex?.dispose();
    },
  };
}
