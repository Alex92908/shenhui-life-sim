import assert from "node:assert/strict";
import { Vector3 } from "three";
import { stepRailCabin } from "../gameplay/railCabinWalk";

const p = new Vector3(0, 0.87, -5);
for (let i = 0; i < 100; i++) stepRailCabin(p, { x: 0, y: 1 }, Math.PI, 0.1, true);
assert.equal(p.z, 6.85);
for (let i = 0; i < 30; i++) stepRailCabin(p, { x: 1, y: 0 }, 0, 0.1, true);
assert.equal(p.x, 0.32, "Closed doors and seat rows block lateral movement");
for (let i = 0; i < 30; i++) stepRailCabin(p, { x: 1, y: 0 }, 0, 0.1, true, true);
assert.equal(p.x, 1.28, "An open vestibule permits approaching the doorway");
assert.equal(p.y, 0.87);
const q = new Vector3(0, 0.87, 0);
const heading = stepRailCabin(q, { x: 0, y: 1 }, 0, 0.1, false);
assert.ok(q.z < 0 && Math.abs(Math.abs(heading!) - Math.PI) < 1e-6);
console.log("PASS rail cabin aisle, door and camera-relative movement");
