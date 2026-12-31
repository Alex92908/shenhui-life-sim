import { CanopyClearance } from "./render/canopyClearance";
import { buildingDisplayName, createEmptySliceCity, mergeFullCityTiles, type SliceBuilding, type SliceCity, type SliceRoad } from "./cityData";
import { roadWidth } from "./render/roads";

const PUBLIC_MOTOR_ROAD_RE = /^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$/;

function pointInRing(x: number, z: number, ring: ReadonlyArray<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i]![0], zi = ring[i]![1];
    const xj = ring[j]![0], zj = ring[j]![1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Strip non-enterable OSM buildings (canopies, toll roofs, overhead skybridges/depots without
 * min_level) whose ground-level footprint overlaps an active ground motor road carriageway,
 * matching `punchRoadCorridors` in `gbaProBlocks.ts` so visual meshes and physics colliders
 * never disagree or leave invisible walls on open plazas/shoulders.
 */
function* createRoadBuildingFilterSteps(roads: readonly SliceRoad[]): Generator<void, (building: SliceBuilding) => boolean, void> {
  const CELL = 32;
  const roadGrid = new Map<string, Array<[number, number, number]>>();
  const addSample = (x: number, z: number, halfW: number) => {
    const k = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    const bucket = roadGrid.get(k);
    if (bucket) bucket.push([x, z, halfW]);
    else roadGrid.set(k, [[x, z, halfW]]);
  };
  let samples = 0;
  for (let i = 0; i < roads.length; i++) {
    if (i % 64 === 0) yield;
    const r = roads[i]!;
    if ((r.layer ?? 0) !== 0 || r.bridge || r.tunnel || !PUBLIC_MOTOR_ROAD_RE.test(r.kind)) continue;
    const halfW = roadWidth(r.kind, r.widthM) * 0.45;
    const pts = r.points;
    for (let j = 1; j < pts.length; j++) {
      const [ax, az] = pts[j - 1]!;
      const [bx, bz] = pts[j]!;
      const len = Math.hypot(bx - ax, bz - az);
      const steps = Math.max(1, Math.ceil(len / 6));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        addSample(ax + (bx - ax) * t, az + (bz - az) * t, halfW);
        if (++samples % 128 === 0) yield;
      }
    }
  }
  if (!roadGrid.size) return () => true;

  return (b) => {
    if (b.enterable || b.footprint.length < 3) return true;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < b.footprint.length; i++) {
      const [x, z] = b.footprint[i]!;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const gx0 = Math.floor((minX - 10) / CELL);
    const gx1 = Math.floor((maxX + 10) / CELL);
    const gz0 = Math.floor((minZ - 10) / CELL);
    const gz1 = Math.floor((maxZ + 10) / CELL);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const bucket = roadGrid.get(`${gx},${gz}`);
        if (!bucket) continue;
        for (let k = 0; k < bucket.length; k++) {
          const [px, pz, halfW] = bucket[k]!;
          if (px < minX - halfW || px > maxX + halfW || pz < minZ - halfW || pz > maxZ + halfW) continue;
          if (pointInRing(px, pz, b.footprint)) return false;
          // Leave real roadside shops for exact edge trimming in streetFootprint.
          // Centre distance alone discards narrow but entirely legal frontages.
        }
      }
    }
    return true;
  };
}

/**
 * One authoritative, versioned view of the outdoor city.
 *
 * Rendering, physics, road navigation, traffic, crowds and ground cover must
 * consume the same snapshot when a detail-tile set changes. Keeping the
 * snapshot creation here prevents each subsystem from independently merging
 * overlapping OSM cells and briefly disagreeing about which city is active.
 */
export interface CitySceneSnapshot {
  readonly revision: number;
  readonly centerKey: string;
  readonly city: SliceCity;
  /** Detail-only composition, used for assets that intentionally exclude base-slice data. */
  readonly detailCity: SliceCity;
  readonly canopy: CanopyClearance;
  readonly sourceBuildings: SliceBuilding[];
  readonly buildingIds: ReadonlySet<string>;
  readonly roadIds: ReadonlySet<string>;
  readonly fixtureIds: ReadonlySet<string>;
  readonly greenAreaIds: ReadonlySet<string>;
  readonly waterwayIds: ReadonlySet<string>;
  readonly streetLineIds: ReadonlySet<string>;
}

export type CityMapLabel = { name: string; x: number; z: number; kind?: "road" | "building" | "station" | "place"; simplifiedName?: string };

export function cityMapLabels(city: SliceCity): CityMapLabel[] {
  const labels: CityMapLabel[] = [];
  for (const road of city.roads) {
    if (!road.name || road.points.length < 2) continue;
    let longest = 0;
    let point: [number, number] = road.points[0]!;
    for (let i = 1; i < road.points.length; i++) {
      const [ax, az] = road.points[i - 1]!;
      const [bx, bz] = road.points[i]!;
      const length = Math.hypot(bx - ax, bz - az);
      if (length <= longest) continue;
      longest = length;
      point = [(ax + bx) / 2, (az + bz) / 2];
    }
    labels.push({ name: road.name, x: point[0], z: point[1], kind: "road" });
  }
  for (const building of city.buildings) {
    const name = buildingDisplayName(building);
    if (!name || !building.footprint.length) continue;
    const [x, z] = building.footprint[0]!;
    labels.push({ name, x, z, kind: "building" });
  }
  for (const area of city.greenAreas ?? []) {
    if (!area.name || !["residential_court", "park", "garden", "playground"].includes(area.kind)) continue;
    const ring = area.footprint.slice(0, -1);
    if (!ring.length) continue;
    const { x, z } = ring.reduce((center, [px, pz]) => ({ x: center.x + px, z: center.z + pz }), { x: 0, z: 0 });
    labels.push({ name: area.name, x: x / ring.length, z: z / ring.length });
  }
  for (const fixture of city.fixtures ?? []) {
    if (fixture.name) labels.push({ name: fixture.name, x: fixture.position[0], z: fixture.position[1] });
  }
  return labels;
}

export function nearbyStreetName(roads: SliceCity["roads"], x: number, z: number): string | null {
  let bestDistance = 26 ** 2;
  let name: string | null = null;
  for (const road of roads) {
    if (!road.name || (road.layer ?? 0) !== 0) continue;
    for (let i = 1; i < road.points.length; i++) {
      const [ax, az] = road.points[i - 1]!;
      const [bx, bz] = road.points[i]!;
      const dx = bx - ax, dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      const distance = (x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2;
      if (distance >= bestDistance) continue;
      bestDistance = distance;
      name = road.name;
    }
  }
  return name;
}

/** Open mapped guard rails, walls, and fences that cross or intrude onto a drivable ground-level carriageway or ramp touchdown. */
function* clearGroundRoadGuardRailsSteps(city: SliceCity): Generator<void, SliceCity, void> {
  if (!city.streetLines?.some((line) => line.kind !== "hedge")) return city;
  const cell = 64;
  type Segment = { x: number; z: number; dx: number; dz: number; width: number; transverseOnly?: boolean };
  const roads = new Map<string, Segment[]>();
  const addSegment = (segment: Segment) => {
    const bx = segment.x + segment.dx, bz = segment.z + segment.dz;
    const margin = segment.width / 2 + 0.45;
    for (let gx = Math.floor((Math.min(segment.x, bx) - margin) / cell); gx <= Math.floor((Math.max(segment.x, bx) + margin) / cell); gx++) {
      for (let gz = Math.floor((Math.min(segment.z, bz) - margin) / cell); gz <= Math.floor((Math.max(segment.z, bz) + margin) / cell); gz++) {
        const key = `${gx},${gz}`;
        const bucket = roads.get(key);
        if (bucket) bucket.push(segment);
        else roads.set(key, [segment]);
      }
    }
  };
  const nodeKey = ([x, z]: [number, number]) => `${Math.round(x * 4)}:${Math.round(z * 4)}`;
  const groundNodes = new Set<string>();
  const elevatedNodeDegree = new Map<string, number>();
  const tunnelNodeDegree = new Map<string, number>();
  for (const r of city.roads) {
    if (!r.points || r.points.length < 2) continue;
    const isElev = Boolean(r.bridge || (r.layer ?? 0) > 0);
    const isTun = Boolean(r.tunnel || (r.layer ?? 0) < 0);
    if (!isElev && !isTun && (r.layer ?? 0) === 0) {
      for (const pt of r.points) groundNodes.add(nodeKey(pt));
    } else if (isElev) {
      for (const pt of [r.points[0]!, r.points.at(-1)!]) {
        const k = nodeKey(pt);
        elevatedNodeDegree.set(k, (elevatedNodeDegree.get(k) ?? 0) + 1);
      }
    } else if (isTun) {
      for (const pt of [r.points[0]!, r.points.at(-1)!]) {
        const k = nodeKey(pt);
        tunnelNodeDegree.set(k, (tunnelNodeDegree.get(k) ?? 0) + 1);
      }
    }
  }
  let segments = 0;
  for (const road of city.roads) {
    if (++segments % 64 === 0) yield;
    if (!road.points || road.points.length < 2) continue;
    const isElev = Boolean(road.bridge || (road.layer ?? 0) > 0);
    const isTun = Boolean(road.tunnel || (road.layer ?? 0) < 0);
    if (isElev || isTun) {
      // Open transverse perimeter fences/walls across bridge, viaduct, footbridge, and tunnel touchdown ramps
      // (e.g. West Kowloon Austin Road West ramp r859737031/r859737032 blocked by fence s809557087),
      // while `transverseOnly` preserves parallel viaduct guardrails untouched.
      const degMap = isElev ? elevatedNodeDegree : tunnelNodeDegree;
      const isMotorRamp =
        road.kind === "service" || road.kind === "living_street" || PUBLIC_MOTOR_ROAD_RE.test(road.kind);
      const rampW = Math.max(isMotorRamp ? 7.6 : 3.6, roadWidth(road.kind, road.widthM));
      const rampClearWidth = isMotorRamp ? rampW + 2.4 : rampW + 1.2;
      const checkToe = (endPt: [number, number], innerPt: [number, number]) => {
        const k = nodeKey(endPt);
        const continuesAloft = (degMap.get(k) ?? 0) >= 2 && !groundNodes.has(k);
        if (continuesAloft) return;
        const vx = endPt[0] - innerPt[0], vz = endPt[1] - innerPt[1];
        const vLen = Math.hypot(vx, vz);
        if (!Number.isFinite(vLen) || vLen < 0.1) return;
        const ux = vx / vLen, uz = vz / vLen;
        const backM = Math.min(8.5, vLen);
        const fwdM = 10.5;
        const sx = endPt[0] - ux * backM, sz = endPt[1] - uz * backM;
        addSegment({ x: sx, z: sz, dx: ux * (backM + fwdM), dz: uz * (backM + fwdM), width: rampClearWidth, transverseOnly: true });
      };
      checkToe(road.points[0]!, road.points[1]!);
      checkToe(road.points.at(-1)!, road.points[road.points.length - 2]!);
      continue;
    }
    if ((road.layer ?? 0) !== 0 ||
        (road.kind !== "service" && road.kind !== "living_street" && !PUBLIC_MOTOR_ROAD_RE.test(road.kind))) continue;
    const width = roadWidth(road.kind, road.widthM);
    for (let i = 1; i < road.points.length; i++) {
      if (++segments % 128 === 0) yield;
      const [x, z] = road.points[i - 1]!, [bx, bz] = road.points[i]!;
      if (!Number.isFinite(x + z + bx + bz)) continue;
      addSegment({ x, z, dx: bx - x, dz: bz - z, width });
    }
  }
  const distSqToRoadSeg = (px: number, pz: number, road: Segment): number => {
    const l2 = road.dx * road.dx + road.dz * road.dz;
    const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((px - road.x) * road.dx + (pz - road.z) * road.dz) / l2)) : 0;
    const rx = road.x + road.dx * t;
    const rz = road.z + road.dz * t;
    return (px - rx) ** 2 + (pz - rz) ** 2;
  };
  const streetLines: NonNullable<SliceCity["streetLines"]> = [];
  for (const line of city.streetLines) {
    yield;
    if (line.kind === "hedge") { streetLines.push(line); continue; }
    type Point = [number, number];
    const runs: Point[][] = [];
    let changed = false;
    for (const points of line.runs ?? [line.points]) {
      let run: Point[] = [];
      for (let i = 1; i < points.length; i++) {
        const [x, z] = points[i - 1]!, [bx, bz] = points[i]!;
        const dx = bx - x, dz = bz - z, length = Math.hypot(dx, dz);
        if (!Number.isFinite(length) || length === 0) continue;
        const nearby = new Set<Segment>();
        for (let gx = Math.floor(Math.min(x, bx) / cell); gx <= Math.floor(Math.max(x, bx) / cell); gx++) {
          for (let gz = Math.floor(Math.min(z, bz) / cell); gz <= Math.floor(Math.max(z, bz) / cell); gz++) {
            for (const segment of roads.get(`${gx},${gz}`) ?? []) nearby.add(segment);
          }
        }
        const cuts: [number, number][] = [];
        for (const road of nearby) {
          const roadLength = Math.hypot(road.dx, road.dz);
          if (!roadLength) continue;
          const clearance = road.width / 2 + 0.4;
          const clearanceSq = clearance * clearance;
          const cross = dx * road.dz - dz * road.dx;
          if (Math.abs(cross) >= 0.45 * length * roadLength) {
            const ox = road.x - x, oz = road.z - z;
            const at = (ox * road.dz - oz * road.dx) / cross;
            const streetAt = (ox * dz - oz * dx) / cross;
            if (streetAt >= -0.05 && streetAt <= 1.05) {
              const gap = clearance * roadLength / Math.abs(cross);
              if (at + gap > 0 && at - gap < 1) cuts.push([Math.max(0, at - gap), Math.min(1, at + gap)]);
              continue;
            }
          }
          if (road.transverseOnly) continue;
          // Also cut oblique, acute-angle, or short segments whose body/endpoints intrude inside
          // the ground motor carriageway (e.g. viaduct noise walls/rails projected onto an underpass),
          // while leaving legitimate roadside rails outside `road.width / 2 + 0.4` completely untouched.
          if (
            Math.max(x, bx) < Math.min(road.x, road.x + road.dx) - clearance ||
            Math.min(x, bx) > Math.max(road.x, road.x + road.dx) + clearance ||
            Math.max(z, bz) < Math.min(road.z, road.z + road.dz) - clearance ||
            Math.min(z, bz) > Math.max(road.z, road.z + road.dz) + clearance
          ) continue;
          const steps = Math.max(2, Math.ceil(length / 1.0));
          let inStart = -1;
          for (let s = 0; s <= steps; s++) {
            const t = s / steps;
            const inside = distSqToRoadSeg(x + dx * t, z + dz * t, road) < clearanceSq;
            if (inside && inStart < 0) inStart = Math.max(0, (s - 1) / steps);
            else if (!inside && inStart >= 0) {
              cuts.push([inStart, Math.min(1, t)]);
              inStart = -1;
            }
          }
          if (inStart >= 0) cuts.push([inStart, 1]);
        }
        const emit = (from: number, to: number) => {
          if (to <= from) return;
          if (!run.length) {
            run = [[x + dx * from, z + dz * from]];
            runs.push(run);
          }
          run.push([x + dx * to, z + dz * to]);
        };
        const mergedCuts: [number, number][] = [];
        const minStubFrac = 2.5 / length;
        for (const [start, end] of cuts.sort((a, b) => a[0] - b[0])) {
          if (end <= start) continue;
          const prev = mergedCuts.at(-1);
          if (prev && start - prev[1] <= minStubFrac) {
            prev[1] = Math.max(prev[1], end);
          } else {
            mergedCuts.push([start, end]);
          }
        }
        let cursor = 0;
        for (const [start, end] of mergedCuts) {
          if (end <= cursor) continue;
          emit(cursor, start);
          cursor = end;
          run = [];
          changed = true;
        }
        emit(cursor, 1);
      }
    }
    streetLines.push(changed ? { ...line, runs } : line);
  }
  return { ...city, streetLines };
}

function finishSnapshotSteps<T>(steps: Generator<void, T, void>): T {
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

export function clearGroundRoadGuardRails(city: SliceCity): SliceCity {
  return finishSnapshotSteps(clearGroundRoadGuardRailsSteps(city));
}

/** Build off the published city, then publish all layers together. */
export function* createCitySceneSnapshotSteps(
  base: SliceCity,
  detailTiles: readonly SliceCity[],
  revision: number,
  centerKey: string,
): Generator<void, CitySceneSnapshot, void> {
  yield;
  const rawDetailCity = mergeFullCityTiles(createEmptySliceCity(), detailTiles);
  yield;
  const rawCity = mergeFullCityTiles(base, detailTiles);
  const keepBuilding = yield* createRoadBuildingFilterSteps(rawCity.roads);
  const canopy = new CanopyClearance();
  const buildings: SliceBuilding[] = [];
  for (let i = 0; i < rawCity.buildings.length; i++) {
    if (i % 64 === 0) yield;
    const building = rawCity.buildings[i]!;
    canopy.add(building);
    if (keepBuilding(building)) {
      buildings.push(building);
    }
  }
  const city = yield* clearGroundRoadGuardRailsSteps({ ...rawCity, buildings });
  const detailBuildings: SliceBuilding[] = [];
  for (let i = 0; i < rawDetailCity.buildings.length; i++) {
    if (i % 64 === 0) yield;
    const building = rawDetailCity.buildings[i]!;
    if (keepBuilding(building)) detailBuildings.push(building);
  }
  const detailCity: SliceCity = { ...rawDetailCity, buildings: detailBuildings };
  return Object.freeze({
    revision,
    centerKey,
    city,
    detailCity,
    canopy, sourceBuildings: rawCity.buildings,
    buildingIds: new Set(city.buildings.map((item) => item.id)),
    roadIds: new Set(city.roads.map((item) => item.id)),
    fixtureIds: new Set((city.fixtures ?? []).map((item) => item.id)),
    greenAreaIds: new Set((city.greenAreas ?? []).map((item) => item.id)),
    waterwayIds: new Set((city.waterways ?? []).map((item) => item.id)),
    streetLineIds: new Set((city.streetLines ?? []).map((item) => item.id)),
  });
}

export function createCitySceneSnapshot(
  base: SliceCity,
  detailTiles: readonly SliceCity[],
  revision: number,
  centerKey: string,
): CitySceneSnapshot {
  return finishSnapshotSteps(createCitySceneSnapshotSteps(base, detailTiles, revision, centerKey));
}
