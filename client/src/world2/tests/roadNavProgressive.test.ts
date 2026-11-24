import assert from "node:assert/strict";
import { RoadNavGraph } from "../gameplay/roadNav";
import type { SliceRoad } from "../cityData";

const roads: SliceRoad[] = Array.from({ length: 24 }, (_, roadIndex) => ({
  id: `r${roadIndex}`,
  osmId: roadIndex + 1,
  name: null,
  kind: "residential",
  points: Array.from({ length: 181 }, (_, pointIndex) => [pointIndex * 7, roadIndex * 38] as [number, number]),
}));
const focus = { x: 540, y: 0, z: 380 };
const sync = new RoadNavGraph();
sync.setRoads(roads, focus);

const frames: Array<{ id: number; callback: FrameRequestCallback }> = [];
let nextFrameId = 0;
const oldRequestAnimationFrame = globalThis.requestAnimationFrame;
const oldCancelAnimationFrame = globalThis.cancelAnimationFrame;
globalThis.requestAnimationFrame = ((callback: FrameRequestCallback) => {
  const id = ++nextFrameId;
  frames.push({ id, callback });
  return id;
}) as typeof requestAnimationFrame;
globalThis.cancelAnimationFrame = ((id: number) => {
  const index = frames.findIndex((frame) => frame.id === id);
  if (index >= 0) frames.splice(index, 1);
}) as typeof cancelAnimationFrame;

try {
  const progressive = new RoadNavGraph();
  progressive.setRoadsProgressive(roads, focus);
  let frameCount = 0;
  while (frames.length && frameCount < 1000) {
    frames.shift()!.callback(performance.now());
    frameCount++;
  }
  assert.ok(frameCount > 1, "dense city navigation should yield across animation frames");
  assert.ok(frameCount < 1000, "progressive road graph should finish");
  assert.ok(progressive.size > 0);
  assert.deepEqual(progressive.findPath([5, 2.2], [900, 2.2]), sync.findPath([5, 2.2], [900, 2.2]));
  assert.equal(progressive.blocksSegment([200, -30], [200, 30]), sync.blocksSegment([200, -30], [200, 30]));
  assert.ok(progressive.maxRebuildBatchMs < 16, `a navigation slice blocked a frame for ${progressive.maxRebuildBatchMs.toFixed(1)}ms`);
  progressive.dispose();
  console.log(`PASS progressive road nav preserves paths and yields across ${frameCount} frames (max slice ${progressive.maxRebuildBatchMs.toFixed(1)}ms)`);

  const longRoad: SliceRoad = {
    id: "long-city-link", osmId: 999, name: "long-city-link", kind: "primary",
    points: Array.from({ length: 501 }, (_, index) => [index * 7, 2.2] as [number, number]),
  };
  const longRange = new RoadNavGraph();
  longRange.setRoads([longRoad], { x: 0, y: 0, z: 0 });
  const longPath = longRange.findPath([5, 2.2], [3_495, 2.2]);
  assert.ok(longPath.length > 400, "roads in the supplied streamed cells should remain connected beyond 1.28 km");
  assert.ok(longPath.at(-1)![0] > 3_400, "the route should reach the destination past the old local radius");
  longRange.dispose();
  console.log(`PASS road navigation covers the supplied streamed road extent (${longPath.length} nodes, ${Math.round(longPath.at(-1)![0])} m)`);
} finally {
  globalThis.requestAnimationFrame = oldRequestAnimationFrame;
  globalThis.cancelAnimationFrame = oldCancelAnimationFrame;
}
