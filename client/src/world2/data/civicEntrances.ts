import { fetchGzipBytes, type SliceBuilding, type SliceCity, type WorldRegionId } from "../cityData";

type CivicRecord = {
  entrance: SliceBuilding["entrance"] | null;
  venue: [name: string, layout: NonNullable<SliceBuilding["venue"]>["layout"]] | null;
};
type CivicIndex = Record<string, CivicRecord>;

export async function loadCivicEntrances(region: WorldRegionId): Promise<CivicIndex> {
  try {
    const data = await fetchGzipBytes(`world2/cities/civic/${region}.json.gz`, "建筑公共入口");
    return JSON.parse(new TextDecoder().decode(data)) as CivicIndex;
  } catch (error) {
    console.warn("[world2] 建筑入口数据暂不可用", error);
    return {};
  }
}

export function applyCivicEntrances(city: SliceCity, records: CivicIndex): SliceCity {
  return { ...city, buildings: city.buildings.map((building) => {
    const record = records[building.id];
    if (!record) return building;
    const venue = record.venue ? { name: record.venue[0], layout: record.venue[1] } : building.venue;
    return { ...building, entrance: record.entrance ?? building.entrance, venue };
  }) };
}
