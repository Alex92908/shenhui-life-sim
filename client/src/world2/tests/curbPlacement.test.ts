import assert from "node:assert/strict";
import type { SliceFixture, SliceRoad } from "../cityData";
import { createCurbPlacement } from "../render/curbPlacement";

const placement = createCurbPlacement();
const horizontal: SliceRoad = {
  id: "r1", osmId: 1, name: null, kind: "secondary", widthM: 10,
  points: [[-70, 0], [70, 0]],
};
const vertical: SliceRoad = {
  id: "r2", osmId: 2, name: null, kind: "primary", widthM: 14,
  points: [[0, -70], [0, 70]],
};
placement.addRoad(horizontal);
placement.addRoad(vertical);
placement.addRoad({
  id: "overpass", osmId: 3, name: null, kind: "primary", widthM: 40, bridge: "yes", layer: 1,
  points: [[-70, 10], [70, 10]],
});
const stop: SliceFixture = { id: "stop", osmId: 5, kind: "bus_stop", name: "高新中", position: [-3, 0.2] };
const crossing: SliceFixture = { id: "cross", osmId: 6, kind: "crossing", name: null, position: [-13, 0] };
const result = placement.busStop(stop, [crossing]);
assert.ok(result, "the stop must still be reachable beside the intersection");
const alongX = Math.cos(result.yaw), alongZ = -Math.sin(result.yaw);
for (const a of [-2.75, 2.75]) for (const n of [-1.05, 1.05]) {
  const x = result.x + alongX * a - alongZ * n;
  const z = result.z + alongZ * a + alongX * n;
  assert.ok(Math.abs(x) > 7 && Math.abs(z) > 5, "the shelter stays outside both carriageways");
}
assert.ok(Math.hypot(result.x - crossing.position[0], result.z - crossing.position[1]) >= 6.2);
const gate = placement.pose({ ...stop, kind: "barrier", yaw: Math.PI / 4, widthM: 3.2 });
assert.equal(gate.yaw, Math.PI / 4);
assert.equal(gate.width, 3.2);
console.log("PASS shelters clear both legs of a junction, preserve explicit crossings and ignore high bridges");
