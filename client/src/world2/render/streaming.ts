import { browserFrameCallbacks, type WorldFrameCallbacks } from "./worldFrameQueue";
// Bay Area Life 2.0 — renderer: meter-based chunk streamer (32 m chunks).
//
// Semantics copied from the 10g ChunkManager (`client/src/chunks.ts`):
//   * Data/mesh split — `chunkContent(city, key)` is PURE building data
//     (footprints clipped to the tile rect); road tiles are indexed from
//     their mapped polylines by `roadKeysForCity`. Builders turn those data
//     layers into THREE objects without loading whole-city road geometry.
//   * Load nearest-first, FULL / SIMPLE tiers with exactly 1-chunk
//     hysteresis on the keep radius (standing on a boundary must not flip
//     a chunk every frame).
//   * Per-frame 8 ms budget (`processQueue` stops when the budget is spent;
//     a single dense build may exceed it on its own — the loop just stops
//     after it instead of starting another, same as 10g).
//   * Ownership-based dispose: per-chunk geometries and owned road
//     materials/textures are freed; shared building materials are NEVER
//     disposed. The memory ledger
//     (`geometryMB` / `unreferencedMB`) must keep `unreferencedMB` at 0 —
//     any non-zero value is a leak.
//   * A monotonic `buildId` per record guards against stale builds: a
//     result is only added to the scene when its record still exists with
//     the same buildId.
//
// Radii for 32 m chunks:
//   * Street fog far is 88 m. A player at a chunk corner still sees loaded
//     full-detail city through the fog boundary: (FULL_R + 1) * CHUNK = 96 m.
//   * FULL_KEEP_R = FULL_R + 1, SIMPLE_R = FULL_KEEP_R + 1, and
//     SIMPLE_KEEP_R = SIMPLE_R + 1 preserve one-chunk hysteresis. The wider
//     detail ring lets the skyline read beyond the immediate block,
//     exactly like 10g's distance-3 ring at 16 m chunks.
//   * Asserted in the constructor, same as chunks.ts:1299.
//
// WORKER DECISION — synchronous builds, no Vite worker (documented choice):
//   * 10g needed a worker because its payloads are big merged city geometry
//     built from a whole-city landmark factory. Here `buildChunk` is
//     caller-supplied and may return arbitrary THREE.Groups, which are not
//     serializable payloads — a worker cannot host it without a payload
//     protocol the slice does not have yet.
//   * A chunk now builds both nearby building geometry and road surfaces;
//     measure full chunk generation before deciding on worker conversion.
//   * Trigger to add a worker: median chunk build > 8 ms, or a visible hitch
//     on boundary crossings. Then port the 10g pattern —
//     `chunk.worker.ts` builds a serializable payload from the pure
//     `chunkContent` step, the main thread materializes it inside the
//     budget — the data/mesh split in this file is already shaped for it.
//   * Street mode shows only chunks near the focus; map mode loads all
//     content chunks. NOTE for map mode: `loadAll()` is correct but costs
//     ~5 draw calls per content chunk; for the 500 m slice the harness
//     should prefer one merged `buildBuildings(city, materials)` group
//     (~8 draw calls for every building) and only use the streamer for
//     street mode. Both paths are valid; the streamer does not care.
//
// Chunk assignment: a building belongs to EVERY chunk its footprint bbox
// intersects, and its footprint is clipped to the chunk rect (see
// `clipBuildingToRect` in buildings.ts) — so a 200 m podium renders as
// continuous walls across chunks, with no gap and no duplicate geometry.
// Door / balcony / roof props are built only in the chunk holding their
// anchor point (`propRect`), so they are never duplicated.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  clipBuildingToRect,
  footprintBBox,
  type BBox,
  type SliceBuilding,
  type SliceCity,
} from "./buildings";
import { clipPolylineToRect, roadWidth, sidewalkWidth, sliceRenderBounds } from "./roads";
import type { SliceRoad } from "../cityData";

/** Render chunk edge, in meters. */
export const CHUNK = 32;
/** Full-detail ring: enter at FULL_R, stay until FULL_KEEP_R (Chebyshev chunk distance). */
export const FULL_R = 2;
export const FULL_KEEP_R = 3;
/** Simple (silhouette) ring: enter at SIMPLE_R, stay until SIMPLE_KEEP_R. */
// Reach past the 100 m street audit even at the edge of a 32 m chunk.
export const SIMPLE_R = 4;
export const SIMPLE_KEEP_R = SIMPLE_R + 1;
/** Street fog far end (m). Hard invariant: inside the full-detail ring. */
export const STREET_FOG_FAR = 88;
/** Per-frame time budget for chunk work (10g `frameBudgetMs`). */
export const FRAME_BUDGET_MS = 8;
/** Desktop geometry budget for the ledger (10g `CHUNK_MEMORY_BUDGETS`). */
export const GEOMETRY_BUDGET_MB = 256;

export const chunkKeyOf = (x: number, z: number): string =>
  `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
export const chunkKeyOfCell = (cx: number, cz: number): string => `${cx},${cz}`;
export function chunkRectOf(key: string): BBox {
  const [cx, cz] = key.split(",").map(Number);
  const x = cx ?? 0;
  const z = cz ?? 0;
  return { minX: x * CHUNK, minZ: z * CHUNK, maxX: (x + 1) * CHUNK, maxZ: (z + 1) * CHUNK };
}
export function chunkKeysForBBox(bb: BBox): string[] {
  const keys: string[] = [];
  const cx0 = Math.floor(bb.minX / CHUNK);
  const cx1 = Math.floor(bb.maxX / CHUNK);
  const cz0 = Math.floor(bb.minZ / CHUNK);
  const cz1 = Math.floor(bb.maxZ / CHUNK);
  for (let cx = cx0; cx <= cx1; cx++) {
    for (let cz = cz0; cz <= cz1; cz++) keys.push(chunkKeyOfCell(cx, cz));
  }
  return keys;
}

/**
 * All content chunks: chunks where at least one building's CLIPPED
 * footprint has area (>= 0.5 m^2 — the same threshold `clipBuildingToRect`
 * uses). Derived from the actual clip, not just the bbox, so a chunk that
 * only touches a bbox corner with a sub-0.5 m^2 sliver is NOT a content
 * chunk — content keys and `chunkContent` can never disagree.
 */
export function contentKeysForCity(city: SliceCity): string[] {
  const set = new Set<string>();
  for (const b of city.buildings) {
    if (b.footprint.length < 3) continue;
    for (const k of chunkKeysForBBox(footprintBBox(b.footprint))) {
      if (clipBuildingToRect(b, chunkRectOf(k))) set.add(k);
    }
  }
  return [...set].sort();
}

const roadChunkIndexes = new WeakMap<SliceCity, Map<string, Set<SliceRoad>>>();

function* buildRoadChunkIndex(city: SliceCity): Generator<void, Map<string, Set<SliceRoad>>> {
  const previous = roadChunkIndexes.get(city);
  if (previous) return previous;
  const index = new Map<string, Set<SliceRoad>>();
  const worldBounds = sliceRenderBounds(city);
  for (const road of city.roads) {
    const margin = Math.max(12, roadWidth(road.kind, road.widthM) / 2 + sidewalkWidth(road.kind) + 0.5);
    for (let i = 0; i + 1 < road.points.length; i++) {
      for (const run of clipPolylineToRect([road.points[i]!, road.points[i + 1]!], worldBounds)) {
        const a = run[0]!;
        const b = run[run.length - 1]!;
        const keys = chunkKeysForBBox({
          minX: Math.min(a[0], b[0]) - margin,
          maxX: Math.max(a[0], b[0]) + margin,
          minZ: Math.min(a[1], b[1]) - margin,
          maxZ: Math.max(a[1], b[1]) + margin,
        });
        for (const key of keys) {
          let list = index.get(key);
          if (!list) { list = new Set(); index.set(key, list); }
          list.add(road);
        }
      }
      yield;
    }
  }
  roadChunkIndexes.set(city, index);
  return index;
}

export function* prepareRoadChunkIndex(city: SliceCity): Generator<void, void> {
  yield* buildRoadChunkIndex(city);
}

function roadChunkIndex(city: SliceCity): Map<string, Set<SliceRoad>> {
  const work = buildRoadChunkIndex(city);
  let result = work.next();
  while (!result.done) result = work.next();
  return result.value;
}

export function roadKeysForCity(city: SliceCity): string[] {
  return [...roadChunkIndex(city).keys()].sort();
}

export function cityRoadsForChunk(city: SliceCity, key: string): SliceCity {
  const roads = [...(roadChunkIndex(city).get(key) ?? [])];
  return { ...city, roads };
}

export function sameChunkRoads(previous: SliceCity, next: SliceCity, key: string): boolean {
  const before = roadChunkIndex(previous).get(key);
  const after = roadChunkIndex(next).get(key);
  if ((before?.size ?? 0) !== (after?.size ?? 0)) return false;
  return !before || [...before].every((road) => after?.has(road));
}

export interface ChunkBuilding {
  building: SliceBuilding;
  /** Footprint clipped to the chunk rect (== the original when fully inside). */
  footprint: [number, number][];
}

/** Snapshot index; recreate after city edits. Stores data only, no GPU objects. */
export function* createChunkContentIndexSteps(
  city: SliceCity,
  index: Map<string, { buildings: ChunkBuilding[] }> = new Map(),
): Generator<void, Map<string, { buildings: ChunkBuilding[] }>, void> {
  for (const building of city.buildings) {
    if (building.footprint.length >= 3) {
      for (const key of chunkKeysForBBox(footprintBBox(building.footprint))) {
        const clipped = clipBuildingToRect(building, chunkRectOf(key));
        if (!clipped) continue;
        let content = index.get(key);
        if (!content) { content = { buildings: [] }; index.set(key, content); }
        content.buildings.push({ building, footprint: clipped.footprint });
      }
    }
    // A caller can yield to the browser between buildings. Keep one building
    // as the smallest unit so very large city indexes do not monopolize a frame.
    yield;
  }
  return index;
}

export function createChunkContentIndex(city: SliceCity): Map<string, { buildings: ChunkBuilding[] }> {
  const work = createChunkContentIndexSteps(city);
  let result = work.next();
  while (!result.done) result = work.next();
  return result.value;
}

/** PURE data step: which buildings (clipped) belong to one chunk. No THREE. */
export function chunkContent(city: SliceCity, key: string): { buildings: ChunkBuilding[] } {
  const rect = chunkRectOf(key);
  const buildings: ChunkBuilding[] = [];
  for (const b of city.buildings) {
    if (b.footprint.length < 3) continue;
    const clipped = clipBuildingToRect(b, rect);
    if (clipped) buildings.push({ building: b, footprint: clipped.footprint });
  }
  return { buildings };
}

/* ---- memory ledger (10g ChunkLedger semantics) ---- */

/** GPU-side geometry bytes held by a group (attributes + instance buffers). */
export function groupGeometryBytes(
  group: THREE.Group,
  sharedGeos?: ReadonlySet<THREE.BufferGeometry>,
): number {
  let n = 0;
  group.traverse((o) => {
    if ((o as THREE.Sprite).isSprite) return;
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    if (sharedGeos?.has(m.geometry)) return; // counted once, not per chunk
    const g = m.geometry;
    for (const name of Object.keys(g.attributes)) n += g.attributes[name]!.array.byteLength;
    if (g.index) n += g.index.array.byteLength;
    const im = m as THREE.InstancedMesh;
    if (im.isInstancedMesh) {
      n += im.instanceMatrix.array.byteLength;
      if (im.instanceColor) n += im.instanceColor.array.byteLength;
    }
  });
  return n;
}

/** Every chunk's geometry bytes, accounted at build and released at unload. */
export class ChunkLedger {
  private bytes = new Map<string, number>();
  track(key: string, n: number): void {
    this.bytes.set(key, n);
  }
  release(key: string): void {
    this.bytes.delete(key);
  }
  clear(): void {
    this.bytes.clear();
  }
  stats(heldKeys: ReadonlySet<string>): { chunks: number; geometryMB: number; unreferencedMB: number } {
    let total = 0;
    let unref = 0;
    for (const [k, n] of this.bytes) {
      total += n;
      if (!heldKeys.has(k)) unref += n;
    }
    return { chunks: this.bytes.size, geometryMB: total / 1048576, unreferencedMB: unref / 1048576 };
  }
}

/* ---- streamer ---- */

export type ChunkState = "queued" | "generating" | "ready";
export type ChunkDetail = "full" | "simple";
export interface ChunkRecord {
  key: string;
  cx: number;
  cz: number;
  state: ChunkState;
  detail: ChunkDetail;
  buildId: number;
  group: THREE.Group | null;
  simpleGroup: THREE.Group | null;
}

export type BuildChunkFn = (key: string, content: { buildings: ChunkBuilding[] }, city: SliceCity) => THREE.Group;
export type BuildSimpleFn = (key: string, city: SliceCity) => THREE.Group | null;
export type ChunkBuildStep = () => THREE.Group | Generator<void, THREE.Group>;

export interface ChunkStreamerOpts {
  frameCallbacks?: WorldFrameCallbacks;
  prepareCitySteps?: (city: SliceCity) => Generator<void, void>;
  sameChunkRoads?: (previous: SliceCity, next: SliceCity, key: string) => boolean;
  /** Per-frame budget in ms (default 8). */
  frameBudgetMs?: number;
  /** Optional resumable full-detail work; each step owns the group it returns. */
  buildChunkSteps?: (key: string, content: { buildings: ChunkBuilding[] }, city: SliceCity) => ChunkBuildStep[];
  /** Extra simple-tier scenery (merged building silhouettes are always added). */
  buildSimpleChunk?: BuildSimpleFn;
  /** Use the same exterior mesh generator at both levels of detail. */
  buildSimpleBuildings?: BuildChunkFn;
  buildSimpleSteps?: (key: string, content: { buildings: ChunkBuilding[] }, city: SliceCity) => ChunkBuildStep[];
  buildFacadeSteps?: (key: string, content: { buildings: ChunkBuilding[] }, city: SliceCity) => Generator<void, THREE.Group>;
  /** Additional world layers that have their own chunk builder, such as roads. */
  additionalContentKeys?: string[];
  /** Recomputed when streamed city cells change. */
  additionalContentKeysForCity?: (city: SliceCity) => string[];
  /** Geometries shared across chunks (never disposed, never ledger-counted). */
  sharedGeometries?: ReadonlySet<THREE.BufferGeometry>;
}

export interface ChunkStreamer {
  readonly mode: "street" | "map";
  readonly needsStreetSurface: boolean;
  readonly coverageRevision: number;
  /** Suspend updates and hide resident meshes without discarding the cache. */
  setActive(active: boolean): void;
  /** Toggle outer simple-tier silhouette chunks (suppressed when Pro Blocks cover the area). */
  setSimpleVisible?(visible: boolean): void;
  setMode(mode: "street" | "map"): void;
  /** Street-mode sync at the focus; also runs the frame budget. */
  update(focus: { x: number; z: number }, workBudgetMs?: number): number;
  /** Build one chunk synchronously now (first paint must never be empty). */
  buildNow(key: string): boolean;
  /** Unload + re-sync the given chunks (city data changed under them). */
  refreshKeys(keys: string[]): void;
  /** Replace the current local data set and rebuild its resident chunks. */
  setCityData(city: SliceCity): void;
  hasVisibleBuildingAt(id: string, x: number, z: number, anyChunk?: boolean): boolean;
  visitVisibleChunks(visit: (x: number, z: number, buildings: boolean, roads: boolean) => void): void;
  stats(): { loaded: number; simple: number; queued: number; inFlight: number; pending: number; total: number; maxChunkStepMs: number; maxChunkStepIndex: number };
  ledgerStats(): { chunks: number; geometryMB: number; unreferencedMB: number; budgetMB: number };
  dispose(): void;
}

export function createChunkStreamer(
  scene: THREE.Scene,
  initialCity: SliceCity,
  buildChunk: BuildChunkFn,
  opts: ChunkStreamerOpts = {},
): ChunkStreamer {
  // Hard invariant (10g, chunks.ts:1299): the street fog far end must stay
  // inside the full-detail ring, or chunk pop-in shows past the fog.
  console.assert(
    STREET_FOG_FAR <= (FULL_R + 1) * CHUNK,
    "[world2/streaming] street fog far exceeds full-detail ring — raise FULL_R",
  );

  const frameCallbacks = opts.frameCallbacks ?? browserFrameCallbacks;
  const frameBudgetMs = opts.frameBudgetMs ?? FRAME_BUDGET_MS;
  let city = initialCity;
  const extraKeys = () => [...(opts.additionalContentKeys ?? []), ...(opts.additionalContentKeysForCity?.(city) ?? [])];
  let contentIndex = createChunkContentIndex(city);
  let contentKeys = [...new Set([...contentIndex.keys(), ...extraKeys()])].sort();
  let contentSet = new Set(contentKeys);
  const records = new Map<string, ChunkRecord>();
  const queue: string[] = [];
  const partials = new Map<string, {
    steps: ChunkBuildStep[];
    next: number;
    activeStep?: Generator<void, THREE.Group>;
    previewRoad?: THREE.Group;
    group: THREE.Group;
    buildId: number;
    hasFacadePlaceholder: boolean;
  }>();
  const ledger = new ChunkLedger();
  let nextBuildId = 1;
  let mode: "street" | "map" = "street";
  let lastFocus = { x: 0, z: 0 };
  let disposed = false;
  let active = true;
  let simpleVisible = true;
  let coverageRevision = 0;
  let cityIndexBuildRaf = 0;
  let cityIndexBuildGeneration = 0;
  let cityIndexBuilding = false;
  let cityIndexBuildStartedAt = 0;
  let maxChunkStepMs = 0;
  let maxChunkStepIndex = -1;
  let firstStreetSync = true;
  let bootstrapChunkKey: string | null = null;
  let cityIndexBuildElapsedMs = 0;
  let cityIndexBuildMaxBatchMs = 0;
  let streetCellX = NaN;
  let streetCellZ = NaN;

  // Default silhouette material: one shared matte material for every
  // simple-tier chunk (owned by the streamer, never disposed per chunk).
  const silhouetteMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.9,
    flatShading: true,
  });

  function newRecord(key: string): ChunkRecord {
    const [cx, cz] = key.split(",").map(Number);
    return {
      key,
      cx: cx ?? 0,
      cz: cz ?? 0,
      state: "queued",
      detail: "full",
      buildId: nextBuildId++,
      group: null,
      simpleGroup: null,
    };
  }

  function disposeGroup(group: THREE.Group | null): void {
    if (!group) return;
    const ownedMaterials = new Set<THREE.Material>();
    group.traverse((o) => {
      if ((o as THREE.Sprite).isSprite) return;
      const listed = (o.userData as { ownedMaterials?: unknown }).ownedMaterials;
      if (Array.isArray(listed)) for (const material of listed) if (material instanceof THREE.Material) ownedMaterials.add(material);
      if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry && !opts.sharedGeometries?.has(m.geometry)) {
        m.geometry.dispose();
      }
    });
    for (const material of ownedMaterials) {
      const textured = material as THREE.MeshStandardMaterial;
      if (!textured.map?.userData.roadSurfaceShared) textured.map?.dispose();
      material.dispose();
    }
    group.removeFromParent();
  }

  function cancelPartial(key: string): void {
    const partial = partials.get(key);
    if (partial) disposeGroup(partial.group);
    partials.delete(key);
  }

  function unloadRecord(rec: ChunkRecord): void {
    if (rec.group || rec.simpleGroup) coverageRevision++;
    cancelPartial(rec.key);
    disposeGroup(rec.group);
    disposeGroup(rec.simpleGroup);
    rec.group = null;
    rec.simpleGroup = null;
    ledger.release(rec.key);
    const qi = queue.indexOf(rec.key);
    if (qi >= 0) queue.splice(qi, 1);
    records.delete(rec.key);
  }

  /** Default simple tier: merged low-poly masses that keep each OSM footprint. */
  function buildDefaultSimple(key: string): THREE.Group | null {
    const content = contentIndex.get(key) ?? { buildings: [] };
    if (content.buildings.length === 0) return null;
    const geos: THREE.BufferGeometry[] = [];
    for (const { building, footprint } of content.buildings) {
      const points = footprint.length > 1 && footprint[0]![0] === footprint[footprint.length - 1]![0] && footprint[0]![1] === footprint[footprint.length - 1]![1]
        ? footprint.slice(0, -1)
        : footprint;
      if (points.length < 3) continue;
      const bb = footprintBBox(points);
      const cx = (bb.minX + bb.maxX) / 2;
      const cz = (bb.minZ + bb.maxZ) / 2;
      const h = Math.max(3, building.height);
      const shape = new THREE.Shape();
      shape.moveTo(points[0]![0] - cx, -(points[0]![1] - cz));
      for (let i = 1; i < points.length; i++) shape.lineTo(points[i]![0] - cx, -(points[i]![1] - cz));
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, steps: 1 });
      geo.rotateX(-Math.PI / 2);
      geo.translate(cx, 0, cz);
      const n = geo.attributes.position!.count;
      const arr = new Float32Array(n * 3);
      // Use a subdued version of the mapped facade palette for distant
      // silhouettes. A single pale grey made every far block look white and
      // unrelated to the detailed buildings that replace it up close.
      const material = (building.material ?? "").toLowerCase().replace(/[ -]/g, "_");
      const base = material === "glass" || material === "curtain_wall"
        ? 0x668492
        : material === "brick" ? 0x98705d
          : material === "stone" ? 0x9b9384
            : material === "wood" ? 0x88775f
              : building.kind === "office" ? 0x7b8990
                : building.kind === "commercial" ? 0x95816b
                  : building.kind === "residential" ? 0x968f80
                    : building.kind === "public" ? 0x9a9585
                      : 0x858985;
      let hash = 2166136261;
      for (let i = 0; i < building.id.length; i++) hash = Math.imul(hash ^ building.id.charCodeAt(i), 16777619);
      const variation = 0.94 + ((hash >>> 0) % 13) / 100;
      const c = new THREE.Color(base).multiplyScalar(variation);
      for (let i = 0; i < n; i++) {
        arr[i * 3] = c.r;
        arr[i * 3 + 1] = c.g;
        arr[i * 3 + 2] = c.b;
      }
      geo.setAttribute("color", new THREE.BufferAttribute(arr, 3));
      geos.push(geo.index ? geo.toNonIndexed() : geo);
    }
    const merged = mergeGeometries(geos, false);
    if (!merged) return null;
    const group = new THREE.Group();
    group.userData.kind = "world2-building-silhouette";
    const mesh = new THREE.Mesh(merged, silhouetteMat);
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    return group;
  }

  function buildSimpleFacade(key: string): THREE.Group | null {
    const content = contentIndex.get(key) ?? { buildings: [] };
    return opts.buildSimpleBuildings
      ? content.buildings.length ? opts.buildSimpleBuildings(key, content, city) : null
      : buildDefaultSimple(key);
  }

  function buildSimpleGroup(key: string): THREE.Group | null {
    const buildings = buildSimpleFacade(key);
    const scenery = opts.buildSimpleChunk?.(key, city) ?? null;
    if (scenery && scenery.userData.coverageRoads === undefined) scenery.userData.coverageRoads = scenery.children.length > 0;
    if (!buildings) return scenery;
    if (!scenery) return buildings;
    const combined = new THREE.Group();
    combined.userData.coverageRoads = scenery.userData.coverageRoads;
    combined.add(buildings, scenery);
    return combined;
  }

  function buildSimpleRecord(key: string): void {
    if (records.has(key)) return;
    const rec = newRecord(key);
    rec.detail = "simple";
    records.set(key, rec);
    queue.push(key);
  }

  function downgradeRecord(rec: ChunkRecord): void {
    cancelPartial(rec.key);
    // Keep the full mesh visible until its replacement receives frame time.
    rec.detail = "simple";
    rec.state = "queued";
    rec.buildId = nextBuildId++;
    if (!queue.includes(rec.key)) queue.push(rec.key);
  }

  function upgradeRecord(rec: ChunkRecord): void {
    cancelPartial(rec.key);
    // Simple -> full: keep the silhouette as a placeholder until the full
    // build lands (the build is synchronous, so this is the same tick —
    // the placeholder only matters if the queue is budget-starved).
    rec.detail = "full";
    rec.buildId = nextBuildId++;
    rec.state = "queued";
    if (!queue.includes(rec.key)) queue.push(rec.key);
  }

  function buildRecord(rec: ChunkRecord): boolean {
    cancelPartial(rec.key);
    const qi = queue.indexOf(rec.key);
    if (qi >= 0) queue.splice(qi, 1);
    rec.state = "generating";
    const buildId = rec.buildId;
    const detail = rec.detail;
    const group = detail === "simple" ? buildSimpleGroup(rec.key) : buildChunk(rec.key, contentIndex.get(rec.key) ?? { buildings: [] }, city);
    // buildId guard: the record may have been unloaded while queued (mode
    // switch, refreshKeys) — a stale build is dropped, never added.
    const live = records.get(rec.key);
    if (!live || live.buildId !== buildId) {
      disposeGroup(group);
      return false;
    }
    disposeGroup(live.group);
    disposeGroup(live.simpleGroup);
    live.group = detail === "full" ? group : null;
    live.simpleGroup = detail === "simple" ? group : null;
    coverageRevision++;
    live.detail = detail;
    live.state = "ready";
    if (group) scene.add(group);
    ledger.track(rec.key, group ? groupGeometryBytes(group, opts.sharedGeometries) : 0);
    return true;
  }

  function cheb(key: string, pcx: number, pcz: number): number {
    const [cx, cz] = key.split(",").map(Number);
    return Math.max(Math.abs((cx ?? 0) - pcx), Math.abs((cz ?? 0) - pcz));
  }

  function dist2(key: string, px: number, pz: number): number {
    const [cx, cz] = key.split(",").map(Number);
    const mx = ((cx ?? 0) + 0.5) * CHUNK;
    const mz = ((cz ?? 0) + 0.5) * CHUNK;
    const dx = mx - px;
    const dz = mz - pz;
    return dx * dx + dz * dz;
  }

  function syncStreet(px: number, pz: number): void {
    const pcx = Math.floor(px / CHUNK);
    const pcz = Math.floor(pz / CHUNK);
    if (firstStreetSync && (opts.buildSimpleBuildings || opts.buildFacadeSteps) && opts.buildChunkSteps) {
      bootstrapChunkKey = `${pcx},${pcz}`;
    }
    streetCellX = pcx;
    streetCellZ = pcz;
    const d = (key: string) => cheb(key, pcx, pcz);
    for (const rec of [...records.values()]) {
      const dist = d(rec.key);
      if (rec.state === "ready" && rec.detail === "full") {
        if (dist > FULL_KEEP_R) {
          if (dist <= SIMPLE_KEEP_R) downgradeRecord(rec);
          else unloadRecord(rec);
        }
      } else if (rec.state === "ready" && rec.detail === "simple") {
        if (dist <= FULL_R) upgradeRecord(rec);
        else if (dist > SIMPLE_KEEP_R) unloadRecord(rec);
      }
      else if (rec.state === "queued") {
        if (dist > SIMPLE_KEEP_R) unloadRecord(rec);
        else if (dist <= FULL_R && rec.detail === "simple") upgradeRecord(rec);
        else if (dist > FULL_KEEP_R && rec.detail === "full") downgradeRecord(rec);
      }
    }
    // The active ring has a fixed size, independent of the city's extent.
    for (let cx = pcx - SIMPLE_R; cx <= pcx + SIMPLE_R; cx++) {
      for (let cz = pcz - SIMPLE_R; cz <= pcz + SIMPLE_R; cz++) {
        const key = `${cx},${cz}`;
        if (!contentSet.has(key) || records.has(key)) continue;
        if (Math.max(Math.abs(cx - pcx), Math.abs(cz - pcz)) <= FULL_R) {
          const record = newRecord(key);
          // Paint the spawn chunk with its lightweight facade first. The
          // normal full-detail upgrade then runs through layered frame-budgeted
          // steps, avoiding one expensive road/building batch on the first RAF.
          if (key === bootstrapChunkKey) record.detail = "simple";
          records.set(key, record);
          queue.push(key);
        } else {
          buildSimpleRecord(key);
        }
      }
    }
    queue.sort((a, b) => {
      const tier = Number(records.get(a)?.detail === "simple") - Number(records.get(b)?.detail === "simple");
      // An empty silhouette at the edge is more visible than a nearby
      // chunk that is already covered by its temporary facade.
      const empty = Number(Boolean(records.get(a)?.group || records.get(a)?.simpleGroup)) -
        Number(Boolean(records.get(b)?.group || records.get(b)?.simpleGroup));
      // Do not let the outer preload ring delay replacement of nearby
      // surfaces after a tile change. Sort by distance within each band.
      const ahead = Number(d(a) > 3) - Number(d(b) > 3);
      return ahead || empty || dist2(a, px, pz) - dist2(b, px, pz) || tier;
    });
    firstStreetSync = false;
  }

  function loadAll(): void {
    for (const key of contentKeys) {
      if (records.has(key)) {
        const rec = records.get(key)!;
        if (rec.detail === "simple") upgradeRecord(rec);
        continue;
      }
      records.set(key, newRecord(key));
      queue.push(key);
    }
    queue.sort((a, b) => dist2(a, lastFocus.x, lastFocus.z) - dist2(b, lastFocus.x, lastFocus.z));
  }

  function stepRecord(rec: ChunkRecord, budgetMs: number): void {
    let partial = partials.get(rec.key);
    if (!partial) {
      // Preserve any existing facade while the complete replacement is assembled.
      const content = contentIndex.get(rec.key) ?? { buildings: [] };
      const hasFacadePlaceholder = rec.detail === "full" && content.buildings.length > 0 &&
        Boolean(opts.buildSimpleBuildings || opts.buildFacadeSteps) && !rec.simpleGroup && !rec.group;
      const steps = rec.detail === "simple" ? opts.buildSimpleSteps!(rec.key, content, city)
        : opts.buildChunkSteps!(rec.key, content, city);
      if (hasFacadePlaceholder) {
        steps.unshift(() => opts.buildFacadeSteps?.(rec.key, content, city) ?? buildSimpleFacade(rec.key)!);
      }
      partial = {
        steps, next: 0, group: new THREE.Group(), buildId: rec.buildId, hasFacadePlaceholder,
      };
      partials.set(rec.key, partial);
    }
    const stepIndex = partial.next;
    const stepStartedAt = performance.now();
    const work = partial.activeStep ?? partial.steps[stepIndex]?.();
    let child: THREE.Group | undefined;
    if (work instanceof THREE.Group) child = work;
    else if (work) {
      const deadline = stepStartedAt + Math.max(0.5, budgetMs);
      let result = work.next();
      while (!result.done && performance.now() < deadline) result = work.next();
      if (result.done) {
        child = result.value;
        partial.activeStep = undefined;
      } else {
        partial.activeStep = work;
      }
    }
    const stepElapsedMs = performance.now() - stepStartedAt;
    if (stepElapsedMs > maxChunkStepMs) {
      maxChunkStepMs = stepElapsedMs;
      maxChunkStepIndex = stepIndex;
    }
    if (records.get(rec.key) !== rec || rec.buildId !== partial.buildId) {
      if (child) disposeGroup(child);
      return;
    }
    if (partial.activeStep) {
      queue.push(rec.key);
      return;
    }
    partial.next++;
    if (child) {
      if (partial.hasFacadePlaceholder && stepIndex === 0) {
        rec.simpleGroup = child;
        coverageRevision++;
        scene.add(child);
      } else {
        // Publish asphalt with the provisional facade. Reparent it on
        // completion so there is just one owner, even on cancellation.
        if (mode === "street" && child.userData.coverageRoads && !rec.group &&
            (partial.hasFacadePlaceholder || !rec.simpleGroup) && partial.next < partial.steps.length) {
          if (!rec.simpleGroup) {
            rec.simpleGroup = new THREE.Group();
            rec.simpleGroup.visible = active && simpleVisible;
            scene.add(rec.simpleGroup);
          }
          rec.simpleGroup.add(child);
          partial.previewRoad = child;
          coverageRevision++;
        } else partial.group.add(child);
      }
    }
    ledger.track(rec.key, [rec.group, rec.simpleGroup, partial.group].reduce(
      (bytes, group) => bytes + (group ? groupGeometryBytes(group, opts.sharedGeometries) : 0), 0,
    ));
    if (partial.next < partial.steps.length) {
      queue.push(rec.key);
      return;
    }
    partials.delete(rec.key);
    if (partial.previewRoad) partial.group.add(partial.previewRoad);
    disposeGroup(rec.group);
    disposeGroup(rec.simpleGroup);
    rec.simpleGroup = rec.detail === "simple" ? partial.group : null;
    rec.group = rec.detail === "full" ? partial.group : null;
    coverageRevision++;
    rec.state = "ready";
    partial.group.visible = active && (rec.detail === "full" || simpleVisible);
    scene.add(partial.group);
    ledger.track(rec.key, groupGeometryBytes(partial.group, opts.sharedGeometries));
    if (rec.detail === "simple" && rec.key === bootstrapChunkKey &&
        cheb(rec.key, streetCellX, streetCellZ) <= FULL_R) {
      upgradeRecord(rec);
    }
  }

  function processQueue(budgetMs: number): number {
    const cappedBudget = mode === "street" ? Math.min(budgetMs, 5.5) : budgetMs;
    const t0 = performance.now();
    let done = 0;
    while (queue.length > 0) {
      if (performance.now() - t0 >= cappedBudget) break;
      const key = queue[0]!;
      const rec = records.get(key);
      if (!rec || rec.state !== "queued") {
        queue.shift();
        continue;
      }
      queue.shift();
      if (rec.detail === "full" ? opts.buildChunkSteps : opts.buildSimpleSteps) {
        stepRecord(rec, Math.min(mode === "street" && cheb(key, streetCellX, streetCellZ) <= 2 ? 3.5 : 2, cappedBudget - (performance.now() - t0)));
        // A vacant street cell should not wait an entire queue rotation for
        // its road layer after publishing the temporary facade.
        const part = partials.get(key);
        if (mode === "street" && part && part.next <= Number(part.hasFacadePlaceholder) &&
            cheb(key, streetCellX, streetCellZ) <= 3 && queue.at(-1) === key) {
          queue.pop();
          queue.unshift(key);
        }
        // Yield between layers even if the nominal budget remains: browser
        // input and rendering must get an opportunity before the next layer.
        done++;
        break;
      }
      const buildBootstrapFacade = rec.key === bootstrapChunkKey && rec.detail === "simple";
      const built = buildRecord(rec);
      done++;
      if (buildBootstrapFacade && built) {
        // Keep the facade visible, but defer the full-detail upgrade to the
        // next RAF so the first paint and the first full layer cannot stack.
        rec.detail = "full";
        rec.state = "queued";
        rec.buildId = nextBuildId++;
        queue.push(rec.key);
        break;
      }
      if (performance.now() - t0 >= cappedBudget) break;
    }
    return done;
  }

  function buildNow(key: string): boolean {
    if (!contentSet.has(key)) return false;
    let rec = records.get(key);
    if (rec?.state === "ready" && rec.detail === "full") return true;
    if (rec?.state === "generating") return true;
    if (rec?.state === "ready" && rec.detail === "simple") {
      disposeGroup(rec.simpleGroup);
      rec.simpleGroup = null;
      coverageRevision++;
      rec.detail = "full";
    }
    if (!rec) {
      rec = newRecord(key);
      records.set(key, rec);
    }
    rec.detail = "full";
    buildRecord(rec);
    return true;
  }

  const api: ChunkStreamer = {
    get coverageRevision() {
      return coverageRevision;
    },
    get needsStreetSurface() {
      const key = queue[0];
      if (!active || mode !== "street" || !key || cheb(key, streetCellX, streetCellZ) > 3) return false;
      const part = partials.get(key);
      return !part || part.next <= Number(part.hasFacadePlaceholder);
    },
    get mode() {
      return mode;
    },
    setActive(value: boolean): void {
      if (active !== value) coverageRevision++;
      active = value;
      for (const record of records.values()) {
        if (record.group) record.group.visible = value;
        if (record.simpleGroup) record.simpleGroup.visible = value && simpleVisible;
      }
    },
    setSimpleVisible(visible: boolean): void {
      if (simpleVisible === visible) return;
      simpleVisible = visible;
      for (const record of records.values()) {
        if (record.simpleGroup) record.simpleGroup.visible = active && visible;
      }
    },
    setMode(m: "street" | "map"): void {
      if (m === mode) return;
      mode = m;
      if (m === "map") loadAll();
      else syncStreet(lastFocus.x, lastFocus.z);
    },
    update(focus: { x: number; z: number }, workBudgetMs = frameBudgetMs): number {
      if (disposed || !active) return 0;
      lastFocus = focus;
      if (mode === "street" && (Math.floor(focus.x / CHUNK) !== streetCellX || Math.floor(focus.z / CHUNK) !== streetCellZ)) {
        syncStreet(focus.x, focus.z);
      }
      const cap = mode === "street" ? Math.min(4.5, frameBudgetMs) : frameBudgetMs;
      return processQueue(Math.min(cap, workBudgetMs));
    },
    buildNow,
    hasVisibleBuildingAt(id, x, z, anyChunk = false) {
      if (!active) return false;
      const contains = (group: THREE.Object3D): boolean => group.visible &&
        (group.userData.buildingIds instanceof Set
          ? group.children.length > 0 && group.userData.buildingIds.has(id)
          : group.type === "Group" && group.children.some(contains));
      // A facade can lie exactly on a chunk edge. Inspect the two sides of
      // that edge instead of looking up the building by its distant centroid.
      for (let cx = Math.floor((x - 0.1) / CHUNK); cx <= Math.floor((x + 0.1) / CHUNK); cx++) {
        for (let cz = Math.floor((z - 0.1) / CHUNK); cz <= Math.floor((z + 0.1) / CHUNK); cz++) {
          const record = records.get(`${cx},${cz}`);
          if (record && ((record.group && contains(record.group)) || (record.simpleGroup && contains(record.simpleGroup)))) return true;
        }
      }
      // Large podiums can span several chunks. Only the collision audit
      // may search by identity across chunks. Door checks stay local.
      if (anyChunk) {
        for (const record of records.values()) {
          if ((record.group && contains(record.group)) || (record.simpleGroup && contains(record.simpleGroup))) return true;
        }
      }
      return false;
    },
    visitVisibleChunks(visit): void {
      if (!active) return;
      for (const record of records.values()) {
        if (!record.group && !record.simpleGroup) continue;
        const hasBuildings = (group: THREE.Group | null): boolean => Boolean(group &&
          (group.userData.buildingCount > 0 && group.children.length > 0 ||
            group.children.some((child) => child.userData.buildingCount > 0 && child.children.length > 0)));
        const hasRoads = (group: THREE.Group | null): boolean => Boolean(group &&
          (group.userData.coverageRoads || group.children.some((child) => child.userData.coverageRoads)));
        visit(record.cx, record.cz, hasBuildings(record.group) || hasBuildings(record.simpleGroup),
          hasRoads(record.group) || hasRoads(record.simpleGroup));
      }
    },
    refreshKeys(keys: string[]): void {
      contentIndex = createChunkContentIndex(city);
      contentKeys = [...new Set([...contentIndex.keys(), ...extraKeys()])].sort();
      contentSet = new Set(contentKeys);
      for (const key of keys) {
        const rec = records.get(key);
        if (rec) unloadRecord(rec);
      }
      if (mode === "street") syncStreet(lastFocus.x, lastFocus.z);
      else loadAll();
    },
    setCityData(nextCity: SliceCity): void {
      const generation = ++cityIndexBuildGeneration;
      if (cityIndexBuildRaf) frameCallbacks.cancel(cityIndexBuildRaf);
      cityIndexBuilding = true;
      cityIndexBuildStartedAt = performance.now();
      cityIndexBuildElapsedMs = 0;
      cityIndexBuildMaxBatchMs = 0;
      const nextIndex = new Map<string, { buildings: ChunkBuilding[] }>();
      const work = (function* () {
        yield* createChunkContentIndexSteps(nextCity, nextIndex);
        if (opts.prepareCitySteps) yield* opts.prepareCitySteps(nextCity);
      })();
      const finish = () => {
        if (disposed || generation !== cityIndexBuildGeneration) return;
        cityIndexBuildRaf = 0;
        cityIndexBuilding = false;
        cityIndexBuildElapsedMs = performance.now() - cityIndexBuildStartedAt;
        const prevCity = city;
        city = nextCity;
        const prevIndex = contentIndex;
        contentIndex = nextIndex;
        contentKeys = [...new Set([...contentIndex.keys(), ...extraKeys()])].sort();
        contentSet = new Set(contentKeys);
        const chunkBuildingSig = (idx: Map<string, { buildings: ChunkBuilding[] }>, k: string) => {
          const list = idx.get(k)?.buildings;
          if (!list || list.length === 0) return "";
          return list.map((b) => b.building.id).sort().join("|");
        };
        for (const record of [...records.values()]) {
          if (!contentSet.has(record.key)) {
            unloadRecord(record);
            continue;
          }
          const roadsUnchanged = opts.sameChunkRoads?.(prevCity, nextCity, record.key) ?? true;
          if (record.state === "ready" && roadsUnchanged &&
              chunkBuildingSig(prevIndex, record.key) === chunkBuildingSig(nextIndex, record.key)) {
            continue;
          }
          // Keep the mesh visible until its replacement is ready to publish.
          cancelPartial(record.key);
          record.buildId = nextBuildId++;
          record.state = "queued";
          if (!queue.includes(record.key)) queue.push(record.key);
        }
        if (mode === "street") syncStreet(lastFocus.x, lastFocus.z);
        else loadAll();
      };
      const buildBatch = () => {
        cityIndexBuildRaf = 0;
        if (disposed || generation !== cityIndexBuildGeneration) return;
        const started = performance.now();
        let result = work.next();
        while (!result.done && performance.now() - started < 3) result = work.next();
        cityIndexBuildMaxBatchMs = Math.max(cityIndexBuildMaxBatchMs, performance.now() - started);
        if (result.done) finish();
        else cityIndexBuildRaf = frameCallbacks.request(buildBatch);
      };
      if (typeof requestAnimationFrame === "function") cityIndexBuildRaf = frameCallbacks.request(buildBatch);
      else {
        let result = work.next();
        while (!result.done) result = work.next();
        finish();
      }
    },
    stats(): { loaded: number; simple: number; queued: number; inFlight: number; pending: number; total: number; indexing: boolean; indexBuildElapsedMs: number; indexBuildMaxBatchMs: number; maxChunkStepMs: number; maxChunkStepIndex: number } {
      let loaded = 0;
      let simple = 0;
      let inFlight = 0;
      for (const rec of records.values()) {
        if (rec.state === "ready" && rec.detail === "full") loaded++;
        else if (rec.state === "ready" && rec.detail === "simple") simple++;
        else if (rec.state === "generating") inFlight++;
      }
      return {
        loaded, simple, queued: queue.length, inFlight, pending: 0, total: contentKeys.length,
        indexing: cityIndexBuilding,
        indexBuildElapsedMs: cityIndexBuilding ? performance.now() - cityIndexBuildStartedAt : cityIndexBuildElapsedMs,
        indexBuildMaxBatchMs: cityIndexBuildMaxBatchMs,
        maxChunkStepMs,
        maxChunkStepIndex,
      };
    },
    ledgerStats(): { chunks: number; geometryMB: number; unreferencedMB: number; budgetMB: number } {
      const s = ledger.stats(new Set(records.keys()));
      return { ...s, budgetMB: GEOMETRY_BUDGET_MB };
    },
    dispose(): void {
      disposed = true;
      cityIndexBuildGeneration++;
      cityIndexBuilding = false;
      if (cityIndexBuildRaf) frameCallbacks.cancel(cityIndexBuildRaf);
      cityIndexBuildRaf = 0;
      for (const rec of [...records.values()]) unloadRecord(rec);
      queue.length = 0;
      ledger.clear();
      contentIndex.clear();
      silhouetteMat.dispose();
    },
  };
  return api;
}
