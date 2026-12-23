import assert from "node:assert/strict";
import * as THREE from "three";
import {
  computeHomeFurnitureScale,
  createDefaultHomeBlueprint,
  getEffectiveFloorData,
  getHomeArchitectureSpec,
  updateActiveFloorData,
} from "../data/homeDesignerBlueprint";
import { createHome, FURNITURE, HOME_RENT } from "../gameplay/home";
import { getZhuyahomeShowcase, ZHUYAHOME_CATALOG } from "../data/zhuyahomeShowcases";
import { connectShowcaseDoors } from "../gameplay/showcaseDoors";
import { STALLS, payForStall } from "../gameplay/stalls";
import { createSliceLedger } from "../gameplay/task";
import { createPhysicsWorld } from "../physics";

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

check("the restaurant keeps two complete booths and clears their aisle", () => {
  const restaurant = getZhuyahomeShowcase("set_restaurant")!;
  const living = restaurant.floors[0]!.find((room) => room.id === "living")!;
  const booths = living.items.filter((item) => item.furnitureId === "seat-diner-booth");
  assert.equal(booths.length, 2);
  assert.equal(ZHUYAHOME_CATALOG["seat-diner-booth"]!.fit, "contain");
  assert.ok(living.items.every((item) => item.x < 2330 || item.z < 530 || booths.includes(item)));
  assert.ok(restaurant.floors.flat(2).every((room) =>
    room.items.every((item) => !["proc-chandelier-crystal", "outdoor-patio-set"].includes(item.furnitureId))));
});

check("moving a showroom table carries its place setting and preserves the default layout", () => {
  const blueprint = createDefaultHomeBlueprint("set_restaurant");
  const original = getZhuyahomeShowcase(blueprint.floorplanId)!.floors[0]!;
  const room = original.find((entry) => entry.items.some((item) => item.supportId))!;
  const plate = room.items.find((item) => item.supportId)!;
  const table = room.items.find((item) => item.placementId === plate.supportId)!;
  const edited = getZhuyahomeShowcase(blueprint.floorplanId, {
    ...blueprint,
    showcaseMoves: { [table.placementId!]: { x: table.x + 20, z: table.z + 10 } },
  })!.floors[0]!.find((entry) => entry.id === room.id)!;
  const moved = edited.items.find((item) => item.placementId === plate.placementId)!;
  assert.equal(moved.x, plate.x + 20);
  assert.equal(moved.z, plate.z + 10);
  assert.equal(original.find((entry) => entry.id === room.id)!.items.find((item) => item.placementId === table.placementId)!.x, table.x);
});

const physics = await createPhysicsWorld();
try {
  check("the door collider follows the hinge and the closing leaf waits for the player", () => {
    const frame = new THREE.Group();
    frame.position.set(4, 0, 6);
    const leaf = new THREE.Group();
    leaf.position.x = -0.5;
    const panel = new THREE.Mesh(new THREE.BoxGeometry(1, 2.1, 0.04));
    panel.position.set(0.5, 1.05, 0);
    frame.add(leaf);
    leaf.add(panel);
    const door = { kind: "swing_single" as const, x: 0, y: 0, z: 0, doorW: 1, doorH: 2.1, leafA: leaf, progress: 0 };
    const colliders: Parameters<typeof connectShowcaseDoors>[2] = [];
    const { update, blocksWalkAt } = connectShowcaseDoors(physics, [door], colliders);
    const collider = colliders[0]!;
    const checkCenter = () => {
      const center = panel.getWorldPosition(new THREE.Vector3());
      const position = collider.translation();
      assert.ok(center.distanceTo(new THREE.Vector3(position.x, position.y, position.z)) < 0.0001);
    };
    checkCenter();
    assert.ok(blocksWalkAt(4, 0.9, 6, 0.28));
    update(0.125, undefined, () => ({ x: 4, y: 0.9, z: 7.8 }));
    assert.equal(door.progress, 1);
    assert.ok(!blocksWalkAt(4, 0.9, 6, 0.28));
    assert.ok(panel.getWorldPosition(new THREE.Vector3()).z < 6);
    checkCenter();
    update(0.125, { x: 4, y: 0.9, z: 6 });
    assert.equal(door.progress, 1);
    update(0.125);
    assert.equal(door.progress, 0);
    checkCenter();
    panel.geometry.dispose();
    if (Array.isArray(panel.material)) panel.material.forEach((m) => m.dispose());
    else panel.material.dispose();
  });
} finally {
  physics.world.free();
}

console.log(`${passed} checks passed`);
