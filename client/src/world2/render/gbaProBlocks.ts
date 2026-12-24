import { cutPodiumVehiclePassageSteps, overlapsPodiumVehiclePassages } from "./westKowloonVehiclePassages";
import { browserFrameCallbacks } from "./worldFrameQueue";
import * as THREE from "three";
import { MeshBVH, type SerializedBVH } from "three-mesh-bvh";
import { ensureObjectBvh, installMeshBvh } from "../gameplay/bvhAccelerator";
import { createGLTFLoader } from "../gameplay/modelLoader";
import type { SliceRoad, WorldRegionId } from "../cityData";
import { roadWidth } from "./roads";
import { attachWorldSpaceNightWindows, type NightWindowUniform } from "./nightBuildingShader";
import { GBA_ICONIC_PACK70_SITES } from "../data/gbaIconicPack";
import { FACADE_TILE, type BuildingMaterials } from "./buildings";

export interface ProBlockMeta {
  id: string;
  region: WorldRegionId;
  label?: string;
  tx: number;
  tz: number;
  originX: number;
  originZ: number;
  cellSizeM?: number;
  buildingCount: number;
  sizeBytes: number;
  url: string;
}

export interface ProBlocksRegionSummary {
  blocks: number;
  buildings: number;
  bytes: number;
}

export interface ProBlocksManifest {
  version: number;
  cellSizeM: number;
  totalBlocks?: number;
  totalBuildings: number;
  totalBytes: number;
  byRegion?: Partial<Record<WorldRegionId, ProBlocksRegionSummary>>;
  blocks: ProBlockMeta[];
}

export interface ExcludedBuildingBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

type GroundWall = [number, number, number, number];

interface PunchedGroundComponent extends ExcludedBuildingBox {
  walls: GroundWall[];
}

export function matchesPunchedGroundComponent(
  bounds: ExcludedBuildingBox,
  footprint: ReadonlyArray<[number, number]>,
  component: PunchedGroundComponent,
): boolean {
  const tolerance = 0.75;
  if (bounds.minX < component.minX - tolerance || bounds.maxX > component.maxX + tolerance ||
      bounds.minZ < component.minZ - tolerance || bounds.maxZ > component.maxZ + tolerance) return false;
  if (bounds.minX <= component.minX + tolerance && bounds.maxX >= component.maxX - tolerance &&
      bounds.minZ <= component.minZ + tolerance && bounds.maxZ >= component.maxZ - tolerance) return true;

  // A connected render component may contain several adjacent OSM buildings.
  // Test its removed walls against this footprint, since its overall bounds
  // may also contain intact buildings in a courtyard.
  let perimeter = 0, removed = 0;
  for (let i = 0; i < footprint.length; i++) {
    const [ax, az] = footprint[i]!;
    const [bx, bz] = footprint[(i + 1) % footprint.length]!;
    const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz);
    if (length < 0.05) continue;
    perimeter += length;
    const segments = component.walls.filter(([x0, z0, x1, z1]) =>
      Math.abs((x0 - ax) * dz - (z0 - az) * dx) <= tolerance * length &&
      Math.abs((x1 - ax) * dz - (z1 - az) * dx) <= tolerance * length);
    const samples = Math.ceil(length / 3);
    for (let j = 0; j < samples; j++) {
      const t = (j + 0.5) / samples;
      const x = ax + t * dx, z = az + t * dz;
      if (segments.some(([x0, z0, x1, z1]) => x >= Math.min(x0, x1) - tolerance &&
          x <= Math.max(x0, x1) + tolerance && z >= Math.min(z0, z1) - tolerance &&
          z <= Math.max(z0, z1) + tolerance)) removed += length / samples;
    }
  }
  return perimeter > 0 && removed >= perimeter * 0.6;
}

export interface GbaProBlocksLayer {
  update(
    focus: { x: number; z: number },
    enabled: boolean,
    enabledRegions?: ReadonlySet<WorldRegionId> | null,
  ): void;
  setRoadCorridors?(roads: readonly SliceRoad[], revision: number): void;
  setExcludedBuildings?(boxes: readonly ExcludedBuildingBox[], revision: number): void;
  hasActiveBlockNear(x: number, z: number): boolean;
  /** Prefer mapped facades while the tile index or its GPU resources load. */
  hasPlannedBlockAt(x: number, z: number, regions?: ReadonlySet<WorldRegionId> | null): boolean;
  /** True only if an actual visible Pro-Block building mesh exists at (x, z) (prevents invisible walls on empty parcels). */
  hasVisibleMeshAt?(x: number, z: number): boolean;
  overlapsGroundRoad(footprint: readonly [number, number][]): boolean;
  roofHeightAt(x: number, z: number): number | undefined;
  /** Bumped whenever a loaded block visually punches out more ground-level buildings. */
  readonly punchRevision?: number;
  /** Tight XZ bounds of ground-level building components that were visually removed (road-corridor punch). */
  roofBvhStats(): { prepared: number; syncBuilds: number; maxSyncMs: number; pending: number };
  punchedGroundBoxesNear?(x: number, z: number, radius: number): PunchedGroundComponent[];
  setNightFactor(night: number): void;
  dispose(): void;
}

let punchCounter = 0;
let cachedManifestPromise: Promise<ProBlocksManifest | null> | null = null;
let cachedManifestSync: ProBlocksManifest | null = null;

export function loadProBlocksManifest(): Promise<ProBlocksManifest | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (cachedManifestPromise) return cachedManifestPromise;
  cachedManifestPromise = fetch("./models/world/pro-blocks/manifest.json")
    .then((res) => (res.ok ? (res.json() as Promise<ProBlocksManifest>) : null))
    .then((data) => {
      cachedManifestSync = data;
      return data;
    })
    .catch(() => null);
  return cachedManifestPromise;
}

export function getProBlocksManifestSync(): ProBlocksManifest | null {
  return cachedManifestSync;
}

// Same parcels as BESPOKE_EXCLUSIONS / isBespokeLandmarkOccupied + Layer 3 S-tier
// walkable landmarks. The baked tiles predate these boxes, so overlapping generic
// OSM shells are punched out cleanly when a tile loads.
interface ProBlockExclusionBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const MANUAL_PRO_BLOCK_EXCLUSIONS: readonly ProBlockExclusionBox[] = [
  { minX: 1880.9 - 330, maxX: 1880.9 + 330, minZ: 1349 - 335, maxZ: 1349 + 335 },       // Window of the World
  { minX: 22320.0 - 72, maxX: 22320.0 + 72, minZ: 28160.0, maxZ: 28405.0 },             // HK Harbour City + Ocean Terminal
  { minX: -85846.3 - 68, maxX: -85846.3 + 68, minZ: -53283.3 - 56, maxZ: -53283.3 + 56 }, // FS Lingnan Tiandi
  { minX: -356.2 - 88, maxX: -356.2 + 88, minZ: 949.4 - 62, maxZ: 949.4 + 82 },         // Skyworth Semiconductor Design Building (创维大喇叭中庭 + 南侧裙楼)
  { minX: -1747.8 - 68, maxX: -1747.8 + 68, minZ: 2888.8 - 58, maxZ: 2888.8 + 58 },     // Tencent Binhai
  { minX: -1305.5 - 70, maxX: -1305.5 + 70, minZ: -3211.6 - 60, maxZ: -3211.6 + 60 },   // DJI Sky City
  { minX: -1737.5 - 50, maxX: -1737.5 + 50, minZ: 617.8 - 46, maxZ: 617.8 + 46 },       // Hanking Center
];

// Automatically protect every bespoke 1:1 pack100 landmark across all 11 GBA cities
// so generic OSM Pro-Block shells never clip through any upgraded PBR landmark.
const PRO_BLOCK_EXCLUSIONS: readonly ProBlockExclusionBox[] = [
  ...MANUAL_PRO_BLOCK_EXCLUSIONS,
  ...GBA_ICONIC_PACK70_SITES
    .filter((s) => !s.id.startsWith("gba-pack-sz-wow-"))
    .map((s) => {
      const half = Math.max(24, Math.min(96, ((s.span ?? 56) * 0.55) + 6));
      return {
        minX: s.x - half,
        maxX: s.x + half,
        minZ: s.z - half,
        maxZ: s.z + half,
      };
    }),
];

function overlappingExclusions(originX: number, originZ: number, cell: number): ProBlockExclusionBox[] {
  const half = cell / 2;
  const tMinX = originX - half;
  const tMaxX = originX + half;
  const tMinZ = originZ - half;
  const tMaxZ = originZ + half;
  const hits: ProBlockExclusionBox[] = [];
  for (const box of PRO_BLOCK_EXCLUSIONS) {
    if (tMaxX > box.minX && tMinX < box.maxX && tMaxZ > box.minZ && tMinZ < box.maxZ) {
      hits.push(box);
    }
  }
  return hits;
}

function punchExcludedParcels(root: THREE.Object3D, boxes: readonly ProBlockExclusionBox[]): void {
  if (boxes.length === 0) return;
  // Force-update child matrixWorlds even when gltf.scene nodes have matrixAutoUpdate = false!
  root.updateMatrixWorld(true);
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const geom = node.geometry;
    const pos = geom.getAttribute("position");
    if (!pos) return;
    const e = node.matrixWorld.elements;
    const worldXZ = (vi: number): [number, number] => {
      const x = pos.getX(vi);
      const y = pos.getY(vi);
      const z = pos.getZ(vi);
      return [
        e[0] * x + e[4] * y + e[8] * z + e[12],
        e[2] * x + e[6] * y + e[10] * z + e[14],
      ];
    };
    const pointExcluded = (wx: number, wz: number): boolean => {
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i]!;
        if (wx > b.minX && wx < b.maxX && wz > b.minZ && wz < b.maxZ) return true;
      }
      return false;
    };
    const index = geom.getIndex();
    const triAt = (t: number, k: number) => (index ? index.getX(t * 3 + k) : t * 3 + k);
    const groups = geom.groups.length > 0 ? geom.groups.map((g: { start: number; count: number; materialIndex?: number }) => ({ ...g })) : [{ start: 0, count: index ? index.count : pos.count, materialIndex: 0 }];
    const kept: number[] = [];
    const nextGroups: { start: number; count: number; materialIndex?: number }[] = [];
    for (const group of groups) {
      const startTri = Math.floor(group.start / 3);
      const triCount = Math.floor(group.count / 3);
      const groupStart = kept.length;
      for (let t = 0; t < triCount; t++) {
        const a = triAt(startTri + t, 0);
        const b = triAt(startTri + t, 1);
        const c = triAt(startTri + t, 2);
        const [ax, az] = worldXZ(a);
        const [bx, bz] = worldXZ(b);
        const [cx, cz] = worldXZ(c);
        if (
          pointExcluded((ax + bx + cx) / 3, (az + bz + cz) / 3) ||
          pointExcluded(ax, az) ||
          pointExcluded(bx, bz) ||
          pointExcluded(cx, cz)
        ) continue;
        kept.push(a, b, c);
      }
      const count = kept.length - groupStart;
      if (count > 0) nextGroups.push({ start: groupStart, count, materialIndex: group.materialIndex });
    }
    if (kept.length === (index ? index.count : pos.count)) return;
    if (kept.length === 0) {
      root.userData.meshPresenceCache = undefined;
      node.visible = false;
      return;
    }
    root.userData.meshPresenceCache = undefined;
    geom.disposeBoundsTree?.();
    geom.setIndex(kept);
    geom.clearGroups();
    for (const group of nextGroups) geom.addGroup(group.start, group.count, group.materialIndex ?? 0);
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
  });
}

const ARTERIAL_MOTOR_ROAD_RE = /^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$/;
const ROAD_GRID_CELL = 24;

interface RoadSeg {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  halfW2: number;
}

interface RoadCorridorGrid {
  revision: number;
  cells: Map<string, RoadSeg[]>;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function buildRoadCorridorGrid(roads: readonly SliceRoad[], revision: number): RoadCorridorGrid {
  const cells = new Map<string, RoadSeg[]>();
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i]!;
    if ((r.layer ?? 0) !== 0 || r.bridge || r.tunnel || !ARTERIAL_MOTOR_ROAD_RE.test(r.kind)) continue;
    const isLocalAlley = r.kind === "residential" || r.kind === "service" || r.kind === "unclassified";
    // Use a tighter core buffer on narrow local alleys so adjacent village house front walls never get half-sliced into paper shells!
    const halfW = roadWidth(r.kind, r.widthM) * (isLocalAlley ? 0.36 : 0.48);
    const halfW2 = halfW * halfW;
    const pts = r.points;
    for (let j = 1; j < pts.length; j++) {
      const [ax, az] = pts[j - 1]!;
      const [bx, bz] = pts[j]!;
      const sMinX = Math.min(ax, bx) - halfW;
      const sMaxX = Math.max(ax, bx) + halfW;
      const sMinZ = Math.min(az, bz) - halfW;
      const sMaxZ = Math.max(az, bz) + halfW;
      if (sMinX < minX) minX = sMinX;
      if (sMaxX > maxX) maxX = sMaxX;
      if (sMinZ < minZ) minZ = sMinZ;
      if (sMaxZ > maxZ) maxZ = sMaxZ;
      const seg: RoadSeg = { ax, az, bx, bz, halfW2 };
      const gx0 = Math.floor(sMinX / ROAD_GRID_CELL);
      const gx1 = Math.floor(sMaxX / ROAD_GRID_CELL);
      const gz0 = Math.floor(sMinZ / ROAD_GRID_CELL);
      const gz1 = Math.floor(sMaxZ / ROAD_GRID_CELL);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const k = `${gx},${gz}`;
          let list = cells.get(k);
          if (!list) {
            list = [];
            cells.set(k, list);
          }
          list.push(seg);
        }
      }
    }
  }
  return { revision, cells, minX, maxX, minZ, maxZ };
}

function pointOnRoadCorridor(x: number, z: number, grid: RoadCorridorGrid): boolean {
  if (x < grid.minX || x > grid.maxX || z < grid.minZ || z > grid.maxZ) return false;
  const list = grid.cells.get(`${Math.floor(x / ROAD_GRID_CELL)},${Math.floor(z / ROAD_GRID_CELL)}`);
  if (!list) return false;
  for (let i = 0; i < list.length; i++) {
    const s = list[i]!;
    const dx = s.bx - s.ax;
    const dz = s.bz - s.az;
    const len2 = dx * dx + dz * dz;
    const t = len2 > 1e-6 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / len2)) : 0;
    const px = s.ax + dx * t;
    const pz = s.az + dz * t;
    const ddx = x - px;
    const ddz = z - pz;
    if (ddx * ddx + ddz * ddz <= s.halfW2) return true;
  }
  return false;
}

function edgeCrossesRoadCorridor(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  grid: RoadCorridorGrid,
): boolean {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  if (len <= 6.0) return false;
  const steps = Math.min(24, Math.ceil(len / 5.0));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (pointOnRoadCorridor(x0 + dx * t, z0 + dz * t, grid)) return true;
  }
  return false;
}

/**
 * Runtime road-corridor punch-out: removes whole ground-level Pro Block building components
 * (across walls, glass, and roof sub-meshes jointly!) whose footprint or wall edge overlaps
 * active ground motor-road carriageways while preserving true elevated skybridges
 * (entire component minY >= 5.5m). Removing whole connected components prevents half-sliced
 * diagonal wall triangles and floating roof slabs across streets!
 * Runs once per loaded block (~2ms, zero per-frame cost).
 */
function* punchRoadCorridorSteps(root: THREE.Object3D, grid: RoadCorridorGrid): Generator<void> {
  if (!grid.cells.size) return;
  root.updateWorldMatrix(true, true);

  interface MeshEntry {
    node: THREE.Mesh;
    geom: THREE.BufferGeometry;
    pos: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
    index: THREE.BufferAttribute | null;
    e: THREE.Matrix4Tuple;
    groups: { start: number; count: number; materialIndex?: number }[];
    baseTri: number;
    triCount: number;
  }

  const entries: MeshEntry[] = [];
  let totalTris = 0;
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !node.visible) return;
    const geom = node.geometry;
    const pos = geom.getAttribute("position");
    if (!pos) return;
    const index = geom.getIndex();
    const groups = geom.groups.length > 0
      ? geom.groups.map((g: { start: number; count: number; materialIndex?: number }) => ({ ...g }))
      : [{ start: 0, count: index ? index.count : pos.count, materialIndex: 0 }];
    let triCount = 0;
    for (const g of groups) triCount += Math.floor(g.count / 3);
    if (triCount === 0) return;
    entries.push({ node, geom, pos, index, e: node.matrixWorld.elements, groups, baseTri: totalTris, triCount });
    totalTris += triCount;
  });
  if (totalTris === 0) return;

  // Pass 1: Build Union-Find across ALL sub-meshes (walls + roofs + glass) via quantized 3D vertices
  // (10 cm grid) and simultaneously flag triangles whose ground-level footprint/edges overlap a road corridor.
  const parent = new Int32Array(totalTris);
  for (let i = 0; i < totalTris; i++) parent[i] = i;
  const find = (x: number): number => {
    let r = x;
    while (parent[r] !== r) r = parent[r]!;
    while (parent[x] !== r) {
      const next = parent[x]!;
      parent[x] = r;
      x = next;
    }
    return r;
  };
  const union = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  const vertOwner = new Map<string, number>();
  const triHitsRoad = new Uint8Array(totalTris);
  const triMinY = new Float32Array(totalTris);
  const triMaxY = new Float32Array(totalTris);
  const triMinX = new Float32Array(totalTris);
  const triMaxX = new Float32Array(totalTris);
  const triMinZ = new Float32Array(totalTris);
  const triMaxZ = new Float32Array(totalTris);
  let anyHit = false;

  for (const entry of entries) {
    const { pos, index, e, groups } = entry;
    const triAt = (t: number, k: number) => (index ? index.getX(t * 3 + k) : t * 3 + k);
    let globalTri = entry.baseTri;
    for (const group of groups) {
      const startTri = Math.floor(group.start / 3);
      const triCount = Math.floor(group.count / 3);
      for (let t = 0; t < triCount; t++, globalTri++) {
        if (t % 256 === 0) yield;
        const a = triAt(startTri + t, 0);
        const b = triAt(startTri + t, 1);
        const c = triAt(startTri + t, 2);
        const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a);
        const bx = pos.getX(b), by = pos.getY(b), bz = pos.getZ(b);
        const cx = pos.getX(c), cy = pos.getY(c), cz = pos.getZ(c);
        const wxa = e[0] * ax + e[4] * ay + e[8] * az + e[12];
        const wya = e[1] * ax + e[5] * ay + e[9] * az + e[13];
        const wza = e[2] * ax + e[6] * ay + e[10] * az + e[14];
        const wxb = e[0] * bx + e[4] * by + e[8] * bz + e[12];
        const wyb = e[1] * bx + e[5] * by + e[9] * bz + e[13];
        const wzb = e[2] * bx + e[6] * by + e[10] * bz + e[14];
        const wxc = e[0] * cx + e[4] * cy + e[8] * cz + e[12];
        const wyc = e[1] * cx + e[5] * cy + e[9] * cz + e[13];
        const wzc = e[2] * cx + e[6] * cy + e[10] * cz + e[14];

        const ka = `${Math.round(wxa * 10)},${Math.round(wya * 10)},${Math.round(wza * 10)}`;
        const kb = `${Math.round(wxb * 10)},${Math.round(wyb * 10)},${Math.round(wzb * 10)}`;
        const kc = `${Math.round(wxc * 10)},${Math.round(wyc * 10)},${Math.round(wzc * 10)}`;
        const oa = vertOwner.get(ka);
        if (oa !== undefined) union(globalTri, oa); else vertOwner.set(ka, globalTri);
        const ob = vertOwner.get(kb);
        if (ob !== undefined) union(globalTri, ob); else vertOwner.set(kb, globalTri);
        const oc = vertOwner.get(kc);
        if (oc !== undefined) union(globalTri, oc); else vertOwner.set(kc, globalTri);

        const minY = Math.min(wya, wyb, wyc);
        triMinY[globalTri] = minY;
        triMaxY[globalTri] = Math.max(wya, wyb, wyc);
        triMinX[globalTri] = Math.min(wxa, wxb, wxc);
        triMaxX[globalTri] = Math.max(wxa, wxb, wxc);
        triMinZ[globalTri] = Math.min(wza, wzb, wzc);
        triMaxZ[globalTri] = Math.max(wza, wzb, wzc);
        if (minY < 5.5) {
          const mcx = (wxa + wxb + wxc) / 3;
          const mcz = (wza + wzb + wzc) / 3;
          if (
            pointOnRoadCorridor(mcx, mcz, grid) ||
            (wya < 5.5 && pointOnRoadCorridor(wxa, wza, grid)) ||
            (wyb < 5.5 && pointOnRoadCorridor(wxb, wzb, grid)) ||
            (wyc < 5.5 && pointOnRoadCorridor(wxc, wzc, grid)) ||
            edgeCrossesRoadCorridor(wxa, wza, wxb, wzb, grid) ||
            edgeCrossesRoadCorridor(wxb, wzb, wxc, wzc, grid) ||
            edgeCrossesRoadCorridor(wxc, wzc, wxa, wza, grid)
          ) {
            triHitsRoad[globalTri] = 1;
            anyHit = true;
          }
        }
      }
    }
  }
  if (!anyHit) return;

  // Pass 2: Propagate road-hit & bounds to component roots so whole colliding buildings (walls + roofs)
  // are removed cleanly while true thick elevated skybridges (compMinY >= 5.5m) are preserved intact.
  const compTouchesRoad = new Uint8Array(totalTris);
  const compMinY = new Float32Array(totalTris);
  const compMaxY = new Float32Array(totalTris);
  const compMinX = new Float32Array(totalTris);
  const compMaxX = new Float32Array(totalTris);
  const compMinZ = new Float32Array(totalTris);
  const compMaxZ = new Float32Array(totalTris);
  compMinY.fill(Infinity);
  compMaxY.fill(-Infinity);
  compMinX.fill(Infinity);
  compMaxX.fill(-Infinity);
  compMinZ.fill(Infinity);
  compMaxZ.fill(-Infinity);
  const rootsSet = new Set<number>();
  for (let i = 0; i < totalTris; i++) {
    if (i % 1024 === 0) yield;
    const r = find(i);
    rootsSet.add(r);
    if (triMinY[i]! < compMinY[r]!) compMinY[r] = triMinY[i]!;
    if (triMaxY[i]! > compMaxY[r]!) compMaxY[r] = triMaxY[i]!;
    if (triMinX[i]! < compMinX[r]!) compMinX[r] = triMinX[i]!;
    if (triMaxX[i]! > compMaxX[r]!) compMaxX[r] = triMaxX[i]!;
    if (triMinZ[i]! < compMinZ[r]!) compMinZ[r] = triMinZ[i]!;
    if (triMaxZ[i]! > compMaxZ[r]!) compMaxZ[r] = triMaxZ[i]!;
    if (triHitsRoad[i]) compTouchesRoad[r] = 1;
  }

  // Pass 2b: Also remove detached floating roof/parapet slabs (thin horizontal plates whose walls
  // were punched out on a road corridor or that hover directly above a road with no walls beneath).
  const removedBoxes: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> = [];
  const compRemove = new Uint8Array(totalTris);
  for (const r of rootsSet) {
    if (compTouchesRoad[r] && compMinY[r]! < 5.5) {
      compRemove[r] = 1;
      removedBoxes.push({
        minX: compMinX[r]! - 1.2,
        maxX: compMaxX[r]! + 1.2,
        minZ: compMinZ[r]! - 1.2,
        maxZ: compMaxZ[r]! + 1.2,
      });
    }
  }
  for (const r of rootsSet) {
    if (compRemove[r]) continue;
    const thickness = compMaxY[r]! - compMinY[r]!;
    if (compMinY[r]! >= 3.0) {
      const cx = (compMinX[r]! + compMaxX[r]!) * 0.5;
      const cz = (compMinZ[r]! + compMaxZ[r]!) * 0.5;
      const overRemoved = removedBoxes.some(
        (b) => cx >= b.minX && cx <= b.maxX && cz >= b.minZ && cz <= b.maxZ,
      );
      // Remove ANY detached roof slab OR rooftop mechanical penthouse (even 3-6m tall!) above a removed building,
      // and thin floating slabs hovering directly above a road corridor.
      if (
        overRemoved ||
        (thickness < 2.2 && (
          pointOnRoadCorridor(cx, cz, grid) ||
          pointOnRoadCorridor(compMinX[r]!, compMinZ[r]!, grid) ||
          pointOnRoadCorridor(compMaxX[r]!, compMaxZ[r]!, grid)
        ))
      ) {
        compRemove[r] = 1;
      }
    }
  }

  // Record tight XZ bounds of every removed GROUND component so physics can drop the matching
  // building colliders (otherwise the punched building becomes an invisible wall).
  const punched: PunchedGroundComponent[] = [];
  const removedGround = new Map<number, PunchedGroundComponent>();
  const wallKeys = new Set<string>();
  for (const r of rootsSet) {
    if (!compRemove[r] || compMinY[r]! >= 5.5) continue;
    const component = { minX: compMinX[r]!, maxX: compMaxX[r]!, minZ: compMinZ[r]!, maxZ: compMaxZ[r]!, walls: [] as GroundWall[] };
    removedGround.set(r, component);
    punched.push(component);
  }
  const aWorld = new THREE.Vector3(), bWorld = new THREE.Vector3(), cWorld = new THREE.Vector3();
  const updates: Array<() => void> = [];

  // Pass 3: Rebuild each mesh's index buffer keeping only intact non-colliding building components
  for (const entry of entries) {
    const { node, geom, pos, index, groups } = entry;
    const triAt = (t: number, k: number) => (index ? index.getX(t * 3 + k) : t * 3 + k);
    const kept: number[] = [];
    const nextGroups: { start: number; count: number; materialIndex?: number }[] = [];
    let removedAny = false;
    let globalTri = entry.baseTri;
    for (const group of groups) {
      const startTri = Math.floor(group.start / 3);
      const triCount = Math.floor(group.count / 3);
      const groupStart = kept.length;
      for (let t = 0; t < triCount; t++, globalTri++) {
        if (t % 256 === 0) yield;
        const r = find(globalTri);
        if (compRemove[r]) {
          removedAny = true;
          const component = removedGround.get(r);
          if (component && triMinY[globalTri]! < 4 && triMaxY[globalTri]! - triMinY[globalTri]! > 0.3) {
            aWorld.fromBufferAttribute(pos, triAt(startTri + t, 0)).applyMatrix4(node.matrixWorld);
            bWorld.fromBufferAttribute(pos, triAt(startTri + t, 1)).applyMatrix4(node.matrixWorld);
            cWorld.fromBufferAttribute(pos, triAt(startTri + t, 2)).applyMatrix4(node.matrixWorld);
            for (const [a, b] of [[aWorld, bWorld], [bWorld, cWorld], [cWorld, aWorld]] as const) {
              if (Math.min(a.y, b.y) >= 4 || Math.hypot(a.x - b.x, a.z - b.z) < 0.5) continue;
              const wall: GroundWall = a.x < b.x || (a.x === b.x && a.z < b.z)
                ? [a.x, a.z, b.x, b.z] : [b.x, b.z, a.x, a.z];
              const key = [r, ...wall.map((coordinate) => Math.round(coordinate * 10))].join(",");
              if (wallKeys.has(key)) continue;
              wallKeys.add(key);
              component.walls.push(wall);
            }
          }
          continue;
        }
        kept.push(
          triAt(startTri + t, 0),
          triAt(startTri + t, 1),
          triAt(startTri + t, 2),
        );
      }
      const count = kept.length - groupStart;
      if (count > 0) nextGroups.push({ start: groupStart, count, materialIndex: group.materialIndex });
    }
    if (!removedAny) continue;
    if (kept.length === 0) {
      updates.push(() => { node.visible = false; });
      continue;
    }
    updates.push(() => {
      geom.disposeBoundsTree?.();
      geom.setIndex(kept);
      geom.clearGroups();
      for (const group of nextGroups) geom.addGroup(group.start, group.count, group.materialIndex ?? 0);
    });
  }
  if (!updates.length) return;
  // Publish the deck clearance and its collision metadata together.
  for (const apply of updates) apply();
  const existing = root.userData.punchedGroundBoxes as PunchedGroundComponent[] | undefined;
  root.userData.punchedGroundBoxes = existing ? existing.concat(punched) : punched;
  root.userData.meshPresenceCache = undefined;
  punchCounter++;
}

function punchRoadCorridors(root: THREE.Object3D, grid: RoadCorridorGrid): void {
  for (const _ of punchRoadCorridorSteps(root, grid)) { /* complete initial block preparation */ }
}

/**
 * Punch out Pro Block prisms that overlap buildings rendered by `buildings.ts`
 * (enterable interiors, Huaqiao street pilot buildings, ancestral halls) so the two
 * layers never share coplanar walls and Z-fight.
 */
function punchExcludedBuildings(root: THREE.Object3D, boxes: readonly ExcludedBuildingBox[]): void {
  if (!boxes.length) return;
  root.updateMatrixWorld(true);
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();

  type MeshEntry = {
    node: THREE.Mesh;
    geom: THREE.BufferGeometry;
    pos: THREE.BufferAttribute;
    index: THREE.BufferAttribute | null;
    groups: Array<{ start: number; count: number; materialIndex?: number }>;
    baseTri: number;
    triCount: number;
    matWorld: THREE.Matrix4;
  };
  const entries: MeshEntry[] = [];
  let totalTris = 0;
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !node.visible) return;
    const geom = node.geometry as THREE.BufferGeometry | undefined;
    if (!geom) return;
    const pos = geom.getAttribute("position") as THREE.BufferAttribute | undefined;
    if (!pos) return;
    const index = geom.getIndex();
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
    if (triCount <= 0) return;
    const groups = geom.groups.length
      ? geom.groups.map((g) => ({ ...g }))
      : [{ start: 0, count: triCount * 3, materialIndex: 0 }];
    entries.push({ node, geom, pos, index, groups, baseTri: totalTris, triCount, matWorld: node.matrixWorld });
    totalTris += triCount;
  });
  if (totalTris === 0) return;

  // Quick AABB reject against the tile's boxes
  let minBX = Infinity, maxBX = -Infinity, minBZ = Infinity, maxBZ = -Infinity;
  for (const b of boxes) {
    if (b.minX < minBX) minBX = b.minX;
    if (b.maxX > maxBX) maxBX = b.maxX;
    if (b.minZ < minBZ) minBZ = b.minZ;
    if (b.maxZ > maxBZ) maxBZ = b.maxZ;
  }

  const parent = new Int32Array(totalTris);
  for (let i = 0; i < totalTris; i++) parent[i] = i;
  const find = (x: number): number => {
    let r = x;
    while (parent[r] !== r) r = parent[r]!;
    while (parent[x] !== r) {
      const next = parent[x]!;
      parent[x] = r;
      x = next;
    }
    return r;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  const vertOwner = new Map<string, number>();
  const triHitsBox = new Uint8Array(totalTris);
  let anyHit = false;

  for (const entry of entries) {
    const { pos, index, groups, matWorld } = entry;
    const triAt = (t: number, k: number) => (index ? index.getX(t * 3 + k) : t * 3 + k);
    let globalTri = entry.baseTri;
    for (const group of groups) {
      const startTri = Math.floor(group.start / 3);
      const triCount = Math.floor(group.count / 3);
      for (let t = 0; t < triCount; t++, globalTri++) {
        const ia = triAt(startTri + t, 0);
        const ib = triAt(startTri + t, 1);
        const ic = triAt(startTri + t, 2);
        vA.set(pos.getX(ia), pos.getY(ia), pos.getZ(ia)).applyMatrix4(matWorld);
        vB.set(pos.getX(ib), pos.getY(ib), pos.getZ(ib)).applyMatrix4(matWorld);
        vC.set(pos.getX(ic), pos.getY(ic), pos.getZ(ic)).applyMatrix4(matWorld);

        const ka = `${Math.round(vA.x * 20)},${Math.round(vA.y * 20)},${Math.round(vA.z * 20)}`;
        const kb = `${Math.round(vB.x * 20)},${Math.round(vB.y * 20)},${Math.round(vB.z * 20)}`;
        const kc = `${Math.round(vC.x * 20)},${Math.round(vC.y * 20)},${Math.round(vC.z * 20)}`;
        for (const k of [ka, kb, kc]) {
          const prev = vertOwner.get(k);
          if (prev !== undefined) union(globalTri, prev);
          else vertOwner.set(k, globalTri);
        }

        const cx = (vA.x + vB.x + vC.x) / 3;
        const cz = (vA.z + vB.z + vC.z) / 3;
        if (cx >= minBX && cx <= maxBX && cz >= minBZ && cz <= maxBZ) {
          for (let i = 0; i < boxes.length; i++) {
            const b = boxes[i]!;
            if (cx >= b.minX && cx <= b.maxX && cz >= b.minZ && cz <= b.maxZ) {
              triHitsBox[globalTri] = 1;
              anyHit = true;
              break;
            }
          }
        }
      }
    }
  }
  if (!anyHit) return;

  const compRemove = new Uint8Array(totalTris);
  for (let i = 0; i < totalTris; i++) {
    if (triHitsBox[i]) compRemove[find(i)] = 1;
  }

  for (const entry of entries) {
    const { node, geom, index, groups } = entry;
    const triAt = (t: number, k: number) => (index ? index.getX(t * 3 + k) : t * 3 + k);
    const kept: number[] = [];
    const nextGroups: Array<{ start: number; count: number; materialIndex?: number }> = [];
    let removedAny = false;
    let globalTri = entry.baseTri;
    for (const group of groups) {
      const startTri = Math.floor(group.start / 3);
      const triCount = Math.floor(group.count / 3);
      const groupStart = kept.length;
      for (let t = 0; t < triCount; t++, globalTri++) {
        if (compRemove[find(globalTri)]) {
          removedAny = true;
          continue;
        }
        kept.push(
          triAt(startTri + t, 0),
          triAt(startTri + t, 1),
          triAt(startTri + t, 2),
        );
      }
      const count = kept.length - groupStart;
      if (count > 0) nextGroups.push({ start: groupStart, count, materialIndex: group.materialIndex });
    }
    if (!removedAny) continue;
    if (kept.length === 0) {
      root.userData.meshPresenceCache = undefined;
      node.visible = false;
      continue;
    }
    root.userData.meshPresenceCache = undefined;
    geom.disposeBoundsTree?.();
    geom.setIndex(kept);
    geom.clearGroups();
    for (const group of nextGroups) geom.addGroup(group.start, group.count, group.materialIndex ?? 0);
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
  }
}

/**
 * Eliminate Z-fighting on coplanar overlapping OSM building walls & roofs
 * (e.g. `building=yes` podiums sharing exact wall planes with `building:part=yes`
 * towers or duplicate footprints inside a 2 km × 2 km Pro-Block tile).
 *
 * Groups each wall mesh into watertight per-height building shells (keyed by
 * corner XZ + shell top height) and applies a tiny, deterministic outward radial
 * micro-nudge (0.4–8.8 cm, taller shells nudged slightly proud of shorter ones)
 * so no two overlapping prisms ever share the exact same depth plane.
 */
function* separateCoplanarBuildingSteps(root: THREE.Object3D): Generator<void> {
  const meshes: THREE.Mesh[] = [];
  root.traverse((node) => {
    if (node instanceof THREE.Mesh && node.visible) meshes.push(node);
  });
  for (const node of meshes) {
    const geom = node.geometry as THREE.BufferGeometry | undefined;
    if (!geom) continue;
    const pos = geom.getAttribute("position") as THREE.BufferAttribute | undefined;
    if (!pos || pos.count < 3) continue;
    const index = geom.getIndex();
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
    if (triCount <= 0) continue;

    const mat = Array.isArray(node.material) ? node.material[0] : node.material;
    const matName = ((mat as THREE.Material | undefined)?.name || "").toLowerCase();
    const isRoof = matName.includes("roof") || matName.includes("cap") || matName.includes("slab");

    const vCount = pos.count;
    const parent = new Int32Array(vCount);
    for (let i = 0; i < vCount; i++) parent[i] = i;
    const find = (x: number): number => {
      let r = x;
      while (parent[r] !== r) r = parent[r]!;
      while (parent[x] !== r) {
        const next = parent[x]!;
        parent[x] = r;
        x = next;
      }
      return r;
    };
    const union = (a: number, b: number) => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent[ra] = rb;
    };

    const triAt = (t: number, k: number) => (index ? index.getX(t * 3 + k) : t * 3 + k);
    const cornerOwner = new Map<string, number>();

    for (let t = 0; t < triCount; t++) {
      if (t % 384 === 0) yield;
      const ia = triAt(t, 0);
      const ib = triAt(t, 1);
      const ic = triAt(t, 2);
      union(ia, ib);
      union(ib, ic);
      const maxY = Math.max(pos.getY(ia), pos.getY(ib), pos.getY(ic));
      const hBucket = Math.round(maxY * 2);
      for (const vi of [ia, ib, ic]) {
        const key = `${Math.round(pos.getX(vi) * 10)},${Math.round(pos.getZ(vi) * 10)},${hBucket}`;
        const prev = cornerOwner.get(key);
        if (prev !== undefined) union(vi, prev);
        else cornerOwner.set(key, vi);
      }
    }

    // Accumulate XZ centroid & maxY per connected building shell
    const sumX = new Map<number, number>();
    const sumZ = new Map<number, number>();
    const cnt = new Map<number, number>();
    const compMaxY = new Map<number, number>();
    for (let vi = 0; vi < vCount; vi++) {
      if (vi % 1024 === 0) yield;
      const r = find(vi);
      sumX.set(r, (sumX.get(r) ?? 0) + pos.getX(vi));
      sumZ.set(r, (sumZ.get(r) ?? 0) + pos.getZ(vi));
      cnt.set(r, (cnt.get(r) ?? 0) + 1);
      const y = pos.getY(vi);
      const prevY = compMaxY.get(r);
      if (prevY === undefined || y > prevY) compMaxY.set(r, y);
    }

    // Precompute deterministic nudge per component
    const compNudge = new Map<number, { cx: number; cz: number; radial: number; dy: number }>();
    let components = 0;
    for (const [r, c] of cnt) {
      if (components++ % 256 === 0) yield;
      const cx = (sumX.get(r) ?? 0) / c;
      const cz = (sumZ.get(r) ?? 0) / c;
      const maxY = compMaxY.get(r) ?? 12;
      const h = Math.abs(Math.imul(Math.round(cx * 3) ^ Math.imul(Math.round(cz * 3), 2654435761) ^ Math.imul(Math.round(maxY * 4), 2246822519), 1597334677));
      const heightRank = Math.max(0, Math.min(1, maxY / 85));
      const radial = isRoof ? 0 : 0.004 + heightRank * 0.036 + (h % 9) * 0.006;
      const dy = isRoof ? ((h % 7) - 3) * 0.012 : 0;
      compNudge.set(r, { cx, cz, radial, dy });
    }

    for (let vi = 0; vi < vCount; vi++) {
      if (vi % 1024 === 0) yield;
      const info = compNudge.get(find(vi));
      if (!info) continue;
      if (isRoof) {
        const y = pos.getY(vi);
        if (y > 0.5) pos.setY(vi, y + info.dy);
      } else if (info.radial > 0) {
        const x = pos.getX(vi);
        const z = pos.getZ(vi);
        const dx = x - info.cx;
        const dz = z - info.cz;
        const len = Math.hypot(dx, dz);
        if (len > 0.25) {
          const inv = info.radial / len;
          pos.setX(vi, x + dx * inv);
          pos.setZ(vi, z + dz * inv);
        }
      }
    }
    pos.needsUpdate = true;
    yield;
  }
}

/**
 * Remove any orphaned/floating elevated rooftop slabs or mechanical penthouses
 * (`minY >= 3.0m`) that have NO grounded supporting building beneath them in the
 * same Pro Block tile (e.g. after road punching, WOW Park punching, or excluded-building punching).
 */
function* pruneFloatingRooftopSteps(root: THREE.Object3D): Generator<void> {
  root.updateMatrixWorld(true);
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();

  type MeshEntry = {
    node: THREE.Mesh;
    geom: THREE.BufferGeometry;
    pos: THREE.BufferAttribute;
    index: THREE.BufferAttribute | null;
    groups: Array<{ start: number; count: number; materialIndex?: number }>;
    mats: THREE.Material[];
    baseTri: number;
    triCount: number;
    matWorld: THREE.Matrix4;
  };
  const entries: MeshEntry[] = [];
  let totalTris = 0;
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !node.visible) return;
    const geom = node.geometry as THREE.BufferGeometry | undefined;
    if (!geom) return;
    const pos = geom.getAttribute("position") as THREE.BufferAttribute | undefined;
    if (!pos) return;
    const index = geom.getIndex();
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
    if (triCount <= 0) return;
    const groups = geom.groups.length
      ? geom.groups.map((g) => ({ ...g }))
      : [{ start: 0, count: triCount * 3, materialIndex: 0 }];
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    entries.push({ node, geom, pos, index, groups, mats, baseTri: totalTris, triCount, matWorld: node.matrixWorld });
    totalTris += triCount;
  });
  if (totalTris === 0) return;

  const parent = new Int32Array(totalTris);
  for (let i = 0; i < totalTris; i++) parent[i] = i;
  const find = (x: number): number => {
    let r = x;
    while (parent[r] !== r) r = parent[r]!;
    while (parent[x] !== r) {
      const next = parent[x]!;
      parent[x] = r;
      x = next;
    }
    return r;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  const vertOwner = new Map<string, number>();
  const triMinY = new Float32Array(totalTris);
  const triMaxY = new Float32Array(totalTris);
  const triMinX = new Float32Array(totalTris);
  const triMaxX = new Float32Array(totalTris);
  const triMinZ = new Float32Array(totalTris);
  const triMaxZ = new Float32Array(totalTris);
  const triIsRoofMat = new Uint8Array(totalTris);

  for (const entry of entries) {
    const { pos, index, groups, mats, matWorld } = entry;
    const triAt = (t: number, k: number) => (index ? index.getX(t * 3 + k) : t * 3 + k);
    let globalTri = entry.baseTri;
    for (const group of groups) {
      const mat = mats[group.materialIndex ?? 0];
      const matName = (mat?.name || "").toLowerCase();
      const isRoofMat = matName.includes("roof") || matName.includes("cap") || matName.includes("slab") ? 1 : 0;
      const startTri = Math.floor(group.start / 3);
      const triCount = Math.floor(group.count / 3);
      for (let t = 0; t < triCount; t++, globalTri++) {
        if (t % 384 === 0) yield;
        const ia = triAt(startTri + t, 0);
        const ib = triAt(startTri + t, 1);
        const ic = triAt(startTri + t, 2);
        vA.set(pos.getX(ia), pos.getY(ia), pos.getZ(ia)).applyMatrix4(matWorld);
        vB.set(pos.getX(ib), pos.getY(ib), pos.getZ(ib)).applyMatrix4(matWorld);
        vC.set(pos.getX(ic), pos.getY(ic), pos.getZ(ic)).applyMatrix4(matWorld);

        const ka = `${Math.round(vA.x * 10)},${Math.round(vA.y * 10)},${Math.round(vA.z * 10)}`;
        const kb = `${Math.round(vB.x * 10)},${Math.round(vB.y * 10)},${Math.round(vB.z * 10)}`;
        const kc = `${Math.round(vC.x * 10)},${Math.round(vC.y * 10)},${Math.round(vC.z * 10)}`;
        for (const k of [ka, kb, kc]) {
          const prev = vertOwner.get(k);
          if (prev !== undefined) union(globalTri, prev);
          else vertOwner.set(k, globalTri);
        }

        triMinY[globalTri] = Math.min(vA.y, vB.y, vC.y);
        triMaxY[globalTri] = Math.max(vA.y, vB.y, vC.y);
        triMinX[globalTri] = Math.min(vA.x, vB.x, vC.x);
        triMaxX[globalTri] = Math.max(vA.x, vB.x, vC.x);
        triMinZ[globalTri] = Math.min(vA.z, vB.z, vC.z);
        triMaxZ[globalTri] = Math.max(vA.z, vB.z, vC.z);
        triIsRoofMat[globalTri] = isRoofMat;
      }
    }
  }

  const compMinY = new Float32Array(totalTris);
  const compMaxY = new Float32Array(totalTris);
  const compMinX = new Float32Array(totalTris);
  const compMaxX = new Float32Array(totalTris);
  const compMinZ = new Float32Array(totalTris);
  const compMaxZ = new Float32Array(totalTris);
  const compHasNonRoof = new Uint8Array(totalTris);
  compMinY.fill(Infinity);
  compMaxY.fill(-Infinity);
  compMinX.fill(Infinity);
  compMaxX.fill(-Infinity);
  compMinZ.fill(Infinity);
  compMaxZ.fill(-Infinity);
  const rootsSet = new Set<number>();

  for (let i = 0; i < totalTris; i++) {
    if (i % 1024 === 0) yield;
    const r = find(i);
    rootsSet.add(r);
    if (triMinY[i]! < compMinY[r]!) compMinY[r] = triMinY[i]!;
    if (triMaxY[i]! > compMaxY[r]!) compMaxY[r] = triMaxY[i]!;
    if (triMinX[i]! < compMinX[r]!) compMinX[r] = triMinX[i]!;
    if (triMaxX[i]! > compMaxX[r]!) compMaxX[r] = triMaxX[i]!;
    if (triMinZ[i]! < compMinZ[r]!) compMinZ[r] = triMinZ[i]!;
    if (triMaxZ[i]! > compMaxZ[r]!) compMaxZ[r] = triMaxZ[i]!;
    if (!triIsRoofMat[i]) compHasNonRoof[r] = 1;
  }

  const grounded: Array<{ minX: number; maxX: number; minZ: number; maxZ: number; maxY: number }> = [];
  for (const r of rootsSet) {
    if (compMinY[r]! < 3.0) {
      grounded.push({
        minX: compMinX[r]! - 1.5,
        maxX: compMaxX[r]! + 1.5,
        minZ: compMinZ[r]! - 1.5,
        maxZ: compMaxZ[r]! + 1.5,
        maxY: compMaxY[r]!,
      });
    }
  }

  const compRemove = new Uint8Array(totalTris);
  let anyRemoved = false;
  for (const r of rootsSet) {
    if (compMinY[r]! < 3.0) continue;
    const cx = (compMinX[r]! + compMaxX[r]!) * 0.5;
    const cz = (compMinZ[r]! + compMaxZ[r]!) * 0.5;
    const baseY = compMinY[r]!;
    const supported = grounded.some(
      (g) => cx >= g.minX && cx <= g.maxX && cz >= g.minZ && cz <= g.maxZ && g.maxY >= baseY - 2.0,
    );
    if (supported) continue;
    const isRoofOnly = compHasNonRoof[r] === 0;
    const thickness = compMaxY[r]! - baseY;
    const spanX = compMaxX[r]! - compMinX[r]!;
    const spanZ = compMaxZ[r]! - compMinZ[r]!;
    if (isRoofOnly || thickness < 2.4 || (spanX < 22 && spanZ < 22)) {
      compRemove[r] = 1;
      anyRemoved = true;
    }
  }
  if (!anyRemoved) return;
  const updates: Array<() => void> = [];

  for (const entry of entries) {
    const { node, geom, index, groups } = entry;
    const triAt = (t: number, k: number) => (index ? index.getX(t * 3 + k) : t * 3 + k);
    const kept: number[] = [];
    const nextGroups: Array<{ start: number; count: number; materialIndex?: number }> = [];
    let removedAny = false;
    let globalTri = entry.baseTri;
    for (const group of groups) {
      const startTri = Math.floor(group.start / 3);
      const triCount = Math.floor(group.count / 3);
      const groupStart = kept.length;
      for (let t = 0; t < triCount; t++, globalTri++) {
        if (t % 384 === 0) yield;
        if (compRemove[find(globalTri)]) {
          removedAny = true;
          continue;
        }
        kept.push(
          triAt(startTri + t, 0),
          triAt(startTri + t, 1),
          triAt(startTri + t, 2),
        );
      }
      const count = kept.length - groupStart;
      if (count > 0) nextGroups.push({ start: groupStart, count, materialIndex: group.materialIndex });
    }
    if (!removedAny) continue;
    updates.push(() => {
      if (kept.length === 0) {
        node.visible = false;
        return;
      }
      geom.disposeBoundsTree?.();
      geom.setIndex(kept);
      geom.clearGroups();
      for (const group of nextGroups) geom.addGroup(group.start, group.count, group.materialIndex ?? 0);
    });
  }
  for (const apply of updates) apply();
  if (updates.length) {
    root.userData.meshPresenceCache = undefined;
    punchCounter++;
  }
}

function pruneFloatingRooftopComponents(root: THREE.Object3D): void {
  for (const _ of pruneFloatingRooftopSteps(root)) { /* complete initial block preparation */ }
}

function disposeObject3D(obj: THREE.Object3D, sharedTextures?: ReadonlySet<THREE.Texture>): void {
  obj.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    node.geometry?.dispose();
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    for (const m of mats) {
      if (!m) continue;
      const std = m as THREE.MeshStandardMaterial;
      if (std.map && !sharedTextures?.has(std.map)) std.map.dispose();
      if (std.normalMap && !sharedTextures?.has(std.normalMap)) std.normalMap.dispose();
      if (std.roughnessMap && !sharedTextures?.has(std.roughnessMap)) std.roughnessMap.dispose();
      if (std.emissiveMap && !sharedTextures?.has(std.emissiveMap)) {
        std.emissiveMap.dispose();
      }
      std.dispose();
    }
  });
}

/**
 * O(1) 3x3 spatial-grid streamer for Draco-compressed 2km x 2km 1:1 exact-footprint
 * Blender-baked GBA Pro Blocks (scales seamlessly to all 5,321 tiles / 353,198 buildings
 * with constant VRAM via LRU eviction and only ~5 draw calls per block!).
 */
export function createGbaProBlocksLayer(
  scene: THREE.Scene,
  warmObject?: (object: THREE.Object3D, onReady: () => void, priority?: boolean) => void,
  frameCallbacks = browserFrameCallbacks,
  facades?: BuildingMaterials,
): GbaProBlocksLayer {
  const root = new THREE.Group();
  root.name = "world2-gba-pro-blocks";
  root.visible = false;
  scene.add(root);

  const loader = createGLTFLoader();
  const metaByCell = new Map<string, ProBlockMeta>();
  const loadedEntries = new Map<
    string,
    {
      meta: ProBlockMeta;
      holder: THREE.Group;
      loaded: boolean;
      loading: boolean;
      lastUsed: number;
      punchedRoadRev: number;
      punchedExclRev: number;
    }
  >();
  // One worker for all tiles. Copy only the current job so live GLB buffers stay attached.
  type RoofJob = { geometry: THREE.BufferGeometry; index: THREE.BufferAttribute | null; done(): void };
  let roofWorker: Worker | null = null;
  let roofWorkerUnavailable = false;
  let buildingRoofJob: RoofJob | undefined;
  const pendingRoofJobs: RoofJob[] = [];
  const roofProfile = { prepared: 0, syncBuilds: 0, maxSyncMs: 0 };
  const pumpRoofQueue = (): void => {
    if (!roofWorker || buildingRoofJob || pendingRoofJobs.length === 0) return;
    const job = buildingRoofJob = pendingRoofJobs.shift()!;
    const attribute = job.geometry.getAttribute("position");
    const position = Float32Array.from(attribute.array);
    const index = job.index ? Uint32Array.from(job.index.array) : null;
    const transfers = index ? [position.buffer, index.buffer] : [position.buffer];
    roofWorker.postMessage({ position, index, groups: job.geometry.groups }, transfers);
  };
  const stopRoofWorker = () => {
    roofWorker?.terminate();
    roofWorker = null;
    roofWorkerUnavailable = true;
    buildingRoofJob?.done();
    buildingRoofJob = undefined;
    for (const job of pendingRoofJobs.splice(0)) job.done();
  };
  const queueRoofBvh = (geometry: THREE.BufferGeometry): Promise<void> => {
    const position = geometry.getAttribute("position");
    if (!position || !(position instanceof THREE.BufferAttribute) || position.itemSize !== 3 ||
        position.count < 24 || position.normalized || geometry.boundsTree || roofWorkerUnavailable) return Promise.resolve();
    if (!roofWorker) {
      try {
        roofWorker = new Worker(new URL("./proBlockBvh.worker.ts", import.meta.url), { type: "module" });
        roofWorker.onmessage = ({ data }: MessageEvent<SerializedBVH | null>) => {
          const job = buildingRoofJob;
          buildingRoofJob = undefined;
          if (!job) return;
          try {
            if (data && job.geometry.index === job.index && !job.geometry.boundsTree) {
              job.geometry.boundsTree = MeshBVH.deserialize(data, job.geometry, { setIndex: false });
              roofProfile.prepared++;
            }
          } finally {
            job.done();
            pumpRoofQueue();
          }
        };
        roofWorker.onerror = stopRoofWorker;
      } catch {
        roofWorkerUnavailable = true;
        return Promise.resolve();
      }
    }
    return new Promise((done) => {
      pendingRoofJobs.push({ geometry, index: geometry.index, done });
      pumpRoofQueue();
    });
  };
  let roadGrid: RoadCorridorGrid | null = null;
  let excludedBoxes: readonly ExcludedBuildingBox[] = [];
  let excludedRev = -1;

  let cellSizeM = 2000;
  let disposed = false;
  let manifestLoaded = false;
  let manifestRequested = false;
  let currentNight = 0;
  let tickSeq = 0;
  let lastCellKey = "";

  // Shared O(1) uniform driving the world-space architectural night-window GLSL shader
  const nightUniform: NightWindowUniform = { value: 0 };

  const texLoader = typeof document !== "undefined" ? new THREE.TextureLoader() : null;
  const loadAcgPack = (style: "office" | "commercial" | "residential", repU: number, repV: number) => {
    if (!texLoader) return null;
    const loadMap = (channel: "color" | "rough" | "normal") => {
      const texture = texLoader.load(`./textures/ambientcg/${style}_${channel}.jpg?v=3`);
      texture.colorSpace = channel === "color" ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(repU, repV);
      texture.anisotropy = channel === "color" ? 4 : 2;
      return texture;
    };
    return { map: loadMap("color"), roughnessMap: loadMap("rough"), normalMap: loadMap("normal") };
  };
  // Exact 1:1 real-world UV scaling for 1024x1024 Skyworth-grade GBA Pro-Block PBR maps
  // (where 1.0 UV = 16m wide x 20m tall -> ~3.1m-3.4m crisp real-world floor height):
  const sharedAcgTextures = new Set<THREE.Texture>();
  const createAcgPacks = () => {
    const packs = {
      office: loadAcgPack("office", 0.72, 0.78),
      commercial: loadAcgPack("commercial", 0.80, 0.92),
      residential: loadAcgPack("residential", 0.88, 0.78),
    };
    for (const pack of Object.values(packs)) {
      if (!pack) continue;
      sharedAcgTextures.add(pack.map);
      sharedAcgTextures.add(pack.roughnessMap);
      sharedAcgTextures.add(pack.normalMap);
    }
    return packs;
  };
  let acgPacks: ReturnType<typeof createAcgPacks> | undefined;
  const facadeBenchmark = typeof window !== "undefined"
    ? new URLSearchParams(window.location.search).get("world2FacadeBench")
    : null;
  // Baked walls use 16 m horizontal and 20 m vertical UV units. Reuse the
  // street facade tiles at their native bay size when the Hong Kong tile
  // replaces a streamed facade. The old stone packs had no windows.
  const streetFacadeTextures = new Set<THREE.Texture>();
  const streetFacadePacks = new Map<THREE.MeshStandardMaterial, {
    map: THREE.Texture | null; roughnessMap: THREE.Texture | null; bumpMap: THREE.Texture | null;
  }>();
  const streetFacadePack = (source: THREE.MeshStandardMaterial) => {
    const cached = streetFacadePacks.get(source);
    if (cached) return cached;
    const tile = (texture: THREE.Texture | null) => {
      if (!texture) return null;
      const copy = texture.clone();
      copy.wrapS = copy.wrapT = THREE.RepeatWrapping;
      copy.repeat.set(16 / FACADE_TILE, 20 / FACADE_TILE);
      copy.needsUpdate = true;
      streetFacadeTextures.add(copy);
      sharedAcgTextures.add(copy);
      return copy;
    };
    const pack = { map: tile(source.map), roughnessMap: tile(source.roughnessMap), bumpMap: tile(source.bumpMap) };
    streetFacadePacks.set(source, pack);
    return pack;
  };

  // Regional architectural color harmony across all 11 GBA cities (subtle PBR albedo tinting
  // on top of 2K ambientCG facade textures — zero extra VRAM, zero extra draw calls!)
  const REGION_RESIDENTIAL_TINT: Partial<Record<WorldRegionId, number>> = {
    mo: 0xfdf1df, // Macau Portuguese warm ochre-cream
    hk: 0xf2f6fb, // Hong Kong crisp harbour pearl-silver
    gz: 0xf9f3e8, // Guangzhou Lingnan warm sandstone
    fs: 0xf7f2e7, // Foshan heritage limestone
    jm: 0xf6efe3, // Jiangmen Diaolou warm plaster
    zh: 0xf5f9fd, // Zhuhai coastal ivory
    sz: 0xf6f9fc, // Shenzhen modern coastal white
  };

  const applyNightToGroup = (group: THREE.Object3D, region?: WorldRegionId) => {
    const resTint = (region && REGION_RESIDENTIAL_TINT[region]) ?? 0xf7f8fa;
    group.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (!std || !("emissive" in std)) continue;
        const name = (std.name || "").toLowerCase();
        const isRoof = name.includes("roof") || name.includes("cap") || name.includes("slab");
        const isCommercial = !isRoof && /commercial|retail|mall|shop/.test(name);
        const isEmerald = !isRoof && (name.includes("emerald") || isCommercial);
        const isGlass = !isRoof && !isEmerald && (name.includes("glass") || name.includes("curtain") || name.includes("window") || name.includes("office"));
        const isCoolStone = !isRoof && !isEmerald && !isGlass && name.includes("cool");
        // Force FrontSide culling so adjacent party walls & interior backfaces never Z-fight
        // (Blender exports doubleSided by default) and fragment fillrate stays lean.
        std.side = THREE.FrontSide;
        // Apply depth bias to the material. Offsetting individual triangles in
        // the mesh can split a continuous wall at a UV or normal seam.
        std.polygonOffset = true;
        if (isRoof) {
          std.polygonOffsetFactor = -0.4;
          std.polygonOffsetUnits = -0.5;
        } else if (isGlass) {
          std.polygonOffsetFactor = -1.6;
          std.polygonOffsetUnits = -6;
        } else if (isEmerald) {
          std.polygonOffsetFactor = -1.2;
          std.polygonOffsetUnits = -4;
        } else if (isCoolStone) {
          std.polygonOffsetFactor = -0.9;
          std.polygonOffsetUnits = -2.5;
        } else {
          std.polygonOffsetFactor = -0.6;
          std.polygonOffsetUnits = -1;
        }
        if (isRoof) {
          std.color.setHex(0x5c6470);
          std.roughness = 0.88;
          std.metalness = 0.04;
          std.envMapIntensity = 0.45;
          std.needsUpdate = true;
          continue;
        }
        if (region === "hk" && facades && facadeBenchmark !== "legacy") {
          const source = isEmerald ? facades.commercial : isGlass ? facades.office : facades.residential;
          const pack = streetFacadePack(source);
          if (std.map && !sharedAcgTextures.has(std.map)) std.map.dispose();
          if (std.normalMap && !sharedAcgTextures.has(std.normalMap)) std.normalMap.dispose();
          if (std.roughnessMap && !sharedAcgTextures.has(std.roughnessMap)) std.roughnessMap.dispose();
          std.color.setHex(isGlass ? 0xe6f2ff : isEmerald ? 0xfaf2e4 : resTint);
          std.map = pack.map;
          std.roughnessMap = facadeBenchmark === "light" ? null : pack.roughnessMap;
          std.bumpMap = facadeBenchmark === "light" ? null : pack.bumpMap;
          std.bumpScale = 0.04;
          std.normalMap = null;
          std.roughness = 0.72;
          std.metalness = isGlass ? 0.30 : 0.16;
          std.envMapIntensity = isGlass ? 1.25 : 0.85;
          attachWorldSpaceNightWindows(std, nightUniform, isGlass ? 1.28 : 0.94, isCommercial ? "shop" : "entry");
          std.needsUpdate = true;
          continue;
        }
        acgPacks ??= createAcgPacks();
        const pack = isEmerald ? acgPacks.commercial : isGlass ? acgPacks.office : acgPacks.residential;
        if (pack) {
          if (std.map && std.map !== pack.map) std.map.dispose();
          if (std.roughnessMap && std.roughnessMap !== pack.roughnessMap) std.roughnessMap.dispose();
          std.color.setHex(isGlass ? 0xe6f2ff : isEmerald ? 0xfaf2e4 : resTint);
          std.map = pack.map;
          if (std.normalMap && !sharedAcgTextures.has(std.normalMap)) std.normalMap.dispose();
          std.normalMap = pack.normalMap;
          // Crisp architectural window-recess & masonry normal depth across all 352,987 GBA Pro-Block buildings
          std.normalScale.set(isGlass ? 0.54 : isEmerald ? 0.72 : 0.96, isGlass ? 0.54 : isEmerald ? 0.72 : 0.96);
          std.roughnessMap = pack.roughnessMap;
          std.metalnessMap = null;
          std.roughness = 1.0; // driven per-pixel by roughnessMap (glossy glass vs matte concrete mullions)
          // Keep residential masonry authentically matte (0.04) while glass curtain walls catch sky reflections
          std.metalness = isGlass ? 0.44 : isEmerald ? 0.30 : 0.04;
          std.envMapIntensity = isGlass ? 1.72 : isEmerald ? 1.32 : 0.72;
          std.needsUpdate = true;
        }
        attachWorldSpaceNightWindows(std, nightUniform, isGlass ? 1.28 : 0.94, isCommercial ? "shop" : "entry");
      }
    });
  };

  const ensureManifest = () => {
    if (manifestLoaded || manifestRequested || disposed) return;
    manifestRequested = true;
    void loadProBlocksManifest().then((manifest) => {
      if (disposed || !manifest) return;
      cellSizeM = manifest.cellSizeM || 2000;
      metaByCell.clear();
      for (const meta of manifest.blocks) {
        metaByCell.set(`${meta.tx}_${meta.tz}`, meta);
      }
      manifestLoaded = true;
      lastCellKey = "";
    });
  };

  const evictIfNeeded = () => {
    const MAX_CACHED_BLOCKS = 25;
    if (loadedEntries.size <= MAX_CACHED_BLOCKS) return;
    const candidates = [...loadedEntries.entries()]
      .filter(([, e]) => !e.holder.visible && !e.loading)
      .sort((a, b) => a[1].lastUsed - b[1].lastUsed);
    for (const [key, entry] of candidates) {
      if (loadedEntries.size <= MAX_CACHED_BLOCKS) break;
      disposeObject3D(entry.holder, sharedAcgTextures);
      entry.holder.removeFromParent();
      loadedEntries.delete(key);
    }
  };

  let activeLoads = 0;
  const MAX_CONCURRENT_LOADS = 2;
  const pendingQueue: Array<{ key: string; meta: ProBlockMeta; distSq: number }> = [];

  const pumpQueue = () => {
    if (disposed) return;
    while (activeLoads < MAX_CONCURRENT_LOADS && pendingQueue.length > 0) {
      pendingQueue.sort((a, b) => a.distSq - b.distSq);
      const next = pendingQueue.shift()!;
      const entry = loadedEntries.get(next.key);
      if (!entry || entry.loaded || entry.loading || !entry.holder.visible) continue;
      entry.loading = true;
      activeLoads++;
      const targetEntry = entry;
      const key = next.key;
      loader.load(
        next.meta.url,
        (gltf) => {
          if (disposed || !loadedEntries.has(key)) {
            activeLoads--;
            targetEntry.loading = false;
            disposeObject3D(gltf.scene);
            pumpQueue();
            return;
          }
          gltf.scene.traverse((node) => {
            if (node instanceof THREE.Mesh) {
              node.castShadow = false;
              // Skip 9-tap PCFSoftShadowMap sampling on glass skyscraper facades (huge GPU fillrate win)
              node.receiveShadow = false;
            }
            node.updateMatrix();
            node.matrixAutoUpdate = false;
          });
          applyNightToGroup(gltf.scene, next.meta.region);
          // A 2 km tile carries many PBR maps. Prepare its textures and
          // material programs during idle time before the first visible draw.
          // Keep the tile hidden while warmup is queued so its first frame
          // cannot synchronously upload the entire asset bundle.
          gltf.scene.visible = false;
          targetEntry.holder.add(gltf.scene);
          const finishLoad = () => {
            activeLoads--;
            targetEntry.loading = false;
            if (disposed || !loadedEntries.has(key)) {
              gltf.scene.removeFromParent();
              disposeObject3D(gltf.scene);
              pumpQueue();
              return;
            }
            gltf.scene.visible = true;
            targetEntry.holder.updateMatrixWorld(true);
            delete targetEntry.holder.userData.meshPresenceCache;
            targetEntry.loaded = true;
            if (targetEntry.holder.visible) punchCounter++;
            evictIfNeeded();
            pumpQueue();
          };
          const preparePassages = function* () {
            const half = cellSizeM / 2;
            const { originX, originZ } = next.meta;
            if (!overlapsPodiumVehiclePassages({
              minX: originX - half, maxX: originX + half, minZ: originZ - half, maxZ: originZ + half,
            })) return;
            targetEntry.holder.updateMatrixWorld(true);
            const meshes: THREE.Mesh[] = [];
            targetEntry.holder.traverse((node) => { if (node instanceof THREE.Mesh) meshes.push(node); });
            for (const mesh of meshes) {
              const original = mesh.geometry;
              const open = yield* cutPodiumVehiclePassageSteps(original, mesh.matrixWorld);
              if (open === original) continue;
              mesh.geometry = open;
              original.dispose();
            }
          };
          const cutsAreCurrent = () => targetEntry.punchedRoadRev === (roadGrid?.revision ?? -1)
            && targetEntry.punchedExclRev === excludedRev;
          const updateTileCuts = function* () {
            const grid = roadGrid;
            if (grid && targetEntry.punchedRoadRev !== grid.revision) {
              yield* punchRoadCorridorSteps(targetEntry.holder, grid);
            }
            targetEntry.punchedRoadRev = grid?.revision ?? -1;
            const revision = excludedRev;
            if (excludedBoxes.length && targetEntry.punchedExclRev !== revision) {
              punchExcludedBuildings(targetEntry.holder, excludedBoxes);
            }
            targetEntry.punchedExclRev = revision;
          };
          const prepareNewTile = function* () {
            const excl = overlappingExclusions(next.meta.originX, next.meta.originZ, cellSizeM);
            if (excl.length > 0) punchExcludedParcels(targetEntry.holder, excl);
            yield;
            yield* updateTileCuts();
            yield;
            yield* separateCoplanarBuildingSteps(targetEntry.holder);
            yield* pruneFloatingRooftopSteps(targetEntry.holder);
            yield* preparePassages();
          };
          const runSlices = (work: Generator<void>, complete: () => void) => {
            const advance = () => {
              if (disposed || loadedEntries.get(key) !== targetEntry) return;
              const deadline = performance.now() + 1.6;
              let step = work.next();
              while (!step.done && performance.now() < deadline) step = work.next();
              if (step.done) complete();
              else frameCallbacks.request(advance);
            };
            frameCallbacks.request(advance);
          };
          const prepareGpu = () => {
            if (!cutsAreCurrent()) {
              // Road data can stream while the tile is hidden. Apply its latest
              // cut before publishing a building that would overlap a road.
              const latestCuts = function* () {
                yield* updateTileCuts();
                yield* pruneFloatingRooftopSteps(targetEntry.holder);
              };
              runSlices(latestCuts(), prepareGpu);
              return;
            }
            const geometries = new Set<THREE.BufferGeometry>();
            gltf.scene.traverse((node) => { if (node instanceof THREE.Mesh) geometries.add(node.geometry); });
            const roofReady = Promise.all([...geometries].map(queueRoofBvh));
            const showTile = () => {
              void roofReady.then(() => {
                if (disposed) return;
                if (cutsAreCurrent()) finishLoad();
                else prepareGpu();
              });
            };
            if (warmObject) warmObject(gltf.scene, showTile, true);
            else showTile();
          };
          // Keep the load slot and the tile hidden until geometry, shaders and
          // roof queries are ready. No partially cut tile is exposed.
          runSlices(prepareNewTile(), prepareGpu);
        },
        undefined,
        (err) => {
          activeLoads = Math.max(0, activeLoads - 1);
          targetEntry.loading = false;
          console.warn(`[world2] Failed to load Pro Block ${key}:`, err);
          pumpQueue();
        },
      );
    }
  };

  const enqueueCellLoad = (key: string, meta: ProBlockMeta, distSq: number) => {
    let entry = loadedEntries.get(key);
    if (!entry) {
      const holder = new THREE.Group();
      holder.name = `pro-block-${key}`;
      holder.position.set(meta.originX, 0, meta.originZ);
      holder.visible = true;
      root.add(holder);
      entry = { meta, holder, loaded: false, loading: false, lastUsed: tickSeq, punchedRoadRev: -1, punchedExclRev: -1 };
      loadedEntries.set(key, entry);
    }
    if (entry.loaded && !entry.holder.visible) punchCounter++;
    entry.holder.visible = true;
    entry.lastUsed = tickSeq;
    if (entry.loaded && excludedBoxes.length && entry.punchedExclRev !== excludedRev) {
      punchExcludedBuildings(entry.holder, excludedBoxes);
      pruneFloatingRooftopComponents(entry.holder);
      entry.punchedExclRev = excludedRev;
    }
    if (entry.loaded || entry.loading || disposed) return;
    const existing = pendingQueue.find((q) => q.key === key);
    if (existing) {
      existing.distSq = distSq;
    } else {
      pendingQueue.push({ key, meta, distSq });
    }
  };

  return {
    update(focus, enabled, enabledRegions = null) {
      if (root.visible !== enabled) punchCounter++;
      root.visible = enabled;
      if (!enabled) return;
      if (!manifestLoaded) {
        ensureManifest();
        return;
      }
      const cx = Math.floor(focus.x / cellSizeM);
      const cz = Math.floor(focus.z / cellSizeM);
      const regionSig = enabledRegions ? [...enabledRegions].sort().join(",") : "*";
      const cellKey = `${cx}_${cz}|${regionSig}`;
      if (cellKey === lastCellKey) return;
      lastCellKey = cellKey;
      punchCounter++;
      tickSeq++;

      // Cap visible 2km×2km Pro Blocks by density:
      // - Ultra-dense HK/Macau tiles (>=1400 buildings in a single 2km×2km tile!): 1 block (already ~2,000-2,861 buildings!)
      // - Dense CBD tiles (>=600 buildings/tile): 2 blocks
      // - Standard tiles: 3 blocks
      const activeKeys = new Set<string>();
      const centerMeta = metaByCell.get(`${cx}_${cz}`);
      const MAX_VISIBLE_BLOCKS = centerMeta && centerMeta.buildingCount >= 1400
        ? 1
        : centerMeta && centerMeta.buildingCount >= 600
          ? 2
          : 3;
      const candidates: Array<{ k: string; meta: ProBlockMeta; distSq: number }> = [];
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const k = `${cx + dx}_${cz + dz}`;
          const meta = metaByCell.get(k);
          if (!meta) continue;
          if (enabledRegions && !enabledRegions.has(meta.region)) continue;
          const ddx = meta.originX - focus.x;
          const ddz = meta.originZ - focus.z;
          const distSq = ddx * ddx + ddz * ddz;
          candidates.push({ k, meta, distSq });
        }
      }
      candidates.sort((a, b) => a.distSq - b.distSq);
      for (let i = 0; i < Math.min(MAX_VISIBLE_BLOCKS, candidates.length); i++) {
        const c = candidates[i]!;
        activeKeys.add(c.k);
        enqueueCellLoad(c.k, c.meta, c.distSq);
      }
      pumpQueue();

      for (const [k, entry] of loadedEntries) {
        if (!activeKeys.has(k) && entry.holder.visible) {
          if (entry.loaded) punchCounter++;
          entry.holder.visible = false;
        }
      }
      evictIfNeeded();
    },
    setRoadCorridors(roads: readonly SliceRoad[], revision: number) {
      if (roadGrid && roadGrid.revision === revision) return;
      roadGrid = buildRoadCorridorGrid(roads, revision);
      // Punch at most 1 already-loaded visible block per frame via rAF so crossing a tile
      // boundary NEVER causes a synchronous multi-block driving stutter!
      const pendingBlocks: Array<{ holder: THREE.Group; punchedRoadRev: number }> = [];
      for (const entry of loadedEntries.values()) {
        if (!entry.loaded || !entry.holder.visible || entry.punchedRoadRev === revision) continue;
        pendingBlocks.push(entry);
      }
      if (!pendingBlocks.length) return;
      const gridSnapshot = roadGrid;
      let active: { entry: (typeof pendingBlocks)[number]; steps: Generator<void>; exclusionRevision: number } | null = null;
      const runOne = () => {
        if (disposed || roadGrid !== gridSnapshot) return;
        if (active && (active.entry.holder.parent !== root || !active.entry.holder.visible || active.exclusionRevision !== excludedRev)) {
          if (active.entry.holder.parent === root && active.entry.holder.visible) pendingBlocks.unshift(active.entry);
          active = null;
        }
        if (!active) {
          const entry = pendingBlocks.shift();
          if (entry?.holder.parent === root && entry.holder.visible) {
            const work = function* () {
              yield* punchRoadCorridorSteps(entry.holder, gridSnapshot);
              yield;
              yield* pruneFloatingRooftopSteps(entry.holder);
            };
            active = { entry, steps: work(), exclusionRevision: excludedRev };
          }
        }
        if (active) {
          const deadline = performance.now() + 2.2;
          let step = active.steps.next();
          while (!step.done && performance.now() < deadline) step = active.steps.next();
          if (step.done) {
            active.entry.punchedRoadRev = revision;
            active = null;
          }
        }
        if (active || pendingBlocks.length) frameCallbacks.request(runOne);
      };
      if (typeof requestAnimationFrame === "function") frameCallbacks.request(runOne);
      else for (const entry of pendingBlocks) {
        punchRoadCorridors(entry.holder, gridSnapshot);
        pruneFloatingRooftopComponents(entry.holder);
        entry.punchedRoadRev = revision;
      }
    },
    setExcludedBuildings(boxes: readonly ExcludedBuildingBox[], revision: number) {
      if (excludedRev === revision) return;
      excludedBoxes = boxes;
      excludedRev = revision;
      if (!boxes.length) return;
      for (const entry of loadedEntries.values()) {
        if (!entry.loaded || !entry.holder.visible || entry.punchedExclRev === revision) continue;
        punchExcludedBuildings(entry.holder, boxes);
        pruneFloatingRooftopComponents(entry.holder);
        entry.punchedExclRev = revision;
      }
    },
    get punchRevision() {
      return punchCounter;
    },
    roofBvhStats() {
      return { ...roofProfile, pending: pendingRoofJobs.length + Number(Boolean(buildingRoofJob)) };
    },
    punchedGroundBoxesNear(x: number, z: number, radius: number) {
      const out: PunchedGroundComponent[] = [];
      if (!root.visible) return out;
      for (const entry of loadedEntries.values()) {
        if (!entry.loaded || !entry.holder.visible) continue;
        const boxes = entry.holder.userData.punchedGroundBoxes as PunchedGroundComponent[] | undefined;
        if (!boxes) continue;
        for (const b of boxes) {
          if (b.maxX < x - radius || b.minX > x + radius || b.maxZ < z - radius || b.minZ > z + radius) continue;
          out.push(b);
        }
      }
      return out;
    },
    hasActiveBlockNear(x: number, z: number): boolean {
      if (!root.visible || !manifestLoaded) return false;
      const cx = Math.floor(x / cellSizeM);
      const cz = Math.floor(z / cellSizeM);
      const entry = loadedEntries.get(`${cx}_${cz}`);
      return Boolean(entry && entry.holder.visible && entry.loaded);
    },
    hasPlannedBlockAt(x: number, z: number, regions?: ReadonlySet<WorldRegionId> | null): boolean {
      if (!manifestLoaded) return true;
      const meta = metaByCell.get(`${Math.floor(x / cellSizeM)}_${Math.floor(z / cellSizeM)}`);
      return Boolean(meta && (!regions || regions.has(meta.region)));
    },
    hasVisibleMeshAt(x: number, z: number): boolean {
      return this.roofHeightAt(x, z) !== undefined;
    },
    overlapsGroundRoad(footprint) {
      const grid = roadGrid;
      if (!grid) return false;
      return footprint.some(([x, z], i) => {
        const [nextX, nextZ] = footprint[(i + 1) % footprint.length]!;
        return pointOnRoadCorridor(x, z, grid) || edgeCrossesRoadCorridor(x, z, nextX, nextZ, grid);
      });
    },
    roofHeightAt(x: number, z: number): number | undefined {
      if (!root.visible || !manifestLoaded) return undefined;
      const cx = Math.floor(x / cellSizeM);
      const cz = Math.floor(z / cellSizeM);
      const entry = loadedEntries.get(`${cx}_${cz}`);
      if (!entry || !entry.holder.visible || !entry.loaded) return undefined;
      if (!entry.holder.userData.worldMatrixSynced) {
        entry.holder.updateMatrixWorld(true);
        entry.holder.userData.worldMatrixSynced = true;
      }
      const cacheKey = `${x},${z}`;
      const cached = (entry.holder.userData.meshPresenceCache as Map<string, number | undefined> | undefined);
      if (cached?.has(cacheKey)) return cached.get(cacheKey);
      installMeshBvh();
      const ray = new THREE.Raycaster(new THREE.Vector3(x, 1000, z), new THREE.Vector3(0, -1, 0), 0.1, 1015);
      ray.firstHitOnly = true;
      const hits: THREE.Intersection[] = [];
      entry.holder.traverseVisible((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        const geometry = node.geometry;
        if (!geometry.boundsTree) {
          const start = performance.now();
          ensureObjectBvh(node, true);
          if (geometry.boundsTree) {
            roofProfile.syncBuilds++;
            roofProfile.maxSyncMs = Math.max(roofProfile.maxSyncMs, performance.now() - start);
          }
        }
        ray.intersectObject(node, false, hits);
      });
      const found = hits[0]?.point.y;
      const map = cached ?? new Map<string, number | undefined>();
      if (map.size > 4000) map.clear();
      map.set(cacheKey, found);
      entry.holder.userData.meshPresenceCache = map;
      return found;
    },
    setNightFactor(night: number) {
      const clamped = Math.max(0, Math.min(1, night));
      if (Math.abs(clamped - currentNight) < 0.015) return;
      currentNight = clamped;
      nightUniform.value = clamped;
    },
    dispose() {
      disposed = true;
      stopRoofWorker();
      for (const entry of loadedEntries.values()) {
        disposeObject3D(entry.holder, sharedAcgTextures);
      }
      loadedEntries.clear();
      for (const texture of streetFacadeTextures) texture.dispose();
      streetFacadeTextures.clear();
      streetFacadePacks.clear();
      for (const texture of sharedAcgTextures) texture.dispose();
      metaByCell.clear();
      root.removeFromParent();
    },
  };
}
