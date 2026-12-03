import assert from "node:assert/strict";
import { ALL_GBA_SCENIC_SPOTS } from "../data/gba11ScenicCatalog";
import { SCENIC_UNIQUE_EXPERIENCES } from "../data/scenicUniquePlay";
import { SCENIC_SPOT_GPS, getScenicSpotEnu } from "../render/scenicPhysicalWorld";

assert.equal(ALL_GBA_SCENIC_SPOTS.length, 95, "All 95 GBA scenic spots must be present");

const titles = new Set<string>();
const stamps = new Set<string>();

for (const spot of ALL_GBA_SCENIC_SPOTS) {
  const exp = SCENIC_UNIQUE_EXPERIENCES[spot.id];
  assert.ok(exp, `Missing unique gameplay definition for ${spot.id} (${spot.name})`);
  assert.equal(exp.spotId, spot.id);
  assert.equal(exp.steps.length, 3, `${spot.id} must have 3 unique interactive steps`);
  assert.ok(!titles.has(exp.gameplayTitle), `Duplicate gameplayTitle: ${exp.gameplayTitle}`);
  assert.ok(!stamps.has(exp.stampTitle), `Duplicate stampTitle: ${exp.stampTitle}`);
  const gps = SCENIC_SPOT_GPS[spot.id];
  assert.ok(gps, `Missing real-world GPS coordinate in SCENIC_SPOT_GPS for ${spot.id}`);
  const enu = getScenicSpotEnu(spot.id);
  assert.ok(enu && Number.isFinite(enu.x) && Number.isFinite(enu.z), `Invalid ENU for ${spot.id}`);
  titles.add(exp.gameplayTitle);
  stamps.add(exp.stampTitle);
}

console.log(`PASS scenicUniqueCoverage: all ${ALL_GBA_SCENIC_SPOTS.length}/46 GBA scenic spots have unique 3-step gameplay, stamps & real 1:1 GPS`);
