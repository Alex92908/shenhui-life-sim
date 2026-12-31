import assert from "node:assert/strict";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createVehicleController } from "../gameplay/vehicle";
import { createVehicleWheelRig } from "../gameplay/vehicleRig";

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

  // The traffic model already has detached wheel meshes under its axle
  // pivots. After handoff the cloned pivots must remain the animation targets.
  for (const reverse of [false, true]) {
    for (const bridge of [false, true]) {
      let pos = { x: 0, y: 0.72, z: 0 };
      let shore = 0;
      const car = createVehicleController({
        scene, spawn: { ...pos, heading: 0 }, getPlayerPos: () => pos,
        groundHeightAt: () => shore,
        getDeckHeightAt: () => bridge ? 0.58 : null,
        isWater: x => Math.abs(x) > 1,
        createVehicle: () => ({
          position: () => pos, speedKmh: () => 0, heading: () => 0,
          drive() {}, configure() {},
          place(x, z, _heading, floor = 0) { pos = { x, y: floor + 0.72, z }; },
        }),
      });
      await settle();
      try {
        shore = 0.58;
        car.update(1 / 60);
        assert.ok(pos.y >= 1.29, "parked car follows streamed pavement");
        assert.ok(car.boardAtPose(0, 0, 0));
        car.setPedalInput?.(!reverse, reverse);
        car.update(1 / 60);
        pos = { ...pos, x: reverse ? -1.1 : 1.1 };
        car.update(1 / 60);
        assert.equal(Math.abs(pos.x) > 1, bridge, "only a supporting deck permits water crossing");
      } finally { car.dispose(); }
    }
  }
  const trafficVisual = new THREE.Group();
  const truckModel = new THREE.Group();
  trafficVisual.add(truckModel);
  const rubber = new THREE.MeshStandardMaterial();
  const metal = new THREE.MeshStandardMaterial();
  for (const [side, x] of [["left", -0.9], ["right", 0.9]] as const) {
    for (const [wheel, z] of [[`front-${side}`, 2.45], [`rear-${side}`, -1.3], [`tag-${Math.sign(x)}`, -2.55]] as const) {
      for (const [part, radius, material] of [["rubber", 0.47, rubber], ["metal", 0.25, metal]] as const) {
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.3), material);
        mesh.name = `wheel-${wheel}/${part}`;
        mesh.position.set(x, 0.47, z);
        mesh.rotation.z = Math.PI / 2;
        truckModel.add(mesh);
      }
    }
  }
  createVehicleWheelRig(trafficVisual, truckModel);
  const wheelNodes = (root: THREE.Object3D) => {
    const nodes: THREE.Object3D[] = [];
    root.traverse(node => { if (node.name === "vehicle-wheel-roll") nodes.push(node); });
    return nodes;
  };
  assert.equal(wheelNodes(trafficVisual).length, 6, "tires and hubs share one pivot per wheel, including the tag axle");
  let truckPosition = { x: 0, y: 0, z: 0 };
  const truck = createVehicleController({
    scene, spawn: { x: 0, z: 0, heading: Math.PI / 2 },
    getPlayerPos: () => ({ x: 0, y: 0, z: 0 }),
    stick: { current: { x: 1, y: 1 } },
    createVehicle: () => ({
      position: () => truckPosition, heading: () => Math.PI / 2, speedKmh: () => 18,
      drive() {}, configure() {},
      place(x, z) { truckPosition = { x, y: 1.6, z }; },
    }),
  });
  await settle();
  try {
    assert.ok(truck.boardAtPose(42, -25, Math.PI / 2, "大型货车", { visual: trafficVisual }));
    assert.equal(truck.meshKind, "glb");
    const wheels = wheelNodes(truck.carGroup);
    assert.equal(wheels.length, 6);
    truckPosition.z += 0.31;
    truck.update(1 / 60);
    assert.ok(wheels.every(wheel => wheel.rotation.x > 0.1), "each wheel rolls with the player's actual forward displacement");
    assert.equal(wheels.filter(wheel => Math.abs(wheel.parent!.rotation.y) > 0.01).length, 2, "only the front axle steers");
    truckPosition.z -= 0.62;
    truck.update(1 / 60);
    assert.ok(wheels.every(wheel => wheel.rotation.x < -0.1), "reverse movement reverses every wheel");
    assert.ok(wheelNodes(trafficVisual).every(wheel => wheel.rotation.x === 0), "the retired source rig does not receive player inputs");
  } finally {
    truck.dispose();
  }
  console.log("PASS vehicle handoff preserves all wheel pivots and tracks forward, reverse and steering");
} finally {
  GLTFLoader.prototype.loadAsync = originalLoad;
  if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
  else Reflect.deleteProperty(globalThis, "window");
}
