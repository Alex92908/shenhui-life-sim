import assert from "node:assert/strict";
import { ELEMENTS_FLOORS, ELEMENTS_ZONES, elementsCirculation } from "../gameplay/commercialInteriors";

const plan = elementsCirculation();
assert.deepEqual(plan.floors.map((floor) => floor.name), [...ELEMENTS_FLOORS]);
assert.deepEqual(plan.zones, [...ELEMENTS_ZONES]);
assert.equal(plan.escalators.length, 3);
for (let i = 0; i < plan.escalators.length; i++) {
  assert.equal(plan.escalators[i]!.fromY, plan.floors[i]!.y);
  assert.equal(plan.escalators[i]!.toY, plan.floors[i + 1]!.y);
  assert.match(plan.escalators[i]!.name, /扶梯/);
}
assert.ok(plan.floors.at(-1)!.y + 3 < 12.8);
console.log("PASS Elements circulation follows the published GF to L3 directory");
