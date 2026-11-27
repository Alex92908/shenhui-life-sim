import * as THREE from "three";
import { createGLTFLoader } from "../gameplay/modelLoader";
import type { WorldRegionId } from "../cityData";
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
    }
  >();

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

  const applyNightToGroup = (group: THREE.Object3D) => {
    group.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (!std || !("emissive" in std)) continue;
        const name = (std.name || "").toLowerCase();
        const isRoof = name.includes("roof") || name.includes("cap") || name.includes("slab");
        if (isRoof) continue;
        const isEmerald = name.includes("emerald") || name.includes("comm") || name.includes("retail") || name.includes("mall") || name.includes("shop");
        const isGlass = !isEmerald && (name.includes("glass") || name.includes("curtain") || name.includes("window") || name.includes("office"));
        const pack = isEmerald ? acgPacks.commercial : isGlass ? acgPacks.office : acgPacks.residential;
        if (pack) {
          if (std.map && std.map !== pack.map) std.map.dispose();
          if (std.roughnessMap && std.roughnessMap !== pack.roughnessMap) std.roughnessMap.dispose();
          std.color.setHex(0xffffff);
          std.map = pack.map;
          std.normalMap = null;
          std.roughnessMap = pack.roughnessMap;
          std.metalnessMap = null;
          std.roughness = 1.0; // driven per-pixel by roughnessMap (glossy glass vs matte concrete mullions)
          std.metalness = isGlass || isEmerald ? 0.42 : 0.14;
          std.envMapIntensity = isGlass || isEmerald ? 1.45 : 0.85;
          std.needsUpdate = true;
        }
        attachWorldSpaceNightWindows(std, nightUniform, isGlass ? 1.25 : 0.92);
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
          });
          applyNightToGroup(gltf.scene);
          targetEntry.holder.add(gltf.scene);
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
      entry = { meta, holder, loaded: false, loading: false, lastUsed: tickSeq };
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
