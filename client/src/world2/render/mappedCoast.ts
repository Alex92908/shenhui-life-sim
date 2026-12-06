import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { fetchGzipBytes } from "../cityData";
import { areaGeometry } from "./streetscape";
import { makeWaterSurface } from "./waterSurface";
import { ringContains } from "./shoreGeometry";

type Ring = [number, number][];
type WaterCell = [sea: Ring[][], shallows: Ring[][]];
export type CoastData = { bounds: [number, number, number, number]; cellSize: number; cells: Record<string, WaterCell> };

let pending: Promise<CoastData | null> | undefined;
export function loadShenzhenCoast() {
  return pending ??= fetchGzipBytes("world2/cities/shenzhen-coast.json.gz", "深圳海岸")
    .then((bytes) => JSON.parse(new TextDecoder().decode(bytes)) as CoastData)
    .catch((error: unknown) => { console.warn("[world2] 深圳海岸轮廓暂不可用", error); return null; });
}

let bayPending: Promise<CoastData | null> | undefined;
export function loadBayCoast() {
  return bayPending ??= fetchGzipBytes("world2/cities/bay-coast.json.gz", "湾区海岸")
    .then((bytes) => JSON.parse(new TextDecoder().decode(bytes)) as CoastData)
    .catch((error: unknown) => { bayPending = undefined; console.warn("[world2] 湾区海岸轮廓暂不可用", error); return null; });
}

export function isCoastalWater(data: CoastData | null, x: number, z: number) {
  if (!data) return false;
  const sea = data.cells[`${Math.floor(x / data.cellSize)},${Math.floor(z / data.cellSize)}`]?.[0];
  return sea?.some(([outer, ...holes]) => ringContains(outer!, x, z) && !holes.some((hole) => ringContains(hole, x, z))) ?? false;
}

export function nearestCoastalLand(data: CoastData | null, x: number, z: number) {
  if (!isCoastalWater(data, x, z)) return { x, z };
  for (const radius of [3, 6, 12, 24, 48, 96, 192, 384, 768, 1536, 3072]) {
    for (let i = 0; i < 24; i++) {
      const angle = i * Math.PI / 12;
      const px = x + Math.cos(angle) * radius, pz = z + Math.sin(angle) * radius;
      if (!isCoastalWater(data, px, pz) && !isCoastalWater(data, px + Math.cos(angle) * 1.4, pz + Math.sin(angle) * 1.4)) {
        return { x: px, z: pz };
      }
    }
  }
  return null;
}

export function createMappedCoast(data: CoastData) {
  const group = new THREE.Group();
  group.name = "深圳实测海岸轮廓";
  const surfaces = [makeWaterSurface("sea"), makeWaterSurface("shoal")] as const;
  const live = new Map<string, THREE.Group>();
  let previous = "";
  let queue: string[] = [];
  const [west, north, east, south] = data.bounds;
  const covers = (x: number, z: number) => x >= west && x <= east && z >= north && z <= south;
  function release(key: string, cell: THREE.Group) {
    for (const child of cell.children) (child as THREE.Mesh).geometry.dispose();
    cell.removeFromParent();
    live.delete(key);
  }
  return {
    group,
    covers,
    update(x: number, z: number) {
      const cx = Math.floor(x / data.cellSize), cz = Math.floor(z / data.cellSize);
      const key = `${cx},${cz}`;
      if (key !== previous) {
        previous = key;
        const wanted = new Set<string>();
        for (let radius = 0; radius <= 2; radius++) for (let dz = -radius; dz <= radius; dz++) {
          for (let dx = -radius; dx <= radius; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) continue;
            const key = `${cx + dx},${cz + dz}`;
            if (data.cells[key]) wanted.add(key);
          }
        }
        for (const [key, cell] of live) if (!wanted.has(key)) release(key, cell);
        queue = [...wanted].filter((key) => !live.has(key));
      }
      const started = performance.now();
      while (queue.length && performance.now() - started < 1.8) {
        const key = queue.shift()!;
        const cell = new THREE.Group();
        const firstPt = data.cells[key]!.find((polys) => polys.length > 0)?.[0]?.[0]?.[0];
        const cellOrigin: [number, number] = firstPt
          ? [Math.round(firstPt[0] / 18) * 18, Math.round(firstPt[1] / 18) * 18]
          : [0, 0];
        cell.position.set(cellOrigin[0], 0, cellOrigin[1]);
        data.cells[key]!.forEach((polygons, layer) => {
          const pieces = polygons.flatMap(([outer, ...holes]) => areaGeometry(outer!, 0.012 + 0.002 * layer, holes, cellOrigin) ?? []);
          if (!pieces.length) return;
          const geometry = pieces.length === 1 ? pieces[0]! : mergeGeometries(pieces);
          if (pieces.length > 1) for (const piece of pieces) piece.dispose();
          if (!geometry) return;
          const surface = new THREE.Mesh(geometry, surfaces[layer]);
          surface.name = layer ? "沿岸浅水" : "海面";
          surfaces[layer]!.polygonOffset = true;
          surfaces[layer]!.polygonOffsetFactor = 1;
          surfaces[layer]!.polygonOffsetUnits = 2;
          cell.add(surface);
        });
        live.set(key, cell);
        group.add(cell);
      }
    },
    dispose() {
      for (const [key, cell] of live) release(key, cell);
      for (const surface of surfaces) surface.dispose();
      group.removeFromParent();
    },
  };
}
