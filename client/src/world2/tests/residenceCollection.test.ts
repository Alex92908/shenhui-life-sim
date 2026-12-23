import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createDefaultHomeBlueprint } from "../data/homeDesignerBlueprint";
import { getShowcaseBounds, getZhuyahomeShowcase, ZHUYAHOME_CATALOG } from "../data/zhuyahomeShowcases";

for (const id of ["villa_pbr", "villa_glass"] as const) {
  const bp = createDefaultHomeBlueprint(id);
  const home = getZhuyahomeShowcase(id, bp)!;
  assert.equal(bp.residenceVersion, 1);
  assert.match(home.sourceId, /^residence-/);
  assert.equal(home.floors.length, 3);
  assert.equal(home.floors[0]!.find(r => r.id === "stair")?.x, 1000);
  assert.equal(home.floors[1]!.find(r => r.id === "stair")?.x, 1000);
  assert.equal(home.floors[2]!.find(r => r.id === "terrace")?.exteriorStyle, "open");
  const bounds = getShowcaseBounds(home);
  assert.equal(bounds.widthM, 12.4);
  for (const floor of home.floors) for (const room of floor) {
    for (const door of room.doors) {
      const span = door.wall === "N" || door.wall === "S" ? room.w : room.d;
      assert.ok(door.pos >= 0 && door.pos + door.len <= span, room.id + " door");
    }
    for (const window of room.windows) {
      const span = window.wall === "N" || window.wall === "S" ? room.w : room.d;
      assert.ok(window.pos >= 0 && window.pos + window.len <= span, room.id + " window");
    }
    for (const item of room.items) {
      if (item.furnitureId === "staircase-u-shaped") continue;
      const catalog = ZHUYAHOME_CATALOG[item.furnitureId];
      assert.ok(catalog, item.furnitureId);
      assert.ok(item.x >= 0 && item.x <= room.w && item.z >= 0 && item.z <= room.d, item.furnitureId);
      if (catalog.glbUrl) assert.ok(existsSync("client/public" + catalog.glbUrl), catalog.glbUrl);
    }
  }
  const legacy = getZhuyahomeShowcase(id, { ...bp, residenceVersion: undefined })!;
  assert.ok(!legacy.sourceId.startsWith("residence-"));
  assert.equal(getZhuyahomeShowcase(id, bp), home);
}
console.log("PASS original residences, asset paths, openings and saved-layout compatibility");
