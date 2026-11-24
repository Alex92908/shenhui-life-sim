import assert from "node:assert/strict";
import * as THREE from "three";
import { createEmptySliceCity } from "../cityData";
import { createStreamedGroundCover } from "../render/streamedGroundCover";

const city = createEmptySliceCity();
city.greenAreas = Array.from({ length: 1_200 }, (_, index) => {
  const x = (index % 40) * 20;
  const z = Math.floor(index / 40) * 20;
  return {
    id: `park-${index}`, osmId: index + 1, kind: "park", name: null,
    footprint: [[x, z], [x + 12, z], [x + 12, z + 12], [x, z + 12], [x, z]] as [number, number][],
  };
});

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
  const syncScene = new THREE.Scene();
  const sync = createStreamedGroundCover(syncScene, city, new Set(), new Set());
  const progressiveScene = new THREE.Scene();
  const progressive = createStreamedGroundCover(progressiveScene, city, new Set(), new Set(), true);
  let frameCount = 0;
  while (frames.length && frameCount < 1_000) {
    frames.shift()!.callback(performance.now());
    frameCount++;
  }
  assert.ok(frameCount > 1, "ground cover geometry should be attached over multiple frames");
  assert.ok(frameCount < 1_000, "progressive ground cover should finish");
  assert.equal(progressiveScene.children[0]!.children.length, syncScene.children[0]!.children.length);
  assert.ok(progressive.buildMaxBatchMs < 16, `ground cover blocked a frame for ${progressive.buildMaxBatchMs.toFixed(1)}ms`);
  progressive.dispose();
  sync.dispose();
  console.log(`PASS progressive ground cover matches sync mesh count over ${frameCount} frames (max slice ${progressive.buildMaxBatchMs.toFixed(1)}ms)`);
} finally {
  globalThis.requestAnimationFrame = oldRequestAnimationFrame;
  globalThis.cancelAnimationFrame = oldCancelAnimationFrame;
}
