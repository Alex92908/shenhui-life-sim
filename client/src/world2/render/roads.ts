// Bay Area Life 2.0 — renderer: roads (real meters).
//
// Asphalt ribbons from SliceRoad centerlines, sidewalk strips alongside,
// dashed center lines on primary/secondary roads, and zebra crossings at
// way intersections (computed from shared endpoints). Asphalt and paving
// use deterministic, locally generated grain textures (no map-tile fetches).
//
// The city map builds the complete road group on demand; street mode builds
// clipped road groups through the same function per streamed chunk. Triangle
// clipping at chunk edges keeps roads continuous without leaving whole-city
// geometry resident in the street scene.
//
// Ownership: each returned group records the materials and textures it owns.
// `disposeRoads` frees the full map group; the chunk streamer frees the same
// resources when a street tile leaves its residency ring.
import * as THREE from "three";
import { applyDetailMaps, detailMapsFromCanvas, disposeDetailMaps, type DetailMaps } from "./pbrMaps";
import { paintSurface, whenSurfaceReady } from "./surfaceKit";
import { registerWetPavement } from "./wetPavement";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { latLonToEnu, type SliceCity, type SliceRoad } from "../cityData";
import type { BBox } from "./buildings";

/** Carriageway width by OSM highway kind (meters). */
export function roadWidth(kind: string, mappedWidthM?: number | null): number {
  const isFoot = /^(footway|pedestrian|path|steps|cycleway)$/.test(kind);
  if (mappedWidthM != null && Number.isFinite(mappedWidthM) && mappedWidthM >= 1.5 && mappedWidthM <= 80) {
    // Never let an oversized OSM pedestrian plaza width (e.g. 50–80 m) blanket an adjacent motor road
    return isFoot ? Math.min(8, mappedWidthM) : mappedWidthM;
  }
  switch (kind) {
    case "primary":
      return 14;
    case "secondary":
      return 10;
    case "tertiary":
      // Tertiary connectors should sit between secondary boulevards and
      // residential streets; the old 12 m default made them wider than
      // most secondary roads and swallowed their sidewalks visually.
      return 8;
    case "secondary_link":
      return 8;
    case "residential":
      return 7;
    case "unclassified":
      return 6;
    case "service":
      return 5;
    case "living_street":
      return 4.5;
    case "footway":
    case "pedestrian":
    case "path":
      return 2.5;
    case "cycleway":
      return 2.2;
    case "steps":
      return 1.8;
    case "construction":
      return 5;
    default:
      return 7;
  }
}

/** Sidewalk strip width by kind (0 = the way IS a footway, no separate sidewalk). */
export function sidewalkWidth(kind: string): number {
  switch (kind) {
    case "primary":
      return 3;
    case "secondary":
    case "tertiary":
      return 2.5;
    case "residential":
      return 2;
    case "service":
      return 0.8;
    case "unclassified":
      return 1.5;
    default:
      return 0;
  }
}

export function roadLaneCount(road: SliceRoad): number {
  const mapped = Math.floor(road.lanes ?? 0);
  if (mapped >= 1 && mapped <= 12) return mapped;
  return road.oneway ? 1 : 2;
}

/**
 * Render bounds for roads: the slice bbox in ENU meters, expanded by
 * `marginM`. Boundary-crossing OSM ways return FULL geometry — in the real
 * slice one road runs to z = -1112 m, 860 m past the box edge — so road
 * polylines are CLIPPED to these bounds in `buildRoads` (below) instead of
 * rendering ribbons that float past the ground plane. Buildings are NOT
 * clamped this way (a building at x = 287 m is real and renders whole;
 * chunk clipping handles it per chunk).
 */
export function sliceRenderBounds(city: SliceCity, marginM = 100): BBox {
  const corners = [
    latLonToEnu(city.bbox.minLat, city.bbox.minLon, city.origin),
    latLonToEnu(city.bbox.minLat, city.bbox.maxLon, city.origin),
    latLonToEnu(city.bbox.maxLat, city.bbox.minLon, city.origin),
    latLonToEnu(city.bbox.maxLat, city.bbox.maxLon, city.origin),
  ];
  const xs = corners.map((c) => c[0]);
  const zs = corners.map((c) => c[1]);
  return {
    minX: Math.min(...xs) - marginM,
    maxX: Math.max(...xs) + marginM,
    minZ: Math.min(...zs) - marginM,
    maxZ: Math.max(...zs) + marginM,
  };
}

/**
 * Clip a polyline to an axis-aligned rect (Liang-Barsky per segment).
 * Pure data. Returns the in-bounds runs (usually one; a road that leaves
 * and re-enters yields several). Empty when the polyline never enters.
 */
export function clipPolylineToRect(
  points: [number, number][],
  rect: BBox,
): [number, number][][] {
  const runs: [number, number][][] = [];
  let cur: [number, number][] = [];
  const clipSeg = (
    a: [number, number],
    b: [number, number],
  ): [number, number][] | null => {
    let t0 = 0;
    let t1 = 1;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const edges: [number, number][] = [
      [-dx, a[0] - rect.minX],
      [dx, rect.maxX - a[0]],
      [-dz, a[1] - rect.minZ],
      [dz, rect.maxZ - a[1]],
    ];
    for (const [p, q] of edges) {
      if (p === 0) {
        if (q < 0) return null;
      } else {
        const r = q / p;
        if (p < 0) {
          if (r > t1) return null;
          if (r > t0) t0 = r;
        } else {
          if (r < t0) return null;
          if (r < t1) t1 = r;
        }
      }
    }
    return [
      [a[0] + dx * t0, a[1] + dz * t0],
      [a[0] + dx * t1, a[1] + dz * t1],
    ];
  };
  for (let i = 0; i < points.length - 1; i++) {
    const seg = clipSeg(points[i]!, points[i + 1]!);
    if (!seg) {
      if (cur.length >= 2) runs.push(cur);
      cur = [];
      continue;
    }
    if (cur.length === 0) cur.push(seg[0]!);
    else {
      const last = cur[cur.length - 1]!;
      if (Math.hypot(seg[0]![0] - last[0], seg[0]![1] - last[1]) > 0.001) {
        if (cur.length >= 2) runs.push(cur);
        cur = [seg[0]!];
      }
    }
    cur.push(seg[1]!);
  }
  if (cur.length >= 2) runs.push(cur);
  return runs;
}

const ASPHALT = 0x3b414a;
const SIDEWALK = 0xe0e4e8;
const MARKING = 0xfafbfc;
const CENTER_LINE = 0xf4ce4a;
const CURB_STONE = 0xc6ccd2;
const MEDIAN_GRASS = 0x4b7d3b;

/** Layer heights above the ground plane (y = 0): stacked to avoid z-fighting. */
export const ROAD_Y = 0.042;
export const SIDEWALK_Y = 0.060;
export const MARKING_Y = 0.073;

// The short mapped ground links at Tai Po Road form the approach to
// the interchange. Start and end the grades at adjoining street nodes.
// Jordan Road uses the same continuous approach across its short mapped ways.
const EXTENDED_BRIDGE_APPROACHES = new Set([
  "r157931309", "r868844365",
  "r1387278571", "r1387278563", "r102640408",
  "r151706011", "r151706016", "r151706012", "r1489776284", "r151705900", "r151705902",
]);

export function isElevatedRoad(road: SliceRoad): boolean {
  return road.kind !== "corridor" && (road.layer ?? 0) >= 0 && (EXTENDED_BRIDGE_APPROACHES.has(road.id) ||
    Boolean(road.bridge && road.bridge !== "no") || (road.layer ?? 0) > 0);
}

/** OSM surface tags tint the shared grain texture so mapped paving reads
 * differently from asphalt without allocating a material per road. */
function mappedRoadSurfaceColor(surface: string | null | undefined): number {
  switch (surface?.toLowerCase()) {
    case "asphalt": return ASPHALT;
    case "paved": return 0x77766f;
    case "unpaved": return 0x80745f;
    case "concrete":
    case "concrete:plates": return 0x777974;
    case "paving_stones": return 0x89857c;
    case "sett":
    case "cobblestone": return 0x716c62;
    case "gravel":
    case "fine_gravel": return 0x81796b;
    case "ground":
    case "dirt":
    case "earth": return 0x806e55;
    case "compacted": return 0x77766d;
    case "wood": return 0x76614a;
    case "grass": return 0x61794f;
    case "metal": return 0x656d70;
    default: return ASPHALT;
  }
}

export interface RoadIntersection {
  x: number;
  z: number;
  roadIds: [string, string];
}

/**
 * Road intersections from the actual OSM polylines. Handles both shared
 * endpoints and T-junctions where one way meets another way mid-segment.
 * Grade-separated geometry is ignored when OSM bridge/layer tags show that
 * the roads occupy different vertical levels.
 */
export function findIntersections(roads: SliceRoad[], bounds?: BBox): RoadIntersection[] {
  const found = new Map<string, RoadIntersection>();
  // Crossing footways, cycleways and stairs do not create motor-traffic
  // junctions. Spatial bins keep dense city snapshots from degenerating
  // into an all-roads × all-segments comparison.
  const cellSize = 64;
  const cells = new Map<string, number[]>();
  const segments: { road: SliceRoad; a: [number, number]; b: [number, number] }[] = [];
  for (const road of roads) {
    if (/^(footway|pedestrian|path|steps|cycleway)$/i.test(road.kind)) continue;
    for (let i = 0; i + 1 < road.points.length; i++) {
      const a = road.points[i]!;
      const b = road.points[i + 1]!;
      if (bounds) {
        // Preserve the intersection tolerance on original segments at chunk edges.
        const padX = Math.abs(b[0] - a[0]) * 0.005;
        const padZ = Math.abs(b[1] - a[1]) * 0.005;
        if (Math.max(a[0], b[0]) + padX < bounds.minX || Math.min(a[0], b[0]) - padX > bounds.maxX ||
            Math.max(a[1], b[1]) + padZ < bounds.minZ || Math.min(a[1], b[1]) - padZ > bounds.maxZ) continue;
      }
      const index = segments.push({ road, a, b }) - 1;
      const cx0 = Math.floor(Math.min(a[0], b[0]) / cellSize);
      const cx1 = Math.floor(Math.max(a[0], b[0]) / cellSize);
      const cz0 = Math.floor(Math.min(a[1], b[1]) / cellSize);
      const cz1 = Math.floor(Math.max(a[1], b[1]) / cellSize);
      for (let cx = cx0; cx <= cx1; cx++) for (let cz = cz0; cz <= cz1; cz++) {
        const key = `${cx},${cz}`;
        const bucket = cells.get(key);
        if (bucket) bucket.push(index);
        else cells.set(key, [index]);
      }
    }
  }
  const checked = new Set<string>();
  for (const bucket of cells.values()) {
    for (let i = 0; i < bucket.length; i++) for (let j = i + 1; j < bucket.length; j++) {
      const ia = bucket[i]!;
      const ib = bucket[j]!;
      const pairKey = ia < ib ? `${ia}:${ib}` : `${ib}:${ia}`;
      if (checked.has(pairKey)) continue;
      checked.add(pairKey);
      const sa = segments[ia]!;
      const sb = segments[ib]!;
      const a = sa.road;
      const b = sb.road;
      if (a.id === b.id || Boolean(a.bridge) !== Boolean(b.bridge) || (a.layer ?? 0) !== (b.layer ?? 0)) continue;
      const rx = sa.b[0] - sa.a[0];
      const rz = sa.b[1] - sa.a[1];
      const sx = sb.b[0] - sb.a[0];
      const sz = sb.b[1] - sb.a[1];
      const denominator = rx * sz - rz * sx;
      if (Math.abs(denominator) < 1e-7) continue;
      const qx = sb.a[0] - sa.a[0];
      const qz = sb.a[1] - sa.a[1];
      const t = (qx * sz - qz * sx) / denominator;
      const u = (qx * rz - qz * rx) / denominator;
      if (t < -0.005 || t > 1.005 || u < -0.005 || u > 1.005) continue;
      const x = sa.a[0] + rx * Math.max(0, Math.min(1, t));
      const z = sa.a[1] + rz * Math.max(0, Math.min(1, t));
      let angle = Math.atan2(rx, rz) % Math.PI;
      if (angle < 0) angle += Math.PI;
      const axis = Math.round(angle / (Math.PI / 12));
      const key = `${Math.round(x * 2)},${Math.round(z * 2)}@${axis}`;
      if (!found.has(key)) found.set(key, { x, z, roadIds: [a.id, b.id] });
    }
  }
  return [...found.values()];
}

function outsideJunctions(points: [number, number][], zones: { x: number; z: number; radius: number }[]) {
  if (!zones.length) return [points];
  const runs: [number, number][][] = [];
  let run: [number, number][] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], length2 = dx * dx + dz * dz;
    if (length2 < 0.00001) continue;
    const point = (t: number): [number, number] => [a[0] + t * dx, a[1] + t * dz];
    const cuts: [number, number][] = [];
    for (const zone of zones) {
      const t = ((zone.x - a[0]) * dx + (zone.z - a[1]) * dz) / length2;
      const [x, z] = point(t);
      const inside = zone.radius ** 2 - (x - zone.x) ** 2 - (z - zone.z) ** 2;
      if (inside <= 0) continue;
      const dt = Math.sqrt(inside / length2);
      if (t + dt > 0 && t - dt < 1) cuts.push([Math.max(0, t - dt), Math.min(1, t + dt)]);
    }
    cuts.sort((l, r) => l[0] - r[0]);
    let start = 0;
    for (const [left, right] of cuts) {
      if (left > start + 0.0001) {
        if (run.length === 0) run.push(point(start));
        run.push(point(left));
      }
      if (run.length > 1) runs.push(run);
      run = [];
      start = Math.max(start, right);
    }
    if (start < 0.9999) {
      if (!run.length) run.push(point(start));
      run.push(b);
    }
  }
  if (run.length > 1) runs.push(run);
  return runs;
}

/**
 * Flat ribbon strip along a polyline (pure math, no THREE): per-vertex
 * averaged normals give clean miters at joints. Returns non-indexed
 * positions (two triangles per segment) at height `y`.
 */
export function polylineRibbon(
  points: [number, number][],
  width: number,
  y: number,
): { positions: Float32Array; count: number } {
  const half = width / 2;
  const clean: [number, number][] = [];
  for (const p of points) {
    const last = clean[clean.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.001) clean.push(p);
  }
  const n = clean.length;
  const positions = new Float32Array(Math.max(0, (n - 1) * 6 * 3));
  if (n < 2) return { positions, count: 0 };
  let v = 0;
  const offsetAt = (i: number, side: 1 | -1): [number, number] => {
    const p = clean[i]!;
    const prev = clean[Math.max(0, i - 1)]!;
    const next = clean[Math.min(n - 1, i + 1)]!;
    let inX = p[0] - prev[0];
    let inZ = p[1] - prev[1];
    let outX = next[0] - p[0];
    let outZ = next[1] - p[1];
    const inLength = Math.hypot(inX, inZ);
    const outLength = Math.hypot(outX, outZ);
    if (inLength < 1e-5) { inX = outX; inZ = outZ; }
    else { inX /= inLength; inZ /= inLength; }
    if (outLength < 1e-5) { outX = inX; outZ = inZ; }
    else { outX /= outLength; outZ /= outLength; }

    const inNormal: [number, number] = [-inZ * side, inX * side];
    const outNormal: [number, number] = [-outZ * side, outX * side];
    let mx = inNormal[0] + outNormal[0];
    let mz = inNormal[1] + outNormal[1];
    const miterLength = Math.hypot(mx, mz);
    if (miterLength < 1e-5) return [p[0] + outNormal[0] * half, p[1] + outNormal[1] * half];
    mx /= miterLength;
    mz /= miterLength;
    const denominator = Math.abs(mx * outNormal[0] + mz * outNormal[1]);
    // Correct for the angle bisector at turns, but cap the miter at twice
    // the half-width so hairpin bends cannot spike across nearby sidewalks.
    const scale = Math.min(half / Math.max(0.5, denominator), half * 2);
    return [p[0] + mx * scale, p[1] + mz * scale];
  };
  const leftOf = (i: number) => offsetAt(i, 1);
  const rightOf = (i: number) => offsetAt(i, -1);
  const tri = (a: [number, number], b: [number, number], c: [number, number]) => {
    positions[v++] = a[0];
    positions[v++] = y;
    positions[v++] = a[1];
    positions[v++] = b[0];
    positions[v++] = y;
    positions[v++] = b[1];
    positions[v++] = c[0];
    positions[v++] = y;
    positions[v++] = c[1];
  };
  for (let i = 0; i < n - 1; i++) {
    const l0 = leftOf(i);
    const r0 = rightOf(i);
    const l1 = leftOf(i + 1);
    const r1 = rightOf(i + 1);
    // Counterclockwise from above in the X/Z plane. The normal attribute
    // lights the mesh, but WebGL culls its back face using this vertex order.
    tri(l0, r1, r0);
    tri(l0, l1, r1);
  }
  return { positions, count: (n - 1) * 6 };
}

function ribbonGeometry(
  points: [number, number][],
  width: number,
  y: number,
  color: number,
): THREE.BufferGeometry | null {
  const { positions, count } = polylineRibbon(points, width, y);
  if (count === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const nrm = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) nrm[i * 3 + 1] = 1;
  geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
  // Local-origin UVs snapped to 3.2m tile grid keep asphalt/concrete grain crisp
  // and prevent Float32 UV precision shimmer at far-from-origin regions (x = 63,000m).
  const uvOriginX = Math.round((points[0]?.[0] ?? 0) / 3.2) * 3.2;
  const uvOriginZ = Math.round((points[0]?.[1] ?? 0) / 3.2) * 3.2;
  const uv = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    uv[i * 2] = (positions[i * 3]! - uvOriginX) / 3.2;
    uv[i * 2 + 1] = (positions[i * 3 + 2]! - uvOriginZ) / 3.2;
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  const col = new Float32Array(count * 3);
  const c = new THREE.Color(color);
  for (let i = 0; i < count; i++) {
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return geo;
}

/** Small deterministic tileable surface grain, generated locally at runtime. */
function surfaceTexture(kind: "asphalt" | "concrete"): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to create the road surface texture canvas");
  const image = context.createImageData(size, size);
  let seed = kind === "asphalt" ? 0x2e88a113 : 0x8d5a2f7b;
  const random = () => {
    seed = (Math.imul(seed ^ (seed >>> 15), seed | 1) + 0x6d2b79f5) | 0;
    return ((seed ^ (seed >>> 14)) >>> 0) / 4294967296;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const grain = Math.floor(random() * (kind === "asphalt" ? 33 : 19)) - (kind === "asphalt" ? 16 : 9);
      const joint = kind === "concrete" && (x % 64 < 2 || y % 64 < 2) ? -14 : 0;
      const value = Math.max(0, Math.min(255, (kind === "asphalt" ? 206 : 235) + grain + joint));
      image.data[i] = value;
      image.data[i + 1] = value;
      image.data[i + 2] = value;
      image.data[i + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  paintSurface(canvas, kind);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

// Two surface textures shared by live road materials. Their lifetime follows
// material disposal, including empty/clipped-away chunks and cancelled builds.
const roadDetailOptions = (kind: "asphalt" | "concrete") => kind === "asphalt"
  ? { strength: 2.4, grain: 0.04, baseRoughness: 0.86, aoDepth: 0.30, seed: 0xa5f1 }
  : { strength: 2.0, grain: 0.035, baseRoughness: 0.85, aoDepth: 0.37, seed: 0xc07c };
const roadSurfaces = new Map<string, { texture: THREE.CanvasTexture; detail: DetailMaps; refs: number; materials: Set<THREE.MeshStandardMaterial> }>();
function roadSurfaceMaterial(kind: "asphalt" | "concrete", roughness: number): THREE.MeshStandardMaterial {
  let entry = roadSurfaces.get(kind);
  if (!entry) {
    const texture = surfaceTexture(kind);
    // asphalt: fine aggregate relief, worn smoother patches; paving: joints and pitting
    const detail = detailMapsFromCanvas(texture.image as HTMLCanvasElement, roadDetailOptions(kind));
    entry = { texture, detail, refs: 0, materials: new Set() };
    entry.texture.userData.roadSurfaceShared = true;
    roadSurfaces.set(kind, entry);
    const heldEntry = entry;
    whenSurfaceReady(kind, () => {
      const canvas = heldEntry.texture.image as HTMLCanvasElement;
      if (!paintSurface(canvas, kind)) return;
      heldEntry.texture.needsUpdate = true;
      const next = detailMapsFromCanvas(canvas, roadDetailOptions(kind));
      disposeDetailMaps(heldEntry.detail);
      heldEntry.detail = next;
      const scale = kind === "asphalt" ? 0.8 : 0.7;
      for (const material of heldEntry.materials) {
        const { roughness, metalness } = material;
        applyDetailMaps(material, next, scale, 0.8);
        material.roughness = roughness;
        material.metalness = metalness;
      }
    });
  }
  entry.refs++;
  const held = entry;
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness,
    metalness: kind === "asphalt" ? 0.08 : 0.03,
    envMapIntensity: kind === "asphalt" ? 1.28 : 1.05,
    map: held.texture,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  applyDetailMaps(material, held.detail, kind === "asphalt" ? 1.15 : 0.9, 0.92);
  material.roughness = roughness / 0.92; // keep each road type's overall roughness
  registerWetPavement(material, kind === "concrete");
  held.materials.add(material);
  let released = false;
  material.addEventListener("dispose", () => {
    if (released) return;
    released = true;
    held.materials.delete(material);
    if (--held.refs === 0) {
      held.texture.dispose();
      disposeDetailMaps(held.detail);
      roadSurfaces.delete(kind);
    }
  });
  return material;
}

/** Offset a polyline sideways by `off` meters (for sidewalk strips). */
function offsetPolyline(points: [number, number][], off: number): [number, number][] {
  return points.map((p, i) => {
    const prev = points[Math.max(0, i - 1)]!;
    const next = points[Math.min(points.length - 1, i + 1)]!;
    let dx = next[0] - prev[0];
    let dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    return [p[0] + -dz * off, p[1] + dx * off];
  });
}

/** Build one merged mesh from a bucket of geometries, or null when empty. */
type RoadDetail = "full" | "simple";

function clipGeometryToRect(geometry: THREE.BufferGeometry, rect: BBox): THREE.BufferGeometry {
  const attrs = Object.entries(geometry.attributes);
  const position = geometry.getAttribute("position");
  const index = geometry.getIndex();
  const output = new Map(attrs.map(([name]) => [name, [] as number[]]));
  type Vertex = Record<string, number[]>;
  const read = (i: number): Vertex => Object.fromEntries(attrs.map(([name, attr]) => {
    const values = Array.from({ length: attr.itemSize }, (_, component) => attr.array[i * attr.itemSize + component]!);
    return [name, values];
  }));
  const interpolate = (a: Vertex, b: Vertex, t: number): Vertex => Object.fromEntries(attrs.map(([name]) => [
    name,
    a[name]!.map((value, component) => value + (b[name]![component]! - value) * t),
  ]));
  const clip = (polygon: Vertex[], axis: 0 | 2, bound: number, keepGreater: boolean): Vertex[] => {
    if (!polygon.length) return polygon;
    const result: Vertex[] = [];
    const inside = (v: Vertex) => keepGreater ? v.position![axis]! >= bound : v.position![axis]! <= bound;
    let previous = polygon[polygon.length - 1]!;
    let previousInside = inside(previous);
    for (const current of polygon) {
      const currentInside = inside(current);
      if (currentInside !== previousInside) {
        const a = previous.position![axis]!;
        const b = current.position![axis]!;
        const t = Math.abs(b - a) < 1e-12 ? 0 : (bound - a) / (b - a);
        result.push(interpolate(previous, current, t));
      }
      if (currentInside) result.push(current);
      previous = current;
      previousInside = currentInside;
    }
    return result;
  };
  const count = index?.count ?? position.count;
  for (let i = 0; i + 2 < count; i += 3) {
    const ids = index ? [index.getX(i), index.getX(i + 1), index.getX(i + 2)] : [i, i + 1, i + 2];
    const ax = position.getX(ids[0]!); const az = position.getZ(ids[0]!);
    const bx = position.getX(ids[1]!); const bz = position.getZ(ids[1]!);
    const cx = position.getX(ids[2]!); const cz = position.getZ(ids[2]!);
    const minX = Math.min(ax, bx, cx); const maxX = Math.max(ax, bx, cx);
    const minZ = Math.min(az, bz, cz); const maxZ = Math.max(az, bz, cz);
    if (maxX < rect.minX || minX > rect.maxX || maxZ < rect.minZ || minZ > rect.maxZ) continue;
    if (minX >= rect.minX && maxX <= rect.maxX && minZ >= rect.minZ && maxZ <= rect.maxZ) {
      const ay = position.getY(ids[0]!); const by = position.getY(ids[1]!); const cy = position.getY(ids[2]!);
      const ux = bx - ax; const uy = by - ay; const uz = bz - az;
      const vx = cx - ax; const vy = cy - ay; const vz = cz - az;
      if ((uy * vz - uz * vy) ** 2 + (uz * vx - ux * vz) ** 2 + (ux * vy - uy * vx) ** 2 < 1e-12) continue;
      for (const [name, attr] of attrs) {
        const values = output.get(name)!;
        for (const id of ids) {
          const offset = id * attr.itemSize;
          for (let component = 0; component < attr.itemSize; component++) values.push(attr.array[offset + component]!);
        }
      }
      continue;
    }
    let polygon = ids.map(read);
    polygon = clip(polygon, 0, rect.minX, true);
    polygon = clip(polygon, 0, rect.maxX, false);
    polygon = clip(polygon, 2, rect.minZ, true);
    polygon = clip(polygon, 2, rect.maxZ, false);
    for (let fan = 1; fan + 1 < polygon.length; fan++) {
      const triangle = [polygon[0]!, polygon[fan]!, polygon[fan + 1]!];
      const a = triangle[0]!.position!;
      const b = triangle[1]!.position!;
      const c = triangle[2]!.position!;
      const ux = b[0]! - a[0]!; const uy = b[1]! - a[1]!; const uz = b[2]! - a[2]!;
      const vx = c[0]! - a[0]!; const vy = c[1]! - a[1]!; const vz = c[2]! - a[2]!;
      const cx = uy * vz - uz * vy; const cy = uz * vx - ux * vz; const cz = ux * vy - uy * vx;
      if (cx * cx + cy * cy + cz * cz < 1e-12) continue;
      for (const vertex of triangle) for (const [name] of attrs) output.get(name)!.push(...vertex[name]!);
    }
  }
  const clipped = new THREE.BufferGeometry();
  for (const [name, attr] of attrs) {
    const values = output.get(name)!;
    if (name === "normal") {
      for (let i = 0; i + 2 < values.length; i += 3) {
        const length = Math.hypot(values[i]!, values[i + 1]!, values[i + 2]!);
        if (length > 1e-8) {
          values[i] = values[i]! / length;
          values[i + 1] = values[i + 1]! / length;
          values[i + 2] = values[i + 2]! / length;
        }
      }
    }
    clipped.setAttribute(name, new THREE.Float32BufferAttribute(values, attr.itemSize));
  }
  return clipped;
}

function mergedMesh(
  bucket: THREE.BufferGeometry[],
  mat: THREE.Material,
  clipRect?: BBox,
): THREE.Mesh | null {
  const releaseMaterial = () => {
    const material = mat as THREE.MeshStandardMaterial;
    if (!material.map?.userData.roadSurfaceShared) material.map?.dispose();
    mat.dispose();
  };
  if (bucket.length === 0) {
    releaseMaterial();
    return null;
  }
  let merged = mergeGeometries(bucket, false);
  for (const geometry of bucket) geometry.dispose();
  bucket.length = 0;
  if (!merged) {
    releaseMaterial();
    return null;
  }
  if (clipRect) {
    const clipped = clipGeometryToRect(merged, clipRect);
    merged.dispose();
    merged = clipped;
    if (merged.getAttribute("position").count === 0) {
      merged.dispose();
      releaseMaterial();
      return null;
    }
  }
  merged.computeBoundingBox();
  const box = merged.boundingBox;
  const ox = box ? Math.round((box.min.x + box.max.x) * 0.5) : 0;
  const oz = box ? Math.round((box.min.z + box.max.z) * 0.5) : 0;
  if (ox !== 0 || oz !== 0) {
    merged.translate(-ox, 0, -oz);
  }
  const mesh = new THREE.Mesh(merged, mat);
  if (ox !== 0 || oz !== 0) {
    mesh.position.set(ox, 0, oz);
    mesh.updateMatrix();
  }
  mesh.matrixAutoUpdate = false;
  return mesh;
}

/**
 * Build the whole slice road network: merged asphalt, sidewalk, curb,
 * crossing-ramp, and marking meshes.
 */
export function* buildRoadSteps(
  city: SliceCity,
  options: { clipRect?: BBox; detail?: RoadDetail } = {},
): Generator<void, THREE.Group> {
  const group = new THREE.Group();
  const asphalt: THREE.BufferGeometry[] = [];
  const sidewalks: THREE.BufferGeometry[] = [];
  const sidewalkJoints: THREE.BufferGeometry[] = [];
  const curbs: THREE.BufferGeometry[] = [];
  const markings: THREE.BufferGeometry[] = [];
  const ramps: THREE.BufferGeometry[] = [];
  const tactilePaving: THREE.BufferGeometry[] = [];
  const tactileBumpPositions: THREE.Vector3[] = [];
  // A malformed optional OSM feature must not poison merged buffers for an
  // entire streamed city tile. Valid source ways remain untouched.
  const validRoads = city.roads.filter((road) => road.kind !== "corridor" && (road.layer ?? 0) === 0 && !isElevatedRoad(road) && road.points.length >= 2 && road.points.every(([x, z]) => Number.isFinite(x) && Number.isFinite(z)));
  const byId = new Map(validRoads.map((r) => [r.id, r]));
  // Out-of-range geometry: clip every road to the render bounds (slice
  // bbox + 100 m). Intersections are computed from the ORIGINAL ways and
  // then filtered to the bounds, so clipped endpoints (rect crossings)
  // can never invent a crossing.
  const fullBounds = sliceRenderBounds(city);
  const clipRect = options.clipRect;
  const featureBounds = clipRect ? {
    minX: Math.max(fullBounds.minX, clipRect.minX), maxX: Math.min(fullBounds.maxX, clipRect.maxX),
    minZ: Math.max(fullBounds.minZ, clipRect.minZ), maxZ: Math.min(fullBounds.maxZ, clipRect.maxZ),
  } : fullBounds;
  // Generate ribbon cross-sections beyond the tile edge, then clip triangles
  // back to the exact tile so sidewalks and kerbs do not get shaved at seams.
  const roadMargin = 12;
  const bounds = clipRect ? {
    minX: Math.max(fullBounds.minX, clipRect.minX - roadMargin), maxX: Math.min(fullBounds.maxX, clipRect.maxX + roadMargin),
    minZ: Math.max(fullBounds.minZ, clipRect.minZ - roadMargin), maxZ: Math.min(fullBounds.maxZ, clipRect.maxZ + roadMargin),
  } : fullBounds;
  const fullDetail = options.detail !== "simple";
  const inBounds = (x: number, z: number) =>
    x >= featureBounds.minX - roadMargin && x <= featureBounds.maxX + roadMargin &&
    z >= featureBounds.minZ - roadMargin && z <= featureBounds.maxZ + roadMargin;
  const localRoads = clipRect
    ? validRoads.filter((road) => clipPolylineToRect(road.points, bounds).length > 0)
    : validRoads;
  // Reuse one topological pass for both junction markings and the zebra
  // crossings below. Markings stop at the junction apron instead of
  // continuing through the crossing as uninterrupted lane lines.
  const intersections = fullDetail ? findIntersections(localRoads, clipRect ? {
    minX: featureBounds.minX - roadMargin, maxX: featureBounds.maxX + roadMargin,
    minZ: featureBounds.minZ - roadMargin, maxZ: featureBounds.maxZ + roadMargin,
  } : undefined).filter((ix) => inBounds(ix.x, ix.z)) : [];
  const insideJunction = (road: SliceRoad, x: number, z: number, radius: number) =>
    intersections.some((ix) => ix.roadIds.includes(road.id) && Math.hypot(ix.x - x, ix.z - z) < radius);

  for (const road of localRoads) {
    yield;
    if (road.points.length < 2) continue;
    const w = roadWidth(road.kind, road.widthM);
    const pavedFootway = /^(footway|pedestrian|steps)$/.test(road.kind)
      && !/^(asphalt|wood|dirt|earth|ground|gravel|fine_gravel|grass|compacted)$/.test(road.surface ?? "");
    const sharedPaving = !road.surface && road.kind === "living_street";
    for (const run of clipPolylineToRect(road.points, bounds)) {
      // Footways sit above grass/parks (0.019) but BELOW motor asphalt (ROAD_Y = 0.036)
      // so a wide pedestrian crossing/plaza ribbon NEVER blankets over a highway carriageway!
      const g = ribbonGeometry(run, w, pavedFootway ? ROAD_Y - 0.008 : ROAD_Y, pavedFootway ? SIDEWALK : mappedRoadSurfaceColor(sharedPaving ? "paving_stones" : road.surface));
      if (g) (pavedFootway ? sidewalks : asphalt).push(g);
      const sw = sidewalkWidth(road.kind);
      if (sw > 0) {
        const off = w / 2 + sw / 2;
        const junctions = intersections.filter((junction) => junction.roadIds.includes(road.id)).map((junction) => {
          const other = byId.get(junction.roadIds.find((id) => id !== road.id) ?? "");
          const halfCrossing = (other ? roadWidth(other.kind, other.widthM) : 5) / 2 + sw / 2 + 0.5;
          return { ...junction, radius: Math.hypot(off, halfCrossing) };
        });
        for (const side of [1, -1]) {
          const strip = offsetPolyline(run, off * side);
          for (const span of outsideJunctions(strip, junctions)) {
            const geometry = ribbonGeometry(span, sw, SIDEWALK_Y, SIDEWALK);
            if (geometry) sidewalks.push(geometry);
          }
          // Concrete paving slabs get transverse joints at 4 m intervals.
          // Their direction follows the actual road polyline and sidewalk offset.
          for (let i = 0; fullDetail && i < strip.length - 1; i++) {
            const a = strip[i]!;
            const b = strip[i + 1]!;
            const dx = b[0] - a[0];
            const dz = b[1] - a[1];
            const length = Math.hypot(dx, dz);
            if (length < 4) continue;
            const ux = dx / length;
            const uz = dz / length;
            for (let distance = 4; distance < length; distance += 4) {
              const cx = a[0] + ux * distance;
              const cz = a[1] + uz * distance;
              if (junctions.some((junction) => Math.hypot(junction.x - cx, junction.z - cz) < junction.radius)) continue;
              const nx = -uz * sw / 2;
              const nz = ux * sw / 2;
              const joint = ribbonGeometry([[cx - nx, cz - nz], [cx + nx, cz + nz]], 0.035, SIDEWALK_Y + 0.002, 0x969791);
              if (joint) sidewalkJoints.push(joint);
            }
          }
          const curb = offsetPolyline(run, (w / 2 + 0.08) * side);
          for (const span of outsideJunctions(curb, junctions)) {
            const geometry = ribbonGeometry(span, 0.18, SIDEWALK_Y + 0.08, CURB_STONE);
            if (geometry) curbs.push(geometry);
          }
        }
      }
      // Crisp white roadside edge lines on major arteries & highways (Shenzhen boulevard look)
      if (fullDetail && /^(motorway|trunk|primary|secondary)$/.test(road.kind) && w >= 8) {
        const junctions = intersections.filter((junction) => junction.roadIds.includes(road.id)).map((junction) => {
          const other = byId.get(junction.roadIds.find((id) => id !== road.id) ?? "");
          const halfCrossing = (other ? roadWidth(other.kind, other.widthM) : 5) / 2 + 2.8;
          return { ...junction, radius: Math.hypot(w / 2, halfCrossing) };
        });
        for (const side of [1, -1]) {
          const edge = offsetPolyline(run, (w / 2 - 0.24) * side);
          for (const span of outsideJunctions(edge, junctions)) {
            const edgePaint = ribbonGeometry(span, 0.13, MARKING_Y + 0.001, MARKING);
            if (edgePaint) markings.push(edgePaint);
          }
        }
        // Wide two-way boulevards (>= 13m) get a manicured green central median strip with stone edging
        if (!road.oneway && w >= 13) {
          for (const span of outsideJunctions(run, junctions)) {
            const medianBase = ribbonGeometry(span, 1.35, ROAD_Y + 0.09, CURB_STONE);
            if (medianBase) curbs.push(medianBase);
            const medianGreen = ribbonGeometry(span, 1.05, ROAD_Y + 0.14, MEDIAN_GRASS);
            if (medianGreen) curbs.push(medianGreen);
          }
        }
      }
      // Dashed center line on primary / secondary (3 m dash, 3 m gap).
      if (fullDetail && !road.oneway && (road.kind === "primary" || road.kind === "secondary" || (road.lanes ?? 0) >= 2)) {
        for (let i = 0; i < run.length - 1; i++) {
          const a = run[i]!;
          const b = run[i + 1]!;
          const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const dx = (b[0] - a[0]) / (segLen || 1);
          const dz = (b[1] - a[1]) / (segLen || 1);
          let s = 0;
          while (s < segLen) {
            const dashLen = Math.min(3, segLen - s);
            const p0: [number, number] = [a[0] + dx * s, a[1] + dz * s];
            const p1: [number, number] = [a[0] + dx * (s + dashLen), a[1] + dz * (s + dashLen)];
            const mx = (p0[0] + p1[0]) / 2;
            const mz = (p0[1] + p1[1]) / 2;
            if (!insideJunction(road, mx, mz, w / 2 + 2.5)) {
              const mg = ribbonGeometry([p0, p1], 0.15, MARKING_Y, CENTER_LINE);
              if (mg) markings.push(mg);
            }
            s += 6;
          }
        }
      }
      // OSM explicitly records lane counts on the major roads in this
      // slice. Add the internal lane separators at their measured offsets;
      // residential/service ways have no lane count and remain unmarked.
      const laneCount = Math.floor(Number(road.lanes ?? 0));
      if (fullDetail && laneCount >= 2 && laneCount <= 12) {
        for (let lane = 1; lane < laneCount; lane++) {
          const offset = w * (lane / laneCount - 0.5);
          if (!road.oneway && Math.abs(offset) < 0.005) continue;
          const boundary = offsetPolyline(run, offset);
          for (let i = 0; i < boundary.length - 1; i++) {
            const a = boundary[i]!;
            const b = boundary[i + 1]!;
            const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
            const dx = (b[0] - a[0]) / (length || 1);
            const dz = (b[1] - a[1]) / (length || 1);
            for (let start = 0; start < length; start += 6) {
              const end = Math.min(length, start + 3);
              const p0: [number, number] = [a[0] + dx * start, a[1] + dz * start];
              const p1: [number, number] = [a[0] + dx * end, a[1] + dz * end];
              const mx = (p0[0] + p1[0]) / 2;
              const mz = (p0[1] + p1[1]) / 2;
              if (!insideJunction(road, mx, mz, w / 2 + 2.5)) {
                const separator = ribbonGeometry([p0, p1], 0.11, MARKING_Y + 0.001, MARKING);
                if (separator) markings.push(separator);
              }
            }
          }
        }
      }
    }
  }

  // Zebra crossings at intersections: stripes across the wider road,
  // perpendicular to its direction at the crossing point.
  const addTactileStrip = (
    center: [number, number, number],
    across: [number, number],
    along: [number, number],
    width: number,
    depth: number,
  ) => {
    const corner = (u: number, v: number): [number, number, number] => [
      center[0] + across[0] * u + along[0] * v,
      center[1],
      center[2] + across[1] * u + along[1] * v,
    ];
    const a = corner(-width / 2, -depth / 2);
    const b = corner(width / 2, -depth / 2);
    const c = corner(width / 2, depth / 2);
    const d = corner(-width / 2, depth / 2);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
    geometry.computeVertexNormals();
    tactilePaving.push(geometry);
    // Raised warning studs: evenly spaced in the actual crossing-aligned
    // strip so the patch reads as tactile paving instead of a flat decal.
    const columns = Math.max(1, Math.floor(width / 0.3));
    const rows = Math.max(1, Math.floor(depth / 0.3));
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const u = (column + 0.5) / columns * width - width / 2;
        const v = (row + 0.5) / rows * depth - depth / 2;
        const [x, y, z] = corner(u, v);
        tactileBumpPositions.push(new THREE.Vector3(x, y + 0.018, z));
      }
    }
  };
  const crossingCenters: { x: number; z: number; direction: [number, number]; width: number }[] = [];
  const addPedestrianCrossing = (road: SliceRoad, x: number, z: number, dir: [number, number], approach = false) => {
    const width = roadWidth(road.kind, road.widthM);
    const normal: [number, number] = [-dir[1], dir[0]];
    if (crossingCenters.some((p) => {
      const dx = p.x - x, dz = p.z - z;
      if (dx * dx + dz * dz < 2.5 ** 2) return true;
      const alignment = Math.abs(p.direction[0] * dir[0] + p.direction[1] * dir[1]);
      return alignment > 0.93 && Math.abs(dx * dir[0] + dz * dir[1]) < 5.5
        && Math.abs(dx * normal[0] + dz * normal[1]) < Math.min(width, p.width) * 0.38;
    })) return;
    crossingCenters.push({ x, z, direction: dir, width });
    const crossingDepth = width >= 10 ? 3.4 : 2.6;
    const stripes = Math.max(2, Math.floor((width - 0.28) / 0.72));
    const step = (width - 0.3) / stripes;
    const point = (across: number, along: number, y: number): [number, number, number] =>
      [x + normal[0] * across + dir[0] * along, y, z + normal[1] * across + dir[1] * along];
    for (let stripe = 0; stripe < stripes; stripe++) {
      const across = (stripe - (stripes - 1) / 2) * step;
      const a = point(across, -crossingDepth / 2, 0);
      const b = point(across, crossingDepth / 2, 0);
      const paint = ribbonGeometry([[a[0], a[2]], [b[0], b[2]]], Math.min(0.42, step * 0.56), MARKING_Y + 0.003, MARKING);
      if (paint) markings.push(paint);
    }
    if (approach) {
      const incomingSide = road.oneway ? 0 : 1;
      const a = point(incomingSide ? 0.2 : -width / 2 + 0.16, crossingDepth / 2 + 1.25, 0);
      const b = point(width / 2 - 0.16, crossingDepth / 2 + 1.25, 0);
      const line = ribbonGeometry([[a[0], a[2]], [b[0], b[2]]], 0.24, MARKING_Y + 0.003, MARKING);
      if (line) markings.push(line);
      // Paint crisp white directional straight arrows (↑) in each incoming lane before the stop line
      const laneW = 3.2;
      const startU = incomingSide ? 0.4 : -width / 2 + 0.35;
      const endU = width / 2 - 0.35;
      const laneSpan = endU - startU;
      const arrowCount = Math.max(1, Math.min(4, Math.floor(laneSpan / laneW)));
      for (let li = 0; li < arrowCount; li++) {
        const u = startU + ((li + 0.5) / arrowCount) * laneSpan;
        const shaftRear = point(u, crossingDepth / 2 + 6.4, 0);
        const shaftFront = point(u, crossingDepth / 2 + 3.9, 0);
        const shaft = ribbonGeometry([[shaftRear[0], shaftRear[2]], [shaftFront[0], shaftFront[2]]], 0.22, MARKING_Y + 0.003, MARKING);
        if (shaft) markings.push(shaft);
        const tip = point(u, crossingDepth / 2 + 3.2, 0);
        const wingL = point(u - 0.52, crossingDepth / 2 + 4.35, 0);
        const wingR = point(u + 0.52, crossingDepth / 2 + 4.35, 0);
        const headL = ribbonGeometry([[wingL[0], wingL[2]], [tip[0], tip[2]]], 0.20, MARKING_Y + 0.003, MARKING);
        const headR = ribbonGeometry([[wingR[0], wingR[2]], [tip[0], tip[2]]], 0.20, MARKING_Y + 0.003, MARKING);
        if (headL) markings.push(headL);
        if (headR) markings.push(headR);
      }
    }
    const sidewalk = sidewalkWidth(road.kind);
    if (sidewalk <= 0) return;
    const rampLength = Math.min(1.25, sidewalk * 0.63);
    const half = Math.min(0.95, crossingDepth / 2);
    const inner = width / 2 + 0.025;
    const outer = inner + rampLength;
    for (const side of [-1, 1]) {
      const a = point(side * inner, -half, ROAD_Y + 0.006);
      const b = point(side * inner, half, ROAD_Y + 0.006);
      const c = point(side * outer, half, SIDEWALK_Y + 0.018);
      const d = point(side * outer, -half, SIDEWALK_Y + 0.018);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
      geometry.computeVertexNormals();
      ramps.push(geometry);
      addTactileStrip(
        point(side * (outer + 0.24), 0, SIDEWALK_Y + 0.021),
        dir, normal, 1.55, Math.min(0.42, sidewalk - rampLength),
      );
    }
  };
  // Give mapped crossings priority over inferred markings on junction approaches.
  const mappedCrossings = (city.fixtures ?? []).filter((fixture) => fixture.kind === "crossing");
  for (const crossing of mappedCrossings) {
    const [x, z] = crossing.position;
    if (!fullDetail || !inBounds(x, z)) continue;
    yield;
    let nearest: { road: SliceRoad; a: [number, number]; b: [number, number]; distance: number; t: number } | null = null;
    for (const road of localRoads) {
      if (/footway|pedestrian|path|steps|cycleway/i.test(road.kind)) continue;
      for (let i = 0; i + 1 < road.points.length; i++) {
        const a = road.points[i]!;
        const b = road.points[i + 1]!;
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const len2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / len2));
        const distance = Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t));
        if (!nearest || distance < nearest.distance) nearest = { road, a, b, distance, t };
      }
    }
    if (!nearest || nearest.distance > 12) continue;
    const { road, a, b, t } = nearest;
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const dir: [number, number] = [(b[0] - a[0]) / segLen, (b[1] - a[1]) / segLen];
    addPedestrianCrossing(road, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, dir);
  }

  // A crossing belongs across one approach lane outside the conflict area.
  // Driveways and link ramps only get crossings when the map marks one.
  const eligibleJunctionRoad = /^(primary|secondary|tertiary|residential|unclassified)$/;
  for (const ix of intersections) {
    yield;
    const a = byId.get(ix.roadIds[0]);
    const b = byId.get(ix.roadIds[1]);
    if (!a || !b || !eligibleJunctionRoad.test(a.kind) || !eligibleJunctionRoad.test(b.kind)) continue;
    for (const [road, crossRoad] of [[a, b], [b, a]] as const) {
      const offset = roadWidth(crossRoad.kind, crossRoad.widthM) / 2 + 3.1;
      for (let i = 1; i < road.points.length; i++) {
        const start = road.points[i - 1]!;
        const end = road.points[i]!;
        const dx = end[0] - start[0], dz = end[1] - start[1];
        const length = Math.hypot(dx, dz);
        if (length < 0.1) continue;
        const dir: [number, number] = [dx / length, dz / length];
        const fromStart = (ix.x - start[0]) * dir[0] + (ix.z - start[1]) * dir[1];
        if (fromStart < -0.2 || fromStart > length + 0.2 ||
          Math.abs((ix.x - start[0]) * dir[1] - (ix.z - start[1]) * dir[0]) > 0.3) continue;
        for (const side of [-1, 1]) {
          if (side < 0 ? fromStart < offset + 1.8 : length - fromStart < offset + 1.8) continue;
          const x = ix.x + side * offset * dir[0], z = ix.z + side * offset * dir[1];
          // A divided road can contribute several intersections a few metres
          // apart. Existing marked crossings already serve this approach.
          if (mappedCrossings.some(({ position: [px, pz] }) => Math.hypot(px - x, pz - z) < 7.5)) continue;
          addPedestrianCrossing(road, x, z, [side * dir[0], side * dir[1]], !road.oneway || Math.sign(road.oneway) !== side);
        }
      }
    }
  }

  const aMesh = asphalt.length ? mergedMesh(asphalt, roadSurfaceMaterial("asphalt", 0.94), clipRect) : null;
  const sMesh = sidewalks.length ? mergedMesh(sidewalks, roadSurfaceMaterial("concrete", 1), clipRect) : null;
  const sidewalkJointMesh = mergedMesh(sidewalkJoints, new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), clipRect);
  const cMesh = mergedMesh(curbs, new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.92 }), clipRect);
  const mMesh = mergedMesh(markings, new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), clipRect);
  const rampMesh = mergedMesh(ramps, new THREE.MeshStandardMaterial({ color: 0xb9b7ae, roughness: 0.95, side: THREE.DoubleSide }), clipRect);
  const tactileMesh = mergedMesh(tactilePaving, new THREE.MeshStandardMaterial({ color: 0xc7b891, roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), clipRect);
  if (tactileBumpPositions.length > 0) {
    const geometry = new THREE.SphereGeometry(0.035, 6, 4);
    const material = new THREE.MeshStandardMaterial({ color: 0xc7b891, roughness: 0.95 });
    const bumpPositions = clipRect
      ? tactileBumpPositions.filter((p) => p.x >= clipRect.minX && p.x <= clipRect.maxX && p.z >= clipRect.minZ && p.z <= clipRect.maxZ)
      : tactileBumpPositions;
    if (bumpPositions.length > 0) {
      const bumps = new THREE.InstancedMesh(geometry, material, bumpPositions.length);
      const transform = new THREE.Object3D();
      bumpPositions.forEach((position, index) => {
        transform.position.copy(position);
        transform.scale.set(0.82, 0.42, 0.82);
        transform.updateMatrix();
        bumps.setMatrixAt(index, transform.matrix);
      });
      bumps.instanceMatrix.needsUpdate = true;
      bumps.castShadow = false;
      bumps.receiveShadow = false;
      group.add(bumps);
    } else {
      geometry.dispose();
      material.dispose();
    }
  }
  if (aMesh) group.add(aMesh);
  if (sMesh) group.add(sMesh);
  if (sidewalkJointMesh) group.add(sidewalkJointMesh);
  if (cMesh) group.add(cMesh);
  if (mMesh) { mMesh.name = "road-paint"; group.add(mMesh); }
  if (rampMesh) group.add(rampMesh);
  if (tactileMesh) { tactileMesh.name = "crossing-warning-paving"; group.add(tactileMesh); }
  group.userData = {
    kind: "world2-roads",
    coverageRoads: aMesh !== null,
    roadCount: localRoads.length,
    intersections: intersections.length,
    renderBounds: bounds,
  };
  const ownedMaterials = new Set<THREE.Material>();
  group.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) ownedMaterials.add(material);
  });
  group.userData.ownedMaterials = [...ownedMaterials];
  return group;
}

export function buildRoads(
  city: SliceCity,
  options: { clipRect?: BBox; detail?: RoadDetail } = {},
): THREE.Group {
  const steps = buildRoadSteps(city, options);
  let result = steps.next();
  while (!result.done) result = steps.next();
  return result.value;
}

/** Free a group built by `buildRoads` (geometries AND its own materials). */
export function disposeRoads(group: THREE.Group): void {
  const mats = new Set<THREE.Material>();
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[];
      const list = Array.isArray(mat) ? mat : [mat];
      for (const material of list) {
        if (!material) continue;
        const textured = material as THREE.MeshStandardMaterial;
        if (!textured.map?.userData.roadSurfaceShared) textured.map?.dispose();
        mats.add(material);
      }
    }
  });
  for (const m of mats) m.dispose();
  group.removeFromParent();
}
