import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { SliceCity } from "../cityData";
import {
  ANCESTRAL_HALL_HEIGHT_M,
  correctMappedCity,
  resolveRealPlaces,
  sliceBounds,
  visitPlace,
  visitReward,
} from "../gameplay/realPlaces";
import { createSliceLedger } from "../gameplay/task";

const loadSliceCity = (): SliceCity => JSON.parse(readFileSync(new URL("../data/slice-city.json", import.meta.url), "utf8")) as SliceCity;

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok ${name}`);
};

const raw = loadSliceCity();
const city = correctMappedCity(raw);
const places = resolveRealPlaces(city);
const byId = (id: string) => {
  const place = places.find((item) => item.id === id);
  assert.ok(place, id);
  return place!;
};

check("the ancestral hall keeps a hall height and the snapshot stays untouched", () => {
  const rawHall = raw.buildings.find((building) => building.name === "大冲郑氏宗祠");
  const hall = city.buildings.find((building) => building.name === "大冲郑氏宗祠");
  assert.equal(rawHall?.height, 128);
  assert.equal(hall?.height, ANCESTRAL_HALL_HEIGHT_M);
  const hq = city.buildings.find((building) => building.name === "华润置地总部大厦");
  assert.equal(hq?.height, 281);
});

check("named places in this tile resolve, and outside landmarks stay out", () => {
  for (const id of ["zongci", "theatre", "keyuan", "dasha", "gaoxinyuan", "cr-hq", "huawei-shop"]) {
    assert.ok(places.some((place) => place.id === id), id);
  }
  const names = places.map((place) => place.name).join(" ");
  for (const banned of ["腾讯", "世界之窗", "海岸城", "深圳湾", "欢乐谷", "春茧"]) {
    assert.equal(names.includes(banned), false, banned);
  }
});

check("every place stands inside the mapped tile and outside building boxes", () => {
  const bounds = sliceBounds(city);
  const boxes = city.buildings.map((building) => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [x, z] of building.footprint) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
    return { minX, maxX, minZ, maxZ };
  });
  for (const place of places) {
    assert.ok(place.x > bounds.minX && place.x < bounds.maxX, place.name);
    assert.ok(place.z > bounds.minZ && place.z < bounds.maxZ, place.name);
    for (const box of boxes) {
      const inside = place.x > box.minX + 0.4 && place.x < box.maxX - 0.4 && place.z > box.minZ + 0.4 && place.z < box.maxZ - 0.4;
      assert.equal(inside, false, place.name);
    }
  }
});

check("the Huawei spot is the street shop, and the headquarters is its own building", () => {
  assert.match(byId("huawei-shop").blurb, /门店/);
  const hq = byId("cr-hq");
  const seat = places.find((place) => place.name.startsWith("华润置地大厦"));
  assert.ok(seat);
  assert.ok(Math.hypot(hq.x - seat!.x, hq.z - seat!.z) > 40);
  assert.ok(byId("keyuan").z < 0);
});

check("avenues, bridges and mapped courts stay on their own ground", () => {
  const basketball = byId("basketball");
  const soccer = byId("soccer");
  const avenue = byId("shennan");
  assert.ok(basketball.x < -500 && basketball.z < -80, "basketball court south of Keyuan Park");
  assert.ok(soccer.z < 0, "soccer pitch on the north side of the towers");
  assert.ok(avenue.z > 520, "Shennan Avenue along the south edge");
  assert.ok(byId("tonggu"));
  assert.ok(byId("dachong-bridge"));
  assert.equal(byId("gaoxinyuan").marker, "metro");
});

check("morning and evening walks pay a little more", () => {
  const park = byId("keyuan");
  assert.equal(visitReward(park, 12).mood, park.mood);
  assert.equal(visitReward(park, 18).mood, park.mood + 6);
  assert.match(visitReward(park, 7).note, /早上/);
  assert.equal(visitReward(byId("cr-hq"), 21).mood, byId("cr-hq").mood + 4);
});

check("a theatre ticket is refused when the wallet is short", () => {
  const ledger = createSliceLedger(40);
  const theatre = byId("theatre");
  assert.equal(visitPlace(ledger, theatre).ok, false);
  assert.equal(ledger.money, 40);
  ledger.credit(20);
  assert.equal(visitPlace(ledger, theatre).ok, true);
  assert.equal(ledger.money, 12);
  assert.equal(visitPlace(ledger, byId("keyuan")).ok, true);
  assert.equal(ledger.money, 12);
});

console.log(`${passed} checks passed`);
