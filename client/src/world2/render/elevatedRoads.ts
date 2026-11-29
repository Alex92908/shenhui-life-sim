import * as THREE from "three";
import type { SliceRoad } from "../cityData";
import type { PhysicsWorld } from "../physics";
import { isElevatedRoad, ROAD_Y, roadWidth, sidewalkWidth } from "./roads";

type Point = [number, number];
type Collider = ReturnType<PhysicsWorld["world"]["createCollider"]>;
type Approach = { x: number; z: number; dx: number; dz: number; width: number; height: number };
type Profile = { road: SliceRoad; heights: number[]; widths: number[]; approaches: Approach[]; stairs: boolean };
type Support = { x: number; z: number; height: number };
const nodeKey = ([x, z]: Point) => `${Math.round(x * 4)}:${Math.round(z * 4)}`;
const layer = (road: SliceRoad) => Math.max(1, road.layer ?? 0);
const pedestrian = (road: SliceRoad) => /^(footway|steps|cycleway|path|pedestrian)$/.test(road.kind);
const widthOf = (road: SliceRoad) => roadWidth(road.kind, road.widthM);
const crossingHeight = (road: SliceRoad) => 5.3 + (layer(road) - 1) * 4.8;
const horizontalLength = (points: Point[]) => points.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - points[i]![0], z - points[i]![1]), 0);

/** Some mapped switchbacks are multiple flights separated by an untagged
 * short footway landing. Carry the deck elevation through those shared nodes. */
function stairNetwork(roads: SliceRoad[], decks: SliceRoad[]) {
  const steps = roads.filter((road) => road.kind === "steps" && (road.layer ?? 0) >= 0);
  const ends = (road: SliceRoad) => [nodeKey(road.points[0]!), nodeKey(road.points.at(-1)!)];
  const stepEnds = new Set(steps.flatMap(ends));
  const deckNodes = new Set(decks.filter(pedestrian).flatMap((road) => road.points.map(nodeKey)));
  const landings = roads.filter((road) => road.kind === "footway" && !isElevatedRoad(road) &&
    (road.layer ?? 0) === 0 && horizontalLength(road.points) <= 14 &&
    ends(road).some((key) => stepEnds.has(key)) && ends(road).every((key) => stepEnds.has(key) || deckNodes.has(key)));
  const candidates = [...steps, ...landings];
  const byNode = new Map<string, SliceRoad[]>();
  for (const road of candidates) for (const key of new Set(road.points.map(nodeKey))) {
    const ways = byNode.get(key) ?? [];
    ways.push(road);
    byNode.set(key, ways);
  }
  const connected = new Set<SliceRoad>();
  const queue: SliceRoad[] = [];
  function add(road: SliceRoad) {
    if (connected.has(road)) return;
    connected.add(road);
    queue.push(road);
  }
  for (const key of deckNodes) for (const road of byNode.get(key) ?? []) add(road);
  for (const road of steps) if (isElevatedRoad(road)) add(road);
  for (const road of queue) for (const point of road.points) {
    for (const peer of byNode.get(nodeKey(point)) ?? []) add(peer);
  }
  return { roads: queue, byNode, ends };
}

/** Joins require a shared mapped node. An XZ crossing alone never connects
 * upper and lower decks. Stairways can connect to a path with another layer tag. */
export function planElevatedRoads(roads: readonly SliceRoad[]): Profile[] {
  const valid = roads.filter((road) => road.points.length >= 2 && road.points.every(([x, z]) => Number.isFinite(x) && Number.isFinite(z)));
  const decks = valid.filter((road) => isElevatedRoad(road) && road.kind !== "steps");
  // Spatial index of ground-level motor roads so NO elevated bridge or footbridge ramp
  // can ever dip below 5.3 m clearance across a perpendicular drivable carriageway!
  const MOTOR_CELL = 64;
  type MotorSeg = { ax: number; az: number; bx: number; bz: number; clearR: number; roadId: string };
  const motorGrid = new Map<string, MotorSeg[]>();
  const groundMotorByNode = new Map<string, Set<string>>();
  for (const r of valid) {
    if ((r.layer ?? 0) !== 0 || isElevatedRoad(r) || pedestrian(r)) continue;
    const clearR = widthOf(r) * 0.5 + 2.8;
    for (const pt of r.points) {
      const nk = nodeKey(pt);
      let s = groundMotorByNode.get(nk);
      if (!s) { s = new Set(); groundMotorByNode.set(nk, s); }
      s.add(r.id);
    }
    for (let i = 1; i < r.points.length; i++) {
      const [ax, az] = r.points[i - 1]!;
      const [bx, bz] = r.points[i]!;
      const seg: MotorSeg = { ax, az, bx, bz, clearR, roadId: r.id };
      const x0 = Math.floor((Math.min(ax, bx) - clearR) / MOTOR_CELL);
      const x1 = Math.floor((Math.max(ax, bx) + clearR) / MOTOR_CELL);
      const z0 = Math.floor((Math.min(az, bz) - clearR) / MOTOR_CELL);
      const z1 = Math.floor((Math.max(az, bz) + clearR) / MOTOR_CELL);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gz = z0; gz <= z1; gz++) {
          const k = `${gx},${gz}`;
          const b = motorGrid.get(k);
          if (b) b.push(seg);
          else motorGrid.set(k, [seg]);
        }
      }
    }
  }
  const isOverMotorRoad = (px: number, pz: number, ignoreRoadIds?: Set<string>): boolean => {
    const bucket = motorGrid.get(`${Math.floor(px / MOTOR_CELL)},${Math.floor(pz / MOTOR_CELL)}`);
    if (!bucket) return false;
    for (let i = 0; i < bucket.length; i++) {
      const s = bucket[i]!;
      if (ignoreRoadIds && ignoreRoadIds.has(s.roadId)) continue;
      const dx = s.bx - s.ax, dz = s.bz - s.az;
      const len2 = dx * dx + dz * dz;
      const t = len2 > 1e-4 ? THREE.MathUtils.clamp(((px - s.ax) * dx + (pz - s.az) * dz) / len2, 0, 1) : 0;
      const fx = s.ax + dx * t, fz = s.az + dz * t;
      if ((px - fx) ** 2 + (pz - fz) ** 2 <= s.clearR * s.clearR) return true;
    }
    return false;
  };
  const byNode = new Map<string, Array<{ road: SliceRoad; at: number }>>();
  const addNodes = (road: SliceRoad) => {
    road.points.forEach((point, at) => {
      const key = nodeKey(point);
      const list = byNode.get(key);
      if (list) list.push({ road, at });
      else byNode.set(key, [{ road, at }]);
    });
  };
  for (const road of decks) addNodes(road);
  const stairs = stairNetwork(valid, decks);
  for (const road of stairs.roads) addNodes(road);
  const profiles: Profile[] = [];
  const sourceById = new Map(valid.map((road) => [road.id, road]));
  const heightsByRoad = new Map<SliceRoad, number[]>();

  type DeckMeta = {
    road: SliceRoad;
    length: number;
    foot: boolean;
    tall: number;
    clearance: number;
    bridgeWidth: number;
    effStart: number;
    effEnd: number;
    profileIdx: number;
  };
  const deckMetas: DeckMeta[] = [];

  const sampleDeckProfile = (
    road: SliceRoad,
    length: number,
    foot: boolean,
    tall: number,
    clearance: number,
    bridgeWidth: number,
    effStart: number,
    effEnd: number,
  ): { points: Point[]; heights: number[]; widths: number[]; origHeights: number[] } => {
    const bothVary = Math.abs(effStart - clearance) > 0.05 && Math.abs(effEnd - clearance) > 0.05;
    const maxRampFrac = bothVary ? 0.48 : (effStart || effEnd ? 0.92 : 0.47);
    const ramp = Math.min(foot ? Math.max(20, clearance / 0.14) : clearance / 0.065, length * maxRampFrac);
    const heights: number[] = [];
    const widths: number[] = [];
    const points: Point[] = [];
    let along = 0;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1]!, b = road.points[i]!;
      const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (span < 0.001) continue;
      const count = Math.ceil(span / 1.35);
      for (let j = i === 1 ? 0 : 1; j <= count; j++) {
        const t = j / count;
        const distance = along + t * span;
        const pt: Point = j === 0 ? a : j === count ? b : [THREE.MathUtils.lerp(a[0], b[0], t), THREE.MathUtils.lerp(a[1], b[1], t)];
        points.push(pt);
        const left = THREE.MathUtils.smoothstep(distance, 0, ramp);
        const right = THREE.MathUtils.smoothstep(length - distance, 0, ramp);
        let h = clearance + (effStart - clearance) * (1 - left) + (effEnd - clearance) * (1 - right);
        // Only enforce full clearance on interior mid-span points (never snapping a 0m ground
        // abutment back up into a floating cliff in mid-air!)
        const awayFromFreeStart = effStart > 0 || distance > Math.min(12, ramp * 0.45);
        const awayFromFreeEnd = effEnd > 0 || (length - distance) > Math.min(12, ramp * 0.45);
        if (foot && h < tall && awayFromFreeStart && awayFromFreeEnd && isOverMotorRoad(pt[0], pt[1])) {
          h = tall;
        }
        heights.push(h);
        widths.push(bridgeWidth);
      }
      along += span;
    }
    const origHeights = road.points.map((p) => {
      const idx = points.indexOf(p);
      return idx >= 0 ? heights[idx]! : clearance;
    });
    return { points, heights, widths, origHeights };
  };

  const connectedPeersAt = (road: SliceRoad, foot: boolean, point: Point) => {
    const k = nodeKey(point);
    return (byNode.get(k) ?? []).filter(({ road: peer, at }) => peer !== road &&
      (foot ? pedestrian(peer) : !pedestrian(peer) &&
        (layer(peer) === layer(road) || at === 0 || at === peer.points.length - 1)));
  };

  for (const road of decks) {
    const length = horizontalLength(road.points);
    if (length < 0.5) continue;
    const foot = pedestrian(road);
    const tall = crossingHeight(road);
    const endHeight = (point: Point) => {
      const peers = connectedPeersAt(road, foot, point);
      if (!peers.length) return 0;
      return foot ? tall : Math.max(tall, ...peers.map(({ road: peer }) => crossingHeight(peer)));
    };
    const start = endHeight(road.points[0]!);
    const end = endHeight(road.points.at(-1)!);
    // Collect ground-level motor roads directly connected to this motor bridge's own start/end
    // abutments so a drivable highway bridge ALWAYS ramps smoothly from y = 0 at its entrance
    // instead of creating a 5.3m vertical cliff wall!
    const connectedGroundIds = new Set<string>();
    if (!foot) {
      for (const endPt of [road.points[0]!, road.points.at(-1)!]) {
        const linked = groundMotorByNode.get(nodeKey(endPt));
        if (linked) for (const id of linked) connectedGroundIds.add(id);
      }
    }
    // Check if this elevated bridge crosses any NON-connected ground-level motor road
    const crossesMotorRoad = road.points.some(([px, pz]) => isOverMotorRoad(px, pz, foot ? undefined : connectedGroundIds));
    // Any bridge crossing a motor road reaches full >= 5.3m bus/truck clearance at mid-span
    const clearance = start > 0 || end > 0 || crossesMotorRoad ? tall : Math.min(tall, length * (foot ? 0.14 : 0.19));
    // Never allow a free, unconnected bridge endpoint (`start === 0` or `end === 0`) to float
    // in mid-air as a 5.3m cliff! Free endpoints always ramp cleanly down to ground level (y = 0);
    // skip short dangling orphan footbridge stubs whose unconnected ends terminate over a road.
    const startOverRoad = isOverMotorRoad(road.points[0]![0], road.points[0]![1]);
    const endOverRoad = isOverMotorRoad(road.points.at(-1)![0], road.points.at(-1)![1]);
    if (foot && ((start === 0 && startOverRoad) || (end === 0 && endOverRoad))) {
      continue;
    }
    const bridgeWidth = road.kind === "cycleway" ? Math.max(3.8, widthOf(road)) : widthOf(road);
    const sampled = sampleDeckProfile(road, length, foot, tall, clearance, bridgeWidth, start, end);
    heightsByRoad.set(road, sampled.origHeights);
    const profileIdx = profiles.length;
    profiles.push({ road: { ...road, points: sampled.points }, heights: sampled.heights, widths: sampled.widths, approaches: [], stairs: false });
    deckMetas.push({ road, length, foot, tall, clearance, bridgeWidth, effStart: start, effEnd: end, profileIdx });
  }

  // Pass 2: Shared-node height harmonization (2 iterations).
  // When a branch ramp splits off an interior node of an ascending/descending main viaduct
  // (e.g. Guangzhou 广州大道中 -> 中山一立交 ramp r457900649 at y=2.6m), snap the branch's
  // endpoint to the host deck's ACTUAL ramp elevation instead of floating at full crossingHeight!
  for (let iter = 0; iter < 2; iter++) {
    let anyChanged = false;
    for (const meta of deckMetas) {
      const resolveEnd = (point: Point, fallback: number): number => {
        const peers = connectedPeersAt(meta.road, meta.foot, point);
        if (!peers.length) return 0;
        const interiorHeights: number[] = [];
        const endpointHeights: number[] = [];
        for (const { road: peer, at } of peers) {
          const peerH = heightsByRoad.get(peer)?.[at];
          if (peerH === undefined) continue;
          if (at > 0 && at < peer.points.length - 1) interiorHeights.push(peerH);
          else endpointHeights.push(peerH);
        }
        if (interiorHeights.length) {
          return interiorHeights.reduce((a, b) => a + b, 0) / interiorHeights.length;
        }
        if (endpointHeights.length) {
          return Math.max(fallback, ...endpointHeights);
        }
        return fallback;
      };
      const nextStart = resolveEnd(meta.road.points[0]!, meta.effStart);
      const nextEnd = resolveEnd(meta.road.points.at(-1)!, meta.effEnd);
      if (Math.abs(nextStart - meta.effStart) > 0.02 || Math.abs(nextEnd - meta.effEnd) > 0.02) {
        meta.effStart = nextStart;
        meta.effEnd = nextEnd;
        const sampled = sampleDeckProfile(
          meta.road, meta.length, meta.foot, meta.tall, meta.clearance, meta.bridgeWidth, nextStart, nextEnd,
        );
        heightsByRoad.set(meta.road, sampled.origHeights);
        profiles[meta.profileIdx] = {
          road: { ...meta.road, points: sampled.points },
          heights: sampled.heights,
          widths: sampled.widths,
          approaches: [],
          stairs: false,
        };
        anyChanged = true;
      }
    }
    if (!anyChanged) break;
  }

  const linkedWays = new Set(stairs.roads);
  const edges = new Map<string, Array<{ key: string; distance: number }>>();
  const deckHeights = new Map<string, number>();
  const groundEnds = new Set<string>();
  for (const road of stairs.roads) {
    for (const point of road.points) {
      const key = nodeKey(point);
      for (const peer of byNode.get(key) ?? []) {
        const y = pedestrian(peer.road) ? heightsByRoad.get(peer.road)?.[peer.at] : undefined;
        if (y !== undefined) deckHeights.set(key, Math.max(y, deckHeights.get(key) ?? 0));
      }
    }
    for (const key of stairs.ends(road)) {
      if (stairs.byNode.get(key)?.filter((way) => linkedWays.has(way)).length === 1) groundEnds.add(key);
    }
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1]!, b = road.points[i]!;
      const distance = road.kind === "steps" ? Math.max(0.01, Math.hypot(a[0] - b[0], a[1] - b[1])) : 0.001;
      for (const [from, to] of [[nodeKey(a), nodeKey(b)], [nodeKey(b), nodeKey(a)]] as const) {
        const neighbors = edges.get(from) ?? [];
        neighbors.push({ key: to, distance });
        edges.set(from, neighbors);
      }
    }
  }
  // Footway landings count for connectivity but contribute negligible
  // distance to the stairs' height distribution, keeping them level.
  function distancesFrom(sources: Iterable<[string, number]>) {
    const result = new Map<string, { distance: number; height: number }>();
    const queue: string[] = [];
    for (const [key, height] of sources) {
      queue.push(key);
      result.set(key, { distance: 0, height });
    }
    for (const key of queue) {
      const from = result.get(key)!;
      for (const edge of edges.get(key) ?? []) {
        const distance = from.distance + edge.distance;
        if ((result.get(edge.key)?.distance ?? Infinity) <= distance) continue;
        result.set(edge.key, { distance, height: from.height });
        queue.push(edge.key);
      }
    }
    return result;
  }
  const fromDeck = distancesFrom([...deckHeights].filter(([, y]) => y > 0));
  const fromStreet = distancesFrom([...groundEnds].filter((key) => !deckHeights.get(key)).map((key) => [key, 0]));
  for (const road of stairs.roads) {
    const anchors = road.points.map((point) => {
      const key = nodeKey(point);
      const exact = deckHeights.get(key);
      if (exact !== undefined) return exact;
      const high = fromDeck.get(key), low = fromStreet.get(key);
      if (!high) return null;
      return low ? high.height * low.distance / (high.distance + low.distance || 1) : high.height;
    });
    const connected = anchors.some((y) => y !== null);
    const incline = road.incline?.toLowerCase();
    if (!connected && incline !== "up" && incline !== "down") continue;
    anchors[0] ??= !connected && incline === "down" ? crossingHeight(road) : 0;
    anchors[anchors.length - 1] ??= !connected && incline === "up" ? crossingHeight(road) : 0;
    const distances = [0];
    for (let i = 1; i < road.points.length; i++) {
      distances.push(distances[i - 1]! + Math.hypot(road.points[i]![0] - road.points[i - 1]![0], road.points[i]![1] - road.points[i - 1]![1]));
    }
    const heights = anchors.map((value, index) => {
      if (value !== null) return value;
      let before = index - 1, after = index + 1;
      while (anchors[before] === null) before--;
      while (anchors[after] === null) after++;
      return THREE.MathUtils.lerp(anchors[before]!, anchors[after]!, (distances[index]! - distances[before]!) /
        Math.max(0.001, distances[after]! - distances[before]!));
    });
    if (road.kind !== "steps" && !heights.some((y) => y > 0.05)) continue;
    const width = Math.max(2.05, widthOf(road));
    heightsByRoad.set(road, heights);
    profiles.push({ road, heights, widths: heights.map(() => width), approaches: [], stairs: road.kind === "steps" });
  }

  for (const profile of profiles) {
    const original = sourceById.get(profile.road.id)!;
    for (const p of original.points) {
      const height = heightsByRoad.get(original)?.[original.points.indexOf(p)];
      if (height === undefined || height < 0.5) continue;
      for (const { road, at } of byNode.get(nodeKey(p)) ?? []) {
        if (road === original || pedestrian(road) !== pedestrian(original)) continue;
        const peerHeight = heightsByRoad.get(road)?.[at];
        if (peerHeight === undefined || Math.abs(peerHeight - height) > 0.25) continue;
        for (const other of [road.points[at - 1], road.points[at + 1]]) {
          if (!other) continue;
          const dx = other[0] - p[0], dz = other[1] - p[1];
          const distance = Math.hypot(dx, dz);
          if (distance < 0.001) continue;
          profile.approaches.push({ x: p[0], z: p[1], dx: dx / distance, dz: dz / distance, width: road.kind === "steps" ? Math.max(2.05, widthOf(road)) : widthOf(road), height });
        }
      }
    }
  }
  return profiles;
}

function insideApproach(approaches: Approach[], p: THREE.Vector3): boolean {
  return approaches.some((approach) => {
    const dx = p.x - approach.x, dz = p.z - approach.z;
    const along = dx * approach.dx + dz * approach.dz;
    const across = Math.abs(dx * approach.dz - dz * approach.dx);
    return Math.abs(p.y - ROAD_Y - approach.height) < 0.48 &&
      along > -0.18 && along < 18 && across < approach.width / 2 + 0.27;
  });
}

function deckHeightOnProfile(profile: Profile, x: number, z: number, pad = 0.35): number | null {
  const { road, heights, widths } = profile;
  const pts = road.points;
  let best: number | null = null;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]!;
    const [bx, bz] = pts[i]!;
    const halfW = Math.max(widths[i - 1]!, widths[i]!) / 2 + pad;
    if (
      x < Math.min(ax, bx) - halfW || x > Math.max(ax, bx) + halfW ||
      z < Math.min(az, bz) - halfW || z > Math.max(az, bz) + halfW
    ) continue;
    const dx = bx - ax, dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    const t = lenSq > 1e-6 ? THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / lenSq, 0, 1) : 0;
    const px = ax + t * dx, pz = az + t * dz;
    const segHalfW = (widths[i - 1]! + (widths[i]! - widths[i - 1]!) * t) / 2 + pad;
    if ((x - px) ** 2 + (z - pz) ** 2 <= segHalfW * segHalfW) {
      const y = ROAD_Y + heights[i - 1]! + (heights[i]! - heights[i - 1]!) * t;
      if (best === null || y > best) best = y;
    }
  }
  return best;
}

function overlapsOtherVehicleDeck(allProfiles: readonly Profile[] | undefined, selfId: string, x: number, y: number, z: number): boolean {
  if (!allProfiles?.length) return false;
  for (let i = 0; i < allProfiles.length; i++) {
    const other = allProfiles[i]!;
    if (other.road.id === selfId || pedestrian(other.road)) continue;
    // Use negative pad (-0.45) so adjacent parallel twin bridge decks KEEP their inner guardrails
    // instead of opening a narrow drop-off gap between twin carriageways!
    const otherY = deckHeightOnProfile(other, x, z, -0.45);
    if (otherY !== null && Math.abs(otherY - y) < 1.85) return true;
  }
  return false;
}

export function buildElevatedRoadGeometry(profile: Profile, allProfiles?: readonly Profile[]) {
  const { road, heights, widths, approaches, stairs } = profile;
  const left: THREE.Vector3[] = [], right: THREE.Vector3[] = [];
  const points = road.points;
  const support: Support[] = [];
  const foot = pedestrian(road);
  const railHeight = foot ? 0.92 : 1.05;
  const railColliderHeight = foot ? 0.98 : 1.65;
  const topOffset = ((road.osmId || 0) % 11) * 0.0007;
  let nextSupport = 17;
  let along = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    const a = points[Math.max(0, i - 1)]!, b = points[Math.min(points.length - 1, i + 1)]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], d = Math.hypot(dx, dz) || 1;
    const width = widths[i]!;
    const y = ROAD_Y + heights[i]!;
    left.push(new THREE.Vector3(p[0] - dz / d * width / 2, y, p[1] + dx / d * width / 2));
    right.push(new THREE.Vector3(p[0] + dz / d * width / 2, y, p[1] - dx / d * width / 2));
    along += Math.hypot(p[0] - a[0], p[1] - a[1]);
    if (!stairs && along >= nextSupport && y > 2.7) {
      support.push({ x: p[0], z: p[1], height: y - 0.35 });
      nextSupport = along + 19;
    }
  }
  const buffers = { deck: [] as number[], floor: [] as number[], rim: [] as number[], rails: [] as number[], railColliders: [] as number[], paint: [] as number[] };
  const quad = (out: number[], a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => {
    for (const vertex of [a, b, c, a, c, d]) out.push(vertex.x, vertex.y, vertex.z);
  };
  const offset = (p: THREE.Vector3, y: number) => p.clone().setY(p.y + y);
  for (let i = 1; i < left.length; i++) {
    const a = left[i - 1]!, b = left[i]!, c = right[i]!, d = right[i - 1]!;
    quad(buffers.floor, a, b, c, d);
    if (stairs || foot && road.kind !== "cycleway" && Math.abs(a.y - b.y) > 0.04) {
      // The visible treads have real risers. The walk collider follows the
      // nosings, so the same capsule can climb and descend without jumping.
      const count = Math.max(1, Math.ceil(Math.abs(b.y - a.y) / 0.165));
      for (let j = 0; j < count; j++) {
        const t0 = j / count, t1 = (j + 1) / count;
        const nearL = a.clone().lerp(b, t0), nearR = d.clone().lerp(c, t0);
        const farL = a.clone().lerp(b, t1), farR = d.clone().lerp(c, t1);
        const top = Math.min(nearL.y, farL.y) + topOffset;
        const near = Math.max(nearL.y, top);
        const far = Math.max(farL.y, top);
        quad(buffers.deck, nearL.setY(top), farL.setY(top), farR.setY(top), nearR.setY(top));
        if (near > top) quad(buffers.rim, nearL, nearR, nearR.clone().setY(near), nearL.clone().setY(near));
        if (far > top) quad(buffers.rim, farL, farR, farR.clone().setY(far), farL.clone().setY(far));
      }
    } else {
      quad(buffers.deck, offset(a, topOffset), offset(b, topOffset), offset(c, topOffset), offset(d, topOffset));
    }
    quad(buffers.rim, a, offset(a, -0.32), offset(b, -0.32), b);
    quad(buffers.rim, d, c, offset(c, -0.32), offset(d, -0.32));
    // Split long stair segments as well. The rail gap is local to the mouth
    // of the attached path, and must not erase the whole flight's railing.
    for (const [p, q] of [[a, b], [c, d]] as const) {
      const count = Math.max(1, Math.ceil(p.distanceTo(q) / 0.43));
      for (let j = 0; j < count; j++) {
        const start = p.clone().lerp(q, j / count), end = p.clone().lerp(q, (j + 1) / count);
        const mid = start.clone().lerp(end, 0.5);
        if (insideApproach(approaches, mid) || (!foot && overlapsOtherVehicleDeck(allProfiles, road.id, mid.x, mid.y, mid.z))) continue;
        quad(buffers.rails, start, end, offset(end, railHeight), offset(start, railHeight));
        quad(buffers.railColliders, start, end, offset(end, railColliderHeight), offset(start, railColliderHeight));
      }
    }
    if (!foot) {
      for (const lane of road.oneway === 1 || road.oneway === -1 ? [0.035, 0.965] : [0.035, 0.5, 0.965]) {
        const half = 0.065 / widths[i]!;
        const center = a.clone().lerp(d, lane).lerp(b.clone().lerp(c, lane), 0.5);
        if (insideApproach(approaches, center) || overlapsOtherVehicleDeck(allProfiles, road.id, center.x, center.y, center.z)) continue;
        quad(buffers.paint,
          offset(a.clone().lerp(d, lane - half), 0.009), offset(b.clone().lerp(c, lane - half), 0.009),
          offset(b.clone().lerp(c, lane + half), 0.009), offset(a.clone().lerp(d, lane + half), 0.009));
      }
    }
  }
  return { ...buffers, support };
}

export function createElevatedRoads(scene: THREE.Scene, physics: PhysicsWorld, initial: SliceRoad[]) {
  const root = new THREE.Group();
  root.name = "OSM elevated roads";
  scene.add(root);
  const asphalt = new THREE.MeshStandardMaterial({ color: 0x4d545a, roughness: 0.94, side: THREE.DoubleSide });
  const concrete = new THREE.MeshStandardMaterial({ color: 0xbeb8aa, roughness: 0.9, side: THREE.DoubleSide });
  const guard = new THREE.MeshStandardMaterial({ color: 0x7c8789, metalness: 0.42, roughness: 0.55, side: THREE.DoubleSide });
  const white = new THREE.MeshStandardMaterial({ color: 0xe8e0c8, roughness: 0.85, side: THREE.DoubleSide });
  const pier = new THREE.BoxGeometry(1, 1, 1);
  const live = new Map<string, { group: THREE.Group; bodies: Collider[]; profile: Profile; piers: Array<{ x: number; z: number }> }>();
  let profiles: Profile[] = [];
  let groundRoads: SliceRoad[] = [];
  let incoming: SliceRoad[] | null = initial;
  let queued: Profile[] = [];
  let last = "";
  const release = (id: string) => {
    const old = live.get(id);
    if (!old) return;
    old.group.removeFromParent();
    for (const body of old.bodies) physics.world.removeCollider(body, true);
    old.group.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (object instanceof THREE.InstancedMesh) object.dispose();
      if (mesh.isMesh && mesh.geometry !== pier) mesh.geometry.dispose();
    });
    live.delete(id);
  };
  const supportClearsGround = (point: Support, selfRoadId?: string) => {
    for (const road of groundRoads) for (let i = 1; i < road.points.length; i++) {
      const [ax, az] = road.points[i - 1]!, [bx, bz] = road.points[i]!;
      const clearance = widthOf(road) / 2 + sidewalkWidth(road.kind) + 1.05;
      if (point.x < Math.min(ax, bx) - clearance || point.x > Math.max(ax, bx) + clearance ||
          point.z < Math.min(az, bz) - clearance || point.z > Math.max(az, bz) + clearance) continue;
      const dx = bx - ax, dz = bz - az;
      const t = THREE.MathUtils.clamp(((point.x - ax) * dx + (point.z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      if ((point.x - ax - t * dx) ** 2 + (point.z - az - t * dz) ** 2 < clearance ** 2) return false;
    }
    // Also ensure NO bridge pier ever pokes through or grazes ANY other elevated bridge deck!
    for (const other of profiles) {
      if (other.road.id === selfRoadId) continue;
      const otherY = deckHeightOnProfile(other, point.x, point.z, 2.4);
      if (otherY !== null) return false;
    }
    return true;
  };
  function place(profile: Profile) {
    const { road, stairs } = profile;
    if (live.has(road.id)) release(road.id);
    const buffers = buildElevatedRoadGeometry(profile, profiles);
    const group = new THREE.Group();
    group.name = `${stairs ? "stairs" : "bridge"}:${road.name ?? road.id}`;
    const makeMesh = (data: number[], material: THREE.Material) => {
      if (!data.length) return;
      const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(data, 3));
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(geometry, material);
      mesh.receiveShadow = true;
      group.add(mesh);
    };
    makeMesh(buffers.deck, pedestrian(road) ? concrete : asphalt);
    makeMesh(buffers.rim, concrete);
    if (pedestrian(road) && buffers.rails.length) {
      const pairCount = buffers.rails.length / 18;
      const bars = new THREE.InstancedMesh(pier, guard, pairCount + Math.ceil(pairCount / 2));
      const bar = new THREE.Object3D();
      const up = new THREE.Vector3(0, 1, 0);
      const from = new THREE.Vector3();
      const to = new THREE.Vector3();
      const axis = new THREE.Vector3();
      let count = 0;
      for (let i = 0; i < pairCount; i++) {
        const at = i * 18;
        from.fromArray(buffers.rails, at);
        to.fromArray(buffers.rails, at + 3);
        bar.position.copy(from).lerp(to, 0.5).addScaledVector(up, 0.92);
        axis.subVectors(to, from);
        bar.scale.set(0.054, axis.length() + 0.025, 0.054);
        bar.quaternion.setFromUnitVectors(up, axis.normalize());
        bar.updateMatrix();
        bars.setMatrixAt(count++, bar.matrix);
        if (i % 2 !== 0) continue;
        bar.position.copy(from).addScaledVector(up, 0.46);
        bar.quaternion.identity();
        bar.scale.set(0.047, 0.92, 0.047);
        bar.updateMatrix();
        bars.setMatrixAt(count++, bar.matrix);
      }
      bars.count = count;
      bars.instanceMatrix.needsUpdate = true;
      group.add(bars);
    } else {
      makeMesh(buffers.rails, concrete);
    }
    makeMesh(buffers.paint, white);
    const bodies: Collider[] = [];
    const addSurface = (data: number[], floor = false) => {
      if (!data.length) return;
      const body = physics.world.createCollider(
        physics.rapier.ColliderDesc.trimesh(Float32Array.from(data), Uint32Array.from({ length: data.length / 3 }, (_, i) => i),
          physics.rapier.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED).setFriction(0.8),
      );
      bodies.push(body);
      if (floor) physics.markWalkableSlope(body);
    };
    addSurface(buffers.floor, true);
    addSurface(buffers.railColliders);
    const clearSupports = buffers.support.filter((s) => supportClearsGround(s, road.id));
    const piers: Array<{ x: number; z: number }> = [];
    if (clearSupports.length > 0) {
      const pierInst = new THREE.InstancedMesh(pier, concrete, clearSupports.length);
      const dummy = new THREE.Object3D();
      clearSupports.forEach((support, idx) => {
        piers.push({ x: support.x, z: support.z });
        dummy.position.set(support.x, support.height / 2, support.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1.25, support.height, 1.25);
        dummy.updateMatrix();
        pierInst.setMatrixAt(idx, dummy.matrix);
        bodies.push(physics.world.createCollider(physics.rapier.ColliderDesc.cuboid(0.625, support.height / 2, 0.625)
          .setTranslation(support.x, support.height / 2, support.z)));
      });
      pierInst.instanceMatrix.needsUpdate = true;
      group.add(pierInst);
    }
    root.add(group);
    live.set(road.id, { group, bodies, profile, piers });
  }
  return {
    setRoads(next: SliceRoad[]) { incoming = next; },
    get count() { return live.size; },
    isPierBlocked(x: number, z: number, radius = 1.25): boolean {
      const lim = radius + 0.85;
      const lim2 = lim * lim;
      for (const item of live.values()) {
        for (let i = 0; i < item.piers.length; i++) {
          const p = item.piers[i]!;
          const dx = p.x - x;
          const dz = p.z - z;
          if (dx * dx + dz * dz < lim2) return true;
        }
      }
      return false;
    },
    forEachActivePier(cb: (x: number, z: number) => void): void {
      for (const item of live.values()) {
        for (let i = 0; i < item.piers.length; i++) {
          const p = item.piers[i]!;
          cb(p.x, p.z);
        }
      }
    },
    deckHeightAt(x: number, z: number, currentFloorY?: number): number | null {
      let best: number | null = null;
      let bestDy = Infinity;
      for (const item of live.values()) {
        if (pedestrian(item.profile.road)) continue;
        const y = deckHeightOnProfile(item.profile, x, z, 0.35);
        if (y === null || y < 0.04) continue;
        if (currentFloorY !== undefined) {
          // Only match decks reachable from the vehicle's current vertical level
          // (never pull a ground car up to a 5.3m overpass or jump between Layer 1 & Layer 2)
          if (y < currentFloorY - 1.45 || y > currentFloorY + 1.55) continue;
          const dy = Math.abs(y - currentFloorY);
          if (dy < bestDy) {
            bestDy = dy;
            best = y;
          }
        } else if (best === null || y > best) {
          best = y;
        }
      }
      return best;
    },
    /** Returns the centerline point, height & direction of the elevated motor bridge deck containing (x, z). */
    nearestDeckCenter(x: number, z: number, currentFloorY?: number): { x: number; z: number; y: number; dirX: number; dirZ: number; halfW: number } | null {
      let best: { x: number; z: number; y: number; dirX: number; dirZ: number; halfW: number; score: number } | null = null;
      for (const item of live.values()) {
        const { road, heights, widths } = item.profile;
        if (pedestrian(road)) continue;
        const pts = road.points;
        for (let i = 1; i < pts.length; i++) {
          const [ax, az] = pts[i - 1]!, [bx, bz] = pts[i]!;
          const dx = bx - ax, dz = bz - az;
          const l2 = dx * dx + dz * dz;
          if (l2 < 1e-4) continue;
          const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1);
          const px = ax + t * dx, pz = az + t * dz;
          const halfW = (widths[i - 1]! + (widths[i]! - widths[i - 1]!) * t) * 0.5;
          const d2 = (x - px) ** 2 + (z - pz) ** 2;
          if (d2 <= (halfW + 0.55) ** 2) {
            const y = ROAD_Y + heights[i - 1]! + (heights[i]! - heights[i - 1]!) * t;
            if (y < 0.08) continue;
            if (currentFloorY !== undefined && (y < currentFloorY - 1.45 || y > currentFloorY + 1.55)) continue;
            // Prefer closest vertical level first, then closest bridge centerline
            const dy = currentFloorY !== undefined ? Math.abs(y - currentFloorY) : 0;
            const score = dy * dy * 12 + d2;
            if (!best || score < best.score) {
              const len = Math.sqrt(l2);
              best = { x: px, z: pz, y, dirX: dx / len, dirZ: dz / len, halfW, score };
            }
          }
        }
      }
      return best ? { x: best.x, z: best.z, y: best.y, dirX: best.dirX, dirZ: best.dirZ, halfW: best.halfW } : null;
    },
    update(x: number, z: number, visible: boolean) {
      root.visible = visible;
      if (!visible) return;
      if (incoming) {
        profiles = planElevatedRoads(incoming);
        groundRoads = incoming.filter((road) => (road.layer ?? 0) === 0 && !isElevatedRoad(road));
        incoming = null;
        last = "";
      }
      const cell = `${Math.floor(x / 28)},${Math.floor(z / 28)}`;
      if (cell !== last) {
        const nearby = profiles.flatMap((profile) => {
          const pts = profile.road.points;
          let near = Infinity;
          for (let i = 0; i < pts.length; i++) {
            const p = pts[i]!;
            const d2 = (p[0] - x) ** 2 + (p[1] - z) ** 2;
            if (d2 < near) near = d2;
          }
          return near < 420 ** 2 ? [{ profile, near }] : [];
        }).sort((a, b) => a.near - b.near);
        const keep = new Set(nearby.map(({ profile }) => profile.road.id));
        for (const id of live.keys()) if (!keep.has(id)) release(id);
        queued = nearby.map(({ profile }) => profile).filter((profile) => live.get(profile.road.id)?.profile !== profile);
        last = cell;
      }
      // Place up to 4 elevated spans per frame so multi-deck highway interchanges load seamlessly ahead.
      for (let k = 0; k < 4; k++) {
        const next = queued.shift();
        if (!next) break;
        place(next);
      }
    },
    dispose() {
      for (const id of live.keys()) release(id);
      root.removeFromParent();
      asphalt.dispose(); concrete.dispose(); guard.dispose(); white.dispose(); pier.dispose();
    },
  };
}
