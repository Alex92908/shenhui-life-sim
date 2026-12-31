import { StreetClearance } from "../render/streetClearance";
import type { SliceRoad } from "../cityData";
import { buildRoadCorridorGrid, usableRoadParcel } from "../render/gbaProBlocks";
import assert from "node:assert/strict";
import * as THREE from "three";
import { supportsRoofFixture } from "../render/buildings";
import { punchRoadCorridors, roofProbe, pruneFloatingRooftopComponents, trimRoadParcel, punchExcludedBuildings } from "../render/gbaProBlocks";

// 高新南三道: the southern edge of the incubator overlaps Skyworth's clearance.
const tile = new THREE.Group();
tile.position.set(-1000, 0, 1000);
const front = new THREE.Mesh(new THREE.BoxGeometry(92, 30, 50));
front.position.set(688, 15, -130);
const replacement = new THREE.Mesh(new THREE.BoxGeometry(40, 24, 40));
replacement.position.set(644, 12, -51);
tile.add(front, replacement);
punchExcludedBuildings(tile, [{ minX: -444.2, maxX: -268.2, minZ: 887.4, maxZ: 1031.4 }]);
assert.equal(front.visible, true);
assert.equal(front.geometry.index?.count, 36);
assert.equal(replacement.visible, false);

const parcel: [number,number][] = [[-5,0],[7,0],[7,9],[-5,9],[-5,0]];
const road = { ax: -5, az: -8, bx: -5, bz: 20, halfW2: 4 };
const remaining = trimRoadParcel(parcel, [road]);
assert.ok(remaining);
assert.deepEqual(remaining[0], remaining.at(-1));
assert.ok(remaining.every(([x]) => x > -3));
assert.ok(remaining.some(([x]) => x === 7));
assert.equal(trimRoadParcel(parcel,[{ ...road, halfW2: 400 }]), null);
assert.deepEqual(trimRoadParcel(parcel,[{ ...road, ax:100, bx:100 }]),parcel);

// Touching buildings with separate, slightly inset roof slabs after Draco decoding.
const row = new THREE.Group();
function slab(x: number, y: number, height: number, width: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, width));
  mesh.position.set(x, y + height / 2, 0);
  row.add(mesh);
  return mesh;
}
slab(0, 0, 8, 10);
slab(10, 0, 24, 10);
const lowRoof = slab(0, 8.1, 0.2, 9.7);
const highRoof = slab(10, 24.1, 0.2, 9.7);
const orphan = slab(30, 8.1, 0.2, 9.7);
pruneFloatingRooftopComponents(row);
assert.equal(lowRoof.visible, true);
assert.equal(highRoof.visible, true);
assert.equal(orphan.visible, false);

// All corners and the center are inside, but the unit spans a narrow courtyard.
const courtyard: [number, number][] = [[0,0],[10,0],[10,10],[7,10],[7,4],[6,4],[6,10],[0,10]];
assert.equal(supportsRoofFixture(courtyard, 5, 5, 8, 8), false);
assert.equal(supportsRoofFixture(courtyard, 2, 2, 2, 2), true);

const group = new THREE.Group();
const body = new THREE.Mesh(new THREE.BoxGeometry(20,12,20));
body.position.y = 6;
const roofMat = new THREE.MeshBasicMaterial();
roofMat.name = "Pro_DarkRoof";
const room = new THREE.Mesh(new THREE.BoxGeometry(4,3,4), roofMat);
room.position.y = 13.5;
const overhang = room.clone();
overhang.position.x = 9;
group.add(body, room, overhang);
pruneFloatingRooftopComponents(group);
assert.equal(room.visible, true);
assert.equal(overhang.visible, false);

// Adjacent parcels share the same edge coordinates but need distinct roof hits.
assert.deepEqual(roofProbe([[0,0],[12,0],[12,4],[0,4]], 0), [6,0.65]);
assert.deepEqual(roofProbe([[0,0],[12,0],[12,-4],[0,-4]], 0), [6,-0.65]);
assert.equal(roofProbe([[0,0],[0,0],[1,1]], 0), undefined);

// Sharing a party wall must not make the entire street one removal unit.
// Both properties use low byte 1, with distinct high bytes.
const terrace = new THREE.Group();
function taggedHouse(x: number, highByte: number) {
  const geometry = new THREE.BoxGeometry(10, 8, 10);
  const codes = new Float32Array(geometry.getAttribute("position").count * 2);
  for (let i = 0; i < codes.length; i += 2) {
    codes[i] = 1;
    codes[i + 1] = highByte;
  }
  geometry.setAttribute("uv1", new THREE.BufferAttribute(codes, 2));
  const mesh = new THREE.Mesh(geometry);
  mesh.position.set(x, 4, 0);
  terrace.add(mesh);
  return mesh;
}
const removedHouse = taggedHouse(0, 0);
const keptHouse = taggedHouse(10, 1);
punchExcludedBuildings(terrace, [{ minX: -2, maxX: 2, minZ: -2, maxZ: 2 }]);
assert.equal(removedHouse.visible, false);
assert.equal(keptHouse.visible, true);
assert.equal(keptHouse.geometry.index?.count, 36);

// The left unit straddles the road. Its right-hand neighbour shares two
// corners but has a separate ID. A detached roof piece belongs to the left.
terrace.clear();
const acrossRoad = taggedHouse(0, 0);
const besideRoad = taggedHouse(10, 1);
const machinery = taggedHouse(0, 0);
machinery.position.y = 10;
machinery.scale.setScalar(0.25);
const cells = new Map<string, (typeof road)[]>();
for (const x of [-1, 0]) for (const z of [-1, 0]) cells.set(x + "," + z, [road]);
punchRoadCorridors(terrace, { revision: 1, cells, minX: -7, maxX: -3, minZ: -10, maxZ: 22 });
assert.equal(acrossRoad.visible, false);
assert.equal(machinery.visible, false);
assert.equal(besideRoad.visible, true);
assert.equal(besideRoad.geometry.index?.count, 36);

// A long fragment can pass an area-only test even when it is one window deep.
const narrow: [number,number][] = [[-3,0],[6,0],[6,42],[-3,42],[-3,0]];
const roadCut = buildRoadCorridorGrid([{ kind:"secondary", points:[[0,-10],[0,60]] } as SliceRoad],1);
assert.equal(usableRoadParcel(narrow,roadCut),null);
assert.ok(usableRoadParcel([[0,0],[13,0],[13,42],[0,42],[0,0]],roadCut));

const lanes = new StreetClearance();
lanes.add({kind:"secondary",points:[[-42020,34089],[-41989,34087]]} as SliceRoad);
const stripe = lanes.crossing(-42005.72,34087.97)!;
assert.ok(stripe);
assert.ok(lanes.overlaps(stripe.x,stripe.z));
assert.ok(lanes.cutsLane(stripe.a,stripe.b));
assert.ok(!lanes.overlaps(...stripe.a) && !lanes.overlaps(...stripe.b));
assert.ok(lanes.overlaps(-42018.4,34081.8,5.45,true));
assert.ok(!lanes.overlaps(-42018.4,34067.8,0.55,true));
