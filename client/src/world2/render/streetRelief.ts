import * as THREE from "three";
import type { SliceCity } from "../cityData";
import { footprintBBox } from "./buildings";
import { chongxiPad, inXijiang } from "./xijiang";
import { mappedChain } from "./mappedBores";
import { isElevatedRoad, roadWidth, sidewalkWidth, tunnelConnectorWidth } from "./roads";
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

// Smoothly grade SRTM hills down to 0m at city roads & buildings so SRTM skyscraper
// radar bounces never erupt as sharp cone spikes in downtown blocks!
export function streetReliefHeight(raw: number, distance: number): number {
  if (distance <= 0 || raw <= 0) return 0;
  return raw * THREE.MathUtils.smoothstep(distance, 0, CUT);
}

/** Local SRTM ground with level building pads and road corridors. The
 * collider is built from exactly the triangles submitted to the renderer. */
export function createStreetRelief(
  sample: (x: number, z: number) => number,
  setCollider: (positions: Float32Array, indices: Uint32Array) => void,
  surveyHeight = (elevation: number) => elevation,
) {
  // Clean, subtle subtropical hillside texture (eliminates harsh black squiggly spots on slopes!)
  const texture = surfaceCanvas("grass");
  const material = new THREE.MeshStandardMaterial({
    map: texture, vertexColors: true, roughness: 0.95,
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2,
  });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  mesh.name = "SRTM walkable street relief";
  mesh.receiveShadow = true;
  mesh.visible = false;
  const trailMaterial = new THREE.MeshStandardMaterial({
    color: 0xa6957d, map: texture, roughness: 0.95, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  const uphillRoadMaterial = new THREE.MeshStandardMaterial({
    color: 0x55575b, map: surfaceCanvas("asphalt"), roughness: 0.91, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  const trails = new THREE.Mesh(new THREE.BufferGeometry(), [trailMaterial, uphillRoadMaterial]);
  trails.name = "贴坡山路与步道";
  trails.receiveShadow = true;
  mesh.add(trails);
  let west = Infinity;
  let north = Infinity;
  let city: SliceCity | null = null;
  let elevations = new Float32Array(SIZE * SIZE);

  let sampleRevision = 0;
  function rebuild(x: number, z: number, snapshot: SliceCity, revision = 0) {
    const nextWest = Math.round(x / CENTER_STEP) * CENTER_STEP - WIDTH / 2;
    const nextNorth = Math.round(z / CENTER_STEP) * CENTER_STEP - WIDTH / 2;
    if (city === snapshot && nextWest === west && nextNorth === north && revision === sampleRevision) return;
    sampleRevision = revision;
    city = snapshot;
    west = nextWest;
    north = nextNorth;
    elevations = new Float32Array(SIZE * SIZE);
    let hasRelief = false;
    for (let row = 0; row < SIZE; row++) for (let col = 0; col < SIZE; col++) {
      const px = west + col * STEP, pz = north + row * STEP;
      const height = inXijiang(px,pz) ? 0 : sample(px,pz);
      hasRelief ||= height > 0.25;
      elevations[row * SIZE + col] = height;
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
    const hillPaths: { ax: number; az: number; bx: number; bz: number; width: number; trail: boolean }[] = [];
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
      // The terrain mesh and collider share this clearance. Protect the
      // end rings only, never cut a channel across the ridge above a bore.
      for (const feature of snapshot.underground ?? []) {
        if (feature.kind !== "road_tunnel") continue;
        const chain = mappedChain(feature);
        if (!chain || chain.ids[0] !== feature.osmId && chain.ids.at(-1) !== feature.osmId) continue;
        const pad = chain.lanes*1.7 + STEP*Math.SQRT2 + 8;
        const margin = pad + CUT;
        for (const [px,pz] of [chain.points[0]!,chain.points.at(-1)!] as [number,number][]) {
          limit(px-margin,pz-margin,px+margin,pz+margin,(x,z)=>Math.hypot(x-px,z-pz)-pad,true);
        }
      }
      const roadMargin = CUT + SHOULDER;
      for (const road of snapshot.roads) {
        if (((road.layer ?? 0) < 0 && tunnelConnectorWidth(road)===null) || (road.tunnel && road.tunnel !== "no")) continue;
        // DEM includes the deck and tall approach ramps. Remove that return
        // under the entire motor carriageway before both mesh and collider bake.
        const elevated = isElevatedRoad(road);
        if (elevated && !/^(motorway|trunk|primary|secondary|tertiary|residential|service|unclassified|living_street)(_link)?$/.test(road.kind)) continue;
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
          if (!elevated && (centreHeight > 16 || Math.max(sample(ax, az), sample(bx, bz)) > 16)) {
            const width = roadWidth(road.kind, road.widthM);
            hillPaths.push({ ax, az, bx, bz, width: trail ? Math.min(3.5, width) : width, trail });
            if (trail) continue;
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
          Math.hypot(Math.max(minX - x, x - maxX, 0), Math.max(minZ - z, z - maxZ, 0)) - SHOULDER, true);
      };
      flattenFootprint(chongxiPad);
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
          }, true);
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
        elevations[id] = surface[id] === 3
          ? sandHeight[id]! * THREE.MathUtils.smoothstep(grade[id]!, 0, 14)
          : streetReliefHeight(raw[id]!, grade[id]!);
      }
      // 2-pass spatial smoothing + slope-cap (<= 0.58 grade / ~30°) eliminates isolated
      // skyscraper-radar spikes while keeping real broad mountains (莲花山 / 梧桐山 / 南山) natural!
      for (let pass = 0; pass < 2; pass++) {
        const prev = elevations.slice();
        for (let row = 1; row < CELLS; row++) for (let col = 1; col < CELLS; col++) {
          const id = row * SIZE + col;
          // Preserve the level samples under roads and building pads. Let
          // the transition slope meet the paved corridor at its edge.
          if (surface[id] === 3 || grade[id] === 0) continue;
          const n0 = prev[id - 1]!, n1 = prev[id + 1]!, n2 = prev[id - SIZE]!, n3 = prev[id + SIZE]!;
          const minNeighbor = Math.min(n0, n1, n2, n3);
          const avgNeighbor = (n0 + n1 + n2 + n3) * 0.25;
          const smoothed = prev[id]! * 0.52 + avgNeighbor * 0.48;
          // Never allow a single 12m cell to jump > 6.8m above its lowest neighbor (eliminates cones/spikes!)
          elevations[id] = Math.min(smoothed, minNeighbor + STEP * 0.56);
        }
      }
      for (let row = 0; row < SIZE; row++) for (let col = 0; col < SIZE; col++) {
        const id = row * SIZE + col;
        const px = west + col * STEP, pz = north + row * STEP;
        if (inXijiang(px,pz)) elevations[id] = 0;
        const height = elevations[id]!;
        positions.set([px, height, pz], id * 3);
        uvs.set([px / 24, pz / 24], id * 2);
        const right = elevations[row * SIZE + Math.min(CELLS, col + 1)]!;
        const left = elevations[row * SIZE + Math.max(0, col - 1)]!;
        const forward = elevations[Math.min(CELLS, row + 1) * SIZE + col]!;
        const back = elevations[Math.max(0, row - 1) * SIZE + col]!;
        const slope = Math.hypot(right - left, forward - back) / (2 * STEP);
        const rocky = surface[id] === 2 ? 0.85 : THREE.MathUtils.smoothstep(slope, 0.42, 0.95) * 0.48;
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
    const orderedPaths = [...hillPaths.filter((path) => path.trail), ...hillPaths.filter((path) => !path.trail)];
    let trailVertexCount = 0;
    for (const { ax, az, bx, bz, width } of orderedPaths) {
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
    trailGeometry.addGroup(0, trailVertexCount, 0);
    trailGeometry.addGroup(trailVertexCount, trailPositions.length / 3 - trailVertexCount, 1);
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
    mesh.geometry.dispose(); trails.geometry.dispose(); material.dispose(); trailMaterial.dispose(); uphillRoadMaterial.dispose();
    mesh.removeFromParent();
  } };
}
