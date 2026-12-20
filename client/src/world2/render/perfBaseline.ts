/**
 * M01 Performance Baseline & Percentile Profiler for Bay Area Life 2.0 (#world2).
 *
 * Uses a zero-allocation Float32Array ring buffer (last 300 frames) to compute:
 * - P50 / P95 / P99 frame time (ms)
 * - 1% Low FPS & average FPS
 * - Long-frame spike counts in the rolling sample window (over 33.3ms, at least 50ms)
 * - Peak JS Heap MB & scene tag snapshot
 */

export interface PerfBaselineSummary {
  sampleCount: number;
  avgFps: number;
  onePercentLowFps: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  longFrames33ms: number;
  longFrames50ms: number;
  peakHeapMB: number | null;
  sceneTag: string;
}

export interface PerfBaselineTracker {
  recordFrame(frameMs: number, sceneTag?: string, heapMB?: number | null): void;
  summary(): PerfBaselineSummary;
  reset(): void;
}

export function createPerfBaselineTracker(windowSize = 300): PerfBaselineTracker {
  const ring = new Float32Array(windowSize);
  const scratch = new Float32Array(windowSize);
  let cursor = 0;
  let count = 0;
  let totalFrames = 0;
  let peakHeapMB: number | null = null;
  let currentTag = "street";

  return {
    recordFrame(frameMs: number, sceneTag?: string, heapMB?: number | null): void {
      if (heapMB !== undefined && heapMB !== null && Number.isFinite(heapMB)) {
        peakHeapMB = peakHeapMB === null ? heapMB : Math.max(peakHeapMB, heapMB);
      }
      if (!Number.isFinite(frameMs) || frameMs <= 0) return;
      // The game loop resets the clock after a hidden tab resumes. Preserve
      // all measured visible gaps, including expensive cold-load stalls.
      ring[cursor] = frameMs;
      cursor = (cursor + 1) % windowSize;
      if (count < windowSize) count++;
      totalFrames++;
      if (sceneTag) currentTag = sceneTag;
    },
    summary(): PerfBaselineSummary {
      if (count === 0) {
        return {
          sampleCount: 0,
          avgFps: 0,
          onePercentLowFps: 0,
          p50Ms: 0,
          p95Ms: 0,
          p99Ms: 0,
          maxMs: 0,
          longFrames33ms: 0,
          longFrames50ms: 0,
          peakHeapMB,
          sceneTag: currentTag,
        };
      }
      let sum = 0;
      let longFrames33ms = 0;
      let longFrames50ms = 0;
      for (let i = 0; i < count; i++) {
        const v = ring[i]!;
        scratch[i] = v;
        sum += v;
        if (v > 33.33) longFrames33ms++;
        if (v >= 50) longFrames50ms++;
      }
      const view = scratch.subarray(0, count);
      view.sort();
      const at = (q: number) => view[Math.min(count - 1, Math.max(0, Math.floor((count - 1) * q)))]!;
      const p50Ms = at(0.5);
      const p95Ms = at(0.95);
      const p99Ms = at(0.99);
      const maxMs = view[count - 1]!;
      const avgMs = sum / count;
      return {
        sampleCount: totalFrames,
        avgFps: avgMs > 0 ? 1000 / avgMs : 0,
        onePercentLowFps: p99Ms > 0 ? 1000 / p99Ms : 0,
        p50Ms,
        p95Ms,
        p99Ms,
        maxMs,
        longFrames33ms,
        longFrames50ms,
        peakHeapMB,
        sceneTag: currentTag,
      };
    },
    reset(): void {
      cursor = 0;
      count = 0;
      totalFrames = 0;
      peakHeapMB = null;
    },
  };
}
