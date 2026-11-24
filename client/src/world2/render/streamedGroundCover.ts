import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { SliceCity, SliceGreenArea } from "../cityData";
import { polylineRibbon } from "./roads";
import { areaGeometry, groundCoverElevation, landCoverTexture } from "./streetscape";
import { makeWaterSurface } from "./waterSurface";
import { buildLakeShelf } from "./shoreGeometry";

/** OSM land cover for the currently resident full-detail city cell. */
export interface StreamedGroundCover {
  readonly buildMaxBatchMs: number;
  update(exterior: boolean, mapMode: boolean, focus?: { x: number; z: number }): void;
  dispose(): void;
}

export function createStreamedGroundCover(
  scene: THREE.Scene,
  city: SliceCity,
  baseAreaIds: ReadonlySet<string>,
  baseWaterwayIds: ReadonlySet<string>,
  progressive = false,
): StreamedGroundCover {
  const root = new THREE.Group();
  root.name = "world2-streamed-ground-cover";
  scene.add(root);
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Map<string, THREE.MeshStandardMaterial>();
  type SceneryCell = { x: number; z: number; areas: SliceGreenArea[]; mesh?: THREE.Mesh };
  const localScenery = new Map<string, SceneryCell>();
  let localCell = "";
  let sceneryReady = false;
  let sceneryRaf = 0;
  let sceneryQueue: SceneryCell[] = [];
  const landAlbedo = landCoverTexture();
  const materialFor = (kind: string, surface?: string | null) => {
    if (kind === "water" || kind === "aquaculture" || kind === "river" || kind === "bank") {
      let material = materials.get(kind);
      if (!material) {
        material = makeWaterSurface(kind === "river" || kind === "bank" ? kind : "lake");
        if (kind === "bank") {
          material.transparent = true;
          material.opacity = 0.60;
          material.depthWrite = false;
        }
        materials.set(kind, material);
      }
      return material;
    }
    const pitch = kind === "pitch";
    const surfaceKind = surface?.toLowerCase().replaceAll(" ", "_");
    const surfaceKey = surfaceKind && ({ asphalt: "asphalt", paved: "paved", concrete: "concrete", "concrete:plates": "concrete", paving_stones: "paving", sett: "paving", cobblestone: "paving", gravel: "gravel", fine_gravel: "gravel", compacted: "gravel", ground: "soil", dirt: "soil", earth: "soil", sand: "sand", wood: "wood", grass: "green" } as Record<string, string>)[surfaceKind];
    const key = pitch ? "pitch" : kind === "garden_seating" ? "terracotta" : surfaceKey ?? (kind === "beach" ? "beach" : /sand|bare_rock|scree/i.test(kind) ? "sand" : /wetland|mud/i.test(kind) ? "marsh" : /flowerbed|flower/i.test(kind) ? "flowerbed" : /scrub|shrub|heath/i.test(kind) ? "scrub" : /wood|forest|nature_reserve/i.test(kind) ? "forest" : /garden|park|grass|meadow|orchard|allotment|common|golf_course|cemetery|recreation_ground|village_green/i.test(kind) ? "green" : kind === "residential_court" ? "paving" : kind === "parking" || kind === "pedestrian_area" ? "concrete" : "land");
    let material = materials.get(key);
    if (!material) {
      material = new THREE.MeshStandardMaterial({
          // Muted, realistic land-cover colours avoid turning a large OSM
          // polygon into a saturated green or yellow sheet at street height.
          color: key === "beach" || key === "sand" ? 0xd0b68c : key === "marsh" ? 0x788170 : key === "pitch" ? 0x64745f : key === "asphalt" ? 0x505257 : key === "paved" ? 0x89877f : key === "concrete" ? 0xb6aea0 : key === "paving" ? 0xbdb1a1 : key === "terracotta" ? 0xab8b77 : key === "gravel" ? 0x89857b : key === "soil" ? 0x817b6c : key === "wood" ? 0x766f61 : key === "flowerbed" ? 0x777f68 : key === "scrub" ? 0x748464 : key === "forest" ? 0x627b58 : key === "green" ? 0x788d67 : 0x8a8c83,
          map: landAlbedo,
          roughness: 1,
          side: THREE.DoubleSide,
        });
      materials.set(key, material);
    }
    return material;
  };

  const fallbackWidth: Record<string, number> = {
    river: 8, tidal_channel: 8, canal: 6, stream: 3, drain: 1.5, ditch: 1.5,
  };
  function buildLocalScenery() {
    sceneryRaf = 0;
    const started = performance.now();
    while (sceneryQueue.length && performance.now() - started < 2.3) {
      const cell = sceneryQueue.shift()!;
      const geometry = cell.areas.flatMap((area) => {
        const piece = areaGeometry(area.footprint, groundCoverElevation(area), area.holes);
        return piece ? [piece] : [];
      });
      if (!geometry.length) continue;
      const merged = mergeGeometries(geometry);
      for (const piece of geometry) piece.dispose();
      if (!merged) continue;
      const sample = cell.areas[0]!;
      const mesh = new THREE.Mesh(merged, materialFor(sample.kind, sample.surface));
      mesh.name = "街道铺装与绿化";
      mesh.receiveShadow = true;
      geometries.add(merged);
      cell.mesh = mesh;
      root.add(mesh);
    }
    if (sceneryQueue.length) sceneryRaf = requestAnimationFrame(buildLocalScenery);
  }
  function* buildSteps(): Generator<void, void, void> {
    for (const area of city.greenAreas ?? []) {
      if (!baseAreaIds.has(area.id)) {
        if (area.kind === "garden_seating" || area.kind === "street_seating" || area.kind === "street_planting") {
          const [x, z] = area.footprint[0]!;
          const cx = Math.floor(x / 96), cz = Math.floor(z / 96);
          const key = `${cx},${cz}:${area.kind}`;
          const cell = localScenery.get(key) ?? { areas: [], x: (cx + 0.5) * 96, z: (cz + 0.5) * 96 };
          cell.areas.push(area);
          localScenery.set(key, cell);
          yield;
          continue;
        }
        const geometry = areaGeometry(area.footprint, groundCoverElevation(area), area.holes);
        if (geometry) {
          geometries.add(geometry);
          const mesh = new THREE.Mesh(geometry, materialFor(area.kind, area.surface));
          mesh.name = area.name ?? `OSM ${area.kind}`;
          const water = area.kind === "water" || area.kind === "aquaculture";
          mesh.receiveShadow = !water;
          mesh.userData.worldWater = water;
          root.add(mesh);
          if (area.kind === "water" && area.footprint.length <= 420) {
            const shelf = buildLakeShelf(area.footprint, area.holes ?? [], groundCoverElevation(area) + 0.004);
            if (shelf) {
              geometries.add(shelf);
              const banks = new THREE.Mesh(shelf, materialFor("bank"));
              banks.name = "湖岸浅水带";
              root.add(banks);
            }
          }
        }
      }
      yield;
    }
    sceneryReady = true;
    for (const waterway of city.waterways ?? []) {
      if (!baseWaterwayIds.has(waterway.id)) {
        const width = Math.min(80, waterway.widthM && waterway.widthM > 0 ? waterway.widthM : fallbackWidth[waterway.kind] ?? 3);
        const ribbon = polylineRibbon(waterway.points, width, 0.024);
        if (ribbon.count) {
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute("position", new THREE.BufferAttribute(ribbon.positions, 3));
          geometry.computeVertexNormals();
          geometries.add(geometry);
          const mesh = new THREE.Mesh(geometry, materialFor("river"));
          mesh.name = waterway.name ?? `OSM ${waterway.kind}`;
          mesh.receiveShadow = false;
          mesh.userData.worldWater = true;
          root.add(mesh);
        }
      }
      yield;
    }
  }
  const work = buildSteps();
  let buildRaf = 0;
  let buildMaxBatchMs = 0;
  const buildNext = () => {
    buildRaf = 0;
    const started = performance.now();
    let result = work.next();
    while (!result.done && performance.now() - started < 2.5) result = work.next();
    buildMaxBatchMs = Math.max(buildMaxBatchMs, performance.now() - started);
    if (!result.done) buildRaf = requestAnimationFrame(buildNext);
  };
  if (progressive && typeof requestAnimationFrame === "function") buildRaf = requestAnimationFrame(buildNext);
  else {
    let result = work.next();
    while (!result.done) result = work.next();
  }
  return {
    get buildMaxBatchMs() { return buildMaxBatchMs; },
    update(exterior, mapMode, focus) {
      root.visible = exterior && !mapMode;
      if (!root.visible || !focus || !sceneryReady) return;
      const x = Math.floor(focus.x / 48), z = Math.floor(focus.z / 48);
      const key = `${x},${z}`;
      if (key === localCell) return;
      localCell = key;
      const distance = (cell: SceneryCell) => (cell.x - (x + 0.5) * 48) ** 2 + (cell.z - (z + 0.5) * 48) ** 2;
      sceneryQueue = [];
      for (const cell of localScenery.values()) {
        if (distance(cell) > 290 ** 2) {
          if (!cell.mesh) continue;
          cell.mesh.removeFromParent();
          geometries.delete(cell.mesh.geometry);
          cell.mesh.geometry.dispose();
          cell.mesh = undefined;
        } else if (!cell.mesh) sceneryQueue.push(cell);
      }
      sceneryQueue.sort((a, b) => distance(a) - distance(b));
      if (sceneryRaf) cancelAnimationFrame(sceneryRaf);
      sceneryRaf = sceneryQueue.length ? requestAnimationFrame(buildLocalScenery) : 0;
    },
    dispose() {
      if (buildRaf) cancelAnimationFrame(buildRaf);
      if (sceneryRaf) cancelAnimationFrame(sceneryRaf);
      scene.remove(root);
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials.values()) {
        if (material.map && material.map !== landAlbedo) material.map.dispose();
        material.dispose();
      }
      landAlbedo.dispose();
    },
  };
}
