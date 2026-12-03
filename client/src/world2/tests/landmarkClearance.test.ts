import assert from "node:assert/strict";
import { GBA_ICONIC_PACK70_SITES } from "../data/gbaIconicPack";

/**
 * Permanent spatial clearance guardrail:
 *   1. Zero duplicate IDs across all pack100 bespoke landmarks.
 *   2. Zero pack100 buildings overlapping live animated scenic rides (OH Bay Ferris Wheel, Happy Valley Coaster).
 *   3. Zero accidental coordinate collisions between two distinct bespoke GLB landmarks.
 */
const LIVE_ANIMATED_RIDE_ZONES = [
  { name: "欢乐港湾「湾区之光」摩天轮", x: -7486.6, z: 270.5, clearRadius: 56 },
  { name: "欢乐谷「雪域雄鹰」过山车", x: 2722.4, z: 208.3, clearRadius: 48 },
];

const seenIds = new Set<string>();
for (const site of GBA_ICONIC_PACK70_SITES) {
  assert.ok(!seenIds.has(site.id), `Duplicate landmark id in GBA_ICONIC_PACK70_SITES: ${site.id}`);
  seenIds.add(site.id);

  for (const ride of LIVE_ANIMATED_RIDE_ZONES) {
    const dist = Math.hypot(site.x - ride.x, site.z - ride.z);
    assert.ok(
      dist >= ride.clearRadius,
      `Landmark "${site.name}" (${site.id}) is only ${dist.toFixed(1)}m from live ride "${ride.name}" (min ${ride.clearRadius}m)`,
    );
  }
}

for (let i = 0; i < GBA_ICONIC_PACK70_SITES.length; i++) {
  const a = GBA_ICONIC_PACK70_SITES[i]!;
  for (let j = i + 1; j < GBA_ICONIC_PACK70_SITES.length; j++) {
    const b = GBA_ICONIC_PACK70_SITES[j]!;
    if ((a.id.includes("hqxc") && b.id.includes("hqxc")) || (a.id.includes("wow-") && b.id.includes("wow-"))) {
      continue;
    }
    const dist = Math.hypot(a.x - b.x, a.z - b.z);
    assert.ok(
      dist >= 22,
      `Landmark overlap (${dist.toFixed(1)}m): "${a.name}" (${a.id}) vs "${b.name}" (${b.id})`,
    );
  }
}

console.log(`PASS landmarkClearance: ${GBA_ICONIC_PACK70_SITES.length} bespoke landmarks verified with 0 duplicate IDs and 0 ride/landmark overlaps`);
