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
function filterRoadBlockingBuildings(
  buildings: readonly SliceBuilding[],
  roads: readonly SliceRoad[],
): SliceBuilding[] {
  if (!buildings.length || !roads.length) return buildings as SliceBuilding[];
  const CELL = 32;
  const roadGrid = new Map<string, Array<[number, number, number]>>();
  const addSample = (x: number, z: number, halfW: number) => {
    const k = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    const bucket = roadGrid.get(k);
    if (bucket) bucket.push([x, z, halfW]);
    else roadGrid.set(k, [[x, z, halfW]]);
  };
  for (let i = 0; i < roads.length; i++) {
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
      }
    }
  }
  if (!roadGrid.size) return buildings as SliceBuilding[];

  return buildings.filter((b) => {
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
    const bCx = (minX + maxX) * 0.5;
    const bCz = (minZ + maxZ) * 0.5;
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const bucket = roadGrid.get(`${gx},${gz}`);
        if (!bucket) continue;
        for (let k = 0; k < bucket.length; k++) {
          const [px, pz, halfW] = bucket[k]!;
          if (px < minX - halfW || px > maxX + halfW || pz < minZ - halfW || pz > maxZ + halfW) continue;
          if (pointInRing(px, pz, b.footprint)) return false;
          // Also strip tiny roadside utility sheds (< 18m span) whose center falls inside the road carriageway
          if ((maxX - minX) < 18 && (maxZ - minZ) < 18 && Math.hypot(bCx - px, bCz - pz) < halfW + 2.0) return false;
        }
      }
    }
    return true;
  });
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

export function createCitySceneSnapshot(
  base: SliceCity,
  detailTiles: readonly SliceCity[],
  revision: number,
  centerKey: string,
): CitySceneSnapshot {
  const rawDetailCity = mergeFullCityTiles(createEmptySliceCity(), detailTiles);
  const rawCity = mergeFullCityTiles(base, detailTiles);
  const city: SliceCity = {
    ...rawCity,
    buildings: filterRoadBlockingBuildings(rawCity.buildings, rawCity.roads),
  };
  const detailCity: SliceCity = {
    ...rawDetailCity,
    buildings: filterRoadBlockingBuildings(rawDetailCity.buildings, rawCity.roads),
  };
  return Object.freeze({
    revision,
    centerKey,
    city,
    detailCity,
    buildingIds: new Set(city.buildings.map((item) => item.id)),
    roadIds: new Set(city.roads.map((item) => item.id)),
    fixtureIds: new Set((city.fixtures ?? []).map((item) => item.id)),
    greenAreaIds: new Set((city.greenAreas ?? []).map((item) => item.id)),
    waterwayIds: new Set((city.waterways ?? []).map((item) => item.id)),
    streetLineIds: new Set((city.streetLines ?? []).map((item) => item.id)),
  });
}
