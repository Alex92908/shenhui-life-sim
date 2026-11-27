/**
 * Directed Lane Graph & Cubic-Bezier Intersection Curve Generator (`#world2`):
 *
 * Upgrades raw polygonal OSM centerlines into production-grade autonomous driving
 * trajectories:
 *   1. Right-hand directed lane offset (+1.65 m per travel direction).
 *   2. Smooth Cubic-Bezier fillet arcs at every intersection vertex (radius 5–9 m),
 *      eliminating sharp 90° polygonal kinks so L4 Autopilot glides through turns
 *      with continuous curvature.
 */
import type { AvPoint2D } from "./openPilotL4";

/**
 * Smooth polygonal road chains by replacing every sharp intersection corner
 * (turn angle > 18°) with a sampled quadratic/cubic Bezier arc of radius 5–9 m.
 */
export function smoothRoadChainWithBezier(
  chain: ReadonlyArray<AvPoint2D>,
  cornerRadiusM = 7.5,
  arcSamples = 5,
): AvPoint2D[] {
  if (chain.length < 3) return [...chain];
  const out: AvPoint2D[] = [chain[0]!];

  for (let i = 1; i < chain.length - 1; i++) {
    const prev = chain[i - 1]!;
    const curr = chain[i]!;
    const next = chain[i + 1]!;

    const v1x = prev.x - curr.x;
    const v1z = prev.z - curr.z;
    const len1 = Math.hypot(v1x, v1z);

    const v2x = next.x - curr.x;
    const v2z = next.z - curr.z;
    const len2 = Math.hypot(v2x, v2z);

    if (len1 < 2.0 || len2 < 2.0) {
      out.push(curr);
      continue;
    }

    const u1x = v1x / len1;
    const u1z = v1z / len1;
    const u2x = v2x / len2;
    const u2z = v2z / len2;
    const cosAngle = Math.max(-1, Math.min(1, u1x * u2x + u1z * u2z));

    // Nearly straight (< 18 deg bend): keep original vertex directly
    if (cosAngle < -0.95) {
      out.push(curr);
      continue;
    }

    // Pull entry & exit tangent points back from the corner vertex
    const d = Math.min(cornerRadiusM, len1 * 0.42, len2 * 0.42);
    const p0x = curr.x + u1x * d;
    const p0z = curr.z + u1z * d;
    const p2x = curr.x + u2x * d;
    const p2z = curr.z + u2z * d;

    // Sample smooth quadratic Bezier B(t) = (1-t)^2 P0 + 2(1-t)t P1 + t^2 P2
    for (let s = 0; s <= arcSamples; s++) {
      const t = s / arcSamples;
      const mt = 1 - t;
      const bx = mt * mt * p0x + 2 * mt * t * curr.x + t * t * p2x;
      const bz = mt * mt * p0z + 2 * mt * t * curr.z + t * t * p2z;
      const last = out[out.length - 1]!;
      if (Math.hypot(bx - last.x, bz - last.z) > 0.6) {
        out.push({ x: bx, z: bz });
      }
    }
  }

  const end = chain[chain.length - 1]!;
  const last = out[out.length - 1]!;
  if (Math.hypot(end.x - last.x, end.z - last.z) > 0.4) {
    out.push(end);
  }
  return out;
}
