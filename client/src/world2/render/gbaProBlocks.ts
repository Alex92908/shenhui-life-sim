import * as THREE from "three";
import { createGLTFLoader } from "../gameplay/modelLoader";
import type { SliceRoad, WorldRegionId } from "../cityData";
import { roadWidth } from "./roads";
import { attachWorldSpaceNightWindows, type NightWindowUniform } from "./nightBuildingShader";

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

export interface GbaProBlocksLayer {
  update(
    focus: { x: number; z: number },
    enabled: boolean,
    enabledRegions?: ReadonlySet<WorldRegionId> | null,
  ): void;
  setRoadCorridors?(roads: readonly SliceRoad[], revision: number): void;
  setExcludedBuildings?(boxes: readonly ExcludedBuildingBox[], revision: number): void;
  hasActiveBlockNear(x: number, z: number): boolean;
  /** Bumped whenever a loaded block visually punches out more ground-level buildings. */
  readonly punchRevision?: number;
  /** Tight XZ bounds of ground-level building components that were visually removed (road-corridor punch). */
  punchedGroundBoxesNear?(x: number, z: number, radius: number): ExcludedBuildingBox[];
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

// Same parcel as BESPOKE_EXCLUSIONS / isBespokeLandmarkOccupied. The baked tiles
// predate that box, so the shells are cut out when a tile loads.
const WOW_PARK = { minX: 1880.9 - 330, maxX: 1880.9 + 330, minZ: 1349 - 335, maxZ: 1349 + 335 };

function tileOverlapsWowPark(originX: number, originZ: number, cell: number): boolean {
  const half = cell / 2;
  return originX + half > WOW_PARK.minX && originX - half < WOW_PARK.maxX && originZ + half > WOW_PARK.minZ && originZ - half < WOW_PARK.maxZ;
}

function punchWowPark(root: THREE.Object3D): void {
  const { minX, maxX, minZ, maxZ } = WOW_PARK;
  root.updateWorldMatrix(true, true);
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const geom = node.geometry;
    const pos = geom.getAttribute("position");
    if (!pos) return;
    const e = node.matrixWorld.elements;
    const inside = (vi: number) => {
      const x = pos.getX(vi);
      const y = pos.getY(vi);
      const z = pos.getZ(vi);
      const wx = e[0] * x + e[4] * y + e[8] * z + e[12];
      const wz = e[2] * x + e[6] * y + e[10] * z + e[14];
      return wx > minX && wx < maxX && wz > minZ && wz < maxZ;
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
        if (inside(a) && inside(b) && inside(c)) continue;
        kept.push(a, b, c);
      }
      const count = kept.length - groupStart;
      if (count > 0) nextGroups.push({ start: groupStart, count, materialIndex: group.materialIndex });
    }
    if (kept.length === (index ? index.count : pos.count)) return;
    if (kept.length === 0) {
      node.visible = false;
      return;
    }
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
function punchRoadCorridors(root: THREE.Object3D, grid: RoadCorridorGrid): void {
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
  const punched = ((root.userData.punchedGroundBoxes as ExcludedBuildingBox[] | undefined) ??= []);
  for (const r of rootsSet) {
    if (!compRemove[r] || compMinY[r]! >= 5.5) continue;
    punched.push({ minX: compMinX[r]!, maxX: compMaxX[r]!, minZ: compMinZ[r]!, maxZ: compMaxZ[r]! });
  }
  punchCounter++;

  // Pass 3: Rebuild each mesh's index buffer keeping only intact non-colliding building components
  for (const entry of entries) {
    const { node, geom, index, groups } = entry;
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
        const r = find(globalTri);
        if (compRemove[r]) {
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
      node.visible = false;
      continue;
    }
    geom.setIndex(kept);
    geom.clearGroups();
    for (const group of nextGroups) geom.addGroup(group.start, group.count, group.materialIndex ?? 0);
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
  }
}

/**
 * One-time load-time pass that eliminates coplanar wall & roof Z-fighting inside a baked
 * Pro Block GLB (e.g. OSM outer `building` + inner `building:part` footprints sharing the
 * exact same facade plane, or adjacent `doubleSided` party walls).
 * Only touches panels that actually overlap on the same plane; non-overlapping walls stay untouched.
 */
function deZFightProBlockWalls(root: THREE.Object3D): void {
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !node.visible) return;
    const geom = node.geometry as THREE.BufferGeometry | undefined;
    if (!geom) return;
    const pos = geom.getAttribute("position") as THREE.BufferAttribute | undefined;
    if (!pos || pos.count < 3) return;
    const index = geom.getIndex();
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
    if (triCount < 2) return;
    const idxAt = (i: number) => (index ? index.getX(i) : i);

    type WallPanel = {
      verts: Set<number>;
      cnx: number;
      cnz: number;
      minT: number;
      maxT: number;
      minY: number;
      maxY: number;
    };
    type RoofPanel = {
      verts: Set<number>;
      minX: number;
      maxX: number;
      minZ: number;
      maxZ: number;
    };

    const wallBuckets = new Map<string, WallPanel[]>();
    const roofBuckets = new Map<number, RoofPanel[]>();

    for (let t = 0; t < triCount; t++) {
      const ia = idxAt(t * 3);
      const ib = idxAt(t * 3 + 1);
      const ic = idxAt(t * 3 + 2);
      const ax = pos.getX(ia), ay = pos.getY(ia), az = pos.getZ(ia);
      const bx = pos.getX(ib), by = pos.getY(ib), bz = pos.getZ(ib);
      const cx = pos.getX(ic), cy = pos.getY(ic), cz = pos.getZ(ic);

      const abx = bx - ax, aby = by - ay, abz = bz - az;
      const acx = cx - ax, acy = cy - ay, acz = cz - az;
      const nx = aby * acz - abz * acy;
      const ny = abz * acx - abx * acz;
      const nz = abx * acy - aby * acx;
      const nLen = Math.hypot(nx, ny, nz);
      if (nLen < 1e-4) continue;
      const unx = nx / nLen;
      const uny = ny / nLen;
      const unz = nz / nLen;

      if (Math.abs(uny) < 0.25) {
        // Vertical wall triangle — canonicalize normal so opposite-facing doubleSided walls share a bucket
        const hLen = Math.hypot(unx, unz);
        if (hLen < 1e-4) continue;
        let cnx = unx / hLen;
        let cnz = unz / hLen;
        if (cnx < -1e-4 || (Math.abs(cnx) <= 1e-4 && cnz < 0)) {
          cnx = -cnx;
          cnz = -cnz;
        }
        const d = cnx * ax + cnz * az;
        const key = `${Math.round(cnx * 32)},${Math.round(cnz * 32)},${Math.round(d * 10)}`;
        const ta = -cnz * ax + cnx * az;
        const tb = -cnz * bx + cnx * bz;
        const tc = -cnz * cx + cnx * cz;
        const minT = Math.min(ta, tb, tc);
        const maxT = Math.max(ta, tb, tc);
        const minY = Math.min(ay, by, cy);
        const maxY = Math.max(ay, by, cy);

        let list = wallBuckets.get(key);
        if (!list) {
          list = [];
          wallBuckets.set(key, list);
        }
        // Merge triangles that share a vertex index into the same wall panel (e.g. 2 tris of a quad)
        let merged: WallPanel | null = null;
        for (let i = list.length - 1; i >= 0; i--) {
          const p = list[i]!;
          if (p.verts.has(ia) || p.verts.has(ib) || p.verts.has(ic)) {
            merged = p;
            break;
          }
        }
        if (merged) {
          merged.verts.add(ia);
          merged.verts.add(ib);
          merged.verts.add(ic);
          if (minT < merged.minT) merged.minT = minT;
          if (maxT > merged.maxT) merged.maxT = maxT;
          if (minY < merged.minY) merged.minY = minY;
          if (maxY > merged.maxY) merged.maxY = maxY;
        } else {
          list.push({ verts: new Set([ia, ib, ic]), cnx, cnz, minT, maxT, minY, maxY });
        }
      } else if (Math.abs(uny) > 0.85 && ay > 1.0) {
        // Horizontal roof triangle
        const yKey = Math.round(((ay + by + cy) / 3) * 10);
        const minX = Math.min(ax, bx, cx);
        const maxX = Math.max(ax, bx, cx);
        const minZ = Math.min(az, bz, cz);
        const maxZ = Math.max(az, bz, cz);
        let list = roofBuckets.get(yKey);
        if (!list) {
          list = [];
          roofBuckets.set(yKey, list);
        }
        let merged: RoofPanel | null = null;
        for (let i = list.length - 1; i >= 0; i--) {
          const p = list[i]!;
          if (p.verts.has(ia) || p.verts.has(ib) || p.verts.has(ic)) {
            merged = p;
            break;
          }
        }
        if (merged) {
          merged.verts.add(ia);
          merged.verts.add(ib);
          merged.verts.add(ic);
          if (minX < merged.minX) merged.minX = minX;
          if (maxX > merged.maxX) merged.maxX = maxX;
          if (minZ < merged.minZ) merged.minZ = minZ;
          if (maxZ > merged.maxZ) merged.maxZ = maxZ;
        } else {
          list.push({ verts: new Set([ia, ib, ic]), minX, maxX, minZ, maxZ });
        }
      }
    }

    let modified = false;
    const movedVerts = new Uint8Array(pos.count);
    const WALL_STEP_M = 0.036;

    for (const panels of wallBuckets.values()) {
      if (panels.length < 2) continue;
      // Taller / wider panels take priority at slot 0; overlapping coplanar peers step cleanly off the plane
      panels.sort((a, b) => (b.maxY - a.maxY) || ((b.maxT - b.minT) - (a.maxT - a.minT)));
      const slot = new Int16Array(panels.length);
      for (let i = 1; i < panels.length; i++) {
        const pi = panels[i]!;
        let usedMask = 0;
        let hasOverlap = false;
        for (let j = 0; j < i; j++) {
          const pj = panels[j]!;
          const overlapT = Math.min(pi.maxT, pj.maxT) - Math.max(pi.minT, pj.minT);
          const overlapY = Math.min(pi.maxY, pj.maxY) - Math.max(pi.minY, pj.minY);
          if (overlapT > 0.12 && overlapY > 0.12) {
            hasOverlap = true;
            usedMask |= 1 << (slot[j]! + 8);
          }
        }
        if (!hasOverlap) continue;
        // Pick smallest unused non-zero signed rank: +1, -1, +2, -2, +3, -3...
        let chosen = 1;
        for (let step = 1; step <= 6; step++) {
          if ((usedMask & (1 << (step + 8))) === 0) { chosen = step; break; }
          if ((usedMask & (1 << (-step + 8))) === 0) { chosen = -step; break; }
        }
        slot[i] = chosen;
        const delta = chosen * WALL_STEP_M;
        const dx = pi.cnx * delta;
        const dz = pi.cnz * delta;
        for (const vi of pi.verts) {
          if (movedVerts[vi]) continue;
          movedVerts[vi] = 1;
          pos.setXYZ(vi, pos.getX(vi) + dx, pos.getY(vi), pos.getZ(vi) + dz);
          modified = true;
        }
      }
    }

    const ROOF_STEP_M = 0.025;
    for (const panels of roofBuckets.values()) {
      if (panels.length < 2) continue;
      const slot = new Int16Array(panels.length);
      for (let i = 1; i < panels.length; i++) {
        const pi = panels[i]!;
        let usedMask = 0;
        let hasOverlap = false;
        for (let j = 0; j < i; j++) {
          const pj = panels[j]!;
          const overlapX = Math.min(pi.maxX, pj.maxX) - Math.max(pi.minX, pj.minX);
          const overlapZ = Math.min(pi.maxZ, pj.maxZ) - Math.max(pi.minZ, pj.minZ);
          if (overlapX > 0.15 && overlapZ > 0.15) {
            hasOverlap = true;
            usedMask |= 1 << (slot[j]! + 8);
          }
        }
        if (!hasOverlap) continue;
        let chosen = 1;
        for (let step = 1; step <= 4; step++) {
          if ((usedMask & (1 << (step + 8))) === 0) { chosen = step; break; }
          if ((usedMask & (1 << (-step + 8))) === 0) { chosen = -step; break; }
        }
        slot[i] = chosen;
        const dy = chosen * ROOF_STEP_M;
        for (const vi of pi.verts) {
          if (movedVerts[vi]) continue;
          movedVerts[vi] = 1;
          pos.setY(vi, pos.getY(vi) + dy);
          modified = true;
        }
      }
    }

    if (modified) {
      pos.needsUpdate = true;
    }
  });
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
      node.visible = false;
      continue;
    }
    geom.setIndex(kept);
    geom.clearGroups();
    for (const group of nextGroups) geom.addGroup(group.start, group.count, group.materialIndex ?? 0);
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
  }
}

/**
 * Remove any orphaned/floating elevated rooftop slabs or mechanical penthouses
 * (`minY >= 3.0m`) that have NO grounded supporting building beneath them in the
 * same Pro Block tile (e.g. after road punching, WOW Park punching, or excluded-building punching).
 */
function pruneFloatingRooftopComponents(root: THREE.Object3D): void {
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
      node.visible = false;
      continue;
    }
    geom.setIndex(kept);
    geom.clearGroups();
    for (const group of nextGroups) geom.addGroup(group.start, group.count, group.materialIndex ?? 0);
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
  }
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
export function createGbaProBlocksLayer(scene: THREE.Scene): GbaProBlocksLayer {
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
      const texture = texLoader.load(`./textures/ambientcg/${style}_${channel}.jpg`);
      texture.colorSpace = channel === "color" ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(repU, repV);
      texture.anisotropy = channel === "color" ? 4 : 2;
      return texture;
    };
    return { map: loadMap("color"), roughnessMap: loadMap("rough"), normalMap: loadMap("normal") };
  };
  // Exact 1:1 real-world UV scaling for Pro Blocks (where 1.0 UV = 16m wide x 20m tall!):
  //   Facade002 (16x10 windows ≈ 32m x 34m) -> repeat (0.50, 0.58)
  //   Facade005 (32x24 windows ≈ 64m x 76m) -> repeat (0.28, 0.30)
  //   Facade006 (14x8  windows ≈ 28m x 26m) -> repeat (0.60, 0.76)
  const acgPacks = {
    office: loadAcgPack("office", 0.50, 0.58),
    commercial: loadAcgPack("commercial", 0.28, 0.30),
    residential: loadAcgPack("residential", 0.60, 0.76),
  };
  const sharedAcgTextures = new Set<THREE.Texture>();
  for (const pack of Object.values(acgPacks)) {
    if (!pack) continue;
    sharedAcgTextures.add(pack.map);
    sharedAcgTextures.add(pack.roughnessMap);
    sharedAcgTextures.add(pack.normalMap);
  }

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
        // Distinct depth-bias tiers per material class eliminate Z-fighting where adjacent
        // OSM building/podium footprints share coplanar walls (e.g. Elements mall + Sorrento).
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
          std.color.setHex(0x6c7785);
          std.roughness = 0.62;
          std.metalness = 0.18;
          std.needsUpdate = true;
          continue;
        }
        const pack = isEmerald ? acgPacks.commercial : isGlass ? acgPacks.office : acgPacks.residential;
        if (pack) {
          if (std.map && std.map !== pack.map) std.map.dispose();
          if (std.roughnessMap && std.roughnessMap !== pack.roughnessMap) std.roughnessMap.dispose();
          std.color.setHex(isGlass ? 0xeaf4ff : isEmerald ? 0xfbf4e8 : resTint);
          std.map = pack.map;
          if (std.normalMap && !sharedAcgTextures.has(std.normalMap)) std.normalMap.dispose();
          std.normalMap = pack.normalMap;
          std.normalScale.setScalar(isGlass ? 0.28 : isEmerald ? 0.40 : 0.55);
          std.roughnessMap = pack.roughnessMap;
          std.metalnessMap = null;
          std.roughness = 1.0; // driven per-pixel by roughnessMap (glossy glass vs matte concrete mullions)
          std.metalness = isGlass ? 0.62 : isEmerald ? 0.48 : 0.16;
          std.envMapIntensity = isGlass ? 2.15 : isEmerald ? 1.75 : 1.05;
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
    const MAX_CACHED_BLOCKS = 16;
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
          activeLoads = Math.max(0, activeLoads - 1);
          targetEntry.loading = false;
          if (disposed || !loadedEntries.has(key)) {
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
          targetEntry.holder.add(gltf.scene);
          if (tileOverlapsWowPark(next.meta.originX, next.meta.originZ, cellSizeM)) punchWowPark(targetEntry.holder);
          if (roadGrid) {
            punchRoadCorridors(targetEntry.holder, roadGrid);
            targetEntry.punchedRoadRev = roadGrid.revision;
          }
          if (excludedBoxes.length) {
            punchExcludedBuildings(targetEntry.holder, excludedBoxes);
            targetEntry.punchedExclRev = excludedRev;
          }
          pruneFloatingRooftopComponents(targetEntry.holder);
          deZFightProBlockWalls(gltf.scene);
          targetEntry.loaded = true;
          if (targetEntry.holder.visible) punchCounter++;
          evictIfNeeded();
          pumpQueue();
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
      const runOne = () => {
        if (disposed || roadGrid !== gridSnapshot) return;
        const next = pendingBlocks.shift();
        if (!next) return;
        if (next.holder.visible && next.punchedRoadRev !== revision) {
          punchRoadCorridors(next.holder, gridSnapshot);
          pruneFloatingRooftopComponents(next.holder);
          next.punchedRoadRev = revision;
        }
        if (pendingBlocks.length && typeof requestAnimationFrame === "function") {
          requestAnimationFrame(runOne);
        }
      };
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(runOne);
      else while (pendingBlocks.length) runOne();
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
    punchedGroundBoxesNear(x: number, z: number, radius: number) {
      const out: ExcludedBuildingBox[] = [];
      if (!root.visible) return out;
      for (const entry of loadedEntries.values()) {
        if (!entry.loaded || !entry.holder.visible) continue;
        const boxes = entry.holder.userData.punchedGroundBoxes as ExcludedBuildingBox[] | undefined;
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
    setNightFactor(night: number) {
      const clamped = Math.max(0, Math.min(1, night));
      if (Math.abs(clamped - currentNight) < 0.015) return;
      currentNight = clamped;
      nightUniform.value = clamped;
    },
    dispose() {
      disposed = true;
      for (const entry of loadedEntries.values()) {
        disposeObject3D(entry.holder, sharedAcgTextures);
      }
      loadedEntries.clear();
      for (const texture of sharedAcgTextures) texture.dispose();
      metaByCell.clear();
      root.removeFromParent();
    },
  };
}
