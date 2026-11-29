/**
 * Real NASA SRTM 1-Arc-Second (30m) Multi-Peak Mountain Terrain & Climbing VFX Builder (`#world2`):
 *
 * Samples the real `terrain/dem/sz.srtm1.dem.gz` NASA elevation dataset on disk to render
 * authentic multi-peak, multi-ridge 3D mountains with:
 *   - Textured Lingnan granite & alpine-moss PBR terrain
 *   - GPU-instanced stepped granite staircase + cliffside timber/stone handrails + trailhead archway
 *   - Instanced HD subtropical Banyan mountain forests (`gba-banyan.glb`)
 *   - Architectural summit viewing terrace (24-post balustrade, 6-pillar Lingnan pavilion / bronze monument)
 *   - Animated volumetric drifting Cloud Sea (流动云海), golden Sunrise God-Rays (丁达尔圣光),
 *     mountain breeze leaf/mist particles, and summit arrival halo!
 */
import * as THREE from "three";
import { createGLTFLoader } from "../gameplay/modelLoader";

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
    const val = dem.view.getInt16(off, false); // big-endian signed int16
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

function makeMountainDetailTexture(): THREE.CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#d8dcd4";
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1600; i++) {
      const x = (i * 53 + Math.floor(i / 7) * 19) % 256;
      const y = (i * 97 + Math.floor(i / 5) * 13) % 256;
      const shade = i % 3 === 0 ? "rgba(80, 95, 76, 0.22)" : i % 2 === 0 ? "rgba(255, 255, 245, 0.16)" : "rgba(55, 62, 52, 0.18)";
      ctx.fillStyle = shade;
      ctx.fillRect(x, y, 2 + (i % 5), 2 + ((i * 3) % 4));
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(34, 34);
  return tex;
}

function makeCloudPuffTexture(): THREE.CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);
    const puffs: [number, number, number, number][] = [
      [128, 128, 118, 0.72],
      [90, 118, 76, 0.48],
      [166, 122, 74, 0.46],
      [128, 96, 70, 0.42],
      [128, 154, 68, 0.36],
    ];
    for (const [cx, cy, r, a] of puffs) {
      const g = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
      g.addColorStop(0, `rgba(255, 248, 234, ${a})`);
      g.addColorStop(0.55, `rgba(254, 235, 200, ${a * 0.55})`);
      g.addColorStop(1, "rgba(254, 235, 200, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePlaqueTexture(title: string, subtitle: string, bg: string, accent: string): THREE.CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 160);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 496, 144);
    ctx.fillStyle = accent;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 46px system-ui, sans-serif";
    ctx.fillText(title, 256, 62);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "600 24px system-ui, sans-serif";
    ctx.fillText(subtitle, 256, 114);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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
  /** Full visual span in metres (config.spanM) — the collider blend
   *  (`mountainGroundBlend.ts`) needs it for its span AABB checks. */
  spanM: number;
  ready: boolean;
  /** Visual SRTM terrain height (metres, local space) at a local (x, z).
   *  Before the async DEM finishes, falls back to the smooth trail ramp so
   *  gameplay can already place trail markers / estimate altitude.
   *  NOTE: this is the VISUAL mountain height field (heightScale applied).
   *  The walkable collider now follows it inside each mountain span
   *  (`mountainGroundBlend.ts`, applied in `streetRelief.rebuild`), so
   *  hero and visual agree on- and off-trail; the raw street-relief
   *  field still differs — see hikingTrail.ts for the measured numbers. */
  heightAtLocal: (lx: number, lz: number) => number;
  /** Length of the draped trail curve in metres. */
  trailLengthM: number;
  /** Drive the golden summit arrival halo from free-roam hiking (not only
   *  from the scripted `hiking` ride). Call with true on summit check-in. */
  setSummitCelebration: (active: boolean) => void;
  updateLoaded: () => boolean;
  update: (dt: number, elapsed: number, hikeT: number, isHiking: boolean) => void;
}

const METERS_PER_DEG_LAT = 110_750;

export function createRealSrtmMountain(config: RealSrtmMountainConfig): RealSrtmMountainResult {
  const group = new THREE.Group();
  group.name = `real-srtm-mountain:${config.id}`;

  const metersPerDegLon = METERS_PER_DEG_LAT * Math.cos((config.centerLat * Math.PI) / 180);
  let ready = false;
  let realPeakElevationM = config.id === "lianhuashan" ? 106 : 944;
  // Free-roam summit celebration flag (drives the arrival halo outside the
  // scripted `hiking` ride). Set via setSummitCelebration().
  let summitCelebration = false;

  // Fallback smooth trail until async SRTM DEM finishes decompressing (~150ms)
  const fallbackPts = config.trailWaypointsXZ.map(([x, z], idx) => {
    const t = idx / Math.max(1, config.trailWaypointsXZ.length - 1);
    const maxH = config.id === "lianhuashan" ? 42 : 120;
    return new THREE.Vector3(x, 0.8 + t * maxH, z);
  });
  let trailCurve = new THREE.CatmullRomCurve3(fallbackPts);
  let summitLocalPos = fallbackPts[fallbackPts.length - 1]!.clone();

  // Visual-height sampler. Before the DEM loads this is the smooth ramp
  // along the trailhead -> summit line (same profile as the fallback trail);
  // buildFromDem() replaces it with the real SRTM sampler.
  const fallbackMaxH = config.id === "lianhuashan" ? 42 : 120;
  const trailheadLocal = config.trailWaypointsXZ[0]!;
  const summitLocal = config.trailWaypointsXZ[config.trailWaypointsXZ.length - 1]!;
  let heightAtLocalFn = (lx: number, lz: number): number => {
    const dx = summitLocal[0] - trailheadLocal[0];
    const dz = summitLocal[1] - trailheadLocal[1];
    const lenSq = dx * dx + dz * dz;
    const t = lenSq > 0
      ? THREE.MathUtils.clamp(((lx - trailheadLocal[0]) * dx + (lz - trailheadLocal[1]) * dz) / lenSq, 0, 1)
      : 0;
    return 0.8 + t * fallbackMaxH;
  };

  // Animated VFX handles populated once SRTM DEM builds
  const cloudPuffs: Array<{ mesh: THREE.Mesh; baseAngle: number; radius: number; baseY: number; speed: number; bobPhase: number; scale: number }> = [];
  let godRaysGroup: THREE.Group | null = null;
  const godRayMats: THREE.MeshBasicMaterial[] = [];
  let sunriseHaloMat: THREE.MeshBasicMaterial | null = null;
  let summitPulseMesh: THREE.Mesh | null = null;
  let summitPulseMat: THREE.MeshBasicMaterial | null = null;
  let breezeInst: THREE.InstancedMesh | null = null;
  const breezeSeeds: Array<{ t: number; ox: number; oy: number; oz: number; speed: number; spin: number; scale: number }> = [];
  const breezeDummy = new THREE.Object3D();

  const buildFromDem = (dem: LoadedSrtmDem) => {
    const { spanM, segments, heightScale } = config;
    const half = spanM * 0.5;

    // 1. Sample base datum at the foothill perimeter so mountain sits flush on street ground (y = 0)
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

    const localHeightAt = (lx: number, lz: number): number => {
      const u = THREE.MathUtils.clamp((lx + half) / spanM, 0, 1);
      const v = THREE.MathUtils.clamp((lz + half) / spanM, 0, 1);
      const lat = config.centerLat - lz / METERS_PER_DEG_LAT;
      const lon = config.centerLon + lx / metersPerDegLon;
      const h = sampleSrtmMeters(dem, lat, lon);
      const edgeDist = Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2;
      const skirt = edgeDist > 0.84 ? Math.max(0, 1 - (edgeDist - 0.84) / 0.16) : 1;
      return Math.max(0, (h - minElev) * heightScale * skirt);
    };
    // Publish the real SRTM visual-height sampler for trail gameplay.
    heightAtLocalFn = localHeightAt;

    // 2. Build high-res textured + slope-aware vertex-colored SRTM multi-peak terrain
    const geo = new THREE.PlaneGeometry(spanM, spanM, segments, segments);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.getAttribute("position");
    const colors = new Float32Array(pos.count * 3);
    const maxRel = Math.max(12, (maxElev - minElev) * heightScale);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, localHeightAt(x, z));
    }
    geo.computeVertexNormals();
    const norm = geo.getAttribute("normal");
    const col = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const ny = norm.getY(i);
      const hNorm = Math.min(1, y / maxRel);
      if (ny < 0.82 && hNorm > 0.18) {
        // Exposed Lingnan granite cliff face
        col.setRGB(0.46 + hNorm * 0.14, 0.47 + hNorm * 0.12, 0.44 + hNorm * 0.10);
      } else if (hNorm < 0.25) {
        // Deep emerald subtropical valley woodland
        col.setRGB(0.13, 0.34 + hNorm * 0.22, 0.15);
      } else if (hNorm < 0.72) {
        // Sunlit mountain ridge forest
        col.setRGB(0.19 + hNorm * 0.14, 0.44 + hNorm * 0.12, 0.18 + hNorm * 0.06);
      } else {
        // Sun-kissed alpine summit meadow & granite scrub
        col.setRGB(0.36 + hNorm * 0.16, 0.52 + hNorm * 0.10, 0.26 + hNorm * 0.08);
      }
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const detailTex = makeMountainDetailTexture();
    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: detailTex,
      roughness: 0.9,
      metalness: 0.03,
    });
    const terrainMesh = new THREE.Mesh(geo, terrainMat);
    terrainMesh.receiveShadow = true;
    group.add(terrainMesh);

    // 3. Drape 220 lush subtropical Banyan trees on real SRTM slopes (`gba-banyan.glb` instanced)
    const TREE_COUNT = 220;
    const dummy = new THREE.Object3D();
    const treeMatrices: THREE.Matrix4[] = [];
    const lastWp = config.trailWaypointsXZ[config.trailWaypointsXZ.length - 1]!;
    for (let i = 0; i < TREE_COUNT * 2 && treeMatrices.length < TREE_COUNT; i++) {
      const r = Math.sqrt((i + 1) / (TREE_COUNT * 2)) * (half * 0.82);
      const ang = i * 2.3999632;
      const tx = Math.cos(ang) * r;
      const tz = Math.sin(ang) * r;
      const ty = localHeightAt(tx, tz);
      if (ty < 2.0) continue;
      if (Math.hypot(tx - lastWp[0], tz - lastWp[1]) < 20) continue;
      dummy.position.set(tx, ty - 0.6, tz);
      dummy.rotation.set(0, ang, 0);
      const baseSc = config.id === "lianhuashan" ? 1.15 : 1.75;
      const sc = baseSc * (0.76 + (i % 5) * 0.14);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      treeMatrices.push(dummy.matrix.clone());
    }
    const loader = createGLTFLoader();
    void loader.loadAsync("./models/world/vegetation/gba-banyan.glb").then((gltf) => {
      gltf.scene.updateMatrixWorld(true);
      const tmp = new THREE.Matrix4();
      gltf.scene.traverse((node) => {
        if (!(node instanceof THREE.Mesh) || !node.geometry) return;
        const inst = new THREE.InstancedMesh(node.geometry.clone(), node.material, treeMatrices.length);
        inst.castShadow = false;
        inst.receiveShadow = false;
        for (let k = 0; k < treeMatrices.length; k++) {
          tmp.multiplyMatrices(treeMatrices[k]!, node.matrixWorld);
          inst.setMatrixAt(k, tmp);
        }
        inst.instanceMatrix.needsUpdate = true;
        group.add(inst);
      });
    }).catch(() => {});

    // 4. Drape real multi-ridge hiking trail + GPU-Instanced Granite Stone Steps & Cliffside Handrails!
    const drapedPts: THREE.Vector3[] = [];
    for (let i = 0; i < config.trailWaypointsXZ.length - 1; i++) {
      const [ax, az] = config.trailWaypointsXZ[i]!;
      const [bx, bz] = config.trailWaypointsXZ[i + 1]!;
      const steps = 8;
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const wx = ax + (bx - ax) * t;
        const wz = az + (bz - az) * t;
        drapedPts.push(new THREE.Vector3(wx, localHeightAt(wx, wz) + 0.25, wz));
      }
    }
    const [sx, sz] = lastWp;
    const summitY = localHeightAt(sx, sz);
    summitLocalPos = new THREE.Vector3(sx, summitY + 0.55, sz);
    drapedPts.push(summitLocalPos.clone());
    trailCurve = new THREE.CatmullRomCurve3(drapedPts);

    // 240 individual granite stair treads hugging the mountain slope (ZERO sewer-pipe tube!)
    const STEP_COUNT = 240;
    const stepGeo = new THREE.BoxGeometry(2.8, 0.28, 1.05);
    const stepMat = new THREE.MeshStandardMaterial({ color: 0xcbd0cc, roughness: 0.86, metalness: 0.04 });
    const stepInst = new THREE.InstancedMesh(stepGeo, stepMat, STEP_COUNT);
    stepInst.castShadow = false;
    stepInst.receiveShadow = true;

    // 130 timber/granite safety railing posts along both sides of the hiking stairs
    const POST_COUNT = 130;
    const postGeo = new THREE.CylinderGeometry(0.065, 0.08, 1.12, 8);
    postGeo.translate(0, 0.56, 0);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x7c4a24, roughness: 0.78 });
    const postInst = new THREE.InstancedMesh(postGeo, postMat, POST_COUNT);
    postInst.castShadow = false;
    postInst.receiveShadow = false;

    let postIdx = 0;
    for (let i = 0; i < STEP_COUNT; i++) {
      const t = i / (STEP_COUNT - 1);
      const p = trailCurve.getPointAt(t);
      const tan = trailCurve.getTangentAt(Math.min(0.995, t));
      const yaw = Math.atan2(tan.x, tan.z);
      dummy.position.set(p.x, p.y - 0.14, p.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stepInst.setMatrixAt(i, dummy.matrix);

      if (i % 4 === 0 && postIdx + 1 < POST_COUNT && t < 0.96) {
        const nx = Math.cos(yaw);
        const nz = -Math.sin(yaw);
        for (const side of [-1.45, 1.45]) {
          dummy.position.set(p.x + nx * side, p.y - 0.12, p.z + nz * side);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          postInst.setMatrixAt(postIdx++, dummy.matrix);
        }
      }
    }
    stepInst.instanceMatrix.needsUpdate = true;
    postInst.count = postIdx;
    postInst.instanceMatrix.needsUpdate = true;
    group.add(stepInst, postInst);

    // Trailhead Stone Archway (登山步道牌坊) at t = 0.015
    const archPt = trailCurve.getPointAt(0.015);
    const archTan = trailCurve.getTangentAt(0.015);
    const archYaw = Math.atan2(archTan.x, archTan.z);
    const archGroup = new THREE.Group();
    archGroup.position.set(archPt.x, archPt.y - 0.1, archPt.z);
    archGroup.rotation.y = archYaw;
    const archStoneMat = new THREE.MeshStandardMaterial({ color: 0xb8b4ac, roughness: 0.82 });
    const archRoofMat = new THREE.MeshStandardMaterial({ color: 0x1e463a, roughness: 0.55 });
    for (const side of [-2.1, 2.1]) {
      const colMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 4.2, 10), archStoneMat);
      colMesh.position.set(side, 2.1, 0);
      archGroup.add(colMesh);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.55, 0.5), archStoneMat);
    lintel.position.set(0, 4.1, 0);
    const archEave = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.35, 1.45), archRoofMat);
    archEave.position.set(0, 4.55, 0);
    const archSignTex = makePlaqueTexture(
      config.id === "lianhuashan" ? "莲花山登山步道" : "梧桐山 · 鹏城第一峰",
      config.id === "lianhuashan" ? "LIANHUASHAN TRAIL · 106M" : "WUTONG MOUNTAIN · 943.7M",
      "#1c1917",
      "#f59e0b",
    );
    const archSign = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8, 1.05),
      new THREE.MeshBasicMaterial({ map: archSignTex, side: THREE.DoubleSide }),
    );
    archSign.position.set(0, 3.65, 0.28);
    archGroup.add(lintel, archEave, archSign);
    group.add(archGroup);

    // 5. Architectural Summit Viewing Terrace (24 stone balusters + landmarks!)
    const plazaGroup = new THREE.Group();
    plazaGroup.position.set(sx, summitY, sz);
    const graniteMat = new THREE.MeshStandardMaterial({ color: 0xd9dde2, roughness: 0.74, metalness: 0.06 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.45, roughness: 0.38 });
    const plazaDeck = new THREE.Mesh(new THREE.CylinderGeometry(13.2, 15.2, 1.4, 32), graniteMat);
    plazaDeck.position.y = 0.2;
    const plazaStep = new THREE.Mesh(new THREE.CylinderGeometry(12.2, 12.6, 0.35, 32), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.68 }));
    plazaStep.position.y = 0.95;
    const plazaRail = new THREE.Mesh(new THREE.TorusGeometry(12.2, 0.11, 8, 40), railMat);
    plazaRail.rotation.x = Math.PI / 2;
    plazaRail.position.y = 2.05;
    plazaGroup.add(plazaDeck, plazaStep, plazaRail);

    // 24 stone balustrade posts supporting the summit handrail (never floating!)
    const balusterGeo = new THREE.CylinderGeometry(0.09, 0.11, 1.15, 8);
    const balusterInst = new THREE.InstancedMesh(balusterGeo, graniteMat, 24);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * 12.2, 1.48, Math.sin(a) * 12.2);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      balusterInst.setMatrixAt(i, dummy.matrix);
    }
    balusterInst.instanceMatrix.needsUpdate = true;
    plazaGroup.add(balusterInst);

    if (config.id === "lianhuashan") {
      // 莲花山山顶广场：三层花岗岩基座 + 镀青铜纪念碑 + 广场铭牌
      const base1 = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.6, 3.6), graniteMat);
      base1.position.set(0, 1.35, -6.2);
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.2, 2.4), new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.65 }));
      plinth.position.set(0, 2.65, -6.2);
      const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x6b5335, metalness: 0.78, roughness: 0.28 });
      const statueBody = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.72, 3.2, 14), bronzeMat);
      statueBody.position.set(0, 5.2, -6.2);
      const statueHead = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), bronzeMat);
      statueHead.position.set(0, 7.05, -6.2);
      const plaqueTex = makePlaqueTexture("莲花山顶广场", "海拔 106m · 俯瞰福田 CBD 中轴线", "#292524", "#fbbf24");
      const plaque = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.95), new THREE.MeshBasicMaterial({ map: plaqueTex }));
      plaque.position.set(0, 2.7, -4.96);
      plazaGroup.add(base1, plinth, statueBody, statueHead, plaque);
    } else {
      // 梧桐山大梧桐主峰：「鹏城第一峰」题字巨石 + 完整六柱岭南双檐观景亭
      const boulder = new THREE.Mesh(
        new THREE.DodecahedronGeometry(2.6, 1),
        new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.88 }),
      );
      boulder.scale.set(1.25, 1.45, 0.85);
      boulder.position.set(-6.4, 2.8, -5.6);
      const stoneSignTex = makePlaqueTexture("鹏城第一峰", "大梧桐主峰 · 海拔 943.7 米", "#334155", "#ef4444");
      const stoneSign = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.95), new THREE.MeshBasicMaterial({ map: stoneSignTex }));
      stoneSign.position.set(-6.4, 3.1, -3.55);
      plazaGroup.add(boulder, stoneSign);

      // Complete 6-pillar Lingnan double-eave viewing pavilion (ZERO floating cone!)
      const pav = new THREE.Group();
      pav.position.set(6.2, 1.1, -5.0);
      const pavBase = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.7, 0.45, 6), graniteMat);
      pavBase.position.y = 0.22;
      const pilMat = new THREE.MeshStandardMaterial({ color: 0x881337, roughness: 0.45, metalness: 0.12 });
      const roofMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.48, metalness: 0.15 });
      const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.82, roughness: 0.22 });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 3.2, 10), pilMat);
        pil.position.set(Math.cos(a) * 2.55, 1.9, Math.sin(a) * 2.55);
        pav.add(pil);
      }
      const lowerRoof = new THREE.Mesh(new THREE.ConeGeometry(4.1, 1.5, 6), roofMat);
      lowerRoof.position.y = 4.15;
      const upperRoof = new THREE.Mesh(new THREE.ConeGeometry(2.55, 1.35, 6), roofMat);
      upperRoof.position.y = 5.35;
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), goldMat);
      finial.position.y = 6.12;
      pav.add(pavBase, lowerRoof, upperRoof, finial);
      plazaGroup.add(pav);
    }

    // Summit Arrival Golden Halo Ring (pulses gently when player reaches the peak)
    summitPulseMat = new THREE.MeshBasicMaterial({
      color: 0xfde68a,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    summitPulseMesh = new THREE.Mesh(new THREE.RingGeometry(11.5, 16.5, 48), summitPulseMat);
    summitPulseMesh.rotation.x = -Math.PI / 2;
    summitPulseMesh.position.y = 1.18;
    plazaGroup.add(summitPulseMesh);
    group.add(plazaGroup);

    // 6. AAA Volumetric Drifting Cloud Sea (流动云海 — 36 feathered radial cloud billows!)
    const cloudTex = makeCloudPuffTexture();
    const cloudGeo = new THREE.PlaneGeometry(1, 1);
    const cloudCount = 36;
    const cloudBaseR = config.id === "lianhuashan" ? 65 : 110;
    for (let i = 0; i < cloudCount; i++) {
      const layer = i % 2;
      const ang = (i / cloudCount) * Math.PI * 2 + layer * 0.18;
      const rad = cloudBaseR + (i % 5) * (config.id === "lianhuashan" ? 26 : 52);
      const yOff = summitY * (layer === 0 ? 0.56 : 0.74) + ((i % 3) - 1) * 3.5;
      const sc = (config.id === "lianhuashan" ? 48 : 88) + (i % 4) * 18;
      const mat = new THREE.MeshBasicMaterial({
        map: cloudTex,
        color: layer === 0 ? 0xfff7ed : 0xfde68a,
        transparent: true,
        opacity: layer === 0 ? 0.34 : 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const puff = new THREE.Mesh(cloudGeo, mat);
      puff.rotation.x = -Math.PI / 2;
      puff.position.set(sx + Math.cos(ang) * rad, Math.max(4, yOff), sz + Math.sin(ang) * rad);
      puff.scale.set(sc, sc, 1);
      group.add(puff);
      cloudPuffs.push({
        mesh: puff,
        baseAngle: ang,
        radius: rad,
        baseY: Math.max(4, yOff),
        speed: (layer === 0 ? 0.018 : -0.014) * (0.8 + (i % 3) * 0.2),
        bobPhase: i * 0.7,
        scale: sc,
      });
    }

    // 7. Golden Sunrise Orb + Volumetric God-Rays (日出丁达尔圣光) over the Summit!
    godRaysGroup = new THREE.Group();
    const sunDist = config.id === "lianhuashan" ? 260 : 420;
    godRaysGroup.position.set(sx, summitY + 26, sz - sunDist);
    const sunCore = new THREE.Mesh(
      new THREE.SphereGeometry(14, 20, 16),
      new THREE.MeshBasicMaterial({ color: 0xfffbeb }),
    );
    sunriseHaloMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const sunHalo = new THREE.Mesh(new THREE.SphereGeometry(28, 18, 14), sunriseHaloMat);
    godRaysGroup.add(sunCore, sunHalo);

    // 6 translucent golden sunbeam shafts fanning over the ridge
    const rayGeo = new THREE.ConeGeometry(28, sunDist * 0.92, 12, 1, true);
    rayGeo.translate(0, -sunDist * 0.46, 0);
    for (let i = 0; i < 6; i++) {
      const rayMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xfde68a : 0xfdba74,
        transparent: true,
        opacity: 0.08,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      godRayMats.push(rayMat);
      const ray = new THREE.Mesh(rayGeo, rayMat);
      ray.rotation.x = Math.PI * 0.48 + (i - 2.5) * 0.04;
      ray.rotation.z = (i - 2.5) * 0.16;
      godRaysGroup.add(ray);
    }
    group.add(godRaysGroup);

    // 8. Mountain Breeze Sunlit Mist & Leaf Motes (90 GPU-Instanced Particles drifting along the trail!)
    const BREEZE_COUNT = 90;
    const breezeGeo = new THREE.PlaneGeometry(0.32, 0.18);
    const breezeMat = new THREE.MeshBasicMaterial({
      color: 0xfef3c7,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    breezeInst = new THREE.InstancedMesh(breezeGeo, breezeMat, BREEZE_COUNT);
    breezeInst.frustumCulled = false;
    for (let i = 0; i < BREEZE_COUNT; i++) {
      breezeSeeds.push({
        t: i / BREEZE_COUNT,
        ox: ((i * 37) % 19) - 9.5,
        oy: 0.8 + ((i * 23) % 7) * 0.75,
        oz: ((i * 53) % 19) - 9.5,
        speed: 0.008 + (i % 5) * 0.004,
        spin: 0.8 + (i % 4) * 0.5,
        scale: 0.7 + (i % 4) * 0.35,
      });
    }
    group.add(breezeInst);

    ready = true;
  };

  void loadShenzhenSrtmDem().then((dem) => {
    if (dem) buildFromDem(dem);
  });

  return {
    group,
    spanM: config.spanM,
    get trailCurve() {
      return trailCurve;
    },
    get summitLocalPos() {
      return summitLocalPos;
    },
    get realPeakElevationM() {
      return realPeakElevationM;
    },
    heightAtLocal(lx: number, lz: number) {
      return heightAtLocalFn(lx, lz);
    },
    get trailLengthM() {
      return trailCurve.getLength();
    },
    setSummitCelebration(active: boolean) {
      summitCelebration = active;
    },
    get ready() {
      return ready;
    },
    updateLoaded: () => ready,
    update(_dt: number, elapsed: number, hikeT: number, isHiking: boolean) {
      if (!ready) return;
      // 1. Drift & breathe the multi-layered volumetric cloud sea
      const sx = summitLocalPos.x;
      const sz = summitLocalPos.z;
      for (let i = 0; i < cloudPuffs.length; i++) {
        const c = cloudPuffs[i]!;
        const ang = c.baseAngle + elapsed * c.speed;
        c.mesh.position.set(
          sx + Math.cos(ang) * c.radius,
          c.baseY + Math.sin(elapsed * 0.55 + c.bobPhase) * 1.8,
          sz + Math.sin(ang) * c.radius,
        );
        c.mesh.rotation.z = elapsed * c.speed * 1.4;
      }

      // 2. Intensify golden sunrise God-Rays as the player climbs toward the summit
      if (godRaysGroup) {
        const intensityBoost = isHiking ? 0.55 + THREE.MathUtils.smoothstep(hikeT, 0.25, 1.0) * 0.95 : 0.45;
        for (let i = 0; i < godRayMats.length; i++) {
          const pulse = 0.75 + 0.25 * Math.sin(elapsed * 0.9 + i * 1.1);
          godRayMats[i]!.opacity = 0.075 * intensityBoost * pulse;
        }
        if (sunriseHaloMat) {
          sunriseHaloMat.opacity = (0.26 + 0.14 * Math.sin(elapsed * 1.1)) * intensityBoost;
        }
      }

      // 3. Animate golden summit arrival aura ring (scripted ride OR
      // free-roam summit celebration set via setSummitCelebration()).
      if (summitPulseMesh && summitPulseMat) {
        if ((isHiking && hikeT >= 0.96) || summitCelebration) {
          const p = (elapsed * 0.65) % 1;
          summitPulseMesh.scale.setScalar(0.88 + p * 0.42);
          summitPulseMat.opacity = (1 - p) * 0.55;
        } else {
          summitPulseMat.opacity = 0;
        }
      }

      // 4. Drift golden mist & leaf motes along the mountain trail in the breeze
      if (breezeInst) {
        for (let i = 0; i < breezeSeeds.length; i++) {
          const s = breezeSeeds[i]!;
          const pt = trailCurve.getPointAt((s.t + elapsed * s.speed) % 1);
          const swayX = Math.sin(elapsed * 1.2 + i) * 1.4;
          const swayY = Math.cos(elapsed * 0.9 + i * 0.7) * 0.65;
          breezeDummy.position.set(pt.x + s.ox + swayX, pt.y + s.oy + swayY, pt.z + s.oz);
          breezeDummy.rotation.set(elapsed * s.spin, elapsed * s.spin * 0.7, elapsed * 0.5);
          breezeDummy.scale.setScalar(s.scale);
          breezeDummy.updateMatrix();
          breezeInst.setMatrixAt(i, breezeDummy.matrix);
        }
        breezeInst.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
