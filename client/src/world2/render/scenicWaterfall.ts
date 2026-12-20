import * as THREE from "three";
import { createGLTFLoader } from "../gameplay/modelLoader";

export interface ScenicWaterfallHandle {
  group: THREE.Group;
  update(dt: number): void;
  dispose(): void;
}

function makeWaterfallTex(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Deep translucent turquoise water base
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, "rgba(186,230,253,0.12)");
  grad.addColorStop(0.18, "rgba(56,189,248,0.72)");
  grad.addColorStop(0.5, "rgba(224,242,254,0.92)");
  grad.addColorStop(0.82, "rgba(56,189,248,0.72)");
  grad.addColorStop(1, "rgba(186,230,253,0.12)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 512);

  // Vertical foaming white cascade streaks (seamless wrap along Y)
  for (let i = 0; i < 95; i++) {
    const x = 18 + ((i * 73) % 220);
    const y = (i * 137) % 512;
    const h = 48 + (i % 5) * 28;
    const w = 3 + (i % 4) * 2.4;
    const alpha = 0.25 + (i % 4) * 0.16;
    ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
    ctx.fillRect(x, y, w, h);
    if (y + h > 512) ctx.fillRect(x, y - 512, w, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2.2);
  return tex;
}

function makePoolWaterTex(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#0e7490";
  ctx.fillRect(0, 0, 256, 256);

  // Soft sunlit emerald-turquoise caustic ripples
  for (let i = 0; i < 60; i++) {
    const x = (i * 53) % 256;
    const y = (i * 97) % 256;
    const rx = 18 + (i % 4) * 10;
    const ry = 6 + (i % 3) * 4;
    ctx.strokeStyle = i % 2 === 0 ? "rgba(165,243,252,0.34)" : "rgba(45,212,191,0.28)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0.2, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function makeSoftMistTex(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  g.addColorStop(0, "rgba(240,249,255,0.65)");
  g.addColorStop(0.45, "rgba(224,242,254,0.28)");
  g.addColorStop(1, "rgba(224,242,254,0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let _rockeryProtoPromise: Promise<THREE.Object3D | null> | null = null;
function loadRockeryPrototype(): Promise<THREE.Object3D | null> {
  if (_rockeryProtoPromise) return _rockeryProtoPromise;
  _rockeryProtoPromise = createGLTFLoader()
    .loadAsync("./models/world/scenic/gba-lingnan-rockery.glb?v=1")
    .then((gltf) => {
      gltf.scene.traverse((n) => {
        if (n instanceof THREE.Mesh) {
          n.castShadow = false;
          n.receiveShadow = true;
        }
      });
      return gltf.scene as THREE.Object3D;
    })
    .catch((err) => {
      console.warn("[scenicWaterfall] Failed to load gba-lingnan-rockery.glb:", err);
      return null;
    });
  return _rockeryProtoPromise;
}

/**
 * Animated 3D Cliffside Scenic Waterfall + Shimmering Turquoise Plunge Pool + Flowing Stream.
 * Lightweight GPU UV-scrolling + soft radial mist sprites + Blender sculpted granite rockery.
 */
export function createScenicWaterfall(
  dropHeight = 20.5,
  width = 5.4,
  includeRockery = false,
): ScenicWaterfallHandle {
  const group = new THREE.Group();
  group.name = "world2-scenic-waterfall";
  const extraDisposables: Array<{ dispose(): void }> = [];
  let disposed = false;

  // Load crisp Blender-sculpted Lingnan stacked granite rockery & cut-stone pool coping
  if (includeRockery && typeof window !== "undefined") {
    void loadRockeryPrototype().then((proto) => {
      if (!proto || disposed) return;
      const rockery = proto.clone(true);
      const sy = dropHeight / 6.4;
      const sx = width / 3.2;
      rockery.scale.set(sx, sy, Math.min(sx, sy));
      group.add(rockery);
    });
  }

  const cascadeTex = makeWaterfallTex();
  const cascadeTex2 = cascadeTex ? cascadeTex.clone() : null;
  if (cascadeTex2) {
    cascadeTex2.needsUpdate = true;
    cascadeTex2.repeat.set(1, 1.5);
  }
  const poolTex = makePoolWaterTex();

  // Curved primary waterfall curtain (arcs gracefully forward off the cliff lip into the plunge pool)
  const buildCurtainGeo = (w: number, h: number, forwardBulge: number) => {
    const geo = new THREE.PlaneGeometry(w, h, 8, 18);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i); // +h/2 at top, -h/2 at bottom
      const v = (h * 0.5 - y) / h; // 0 at crest -> 1 at plunge
      // Parabolic projectile arc of falling water
      const z = Math.sin(v * Math.PI * 0.5) * forwardBulge;
      const spread = 1.0 + v * 0.24;
      pos.setX(i, pos.getX(i) * spread);
      pos.setY(i, (1 - v) * h + 0.35);
      pos.setZ(i, z);
    }
    geo.computeVertexNormals();
    return geo;
  };

  const mainMat = new THREE.MeshStandardMaterial({
    map: cascadeTex,
    color: 0xe0f2fe,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.22,
    transparent: true,
    opacity: 0.88,
    roughness: 0.14,
    metalness: 0.06,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
      const forwardBulge = includeRockery ? 2.6 : 4.4;
  const mainCurtain = new THREE.Mesh(buildCurtainGeo(width, dropHeight, forwardBulge), mainMat);
  group.add(mainCurtain);

  // Secondary misty veil layer scrolling slightly faster for rich parallax depth
  const veilMat = new THREE.MeshBasicMaterial({
    map: cascadeTex2 ?? cascadeTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const veilCurtain = new THREE.Mesh(buildCurtainGeo(width * 1.16, dropHeight, forwardBulge + 0.4), veilMat);
  group.add(veilCurtain);

  // Shimmering turquoise plunge pool + flowing outlet stream at base of cliff
  const poolMat = new THREE.MeshPhysicalMaterial({
    map: poolTex,
    color: 0x22d3ee,
    emissive: 0x0e7490,
    emissiveIntensity: 0.18,
    roughness: 0.08,
    metalness: 0.08,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: 0.90,
  });
  const poolRadius = includeRockery ? 6.0 : 7.8;
  const poolZ = includeRockery ? 4.4 : 5.2;
  const pool = new THREE.Mesh(new THREE.CircleGeometry(poolRadius, 28), poolMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0, 0.36, poolZ);
  group.add(pool);

  if (!includeRockery) {
    const stream = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 14.0), poolMat);
    stream.rotation.x = -Math.PI / 2;
    stream.position.set(0.6, 0.34, 15.8);
    stream.rotation.z = -0.14;
    group.add(stream);
  }

  // 3 expanding white splash foam rings where the cascade hits the plunge pool
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const foamRings: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.85, 24), ringMat.clone());
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.40 + i * 0.015, 4.5);
    group.add(ring);
    foamRings.push(ring);
  }

  // Soft radial-gradient spray mist sprites at the plunge impact zone (zero faceted polygon balls!)
  const mistTex = makeSoftMistTex();
  const mistMat = new THREE.SpriteMaterial({
    map: mistTex,
    color: 0xf0f9ff,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  if (mistTex) extraDisposables.push(mistTex);
  const mistPuffs: Array<{ mesh: THREE.Sprite; phase: number; baseX: number; baseZ: number }> = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Sprite(mistMat);
    const baseX = (i - 2.5) * 0.85;
    const baseZ = (includeRockery ? 2.6 : 4.2) + (i % 2) * 0.7;
    m.position.set(baseX, 0.9, baseZ);
    m.scale.set(2.4, 2.4, 1);
    group.add(m);
    mistPuffs.push({ mesh: m, phase: i * 1.05, baseX, baseZ });
  }

  let clock = 0;
  return {
    group,
    update(dt: number) {
      const step = Math.min(0.05, dt);
      clock += step;
      if (cascadeTex) cascadeTex.offset.y += step * 1.55;
      if (cascadeTex2) cascadeTex2.offset.y += step * 2.15;
      if (poolTex) {
        poolTex.offset.y -= step * 0.38;
        poolTex.offset.x = Math.sin(clock * 0.55) * 0.08;
      }
      for (let i = 0; i < foamRings.length; i++) {
        const ring = foamRings[i]!;
        const p = (clock * 0.72 + i / foamRings.length) % 1;
        const s = 0.75 + p * 2.35;
        ring.scale.set(s, s, 1);
        (ring.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.62;
      }
      for (let i = 0; i < mistPuffs.length; i++) {
        const item = mistPuffs[i]!;
        const p = (clock * 0.55 + item.phase) % 1;
        item.mesh.position.set(
          item.baseX + Math.sin(clock * 1.1 + item.phase) * 0.55,
          0.75 + p * 3.8,
          item.baseZ + p * 1.4,
        );
        const s = 1.6 + Math.sin(p * Math.PI) * 1.8;
        item.mesh.scale.set(s, s, 1);
      }
    },
    dispose() {
      disposed = true;
      cascadeTex?.dispose();
      cascadeTex2?.dispose();
      poolTex?.dispose();
      mainMat.dispose();
      veilMat.dispose();
      poolMat.dispose();
      ringMat.dispose();
      mistMat.dispose();
      for (const r of foamRings) (r.material as THREE.Material).dispose();
      for (const d of extraDisposables) d.dispose();
    },
  };
}
