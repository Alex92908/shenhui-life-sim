export const FRAME_BUDGET_120_MS = 1000 / 120;

export interface TimedGpuSample {
  rafAt: number;
  ms: number;
}

export interface AssetWarmupLog {
  kind: string;
  label: string;
  start: number;
  end: number;
  priority?: boolean | "street" | "ground";
  width?: number;
  height?: number;
  programsAdded: number;
}

export interface FrameWork {
  rafAt: number;
  start: number;
  end: number;
  phases: Record<string, number>;
}

export interface FrameGapLog {
  at: number;
  intervalMs: number;
  callbackSpacingMs: number;
  assetMs: number;
  appMs: number;
  unaccountedMs: number;
  phases: Record<string, number>;
  assets: AssetWarmupLog[];
}

export function describeFrameGap(previous: FrameWork, rafAt: number, frameStart: number, recentAssets: readonly AssetWarmupLog[]): FrameGapLog {
  // The interval leading into this callback includes the previous callback,
  // followed by any idle work. Timing the new callback cannot explain it.
  const assets = recentAssets.filter(({ start, end }) => start < frameStart && end > previous.end);
  const appMs = previous.end - previous.start;
  const assetMs = assets.reduce((total, { start, end }) => total + Math.min(end, frameStart) - Math.max(start, previous.end), 0);
  const intervalMs = rafAt - previous.rafAt;
  const callbackSpacingMs = frameStart - previous.start;
  return {
    at: rafAt, intervalMs, callbackSpacingMs, appMs, assetMs,
    unaccountedMs: Math.max(0, callbackSpacingMs - appMs - assetMs),
    phases: previous.phases, assets,
  };
}
