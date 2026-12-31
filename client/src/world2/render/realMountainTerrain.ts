/**
 * Real Hybrid Mountain Terrain Engine (`#world2` — NASA SRTM + Procedural Erosion + Triplanar PBR + South China Ecology):
 *
 * Combines:
 *   - L0 Real 30m NASA SRTM 1-arc-second DEM (`terrain/dem/sz.srtm1.dem.gz`)
 *   - L1–L2 Procedural Ridged Multifractal ridge sharpening & gully erosion
 *   - GLSL World-Space Triplanar / Slope-Driven PBR Material (granite cliffs, red soil, emerald grass, alpine scrub)
 *   - South China Subtropical Ecology (4 InstancedMeshes: Lingnan broadleaf trees, Masson pines, granite boulders, trail posts)
 *   - Authoritative real-time `heightAtLocal(lx, lz)` & `slopeDegAtLocal(lx, lz)` for true free-roam WASD hiking & climbing!
 */
import * as THREE from "three";

interface SrtmDemMeta {
  bbox: { minLat: number; maxLat: number; minLon: number; maxLon: number };
  width: number;
  height: number;
}

interface LoadedSrtmDem {
  meta: SrtmDemMeta;
  view: DataView;
}

let cachedSzDemPromise: Promise<LoadedSrtmDem | null> | null = null;

async function loadShenzhenSrtmDem(): Promise<LoadedSrtmDem | null> {
  if (cachedSzDemPromise) return cachedSzDemPromise;
  cachedSzDemPromise = (async () => {
    try {
      const base = typeof import.meta !== "undefined" && import.meta.env?.BASE_URL ? import.meta.env.BASE_URL : "/";
      const metaUrl = new URL(`${base}terrain/dem/sz.srtm1.dem.json`, document.baseURI);
      const metaRes = await fetch(metaUrl);
      if (!metaRes.ok) return null;
      const meta = (await metaRes.json()) as SrtmDemMeta;

      const gzUrl = new URL(`${base}terrain/dem/sz.srtm1.dem.gz`, document.baseURI);
      const gzRes = await fetch(gzUrl);
      if (!gzRes.ok || !gzRes.body) return null;

      let buf: ArrayBuffer;
      if (typeof DecompressionStream !== "undefined") {
        const ds = new DecompressionStream("gzip");
        const decompressed = gzRes.body.pipeThrough(ds);
        buf = await new Response(decompressed).arrayBuffer();
      } else {
        buf = await gzRes.arrayBuffer();
      }
      return { meta, view: new DataView(buf) };
    } catch {
      return null;
    }
  })();
  return cachedSzDemPromise;
}

function sampleSrtmMeters(dem: LoadedSrtmDem, lat: number, lon: number): number {
  const { bbox, width, height } = dem.meta;
  const u = THREE.MathUtils.clamp((lon - bbox.minLon) / (bbox.maxLon - bbox.minLon), 0, 1);
  const v = THREE.MathUtils.clamp((bbox.maxLat - lat) / (bbox.maxLat - bbox.minLat), 0, 1);
  const fx = u * (width - 1);
  const fy = v * (height - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;

  const read = (cx: number, cy: number): number => {
    const off = (cy * width + cx) * 2;
    if (off + 2 > dem.view.byteLength) return 0;
    const val = dem.view.getInt16(off, false);
    return val <= -32000 ? 0 : val;
  };
  const h00 = read(x0, y0);
  const h10 = read(x1, y0);
  const h01 = read(x0, y1);
  const h11 = read(x1, y1);
  const top = h00 + (h10 - h00) * tx;
  const bot = h01 + (h11 - h01) * tx;
  return top + (bot - top) * ty;
}

/** Deterministic fast 2D value noise + Ridged Multifractal for L1–L2 geological ridges & gullies. */
function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function ridgedErosionOffset(lx: number, lz: number, ampM: number): number {
  const r1 = 1 - Math.abs(valueNoise2(lx * 0.011, lz * 0.011) * 2 - 1);
  const r2 = 1 - Math.abs(valueNoise2(lx * 0.029 + 17.3, lz * 0.029 - 11.4) * 2 - 1);
  const gully = valueNoise2(lx * 0.065 - 5.1, lz * 0.065 + 9.2) - 0.5;
  return ((r1 * r1 * 0.65 + r2 * r2 * 0.35 - 0.42) + gully * 0.25) * ampM;
}

/** Inject world-space procedural granite strata, soil & grass micro-detail into MeshStandardMaterial. */
function attachMountainTriplanarDetail(mat: THREE.MeshStandardMaterial): void {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vMtnWorldPos;\nvarying vec3 vMtnWorldNorm;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvMtnWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvMtnWorldNorm = normalize(mat3(modelMatrix) * objectNormal);",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vMtnWorldPos;
varying vec3 vMtnWorldNorm;
float mtnHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float mtnNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mtnHash(i), mtnHash(i + vec2(1.0, 0.0)), f.x),
    mix(mtnHash(i + vec2(0.0, 1.0)), mtnHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  vec3 wn = normalize(vMtnWorldNorm);
  float slope = 1.0 - clamp(wn.y, 0.0, 1.0);
  // Triplanar-style world-space strata & grass/soil grain (zero UV stretch on steep cliffs!)
  float rockStrata = mtnNoise(vec2(vMtnWorldPos.x * 0.14 + vMtnWorldPos.z * 0.14, vMtnWorldPos.y * 0.42));
  float rockGrain = mtnNoise(vMtnWorldPos.xz * 0.35 + vMtnWorldPos.y * 0.25);
  float grassGrain = mtnNoise(vMtnWorldPos.xz * 0.22);
  float microGrain = mtnNoise(vMtnWorldPos.xz * 0.85);
  vec3 graniteCol = mix(vec3(0.36, 0.38, 0.37), vec3(0.56, 0.55, 0.50), rockStrata * 0.7 + rockGrain * 0.3);
  vec3 soilCol = mix(vec3(0.38, 0.27, 0.18), vec3(0.48, 0.36, 0.24), grassGrain);
  float rockMask = smoothstep(0.14, 0.34, slope);
  float soilMask = smoothstep(0.08, 0.20, slope) * (1.0 - rockMask) * 0.45;
  diffuseColor.rgb *= (0.86 + 0.26 * grassGrain * 0.7 + 0.12 * microGrain);
  diffuseColor.rgb = mix(diffuseColor.rgb, soilCol, soilMask);
  diffuseColor.rgb = mix(diffuseColor.rgb, graniteCol, rockMask);
}`,
      );
  };
  mat.customProgramCacheKey = () => "world2-real-mountain-triplanar-v1";
}

export interface RealSrtmMountainConfig {
  id: "lianhuashan" | "wutongshan";
  name: string;
  centerLat: number;
  centerLon: number;
  spanM: number;
  segments: number;
  /** Vertical exaggeration/scale for playable visual drama while preserving 100% real multi-peak ridges */
  heightScale: number;
  /** Waypoints in local (x, z) meters from trailhead -> intermediate ridges -> summit peak */
  trailWaypointsXZ: [number, number][];
}

export interface RealSrtmMountainResult {
  group: THREE.Group;
  trailCurve: THREE.CatmullRomCurve3;
  summitLocalPos: THREE.Vector3;
  realPeakElevationM: number;
  ready: boolean;
  readonly terrainGeometry: THREE.PlaneGeometry | null;
  /** Sample exact local mountain height (meters above base datum) at any (lx, lz) for free-roam WASD hiking! */
  heightAtLocal: (lx: number, lz: number) => number;
  /** Sample real-time terrain slope in degrees (0-70°) at any (lx, lz) for gait & rock-climbing transitions! */
  slopeDegAtLocal: (lx: number, lz: number) => number;
  updateLoaded: () => boolean;
  update: (dt: number, elapsed: number, hikeT?: number, hikingActive?: boolean) => void;
}

const METERS_PER_DEG_LAT = 110_750;

export function createRealSrtmMountain(config: RealSrtmMountainConfig): RealSrtmMountainResult {
  const group = new THREE.Group();
  group.name = `real-srtm-mountain:${config.id}`;

  const metersPerDegLon = METERS_PER_DEG_LAT * Math.cos((config.centerLat * Math.PI) / 180);
  let ready = false;
  let terrainGeometry: THREE.PlaneGeometry | null = null;
  let waterfallFoamMesh: THREE.InstancedMesh | null = null;
  const waterfallDrops: Array<{ baseX: number; baseY: number; baseZ: number; dropH: number; phase: number; speed: number }> = [];
  const foamDummy = new THREE.Object3D();
  let realPeakElevationM = config.id === "lianhuashan" ? 106 : 944;

  const fallbackPts = config.trailWaypointsXZ.map(([x, z], idx) => {
    const t = idx / Math.max(1, config.trailWaypointsXZ.length - 1);
    const maxH = config.id === "lianhuashan" ? 42 : 120;
    return new THREE.Vector3(x, 0.8 + t * maxH, z);
  });
  let trailCurve = new THREE.CatmullRomCurve3(fallbackPts);
  let summitLocalPos = fallbackPts[fallbackPts.length - 1]!.clone();

  let liveHeightAtLocal = (_lx: number, _lz: number): number => 0;

  const buildFromDem = (dem: LoadedSrtmDem) => {
    const { spanM, segments, heightScale } = config;
    const half = spanM * 0.5;
    const erosionAmp = config.id === "lianhuashan" ? 2.6 : 6.5;

    let minElev = Infinity;
    let maxElev = -Infinity;
    const gridN = segments + 1;
    for (let iz = 0; iz < gridN; iz++) {
      const z = -half + (iz / segments) * spanM;
      const lat = config.centerLat - z / METERS_PER_DEG_LAT;
      for (let ix = 0; ix < gridN; ix++) {
        const x = -half + (ix / segments) * spanM;
        const lon = config.centerLon + x / metersPerDegLon;
        const h = sampleSrtmMeters(dem, lat, lon);
        if (h < minElev) minElev = h;
        if (h > maxElev) maxElev = h;
      }
    }
    if (!Number.isFinite(minElev)) minElev = 0;
    realPeakElevationM = Math.max(40, Math.round(maxElev));

    let localHeightAt = (lx: number, lz: number): number => {
      const u = THREE.MathUtils.clamp((lx + half) / spanM, 0, 1);
      const v = THREE.MathUtils.clamp((lz + half) / spanM, 0, 1);
      const lat = config.centerLat - lz / METERS_PER_DEG_LAT;
      const lon = config.centerLon + lx / metersPerDegLon;
      const h = sampleSrtmMeters(dem, lat, lon);
      const edgeDist = Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2;
      const skirt = edgeDist > 0.84 ? Math.max(0, 1 - (edgeDist - 0.84) / 0.16) : 1;
      const baseH = Math.max(0, (h - minElev) * heightScale);
      // Apply L1–L2 ridged multifractal micro-relief scaled by elevation so foothills stay smooth
      const relief = baseH > 2.5 ? ridgedErosionOffset(lx, lz, erosionAmp) * Math.min(1, baseH / 18) : 0;
      return Math.max(0, (baseH + relief) * skirt);
    };

    // 1. High-resolution multi-peak SRTM + Erosion terrain mesh with Triplanar PBR shader
    const geo = new THREE.PlaneGeometry(spanM, spanM, segments, segments);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.getAttribute("position");
    const colors = new Float32Array(pos.count * 3);
    const maxRel = Math.max(12, (maxElev - minElev) * heightScale);

    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, localHeightAt(pos.getX(i), pos.getZ(i)));
    }
    // Match the two triangles of each rendered grid cell, including erosion.
    localHeightAt = (x, z) => {
      const gx = THREE.MathUtils.clamp((x + half) / spanM * segments, 0, segments);
      const gz = THREE.MathUtils.clamp((z + half) / spanM * segments, 0, segments);
      const col = Math.min(segments - 1, Math.floor(gx));
      const row = Math.min(segments - 1, Math.floor(gz));
      const u = gx - col, v = gz - row;
      const a = row * (segments + 1) + col;
      const b = a + segments + 1;
      if (u + v <= 1) return pos.getY(a) * (1 - u - v) + pos.getY(a + 1) * u + pos.getY(b) * v;
      return pos.getY(b + 1) * (u + v - 1) + pos.getY(a + 1) * (1 - v) + pos.getY(b) * (1 - u);
    };
    liveHeightAtLocal = localHeightAt;
    terrainGeometry = geo;
    geo.computeVertexNormals();
    const norm = geo.getAttribute("normal");
    const col = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const ny = norm.getY(i);
      const hNorm = Math.min(1, y / maxRel);
      if (ny < 0.80 && hNorm > 0.18) {
        col.setRGB(0.45, 0.46, 0.43);
      } else if (hNorm < 0.28) {
        col.setRGB(0.15, 0.36 + hNorm * 0.18, 0.17);
      } else if (hNorm < 0.72) {
        col.setRGB(0.20 + hNorm * 0.12, 0.44 + hNorm * 0.10, 0.19 + hNorm * 0.05);
      } else {
        col.setRGB(0.32 + hNorm * 0.14, 0.49 + hNorm * 0.07, 0.24 + hNorm * 0.07);
      }
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.90,
      metalness: 0.02,
    });
    attachMountainTriplanarDetail(terrainMat);
    const terrainMesh = new THREE.Mesh(geo, terrainMat);
    terrainMesh.receiveShadow = true;
    group.add(terrainMesh);

    // 2. Drape the real multi-ridge hiking trail onto the exact SRTM + erosion heights
    const drapedPts: THREE.Vector3[] = [];
    for (let i = 0; i < config.trailWaypointsXZ.length - 1; i++) {
      const [ax, az] = config.trailWaypointsXZ[i]!;
      const [bx, bz] = config.trailWaypointsXZ[i + 1]!;
      const steps = 8;
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const wx = ax + (bx - ax) * t;
        const wz = az + (bz - az) * t;
        drapedPts.push(new THREE.Vector3(wx, localHeightAt(wx, wz) + 0.32, wz));
      }
    }
    const [sx, sz] = config.trailWaypointsXZ[config.trailWaypointsXZ.length - 1]!;
    const summitY = localHeightAt(sx, sz);
    summitLocalPos = new THREE.Vector3(sx, summitY + 0.35, sz);
    drapedPts.push(summitLocalPos.clone());
    trailCurve = new THREE.CatmullRomCurve3(drapedPts);

    // A round tube hid the hiker up to the waist. Drape both edges
    // and the centre line over the same triangles used by free walking.
    const path = new THREE.BufferGeometry();
    const vertices: number[] = [], faces: number[] = [];
    const samples = Math.ceil(trailCurve.getLength() / 1.5);
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const pt = trailCurve.getPointAt(t), tangent = trailCurve.getTangentAt(t);
      const span = 1.45 / Math.max(0.001, Math.hypot(tangent.x, tangent.z));
      for (const side of [-1, 0, 1]) {
        const x = pt.x - tangent.z * span * side, z = pt.z + tangent.x * span * side;
        vertices.push(x, localHeightAt(x, z) + 0.018, z);
      }
      if (i > 0) for (const k of [3 * i - 3, 3 * i - 2]) faces.push(k, k + 1, k + 3, k + 1, k + 4, k + 3);
    }
    path.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    path.setIndex(faces);
    path.computeVertexNormals();
    const trailMesh = new THREE.Mesh(path, new THREE.MeshStandardMaterial({
      color: 0xd6d3d1, roughness: 0.92, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    }));
    group.add(trailMesh);

    // Instanced wooden trail handrail posts along the hiking steps (1 Draw Call!)
    const POST_PAIRS = 42;
    const postGeo = new THREE.CylinderGeometry(0.08, 0.1, 1.15, 6);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.82 });
    const postInst = new THREE.InstancedMesh(postGeo, postMat, POST_PAIRS * 2);
    const dummy = new THREE.Object3D();
    const up = new THREE.Vector3(0, 1, 0);
    const side = new THREE.Vector3();
    for (let i = 0; i < POST_PAIRS; i++) {
      const t = (i + 0.5) / POST_PAIRS;
      const pt = trailCurve.getPointAt(t);
      const tan = trailCurve.getTangentAt(t);
      side.crossVectors(tan, up).normalize();
      for (let s = 0; s < 2; s++) {
        const dir = s === 0 ? -1.85 : 1.85;
        const x = pt.x + side.x * dir, z = pt.z + side.z * dir;
        dummy.position.set(x, localHeightAt(x, z) + 0.55, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        postInst.setMatrixAt(i * 2 + s, dummy.matrix);
      }
    }
    postInst.instanceMatrix.needsUpdate = true;
    group.add(postInst);

    // 3. Dense South China Subtropical Forest Ecology (4 InstancedMeshes = 4 Draw Calls total!)
    const BROADLEAF_MAX = 1100;
    const PINE_MAX = 720;
    const BOULDER_MAX = 240;
    const SHRUB_MAX = 850;

    const bScale = config.id === "lianhuashan" ? 1.0 : 1.45;
    const broadleafGeo = new THREE.IcosahedronGeometry(4.4 * bScale, 0);
    broadleafGeo.scale(1.32, 0.76, 1.24);
    broadleafGeo.translate(0, 4.4 * bScale, 0);
    const broadleafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.02 });
    const broadleafInst = new THREE.InstancedMesh(broadleafGeo, broadleafMat, BROADLEAF_MAX);

    const pineGeo = new THREE.ConeGeometry(3.8 * bScale, 11.4 * bScale, 5);
    pineGeo.translate(0, 5.4 * bScale, 0);
    const pineMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.90, metalness: 0.02 });
    const pineInst = new THREE.InstancedMesh(pineGeo, pineMat, PINE_MAX);

    const shrubGeo = new THREE.OctahedronGeometry(2.6 * bScale, 0);
    shrubGeo.scale(1.35, 0.58, 1.30);
    shrubGeo.translate(0, 1.2 * bScale, 0);
    const shrubMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.01 });
    const shrubInst = new THREE.InstancedMesh(shrubGeo, shrubMat, SHRUB_MAX);

    const boulderGeo = new THREE.DodecahedronGeometry(2.2 * bScale, 0);
    boulderGeo.scale(1.35, 0.70, 1.08);
    const boulderMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.93 });
    const boulderInst = new THREE.InstancedMesh(boulderGeo, boulderMat, BOULDER_MAX);

    const broadleafPalette = [
      new THREE.Color(0x1f562b),
      new THREE.Color(0x2b6b34),
      new THREE.Color(0x36793b),
      new THREE.Color(0x235f34),
      new THREE.Color(0x427c38),
      new THREE.Color(0x52823a),
    ];
    const pinePalette = [
      new THREE.Color(0x184226),
      new THREE.Color(0x1f4f2c),
      new THREE.Color(0x265931),
      new THREE.Color(0x1b482b),
    ];
    const shrubPalette = [
      new THREE.Color(0x2f6830),
      new THREE.Color(0x3f7a36),
      new THREE.Color(0x4d843b),
      new THREE.Color(0x265828),
    ];

    let bCount = 0;
    let pCount = 0;
    let rCount = 0;
    let sCount = 0;
    const approxSlopeDeg = (lx: number, lz: number): number => {
      const eps = 3.0;
      const hx = (localHeightAt(lx + eps, lz) - localHeightAt(lx - eps, lz)) / (2 * eps);
      const hz = (localHeightAt(lx, lz + eps) - localHeightAt(lx, lz - eps)) / (2 * eps);
      return (Math.atan(Math.hypot(hx, hz)) * 180) / Math.PI;
    };

    const totalSamples = 2900;
    for (let i = 0; i < totalSamples; i++) {
      const r = Math.sqrt((i + 1) / totalSamples) * (half * 0.90);
      const ang = i * 2.3999632;
      const tx = Math.cos(ang) * r;
      const tz = Math.sin(ang) * r;
      const ty = localHeightAt(tx, tz);
      if (ty < 1.2) continue;
      if (Math.hypot(tx - sx, tz - sz) < 16) continue;
      const sDeg = approxSlopeDeg(tx, tz);
      const hNorm = ty / maxRel;

      if (sDeg > 28 && rCount < BOULDER_MAX) {
        dummy.position.set(tx, ty - 0.35, tz);
        dummy.rotation.set(ang * 0.3, ang, (i % 3) * 0.4);
        const sc = 0.65 + (i % 5) * 0.24;
        dummy.scale.set(sc, sc * 0.82, sc);
        dummy.updateMatrix();
        boulderInst.setMatrixAt(rCount++, dummy.matrix);
      } else if (hNorm > 0.44 && sDeg < 40 && pCount < PINE_MAX && (i % 3 !== 0)) {
        dummy.position.set(tx, ty - 0.6, tz);
        dummy.rotation.set(0, ang, 0);
        const sc = 0.78 + (i % 5) * 0.16;
        dummy.scale.set(sc, sc * (0.9 + (i % 3) * 0.14), sc);
        dummy.updateMatrix();
        pineInst.setColorAt(pCount, pinePalette[i % pinePalette.length]!);
        pineInst.setMatrixAt(pCount++, dummy.matrix);
      } else if (sDeg < 38 && bCount < BROADLEAF_MAX && (i % 5 !== 0)) {
        dummy.position.set(tx, ty - 0.5, tz);
        dummy.rotation.set(0, ang, 0);
        const sc = 0.85 + (i % 5) * 0.18;
        dummy.scale.set(sc, sc * (0.88 + (i % 3) * 0.12), sc);
        dummy.updateMatrix();
        broadleafInst.setColorAt(bCount, broadleafPalette[i % broadleafPalette.length]!);
        broadleafInst.setMatrixAt(bCount++, dummy.matrix);
      } else if (sDeg < 42 && sCount < SHRUB_MAX) {
        dummy.position.set(tx, ty - 0.25, tz);
        dummy.rotation.set(0, ang, 0);
        const sc = 0.85 + (i % 4) * 0.22;
        dummy.scale.set(sc, sc * 0.85, sc);
        dummy.updateMatrix();
        shrubInst.setColorAt(sCount, shrubPalette[i % shrubPalette.length]!);
        shrubInst.setMatrixAt(sCount++, dummy.matrix);
      }
    }
    broadleafInst.count = bCount;
    broadleafInst.instanceMatrix.needsUpdate = true;
    if (broadleafInst.instanceColor) broadleafInst.instanceColor.needsUpdate = true;
    pineInst.count = pCount;
    pineInst.instanceMatrix.needsUpdate = true;
    if (pineInst.instanceColor) pineInst.instanceColor.needsUpdate = true;
    shrubInst.count = sCount;
    shrubInst.instanceMatrix.needsUpdate = true;
    if (shrubInst.instanceColor) shrubInst.instanceColor.needsUpdate = true;
    boulderInst.count = rCount;
    boulderInst.instanceMatrix.needsUpdate = true;
    group.add(broadleafInst, pineInst, shrubInst, boulderInst);

    // 3b. Granite Trail Stone Steps along the ascent curve (1 InstancedMesh = 1 draw call)
    const STEP_COUNT = 220;
    const stepGeo = new THREE.BoxGeometry(2.6, 0.24, 0.82);
    const stepMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.86, metalness: 0.04 });
    const stepInst = new THREE.InstancedMesh(stepGeo, stepMat, STEP_COUNT);
    stepInst.receiveShadow = true;
    for (let i = 0; i < STEP_COUNT; i++) {
      const t = (i + 0.5) / STEP_COUNT;
      const pt = trailCurve.getPointAt(t);
      const tan = trailCurve.getTangentAt(t);
      dummy.position.set(pt.x, pt.y - 0.1, pt.z);
      dummy.rotation.set(0, Math.atan2(tan.x, tan.z), 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stepInst.setMatrixAt(i, dummy.matrix);
    }
    stepInst.instanceMatrix.needsUpdate = true;
    group.add(stepInst);

    // 3c. Mid-Mountain Lingnan Rest Pavilion (半山观景亭) beside t = 0.55
    const midPt = trailCurve.getPointAt(0.55);
    const midTan = trailCurve.getTangentAt(0.55);
    const midRightX = -midTan.z;
    const midRightZ = midTan.x;
    const midR = Math.hypot(midRightX, midRightZ) || 1;
    const pavX = midPt.x + (midRightX / midR) * 7.2;
    const pavZ = midPt.z + (midRightZ / midR) * 7.2;
    const pavY = localHeightAt(pavX, pavZ);
    const pavilion = new THREE.Group();
    pavilion.position.set(pavX, pavY, pavZ);
    const pavBase = new THREE.Mesh(
      new THREE.CylinderGeometry(3.8, 4.3, 1.4, 6),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.82 }),
    );
    pavBase.position.y = 0.2;
    const colMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.52 });
    const colGeo = new THREE.CylinderGeometry(0.16, 0.18, 3.2, 8);
    for (let c = 0; c < 6; c++) {
      const a = (c / 6) * Math.PI * 2;
      const col = new THREE.Mesh(colGeo, colMat);
      col.position.set(Math.cos(a) * 2.9, 2.3, Math.sin(a) * 2.9);
      pavilion.add(col);
    }
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x1e3a3a, roughness: 0.48, metalness: 0.14 });
    const lowerRoof = new THREE.Mesh(new THREE.ConeGeometry(4.7, 1.4, 6), roofMat);
    lowerRoof.position.y = 4.4;
    const upperRoof = new THREE.Mesh(new THREE.ConeGeometry(3.1, 1.3, 6), roofMat);
    upperRoof.position.y = 5.45;
    const finial = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.7, roughness: 0.28 }),
    );
    finial.position.y = 6.2;
    pavilion.add(pavBase, lowerRoof, upperRoof, finial);
    group.add(pavilion);

    // 3d. Mountain Stream & Waterfall Cascade beside t = 0.36..0.22
    const wfTop = trailCurve.getPointAt(0.38);
    const wfBot = trailCurve.getPointAt(0.24);
    const wfOffX = -(wfTop.z - wfBot.z);
    const wfOffZ = wfTop.x - wfBot.x;
    const wfOffLen = Math.hypot(wfOffX, wfOffZ) || 1;
    const sideShift = 11.5;
    const streamPts: THREE.Vector3[] = [];
    for (let s = 0; s <= 12; s++) {
      const u = s / 12;
      const lx = THREE.MathUtils.lerp(wfTop.x, wfBot.x, u) + (wfOffX / wfOffLen) * sideShift + Math.sin(u * Math.PI * 2) * 2.4;
      const lz = THREE.MathUtils.lerp(wfTop.z, wfBot.z, u) + (wfOffZ / wfOffLen) * sideShift + Math.cos(u * Math.PI * 2) * 1.8;
      streamPts.push(new THREE.Vector3(lx, localHeightAt(lx, lz) + 0.16, lz));
    }
    const streamCurve = new THREE.CatmullRomCurve3(streamPts);
    const streamMesh = new THREE.Mesh(
      new THREE.TubeGeometry(streamCurve, 36, 1.15, 6, false),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0c4a6e,
        emissiveIntensity: 0.25,
        roughness: 0.18,
        metalness: 0.15,
        transparent: true,
        opacity: 0.82,
      }),
    );
    streamMesh.scale.set(1, 0.35, 1);
    group.add(streamMesh);

    const FOAM_COUNT = 28;
    const foamGeo = new THREE.DodecahedronGeometry(0.45, 0);
    const foamMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0xbae6fd,
      emissiveIntensity: 0.35,
      roughness: 0.65,
      transparent: true,
      opacity: 0.78,
    });
    const foamInst = new THREE.InstancedMesh(foamGeo, foamMat, FOAM_COUNT);
    waterfallDrops.length = 0;
    for (let f = 0; f < FOAM_COUNT; f++) {
      const u = (f % 10) / 10;
      const sp = streamCurve.getPointAt(u);
      waterfallDrops.push({
        baseX: sp.x + ((f * 37) % 10 - 5) * 0.28,
        baseY: sp.y + 0.25,
        baseZ: sp.z + ((f * 53) % 10 - 5) * 0.28,
        dropH: 1.4 + (f % 4) * 0.35,
        phase: (f / FOAM_COUNT) * Math.PI * 2,
        speed: 1.8 + (f % 3) * 0.45,
      });
    }
    waterfallFoamMesh = foamInst;
    group.add(foamInst);

    // 4. Authentic Summit Landmark Plaza draped right onto the real SRTM peak
    const plazaGroup = new THREE.Group();
    plazaGroup.position.set(sx, summitY, sz);
    const plazaDeck = new THREE.Mesh(
      new THREE.CylinderGeometry(12.5, 14.0, 1.2, 24),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.78 }),
    );
    plazaDeck.position.y = 0.2;
    const plazaRail = new THREE.Mesh(
      new THREE.TorusGeometry(12.0, 0.1, 8, 32),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.5, roughness: 0.4 }),
    );
    plazaRail.rotation.x = Math.PI / 2;
    plazaRail.position.y = 1.6;
    plazaGroup.add(plazaDeck, plazaRail);

    if (config.id === "lianhuashan") {
      const plinth = new THREE.Mesh(
        new THREE.BoxGeometry(4.2, 2.2, 2.6),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.72 }),
      );
      plinth.position.set(0, 1.8, -5.8);
      const bronzeMon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.65, 0.85, 4.4, 10),
        new THREE.MeshStandardMaterial({ color: 0x5c4a32, metalness: 0.75, roughness: 0.35 }),
      );
      bronzeMon.position.set(0, 5.0, -5.8);
      plazaGroup.add(plinth, bronzeMon);
    } else {
      const boulder = new THREE.Mesh(
        new THREE.DodecahedronGeometry(2.4, 1),
        new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 }),
      );
      boulder.scale.set(1.2, 1.4, 0.8);
      boulder.position.set(-6.5, 2.5, -5.5);
      const pavRoof = new THREE.Mesh(
        new THREE.ConeGeometry(3.8, 2.0, 6),
        new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.5 }),
      );
      pavRoof.position.set(6.2, 4.6, -4.8);
      plazaGroup.add(boulder, pavRoof);
    }
    group.add(plazaGroup);
    ready = true;
  };

  void loadShenzhenSrtmDem().then((dem) => {
    if (dem) buildFromDem(dem);
  });

  const slopeDegAtLocal = (lx: number, lz: number): number => {
    if (!ready) return 12;
    const eps = 2.0;
    const hx = (liveHeightAtLocal(lx + eps, lz) - liveHeightAtLocal(lx - eps, lz)) / (2 * eps);
    const hz = (liveHeightAtLocal(lx, lz + eps) - liveHeightAtLocal(lx, lz - eps)) / (2 * eps);
    return (Math.atan(Math.hypot(hx, hz)) * 180) / Math.PI;
  };

  return {
    group,
    get trailCurve() {
      return trailCurve;
    },
    get summitLocalPos() {
      return summitLocalPos;
    },
    get realPeakElevationM() {
      return realPeakElevationM;
    },
    get terrainGeometry() { return terrainGeometry; },
    get ready() {
      return ready;
    },
    heightAtLocal: (lx, lz) => liveHeightAtLocal(lx, lz),
    slopeDegAtLocal,
    updateLoaded: () => ready,
    update: (_dt, elapsed, _hikeT, _hikingActive) => {
      if (waterfallFoamMesh && waterfallDrops.length > 0) {
        for (let i = 0; i < waterfallDrops.length; i++) {
          const d = waterfallDrops[i]!;
          const cyc = ((elapsed * d.speed + d.phase) % 1 + 1) % 1;
          foamDummy.position.set(d.baseX, d.baseY + (1 - cyc) * d.dropH * 0.45, d.baseZ);
          const sc = 0.55 + Math.sin(cyc * Math.PI) * 0.75;
          foamDummy.scale.set(sc, sc * 0.65, sc);
          foamDummy.rotation.set(0, elapsed + d.phase, 0);
          foamDummy.updateMatrix();
          waterfallFoamMesh.setMatrixAt(i, foamDummy.matrix);
        }
        waterfallFoamMesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
