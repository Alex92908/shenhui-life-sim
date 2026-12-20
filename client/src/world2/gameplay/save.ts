import type { WorldCityId, WorldRegionId } from "../cityData";
/** Versioned local save for the World2 vertical slice. */
const SAVE_KEY = "shenhui-world2-save-v1";
// 1.0 owns the account identity and cloud-save transfer code. Keep the 3D
// progress in that same envelope so its existing cross-device restore path
// carries the world state along without replacing the legacy save format.
const LEGACY_SAVE_KEY = "shhr-pc-save-v1";
const LEGACY_WORLD2_FIELD = "world2";

type NpcMemory = { rel: number; talks: number; helps: number; gifts: number; slights: number; mood: number; lastDay: number; lastTopic: string; note: string };
type HomeSave = { rented: boolean; furniture: string[] };
type ShopSave = { till: number; sales: number };
type JobSave = { progressHours: number; completedShifts: number };
export type DailyMissionId = "work" | "meal" | "scenic" | "chat";
export type DailyMissionSave = { date: string; done: DailyMissionId[]; claimed: DailyMissionId[] };

export interface World2Save {
  version: 1;
  city?: WorldCityId;
  region?: WorldRegionId;
  money: number;
  shopTill: number;
  shopSales: number;
  x?: number;
  y?: number;
  z?: number;
  yaw?: number;
  timeOfDay?: number;
  gameDay?: number;
  petBonds?: Record<string, number>;
  npcMemories?: Record<string, NpcMemory>;
  npcMemoriesByRegion?: Partial<Record<WorldRegionId, Record<string, NpcMemory>>>;
  jobProgressHours?: number;
  completedJobShifts?: number;
  jobsByRegion?: Partial<Record<WorldRegionId, JobSave>>;
  hunger?: number;
  energy?: number;
  mood?: number;
  referrals?: string[];
  dailyMissions?: DailyMissionSave;
  homeRented?: boolean;
  furniture?: string[];
  homesByCity?: Partial<Record<WorldCityId, { rented: boolean; furniture: string[] }>>;
  shopsByCity?: Partial<Record<WorldCityId, { till: number; sales: number }>>;
  homesByRegion?: Partial<Record<WorldRegionId, HomeSave>>;
  shopsByRegion?: Partial<Record<WorldRegionId, ShopSave>>;
  savedAt: number;
}

const freshSave = (): World2Save => ({ version: 1, money: 500, shopTill: 0, shopSales: 0, savedAt: Date.now() });

export function loadWorld2Save(): World2Save {
  try {
    const raw = localStorage.getItem(SAVE_KEY) ?? readLegacyWorld2Save();
    if (!raw) return freshSave();
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return freshSave();
    const v = value as Partial<World2Save>;
    if (v.version !== 1 || !Number.isFinite(v.money) || !Number.isFinite(v.shopTill) || !Number.isFinite(v.shopSales)) return freshSave();
    const hasPosition = Number.isFinite(v.x) && Number.isFinite(v.z) && Math.abs(v.x!) <= 250_000 && Math.abs(v.z!) <= 250_000;
    return {
      version: 1,
      ...(v.city === "sz" || v.city === "hk" || v.city === "hz" ? { city: v.city } : {}),
      ...(isWorldRegion(v.region) ? { region: v.region } : {}),
      money: Math.max(0, Math.floor(v.money!)),
      shopTill: Math.max(0, Math.floor(v.shopTill!)),
      shopSales: Math.max(0, Math.floor(v.shopSales!)),
      ...(hasPosition ? { x: v.x!, z: v.z! } : {}),
      ...(hasPosition && Number.isFinite(v.y) && v.y! >= -10 && v.y! <= 800 ? { y: v.y! } : {}),
      ...(Number.isFinite(v.yaw) ? { yaw: v.yaw! } : {}),
      ...(Number.isFinite(v.timeOfDay) ? { timeOfDay: ((v.timeOfDay! % 24) + 24) % 24 } : {}),
      ...(Number.isFinite(v.gameDay) && v.gameDay! >= 1 ? { gameDay: Math.floor(v.gameDay!) } : {}),
      ...(v.petBonds && typeof v.petBonds === "object" ? { petBonds: cleanBonds(v.petBonds) } : {}),
      ...(v.npcMemories && typeof v.npcMemories === "object" ? { npcMemories: cleanNpcMemories(v.npcMemories) } : {}),
      ...(v.npcMemoriesByRegion && typeof v.npcMemoriesByRegion === "object" ? { npcMemoriesByRegion: cleanNpcMemoriesByRegion(v.npcMemoriesByRegion) } : {}),
      ...(Number.isFinite(v.jobProgressHours) ? { jobProgressHours: Math.max(0, Math.min(8, v.jobProgressHours!)) } : {}),
      ...(Number.isFinite(v.completedJobShifts) ? { completedJobShifts: Math.max(0, Math.floor(v.completedJobShifts!)) } : {}),
      ...(v.jobsByRegion && typeof v.jobsByRegion === "object" ? { jobsByRegion: cleanJobsByRegion(v.jobsByRegion) } : {}),
      ...(Number.isFinite(v.hunger) ? { hunger: Math.max(0, Math.min(100, v.hunger!)) } : {}),
      ...(Number.isFinite(v.energy) ? { energy: Math.max(0, Math.min(100, v.energy!)) } : {}),
      ...(Number.isFinite(v.mood) ? { mood: Math.max(0, Math.min(100, v.mood!)) } : {}),
      ...(Array.isArray(v.referrals) ? { referrals: [...new Set(v.referrals.filter((id): id is string => typeof id === "string"))].slice(0, 64) } : {}),
      ...(isDailyMissionSave(v.dailyMissions) ? { dailyMissions: v.dailyMissions } : {}),
      ...(v.homeRented === true ? { homeRented: true } : {}),
      ...(Array.isArray(v.furniture) ? { furniture: v.furniture.filter((id): id is string => typeof id === "string") } : {}),
      ...(v.homesByCity && typeof v.homesByCity === "object" ? { homesByCity: cleanHomesByCity(v.homesByCity) } : {}),
      ...(v.shopsByCity && typeof v.shopsByCity === "object" ? { shopsByCity: cleanShopsByCity(v.shopsByCity) } : {}),
      ...(v.homesByRegion && typeof v.homesByRegion === "object" ? { homesByRegion: cleanHomesByRegions(v.homesByRegion) } : {}),
      ...(v.shopsByRegion && typeof v.shopsByRegion === "object" ? { shopsByRegion: cleanShopsByRegions(v.shopsByRegion) } : {}),
      savedAt: Number.isFinite(v.savedAt) ? v.savedAt! : Date.now(),
    };
  } catch {
    return freshSave();
  }
}

function isDailyMissionSave(value: unknown): value is DailyMissionSave {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Partial<DailyMissionSave>;
  const valid = (items: unknown) => Array.isArray(items) && items.every((item) => item === "work" || item === "meal" || item === "scenic" || item === "chat");
  return typeof row.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.date) && valid(row.done) && valid(row.claimed);
}

export function hasWorld2Save(): boolean {
  try {
    return localStorage.getItem(SAVE_KEY) !== null || readLegacyWorld2Save() !== null;
  } catch {
    return false;
  }
}

function isWorldRegion(value: unknown): value is WorldRegionId {
  return value === "sz" || value === "hk" || value === "hz" || value === "gz" || value === "dg" ||
    value === "fs" || value === "zh" || value === "zs" || value === "jm" || value === "zq" || value === "mo";
}

export function saveWorld2Save(save: Omit<World2Save, "version" | "savedAt">): void {
  try {
    const serialized = JSON.stringify({ ...save, version: 1, savedAt: Date.now() } satisfies World2Save);
    localStorage.setItem(SAVE_KEY, serialized);
    const legacy = localStorage.getItem(LEGACY_SAVE_KEY);
    if (legacy) {
      const envelope: unknown = JSON.parse(legacy);
      if (envelope && typeof envelope === "object" && !Array.isArray(envelope)) {
        localStorage.setItem(LEGACY_SAVE_KEY, JSON.stringify({ ...envelope, [LEGACY_WORLD2_FIELD]: JSON.parse(serialized) }));
      }
    }
  } catch {
    // Private browsing or a full storage quota must not stop the game.
  }
}

function readLegacyWorld2Save(): string | null {
  try {
    const raw = localStorage.getItem(LEGACY_SAVE_KEY);
    if (!raw) return null;
    const envelope: unknown = JSON.parse(raw);
    if (!envelope || typeof envelope !== "object" || Array.isArray(envelope)) return null;
    const world2 = (envelope as Record<string, unknown>)[LEGACY_WORLD2_FIELD];
    return world2 && typeof world2 === "object" ? JSON.stringify(world2) : null;
  } catch {
    return null;
  }
}

function cleanBonds(value: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const id of ["shiba", "husky"]) {
    const bond = value[id];
    if (typeof bond === "number" && Number.isFinite(bond)) out[id] = Math.max(0, Math.min(100, Math.floor(bond)));
  }
  return out;
}

function cleanNpcMemories(value: NonNullable<World2Save["npcMemories"]>): NonNullable<World2Save["npcMemories"]> {
  const out: NonNullable<World2Save["npcMemories"]> = {};
  for (const [name, raw] of Object.entries(value).slice(0, 128)) {
    if (!raw || typeof raw !== "object") continue;
    const n = raw as NpcMemory;
    if (!Number.isFinite(n.rel)) continue;
    out[name.slice(0, 64)] = {
      rel: Math.max(-100, Math.min(100, n.rel)),
      talks: Math.max(0, Math.floor(Number(n.talks) || 0)), helps: Math.max(0, Math.floor(Number(n.helps) || 0)),
      gifts: Math.max(0, Math.floor(Number(n.gifts) || 0)), slights: Math.max(0, Math.floor(Number(n.slights) || 0)),
      mood: Math.max(-20, Math.min(20, Number(n.mood) || 0)), lastDay: Math.max(0, Math.floor(Number(n.lastDay) || 0)),
      lastTopic: String(n.lastTopic || "").slice(0, 80), note: String(n.note || "").slice(0, 240),
    };
  }
  return out;
}

function cleanHomesByCity(value: NonNullable<World2Save["homesByCity"]>): NonNullable<World2Save["homesByCity"]> {
  const out: NonNullable<World2Save["homesByCity"]> = {};
  for (const city of ["sz", "hk", "hz"] as const) {
    const home = value[city];
    if (!home || typeof home !== "object") continue;
    out[city] = {
      rented: home.rented === true,
      furniture: Array.isArray(home.furniture) ? home.furniture.filter((id): id is string => typeof id === "string").slice(0, 64) : [],
    };
  }
  return out;
}

function cleanShopsByCity(value: NonNullable<World2Save["shopsByCity"]>): NonNullable<World2Save["shopsByCity"]> {
  const out: NonNullable<World2Save["shopsByCity"]> = {};
  for (const city of ["sz", "hk", "hz"] as const) {
    const shop = value[city];
    if (!shop || typeof shop !== "object") continue;
    out[city] = {
      till: Math.max(0, Math.floor(Number(shop.till) || 0)),
      sales: Math.max(0, Math.floor(Number(shop.sales) || 0)),
    };
  }
  return out;
}

const WORLD_REGIONS: readonly WorldRegionId[] = ["sz", "hk", "hz", "gz", "dg", "fs", "zh", "zs", "jm", "zq", "mo"];

function cleanNpcMemoriesByRegion(value: NonNullable<World2Save["npcMemoriesByRegion"]>): NonNullable<World2Save["npcMemoriesByRegion"]> {
  const out: NonNullable<World2Save["npcMemoriesByRegion"]> = {};
  for (const region of WORLD_REGIONS) {
    const memories = value[region];
    if (memories && typeof memories === "object") out[region] = cleanNpcMemories(memories);
  }
  return out;
}

function cleanJobsByRegion(value: NonNullable<World2Save["jobsByRegion"]>): NonNullable<World2Save["jobsByRegion"]> {
  const out: NonNullable<World2Save["jobsByRegion"]> = {};
  for (const region of WORLD_REGIONS) {
    const job = value[region];
    if (!job || typeof job !== "object") continue;
    out[region] = {
      progressHours: Math.max(0, Math.min(8, Number(job.progressHours) || 0)),
      completedShifts: Math.max(0, Math.floor(Number(job.completedShifts) || 0)),
    };
  }
  return out;
}

function cleanHomesByRegions(value: NonNullable<World2Save["homesByRegion"]>): NonNullable<World2Save["homesByRegion"]> {
  const out: NonNullable<World2Save["homesByRegion"]> = {};
  for (const region of WORLD_REGIONS) {
    const home = value[region];
    if (!home || typeof home !== "object") continue;
    out[region] = {
      rented: home.rented === true,
      furniture: Array.isArray(home.furniture) ? home.furniture.filter((id): id is string => typeof id === "string").slice(0, 64) : [],
    };
  }
  return out;
}

function cleanShopsByRegions(value: NonNullable<World2Save["shopsByRegion"]>): NonNullable<World2Save["shopsByRegion"]> {
  const out: NonNullable<World2Save["shopsByRegion"]> = {};
  for (const region of WORLD_REGIONS) {
    const shop = value[region];
    if (!shop || typeof shop !== "object") continue;
    out[region] = {
      till: Math.max(0, Math.floor(Number(shop.till) || 0)),
      sales: Math.max(0, Math.floor(Number(shop.sales) || 0)),
    };
  }
  return out;
}
