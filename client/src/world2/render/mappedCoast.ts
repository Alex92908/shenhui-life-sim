import { ShoreFloor } from "./shoreFloor";
import centralPiers from "../data/centralPiers.json";
import shoreRuns from "../data/shoreMaterials.json";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { isElevatedRoad, roadWidth } from "./roads";
import { fetchGzipBytes, type SliceRoad } from "../cityData";
import { areaGeometry } from "./streetscape";
import { makeWaterSurface } from "./waterSurface";
import { surfaceCanvas } from "./surfaceKit";
import { buildCoastalForeshoreBand, buildCoastalSeawallLevee, ringContains } from "./shoreGeometry";

type Ring = [number, number][];
const runsByRing: Record<string, (string | number)[][]> = shoreRuns;
function classifyShore(key: string, polygons: Ring[][]) {
  const edges = new Map<Ring, Map<number, string>>();
  polygons.forEach((rings, pi) => rings.forEach((ring, ri) => {
    const runs = runsByRing[key + ":" + pi + ":" + ri];
    if (!runs) return;
    const labels = new Map<number, string>();
    for (const [first, last, kind] of runs) {
      for (let i = Number(first); i <= Number(last); i++) labels.set(i, String(kind));
    }
    edges.set(ring, labels);
  }));
  return edges;
}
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

import { inXijiang } from "./xijiang";
export function isCoastalWater(data: CoastData | null, x: number, z: number) {
  if (inXijiang(x,z)) return true;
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
  const foreshoreMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: surfaceCanvas("sand"),
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.02,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 0,
    polygonOffsetUnits: 1,
  });
  const seawallLeveeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: surfaceCanvas("concrete"),
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const floor = new ShoreFloor();
  const live = new Map<string, THREE.Group>();
  let previous = "";
  type Crossing = { ax:number; az:number; dx:number; dz:number; radius:number };
  const crossings = new Map<string, Crossing[]>();
  const bayGrid = data.cellSize === 2000 && data.bounds[0] === -188000;
  let queue: string[] = [];
  const [west, north, east, south] = data.bounds;
  const covers = (x: number, z: number) => x >= west && x <= east && z >= north && z <= south;
  function release(key: string, cell: THREE.Group) {
    for (const child of cell.children) (child as THREE.Mesh).geometry.dispose();
    cell.removeFromParent();
    floor.remove(key);
    live.delete(key);
  }
  return {
    group,
    covers, floor,
    setRoads(roads: SliceRoad[]) {
      // Shorelines often cross the ground-level link just before the first bridge span.
      const bridges = roads.filter(r => r.points.length > 1 && (isElevatedRoad(r) ||
        ((r.layer ?? 0) === 0 && (!r.tunnel || r.tunnel === "no") &&
          /^(primary|secondary|tertiary|motorway|trunk|residential|service|unclassified|living_street|footway|cycleway)(_link)?$/.test(r.kind))));
      const old = new Map(crossings);
      crossings.clear();
      for (const road of bridges) {
        const radius = roadWidth(road.kind, road.widthM)/2 + 4;
        for (let i=1;i<road.points.length;i++) {
          const [ax,az]=road.points[i-1]!, [bx,bz]=road.points[i]!;
          const segment = { ax,az,dx:bx-ax,dz:bz-az,radius };
          for (let x=Math.floor((Math.min(ax,bx)-radius)/data.cellSize);x<=(Math.max(ax,bx)+radius)/data.cellSize;x++)
            for (let z=Math.floor((Math.min(az,bz)-radius)/data.cellSize);z<=(Math.max(az,bz)+radius)/data.cellSize;z++) {
              const key = `${x},${z}`;
              if (!data.cells[key]) continue;
              const entries = crossings.get(key) ?? [];
              entries.push(segment);
              crossings.set(key,entries);
            }
        }
      }
      for (const [key,cell] of live) {
        const a = old.get(key) ?? [], b = crossings.get(key) ?? [];
        if (a.length === b.length && a.every((v,i) => {
          const w = b[i]!;
          return v.ax===w.ax && v.az===w.az && v.dx===w.dx && v.dz===w.dz && v.radius===w.radius;
        })) continue;
        release(key,cell);
        previous = "";
      }
    },
    update(x: number, z: number) {
      const cx = Math.floor(x / data.cellSize), cz = Math.floor(z / data.cellSize);
      const key = `${cx},${cz}`;
      if (key !== previous) {
        previous = key;
        const wanted = new Set<string>();
        for (let radius = 0; radius <= 1; radius++) for (let dz = -radius; dz <= radius; dz++) {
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
        const [ccx, ccz] = key.split(",").map(Number);
        const cellBounds: [number, number, number, number] = [
          ccx! * data.cellSize,
          ccz! * data.cellSize,
          (ccx! + 1) * data.cellSize,
          (ccz! + 1) * data.cellSize,
        ];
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
          if (layer === 0) {
            const natural = bayGrid ? classifyShore(key, polygons) : undefined;
            const shorePieces = polygons.flatMap(([outer, ...holes]) => {
              const band = buildCoastalForeshoreBand(outer!, holes, 0.015, cellOrigin, cellBounds, natural);
              return band ? [band] : [];
            });
            if (shorePieces.length) {
              const shoreGeo = shorePieces.length === 1 ? shorePieces[0]! : mergeGeometries(shorePieces);
              if (shorePieces.length > 1) for (const sp of shorePieces) sp.dispose();
              if (shoreGeo) {
                const shoreMesh = new THREE.Mesh(shoreGeo, foreshoreMat);
                shoreMesh.name = "沿岸沙滩与海岸带";
                shoreMesh.receiveShadow = true;
                cell.add(shoreMesh);
              }
            }
            // Only remove rail sections touching the mapped pier entrances.
            // Keep the sea mask underneath so cars cannot drive onto ferry piers.
            const decks = bayGrid && key === "10,14" ? centralPiers : [];
            const entries = decks.length ? [...(crossings.get(key) ?? [])] : crossings.get(key);
            for (const pier of decks) {
              const ring = pier.footprint as [number, number][];
              for (let i = 1; i < ring.length; i++) {
                const [ax, az] = ring[i - 1]!, [bx, bz] = ring[i]!;
                entries!.push({ ax, az, dx: bx - ax, dz: bz - az, radius: 1 });
              }
            }
            const leveePieces = polygons.flatMap(([outer, ...holes]) => {
              const levee = buildCoastalSeawallLevee(outer!, holes, cellOrigin, cellBounds, entries, natural, strip => floor.add(key, strip));
              return levee ? [levee] : [];
            });
            for (const pier of decks) {
              const deck = areaGeometry(pier.footprint as [number, number][], 0.036, [], cellOrigin);
              if (!deck) continue;
              const colors = new Float32Array(deck.getAttribute("position").count * 3).fill(0.76);
              deck.setAttribute("color", new THREE.BufferAttribute(colors, 3));
              floor.addDeck(key, deck.getAttribute("position").array, cellOrigin);
              leveePieces.push(deck);
            }
            if (leveePieces.length) {
              const leveeGeo = leveePieces.length === 1 ? leveePieces[0]! : mergeGeometries(leveePieces);
              if (leveePieces.length > 1) for (const lp of leveePieces) lp.dispose();
              if (leveeGeo) {
                const leveeMesh = new THREE.Mesh(leveeGeo, seawallLeveeMat);
                leveeMesh.name = "沿海防浪石堤与护栏";
                leveeMesh.receiveShadow = true;
                cell.add(leveeMesh);
              }
            }
          }
        });
        live.set(key, cell);
        group.add(cell);
      }
    },
    dispose() {
      for (const [key, cell] of live) release(key, cell);
      for (const surface of surfaces) surface.dispose();
      foreshoreMat.dispose();
      seawallLeveeMat.dispose();
      group.removeFromParent();
    },
  };
}
