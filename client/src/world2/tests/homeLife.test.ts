import assert from "node:assert/strict";
import {
  computeHomeFurnitureScale,
  createDefaultHomeBlueprint,
  getEffectiveFloorData,
  getHomeArchitectureSpec,
  updateActiveFloorData,
} from "../data/homeDesignerBlueprint";
import { createHome, FURNITURE, HOME_RENT } from "../gameplay/home";
import { STALLS, payForStall } from "../gameplay/stalls";
import { createSliceLedger } from "../gameplay/task";

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok ${name}`);
};

check("rent spends the first month and stays rented", () => {
  const ledger = createSliceLedger(500);
  const home = createHome();
  assert.equal(home.rent(ledger).ok, true);
  assert.equal(ledger.money, 500 - HOME_RENT);
  assert.equal(home.rented, true);
  assert.equal(home.rent(ledger).ok, true);
  assert.equal(ledger.money, 500 - HOME_RENT);
});

check("furniture is refused before rent and after the wallet is short", () => {
  const ledger = createSliceLedger(HOME_RENT + 10);
  const home = createHome();
  const sofa = FURNITURE[0]!;
  assert.equal(home.buy(ledger, sofa.id).ok, false);
  assert.equal(home.rent(ledger).ok, true);
  assert.equal(home.buy(ledger, sofa.id).ok, false);
  assert.equal(home.owns(sofa.id), false);
});

check("bought furniture is saved and cannot be bought twice", () => {
  const ledger = createSliceLedger(2000);
  const home = createHome();
  home.rent(ledger);
  const plant = FURNITURE.find((item) => item.id === "plant")!;
  assert.equal(home.buy(ledger, plant.id).ok, true);
  assert.equal(home.buy(ledger, plant.id).ok, false);
  const again = createHome(home.snapshot());
  assert.equal(again.rented, true);
  assert.equal(again.owns("plant"), true);
});

check("a night-market stall takes the listed price", () => {
  const stall = STALLS[0]!;
  const ledger = createSliceLedger(stall.price - 1);
  assert.equal(payForStall(ledger, stall.id).ok, false);
  ledger.credit(1);
  const paid = payForStall(ledger, stall.id);
  assert.equal(paid.ok, true);
  assert.equal(paid.stall?.item, stall.item);
  assert.equal(ledger.money, 0);
});

check("home-designer blueprint shares exact architecture spec, multi-floor edits, and furniture scale", () => {
  const villa = createDefaultHomeBlueprint("villa_pbr", "luxury");
  const arch1F = getHomeArchitectureSpec(villa);
  assert.equal(arch1F.entryDoorX, -4.5);
  assert.equal(arch1F.windowCenterX, 2.25);
  assert.ok(arch1F.yard.pool.z < -arch1F.d / 2, "pool stays in north garden visible out the north window");

  // 2F edits persist in floorOverrides without overwriting 1F items
  const f1Count = villa.items.length;
  const villa2F = updateActiveFloorData({ ...villa, floor: "2F" }, (cur) => ({
    ...cur,
    items: [...cur.items, { uid: "test_2f_lamp", itemId: "floorLamp", x: 1.5, z: 1.5, yawDeg: 90 }],
  }));
  assert.equal(villa2F.items.length, f1Count, "1F items remain untouched when editing 2F");
  assert.ok(getEffectiveFloorData(villa2F).items.some((it) => it.uid === "test_2f_lamp"), "2F override is read back by getEffectiveFloorData");

  // Orientation-invariant furniture scale matches regardless of X/Z swap
  const scA = computeHomeFurnitureScale({ x: 2.0, y: 1.0, z: 0.8 }, 2.2, 0.9, 1.0);
  const scB = computeHomeFurnitureScale({ x: 0.8, y: 1.0, z: 2.0 }, 2.2, 0.9, 1.0);
  assert.equal(scA, scB);
});

console.log(`${passed} checks passed`);
