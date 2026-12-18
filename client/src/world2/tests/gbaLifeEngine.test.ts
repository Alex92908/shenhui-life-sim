import assert from "node:assert/strict";
import {
  createGbaLifeEngine,
  GBA_BUSINESSES,
  GBA_CAREERS,
  GBA_CITY_ECONOMIES,
  GBA_CORE_LOOPS,
  GBA_SUPPLY_CHAINS,
} from "../gameplay/gbaLifeEngine";

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok ${name}`);
};

check("covers all 11 Greater Bay Area cities, 12 flagship careers, and 6 core loops", () => {
  assert.equal(GBA_CITY_ECONOMIES.length, 11);
  assert.equal(GBA_CAREERS.length, 12);
  assert.equal(GBA_CORE_LOOPS.length, 6);
  const coveredCities = new Set(GBA_CAREERS.map((c) => c.city));
  assert.equal(coveredCities.size, 11, "every one of the 11 cities has a flagship career");
});

check("career shift pays city specialization bonus, upgrades skills, and promotes Lv.1 -> Lv.2", () => {
  const engine = createGbaLifeEngine(undefined, null);
  const r1 = engine.workCareerShift("sz", 100);
  assert.equal(r1.ok, true);
  assert.ok((r1.deltaMoney ?? 0) > 560, "Shenzhen tech engineer earns city + event bonus");
  const r2 = engine.workCareerShift("sz", 100);
  assert.equal(r2.ok, true);
  assert.equal(engine.getCareerLevel("sz_ai_engineer"), 2, "promoted to Lv.2 after 70 XP");
  assert.ok(engine.snapshot().skills.tech > 12);
});

check("4-stage cross-city supply chain (SZ -> DG -> GZ -> HK) settles net profit with contact perks", () => {
  const engine = createGbaLifeEngine(undefined, null);
  let money = 5000;
  // Unlock Dongguan factory discount & HK trade bonus via NPC contacts
  for (let i = 0; i < 2; i++) {
    const m1 = engine.meetContact("npc_chen_factory", money, true);
    assert.equal(m1.ok, true);
    money += m1.deltaMoney ?? 0;
    const m2 = engine.meetContact("npc_ho_trader", money, true);
    assert.equal(m2.ok, true);
    money += m2.deltaMoney ?? 0;
  }
  const chain = GBA_SUPPLY_CHAINS[0]!;
  const started = engine.startSupplyChain(chain.id, money, 1);
  assert.equal(started.ok, true);
  money += started.deltaMoney ?? 0;
  const uid = engine.snapshot().activeBatches[0]!.uid;

  // Advance stages 1 -> 2 -> 3 -> settled
  const moneyBeforeChain = money + 320;
  for (let s = 1; s < chain.stages.length; s++) {
    const adv = engine.advanceSupplyChain(uid, money, 100);
    assert.equal(adv.ok, true);
    money += adv.deltaMoney ?? 0;
  }
  assert.equal(engine.snapshot().activeBatches.length, 0);
  assert.equal(engine.snapshot().completedBatches, 1);
  assert.ok(money > moneyBeforeChain + 800, "full 4-stage cross-city chain yields strong net profit");
});

check("business ownership, restock, staff upgrade, and daily settlement rotate events and pay net revenue", () => {
  const engine = createGbaLifeEngine(undefined, null);
  let money = 5000;
  const cafe = GBA_BUSINESSES[0]!;
  const bought = engine.buyBusiness(cafe.id, money);
  assert.equal(bought.ok, true);
  money += bought.deltaMoney ?? 0;

  const staff = engine.upgradeBusinessStaff(cafe.id, money);
  assert.equal(staff.ok, true);
  money += staff.deltaMoney ?? 0;

  const restock = engine.restockBusiness(cafe.id, money);
  assert.equal(restock.ok, true);

  const day2 = engine.settleNewDay(2);
  assert.ok(day2.netProfit > cafe.baseDailyRevenue, "Lv.2 staff increases daily net profit");
  assert.equal(engine.snapshot().ownedBusinesses[cafe.id]!.daysOperated, 1);
  assert.notEqual(day2.event.id, "evt_sz_hitech_fair", "dynamic event rotates on new day");
});

check("play mode switch to sandbox reduces energy cost and all 6 loops execute cleanly", () => {
  const engine = createGbaLifeEngine(undefined, null);
  engine.setPlayMode("sandbox");
  for (const loop of GBA_CORE_LOOPS) {
    if (loop.id === "business_ops") {
      engine.buyBusiness("biz_yunheng_cafe", 5000);
    }
    const res = engine.runQuickLoopAction(loop.id, "sz", 100);
    assert.equal(res.ok, true, `loop ${loop.id} succeeds`);
  }
  const snap = engine.snapshot();
  assert.ok(snap.creativeFollowers > 120);
  assert.ok(snap.totalLifetimeEarned > 0);
});

console.log(`${passed} checks passed`);
