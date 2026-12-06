import type { SliceRoad } from "../cityData";
import { roadWidth, sidewalkWidth, isElevatedRoad } from "./roads";
import { ringDistance } from "./shoreGeometry";

export type OutdoorPoint = { x: number; z: number };
export const FISHING_CAST_DISTANCE = 2.6;
export const OUTDOOR_SEARCH_RADIUS = 420;

export function findDiveWater(origin: OutdoorPoint, isWater: (x: number, z: number) => boolean) {
  const offsets = Array.from({ length: 8 }, (_, i) => {
    const angle = i * Math.PI / 4;
    return [Math.sin(angle) * 14, Math.cos(angle) * 14] as const;
  });
  for (let radius = 15; radius <= 240; radius += 8) {
    for (let i = 0; i < 24; i++) {
      const yaw = i * Math.PI / 12;
      const x = origin.x + Math.sin(yaw) * radius, z = origin.z + Math.cos(yaw) * radius;
      if (isWater(x, z) && offsets.every(([dx, dz]) => isWater(x + dx, z + dz))) return { x, z, yaw };
    }
  }
  return null;
}

export function findOutdoorVenue(
  mode: "camping" | "wild_fishing",
  origin: OutdoorPoint,
  roads: SliceRoad[],
  isWater: (x: number, z: number) => boolean,
  isBlocked: (x: number, z: number, radius: number) => boolean,
): (OutdoorPoint & { yaw: number }) | null {
  const nearby = roads.filter((road) => !isElevatedRoad(road) && (road.layer ?? 0) === 0 && (!road.tunnel || road.tunnel === "no")).map((road) => ({
    points: road.points,
    clearance: roadWidth(road.kind, road.widthM) / 2 + sidewalkWidth(road.kind),
  }));
  const clear = (x: number, z: number, radius: number) => !isBlocked(x, z, radius) &&
    !nearby.some(({ points, clearance }) => ringDistance(points, x, z, false) < clearance + radius);

  const check = (x: number, z: number) => {
    if (isWater(x, z) || !clear(x, z, mode === "camping" ? 10 : 2.6)) return null;
    if (mode === "camping") {
      for (const dx of [-8, -4, 0, 4, 8]) for (const dz of [-8, -4, 0, 4, 8]) {
        if (isWater(x + dx, z + dz)) return null;
      }
      return { x, z, yaw: 0 };
    }
    for (let i = 0; i < 16; i++) {
      const yaw = i * Math.PI / 8;
      const sin = Math.sin(yaw), cos = Math.cos(yaw);
      if (!isWater(x - sin * FISHING_CAST_DISTANCE, z - cos * FISHING_CAST_DISTANCE)) continue;
      const dry = [-1.65, 0, 1.65].every((right) => [-0.2, 1.2, 2.65].every((back) =>
        !isWater(x + cos * right + sin * back, z - sin * right + cos * back)));
      if (dry) return { x, z, yaw };
    }
    return null;
  };
  for (let radius = 0; radius <= OUTDOOR_SEARCH_RADIUS; radius += mode === "camping" ? 6 : 2) {
    const count = Math.max(1, Math.ceil(Math.PI * radius / (mode === "camping" ? 4 : 1.5)));
    for (let i = 0; i < count; i++) {
      const angle = i * 2 * Math.PI / count;
      const result = check(origin.x + Math.cos(angle) * radius, origin.z + Math.sin(angle) * radius);
      if (result) return result;
    }
  }
  return null;
}
