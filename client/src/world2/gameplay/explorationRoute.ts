import type { SliceRoad } from "../cityData";
import type { MapPoint } from "../data/explorationAtlas";
import { popRouteQueue, pushRouteQueue } from "./roadNav";

export type RouteMode = "walk" | "drive";
export type Position = { x: number; z: number };
export const ROUTE_ACCESS_METERS = 96;
type Edge = { key: string; length: number; points: MapPoint[] };
type Segment = { a: MapPoint; b: MapPoint; from: string; to: string; backward: boolean; forward: boolean };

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

// Join exact OSM endpoints only. Crossing a line in plan view is not a road
// junction, particularly below an overpass. Attach the start/end by segment.
export function planExplorationRoute(roads: readonly SliceRoad[], from: Position, to: Position, mode: RouteMode): MapPoint[] {
  const start: MapPoint = [from.x, from.z], finish: MapPoint = [to.x, to.z];
  const nodes = new Map<string, { point: MapPoint; edges: Edge[] }>();
  const segments: Segment[] = [];
  const seen = new Set<string>();
  const add = (point: MapPoint) => {
    const key = point.join(",");
    if (!nodes.has(key)) nodes.set(key, { point, edges: [] });
    return key;
  };
  const edge = (a: string, b: string, length: number, points: MapPoint[] = []) => {
    nodes.get(a)!.edges.push({ key: b, length, points });
  };
  for (const road of roads) {
    if (!eligibleRouteRoad(road, mode)) continue;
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
      if (forward) edge(fromKey, toKey, length, [b]);
      if (backward) edge(toKey, fromKey, length, [a]);
      segments.push({ a, b, from: fromKey, to: toKey, forward, backward });
    }
  }
  const choices = (point: MapPoint) => segments.flatMap((segment) => {
    const padding = ROUTE_ACCESS_METERS;
    if (Math.max(segment.a[0], segment.b[0]) < point[0] - padding || Math.min(segment.a[0], segment.b[0]) > point[0] + padding ||
      Math.max(segment.a[1], segment.b[1]) < point[1] - padding || Math.min(segment.a[1], segment.b[1]) > point[1] + padding) return [];
    const snap = nearSegment(point, segment.a, segment.b);
    return snap.offset <= padding ? [{ segment, ...snap }] : [];
  }).sort((a, b) => a.offset - b.offset).slice(0, 12);
  const starts = choices(start), ends = choices(finish);
  if (!starts.length || !ends.length) return [];
  nodes.set("start", { point: start, edges: [] });
  nodes.set("finish", { point: finish, edges: [] });
  for (const { segment, foot, offset } of starts) {
    if (segment.forward) edge("start", segment.to, distance(foot, segment.b) + offset * 4, [foot, segment.b]);
    if (segment.backward) edge("start", segment.from, distance(foot, segment.a) + offset * 4, [foot, segment.a]);
  }
  for (const { segment, foot, offset } of ends) {
    if (segment.forward) edge(segment.from, "finish", distance(segment.a, foot) + offset * 4, [foot]);
    if (segment.backward) edge(segment.to, "finish", distance(segment.b, foot) + offset * 4, [foot]);
  }
  for (const first of starts) for (const last of ends) {
    if (first.segment !== last.segment || (first.t <= last.t ? !first.segment.forward : !first.segment.backward)) continue;
    edge("start", "finish", distance(first.foot, last.foot) + (first.offset + last.offset) * 4, [first.foot, last.foot]);
  }
  const scores = new Map([["start", 0]]);
  const previous = new Map<string, { key: string; points: MapPoint[] }>();
  const frontier = [{ key: "start", score: 0, priority: distance(start, finish) }];
  while (frontier.length) {
    const current = popRouteQueue(frontier)!;
    if (current.score !== scores.get(current.key)) continue;
    if (current.key === "finish") {
      const steps: MapPoint[][] = [];
      for (let key = "finish", parent = previous.get(key); parent; parent = previous.get(key)) {
        steps.push(parent.points);
        key = parent.key;
      }
      const path = steps.reverse().flat();
      return path.filter((point, i) => i === 0 || distance(path[i - 1]!, point) > 0.05);
    }
    for (const step of nodes.get(current.key)!.edges) {
      const score = current.score + step.length;
      if (score >= (scores.get(step.key) ?? Infinity)) continue;
      scores.set(step.key, score);
      previous.set(step.key, { key: current.key, points: step.points });
      pushRouteQueue(frontier, { key: step.key, score, priority: score + distance(nodes.get(step.key)!.point, finish) });
    }
  }
  return [];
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
