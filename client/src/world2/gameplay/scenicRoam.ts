/* 山水景观漫游 (landscape roam) — world2 viewpoint tour + free-roam discovery.
 *
 * GAP IT CLOSES (verified 2026-11-29, base ab3309b):
 * - `client/src/scenic.ts` SCENIC_MOMENTS are 2D-map-only cinematics: they trigger
 *   from App.tsx:4553 (location action list) and App.tsx:7138/7156 (a "观景" button
 *   after arriving at a 2D-map location) via momentsAt()/startScenic(). Nothing in
 *   world2 ever calls them — grep finds zero `momentsAt`/`ScenicMoment` callers
 *   under client/src/world2/.
 * - world2 "scenery" today is the ticketed-attractions modal (ScenicPlayModal,
 *   opened from World2App.tsx:6777 onCityAction / :9152 🎡 button): rides, queues
 *   and a kinematic hiking path inside scenicAttractions.ts — you buy a ticket and
 *   ride, you never walk a scenic route or stumble on a viewpoint while roaming.
 * - `gba11ScenicCatalog.ts` ALL_GBA_SCENIC_SPOTS has no world coordinates at all,
 *   so it cannot place a viewpoint on the 3D map.
 *
 * THIS MODULE (pure logic, no three.js, no timers, no scene.traverse — call it
 * from World2App's existing 520 ms guide interval, World2App.tsx:2008, next to
 * routeProgress()):
 * - (a) Guided viewpoint tour: one ordered route per region (sz / hz / hk),
 *   derived from SCENIC_MOMENTS + the real mountain/water sites already rendered
 *   by realMountainTerrain.ts / scenicAttractions.ts. The host drives the leg
 *   with its existing waypoint + planSmartExplorationRoute ("walk") flow — this
 *   module only says which viewpoint is next and detects arrival.
 * - (b) Free-roam discovery: the same viewpoints fire a one-time arrival event
 *   whenever the player walks into one, tour or no tour.
 * - (c) SCENIC_ROAM_VIEWPOINTS: the canonical viewpoint list for the photo
 *   agent (same item shape it consumes: id/name/nameEn?/x/z/y?/radius/momentId?).
 * - (d) Best-time tie-in: each viewpoint with a moment reuses inBest() from
 *   scenic.ts; arrival in the best window earns the same mood bonus the 2D
 *   scenic action pays (App.tsx:4553: +20 in-best, +12 otherwise).
 *
 * COORDINATES: shared GBA ENU metres, same frame as scenicAttractions.ts:17-19
 * (GBA_ORIGIN lat 22.54875, lon 113.9515; M_PER_DEG 111320). Mountain summits
 * reuse the exact GPS anchors already in scenicAttractions.ts (Wutong
 * 22.5762,114.2138; Lianhua 22.5535,114.0585; Shenzhen Bay pier 22.5210,113.9510);
 * the rest are the real-world lat/lon of the named place, converted with the
 * same latLonToEnu formula. `y` is left unset: fill it at runtime from
 * groundHeightAt(x, z) if a height is needed — terrain height is not a constant.
 */
import { SCENIC_MOMENTS, inBest, type ScenicMoment } from "../../scenic";

export type ScenicRoamCity = "sz" | "hz" | "hk";

/** The viewpoint shape the photo agent consumes (plus `city` for region tours). */
export interface ScenicRoamViewpoint {
  id: string;
  name: string;
  nameEn?: string;
  x: number;
  z: number;
  y?: number;
  radius: number;
  momentId?: string;
  /** world2 region this viewpoint belongs to — drives the per-region tour. */
  city: ScenicRoamCity;
}

export const SCENIC_ROAM_VIEWPOINTS: ReadonlyArray<ScenicRoamViewpoint> = [
  // ---- 深圳 Shenzhen: west coast -> city peaks -> east coast ----
  { id: "qianhai-stone", name: "前海石 · 跨海日落", nameEn: "Qianhai Stone · sunset", x: -6631.2, z: 2031.6, radius: 50, momentId: "qianhaishi", city: "sz" },
  { id: "shenzhen-bay", name: "深圳湾 · 对岸香港日落", nameEn: "Shenzhen Bay · sunset over Hong Kong", x: -51.4, z: 3089.1, radius: 60, momentId: "szbay", city: "sz" },
  { id: "lianhua-summit", name: "莲花山 · 福田 CBD 夜景", nameEn: "Lianhuashan · Futian CBD at night", x: 11000.7, z: -528.8, radius: 40, momentId: "lianhuanight", city: "sz" },
  { id: "wutong-summit", name: "梧桐山 · 深圳之巅日出", nameEn: "Wutong Mountain · sunrise from the peak", x: 26967.1, z: -3055.7, radius: 60, momentId: "wutongsunrise", city: "sz" },
  { id: "dameisha", name: "大梅沙 · 海上日出", nameEn: "Dameisha · sunrise over the sea", x: 36497.5, z: -5092.9, radius: 60, momentId: "dameishasunrise", city: "sz" },
  { id: "xichong", name: "西涌 · 海边星空", nameEn: "Xichong · stars over the sea", x: 60606.5, z: 4870.2, radius: 80, momentId: "xichongstars", city: "sz" },
  // ---- 惠州 Huizhou: lake -> hills -> coast ----
  { id: "xihu", name: "惠州西湖 · 泗洲塔夜色", nameEn: "Huizhou West Lake · Sizhou Pagoda at night", x: 46572.9, z: -60919.9, radius: 50, momentId: "xihunight", city: "hz" },
  { id: "gaobang", name: "高榜山 · 挂榜阁看惠州夜景", nameEn: "Gaobang Hill · Huizhou at night", x: 47703.8, z: -60641.6, radius: 40, momentId: "gaobang", city: "hz" },
  { id: "luofu-summit", name: "罗浮山 · 云海日出", nameEn: "Luofu Mountain · sunrise over the clouds", x: 6374.2, z: -79788.6, radius: 60, momentId: "luofuclouds", city: "hz" },
  { id: "xunliao", name: "巽寮湾 · 海边日落", nameEn: "Xunliao Bay · sunset on the beach", x: 88570.8, z: -23850.3, radius: 80, momentId: "xunliaosunset", city: "hz" },
  { id: "shuangyue", name: "双月湾 · 两片海湾", nameEn: "Double Moon Bay · two bays at once", x: 94225.4, z: -5371.2, radius: 80, momentId: "shuangyue", city: "hz" },
  // ---- 香港 Hong Kong: outlying island -> harbour -> peaks ----
  { id: "taio", name: "大澳渔村 · 棚屋日落", nameEn: "Tai O · sunset over the stilt houses", x: -9098.7, z: 33145.5, radius: 60, momentId: "taiosunset", city: "hk" },
  { id: "peak", name: "太平山顶 · 维港夜景", nameEn: "The Peak · the harbour at night", x: 20407.8, z: 30908.0, radius: 50, momentId: "peaknight", city: "hk" },
  { id: "victoria-harbour", name: "维港 · 幻彩咏香江", nameEn: "Victoria Harbour · A Symphony of Lights", x: 22669.6, z: 28470.1, radius: 60, momentId: "symphony", city: "hk" },
  { id: "lion-rock", name: "狮子山 · 俯瞰九龙", nameEn: "Lion Rock · Kowloon below", x: 24211.8, z: 21879.9, radius: 50, momentId: "lionrock", city: "hk" },
  { id: "stanley", name: "赤柱 · 海滨黄昏", nameEn: "Stanley · seaside dusk", x: 26576.4, z: 36819.1, radius: 60, momentId: "stanley", city: "hk" },
];

/** Guided-tour order per region (west-to-east / lake-to-sea, so legs stay short). */
export const SCENIC_ROAM_TOURS: Record<ScenicRoamCity, ReadonlyArray<string>> = {
  sz: ["qianhai-stone", "shenzhen-bay", "lianhua-summit", "wutong-summit", "dameisha", "xichong"],
  hz: ["xihu", "gaobang", "luofu-summit", "xunliao", "shuangyue"],
  hk: ["taio", "peak", "victoria-harbour", "lion-rock", "stanley"],
};

export function viewpointById(id: string): ScenicRoamViewpoint | undefined {
  return SCENIC_ROAM_VIEWPOINTS.find((v) => v.id === id);
}

export function momentForViewpoint(v: ScenicRoamViewpoint): ScenicMoment | undefined {
  return v.momentId ? SCENIC_MOMENTS.find((m) => m.id === v.momentId) : undefined;
}

const fmtClock = (minutes: number) => {
  const h = Math.floor(minutes / 60) % 24;
  const m = Math.floor(minutes % 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
};

/** "05:30–07:00" best window for a viewpoint's moment, or null when it has none. */
export function bestWindowLabel(v: ScenicRoamViewpoint): string | null {
  const m = momentForViewpoint(v);
  return m ? `${fmtClock(m.best[0])}–${fmtClock(m.best[1])}` : null;
}

export type ScenicRoamEvent =
  | {
      kind: "arrived";
      viewpoint: ScenicRoamViewpoint;
      /** true when the in-game clock is inside the moment's best window. */
      inBestTime: boolean;
      /** Mood bonus for the arrival, same scale as the 2D scenic action (+20 / +12). */
      moodBonus: number;
      /** Tour position when this arrival is a tour stop (1-based), else null. */
      tourIndex: number | null;
      tourTotal: number;
    }
  | { kind: "tour-complete"; city: ScenicRoamCity; visited: number; total: number };

const VISITED_KEY = "world2_scenic_roam_visited_v1";

function loadVisited(): Set<string> {
  try {
    const raw = localStorage.getItem(VISITED_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as unknown;
    return new Set(Array.isArray(arr) ? arr.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

/**
 * Landscape-roam state machine. Pure + cheap (16 viewpoints, O(n) distance
 * checks per update) — the host calls update() from its existing interval
 * with the live player position and the in-game clock in minutes.
 *
 * Tour mode: only the current tour stop can fire an arrival; the host then
 * points its existing waypoint/guide at nextTarget(). Free-roam: any
 * unvisited viewpoint in range fires. Arrivals are once-per-save (persisted
 * in localStorage) so walking through the same overlook does not spam toasts.
 */
export class ScenicRoam {
  private visited = loadVisited();
  private tourCity: ScenicRoamCity | null = null;
  private tourIndex = 0;

  get activeTourCity(): ScenicRoamCity | null {
    return this.tourCity;
  }

  /** Start the guided tour for a region; returns the first stop (or null). */
  startTour(city: ScenicRoamCity): ScenicRoamViewpoint | null {
    this.tourCity = city;
    // Resume after the first stop the player has already visited on this tour.
    const order = SCENIC_ROAM_TOURS[city];
    let i = 0;
    while (i < order.length && this.visited.has(order[i]!)) i++;
    this.tourIndex = i;
    return this.nextTarget();
  }

  stopTour(): void {
    this.tourCity = null;
    this.tourIndex = 0;
  }

  /** Current tour stop, or null when no tour is active / the tour is done. */
  nextTarget(): ScenicRoamViewpoint | null {
    if (!this.tourCity) return null;
    const id = SCENIC_ROAM_TOURS[this.tourCity][this.tourIndex];
    return id ? viewpointById(id) ?? null : null;
  }

  get tourProgress(): { index: number; total: number } | null {
    if (!this.tourCity) return null;
    return { index: Math.min(this.tourIndex, SCENIC_ROAM_TOURS[this.tourCity].length), total: SCENIC_ROAM_TOURS[this.tourCity].length };
  }

  isVisited(id: string): boolean {
    return this.visited.has(id);
  }

  get visitedCount(): number {
    return this.visited.size;
  }

  clearVisited(): void {
    this.visited.clear();
    try {
      localStorage.removeItem(VISITED_KEY);
    } catch {
      // ignore
    }
  }

  private markVisited(v: ScenicRoamViewpoint): void {
    this.visited.add(v.id);
    try {
      localStorage.setItem(VISITED_KEY, JSON.stringify([...this.visited]));
    } catch {
      // ignore (private mode etc.) — in-memory set still dedupes this session
    }
  }

  /** Nearest viewpoint to a position (any city), with distance in metres. */
  nearest(pos: { x: number; z: number }): { viewpoint: ScenicRoamViewpoint; distM: number } | null {
    let best: ScenicRoamViewpoint | null = null;
    let bestD = Infinity;
    for (const v of SCENIC_ROAM_VIEWPOINTS) {
      const d = Math.hypot(v.x - pos.x, v.z - pos.z);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best ? { viewpoint: best, distM: bestD } : null;
  }

  /**
   * Check arrivals at the player's position. `nowMin` is in-game minutes
   * (0–1440, same scale as scenic.ts `best` windows / App.tsx nowMin()).
   * Returns at most one arrival event per call, plus a tour-complete event
   * when the last stop is reached.
   */
  update(pos: { x: number; z: number }, nowMin: number): ScenicRoamEvent[] {
    // Defensive: never re-fire an already-visited tour stop (e.g. a tour
    // restarted mid-route after the stop was collected in free roam).
    while (this.tourCity && this.nextTarget() && this.visited.has(this.nextTarget()!.id)) {
      this.tourIndex++;
    }
    if (this.tourCity && this.tourIndex >= SCENIC_ROAM_TOURS[this.tourCity].length) {
      const city = this.tourCity;
      this.tourCity = null;
      this.tourIndex = 0;
      return [{ kind: "tour-complete", city, visited: SCENIC_ROAM_TOURS[city].length, total: SCENIC_ROAM_TOURS[city].length }];
    }
    const target = this.nextTarget();
    // Tour mode: only the current stop counts (keeps the route ordered).
    const candidates = target ? [target] : SCENIC_ROAM_VIEWPOINTS.filter((v) => !this.visited.has(v.id));
    for (const v of candidates) {
      if (this.visited.has(v.id) && !target) continue;
      if (Math.hypot(v.x - pos.x, v.z - pos.z) > v.radius) continue;
      const moment = momentForViewpoint(v);
      const inBestTime = moment ? inBest(moment, nowMin) : false;
      this.markVisited(v);
      const events: ScenicRoamEvent[] = [
        {
          kind: "arrived",
          viewpoint: v,
          inBestTime,
          moodBonus: inBestTime ? 20 : 12,
          tourIndex: target ? this.tourIndex + 1 : null,
          tourTotal: this.tourCity ? SCENIC_ROAM_TOURS[this.tourCity].length : SCENIC_ROAM_VIEWPOINTS.length,
        },
      ];
      if (target) {
        this.tourIndex++;
        if (this.tourIndex >= SCENIC_ROAM_TOURS[this.tourCity!].length) {
          events.push({ kind: "tour-complete", city: this.tourCity!, visited: SCENIC_ROAM_TOURS[this.tourCity!].length, total: SCENIC_ROAM_TOURS[this.tourCity!].length });
          this.tourCity = null;
          this.tourIndex = 0;
        }
      }
      return events;
    }
    return [];
  }
}

/** Toast/label text for an arrival event (host shows it via setHud toast). */
export function arrivalToastText(e: Extract<ScenicRoamEvent, { kind: "arrived" }>): string {
  const v = e.viewpoint;
  const best = bestWindowLabel(v);
  const stop = e.tourIndex !== null ? `（第 ${e.tourIndex}/${e.tourTotal} 站）` : "";
  const timing = e.inBestTime
    ? " ✨ 现在正是最好的时候"
    : best
      ? ` · 最佳 ${best}`
      : "";
  return `📸 抵达「${v.name}」${stop}${timing} · 心情 +${e.moodBonus}`;
}
