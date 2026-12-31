import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createGLTFLoader } from "../gameplay/modelLoader";
import {
  cmToWorldXZ,
  getShowcaseBounds,
  isSkippedShowcaseItem,
  ZHUYAHOME_CATALOG,
  ZHUYAHOME_CLEAR_H,
  ZHUYAHOME_FLOOR_H,
  type ShowcaseBounds,
  type ZhuyahomeCatalogItem,
  type ZhuyahomePlacedItem,
  type ZhuyahomeRoom,
  type ZhuyahomeShowcase,
} from "../data/zhuyahomeShowcases";
import type { HomeYardConfig } from "../data/homeDesignerBlueprint";
import type { HomeFixtureId } from "../gameplay/interiors";

export interface ShowcaseBoxCollider {
  cx: number;
  cy: number;
  cz: number;
  hx: number;
  hy: number;
  hz: number;
  yaw?: number;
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
  placementId?: string;
  seat?: { x: number; z: number; y: number; yaw: number; footX: number; footZ: number };
}

export interface ShowcaseAnimatedDoor {
  kind: "swing_single" | "swing_double" | "slide_x" | "roll_y" | "window_slide" | "window_casement";
  /** Door or window center in local building meters. */
  x: number;
  y: number;
  z: number;
  doorW: number;
  doorH: number;
  leafA: THREE.Group;
  leafB?: THREE.Group;
  progress: number;
  /** For manually toggled windows (0 = closed, 1 = open). */
  manualOpen?: number;
  /** Original local X of sliding sash before opening. */
  baseLeafX?: number;
}

export interface BuildZhuyahomeOptions {
  showcase: ZhuyahomeShowcase;
  /** Optional floor filter: "all" (default, builds every floor) or a single floor index (0, 1, 2). */
  onlyFloor?: number;
  /** Limit furniture loading to the selected room in the design preview. */
  onlyRoomId?: string;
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
  placementDoors?: ShowcaseAnimatedDoor[];
  seatFixtures?: ShowcaseFixturePoint[];
  /** The design preview uses its own light probe and shows complete floors. */
  studioReflectionMap?: THREE.Texture;
  /** Optional courtyard config (pool, pergola, gardenTrees + 2D-edited rects). */
  yard?: HomeYardConfig;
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
  /** Per-floor architectural shell groups so floors separated by 2+ concrete slabs can be culled indoors. */
  floorShellGroups: THREE.Group[];
  /** Per-floor furniture containers so walkable interiors can cull off-floor furniture for high FPS. */
  floorFurnitureGroups: THREE.Group[];
  /** Per-room furniture buckets so closed/distant rooms on the same floor can be culled for 60+ FPS. */
  roomFurnitureBuckets: ShowcaseRoomFurnitureBucket[];
  dispose: () => void;
}

// ── Shared GLTF + Draco + KTX2 + Meshopt loader & parsed-scene cache ─────────
let _loader: ReturnType<typeof createGLTFLoader> | null = null;
const _glbCache = new Map<string, Promise<THREE.Object3D | null>>();
const _sharedGeometry = new WeakSet<THREE.BufferGeometry>();
const _sharedMaterial = new WeakSet<THREE.Material>();
const _modelStats = new WeakMap<THREE.Object3D, number>();
const _glbQueue: Array<() => void> = [];
const _glbConsumers = new Map<string, Array<() => boolean>>();
let _glbsInFlight = 0;
let _furnitureUsers = 0;
let _purgePending = false;
const _texCache = new Map<string, THREE.Texture>();
const _textureWaiters = new Map<string, Set<() => void>>();
const _texLoader = new THREE.TextureLoader();

function getGlbLoader() {
  if (_loader) return _loader;
  _loader = createGLTFLoader();
  return _loader;
}

function mergeFurnitureParts(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const localFromWorld = root.matrixWorld.clone().invert();
  const buckets = new Map<string, THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]>();
  root.traverseVisible((object) => {
    if (!(object instanceof THREE.Mesh) || object instanceof THREE.SkinnedMesh || object instanceof THREE.InstancedMesh ||
        object.children.length || Array.isArray(object.material) || object.material.transparent ||
        !object.material.depthWrite || (object.material as THREE.MeshPhysicalMaterial).thickness > 0 ||
        object.morphTargetInfluences?.length) return;
    const geometry = object.geometry as THREE.BufferGeometry;
    if (geometry.drawRange.start !== 0 || geometry.drawRange.count !== Infinity || object.matrixWorld.determinant() <= 0) return;
    const attributes = Object.entries(geometry.attributes).sort(([a], [b]) => a.localeCompare(b));
    if (attributes.some(([, attribute]) => attribute instanceof THREE.InterleavedBufferAttribute)) return;
    const layout = attributes.map(([name, attribute]) =>
      `${name}:${attribute.itemSize}:${attribute.normalized}:${attribute.array.constructor.name}`).join(",");
    const key = `${object.material.id}:${Boolean(geometry.index)}:${layout}`;
    const entries = buckets.get(key);
    if (entries) entries.push(object);
    else buckets.set(key, [object]);
  });

  const transform = new THREE.Matrix4();
  for (const parts of buckets.values()) {
    if (parts.length < 2) continue;
    const copies = parts.map((part) => part.geometry.clone().applyMatrix4(transform.multiplyMatrices(localFromWorld, part.matrixWorld)));
    const combined = mergeGeometries(copies);
    for (const copy of copies) copy.dispose();
    if (!combined) continue;
    const merged = new THREE.Mesh(combined, parts[0]!.material);
    merged.name = parts[0]!.name;
    for (const part of parts) part.removeFromParent();
    root.add(merged);
  }
}

function loadCachedGlb(url: string, wanted: () => boolean): Promise<THREE.Object3D | null> {
  const resolved = url.startsWith("/") ? `.${url}` : url;
  let p = _glbCache.get(resolved);
  if (p) _glbConsumers.get(resolved)?.push(wanted);
  else {
    const consumers = [wanted];
    _glbConsumers.set(resolved, consumers);
    p = new Promise((resolve) => {
      _glbQueue.push(() => {
        if (_glbConsumers.get(resolved) === consumers) _glbConsumers.delete(resolved);
        if (!consumers.some((isWanted) => isWanted())) {
          if (_glbCache.get(resolved) === p) _glbCache.delete(resolved);
          resolve(null);
          _glbQueue.shift()?.();
          return;
        }
        _glbsInFlight++;
        void getGlbLoader().loadAsync(resolved).then((gltf) => {
          // Convert thin flat showcase/vitrine/escalator glass from KHR_materials_transmission
          // (which forces Three.js WebGLRenderer to double-render the ENTIRE scene into a full-screen
          // 2.0x RGBA16F transmissionRenderTarget + mipmap blur pyramid every frame!) into crisp
          // specular PBR glass matching `glassMat` and `simplifyVehicleGlass` (0 visual loss, 4x faster GPU).
          gltf.scene.traverse((node) => {
            if (!(node instanceof THREE.Mesh)) return;
            const mats = Array.isArray(node.material) ? node.material : [node.material];
            for (const mat of mats) {
              if (mat instanceof THREE.MeshPhysicalMaterial && mat.transmission > 0) {
                const tr = mat.transmission;
                mat.transmission = 0;
                mat.thickness = 0;
                mat.transparent = true;
                mat.opacity = THREE.MathUtils.clamp(1 - tr * 0.72, 0.22, 0.36);
                mat.depthWrite = false;
                mat.roughness = Math.min(0.08, mat.roughness);
                mat.envMapIntensity = Math.max(1.42, mat.envMapIntensity ?? 1.0);
                mat.needsUpdate = true;
              }
            }
          });
          if (!gltf.animations.length) mergeFurnitureParts(gltf.scene);
          let triangles = 0;
          gltf.scene.traverse((node) => {
            if (!(node instanceof THREE.Mesh)) return;
            _sharedGeometry.add(node.geometry);
            for (const material of Array.isArray(node.material) ? node.material : [node.material]) _sharedMaterial.add(material);
            triangles += (node.geometry.index?.count ?? node.geometry.getAttribute("position")?.count ?? 0) / 3;
          });
          _modelStats.set(gltf.scene, triangles);
          resolve(gltf.scene);
        }).catch((err) => {
          console.warn("[zhuyahomeBuilder] GLB load failed:", resolved, err);
          if (_glbCache.get(resolved) === p) _glbCache.delete(resolved);
          resolve(null);
        }).finally(() => { _glbsInFlight--; _glbQueue.shift()?.(); });
      });
    });
    _glbCache.set(resolved, p);
    if (_glbsInFlight < 3) _glbQueue.shift()?.();
  }
  return p;
}

function loadCachedTex(url: string, ready?: () => void, colorSpace: THREE.ColorSpace = THREE.SRGBColorSpace): THREE.Texture {
  const resolved = url.startsWith("/") ? `.${url}` : url;
  let t = _texCache.get(resolved);
  if (!t) {
    const waiters = new Set<() => void>();
    _textureWaiters.set(resolved, waiters);
    const finished = () => {
      if (_textureWaiters.get(resolved) === waiters) _textureWaiters.delete(resolved);
      for (const callback of waiters) callback();
    };
    t = _texLoader.load(resolved, finished, undefined, finished);
    t.colorSpace = colorSpace;
    _texCache.set(resolved, t);
  }
  if (ready) _textureWaiters.get(resolved)?.add(ready);
  return t;
}

/**
 * Release all cached showcase furniture GLB templates & artwork textures when the
 * player is outdoors (zero active showcase interiors mounted), handing hundreds of
 * MB of decoded geometry & uncompressed RGBA textures back to V8 GC / WebGL.
 */
export function purgeZhuyahomeCaches(): void {
  if (_furnitureUsers > 0) {
    _purgePending = true;
    return;
  }
  _purgePending = false;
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
  _textureWaiters.clear();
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

function getDoorVeneerTexture(): THREE.CanvasTexture {
  const key = "door:veneered-wood";
  const cached = _procTexCache.get(key);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#E3CBAF";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let x = 0; x < canvas.width; x++) {
    const drift = Math.sin(x * 0.18) * 8;
    ctx.strokeStyle = x % 5 === 0 ? "rgba(255,244,225,0.24)" : `rgba(95,57,25,${0.05 + (1 + Math.sin(x * 1.47)) * 0.085})`;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + drift, 160, x - drift * 0.45, 370, x + drift * 0.3, 512);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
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
  tex.repeat.set(6, 6);
  _procTexCache.set(key, tex);
  return tex;
}

function getTerracePavingTexture(): THREE.CanvasTexture {
  const key = "villa_terrace_limestone_pavers";
  const cached = _procTexCache.get(key);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#99958d";
  ctx.fillRect(0, 0, 1024, 512);
  for (let row = 0; row < 4; row++) {
    for (let col = -1; col < 5; col++) {
      const x = col * 256 + (row % 2) * 128;
      const y = row * 128;
      const tint = ((row * 13 + (col + 5) * 7) % 9) - 4;
      ctx.fillStyle = `rgb(${186 + tint},${180 + tint},${168 + tint})`;
      ctx.fillRect(x + 1, y + 1, 254, 126);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  _procTexCache.set(key, tex);
  return tex;
}

function getPoolNormalTexture(): THREE.CanvasTexture {
  const key = "villa_pool_wave_normal";
  const cached = _procTexCache.get(key);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  const size = 128;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size * Math.PI * 2, v = y / size * Math.PI * 2;
    const dx = 0.13 * Math.cos(u * 4 + v * 2) + 0.07 * Math.cos(u * 7 - v * 5);
    const dy = 0.12 * Math.cos(u * 4 + v * 2) - 0.08 * Math.cos(u * 7 - v * 5);
    const i = (y * size + x) * 4;
    image.data[i] = 128 + dx * 127;
    image.data[i + 1] = 128 + dy * 127;
    image.data[i + 2] = 250;
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 2);
  _procTexCache.set(key, texture);
  return texture;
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

function getUniqueWallEdges(rooms: ZhuyahomeRoom[]): WallEdge[] {
  const walls: WallEdge[] = [];
  for (const room of rooms) {
    if (room.id === "pergola") continue;
    for (const edge of getRoomEdges(room)) {
      const length = Math.hypot(edge.bx - edge.ax, edge.by - edge.ay);
      const ux = (edge.bx - edge.ax) / length;
      const uz = (edge.by - edge.ay) / length;
      let spans: Array<[number, number]> = [[0, length]];
      for (const other of walls) {
        const ax = other.ax - edge.ax;
        const az = other.ay - edge.ay;
        const bx = other.bx - edge.ax;
        const bz = other.by - edge.ay;
        if (Math.abs(az * ux - ax * uz) > 2 || Math.abs(bz * ux - bx * uz) > 2) continue;
        const a = ax * ux + az * uz;
        const b = bx * ux + bz * uz;
        const start = Math.min(a, b);
        const end = Math.max(a, b);
        spans = spans.flatMap(([from, to]) => {
          if (end <= from || start >= to) return [[from, to]];
          const remaining: Array<[number, number]> = [[from, start], [end, to]];
          return remaining.filter(([left, right]) => right - left >= 2);
        });
        if (!spans.length) break;
      }
      for (const [start, end] of spans) {
        walls.push({
          ...edge,
          ax: edge.ax + ux * start,
          ay: edge.ay + uz * start,
          bx: edge.ax + ux * end,
          by: edge.ay + uz * end,
        });
      }
    }
  }
  return walls;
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
    if (rm.id === "stair") {
      projectRoomOpening(rm, "S", 8, rm.w - 16, 0, 240, "door", "stair_passage");
    }
    for (const d of rm.doors) {
      if (rm.id === "stair" && d.wall === "S") continue;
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
      if (op.style === "stair_passage") prev.style = op.style;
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
  above: ZhuyahomeRoom | undefined,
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

  // The upper shaft can be deeper than the one below. Bridge the last
  // tread to the corridor, with a full-width landing to turn or descend.
  const exitZ = above ? cmToWorldXZ(above.x, above.y + above.d, bounds)[1] : z1;
  const topDepth = Math.max(0.14, exitZ - runStartZ + 0.04);
  const topZ = runStartZ + topDepth / 2 - 0.02;
  const topY = baseY + fullH + 0.018;
  const topLanding = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, 0.14, topDepth), treadMat);
  topLanding.name = "stair-upper-landing";
  topLanding.position.set(midX, topY - 0.07, topZ);
  topLanding.receiveShadow = true;
  parent.add(topLanding);
  if (collectPhysics) {
    colliders.push({ cx: midX, cy: topY - 0.07, cz: topZ,
      hx: (w - 0.06) / 2, hy: 0.07, hz: topDepth / 2, label: "stair_upper_landing" });
  }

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

  // Structural inclined stringer beams under Flight 1 & Flight 2 + mid-landing support columns
  const railLen = Math.hypot(runD, halfH);
  const railPitch = Math.atan2(halfH, runD);
  const stringer1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, railLen), riserMat);
  stringer1.position.set(f1X, baseY + halfH / 2 - 0.14, (runStartZ + runEndZ) / 2);
  stringer1.rotation.x = railPitch;
  stringer1.receiveShadow = true;
  parent.add(stringer1);

  const stringer2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, railLen), riserMat);
  stringer2.position.set(f2X, baseY + halfH * 1.5 - 0.14, (runStartZ + runEndZ) / 2);
  stringer2.rotation.x = -railPitch;
  stringer2.receiveShadow = true;
  parent.add(stringer2);

  // Two vertical structural support columns holding up the mid-landing from floor to landing underside
  for (const colX of [x0 + 0.14, x1 - 0.14]) {
    const colH = Math.max(0.2, halfH - 0.12);
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.10, colH, 0.10), riserMat);
    col.position.set(colX, baseY + colH / 2, runEndZ - 0.06);
    col.castShadow = true;
    col.receiveShadow = true;
    parent.add(col);
  }

  // Handrails anchored directly over the inner edges of Flight 1 & Flight 2 + balusters + newel posts + U-turn connector
  const railH = 0.90;
  const f1RailX = f1X + flightW / 2 - 0.03;
  const f2RailX = f2X - flightW / 2 + 0.03;

  const r1 = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.05, railLen + 0.04), railMat);
  r1.position.set(f1RailX, baseY + halfH / 2 + railH, (runStartZ + runEndZ) / 2);
  r1.rotation.x = railPitch;
  parent.add(r1);

  const r2 = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.05, railLen + 0.04), railMat);
  r2.position.set(f2RailX, baseY + halfH * 1.5 + railH, (runStartZ + runEndZ) / 2);
  r2.rotation.x = -railPitch;
  parent.add(r2);

  // Horizontal U-turn handrail bar connecting Flight 1 top to Flight 2 bottom at the mid-landing
  const bridgeW = Math.max(0.08, Math.abs(f2RailX - f1RailX) + 0.045);
  const midRailBridge = new THREE.Mesh(new THREE.BoxGeometry(bridgeW, 0.05, 0.045), railMat);
  midRailBridge.position.set((f1RailX + f2RailX) / 2, baseY + halfH + railH, runEndZ);
  parent.add(midRailBridge);

  // Vertical balusters on every step of Flight 1 & Flight 2 terminating flush into the handrail underside
  const balH = Math.max(0.2, railH - stepH * 0.5);
  for (let i = 0; i < stepsPerFlight; i++) {
    const sy1 = baseY + (i + 1) * stepH;
    const sz1 = runStartZ - (i + 0.5) * stepD;
    const bal1 = new THREE.Mesh(new THREE.BoxGeometry(0.022, balH, 0.022), railMat);
    bal1.position.set(f1RailX, sy1 + balH / 2, sz1);
    parent.add(bal1);

    const sy2 = baseY + halfH + (i + 1) * stepH;
    const sz2 = runEndZ + (i + 0.5) * stepD;
    const bal2 = new THREE.Mesh(new THREE.BoxGeometry(0.022, balH, 0.022), railMat);
    bal2.position.set(f2RailX, sy2 + balH / 2, sz2);
    parent.add(bal2);
  }

  // Sturdy 4.5cm corner newel posts at Flight 1 start, both mid-landing corners, and Flight 2 top
  const newels: [number, number, number][] = [
    [f1RailX, baseY, runStartZ],
    [f1RailX, baseY + halfH, runEndZ],
    [f2RailX, baseY + halfH, runEndZ],
    [f2RailX, baseY + fullH, runStartZ],
  ];
  for (const [nx, ny, nz] of newels) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.045, railH, 0.045), railMat);
    post.position.set(nx, ny + railH / 2, nz);
    parent.add(post);
  }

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
  onAssetLoaded?: () => void,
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
      ? new THREE.MeshStandardMaterial({ map: loadCachedTex(cat.artworkUrl, onAssetLoaded), roughness: 0.65 })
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
  // Dedicated retail & commercial interactive stations (mall, supermarket, 24H convenience store)
  if (cat.id === "life-seafood-tank") return { id: "retail_seafood", label: cat.name || "海鲜水产池", seatY: 0.5 };
  if (cat.id === "life-produce-island") return { id: "retail_produce", label: cat.name || "生鲜蔬果中岛", seatY: 0.5 };
  if (cat.id === "life-drink-fridge") return { id: "retail_fridge", label: cat.name || "24H发光冷饮柜", seatY: 0.5 };
  if (cat.id === "life-oden-counter") return { id: "retail_oden", label: cat.name || "关东煮热食收银台", seatY: 0.5 };
  if (cat.id === "life-grocery-gondola") return { id: "retail_gondola", label: cat.name || "商超零食日百货架", seatY: 0.5 };
  if (cat.id === "life-shopping-cart") return { id: "retail_cart", label: cat.name || "商超购物车区", seatY: 0.5 };
  if (cat.id === "pub-fashion-rack") return { id: "retail_fashion", label: cat.name || "精品成衣架", seatY: 0.5 };
  if (cat.id === "pub-vitrine" || cat.id === "pub-dutyfree") return { id: "retail_luxury", label: cat.name || "高奢珠宝展柜", seatY: 0.5 };
  if (cat.id === "pub-cosmetics") return { id: "retail_cosmetics", label: cat.name || "高奢美妆中岛", seatY: 0.5 };
  if (cat.id === "pub-bookstore") return { id: "retail_bookstore", label: cat.name || "通顶实木书墙", seatY: 0.5 };
  if (cat.id === "pub-mall-kiosk" || cat.id === "pub-mall-escalator" || cat.id === "pub-mall-elevator") {
    return {
      id: "retail_kiosk",
      label: cat.id === "pub-mall-escalator" ? "双联玻璃自动扶梯" : cat.id === "pub-mall-elevator" ? "全景玻璃观光直梯" : cat.name || "商场数字导视屏",
      seatY: 0.5,
    };
  }
  if (cat.id === "pub-cashier") return { id: "retail_cashier", label: cat.name || "大理石双屏收银台", seatY: 0.5 };
  // Public, civic, entertainment, dining, fitness & transit venue interactive stations
  if (cat.id === "pub-triage" || cat.id === "pub-ct-scanner") return { id: "venue_clinic", label: cat.name || "医院分诊/CT中心", seatY: 0.5 };
  if (cat.id === "pub-pharmacy") return { id: "venue_pharmacy", label: cat.name || "医院发药柜", seatY: 0.5 };
  if (cat.id === "pub-popcorn") return { id: "venue_cinema", label: cat.name || "影城爆米花卖品吧", seatY: 0.5 };
  if (cat.id === "pub-baccarat" || cat.id === "pub-roulette" || cat.id === "pub-slot-bank") return { id: "venue_casino", label: cat.name || "澳门娱乐桌台", seatY: 0.5 };
  if (cat.id === "life-esports-pod") return { id: "venue_esports", label: cat.name || "赛博电竞战队舱", seatY: 0.5 };
  if (cat.id === "life-ktv-booth") return { id: "venue_ktv", label: cat.name || "豪华KTV包厢", seatY: 0.5 };
  if (cat.id === "life-treadmill-row" || cat.id === "life-squat-rack") return { id: "venue_gym", label: cat.name || "商业健身器械", seatY: 0.5 };
  if (cat.id === "life-wooden-dummy") return { id: "venue_dojo", label: cat.name || "岭南咏春木人桩", seatY: 0.5 };
  if (cat.id === "life-wok-stove") return { id: "venue_diner", label: cat.name || "明档猛火灶", seatY: 0.5 };
  if (cat.id === "life-dimsum-cart") return { id: "venue_dimsum", label: cat.name || "早茶点心推车", seatY: 0.5 };
  if (cat.id === "life-hotel-desk") return { id: "venue_hotel", label: cat.name || "五星级酒店前台", seatY: 0.5 };
  if (cat.id === "life-barber-station") return { id: "venue_barber", label: cat.name || "潮牌美发造型台", seatY: 0.5 };
  if (cat.id === "life-car-podium") return { id: "venue_showroom", label: cat.name || "4S店旋转展车台", seatY: 0.5 };
  if (cat.id === "life-ev-charger") return { id: "venue_ev_charge", label: cat.name || "液冷新能源超充桩", seatY: 0.5 };
  if (cat.id === "life-car-wash") return { id: "venue_car_wash", label: cat.name || "精洗美容龙门架", seatY: 0.5 };
  if (cat.id === "life-bank-counter") return { id: "venue_bank", label: cat.name || "银行大理石柜台", seatY: 0.5 };
  if (cat.id === "life-police-console") return { id: "venue_police", label: cat.name || "110智慧接警台", seatY: 0.5 };
  if (cat.id === "life-judge-bench") return { id: "venue_court", label: cat.name || "审判庭法官席", seatY: 0.5 };
  if (cat.id === "pub-lecture-podium" || cat.id === "pub-lab-bench") return { id: "venue_school", label: cat.name || "讲堂与创客实验台", seatY: 0.5 };
  if (cat.id === "pub-checkin" || cat.id === "pub-security" || cat.id === "pub-transit-gates" || cat.id === "pub-fids") return { id: "venue_transit", label: cat.name || "智慧值机与检票闸机", seatY: 0.5 };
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
      if (cat.category === "appliance" && /^appliance-(?:coffee|espresso)/.test(cat.id)) {
        return { id: "kitchen", label: cat.name || "咖啡吧台", seatY: 0.5 };
      }
      return null;
  }
}

function measureShowcaseSeat(holder: THREE.Group, fixture: ShowcaseFixturePoint, building: THREE.Group) {
  holder.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(holder);
  const size = box.getSize(new THREE.Vector3());
  const down = new THREE.Vector3(0, -1, 0);
  const ray = new THREE.Raycaster();
  const point = new THREE.Vector3();
  const origin = holder.getWorldPosition(new THREE.Vector3());
  const surface = (x: number, z: number) => {
    holder.localToWorld(point.set(x, 0, z));
    point.y = box.max.y + 0.05;
    ray.set(point, down);
    return ray.intersectObject(holder, true)[0]?.point.y ?? -Infinity;
  };
  // Locate the backrest along the model's center line. Imported chairs
  // use different forward axes even after the catalog rotation is applied.
  const horizontal = new THREE.Vector3();
  const localBounds = new THREE.Box3();
  const inverse = holder.matrixWorld.clone().invert();
  holder.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
    localBounds.union(node.geometry.boundingBox!.clone().applyMatrix4(inverse.clone().multiply(node.matrixWorld)));
  });
  const localSize = localBounds.getSize(new THREE.Vector3());
  let seenBack = -Infinity;
  let forwardX = 0;
  let forwardZ = 1;
  for (const [backX, backZ] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
    const edge = backX ? localSize.x : localSize.z;
    const height = Math.max(surface(backX * edge * 0.35, backZ * edge * 0.35), surface(backX * edge * 0.43, backZ * edge * 0.43));
    if (height > seenBack && height > origin.y + 0.65) {
      seenBack = height;
      forwardX = -backX;
      forwardZ = -backZ;
    }
  }
  const depth = forwardX ? localSize.x : localSize.z;
  // Deep lounge seats need the hip farther forward than the geometric center
  // so the knee can bend at the cushion edge instead of through the pad.
  const seatedDepth = THREE.MathUtils.clamp(depth / 2 - 0.30, -depth * 0.13, depth * 0.33);
  for (const offset of [seatedDepth, seatedDepth - 0.04, seatedDepth + 0.04, 0]) {
    const x = forwardX * offset;
    const z = forwardZ * offset;
    const height = surface(x, z);
    if (height < origin.y + 0.23 || height > origin.y + Math.min(0.64, size.y * 0.8)) continue;
    const seat = holder.localToWorld(new THREE.Vector3(x, 0, z));
    seat.y = height;
    building.worldToLocal(seat);
    const foot = building.worldToLocal(holder.localToWorld(new THREE.Vector3(
      forwardX * (depth / 2 + 0.24), 0, forwardZ * (depth / 2 + 0.24),
    )));
    horizontal.set(foot.x - seat.x, 0, foot.z - seat.z);
    fixture.seat = { x: seat.x, y: seat.y, z: seat.z, yaw: Math.atan2(horizontal.x, horizontal.z), footX: foot.x, footZ: foot.z };
    return;
  }
}

// ── Main unified 1:1 builder ─────────────────────────────────────────────────
export function buildZhuyahomeShowcaseScene(opts: BuildZhuyahomeOptions): BuildZhuyahomeResult {
  const {
    showcase,
    onlyFloor,
    onlyRoomId,
    includeRoof = true,
    includeGround = true,
    collectPhysics = false,
    includeFurniture = true,
    onlyFurniture = false,
    placementDoors,
    seatFixtures,
    studioReflectionMap,
    yard,
    onAssetLoaded,
  } = opts;

  const group = new THREE.Group();
  group.name = `zhuyahome_showcase_${showcase.id}`;
  const bounds = getShowcaseBounds(showcase);
  const colliders: ShowcaseBoxCollider[] = [];
  const ramps: ShowcaseWalkableRamp[] = [];
  const fixtures: ShowcaseFixturePoint[] = [];
  const fixturesByPlacement = new Map(seatFixtures?.map((fixture) => [fixture.placementId, fixture]));
  const animatedDoors: ShowcaseAnimatedDoor[] = [];
  const floorShellGroups: THREE.Group[] = [];
  const floorFurnitureGroups: THREE.Group[] = [];
  const roomFurnitureBuckets: ShowcaseRoomFurnitureBucket[] = [];
  const floorMatCache = new Map<string, THREE.MeshStandardMaterial>();
  let disposed = false;
  // Soft contact shading anchors furniture even when indoor shadow maps are disabled.
  // One instanced draw per room keeps this independent of the furniture mesh count.
  let contactTexture: THREE.DataTexture | undefined;
  let contactMaterial: THREE.MeshBasicMaterial | undefined;
  let contactGeometry: THREE.PlaneGeometry | undefined;
  const contactResources = () => {
    if (!contactTexture) {
      const size = 64;
      const pixels = new Uint8Array(size * size * 4);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const u = Math.abs((x + 0.5) / size * 2 - 1);
        const v = Math.abs((y + 0.5) / size * 2 - 1);
        const edge = Math.pow(Math.pow(u, 4) + Math.pow(v, 4), 0.25);
        const alpha = 1 - THREE.MathUtils.smoothstep(edge, 0.56, 1);
        const i = (y * size + x) * 4;
        pixels.set([255, 255, 255, Math.round(alpha * 255)], i);
      }
      contactTexture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
      contactTexture.needsUpdate = true;
      contactTexture.magFilter = THREE.LinearFilter;
      contactTexture.minFilter = THREE.LinearFilter;
      contactMaterial = new THREE.MeshBasicMaterial({
        color: 0x302820, map: contactTexture, transparent: true, opacity: 0.22,
        depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
      });
      contactGeometry = new THREE.PlaneGeometry(1, 1);
    }
    return { material: contactMaterial!, geometry: contactGeometry! };
  };
  const usesCachedModels = includeFurniture || (includeGround && (showcase.id === "villa_pbr" || showcase.id === "villa_glass"));
  if (usesCachedModels) _furnitureUsers++;
  const notifyAssetLoaded = onAssetLoaded ? () => { if (!disposed) onAssetLoaded(); } : undefined;
  const pendingMounts: Array<() => void> = [];
  let mountFrame = 0;
  const mountAssets = () => {
    mountFrame = 0;
    if (disposed) return;
    const start = performance.now();
    do { pendingMounts.shift()?.(); }
    while (pendingMounts.length && performance.now() - start < 3);
    if (pendingMounts.length) mountFrame = requestAnimationFrame(mountAssets);
  };

  const veneer = getDoorVeneerTexture();
  const woodDoorMat = new THREE.MeshStandardMaterial({ color: "#947A60", map: veneer, roughness: 0.62, envMapIntensity: 0.85 });
  const woodDoorFrameMat = new THREE.MeshStandardMaterial({ color: "#DDD9D2", roughness: 0.56, envMapIntensity: 0.7 });
  const barnDoorMat = new THREE.MeshStandardMaterial({ color: "#66503C", map: veneer, roughness: 0.68, envMapIntensity: 0.8 });
  const ironMat = new THREE.MeshStandardMaterial({ color: "#22262C", roughness: 0.30, metalness: 0.82, envMapIntensity: 1.35 });
  const brassMat = new THREE.MeshStandardMaterial({ color: "#B89B62", roughness: 0.24, metalness: 0.88, envMapIntensity: 1.45 });
  const steelPullMat = new THREE.MeshStandardMaterial({ color: "#C5CBD3", roughness: 0.20, metalness: 0.90, envMapIntensity: 1.45 });
  const shutterMat = new THREE.MeshStandardMaterial({ color: "#6F7680", roughness: 0.42, metalness: 0.52, envMapIntensity: 1.1 });
  const sillMat = new THREE.MeshStandardMaterial({ color: "#D6D2CA", roughness: 0.48, metalness: 0.06, envMapIntensity: 0.9 });
  const ext = showcase.exterior;
  const wallNormal = loadCachedTex("/textures/polyhaven/concrete_nor.jpg", notifyAssetLoaded, THREE.NoColorSpace);
  const wallRoughness = loadCachedTex("/textures/polyhaven/concrete_rough.jpg", notifyAssetLoaded, THREE.NoColorSpace);
  for (const texture of [wallNormal, wallRoughness]) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
  }
  const wallMat = new THREE.MeshStandardMaterial({
    color: "#ECE8E2",
    roughness: 0.93,
    normalMap: wallNormal,
    normalScale: new THREE.Vector2(0.21, 0.21),
    roughnessMap: wallRoughness,
    envMapIntensity: 0.62,
  });
  const exteriorWallMat = wallMat.clone();
  exteriorWallMat.color.set(ext.wallColor);
  exteriorWallMat.normalScale.multiplyScalar(1.45);
  const isVillaDesign = showcase.id === "villa_pbr" || showcase.id === "villa_glass";
  // A new limestone, bronze and timber exterior palette for the villas.
  if (isVillaDesign && !showcase.sourceId.startsWith("residence-")) exteriorWallMat.color.set("#D8D0C2");
  const facadeStone = new THREE.MeshStandardMaterial({
    color: "#A49B8B", roughness: 0.72, normalMap: wallNormal,
    normalScale: new THREE.Vector2(0.28, 0.28), roughnessMap: wallRoughness,
  });
  const residenceVeneer = new THREE.MeshStandardMaterial({
    color: "#806347", map: showcase.sourceId.startsWith("residence-") ? loadCachedTex("/textures/residence/wood_floor_diff.jpg", notifyAssetLoaded) : null,
    normalMap: showcase.sourceId.startsWith("residence-") ? loadCachedTex("/textures/residence/wood_floor_nor.jpg", notifyAssetLoaded, THREE.NoColorSpace) : null,
    normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.56,
  });
  const facadeJoint = new THREE.MeshStandardMaterial({ color: "#968B7B", roughness: 0.88 });
  const facadeBronze = new THREE.MeshStandardMaterial({
    color: "#51473C", roughness: 0.32, metalness: 0.72,
  });
  const frameMat = new THREE.MeshStandardMaterial({ color: ext.windowFrameColor, roughness: 0.42, metalness: 0.35, envMapIntensity: 1.05 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: ext.glassColor,
    roughness: 0.05,
    reflectivity: 0.65,
    envMapIntensity: 1.45,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const slabMat = new THREE.MeshStandardMaterial({ color: ext.roofSlabColor, roughness: 0.76, metalness: 0.06, envMapIntensity: 0.75 });
  const soffitMat = new THREE.MeshStandardMaterial({ color: "#4D3727", roughness: 0.60, metalness: 0.04, envMapIntensity: 0.85 });
  const skirtingMat = new THREE.MeshStandardMaterial({ color: "#D7D3CA", roughness: 0.83 });
  if (studioReflectionMap) {
    for (const material of [woodDoorMat, barnDoorMat, ironMat, brassMat, steelPullMat, frameMat, glassMat]) {
      material.envMap = studioReflectionMap;
      material.envMapIntensity *= 0.48;
    }
  }

  // 1. Exterior stone plaza ground + 2D-synced courtyard pool, timber pergola & garden trees
  if (includeGround) {
    const residentialGround = showcase.id === "villa_pbr" || showcase.id === "villa_glass";
    const grass = residentialGround ? loadCachedTex("/textures/polyhaven/grass_ground_diff.jpg", notifyAssetLoaded) : undefined;
    if (grass) grass.wrapS = grass.wrapT = THREE.RepeatWrapping;
    const lotWidth = residentialGround ? (bounds.maxXCm - bounds.minXCm) / 100 + 5 : 66;
    const lotDepth = residentialGround ? (bounds.maxYCm - bounds.minYCm) / 100 + 5 : 66;
    const [lotX, lotZ] = residentialGround
      ? cmToWorldXZ((bounds.minXCm + bounds.maxXCm) / 2, (bounds.minYCm + bounds.maxYCm) / 2, bounds)
      : [0, 0];
    const groundGeometry = new THREE.PlaneGeometry(lotWidth, lotDepth);
    if (grass) {
      const uv = groundGeometry.getAttribute("uv");
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * lotWidth / 3, uv.getY(i) * lotDepth / 3);
    }
    const plaza = new THREE.Mesh(
      groundGeometry,
      new THREE.MeshStandardMaterial({ map: grass ?? getPlazaTexture(), roughness: 0.94 }),
    );
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.set(lotX, -0.02, lotZ);
    plaza.receiveShadow = true;
    group.add(plaza);

    const isResidentialVilla = showcase.id === "villa_pbr" || showcase.id === "villa_glass";
    if (isResidentialVilla) {
      const [x0, z0] = cmToWorldXZ(bounds.mainMinXCm, bounds.mainMinYCm, bounds);
      const [x1, z1] = cmToWorldXZ(bounds.mainMaxXCm, bounds.mainMaxYCm, bounds);
      const pathMat = new THREE.MeshStandardMaterial({ map: getTerracePavingTexture(), roughness: 0.72 });
      const addPath = (ax: number, az: number, bx: number, bz: number) => {
        const geo = new THREE.BoxGeometry(bx - ax, 0.06, bz - az);
        const pos = geo.getAttribute("position"), uv = geo.getAttribute("uv");
        for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + (ax + bx) / 2) / 4.8, (pos.getZ(i) + (az + bz) / 2) / 2.4);
        const path = new THREE.Mesh(geo, pathMat);
        path.position.set((ax + bx) / 2, 0.005, (az + bz) / 2);
        path.receiveShadow = true;
        group.add(path);
      };
      const width = 1.15;
      addPath(x0 - width, z0 - width, x1 + width, z0);
      addPath(x0 - width, z1, x1 + width, z1 + width);
      addPath(x0 - width, z0, x0, z1);
      addPath(x1, z0, x1 + width, z1);
      const showPool = yard ? yard.pool : true;
      const showPergola = yard ? yard.pergola : true;
      const showTrees = yard ? yard.gardenTrees : true;

      // Default courtyard coordinates (cm) cleanly in the West courtyard below the detached garage
      const defaultPool = { x: bounds.minXCm, y: bounds.minYCm + 420, w: 500, d: 340 };
      const defaultPergola = { x: bounds.minXCm, y: bounds.minYCm + 820, w: 360, d: 280 };
      const pRect = yard?.poolRect ?? defaultPool;
      const gRect = yard?.pergolaRect ?? defaultPergola;

      if (showPool) {
        const [px, pz] = cmToWorldXZ(pRect.x + pRect.w / 2, pRect.y + pRect.d / 2, bounds);
        const pw = Math.max(1.8, pRect.w / 100);
        const pd = Math.max(1.6, pRect.d / 100);
        const deckMat = new THREE.MeshStandardMaterial({ map: getTerracePavingTexture(), roughness: 0.72 });
        const basinMat = new THREE.MeshStandardMaterial({ color: "#367D85", roughness: 0.34 });
        const waterMat = new THREE.MeshPhysicalMaterial({
          color: "#52A5AA",
          roughness: 0.12,
          metalness: 0.02,
          normalMap: getPoolNormalTexture(),
          normalScale: new THREE.Vector2(0.65, 0.65),
          envMapIntensity: 1.3,
          transparent: true,
          opacity: 0.67,
          depthWrite: false,
        });
        const chromeMat = new THREE.MeshStandardMaterial({ color: "#D4DCE4", roughness: 0.18, metalness: 0.9 });

        const coping = (w: number, d: number, x: number, z: number) => {
          const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, d), deckMat);
          deck.position.set(x, 0.065, z);
          deck.receiveShadow = true;
          group.add(deck);
        };
        coping(pw + 0.7, 0.35, px, pz - pd / 2 - 0.175);
        coping(pw + 0.7, 0.35, px, pz + pd / 2 + 0.175);
        coping(0.35, pd, px - pw / 2 - 0.175, pz);
        coping(0.35, pd, px + pw / 2 + 0.175, pz);
        const basin = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.035, pd), basinMat);
        basin.position.set(px, 0.005, pz);
        group.add(basin);

        const water = new THREE.Mesh(new THREE.PlaneGeometry(pw, pd), waterMat);
        water.rotation.x = -Math.PI / 2;
        water.position.set(px, 0.115, pz);
        group.add(water);

        // Chrome pool ladder on East coping edge
        for (const dz of [-0.22, 0.22]) {
          const x = px + pw / 2;
          const curve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(x + 0.28, 0.14, pz + dz),
            new THREE.Vector3(x + 0.24, 0.70, pz + dz),
            new THREE.Vector3(x - 0.10, 0.70, pz + dz),
            new THREE.Vector3(x - 0.16, 0.10, pz + dz),
          ]);
          const rail = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.022, 10, false), chromeMat);
          group.add(rail);
        }
      }

      if (showPergola) {
        const [gx, gz] = cmToWorldXZ(gRect.x + gRect.w / 2, gRect.y + gRect.d / 2, bounds);
        const gw = Math.max(1.8, gRect.w / 100);
        const gd = Math.max(1.8, gRect.d / 100);
        const timberMat = new THREE.MeshStandardMaterial({
          color: "#98704B", map: getDoorVeneerTexture(), roughness: 0.57,
          normalMap: wallNormal, normalScale: new THREE.Vector2(0.10, 0.10),
        });
        const floorDeckMat = new THREE.MeshStandardMaterial({ color: "#947758", map: getDoorVeneerTexture(), roughness: 0.68 });
        const hardwareMat = new THREE.MeshStandardMaterial({ color: "#42433E", metalness: 0.78, roughness: 0.38 });

        const pDeck = new THREE.Mesh(new THREE.BoxGeometry(gw, 0.10, gd), floorDeckMat);
        pDeck.position.set(gx, 0.03, gz);
        pDeck.receiveShadow = true;
        group.add(pDeck);

        const postH = 2.6;
        for (const sx of [-gw / 2 + 0.14, gw / 2 - 0.14]) {
          for (const sz of [-gd / 2 + 0.14, gd / 2 - 0.14]) {
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, postH, 0.14), timberMat);
            post.position.set(gx + sx, 0.08 + postH / 2, gz + sz);
            post.castShadow = true;
            group.add(post);
            const foot = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.06, 0.23), hardwareMat);
            foot.position.set(gx + sx, 0.11, gz + sz);
            group.add(foot);
            const collar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.16), hardwareMat);
            collar.position.set(gx + sx, 0.20, gz + sz);
            group.add(collar);
          }
        }
        // Perimeter roof beams + slatted louvers
        for (const sz of [-gd / 2 + 0.14, gd / 2 - 0.14]) {
          const beam = new THREE.Mesh(new THREE.BoxGeometry(gw + 0.2, 0.14, 0.14), timberMat);
          beam.position.set(gx, 0.08 + postH, gz + sz);
          group.add(beam);
        }
        const nSlats = Math.max(4, Math.round(gw / 0.22));
        for (let i = 0; i <= nSlats; i++) {
          const slatX = gx - gw / 2 + (gw * i) / nSlats;
          const slat = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.10, gd + 0.16), timberMat);
          slat.position.set(slatX, 0.16 + postH, gz);
          slat.castShadow = true;
          group.add(slat);
        }
        // Built-in timber seating on metal supports beneath the canopy.
        if (gw > 2.5 && gd > 2) {
          const length = gw - 0.85;
          const seatZ = gz + gd / 2 - 0.45;
          for (const x of [-length / 2 + 0.12, length / 2 - 0.12]) {
            const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.39), hardwareMat);
            leg.position.set(gx + x, 0.32, seatZ);
            group.add(leg);
          }
          for (let i = 0; i < 4; i++) {
            const board = new THREE.Mesh(new THREE.BoxGeometry(length, 0.045, 0.085), timberMat);
            board.position.set(gx, 0.55, seatZ + (i - 1.5) * 0.10);
            board.castShadow = true;
            group.add(board);
          }
          if (collectPhysics) colliders.push({
            cx: gx, cy: 0.33, cz: seatZ, hx: length / 2, hy: 0.22, hz: 0.22, label: "furn_outdoor_bench",
          });
        }
      }

      if (showTrees) {
        const [t1x, t1z] = cmToWorldXZ(bounds.minXCm - 180, bounds.minYCm + 120, bounds);
        const [t2x, t2z] = cmToWorldXZ(bounds.minXCm - 180, bounds.maxYCm - 80, bounds);
        const [t3x, t3z] = cmToWorldXZ(bounds.maxXCm + 180, bounds.minYCm + 140, bounds);
        const [t4x, t4z] = cmToWorldXZ(bounds.maxXCm + 180, bounds.maxYCm - 100, bounds);
        const positions = [[t1x, t1z], [t2x, t2z], [t3x, t3z], [t4x, t4z]];
        positions.forEach(([tx, tz], index) => {
          const url = index % 2 === 0
            ? "/models/world/vegetation/gba-terminalia.glb"
            : "/models/world/vegetation/gba-kapok-pink.glb";
          void loadCachedGlb(url, () => !disposed).then((source) => {
            if (!source || disposed) return;
            const tree = source.clone(true);
            tree.updateMatrixWorld(true);
            const box = new THREE.Box3().setFromObject(tree);
            const size = box.getSize(new THREE.Vector3());
            const center = box.getCenter(new THREE.Vector3());
            if (size.y <= 0 || size.x <= 0 || size.z <= 0) return;
            const scale = Math.min((3.4 + (index % 3) * 0.22) / size.y, 2.7 / Math.max(size.x, size.z));
            const holder = new THREE.Group();
            tree.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
            tree.scale.setScalar(scale);
            holder.position.set(tx!, -0.015, tz!);
            holder.rotation.y = index * 1.73;
            holder.add(tree);
            group.add(holder);
            notifyAssetLoaded?.();
          });
        });
      }
    }
  }

  // 2. Build each floor
  const floorIndices = onlyFloor != null ? [onlyFloor] : showcase.floors.map((_, i) => i);
  const WALL_T = 0.14;
  const WALL_H = ZHUYAHOME_CLEAR_H; // 2.80m

  for (const fi of floorIndices) {
    const floorRooms = showcase.floors[fi];
    if (!floorRooms || !floorRooms.length) continue;
    const stairRoom = floorRooms.find((room) => room.items.some((item) => item.furnitureId === "staircase-u-shaped"));
    const stairStart = stairRoom && cmToWorldXZ(stairRoom.x, stairRoom.y + stairRoom.d, bounds);
    const stairEndX = stairRoom && cmToWorldXZ(stairRoom.x + stairRoom.w * (fi === 0 ? 0.5 : 1), stairRoom.y, bounds)[0];
    const baseY = fi * ZHUYAHOME_FLOOR_H;
    const floorGroup = new THREE.Group();
    floorGroup.name = `floor_${fi}`;
    group.add(floorGroup);
    floorShellGroups[fi] = floorGroup;

    if (!onlyFurniture) {
    // 2a. Room floors (exact polygons & rectangles)
    // Sort largest-first so inner rooms (like Office core rooms inside living) sit slightly above living without z-fighting
    const sortedRooms = [...floorRooms].sort((a, b) => b.w * b.d - a.w * a.d);
    sortedRooms.forEach((rm, rIdx) => {
      if (rm.id === "stair" && fi > 0) return; // Stairwell opening on 2F/3F stays open!
      const commercialMarbleVenue =
        showcase.id === "set_mall" ||
        showcase.id === "set_daqianli" ||
        showcase.id === "set_market" ||
        showcase.id === "set_hotel" ||
        showcase.id === "set_bank" ||
        showcase.id === "set_airport" ||
        showcase.id === "set_metro" ||
        showcase.id === "set_hsr" ||
        showcase.id === "set_clinic" ||
        showcase.id === "set_showroom" ||
        showcase.id === "set_casino" ||
        showcase.id === "set_cinema" ||
        showcase.id === "set_barber" ||
        showcase.id === "set_police" ||
        showcase.id === "set_courtroom" ||
        showcase.id === "set_library" ||
        showcase.id === "set_border" ||
        showcase.id === "set_bus_hub" ||
        showcase.id === "set_fire";
      const isTile = commercialMarbleVenue || isTileFloorRoom(rm);
      const col = rm.floorColor || (isTile ? "#E6E4DF" : "#C8A882");
      const tex = getFloorTexture(col, isTile);
      const bump = getFloorBumpTexture(isTile);
      const pbrFloor = showcase.sourceId.startsWith("residence-") ||
        showcase.sourceId.startsWith("flagship-") ||
        showcase.sourceId.startsWith("everyday-");
      const isGarageFloor = showcase.id === "set_parking";
      const finish = isTile ? "marble_01" : "wood_floor";
      const surface = (channel: string, colorSpace: THREE.ColorSpace) => {
        const texture = loadCachedTex(`/textures/residence/${finish}_${channel}.jpg`, notifyAssetLoaded, colorSpace);
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.setScalar(isTile ? 1 / 2.2 : 1 / 1.7);
        texture.anisotropy = 8;
        return texture;
      };
      const floorMatColor = showcase.sourceId.startsWith("residence-") ? "#ffffff" : col;
      const floorMatKey = `${pbrFloor && !isGarageFloor ? "pbr" : "proc"}:${finish}:${isTile ? 1 : 0}:${floorMatColor}`;
      let floorMat = floorMatCache.get(floorMatKey);
      if (!floorMat) {
        floorMat = (pbrFloor && !isGarageFloor) ? new THREE.MeshStandardMaterial({
          map: surface("diff", THREE.SRGBColorSpace),
          normalMap: surface("nor", THREE.NoColorSpace),
          normalScale: new THREE.Vector2(isTile ? 0.28 : 0.52, isTile ? 0.28 : 0.52),
          roughnessMap: surface("rough", THREE.NoColorSpace),
          color: floorMatColor,
          roughness: isTile ? 0.72 : 0.94,
          metalness: isTile ? 0.04 : 0,
          envMapIntensity: isTile ? 1.35 : 0.95,
        }) : new THREE.MeshStandardMaterial({
          map: tex, bumpMap: bump, bumpScale: isTile ? 0.012 : 0.014,
          color: "#ffffff", roughness: isTile ? 0.30 : 0.48,
          metalness: isTile ? 0.06 : 0.02, envMapIntensity: isTile ? 1.15 : 0.85,
        });
        floorMatCache.set(floorMatKey, floorMat);
      }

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
      // Safety glass balustrade + solid collider around EVERY open upper-floor terrace/balcony edge
      // so players can NEVER accidentally walk or fall off 2F/3F terraces!
      if (fi > 0 && rm.exteriorStyle === "open" && rm.hiddenWalls.length > 0) {
        const [rx0, rz0] = cmToWorldXZ(rm.x, rm.y, bounds);
        const [rx1, rz1] = cmToWorldXZ(rm.x + rm.w, rm.y + rm.d, bounds);
        const railH = 1.18;
        const addTerraceRail = (ax: number, az: number, bx: number, bz: number) => {
          const len = Math.hypot(bx - ax, bz - az);
          if (len < 0.2) return;
          const isX = Math.abs(bx - ax) >= Math.abs(bz - az);
          const pane = new THREE.Mesh(
            new THREE.BoxGeometry(isX ? len : 0.03, railH - 0.08, isX ? 0.03 : len),
            glassMat,
          );
          pane.position.set((ax + bx) / 2, baseY + railH / 2, (az + bz) / 2);
          floorGroup.add(pane);
          const cap = new THREE.Mesh(
            new THREE.BoxGeometry(isX ? len : 0.08, 0.055, isX ? 0.08 : len),
            facadeBronze,
          );
          cap.position.set((ax + bx) / 2, baseY + railH, (az + bz) / 2);
          floorGroup.add(cap);
          if (collectPhysics) {
            colliders.push({
              cx: (ax + bx) / 2,
              cy: baseY + 1.4,
              cz: (az + bz) / 2,
              hx: isX ? len / 2 : 0.08,
              hy: 1.4,
              hz: isX ? 0.08 : len / 2,
              label: `rooftop_rail_${rm.id}`,
            });
          }
        };
        if (rm.hiddenWalls.includes("N")) addTerraceRail(rx0, rz0, rx1, rz0);
        if (rm.hiddenWalls.includes("S")) addTerraceRail(rx0, rz1, rx1, rz1);
        if (rm.hiddenWalls.includes("W")) addTerraceRail(rx0, rz0, rx0, rz1);
        if (rm.hiddenWalls.includes("E")) addTerraceRail(rx1, rz0, rx1, rz1);
      }
    });

    // For 3F rooftop on villas, add full rooftop terrace floor slab (excluding stairwell)
    if (fi === 2 && (showcase.id === "villa_pbr" || showcase.id === "villa_glass")) {
      const [mx0, mz0] = cmToWorldXZ(bounds.mainMinXCm, bounds.mainMinYCm, bounds);
      const [mx1, mz1] = cmToWorldXZ(bounds.mainMaxXCm, bounds.mainMaxYCm, bounds);
      const stairRm = floorRooms.find((r) => r.id === "stair");
      const roofTileMat = new THREE.MeshStandardMaterial({
        map: getTerracePavingTexture(), roughness: 0.68,
        normalMap: wallNormal, normalScale: new THREE.Vector2(0.12, 0.12),
      });
      const addRoofPatch = (ax: number, az: number, bx: number, bz: number) => {
        const pw = bx - ax;
        const pd = bz - az;
        if (pw <= 0.05 || pd <= 0.05) return;
        const geo = new THREE.BoxGeometry(pw, 0.20, pd);
        const uv = geo.getAttribute("uv");
        const pos = geo.getAttribute("position");
        for (let i = 0; i < uv.count; i++) {
          uv.setXY(i, (pos.getX(i) + (ax + bx) / 2) / 4.8, (pos.getZ(i) + (az + bz) / 2) / 2.4);
        }
        const m = new THREE.Mesh(geo, roofTileMat);
        m.position.set((ax + bx) / 2, baseY - 0.10, (az + bz) / 2);
        m.receiveShadow = true;
        floorGroup.add(m);
        if (collectPhysics) {
          colliders.push({ cx: (ax + bx) / 2, cy: baseY - 0.10, cz: (az + bz) / 2, hx: pw / 2, hy: 0.10, hz: pd / 2, label: "rooftop_slab" });
        }
      };
      if (stairRm) {
        const [sx0] = cmToWorldXZ(stairRm.x, stairRm.y, bounds);
        const [sx1, sz1] = cmToWorldXZ(stairRm.x + stairRm.w, stairRm.y + stairRm.d, bounds);
        addRoofPatch(mx0, mz0, sx0, mz1); // West main terrace
        addRoofPatch(sx0, sz1, sx1, mz1); // South of stairwell
      } else {
        addRoofPatch(mx0, mz0, mx1, mz1);
      }

      // Rooftop glass perimeter railing for villa_glass
      if (ext.rooftopGlassRailing || isVillaDesign) {
        const railH = 1.05;
        const addGlassRail = (ax: number, az: number, bx: number, bz: number) => {
          const len = Math.hypot(bx - ax, bz - az);
          const ang = Math.atan2(bz - az, bx - ax);
          const plinthH = ext.rooftopGlassRailing ? 0.03 : 0.34;
          const pane = new THREE.Mesh(new THREE.BoxGeometry(len - 0.03, railH - plinthH, 0.025), glassMat);
          pane.position.set((ax + bx) / 2, baseY + (railH + plinthH) / 2, (az + bz) / 2);
          pane.rotation.y = -ang;
          floorGroup.add(pane);
          if (!ext.rooftopGlassRailing) {
            const base = new THREE.Mesh(new THREE.BoxGeometry(len, plinthH, 0.18), facadeStone);
            base.position.set((ax + bx) / 2, baseY + plinthH / 2, (az + bz) / 2);
            base.rotation.y = -ang;
            base.receiveShadow = true;
            floorGroup.add(base);
            const sections = Math.max(1, Math.ceil(len / 1.6));
            for (let i = 0; i <= sections; i++) {
              const t = i / sections;
              const post = new THREE.Mesh(new THREE.BoxGeometry(0.035, railH - plinthH, 0.035), facadeBronze);
              post.position.set(ax + (bx - ax) * t, baseY + (railH + plinthH) / 2, az + (bz - az) * t);
              floorGroup.add(post);
            }
          }
          const cap = new THREE.Mesh(new THREE.BoxGeometry(len, 0.045, 0.065), facadeBronze);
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

    // 2b. Inter-floor structural slab (solid 2F/3F floor & ceiling with exact stairwell cutout + zero 20cm wall gap!)
    if (fi >= 1) {
      const bandT = 0.20;
      const slabUnderMat = new THREE.MeshStandardMaterial({ color: "#F6F4EE", roughness: 0.84 });
      const bandMat = new THREE.MeshStandardMaterial({ color: ext.roofSlabColor, roughness: 0.65 });
      const isVilla = showcase.id === "villa_pbr" || showcase.id === "villa_glass";
      if (isVilla) {
        const [mx0, mz0] = cmToWorldXZ(bounds.mainMinXCm, bounds.mainMinYCm, bounds);
        const [mx1, mz1] = cmToWorldXZ(bounds.mainMaxXCm, bounds.mainMaxYCm, bounds);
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
          addFloorSlab(mx0, mz0, sx0, mz1); // West of stairwell
          addFloorSlab(sx1, mz0, mx1, mz1); // East of stairwell
          addFloorSlab(sx0, mz0, sx1, sz0); // North of stairwell
          addFloorSlab(sx0, sz1, sx1, mz1); // South of stairwell
        } else {
          addFloorSlab(mx0, mz0, mx1, mz1);
        }
        const bandW = mx1 - mx0 + 0.16;
        const bandD = mz1 - mz0 + 0.16;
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
      } else {
        // Exact per-room 20cm structural slab + seamless stairwell spandrel collar (zero gaps on 2F & 3F!)
        for (const rm of floorRooms) {
          const [rx0, rz0] = cmToWorldXZ(rm.x, rm.y, bounds);
          const [rx1, rz1] = cmToWorldXZ(rm.x + rm.w, rm.y + rm.d, bounds);
          const rw = rx1 - rx0;
          const rd = rz1 - rz0;
          if (rw <= 0.05 || rd <= 0.05) continue;
          if (rm.id === "stair") {
            // 4-sided 20cm spandrel collar sealing the exact gap between lower & upper stairwell walls
            const addCollar = (cx: number, cz: number, bw: number, bd: number) => {
              const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bandT + 0.02, bd), bandMat);
              m.position.set(cx, baseY - bandT / 2, cz);
              m.receiveShadow = true;
              floorGroup.add(m);
            };
            addCollar((rx0 + rx1) / 2, rz0, rw + WALL_T, WALL_T + 0.04);
            addCollar((rx0 + rx1) / 2, rz1, rw + WALL_T, WALL_T + 0.04);
            addCollar(rx0, (rz0 + rz1) / 2, WALL_T + 0.04, rd + WALL_T);
            addCollar(rx1, (rz0 + rz1) / 2, WALL_T + 0.04, rd + WALL_T);
          } else {
            const slab = new THREE.Mesh(new THREE.BoxGeometry(rw + WALL_T, bandT + 0.01, rd + WALL_T), slabUnderMat);
            slab.position.set((rx0 + rx1) / 2, baseY - bandT / 2 - 0.002, (rz0 + rz1) / 2);
            slab.receiveShadow = true;
            floorGroup.add(slab);
          }
        }
      }
    }

    // 2c. Walls (deduplicated per floor, with real door & window cutouts + glass curtain walls)
    if (showcase.sourceId.startsWith("residence-") && fi === 0 && (includeRoof || collectPhysics)) {
      const living = floorRooms.find((r) => r.id === "living");
      if (living) {
        const [cx, cz] = cmToWorldXZ(living.x + living.w * 0.48, living.y + living.d * 0.5, bounds);
        const ceilingW = Math.min(5.1, living.w / 100 - 1);
        const ceilingD = Math.min(2.5, living.d / 100 - 1);
        const panel = new THREE.Mesh(new THREE.BoxGeometry(ceilingW, 0.035, ceilingD), residenceVeneer);
        panel.position.set(cx, baseY + WALL_H - 0.02, cz);
        panel.receiveShadow = true;
        floorGroup.add(panel);
        const stripMat = new THREE.MeshStandardMaterial({ color: "#FFE5BC", emissive: "#FFCF8A",
          emissiveIntensity: 1.4, roughness: 0.45 });
        for (const side of [-1, 1]) {
          const strip = new THREE.Mesh(new THREE.BoxGeometry(ceilingW, 0.018, 0.028), stripMat);
          strip.position.set(cx, baseY + WALL_H - 0.044, cz + side * (ceilingD / 2 + 0.025));
          floorGroup.add(strip);
        }
      }
    }

    const walls = getUniqueWallEdges(floorRooms);
    for (const rm of floorRooms) {
      for (const edge of walls) {
        if (edge.room !== rm) continue;
        const lenCm = Math.hypot(edge.bx - edge.ax, edge.by - edge.ay);
        if (lenCm < 15) continue;
        const ux = (edge.bx - edge.ax) / lenCm;
        const uy = (edge.by - edge.ay) / lenCm;
        const angle = Math.atan2(uy, ux); // angle in XZ
        const isExt = isExteriorEdge(edge, floorRooms);
        const [edgeX, edgeZ] = cmToWorldXZ(edge.ax, edge.ay, bounds);
        const [roomX, roomZ] = cmToWorldXZ(rm.x + rm.w / 2, rm.y + rm.d / 2, bounds);
        const outward = (roomX - edgeX) * -Math.sin(angle) + (roomZ - edgeZ) * Math.cos(angle) > 0 ? -1 : 1;
        const wallFinish = isExt ? exteriorWallMat : wallMat;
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
          const geometry = new THREE.BoxGeometry(segLenM, segHM, thickness);
          if (mat === wallFinish) {
            const uv = geometry.getAttribute("uv");
            for (let i = 0; i < uv.count; i++) {
              const face = Math.floor(i / 4);
              const spanU = face < 2 ? thickness : segLenM;
              const spanV = face === 2 || face === 3 ? thickness : segHM;
              uv.setXY(i, (tStartCm / 100 + uv.getX(i) * spanU) / 1.75, (yBottom + uv.getY(i) * spanV) / 1.75);
            }
          }
          const m = new THREE.Mesh(geometry, mat);
          m.position.set(wx, cy, wz);
          m.rotation.y = -angle;
          // In walkable mode, only exterior shell walls cast shadows (cuts indoor shadow-map rasterization >80% for 60+ FPS!)
          m.castShadow = mat !== glassMat && isExt;
          m.receiveShadow = true;
          floorGroup.add(m);

          if (isVillaDesign && isExt && mat === wallFinish && yBottom === 0 && segLenM > 0.5) {
            // A stone plinth follows the solid wall segments and leaves doors clear.
            const h = Math.min(segHM, fi === 0 ? 0.42 : 0.18);
            const nx = -Math.sin(angle) * outward;
            const nz = Math.cos(angle) * outward;
            const plinth = new THREE.Mesh(new THREE.BoxGeometry(segLenM - 0.012, h, 0.035), facadeStone);
            plinth.rotation.y = -angle;
            plinth.position.set(wx + nx * (thickness / 2 + 0.014), baseY + h / 2, wz + nz * (thickness / 2 + 0.014));
            plinth.receiveShadow = true;
            floorGroup.add(plinth);
            const drip = new THREE.Mesh(new THREE.BoxGeometry(segLenM, 0.018, 0.045), facadeBronze);
            drip.rotation.y = -angle;
            drip.position.set(wx + nx * (thickness / 2 + 0.018), baseY + h, wz + nz * (thickness / 2 + 0.018));
            floorGroup.add(drip);
          }

          if (showcase.sourceId.startsWith("residence-") && isExt && mat === wallFinish && segHM > 1.6) {
            // Shallow limestone panel joints stop at every window and doorway.
            const nx = -Math.sin(angle) * outward;
            const nz = Math.cos(angle) * outward;
            const face = thickness / 2 + 0.004;
            for (let y = yBottom + 0.62; y < yTop - 0.08; y += 0.62) {
              const joint = new THREE.Mesh(new THREE.BoxGeometry(segLenM - 0.02, 0.009, 0.008), facadeJoint);
              joint.rotation.y = -angle;
              joint.position.set(wx + nx * face, baseY + y, wz + nz * face);
              floorGroup.add(joint);
            }
            const count = Math.max(1, Math.round(segLenM / 1.35));
            for (let i = 1; i < count; i++) {
              const along = -segLenM / 2 + segLenM * i / count;
              const joint = new THREE.Mesh(new THREE.BoxGeometry(0.009, segHM - 0.02, 0.008), facadeJoint);
              joint.rotation.y = -angle;
              joint.position.set(wx + Math.cos(angle) * along + nx * face, baseY + (yBottom + yTop) / 2,
                wz + Math.sin(angle) * along + nz * face);
              floorGroup.add(joint);
            }
          }

          if (showcase.sourceId.startsWith("residence-") && fi === 0 && rm.id === "living" &&
              edge.side === "E" && !isExt && mat === wallMat && yBottom === 0 && segHM > 2) {
            // Full-height timber panels on the living room's solid return wall.
            const count = Math.max(1, Math.round(segLenM / 0.85));
            const panelW = segLenM / count;
            const nx = Math.sin(angle) * outward;
            const nz = -Math.cos(angle) * outward;
            for (let i = 0; i < count; i++) {
              const offset = -segLenM / 2 + panelW * (i + 0.5);
              const panel = new THREE.Mesh(new THREE.BoxGeometry(panelW - 0.012, segHM - 0.12, 0.024), residenceVeneer);
              panel.rotation.y = -angle;
              panel.position.set(wx + Math.cos(angle) * offset + nx * (thickness / 2 + 0.015),
                baseY + segHM / 2, wz + Math.sin(angle) * offset + nz * (thickness / 2 + 0.015));
              panel.receiveShadow = true;
              floorGroup.add(panel);
            }
          }

          if (mat === wallMat && !isExt && yBottom === 0 && segHM > 0.3) {
            const skirting = new THREE.Mesh(new THREE.BoxGeometry(segLenM, 0.075, thickness + 0.024), skirtingMat);
            skirting.rotation.y = m.rotation.y;
            skirting.position.set(wx, baseY + 0.0375, wz);
            skirting.receiveShadow = true;
            floorGroup.add(skirting);
          }

          if (collectPhysics && addPhysics && yBottom < 1.85) {
            colliders.push({
              cx: wx,
              cy,
              cz: wz,
              hx: segLenM / 2,
              hy: segHM / 2,
              hz: thickness / 2,
              yaw: -angle,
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
              placeBox(sp.t0, sp.t1, 0, WALL_H, WALL_T, wallFinish, true);
            }
          } else if (sp.op.kind === "door") {
            const dh = Math.min(WALL_H - 0.10, sp.op.topCm / 100);
            const dw = (sp.t1 - sp.t0) / 100;
            const style = sp.op.style || (useCurtainWall ? "glass_swing" : "wood_panel");
            // Lintel above door (passable below!)
            placeBox(sp.t0, sp.t1, dh, WALL_H, useCurtainWall ? 0.09 : WALL_T, useCurtainWall ? frameMat : wallFinish, false);

            if (style === "stair_passage" || style === "open") continue;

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

            if (isVillaDesign && isExt && fi === 0 && dw < 2.5 && style !== "roller_shutter") {
              // A projecting entrance canopy with a timber soffit and bronze fascia.
              const canopy = new THREE.Mesh(new THREE.BoxGeometry(dw + 0.9, 0.12, 0.95), facadeStone);
              canopy.position.set(0, dh + 0.12, outward * 0.49);
              canopy.castShadow = true;
              doorGroup.add(canopy);
              const soffit = new THREE.Mesh(new THREE.BoxGeometry(dw + 0.78, 0.025, 0.85), woodDoorMat);
              soffit.position.set(0, dh + 0.045, outward * 0.49);
              doorGroup.add(soffit);
              const fascia = new THREE.Mesh(new THREE.BoxGeometry(dw + 0.94, 0.075, 0.035), facadeBronze);
              fascia.position.set(0, dh + 0.10, outward * 0.97);
              doorGroup.add(fascia);
            }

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
              for (const hz of [-0.036, 0.036]) {
                const base = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.009, 20), brassMat);
                base.position.set(clearW - 0.07, clearH * 0.46, Math.sign(hz) * 0.024);
                base.rotation.x = Math.PI / 2;
                pivot.add(base);
                const lever = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.088, 6, 16), brassMat);
                lever.position.set(clearW - 0.115, clearH * 0.46, hz);
                lever.rotation.z = Math.PI / 2;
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
              placeBox(sp.t0, sp.t1, 0, sillM, WALL_T, wallFinish, true);
              placeBox(sp.t0, sp.t1, topM, WALL_H, WALL_T, wallFinish, false);

              // Build real recessed 3D sliding/casement window unit (matching StyledWindow.tsx)
              const winGroup = new THREE.Group();
              winGroup.position.set(wwx, baseY + sillM + winH / 2, wwz);
              winGroup.rotation.y = -angle;
              floorGroup.add(winGroup);

              if (isVillaDesign && isExt) {
                const face = outward * (WALL_T / 2 + 0.035);
                const addTrim = (x: number, y: number, z: number, w: number, h: number, d: number, material: THREE.Material) => {
                  const trim = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
                  trim.position.set(x, y, z);
                  trim.receiveShadow = true;
                  winGroup.add(trim);
                };
                for (const side of [-1, 1]) {
                  addTrim(side * (winW / 2 + 0.055), 0, face, 0.11, winH + 0.18, 0.12, facadeStone);
                }
                addTrim(0, winH / 2 + 0.065, face, winW + 0.22, 0.13, 0.14, facadeStone);
                if (winW > 1.5) {
                  addTrim(0, winH / 2 + 0.15, outward * (WALL_T / 2 + 0.19), winW + 0.30, 0.045, 0.42, facadeBronze);
                }
              }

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
                const isMovableSash = pi === nPanes - 1;
                const sashParent = isMovableSash ? new THREE.Group() : winGroup;
                if (isMovableSash) {
                  sashParent.userData.dynamicDoor = true;
                  if (nPanes === 1) {
                    // Casement window hinges on its left stile so pushing opens it outward!
                    sashParent.position.set(px - paneW / 2, 0, pz);
                  } else {
                    sashParent.position.set(px, 0, pz);
                  }
                  winGroup.add(sashParent);
                }
                const localX = isMovableSash ? (nPanes === 1 ? paneW / 2 : 0) : px;
                const localZ = isMovableSash ? 0 : pz;
                const sashGlass = new THREE.Mesh(new THREE.BoxGeometry(paneW - 0.03, innerH - 0.04, 0.012), glassMat);
                sashGlass.position.set(localX, 0, localZ);
                sashParent.add(sashGlass);
                // Inner sash stiles
                for (const sx of [-paneW / 2 + 0.016, paneW / 2 - 0.016]) {
                  const st = new THREE.Mesh(new THREE.BoxGeometry(0.032, innerH, 0.03), frameMat);
                  st.position.set(localX + sx, 0, localZ);
                  sashParent.add(st);
                }
                for (const sy of [-innerH / 2 + 0.016, innerH / 2 - 0.016]) {
                  const rl = new THREE.Mesh(new THREE.BoxGeometry(paneW, 0.032, 0.03), frameMat);
                  rl.position.set(localX, sy, localZ);
                  sashParent.add(rl);
                }
                if (isMovableSash) {
                  animatedDoors.push({
                    kind: nPanes >= 2 ? "window_slide" : "window_casement",
                    x: wwx,
                    y: baseY + sillM + winH / 2,
                    z: wwz,
                    doorW: paneW,
                    doorH: innerH,
                    leafA: sashParent,
                    progress: 0,
                    manualOpen: 0,
                    baseLeafX: sashParent.position.x,
                  });
                  if (collectPhysics) {
                    fixtures.push({
                      id: "window",
                      label: nPanes >= 2 ? "推拉观景窗" : "外推观景窗",
                      x: wwx,
                      y: baseY,
                      z: wwz,
                      seatYaw: -angle,
                      seatY: baseY,
                      radius: 2.0,
                    });
                  }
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
    type FurnitureBatch = { first: THREE.Mesh; matrices: THREE.Matrix4[]; instances?: THREE.InstancedMesh };
    const floorBatches = new Map<string, FurnitureBatch>();

    for (const rm of floorRooms) {
      if (onlyRoomId && rm.id !== onlyRoomId) continue;
      const [rx0, rz0] = cmToWorldXZ(rm.x, rm.y, bounds);
      const [rx1, rz1] = cmToWorldXZ(rm.x + rm.w, rm.y + rm.d, bounds);
      const roomFurnGroup = new THREE.Group();
      const repeated = studioReflectionMap ? floorBatches : new Map<string, FurnitureBatch>();
      const batchParent = studioReflectionMap ? floorFurnGroup : roomFurnGroup;
      const supports = new Map<string, THREE.Group>();
      const waitingForSupport = new Map<string, Array<() => void>>();
      const furnitureRay = new THREE.Raycaster();
      const down = new THREE.Vector3(0, -1, 0);
      const placeOnSurface = (holder: THREE.Group, support: THREE.Group) => {
        support.updateWorldMatrix(true, true);
        const bounds = new THREE.Box3().setFromObject(support);
        const point = roomFurnGroup.localToWorld(holder.position.clone());
        const center = bounds.getCenter(new THREE.Vector3());
        point.y = bounds.max.y + 0.06;
        furnitureRay.set(point, down);
        let hit = furnitureRay.intersectObject(support, true).find((h) => h.point.y >= bounds.max.y - 0.14);
        if (!hit) {
          point.x = THREE.MathUtils.lerp(point.x, center.x, 0.45);
          point.z = THREE.MathUtils.lerp(point.z, center.z, 0.45);
          furnitureRay.set(point, down);
          hit = furnitureRay.intersectObject(support, true).find((h) => h.point.y >= bounds.max.y - 0.14);
        }
        if (!hit) return;
        point.y = hit.point.y + 0.003;
        holder.position.copy(roomFurnGroup.worldToLocal(point));
        holder.visible = true;
      };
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
      const contactMatrices: THREE.Matrix4[] = [];
      for (const placed of rm.items) {
        // Staircase handled as walkable physical U-staircase (only when there IS a floor above! Never climb into the top roof slab!)
        if (placed.furnitureId === "staircase-u-shaped") {
          if (!onlyFurniture && fi < showcase.floors.length - 1) {
            buildUStaircase(rm, showcase.floors[fi + 1]?.find((room) => room.id === "stair"), baseY, bounds, floorGroup, colliders, ramps, collectPhysics);
          }
          continue;
        }
        const cat = ZHUYAHOME_CATALOG[placed.furnitureId];
        if (!cat || isSkippedShowcaseItem(cat)) continue;

        const targetW = Math.max(0.05, cat.w * (placed.scaleW ?? 1));
        const targetD = Math.max(0.05, cat.d * (placed.scaleD ?? 1));
        const authoredHeight = Math.max(0.05, cat.h * (placed.scaleH ?? 1));

        const [rawWx, rawWz] = cmToWorldXZ(rm.x + placed.x, rm.y + placed.z, bounds);
        const rotRad = ((placed.rotation ?? 0) * Math.PI) / 180;
        // Pull wall-mounted curved TVs 22cm forward into the room so the deep concave screen stands 100% clear in front of thick walls!
        const wallClrM = cat.category === "tv" || cat.id.includes("tv") ? 0.22 : 0;
        const wx = rawWx + Math.sin(rotRad) * wallClrM;
        const wz = rawWz + Math.cos(rotRad) * wallClrM;
        const isCeilingLamp =
          placed.mountCeiling ||
          (cat.category === "lamp" && (cat.id.includes("pendant") || cat.id.includes("chandelier") || cat.id.includes("ceiling")));
        const isVillaOpenTop = (showcase.id === "villa_pbr" || showcase.id === "villa_glass") && fi === 2 && ext.hasRooftop;
        if (isCeilingLamp && (rm.exteriorStyle === "open" || isVillaOpenTop)) continue;
        const targetH = isCeilingLamp ? Math.min(authoredHeight, WALL_H - 2.12) : authoredHeight;
        const isWallArt = cat.category === "artwork" || cat.category === "exterior_wall_decor" || cat.id === "mirror-cabinet";
        const elevM = isCeilingLamp
          ? WALL_H - targetH - 0.015
          : placed.elevationY
            ? placed.elevationY / 100
            : isWallArt
              ? 1.25
              : 0;

        // The collision shell and streamed furniture use the same clear doorway (exempt garage vehicles & windows!).
        if (elevM < 0.25 && targetH > 0.18 && cat.category !== "rug" && cat.category !== "vehicle" &&
            (placementDoors ?? animatedDoors).some((door) => {
              if (door.kind === "window_slide" || door.kind === "window_casement") return false;
              if (Math.abs(door.y - baseY) > 0.6) return false;
              const yaw = door.leafA.parent!.rotation.y;
              const dx = wx - door.x;
              const dz = wz - door.z;
              const relative = rotRad - yaw;
              const halfW = (targetW * Math.abs(Math.cos(relative)) + targetD * Math.abs(Math.sin(relative))) / 2;
              const halfD = (targetW * Math.abs(Math.sin(relative)) + targetD * Math.abs(Math.cos(relative))) / 2;
              return Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) < door.doorW / 2 + halfW &&
                Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw)) < 0.78 + halfD;
            })) continue;

        // Register interactive [E] fixture for floor-standing interactive furniture
        if (collectPhysics && !placed.mountCeiling && elevM < 0.25) {
          const fx = classifyFixture(cat);
          if (fx) {
            const fixture = {
              id: fx.id,
              label: fx.label,
              x: wx,
              y: baseY,
              z: wz,
              seatYaw: rotRad,
              seatY: baseY + fx.seatY,
              radius: Math.max(1.25, Math.max(targetW, targetD) * 0.72),
              placementId: placed.placementId,
            };
            fixtures.push(fixture);
            if (placed.placementId) fixturesByPlacement.set(placed.placementId, fixture);
          }
        }

        // Register Rapier solid collider for substantial floor-standing furniture
        const skipCollider =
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

        if (!skipCollider && stairStart && stairEndX !== undefined) {
          const cos = Math.abs(Math.cos(rotRad));
          const sin = Math.abs(Math.sin(rotRad));
          const hx = (targetW * cos + targetD * sin) / 2;
          const hz = (targetW * sin + targetD * cos) / 2;
          if (wx + hx > stairStart[0] && wx - hx < stairEndX &&
              wz + hz > stairStart[1] - 0.4 && wz - hz < stairStart[1] + 0.85) continue;
        }

        if (collectPhysics && !skipCollider) {
          colliders.push({
            cx: wx,
            cy: baseY + targetH / 2,
            cz: wz,
            hx: targetW * 0.45,
            hy: targetH / 2,
            hz: targetD * 0.45,
            yaw: rotRad,
            label: `furn_${cat.id}`,
          });
        }

        if (!includeFurniture) continue;
        if (!placed.supportId && !isCeilingLamp && !isWallArt && elevM < 0.05 &&
            !skipCollider && cat.category !== "vehicle" && targetH > 0.3) {
          const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, rotRad, 0, "YXZ"));
          contactMatrices.push(new THREE.Matrix4().compose(
            new THREE.Vector3(wx, baseY + 0.025, wz), rotation,
            new THREE.Vector3(targetW + 0.32, targetD + 0.32, 1),
          ));
        }
        const holder = new THREE.Group();
        holder.name = placed.placementId ?? placed.furnitureId;
        holder.position.set(wx, baseY + elevM + (cat.yOffset || 0), wz);
        holder.rotation.y = rotRad;
        if (placed.mirrorX) holder.scale.x = -1;
        if (placed.mirrorZ) holder.scale.z = -1;
        roomFurnGroup.add(holder);
        if (placed.supportId) holder.visible = false;
        const batchFurnitureParts = (inner: THREE.Group) => {
        // Walkable interiors can hide individual rooms. In the studio
        // the entire floor stays visible, so duplicate parts share a batch.
        holder.updateWorldMatrix(true, true);
        const inverseBatchParent = batchParent.matrixWorld.clone().invert();
        inner.traverseVisible((part) => {
          if (!(part instanceof THREE.Mesh) || part instanceof THREE.SkinnedMesh || Array.isArray(part.material) ||
              part.material.transparent || !part.material.depthWrite || (part.material as THREE.MeshPhysicalMaterial).thickness > 0 ||
              part.morphTargetInfluences?.length) return;
          const key = `${part.geometry.id}:${part.material.id}:${part.receiveShadow}`;
          const transform = inverseBatchParent.clone().multiply(part.matrixWorld);
          if (transform.determinant() <= 0) return;
          const batch = repeated.get(key);
          if (!batch) {
            repeated.set(key, { first: part, matrices: [transform] });
            return;
          }
          batch.matrices.push(transform);
          let instances = batch.instances;
          if (!instances || batch.matrices.length > instances.instanceMatrix.count) {
            const capacity = instances ? instances.instanceMatrix.count * 2 : 4;
            instances?.removeFromParent();
            instances?.dispose();
            instances = new THREE.InstancedMesh(part.geometry, part.material, capacity);
            instances.receiveShadow = part.receiveShadow;
            instances.castShadow = part.castShadow;
            for (let i = 0; i < batch.matrices.length - 1; i++) instances.setMatrixAt(i, batch.matrices[i]!);
            batchParent.add(instances);
            batch.instances = instances;
          }
          batch.first.visible = false;
          part.visible = false;
          instances.setMatrixAt(batch.matrices.length - 1, transform);
          instances.count = batch.matrices.length;
          instances.instanceMatrix.needsUpdate = true;
          instances.computeBoundingSphere();
        });
        };
        const mountFurniture = (afterPlacement?: () => void) => {
          const finish = () => {
            if (holder.visible) afterPlacement?.();
            notifyAssetLoaded?.();
          };
          const fixture = placed.placementId ? fixturesByPlacement.get(placed.placementId) : undefined;
          if (fixture && (fixture.id === "chair" || fixture.id === "sofa")) measureShowcaseSeat(holder, fixture, group);
          if (placed.supportId) {
            const id = placed.supportId;
            const settle = () => {
              const support = supports.get(id);
              if (!support) return;
              placeOnSurface(holder, support);
              finish();
            };
            if (supports.has(id)) settle();
            else {
              const waiting = waitingForSupport.get(id);
              if (waiting) waiting.push(settle);
              else waitingForSupport.set(id, [settle]);
            }
            return;
          }
          if (placed.placementId) {
            supports.set(placed.placementId, holder);
            for (const settle of waitingForSupport.get(placed.placementId) ?? []) settle();
            waitingForSupport.delete(placed.placementId);
          }
          finish();
        };

        if (cat.glbUrl) {
          // Use street-optimized PBR motorcycle in garage instead of skipped raw highpoly mesh
          const glbUrl = /sport_touring_motorcycle_highpoly/i.test(cat.glbUrl)
            ? "/models/vehicles/sport-touring-motorcycle-street.glb"
            : cat.glbUrl;
          void loadCachedGlb(glbUrl, () => !disposed).then((srcScene) => {
            if (disposed || !srcScene || (_modelStats.get(srcScene) ?? 0) > 45000) return;
            pendingMounts.push(() => {
              const clone = srcScene.clone(true);
              const wantsReceiveShadow =
                cat.category === "sofa" ||
                cat.category === "bed" ||
                cat.category === "dining_table" ||
                cat.category === "coffee_table" ||
                cat.category === "desk" ||
                cat.category === "rug" ||
                cat.category === "kitchen_cabinet";
              clone.traverse((ch) => {
                if (ch instanceof THREE.Mesh) {
                  ch.castShadow = false;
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

              if (cat.fit === "fill" && !isCeilingLamp) {
                const kx = ((swapXZ ? targetD : targetW) / rawSize.x) * trim;
                const ky = (targetH / rawSize.y) * trim;
                const kz = ((swapXZ ? targetW : targetD) / rawSize.z) * trim;
                clone.scale.set(kx, ky, kz);
                clone.position.set(-rawCenter.x * kx, -rawBox.min.y * ky, -rawCenter.z * kz);
                inner.add(clone);
              } else if (cat.fit === "tile" && !isCeilingLamp) {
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

              if (isCeilingLamp) {
                const actualTop = new THREE.Box3().setFromObject(inner).max.y;
                holder.position.y = baseY + WALL_H - 0.015 - actualTop;
              }
              holder.add(inner);
              mountFurniture(() => batchFurnitureParts(inner));
            });
            if (!mountFrame) mountFrame = requestAnimationFrame(mountAssets);
          });
        } else {
          // Procedural / Artwork item
          const mesh = buildProceduralItem(cat, placed, targetW, targetD, targetH, notifyAssetLoaded);
          if (isCeilingLamp) {
            const actualTop = new THREE.Box3().setFromObject(mesh).max.y;
            if (Number.isFinite(actualTop)) holder.position.y = baseY + WALL_H - 0.015 - actualTop;
          }
          holder.add(mesh);
          mountFurniture();
        }
      }
      if (contactMatrices.length) {
        const { material, geometry } = contactResources();
        const shadows = new THREE.InstancedMesh(geometry, material, contactMatrices.length);
        contactMatrices.forEach((matrix, index) => shadows.setMatrixAt(index, matrix));
        shadows.name = "furniture_contact_shadows";
        shadows.instanceMatrix.needsUpdate = true;
        shadows.computeBoundingSphere();
        roomFurnGroup.add(shadows);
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

    const isVillaRooftop = (showcase.id === "villa_pbr" || showcase.id === "villa_glass") && ext.hasRooftop && showcase.floors.length >= 3;
    if (isVillaRooftop) {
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
    } else if (showcase.floors.length >= 2) {
      // Multi-story commercial & public venues (2F & 3F): watertight roof slab + white ceiling over EVERY enclosed top-floor room
      // (keeps open sky terraces like f3Terrace open to the sky!)
      const topFloorIdx = showcase.floors.length - 1;
      const topRooms = showcase.floors[topFloorIdx] ?? [];
      const roofY = topFloorIdx * ZHUYAHOME_FLOOR_H + WALL_H + 0.09;
      const ceilingMat = new THREE.MeshStandardMaterial({ color: "#F4F2EC", roughness: 0.86 });
      const membraneMat = new THREE.MeshStandardMaterial({ color: "#8C9096", map: getPlazaTexture(), roughness: 0.90 });
      for (const rm of topRooms) {
        if (rm.exteriorStyle === "open") continue;
        const [tx0, tz0] = cmToWorldXZ(rm.x, rm.y, bounds);
        const [tx1, tz1] = cmToWorldXZ(rm.x + rm.w, rm.y + rm.d, bounds);
        const trw = tx1 - tx0 + WALL_T + 0.12;
        const trd = tz1 - tz0 + WALL_T + 0.12;
        const tcx = (tx0 + tx1) / 2;
        const tcz = (tz0 + tz1) / 2;
        const roof = new THREE.Mesh(new THREE.BoxGeometry(trw, 0.18, trd), slabMat);
        roof.position.set(tcx, roofY, tcz);
        roof.castShadow = true;
        roof.receiveShadow = true;
        group.add(roof);
        const ceilUnder = new THREE.Mesh(new THREE.BoxGeometry(trw - 0.12, 0.02, trd - 0.12), ceilingMat);
        ceilUnder.position.set(tcx, roofY - 0.095, tcz);
        group.add(ceilUnder);
        const mem = new THREE.Mesh(new THREE.BoxGeometry(trw - 0.22, 0.025, trd - 0.22), membraneMat);
        mem.position.set(tcx, roofY + 0.10, tcz);
        mem.receiveShadow = true;
        group.add(mem);
      }
    } else {
      // Single-story commercial sets (Cafe / Office / Restaurant / Diner / Market)
      const roofY = ZHUYAHOME_CLEAR_H + 0.09;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.18, rd), slabMat);
      roof.position.set(rcx, roofY, rcz);
      roof.castShadow = true;
      roof.receiveShadow = true;
      group.add(roof);
      // A recessed membrane keeps the street-facing fascia distinct from the roof surface.
      const membrane = new THREE.Mesh(
        new THREE.BoxGeometry(rw - 0.18, 0.025, rd - 0.18),
        new THREE.MeshStandardMaterial({ color: "#9B9B91", map: getPlazaTexture(), roughness: 0.91 }),
      );
      membrane.position.set(rcx, roofY + 0.101, rcz);
      membrane.receiveShadow = true;
      group.add(membrane);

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

  // Merge static architectural BoxGeometry, ShapeGeometry room floors, and static window glass panes
  // PER FLOOR (`floorShellGroups`) + root roof/courtyard so hundreds of per-room draw calls collapse into
  // ~6-8 GPU draw calls per floor AND occluded floors separated by 2+ slabs can be culled cleanly!
  group.updateMatrixWorld(true);
  const batchStaticContainer = (container: THREE.Group, skipChildGroups: Set<THREE.Object3D>) => {
    const invContainer = new THREE.Matrix4().copy(container.matrixWorld).invert();
    const buckets = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; castShadow: boolean; receiveShadow: boolean }>();
    const toRemove: THREE.Mesh[] = [];
    const collectStatic = (node: THREE.Object3D) => {
      if (node !== container && skipChildGroups.has(node)) return;
      if (node.userData.dynamicDoor || node.name.endsWith("_furniture")) return;
      const isMergeableGeo = node instanceof THREE.Mesh && (node.geometry instanceof THREE.BoxGeometry || node.geometry instanceof THREE.ShapeGeometry);
      const isMergeableMat = isMergeableGeo && !Array.isArray(node.material) && (!node.material.transparent || node.material === glassMat);
      if (isMergeableGeo && isMergeableMat) {
        const mat = node.material as THREE.Material;
        const g = node.geometry.clone();
        const relMat = new THREE.Matrix4().multiplyMatrices(invContainer, node.matrixWorld);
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
    collectStatic(container);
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
      container.add(batchMesh);
    }
  };
  const floorSet = new Set<THREE.Object3D>(floorShellGroups.filter(Boolean));
  const enclosedRoofedComplex =
    showcase.id === "set_daqianli" ||
    showcase.id === "set_mall" ||
    showcase.id === "set_market" ||
    showcase.id === "set_cinema" ||
    showcase.id === "set_metro" ||
    showcase.id === "set_parking";
  for (let fi = 0; fi < floorShellGroups.length; fi++) {
    const fg = floorShellGroups[fi];
    if (!fg) continue;
    batchStaticContainer(fg, new Set());
    // Lower floors enclosed beneath solid concrete floor slabs in multi-story malls are 100% shielded from
    // outdoor directional sun (and anchored by furniture_contact_shadows); skipping 9-tap PCFSoftShadowMap
    // sampling on those enclosed slabs saves ~2.2ms GPU at 2.0x Retina with 0 visual difference!
    if (enclosedRoofedComplex && fi < floorShellGroups.length - 1) {
      fg.traverse((n) => {
        if (n instanceof THREE.Mesh && !n.name.endsWith("_furniture")) {
          n.receiveShadow = false;
        }
      });
    }
  }
  batchStaticContainer(group, floorSet);

  return {
    group,
    bounds,
    colliders,
    ramps,
    fixtures,
    doors: animatedDoors,
    floorShellGroups,
    floorFurnitureGroups,
    roomFurnitureBuckets,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      if (mountFrame) cancelAnimationFrame(mountFrame);
      pendingMounts.length = 0;
      const localMaterials = new Set<THREE.Material>();
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          if (obj instanceof THREE.InstancedMesh) obj.dispose();
          if (!_sharedGeometry.has(obj.geometry)) obj.geometry.dispose();
          for (const material of Array.isArray(obj.material) ? obj.material : [obj.material]) {
            if (!_sharedMaterial.has(material)) localMaterials.add(material);
          }
        }
      });
      for (const material of localMaterials) material.dispose();
      contactTexture?.dispose();
      group.clear();
      if (usesCachedModels && --_furnitureUsers === 0 && _purgePending) purgeZhuyahomeCaches();
    },
  };
}
