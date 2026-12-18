import { browserFrameCallbacks, type WorldFrameCallbacks } from "../render/worldFrameQueue";
import type { SliceBuilding, SliceFixture, SliceRoad } from "../cityData";
import type { Vec3Like } from "./character";

interface RoadNode { point: [number, number]; neighbors: Set<string> }
interface Obstacle { footprint: [number, number][]; minX: number; minZ: number; maxX: number; maxZ: number }
interface RouteQueueItem { key: string; score: number; priority: number }
interface RoadNavState {
  nodes: Map<string, RoadNode>;
  obstacles: Obstacle[];
  obstacleGrid: Map<string, number[]>;
}

export function pushRouteQueue(heap: RouteQueueItem[], item: RouteQueueItem): void {
  heap.push(item);
  let index = heap.length - 1;
  while (index > 0) {
    const parent = Math.floor((index - 1) / 2);
    if (heap[parent]!.priority <= item.priority) break;
    heap[index] = heap[parent]!;
    index = parent;
  }
  heap[index] = item;
}

export function popRouteQueue(heap: RouteQueueItem[]): RouteQueueItem | undefined {
  if (!heap.length) return undefined;
  const first = heap[0]!;
  const last = heap.pop()!;
  if (heap.length) {
    let index = 0;
    while (true) {
      const left = index * 2 + 1, right = left + 1;
      if (left >= heap.length) break;
      const child = right < heap.length && heap[right]!.priority < heap[left]!.priority ? right : left;
      if (heap[child]!.priority >= last.priority) break;
      heap[index] = heap[child]!;
      index = child;
    }
    heap[index] = last;
  }
  return first;
}

const pointInFootprint = (x: number, z: number, ring: [number, number][]): boolean => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
};

const segmentsCross = (a: [number, number], b: [number, number], c: [number, number], d: [number, number]): boolean => {
  const orient = (p: [number, number], q: [number, number], r: [number, number]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const on = (p: [number, number], q: [number, number], r: [number, number]) =>
    r[0] >= Math.min(p[0], q[0]) - 1e-4 && r[0] <= Math.max(p[0], q[0]) + 1e-4 &&
    r[1] >= Math.min(p[1], q[1]) - 1e-4 && r[1] <= Math.max(p[1], q[1]) + 1e-4;
  const x1 = orient(a, b, c), x2 = orient(a, b, d), x3 = orient(c, d, a), x4 = orient(c, d, b);
  if (((x1 > 0 && x2 < 0) || (x1 < 0 && x2 > 0)) && ((x3 > 0 && x4 < 0) || (x3 < 0 && x4 > 0))) return true;
  return (Math.abs(x1) < 1e-4 && on(a, b, c)) || (Math.abs(x2) < 1e-4 && on(a, b, d)) ||
    (Math.abs(x3) < 1e-4 && on(c, d, a)) || (Math.abs(x4) < 1e-4 && on(c, d, b));
};

function blocksSegmentInGrid(
  a: [number, number], b: [number, number], obstacles: readonly Obstacle[],
  obstacleGrid: ReadonlyMap<string, number[]>, cellM: number,
): boolean {
  const minX = Math.min(a[0], b[0]), maxX = Math.max(a[0], b[0]);
  const minZ = Math.min(a[1], b[1]), maxZ = Math.max(a[1], b[1]);
  const seen = new Set<number>();
  for (let gx = Math.floor(minX / cellM); gx <= Math.floor(maxX / cellM); gx++) {
    for (let gz = Math.floor(minZ / cellM); gz <= Math.floor(maxZ / cellM); gz++) {
      for (const index of obstacleGrid.get(`${gx},${gz}`) ?? []) {
        if (seen.has(index)) continue;
        seen.add(index);
        const building = obstacles[index]!;
        if (maxX < building.minX || minX > building.maxX || maxZ < building.minZ || minZ > building.maxZ) continue;
        const ring = building.footprint;
        if (pointInFootprint(a[0], a[1], ring) || pointInFootprint(b[0], b[1], ring) ||
          pointInFootprint((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, ring)) return true;
        for (let i = 1; i < ring.length; i++) if (segmentsCross(a, b, ring[i - 1]!, ring[i]!)) return true;
      }
    }
  }
  return false;
}

function* buildRoadNavState(
  roads: readonly SliceRoad[], _focus: Vec3Like, buildings: readonly SliceBuilding[], fixtures: readonly SliceFixture[], obstacleCellM: number,
): Generator<void, RoadNavState, void> {
  const nodes = new Map<string, RoadNode>();
  const obstacles: Obstacle[] = [];
  const obstacleGrid = new Map<string, number[]>();
  for (const building of buildings) {
    if (building.footprint.length >= 4) {
      let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
      for (const [x, z] of building.footprint) { minX = Math.min(minX, x); minZ = Math.min(minZ, z); maxX = Math.max(maxX, x); maxZ = Math.max(maxZ, z); }
      const index = obstacles.push({ footprint: building.footprint, minX, minZ, maxX, maxZ }) - 1;
      for (let gx = Math.floor(minX / obstacleCellM); gx <= Math.floor(maxX / obstacleCellM); gx++) {
        for (let gz = Math.floor(minZ / obstacleCellM); gz <= Math.floor(maxZ / obstacleCellM); gz++) {
          const key = `${gx},${gz}`;
          const list = obstacleGrid.get(key);
          if (list) list.push(index); else obstacleGrid.set(key, [index]);
          yield;
        }
      }
    }
    yield;
  }
  const keyOf = (x: number, z: number) => `${Math.round(x / 2)}:${Math.round(z / 2)}`;
  const ensure = (x: number, z: number) => {
    const key = keyOf(x, z);
    if (!nodes.has(key)) nodes.set(key, { point: [x, z], neighbors: new Set() });
    return key;
  };
  for (const road of roads) {
    if (!/motorway|trunk|construction|steps/i.test(road.kind)) {
      for (let i = 1; i < road.points.length; i++) {
        const p = road.points[i - 1]!;
        const q = road.points[i]!;
        const dx = q[0] - p[0], dz = q[1] - p[1];
        const length = Math.hypot(dx, dz);
        if (length >= 1.5) {
          const sidewalk = /footway|pedestrian|path|living_street/i.test(road.kind) ? 0 : 2.2;
          const ox = sidewalk ? -dz / length * sidewalk : 0;
          const oz = sidewalk ? dx / length * sidewalk : 0;
          const steps = Math.max(1, Math.ceil(length / 30));
          for (let step = 0; step < steps; step++) {
            const t0 = step / steps, t1 = (step + 1) / steps;
            const ap: [number, number] = [p[0] + dx * t0 + ox, p[1] + dz * t0 + oz];
            const bp: [number, number] = [p[0] + dx * t1 + ox, p[1] + dz * t1 + oz];
            // `roads` is already bounded by the streamed detail-cell set.
            // A second hard radius here disconnected otherwise loaded roads
            // and capped every route at ~1.28 km from the player.
            if (!blocksSegmentInGrid(ap, bp, obstacles, obstacleGrid, obstacleCellM)) {
              const a = ensure(ap[0], ap[1]);
              const b = ensure(bp[0], bp[1]);
              if (a !== b) { nodes.get(a)!.neighbors.add(b); nodes.get(b)!.neighbors.add(a); }
            }
            yield;
          }
        } else yield;
      }
    } else yield;
  }
  for (const crossing of fixtures) {
    if (crossing.kind === "crossing") {
      const [x, z] = crossing.position;
      const nearby: { key: string; node: RoadNode; d: number }[] = [];
      const gx = Math.round(x / 2), gz = Math.round(z / 2);
      for (let ox = -5; ox <= 5; ox++) for (let oz = -5; oz <= 5; oz++) {
        const key = `${gx + ox}:${gz + oz}`;
        const node = nodes.get(key);
        if (node) {
          const d = Math.hypot(node.point[0] - x, node.point[1] - z);
          if (d <= 9) nearby.push({ key, node, d });
        }
        yield;
      }
      nearby.sort((a, b) => a.d - b.d);
      nearby.length = Math.min(nearby.length, 6);
      if (nearby.length >= 2) {
        const crossKey = ensure(x, z);
        for (const { key, node } of nearby) {
          if (!blocksSegmentInGrid([x, z], node.point, obstacles, obstacleGrid, obstacleCellM)) {
            nodes.get(crossKey)!.neighbors.add(key);
            node.neighbors.add(crossKey);
          }
          yield;
        }
      }
    }
    yield;
  }
  return { nodes, obstacles, obstacleGrid };
}

/** Lightweight walk graph built from the currently streamed OSM road cell. */
export class RoadNavGraph {
  constructor(private readonly frameCallbacks: WorldFrameCallbacks = browserFrameCallbacks) {}
  private nodes = new Map<string, RoadNode>();
  private obstacles: Obstacle[] = [];
  private obstacleGrid = new Map<string, number[]>();
  private readonly obstacleCellM = 48;
  private rebuildGeneration = 0;
  private rebuildRaf = 0;
  private rebuildMaxBatchMs = 0;

  setRoads(roads: readonly SliceRoad[], focus: Vec3Like, buildings: readonly SliceBuilding[] = [], fixtures: readonly SliceFixture[] = []): void {
    this.rebuildGeneration++;
    if (this.rebuildRaf) this.frameCallbacks.cancel(this.rebuildRaf);
    const work = buildRoadNavState(roads, focus, buildings, fixtures, this.obstacleCellM);
    let result = work.next();
    while (!result.done) result = work.next();
    this.commit(result.value);
  }

  /** Rebuild streamed city navigation in short slices, keeping the old graph usable meanwhile. */
  setRoadsProgressive(roads: readonly SliceRoad[], focus: Vec3Like, buildings: readonly SliceBuilding[] = [], fixtures: readonly SliceFixture[] = []): void {
    const generation = ++this.rebuildGeneration;
    if (this.rebuildRaf) this.frameCallbacks.cancel(this.rebuildRaf);
    const work = buildRoadNavState(roads, focus, buildings, fixtures, this.obstacleCellM);
    this.rebuildMaxBatchMs = 0;
    const finish = (state: RoadNavState) => {
      if (generation !== this.rebuildGeneration) return;
      this.rebuildRaf = 0;
      this.commit(state);
    };
    const buildBatch = () => {
      this.rebuildRaf = 0;
      if (generation !== this.rebuildGeneration) return;
      const started = performance.now();
      let result = work.next();
      while (!result.done && performance.now() - started < 3) result = work.next();
      this.rebuildMaxBatchMs = Math.max(this.rebuildMaxBatchMs, performance.now() - started);
      if (result.done) finish(result.value);
      else this.rebuildRaf = this.frameCallbacks.request(buildBatch);
    };
    if (typeof requestAnimationFrame === "function") this.rebuildRaf = this.frameCallbacks.request(buildBatch);
    else {
      let result = work.next();
      while (!result.done) result = work.next();
      finish(result.value);
    }
  }

  get maxRebuildBatchMs(): number { return this.rebuildMaxBatchMs; }

  dispose(): void {
    this.rebuildGeneration++;
    if (this.rebuildRaf) this.frameCallbacks.cancel(this.rebuildRaf);
    this.rebuildRaf = 0;
    this.nodes.clear();
    this.obstacles = [];
    this.obstacleGrid.clear();
  }

  private commit(state: RoadNavState): void {
    this.nodes = state.nodes;
    this.obstacles = state.obstacles;
    this.obstacleGrid = state.obstacleGrid;
  }

  /** True when a pedestrian edge enters or crosses a mapped building wall. */
  blocksSegment(a: [number, number], b: [number, number]): boolean {
    return blocksSegmentInGrid(a, b, this.obstacles, this.obstacleGrid, this.obstacleCellM);
  }

  randomPointNear(x: number, z: number, radius: number): [number, number] | null {
    const candidates: [number, number][] = [];
    const limit2 = radius * radius;
    for (const node of this.nodes.values()) {
      if (node.neighbors.size === 0) continue;
      const dx = node.point[0] - x, dz = node.point[1] - z;
      if (dx * dx + dz * dz <= limit2) candidates.push(node.point);
    }
    return candidates.length ? candidates[Math.floor(Math.random() * candidates.length)]! : null;
  }

  findPath(from: [number, number], to: [number, number]): [number, number][] {
    const nearest = (point: [number, number]) => {
      let found: string | null = null, best = 22 * 22;
      for (const [key, node] of this.nodes) {
        const d = (node.point[0] - point[0]) ** 2 + (node.point[1] - point[1]) ** 2;
        if (d < best) { best = d; found = key; }
      }
      return found;
    };
    const start = nearest(from), goal = nearest(to);
    if (!start || !goal) return [];
    const heuristic = (key: string) => {
      const point = this.nodes.get(key)!.point;
      const target = this.nodes.get(goal)!.point;
      return Math.hypot(point[0] - target[0], point[1] - target[1]);
    };
    // Road segments can vary in length at clipped tile edges. A* minimizes
    // actual metres, so it prefers a direct, walkable route over a path that
    // merely crosses fewer graph vertices.
    const previous = new Map<string, string | null>([[start, null]]);
    const distance = new Map<string, number>([[start, 0]]);
    const closed = new Set<string>();
    const queue: RouteQueueItem[] = [];
    pushRouteQueue(queue, { key: start, score: 0, priority: heuristic(start) });
    while (queue.length) {
      const entry = popRouteQueue(queue)!;
      const current = entry.key;
      if (closed.has(current) || entry.score !== distance.get(current)) continue;
      closed.add(current);
      if (current === goal) break;
      for (const neighbor of this.nodes.get(current)?.neighbors ?? []) {
        if (closed.has(neighbor)) continue;
        const a = this.nodes.get(current)!.point, b = this.nodes.get(neighbor)!.point;
        const nextDistance = entry.score + Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (nextDistance >= (distance.get(neighbor) ?? Infinity)) continue;
        distance.set(neighbor, nextDistance);
        previous.set(neighbor, current);
        pushRouteQueue(queue, { key: neighbor, score: nextDistance, priority: nextDistance + heuristic(neighbor) });
      }
    }
    if (!previous.has(goal) || !closed.has(goal)) return [];
    const path: [number, number][] = [];
    for (let key: string | null = goal; key; key = previous.get(key) ?? null) path.push(this.nodes.get(key)!.point);
    return path.reverse();
  }

  get size(): number { return this.nodes.size; }
}
