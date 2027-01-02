import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createTraffic, permitsBus, pedestrianClearance, cycleLaneOffset } from "../gameplay/traffic";
import type { SliceCity } from "../cityData";
const city = JSON.parse(readFileSync(new URL("../data/slice-city.json", import.meta.url), "utf8")) as SliceCity;
const original = GLTFLoader.prototype.loadAsync;
let modelRequests = 0;
GLTFLoader.prototype.loadAsync = async function () {
  modelRequests++;
  const scene = new THREE.Group();
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 2), new THREE.MeshStandardMaterial()));
  return { scene, animations: [new THREE.AnimationClip("sit", 1, [])] } as unknown as GLTF;
};
let traffic: ReturnType<typeof createTraffic> | undefined;
try {
  const scene = new THREE.Scene();
  // A one-way tunnel approach leading only to a construction stub cannot
  // accept ambient vehicles. Preserve the other branch at its upstream fork.
  const link = (id: number, from: number, to: number, kind = "primary"): SliceCity["roads"][number] => ({
    id: "r" + id, osmId: id, name: null, kind, oneway: 1, points: [[0,from], [0,to]],
  });
  const links = [link(1,0,50), link(2,50,100), link(3,100,150), link(4,150,200,"construction")];
  traffic = createTraffic(scene, links);
  assert.equal(traffic.stats.routeDirections, 0);
  traffic.dispose();
  traffic = createTraffic(scene, [...links, {...link(5,50,120), points: [[0,50],[60,120]]}]);
  assert.equal(traffic.stats.routeDirections, 2);
  traffic.dispose();
  traffic = createTraffic(scene, city.roads);
  assert.equal(modelRequests, 0, "creating traffic does not download the vehicle roster");
  traffic.update(0, { x: 1e7, z: 1e7 });
  assert.equal(modelRequests, 0, "a distant view does not download vehicles");
  traffic.update(0);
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

  traffic = createTraffic(scene, [{
    id: "test-road", osmId: 1, name: null, kind: "primary", oneway: 1,
    points: [[0, 0], [0, 100]],
  }], [{ x: 0, z: 37, yaw: 0 }]);
  traffic.update(4.8);
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  const lead = scene.getObjectByName("traffic-robotaxi-3")!;
  const follower = scene.getObjectByName("traffic-taxi-2")!;
  for (let i = 0; i < 420; i++) traffic.update(1 / 60, undefined, true, [], 22);
  assert.ok(lead.visible && follower.visible, "queue vehicles are visible");
  assert.ok(lead.position.z <= 34.1 + 1e-6, "the lead vehicle holds before the red light");
  assert.ok(lead.position.z - follower.position.z >= 5.15 - 1e-6, "the following vehicle keeps a bumper gap");
  const tail = lead.getObjectByName("traffic-night-lights")!.children[2] as THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
  assert.equal(tail.material.color.getHex(), 0xff3826, "a stopped vehicle shows brighter brake lamps");
  for (let i = 0; i < 120; i++) traffic.update(1 / 60);
  assert.ok(lead.position.z > 37, "the queue resumes at green");
  console.log("PASS red-light queue, bumper gap, brake lamps and green release");

  traffic.dispose();
  const queuedRiders: Array<() => void> = [];
  traffic = createTraffic(scene, [{
    id: "curb-test", osmId: 2, name: null, kind: "primary", oneway: 1,
    widthM: 10, points: [[0, 0], [0, 300]],
  }], [], {
    warmObject(object, ready) {
      if (object.name === "traffic-vehicle-occupant") queuedRiders.push(ready);
      else ready();
    },
  });
  traffic.setRiderRig({
    kind: "glb", variant: "remy", url: null,
    createActor: () => ({
      group: new THREE.Group(), isGlb: true,
      setState() {}, playJump() {}, setFacing() {}, setBikePedaling() {}, update() {}, dispose() {},
    }),
  });
  traffic.update(0);
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  traffic.update(1 / 60);
  const bike = scene.getObjectByName("traffic-ebike-1")!;
  const rider = bike.getObjectByName("traffic-vehicle-occupant")!;
  assert.ok(rider, "a bike requests its rider before the bike becomes visible");
  assert.equal(bike.visible, false);
  assert.equal(rider.visible, false);
  for (const ready of queuedRiders) ready();
  traffic.update(1 / 60);
  assert.equal(bike.visible, true);
  assert.equal(rider.visible, true);
  const start = bike.position.z;
  const curb = { x: -5, z: start + 3 };
  for (let frame = 0; frame < 150; frame++) traffic.update(1 / 60, curb);
  assert.ok(bike.position.z > curb.z + 1, "scooter should ride past a player at the curb");
  const inLane = { x: bike.position.x, z: bike.position.z + 6 };
  for (let frame = 0; frame < 240; frame++) traffic.update(1 / 60, inLane);
  assert.ok(bike.position.z < inLane.z - 1, "scooter must yield to someone in its path");
  for (let frame = 0; frame < 150; frame++) traffic.update(1 / 60, curb);
  assert.ok(bike.position.z > inLane.z, "scooter should resume when the lane clears");
  console.log("PASS two-wheel traffic appears with its warmed rider");
} finally {
  traffic?.dispose();
  GLTFLoader.prototype.loadAsync = original;
}

for (const kind of ["service","residential","living_street","pedestrian","footway","path"]) {
  assert.equal(permitsBus(kind,12), false);
}
assert.equal(permitsBus("primary", 12), true);
assert.equal(permitsBus("tertiary", 4), false);

for (const width of [3.5, 7, 14]) {
  const toCurb = width / 2 - cycleLaneOffset(width);
  assert.ok(toCurb > pedestrianClearance(0.72, true), "a person at the kerb leaves a scooter room to continue");
  assert.ok(toCurb > 0.72 / 2 + 0.14, "padded scooter fits inside carriageway");
}
assert.ok(pedestrianClearance(1.82, true) > 1.4, "cars retain clearance for people inside the lane");
