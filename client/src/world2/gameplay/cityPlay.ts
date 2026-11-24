// 1.0 actions on a citywide place: a visit, a gig, a company day, a meal.
// Distant shifts pay the day rate at once. The Nanshan office shift stays
// on its own clock inside the rented floor.

import type { Needs } from "./needs";
import type { SliceLedger } from "./task";

export const GIG_PAY = 143;
export const GIG_ENERGY = 18;
export const MEAL_COST = 28;
export const METRO_HOP_FARE = 3;

export function playVisit(
  ledger: SliceLedger,
  needs: Needs,
  cost: number,
  mood: number,
): { ok: boolean; error?: string } {
  if (cost > 0 && !ledger.debit(cost)) return { ok: false, error: "钱不够" };
  needs.adjust(0, 0, mood);
  return { ok: true };
}

export function playGig(ledger: SliceLedger, needs: Needs): { ok: boolean; error?: string } {
  if (needs.energy < GIG_ENERGY) return { ok: false, error: "太累了，歇一下再接活" };
  needs.adjust(0, -GIG_ENERGY, 1);
  ledger.credit(GIG_PAY);
  return { ok: true };
}

export function playShift(
  ledger: SliceLedger,
  needs: Needs,
  pay: number,
  energy: number,
): { ok: boolean; error?: string } {
  if (needs.energy < energy) return { ok: false, error: "精力不够上这一班" };
  needs.adjust(0, -energy, -4);
  ledger.credit(pay);
  return { ok: true };
}

export function playMeal(
  ledger: SliceLedger,
  needs: Needs,
  hunger: number,
): { ok: boolean; error?: string } {
  if (!ledger.debit(MEAL_COST)) return { ok: false, error: "钱不够" };
  needs.adjust(hunger, 0, 6);
  return { ok: true };
}
