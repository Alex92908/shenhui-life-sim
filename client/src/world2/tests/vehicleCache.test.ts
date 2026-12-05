import assert from "node:assert/strict";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createVehicleController } from "../gameplay/vehicle";

const originalLoad = GLTFLoader.prototype.loadAsync;
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
const pending: Array<() => void> = [];
const resources: Array<{ geometry: number; material: number; texture: number }> = [];
Object.defineProperty(globalThis, "window", { configurable: true, value: { addEventListener() {}, removeEventListener() {} } });
GLTFLoader.prototype.loadAsync = function () {
  const count = { geometry: 0, material: 0, texture: 0 };
  resources.push(count);
  const texture = new THREE.Texture();
  const material = new THREE.MeshStandardMaterial({ map: texture });
  const geometry = new THREE.BoxGeometry(1, 1, 2);
  texture.addEventListener("dispose", () => count.texture++);
  material.addEventListener("dispose", () => count.material++);
  geometry.addEventListener("dispose", () => count.geometry++);
  const scene = new THREE.Group();
  // Shared resources inside one vehicle must be released exactly once.
  scene.add(new THREE.Mesh(geometry, material), new THREE.Mesh(geometry, material));
  return new Promise<GLTF>((resolve) => pending.push(() => resolve({ scene } as GLTF)));
};
const settle = async () => { pending.shift()!(); await Promise.resolve(); await Promise.resolve(); };
try {
  const scene = new THREE.Scene();
  let playerX = 0;
  let physicsEnabled = true;
  const controller = createVehicleController({
    scene, spawn: { x: 0, z: 0, heading: 0 }, getPlayerPos: () => ({ x: playerX, y: 0, z: 0 }),
    createVehicle: () => ({
      position: () => ({ x: 0, y: 0, z: 0 }), heading: () => 0, speedKmh: () => 0,
      setEnabled(enabled) { physicsEnabled = enabled; },
      drive() {}, configure() {}, place() {},
    }),
  });
  assert.equal(physicsEnabled, false, "the unloaded parked car must not block the street");
  await settle();
  controller.update(1 / 60);
  assert.equal(physicsEnabled, false, "the parked body waits if the player is inside its footprint");
  playerX = 5;
  controller.update(1 / 60);
  assert.equal(physicsEnabled, true, "the visible vehicle is solid once the player clears it");
  controller.selectType("出租车"); await settle();
  controller.selectType("轿车");
  assert.equal(pending.length, 0, "cached ride must not load again");
  assert.equal(controller.meshKind, "glb");
  controller.selectType("面包车"); await settle();
  controller.selectType("货车"); await settle();
  assert.deepEqual(resources[1], { geometry: 1, material: 1, texture: 1 }, "least recently used taxi is evicted");
  assert.equal(resources[0]!.geometry, 0, "recent sedan remains cached");
  controller.selectType("自行车");
  controller.selectType("轿车");
  await settle();
  assert.equal(controller.vehicleName, "轿车");
  assert.deepEqual(resources[4], { geometry: 1, material: 1, texture: 1 }, "stale load is released");
  controller.selectType("摩托车");
  controller.dispose();
  await settle();
  for (const count of resources) assert.deepEqual(count, { geometry: 1, material: 1, texture: 1 });
  assert.equal(scene.children.length, 0);
  console.log("PASS vehicle cache reuse, LRU eviction, stale load and teardown disposal");
  // First driving update can run before any parked-frame update at the new location.
  // A shoreline classifier may still report this coastal parking spot as water.
  for (const boardDirectly of [false, true]) {
    const coast = { x: -7490, y: 0.6, z: 285 };
    let position = { ...coast };
    const vehicle = createVehicleController({
      scene, spawn: { ...coast, heading: 0 }, getPlayerPos: () => coast,
      isWater: (x) => x < -7400,
      createVehicle: () => ({
        position: () => position, heading: () => 0, speedKmh: () => 0,
        drive() {}, configure() {},
        place(x, z) { position = { x, y: coast.y, z }; },
      }),
    });
    await settle();
    try {
      assert.ok(boardDirectly ? vehicle.boardAtPose(coast.x, coast.z, 0) : vehicle.tryEnter());
      vehicle.update(1 / 60);
      assert.ok(Math.hypot(position.x - coast.x, position.z - coast.z) < 3,
        "boarding a coastal vehicle must keep the driver near the vehicle");
    } finally {
      vehicle.dispose();
    }
  }
  console.log("PASS first coastal driving frame cannot roll back to city origin");
} finally {
  GLTFLoader.prototype.loadAsync = originalLoad;
  if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
  else Reflect.deleteProperty(globalThis, "window");
}
