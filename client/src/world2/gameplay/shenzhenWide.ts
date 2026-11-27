// Citywide visits sit on the real 1.0 coordinates. Anything the Nanshan
// slice already draws is left to that slice, so a park is not pinned twice.

import type { SliceCity } from "../cityData";
import { HONGKONG_PLACES } from "../data/hongkongWide";
import { HONGKONG_AREAS, HONGKONG_PINS, HUIZHOU_AREAS, HUIZHOU_PINS } from "../data/cityPins";
import { HUIZHOU_PLACES } from "../data/huizhouWide";
import {
  METRO_STOPS,
  PEAKS,
  SHENZHEN_PLACES,
  type MetroHop,
  type MetroStop,
  type WidePlace,
} from "../data/shenzhenWide";
import { sliceBounds, type RealPlace } from "./realPlaces";
import { GBA_LANDMARK_SITES } from "../render/gbaLandmarks";

export interface PointSolid {
  x: number;
  z: number;
  height: number;
  span: number;
}

function nameOverlaps(a: string, b: string): boolean {
  if (a === b) return true;
  const shorter = Math.min(a.length, b.length);
  return shorter >= 4 && (a.includes(b) || b.includes(a));
}

function insideSlice(city: SliceCity, x: number, z: number, pad = 0): boolean {
  const bounds = sliceBounds(city);
  return x >= bounds.minX - pad && x <= bounds.maxX + pad && z >= bounds.minZ - pad && z <= bounds.maxZ + pad;
}

const CITY_WIDE = [...GBA_LANDMARK_SITES, ...SHENZHEN_PLACES, ...HUIZHOU_PLACES, ...HONGKONG_PLACES, ...HUIZHOU_PINS, ...HONGKONG_PINS, ...HUIZHOU_AREAS, ...HONGKONG_AREAS];
const SUMMITS = new Set(PEAKS.map((peak) => peak.name));

/** Visit points. Solid buildings are met on their south face, so the player is not inside the box. */
export function resolveCityVisits(city: SliceCity, slicePlaces: RealPlace[]): WidePlace[] {
  const visits: WidePlace[] = [];
  for (const place of CITY_WIDE) {
    if (insideSlice(city, place.x, place.z, 40)) continue;
    const duplicated = slicePlaces.some((spot) => {
      const distance = Math.hypot(spot.x - place.x, spot.z - place.z);
      return distance < 90 || (distance < 280 && nameOverlaps(spot.name, place.name));
    }) || visits.some((spot) => {
      const distance = Math.hypot(spot.x - place.x, spot.z - place.z);
      return distance < 90 || (distance < 280 && nameOverlaps(spot.name, place.name));
    });
    if (duplicated) continue;
    const z = place.height >= 12
      ? place.z + place.span / 2 + 4
      : SUMMITS.has(place.name)
        ? place.z + 80
        : place.z;
    visits.push({ ...place, z });
  }
  return visits;
}

export function nearestCityVisit(
  places: WidePlace[],
  pos: { x: number; z: number },
): WidePlace | null {
  let best: WidePlace | null = null;
  let bestD = Infinity;
  for (const place of places) {
    const distance = Math.hypot(place.x - pos.x, place.z - pos.z);
    if (distance <= place.radius && distance < bestD) {
      best = place;
      bestD = distance;
    }
  }
  return best;
}

/** Boxes the player can bump into, outside the slice (the slice already has mesh colliders). */
export function citySolids(city: SliceCity): PointSolid[] {
  const solids: PointSolid[] = [];
  for (const place of [...SHENZHEN_PLACES, ...HUIZHOU_PLACES, ...HONGKONG_PLACES]) {
    if (place.height < 12) continue;
    if (insideSlice(city, place.x, place.z, 20)) continue;
    solids.push({ x: place.x, z: place.z, height: place.height, span: place.span });
  }
  return solids;
}

export function nearestMetroStop(
  pos: { x: number; z: number },
  radius = 80,
): MetroStop | null {
  let best: MetroStop | null = null;
  let bestD = radius;
  for (const stop of METRO_STOPS) {
    const distance = Math.hypot(stop.x - pos.x, stop.z - pos.z);
    if (distance <= bestD) {
      best = stop;
      bestD = distance;
    }
  }
  return best;
}

/** The station a sign is standing at: by distance, then by the station name on the sign. */
export function metroForPlace(name: string, x: number, z: number): MetroStop | null {
  const near = nearestMetroStop({ x, z }, 120);
  if (near) return near;
  const key = name.replace(/站$/, "");
  return METRO_STOPS.find((stop) => stop.name === name || stop.name === key) ?? null;
}

export function hopNamed(stop: MetroStop, name: string): MetroHop | null {
  return stop.next.find((hop) => hop.name === name) ?? null;
}
