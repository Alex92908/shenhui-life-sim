import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import * as THREE from "three";
import { createEmptySliceCity, type SliceRoad } from "../cityData";
import { clearGroundRoadGuardRails } from "../citySceneSnapshot";
import { crossingDeckAt, yuejiangDeckAt } from "../render/xijiang";
import { addTerrainCollider, addGroundPlane, addStreetLineColliders, createPhysicsWorld, createPlayerCapsule, createVehicle } from "../physics";
import { bridgeSpawnFloor, buildElevatedRoadGeometry, createElevatedRoads, planElevatedRoads, prepareElevatedRoadPlan,
  type ElevatedRoadPlanRequest, type ElevatedRoadPlanResponse } from "../render/elevatedRoads";
import { ROAD_Y } from "../render/roads";

const way = (id: string, kind: string, points: [number, number][], bridge: string | null, layer: number): SliceRoad =>
  ({ id, osmId: id.length, name: id, kind, points, bridge, layer });
const main = way("walkway", "footway", [[-22, 0], [0, 0], [22, 0]], "yes", 1);
const stairs = way("north stairs", "steps", [[0, 0], [0, 12]], null, 0);
const street = way("street underneath", "primary", [[0, -50], [0, 50]], null, 0);
const roads = [main, stairs, street];
const closedWalkway = way("elevated pedestrian loop", "footway",
  [[0, -5], [17, -5], [17, 7], [3, 7], [0, -5]], "yes", 1);
const loopStairs = way("loop access", "steps", [[17, 7], [31, 7]], null, 0);
const loopProfiles = planElevatedRoads([closedWalkway, loopStairs, street]);
const loopDeck = loopProfiles.find(({ road }) => road.id === closedWalkway.id);
assert.ok(loopDeck?.heights.every((height) => height === 5.3), "a closed footbridge seam over a road has no ground-level endpoint");
assert.equal(loopProfiles.find(({ road }) => road.id === loopStairs.id)?.heights[0], 5.3,
  "the stairs connect to the real loop even when its seam is above a traffic lane");

const isolatedLanding = way("isolated landing", "footway", [[0, 7], [2, 7]], "yes", 1);
const isolatedFlight = way("isolated flight", "steps", [[0, 7], [0, 18]], null, 0);
const phantomProfiles = planElevatedRoads([isolatedLanding, isolatedFlight]);
assert.ok(!phantomProfiles.some(({ road }) => road.id === isolatedFlight.id || road.id === isolatedLanding.id),
  "a leftover landing cannot turn a straight flight into stairs to nowhere");

const profiles = planElevatedRoads(roads);
const profile = profiles.find(({ road }) => road.id === stairs.id)!;
assert.ok(profile.stairs, "a mapped staircase joins its footbridge even with a different layer tag");
assert.equal(profile.heights[0], 5.3);
assert.equal(profile.heights.at(-1), 0);
const stairsGeometry = buildElevatedRoadGeometry(profile);
assert.ok(stairsGeometry.deck.length > 30 * 18, "one 5.3 m flight has over 30 modeled steps");
assert.notEqual(stairsGeometry.deck.length, stairsGeometry.floor.length, "the walking mesh follows the stair nosings");

const walkway = buildElevatedRoadGeometry(profiles.find(({ road }) => road.id === main.id)!, profiles);
for (let i = 0; i < walkway.rails.length; i += 18) {
  const [x, y, z] = walkway.rails.slice(i, i + 3);
  assert.ok(!(Math.abs(x!) < 0.65 && z! > 0 && y! > 4.9), "the rail cannot cross the open staircase mouth");
}
const farRailLength = walkway.rails.reduce((length, x, i, rails) => {
  if (i % 18 !== 0 || rails[i + 2]! >= 0) return length;
  return length + Math.abs(rails[i + 3]! - x);
}, 0);
assert.ok(Math.abs(farRailLength - 44) < 0.01, "the guardrail opposite the stair opening is continuous");

const wideDeck = { ...main, id: "wide stair landing", widthM: 4.8 };
const wideProfiles = planElevatedRoads([wideDeck, stairs, street]);
const wideMesh = buildElevatedRoadGeometry(wideProfiles[0]!, wideProfiles);
for (let i = 0; i < wideMesh.rails.length; i += 18) {
  const [ax, , az, bx, , bz] = wideMesh.rails.slice(i, i + 6);
  if (az! > 0 && bz! > 0) {
    assert.ok(Math.min(ax!, bx!) >= 0.99 || Math.max(ax!, bx!) <= -0.99,
      "the edge of a wide deck leaves the upper stair mouth open even when the treads are lower");
  }
}
assert.deepEqual(wideMesh.rails, wideMesh.railColliders);

const wideWorld = await createPhysicsWorld();
const wideBridges = createElevatedRoads(new THREE.Scene(), wideWorld, [wideDeck, stairs, street]);
addGroundPlane(wideWorld, 50);
for (let i = 0; i < 5; i++) wideBridges.update(0, 10, true);
assert.equal(wideBridges.deckHeightAt(0, 10), null, "motor vehicles do not treat pedestrian stairs as a driving deck");
assert.ok((wideBridges.pedestrianDeckHeightAt(0, 10, 0) ?? 0) > 0.18,
  "ground pedestrians must avoid the solid lower portion of a footbridge approach");
assert.equal(wideBridges.pedestrianDeckHeightAt(-10, 0, 0), null,
  "a high footbridge must leave the ground beneath it available");
const widePlayer = createPlayerCapsule(wideWorld, 0, 12.4, 0.08);
for (const [direction, goal] of [[-1, -0.8], [1, 12.3]] as const) {
  for (let frame = 0; frame < 650 && direction * (widePlayer.position().z - goal) < 0; frame++) {
    widePlayer.move(0, direction, 2.1);
    wideWorld.step(1 / 60);
  }
  const position = widePlayer.position();
  assert.ok(direction * (position.z - goal) >= 0 && (direction === -1 ? position.y > 5.3 : position.y < 1.5),
    `the upper landing connects the wide deck and staircase in both directions (${JSON.stringify(position)})`);
}
widePlayer.dispose?.();
wideBridges.dispose();
wideWorld.dispose();

const streamedBridgeWorld = await createPhysicsWorld();
const requests: ElevatedRoadPlanRequest[] = [];
let workerTerminated = false;
const worker = {
  postMessage(request: ElevatedRoadPlanRequest) { requests.push(request); },
  onmessage: undefined as ((event: { data: ElevatedRoadPlanResponse }) => void) | undefined,
  terminate() { workerTerminated = true; },
};
const reply = (request: ElevatedRoadPlanRequest) => worker.onmessage?.({ data: structuredClone({
  revision: request.revision, computeMs: 0, plan: prepareElevatedRoadPlan(request.roads),
}) });
const streamedBridges = createElevatedRoads(new THREE.Scene(), streamedBridgeWorld, roads,
  undefined, undefined, () => worker as unknown as Worker);
streamedBridges.update(0, 0, true);
streamedBridges.setRoads([wideDeck, stairs, street]);
reply(requests[0]!);
streamedBridges.update(0, 0, true);
assert.equal(streamedBridges.count, 0, "a superseded worker result must not publish old bridge geometry or collision");
reply(requests[1]!);
for (let frame = 0; frame < 12; frame++) streamedBridges.update(0, 0, true);
const visibleSpanCount = streamedBridges.count;
assert.ok(visibleSpanCount >= 2, "the transferred plan builds both the deck and its stairs");
streamedBridges.setRoads([]);
streamedBridges.update(0, 0, true);
assert.equal(streamedBridges.count, visibleSpanCount, "keep existing bridge collision while a replacement is being planned");
reply(requests[2]!);
streamedBridges.update(0, 0, true);
assert.equal(streamedBridges.count, 0);
streamedBridges.dispose();
assert.ok(workerTerminated);
streamedBridgeWorld.dispose();

const bendA = way("bend approach", "footway", [[-18, 45], [0.04, 45.01], [0, 45]], "yes", 1);
const bendB = way("bend exit", "footway", [[0, 45], [0, 62]], "yes", 1);
const bendProfiles = planElevatedRoads([bendA, bendB]);
assert.equal(bendProfiles[0]!.road.points.filter(([x, z]) => Math.hypot(x, z - 45) < 0.125).length, 1,
  "centimeter-scale duplicate nodes cannot reverse the deck edge");
const incomingDeck = buildElevatedRoadGeometry(bendProfiles[0]!, bendProfiles);
const outgoingDeck = buildElevatedRoadGeometry(bendProfiles[1]!, bendProfiles);
for (const surface of ["floor", "deck"] as const) {
  const incoming = incomingDeck[surface].slice(-15, -9);
  const outgoing = [...outgoingDeck[surface].slice(0, 3), ...outgoingDeck[surface].slice(15, 18)];
  assert.deepEqual(incoming, outgoing, "both bridge parts use identical vertices at a bend");
}

const turningStairs = way("continuous switchback", "steps", [[4, 70], [4, 79], [1.5, 79], [1.5, 70]], null, 0);
const turningDeck = way("switchback deck", "footway", [[4, 62], [4, 70]], "yes", 1);
const turningProfiles = planElevatedRoads([turningDeck, turningStairs]);
const turningProfile = turningProfiles.find(({ road }) => road.id === turningStairs.id)!;
assert.equal(turningProfile.road.points.length, 6, "the level area extends onto both flights before the rail bends");
assert.ok(turningProfile.heights.slice(1, -1).every((height) => height === turningProfile.heights[1]),
  "the compact turn between opposing flights is level");
const turnFloor = buildElevatedRoadGeometry(turningProfile, turningProfiles).floor.slice(36, 54);
assert.ok(turnFloor[0]! > turnFloor[3]! && turnFloor[15]! > turnFloor[6]!,
  "both sides of the flat switchback landing extend forward without folding");

const upper = way("upper flight", "steps", [[0, 0], [0, 6]], null, 0);
const landing = way("switchback landing", "footway", [[0, 6], [2, 6]], null, 0);
const lower = way("lower flight", "steps", [[2, 6], [2, 12]], null, 0);
const switchback = planElevatedRoads([lower, landing, upper, street, main]);
const upperHeight = switchback.find(({ road }) => road.id === upper.id)!.heights.at(-1)!;
const lowerHeight = switchback.find(({ road }) => road.id === lower.id)!.heights[0]!;
const landingHeights = switchback.find(({ road }) => road === landing)!.heights;
assert.ok(upperHeight > 2.5 && upperHeight < 2.8, "shared landing stays halfway up the two flights");
assert.deepEqual(landingHeights, [upperHeight, lowerHeight]);
assert.ok(Math.abs(upperHeight - lowerHeight) < 0.01, "the landing is level between stairways");

const world = await createPhysicsWorld();
const scene = new THREE.Scene();
const bridges = createElevatedRoads(scene, world, [...roads, bendA, bendB]);
for (let i = 0; i < 5; i++) bridges.update(0, 10, true);
const steelRails = scene.getObjectByName("elevated-rails-batch");
assert.ok(steelRails instanceof THREE.InstancedMesh);
assert.ok(steelRails.geometry instanceof THREE.CylinderGeometry && steelRails.geometry.index!.count <= 192);
assert.notEqual(steelRails.geometry, (scene.getObjectByName("elevated-piers-batch") as THREE.Mesh)?.geometry);
assert.equal(bridges.blocksVegetation(0, 0, 1.5, 0, 8), true, "a tall crown across the footbridge is suppressed");
assert.equal(bridges.blocksVegetation(0, 0, 1.5, 0, 0.5), false, "low plants fit beneath the deck");
assert.equal(bridges.blocksVegetation(0, 30, 1.5, 0, 8), false, "a tree outside the bridge keeps its placement");
const outerCorner = [outgoingDeck.deck.slice(0, 3), outgoingDeck.deck.slice(15, 18)]
  .find(([x, , z]) => x! > 0 && z! < 45)!;
const cornerX = outerCorner[0]! * 0.9;
const cornerZ = 45 + (outerCorner[2]! - 45) * 0.9;
assert.ok(Math.hypot(cornerX, cornerZ - 45) > bendProfiles[1]!.widths[0]! / 2 + 0.05,
  "the outer corner extends outside the old centerline clearance");
assert.equal(bridges.blocksVegetation(cornerX, cornerZ, 0.05, 0, 8), true,
  "the actual outer bridge corner excludes a trunk even outside the centerline clearance");
const player = createPlayerCapsule(world, 0, 11.5, 0.08);
for (let i = 0; i < 480; i++) {
  player.move(0, -1, 2.1);
  world.step(1 / 60);
}
const p = player.position();
assert.ok(p.z < 0.85 && p.y > 4.9, `walk across the modeled staircase into the open landing (${JSON.stringify(p)})`);
bridges.dispose();
player.dispose?.();
world.dispose();

// Regression: bent steep footbridge staircase (Hong Kong Hoi Wang Rd r627699906 pattern)
// must be smoothly climbable all the way around the bend onto the 5.3 m upper deck.
const bentMain = way("bent-main", "footway", [[-24, 0], [0, 0], [20, 0]], "yes", 1);
const bentStair = way("bent-stair", "footway", [[0, 0], [1.64, -3.25], [8.61, -2.03]], "yes", 1);
const bentStreet = way("bent-street", "primary", [[-14, -50], [-14, 50]], null, 0);
const bentWorld = await createPhysicsWorld();
bentWorld.world.createCollider(bentWorld.rapier.ColliderDesc.cuboid(50, 0.5, 50).setTranslation(0, -0.5, 0));
const bentScene = new THREE.Scene();
const bentBridges = createElevatedRoads(bentScene, bentWorld, [bentMain, bentStair, bentStreet]);
for (let i = 0; i < 6; i++) bentBridges.update(4, -2, true);
const bentPlayer = createPlayerCapsule(bentWorld, 9.2, -2.03, 0);
for (let i = 0; i < 30; i++) bentWorld.step(1 / 60);
for (const goal of [[1.64, -3.25], [0, 0]] as const) {
  for (let i = 0; i < 300; i++) {
    const pos = bentPlayer.position();
    const dx = goal[0] - pos.x, dz = goal[1] - pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.45) break;
    bentPlayer.move(dx / dist, dz / dist, 2.8);
    bentWorld.step(1 / 60);
  }
}
const bentTop = bentPlayer.position();
assert.ok(bentTop.y > 5.8 && Math.hypot(bentTop.x, bentTop.z) < 0.8, `climb bent steep staircase onto upper deck (${JSON.stringify(bentTop)})`);
bentBridges.dispose();
bentPlayer.dispose?.();
bentWorld.dispose();
console.log("PASS shared-node stair access, clear railing opening and physical ascent");

const crossing = way("surface-highway", "primary", [[0, -30], [0, 30]], null, 0);
const driveway = way("service-driveway", "service", [[28, -12], [28, 12]], null, 0);
const raised = way("crossing-viaduct", "motorway", [[-20, 0], [20, 0]], "yes", 1);
const clearStreet = clearGroundRoadGuardRails({
  ...createEmptySliceCity(), roads: [crossing, raised, driveway],
  streetLines: [
    { id: "cross-lanes", osmId: 1, kind: "guard_rail", points: [[-18, 0], [18, 0]] },
    { id: "driveway-fence", osmId: 3, kind: "fence", points: [[20, 0], [36, 0]] },
    { id: "parallel-rail", osmId: 2, kind: "guard_rail", points: [[8, -12], [8, 12]] },
  ],
});
assert.equal(clearStreet.streetLines?.[0]?.runs?.length, 2);
assert.equal(clearStreet.streetLines?.[2]?.runs, undefined, "parallel rails remain continuous");
const crossingWorld = await createPhysicsWorld();
try {
  addStreetLineColliders(crossingWorld, clearStreet.streetLines ?? []);
  crossingWorld.step(1 / 60);
  const ray = (x: number, z: number, dx: number, dz: number) =>
    crossingWorld.world.castRay(new crossingWorld.rapier.Ray({ x, y: 0.5, z }, { x: dx, y: 0, z: dz }), 6, true);
  assert.equal(ray(0, -3, 0, 1), null, "traffic under the viaduct can cross the old rail position");
  assert.equal(ray(28, -3, 0, 1), null, "the mapped service driveway stays open");
  assert.ok(ray(35, -3, 0, 1), "the fence outside the driveway remains solid");
  assert.ok(ray(-12, -3, 0, 1), "the outer rail survives");
  assert.ok(ray(6, 5, 1, 0), "the parallel roadside rail remains solid");
  addGroundPlane(crossingWorld, 40);
  const car = createVehicle(crossingWorld, 0, -8, Math.PI / 2);
  for (let frame = 0; frame < 150; frame++) {
    car.drive(0, 1, false);
    crossingWorld.step(1 / 60);
  }
  assert.ok(car.position().z > 3, "the vehicle crosses the old barrier in normal driving physics");
} finally { crossingWorld.dispose(); }

// Crossing viaducts can be within the old 2.2 m overlap tolerance
// partway up a ramp without sharing a junction or a driving surface.
const upperRoad = {
  road: way("upper carriageway", "motorway", [[0, -22], [0, 22]], "yes", 2),
  heights: [10.1, 10.1], widths: [7, 7], approaches: [], stairs: false,
};
const lowerRoad = {
  road: way("lower carriageway", "motorway_link", [[-18, 0], [18, 0]], "yes", 1),
  heights: [8.6, 8.6], widths: [8, 8], approaches: [], stairs: false,
};
const upperCrossing = buildElevatedRoadGeometry(upperRoad, [upperRoad, lowerRoad]);
assert.deepEqual(upperCrossing.rails, buildElevatedRoadGeometry(upperRoad).rails,
  "a lower crossing cannot trim either upper parapet");
assert.deepEqual(upperCrossing.railColliders, upperCrossing.rails);

const ramp = way("ramp", "motorway_link", [[0, 0], [0, 12]], "yes", 1);
const rampMesh = buildElevatedRoadGeometry({
  road: ramp, heights: [4, 7], widths: [4, 4], stairs: false,
  approaches: [{ x: 0, z: 0, dx: 0, dz: 1, width: 5, height: 4, grade: 0.25, length: 8 }],
});
assert.ok(rampMesh.rails.length > 0, "rails outside the merge stay in place");
assert.deepEqual(rampMesh.railColliders, rampMesh.rails, "visible rails and collision use the same geometry");
for (let i = 0; i < rampMesh.rails.length; i += 18) {
  assert.ok(rampMesh.rails[i + 2]! >= 7.8, "sloped junction mouth stays open");
}
console.log("PASS underpass carriageway, connected ramp opening, and matching rail colliders");

// Both pavement and its movement collider must share the same edge at a
// skewed connection, where perpendicular end caps leave a triangular gap.
const mergeIn = {
  road: way("two lane approach", "motorway", [[-18, -7], [0, 0]], "yes", 1),
  heights: [6, 6], widths: [7, 7], approaches: [], stairs: false,
};
const mergeOut = {
  road: way("two lane exit", "motorway_link", [[0, 0], [14, -5]], "yes", 1),
  heights: [6, 6], widths: [5, 5], approaches: [], stairs: false,
};
const approachMesh = buildElevatedRoadGeometry(mergeIn, [mergeOut]);
const exitMesh = buildElevatedRoadGeometry(mergeOut, [mergeIn]);
for (const surface of ["deck", "floor"] as const) {
  assert.deepEqual(approachMesh[surface].slice(-15, -9),
    [...exitMesh[surface].slice(0, 3), ...exitMesh[surface].slice(15, 18)],
    "a skewed ramp join uses one shared road cross-section");
}
const forkMain = { ...upperRoad, road: { ...upperRoad.road, points: [[0, -22], [0, 0], [0, 22]] as [number, number][] },
  heights: [10.1, 10.1, 10.1], widths: [7, 7, 7] };
const forkRamp = { ...lowerRoad, road: { ...lowerRoad.road, layer: 2, points: [[0, 0], [16, 14]] as [number, number][] },
  heights: [10.1, 10.1], widths: [6, 6] };
const forkMesh = buildElevatedRoadGeometry(forkMain, [forkRamp]);
const railAt = (x: number, z: number, rails = forkMesh.rails) => rails.some((value, i, rail) =>
  i % 18 === 0 && Math.abs(value - x) < 0.001 &&
  z > Math.min(rail[i + 2]!, rail[i + 5]!) && z < Math.max(rail[i + 2]!, rail[i + 5]!));
assert.equal(railAt(3.5, 2.31), false, "the barrier stops at the actual oblique branch surface");
assert.equal(railAt(-3.5, 2.31), true, "the far barrier survives the oblique junction");
assert.equal(railAt(3.5, 11.31), true, "the branch cannot remove upstream or downstream barrier runs");
assert.deepEqual(forkMesh.rails, forkMesh.railColliders, "the angled opening is the same in collision and rendering");

const risingForkMesh = buildElevatedRoadGeometry(forkMain, [{ ...forkRamp, heights: [10.1, 14.6] }]);
assert.equal(railAt(3.5, 2.31, risingForkMesh.rails), false, "a lower parapet cannot protrude through a rising branch");
assert.equal(railAt(-3.5, 2.31, risingForkMesh.rails), true, "a clear outer edge keeps its parapet");
assert.deepEqual(risingForkMesh.rails, risingForkMesh.railColliders);


// Two ramps meet the mapped ground approach at the same node. A viaduct
// passing over the approach cannot lift the open mouths away from the road.
const roadApproach = way("ground approach", "primary", [[-65, 0], [0, 0]], null, 0);
const rampA = way("ramp A", "primary_link", [[0, 0], [65, -15]], "yes", 1);
const rampB = way("ramp B", "primary_link", [[0, 0], [65, 15]], "yes", 1);
const overhead = way("overhead", "primary", [[0, -50], [0, -6], [0, 50]], "yes", 2);
const approachProfiles = planElevatedRoads([roadApproach, rampA, rampB, overhead]);
for (const ramp of [rampA, rampB]) {
  assert.equal(approachProfiles.find(({ road }) => road.id === ramp.id)?.heights[0], 0);
}
const separateRamp = way("separate ramp", "primary_link", [[1, -5], [35, -25], [65, -15]], "yes", 1);
const separateProfiles = planElevatedRoads([rampA, separateRamp, overhead]);
assert.equal(separateProfiles.find(({ road }) => road.id === separateRamp.id)?.heights[0], 0,
  "an open endpoint under an elevated deck cannot attach to it without a shared node");

const stackedLower = way("lower approach", "motorway_link", [[0, -100], [0, 0], [0, 100]], "viaduct", 2);
const stackedFeeder = way("upper feeder", "motorway_link", [[-70, -170], [0, -100]], "viaduct", 3);
const stackedUpper = way("upper crossing", "motorway", [[-260, -60], [260, -60]], "viaduct", 3);
const stackedProfiles = planElevatedRoads([stackedLower, stackedFeeder, stackedUpper]);
const stackedWorld = await createPhysicsWorld();
const stackedRoads = createElevatedRoads(new THREE.Scene(), stackedWorld, [stackedLower, stackedFeeder, stackedUpper]);
for (let i = 0; i < 5; i++) stackedRoads.update(0, -60, true);
const lowY = stackedRoads.deckHeightAt(0, -60, 13);
const highY = stackedRoads.deckHeightAt(0, -60);
assert.ok(lowY !== null && highY !== null && highY - lowY >= 5.7 - 0.05,
  `unconnected ramps must clear each other's full roadway (${lowY}, ${highY})`);
assert.equal(stackedProfiles.find((p) => p.road.id === stackedUpper.id)?.heights[0], 0, "ground abutment stays pinned");
stackedRoads.dispose();
stackedWorld.dispose();
console.log("PASS clearance between stacked motor decks and pinned abutment");

const threeDecks = [
  way("middle crossing", "primary", [[-250, 0], [250, 0]], "yes", 1),
  way("upper crossing level 2", "primary", [[-230, -230], [230, 230]], "yes", 2),
  way("zero-tagged bridge", "primary", [[0, -250], [0, 250]], "yes", 0),
];
const threeProfiles = planElevatedRoads(threeDecks);
const centerHeights = threeProfiles.sort((a, b) => (a.road.layer ?? 0) - (b.road.layer ?? 0)).map(({ heights }) =>
  heights[Math.floor(heights.length / 2)]!);
assert.ok(centerHeights[1]! - centerHeights[0]! >= 5.7 - 0.05, "the explicitly zero-layer bridge stays below layer one");
assert.ok(centerHeights[2]! - centerHeights[1]! >= 5.7 - 0.05, "the top deck clears the corrected middle deck");
console.log("PASS clearance through all three levels of a stacked junction");

// A link may change layer tags at a shallow merge with an interior node.
{
  const road = way("through", "motorway", [[-260, 0], [0, 0], [260, 0]], "yes", 1);
  const ramp = way("merging", "motorway_link", [[0, 0], [20, 2], [180, 46]], "yes", 3);
  const across = way("separate", "motorway_link", [[0, 0], [0, 160]], "yes", 3);
  const [mainline, slip] = planElevatedRoads([road, ramp]);
  const join = mainline!.road.points.indexOf(road.points[1]!);
  assert.ok(join > 0 && mainline!.heights[join]! > 5);
  assert.ok(Math.abs(slip!.heights[0]! - mainline!.heights[join]!) < 1e-6, "connect to the mapped mainline grade");
  const index = slip!.road.points.indexOf(ramp.points[1]!);
  assert.ok(index > 0 && Math.abs(slip!.heights[index]! - mainline!.heights[join]!) < 0.3,
    "do not raise the divergent branch through the shared lanes");
  assert.equal(planElevatedRoads([road, across])[1]!.heights[0], 0,
    "a perpendicular endpoint on a different layer is not a merge");
}

// In the live map the motorway crosses the A ramp. Testing the A ramp
// alone misses the upper deck's guardrail running across the carriageway.
{
  const tile = new URL("../../../public/world2/cities/full/tiles/16_-3.json.gz", import.meta.url);
  const roads: SliceRoad[] = JSON.parse(gunzipSync(readFileSync(tile)).toString()).roads;
  const plans = planElevatedRoads(roads);
  const get = (id: number) => plans.find(p => p.road.osmId === id)!;
  const entry = get(940329438);
  assert.equal(entry.heights[0], 0);
  for (const id of [582211224, 1341282723]) {
    assert.equal(entry.heights.at(-1), get(id).heights[0], "盐港东 A/F split must have a common level");
  }
  const upper = get(243658839);
  assert.equal(get(700447497).heights.at(-1), upper.heights[0]);
  const nearCrossing = (p: typeof upper) => p.heights.filter((_, i) => {
    const [x, z] = p.road.points[i]!;
    return Math.hypot(x - 33784, z + 4594) < 5;
  });
  const above = nearCrossing(upper), below = nearCrossing(get(582211224));
  assert.ok(above.length && below.length && Math.min(...above) - Math.max(...below) >= 5.69,
    "惠深沿海高速 must clear the full driving corridor on 盐港东 A");
}

const motorOverpass = way("motor overpass", "primary", [[0, -110], [0, 0], [0, 110]], "viaduct", 1);
const walkingOverpass = way("walking above overpass", "footway", [[-72, 0], [0, 0], [72, 0]], "yes", 3);
const layeredWalkway = planElevatedRoads([motorOverpass, walkingOverpass]);
const motorLayer = layeredWalkway.find((p) => p.road.id === motorOverpass.id)!;
const footLayer = layeredWalkway.find((p) => p.road.id === walkingOverpass.id)!;
const centerHeight = (p: typeof motorLayer) => p.heights[p.road.points.findIndex(([x, z]) => x === 0 && z === 0)]!;
assert.ok(centerHeight(footLayer) - centerHeight(motorLayer) >= 5.69,
  "a footbridge crossing an elevated road must clear the vehicle deck with its pavement and rails");
console.log("PASS pedestrian overpass stays above the elevated vehicle route");

const indoorCorridor = way("station corridor", "corridor", [[-20, 0], [20, 0]], null, 2);
assert.equal(planElevatedRoads([indoorCorridor]).length, 0, "an indoor corridor cannot become an outdoor vehicle deck");

const haide = way("r775709343", "footway", [[-2217.76, 3099.62], [-2216.08, 3086.6], [-2215.06, 3076.03]], "yes", 1);
const mallDeck = way("r775709323", "pedestrian", [[-2399.6, 3064.13], [-2248.37, 3082.74], [-2216.08, 3086.6], [-2127.47, 3097.5]], "yes", 1);
const haideNorth = way("north carriageway", "residential", [[-2226.93, 3088.74], [-2185.21, 3093.95]], null, 0);
const haideSouth = way("south carriageway", "residential", [[-2226.19, 3082.61], [-2184.46, 3087.84]], null, 0);
const houhai = way("r238454309", "footway", [[-2435.06, 4800.25], [-2477.61, 4806.32]], "yes", 0);
const houhaiRoad = way("boulevard", "primary", [[-2438.05, 4754.84], [-2456.19, 4849.10]], null, 0);
const bridgeWorld = await createPhysicsWorld();
const repairedBridges = createElevatedRoads(new THREE.Scene(), bridgeWorld, [haide, mallDeck, haideNorth, haideSouth, houhai, houhaiRoad]);
for (const [x, z, nx, nz, edge] of [
  [-2216.52, 3090.04, -0.129, 0.992, 3.35],
  [-2215.82, 3083.91, -0.096, 0.995, 3.35],
  [-2447.12, 4801.97, 1.047, -0.149, 6.85],
] as const) {
  for (let i = 0; i < 5; i++) repairedBridges.update(x, z, true);
  for (const lane of [-edge, 0, edge]) {
    const tx = x + lane * nx, tz = z + lane * nz;
    const deck = repairedBridges.pedestrianDeckHeightAt(tx, tz, 5.3);
    assert.ok(deck !== null && deck - ROAD_Y - 0.32 >= 4.95, `bridge clears the full carriageway at ${tx}, ${tz}`);
    assert.equal(repairedBridges.pedestrianDeckHeightAt(tx, tz, ROAD_Y), null, "the road below remains at ground level");
  }
}
addGroundPlane(bridgeWorld, 6000);
const repairs = planElevatedRoads([haide, mallDeck, haideNorth, haideSouth, houhai, houhaiRoad]);
for (const crossing of [houhai, haide]) {
  const bridge = repairs.find(({ road }) => road.id === crossing.id)!;
  const [foot, landing] = bridge.road.points;
  const [dx, dz] = [landing![0] - foot![0], landing![1] - foot![1]];
  const length = Math.hypot(dx, dz);
  const ux = dx / length, uz = dz / length;
  for (let i = 0; i < 5; i++) repairedBridges.update(foot![0], foot![1], true);
  const walker = createPlayerCapsule(bridgeWorld, foot![0] - ux * 0.6, foot![1] - uz * 0.6, 0.08);
  const targets = bridge.road.points.slice(1).map(([x, z], i) => ({ x, z, upper: bridge.heights[i + 1]! > 0 }));
  if (crossing === haide) {
    const junction = targets[2]!;
    targets.splice(3, 0, { x: -2210.1, z: 3087.34, upper: true }, junction);
  }
  for (const [index, { x, z, upper }] of targets.entries()) {
    for (let frame = 0; frame < 1600; frame++) {
      const pos = walker.position();
      const dx = x - pos.x, dz = z - pos.z;
      if (Math.hypot(dx, dz) < 0.12) break;
      walker.move(dx, dz, 2.1);
      bridgeWorld.step(1 / 60);
    }
    const pos = walker.position();
    assert.ok(Math.hypot(pos.x - x, pos.z - z) < 0.12 && (upper ? pos.y > 5.3 : pos.y < 1.5),
      `a pedestrian can reach waypoint ${index + 1} of ${crossing.id} (${JSON.stringify(pos)})`);
  }
  walker.dispose?.();
}
repairedBridges.dispose();
bridgeWorld.dispose();

const haideRoads = new Map<string, SliceRoad>();
for (const tile of ["-2_1", "-1_1"]) {
  const path = new URL(`../../../public/world2/cities/full/tiles/${tile}.json.gz`, import.meta.url);
  const data = JSON.parse(gunzipSync(readFileSync(path)).toString()) as { roads: SliceRoad[] };
  for (const road of data.roads) haideRoads.set(road.id, road);
}
const linkedHaideRoads = [...haideRoads.values()];
const haideProfiles = planElevatedRoads(linkedHaideRoads);
const haidePhysics = await createPhysicsWorld();
const haideBridges = createElevatedRoads(new THREE.Scene(), haidePhysics, linkedHaideRoads);
addGroundPlane(haidePhysics, 6000);
for (const [id, crossings, mallExit] of [
  ["r775735664", [[-2294.33, 3080.31], [-2293.54, 3074.17]], [-2288, 3070.15]],
  ["r775735666", [[-2077.01, 3101.30]], [-2082.30, 3103.03]],
  ["r775735667", [[-2007.70, 3109.97]], [-2013.40, 3112.08]],
  ["r775735668", [[-1777.48, 3144.91], [-1776.71, 3138.88]], [-1784, 3146.77]],
  ["r775735669", [[-1913.45, 3121.75]], [-1920, 3123.59]],
  ["r775735697", [[-2248.77, 3086], [-2248.02, 3079.87]], [-2245.56, 3059.65]],
] as const) {
  for (const [x, z] of crossings) {
    for (let i = 0; i < 5; i++) haideBridges.update(x, z, true);
    for (const edge of [-3.35, 0, 3.35]) {
      const y = haideBridges.roadDeckHeightAt(id, x - 0.125 * edge, z + 0.992 * edge);
      assert.ok(y !== null && y - ROAD_Y - 0.32 >= 4.95, `${id} clears each side of the carriageway at ${x}, ${z}`);
    }
  }
  const bridge = haideProfiles.find(({ road }) => road.id === id)!;
  const descending = id === "r775735697";
  const towerCrossing = id === "r775735664";
  const points = descending || towerCrossing ? bridge.road.points : [...bridge.road.points].reverse();
  const [start, next] = points;
  const entry = new THREE.Vector2(next![0] - start![0], next![1] - start![1]).normalize();
  const [startX, startZ] = towerCrossing ? [-2298, 3084.20] : [start![0] - entry.x * 0.55, start![1] - entry.y * 0.55];
  const walker = createPlayerCapsule(haidePhysics, startX, startZ, towerCrossing ? 5.34 : 0.08);
  const targets = towerCrossing ? [...points, mallExit] : [...points.slice(1), mallExit];
  for (const [index, [x, z]] of targets.entries()) {
    for (let frame = 0; frame < 950; frame++) {
      const pos = walker.position();
      if (Math.hypot(x - pos.x, z - pos.z) < 0.14) break;
      walker.move(x - pos.x, z - pos.z, 2.1);
      haidePhysics.step(1 / 60);
    }
    const pos = walker.position();
    const atGroundExit = descending && index === targets.length - 1;
    assert.ok(Math.hypot(x - pos.x, z - pos.z) < 0.14 && (atGroundExit ? pos.y < 1.6 : pos.y > 5.3),
      `a pedestrian traverses ${id} at waypoint ${index + 1} (${JSON.stringify(pos)})`);
  }
  walker.dispose?.();
}
haideBridges.dispose();
haidePhysics.dispose();
console.log("PASS six Haide Road footbridges clear all nine crossings and connect to walkable landings");

import { buildCoastalSeawallLevee } from "../render/shoreGeometry";
// Leave both banks intact, but no beam, post or berm across the bridge approach.
const levee = buildCoastalSeawallLevee([[-30,0],[30,0],[30,40],[-30,40],[-30,0]], [], [0,0], undefined,
  [{ ax: 0, az: -10, dx: 0, dz: 20, radius: 7 }]);
assert.ok(levee);
const bank = levee.getAttribute("position");
let edges = 0;
for (let i=0; i<bank.count; i++) {
  if (Math.abs(bank.getZ(i)) > 5) continue;
  assert.ok(Math.abs(bank.getX(i)) > 6);
  edges++;
}
assert.ok(edges > 0);
levee.dispose();

// Macau, Avenida de Lisboa: the two outbound branches used to be 14 m
// wide each and one exposed its deck edge across the adjacent travel lane.
const lisboaTile = new URL("../../../public/world2/cities/full/tiles/-21_19.json.gz", import.meta.url);
const lisboa = planElevatedRoads(JSON.parse(gunzipSync(readFileSync(lisboaTile)).toString()).roads);
const branch = lisboa.find(p => p.road.id === "r206853635")!;
const lisboaRamp = lisboa.find(p => p.road.id === "r714482012")!;
assert.deepEqual(branch.road.points[0], lisboaRamp.road.points[0]);
assert.equal(branch.widths[0], 4.5);
assert.ok(lisboaRamp.widths[0]! > 7 && lisboaRamp.widths[0]! < 8);
for (const profile of [branch, lisboaRamp]) {
  const [x,z] = profile.road.points[0]!;
  for (const [i,[px,pz]] of profile.road.points.entries()) {
    if (Math.hypot(px-x,pz-z) < 7) assert.ok(Math.abs(profile.heights[i]! - lisboaRamp.heights[0]!) < 0.01);
  }
  assert.ok(profile.heights.at(-1)! < 0.1);
}

assert.equal(yuejiangDeckAt(-151302, -54330), 10.15);
assert.equal(yuejiangDeckAt(-151250, -54330), undefined, "water beside bridge stays open");

const hill = await createPhysicsWorld();
const hx = 21622, hz = 26878;
addTerrainCollider(hill, new Float32Array([
  hx, 0, hz - 5, hx + 60, 30, hz - 5, hx, 0, hz + 5, hx + 60, 30, hz + 5,
]), new Uint32Array([0, 2, 1, 1, 2, 3]));
const walker = createPlayerCapsule(hill, hx + 1, hz, 0.55);
let previousY = 0;
for (let i = 0; i < 420; i++) {
  walker.move(1, 0, 3);
  hill.step(1 / 120);
  const p = walker.renderPosition!();
  if (i > 60) {
    assert.ok(walker.grounded(), "continuous slope contact");
    assert.ok(p.y >= previousY && p.y < previousY + 0.03, "no backwards or sudden uphill step");
  }
  previousY = p.y;
}
assert.ok(previousY > 5);
hill.dispose();

assert.equal(crossingDeckAt(-318, 7052), 10.1);
assert.equal(crossingDeckAt(-22838, 29582), 5.3);
assert.equal(crossingDeckAt(-34801, -27457), 5.3);
assert.equal(crossingDeckAt(-65580, -62560), 5.3);
assert.equal(crossingDeckAt(-64052, -62849), 5.3);
assert.equal(crossingDeckAt(-64002, -62849), undefined);

const beachRing: [number, number][] = [[0,0],[60,0],[60,40],[0,40],[0,0]];
const natural = new Map([[beachRing,new Map([[1,"sand"],[2,"vegetation"],[3,"sand"],[4,"sand"]])]]);
assert.equal(buildCoastalSeawallLevee(beachRing, [], [0,0], undefined, [], natural), null);

// Real Liede carriageways, sidewalks and abutments. Probe both the rendered
// cross section and the live physics world where water was visible before.
const liedeTile = new URL("../../../public/world2/cities/full/tiles/-33_-32.json.gz", import.meta.url);
const liedeRoads: SliceRoad[] = JSON.parse(gunzipSync(readFileSync(liedeTile)).toString()).roads
  .filter((r: SliceRoad) => [233809684,440897019,455095997,455095998,1174693067,1174693068,357044796,440881638,194715017,233809680].includes(r.osmId));
const liedeWorld = await createPhysicsWorld();
const liedeRuntime = createElevatedRoads(new THREE.Scene(), liedeWorld, liedeRoads);
try {
  for (let i=0; i<6; i++) liedeRuntime.update(-64052,-62849,true);
  liedeWorld.step(1/60);
  for (const z of [-62945,-62849,-62730,-62620]) {
    const axis = -64052 + (z+62849)*Math.tan(0.036);
    for (let offset=-18.75; offset<19; offset+=0.5) {
      const x = axis+offset;
      const hit = liedeWorld.world.castRay(new liedeWorld.rapier.Ray({x,y:5.6,z},{x:0,y:-1,z:0}),0.5,true);
      assert.ok(hit, 'missing bridge floor at '+[x,z]);
      assert.equal(crossingDeckAt(x,z),5.3);
      if (Math.abs(offset)<10.5) assert.ok(liedeRuntime.nearestDeckCenter(x,z,5.3));
      if (Math.abs(offset)>11.5) assert.equal(liedeRuntime.deckHeightAt(x,z,5.3),null);
      assert.equal(liedeRuntime.nearestDeckCenter(x,z,0),null);
    }
  }
  addGroundPlane(liedeWorld,100000);
  const car = createVehicle(liedeWorld,-64068,-63216,Math.PI/2);
  for (const sign of [1,-1]) {
    const startZ = sign === 1 ? -63216 : -62485;
    const startX = sign === 1 ? -64068 : -64035;
    const heading = sign * Math.PI/2 - 0.036;
    const floor = liedeRuntime.deckHeightAt(startX,startZ);
    assert.ok(floor !== null);
    car.place(startX,startZ,heading,floor);
    for (let i=0; i<4200; i++) {
      const {x,y,z} = car.position();
      if (sign*(z-startZ)>725) break;
      const ahead = liedeRuntime.nearestDeckCenter(x,z+sign*6);
      if (z > -63125 && z < -62500) assert.ok(y>5, "dropped below Liede deck at "+z);
      const desired = ahead ? Math.atan2(sign*6,ahead.x-x) : heading;
      car.drive(Math.max(-1,Math.min(1,3*(desired-car.heading()))),1,false);
      liedeWorld.step(1/60);
    }
    assert.ok(sign*(car.position().z-startZ)>725, "blocked Liede carriageway at "+JSON.stringify(car.position()));
  }
} finally {
  liedeRuntime.dispose();
  liedeWorld.dispose();
}

const lowerBridge = way("lower bridge", "motorway_link", [[0,0],[0,210],[0,420]], "yes", -1);
const tunnel = { ...lowerBridge, tunnel: "yes" };
assert.equal(planElevatedRoads([tunnel]).length, 0);
assert.ok((bridgeSpawnFloor([lowerBridge],0,210) ?? 0) > 5);
assert.equal(bridgeSpawnFloor([lowerBridge],0,210,0), undefined);
assert.equal(bridgeSpawnFloor([lowerBridge],20,210), undefined);
assert.ok((bridgeSpawnFloor([lowerBridge],0,210,5.4) ?? 0) > 5);
const lowerWorld = await createPhysicsWorld();
const lowerRuntime = createElevatedRoads(new THREE.Scene(),lowerWorld,[lowerBridge]);
try {
  addGroundPlane(lowerWorld,500);
  const car = createVehicle(lowerWorld,0,-12,Math.PI/2);
  let crest = 0;
  for (let i=0; i<3000 && car.position().z < 430; i++) {
    const {x,z} = car.position();
    lowerRuntime.update(x,z,true);
    car.drive(0,1,false);
    lowerWorld.step(1/60);
    const p = car.position();
    crest = Math.max(crest,p.y);
    if (p.z>100 && p.z<320) assert.ok(p.y>5, "car lost its deck");
  }
  assert.ok(crest>5 && car.position().z>=430 && car.position().y<1.5, "drive up, across and down the bridge");
} finally {
  lowerRuntime.dispose();
  lowerWorld.dispose();
}

const friendshipApproach = lisboa.find(p => p.road.id === "r1165403989")!;
const friendshipDeck = lisboa.find(p => p.road.id === "r317670568")!;
assert.equal(friendshipApproach.heights.at(-1), 0);
assert.ok(friendshipApproach.heights[0]! > 0 && friendshipApproach.heights[0]! < 4.4,
  "Macau Friendship Bridge must descend before the final 27m approach");
assert.equal(friendshipDeck.heights.at(-1), friendshipApproach.heights[0],
  "the bridge and the final approach must share a landing height");

// SkyPier's one-way approach doubles back where the bidirectional bridge begins.
{
  const tile = new URL("../../../public/world2/cities/full/tiles/-1_12.json.gz", import.meta.url);
  const roads: SliceRoad[] = JSON.parse(gunzipSync(readFileSync(tile)).toString()).roads;
  const approach = roads.filter(r => ["r1204120338","r653401661","r1051530126"].includes(r.id));
  assert.equal(approach.length, 3);
  const world = await createPhysicsWorld();
  const runtime = createElevatedRoads(new THREE.Scene(), world, approach);
  try {
    const x = -783, z = 25821.33;
    for (let i = 0; i < 8; i++) runtime.update(x, z, true);
    const car = createVehicle(world, x, z, 0.207);
    car.place(x, z, 0.207, 0.85);
    for (let i = 0; i < 750 && car.position().x < -745; i++) {
      car.drive(0, 0.75, false);
      world.step(1/60);
    }
    assert.ok(car.position().x >= -745 && car.position().y > 5, "SkyPier entrance rail must leave the bridge lane clear");
  } finally {
    runtime.dispose();
    world.dispose();
  }
}

// A diverging ramp must not rise through its neighbour at a shared exit.
for (const [tile, ids, first, second] of [
  ["22_-31", ["r404318749", "r129813452", "r129813459", "r129813460"], "r129813459", "r129813460"],
  ["-89_-10", ["r909687434", "r1313412200", "r1313412210"], "r1313412200", "r1313412210"],
] as const) {
  const url = new URL(`../../../public/world2/cities/full/tiles/${tile}.json.gz`, import.meta.url);
  const roads: SliceRoad[] = JSON.parse(gunzipSync(readFileSync(url)).toString()).roads;
  const profiles = planElevatedRoads(roads.filter(r => ids.some(id => id === r.id)));
  for (const id of [first, second]) {
    const ramp = profiles.find(p => p.road.id === id)!;
    assert.ok(ramp.heights[0]! > 1 && ramp.heights[1]! <= ramp.heights[0]!,
      `${id} must descend from the bridge without an uphill lip`);
  }
}

import { ShoreFloor } from "../render/shoreFloor";
{
  const floor = new ShoreFloor();
  const x = -40161, z = 42688;
  const geometry = buildCoastalSeawallLevee(
    [[x-30,z],[x+30,z],[x+30,z+40],[x-30,z+40],[x-30,z]], [], [x,z], undefined,
    [{ ax:x, az:z-10, dx:0, dz:20, radius:7 }], undefined, strip => floor.add("taipa", strip));
  assert.ok(geometry);
  assert.equal(floor.heightAt(x,z-1),0,"bridge opening must remain clear");
  assert.equal(floor.heightAt(x+12,z-0.16),0.58,"rail top must not lift the player");
  const slope = floor.heightAt(x+12,z-2.335);
  assert.ok(Math.abs(slope-0.3)<0.001);
  const mesh = floor.nearby(x+12,z-2.335)!;
  const world = await createPhysicsWorld();
  try {
    addGroundPlane(world, 100000);
    assert.ok(addTerrainCollider(world, mesh.positions, mesh.indices));
    const walker = createPlayerCapsule(world,x+12,z-2.335,0);
    walker.clearTerrain(slope);
    for (let i=0;i<120;i++) world.step(1/60);
    const pos = walker.position();
    assert.ok(Math.abs(pos.y-0.9-floor.heightAt(pos.x,pos.z))<0.03);
    assert.ok(pos.y>1.1, "player stays on the rendered berm");
  } finally {
    world.dispose();
    geometry.dispose();
  }
  floor.remove("taipa");
  assert.equal(floor.nearby(x,z),null);
  assert.equal(floor.heightAt(x+12,z-1),0);
}

{
  const walks = [1024168459, 1024168461].map((osmId, i) => ({
    ...way("r" + osmId, "footway", [[0, i * 9], [100, i * 9]], "yes", 1), osmId,
  }));
  const plans = planElevatedRoads(walks);
  for (const [i, walk] of walks.entries()) {
    const plan = plans.find(p => p.road.id === walk.id);
    assert.ok(plan && plan.widths.every(w => w === (i === 0 ? 6 : 5)), "Haixin physical walk width");
  }
}

import { createWaterwayQuery } from "../gameplay/waterwayIndex";
import { areaGeometry } from "../render/streetscape";
import centralPiers from "../data/centralPiers.json";
{
  const index = createWaterwayQuery();
  const city = createEmptySliceCity();
  city.waterways = [{ id:"channel", osmId:1, name:null, kind:"canal", widthM:20, points:[[-140,127],[140,127]] }];
  assert.ok(index(city,-128,136,true));
  assert.ok(index(city,-128,137));
  assert.equal(index(city,-128,137,true),false);
  city.waterways = [];
  assert.equal(index(city,-128,136),false);
  city.greenAreas = [{ id:"lake", osmId:2, name:null, kind:"water",
    footprint:[[0,0],[100,0],[100,100],[0,100],[0,0]], holes:[[[10,10],[20,10],[20,20],[10,20],[10,10]]] }];
  assert.equal(index(city,15,15,true),false);
  assert.ok(index(city,30,30,true));
  city.greenAreas = [];
  assert.equal(index(city,30,30,true),false);
}
{
  const floor = new ShoreFloor();
  const origin: [number,number] = [21000,29000];
  const world = await createPhysicsWorld();
  try {
    assert.equal(centralPiers.length,10);
    for (const pier of centralPiers) {
      const mesh = areaGeometry(pier.footprint as [number,number][],0.036,[],origin)!;
      const pos = mesh.getAttribute("position");
      floor.addDeck("central",pos.array,origin);
      let largest = 0, x = 0, z = 0;
      for (let i=0; i<pos.count; i+=3) {
        const ax = pos.getX(i), az = pos.getZ(i);
        const area = Math.abs((pos.getX(i+1)-ax)*(pos.getZ(i+2)-az)-(pos.getZ(i+1)-az)*(pos.getX(i+2)-ax));
        if (area <= largest) continue;
        largest = area;
        x = origin[0]+(ax+pos.getX(i+1)+pos.getX(i+2))/3;
        z = origin[1]+(az+pos.getZ(i+1)+pos.getZ(i+2))/3;
      }
      assert.ok(Math.abs(floor.heightAt(x,z)-0.036)<0.001,pier.name);
      const nearby = floor.nearby(x,z)!;
      const collider = addTerrainCollider(world,nearby.positions,nearby.indices)!;
      world.step(1/60);
      const hit = world.world.castRay(new world.rapier.Ray({x,y:1,z},{x:0,y:-1,z:0}),2,true);
      assert.ok(hit && Math.abs(hit.timeOfImpact-0.964)<0.002,pier.name);
      world.world.removeCollider(collider,true);
      mesh.dispose();
    }
    floor.remove("central");
    assert.equal(floor.nearby(21000,29000),null);
  } finally {
    world.dispose();
  }
}
console.log("PASS streamed waterway queries, lake holes and ten Central Pier colliders");

import { bridgePortals, roadTunnel } from "../render/roadTunnel";
{
  const world = await createPhysicsWorld();
  try {
    for (const spec of bridgePortals) {
      const tile = spec.access === "permit" ? "-1_14" : "-22_20";
      const raw = readFileSync(new URL("../../../public/world2/cities/full/tiles/"+tile+".json.gz",import.meta.url));
      const city = JSON.parse(gunzipSync(raw).toString()) as import("../cityData").SliceCity;
      const tunnel = roadTunnel(city.underground!.find(f => f.osmId === spec.osmId)!)!;
      const {positions,indices,points,heights,width} = tunnel;
      const boundary = new Map<string,number>();
      for (let i=0; i<indices.length; i+=3) {
        for (let j=0; j<3; j++) {
          const a = indices[i+j]!, b = indices[i+(j+1)%3]!;
          const k = Math.min(a,b)+":"+Math.max(a,b);
          boundary.set(k,(boundary.get(k) ?? 0)+1);
        }
      }
      const end = (points.length-1)*4;
      const allowed = new Set([0,end].flatMap(i => [i+":"+(i+1),i+":"+(i+2),(i+1)+":"+(i+3),(i+2)+":"+(i+3)]));
      for (const [edge,n] of boundary) {
        if (n===1) assert.ok(allowed.delete(edge),"hole at "+edge);
        else assert.equal(n,2,"non-manifold tunnel seam");
      }
      assert.equal(allowed.size,0);
      const shell = world.world.createCollider(world.rapier.ColliderDesc.trimesh(
        positions,indices,world.rapier.TriMeshFlags.FIX_INTERNAL_EDGES));
      world.step(1/60);
      for (let i=1;i<points.length;i++) {
        const [ax,az] = points[i-1]!, [bx,bz] = points[i]!;
        const len = Math.hypot(bx-ax,bz-az);
        const origin = {x:(ax+bx)/2,y:(heights[i-1]!+heights[i]!)/2+2,z:(az+bz)/2};
        for (const [x,y,z] of [[0,1,0],[0,-1,0],[(bz-az)/len,0,(ax-bx)/len],[(az-bz)/len,0,(bx-ax)/len]] as const) {
          const hit = world.world.castRay(new world.rapier.Ray(origin,{x,y,z}),width+2,true);
          assert.ok(hit && hit.collider.handle===shell.handle, "unsealed "+spec.osmId+" section "+i);
        }
      }
      world.world.removeCollider(shell,true);
    }
  } finally { world.dispose(); }
}
console.log("PASS four tunnel shells, only entrance and exit open, physics rays hit all four surfaces");
