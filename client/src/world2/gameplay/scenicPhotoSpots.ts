/**
 * Photo-spot resolution for 拍照 (photo mode), generalized beyond 世界之窗.
 *
 * The park album used to resolve a photo's place from World of the World
 * (`gba-pack-sz-wow-*`) sites only (`nearestWowPhotoPlace` in parkAlbum.ts),
 * so every photo taken anywhere else fell back to the HUD card title or the
 * generic "湾区街头" — and was still captioned "世界之窗游园".
 *
 * This resolver layers the sources, nearest-first:
 *   1. scenic viewpoints — supplied by the caller (e.g. the roam agent's
 *      SCENIC_ROAM_VIEWPOINTS from gameplay/scenicRoam.ts, accepted here as
 *      a plain parameter so this module never imports that file);
 *   2. 世界之窗 park sites — the existing `nearestWowPhotoPlace` behavior,
 *      unchanged, used only while the hero is inside the park;
 *   3. other GBA landmark sites (e.g. 南头古城, 湾区之光摩天轮);
 *   4. the HUD place card title, else the generic "湾区街头".
 *
 * Pure functions only — no THREE, no DOM, no scene access — so the
 * resolution is cheap enough to run on every shutter press.
 */
import { nearestWowPhotoPlace } from "./parkAlbum";

/** One scenic viewpoint, matching the roam agent's item shape. */
export interface PhotoViewpoint {
  id: string;
  name: string;
  nameEn?: string;
  x: number;
  z: number;
  y?: number;
  radius: number;
  momentId?: string;
}

/** One named place with a world position, e.g. a GBA landmark site. */
export interface PhotoSpotSite {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
}

export type PhotoSpotKind = "viewpoint" | "wow-park" | "landmark" | "card" | "street";

export interface ResolvedPhotoSpot {
  /** Display place name for the caption, filename and album entry. */
  place: string;
  kind: PhotoSpotKind;
  /** Id of the matched viewpoint, when kind is "viewpoint". */
  viewpointId?: string;
  /** Roam moment attached to the viewpoint, when present. */
  momentId?: string;
}

/** Reach of a spot: its radius, but never less than 12 m (same floor as the park lookup). */
function spotReach(radius: number): number {
  return Math.max(12, radius);
}

/** Nearest viewpoint whose reach contains (x, z), or null. */
export function nearestPhotoViewpoint(
  viewpoints: ReadonlyArray<PhotoViewpoint>,
  x: number,
  z: number,
): PhotoViewpoint | null {
  let best: PhotoViewpoint | null = null;
  let bestD = Infinity;
  for (const spot of viewpoints) {
    const d = Math.hypot(spot.x - x, spot.z - z);
    if (d <= spotReach(spot.radius) && d < bestD) {
      bestD = d;
      best = spot;
    }
  }
  return best;
}

/** Nearest named site whose reach contains (x, z), or null. */
export function nearestPhotoSpotSite(
  sites: ReadonlyArray<PhotoSpotSite>,
  x: number,
  z: number,
): PhotoSpotSite | null {
  let best: PhotoSpotSite | null = null;
  let bestD = Infinity;
  for (const site of sites) {
    const d = Math.hypot(site.x - x, site.z - z);
    if (d <= spotReach(site.radius) && d < bestD) {
      bestD = d;
      best = site;
    }
  }
  return best;
}

export interface ResolvePhotoSpotArgs {
  x: number;
  z: number;
  /** Scenic viewpoints (roam agent's SCENIC_ROAM_VIEWPOINTS), nearest wins. */
  viewpoints?: ReadonlyArray<PhotoViewpoint>;
  /** 世界之窗 park sites (GBA_LANDMARK_SITES); only consulted inside the park. */
  wowSites?: ReadonlyArray<PhotoSpotSite>;
  /** Other GBA landmark sites (same GBA_LANDMARK_SITES list works). */
  landmarkSites?: ReadonlyArray<PhotoSpotSite>;
  /** True while the hero is inside the 世界之窗 replica park. */
  inWowPark?: boolean;
  /** HUD place-card title, if one is showing. */
  cardTitle?: string | null;
}

/**
 * Resolve the place name for a photo taken at (x, z).
 * 世界之窗 behavior is preserved exactly: inside the park the wow lookup
 * (including its "世界之窗园区" fallback) wins over landmarks and the card.
 */
export function resolvePhotoSpot(args: ResolvePhotoSpotArgs): ResolvedPhotoSpot {
  const { x, z } = args;
  const viewpoint = args.viewpoints ? nearestPhotoViewpoint(args.viewpoints, x, z) : null;
  if (viewpoint) {
    return {
      place: viewpoint.name,
      kind: "viewpoint",
      viewpointId: viewpoint.id,
      momentId: viewpoint.momentId,
    };
  }
  if (args.inWowPark && args.wowSites) {
    const place = nearestWowPhotoPlace(args.wowSites, x, z, args.cardTitle ?? null);
    return { place, kind: "wow-park" };
  }
  if (args.landmarkSites) {
    const site = nearestPhotoSpotSite(args.landmarkSites, x, z);
    if (site) return { place: site.name, kind: "landmark" };
  }
  if (args.cardTitle) return { place: args.cardTitle, kind: "card" };
  return { place: "湾区街头", kind: "street" };
}

/** Convenience wrapper returning just the place string (drop-in for currentPhotoPlace). */
export function resolvePhotoPlace(args: ResolvePhotoSpotArgs): string {
  return resolvePhotoSpot(args).place;
}
