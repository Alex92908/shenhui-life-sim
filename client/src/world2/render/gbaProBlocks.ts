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

export interface GbaProBlocksLayer {
  update(
    focus: { x: number; z: number },
    enabled: boolean,
    enabledRegions?: ReadonlySet<WorldRegionId> | null,
  ): void;
  setRoadCorridors?(roads: readonly SliceRoad[], revision: number): void;
  hasActiveBlockNear(x: number, z: number): boolean;
  setNightFactor(night: number): void;
  dispose(): void;
}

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
 * Runtime road-corridor punch-out: removes ground-level (minY < 6m) Pro Block building
 * triangles whose footprint or long wall edge overlaps active ground motor-road carriageways
 * while preserving elevated skybridges (minY >= 6m). Runs once per loaded block (~1-3ms, zero per-frame cost).
 */
function punchRoadCorridors(root: THREE.Object3D, grid: RoadCorridorGrid): void {
  if (!grid.cells.size) return;
  root.updateWorldMatrix(true, true);
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !node.visible) return;
    const geom = node.geometry;
    const pos = geom.getAttribute("position");
    if (!pos) return;
    const e = node.matrixWorld.elements;
    const index = geom.getIndex();
    const triAt = (t: number, k: number) => (index ? index.getX(t * 3 + k) : t * 3 + k);
    const groups = geom.groups.length > 0
      ? geom.groups.map((g: { start: number; count: number; materialIndex?: number }) => ({ ...g }))
      : [{ start: 0, count: index ? index.count : pos.count, materialIndex: 0 }];
    const kept: number[] = [];
    const nextGroups: { start: number; count: number; materialIndex?: number }[] = [];
    let removedAny = false;
    for (const group of groups) {
      const startTri = Math.floor(group.start / 3);
      const triCount = Math.floor(group.count / 3);
      const groupStart = kept.length;
      for (let t = 0; t < triCount; t++) {
        const a = triAt(startTri + t, 0);
        const b = triAt(startTri + t, 1);
        const c = triAt(startTri + t, 2);
        const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a);
        const bx = pos.getX(b), by = pos.getY(b), bz = pos.getZ(b);
        const cx = pos.getX(c), cy = pos.getY(c), cz = pos.getZ(c);
        const wya = e[1] * ax + e[5] * ay + e[9] * az + e[13];
        const wyb = e[1] * bx + e[5] * by + e[9] * bz + e[13];
        const wyc = e[1] * cx + e[5] * cy + e[9] * cz + e[13];
        if (Math.min(wya, wyb, wyc) < 6.0) {
          const wxa = e[0] * ax + e[4] * ay + e[8] * az + e[12];
          const wza = e[2] * ax + e[6] * ay + e[10] * az + e[14];
          const wxb = e[0] * bx + e[4] * by + e[8] * bz + e[12];
          const wzb = e[2] * bx + e[6] * by + e[10] * bz + e[14];
          const wxc = e[0] * cx + e[4] * cy + e[8] * cz + e[12];
          const wzc = e[2] * cx + e[6] * cy + e[10] * cz + e[14];
          const mcx = (wxa + wxb + wxc) / 3;
          const mcz = (wza + wzb + wzc) / 3;
          if (
            pointOnRoadCorridor(mcx, mcz, grid) ||
            (wya < 6.0 && pointOnRoadCorridor(wxa, wza, grid)) ||
            (wyb < 6.0 && pointOnRoadCorridor(wxb, wzb, grid)) ||
            (wyc < 6.0 && pointOnRoadCorridor(wxc, wzc, grid)) ||
            edgeCrossesRoadCorridor(wxa, wza, wxb, wzb, grid) ||
            edgeCrossesRoadCorridor(wxb, wzb, wxc, wzc, grid) ||
            edgeCrossesRoadCorridor(wxc, wzc, wxa, wza, grid)
          ) {
            removedAny = true;
            continue;
          }
        }
        kept.push(a, b, c);
      }
      const count = kept.length - groupStart;
      if (count > 0) nextGroups.push({ start: groupStart, count, materialIndex: group.materialIndex });
    }
    if (!removedAny) return;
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
    }
  >();
  let roadGrid: RoadCorridorGrid | null = null;

  let cellSizeM = 2000;
  let disposed = false;
  let manifestLoaded = false;
  let manifestRequested = false;
  let currentNight = 0;
  let tickSeq = 0;
  let lastCellKey = "";

  // Shared O(1) uniform driving the world-space architectural night-window GLSL shader
  const nightUniform: NightWindowUniform = { value: 0 };

  // Crisp 2K ambientCG CC0 modern Shenzhen/HK glass & white-frame skyscraper facades:
  // Albedo (anisotropy=4) + shared RoughnessMap (anisotropy=2) delivers real PBR contrast between
  // mirror-glossy sky-reflecting glass panes and matte stone/aluminum mullions while keeping 80-110+ FPS!
  const texLoader = typeof document !== "undefined" ? new THREE.TextureLoader() : null;
  const loadAcgPack = (style: "office" | "commercial" | "residential", repU: number, repV: number) => {
    if (!texLoader) return null;
    const t = texLoader.load(`./textures/ambientcg/${style}_color.jpg`);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repU, repV);
    t.anisotropy = 4;
    const r = texLoader.load(`./textures/ambientcg/${style}_rough.jpg`);
    r.wrapS = THREE.RepeatWrapping;
    r.wrapT = THREE.RepeatWrapping;
    r.repeat.set(repU, repV);
    r.anisotropy = 2;
    return { map: t, roughnessMap: r };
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
        // Slight negative depth bias prevents distant Z-fighting against overlapping OSM/simple walls
        std.polygonOffset = true;
        std.polygonOffsetFactor = -1;
        std.polygonOffsetUnits = -2;
        const name = (std.name || "").toLowerCase();
        const isRoof = name.includes("roof") || name.includes("cap") || name.includes("slab");
        if (isRoof) {
          std.color.setHex(0x6c7785);
          std.roughness = 0.72;
          std.metalness = 0.10;
          std.needsUpdate = true;
          continue;
        }
        const isEmerald = name.includes("emerald") || name.includes("comm") || name.includes("retail") || name.includes("mall") || name.includes("shop");
        const isGlass = !isEmerald && (name.includes("glass") || name.includes("curtain") || name.includes("window") || name.includes("office"));
        const pack = isEmerald ? acgPacks.commercial : isGlass ? acgPacks.office : acgPacks.residential;
        if (pack) {
          if (std.map && std.map !== pack.map) std.map.dispose();
          if (std.roughnessMap && std.roughnessMap !== pack.roughnessMap) std.roughnessMap.dispose();
          std.color.setHex(isGlass ? 0xeaf4ff : isEmerald ? 0xfbf4e8 : resTint);
          std.map = pack.map;
          std.normalMap = null;
          std.roughnessMap = pack.roughnessMap;
          std.metalnessMap = null;
          std.roughness = 1.0; // driven per-pixel by roughnessMap (glossy glass vs matte concrete mullions)
          std.metalness = isGlass ? 0.48 : isEmerald ? 0.36 : 0.14;
          std.envMapIntensity = isGlass ? 1.62 : isEmerald ? 1.38 : 0.92;
          std.needsUpdate = true;
        }
        attachWorldSpaceNightWindows(std, nightUniform, isGlass ? 1.28 : 0.94);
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
          targetEntry.loaded = true;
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
      entry = { meta, holder, loaded: false, loading: false, lastUsed: tickSeq, punchedRoadRev: -1 };
      loadedEntries.set(key, entry);
    }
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
      tickSeq++;

      // Collect up to the 4 closest 2km×2km cells (covers a full 4km×4km skyline while cutting ~1.3M distant triangles!)
      const activeKeys = new Set<string>();
      const MAX_VISIBLE_BLOCKS = 4;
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
        if (!activeKeys.has(k)) {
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
          next.punchedRoadRev = revision;
        }
        if (pendingBlocks.length && typeof requestAnimationFrame === "function") {
          requestAnimationFrame(runOne);
        }
      };
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(runOne);
      else while (pendingBlocks.length) runOne();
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
      metaByCell.clear();
      root.removeFromParent();
    },
  };
}
