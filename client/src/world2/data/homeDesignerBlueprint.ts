export type HomeStyleId = "nordic" | "luxury" | "japanese" | "chinese" | "industrial";
export type HomeLightingMood = "daylight" | "warm" | "cinema";
export type HomeFloorplanId = "apartment_2bed" | "villa_pbr";

export interface HomeCatalogItem {
  id: string;
  name: string;
  emoji: string;
  category: "living" | "bedroom" | "kitchen" | "study" | "bath" | "decor";
  glbUrl: string;
  w: number;
  d: number;
  h: number;
  /** Optional vertical mount height above floor (e.g. wall-mounted range hood). */
  y?: number;
  planColor: string;
}

export interface HomePartitionWall {
  id: string;
  label: string;
  x: number;
  z: number;
  w: number;
  d: number;
  enabled: boolean;
}

export interface HomePlacedItem {
  uid: string;
  itemId: string;
  x: number;
  z: number;
  yawDeg: number; // 0 | 90 | 180 | 270
}

export interface HomeRoomZone {
  label: string;
  x: number;
  z: number;
  w: number;
  d: number;
  tint: string;
}

export interface HomeFloorplanTemplate {
  id: HomeFloorplanId;
  badge: string;
  name: string;
  subtitle: string;
  areaSqm: number;
  w: number;
  d: number;
  h: number;
  /** Optional showcase villa GLB shell from designer-home (`villa_pbr.glb`). */
  villaGlbUrl?: string;
  zones: HomeRoomZone[];
  defaultPartitions: HomePartitionWall[];
  defaultItems: Omit<HomePlacedItem, "uid">[];
}

export interface HomeStylePreset {
  id: HomeStyleId;
  name: string;
  subtitle: string;
  wallHex: string;
  accentHex: string;
  floorHex: string;
  floorGrainHex: string;
  floorPattern: "oak" | "marble" | "tatami" | "walnut" | "cement";
  trimHex: string;
  rugHex: string;
}

export interface HomeBlueprint {
  floorplanId: HomeFloorplanId;
  styleId: HomeStyleId;
  lightingMood: HomeLightingMood;
  partitions: HomePartitionWall[];
  items: HomePlacedItem[];
}

export const HOME_STYLE_PRESETS: Record<HomeStyleId, HomeStylePreset> = {
  nordic: {
    id: "nordic",
    name: "北欧极简",
    subtitle: "浅橡木地板 · 奶油白墙 · 柔和织物",
    wallHex: "#f4f1ea",
    accentHex: "#dcc8ad",
    floorHex: "#d7bc96",
    floorGrainHex: "#c3a378",
    floorPattern: "oak",
    trimHex: "#e7dfd3",
    rugHex: "#e9e2d6",
  },
  luxury: {
    id: "luxury",
    name: "现代轻奢",
    subtitle: "爵士白大理石 · 岩板灰墙 · 香槟金线条",
    wallHex: "#e5e7eb",
    accentHex: "#334155",
    floorHex: "#e2e8f0",
    floorGrainHex: "#cbd5e1",
    floorPattern: "marble",
    trimHex: "#d4af37",
    rugHex: "#475569",
  },
  japanese: {
    id: "japanese",
    name: "日式侘寂",
    subtitle: "原木地板 · 硅藻泥暖白 · 禅意亚麻",
    wallHex: "#efe9dd",
    accentHex: "#cbb597",
    floorHex: "#caa97a",
    floorGrainHex: "#b39062",
    floorPattern: "tatami",
    trimHex: "#a6855c",
    rugHex: "#d5c6a8",
  },
  chinese: {
    id: "chinese",
    name: "新中式雅韵",
    subtitle: "胡桃木地板 · 宣纸暖白 · 红木格栅",
    wallHex: "#f3ede0",
    accentHex: "#6b3a24",
    floorHex: "#7c4f32",
    floorGrainHex: "#5f3922",
    floorPattern: "walnut",
    trimHex: "#8b4513",
    rugHex: "#8b2e2e",
  },
  industrial: {
    id: "industrial",
    name: "工业复古 Loft",
    subtitle: "微水泥地坪 · 炭灰肌理 · 哑光黑铁艺",
    wallHex: "#cbd5e1",
    accentHex: "#3f4752",
    floorHex: "#64748b",
    floorGrainHex: "#475569",
    floorPattern: "cement",
    trimHex: "#1e293b",
    rugHex: "#334155",
  },
};

export const HOME_FURNITURE_CATALOG: readonly HomeCatalogItem[] = [
  { id: "sofa", name: "意式模块 L 沙发", emoji: "🛋️", category: "living", glbUrl: "./models/world/interiors/home-designer/modular-l-sofa.glb", w: 2.8, d: 1.5, h: 0.92, planColor: "#38bdf8" },
  { id: "coffeeTable", name: "现代极简茶几", emoji: "☕", category: "living", glbUrl: "./models/world/interiors/home-designer/modern-coffee-table.glb", w: 1.35, d: 0.80, h: 0.44, planColor: "#7dd3fc" },
  { id: "tvConsole", name: "悬浮电视柜", emoji: "📺", category: "living", glbUrl: "./models/world/interiors/home-designer/tv-console.glb", w: 2.2, d: 0.52, h: 0.62, planColor: "#0284c7" },
  { id: "bed", name: "主卧双人大床", emoji: "🛏️", category: "bedroom", glbUrl: "./models/world/interiors/home-designer/bed-07.glb", w: 2.65, d: 2.65, h: 1.65, planColor: "#a78bfa" },
  { id: "wardrobe", name: "实木通顶衣柜", emoji: "🚪", category: "bedroom", glbUrl: "./models/world/interiors/home-designer/wardrobe.glb", w: 1.85, d: 0.95, h: 2.35, planColor: "#8b5cf6" },
  { id: "nightstand", name: "经典床头柜", emoji: "🛋", category: "bedroom", glbUrl: "./models/world/interiors/home-designer/nightstand.glb", w: 0.72, d: 0.68, h: 0.72, planColor: "#c4b5fd" },
  { id: "dresser", name: "实木五斗柜", emoji: "🗄️", category: "bedroom", glbUrl: "./models/world/interiors/home-designer/dresser.glb", w: 1.45, d: 0.82, h: 1.05, planColor: "#a855f7" },
  { id: "dining", name: "原木六人餐桌", emoji: "🍽️", category: "kitchen", glbUrl: "./models/world/interiors/home-designer/dining-table.glb", w: 2.0, d: 1.25, h: 0.82, planColor: "#f59e0b" },
  { id: "diningChair", name: "设计师餐椅", emoji: "🪑", category: "kitchen", glbUrl: "./models/world/interiors/home-designer/dining_chair_02_1k.glb", w: 0.62, d: 0.62, h: 0.92, planColor: "#fbbf24" },
  { id: "sideboard", name: "现代餐边柜", emoji: "🪵", category: "kitchen", glbUrl: "./models/world/interiors/home-designer/sideboard.glb", w: 2.15, d: 1.05, h: 1.15, planColor: "#ea580c" },
  { id: "kitchenCabinet", name: "整体橱柜中岛", emoji: "🍳", category: "kitchen", glbUrl: "./models/world/interiors/home-designer/kitchen-cabinet.glb", w: 2.4, d: 1.05, h: 1.02, planColor: "#fb923c" },
  { id: "kitchenSink", name: "嵌入式厨房水槽", emoji: "🚰", category: "kitchen", glbUrl: "./models/world/interiors/home-designer/kitchen-sink.glb", w: 1.55, d: 0.82, h: 0.36, y: 0.84, planColor: "#fdba74" },
  { id: "rangeHood", name: "侧吸抽油烟机", emoji: "🌬️", category: "kitchen", glbUrl: "./models/world/interiors/home-designer/range-hood.glb", w: 1.05, d: 0.72, h: 0.85, y: 1.65, planColor: "#94a3b8" },
  { id: "barCounter", name: "原木酒水吧台", emoji: "🍸", category: "kitchen", glbUrl: "./models/world/interiors/home-designer/bar_counter_wood.glb", w: 2.85, d: 1.45, h: 1.25, planColor: "#d97706" },
  { id: "desk", name: "智能电动升降桌", emoji: "💻", category: "study", glbUrl: "./models/world/interiors/home-designer/adjustable-desk.glb", w: 1.75, d: 0.95, h: 0.86, planColor: "#34d399" },
  { id: "officeChair", name: "人体工学办公椅", emoji: "💺", category: "study", glbUrl: "./models/world/interiors/home-designer/office_chair.glb", w: 0.78, d: 0.78, h: 1.16, planColor: "#6ee7b7" },
  { id: "shelves", name: "铁艺实木书架", emoji: "📚", category: "study", glbUrl: "./models/world/interiors/home-designer/steel-frame-shelves.glb", w: 1.65, d: 0.65, h: 2.10, planColor: "#10b981" },
  { id: "vanity", name: "岩板浴室洗手台", emoji: "🪥", category: "bath", glbUrl: "./models/world/interiors/home-designer/bathroom-vanity.glb", w: 1.65, d: 1.15, h: 1.95, planColor: "#2dd4bf" },
  { id: "toilet", name: "智能恒温马桶", emoji: "🚽", category: "bath", glbUrl: "./models/world/interiors/home-designer/bathroom-toilet.glb", w: 0.68, d: 0.88, h: 0.86, planColor: "#5eead4" },
  { id: "bathtub", name: "独立景观浴缸", emoji: "🛁", category: "bath", glbUrl: "./models/world/interiors/home-designer/bathtub.glb", w: 2.15, d: 1.45, h: 0.98, planColor: "#38bdf8" },
  { id: "shower", name: "玻璃淋浴房", emoji: "🚿", category: "bath", glbUrl: "./models/world/interiors/home-designer/glass-shower.glb", w: 1.42, d: 1.42, h: 2.38, planColor: "#67e8f9" },
  { id: "floorLamp", name: "极简氛围落地灯", emoji: "💡", category: "decor", glbUrl: "./models/world/interiors/home-designer/pbr-floor-lamp.glb", w: 0.50, d: 0.50, h: 1.68, planColor: "#facc15" },
  { id: "plant", name: "龟背竹落地绿植", emoji: "🪴", category: "decor", glbUrl: "./models/world/interiors/home-designer/potted-plant.glb", w: 0.75, d: 0.75, h: 1.35, planColor: "#4ade80" },
];

export const HOME_FLOORPLANS: Record<HomeFloorplanId, HomeFloorplanTemplate> = {
  apartment_2bed: {
    id: "apartment_2bed",
    badge: "🏢 公寓式 · 单层五区",
    name: "湾区精装公寓（两室一厅一厨一卫）",
    subtitle: "138㎡ · 大厅 + 厨房 + 卫生间 + 卧室一(主卧) + 卧室二(次卧)",
    areaSqm: 138,
    w: 15,
    d: 11,
    h: 3.5,
    zones: [
      { label: "大厅（客厅·餐厅）", x: -1.8, z: 2.1, w: 8.4, d: 6.0, tint: "rgba(56,189,248,0.13)" },
      { label: "卧室一（主卧）", x: -4.4, z: -3.2, w: 5.8, d: 4.2, tint: "rgba(167,139,250,0.14)" },
      { label: "卧室二（次卧）", x: 1.5, z: -3.2, w: 5.2, d: 4.2, tint: "rgba(52,211,153,0.13)" },
      { label: "厨房", x: 5.4, z: -2.0, w: 3.8, d: 4.8, tint: "rgba(251,146,60,0.13)" },
      { label: "卫生间", x: 5.2, z: 3.2, w: 4.2, d: 4.2, tint: "rgba(45,212,191,0.13)" },
    ],
    defaultPartitions: [
      { id: "bed1_wall", label: "卧室一隔墙", x: -4.5, z: -1.0, w: 5.4, d: 0.16, enabled: true },
      { id: "bed12_wall", label: "主/次卧分墙", x: -1.3, z: -3.2, w: 0.16, d: 4.2, enabled: true },
      { id: "kitchen_wall", label: "厨房半隔墙", x: 3.6, z: -3.2, w: 0.16, d: 3.8, enabled: true },
      { id: "bath_wall", label: "卫生间隔墙", x: 5.2, z: 1.1, w: 4.2, d: 0.16, enabled: true },
    ],
    defaultItems: [
      // 大厅（客厅 + 餐厅）
      { itemId: "sofa", x: -2.6, z: 2.9, yawDeg: 180 },
      { itemId: "coffeeTable", x: -2.6, z: 1.45, yawDeg: 0 },
      { itemId: "tvConsole", x: -2.6, z: -0.35, yawDeg: 0 },
      { itemId: "dining", x: 1.4, z: 1.8, yawDeg: 0 },
      { itemId: "floorLamp", x: -5.2, z: 3.1, yawDeg: 0 },
      { itemId: "plant", x: -6.3, z: 0.2, yawDeg: 0 },
      // 卧室一（主卧）
      { itemId: "bed", x: -4.6, z: -3.6, yawDeg: 0 },
      { itemId: "nightstand", x: -3.1, z: -4.3, yawDeg: 0 },
      { itemId: "wardrobe", x: -6.5, z: -3.4, yawDeg: 90 },
      // 卧室二（次卧）
      { itemId: "bed", x: 1.3, z: -3.8, yawDeg: 0 },
      { itemId: "desk", x: 1.8, z: -1.8, yawDeg: 180 },
      { itemId: "officeChair", x: 1.8, z: -2.6, yawDeg: 0 },
      // 厨房
      { itemId: "kitchenCabinet", x: 6.5, z: -3.6, yawDeg: 270 },
      { itemId: "rangeHood", x: 6.6, z: -3.6, yawDeg: 270 },
      { itemId: "kitchenSink", x: 6.5, z: -1.2, yawDeg: 270 },
      // 卫生间
      { itemId: "vanity", x: 6.4, z: 2.3, yawDeg: 270 },
      { itemId: "toilet", x: 6.4, z: 3.6, yawDeg: 270 },
      { itemId: "shower", x: 4.1, z: 4.1, yawDeg: 180 },
    ],
  },
  villa_pbr: {
    id: "villa_pbr",
    badge: "🏡 独栋样板别墅 · PBR",
    name: "湾区全景独栋玻璃别墅（含 villa_pbr 实景）",
    subtitle: "234㎡ · 接入 designer-home 样板别墅 PBR 建筑 · 挑高大厅 + 岛台厨房 + 双卧 + 景观浴缸",
    areaSqm: 234,
    w: 18,
    d: 13,
    h: 4.2,
    villaGlbUrl: "./models/world/interiors/home-designer/villa_pbr.glb",
    zones: [
      { label: "挑高全景大厅", x: -2.2, z: 2.3, w: 10.2, d: 7.0, tint: "rgba(56,189,248,0.13)" },
      { label: "主卧景观套房", x: -5.4, z: -3.9, w: 6.6, d: 4.6, tint: "rgba(167,139,250,0.14)" },
      { label: "卧室二 / 书房", x: 1.4, z: -3.9, w: 5.8, d: 4.6, tint: "rgba(52,211,153,0.13)" },
      { label: "开放岛台厨房与酒廊", x: 6.2, z: -1.8, w: 4.8, d: 6.2, tint: "rgba(251,146,60,0.13)" },
      { label: "豪华主卫（浴缸+淋浴）", x: 6.2, z: 4.2, w: 4.8, d: 4.0, tint: "rgba(45,212,191,0.13)" },
    ],
    defaultPartitions: [
      { id: "bed1_wall", label: "主卧隔墙", x: -5.5, z: -1.5, w: 6.2, d: 0.16, enabled: true },
      { id: "bed12_wall", label: "双卧分隔墙", x: -1.6, z: -3.9, w: 0.16, d: 4.4, enabled: true },
      { id: "bath_wall", label: "主卫隔墙", x: 6.3, z: 2.1, w: 4.8, d: 0.16, enabled: true },
    ],
    defaultItems: [
      // 挑高大厅
      { itemId: "sofa", x: -3.0, z: 3.4, yawDeg: 180 },
      { itemId: "coffeeTable", x: -3.0, z: 1.85, yawDeg: 0 },
      { itemId: "tvConsole", x: -3.0, z: -0.6, yawDeg: 0 },
      { itemId: "dining", x: 2.2, z: 2.4, yawDeg: 0 },
      { itemId: "sideboard", x: 2.2, z: 5.4, yawDeg: 180 },
      { itemId: "floorLamp", x: -6.2, z: 3.5, yawDeg: 0 },
      { itemId: "plant", x: -7.8, z: 0.4, yawDeg: 0 },
      // 主卧
      { itemId: "bed", x: -5.6, z: -4.2, yawDeg: 0 },
      { itemId: "nightstand", x: -4.0, z: -4.9, yawDeg: 0 },
      { itemId: "wardrobe", x: -7.9, z: -4.0, yawDeg: 90 },
      // 卧室二 / 书房
      { itemId: "bed", x: 0.6, z: -4.3, yawDeg: 0 },
      { itemId: "desk", x: 3.0, z: -4.8, yawDeg: 0 },
      { itemId: "officeChair", x: 3.0, z: -3.9, yawDeg: 180 },
      { itemId: "shelves", x: 1.4, z: -5.9, yawDeg: 0 },
      // 岛台厨房与酒廊
      { itemId: "kitchenCabinet", x: 7.9, z: -3.6, yawDeg: 270 },
      { itemId: "rangeHood", x: 8.0, z: -3.6, yawDeg: 270 },
      { itemId: "kitchenSink", x: 7.9, z: -1.1, yawDeg: 270 },
      { itemId: "barCounter", x: 5.5, z: -0.8, yawDeg: 90 },
      // 豪华主卫
      { itemId: "vanity", x: 7.8, z: 3.2, yawDeg: 270 },
      { itemId: "toilet", x: 7.8, z: 4.5, yawDeg: 270 },
      { itemId: "bathtub", x: 5.2, z: 5.2, yawDeg: 0 },
      { itemId: "shower", x: 5.0, z: 3.1, yawDeg: 180 },
    ],
  },
};

const STORAGE_KEY = "world2.homeDesignerBlueprint.v2";
const SPAWN_MODE_KEY = "world2.lastSpawnMode.v1";

export type LastSpawnMode = "home" | "outdoor";

/** First-time / fresh save defaults to waking up inside the player's home; subsequent reloads remember last location. */
export function loadLastSpawnMode(): LastSpawnMode {
  if (typeof window === "undefined") return "outdoor";
  try {
    const raw = window.localStorage.getItem(SPAWN_MODE_KEY);
    return raw === "outdoor" ? "outdoor" : "home";
  } catch {
    return "home";
  }
}

export function saveLastSpawnMode(mode: LastSpawnMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SPAWN_MODE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}

export function createDefaultHomeBlueprint(floorplanId: HomeFloorplanId = "apartment_2bed", styleId: HomeStyleId = "nordic"): HomeBlueprint {
  const tpl = HOME_FLOORPLANS[floorplanId];
  return {
    floorplanId,
    styleId,
    lightingMood: "warm",
    partitions: tpl.defaultPartitions.map((p) => ({ ...p })),
    items: tpl.defaultItems.map((it, idx) => ({ ...it, uid: `item_${idx}_${it.itemId}` })),
  };
}

export function loadHomeBlueprint(): HomeBlueprint {
  if (typeof window === "undefined") return createDefaultHomeBlueprint();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultHomeBlueprint();
    const parsed = JSON.parse(raw) as Partial<HomeBlueprint>;
    const rawId = parsed.floorplanId as string | undefined;
    const mappedId: HomeFloorplanId =
      rawId === "villa_pbr" || rawId === "lingnan_villa" || rawId === "sky_penthouse"
        ? "villa_pbr"
        : "apartment_2bed";
    const styleId: HomeStyleId = parsed.styleId && HOME_STYLE_PRESETS[parsed.styleId] ? parsed.styleId : "nordic";
    const lightingMood: HomeLightingMood =
      parsed.lightingMood === "daylight" || parsed.lightingMood === "warm" || parsed.lightingMood === "cinema"
        ? parsed.lightingMood
        : "warm";
    return {
      floorplanId: mappedId,
      styleId,
      lightingMood,
      partitions: Array.isArray(parsed.partitions) ? parsed.partitions : HOME_FLOORPLANS[mappedId].defaultPartitions.map((p) => ({ ...p })),
      items: Array.isArray(parsed.items) ? parsed.items : createDefaultHomeBlueprint(mappedId, styleId).items,
    };
  } catch {
    return createDefaultHomeBlueprint();
  }
}

export function saveHomeBlueprint(bp: HomeBlueprint): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(bp));
  } catch {
    // ignore storage quota errors
  }
}
