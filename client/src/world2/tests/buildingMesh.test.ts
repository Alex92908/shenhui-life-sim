import { createFallbackBatches } from "../render/fallbackBatches";
import assert from "node:assert/strict";
import * as THREE from "three";
import { buildBuildings, disposeBuildings, facadeOwnership, GBA_STOREFRONT_CATALOG, selectGbaStorefrontKey, type BuildingMaterials } from "../render/buildings";
import { buildingDisplayName, type SliceBuilding, type SliceCity } from "../cityData";
import { applyBuildingNames } from "../data/buildingNames";

const material = new THREE.MeshStandardMaterial();
const materials = Object.fromEntries(["office", "residential", "commercial", "civic", "glassy", "matte", "sign", "dark", "nameSign"].map(k => [k, material])) as unknown as BuildingMaterials;
materials.nameLabels = new Map();
const building = { id: "regression", kind: "office", height: 84, levels: 28, enterable: null, footprint: [[0,0],[64,0],[64,32],[0,32],[0,0]] } as SliceBuilding;
const city = { buildings: [building] } as SliceCity;
for (const name of [null, "地图编号 10240", "OSM #123", "４栋", "D棟", "Tower 4"]) {
  assert.equal(buildingDisplayName({ name }), null);
}
assert.equal(buildingDisplayName({ name: "深圳湾1号" }), "深圳湾1号");
const names: Parameters<typeof applyBuildingNames>[1] = {
  regression: ["珠海奥园广场", 12, 10, "overture", "place", "珠海奥园广场"],
};
assert.equal(applyBuildingNames(city, names).buildings[0]?.name, "珠海奥园广场");
const namedCity = { ...city, buildings: [{ ...building, name: "深圳湾1号" }] };
assert.equal(applyBuildingNames(namedCity, names).buildings[0]?.name, "深圳湾1号");
const surveyed: Parameters<typeof applyBuildingNames>[1] = {
  regression: ["海巒苑", 12, 10, "landsd-hk", "building-id", "海峦苑"],
};
assert.equal(applyBuildingNames(city, surveyed).buildings[0]?.name, "海巒苑");
assert.equal(applyBuildingNames(namedCity, surveyed).buildings[0]?.name, "深圳湾1号");
const addressed: Parameters<typeof applyBuildingNames>[1] = {
  regression: ["金铜路18号", 12, 10, "osm-address", "b1", "金铜路18号"],
};
assert.equal(applyBuildingNames(city, addressed).buildings[0]?.name, "金铜路18号");
assert.equal(applyBuildingNames(namedCity, addressed).buildings[0]?.name, "深圳湾1号");
assert.equal(buildingDisplayName({ name: "金铜路18号" }), "金铜路18号");
const full = buildBuildings(city, materials);
const left = buildBuildings(city, materials, {clipRect: {minX:0, maxX:32, minZ:0, maxZ:32}});
const right = buildBuildings(city, materials, {clipRect: {minX:32, maxX:64, minZ:0, maxZ:32}});
for (const group of [full,left,right]) group.updateMatrixWorld(true);
function hit(groups: THREE.Group[], from: THREE.Vector3, direction: THREE.Vector3) {
  return new THREE.Raycaster(from, direction).intersectObjects(groups, true)[0]?.distance;
}
for (const y of [1, 20, 55, 78]) {
  for (const x of [8,24,40,56]) {
    const from = new THREE.Vector3(x,y,-10), direction = new THREE.Vector3(0,0,1);
    const whole = hit([full],from,direction), tiled = hit([left,right],from,direction);
    assert.equal(whole === undefined,tiled === undefined, "streamed silhouette must match whole building");
    if (whole !== undefined) assert.ok(Math.abs(whole-tiled!)<0.001, `streaming must preserve setback depth: x=${x} y=${y} full=${whole} tiled=${tiled}`);
  }
}
// The exterior wall mesh has a real masonry return behind the facade plane.
let hasWallBackFace = false;
full.traverse(object => {
  if (!(object instanceof THREE.Mesh)) return;
  const positions = object.geometry.getAttribute("position");
  for (let i = 0; i < positions.count; i++) {
    if (Math.abs(positions.getX(i) - 63.68) < 0.002) {
      hasWallBackFace = true;
      break;
    }
  }
});
assert.ok(hasWallBackFace, "facade shell must have a visible inner return instead of a paper-thin plane");
const cutFace = hit([left], new THREE.Vector3(40, 5, 16), new THREE.Vector3(-1, 0, 0));
assert.ok(cutFace !== undefined && Math.abs(cutFace - 8.007) < 0.01, "a single streamed chunk should hide the hollow building at the cut");
let cutReturn = false;
left.traverse(object => {
  if (!(object instanceof THREE.Mesh)) return;
  const p = object.geometry.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    if (Math.abs(p.getX(i) - 31.673) < 0.002 && p.getZ(i) >= 0 && p.getZ(i) <= 32) cutReturn = true;
  }
});
assert.ok(cutReturn, "streamed cut caps must have a 32 cm return");
const podium = { ...building, id: "podium", height: 12, footprint: [[0, 0], [64, 0], [64, 12], [0, 12], [0, 0]] } as SliceBuilding;
const sharedFacade = buildBuildings({ buildings: [building, podium] } as SliceCity, materials, { detail: "overview" });
sharedFacade.updateMatrixWorld(true);
const coveredWalls = facadeOwnership([building, podium]);
const batchedFacade = [building, podium].map((part) => {
  const group = buildBuildings({ buildings: [part] } as SliceCity, materials, { detail: "overview", coveredWalls });
  group.updateMatrixWorld(true);
  return group;
});
for (const y of [5, 17]) {
  const ray = new THREE.Raycaster(new THREE.Vector3(13, y, -10), new THREE.Vector3(0, 0, 1), 0, 10.01);
  const hits = ray.intersectObject(sharedFacade, true);
  assert.equal(hits.length, 1, "the tower and podium must render one exterior facade at a shared wall");
  assert.equal(ray.intersectObjects(batchedFacade, true).length, 1, "separate mesh batches must agree on shared facade ownership");
}
disposeBuildings(sharedFacade);
batchedFacade.forEach(disposeBuildings);
// Sample both sides of the streaming seam from above. A mirrored roof
// can pass all facade rays while leaving the building open to the sky.
for (const x of [12, 44]) {
  const origin = new THREE.Vector3(x, 100, 19);
  for (const groups of [[full], [left, right]]) {
    const d = hit(groups, origin, new THREE.Vector3(0, -1, 0));
    assert.ok(d !== undefined && Math.abs(d - 16) < 0.01, "roof must cover the building at its mapped height");
  }
}
for (const group of [left,right]) group.traverse(object=>{
  if (!(object instanceof THREE.Mesh)) return;
  const positions=object.geometry.getAttribute("position");
  for(let i=0;i<positions.count;i++) assert.ok(Number.isFinite(positions.getX(i)) && Number.isFinite(positions.getY(i)) && Number.isFinite(positions.getZ(i)));
});
for (const group of [full,left,right]) disposeBuildings(group);
const pilotBuilding = {
  ...building, id: "hqxc-v4-14", kind: "residential", height: 18, levels: 6,
  footprint: [[0, 0], [8, 0], [8, 4], [0, 4], [0, 0]],
} satisfies SliceBuilding;
const pilotCity = { buildings: [pilotBuilding] } as SliceCity;
const pilot = buildBuildings(pilotCity, materials);
const pilotWest = buildBuildings(pilotCity, materials, { clipRect: { minX: 0, maxX: 8, minZ: 0, maxZ: 2.3 } });
const pilotEast = buildBuildings(pilotCity, materials, { clipRect: { minX: 0, maxX: 8, minZ: 2.3, maxZ: 4 } });
const pilotOverview = buildBuildings(pilotCity, materials, { detail: "overview" });
const opposite = buildBuildings({ buildings: [{ ...pilotBuilding, id: "hqxc-v4-9" }] } as SliceCity, materials);
opposite.updateMatrixWorld(true);
assert.ok(Math.abs(hit([opposite], new THREE.Vector3(-2, 1.5, 2.45), new THREE.Vector3(1, 0, 0))! - 2.24) < 0.002,
  "the opposite shopfront recess faces the street from the other side");
disposeBuildings(opposite);
for (const group of [pilot, pilotWest, pilotEast, pilotOverview]) group.updateMatrixWorld(true);
const windowRay = new THREE.Vector3(10, 4.5, 2.45);
const direction = new THREE.Vector3(-1, 0, 0);
for (const groups of [[pilot], [pilotWest, pilotEast]]) {
  assert.ok(Math.abs(hit(groups, new THREE.Vector3(10, 1.5, 2.45), direction)! - 2.24) < 0.002, "the ground-floor shop window is recessed across chunk boundaries");
  assert.ok(Math.abs(hit(groups, windowRay, direction)! - 2.24) < 0.002, "the sample facade has a closed, 24 cm recessed window");
  assert.ok(Math.abs(hit(groups, new THREE.Vector3(10, 4.5, 0.3), direction)! - 2) < 0.002, "the pier remains on the mapped facade plane");
}
assert.ok(Math.abs(hit([pilotOverview], windowRay, direction)! - 2) < 0.002, "the distant shell keeps its inexpensive facade plane");
for (const group of [pilot, pilotWest, pilotEast, pilotOverview]) disposeBuildings(group);
material.dispose();
assert.equal(selectGbaStorefrontKey({ ...building, id: "b489928265" }, { x: 0, z: 0 }), "b489928265", "pilot IDs keep exact asset");
assert.equal(selectGbaStorefrontKey({ ...building, id: "hk-shop-1", kind: "commercial" }, { x: 21000, z: 27000 }) in GBA_STOREFRONT_CATALOG, true, "HK commercial buildings map to catalog style");
assert.equal(selectGbaStorefrontKey({ ...building, id: "gz-shop-1", kind: "commercial" }, { x: -65000, z: -64000 }) in GBA_STOREFRONT_CATALOG, true, "Guangzhou commercial buildings map to catalog style");
assert.equal(selectGbaStorefrontKey({ ...building, id: "sz-school", kind: "public", name: "南山小学" }, { x: 10, z: 10 }), "style:civic", "public schools map to civic portal");
assert.equal(selectGbaStorefrontKey({ ...building, id: "sz-mart", kind: "commercial", name: "美宜佳便利店" }, { x: 10, z: 10 }), "style:convenience", "convenience stores map to convenience portal");
console.log("PASS streamed building silhouette, setback alignment and finite geometry");

{
  const root = new THREE.Group();
  const cells = createFallbackBatches(root);
  const shells = [0, 1, 2].map(x => {
    const group = new THREE.Group();
    group.add(new THREE.Mesh(new THREE.BoxGeometry().translate(x, 0, 0), material));
    root.add(group);
    cells.add(group, [x, 0]);
    return group;
  });
  cells.update();
  assert.ok(root.getObjectByName("fallback-cell"));
  assert.ok(shells.every(g => !g.children[0]!.visible));
  cells.show(shells[0]!, false);
  assert.equal(root.getObjectByName("fallback-cell"), undefined);
  assert.equal(shells[1]!.children[0]!.visible, true);
  cells.show(shells[0]!, true);
  cells.update();
  cells.remove(shells[2]!);
  assert.equal(root.getObjectByName("fallback-cell"), undefined);
  assert.ok(shells.every(g => g.children[0]!.visible));
  cells.update();
  assert.ok(root.getObjectByName("fallback-cell"), "two remaining facades still share a draw");
  cells.remove(shells[1]!);
  cells.update();
  assert.equal(root.getObjectByName("fallback-cell"), undefined);
  assert.ok(shells[0]!.children[0]!.visible, "last facade survives neighbour eviction");
}
