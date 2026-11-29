import type { SliceCity } from "../cityData";
import { planSmartExplorationRoute, type CongestionZone, type Position, type RouteMode, type RouteStrategy } from "./explorationRoute";

type Request = {
  baseUrl: string;
  keys: string[];
  from: Position;
  to: Position;
  mode: RouteMode;
  strategy?: RouteStrategy;
  congestion?: CongestionZone[];
};

async function roadsFor(baseUrl: string, key: string) {
  try {
    const response = await fetch(new URL(`world2/cities/full/tiles/${key.replace(",", "_")}.json.gz`, baseUrl));
    if (!response.ok) return [];
    const buffer = await response.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const raw = bytes[0] === 0x1f && bytes[1] === 0x8b
      ? await new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip"))).text()
      : new TextDecoder().decode(bytes);
    const tile = JSON.parse(raw) as SliceCity;
    const underground = new Set((tile.underground ?? []).filter((part) => /^(road|pedestrian)_tunnel$/.test(part.kind)).map((part) => part.osmId));
    return tile.roads.filter((road) => !underground.has(road.osmId));
  } catch {
    return [];
  }
}

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    const roads: SliceCity["roads"] = [];
    for (let i = 0; i < data.keys.length; i += 5) {
      const group = await Promise.all(data.keys.slice(i, i + 5).map((key) => roadsFor(data.baseUrl, key)));
      for (const tile of group) roads.push(...tile);
    }
    const result = planSmartExplorationRoute(roads, data.from, data.to, data.mode, data.strategy ?? "fastest", data.congestion ?? [], 450);
    self.postMessage({ path: result.path, distanceM: result.distanceM, etaSec: result.etaSec, strategy: result.strategy });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "无法规划路线" });
  }
};
