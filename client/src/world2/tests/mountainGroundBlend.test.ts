// Mountain ground blend smoke test (`#world2`).
// Imports the real blend module and checks it against the real DEM
// (`sz.srtm1.dem.gz` + meta), replicating the shipped samplers:
//   - street field: terrain.ts `sample()` (bilinear, void-aware) +
//     `elevationAt` (minus reference 20.6 m minus 4 m, clamped at 0)
//   - visual field: realMountainTerrain.ts `sampleSrtmMeters` +
//     `localHeightAt` (minElev datum, heightScale, edge skirt)
// The replicas below mirror those functions line-for-line; if the shipped
// samplers change, update the replicas too. Run with:
//   bun test client/src/world2/tests/mountainGroundBlend.test.ts
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import {
  blendMountainHeight,
  mountainVisualHeightAt,
  spansFromMountains,
  type MountainGroundSpan,
} from "../render/mountainGroundBlend";

const DEM_DIR = new URL("../../../public/terrain/dem/", import.meta.url);
const meta = JSON.parse(readFileSync(new URL("sz.srtm1.dem.json", DEM_DIR), "utf8"));
const buf = gunzipSync(readFileSync(new URL("sz.srtm1.dem.gz", DEM_DIR)));
assert.equal(buf.length, meta.width * meta.height * 2, "raster size must match metadata");
const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);

// --- terrain.ts sample() ---
function sampleTerrain(lat: number, lon: number): number {
  const row = ((meta.bbox.maxLat - lat) * 3600) / meta.sampleSpacingArcsec;
  const col = ((lon - meta.bbox.minLon) * 3600) / meta.sampleSpacingArcsec;
  const r0 = Math.max(0, Math.min(meta.height - 1, Math.floor(row)));
  const c0 = Math.max(0, Math.min(meta.width - 1, Math.floor(col)));
  const r1 = Math.min(meta.height - 1, r0 + 1);
  const c1 = Math.min(meta.width - 1, c0 + 1);
  const fr = Math.max(0, Math.min(1, row - r0));
  const fc = Math.max(0, Math.min(1, col - c0));
  const at = (r: number, c: number) => view.getInt16((r * meta.width + c) * 2, false);
  const a = at(r0, c0), b = at(r0, c1), c = at(r1, c0), d = at(r1, c1);
  const top = a === -32768 ? b : b === -32768 ? a : a * (1 - fc) + b * fc;
  const bottom = c === -32768 ? d : d === -32768 ? c : c * (1 - fc) + d * fc;
  if (top === -32768) return bottom === -32768 ? 0 : bottom;
  return bottom === -32768 ? top : top * (1 - fr) + bottom * fr;
}
// --- realMountainTerrain.ts sampleSrtmMeters() ---
function sampleMountain(lat: number, lon: number): number {
  const u = Math.min(1, Math.max(0, (lon - meta.bbox.minLon) / (meta.bbox.maxLon - meta.bbox.minLon)));
  const v = Math.min(1, Math.max(0, (meta.bbox.maxLat - lat) / (meta.bbox.maxLat - meta.bbox.minLat)));
  const fx = u * (meta.width - 1), fy = v * (meta.height - 1);
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const x1 = Math.min(meta.width - 1, x0 + 1), y1 = Math.min(meta.height - 1, y0 + 1);
  const tx = fx - x0, ty = fy - y0;
  const read = (cx: number, cy: number): number => {
    const off = (cy * meta.width + cx) * 2;
    if (off + 2 > view.byteLength) return 0;
    const val = view.getInt16(off, false);
    return val <= -32000 ? 0 : val;
  };
  const h00 = read(x0, y0), h10 = read(x1, y0), h01 = read(x0, y1), h11 = read(x1, y1);
  const top = h00 + (h10 - h00) * tx, bot = h01 + (h11 - h01) * tx;
  return top + (bot - top) * ty;
}

const M_PER_DEG = 111320;
const ORIGIN = { lat: 22.54875, lon: 113.9515 };
const METERS_PER_DEG_LAT = 110_750;
function latLonToEnu(lat: number, lon: number): [number, number] {
  return [(lon - ORIGIN.lon) * M_PER_DEG * Math.cos((ORIGIN.lat * Math.PI) / 180), (ORIGIN.lat - lat) * M_PER_DEG];
}
function enuToLatLon(x: number, z: number): [number, number] {
  return [ORIGIN.lat - z / M_PER_DEG, ORIGIN.lon + x / (M_PER_DEG * Math.cos((ORIGIN.lat * Math.PI) / 180))];
}
const referenceElevation = sampleTerrain(ORIGIN.lat, ORIGIN.lon);
function elevationAt(x: number, z: number): number {
  const [lat, lon] = enuToLatLon(x, z);
  return Math.max(0, sampleTerrain(lat, lon) - referenceElevation - 4);
}

interface Cfg { id: string; centerLat: number; centerLon: number; spanM: number; segments: number; heightScale: number; trail: [number, number][]; }
const MOUNTAINS: Cfg[] = [
  { id: "lianhuashan", centerLat: 22.5535, centerLon: 114.0585, spanM: 1200, segments: 84, heightScale: 0.72, trail: [[0, 360], [95, 250], [140, 110], [65, 20], [-55, -25], [0, 0]] },
  { id: "wutongshan", centerLat: 22.5762, centerLon: 114.2138, spanM: 1800, segments: 96, heightScale: 0.24, trail: [[-420, 680], [-260, 440], [-90, 260], [140, 120], [80, -40], [0, 0]] },
];
const LABELS = ["trailhead", "wp1", "mid-trail", "wp3", "wp4", "summit-terrace"];

// Build the visual heightAtLocal replica per mountain (minElev grid + skirt),
// exactly as buildFromDem() does, with baseY = 0 (the runtime value: the
// street relief is not ready yet when the mountains are created).
function buildMountain(m: Cfg) {
  const metersPerDegLon = METERS_PER_DEG_LAT * Math.cos((m.centerLat * Math.PI) / 180);
  const half = m.spanM / 2;
  let minElev = Infinity, maxElev = -Infinity;
  const gridN = m.segments + 1;
  for (let iz = 0; iz < gridN; iz++) {
    const z = -half + (iz / m.segments) * m.spanM;
    const lat = m.centerLat - z / METERS_PER_DEG_LAT;
    for (let ix = 0; ix < gridN; ix++) {
      const x = -half + (ix / m.segments) * m.spanM;
      const lon = m.centerLon + x / metersPerDegLon;
      const h = sampleMountain(lat, lon);
      if (h < minElev) minElev = h;
      if (h > maxElev) maxElev = h;
    }
  }
  const heightAtLocal = (lx: number, lz: number): number => {
    const u = Math.min(1, Math.max(0, (lx + half) / m.spanM));
    const v = Math.min(1, Math.max(0, (lz + half) / m.spanM));
    const lat = m.centerLat - lz / METERS_PER_DEG_LAT;
    const lon = m.centerLon + lx / metersPerDegLon;
    const h = sampleMountain(lat, lon);
    const edgeDist = Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2;
    const skirt = edgeDist > 0.84 ? Math.max(0, 1 - (edgeDist - 0.84) / 0.16) : 1;
    return Math.max(0, (h - minElev) * m.heightScale * skirt);
  };
  let visMax = 0;
  for (let iz = 0; iz < gridN; iz++) for (let ix = 0; ix < gridN; ix++) {
    visMax = Math.max(visMax, heightAtLocal(-half + (ix / m.segments) * m.spanM, -half + (iz / m.segments) * m.spanM));
  }
  const [ox, oz] = latLonToEnu(m.centerLat, m.centerLon);
  return { heightAtLocal, visMax, origin: { x: ox, z: oz }, baseY: 0, minElev, maxElev };
}

const built = MOUNTAINS.map(buildMountain);
const fakeMountains = {
  lianhua: { spanM: 1200, heightAtLocal: built[0]!.heightAtLocal },
  wutong: { spanM: 1800, heightAtLocal: built[1]!.heightAtLocal },
  lianhuaOrigin: built[0]!.origin,
  wutongOrigin: built[1]!.origin,
  lianhuaBaseY: 0,
  wutongBaseY: 0,
} as unknown as Parameters<typeof spansFromMountains>[0];
const spans = spansFromMountains(fakeMountains);
assert.equal(spans.length, 2, "exactly the two mountains that exist");
assert.equal(spans[0]!.halfSpan, 600);
assert.equal(spans[1]!.halfSpan, 900);

const edgeDistOf = (m: Cfg, lx: number, lz: number) =>
  Math.max(Math.abs(lx), Math.abs(lz)) / (m.spanM / 2);

console.log("mountain ground blend — before/after (street collider vs blended ground):");
for (let mi = 0; mi < MOUNTAINS.length; mi++) {
  const m = MOUNTAINS[mi]!;
  const b = built[mi]!;
  const { origin } = b;
  console.log(`--- ${m.id} (span ${m.spanM}m, visual span max ${b.visMax.toFixed(1)}m, baseY ${b.baseY}) ---`);
  m.trail.forEach(([lx, lz], i) => {
    const wx = origin.x + lx, wz = origin.z + lz;
    const street = elevationAt(wx, wz);
    const blended = blendMountainHeight(spans, street, wx, wz);
    const visual = b.baseY + b.heightAtLocal(lx, lz);
    // Every trail point is inside the pure-visual interior (edgeDist < 0.84).
    assert.ok(edgeDistOf(m, lx, lz) < 0.84, `${m.id} ${LABELS[i]} must be outside the skirt band`);
    assert.equal(blended, visual, `${m.id} ${LABELS[i]}: blended ground must equal the visual height exactly`);
    assert.equal(mountainVisualHeightAt(spans, wx, wz), visual);
    console.log(`  ${LABELS[i]!.padEnd(15)} BEFORE street ${street.toFixed(2).padStart(7)}  AFTER blended ${blended.toFixed(2).padStart(7)}  delta ${(blended - street).toFixed(2)}`);
  });
  // Terrace vs true peak: the terrace sits at local [0,0], not on the peak.
  const terrace = b.heightAtLocal(0, 0);
  console.log(`  terrace local[0,0] visual ${terrace.toFixed(2)}m vs span max ${b.visMax.toFixed(2)}m — terrace is NOT on the true peak`);
  assert.ok(terrace < b.visMax, "terrace height must be below the span max");
  // Span edge: at the exact boundary the blend returns the street height
  // (no cliff); 10 m inside it is already close to the street height.
  for (const [name, lx, lz] of [["E", m.spanM / 2, 0], ["W", -m.spanM / 2, 0], ["N", 0, -m.spanM / 2], ["S", 0, m.spanM / 2]] as const) {
    const ex = origin.x + lx, ez = origin.z + lz;
    const streetEdge = elevationAt(ex, ez);
    assert.equal(blendMountainHeight(spans, streetEdge, ex, ez), streetEdge, `${m.id} ${name} edge must equal street height exactly`);
    const ix = origin.x + lx * 0.983, iz = origin.z + lz * 0.983; // ~10 m inside (Wutong) / ~10 m (Lianhua)
    const streetIn = elevationAt(ix, iz);
    const blendedIn = blendMountainHeight(spans, streetIn, ix, iz);
    const visualIn = b.heightAtLocal(lx * 0.983, lz * 0.983);
    assert.ok(Math.abs(blendedIn - streetIn) < 0.25 * Math.abs(visualIn - streetIn) + 0.5,
      `${m.id} ${name} edge band must stay close to street (got ${blendedIn.toFixed(2)} vs street ${streetIn.toFixed(2)}, visual ${visualIn.toFixed(2)})`);
  }
}

// Street-grid regression: outside both spans the blend must return the
// street height bit-for-bit (max delta 0). Grids cover plain street areas
// AND straddle both mountain spans, so points just outside the span edges
// (where a leak would show) are checked too.
let checked = 0, maxDelta = 0;
const gridCenters: [number, number][] = [
  [0, 0], [20000, -8000], [-15000, 12000],
  [built[0]!.origin.x, built[0]!.origin.z], [built[1]!.origin.x, built[1]!.origin.z],
];
for (const [cx, cz] of gridCenters) {
  for (let gx = -2000; gx <= 2000; gx += 200) {
    for (let gz = -2000; gz <= 2000; gz += 200) {
      const x = cx + gx, z = cz + gz;
      if (mountainVisualHeightAt(spans, x, z) !== null) continue; // inside a span: expected to differ
      const street = elevationAt(x, z);
      const blended = blendMountainHeight(spans, street, x, z);
      assert.equal(blended, street, `outside-span point (${x}, ${z}) must be byte-identical`);
      maxDelta = Math.max(maxDelta, Math.abs(blended - street));
      checked++;
    }
  }
}
console.log(`street-grid regression: ${checked} outside-span points, max delta ${maxDelta} (must be 0)`);

// NaN / fallback safety: a broken sampler can never poison the collider.
const nanSpans: MountainGroundSpan[] = [
  { originX: 0, originZ: 0, baseY: 0, halfSpan: 100, heightAtLocal: () => NaN },
  { originX: 1000, originZ: 0, baseY: NaN, halfSpan: 100, heightAtLocal: () => 50 },
];
assert.equal(mountainVisualHeightAt(nanSpans, 0, 0), null);
assert.equal(blendMountainHeight(nanSpans, 7.5, 0, 0), 7.5);
assert.equal(blendMountainHeight(nanSpans, 7.5, 1000, 0), 7.5);
// Fallback ramp (pre-DEM): collider follows the same ramp as the visual.
const rampSpans: MountainGroundSpan[] = [
  { originX: 0, originZ: 0, baseY: 0, halfSpan: 600, heightAtLocal: (_lx, lz) => 0.8 + (Math.max(0, Math.min(1, (lz + 360) / 720))) * 42 },
];
assert.equal(blendMountainHeight(rampSpans, 0, 0, 0), rampSpans[0]!.heightAtLocal(0, 0));

console.log("mountainGroundBlend smoke test: PASS");
