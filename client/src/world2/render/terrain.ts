import * as THREE from "three";
import { enuToLatLon, fetchGzipBytes, latLonToEnu, type SliceCity } from "../cityData";
import { createMappedCoast, type CoastData } from "./mappedCoast";
import { paintSurface, surfaceCanvas, whenSurfaceReady } from "./surfaceKit";

interface DemMetadata {
  bbox: { minLat: number; maxLat: number; minLon: number; maxLon: number };
  width: number;
  height: number;
  sampleSpacingArcsec: number;
  origin: { lat: number; lon: number };
}

const METERS_PER_DEGREE = 111_320;
const SAMPLE_STEP_M = 24;
const OUTER_MARGIN_M = 420;
const RELIEF_RAMP_M = 300;
// Regional terrain stays deliberately coarse; city DEMs own the near grid.
const FAR_MARGIN_M = 200_000;
const FAR_SAMPLE_STEP_M = 250;
const HORIZON_STEP = 200;
const HORIZON_CELLS = 80;

export interface SrtmTerrain extends THREE.Group {
  elevationAt(x: number, z: number): number;
  surveyHeight(elevationM: number): number;
  updateHorizon(x: number, z: number): void;
  setOverview(overview: boolean): void;
  disposeCoast(): void;
}

/** A small seamless ripple field: ocean LODs cover hundreds of kilometres,
 * so texture it in world metres rather than painting a single blue sheet. */
function makeWaterTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (context) {
    const image = context.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      // Periodic functions meet exactly at the tile edges, avoiding visible
      // seams even when the same map is stretched across a very large bay.
      const a = Math.sin((x / size) * Math.PI * 2 + Math.sin((y / size) * Math.PI * 2) * 1.35);
      const b = Math.sin((y / size) * Math.PI * 4 + Math.sin((x / size) * Math.PI * 2) * 0.48);
      const grain = Math.sin((x * 17 + y * 29) * Math.PI * 2 / size) * Math.sin((x * 11 - y * 7) * Math.PI * 2 / size);
      const value = Math.round(226 + a * 8 + b * 4 + grain * 2);
      const i = (y * size + x) * 4;
      image.data[i] = Math.min(255, value + 3);
      image.data[i + 1] = Math.min(255, value + 5);
      image.data[i + 2] = Math.min(255, value + 4);
      image.data[i + 3] = 255;
    }
    context.putImageData(image, 0, 0);
  }
  const texture = new THREE.CanvasTexture(canvas);
  paintSurface(canvas, "water");
  whenSurfaceReady("water", () => {
    if (paintSurface(canvas, "water")) texture.needsUpdate = true;
  });
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 1);
  texture.anisotropy = anisotropy;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

/** Load observed SRTM samples and form a lightweight terrain mesh around the playable city tile. */
export async function buildSrtmTerrain(city: SliceCity, mappedCoastData: Promise<CoastData | null> = Promise.resolve(null)): Promise<SrtmTerrain | null> {
  const loadMetadata = async (tile: string, spacings: number[]) => {
    for (const spacing of spacings) {
      const response = await fetch(new URL(`${import.meta.env.BASE_URL}terrain/dem/${tile}.srtm${spacing}.dem.json`, document.baseURI));
      if (!response.ok) continue;
      const contentType = response.headers.get("content-type") ?? "";
      if (!contentType.includes("json")) continue; // dev-server SPA fallback can return index.html for a missing asset
      let meta: DemMetadata;
      try { meta = await response.json() as DemMetadata; } catch { continue; }
      const values = [meta?.bbox?.minLat, meta?.bbox?.maxLat, meta?.bbox?.minLon, meta?.bbox?.maxLon, meta?.width, meta?.height, meta?.sampleSpacingArcsec, meta?.origin?.lat, meta?.origin?.lon];
      if (!values.every((value) => typeof value === "number" && Number.isFinite(value)) || meta.width < 2 || meta.height < 2 || meta.sampleSpacingArcsec <= 0) continue;
      return { tile, meta };
    }
    return null;
  };
  const loadRaster = async (tile: string, meta: DemMetadata) => {
    const bytes = await fetchGzipBytes(`terrain/dem/${tile}.srtm${meta.sampleSpacingArcsec}.dem.gz`, `SRTM ${tile}`);
    if (bytes.byteLength !== meta.width * meta.height * 2) {
      throw new Error(`SRTM ${tile} raster size does not match its metadata`);
    }
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  };
  const candidates = await Promise.all(["sz", "hk", "hz"].map(async (tile) => {
    // Each raster's resolution is encoded in its filename (1 arc-sec for
    // SZ/HK, 3 arc-sec for the broader Huizhou backdrop).
    return await loadMetadata(tile, [1, 3]);
  }));
  const gba = await loadMetadata("gba", [6]);
  const matching = candidates.filter((candidate): candidate is { tile: string; meta: DemMetadata } =>
    candidate !== null && city.bbox.minLat >= candidate.meta.bbox.minLat &&
    city.bbox.maxLat <= candidate.meta.bbox.maxLat && city.bbox.minLon >= candidate.meta.bbox.minLon &&
    city.bbox.maxLon <= candidate.meta.bbox.maxLon,
  ).sort((a, b) => {
    const area = (meta: DemMetadata) => (meta.bbox.maxLat - meta.bbox.minLat) * (meta.bbox.maxLon - meta.bbox.minLon);
    return area(a.meta) - area(b.meta);
  });
  const selected = matching[0] ?? gba;
  if (!selected) return null;
  const { tile, meta } = selected;
  const raster = await loadRaster(tile, meta).catch((error: unknown) => {
    if (tile === "gba") throw error;
    console.warn(`[world2] SRTM ${tile} local terrain unavailable:`, error);
    return null;
  });
  if (!raster) return null;
  const bounds = {
    minLat: city.bbox.minLat - OUTER_MARGIN_M / METERS_PER_DEGREE,
    maxLat: city.bbox.maxLat + OUTER_MARGIN_M / METERS_PER_DEGREE,
    minLon: city.bbox.minLon - OUTER_MARGIN_M / (METERS_PER_DEGREE * Math.cos(city.origin.lat * Math.PI / 180)),
    maxLon: city.bbox.maxLon + OUTER_MARGIN_M / (METERS_PER_DEGREE * Math.cos(city.origin.lat * Math.PI / 180)),
  };
  const northWest = latLonToEnu(bounds.maxLat, bounds.minLon, city.origin);
  const southEast = latLonToEnu(bounds.minLat, bounds.maxLon, city.origin);
  const minX = northWest[0];
  const maxX = southEast[0];
  const minZ = northWest[1];
  const maxZ = southEast[1];
  const cols = Math.ceil((maxX - minX) / SAMPLE_STEP_M) + 1;
  const rows = Math.ceil((maxZ - minZ) / SAMPLE_STEP_M) + 1;

  const sample = (lat: number, lon: number): number => {
    const row = (meta.bbox.maxLat - lat) * 3600 / meta.sampleSpacingArcsec;
    const col = (lon - meta.bbox.minLon) * 3600 / meta.sampleSpacingArcsec;
    const r0 = Math.max(0, Math.min(meta.height - 1, Math.floor(row)));
    const c0 = Math.max(0, Math.min(meta.width - 1, Math.floor(col)));
    const r1 = Math.min(meta.height - 1, r0 + 1);
    const c1 = Math.min(meta.width - 1, c0 + 1);
    const fr = Math.max(0, Math.min(1, row - r0));
    const fc = Math.max(0, Math.min(1, col - c0));
    const at = (r: number, c: number) => raster.getInt16((r * meta.width + c) * 2, false);
    const a = at(r0, c0), b = at(r0, c1), c = at(r1, c0), d = at(r1, c1);
    const top = a === -32768 ? b : b === -32768 ? a : a * (1 - fc) + b * fc;
    const bottom = c === -32768 ? d : d === -32768 ? c : c * (1 - fc) + d * fc;
    if (top === -32768) return bottom === -32768 ? 0 : bottom;
    return bottom === -32768 ? top : top * (1 - fr) + bottom * fr;
  };

  // Keep the local high-resolution terrain around a city's playable data,
  // but use the shared GBA raster for the regional coastline and mountain LOD.
  const farRaster = tile === "gba" ? raster : gba ? await loadRaster("gba", gba.meta).catch((error: unknown) => {
    console.warn("[world2] GBA SRTM backdrop unavailable; using local terrain extent:", error);
    return null;
  }) : null;
  const useGbaForFar = Boolean(gba && farRaster);
  const farMeta = useGbaForFar ? gba!.meta : meta;
  const sampleFar = useGbaForFar && farRaster ? (lat: number, lon: number): number => {
    const row = (farMeta.bbox.maxLat - lat) * 3600 / farMeta.sampleSpacingArcsec;
    const col = (lon - farMeta.bbox.minLon) * 3600 / farMeta.sampleSpacingArcsec;
    const r0 = Math.max(0, Math.min(farMeta.height - 1, Math.floor(row)));
    const c0 = Math.max(0, Math.min(farMeta.width - 1, Math.floor(col)));
    const r1 = Math.min(farMeta.height - 1, r0 + 1);
    const c1 = Math.min(farMeta.width - 1, c0 + 1);
    const fr = Math.max(0, Math.min(1, row - r0));
    const fc = Math.max(0, Math.min(1, col - c0));
    const at = (r: number, c: number) => farRaster.getInt16((r * farMeta.width + c) * 2, false);
    const a = at(r0, c0), b = at(r0, c1), c = at(r1, c0), d = at(r1, c1);
    const top = a === -32768 ? b : b === -32768 ? a : a * (1 - fc) + b * fc;
    const bottom = c === -32768 ? d : d === -32768 ? c : c * (1 - fc) + d * fc;
    if (top === -32768) return bottom === -32768 ? 0 : bottom;
    return bottom === -32768 ? top : top * (1 - fr) + bottom * fr;
  } : sample;
  const farReferenceElevation = sampleFar(city.origin.lat, city.origin.lon);

  const referenceElevation = sample(city.origin.lat, city.origin.lon);
  const positions = new Float32Array(rows * cols * 3);
  const colors = new Float32Array(rows * cols * 3);
  // Keep the coarse DEM backdrop from becoming two giant flat swaths of
  // saturated green and sand. The actual parks/shore surfaces are supplied
  // by OSM ground-cover meshes; terrain colours should read as quiet earth.
  const colorLow = new THREE.Color(0x748572);
  const colorMid = new THREE.Color(0x89917f);
  const colorHigh = new THREE.Color(0x9c9a8c);
  const cityBase = new THREE.Color(0x9b9c93);
  for (let row = 0; row < rows; row++) {
    const z = Math.min(maxZ, minZ + row * SAMPLE_STEP_M);
    for (let col = 0; col < cols; col++) {
      const x = Math.min(maxX, minX + col * SAMPLE_STEP_M);
      const lat = city.origin.lat - z / METERS_PER_DEGREE;
      const lon = city.origin.lon + x / (METERS_PER_DEGREE * Math.cos(city.origin.lat * Math.PI / 180));
      const elevation = sample(lat, lon);
      const inner = lat >= city.bbox.minLat && lat <= city.bbox.maxLat && lon >= city.bbox.minLon && lon <= city.bbox.maxLon;
      const dx = Math.max(city.bbox.minLon - lon, 0, lon - city.bbox.maxLon) * METERS_PER_DEGREE * Math.cos(city.origin.lat * Math.PI / 180);
      const dz = Math.max(city.bbox.minLat - lat, 0, lat - city.bbox.maxLat) * METERS_PER_DEGREE;
      const outside = Math.hypot(dx, dz);
      const t = Math.min(1, Math.max(0, outside / RELIEF_RAMP_M));
      const ramp = t * t * (3 - 2 * t);
      // SRTM values are metres above sea level; keep real mountain heights
      // uncapped. Negative water artefacts are clamped to sea level.
      const relativeHeight = inner ? 0 : Math.max(-referenceElevation, elevation - referenceElevation) * ramp;
      const i = (row * cols + col) * 3;
      positions[i] = x;
      positions[i + 1] = relativeHeight;
      positions[i + 2] = z;
      const elevationColor = inner ? cityBase : relativeHeight < 35
        ? colorLow.clone().lerp(colorMid, Math.max(0, relativeHeight / 35))
        : colorMid.clone().lerp(colorHigh, Math.min(1, (relativeHeight - 35) / 130));
      colors[i] = elevationColor.r;
      colors[i + 1] = elevationColor.g;
      colors[i + 2] = elevationColor.b;
    }
  }

  const indices: number[] = [];
  for (let row = 0; row < rows - 1; row++) {
    for (let col = 0; col < cols - 1; col++) {
      const a = row * cols + col;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const nearUvs = new Float32Array(rows * cols * 2);
  for (let i = 0; i < rows * cols; i++) {
    nearUvs[i * 2] = positions[i * 3]! / 18;
    nearUvs[i * 2 + 1] = positions[i * 3 + 2]! / 18;
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(nearUvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ map: surfaceCanvas("rock"), vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide });
  const nearTerrain = new THREE.Mesh(geometry, material);
  nearTerrain.name = "SRTM near terrain";
  nearTerrain.receiveShadow = true;
  nearTerrain.userData.source = "NASA SRTM DEM";
  nearTerrain.userData.demTile = tile;

  // The rest of the DEM: Shenzhen's real relief, with the sea kept blue
  // so the shoreline reads. The near grid above still owns the tile.
  const yieldFrame = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
  async function buildOverview() {
  const farBounds = useGbaForFar ? farMeta.bbox : {
    minLat: Math.max(farMeta.bbox.minLat, city.bbox.minLat - FAR_MARGIN_M / METERS_PER_DEGREE),
    maxLat: Math.min(farMeta.bbox.maxLat, city.bbox.maxLat + FAR_MARGIN_M / METERS_PER_DEGREE),
    minLon: Math.max(farMeta.bbox.minLon, city.bbox.minLon - FAR_MARGIN_M / (METERS_PER_DEGREE * Math.cos(city.origin.lat * Math.PI / 180))),
    maxLon: Math.min(farMeta.bbox.maxLon, city.bbox.maxLon + FAR_MARGIN_M / (METERS_PER_DEGREE * Math.cos(city.origin.lat * Math.PI / 180))),
  };
  const farNorthWest = latLonToEnu(farBounds.maxLat, farBounds.minLon, city.origin);
  const farSouthEast = latLonToEnu(farBounds.minLat, farBounds.maxLon, city.origin);
  const farMinX = farNorthWest[0], farMaxX = farSouthEast[0];
  const farMinZ = farNorthWest[1], farMaxZ = farSouthEast[1];
  const farStep = Math.max(FAR_SAMPLE_STEP_M, Math.ceil(Math.max(farMaxX - farMinX, farMaxZ - farMinZ) / 640));
  const farCols = Math.ceil((farMaxX - farMinX) / farStep) + 1;
  const farRows = Math.ceil((farMaxZ - farMinZ) / farStep) + 1;
  const farPositions = new Float32Array(farRows * farCols * 3);
  const farColors = new Float32Array(farRows * farCols * 3);
  // Sea level has its own PBR material and subtle repeating ripple texture.
  // Previously land and ocean shared one vertex-colour material, leaving
  // large offshore views as a dark, perfectly flat blue polygon.
  const waterColor = new THREE.Color(0x5797ad);
  const scratch = new THREE.Color();
  for (let row = 0; row < farRows; row++) {
    const z = Math.min(farMaxZ, farMinZ + row * farStep);
    for (let col = 0; col < farCols; col++) {
      const x = Math.min(farMaxX, farMinX + col * farStep);
      const lat = city.origin.lat - z / METERS_PER_DEGREE;
      const lon = city.origin.lon + x / (METERS_PER_DEGREE * Math.cos(city.origin.lat * Math.PI / 180));
      const elevation = sampleFar(lat, lon);
      const i = (row * farCols + col) * 3;
      farPositions[i] = x;
      farPositions[i + 2] = z;
      // SRTM writes the bay as 0. Keep that surface as water instead of
      // painting the whole rectangle the lowland green.
      if (elevation <= 0) {
        farPositions[i + 1] = -0.7;
        farColors[i] = waterColor.r;
        farColors[i + 1] = waterColor.g;
        farColors[i + 2] = waterColor.b;
        continue;
      }
      const dx = Math.max(city.bbox.minLon - lon, 0, lon - city.bbox.maxLon) * METERS_PER_DEGREE * Math.cos(city.origin.lat * Math.PI / 180);
      const dz = Math.max(city.bbox.minLat - lat, 0, lat - city.bbox.maxLat) * METERS_PER_DEGREE;
      const t = Math.min(1, Math.max(0, Math.hypot(dx, dz) / RELIEF_RAMP_M));
      const ramp = t * t * (3 - 2 * t);
      // Keep the city on the street datum. Only land above 大冲 rises,
      // so a tower placed at y = 0 is not left hanging over a bowl.
      const relativeHeight = Math.max(0, elevation - farReferenceElevation) * ramp;
      farPositions[i + 1] = relativeHeight;
      const color = relativeHeight < 35
        ? scratch.copy(colorLow).lerp(colorMid, Math.max(0, relativeHeight / 35))
        : scratch.copy(colorMid).lerp(colorHigh, Math.min(1, (relativeHeight - 35) / 130));
      farColors[i] = color.r;
      farColors[i + 1] = color.g;
      farColors[i + 2] = color.b;
    }
    if ((row & 31) === 31) await yieldFrame();
  }
  const farLandIndices: number[] = [];
  const farWaterIndices: number[] = [];
  const cityCorners = [
    latLonToEnu(city.bbox.minLat, city.bbox.minLon, city.origin),
    latLonToEnu(city.bbox.maxLat, city.bbox.maxLon, city.origin),
  ];
  const nearXMin = Math.min(cityCorners[0]![0], cityCorners[1]![0]) - OUTER_MARGIN_M - farStep;
  const nearXMax = Math.max(cityCorners[0]![0], cityCorners[1]![0]) + OUTER_MARGIN_M + farStep;
  const nearZMin = Math.min(cityCorners[0]![1], cityCorners[1]![1]) - OUTER_MARGIN_M - farStep;
  const nearZMax = Math.max(cityCorners[0]![1], cityCorners[1]![1]) + OUTER_MARGIN_M + farStep;
  for (let row = 0; row < farRows - 1; row++) {
    for (let col = 0; col < farCols - 1; col++) {
      const centerX = farMinX + (col + 0.5) * farStep;
      const centerZ = farMinZ + (row + 0.5) * farStep;
      if (centerX >= nearXMin && centerX <= nearXMax && centerZ >= nearZMin && centerZ <= nearZMax) continue;
      const a = row * farCols + col;
      const b = a + 1;
      const c = a + farCols;
      const d = c + 1;
      const tris: [number, number, number][] = [[a, c, b], [b, c, d]];
      for (const tri of tris) {
        const meanElevation = (farPositions[tri[0] * 3 + 1]! + farPositions[tri[1] * 3 + 1]! + farPositions[tri[2] * 3 + 1]!) / 3;
        (meanElevation <= -0.35 ? farWaterIndices : farLandIndices).push(...tri);
      }
    }
    if ((row & 31) === 31) await yieldFrame();
  }
  const farGeometry = new THREE.BufferGeometry();
  farGeometry.setAttribute("position", new THREE.BufferAttribute(farPositions, 3));
  farGeometry.setAttribute("color", new THREE.BufferAttribute(farColors, 3));
  const farUvs = new Float32Array(farRows * farCols * 2);
  for (let row = 0; row < farRows; row++) for (let col = 0; col < farCols; col++) {
    const vertex = row * farCols + col;
    // One repeat per ~48 m. A little variation remains visible at street
    // height, while distant water resolves to a soft natural shimmer.
    farUvs[vertex * 2] = farPositions[vertex * 3]! / 48;
    farUvs[vertex * 2 + 1] = farPositions[vertex * 3 + 2]! / 48;
  }
  farGeometry.setAttribute("uv", new THREE.BufferAttribute(farUvs, 2));
  const farIndices = [...farLandIndices, ...farWaterIndices];
  farGeometry.setIndex(farIndices);
  if (farLandIndices.length) farGeometry.addGroup(0, farLandIndices.length, 0);
  if (farWaterIndices.length) farGeometry.addGroup(farLandIndices.length, farWaterIndices.length, 1);
  farGeometry.computeVertexNormals();
  const landMaterial = new THREE.MeshStandardMaterial({ map: surfaceCanvas("rock"), vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide, fog: false });
  const waterMaterial = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    map: makeWaterTexture(8),
    color: 0xffffff,
    roughness: 0.34,
    metalness: 0.035,
    clearcoat: 0.22,
    clearcoatRoughness: 0.28,
    emissive: 0x17475a,
    emissiveIntensity: 0.12,
    side: THREE.DoubleSide,
    fog: false,
  });
  const farTerrain = new THREE.Mesh(farGeometry, [landMaterial, waterMaterial]);
  farTerrain.name = "SRTM regional mountain backdrop";
  farTerrain.userData.source = "NASA SRTM coarse terrain LOD";
  farTerrain.userData.demTile = useGbaForFar ? "gba" : tile;
  farTerrain.frustumCulled = true;

  return { mesh: farTerrain, grid: `${farCols}x${farRows}@${farStep}m` };
  }

  // A separate street horizon streams a fixed, small patch. Project it
  // behind street geometry so the local camera can keep its short far plane
  // and still see DEM mountains several kilometres away.
  const horizonSize = HORIZON_CELLS + 1;
  const horizonPositions = new Float32Array(horizonSize * horizonSize * 3);
  const horizonColors = new Float32Array(horizonPositions.length);
  const horizonGeometry = new THREE.BufferGeometry();
  const horizonPosition = new THREE.BufferAttribute(horizonPositions, 3).setUsage(THREE.DynamicDrawUsage);
  const horizonColor = new THREE.BufferAttribute(horizonColors, 3).setUsage(THREE.DynamicDrawUsage);
  horizonGeometry.setAttribute("position", horizonPosition);
  horizonGeometry.setAttribute("color", horizonColor);
  const horizonIndices = [];
  for (let row = 0; row < HORIZON_CELLS; row++) for (let col = 0; col < HORIZON_CELLS; col++) {
    const i = row * horizonSize + col;
    horizonIndices.push(i, i + horizonSize, i + 1, i + 1, i + horizonSize, i + horizonSize + 1);
  }
  horizonGeometry.setIndex(horizonIndices);
  const horizonMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false });
  horizonMaterial.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <project_vertex>", `
      vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
      mvPosition.xyz *= min(1.0, 780.0 / max(1.0, length(mvPosition.xyz)));
      gl_Position = projectionMatrix * mvPosition;
    `);
  };
  horizonMaterial.customProgramCacheKey = () => "world2-street-horizon";
  const horizon = new THREE.Mesh(horizonGeometry, horizonMaterial);
  horizon.name = "SRTM street mountain horizon";
  horizon.frustumCulled = false;
  horizon.visible = false;
  const bayMaterial = new THREE.MeshStandardMaterial({
    color: 0x4b829b,
    map: makeWaterTexture(4),
    roughness: 0.57,
    emissive: 0x17394b,
    emissiveIntensity: 0.22,
  });
  const bay = new THREE.Mesh(new THREE.BufferGeometry(), bayMaterial);
  bay.name = "SRTM coastal water";
  bay.visible = false;
  const hill = new THREE.Color(0x71866f);
  const haze = new THREE.Color(0xa7c5d7);
  const hillColor = new THREE.Color();
  const terrain = new THREE.Group() as SrtmTerrain;
  const mappedData = await mappedCoastData;
  const coast = mappedData ? createMappedCoast(mappedData) : null;
  terrain.disposeCoast = () => coast?.dispose();
  if (coast) terrain.add(coast.group);
  terrain.elevationAt = (x, z) => {
    const [lat, lon] = enuToLatLon(x, z, city.origin);
    const inBounds = (raster: DemMetadata) => lat >= raster.bbox.minLat && lat <= raster.bbox.maxLat && lon >= raster.bbox.minLon && lon <= raster.bbox.maxLon;
    if (inBounds(meta)) return Math.max(0, sample(lat, lon) - referenceElevation - 4);
    return inBounds(farMeta) ? Math.max(0, sampleFar(lat, lon) - farReferenceElevation - 4) : 0;
  };
  let overviewMesh: THREE.Mesh | null = null;
  let overviewRequested = false;
  let overviewBuilding = false;
  let lastCellX = Infinity;
  let lastCellZ = Infinity;
  let wasMapped = false;
  terrain.surveyHeight = (elevationM) => Math.max(0, elevationM - referenceElevation - 4);
  terrain.updateHorizon = (x, z) => {
    if (overviewRequested) return;
    const mapped = coast?.covers(x, z) ?? false;
    if (coast) {
      coast.group.visible = mapped;
      if (mapped) coast.update(x, z);
    }
    if (mapped) bay.visible = false;
    const cx = Math.round(x / (HORIZON_STEP * 2));
    const cz = Math.round(z / (HORIZON_STEP * 2));
    if (cx === lastCellX && cz === lastCellZ && wasMapped === mapped) return;
    wasMapped = mapped;
    lastCellX = cx;
    lastCellZ = cz;
    const west = cx * HORIZON_STEP * 2 - HORIZON_CELLS * HORIZON_STEP / 2;
    const north = cz * HORIZON_STEP * 2 - HORIZON_CELLS * HORIZON_STEP / 2;
    for (let row = 0; row < horizonSize; row++) for (let col = 0; col < horizonSize; col++) {
      const px = west + col * HORIZON_STEP;
      const pz = north + row * HORIZON_STEP;
      const [lat, lon] = enuToLatLon(px, pz, city.origin);
      const local = lat >= meta.bbox.minLat && lat <= meta.bbox.maxLat && lon >= meta.bbox.minLon && lon <= meta.bbox.maxLon;
      const raw = local ? sample(lat, lon) : sampleFar(lat, lon);
      const y = Math.max(0, raw - referenceElevation);
      const distance = Math.hypot(px - x, pz - z);
      const i = (row * horizonSize + col) * 3;
      horizonPositions[i] = px;
      // Distant silhouettes stay behind the separately simulated street
      // relief, and low land stays below the city datum.
      const visibleRelief = THREE.MathUtils.smoothstep(distance, 310, 620);
      const lowlandRelief = THREE.MathUtils.smoothstep(distance, 450, 1_250);
      const upland = THREE.MathUtils.smoothstep(y, 48, 160);
      horizonPositions[i + 1] = y * THREE.MathUtils.lerp(lowlandRelief, visibleRelief, upland) - 0.6;
      horizonPositions[i + 2] = pz;
      hillColor.copy(hill).lerp(haze, THREE.MathUtils.smoothstep(distance, 700, 8_000) * 0.76);
      hillColor.toArray(horizonColors, i);
    }
    horizonPosition.needsUpdate = horizonColor.needsUpdate = true;
    horizon.visible = true;
    if (mapped) return;
    const waterPositions: number[] = [];
    const waterUvs: number[] = [];
    const step = 64;
    const ocean = (px: number, pz: number) => {
      const [lat, lon] = enuToLatLon(px, pz, city.origin);
      if (lat < farMeta.bbox.minLat || lat > farMeta.bbox.maxLat || lon < farMeta.bbox.minLon || lon > farMeta.bbox.maxLon) return false;
      const local = lat >= meta.bbox.minLat && lat <= meta.bbox.maxLat && lon >= meta.bbox.minLon && lon <= meta.bbox.maxLon;
      return Math.abs(local ? sample(lat, lon) : sampleFar(lat, lon)) < 0.1;
    };
    const originX = Math.floor(x / step) * step - 28 * step;
    const originZ = Math.floor(z / step) * step - 28 * step;
    const wet = new Uint8Array(57 * 57);
    for (let row = 0; row < 57; row++) for (let col = 0; col < 57; col++) {
      wet[row * 57 + col] = ocean(originX + col * step, originZ + row * step) ? 1 : 0;
    }
    for (let row = 0; row < 56; row++) for (let col = 0; col < 56; col++) {
      const id = row * 57 + col;
      if (!(wet[id] && wet[id + 1] && wet[id + 57] && wet[id + 58])) continue;
      const px = originX + col * step, pz = originZ + row * step;
      for (const [vx, vz] of [[px, pz], [px, pz + step], [px + step, pz], [px + step, pz], [px, pz + step], [px + step, pz + step]] as const) {
        waterPositions.push(vx, 0.019, vz);
        waterUvs.push(vx / 38, vz / 38);
      }
    }
    const surface = new THREE.BufferGeometry();
    surface.setAttribute("position", new THREE.Float32BufferAttribute(waterPositions, 3));
    surface.setAttribute("uv", new THREE.Float32BufferAttribute(waterUvs, 2));
    surface.computeVertexNormals();
    bay.geometry.dispose();
    bay.geometry = surface;
    bay.visible = waterPositions.length > 0;
  };
  terrain.setOverview = (overview) => {
    overviewRequested = overview;
    nearTerrain.visible = overview;
    if (coast) coast.group.visible = false;
    horizon.visible = !overview && Number.isFinite(lastCellX);
    bay.visible = !overview && !coast?.covers(lastCellX * HORIZON_STEP * 2, lastCellZ * HORIZON_STEP * 2) &&
      (bay.geometry.getAttribute("position")?.count ?? 0) > 0;
    if (overview && !overviewMesh && !overviewBuilding) {
      overviewBuilding = true;
      void buildOverview().then(({ mesh, grid }) => {
        overviewBuilding = false;
        if (!terrain.parent) {
          mesh.geometry.dispose();
          for (const m of mesh.material as THREE.MeshStandardMaterial[]) {
            if (!m.map?.userData.surfaceKit) m.map?.dispose();
            m.dispose();
          }
          return;
        }
        overviewMesh = mesh;
        mesh.visible = overviewRequested;
        terrain.userData.farGrid = grid;
        terrain.add(mesh);
      }).catch((error: unknown) => {
        overviewBuilding = false;
        console.warn("[world2] regional terrain overview unavailable:", error);
      });
    }
    if (overviewMesh) overviewMesh.visible = overview;
  };
  terrain.name = "SRTM terrain system";
  terrain.add(nearTerrain, horizon, bay);
  terrain.userData.demTile = tile;
  return terrain;
}
