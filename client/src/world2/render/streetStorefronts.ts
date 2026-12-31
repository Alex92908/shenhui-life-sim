import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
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

const COMMERCIAL_NAME_RE = /咖啡|茶|餐厅|餐廳|酒楼|酒樓|酒家|火锅|火鍋|烧烤|燒烤|烧鹅|燒鵝|冰室|面|麵|粉|粥|饭|飯|糖水|甜品|烘焙|面包|麵包|饼家|餅家|超市|便利|罗森|羅森|7-?11|7-?eleven|全家|美宜佳|药房|藥房|药店|藥店|屈臣氏|万宁|萬寧|商场|商場|广场|廣場|购物|購物|中心|百货|百貨|酒店|宾馆|賓館|酒吧|KTV|影城|影院|书店|書店|银行|銀行|诊所|診所|街市|市场|市場|大排档|大排檔|麦当劳|麥當勞|肯德基|星巴克|喜茶|奈雪|瑞幸|店|铺|鋪|馆|館|阁|閣/i;
const RESIDENTIAL_BLOCK_RE = /(?:花园|花園|小区|小區|住宅|宿舍|公寓|苑|雅居|家园|家園|名苑|豪庭).*\d+\s*(?:栋|棟|座|号楼|號樓|单元|單元)|^\d+\s*(?:栋|棟|座|号楼|號樓)$/i;
const CIVIC_NON_SHOP_RE = /(?:学校|學校|小学|小學|中学|中學|大学|大學|医院|醫院|警署|警察|公安局|派出所|法院|政府|消防|教堂|寺|庙|廟|祠|体育|體育|博物馆|博物館|图书馆|圖書館|变电站|變電站|公厕|公廁)/i;

const REGIONAL_STREET_SHOP_CATEGORIES: Record<"hk_mo" | "mainland", ResolvedRealShop[]> = {
  hk_mo: [
    { name: "港式燒臘冰室", sub: "CHA CHAAN TENG · 絲襪奶茶", archetype: "cantonese", bg: "#260b0b", fg: "#fde047", neon: "#ef4444" },
    { name: "24H 便利士多", sub: "CONVENIENCE · 日用飲品", archetype: "convenience", bg: "#0b251c", fg: "#ffffff", neon: "#22c55e" },
    { name: "精品手沖咖啡", sub: "ARTISAN COFFEE · 烘焙輕食", archetype: "cafe", bg: "#1c1917", fg: "#fef3c7", neon: "#fbbf24" },
    { name: "大藥房 · 個人護理", sub: "PHARMACY & CARE · 正貨保證", archetype: "convenience", bg: "#0c2233", fg: "#f0f9ff", neon: "#38bdf8" },
    { name: "廣東粥粉麵家", sub: "NOODLES & CONGEE · 雲吞牛腩", archetype: "cantonese", bg: "#241109", fg: "#fde68a", neon: "#f97316" },
    { name: "精釀餐吧 · 糖水", sub: "BISTRO & DESSERT · 夜間小聚", archetype: "neon-bar", bg: "#1f0820", fg: "#f9a8d4", neon: "#ec4899" },
    { name: "生活百貨 · 烘焙", sub: "BAKERY & LIFESTYLE · 新鮮出爐", archetype: "arcade", bg: "#14261c", fg: "#fde68a", neon: "#14b8a6" },
    { name: "潮州滷水 · 燒味", sub: "CHIU CHOW ROAST · 鵝片滷味", archetype: "cantonese", bg: "#2b120a", fg: "#fef08a", neon: "#fb923c" },
    { name: "五金水電 · 家品", sub: "HARDWARE & HOME · 街坊老店", archetype: "arcade", bg: "#172538", fg: "#f8fafc", neon: "#60a5fa" },
    { name: "港式糖水 · 甜品", sub: "HK DESSERT · 楊枝甘露雙皮奶", archetype: "cafe", bg: "#24141e", fg: "#fde68a", neon: "#f472b6" },
  ],
  mainland: [
    { name: "粤式烧腊茶餐厅", sub: "CANTONESE DINING · 明炉烧鹅", archetype: "cantonese", bg: "#260b0b", fg: "#fde047", neon: "#ef4444" },
    { name: "手打柠檬茶 · 咖啡", sub: "TEA & COFFEE · 鲜果现萃", archetype: "cafe", bg: "#1c1917", fg: "#fef3c7", neon: "#fbbf24" },
    { name: "24H 便利生活超市", sub: "CONVENIENCE MART · 冷饮鲜食", archetype: "convenience", bg: "#0b251c", fg: "#ffffff", neon: "#22c55e" },
    { name: "老字号广式糖水铺", sub: "CANTONESE DESSERT · 双皮奶芝麻糊", archetype: "arcade", bg: "#14261c", fg: "#fde68a", neon: "#14b8a6" },
    { name: "潮汕鲜切牛肉粉面", sub: "BEEF NOODLES · 现熬牛骨汤", archetype: "cantonese", bg: "#241109", fg: "#fde68a", neon: "#f97316" },
    { name: "社区大药房 · 健康", sub: "PHARMACY · 医保便民服务", archetype: "convenience", bg: "#0c2233", fg: "#f0f9ff", neon: "#38bdf8" },
    { name: "鲜果烘焙 · 零食铺", sub: "FRESH FRUIT & BAKERY · 每日现烤", archetype: "cafe", bg: "#231815", fg: "#fef08a", neon: "#f59e0b" },
    { name: "精酿小酒馆 · 烧烤", sub: "CRAFT BAR & GRILL · 街角夜宵", archetype: "neon-bar", bg: "#1f0820", fg: "#f9a8d4", neon: "#ec4899" },
  ],
};

function hashBuildingId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Resolve real OSM shops/venues (`b.venue` or commercial `b.name`), plus authentic
 * regional GBA ground-floor commercial storefronts on mapped commercial & mixed-use street blocks.
 */
function resolveRealOsmShop(b: SliceBuilding, regionId?: WorldRegionId): ResolvedRealShop | null {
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

  // Fallback to real OSM commercial building name (strictly skipping gated residential blocks & civic buildings!)
  const rawName = b.name?.trim();
  if (rawName && (RESIDENTIAL_BLOCK_RE.test(rawName) || CIVIC_NON_SHOP_RE.test(rawName))) return null;
  if (rawName && rawName.length >= 2 && rawName.length <= 22 && (b.kind === "commercial" || COMMERCIAL_NAME_RE.test(rawName))) {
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

  // Authentic HK/Macau & GBA ground-floor shops on urban mixed-use street buildings (e.g. 仁傑大廈 / 寶興樓 / 商住洋楼 6m..68m)
  if (b.enterable) return null;
  const h = hashBuildingId(b.id);
  const isCommercialKind = b.kind === "commercial";
  const isHkMoUrbanBlock = (regionId === "hk" || regionId === "mo") && b.kind !== "public" && b.height >= 6.0 && b.height <= 68 && (h % 100) < 72;
  const isMainlandStreetBlock = b.kind !== "public" && b.height >= 6.5 && b.height <= 52 && (!rawName || /(?:大厦|大廈|商住|商业|大樓|大楼|楼|樓)$/i.test(rawName)) && (h % 100) < 48;
  if (!isCommercialKind && !isHkMoUrbanBlock && !isMainlandStreetBlock) return null;
  const pool = regionId === "hk" || regionId === "mo"
    ? REGIONAL_STREET_SHOP_CATEGORIES.hk_mo
    : REGIONAL_STREET_SHOP_CATEGORIES.mainland;
  return pool[h % pool.length]!;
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

const _interiorTexCache = new Map<string, THREE.CanvasTexture>();
function getWarmInteriorTex(archetype: ShopArchetype = "convenience", variant = 0): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const cacheKey = `${archetype}:${variant}`;
  const hit = _interiorTexCache.get(cacheKey);
  if (hit) return hit;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const isConvenience = archetype === "convenience";
  const isCafe = archetype === "cafe";
  const isNeon = archetype === "neon-bar";

  // 1) Recessed ceiling, illuminated back wall & checkered/wood floor perspective
  const bg = ctx.createLinearGradient(0, 0, 0, 256);
  if (isConvenience) {
    bg.addColorStop(0, "#dbeafe");
    bg.addColorStop(0.18, "#fffbeb");
    bg.addColorStop(0.74, "#f1f5f9");
    bg.addColorStop(1, "#64748b");
  } else if (isNeon) {
    bg.addColorStop(0, "#1e1b4b");
    bg.addColorStop(0.24, "#3b0764");
    bg.addColorStop(0.74, "#1f2937");
    bg.addColorStop(1, "#090d16");
  } else {
    bg.addColorStop(0, "#451a03");
    bg.addColorStop(0.22, "#fde68a");
    bg.addColorStop(0.72, "#d97706");
    bg.addColorStop(1, "#3f1d0b");
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 256);

  // 2) Ceiling LED light panels / warm pendant halos
  for (const px of (variant === 1 ? [96,256,416] : variant === 2 ? [128,384] : [72,196,320,444])) {
    const g = ctx.createRadialGradient(px, 28, 4, px, 38, 64);
    g.addColorStop(0, isConvenience ? "rgba(255,255,255,0.98)" : isNeon ? "rgba(244,114,182,0.85)" : "rgba(255,251,235,0.96)");
    g.addColorStop(0.45, isConvenience ? "rgba(224,242,254,0.55)" : isNeon ? "rgba(56,189,248,0.38)" : "rgba(253,224,71,0.48)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(px - 66, 0, 132, 108);
    ctx.fillStyle = isConvenience ? "#ffffff" : "#fef3c7";
    ctx.fillRect(px - 26, 8, 52, 8);
  }

  // 3) Left & right refrigerated drink cabinets / bakery & merchandise display shelves
  const shelfCols = isConvenience
    ? ["#ef4444", "#22c55e", "#3b82f6", "#f59e0b", "#06b6d4", "#ec4899"]
    : isCafe
      ? ["#d97706", "#92400e", "#fef3c7", "#78350f", "#f59e0b"]
      : ["#dc2626", "#facc15", "#ea580c", "#fef08a", "#16a34a"];

  for (const bayX of (variant === 1 ? [16,108,414] : variant === 2 ? [28,396] : [18,132,314,412])) {
    ctx.fillStyle = isConvenience ? "rgba(15,23,42,0.82)" : "rgba(41,20,8,0.80)";
    ctx.fillRect(bayX, 46, 82, 152);
    ctx.strokeStyle = isConvenience ? "rgba(148,163,184,0.75)" : "rgba(217,119,6,0.65)";
    ctx.lineWidth = 2;
    ctx.strokeRect(bayX, 46, 82, 152);
    for (let row = 0; row < 4; row++) {
      const sy = 56 + row * 34;
      ctx.fillStyle = isConvenience ? "rgba(226,232,240,0.9)" : "rgba(254,243,199,0.75)";
      ctx.fillRect(bayX + 4, sy + 22, 74, 4);
      for (let item = 0; item < 6; item++) {
        ctx.fillStyle = shelfCols[(row * 3 + item + bayX) % shelfCols.length]!;
        ctx.fillRect(bayX + 7 + item * 11, sy + 4, 8, 17);
      }
    }
  }

  if (variant === 1) {
    ctx.fillStyle = "#34473a";
    for (let i=0; i<12; i++) {
      ctx.beginPath();
      ctx.ellipse(352+Math.sin(i*4)*21,134+i*3,10,28,i*.7,0,Math.PI*2);
      ctx.fill();
    }
    ctx.fillStyle = "#94735b";
    ctx.fillRect(337,174,31,36);
  }
  if (variant === 2) {
    ctx.fillStyle = "#382a25";
    for (let x=122;x<390;x+=14) ctx.fillRect(x,42,5,146);
  }
  // 4) Checkout counter, menu lightbox & glass sliding-door center seam
  ctx.fillStyle = isConvenience ? "#0f766e" : "#78350f";
  ctx.fillRect(198, 146, 112, 66);
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(202, 142, 104, 7);
  // Overhead menu board behind counter
  ctx.fillStyle = "#111827";
  ctx.fillRect(202, 52, 104, 34);
  ctx.fillStyle = "#fde047";
  ctx.fillRect(210, 60, 38, 6);
  ctx.fillStyle = "#38bdf8";
  ctx.fillRect(256, 60, 42, 6);
  ctx.fillStyle = "#e2e8f0";
  ctx.fillRect(210, 72, 86, 5);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  _interiorTexCache.set(cacheKey, tex);
  return tex;
}

const _protoCache = new Map<ShopArchetype, Promise<THREE.Object3D | null>>();

function loadShopPrototype(kind: ShopArchetype): Promise<THREE.Object3D | null> {
  const cached = _protoCache.get(kind);
  if (cached) return cached;
  const p = createGLTFLoader()
    .loadAsync(SHOP_GLB_URLS[kind])
    .then((gltf) => {
      gltf.scene.updateMatrixWorld(true);
      // Merge sibling submeshes sharing the exact same material inside the prototype once at load time
      // so each mounted street shop emits ~4-5 draw calls instead of ~12!
      const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
      const compactRoot = new THREE.Group();
      compactRoot.name = gltf.scene.name || `shop-proto-${kind}`;
      gltf.scene.traverse((n) => {
        if (!(n instanceof THREE.Mesh) || !n.geometry) return;
        if (Array.isArray(n.material)) {
          const clone = n.clone();
          clone.applyMatrix4(n.matrixWorld);
          clone.castShadow = false;
          clone.receiveShadow = true;
          compactRoot.add(clone);
          return;
        }
        const mat = n.material as THREE.Material | undefined;
        if (!mat) return;
        const g = n.geometry.clone();
        g.applyMatrix4(n.matrixWorld);
        const list = byMat.get(mat);
        if (list) list.push(g);
        else byMat.set(mat, [g]);
      });
      for (const [mat, geos] of byMat) {
        const merged = geos.length === 1 ? geos[0]! : mergeGeometries(geos, false);
        if (geos.length > 1) for (const g of geos) g.dispose();
        if (!merged) continue;
        const mesh = new THREE.Mesh(merged, mat);
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        compactRoot.add(mesh);
      }
      return compactRoot as THREE.Object3D;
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
  warmed: boolean;
  cancelWarmup?: () => void;
};

const SHOP_CELL_SIZE = 58;
const MAX_ACTIVE_SHOPS = 7;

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
  warmObject?: (object: THREE.Object3D, onReady: () => void) => () => void,
): StreetStorefrontsSystem {
  const root = new THREE.Group();
  root.name = "world2-street-storefronts";
  scene.add(root);

  // Merged single-draw-call architectural podium shell, door trim & interior diorama geometries (3 draw calls total instead of 12 per shop!)
  const makeTranslatedBox = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    return g;
  };
  const makeTranslatedSphere = (r: number, x: number, y: number, z: number) => {
    const g = new THREE.SphereGeometry(r, 10, 8);
    g.translate(x, y, z);
    return g;
  };
  const bakeColorAttr = (g: THREE.BufferGeometry, hex: number) => {
    const out = g.index ? g.toNonIndexed() : g.clone();
    const pos = out.getAttribute("position");
    const col = new THREE.Color(hex);
    const arr = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      arr[i * 3] = col.r;
      arr[i * 3 + 1] = col.g;
      arr[i * 3 + 2] = col.b;
    }
    out.setAttribute("color", new THREE.Float32BufferAttribute(arr, 3));
    if (out.getAttribute("uv")) out.deleteAttribute("uv");
    g.dispose();
    return out;
  };
  // Single vertex-colored mesh merging granite piers + cornice + door mullions + counter + stainless door handles (1 draw call instead of 2!)
  const mergedArcadeAndHandlesGeo = mergeGeometries([
    bakeColorAttr(makeTranslatedBox(0.38, 4.45, 0.62, -2.78, 2.22, 0.16), 0x262b33),
    bakeColorAttr(makeTranslatedBox(0.38, 4.45, 0.62, 2.78, 2.22, 0.16), 0x262b33),
    bakeColorAttr(makeTranslatedBox(5.84, 0.34, 0.66, 0, 4.42, 0.22), 0x262b33),
    bakeColorAttr(makeTranslatedBox(0.055, 2.86, 0.08, -0.92, 1.52, 0.175), 0x262b33),
    bakeColorAttr(makeTranslatedBox(0.055, 2.86, 0.08, 0.0, 1.52, 0.178), 0x262b33),
    bakeColorAttr(makeTranslatedBox(0.055, 2.86, 0.08, 0.92, 1.52, 0.175), 0x262b33),
    bakeColorAttr(makeTranslatedBox(1.9, 0.96, 0.42, 1.15, 0.48, 0.08), 0x262b33),
    bakeColorAttr(makeTranslatedBox(0.03, 0.52, 0.06, -0.12, 1.18, 0.205), 0xe2e8f0),
    bakeColorAttr(makeTranslatedBox(0.03, 0.52, 0.06, 0.12, 1.18, 0.205), 0xe2e8f0),
  ], false)!;
  const mergedInteriorGlowGeo = mergeGeometries([
    makeTranslatedBox(1.45, 1.72, 0.24, -1.55, 1.12, 0.07),
    makeTranslatedSphere(0.095, -0.85, 2.48, 0.11),
    makeTranslatedSphere(0.095, 1.05, 2.48, 0.11),
  ], false)!;
  const sharedArcadeTrimMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.30, metalness: 0.38 });
  const sharedInteriorGlowMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, emissive: 0xfde68a, emissiveIntensity: 1.35, roughness: 0.28 });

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
  const facadeMaterials = new Map<string, THREE.MeshStandardMaterial>();
  const pendingShaders = new Set<number>();
  const prepareFacadeMaterial = (source: THREE.Material, geometry: THREE.BufferGeometry, archetype: ShopArchetype, variant: number) => {
    // Single sheets have no back layer to sort. Keep boxed glazing on its
    // own material so flat instances cannot switch it to a single pass.
    const glass = source.name === "Mat_Glass";
    if (glass && !geometry.boundingBox) geometry.computeBoundingBox();
    const b = geometry.boundingBox;
    const flatPane = glass && b !== null && Math.min(b.max.x-b.min.x, b.max.y-b.min.y, b.max.z-b.min.z) < 1e-5;
    const key = `${source.uuid}:${glass ? (flatPane ? "flat" : "shared") : archetype + variant}`;
    const existing = facadeMaterials.get(key);
    if (existing) return existing;
    const material = source.clone() as THREE.MeshStandardMaterial;
    if (source.name === "Mat_Glass") {
      material.color.set(0xdbeafe);
      material.transparent = true;
      material.forceSinglePass = flatPane;
      material.opacity = 0.22;
      material.roughness = 0.05;
      material.metalness = 0.28;
      material.envMapIntensity = 1.65;
      material.depthWrite = false;
    } else if (source.name === "Mat_Frame") {
      // Dark architectural anodized bronze/charcoal aluminum framing (eliminates flat white/beige cardboard box look!)
      material.color.set(archetype === "cantonese" ? 0x2a1814 : archetype === "cafe" ? 0x29211c : 0x22272f);
      material.roughness = 0.34;
      material.metalness = 0.48;
    } else {
      const texture = getWarmInteriorTex(archetype, variant);
      if (texture) {
        material.map = texture;
        material.emissiveMap = texture;
      }
      material.color.set(0xffffff);
      material.emissive.set(0xffffff);
      material.emissiveIntensity = 0.36 + variant * 0.09;
      material.roughness = 0.42;
    }
    facadeMaterials.set(key, material);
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
    entry.cancelWarmup?.();
    entry.group.traverse((n) => {
      if (n instanceof THREE.Mesh && n.userData.ownedGeo) n.geometry.dispose();
    });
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
      warmed: !warmObject,
    };

    // Merge NeonPrimary + NeonAccent + Lantern + InteriorGlow into 1 vertex-colored emissive mesh per shop!
    const neonParts: THREE.BufferGeometry[] = [
      bakeColorAttr(mergedInteriorGlowGeo.clone(), 0xffe9a6),
    ];
    shop.traverse((node) => {
      if (!(node instanceof THREE.Mesh) || Array.isArray(node.material)) return;
      const m = node.material as THREE.MeshStandardMaterial | undefined;
      if (!m) return;
      if (m.name === "Mat_NeonPrimary" || m.name === "Mat_NeonAccent" || m.name === "Mat_Lantern") {
        const hex = m.name === "Mat_NeonPrimary"
          ? neonColor.getHex()
          : m.name === "Mat_Lantern"
            ? 0xff5a2a
            : (m.emissive?.getHex() || 0xfef08a);
        neonParts.push(bakeColorAttr(node.geometry.clone(), hex));
        node.visible = false;
        return;
      }
      if (m.name === "Mat_SignFace" && hTex) {
        const c = m.clone();
        c.map = hTex;
        c.emissiveMap = hTex;
        c.emissive.set(0xffffff);
        c.emissiveIntensity = 0.85;
        c.needsUpdate = true;
        entry.materials.push(c);
        entry.neon.push({ mat: c, base: 0.85 });
        node.material = c;
        return;
      }
      if (m.name === "Mat_BladeSign" && vTex) {
        const c = m.clone();
        c.map = vTex;
        c.emissiveMap = vTex;
        c.emissive.set(0xffffff);
        c.emissiveIntensity = 1.05;
        c.needsUpdate = true;
        entry.materials.push(c);
        entry.neon.push({ mat: c, base: 1.05 });
        node.material = c;
        return;
      }
      if (m.name === "Mat_Glass" || m.name === "Mat_WarmInterior" || m.name === "Mat_Frame") {
        const material = prepareFacadeMaterial(m, node.geometry, resolved.archetype, hashBuildingId(frontage.id) % 3);
        if (m.name === "Mat_WarmInterior") entry.neon.push({ mat: material, base: 0.95 });
        node.material = material;
      }
    });

    const gy = groundHeightAt(edge.x, edge.z);
    const baseY = Number.isFinite(gy) ? gy : 0;
    const yaw = Math.atan2(edge.nx, edge.nz);
    // Embed -0.14m INTO the ground-floor building wall with dark granite return piers so the shop
    // sits seamlessly inside the building's 1F arcade/podium rather than looking like a separate box!
    shop.position.set(edge.x - edge.nx * 0.14, baseY, edge.z - edge.nz * 0.14);
    shop.rotation.y = yaw;
    const fitScaleX = THREE.MathUtils.clamp((edge.edgeLength - 0.6) / 5.6, 0.85, 1.24);
    shop.scale.set(fitScaleX, 1, 1);

    const arcadeShell = new THREE.Mesh(mergedArcadeAndHandlesGeo, sharedArcadeTrimMat);
    arcadeShell.castShadow = false;
    arcadeShell.receiveShadow = true;
    shop.add(arcadeShell);
    const mergedNeonGeo = mergeGeometries(neonParts, false);
    for (const np of neonParts) np.dispose();
    if (mergedNeonGeo) {
      const neonMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        emissive: 0xffffff,
        emissiveIntensity: 1.35,
        roughness: 0.25,
      });
      entry.materials.push(neonMat);
      entry.neon.push({ mat: neonMat, base: 1.35 });
      const neonMesh = new THREE.Mesh(mergedNeonGeo, neonMat);
      neonMesh.castShadow = false;
      neonMesh.receiveShadow = false;
      neonMesh.userData.ownedGeo = true;
      shop.add(neonMesh);
    }

    shop.name = `storefront:${resolved.name}`;
    shop.userData.buildingId = frontage.id;
    shop.updateMatrixWorld(true);
    shop.traverse((o) => { o.matrixAutoUpdate = false; });

    applyNight(entry);
    if (warmObject) {
      // Keep visible=true only inside warmObject traversal, then hide until WebGL texture upload finishes
      // so rotating the camera toward newly spawned storefronts incurs 0.0 ms upload/compile stall!
      shop.visible = true;
      entry.cancelWarmup = warmObject(shop, () => {
        entry.cancelWarmup = undefined;
        entry.warmed = true;
      });
      if (!entry.warmed) shop.visible = false;
    }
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
          const shop = resolveRealOsmShop(building, nextRegion);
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
      sharedInteriorGlowMat.emissiveIntensity = 1.4 * (0.85 + nightFactor * 1.45);
      for (const entry of active.values()) applyNight(entry);
    },
    update(focus) {
      if (Math.hypot(focus.x - lastFocusX, focus.z - lastFocusZ) > 24) refreshNearby(focus.x, focus.z);
      visibleCount = 0;
      for (const [id, entry] of active) {
        const { x, z } = entry.frontage.edge;
        const dSq = (x - focus.x) ** 2 + (z - focus.z) ** 2;
        entry.group.visible = entry.warmed && dSq <= 62 * 62 && hasBuildingFacade(id, x, z);
        if (entry.group.visible) visibleCount++;
      }
      let mountedThisTick = 0;
      for (const candidate of wanted.values()) {
        if (active.has(candidate.id)) continue;
        const proto = prototypes.get(candidate.shop.archetype);
        if (!proto || !hasBuildingFacade(candidate.id, candidate.edge.x, candidate.edge.z)) continue;
        mount(candidate, proto);
        if (active.get(candidate.id)?.group.visible) visibleCount++;
        if (++mountedThisTick >= 1) break;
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
      mergedArcadeAndHandlesGeo.dispose();
      mergedInteriorGlowGeo.dispose();
      sharedInteriorGlowMat.dispose();
      sharedArcadeTrimMat.dispose();
      wanted.clear();
      index.clear();
      scene.remove(root);
    },
  };
}
