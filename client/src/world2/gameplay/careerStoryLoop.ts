/**
 * Bay Area Life 2.0 Core Career & Story Progression Loop (`#world2`):
 *
 * Ties all existing sandbox activities (work/gigs, metro transit, L4 driving,
 * home interior design, and civic honor) into a rewarding 5-chapter progression arc
 * with instant monetary rewards & persistent milestone tracking — WITHOUT removing
 * any existing sandbox freedom or menu entries.
 */

export interface CareerMilestoneView {
  id: string;
  icon: string;
  title: string;
  desc: string;
  rewardYuan: number;
  progressText: string;
  guideKind: "office" | "metro" | "drive" | "home" | "civic";
}

export interface CareerChapterState {
  completedIds: string[];
  completedCount: number;
  totalCount: number;
  currentMilestone: CareerMilestoneView | null;
}

export interface CareerProgressInput {
  money: number;
  ridesCount: number;
  autopilotMeters: number;
  homeRented: boolean;
  furnitureCount: number;
  civicHonor: number;
}

interface MilestoneDef {
  id: string;
  icon: string;
  title: string;
  desc: string;
  rewardYuan: number;
  guideKind: CareerMilestoneView["guideKind"];
  isDone: (p: CareerProgressInput) => boolean;
  progress: (p: CareerProgressInput) => string;
}

const STORAGE_KEY = "world2:career-chapters:v1";

const MILESTONES: readonly MilestoneDef[] = [
  {
    id: "ch1_first_income",
    icon: "💼",
    title: "初入湾区 · 第一桶金",
    desc: "打卡上班、接零工或探索街区，让存款达到 ¥350",
    rewardYuan: 200,
    guideKind: "office",
    isDone: (p) => p.money >= 350,
    progress: (p) => `存款 ¥${Math.min(350, Math.round(p.money))}/350`,
  },
  {
    id: "ch2_metro_pass",
    icon: "🚇",
    title: "轨道通勤 · 湾区通票",
    desc: "体验一次大湾区地铁或跨城公共交通出行",
    rewardYuan: 260,
    guideKind: "metro",
    isDone: (p) => p.ridesCount >= 1,
    progress: (p) => `乘车 ${Math.min(1, p.ridesCount)}/1 次`,
  },
  {
    id: "ch3_l4_cruise",
    icon: "🤖",
    title: "智驾巡城 · 科技园车主",
    desc: "开启 L4 自动驾驶沿真实道路巡航 150 米",
    rewardYuan: 380,
    guideKind: "drive",
    isDone: (p) => p.autopilotMeters >= 150,
    progress: (p) => `智驾 ${Math.min(150, Math.round(p.autopilotMeters))}/150 米`,
  },
  {
    id: "ch4_dream_home",
    icon: "🛋️",
    title: "安家湾区 · 精致小窝",
    desc: "租下公寓并添置至少 1 件室内设计家具",
    rewardYuan: 500,
    guideKind: "home",
    isDone: (p) => p.homeRented && p.furnitureCount >= 1,
    progress: (p) => (p.homeRented ? `家具 ${Math.min(1, p.furnitureCount)}/1 件` : "待租房"),
  },
  {
    id: "ch5_civic_legend",
    icon: "🌟",
    title: "湾区传奇 · 模范市民",
    desc: "市民信誉 ≥ 35 且资产突破 ¥1,500，成就湾区人生",
    rewardYuan: 888,
    guideKind: "civic",
    isDone: (p) => p.civicHonor >= 35 && p.money >= 1500,
    progress: (p) => `信誉 ${Math.round(p.civicHonor)}/35 · ¥${Math.round(p.money)}/1500`,
  },
];

export interface CareerStoryLoop {
  evaluate(input: CareerProgressInput): {
    state: CareerChapterState;
    newlyCompleted: Array<{ id: string; title: string; rewardYuan: number }>;
  };
  snapshot(input: CareerProgressInput): CareerChapterState;
  reset(): void;
}

export function createCareerStoryLoop(): CareerStoryLoop {
  const completed = new Set<string>();
  if (typeof localStorage !== "undefined") {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const id of parsed) if (typeof id === "string") completed.add(id);
        }
      }
    } catch {
      // ignore storage errors
    }
  }

  const persist = () => {
    if (typeof localStorage === "undefined") return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...completed]));
    } catch {
      // ignore
    }
  };

  const buildState = (input: CareerProgressInput): CareerChapterState => {
    const nextDef = MILESTONES.find((m) => !completed.has(m.id)) ?? null;
    return {
      completedIds: [...completed],
      completedCount: completed.size,
      totalCount: MILESTONES.length,
      currentMilestone: nextDef
        ? {
            id: nextDef.id,
            icon: nextDef.icon,
            title: nextDef.title,
            desc: nextDef.desc,
            rewardYuan: nextDef.rewardYuan,
            progressText: nextDef.progress(input),
            guideKind: nextDef.guideKind,
          }
        : null,
    };
  };

  return {
    evaluate(input) {
      const newlyCompleted: Array<{ id: string; title: string; rewardYuan: number }> = [];
      for (const m of MILESTONES) {
        if (!completed.has(m.id) && m.isDone(input)) {
          completed.add(m.id);
          newlyCompleted.push({ id: m.id, title: m.title, rewardYuan: m.rewardYuan });
        }
      }
      if (newlyCompleted.length > 0) persist();
      return { state: buildState(input), newlyCompleted };
    },
    snapshot(input) {
      return buildState(input);
    },
    reset() {
      completed.clear();
      persist();
    },
  };
}
