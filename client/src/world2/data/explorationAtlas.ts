import { buildingDisplayName, fetchGzipBytes, loadFullCityTile, type SliceCity, type WorldRegionId } from "../cityData";
import { loadBuildingNames } from "./buildingNames";

export const REGION_NAMES: Record<WorldRegionId, string> = {
  sz: "深圳", hk: "香港", hz: "惠州", gz: "广州", dg: "东莞", fs: "佛山",
  zh: "珠海", zs: "中山", jm: "江门", zq: "肇庆", mo: "澳门",
};

export type PlaceKind = "road" | "building" | "station" | "place";
export type NamedPlace = { name: string; x: number; z: number; kind: PlaceKind; simplifiedName?: string };
export type MapPoint = [number, number];
export type MapBounds = [west: number, north: number, east: number, south: number];
export type AtlasRegion = { bounds: MapBounds; outline: MapPoint[][]; cells: string[] };
type OverviewRun = [kind: string, ...points: MapPoint[]];
type NameRow = [name: string, x: number, z: number, kind: PlaceKind, simplifiedName?: string];

async function load<T>(file: string): Promise<T> {
  const bytes = await fetchGzipBytes(`world2/cities/exploration/${file}.json.gz`, "城市探索地图");
  return JSON.parse(new TextDecoder().decode(bytes)) as T;
}

let regions: Promise<Record<WorldRegionId, AtlasRegion>> | undefined;
export function loadAtlasRegions() {
  return regions ??= load<Record<WorldRegionId, AtlasRegion>>("regions").catch((error: unknown) => {
    regions = undefined;
    throw error;
  });
}

export async function loadCityNames(region: WorldRegionId) {
  const [rows, buildings] = await Promise.all([load<NameRow[]>(`${region}-names`), loadBuildingNames(region)]);
  const places = rows.flatMap(([name, x, z, kind, simplifiedName]): NamedPlace[] =>
    kind === "building" && !buildingDisplayName({ name }) ? [] : [{ name, x, z, kind, simplifiedName }]);
  for (const [name, x, z, , , simplifiedName] of Object.values(buildings)) {
    places.push({ name, x, z, kind: "building", simplifiedName });
  }
  return places;
}

export function loadOverviewRoads(region: WorldRegionId) {
  return load<OverviewRun[]>(`${region}-roads`);
}

const CELL_SIZE = 2_000;
export function mapCellKeys(bounds: MapBounds, known: ReadonlySet<string>, limit: number): string[] | null {
  const [west, north, east, south] = bounds;
  const left = Math.floor(west / CELL_SIZE), right = Math.floor(east / CELL_SIZE);
  const top = Math.floor(north / CELL_SIZE), bottom = Math.floor(south / CELL_SIZE);
  if ((right - left + 1) * (bottom - top + 1) > limit) return null;
  const result: string[] = [];
  for (let x = left; x <= right; x++) for (let z = top; z <= bottom; z++) {
    const key = `${x},${z}`;
    if (known.has(key)) result.push(key);
  }
  return result;
}

// Navigation and map previews load only roads/geometry for the requested
// cells. Bound the preview cache independently of nearby 3D scene streaming.
const mapTiles = new Map<string, Promise<SliceCity>>();
export function loadMapTile(key: string) {
  const cached = mapTiles.get(key);
  if (cached) {
    mapTiles.delete(key);
    mapTiles.set(key, cached);
    return cached;
  }
  const pending = loadFullCityTile(key).catch((error: unknown) => {
    if (mapTiles.get(key) === pending) mapTiles.delete(key);
    throw error;
  });
  mapTiles.set(key, pending);
  while (mapTiles.size > 16) mapTiles.delete(mapTiles.keys().next().value!);
  return pending;
}

export function rankAtlasSearch<T extends { name: string; x: number; z: number; kind?: string; simplifiedName?: string }>(
  sources: readonly T[], query: string, focus: { x: number; z: number }, max = 30,
): T[] {
  const term = query.normalize("NFKC").trim().toLowerCase();
  if (!term) return [];
  const candidates = sources.flatMap((place) => {
    const names = [place.name, place.simplifiedName].filter((name): name is string => Boolean(name));
    const order = names.reduce((best, raw) => {
      const name = raw.normalize("NFKC").toLowerCase();
      const offset = name.indexOf(term);
      return offset < 0 ? best : Math.min(best, name === term ? 0 : offset === 0 ? 1 : 2);
    }, Infinity);
    if (!Number.isFinite(order)) return [];
    return [{ place, order,
      distance: Math.hypot(place.x - focus.x, place.z - focus.z) }];
  }).sort((a, b) => a.order - b.order || a.distance - b.distance);
  const chosen: T[] = [];
  for (const { place } of candidates) {
    if (chosen.some((a) => a.name === place.name && Math.hypot(a.x - place.x, a.z - place.z) < 320)) continue;
    chosen.push(place);
    if (chosen.length === max) break;
  }
  return chosen;
}
