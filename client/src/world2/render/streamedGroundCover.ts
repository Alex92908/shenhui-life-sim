import { outsideReaches } from "./bridgeReaches";
import { browserFrameCallbacks } from "./worldFrameQueue";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { SliceCity, SliceGreenArea } from "../cityData";
import { polylineRibbon } from "./roads";
import { areaGeometry, groundCoverElevation } from "./streetscape";
import { coverKind, surfaceCanvas } from "./surfaceKit";
import { makeWaterSurface } from "./waterSurface";
import { buildLakeShelf, buildRiverLevee3D } from "./shoreGeometry";
import { attachTidewaterGrassShader } from "./tidewaterGrass";

/** OSM land cover for the currently resident full-detail city cell. */
export interface StreamedGroundCover {
  readonly buildMaxBatchMs: number;
  hasWaterArea(id: string): boolean;
  update(exterior: boolean, mapMode: boolean, focus?: { x: number; z: number }): void;
  dispose(): void;
}

interface GroundCoverPreparation {
  focus?: { x: number; z: number };
  warm: (mesh: THREE.Mesh, ready: () => void) => () => void;
  ready: () => void;
}

export function createStreamedGroundCover(
  scene: THREE.Scene,
  city: SliceCity,
  baseAreaIds: ReadonlySet<string>,
  baseWaterwayIds: ReadonlySet<string>,
  progressive = false,
  preparation?: GroundCoverPreparation,
  frameCallbacks = browserFrameCallbacks,
): StreamedGroundCover {
  const root = new THREE.Group();
  root.name = "world2-streamed-ground-cover";
  root.visible = !preparation;
  scene.add(root);
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Map<string, THREE.MeshStandardMaterial>();
  type SceneryCell = { x: number; z: number; areas: SliceGreenArea[]; mesh?: THREE.Mesh };
  const localScenery = new Map<string, SceneryCell>();
  let localCell = "";
  let sceneryReady = false;
  const waterAreaIds = new Set<string>();
  let sceneryRaf = 0;
  let sceneryQueue: SceneryCell[] = [];
  const pendingMaterials = new Set<{ cancel?: () => void }>();
  let built = false;
  let published = false;
  const finish = () => {
    if (built && !published && !sceneryQueue.length && pendingMaterials.size === 0) {
      published = true;
      preparation?.ready();
    }
  };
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
    const key = pitch ? "pitch" : kind === "garden_seating" ? "terracotta" : surfaceKey ?? (kind === "beach" ? "beach" : /sand|bare_rock|scree/i.test(kind) ? "sand" : /wetland|mud/i.test(kind) ? "marsh" : /flowerbed|flower/i.test(kind) ? "flowerbed" : /scrub|shrub|heath|street_planting/i.test(kind) ? "scrub" : /wood|forest|nature_reserve/i.test(kind) ? "forest" : /garden|park|grass|meadow|orchard|allotment|common|golf_course|cemetery|recreation_ground|village_green/i.test(kind) ? "green" : kind === "residential_court" ? "paving" : kind === "parking" || kind === "pedestrian_area" ? "concrete" : "land");
    let material = materials.get(key);
    if (!material) {
      const ck = coverKind(key);
      material = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: surfaceCanvas(ck),
          roughness: 0.92,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
      if (ck === "grass" || ck === "forest") {
        attachTidewaterGrassShader(material, ck === "forest" ? "forest" : key === "scrub" || key === "marsh" ? "scrub" : "meadow");
      }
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
      const cellOrigin: [number, number] = [Math.round(cell.x / 18) * 18, Math.round(cell.z / 18) * 18];
      const geometry = cell.areas.flatMap((area) => {
        const piece = areaGeometry(area.footprint, groundCoverElevation(area), area.holes, cellOrigin);
        return piece ? [piece] : [];
      });
      if (!geometry.length) continue;
      const merged = mergeGeometries(geometry);
      for (const piece of geometry) piece.dispose();
      if (!merged) continue;
      const sample = cell.areas[0]!;
      const mesh = new THREE.Mesh(merged, materialFor(sample.kind, sample.surface));
      mesh.position.set(cellOrigin[0], 0, cellOrigin[1]);
      mesh.name = "街道铺装与绿化";
      mesh.receiveShadow = true;
      geometries.add(merged);
      cell.mesh = mesh;
      root.add(mesh);
    }
    if (sceneryQueue.length) sceneryRaf = frameCallbacks.request(buildLocalScenery);
    else finish();
  }
  function* buildSteps(): Generator<void, void, void> {
    // Batch all non-local greenAreas & banks by material to collapse ~330 draw calls into ~10!
    // Use a 18m-snapped chunk origin in Float64 so far-from-origin areas (e.g. Dapeng/Luzui at x=63km)
    // store small Float32 vertex coordinates and avoid GPU (+63000 - 63000) ground shimmer!
    const firstAreaPt = city.greenAreas?.[0]?.footprint?.[0] ?? city.roads?.[0]?.points?.[0];
    const chunkOrigin: [number, number] = firstAreaPt
      ? [Math.round(firstAreaPt[0] / 18) * 18, Math.round(firstAreaPt[1] / 18) * 18]
      : [0, 0];
    const landBuckets = new Map<THREE.Material, { water: boolean; geos: THREE.BufferGeometry[] }>();
    const bankGeos: THREE.BufferGeometry[] = [];
    const flushBucket = (
      mat: THREE.Material,
      geos: THREE.BufferGeometry[],
      name: string,
      water: boolean,
      origin?: [number, number],
    ) => {
      if (!geos.length) return;
      const merged = mergeGeometries(geos);
      for (const g of geos) g.dispose();
      if (!merged) return;
      geometries.add(merged);
      const mesh = new THREE.Mesh(merged, mat);
      if (origin) mesh.position.set(origin[0], 0, origin[1]);
      mesh.name = name;
      mesh.receiveShadow = !water;
      mesh.userData.worldWater = water;
      root.add(mesh);
      if (preparation) {
        const pending: { cancel?: () => void } = {};
        pendingMaterials.add(pending);
        pending.cancel = preparation.warm(mesh, () => {
          pendingMaterials.delete(pending);
          finish();
        });
      }
    };
    // Pre-collect ground-level motor road segments & sample points so small OSM culvert/reflecting-pool
    // water polygons and urban canals/streams (e.g. Guangzhou 赤岗涌 crossing 艺苑路) cleanly enter a
    // culvert at the road shoulder instead of bleeding across flat asphalt avenues & sidewalks!
    const motorPts: Array<[number, number]> = [];
    const motorSegs: Array<[number, number, number, number, number, number, number, number, number]> = [];
    for (const r of city.roads ?? []) {
      if ((r.layer ?? 0) !== 0 || r.bridge || r.tunnel) continue;
      if (/footway|pedestrian|path|steps|cycleway|service|track/i.test(r.kind)) continue;
      const halfW = Math.max(4.5, (r.widthM && r.widthM > 0 ? r.widthM : 10) * 0.5) + 3.4;
      const clearSq = halfW * halfW;
      const pts = r.points;
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1]!, [bx, bz] = pts[i]!;
        motorSegs.push([
          ax, az, bx, bz, clearSq,
          Math.min(ax, bx) - halfW, Math.max(ax, bx) + halfW,
          Math.min(az, bz) - halfW, Math.max(az, bz) + halfW,
        ]);
        const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 8));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          motorPts.push([ax + (bx - ax) * t, az + (bz - az) * t]);
          if (s > 0 && s % 128 === 0) yield;
        }
        yield;
      }
    }
    const isOnMotorRoad = (px: number, pz: number): boolean => {
      for (let i = 0; i < motorSegs.length; i++) {
        const s = motorSegs[i]!;
        if (px < s[5] || px > s[6] || pz < s[7] || pz > s[8]) continue;
        const dx = s[2] - s[0], dz = s[3] - s[1];
        const lenSq = dx * dx + dz * dz;
        const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((px - s[0]) * dx + (pz - s[1]) * dz) / lenSq)) : 0;
        const ex = px - (s[0] + dx * t), ez = pz - (s[1] + dz * t);
        if (ex * ex + ez * ez <= s[4]) return true;
      }
      return false;
    };
    const clipWaterwayForRoads = (points: [number, number][]): [number, number][][] => {
      if (!motorSegs.length || points.length < 2) return [points];
      const runs: [number, number][][] = [];
      let current: [number, number][] = [];
      const flush = () => {
        if (current.length >= 2) runs.push(current);
        current = [];
      };
      for (let i = 1; i < points.length; i++) {
        const [ax, az] = points[i - 1]!, [bx, bz] = points[i]!;
        const segLen = Math.hypot(bx - ax, bz - az);
        const steps = Math.max(1, Math.ceil(segLen / 2.5));
        for (let s = 0; s <= steps; s++) {
          if (i > 1 && s === 0) continue;
          const t = s / steps;
          const px = ax + (bx - ax) * t;
          const pz = az + (bz - az) * t;
          if (isOnMotorRoad(px, pz)) {
            flush();
          } else {
            current.push([px, pz]);
          }
        }
      }
      flush();
      return runs;
    };
    const smallWaterCrossesRoad = (fp: [number, number][]): boolean => {
      if (!motorPts.length || fp.length < 3) return false;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [x, z] of fp) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
      if (maxX - minX > 180 || maxZ - minZ > 180) return false;
      for (let k = 0; k < motorPts.length; k++) {
        const [px, pz] = motorPts[k]!;
        if (px < minX || px > maxX || pz < minZ || pz > maxZ) continue;
        let inside = false;
        for (let i = 0, j = fp.length - 1; i < fp.length; j = i++) {
          const xi = fp[i]![0], zi = fp[i]![1];
          const xj = fp[j]![0], zj = fp[j]![1];
          if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi) inside = !inside;
        }
        if (inside) return true;
      }
      return false;
    };
    for (const area of city.greenAreas ?? []) {
      if (!baseAreaIds.has(area.id)) {
        if ((area.kind === "water" || area.kind === "aquaculture") && smallWaterCrossesRoad(area.footprint)) {
          yield;
          continue;
        }
        if (area.kind === "garden_seating" || area.kind === "street_seating" || area.kind === "street_planting") {
          const [x, z] = area.footprint[0]!;
          const cx = Math.floor(x / 96), cz = Math.floor(z / 96);
          const key = `${cx},${cz}:${area.kind}:${area.surface ?? ""}`;
          const cell = localScenery.get(key) ?? { areas: [], x: (cx + 0.5) * 96, z: (cz + 0.5) * 96 };
          cell.areas.push(area);
          localScenery.set(key, cell);
          yield;
          continue;
        }
        const geometry = areaGeometry(area.footprint, groundCoverElevation(area), area.holes, chunkOrigin);
        if (geometry) {
          const mat = materialFor(area.kind, area.surface);
          const water = area.kind === "water" || area.kind === "aquaculture";
          if (water) waterAreaIds.add(area.id);
          let bucket = landBuckets.get(mat);
          if (!bucket) {
            bucket = { water, geos: [] };
            landBuckets.set(mat, bucket);
          }
          bucket.geos.push(geometry);
          if (area.kind === "water" && area.footprint.length <= 420) {
            const shelf = buildLakeShelf(area.footprint, area.holes ?? [], groundCoverElevation(area) + 0.002);
            if (shelf) bankGeos.push(shelf);
          }
        }
      }
      yield;
    }
    for (const [mat, bucket] of landBuckets) {
      flushBucket(mat, bucket.geos, bucket.water ? "OSM 水系" : "OSM 绿地与地表", bucket.water, chunkOrigin);
      yield;
    }
    if (bankGeos.length) {
      flushBucket(materialFor("bank"), bankGeos, "湖岸浅水带", false);
    }
    sceneryReady = true;
    // Prepare the incoming near-field patches while the previous snapshot still covers the street.
    const focus = preparation?.focus;
    if (focus) {
      const dist = (cell: SceneryCell) => (cell.x-focus.x)**2 + (cell.z-focus.z)**2;
      sceneryQueue = [...localScenery.values()].filter(cell => dist(cell) < 145**2).sort((a,b) => dist(a)-dist(b));
      if (sceneryQueue.length) sceneryRaf = frameCallbacks.request(buildLocalScenery);
    }
    const riverGeos: THREE.BufferGeometry[] = [];
    const riverLevee3dGeos: THREE.BufferGeometry[] = [];
    const riverbankGrassGeos: THREE.BufferGeometry[] = [];
    const makeTexturedRibbon = (pts: [number, number][], w: number, y: number, tileM: number) => {
      const r = polylineRibbon(pts, w, y);
      if (!r.count) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(r.positions, 3));
      const uvs = new Float32Array(r.count * 2);
      const uoX = Math.round((pts[0]?.[0] ?? 0) / tileM) * tileM;
      const uoZ = Math.round((pts[0]?.[1] ?? 0) / tileM) * tileM;
      for (let vi = 0; vi < r.count; vi++) {
        uvs[vi * 2] = (r.positions[vi * 3]! - uoX) / tileM;
        uvs[vi * 2 + 1] = (r.positions[vi * 3 + 2]! - uoZ) / tileM;
      }
      g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
      g.computeVertexNormals();
      return g;
    };
    for (const waterway of city.waterways ?? []) {
      if (!baseWaterwayIds.has(waterway.id)) {
        // Skip urban drainage culverts/ditches — in OSM these frequently run underground beneath avenues
        // and otherwise render as blue water strips cutting across city streets & sidewalks!
        if (waterway.kind === "drain" || waterway.kind === "ditch") {
          yield;
          continue;
        }
        const width = Math.min(80, waterway.widthM && waterway.widthM > 0 ? waterway.widthM : fallbackWidth[waterway.kind] ?? 3);
        // Clip urban canals/streams (<24m wide) at ground motor-road shoulders so they pass cleanly
        // through underground culverts instead of painting blue water across asphalt avenues & sidewalks.
        const runs = outsideReaches.get(waterway.id) ?? [waterway.points];
        const spans = width < 24 ? runs.flatMap(clipWaterwayForRoads) : runs;
        for (const span of spans) {
          const ribbon = polylineRibbon(span, width, 0.014);
          if (ribbon.count) {
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute("position", new THREE.BufferAttribute(ribbon.positions, 3));
            geometry.computeVertexNormals();
            riverGeos.push(geometry);
            // 3D stone flood-control river embankment & levee walls + outer riparian green belt
            if (width >= 2.8) {
              const levee3d = buildRiverLevee3D(span, width);
              if (levee3d) riverLevee3dGeos.push(levee3d);
              const greenBank = makeTexturedRibbon(span, width + 8.6, 0.011, 9.0);
              if (greenBank) riverbankGrassGeos.push(greenBank);
            }
          }
        }
      }
      yield;
    }
    if (riverbankGrassGeos.length) {
      flushBucket(materialFor("green"), riverbankGrassGeos, "OSM 河岸亲水绿带", false);
    }
    if (riverLevee3dGeos.length) {
      let leveeMat = materials.get("river-levee-3d");
      if (!leveeMat) {
        leveeMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: surfaceCanvas("concrete"),
          vertexColors: true,
          roughness: 0.80,
          metalness: 0.04,
          side: THREE.DoubleSide,
        });
        materials.set("river-levee-3d", leveeMat);
      }
      flushBucket(leveeMat, riverLevee3dGeos, "OSM 3D 河堤与石砌驳岸", false);
    }
    if (riverGeos.length) {
      flushBucket(materialFor("river"), riverGeos, "OSM 河道水系", true);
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
    if (!result.done) buildRaf = frameCallbacks.request(buildNext);
    else {
      built = true;
      finish();
    }
  };
  if (progressive && typeof requestAnimationFrame === "function") buildRaf = frameCallbacks.request(buildNext);
  else {
    let result = work.next();
    while (!result.done) result = work.next();
    built = true;
    finish();
  }
  return {
    get buildMaxBatchMs() { return buildMaxBatchMs; },
    hasWaterArea(id) { return root.visible && sceneryReady && waterAreaIds.has(id); },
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
        if (distance(cell) > (cell.mesh ? 245 : 205) ** 2) {
          if (!cell.mesh) continue;
          cell.mesh.removeFromParent();
          geometries.delete(cell.mesh.geometry);
          cell.mesh.geometry.dispose();
          cell.mesh = undefined;
        } else if (!cell.mesh) sceneryQueue.push(cell);
      }
      sceneryQueue.sort((a, b) => distance(a) - distance(b));
      if (sceneryRaf) frameCallbacks.cancel(sceneryRaf);
      sceneryRaf = sceneryQueue.length ? frameCallbacks.request(buildLocalScenery) : 0;
    },
    dispose() {
      if (buildRaf) frameCallbacks.cancel(buildRaf);
      if (sceneryRaf) frameCallbacks.cancel(sceneryRaf);
      for (const pending of pendingMaterials) pending.cancel?.();
      pendingMaterials.clear();
      scene.remove(root);
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials.values()) material.dispose();
    },
  };
}
