/**
 * Fixed Public Security Bureaus & Police Stations across all 11 Greater Bay Area cities.
 *
 * Arrests NEVER turn the arrest street into a temporary police station: police cruisers
 * escort suspects toward the nearest fixed station (or a mapped OSM police station building
 * when one exists nearby), and release / bail ALWAYS exits outside that fixed station's doorway.
 */

import { latLonToEnu, type SliceBuilding, type WorldRegionId } from "../cityData";
import type { EnterableDef } from "../gameplay/interiors";

export interface FixedPoliceStationSpec {
  id: string;
  regionId: WorldRegionId;
  name: string;
  /** Real-world WGS84 coordinates. */
  lat: number;
  lon: number;
}

export interface ResolvedPoliceStation {
  id: string;
  regionId: WorldRegionId;
  name: string;
  x: number;
  z: number;
}

export const FIXED_POLICE_STATIONS: ReadonlyArray<FixedPoliceStationSpec> = [
  // 深圳 (Shenzhen)
  { id: "ps-sz-gaoxin", regionId: "sz", name: "深圳市公安局南山分局 · 高新派出所", lat: 22.5482, lon: 113.9510 },
  { id: "ps-sz-yuehai", regionId: "sz", name: "深圳市公安局南山分局 · 粤海派出所", lat: 22.5364, lon: 113.9438 },
  { id: "ps-sz-futian", regionId: "sz", name: "深圳市公安局福田分局", lat: 22.5411, lon: 114.0544 },
  { id: "ps-sz-luohu", regionId: "sz", name: "深圳市公安局罗湖分局", lat: 22.5484, lon: 114.1318 },
  { id: "ps-sz-baoan", regionId: "sz", name: "深圳市公安局宝安分局", lat: 22.5554, lon: 113.8832 },

  // 香港 (Hong Kong)
  { id: "ps-hk-tst", regionId: "hk", name: "香港警务处 · 尖沙咀警署", lat: 22.3016, lon: 114.1726 },
  { id: "ps-hk-central", regionId: "hk", name: "香港警务处 · 中区警署", lat: 22.2889, lon: 114.1518 },
  { id: "ps-hk-mk", regionId: "hk", name: "香港警务处 · 旺角警署", lat: 22.3220, lon: 114.1695 },

  // 广州 (Guangzhou)
  { id: "ps-gz-tianhe", regionId: "gz", name: "广州市公安局天河分局", lat: 23.1246, lon: 113.3612 },
  { id: "ps-gz-yuexiu", regionId: "gz", name: "广州市公安局越秀分局", lat: 23.1286, lon: 113.2655 },

  // 澳门 (Macau)
  { id: "ps-mo-hq", regionId: "mo", name: "澳门治安警察局总部", lat: 22.1932, lon: 113.5437 },

  // 珠海 (Zhuhai)
  { id: "ps-zh-xiangzhou", regionId: "zh", name: "珠海市公安局香洲分局", lat: 22.2752, lon: 113.5758 },

  // 佛山 (Foshan)
  { id: "ps-fs-chancheng", regionId: "fs", name: "佛山市公安局禅城分局", lat: 23.0218, lon: 113.1216 },

  // 东莞 (Dongguan)
  { id: "ps-dg-nancheng", regionId: "dg", name: "东莞市公安局南城分局", lat: 23.0209, lon: 113.7484 },

  // 中山 (Zhongshan)
  { id: "ps-zs-shiqi", regionId: "zs", name: "中山市公安局石岐分局", lat: 22.5214, lon: 113.3826 },

  // 惠州 (Huizhou)
  { id: "ps-hz-huicheng", regionId: "hz", name: "惠州市公安局惠城分局", lat: 23.1116, lon: 114.4163 },

  // 江门 (Jiangmen)
  { id: "ps-jm-pengjiang", regionId: "jm", name: "江门市公安局蓬江分局", lat: 22.5952, lon: 113.0785 },

  // 肇庆 (Zhaoqing)
  { id: "ps-zq-duanzhou", regionId: "zq", name: "肇庆市公安局端州分局", lat: 23.0472, lon: 112.4822 },
];

const POLICE_NAME_RE = /派出所|公安局|警署|治安警察|交警|特警|police/i;

/** Convert the fixed police stations of a region into world ENU coordinates. */
export function fixedPoliceStationsForRegion(
  regionId: WorldRegionId,
  origin: { lat: number; lon: number },
): ResolvedPoliceStation[] {
  const list = FIXED_POLICE_STATIONS.filter((s) => s.regionId === regionId);
  const src = list.length > 0 ? list : [FIXED_POLICE_STATIONS[0]!];
  return src.map((s) => {
    const [x, z] = latLonToEnu(s.lat, s.lon, origin);
    return { id: s.id, regionId: s.regionId, name: s.name, x, z };
  });
}

/** Build permanent enterable doors for the region's fixed police stations so players can also visit them on foot. */
export function fixedPoliceStationEnterables(
  regionId: WorldRegionId,
  origin: { lat: number; lon: number },
): EnterableDef[] {
  return fixedPoliceStationsForRegion(regionId, origin).map((st) => ({
    id: st.id,
    name: st.name,
    role: "office",
    layout: "policeStation",
    door: { x: st.x, y: 0, z: st.z },
    size: { w: 16, d: 12, h: 4.0 },
  }));
}

/**
 * Find the nearest FIXED Police Station for the current city/position.
 * Prefers a real mapped OSM police station building within 3 km if present in the loaded city;
 * otherwise falls back to the nearest fixed GPS station in `FIXED_POLICE_STATIONS`.
 */
export function resolveNearestPoliceStation(
  regionId: WorldRegionId,
  from: { x: number; z: number },
  origin: { lat: number; lon: number },
  mappedBuildings?: ReadonlyArray<SliceBuilding>,
): ResolvedPoliceStation {
  let bestMapped: ResolvedPoliceStation | null = null;
  let bestMappedDist = 3000;
  if (mappedBuildings) {
    for (const b of mappedBuildings) {
      const isPolice =
        b.venue?.layout === "policeStation" ||
        (b.name ? POLICE_NAME_RE.test(b.name) : false);
      if (!isPolice) continue;
      let bx = 0;
      let bz = 0;
      if (b.entrance) {
        bx = b.entrance[0];
        bz = b.entrance[1];
      } else if (b.footprint.length > 0) {
        for (const [px, pz] of b.footprint) {
          bx += px;
          bz += pz;
        }
        bx /= b.footprint.length;
        bz /= b.footprint.length;
      } else {
        continue;
      }
      const d = Math.hypot(bx - from.x, bz - from.z);
      if (d < bestMappedDist) {
        bestMappedDist = d;
        bestMapped = {
          id: `osm-ps-${b.id}`,
          regionId,
          name: b.venue?.name || b.name || "市公安分局派出所",
          x: bx,
          z: bz,
        };
      }
    }
  }
  if (bestMapped) return bestMapped;

  const fixed = fixedPoliceStationsForRegion(regionId, origin);
  let best = fixed[0]!;
  let bestDist = Infinity;
  for (const st of fixed) {
    const d = Math.hypot(st.x - from.x, st.z - from.z);
    if (d < bestDist) {
      bestDist = d;
      best = st;
    }
  }
  return best;
}
