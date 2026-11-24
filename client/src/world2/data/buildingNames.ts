import { buildingDisplayName, fetchGzipBytes, type SliceCity, type WorldRegionId } from "../cityData";

type NameRecord = [name: string, x: number, z: number, source: "osm" | "osm-address" | "overture" | "landsd-hk", sourceId: string, simplifiedName: string];
type BuildingNames = Record<string, NameRecord>;
const regionalNames = new Map<WorldRegionId, Promise<BuildingNames>>();

export function loadBuildingNames(region: WorldRegionId) {
  const cached = regionalNames.get(region);
  if (cached) return cached;
  const pending = fetchGzipBytes(`world2/cities/building-names/${region}.json.gz`, "建筑实名数据")
    .then((bytes) => JSON.parse(new TextDecoder().decode(bytes)) as BuildingNames)
    .catch((error: unknown) => {
      console.warn("[world2] 建筑补充名称暂不可用", error);
      regionalNames.delete(region);
      return {};
    });
  regionalNames.set(region, pending);
  return pending;
}

export function applyBuildingNames(city: SliceCity, names: BuildingNames): SliceCity {
  return { ...city, buildings: city.buildings.map((building) => {
    const entry = names[building.id];
    if (!entry || (entry[3] !== "osm" && buildingDisplayName(building))) return building;
    return { ...building, name: entry[0] };
  }) };
}
