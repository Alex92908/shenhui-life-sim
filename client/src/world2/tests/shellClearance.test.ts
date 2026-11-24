import assert from "node:assert/strict";
import type { SliceBuilding } from "../cityData";
import { outsideBuildingCandidates, shouldRecoverFromShell, vehicleCoversDoor } from "../gameplay/shellClearance";
import { ringContains } from "../render/shoreGeometry";

const hall: SliceBuilding = {
  id: "hall", osmId: 1, name: "大厅", kind: "commercial", height: 40, levels: 10, enterable: null,
  footprint: [[0, 0], [80, 0], [80, 40], [0, 40], [0, 0]],
};

assert.equal(shouldRecoverFromShell(hall, 40, 0.05), false, "the entrance recess keeps the door interaction");
assert.equal(shouldRecoverFromShell(hall, 0.05, 20), true, "a player hugging a side wall is moved outside");
assert.equal(shouldRecoverFromShell(hall, 40, 20), true, "an old save in the middle of a large shell is moved outside");
const outside = outsideBuildingCandidates(hall, { x: 40, z: 20 }, [1.2, 3.5])[0];
assert.ok(outside);
assert.equal(ringContains(hall.footprint, outside.x, outside.z), false);
assert.equal(vehicleCoversDoor({ x: 40, z: 0, heading: 0 }, { length: 4.2, width: 1.8 }, { x: 40, z: 0 }), true);
assert.equal(vehicleCoversDoor({ x: 40, z: -8, heading: 0 }, { length: 4.2, width: 1.8 }, { x: 40, z: 0 }), false);
console.log("PASS shell recovery keeps the doorway and clears wall-hugs, parked cars, and oversized interiors");
