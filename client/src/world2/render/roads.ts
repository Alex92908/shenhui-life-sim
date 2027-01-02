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
import { paintSurface } from "./surfaceKit";
import { registerWetPavement } from "./wetPavement";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { latLonToEnu, type SliceCity, type SliceRoad } from "../cityData";
import type { BBox } from "./buildings";
import { tunnelChains } from "../data/tunnelInventory";

// A short open cut joining two portals may retain a negative OSM layer
// (e.g. Lin Cheung Road). It still needs pavement between the two mouths.
const mouths = new Map<string, number>();
for (const chain of tunnelChains) {
  mouths.set(chain.points[0]!.join(","),chain.lanes);
  mouths.set(chain.points.at(-1)!.join(","),chain.lanes);
}
// Bore profiles meet the street datum at the exact first and last
// vertices only. A crossing above a bore must keep its own elevation.
export function isMotorTunnelMouth(point: readonly [number,number]) {
  return mouths.has(point.join(","));
}
export function tunnelConnectorWidth(road: SliceRoad) {
  if ((road.layer ?? 0)>=0 || road.bridge || (road.tunnel && road.tunnel!=="no") ||
      !/^(primary|secondary|tertiary|trunk|motorway|residential|unclassified|service)(_link)?$/.test(road.kind) ||
      road.points.length<2) return null;
  const a=mouths.get(road.points[0]!.join(","));
  const b=mouths.get(road.points.at(-1)!.join(","));
  // CWB eastbound changes from layer -1 to street level 21 m beyond
  // the portal. Only accept an open ramp with its low end at the bore.
  const ramp = road.layer === -1 && (road.kind === "motorway" || road.kind === "trunk")
    && road.lanes != null && road.lanes > 0
    && ((road.incline === "up" && a) || (road.incline === "down" && b));
  const lanes = a && b ? Math.min(a,b) : ramp ? road.lanes : null;
  if (!lanes) return null;
  let distance=0;
  for (let i=1;i<road.points.length;i++) {
    const [x,z]=road.points[i]!,[u,v]=road.points[i-1]!;
    distance+=Math.hypot(x-u,z-v);
  }
  return distance<=100 ? road.widthM ?? lanes*3.4+1 : null;
}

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

const ASPHALT = 0xc6cad0;
const SIDEWALK = 0xd2d4d0;
const MARKING = 0xf5f7fa;
const CENTER_LINE = 0xf4ce4a;
const CURB_STONE = 0x7e838b;
const TACTILE_YELLOW = 0xdab43c;

/** Layer heights above the ground plane (y = 0): stacked to avoid z-fighting. */
export const ROAD_Y = 0.042;
export const SIDEWALK_Y = 0.054;
export const MARKING_Y = 0.056;

// The short mapped ground links at Tai Po Road form the approach to
// the interchange. Start and end the grades at adjoining street nodes.
// Jordan Road uses the same continuous approach across its short mapped ways.
const EXTENDED_BRIDGE_APPROACHES = new Set([
  // 盐港东 A is an open ramp from 惠深沿海高速 to the A/F split.
  // Its negative layer orders a crossing. It has no tunnel tag.
  "r940329438",
  // Keep the approach of the crossing motorway on the same grade as its
  // upper deck. Starting the incline on the span blocks the A ramp below.
  "r700447497",
  "r157931309", "r868844365",
  "r1387278571", "r1387278563", "r102640408",
  "r151706011", "r151706016", "r151706012", "r1489776284", "r151705900", "r151705902",
]);

export function isElevatedRoad(road: SliceRoad): boolean {
  if (road.kind === "corridor" || (road.tunnel && road.tunnel !== "no")) return false;
  // Layer orders crossing ways relative to each other. A mapped bridge can
  // sit below a flyover and still needs its own road surface and collision.
  return Boolean(road.bridge && road.bridge !== "no") ||
    EXTENDED_BRIDGE_APPROACHES.has(road.id) || (road.layer ?? 0) > 0;
}

/** Split viaduct ways describe individual carriageways, not a full two-way boulevard. */
export function carriagewayWidth(road: SliceRoad): number {
  // Guangzhou Haixin Bridge fast and scenic walks share the physical deck
  // planner. Use documented widths where the mapped paths have none.
  if (road.widthM == null && road.kind === "footway" && isElevatedRoad(road)) {
    if (road.osmId === 1024168459) return 6;
    if (road.osmId === 1024168461) return 5;
  }
  const width = roadWidth(road.kind, road.widthM);
  if (road.widthM != null || !road.oneway || !isElevatedRoad(road) ||
      !road.lanes || road.lanes < 1 || !/^(primary|secondary|tertiary|trunk|motorway)(_link)?$/.test(road.kind)) return width;
  return Math.min(width, 1.1 + 3.4 * road.lanes);
}

/** OSM surface tags tint the shared grain texture so mapped paving reads
 * differently from asphalt without allocating a material per road. */
function mappedRoadSurfaceColor(surface: string | null | undefined): number {
  switch (surface?.toLowerCase()) {
    case "asphalt": return ASPHALT;
    case "paved": return 0xced1d4;
    case "unpaved": return 0xb4a892;
    case "concrete":
    case "concrete:plates": return 0xd6d8d4;
    case "paving_stones": return 0xd2cec4;
    case "sett":
    case "cobblestone": return 0xb8b2a6;
    case "gravel":
    case "fine_gravel": return 0xc2baac;
    case "ground":
    case "dirt":
    case "earth": return 0xb09c80;
    case "compacted": return 0xc6c5bc;
    case "wood": return 0xa68c70;
    case "grass": return 0x8ea87a;
    case "metal": return 0xa8b0b4;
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
      const pairIds = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
      const key = `${pairIds}@${Math.round(x)},${Math.round(z)}`;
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

/**
 * 3D extruded curb / median Jersey barrier ribbon with top cap, vertical side walls,
 * and endcaps (real directional normals so sunlight & ambient shadow define the 3D relief).
 */
function extrudedRibbonGeometry(
  points: [number, number][],
  width: number,
  bottomY: number,
  topY: number,
  topColor: number,
  sideColor: number,
): THREE.BufferGeometry | null {
  const clean: [number, number][] = [];
  for (const p of points) {
    const last = clean[clean.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.01) clean.push(p);
  }
  const n = clean.length;
  if (n < 2 || topY <= bottomY) return null;
  const leftPts = offsetPolyline(clean, width * 0.5);
  const rightPts = offsetPolyline(clean, -width * 0.5);
  // Per segment: top (2 tris) + left wall (2 tris) + right wall (2 tris) = 18 verts; plus 2 endcaps (12 verts)
  const totalVerts = (n - 1) * 18 + 12;
  const pos = new Float32Array(totalVerts * 3);
  const nrm = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const col = new Float32Array(totalVerts * 3);
  const cTop = new THREE.Color(topColor);
  const cSide = new THREE.Color(sideColor);
  const uvOx = Math.round((clean[0]![0]) / 3.2) * 3.2;
  const uvOz = Math.round((clean[0]![1]) / 3.2) * 3.2;
  let vi = 0;
  const pushV = (x: number, y: number, z: number, nx: number, ny: number, nz: number, c: THREE.Color) => {
    pos[vi * 3] = x;
    pos[vi * 3 + 1] = y;
    pos[vi * 3 + 2] = z;
    nrm[vi * 3] = nx;
    nrm[vi * 3 + 1] = ny;
    nrm[vi * 3 + 2] = nz;
    uvs[vi * 2] = (x - uvOx) / 3.2;
    uvs[vi * 2 + 1] = (ny > 0.5 ? (z - uvOz) : y) / 3.2;
    col[vi * 3] = c.r;
    col[vi * 3 + 1] = c.g;
    col[vi * 3 + 2] = c.b;
    vi++;
  };
  const pushQuad = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    dx: number, dy: number, dz: number,
    nx: number, ny: number, nz: number,
    c: THREE.Color,
  ) => {
    pushV(ax, ay, az, nx, ny, nz, c);
    pushV(bx, by, bz, nx, ny, nz, c);
    pushV(cx, cy, cz, nx, ny, nz, c);
    pushV(ax, ay, az, nx, ny, nz, c);
    pushV(cx, cy, cz, nx, ny, nz, c);
    pushV(dx, dy, dz, nx, ny, nz, c);
  };
  for (let i = 0; i < n - 1; i++) {
    const l0 = leftPts[i]!, l1 = leftPts[i + 1]!;
    const r0 = rightPts[i]!, r1 = rightPts[i + 1]!;
    // Top face (+Y, CCW from above: l0 -> r1 -> r0, l0 -> l1 -> r1)
    pushV(l0[0], topY, l0[1], 0, 1, 0, cTop);
    pushV(r1[0], topY, r1[1], 0, 1, 0, cTop);
    pushV(r0[0], topY, r0[1], 0, 1, 0, cTop);
    pushV(l0[0], topY, l0[1], 0, 1, 0, cTop);
    pushV(l1[0], topY, l1[1], 0, 1, 0, cTop);
    pushV(r1[0], topY, r1[1], 0, 1, 0, cTop);

    const sdx = clean[i + 1]![0] - clean[i]![0];
    const sdz = clean[i + 1]![1] - clean[i]![1];
    const slen = Math.hypot(sdx, sdz) || 1;
    const lnx = -sdz / slen, lnz = sdx / slen;
    // Left wall (outward normal = lnx, 0, lnz)
    pushQuad(l0[0], bottomY, l0[1], l0[0], topY, l0[1], l1[0], topY, l1[1], l1[0], bottomY, l1[1], lnx, 0, lnz, cSide);
    // Right wall (outward normal = -lnx, 0, -lnz)
    pushQuad(r1[0], bottomY, r1[1], r1[0], topY, r1[1], r0[0], topY, r0[1], r0[0], bottomY, r0[1], -lnx, 0, -lnz, cSide);
  }
  // Start & end caps
  {
    const l0 = leftPts[0]!, r0 = rightPts[0]!;
    const dx0 = clean[1]![0] - clean[0]![0], dz0 = clean[1]![1] - clean[0]![1];
    const len0 = Math.hypot(dx0, dz0) || 1;
    pushQuad(r0[0], bottomY, r0[1], r0[0], topY, r0[1], l0[0], topY, l0[1], l0[0], bottomY, l0[1], -dx0 / len0, 0, -dz0 / len0, cSide);
    const ln = leftPts[n - 1]!, rn = rightPts[n - 1]!;
    const dx1 = clean[n - 1]![0] - clean[n - 2]![0], dz1 = clean[n - 1]![1] - clean[n - 2]![1];
    const len1 = Math.hypot(dx1, dz1) || 1;
    pushQuad(ln[0], bottomY, ln[1], ln[0], topY, ln[1], rn[0], topY, rn[1], rn[0], bottomY, rn[1], dx1 / len1, 0, dz1 / len1, cSide);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return geo;
}

/** Deterministic tileable weathered asphalt & granite sidewalk surface texture. */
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
    // Subtle longitudinal tire-wear polish bands along asphalt driving axis
    const tireWear = kind === "asphalt"
      ? Math.round(-10 * (Math.exp(-(((y / size) - 0.28) ** 2) / 0.012) + Math.exp(-(((y / size) - 0.72) ** 2) / 0.012)))
      : 0;
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const grain = Math.floor(random() * (kind === "asphalt" ? 36 : 18)) - (kind === "asphalt" ? 18 : 9);
      const tileVar = kind === "concrete"
        ? (((Math.floor(x / 64) * 37 + Math.floor(y / 64) * 73) & 15) - 8)
        : 0;
      const joint = kind === "concrete" && (x % 64 < 2 || y % 64 < 2) ? -18 : 0;
      const macroPatch = kind === "asphalt"
        ? Math.round(7 * Math.sin(x * 0.0245) * Math.cos(y * 0.0245))
        : 0;
      const value = Math.max(0, Math.min(255, (kind === "asphalt" ? 196 : 234) + grain + joint + tileVar + tireWear + macroPatch));
      image.data[i] = value;
      image.data[i + 1] = kind === "concrete" ? Math.min(255, value - 1) : value;
      image.data[i + 2] = kind === "concrete" ? Math.max(0, value - 4) : Math.min(255, value + 2);
      image.data[i + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  if (kind === "asphalt" && typeof context.beginPath === "function") {
    // Realistic urban asphalt weathering: subtle darker tarmac repair patches & oil runoff streaks
    for (let p = 0; p < 3; p++) {
      const px = Math.floor(random() * (size - 120));
      const py = Math.floor(random() * (size - 90));
      const pw = 56 + Math.floor(random() * 96);
      const ph = 36 + Math.floor(random() * 68);
      context.fillStyle = `rgba(26, 30, 36, ${(0.14 + random() * 0.10).toFixed(2)})`;
      context.fillRect(px, py, pw, ph);
      context.strokeStyle = "rgba(18, 20, 24, 0.28)";
      context.lineWidth = 1.4;
      context.strokeRect(px, py, pw, ph);
    }
    // Subtle dark tar-seal micro-cracks & aggregate patches for lived-in realism
    context.strokeStyle = "rgba(32, 36, 42, 0.38)";
    context.lineWidth = 1.6;
    for (let c = 0; c < 5; c++) {
      context.beginPath();
      let cx = Math.floor(random() * size);
      let cy = Math.floor(random() * size);
      context.moveTo(cx, cy);
      for (let s = 0; s < 10; s++) {
        cx += (random() - 0.45) * 34;
        cy += (random() - 0.5) * 24;
        context.lineTo(cx, cy);
      }
      context.stroke();
    }
  } else if (kind === "concrete" && typeof context.fillRect === "function") {
    // Subtle rainwater joint darkening & worn granite dust stains along sidewalk tiles
    for (let s = 0; s < 6; s++) {
      const sx = Math.floor(random() * (size - 64));
      const sy = Math.floor(random() * (size - 64));
      context.fillStyle = `rgba(92, 88, 80, ${(0.06 + random() * 0.06).toFixed(2)})`;
      context.fillRect(sx, sy, 36 + Math.floor(random() * 48), 36 + Math.floor(random() * 48));
    }
  }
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
  ? { strength: 0.65, grain: 0.015, baseRoughness: 0.88, aoDepth: 0.14, seed: 0xa5f1 }
  : { strength: 0.50, grain: 0.012, baseRoughness: 0.86, aoDepth: 0.16, seed: 0xc07c };
const roadSurfaces = new Map<string, {
  texture: THREE.Texture;
  normalMap?: THREE.Texture;
  roughnessMap?: THREE.Texture;
  detail?: DetailMaps;
  refs: number;
  materials: Set<THREE.MeshStandardMaterial>;
}>();
const polyhavenRoadLoader = typeof window !== "undefined" && typeof document !== "undefined" ? new THREE.TextureLoader() : null;
/** Pre-warm procedural asphalt & concrete textures during boot so chunk streaming step 0 stays < 3 ms. */
export function prewarmRoadSurfaces(): void {
  const a = roadSurfaceMaterial("asphalt", 0.90);
  const c = roadSurfaceMaterial("concrete", 0.92);
  // Hold a permanent base reference in browser runtime so road PBR textures are never torn down & reloaded!
  if (typeof window === "undefined") {
    a.dispose();
    c.dispose();
  }
}
function roadSurfaceMaterial(kind: "asphalt" | "concrete", roughness: number): THREE.MeshStandardMaterial {
  let entry = roadSurfaces.get(kind);
  if (!entry) {
    if (polyhavenRoadLoader) {
      const loadRoadTex = (url: string, srgb: boolean) => {
        const t = polyhavenRoadLoader.load(url);
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = srgb ? 16 : 8;
        t.userData.roadSurfaceShared = true;
        return t;
      };
      const baseName = kind === "asphalt" ? "asphalt" : "concrete";
      const texture = loadRoadTex(`/textures/polyhaven/${baseName}_diff.jpg?v=2`, true);
      const normalMap = loadRoadTex(`/textures/polyhaven/${baseName}_nor.jpg?v=2`, false);
      const roughnessMap = loadRoadTex(`/textures/polyhaven/${baseName}_rough.jpg?v=2`, false);
      entry = { texture, normalMap, roughnessMap, refs: 0, materials: new Set() };
      roadSurfaces.set(kind, entry);
    } else {
      const texture = surfaceTexture(kind);
      const detail = detailMapsFromCanvas(texture.image as HTMLCanvasElement, roadDetailOptions(kind));
      entry = { texture, detail, refs: 0, materials: new Set() };
      entry.texture.userData.roadSurfaceShared = true;
      roadSurfaces.set(kind, entry);
    }
  }
  entry.refs++;
  const held = entry;
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: held.roughnessMap ? 0.96 : roughness,
    metalness: kind === "asphalt" ? 0.06 : 0.02,
    envMapIntensity: kind === "asphalt" ? 0.95 : 0.78,
    map: held.texture,
    normalMap: held.normalMap,
    normalScale: held.normalMap ? new THREE.Vector2(kind === "asphalt" ? 0.22 : 0.24, kind === "asphalt" ? 0.22 : 0.24) : undefined,
    roughnessMap: held.roughnessMap,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  if (held.detail) {
    applyDetailMaps(material, held.detail, kind === "asphalt" ? 0.45 : 0.35, 0.92);
    material.roughness = roughness / 0.92;
  }
  if (kind === "asphalt" && held.normalMap) {
    // Soften the repeated black fissures of the scanned asphalt without
    // changing vertex tints, wetness, or the separate traffic markings.
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `
        vec3 pavementBase = diffuseColor.rgb;
        #include <map_fragment>
        diffuseColor.rgb = mix(pavementBase * 0.23, diffuseColor.rgb, 0.62);
      `);
    };
  }
  registerWetPavement(material, kind === "concrete");
  held.materials.add(material);
  let released = false;
  material.addEventListener("dispose", () => {
    if (released) return;
    released = true;
    held.materials.delete(material);
    if (--held.refs === 0) {
      held.texture.dispose();
      held.normalMap?.dispose();
      held.roughnessMap?.dispose();
      if (held.detail) disposeDetailMaps(held.detail);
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

function* clipGeometryToRectSteps(geometry: THREE.BufferGeometry, rect: BBox): Generator<void, THREE.BufferGeometry> {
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
    if (i > 0 && i % 1200 === 0) yield;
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
  yield;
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

// A clipped tile owns its geometry. Equal road layers can use one material
// across tiles, released exactly once when the last geometry is evicted.
const liveLayers = new Map<string, { material: THREE.Material; refs: number }>();
const sharedLayers = new WeakSet<THREE.Material>();
function layerMaterial(role: string, geometry: THREE.BufferGeometry, create: () => THREE.Material) {
  const layer = liveLayers.get(role) ?? { material: create(), refs: 0 };
  liveLayers.set(role, layer);
  sharedLayers.add(layer.material);
  layer.refs++;
  function release() {
    geometry.removeEventListener("dispose", release);
    if (--layer.refs === 0) {
      liveLayers.delete(role);
      layer.material.dispose();
    }
  }
  geometry.addEventListener("dispose", release);
  return layer.material;
}

function* mergedMeshSteps(
  bucket: THREE.BufferGeometry[],
  role: string,
  create: () => THREE.Material,
  clipRect?: BBox,
): Generator<void, THREE.Mesh | null> {
  if (!bucket.length) return null;
  let merged = mergeGeometries(bucket, false);
  for (const geometry of bucket) geometry.dispose();
  bucket.length = 0;
  if (!merged) {
    return null;
  }
  if (clipRect) {
    yield;
    const clipped = yield* clipGeometryToRectSteps(merged, clipRect);
    merged.dispose();
    merged = clipped;
    if (merged.getAttribute("position").count === 0) {
      merged.dispose();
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
  const mesh = new THREE.Mesh(merged, clipRect ? layerMaterial(role, merged, create) : create());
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
  const validRoads = city.roads.filter((road) => road.kind !== "corridor" && ((road.layer ?? 0) === 0 || tunnelConnectorWidth(road)!==null) && !isElevatedRoad(road) && road.points.length >= 2 && road.points.every(([x, z]) => Number.isFinite(x) && Number.isFinite(z)));
  yield;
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
  yield;
  // Reuse one topological pass for both junction markings and the zebra
  // crossings below. Markings stop at the junction apron instead of
  // continuing through the crossing as uninterrupted lane lines.
  const intersections = fullDetail ? findIntersections(localRoads, clipRect ? {
    minX: featureBounds.minX - roadMargin, maxX: featureBounds.maxX + roadMargin,
    minZ: featureBounds.minZ - roadMargin, maxZ: featureBounds.maxZ + roadMargin,
  } : undefined).filter((ix) => inBounds(ix.x, ix.z)) : [];
  yield;
  const insideJunction = (road: SliceRoad, x: number, z: number, radius: number) =>
    intersections.some((ix) => ix.roadIds.includes(road.id) && Math.hypot(ix.x - x, ix.z - z) < radius);

  // Build local motor-segment list to detect divided dual-carriageway inner medians
  // (e.g. Hong Kong Austin Road West / Jordan Road / Shenzhen Shennan Ave) so we NEVER
  // generate yellow tactile blind paths or overlapping curb ramps in the middle of an avenue!
  type LocalMotorSeg = {
    id: string;
    name: string;
    kind: string;
    ax: number;
    az: number;
    bx: number;
    bz: number;
    ux: number;
    uz: number;
    len: number;
    halfW: number;
  };
  const localMotorSegs: LocalMotorSeg[] = [];
  for (const r of localRoads) {
    if (/^(footway|pedestrian|steps|path|cycleway|corridor)$/i.test(r.kind)) continue;
    const hw = roadWidth(r.kind, r.widthM) * 0.5;
    const normName = (r.name ?? "").trim();
    for (let i = 1; i < r.points.length; i++) {
      const a = r.points[i - 1]!, b = r.points[i]!;
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.2) continue;
      localMotorSegs.push({
        id: r.id,
        name: normName,
        kind: r.kind,
        ax: a[0],
        az: a[1],
        bx: b[0],
        bz: b[1],
        ux: dx / len,
        uz: dz / len,
        len,
        halfW: hw,
      });
    }
  }
  const isInsideAnyMotorRoad = (px: number, pz: number, excludeId?: string, pad = 0.08): boolean => {
    for (let i = 0; i < localMotorSegs.length; i++) {
      const s = localMotorSegs[i]!;
      if (s.id === excludeId) continue;
      const lim = s.halfW + pad;
      if (px < Math.min(s.ax, s.bx) - lim || px > Math.max(s.ax, s.bx) + lim ||
          pz < Math.min(s.az, s.bz) - lim || pz > Math.max(s.az, s.bz) + lim) continue;
      const t = Math.max(0, Math.min(s.len, (px - s.ax) * s.ux + (pz - s.az) * s.uz));
      const ddx = px - (s.ax + s.ux * t), ddz = pz - (s.az + s.uz * t);
      if (ddx * ddx + ddz * ddz < lim * lim) return true;
    }
    return false;
  };
  const findParallelMedianPartner = (
    px: number,
    pz: number,
    ux: number,
    uz: number,
    sideNx: number,
    sideNz: number,
    selfHalfW: number,
    selfId: string,
    selfName = "",
  ): { gapM: number; otherId: string } | null => {
    let best: { gapM: number; otherId: string } | null = null;
    for (let i = 0; i < localMotorSegs.length; i++) {
      const s = localMotorSegs[i]!;
      if (s.id === selfId) continue;
      // Must be roughly parallel (same or opposing direction along a divided boulevard)
      if (Math.abs(ux * s.ux + uz * s.uz) < 0.65) continue;
      const sameBoulevard = Boolean(selfName && s.name && selfName === s.name);
      const maxGapM = sameBoulevard ? 16.5 : 8.2;
      const maxReach = selfHalfW + s.halfW + maxGapM + 0.4;
      if (px < Math.min(s.ax, s.bx) - maxReach || px > Math.max(s.ax, s.bx) + maxReach ||
          pz < Math.min(s.az, s.bz) - maxReach || pz > Math.max(s.az, s.bz) + maxReach) continue;
      const along = (px - s.ax) * s.ux + (pz - s.az) * s.uz;
      if (along < -2.0 || along > s.len + 2.0) continue;
      const t = Math.max(0, Math.min(s.len, along));
      const qx = s.ax + s.ux * t, qz = s.az + s.uz * t;
      const vx = qx - px, vz = qz - pz;
      const sideProj = vx * sideNx + vz * sideNz;
      if (sideProj <= 0.5) continue;
      const orthoDist = Math.hypot(vx, vz);
      if (sideProj < orthoDist * 0.72) continue;
      const gapM = orthoDist - selfHalfW - s.halfW;
      if (gapM >= -1.2 && gapM <= maxGapM) {
        if (!best || gapM < best.gapM) best = { gapM, otherId: s.id };
      }
    }
    return best;
  };
  const mappedCrossings = (city.fixtures ?? []).filter((fixture) => fixture.kind === "crossing");

  for (const road of localRoads) {
    yield;
    if (road.points.length < 2) continue;
    const connector = tunnelConnectorWidth(road);
    const w = connector ?? roadWidth(road.kind, road.widthM);
    const pavedFootway = /^(footway|pedestrian|steps)$/.test(road.kind)
      && !/^(asphalt|wood|dirt|earth|ground|gravel|fine_gravel|grass|compacted)$/.test(road.surface ?? "");
    const sharedPaving = !road.surface && road.kind === "living_street";
    // Separate intersecting ribbons even for paths tagged as asphalt.
    const surfaceY = /^(footway|pedestrian|steps|cycleway|path|track)$/.test(road.kind)
      ? ROAD_Y - 0.012
      : /^(service|living_street|residential|unclassified)$/.test(road.kind) ? ROAD_Y - 0.006 : ROAD_Y;
    for (const run of clipPolylineToRect(road.points, bounds)) {
      const g = ribbonGeometry(run, w, surfaceY, pavedFootway ? SIDEWALK : mappedRoadSurfaceColor(sharedPaving ? "paving_stones" : road.surface));
      if (g) (pavedFootway ? sidewalks : asphalt).push(g);
      const sw = connector === null ? sidewalkWidth(road.kind) : 0;
      if (sw > 0) {
        const off = w / 2 + sw / 2;
        const junctions = intersections.filter((junction) => junction.roadIds.includes(road.id)).map((junction) => {
          const other = byId.get(junction.roadIds.find((id) => id !== road.id) ?? "");
          const halfCrossing = (other ? roadWidth(other.kind, other.widthM) : 5) / 2 + sw / 2 + 0.5;
          return { ...junction, radius: Math.hypot(off, halfCrossing) };
        });
        const baseSpans = outsideJunctions(run, junctions);
        for (const side of [1, -1] as const) {
          for (const baseSpan of baseSpans) {
            if (baseSpan.length < 2) continue;
            // Classify each sub-segment along baseSpan as outer building sidewalk vs inner dual-carriageway median
            let segIdx = 0;
            while (segIdx < baseSpan.length - 1) {
              const a0 = baseSpan[segIdx]!, b0 = baseSpan[segIdx + 1]!;
              const d0 = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]) || 1;
              const ux0 = (b0[0] - a0[0]) / d0, uz0 = (b0[1] - a0[1]) / d0;
              const nx0 = -uz0 * side, nz0 = ux0 * side;
              const midX0 = (a0[0] + b0[0]) * 0.5, midZ0 = (a0[1] + b0[1]) * 0.5;
              const roadNormName = (road.name ?? "").trim();
              const partner0 = findParallelMedianPartner(midX0, midZ0, ux0, uz0, nx0, nz0, w * 0.5, road.id, roadNormName);
              const isMedian = partner0 !== null;
              const subPts: [number, number][] = [a0, b0];
              let gapSum = partner0?.gapM ?? 0;
              let gapCount = partner0 ? 1 : 0;
              let partnerId = partner0?.otherId ?? "";
              segIdx++;
              while (segIdx < baseSpan.length - 1) {
                const an = baseSpan[segIdx]!, bn = baseSpan[segIdx + 1]!;
                const dn = Math.hypot(bn[0] - an[0], bn[1] - an[1]) || 1;
                const uxn = (bn[0] - an[0]) / dn, uzn = (bn[1] - an[1]) / dn;
                const nxn = -uzn * side, nzn = uxn * side;
                const pNext = findParallelMedianPartner((an[0] + bn[0]) * 0.5, (an[1] + bn[1]) * 0.5, uxn, uzn, nxn, nzn, w * 0.5, road.id, roadNormName);
                if ((pNext !== null) !== isMedian) break;
                subPts.push(bn);
                if (pNext) {
                  gapSum += pNext.gapM;
                  gapCount++;
                  if (!partnerId) partnerId = pNext.otherId;
                }
                segIdx++;
              }

              if (!isMedian) {
                // Clip outer sidewalk segments so they NEVER plow across any crossing/overlapping motor carriageway!
                const rawStrip = offsetPolyline(subPts, off * side);
                const safeSubRuns: [number, number][][] = [];
                let curSafe: [number, number][] = [];
                for (let si = 0; si < subPts.length - 1; si++) {
                  const sa = subPts[si]!, sb = subPts[si + 1]!;
                  const ra = rawStrip[si]!, rb = rawStrip[si + 1]!;
                  const segL = Math.hypot(rb[0] - ra[0], rb[1] - ra[1]);
                  const samples = Math.max(2, Math.ceil(segL / 2.0));
                  let prevClear = !isInsideAnyMotorRoad(ra[0], ra[1], road.id, sw * 0.45);
                  if (prevClear && curSafe.length === 0) curSafe.push(sa);
                  for (let k = 1; k <= samples; k++) {
                    const t = k / samples;
                    const px = ra[0] + (rb[0] - ra[0]) * t;
                    const pz = ra[1] + (rb[1] - ra[1]) * t;
                    const sx = sa[0] + (sb[0] - sa[0]) * t;
                    const sz = sa[1] + (sb[1] - sa[1]) * t;
                    const clear = !isInsideAnyMotorRoad(px, pz, road.id, sw * 0.45);
                    if (clear) {
                      if (!prevClear) curSafe = [ [sa[0] + (sb[0] - sa[0]) * ((k - 0.5) / samples), sa[1] + (sb[1] - sa[1]) * ((k - 0.5) / samples)] ];
                      if (k === samples) curSafe.push(sb);
                    } else if (prevClear) {
                      curSafe.push([sx, sz]);
                      if (curSafe.length >= 2) safeSubRuns.push(curSafe);
                      curSafe = [];
                    }
                    prevClear = clear;
                  }
                }
                if (curSafe.length >= 2) safeSubRuns.push(curSafe);

                for (const cleanSubPts of safeSubRuns) {
                  // True outer street sidewalk: full granite paving, transverse joints, curb & yellow tactile blind path
                  const strip = offsetPolyline(cleanSubPts, off * side);
                  const geometry = ribbonGeometry(strip, sw, SIDEWALK_Y, SIDEWALK);
                  if (geometry) sidewalks.push(geometry);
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
                      const nx = -uz * sw / 2;
                      const nz = ux * sw / 2;
                      const joint = ribbonGeometry([[cx - nx, cz - nz], [cx + nx, cz + nz]], 0.035, SIDEWALK_Y + 0.002, 0x969791);
                      if (joint) sidewalkJoints.push(joint);
                    }
                  }
                  const curb = offsetPolyline(cleanSubPts, (w / 2 + 0.08) * side);
                  const curbGeo = extrudedRibbonGeometry(curb, 0.18, ROAD_Y, SIDEWALK_Y + 0.065, CURB_STONE, 0x9a9c96);
                  if (curbGeo) curbs.push(curbGeo);
                  if (fullDetail && sw >= 1.8) {
                    const tactileStrip = offsetPolyline(cleanSubPts, (w / 2 + sw * 0.56) * side);
                    const tGeom = ribbonGeometry(tactileStrip, 0.34, SIDEWALK_Y + 0.004, TACTILE_YELLOW);
                    if (tGeom) markings.push(tGeom);
                  }
                }
              } else {
                // Divided dual-carriageway inner median (NO fake sidewalk, NO yellow blind path!):
                // Urban carriageway spacing only implies a low traffic island.
                const avgGap = gapCount > 0 ? Math.max(0, gapSum / gapCount) : 0;
                if (avgGap >= 0.28) {
                  const halfIsland = Math.min(sw, avgGap * 0.5 + 0.04);
                  const islandLine = offsetPolyline(subPts, (w / 2 + halfIsland * 0.5) * side);
                  const islandGeo = extrudedRibbonGeometry(islandLine, halfIsland, ROAD_Y, SIDEWALK_Y + 0.05, 0x8e9297, 0x72767b);
                  if (islandGeo) curbs.push(islandGeo);
                }
                if (
                  fullDetail &&
                  road.kind === "motorway" &&
                  avgGap >= 0.85 &&
                  avgGap <= 6.8 &&
                  (!partnerId || road.id < partnerId)
                ) {
                  const crossingObstacles = [
                    ...intersections.map((ix) => ({ x: ix.x, z: ix.z, radius: 11.5 })),
                    ...mappedCrossings.map((mc) => ({ x: mc.position[0], z: mc.position[1], radius: 4.8 })),
                  ];
                  const barrierCenter = offsetPolyline(subPts, (w / 2 + avgGap * 0.5) * side);
                  for (const bSpan of outsideJunctions(barrierCenter, crossingObstacles)) {
                    const jerseyGeo = extrudedRibbonGeometry(bSpan, 0.34, SIDEWALK_Y + 0.03, SIDEWALK_Y + 0.56, 0xd4d8dc, 0xb2b7bd);
                    if (jerseyGeo) curbs.push(jerseyGeo);
                  }
                }
              }
            }
          }
        }
      }
      // Crisp white roadside edge lines & green bike lanes on major & collector avenues (Bao'an Daqianli / Shenzhen look)
      if (fullDetail && /^(motorway|trunk|primary|secondary|tertiary)$/.test(road.kind) && w >= 7.5) {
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
            // Cast-iron roadside storm-drain grates (雨水篦子) recessed along the gutter every 16m
            for (let gi = 1; gi < span.length; gi++) {
              const ga = span[gi - 1]!, gb = span[gi]!;
              const gLen = Math.hypot(gb[0] - ga[0], gb[1] - ga[1]);
              if (gLen < 12) continue;
              const ux = (gb[0] - ga[0]) / gLen, uz = (gb[1] - ga[1]) / gLen;
              for (let d = 8; d + 1.2 < gLen; d += 16) {
                const gx0 = ga[0] + ux * (d - 0.38), gz0 = ga[1] + uz * (d - 0.38);
                const gx1 = ga[0] + ux * (d + 0.38), gz1 = ga[1] + uz * (d + 0.38);
                const grate = ribbonGeometry([[gx0, gz0], [gx1, gz1]], 0.34, MARKING_Y + 0.0015, 0x15181d);
                if (grate) markings.push(grate);
              }
            }
          }
        }
        // Clean double-yellow center divider on wide undivided two-way avenues (zero fake bushes on carriageways/crosswalks!)
        if (!road.oneway && w >= 15) {
          for (const span of outsideJunctions(run, junctions)) {
            for (const off of [-0.14, 0.14]) {
              const dbl = ribbonGeometry(offsetPolyline(span, off), 0.12, MARKING_Y + 0.001, CENTER_LINE);
              if (dbl) markings.push(dbl);
            }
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
      const stopMid = point(0, crossingDepth / 2 + 1.25, 0);
      const overlapsOtherCrossing = crossingCenters.some((p) =>
        (p.x !== x || p.z !== z) && Math.hypot(p.x - stopMid[0], p.z - stopMid[2]) < 3.6,
      );
      if (!overlapsOtherCrossing) {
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
          const arrowMid = point(u, crossingDepth / 2 + 4.8, 0);
          if (crossingCenters.some((p) => Math.hypot(p.x - arrowMid[0], p.z - arrowMid[2]) < 4.2)) continue;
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
    }
    const sidewalk = sidewalkWidth(road.kind);
    if (sidewalk <= 0) return;
    const rampLength = Math.min(1.25, sidewalk * 0.63);
    const half = Math.min(0.95, crossingDepth / 2);
    const inner = width / 2 + 0.025;
    const outer = inner + rampLength;
    for (const side of [-1, 1] as const) {
      // Never place sidewalk ramps or pale warning tactile blocks onto a divided-avenue center median
      // or directly onto another crossing/adjacent motor carriageway!
      const sideNx = normal[0] * side;
      const sideNz = normal[1] * side;
      if (findParallelMedianPartner(x, z, dir[0], dir[1], sideNx, sideNz, width * 0.5, road.id, (road.name ?? "").trim()) !== null) continue;
      const padCenter = point(side * (outer + 0.24), 0, SIDEWALK_Y + 0.021);
      if (isInsideAnyMotorRoad(padCenter[0], padCenter[2], road.id, 0.35)) continue;
      const a = point(side * inner, -half, ROAD_Y + 0.006);
      const b = point(side * inner, half, ROAD_Y + 0.006);
      const c = point(side * outer, half, SIDEWALK_Y + 0.018);
      const d = point(side * outer, -half, SIDEWALK_Y + 0.018);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
      geometry.computeVertexNormals();
      ramps.push(geometry);
      addTactileStrip(
        padCenter,
        dir, normal, 1.55, Math.min(0.42, sidewalk - rampLength),
      );
    }
  };
  // Give mapped crossings priority over inferred markings on junction approaches.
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

  yield;
  const aMesh = asphalt.length ? yield* mergedMeshSteps(asphalt, "asphalt", () => roadSurfaceMaterial("asphalt", 0.94), clipRect) : null;
  yield;
  const sMesh = sidewalks.length ? yield* mergedMeshSteps(sidewalks, "sidewalks", () => roadSurfaceMaterial("concrete", 1), clipRect) : null;
  yield;
  const sidewalkJointMesh = yield* mergedMeshSteps(sidewalkJoints, "sidewalkJoints", () => new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), clipRect);
  yield;
  const cMesh = yield* mergedMeshSteps(curbs, "curbs", () => new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.92 }), clipRect);
  yield;
  const mMesh = yield* mergedMeshSteps(markings, "markings", () => new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), clipRect);
  yield;
  const rampMesh = yield* mergedMeshSteps(ramps, "ramps", () => new THREE.MeshStandardMaterial({ color: 0xb9b7ae, roughness: 0.95, side: THREE.DoubleSide }), clipRect);
  yield;
  const tactileMesh = yield* mergedMeshSteps(tactilePaving, "tactilePaving", () => new THREE.MeshStandardMaterial({ color: 0xc7b891, roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), clipRect);
  if (tactileBumpPositions.length > 0) {
    yield;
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
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (!sharedLayers.has(material)) ownedMaterials.add(material);
    }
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
        if (!material || sharedLayers.has(material)) continue;
        const textured = material as THREE.MeshStandardMaterial;
        if (!textured.map?.userData.roadSurfaceShared) textured.map?.dispose();
        mats.add(material);
      }
    }
  });
  for (const m of mats) m.dispose();
  group.removeFromParent();
}
