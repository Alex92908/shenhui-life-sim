import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createGLTFLoader } from "../gameplay/modelLoader";
import {
  cmToWorldXZ,
  getShowcaseBounds,
  ZHUYAHOME_CATALOG,
  ZHUYAHOME_CLEAR_H,
  ZHUYAHOME_FLOOR_H,
  type ShowcaseBounds,
  type ZhuyahomeCatalogItem,
  type ZhuyahomePlacedItem,
  type ZhuyahomeRoom,
  type ZhuyahomeShowcase,
} from "../data/zhuyahomeShowcases";
import type { HomeFixtureId } from "../gameplay/interiors";

export interface ShowcaseBoxCollider {
  cx: number;
  cy: number;
  cz: number;
  hx: number;
  hy: number;
  hz: number;
  label?: string;
}

export interface ShowcaseWalkableRamp {
  /** World-space vertices (length = 3 * N) for a Rapier trimesh walkable slope. */
  vertices: Float32Array;
  indices: Uint32Array;
}

export interface ShowcaseFixturePoint {
  id: HomeFixtureId;
  label: string;
  x: number;
  y: number;
  z: number;
  seatYaw: number;
  seatY: number;
  radius: number;
}

export interface ShowcaseAnimatedDoor {
  kind: "swing_single" | "swing_double" | "slide_x" | "roll_y";
  /** Door center in local building meters. */
  x: number;
  y: number;
  z: number;
  doorW: number;
  doorH: number;
  leafA: THREE.Group;
  leafB?: THREE.Group;
  progress: number;
}

export interface BuildZhuyahomeOptions {
  showcase: ZhuyahomeShowcase;
  /** Optional floor filter: "all" (default, builds every floor) or a single floor index (0, 1, 2). */
  onlyFloor?: number;
  /** Include roof slab / ceiling over top floor (set false for top-down interior preview if desired). */
  includeRoof?: boolean;
  /** Include exterior stone plaza & courtyard trees. */
  includeGround?: boolean;
  /** Whether to collect Rapier colliders & interactive fixtures (used by walkable in-game interior). */
  collectPhysics?: boolean;
  /** Whether to build & download room furniture GLBs (default true; set false for outdoor street shells so 0 interior VRAM is used outdoors!). */
  includeFurniture?: boolean;
  /** When true, skip building walls/floors/doors/windows and ONLY build room furniture containers (prevents duplicate shell draw calls on lazy mount). */
  onlyFurniture?: boolean;
  /** Optional callback fired as async GLBs finish loading (e.g. to trigger a render refresh). */
  onAssetLoaded?: () => void;
}

export interface ShowcaseRoomFurnitureBucket {
  floorIndex: number;
  roomId: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  group: THREE.Group;
}

export interface BuildZhuyahomeResult {
  group: THREE.Group;
  bounds: ShowcaseBounds;
  colliders: ShowcaseBoxCollider[];
  ramps: ShowcaseWalkableRamp[];
  fixtures: ShowcaseFixturePoint[];
  doors: ShowcaseAnimatedDoor[];
  /** Per-floor furniture containers so walkable interiors can cull off-floor furniture for high FPS. */
  floorFurnitureGroups: THREE.Group[];
  /** Per-room furniture buckets so closed/distant rooms on the same floor can be culled for 60+ FPS. */
  roomFurnitureBuckets: ShowcaseRoomFurnitureBucket[];
  dispose: () => void;
}

// ── Shared GLTF + Draco + KTX2 + Meshopt loader & parsed-scene cache ─────────
let _loader: ReturnType<typeof createGLTFLoader> | null = null;
const _glbCache = new Map<string, Promise<THREE.Object3D | null>>();
const _texCache = new Map<string, THREE.Texture>();
const _texLoader = new THREE.TextureLoader();

function getGlbLoader() {
  if (_loader) return _loader;
  _loader = createGLTFLoader();
  return _loader;
}

function loadCachedGlb(url: string): Promise<THREE.Object3D | null> {
  const resolved = url.startsWith("/") ? `.${url}` : url;
  let p = _glbCache.get(resolved);
  if (!p) {
    p = new Promise((resolve) => {
      getGlbLoader().load(
        resolved,
        (gltf) => {
          resolve(gltf.scene);
        },
        undefined,
        (err) => {
          console.warn("[zhuyahomeBuilder] GLB load failed:", resolved, err);
          _glbCache.delete(resolved);
          resolve(null);
        },
      );
    });
    _glbCache.set(resolved, p);
  }
  return p;
}

function loadCachedTex(url: string): THREE.Texture {
  const resolved = url.startsWith("/") ? `.${url}` : url;
  let t = _texCache.get(resolved);
  if (!t) {
    t = _texLoader.load(resolved);
    t.colorSpace = THREE.SRGBColorSpace;
    _texCache.set(resolved, t);
  }
  return t;
}

/**
 * Release all cached showcase furniture GLB templates & artwork textures when the
 * player is outdoors (zero active showcase interiors mounted), handing hundreds of
 * MB of decoded geometry & uncompressed RGBA textures back to V8 GC / WebGL.
 */
export function purgeZhuyahomeCaches(): void {
  const pending = Array.from(_glbCache.values());
  _glbCache.clear();
  for (const p of pending) {
    void p.then((root) => {
      if (!root) return;
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose?.();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (!m) continue;
            const std = m as THREE.MeshStandardMaterial;
            std.map?.dispose?.();
            std.normalMap?.dispose?.();
            std.roughnessMap?.dispose?.();
            std.metalnessMap?.dispose?.();
            std.emissiveMap?.dispose?.();
            m.dispose?.();
          }
        }
      });
    });
  }
  for (const tex of _texCache.values()) {
    tex.dispose();
  }
  _texCache.clear();
}

// ── Procedural crisp PBR canvas textures (wood, tile, plaza, signboard) ──────
const _procTexCache = new Map<string, THREE.CanvasTexture>();

function getFloorTexture(baseHex: string, isTile: boolean): THREE.CanvasTexture {
  const key = `${isTile ? "tile" : "wood"}:${baseHex}`;
  const cached = _procTexCache.get(key);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  if (isTile) {
    // Subtle porcelain / marble veining
    ctx.strokeStyle = "rgba(130,126,118,0.08)";
    ctx.lineWidth = 3;
    for (let i = 0; i < 14; i++) {
      ctx.beginPath();
      const sx = (i * 97) % 512;
      const sy = (i * 151) % 512;
      ctx.moveTo(sx, sy);
      ctx.bezierCurveTo(sx + 60, sy + 28, sx + 120, sy - 24, sx + 190, sy + 18);
      ctx.stroke();
    }
    // Crisp grout lines with subtle bevel highlight
    const step = 128;
    for (let x = 0; x <= 512; x += step) {
      ctx.strokeStyle = "rgba(65,62,58,0.24)";
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.22)";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x + 2, 0); ctx.lineTo(x + 2, 512); ctx.stroke();
    }
    for (let y = 0; y <= 512; y += step) {
      ctx.strokeStyle = "rgba(65,62,58,0.24)";
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.22)";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, y + 2); ctx.lineTo(512, y + 2); ctx.stroke();
    }
  } else {
    // Natural warm oak planks with subtle wood grain & tonal plank variation
    const plankH = 64;
    for (let y = 0; y < 512; y += plankH) {
      const idx = y / plankH;
      const shade = ((idx * 37) % 5) - 2;
      ctx.fillStyle = shade >= 0 ? `rgba(255,248,236,${0.03 + shade * 0.018})` : `rgba(55,36,18,${0.03 + -shade * 0.018})`;
      ctx.fillRect(0, y, 512, plankH);
      // Fine longitudinal wood grain fibers
      ctx.strokeStyle = "rgba(70,46,24,0.065)";
      ctx.lineWidth = 1;
      for (let g = 6; g < plankH; g += 9) {
        ctx.beginPath();
        ctx.moveTo(0, y + g);
        ctx.bezierCurveTo(170, y + g + Math.sin(idx + g) * 2.5, 340, y + g - Math.cos(idx + g) * 2.5, 512, y + g);
        ctx.stroke();
      }
      // Plank bevel seam
      ctx.fillStyle = "rgba(44,28,14,0.24)";
      ctx.fillRect(0, y, 512, 1.8);
      ctx.fillStyle = "rgba(255,248,235,0.12)";
      ctx.fillRect(0, y + 2, 512, 1);
      // Staggered vertical plank seams
      const seamX = (idx * 192 + 96) % 512;
      ctx.fillStyle = "rgba(44,28,14,0.22)";
      ctx.fillRect(seamX, y, 1.6, plankH);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.repeat.set(0.45, 0.45);
  _procTexCache.set(key, tex);
  return tex;
}

function getFloorBumpTexture(isTile: boolean): THREE.CanvasTexture {
  const key = isTile ? "bump:tile" : "bump:wood";
  const cached = _procTexCache.get(key);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#c8c8c8";
  ctx.fillRect(0, 0, 256, 256);
  if (isTile) {
    ctx.strokeStyle = "#3a3a3a";
    ctx.lineWidth = 3;
    for (let i = 0; i <= 256; i += 64) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
    }
  } else {
    for (let y = 0; y < 256; y += 32) {
      ctx.fillStyle = "#484848";
      ctx.fillRect(0, y, 256, 2);
      ctx.strokeStyle = "rgba(160,160,160,0.45)";
      ctx.lineWidth = 1;
      for (let g = 5; g < 30; g += 6) {
        ctx.beginPath(); ctx.moveTo(0, y + g); ctx.lineTo(256, y + g); ctx.stroke();
      }
      const seamX = ((y / 32) * 96 + 48) % 256;
      ctx.fillRect(seamX, y, 2, 32);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.45, 0.45);
  _procTexCache.set(key, tex);
  return tex;
}

function getWallPlasterBumpTexture(): THREE.CanvasTexture {
  const key = "bump:plaster";
  const cached = _procTexCache.get(key);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(256, 256);
  let seed = 1337;
  for (let i = 0; i < img.data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const v = 118 + ((seed >>> 24) % 24);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  _procTexCache.set(key, tex);
  return tex;
}

function getPlazaTexture(): THREE.CanvasTexture {
  const key = "plaza_stone_tile";
  const cached = _procTexCache.get(key);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#B8B5AE";
  ctx.fillRect(0, 0, 512, 512);
  const step = 64;
  for (let y = 0; y < 512; y += step) {
    for (let x = 0; x < 512; x += step) {
      const v = ((x * 7 + y * 13) % 19) - 9;
      ctx.fillStyle = `rgb(${182 + v}, ${179 + v}, ${173 + v})`;
      ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  _procTexCache.set(key, tex);
  return tex;
}

function makeSignboardTexture(label: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#18181A";
  ctx.fillRect(0, 0, 1024, 256);
  ctx.strokeStyle = "rgba(255,231,196,0.35)";
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 12, 1000, 232);
  const parts = label.split("|");
  ctx.fillStyle = "#FFF4E0";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (parts.length >= 2) {
    ctx.font = "bold 72px system-ui, -apple-system, sans-serif";
    ctx.fillText(parts[0]!.trim(), 512, 92);
    ctx.font = "600 44px system-ui, -apple-system, sans-serif";
    ctx.fillStyle = "#E8D5B7";
    ctx.fillText(parts[1]!.trim(), 512, 178);
  } else {
    ctx.font = "bold 68px system-ui, -apple-system, sans-serif";
    ctx.fillText(label.trim(), 512, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ── Room floor classification ────────────────────────────────────────────────
function isTileFloorRoom(room: ZhuyahomeRoom): boolean {
  if (
    room.id === "kitchen" ||
    room.id === "bathroom" ||
    room.id === "bathroom2" ||
    room.id === "garage" ||
    room.id === "equipment_room" ||
    room.id === "pergola" ||
    room.exteriorStyle === "open"
  ) {
    return true;
  }
  const c = (room.floorColor ?? "").toLowerCase();
  if (c === "#f0efeb" || c === "#e5e2dc" || c === "#e2e0db" || c === "#dddad4" || c === "#e6e4df" || c === "#c4beb4") {
    return true;
  }
  return false;
}

function isGlassBayRoom(room: ZhuyahomeRoom, showcase: ZhuyahomeShowcase): boolean {
  if (room.exteriorStyle === "glass") return true;
  if (room.exteriorStyle === "concrete" || room.exteriorStyle === "open") return false;
  if (showcase.exterior.facadeSystem !== "curtain-wall") return false;
  // For curtain-wall villas: garage, stair, pergola stay solid stucco; living/dining/bedrooms/study get glass curtain wall
  if (room.id === "garage" || room.id === "stair" || room.id === "pergola") return false;
  return true;
}

// ── Edge / wall geometry helpers ─────────────────────────────────────────────
interface WallEdge {
  ax: number; // cm
  ay: number; // cm
  bx: number; // cm
  by: number; // cm
  side: "N" | "S" | "E" | "W";
  room: ZhuyahomeRoom;
  edgeIndex: number;
}

function getRoomEdges(room: ZhuyahomeRoom): WallEdge[] {
  const edges: WallEdge[] = [];
  if (room.poly && room.poly.length >= 3) {
    const pts = room.poly;
    for (let i = 0; i < pts.length; i++) {
      const p0 = pts[i]!;
      const p1 = pts[(i + 1) % pts.length]!;
      const ax = room.x + p0[0];
      const ay = room.y + p0[1];
      const bx = room.x + p1[0];
      const by = room.y + p1[1];
      const dx = bx - ax;
      const dy = by - ay;
      if (Math.hypot(dx, dy) < 10) continue;
      let side: "N" | "S" | "E" | "W";
      if (Math.abs(dx) >= Math.abs(dy)) {
        side = dy === 0 ? (ay <= room.y + room.d / 2 ? "N" : "S") : (dx > 0 ? "N" : "S");
      } else {
        side = dy > 0 ? "E" : "W";
      }
      if (room.hiddenWalls.includes(side)) continue;
      edges.push({ ax, ay, bx, by, side, room, edgeIndex: i });
    }
    return edges;
  }
  const x0 = room.x, x1 = room.x + room.w;
  const y0 = room.y, y1 = room.y + room.d;
  const rectEdges: Array<{ ax: number; ay: number; bx: number; by: number; side: "N" | "S" | "E" | "W"; idx: number }> = [
    { ax: x0, ay: y0, bx: x1, by: y0, side: "N", idx: 0 },
    { ax: x1, ay: y0, bx: x1, by: y1, side: "E", idx: 1 },
    { ax: x1, ay: y1, bx: x0, by: y1, side: "S", idx: 2 },
    { ax: x0, ay: y1, bx: x0, by: y0, side: "W", idx: 3 },
  ];
  for (const e of rectEdges) {
    if (room.hiddenWalls.includes(e.side)) continue;
    edges.push({ ax: e.ax, ay: e.ay, bx: e.bx, by: e.by, side: e.side, room, edgeIndex: e.idx });
  }
  return edges;
}

interface OpeningInterval {
  t0: number; // cm from edge start
  t1: number; // cm from edge start
  sillCm: number;
  topCm: number;
  kind: "door" | "window";
  style?: string;
}

function collectEdgeOpenings(edge: WallEdge, allRoomsOnFloor: ZhuyahomeRoom[]): OpeningInterval[] {
  const len = Math.hypot(edge.bx - edge.ax, edge.by - edge.ay);
  if (len < 10) return [];
  const ux = (edge.bx - edge.ax) / len;
  const uy = (edge.by - edge.ay) / len;
  const out: OpeningInterval[] = [];

  const projectRoomOpening = (
    rm: ZhuyahomeRoom,
    wall: "N" | "S" | "E" | "W",
    posCm: number,
    opLenCm: number,
    sillCm: number,
    topCm: number,
    kind: "door" | "window",
    style?: string,
    edgeIndex?: number,
  ) => {
    if (edgeIndex != null && rm === edge.room && edgeIndex !== edge.edgeIndex) return;
    // Compute world cm segment of the opening on rm's wall
    let ox0 = 0, oy0 = 0, ox1 = 0, oy1 = 0;
    if (wall === "N") {
      ox0 = rm.x + posCm; oy0 = rm.y; ox1 = ox0 + opLenCm; oy1 = rm.y;
    } else if (wall === "S") {
      ox0 = rm.x + posCm; oy0 = rm.y + rm.d; ox1 = ox0 + opLenCm; oy1 = rm.y + rm.d;
    } else if (wall === "W") {
      ox0 = rm.x; oy0 = rm.y + posCm; ox1 = rm.x; oy1 = oy0 + opLenCm;
    } else {
      ox0 = rm.x + rm.w; oy0 = rm.y + posCm; ox1 = rm.x + rm.w; oy1 = oy0 + opLenCm;
    }
    // Check collinearity & distance to edge line
    const mx = (ox0 + ox1) / 2;
    const my = (oy0 + oy1) / 2;
    const dist = Math.abs((mx - edge.ax) * -uy + (my - edge.ay) * ux);
    if (dist > 28) return; // Not on this wall plane (28 cm tolerance for poly/rect alignment)
    const p0 = (ox0 - edge.ax) * ux + (oy0 - edge.ay) * uy;
    const p1 = (ox1 - edge.ax) * ux + (oy1 - edge.ay) * uy;
    const t0 = Math.max(0, Math.min(p0, p1));
    const t1 = Math.min(len, Math.max(p0, p1));
    if (t1 - t0 < 20) return;
    out.push({ t0, t1, sillCm, topCm, kind, style });
  };

  for (const rm of allRoomsOnFloor) {
    for (const d of rm.doors) {
      projectRoomOpening(rm, d.wall, d.pos, d.len, 0, d.h || 210, "door", d.style);
    }
    for (const w of rm.windows) {
      projectRoomOpening(rm, w.wall, w.pos, w.len, w.sill ?? 70, (w.sill ?? 70) + (w.h ?? 170), "window", undefined, w.edgeIndex);
    }
  }

  // Sort & merge overlapping intervals
  out.sort((a, b) => a.t0 - b.t0);
  const merged: OpeningInterval[] = [];
  for (const op of out) {
    const prev = merged[merged.length - 1];
    if (prev && op.t0 < prev.t1 - 2) {
      prev.t1 = Math.max(prev.t1, op.t1);
      prev.sillCm = Math.min(prev.sillCm, op.sillCm);
      prev.topCm = Math.max(prev.topCm, op.topCm);
      if (op.kind === "door") prev.kind = "door";
    } else {
      merged.push({ ...op });
    }
  }
  return merged;
}

function isExteriorEdge(edge: WallEdge, floorRooms: ZhuyahomeRoom[]): boolean {
  // Sample midpoint offset slightly to both normals; if one side is outside ALL rooms on this floor, it's exterior!
  const mx = (edge.ax + edge.bx) / 2;
  const my = (edge.ay + edge.by) / 2;
  const len = Math.hypot(edge.bx - edge.ax, edge.by - edge.ay);
  if (len < 1) return false;
  const nx = -(edge.by - edge.ay) / len;
  const ny = (edge.bx - edge.ax) / len;
  const pointInAnyRoom = (px: number, py: number) => {
    for (const r of floorRooms) {
      if (r.exteriorStyle === "open") continue; // open patio doesn't make storefront interior!
      if (px >= r.x + 1 && px <= r.x + r.w - 1 && py >= r.y + 1 && py <= r.y + r.d - 1) {
        return true;
      }
    }
    return false;
  };
  const insideA = pointInAnyRoom(mx + nx * 35, my + ny * 35);
  const insideB = pointInAnyRoom(mx - nx * 35, my - ny * 35);
  return !(insideA && insideB);
}

// ── Staircase builder (walkable U-shaped staircase for 1F->2F and 2F->3F) ────
function buildUStaircase(
  room: ZhuyahomeRoom,
  baseY: number,
  bounds: ShowcaseBounds,
  parent: THREE.Group,
  colliders: ShowcaseBoxCollider[],
  ramps: ShowcaseWalkableRamp[],
  collectPhysics: boolean,
) {
  const [x0, z0] = cmToWorldXZ(room.x, room.y, bounds);
  const [x1, z1] = cmToWorldXZ(room.x + room.w, room.y + room.d, bounds);
  const w = x1 - x0; // ~2.4m
  const d = z1 - z0; // ~3.4m - 4.2m
  const midX = (x0 + x1) / 2;
  const flightW = Math.max(0.85, w / 2 - 0.10);
  const landingD = Math.min(1.05, d * 0.28);
  const runD = Math.max(1.5, d - landingD - 0.25);
  const runStartZ = z1 - 0.15; // South end (entry from hallway)
  const runEndZ = runStartZ - runD; // North end (landing)
  const halfH = ZHUYAHOME_FLOOR_H / 2; // 1.50m
  const fullH = ZHUYAHOME_FLOOR_H;     // 3.00m

  const treadMat = new THREE.MeshStandardMaterial({ color: "#C8A47C", roughness: 0.62 });
  const riserMat = new THREE.MeshStandardMaterial({ color: "#EFECE6", roughness: 0.72 });
  const railMat = new THREE.MeshStandardMaterial({ color: "#1E2228", roughness: 0.35, metalness: 0.65 });

  const stepsPerFlight = 8;
  const stepH = halfH / stepsPerFlight;
  const stepD = runD / stepsPerFlight;

  // Flight 1 (West half): South -> North, baseY -> baseY + halfH
  const f1X = x0 + flightW / 2 + 0.05;
  for (let i = 0; i < stepsPerFlight; i++) {
    const sy = baseY + (i + 1) * stepH;
    const sz = runStartZ - (i + 0.5) * stepD;
    const riser = new THREE.Mesh(new THREE.BoxGeometry(flightW, stepH, stepD), riserMat);
    riser.position.set(f1X, sy - stepH / 2, sz);
    riser.receiveShadow = true;
    parent.add(riser);
    const tread = new THREE.Mesh(new THREE.BoxGeometry(flightW + 0.02, 0.035, stepD + 0.03), treadMat);
    tread.position.set(f1X, sy, sz);
    tread.castShadow = true;
    tread.receiveShadow = true;
    parent.add(tread);
  }

  // Mid-landing (North end, full width)
  const landZ = (z0 + runEndZ) / 2;
  const actualLandD = Math.max(0.8, runEndZ - z0);
  const landing = new THREE.Mesh(new THREE.BoxGeometry(w - 0.08, 0.14, actualLandD), treadMat);
  landing.position.set(midX, baseY + halfH - 0.05, landZ);
  landing.receiveShadow = true;
  parent.add(landing);

  // Flight 2 (East half): North -> South, baseY + halfH -> baseY + fullH
  const f2X = x1 - flightW / 2 - 0.05;
  for (let i = 0; i < stepsPerFlight; i++) {
    const sy = baseY + halfH + (i + 1) * stepH;
    const sz = runEndZ + (i + 0.5) * stepD;
    const riser = new THREE.Mesh(new THREE.BoxGeometry(flightW, stepH, stepD), riserMat);
    riser.position.set(f2X, sy - stepH / 2, sz);
    riser.receiveShadow = true;
    parent.add(riser);
    const tread = new THREE.Mesh(new THREE.BoxGeometry(flightW + 0.02, 0.035, stepD + 0.03), treadMat);
    tread.position.set(f2X, sy, sz);
    tread.castShadow = true;
    tread.receiveShadow = true;
    parent.add(tread);
  }

  // Center handrail
  const railLen = Math.hypot(runD, halfH);
  const railPitch = Math.atan2(halfH, runD);
  const r1 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, railLen), railMat);
  r1.position.set(midX - 0.04, baseY + halfH / 2 + 0.90, (runStartZ + runEndZ) / 2);
  r1.rotation.x = railPitch;
  parent.add(r1);
  const r2 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, railLen), railMat);
  r2.position.set(midX + 0.04, baseY + halfH * 1.5 + 0.90, (runStartZ + runEndZ) / 2);
  r2.rotation.x = -railPitch;
  parent.add(r2);

  if (collectPhysics) {
    // Walkable 2-triangle ramp for Flight 1
    const pushRamp = (xMin: number, xMax: number, zA: number, yA: number, zB: number, yB: number) => {
      const verts = new Float32Array([
        xMin, yA, zA,
        xMax, yA, zA,
        xMax, yB, zB,
        xMin, yB, zB,
      ]);
      const idx = new Uint32Array([0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]);
      ramps.push({ vertices: verts, indices: idx });
    };
    pushRamp(f1X - flightW / 2, f1X + flightW / 2, runStartZ, baseY + 0.02, runEndZ, baseY + halfH + 0.02);
    pushRamp(f2X - flightW / 2, f2X + flightW / 2, runEndZ, baseY + halfH + 0.02, runStartZ, baseY + fullH + 0.02);
    colliders.push({
      cx: midX,
      cy: baseY + halfH - 0.05,
      cz: landZ,
      hx: (w - 0.08) / 2,
      hy: 0.07,
      hz: actualLandD / 2,
      label: "stair_landing",
    });
  }
}

// ── Procedural mesh for the 31 non-GLB showcase items ────────────────────────
function buildProceduralItem(
  cat: ZhuyahomeCatalogItem,
  placed: ZhuyahomePlacedItem,
  w: number,
  d: number,
  h: number,
): THREE.Object3D {
  const g = new THREE.Group();
  const baseColor = cat.color || "#C8B8A0";

  // 1. Artworks & Murals (real copied textures!)
  if (cat.artworkUrl || cat.category === "artwork" || cat.category === "exterior_wall_decor") {
    const frameW = Math.max(0.35, w);
    const frameH = Math.max(0.35, h);
    const frameD = Math.max(0.025, Math.min(0.05, d));
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(frameW + 0.05, frameH + 0.05, frameD),
      new THREE.MeshStandardMaterial({ color: "#1C1A18", roughness: 0.45, metalness: 0.25 }),
    );
    frame.position.set(0, frameH / 2, 0);
    g.add(frame);
    const artMat = cat.artworkUrl
      ? new THREE.MeshStandardMaterial({ map: loadCachedTex(cat.artworkUrl), roughness: 0.65 })
      : new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.65 });
    const canvasMesh = new THREE.Mesh(new THREE.PlaneGeometry(frameW, frameH), artMat);
    canvasMesh.position.set(0, frameH / 2, frameD / 2 + 0.004);
    g.add(canvasMesh);
    return g;
  }

  // 2. Rugs
  if (cat.category === "rug") {
    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.014, d),
      new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.92 }),
    );
    rug.position.set(0, 0.008, 0);
    rug.receiveShadow = true;
    g.add(rug);
    return g;
  }

  // 3. Mirror cabinet
  if (cat.id === "mirror-cabinet") {
    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, Math.max(0.06, d)),
      new THREE.MeshStandardMaterial({ color: "#EAE6E0", roughness: 0.4 }),
    );
    cab.position.set(0, h / 2, 0);
    g.add(cab);
    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 0.92, h * 0.92),
      new THREE.MeshStandardMaterial({ color: "#DCE6EE", roughness: 0.06, metalness: 0.88 }),
    );
    glass.position.set(0, h / 2, Math.max(0.06, d) / 2 + 0.004);
    g.add(glass);
    return g;
  }

  // 4. Whiteboard / KTV screen
  if (cat.id === "proc-whiteboard" || cat.id === "proc-ktv-screen") {
    const isTv = cat.id === "proc-ktv-screen";
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, Math.max(0.04, d)),
      new THREE.MeshStandardMaterial({ color: isTv ? "#15171B" : "#C8CCD2", roughness: 0.35, metalness: 0.4 }),
    );
    frame.position.set(0, h / 2, 0);
    g.add(frame);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 0.94, h * 0.90),
      new THREE.MeshStandardMaterial({
        color: isTv ? "#284060" : "#F8F9FA",
        emissive: isTv ? "#305080" : "#000000",
        emissiveIntensity: isTv ? 0.5 : 0,
        roughness: 0.25,
      }),
    );
    face.position.set(0, h / 2, Math.max(0.04, d) / 2 + 0.004);
    g.add(face);
    return g;
  }

  // 5. Bathroom stall partition & door
  if (cat.id === "partition-stall" || cat.id === "stall-door") {
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(w, Math.max(1.8, h - 0.15), Math.max(0.035, d)),
      new THREE.MeshStandardMaterial({ color: cat.id === "stall-door" ? "#D6CFC4" : "#E4DFD6", roughness: 0.5 }),
    );
    panel.position.set(0, 0.15 + Math.max(1.8, h - 0.15) / 2, 0);
    panel.castShadow = true;
    panel.receiveShadow = true;
    g.add(panel);
    return g;
  }

  // 6. Pergola (rooftop dark steel slatted pergola)
  if (cat.id === "pergola") {
    const frameMat = new THREE.MeshStandardMaterial({ color: "#282A2E", roughness: 0.4, metalness: 0.65 });
    const postH = Math.max(2.3, h);
    for (const sx of [-w / 2 + 0.08, w / 2 - 0.08]) {
      for (const sz of [-d / 2 + 0.08, d / 2 - 0.08]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, postH, 0.11), frameMat);
        post.position.set(sx, postH / 2, sz);
        post.castShadow = true;
        g.add(post);
      }
    }
    const beamN = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, 0.11), frameMat);
    beamN.position.set(0, postH, -d / 2 + 0.08);
    g.add(beamN);
    const beamS = beamN.clone();
    beamS.position.z = d / 2 - 0.08;
    g.add(beamS);
    const slats = 9;
    for (let i = 0; i < slats; i++) {
      const x = -w / 2 + 0.15 + (i / (slats - 1)) * (w - 0.30);
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, d), frameMat);
      slat.position.set(x, postH + 0.06, 0);
      slat.castShadow = true;
      g.add(slat);
    }
    return g;
  }

  // 7. Crystal chandelier
  if (cat.id === "proc-chandelier-crystal") {
    const goldMat = new THREE.MeshStandardMaterial({ color: "#D4AF37", roughness: 0.25, metalness: 0.85 });
    const glowMat = new THREE.MeshStandardMaterial({ color: "#FFF6E0", emissive: "#FFE0A0", emissiveIntensity: 1.2, roughness: 0.15 });
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, h * 0.45, 10), goldMat);
    rod.position.set(0, h * 0.77, 0);
    g.add(rod);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(Math.min(w, d) * 0.38, 0.024, 12, 28), goldMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, h * 0.45, 0);
    g.add(ring);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), glowMat);
      bulb.position.set(Math.cos(ang) * Math.min(w, d) * 0.38, h * 0.36, Math.sin(ang) * Math.min(w, d) * 0.38);
      g.add(bulb);
    }
    return g;
  }

  // 8. Street lamp / Lantern pole (capped below covered patio eave so it never pokes through roof)
  if (cat.id === "proc-street-lamp" || cat.id === "proc-lantern-pole") {
    const lh = Math.min(h, 2.38);
    const poleMat = new THREE.MeshStandardMaterial({ color: "#202226", roughness: 0.35, metalness: 0.7 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.055, lh * 0.86, 12), poleMat);
    pole.position.set(0, lh * 0.43, 0);
    pole.castShadow = true;
    g.add(pole);
    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 14, 14),
      new THREE.MeshStandardMaterial({ color: "#FFF5DF", emissive: "#FFD68A", emissiveIntensity: 1.1 }),
    );
    lamp.position.set(0, lh * 0.90, 0);
    g.add(lamp);
    return g;
  }

  // 9. Stone path
  if (cat.id === "stone-path") {
    const mat = new THREE.MeshStandardMaterial({ color: "#A8A49C", roughness: 0.88 });
    const count = Math.max(3, Math.round(Math.max(w, d) / 0.55));
    for (let i = 0; i < count; i++) {
      const t = (i / Math.max(1, count - 1) - 0.5) * (Math.max(w, d) - 0.4);
      const slab = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.03, 12), mat);
      slab.position.set(w >= d ? t : 0, 0.015, w >= d ? 0 : t);
      g.add(slab);
    }
    return g;
  }

  // 10. Desks / Counters / Fridges / Tables (clean sleek multi-part furniture)
  if (cat.category === "refrigerator") {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({ color: "#E6E8EC", roughness: 0.25, metalness: 0.45 }),
    );
    body.position.set(0, h / 2, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    const seam = new THREE.Mesh(
      new THREE.BoxGeometry(0.012, h * 0.95, 0.012),
      new THREE.MeshStandardMaterial({ color: "#6A7078", roughness: 0.3 }),
    );
    seam.position.set(0, h / 2, d / 2 + 0.002);
    g.add(seam);
    return g;
  }

  if (
    cat.id === "proc-ceo-desk" ||
    cat.id === "proc-meeting-table" ||
    cat.id === "proc-reception-desk" ||
    cat.id === "proc-pantry-counter"
  ) {
    const topMat = new THREE.MeshStandardMaterial({
      color: cat.id === "proc-pantry-counter" ? "#F4F2EE" : baseColor,
      roughness: 0.42,
      metalness: 0.08,
    });
    const baseMat = new THREE.MeshStandardMaterial({
      color: cat.id === "proc-ceo-desk" ? "#2E2620" : "#32363C",
      roughness: 0.5,
      metalness: 0.25,
    });
    if (cat.id === "proc-reception-desk" || cat.id === "proc-pantry-counter") {
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h - 0.04, d), baseMat);
      body.position.set(0, (h - 0.04) / 2, 0);
      body.castShadow = true; body.receiveShadow = true;
      g.add(body);
      const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, 0.04, d + 0.03), topMat);
      top.position.set(0, h - 0.02, 0);
      top.castShadow = true; top.receiveShadow = true;
      g.add(top);
    } else {
      const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), topMat);
      top.position.set(0, h - 0.025, 0);
      top.castShadow = true; top.receiveShadow = true;
      g.add(top);
      for (const sx of [-w / 2 + 0.14, w / 2 - 0.14]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, h - 0.05, d * 0.72), baseMat);
        leg.position.set(sx, (h - 0.05) / 2, 0);
        leg.castShadow = true;
        g.add(leg);
      }
    }
    return g;
  }

  // Fallback clean PBR object (vases, basins, faucets)
  const fallback = new THREE.Mesh(
    cat.id.includes("vase") || cat.id.includes("basin")
      ? new THREE.CylinderGeometry(Math.min(w, d) * 0.4, Math.min(w, d) * 0.35, h, 16)
      : new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.45, metalness: 0.15 }),
  );
  fallback.position.set(0, h / 2, 0);
  fallback.castShadow = true;
  fallback.receiveShadow = true;
  g.add(fallback);
  void placed;
  return g;
}

// ── Interactive fixture classification for [E] in-game actions ───────────────
function classifyFixture(cat: ZhuyahomeCatalogItem): { id: HomeFixtureId; label: string; seatY: number } | null {
  switch (cat.category) {
    case "sofa":
      return { id: "sofa", label: cat.name || "沙发", seatY: 0.45 };
    case "bed":
      return { id: "bed", label: cat.name || "床", seatY: 0.56 };
    case "chair":
    case "stool":
    case "armchair":
      return { id: "chair", label: cat.name || "座椅", seatY: 0.46 };
    case "desk":
    case "dining_table":
      return { id: "desk", label: cat.name || "桌台", seatY: 0.48 };
    case "bathtub":
    case "toilet":
    case "bathroom_vanity":
      return { id: "bath", label: cat.name || "卫浴", seatY: 0.48 };
    case "kitchen_cabinet":
    case "stove":
    case "coffee_machine":
    case "counter":
    case "bar":
      return { id: "kitchen", label: cat.name || "吧台/厨房", seatY: 0.5 };
    case "tv":
    case "tv_unit":
      return { id: "tv", label: cat.name || "影音", seatY: 0.48 };
    default:
      if (cat.id.includes("bar") || cat.id.includes("coffee") || cat.id.includes("espresso") || cat.id.includes("cake") || cat.id.includes("bakery")) {
        return { id: "kitchen", label: cat.name || "咖啡吧台", seatY: 0.5 };
      }
      return null;
  }
}

// ── Main unified 1:1 builder ─────────────────────────────────────────────────
export function buildZhuyahomeShowcaseScene(opts: BuildZhuyahomeOptions): BuildZhuyahomeResult {
  const {
    showcase,
    onlyFloor,
    includeRoof = true,
    includeGround = true,
    collectPhysics = false,
    includeFurniture = true,
    onlyFurniture = false,
    onAssetLoaded,
  } = opts;

  const group = new THREE.Group();
  group.name = `zhuyahome_showcase_${showcase.id}`;
  const bounds = getShowcaseBounds(showcase);
  const colliders: ShowcaseBoxCollider[] = [];
  const ramps: ShowcaseWalkableRamp[] = [];
  const fixtures: ShowcaseFixturePoint[] = [];
  const animatedDoors: ShowcaseAnimatedDoor[] = [];
  const floorFurnitureGroups: THREE.Group[] = [];
  const roomFurnitureBuckets: ShowcaseRoomFurnitureBucket[] = [];
  let disposed = false;

  const woodDoorMat = new THREE.MeshStandardMaterial({ color: "#6E5541", roughness: 0.54, metalness: 0.04, envMapIntensity: 0.95 });
  const woodDoorTrimMat = new THREE.MeshStandardMaterial({ color: "#544030", roughness: 0.60, envMapIntensity: 0.8 });
  const woodDoorFrameMat = new THREE.MeshStandardMaterial({ color: "#DDD9D2", roughness: 0.56, envMapIntensity: 0.7 });
  const barnDoorMat = new THREE.MeshStandardMaterial({ color: "#4E3A2B", roughness: 0.64, envMapIntensity: 0.8 });
  const ironMat = new THREE.MeshStandardMaterial({ color: "#22262C", roughness: 0.30, metalness: 0.82, envMapIntensity: 1.35 });
  const brassMat = new THREE.MeshStandardMaterial({ color: "#B89B62", roughness: 0.24, metalness: 0.88, envMapIntensity: 1.45 });
  const steelPullMat = new THREE.MeshStandardMaterial({ color: "#C5CBD3", roughness: 0.20, metalness: 0.90, envMapIntensity: 1.45 });
  const shutterMat = new THREE.MeshStandardMaterial({ color: "#6F7680", roughness: 0.42, metalness: 0.52, envMapIntensity: 1.1 });
  const sillMat = new THREE.MeshStandardMaterial({ color: "#D6D2CA", roughness: 0.48, metalness: 0.06, envMapIntensity: 0.9 });
  // Never cast expensive real-time shadow maps on dozens of indoor furniture props (eliminates 80+ shadow passes!)
  const castFurnitureShadows = false;

  const ext = showcase.exterior;
  const plasterBump = getWallPlasterBumpTexture();
  const wallMat = new THREE.MeshStandardMaterial({
    color: ext.wallColor,
    roughness: 0.84,
    metalness: 0.02,
    bumpMap: plasterBump,
    bumpScale: 0.005,
    envMapIntensity: 0.55,
  });
  const frameMat = new THREE.MeshStandardMaterial({ color: ext.windowFrameColor, roughness: 0.28, metalness: 0.72, envMapIntensity: 1.3 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: ext.glassColor,
    roughness: 0.05,
    metalness: 0.10,
    reflectivity: 0.95,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.75,
    transparent: true,
    opacity: 0.30,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const slabMat = new THREE.MeshStandardMaterial({ color: "#6A6E74", roughness: 0.76, metalness: 0.06, envMapIntensity: 0.75 });
  const soffitMat = new THREE.MeshStandardMaterial({ color: "#4D3727", roughness: 0.60, metalness: 0.04, envMapIntensity: 0.85 });

  // 1. Exterior stone plaza ground
  if (includeGround) {
    const plaza = new THREE.Mesh(
      new THREE.PlaneGeometry(66, 66),
      new THREE.MeshStandardMaterial({ map: getPlazaTexture(), roughness: 0.88, metalness: 0.02 }),
    );
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.set(0, -0.02, 0);
    plaza.receiveShadow = true;
    group.add(plaza);
  }

  // 2. Build each floor
  const floorIndices = onlyFloor != null ? [onlyFloor] : showcase.floors.map((_, i) => i);
  const WALL_T = 0.14;
  const WALL_H = ZHUYAHOME_CLEAR_H; // 2.80m

  for (const fi of floorIndices) {
    const floorRooms = showcase.floors[fi];
    if (!floorRooms || !floorRooms.length) continue;
    const baseY = fi * ZHUYAHOME_FLOOR_H;
    const floorGroup = new THREE.Group();
    floorGroup.name = `floor_${fi}`;
    group.add(floorGroup);

    if (!onlyFurniture) {
    // 2a. Room floors (exact polygons & rectangles)
    // Sort largest-first so inner rooms (like Office core rooms inside living) sit slightly above living without z-fighting
    const sortedRooms = [...floorRooms].sort((a, b) => b.w * b.d - a.w * a.d);
    sortedRooms.forEach((rm, rIdx) => {
      if (rm.id === "stair" && fi > 0) return; // Stairwell opening on 2F/3F stays open!
      const isTile = isTileFloorRoom(rm);
      const col = rm.floorColor || (isTile ? "#E6E4DF" : "#C8A882");
      const tex = getFloorTexture(col, isTile);
      const bump = getFloorBumpTexture(isTile);
      const floorMat = new THREE.MeshStandardMaterial({
        map: tex,
        bumpMap: bump,
        bumpScale: isTile ? 0.012 : 0.014,
        color: "#ffffff",
        roughness: isTile ? 0.30 : 0.48,
        metalness: isTile ? 0.06 : 0.02,
        envMapIntensity: isTile ? 1.15 : 0.85,
      });

      const shape = new THREE.Shape();
      if (rm.poly && rm.poly.length >= 3) {
        rm.poly.forEach(([px, py], idx) => {
          const [wx, wz] = cmToWorldXZ(rm.x + px, rm.y + py, bounds);
          // ShapeGeometry is in XY, rotated -PI/2 around X -> (x, y) maps to (x, -y) in XZ!
          if (idx === 0) shape.moveTo(wx, -wz);
          else shape.lineTo(wx, -wz);
        });
        shape.closePath();
      } else {
        const [x0, z0] = cmToWorldXZ(rm.x, rm.y, bounds);
        const [x1, z1] = cmToWorldXZ(rm.x + rm.w, rm.y + rm.d, bounds);
        shape.moveTo(x0, -z0);
        shape.lineTo(x1, -z0);
        shape.lineTo(x1, -z1);
        shape.lineTo(x0, -z1);
        shape.closePath();
      }

      const geo = new THREE.ShapeGeometry(shape);
      const mesh = new THREE.Mesh(geo, floorMat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = baseY + 0.004 + rIdx * 0.002;
      mesh.receiveShadow = true;
      floorGroup.add(mesh);

      // Physics floor slab for upper floors (2F & 3F rooftop)
      if (collectPhysics && fi > 0) {
        const [x0, z0] = cmToWorldXZ(rm.x, rm.y, bounds);
        const [x1, z1] = cmToWorldXZ(rm.x + rm.w, rm.y + rm.d, bounds);
        colliders.push({
          cx: (x0 + x1) / 2,
          cy: baseY - 0.10,
          cz: (z0 + z1) / 2,
          hx: (x1 - x0) / 2,
          hy: 0.10,
          hz: (z1 - z0) / 2,
          label: `floor_${fi}_${rm.id}`,
        });
      }
    });

    // For 3F rooftop on villas, add full rooftop terrace floor slab (excluding stairwell)
    if (fi === 2 && (showcase.id === "villa_pbr" || showcase.id === "villa_glass")) {
      const [mx0, mz0] = cmToWorldXZ(bounds.mainMinXCm, bounds.mainMinYCm, bounds);
      const [mx1, mz1] = cmToWorldXZ(bounds.mainMaxXCm, bounds.mainMaxYCm, bounds);
      const stairRm = floorRooms.find((r) => r.id === "stair");
      const roofTileMat = new THREE.MeshStandardMaterial({ map: getPlazaTexture(), color: "#D6D3CC", roughness: 0.82 });
      const addRoofPatch = (ax: number, az: number, bx: number, bz: number) => {
        const pw = bx - ax;
        const pd = bz - az;
        if (pw <= 0.05 || pd <= 0.05) return;
        const m = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.20, pd), roofTileMat);
        m.position.set((ax + bx) / 2, baseY - 0.10, (az + bz) / 2);
        m.receiveShadow = true;
        floorGroup.add(m);
        if (collectPhysics) {
          colliders.push({ cx: (ax + bx) / 2, cy: baseY - 0.10, cz: (az + bz) / 2, hx: pw / 2, hy: 0.10, hz: pd / 2, label: "rooftop_slab" });
        }
      };
      if (stairRm) {
        const [sx0, sz0] = cmToWorldXZ(stairRm.x, stairRm.y, bounds);
        const [sx1, sz1] = cmToWorldXZ(stairRm.x + stairRm.w, stairRm.y + stairRm.d, bounds);
        addRoofPatch(mx0, mz0, sx0, mz1); // West main terrace
        addRoofPatch(sx0, sz1, sx1, mz1); // South of stairwell
      } else {
        addRoofPatch(mx0, mz0, mx1, mz1);
      }

      // Rooftop glass perimeter railing for villa_glass
      if (ext.rooftopGlassRailing) {
        const railH = 1.05;
        const addGlassRail = (ax: number, az: number, bx: number, bz: number) => {
          const len = Math.hypot(bx - ax, bz - az);
          const ang = Math.atan2(bz - az, bx - ax);
          const pane = new THREE.Mesh(new THREE.BoxGeometry(len, railH, 0.03), glassMat);
          pane.position.set((ax + bx) / 2, baseY + railH / 2, (az + bz) / 2);
          pane.rotation.y = -ang;
          floorGroup.add(pane);
          const cap = new THREE.Mesh(new THREE.BoxGeometry(len, 0.04, 0.05), frameMat);
          cap.position.set((ax + bx) / 2, baseY + railH, (az + bz) / 2);
          cap.rotation.y = -ang;
          floorGroup.add(cap);
          if (collectPhysics) {
            const isX = Math.abs(bx - ax) >= Math.abs(bz - az);
            colliders.push({
              cx: (ax + bx) / 2,
              cy: baseY + railH / 2,
              cz: (az + bz) / 2,
              hx: isX ? len / 2 : 0.06,
              hy: railH / 2,
              hz: isX ? 0.06 : len / 2,
              label: "rooftop_rail",
            });
          }
        };
        addGlassRail(mx0, mz0, mx1, mz0);
        addGlassRail(mx0, mz1, mx1, mz1);
        addGlassRail(mx0, mz0, mx0, mz1);
        addGlassRail(mx1, mz0, mx1, mz1);
      }
    }

    // 2b. Inter-floor structural slab (solid 2F floor/1F ceiling with real NE stairwell cutout!)
    if (fi === 1) {
      const [mx0, mz0] = cmToWorldXZ(bounds.mainMinXCm, bounds.mainMinYCm, bounds);
      const [mx1, mz1] = cmToWorldXZ(bounds.mainMaxXCm, bounds.mainMaxYCm, bounds);
      const bandT = 0.20;
      const slabUnderMat = new THREE.MeshStandardMaterial({ color: "#F6F4EE", roughness: 0.84 });
      const stairRm = floorRooms.find((r) => r.id === "stair");
      const addFloorSlab = (ax: number, az: number, bx: number, bz: number) => {
        const pw = bx - ax;
        const pd = bz - az;
        if (pw <= 0.05 || pd <= 0.05) return;
        const m = new THREE.Mesh(new THREE.BoxGeometry(pw, bandT, pd), slabUnderMat);
        m.position.set((ax + bx) / 2, baseY - bandT / 2 - 0.004, (az + bz) / 2);
        m.receiveShadow = true;
        floorGroup.add(m);
      };
      if (stairRm) {
        const [sx0, sz0] = cmToWorldXZ(stairRm.x, stairRm.y, bounds);
        const [sx1, sz1] = cmToWorldXZ(stairRm.x + stairRm.w, stairRm.y + stairRm.d, bounds);
        addFloorSlab(mx0, mz0, sx0, mz1); // West main 2F slab
        addFloorSlab(sx0, sz1, sx1, mz1); // South of stairwell
      } else {
        addFloorSlab(mx0, mz0, mx1, mz1);
      }

      const bandW = mx1 - mx0 + 0.16;
      const bandD = mz1 - mz0 + 0.16;
      const bandMat = new THREE.MeshStandardMaterial({ color: ext.roofSlabColor, roughness: 0.65 });
      // Perimeter slab trim around 2F floor line
      const addBand = (cx: number, cz: number, bw: number, bd: number) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bandT, bd), bandMat);
        m.position.set(cx, baseY - bandT / 2, cz);
        m.castShadow = true;
        m.receiveShadow = true;
        floorGroup.add(m);
      };
      const midX = (mx0 + mx1) / 2, midZ = (mz0 + mz1) / 2;
      addBand(midX, mz0, bandW, 0.22);
      addBand(midX, mz1, bandW, 0.22);
      addBand(mx0, midZ, 0.22, bandD);
      addBand(mx1, midZ, 0.22, bandD);
    }

    // 2c. Walls (deduplicated per floor, with real door & window cutouts + glass curtain walls)
    const builtEdges = new Set<string>();
    for (const rm of floorRooms) {
      if (rm.id === "pergola") continue; // Pergola has no walls
      const edges = getRoomEdges(rm);
      for (const edge of edges) {
        // Canonical undirected key rounded to 10cm
        const pA = `${Math.round(edge.ax / 10)},${Math.round(edge.ay / 10)}`;
        const pB = `${Math.round(edge.bx / 10)},${Math.round(edge.by / 10)}`;
        const key = pA < pB ? `${pA}|${pB}` : `${pB}|${pA}`;
        if (builtEdges.has(key)) continue;
        builtEdges.add(key);

        const lenCm = Math.hypot(edge.bx - edge.ax, edge.by - edge.ay);
        if (lenCm < 15) continue;
        const ux = (edge.bx - edge.ax) / lenCm;
        const uy = (edge.by - edge.ay) / lenCm;
        const angle = Math.atan2(uy, ux); // angle in XZ
        const isExt = isExteriorEdge(edge, floorRooms);
        const isOfficeGlassPartition =
          !isExt &&
          showcase.id === "set_office" &&
          (rm.id === "dining" || rm.id === "master" || rm.id === "kitchen" || rm.id === "custom2" || rm.id === "closet");
        const useCurtainWall = (isExt && isGlassBayRoom(rm, showcase)) || isOfficeGlassPartition;
        const openings = collectEdgeOpenings(edge, floorRooms);

        const placeBox = (
          tStartCm: number,
          tEndCm: number,
          yBottom: number,
          yTop: number,
          thickness: number,
          mat: THREE.Material,
          addPhysics: boolean,
        ) => {
          const segLenM = (tEndCm - tStartCm) / 100;
          const segHM = yTop - yBottom;
          if (segLenM < 0.04 || segHM < 0.04) return;
          const midTCm = (tStartCm + tEndCm) / 2;
          const cxCm = edge.ax + ux * midTCm;
          const cyCm = edge.ay + uy * midTCm;
          const [wx, wz] = cmToWorldXZ(cxCm, cyCm, bounds);
          const cy = baseY + (yBottom + yTop) / 2;
          const m = new THREE.Mesh(new THREE.BoxGeometry(segLenM, segHM, thickness), mat);
          m.position.set(wx, cy, wz);
          m.rotation.y = -angle;
          // In walkable mode, only exterior shell walls cast shadows (cuts indoor shadow-map rasterization >80% for 60+ FPS!)
          m.castShadow = mat !== glassMat && (castFurnitureShadows || isExt);
          m.receiveShadow = true;
          floorGroup.add(m);

          if (collectPhysics && addPhysics && yBottom < 1.85) {
            const isAxisX = Math.abs(ux) >= Math.abs(uy);
            colliders.push({
              cx: wx,
              cy,
              cz: wz,
              hx: isAxisX ? segLenM / 2 : thickness / 2,
              hy: segHM / 2,
              hz: isAxisX ? thickness / 2 : segLenM / 2,
              label: `wall_${rm.id}`,
            });
          }
        };

        // Partition edge into solid/curtain spans & opening spans
        let cursor = 0;
        const spans: Array<{ t0: number; t1: number; op?: OpeningInterval }> = [];
        for (const op of openings) {
          if (op.t0 > cursor + 2) spans.push({ t0: cursor, t1: op.t0 });
          spans.push({ t0: op.t0, t1: op.t1, op });
          cursor = op.t1;
        }
        if (cursor < lenCm - 2) spans.push({ t0: cursor, t1: lenCm });

        for (const sp of spans) {
          if (!sp.op) {
            if (useCurtainWall) {
              // Full-height transparent glass curtain wall with black aluminum mullions & horizontal transom bar
              placeBox(sp.t0, sp.t1, 0.05, WALL_H - 0.05, 0.036, glassMat, true);
              placeBox(sp.t0, sp.t1, 0, 0.06, 0.09, frameMat, false);
              placeBox(sp.t0, sp.t1, 2.15, 2.20, 0.085, frameMat, false);
              placeBox(sp.t0, sp.t1, WALL_H - 0.06, WALL_H, 0.09, frameMat, false);
              const mullionStepCm = 150;
              const nM = Math.max(1, Math.round((sp.t1 - sp.t0) / mullionStepCm));
              for (let mi = 0; mi <= nM; mi++) {
                const mt = sp.t0 + (mi / nM) * (sp.t1 - sp.t0);
                placeBox(Math.max(sp.t0, mt - 2.5), Math.min(sp.t1, mt + 2.5), 0, WALL_H, 0.09, frameMat, false);
              }
            } else {
              // Solid wall
              placeBox(sp.t0, sp.t1, 0, WALL_H, WALL_T, wallMat, true);
            }
          } else if (sp.op.kind === "door") {
            const dh = Math.min(WALL_H - 0.10, sp.op.topCm / 100);
            const dw = (sp.t1 - sp.t0) / 100;
            const style = sp.op.style || (useCurtainWall ? "glass_swing" : "wood_panel");
            // Lintel above door (passable below!)
            placeBox(sp.t0, sp.t1, dh, WALL_H, useCurtainWall ? 0.09 : WALL_T, useCurtainWall ? frameMat : wallMat, false);

            // Build real 3D styled door unit anchored at the doorway center
            const midTCm = (sp.t0 + sp.t1) / 2;
            const cxCm = edge.ax + ux * midTCm;
            const cyCm = edge.ay + uy * midTCm;
            const [dwx, dwz] = cmToWorldXZ(cxCm, cyCm, bounds);
            const doorGroup = new THREE.Group();
            doorGroup.userData.dynamicDoor = true;
            doorGroup.position.set(dwx, baseY, dwz);
            doorGroup.rotation.y = -angle;
            floorGroup.add(doorGroup);

            const fMat = style === "glass_swing" || style === "roller_shutter" || useCurtainWall ? frameMat : woodDoorFrameMat;
            const fDepth = WALL_T + 0.025;
            // Door surround jambs + header
            const leftJamb = new THREE.Mesh(new THREE.BoxGeometry(0.055, dh, fDepth), fMat);
            leftJamb.position.set(-dw / 2 + 0.027, dh / 2, 0);
            doorGroup.add(leftJamb);
            const rightJamb = new THREE.Mesh(new THREE.BoxGeometry(0.055, dh, fDepth), fMat);
            rightJamb.position.set(dw / 2 - 0.027, dh / 2, 0);
            doorGroup.add(rightJamb);
            const topJamb = new THREE.Mesh(new THREE.BoxGeometry(dw, 0.055, fDepth), fMat);
            topJamb.position.set(0, dh - 0.027, 0);
            doorGroup.add(topJamb);

            const clearW = Math.max(0.4, dw - 0.11);
            const clearH = Math.max(1.6, dh - 0.055);

            if (style === "roller_shutter") {
              const leaf = new THREE.Group();
              const panel = new THREE.Mesh(new THREE.BoxGeometry(clearW, clearH, 0.045), shutterMat);
              panel.position.set(0, clearH / 2, 0);
              panel.castShadow = true;
              panel.receiveShadow = true;
              leaf.add(panel);
              for (let si = 1; si <= 7; si++) {
                const slat = new THREE.Mesh(new THREE.BoxGeometry(clearW - 0.02, 0.016, 0.055), ironMat);
                slat.position.set(0, (si / 8) * clearH, 0);
                leaf.add(slat);
              }
              doorGroup.add(leaf);
              animatedDoors.push({ kind: "roll_y", x: dwx, y: baseY, z: dwz, doorW: clearW, doorH: clearH, leafA: leaf, progress: 0 });
            } else if (style === "sliding_barn") {
              // Overhead black iron barn track
              const track = new THREE.Mesh(new THREE.BoxGeometry(dw * 1.95, 0.055, 0.04), ironMat);
              track.position.set(dw * 0.35, dh + 0.07, 0.09);
              doorGroup.add(track);
              const leaf = new THREE.Group();
              const panel = new THREE.Mesh(new THREE.BoxGeometry(dw + 0.06, dh + 0.02, 0.045), barnDoorMat);
              panel.position.set(0, dh / 2, 0.09);
              panel.castShadow = true;
              panel.receiveShadow = true;
              leaf.add(panel);
              for (const r of [0.22, 0.50, 0.78]) {
                const strap = new THREE.Mesh(new THREE.BoxGeometry(dw + 0.04, 0.03, 0.055), ironMat);
                strap.position.set(0, dh * r, 0.09);
                leaf.add(strap);
              }
              // Roller hangers + handle
              for (const hx of [-dw * 0.32, dw * 0.32]) {
                const hanger = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.06), ironMat);
                hanger.position.set(hx, dh + 0.03, 0.09);
                leaf.add(hanger);
              }
              const handle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.28, 0.05), ironMat);
              handle.position.set(-dw * 0.38, dh * 0.46, 0.12);
              leaf.add(handle);
              doorGroup.add(leaf);
              animatedDoors.push({ kind: "slide_x", x: dwx, y: baseY, z: dwz, doorW: clearW, doorH: clearH, leafA: leaf, progress: 0 });
            } else if (style === "glass_swing" || style === "french_double" || clearW >= 1.35) {
              // Twin hinged glass swing doors with dark aluminum stiles & brushed-steel vertical pull bars
              const lw = clearW / 2 - 0.008;
              const buildGlassLeaf = (dir: 1 | -1) => {
                const pivot = new THREE.Group();
                pivot.position.set(dir === 1 ? -clearW / 2 : clearW / 2, 0, 0);
                const pane = new THREE.Mesh(new THREE.BoxGeometry(lw - 0.04, clearH - 0.06, 0.018), glassMat);
                pane.position.set(dir * (lw / 2), clearH / 2, 0);
                pivot.add(pane);
                // Stiles & rails
                const sOuter = new THREE.Mesh(new THREE.BoxGeometry(0.045, clearH, 0.045), frameMat);
                sOuter.position.set(dir * 0.022, clearH / 2, 0);
                pivot.add(sOuter);
                const sInner = new THREE.Mesh(new THREE.BoxGeometry(0.045, clearH, 0.045), frameMat);
                sInner.position.set(dir * (lw - 0.022), clearH / 2, 0);
                pivot.add(sInner);
                for (const ry of [0.03, clearH - 0.03]) {
                  const rail = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.06, 0.045), frameMat);
                  rail.position.set(dir * (lw / 2), ry, 0);
                  pivot.add(rail);
                }
                // Vertical stainless steel pull handle on both sides
                for (const hz of [-0.045, 0.045]) {
                  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.42, 10), steelPullMat);
                  bar.position.set(dir * (lw - 0.08), clearH * 0.46, hz);
                  pivot.add(bar);
                }
                doorGroup.add(pivot);
                return pivot;
              };
              const leafL = buildGlassLeaf(1);
              const leafR = buildGlassLeaf(-1);
              animatedDoors.push({ kind: "swing_double", x: dwx, y: baseY, z: dwz, doorW: clearW, doorH: clearH, leafA: leafL, leafB: leafR, progress: 0 });
            } else {
              // Single hinged wood panel interior door (with brass lever handle on both sides)
              const pivot = new THREE.Group();
              pivot.position.set(-clearW / 2, 0, 0);
              const panel = new THREE.Mesh(new THREE.BoxGeometry(clearW - 0.008, clearH - 0.01, 0.042), woodDoorMat);
              panel.position.set(clearW / 2, clearH / 2, 0);
              panel.castShadow = true;
              panel.receiveShadow = true;
              pivot.add(panel);
              // Subtle recessed decorative trim on both faces
              const trim = new THREE.Mesh(new THREE.BoxGeometry(clearW * 0.72, clearH * 0.78, 0.048), woodDoorTrimMat);
              trim.position.set(clearW / 2, clearH / 2, 0);
              pivot.add(trim);
              for (const hz of [-0.036, 0.036]) {
                const lever = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.022, 0.025), brassMat);
                lever.position.set(clearW - 0.11, clearH * 0.46, hz);
                pivot.add(lever);
              }
              doorGroup.add(pivot);
              animatedDoors.push({ kind: "swing_single", x: dwx, y: baseY, z: dwz, doorW: clearW, doorH: clearH, leafA: pivot, progress: 0 });
            }
          } else {
            // Window opening
            const sillM = Math.max(0.06, sp.op.sillCm / 100);
            const topM = Math.min(WALL_H - 0.06, sp.op.topCm / 100);
            const winW = (sp.t1 - sp.t0) / 100;
            const winH = Math.max(0.25, topM - sillM);
            const midTCm = (sp.t0 + sp.t1) / 2;
            const cxCm = edge.ax + ux * midTCm;
            const cyCm = edge.ay + uy * midTCm;
            const [wwx, wwz] = cmToWorldXZ(cxCm, cyCm, bounds);

            if (useCurtainWall) {
              placeBox(sp.t0, sp.t1, 0.05, WALL_H - 0.05, 0.036, glassMat, true);
              placeBox(sp.t0, sp.t1, 0, 0.06, 0.09, frameMat, false);
              placeBox(sp.t0, sp.t1, 2.15, 2.20, 0.085, frameMat, false);
              placeBox(sp.t0, sp.t1, WALL_H - 0.06, WALL_H, 0.09, frameMat, false);
              // Awning vent frame highlighted inside curtain wall
              placeBox(sp.t0, sp.t1, sillM, sillM + 0.045, 0.095, frameMat, false);
              placeBox(sp.t0, sp.t1, topM - 0.045, topM, 0.095, frameMat, false);
              placeBox(sp.t0, sp.t0 + 4.5, sillM, topM, 0.095, frameMat, false);
              placeBox(sp.t1 - 4.5, sp.t1, sillM, topM, 0.095, frameMat, false);
            } else {
              // Sill wall below & lintel above
              placeBox(sp.t0, sp.t1, 0, sillM, WALL_T, wallMat, true);
              placeBox(sp.t0, sp.t1, topM, WALL_H, WALL_T, wallMat, false);

              // Build real recessed 3D sliding/casement window unit (matching StyledWindow.tsx)
              const winGroup = new THREE.Group();
              winGroup.position.set(wwx, baseY + sillM + winH / 2, wwz);
              winGroup.rotation.y = -angle;
              floorGroup.add(winGroup);

              const jDepth = WALL_T + 0.02;
              // Projecting window sill ledge (extends 4cm past sides & 4cm proud of wall)
              const sillMesh = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.08, 0.045, WALL_T + 0.06), sillMat);
              sillMesh.position.set(0, -winH / 2 - 0.01, 0);
              sillMesh.castShadow = true;
              sillMesh.receiveShadow = true;
              winGroup.add(sillMesh);

              // Outer aluminum frame (top, bottom, left, right)
              const topBar = new THREE.Mesh(new THREE.BoxGeometry(winW, 0.05, jDepth), frameMat);
              topBar.position.set(0, winH / 2 - 0.025, 0);
              winGroup.add(topBar);
              const botBar = new THREE.Mesh(new THREE.BoxGeometry(winW, 0.045, jDepth), frameMat);
              botBar.position.set(0, -winH / 2 + 0.022, 0);
              winGroup.add(botBar);
              const lBar = new THREE.Mesh(new THREE.BoxGeometry(0.05, winH, jDepth), frameMat);
              lBar.position.set(-winW / 2 + 0.025, 0, 0);
              winGroup.add(lBar);
              const rBar = new THREE.Mesh(new THREE.BoxGeometry(0.05, winH, jDepth), frameMat);
              rBar.position.set(winW / 2 - 0.025, 0, 0);
              winGroup.add(rBar);

              // Dual overlapping sliding glass sashes (offset in Z for authentic architectural depth!)
              const innerW = Math.max(0.2, winW - 0.10);
              const innerH = Math.max(0.2, winH - 0.095);
              const nPanes = winW >= 3.0 ? 3 : winW >= 1.1 ? 2 : 1;
              const paneW = innerW / nPanes;
              for (let pi = 0; pi < nPanes; pi++) {
                const px = -innerW / 2 + (pi + 0.5) * paneW;
                const pz = (pi % 2 === 0 ? -1 : 1) * 0.016;
                const sashGlass = new THREE.Mesh(new THREE.BoxGeometry(paneW - 0.03, innerH - 0.04, 0.012), glassMat);
                sashGlass.position.set(px, 0, pz);
                winGroup.add(sashGlass);
                // Inner sash stiles
                for (const sx of [-paneW / 2 + 0.016, paneW / 2 - 0.016]) {
                  const st = new THREE.Mesh(new THREE.BoxGeometry(0.032, innerH, 0.03), frameMat);
                  st.position.set(px + sx, 0, pz);
                  winGroup.add(st);
                }
                for (const sy of [-innerH / 2 + 0.016, innerH / 2 - 0.016]) {
                  const rl = new THREE.Mesh(new THREE.BoxGeometry(paneW, 0.032, 0.03), frameMat);
                  rl.position.set(px, sy, pz);
                  winGroup.add(rl);
                }
              }
            }
          }
        }
      }
    }

    // 2d. Exterior wallDecor signboards (e.g., YUNHENG COFFEE, 宴福楼) — mounted cleanly below roof fascia!
    for (const rm of floorRooms) {
      for (const wd of rm.wallDecor ?? []) {
        if (!wd.label) continue;
        const signW = Math.min(4.2, (rm.w / 100) * 0.36);
        const signH = 0.56;
        const signD = 0.12;
        const u = wd.u ?? 0.5;
        const [wx, wz] = cmToWorldXZ(rm.x + rm.w * u, rm.y + rm.d + 16, bounds);
        // Keep cleanly below the 2.8m roof fascia so it's 100% readable from exterior and arcade
        const sy = baseY + Math.min(WALL_H - signH / 2 - 0.16, WALL_H * (wd.v ?? 0.82));
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(signW, signH, signD),
          new THREE.MeshStandardMaterial({ color: "#141414", roughness: 0.55, metalness: 0.35 }),
        );
        box.position.set(wx, sy, wz);
        box.castShadow = true;
        floorGroup.add(box);
        const faceTex = makeSignboardTexture(wd.label);
        const face = new THREE.Mesh(
          new THREE.PlaneGeometry(signW * 0.96, signH * 0.86),
          new THREE.MeshStandardMaterial({
            map: faceTex,
            emissiveMap: faceTex,
            emissive: "#FFE7C4",
            emissiveIntensity: 0.55,
            roughness: 0.35,
          }),
        );
        face.position.set(wx, sy, wz + signD / 2 + 0.005);
        floorGroup.add(face);
      }
    }

    // 2e. Detached garage roof (for villas on 1F)
    const garageRm = floorRooms.find((r) => r.id === "garage");
    if (garageRm && includeRoof) {
      const [gx0, gz0] = cmToWorldXZ(garageRm.x, garageRm.y, bounds);
      const [gx1, gz1] = cmToWorldXZ(garageRm.x + garageRm.w, garageRm.y + garageRm.d, bounds);
      const gRoof = new THREE.Mesh(new THREE.BoxGeometry(gx1 - gx0 + 0.35, 0.16, gz1 - gz0 + 0.35), slabMat);
      gRoof.position.set((gx0 + gx1) / 2, baseY + WALL_H + 0.08, (gz0 + gz1) / 2);
      gRoof.castShadow = true;
      gRoof.receiveShadow = true;
      floorGroup.add(gRoof);
    }
    } // end if (!onlyFurniture)

    // 2f. Furniture & Staircase placement (1:1 exact coordinates & GLBs!)
    const floorFurnGroup = new THREE.Group();
    floorFurnGroup.name = `floor_${fi}_furniture`;
    floorGroup.add(floorFurnGroup);
    floorFurnitureGroups[fi] = floorFurnGroup;

    for (const rm of floorRooms) {
      const [rx0, rz0] = cmToWorldXZ(rm.x, rm.y, bounds);
      const [rx1, rz1] = cmToWorldXZ(rm.x + rm.w, rm.y + rm.d, bounds);
      const roomFurnGroup = new THREE.Group();
      roomFurnGroup.name = `floor_${fi}_room_${rm.id}_furniture`;
      floorFurnGroup.add(roomFurnGroup);
      roomFurnitureBuckets.push({
        floorIndex: fi,
        roomId: rm.id,
        minX: Math.min(rx0, rx1),
        maxX: Math.max(rx0, rx1),
        minZ: Math.min(rz0, rz1),
        maxZ: Math.max(rz0, rz1),
        group: roomFurnGroup,
      });
      for (const placed of rm.items) {
        // Staircase handled as walkable physical U-staircase (stays on floorGroup, never culled)
        if (placed.furnitureId === "staircase-u-shaped") {
          if (!onlyFurniture) {
            buildUStaircase(rm, baseY, bounds, floorGroup, colliders, ramps, collectPhysics);
          }
          continue;
        }
        // Outdoor street shells skip downloading/cloning heavy interior GLB furniture until player enters!
        if (!includeFurniture) continue;

        const cat = ZHUYAHOME_CATALOG[placed.furnitureId];
        if (!cat) continue;

        const targetW = Math.max(0.05, cat.w * (placed.scaleW ?? 1));
        const targetD = Math.max(0.05, cat.d * (placed.scaleD ?? 1));
        const targetH = Math.max(0.05, cat.h * (placed.scaleH ?? 1));

        const [rawWx, rawWz] = cmToWorldXZ(rm.x + placed.x, rm.y + placed.z, bounds);
        const rotRad = ((placed.rotation ?? 0) * Math.PI) / 180;
        // Pull wall-mounted curved TVs 22cm forward into the room so the deep concave screen stands 100% clear in front of thick walls!
        const wallClrM = cat.category === "tv" || cat.id.includes("tv") ? 0.22 : 0;
        const wx = rawWx + Math.sin(rotRad) * wallClrM;
        const wz = rawWz + Math.cos(rotRad) * wallClrM;
        const isCeilingLamp =
          placed.mountCeiling ||
          (cat.category === "lamp" && (cat.id.includes("pendant") || cat.id.includes("chandelier") || cat.id.includes("ceiling")));
        const isWallArt = cat.category === "artwork" || cat.category === "exterior_wall_decor" || cat.id === "mirror-cabinet";
        const elevM = isCeilingLamp
          ? Math.max(2.08, WALL_H - Math.min(targetH, 0.68) - 0.08)
          : placed.elevationY
            ? placed.elevationY / 100
            : isWallArt
              ? 1.25
              : 0;

        // Keep doorways visually clean and 100% passable: skip loose floor clutter right in front of any door,
        // and disable solid physics colliders for any furniture encroaching within 1.55m of a doorway.
        let minDoorDist = Infinity;
        if (!placed.mountCeiling && elevM < 0.25 && cat.category !== "rug") {
          for (const ad of animatedDoors) {
            if (Math.abs(ad.y - baseY) > 0.6) continue;
            const d = Math.hypot(wx - ad.x, wz - ad.z);
            if (d < minDoorDist) minDoorDist = d;
          }
          const isDoorClutter =
            cat.category === "plant" ||
            cat.category === "decor" ||
            cat.category === "storage" ||
            cat.category === "pet" ||
            cat.category === "toy" ||
            cat.category === "floor_lamp" ||
            cat.category === "bath_accessory" ||
            (cat.category === "appliance" && Math.max(targetW, targetD) < 0.75);
          if (isDoorClutter && minDoorDist < 1.15) {
            continue;
          }
        }

        const holder = new THREE.Group();
        holder.position.set(wx, baseY + elevM + (cat.yOffset || 0), wz);
        holder.rotation.y = rotRad;
        if (placed.mirrorX) holder.scale.x = -1;
        if (placed.mirrorZ) holder.scale.z = -1;
        roomFurnGroup.add(holder);

        // Register interactive [E] fixture for floor-standing interactive furniture
        if (collectPhysics && !placed.mountCeiling && elevM < 0.25) {
          const fx = classifyFixture(cat);
          if (fx) {
            fixtures.push({
              id: fx.id,
              label: fx.label,
              x: wx,
              y: baseY,
              z: wz,
              seatYaw: rotRad,
              seatY: baseY + fx.seatY,
              radius: Math.max(1.25, Math.max(targetW, targetD) * 0.72),
            });
          }
        }

        // Register Rapier solid collider for substantial floor-standing furniture
        const skipCollider =
          minDoorDist < 1.55 ||
          placed.mountCeiling ||
          elevM > 0.25 ||
          cat.category === "rug" ||
          cat.category === "artwork" ||
          cat.category === "curtain" ||
          cat.category === "lamp" ||
          cat.category === "exterior_wall_decor" ||
          cat.category === "outdoor_hardscape" ||
          targetH < 0.32 ||
          Math.max(targetW, targetD) < 0.36;

        if (collectPhysics && !skipCollider) {
          const rot90 = Math.abs(Math.round((placed.rotation ?? 0) / 90)) % 2 === 1;
          const colW = (rot90 ? targetD : targetW) * 0.86;
          const colD = (rot90 ? targetW : targetD) * 0.86;
          colliders.push({
            cx: wx,
            cy: baseY + targetH / 2,
            cz: wz,
            hx: colW / 2,
            hy: targetH / 2,
            hz: colD / 2,
            label: `furn_${cat.id}`,
          });
        }

        const isUltraHeavySmallProp = Boolean(
          cat.glbUrl &&
          /shoe_rack|curtain_brown_modern|brown_curtain_with_shear|utensils|tropic_flowers|camera_exakta|toy_robot|tape_recorder|garden_urn|sport_touring_motorcycle_highpoly/i.test(
            cat.glbUrl,
          ),
        );
        if (cat.glbUrl && !isUltraHeavySmallProp) {
          const glbUrl = cat.glbUrl;
          void loadCachedGlb(glbUrl).then((srcScene) => {
            if (disposed || !srcScene) return;
            let rawTris = 0;
            srcScene.traverse((o) => {
              if (o instanceof THREE.Mesh && o.geometry) {
                const g = o.geometry;
                rawTris += g.index ? g.index.count / 3 : (g.attributes.position ? g.attributes.position.count / 3 : 0);
              }
            });
            if (rawTris > 45000) return;
            const clone = srcScene.clone(true);
            const wantsReceiveShadow =
              castFurnitureShadows ||
              cat.category === "sofa" ||
              cat.category === "bed" ||
              cat.category === "dining_table" ||
              cat.category === "coffee_table" ||
              cat.category === "desk" ||
              cat.category === "rug" ||
              cat.category === "kitchen_cabinet";
            clone.traverse((ch) => {
              if (ch instanceof THREE.Mesh) {
                ch.castShadow = castFurnitureShadows;
                ch.receiveShadow = wantsReceiveShadow;
                if (cat.selfLit && ch.material instanceof THREE.MeshStandardMaterial && ch.material.map) {
                  const m = ch.material.clone();
                  m.emissive = new THREE.Color("#ffffff");
                  m.emissiveMap = m.map;
                  m.emissiveIntensity = 0.85;
                  ch.material = m;
                }
              }
            });

            if (cat.preRotX) clone.rotation.x = cat.preRotX;
            if (cat.preRotZ) clone.rotation.z = cat.preRotZ;
            clone.updateMatrixWorld(true);
            const rawBox = new THREE.Box3().setFromObject(clone);
            const rawSize = new THREE.Vector3();
            const rawCenter = new THREE.Vector3();
            rawBox.getSize(rawSize);
            rawBox.getCenter(rawCenter);
            if (!(rawSize.x > 1e-4 && rawSize.y > 1e-4 && rawSize.z > 1e-4)) return;

            const preRotY = cat.rotY || 0;
            const swapXZ = Math.abs(Math.round(preRotY / (Math.PI / 2))) % 2 === 1;
            const nx = swapXZ ? rawSize.z : rawSize.x;
            const nz = swapXZ ? rawSize.x : rawSize.z;
            const trim = cat.scale || 1;

            const inner = new THREE.Group();
            inner.rotation.y = preRotY;

            if (cat.fit === "fill") {
              const kx = ((swapXZ ? targetD : targetW) / rawSize.x) * trim;
              const ky = (targetH / rawSize.y) * trim;
              const kz = ((swapXZ ? targetW : targetD) / rawSize.z) * trim;
              clone.scale.set(kx, ky, kz);
              clone.position.set(-rawCenter.x * kx, -rawBox.min.y * ky, -rawCenter.z * kz);
              inner.add(clone);
            } else if (cat.fit === "tile") {
              const s = Math.min(targetH / rawSize.y, targetD / nz) * trim;
              const modW = nx * s;
              const count = Math.max(1, Math.min(3, Math.round(targetW / Math.max(modW, 0.15))));
              for (let ti = 0; ti < count; ti++) {
                const cInst = ti === 0 ? clone : clone.clone(true);
                cInst.scale.setScalar(s);
                cInst.position.set(-rawCenter.x * s, -rawBox.min.y * s, -rawCenter.z * s);
                const tileWrap = new THREE.Group();
                tileWrap.position.x = (ti - (count - 1) / 2) * modW;
                tileWrap.add(cInst);
                inner.add(tileWrap);
              }
            } else {
              // "contain" (default)
              const s = Math.min(targetW / nx, targetH / rawSize.y, targetD / nz) * trim;
              clone.scale.setScalar(s);
              clone.position.set(-rawCenter.x * s, -rawBox.min.y * s, -rawCenter.z * s);
              inner.add(clone);
            }

            holder.add(inner);
            onAssetLoaded?.();
          });
        } else {
          // Procedural / Artwork item
          const mesh = buildProceduralItem(cat, placed, targetW, targetD, targetH);
          holder.add(mesh);
        }
      }
    }
  }

  // 3. Top roof slab, walnut soffit, parapet, and covered arcade columns
  if (includeRoof) {
    const [mx0, mz0] = cmToWorldXZ(bounds.mainMinXCm, bounds.mainMinYCm, bounds);
    const [mx1, mz1] = cmToWorldXZ(bounds.mainMaxXCm, bounds.mainMaxYCm, bounds);
    const ov = ext.roofOverhang ?? 0.15;
    const ovS = ov + (ext.roofOverhangSouthExtra ?? 0);
    const rx0 = mx0 - ov;
    const rx1 = mx1 + ov;
    const rz0 = mz0 - ov;
    const rz1 = mz1 + ovS;
    const rw = rx1 - rx0;
    const rd = rz1 - rz0;
    const rcx = (rx0 + rx1) / 2;
    const rcz = (rz0 + rz1) / 2;

    if (ext.hasRooftop && showcase.floors.length >= 3) {
      // Villa: 2F roof IS the 3F rooftop terrace (already built above); add cantilevered eave around 2F top + roof on 3F stair penthouse!
      const eaveY = 2 * ZHUYAHOME_FLOOR_H - 0.10;
      const eaveT = 0.16;
      const addEave = (ax: number, az: number, bx: number, bz: number) => {
        const w = bx - ax, d = bz - az;
        if (w <= 0.02 || d <= 0.02) return;
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, eaveT, d), slabMat);
        m.position.set((ax + bx) / 2, eaveY, (az + bz) / 2);
        m.castShadow = true;
        group.add(m);
        if (ext.woodSoffit) {
          const sof = new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, 0.03, d - 0.04), soffitMat);
          sof.position.set((ax + bx) / 2, eaveY - eaveT / 2 - 0.015, (az + bz) / 2);
          group.add(sof);
        }
      };
      // Cantilevered perimeter eaves around the rooftop terrace
      addEave(rx0, rz0, rx1, mz0);
      addEave(rx0, mz1, rx1, rz1);
      addEave(rx0, mz0, mx0, mz1);
      addEave(mx1, mz0, rx1, mz1);

      // Roof cap on the 3F stair penthouse
      const stair3 = showcase.floors[2]?.find((r) => r.id === "stair");
      if (stair3) {
        const [sx0, sz0] = cmToWorldXZ(stair3.x, stair3.y, bounds);
        const [sx1, sz1] = cmToWorldXZ(stair3.x + stair3.w, stair3.y + stair3.d, bounds);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(sx1 - sx0 + 0.4, 0.16, sz1 - sz0 + 0.4), slabMat);
        cap.position.set((sx0 + sx1) / 2, 2 * ZHUYAHOME_FLOOR_H + WALL_H + 0.08, (sz0 + sz1) / 2);
        cap.castShadow = true;
        group.add(cap);
      }
    } else {
      // Single-story commercial sets (Cafe / Office / Restaurant)
      const roofY = ZHUYAHOME_CLEAR_H + 0.09;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.18, rd), slabMat);
      roof.position.set(rcx, roofY, rcz);
      roof.castShadow = true;
      roof.receiveShadow = true;
      group.add(roof);

      if (ext.woodSoffit) {
        const soffit = new THREE.Mesh(new THREE.BoxGeometry(rw - 0.06, 0.03, rd - 0.06), soffitMat);
        soffit.position.set(rcx, roofY - 0.105, rcz);
        group.add(soffit);
      }

      if (ext.parapetHeight > 0.02) {
        const ph = ext.parapetHeight;
        const pMat = new THREE.MeshStandardMaterial({ color: ext.wallColor, roughness: 0.8 });
        const pt = 0.16;
        const addP = (cx: number, cz: number, pw: number, pd: number) => {
          const p = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, pd), pMat);
          p.position.set(cx, roofY + 0.09 + ph / 2, cz);
          p.castShadow = true;
          group.add(p);
        };
        addP(rcx, rz0 + pt / 2, rw, pt);
        addP(rcx, rz1 - pt / 2, rw, pt);
        addP(rx0 + pt / 2, rcz, pt, rd);
        addP(rx1 - pt / 2, rcz, pt, rd);
      }

      // Covered arcade columns along south patio edge for Cafe & Restaurant
      if (showcase.id === "set_cafe" || showcase.id === "set_restaurant") {
        const colCount = showcase.id === "set_restaurant" ? 7 : 4;
        for (let i = 0; i < colCount; i++) {
          const cx = mx0 + 0.25 + (i / (colCount - 1)) * (mx1 - mx0 - 0.50);
          const col = new THREE.Mesh(new THREE.BoxGeometry(0.14, ZHUYAHOME_CLEAR_H, 0.14), frameMat);
          col.position.set(cx, ZHUYAHOME_CLEAR_H / 2, mz1 - 0.14);
          col.castShadow = true;
          group.add(col);
        }
      }
    }
  }

  // Merge static architectural BoxGeometry meshes (walls, window frames, mullions, glass, stairs, slabs, roof)
  // by shared material so ~400+ per-building draw calls collapse into ~8 single GPU draw calls (huge indoor FPS boost!).
  group.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const buckets = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; castShadow: boolean; receiveShadow: boolean }>();
  const toRemove: THREE.Mesh[] = [];
  const collectStatic = (node: THREE.Object3D) => {
    if (node.userData.dynamicDoor || node.name.endsWith("_furniture")) return;
    if (node instanceof THREE.Mesh && node.geometry instanceof THREE.BoxGeometry && !Array.isArray(node.material)) {
      const mat = node.material;
      const g = node.geometry.clone();
      const relMat = new THREE.Matrix4().multiplyMatrices(invRoot, node.matrixWorld);
      g.applyMatrix4(relMat);
      let b = buckets.get(mat);
      if (!b) {
        b = { geos: [], castShadow: false, receiveShadow: false };
        buckets.set(mat, b);
      }
      b.geos.push(g);
      if (node.castShadow) b.castShadow = true;
      if (node.receiveShadow) b.receiveShadow = true;
      toRemove.push(node);
      return;
    }
    for (let i = 0; i < node.children.length; i++) {
      collectStatic(node.children[i]!);
    }
  };
  collectStatic(group);
  for (const m of toRemove) {
    m.parent?.remove(m);
    m.geometry.dispose();
  }
  for (const [mat, b] of buckets.entries()) {
    if (!b.geos.length) continue;
    const merged = mergeGeometries(b.geos, false);
    for (const g of b.geos) g.dispose();
    if (!merged) continue;
    const batchMesh = new THREE.Mesh(merged, mat);
    batchMesh.castShadow = b.castShadow;
    batchMesh.receiveShadow = b.receiveShadow;
    group.add(batchMesh);
  }

  return {
    group,
    bounds,
    colliders,
    ramps,
    fixtures,
    doors: animatedDoors,
    floorFurnitureGroups,
    roomFurnitureBuckets,
    dispose: () => {
      disposed = true;
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose?.();
        }
      });
      group.clear();
    },
  };
}
