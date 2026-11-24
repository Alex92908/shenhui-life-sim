import { buildingDisplayName, createEmptySliceCity, mergeFullCityTiles, type SliceCity } from "./cityData";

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
  const detailCity = mergeFullCityTiles(createEmptySliceCity(), detailTiles);
  const city = mergeFullCityTiles(base, detailTiles);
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
