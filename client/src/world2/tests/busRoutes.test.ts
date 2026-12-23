import assert from "node:assert/strict";
import * as THREE from "three";
import { officialBusHops, type MappedBusRoute } from "../data/busRoutes";
import { createBusBoarding, createBusCollision } from "../gameplay/busBoarding";
import { addGroundPlane, createPhysicsWorld } from "../physics";
import { sameBusPlatform } from "../render/curbPlacement";

const route: MappedBusRoute = {
  ref: "M191",
  name: "高新园线",
  stops: [
    ["高新园", 0, 0],
    ["大冲", 400, 0],
    ["科技园", 800, 0],
  ],
};
const loaded = [
  { name: "高新园公交站", x: 4, z: 2 },
  { name: "科技园", x: 805, z: -3 },
  { name: "大冲", x: 390, z: 8 },
  { name: "附近商场", x: 30, z: 20 },
];

const hops = officialBusHops({ name: "高新园", x: 0, z: 0 }, loaded, [route]);
assert.deepEqual(hops.map((hop) => hop.name), ["大冲", "科技园"]);
assert.equal(hops[0]?.route, "M191 高新园线");
assert.equal(hops.some((hop) => hop.name === "附近商场"), false);
const platform = { name: "南油", x: 0, z: 0, yaw: Math.PI / 2, pullIn: { x: 2, z: 0, yaw: 0 } };
assert.ok(sameBusPlatform(platform, { ...platform, z: 15, pullIn: { ...platform.pullIn, z: 15 } }));
assert.equal(sameBusPlatform(platform, { ...platform, x: 5, pullIn: { x: 3, z: 0, yaw: Math.PI } }), false,
  "same-name stops on opposing carriageways keep separate signs");

const physics = await createPhysicsWorld();
const bus = createBusCollision(physics, new THREE.Group());
addGroundPlane(physics, 50);
bus.sync();
const stoppedCar = physics.world.createRigidBody(physics.rapier.RigidBodyDesc.fixed().setTranslation(0, 0.9, 8.6));
const carCollider = physics.world.createCollider(physics.rapier.ColliderDesc.cuboid(0.9, 0.9, 1.7), stoppedCar);
physics.markVehicleCollider(carCollider);
physics.step(1 / 60);
assert.ok(bus.clearance(0, 0, 0.1, 0, 4) < 2, "a stopped car is detected ahead of the bus");
assert.equal(bus.clearance(0, 0, 1.5, 0, 4), 0, "the bus cannot advance into the car");
physics.world.removeRigidBody(stoppedCar);
physics.step(1 / 60);
assert.equal(bus.clearance(0, 0, 1.5, 0, 4), Infinity, "the bus can continue once the lane clears");
bus.dispose();
physics.dispose();

const broken: MappedBusRoute = {
  ref: "1",
  name: "缺站",
  stops: [["高新园", 0, 0], ["未加载站", 200, 0], ["科技园", 800, 0]],
};
assert.deepEqual(officialBusHops({ name: "高新园", x: 0, z: 0 }, loaded, [broken]), []);

console.log("PASS bus rides follow the mapped stop order and do not skip a missing stop");

const boardingWorld = await createPhysicsWorld();
try {
  const scene = new THREE.Scene();
  const root = new THREE.Group();
  let poseTicks = 0;
  const stop = { id: "test-stop", alreadyRendered: false, name: "测试站", x: 3.4, z: 0, yaw: Math.PI / 2, pullIn: { x: 0, z: 0, yaw: 0 } };
  const bus = { root, doorSide: 1, setOpen() {}, roll() {}, ownRider() {}, dispose() { root.removeFromParent(); } };
  boardingWorld.world.createCollider(boardingWorld.rapier.ColliderDesc.cuboid(1, 1, 1).setTranslation(0, 1.5, -14));
  boardingWorld.step(1 / 60);
  const boarding = createBusBoarding(scene, stop, {
    kind: "glb", variant: "remy", url: null,
    createActor: () => ({
      group: new THREE.Group(), isGlb: true,
      setState() {}, setFacing() {}, setBikePedaling() {}, playJump() {},
      update() { poseTicks++; }, dispose() {},
    }),
  }, () => 0, bus, boardingWorld);
  assert.equal(poseTicks, 3, "All riders have an idle pose before being shown");
  for (let i = 1; i <= 3; i++) {
    const person = scene.getObjectByName(`公交排队乘客 ${i}`)!;
    assert.ok(person.position.x < stop.x - 0.7, "The queue is beside the bench on the curb side");
  }
  boarding.update(0.1);
  assert.equal(root.visible, false, "The blocked bus cannot advance");
  assert.equal(poseTicks, 6, "Waiting riders animate even while the bus is blocked");
  boarding.dispose();
} finally { boardingWorld.dispose(); }
