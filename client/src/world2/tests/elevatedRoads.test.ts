import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import * as THREE from "three";
import { createEmptySliceCity, type SliceRoad } from "../cityData";
import { clearGroundRoadGuardRails } from "../citySceneSnapshot";
import { addGroundPlane, addStreetLineColliders, createPhysicsWorld, createPlayerCapsule, createVehicle } from "../physics";
import { buildElevatedRoadGeometry, createElevatedRoads, planElevatedRoads, prepareElevatedRoadPlan,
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
