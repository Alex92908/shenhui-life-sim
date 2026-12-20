export type HomeStyleId = "nordic" | "luxury" | "japanese" | "chinese" | "industrial";
export type HomeLightingMood = "daylight" | "warm" | "cinema";
export type HomeFloorplanId = "apartment_2bed" | "villa_pbr" | "villa_glass" | "set_cafe" | "set_office" | "set_restaurant";
export type HomeFloorLevel = "1F" | "2F" | "rooftop";
export type HomeFacadeStyle = "stucco" | "glass";

export interface HomeYardRect {
  x: number;
  y: number;
  w: number;
  d: number;
}

export interface HomeYardConfig {
  pool: boolean;
  garage: boolean;
  pergola: boolean;
  gardenTrees: boolean;
  /** Custom courtyard pool rect in showcase cm coordinates (draggable & 4-way resizable on 2D plan). */
  poolRect?: HomeYardRect;
  /** Custom courtyard pergola rect in showcase cm coordinates (draggable & 4-way resizable on 2D plan). */
  pergolaRect?: HomeYardRect;
}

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

export interface HomeFloorOverride {
  partitions: HomePartitionWall[];
  items: HomePlacedItem[];
}

export interface HomeBlueprint {
  floorplanId: HomeFloorplanId;
  styleId: HomeStyleId;
  lightingMood: HomeLightingMood;
  floor?: HomeFloorLevel;
  facadeStyle?: HomeFacadeStyle;
  yard?: HomeYardConfig;
  partitions: HomePartitionWall[];
  items: HomePlacedItem[];
  /** Per-floor edits for 2F / rooftop (1F stays synced with top-level partitions/items). */
  floorOverrides?: Partial<Record<HomeFloorLevel, HomeFloorOverride>>;
  /** Positions (and optional yaw rotation deg) in the sample room's local centimeter coordinates. */
  showcaseMoves?: Record<string, { x: number; z: number; rotation?: number }>;
  /** Deleted furniture placementIds in showcase floorplans. */
  showcaseDeleted?: string[];
  /** Optional overall room width (x) and depth (z) scale multipliers (0.75..1.45) for showcase floorplans. */
  showcaseScale?: { x: number; z: number };
  /** Optional per-room width (w) and depth (d) scale multipliers (0.65..1.60) keyed by room.id. */
  showcaseRoomScales?: Record<string, { w: number; d: number }>;
  /** Optional per-room directional wall edits in cm (dx, dy, dw, dd) keyed by room.id. */
  showcaseRoomEdits?: Record<string, { dx: number; dy: number; dw: number; dd: number }>;
}

export interface HomeArchitectureSpec {
  w: number;
  d: number;
  h: number;
  entryDoorX: number;
  entryDoorZ: number;
  windowCenterX: number;
  windowW: number;
  livingRug: { x: number; z: number; w: number; d: number } | null;
  yard: {
    pool: { x: number; z: number; deckW: number; deckD: number; waterW: number; waterD: number };
    garage: { x: number; z: number; w: number; d: number; carX: number; motoX: number };
    pergola: { x: number; z: number; size: number };
    trees: readonly [number, number, number][];
  };
  interiorDoors: readonly [number, number, number, number][];
}

/** Single source of truth for door, window, yard, and interior-door geometry shared by 2D CAD, 3D Studio Preview, and in-game 3D Interior. */
export function getHomeArchitectureSpec(bp: HomeBlueprint): HomeArchitectureSpec {
  const tpl = HOME_FLOORPLANS[bp.floorplanId] ?? HOME_FLOORPLANS.villa_pbr;
  const { w, d, h } = tpl;
  const isVilla = bp.floorplanId === "villa_pbr" || bp.floorplanId === "villa_glass";
  const floor: HomeFloorLevel = isVilla ? (bp.floor ?? "1F") : "1F";
  const isVilla1F = isVilla && floor === "1F";
  const garageX = -w / 2 - 6.8;
  const garageZ = -2.2;
  return {
    w,
    d,
    h,
    entryDoorX: isVilla ? -4.5 : 0,
    entryDoorZ: d / 2,
    windowCenterX: isVilla1F ? 2.25 : 0,
    windowW: isVilla1F ? 3.2 : Math.min(3.8, w * 0.30),
    livingRug: isVilla1F ? { x: -4.0, z: 2.8, w: 3.4, d: 4.2 } : null,
    yard: {
      // North garden pool directly visible out the north casement window in both 3D Studio and in-game!
      pool: { x: 2.5, z: -d / 2 - 4.8, deckW: 9.6, deckD: 5.2, waterW: 8.4, waterD: 4.0 },
      garage: { x: garageX, z: garageZ, w: 7.2, d: 6.2, carX: garageX + 1.45, motoX: garageX - 1.55 },
      pergola: { x: w / 2 + 4.4, z: -2.2, size: 4.8 },
      trees: [
        [-5.5, -d / 2 - 4.6, 1.15],
        [10.2, -d / 2 - 4.0, 1.05],
        [-10.8, -d / 2 - 7.2, 1.25],
        [12.4, 3.2, 1.12],
        [-14.5, 4.5, 1.15],
        [6.5, d / 2 + 5.2, 1.05],
      ],
    },
    interiorDoors: isVilla1F
      ? [
          [-8.10, -2.2, -0.32, -1.32], // Kitchen
          [-3.45, -2.2, -0.32, -1.32], // Bathroom
          [0.15, -2.2, -0.32, -1.32],  // Dining
          [0.35, 0.15, 0.32, 1.32],    // Study
          [5.35, 0.15, 0.32, 1.32],    // Walk-in closet
        ]
      : [],
  };
}

/** Shared orientation-invariant GLB scale factor so 3D Studio Preview and in-game 3D Interior render every furniture model at the exact same size. */
export function computeHomeFurnitureScale(
  rawSize: { x: number; y: number; z: number },
  targetW: number,
  targetD: number,
  targetH: number,
): number {
  const maxHorizTarget = Math.max(targetW, targetD);
  const maxHorizRaw = Math.max(rawSize.x, rawSize.z, 0.01);
  return Math.min(targetH / Math.max(rawSize.y, 0.01), maxHorizTarget / maxHorizRaw);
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
  { id: "bed", name: "主卧双人大床", emoji: "🛏️", category: "bedroom", glbUrl: "./models/world/interiors/home-designer/bed-07.glb", w: 3.1, d: 3.1, h: 1.95, planColor: "#a78bfa" },
  { id: "wardrobe", name: "实木通顶衣柜", emoji: "🚪", category: "bedroom", glbUrl: "./models/world/interiors/home-designer/wardrobe.glb", w: 1.85, d: 0.95, h: 2.35, planColor: "#8b5cf6" },
  { id: "nightstand", name: "经典床头柜", emoji: "🛋", category: "bedroom", glbUrl: "./models/world/interiors/home-designer/nightstand.glb", w: 0.72, d: 0.68, h: 0.72, planColor: "#c4b5fd" },
  { id: "dresser", name: "实木五斗柜", emoji: "🗄️", category: "bedroom", glbUrl: "./models/world/interiors/home-designer/dresser.glb", w: 1.45, d: 0.82, h: 1.05, planColor: "#a855f7" },
  { id: "dining", name: "原木六人餐桌", emoji: "🍽️", category: "kitchen", glbUrl: "./models/world/interiors/home-designer/dining-table.glb", w: 2.0, d: 1.25, h: 0.82, planColor: "#f59e0b" },
  { id: "diningChair", name: "设计师餐椅", emoji: "🪑", category: "kitchen", glbUrl: "./models/world/interiors/home-designer/dining_chair_02_1k.glb", w: 0.62, d: 0.62, h: 0.92, planColor: "#fbbf24" },
  { id: "sideboard", name: "现代餐边柜", emoji: "🪵", category: "kitchen", glbUrl: "./models/world/interiors/home-designer/sideboard.glb", w: 2.45, d: 1.65, h: 1.35, planColor: "#ea580c" },
  { id: "kitchenCabinet", name: "整体橱柜中岛", emoji: "🍳", category: "kitchen", glbUrl: "./models/world/interiors/home-designer/kitchen-cabinet.glb", w: 1.45, d: 2.45, h: 0.92, planColor: "#fb923c" },
  { id: "kitchenSink", name: "带龙头厨房水槽", emoji: "🚰", category: "kitchen", glbUrl: "./models/world/interiors/home-designer/sink_with_faucet.glb", w: 0.75, d: 1.08, h: 1.18, y: 0, planColor: "#fdba74" },
  { id: "rangeHood", name: "侧吸抽油烟机", emoji: "🌬️", category: "kitchen", glbUrl: "./models/world/interiors/home-designer/range-hood.glb", w: 1.05, d: 0.72, h: 0.85, y: 1.65, planColor: "#94a3b8" },
  { id: "barCounter", name: "原木酒水吧台", emoji: "🍸", category: "kitchen", glbUrl: "./models/world/interiors/home-designer/bar_counter_wood.glb", w: 3.6, d: 2.4, h: 1.25, planColor: "#d97706" },
  { id: "desk", name: "智能电动升降桌", emoji: "💻", category: "study", glbUrl: "./models/world/interiors/home-designer/adjustable-desk.glb", w: 1.75, d: 0.95, h: 0.86, planColor: "#34d399" },
  { id: "officeChair", name: "人体工学办公椅", emoji: "💺", category: "study", glbUrl: "./models/world/interiors/home-designer/office_chair.glb", w: 0.78, d: 0.78, h: 1.16, planColor: "#6ee7b7" },
  { id: "shelves", name: "铁艺实木书架", emoji: "📚", category: "study", glbUrl: "./models/world/interiors/home-designer/steel-frame-shelves.glb", w: 1.65, d: 0.65, h: 2.10, planColor: "#10b981" },
  { id: "vanity", name: "岩板浴室洗手台", emoji: "🪥", category: "bath", glbUrl: "./models/world/interiors/home-designer/bathroom-vanity.glb", w: 1.65, d: 1.15, h: 1.95, planColor: "#2dd4bf" },
  { id: "toilet", name: "智能恒温马桶", emoji: "🚽", category: "bath", glbUrl: "./models/world/interiors/home-designer/bathroom-toilet.glb", w: 0.68, d: 0.88, h: 0.86, planColor: "#5eead4" },
  { id: "bathtub", name: "独立景观浴缸", emoji: "🛁", category: "bath", glbUrl: "./models/world/interiors/home-designer/bathtub.glb", w: 2.15, d: 1.45, h: 0.98, planColor: "#38bdf8" },
  { id: "shower", name: "玻璃淋浴房", emoji: "🚿", category: "bath", glbUrl: "./models/world/interiors/home-designer/glass-shower.glb", w: 1.42, d: 1.42, h: 2.38, planColor: "#67e8f9" },
  { id: "floorLamp", name: "极简氛围落地灯", emoji: "💡", category: "decor", glbUrl: "./models/world/interiors/home-designer/pbr-floor-lamp.glb", w: 0.50, d: 0.50, h: 1.68, planColor: "#facc15" },
  { id: "plant", name: "龟背竹落地绿植", emoji: "🪴", category: "decor", glbUrl: "./models/world/interiors/home-designer/potted-plant.glb", w: 0.75, d: 0.75, h: 1.35, planColor: "#4ade80" },
  // Appliances, Electronics, Lighting & Architectural Partitions (batch-imported from home-designer)
  { id: "tvCurved", name: "65寸曲面大电视", emoji: "📺", category: "living", glbUrl: "./models/world/interiors/home-designer/tv_curved.glb", w: 1.75, d: 0.45, h: 0.96, y: 0.36, planColor: "#0ea5e9" },
  { id: "speaker", name: "Hi-Fi 落地音响", emoji: "🔊", category: "living", glbUrl: "./models/world/interiors/home-designer/speaker.glb", w: 0.55, d: 0.55, h: 1.08, planColor: "#6366f1" },
  { id: "acIndoor", name: "变频壁挂空调", emoji: "❄️", category: "decor", glbUrl: "./models/world/interiors/home-designer/ac_indoor.glb", w: 1.15, d: 0.34, h: 0.36, y: 2.55, planColor: "#38bdf8" },
  { id: "fridge", name: "海尔双开门冰箱", emoji: "🧊", category: "kitchen", glbUrl: "./models/world/interiors/home-designer/fridge_haier.glb", w: 0.95, d: 0.82, h: 1.92, planColor: "#e2e8f0" },
  { id: "washingMachine", name: "滚筒洗烘一体机", emoji: "🫧", category: "bath", glbUrl: "./models/world/interiors/home-designer/washing_machine.glb", w: 0.68, d: 0.68, h: 0.88, planColor: "#94a3b8" },
  { id: "microwave", name: "变频微波炉", emoji: "📡", category: "kitchen", glbUrl: "./models/world/interiors/home-designer/microwave.glb", w: 0.52, d: 0.38, h: 0.32, y: 0.90, planColor: "#64748b" },
  { id: "ovenBuiltin", name: "嵌入式电烤箱", emoji: "🔥", category: "kitchen", glbUrl: "./models/world/interiors/home-designer/oven_builtin.glb", w: 0.62, d: 0.58, h: 0.62, y: 0.0, planColor: "#475569" },
  { id: "riceCooker", name: "IH 智能电饭煲", emoji: "🍚", category: "kitchen", glbUrl: "./models/world/interiors/home-designer/rice_cooker.glb", w: 0.32, d: 0.32, h: 0.26, y: 0.90, planColor: "#f8fafc" },
  { id: "kettle", name: "恒温电热水壶", emoji: "🫖", category: "kitchen", glbUrl: "./models/world/interiors/home-designer/kettle_electric.glb", w: 0.24, d: 0.24, h: 0.28, y: 0.90, planColor: "#cbd5e1" },
  { id: "monitor", name: "4K 专业显示器", emoji: "🖥️", category: "study", glbUrl: "./models/world/interiors/home-designer/monitor.glb", w: 0.72, d: 0.26, h: 0.52, y: 0.82, planColor: "#22d3ee" },
  { id: "pcFuturistic", name: "旗舰水冷电竞主机", emoji: "🎮", category: "study", glbUrl: "./models/world/interiors/home-designer/pc_futuristic.glb", w: 0.36, d: 0.52, h: 0.54, y: 0.82, planColor: "#a855f7" },
  { id: "chandelier", name: "轻奢水晶大吊灯", emoji: "✨", category: "decor", glbUrl: "./models/world/interiors/home-designer/chandelier_osgona.glb", w: 1.25, d: 1.25, h: 0.85, y: 2.55, planColor: "#fde047" },
  { id: "pendantLight", name: "现代环形餐吊灯", emoji: "🔆", category: "decor", glbUrl: "./models/world/interiors/home-designer/pendant_saturno.glb", w: 0.95, d: 0.95, h: 0.65, y: 2.65, planColor: "#fef08a" },
  { id: "ceilingLed", name: "极简吸顶灯", emoji: "☀️", category: "decor", glbUrl: "./models/world/interiors/home-designer/ceiling_led.glb", w: 0.75, d: 0.75, h: 0.16, y: 3.15, planColor: "#fef9c3" },
  { id: "lampMarble", name: "大理石氛围台灯", emoji: "🛋️", category: "decor", glbUrl: "./models/world/interiors/home-designer/lamp_marble.glb", w: 0.36, d: 0.36, h: 0.52, y: 0.76, planColor: "#fcd34d" },
  { id: "screenDoor", name: "中式隔断屏风门", emoji: "🚪", category: "decor", glbUrl: "./models/world/interiors/home-designer/screen-door.glb", w: 2.2, d: 0.35, h: 2.25, planColor: "#b45309" },
  { id: "moonGate", name: "中式园林月洞门", emoji: "🌙", category: "decor", glbUrl: "./models/world/interiors/home-designer/moon-gate.glb", w: 2.2, d: 0.36, h: 2.45, planColor: "#92400e" },
  // Commercial Filmset PBR Assets (zhuyahome.com/showcase: 咖啡馆片场 / 办公室片场 / 餐厅片场)
  { id: "espressoMachine", name: "意式双头咖啡机", emoji: "☕", category: "kitchen", glbUrl: "./models/world/interiors/home-designer/espresso_machine.glb", w: 0.72, d: 0.52, h: 0.58, y: 1.04, planColor: "#b45309" },
  { id: "cakeDisplay", name: "弧形玻璃甜品展示柜", emoji: "🍰", category: "kitchen", glbUrl: "./models/world/interiors/home-designer/cake_display.glb", w: 1.25, d: 0.72, h: 1.24, planColor: "#f59e0b" },
  { id: "posRegister", name: "点单收银 POS 机", emoji: "💳", category: "kitchen", glbUrl: "./models/world/interiors/home-designer/pos_register.glb", w: 0.44, d: 0.38, h: 0.40, y: 1.04, planColor: "#64748b" },
  { id: "menuChalkboard", name: "立式手写菜单黑板", emoji: "📋", category: "decor", glbUrl: "./models/world/interiors/home-designer/menu_chalkboard.glb", w: 0.72, d: 0.48, h: 1.28, planColor: "#475569" },
  { id: "barStool", name: "吧台高脚凳", emoji: "🪑", category: "living", glbUrl: "./models/world/interiors/home-designer/bar_stool.glb", w: 0.48, d: 0.48, h: 0.80, planColor: "#ef4444" },
  { id: "cafeTableSet", name: "咖啡馆圆桌椅组", emoji: "🍵", category: "living", glbUrl: "./models/world/interiors/home-designer/cafe_table_set.glb", w: 1.95, d: 1.95, h: 0.88, planColor: "#fbbf24" },
  { id: "dinerBooth", name: "酒红软包卡座", emoji: "🛋️", category: "living", glbUrl: "./models/world/interiors/home-designer/diner_booth.glb", w: 2.15, d: 2.45, h: 1.15, planColor: "#be123c" },
  { id: "drinkFridge", name: "商用玻璃立式冷饮柜", emoji: "🥤", category: "kitchen", glbUrl: "./models/world/interiors/home-designer/drink_fridge.glb", w: 0.92, d: 0.78, h: 2.02, planColor: "#dc2626" },
  { id: "backBarBottles", name: "发光陈列酒水背柜", emoji: "🍾", category: "kitchen", glbUrl: "./models/world/interiors/home-designer/back_bar_bottles.glb", w: 3.4, d: 0.65, h: 2.25, planColor: "#d97706" },
  { id: "conferenceTable", name: "现代多人会议长桌", emoji: "📊", category: "study", glbUrl: "./models/world/interiors/home-designer/conference_table.glb", w: 3.6, d: 1.55, h: 0.82, planColor: "#0ea5e9" },
  { id: "whiteboard", name: "移动磁吸白板", emoji: "📝", category: "study", glbUrl: "./models/world/interiors/home-designer/whiteboard.glb", w: 1.45, d: 0.55, h: 1.85, planColor: "#e2e8f0" },
  { id: "waterDispenser", name: "茶水间立式饮水机", emoji: "💧", category: "kitchen", glbUrl: "./models/world/interiors/home-designer/water_dispenser.glb", w: 0.45, d: 0.45, h: 1.28, planColor: "#38bdf8" },
  { id: "serverRack", name: "机房服务器机柜", emoji: "🖥️", category: "study", glbUrl: "./models/world/interiors/home-designer/server_rack.glb", w: 0.85, d: 0.95, h: 2.15, planColor: "#1e293b" },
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
      { id: "bed1_wall", label: "卧室一隔墙", x: -5.3, z: -1.0, w: 3.6, d: 0.16, enabled: true },
      { id: "bed12_wall", label: "主/次卧分墙", x: -2.45, z: -3.2, w: 0.16, d: 4.2, enabled: true },
      { id: "kitchen_wall", label: "厨房半隔墙", x: 3.6, z: -3.2, w: 0.16, d: 3.8, enabled: true },
      { id: "bath_wall", label: "卫生间隔墙", x: 5.2, z: 1.1, w: 4.2, d: 0.16, enabled: true },
    ],
    defaultItems: [
      // 大厅（客厅 + 餐厅 + 影音家电 + 吊灯）
      { itemId: "sofa", x: -2.6, z: 2.9, yawDeg: 180 },
      { itemId: "coffeeTable", x: -2.6, z: 1.45, yawDeg: 0 },
      { itemId: "tvConsole", x: -5.0, z: -0.35, yawDeg: 0 },
      { itemId: "tvCurved", x: -5.0, z: -0.35, yawDeg: 90 },
      { itemId: "speaker", x: -6.3, z: -0.35, yawDeg: 15 },
      { itemId: "acIndoor", x: -7.1, z: 2.2, yawDeg: 90 },
      { itemId: "chandelier", x: -2.6, z: 1.8, yawDeg: 0 },
      { itemId: "dining", x: 1.4, z: 1.8, yawDeg: 0 },
      { itemId: "pendantLight", x: 1.4, z: 1.8, yawDeg: 0 },
      { itemId: "floorLamp", x: -5.2, z: 3.1, yawDeg: 0 },
      { itemId: "plant", x: -6.3, z: 0.2, yawDeg: 0 },
      // 卧室一（主卧）
      { itemId: "bed", x: -4.6, z: -3.6, yawDeg: 0 },
      { itemId: "nightstand", x: -3.1, z: -4.3, yawDeg: 0 },
      { itemId: "lampMarble", x: -3.1, z: -4.3, yawDeg: 0 },
      { itemId: "wardrobe", x: -6.5, z: -3.4, yawDeg: 90 },
      { itemId: "ceilingLed", x: -4.6, z: -3.2, yawDeg: 0 },
      // 卧室二（次卧 / 书房）
      { itemId: "bed", x: 1.3, z: -3.8, yawDeg: 0 },
      { itemId: "desk", x: 1.8, z: -1.8, yawDeg: 180 },
      { itemId: "monitor", x: 1.8, z: -1.75, yawDeg: 180 },
      { itemId: "officeChair", x: 1.8, z: -2.6, yawDeg: 0 },
      // 厨房（满配家电 + 带龙头水槽）
      { itemId: "fridge", x: 4.3, z: -4.5, yawDeg: 0 },
      { itemId: "kitchenCabinet", x: 6.5, z: -3.6, yawDeg: 0 },
      { itemId: "rangeHood", x: 6.6, z: -3.6, yawDeg: 270 },
      { itemId: "microwave", x: 6.5, z: -4.02, yawDeg: 270 },
      { itemId: "riceCooker", x: 6.5, z: -3.55, yawDeg: 270 },
      { itemId: "kitchenSink", x: 6.5, z: -1.4, yawDeg: 0 },
      { itemId: "kettle", x: 6.5, z: -3.12, yawDeg: 270 },
      // 卫生间（干湿分离 + 滚筒洗衣机 + 壁挂智能热水器）
      { itemId: "vanity", x: 6.4, z: 2.3, yawDeg: 270 },
      { itemId: "toilet", x: 6.4, z: 3.6, yawDeg: 270 },
      { itemId: "washingMachine", x: 6.4, z: 4.7, yawDeg: 270 },
      { itemId: "shower", x: 4.1, z: 4.1, yawDeg: 180 },
    ],
  },
  villa_pbr: {
    id: "villa_pbr",
    badge: "🏡 度假别墅 · 2F+天台 · 实墙 · 车库",
    name: "度假别墅（实墙开窗立面 · 独立车库 · 两层带天台露台）",
    subtitle: "234㎡ · 复刻 zhuyahome 度假别墅（1F全屋·2F套房·天台·独立车库·泳池庭院）",
    areaSqm: 234,
    w: 18,
    d: 13,
    h: 3.8,
    villaGlbUrl: "./models/world/interiors/home-designer/villa_pbr.glb",
    zones: [
      // 北排四区 (z = -6.5 .. -2.2)
      { label: "厨房", x: -6.3, z: -4.35, w: 5.2, d: 4.1, tint: "rgba(251,146,60,0.14)" },
      { label: "卫生间", x: -2.0, z: -4.35, w: 3.3, d: 4.1, tint: "rgba(45,212,191,0.14)" },
      { label: "餐厅", x: 2.3, z: -4.35, w: 5.1, d: 4.1, tint: "rgba(245,158,11,0.14)" },
      { label: "楼梯间 1F→2F", x: 6.9, z: -4.35, w: 3.9, d: 4.1, tint: "rgba(129,140,248,0.16)" },
      // 中轴全贯通走廊 (z = -2.2 .. 0.0)
      { label: "走廊", x: 0.0, z: -1.1, w: 17.6, d: 2.1, tint: "rgba(217,179,130,0.18)" },
      // 南排三区 (z = 0.0 .. +6.5)
      { label: "客厅", x: -4.6, z: 3.25, w: 8.6, d: 6.2, tint: "rgba(56,189,248,0.14)" },
      { label: "书房", x: 2.3, z: 3.25, w: 4.9, d: 6.2, tint: "rgba(52,211,153,0.14)" },
      { label: "衣帽间", x: 6.9, z: 3.25, w: 4.0, d: 6.2, tint: "rgba(167,139,250,0.14)" },
    ],
    defaultPartitions: [
      // 北排三道纵向分墙 (z = -6.42 .. -2.28, cleanly flush without overlapping corridor walls)
      { id: "kitchen_bath_wall", label: "厨/卫隔墙", x: -3.7, z: -4.35, w: 0.16, d: 4.14, enabled: true },
      { id: "bath_dining_wall", label: "卫/餐隔墙", x: -0.35, z: -4.35, w: 0.16, d: 4.14, enabled: true },
      { id: "dining_stair_wall", label: "餐/楼梯隔墙", x: 4.9, z: -4.35, w: 0.16, d: 4.14, enabled: true },
      // 北走廊隔墙（精确留出 1.05m 门洞：厨房 -8.10..-7.05 / 卫浴 -3.45..-2.40 / 餐厅 0.15..1.20，无缝衔接）
      { id: "corridor_n0", label: "厨房西端墙", x: -8.55, z: -2.2, w: 0.90, d: 0.16, enabled: true },
      { id: "corridor_n1", label: "厨房走廊墙", x: -5.25, z: -2.2, w: 3.60, d: 0.16, enabled: true },
      { id: "corridor_n2", label: "卫浴走廊墙", x: -1.125, z: -2.2, w: 2.55, d: 0.16, enabled: true },
      { id: "corridor_n3", label: "餐厅走廊墙", x: 3.05, z: -2.2, w: 3.70, d: 0.16, enabled: true },
      // 南排两道纵向分墙（客厅 / 书房 / 衣帽间, z = 0.23 .. 6.42）
      { id: "living_study_wall", label: "客/书房隔墙", x: -0.2, z: 3.32, w: 0.16, d: 6.18, enabled: true },
      { id: "study_closet_wall", label: "书房/衣帽间隔墙", x: 4.85, z: 3.32, w: 0.16, d: 6.18, enabled: true },
      // 南走廊隔墙（精确留出 1.05m 门洞：书房 0.35..1.40 / 衣帽间 5.35..6.40）
      { id: "corridor_s0", label: "书房西端墙", x: 0.08, z: 0.15, w: 0.54, d: 0.16, enabled: true },
      { id: "corridor_s1", label: "书房走廊墙", x: 3.12, z: 0.15, w: 3.44, d: 0.16, enabled: true },
      { id: "corridor_s2", label: "衣帽间走廊墙", x: 7.66, z: 0.15, w: 2.52, d: 0.16, enabled: true },
    ],
    defaultItems: [
      // ① 厨房 (North-West: x = -8.8..-3.8, z = -6.3..-2.3)
      { itemId: "kitchenCabinet", x: -6.7, z: -5.65, yawDeg: 90 },
      { itemId: "rangeHood", x: -6.7, z: -6.08, yawDeg: 0 },
      { itemId: "microwave", x: -7.12, z: -5.65, yawDeg: 0 },
      { itemId: "riceCooker", x: -6.68, z: -5.65, yawDeg: 0 },
      { itemId: "kettle", x: -6.32, z: -5.65, yawDeg: 0 },
      { itemId: "fridge", x: -4.45, z: -5.75, yawDeg: 0 },
      { itemId: "kitchenSink", x: -8.35, z: -4.25, yawDeg: 0 },
      { itemId: "ceilingLed", x: -6.3, z: -4.3, yawDeg: 0 },
      // ② 卫生间 (North-Mid-Left: x = -3.6..-0.4, z = -6.3..-2.3)
      { itemId: "shower", x: -1.45, z: -5.45, yawDeg: 180 },
      { itemId: "toilet", x: -3.05, z: -5.55, yawDeg: 0 },
      { itemId: "vanity", x: -3.12, z: -3.65, yawDeg: 90 },
      { itemId: "washingMachine", x: -1.05, z: -3.25, yawDeg: 270 },
      // ③ 餐厅 (North-Mid-Right: x = -0.2..4.8, z = -6.3..-2.3)
      { itemId: "dining", x: 2.25, z: -4.55, yawDeg: 0 },
      { itemId: "diningChair", x: 1.05, z: -4.55, yawDeg: 90 },
      { itemId: "diningChair", x: 3.45, z: -4.55, yawDeg: 270 },
      { itemId: "diningChair", x: 2.25, z: -5.65, yawDeg: 0 },
      { itemId: "diningChair", x: 2.25, z: -3.45, yawDeg: 180 },
      { itemId: "chandelier", x: 2.25, z: -4.55, yawDeg: 0 },
      { itemId: "sideboard", x: 4.25, z: -3.15, yawDeg: 270 },
      // ④ 中轴走廊 (z = -1.1, x = -8.4..+8.4)
      { itemId: "plant", x: -8.1, z: -0.45, yawDeg: 0 },
      { itemId: "plant", x: -2.2, z: -1.65, yawDeg: 0 },
      { itemId: "pendantLight", x: -2.0, z: -1.1, yawDeg: 0 },
      { itemId: "pendantLight", x: 3.5, z: -1.1, yawDeg: 0 },
      // ⑤ 客厅 (South-West: x = -8.8..-0.3, z = 0.2..6.3)
      { itemId: "sofa", x: -5.4, z: 2.8, yawDeg: 90 },
      { itemId: "coffeeTable", x: -3.4, z: 2.8, yawDeg: 0 },
      { itemId: "diningChair", x: -4.2, z: 4.95, yawDeg: 180 },
      { itemId: "floorLamp", x: -2.3, z: 5.25, yawDeg: 0 },
      { itemId: "tvConsole", x: -0.82, z: 2.6, yawDeg: 270 },
      { itemId: "tvCurved", x: -0.82, z: 2.6, yawDeg: 0 },
      { itemId: "speaker", x: -0.92, z: 1.05, yawDeg: 270 },
      { itemId: "speaker", x: -0.92, z: 4.15, yawDeg: 270 },
      { itemId: "acIndoor", x: -8.65, z: 3.0, yawDeg: 90 },
      { itemId: "chandelier", x: -3.8, z: 2.8, yawDeg: 0 },
      { itemId: "plant", x: -1.0, z: 5.65, yawDeg: 0 },
      // ⑥ 书房 (South-Mid-Right: x = 0.0..4.7, z = 0.3..6.3)
      { itemId: "desk", x: 2.45, z: 5.25, yawDeg: 180 },
      { itemId: "monitor", x: 2.35, z: 5.3, yawDeg: 180 },
      { itemId: "pcFuturistic", x: 3.25, z: 5.25, yawDeg: 180 },
      { itemId: "lampMarble", x: 1.75, z: 5.3, yawDeg: 0 },
      { itemId: "officeChair", x: 2.45, z: 4.05, yawDeg: 0 },
      { itemId: "shelves", x: 4.25, z: 3.6, yawDeg: 270 },
      { itemId: "ceilingLed", x: 2.35, z: 3.2, yawDeg: 0 },
      // ⑦ 衣帽间 (South-East: x = 5.0..8.8, z = 0.3..6.3)
      { itemId: "wardrobe", x: 7.9, z: 2.3, yawDeg: 270 },
      { itemId: "wardrobe", x: 7.9, z: 4.4, yawDeg: 270 },
      { itemId: "dresser", x: 5.65, z: 4.8, yawDeg: 90 },
      { itemId: "ceilingLed", x: 6.9, z: 3.2, yawDeg: 0 },
    ],
  },
  villa_glass: {
    id: "villa_glass",
    badge: "✨ 通透玻璃幕墙别墅 · 3F · 玻璃幕墙 · 车库",
    name: "通透玻璃幕墙别墅（胡桃木挑檐 · 逐面可调立面 · 独立车库）",
    subtitle: "234㎡ · 复刻 zhuyahome 通透玻璃幕墙别墅（全落地幕墙 + 胡桃木挑檐 + 双层复式 + 独立车库）",
    areaSqm: 234,
    w: 18,
    d: 13,
    h: 3.8,
    villaGlbUrl: "./models/world/interiors/home-designer/villa_pbr.glb",
    zones: [
      { label: "厨房", x: -6.3, z: -4.35, w: 5.2, d: 4.1, tint: "rgba(251,146,60,0.14)" },
      { label: "卫生间", x: -2.0, z: -4.35, w: 3.3, d: 4.1, tint: "rgba(45,212,191,0.14)" },
      { label: "餐厅", x: 2.3, z: -4.35, w: 5.1, d: 4.1, tint: "rgba(245,158,11,0.14)" },
      { label: "楼梯间 1F→2F", x: 6.9, z: -4.35, w: 3.9, d: 4.1, tint: "rgba(129,140,248,0.16)" },
      { label: "走廊", x: 0.0, z: -1.1, w: 17.6, d: 2.1, tint: "rgba(217,179,130,0.18)" },
      { label: "客厅", x: -4.6, z: 3.25, w: 8.6, d: 6.2, tint: "rgba(56,189,248,0.14)" },
      { label: "书房", x: 2.3, z: 3.25, w: 4.9, d: 6.2, tint: "rgba(52,211,153,0.14)" },
      { label: "衣帽间", x: 6.9, z: 3.25, w: 4.0, d: 6.2, tint: "rgba(167,139,250,0.14)" },
    ],
    defaultPartitions: [
      { id: "kitchen_bath_wall", label: "厨/卫隔墙", x: -3.7, z: -4.35, w: 0.16, d: 4.14, enabled: true },
      { id: "bath_dining_wall", label: "卫/餐隔墙", x: -0.35, z: -4.35, w: 0.16, d: 4.14, enabled: true },
      { id: "dining_stair_wall", label: "餐/楼梯隔墙", x: 4.9, z: -4.35, w: 0.16, d: 4.14, enabled: true },
      { id: "corridor_n0", label: "厨房西端墙", x: -8.55, z: -2.2, w: 0.90, d: 0.16, enabled: true },
      { id: "corridor_n1", label: "厨房走廊墙", x: -5.25, z: -2.2, w: 3.60, d: 0.16, enabled: true },
      { id: "corridor_n2", label: "卫浴走廊墙", x: -1.125, z: -2.2, w: 2.55, d: 0.16, enabled: true },
      { id: "corridor_n3", label: "餐厅走廊墙", x: 3.05, z: -2.2, w: 3.70, d: 0.16, enabled: true },
      { id: "living_study_wall", label: "客/书房隔墙", x: -0.2, z: 3.32, w: 0.16, d: 6.18, enabled: true },
      { id: "study_closet_wall", label: "书房/衣帽间隔墙", x: 4.85, z: 3.32, w: 0.16, d: 6.18, enabled: true },
      { id: "corridor_s0", label: "书房西端墙", x: 0.08, z: 0.15, w: 0.54, d: 0.16, enabled: true },
      { id: "corridor_s1", label: "书房走廊墙", x: 3.12, z: 0.15, w: 3.44, d: 0.16, enabled: true },
      { id: "corridor_s2", label: "衣帽间走廊墙", x: 7.66, z: 0.15, w: 2.52, d: 0.16, enabled: true },
    ],
    defaultItems: [
      { itemId: "kitchenCabinet", x: -6.7, z: -5.65, yawDeg: 90 },
      { itemId: "rangeHood", x: -6.7, z: -6.08, yawDeg: 0 },
      { itemId: "microwave", x: -7.12, z: -5.65, yawDeg: 0 },
      { itemId: "riceCooker", x: -6.68, z: -5.65, yawDeg: 0 },
      { itemId: "kettle", x: -6.32, z: -5.65, yawDeg: 0 },
      { itemId: "fridge", x: -4.45, z: -5.75, yawDeg: 0 },
      { itemId: "kitchenSink", x: -8.35, z: -4.25, yawDeg: 0 },
      { itemId: "shower", x: -1.45, z: -5.45, yawDeg: 180 },
      { itemId: "toilet", x: -3.05, z: -5.55, yawDeg: 0 },
      { itemId: "vanity", x: -3.12, z: -3.65, yawDeg: 90 },
      { itemId: "washingMachine", x: -1.05, z: -3.25, yawDeg: 270 },
      { itemId: "dining", x: 2.25, z: -4.55, yawDeg: 0 },
      { itemId: "diningChair", x: 1.05, z: -4.55, yawDeg: 90 },
      { itemId: "diningChair", x: 3.45, z: -4.55, yawDeg: 270 },
      { itemId: "diningChair", x: 2.25, z: -5.65, yawDeg: 0 },
      { itemId: "diningChair", x: 2.25, z: -3.45, yawDeg: 180 },
      { itemId: "chandelier", x: 2.25, z: -4.55, yawDeg: 0 },
      { itemId: "sideboard", x: 4.25, z: -3.15, yawDeg: 270 },
      { itemId: "plant", x: -8.1, z: -0.45, yawDeg: 0 },
      { itemId: "pendantLight", x: -2.0, z: -1.1, yawDeg: 0 },
      { itemId: "sofa", x: -5.4, z: 2.8, yawDeg: 90 },
      { itemId: "coffeeTable", x: -3.4, z: 2.8, yawDeg: 0 },
      { itemId: "floorLamp", x: -2.3, z: 5.25, yawDeg: 0 },
      { itemId: "tvConsole", x: -0.82, z: 2.6, yawDeg: 270 },
      { itemId: "tvCurved", x: -0.82, z: 2.6, yawDeg: 0 },
      { itemId: "speaker", x: -0.92, z: 1.05, yawDeg: 270 },
      { itemId: "speaker", x: -0.92, z: 4.15, yawDeg: 270 },
      { itemId: "chandelier", x: -3.8, z: 2.8, yawDeg: 0 },
      { itemId: "desk", x: 2.45, z: 5.25, yawDeg: 180 },
      { itemId: "monitor", x: 2.35, z: 5.3, yawDeg: 180 },
      { itemId: "pcFuturistic", x: 3.25, z: 5.25, yawDeg: 180 },
      { itemId: "officeChair", x: 2.45, z: 4.05, yawDeg: 0 },
      { itemId: "shelves", x: 4.25, z: 3.6, yawDeg: 270 },
      { itemId: "wardrobe", x: 7.9, z: 2.3, yawDeg: 270 },
      { itemId: "wardrobe", x: 7.9, z: 4.4, yawDeg: 270 },
      { itemId: "dresser", x: 5.65, z: 4.8, yawDeg: 90 },
    ],
  },
  set_cafe: {
    id: "set_cafe",
    badge: "☕ 咖啡馆片场 · 单层 · 玻璃门面",
    name: "咖啡馆片场（玻璃门面 · 点单柜台+展示柜 · 密集桌位 · 书架墙）",
    subtitle: "154㎡ · 复刻 zhuyahome 咖啡馆片场（点单吧台 + 甜品柜 + 密集卡座圆桌 + 书架墙 + 后厨备餐间）",
    areaSqm: 154,
    w: 15,
    d: 10.5,
    h: 3.6,
    zones: [
      { label: "点单吧台 · 咖啡制作区", x: -1.5, z: -3.2, w: 8.6, d: 3.6, tint: "rgba(245,158,11,0.16)" },
      { label: "后厨备餐间", x: 5.1, z: -3.2, w: 4.4, d: 3.6, tint: "rgba(251,146,60,0.14)" },
      { label: "密集圆桌堂食区", x: -1.8, z: 2.0, w: 9.8, d: 5.8, tint: "rgba(56,189,248,0.13)" },
      { label: "书架墙 · 临窗卡座", x: 5.2, z: 2.0, w: 4.0, d: 5.8, tint: "rgba(167,139,250,0.14)" },
    ],
    defaultPartitions: [
      { id: "cafe_boh_w", label: "备餐间西墙", x: 2.9, z: -3.3, w: 0.16, d: 3.8, enabled: true },
      { id: "cafe_boh_s", label: "备餐间南墙", x: 5.7, z: -1.4, w: 3.6, d: 0.16, enabled: true },
    ],
    defaultItems: [
      // 点单柜台 + 咖啡机 + POS + 玻璃甜品柜 + 红色冷饮柜 + 吧台高脚凳
      { itemId: "barCounter", x: -1.4, z: -3.2, yawDeg: 0 },
      { itemId: "espressoMachine", x: -0.4, z: -3.2, yawDeg: 0 },
      { itemId: "posRegister", x: -2.2, z: -3.2, yawDeg: 0 },
      { itemId: "cakeDisplay", x: -4.1, z: -3.2, yawDeg: 0 },
      { itemId: "drinkFridge", x: -6.2, z: -4.4, yawDeg: 0 },
      { itemId: "menuChalkboard", x: -5.4, z: -2.2, yawDeg: 25 },
      { itemId: "barStool", x: -2.4, z: -1.75, yawDeg: 180 },
      { itemId: "barStool", x: -1.4, z: -1.75, yawDeg: 180 },
      { itemId: "barStool", x: -0.4, z: -1.75, yawDeg: 180 },
      { itemId: "barStool", x: 0.6, z: -1.75, yawDeg: 180 },
      // 后厨备餐间
      { itemId: "kitchenCabinet", x: 5.8, z: -4.2, yawDeg: 90 },
      { itemId: "kitchenSink", x: 6.7, z: -2.6, yawDeg: 270 },
      { itemId: "fridge", x: 3.7, z: -4.4, yawDeg: 0 },
      // 密集圆桌堂食区 + 卡座
      { itemId: "cafeTableSet", x: -4.6, z: 1.5, yawDeg: 0 },
      { itemId: "cafeTableSet", x: -1.2, z: 1.5, yawDeg: 0 },
      { itemId: "cafeTableSet", x: 2.2, z: 1.5, yawDeg: 0 },
      { itemId: "cafeTableSet", x: -4.6, z: 3.8, yawDeg: 0 },
      { itemId: "cafeTableSet", x: -1.2, z: 3.8, yawDeg: 0 },
      { itemId: "dinerBooth", x: 5.6, z: 1.2, yawDeg: 270 },
      { itemId: "dinerBooth", x: 5.6, z: 3.7, yawDeg: 270 },
      // 书架墙 + 绿植 + 工业风吊灯
      { itemId: "shelves", x: -6.9, z: 0.8, yawDeg: 90 },
      { itemId: "shelves", x: -6.9, z: 2.8, yawDeg: 90 },
      { itemId: "pendantLight", x: -2.8, z: 1.8, yawDeg: 0 },
      { itemId: "pendantLight", x: 1.6, z: 1.8, yawDeg: 0 },
      { itemId: "plant", x: -6.6, z: 4.5, yawDeg: 0 },
      { itemId: "plant", x: 2.5, z: 4.5, yawDeg: 0 },
    ],
  },
  set_office: {
    id: "set_office",
    badge: "💻 办公室片场 · 单层 · 回字形大厅",
    name: "办公室片场（回字形大厅环绕 · 开放工位 · 会议室 · 独立办公室 · 茶水间）",
    subtitle: "252㎡ · 复刻 zhuyahome 办公室片场（开放工位 + 会议室 + 总裁独立办公室 + 茶水间 + 机房）",
    areaSqm: 252,
    w: 18,
    d: 14,
    h: 3.8,
    zones: [
      { label: "会议室", x: -5.4, z: -4.4, w: 6.8, d: 4.8, tint: "rgba(14,165,233,0.15)" },
      { label: "独立办公室", x: 1.6, z: -4.4, w: 5.8, d: 4.8, tint: "rgba(167,139,250,0.15)" },
      { label: "茶水间 · 机房", x: 6.7, z: -4.4, w: 4.2, d: 4.8, tint: "rgba(251,146,60,0.15)" },
      { label: "回字形环绕走廊", x: 0.0, z: -0.9, w: 17.4, d: 2.0, tint: "rgba(217,179,130,0.18)" },
      { label: "开放工位大厅", x: -1.8, z: 3.5, w: 13.8, d: 6.4, tint: "rgba(52,211,153,0.14)" },
      { label: "资料书架与洽谈角", x: 6.9, z: 3.5, w: 3.8, d: 6.4, tint: "rgba(45,212,191,0.14)" },
    ],
    defaultPartitions: [
      { id: "off_meet_e", label: "会议室东墙", x: -1.8, z: -4.5, w: 0.16, d: 4.8, enabled: true },
      { id: "off_boss_e", label: "独立办东墙", x: 4.5, z: -4.5, w: 0.16, d: 4.8, enabled: true },
      { id: "off_n_corridor_1", label: "会议室走廊墙", x: -6.2, z: -2.0, w: 5.2, d: 0.16, enabled: true },
      { id: "off_n_corridor_2", label: "独立办走廊墙", x: 1.9, z: -2.0, w: 4.6, d: 0.16, enabled: true },
      { id: "off_pantry_s", label: "茶水间走廊墙", x: 7.2, z: -2.0, w: 3.4, d: 0.16, enabled: true },
    ],
    defaultItems: [
      // 会议室（会议长桌 + 6 办公椅 + 移动白板 + 空调）
      { itemId: "conferenceTable", x: -5.4, z: -4.4, yawDeg: 0 },
      { itemId: "officeChair", x: -6.6, z: -5.5, yawDeg: 0 },
      { itemId: "officeChair", x: -5.4, z: -5.5, yawDeg: 0 },
      { itemId: "officeChair", x: -4.2, z: -5.5, yawDeg: 0 },
      { itemId: "officeChair", x: -6.6, z: -3.3, yawDeg: 180 },
      { itemId: "officeChair", x: -5.4, z: -3.3, yawDeg: 180 },
      { itemId: "officeChair", x: -4.2, z: -3.3, yawDeg: 180 },
      { itemId: "whiteboard", x: -8.3, z: -4.4, yawDeg: 90 },
      { itemId: "acIndoor", x: -5.4, z: -6.7, yawDeg: 0 },
      // 独立办公室（行政升降桌 + 4K 显示器 + 电竞主机 + 沙发会客区 + 书架）
      { itemId: "desk", x: 1.6, z: -5.4, yawDeg: 0 },
      { itemId: "monitor", x: 1.6, z: -5.4, yawDeg: 0 },
      { itemId: "officeChair", x: 1.6, z: -4.4, yawDeg: 180 },
      { itemId: "shelves", x: 3.9, z: -5.2, yawDeg: 270 },
      { itemId: "plant", x: -1.1, z: -6.1, yawDeg: 0 },
      // 茶水间 & 服务器机房（双开门冰箱 + 饮水机 + 咖啡机 + 水壶 + 2 台服务器机柜）
      { itemId: "fridge", x: 5.3, z: -6.1, yawDeg: 0 },
      { itemId: "waterDispenser", x: 6.4, z: -6.2, yawDeg: 0 },
      { itemId: "kitchenCabinet", x: 7.9, z: -5.5, yawDeg: 270 },
      { itemId: "kettle", x: 7.9, z: -5.5, yawDeg: 270 },
      { itemId: "serverRack", x: 5.3, z: -3.1, yawDeg: 90 },
      { itemId: "serverRack", x: 6.4, z: -3.1, yawDeg: 90 },
      // 开放工位大厅（6 组电动升降桌 + 显示器 + 人体工学椅 + 绿植）
      { itemId: "desk", x: -6.2, z: 2.2, yawDeg: 180 },
      { itemId: "monitor", x: -6.2, z: 2.2, yawDeg: 180 },
      { itemId: "officeChair", x: -6.2, z: 1.2, yawDeg: 0 },
      { itemId: "desk", x: -2.8, z: 2.2, yawDeg: 180 },
      { itemId: "monitor", x: -2.8, z: 2.2, yawDeg: 180 },
      { itemId: "officeChair", x: -2.8, z: 1.2, yawDeg: 0 },
      { itemId: "desk", x: 0.8, z: 2.2, yawDeg: 180 },
      { itemId: "monitor", x: 0.8, z: 2.2, yawDeg: 180 },
      { itemId: "officeChair", x: 0.8, z: 1.2, yawDeg: 0 },
      { itemId: "desk", x: -6.2, z: 4.8, yawDeg: 0 },
      { itemId: "monitor", x: -6.2, z: 4.8, yawDeg: 0 },
      { itemId: "officeChair", x: -6.2, z: 5.8, yawDeg: 180 },
      { itemId: "desk", x: -2.8, z: 4.8, yawDeg: 0 },
      { itemId: "monitor", x: -2.8, z: 4.8, yawDeg: 0 },
      { itemId: "officeChair", x: -2.8, z: 5.8, yawDeg: 180 },
      { itemId: "desk", x: 0.8, z: 4.8, yawDeg: 0 },
      { itemId: "monitor", x: 0.8, z: 4.8, yawDeg: 0 },
      { itemId: "officeChair", x: 0.8, z: 5.8, yawDeg: 180 },
      // 资料书架墙 + 洽谈沙发
      { itemId: "shelves", x: 8.2, z: 1.5, yawDeg: 270 },
      { itemId: "shelves", x: 8.2, z: 3.8, yawDeg: 270 },
      { itemId: "sofa", x: 5.6, z: 4.8, yawDeg: 270 },
      { itemId: "coffeeTable", x: 4.1, z: 4.8, yawDeg: 0 },
      { itemId: "ceilingLed", x: -4.2, z: 3.4, yawDeg: 0 },
      { itemId: "ceilingLed", x: 1.2, z: 3.4, yawDeg: 0 },
      { itemId: "plant", x: -8.2, z: 0.6, yawDeg: 0 },
      { itemId: "plant", x: 8.2, z: 6.1, yawDeg: 0 },
    ],
  },
  set_restaurant: {
    id: "set_restaurant",
    badge: "🍽️ 餐厅片场 · 单层 · 骑楼露天",
    name: "餐厅片场（大堂散座 · 包间×2+VIP · 商用后厨 · 男女洗手间 · 骑楼露天）",
    subtitle: "260㎡ · 复刻 zhuyahome 餐厅片场（大堂散座 + 2包间 + VIP厅 + 商用后厨 + 男女卫 + 骑楼露天）",
    areaSqm: 260,
    w: 20,
    d: 13,
    h: 3.8,
    zones: [
      { label: "商用后厨", x: -6.8, z: -4.2, w: 6.0, d: 4.4, tint: "rgba(251,146,60,0.15)" },
      { label: "包间一", x: -1.4, z: -4.2, w: 4.4, d: 4.4, tint: "rgba(167,139,250,0.14)" },
      { label: "包间二 · VIP厅", x: 3.8, z: -4.2, w: 5.6, d: 4.4, tint: "rgba(245,158,11,0.15)" },
      { label: "男女洗手间", x: 8.2, z: -4.2, w: 3.2, d: 4.4, tint: "rgba(45,212,191,0.15)" },
      { label: "大堂散座 · 吧台酒墙", x: -1.5, z: 2.2, w: 14.2, d: 7.4, tint: "rgba(56,189,248,0.13)" },
      { label: "骑楼露天外摆区", x: 7.8, z: 2.2, w: 4.0, d: 7.4, tint: "rgba(34,197,94,0.14)" },
    ],
    defaultPartitions: [
      { id: "rest_kit_e", label: "后厨东墙", x: -3.7, z: -4.3, w: 0.16, d: 4.4, enabled: true },
      { id: "rest_vip_w", label: "包间分隔墙", x: 0.9, z: -4.3, w: 0.16, d: 4.4, enabled: true },
      { id: "rest_wc_w", label: "洗手间西墙", x: 6.6, z: -4.3, w: 0.16, d: 4.4, enabled: true },
      { id: "rest_n_wall_1", label: "后厨南墙", x: -7.2, z: -2.0, w: 5.2, d: 0.16, enabled: true },
      { id: "rest_n_wall_2", label: "包间走廊墙", x: -1.2, z: -2.0, w: 3.0, d: 0.16, enabled: true },
      { id: "rest_n_wall_3", label: "VIP厅走廊墙", x: 4.1, z: -2.0, w: 4.4, d: 0.16, enabled: true },
      { id: "rest_n_wall_4", label: "洗手间南墙", x: 8.6, z: -2.0, w: 2.4, d: 0.16, enabled: true },
    ],
    defaultItems: [
      // 商用后厨（双套橱柜 + 抽油烟机 + 水槽 + 双开门冰箱 + 微波炉）
      { itemId: "kitchenCabinet", x: -7.8, z: -5.5, yawDeg: 90 },
      { itemId: "rangeHood", x: -7.8, z: -6.0, yawDeg: 0 },
      { itemId: "kitchenSink", x: -5.2, z: -5.5, yawDeg: 0 },
      { itemId: "fridge", x: -4.4, z: -3.4, yawDeg: 270 },
      { itemId: "microwave", x: -7.8, z: -5.5, yawDeg: 0 },
      // 包间一
      { itemId: "dining", x: -1.4, z: -4.3, yawDeg: 0 },
      { itemId: "diningChair", x: -2.6, z: -4.3, yawDeg: 90 },
      { itemId: "diningChair", x: -0.2, z: -4.3, yawDeg: 270 },
      { itemId: "pendantLight", x: -1.4, z: -4.3, yawDeg: 0 },
      // 包间二 / VIP 厅（大餐桌 + 电视 + 软包卡座 + 水晶吊灯）
      { itemId: "dining", x: 3.8, z: -4.2, yawDeg: 0 },
      { itemId: "diningChair", x: 2.5, z: -4.2, yawDeg: 90 },
      { itemId: "diningChair", x: 5.1, z: -4.2, yawDeg: 270 },
      { itemId: "diningChair", x: 3.8, z: -5.3, yawDeg: 0 },
      { itemId: "diningChair", x: 3.8, z: -3.1, yawDeg: 180 },
      { itemId: "tvCurved", x: 3.8, z: -6.2, yawDeg: 0 },
      { itemId: "chandelier", x: 3.8, z: -4.2, yawDeg: 0 },
      // 男女洗手间
      { itemId: "vanity", x: 8.8, z: -5.4, yawDeg: 270 },
      { itemId: "toilet", x: 7.4, z: -5.5, yawDeg: 0 },
      { itemId: "toilet", x: 7.4, z: -3.5, yawDeg: 0 },
      // 大堂散座 + 吧台酒墙 + 酒红软包卡座
      { itemId: "barCounter", x: -7.2, z: 0.4, yawDeg: 90 },
      { itemId: "backBarBottles", x: -9.1, z: 0.4, yawDeg: 90 },
      { itemId: "dinerBooth", x: -7.5, z: 4.2, yawDeg: 90 },
      { itemId: "dining", x: -2.8, z: 1.8, yawDeg: 0 },
      { itemId: "diningChair", x: -4.0, z: 1.8, yawDeg: 90 },
      { itemId: "diningChair", x: -1.6, z: 1.8, yawDeg: 270 },
      { itemId: "dining", x: 1.8, z: 1.8, yawDeg: 0 },
      { itemId: "diningChair", x: 0.6, z: 1.8, yawDeg: 90 },
      { itemId: "diningChair", x: 3.0, z: 1.8, yawDeg: 270 },
      { itemId: "cafeTableSet", x: -2.8, z: 4.5, yawDeg: 0 },
      { itemId: "cafeTableSet", x: 1.8, z: 4.5, yawDeg: 0 },
      { itemId: "chandelier", x: -0.5, z: 2.2, yawDeg: 0 },
      // 骑楼露天外摆桌椅 + 绿植
      { itemId: "cafeTableSet", x: 7.8, z: 1.2, yawDeg: 0 },
      { itemId: "cafeTableSet", x: 7.8, z: 4.2, yawDeg: 0 },
      { itemId: "plant", x: 5.6, z: 5.5, yawDeg: 0 },
      { itemId: "plant", x: -9.0, z: 5.5, yawDeg: 0 },
    ],
  },
};

export const VILLA_2F_ZONES: readonly HomeRoomZone[] = [
  { label: "2F 主卧套房", x: -5.2, z: 2.4, w: 7.2, d: 7.4, tint: "rgba(167,139,250,0.16)" },
  { label: "2F 豪华主卫（浴缸+淋浴）", x: -5.2, z: -4.1, w: 7.2, d: 4.4, tint: "rgba(45,212,191,0.15)" },
  { label: "2F 次卧客房", x: 2.4, z: 2.4, w: 6.4, d: 7.4, tint: "rgba(52,211,153,0.15)" },
  { label: "2F 观景起居厅", x: 1.8, z: -4.1, w: 5.4, d: 4.4, tint: "rgba(56,189,248,0.14)" },
  { label: "2F 楼梯间", x: 6.9, z: -4.1, w: 3.8, d: 4.4, tint: "rgba(129,140,248,0.16)" },
];

export const VILLA_2F_PARTITIONS: readonly HomePartitionWall[] = [
  // 主卫隔墙（精确留出 1.05m 门洞：-3.20..-2.15）
  { id: "f2_bath_wall_w", label: "主卫西墙", x: -6.05, z: -1.6, w: 5.7, d: 0.16, enabled: true },
  { id: "f2_bath_wall_e", label: "主卫东墙", x: -1.72, z: -1.6, w: 0.86, d: 0.16, enabled: true },
  // 主卫与 2F 观景起居厅纵向隔墙（彻底把马桶/浴缸与起居厅沙发隔开！）
  { id: "f2_bath_lounge_wall", label: "主卫/起居厅隔墙", x: -1.3, z: -4.05, w: 0.16, d: 4.9, enabled: true },
  // 次卧北墙（将 2F 次卧客房与 2F 观景起居厅正式隔开，精确留出 1.05m 门洞：-0.85..+0.20）
  { id: "f2_guest_wall_e", label: "次卧北隔墙", x: 2.55, z: -1.6, w: 4.7, d: 0.16, enabled: true },
  { id: "f2_mid_wall", label: "主/次卧隔墙", x: -1.3, z: 2.35, w: 0.16, d: 8.1, enabled: true },
  { id: "f2_stair_wall", label: "楼梯间隔墙", x: 4.9, z: -4.15, w: 0.16, d: 4.5, enabled: true },
];

export const VILLA_2F_ITEMS: readonly Omit<HomePlacedItem, "uid">[] = [
  // 主卧套房
  { itemId: "bed", x: -5.4, z: 3.1, yawDeg: 180 },
  { itemId: "nightstand", x: -3.6, z: 4.0, yawDeg: 180 },
  { itemId: "lampMarble", x: -3.6, z: 4.0, yawDeg: 0 },
  { itemId: "wardrobe", x: -8.1, z: 2.2, yawDeg: 90 },
  { itemId: "dresser", x: -8.0, z: 4.6, yawDeg: 90 },
  { itemId: "acIndoor", x: -8.65, z: 0.8, yawDeg: 90 },
  { itemId: "chandelier", x: -5.4, z: 2.6, yawDeg: 0 },
  // 主卫（景观浴缸 + 淋浴房）
  { itemId: "bathtub", x: -6.8, z: -4.8, yawDeg: 0 },
  { itemId: "shower", x: -2.8, z: -5.1, yawDeg: 180 },
  { itemId: "vanity", x: -6.4, z: -2.4, yawDeg: 180 },
  { itemId: "toilet", x: -3.4, z: -2.5, yawDeg: 180 },
  // 次卧客房
  { itemId: "bed", x: 2.8, z: 3.2, yawDeg: 180 },
  { itemId: "nightstand", x: 4.6, z: 4.0, yawDeg: 180 },
  { itemId: "desk", x: 7.2, z: 3.4, yawDeg: 270 },
  { itemId: "monitor", x: 7.25, z: 3.4, yawDeg: 270 },
  { itemId: "officeChair", x: 6.1, z: 3.4, yawDeg: 90 },
  { itemId: "ceilingLed", x: 3.2, z: 2.8, yawDeg: 0 },
  // 观景起居厅
  { itemId: "sofa", x: 1.8, z: -3.4, yawDeg: 0 },
  { itemId: "coffeeTable", x: 1.8, z: -4.9, yawDeg: 0 },
  { itemId: "pendantLight", x: 1.8, z: -4.1, yawDeg: 0 },
  { itemId: "plant", x: -0.6, z: -5.4, yawDeg: 0 },
];

export const VILLA_ROOFTOP_ZONES: readonly HomeRoomZone[] = [
  { label: "天台全景花园露台", x: -3.0, z: 1.5, w: 11.2, d: 8.6, tint: "rgba(56,189,248,0.14)" },
  { label: "胡桃木凉亭吧台区", x: 5.4, z: 1.5, w: 5.8, d: 8.6, tint: "rgba(245,158,11,0.14)" },
  { label: "天台楼梯出入口", x: 6.9, z: -4.3, w: 3.8, d: 4.0, tint: "rgba(129,140,248,0.16)" },
];

export const VILLA_ROOFTOP_ITEMS: readonly Omit<HomePlacedItem, "uid">[] = [
  { itemId: "sofa", x: -4.2, z: 2.2, yawDeg: 90 },
  { itemId: "coffeeTable", x: -2.2, z: 2.2, yawDeg: 0 },
  { itemId: "dining", x: 1.8, z: -2.8, yawDeg: 0 },
  { itemId: "diningChair", x: 0.6, z: -2.8, yawDeg: 90 },
  { itemId: "diningChair", x: 3.0, z: -2.8, yawDeg: 270 },
  { itemId: "barCounter", x: 5.6, z: 2.4, yawDeg: 270 },
  { itemId: "floorLamp", x: -6.2, z: 4.5, yawDeg: 0 },
  { itemId: "floorLamp", x: 3.4, z: 4.5, yawDeg: 0 },
  { itemId: "plant", x: -7.6, z: -4.8, yawDeg: 0 },
  { itemId: "plant", x: -7.6, z: 4.8, yawDeg: 0 },
  { itemId: "plant", x: 7.4, z: 4.8, yawDeg: 0 },
  { itemId: "plant", x: -1.8, z: -5.2, yawDeg: 0 },
];

export function getEffectiveFloorData(bp: HomeBlueprint): {
  floor: HomeFloorLevel;
  zones: readonly HomeRoomZone[];
  partitions: HomePartitionWall[];
  items: HomePlacedItem[];
} {
  const isVilla = bp.floorplanId === "villa_pbr" || bp.floorplanId === "villa_glass";
  const floor: HomeFloorLevel = isVilla ? (bp.floor ?? "1F") : "1F";
  if (isVilla && floor === "2F") {
    const ov = bp.floorOverrides?.["2F"];
    return {
      floor,
      zones: VILLA_2F_ZONES,
      partitions: ov ? ov.partitions : VILLA_2F_PARTITIONS.map((p) => ({ ...p })),
      items: ov ? ov.items : VILLA_2F_ITEMS.map((it, idx) => ({ ...it, uid: `f2_${idx}_${it.itemId}` })),
    };
  }
  if (isVilla && floor === "rooftop") {
    const ov = bp.floorOverrides?.rooftop;
    return {
      floor,
      zones: VILLA_ROOFTOP_ZONES,
      partitions: ov ? ov.partitions : [],
      items: ov ? ov.items : VILLA_ROOFTOP_ITEMS.map((it, idx) => ({ ...it, uid: `roof_${idx}_${it.itemId}` })),
    };
  }
  return {
    floor: "1F",
    zones: HOME_FLOORPLANS[bp.floorplanId].zones,
    partitions: bp.partitions,
    items: bp.items,
  };
}

/** Update partitions or items on the currently active floor (1F, 2F, or rooftop) so all tabs & 3D stay 100% synced. */
export function updateActiveFloorData(
  bp: HomeBlueprint,
  updater: (cur: HomeFloorOverride) => HomeFloorOverride,
): HomeBlueprint {
  const eff = getEffectiveFloorData(bp);
  const next = updater({ partitions: eff.partitions, items: eff.items });
  if (eff.floor === "1F") {
    return { ...bp, partitions: next.partitions, items: next.items };
  }
  return {
    ...bp,
    floorOverrides: {
      ...(bp.floorOverrides ?? {}),
      [eff.floor]: next,
    },
  };
}

const STORAGE_KEY = "world2.homeDesignerBlueprint.v7";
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

export function createDefaultHomeBlueprint(floorplanId: HomeFloorplanId = "villa_pbr", styleId: HomeStyleId = "nordic"): HomeBlueprint {
  const tpl = HOME_FLOORPLANS[floorplanId];
  return {
    floorplanId,
    styleId: floorplanId === "villa_glass" ? "luxury" : styleId,
    lightingMood: floorplanId === "set_cafe" || floorplanId === "set_restaurant" ? "warm" : floorplanId === "set_office" ? "daylight" : "warm",
    floor: "1F",
    facadeStyle: floorplanId === "villa_glass" || floorplanId === "set_cafe" ? "glass" : "stucco",
    yard: { pool: true, garage: true, pergola: true, gardenTrees: true },
    partitions: tpl.defaultPartitions.map((p) => ({ ...p })),
    items: tpl.defaultItems.map((it, idx) => ({ ...it, uid: `item_${idx}_${it.itemId}` })),
  };
}

export type ShowcaseHomeLayoutId =
  | "apartment"
  | "villaResort"
  | "villaGlass"
  | "styleNordic"
  | "styleLuxury"
  | "styleIndustrial"
  | "styleJapanese"
  | "styleChinese";

/** Curated full-room architectural HomeBlueprints for all 8 Showcase Rooms (样板间) so every style has real rooms, walls, windows, curtains, lighting, and style-authentic PBR furniture! */
export function createShowcaseHomeBlueprint(layout: ShowcaseHomeLayoutId): HomeBlueprint {
  switch (layout) {
    case "apartment": {
      const bp = createDefaultHomeBlueprint("apartment_2bed", "nordic");
      bp.lightingMood = "warm";
      return bp;
    }
    case "villaResort": {
      const bp = createDefaultHomeBlueprint("villa_pbr", "nordic");
      bp.lightingMood = "daylight";
      bp.facadeStyle = "stucco";
      return bp;
    }
    case "villaGlass": {
      const bp = createDefaultHomeBlueprint("villa_glass", "luxury");
      bp.lightingMood = "daylight";
      bp.facadeStyle = "glass";
      return bp;
    }
    case "styleNordic": {
      const bp = createDefaultHomeBlueprint("apartment_2bed", "nordic");
      bp.lightingMood = "daylight";
      return bp;
    }
    case "styleLuxury": {
      const bp = createDefaultHomeBlueprint("villa_pbr", "luxury");
      bp.lightingMood = "warm";
      bp.facadeStyle = "glass";
      return bp;
    }
    case "styleIndustrial": {
      const bp = createDefaultHomeBlueprint("apartment_2bed", "industrial");
      bp.lightingMood = "cinema";
      // Open-plan Loft feel: remove bedroom-2 divider and add loft bar counter + steel shelves!
      bp.partitions = bp.partitions.map((p) => (p.id === "kitchen_wall" ? { ...p, enabled: false } : p));
      bp.items.push(
        { uid: "loft_bar", itemId: "barCounter", x: 1.8, z: 3.6, yawDeg: 0 },
        { uid: "loft_shelf", itemId: "shelves", x: -6.5, z: 2.2, yawDeg: 90 },
      );
      return bp;
    }
    case "styleJapanese": {
      const bp = createDefaultHomeBlueprint("apartment_2bed", "japanese");
      bp.lightingMood = "warm";
      // Add authentic shoji screen-door divider + extra greenery
      bp.items.push(
        { uid: "jp_screen", itemId: "screenDoor", x: -0.2, z: -1.0, yawDeg: 0 },
        { uid: "jp_plant", itemId: "plant", x: 3.1, z: 3.6, yawDeg: 0 },
      );
      return bp;
    }
    case "styleChinese": {
      const bp = createDefaultHomeBlueprint("villa_pbr", "chinese");
      bp.lightingMood = "warm";
      // Place carved Chinese screen cleanly along the west living accent wall (never blocking corridor doorways, zero low-poly moon-gate!)
      bp.items.push(
        { uid: "cn_screen", itemId: "screenDoor", x: -8.3, z: 2.8, yawDeg: 90 },
        { uid: "cn_plant", itemId: "plant", x: -8.1, z: 5.3, yawDeg: 0 },
      );
      return bp;
    }
  }
}

export function loadHomeBlueprint(): HomeBlueprint {
  if (typeof window === "undefined") return createDefaultHomeBlueprint();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultHomeBlueprint();
    const parsed = JSON.parse(raw) as Partial<HomeBlueprint>;
    const rawId = parsed.floorplanId as string | undefined;
    const mappedId: HomeFloorplanId =
      rawId && rawId in HOME_FLOORPLANS ? (rawId as HomeFloorplanId) : "villa_pbr";
    const styleId: HomeStyleId = parsed.styleId && HOME_STYLE_PRESETS[parsed.styleId] ? parsed.styleId : "nordic";
    const lightingMood: HomeLightingMood =
      parsed.lightingMood === "daylight" || parsed.lightingMood === "warm" || parsed.lightingMood === "cinema"
        ? parsed.lightingMood
        : "warm";
    const floor: HomeFloorLevel =
      parsed.floor === "2F" || parsed.floor === "rooftop" ? parsed.floor : "1F";
    const facadeStyle: HomeFacadeStyle = parsed.facadeStyle === "glass" ? "glass" : "stucco";
    const yard: HomeYardConfig = {
      pool: parsed.yard?.pool ?? true,
      garage: parsed.yard?.garage ?? true,
      pergola: parsed.yard?.pergola ?? true,
      gardenTrees: parsed.yard?.gardenTrees ?? true,
    };
    return {
      floorplanId: mappedId,
      styleId,
      lightingMood,
      floor,
      facadeStyle,
      yard,
      partitions: Array.isArray(parsed.partitions) ? parsed.partitions : HOME_FLOORPLANS[mappedId].defaultPartitions.map((p) => ({ ...p })),
      items: Array.isArray(parsed.items) ? parsed.items : createDefaultHomeBlueprint(mappedId, styleId).items,
      ...(parsed.floorOverrides && typeof parsed.floorOverrides === "object" ? { floorOverrides: parsed.floorOverrides } : {}),
      ...(parsed.showcaseMoves && typeof parsed.showcaseMoves === "object" ? { showcaseMoves: parsed.showcaseMoves } : {}),
      ...(Array.isArray(parsed.showcaseDeleted) ? { showcaseDeleted: parsed.showcaseDeleted.filter((x): x is string => typeof x === "string") } : {}),
      ...(parsed.showcaseRoomScales && typeof parsed.showcaseRoomScales === "object" ? { showcaseRoomScales: parsed.showcaseRoomScales } : {}),
      ...(parsed.showcaseRoomEdits && typeof parsed.showcaseRoomEdits === "object" ? { showcaseRoomEdits: parsed.showcaseRoomEdits } : {}),
      ...(parsed.showcaseScale &&
      typeof parsed.showcaseScale === "object" &&
      Number.isFinite(parsed.showcaseScale.x) &&
      Number.isFinite(parsed.showcaseScale.z)
        ? {
            showcaseScale: {
              x: Math.max(0.75, Math.min(1.45, parsed.showcaseScale.x)),
              z: Math.max(0.75, Math.min(1.45, parsed.showcaseScale.z)),
            },
          }
        : {}),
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
