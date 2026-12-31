import nonSurface from "../data/undergroundBuildings.json";
import { measuredLandmarkBounds } from "./landmarkBounds";
import { ringContains } from "./shoreGeometry";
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
    waterfront?: boolean,
  ): void;
  setRoadCorridors?(roads: readonly SliceRoad[], revision: number): void;
  setExcludedBuildings?(boxes: readonly ExcludedBuildingBox[], revision: number): void;
  hasActiveBlockNear(x: number, z: number): boolean;
  /** Prefer mapped facades while the tile index or its GPU resources load. */
  hasPlannedBlockAt(x: number, z: number, regions?: ReadonlySet<WorldRegionId> | null): boolean;
  /** True only if an actual visible Pro-Block building mesh exists at (x, z) (prevents invisible walls on empty parcels). */
  hasStreetWall(footprint: readonly [number, number][]): boolean;
  hasVisibleMeshAt?(x: number, z: number): boolean;
  streetFootprint(footprint: [number, number][]): [number, number][] | null;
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
  // Centre of b548648190, the solid extrusion over both Scenic Hill bores.
  { minX: -1941, maxX: -1934, minZ: 28514, maxZ: 28521 },
  { minX: -151526, maxX: -151509, minZ: -55496, maxZ: -55479 }, // Chongxi pagoda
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
  ...nonSurface.cuts,
  ...GBA_ICONIC_PACK70_SITES
    .filter((s) => !s.id.startsWith("gba-pack-sz-wow-"))
    .map((s) => {
      const measured = measuredLandmarkBounds(s);
      if (measured) return measured;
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

function* buildRoadCorridorGridSteps(
  roads: readonly SliceRoad[],
  revision: number,
): Generator<void, RoadCorridorGrid> {
  const cells = new Map<string, RoadSeg[]>();
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < roads.length; i++) {
    if (i > 0 && i % 384 === 0) yield;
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

export function buildRoadCorridorGrid(roads: readonly SliceRoad[], revision: number): RoadCorridorGrid {
  const gen = buildRoadCorridorGridSteps(roads, revision);
  let res = gen.next();
  while (!res.done) res = gen.next();
  return res.value;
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

// Recover the part of a street parcel outside the carriageway. Each cut
// keeps the largest continuous side of the road, closing the new facade.
export function trimRoadParcel(ring: [number, number][], segments: Iterable<RoadSeg>) {
  type Point = [number, number];
  const area = (p: Point[]) => Math.abs(p.reduce((sum, [x,z], i) => {
    const [a,b] = p[(i+1)%p.length]!;
    return sum + x*b - a*z;
  },0)) / 2;
  let polygon = ring.slice(0,-1);
  for (const {ax,az,bx,bz,halfW2} of segments) {
    const len = Math.hypot(bx-ax,bz-az);
    if (len < 0.01) continue;
    const ux = (bx-ax)/len, uz = (bz-az)/len;
    const offset = Math.sqrt(halfW2)+0.12;
    // Support planes along the roadway and beyond both segment endpoints.
    let largest: Point[] = [];
    let best = 0;
    for (const [nx,nz,extra] of [[uz,-ux,0],[-uz,ux,0],[-ux,-uz,0],[ux,uz,len]] as const) {
      const d = ([x,z]: Point) => (x-ax)*nx + (z-az)*nz - offset - extra;
      if (polygon.every(p => d(p) >= -1e-6)) { largest = polygon; break; }
      const part: Point[] = [];
      for (let i=0; i<polygon.length; i++) {
        const a=polygon[i]!, b=polygon[(i+1)%polygon.length]!;
        const da=d(a), db=d(b);
        if (da>=0) part.push(a);
        if (da*db<0) {
          const t=da/(da-db);
          part.push([a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t]);
        }
      }
      const size = area(part);
      if (size>best) { largest=part; best=size; }
    }
    polygon=largest;
    if (polygon.length<3) return null;
  }
  if (area(polygon)<4) return null;
  return [...polygon,polygon[0]!];
}

type ParcelRing = [number,number][];

export function overlapsCorridor(footprint: Readonly<ParcelRing>, grid: RoadCorridorGrid) {
  return footprint.some(([x, z], i) => {
    const [nextX, nextZ] = footprint[(i + 1) % footprint.length]!;
    return pointOnRoadCorridor(x, z, grid) || edgeCrossesRoadCorridor(x, z, nextX, nextZ, grid);
  });
}

// Area divided by bounding diagonal estimates the usable depth of a road remnant.
// A diagonal strip has a large bounding box but little enclosed area.
export function usableParcelDepth(points: ParcelRing) {
  let twiceArea = 0;
  let x0=Infinity, z0=Infinity, x1=-Infinity, z1=-Infinity;
  for (let i=1; i<points.length; i++) {
    const [x,z]=points[i]!, [px,pz]=points[i-1]!;
    twiceArea += px*z-pz*x;
    x0=Math.min(x0,x); z0=Math.min(z0,z);
    x1=Math.max(x1,x); z1=Math.max(z1,z);
  }
  return Math.abs(twiceArea)/(2*(Math.hypot(x1-x0,z1-z0) || 1));
}

export function usableRoadParcel(footprint: ParcelRing, roadGrid: RoadCorridorGrid) {
  // Cutting a concave footprint can expose a second road inside the original
  // boundary. Recheck the new edges before deciding the entire lot is unusable.
  for (let pass=0;pass<6;pass++) {
    const segments = new Set<RoadSeg>();
    for (let i=1; i<footprint.length; i++) {
      const [x,z]=footprint[i-1]!, [bx,bz]=footprint[i]!;
      const steps = Math.ceil(Math.hypot(bx-x,bz-z)/2) || 1;
      for (let j=0; j<=steps; j++) {
        const px=x+(bx-x)*j/steps, pz=z+(bz-z)*j/steps;
        const key = `${Math.floor(px/ROAD_GRID_CELL)},${Math.floor(pz/ROAD_GRID_CELL)}`;
        for (const s of roadGrid.cells.get(key) ?? []) {
          const dx=s.bx-s.ax, dz=s.bz-s.az;
          const t=Math.max(0,Math.min(1,((px-s.ax)*dx+(pz-s.az)*dz)/(dx*dx+dz*dz || 1)));
          if ((px-s.ax-t*dx)**2+(pz-s.az-t*dz)**2<=s.halfW2) segments.add(s);
        }
      }
    }
    const trimmed = trimRoadParcel(footprint, segments);
    if (!trimmed || !segments.size) return null;
    if (!overlapsCorridor(trimmed,roadGrid)) {
      return usableParcelDepth(trimmed) < 2.8 ? null : trimmed;
    }
    footprint = trimmed;
  }
  return null;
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

// A holder contains one tile. Its second UV channel is a tile-local
// parcel ID split into two bytes by the Blender baker. Retain the
// connectivity fallback for older tiles without this channel.
function parcelIndex(attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, vertex: number) {
  return Math.round(attribute.getX(vertex)) + 256 * Math.round(attribute.getY(vertex));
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

  const parcels = new Map<number, number>();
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
    const parcel = entry.geom.getAttribute("uv1");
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

        if (parcel) {
          const id = parcelIndex(parcel, a);
          const owner = parcels.get(id);
          if (owner === undefined) parcels.set(id, globalTri);
          else union(globalTri, owner);
        } else {
          const ka = `${Math.round(wxa * 10)},${Math.round(wya * 10)},${Math.round(wza * 10)}`;
          const kb = `${Math.round(wxb * 10)},${Math.round(wyb * 10)},${Math.round(wzb * 10)}`;
          const kc = `${Math.round(wxc * 10)},${Math.round(wyc * 10)},${Math.round(wzc * 10)}`;
          const oa = vertOwner.get(ka);
          if (oa !== undefined) union(globalTri, oa); else vertOwner.set(ka, globalTri);
          const ob = vertOwner.get(kb);
          if (ob !== undefined) union(globalTri, ob); else vertOwner.set(kb, globalTri);
          const oc = vertOwner.get(kc);
          if (oc !== undefined) union(globalTri, oc); else vertOwner.set(kc, globalTri);
        }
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

  // Only remove components that actually meet the carriageway here.
  // Detached roofs are checked against surviving walls in pruneFloatingRooftopSteps.
  // The bounding box of an entire connected row also contains intact neighbours.
  const compRemove = new Uint8Array(totalTris);
  for (const r of rootsSet) {
    if (compTouchesRoad[r] && compMinY[r]! < 5.5) compRemove[r] = 1;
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

export function punchRoadCorridors(root: THREE.Object3D, grid: RoadCorridorGrid): void {
  for (const _ of punchRoadCorridorSteps(root, grid)) { /* complete initial block preparation */ }
}

/**
 * Punch out Pro Block prisms that overlap buildings rendered by `buildings.ts`
 * (enterable interiors, Huaqiao street pilot buildings, ancestral halls) so the two
 * layers never share coplanar walls and Z-fight.
 */
function* punchExcludedBuildingSteps(root: THREE.Object3D, boxes: readonly ExcludedBuildingBox[]): Generator<void> {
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

  // Quick AABB reject against the tile's boxes (and fast tile-bounds skip before scanning 150k tris!)
  let minBX = Infinity, maxBX = -Infinity, minBZ = Infinity, maxBZ = -Infinity;
  for (const b of boxes) {
    if (b.minX < minBX) minBX = b.minX;
    if (b.maxX > maxBX) maxBX = b.maxX;
    if (b.minZ < minBZ) minBZ = b.minZ;
    if (b.maxZ > maxBZ) maxBZ = b.maxZ;
  }
  const tileOriginX = root.position.x;
  const tileOriginZ = root.position.z;
  if (tileOriginX !== 0 || tileOriginZ !== 0) {
    if (maxBX < tileOriginX - 1150 || minBX > tileOriginX + 1150 ||
        maxBZ < tileOriginZ - 1150 || minBZ > tileOriginZ + 1150) {
      return;
    }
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
  // Exclusions belong to complete buildings. A single corner in a neighbouring
  // landmark parcel must never delete a wall or the entire adjacent building.
  const bounds = new Float64Array(totalTris * 4);
  const union = (a: number, b: number) => {
    const ra = find(a), rb = find(b);
    if (ra === rb) return;
    parent[ra] = rb;
    const from = ra * 4, to = rb * 4;
    bounds[to] = Math.min(bounds[to]!, bounds[from]!);
    bounds[to+1] = Math.max(bounds[to+1]!, bounds[from+1]!);
    bounds[to+2] = Math.min(bounds[to+2]!, bounds[from+2]!);
    bounds[to+3] = Math.max(bounds[to+3]!, bounds[from+3]!);
  };

  const parcels = new Map<number, number>();
  const vertOwner = new Map<string, number>();
  for (const entry of entries) {
    const { pos, index, groups, matWorld } = entry;
    const parcel = entry.geom.getAttribute("uv1");
    const triAt = (t: number, k: number) => (index ? index.getX(t * 3 + k) : t * 3 + k);
    let globalTri = entry.baseTri;
    for (const group of groups) {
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

        const offset = globalTri * 4;
        bounds[offset] = Math.min(vA.x, vB.x, vC.x);
        bounds[offset+1] = Math.max(vA.x, vB.x, vC.x);
        bounds[offset+2] = Math.min(vA.z, vB.z, vC.z);
        bounds[offset+3] = Math.max(vA.z, vB.z, vC.z);
        if (parcel) {
          const id = parcelIndex(parcel, ia);
          const owner = parcels.get(id);
          if (owner === undefined) parcels.set(id, globalTri);
          else union(globalTri, owner);
        } else {
          const ka = `${Math.round(vA.x * 20)},${Math.round(vA.y * 20)},${Math.round(vA.z * 20)}`;
          const kb = `${Math.round(vB.x * 20)},${Math.round(vB.y * 20)},${Math.round(vB.z * 20)}`;
          const kc = `${Math.round(vC.x * 20)},${Math.round(vC.y * 20)},${Math.round(vC.z * 20)}`;
          for (const k of [ka, kb, kc]) {
            const prev = vertOwner.get(k);
            if (prev !== undefined) union(globalTri, prev);
            else vertOwner.set(k, globalTri);
          }
        }
      }
    }
  }
  const compRemove = new Uint8Array(totalTris);
  let anyHit = false;
  for (let i = 0; i < totalTris; i++) {
    if (i % 1024 === 0) yield;
    if (parent[i] !== i) continue;
    const offset = i * 4;
    const cx = (bounds[offset]! + bounds[offset+1]!) / 2;
    const cz = (bounds[offset+2]! + bounds[offset+3]!) / 2;
    if (cx < minBX || cx > maxBX || cz < minBZ || cz > maxBZ) continue;
    if (boxes.some(b => cx >= b.minX && cx <= b.maxX && cz >= b.minZ && cz <= b.maxZ)) {
      compRemove[i] = 1;
      anyHit = true;
    }
  }
  if (!anyHit) return;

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

export function punchExcludedBuildings(root: THREE.Object3D, boxes: readonly ExcludedBuildingBox[]): void {
  for (const _ of punchExcludedBuildingSteps(root, boxes)) { /* complete initial block preparation */ }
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
  // Keep the actual flat triangles for validating detached mechanical rooms.
  const decks = new Map<string, number[]>();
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
      const mat = mats.length === 1 ? mats[0] : mats[group.materialIndex ?? 0];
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
        if (triMinY[globalTri]! > 3 && triMaxY[globalTri]! - triMinY[globalTri]! < 0.03) {
          const face = [globalTri, vA.x, vA.z, vB.x, vB.z, vC.x, vC.z];
          for (let x = Math.floor(triMinX[globalTri]! / 32); x <= Math.floor(triMaxX[globalTri]! / 32); x++) {
            for (let z = Math.floor(triMinZ[globalTri]! / 32); z <= Math.floor(triMaxZ[globalTri]! / 32); z++) {
              const key = x + "," + z;
              const bucket = decks.get(key);
              if (bucket) bucket.push(...face);
              else decks.set(key, face.slice());
            }
          }
        }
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

  // Adjacent buildings often share base vertices. A connected block's
  // maximum height cannot tell us where the shorter buildings end. Index
  // individual wall tops by height, allowing for Draco quantization.
  const supports = new Map<number, number[]>();
  for (let i = 0; i < totalTris; i++) {
    if (i % 1024 === 0) yield;
    if (triMinY[i]! >= 3 || triMaxY[i]! < 3 || triMaxY[i]! - triMinY[i]! < 2) continue;
    const key = Math.round(triMaxY[i]!);
    const bucket = supports.get(key);
    if (bucket) bucket.push(i);
    else supports.set(key, [i]);
  }

  const onRoof = (x: number, z: number, y: number) => {
    const faces = decks.get(Math.floor(x/32) + "," + Math.floor(z/32));
    if (!faces) return false;
    for (let k = 0; k < faces.length; k += 7) {
      const i = faces[k]!;
      if (compMinY[find(i)]! >= 3 || Math.abs(triMaxY[i]! - y) > 0.08) continue;
      const ax = faces[k+1]! - x, az = faces[k+2]! - z;
      const bx = faces[k+3]! - x, bz = faces[k+4]! - z;
      const cx = faces[k+5]! - x, cz = faces[k+6]! - z;
      const a = ax*bz-az*bx, b = bx*cz-bz*cx, c = cx*az-cz*ax;
      if (Math.abs(a+b+c) > 0.0001 && (Math.min(a,b,c) >= -1e-6 || Math.max(a,b,c) <= 1e-6)) return true;
    }
    return false;
  };
  const compRemove = new Uint8Array(totalTris);
  let anyRemoved = false;
  for (const r of rootsSet) {
    if (compMinY[r]! < 3.0) continue;
    const baseY = compMinY[r]!;
    // A penthouse can only rest on a surviving deck, not an unrelated
    // neighbouring wall sharing its height or enclosing bounding rectangle.
    if (compHasNonRoof[r] === 0 && compMaxY[r]! - baseY > 1.5) {
      const left = compMinX[r]!, right = compMaxX[r]!, near = compMinZ[r]!, far = compMaxZ[r]!;
      if (!onRoof(left,near,baseY) || !onRoof(right,near,baseY) ||
          !onRoof(left,far,baseY) || !onRoof(right,far,baseY) ||
          !onRoof((left+right)/2,(near+far)/2,baseY)) {
        compRemove[r] = 1;
        anyRemoved = true;
      }
      continue;
    }
    let supported = false;
    for (let h = Math.round(baseY)-1; h <= Math.round(baseY)+1 && !supported; h++) {
      const walls = supports.get(h);
      if (!walls) continue;
      for (const i of walls) {
        if (Math.abs(triMaxY[i]! - baseY) > 0.55) continue;
        const x = (triMinX[i]! + triMaxX[i]!) / 2;
        const z = (triMinZ[i]! + triMaxZ[i]!) / 2;
        if (x >= compMinX[r]! - 0.35 && x <= compMaxX[r]! + 0.35 &&
            z >= compMinZ[r]! - 0.35 && z <= compMaxZ[r]! + 0.35) {
          supported = true;
          break;
        }
      }
    }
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

// Test the inside of this parcel, even when its longest edge is shared.
export function roofProbe(footprint: readonly [number, number][], edge: number): [number, number] | undefined {
  const [ax,az] = footprint[edge]!, [bx,bz] = footprint[(edge+1)%footprint.length]!;
  const length = Math.hypot(bx-ax,bz-az);
  if (!length) return;
  for (const inset of [0.65,-0.65,0.16,-0.16]) {
    const x = (ax+bx)/2 + (bz-az)*inset/length;
    const z = (az+bz)/2 + (ax-bx)*inset/length;
    if (ringContains(footprint,x,z)) return [x,z];
  }
}

export function pruneFloatingRooftopComponents(root: THREE.Object3D): void {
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
  let buildingRoadGridRev = -1;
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
  const loadAcgPack = (style: "office" | "commercial" | "residential" | "residential_cool", repU: number, repV: number) => {
    if (!texLoader) return null;
    const loadMap = (channel: "color" | "rough" | "normal") => {
      const texture = texLoader.load(`./textures/ambientcg/${style}_${channel}.jpg?v=9`);
      texture.colorSpace = channel === "color" ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(repU, repV);
      texture.anisotropy = channel === "color" ? 8 : 4;
      return texture;
    };
    return { map: loadMap("color"), roughnessMap: loadMap("rough"), normalMap: loadMap("normal") };
  };
  // Exact 1:1 real-world floor-height UV scaling for 1024x1024 photorealistic GBA PBR maps
  // (Pro-Blocks UV 1.0 = 16.0m wide x 20.0m tall -> ~3.10m residential floors, ~3.70m commercial, ~3.45m office):
  const sharedAcgTextures = new Set<THREE.Texture>();
  const createAcgPacks = () => {
    const packs = {
      office: loadAcgPack("office", 1.00, 1.15),
      commercial: loadAcgPack("commercial", 1.05, 1.35),
      residential: loadAcgPack("residential", 1.32, 1.28),
      residentialCool: loadAcgPack("residential_cool", 1.32, 1.56),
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
        acgPacks ??= createAcgPacks();
        const pack = isEmerald
          ? acgPacks.commercial
          : isGlass
            ? acgPacks.office
            : isCoolStone
              ? (acgPacks.residentialCool ?? acgPacks.residential)
              : acgPacks.residential;
        if (pack) {
          if (std.map && std.map !== pack.map) std.map.dispose();
          if (std.roughnessMap && std.roughnessMap !== pack.roughnessMap) std.roughnessMap.dispose();
          // Separate Pro_WarmStone (warm ceramic mosaic) from Pro_CoolStone (modern HK pearl-white mosaic)
          const stoneBase = isCoolStone ? 0xf3f6fa : resTint;
          std.color.setHex(isGlass ? 0xd8e8f8 : isEmerald ? 0xe6f0ec : stoneBase);
          std.map = pack.map;
          if (std.normalMap && !sharedAcgTextures.has(std.normalMap)) std.normalMap.dispose();
          std.normalMap = pack.normalMap;
          // Refined architectural window-frame bevel depth (flat glass normals + subtle 0.42..0.48 frame relief, zero hammered metal noise!)
          const nScale = isGlass ? 0.36 : isEmerald ? 0.44 : 0.48;
          std.normalScale.set(nScale, nScale);
          std.roughnessMap = pack.roughnessMap;
          std.metalnessMap = null;
          std.roughness = 1.0; // driven per-pixel by roughnessMap (0.10 glass panes vs 0.58 mullions vs 0.85 matte mosaic)
          std.metalness = isGlass ? 0.42 : isEmerald ? 0.24 : 0.04;
          std.envMapIntensity = isGlass ? 1.55 : isEmerald ? 1.18 : 0.58;
          std.needsUpdate = true;
        }
        attachWorldSpaceNightWindows(std, nightUniform, isGlass ? 1.28 : 0.94, isCommercial ? "shop" : "entry",
          isEmerald ? [4, 4] : isGlass ? [6, 5] : isCoolStone ? [4, 4] : [4, 5]);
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
          if (disposed || !loadedEntries.has(key)) {
            activeLoads--;
            targetEntry.loading = false;
            disposeObject3D(gltf.scene);
            pumpQueue();
            return;
          }
          gltf.scene.traverse((node) => {
            if (node instanceof THREE.Mesh) {
              // Skip shadow-map re-rasterization on 2km×2km Pro-Block tiles (506k buildings already have
              // zero-cost world-space contact AO in nightBuildingShader.ts; hero landmarks/trees/cars/NPCs still cast shadows)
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
              yield* punchExcludedBuildingSteps(targetEntry.holder, excludedBoxes);
            }
            targetEntry.punchedExclRev = revision;
          };
          const prepareNewTile = function* () {
            const excl = overlappingExclusions(next.meta.originX, next.meta.originZ, cellSizeM);
            if (excl.length > 0) yield* punchExcludedBuildingSteps(targetEntry.holder, excl);
            yield;
            yield* updateTileCuts();
            yield;
            // The baker trims shared facades. Keep roof and wall vertices welded.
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
          punchCounter++;
          console.warn(`[world2] Failed to load Pro Block ${key}:`, err);
          pumpQueue();
        },
      );
    }
  };

  const rebuildMissingRoofBvhs = (holder: THREE.Object3D) => {
    holder.traverseVisible((node) => {
      if (node instanceof THREE.Mesh && !node.geometry.boundsTree) {
        void queueRoofBvh(node.geometry);
      }
    });
  };

  const scheduleIncrementalExclusionPunch = (
    entriesToPunch: Array<{ holder: THREE.Group; punchedExclRev: number }>,
    boxesSnapshot: readonly ExcludedBuildingBox[],
    targetRevision: number,
  ) => {
    if (!entriesToPunch.length) return;
    if (typeof requestAnimationFrame !== "function") {
      for (const entry of entriesToPunch) {
        punchExcludedBuildings(entry.holder, boxesSnapshot);
        pruneFloatingRooftopComponents(entry.holder);
        entry.punchedExclRev = targetRevision;
      }
      return;
    }
    let active: { entry: (typeof entriesToPunch)[number]; steps: Generator<void> } | null = null;
    const runOne = () => {
      if (disposed || excludedRev !== targetRevision) return;
      if (active && (active.entry.holder.parent !== root || !active.entry.holder.visible)) {
        active = null;
      }
      if (!active) {
        const entry = entriesToPunch.shift();
        if (entry?.holder.parent === root && entry.holder.visible && entry.punchedExclRev !== targetRevision) {
          const work = function* () {
            yield* punchExcludedBuildingSteps(entry.holder, boxesSnapshot);
            yield;
            yield* pruneFloatingRooftopSteps(entry.holder);
          };
          active = { entry, steps: work() };
        }
      }
      if (active) {
        const deadline = performance.now() + 1.8;
        let step = active.steps.next();
        while (!step.done && performance.now() < deadline) step = active.steps.next();
        if (step.done) {
          active.entry.punchedExclRev = targetRevision;
          rebuildMissingRoofBvhs(active.entry.holder);
          active = null;
        }
      }
      if (active || entriesToPunch.length) frameCallbacks.request(runOne);
    };
    frameCallbacks.request(runOne);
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
      scheduleIncrementalExclusionPunch([entry], excludedBoxes, excludedRev);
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
    update(focus, enabled, enabledRegions = null, waterfront = false) {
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
      // Re-evaluate before crossing an edge. At a corner all four parcels
      // must stay visible, regardless of the building count of the centre tile.
      // At open water there are no intervening street facades to hide the
      // opposite bank. Request it earlier without expanding the 3x3 cache.
      const margin = waterfront ? Math.min(950, cellSizeM * 0.48) : Math.min(650, cellSizeM * 0.4);
      const side = (offset: number) => offset < margin ? -1 : offset > cellSizeM - margin ? 1 : 0;
      const sx = side(focus.x - cx * cellSizeM), sz = side(focus.z - cz * cellSizeM);
      const cellKey = `${cx}_${cz}|${sx},${sz}|${margin}|${regionSig}`;
      if (cellKey === lastCellKey) return;
      lastCellKey = cellKey;
      punchCounter++;
      tickSeq++;

      const activeKeys = new Set<string>();
      const candidates: Array<{ k: string; meta: ProBlockMeta; distSq: number }> = [];
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const k = `${cx + dx}_${cz + dz}`;
          const retain = loadedEntries.get(k)?.holder.visible;
          const inRange = (!dx || dx === sx) && (!dz || dz === sz);
          if (!inRange && !retain) continue;
          const meta = metaByCell.get(k);
          if (!meta) continue;
          if (enabledRegions && !enabledRegions.has(meta.region)) continue;
          const ddx = meta.originX - focus.x;
          const ddz = meta.originZ - focus.z;
          if (!inRange && Math.max(Math.abs(ddx), Math.abs(ddz)) > cellSizeM / 2 + margin + 150) continue;
          const distSq = ddx * ddx + ddz * ddz;
          candidates.push({ k, meta, distSq });
        }
      }
      candidates.sort((a, b) => a.distSq - b.distSq);
      for (const c of candidates) {
        activeKeys.add(c.k);
        enqueueCellLoad(c.k, c.meta, c.distSq);
      }
      for (const [k, entry] of loadedEntries) {
        if (!activeKeys.has(k) && entry.holder.visible) {
          if (entry.loaded) punchCounter++;
          entry.holder.visible = false;
        }
      }
      pumpQueue();
      evictIfNeeded();
    },
    setRoadCorridors(roads: readonly SliceRoad[], revision: number) {
      if ((roadGrid && roadGrid.revision === revision) || buildingRoadGridRev === revision) return;
      const startBlockPunch = (gridSnapshot: RoadCorridorGrid) => {
        roadGrid = gridSnapshot;
        // Punch at most 1 already-loaded visible block per frame via rAF so crossing a tile
        // boundary NEVER causes a synchronous multi-block driving stutter!
        const pendingBlocks: Array<{ holder: THREE.Group; punchedRoadRev: number }> = [];
        for (const entry of loadedEntries.values()) {
          if (!entry.loaded || !entry.holder.visible || entry.punchedRoadRev === revision) continue;
          pendingBlocks.push(entry);
        }
        if (!pendingBlocks.length) return;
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
            const deadline = performance.now() + 1.8;
            let step = active.steps.next();
            while (!step.done && performance.now() < deadline) step = active.steps.next();
            if (step.done) {
              active.entry.punchedRoadRev = revision;
              rebuildMissingRoofBvhs(active.entry.holder);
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
      };

      if (typeof requestAnimationFrame !== "function" || !roadGrid) {
        // Synchronous path for Node tests and initial first-tile seed
        startBlockPunch(buildRoadCorridorGrid(roads, revision));
        return;
      }
      // Amortize 15,000+ road-segment spatial hashing across 1.5ms frame slices while driving!
      buildingRoadGridRev = revision;
      const gridSteps = buildRoadCorridorGridSteps(roads, revision);
      const stepGrid = () => {
        if (disposed || buildingRoadGridRev !== revision) return;
        const deadline = performance.now() + 1.5;
        let res = gridSteps.next();
        while (!res.done && performance.now() < deadline) res = gridSteps.next();
        if (res.done) {
          buildingRoadGridRev = -1;
          startBlockPunch(res.value);
        } else {
          frameCallbacks.request(stepGrid);
        }
      };
      frameCallbacks.request(stepGrid);
    },
    setExcludedBuildings(boxes: readonly ExcludedBuildingBox[], revision: number) {
      if (excludedRev === revision) return;
      excludedBoxes = boxes;
      excludedRev = revision;
      if (!boxes.length) return;
      const pendingBlocks: Array<{ holder: THREE.Group; punchedExclRev: number }> = [];
      for (const entry of loadedEntries.values()) {
        if (!entry.loaded || !entry.holder.visible || entry.punchedExclRev === revision) continue;
        pendingBlocks.push(entry);
      }
      scheduleIncrementalExclusionPunch(pendingBlocks, boxes, revision);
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
    hasStreetWall(footprint) {
      if (!root.visible || !manifestLoaded || footprint.length < 3) return false;
      // A roof, courtyard canopy or neighbouring tower is not a street wall.
      // Probe the longest mapped wall at pedestrian height, in both directions.
      let best = 0, lengthSq = 0;
      for (let i = 0; i < footprint.length; i++) {
        const a = footprint[i]!, b = footprint[(i + 1) % footprint.length]!;
        const d = (a[0]-b[0])**2 + (a[1]-b[1])**2;
        if (d > lengthSq) { best = i; lengthSq = d; }
      }
      if (!lengthSq) return false;
      const [ax, az] = footprint[best]!, [bx, bz] = footprint[(best + 1) % footprint.length]!;
      const x = (ax+bx)/2, z = (az+bz)/2;
      const probe = roofProbe(footprint, best);
      const cacheKey = `wall:${ax},${az},${bx},${bz}:${probe}`;
      for (const entry of loadedEntries.values()) {
        const holder = entry.holder;
        if (!entry.loaded || !holder.visible || Math.abs(holder.position.x-x) > cellSizeM/2+250 ||
            Math.abs(holder.position.z-z) > cellSizeM/2+250) continue;
        const cache: Map<string, number | undefined> = holder.userData.meshPresenceCache ??= new Map();
        if (cache.has(cacheKey)) {
          if (cache.get(cacheKey)) return true;
          continue;
        }
        installMeshBvh();
        const dir = new THREE.Vector3(bz-az, 0, ax-bx).normalize();
        const ray = new THREE.Raycaster(new THREE.Vector3(x, 1.35, z).addScaledVector(dir, -0.6), dir, 0, 1.2);
        ray.firstHitOnly = true;
        const hits: THREE.Intersection[] = [];
        holder.traverseVisible(node => {
          if (!(node instanceof THREE.Mesh) || hits.length) return;
          ray.intersectObject(node, false, hits);
          if (!hits.length) {
            ray.ray.origin.addScaledVector(dir, 1.2);
            dir.negate();
            ray.intersectObject(node, false, hits);
          }
        });
        if (cache.size > 4000) cache.clear();
        if (hits.length && probe) {
          // A neighbouring party wall can survive a road cut that removed
          // this building. Keep its fallback until its own roof is present.
          hits.length = 0;
          ray.ray.origin.set(probe[0], 1000, probe[1]);
          ray.ray.direction.set(0, -1, 0);
          ray.far = 998;
          holder.traverseVisible(node => {
            if (node instanceof THREE.Mesh && !hits.length) ray.intersectObject(node, false, hits);
          });
        }
        cache.set(cacheKey, hits.length);
        if (hits.length) return true;
      }
      return false;
    },
    hasVisibleMeshAt(x: number, z: number): boolean {
      return this.roofHeightAt(x, z) !== undefined;
    },
    streetFootprint(footprint) {
      if (!roadGrid || !this.overlapsGroundRoad(footprint)) return footprint;
      return usableRoadParcel(footprint,roadGrid);
    },
    overlapsGroundRoad(footprint) {
      const grid = roadGrid;
      if (!grid) return false;
      return overlapsCorridor(footprint,grid);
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
      for (const texture of sharedAcgTextures) texture.dispose();
      metaByCell.clear();
      root.removeFromParent();
    },
  };
}
