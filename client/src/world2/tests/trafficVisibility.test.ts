import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createTraffic } from "../gameplay/traffic";
import type { SliceCity } from "../cityData";
const city = JSON.parse(readFileSync(new URL("../data/slice-city.json", import.meta.url), "utf8")) as SliceCity;
const original = GLTFLoader.prototype.loadAsync;
GLTFLoader.prototype.loadAsync = async function () {
  const scene = new THREE.Group();
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 2), new THREE.MeshStandardMaterial()));
  return { scene, animations: [new THREE.AnimationClip("sit", 1, [])] } as unknown as GLTF;
};
let traffic: ReturnType<typeof createTraffic> | undefined;
try {
  const scene = new THREE.Scene();
  traffic = createTraffic(scene, city.roads);
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  traffic.update(0);
  const actors = scene.children.filter((o) => o.visible);
  assert.ok(actors.length > 0);
  const before = actors.map((o) => o.position.clone());
  traffic.update(1, { x: 1e7, z: 1e7 });
  assert.ok(actors.every((o) => !o.visible));
  assert.ok(actors.some((o, i) => o.position.distanceTo(before[i]!) > 0.1), "culled traffic must keep advancing");
  const nearby = actors[0]!;
  traffic.update(0, { x: nearby.position.x, z: nearby.position.z });
  assert.equal(nearby.visible, true, "traffic must reappear when approached");
  traffic.update(0, { x: nearby.position.x, z: nearby.position.z }, false);
  assert.equal(nearby.visible, false, "interiors hide exterior traffic");
  traffic.update(0, { x: nearby.position.x, z: nearby.position.z }, true);
  assert.equal(nearby.visible, true);
  traffic.dispose();
  traffic = undefined;
  assert.equal(scene.children.length, 0);
  console.log("PASS traffic culling, offscreen motion, re-entry and teardown");
} finally {
  traffic?.dispose();
  GLTFLoader.prototype.loadAsync = original;
}
