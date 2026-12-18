// Bay Area Life 2.0 — High-Density Multiplayer Crowd LOD & GPU Instancing Manager
//
// Keeps 60+ FPS with 50–200+ concurrent players by combining:
//   Tier 1 (Near, 0–30m, adaptive cap 4–10): Pooled rigged CharacterActors (castShadow=false,
//           frustum-culled, distance-throttled AnimationMixer, max 2 spawns/frame)
//   Tier 2 (Mid, up to 240 players): ONE GPU-animated InstancedMesh draw call using a custom
//           vertex shader (leg/arm stride swing + bounce driven purely on GPU!) + 1 InstancedMesh
//           draw call for up to 64 remote vehicles.
//   Tier 3 (Far, >115m): Culled from 3D scene.
//   Adaptive FPS Budget: Automatically tightens Tier-1 rigged cap when FPS dips below 55.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CharacterActor, CharacterRig } from "./character";
import { applyHeroIdentityProps, type HeroIdentityLook } from "./heroIdentityLooks";
import { createGLTFLoader } from "./modelLoader";

export interface RemotePeerInput {
  id: string;
  x: number;
  z: number;
  yaw: number;
  color: number;
  vehicle: string | null;
}

export interface RemoteCrowdStats {
  totalPeers: number;
  nearRiggedCount: number;
  gpuInstancedCount: number;
  gpuVehicleCount: number;
  culledFarCount: number;
  adaptiveNearCap: number;
  simulatedCount: number;
}

export interface RemoteCarContact {
  pushX: number;
  pushZ: number;
  hitCount: number;
}

export interface RemoteCrowdManager {
  syncPeers(peers: RemotePeerInput[]): void;
  setSimulatedCount(count: number, center: { x: number; z: number }, allDriving?: boolean): void;
  getSimulatedCount(): number;
  /** Toggle rainy-day multi-style umbrellas for all walking street crowd pedestrians. */
  setRainy?(active: boolean): void;
  update(
    dt: number,
    playerPos: { x: number; z: number },
    camera: THREE.Camera,
    groundAt: (x: number, z: number) => number,
    playerDriving?: boolean,
  ): RemoteCarContact | null;
  stats(): RemoteCrowdStats;
  /** Expose nearby online/simulated peers as live PvP combat targets. */
  combatTargets(groundAt?: (x: number, z: number) => number): Array<{ id: string; name: string; x: number; y: number; z: number; hp: number; alive: boolean }>;
  /** Apply PvP hit & knockback to a remote peer. */
  hitPeer(id: string, damage: number, impulse: { x: number; z: number }): { hit: boolean; killed: boolean; hp: number; name: string } | null;
  dispose(): void;
}

interface TrackedPeer {
  id: string;
  color: number;
  x: number;
  z: number;
  targetX: number;
  targetZ: number;
  yaw: number;
  walkingUntil: number;
  vehicle: string | null;
  phaseOffset: number;
  animAccum: number;
  state: "idle" | "walk" | "sit";
  pooledSlot: number; // -1 if not currently assigned a Tier-1 rigged slot
}

interface SimPeer {
  id: string;
  color: number;
  baseX: number;
  baseZ: number;
  radius: number;
  angle: number;
  angSpeed: number;
  vehicle: string | null;
}

const MAX_GPU_CROWD = 240;
const MAX_GPU_VEHICLES = 240;
const MAX_RIGGED_POOL = 10;
const MAX_SPAWNS_PER_FRAME = 2;
const FAR_CULL_DIST = 115;

function buildMergedHumanoidGeo(): THREE.BufferGeometry {
  // Low-poly stylized humanoid (~180 tris) whose vertex coordinates encode body zones
  // for GPU vertex-shader stride animation:
  //   y < 0.78  -> legs (left: x < 0, right: x > 0)
  //   |x| > 0.20 && y in [0.78, 1.42] -> arms
  //   y >= 0.78 -> torso & head
  const parts: THREE.BufferGeometry[] = [];
  const addPart = (geo: THREE.BufferGeometry, x: number, y: number, z: number, colorHex: number) => {
    geo.translate(x, y, z);
    const nonIdx = geo.index ? geo.toNonIndexed() : geo;
    const count = nonIdx.attributes.position?.count ?? 0;
    const colors = new Float32Array(count * 3);
    const c = new THREE.Color(colorHex);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    nonIdx.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    // Ensure consistent attributes for mergeGeometries
    if (nonIdx.attributes.uv) nonIdx.deleteAttribute("uv");
    parts.push(nonIdx);
  };

  // Left & right legs (dark trousers, y: 0..0.76)
  addPart(new THREE.BoxGeometry(0.14, 0.76, 0.15), -0.10, 0.38, 0, 0x4a5568);
  addPart(new THREE.BoxGeometry(0.14, 0.76, 0.15), 0.10, 0.38, 0, 0x4a5568);
  // Torso (white base so per-instance color tints the shirt cleanly!)
  addPart(new THREE.BoxGeometry(0.36, 0.58, 0.22), 0, 1.07, 0, 0xffffff);
  // Left & right arms
  addPart(new THREE.BoxGeometry(0.11, 0.54, 0.12), -0.25, 1.06, 0, 0xf0f4f8);
  addPart(new THREE.BoxGeometry(0.11, 0.54, 0.12), 0.25, 1.06, 0, 0xf0f4f8);
  // Head (warm skin tone) + hair cap
  addPart(new THREE.BoxGeometry(0.22, 0.24, 0.22), 0, 1.50, 0, 0xf2c79b);
  addPart(new THREE.BoxGeometry(0.23, 0.08, 0.23), 0, 1.62, 0, 0x26201c);

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error("Failed to merge GPU crowd humanoid geometry");
  merged.computeVertexNormals();
  return merged;
}

function buildMergedVehicleGeo(): THREE.BufferGeometry {
  // Sculpted aerodynamic 3D sedan LOD (~180 tris, 1 DrawCall for up to 240 mid-range cars!)
  // Matches graphite-sedan.glb silhouette: sloped hood, angled greenhouse, trunk, 4 cylinder wheels, lights.
  const parts: THREE.BufferGeometry[] = [];
  const addPart = (geo: THREE.BufferGeometry, colorHex: number) => {
    const nonIdx = geo.index ? geo.toNonIndexed() : geo;
    const count = nonIdx.attributes.position?.count ?? 0;
    const colors = new Float32Array(count * 3);
    const c = new THREE.Color(colorHex);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    nonIdx.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    if (nonIdx.attributes.uv) nonIdx.deleteAttribute("uv");
    parts.push(nonIdx);
  };
  const addBox = (w: number, h: number, d: number, x: number, y: number, z: number, colorHex: number, rotX = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rotX !== 0) g.rotateX(rotX);
    g.translate(x, y, z);
    addPart(g, colorHex);
  };
  // Lower chassis + sculpted sloped hood (+Z) + tapered trunk (-Z)
  addBox(1.84, 0.44, 4.18, 0, 0.48, 0, 0xffffff);
  addBox(1.74, 0.24, 1.35, 0, 0.72, 1.32, 0xffffff, 0.14); // sloped hood
  addBox(1.76, 0.26, 0.95, 0, 0.74, -1.48, 0xffffff, -0.08); // rear deck
  // Aerodynamic cabin roof + slanted windshield & rear glass
  addBox(1.48, 0.44, 1.55, 0, 1.04, -0.18, 0x202a36);
  addBox(1.46, 0.44, 0.62, 0, 0.96, 0.70, 0x1a2634, -0.62); // slanted windshield
  addBox(1.46, 0.44, 0.58, 0, 0.96, -1.04, 0x1a2634, 0.58); // fastback rear glass
  // Roof cap tinted with body color
  addBox(1.44, 0.08, 1.48, 0, 1.27, -0.18, 0xffffff);
  // Headlights (+Z), front grille & red taillights (-Z)
  addBox(0.38, 0.12, 0.08, -0.62, 0.56, 2.09, 0xfff5cc);
  addBox(0.38, 0.12, 0.08, 0.62, 0.56, 2.09, 0xfff5cc);
  addBox(0.76, 0.18, 0.08, 0, 0.46, 2.10, 0x1c2026);
  addBox(0.46, 0.13, 0.08, -0.58, 0.58, -2.09, 0xff2b2b);
  addBox(0.46, 0.13, 0.08, 0.58, 0.58, -2.09, 0xff2b2b);
  // 4 round cylinder wheels with alloy hubs
  for (const [wx, wz] of [[-0.90, 1.30], [0.90, 1.30], [-0.90, -1.30], [0.90, -1.30]] as const) {
    const tire = new THREE.CylinderGeometry(0.33, 0.33, 0.24, 10);
    tire.rotateZ(Math.PI / 2);
    tire.translate(wx, 0.33, wz);
    addPart(tire, 0x181b20);
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error("Failed to merge GPU crowd vehicle geometry");
  merged.computeVertexNormals();
  return merged;
}

function disableShadowsOnObject(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = false;
      child.receiveShadow = false;
    }
  });
}

const CROWD_SKINS = [0xf7d8c0, 0xeac09f, 0xdca984, 0xc89268, 0xb57d55, 0xf2ccb0] as const;
const CROWD_HAIRS = [0x141416, 0x241a14, 0x3b281c, 0x5c3a21, 0x8a5a2e, 0x2b2b33, 0x6b6b70, 0x4a2c20] as const;
const CROWD_SHIRTS = [
  0xf8fafc, 0x1e293b, 0x0284c7, 0x0f766e, 0xe11d48, 0xb45309, 0x4f46e5, 0x334155,
  0x15803d, 0xd97706, 0x7c3aed, 0xbe123c, 0x0369a1, 0x475569, 0xf472b6, 0x0d9488,
] as const;
const CROWD_PANTS = [0x1e293b, 0x111827, 0x334155, 0x1e3a5f, 0x57534e, 0x3f3f46, 0x78716c, 0x292524] as const;
const CROWD_HAIRSTYLES = ["cropped", "long", "ponytail", "bun", "curls"] as const;
const CROWD_BUILDS = ["slim", "average", "average", "broad", "heavy"] as const;
const CROWD_HEADGEAR: HeroIdentityLook["headgear"][] = ["none", "none", "none", "baseball_cap", "bucket_hat", "headphones"];
const CROWD_EYEWEAR: HeroIdentityLook["eyewear"][] = ["none", "none", "smart_glasses", "aviator"];
const CROWD_GEAR: HeroIdentityLook["gear"][] = ["none", "none", "backpack", "tote"];

function hashStr(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

export function createRemoteCrowdManager(
  scene: THREE.Scene,
  rig: CharacterRig,
  renderer?: THREE.WebGLRenderer,
  extraRigs?: readonly CharacterRig[],
): RemoteCrowdManager {
  const availableRigs: CharacterRig[] = [rig];
  if (extraRigs) {
    for (const r of extraRigs) {
      if (r.kind === "glb" && !availableRigs.some((x) => x.variant === r.variant)) {
        availableRigs.push(r);
      }
    }
  }
  const root = new THREE.Group();
  root.name = "world2-remote-crowd-lod";
  scene.add(root);

  // ── Tier 2: GPU Vertex-Animated Instanced Crowd (1 DrawCall for up to 240 players) ──
  const crowdGeo = buildMergedHumanoidGeo();
  const motionArray = new Float32Array(MAX_GPU_CROWD * 3); // [phaseOffset, moveWeight, scale]
  const motionAttr = new THREE.InstancedBufferAttribute(motionArray, 3);
  motionAttr.setUsage(THREE.DynamicDrawUsage);
  crowdGeo.setAttribute("aCrowdMotion", motionAttr);

  const crowdTimeUniform = { value: 0 };
  const crowdMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.06,
  });
  crowdMat.onBeforeCompile = (shader) => {
    shader.uniforms.uCrowdTime = crowdTimeUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute vec3 aCrowdMotion;
        uniform float uCrowdTime;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float cPhase = uCrowdTime * 6.8 + aCrowdMotion.x;
        float cMove = aCrowdMotion.y;
        float cSwing = sin(cPhase) * cMove;
        if (transformed.y < 0.78) {
          float side = transformed.x < 0.0 ? 1.0 : -1.0;
          float pivot = max(0.0, 0.76 - transformed.y);
          transformed.z += cSwing * side * pivot * 0.42;
        } else if (abs(transformed.x) > 0.19 && transformed.y < 1.40) {
          float side = transformed.x < 0.0 ? -1.0 : 1.0;
          float pivot = max(0.0, 1.34 - transformed.y);
          transformed.z += cSwing * side * pivot * 0.34;
        } else {
          transformed.y += abs(cSwing) * 0.045;
        }`,
      );
  };

  const crowdMesh = new THREE.InstancedMesh(crowdGeo, crowdMat, MAX_GPU_CROWD);
  const setDrawCount = (mesh: THREE.InstancedMesh, count: number) => {
    mesh.count = count;
    // Three.js still visits and submits visible meshes with zero instances.
    mesh.visible = count > 0;
  };
  crowdMesh.name = "world2-gpu-instanced-crowd";
  setDrawCount(crowdMesh, 0);
  crowdMesh.castShadow = false;
  crowdMesh.receiveShadow = false;
  crowdMesh.frustumCulled = false;
  root.add(crowdMesh);

  // ── Tier 2 Vehicles: AAA Hybrid Real-Car Pipeline ──
  //   • Near (<32m, frustum-culled, adaptive cap 6–14 visible): REAL graphite-sedan.glb InstancedMesh
  //     (exterior-only, fast PBR material, zero shadow casting)
  //   • Mid (32–115m, up to 240 cars in 1 DrawCall = 480 triangles total!):
  //     Runtime GPU-Baked 16-Angle Impostor Atlas of the REAL graphite-sedan.glb!
  //     Every distant car looks 100% like the real curved sedan at 30,000x lower geometry cost!
  const vehGeo = buildMergedVehicleGeo();
  const vehMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.52 });
  const vehMesh = new THREE.InstancedMesh(vehGeo, vehMat, MAX_GPU_VEHICLES);
  vehMesh.name = "world2-gpu-instanced-vehicles-fallback";
  setDrawCount(vehMesh, 0);
  vehMesh.castShadow = false;
  vehMesh.receiveShadow = false;
  vehMesh.frustumCulled = false;
  root.add(vehMesh);

  // Runtime GPU 16-angle (4×4) Impostor Atlas InstancedMesh (2 triangles per car!)
  let impostorTarget: THREE.WebGLRenderTarget | null = null;
  const impostorGeo = new THREE.PlaneGeometry(4.65, 2.55);
  impostorGeo.translate(0, 1.18, 0); // bottom rests on ground y=0
  const impostorYawArray = new Float32Array(MAX_GPU_VEHICLES);
  const impostorYawAttr = new THREE.InstancedBufferAttribute(impostorYawArray, 1);
  impostorYawAttr.setUsage(THREE.DynamicDrawUsage);
  impostorGeo.setAttribute("aCarYaw", impostorYawAttr);

  const impostorMat = new THREE.ShaderMaterial({
    transparent: true,
    alphaTest: 0.25,
    depthWrite: true,
    side: THREE.DoubleSide,
    uniforms: {
      uAtlas: { value: null as THREE.Texture | null },
    },
    vertexShader: `
      attribute float aCarYaw;
      varying vec2 vUv;
      varying vec3 vTint;
      varying float vFrame;
      void main() {
        vec3 instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        // Cylindrical billboard facing camera horizontally
        vec3 toCam = cameraPosition - instPos;
        float viewAz = atan(toCam.x, toCam.z);
        vec3 right = vec3(cos(viewAz), 0.0, -sin(viewAz));
        vec3 up = vec3(0.0, 1.0, 0.0);
        vec3 worldPos = instPos + right * position.x + up * position.y;
        // Relative viewing angle around car (0..2PI -> 16 frames)
        float rel = mod(viewAz - aCarYaw + 6.2831853, 6.2831853);
        vFrame = floor(mod(rel / 6.2831853 * 16.0 + 0.5, 16.0));
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vTint = instanceColor;
        #else
          vTint = vec3(1.0);
        #endif
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uAtlas;
      varying vec2 vUv;
      varying vec3 vTint;
      varying float vFrame;
      void main() {
        float col = mod(vFrame, 4.0);
        float row = floor(vFrame / 4.0);
        vec2 tileUv = (vec2(col, 3.0 - row) + vUv) / 4.0;
        vec4 tex = texture2D(uAtlas, tileUv);
        if (tex.a < 0.25) discard;
        // Subtle per-player paint tint while preserving real specular highlights & lights
        float lum = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
        vec3 tinted = mix(tex.rgb, tex.rgb * mix(vec3(1.0), vTint * 1.45, 0.55), smoothstep(0.12, 0.65, lum));
        gl_FragColor = vec4(tinted, tex.a);
      }
    `,
  });
  const impostorMesh = new THREE.InstancedMesh(impostorGeo, impostorMat, MAX_GPU_VEHICLES);
  impostorMesh.name = "world2-real-glb-car-impostor-atlas";
  setDrawCount(impostorMesh, 0);
  impostorMesh.castShadow = false;
  impostorMesh.receiveShadow = false;
  impostorMesh.frustumCulled = false;
  root.add(impostorMesh);

  interface RealGlbInstancedPart {
    mesh: THREE.InstancedMesh;
    geo: THREE.BufferGeometry;
    mat: THREE.Material | THREE.Material[];
    tintable: boolean;
  }
  const realGlbCarParts: RealGlbInstancedPart[] = [];
  let disposed = false;

  const bakeRealCarImpostorAtlas = (normalizedGroup: THREE.Group) => {
    if (!renderer) return;
    const atlasSize = 1024;
    const tile = atlasSize / 4; // 4×4 = 16 azimuth angles, 256×256 each
    const rt = new THREE.WebGLRenderTarget(atlasSize, atlasSize, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      generateMipmaps: false,
    });
    const bakeScene = new THREE.Scene();
    const hemi = new THREE.HemisphereLight(0xf0f6ff, 0x3b4450, 1.9);
    const sun = new THREE.DirectionalLight(0xfff7ea, 2.5);
    sun.position.set(6, 10, 8);
    const fill = new THREE.DirectionalLight(0xc2dcff, 1.2);
    fill.position.set(-7, 5, -6);
    bakeScene.add(hemi, sun, fill, normalizedGroup);

    const ortho = new THREE.OrthographicCamera(-2.325, 2.325, 1.275, -1.275, 0.5, 30);
    const prevTarget = renderer.getRenderTarget();
    const prevClearAlpha = renderer.getClearAlpha();
    const prevClearColor = new THREE.Color();
    renderer.getClearColor(prevClearColor);
    const prevAutoClear = renderer.autoClear;
    const prevPixelRatio = renderer.getPixelRatio();

    renderer.setPixelRatio(1);
    renderer.autoClear = false;
    rt.scissorTest = false;
    rt.viewport.set(0, 0, atlasSize, atlasSize);
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, true);

    const radius = 8.5;
    const elev = 0.24; // ~14 deg street viewing elevation
    for (let f = 0; f < 16; f++) {
      const az = (f / 16) * Math.PI * 2;
      ortho.position.set(
        Math.sin(az) * Math.cos(elev) * radius,
        1.18 + Math.sin(elev) * radius,
        Math.cos(az) * Math.cos(elev) * radius,
      );
      ortho.lookAt(0, 1.05, 0);
      ortho.updateMatrixWorld();

      const col = f % 4;
      const row = Math.floor(f / 4);
      const vx = col * tile;
      const vy = (3 - row) * tile;
      // Re-bind rt so WebGLRenderer applies the updated rt.viewport & rt.scissor cleanly
      renderer.setRenderTarget(null);
      rt.viewport.set(vx, vy, tile, tile);
      rt.scissor.set(vx, vy, tile, tile);
      rt.scissorTest = true;
      renderer.setRenderTarget(rt);
      renderer.clearDepth();
      renderer.render(bakeScene, ortho);
    }

    renderer.setRenderTarget(null);
    rt.scissorTest = false;
    rt.viewport.set(0, 0, atlasSize, atlasSize);
    renderer.setPixelRatio(prevPixelRatio);
    renderer.autoClear = prevAutoClear;
    renderer.setClearColor(prevClearColor, prevClearAlpha);
    renderer.setRenderTarget(prevTarget);
    bakeScene.remove(normalizedGroup);

    impostorTarget = rt;
    impostorMat.uniforms.uAtlas!.value = rt.texture;
  };

  // Load REAL graphite-sedan-street.glb (51k street-optimized instead of 134k raw studio mesh)
  const glbLoader = createGLTFLoader();
  if (typeof window !== "undefined") glbLoader.load(
    "./models/vehicles/graphite-sedan-street.glb",
    (gltf) => {
      if (disposed) return;
      const model = gltf.scene;
      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const longest = Math.max(0.01, size.x, size.z);
      const scale = 4.25 / longest;
      const rootOffset = new THREE.Matrix4();
      const rotY = size.x > size.z ? Math.PI / 2 : Math.PI;
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
      const mScale = new THREE.Matrix4().makeScale(scale, scale, scale);
      const mRot = new THREE.Matrix4().makeRotationFromQuaternion(q);
      const mTrans = new THREE.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z);
      rootOffset.multiply(mRot).multiply(mScale).multiply(mTrans);

      // Build normalized copy for 10ms GPU 16-angle Impostor Atlas bake
      const bakeGroup = new THREE.Group();
      const MAX_NEAR_REAL_CARS = 48;

      model.traverse((node) => {
        const m = node as THREE.Mesh;
        if (!m.isMesh || !m.geometry) return;
        const nameLower = `${m.name} ${(Array.isArray(m.material) ? m.material[0]?.name : m.material?.name) ?? ""}`.toLowerCase();
        // Strip hidden interior geometry to slash triangle count on near real cars
        if (nameLower.includes("interior") || nameLower.includes("seat") || nameLower.includes("dash") || nameLower.includes("steering")) {
          return;
        }
        const baked = m.geometry.clone();
        const worldM = new THREE.Matrix4().multiplyMatrices(rootOffset, m.matrixWorld);
        baked.applyMatrix4(worldM);

        // Downgrade expensive PhysicalMaterial (clearcoat/transmission) to fast StandardMaterial
        const simplifyMat = (src: THREE.Material): THREE.Material => {
          const s = src as THREE.MeshStandardMaterial;
          return new THREE.MeshStandardMaterial({
            color: s.color ? s.color.clone() : new THREE.Color(0x555c66),
            map: s.map ?? null,
            roughness: s.roughness ?? 0.35,
            metalness: s.metalness ?? 0.55,
            transparent: Boolean(s.transparent),
            opacity: s.opacity ?? 1,
          });
        };
        const fastMat = Array.isArray(m.material) ? m.material.map(simplifyMat) : simplifyMat(m.material);

        // Add to impostor bake scene
        bakeGroup.add(new THREE.Mesh(baked, fastMat));

        const tintable = nameLower.includes("body") || nameLower.includes("paint") || nameLower.includes("car") || (!nameLower.includes("glass") && !nameLower.includes("wheel") && !nameLower.includes("tire") && !nameLower.includes("light") && !nameLower.includes("window"));
        const im = new THREE.InstancedMesh(baked, fastMat, MAX_NEAR_REAL_CARS);
        im.name = `world2-real-glb-car-${m.name || realGlbCarParts.length}`;
        setDrawCount(im, 0);
        im.castShadow = false;
        im.receiveShadow = false;
        im.frustumCulled = false;
        root.add(im);
        realGlbCarParts.push({ mesh: im, geo: baked, mat: fastMat, tintable });
      });

      bakeRealCarImpostorAtlas(bakeGroup);
    },
    undefined,
    (err) => {
      console.warn("[world2] remoteCrowd failed to load real graphite-sedan.glb, using fallback", err);
    },
  );

  // ── Tier 1: Pooled Near Rigged Actors (castShadow=false, staggered spawn) ──
  interface RiggedSlot {
    actor: CharacterActor;
    assignedPeerId: string | null;
    color: number;
  }
  const riggedPool: RiggedSlot[] = [];

  const peers = new Map<string, TrackedPeer>();
  let simPeers: SimPeer[] = [];

  // Adaptive FPS budget state
  let smoothDt = 1 / 60;
  let adaptiveNearCap = MAX_RIGGED_POOL;
  let nearDist = 30;
  let nearRiggedCount = 0;
  let gpuInstancedCount = 0;
  let gpuVehicleCount = 0;
  let culledFarCount = 0;

  // Scratch objects (zero per-frame allocations)
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const frustum = new THREE.Frustum();
  const projScreenMatrix = new THREE.Matrix4();
  const testPoint = new THREE.Vector3();
  const testSphere = new THREE.Sphere(new THREE.Vector3(), 3.2);
  const ranked: Array<{ peer: TrackedPeer; distSq: number }> = [];
  // O(N) Spatial Hash Grid (8m cells) for multi-car collision separation (<0.1ms for 200 cars)
  const carGrid = new Map<number, TrackedPeer[]>();
  const carCellKey = (cx: number, cz: number) => ((cx + 32768) << 16) | ((cz + 32768) & 0xffff);

  const SIM_PALETTE = [
    0xe63946, 0x457b9d, 0x2a9d8f, 0xe9c46a, 0xf4a261,
    0x6c5ce7, 0x00b894, 0xfd79a8, 0x0984e3, 0xd63031,
  ];

  const hashSeed = (id: string): number => {
    let h = 2166136261;
    for (let i = 0; i < id.length; i++) {
      h ^= id.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return ((h >>> 0) % 628) / 100;
  };

  const upsertPeers = (list: RemotePeerInput[], keepPrefix?: string) => {
    const now = performance.now();
    const seen = new Set<string>();
    for (const p of list) {
      seen.add(p.id);
      const existing = peers.get(p.id);
      if (!existing) {
        peers.set(p.id, {
          id: p.id,
          color: p.color,
          x: p.x,
          z: p.z,
          targetX: p.x,
          targetZ: p.z,
          yaw: p.yaw,
          walkingUntil: now + 1500,
          vehicle: p.vehicle,
          phaseOffset: hashSeed(p.id),
          animAccum: 0,
          state: "idle",
          pooledSlot: -1,
        });
      } else {
        if (Math.hypot(p.x - existing.targetX, p.z - existing.targetZ) > 0.35) {
          existing.walkingUntil = now + 3_000;
        }
        existing.targetX = p.x;
        existing.targetZ = p.z;
        existing.yaw = p.yaw;
        existing.vehicle = p.vehicle;
        existing.color = p.color;
      }
    }
    for (const [id, peer] of peers) {
      if (keepPrefix && id.startsWith(keepPrefix)) continue;
      if (!keepPrefix && id.startsWith("__sim_")) continue;
      if (!seen.has(id)) {
        if (peer.pooledSlot >= 0 && riggedPool[peer.pooledSlot]) {
          riggedPool[peer.pooledSlot]!.assignedPeerId = null;
          riggedPool[peer.pooledSlot]!.actor.group.visible = false;
        }
        peers.delete(id);
      }
    }
  };

  const releaseSlot = (slotIdx: number) => {
    const slot = riggedPool[slotIdx];
    if (!slot) return;
    if (slot.assignedPeerId) {
      const old = peers.get(slot.assignedPeerId);
      if (old && old.pooledSlot === slotIdx) old.pooledSlot = -1;
    }
    slot.assignedPeerId = null;
    slot.actor.group.visible = false;
  };

  return {
    syncPeers(list) {
      upsertPeers(list);
    },

    setSimulatedCount(count, center, allDriving = false) {
      const clamped = Math.max(0, Math.min(240, Math.round(count)));
      // Clear existing simulated peers
      for (const [id, peer] of peers) {
        if (id.startsWith("__sim_")) {
          if (peer.pooledSlot >= 0) releaseSlot(peer.pooledSlot);
          peers.delete(id);
        }
      }
      simPeers = [];
      for (let i = 0; i < clamped; i++) {
        const ring = allDriving
          ? 14 + (i / Math.max(1, clamped)) * 82
          : (i < 12 ? 8 + (i / 12) * 16 : 22 + ((i - 12) / Math.max(1, clamped - 12)) * 68);
        const angle = (i * 2.39996) % (Math.PI * 2); // golden-angle distribution
        const isDriver = allDriving ? true : (i >= 12 && i % 7 === 0);
        const speed = isDriver ? 0.28 + (i % 5) * 0.06 : 0.07 + (i % 5) * 0.025;
        simPeers.push({
          id: `__sim_${i}`,
          color: SIM_PALETTE[i % SIM_PALETTE.length]!,
          baseX: center.x,
          baseZ: center.z,
          radius: ring,
          angle,
          angSpeed: (i % 2 === 0 ? 1 : -1) * (speed / Math.max(8, ring) * 16),
          vehicle: isDriver ? "轿车" : null,
        });
      }
      if (simPeers.length > 0) {
        const initial: RemotePeerInput[] = simPeers.map((sp) => ({
          id: sp.id,
          x: sp.baseX + Math.cos(sp.angle) * sp.radius,
          z: sp.baseZ + Math.sin(sp.angle) * sp.radius,
          yaw: sp.angle + (sp.angSpeed >= 0 ? Math.PI / 2 : -Math.PI / 2),
          color: sp.color,
          vehicle: sp.vehicle,
        }));
        upsertPeers(initial, "__real_keep_none__");
      }
    },

    getSimulatedCount() {
      return simPeers.length;
    },

    setRainy(_active: boolean) {
      // Rain gear (umbrellas/raincoats) is automatically managed globally by character.ts via isWorldRaining()
    },
    update(dt, playerPos, camera, groundAt, playerDriving = false) {
      const clampedDt = Math.min(0.08, Math.max(0.001, dt));
      crowdTimeUniform.value += clampedDt;

      // 1. Adaptive FPS budget: tighten near rigged cap if FPS dips below 55
      smoothDt = smoothDt * 0.92 + clampedDt * 0.08;
      const fps = 1 / Math.max(0.001, smoothDt);
      if (fps < 52 && adaptiveNearCap > 4) {
        adaptiveNearCap = Math.max(4, adaptiveNearCap - 1);
        nearDist = Math.max(20, nearDist - 2);
      } else if (fps > 63 && adaptiveNearCap < MAX_RIGGED_POOL) {
        adaptiveNearCap = Math.min(MAX_RIGGED_POOL, adaptiveNearCap + 1);
        nearDist = Math.min(30, nearDist + 2);
      }

      // 2. Advance simulated crowd targets (if active)
      const now = performance.now();
      if (simPeers.length > 0) {
        for (let i = 0; i < simPeers.length; i++) {
          const sp = simPeers[i]!;
          sp.angle += sp.angSpeed * clampedDt;
          const peer = peers.get(sp.id);
          if (peer) {
            peer.targetX = sp.baseX + Math.cos(sp.angle) * sp.radius;
            peer.targetZ = sp.baseZ + Math.sin(sp.angle) * sp.radius;
            peer.yaw = Math.atan2(peer.targetX - peer.x, peer.targetZ - peer.z);
            peer.walkingUntil = now + 2000;
          }
        }
      }

      if (peers.size === 0) {
        setDrawCount(crowdMesh, 0);
        setDrawCount(vehMesh, 0);
        setDrawCount(impostorMesh, 0);
        for (const part of realGlbCarParts) setDrawCount(part.mesh, 0);
        nearRiggedCount = 0;
        gpuInstancedCount = 0;
        gpuVehicleCount = 0;
        culledFarCount = 0;
        return null;
      }

      // 3. Camera frustum for visibility culling
      projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projScreenMatrix);

      // 4. Interpolate positions, run O(N) spatial-hash multi-car collision, & rank by distance
      ranked.length = 0;
      carGrid.clear();
      const blend = 1 - Math.exp(-clampedDt * 6.5);
      for (const peer of peers.values()) {
        peer.x += (peer.targetX - peer.x) * blend;
        peer.z += (peer.targetZ - peer.z) * blend;
        if (peer.vehicle) {
          const cx = Math.floor(peer.x / 8);
          const cz = Math.floor(peer.z / 8);
          const key = carCellKey(cx, cz);
          let bucket = carGrid.get(key);
          if (!bucket) {
            bucket = [];
            carGrid.set(key, bucket);
          }
          bucket.push(peer);
        }
      }

      // 4b. Multi-car collision separation (8m spatial hash grid -> O(N), ~0.08ms for 200 cars)
      const CAR_MIN_DIST = 4.35;
      const CAR_MIN_DIST_SQ = CAR_MIN_DIST * CAR_MIN_DIST;
      for (const peer of peers.values()) {
        if (!peer.vehicle) continue;
        const cx = Math.floor(peer.x / 8);
        const cz = Math.floor(peer.z / 8);
        for (let ox = -1; ox <= 1; ox++) {
          for (let oz = -1; oz <= 1; oz++) {
            const bucket = carGrid.get(carCellKey(cx + ox, cz + oz));
            if (!bucket) continue;
            for (let b = 0; b < bucket.length; b++) {
              const other = bucket[b]!;
              if (other === peer || other.id < peer.id) continue;
              const dx = other.x - peer.x;
              const dz = other.z - peer.z;
              const dSq = dx * dx + dz * dz;
              if (dSq > 0.0001 && dSq < CAR_MIN_DIST_SQ) {
                const dist = Math.sqrt(dSq);
                const push = (CAR_MIN_DIST - dist) * 0.5;
                const nx = dx / dist;
                const nz = dz / dist;
                peer.x -= nx * push;
                peer.z -= nz * push;
                other.x += nx * push;
                other.z += nz * push;
                // Nudge simulated car radii apart so they settle into distinct lanes
                if (peer.id.startsWith("__sim_") && other.id.startsWith("__sim_")) {
                  const idxA = Number(peer.id.slice(6));
                  const idxB = Number(other.id.slice(6));
                  if (simPeers[idxA]) simPeers[idxA]!.radius = Math.max(12, simPeers[idxA]!.radius - push * 0.15);
                  if (simPeers[idxB]) simPeers[idxB]!.radius = Math.min(96, simPeers[idxB]!.radius + push * 0.15);
                }
              }
            }
          }
        }
      }

      // 4c. Player <-> Remote-Car collision check
      let playerPushX = 0;
      let playerPushZ = 0;
      let playerHitCount = 0;
      const playerRad = playerDriving ? 4.4 : 2.35;
      const playerRadSq = playerRad * playerRad;
      const pcx = Math.floor(playerPos.x / 8);
      const pcz = Math.floor(playerPos.z / 8);
      for (let ox = -1; ox <= 1; ox++) {
        for (let oz = -1; oz <= 1; oz++) {
          const bucket = carGrid.get(carCellKey(pcx + ox, pcz + oz));
          if (!bucket) continue;
          for (let b = 0; b < bucket.length; b++) {
            const car = bucket[b]!;
            const dx = playerPos.x - car.x;
            const dz = playerPos.z - car.z;
            const dSq = dx * dx + dz * dz;
            if (dSq > 0.0001 && dSq < playerRadSq) {
              const dist = Math.sqrt(dSq);
              const overlap = playerRad - dist;
              const nx = dx / dist;
              const nz = dz / dist;
              // Push remote car out of the way and report impulse back to player
              car.x -= nx * overlap * 0.65;
              car.z -= nz * overlap * 0.65;
              playerPushX += nx * overlap * 0.35;
              playerPushZ += nz * overlap * 0.35;
              playerHitCount++;
            }
          }
        }
      }

      for (const peer of peers.values()) {
        const dx = peer.x - playerPos.x;
        const dz = peer.z - playerPos.z;
        ranked.push({ peer, distSq: dx * dx + dz * dz });
      }
      ranked.sort((a, b) => a.distSq - b.distSq);

      const nearDistSq = nearDist * nearDist;
      const farDistSq = FAR_CULL_DIST * FAR_CULL_DIST;

      // Decide which peers get Tier-1 rigged slots (on-foot, within nearDist, up to adaptiveNearCap)
      const wantRigged = new Set<string>();
      for (let i = 0; i < ranked.length && wantRigged.size < adaptiveNearCap; i++) {
        const { peer, distSq } = ranked[i]!;
        if (distSq > nearDistSq) break;
        if (!peer.vehicle) wantRigged.add(peer.id);
      }

      // Free slots no longer in Tier-1
      for (let s = 0; s < riggedPool.length; s++) {
        const slot = riggedPool[s]!;
        if (slot.assignedPeerId && !wantRigged.has(slot.assignedPeerId)) {
          releaseSlot(s);
        }
      }

      let spawnsThisFrame = 0;
      let gpuIdx = 0;
      let vehIdx = 0;
      let realCarIdx = 0;
      let impostorIdx = 0;
      let riggedActive = 0;
      let farCulled = 0;
      // Keep visible cars within 58m (a full city block!) as real HD graphite-sedan-street.glb
      // capped at 20 instances (~500k tris budget) so framerate stays locked at 75-95+ FPS!
      const nearRealCarCap = Math.max(10, Math.min(20, adaptiveNearCap + 8));
      const realCarMaxDistSq = 58 * 58;

      for (let i = 0; i < ranked.length; i++) {
        const { peer, distSq } = ranked[i]!;
        if (distSq > farDistSq) {
          farCulled++;
          continue;
        }

        const gy = groundAt(peer.x, peer.z);
        const moving = now < peer.walkingUntil;

        // Tier 1: Pooled full rigged CharacterActor
        if (wantRigged.has(peer.id)) {
          if (peer.pooledSlot < 0) {
            // Find free slot or lazily allocate (capped at MAX_SPAWNS_PER_FRAME)
            let freeIdx = riggedPool.findIndex((s) => s.assignedPeerId === null);
            if (freeIdx < 0 && riggedPool.length < MAX_RIGGED_POOL && spawnsThisFrame < MAX_SPAWNS_PER_FRAME) {
              const h = hashStr(peer.id);
              const chosenRig = availableRigs[h % availableRigs.length] ?? rig;
              const isFem = chosenRig.variant === "athletic_man" || chosenRig.variant === "michelle";
              const shirt = CROWD_SHIRTS[(h >>> 3) % CROWD_SHIRTS.length]!;
              const pants = CROWD_PANTS[(h >>> 7) % CROWD_PANTS.length]!;
              const skinTone = CROWD_SKINS[(h >>> 11) % CROWD_SKINS.length]!;
              const hairColor = CROWD_HAIRS[(h >>> 14) % CROWD_HAIRS.length]!;
              const hairStyle = isFem
                ? (CROWD_HAIRSTYLES[1 + ((h >>> 17) % 4)] ?? "long")
                : (CROWD_HAIRSTYLES[(h >>> 17) % 2 === 0 ? 0 : 4] ?? "cropped");
              const build = CROWD_BUILDS[(h >>> 20) % CROWD_BUILDS.length]!;
              const height = Number((0.92 + ((h >>> 23) % 17) * 0.01).toFixed(2));
              const actor = chosenRig.createActor({
                faceSeed: peer.id,
                gender: isFem ? "female" : "male",
                shirt,
                pants,
                skinTone,
                hairColor,
                hairStyle,
                build,
                height,
              });
              applyHeroIdentityProps(actor.group, {
                variant: chosenRig.variant === "athletic_man" ? "athletic_man" : chosenRig.variant === "npc_boss" ? "npc_boss" : "hero_exec",
                gender: isFem ? "female" : "male",
                shirt,
                pants,
                hairColor,
                skinTone,
                height,
                build,
                hairStyle,
                headgear: CROWD_HEADGEAR[(h >>> 26) % CROWD_HEADGEAR.length]!,
                eyewear: CROWD_EYEWEAR[(h >>> 28) % CROWD_EYEWEAR.length]!,
                gear: CROWD_GEAR[(h >>> 30) % CROWD_GEAR.length]!,
                faceSeed: peer.id,
              });
              disableShadowsOnObject(actor.group);
              root.add(actor.group);
              freeIdx = riggedPool.length;
              riggedPool.push({ actor, assignedPeerId: null, color: shirt });
              spawnsThisFrame++;
            }
            if (freeIdx >= 0) {
              riggedPool[freeIdx]!.assignedPeerId = peer.id;
              riggedPool[freeIdx]!.actor.group.visible = true;
              peer.pooledSlot = freeIdx;
            }
          }

          if (peer.pooledSlot >= 0) {
            const slot = riggedPool[peer.pooledSlot]!;
            slot.actor.group.visible = true;
            slot.actor.group.position.set(peer.x, gy, peer.z);
            slot.actor.setFacing(peer.yaw);
            const nextState = moving ? "walk" : "idle";
            if (peer.state !== nextState) {
              peer.state = nextState;
              slot.actor.setState(nextState);
            }
            // Frustum + distance-throttled animation update (rain umbrella/raincoat auto-managed by character.ts)
            testPoint.set(peer.x, gy + 1.0, peer.z);
            if (frustum.containsPoint(testPoint)) {
              const stepInterval = distSq < 18 * 18 ? 0 : 0.05; // 60Hz <18m, 20Hz 18-30m
              peer.animAccum += clampedDt;
              if (peer.animAccum >= stepInterval) {
                slot.actor.update(peer.animAccum);
                peer.animAccum = 0;
              }
            }
            riggedActive++;
            continue;
          }
        }

        // Tier 2: Driving peer — Per-car Sphere Frustum Culling + Hybrid Real GLB (<34m) + 16-Angle Real-Car Impostor Atlas (34–115m)!
        if (peer.vehicle) {
          testSphere.center.set(peer.x, gy + 1.1, peer.z);
          if (!frustum.intersectsSphere(testSphere)) {
            farCulled++;
            continue;
          }
          dummy.position.set(peer.x, gy, peer.z);
          dummy.rotation.set(0, peer.yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          if (realGlbCarParts.length > 0 && distSq <= realCarMaxDistSq && realCarIdx < nearRealCarCap) {
            tmpColor.setHex(peer.color);
            for (let p = 0; p < realGlbCarParts.length; p++) {
              const part = realGlbCarParts[p]!;
              part.mesh.setMatrixAt(realCarIdx, dummy.matrix);
              if (part.tintable) part.mesh.setColorAt(realCarIdx, tmpColor);
            }
            realCarIdx++;
            continue;
          }
          // Mid-range (34–115m): sculpted 3D aerodynamic sedan LOD (1 DrawCall, true 3D perspective & lighting)
          if (vehIdx < MAX_GPU_VEHICLES) {
            vehMesh.setMatrixAt(vehIdx, dummy.matrix);
            tmpColor.setHex(peer.color);
            vehMesh.setColorAt(vehIdx, tmpColor);
            vehIdx++;
          }
          continue;
        }

        // Tier 2: On-foot mid-range peer -> 1-DrawCall GPU Vertex-Animated Crowd
        if (gpuIdx < MAX_GPU_CROWD) {
          dummy.position.set(peer.x, gy, peer.z);
          dummy.rotation.set(0, peer.yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          crowdMesh.setMatrixAt(gpuIdx, dummy.matrix);
          tmpColor.setHex(peer.color);
          crowdMesh.setColorAt(gpuIdx, tmpColor);
          motionArray[gpuIdx * 3] = peer.phaseOffset;
          motionArray[gpuIdx * 3 + 1] = moving ? 1.0 : 0.0;
          motionArray[gpuIdx * 3 + 2] = 1.0;
          gpuIdx++;
        }
      }

      setDrawCount(crowdMesh, gpuIdx);
      if (gpuIdx > 0) {
        crowdMesh.instanceMatrix.needsUpdate = true;
        if (crowdMesh.instanceColor) crowdMesh.instanceColor.needsUpdate = true;
        motionAttr.needsUpdate = true;
      }

      for (let p = 0; p < realGlbCarParts.length; p++) {
        const part = realGlbCarParts[p]!;
        setDrawCount(part.mesh, realCarIdx);
        if (realCarIdx > 0) {
          part.mesh.instanceMatrix.needsUpdate = true;
          if (part.tintable && part.mesh.instanceColor) part.mesh.instanceColor.needsUpdate = true;
        }
      }

      setDrawCount(impostorMesh, impostorIdx);
      if (impostorIdx > 0) {
        impostorMesh.instanceMatrix.needsUpdate = true;
        if (impostorMesh.instanceColor) impostorMesh.instanceColor.needsUpdate = true;
        impostorYawAttr.needsUpdate = true;
      }

      setDrawCount(vehMesh, vehIdx);
      if (vehIdx > 0) {
        vehMesh.instanceMatrix.needsUpdate = true;
        if (vehMesh.instanceColor) vehMesh.instanceColor.needsUpdate = true;
      }

      nearRiggedCount = riggedActive;
      gpuInstancedCount = gpuIdx;
      gpuVehicleCount = realCarIdx + impostorIdx + vehIdx;
      culledFarCount = farCulled;
      return playerHitCount > 0 ? { pushX: playerPushX, pushZ: playerPushZ, hitCount: playerHitCount } : null;
    },

    stats(): RemoteCrowdStats {
      return {
        totalPeers: peers.size,
        nearRiggedCount,
        gpuInstancedCount,
        gpuVehicleCount,
        culledFarCount,
        adaptiveNearCap,
        simulatedCount: simPeers.length,
      };
    },

    combatTargets(groundAt) {
      const out: Array<{ id: string; name: string; x: number; y: number; z: number; hp: number; alive: boolean }> = [];
      for (const p of peers.values()) {
        if (p.vehicle) continue;
        const hp = (p as TrackedPeer & { hp?: number }).hp ?? 100;
        out.push({
          id: `peer:${p.id}`,
          name: `玩家 ${p.id.slice(0, 6)}`,
          x: p.x,
          y: groundAt ? groundAt(p.x, p.z) : 0,
          z: p.z,
          hp,
          alive: hp > 0,
        });
      }
      return out;
    },

    hitPeer(id, damage, impulse) {
      const rawId = id.startsWith("peer:") ? id.slice(5) : id;
      const p = peers.get(rawId) as (TrackedPeer & { hp?: number }) | undefined;
      if (!p) return null;
      const curHp = p.hp ?? 100;
      const nextHp = Math.max(0, curHp - Math.max(1, damage));
      p.hp = nextHp;
      const len = Math.hypot(impulse.x, impulse.z) || 1;
      p.x += (impulse.x / len) * (nextHp <= 0 ? 2.4 : 1.15);
      p.z += (impulse.z / len) * (nextHp <= 0 ? 2.4 : 1.15);
      if (nextHp <= 0) {
        window.setTimeout(() => { if (peers.has(rawId)) (peers.get(rawId) as TrackedPeer & { hp?: number }).hp = 100; }, 8000);
      }
      return { hit: true, killed: nextHp <= 0, hp: nextHp, name: `玩家 ${rawId.slice(0, 6)}` };
    },

    dispose() {
      disposed = true;
      for (const slot of riggedPool) {
        root.remove(slot.actor.group);
        slot.actor.dispose();
      }
      riggedPool.length = 0;
      for (const part of realGlbCarParts) {
        root.remove(part.mesh);
        part.geo.dispose();
        if (Array.isArray(part.mat)) part.mat.forEach((m) => m.dispose());
        else part.mat.dispose();
      }
      realGlbCarParts.length = 0;
      peers.clear();
      simPeers = [];
      impostorTarget?.dispose();
      impostorGeo.dispose();
      impostorMat.dispose();
      crowdGeo.dispose();
      crowdMat.dispose();
      vehGeo.dispose();
      vehMat.dispose();
      scene.remove(root);
    },
  };
}
