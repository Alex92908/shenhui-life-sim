// One Shenzhen. The Nanshan tile is the first street with full detail.
// Roads, rivers and the rest of the buildings use the same datum and
// stay visible past the street fog, so the tile reads as part of the city.

import * as THREE from "three";
import { REGION_GROUND_M, SHENZHEN_BLOCKS } from "../data/shenzhenBlocks";
import { CITY_RAILS, HONGKONG_AREAS, HONGKONG_PINS, HUIZHOU_AREAS, HUIZHOU_PINS } from "../data/cityPins";
import { HONGKONG_BLOCKS, HONGKONG_COAST, HONGKONG_PLACES } from "../data/hongkongWide";
import { HUIZHOU_COAST, HUIZHOU_PLACES } from "../data/huizhouWide";
import { ARTERIES, BRIDGES, CITY_GROUND_M, COAST, ISLANDS, METRO_RIBBONS, PEAKS, RIVERS, SHENZHEN_PLACES, SLICE_BOX, WATERS, type WidePlace } from "../data/shenzhenWide";
import type { SliceBuilding, SliceCity } from "../cityData";
import { buildBuildings, createBuildingMaterials, disposeBuildingMaterials, FACADE_TILE, type BuildingMaterials } from "./buildings";

export interface ShenzhenCity {
  update(focus: { x: number; z: number }, overview: boolean, regionalStreet: boolean): void;
  /** Keep coarse regional buildings out of the street-level detail envelope. */
  setDetailedAreas(areas: Array<{ minX: number; minZ: number; maxX: number; maxZ: number }>): void;
  dispose(): void;
}

export interface ShenzhenCityDetail {
  towerRings: number[][];
  roads: number[][];
}

export function createShenzhenCity(
  scene: THREE.Scene,
  detail: ShenzhenCityDetail,
  warmTextures?: (object: THREE.Object3D, onReady: () => void) => void,
): ShenzhenCity {
  const root = new THREE.Group();
  root.name = "shenzhen-city";
  scene.add(root);
  const schematicTransport = new THREE.Group();
  schematicTransport.name = "world2-schematic-transport";
  root.add(schematicTransport);
  const towerRing = new Map<string, [number, number][]>();
  for (const row of detail.towerRings) {
    const ring: [number, number][] = [];
    for (let i = 2; i + 1 < row.length; i += 2) ring.push([row[i]!, row[i + 1]!]);
    if (ring.length >= 3) towerRing.set(`${Math.round((row[0] ?? 0) * 10)},${Math.round((row[1] ?? 0) * 10)}`, ring);
  }

  const disposables: { geometry?: THREE.BufferGeometry; material?: THREE.Material; texture?: THREE.Texture }[] = [];
  const track = (geometry?: THREE.BufferGeometry, material?: THREE.Material, texture?: THREE.Texture) => {
    disposables.push({ geometry, material, texture });
  };

  // Shenzhen street water and sand use the detailed coastline and land-cover
  // layers. The overview still uses the wider strategic map geometry.
  const schematicWater = new THREE.Group();
  root.add(schematicWater);
  for (const run of HUIZHOU_COAST) {
    if (run.length >= 2) root.add(ribbon(run, 220, 6, 0xe4d7b8, false, track));
  }
  for (const run of HONGKONG_COAST) {
    if (run.length >= 2) root.add(ribbon(run, 160, 6, 0xe4d7b8, false, track));
  }
  for (const river of RIVERS) {
    for (const run of outsideSlice(river.points, 8)) {
      schematicWater.add(ribbon(run, 70, 0.28, 0x3a86b0, false, track));
    }
  }
  for (const bridge of BRIDGES) {
    for (const run of outsideSlice(bridge.points, 8)) {
      root.add(ribbon(run, bridge.width, 0.55, 0xc9c4b6, false, track));
    }
  }
  for (const lake of WATERS) schematicWater.add(landFill(lake.ring, 0.16, 0x2c6d90, track, true));
  for (const road of ARTERIES) {
    for (const run of outsideSlice(road.points, 8)) {
      schematicTransport.add(ribbon(run, road.width, 0.22, 0x3c424c, false, track));
    }
  }
  addRoadSheet(schematicTransport, track, detail.roads);

  const overview = new THREE.Group();
  overview.name = "shenzhen-overview";
  overview.visible = false;
  root.add(overview);
  const regionalLandmarks = new THREE.Group();
  regionalLandmarks.name = "regional-landmarks";
  root.add(regionalLandmarks);
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(Math.max(CITY_GROUND_M, REGION_GROUND_M), Math.max(CITY_GROUND_M, REGION_GROUND_M)),
    new THREE.MeshBasicMaterial({ color: 0x4e92b8, fog: false }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = 0.6;
  overview.add(sea);
  overview.add(landFill(COAST, 1.4, 0xd5dcc6, track));
  for (const island of ISLANDS) overview.add(landFill(island, 1.4, 0xd5dcc6, track));
  // The map camera sits tens of kilometres up. A lake only a metre
  // above the land loses the depth test, so these sit clearly above it.
  for (const lake of WATERS) overview.add(landFill(lake.ring, 80, 0x2f78a8, track));
  for (const river of RIVERS) {
    if (river.points.length < 2) continue;
    overview.add(ribbon(river.points, 280, 140, 0x185880, false, track));
  }
  for (const bridge of BRIDGES) {
    if (bridge.points.length < 2) continue;
    overview.add(ribbon(bridge.points, 640, 200, 0xf7f4ee, false, track));
  }
  const coastLineGeo = new THREE.BufferGeometry().setFromPoints(COAST.map(([x, z]) => new THREE.Vector3(x, 8, z)));
  const coastLineMat = new THREE.LineBasicMaterial({ color: 0xf7f3e8, fog: false });
  overview.add(new THREE.Line(coastLineGeo, coastLineMat));
  track(coastLineGeo, coastLineMat);
  for (const island of ISLANDS) {
    const geo = new THREE.BufferGeometry().setFromPoints(island.map(([x, z]) => new THREE.Vector3(x, 8, z)));
    const mat = new THREE.LineBasicMaterial({ color: 0xf7f3e8, fog: false });
    overview.add(new THREE.Line(geo, mat));
    track(geo, mat);
  }
  // Hong Kong and Huizhou share this map. Their shore is many short OSM
  // runs, drawn wide enough to read from the same camera as Shenzhen.
  for (const run of [...HUIZHOU_COAST, ...HONGKONG_COAST]) {
    if (run.length < 2) continue;
    const geo = new THREE.BufferGeometry().setFromPoints(run.map(([x, z]) => new THREE.Vector3(x, 8, z)));
    const mat = new THREE.LineBasicMaterial({ color: 0xf7f3e8, fog: false });
    overview.add(new THREE.Line(geo, mat));
    track(geo, mat);
    overview.add(ribbon(run, 900, 6, 0xe4d7b8, false, track));
  }
  for (const road of ARTERIES) {
    const geo = new THREE.BufferGeometry().setFromPoints(road.points.map(([x, z]) => new THREE.Vector3(x, 16, z)));
    const mat = new THREE.LineBasicMaterial({ color: 0x6a6258, fog: false });
    overview.add(new THREE.Line(geo, mat));
    track(geo, mat);
  }
  for (const line of CITY_RAILS) {
    if (line.points.length < 2) continue;
    const geo = new THREE.BufferGeometry().setFromPoints(line.points.map(([x, z]) => new THREE.Vector3(x, 20, z)));
    const mat = new THREE.LineBasicMaterial({ color: line.color, fog: false });
    overview.add(new THREE.Line(geo, mat));
    track(geo, mat);
    for (const run of outsideSlice(line.points, 8)) {
      schematicTransport.add(ribbon(run, 16, 0.35, line.color, false, track));
    }
  }
  for (const ribbonLine of METRO_RIBBONS) {
    if (ribbonLine.points.length < 2) continue;
    const geo = new THREE.BufferGeometry().setFromPoints(ribbonLine.points.map(([x, z]) => new THREE.Vector3(x, 20, z)));
    const mat = new THREE.LineBasicMaterial({ color: ribbonLine.color, fog: false });
    overview.add(new THREE.Line(geo, mat));
    track(geo, mat);
  }
  const markPlace = (place: WidePlace, color: number, discR: number, mast: boolean) => {
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(discR, 18),
      new THREE.MeshBasicMaterial({ color, fog: false, side: THREE.DoubleSide }),
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(place.x, 14, place.z);
    overview.add(disc);
    if (!mast) return;
    const pin = new THREE.Mesh(
      new THREE.BoxGeometry(1500, 12000, 1500),
      new THREE.MeshBasicMaterial({ color, fog: false }),
    );
    pin.position.set(place.x, 6000, place.z);
    overview.add(pin);
  };
  for (const place of SHENZHEN_PLACES) {
    if (!place.shape) continue;
    markPlace(place, 0xf2c14a, 4000, true);
  }
  for (const place of [...HUIZHOU_PLACES, ...HONGKONG_PLACES]) {
    if (place.kind === "peak") {
      markPlace(place, 0x3f6b45, 3200, false);
      continue;
    }
    markPlace(place, 0xf2c14a, place.shape ? 4000 : 2600, Boolean(place.shape) || place.height >= 48);
  }

  for (const peak of PEAKS) {
    const height = Math.min(170, 70 + peak.ele * 0.1);
    const geo = new THREE.ConeGeometry(64, height, 8);
    const mat = new THREE.MeshBasicMaterial({ color: 0x6d7a62, fog: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(peak.x, height / 2, peak.z);
    root.add(mesh);
    track(geo, mat);
    const mark = new THREE.Mesh(
      new THREE.CircleGeometry(1100, 16),
      new THREE.MeshBasicMaterial({ color: 0x3f6b45, fog: false, side: THREE.DoubleSide }),
    );
    mark.rotation.x = -Math.PI / 2;
    mark.position.set(peak.x, 30, peak.z);
    overview.add(mark);
  }

  const dummy = new THREE.Object3D();
  const areas = [
    ...SHENZHEN_PLACES.filter((place) => place.kind === "area"),
    ...HUIZHOU_AREAS,
    ...HONGKONG_AREAS,
  ];
  if (areas.length > 0) {
    const disc = new THREE.CircleGeometry(1, 18);
    disc.rotateX(-Math.PI / 2);
    const areaMat = new THREE.MeshBasicMaterial({ color: 0xd8c7a2, transparent: true, opacity: 0.9 });
    const marks = new THREE.InstancedMesh(disc, areaMat, areas.length);
    marks.castShadow = false;
    marks.receiveShadow = false;
    areas.forEach((place, index) => {
      const width = place.span * 0.9;
      dummy.position.set(place.x, 0.35, place.z);
      dummy.scale.set(width, 1, width);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      marks.setMatrixAt(index, dummy.matrix);
    });
    marks.instanceMatrix.needsUpdate = true;
    root.add(marks);
    track(disc, areaMat);
  }

  const plain = SHENZHEN_PLACES.filter((place) => place.height >= 4 && !place.shape && !insideBox(place.x, place.z, 40) && !modeledContent(place));
  // The named city is the thing you read from the overhead. Real metres
  // are a speck from that camera, so each 1.0 building gets a disc and,
  // if it is more than a shop, a mast that follows its real height.
  if (plain.length > 0) {
    const footprint = new THREE.CircleGeometry(1, 16);
    footprint.rotateX(-Math.PI / 2);
    const footprintMat = new THREE.MeshBasicMaterial({ color: 0xd5dde4, fog: false, side: THREE.DoubleSide });
    const plots = new THREE.InstancedMesh(footprint, footprintMat, plain.length);
    plain.forEach((place, index) => {
      const radius = Math.min(1400, Math.max(520, place.span * 8));
      dummy.position.set(place.x, 18, place.z);
      dummy.scale.set(radius, 1, radius);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      plots.setMatrixAt(index, dummy.matrix);
    });
    plots.instanceMatrix.needsUpdate = true;
    overview.add(plots);
    track(footprint, footprintMat);
    const risen = plain.filter((place) => place.height >= 16);
    if (risen.length > 0) {
      const mastGeo = new THREE.BoxGeometry(1, 1, 1);
      const mastMat = new THREE.MeshBasicMaterial({ color: 0xc5d0d8, fog: false });
      const masts = new THREE.InstancedMesh(mastGeo, mastMat, risen.length);
      risen.forEach((place, index) => {
        const mast = Math.min(4800, Math.max(1600, place.height * 14));
        dummy.position.set(place.x, mast / 2, place.z);
        dummy.scale.set(360, mast, 360);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        masts.setMatrixAt(index, dummy.matrix);
      });
      masts.instanceMatrix.needsUpdate = true;
      overview.add(masts);
      track(mastGeo, mastMat);
    }
  }
  const parks = SHENZHEN_PLACES.filter((place) => (place.kind === "park" || place.kind === "nature") && !insideBox(place.x, place.z, 40));
  if (parks.length > 0) {
    const green = new THREE.CircleGeometry(1, 14);
    green.rotateX(-Math.PI / 2);
    const greenMat = new THREE.MeshBasicMaterial({ color: 0x8eae78, fog: false, side: THREE.DoubleSide });
    const lawns = new THREE.InstancedMesh(green, greenMat, parks.length);
    parks.forEach((place, index) => {
      const radius = Math.min(1200, Math.max(640, place.span * 6));
      dummy.position.set(place.x, 16, place.z);
      dummy.scale.set(radius, 1, radius);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      lawns.setMatrixAt(index, dummy.matrix);
    });
    lawns.instanceMatrix.needsUpdate = true;
    overview.add(lawns);
    track(green, greenMat);
  }
  // Street-sized ground, so a park or beach is there when you arrive.
  // The overview discs above stay large enough to read from the map camera.
  const arrived = [...HUIZHOU_PLACES, ...HONGKONG_PLACES, ...HUIZHOU_PINS, ...HONGKONG_PINS];
  layDiscs(root, track, dummy, [...parks, ...arrived.filter((place) => place.kind === "park" || place.kind === "nature")], 0.22, 0x7ea36a, (place) => Math.max(24, place.span * 0.5));
  layTrees(root, track, dummy, [...parks, ...arrived.filter((place) => place.kind === "park" || place.kind === "nature")]);
  layDiscs(
    root,
    track,
    dummy,
    arrived.filter((place) => place.kind === "beach"),
    0.18,
    0xe7d7b0,
    (place) => Math.max(30, place.span * 0.55),
  );
  const regionalMasses: THREE.Group[] = [];
  // The slice already uses this facade set. Landmarks outside it reuse the
  // same materials, so a named place is a modeled building, not a flat box.
  const facades = createBuildingMaterials([], { variantCount: 2 });
  const detailRects = Array.from({ length: 16 }, () => new THREE.Vector4());
  const detailRectCount = { value: 0 };
  const detailFocus = { value: new THREE.Vector2() };
  // The detail streamer can show the base city and neighboring tiles at once,
  // while this regional layer is a separate coarse reconstruction of many of
  // the same OSM buildings. Give detailed geometry a 900 m ownership envelope
  // so coarse façades cannot shimmer against it during movement or camera turns.
  const detailRadius = { value: 900 };
  const maskFacadeMaterial = (material: THREE.Material) => {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uCityDetailRects = { value: detailRects };
      shader.uniforms.uCityDetailRectCount = detailRectCount;
      shader.uniforms.uCityDetailFocus = detailFocus;
      shader.uniforms.uCityDetailRadius = detailRadius;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vCityWorldPosition;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCityWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          "#include <common>\nvarying vec3 vCityWorldPosition;\nuniform vec4 uCityDetailRects[16];\nuniform int uCityDetailRectCount;\nuniform vec2 uCityDetailFocus;\nuniform float uCityDetailRadius;",
        )
        .replace(
          "#include <clipping_planes_fragment>",
          `#include <clipping_planes_fragment>
for (int i = 0; i < 16; i++) {
  if (i >= uCityDetailRectCount) break;
  vec4 rect = uCityDetailRects[i];
  if (vCityWorldPosition.x >= rect.x && vCityWorldPosition.z >= rect.y &&
      vCityWorldPosition.x <= rect.z && vCityWorldPosition.z <= rect.w) discard;
}
if (distance(vCityWorldPosition.xz, uCityDetailFocus) < uCityDetailRadius) discard;`,
        );
    };
    material.customProgramCacheKey = () => "world2-shenzhen-detail-ownership-v1";
  };
  for (const material of [
    facades.office, facades.residential, facades.commercial, facades.civic, facades.glassy,
    facades.matte, facades.sign, facades.dark, facades.nameSign, ...Object.values(facades.variants),
  ]) maskFacadeMaterial(material);
  for (const material of [
    facades.office, facades.residential, facades.commercial, facades.civic, facades.glassy,
    facades.matte, facades.sign, facades.dark, facades.nameSign, ...Object.values(facades.variants),
  ]) material.fog = false;
  const pack = facadePack(facades);
  const namedLandmarks = [...SHENZHEN_PLACES, ...HUIZHOU_PLACES, ...HONGKONG_PLACES].filter((place) =>
    place.kind !== "peak" && !insideBox(place.x, place.z, 40) && Boolean(place.shape || modeledContent(place)),
  );
  const landmarkAtlas = createLandmarkSignAtlas(namedLandmarks);
  maskFacadeMaterial(landmarkAtlas.material);
  track(undefined, landmarkAtlas.material, landmarkAtlas.texture);
  const landmarkSignBack = new THREE.MeshLambertMaterial({ color: 0x3d5051 });
  maskFacadeMaterial(landmarkSignBack);
  track(undefined, landmarkSignBack);
  let overviewMassesBuilt = false;
  const loadOverviewMasses = () => {
    if (overviewMassesBuilt) return;
    overviewMassesBuilt = true;
    if (SHENZHEN_BLOCKS.length > 0) {
      const masses = buildBuildings(
        { buildings: SHENZHEN_BLOCKS.map((block, index) => osmBlock(block, index, towerRing)) } as SliceCity,
        facades,
        { detail: "overview" },
      );
      masses.name = "city-osm";
      masses.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (mesh.isMesh) mesh.castShadow = false;
      });
      root.add(masses);
      regionalMasses.push(masses);
    }
    if (HONGKONG_BLOCKS.length > 0) {
      const hk = buildBuildings(
        { buildings: HONGKONG_BLOCKS.map((block, index) => osmBlock(block, index, new Map())) } as SliceCity,
        facades,
        { detail: "overview" },
      );
      hk.name = "city-hk";
      hk.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (mesh.isMesh) mesh.castShadow = false;
      });
      root.add(hk);
      regionalMasses.push(hk);
    }
    if (plain.length > 0) {
      const blocks = buildBuildings({ buildings: plain.map(wideBlock) } as SliceCity, facades);
      blocks.name = "city-blocks";
      blocks.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (mesh.isMesh) mesh.castShadow = false;
      });
      root.add(blocks);
      regionalMasses.push(blocks);
    }
    const catalog = [...HUIZHOU_PINS, ...HONGKONG_PINS].filter((place) => place.height >= 8 && place.kind !== "peak");
    if (catalog.length > 0) {
      const masses = buildBuildings({ buildings: catalog.map(wideBlock) } as SliceCity, facades, { detail: "overview" });
      masses.name = "city-pins";
      masses.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (mesh.isMesh) mesh.castShadow = false;
      });
      root.add(masses);
      regionalMasses.push(masses);
    }
  };
  for (const place of [...HUIZHOU_PLACES, ...HONGKONG_PLACES]) {
    if (place.kind !== "peak") continue;
    const height = Math.min(220, 90 + place.span);
    const geo = new THREE.ConeGeometry(place.span, height, 8);
    const mat = new THREE.MeshBasicMaterial({ color: 0x6d7a62, fog: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(place.x, height / 2, place.z);
    root.add(mesh);
    track(geo, mat);
  }
  for (const place of [...SHENZHEN_PLACES, ...HUIZHOU_PLACES, ...HONGKONG_PLACES]) {
    if (place.kind === "peak") continue;
    if (insideBox(place.x, place.z, 40)) continue;
    const group = place.shape ? landmark(place, pack) : modeledContent(place) ? contentPlace(place, pack) : null;
    if (!group) continue;
    group.position.set(place.x, 0, place.z);
    const signUv = landmarkAtlas.uvById.get(place.id);
    if (signUv) group.add(signboard(place, landmarkAtlas.material, landmarkSignBack, signUv, track));
    regionalLandmarks.add(group);
  }

  let lastLandmarkCullAt = -Infinity;
  let lastLandmarkCullFocus = { x: Infinity, z: Infinity };
  const landmarkDetailRadius = 2_500;
  const setDetailedAreas = (areas: Array<{ minX: number; minZ: number; maxX: number; maxZ: number }>) => {
    detailRectCount.value = Math.min(detailRects.length, areas.length);
    for (let i = 0; i < detailRects.length; i++) {
      const area = areas[i];
      if (i < detailRectCount.value && area) detailRects[i]!.set(area.minX, area.minZ, area.maxX, area.maxZ);
      else detailRects[i]!.set(0, 0, 0, 0);
    }
  };
  if (warmTextures) {
    // This city layer owns dozens of procedural facade maps. Upload them
    // while hidden so the first visible frame cannot synchronously upload
    // every district's textures at once.
    root.visible = false;
    warmTextures(root, () => { root.visible = true; });
  }
  return {
    update(_focus, overviewOn, regionalStreet) {
      detailFocus.value.set(_focus.x, _focus.z);
      if (!regionalStreet) loadOverviewMasses();
      for (const mass of regionalMasses) mass.visible = !regionalStreet;
      schematicTransport.visible = !regionalStreet;
      schematicWater.visible = !regionalStreet;
      overview.visible = overviewOn;
      regionalLandmarks.visible = !overviewOn;
      if (overviewOn) return;
      const moved = Math.hypot(_focus.x - lastLandmarkCullFocus.x, _focus.z - lastLandmarkCullFocus.z);
      if (moved < 90 && performance.now() - lastLandmarkCullAt < 500) return;
      lastLandmarkCullAt = performance.now();
      lastLandmarkCullFocus = { x: _focus.x, z: _focus.z };
      const radiusSquared = landmarkDetailRadius * landmarkDetailRadius;
      for (const landmark of regionalLandmarks.children) {
        const dx = landmark.position.x - _focus.x;
        const dz = landmark.position.z - _focus.z;
        landmark.visible = dx * dx + dz * dz <= radiusSquared;
      }
    },
    setDetailedAreas,
    dispose() {
      scene.remove(root);
      const disposedGeometries = new Set<THREE.BufferGeometry>();
      const disposedMaterials = new Set<THREE.Material>();
      const disposedTextures = new Set<THREE.Texture>();
      root.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (mesh.geometry && !disposedGeometries.has(mesh.geometry)) {
          disposedGeometries.add(mesh.geometry);
          mesh.geometry.dispose();
        }
        const material = mesh.material;
        if (Array.isArray(material)) material.forEach((item) => {
          if (disposedMaterials.has(item)) return;
          disposedMaterials.add(item);
          item.dispose();
        });
        else if (material && !disposedMaterials.has(material)) {
          disposedMaterials.add(material);
          material.dispose();
        }
      });
      for (const item of disposables) {
        if (item.geometry && !disposedGeometries.has(item.geometry)) { disposedGeometries.add(item.geometry); item.geometry.dispose(); }
        if (item.material && !disposedMaterials.has(item.material)) { disposedMaterials.add(item.material); item.material.dispose(); }
        if (item.texture && !disposedTextures.has(item.texture)) { disposedTextures.add(item.texture); item.texture.dispose(); }
      }
      disposeBuildingMaterials(facades);
      pack.steel.dispose();
      pack.gold.dispose();
      pack.crown.dispose();
    },
  };
}

function layTrees(
  root: THREE.Object3D,
  track: (geometry?: THREE.BufferGeometry, material?: THREE.Material) => void,
  dummy: THREE.Object3D,
  parks: WidePlace[],
): void {
  if (parks.length === 0) return;
  const trunkGeo = new THREE.CylinderGeometry(0.35, 0.5, 3.2, 5);
  const crownGeo = new THREE.ConeGeometry(2.4, 6.5, 6);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b5344 });
  const crownMat = new THREE.MeshLambertMaterial({ color: 0x3f7a45 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, parks.length * 5);
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, parks.length * 5);
  trunks.castShadow = false;
  crowns.castShadow = false;
  let index = 0;
  for (const place of parks) {
    const radius = Math.max(12, place.span * 0.35);
    for (let k = 0; k < 5; k++) {
      const angle = (k / 5) * Math.PI * 2 + (place.x % 7) * 0.15;
      const dist = radius * (0.35 + (k % 3) * 0.18);
      const x = place.x + Math.cos(angle) * dist;
      const z = place.z + Math.sin(angle) * dist;
      dummy.position.set(x, 1.6, z);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, angle, 0);
      dummy.updateMatrix();
      trunks.setMatrixAt(index, dummy.matrix);
      dummy.position.set(x, 5.4, z);
      dummy.updateMatrix();
      crowns.setMatrixAt(index, dummy.matrix);
      index += 1;
    }
  }
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  root.add(trunks, crowns);
  track(trunkGeo, trunkMat);
  track(crownGeo, crownMat);
}

function layDiscs(
  root: THREE.Object3D,
  track: (geometry?: THREE.BufferGeometry, material?: THREE.Material) => void,
  dummy: THREE.Object3D,
  places: WidePlace[],
  y: number,
  color: number,
  radiusOf: (place: WidePlace) => number,
): void {
  if (places.length === 0) return;
  const geo = new THREE.CircleGeometry(1, 20);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshLambertMaterial({ color });
  const mesh = new THREE.InstancedMesh(geo, mat, places.length);
  mesh.receiveShadow = true;
  places.forEach((place, index) => {
    const radius = radiusOf(place);
    dummy.position.set(place.x, y, place.z);
    dummy.scale.set(radius, 1, radius);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  root.add(mesh);
  track(geo, mat);
}

function insideBox(x: number, z: number, pad: number): boolean {
  return x >= SLICE_BOX.minX - pad && x <= SLICE_BOX.maxX + pad && z >= SLICE_BOX.minZ - pad && z <= SLICE_BOX.maxZ + pad;
}

/** Inside portion of AB against the slice box, as t in [0, 1]. Null if it misses. */
function clipInside(a: [number, number], b: [number, number], pad: number): [number, number] | null {
  const minX = SLICE_BOX.minX - pad;
  const maxX = SLICE_BOX.maxX + pad;
  const minZ = SLICE_BOX.minZ - pad;
  const maxZ = SLICE_BOX.maxZ + pad;
  let t0 = 0;
  let t1 = 1;
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const slab = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-8) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  if (!slab(-dx, a[0] - minX) || !slab(dx, maxX - a[0]) || !slab(-dz, a[1] - minZ) || !slab(dz, maxZ - a[1])) return null;
  return t1 < t0 ? null : [t0, t1];
}

function outsideSlice(points: [number, number][], pad: number): [number, number][][] {
  const runs: [number, number][][] = [];
  let run: [number, number][] = [];
  const at = (a: [number, number], b: [number, number], t: number): [number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const push = (a: [number, number], b: [number, number]) => {
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 2) return;
    const last = run[run.length - 1];
    if (!last || Math.hypot(last[0] - a[0], last[1] - a[1]) > 0.5) {
      if (run.length >= 2) runs.push(run);
      run = [a];
    }
    run.push(b);
  };
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const inside = clipInside(a, b, pad);
    if (!inside) {
      push(a, b);
      continue;
    }
    const [t0, t1] = inside;
    if (t0 > 0.002) push(a, at(a, b, t0));
    if (t1 < 0.998) {
      if (run.length >= 2) runs.push(run);
      run = [];
      push(at(a, b, t1), b);
    } else if (run.length >= 2) {
      runs.push(run);
      run = [];
    }
  }
  if (run.length >= 2) runs.push(run);
  return runs;
}

function landFill(
  ring: [number, number][],
  y: number,
  color: number,
  track: (geometry?: THREE.BufferGeometry, material?: THREE.Material) => void,
  fog = false,
): THREE.Mesh {
  const shape = new THREE.Shape();
  ring.forEach(([x, z], index) => {
    if (index === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  });
  const geometry = new THREE.ShapeGeometry(shape);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({
    color,
    fog,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  track(geometry, material);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = y;
  return mesh;
}

/** Huizhou and Hong Kong arteries, one mesh per width so the grid is a few draw calls. */
function addRoadSheet(
  root: THREE.Group,
  track: (geometry?: THREE.BufferGeometry, material?: THREE.Material) => void,
  roads: number[][],
): void {
  const byWidth = new Map<number, number[]>();
  for (const road of roads) {
    const width = road[0] ?? 16;
    const points: [number, number][] = [];
    for (let i = 1; i + 1 < road.length; i += 2) points.push([road[i]!, road[i + 1]!]);
    const bucket = byWidth.get(width) ?? [];
    for (const run of outsideSlice(points, 8)) {
      for (let i = 0; i < run.length - 1; i++) {
        const [x0, z0] = run[i]!;
        const [x1, z1] = run[i + 1]!;
        const len = Math.hypot(x1 - x0, z1 - z0) || 1;
        const ox = (-(z1 - z0) / len) * width * 0.5;
        const oz = ((x1 - x0) / len) * width * 0.5;
        const y = 0.22;
        bucket.push(
          x0 + ox, y, z0 + oz, x0 - ox, y, z0 - oz, x1 + ox, y, z1 + oz,
          x0 - ox, y, z0 - oz, x1 - ox, y, z1 - oz, x1 + ox, y, z1 + oz,
        );
      }
    }
    byWidth.set(width, bucket);
  }
  for (const positions of byWidth.values()) {
    if (positions.length === 0) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    const material = new THREE.MeshBasicMaterial({
      color: 0x3c424c,
      fog: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    track(geometry, material);
    root.add(new THREE.Mesh(geometry, material));
  }
}

function ribbon(
  points: [number, number][],
  width: number,
  y: number,
  color: number,
  fog: boolean,
  track: (geometry?: THREE.BufferGeometry, material?: THREE.Material) => void,
): THREE.Mesh {
  const positions: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, z0] = points[i]!;
    const [x1, z1] = points[i + 1]!;
    const len = Math.hypot(x1 - x0, z1 - z0) || 1;
    const ox = (-(z1 - z0) / len) * width * 0.5;
    const oz = ((x1 - x0) / len) * width * 0.5;
    positions.push(
      x0 + ox, y, z0 + oz, x0 - ox, y, z0 - oz, x1 + ox, y, z1 + oz,
      x0 - ox, y, z0 - oz, x1 - ox, y, z1 - oz, x1 + ox, y, z1 + oz,
    );
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  const material = new THREE.MeshBasicMaterial({
    color,
    fog,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  track(geometry, material);
  return new THREE.Mesh(geometry, material);
}

interface FacadePack {
  glass: THREE.MeshStandardMaterial;
  office: THREE.MeshStandardMaterial;
  shop: THREE.MeshStandardMaterial;
  civic: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  crown: THREE.MeshStandardMaterial;
}

function shareFacade(src: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const material = src.clone();
  material.vertexColors = false;
  material.fog = false;
  return material;
}

function facadePack(src: BuildingMaterials): FacadePack {
  return {
    glass: shareFacade(src.glassy),
    office: shareFacade(src.office),
    shop: shareFacade(src.commercial),
    civic: shareFacade(src.civic),
    steel: new THREE.MeshStandardMaterial({ color: 0xd5d8dc, metalness: 0.55, roughness: 0.38, fog: false }),
    gold: new THREE.MeshStandardMaterial({ color: 0xd7b45a, metalness: 0.62, roughness: 0.34, fog: false }),
    crown: new THREE.MeshStandardMaterial({ color: 0x8b1e3f, metalness: 0.22, roughness: 0.46, fog: false }),
  };
}

/** Box whose UVs repeat the current facade tile (one tile per 2.6 m). */
function tiledBox(w: number, h: number, d: number): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.getAttribute("uv") as THREE.BufferAttribute;
  const faces: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let face = 0; face < faces.length; face++) {
    const [fw, fh] = faces[face]!;
    const su = Math.max(1, fw / FACADE_TILE);
    const sv = Math.max(1, fh / FACADE_TILE);
    for (let i = 0; i < 4; i++) {
      const idx = face * 4 + i;
      uv.setXY(idx, uv.getX(idx) * su, uv.getY(idx) * sv);
    }
  }
  return geo;
}

function closeRing(footprint: [number, number][]): [number, number][] {
  if (footprint.length < 3) return footprint;
  const first = footprint[0]!;
  const last = footprint[footprint.length - 1]!;
  if (first[0] !== last[0] || first[1] !== last[1]) footprint.push(first);
  return footprint;
}

function osmBlock(block: [number, number, number], index: number, towerRings: Map<string, [number, number][]>): SliceBuilding {
  const [x, z, height] = block;
  const w = Math.max(14, Math.min(40, height * 0.16));
  const d = w * 0.72;
  const kind: SliceBuilding["kind"] = height >= 90 ? "office" : height >= 48 ? "residential" : "other";
  const ring = towerRings.get(`${Math.round(x * 10)},${Math.round(z * 10)}`);
  const footprint = ring
    ? closeRing(ring.map((point) => [point[0], point[1]] as [number, number]))
    : [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2], [x - w / 2, z - d / 2]] as [number, number][];
  return {
    id: `osm-${index}`,
    osmId: index,
    name: "",
    kind,
    footprint,
    height,
    levels: Math.max(1, Math.round(height / 3.2)),
    enterable: null,
  };
}

function wideBlock(place: WidePlace): SliceBuilding {
  const w = Math.max(8, Math.min(place.span, 80));
  const d = w * 0.72;
  const x = place.x;
  const z = place.z;
  const height = Math.max(8, place.height);
  let kind: SliceBuilding["kind"] = "other";
  if (height >= 48) kind = "office";
  else if (place.kind === "mall" || place.kind === "pharmacy") kind = "commercial";
  else if (place.kind === "hospital" || place.kind === "police" || place.kind === "university" || place.kind === "library" || place.kind === "museum" || place.kind === "historic" || place.kind === "stadium") kind = "public";
  return {
    id: place.id,
    osmId: 0,
    name: place.name,
    kind,
    footprint: [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2], [x - w / 2, z - d / 2]],
    height,
    levels: Math.max(1, Math.round(height / 3.2)),
    enterable: null,
  };
}

/** A 1.0 place with something to do, still waiting on a real model. Peaks keep the summit cone. */
function modeledContent(place: WidePlace): boolean {
  if (place.kind === "peak") return false;
  return place.gig !== "" || place.workPay > 0 || place.cost > 0 || place.eat > 0 || place.id.startsWith("loc-");
}

function contentPlace(place: WidePlace, pack: FacadePack): THREE.Group {
  if (place.kind === "beach" || place.kind === "park" || place.kind === "nature") {
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(tiledBox(16, 6, 8), pack.shop);
    mesh.position.y = 3;
    mesh.castShadow = false;
    group.add(mesh);
    return group;
  }
  if (place.kind === "theatre") {
    return landmark({ ...place, shape: "bar", span: Math.min(Math.max(place.span, 24), 48), height: Math.max(place.height, 16) }, pack);
  }
  if (place.kind === "themepark") {
    return landmark({ ...place, shape: "campus", span: Math.min(Math.max(place.span, 40), 80), height: 18 }, pack);
  }
  if (place.kind === "stadium") {
    return landmark({ ...place, shape: "bar", span: Math.min(Math.max(place.span, 36), 72), height: Math.max(16, Math.min(place.height, 28)) }, pack);
  }
  const span = Math.min(Math.max(place.span, 16), 40);
  const height = Math.min(Math.max(place.height, 12), 36);
  return landmark({ ...place, shape: "civic", span, height }, pack);
}

function landmark(place: WidePlace, pack: FacadePack): THREE.Group {
  const group = new THREE.Group();
  group.name = place.shape;
  const span = Math.max(12, place.span);
  const height = Math.max(12, place.height);
  const add = (mesh: THREE.Mesh) => {
    mesh.castShadow = false;
    group.add(mesh);
  };
  const block = (w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(tiledBox(w, h, d), material);
    mesh.position.set(x, y, z);
    add(mesh);
  };
  const podiumH = Math.min(24, Math.max(8, height * 0.08));
  if (place.shape === "spire") {
    block(span * 1.15, podiumH, span * 0.9, 0, podiumH / 2, 0, pack.shop);
    const shaft = height * 0.58;
    block(span * 0.62, shaft, span * 0.62, 0, podiumH + shaft / 2, 0, pack.glass);
    const neck = height * 0.2;
    block(span * 0.36, neck, span * 0.36, 0, podiumH + shaft + neck / 2, 0, pack.glass);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(span * 0.08, height * 0.14, 8), pack.gold);
    tip.position.set(0, height * 0.93, 0);
    add(tip);
  } else if (place.shape === "crown") {
    block(span * 1.2, podiumH, span * 0.85, 0, podiumH / 2, 0, pack.shop);
    const shaft = height * 0.78;
    block(span * 0.82, shaft, span * 0.58, 0, podiumH + shaft / 2, 0, pack.glass);
    block(span * 1.02, height * 0.06, span * 0.72, 0, podiumH + shaft + height * 0.03, 0, pack.crown);
    block(span * 0.1, height * 0.08, span * 0.1, 0, height * 0.96, 0, pack.steel);
  } else if (place.shape === "mast") {
    block(span * 1.05, podiumH, span * 0.8, 0, podiumH / 2, 0, pack.office);
    const shaft = height * 0.7;
    block(span * 0.7, shaft, span * 0.55, 0, podiumH + shaft / 2, 0, pack.office);
    block(span * 0.08, height * 0.22, span * 0.08, 0, height * 0.86, 0, pack.steel);
  } else if (place.shape === "twin") {
    const gap = span * 0.34;
    block(span * 1.3, podiumH, span * 0.7, 0, podiumH / 2, 0, pack.shop);
    block(span * 0.28, height - podiumH, span * 0.4, -gap, podiumH + (height - podiumH) / 2, 0, pack.glass);
    block(span * 0.28, height - podiumH, span * 0.4, gap, podiumH + (height - podiumH) / 2, 0, pack.glass);
    for (const level of [0.42, 0.62, 0.8]) {
      block(gap * 2.1, 3.4, span * 0.14, 0, height * level, 0, pack.steel);
    }
  } else if (place.shape === "shell") {
    block(span * 1.1, Math.min(18, height * 0.25), span * 0.7, 0, Math.min(9, height * 0.125), 0, pack.civic);
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 16), pack.glass);
    mesh.scale.set(span * 0.7, height * 0.42, span * 0.45);
    mesh.position.y = height * 0.38;
    add(mesh);
  } else if (place.shape === "needle") {
    block(span * 0.9, 14, span * 0.6, 0, 7, 0, pack.civic);
    for (let i = 0; i < 4; i++) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(2.2, 96, 2.2), pack.steel);
      const angle = (i / 4) * Math.PI * 2;
      mesh.position.set(Math.cos(angle) * 9, 62, Math.sin(angle) * 9);
      add(mesh);
    }
  } else if (place.shape === "campus") {
    const hall = Math.min(height, 42);
    block(span * 0.42, hall, span * 0.22, -span * 0.16, hall / 2, -span * 0.12, pack.civic);
    block(span * 0.28, hall * 0.72, span * 0.18, span * 0.18, hall * 0.36, span * 0.1, pack.shop);
    const lake = new THREE.Mesh(new THREE.CircleGeometry(span * 0.12, 20), new THREE.MeshStandardMaterial({ color: 0x6ea4c4, roughness: 0.2, metalness: 0.05, fog: false }));
    lake.rotation.x = -Math.PI / 2;
    lake.position.set(span * 0.16, 0.4, -span * 0.02);
    add(lake);
  } else if (place.shape === "bar" || place.shape === "terminal") {
    const length = place.shape === "terminal" ? span * 1.6 : span;
    block(length, height * 0.72, span * 0.28, 0, height * 0.36, 0, place.shape === "terminal" ? pack.civic : pack.shop);
    block(length * 0.92, height * 0.22, span * 0.2, 0, height * 0.83, 0, pack.glass);
  } else {
    block(span * 1.05, podiumH, span * 0.75, 0, podiumH / 2, 0, pack.shop);
    block(span * 0.72, height - podiumH, span * 0.5, 0, podiumH + (height - podiumH) / 2, 0, pack.civic);
  }
  return group;
}

/** A board on the south face, the side you walk up to. Street fog hides it from the map. */
function signboard(
  place: WidePlace,
  material: THREE.MeshBasicMaterial,
  backing: THREE.MeshLambertMaterial,
  uv: { u0: number; u1: number; v0: number; v1: number },
  track: (geometry?: THREE.BufferGeometry, material?: THREE.Material, texture?: THREE.Texture) => void,
): THREE.Group {
  const group = new THREE.Group();
  const name = place.name.replace(/\s*·\s*/g, "").slice(0, 8);
  const width = Math.min(7.2, Math.max(2.6, [...name].length * 0.78));
  const geometry = new THREE.PlaneGeometry(width, 1.05);
  const uvAttribute = geometry.getAttribute("uv");
  for (let vertex = 0; vertex < uvAttribute.count; vertex++) {
    uvAttribute.setXY(vertex, uvAttribute.getX(vertex) === 0 ? uv.u0 : uv.u1, uvAttribute.getY(vertex) === 0 ? uv.v0 : uv.v1);
  }
  uvAttribute.needsUpdate = true;
  const board = new THREE.Mesh(
    geometry,
    material,
  );
  const back = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.16, 1.2, 0.08),
    backing,
  );
  const z = Math.min(place.span * 0.42, 16) + 0.15;
  board.position.set(0, 3.6, z);
  back.position.set(0, 3.6, z - 0.06);
  group.add(back, board);
  track(board.geometry);
  track(back.geometry);
  return group;
}

function createLandmarkSignAtlas(places: WidePlace[]): {
  texture: THREE.CanvasTexture;
  material: THREE.MeshBasicMaterial;
  uvById: Map<string, { u0: number; u1: number; v0: number; v1: number }>;
} {
  const cellW = 128;
  const cellH = 32;
  const columns = 8;
  const canvas = document.createElement("canvas");
  canvas.width = columns * cellW;
  canvas.height = THREE.MathUtils.ceilPowerOfTwo(Math.max(cellH, Math.ceil(places.length / columns) * cellH));
  const ctx = canvas.getContext("2d");
  const uvById = new Map<string, { u0: number; u1: number; v0: number; v1: number }>();
  if (ctx) places.forEach((place, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    const x = col * cellW;
    const y = row * cellH;
    const name = place.name.replace(/\s*·\s*/g, "").slice(0, 8);
    ctx.fillStyle = "#1b2422";
    ctx.fillRect(x, y, cellW, cellH);
    ctx.strokeStyle = "#e4d3b4";
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 3, y + 3, cellW - 6, cellH - 6);
    ctx.fillStyle = "#f6efe2";
    ctx.font = "bold 16px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(name, x + cellW / 2, y + cellH / 2, cellW - 20);
    uvById.set(place.id, {
      u0: x / canvas.width,
      u1: (x + cellW) / canvas.width,
      v0: 1 - (y + cellH) / canvas.height,
      v1: 1 - y / canvas.height,
    });
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  const material = new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, fog: true });
  return { texture, material, uvById };
}
