import assert from "node:assert/strict";
import { describeFrameGap, type AssetWarmupLog } from "../render/frameDiagnostics";
import { createPerfBaselineTracker } from "../render/perfBaseline";

const asset = (label: string, start: number, end: number): AssetWarmupLog =>
  ({ kind: "texture", label, start, end, programsAdded: 0 });

const precedingFrame = { rafAt: 100, start: 101, end: 106, phases: { render: 3, player: 1 } };
const gap = describeFrameGap(precedingFrame, 125, 126, [
  asset("earlier", 88, 99),
  asset("part of game callback", 102, 105),
  asset("road surface", 108, 118),
  asset("after this frame", 130, 132),
]);

assert.equal(gap.intervalMs, 25);
assert.equal(gap.appMs, 5);
assert.equal(gap.unaccountedMs, 10);
assert.deepEqual(gap.phases, { render: 3, player: 1 });
assert.deepEqual(gap.assets.map(({ label }) => label), ["road surface"]);

const noAssetWork = describeFrameGap(precedingFrame, 117, 118, []);
assert.equal(noAssetWork.unaccountedMs, 12);
assert.deepEqual(noAssetWork.assets, []);

// A delayed callback has a wider wall-clock window than the browser's RAF timestamp.
const delayed = describeFrameGap(precedingFrame, 117, 145, [asset("upload", 107, 140)]);
assert.equal(delayed.intervalMs, 17);
assert.equal(delayed.callbackSpacingMs, 44);
assert.equal(delayed.assetMs, 33);
assert.equal(delayed.unaccountedMs, 6);

const baseline = createPerfBaselineTracker();
baseline.recordFrame(8.33);
baseline.recordFrame(640);
baseline.recordFrame(0, undefined, 120);
assert.equal(baseline.summary().maxMs, 640);
assert.equal(baseline.summary().peakHeapMB, 120);
console.log("PASS frame gaps use the preceding game callback and only the intervening resource work");
