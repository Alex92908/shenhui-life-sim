import { measuredLandmarkBounds } from "./landmarkBounds";
import { hasPodiumVehiclePassage } from "./westKowloonVehiclePassages";
import huaqiaoFacadePilot from "../data/huaqiaoFacadePilot.json";
import huaqiaoMappedBuildings from "../data/huaqiaoMappedBuildings.json";
import * as THREE from "three";
import { createGLTFLoader } from "../gameplay/modelLoader";
import { buildingDisplayName, type SliceBuilding, type SliceCity } from "../cityData";
import { GBA_ICONIC_PACK70_SITES } from "../data/gbaIconicPack";
import { footprintArea, hashStr } from "./buildings";

export type GbaKitArchetype =
  | "office-glass"
  | "office-champagne"
  | "res-modern"
  | "res-jade"
  | "urban-village"
  | "qilou"
  | "commercial-mall"
  | "tech-campus"
  | "hk-screen-tower"
  | "curved-glass-mall"
  | "redbrick-estate"
  | "village-shopfront"
  | "skybridge-office"
  | "cantonese-arcade"
  | "white-minimal-loft"
  | "hotel-podium-tower";

export interface KitPlacement {
  id: string;
  archetype: GbaKitArchetype;
  cx: number;
  cz: number;
  width: number;
  depth: number;
  height: number;
  yaw: number;
  tintHex: number;
  hasShopSign: boolean;
  signIdx: number;
  displayName: string | null;
}

const ARCHETYPE_URLS: Record<GbaKitArchetype, string> = {
  "office-glass": "/models/world/buildings/gba-office-glass.glb?v=3",
  "office-champagne": "/models/world/buildings/gba-office-champagne.glb",
  "res-modern": "/models/world/buildings/gba-res-modern-tower.glb?v=3",
  "res-jade": "/models/world/buildings/gba-res-jade-tower.glb",
  "urban-village": "/models/world/buildings/gba-urban-village.glb?v=3",
  "qilou": "/models/world/buildings/gba-qilou-shophouse.glb?v=3",
  "commercial-mall": "/models/world/buildings/gba-commercial-mall.glb?v=3",
  "tech-campus": "/models/world/buildings/gba-tech-campus.glb",
  "hk-screen-tower": "/models/world/buildings/gba-hk-screen-tower.glb?v=3",
  "curved-glass-mall": "/models/world/buildings/gba-curved-glass-mall.glb",
  "redbrick-estate": "/models/world/buildings/gba-redbrick-estate.glb",
  "village-shopfront": "/models/world/buildings/gba-village-shopfront.glb",
  "skybridge-office": "/models/world/buildings/gba-skybridge-office.glb",
  "cantonese-arcade": "/models/world/buildings/gba-cantonese-arcade-corner.glb",
  "white-minimal-loft": "/models/world/buildings/gba-white-minimal-loft.glb",
  "hotel-podium-tower": "/models/world/buildings/gba-hotel-podium-tower.glb",
};

const ALL_ARCHETYPES = Object.keys(ARCHETYPE_URLS) as GbaKitArchetype[];

// Photographic Greater Bay Area architectural variation (12 realistic stone, ivory, pearl, sandstone & cool-glass shifts)
const ARCHITECTURAL_TINTS = [
  0xffffff,
  0xfbf3e6,
  0xedf2f6,
  0xf7ece0,
  0xedf3ef,
  0xf5ede3,
  0xe7eff4,
  0xf3eae0,
  0xf8f5ef,
  0xeaeef2,
  0xf4e8dc,
  0xefeae2,
] as const;

// 16 authentic Greater Bay Area street-level Chinese shopfront signs (4x4 atlas = 1 draw call!)
const GBA_SHOP_SIGNS: ReadonlyArray<{ title: string; sub: string; bg: string; fg: string; accent: string }> = [
  { title: "冰室茶餐厅", sub: "港式奶茶 · 菠萝油", bg: "#14483a", fg: "#f7ebd2", accent: "#d9a24c" },
  { title: "布拉肠粉王", sub: "石磨现蒸 · 艇仔粥", bg: "#8c1d18", fg: "#fff5df", accent: "#f2c15a" },
  { title: "美宜佳便利店", sub: "24H 社区生活超市", bg: "#b52126", fg: "#ffffff", accent: "#f7d44c" },
  { title: "大参林大药房", sub: "医保定点 · 24H送药", bg: "#0f6b47", fg: "#ffffff", accent: "#9be5b8" },
  { title: "手打柠檬茶", sub: "鸭屎香 · 现捣鲜果", bg: "#1c3f59", fg: "#f4f7f9", accent: "#f0c954" },
  { title: "隆江猪脚饭", sub: "正宗卤味 · 白切鸡", bg: "#7d2a1b", fg: "#fff2d6", accent: "#e8a84a" },
  { title: "粤式烧腊茶居", sub: "深井烧鹅 · 蜜汁叉烧", bg: "#5c1b24", fg: "#fcefd6", accent: "#dfb060" },
  { title: "钱大妈生鲜", sub: "不卖隔夜肉 · 社区菜市", bg: "#a81d22", fg: "#ffffff", accent: "#f5c542" },
  { title: "潮汕牛肉火锅", sub: "现切吊龙 · 手打牛丸", bg: "#212b38", fg: "#f6ebd4", accent: "#d49b4b" },
  { title: "顺德双皮奶", sub: "姜撞奶 · 岭南糖水铺", bg: "#1e4b63", fg: "#f7f3e8", accent: "#e8c068" },
  { title: "老广煲仔饭", sub: "腊味排骨 · 砂锅焦香", bg: "#6b2619", fg: "#fdf0d5", accent: "#e5a94c" },
  { title: "点都德·早茶", sub: "手工虾饺 · 红米肠", bg: "#263d34", fg: "#f5ead6", accent: "#cfa054" },
  { title: "24H 便利店", sub: "关东煮 · 现磨咖啡", bg: "#1a4a7a", fg: "#ffffff", accent: "#5cd1a8" },
  { title: "数码快修中心", sub: "手机贴膜 · 电脑维护", bg: "#202c3d", fg: "#e6f2ff", accent: "#4da6ff" },
  { title: "社区美发沙龙", sub: "精剪造型 · 护理烫染", bg: "#2c2836", fg: "#f4ece1", accent: "#d9a97c" },
  { title: "鲜果烘焙坊", sub: "每日现烤 · 港式蛋挞", bg: "#6e4228", fg: "#fff5e4", accent: "#f0c26b" },
];

interface ObbResult {
  cx: number;
  cz: number;
  width: number;
  depth: number;
  yaw: number;
  area: number;
}

function computeFootprintObb(footprint: readonly [number, number][]): ObbResult | null {
  const n = footprint.length;
  if (n < 3) return null;

  let bestArea = Infinity;
  let bestCx = 0;
  let bestCz = 0;
  let bestW = 0;
  let bestD = 0;
  let bestYaw = 0;

  for (let i = 0; i < n; i++) {
    const a = footprint[i]!;
    const b = footprint[(i + 1) % n]!;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.25) continue;

    const ux = dx / len;
    const uz = dz / len;
    const vx = -uz;
    const vz = ux;

    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (let j = 0; j < n; j++) {
      const p = footprint[j]!;
      const pu = p[0] * ux + p[1] * uz;
      const pv = p[0] * vx + p[1] * vz;
      if (pu < minU) minU = pu;
      if (pu > maxU) maxU = pu;
      if (pv < minV) minV = pv;
      if (pv > maxV) maxV = pv;
    }

    const w = maxU - minU;
    const d = maxV - minV;
    const rectArea = w * d;
    if (rectArea < bestArea) {
      bestArea = rectArea;
      const midU = (minU + maxU) * 0.5;
      const midV = (minV + maxV) * 0.5;
      bestCx = midU * ux + midV * vx;
      bestCz = midU * uz + midV * vz;
      bestW = w;
      bestD = d;
      bestYaw = Math.atan2(-uz, ux);
    }
  }

  if (!Number.isFinite(bestArea) || bestArea <= 0.1) return null;
  return { cx: bestCx, cz: bestCz, width: bestW, depth: bestD, yaw: bestYaw, area: bestArea };
}

export function isInsideWowReplicaPark(x: number, z: number): boolean {
  return Math.abs(x - 1880.9) < 330 && Math.abs(z - 1349) < 335;
}

// O(1) spatial index over ALL 232 bespoke 1:1 landmarks (pack100 + scenic) so generic OSM boxes
// never clip through any hero landmark across all 11 GBA cities!
const BESPOKE_CELL_M = 128;
const bespokeGrid = new Map<string, Array<{ x: number; z: number; rSq: number; bounds: ReturnType<typeof measuredLandmarkBounds> }>>();
for (const lm of GBA_ICONIC_PACK70_SITES) {
  // Skip tiny outdoor WOW miniatures (handled as a whole by isInsideWowReplicaPark)
  if (isInsideWowReplicaPark(lm.x, lm.z)) continue;
  const rad = Math.max(22, Math.min(56, (lm.span ?? lm.radius ?? 34) * 0.56));
  const entry = { x: lm.x, z: lm.z, rSq: rad * rad, bounds: measuredLandmarkBounds(lm) };
  const gx = Math.floor(lm.x / BESPOKE_CELL_M);
  const gz = Math.floor(lm.z / BESPOKE_CELL_M);
  const k = `${gx},${gz}`;
  const bucket = bespokeGrid.get(k);
  if (bucket) bucket.push(entry);
  else bespokeGrid.set(k, [entry]);
}

const huaqiaoStreetBuildingIds = new Set([...huaqiaoMappedBuildings.map(({ id }) => id), ...Object.keys(huaqiaoFacadePilot)]);

export function isHuaqiaoStreetBuilding(building: SliceBuilding): boolean {
  return huaqiaoStreetBuildingIds.has(building.id);
}

export function isBespokeLandmarkOccupied(b: SliceBuilding): boolean {
  if (isHuaqiaoStreetBuilding(b)) return false;
  const name = b.name ?? "";
  if (
    b.id === "b548648190" || // Scenic Hill twin portal
    b.id === "b230576208" || // Guia lighthouse
    b.id === "b1466968297" || // Chongxi pagoda
    b.id === "b37664321" || // Former Kowloon–Canton Railway Clock Tower
    b.id === "b268336867" ||
    b.id === "b489106862" ||
    name.includes("创维半导体设计大厦") ||
    name.includes("腾讯滨海") ||
    name.includes("大疆天空之城") ||
    name.includes("汉京中心") ||
    name.includes("周大福金融中心") ||
    name.includes("国际金融中心二期") ||
    name.includes("金蝶软件园") ||
    name.includes("百度国际") ||
    name.includes("皇庭中心") ||
    name.includes("天珑大厦") ||
    name.includes("崇文园") ||
    name.includes("本元大厦") ||
    name.includes("万科滨海置地")
  ) {
    return true;
  }
  if (b.footprint.length < 3) return false;
  let cx = 0;
  let cz = 0;
  for (const [x, z] of b.footprint) {
    cx += x;
    cz += z;
  }
  cx /= b.footprint.length;
  cz /= b.footprint.length;
  // Clear generic OSM podium/annex boxes inside 1:1 bespoke landmark parcels (extend Skyworth south to z=1028 to clear front curved podium!)
  if (Math.abs(cx - (-356.2)) < 88 && cz >= 949.4 - 62 && cz <= 949.4 + 82) return true; // Skyworth
  if (Math.abs(cx - (-1747.8)) < 68 && Math.abs(cz - 2888.8) < 58) return true; // Tencent Binhai
  if (Math.abs(cx - (-1305.5)) < 70 && Math.abs(cz - (-3211.6)) < 60) return true; // DJI Sky City
  if (Math.abs(cx - (-1737.5)) < 50 && Math.abs(cz - 617.8) < 46) return true; // Hanking Center
  if (isInsideWowReplicaPark(cx, cz)) return true; // Window of the World replicas
  // Automatically exclude generic OSM boxes under all 11-city pack100 bespoke 1:1 landmarks
  const gx = Math.floor(cx / BESPOKE_CELL_M);
  const gz = Math.floor(cz / BESPOKE_CELL_M);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const bucket = bespokeGrid.get(`${gx + dx},${gz + dz}`);
      if (!bucket) continue;
      for (const entry of bucket) {
        if (entry.bounds) {
          const box = entry.bounds;
          if (b.footprint.every(([x]) => x < box.minX) || b.footprint.every(([x]) => x > box.maxX) ||
              b.footprint.every(([,z]) => z < box.minZ) || b.footprint.every(([,z]) => z > box.maxZ)) continue;
          return true;
        }
        if ((cx - entry.x) ** 2 + (cz - entry.z) ** 2 <= entry.rSq) return true;
      }
    }
  }
  // Exclude Happy Valley Snow Eagle Coaster track + station + ticket plaza so generic buildings never clip the track
  if (b.footprint.length > 0) {
    let cx = 0, cz = 0;
    for (const [fx, fz] of b.footprint) {
      cx += fx;
      cz += fz;
    }
    cx /= b.footprint.length;
    cz /= b.footprint.length;
    if (Math.abs(cx - 2722.4) < 74 && Math.abs(cz - 208.3) < 74) return true;
    // Exclude generic modular buildings across ALL 4 rows of 华侨新村 (西堤一至三巷 + 1栋~13栋 up to 码头路, replaced by 96 bespoke Blender 3D buildings!)
    const ds = (cx - -8313.83) * -0.58034 + (cz - -2750.73) * 0.81437;
    const dt = (cx - -8313.83) * -0.81437 + (cz - -2750.73) * -0.58034;
    if (ds >= -118 && ds <= 440 && dt >= 3 && dt <= 118.0) return true;
    // Exclude generic boxes on 宝安区福永人民医院, 福永柏林公寓小区, 宝安大仟里, 财富港, 宏发QCC前城中心, 壹方城 & 海岸城 real WGS-84 parcels
    if (Math.abs(cx - -14185.0) < 52 && Math.abs(cz - -13965.0) < 42) return true;
    if (Math.abs(cx - -13945.0) < 54 && Math.abs(cz - -14255.0) < 46) return true;
    if (Math.abs(cx - -8701.8) < 82 && Math.abs(cz - -2593.0) < 68) return true;
    if (Math.abs(cx - -9151.9) < 54 && Math.abs(cz - -2372.7) < 38) return true;
    if (Math.abs(cx - -8711.5) < 38 && Math.abs(cz - -2633.9) < 38) return true;
    if (Math.abs(cx - -7030.9) < 120 && Math.abs(cz - -747.0) < 95) return true;
    if (Math.abs(cx - -1965.8) < 92 && Math.abs(cz - 3067.1) < 72) return true;
  }
  return false;
}

function isAncestralHallBuilding(b: SliceBuilding): boolean {
  const name = b.name ?? "";
  return name.includes("祠") || name.includes("大夫第") || name.includes("宗祠") || isBespokeLandmarkOccupied(b);
}

const SHOP_SIGN_ARCHETYPES = new Set<GbaKitArchetype>([
  "commercial-mall",
  "curved-glass-mall",
  "qilou",
  "cantonese-arcade",
  "urban-village",
  "village-shopfront",
  "hk-screen-tower",
]);

/**
 * Deterministically classify whether a mapped OSM building should be replaced
 * by one of the 16 Blender photorealistic GBA modular archetypes via GPU InstancedMesh.
 */
export function classifyBuildingForKit(b: SliceBuilding): KitPlacement | null {
  if (hasPodiumVehiclePassage(b.id) || isHuaqiaoStreetBuilding(b)) return null;
  if (b.enterable) return null;
  if (b.footprint.length < 3 || b.footprint.length > 14) return null;
  if (isAncestralHallBuilding(b)) return null;

  const height = Number.isFinite(b.height) ? b.height : 12;
  if (height < 8.5 || height > 260) return null;

  const obb = computeFootprintObb(b.footprint);
  if (!obb) return null;

  const minSide = Math.min(obb.width, obb.depth);
  const maxSide = Math.max(obb.width, obb.depth);
  if (minSide < 7.5 || maxSide > 88) return null;
  if (maxSide / minSide > 3.6) return null;

  const polyArea = footprintArea(b.footprint);
  const fillRatio = polyArea / obb.area;
  if (fillRatio < 0.78) return null;

  const width = obb.width * 0.97;
  const depth = obb.depth * 0.97;
  const h = hashStr(b.id);
  const roll = h % 100;

  let archetype: GbaKitArchetype;
  if (b.kind === "office" || b.kind === "public") {
    if (height >= 48) {
      archetype =
        roll < 30 ? "office-glass" :
        roll < 55 ? "office-champagne" :
        roll < 78 ? "skybridge-office" :
        "hotel-podium-tower";
    } else if (height >= 20) {
      archetype =
        roll < 30 ? "tech-campus" :
        roll < 55 ? "white-minimal-loft" :
        roll < 78 ? "office-champagne" :
        "office-glass";
    } else {
      archetype =
        roll < 42 ? "tech-campus" :
        roll < 75 ? "white-minimal-loft" :
        "commercial-mall";
    }
  } else if (b.kind === "commercial") {
    if (height >= 42) {
      archetype =
        roll < 35 ? "hotel-podium-tower" :
        roll < 65 ? "office-glass" :
        "skybridge-office";
    } else if (height >= 18) {
      archetype =
        roll < 35 ? "curved-glass-mall" :
        roll < 68 ? "commercial-mall" :
        "cantonese-arcade";
    } else {
      archetype =
        roll < 32 ? "commercial-mall" :
        roll < 58 ? "curved-glass-mall" :
        roll < 80 ? "cantonese-arcade" :
        "qilou";
    }
  } else {
    // residential / other
    if (height >= 40) {
      archetype =
        roll < 36 ? "res-modern" :
        roll < 68 ? "res-jade" :
        "hk-screen-tower";
    } else if (height >= 20) {
      archetype =
        roll < 24 ? "res-modern" :
        roll < 48 ? "res-jade" :
        roll < 68 ? "hk-screen-tower" :
        roll < 84 ? "village-shopfront" :
        "redbrick-estate";
    } else {
      archetype =
        roll < 26 ? "urban-village" :
        roll < 50 ? "village-shopfront" :
        roll < 72 ? "redbrick-estate" :
        roll < 88 ? "qilou" :
        "cantonese-arcade";
    }
  }

  const tintHex = ARCHITECTURAL_TINTS[(h >>> 4) % ARCHITECTURAL_TINTS.length]!;
  const hasShopSign = SHOP_SIGN_ARCHETYPES.has(archetype) && width >= 9 && (h % 10) < 7;
  const signIdx = (h >>> 7) % GBA_SHOP_SIGNS.length;
  const displayName = buildingDisplayName(b);

  return {
    id: b.id,
    archetype,
    cx: obb.cx,
    cz: obb.cz,
    width,
    depth,
    height,
    yaw: obb.yaw,
    tintHex,
    hasShopSign,
    signIdx,
    displayName,
  };
}

/** Create a soft-feathered rectangular ground contact AO shadow texture (1 draw call for all buildings). */
function createContactAoTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const ny = Math.abs((y / (size - 1)) * 2 - 1);
    for (let x = 0; x < size; x++) {
      const nx = Math.abs((x / (size - 1)) * 2 - 1);
      // Soft rectangular falloff: dark right around building perimeter (0.72..1.0)
      const edge = Math.max(nx, ny);
      const alpha = edge < 0.72 ? 0.42 : Math.max(0, (1 - edge) / 0.28) * 0.42;
      const idx = (y * size + x) * 4;
      img.data[idx] = 16;
      img.data[idx + 1] = 20;
      img.data[idx + 2] = 26;
      img.data[idx + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Paint a 4x4 crisp Chinese GBA street shopfront signboard atlas (1024x512). */
function createShopSignAtlas(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const cols = 4;
  const rows = 4;
  const cw = canvas.width / cols;
  const ch = canvas.height / rows;

  GBA_SHOP_SIGNS.forEach((sign, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = col * cw;
    const y = row * ch;

    // Board background
    ctx.fillStyle = sign.bg;
    ctx.fillRect(x + 2, y + 2, cw - 4, ch - 4);
    // Top & bottom subtle aluminum trim border
    ctx.strokeStyle = sign.accent;
    ctx.lineWidth = 4;
    ctx.strokeRect(x + 6, y + 6, cw - 12, ch - 12);
    // Left vertical decorative accent bar
    ctx.fillStyle = sign.accent;
    ctx.fillRect(x + 10, y + 10, 6, ch - 20);

    // Main Chinese title
    ctx.fillStyle = sign.fg;
    ctx.font = "bold 34px 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(sign.title, x + cw * 0.52, y + ch * 0.42, cw - 30);

    // Subtitle
    ctx.fillStyle = sign.accent;
    ctx.font = "600 17px 'PingFang SC', 'Hiragino Sans GB', sans-serif";
    ctx.fillText(sign.sub, x + cw * 0.52, y + ch * 0.76, cw - 30);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

interface ArchetypeMeshPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  instanced: THREE.InstancedMesh;
}

export interface GbaKitDisplayOptions {
  showBuildings: boolean;
  showRooftopSigns: boolean;
  showShopSigns: boolean;
}

export interface GbaBuildingKitController {
  isReady(): boolean;
  hasModelFor(building: SliceBuilding): boolean;
  hasVisibleBuilding(id: string): boolean;
  setCity(city: SliceCity): void;
  setHiddenBuildings(ids: ReadonlySet<string>): void;
  update(focusX: number, focusZ: number, force?: boolean): void;
  setVisible(visible: boolean): void;
  setDisplayOptions(opts: Partial<GbaKitDisplayOptions>): void;
  setNightFactor(night: number): void;
  stats(): { ready: boolean; totalClassified: number; activeInstances: number; drawCalls: number };
  dispose(): void;
}

const MAX_INSTANCES_PER_ARCHETYPE = 800;
const MAX_AO_INSTANCES = 1400;
const MAX_SIGN_INSTANCES = 360;
const MAX_NAME_PLAQUES = 256; // 16x16 atlas = 256 unique real building names in 1 draw call!
const NEAR_RADIUS_M = 380;
const SIGN_RADIUS_M = 210;
const NAME_RADIUS_M = 280;
const AO_RADIUS_M = 220;
const TOWER_RADIUS_M = 960;
const TOWER_HEIGHT_M = 36;
const REFRESH_MOVE_M = 52;

/** Paint up to 256 real building names into a crisp 16x16 Skyworth-style glowing white rooftop lettering atlas. */
function paintBuildingNameAtlas(names: string[]): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const cols = 16;
  const rows = 16;
  const cw = canvas.width / cols; // 128
  const ch = canvas.height / rows; // 64
  for (let i = 0; i < Math.min(names.length, MAX_NAME_PLAQUES); i++) {
    const label = names[i]!;
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = col * cw;
    const y = row * ch;
    ctx.font = "900 28px 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    // Subtle crisp slate stroke so white glowing rooftop letters read sharply against bright sky too
    ctx.lineJoin = "round";
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(18, 28, 42, 0.72)";
    ctx.strokeText(label, x + cw * 0.5, y + ch * 0.54, cw - 10);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(label, x + cw * 0.5, y + ch * 0.54, cw - 10);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createGbaBuildingKitController(
  scene: THREE.Scene,
  opts: {
    onReady?: () => void;
    roofHeightAt?: (x: number, z: number) => number | undefined;
    isBuildingSolid?: (id: string) => boolean;
    warmObject?: (object: THREE.Object3D, onReady: () => void, priority?: boolean) => (() => void) | void;
  } = {},
): GbaBuildingKitController {
  const root = new THREE.Group();
  root.name = "world2-gba-building-kit";
  root.visible = false;
  scene.add(root);

  const partsByArchetype = new Map<GbaKitArchetype, ArchetypeMeshPart[]>();
  let placements: KitPlacement[] = [];
  let ready = false;
  let disposed = false;
  let lastFocusX = Infinity;
  let lastFocusZ = Infinity;
  let activeInstances = 0;
  let currentNight = 0;
  let desiredVisible = true;
  let warmed = false;
  const displayOpts: GbaKitDisplayOptions = {
    showBuildings: true,
    showRooftopSigns: true,
    showShopSigns: true,
  };

  // 1-Draw-Call Ground Contact AO Shadow Skirts
  const aoTex = createContactAoTexture();
  const aoGeo = new THREE.PlaneGeometry(1, 1);
  aoGeo.rotateX(-Math.PI / 2);
  const aoMat = new THREE.MeshBasicMaterial({
    map: aoTex ?? undefined,
    color: 0xffffff,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const aoInstanced = new THREE.InstancedMesh(aoGeo, aoMat, MAX_AO_INSTANCES);
  aoInstanced.count = 0;
  aoInstanced.visible = false;
  aoInstanced.frustumCulled = false;
  aoInstanced.renderOrder = 2;
  aoInstanced.name = "gba-kit-ground-ao";
  root.add(aoInstanced);

  // 1-Draw-Call Chinese GBA Shopfront Signboards (4x4 atlas via instanced attribute aSignUv)
  const signTex = createShopSignAtlas();
  const signGeo = new THREE.BoxGeometry(1, 1, 0.22);
  const signUvOffsets = new Float32Array(MAX_SIGN_INSTANCES * 2);
  const signUvAttr = new THREE.InstancedBufferAttribute(signUvOffsets, 2);
  signGeo.setAttribute("aSignUv", signUvAttr);
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex ?? undefined,
    roughness: 0.36,
    metalness: 0.12,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: signTex ?? undefined,
    emissiveIntensity: 0.12,
  });
  signMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aSignUv;")
      .replace(
        "#include <uv_vertex>",
        "#include <uv_vertex>\n#ifdef USE_MAP\n  vMapUv = vMapUv * vec2(0.25, 0.25) + aSignUv;\n#endif\n#ifdef USE_EMISSIVEMAP\n  vEmissiveMapUv = vEmissiveMapUv * vec2(0.25, 0.25) + aSignUv;\n#endif",
      );
  };
  signMat.customProgramCacheKey = () => "world2-gba-shop-sign-atlas";
  const signInstanced = new THREE.InstancedMesh(signGeo, signMat, MAX_SIGN_INSTANCES);
  signInstanced.count = 0;
  signInstanced.visible = false;
  signInstanced.frustumCulled = false;
  signInstanced.castShadow = false;
  signInstanced.receiveShadow = false;
  signInstanced.name = "gba-kit-shop-signs";
  root.add(signInstanced);

  // 1-Draw-Call Skyworth-style Rooftop Glowing White Building Letters (16x16 alpha atlas via aNameUv)
  let nameAtlasTex: THREE.CanvasTexture | null = null;
  const nameGeo = new THREE.PlaneGeometry(1, 1);
  const nameUvOffsets = new Float32Array(MAX_NAME_PLAQUES * 2);
  const nameUvAttr = new THREE.InstancedBufferAttribute(nameUvOffsets, 2);
  nameGeo.setAttribute("aNameUv", nameUvAttr);
  const nameMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.22,
    metalness: 0.05,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.45,
    transparent: false,
    alphaTest: 0.35,
    side: THREE.FrontSide,
  });
  nameMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aNameUv;")
      .replace(
        "#include <uv_vertex>",
        "#include <uv_vertex>\n#ifdef USE_MAP\n  vMapUv = vMapUv * vec2(0.0625, 0.0625) + aNameUv;\n#endif\n#ifdef USE_EMISSIVEMAP\n  vEmissiveMapUv = vEmissiveMapUv * vec2(0.0625, 0.0625) + aNameUv;\n#endif",
      );
  };
  nameMat.customProgramCacheKey = () => "world2-gba-building-name-atlas";
  const nameInstanced = new THREE.InstancedMesh(nameGeo, nameMat, MAX_NAME_PLAQUES);
  nameInstanced.count = 0;
  nameInstanced.visible = false;
  nameInstanced.frustumCulled = false;
  nameInstanced.castShadow = false;
  nameInstanced.receiveShadow = false;
  nameInstanced.name = "gba-kit-building-names";
  root.add(nameInstanced);

  const dummyMatrix = new THREE.Matrix4();
  const dummyPos = new THREE.Vector3();
  const dummyQuat = new THREE.Quaternion();
  const dummyScale = new THREE.Vector3();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const dummyColor = new THREE.Color();

  const applyNightToMaterials = (night: number) => {
    const emissiveBoost = Math.max(0, Math.min(1, night));
    // Shopfront signs & rooftop white letters glow brightly at dusk/night!
    signMat.emissiveIntensity = 0.12 + emissiveBoost * 0.95;
    nameMat.emissiveIntensity = 0.45 + emissiveBoost * 1.65;
    for (const parts of partsByArchetype.values()) {
      for (const p of parts) {
        const m = p.material as THREE.MeshStandardMaterial;
        if (!m || !("emissive" in m)) continue;
        const nLower = (m.name || "").toLowerCase();
        if (nLower.includes("glass") || nLower.includes("lobby") || nLower.includes("shop") || nLower.includes("win")) {
          if (emissiveBoost > 0.04) {
            m.emissive.setHex(0xd9c298);
            m.emissiveIntensity = emissiveBoost * 0.42;
          } else {
            m.emissiveIntensity = 0;
          }
        }
      }
    }
  };

  let hiddenBuildings: ReadonlySet<string> = new Set();
  const residentBuildings = new Set<string>();
  let activeNameSlots = new Map<string, number>();
  let atlasSignature = "";
  let pendingAtlas: { signature: string; cancel(): void } | undefined;

  const refreshInstances = (focusX: number, focusZ: number, force = false) => {
    if (!ready || disposed) return;
    if (!force && Math.hypot(focusX - lastFocusX, focusZ - lastFocusZ) < REFRESH_MOVE_M) return;
    lastFocusX = focusX;
    lastFocusZ = focusZ;
    residentBuildings.clear();

    const counts = {} as Record<GbaKitArchetype, number>;
    for (const arch of ALL_ARCHETYPES) counts[arch] = 0;

    let totalActive = 0;
    let aoCount = 0;
    let signCount = 0;
    let nameCount = 0;

    for (let i = 0; i < placements.length; i++) {
      const p = placements[i]!;
      if (hiddenBuildings.has(p.id)) continue;
      const maxR = p.height >= TOWER_HEIGHT_M ? TOWER_RADIUS_M : NEAR_RADIUS_M;
      const dx = p.cx - focusX;
      const dz = p.cz - focusZ;
      const distSq = dx * dx + dz * dz;
      if (distSq > maxR * maxR) continue;

      const idx = counts[p.archetype];
      if (idx >= MAX_INSTANCES_PER_ARCHETYPE) continue;
      const parts = partsByArchetype.get(p.archetype);
      if (!parts || parts.length === 0) continue;

      dummyPos.set(p.cx, 0, p.cz);
      dummyQuat.setFromAxisAngle(yAxis, p.yaw);
      dummyScale.set(p.width, p.height, p.depth);
      dummyMatrix.compose(dummyPos, dummyQuat, dummyScale);
      dummyColor.setHex(p.tintHex);

      for (let k = 0; k < parts.length; k++) {
        const im = parts[k]!.instanced;
        im.setMatrixAt(idx, dummyMatrix);
        im.setColorAt(idx, dummyColor);
      }
      counts[p.archetype] = idx + 1;
      residentBuildings.add(p.id);
      totalActive++;

      // Soft ground contact AO shadow skirt around building base (within 280m)
      if (aoCount < MAX_AO_INSTANCES && distSq <= AO_RADIUS_M * AO_RADIUS_M) {
        dummyPos.set(p.cx, 0.045, p.cz);
        dummyScale.set(p.width * 1.14, 1, p.depth * 1.14);
        dummyMatrix.compose(dummyPos, dummyQuat, dummyScale);
        aoInstanced.setMatrixAt(aoCount++, dummyMatrix);
      }

      // Authentic Chinese GBA street-level shopfront signboard (within 240m)
      const nameMaxR = p.height >= 24 ? 380 : NAME_RADIUS_M;
      const nameSlot = p.displayName ? activeNameSlots.get(p.displayName) : undefined;
      const wantsName = displayOpts.showRooftopSigns && nameSlot !== undefined && nameCount < MAX_NAME_PLAQUES && distSq <= nameMaxR * nameMaxR;
      const wantsShopSign = displayOpts.showBuildings && displayOpts.showShopSigns && p.hasShopSign && signCount < MAX_SIGN_INSTANCES &&
        distSq <= SIGN_RADIUS_M * SIGN_RADIUS_M && (opts.isBuildingSolid?.(p.id) ?? true);
      const roof = displayOpts.showBuildings ? p.height
        : (wantsName || wantsShopSign) ? opts.roofHeightAt?.(p.cx, p.cz) : undefined;
      if (wantsShopSign && roof !== undefined && roof >= 3) {
        const signW = Math.min(6.4, Math.max(3.6, p.width * 0.42));
        const signH = 1.45;
        const signY = Math.min(4.1, Math.max(3.2, p.height * 0.16));
        // Offset to front face (+Z in local building space)
        const sinY = Math.sin(p.yaw);
        const cosY = Math.cos(p.yaw);
        const frontOffset = p.depth * 0.48;
        dummyPos.set(p.cx + sinY * frontOffset, signY, p.cz + cosY * frontOffset);
        dummyScale.set(signW, signH, 1);
        dummyMatrix.compose(dummyPos, dummyQuat, dummyScale);
        signInstanced.setMatrixAt(signCount, dummyMatrix);
        const col = p.signIdx % 4;
        const row = Math.floor(p.signIdx / 4);
        signUvOffsets[signCount * 2] = col * 0.25;
        signUvOffsets[signCount * 2 + 1] = (3 - row) * 0.25;
        signCount++;
      }

      // Skyworth-style glowing white rooftop lettering (within 360m for tall buildings, 280m for low-rise)
      if (wantsName && nameSlot !== undefined && p.displayName) {
        const isTowerSign = p.height >= 14;
        const plaqueW = isTowerSign
          ? Math.min(Math.max(5.2, [...p.displayName].length * 1.15), Math.min(p.width * 0.84, 18.0))
          : Math.min(Math.max(3.6, [...p.displayName].length * 0.65), Math.min(p.width * 0.78, 9.2));
        const plaqueH = isTowerSign ? Math.min(3.2, Math.max(1.8, p.height * 0.045)) : 1.3;
        const sinY = Math.sin(p.yaw);
        const cosY = Math.cos(p.yaw);
        // A replacement tile may have a shorter building or exclude this parcel.
        // Anchor the lettering to the roof that is actually rendered there.
        if (roof === undefined || roof < 3 || Math.abs(roof - p.height) > Math.max(5, p.height * 0.22)) continue;
        const plaqueY = isTowerSign ? roof - plaqueH * 0.7 : Math.min(roof - 0.8, p.hasShopSign ? 5.65 : 4.6);
        const frontOffset = p.depth * 0.5 + 0.07;
        if (!displayOpts.showBuildings) {
          // A mapped tile can have a different footprint from the kit's
          // bounding box. Require a real facade behind the entire sign.
          const facadeHeight = opts.roofHeightAt;
          if (!facadeHeight) continue;
          const bottom = plaqueY - plaqueH / 2;
          let attached = true;
          for (const lateral of [-0.42, 0, 0.42]) {
            const x = p.cx + cosY * plaqueW * lateral;
            const z = p.cz - sinY * plaqueW * lateral;
            const inside = facadeHeight(x + sinY * (frontOffset - 0.45), z + cosY * (frontOffset - 0.45));
            const outside = facadeHeight(x + sinY * (frontOffset + 0.35), z + cosY * (frontOffset + 0.35));
            if (inside === undefined || inside < plaqueY + plaqueH / 2 ||
                (outside !== undefined && outside >= bottom)) {
              attached = false;
              break;
            }
          }
          if (!attached) continue;
        }
        dummyPos.set(p.cx + sinY * frontOffset, plaqueY, p.cz + cosY * frontOffset);
        dummyScale.set(plaqueW, plaqueH, 1);
        dummyMatrix.compose(dummyPos, dummyQuat, dummyScale);
        nameInstanced.setMatrixAt(nameCount, dummyMatrix);
        const col = nameSlot % 16;
        const row = Math.floor(nameSlot / 16);
        nameUvOffsets[nameCount * 2] = col / 16;
        nameUvOffsets[nameCount * 2 + 1] = (15 - row) / 16;
        nameCount++;
      }
    }

    for (const arch of ALL_ARCHETYPES) {
      const parts = partsByArchetype.get(arch);
      if (!parts) continue;
      const c = counts[arch];
      for (const part of parts) {
        part.instanced.count = c;
        part.instanced.visible = displayOpts.showBuildings && c > 0;
        part.instanced.instanceMatrix.needsUpdate = true;
        if (part.instanced.instanceColor) part.instanced.instanceColor.needsUpdate = true;
      }
    }

    aoInstanced.count = aoCount;
    aoInstanced.visible = displayOpts.showBuildings && aoCount > 0;
    aoInstanced.instanceMatrix.needsUpdate = true;

    signInstanced.count = signCount;
    signInstanced.visible = displayOpts.showShopSigns && signCount > 0 && Boolean(signTex);
    signInstanced.instanceMatrix.needsUpdate = true;
    signUvAttr.needsUpdate = true;

    nameInstanced.count = nameCount;
    nameInstanced.visible = displayOpts.showRooftopSigns && nameCount > 0 && Boolean(nameAtlasTex);
    nameInstanced.instanceMatrix.needsUpdate = true;
    nameUvAttr.needsUpdate = true;

    activeInstances = totalActive;
  };

  const prepareNameAtlas = (names: string[], slots: Map<string, number>) => {
    const signature = JSON.stringify(names);
    if (pendingAtlas?.signature === signature) return;
    pendingAtlas?.cancel();
    pendingAtlas = undefined;
    if (signature === atlasSignature) return;
    if (names.length && names.every((name) => activeNameSlots.has(name))) return;
    if (!names.length) {
      activeNameSlots = slots;
      atlasSignature = signature;
      return;
    }
    const texture = paintBuildingNameAtlas(names);
    if (!texture) return;
    texture.name = "GBA rooftop names";
    const publish = () => {
      pendingAtlas = undefined;
      const previous = nameAtlasTex;
      nameAtlasTex = texture;
      activeNameSlots = slots;
      atlasSignature = signature;
      nameMat.map = nameMat.emissiveMap = texture;
      if (!previous) nameMat.needsUpdate = true;
      previous?.dispose();
      if (Number.isFinite(lastFocusX)) refreshInstances(lastFocusX, lastFocusZ, true);
    };
    if (!opts.warmObject) {
      publish();
      return;
    }
    // Upload the new atlas while the old texture and its UVs are still live.
    const warmMaterial = new THREE.MeshBasicMaterial({ map: texture });
    warmMaterial.name = "GBA rooftop names";
    const warmSign = new THREE.InstancedMesh(nameGeo, warmMaterial, 1);
    warmSign.name = "gba-kit-building-names-warmup";
    const cancelWarmup = opts.warmObject(warmSign, () => {
      warmSign.dispose();
      warmMaterial.dispose();
      publish();
    }, true);
    pendingAtlas = {
      signature,
      cancel() {
        cancelWarmup?.();
        warmSign.dispose();
        warmMaterial.dispose();
        texture.dispose();
      },
    };
  };

  if (typeof window !== "undefined") {
    const loader = createGLTFLoader();
    Promise.all(
      ALL_ARCHETYPES.map(
        (arch) =>
          new Promise<void>((resolve) => {
            loader.load(
              ARCHETYPE_URLS[arch],
              (gltf) => {
                if (disposed) {
                  resolve();
                  return;
                }
                const parts: ArchetypeMeshPart[] = [];
                gltf.scene.updateMatrixWorld(true);
                gltf.scene.traverse((node) => {
                  const mesh = node as THREE.Mesh;
                  if (!mesh.isMesh || !mesh.geometry) return;
                  const geo = mesh.geometry.clone();
                  geo.applyMatrix4(mesh.matrixWorld);
                  const rawMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                  const mat = rawMats[0];
                  if (!mat) {
                    geo.dispose();
                    return;
                  }
                  const stdMat = mat as THREE.MeshStandardMaterial;
                  const matName = (stdMat.name || "").toLowerCase();
                  if (matName.includes("glass") || matName.includes("win")) {
                    // Calibrate glass curtain walls from overly saturated royal-blue CG to
                    // realistic Shenzhen/HK architectural silver-cyan / cool-slate glass.
                    stdMat.color.lerp(new THREE.Color(0x9fb2bf), 0.34);
                    stdMat.roughness = Math.max(0.12, Math.min(0.22, stdMat.roughness || 0.14));
                    stdMat.metalness = Math.min(0.58, stdMat.metalness || 0.55);
                    if ("envMapIntensity" in stdMat) stdMat.envMapIntensity = 1.05;
                  } else if (matName.includes("alum") || matName.includes("steel") || matName.includes("bronze") || matName.includes("gold")) {
                    if ("envMapIntensity" in stdMat) stdMat.envMapIntensity = 0.95;
                  } else {
                    // Matte stone / plaster / brick / ceramic tile: keep realistic sunlight/shadow relief
                    stdMat.roughness = Math.max(0.72, stdMat.roughness || 0.76);
                    if ("envMapIntensity" in stdMat) stdMat.envMapIntensity = 0.65;
                  }
                  stdMat.side = THREE.FrontSide;
                  const im = new THREE.InstancedMesh(geo, stdMat, MAX_INSTANCES_PER_ARCHETYPE);
                  im.count = 0;
                  im.visible = false;
                  im.frustumCulled = false;
                  // Cast shadows from the primary structural body only (cuts shadow-pass tris by ~70% -> 70-80+ FPS!)
                  im.castShadow = parts.length === 0;
                  im.receiveShadow = false;
                  im.name = `gba-kit-${arch}-${parts.length}`;
                  root.add(im);
                  parts.push({ geometry: geo, material: stdMat, instanced: im });
                });
                partsByArchetype.set(arch, parts);
                resolve();
              },
              undefined,
              (err) => {
                console.warn(`[world2] Failed to load GBA building archetype ${arch}:`, err);
                resolve();
              },
            );
          }),
      ),
    ).then(() => {
      if (disposed) return;
      ready = partsByArchetype.size > 0;
      if (ready) {
        applyNightToMaterials(currentNight);
        if (Number.isFinite(lastFocusX) && Number.isFinite(lastFocusZ)) {
          refreshInstances(lastFocusX, lastFocusZ, true);
        }
        const reveal = () => {
          if (disposed) return;
          warmed = true;
          root.visible = desiredVisible;
          opts.onReady?.();
        };
        if (opts.warmObject) opts.warmObject(root, reveal, true);
        else reveal();
      }
    });
  }

  return {
    isReady: () => ready && warmed,
    hasModelFor(building) {
      if (!ready || !warmed) return false;
      const placement = classifyBuildingForKit(building);
      return Boolean(placement && partsByArchetype.get(placement.archetype)?.length);
    },
    hasVisibleBuilding(id) {
      return root.visible && displayOpts.showBuildings && residentBuildings.has(id);
    },
    setCity(city: SliceCity) {
      const next: KitPlacement[] = [];
      const seen = new Set<string>();
      const uniqueNames: string[] = [];
      const nameToSlot = new Map<string, number>();
      for (const b of city.buildings) {
        if (seen.has(b.id)) continue;
        seen.add(b.id);
        const p = classifyBuildingForKit(b);
        if (p) {
          if (p.displayName) {
            if (!nameToSlot.has(p.displayName) && uniqueNames.length < MAX_NAME_PLAQUES) {
              nameToSlot.set(p.displayName, uniqueNames.length);
              uniqueNames.push(p.displayName);
            }
          }
          next.push(p);
        }
      }
      placements = next;
      uniqueNames.sort();
      prepareNameAtlas(uniqueNames, new Map(uniqueNames.map((name, slot) => [name, slot])));
      if (ready && Number.isFinite(lastFocusX) && Number.isFinite(lastFocusZ)) {
        refreshInstances(lastFocusX, lastFocusZ, true);
      }
    },
    setHiddenBuildings(ids: ReadonlySet<string>) {
      hiddenBuildings = ids;
      if (ready && Number.isFinite(lastFocusX) && Number.isFinite(lastFocusZ)) {
        refreshInstances(lastFocusX, lastFocusZ, true);
      }
    },
    update(focusX: number, focusZ: number, force = false) {
      if (!ready) {
        lastFocusX = focusX;
        lastFocusZ = focusZ;
        return;
      }
      refreshInstances(focusX, focusZ, force);
    },
    setVisible(visible: boolean) {
      desiredVisible = visible;
      root.visible = ready && warmed && visible;
    },
    setDisplayOptions(opts: Partial<GbaKitDisplayOptions>) {
      const { showBuildings = displayOpts.showBuildings, showRooftopSigns = displayOpts.showRooftopSigns,
        showShopSigns = displayOpts.showShopSigns } = opts;
      if (showBuildings === displayOpts.showBuildings && showRooftopSigns === displayOpts.showRooftopSigns &&
          showShopSigns === displayOpts.showShopSigns) return;
      Object.assign(displayOpts, { showBuildings, showRooftopSigns, showShopSigns });
      if (Number.isFinite(lastFocusX)) refreshInstances(lastFocusX, lastFocusZ, true);
    },
    setNightFactor(night: number) {
      if (Math.abs(night - currentNight) < 0.03) return;
      currentNight = night;
      if (ready) applyNightToMaterials(night);
    },
    stats() {
      let drawCalls = 0;
      for (const parts of partsByArchetype.values()) {
        for (const p of parts) {
          if (p.instanced.visible && p.instanced.count > 0) drawCalls++;
        }
      }
      if (aoInstanced.visible) drawCalls++;
      if (signInstanced.visible) drawCalls++;
      return {
        ready,
        totalClassified: placements.length,
        activeInstances,
        drawCalls,
      };
    },
    dispose() {
      disposed = true;
      pendingAtlas?.cancel();
      for (const parts of partsByArchetype.values()) {
        for (const p of parts) {
          p.geometry.dispose();
          p.material.dispose();
          p.instanced.dispose();
        }
      }
      partsByArchetype.clear();
      aoGeo.dispose();
      aoMat.dispose();
      aoTex?.dispose();
      aoInstanced.dispose();
      signGeo.dispose();
      signMat.dispose();
      signTex?.dispose();
      signInstanced.dispose();
      nameGeo.dispose();
      nameMat.dispose();
      nameAtlasTex?.dispose();
      nameInstanced.dispose();
      root.removeFromParent();
    },
  };
}
