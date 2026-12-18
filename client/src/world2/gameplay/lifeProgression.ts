/**
 * Bay Area Life 2.0 (#world2) — Long-Term Life Progression Engine
 *
 * Covers:
 * 1. GBA Universities & School Campus Track (enroll, attend lectures, earn degrees, salary boost)
 * 2. Relationships, Romance & Marriage Track (4 GBA companions, dates, gifts, marriage)
 * 3. Startup Businesses & Real-Estate Portfolio (invest, upgrade, collect daily dividends/rent)
 * 4. GBA Life Milestones (auto-tracked achievements with cash rewards)
 */

export interface CampusCourse {
  id: string;
  school: string;
  city: string;
  title: string;
  tuition: number;
  creditsGain: number;
  salaryBoostPct: number;
}

export interface CompanionSpec {
  id: string;
  name: string;
  city: string;
  role: string;
  favoriteSpot: string;
  avatar: string;
}

export interface BusinessVenture {
  id: string;
  name: string;
  city: string;
  kind: "business" | "realestate";
  cost: number;
  dailyYield: number;
  icon: string;
}

export interface LifeMilestone {
  id: string;
  title: string;
  reward: number;
  check: (s: LifeProgressionState) => boolean;
}

export interface LifeProgressionState {
  credits: number;
  degree: "高中" | "本科" | "硕士" | "博士";
  enrolledSchool: string;
  completedCourses: string[];
  affinity: Record<string, number>;
  partnerId: string | null;
  marriedId: string | null;
  ownedVentures: Record<string, number>; // ventureId -> level (1..3)
  claimedMilestones: string[];
  totalDividendsEarned: number;
}

export const GBA_CAMPUS_COURSES: readonly CampusCourse[] = [
  { id: "szu_ai", school: "深圳大学 · 粤海校区", city: "深圳", title: "人工智能与机器人系统", tuition: 120, creditsGain: 18, salaryBoostPct: 12 },
  { id: "hku_fin", school: "香港大学 · 薄扶林校区", city: "香港", title: "跨境金融与财富管理", tuition: 180, creditsGain: 22, salaryBoostPct: 16 },
  { id: "sysu_arch", school: "中山大学 · 康乐园", city: "广州", title: "岭南建筑与城市规划", tuition: 110, creditsGain: 16, salaryBoostPct: 10 },
  { id: "um_tour", school: "澳门大学 · 横琴校区", city: "澳门", title: "国际文旅与会展管理", tuition: 140, creditsGain: 18, salaryBoostPct: 12 },
  { id: "gba_ev", school: "大湾区新能源技师学院", city: "东莞", title: "智能网联汽车与无人机", tuition: 90, creditsGain: 14, salaryBoostPct: 9 },
];

export const GBA_COMPANIONS: readonly CompanionSpec[] = [
  { id: "lin_zhixia", name: "林知夏", city: "深圳 · 南山", role: "AI 架构师", favoriteSpot: "深圳湾公园日落", avatar: "👩‍💻" },
  { id: "chen_jiaxin", name: "陈嘉欣", city: "香港 · 中环", role: "投行分析师", favoriteSpot: "复古冰室丝袜奶茶", avatar: "👩‍💼" },
  { id: "zhou_mingxuan", name: "周明轩", city: "广州 · 西关", role: "非遗古建设计师", favoriteSpot: "西关早茶楼一盅两件", avatar: "🧑‍🎨" },
  { id: "he_siyu", name: "何思语", city: "澳门 · 路氹", role: "国际艺术策展人", favoriteSpot: "大三巴与海滨夜景", avatar: "👩‍🎤" },
];

export const GBA_VENTURES: readonly BusinessVenture[] = [
  { id: "biz_bingsutt", name: "香港复古丝袜奶茶冰室", city: "香港", kind: "business", cost: 1800, dailyYield: 420, icon: "🧋" },
  { id: "biz_dimsum", name: "广州西关满洲窗茶楼", city: "广州", kind: "business", cost: 2600, dailyYield: 640, icon: "🥟" },
  { id: "biz_ai_studio", name: "南山 AI 独立开发工作室", city: "深圳", kind: "business", cost: 4200, dailyYield: 1050, icon: "🚀" },
  { id: "biz_macau_hotel", name: "澳门路氹海景精品酒廊", city: "澳门", kind: "business", cost: 6800, dailyYield: 1680, icon: "🏨" },
  { id: "prop_nanshan_apt", name: "南山科技园海景精装公寓", city: "深圳", kind: "realestate", cost: 3500, dailyYield: 520, icon: "🏢" },
  { id: "prop_qianhai_villa", name: "前海湾泳池独栋写实别墅", city: "深圳", kind: "realestate", cost: 8500, dailyYield: 1380, icon: "🏡" },
  { id: "prop_peak_mansion", name: "香港太平山顶维港景豪宅", city: "香港", kind: "realestate", cost: 15000, dailyYield: 2600, icon: "🏰" },
];

export const GBA_MILESTONES: readonly LifeMilestone[] = [
  { id: "ms_student", title: "🎓 重返校园（完成首门湾区大学课程）", reward: 300, check: (s) => s.completedCourses.length >= 1 },
  { id: "ms_bachelor", title: "📜 湾区学士毕业（累计 40 学分）", reward: 800, check: (s) => s.credits >= 40 },
  { id: "ms_master", title: "🎓 湾区硕士学位（累计 80 学分）", reward: 1500, check: (s) => s.credits >= 80 },
  { id: "ms_love", title: "💕 双向奔赴（确定恋爱关系）", reward: 600, check: (s) => Boolean(s.partnerId) },
  { id: "ms_married", title: "💍 湾区成家（举办婚礼领证）", reward: 2000, check: (s) => Boolean(s.marriedId) },
  { id: "ms_boss", title: "🚀 创业老板（拥有首家湾区实体店/公司）", reward: 1000, check: (s) => Object.keys(s.ownedVentures).some((k) => k.startsWith("biz_")) },
  { id: "ms_homeowner", title: "🏡 湾区置业（购入首套湾区房产）", reward: 1800, check: (s) => Object.keys(s.ownedVentures).some((k) => k.startsWith("prop_")) },
];

const STORAGE_KEY = "world2_life_progression_v1";

export function defaultLifeProgression(): LifeProgressionState {
  return {
    credits: 0,
    degree: "高中",
    enrolledSchool: "深圳大学 · 粤海校区",
    completedCourses: [],
    affinity: {
      lin_zhixia: 20,
      chen_jiaxin: 15,
      zhou_mingxuan: 15,
      he_siyu: 10,
    },
    partnerId: null,
    marriedId: null,
    ownedVentures: {},
    claimedMilestones: [],
    totalDividendsEarned: 0,
  };
}

export function loadLifeProgression(): LifeProgressionState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultLifeProgression();
    const parsed = JSON.parse(raw) as Partial<LifeProgressionState>;
    const base = defaultLifeProgression();
    return {
      ...base,
      ...parsed,
      affinity: { ...base.affinity, ...(parsed.affinity ?? {}) },
      ownedVentures: { ...(parsed.ownedVentures ?? {}) },
      completedCourses: Array.isArray(parsed.completedCourses) ? parsed.completedCourses : [],
      claimedMilestones: Array.isArray(parsed.claimedMilestones) ? parsed.claimedMilestones : [],
    };
  } catch {
    return defaultLifeProgression();
  }
}

export function saveLifeProgression(state: LifeProgressionState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore storage quota */
  }
}

export function computeDegree(credits: number): LifeProgressionState["degree"] {
  if (credits >= 120) return "博士";
  if (credits >= 80) return "硕士";
  if (credits >= 40) return "本科";
  return "高中";
}

export function computeDailyYield(state: LifeProgressionState): number {
  let total = 0;
  for (const v of GBA_VENTURES) {
    const lvl = state.ownedVentures[v.id] ?? 0;
    if (lvl > 0) total += Math.round(v.dailyYield * (1 + (lvl - 1) * 0.55));
  }
  return total;
}

export function claimReadyMilestones(state: LifeProgressionState): { next: LifeProgressionState; bonusYuan: number; unlockedTitles: string[] } {
  let bonusYuan = 0;
  const unlockedTitles: string[] = [];
  const claimed = new Set(state.claimedMilestones);
  for (const ms of GBA_MILESTONES) {
    if (!claimed.has(ms.id) && ms.check(state)) {
      claimed.add(ms.id);
      bonusYuan += ms.reward;
      unlockedTitles.push(ms.title);
    }
  }
  if (unlockedTitles.length === 0) return { next: state, bonusYuan: 0, unlockedTitles };
  const next: LifeProgressionState = { ...state, claimedMilestones: [...claimed] };
  saveLifeProgression(next);
  return { next, bonusYuan, unlockedTitles };
}
