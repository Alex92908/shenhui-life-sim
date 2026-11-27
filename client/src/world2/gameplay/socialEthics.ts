/**
 * Social Ethics, Civic Reputation & Street Common-Sense Engine (`#world2`):
 *
 * Inspired by RDR2's Honor System & GTA 6's Living World Philosophy:
 *   - Every street action on `WorldEventBus` has a coherent civic & ethical consequence.
 *   - Persists Civic Honor (-100..+100) across sessions with 5 clear social reputation tiers.
 *   - Evaluates common-sense contextual rules (honking yields pedestrians, brandishing guns
 *     triggers civic penalties, peaceful transit/work/greetings build reputation).
 */
import type { WorldEvent } from "./worldEventBus";

export type CivicTierId = "exemplar" | "citizen" | "neutral" | "troublemaker" | "outlaw";

export interface CivicReputationState {
  score: number; // -100 .. +100
  tierId: CivicTierId;
  tierLabel: string;
  lastReason: string;
}

const STORAGE_KEY = "world2:civic-honor:v1";

export function tierForScore(score: number): { id: CivicTierId; label: string } {
  if (score >= 55) return { id: "exemplar", label: "🌟 湾区模范市民" };
  if (score >= 15) return { id: "citizen", label: "🌿 守法好公民" };
  if (score > -20) return { id: "neutral", label: "🧭 自由市民" };
  if (score > -60) return { id: "troublemaker", label: "⚠️ 街区麻烦制造者" };
  return { id: "outlaw", label: "🚨 湾区头号通缉犯" };
}

export interface SocialEthicsEngine {
  snapshot(): CivicReputationState;
  /** Apply a world event and return an optional tier-change or ethics toast. */
  onWorldEvent(ev: WorldEvent): { delta: number; tierChanged: boolean; notice: string | null };
  /** Reward positive civic actions (helping, greeting, honest work, obeying transit). */
  recordGoodDeed(points: number, reason: string): { delta: number; tierChanged: boolean; notice: string | null };
  reset(): void;
}

export function createSocialEthicsEngine(): SocialEthicsEngine {
  let score = 20; // Start as a law-abiding citizen
  let lastReason = "初入大湾区，遵纪守法";

  if (typeof localStorage !== "undefined") {
    try {
      const saved = Number(localStorage.getItem(STORAGE_KEY));
      if (Number.isFinite(saved)) score = Math.max(-100, Math.min(100, saved));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }

  const persist = () => {
    if (typeof localStorage === "undefined") return;
    try {
      localStorage.setItem(STORAGE_KEY, String(Math.round(score)));
    } catch {
      // Ignore storage errors
    }
  };

  const applyDelta = (delta: number, reason: string) => {
    const prevTier = tierForScore(score).id;
    score = Math.max(-100, Math.min(100, score + delta));
    lastReason = reason;
    persist();
    const nextTier = tierForScore(score);
    const tierChanged = nextTier.id !== prevTier;
    const notice = tierChanged
      ? `⚖️ 市民信誉变动：${nextTier.label}（${reason}）`
      : null;
    return { delta, tierChanged, notice };
  };

  return {
    snapshot() {
      const t = tierForScore(score);
      return { score: Math.round(score), tierId: t.id, tierLabel: t.label, lastReason };
    },
    onWorldEvent(ev) {
      switch (ev.type) {
        case "aim_threat":
          return applyDelta(-4, "街头持枪威胁路人");
        case "gunshot":
          return applyDelta(-6, "公共街区鸣枪扰民");
        case "melee_hit":
          return applyDelta(-3, "街头肢体冲突");
        case "vehicle_damage":
          return applyDelta(-5, "恶意毁坏车辆");
        case "explosion":
          return applyDelta(-15, "制造街头爆炸");
        case "police_resist":
          return applyDelta(-12, "暴力抗法");
        case "vehicle_honk":
        case "construction_noise":
        default:
          // Honking & municipal construction are ambient/warning events, not a crime
          return { delta: 0, tierChanged: false, notice: null };
      }
    },
    recordGoodDeed(points, reason) {
      return applyDelta(Math.max(1, Math.abs(points)), reason);
    },
    reset() {
      score = 20;
      lastReason = "信誉已重置";
      persist();
    },
  };
}
