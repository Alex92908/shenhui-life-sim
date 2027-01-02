import { createFootballGoal } from "./footballGoal";
import * as THREE from "three";
import { ShapeUtils } from "three";
import { createGLTFLoader } from "../gameplay/modelLoader";
import type { SliceCity, SliceFixture, SliceRoad, SliceStreetLine } from "../cityData";
import { createCurbPlacement, sameBusPlatform, type BusPlatform } from "./curbPlacement";
import type { PhysicsWorld } from "../physics";
import { findIntersections, isElevatedRoad, polylineRibbon, roadWidth, sidewalkWidth } from "./roads";
import { coverKind, surfaceCanvas } from "./surfaceKit";
import { attachTidewaterGrassShader } from "./tidewaterGrass";

const lampSpacingFor = (kind: string) => kind === "primary" ? 34 : kind === "secondary" ? 30 : 32;

function insideArea(x: number, z: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!; const b = ring[j]!;
    if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

function stableHash(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Fine vertical separation for mapped categories which overlap in OSM. */
export function groundCoverElevation(area: NonNullable<SliceCity["greenAreas"]>[number]): number {
  const kind = area.kind;
  const priority = /flowerbed|pitch|parking|pedestrian_area|garden_seating/i.test(kind) ? 0.030
    : /beach|sand/i.test(kind) ? 0.023
    : /grass|shrub|scrub|garden|meadow|street_planting/i.test(kind) ? 0.018
    : /water|wetland|aquaculture/i.test(kind) ? 0.011
    : 0.006;
  return priority + (stableHash(area.id) % 997) * 0.000006;
}

export function areaGeometry(
  footprint: [number, number][],
  y: number,
  holeRings: [number, number][][] = [],
  origin?: [number, number],
): THREE.BufferGeometry | null {
  const contour = footprint.slice(0, -1).map(([x, z]) => new THREE.Vector2(x, -z));
  if (contour.length < 3) return null;
  const holes = holeRings.map((ring) => ring.slice(0, -1).map(([x, z]) => new THREE.Vector2(x, -z))).filter((ring) => ring.length >= 3);
  const vertices = [...contour, ...holes.flat()];
  const faces = ShapeUtils.triangulateShape(contour, holes);
  if (!faces.length) return null;
  const positions = new Float32Array(faces.length * 9);
  const uvs = new Float32Array(faces.length * 6);
  // Subtract local origin in CPU Float64 so far-from-origin regions (e.g. Dapeng/Luzui at x=63,000m)
  // store small Float32 vertex coordinates & UVs instead of suffering GPU (+63000 - 63000) shimmer!
  const ox = origin?.[0] ?? 0;
  const oz = origin?.[1] ?? 0;
  const uvOriginX = Math.round(vertices[0]!.x / 18) * 18;
  const uvOriginY = Math.round(vertices[0]!.y / 18) * 18;
  let at = 0;
  let uvAt = 0;
  for (const face of faces) {
    for (const index of face) {
      const point = vertices[index]!;
      positions[at++] = point.x - ox;
      positions[at++] = y;
      positions[at++] = -point.y - oz;
      uvs[uvAt++] = (point.x - uvOriginX) / 18;
      uvs[uvAt++] = (point.y - uvOriginY) / 18;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

/** Batch nearby park and street barriers without building distant fence geometry. */
export function createStreamedStreetBarriers(
  scene: THREE.Scene,
  lines: SliceStreetLine[],
  excludedIds: ReadonlySet<string> = new Set(),
  streamed = false,
) {
  const root = new THREE.Group();
  root.name = "world2-streamed-street-barriers";
  scene.add(root);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const materials = {
    wall: new THREE.MeshStandardMaterial({ color: 0x77756c, roughness: 0.92 }),
    fence: new THREE.MeshStandardMaterial({ color: 0x45574f, metalness: 0.32, roughness: 0.71 }),
    guard_rail: new THREE.MeshStandardMaterial({ color: 0x8a928f, metalness: 0.45, roughness: 0.54 }),
  };
  // Lush sculpted botanical hedge cluster (~120 tris/instance vs 12k-tri GLB -> cuts 1.5M tris to ~15k!)
  const buildBotanicalHedgeGeo = (): THREE.BufferGeometry => {
    const lobes: Array<[number, number, number, number, number, number]> = [
      [0, 0.44, 0, 0.62, 0.48, 0.56],
      [-0.36, 0.36, 0.14, 0.46, 0.38, 0.44],
      [0.38, 0.38, -0.12, 0.48, 0.40, 0.46],
      [0.04, 0.66, 0.04, 0.44, 0.32, 0.42],
    ];
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const base = new THREE.IcosahedronGeometry(1, 1);
    const nonIdx = base.index ? base.toNonIndexed() : base;
    const posAttr = nonIdx.getAttribute("position");
    const normAttr = nonIdx.getAttribute("normal");
    const tmp = new THREE.Vector3();
    for (let li = 0; li < lobes.length; li++) {
      const [ox, oy, oz, sx, sy, sz] = lobes[li]!;
      for (let i = 0; i < posAttr.count; i++) {
        const px = posAttr.getX(i);
        const py = posAttr.getY(i);
        const pz = posAttr.getZ(i);
        // Subtle organic leaf-cluster jitter
        const j = 1 + 0.08 * Math.sin(px * 5.1 + py * 3.7 + li) * Math.cos(pz * 4.3 + li);
        const wx = ox + px * sx * j;
        const wy = Math.max(0.02, oy + py * sy * j);
        const wz = oz + pz * sz * j;
        positions.push(wx, wy, wz);
        tmp.set(normAttr.getX(i) / sx, normAttr.getY(i) / sy, normAttr.getZ(i) / sz).normalize();
        normals.push(tmp.x, tmp.y, tmp.z);
        // Sunlit emerald crown -> deeper shaded base
        const shade = 0.55 + Math.min(0.45, Math.max(0, wy * 0.58));
        colors.push(0.18 * shade, 0.42 * shade, 0.20 * shade);
      }
    }
    base.dispose();
    if (nonIdx !== base) nonIdx.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    g.computeBoundingSphere();
    return g;
  };
  const shrubGeometry: THREE.BufferGeometry = buildBotanicalHedgeGeo();
  const shrubMaterial: THREE.Material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.02,
  });
  const pendingHedges: { group: THREE.Group; matrices: THREE.Matrix4[] }[] = [];
  const placeHedges = (group: THREE.Group, matrices: THREE.Matrix4[]) => {
    if (!group.parent || !matrices.length) return;
    const mesh = new THREE.InstancedMesh(shrubGeometry, shrubMaterial, matrices.length);
    mesh.name = "mapped-hedge";
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  type Segment = { kind: SliceStreetLine["kind"]; ax: number; az: number; bx: number; bz: number };
  const cellSize = 96;
  const bins = new Map<string, Segment[]>();
  for (const line of lines) {
    if (excludedIds.has(line.id)) continue;
    for (const run of line.runs ?? [line.points]) for (let i = 1; i < run.length; i++) {
      const [x, z] = run[i - 1]!, [endX, endZ] = run[i]!;
      const dx = endX - x, dz = endZ - z;
      const length = Math.hypot(dx, dz);
      if (!Number.isFinite(length) || length < 0.35) continue;
      const sections = Math.ceil(length / 24);
      for (let part = 0; part < sections; part++) {
        const a = part / sections, b = (part + 1) / sections;
        const middle = (a + b) / 2;
        const address = streamed ? `${Math.floor((x + dx * middle) / cellSize)},${Math.floor((z + dz * middle) / cellSize)}` : "base";
        const segment = { kind: line.kind, ax: x + dx * a, az: z + dz * a, bx: x + dx * b, bz: z + dz * b };
        const bucket = bins.get(address);
        if (bucket) bucket.push(segment);
        else bins.set(address, [segment]);
      }
    }
  }

  const live = new Map<string, THREE.Group>();
  const transform = new THREE.Object3D();
  function build(address: string) {
    const segments = bins.get(address);
    if (!segments?.length) return;
    const instances = new Map<SliceStreetLine["kind"], THREE.Matrix4[]>();
    const hedgeMatrices: THREE.Matrix4[] = [];
    function add(kind: SliceStreetLine["kind"], x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0) {
      const transforms = instances.get(kind) ?? [];
      transform.position.set(x, y, z);
      transform.rotation.set(0, yaw, 0);
      transform.scale.set(sx, sy, sz);
      transform.updateMatrix();
      transforms.push(transform.matrix.clone());
      instances.set(kind, transforms);
    }
    for (const { kind, ax, az, bx, bz } of segments) {
      const dx = bx - ax, dz = bz - az;
      const length = Math.hypot(dx, dz);
      const yaw = Math.atan2(-dz, dx);
      const cx = (ax + bx) / 2, cz = (az + bz) / 2;
      if (kind === "wall") {
        add(kind, cx, 0.62, cz, length, 1.24, 0.24, yaw);
      } else if (kind === "hedge") {
        const count = Math.max(1, Math.round(length / 2.6));
        for (let n = 0; n <= count; n++) {
          const t = n / count;
          transform.position.set(ax + dx * t, 0, az + dz * t);
          transform.rotation.set(0, yaw + (n % 2) * 0.5, 0);
          const width = 1.28 + (n % 3) * 0.1;
          transform.scale.set(width, 0.94 + (n % 2) * 0.1, width);
          transform.updateMatrix();
          hedgeMatrices.push(transform.matrix.clone());
        }
      } else {
        const isRail = kind === "guard_rail";
        const height = isRail ? 0.95 : 1.45;
        const panels = Math.ceil(length / 2.2);
        for (let n = 0; n <= panels; n++) {
          const t = n / panels;
          add(kind, ax + dx * t, height / 2, az + dz * t, 0.09, height, 0.09);
        }
        add(kind, cx, height * 0.82, cz, length, isRail ? 0.11 : 0.09, 0.09, yaw);
        if (!isRail) {
          add(kind, cx, 0.25, cz, length, 0.055, 0.055, yaw);
          const intervals = Math.ceil(length / 0.38);
          for (let bar = 0; bar < intervals; bar++) {
            const t = (bar + 0.5) / intervals;
            add(kind, ax + dx * t, 0.77, az + dz * t, 0.032, 1.24, 0.038, yaw);
          }
        }
      }
    }
    const group = new THREE.Group();
    for (const [kind, matrices] of instances) {
      if (kind === "hedge") continue;
      const mesh = new THREE.InstancedMesh(box, materials[kind], matrices.length);
      matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    if (hedgeMatrices.length) {
      if (shrubGeometry) placeHedges(group, hedgeMatrices);
      else pendingHedges.push({ group, matrices: hedgeMatrices });
    }
    live.set(address, group);
    root.add(group);
  }
  function unload(address: string, group: THREE.Group) {
    for (let index = pendingHedges.length - 1; index >= 0; index--) {
      if (pendingHedges[index]?.group === group) pendingHedges.splice(index, 1);
    }
    group.removeFromParent();
    for (const mesh of group.children) (mesh as THREE.InstancedMesh).dispose();
    live.delete(address);
  }

  let focusCell = "";
  let raf = 0;
  let work: string[] = [];
  function buildNext() {
    raf = 0;
    const start = performance.now();
    while (work.length && performance.now() - start < 2.3) build(work.shift()!);
    if (work.length) raf = requestAnimationFrame(buildNext);
  }
  if (!streamed) build("base");
  return {
    setVisible(visible: boolean) { root.visible = visible; },
    update(x: number, z: number, visible: boolean) {
      root.visible = visible;
      if (!visible || !streamed) return;
      const cx = Math.floor(x / cellSize), cz = Math.floor(z / cellSize);
      const address = `${cx},${cz}`;
      if (address === focusCell) return;
      focusCell = address;
      const nearest = [];
      for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
        const key = `${cx + dx},${cz + dz}`;
        if (bins.has(key)) nearest.push({ key, distance: dx * dx + dz * dz });
      }
      const wanted = new Set(nearest.map(({ key }) => key));
      for (const [key, group] of live) if (!wanted.has(key)) unload(key, group);
      work = nearest.filter(({ key }) => !live.has(key)).sort((a, b) => a.distance - b.distance).map(({ key }) => key);
      if (raf) cancelAnimationFrame(raf);
      raf = work.length ? requestAnimationFrame(buildNext) : 0;
    },
    dispose() {
      if (raf) cancelAnimationFrame(raf);
      root.removeFromParent();
      for (const [key, group] of live) unload(key, group);
      box.dispose();
      shrubGeometry?.dispose();
      for (const material of Object.values(materials)) material.dispose();
    },
  };
}

interface PitchFrame {
  point(along: number, across: number, y?: number): THREE.Vector3;
  length: number;
  width: number;
  yaw: number;
}

function pitchFrame(footprint: [number, number][]): PitchFrame | null {
  const points = footprint.slice(0, -1);
  if (points.length < 4) return null;
  let edge: [number, number] = [1, 0];
  let longest = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    if (length > longest) { longest = length; edge = [dx / length, dz / length]; }
  }
  const u = edge;
  const v: [number, number] = [-u[1], u[0]];
  const cx = points.reduce((sum, p) => sum + p[0], 0) / points.length;
  const cz = points.reduce((sum, p) => sum + p[1], 0) / points.length;
  const along = points.map((p) => (p[0] - cx) * u[0] + (p[1] - cz) * u[1]);
  const across = points.map((p) => (p[0] - cx) * v[0] + (p[1] - cz) * v[1]);
  const minAlong = Math.min(...along);
  const maxAlong = Math.max(...along);
  const minAcross = Math.min(...across);
  const maxAcross = Math.max(...across);
  const centerAlong = (minAlong + maxAlong) / 2;
  const centerAcross = (minAcross + maxAcross) / 2;
  return {
    length: maxAlong - minAlong,
    width: maxAcross - minAcross,
    yaw: Math.atan2(u[0], u[1]),
    point(s, t, y = 0.045) {
      const a = s + centerAlong;
      const b = t + centerAcross;
      return new THREE.Vector3(cx + u[0] * a + v[0] * b, y, cz + u[1] * a + v[1] * b);
    },
  };
}

function pitchMarkings(area: { footprint: [number, number][]; sport?: string | null }): THREE.BufferGeometry | null {
  const frame = pitchFrame(area.footprint);
  if (!frame) return null;
  const vertices: number[] = [];
  const line = (a: [number, number], b: [number, number]) => {
    const p = frame.point(a[0], a[1]);
    const q = frame.point(b[0], b[1]);
    vertices.push(p.x, p.y, p.z, q.x, q.y, q.z);
  };
  for (let i = 0; i + 1 < area.footprint.length; i++) {
    const a = area.footprint[i]!;
    const b = area.footprint[i + 1]!;
    vertices.push(a[0], 0.045, a[1], b[0], 0.045, b[1]);
  }
  const circle = (radius: number, along = 0, across = 0) => {
    const steps = 32;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const b = ((i + 1) / steps) * Math.PI * 2;
      line([along + Math.cos(a) * radius, across + Math.sin(a) * radius], [along + Math.cos(b) * radius, across + Math.sin(b) * radius]);
    }
  };
  // Match markings to each OSM sport tag and the actual footprint dimensions.
  if (area.sport === "soccer") {
    const halfL = frame.length / 2;
    const halfW = frame.width / 2;
    line([0, -halfW], [0, halfW]);
    circle(Math.min(5.0, frame.width * 0.16));
    const boxDepth = Math.min(6.2, frame.length * 0.2);
    const boxHalf = Math.min(10.0, frame.width * 0.34);
    const goalHalf = Math.min(3.0, frame.width * 0.12);
    for (const end of [-1, 1]) {
      const x0 = end * halfL;
      const x1 = end * (halfL - boxDepth);
      line([x0, -boxHalf], [x1, -boxHalf]);
      line([x1, -boxHalf], [x1, boxHalf]);
      line([x1, boxHalf], [x0, boxHalf]);
      const g1 = end * (halfL - Math.min(2.6, frame.length * 0.09));
      line([x0, -goalHalf], [g1, -goalHalf]);
      line([g1, -goalHalf], [g1, goalHalf]);
      line([g1, goalHalf], [x0, goalHalf]);
    }
  } else {
    const halfL = frame.length / 2;
    const halfW = frame.width / 2;
    line([0, -halfW], [0, halfW]);
    circle(Math.min(1.8, frame.width * 0.12));
    const keyDepth = Math.min(5.8, frame.length * 0.22);
    const keyHalf = Math.min(2.45, frame.width * 0.34);
    for (const end of [-1, 1]) {
      const x0 = end * halfL;
      const x1 = end * (halfL - keyDepth);
      line([x0, -keyHalf], [x1, -keyHalf]);
      line([x1, -keyHalf], [x1, keyHalf]);
      line([x1, keyHalf], [x0, keyHalf]);
      circle(Math.min(1.8, frame.width * 0.12), end * (halfL - keyDepth), 0);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  return geometry;
}

function createBusStopBoardAtlas(fixtures: SliceCity["fixtures"]): {
  texture: THREE.CanvasTexture;
  material: THREE.MeshStandardMaterial;
  uvById: Map<string, { u0: number; u1: number; v0: number; v1: number }>;
} {
  const stops = (fixtures ?? []).filter((fixture) => fixture.kind === "bus_stop");
  const cellW = 128;
  const cellH = 256;
  const columns = 8;
  const canvas = document.createElement("canvas");
  canvas.width = columns * cellW;
  canvas.height = THREE.MathUtils.ceilPowerOfTwo(Math.max(cellH, Math.ceil(stops.length / columns) * cellH));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to create bus-stop sign atlas");
  const uvById = new Map<string, { u0: number; u1: number; v0: number; v1: number }>();
  stops.forEach((stop, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    const x = col * cellW;
    const y = row * cellH;
    context.fillStyle = "#075f62";
    context.fillRect(x, y, cellW, cellH);
    context.fillStyle = "#f2ca69";
    context.fillRect(x + 8, y + 8, cellW - 16, 3);
    context.fillStyle = "#ffffff";
    context.textAlign = "center";
    context.font = "bold 23px sans-serif";
    context.fillText("公交站", x + cellW / 2, y + 54);
    context.font = "bold 21px sans-serif";
    const chars = [...(stop.name?.trim() || "站点")];
    const rows = [chars.slice(0, 5).join(""), chars.slice(5, 10).join("")].filter(Boolean);
    rows.forEach((label, line) => context.fillText(label, x + cellW / 2, y + 114 + line * 32));
    uvById.set(stop.id, {
      u0: x / canvas.width,
      u1: (x + cellW) / canvas.width,
      v0: 1 - (y + cellH) / canvas.height,
      v1: 1 - y / canvas.height,
    });
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = new THREE.MeshStandardMaterial({ map: texture, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: 0.12, roughness: 0.62 });
  return { texture, material, uvById };
}

function nearestRoadYaw(fixture: SliceFixture, city: SliceCity): number {
  let closest = Infinity;
  let yaw = 0;
  for (const road of city.roads) {
    for (let i = 0; i < road.points.length - 1; i++) {
      const a = road.points[i]!;
      const b = road.points[i + 1]!;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len2 = dx * dx + dz * dz || 1;
      const t = THREE.MathUtils.clamp(((fixture.position[0] - a[0]) * dx + (fixture.position[1] - a[1]) * dz) / len2, 0, 1);
      const d = Math.hypot(fixture.position[0] - a[0] - t * dx, fixture.position[1] - a[1] - t * dz);
      if (d < closest) { closest = d; yaw = Math.atan2(dx, dz); }
    }
  }
  return yaw;
}

function roadYawAt(road: SliceRoad, x: number, z: number): number {
  let closest = Infinity;
  let yaw = 0;
  for (let i = 0; i < road.points.length - 1; i++) {
    const a = road.points[i]!;
    const b = road.points[i + 1]!;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const lengthSquared = dx * dx + dz * dz || 1;
    const t = THREE.MathUtils.clamp(((x - a[0]) * dx + (z - a[1]) * dz) / lengthSquared, 0, 1);
    const distance = Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
    if (distance < closest) {
      closest = distance;
      yaw = Math.atan2(dx, dz);
    }
  }
  return yaw;
}

export function roadsideLampPoints(road: SliceRoad): { x: number; z: number; yaw: number; height: number }[] {
  const points: { x: number; z: number; yaw: number; height: number }[] = [];
    const sidewalk = sidewalkWidth(road.kind);
    if (sidewalk < 1.4 || road.bridge || (road.layer ?? 0) !== 0 || /footway|pedestrian|path|steps|cycleway/i.test(road.kind)) return points;
    const spacing = lampSpacingFor(road.kind);
    const lengths = road.points.slice(0, -1).map((a, i) => {
      const b = road.points[i + 1]!;
      return Math.hypot(b[0] - a[0], b[1] - a[1]);
    });
    const totalLength = lengths.reduce((sum, length) => sum + length, 0);
    // Stationing runs over the whole OSM way. Resetting the interval at each
    // digitised vertex made lamps bunch up whenever survey geometry split a
    // straight street into short segments.
    let station = 0;
    if (totalLength < 12) return points;
    let nextAt = Math.min(totalLength / 2, spacing / 2);
    let lampIndex = 0;
    for (let i = 0; i + 1 < road.points.length; i++) {
      const a = road.points[i]!;
      const b = road.points[i + 1]!;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const length = lengths[i]!;
      if (length < 0.01) { station += length; continue; }
      const nx = -dz / length;
      const nz = dx / length;
      while (nextAt < totalLength - 4 && nextAt <= station + length) {
        const d = nextAt - station;
        const t = d / length;
        const side = lampIndex % 2 ? 1 : -1;
        const offset = roadWidth(road.kind, road.widthM) / 2 + sidewalk * 0.62;
        const x = a[0] + dx * t + nx * side * offset;
        const z = a[1] + dz * t + nz * side * offset;
        points.push({
          x, z, yaw: Math.atan2(dx, dz) + (side < 0 ? Math.PI : 0),
          height: road.kind === "primary" ? 10.2 : road.kind === "secondary" ? 8.6 : 6.5,
        });
        lampIndex++;
        nextAt += spacing;
      }
      station += length;
    }
  return points;
}

function mappedRoadLampPoints(city: SliceCity, junctions: { x: number; z: number }[]) {
  const mappedLamps = (city.fixtures ?? []).filter((fixture) => fixture.kind === "street_lamp");
  // Exclude any base-slice lamp pole that would poke up through an elevated bridge, overpass stair, or stair landing!
  const stepEndKeys = new Set<string>();
  const ptKey = (p: [number, number]) => `${Math.round(p[0] * 2)},${Math.round(p[1] * 2)}`;
  for (const r of city.roads) {
    if (r.kind === "steps" || r.bridge || (r.layer ?? 0) > 0) {
      if (r.points.length) {
        stepEndKeys.add(ptKey(r.points[0]!));
        stepEndKeys.add(ptKey(r.points[r.points.length - 1]!));
      }
    }
  }
  const elevSegs: Array<{ ax: number; az: number; bx: number; bz: number; halfW: number }> = [];
  for (const r of city.roads) {
    const connectedLanding =
      /footway|path|cycleway|pedestrian/i.test(r.kind) &&
      r.points.length >= 2 &&
      (stepEndKeys.has(ptKey(r.points[0]!)) || stepEndKeys.has(ptKey(r.points[r.points.length - 1]!)));
    if (r.kind !== "steps" && !r.bridge && (r.layer ?? 0) <= 0 && !connectedLanding) continue;
    const halfW = Math.max(2.0, roadWidth(r.kind, r.widthM) * 0.5);
    for (let i = 1; i < r.points.length; i++) {
      const [ax, az] = r.points[i - 1]!, [bx, bz] = r.points[i]!;
      elevSegs.push({ ax, az, bx, bz, halfW });
    }
  }
  const hitsElevOrStair = (px: number, pz: number) => {
    for (let i = 0; i < elevSegs.length; i++) {
      const s = elevSegs[i]!;
      const dx = s.bx - s.ax, dz = s.bz - s.az;
      const l2 = dx * dx + dz * dz;
      const t = l2 > 1e-4 ? THREE.MathUtils.clamp(((px - s.ax) * dx + (pz - s.az) * dz) / l2, 0, 1) : 0;
      const lim = s.halfW + 2.8;
      if ((px - (s.ax + dx * t)) ** 2 + (pz - (s.az + dz * t)) ** 2 < lim * lim) return true;
    }
    return false;
  };
  return city.roads.flatMap(roadsideLampPoints).filter(({ x, z }) =>
    !junctions.some((junction) => (junction.x - x) ** 2 + (junction.z - z) ** 2 < 5 ** 2) &&
    !mappedLamps.some(({ position }) => (position[0] - x) ** 2 + (position[1] - z) ** 2 < 6 ** 2) &&
    !hitsElevOrStair(x, z));
}

/** Real OSM greens/fixtures plus street hardware placed along mapped roads. */
/** Seat board bounds in bus-shelter-f786b4.glb, transformed with the shelter. */
export function modeledBusBench(x: number, z: number, yaw: number) {
  const nx = Math.sin(yaw), nz = Math.cos(yaw);
  return {
    x: x + Math.cos(yaw) * 0.90 + nx * 0.55,
    z: z - Math.sin(yaw) * 0.90 + nz * 0.55,
    yaw: yaw + Math.PI,
    seatY: 0.46,
  };
}

export function createStreetscape(
  scene: THREE.Scene,
  city: SliceCity,
  warmObject?: (object: THREE.Object3D, onReady: () => void) => void,
  physics?: PhysicsWorld,
  streamLamps = false,
) {
  const junctions = findIntersections(city.roads);
  const ownedColliders: ReturnType<PhysicsWorld["world"]["createCollider"]>[] = [];
  const root = new THREE.Group();
  root.name = "world2-streetscape";
  scene.add(root);
  const streetscapeChunks = new Map<string, { group: THREE.Group; cx: number; cz: number }>();
  const chunkFor = (x: number, z: number) => {
    const cx = Math.floor(x / 32);
    const cz = Math.floor(z / 32);
    const key = `${cx},${cz}`;
    let record = streetscapeChunks.get(key);
    if (!record) {
      const group = new THREE.Group();
      group.name = `world2-streetscape-chunk:${key}`;
      root.add(group);
      record = { group, cx, cz };
      streetscapeChunks.set(key, record);
    }
    return record.group;
  };
  const ownedGeometries = new Set<THREE.BufferGeometry>();
  const ownedMaterials = new Set<THREE.Material>();
  const busStopAtlas = createBusStopBoardAtlas(city.fixtures);
  ownedMaterials.add(busStopAtlas.material);
  const lampPoints: { position: THREE.Vector3; distance: number; color: number }[] = [];
  // Warm glowing ground pools + emissive lamp heads illuminate street lamps without adding 4 dynamic PointLights to every PBR fragment shader!
  const lampLights: THREE.PointLight[] = [];
  const riverTexture = surfaceCanvas("water");
  const assetLoader = createGLTFLoader();
  let disposed = false;
  let trafficSignalTemplate: THREE.Object3D | null = null;
  const signalActors: { axis: 0 | 1; red: THREE.MeshStandardMaterial; amber: THREE.MeshStandardMaterial; green: THREE.MeshStandardMaterial }[] = [];
  const signalGroups: THREE.Group[] = [];
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x30383b, metalness: 0.72, roughness: 0.42 });
  const lampHeadMat = new THREE.MeshStandardMaterial({ color: 0x374046, emissive: 0xffd992, emissiveIntensity: 0.03, metalness: 0.3, roughness: 0.35 });
  const lampBulbMat = new THREE.MeshBasicMaterial({ color: 0xffe4a8, transparent: true, opacity: 0, toneMapped: false });
  const lampPoolCanvas = document.createElement("canvas");
  lampPoolCanvas.width = 128;
  lampPoolCanvas.height = 128;
  const lampPoolCtx = lampPoolCanvas.getContext("2d");
  if (lampPoolCtx) {
    const grad = lampPoolCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
    grad.addColorStop(0, "rgba(255, 224, 160, 0.55)");
    grad.addColorStop(0.45, "rgba(255, 200, 120, 0.22)");
    grad.addColorStop(1, "rgba(255, 180, 90, 0)");
    lampPoolCtx.fillStyle = grad;
    lampPoolCtx.fillRect(0, 0, 128, 128);
  }
  const lampPoolTex = new THREE.CanvasTexture(lampPoolCanvas);
  lampPoolTex.colorSpace = THREE.SRGBColorSpace;
  const lampPoolMat = new THREE.MeshBasicMaterial({
    map: lampPoolTex,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  ownedMaterials.add(lampBulbMat);
  ownedMaterials.add(lampPoolMat);
  const busSignMat = new THREE.MeshStandardMaterial({ color: 0x176d68, roughness: 0.56 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x8e918d, roughness: 0.92 });
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x443a2c, roughness: 1 });
  const flowerMat = new THREE.MeshStandardMaterial({ color: 0xe7b878, roughness: 0.9 });
  const flowerPalette = [0xf2d57a, 0xe98c9c, 0xf4eee0, 0xb9a0dc].map((color) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.78 }),
  );
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x805b3c, roughness: 0.86 });
  const redFixtureMat = new THREE.MeshStandardMaterial({ color: 0xb72d28, roughness: 0.68 });
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x377e91, roughness: 0.24, metalness: 0.18 });
  const shorelineMat = new THREE.LineBasicMaterial({ color: 0x91c4c4, transparent: true, opacity: 0.52 });
  [lampMat, lampHeadMat, busSignMat, concreteMat, soilMat, flowerMat, ...flowerPalette, woodMat, redFixtureMat, waterMat, shorelineMat].forEach((material) => ownedMaterials.add(material));

  const addMesh = (geometry: THREE.BufferGeometry, material: THREE.Material, position: THREE.Vector3, rotationY = 0) => {
    ownedGeometries.add(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(position);
    mesh.rotation.y = rotationY;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };
  const box = new THREE.BoxGeometry(1, 1, 1);
  const pole = new THREE.CylinderGeometry(0.055, 0.085, 1, 10);
  const slimPole = new THREE.CylinderGeometry(0.035, 0.055, 1, 8);
  [box, pole, slimPole].forEach((geometry) => ownedGeometries.add(geometry));
  const primitiveGeometryCache = new Map<string, THREE.BufferGeometry>();
  const cachedGeometry = (key: string, create: () => THREE.BufferGeometry): THREE.BufferGeometry => {
    let geometry = primitiveGeometryCache.get(key);
    if (!geometry) {
      geometry = create();
      primitiveGeometryCache.set(key, geometry);
      ownedGeometries.add(geometry);
    }
    return geometry;
  };
  const sphere = (radius: number, width: number, height: number) =>
    cachedGeometry(`sphere:${radius}:${width}:${height}`, () => new THREE.SphereGeometry(radius, width, height));
  const cylinder = (top: number, bottom: number, height: number, radial: number) =>
    cachedGeometry(`cylinder:${top}:${bottom}:${height}:${radial}`, () => new THREE.CylinderGeometry(top, bottom, height, radial));

  // Land-use polygons of the same class share one material. Previously every
  // park/green strip created its own material, preventing batching and wasting
  // GPU state changes for identical terrain surfaces.
  const groundMaterials = new Map<string, THREE.MeshStandardMaterial>();
  const groundMaterial = (kind: string, isWater: boolean, surface?: string | null) => {
    const pitch = kind === "pitch";
    const surfaceKind = surface?.toLowerCase().replaceAll(" ", "_");
    const surfaceKey = surfaceKind && ({ asphalt: "asphalt", paved: "paved", concrete: "concrete", "concrete:plates": "concrete", paving_stones: "paving", sett: "paving", cobblestone: "paving", gravel: "gravel", fine_gravel: "gravel", compacted: "gravel", ground: "soil", dirt: "soil", earth: "soil", sand: "sand", wood: "wood", grass: "green" } as Record<string, string>)[surfaceKind];
    const key = `${isWater ? "water" : pitch ? "pitch" : surfaceKey ?? (/sand|beach|bare_rock|scree|mud/i.test(kind) ? "sand" : /flowerbed|flower/i.test(kind) ? "flowerbed" : /scrub|shrub|heath|street_planting/i.test(kind) ? "scrub" : /wood|forest|nature_reserve/i.test(kind) ? "forest" : /garden|park|grass|meadow|orchard|allotment|common|golf_course|cemetery|recreation_ground|village_green/i.test(kind) ? "green" : kind === "parking" || kind === "pedestrian_area" ? "concrete" : "land")}`;
    let material = groundMaterials.get(key);
    if (!material) {
      const ck = isWater ? "water" : coverKind(key);
      material = new THREE.MeshStandardMaterial({
        color: isWater ? 0x4c8d9f : 0xffffff,
        roughness: isWater ? 0.22 : 0.92,
        metalness: isWater ? 0.14 : 0,
        map: surfaceCanvas(ck),
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      if (!isWater && (ck === "grass" || ck === "forest")) {
        attachTidewaterGrassShader(material, ck === "forest" ? "forest" : key === "scrub" ? "scrub" : "meadow");
      }
      groundMaterials.set(key, material);
      ownedMaterials.add(material);
    }
    return material;
  };

  // OSM landuse/leisure polygons are rendered as actual green-space shapes.
  for (const area of city.greenAreas ?? []) {
    const first = area.footprint[0];
    const origin: [number, number] | undefined = first
      ? [Math.round(first[0] / 18) * 18, Math.round(first[1] / 18) * 18]
      : undefined;
    const geometry = areaGeometry(area.footprint, groundCoverElevation(area), area.holes, origin);
    if (!geometry) continue;
    ownedGeometries.add(geometry);
    const isWater = /water|wetland|aquaculture/i.test(area.kind);
    const turf = groundMaterial(area.kind, isWater, area.surface);
    const mesh = new THREE.Mesh(geometry, turf);
    if (origin) mesh.position.set(origin[0], 0, origin[1]);
    mesh.name = area.name ?? `OSM ${area.kind}`;
    // Large land-cover polygons should keep stable albedo; projected city
    // shadows on kilometre-scale wetland/park shapes caused broad dark bands.
    mesh.receiveShadow = !isWater && area.footprint.length < 500;
    mesh.userData.continuousGroundCover = true;
    root.add(mesh);
    if (/flowerbed/i.test(area.kind)) {
      const ring = area.footprint.slice(0, -1);
      const minX = Math.min(...ring.map((point) => point[0]));
      const maxX = Math.max(...ring.map((point) => point[0]));
      const minZ = Math.min(...ring.map((point) => point[1]));
      const maxZ = Math.max(...ring.map((point) => point[1]));
      const stride = Math.max(1.4, Math.sqrt(Math.max(1, (maxX - minX) * (maxZ - minZ) / 72)));
      let planted = 0;
      for (let z = minZ + stride / 2; z < maxZ && planted < 72; z += stride) {
        for (let x = minX + stride / 2; x < maxX && planted < 72; x += stride) {
          if (!insideArea(x, z, ring)) continue;
          const seed = stableHash(`${area.id}:${Math.round(x / stride)}:${Math.round(z / stride)}`);
          const bloom = new THREE.Mesh(sphere(0.095, 7, 5), flowerPalette[seed % flowerPalette.length]!);
          bloom.position.set(x, 0.19 + ((seed >>> 8) % 9) / 100, z);
          bloom.scale.set(1, 0.75, 1);
          bloom.castShadow = false;
          root.add(bloom);
          planted++;
        }
      }
    }
    if (isWater) {
      const shoreline = new THREE.BufferGeometry().setFromPoints(area.footprint.slice(0, -1).map(([x, z]) => new THREE.Vector3(x, 0.032, z)));
      ownedGeometries.add(shoreline);
      root.add(new THREE.LineLoop(shoreline, shorelineMat));
      for (const hole of area.holes ?? []) {
        const innerShore = new THREE.BufferGeometry().setFromPoints(hole.slice(0, -1).map(([x, z]) => new THREE.Vector3(x, 0.032, z)));
        ownedGeometries.add(innerShore);
        root.add(new THREE.LineLoop(innerShore, shorelineMat));
      }
    }
    // Sport-specific markings and equipment use the actual OSM pitch footprint.
    if (area.kind === "pitch") {
      const lineGeo = pitchMarkings(area);
      const frame = pitchFrame(area.footprint);
      if (lineGeo && frame) {
        ownedGeometries.add(lineGeo);
        const lineMat = new THREE.LineBasicMaterial({ color: area.sport === "basketball" ? 0xe4d5aa : 0xe6e4d5, transparent: true, opacity: 0.88 });
        ownedMaterials.add(lineMat);
        root.add(new THREE.LineSegments(lineGeo, lineMat));
        if (area.sport === "soccer") {
          const goalPostMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.35, roughness: 0.28 });
          const goalNetMat = new THREE.MeshBasicMaterial({
            color: 0xf8fafc,
            wireframe: true,
            transparent: true,
            opacity: 0.65,
            side: THREE.DoubleSide,
          });
          ownedMaterials.add(goalPostMat);
          ownedMaterials.add(goalNetMat);
          for (const end of [-1, 1]) {
            const goalWidth = Math.min(5.2, Math.max(3.2, frame.width * 0.32));
            const goalH = 2.35;
            const goalDepth = 1.65;
            const goalGroup = new THREE.Group();
            goalGroup.name = "park-soccer-goal";
            const mouthCenter = frame.point(end * (frame.length / 2 - 0.45), 0, 0);
            goalGroup.position.copy(mouthCenter);
            goalGroup.rotation.y = frame.yaw + (end > 0 ? Math.PI : 0);
            goalGroup.userData.goalPos = { x: mouthCenter.x, y: mouthCenter.y, z: mouthCenter.z };
            const postGeo = new THREE.CylinderGeometry(0.055, 0.055, goalH, 10);
            const barGeo = new THREE.CylinderGeometry(0.055, 0.055, goalWidth, 10);
            const backNetGeo = new THREE.PlaneGeometry(goalWidth, goalH, 12, 6);
            const topNetGeo = new THREE.PlaneGeometry(goalWidth, goalDepth, 12, 4);
            const sideNetGeo = new THREE.PlaneGeometry(goalDepth, goalH, 4, 6);
            for (const g of [postGeo, barGeo, backNetGeo, topNetGeo, sideNetGeo]) ownedGeometries.add(g);
            for (const sx of [-goalWidth / 2, goalWidth / 2]) {
              const post = new THREE.Mesh(postGeo, goalPostMat);
              post.position.set(sx, goalH / 2, 0);
              const rearBar = new THREE.Mesh(postGeo, goalPostMat);
              rearBar.position.set(sx, goalH / 2, -goalDepth);
              const sideNet = new THREE.Mesh(sideNetGeo, goalNetMat);
              sideNet.rotation.y = Math.PI / 2;
              sideNet.position.set(sx, goalH / 2, -goalDepth / 2);
              goalGroup.add(post, rearBar, sideNet);
            }
            const crossbar = new THREE.Mesh(barGeo, goalPostMat);
            crossbar.rotation.z = Math.PI / 2;
            crossbar.position.set(0, goalH, 0);
            const backNet = new THREE.Mesh(backNetGeo, goalNetMat);
            backNet.position.set(0, goalH / 2, -goalDepth);
            const topNet = new THREE.Mesh(topNetGeo, goalNetMat);
            topNet.rotation.x = Math.PI / 2;
            topNet.position.set(0, goalH, -goalDepth / 2);
            goalGroup.add(crossbar, backNet, topNet);
            const dimensions = { halfWidth: goalWidth / 2, height: goalH, depth: goalDepth, postRadius: 0.055 };
            goalGroup.userData.goalDimensions = dimensions;
            if (physics) ownedColliders.push(...createFootballGoal(mouthCenter, goalGroup.rotation.y, dimensions).addColliders(physics));
            root.add(goalGroup);
          }
        } else if (area.sport === "basketball") {
          const glassMat = new THREE.MeshStandardMaterial({
            color: 0xe0f2fe,
            transparent: true,
            opacity: 0.42,
            roughness: 0.12,
            metalness: 0.25,
          });
          const padMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.55 });
          const rimMat = new THREE.MeshStandardMaterial({ color: 0xf97316, metalness: 0.55, roughness: 0.3 });
          const netMat = new THREE.MeshBasicMaterial({
            color: 0xf8fafc,
            wireframe: true,
            transparent: true,
            opacity: 0.78,
          });
          const squareMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
          for (const m of [glassMat, padMat, rimMat, netMat, squareMat]) ownedMaterials.add(m);
          const hoopGeometry = new THREE.TorusGeometry(0.24, 0.022, 8, 22);
          const netGeometry = new THREE.CylinderGeometry(0.23, 0.14, 0.44, 12, 4, true);
          ownedGeometries.add(hoopGeometry);
          ownedGeometries.add(netGeometry);
          for (const end of [-1, 1]) {
            const hoopGroup = new THREE.Group();
            hoopGroup.name = "park-bball-hoop";
            const rimWorld = frame.point(end * (frame.length / 2 - 1.55), 0, 3.05);
            hoopGroup.userData.rimPos = { x: rimWorld.x, y: rimWorld.y, z: rimWorld.z };
            // Padded stanchion post + angled extension arm
            const postBase = frame.point(end * (frame.length / 2 - 0.55), 0, 1.55);
            const support = addMesh(slimPole, lampMat, postBase, frame.yaw);
            support.scale.set(1.6, 3.15, 1.6);
            const pad = addMesh(box, padMat, frame.point(end * (frame.length / 2 - 0.55), 0, 0.95), frame.yaw);
            pad.scale.set(0.26, 1.85, 0.26);
            const boom = addMesh(box, lampMat, frame.point(end * (frame.length / 2 - 0.90), 0, 3.10), frame.yaw);
            boom.scale.set(0.14, 0.14, 0.76);
            // Tempered glass backboard + crisp white shooter's border
            const boardPos = frame.point(end * (frame.length / 2 - 1.18), 0, 3.32);
            const board = new THREE.Mesh(box, glassMat);
            board.position.copy(boardPos);
            board.rotation.y = frame.yaw;
            board.scale.set(1.82, 1.08, 0.06);
            const frameTop = new THREE.Mesh(box, squareMat);
            frameTop.position.copy(boardPos).add(new THREE.Vector3(0, 0.53, 0));
            frameTop.rotation.y = frame.yaw;
            frameTop.scale.set(1.84, 0.04, 0.07);
            const frameBot = new THREE.Mesh(box, squareMat);
            frameBot.position.copy(boardPos).add(new THREE.Vector3(0, -0.53, 0));
            frameBot.rotation.y = frame.yaw;
            frameBot.scale.set(1.84, 0.04, 0.07);
            // Breakaway orange rim + tapered woven nylon net
            const hoop = new THREE.Mesh(hoopGeometry, rimMat);
            hoop.rotation.x = Math.PI / 2;
            hoop.rotation.y = frame.yaw;
            hoop.position.copy(rimWorld);
            const net = new THREE.Mesh(netGeometry, netMat);
            net.position.set(rimWorld.x, rimWorld.y - 0.22, rimWorld.z);
            hoopGroup.add(board, frameTop, frameBot, hoop, net);
            root.add(hoopGroup);
          }
        }
      }
    }
  }

  // Preserve mapped river/canal/stream courses as water ribbons when OSM
  // has a centreline instead of a closed bank polygon. Use the surveyed
  // width when present, with conservative class widths only as an LOD fallback.
  const fallbackWaterwayWidth: Record<string, number> = {
    river: 8, tidal_channel: 8, canal: 6, stream: 3, drain: 1.5, ditch: 1.5,
  };
  for (const waterway of city.waterways ?? []) {
    const width = Math.min(80, waterway.widthM && waterway.widthM > 0
      ? waterway.widthM : fallbackWaterwayWidth[waterway.kind] ?? 3);
    const ribbon = polylineRibbon(waterway.points, width, 0.024);
    if (!ribbon.count) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(ribbon.positions, 3));
    geometry.computeVertexNormals();
    ownedGeometries.add(geometry);
    const mesh = new THREE.Mesh(geometry, waterMat);
    mesh.name = waterway.name ?? `OSM ${waterway.kind}`;
    mesh.userData.continuousGroundCover = true;
    mesh.receiveShadow = false;
    root.add(mesh);
  }

  // OSM-mapped bus stops get a readable Shenzhen-style pole sign and bench.
  let shelterTemplate: THREE.Group | null = null;
  let shelterPromise: Promise<THREE.Group> | null = null;
  const curbPlacement = createCurbPlacement();
  for (const road of city.roads) curbPlacement.addRoad(road);
  const crossings = (city.fixtures ?? []).filter((fixture) => fixture.kind === "crossing");
  const displayedPlatforms: BusPlatform[] = [];
  for (const fixture of city.fixtures ?? []) {
    if (fixture.kind !== "bus_stop") continue;
    const pose = curbPlacement.busStop(fixture, crossings);
    if (!pose) continue;
    const platform = { ...pose, name: fixture.name || "公交站" };
    if (displayedPlatforms.some((other) => sameBusPlatform(platform, other))) continue;
    displayedPlatforms.push(platform);
    const { x, z, yaw } = pose;
    // Keep the shelter and its nameboard on the same side of the street.
    const markerX = x + Math.cos(yaw) * 2.45;
    const markerZ = z - Math.sin(yaw) * 2.45;
    // Solid hollow U-shaped Rapier colliders for the bus shelter (back glass wall, left/right side panels, bench & sign pole)
    // so players can walk into the open front from the road, while NEVER walking/driving through the shelter walls!
    if (physics) {
      const vx = Math.cos(yaw), vz = -Math.sin(yaw);
      const nx = Math.sin(yaw), nz = Math.cos(yaw);
      const qRot = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
      // Back glass wall (sidewalk side, +nx/+nz offset)
      ownedColliders.push(physics.world.createCollider(
        physics.rapier.ColliderDesc.cuboid(2.12, 1.32, 0.14)
          .setTranslation(x + nx * 0.56, 1.32, z + nz * 0.56)
          .setRotation(qRot),
      ));
      // Left & right side glass/ad panels
      for (const side of [-1, 1] as const) {
        ownedColliders.push(physics.world.createCollider(
          physics.rapier.ColliderDesc.cuboid(0.14, 1.32, 0.72)
            .setTranslation(x + vx * side * 2.06, 1.32, z + vz * side * 2.06)
            .setRotation(qRot),
        ));
      }
      const bench = modeledBusBench(x, z, yaw);
      ownedColliders.push(physics.world.createCollider(
        physics.rapier.ColliderDesc.cuboid(0.85, bench.seatY / 2, 0.21)
          .setTranslation(bench.x, bench.seatY / 2, bench.z)
          .setRotation(qRot),
      ));
      // Bus stop sign pole
      ownedColliders.push(physics.world.createCollider(
        physics.rapier.ColliderDesc.cylinder(1.45, 0.12)
          .setTranslation(markerX, 1.45, markerZ),
      ));
    }
    addMesh(pole, lampMat, new THREE.Vector3(markerX, 1.45, markerZ), yaw).scale.y = 2.9;
    addMesh(box, busSignMat, new THREE.Vector3(markerX, 2.85, markerZ), yaw).scale.set(0.66, 0.82, 0.09);
    const boardGeometry = new THREE.PlaneGeometry(0.57, 0.74);
    const uv = busStopAtlas.uvById.get(fixture.id);
    if (uv) {
      const uvs = boardGeometry.getAttribute("uv");
      for (let vertex = 0; vertex < uvs.count; vertex++) {
        uvs.setXY(vertex, uvs.getX(vertex) === 0 ? uv.u0 : uv.u1, uvs.getY(vertex) === 0 ? uv.v0 : uv.v1);
      }
      uvs.needsUpdate = true;
    }
    const board = new THREE.Mesh(boardGeometry, busStopAtlas.material);
    ownedGeometries.add(board.geometry);
    board.rotation.y = yaw;
    board.position.set(markerX + Math.sin(yaw) * 0.052, 2.85, markerZ + Math.cos(yaw) * 0.052);
    root.add(board);
    shelterPromise ??= assetLoader.loadAsync("./models/world/streetscape/bus-shelter-f786b4.glb").then(({ scene: template }) => new Promise<THREE.Group>((resolve) => {
      template.name = "Polyfork bus shelter";
      template.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.isMesh) { mesh.castShadow = false; mesh.receiveShadow = false; }
      });
      const ready = () => {
        if (disposed) disposeLoadedObject(template);
        else shelterTemplate = template;
        resolve(template);
      };
      if (warmObject) warmObject(template, ready);
      else ready();
    }));
    void shelterPromise.then((template) => {
      if (disposed) return;
      const shelter = template.clone(true);
      shelter.name = `Polyfork bus shelter — ${fixture.name ?? fixture.id}`;
      shelter.position.set(x, 0, z);
      // Orient the shelter's open front & bench toward the road (180° opposite the sidewalk-facing sign yaw)
      shelter.rotation.y = yaw + Math.PI;
      shelter.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.isMesh) { mesh.castShadow = false; mesh.receiveShadow = false; }
      });
      chunkFor(x, z).add(shelter);
    }).catch((error: unknown) => console.warn("[world2] bus shelter GLB unavailable", error));

  }

  const lampPoolGeo = new THREE.CircleGeometry(3.8, 18);
  lampPoolGeo.rotateX(-Math.PI / 2);
  ownedGeometries.add(lampPoolGeo);
  // Street lights follow the real OSM road lines and stay on mapped sidewalks.
  const roadsideLamps = streamLamps ? [] : mappedRoadLampPoints(city, junctions);
  for (const [lampIndex, position] of roadsideLamps.entries()) {
    const g = new THREE.Group();
    g.name = "mapped-roadside-street-lamp";
    g.position.set(position.x, 0, position.z);
    g.rotation.y = position.yaw;
    root.add(g);
    const shaft = new THREE.Mesh(pole, lampMat);
    shaft.name = "procedural-lamp-fallback";
    shaft.position.y = position.height / 2;
    shaft.scale.y = position.height;
    const arm = new THREE.Mesh(box, lampMat);
    arm.name = "procedural-lamp-fallback";
    arm.position.set(0.63, position.height - 0.13, 0);
    arm.scale.set(1.3, 0.075, 0.075);
    const head = new THREE.Mesh(box, lampHeadMat);
    head.name = "procedural-lamp-fallback";
    head.position.set(1.17, position.height - 0.18, 0);
    head.scale.set(0.51, 0.11, 0.24);
    const bulb = new THREE.Mesh(sphere(0.14, 10, 8), lampBulbMat);
    bulb.position.set(1.17, position.height - 0.25, 0);
    const pool = new THREE.Mesh(lampPoolGeo, lampPoolMat);
    pool.position.set(1.17, 0.038, 0);
    pool.renderOrder = 2;
    g.add(shaft, arm, head, bulb, pool);
    if (lampIndex % 2 === 0) {
      lampPoints.push({
        position: g.localToWorld(new THREE.Vector3(1.17, position.height - 0.24, 0)),
        distance: position.height * 2.2,
        color: 0xffe6bf,
      });
    }
  }

  const addSignal = (x: number, z: number, yaw: number, axis: 0 | 1 = 0) => {
    const lights = {
      red: new THREE.MeshStandardMaterial({ color: 0x7a2420, emissive: 0xff2119, emissiveIntensity: 1.85, roughness: 0.25 }),
      amber: new THREE.MeshStandardMaterial({ color: 0x8a651b, emissive: 0xffb51d, emissiveIntensity: 0.05, roughness: 0.25 }),
      green: new THREE.MeshStandardMaterial({ color: 0x195a36, emissive: 0x2aff79, emissiveIntensity: 0.05, roughness: 0.25 }),
    };
    Object.values(lights).forEach((material) => ownedMaterials.add(material));
    signalActors.push({ axis, ...lights });
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = yaw;
    root.add(group);
    signalGroups.push(group);
    const shaft = new THREE.Mesh(slimPole, lampMat);
    shaft.name = "procedural-signal-fallback";
    shaft.position.set(0, 2.1, 0);
    shaft.scale.y = 4.2;
    const arm = new THREE.Mesh(box, lampMat);
    arm.name = "procedural-signal-fallback";
    arm.position.set(0.65, 3.85, 0);
    arm.scale.set(1.35, 0.1, 0.1);
    const head = new THREE.Mesh(box, lampMat);
    head.name = "procedural-signal-fallback";
    head.position.set(0.28, 3.15, 0);
    head.scale.set(0.36, 1.02, 0.32);
    group.add(shaft, arm, head);
    [lights.red, lights.amber, lights.green].forEach((material, i) => {
      const lens = new THREE.Mesh(sphere(0.082, 10, 8), material);
      lens.position.set(0.02, 3.22 - i * 0.31, 0.22);
      group.add(lens);
    });
  };

  // Pre-collect elevated bridges, viaducts & pedestrian staircases so ground-level
  // street lamps, stop signs, power poles, and fire hydrants NEVER clip through them!
  const elevatedAndStairSegs: Array<{ ax: number; az: number; bx: number; bz: number; halfW: number }> = [];
  for (const r of city.roads) {
    if (!isElevatedRoad(r) && !r.bridge && r.kind !== "steps") continue;
    const halfW = Math.max(1.8, roadWidth(r.kind, r.widthM) * 0.5);
    for (let i = 1; i < r.points.length; i++) {
      const [ax, az] = r.points[i - 1]!, [bx, bz] = r.points[i]!;
      elevatedAndStairSegs.push({ ax, az, bx, bz, halfW });
    }
  }
  const nearElevatedOrStair = (px: number, pz: number, pad = 2.4): boolean => {
    for (let i = 0; i < elevatedAndStairSegs.length; i++) {
      const s = elevatedAndStairSegs[i]!;
      const lim = s.halfW + pad;
      if (px < Math.min(s.ax, s.bx) - lim || px > Math.max(s.ax, s.bx) + lim ||
          pz < Math.min(s.az, s.bz) - lim || pz > Math.max(s.az, s.bz) + lim) continue;
      const dx = s.bx - s.ax, dz = s.bz - s.az;
      const l2 = dx * dx + dz * dz;
      const t = l2 > 1e-4 ? THREE.MathUtils.clamp(((px - s.ax) * dx + (pz - s.az) * dz) / l2, 0, 1) : 0;
      if ((px - (s.ax + dx * t)) ** 2 + (pz - (s.az + dz * t)) ** 2 < lim * lim) return true;
    }
    return false;
  };

  // OSM crossing nodes supplement the existing intersection zebra crossings.
  for (const fixture of city.fixtures ?? []) {
    if (fixture.kind === "street_lamp") {
      if (streamLamps) continue;
      const [x, z] = fixture.position;
      if (nearElevatedOrStair(x, z, 2.5)) continue;
      const yaw = nearestRoadYaw(fixture, city);
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = yaw;
      root.add(g);
      const shaft = new THREE.Mesh(pole, lampMat);
      shaft.position.y = 3.05;
      shaft.scale.y = 6.1;
      const arm = new THREE.Mesh(box, lampMat);
      arm.position.set(0.46, 5.85, 0);
      arm.scale.set(1, 0.065, 0.065);
      const head = new THREE.Mesh(box, lampHeadMat);
      head.position.set(0.88, 5.78, 0);
      head.scale.set(0.42, 0.11, 0.24);
      const bulb = new THREE.Mesh(sphere(0.13, 10, 8), lampBulbMat);
      bulb.position.set(0.88, 5.71, 0);
      const pool = new THREE.Mesh(lampPoolGeo, lampPoolMat);
      pool.position.set(0.88, 0.038, 0);
      pool.renderOrder = 2;
      g.add(shaft, arm, head, bulb, pool);
      lampPoints.push({ position: g.localToWorld(new THREE.Vector3(0.88, 5.65, 0)), distance: 10, color: 0xffd9a1 });
      continue;
    }
    if (fixture.kind === "barrier") {
      const [x, z] = fixture.position;
      if (fixture.subkind === "bollard" || fixture.subkind === "cycle_barrier") {
        addMesh(slimPole, concreteMat, new THREE.Vector3(x, 0.48, z)).scale.y = 0.96;
      }
      continue;
    }
    if (fixture.kind === "bench") {
      const [x, z] = fixture.position;
      const yaw = nearestRoadYaw(fixture, city);
      for (let slat = -1; slat <= 1; slat++) {
        addMesh(box, woodMat, new THREE.Vector3(x, 0.49 + slat * 0.095, z + slat * 0.08), yaw).scale.set(1.65, 0.07, 0.12);
      }
      for (const leg of [-0.58, 0.58]) addMesh(box, lampMat, new THREE.Vector3(x + leg, 0.24, z), yaw).scale.set(0.09, 0.46, 0.36);
      continue;
    }
    if (fixture.kind === "waste_basket" || fixture.kind === "recycling") {
      const [x, z] = fixture.position;
      addMesh(cylinder(0.19, 0.22, 0.58, 12), fixture.kind === "recycling" ? busSignMat : lampMat, new THREE.Vector3(x, 0.35, z));
      addMesh(cylinder(0.22, 0.22, 0.07, 12), concreteMat, new THREE.Vector3(x, 0.66, z));
      continue;
    }
    if (fixture.kind === "fire_hydrant") {
      const [x, z] = fixture.position;
      if (nearElevatedOrStair(x, z, 2.5)) continue;
      addMesh(cylinder(0.13, 0.17, 0.52, 10), redFixtureMat, new THREE.Vector3(x, 0.29, z));
      addMesh(sphere(0.15, 9, 7), redFixtureMat, new THREE.Vector3(x, 0.57, z));
      for (const side of [-1, 1]) addMesh(cylinder(0.07, 0.09, 0.14, 8), redFixtureMat, new THREE.Vector3(x + side * 0.16, 0.34, z), Math.PI / 2);
      continue;
    }
    if (fixture.kind === "fountain" || fixture.kind === "drinking_water") {
      const [x, z] = fixture.position;
      addMesh(cylinder(0.72, 0.78, 0.34, 20), concreteMat, new THREE.Vector3(x, 0.17, z));
      addMesh(cylinder(0.61, 0.61, 0.06, 20), waterMat, new THREE.Vector3(x, 0.36, z));
      addMesh(slimPole, concreteMat, new THREE.Vector3(x, 0.74, z)).scale.y = 0.7;
      continue;
    }
    if (fixture.kind === "stop_sign" || fixture.kind === "give_way") {
      const [x, z] = fixture.position;
      if (nearElevatedOrStair(x, z, 2.4)) continue;
      const yaw = nearestRoadYaw(fixture, city);
      addMesh(slimPole, lampMat, new THREE.Vector3(x, 1.15, z), yaw).scale.y = 2.3;
      const signGeo = cylinder(0.28, 0.28, 0.055, fixture.kind === "stop_sign" ? 8 : 3);
      const sign = new THREE.Mesh(signGeo, redFixtureMat);
      sign.rotation.set(Math.PI / 2, yaw, 0);
      sign.position.set(x + Math.sin(yaw) * 0.1, 2.16, z + Math.cos(yaw) * 0.1);
      root.add(sign);
      continue;
    }
    if (fixture.kind !== "traffic_signal" && fixture.kind !== "power_pole") continue;
    const [x, z] = fixture.position;
    const yaw = nearestRoadYaw(fixture, city);
    if (fixture.kind === "power_pole") {
      if (nearElevatedOrStair(x, z, 2.6)) continue;
      addMesh(slimPole, lampMat, new THREE.Vector3(x, 4.2, z), yaw).scale.y = 8.4;
      const crossarm = addMesh(box, lampMat, new THREE.Vector3(x, 7.3, z), yaw);
      crossarm.scale.set(1.35, 0.09, 0.09);
      continue;
    }
    // Legacy center-of-road `traffic-light-5e5ae6.glb` meshes are intentionally disabled;
    // `streetMicroEcology.ts` renders clean sidewalk-mounted Shenzhen overhead L-cantilever
    // gantries (with 3D LED countdowns) + ground-level pedestrian signals strictly OFF asphalt!
  }

  // Add inferred signal pairs at arterial and urban junctions without a mapped
  // OSM traffic-signal node nearby, so survey data always wins over estimates.
  const isSignalKind = (road?: SliceRoad) => {
    if (!road) return false;
    if (road.kind === "trunk" || road.kind === "primary" || road.kind === "secondary" || road.kind === "tertiary") return true;
    return (road.kind === "unclassified" || road.kind === "residential") && roadWidth(road.kind, road.widthM) >= 7.5;
  };
  const signalCandidates = junctions.filter((intersection) => {
    const a = city.roads.find((road) => road.id === intersection.roadIds[0]);
    const b = city.roads.find((road) => road.id === intersection.roadIds[1]);
    const major = isSignalKind(a) || isSignalKind(b);
    const mappedNearby = (city.fixtures ?? []).some((fixture) => fixture.kind === "traffic_signal" &&
      Math.hypot(fixture.position[0] - intersection.x, fixture.position[1] - intersection.z) < 12);
    return major && !mappedNearby;
  });
  const signalJunctions: typeof signalCandidates = [];
  for (const candidate of signalCandidates) {
    // `findIntersections` keeps one record per crossing axis so it can draw
    // both zebra walks. A signal group belongs to the physical junction, so
    // collapse those axis records and keep inferred signals at least 38 m
    // apart along a shared mapped main-road way. OSM signal nodes still win.
    const duplicateJunction = signalJunctions.some((placed) =>
      Math.hypot(placed.x - candidate.x, placed.z - candidate.z) < 3,
    );
    const sameRoadTooClose = signalJunctions.some((placed) =>
      placed.roadIds.some((id) => candidate.roadIds.includes(id)) &&
      Math.hypot(placed.x - candidate.x, placed.z - candidate.z) < 38,
    );
    if (!duplicateJunction && !sameRoadTooClose) signalJunctions.push(candidate);
  }
  // Legacy base-slice corner `addSignal` (teal boxy `traffic-light-5e5ae6.glb`) and unguarded
  // corner `planterShrubs` are intentionally skipped here because they lacked cross-road clearance
  // checks and could land inside zebra crossings; `streetMicroEcology.ts` now handles 100% of
  // intersection signals & sidewalk planters uniformly with strict `!isOnAnyMotorRoad` clearance!
  void addSignal;
  if (signalGroups.length > 0) {
    void assetLoader.loadAsync("./models/world/streetscape/traffic-light-5e5ae6.glb").then(({ scene: template }) => {
      trafficSignalTemplate = template;
      template.name = "Polyfork traffic signal";
      template.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.isMesh) { mesh.castShadow = false; mesh.receiveShadow = false; }
      });
      if (disposed) { disposeLoadedObject(template); return; }
      const attach = () => {
        if (disposed) { disposeLoadedObject(template); return; }
        for (const actor of signalGroups) {
          for (const child of [...actor.children]) {
            if ((child as THREE.Mesh).isMesh && child.name === "procedural-signal-fallback") actor.remove(child);
          }
          actor.add(template.clone(true));
        }
      };
      if (warmObject) warmObject(template, attach);
      else attach();
    }).catch((error: unknown) => console.warn("[world2] traffic-light GLB unavailable; keeping procedural fallback", error));
  }

  // Power lines use mapped OSM polylines and a modest catenary sag.
  for (const line of city.utilityLines ?? []) {
    for (let i = 0; i + 1 < line.points.length; i++) {
      const a = line.points[i]!;
      const b = line.points[i + 1]!;
      const start = new THREE.Vector3(a[0], 7.2, a[1]);
      const end = new THREE.Vector3(b[0], 7.2, b[1]);
      const mid = start.clone().add(end).multiplyScalar(0.5).add(new THREE.Vector3(0, -0.65, 0));
      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const geometry = new THREE.TubeGeometry(curve, 12, 0.018, 5, false);
      ownedGeometries.add(geometry);
      const cableMat = new THREE.MeshStandardMaterial({ color: 0x252a2d, roughness: 0.82 });
      ownedMaterials.add(cableMat);
      root.add(new THREE.Mesh(geometry, cableMat));
    }
  }

  const streetBarriers = createStreamedStreetBarriers(scene, city.streetLines ?? []);

  // Convert repeated, static fixture meshes into instanced batches. Street
  // furniture was previously submitted as hundreds of separate Mesh draws
  // even when every object used the same box, pole or cached shrub geometry.
  // Only direct children are compacted; animated signal/lamp groups and
  // authored GLB groups keep their own transforms and materials.
  const batches = new Map<string, { geometry: THREE.BufferGeometry; material: THREE.Material; meshes: THREE.Mesh[]; castShadow: boolean; receiveShadow: boolean; renderOrder: number }>();
  for (const child of [...root.children]) {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material) || mesh.morphTargetInfluences || mesh.material.transparent) continue;
    const material = mesh.material;
    // Keep batches spatially bounded: a city-wide InstancedMesh has one huge
    // bounding sphere and defeats frustum culling by drawing every instance
    // whenever any one instance is visible.
    const chunkX = Math.floor(mesh.position.x / 32);
    const chunkZ = Math.floor(mesh.position.z / 32);
    const key = `${chunkX},${chunkZ}|${mesh.geometry.uuid}|${material.uuid}|${Number(mesh.castShadow)}|${Number(mesh.receiveShadow)}|${mesh.renderOrder}`;
    let batch = batches.get(key);
    if (!batch) {
      batch = { geometry: mesh.geometry, material, meshes: [], castShadow: mesh.castShadow, receiveShadow: mesh.receiveShadow, renderOrder: mesh.renderOrder };
      batches.set(key, batch);
    }
    batch.meshes.push(mesh);
  }
  for (const [key, batch] of batches) {
    if (batch.meshes.length < 2) continue;
    const instances = new THREE.InstancedMesh(batch.geometry, batch.material, batch.meshes.length);
    instances.name = `street-fixture-batch:${key}`;
    instances.castShadow = batch.castShadow;
    instances.receiveShadow = batch.receiveShadow;
    instances.renderOrder = batch.renderOrder;
    instances.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    batch.meshes.forEach((mesh, index) => {
      mesh.updateMatrix();
      instances.setMatrixAt(index, mesh.matrix);
      root.remove(mesh);
    });
    instances.instanceMatrix.needsUpdate = true;
    instances.computeBoundingSphere();
    const chunk = key.split("|")[0]!.split(",").map(Number);
    chunkFor(((chunk[0] ?? 0) + 0.5) * 32, ((chunk[1] ?? 0) + 0.5) * 32).add(instances);
  }

  // Spatially group localized props, including authored shelters and lamp
  // clusters. Keep wide rivers/parks as global meshes so they do not vanish
  // when their center is outside the nearby detail window.
  for (const child of [...root.children]) {
    if (child.name.startsWith("world2-streetscape-chunk:")) continue;
    if (child.userData.continuousGroundCover) continue;
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const size = mesh.geometry.boundingBox?.getSize(new THREE.Vector3());
      if (size && (size.x > 64 || size.z > 64)) continue;
    } else if (!(child instanceof THREE.Group)) {
      continue;
    }
    const p = child.position;
    chunkFor(p.x, p.z).attach(child);
  }

  let elapsed = 0;
  let lastNightState = -1;
  let lastLampKey = "";
  let lastSignalState = -1;
  let activeFocusKey = "";
  let activeMapMode = false;
  let activeExterior = true;
  return {
    signals: [
      ...(city.fixtures ?? []).filter((fixture) => fixture.kind === "traffic_signal").map((fixture) => ({
        x: fixture.position[0], z: fixture.position[1], yaw: nearestRoadYaw(fixture, city),
      })),
      ...signalJunctions.flatMap((intersection) => {
        const road = city.roads.find((candidate) => candidate.id === intersection.roadIds[0]);
        return road ? [{ x: intersection.x, z: intersection.z, yaw: roadYawAt(road, intersection.x, intersection.z) }] : [];
      }),
    ],
    stats: { lamps: roadsideLamps.length, litNodes: lampLights.length, greenAreas: city.greenAreas?.length ?? 0, fixtures: city.fixtures?.length ?? 0, signalizedJunctions: signalJunctions.length },
    update(dt: number, hour: number, focus?: { x: number; z: number }, mapMode = false, exterior = true, streetProps = true) {
      elapsed += Math.max(0, dt);
      // Base Nanshan streetscape only covers ~750m around (0, 0); cull entire 3,042-mesh root when far away!
      const nearBase = !focus || (focus.x * focus.x + focus.z * focus.z) <= 950 * 950;
      root.visible = exterior && nearBase;
      streetBarriers.setVisible(exterior && streetProps && !mapMode && nearBase);
      if (!root.visible) return;
      if (focus) {
        const key = `${Math.floor(focus.x / 32)},${Math.floor(focus.z / 32)}`;
        if (key !== activeFocusKey || mapMode !== activeMapMode || streetProps !== activeExterior) {
          activeFocusKey = key;
          activeMapMode = mapMode;
          activeExterior = streetProps;
          const radius = 128;
          for (const { group, cx, cz } of streetscapeChunks.values()) {
            const dx = (cx + 0.5) * 32 - focus.x;
            const dz = (cz + 0.5) * 32 - focus.z;
            group.visible = streetProps && !mapMode && dx * dx + dz * dz <= radius * radius;
          }
        }
      }
      const night = hour < 6.2 || hour >= 17.8 ? 1 : 0;
      if (night !== lastNightState) {
        lastNightState = night;
        lampHeadMat.emissiveIntensity = night * 2.2;
        lampBulbMat.opacity = night * 0.96;
        lampPoolMat.opacity = night * 0.85;
      }
      const lampKey = focus ? `${Math.floor(focus.x / 8)},${Math.floor(focus.z / 8)}:${night}:${mapMode}:${exterior}` : "";
      if (lampKey !== lastLampKey) {
        lastLampKey = lampKey;
        const nearest = focus && night && exterior && !mapMode ? lampPoints.map((entry) => ({
          entry, square: (entry.position.x - focus.x) ** 2 + (entry.position.z - focus.z) ** 2,
        })).filter(({ square }) => square <= 42 ** 2).sort((a, b) => a.square - b.square) : [];
        lampLights.forEach((light, index) => {
          const point = nearest[index]?.entry;
          // Three.js physical decay=2 at ~5.5 m lamp height needs ~22 cd to visibly
          // cast warm golden light across the pavement, player, and passing cars.
          light.intensity = point ? 22 : 0;
          if (!point) return;
          light.position.copy(point.position);
          light.distance = Math.max(28, point.distance);
          light.color.setHex(point.color);
        });
      }
      riverTexture.offset.x = (riverTexture.offset.x + Math.max(0, dt) * 0.002) % 1;
      const signalState = Math.floor((elapsed % 12) * 2);
      if (signalState !== lastSignalState) {
        lastSignalState = signalState;
        const phase = elapsed % 12;
        for (const signal of signalActors) {
          const green = signal.axis === 0 ? phase < 4.8 : phase >= 6 && phase < 10.8;
          const amber = signal.axis === 0 ? phase >= 4.8 && phase < 5.5 : phase >= 10.8 && phase < 11.5;
          signal.red.emissiveIntensity = green || amber ? 0.05 : 1.6;
          signal.amber.emissiveIntensity = amber ? 1.6 : 0.05;
          signal.green.emissiveIntensity = green ? 1.6 : 0.05;
        }
      }
    },
    dispose() {
      disposed = true;
      if (physics) {
        for (const c of ownedColliders) physics.world.removeCollider(c, true);
        ownedColliders.length = 0;
      }
      scene.remove(root);
      streetBarriers.dispose();
      for (const light of lampLights) scene.remove(light);
      if (shelterTemplate) disposeLoadedObject(shelterTemplate);
      if (trafficSignalTemplate) disposeLoadedObject(trafficSignalTemplate);
      busStopAtlas.texture.dispose();
      lampPoolTex.dispose();
      for (const geometry of ownedGeometries) geometry.dispose();
      for (const material of ownedMaterials) material.dispose();
    },
  };
}

function disposeLoadedObject(root: THREE.Object3D): void {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
      material.dispose();
    }
  });
}
