import { fetchGzipBytes } from "../cityData";

/** One direction of an OSM `route=bus` relation, in mapped stop order. */
export type MappedBusRoute = {
  ref: string;
  name: string;
  stops: [name: string, x: number, z: number][];
};

export type BusHop = { name: string; x: number; z: number; route: string };

const STOP_MATCH_M = 70;

export function normalizeStopName(name: string) {
  return name.normalize("NFKC").replace(/\s+/g, "").replace(/(?:公交站|巴士站|总站|總站)$/u, "");
}

/**
 * Next stops on the same mapped route, in that route's order.
 * A nearer stop on a different route is not a substitute for the next official stop.
 * The sequence stops at the first following stop that is not loaded, so a ride
 * cannot skip an unmapped stop and jump to a later one.
 */
export function officialBusHops(
  from: { name: string; x: number; z: number },
  loaded: readonly { name: string; x: number; z: number }[],
  routes: readonly MappedBusRoute[],
): BusHop[] {
  const fromName = normalizeStopName(from.name);
  if (fromName.length < 2) return [];
  const hops: BusHop[] = [];
  const seen = new Set<string>();
  for (const route of routes) {
    const index = route.stops.findIndex(([name, x, z]) =>
      normalizeStopName(name) === fromName && Math.hypot(x - from.x, z - from.z) <= STOP_MATCH_M);
    if (index < 0) continue;
    const label = [route.ref, route.name].filter(Boolean).join(" ");
    let taken = 0;
    for (const [name, x, z] of route.stops.slice(index + 1)) {
      const key = normalizeStopName(name);
      const match = key.length >= 2
        ? loaded.find((stop) => normalizeStopName(stop.name) === key && Math.hypot(stop.x - x, stop.z - z) <= STOP_MATCH_M)
        : undefined;
      if (!match) break;
      const id = `${label}|${key}`;
      if (seen.has(id) || Math.hypot(match.x - from.x, match.z - from.z) < 40) break;
      seen.add(id);
      hops.push({ name: match.name, x: match.x, z: match.z, route: label });
      if (++taken >= 6) break;
    }
  }
  return hops.slice(0, 9);
}

export type BusRouteAssignment = {
  ref: string;
  name: string;
  terminus: string;
  stops: [name: string, x: number, z: number][];
  nearestStopIdx: number;
};

const BUS_GRID_CELL = 600;

export class BusRouteSpatialIndex {
  private cells = new Map<string, MappedBusRoute[]>();

  constructor(routes: readonly MappedBusRoute[]) {
    for (const route of routes) {
      if (!route.stops.length) continue;
      const seenCells = new Set<string>();
      for (const [, x, z] of route.stops) {
        const key = `${Math.floor(x / BUS_GRID_CELL)},${Math.floor(z / BUS_GRID_CELL)}`;
        if (seenCells.has(key)) continue;
        seenCells.add(key);
        let bucket = this.cells.get(key);
        if (!bucket) {
          bucket = [];
          this.cells.set(key, bucket);
        }
        bucket.push(route);
      }
    }
  }

  /** Find a real passing bus route near (x, z) using O(1) 3x3 cell lookup. */
  pickNear(x: number, z: number, seed = 0, maxDistM = 950): BusRouteAssignment | null {
    const cx = Math.floor(x / BUS_GRID_CELL);
    const cz = Math.floor(z / BUS_GRID_CELL);
    const candidates: Array<{ route: MappedBusRoute; stopIdx: number; dist: number }> = [];
    const seen = new Set<MappedBusRoute>();

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const bucket = this.cells.get(`${cx + dx},${cz + dz}`);
        if (!bucket) continue;
        for (const route of bucket) {
          if (seen.has(route)) continue;
          seen.add(route);
          let bestIdx = -1;
          let bestDist = maxDistM;
          for (let i = 0; i < route.stops.length; i++) {
            const [, sx, sz] = route.stops[i]!;
            const d = Math.hypot(sx - x, sz - z);
            if (d < bestDist) {
              bestDist = d;
              bestIdx = i;
            }
          }
          if (bestIdx >= 0) candidates.push({ route, stopIdx: bestIdx, dist: bestDist });
        }
      }
    }
    if (!candidates.length) return null;
    candidates.sort((a, b) => a.dist - b.dist);
    const pool = candidates.slice(0, Math.min(8, candidates.length));
    const chosen = pool[Math.abs(Math.floor(seed)) % pool.length]!;
    const stops = chosen.route.stops;
    const terminus = stops[stops.length - 1]?.[0] ?? chosen.route.name;
    const ref = chosen.route.ref?.trim() || chosen.route.name?.trim().slice(0, 6) || "公交";
    return {
      ref,
      name: chosen.route.name,
      terminus,
      stops,
      nearestStopIdx: chosen.stopIdx,
    };
  }
}

export async function loadBusRoutes(): Promise<MappedBusRoute[]> {
  try {
    const bytes = await fetchGzipBytes("world2/cities/transit/bus-routes.json.gz", "公交线路站序");
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as { routes?: MappedBusRoute[] };
    return parsed.routes ?? [];
  } catch (error) {
    console.warn("[world2] 公交线路站序暂不可用", error);
    return [];
  }
}
