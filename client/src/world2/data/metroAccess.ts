import { fetchGzipBytes, type SliceBuilding, type WorldRegionId } from "../cityData";

export type RailService = "metro" | "intercity";
const INTERCITY_RAIL_REGIONS = new Set<WorldRegionId>(["zh", "zs", "jm"]);

/** Zhuhai, Zhongshan and Jiangmen passenger rail in this pack is Guangzhu intercity, not a metro. */
export function railService(region: string): RailService {
  return INTERCITY_RAIL_REGIONS.has(region as WorldRegionId) ? "intercity" : "metro";
}

export function railServiceCopy(service: RailService) {
  const intercity = service === "intercity";
  return {
    mark: intercity ? "🚄" : "🚇",
    ride: intercity ? "乘坐城际" : "乘坐地铁",
    network: intercity ? "城际铁路" : "轨道交通",
    gateVerb: intercity ? "检票进站" : "刷卡过闸",
    passed: intercity ? "已检票 · 沿通道前往站台" : "已过闸 · 沿楼梯前往站台",
    toGate: intercity ? "沿通道前往站厅，到检票口检票" : "沿通道前往站厅，到闸机刷卡",
    hallPending: intercity ? "沿通道前往检票口" : "沿通道前往闸机",
    liftTitle: intercity ? "城际无障碍直梯" : "地铁无障碍直梯",
    boarding: intercity ? "城际候车" : "地铁候车",
    search: intercity ? "搜索地点或城际站" : "搜索地点或地铁站",
    mapButton: intercity ? "打开城际线路" : "打开地铁线路图",
    barrier: intercity ? "城际检票口" : "地铁闸机挡板",
    hallSign: intercity ? "← 票务服务  ·  检票口 →" : "← 票务服务  ·  安检及闸机 →",
    security: intercity ? "从站厅检票口进入候车区，沿通道前往站台。" : "从站厅闸机进入付费区，沿通道前往站台。",
  };
}

export type MetroGrade = "underground" | "surface" | "elevated";
type MetroExit = [id: number, x: number, z: number, ref: string];
type TrackPoint = [x: number, z: number, y: number];

type Station = {
  x: number; z: number;
  levels: Record<string, [height: number, yaw: number]>;
  entrances: MetroExit[];
  linePoints?: Record<string, [x: number, z: number]>;
};

export interface MetroAccessData {
  stations: Record<string, Station>;
  connections: Record<string, [line: string, points: TrackPoint[]]>;
  parallelConnections?: Record<string, Record<string, TrackPoint[]>>;
  /** One code per edge in the canonical stop order. U tunnel, B bridge,
   * S open surface, ? no unambiguous structure tag. Never a depth. */
  trackCover?: Record<string, Record<string, string>>;
}

export interface StationAccess {
  id: string; x: number; z: number; ref: string; station: string;
  grade: MetroGrade; height: number; yaw: number; line?: string; mapped: boolean;
}

export const EMPTY_METRO_ACCESS: MetroAccessData = { stations: {}, connections: {} };
export function stationName(name: string, data?: MetroAccessData | null) {
  if (data?.stations[name]) return name;
  const short = name.replace(/站$/, "");
  return data?.stations[`${name}站`] ? `${name}站` : short;
}
export const metroStationLabel = (name: string) => name.endsWith("站") ? name : `${name}站`;
export const metroGrade = (y: number): MetroGrade => y < -2 ? "underground" : y > 2.5 ? "elevated" : "surface";
export const metroEntryAction = (grade: MetroGrade) => grade === "underground" ? "下楼进站" : grade === "elevated" ? "上楼进站" : "进站";

export function elevatedStationBuilding(data: MetroAccessData, building: SliceBuilding) {
  if (!building.name?.endsWith("站") || building.footprint.length < 4) return null;
  const name = stationName(building.name.replace(/地铁站$/, "站"), data);
  const stop = data.stations[name];
  const level = Object.values(stop?.levels ?? {}).find(([height]) => height > 2.5);
  if (!stop || !level) return null;
  const [height, yaw] = level;
  const sx = Math.sin(yaw), cz = Math.cos(yaw);
  let left = Infinity, right = -Infinity, start = Infinity, end = -Infinity;
  for (const [x, z] of building.footprint) {
    const dx = x - stop.x, dz = z - stop.z;
    const across = dx * cz - dz * sx, along = dx * sx + dz * cz;
    left = Math.min(left, across); right = Math.max(right, across);
    start = Math.min(start, along); end = Math.max(end, along);
  }
  if (left > 14 || right < -14 || right - left > 42 || start > 95 || end < -95 || end - start < 35) return null;
  const along = (start + end) / 2;
  return { id: building.id, name, x: stop.x + sx * along, z: stop.z + cz * along, height, yaw,
    length: Math.min(180, end - start), left: Math.max(-21, Math.min(-5, left)), right: Math.min(21, Math.max(5, right)) };
}

let pending: Promise<MetroAccessData | null> | undefined;
export function loadShenzhenMetroAccess(): Promise<MetroAccessData | null> {
  return pending ??= fetchGzipBytes("world2/cities/shenzhen-metro-access.json.gz", "深圳地铁进站数据")
    .then((data) => JSON.parse(new TextDecoder().decode(data)) as MetroAccessData)
    .catch((error: unknown) => {
      console.warn("[world2] 深圳轨道地形数据暂不可用", error);
      pending = undefined;
      return null;
    });
}

export async function loadRegionalRail(region: WorldRegionId): Promise<MetroAccessData | null> {
  try {
    const bytes = await fetchGzipBytes(`world2/cities/transit/${region}-rail.json.gz`, "区域轨道交通");
    return JSON.parse(new TextDecoder().decode(bytes)) as MetroAccessData;
  } catch (error) {
    console.warn(`[world2] ${region} 轨道数据暂不可用`, error);
    return null;
  }
}

/** Direct services from the current platform, along mapped rail connections. */
export function regionalRailDestinations(data: MetroAccessData, from: string, line: string) {
  const adjacency = new Map<string, string[]>();
  for (const [key, [service]] of Object.entries(data.connections)) {
    if (service !== line && !data.parallelConnections?.[key]?.[line]) continue;
    const [a, b] = key.split("|");
    if (!a || !b) continue;
    adjacency.set(a, [...adjacency.get(a) ?? [], b]);
    adjacency.set(b, [...adjacency.get(b) ?? [], a]);
  }
  const paths = new Map<string, string[]>([[from, [from]]]);
  for (const [name, stops] of paths) {
    for (const next of adjacency.get(name) ?? []) {
      if (!paths.has(next)) paths.set(next, [...stops, next]);
    }
  }
  paths.delete(from);
  return paths;
}

export function stationAccess(data: MetroAccessData, name: string, fallback: { x: number; z: number }, line?: string): StationAccess[] {
  name = stationName(name, data);
  const station = data.stations[name];
  const levels = Object.keys(station?.levels ?? {});
  const primary = line && station?.levels[line] ? line : levels[0];
  const choices = !line && primary ? [primary, ...Object.keys(station?.linePoints ?? {}).filter((key) => key !== primary)] : [primary];
  return choices.flatMap<StationAccess>((selectedLine) => {
    const [height, yaw] = (selectedLine && station?.levels[selectedLine]) || [-13.8, 0];
    const base = { station: name, grade: metroGrade(height), height, yaw, line: selectedLine };
    const point = selectedLine ? station?.linePoints?.[selectedLine] : undefined;
    const estimated = point ? { x: point[0], z: point[1] } : (station ?? fallback);
    if (!station?.entrances.length || (point && (selectedLine !== "穗深城际" || levels.length > 1))) {
      return [{ ...base, x: estimated.x, z: estimated.z, id: `station:${name}:${selectedLine ?? ""}`, ref: "", mapped: false }];
    }
    return station.entrances.map(([id, x, z, ref]) => ({ ...base, x, z, ref, id: `ug${id}`, mapped: true }));
  });
}

export function metroTrackPlan(data: MetroAccessData, stops: readonly { name: string; x: number; z: number }[], preferredLine?: string) {
  const profile: TrackPoint[] = [];
  const cover: string[] = [];
  const stopIndices: number[] = [];
  const lines: (string | undefined)[] = [];
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1]!, b = stops[i]!;
    const aName = stationName(a.name, data), bName = stationName(b.name, data);
    const reverse = aName > bName;
    const key = reverse ? `${bName}|${aName}` : `${aName}|${bName}`;
    const defaultLink = data.connections[key];
    const parallel = preferredLine && data.parallelConnections?.[key]?.[preferredLine];
    const link = parallel ? [preferredLine, parallel] as const : defaultLink;
    const line = link?.[0];
    lines.push(line);
    const startHeight = stationAccess(data, aName, a, line)[0]!.height;
    const endHeight = stationAccess(data, bName, b, line)[0]!.height;
    const points: TrackPoint[] = link
      ? (reverse ? [...link[1]].reverse() : link[1]).map(([x, z, y]) => [x, z, y])
      : [[a.x, a.z, startHeight], [b.x, b.z, endHeight]];
    points[0]![2] = startHeight;
    points[points.length - 1]![2] = endHeight;
    const tags = line && data.trackCover?.[key]?.[line];
    for (const [j,point] of points.entries()) {
      const previous = profile.at(-1);
      if (previous && Math.hypot(previous[0] - point[0], previous[1] - point[1]) < 0.25) continue;
      // A join between two different platform points has no source edge.
      if (previous) cover.push(j && tags?.length === points.length-1
        ? tags[reverse ? points.length-1-j : j-1]! : "?");
      profile.push(point);
    }
    if (i < stops.length-1 && link) stopIndices.push(profile.length-1);
  }
  const original = profile.map((point) => point[2]);
  const along = [0];
  for (let i = 1; i < profile.length; i++) {
    const a = profile[i - 1]!, b = profile[i]!;
    along.push(along[i - 1]! + Math.hypot(a[0] - b[0], a[1] - b[1]));
  }
  const platforms = new Set(stopIndices);
  const portals = new Set<number>();
  for (let i=1; i<cover.length; i++) {
    const a=cover[i-1]!, b=cover[i]!;
    if (!platforms.has(i) && a!=="?" && b!=="?" && (a==="U")!==(b==="U")) {
      // Game street datum at a mapped portal. SRTM is the surface above
      // the railway and cannot tell us the track's elevation inside a bore.
      portals.add(i);
      original[i]=profile[i]![2]=0;
    }
  }
  // Blend the grade at portals without making the whole station pair climb.
  // Preserve both station platform heights and the actual XZ rail alignment.
  for (let i = 1; i + 1 < profile.length; i++) {
    if (platforms.has(i) || portals.has(i)) continue;
    let weighted = original[i]!, weight = 1;
    for (const side of [-1, 1]) {
      for (let j = i + side; j >= 0 && j < profile.length; j += side) {
        const d = Math.abs(along[j]! - along[i]!);
        if (d > 58) break;
        const factor = (1 - d / 58) * 0.75;
        weighted += original[j]! * factor;
        weight += factor;
        if (portals.has(j)) break;
      }
    }
    profile[i]![2] = weighted / weight;
  }
  return {
    stopIndices,
    trackCover: cover.join(""),
    path: profile.map(([x, z]): [number, number] => [x, z]),
    altitudes: profile.map((point) => point[2]),
    fromLine: lines[0], toLine: lines.at(-1),
    matchedLine: preferredLine !== undefined && lines.length > 0 && lines.every((line) => line === preferredLine),
  };
}
