// Bay Area Life 2.0 — renderer: perf HUD (F3 toggle) + stats sampling.
//
// Mirrors the M0 prototype's `hud.ts` idea (Stage 0 audit §4.2): a resident,
// hidden-by-default overlay showing FPS / frame-time P95 / draw calls /
// triangles / JS heap / chunk-ledger numbers, plus a 5 s sampler that
// appends to localStorage so a run produces numbers without a server.
import { FRAME_BUDGET_120_MS, type FrameGapLog } from "./frameDiagnostics";
import type { ChunkStreamer } from "./streaming";

export interface PerfStats {
  fps: number;
  observedFps?: number;
  latestGap?: FrameGapLog;
  gpuP50Ms?: number;
  gpuP95Ms?: number;
  frameMsP50?: number;
  frameMsP95: number;
  frameMsP99?: number;
  onePercentLowFps?: number;
  longFrames33ms?: number;
  longFrames50ms?: number;
  frameIntervalMs?: number;
  frameWorkMs?: number;
  maxGapInWindowMs?: number;
  workAtMaxGapInWindowMs?: number;
  browserLongFrameSummary?: string;
  sceneTag?: string;
  drawCalls: number;
  triangles: number;
  /** performance.memory.usedJSHeapSize in MB, or null where unavailable (non-Chrome). */
  heapMB: number | null;
  geometryMB: number;
  unreferencedMB: number;
  chunksLoaded: number;
  chunksSimple: number;
  renderMs?: number;
  warmupMs?: number;
  warmupKind?: string;
  warmupTextures?: number;
  warmupMaterials?: number;
  warmupFailures?: number;
  sceneSyncMs?: number;
  cameraRayMs?: number;
  cameraUpdateMs?: number;
  sceneRoots?: { name: string; meshes: number; geometries: number; textures: number }[];
  renderWidth?: number;
  renderHeight?: number;
  phaseMs?: Record<string, number>;
  maxChunkStepMs?: number;
  maxChunkStepIndex?: number;
  debugPosition?: { x: number; z: number } | null;
  streamQueued?: number;
  streamTotal?: number;
  topGpuSummary?: string;
}

/** localStorage ring buffer for 5 s perf samples (max 200 entries). */
export const PERF_SAMPLES_KEY = "world2-perf-samples";
export const PERF_SAMPLES_MAX = 200;
export const PERF_SAMPLE_INTERVAL_MS = 5000;

export interface PerfHud {
  readonly visible: boolean;
  setVisible(v: boolean): void;
  toggleVisible(): boolean;
  sample(stats: PerfStats): void;
  dispose(): void;
}

function readSamples(): (PerfStats & { t: number })[] {
  try {
    const raw = localStorage.getItem(PERF_SAMPLES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as (PerfStats & { t: number })[]) : [];
  } catch {
    return [];
  }
}

/** Append one sample to the localStorage ring buffer (max 200, oldest dropped). */
export function recordPerfSample(stats: PerfStats): void {
  try {
    const samples = readSamples();
    samples.push({ ...stats, t: Date.now() });
    while (samples.length > PERF_SAMPLES_MAX) samples.shift();
    localStorage.setItem(PERF_SAMPLES_KEY, JSON.stringify(samples));
  } catch {
    // Storage full / private mode — the HUD still works, sampling just drops.
  }
}

/** Read back the stored samples (for the slice harness / soak-test analysis). */
export function readPerfSamples(): (PerfStats & { t: number })[] {
  return readSamples();
}

export function createPerfHud(getReport: () => unknown): PerfHud {
  const el = document.createElement("div");
  el.style.cssText = [
    "position:fixed",
    "top:8px",
    "left:8px",
    "z-index:9999",
    "font:clamp(9px,2.5vw,12px)/1.45 monospace",
    "color:#e8f0e8",
    "background:rgba(10,16,12,0.72)",
    "padding:8px 10px",
    "border-radius:6px",
    "pointer-events:auto",
    "white-space:pre-wrap",
    "overflow-wrap:anywhere",
    "box-sizing:border-box",
    "max-width:calc(100vw - 16px)",
    "max-height:46vh",
    "overflow:auto",
    "display:none",
  ].join(";");
  el.setAttribute("aria-label", "实时性能日志");
  const copy = document.createElement("button");
  copy.style.cssText = "background:#22362a;color:inherit;border:1px solid #769080;border-radius:4px;padding:4px 8px;font:inherit;cursor:pointer";
  copy.type = "button";
  copy.textContent = "复制性能日志";
  copy.onclick = async () => {
    const report = JSON.stringify(getReport(), null, 2);
    try {
      await navigator.clipboard.writeText(report);
      copy.textContent = "已复制";
    } catch {
      copy.textContent = "复制失败，请通过控制台获取";
    }
  };
  const details = document.createElement("pre");
  details.style.cssText = "margin:6px 0 0;font:inherit;white-space:inherit";
  details.textContent = "正在采样…";
  el.append(copy, details);
  document.body.appendChild(el);

  let visible = false;
  let lastWrite = 0;

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "F3") {
      e.preventDefault();
      toggleVisible();
    }
  };
  window.addEventListener("keydown", onKey);

  const toggleVisible = () => {
    visible = !visible;
    el.style.display = visible ? "block" : "none";
    if (visible) copy.textContent = "复制性能日志";
    return visible;
  };

  return {
    get visible() { return visible; },
    setVisible(v: boolean): void {
      visible = v;
      el.style.display = v ? "block" : "none";
    },
    toggleVisible,
    sample(stats: PerfStats): void {
      const now = performance.now();
      if (now - lastWrite >= PERF_SAMPLE_INTERVAL_MS) {
        lastWrite = now;
        const { latestGap: _recentGap, ...summary } = stats;
        recordPerfSample(summary);
      }
      if (!visible) return;
      const heap = stats.heapMB === null ? "n/a" : `${stats.heapMB.toFixed(1)} MB`;
      const phaseLine = stats.phaseMs
        ? Object.entries(stats.phaseMs).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, ms]) => `${name} ${ms.toFixed(1)}`).join(" · ")
        : "n/a";
      const p50Txt = stats.frameMsP50 !== undefined ? `P50 ${stats.frameMsP50.toFixed(1)} ` : "";
      const p99Txt = stats.frameMsP99 !== undefined ? ` P99 ${stats.frameMsP99.toFixed(1)}` : "";
      const lowTxt = stats.onePercentLowFps !== undefined ? `  1%low ${stats.onePercentLowFps.toFixed(0)}` : "";
      const spikeTxt = stats.longFrames33ms !== undefined
        ? `\nrecent ${stats.longFrames33ms} frames >33ms  ≥50ms:${stats.longFrames50ms ?? 0}  scene:${stats.sceneTag ?? "street"}`
        : "";
      const frameWorkTxt = stats.frameIntervalMs !== undefined && stats.frameWorkMs !== undefined
        ? ` · latest RAF ${stats.frameIntervalMs.toFixed(1)} / app ${stats.frameWorkMs.toFixed(1)} ms` +
          (stats.maxGapInWindowMs !== undefined && stats.workAtMaxGapInWindowMs !== undefined
            ? ` · worst/250ms ${stats.maxGapInWindowMs.toFixed(1)} / ${stats.workAtMaxGapInWindowMs.toFixed(1)}`
            : "")
        : "";
      const gap = stats.latestGap;
      const gapDetails = gap ? Object.entries(gap.phases).sort((a, b) => b[1] - a[1]).slice(0, 3)
        .map(([name, ms]) => `${name} ${ms.toFixed(1)}`).join(" · ") : "";
      const assetDetails = gap?.assets.slice(0, 4).map((item) =>
        `${item.label}${item.width && item.height ? ` ${item.width}×${item.height}` : ""} ${(item.end - item.start).toFixed(1)} ms`).join(" · ");
      details.textContent =
        `实测 ${(stats.observedFps ?? stats.fps).toFixed(1)} FPS · 120 FPS 帧预算 ${FRAME_BUDGET_120_MS.toFixed(2)} ms\n` +
        (gap ? `最近超预算帧 ${gap.intervalMs.toFixed(1)} ms · 上一帧游戏回调 ${gap.appMs.toFixed(1)} ms · 未归因 ${gap.unaccountedMs.toFixed(1)} ms\n${gapDetails}\n` : "") +
        (assetDetails ? `帧间资源准备 ${assetDetails}\n` : "") +
        `GPU 执行 ${stats.gpuP50Ms === undefined ? "暂无计时" : `P50 ${stats.gpuP50Ms.toFixed(1)} / P95 ${stats.gpuP95Ms?.toFixed(1)} ms`}\n` +
        `稳定段 ${stats.fps.toFixed(0)} FPS${lowTxt}  frame ${p50Txt}P95 ${stats.frameMsP95.toFixed(1)}${p99Txt} ms${frameWorkTxt}${spikeTxt}\n` +
        `draw calls ${stats.drawCalls}  triangles ${(stats.triangles / 1000).toFixed(0)}k\n` +
        `render buffer ${stats.renderWidth ?? "?"} × ${stats.renderHeight ?? "?"}\n` +
        `渲染提交 (CPU) ${stats.renderMs?.toFixed(1) ?? "n/a"} ms · 最近资源准备 ${stats.warmupMs?.toFixed(1) ?? "n/a"} ms (${stats.warmupTextures ?? 0} tex/${stats.warmupMaterials ?? 0} mats, ${stats.warmupFailures ?? 0} errors)\n` +
        `scene sync ${stats.sceneSyncMs?.toFixed(1) ?? "n/a"} ms · camera ray ${stats.cameraRayMs?.toFixed(1) ?? "n/a"} · camera ${stats.cameraUpdateMs?.toFixed(1) ?? "n/a"} ms\n` +
        `updates ${phaseLine} ms\n` +
        `JS heap ${heap}\n` +
        (stats.browserLongFrameSummary ? `${stats.browserLongFrameSummary}\n` : "") +
        `chunk geometry ${stats.geometryMB.toFixed(2)} MB  unreferenced ${stats.unreferencedMB.toFixed(2)} MB\n` +
        `chunks full ${stats.chunksLoaded}  simple ${stats.chunksSimple}` +
        (stats.streamQueued !== undefined ? `  queued ${stats.streamQueued}/${stats.streamTotal ?? "?"}` : "") +
        (stats.debugPosition ? `\nplayer x ${stats.debugPosition.x.toFixed(0)}  z ${stats.debugPosition.z.toFixed(0)}` : "") +
        (stats.maxChunkStepMs !== undefined ? `\nchunk build max ${stats.maxChunkStepMs.toFixed(1)} ms · step ${stats.maxChunkStepIndex ?? "?"}` : "") +
        (stats.topGpuSummary ? `\n${stats.topGpuSummary}` : "");
    },
    dispose(): void {
      window.removeEventListener("keydown", onKey);
      el.remove();
    },
  };
}

/** Convenience: merge scene stats with streamer stats into one PerfStats. */
export function mergeChunkStats(
  base: PerfStats,
  streamer: ChunkStreamer,
): PerfStats {
  const s = streamer.stats();
  const l = streamer.ledgerStats();
  return {
    ...base,
    geometryMB: l.geometryMB,
    unreferencedMB: l.unreferencedMB,
    chunksLoaded: s.loaded,
    chunksSimple: s.simple,
  };
}
