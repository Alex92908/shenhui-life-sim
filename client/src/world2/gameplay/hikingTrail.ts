/**
 * Hikeable trail system for world2 (`#world2`).
 *
 * The mountains themselves are visual only: `createRealSrtmMountain`
 * (`render/realMountainTerrain.ts`) builds real NASA SRTM terrain, a draped
 * trail curve, steps and a summit terrace — but the hero's walkable ground
 * is the street-relief SRTM collider (`scene.ts groundHeightAt`), whose
 * height field disagrees with the visual mountain by tens to hundreds of
 * metres (measured from the real DEM, same bilinear sampling as the code;
 * visual heights are WORLD heights, i.e. `baseY + heightAtLocal` — at
 * runtime `baseY` is 0 for both mountains because the street relief is
 * not ready yet when the mountains are created, so the visual mesh sits
 * at local heights):
 *
 *   - 莲花山: walkable ground is flat 0 m across the whole span (raw SRTM
 *     at the terrace is only 17.9 m − reference 20.6 m − 4 m < 0, clamped
 *     to 0) while the visual mesh rises to 15.7 m at the trailhead,
 *     18.7 m at the summit terrace and 86.9 m span max — the hero walks
 *     *through* the mountain at street level.
 *   - 梧桐山: walkable ground is 266 m at the trailhead and 585.6 m at the
 *     summit terrace vs the visual mesh 31.1 m / 107.9 m (span max
 *     182.9 m) — the hero floats ~235 m above the visual trailhead and
 *     ~478 m above the visible summit terrace.
 *
 * The collider blend (`render/mountainGroundBlend.ts`, applied in
 * `streetRelief.rebuild`) now replaces the street field with the visual
 * height inside each mountain span (crossfaded to the street height over
 * the visual skirt band at the span edge, so there is no cliff), so the
 * hero CAN walk up either mountain, on- and off-trail — the old
 * scripted-ride-only limitation and the per-frame Y-drive are gone.
 * `max(street, visual)` would NOT work here: inside the 梧桐山 span the
 * street field exceeds the visual field almost everywhere, so max() would
 * keep the hero floating on the street hill.
 *
 * This module is the gameplay half of the fix, kept deliberately pure (no
 * three.js, no DOM, no needs/save imports) so it can be wired from
 * World2App once the ground-height side is aligned (see the integration
 * notes in the final report): named trails for the two mountains that
 * actually exist, waypoint projection, progress / altitude / gain
 * tracking, summit detection, and a stamina-cost hook. All distances are
 * horizontal ENU metres; altitudes come from an injected sampler so the
 * caller decides which height field is authoritative.
 */

import { latLonToEnu } from "../cityData";

/** Same GBA origin as scenicAttractions.ts (gbaEnu). */
const GBA_ORIGIN = { lat: 22.54875, lon: 113.9515 };

export interface TrailPoint {
  x: number;
  z: number;
}

export interface HikingTrailWaypoint extends TrailPoint {
  /** Generic station label — no invented real place names. */
  label: string;
  /** Metres along the trail from the trailhead. */
  distanceAlongM: number;
}

export interface HikingTrailDef {
  id: "lianhuashan" | "wutongshan";
  /** Display name, e.g. "莲花山登山步道". */
  name: string;
  peakName: string;
  /** Real-world summit elevation in metres (SRTM / surveyed). */
  peakElevationM: number;
  difficulty: "easy" | "hard";
  /** World ENU origin of the mountain group (same as scenicAttractions). */
  origin: TrailPoint;
  /** World-space waypoint polyline, trailhead -> summit. */
  waypoints: HikingTrailWaypoint[];
  /** Polyline length in metres (chord sum; the rendered Catmull-Rom curve
   *  is a few percent longer — see mountain.trailLengthM at runtime). */
  totalLengthM: number;
}

function buildTrail(
  id: HikingTrailDef["id"],
  name: string,
  peakName: string,
  peakElevationM: number,
  difficulty: HikingTrailDef["difficulty"],
  centerLat: number,
  centerLon: number,
  trailWaypointsXZ: [number, number][],
): HikingTrailDef {
  const [ox, oz] = latLonToEnu(centerLat, centerLon, GBA_ORIGIN);
  const waypoints: HikingTrailWaypoint[] = [];
  let totalLengthM = 0;
  for (let i = 0; i < trailWaypointsXZ.length; i++) {
    const [lx, lz] = trailWaypointsXZ[i]!;
    const x = ox + lx;
    const z = oz + lz;
    if (i > 0) {
      const prev = waypoints[i - 1]!;
      totalLengthM += Math.hypot(x - prev.x, z - prev.z);
    }
    const label =
      i === 0 ? "登山口" : i === trailWaypointsXZ.length - 1 ? "山顶" : `第${i + 1}站`;
    waypoints.push({ x, z, label, distanceAlongM: totalLengthM });
  }
  return {
    id,
    name,
    peakName,
    peakElevationM,
    difficulty,
    origin: { x: ox, z: oz },
    waypoints,
    totalLengthM,
  };
}

/**
 * The two mountains `createRealSrtmMountain` is actually called for
 * (scenicAttractions.ts:800-841). No other mountain exists in world2 —
 * notably NOT 罗浮山 or 狮子山, so no trails are defined for them.
 */
export const HIKING_TRAILS: HikingTrailDef[] = [
  buildTrail(
    "lianhuashan",
    "莲花山登山步道",
    "莲花山公园 · 山顶广场",
    106,
    "easy",
    22.5535,
    114.0585,
    [
      [0, 360],
      [95, 250],
      [140, 110],
      [65, 20],
      [-55, -25],
      [0, 0],
    ],
  ),
  buildTrail(
    "wutongshan",
    "梧桐山登山步道",
    "梧桐山 · 鹏城第一峰",
    943.7,
    "hard",
    22.5762,
    114.2138,
    [
      [-420, 680],
      [-260, 440],
      [-90, 260],
      [140, 120],
      [80, -40],
      [0, 0],
    ],
  ),
];

export function getHikingTrail(id: HikingTrailDef["id"]): HikingTrailDef {
  const trail = HIKING_TRAILS.find((t) => t.id === id);
  if (!trail) throw new Error(`[hiking] unknown trail: ${id}`);
  return trail;
}

/** Closest trailhead to a world position (for auto-selecting a trail). */
export function findNearestTrailHead(
  x: number,
  z: number,
): { trail: HikingTrailDef; distanceM: number } {
  let best: HikingTrailDef | null = null;
  let bestDist = Infinity;
  for (const trail of HIKING_TRAILS) {
    const head = trail.waypoints[0]!;
    const d = Math.hypot(x - head.x, z - head.z);
    if (d < bestDist) {
      bestDist = d;
      best = trail;
    }
  }
  return { trail: best!, distanceM: bestDist };
}

export interface TrailProjection {
  /** Nearest point on the polyline. */
  point: TrailPoint;
  /** Metres along the trail from the trailhead. */
  distanceAlongM: number;
  /** Perpendicular distance from the trail centreline in metres. */
  lateralM: number;
  /** Index of the segment the projection falls on. */
  segmentIndex: number;
}

/** Project a world position onto a trail polyline (nearest point). */
export function projectOntoTrail(trail: HikingTrailDef, x: number, z: number): TrailProjection {
  let best: TrailProjection = {
    point: { x: trail.waypoints[0]!.x, z: trail.waypoints[0]!.z },
    distanceAlongM: 0,
    lateralM: Infinity,
    segmentIndex: 0,
  };
  const wps = trail.waypoints;
  for (let i = 0; i < wps.length - 1; i++) {
    const a = wps[i]!;
    const b = wps[i + 1]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lenSq = dx * dx + dz * dz;
    const t = lenSq > 0 ? Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / lenSq)) : 0;
    const px = a.x + dx * t;
    const pz = a.z + dz * t;
    const lateral = Math.hypot(x - px, z - pz);
    if (lateral < best.lateralM) {
      best = {
        point: { x: px, z: pz },
        distanceAlongM: a.distanceAlongM + Math.sqrt(lenSq) * t,
        lateralM: lateral,
        segmentIndex: i,
      };
    }
  }
  return best;
}

export interface HikingProgress {
  /** Furthest distance along the trail reached (monotonic — backtracking
   *  never reduces progress). */
  distanceM: number;
  totalM: number;
  progressPct: number;
  /** Current altitude in metres, or null when no sampler is wired. */
  altitudeM: number | null;
  /** Cumulative positive elevation gain in metres since hike start. */
  gainM: number;
  /** Horizontal distance off the trail centreline. */
  lateralM: number;
  /** True when the hero is on (or very near) the trail. */
  onTrail: boolean;
  /** Index of the next waypoint ahead (waypoints.length when at summit). */
  nextWaypointIndex: number;
  /** Metres of trail remaining to the summit. */
  remainingM: number;
  /** True once the summit has been reached (latched). */
  summitReached: boolean;
  /** Energy owed to the needs system since the last drain (see below). */
  energyOwed: number;
}

export interface HikingTrackerOpts {
  /** Called once when the summit is reached. */
  onSummit?: (progress: HikingProgress) => void;
  /** Called once per waypoint as the hero passes within range. */
  onWaypoint?: (waypoint: HikingTrailWaypoint, progress: HikingProgress) => void;
  /** Max lateral distance that still counts as "on the trail". Default 15 m. */
  trailCorridorM?: number;
  /** Radius around a waypoint that counts as passing it. Default 25 m. */
  waypointRadiusM?: number;
  /** Horizontal distance from the summit point that counts as arrival
   *  (in addition to reaching the end of the polyline). Default 18 m. */
  summitRadiusM?: number;
}

export interface HikingTracker {
  readonly trail: HikingTrailDef;
  /** Feed the hero's world position each frame (or ~4 Hz); pass the
   *  current altitude when a height sampler is wired, otherwise omit it. */
  update(x: number, z: number, altitudeM?: number): HikingProgress;
  /** Take the accumulated stamina cost and reset it to zero. The caller
   *  applies it via the existing needs API: `needs.adjust(0, -owed, 0)`. */
  drainEnergyOwed(): number;
  snapshot(): HikingProgress;
  reset(): void;
}

/**
 * Stamina cost of hiking, in needs-energy points (0-100 scale).
 * Flat walking is cheap; climbing is ~3x — matches the existing
 * `needs.adjust(0, energyDelta, 0)` call shape used by gigs/life paths.
 */
export function hikingEnergyCost(distanceDeltaM: number, gainDeltaM: number): number {
  const flat = Math.max(0, distanceDeltaM) * 0.008; // 0.8 per 100 m
  const climb = Math.max(0, gainDeltaM) * 0.025; // 2.5 per 100 m of gain
  return flat + climb;
}

export function createHikingTracker(
  trail: HikingTrailDef,
  opts: HikingTrackerOpts = {},
): HikingTracker {
  const corridorM = opts.trailCorridorM ?? 15;
  const waypointRadiusM = opts.waypointRadiusM ?? 25;
  const summitRadiusM = opts.summitRadiusM ?? 18;
  const summit = trail.waypoints[trail.waypoints.length - 1]!;

  let bestDistanceM = 0;
  let lastAltitudeM: number | null = null;
  let gainM = 0;
  let energyOwed = 0;
  let summitReached = false;
  let lastDistanceM: number | null = null;
  const passedWaypoints = new Set<number>();
  let lastProgress: HikingProgress = {
    distanceM: 0,
    totalM: trail.totalLengthM,
    progressPct: 0,
    altitudeM: null,
    gainM: 0,
    lateralM: Infinity,
    onTrail: false,
    nextWaypointIndex: 1,
    remainingM: trail.totalLengthM,
    summitReached: false,
    energyOwed: 0,
  };

  const tracker: HikingTracker = {
    trail,
    update(x: number, z: number, altitudeM?: number): HikingProgress {
      const proj = projectOntoTrail(trail, x, z);
      const onTrail = proj.lateralM <= corridorM;
      if (onTrail && proj.distanceAlongM > bestDistanceM) {
        bestDistanceM = proj.distanceAlongM;
      }
      // Altitude / gain / stamina: only while actually moving on the trail.
      if (typeof altitudeM === "number" && Number.isFinite(altitudeM)) {
        if (lastAltitudeM !== null && onTrail) {
          const dAlt = altitudeM - lastAltitudeM;
          if (dAlt > 0) gainM += dAlt;
          const dDist = lastDistanceM !== null ? Math.max(0, proj.distanceAlongM - lastDistanceM) : 0;
          if (dDist > 0.05) energyOwed += hikingEnergyCost(dDist, Math.max(0, dAlt));
        }
        lastAltitudeM = altitudeM;
      }
      lastDistanceM = proj.distanceAlongM;

      let nextWaypointIndex = trail.waypoints.length;
      for (let i = 0; i < trail.waypoints.length; i++) {
        if (!passedWaypoints.has(i)) {
          nextWaypointIndex = i;
          break;
        }
      }
      const progress: HikingProgress = {
        distanceM: bestDistanceM,
        totalM: trail.totalLengthM,
        progressPct: Math.min(100, (bestDistanceM / trail.totalLengthM) * 100),
        altitudeM: lastAltitudeM,
        gainM,
        lateralM: proj.lateralM,
        onTrail,
        nextWaypointIndex,
        remainingM: Math.max(0, trail.totalLengthM - bestDistanceM),
        summitReached,
        energyOwed,
      };

      // Waypoint passes (once each, order-independent) — fired with the
      // current frame's progress.
      for (let i = 0; i < trail.waypoints.length; i++) {
        if (passedWaypoints.has(i)) continue;
        const wp = trail.waypoints[i]!;
        if (Math.hypot(x - wp.x, z - wp.z) <= waypointRadiusM) {
          passedWaypoints.add(i);
          opts.onWaypoint?.(wp, progress);
        }
      }

      // Summit: end of the polyline, or close to the summit point.
      const atSummit =
        bestDistanceM >= trail.totalLengthM - 12 ||
        Math.hypot(x - summit.x, z - summit.z) <= summitRadiusM;
      if (atSummit && !summitReached) {
        summitReached = true;
        lastProgress = { ...progress, summitReached: true, nextWaypointIndex: trail.waypoints.length };
        opts.onSummit?.(lastProgress);
        return lastProgress;
      }

      lastProgress = progress;
      return lastProgress;
    },
    drainEnergyOwed(): number {
      const owed = energyOwed;
      energyOwed = 0;
      lastProgress = { ...lastProgress, energyOwed: 0 };
      return owed;
    },
    snapshot(): HikingProgress {
      return { ...lastProgress };
    },
    reset(): void {
      bestDistanceM = 0;
      lastAltitudeM = null;
      gainM = 0;
      energyOwed = 0;
      summitReached = false;
      lastDistanceM = null;
      passedWaypoints.clear();
      lastProgress = {
        distanceM: 0,
        totalM: trail.totalLengthM,
        progressPct: 0,
        altitudeM: null,
        gainM: 0,
        lateralM: Infinity,
        onTrail: false,
        nextWaypointIndex: 1,
        remainingM: trail.totalLengthM,
        summitReached: false,
        energyOwed: 0,
      };
    },
  };
  return tracker;
}
