import * as THREE from "three";
import type { FullCityTileIndex, RegionWorldData, RegionWorldIndex, SliceBuilding, SliceCity } from "../cityData";
import { CHUNK, type ChunkStreamer } from "./streaming";
import { isBespokeLandmarkOccupied } from "./gbaBuildingKit";

const CELL_M = 8_000;
const ACTIVE_RADIUS = 1;
const CACHE_RADIUS = 2;
const PALETTE = [0xb3c1c2, 0xc1beb4, 0xa8b9c7, 0xc2b4a4, 0xb1bfc9];

type CellData = { buildings: number[][]; roads: number[][] };

export interface GreaterBayWorld {
  group: THREE.Group;
  update(focus: { x: number; z: number }): void;
  /** Hide backdrop fragments inside the currently rendered detailed city tiles. */
  setDetailedAreas(areas: Array<{ minX: number; minZ: number; maxX: number; maxZ: number }>): void;
  setStreetCoverage(focus: { x: number; z: number }, streamer: ChunkStreamer | null): void;
  stats(): { activeCells: number; cachedCells: number; totalCells: number };
  dispose(): void;
}

/** Extend the aerial view from the same OSM tiles used by the street scene. */
export function buildMappedAerialBackdrop(
  index: FullCityTileIndex,
  fabric: RegionWorldIndex,
  loadTile: (key: string) => Promise<SliceCity>,
  facadeMap?: THREE.Texture,
  warmObject?: (object: THREE.Object3D, onReady: () => void, priority?: boolean) => void,
): GreaterBayWorld {
  const existingCells = new Set(fabric.cells);
  const size = index.cellSizeM;
  const cellAt = (x: number, z: number) => `${Math.floor(x / size)},${Math.floor(z / size)}`;
  const cells = index.cells.filter((key) => {
    const [x, z] = key.split(",").map(Number) as [number, number];
    return !existingCells.has(`${Math.floor(x * size / fabric.cellSizeM)},${Math.floor(z * size / fabric.cellSizeM)}`);
  });
  return buildGreaterBayWorld({ ...index, cells }, async (key) => {
    const tile = await loadTile(key);
    const buildings = tile.buildings.flatMap((b) => {
      if (isBespokeLandmarkOccupied(b)) return [];
      const { footprint, height } = b;
      const ring = footprint.slice(0, -1);
      const [x, z] = ring.reduce(([sx, sz], [px, pz]) => [sx + px, sz + pz], [0, 0]);
      return cellAt(x / ring.length, z / ring.length) === key ? [[height, ...ring.flat()]] : [];
    });
    const roads: number[][] = [];
    for (const road of tile.roads) {
      if ((road.layer ?? 0) !== 0 || /^(footway|path|steps|corridor|cycleway)$/.test(road.kind)) continue;
      for (let i = 1; i < road.points.length; i++) {
        const [ax, az] = road.points[i - 1]!, [bx, bz] = road.points[i]!;
        if (cellAt((ax + bx) / 2, (az + bz) / 2) === key) roads.push([road.widthM ?? 5, ax, az, bx, bz]);
      }
    }
    return { buildings, roads };
  }, facadeMap, warmObject);
}

/**
 * Position-driven low-detail OSM backdrop. Geometry is built only for the
 * 24 km x 24 km neighborhood around the player; cells outside that neighborhood
 * are hidden and released as the player travels across the shared ENU frame.
 */
export function buildGreaterBayWorld(
  index: RegionWorldIndex,
  loadCell: (key: string) => Promise<RegionWorldData>,
  facadeMap?: THREE.Texture,
  warmObject?: (object: THREE.Object3D, onReady: () => void, priority?: boolean) => void,
): GreaterBayWorld {
  const group = new THREE.Group();
  group.name = "Greater Bay Area streamed backdrop";
  const cellSize = index.cellSizeM > 0 ? index.cellSizeM : CELL_M;
  const knownCells = new Set(index.cells);
  const buildingMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: facadeMap ?? null,
    roughness: 0.78,
    metalness: 0.12,
    flatShading: true,
    emissive: 0xffe2b8,
    emissiveMap: facadeMap ?? null,
    emissiveIntensity: 0.24,
    side: THREE.DoubleSide,
  });
  const roadMaterial = new THREE.MeshStandardMaterial({ color: 0x65686a, roughness: 0.95, side: THREE.DoubleSide });
  // Full-detail streaming keeps the base slice, active tile and edge-prefetch
  // neighbors alive during transitions. Avoid silently dropping masks when
  // more than four detail areas are active.
  const detailRects = Array.from({ length: 16 }, () => new THREE.Vector4());
  const detailRectCount = { value: 0 };
  const coverageSize = 16;
  const bytes = new Uint8Array(coverageSize * coverageSize * 4);
  const nextBytes = new Uint8Array(bytes.length);
  const coverage = new THREE.DataTexture(bytes, coverageSize, coverageSize);
  coverage.needsUpdate = true;
  const coverageOrigin = { value: new THREE.Vector2() };
  const useCoverage = { value: false };
  let coverageStreamer: ChunkStreamer | null = null;
  let coverageRevision = -1;
  let coverageCellX = NaN;
  let coverageCellZ = NaN;
  const setStreetCoverage: GreaterBayWorld["setStreetCoverage"] = (focus, streamer) => {
    useCoverage.value = !!streamer;
    if (!streamer) {
      coverageStreamer = null;
      return;
    }
    const cellX = Math.floor(focus.x / CHUNK) - coverageSize / 2;
    const cellZ = Math.floor(focus.z / CHUNK) - coverageSize / 2;
    if (coverageStreamer === streamer && coverageRevision === streamer.coverageRevision &&
        coverageCellX === cellX && coverageCellZ === cellZ) return;
    coverageStreamer = streamer;
    coverageRevision = streamer.coverageRevision;
    coverageCellX = cellX;
    coverageCellZ = cellZ;
    coverageOrigin.value.set(cellX, cellZ);
    nextBytes.fill(0);
    streamer.visitVisibleChunks((x, z, buildings, roads) => {
      const ix = x - cellX, iz = z - cellZ;
      if (ix < 0 || ix >= coverageSize || iz < 0 || iz >= coverageSize) return;
      const at = (iz * coverageSize + ix) * 4;
      nextBytes[at] = buildings ? 255 : 0;
      nextBytes[at + 1] = roads ? 255 : 0;
    });
    if (nextBytes.some((value, i) => bytes[i] !== value)) {
      bytes.set(nextBytes);
      coverage.needsUpdate = true;
    }
  };
  const applyDetailMask = (material: THREE.Material, channel: "r" | "g") => {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uDetailRects = { value: detailRects };
      shader.uniforms.uDetailRectCount = detailRectCount;
      shader.uniforms.uStreetCoverage = { value: coverage };
      shader.uniforms.uCoverageOrigin = coverageOrigin;
      shader.uniforms.uUseCoverage = useCoverage;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vRegionWorldPosition;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRegionWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          "#include <common>\nvarying vec3 vRegionWorldPosition;\nuniform vec4 uDetailRects[16];\nuniform int uDetailRectCount;\nuniform sampler2D uStreetCoverage;\nuniform vec2 uCoverageOrigin;\nuniform bool uUseCoverage;",
        )
        .replace(
          "#include <clipping_planes_fragment>",
          `#include <clipping_planes_fragment>
if (uUseCoverage) {
  vec2 cell = floor(vRegionWorldPosition.xz / ${CHUNK}.0) - uCoverageOrigin;
  if (all(greaterThanEqual(cell, vec2(0.0))) && all(lessThan(cell, vec2(${coverageSize}.0)))) {
    vec4 coverage = texture2D(uStreetCoverage, (cell + 0.5) / ${coverageSize}.0);
    if (coverage.${channel} > 0.5) discard;
    ${channel === "r" ? `if (coverage.g > 0.5) {
      // A surveyed road-only chunk can intentionally have no building mesh.
      // Do not let coarse backdrop geometry fill its junction again.
      for (int i = 0; i < 16; i++) {
        if (i >= uDetailRectCount) break;
        vec4 rect = uDetailRects[i];
        if (vRegionWorldPosition.x >= rect.x && vRegionWorldPosition.z >= rect.y &&
            vRegionWorldPosition.x <= rect.z && vRegionWorldPosition.z <= rect.w) discard;
      }
    }` : ""}
  }
} else {
  for (int i = 0; i < 16; i++) {
    if (i >= uDetailRectCount) break;
    vec4 rect = uDetailRects[i];
    if (vRegionWorldPosition.x >= rect.x && vRegionWorldPosition.z >= rect.y &&
        vRegionWorldPosition.x <= rect.z && vRegionWorldPosition.z <= rect.w) discard;
  }
}`,
        );
    };
    material.customProgramCacheKey = () => `world2-region-coverage-${channel}`;
  };
  applyDetailMask(buildingMaterial, "r");
  applyDetailMask(roadMaterial, "g");
  const live = new Map<string, THREE.Group>();
  const pending = new Set<string>();
  const retryAt = new Map<string, number>();
  let lastFocus = { x: 0, z: 0 };
  const setDetailedAreas = (areas: Array<{ minX: number; minZ: number; maxX: number; maxZ: number }>) => {
    detailRectCount.value = Math.min(detailRects.length, areas.length);
    for (let i = 0; i < detailRects.length; i++) {
      const area = areas[i];
      if (i < detailRectCount.value && area) detailRects[i]!.set(area.minX, area.minZ, area.maxX, area.maxZ);
      else detailRects[i]!.set(0, 0, 0, 0);
    }
  };
  const keyOf = (x: number, z: number) => `${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`;

  const releaseCell = (key: string, chunk: THREE.Group) => {
    group.remove(chunk);
    chunk.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) mesh.geometry.dispose();
    });
    live.delete(key);
  };

  const createCell = async (key: string, cell: CellData): Promise<THREE.Group> => {
    const chunk = new THREE.Group();
    chunk.name = `region-cell:${key}`;
    let yieldAt = performance.now() + 4;
    const yieldToFrame = async () => {
      if (performance.now() < yieldAt) return;
      // One city cell may contain hundreds of building footprints. Keep
      // triangulation and buffer assembly out of a single main-thread task.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      yieldAt = performance.now() + 4;
    };
    if (cell.buildings.length) {
      type Batch = { vertices: number[]; normals: number[]; colors: number[]; uv: number[] };
      const batches = new Map<string, Batch>();
      const bucketSize = 4096;
      let buildingCount = 0;
      const normal = new THREE.Vector3();
      const vertex = (batch: Batch, x: number, y: number, z: number, c: THREE.Color, u = 0.04, v = 0.03) => {
        batch.vertices.push(x, y, z);
        batch.normals.push(normal.x, normal.y, normal.z);
        batch.colors.push(c.r, c.g, c.b);
        batch.uv.push(u, v);
      };
      for (const row of cell.buildings) {
        if (row.length < 7 || row.some((value) => !Number.isFinite(value))) continue;
        const height = THREE.MathUtils.clamp(row[0]!, 6, 90);
        const points: THREE.Vector2[] = [];
        for (let i = 1; i + 1 < row.length; i += 2) points.push(new THREE.Vector2(row[i]!, row[i + 1]!));
        if (points.length > 2 && points[0]!.distanceTo(points.at(-1)!) < 0.1) points.pop();
        if (points.length < 3) continue;
        // Never extrude coarse regional OSM backdrop boxes on top of 1:1 bespoke
        // landmarks (e.g., Skyworth "大喇叭" canopy, Tencent Binhai, DJI Sky City,
        // Window of the World, and all 100 pack100 landmarks across 11 GBA cities).
        const probe: SliceBuilding = {
          id: "",
          osmId: 0,
          name: null,
          kind: "other",
          height,
          levels: Math.max(1, Math.round(height / 3.2)),
          footprint: points.map((p) => [p.x, p.y] as [number, number]),
          enterable: null,
        };
        if (isBespokeLandmarkOccupied(probe)) continue;
        if (!THREE.ShapeUtils.isClockWise(points)) points.reverse();
        const key = `${Math.floor(points[0]!.x / bucketSize)},${Math.floor(points[0]!.y / bucketSize)}`;
        let batch = batches.get(key);
        if (!batch) {
          batch = { vertices: [], normals: [], colors: [], uv: [] };
          batches.set(key, batch);
        }
        normal.set(0, 1, 0);
        const color = new THREE.Color(PALETTE[Math.abs(Math.round(row[1]! + row[2]!)) % PALETTE.length]!);
        for (const tri of THREE.ShapeUtils.triangulateShape(points, [])) {
          // Earcut returns CCW in XY. On an XZ ground plane the winding flips.
          for (const index of tri.reverse()) {
            const p = points[index]!;
            vertex(batch, p.x, height, p.y, color);
          }
        }
        for (let i = 0; i < points.length; i++) {
          const a = points[i]!, b = points[(i + 1) % points.length]!;
          normal.set(a.y - b.y, 0, b.x - a.x).normalize();
          const u = Math.max(1, Math.round(a.distanceTo(b) / 3.1));
          const v = Math.max(1, Math.round(height / 3.2));
          vertex(batch, a.x, 0, a.y, color, 0, 0); vertex(batch, b.x, 0, b.y, color, u, 0); vertex(batch, b.x, height, b.y, color, u, v);
          vertex(batch, a.x, 0, a.y, color, 0, 0); vertex(batch, b.x, height, b.y, color, u, v); vertex(batch, a.x, height, a.y, color, 0, v);
        }
        if (++buildingCount % 24 === 0) await yieldToFrame();
      }
      for (const { vertices, normals, colors, uv } of batches.values()) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
        geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
        geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
        geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        const mesh = new THREE.Mesh(geometry, buildingMaterial);
        mesh.name = `OSM buildings:${key}`;
        // Regional massing is a distant LOD. Receiving the player-centered
        // shadow map produced stippled acne across large low-poly facades.
        // Keep it diffuse-lit; detailed street buildings still receive shadows.
        mesh.receiveShadow = false;
        chunk.add(mesh);
        await yieldToFrame();
      }
    }
    if (cell.roads.length) {
      const roadVertices: number[] = [];
      let roadCount = 0;
      for (const [widthM, ax, az, bx, bz] of cell.roads) {
        if (![widthM, ax, az, bx, bz].every(Number.isFinite)) continue;
        const halfWidth = THREE.MathUtils.clamp(widthM!, 3, 32) * 0.5;
        const dx = bx! - ax!, dz = bz! - az!, length = Math.hypot(dx, dz);
        if (length < 0.1) continue;
        const ox = -dz / length * halfWidth, oz = dx / length * halfWidth;
        roadVertices.push(
          ax! + ox, 0.028, az! + oz, bx! - ox, 0.028, bz! - oz, ax! - ox, 0.028, az! - oz,
          ax! + ox, 0.028, az! + oz, bx! + ox, 0.028, bz! + oz, bx! - ox, 0.028, bz! - oz,
        );
        if (++roadCount % 128 === 0) await yieldToFrame();
      }
      if (roadVertices.length) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute(roadVertices, 3));
        geometry.computeVertexNormals();
        const mesh = new THREE.Mesh(geometry, roadMaterial);
        mesh.name = `OSM roads:${key}`;
        chunk.add(mesh);
      }
    }
    return chunk;
  };

  const update = (focus: { x: number; z: number }) => {
    lastFocus = focus;
    const [cx, cz] = keyOf(focus.x, focus.z).split(",").map(Number) as [number, number];
    const wanted = new Set<string>();
    for (let dx = -ACTIVE_RADIUS; dx <= ACTIVE_RADIUS; dx++) {
      for (let dz = -ACTIVE_RADIUS; dz <= ACTIVE_RADIUS; dz++) {
        const key = `${cx + dx},${cz + dz}`;
        if (!knownCells.has(key)) continue;
        wanted.add(key);
        const cached = live.get(key);
        if (cached) {
          cached.visible = true;
        } else if (!pending.has(key) && Date.now() >= (retryAt.get(key) ?? 0)) {
          pending.add(key);
          void loadCell(key).then(async (data) => {
            if (disposed) { pending.delete(key); return; }
            const [px, pz] = key.split(",").map(Number) as [number, number];
            const [fx, fz] = keyOf(lastFocus.x, lastFocus.z).split(",").map(Number) as [number, number];
            if (Math.max(Math.abs(px - fx), Math.abs(pz - fz)) > CACHE_RADIUS) { pending.delete(key); return; }
            const chunk = await createCell(key, data);
            if (disposed) {
              pending.delete(key);
              chunk.traverse((object) => {
                const mesh = object as THREE.Mesh;
                if (mesh.isMesh) mesh.geometry.dispose();
              });
              return;
            }
            const install = () => {
              pending.delete(key);
              if (disposed) {
                chunk.traverse((object) => {
                  const mesh = object as THREE.Mesh;
                  if (mesh.isMesh) mesh.geometry.dispose();
                });
                return;
              }
              const [nowX, nowZ] = keyOf(lastFocus.x, lastFocus.z).split(",").map(Number) as [number, number];
              chunk.visible = Math.max(Math.abs(px - nowX), Math.abs(pz - nowZ)) <= ACTIVE_RADIUS;
              if (Math.max(Math.abs(px - nowX), Math.abs(pz - nowZ)) > CACHE_RADIUS) {
                chunk.traverse((object) => {
                  const mesh = object as THREE.Mesh;
                  if (mesh.isMesh) mesh.geometry.dispose();
                });
                return;
              }
              live.set(key, chunk);
              group.add(chunk);
            };
            if (warmObject) warmObject(chunk, install, true);
            else install();
          }).catch((error: unknown) => {
            pending.delete(key);
            retryAt.set(key, Date.now() + 5_000);
            console.warn(`[world2] region cell ${key} failed to load`, error);
          });
        }
      }
    }
    for (const [key, chunk] of live) {
      const [x, z] = key.split(",").map(Number) as [number, number];
      const distance = Math.max(Math.abs(x - cx), Math.abs(z - cz));
      chunk.visible = wanted.has(key);
      if (distance > CACHE_RADIUS) releaseCell(key, chunk);
    }
  };

  let disposed = false;
  return {
    group,
    update,
    setDetailedAreas,
    setStreetCoverage,
    stats: () => ({
      activeCells: [...live.keys()].filter((key) => {
        const [x, z] = key.split(",").map(Number) as [number, number];
        const [cx, cz] = keyOf(lastFocus.x, lastFocus.z).split(",").map(Number) as [number, number];
        return Math.max(Math.abs(x - cx), Math.abs(z - cz)) <= ACTIVE_RADIUS;
      }).length,
      cachedCells: live.size,
      totalCells: knownCells.size,
    }),
    dispose: () => {
      disposed = true;
      for (const [key, chunk] of live) releaseCell(key, chunk);
      pending.clear();
      buildingMaterial.dispose();
      roadMaterial.dispose();
      coverage.dispose();
    },
  };
}
