import { fetchGzipBytes, type WorldRegionId } from "../cityData";
import type { AirportSite } from "./baoanAirport";
import { SHENZHEN_FERRY_DOCKS, SHENZHEN_FERRY_FARE, shenzhenFerryRoute } from "./shenzhenFerry";
import { nearestCoastalLand } from "../render/mappedCoast";

type Point = [number, number];
type RawDock = { name: string; berth: Point; approach?: Point };
type RawFerry = {
  name: string;
  fare: number;
  stops: [RawDock, RawDock];
  path: Point[];
};
type HubData = {
  airports: Partial<Record<WorldRegionId, AirportSite>>;
  ferries: Partial<Record<WorldRegionId, RawFerry>>;
};
type Dock = { name: string; x: number; z: number; berth: readonly [number, number] };

export type FerryService = { name: string; fare: number; stops: readonly [Dock, Dock]; path: Point[] };
export const SHENZHEN_FERRY: FerryService = {
  name: "盐田—南澳客船", fare: SHENZHEN_FERRY_FARE, stops: SHENZHEN_FERRY_DOCKS, path: shenzhenFerryRoute(0),
};

export const nearestFerryDock = (service: FerryService, x: number, z: number): 0 | 1 =>
  Math.hypot(x - service.stops[0].x, z - service.stops[0].z) <= Math.hypot(x - service.stops[1].x, z - service.stops[1].z) ? 0 : 1;
export const ferryPathFrom = (service: FerryService, from: 0 | 1) => from === 0 ? service.path : [...service.path].reverse();

export async function loadRegionalHubs(region: WorldRegionId, shore: Parameters<typeof nearestCoastalLand>[0]) {
  if (region === "sz") return { airport: null, ferry: SHENZHEN_FERRY };
  try {
    const bytes = await fetchGzipBytes("world2/cities/transit/hubs.json.gz", "区域客运枢纽");
    const data = JSON.parse(new TextDecoder().decode(bytes)) as HubData;
    const raw = data.ferries[region];
    let ferry: FerryService | null = null;
    if (raw) {
      const dock = (i: 0 | 1): Dock | null => {
        const { name, berth, approach } = raw.stops[i];
        if (approach) {
          const land = nearestCoastalLand(shore, ...approach);
          return land && Math.hypot(land.x - approach[0], land.z - approach[1]) < 6 ? { name, berth, ...land } : null;
        }
        const next = raw.path[i === 0 ? 1 : raw.path.length - 2]!;
        const dx = berth[0] - next[0], dz = berth[1] - next[1];
        const span = Math.hypot(dx, dz) || 1;
        const x = berth[0] + dx * 12 / span, z = berth[1] + dz * 12 / span;
        const land = nearestCoastalLand(shore, x, z);
        return land && Math.hypot(land.x - berth[0], land.z - berth[1]) < 160 ? { name, berth, ...land } : null;
      };
      const first = dock(0), last = dock(1);
      if (first && last) ferry = { ...raw, stops: [first, last] };
    }
    return { airport: data.airports[region] ?? null, ferry };
  } catch (error) {
    console.warn("[world2] 区域客运枢纽暂不可用", error);
    return { airport: null, ferry: null };
  }
}
