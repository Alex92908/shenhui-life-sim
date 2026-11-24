import type { SliceLedger } from "./task";

export const OFFICE_SHIFT_HOURS = 8;
export const OFFICE_SHIFT_PAY = 480;
const REAL_SECONDS_PER_GAME_HOUR = 180;

export interface OfficeJob {
  readonly title: string;
  readonly working: boolean;
  readonly progressHours: number;
  readonly completedShifts: number;
  toggle(): void;
  pause(): void;
  update(realSeconds: number, atOffice: boolean): { completed: boolean; pay: number };
  snapshot(): { progressHours: number; completedShifts: number };
}

export interface OfficeJobOpts {
  progressHours?: number;
  completedShifts?: number;
  /** Server owns the pay and the durable shift count when provided. */
  onShiftComplete?: () => Promise<{ ok: boolean; balance?: number; completedShifts?: number; error?: string }>;
}

export function createOfficeJob(
  ledger: SliceLedger,
  saved: OfficeJobOpts = {},
): OfficeJob {
  let progressHours = Number.isFinite(saved.progressHours)
    ? Math.max(0, Math.min(OFFICE_SHIFT_HOURS, saved.progressHours!)) : 0;
  let completedShifts = Number.isFinite(saved.completedShifts)
    ? Math.max(0, Math.floor(saved.completedShifts!)) : 0;
  let working = false;
  let payoutPending = false;
  let payoutInFlight = false;
  const settleShift = () => {
    if (!payoutPending || payoutInFlight || !saved.onShiftComplete) return;
    payoutInFlight = true;
    void saved.onShiftComplete().then((result) => {
      if (!result.ok) return;
      if (Number.isFinite(result.balance)) ledger.setMoney?.(result.balance!);
      if (Number.isFinite(result.completedShifts)) completedShifts = Math.max(completedShifts, result.completedShifts!);
      else completedShifts++;
      progressHours = 0;
      payoutPending = false;
    }).catch((error: unknown) => console.warn("[world2] 工资结算暂未完成", error)).finally(() => {
      payoutInFlight = false;
    });
  };
  return {
    title: "南山科技园行政专员",
    get working() { return working; },
    get progressHours() { return progressHours; },
    get completedShifts() { return completedShifts; },
    toggle() {
      if (payoutPending) { settleShift(); return; }
      if (progressHours >= OFFICE_SHIFT_HOURS && saved.onShiftComplete) {
        payoutPending = true;
        settleShift();
        return;
      }
      if (progressHours >= OFFICE_SHIFT_HOURS) progressHours = 0;
      working = !working;
    },
    pause() { working = false; },
    update(realSeconds, atOffice) {
      if (!working || !atOffice || realSeconds <= 0) return { completed: false, pay: 0 };
      progressHours = Math.min(OFFICE_SHIFT_HOURS, progressHours + realSeconds / REAL_SECONDS_PER_GAME_HOUR);
      if (progressHours < OFFICE_SHIFT_HOURS) return { completed: false, pay: 0 };
      working = false;
      progressHours = OFFICE_SHIFT_HOURS;
      if (saved.onShiftComplete) {
        payoutPending = true;
        settleShift();
        return { completed: true, pay: 0 };
      }
      completedShifts++;
      ledger.credit(OFFICE_SHIFT_PAY);
      return { completed: true, pay: OFFICE_SHIFT_PAY };
    },
    snapshot() { return { progressHours, completedShifts }; },
  };
}
