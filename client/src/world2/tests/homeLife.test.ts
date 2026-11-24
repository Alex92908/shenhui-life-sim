import assert from "node:assert/strict";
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

console.log(`${passed} checks passed`);
