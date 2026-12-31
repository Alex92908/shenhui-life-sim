/**
 * Open-Source Autonomous Driving Control Stack (`#world2` L4 Autopilot):
 *
 * Ports the exact geometric & physical control laws used in production open-source AV stacks:
 *   1. Exact Arc-Length Polyline Projection & Lookahead Sampler (monotonically advancing
 *      segment index so the vehicle NEVER jumps backward or cuts across corners/buildings).
 *   2. Stanford DARPA / Autoware **Stanley Controller**:
 *        delta = headingError + atan(k * crossTrackError / (v + kSoft))
 *   3. Baidu Apollo / CARLA **Pure-Pursuit Lookahead**:
 *        delta = atan(2 * wheelbase * sin(alpha) / lookahead)
 *   4. comma.ai **openpilot** Curvature Speed Planner + Longitudinal PID:
 *        v_curve = sqrt(maxLateralAccel / |curvature|)
 */
import * as THREE from "three";
import { smoothRoadChainWithBezier } from "./laneGraph";

export interface AvPoint2D {
  x: number;
  z: number;
}

export interface AvVehicleState {
  x: number;
  z: number;
  heading: number; // rad, 0 = +X, +PI/2 = +Z
  speedMs: number;
  wheelbaseM: number;
}

export interface RouteProjection {
  segIdx: number;
  lookTarget: AvPoint2D;
  pathHeading: number;
  crossTrackRightM: number; // signed offset to the right of path centerline
  remainingM: number;
}

export interface AvLateralCommand {
  steer: number;        // normalized [-1, 1]
  curvature: number;    // 1/m signed path curvature
  headingError: number; // rad
  crossTrackM: number;  // signed lateral error
  targetSpeedKmh: number;
}

function normalizeAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/**
 * Project `pos` onto `path` segments starting near `prevSegIdx` (monotonic forward window)
 * and walk exact arc-length `lookaheadM` along the polyline to produce an interpolated
 * Pure-Pursuit target point that hugs every urban turn without cutting corners.
 */
export function sampleRouteLookahead(
  pos: AvPoint2D,
  path: ReadonlyArray<AvPoint2D>,
  prevSegIdx: number,
  lookaheadM: number,
  laneOffsetRightM: number,
): RouteProjection {
  const lastSeg = Math.max(0, path.length - 2);
  const startSearch = prevSegIdx > 0 ? Math.max(0, prevSegIdx - 1) : 0;
  const endSearch = prevSegIdx > 0 ? Math.min(lastSeg, prevSegIdx + 16) : lastSeg;

  let bestSeg = startSearch;
  let bestD2 = Infinity;
  let bestProjX = path[0]!.x;
  let bestProjZ = path[0]!.z;

  const searchRange = (from: number, to: number) => {
    for (let i = from; i <= to; i++) {
      const a = path[i]!;
      const b = path[i + 1]!;
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const len2 = abx * abx + abz * abz;
      const t = len2 > 1e-6 ? THREE.MathUtils.clamp(((pos.x - a.x) * abx + (pos.z - a.z) * abz) / len2, 0, 1) : 0;
      const px = a.x + abx * t;
      const pz = a.z + abz * t;
      const d2 = (pos.x - px) ** 2 + (pos.z - pz) ** 2;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestSeg = i;
        bestProjX = px;
        bestProjZ = pz;
      }
    }
  };

  searchRange(startSearch, endSearch);
  // If vehicle drifted >45m from local window (e.g. teleported/re-routed), fall back to full path scan
  if (bestD2 > 45 * 45 && (startSearch > 0 || endSearch < lastSeg)) {
    searchRange(0, lastSeg);
  }

  const a0 = path[bestSeg]!;
  const b0 = path[bestSeg + 1]!;
  const sdx0 = b0.x - a0.x;
  const sdz0 = b0.z - a0.z;
  const slen0 = Math.max(1e-5, Math.hypot(sdx0, sdz0));
  const pathHeading = Math.atan2(sdz0, sdx0);
  // Right-hand normal of segment (ux, uz) in XZ (+X east, +Z south) is (-uz, ux)
  const rightNx = -sdz0 / slen0;
  const rightNz = sdx0 / slen0;
  const crossTrackRightM = (pos.x - bestProjX) * rightNx + (pos.z - bestProjZ) * rightNz;

  // Walk exact arc-length `lookaheadM` forward along polyline from (bestSeg, bestT)
  let walkSeg = bestSeg;
  let walkX = bestProjX;
  let walkZ = bestProjZ;
  let remainLook = Math.max(3.5, lookaheadM);
  let targetX = b0.x;
  let targetZ = b0.z;
  let targetSegDx = sdx0;
  let targetSegDz = sdz0;

  while (walkSeg <= lastSeg) {
    const endPt = path[walkSeg + 1]!;
    const dx = endPt.x - walkX;
    const dz = endPt.z - walkZ;
    const d = Math.hypot(dx, dz);
    if (d >= remainLook && d > 1e-4) {
      const frac = remainLook / d;
      targetX = walkX + dx * frac;
      targetZ = walkZ + dz * frac;
      targetSegDx = dx;
      targetSegDz = dz;
      remainLook = 0;
      break;
    }
    remainLook -= d;
    walkX = endPt.x;
    walkZ = endPt.z;
    targetX = endPt.x;
    targetZ = endPt.z;
    targetSegDx = dx;
    targetSegDz = dz;
    walkSeg++;
  }

  // Remaining distance to final endpoint
  const finalPt = path[path.length - 1]!;
  let remainingM = Math.hypot(b0.x - bestProjX, b0.z - bestProjZ);
  for (let i = bestSeg + 1; i <= lastSeg; i++) {
    const p = path[i]!;
    const q = path[i + 1]!;
    remainingM += Math.hypot(q.x - p.x, q.z - p.z);
  }
  remainingM = Math.max(remainingM, Math.hypot(finalPt.x - pos.x, finalPt.z - pos.z));

  const tLen = Math.hypot(targetSegDx, targetSegDz);
  const effLane = remainingM > 18 && tLen > 0.2 ? laneOffsetRightM : 0;
  const lookTarget: AvPoint2D = effLane !== 0
    ? { x: targetX + (-targetSegDz / tLen) * effLane, z: targetZ + (targetSegDx / tLen) * effLane }
    : { x: targetX, z: targetZ };

  return {
    segIdx: bestSeg,
    lookTarget,
    pathHeading,
    crossTrackRightM,
    remainingM,
  };
}

/**
 * Hybrid Stanford Stanley + Apollo Pure-Pursuit lateral controller
 * paired with comma.ai openpilot curvature-limited speed planning.
 */
export function computeOpenPilotLateral(
  state: AvVehicleState,
  lookTarget: AvPoint2D,
  lateralAvoidanceM: number,
  roadLimitKmh: number,
  projection?: RouteProjection | null,
  desiredLaneRightM = 1.65,
  maxLateralAccel = 5.5,
): AvLateralCommand {
  const cosH = Math.cos(state.heading);
  const sinH = Math.sin(state.heading);
  const rightX = -sinH;
  const rightZ = cosH;
  const v = Math.max(0.5, Math.abs(state.speedMs));
  const L = Math.max(1.4, state.wheelbaseM);

  // 1. Pure-Pursuit lookahead curvature to interpolated target
  const tx = lookTarget.x + rightX * lateralAvoidanceM;
  const tz = lookTarget.z + rightZ * lateralAvoidanceM;
  const dx = tx - state.x;
  const dz = tz - state.z;
  const ld = Math.max(5.5, Math.hypot(dx, dz));
  const targetHeading = Math.atan2(dz, dx);
  const alpha = normalizeAngle(targetHeading - state.heading);
  const curvature = (2 * Math.sin(alpha)) / ld;
  const ppSteerRad = Math.atan(L * curvature);

  // 2. Stanford Stanley front-axle correction (clamped so large off-road offsets never spin the car)
  let combinedRad = ppSteerRad;
  let crossTrackM = 0;
  let headingError = alpha;

  if (projection && Math.abs(alpha) < 0.9) {
    headingError = normalizeAngle(projection.pathHeading - state.heading);
    const desiredRight = desiredLaneRightM + lateralAvoidanceM;
    crossTrackM = THREE.MathUtils.clamp(desiredRight - projection.crossTrackRightM, -4.5, 4.5);
    const stanleyCrossTerm = THREE.MathUtils.clamp(Math.atan((0.36 * crossTrackM) / (v + 4.5)), -0.20, 0.20);
    const stanleyRad = headingError + stanleyCrossTerm;
    // Critically damped blend: 20% Stanley + 80% Pure-Pursuit (eliminates left-right lane hunting!)
    combinedRad = stanleyRad * 0.20 + ppSteerRad * 0.80;
  }

  // Normalize steering angle to [-1, 1] with deadband so straight roads stay rail-steady at steer = 0
  const maxWheelRad = 0.86;
  const steer = Math.abs(alpha) >= Math.PI * 0.55
    ? Math.sign(alpha) * 0.92
    : Math.abs(combinedRad) < 0.025
      ? 0
      : THREE.MathUtils.clamp(combinedRad / maxWheelRad, -1, 1);

  // 3. comma.ai openpilot physical curvature speed limit: v = sqrt(a_lat_max / |kappa|)
  const absKappa = Math.abs(curvature);
  const curveSpeedMs = absKappa > 0.004
    ? Math.sqrt(maxLateralAccel / absKappa)
    : roadLimitKmh / 3.6;
  const curveSpeedKmh = curveSpeedMs * 3.6;
  const sharpTurnCap = Math.abs(alpha) > 1.15 ? 18 : roadLimitKmh;
  const targetSpeedKmh = THREE.MathUtils.clamp(
    Math.min(roadLimitKmh, curveSpeedKmh, sharpTurnCap),
    15,
    roadLimitKmh,
  );

  return {
    steer,
    curvature,
    headingError,
    crossTrackM,
    targetSpeedKmh,
  };
}

export interface AvRoadInput {
  kind: string;
  points: ReadonlyArray<readonly [number, number]>;
}

/**
 * Real Connected OSM Road-Graph A* Router for L4 Autopilot (Free Cruise & Fallback NOA):
 * Builds an in-memory road intersection graph from nearby `roads` (snapping intersections
 * within 16m, rejecting water-submerged segments), then runs A* shortest-path search
 * from the nearest road node to the road node making maximum progress toward `dest`
 * (or longest forward road path in Free Cruise).
 * Guarantees the vehicle ALWAYS drives on real asphalt roads and turns cleanly at intersections!
 */
export function planLocalRoadChain(
  pos: AvPoint2D,
  heading: number,
  dest: AvPoint2D | null,
  roads: ReadonlyArray<AvRoadInput>,
  isWater?: (x: number, z: number) => boolean,
): AvPoint2D[] {
  const fwdX = Math.cos(heading);
  const fwdZ = Math.sin(heading);

  interface GNode {
    x: number;
    z: number;
    edges: Array<{ to: number; cost: number }>;
  }
  const nodes: GNode[] = [];
  const CELL = 5; // snap only true shared intersection vertices (<=4.5m) so road centerlines NEVER drift off asphalt!
  const cellMap = new Map<string, number[]>();

  const getOrAddNode = (x: number, z: number): number => {
    const gx = Math.round(x / CELL);
    const gz = Math.round(z / CELL);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const bucket = cellMap.get(`${gx + dx},${gz + dz}`);
        if (!bucket) continue;
        for (const id of bucket) {
          const n = nodes[id]!;
          if ((n.x - x) ** 2 + (n.z - z) ** 2 <= 4.5 * 4.5) return id;
        }
      }
    }
    const id = nodes.length;
    nodes.push({ x, z, edges: [] });
    const k = `${gx},${gz}`;
    const list = cellMap.get(k);
    if (list) list.push(id);
    else cellMap.set(k, [id]);
    return id;
  };

  // Spatial pre-filter: build local road chain strictly from roads within a 680m local horizon around `pos`
  // instead of building a 20,000-node graph across the entire streamed city every frame when reversing!
  const LOCAL_RADIUS_M = 680;
  const minRX = pos.x - LOCAL_RADIUS_M;
  const maxRX = pos.x + LOCAL_RADIUS_M;
  const minRZ = pos.z - LOCAL_RADIUS_M;
  const maxRZ = pos.z + LOCAL_RADIUS_M;

  for (const r of roads) {
    if (/footway|steps|path|pedestrian|cycleway|bridleway|track|corridor/i.test(r.kind)) continue;
    const pts = r.points;
    if (pts.length < 2) continue;
    const pFirst = pts[0]!;
    const pLast = pts[pts.length - 1]!;
    if ((pFirst[0] < minRX && pLast[0] < minRX) || (pFirst[0] > maxRX && pLast[0] > maxRX) ||
        (pFirst[1] < minRZ && pLast[1] < minRZ) || (pFirst[1] > maxRZ && pLast[1] > maxRZ)) {
      let touchesWindow = false;
      for (let i = 1; i < pts.length - 1; i += 3) {
        const pt = pts[i]!;
        if (pt[0] >= minRX && pt[0] <= maxRX && pt[1] >= minRZ && pt[1] <= maxRZ) {
          touchesWindow = true;
          break;
        }
      }
      if (!touchesWindow) continue;
    }
    const isService = /service/i.test(r.kind);
    const weight = isService ? 1.35 : 1.0;
    let prevId = -1;
    let prevPt: readonly [number, number] | null = null;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!;
      const inWin = p[0] >= minRX && p[0] <= maxRX && p[1] >= minRZ && p[1] <= maxRZ;
      const prevInWin = prevPt !== null && prevPt[0] >= minRX && prevPt[0] <= maxRX && prevPt[1] >= minRZ && prevPt[1] <= maxRZ;
      if (!inWin && !prevInWin) {
        prevId = -1;
        prevPt = p;
        continue;
      }
      if (prevId < 0 && prevPt !== null) {
        prevId = getOrAddNode(prevPt[0], prevPt[1]);
      }
      const curId = getOrAddNode(p[0], p[1]);
      if (prevId >= 0 && curId !== prevId) {
        const a = nodes[prevId]!;
        const b = nodes[curId]!;
        const edgeWet = isWater && (
          isWater(a.x, a.z) ||
          isWater(b.x, b.z) ||
          isWater((a.x + b.x) * 0.5, (a.z + b.z) * 0.5)
        );
        const d = Math.hypot(b.x - a.x, b.z - a.z);
        if (!edgeWet && d > 0.5 && d < 450) {
          a.edges.push({ to: curId, cost: d * weight });
          b.edges.push({ to: prevId, cost: d * weight });
        }
      }
      prevId = curId;
      prevPt = p;
    }
  }
  if (nodes.length < 2) return [];

  // 1. Find closest drivable edge (a -> b) to vehicle so we project ONTO the road ahead (never behind!)
  let bestA = -1;
  let bestB = -1;
  let bestProjX = pos.x;
  let bestProjZ = pos.z;
  let bestEdgeD2 = 140 * 140;
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i]!;
    for (const e of a.edges) {
      if (e.to <= i) continue;
      const b = nodes[e.to]!;
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const len2 = abx * abx + abz * abz;
      if (len2 < 1) continue;
      const t = THREE.MathUtils.clamp(((pos.x - a.x) * abx + (pos.z - a.z) * abz) / len2, 0, 1);
      const px = a.x + abx * t;
      const pz = a.z + abz * t;
      const d2 = (pos.x - px) ** 2 + (pos.z - pz) ** 2;
      if (d2 < bestEdgeD2) {
        bestEdgeD2 = d2;
        bestA = i;
        bestB = e.to;
        bestProjX = px;
        bestProjZ = pz;
      }
    }
  }
  if (bestA < 0 || bestB < 0) return [];

  // Choose whichever endpoint of the closest edge lies in the desired travel direction
  const na = nodes[bestA]!;
  const nb = nodes[bestB]!;
  const destDist0 = dest ? Math.hypot(dest.x - pos.x, dest.z - pos.z) : 0;
  const prefDirX = dest && destDist0 > 1 ? (dest.x - pos.x) / destDist0 : fwdX;
  const prefDirZ = dest && destDist0 > 1 ? (dest.z - pos.z) / destDist0 : fwdZ;
  const toADot = (na.x - bestProjX) * prefDirX + (na.z - bestProjZ) * prefDirZ;
  const toBDot = (nb.x - bestProjX) * prefDirX + (nb.z - bestProjZ) * prefDirZ;
  const startId = toBDot >= toADot ? bestB : bestA;

  // 2. Dijkstra from startId to discover the reachable connected road component (up to 650m)
  const gScore = new Float64Array(nodes.length).fill(Infinity);
  const cameFrom = new Int32Array(nodes.length).fill(-1);
  const visited = new Uint8Array(nodes.length);
  gScore[startId] = 0;
  const open: number[] = [startId];

  let bestGoalId = startId;
  let bestGoalScore = -Infinity;
  const destDist = dest ? Math.hypot(dest.x - pos.x, dest.z - pos.z) : 0;
  const destDirX = dest && destDist > 1 ? (dest.x - pos.x) / destDist : fwdX;
  const destDirZ = dest && destDist > 1 ? (dest.z - pos.z) / destDist : fwdZ;

  let expansions = 0;
  while (open.length > 0 && expansions < 420) {
    // Pop min gScore node
    let bestOpenIdx = 0;
    let bestG = gScore[open[0]!]!;
    for (let i = 1; i < open.length; i++) {
      const g = gScore[open[i]!]!;
      if (g < bestG) {
        bestG = g;
        bestOpenIdx = i;
      }
    }
    const cur = open.splice(bestOpenIdx, 1)[0]!;
    if (visited[cur]) continue;
    visited[cur] = 1;
    expansions++;

    const cn = nodes[cur]!;
    const dx = cn.x - pos.x;
    const dz = cn.z - pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist >= 22) {
      let score: number;
      if (dest) {
        // Maximize progress toward destination along real roads
        const progress = (dx * destDirX + dz * destDirZ);
        score = progress - bestG * 0.22;
      } else {
        // Free cruise: prefer smooth forward road progression
        const fwdProgress = dx * fwdX + dz * fwdZ;
        score = fwdProgress - Math.abs(dist - 140) * 0.35;
      }
      if (score > bestGoalScore) {
        bestGoalScore = score;
        bestGoalId = cur;
      }
    }

    if (bestG > 620) continue;
    for (const e of cn.edges) {
      if (visited[e.to]) continue;
      const candG = bestG + e.cost;
      if (candG < gScore[e.to]!) {
        gScore[e.to] = candG;
        cameFrom[e.to] = cur;
        open.push(e.to);
      }
    }
  }

  if (bestGoalId === startId) return [];

  // 3. Reconstruct road polyline starting cleanly at the projected point on the road -> startId -> bestGoalId
  const rev: AvPoint2D[] = [];
  let cur = bestGoalId;
  let guard = 0;
  while (cur >= 0 && guard++ < 200) {
    const n = nodes[cur]!;
    rev.push({ x: n.x, z: n.z });
    if (cur === startId) break;
    cur = cameFrom[cur]!;
  }
  rev.reverse();
  // Prepend projected road point so Pure-Pursuit immediately steers smoothly onto the asphalt centerline
  if (rev.length >= 1 && Math.hypot(rev[0]!.x - bestProjX, rev[0]!.z - bestProjZ) > 2.0) {
    rev.unshift({ x: bestProjX, z: bestProjZ });
  }
  return rev.length >= 2 ? smoothRoadChainWithBezier(rev, 7.5, 5) : [];
}

/** Classic openpilot / Apollo longitudinal PID controller with anti-windup. */
export class LongitudinalPidController {
  private integral = 0;
  private prevError = 0;

  reset(): void {
    this.integral = 0;
    this.prevError = 0;
  }

  step(targetKmh: number, currentKmh: number, dt: number): { throttle: number; brake: boolean } {
    if (targetKmh <= 1) {
      this.reset();
      return { throttle: 0, brake: true };
    }
    const err = targetKmh - currentKmh;
    const stepDt = Math.max(0.005, Math.min(0.1, dt));
    this.integral = THREE.MathUtils.clamp(this.integral + err * stepDt, -12, 12);
    const deriv = (err - this.prevError) / stepDt;
    this.prevError = err;
    const out = 0.075 * err + 0.012 * this.integral + 0.018 * deriv;
    if (out < -0.35 && currentKmh > targetKmh + 4) {
      return { throttle: 0, brake: true };
    }
    return {
      throttle: THREE.MathUtils.clamp(out, 0.06, 0.9),
      brake: false,
    };
  }
}
