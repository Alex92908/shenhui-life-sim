import * as THREE from "three";

/** Shared Blender surface samples. One map covers every polygon of that class. */
export type SurfaceKind = "asphalt" | "concrete" | "grass" | "pavers" | "forest" | "sand" | "rock" | "water";

const images = new Map<SurfaceKind, HTMLImageElement>();
const waiters = new Map<SurfaceKind, Array<() => void>>();
const textures = new Map<SurfaceKind, THREE.Texture>();

function ready(kind: SurfaceKind): HTMLImageElement | null {
  const image = images.get(kind);
  return image && image.complete && image.naturalWidth > 0 ? image : null;
}

export function whenSurfaceReady(kind: SurfaceKind, apply: () => void): void {
  if (ready(kind)) {
    apply();
    return;
  }
  const list = waiters.get(kind) ?? [];
  list.push(apply);
  waiters.set(kind, list);
}

const PHOTO_SURFACES: Partial<Record<SurfaceKind, string>> = {
  asphalt: "/textures/polyhaven/asphalt_diff.jpg",
  concrete: "/textures/ambientcg/plaza_concrete_color.jpg",
  grass: "/textures/polyhaven/grass_ground_diff.jpg",
  pavers: "/textures/urban-concrete-tile.jpg",
  forest: "/textures/polyhaven/forest_floor_diff.jpg",
};

function preload(kind: SurfaceKind): void {
  if (typeof Image === "undefined") return;
  const image = new Image();
  image.onload = () => {
    images.set(kind, image);
    const pending = waiters.get(kind) ?? [];
    waiters.delete(kind);
    for (const apply of pending) apply();
  };
  image.src = PHOTO_SURFACES[kind] ?? `/models/world/surfaces/${kind}.png?v=2`;
}

for (const kind of ["asphalt", "concrete", "grass", "pavers", "forest", "sand", "rock", "water"] as const) preload(kind);

/** Draw the baked sample into a canvas. Returns false until the image has loaded. */
export function paintSurface(canvas: HTMLCanvasElement, kind: SurfaceKind): boolean {
  const image = ready(kind);
  if (!image) return false;
  const context = canvas.getContext("2d");
  if (!context) return false;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  if (kind === "pavers") {
    // A 3 m sample with staggered 600 x 300 mm slabs. Bake the joints once.
    const w = canvas.width / 5, h = canvas.height / 10;
    for (let row = 0; row < 10; row++) {
      for (let col = -1; col < 5; col++) {
        const x = (col + (row % 2) * .5) * w, y = row * h;
        context.fillStyle = `rgba(89,72,55,${((col + 5 + row*3) % 5) * .028})`;
        context.fillRect(x, y, w, h);
        context.strokeStyle = "rgba(52,45,41,.54)";
        context.lineWidth = 1;
        context.strokeRect(x + .5, y + .5, w - 1, h - 1);
      }
    }
  }
  return true;
}

/** One repeating canvas per class. Callers may share the returned texture. */
export function surfaceCanvas(kind: SurfaceKind): THREE.Texture {
  const existing = textures.get(kind);
  if (existing) return existing;
  if (typeof document === "undefined") {
    const fallback = new THREE.DataTexture(new Uint8Array([236, 234, 228, 255]), 1, 1);
    fallback.colorSpace = THREE.SRGBColorSpace;
    fallback.wrapS = THREE.RepeatWrapping;
    fallback.wrapT = THREE.RepeatWrapping;
    fallback.needsUpdate = true;
    fallback.userData.surfaceKit = kind;
    textures.set(kind, fallback);
    return fallback;
  }
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = PHOTO_SURFACES[kind] ? 512 : 256;
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = "#eceae4";
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  // areaGeometry uses an 18 m grid. Keep whole repeats across tile origins.
  if (kind === "pavers" || kind === "grass") texture.repeat.setScalar(6);
  texture.anisotropy = 8;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.userData.surfaceKit = kind;
  textures.set(kind, texture);
  const paint = () => {
    if (!paintSurface(canvas, kind)) return;
    texture.needsUpdate = true;
  };
  whenSurfaceReady(kind, paint);
  return texture;
}

/** Which baked sample a ground-cover material key should use. */
export function coverKind(key: string): SurfaceKind {
  if (key === "asphalt" || key === "paved") return "asphalt";
  if (key === "paving") return "pavers";
  if (key === "concrete" || key === "terracotta") return "concrete";
  if (key === "sand" || key === "beach") return "sand";
  if (key === "forest" || key === "scrub" || key === "wood") return "forest";
  if (key === "water") return "water";
  return "grass";
}
