// ============================================================================
// 🌾 岭南田园庄园种菜 + 🐾 萌宠收服敏捷赛 + 🏮 深圳龙华「三和大神」生存模拟器
// ============================================================================

export interface CropSpec {
  id: string;
  name: string;
  icon: string;
  seedCost: number;
  sellPrice: number;
  growSteps: number; // steps to 100%
}

export const LINGNAN_CROPS: readonly CropSpec[] = [
  { id: "lychee", name: "增城挂绿荔枝", icon: "🍒", seedCost: 60, sellPrice: 220, growSteps: 3 },
  { id: "chenpi", name: "新会陈皮柑", icon: "🍊", seedCost: 85, sellPrice: 310, growSteps: 4 },
  { id: "strawberry", name: "惠州奶油草莓", icon: "🍓", seedCost: 45, sellPrice: 165, growSteps: 2 },
  { id: "sunflower", name: "大鹏海风向日葵", icon: "🌻", seedCost: 30, sellPrice: 115, growSteps: 2 },
];

export interface FarmPlot {
  cropId: string | null;
  progress: number; // 0..growSteps
}

export interface FarmState {
  plots: FarmPlot[];
  harvestedTotal: number;
}

const FARM_KEY = "world2_lingnan_farm_v1";

export function loadFarmState(): FarmState {
  try {
    const raw = localStorage.getItem(FARM_KEY);
    if (!raw) return { plots: Array.from({ length: 9 }, () => ({ cropId: null, progress: 0 })), harvestedTotal: 0 };
    const p = JSON.parse(raw) as Partial<FarmState>;
    const plots = Array.isArray(p.plots) && p.plots.length === 9 ? p.plots : Array.from({ length: 9 }, () => ({ cropId: null, progress: 0 }));
    return { plots, harvestedTotal: p.harvestedTotal ?? 0 };
  } catch {
    return { plots: Array.from({ length: 9 }, () => ({ cropId: null, progress: 0 })), harvestedTotal: 0 };
  }
}

export function saveFarmState(s: FarmState): void {
  try {
    localStorage.setItem(FARM_KEY, JSON.stringify(s));
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// 🐾 萌宠收服、养成与街头敏捷赛
// ---------------------------------------------------------------------------

export interface CollectiblePetSpec {
  id: string;
  name: string;
  rarity: "SSR" | "SR" | "R" | "N";
  habitat: string;
  icon: string;
  baseSpeed: number;
  baseAgility: number;
}

export const GBA_COLLECTIBLE_PETS: readonly CollectiblePetSpec[] = [
  { id: "bay_fox", name: "深圳湾赤狐·小焰", rarity: "SSR", habitat: "红树林海滨", icon: "🦊", baseSpeed: 92, baseAgility: 95 },
  { id: "hk_ragdoll", name: "港岛布偶猫·奶糖", rarity: "SR", habitat: "太平山花园", icon: "🐱", baseSpeed: 76, baseAgility: 88 },
  { id: "fs_shiba", name: "佛山功夫柴犬·阿黄", rarity: "SR", habitat: "祖庙武馆街", icon: "🐕", baseSpeed: 84, baseAgility: 86 },
  { id: "gz_corgi", name: "西关早茶柯基·虾饺", rarity: "R", habitat: "荔湾涌畔", icon: "🐶", baseSpeed: 72, baseAgility: 78 },
  { id: "mo_macaw", name: "澳门金刚鹦鹉·葡挞", rarity: "R", habitat: "路氹棕榈园", icon: "🦜", baseSpeed: 88, baseAgility: 80 },
  { id: "gba_tugou", name: "岭南中华田园犬·旺财", rarity: "N", habitat: "湾区街头", icon: "🐾", baseSpeed: 70, baseAgility: 74 },
];

export interface PetRosterState {
  owned: Record<string, { level: number; wins: number }>;
  activePetId: string | null;
}

const PET_KEY = "world2_collectible_pets_v1";

export function loadPetRoster(): PetRosterState {
  try {
    const raw = localStorage.getItem(PET_KEY);
    if (!raw) return { owned: { gba_tugou: { level: 1, wins: 0 } }, activePetId: "gba_tugou" };
    return JSON.parse(raw) as PetRosterState;
  } catch {
    return { owned: { gba_tugou: { level: 1, wins: 0 } }, activePetId: "gba_tugou" };
  }
}

export function savePetRoster(s: PetRosterState): void {
  try {
    localStorage.setItem(PET_KEY, JSON.stringify(s));
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// 🏮 深圳龙华「三和大神」生存与逆袭模拟器
// ---------------------------------------------------------------------------

export interface SanheState {
  daysSurvived: number;
  dayJobsDone: number;
  guabiNoodlesEaten: number;
  bigWaterDrunk: number;
  netCafeNights: number;
  rank: "初到三和" | "资深日结工" | "三和大神" | "海信传奇" | "逆袭南山老板";
}

const SANHE_KEY = "world2_sanhe_god_v1";

export function computeSanheRank(s: Omit<SanheState, "rank">, money: number): SanheState["rank"] {
  if (money >= 5000 && s.dayJobsDone >= 3) return "逆袭南山老板";
  if (s.netCafeNights >= 3 && s.guabiNoodlesEaten >= 3) return "海信传奇";
  if (s.dayJobsDone >= 2 || s.guabiNoodlesEaten >= 2) return "三和大神";
  if (s.dayJobsDone >= 1) return "资深日结工";
  return "初到三和";
}

export function loadSanheState(): SanheState {
  try {
    const raw = localStorage.getItem(SANHE_KEY);
    if (!raw) {
      return { daysSurvived: 1, dayJobsDone: 0, guabiNoodlesEaten: 0, bigWaterDrunk: 0, netCafeNights: 0, rank: "初到三和" };
    }
    return JSON.parse(raw) as SanheState;
  } catch {
    return { daysSurvived: 1, dayJobsDone: 0, guabiNoodlesEaten: 0, bigWaterDrunk: 0, netCafeNights: 0, rank: "初到三和" };
  }
}

export function saveSanheState(s: SanheState): void {
  try {
    localStorage.setItem(SANHE_KEY, JSON.stringify(s));
  } catch {
    // ignore
  }
}
