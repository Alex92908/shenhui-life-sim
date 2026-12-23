import assert from "node:assert/strict";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createWaterfowl } from "../gameplay/waterfowl";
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

  const warmScene = new THREE.Scene();
  const warmCallbacks = new Set<() => void>();
  let readyCalls = 0;
  const preparation = {
    warm: (_mesh: THREE.Mesh, ready: () => void) => {
      warmCallbacks.add(ready);
      return () => { warmCallbacks.delete(ready); };
    },
    ready: () => { readyCalls++; },
  };
  const staged = createStreamedGroundCover(warmScene, city, new Set(), new Set(), false, preparation);
  assert.ok(warmCallbacks.size > 0);
  assert.equal(warmScene.children[0]?.visible, false);
  assert.equal(readyCalls, 0);
  for (const ready of warmCallbacks) ready();
  assert.equal(readyCalls, 1);
  staged.update(true, false);
  assert.equal(warmScene.children[0]?.visible, true);
  staged.dispose();
  warmCallbacks.clear();
  const abandoned = createStreamedGroundCover(warmScene, city, new Set(), new Set(), false, preparation);
  assert.ok(warmCallbacks.size > 0);
  abandoned.dispose();
  assert.equal(warmCallbacks.size, 0);
  assert.equal(readyCalls, 1);
  console.log("PASS replacement ground cover waits for shader work and cancels abandoned jobs");
} finally {
  globalThis.requestAnimationFrame = oldRequestAnimationFrame;
  globalThis.cancelAnimationFrame = oldCancelAnimationFrame;
}

const originalLoad = GLTFLoader.prototype.loadAsync;
const waterfowlRequests: string[] = [];
GLTFLoader.prototype.loadAsync = async (url) => {
  waterfowlRequests.push(url);
  return { scene: new THREE.Group(), animations: [] } as unknown as Awaited<ReturnType<GLTFLoader["loadAsync"]>>;
};
try {
  const square = (x: number): [number, number][] => [[x, 0], [x + 8, 0], [x + 8, 8], [x, 8], [x, 0]];
  const wildlifeCity = createEmptySliceCity();
  wildlifeCity.greenAreas = [
    { id: "pond-under-grass", osmId: 1, kind: "water", name: null, footprint: square(0) },
    { id: "grass", osmId: 2, kind: "grass", name: null, footprint: square(0) },
    { id: "open-pond", osmId: 3, kind: "water", name: null, footprint: square(12) },
    { id: "unrendered-pond", osmId: 4, kind: "water", name: null, footprint: square(24) },
  ];
  const scene = new THREE.Scene();
  const wildlife = createWaterfowl(scene, wildlifeCity.greenAreas, [], [], {
    hasWaterArea: (id) => id !== "unrendered-pond",
    groundHeightAt: () => 0,
  });
  try {
    assert.equal(waterfowlRequests.length, 0, "wildlife assets are deferred until the habitat is approached");
    wildlife.update(1 / 60, { x: 1000, z: 1000 });
    assert.equal(waterfowlRequests.length, 0);
    wildlife.update(1 / 60, { x: 15, z: 4 });
    assert.ok(waterfowlRequests.some((url) => url.includes("koi")));
    await Promise.resolve();
    wildlife.update(1 / 60, { x: 15, z: 4 });
    const visibleFish = scene.children.filter((child) => child.name === "water-koi-fish" && child.visible);
    assert.ok(visibleFish.length > 0, "the exposed pond keeps its fish");
    assert.ok(visibleFish.every((fish) => fish.position.x >= 12 && fish.position.x <= 20),
      "fish in grass-covered and unrendered ponds must be hidden");
  } finally {
    wildlife.dispose();
  }
} finally {
  GLTFLoader.prototype.loadAsync = originalLoad;
}
console.log("PASS koi only appear on exposed, rendered ponds");
