import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { buildRoads, disposeRoads, polylineRibbon } from "../render/roads";
import { chunkRectOf, roadKeysForCity } from "../render/streaming";
import { setPavementWetness } from "../render/wetPavement";
import type { SliceCity } from "../cityData";
const city = JSON.parse(readFileSync(new URL("../data/slice-city.json", import.meta.url), "utf8")) as SliceCity;
const original = Object.getOwnPropertyDescriptor(globalThis, "document");
let canvases = 0;
Object.defineProperty(globalThis, "document", { configurable: true, value: {
  createElement: () => {
    canvases++;
    return { width: 0, height: 0, getContext: () => ({
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(220) }),
      drawImage() {},
      putImageData() {},
    }) };
  },
} });
const groups: THREE.Group[] = [];
const maps = (group: THREE.Group) => {
  const result = new Set<THREE.Texture>();
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const map = (mat as THREE.MeshStandardMaterial).map;
      if (map) result.add(map);
    }
  });
  return [...result];
};
const pavedMaterial = (group: THREE.Group) => group.children
  .filter((child): child is THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> => child instanceof THREE.Mesh)
  .map((mesh) => mesh.material)
  .find((material) => material.map?.userData.roadSurfaceShared)!;
try {
  for (const way of [[[0, 0], [16, 0]], [[16, 0], [0, 0]], [[0, 0], [0, 16]]] as [number, number][][]) {
    const ribbon = polylineRibbon(way, 6, 0.04);
    for (let i = 0; i < ribbon.positions.length; i += 9) {
      const a = new THREE.Vector3().fromArray(ribbon.positions, i);
      const b = new THREE.Vector3().fromArray(ribbon.positions, i + 3);
      const c = new THREE.Vector3().fromArray(ribbon.positions, i + 6);
      assert.ok(b.sub(a).cross(c.sub(a)).y > 0, "road triangles must face the street camera from above");
    }
  }
  const keys = roadKeysForCity(city);
  const clipRect = chunkRectOf(keys[Math.floor(keys.length / 2)]!);
  const start = performance.now();
  const first = buildRoads(city, { clipRect }); groups.push(first);
  const coldMs = performance.now() - start;
  const textures = maps(first);
  assert.ok(textures.length > 0);
  const pavement = pavedMaterial(first);
  const dryRoughness = pavement.roughness;
  const dryColor = pavement.color.clone();
  setPavementWetness(1.15);
  assert.ok(pavement.roughness < dryRoughness && pavement.color.r < dryColor.r);
  const canvasCount = canvases;
  const warmStart = performance.now();
  const second = buildRoads(city, { clipRect }); groups.push(second);
  const warmMs = performance.now() - warmStart;
  assert.equal(pavedMaterial(second), pavement, "live tiles share one pavement material");
  assert.deepEqual(maps(second), textures, "live chunks must share texture objects");
  assert.equal(pavedMaterial(second).roughness, pavement.roughness,
    "a road built during rain must load with the same wet finish as its neighbors");
  setPavementWetness(0);
  assert.equal(pavement.roughness, dryRoughness);
  assert.ok(pavement.color.equals(dryColor));
  // A missing surface may create and immediately release an unused texture;
  // the textures actually held by chunks must remain shared.
  let released = 0;
  for (const texture of textures) texture.addEventListener("dispose", () => released++);
  disposeRoads(first);
  assert.equal(released, 0, "another live chunk still uses these textures");
  disposeRoads(second);
  assert.equal(released, textures.length);
  disposeRoads(second);
  assert.equal(released, textures.length, "repeated cleanup must not release shared textures twice");
  console.log(JSON.stringify({ coldMs, warmMs, sharedTextures: textures.length, firstCanvases: canvasCount, totalCanvases: canvases }));
  console.log("PASS road surface cache sharing and reference-counted release (headless CPU only)");
} finally {
  setPavementWetness(0);
  for (const group of groups) disposeRoads(group);
  if (original) Object.defineProperty(globalThis, "document", original);
  else Reflect.deleteProperty(globalThis, "document");
}
