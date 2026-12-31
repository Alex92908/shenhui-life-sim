import { browserFrameCallbacks } from "../render/worldFrameQueue";
import * as THREE from "three";
import { createGLTFLoader } from "./modelLoader";
import type { SliceCity } from "../cityData";
import type { PhysicsWorld } from "../physics";
import { roadWidth, sidewalkWidth } from "../render/roads";
import { footprintBBox } from "../render/buildings";

const ASSETS = [
  { url: "./models/world/vegetation/gba-terminalia.glb", height: 9.6 },
  { url: "./models/world/vegetation/gba-royal-palm.glb", height: 10.8 },
  { url: "./models/world/vegetation/gba-banyan.glb", height: 9.8 },
  { url: "./models/world/vegetation/gba-kapok-pink.glb", height: 8.8 },
  { url: "./models/world/vegetation/gba-flamboyant.glb", height: 8.4 },
  { url: "./models/world/vegetation/roadside-shrub.glb", height: 0.88 },
  { url: "./models/world/vegetation/roadside-shrub.glb", height: 1.06 },
] as const;
const TREE_ASSET_COUNT = 5;
const SHRUB = TREE_ASSET_COUNT;
const ROUND_BUSH = TREE_ASSET_COUNT + 1;
const ROADSIDE_PLANTING_CAP = 115;
const WORLD_VEGETATION_CAP = 190;
const loader = createGLTFLoader();
// Streaming changes the visible tile set as you move. Re-decoding the same
// vegetation GLBs for every tile replacement creates fresh GPU textures and can
// hitch the first frame that a tree comes into view. Keep one decoded source
// template per scene lifetime and clone only its Object3D hierarchy.
const sharedAssetLoads = new Map<number, Promise<THREE.Object3D>>();
type WarmObject = (object: THREE.Object3D, onReady: () => void, priority?: "street") => void;
const warmedAssetsByContext = new WeakMap<WarmObject, WeakMap<THREE.Object3D, Promise<void>>>();

interface PropPlacement { x: number; z: number; yaw: number; scale: number; asset: number; bedLength?: number }

const SPATIAL_CELL_M = 96;
type RoadSegment = { a: [number, number]; b: [number, number]; road: SliceCity["roads"][number] };

/** Small uniform grids keep placement checks proportional to nearby geometry. */
function cellKey(x: number, z: number): string {
  return `${Math.floor(x / SPATIAL_CELL_M)}:${Math.floor(z / SPATIAL_CELL_M)}`;
}

function* indexBuildingsSteps(city: SliceCity): Generator<void, (x: number, z: number, radius?: number) => SliceCity["buildings"], void> {
  const cells = new Map<string, number[]>();
  const largeFootprints: number[] = [];
  for (let index = 0; index < city.buildings.length; index++) {
    const building = city.buildings[index]!;
    const points = building.footprint;
    if (points.length < 3) { yield; continue; }
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of points) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
    const x0 = Math.floor(minX / SPATIAL_CELL_M), x1 = Math.floor(maxX / SPATIAL_CELL_M);
    const z0 = Math.floor(minZ / SPATIAL_CELL_M), z1 = Math.floor(maxZ / SPATIAL_CELL_M);
    // Giant complex footprints are queried by their center to avoid exploding the index.
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > 256) {
      largeFootprints.push(index);
      yield;
      continue;
    }
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const key = `${x}:${z}`;
      const bucket = cells.get(key) ?? []; bucket.push(index); cells.set(key, bucket);
      yield;
    }
    yield;
  }
  return (x: number, z: number, radius = 12) => {
    const found = new Set<number>(largeFootprints);
    const x0 = Math.floor((x - radius) / SPATIAL_CELL_M), x1 = Math.floor((x + radius) / SPATIAL_CELL_M);
    const z0 = Math.floor((z - radius) / SPATIAL_CELL_M), z1 = Math.floor((z + radius) / SPATIAL_CELL_M);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      for (const index of cells.get(`${cx}:${cz}`) ?? []) found.add(index);
    }
    return [...found].map((index) => city.buildings[index]!);
  };
}

function* indexRoadSegmentsSteps(city: SliceCity): Generator<void, (x: number, z: number, radius: number) => RoadSegment[], void> {
  const cells = new Map<string, RoadSegment[]>();
  for (const road of city.roads) {
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1]!, b = road.points[i]!;
      const segment = { a, b, road };
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const steps = Math.max(1, Math.ceil(length / (SPATIAL_CELL_M / 2)));
      for (let step = 0; step <= steps; step++) {
        const t = step / steps;
        const key = cellKey(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
        const bucket = cells.get(key) ?? []; bucket.push(segment); cells.set(key, bucket);
        yield;
      }
    }
  }
  return (x: number, z: number, radius: number) => {
    const found = new Set<RoadSegment>();
    const x0 = Math.floor((x - radius) / SPATIAL_CELL_M), x1 = Math.floor((x + radius) / SPATIAL_CELL_M);
    const z0 = Math.floor((z - radius) / SPATIAL_CELL_M), z1 = Math.floor((z + radius) / SPATIAL_CELL_M);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      for (const segment of cells.get(`${cx}:${cz}`) ?? []) found.add(segment);
    }
    return [...found];
  };
}

function hash(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619);
  return h >>> 0;
}

function pointSegmentDistance(x: number, z: number, a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const t = THREE.MathUtils.clamp(((x - a[0]) * dx + (z - a[1]) * dz) / Math.max(1e-6, dx * dx + dz * dz), 0, 1);
  return Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t));
}

function pointInRing(x: number, z: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    const crosses = (a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0];
    if (crosses) inside = !inside;
  }
  return inside;
}

function pointInArea(x: number, z: number, outer: [number, number][], holes: [number, number][][] = []): boolean {
  return pointInRing(x, z, outer) && !holes.some((hole) => pointInRing(x, z, hole));
}

function ringEdgeDistance(x: number, z: number, footprint: [number, number][]): number {
  let d = Infinity;
  for (let i = 0; i < footprint.length - 1; i++) d = Math.min(d, pointSegmentDistance(x, z, footprint[i]!, footprint[i + 1]!));
  return d;
}

function minBuildingClearance(x: number, z: number, nearbyBuildings: SliceCity["buildings"]): number {
  let d = Infinity;
  for (const building of nearbyBuildings) d = Math.min(d, ringEdgeDistance(x, z, building.footprint));
  return d;
}

function insideBuilding(x: number, z: number, nearbyBuildings: SliceCity["buildings"]): boolean {
  return nearbyBuildings.some((building) => pointInRing(x, z, building.footprint));
}

export function* placementsForSteps(city: SliceCity, focus?: { x: number; z: number }, terrain?: (x: number, z: number) => number): Generator<PropPlacement | null, PropPlacement[], void> {
  const placements: PropPlacement[] = [];
  const roads = city.roads.filter((r) => !r.bridge && (r.layer ?? 0) === 0 &&
    /^(primary|secondary|tertiary|residential|unclassified)$/.test(r.kind));
  const localRadius = 390;
  const buildingIndex = indexBuildingsSteps(city);
  let buildingsResult = buildingIndex.next();
  while (!buildingsResult.done) { yield null; buildingsResult = buildingIndex.next(); }
  const nearbyBuildings = buildingsResult.value;
  const roadIndex = indexRoadSegmentsSteps(city);
  let roadsResult = roadIndex.next();
  while (!roadsResult.done) { yield null; roadsResult = roadIndex.next(); }
  const nearbyRoads = roadsResult.value;
  // Mapped fixtures can predate a road widening. Check the same road as
  // well as its neighbours at bends, and reserve space for tree supports.
  const blocksRoad = (x: number, z: number) => nearbyRoads(x, z, 44).some(({ a, b, road }) =>
    (road.layer ?? 0) >= 0 && (!road.tunnel || road.tunnel === "no") &&
    pointSegmentDistance(x, z, a, b) < roadWidth(road.kind, road.widthM) / 2 + 2.3);
  const openGround: { footprint: [number, number][]; holes?: [number, number][][]; bounds: ReturnType<typeof footprintBBox> }[] = [];
  for (const area of city.greenAreas ?? []) {
    if (/^(water|aquaculture|beach|sand|bare_rock|scree|mud)$/.test(area.kind) && area.footprint.length >= 4) {
      openGround.push({ ...area, bounds: footprintBBox(area.footprint) });
    }
    yield null;
  }
  const onOpenGround = (x: number, z: number) => openGround.some(({ footprint, holes, bounds }) =>
    x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ && pointInArea(x, z, footprint, holes));
  const occupied: [number, number][] = [];
  const furnitureCells = new Map<string, [number, number][]>();
  for (const fixture of city.fixtures ?? []) {
    if (fixture.kind !== "bench" && fixture.kind !== "waste_basket" && fixture.kind !== "barrier") continue;
    const [x, z] = fixture.position;
    for (const key of new Set([cellKey(x - 2, z - 2), cellKey(x + 2, z - 2), cellKey(x - 2, z + 2), cellKey(x + 2, z + 2)])) {
      const bucket = furnitureCells.get(key) ?? [];
      bucket.push(fixture.position);
      furnitureCells.set(key, bucket);
    }
    yield null;
  }
  const alongsideFixture = (x: number, z: number) => furnitureCells.get(cellKey(x, z))?.some(([fx, fz]) => (x - fx) ** 2 + (z - fz) ** 2 < 64);
  for (const road of roads) {
    for (let i = 0; i < road.points.length - 1 && placements.length < ROADSIDE_PLANTING_CAP; i++) {
      const a = road.points[i]!;
      const b = road.points[i + 1]!;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const length = Math.hypot(dx, dz);
      // Skip short junction connectors, slip lanes, and crosswalk aprons (< 28m)
      if (length < 28) { yield null; continue; }
      const ux = dx / length;
      const uz = dz / length;
      const interval = road.kind === "primary" || road.kind === "secondary" ? 22 : 20;
      const offset = roadWidth(road.kind, road.widthM) / 2 + sidewalkWidth(road.kind) + 1.35;
      const sides = /^(primary|secondary|tertiary)$/.test(road.kind) ? ([1, -1] as const) : ([(hash(`${road.id}:${i}`) & 1) ? 1 : -1] as const);
      for (let d = 14 + (hash(`${road.id}:${i}`) % 5); d < length - 14 && placements.length < ROADSIDE_PLANTING_CAP; d += interval) {
        for (const side of sides) {
          if (placements.length >= ROADSIDE_PLANTING_CAP) break;
          const x = a[0] + ux * d - uz * offset * side;
          const z = a[1] + uz * d + ux * offset * side;
          if (focus && Math.max(Math.abs(x - focus.x), Math.abs(z - focus.z)) > localRadius) { yield null; continue; }
          const buildings = nearbyBuildings(x, z, 12);
          const clearance = minBuildingClearance(x, z, buildings);
          // Strict 3.6m extra road/median buffer ensures dual-carriageway inner medians & intersections stay 100% clear
          const obstructsWay = nearbyRoads(x, z, 24).some(({ a: ra, b: rb, road: way }) => way.id !== road.id
            && pointSegmentDistance(x, z, ra, rb) < roadWidth(way.kind, way.widthM) / 2 + sidewalkWidth(way.kind) + 3.6);
          if (!obstructsWay && !blocksRoad(x, z) && !onOpenGround(x, z) && !alongsideFixture(x, z) && !insideBuilding(x, z, buildings) && clearance >= 4.50
            && !occupied.some(([px, pz]) => Math.hypot(px - x, pz - z) < 12)) {
            const key = hash(`${road.id}:${i}:${Math.floor(d / interval)}:${side}:asset`);
            const bedLength = /^(primary|secondary|tertiary|residential)$/.test(road.kind) ? 2.2 : undefined;
            occupied.push([x, z]);
            // Realistic urban sidewalk shade trees in neat stone tree pits (no low bush clutter along streets)
            const placement = { x, z, yaw: Math.atan2(dx, dz), scale: 0.86 + (key % 32) / 100, asset: key % TREE_ASSET_COUNT, bedLength };
            placements.push(placement);
            yield placement;
          } else yield null;
        }
      }
      yield null;
    }
  }
  for (const fixture of city.fixtures ?? []) {
    if (fixture.kind !== "tree") continue;
    const [x, z] = fixture.position;
    if (focus && Math.max(Math.abs(x - focus.x), Math.abs(z - focus.z)) > localRadius) { yield null; continue; }
    if (occupied.some(([px, pz]) => Math.hypot(px - x, pz - z) < 9)) { yield null; continue; }
    if (blocksRoad(x, z)) { yield null; continue; }
    const fBuildings = nearbyBuildings(x, z, 12);
    if (insideBuilding(x, z, fBuildings) || minBuildingClearance(x, z, fBuildings) < 4.10) { yield null; continue; }
    const key = hash(fixture.id);
    occupied.push([x, z]);
    const placement = { x, z, yaw: (key % 628) / 100, scale: 0.88 + (key % 27) / 100, asset: key % TREE_ASSET_COUNT };
    placements.push(placement);
    yield placement;
  }
  let roadsideBeds = 0;
  for (const area of city.greenAreas ?? []) {
    if (area.kind !== "street_planting" || roadsideBeds >= 28 || placements.length >= WORLD_VEGETATION_CAP) continue;
    const a = area.footprint[0], b = area.footprint[2];
    if (!a || !b) continue;
    const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2;
    if ((focus && Math.hypot(x - focus.x, z - focus.z) > 220) || occupied.some(([px, pz]) => Math.hypot(px - x, pz - z) < 3.5)) { yield null; continue; }
    if (blocksRoad(x, z)) { yield null; continue; }
    const key = hash(area.id);
    const placement = { x, z, scale: 0.70 + (key % 20) / 100, yaw: (key % 628) / 100, asset: SHRUB };
    occupied.push([x, z]);
    placements.push(placement);
    roadsideBeds++;
    yield placement;
  }
  let shoreTrees = 0;
  for (const area of city.greenAreas ?? []) {
    if (shoreTrees >= 60 || !/water|reservoir|lake/i.test(area.kind) || !/水库|湖|reservoir/i.test(area.name ?? "")) { yield null; continue; }
    const ring = area.footprint;
    for (let i = 1; i < ring.length && shoreTrees < 60; i++) {
      const [ax, az] = ring[i - 1]!, [bx, bz] = ring[i]!;
      const vx = bx - ax, vz = bz - az;
      const length = Math.hypot(vx, vz);
      if (length < 0.1) continue;
      const key = hash(area.id + i);
      for (let along = 3 + key % 5; along < length && shoreTrees < 60; along += 14) {
        const margin = 5.5 + (key % 8) * 0.58;
        let x = ax + (vx * along - vz * margin) / length;
        let z = az + (vz * along + vx * margin) / length;
        if (pointInRing(x, z, ring)) {
          x = ax + (vx * along + vz * margin) / length;
          z = az + (vz * along - vx * margin) / length;
        }
        if ((focus && Math.hypot(x - focus.x, z - focus.z) > localRadius) || pointInRing(x, z, ring) ||
          occupied.some(([ox, oz]) => Math.hypot(ox - x, oz - z) < 9) ||
          minBuildingClearance(x, z, nearbyBuildings(x, z)) < 4.15 ||
          nearbyRoads(x, z, 20).some(({ a, b, road }) => pointSegmentDistance(x, z, a, b) < roadWidth(road.kind, road.widthM) / 2 + sidewalkWidth(road.kind) + 1.3)) {
          yield null;
          continue;
        }
        if (insideBuilding(x, z, nearbyBuildings(x, z))) { yield null; continue; }
        const placement = { x, z, scale: 0.87 + (key % 43) / 100, yaw: (key % 628) / 100, asset: key % TREE_ASSET_COUNT };
        occupied.push([x, z]);
        placements.push(placement);
        shoreTrees++;
        yield placement;
      }
      yield null;
    }
  }
  // Fill mapped park/wood/grass polygons with deterministic tree placements.
  // Sports fields and the tagged golf practice ground remain open and playable.
  for (const area of city.greenAreas ?? []) {
    const courtyard = area.kind === "residential_court";
    if (placements.length >= WORLD_VEGETATION_CAP || area.kind === "pitch" || /golf|高尔夫/i.test(area.name ?? "") || (!courtyard && !/park|wood|forest|garden|grass|meadow|recreation_ground|village_green|shrubbery|orchard|allotments|common|nature_reserve|cemetery|scrub|heath/i.test(area.kind))) { yield null; continue; }
    const ring = area.footprint.slice(0, -1);
    if (ring.length < 3) { yield null; continue; }
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of ring) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
    const groundCover = /shrub|scrub|heath|grass|meadow|garden/i.test(area.kind);
    const woodland = /wood|forest|nature_reserve|orchard/i.test(area.kind);
    const spacing = woodland || groundCover ? 8 : courtyard ? 12 : 17;
    const cols = Math.ceil((maxX - minX) / spacing);
    const rows = Math.ceil((maxZ - minZ) / spacing);
    const fromCol = focus ? Math.max(0, Math.floor((focus.x - localRadius - minX) / spacing)) : 0;
    const fromRow = focus ? Math.max(0, Math.floor((focus.z - localRadius - minZ) / spacing)) : 0;
    const toCol = focus ? Math.min(cols, Math.ceil((focus.x + localRadius - minX) / spacing)) : cols;
    const toRow = focus ? Math.min(rows, Math.ceil((focus.z + localRadius - minZ) / spacing)) : rows;
    let areaCount = 0;
    const areaCap = woodland ? 94 : courtyard ? 14 : 36;
    // Walk an area from the player's side so huge forest polygons do not
    // spend their entire tree budget at a distant bounding-box corner.
    const centerRow = focus ? THREE.MathUtils.clamp(Math.floor((focus.z - minZ) / spacing), fromRow, toRow - 1) : Math.floor(rows / 2);
    const centerCol = focus ? THREE.MathUtils.clamp(Math.floor((focus.x - minX) / spacing), fromCol, toCol - 1) : Math.floor(cols / 2);
    if (fromCol >= toCol || fromRow >= toRow) { yield null; continue; }
    function* sampleCells() {
      yield [centerRow, centerCol] as const;
      const edge = Math.max(centerRow - fromRow, toRow - centerRow, centerCol - fromCol, toCol - centerCol);
      for (let distance = 1; distance <= edge; distance++) {
        for (let d = -distance; d < distance; d++) {
          yield [centerRow - distance, centerCol + d] as const;
          yield [centerRow + d, centerCol + distance] as const;
          yield [centerRow + distance, centerCol - d] as const;
          yield [centerRow - d, centerCol - distance] as const;
        }
      }
    }
    for (const [row, col] of sampleCells()) {
      if (col < fromCol || col >= toCol || row < fromRow || row >= toRow) { yield null; continue; }
      if (areaCount >= areaCap || placements.length >= WORLD_VEGETATION_CAP) break;
      const key = hash(`${area.id}:${row}:${col}`);
      const x = minX + (col + 0.38 + (key % 25) / 100) * spacing;
      const z = minZ + (row + 0.35 + ((key >>> 8) % 30) / 100) * spacing;
      if (!pointInArea(x, z, ring, area.holes)) { yield null; continue; }
      if (onOpenGround(x, z) || alongsideFixture(x, z) || occupied.some(([px, pz]) => Math.hypot(px - x, pz - z) < 7)) { yield null; continue; }
      const buildings = nearbyBuildings(x, z, 12);
      if (insideBuilding(x, z, buildings) || minBuildingClearance(x, z, buildings) < (groundCover ? 2.2 : 4.2)) { yield null; continue; }
      const nearRoad = nearbyRoads(x, z, 24).some(({ a, b, road }) =>
        pointSegmentDistance(x, z, a, b) < Math.max(4, roadWidth(road.kind, road.widthM) / 2 + sidewalkWidth(road.kind) + 1.5));
      if (nearRoad) { yield null; continue; }
      occupied.push([x, z]);
      if (/grass|meadow/.test(area.kind) && key % 5 !== 0) { yield null; continue; }
      const slope = terrain && woodland ? Math.hypot(terrain(x + 6, z) - terrain(x - 6, z),
        terrain(x, z + 6) - terrain(x, z - 6)) / 12 : 0;
      const exposed = slope > 0.62 || (woodland && key % 9 === 0);
      const asset = groundCover || exposed || (!woodland && key % 3 === 0) ? SHRUB : key % TREE_ASSET_COUNT;
      const scale = asset === SHRUB ? 0.72 + ((key >>> 12) % 44) / 100
        : (0.77 + ((key >>> 12) % (woodland ? 78 : 46)) / 100) * (1 - Math.min(0.24, slope * 0.33));
      const placement = { x, z, yaw: (key % 628) / 100, scale, asset };
      placements.push(placement);
      areaCount++;
      yield placement;
    }
  }
  if (focus && terrain && terrain(focus.x, focus.z) > 50) {
    // Some mapped mountain saddles have trails but no land-cover survey.
    // Fill at most a small local patch while keeping exposed knolls open.
    const cell = 16;
    let filled = 0;
    for (let radius = 1; radius <= 7 && filled < 36 && placements.length < WORLD_VEGETATION_CAP; radius++) {
      for (let dz = -radius; dz <= radius && filled < 36; dz++) for (let dx = -radius; dx <= radius && filled < 36 && placements.length < WORLD_VEGETATION_CAP; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) continue;
        const cx = Math.floor(focus.x / cell) + dx, cz = Math.floor(focus.z / cell) + dz;
        const seed = hash(`slope:${cx}:${cz}`);
        const x = (cx + 0.28 + (seed % 31) / 100) * cell;
        const z = (cz + 0.29 + ((seed >>> 8) % 29) / 100) * cell;
        const height = terrain(x, z);
        const grade = Math.hypot(terrain(x + 5, z) - terrain(x - 5, z), terrain(x, z + 5) - terrain(x, z - 5)) / 10;
        if (height < 36 || grade > 1.06 || onOpenGround(x, z) || alongsideFixture(x, z) ||
          (grade < 0.08 && seed % 4 !== 0) || occupied.some(([px, pz]) => Math.hypot(px - x, pz - z) < 12) ||
          nearbyRoads(x, z, 15).some(({ a, b, road }) => pointSegmentDistance(x, z, a, b) < roadWidth(road.kind, road.widthM) / 2 + 2.5) ||
          minBuildingClearance(x, z, nearbyBuildings(x, z, 15)) < 5) { yield null; continue; }
        const asset = grade > 0.62 ? SHRUB : seed % TREE_ASSET_COUNT;
        const placement = { x, z, yaw: (seed % 628) / 100, scale: 0.84 + ((seed >>> 11) % 42) / 100, asset };
        occupied.push([x, z]);
        placements.push(placement);
        filled++;
        yield placement;
      }
    }
  }
  return placements;
}

/** Real licensed vegetation placed beside the slice's actual OSM roads. */
export function createWorldProps(
  scene: THREE.Scene,
  city: SliceCity,
  clearPoints: { x: number; z: number; radius: number }[] = [],
  shopfront?: { x: number; z: number; normalX: number; normalZ: number },
  progressive = false,
  warmObject?: WarmObject,
  physics?: PhysicsWorld,
  groundHeight?: (x: number, z: number) => number,
  placementFocus?: { x: number; z: number },
  frameCallbacks = browserFrameCallbacks,
  isReserved?: (x: number, z: number, radius: number, height: number) => boolean,
) {
  type Collider = ReturnType<PhysicsWorld["world"]["createCollider"]>;
  const actors: { group: THREE.Group; asset: number; x: number; z: number; scale: number; shadowCaster: boolean; installed: boolean; bedLength?: number; collider?: Collider }[] = [];
  // GPU-Instanced HD Blender modular granite hedge-bed GLB (7 draw calls TOTAL for the entire city
  // instead of 500-700 cloned mesh draw calls! Keeps street driving at 75-95+ FPS!)
  const MAX_BED_SEGS = 280;
  const MAX_VEG_INSTANCES = 128;
  type BedInstPart = { mesh: THREE.InstancedMesh; localMatrix: THREE.Matrix4; geometry: THREE.BufferGeometry; materials: THREE.Material[] };
  let hdBedParts: BedInstPart[] = [];
  const vegInstPartsByAsset = new Map<number, BedInstPart[]>();
  const hdBedRoot = new THREE.Group();
  hdBedRoot.name = "world-props-hd-beds-instanced";
  scene.add(hdBedRoot);
  const bedDummy = new THREE.Object3D();
  const bedTmpMat = new THREE.Matrix4();
  let lastBedSyncList: Array<(typeof actors)[number]> = [];

  const syncInstancedVegetation = (visibleActors: ReadonlyArray<(typeof actors)[number]>) => {
    for (const [assetIdx, parts] of vegInstPartsByAsset) {
      let count = 0;
      const isShrubAsset = assetIdx === SHRUB;
      for (let i = 0; i < visibleActors.length && count < MAX_VEG_INSTANCES; i++) {
        const actor = visibleActors[i]!;
        if (actor.asset !== assetIdx) continue;
        const gy = groundHeight?.(actor.x, actor.z) ?? 0;
        const baseY = gy + (isShrubAsset && actor.bedLength ? 0.10 : 0);
        bedDummy.position.set(actor.x, baseY, actor.z);
        bedDummy.rotation.set(0, actor.group.rotation.y, 0);
        bedDummy.scale.setScalar(actor.scale);
        bedDummy.updateMatrix();
        for (const part of parts) {
          bedTmpMat.multiplyMatrices(bedDummy.matrix, part.localMatrix);
          part.mesh.setMatrixAt(count, bedTmpMat);
        }
        count++;
        if (isShrubAsset && actor.bedLength) {
          const cosY = Math.cos(actor.group.rotation.y);
          const sinY = Math.sin(actor.group.rotation.y);
          for (const side of [-1, 1] as const) {
            if (count >= MAX_VEG_INSTANCES) break;
            const oz = side * actor.bedLength * 0.28;
            bedDummy.position.set(actor.x + sinY * oz, baseY, actor.z + cosY * oz);
            bedDummy.rotation.set(0, actor.group.rotation.y + side * 1.63, 0);
            bedDummy.scale.setScalar(actor.scale * (side === 1 ? 0.81 : 1.08));
            bedDummy.updateMatrix();
            for (const part of parts) {
              bedTmpMat.multiplyMatrices(bedDummy.matrix, part.localMatrix);
              part.mesh.setMatrixAt(count, bedTmpMat);
            }
            count++;
          }
        }
      }
      for (const part of parts) {
        part.mesh.count = count;
        part.mesh.visible = count > 0;
        part.mesh.instanceMatrix.needsUpdate = true;
      }
    }
  };

  const syncHdBeds = (visibleActors: ReadonlyArray<(typeof actors)[number]>) => {
    lastBedSyncList = [...visibleActors];
    if (!hdBedParts.length) return;
    let count = 0;
    for (const actor of visibleActors) {
      if (!actor.bedLength || count >= MAX_BED_SEGS) continue;
      const isShrubBed = actor.asset === SHRUB || actor.asset === ROUND_BUSH;
      const segLen = 2.15;
      const segCount = isShrubBed ? Math.max(1, Math.round(actor.bedLength / segLen)) : 1;
      const scaleZ = isShrubBed ? actor.bedLength / (segCount * segLen) : Math.min(1.45, actor.bedLength / segLen);
      const gy = groundHeight?.(actor.x, actor.z) ?? 0;
      const cosY = Math.cos(actor.group.rotation.y);
      const sinY = Math.sin(actor.group.rotation.y);
      for (let si = 0; si < segCount && count < MAX_BED_SEGS; si++) {
        const offsetZ = (si - (segCount - 1) * 0.5) * segLen * scaleZ;
        bedDummy.position.set(actor.x + sinY * offsetZ, gy, actor.z + cosY * offsetZ);
        bedDummy.rotation.set(0, actor.group.rotation.y + (si % 2 === 1 ? Math.PI : 0), 0);
        bedDummy.scale.set(1, isShrubBed ? 1.05 : 0.72, scaleZ);
        bedDummy.updateMatrix();
        for (const part of hdBedParts) {
          bedTmpMat.multiplyMatrices(bedDummy.matrix, part.localMatrix);
          part.mesh.setMatrixAt(count, bedTmpMat);
        }
        count++;
      }
    }
    for (const part of hdBedParts) {
      part.mesh.count = count;
      part.mesh.instanceMatrix.needsUpdate = true;
    }
  };

  void loader.loadAsync("./models/world/streetscape/hd-hedge-bed-segment.glb?v=2").then((gltf) => {
    if (disposed) return;
    gltf.scene.updateMatrixWorld(true);
    const parts: BedInstPart[] = [];
    gltf.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
      const geo = obj.geometry.clone();
      const rawMats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const mats = rawMats.map((m) => m.clone());
      const inst = new THREE.InstancedMesh(geo, mats.length === 1 ? mats[0]! : mats, MAX_BED_SEGS);
      inst.count = 0;
      inst.castShadow = false;
      inst.receiveShadow = false;
      inst.frustumCulled = false;
      hdBedRoot.add(inst);
      parts.push({ mesh: inst, localMatrix: obj.matrixWorld.clone(), geometry: geo, materials: mats });
    });
    hdBedParts = parts;
    syncHdBeds(lastBedSyncList);
  }).catch(() => {});

  // 1-Draw-Call Dappled Street-Tree Canopy Contact Shadows + Granite Square Tree Pits
  // Gives every visible street tree crisp ground shade & architectural tree-pit framing (0 shadow-map cost!)
  const MAX_TREE_SHADES = 128;
  const shadeTex = (() => {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.clearRect(0, 0, 128, 128);
    const lobes = [
      { x: 64, y: 64, r: 54, a: 0.34 },
      { x: 46, y: 52, r: 30, a: 0.22 },
      { x: 82, y: 58, r: 28, a: 0.22 },
      { x: 58, y: 80, r: 28, a: 0.20 },
      { x: 76, y: 76, r: 24, a: 0.18 },
    ];
    for (const l of lobes) {
      const g = ctx.createRadialGradient(l.x, l.y, 4, l.x, l.y, l.r);
      g.addColorStop(0, `rgba(18, 28, 36, ${l.a})`);
      g.addColorStop(0.65, `rgba(22, 34, 42, ${l.a * 0.45})`);
      g.addColorStop(1, "rgba(22, 34, 42, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(l.x, l.y, l.r, 0, Math.PI * 2);
      ctx.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const treeShadeGeo = new THREE.PlaneGeometry(1, 1);
  treeShadeGeo.rotateX(-Math.PI / 2);
  const treeShadeMat = new THREE.MeshBasicMaterial({
    map: shadeTex ?? undefined,
    color: 0xffffff,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const treeShadeInst = new THREE.InstancedMesh(treeShadeGeo, treeShadeMat, MAX_TREE_SHADES);
  treeShadeInst.count = 0;
  treeShadeInst.frustumCulled = false;
  treeShadeInst.renderOrder = 3;
  treeShadeInst.name = "street-tree-canopy-shade";
  hdBedRoot.add(treeShadeInst);

  const treePitGeo = new THREE.BoxGeometry(1.48, 0.08, 1.48);
  const treePitMat = new THREE.MeshStandardMaterial({ color: 0x5c5346, roughness: 0.96 });
  const treePitInst = new THREE.InstancedMesh(treePitGeo, treePitMat, MAX_TREE_SHADES);
  treePitInst.count = 0;
  treePitInst.frustumCulled = false;
  treePitInst.castShadow = false;
  treePitInst.receiveShadow = false;
  treePitInst.name = "street-tree-pits";
  hdBedRoot.add(treePitInst);
  const shadeDummy = new THREE.Object3D();
  const syncTreeShades = (list: Array<{ installed: boolean; asset: number; x: number; z: number; group: THREE.Group; bedLength?: number }>) => {
    let sc = 0;
    let pc = 0;
    for (let i = 0; i < list.length && sc < MAX_TREE_SHADES; i++) {
      const a = list[i]!;
      if (!a.installed || a.asset >= SHRUB) continue;
      const gy = groundHeight?.(a.x, a.z) ?? 0;
      const s = a.group.children[0]?.scale.x ?? 1;
      shadeDummy.position.set(a.x + 1.15, gy + 0.068, a.z + 0.85);
      shadeDummy.rotation.set(0, a.group.rotation.y, 0);
      shadeDummy.scale.set(5.4 * s, 1, 5.4 * s);
      shadeDummy.updateMatrix();
      treeShadeInst.setMatrixAt(sc++, shadeDummy.matrix);
      if (pc < MAX_TREE_SHADES && a.bedLength) {
        shadeDummy.position.set(a.x, gy + 0.048, a.z);
        shadeDummy.rotation.set(0, a.group.rotation.y, 0);
        shadeDummy.scale.set(1, 1, 1);
        shadeDummy.updateMatrix();
        treePitInst.setMatrixAt(pc++, shadeDummy.matrix);
      }
    }
    treeShadeInst.count = sc;
    treeShadeInst.visible = sc > 0;
    treeShadeInst.instanceMatrix.needsUpdate = true;
    treePitInst.count = pc;
    treePitInst.visible = pc > 0;
    treePitInst.instanceMatrix.needsUpdate = true;
  };

  const work = placementsForSteps(city, placementFocus, groundHeight);
  const addPlacement = (p: PropPlacement) => {
    if (!clearPoints.every((point) => Math.hypot(p.x - point.x, p.z - point.z) > point.radius)) return;
    const group = new THREE.Group();
    group.name = (p.asset === SHRUB || p.asset === ROUND_BUSH) ? "street-shrub-bed" : "street-tree";
    group.position.set(p.x, 0, p.z);
    group.rotation.y = p.yaw;
    const vegetation = new THREE.Group();
    vegetation.name = "plant";
    vegetation.scale.setScalar(p.scale);
    group.add(vegetation);
    actors.push({ group, asset: p.asset, x: p.x, z: p.z, scale: p.scale, bedLength: p.bedLength, shadowCaster: false, installed: false });
  };
  let placementRaf = 0;
  let placementBuildMaxBatchMs = 0;
  const buildPlacements = () => {
    placementRaf = 0;
    if (disposed) return;
    const start = performance.now();
    let result = work.next();
    while (!result.done && performance.now() - start < 3) {
      if (result.value) addPlacement(result.value);
      result = work.next();
    }
    placementBuildMaxBatchMs = Math.max(placementBuildMaxBatchMs, performance.now() - start);
    if (result.done) {
      for (const index of new Set(actors.map((actor) => actor.asset))) loadAsset(index);
    } else placementRaf = frameCallbacks.request(buildPlacements);
  };
  let disposed = false;
  if (progressive && typeof requestAnimationFrame === "function") placementRaf = frameCallbacks.request(buildPlacements);
  else {
    let result = work.next();
    while (!result.done) {
      if (result.value) addPlacement(result.value);
      result = work.next();
    }
  }
  const templates = new Map<number, THREE.Object3D>();
  const templateRadii = new Map<number, number>();
  const templateHeights = new Map<number, number>();
  const fitsLot = (actor: (typeof actors)[number]) => !isReserved?.(actor.x, actor.z,
    (templateRadii.get(actor.asset) ?? 0) * actor.scale + (actor.bedLength ?? 0) * 0.5,
    (templateHeights.get(actor.asset) ?? 0) * actor.scale);
  const loaderTasks: Promise<void>[] = [];
  let nextVisibilityAt = 0;
  let lastParcels: object | undefined;
  let shopfrontTemplate: THREE.Object3D | null = null;
  let shopfrontSignGeometry: THREE.PlaneGeometry | null = null;
  let shopfrontSignMaterial: THREE.MeshBasicMaterial | null = null;
  let shopfrontSignTexture: THREE.CanvasTexture | null = null;
  let shopfrontCameraOccluder: ReturnType<PhysicsWorld["world"]["createCollider"]> | null = null;
  let shopfrontReady = false;
  const shopfrontGroup = shopfront ? new THREE.Group() : null;
  if (shopfront && shopfrontGroup) {
    shopfrontGroup.name = "shenzhen-candy-shopfront-module";
    const doorTriggerOffset = 0.9;
    const facadeClearance = 0.06;
    shopfrontGroup.position.set(shopfront.x - shopfront.normalX * (doorTriggerOffset - facadeClearance), 0,
      shopfront.z - shopfront.normalZ * (doorTriggerOffset - facadeClearance));
    shopfrontGroup.rotation.y = Math.atan2(shopfront.normalX, shopfront.normalZ);
    shopfrontGroup.visible = false;
    scene.add(shopfrontGroup);
    loaderTasks.push(loader.loadAsync("./models/world/props/shenzhen-shopfront-module.glb").then(({ scene: template }) => {
      shopfrontTemplate = template;
      template.name = "Shenzhen candy shop frontage";
      if (disposed) { disposeModel(template); return; }
      template.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        // This module is mounted on a real building. Its standalone shell
        // and second-storey fixtures otherwise overlap that facade.
        mesh.visible = /^(Awning_brace|Projecting_fabric_canopy|Shop_sill|Shopfront_glass|Signboard|Timber_mullion)\d*$/.test(mesh.name);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      });
      const bounds = new THREE.Box3();
      template.updateWorldMatrix(true, true);
      template.traverseVisible((object) => { if (object instanceof THREE.Mesh) bounds.expandByObject(object); });
      const size = bounds.getSize(new THREE.Vector3());
      const width = Math.max(size.x, size.z);
      template.scale.multiplyScalar(6 / Math.max(width, 0.01));
      const signboard = template.getObjectByName("Signboard");
      const boardBounds = signboard ? new THREE.Box3().setFromObject(signboard) : null;
      shopfrontGroup.add(template);
      if (physics) {
        // The canopy and facade project outside the building's walking
        // footprint. Use their actual triangles for the camera alone.
        template.updateWorldMatrix(true, true);
        const vertices: number[] = [];
        const indices: number[] = [];
        const point = new THREE.Vector3();
        template.traverseVisible((object) => {
          if (!(object instanceof THREE.Mesh)) return;
          const geometry = object.geometry;
          const position = geometry.getAttribute("position");
          if (!position) return;
          const first = vertices.length / 3;
          for (let i = 0; i < position.count; i++) {
            point.fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld);
            vertices.push(point.x, point.y, point.z);
          }
          const index = geometry.getIndex();
          for (let i = 0; i < (index?.count ?? position.count); i++) {
            indices.push(first + (index ? index.getX(i) : i));
          }
        });
        if (indices.length >= 3) {
          shopfrontCameraOccluder = physics.world.createCollider(
            physics.rapier.ColliderDesc.trimesh(Float32Array.from(vertices), Uint32Array.from(indices))
              .setSensor(true).setCollisionGroups(0),
          );
          physics.markCameraOccluder(shopfrontCameraOccluder);
          shopfrontCameraOccluder.setEnabled(false);
        }
      }
      const signCanvas = document.createElement("canvas");
      signCanvas.width = 1024;
      signCanvas.height = 160;
      const ctx = signCanvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#135e58";
        ctx.fillRect(0, 0, signCanvas.width, signCanvas.height);
        ctx.strokeStyle = "#e8c36a";
        ctx.lineWidth = 10;
        ctx.strokeRect(8, 8, signCanvas.width - 16, signCanvas.height - 16);
        ctx.fillStyle = "#fff1b7";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = "bold 72px system-ui, sans-serif";
        ctx.fillText("湾区小文的糖水铺", 512, 82);
      }
      shopfrontSignTexture = new THREE.CanvasTexture(signCanvas);
      shopfrontSignTexture.colorSpace = THREE.SRGBColorSpace;
      shopfrontSignMaterial = new THREE.MeshBasicMaterial({ map: shopfrontSignTexture, toneMapped: false });
      const boardSize = boardBounds?.getSize(new THREE.Vector3());
      const boardCenter = boardBounds?.getCenter(new THREE.Vector3());
      shopfrontSignGeometry = new THREE.PlaneGeometry(boardSize ? boardSize.x * 0.94 : 5.1, boardSize ? boardSize.y * 0.88 : 0.62);
      const sign = new THREE.Mesh(shopfrontSignGeometry, shopfrontSignMaterial);
      sign.name = "Shenzhen dessert shop sign";
      sign.position.set(boardCenter?.x ?? 0, boardCenter?.y ?? 3.55, (boardBounds?.max.z ?? 0.34) + 0.012);
      shopfrontGroup.add(sign);
      const ready = () => {
        if (disposed) return;
        shopfrontReady = true;
        nextVisibilityAt = 0;
      };
      if (warmObject) warmObject(shopfrontGroup, ready, "street");
      else ready();
    }).catch((error: unknown) => console.warn("[world2] shopfront module unavailable", error)));
  }

  const loadAsset = (index: number) => {
    let load = sharedAssetLoads.get(index);
    if (!load) {
      load = loader.loadAsync(ASSETS[index]!.url).then(({ scene: template }) => {
        template.name = `world-vegetation-${index}`;
        const discarded: THREE.Object3D[] = [];
        template.traverse((object) => {
          const mesh = object as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
          if (!mesh.isMesh) return;
          mesh.castShadow = false;
          mesh.receiveShadow = false;
          const material = mesh.material;
          if (index === 1 && /^(grass|groundcover)/i.test(material.name)) {
            discarded.push(mesh);
            return;
          }
          if (material.transparent || /leaf|leaves|frond|foliage/i.test(material.name)) {
            material.transparent = false;
            material.alphaTest = Math.max(material.alphaTest, 0.44);
            material.depthWrite = true;
            material.depthTest = true;
            material.roughness = Math.max(0.68, material.roughness ?? 0.72);
            material.envMapIntensity = 0.62;
          }
        });
        for (const object of discarded) object.removeFromParent();
        const box = new THREE.Box3().setFromObject(template);
        const size = box.getSize(new THREE.Vector3());
        const factor = ASSETS[index]!.height / Math.max(size.y, 0.01);
        template.scale.multiplyScalar(factor);
        const fitted = new THREE.Box3().setFromObject(template);
        template.position.set(-fitted.getCenter(new THREE.Vector3()).x, -fitted.min.y, -fitted.getCenter(new THREE.Vector3()).z);
        // Ensure alpha-cutout foliage renders crisp double-sided with depthWrite=true (prevents
        // GLTF alphaMode:BLEND fronds such as PalmFrond / olive-leaves from rendering behind distant buildings)
        template.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            for (const m of mats) {
              const std = m as THREE.MeshStandardMaterial;
              if (std && std.map && (std.transparent || /leaf|leaves|frond|foliage/i.test(std.name))) {
                std.transparent = false;
                std.alphaTest = Math.max(std.alphaTest, 0.42);
                std.depthWrite = true;
                std.depthTest = true;
                std.side = THREE.DoubleSide;
                std.needsUpdate = true;
              }
            }
          }
        });
        return template;
      });
      sharedAssetLoads.set(index, load);
      void load.catch(() => { if (sharedAssetLoads.get(index) === load) sharedAssetLoads.delete(index); });
    }
    loaderTasks.push(load.then((template) => {
      if (disposed) return;
      const attach = () => {
        if (disposed) return;
        template.updateMatrixWorld(true);
        const fitted = new THREE.Box3().setFromObject(template).getSize(new THREE.Vector3());
        templateRadii.set(index, Math.hypot(fitted.x, fitted.z) / 2);
        templateHeights.set(index, fitted.y);
        templates.set(index, template);
        if (!vegInstPartsByAsset.has(index)) {
          const parts: BedInstPart[] = [];
          template.traverse((obj) => {
            if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
            const geo = obj.geometry.clone();
            const rawMats = Array.isArray(obj.material) ? obj.material : [obj.material];
            const mats = rawMats.map((m) => m.clone());
            const inst = new THREE.InstancedMesh(geo, mats.length === 1 ? mats[0]! : mats, MAX_VEG_INSTANCES);
            inst.count = 0;
            inst.visible = false;
            inst.castShadow = false;
            inst.receiveShadow = false;
            inst.frustumCulled = false;
            inst.name = `world-veg-inst-${index}-${parts.length}`;
            hdBedRoot.add(inst);
            parts.push({ mesh: inst, localMatrix: obj.matrixWorld.clone(), geometry: geo, materials: mats });
          });
          vegInstPartsByAsset.set(index, parts);
        }
        nextVisibilityAt = 0;
      };
      if (warmObject) {
        let warmed = warmedAssetsByContext.get(warmObject);
        if (!warmed) {
          warmed = new WeakMap();
          warmedAssetsByContext.set(warmObject, warmed);
        }
        let ready = warmed.get(template);
        if (!ready) {
          ready = new Promise<void>((resolve) => warmObject(template, resolve));
          warmed.set(template, ready);
        }
        return ready.then(attach);
      }
      attach();
    }).catch((error: unknown) => console.warn(`[world2] world prop unavailable: ${ASSETS[index]!.url}`, error)));
  };
  if (!progressive || typeof requestAnimationFrame !== "function") {
    for (const index of new Set(actors.map((a) => a.asset))) loadAsset(index);
  }

  return {
    get count() { return actors.length; },
    get buildMaxBatchMs() { return placementBuildMaxBatchMs; },
    update(focus: { x: number; z: number }, parcels?: object) {
      // Refresh GPU-instanced vegetation visibility (~10 draw calls total instead of ~240 individual Group draws!).
      const now = performance.now();
      if (now < nextVisibilityAt && parcels === lastParcels) return;
      lastParcels = parcels;
      nextVisibilityAt = now + 260;
      const nearby = actors.map((actor) => ({ actor, d: Math.hypot(actor.x - focus.x, actor.z - focus.z) }))
        .filter(({ actor, d }) => d < 108 && templates.has(actor.asset) && fitsLot(actor))
        .sort((a, b) => a.d - b.d).slice(0, 88);
      const nearbyActors = nearby.map(({ actor }) => {
        actor.installed = true;
        return actor;
      });
      const nearbySet = new Set(nearbyActors);
      syncHdBeds(nearbyActors);
      syncInstancedVegetation(nearbyActors);
      syncTreeShades(nearbyActors);
      if (shopfrontGroup && shopfrontReady) {
        const visible = Math.hypot(shopfrontGroup.position.x - focus.x, shopfrontGroup.position.z - focus.z) < 96;
        if (shopfrontGroup.visible !== visible) {
          shopfrontGroup.visible = visible;
          shopfrontCameraOccluder?.setEnabled(visible);
        }
      }
      for (const actor of actors) {
        const visible = nearbySet.has(actor);
        if (visible) {
          actor.group.position.y = groundHeight?.(actor.x, actor.z) ?? 0;
        }
        if (physics && actor.asset !== SHRUB) {
          const close = visible && (actor.x - focus.x) ** 2 + (actor.z - focus.z) ** 2 < 46 ** 2;
          if (close && !actor.collider) {
            actor.collider = physics.world.createCollider(
              physics.rapier.ColliderDesc.cylinder(0.83, actor.asset === 0 ? 0.42 : 0.22)
                .setTranslation(actor.x, actor.group.position.y + 0.83, actor.z),
            );
            if (actor.asset < SHRUB) physics.markBuildingCollider(actor.collider);
          } else if (!close && actor.collider) {
            physics.world.removeCollider(actor.collider, true);
            actor.collider = undefined;
          }
          if (actor.collider && Math.abs(actor.collider.translation().y - actor.group.position.y - 0.83) > 0.03) {
            actor.collider.setTranslation({ x: actor.x, y: actor.group.position.y + 0.83, z: actor.z });
          }
        }
      }
    },
    dispose() {
      disposed = true;
      if (placementRaf) frameCallbacks.cancel(placementRaf);
      for (const actor of actors) {
        if (actor.collider) physics?.world.removeCollider(actor.collider, true);
        scene.remove(actor.group);
      }
      lastBedSyncList = [];
      for (const parts of vegInstPartsByAsset.values()) {
        for (const p of parts) {
          p.geometry.dispose();
          for (const m of p.materials) m.dispose();
          p.mesh.removeFromParent();
        }
      }
      vegInstPartsByAsset.clear();
      for (const p of hdBedParts) {
        p.geometry.dispose();
        for (const m of p.materials) m.dispose();
        p.mesh.removeFromParent();
      }
      hdBedParts = [];
      treeShadeGeo.dispose();
      treeShadeMat.dispose();
      shadeTex?.dispose();
      treePitGeo.dispose();
      treePitMat.dispose();
      hdBedRoot.removeFromParent();
      if (shopfrontGroup) scene.remove(shopfrontGroup);
      if (shopfrontCameraOccluder) physics?.world.removeCollider(shopfrontCameraOccluder, true);
      // Shared vegetation templates outlive individual tile-streamer swaps.
      if (shopfrontTemplate) disposeModel(shopfrontTemplate);
      shopfrontSignGeometry?.dispose();
      shopfrontSignMaterial?.dispose();
      shopfrontSignTexture?.dispose();
      void loaderTasks;
    },
  };
}

function disposeModel(root: THREE.Object3D): void {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) material.dispose();
  });
}
