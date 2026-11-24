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
