import * as THREE from "three";
import type { SliceBuilding, WorldRegionId } from "../cityData";
import { doorPositionFor } from "./buildings";
import type { WorldFrameCallbacks } from "./worldFrameQueue";
import { createGLTFLoader } from "../gameplay/modelLoader";

type ShopArchetype = "cantonese" | "neon-bar" | "cafe" | "convenience" | "arcade";

const SHOP_GLB_URLS: Record<ShopArchetype, string> = {
  cantonese: "./models/world/storefronts/gba-shop-cantonese.glb?v=1",
  "neon-bar": "./models/world/storefronts/gba-shop-neon-bar.glb?v=1",
  cafe: "./models/world/storefronts/gba-shop-cafe.glb?v=1",
  convenience: "./models/world/storefronts/gba-shop-convenience.glb?v=1",
  arcade: "./models/world/storefronts/gba-shop-arcade.glb?v=1",
};

interface ResolvedRealShop {
  name: string;
  sub: string;
  archetype: ShopArchetype;
  bg: string;
  fg: string;
  neon: string;
}

const COMMERCIAL_NAME_RE = /咖啡|茶|餐厅|餐廳|酒楼|酒樓|酒家|火锅|火鍋|烧烤|燒烤|烧鹅|燒鵝|冰室|面|麵|粉|粥|饭|飯|糖水|甜品|烘焙|面包|麵包|饼家|餅家|超市|便利|罗森|羅森|7-?11|7-?eleven|全家|美宜佳|药房|藥房|药店|藥店|屈臣氏|万宁|萬寧|商场|商場|广场|廣場|购物|購物|中心|百货|百貨|酒店|宾馆|賓館|酒吧|KTV|影城|影院|书店|書店|银行|銀行|诊所|診所|街市|市场|市場|大排档|大排檔|麦当劳|麥當勞|肯德基|星巴克|喜茶|奈雪|瑞幸|店|铺|鋪|馆|館|阁|閣|楼|樓/i;
const RESIDENTIAL_BLOCK_RE = /(?:花园|花園|小区|小區|住宅|宿舍|公寓|苑|雅居|家园|家園|名苑|豪庭|大厦|大廈).*\d+\s*(?:栋|棟|座|号楼|號樓|单元|單元)|^\d+\s*(?:栋|棟|座|号楼|號樓)$/i;

/**
 * Resolve ONLY real OSM shops/venues (`b.venue` from `civic/*.json.gz` or real commercial `b.name`).
 * Returns `null` for unnamed buildings and residential apartment blocks so zero fake shop names are ever invented!
 */
function resolveRealOsmShop(b: SliceBuilding): ResolvedRealShop | null {
  const venue = b.venue;
  if (venue?.name && venue.name.trim().length >= 2) {
    const name = venue.name.trim();
    const layout: string | undefined = venue.layout;
    if (layout === "cafe" || /咖啡|星巴克|瑞幸|喜茶|奈雪|奶茶|茶饮|茶飲|烘焙|甜品/.test(name)) {
      return { name, sub: "CAFE & TEA · 咖啡茶饮", archetype: "cafe", bg: "#1c1917", fg: "#fef3c7", neon: "#fbbf24" };
    }
    if (layout === "market" || /罗森|羅森|7-?11|全家|美宜佳|便利|超市|药房|藥房|万宁|萬寧|屈臣氏/.test(name)) {
      return { name, sub: "CONVENIENCE & RETAIL · 便利商超", archetype: "convenience", bg: "#0b251c", fg: "#ffffff", neon: "#22c55e" };
    }
    if (layout === "barLounge" || layout === "ktv" || layout === "cinema" || /酒吧|KTV|影院|影城|宵夜|烧烤|燒烤|大排档|大排檔/.test(name)) {
      return { name, sub: "NIGHTLIFE & LOUNGE · 夜间休闲", archetype: "neon-bar", bg: "#1f0820", fg: "#f9a8d4", neon: "#ec4899" };
    }
    if (layout === "restaurant" || layout === "teahouse" || layout === "hkChaChaanTeng" || layout === "gzDimSumHall" || /餐厅|餐廳|酒楼|酒樓|酒家|冰室|烧鹅|燒鵝|火锅|火鍋|面|麵|粉|粥|饭|飯/.test(name)) {
      return { name, sub: "DINING · 餐饮美食", archetype: "cantonese", bg: "#260b0b", fg: "#fde047", neon: "#ef4444" };
    }
    return { name, sub: "COMMERCIAL · 实景商户", archetype: "arcade", bg: "#12241c", fg: "#fde68a", neon: "#14b8a6" };
  }

  // Fallback to real OSM commercial building name (strictly skipping residential apartment towers!)
  const rawName = b.name?.trim();
  if (!rawName || rawName.length < 2 || rawName.length > 22) return null;
  if (RESIDENTIAL_BLOCK_RE.test(rawName)) return null;
  if (b.kind !== "commercial" && !COMMERCIAL_NAME_RE.test(rawName)) return null;

  if (/咖啡|星巴克|瑞幸|喜茶|奈雪|奶茶|烘焙|甜品/.test(rawName)) {
    return { name: rawName, sub: "CAFE & TEA · 咖啡茶饮", archetype: "cafe", bg: "#1c1917", fg: "#fef3c7", neon: "#fbbf24" };
  }
  if (/超市|便利|罗森|羅森|7-?11|全家|美宜佳|药房|藥房|药店|藥店|屈臣氏|万宁|萬寧/.test(rawName)) {
    return { name: rawName, sub: "CONVENIENCE & RETAIL · 便利商超", archetype: "convenience", bg: "#0b251c", fg: "#ffffff", neon: "#22c55e" };
  }
  if (/酒吧|KTV|影院|影城|烧烤|燒烤|大排档|大排檔/.test(rawName)) {
    return { name: rawName, sub: "NIGHTLIFE · 夜间休闲", archetype: "neon-bar", bg: "#0a1929", fg: "#67e8f9", neon: "#06b6d4" };
  }
  if (/餐厅|餐廳|酒楼|酒樓|酒家|冰室|火锅|火鍋|茶楼|茶樓|饭|飯|面|麵|粉|粥|糖水/.test(rawName)) {
    return { name: rawName, sub: "DINING · 餐饮美食", archetype: "cantonese", bg: "#260b0b", fg: "#fde047", neon: "#ef4444" };
  }
  return { name: rawName, sub: "COMMERCIAL · 沿街商铺", archetype: "arcade", bg: "#14261c", fg: "#fde68a", neon: "#f59e0b" };
}

function getHorizontalSignTex(shop: ResolvedRealShop): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = shop.bg;
  ctx.fillRect(0, 0, 512, 112);

  ctx.strokeStyle = shop.neon;
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, 500, 100);

  ctx.fillStyle = shop.fg;
  ctx.font = "900 46px 'PingFang SC', 'Microsoft YaHei', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(shop.name, 256, 46, 470);

  ctx.fillStyle = shop.neon;
  ctx.font = "700 18px system-ui, sans-serif";
  ctx.fillText(shop.sub, 256, 86, 450);

  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function getVerticalBladeTex(shop: ResolvedRealShop): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 384;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = shop.bg;
  ctx.fillRect(0, 0, 128, 384);
  ctx.strokeStyle = shop.neon;
  ctx.lineWidth = 5;
  ctx.strokeRect(6, 6, 116, 372);

  const chars = [...shop.name.replace(/[·\s()（）\-]/g, "")].slice(0, 5);
  const display = chars.length >= 2 ? chars : [...shop.name].slice(0, 5);
  const step = 330 / Math.max(1, display.length);
  ctx.fillStyle = shop.fg;
  ctx.font = "900 54px 'PingFang SC', 'Microsoft YaHei', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let i = 0; i < display.length; i++) {
    ctx.fillText(display[i]!, 64, 34 + step * (i + 0.5), 104);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

let _warmInteriorTex: THREE.CanvasTexture | null = null;
function getWarmInteriorTex(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  if (_warmInteriorTex) return _warmInteriorTex;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const bg = ctx.createLinearGradient(0, 0, 0, 256);
  bg.addColorStop(0, "#5c3416");
  bg.addColorStop(0.28, "#f5b85c");
  bg.addColorStop(0.62, "#d98836");
  bg.addColorStop(1, "#45240e");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 256);
  for (const px of [52, 128, 204]) {
    const g = ctx.createRadialGradient(px, 56, 4, px, 56, 46);
    g.addColorStop(0, "rgba(255,250,224,0.95)");
    g.addColorStop(0.4, "rgba(255,214,122,0.55)");
    g.addColorStop(1, "rgba(255,190,90,0)");
    ctx.fillStyle = g;
    ctx.fillRect(px - 48, 8, 96, 96);
  }
  ctx.fillStyle = "rgba(45,22,8,0.45)";
  ctx.fillRect(0, 178, 256, 78);
  ctx.fillStyle = "rgba(60,30,12,0.35)";
  ctx.fillRect(16, 118, 224, 10);
  ctx.fillRect(16, 150, 224, 10);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  _warmInteriorTex = tex;
  return tex;
}

const _protoCache = new Map<ShopArchetype, Promise<THREE.Object3D | null>>();

function loadShopPrototype(kind: ShopArchetype): Promise<THREE.Object3D | null> {
  const cached = _protoCache.get(kind);
  if (cached) return cached;
  const p = createGLTFLoader()
    .loadAsync(SHOP_GLB_URLS[kind])
    .then((gltf) => {
      gltf.scene.traverse((n) => {
        if (n instanceof THREE.Mesh) {
          n.castShadow = false;
          n.receiveShadow = true;
        }
      });
      return gltf.scene as THREE.Object3D;
    })
    .catch((err) => {
      console.warn(`[streetStorefronts] Failed to load ${SHOP_GLB_URLS[kind]}:`, err);
      return null;
    });
  _protoCache.set(kind, p);
  return p;
}

type ShopFrontage = { id: string; shop: ResolvedRealShop; edge: ReturnType<typeof doorPositionFor> };
type ActiveShop = {
  frontage: ShopFrontage;
  group: THREE.Group;
  materials: THREE.Material[];
  signs: THREE.Texture[];
  neon: Array<{ mat: THREE.MeshStandardMaterial; base: number }>;
};

const SHOP_CELL_SIZE = 175;
const MAX_ACTIVE_SHOPS = 26;

export interface StreetStorefrontsSystem {
  setBuildings(regionId: WorldRegionId, buildings: readonly SliceBuilding[]): void;
  setNightFactor(night: number): void;
  update(focus: { x: number; z: number }): void;
  stats(): { active: number; awaiting: number; added: number; removed: number; retained: number; scans: number };
  dispose(): void;
}

/**
 * 100% Real-OSM 11-City Ground-Floor Blender Storefronts (Doors, Awnings & Neon Signs).
 * Mounts ONLY real OSM `b.venue` shops (`civic/*.json.gz`) & real commercial `b.name` buildings
 * at their real surveyed `b.entrance` wall edge — zero invented/fictional shop names!
 */
export function createStreetStorefronts(
  scene: THREE.Scene,
  groundHeightAt: (x: number, z: number) => number,
  isExcluded: (x: number, z: number) => boolean,
  indexFrames: WorldFrameCallbacks,
  prepareShader: (mesh: THREE.Mesh) => void,
  hasBuildingFacade: (id: string, x: number, z: number) => boolean,
): StreetStorefrontsSystem {
  const root = new THREE.Group();
  root.name = "world2-street-storefronts";
  scene.add(root);

  type ShopIndex = Map<string, ShopFrontage[]>;
  let index: ShopIndex = new Map();
  let region: WorldRegionId | undefined;
  let indexJob: number | undefined;
  let lastFocusX = Infinity;
  let lastFocusZ = Infinity;
  let nightFactor = 0;
  let disposed = false;
  let added = 0;
  let removed = 0;
  let retained = 0;
  let scans = 0;
  let visibleCount = 0;

  const active = new Map<string, ActiveShop>();
  const wanted = new Map<string, ShopFrontage>();
  const prototypes = new Map<ShopArchetype, THREE.Object3D | null>();
  const loading = new Set<ShopArchetype>();

  // The glass and lit interior share exactly the same appearance across
  // instances of a source material. Keep their shader reference across cell moves.
  const facadeMaterials = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  const pendingShaders = new Set<number>();
  const prepareFacadeMaterial = (source: THREE.Material, geometry: THREE.BufferGeometry) => {
    const existing = facadeMaterials.get(source);
    if (existing) return existing;
    const material = source.clone() as THREE.MeshStandardMaterial;
    if (source.name === "Mat_Glass") {
      material.transparent = true;
      material.opacity = 0.26;
      material.roughness = 0.06;
      material.metalness = 0.2;
      material.depthWrite = false;
    } else {
      const texture = getWarmInteriorTex();
      if (texture) material.map = material.emissiveMap = texture;
      material.color.set(0xffe4b5);
      material.emissive.set(0xffb84d);
    }
    facadeMaterials.set(source, material);
    const sample = new THREE.Mesh(geometry, material);
    sample.receiveShadow = true;
    const job = indexFrames.request(() => {
      pendingShaders.delete(job);
      prepareShader(sample);
    });
    pendingShaders.add(job);
    return material;
  };

  const remove = (id: string, entry: ActiveShop) => {
    root.remove(entry.group);
    for (const material of entry.materials) material.dispose();
    for (const sign of entry.signs) sign.dispose();
    active.delete(id);
    removed++;
  };

  const applyNight = (entry: ActiveShop) => {
    const mult = 0.85 + nightFactor * 1.45;
    for (const { mat, base } of entry.neon) mat.emissiveIntensity = base * mult;
  };

  const refreshNearby = (fx: number, fz: number) => {
    lastFocusX = fx;
    lastFocusZ = fz;
    scans++;
    const candidates: Array<{ frontage: ShopFrontage; priority: number }> = [];
    const minX = Math.floor((fx - SHOP_CELL_SIZE) / SHOP_CELL_SIZE);
    const maxX = Math.floor((fx + SHOP_CELL_SIZE) / SHOP_CELL_SIZE);
    const minZ = Math.floor((fz - SHOP_CELL_SIZE) / SHOP_CELL_SIZE);
    const maxZ = Math.floor((fz + SHOP_CELL_SIZE) / SHOP_CELL_SIZE);
    for (let x = minX; x <= maxX; x++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (const frontage of index.get(`${x},${z}`) ?? []) {
          const { id, edge } = frontage;
          const dist = Math.hypot(edge.x - fx, edge.z - fz);
          if (dist > SHOP_CELL_SIZE || isExcluded(edge.x, edge.z)) continue;
          // Give already visible storefronts a small margin near the capacity boundary.
          candidates.push({ frontage, priority: dist - (active.has(id) ? 12 : 0) });
        }
      }
    }

    candidates.sort((a, b) => a.priority - b.priority);
    wanted.clear();
    for (const { frontage } of candidates.slice(0, MAX_ACTIVE_SHOPS)) wanted.set(frontage.id, frontage);
    for (const [id, entry] of active) {
      const next = wanted.get(id);
      const { shop, edge } = entry.frontage;
      if (next && shop.name === next.shop.name && shop.archetype === next.shop.archetype &&
          edge.x === next.edge.x && edge.z === next.edge.z && edge.nx === next.edge.nx &&
          edge.nz === next.edge.nz && edge.edgeLength === next.edge.edgeLength) {
        retained++;
      } else {
        remove(id, entry);
      }
    }
    for (const { shop } of wanted.values()) {
      if (prototypes.has(shop.archetype) || loading.has(shop.archetype)) continue;
      loading.add(shop.archetype);
      // Asset completion only publishes the prototype. Scene work is metered in update().
      void loadShopPrototype(shop.archetype).then((model) => {
        loading.delete(shop.archetype);
        if (!disposed) prototypes.set(shop.archetype, model);
      });
    }
  };

  const mount = (frontage: ShopFrontage, proto: THREE.Object3D) => {
    const { shop: resolved, edge } = frontage;
    const shop = proto.clone(true) as THREE.Group;
    const hTex = getHorizontalSignTex(resolved);
    const vTex = getVerticalBladeTex(resolved);
    const neonColor = new THREE.Color(resolved.neon);
    const entry: ActiveShop = {
      frontage, group: shop, materials: [], neon: [],
      signs: [hTex, vTex].filter((texture): texture is THREE.CanvasTexture => texture !== null),
    };

    shop.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      const next = mats.map((m) => {
        if (!m) return m;
        if (m.name === "Mat_SignFace" && hTex) {
          const c = m.clone() as THREE.MeshStandardMaterial;
          c.map = hTex;
          c.emissiveMap = hTex;
          c.emissive.set(0xffffff);
          c.emissiveIntensity = 0.85;
          c.needsUpdate = true;
          entry.materials.push(c);
          entry.neon.push({ mat: c, base: 0.85 });
          return c;
        }
        if (m.name === "Mat_BladeSign" && vTex) {
          const c = m.clone() as THREE.MeshStandardMaterial;
          c.map = vTex;
          c.emissiveMap = vTex;
          c.emissive.set(0xffffff);
          c.emissiveIntensity = 1.05;
          c.needsUpdate = true;
          entry.materials.push(c);
          entry.neon.push({ mat: c, base: 1.05 });
          return c;
        }
        if (m.name === "Mat_NeonPrimary" || m.name === "Mat_NeonAccent") {
          const c = m.clone() as THREE.MeshStandardMaterial;
          if (m.name === "Mat_NeonPrimary") {
            c.color.copy(neonColor);
            c.emissive.copy(neonColor);
          }
          const base = c.emissiveIntensity || 4.5;
          entry.materials.push(c);
          entry.neon.push({ mat: c, base });
          return c;
        }
        if (m.name === "Mat_Glass" || m.name === "Mat_WarmInterior") {
          const material = prepareFacadeMaterial(m, node.geometry);
          if (m.name === "Mat_WarmInterior") entry.neon.push({ mat: material, base: 1.15 });
          return material;
        }
        if (m.name === "Mat_Lantern") {
          const c = m.clone() as THREE.MeshStandardMaterial;
          const base = c.emissiveIntensity || 2.2;
          entry.materials.push(c);
          entry.neon.push({ mat: c, base });
          return c;
        }
        return m;
      });
      node.material = Array.isArray(node.material) ? next : next[0]!;
    });

    const gy = groundHeightAt(edge.x, edge.z);
    const baseY = Number.isFinite(gy) ? gy : 0;
    const yaw = Math.atan2(edge.nx, edge.nz);
    // Snap flush against the building facade (+0.04m instead of +0.14m so shops feel embedded in the ground floor)
    shop.position.set(edge.x + edge.nx * 0.04, baseY, edge.z + edge.nz * 0.04);
    shop.rotation.y = yaw;
    const fitScaleX = THREE.MathUtils.clamp((edge.edgeLength - 0.8) / 5.6, 0.82, 1.18);
    shop.scale.set(fitScaleX, 1, 1);

    // Recessed 3D interior parallax diorama (warm counter, glowing pendant lamps, backlit shelf) behind translucent glass
    const interiorCounterMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.55 });
    const interiorGlowMat = new THREE.MeshStandardMaterial({ color: 0xfff7ed, emissive: 0xfdba74, emissiveIntensity: 1.4, roughness: 0.25 });
    const counter = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.92, 0.55), interiorCounterMat);
    counter.position.set(0.6, 0.46, -0.58);
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.15, 0.14), interiorCounterMat);
    shelf.position.set(0.6, 1.65, -0.92);
    const pendant1 = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), interiorGlowMat);
    pendant1.position.set(-0.2, 2.35, -0.45);
    const pendant2 = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), interiorGlowMat);
    pendant2.position.set(1.3, 2.35, -0.45);
    shop.add(counter, shelf, pendant1, pendant2);
    entry.materials.push(interiorCounterMat, interiorGlowMat);
    entry.neon.push({ mat: interiorGlowMat, base: 1.4 });

    shop.name = `storefront:${resolved.name}`;
    shop.userData.buildingId = frontage.id;
    shop.updateMatrixWorld(true);
    shop.traverse((o) => { o.matrixAutoUpdate = false; });

    applyNight(entry);
    root.add(shop);
    active.set(frontage.id, entry);
    added++;
  };

  return {
    setBuildings(nextRegion, buildings) {
      if (indexJob !== undefined) indexFrames.cancel(indexJob);
      if (region !== nextRegion) {
        for (const [id, entry] of active) remove(id, entry);
        wanted.clear();
        index.clear();
        region = nextRegion;
      }
      const nextIndex: ShopIndex = new Map();
      let cursor = 0;
      const slice = () => {
        const end = Math.min(cursor + 512, buildings.length);
        for (; cursor < end; cursor++) {
          const building = buildings[cursor]!;
          if (building.footprint.length < 3 || building.height < 4.5) continue;
          const shop = resolveRealOsmShop(building);
          if (!shop) continue;
          const edge = doorPositionFor(building);
          if (edge.edgeLength < 5.6) continue;
          const { x, z } = edge;
          const key = `${Math.floor(x / SHOP_CELL_SIZE)},${Math.floor(z / SHOP_CELL_SIZE)}`;
          const list = nextIndex.get(key);
          const frontage = { id: building.id, shop, edge };
          if (list) list.push(frontage);
          else nextIndex.set(key, [frontage]);
        }
        if (cursor < buildings.length) {
          indexJob = indexFrames.request(slice);
          return;
        }
        indexJob = undefined;
        index = nextIndex;
        lastFocusX = Infinity;
      };
      indexJob = indexFrames.request(slice);
    },
    setNightFactor(night) {
      nightFactor = THREE.MathUtils.clamp(night, 0, 1);
      for (const entry of active.values()) applyNight(entry);
    },
    update(focus) {
      if (Math.hypot(focus.x - lastFocusX, focus.z - lastFocusZ) > 38) refreshNearby(focus.x, focus.z);
      visibleCount = 0;
      for (const [id, entry] of active) {
        const { x, z } = entry.frontage.edge;
        entry.group.visible = hasBuildingFacade(id, x, z);
        if (entry.group.visible) visibleCount++;
      }
      for (const candidate of wanted.values()) {
        if (active.has(candidate.id)) continue;
        const proto = prototypes.get(candidate.shop.archetype);
        if (!proto || !hasBuildingFacade(candidate.id, candidate.edge.x, candidate.edge.z)) continue;
        mount(candidate, proto);
        visibleCount++;
        break;
      }
    },
    stats() {
      return { active: visibleCount, awaiting: wanted.size - visibleCount, added, removed, retained, scans };
    },
    dispose() {
      disposed = true;
      if (indexJob !== undefined) indexFrames.cancel(indexJob);
      for (const [id, entry] of active) remove(id, entry);
      for (const job of pendingShaders) indexFrames.cancel(job);
      pendingShaders.clear();
      for (const material of facadeMaterials.values()) material.dispose();
      facadeMaterials.clear();
      wanted.clear();
      index.clear();
      scene.remove(root);
    },
  };
}
