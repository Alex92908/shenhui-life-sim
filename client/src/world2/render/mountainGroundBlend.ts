/**
 * Mountain ground blend (`#world2`): make the walkable street-relief
 * collider agree with the visual SRTM mountain mesh, on- and off-trail.
 *
 * The visual mountains (`realMountainTerrain.ts`) sit at world height
 * `baseY + heightAtLocal(lx, lz)` (baseY is the mountain group's Y, taken
 * from `scenicAttractions.getMountains()` so the collider always uses the
 * same datum the visual mesh was placed at — whatever it turned out to be
 * at creation time). The street-relief collider (`streetRelief.ts`) samples
 * a different height field (`terrain.ts elevationAt`: raw SRTM minus the
 * city reference minus 4 m). Measured from the real DEM (same bilinear
 * sampling as the code, `sz.srtm1.dem.gz`):
 *
 *   - 莲花山: street 0 m everywhere in the span vs visual 15.7 m at the
 *     trailhead, 18.7 m at the summit terrace, 86.9 m span max — the hero
 *     walks *through* the mountain.
 *   - 梧桐山: street 266 m at the trailhead, 585.6 m at the summit terrace
 *     vs visual-world 31.1 m / 107.9 m (baseY = 0 at runtime: the street
 *     relief is not ready yet when the mountains are created, so the
 *     visual mesh sits at local heights) — the hero floats ~235 m above
 *     the visual trailhead and ~478 m above the visual terrace.
 *
 * Why NOT `max(street, visual)`: inside the 梧桐山 span the street field
 * exceeds the visual field almost everywhere (e.g. N flank street
 * 857 m vs visual 597.6 m even with baseY = 585.6; with baseY = 0 the
 * street is higher at every trail point), so `max()` would keep the hero
 * floating on the street hill and leave the Rapier collider blocking any
 * descent to the visual surface. The collider must be REPLACED by the
 * visual height inside the span.
 *
 * Why a crossfade band instead of a hard replace: at the span edge the
 * visual height falls to `baseY` (its own skirt) while the street field
 * just outside is 170–859 m at 梧桐山 — a hard replace would cut a cliff
 * into the collider at the boundary. So inside the span the collider is
 * `lerp(street, visual, w)` with `w` = 1 in the interior and 0 at the
 * edge, ramping over the same outer band the visual mesh's own skirt
 * uses (`edgeDist` 0.84 → 1.0, i.e. the outer 8% of the half-span:
 * 96 m at 莲花山, 144 m at 梧桐山). The trail stays exact: the closest
 * trail point to any span edge is edgeDist 0.756 (梧桐山 trailhead),
 * outside the band, so every trail point gets the pure visual height.
 * Outside all spans the blend returns the street height unchanged
 * (same float — street-level ground is byte-identical).
 *
 * Async-DEM window: before a mountain's DEM finishes loading,
 * `heightAtLocal` is the smooth fallback ramp, and the collider uses
 * that same ramp — hero and visual agree at all times. When the DEM
 * loads, `heightAtLocal` swaps to real SRTM; the caller must force a
 * street-relief rebuild (re-register the spans) so the grid re-samples.
 * If the DEM fetch fails, the mountain stays on the fallback ramp
 * forever and the collider follows it. Non-finite heights are treated
 * as "no mountain here" so a bad sampler can never NaN the collider
 * or the hero's Y.
 *
 * Pure module: no three.js, no DOM — importable from a Bun smoke test.
 */

import type { RealSrtmMountainResult } from "./realMountainTerrain";

/** One mountain's visual height field, in world coordinates. */
export interface MountainGroundSpan {
  /** World ENU origin of the mountain group (same as the visual mesh). */
  originX: number;
  originZ: number;
  /** World Y of the mountain group (same datum the visual mesh uses). */
  baseY: number;
  /** Half of the visual span in metres (spanM / 2). */
  halfSpan: number;
  /** Visual SRTM height (local metres) at a local (x, z). */
  heightAtLocal: (lx: number, lz: number) => number;
}

/** Build the two spans that actually exist from `getMountains()`. */
export function spansFromMountains(mountains: {
  lianhua: RealSrtmMountainResult;
  wutong: RealSrtmMountainResult;
  lianhuaOrigin: { x: number; z: number };
  wutongOrigin: { x: number; z: number };
  lianhuaBaseY: number;
  wutongBaseY: number;
}): MountainGroundSpan[] {
  return [
    {
      originX: mountains.lianhuaOrigin.x,
      originZ: mountains.lianhuaOrigin.z,
      baseY: mountains.lianhuaBaseY,
      halfSpan: mountains.lianhua.spanM / 2,
      heightAtLocal: (lx, lz) => mountains.lianhua.heightAtLocal(lx, lz),
    },
    {
      originX: mountains.wutongOrigin.x,
      originZ: mountains.wutongOrigin.z,
      baseY: mountains.wutongBaseY,
      halfSpan: mountains.wutong.spanM / 2,
      heightAtLocal: (lx, lz) => mountains.wutong.heightAtLocal(lx, lz),
    },
  ];
}

/** Inner edge of the crossfade band, in edgeDist units (0 = centre, 1 = span edge).
 *  Mirrors the visual mesh's own skirt onset in realMountainTerrain.ts
 *  (`localHeightAt`: skirt starts at edgeDist 0.84). */
const BAND_INNER = 0.84;

function smoothstep01(t: number): number {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

function spanAt(
  spans: readonly MountainGroundSpan[],
  x: number,
  z: number,
): { span: MountainGroundSpan; lx: number; lz: number; edgeDist: number } | null {
  for (let i = 0; i < spans.length; i++) {
    const span = spans[i]!;
    const lx = x - span.originX;
    const lz = z - span.originZ;
    const half = span.halfSpan;
    if (!(half > 0) || Math.abs(lx) > half || Math.abs(lz) > half) continue;
    const edgeDist = Math.max(Math.abs(lx), Math.abs(lz)) / half;
    return { span, lx, lz, edgeDist };
  }
  return null;
}

/**
 * Visual mountain world height at (x, z), or null outside all spans.
 * Cheap AABB pre-check; one bilinear DEM sample only inside a span.
 */
export function mountainVisualHeightAt(
  spans: readonly MountainGroundSpan[],
  x: number,
  z: number,
): number | null {
  const hit = spanAt(spans, x, z);
  if (!hit) return null;
  const { span, lx, lz } = hit;
  if (!Number.isFinite(span.baseY)) return null;
  const local = span.heightAtLocal(lx, lz);
  if (!Number.isFinite(local)) return null;
  const world = span.baseY + local;
  return Number.isFinite(world) ? world : null;
}

/**
 * Blend the street-relief height into the visual mountain height.
 * Outside all spans returns `streetHeight` unchanged (same float).
 * Inside a span returns the visual world height, crossfaded to the
 * street height over the skirt band at the span edge so there is no
 * cliff at the boundary. No allocation per call.
 */
export function blendMountainHeight(
  spans: readonly MountainGroundSpan[],
  streetHeight: number,
  x: number,
  z: number,
): number {
  const hit = spanAt(spans, x, z);
  if (!hit) return streetHeight;
  const { span, lx, lz, edgeDist } = hit;
  if (edgeDist <= BAND_INNER) {
    // Interior: pure visual height (the trail is entirely in here).
    if (!Number.isFinite(span.baseY)) return streetHeight;
    const local = span.heightAtLocal(lx, lz);
    if (!Number.isFinite(local)) return streetHeight;
    const visual = span.baseY + local;
    return Number.isFinite(visual) ? visual : streetHeight;
  }
  // Skirt band: smooth ramp from visual (inner edge) to street (span edge).
  const w = 1 - smoothstep01((edgeDist - BAND_INNER) / (1 - BAND_INNER));
  if (w <= 0) return streetHeight;
  const local = span.heightAtLocal(lx, lz);
  if (!Number.isFinite(span.baseY) || !Number.isFinite(local)) return streetHeight;
  const visual = span.baseY + local;
  if (!Number.isFinite(visual)) return streetHeight;
  return streetHeight + (visual - streetHeight) * w;
}
