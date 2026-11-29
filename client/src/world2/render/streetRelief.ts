import * as THREE from "three";
import type { SliceCity } from "../cityData";
import { footprintBBox } from "./buildings";
import { blendMountainHeight, mountainVisualHeightAt, type MountainGroundSpan } from "./mountainGroundBlend";
import { roadWidth, sidewalkWidth } from "./roads";
import { surfaceCanvas } from "./surfaceKit";
import { ringContains, ringDistance } from "./shoreGeometry";

const STEP = 12;
const CELLS = 58;
const CENTER_STEP = 192;
const WIDTH = CELLS * STEP;
const SIZE = CELLS + 1;
const SHOULDER = 28;
const CUT = 80;
const UPLAND = 48;

/** Local SRTM ground with level building pads and road corridors. The
 * collider is built from exactly the triangles submitted to the renderer.
 * `getMountainSpans` (when provided) supplies the visual SRTM mountains:
 * inside a mountain span the sampled elevations are blended to the visual
 * mountain height (`mountainGroundBlend.ts`) so the relief mesh, the
 * `heightAt` query and the Rapier collider fed to `setCollider` all agree
 * with the visual mesh — on- and off-trail. Outside all spans the
 * elevations are untouched. The getter is read once per rebuild, so
 * re-registering spans (e.g. when a mountain's async DEM finishes and its
 * height field swaps from the fallback ramp to real SRTM) takes effect on
 * the next forced rebuild. */
export function createStreetRelief(
  sample: (x: number, z: number) => number,
  setCollider: (positions: Float32Array, indices: Uint32Array) => void,
  surveyHeight = (elevation: number) => elevation,
  getMountainSpans?: () => readonly MountainGroundSpan[] | null,
) {
  const texture = surfaceCanvas("rock");
  const material = new THREE.MeshStandardMaterial({
    map: texture, vertexColors: true, roughness: 0.98,
    polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4,
  });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  mesh.name = "SRTM walkable street relief";
  mesh.receiveShadow = true;
  mesh.visible = false;
  const trailMaterial = new THREE.MeshStandardMaterial({
    color: 0xa6957d, map: texture, roughness: 0.95, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  const trails = new THREE.Mesh(new THREE.BufferGeometry(), trailMaterial);
  trails.name = "贴坡山间步道";
  trails.receiveShadow = true;
  mesh.add(trails);
  let west = Infinity;
  let north = Infinity;
  let city: SliceCity | null = null;
  let elevations = new Float32Array(SIZE * SIZE);

  function rebuild(x: number, z: number, snapshot: SliceCity, force = false) {
    const nextWest = Math.round(x / CENTER_STEP) * CENTER_STEP - WIDTH / 2;
    const nextNorth = Math.round(z / CENTER_STEP) * CENTER_STEP - WIDTH / 2;
    if (!force && city === snapshot && nextWest === west && nextNorth === north) return;
    city = snapshot;
    west = nextWest;
    north = nextNorth;
    elevations = new Float32Array(SIZE * SIZE);
    // Mountain spans for this rebuild (read once; the getter may change
    // between rebuilds when spans are re-registered).
    const mountainSpans = getMountainSpans?.() ?? null;
    let hasRelief = false;
    for (let row = 0; row < SIZE; row++) for (let col = 0; col < SIZE; col++) {
      const px = west + col * STEP, pz = north + row * STEP;
      const height = sample(px, pz);
      hasRelief ||= height > 0.25;
      elevations[row * SIZE + col] = height;
      // A mountain raises ground even where the street field is flat 0
      // (莲花山: street is 0 across the whole span) — without this the
      // geometry/collider block below is skipped entirely and the blend
      // never runs. Cheap AABB check; DEM sampled only inside a span.
      if (mountainSpans) {
        const mh = mountainVisualHeightAt(mountainSpans, px, pz);
        if (mh !== null && mh > 0.25) hasRelief = true;
      }
    }
    const sandHeight = new Float32Array(elevations.length);
    const surface = new Uint8Array(elevations.length);
    const cover = (footprint: [number, number][], holes: [number, number][][], material: number) => {
      if (footprint.length < 4) return;
      const { minX, minZ, maxX, maxZ } = footprintBBox(footprint);
      const a = Math.max(0, Math.ceil((minX - west) / STEP)), b = Math.min(CELLS, Math.floor((maxX - west) / STEP));
      const c = Math.max(0, Math.ceil((minZ - north) / STEP)), d = Math.min(CELLS, Math.floor((maxZ - north) / STEP));
      for (let row = c; row <= d; row++) for (let col = a; col <= b; col++) {
        const px = west + col * STEP, pz = north + row * STEP;
        if (!ringContains(footprint, px, pz) || holes.some((hole) => ringContains(hole, px, pz))) continue;
        const id = row * SIZE + col;
        if (material !== 3 && surface[id] === 3) continue;
        surface[id] = material;
        if (material === 3) {
          const distance = Math.min(ringDistance(footprint, px, pz), ...holes.map((hole) => ringDistance(hole, px, pz)));
          // This short profile is for the walkable sand above the shoreline.
          // Roads and level building pads still take priority at the landward edge.
          sandHeight[id] = Math.min(0.58, distance * 0.037);
          hasRelief ||= sandHeight[id]! > 0.025;
        }
      }
    };
    for (const area of snapshot.greenAreas ?? []) {
      if (area.kind === "beach" || area.kind === "sand") cover(area.footprint, area.holes ?? [], 3);
      else if (/wood|forest|nature_reserve/i.test(area.kind)) cover(area.footprint, area.holes ?? [], 1);
      else if (/bare_rock|scree/i.test(area.kind)) cover(area.footprint, area.holes ?? [], 2);
    }
    for (const contour of snapshot.contours ?? []) {
      if (!Number.isFinite(contour.elevationM)) continue;
      const target = surveyHeight(contour.elevationM);
      for (let i = 1; i < contour.points.length; i++) {
        const [ax, az] = contour.points[i - 1]!, [bx, bz] = contour.points[i]!;
        const dx = bx - ax, dz = bz - az, length = dx * dx + dz * dz;
        if (!length) continue;
        for (let row = Math.max(0, Math.ceil((Math.min(az, bz) - north - 9) / STEP)); row <= Math.min(CELLS, Math.floor((Math.max(az, bz) - north + 9) / STEP)); row++) {
          for (let col = Math.max(0, Math.ceil((Math.min(ax, bx) - west - 9) / STEP)); col <= Math.min(CELLS, Math.floor((Math.max(ax, bx) - west + 9) / STEP)); col++) {
            const px = west + col * STEP, pz = north + row * STEP;
            const t = THREE.MathUtils.clamp(((px - ax) * dx + (pz - az) * dz) / length, 0, 1);
            const distance = Math.hypot(px - ax - t * dx, pz - az - t * dz);
            const id = row * SIZE + col;
            if (distance > 9 || Math.abs(elevations[id]! - target) > 24) continue;
            elevations[id] = THREE.MathUtils.lerp(elevations[id]!, target, 0.72 * (1 - distance / 9));
            hasRelief ||= elevations[id]! > 0.25;
          }
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(SIZE * SIZE * 3);
    const triangles: number[] = [];
    const hillPaths: { ax: number; az: number; bx: number; bz: number; width: number }[] = [];
    if (hasRelief) {
      const grade = new Float32Array(elevations.length).fill(Infinity);
      const limit = (
        minX: number, minZ: number, maxX: number, maxZ: number,
        distance: (x: number, z: number) => number,
        ignoreUpland = false,
      ) => {
        if (maxX < west || minX > west + WIDTH || maxZ < north || minZ > north + WIDTH) return;
        const startX = Math.max(0, Math.ceil((minX - west) / STEP));
        const endX = Math.min(CELLS, Math.floor((maxX - west) / STEP));
        const startZ = Math.max(0, Math.ceil((minZ - north) / STEP));
        const endZ = Math.min(CELLS, Math.floor((maxZ - north) / STEP));
        for (let row = startZ; row <= endZ; row++) for (let col = startX; col <= endX; col++) {
          const id = row * SIZE + col;
          if ((elevations[id]! <= 0 && sandHeight[id]! <= 0) || (!ignoreUpland && elevations[id]! > UPLAND) || grade[id] === 0) continue;
          grade[id] = Math.min(grade[id]!, Math.max(0, distance(west + col * STEP, north + row * STEP)));
        }
      };
      const roadMargin = CUT + SHOULDER;
      for (const road of snapshot.roads) {
        if (road.bridge || (road.layer ?? 0) !== 0) continue;
        const trail = /^(path|footway|steps|bridleway|track)$/.test(road.kind);
        const padding = roadWidth(road.kind, road.widthM) / 2 + sidewalkWidth(road.kind) + SHOULDER;
        for (let i = 1; i < road.points.length; i++) {
          const [ax, az] = road.points[i - 1]!;
          const [bx, bz] = road.points[i]!;
          const dx = bx - ax, dz = bz - az;
          const square = dx * dx + dz * dz;
          if (!(square > 0)) continue;
          if (Math.max(ax, bx) < west - roadMargin || Math.min(ax, bx) > west + WIDTH + roadMargin ||
            Math.max(az, bz) < north - roadMargin || Math.min(az, bz) > north + WIDTH + roadMargin) continue;
          const centreHeight = sample((ax + bx) / 2, (az + bz) / 2);
          // Only drape hiking trails over mountain slopes; ALWAYS carve flat corridors for ALL motor roads
          // at ANY elevation so SRTM hill relief NEVER pokes through or buries a highway!
          if (trail && centreHeight > 16) {
            const width = roadWidth(road.kind, road.widthM);
            hillPaths.push({ ax, az, bx, bz, width: Math.min(3.5, width) });
            continue;
          }
          const margin = padding + CUT;
          limit(Math.min(ax, bx) - margin, Math.min(az, bz) - margin, Math.max(ax, bx) + margin, Math.max(az, bz) + margin, (x, z) => {
            const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / square, 0, 1);
            return Math.hypot(x - ax - t * dx, z - az - t * dz) - padding;
          }, !trail);
        }
      }
      const flattenFootprint = (footprint: [number, number][]) => {
        if (footprint.length < 3) return;
        const { minX, minZ, maxX, maxZ } = footprintBBox(footprint);
        limit(minX - roadMargin, minZ - roadMargin, maxX + roadMargin, maxZ + roadMargin, (x, z) =>
          Math.hypot(Math.max(minX - x, x - maxX, 0), Math.max(minZ - z, z - maxZ, 0)) - SHOULDER);
      };
      for (const building of snapshot.buildings) flattenFootprint(building.footprint);
      for (const area of snapshot.greenAreas ?? []) {
        if (/water|aquaculture/i.test(area.kind) && area.footprint.length > 3) {
          const ring = area.footprint, holes = area.holes ?? [];
          const { minX, minZ, maxX, maxZ } = footprintBBox(ring);
          const margin = 22;
          limit(minX - margin, minZ - margin, maxX + margin, maxZ + margin, (x, z) => {
            const island = holes.find((hole) => ringContains(hole, x, z));
            if (island) return ringDistance(island, x, z) * CUT / margin;
            return ringContains(ring, x, z) ? 0 : ringDistance(ring, x, z) * CUT / margin;
          });
        } else if (/parking|pedestrian_area|pitch|marina/i.test(area.kind)) flattenFootprint(area.footprint);
      }
      const colors = new Float32Array(positions.length);
      const uvs = new Float32Array(SIZE * SIZE * 2);
      const grass = new THREE.Color(0x829264);
      const rock = new THREE.Color(0x988f79);
      const woodland = new THREE.Color(0x597755);
      const sand = new THREE.Color(0xd0b68c);
      const wetSand = new THREE.Color(0xae9674);
      const tint = new THREE.Color();
      const raw = elevations.slice();
      for (let row = 0; row < SIZE; row++) for (let col = 0; col < SIZE; col++) {
        const id = row * SIZE + col;
        // Smoothly carve ALL SRTM hills down to exact y = 0 on every paved road/building corridor
        // (regardless of elevation) so hillsides NEVER cover or block asphalt roads!
        let height = surface[id] === 3
          ? sandHeight[id]! * THREE.MathUtils.smoothstep(grade[id]!, 0, 14)
          : raw[id]! * THREE.MathUtils.smoothstep(grade[id]!, 0, CUT);
        // 🥾 Mountain blend: inside a mountain span the walkable ground is
        // the VISUAL mountain height, not the street SRTM field — applied
        // AFTER carving so the mountain wins over road/building flattening
        // (roads inside a span are already buried under the visual mesh).
        // The same blended `elevations` feed the relief mesh, `heightAt`
        // and the Rapier collider via `setCollider`, so all three agree.
        // Outside all spans this returns `height` unchanged.
        if (mountainSpans) height = blendMountainHeight(mountainSpans, height, west + col * STEP, north + row * STEP);
        const px = west + col * STEP, pz = north + row * STEP;
        elevations[id] = height;
        positions.set([px, height, pz], id * 3);
        uvs.set([px / 9, pz / 9], id * 2);
        const right = raw[row * SIZE + Math.min(CELLS, col + 1)]!;
        const left = raw[row * SIZE + Math.max(0, col - 1)]!;
        const forward = raw[Math.min(CELLS, row + 1) * SIZE + col]!;
        const back = raw[Math.max(0, row - 1) * SIZE + col]!;
        const slope = Math.hypot(right - left, forward - back) / (2 * STEP);
        const rocky = surface[id] === 2 ? 1 : THREE.MathUtils.smoothstep(slope, 0.36, 1.08) * 0.67;
        tint.copy(surface[id] === 1 ? woodland : grass).lerp(rock, rocky);
        if (surface[id] === 3) tint.copy(wetSand).lerp(sand, THREE.MathUtils.smoothstep(height, 0.035, 0.40));
        else tint.multiplyScalar(0.97 + 0.035 * Math.sin(px / 41 + Math.sin(pz / 57)) + 0.025 * Math.cos(pz / 31 - px / 102));
        tint.toArray(colors, id * 3);
      }
      for (let row = 0; row < CELLS; row++) for (let col = 0; col < CELLS; col++) {
        const a = row * SIZE + col, b = a + 1, c = a + SIZE, d = c + 1;
        // Omit exactly flat triangles. The city ground and its mapped
        // surfaces remain visible and there are no coplanar contacts.
        if (Math.max(elevations[a]!, elevations[b]!, elevations[c]!) > 0.02) triangles.push(a, c, b);
        if (Math.max(elevations[b]!, elevations[c]!, elevations[d]!) > 0.02) triangles.push(b, c, d);
      }
      geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
      geometry.setIndex(triangles);
      geometry.computeVertexNormals();
    } else elevations.fill(0);
    mesh.geometry.dispose();
    mesh.geometry = geometry;
    mesh.visible = triangles.length > 0;
    const trailPositions: number[] = [];
    const trailUvs: number[] = [];
    for (const { ax, az, bx, bz, width } of hillPaths) {
      const dx = bx - ax, dz = bz - az;
      const length = Math.hypot(dx, dz);
      const nx = -dz / length * width / 2, nz = dx / length * width / 2;
      const count = Math.ceil(length / 2.5);
      const emit = (x: number, z: number) => {
        trailPositions.push(x, heightAt(x, z) + 0.075, z);
        trailUvs.push(x / 4, z / 4);
      };
      for (let i = 0; i < count; i++) {
        const sx = ax + dx * i / count, sz = az + dz * i / count;
        const endX = ax + dx * (i + 1) / count, endZ = az + dz * (i + 1) / count;
        if (sx < west + 4 || sx > west + WIDTH - 4 || sz < north + 4 || sz > north + WIDTH - 4 ||
          endX < west + 4 || endX > west + WIDTH - 4 || endZ < north + 4 || endZ > north + WIDTH - 4 ||
          Math.max(heightAt(sx, sz), heightAt(endX, endZ)) < 0.12) continue;
        for (const side of [-1, 0]) {
          emit(sx + nx * side, sz + nz * side);
          emit(endX + nx * side, endZ + nz * side);
          emit(sx + nx * (side + 1), sz + nz * (side + 1));
          emit(sx + nx * (side + 1), sz + nz * (side + 1));
          emit(endX + nx * side, endZ + nz * side);
          emit(endX + nx * (side + 1), endZ + nz * (side + 1));
        }
      }
    }
    const trailGeometry = new THREE.BufferGeometry();
    trailGeometry.setAttribute("position", new THREE.Float32BufferAttribute(trailPositions, 3));
    trailGeometry.setAttribute("uv", new THREE.Float32BufferAttribute(trailUvs, 2));
    if (trailPositions.length) trailGeometry.computeVertexNormals();
    trails.geometry.dispose();
    trails.geometry = trailGeometry;
    trails.visible = trailPositions.length > 0;
    setCollider(positions, Uint32Array.from(triangles));
  }

  function heightAt(x: number, z: number) {
    const column = (x - west) / STEP, row = (z - north) / STEP;
    if (column < 0 || row < 0 || column >= CELLS || row >= CELLS) return 0;
    const i = Math.floor(row) * SIZE + Math.floor(column);
    const dx = column % 1, dz = row % 1;
    const a = elevations[i]!, b = elevations[i + 1]!, c = elevations[i + SIZE]!, d = elevations[i + SIZE + 1]!;
    return dx + dz <= 1 ? a + dx * (b - a) + dz * (c - a) : d + (1 - dx) * (c - d) + (1 - dz) * (b - d);
  }
  return { mesh, rebuild, heightAt, dispose() {
    mesh.geometry.dispose(); trails.geometry.dispose(); material.dispose(); trailMaterial.dispose();
    mesh.removeFromParent();
  } };
}
