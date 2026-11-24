// Drop a world2 position onto the 1.0 miniature, and turn a nearby
// offset into the heading-up radar (forward is up, right is right).

import { enuToLatLon, latLonToEnu } from "../cityData";
import { MINI_FIT } from "../data/shenzhenWide";

/** Same origin the citywide layer is generated against. */
export const MAP_ORIGIN = { lat: 22.54875, lon: 113.9515 };

/** Written every frame by the street loop. Both maps read this, so a hot reload of the widget cannot freeze the player dot. */
export const livePose = { x: 0, z: 0, yaw: Math.PI };

export function setLivePose(x: number, z: number, yaw: number): void {
  livePose.x = x;
  livePose.z = z;
  livePose.yaw = yaw;
}

export function enuToMini(x: number, z: number): { x: number; z: number } {
  const [lat, lon] = enuToLatLon(x, z, MAP_ORIGIN);
  const lat0 = lat - MINI_FIT.lat[0];
  const lon0 = lon - MINI_FIT.lon[0];
  const a1 = MINI_FIT.lat[1];
  const a2 = MINI_FIT.lat[2];
  const b1 = MINI_FIT.lon[1];
  const b2 = MINI_FIT.lon[2];
  const det = a1 * b2 - a2 * b1 || 1;
  return {
    x: (lat0 * b2 - a2 * lon0) / det,
    z: (a1 * lon0 - lat0 * b1) / det,
  };
}

export function miniToEnu(x: number, z: number): { x: number; z: number } {
  const lat = MINI_FIT.lat[0] + MINI_FIT.lat[1] * x + MINI_FIT.lat[2] * z;
  const lon = MINI_FIT.lon[0] + MINI_FIT.lon[1] * x + MINI_FIT.lon[2] * z;
  const [ex, ez] = latLonToEnu(lat, lon, MAP_ORIGIN);
  return { x: ex, z: ez };
}

/** Camera yaw: forward is (-sin yaw, -cos yaw), x east, z south. */
export function radarOffset(dx: number, dz: number, yaw: number): { right: number; forward: number } {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  return { right: dx * rx + dz * rz, forward: dx * fx + dz * fz };
}

type AtlasCity = "sz" | "hk" | "hz";

// The kilometre origins used by gen_shenzhen_wide.py and gen_city_pins.py.
const kmOrigins = {
  sz: [22.620634178936594, 114.03897557673447],
  hk: [22.2935, 114.1700],
  hz: [23.0870, 114.3970],
} as const;

export function atlasKmToWorld(city: AtlasCity, east: number, south: number) {
  const [lat, lon] = kmOrigins[city];
  const [x, z] = latLonToEnu(lat - south / 110.57, lon + east / (111.32 * Math.cos(lat * Math.PI / 180)), MAP_ORIGIN);
  return { x, z };
}

// Same centre magnification as tools/terrain/proj.py, used by the 1.0 map.
const projections = {
  hk: { lat: 22.37, lon: 114.13, x: 7.18, z: 2.63, scale: 1.12,
    bumps: [[22.293,114.169,1.5,3.2],[22.322,114.175,.6,3],[22.28,114.18,.5,2.5],[22.283,114.157,.7,1.6]] },
  hz: { lat: 23.09, lon: 114.35, x: -6.23, z: -8.87, scale: .5,
    bumps: [[23.095,114.4,2.2,6.5],[23.045,114.32,1,6],[22.78,114.49,1.2,7],[22.65,114.8,1,7]] },
} as const;

export function worldToAtlas(city: AtlasCity, x: number, z: number) {
  if (city === "sz") return enuToMini(x, z);
  const [lat, lon] = enuToLatLon(x, z, MAP_ORIGIN);
  const projection = projections[city];
  const lonScale = 111.32 * Math.cos(projection.lat * Math.PI / 180);
  let east = (lon - projection.lon) * lonScale;
  let south = (projection.lat - lat) * 110.57;
  for (const [centerLat, centerLon, strength, radius] of projection.bumps) {
    const dx = (lon - centerLon) * lonScale;
    const dz = (centerLat - lat) * 110.57;
    const factor = strength * Math.exp(-(dx * dx + dz * dz) / (radius * radius));
    east += dx * factor;
    south += dz * factor;
  }
  return { x: projection.x + east * projection.scale, z: projection.z + south * projection.scale };
}
