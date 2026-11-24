import assert from "node:assert/strict";
import { buildTriangleSoup } from "../nav";
const floor: [number, number][][] = [[[0, 0], [0, 20], [20, 0]]];
const inside: [number, number][] = [[1, 1], [2, 1], [2, 2], [1, 2]];
assert.equal(buildTriangleSoup(floor, []).triangleCount, 1);
assert.equal(buildTriangleSoup(floor, [{ footprint: inside }]).triangleCount, 0,
  "a fully contained building must not become walkable floor");
assert.equal(buildTriangleSoup(floor, [{ footprint: [...inside].reverse() }]).triangleCount, 0);
assert.equal(buildTriangleSoup(floor, [{ footprint: [[21,21],[22,21],[22,22],[21,22]] }]).triangleCount, 1);
console.log("PASS navigation rejects fully enclosed buildings, preserving unrelated floor");
