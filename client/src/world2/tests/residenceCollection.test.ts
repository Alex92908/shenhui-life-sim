import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createDefaultHomeBlueprint } from "../data/homeDesignerBlueprint";
import {
  getShowcaseBounds,
  getZhuyahomeShowcase,
  isBlockedByShowcaseDoor,
  ZHUYAHOME_CATALOG,
} from "../data/zhuyahomeShowcases";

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

// Verify all 4 grand flagship commercial venues (Starbucks Cafe, Peace Hotel Restaurant, Grand Bar, Tech HQ Office)
for (const id of ["set_cafe", "set_restaurant", "set_bar", "set_office"] as const) {
  const venue = getZhuyahomeShowcase(id)!;
  assert.ok(venue, `Missing flagship venue ${id}`);
  assert.ok(venue.areaSqm >= 200, `Flagship venue ${id} should be grand scale (>=200 sqm), got ${venue.areaSqm}`);
  for (const floor of venue.floors) for (const room of floor) {
    for (const door of room.doors) {
      const span = door.wall === "N" || door.wall === "S" ? room.w : room.d;
      assert.ok(door.pos >= 0 && door.pos + door.len <= span, `${id}/${room.id} door out of span`);
    }
    for (const window of room.windows) {
      const span = window.wall === "N" || window.wall === "S" ? room.w : room.d;
      assert.ok(window.pos >= 0 && window.pos + window.len <= span, `${id}/${room.id} window out of span`);
    }
    for (const item of room.items) {
      const catalog = ZHUYAHOME_CATALOG[item.furnitureId];
      assert.ok(catalog, `${id}/${room.id} missing catalog item ${item.furnitureId}`);
      assert.ok(item.x >= 0 && item.x <= room.w && item.z >= 0 && item.z <= room.d, `${id}/${room.id} ${item.furnitureId} out of room bounds`);
      if (catalog.glbUrl) assert.ok(existsSync("client/public" + catalog.glbUrl), `${id} missing GLB ${catalog.glbUrl}`);
    }
  }
}
// Verify all 8 multi-floor, multi-shop flagship public venues (Mall, Hospital, School, Cinema, Casino, Metro, HSR, Airport)
for (const id of [
  "set_mall",
  "set_clinic",
  "set_classroom",
  "set_cinema",
  "set_casino",
  "set_metro",
  "set_hsr",
  "set_airport",
] as const) {
  const venue = getZhuyahomeShowcase(id)!;
  assert.ok(venue, `Missing multi-floor flagship public venue ${id}`);
  assert.ok(venue.floors.length >= 2, `Public venue ${id} should be multi-floor (>=2), got ${venue.floors.length}`);
  const totalRooms = venue.floors.reduce((acc, floor) => acc + floor.length, 0);
  assert.ok(totalRooms >= 7, `Public venue ${id} should have >=7 rooms/shops across floors, got ${totalRooms}`);
  for (const floor of venue.floors) for (const room of floor) {
    if (room.id !== "stair") {
      assert.ok(room.items.length >= 5, `${id}/${room.id} should be densely furnished (>=5 items), got ${room.items.length}`);
    }
    for (const door of room.doors) {
      const span = door.wall === "N" || door.wall === "S" ? room.w : room.d;
      assert.ok(door.pos >= 0 && door.pos + door.len <= span, `${id}/${room.id} door out of span`);
    }
    for (const window of room.windows) {
      const span = window.wall === "N" || window.wall === "S" ? room.w : room.d;
      assert.ok(window.pos >= 0 && window.pos + window.len <= span, `${id}/${room.id} window out of span`);
    }
    for (const item of room.items) {
      if (item.furnitureId === "staircase-u-shaped") continue;
      const catalog = ZHUYAHOME_CATALOG[item.furnitureId];
      assert.ok(catalog, `${id}/${room.id} missing catalog item ${item.furnitureId}`);
      assert.ok(item.x >= 0 && item.x <= room.w && item.z >= 0 && item.z <= room.d, `${id}/${room.id} ${item.furnitureId} out of room bounds`);
      assert.equal(isBlockedByShowcaseDoor(room, floor, item), false, `${id}/${room.id} ${item.furnitureId} at (${item.x},${item.z}) would be culled by a doorway!`);
      if (catalog.glbUrl) assert.ok(existsSync("client/public" + catalog.glbUrl), `${id} missing GLB ${catalog.glbUrl}`);
    }
  }
}
// Verify all 18 Batch 1-3 everyday-life, parking, leisure & multi-floor civic showcases
for (const id of [
  "set_diner",
  "set_teahouse",
  "set_market",
  "set_parking",
  "set_barber",
  "set_showroom",
  "set_esports",
  "set_dojo",
  "set_bus_hub",
  "set_hotel",
  "set_ktv",
  "set_gym",
  "set_police",
  "set_courtroom",
  "set_bank",
  "set_library",
  "set_fire",
  "set_border",
  "set_style_nordic",
  "set_style_luxury",
  "set_style_industrial",
  "set_style_japanese",
  "set_style_chinese",
] as const) {
  const venue = getZhuyahomeShowcase(id)!;
  assert.ok(venue, `Missing everyday/civic venue ${id}`);
  for (const floor of venue.floors) for (const room of floor) {
    if (room.id !== "stair") {
      assert.ok(room.items.length >= 4, `${id}/${room.id} should be densely furnished (>=4 items), got ${room.items.length}`);
    }
    for (const door of room.doors) {
      const span = door.wall === "N" || door.wall === "S" ? room.w : room.d;
      assert.ok(door.pos >= 0 && door.pos + door.len <= span, `${id}/${room.id} door out of span`);
    }
    for (const window of room.windows) {
      const span = window.wall === "N" || window.wall === "S" ? room.w : room.d;
      assert.ok(window.pos >= 0 && window.pos + window.len <= span, `${id}/${room.id} window out of span`);
    }
    for (const item of room.items) {
      if (item.furnitureId === "staircase-u-shaped") continue;
      const catalog = ZHUYAHOME_CATALOG[item.furnitureId];
      assert.ok(catalog, `${id}/${room.id} missing catalog item ${item.furnitureId}`);
      assert.ok(item.x >= 0 && item.x <= room.w && item.z >= 0 && item.z <= room.d, `${id}/${room.id} ${item.furnitureId} out of room bounds`);
      assert.equal(isBlockedByShowcaseDoor(room, floor, item), false, `${id}/${room.id} ${item.furnitureId} at (${item.x},${item.z}) would be culled by a doorway!`);
      if (catalog.glbUrl) assert.ok(existsSync("client/public" + catalog.glbUrl), `${id} missing GLB ${catalog.glbUrl}`);
    }
  }
}
// Verify all 8 grand flagship public & commercial Blender Draco GLBs exist on disk
for (const glb of [
  "gba-flagship-mall.glb",
  "gba-imax-cinema.glb",
  "gba-macau-casino.glb",
  "gba-er-clinic.glb",
  "gba-university-hall.glb",
  "gba-metro-station.glb",
  "gba-hsr-station.glb",
  "gba-airport-terminal.glb",
]) {
  assert.ok(existsSync(`client/public/models/world/interiors/${glb}`), `Missing flagship public GLB ${glb}`);
}
console.log("PASS original residences + 4 flagship commercial + 8 multi-floor public + 18 everyday/civic venues + all GLBs");
