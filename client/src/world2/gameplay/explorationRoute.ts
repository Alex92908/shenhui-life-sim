import type { SliceRoad } from "../cityData";
import type { MapPoint } from "../data/explorationAtlas";
import { popRouteQueue, pushRouteQueue } from "./roadNav";

export type RouteMode = "walk" | "drive";
export type RouteStrategy = "fastest" | "shortest" | "avoid_congestion";
export type Position = { x: number; z: number };
export interface CongestionZone { x: number; z: number; radius?: number; penalty?: number }
export interface SmartRouteResult {
  path: MapPoint[];
  distanceM: number;
  etaSec: number;
  strategy: RouteStrategy;
}
export const ROUTE_ACCESS_METERS = 96;
type Edge = { key: string; length: number; cost: number; dirX: number; dirZ: number; points: MapPoint[] };
type Segment = { a: MapPoint; b: MapPoint; from: string; to: string; backward: boolean; forward: boolean; speedMps: number };

const MAX_DRIVE_SPEED_MPS = 22.5; // ~81 km/h admissible upper bound for A* heuristic
const WALK_SPEED_MPS = 1.45;

/** Realistic urban road-hierarchy speed model (m/s) for GBA cities. */
export function roadSpeedMps(kind: string, mode: RouteMode): number {
  if (mode === "walk") return WALK_SPEED_MPS;
  if (/^motorway$/.test(kind) || /^trunk$/.test(kind)) return 22.0;
  if (/^(motorway|trunk)_link$/.test(kind)) return 15.0;
  if (/^primary/.test(kind)) return 16.5;
  if (/^secondary/.test(kind)) return 13.5;
  if (/^tertiary/.test(kind)) return 11.0;
  if (/^(unclassified|residential)/.test(kind)) return 8.0;
  return 5.5; // living_street / service
}

const distance = (a: MapPoint, b: MapPoint) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const nearSegment = (point: MapPoint, a: MapPoint, b: MapPoint) => {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.min(1, Math.max(0, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  const foot: MapPoint = [a[0] + dx * t, a[1] + dz * t];
  return { foot, t, offset: distance(point, foot) };
};

export function eligibleRouteRoad(road: SliceRoad, mode: RouteMode) {
  if ((road.layer ?? 0) < 0) return false;
  if (mode === "drive") return /^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|living_street|service)(?:_link)?$/.test(road.kind);
  return /^(primary|secondary|tertiary|residential|unclassified|living_street|service|footway|pedestrian|path|steps|track|corridor)(?:_link)?$/.test(road.kind);
}

/**
 * Real-world time-optimal & traffic-aware A* router over the OSM road graph.
 * - "fastest": minimizes travel time using road-hierarchy speed limits, live traffic
 *   congestion penalties, and intersection turn delays (admissible A* heuristic).
 * - "avoid_congestion": heavily penalizes congested road segments & narrow alleys,
 *   preferring clear expressways / primary arterials.
 * - "shortest": minimizes pure geometric road length.
 */
export function planSmartExplorationRoute(
  roads: readonly SliceRoad[],
  from: Position,
  to: Position,
  mode: RouteMode,
  strategy: RouteStrategy = "fastest",
  congestion: readonly CongestionZone[] = [],
  maxAccessMeters = ROUTE_ACCESS_METERS,
): SmartRouteResult {
  const start: MapPoint = [from.x, from.z], finish: MapPoint = [to.x, to.z];
  const nodes = new Map<string, { point: MapPoint; edges: Edge[] }>();
  const segments: Segment[] = [];
  const seen = new Set<string>();
  const useTimeCost = mode === "drive" && strategy !== "shortest";
  const heuristicSpeed = useTimeCost ? MAX_DRIVE_SPEED_MPS : 1;

  const congestionMultiplier = (mx: number, mz: number, kind: string): number => {
    if (mode !== "drive" || strategy === "shortest") return 1;
    let mult = 1;
    if (strategy === "avoid_congestion" && /^(residential|living_street|service)/.test(kind)) {
      mult *= 1.45; // Avoid narrow residential/service bottlenecks
    }
    if (congestion.length) {
      for (const z of congestion) {
        const r = z.radius ?? 28;
        const dx = mx - z.x, dz = mz - z.z;
        if (dx * dx + dz * dz <= r * r) {
          const p = z.penalty ?? 1.8;
          mult += strategy === "avoid_congestion" ? p * 2.2 : p;
        }
      }
    }
    return mult;
  };

  const add = (point: MapPoint) => {
    const key = point.join(",");
    if (!nodes.has(key)) nodes.set(key, { point, edges: [] });
    return key;
  };
  const edge = (a: string, b: string, length: number, cost: number, dirX: number, dirZ: number, points: MapPoint[] = []) => {
    nodes.get(a)!.edges.push({ key: b, length, cost, dirX, dirZ, points });
  };
  for (const road of roads) {
    if (!eligibleRouteRoad(road, mode)) continue;
    const baseSpeed = roadSpeedMps(road.kind, mode);
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1]!, b = road.points[i]!;
      const length = distance(a, b);
      if (length < 0.05) continue;
      const fromKey = add(a), toKey = add(b);
      const signature = `${fromKey}|${toKey}|${road.oneway ?? 0}`;
      if (seen.has(signature)) continue;
      seen.add(signature);
      const forward = mode === "walk" || road.oneway !== -1;
      const backward = mode === "walk" || road.oneway !== 1;
      const mx = (a[0] + b[0]) * 0.5, mz = (a[1] + b[1]) * 0.5;
      const effSpeed = baseSpeed / congestionMultiplier(mx, mz, road.kind);
      const segCost = useTimeCost ? length / effSpeed : length;
      const ux = (b[0] - a[0]) / length, uz = (b[1] - a[1]) / length;
      if (forward) edge(fromKey, toKey, length, segCost, ux, uz, [b]);
      if (backward) edge(toKey, fromKey, length, segCost, -ux, -uz, [a]);
      segments.push({ a, b, from: fromKey, to: toKey, forward, backward, speedMps: effSpeed });
    }
  }
  const choices = (point: MapPoint, maxRadius = ROUTE_ACCESS_METERS) => segments.flatMap((segment) => {
    const padding = maxRadius;
    if (Math.max(segment.a[0], segment.b[0]) < point[0] - padding || Math.min(segment.a[0], segment.b[0]) > point[0] + padding ||
      Math.max(segment.a[1], segment.b[1]) < point[1] - padding || Math.min(segment.a[1], segment.b[1]) > point[1] + padding) return [];
    const snap = nearSegment(point, segment.a, segment.b);
    return snap.offset <= padding ? [{ segment, ...snap }] : [];
  }).sort((a, b) => a.offset - b.offset).slice(0, 12);
  // Large scenic parks / landmarks (e.g. Window of the World, Lianhuashan) can sit 100-400m
  // inside pedestrian grounds away from the nearest drivable road; gracefully snap to the
  // closest real road drop-off point instead of failing with an empty path!
  let starts = choices(start, ROUTE_ACCESS_METERS);
  if (!starts.length && maxAccessMeters > ROUTE_ACCESS_METERS) starts = choices(start, maxAccessMeters);
  let ends = choices(finish, ROUTE_ACCESS_METERS);
  if (!ends.length && maxAccessMeters > ROUTE_ACCESS_METERS) ends = choices(finish, maxAccessMeters);
  if (!starts.length || !ends.length) return { path: [], distanceM: 0, etaSec: 0, strategy };
  nodes.set("start", { point: start, edges: [] });
  nodes.set("finish", { point: finish, edges: [] });
  const accessCost = (len: number, offset: number, speedMps: number) =>
    useTimeCost ? (len + offset * 4) / Math.max(4, speedMps) : len + offset * 4;
  for (const { segment, foot, offset } of starts) {
    if (segment.forward) {
      const len = distance(foot, segment.b);
      edge("start", segment.to, len, accessCost(len, offset, segment.speedMps), 0, 0, [foot, segment.b]);
    }
    if (segment.backward) {
      const len = distance(foot, segment.a);
      edge("start", segment.from, len, accessCost(len, offset, segment.speedMps), 0, 0, [foot, segment.a]);
    }
  }
  for (const { segment, foot, offset } of ends) {
    if (segment.forward) {
      const len = distance(segment.a, foot);
      edge(segment.from, "finish", len, accessCost(len, offset, segment.speedMps), 0, 0, [foot]);
    }
    if (segment.backward) {
      const len = distance(segment.b, foot);
      edge(segment.to, "finish", len, accessCost(len, offset, segment.speedMps), 0, 0, [foot]);
    }
  }
  for (const first of starts) for (const last of ends) {
    if (first.segment !== last.segment || (first.t <= last.t ? !first.segment.forward : !first.segment.backward)) continue;
    const len = distance(first.foot, last.foot);
    edge("start", "finish", len, accessCost(len, first.offset + last.offset, first.segment.speedMps), 0, 0, [first.foot, last.foot]);
  }
  const scores = new Map([["start", 0]]);
  const previous = new Map<string, { key: string; points: MapPoint[]; length: number; dirX: number; dirZ: number }>();
  const frontier = [{ key: "start", score: 0, priority: distance(start, finish) / heuristicSpeed }];
  while (frontier.length) {
    const current = popRouteQueue(frontier)!;
    if (current.score !== scores.get(current.key)) continue;
    if (current.key === "finish") {
      const steps: MapPoint[][] = [];
      let totalDist = 0;
      for (let key = "finish", parent = previous.get(key); parent; parent = previous.get(key)) {
        steps.push(parent.points);
        totalDist += parent.length;
        key = parent.key;
      }
      const path = steps.reverse().flat().filter((point, i, arr) => i === 0 || distance(arr[i - 1]!, point) > 0.05);
      const etaSec = useTimeCost ? current.score : totalDist / (mode === "drive" ? 11.5 : WALK_SPEED_MPS);
      return { path, distanceM: totalDist, etaSec, strategy };
    }
    const prevRec = previous.get(current.key);
    for (const step of nodes.get(current.key)!.edges) {
      // Real-world intersection turn penalty: penalize sharp turns (>65°) in driving time-optimal mode
      // so the router stays smoothly on main arterials instead of zig-zagging side streets.
      let turnPenalty = 0;
      if (useTimeCost && prevRec && (prevRec.dirX !== 0 || prevRec.dirZ !== 0) && (step.dirX !== 0 || step.dirZ !== 0)) {
        const dot = prevRec.dirX * step.dirX + prevRec.dirZ * step.dirZ;
        if (dot < 0.42) turnPenalty = dot < -0.3 ? 4.5 : 2.2; // seconds
      }
      const score = current.score + step.cost + turnPenalty;
      if (score >= (scores.get(step.key) ?? Infinity)) continue;
      scores.set(step.key, score);
      previous.set(step.key, { key: current.key, points: step.points, length: step.length, dirX: step.dirX, dirZ: step.dirZ });
      pushRouteQueue(frontier, { key: step.key, score, priority: score + distance(nodes.get(step.key)!.point, finish) / heuristicSpeed });
    }
  }
  return { path: [], distanceM: 0, etaSec: 0, strategy };
}

// Join exact OSM endpoints only. Crossing a line in plan view is not a road
// junction, particularly below an overpass. Attach the start/end by segment.
export function planExplorationRoute(
  roads: readonly SliceRoad[],
  from: Position,
  to: Position,
  mode: RouteMode,
  strategy: RouteStrategy = "fastest",
  congestion: readonly CongestionZone[] = [],
): MapPoint[] {
  return planSmartExplorationRoute(roads, from, to, mode, strategy, congestion).path;
}

export function routeProgress(path: MapPoint[], position: Position) {
  const here: MapPoint = [position.x, position.z];
  let remaining = 0;
  let best = { offset: Infinity, remaining: Infinity, index: 0 };
  for (let i = path.length - 1; i > 0; i--) {
    const a = path[i - 1]!, b = path[i]!;
    const snap = nearSegment(here, a, b);
    const length = distance(a, b);
    if (snap.offset < best.offset) best = { offset: snap.offset, remaining: remaining + length * (1 - snap.t), index: i - 1 };
    remaining += length;
  }
  return best;
}
