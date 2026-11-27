/**
 * Real NASA SRTM 1-Arc-Second (30m) Multi-Peak Mountain Terrain Builder (`#world2`):
 *
 * Samples the real `terrain/dem/sz.srtm1.dem.gz` NASA elevation dataset on disk to render
 * authentic multi-peak, multi-ridge 3D mountains with draped granite hiking trails,
 * instanced subtropical mountain forests, and summit landmarks for:
 *   1. 莲花山公园 (Lianhua Mountain, 22.5535°N, 114.0585°E — 106m multi-hill park & summit plaza)
 *   2. 梧桐山 (Wutong Mountain, 22.5762°N, 114.2138°E — 943.7m multi-peak Shenzhen range)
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
  updateLoaded: () => boolean;
}

const METERS_PER_DEG_LAT = 110_750;

export function createRealSrtmMountain(config: RealSrtmMountainConfig): RealSrtmMountainResult {
  const group = new THREE.Group();
  group.name = `real-srtm-mountain:${config.id}`;

  const metersPerDegLon = METERS_PER_DEG_LAT * Math.cos((config.centerLat * Math.PI) / 180);
  let ready = false;
  let realPeakElevationM = config.id === "lianhuashan" ? 106 : 944;

  // Fallback smooth trail until async SRTM DEM finishes decompressing (~150ms)
  const fallbackPts = config.trailWaypointsXZ.map(([x, z], idx) => {
    const t = idx / Math.max(1, config.trailWaypointsXZ.length - 1);
    const maxH = config.id === "lianhuashan" ? 42 : 120;
    return new THREE.Vector3(x, 0.8 + t * maxH, z);
  });
  let trailCurve = new THREE.CatmullRomCurve3(fallbackPts);
  let summitLocalPos = fallbackPts[fallbackPts.length - 1]!.clone();

  const buildFromDem = (dem: LoadedSrtmDem) => {
    const { spanM, segments, heightScale } = config;
    const half = spanM * 0.5;

    // 1. Sample base datum at the foothill perimeter so mountain sits flush on street ground (y = 0)
    let minElev = Infinity;
    let maxElev = -Infinity;
    const gridN = segments + 1;
    const rawH = new Float32Array(gridN * gridN);
    for (let iz = 0; iz < gridN; iz++) {
      const z = -half + (iz / segments) * spanM;
      const lat = config.centerLat - z / METERS_PER_DEG_LAT;
      for (let ix = 0; ix < gridN; ix++) {
        const x = -half + (ix / segments) * spanM;
        const lon = config.centerLon + x / metersPerDegLon;
        const h = sampleSrtmMeters(dem, lat, lon);
        rawH[iz * gridN + ix] = h;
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
      // Smooth radial skirt fade near outer 12% edge so the SRTM mountain blends seamlessly into the city plane
      const edgeDist = Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2;
      const skirt = edgeDist > 0.84 ? Math.max(0, 1 - (edgeDist - 0.84) / 0.16) : 1;
      return Math.max(0, (h - minElev) * heightScale * skirt);
    };

    // 2. Build high-res vertex-colored SRTM multi-peak terrain geometry
    const geo = new THREE.PlaneGeometry(spanM, spanM, segments, segments);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.getAttribute("position");
    const colors = new Float32Array(pos.count * 3);
    const maxRel = Math.max(12, (maxElev - minElev) * heightScale);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = localHeightAt(x, z);
      pos.setY(i, y);
    }
    geo.computeVertexNormals();
    const norm = geo.getAttribute("normal");
    const col = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const ny = norm.getY(i); // 1 = flat, <0.78 = steep granite cliff
      const hNorm = Math.min(1, y / maxRel);
      if (ny < 0.82 && hNorm > 0.22) {
        // Exposed Lingnan granite cliff face
        col.setRGB(0.42 + hNorm * 0.14, 0.44 + hNorm * 0.12, 0.41 + hNorm * 0.10);
      } else if (hNorm < 0.25) {
        // Deep emerald foothill woodland
        col.setRGB(0.14, 0.34 + hNorm * 0.2, 0.16);
      } else if (hNorm < 0.72) {
        // Sunlit subtropical mountain forest ridge
        col.setRGB(0.18 + hNorm * 0.12, 0.42 + hNorm * 0.12, 0.18 + hNorm * 0.06);
      } else {
        // High-altitude alpine meadow & summit scrub
        col.setRGB(0.32 + hNorm * 0.14, 0.48 + hNorm * 0.08, 0.24 + hNorm * 0.08);
      }
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.02,
    });
    const terrainMesh = new THREE.Mesh(geo, terrainMat);
    terrainMesh.receiveShadow = true;
    group.add(terrainMesh);

    // 3. Drape 220 lush subtropical mountain trees on real SRTM slopes (1 InstancedMesh Draw Call!)
    const TREE_COUNT = 220;
    const treeGeo = new THREE.ConeGeometry(config.id === "lianhuashan" ? 4.2 : 6.8, config.id === "lianhuashan" ? 10.5 : 16.5, 6);
    treeGeo.translate(0, config.id === "lianhuashan" ? 5.2 : 8.2, 0);
    const treeMat = new THREE.MeshStandardMaterial({ color: 0x1e4d2b, roughness: 0.88 });
    const treeInst = new THREE.InstancedMesh(treeGeo, treeMat, TREE_COUNT);
    const dummy = new THREE.Object3D();
    let placed = 0;
    for (let i = 0; i < TREE_COUNT * 2 && placed < TREE_COUNT; i++) {
      // Deterministic golden-angle spiral across the mountain slopes
      const r = Math.sqrt((i + 1) / (TREE_COUNT * 2)) * (half * 0.82);
      const ang = i * 2.3999632;
      const tx = Math.cos(ang) * r;
      const tz = Math.sin(ang) * r;
      const ty = localHeightAt(tx, tz);
      if (ty < 2.0) continue;
      // Keep summit plaza clear
      const lastWp = config.trailWaypointsXZ[config.trailWaypointsXZ.length - 1]!;
      if (Math.hypot(tx - lastWp[0], tz - lastWp[1]) < 18) continue;
      dummy.position.set(tx, ty - 0.6, tz);
      dummy.rotation.set(0, ang, 0);
      const sc = 0.72 + (i % 5) * 0.14;
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      treeInst.setMatrixAt(placed++, dummy.matrix);
    }
    treeInst.count = placed;
    treeInst.instanceMatrix.needsUpdate = true;
    group.add(treeInst);

    // 4. Drape the real multi-ridge hiking trail onto the exact SRTM terrain heights!
    const drapedPts: THREE.Vector3[] = [];
    for (let i = 0; i < config.trailWaypointsXZ.length - 1; i++) {
      const [ax, az] = config.trailWaypointsXZ[i]!;
      const [bx, bz] = config.trailWaypointsXZ[i + 1]!;
      const steps = 6;
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const wx = ax + (bx - ax) * t;
        const wz = az + (bz - az) * t;
        drapedPts.push(new THREE.Vector3(wx, localHeightAt(wx, wz) + 0.45, wz));
      }
    }
    const [sx, sz] = config.trailWaypointsXZ[config.trailWaypointsXZ.length - 1]!;
    const summitY = localHeightAt(sx, sz);
    summitLocalPos = new THREE.Vector3(sx, summitY + 0.45, sz);
    drapedPts.push(summitLocalPos.clone());
    trailCurve = new THREE.CatmullRomCurve3(drapedPts);

    const trailMesh = new THREE.Mesh(
      new THREE.TubeGeometry(trailCurve, 96, 1.35, 6, false),
      new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.92 }),
    );
    group.add(trailMesh);

    // 5. Authentic Summit Landmark Plaza draped right onto the real SRTM peak!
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
      // 莲花山山顶广场：花岗岩纪念基座 + 镀青铜纪念碑 + 深圳中轴线观景台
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
      // 梧桐山大梧桐主峰：「鹏城第一峰」巨石 + 岭南六角观景亭 + 金色云海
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
    get ready() {
      return ready;
    },
    updateLoaded: () => ready,
  };
}
