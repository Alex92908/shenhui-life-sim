import assert from "node:assert/strict";
import * as THREE from "three";
import { createEmptySliceCity } from "../cityData";
import { createWorldProps, placementsForSteps } from "../gameplay/worldProps";

const city = createEmptySliceCity();
city.buildings = Array.from({ length: 8_000 }, (_, index) => {
  const x = index % 80;
  const z = Math.floor(index / 80);
  return {
    id: `b${index}`, osmId: index + 1, name: null, kind: "other", enterable: null,
    height: 8, levels: 2, footprint: [[x, z], [x + 4, z], [x + 4, z + 4], [x, z + 4], [x, z]] as [number, number][],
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
  const sync = createWorldProps(syncScene, city);
  const progressiveScene = new THREE.Scene();
  const progressive = createWorldProps(progressiveScene, city, [], undefined, true);
  let frameCount = 0;
  while (frames.length && frameCount < 1_000) {
    frames.shift()!.callback(performance.now());
    frameCount++;
  }
  assert.ok(frameCount > 1, "world prop building and footprint indexing should yield over multiple frames");
  assert.ok(frameCount < 1_000, "progressive world prop build should finish");
  assert.equal(progressive.count, sync.count, "progressive placement must preserve actor count");
  assert.equal(progressiveScene.children.length, syncScene.children.length, "progressive placement must preserve attached groups");
  assert.ok(progressive.buildMaxBatchMs < 16, `a placement slice blocked a frame for ${progressive.buildMaxBatchMs.toFixed(1)}ms`);
  progressive.dispose();
  sync.dispose();
  console.log(`PASS progressive world prop indexing yields across ${frameCount} frames (max slice ${progressive.buildMaxBatchMs.toFixed(1)}ms)`);
} finally {
  globalThis.requestAnimationFrame = oldRequestAnimationFrame;
  globalThis.cancelAnimationFrame = oldCancelAnimationFrame;
}

const avenue = createEmptySliceCity();
avenue.roads = [{ id: "a", osmId: 1, kind: "motorway", name: null, widthM: 26, points: [[-100, 0], [900, 0]] }];
avenue.fixtures = [0, 14, 25].map(z => ({
  id: String(z), osmId: z, name: null, kind: "tree", position: [0, z],
}));
assert.deepEqual([...placementsForSteps(avenue)].filter(Boolean).map(p => p!.z), [25],
  "mapped trunks and supports must clear the full carriageway");
