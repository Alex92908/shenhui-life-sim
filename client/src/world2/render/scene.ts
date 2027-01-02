import { setPavementWetness } from "./wetPavement";
import { updateVisibleWorldMatrices } from "./visibleWorldMatrices";
import type { WorldFrameCallbacks } from "./worldFrameQueue";
// Bay Area Life 2.0 — renderer: scene (real meters).
//
// `createWorld2Scene(container, city)` owns the renderer, camera, lights,
// fog, ground and sky. It does NOT build city geometry — street-mode road
// and building meshes come from `createChunkStreamer`; the complete merged
// road group is built on demand only in map mode. The harness drives
// `update(dt, focus)` from its own requestAnimationFrame loop (same
// shape as the World2App stub scene this replaces, including `getCameraYaw`
// for the character controller and drag-to-rotate yaw).
//
// Scale notes (all meters):
//   * Street fog near 26 / far 88 — the 10g values scaled for 32 m render
//     chunks. The 10g invariant is asserted in streaming.ts: the 96 m full
//     detail radius covers the fog boundary.
//   * Map fog near 800 / far 2000 keeps the current 1.2 km slice visible.
//   * Street camera: ~3.5 m behind the player, height floor 1.6 m (legacy
//     street-mode numbers); eye height 2.4 m, looking at focus + 1.5 m.
//   * Sun shadows ONLY in street mode, in a local shadow map aligned to the world.
//     Map mode turns the shadow caster off (a 500 m shadow map would be a
//     blurry waste).
//   * pixelRatio is capped at 1.25 on desktop and 1 on narrow/mobile
//     screens; render cost grows roughly with the square of this value.
//   * Ground: one base plane under the near (24 m) tile and the Shenzhen-wide
//     SRTM mesh. The plane stays at the street datum so the rest of the city
//     is not left over a pit.
import * as THREE from "three";
import type { AssetWarmupLog, TimedGpuSample } from "./frameDiagnostics";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { createBloomOutputPass, WorldBloomPass } from "./worldBloom";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { type SliceCity } from "../cityData";
import { HONGKONG_COAST, HONGKONG_PLACES } from "../data/hongkongWide";
import { HUIZHOU_COAST, HUIZHOU_PLACES } from "../data/huizhouWide";
import { REGION_GROUND_M } from "../data/shenzhenBlocks";
import { CITY_FRAME, CITY_GROUND_M } from "../data/shenzhenWide";
import type { PerfStats } from "./hud";
import type { ChunkStreamer } from "./streaming";
import { buildSrtmTerrain, type SrtmTerrain } from "./terrain";
import { createStreetRelief } from "./streetRelief";
import type { CoastData } from "./mappedCoast";

/** Street fog (m): near / far — the 10g numbers, already meters. */
export const STREET_FOG_NEAR = 62;
export const STREET_FOG_FAR = 88;
// Street mode only streams detailed geometry around the player and fades the
// rest of the world by 88 m. A 48 km far plane still submits every visible
// region backdrop mesh to Three.js, even though fog makes it indistinguishable.
// Keep a 1 km horizon for silhouettes while culling the rest; bird's-eye mode
// sets its own much larger far plane below.
const STREET_CAMERA_FAR = 2_400;
/** Map fog (m): the whole city outline stays clear. Street fog is unchanged. */
export const MAP_FOG_NEAR = 220_000;
export const MAP_FOG_FAR = 600_000;
/** Third-person street camera: distance behind the focus, eye height, height floor. */
export const STREET_CAM_DIST = 3.6;
export const STREET_CAM_HEIGHT = 1.85;
export const STREET_CAM_HEIGHT_FLOOR = 1.15;

export type StreetCameraPreset = "medium" | "close" | "far" | "fpp";
/** Cover the nearby street with margin for the camera and shadow-map recentering. */
export const SHADOW_HALF_EXTENT = 68;

let nanSphereTraceInstalled = false;
function traceInvalidGeometryBounds(scene: THREE.Scene): void {
  if (
    nanSphereTraceInstalled ||
    !(location.hostname === "localhost" || location.hostname === "127.0.0.1") ||
    new URLSearchParams(location.search).get("trace") !== "geometry"
  ) return;
  nanSphereTraceInstalled = true;
  const original = THREE.BufferGeometry.prototype.computeBoundingSphere;
  THREE.BufferGeometry.prototype.computeBoundingSphere = function computeBoundingSphereWithTrace() {
    original.call(this);
    if (!Number.isFinite(this.boundingSphere?.radius)) {
      const positions = this.attributes.position?.array;
      const owners: Array<Record<string, unknown>> = [];
      scene.traverse((object) => {
        if ((object as THREE.Mesh).isMesh && (object as THREE.Mesh).geometry === this) {
          const path: string[] = [];
          for (let node: THREE.Object3D | null = object; node; node = node.parent) {
            path.push(node.name ? `${node.type}(${node.name})` : node.type);
          }
          const mesh = object as THREE.Mesh;
          mesh.updateWorldMatrix(true, false);
          owners.push({
            path: path.join(" <- "),
            worldPosition: mesh.getWorldPosition(new THREE.Vector3()).toArray(),
            geometry: this.type,
            materials: (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((material) => material.type),
            userData: mesh.userData,
          });
        }
      });
      console.error("[world2] invalid geometry bounds", JSON.stringify({
        id: this.id,
        name: this.name,
        type: this.type,
        positionCount: this.attributes.position?.count,
        owners,
        sample: positions ? Array.from(positions.slice(0, 12)) : null,
        stack: new Error().stack,
      }));
    }
  };
}

export type GraphicsQualityPreset = "performance" | "balanced" | "high" | "ultra" | "supreme";

interface SlowDrawLog {
  at: number;
  ms: number;
  objectPath: string[];
  model?: string;
  material: string;
  programsAdded: number;
  texturesAdded: number;
  offscreen: boolean;
}

export interface World2Scene {
  shoreFloor(): import("./shoreFloor").ShoreFloor | undefined;
  setShoreRoads(roads: SliceCity["roads"]): void;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  isHighRefresh(): boolean;
  update(dt: number, focus: { x: number; y?: number; z: number }, frameIntervalMs?: number, indoors?: boolean, moving?: boolean, aircraftDistance?: number, allowWarmup?: boolean, indoorAvatar?: THREE.Object3D, gpuSampleRafAt?: number): void;
  /** Prepare textures and shader programs in separate idle jobs. */
  recentSlowDraws(): readonly SlowDrawLog[];
  warmObject(object: THREE.Object3D, onReady: () => void, priority?: boolean | "street" | "ground", prepareMorphs?: boolean): () => void;
  /** Upload a large layer's textures in small batches before making it visible. */
  warmTextures(object: THREE.Object3D, onReady: () => void): void;
  setMode(mode: "street" | "map"): void;
  setMapZoom(zoom: number): void;
  getMapZoom(): number;
  setMapTilt?(tilt: number, azimuth?: number): void;
  getMapTilt?(): number;
  setRoadWetness?(wetness: number): void;
  getRoadWetness?(): number;
  setConsoleUltraMode?(enabled: boolean): void;
  getConsoleUltraMode?(): boolean;
  setBloomStrength?(strength: number): void;
  getBloomStrength?(): number;
  setQualityPreset?(preset: GraphicsQualityPreset): void;
  getQualityPreset?(): GraphicsQualityPreset;
  /** Third-person camera distance in metres, clamped to keep the player readable. */
  setStreetCameraDistance(distance: number): void;
  getStreetCameraDistance(): number;
  /** Set the local in-game hour (0–24), driving daylight and facade lights. */
  setTimeOfDay(hour: number): void;
  /** Multiplier for the normal 72-minute in-game day; 144 = 30-second time-lapse. */
  setTimeScale(scale: number): void;
  getTimeOfDay(): number;
  setRain(enabled: boolean): void;
  /** Camera yaw (radians) — the character controller steers against this. */
  getCameraYaw(): number;
  getCameraPitch?(): number;
  cycleCameraPreset?(): StreetCameraPreset;
  getCameraPreset?(): StreetCameraPreset;
  setCameraPreset?(preset: StreetCameraPreset): void;
  /** Render the current view and return a PNG data URL. Called in the same turn as the draw, so the buffer is still readable. */
  captureFrame(): string;
  captureNextFrame(callback: (png: string) => void): void;
  /** Copy the canvas in the same turn as each draw. Used while recording video. */
  setFrameGrabber(grab: ((canvas: HTMLCanvasElement) => void) | null): void;
  /** Scenic lens looks out from the eyes. Selfie lens faces the character. */
  setPhotoLook(mode: "scene" | "selfie" | null): void;
  addCameraShake?(trauma: number, pitchKick?: number): void;
  setAimZoom?(active: boolean, scopeZoom?: boolean | "sniper8x"): void;
  setFppEyeHeight?(eyeHeightM: number): void;
  setTunnelRenderer(hook: TunnelRenderer | null, openings?: (renderer:THREE.WebGLRenderer,camera:THREE.PerspectiveCamera)=>void): void;
  setBeforeRenderCameraHook?(hook: ((camera: THREE.PerspectiveCamera, dt: number) => void) | null): void;
  setRideCamera(pose: { view: THREE.Vector3; target: THREE.Vector3 } | null): void;
  setPassengerCamera(pose: { view: THREE.Vector3; target: THREE.Vector3; interior?: boolean } | null): void;
  setYaw(yaw: number, snap?: boolean): void;
  getYaw?(): number;
  /** GTA 6 / Sleeping Dogs gentle auto-follow camera: softly aligns behind moving character when not manually orbiting. */
  nudgeYawToward?(targetYaw: number, dt: number, rate?: number): void;
  /** Rapier broadphase query for the third-person camera spring arm. */
  setBuildingCameraCast(query: ((origin: THREE.Vector3, direction: THREE.Vector3, maxDistance: number, radius: number) => number | null) | null): void;
  /** Install the matching Rapier surface when the asynchronous near DEM arrives. */
  setUnderwater(active: boolean): void;
  setUnderwaterDepth?(depthM: number): void;
  setCameraGroundHeightAt(sample: (x: number, z: number) => number): void;
  setTerrainColliderSink(sink: ((positions: Float32Array, indices: Uint32Array) => void) | null): void;
  updateStreetGround(focus: { x: number; z: number }, city: SliceCity): void;
  updateVisualGround(focus: { x: number; z: number }): void;
  groundGeometryId(): number;
  groundHeightAt(x: number, z: number): number;
  /** Feed chunk numbers into stats() (harness-owned streamer). */
  attachChunkStreamer(streamer: ChunkStreamer | null): void;
  stats(includeGpuBreakdown?: boolean): PerfStats;
  recentAssetWork(): readonly AssetWarmupLog[];
  recentGpuWork(): readonly TimedGpuSample[];
  renderPhases(): Readonly<Record<string, number>>;
  dispose(): void;
}

export function createWorld2Scene(container: HTMLElement, city: SliceCity, coastData?: Promise<CoastData | null>, terrainFrames?: WorldFrameCallbacks, initialFocus?: { x: number; z: number }): World2Scene {
  const compactViewport = window.innerWidth < 900;
  const renderer = new THREE.WebGLRenderer({
    // Standard hardware 24-bit depth buffer (near=0.55) enables full GPU Early-Z & Hi-Z culling
    // on Apple Silicon / Metal (logarithmicDepthBuffer writes gl_FragDepth and kills Early-Z!).
    antialias: true,
    stencil: true,
    powerPreference: "high-performance",
    logarithmicDepthBuffer: false,
  });
  // Keep default pixel ratio capped at 1.0 (<=1.65M px) so Retina / 4K displays stay locked at 100–120 FPS
  // instead of burning 2x fragment-shader fillrate at 1.35x; Ultra mode still enables full native Retina DPR.
  const deviceRatio = window.devicePixelRatio || 1;
  const PR_LADDER = [0.75, 0.85, 1.0, 1.2].filter((r) => r <= Math.max(1.0, Math.min(deviceRatio, 1.2)));
  const ULTRA_PR_LADDER = [1.0, 1.25, 1.5].map((r) => Math.min(deviceRatio, r));
  let ultraPrIndex = ULTRA_PR_LADDER.length - 1;
  const maxRenderPixels = compactViewport ? 1_250_000 : 1_850_000;
  let prIndex = Math.max(0, PR_LADDER.indexOf(1.0));
  while (prIndex > 0 && container.clientWidth * container.clientHeight * PR_LADDER[prIndex]! ** 2 > maxRenderPixels) prIndex--;
  let qualityPreset: GraphicsQualityPreset = compactViewport ? "balanced" : "high";
  let prCheckFrames = 0;
  let prCooldown = 0;
  let highRefreshSamples = 0;
  let highRefresh = false;
  let lastShadowAt = -Infinity;
  const lastShadowFocus = new THREE.Vector3(Infinity, Infinity, Infinity);
  const lastShadowLight = new THREE.Vector3();
  const shadowFocus = new THREE.Vector3();
  const shadowLight = new THREE.Vector3();
  const shadowRight = new THREE.Vector3();
  const shadowUp = new THREE.Vector3();
  renderer.setPixelRatio(qualityPreset === "high" ? Math.min(deviceRatio, 1.5) : PR_LADDER[prIndex]!);
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Blender 5 / Filmic AgX preserves rich highlight color (sunsets, neon, car clearcoat)
  // without washing out skies or clipping bright limestone facades to chalky white.
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 0.96;
  renderer.shadowMap.enabled = true;
  // Hardware 2x2 PCFShadowMap is ~3x faster per pixel than 9-tap PCFSoftShadowMap on Retina GPUs
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const renderPhases = { "render.sync": 0, "render.camera": 0, "render.matrices": 0, "render.shadow": 0, "render.draw": 0 };
  let profileRendering = false;
  const drawShadows = renderer.shadowMap.render.bind(renderer.shadowMap);
  renderer.shadowMap.render = (lights, scene, camera) => {
    if (!profileRendering || !renderer.shadowMap.needsUpdate) {
      drawShadows(lights, scene, camera);
      return;
    }
    const start = performance.now();
    drawShadows(lights, scene, camera);
    renderPhases["render.shadow"] += performance.now() - start;
  };
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  // The world stays at the identity transform. Forcing its matrix dirty
  // each frame also invalidates every frozen block and static street prop.
  scene.matrixAutoUpdate = false;
  traceInvalidGeometryBounds(scene);
  const camera = new THREE.PerspectiveCamera(
    62,
    container.clientWidth / Math.max(1, container.clientHeight),
    0.95,
    STREET_CAMERA_FAR,
  );

  // Allocate the HDR post-processing targets only when bloom is enabled.
  let consoleUltraMode = false;
  let bloomStrength = 0;
  let composer: EffectComposer | null = null;
  let gtaoPass: GTAOPass | null = null;
  let bloomPass: WorldBloomPass | null = null;
  let lastBloomSceneCalls = 0;
  let lastBloomSceneTris = 0;
  const ensureComposer = () => {
    if (composer) return composer;
    // The canvas is opaque. Store the HDR scene at 32 bits/pixel on GPUs
    // that expose a renderable packed float format, with RGBA16F as fallback.
    const packedHDR = renderer.extensions.has("EXT_color_buffer_float");
    const rt = new THREE.WebGLRenderTarget(
      Math.max(1, container.clientWidth),
      Math.max(1, container.clientHeight),
      {
        type: THREE.HalfFloatType,
        ...(packedHDR ? { format: THREE.RGBFormat, internalFormat: "R11F_G11F_B10F" } : {}),
        // The main pass stays at the chosen pixel ratio. Skip an extra MSAA resolve.
        stencilBuffer: true,
        samples: 0,
      },
    );
    composer = new EffectComposer(renderer, rt);
    const mainRenderPass = new RenderPass(scene, camera);
    const origRender = mainRenderPass.render.bind(mainRenderPass);
    mainRenderPass.render = (r, writeBuffer, readBuffer, deltaTime, maskActive) => {
      origRender(r, writeBuffer, readBuffer, deltaTime, maskActive);
      streetOpenings?.(r,camera);
      lastBloomSceneCalls = r.info.render.calls;
      lastBloomSceneTris = r.info.render.triangles;
    };
    composer.addPass(mainRenderPass);
    // Route 2: Real-time Ground-Truth Ambient Occlusion (GTAO) for grounded building plinths, curbs, planters & tires
    gtaoPass = new GTAOPass(scene, camera, Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
    gtaoPass.output = GTAOPass.OUTPUT.Default;
    gtaoPass.blendIntensity = 0.72;
    gtaoPass.updateGtaoMaterial({
      radius: 0.48,
      distanceExponent: 1.6,
      thickness: 1.2,
      scale: 1.15,
      samples: 8,
      distanceFallOff: 1.0,
    });
    gtaoPass.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 4,
      rings: 2,
      samples: 8,
    });
    // Keep GTAOPass disabled by default to preserve locked 120 FPS (world-space building AO + baked Cycles AO + HDRI IBL already provide crisp contact shading at 0 GPU cost).
    gtaoPass.enabled = false;
    composer.addPass(gtaoPass);
    bloomPass = new WorldBloomPass(
      new THREE.Vector2(
        Math.max(1, Math.round(container.clientWidth * 0.5)),
        Math.max(1, Math.round(container.clientHeight * 0.5)),
      ),
      bloomStrength,
      0.42,
      1.05,
    );
    composer.addPass(bloomPass);
    for (const target of [bloomPass.renderTargetBright, ...bloomPass.renderTargetsHorizontal, ...bloomPass.renderTargetsVertical]) {
      target.depthBuffer = false;
    }
    composer.addPass(createBloomOutputPass(bloomPass));
    resizeComposer();
    return composer;
  };

  const resizeComposer = () => {
    if (!composer || !bloomPass) return;
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(width, height);
    if (gtaoPass) gtaoPass.setSize(width, height);
    bloomPass.setSize(Math.max(64, Math.round(width * 0.5)), Math.max(64, Math.round(height * 0.5)));
  };

  // ---- sky: gradient dome + sun disc + moon disc + starfield ----
  const skyRadius = 7000;
  const skyGeo = new THREE.SphereGeometry(skyRadius, 48, 28);
  const skyPos = skyGeo.attributes.position as THREE.BufferAttribute;
  const skyCol = new Float32Array(skyPos.count * 3);
  const skyColorAttr = new THREE.BufferAttribute(skyCol, 3);
  skyGeo.setAttribute("color", skyColorAttr);
  const drawAtFarDepth: THREE.Material["onBeforeCompile"] = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <project_vertex>",
      "#include <project_vertex>\n gl_Position.z = gl_Position.w;",
    );
  };
  // Fill the background after opaque scenery so the depth test rejects sky
  // pixels already covered by terrain. Keep the same dome gradient and sun.
  const skyMaterial = new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false,
  });
  skyMaterial.onBeforeCompile = drawAtFarDepth;
  const sky = new THREE.Mesh(
    skyGeo,
    skyMaterial,
  );
  sky.renderOrder = 10_000;
  scene.add(sky);
  // Route 2: Real Polyhaven photographic HDRI sky dome (replaces flat grey sky + cartoon oval clouds in daytime!)
  const hdriSkyMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.BackSide,
    fog: false,
    depthWrite: false,
    transparent: true,
    opacity: 0,
  });
  hdriSkyMat.onBeforeCompile = drawAtFarDepth;
  const hdriSkyDome = new THREE.Mesh(new THREE.SphereGeometry(skyRadius * 0.995, 48, 28), hdriSkyMat);
  hdriSkyDome.renderOrder = 10_000.2;
  hdriSkyDome.visible = false;
  sky.add(hdriSkyDome);
  let hdriSkyLoaded = false;
  const sunDir = new THREE.Vector3(0.5, 1, 0.35).normalize();
  const moonDir = new THREE.Vector3(-0.5, 0.85, -0.35).normalize();
  const sunDiscMaterial = new THREE.MeshBasicMaterial({ color: 0xfff2c0, fog: false, depthWrite: false });
  sunDiscMaterial.onBeforeCompile = drawAtFarDepth;
  const sunDisc = new THREE.Mesh(
    new THREE.CircleGeometry(48, 28),
    sunDiscMaterial,
  );
  sunDisc.renderOrder = sky.renderOrder + 1;
  // GTA 6 Subtropical Sun Halo & Volumetric Crepuscular God-Ray Corona
  const sunHaloCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  if (sunHaloCanvas && typeof sunHaloCanvas.getContext === "function") {
    sunHaloCanvas.width = 256;
    sunHaloCanvas.height = 256;
    const hCtx = sunHaloCanvas.getContext("2d");
    if (hCtx) {
      const g = hCtx.createRadialGradient(128, 128, 6, 128, 128, 114);
      g.addColorStop(0, "rgba(255, 248, 220, 0.92)");
      g.addColorStop(0.24, "rgba(255, 200, 125, 0.45)");
      g.addColorStop(0.58, "rgba(255, 130, 75, 0.12)");
      g.addColorStop(1, "rgba(255, 90, 45, 0)");
      hCtx.fillStyle = g;
      hCtx.fillRect(0, 0, 256, 256);
      // Subtle crepuscular volumetric god-ray spokes (kept well inside r=108 so square quad edges never show)
      for (let r = 0; r < 12; r++) {
        const angle = (r / 12) * Math.PI * 2;
        hCtx.save();
        hCtx.translate(128, 128);
        hCtx.rotate(angle);
        const rayG = hCtx.createLinearGradient(0, 0, 108, 0);
        rayG.addColorStop(0, "rgba(255, 230, 175, 0.16)");
        rayG.addColorStop(1, "rgba(255, 160, 90, 0)");
        hCtx.fillStyle = rayG;
        hCtx.beginPath();
        hCtx.moveTo(0, -3);
        hCtx.lineTo(108, -11);
        hCtx.lineTo(108, 11);
        hCtx.lineTo(0, 3);
        hCtx.closePath();
        hCtx.fill();
        hCtx.restore();
      }
    }
  }
  const sunHaloTex = sunHaloCanvas ? new THREE.CanvasTexture(sunHaloCanvas) : null;
  if (sunHaloTex) sunHaloTex.colorSpace = THREE.SRGBColorSpace;
  const sunCorona = new THREE.Mesh(
    new THREE.PlaneGeometry(540, 540),
    new THREE.MeshBasicMaterial({
      ...(sunHaloTex ? { map: sunHaloTex } : { color: 0xffb36b }),
      transparent: true,
      opacity: 0.72,
      fog: false,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  sunCorona.renderOrder = -0.82;
  sunCorona.position.z = -2;
  sunDisc.add(sunCorona);
  sunDisc.position.copy(sunDir).multiplyScalar(1400);
  sunDisc.lookAt(0, 0, 0);
  scene.add(sunDisc);

  // Subtropical Volumetric Cumulus Cloud Ring on Horizon (GTA 6 Vice City atmospheric clouds)
  const cloudRingGroup = new THREE.Group();
  cloudRingGroup.name = "gta6-volumetric-cumulus-ring";
  const cloudTexCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  if (cloudTexCanvas && typeof cloudTexCanvas.getContext === "function") {
    cloudTexCanvas.width = 512;
    cloudTexCanvas.height = 256;
    const cCtx = cloudTexCanvas.getContext("2d");
    if (cCtx) {
      cCtx.clearRect(0, 0, 512, 256);
      const puffs = [
        { x: 110, y: 150, rx: 95, ry: 56, a: 0.78 },
        { x: 215, y: 122, rx: 115, ry: 74, a: 0.88 },
        { x: 325, y: 135, rx: 105, ry: 65, a: 0.82 },
        { x: 410, y: 158, rx: 85, ry: 48, a: 0.72 },
        { x: 260, y: 168, rx: 160, ry: 48, a: 0.65 },
      ];
      for (const p of puffs) {
        const g = cCtx.createRadialGradient(p.x, p.y - p.ry * 0.2, 6, p.x, p.y, p.rx);
        g.addColorStop(0, `rgba(255, 255, 255, ${p.a})`);
        g.addColorStop(0.55, `rgba(238, 244, 252, ${p.a * 0.62})`);
        g.addColorStop(0.85, `rgba(195, 208, 226, ${p.a * 0.25})`);
        g.addColorStop(1, "rgba(180, 198, 220, 0)");
        cCtx.fillStyle = g;
        cCtx.beginPath();
        cCtx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, Math.PI * 2);
        cCtx.fill();
      }
    }
  }
  const cloudTex = cloudTexCanvas ? new THREE.CanvasTexture(cloudTexCanvas) : null;
  if (cloudTex) cloudTex.colorSpace = THREE.SRGBColorSpace;
  const cloudMat = new THREE.MeshBasicMaterial({
    ...(cloudTex ? { map: cloudTex } : { color: 0xffffff }),
    transparent: true,
    opacity: 0.62,
    fog: false,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    forceSinglePass: true, // Flat sheets have no overlapping front/back volume.
  });
  const cloudPlaneGeo = new THREE.PlaneGeometry(1850, 760);
  for (let i = 0; i < 14; i++) {
    const angle = (i / 14) * Math.PI * 2 + (i % 2) * 0.14;
    const dist = 4200 + (i % 3) * 450;
    const cloud = new THREE.Mesh(cloudPlaneGeo, cloudMat);
    cloud.position.set(Math.cos(angle) * dist, 720 + (i % 4) * 140, Math.sin(angle) * dist);
    cloud.lookAt(0, 480, 0);
    cloud.scale.set(0.85 + (i % 3) * 0.28, 0.78 + (i % 2) * 0.24, 1);
    cloud.renderOrder = -0.5;
    cloudRingGroup.add(cloud);
  }
  scene.add(cloudRingGroup);

  // Moon disc + soft radial lunar halo (rendered inside STREET_CAMERA_FAR via depthTest:false)
  const moonHaloCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  if (moonHaloCanvas && typeof moonHaloCanvas.getContext === "function") {
    moonHaloCanvas.width = 128;
    moonHaloCanvas.height = 128;
    const mCtx = moonHaloCanvas.getContext("2d");
    if (mCtx) {
      const g = mCtx.createRadialGradient(64, 64, 10, 64, 64, 62);
      g.addColorStop(0, "rgba(235, 244, 255, 0.72)");
      g.addColorStop(0.35, "rgba(150, 190, 240, 0.30)");
      g.addColorStop(1, "rgba(110, 155, 220, 0)");
      mCtx.fillStyle = g;
      mCtx.fillRect(0, 0, 128, 128);
    }
  }
  const moonHaloTex = moonHaloCanvas ? new THREE.CanvasTexture(moonHaloCanvas) : null;
  if (moonHaloTex) moonHaloTex.colorSpace = THREE.SRGBColorSpace;
  const moonDisc = new THREE.Mesh(
    new THREE.CircleGeometry(24, 28),
    new THREE.MeshBasicMaterial({ color: 0xfffdf2, fog: false, transparent: true, opacity: 0, depthWrite: false, depthTest: true, toneMapped: false }),
  );
  moonDisc.renderOrder = -0.4;
  const moonHalo = new THREE.Mesh(
    new THREE.PlaneGeometry(140, 140),
    new THREE.MeshBasicMaterial({
      ...(moonHaloTex ? { map: moonHaloTex } : { color: 0x8fb4e8 }),
      fog: false,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    }),
  );
  moonHalo.position.z = -1;
  moonHalo.renderOrder = -0.45;
  moonDisc.add(moonHalo);
  scene.add(moonDisc);

  // Night starfield on the upper celestial hemisphere (650 crisp stars)
  const starCount = 650;
  const starPositions = new Float32Array(starCount * 3);
  const starColors = new Float32Array(starCount * 3);
  let starSeed = 0x7a91c3;
  const nextStarRand = () => {
    starSeed = (Math.imul(starSeed, 1664525) + 1013904223) >>> 0;
    return starSeed / 0x1_0000_0000;
  };
  for (let i = 0; i < starCount; i++) {
    const theta = nextStarRand() * Math.PI * 2;
    const elev = 0.06 + Math.pow(nextStarRand(), 0.72) * 0.92;
    const cosEl = Math.sqrt(Math.max(0, 1 - elev * elev));
    const r = skyRadius * 0.86;
    starPositions[i * 3] = Math.cos(theta) * cosEl * r;
    starPositions[i * 3 + 1] = elev * r;
    starPositions[i * 3 + 2] = Math.sin(theta) * cosEl * r;
    const tint = 0.82 + nextStarRand() * 0.18;
    const warm = nextStarRand() > 0.7;
    starColors[i * 3] = warm ? 1.0 : tint;
    starColors[i * 3 + 1] = warm ? 0.94 : tint;
    starColors[i * 3 + 2] = warm ? 0.84 : 1.0;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
  starGeo.setAttribute("color", new THREE.BufferAttribute(starColors, 3));
  const starMat = new THREE.PointsMaterial({
    size: 2.6,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    opacity: 0,
    fog: false,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.renderOrder = -0.6;
  scene.add(stars);

  scene.background = new THREE.Color(0xb6d5ee);

  // ---- image-based lighting: a pre-filtered sky so glass, paint and wet
  // roads reflect a blue sky and the shaded sides get soft coloured light.
  // Built once (a few ms); scene.environmentIntensity follows the time of day.
  {
    const envScene = new THREE.Scene();
    const envGeo = new THREE.SphereGeometry(100, 32, 16);
    const envPos = envGeo.attributes.position as THREE.BufferAttribute;
    const envCol = new Float32Array(envPos.count * 3);
    const zenith = new THREE.Color(0x1e78e8), haze = new THREE.Color(0xcde6ff), groundTone = new THREE.Color(0x8e8676);
    for (let i = 0; i < envPos.count; i++) {
      const h = envPos.getY(i) / 100;
      const c = h >= 0 ? haze.clone().lerp(zenith, Math.pow(h, 0.55)) : haze.clone().lerp(groundTone, Math.min(1, -h * 3.5));
      envCol[i * 3] = c.r; envCol[i * 3 + 1] = c.g; envCol[i * 3 + 2] = c.b;
    }
    envGeo.setAttribute("color", new THREE.BufferAttribute(envCol, 3));
    envScene.add(new THREE.Mesh(envGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    // Multi-point studio + skyline reflection domes in the PMREM environment
    // give car clearcoat, curtain-wall glass, and wet asphalt crisp specular highlights.
    const envSun = new THREE.Mesh(new THREE.SphereGeometry(7, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.94, 0.80).multiplyScalar(18) }));
    envSun.position.set(50, 70, 35);
    envScene.add(envSun);
    const envSkyBounce = new THREE.Mesh(new THREE.SphereGeometry(16, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.38, 0.72, 1.0).multiplyScalar(5.5) }));
    envSkyBounce.position.set(-45, 55, -40);
    envScene.add(envSkyBounce);
    const envHorizonStrip = new THREE.Mesh(new THREE.BoxGeometry(90, 7, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.86, 0.66).multiplyScalar(3.6) }));
    envHorizonStrip.position.set(0, 14, 72);
    envScene.add(envHorizonStrip);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const fallbackEnv = pmrem.fromScene(envScene, 0.02).texture;
    scene.environment = fallbackEnv;
    pmrem.dispose();
    envGeo.dispose();

    // Seamlessly upgrade PMREM reflections to real Poly Haven CC0 1K physical sky HDRI
    // (dramatically sharpens luxury car clearcoat, curtain-wall glass, and bay water reflections!)
    if (typeof window !== "undefined") {
      new RGBELoader().load(
        "/textures/polyhaven/puresky_1k.hdr",
        (hdrTex) => {
          if (disposed) { hdrTex.dispose(); return; }
          hdrTex.mapping = THREE.EquirectangularReflectionMapping;
          const hdrPmrem = new THREE.PMREMGenerator(renderer);
          const envRT = hdrPmrem.fromEquirectangular(hdrTex);
          scene.environment = envRT.texture;
          fallbackEnv.dispose();
          hdrPmrem.dispose();
          // Also mount real photographic PureSky HDRI onto the visible sky dome (replaces cartoon clouds!)
          hdriSkyMat.map = hdrTex;
          hdriSkyMat.needsUpdate = true;
          hdriSkyLoaded = true;
          hdriSkyDome.visible = true;
          cloudRingGroup.visible = false;
          applyTimeOfDay();
        },
        undefined,
        () => { /* keep procedural fallback cleanly */ },
      );
    }
  }

  // ---- fog + lights ----
  // The fog colour is the horizon haze, so distance turns light blue (aerial
  // perspective) instead of the old grey murk.
  const fog = new THREE.Fog(0xb6d5ee, STREET_FOG_NEAR, STREET_FOG_FAR);
  // Keep the fog instance for legacy time-of-day tuning, but do not attach it
  // to the scene: the player explicitly wants an unobscured city view.
  // Subtle aerial perspective haze blends distant skyline towers into the horizon
  // just like real coastal Greater Bay Area atmospheric scattering (0 draw-call cost).
  const underwaterColor = new THREE.Color(0x0c5c75);
  const underwaterFog = new THREE.FogExp2(underwaterColor, 0.068);
  let underwater = false;
  let aboveWaterBackground = new THREE.Color(0xb6d5ee);
  const aerialFog = new THREE.FogExp2(0xc4ddf4, 0.00022);
  scene.fog = aerialFog;
  // Keep the ground and the unlit side of the player readable at night.
  // The previous 0.18 night fill made the street nearly black on mobile.
  const hemi = new THREE.HemisphereLight(0xdbeafe, 0x8c857b, 0.48);
  scene.add(hemi);
  // A low, broad fill keeps faces, dark clothes and shopfronts readable in
  // the night cycle without flattening the directional key light. A neutral
  // warm-grey fill avoids tinting shadowed plazas cold blue.
  const cityFill = new THREE.AmbientLight(0xe2ddd4, 0.18);
  scene.add(cityFill);
  const sun = new THREE.DirectionalLight(0xfff2d6, 3.10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -SHADOW_HALF_EXTENT;
  sun.shadow.camera.right = SHADOW_HALF_EXTENT;
  sun.shadow.camera.top = SHADOW_HALF_EXTENT;
  sun.shadow.camera.bottom = -SHADOW_HALF_EXTENT;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 300;
  // Negative depth bias + normalBias eliminates shadow acne shimmering on ground & character meshes.
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.045;
  sun.shadow.radius = 5.5;
  scene.add(sun);
  scene.add(sun.target);
  const underwaterFill = new THREE.HemisphereLight(0xb6e9f3, 0x718178, 1.52);
  underwaterFill.visible = false;
  scene.add(underwaterFill);
  const underwaterKey = new THREE.DirectionalLight(0xc5eaff, 0.57);
  underwaterKey.position.set(-18, 40, 20);
  underwaterKey.visible = false;
  scene.add(underwaterKey);

  // Local 4,800 m street-mode ground plane (snapped in 24 m tile steps around the player so UV values stay
  // tiny ~0..100 even 65 km away in Dapeng/Guangzhou/HK — completely eliminating GPU UV shimmer/flicker!).
  // Scales up in overview map mode to cover the full 300 km Greater Bay Area.
  const STREET_GROUND_TILE_M = 7.2;
  const STREET_GROUND_SNAP_M = 28.8;
  const STREET_GROUND_M = 4_896;
  const groundW = Math.max(CITY_GROUND_M, REGION_GROUND_M);
  const groundCx = 0;
  const groundCz = 0;
  const groundTextureCanvas = document.createElement("canvas");
  groundTextureCanvas.width = 512;
  groundTextureCanvas.height = 512;
  const groundTextureContext = groundTextureCanvas.getContext("2d");
  if (groundTextureContext) {
    const g = groundTextureContext;
    // The base plane is visible anywhere the OSM map has no explicit surface.
    // Keep it in a neutral city-concrete range rather than the muddy grey-green
    // that made empty blocks read as one untextured sheet.
    g.fillStyle = "#a3a49b";
    g.fillRect(0, 0, 512, 512);
    // Fine aggregate and very soft colour variation keep the fallback ground
    // from becoming a repeated checkerboard under street-level perspective.
    let seed = 0x51f15e;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };
    for (let i = 0; i < 72; i++) {
      const light = random() > 0.48;
      g.fillStyle = light ? `rgba(235,232,222,${0.012 + random() * 0.025})` : `rgba(54,60,58,${0.012 + random() * 0.024})`;
      const x = random() * 512, y = random() * 512;
      const radius = 8 + random() * 42;
      const patch = g.createRadialGradient(x, y, 0, x, y, radius);
      patch.addColorStop(0, g.fillStyle as string);
      patch.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = patch;
      g.beginPath(); g.arc(x, y, radius, 0, Math.PI * 2); g.fill();
    }
    for (let i = 0; i < 15000; i++) {
      const light = random() > 0.5;
      const alpha = 0.025 + random() * 0.065;
      g.fillStyle = light ? `rgba(248,246,236,${alpha})` : `rgba(39,45,44,${alpha})`;
      const size = 0.45 + random() * 1.5;
      g.fillRect(random() * 512, random() * 512, size, size);
    }
    // A few fine, irregular wear marks add scale without drawing a giant grid
    // across every unmapped block. Roads and pavements own their own seams.
    for (let i = 0; i < 8; i++) {
      const x = random() * 512, y = random() * 512;
      const angle = random() * Math.PI;
      const length = 18 + random() * 58;
      g.save(); g.translate(x, y); g.rotate(angle);
      g.fillStyle = `rgba(49,54,52,${0.014 + random() * 0.018})`;
      g.beginPath(); g.ellipse(0, 0, length * 0.62, 0.45 + random() * 0.6, 0, 0, Math.PI * 2); g.fill();
      if (i % 4 === 0) {
        g.strokeStyle = "rgba(235,232,218,.12)"; g.lineWidth = 0.8;
        g.beginPath(); g.moveTo(-length * 0.55, 0); g.lineTo(length * 0.55, 0); g.stroke();
      }
      g.restore();
    }
    // Rare hairline cracks, kept low-contrast so grazing light does not turn
    // them into dark strokes several metres wide on a phone display.
    g.strokeStyle = "rgba(45,49,48,.12)";
    g.lineWidth = 0.65;
    for (let i = 0; i < 5; i++) {
      let x = random() * 512, y = random() * 512;
      g.beginPath(); g.moveTo(x, y);
      for (let j = 0; j < 3; j++) {
        x += (random() - 0.5) * 22;
        y += 4 + random() * 18;
        g.lineTo(x, y);
      }
      g.stroke();
    }
  }
  // Clean, real-scanned ambientCG CC0 architectural plaza concrete (`Concrete048` 1K Albedo only:
  // warm-neutral real stone/concrete grain, ZERO muddy brown, ZERO normal-map shimmer, 60+ FPS!)
  const texLoader = new THREE.TextureLoader();
  const groundTexture = texLoader.load("./textures/ambientcg/plaza_concrete_color.jpg");
  groundTexture.colorSpace = THREE.SRGBColorSpace;
  groundTexture.wrapS = THREE.MirroredRepeatWrapping;
  groundTexture.wrapT = THREE.MirroredRepeatWrapping;
  groundTexture.repeat.set(STREET_GROUND_M / STREET_GROUND_TILE_M, STREET_GROUND_M / STREET_GROUND_TILE_M);
  groundTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const groundMaterial = new THREE.MeshStandardMaterial({
    color: 0x8c8a84,
    map: groundTexture,
    roughness: 0.91,
    metalness: 0.02,
    envMapIntensity: 0.20,
    polygonOffset: true,
    polygonOffsetFactor: 4,
    polygonOffsetUnits: 8,
  });
  // World-aligned Float32-safe architectural granite forecourt & building setback paving:
  // Uses local plane coordinates snapped to 28.8m (exact multiple of 0.60mx0.30m slabs, 3.6m bands, 7.2m UV tiles,
  // and 14.4m expansion joints) so even 60–120km from origin (HK / Guangzhou / Dapeng) joints stay razor-sharp
  // with ZERO washed-out pastel green squares or smooth untextured bands beside buildings!
  groundMaterial.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vPlazaWorldPos;\nvarying vec2 vPlazaLocalXZ;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvPlazaWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvPlazaLocalXZ = vec2(transformed.x, -transformed.y);",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vPlazaWorldPos;
varying vec2 vPlazaLocalXZ;
float plazaHash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
{
  float distCam = distance(cameraPosition.xz, vPlazaWorldPos.xz);
  float detailFade = 1.0 - smoothstep(18.0, 56.0, distCam);
  float midFade = 1.0 - smoothstep(46.0, 165.0, distCam);
  float macroFade = 1.0 - smoothstep(95.0, 280.0, distCam);
  // 1) Crisp staggered 0.60m x 0.30m HK/Shenzhen honed granite building-forecourt & alley pavers
  float rowIdx = floor(vPlazaLocalXZ.y / 0.30);
  vec2 slabUv = vec2(vPlazaLocalXZ.x / 0.60 + mod(rowIdx, 2.0) * 0.5, vPlazaLocalXZ.y / 0.30);
  vec2 slabId = floor(slabUv);
  vec2 slabF = abs(fract(slabUv) - 0.5);
  float fineJoint = max(smoothstep(0.445, 0.488, slabF.x), smoothstep(0.430, 0.484, slabF.y)) * detailFade;
  float bevelLight = (1.0 - smoothstep(0.36, 0.45, max(slabF.x, slabF.y))) * 0.04 * detailFade;
  // 2) 3.6m stone courses & 14.4m architectural drainage/expansion channels
  vec2 promF = abs(fract(vPlazaLocalXZ / 3.6) - 0.5);
  float promBand = max(smoothstep(0.476, 0.495, promF.x), smoothstep(0.476, 0.495, promF.y)) * midFade;
  vec2 blockF = abs(fract(vPlazaLocalXZ / 14.4) - 0.5);
  float expJoint = max(smoothstep(0.485, 0.498, blockF.x), smoothstep(0.485, 0.498, blockF.y)) * macroFade;
  // 3) Subtle natural granite/concrete block tone variation (warm honed granite vs cool urban stone — zero fake pastel green!)
  vec2 parcelId = floor(vPlazaLocalXZ / 14.4);
  float parcelRoll = plazaHash(parcelId);
  vec3 warmGranite = vec3(1.03, 1.01, 0.98);
  vec3 neutralGranite = vec3(0.98, 0.99, 1.01);
  vec3 coolBasalt = vec3(0.93, 0.95, 0.98);
  vec3 stoneTint = parcelRoll < 0.38 ? warmGranite : (parcelRoll < 0.74 ? neutralGranite : coolBasalt);
  stoneTint = mix(vec3(0.99), stoneTint, macroFade * 0.85);
  float slabTone = mix(0.91, 1.09, plazaHash(slabId)) * detailFade + (1.0 - detailFade);
  float microGrain = (0.95 + 0.10 * plazaHash(floor(vPlazaLocalXZ * 28.0))) * detailFade + (1.0 - detailFade);
  float stoneJoints = 1.0 - fineJoint * 0.32 - promBand * 0.16 - expJoint * 0.26 + bevelLight;
  diffuseColor.rgb = diffuseColor.rgb * stoneTint * slabTone * microGrain * stoneJoints;
}`,
      );
  };
  groundMaterial.customProgramCacheKey = () => "world2-granite-plaza-ground-v5";
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(STREET_GROUND_M, STREET_GROUND_M, 24, 24), groundMaterial);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(groundCx, -0.05, groundCz);
  ground.receiveShadow = true;
  scene.add(ground);
  // Leave the ground at the street datum until DEM data arrives, preserving
  // a correct visual fallback if the browser cannot decode/fetch the raster.
  // The terrain mesh then owns the visible surface and the plane drops below it.
  let cameraGroundHeightAt: ((x: number, z: number) => number) | undefined;
  let shoreRoads = city.roads;
  let terrainMesh: SrtmTerrain | null = null;
  let terrainColliderSink: ((positions: Float32Array, indices: Uint32Array) => void) | null = null;
  let streetRelief: ReturnType<typeof createStreetRelief> | null = null;
  void buildSrtmTerrain(city, coastData, terrainFrames, initialFocus).then((mesh) => {
    if (disposed) {
      mesh?.disposeCoast();
      mesh?.traverse((object) => {
        const terrainObject = object as THREE.Mesh;
        if (!terrainObject.isMesh) return;
        terrainObject.geometry.dispose();
        (Array.isArray(terrainObject.material) ? terrainObject.material : [terrainObject.material]).forEach((material) => material.dispose());
      });
      return;
    }
    if (mesh) {
      terrainMesh = mesh;
      mesh.setShoreRoads(shoreRoads);
      streetRelief = createStreetRelief(mesh.elevationAt, (positions, indices) => terrainColliderSink?.(positions, indices), mesh.surveyHeight);
      scene.add(mesh);
      scene.add(streetRelief.mesh);
      applyMode();
      // Keep the concrete fallback albedo neutral when DEM terrain arrives.
      // A former deep-blue override tinted the entire playable ground plane,
      // making plazas and streets look blue-black even in daylight.
    }
  }).catch((error: unknown) => console.warn("[world2] SRTM terrain unavailable:", error));

  const rainPositions = new Float32Array(420 * 3);
  for (let i = 0; i < 420; i++) {
    rainPositions[i * 3] = (Math.random() - 0.5) * 38;
    rainPositions[i * 3 + 1] = Math.random() * 22;
    rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 38;
  }
  const rainGeometry = new THREE.BufferGeometry();
  rainGeometry.setAttribute("position", new THREE.BufferAttribute(rainPositions, 3));
  const rain = new THREE.Points(rainGeometry, new THREE.PointsMaterial({ color: 0xb9d8f2, size: 0.075, transparent: true, opacity: 0.62, depthWrite: false }));
  rain.visible = false;
  scene.add(rain);
  // One map for Shenzhen, Hong Kong and Huizhou. The frame is their
  // shores and 1.0 places, so opening the map shows all three cities.
  const mapBox = { ...CITY_FRAME };
  const cover = (x: number, z: number) => {
    mapBox.minX = Math.min(mapBox.minX, x);
    mapBox.maxX = Math.max(mapBox.maxX, x);
    mapBox.minZ = Math.min(mapBox.minZ, z);
    mapBox.maxZ = Math.max(mapBox.maxZ, z);
  };
  for (const place of [...HONGKONG_PLACES, ...HUIZHOU_PLACES]) cover(place.x, place.z);
  for (const run of [...HONGKONG_COAST, ...HUIZHOU_COAST]) {
    for (const [x, z] of run) cover(x, z);
  }
  const mapHalf = Math.max(mapBox.maxX - mapBox.minX, mapBox.maxZ - mapBox.minZ) / 2;
  const baseMapHeight = (mapHalf / Math.tan(((camera.fov / 2) * Math.PI) / 180)) * 1.15;
  let mapZoom = 1;
  const mapHeight = () => Math.min(baseMapHeight, 480 / mapZoom);
  let snapStreetCamera = false;
  let mapAzimuth = 0;
  let mapTilt = 0.035; // near-orthographic bird's-eye by default

  // ---- state ----
  let mode: "street" | "map" = "street";
  let timeOfDay = 16.5;
  let autoTimeAccumulator = 0;
  let timeScale = 1;
  let rainEnabled = false;
  let roadWetness = 0.28; // GTA 6 subtropical coastal road sheen & after-rain mirror puddles
  let cloudElapsed = 0;
  let yaw = Math.PI; // camera starts south of the player, looking north (World2App stub convention)
  let lastManualOrbitAt = 0;
  // Third-person look pitch; default uses GTA 6 eye-level shoulder framing.
  let streetCameraPitch = 0.13;
  let cameraShakeTrauma = 0;
  let cameraRecoilPitch = 0;
  let aimZoomActive = false;
  let aimScopeZoom: boolean | "sniper8x" = false;
  let targetFppEyeHeight = 1.62;
  let smoothFppEyeHeight = 1.62;
  let tunnelRenderer: TunnelRenderer | null = null;
  let streetOpenings: Parameters<World2Scene["setTunnelRenderer"]>[1];
  let beforeRenderCameraHook: ((camera: THREE.PerspectiveCamera, dt: number) => void) | null = null;
  let smoothAimBlend = 0;
  let smoothShoulderOffset = 0.32;
  let cameraPreset: StreetCameraPreset = "medium";
  let currentAimFov = 56;
  let photoLook: "scene" | "selfie" | null = null;
  let scenicFov = 46;
  let selfieDistance = 1.65;
  let pitchBeforePhoto = 0.24;
  let nextPhoto: ((png: string) => void) | null = null;
  let frameGrabber: ((canvas: HTMLCanvasElement) => void) | null = null;
  // Permanent GTA 6 warm sodium-vapor foreground streetlamp pool (always visible=true so zero shader recompile!)
  // Keep streetLampPool detached from scene graph so Three.js compiles 0 dynamic PointLights
  // into the main street PBR shader (GPU-instanced warm ground lamp pools already illuminate every street!)
  const streetLampPool = new THREE.PointLight(0xffcb78, 0, 42, 1.35);
  streetLampPool.visible = false;
  streetLampPool.position.set(0, 7.5, 0);
  // PUBG/GTA-style shoulder camera: scroll or two-finger pinch changes the
  // follow distance, while the existing drag gesture continues to orbit.
  let streetCameraDistance = STREET_CAM_DIST;
  let streamer: ChunkStreamer | null = null;
  let rideCamera: { view: THREE.Vector3; target: THREE.Vector3 } | null = null;
  let passengerCamera: { view: THREE.Vector3; target: THREE.Vector3; interior?: boolean } | null = null;
  let disposed = false;
  const frameMs: number[] = []; // ring buffer of recent frame times (ms)
  let lastGpuBreakdownAt = -Infinity;
  let cachedTopGpuSummary: string | undefined;
  let renderMs = 0;
  let warmupMs = 0;
  let warmupTextures = 0;
  let warmupMaterials = 0;
  let warmupFailures = 0;
  let lastWarmupKind = "none";
  let warmupIdleHandle = 0;
  let sceneSyncMs = 0;
  let cameraRayMs = 0;
  let cameraUpdateMs = 0;
  const slowDraws: SlowDrawLog[] = [];
  if (new URLSearchParams(location.search).get("world2DrawTrace") === "1") {
    const draw = renderer.renderBufferDirect.bind(renderer);
    renderer.renderBufferDirect = (camera, renderScene, geometry, material, object, group) => {
      const at = performance.now();
      const programs = renderer.info.programs?.length ?? 0;
      const textures = renderer.info.memory.textures;
      draw(camera, renderScene, geometry, material, object, group);
      const ms = performance.now() - at;
      const programsAdded = (renderer.info.programs?.length ?? 0) - programs;
      const texturesAdded = renderer.info.memory.textures - textures;
      if (ms < 3 && !programsAdded && !texturesAdded) return;
      const objectPath: string[] = [];
      let model: string | undefined;
      for (let node: THREE.Object3D | null = object; node && !(node as THREE.Scene).isScene; node = node.parent) {
        objectPath.push(node.name || node.type);
        model ??= node.userData.trafficRig;
      }
      slowDraws.push({ at, ms, objectPath, model, material: material.name || material.type,
        programsAdded, texturesAdded, offscreen: renderer.getRenderTarget() !== null });
      if (slowDraws.length > 160) slowDraws.shift();
    };
  }
  const warmupScene = new THREE.Scene();
  const warmMorphTarget = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false });
  const initializedMorphs = new WeakSet<THREE.BufferGeometry>();
  const warmupGeometry = new THREE.BoxGeometry(0.6, 0.6, 0.6);
  const warmupMaterial = new THREE.MeshBasicMaterial();
  const warmupMesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(warmupGeometry, warmupMaterial);
  warmupMesh.receiveShadow = true;
  const warmupPoints = new THREE.Points<THREE.BufferGeometry, THREE.Material>(warmupGeometry, warmupMaterial);
  const warmupInstancedMesh = new THREE.InstancedMesh(warmupGeometry, warmupMaterial, 1);
  const warmupSkinnedMesh = new THREE.SkinnedMesh(warmupGeometry, warmupMaterial);
  warmupInstancedMesh.count = 1;
  warmupInstancedMesh.frustumCulled = false;
  const warmupCamera = new THREE.PerspectiveCamera(50, 1, 0.1, 10);
  warmupCamera.position.z = 2.2;
  warmupCamera.lookAt(0, 0, 0);
  type WarmupProgram = { isReady(): boolean };
  const warmedMaterials = new WeakMap<THREE.Material, Map<string, WarmupProgram | null>>();
  const emissiveMaterials = new Set<THREE.MeshStandardMaterial>();
  let emissiveRegistryBuilt = false;
  function releaseEmissive(this: THREE.MeshStandardMaterial) {
    emissiveMaterials.delete(this);
    this.removeEventListener("dispose", releaseEmissive);
  }
  function registerEmissive(material: THREE.MeshStandardMaterial) {
    if (emissiveMaterials.has(material)) return;
    emissiveMaterials.add(material);
    material.addEventListener("dispose", releaseEmissive);
  }
  const initializedTextures = new WeakSet<THREE.Texture>();
  const supportsBackgroundCompile = Boolean(renderer.getContext().getExtension("KHR_parallel_shader_compile"));
  type WarmupJob = (
    | { kind: "texture"; texture: THREE.Texture }
    | { kind: "morph"; geometry: THREE.BufferGeometry; compiled?: boolean; program?: WarmupProgram }
    | { kind: "batch"; textureBatch: THREE.Texture[]; textureIndex: number; ready: () => void }
    | { kind: "mesh"; material: THREE.Material; key: string; geometry: THREE.BufferGeometry; castShadow: boolean; receiveShadow: boolean; instanced: boolean; instanceColor: boolean; skinned: boolean; points: boolean; programs: Set<WarmupProgram> }
    | { kind: "ready"; name: string; ready: () => void; programs: Set<WarmupProgram> }
  ) & { priority?: boolean | "street" | "ground"; owner?: object; label?: string };
  const warmupQueue: WarmupJob[] = [];
  const assetWork: AssetWarmupLog[] = [];
  const gpuWork: TimedGpuSample[] = [];
  const gl = renderer.getContext();
  const gpuTimer = gl.getExtension("EXT_disjoint_timer_query_webgl2") as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  const gpuQueries: { query: WebGLQuery; rafAt: number }[] = [];
  let warmupPauseUntil = 0;
  let nextWarmupStatusAt = 0;
  let gpuSampleCounter = 0;
  let warmupDeadline = 0;
  let foregroundWarmupStreak = 0;
  let nextStreetPriority: "ground" | "street" = "ground";
  const nextWarmupIndex = () => {
    // A burst of vehicle or city-block jobs must still leave time for the
    // ground layer that is waiting to replace the currently displayed one.
    if (foregroundWarmupStreak < 3 || warmupQueue[0]?.priority !== true) return 0;
    const preferred = warmupQueue.findIndex((job) => job.priority === nextStreetPriority);
    const other = preferred < 0 ? warmupQueue.findIndex((job) => job.priority === "ground" || job.priority === "street") : preferred;
    return Math.max(0, other);
  };
  let warmupJobsRun = 0;
  let warmupObjectsReady = 0;
  const recentWarmupObjects: string[] = [];
  const scheduleWarmupDrain = () => {
    if (disposed || warmupQueue.length === 0) return;
    const priority = warmupQueue[nextWarmupIndex()]?.priority;
    const deadlineAt = Math.max(priority === true ? 0 : warmupPauseUntil,
      performance.now() + (priority === "ground" ? 16 : priority === "street" ? 24 : priority ? 40 : 220));
    if (warmupIdleHandle) {
      if (warmupDeadline <= deadlineAt || !("cancelIdleCallback" in window)) return;
      window.cancelIdleCallback(warmupIdleHandle);
      warmupDeadline = deadlineAt;
    }
    if (!warmupDeadline) warmupDeadline = deadlineAt;
    const run = (deadline?: IdleDeadline) => {
      warmupIdleHandle = 0;
      if (disposed || warmupQueue.length === 0) return;
      // At 120 Hz the entire frame is only 8.3 ms. Prefer an idle gap,
      // but let one job through when that gap never arrives.
      const timedOut = deadline?.didTimeout || performance.now() >= warmupDeadline;
      if ((warmupQueue[nextWarmupIndex()]?.priority !== true && performance.now() < warmupPauseUntil) ||
          (deadline && !timedOut && deadline.timeRemaining() < 2)) {
        scheduleWarmupDrain();
        return;
      }
      warmupDeadline = 0;
      const firstIndex = nextWarmupIndex();
      const priority = warmupQueue[firstIndex]?.priority;
      const isStreetWork = priority === "street" || priority === "ground";
      const started = performance.now();
      const programsBefore = renderer.info.programs?.length ?? 0;
      let jobsRun = 0;
      do {
        const index = jobsRun === 0 ? firstIndex : warmupQueue.findIndex((job) => job.priority === priority);
        if (index < 0) break;
        const [warmup] = warmupQueue.splice(index, 1);
        if (!warmup) break;
        jobsRun++;
        lastWarmupKind = warmup.kind;
        foregroundWarmupStreak = warmup.priority === true ? Math.min(foregroundWarmupStreak + 1, 3) : 0;
        if (isStreetWork) nextStreetPriority = priority === "ground" ? "street" : "ground";
        const jobStart = performance.now();
        const jobProgramsBefore = renderer.info.programs?.length ?? 0;
        const jobKind = warmup.kind === "morph" && !warmup.compiled ? "morph compile" : warmup.kind;
        const texture = warmup.kind === "texture" ? warmup.texture
          : warmup.kind === "batch" ? warmup.textureBatch[warmup.textureIndex] : undefined;
        try {
          if (warmup.kind === "batch") {
            warmup.textureIndex++;
            if (texture) uploadTexture(texture);
            if (warmup.textureIndex < warmup.textureBatch.length) warmupQueue.unshift(warmup);
            else warmup.ready();
          } else if (warmup.kind === "ready") {
            for (const program of warmup.programs) if (program.isReady()) warmup.programs.delete(program);
            if (warmup.programs.size) warmupQueue.unshift(warmup);
            else {
              warmup.ready();
              warmupObjectsReady++;
              recentWarmupObjects.push(warmup.name);
              if (recentWarmupObjects.length > 8) recentWarmupObjects.shift();
            }
          } else if (warmup.kind === "texture") {
            uploadTexture(warmup.texture);
          } else if (warmup.kind === "morph") {
            if (!primeMorphBuffers(warmup)) warmupQueue.unshift(warmup);
          } else {
            const variants = warmedMaterials.get(warmup.material) ?? new Map<string, WarmupProgram | null>();
            const cached = variants.get(warmup.key);
            if (cached !== undefined) {
              if (cached) warmup.programs.add(cached);
            } else {
              const proxy = warmup.points ? warmupPoints : warmup.skinned ? warmupSkinnedMesh : warmup.instanced ? warmupInstancedMesh : warmupMesh;
              proxy.material = warmup.material;
              proxy.geometry = warmup.geometry;
              proxy.castShadow = warmup.castShadow;
              proxy.receiveShadow = warmup.receiveShadow;
              proxy.frustumCulled = false;
              if (warmup.instanced) {
                warmupInstancedMesh.instanceColor = warmup.instanceColor
                  ? new THREE.InstancedBufferAttribute(new Float32Array([1, 1, 1]), 3)
                  : null;
              }
              warmupScene.add(proxy);
              try {
                renderer.compile(warmupScene, warmupCamera, scene);
              const { currentProgram, programs } = renderer.properties.get(warmup.material) as {
                currentProgram?: WarmupProgram;
                programs?: Map<string, WarmupProgram>;
              };
              const pending = supportsBackgroundCompile && currentProgram && !currentProgram.isReady() ? currentProgram : null;
              if (pending) warmup.programs.add(pending);
              if (isStreetWork && supportsBackgroundCompile && programs) {
                for (const program of programs.values()) {
                  if (program !== currentProgram && !program.isReady()) warmup.programs.add(program);
                }
              }
                variants.set(warmup.key, pending);
                warmedMaterials.set(warmup.material, variants);
                warmupMaterials++;
              } finally {
                warmupScene.remove(proxy);
                warmupInstancedMesh.instanceColor = null;
                proxy.geometry = warmupGeometry;
                proxy.material = warmupMaterial;
              }
            }
          }
        } catch (error) {
          warmupFailures++;
          const debugWindow = window as Window & { __world2WarmupErrors?: string[] };
          const errors = debugWindow.__world2WarmupErrors ??= [];
          errors.push(String(error));
          if (errors.length > 20) errors.shift();
        }
        const jobEnd = performance.now();
        const jobMs = jobEnd - jobStart;
        if (jobMs >= 1) {
          const image = texture?.image as { width?: number; height?: number } | undefined;
          const objectLabel = warmup.label ?? (warmup.kind === "mesh" ? warmup.material.name || warmup.material.type : warmup.kind);
          const label = texture?.name ? `${objectLabel} / ${texture.name}` : objectLabel;
          assetWork.push({ kind: texture ? "texture" : jobKind, label, start: jobStart, end: jobEnd,
            priority: warmup.priority, width: image?.width, height: image?.height,
            programsAdded: (renderer.info.programs?.length ?? 0) - jobProgramsBefore });
          if (assetWork.length > 80) assetWork.shift();
        }
        if (jobMs >= 8 && priority !== true) {
          // Avoid consecutive forced GPU uploads after an upload has already missed a refresh.
          warmupPauseUntil = jobEnd + Math.min(40, jobMs);
          break;
        }
        if (warmup.kind === "ready" || warmup.kind === "morph") break;
      } while (isStreetWork && jobsRun < 8 && performance.now() - started < 1.5 &&
        (renderer.info.programs?.length ?? 0) === programsBefore);
      warmupJobsRun += jobsRun;
      warmupMs = performance.now() - started;
      const statusAt = performance.now();
      if (warmupQueue.length === 0 || statusAt >= nextWarmupStatusAt) {
        nextWarmupStatusAt = statusAt + 250;
        container.setAttribute("data-gpu-warmup", JSON.stringify({
          jobsRun: warmupJobsRun, queued: warmupQueue.length,
          textures: warmupTextures, materials: warmupMaterials, errors: warmupFailures,
          objectsReady: warmupObjectsReady, recentObjects: recentWarmupObjects,
          kind: lastWarmupKind, ms: Math.round(warmupMs * 10) / 10,
        }));
      }
      if (warmupQueue.length > 0) scheduleWarmupDrain();
    };
    if ("requestIdleCallback" in window) {
      warmupIdleHandle = window.requestIdleCallback(run, { timeout: Math.max(1, Math.ceil(warmupDeadline - performance.now())) });
    } else {
      warmupIdleHandle = (window as Window).setTimeout(() => run(), priority === "ground" ? 16 : priority === "street" ? 24 : priority ? 40 : 80);
    }
  };
  const primeMorphBuffers = (job: Extract<WarmupJob, { kind: "morph" }>): boolean => {
    const { geometry } = job;
    if (initializedMorphs.has(geometry)) return true;
    if (supportsBackgroundCompile && job.program && !job.program.isReady()) return false;
    const oldTarget = renderer.getRenderTarget();
    const oldCubeFace = renderer.getActiveCubeFace();
    const oldMipmapLevel = renderer.getActiveMipmapLevel();
    const oldAutoClear = renderer.autoClear;
    const { start, count } = geometry.drawRange;
    warmupMesh.geometry = geometry;
    warmupMesh.updateMorphTargets();
    warmupMesh.frustumCulled = false;
    warmupScene.add(warmupMesh);
    try {
      renderer.autoClear = false;
      renderer.setRenderTarget(warmMorphTarget);
      if (!job.compiled) {
        // Compile the offscreen variant separately so shader linking and
        // Three's float array allocation/upload cannot stack on one frame.
        renderer.compile(warmupScene, warmupCamera);
        const props = renderer.properties.get(warmupMaterial) as { currentProgram?: WarmupProgram };
        job.program = props.currentProgram;
        job.compiled = true;
        return false;
      }
      // Three creates the morph data texture at setProgram, before submitting triangles.
      geometry.setDrawRange(0, 0);
      renderer.render(warmupScene, warmupCamera);
      initializedMorphs.add(geometry);
      return true;
    } finally {
      renderer.setRenderTarget(oldTarget, oldCubeFace, oldMipmapLevel);
      renderer.autoClear = oldAutoClear;
      geometry.setDrawRange(start, count);
      warmupScene.remove(warmupMesh);
      warmupMesh.geometry = warmupGeometry;
      warmupMesh.morphTargetDictionary = undefined;
      warmupMesh.morphTargetInfluences = undefined;
    }
  };
  const uploadTexture = (texture: THREE.Texture) => {
    if (initializedTextures.has(texture)) return;
    const image = texture.image as { width?: number; height?: number } | undefined;
    if (!image?.width || !image.height) return;
    try {
      renderer.initTexture(texture);
      initializedTextures.add(texture);
      warmupTextures++;
    } catch (error) {
      warmupFailures++;
      const debugWindow = window as Window & { __world2WarmupErrors?: string[] };
      const errors = debugWindow.__world2WarmupErrors ??= [];
      errors.push(String(error));
      if (errors.length > 20) errors.shift();
    }
  };
  const camTarget = new THREE.Vector3();
  const lookTarget = new THREE.Vector3();
  const smoothLookTarget = new THREE.Vector3();
  let smoothLookReady = false;
  let smoothCamDist = STREET_CAM_DIST;
  const cameraRayDirection = new THREE.Vector3();
  const cameraSweepOrigin = new THREE.Vector3();
  const cameraAimDirection = new THREE.Vector3();
  let buildingCameraCast: ((origin: THREE.Vector3, direction: THREE.Vector3, maxDistance: number, radius: number) => number | null) | null = null;

  const cameraClearance = (origin: THREE.Vector3, target: THREE.Vector3, near = 0.24): number => {
    cameraRayDirection.subVectors(target, origin);
    const length = cameraRayDirection.length();
    if (length <= 0.001) return length;
    cameraRayDirection.multiplyScalar(1 / length);
    if (!buildingCameraCast) return length;
    const started = performance.now();
    // Enclose the near plane, including its diagonal corners on wide displays.
    // A small additional margin allows camera shake without exposing the shell.
    const halfHeight = near * Math.tan(THREE.MathUtils.degToRad(Math.max(camera.fov, 68) / 2));
    const radius = Math.hypot(near, halfHeight, halfHeight * camera.aspect) + 0.10;
    const hit = buildingCameraCast(origin, cameraRayDirection, length, radius);
    cameraRayMs += performance.now() - started;
    return hit === null ? length : Math.max(0, hit - 0.04);
  };

  const applyMode = () => {
    if (mode === "street") {
      fog.near = STREET_FOG_NEAR;
      fog.far = rainEnabled ? 72 : STREET_FOG_FAR;
      // Keep camera.near <= 0.28 m (well under the 0.64 m wall pullback!) so the near-plane
      // NEVER clips through adjacent building walls when orbiting in narrow alleys; distant
      // Z-fighting is handled cleanly by separated polygonOffset layers across ground/roads/blocks.
      camera.near = 0.28;
      camera.far = STREET_CAMERA_FAR;
      sun.castShadow = true;
      if (sun.shadow.intensity > 0) renderer.shadowMap.needsUpdate = true;
    } else {
      fog.near = MAP_FOG_NEAR;
      fog.far = MAP_FOG_FAR;
      camera.near = 8;
      camera.far = 500_000;
      sun.castShadow = false;
    }
    camera.updateProjectionMatrix();
    setPavementWetness(rainEnabled && mode === "street" ? Math.max(0.65, roadWetness) : 0);
    terrainMesh?.setOverview(mode === "map");
    streetRelief?.mesh.traverse((object) => object.layers.set(mode === "map" ? 1 : 0));
    // Keep the fallback ground plane 5 cm below street datum so OSM grass/parks
    // and roads never z-fight with the 360 km base quad on a 24-bit depth buffer.
    const mapGroundScale = mode === "map" ? Math.max(1, groundW / STREET_GROUND_M) : 1;
    ground.scale.set(mapGroundScale, mapGroundScale, 1);
    ground.position.y = mode === "map" && terrainMesh ? -0.8 : -0.05;
    if (mode === "map") {
      ground.position.x = groundCx;
      ground.position.z = groundCz;
    }
  };
  const applyTimeOfDay = () => {
    const solarPhase = ((timeOfDay - 6) / 12) * Math.PI;
    const sunElevation = Math.sin(solarPhase);
    const daylight = THREE.MathUtils.smoothstep(sunElevation, -0.18, 0.45);
    const night = 1 - daylight;
    // Dawn (5:15–7:45) and Dusk (16:45–19:15) golden/crimson twilight glow
    const dawnGlow = Math.exp(-(((timeOfDay - 6.35) / 1.05) ** 2));
    const duskGlow = Math.exp(-(((timeOfDay - 17.85) / 1.15) ** 2));
    const twilight = Math.min(1, dawnGlow + duskGlow) * (rainEnabled ? 0.35 : 1);

    // Move sun East (+X) at dawn -> high South (+Y,+Z) at noon -> West (-X) at dusk
    const sunAzimuth = -Math.cos(solarPhase);
    sunDir.set(sunAzimuth * 0.88, Math.max(-0.25, sunElevation * 0.95), 0.34).normalize();
    // Keep the moon at a scenic skyline elevation (~16°–22° above horizon) so it frames
    // visibly above the buildings in third-person street view.
    moonDir.set(-sunAzimuth * 0.72, THREE.MathUtils.clamp(-sunElevation * 0.36 + 0.16, 0.22, 0.34), -0.58).normalize();

    const isSupreme = qualityPreset === "supreme";
    renderer.toneMappingExposure = (isSupreme ? 1.12 : 1.04) - night * 0.14 + twilight * 0.06;

    // Sky palette: richer South China coastal azure in Supreme -> golden dusk -> midnight indigo
    const zenithDay = new THREE.Color(isSupreme ? 0x0e58c8 : 0x1b74dc);
    const zenithTwilight = new THREE.Color(0x213a68);
    const zenithNight = new THREE.Color(0x050914);
    const horizonDay = new THREE.Color(isSupreme ? 0xc2e2fc : 0xd6ecfc);
    const horizonTwilight = new THREE.Color(dawnGlow >= duskGlow ? 0xf5bc7e : 0xea985f);
    const horizonNight = new THREE.Color(0x0d192b);

    const curZenith = zenithNight.clone().lerp(zenithDay, daylight).lerp(zenithTwilight, twilight * 0.65);
    const curHorizon = horizonNight.clone().lerp(horizonDay, daylight).lerp(horizonTwilight, twilight * 0.65);
    const glowColor = new THREE.Color(dawnGlow >= duskGlow ? 0xffcb88 : 0xf4a266);
    const vertexColor = new THREE.Color();
    for (let i = 0; i < skyPos.count; i++) {
      const vx = skyPos.getX(i) / skyRadius;
      const vy = skyPos.getY(i) / skyRadius;
      const vz = skyPos.getZ(i) / skyRadius;
      const t = Math.max(0, Math.min(1, vy));
      vertexColor.copy(curHorizon).lerp(curZenith, Math.pow(t, 0.56));
      if (twilight > 0.01) {
        const sunAlign = Math.max(0, vx * sunDir.x + vz * sunDir.z);
        const lowBand = Math.pow(1 - t, 2.6) * Math.pow(sunAlign, 1.8);
        vertexColor.lerp(glowColor, Math.min(0.68, twilight * (0.16 * (1 - t) + 0.58 * lowBand)));
      }
      skyCol[i * 3] = vertexColor.r;
      skyCol[i * 3 + 1] = vertexColor.g;
      skyCol[i * 3 + 2] = vertexColor.b;
    }
    skyColorAttr.needsUpdate = true;
    (sky.material as THREE.MeshBasicMaterial).color.setRGB(1, 1, 1);

    aboveWaterBackground = curHorizon;
    scene.background = underwater ? underwaterColor : aboveWaterBackground;
    terrainMesh?.setAtmosphere?.(daylight, twilight, curHorizon);
    fog.color.copy(rainEnabled ? new THREE.Color(0x8795a2) : curHorizon);
    aerialFog.color.copy(rainEnabled ? new THREE.Color(0x8d9fab) : curHorizon);
    // Ultra-crisp clear coastal air so skyline towers and avenues read with vivid sunlit contrast
    aerialFog.density = mode === "map" ? 0.00006 : rainEnabled ? 0.0012 : 0.00014 + twilight * 0.00012 + night * 0.00016;
    scene.fog = underwater ? underwaterFog : mode === "map" && mapTilt < 0.2 ? null : aerialFog;

    // Warm-Key / Cool-Shadow photographic balance:
    // Lower ambient fill + stronger warm directional sunlight in Supreme so buildings, cars & ground pop with true 3D shadow contrast!
    hemi.color.copy(new THREE.Color(0x4264a0).lerp(new THREE.Color(isSupreme ? 0x93c5fd : 0xb8dcf8), daylight).lerp(new THREE.Color(0xffb480), twilight * 0.55));
    hemi.groundColor.copy(new THREE.Color(0x3a2e24).lerp(new THREE.Color(isSupreme ? 0x64748b : 0x9ea8b2), daylight));
    hemi.intensity = isSupreme ? (0.34 + daylight * 0.34 + twilight * 0.18) : (0.54 + daylight * 0.52 + twilight * 0.22);
    cityFill.intensity = isSupreme ? (0.12 + daylight * 0.06) : (0.20 + daylight * 0.10);

    if (daylight > 0.08) {
      sun.intensity = isSupreme ? (0.65 + daylight * 3.85) : (0.48 + daylight * 3.18);
      sun.color.set(0xff8e4a).lerp(new THREE.Color(isSupreme ? 0xfff1d6 : 0xfff5e4), THREE.MathUtils.smoothstep(daylight, 0.18, 0.72));
    } else {
      // Crisp coastal moonlight without low-horizon 1024px shadow-map banding across beaches & ground
      sun.intensity = 0.64;
      sun.color.set(0x9ac0f5);
    }
    // Preserve the street shader variant across dusk. At night the shadow
    // contributes zero, and out-of-bounds coordinates skip the atlas lookup.
    const sunShadows = daylight > 0.08;
    if ((sun.shadow.intensity > 0) !== sunShadows) {
      sun.shadow.intensity = sunShadows ? 1 : 0;
      sun.shadow.autoUpdate = sunShadows;
      if (sunShadows) renderer.shadowMap.needsUpdate = true;
      else sun.shadow.matrix.makeScale(0, 0, 0).setPosition(2, 2, 2);
    }
    // Calibrated HDRI reflections: boosted in Supreme so car clearcoat, glass curtain walls & sea gleam!
    scene.environmentIntensity = isSupreme
      ? (0.34 + daylight * (rainEnabled ? 0.55 : 0.88) + twilight * 0.32)
      : (0.18 + daylight * (rainEnabled ? 0.28 : 0.44) + twilight * 0.16);

    sunDisc.visible = daylight > 0.04;
    (sunDisc.material as THREE.MeshBasicMaterial).color.set(0xff773d).lerp(new THREE.Color(0xfff4c8), THREE.MathUtils.smoothstep(daylight, 0.1, 0.65));
    (sunCorona.material as THREE.MeshBasicMaterial).opacity = Math.min(1, 0.45 + twilight * 0.55) * (rainEnabled ? 0.35 : 1);
    cloudMat.color.copy(new THREE.Color(0x28364e).lerp(new THREE.Color(0xffffff), daylight).lerp(new THREE.Color(0xff9c6b), twilight * 0.85));
    cloudMat.opacity = (0.36 + daylight * 0.48 + twilight * 0.22) * (rainEnabled ? 0.85 : 1);
    if (hdriSkyLoaded) {
      const hdriAlpha = THREE.MathUtils.smoothstep(daylight, 0.12, 0.65) * (rainEnabled ? 0.35 : 0.94);
      hdriSkyDome.visible = hdriAlpha > 0.02;
      // In full clear daytime (hdriAlpha >= 0.90), render hdriSkyDome as a single opaque sky pass
      // and suppress the redundant vertex-gradient sky behind it — eliminates 2.0M+ Retina pixels of
      // Float-HDR alpha-blending overdraw every frame!
      const opaqueDaySky = hdriAlpha >= 0.90;
      if (hdriSkyMat.transparent === opaqueDaySky) {
        hdriSkyMat.transparent = !opaqueDaySky;
        hdriSkyMat.needsUpdate = true;
      }
      (sky.material as THREE.Material).visible = !opaqueDaySky;
      hdriSkyMat.opacity = opaqueDaySky ? 1 : hdriAlpha;
      hdriSkyMat.color.setHex(0xffffff).lerp(new THREE.Color(0xffcfa8), twilight * 0.45);
      cloudRingGroup.visible = rainEnabled || hdriAlpha < 0.25;
    } else {
      (sky.material as THREE.Material).visible = true;
    }

    // Stars and moon only emerge after true astronomical twilight (after ~19:15),
    // never during golden sunset / dusk!
    const deepNight = timeOfDay >= 19.2 || timeOfDay < 5.2 ? night : 0;
    const moonAlpha = THREE.MathUtils.smoothstep(deepNight, 0.45, 0.90) * (rainEnabled ? 0.35 : 1);
    moonDisc.visible = moonAlpha > 0.02;
    (moonDisc.material as THREE.MeshBasicMaterial).opacity = moonAlpha;
    (moonHalo.material as THREE.MeshBasicMaterial).opacity = moonAlpha * 0.75;
    stars.visible = deepNight > 0.55 && !rainEnabled;
    starMat.opacity = THREE.MathUtils.smoothstep(deepNight, 0.55, 0.92) * 0.96;

    const nightGlow = Math.max(night, twilight * 0.65);
    streetLampPool.intensity = mode === "street" ? nightGlow * 28 : 0;
    const targetEmissive = nightGlow * 1.68;
    if (!emissiveRegistryBuilt) {
      scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const material of materials) {
          if (!material) continue;
          const standard = material as THREE.MeshStandardMaterial;
          if (standard.isMeshStandardMaterial && standard.emissiveMap) {
            registerEmissive(standard);
          }
        }
      });
      emissiveRegistryBuilt = true;
    }
    for (const standard of emissiveMaterials) {
      standard.emissive.setHex(0xffd894);
      standard.emissiveIntensity = targetEmissive;
    }
  };
  applyMode();
  applyTimeOfDay();

  // ---- drag to look (yaw + pitch), matching a mobile third-person camera ----
  renderer.domElement.style.touchAction = "none";
  const pointers = new Map<number, { x: number; y: number }>();
  let lastMapDistance = 0;
  let lastAngle = 0;
  let lastMapCenter = { x: 0, y: 0 };
  let dragLast = { x: 0, y: 0 };
  const pointerGeometry = () => {
    const p = [...pointers.values()];
    if (p.length < 2) return { distance: 0, angle: 0, x: p[0]?.x ?? 0, y: p[0]?.y ?? 0 };
    return { angle: Math.atan2(p[1]!.y - p[0]!.y, p[1]!.x - p[0]!.x), distance: Math.hypot(p[0]!.x - p[1]!.x, p[0]!.y - p[1]!.y), x: (p[0]!.x + p[1]!.x) / 2, y: (p[0]!.y + p[1]!.y) / 2 };
  };
  let lastStreetPinchDistance = 0;
  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 || pointers.size >= 2) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = pointerGeometry(); lastAngle = g.angle; lastMapDistance = g.distance; lastMapCenter = { x: g.x, y: g.y };
    lastStreetPinchDistance = g.distance;
    dragLast = { x: e.clientX, y: e.clientY };
    renderer.domElement.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent) => {
    // CF / PUBG-style tactical Pointer-Lock free mouse-look (aim 360° smoothly without holding drag!)
    if (typeof document !== "undefined" && document.pointerLockElement === renderer.domElement && mode === "street") {
      yaw -= e.movementX * 0.0028;
      lastManualOrbitAt = performance.now();
      streetCameraPitch = THREE.MathUtils.clamp(streetCameraPitch + e.movementY * 0.0022, -0.95, 0.78);
      return;
    }
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (mode === "map") {
      const g = pointerGeometry();
      if (pointers.size >= 2) {
        if (lastMapDistance > 0 && g.distance > 0) mapZoom = THREE.MathUtils.clamp(mapZoom * g.distance / lastMapDistance, 0.001, 4);
        mapAzimuth += g.angle - lastAngle;
        mapTilt = THREE.MathUtils.clamp(mapTilt + (g.y - lastMapCenter.y) * 0.0025, 0.015, 1.32);
        lastAngle = g.angle; lastMapDistance = g.distance; lastMapCenter = { x: g.x, y: g.y };
      } else {
        mapAzimuth -= (e.clientX - dragLast.x) * 0.006;
        mapTilt = THREE.MathUtils.clamp(mapTilt + (e.clientY - dragLast.y) * 0.003, 0.015, 1.32);
        dragLast = { x: e.clientX, y: e.clientY };
      }
    } else if (pointers.size >= 2) {
      const g = pointerGeometry();
      if (lastStreetPinchDistance > 0 && g.distance > 0) {
        const scale = lastStreetPinchDistance / g.distance;
        if (photoLook === "selfie") selfieDistance = THREE.MathUtils.clamp(selfieDistance * scale, 0.8, 2.4);
        else if (photoLook === "scene") scenicFov = THREE.MathUtils.clamp(scenicFov * scale, 24, 64);
        else streetCameraDistance = THREE.MathUtils.clamp(streetCameraDistance * scale, 2.4, 16);
      }
      lastStreetPinchDistance = g.distance;
      lastMapCenter = { x: g.x, y: g.y };
    } else {
      yaw -= (e.clientX - dragLast.x) * 0.005;
      lastManualOrbitAt = performance.now();
      // Support wide upward sky/skyscraper gaze (-0.95 rad ≈ 55° upward) to downward view (+0.78 rad)
      streetCameraPitch = THREE.MathUtils.clamp(
        streetCameraPitch + (e.clientY - dragLast.y) * 0.0036,
        -0.95,
        0.78,
      );
      dragLast = { x: e.clientX, y: e.clientY };
    }
  };
  const onPointerUp = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size === 1) dragLast = [...pointers.values()][0]!;
    const g = pointerGeometry(); lastAngle = g.angle; lastMapDistance = g.distance; lastMapCenter = { x: g.x, y: g.y };
  };
  renderer.domElement.addEventListener("pointerdown", onPointerDown);
  renderer.domElement.addEventListener("pointermove", onPointerMove);
  renderer.domElement.addEventListener("pointerup", onPointerUp);
  renderer.domElement.addEventListener("pointercancel", onPointerUp);

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const units = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? container.clientHeight : 1;
    if (mode === "map") api.setMapZoom(mapZoom * Math.exp(-e.deltaY * units * 0.002));
    else if (photoLook === "selfie") selfieDistance = THREE.MathUtils.clamp(selfieDistance * Math.exp(e.deltaY * units * 0.0012), 0.8, 2.4);
    else if (photoLook === "scene") scenicFov = THREE.MathUtils.clamp(scenicFov * Math.exp(e.deltaY * units * 0.0008), 24, 64);
    else api.setStreetCameraDistance(streetCameraDistance * Math.exp(e.deltaY * units * 0.0012));
  };
  renderer.domElement.addEventListener("wheel", onWheel, { passive: false });
  renderer.domElement.addEventListener("lostpointercapture", onPointerUp);

  const onResize = () => {
    camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
    resizeComposer();
  };
  const resizeObserver = new ResizeObserver(onResize);
  resizeObserver.observe(container);
  window.addEventListener("resize", onResize);

  const api: World2Scene = {
    renderer,
    scene,
    camera,
    isHighRefresh: () => highRefresh,
    update(dt: number, focus: { x: number; y?: number; z: number }, frameIntervalMs = dt * 1000, indoors = false, moving = false, aircraftDistance?: number, allowWarmup = true, indoorAvatar?: THREE.Object3D, gpuSampleRafAt?: number): void {
      if (disposed) return;
      const clampedDt = Math.min(0.1, Math.max(0.001, dt));
      const updateStart = performance.now();
      cameraRayMs = 0;
      const syncStart = performance.now();
      // Simulation deltas are capped for stability; diagnostics must retain
      // the actual frame interval, including stalls longer than 50 ms.
      frameMs.push(Math.max(0.001, frameIntervalMs));
      if (frameMs.length > 120) frameMs.shift();
      // Odd multiples of an 8.33 ms refresh also identify 120 Hz when
      // a dense scene skips enough refreshes that it rarely draws on the first one.
      if (!highRefresh) {
        const refreshes = Math.round(frameIntervalMs * 120 / 1000);
        const on120HzCadence = refreshes >= 1 && refreshes <= 5 && refreshes % 2 === 1 &&
          Math.abs(frameIntervalMs - refreshes * 1000 / 120) < 0.65;
        if (on120HzCadence) highRefresh = ++highRefreshSamples >= 12;
      }
      if (prCooldown > 0) prCooldown--;
      // Supreme keeps the same sampling density while driving and at rest.
      if ((qualityPreset === "ultra" || qualityPreset === "high") && ++prCheckFrames >= 48 && frameMs.length >= 40 && prCooldown === 0) {
        prCheckFrames = 0;
        const recent = frameMs.slice(-40).sort((a, b) => a - b);
        const p50 = recent[Math.floor(recent.length * 0.50)]!;
        const p75 = recent[Math.floor(recent.length * 0.75)]!;
        const nextUltra = p75 > 20.5
          ? Math.max(0, ultraPrIndex - 1)
          : (p50 < 13.0 && p75 < 15.0)
            ? Math.min(ULTRA_PR_LADDER.length - 1, ultraPrIndex + 1)
            : ultraPrIndex;
        if (nextUltra !== ultraPrIndex) {
          prCooldown = nextUltra < ultraPrIndex ? 120 : 240;
          ultraPrIndex = nextUltra;
          const targetPr = ULTRA_PR_LADDER[ultraPrIndex]!;
          if (Math.abs(renderer.getPixelRatio() - targetPr) > 0.01) {
            renderer.setPixelRatio(targetPr);
            renderer.setSize(container.clientWidth, container.clientHeight);
            resizeComposer();
          }
        }
      } else if (qualityPreset === "balanced" && !consoleUltraMode && ++prCheckFrames >= 72 && frameMs.length >= 48 && prCooldown === 0) {
        prCheckFrames = 0;
        const recent = frameMs.slice(-48).sort((a, b) => a - b);
        const p50 = recent[Math.floor(recent.length * 0.50)]!;
        const p75 = recent[Math.floor(recent.length * 0.75)]!;
        const larger = PR_LADDER[prIndex + 1] ?? 0;
        const canIncrease = larger > 0 && container.clientWidth * container.clientHeight * larger ** 2 < maxRenderPixels;
        const downThreshold = highRefresh ? 11.5 : 24;
        const severeThreshold = highRefresh ? 20 : 36;
        const canRecoverQuality = highRefresh ? p50 < 8.7 && p75 < 9.4 : p50 < 10.5 && p75 < 13;
        const next = p75 > severeThreshold ? Math.max(0, prIndex - 2)
          : p75 > downThreshold ? Math.max(0, prIndex - 1)
          : canRecoverQuality && canIncrease ? prIndex + 1 : prIndex;
        if (next !== prIndex && next >= 0 && next < PR_LADDER.length) {
          prCooldown = next < prIndex ? 180 : 360;
          prIndex = next;
          renderer.setPixelRatio(PR_LADDER[prIndex]!);
          renderer.setSize(container.clientWidth, container.clientHeight);
          if (composer) {
            composer.setPixelRatio(renderer.getPixelRatio());
            composer.setSize(container.clientWidth, container.clientHeight);
          }
        }
      }
      if (mode === "street") {
        // Snap local ground plane in exact 28.8m increments (4x texture tile & paver grid LCM) so neither UVs nor paver joints ever swim!
        const snapX = Math.round(focus.x / STREET_GROUND_SNAP_M) * STREET_GROUND_SNAP_M;
        const snapZ = Math.round(focus.z / STREET_GROUND_SNAP_M) * STREET_GROUND_SNAP_M;
        if (ground.position.x !== snapX || ground.position.z !== snapZ) {
          ground.position.x = snapX;
          ground.position.z = snapZ;
        }
      }
      const fy = focus.y ?? 0;
      if (streetLampPool.intensity > 0.05) {
        const lx = Math.round(focus.x / 20) * 20;
        const lz = Math.round(focus.z / 20) * 20;
        streetLampPool.position.set(
          streetLampPool.position.x + (lx - streetLampPool.position.x) * Math.min(1, clampedDt * 4),
          fy + 7.2,
          streetLampPool.position.z + (lz - streetLampPool.position.z) * Math.min(1, clampedDt * 4),
        );
      }
      autoTimeAccumulator += clampedDt;
      if (autoTimeAccumulator >= 4) {
        timeOfDay = (timeOfDay + autoTimeAccumulator * timeScale / 180) % 24;
        autoTimeAccumulator = 0;
        applyTimeOfDay();
      }
      if (rainEnabled) {
        rain.position.set(focus.x, 0, focus.z);
        const dropStep = clampedDt * 18;
        for (let i = 1; i < rainPositions.length; i += 3) {
          let y = rainPositions[i]! - dropStep;
          if (y < 0) y = 18 + (i % 7);
          rainPositions[i] = y;
        }
        (rainGeometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }
      cloudElapsed += clampedDt;
      cloudRingGroup.position.set(focus.x, 0, focus.z);
      cloudRingGroup.scale.setScalar(mode === "map" ? 1 : 0.15);
      cloudRingGroup.rotation.y = cloudElapsed * 0.008;
      sunCorona.rotation.z = cloudElapsed * 0.04;
      sceneSyncMs = performance.now() - syncStart;
      const cameraStart = performance.now();
      const skyCenterX = focus.x;
      const skyCenterZ = focus.z;
      sky.position.set(skyCenterX, 0, skyCenterZ);
      // Keep celestial dome, stars, sun & moon cleanly inside STREET_CAMERA_FAR (2400 m)
      // in street mode so distant skyline landmarks & sky never clip!
      sky.scale.setScalar(mode === "map" ? 40 : 0.28);
      stars.position.set(skyCenterX, 0, skyCenterZ);
      stars.scale.setScalar(mode === "map" ? 40 : 0.27);
      const celestialDist = mode === "map" ? 200_000 : 1_650;
      sunDisc.scale.setScalar(mode === "map" ? 10 : 0.18);
      sunDisc.position.set(skyCenterX, 0, skyCenterZ).addScaledVector(sunDir, celestialDist);
      sunDisc.lookAt(skyCenterX, 0, skyCenterZ);
      moonDisc.scale.setScalar(mode === "map" ? 10 : 1);
      moonDisc.position.set(skyCenterX, 0, skyCenterZ).addScaledVector(moonDir, celestialDist);
      moonDisc.lookAt(skyCenterX, 0, skyCenterZ);
      const mountedCamera = passengerCamera ?? (mode === "street" ? rideCamera : null);
      if (mountedCamera) {
        if (Math.abs(camera.near - 0.24) > 0.01) {
          camera.near = 0.24;
          camera.updateProjectionMatrix();
        }
        if (passengerCamera?.interior || (underwater && !passengerCamera)) camera.position.copy(mountedCamera.view);
        else camera.position.lerp(mountedCamera.view, 1 - Math.exp(-clampedDt * 12));
        camera.lookAt(mountedCamera.target);
      } else if (photoLook && mode === "street") {
        // Physics focus is the capsule centre, 0.9 m above the feet. Eyes sit on the 1.76 m body.
        const eye = fy - 0.9 + 1.55;
        const pitch = streetCameraPitch;
        if (photoLook === "scene") {
          // Eye height, looking out at the horizon. Positive pitch dips toward the feet.
          const face = yaw + Math.PI;
          const ahead = 0.34;
          camTarget.set(focus.x + Math.sin(face) * ahead, eye, focus.z + Math.cos(face) * ahead);
          camera.position.copy(camTarget);
          const span = 220;
          const cp = Math.cos(pitch);
          camera.lookAt(
            camTarget.x + Math.sin(face) * span * cp,
            camTarget.y - Math.sin(pitch) * span,
            camTarget.z + Math.cos(face) * span * cp,
          );
        } else {
          // Front lens held near eye height, framing the head and shoulders.
          const feet = fy - 0.9;
          const dist = selfieDistance;
          const camY = feet + 1.57 - Math.sin(pitch) * 0.45;
          const angle = yaw + 0.24;
          camera.position.set(
            focus.x + Math.sin(angle) * dist,
            camY,
            focus.z + Math.cos(angle) * dist,
          );
          camera.lookAt(focus.x, feet + 1.45 - Math.sin(pitch) * 0.48, focus.z);
        }
      } else if (mode === "map") {
        const h = mapHeight();
        const horizontal = h * Math.sin(mapTilt);
        camera.position.set(focus.x + Math.sin(mapAzimuth) * horizontal, h * Math.cos(mapTilt), focus.z + Math.cos(mapAzimuth) * horizontal);
        camera.lookAt(focus.x, 0, focus.z);
      } else {
        const baseDistance = indoors ? Math.min(streetCameraDistance, 3.4) : aircraftDistance ?? streetCameraDistance;
        const aimDistBlend = !aircraftDistance && cameraPreset !== "fpp" ? smoothAimBlend : 0;
        const distance = THREE.MathUtils.lerp(baseDistance, indoors ? 1.75 : 1.95, aimDistBlend);
        // Smooth GTA 6 / PUBG over-the-shoulder right offset (0 in far/flight/fpp, +0.32m default, +0.54m ADS)
        const targetShoulder =
          aircraftDistance !== undefined || cameraPreset === "fpp" || cameraPreset === "far"
            ? 0
            : aimZoomActive
              ? 0.54
              : cameraPreset === "close"
                ? 0.42
                : 0.30;
        smoothAimBlend += ((aimZoomActive ? 1 : 0) - smoothAimBlend) * (1 - Math.exp(-clampedDt * 12));
        smoothShoulderOffset += (targetShoulder - smoothShoulderOffset) * (1 - Math.exp(-clampedDt * 10));
        // Widen the near plane in flight for depth precision while keeping
        // the street ground above the coarse terrain backdrop.
        const highFlight = !indoors && ((aircraftDistance !== undefined && aircraftDistance >= 14) || fy > 22);
        const desiredNear = cameraPreset === "fpp" ? 0.045 : highFlight ? 2.5 : indoors ? 0.12 : 0.24;
        if (cameraRecoilPitch > 0.0005) {
          cameraRecoilPitch *= Math.exp(-11 * Math.min(0.05, dt));
        } else {
          cameraRecoilPitch = 0;
        }
        const pitch = streetCameraPitch - cameraRecoilPitch;
        if (cameraPreset === "fpp" && aircraftDistance === undefined) {
          // Delta Force / PUBG First-Person view: stance-aware eye-level camera (Stand 1.62m / Crouch 1.08m / Prone 0.34m)
          if (camera.near !== desiredNear) {
            camera.near = desiredNear;
            camera.updateProjectionMatrix();
          }
          smoothFppEyeHeight += (targetFppEyeHeight - smoothFppEyeHeight) * (1 - Math.exp(-clampedDt * 12));
          const eyeY = fy + (indoors ? 0.70 : smoothFppEyeHeight);
          const fwdX = -Math.sin(yaw);
          const fwdZ = -Math.cos(yaw);
          const cosP = Math.cos(pitch);
          camera.position.set(focus.x + fwdX * 0.22, eyeY, focus.z + fwdZ * 0.22);
          smoothLookTarget.set(
            camera.position.x + fwdX * cosP * 12,
            camera.position.y - Math.sin(pitch) * 12,
            camera.position.z + fwdZ * cosP * 12,
          );
          snapStreetCamera = false;
          camera.lookAt(smoothLookTarget);
        } else {
        // When pitching upward (pitch < 0), raise the look target smoothly while keeping
        // the camera safely above ground so players can look all the way up at 600m skyscrapers!
        const upwardLookLift = pitch < 0 ? -Math.sin(pitch) * distance * 1.45 : 0;
        const camRightX = Math.cos(yaw) * smoothShoulderOffset;
        const camRightZ = -Math.sin(yaw) * smoothShoulderOffset;
        const eyeAnchorY = fy + (indoors ? 0.42 : THREE.MathUtils.lerp(1.48, 1.56, smoothAimBlend));
        lookTarget.set(focus.x + camRightX, eyeAnchorY + upwardLookLift, focus.z + camRightZ);
        const cameraHorizontal = distance * Math.cos(pitch);
        camTarget.set(
          focus.x + camRightX + Math.sin(yaw) * cameraHorizontal,
          Math.max(fy + STREET_CAM_HEIGHT_FLOOR, eyeAnchorY + Math.sin(pitch) * distance),
          focus.z + camRightZ + Math.cos(yaw) * cameraHorizontal,
        );
        // Floor changes and station portals can move the eye by a storey
        // or between coordinate spaces. Never ease through the ceiling.
        if (smoothLookReady && Math.abs(smoothLookTarget.y-lookTarget.y)>1.5) snapStreetCamera = true;
        if (!smoothLookReady || snapStreetCamera) {
          smoothLookTarget.copy(lookTarget);
          smoothLookReady = true;
        } else {
          // Lock horizontal X/Z directly to the already fixed-step-interpolated focus
          // while smoothing vertical bumps.
          const vRate = 1 - Math.exp(-clampedDt * 14);
          smoothLookTarget.x = lookTarget.x;
          smoothLookTarget.y += (lookTarget.y - smoothLookTarget.y) * vRate;
          smoothLookTarget.z = lookTarget.z;
        }
        // Start from the player, because the shoulder-offset target can
        // already sit on the far side of a wall before the arm is cast.
        cameraSweepOrigin.set(focus.x, smoothLookTarget.y, focus.z);
        if (!indoors) {
          const sampleGround = cameraGroundHeightAt ?? api.groundHeightAt;
          const r = 1.35;
          const terrainAtCam = Math.max(
            sampleGround(camTarget.x, camTarget.z),
            sampleGround(camTarget.x + r, camTarget.z),
            sampleGround(camTarget.x - r, camTarget.z),
            sampleGround(camTarget.x, camTarget.z + r),
            sampleGround(camTarget.x, camTarget.z - r),
            sampleGround((cameraSweepOrigin.x + camTarget.x) * 0.5, (cameraSweepOrigin.z + camTarget.z) * 0.5) - 0.35,
          );
          camTarget.y = Math.max(camTarget.y, terrainAtCam + 1.25);
        }
        let desiredDist = cameraClearance(cameraSweepOrigin, camTarget, indoors ? desiredNear : 0.24);
        const rayLength = camTarget.distanceTo(cameraSweepOrigin);
        cameraAimDirection.subVectors(smoothLookTarget, camTarget);
        const obstructed = desiredDist < rayLength - 0.001;
        if (snapStreetCamera || desiredDist < smoothCamDist) {
          smoothCamDist = desiredDist;
        } else {
          smoothCamDist += (desiredDist - smoothCamDist) * (1 - Math.exp(-clampedDt * 6.5));
        }
        camTarget.copy(cameraSweepOrigin).addScaledVector(cameraRayDirection, smoothCamDist);
        const safeNear = obstructed ? Math.min(0.24, Math.max(0.05, smoothCamDist * 0.45)) : desiredNear;
        if (Math.abs(camera.near - safeNear) > 0.005) {
          camera.near = safeNear;
          camera.updateProjectionMatrix();
        }
        if (indoors && smoothCamDist < 0.65) {
          // In a narrow passage keep manual look direction when the camera arm retracts.
          camera.position.set(focus.x, fy + 0.60, focus.z);
          const cp = Math.cos(pitch);
          camera.lookAt(focus.x - Math.sin(yaw) * cp * 12, fy + 0.60 - Math.sin(pitch) * 12,
            focus.z - Math.cos(yaw) * cp * 12);
        } else {
          camera.position.copy(camTarget);
          camera.lookAt(camTarget.add(cameraAimDirection));
        }
        snapStreetCamera = false;
        }
        shadowFocus.set(focus.x, fy, focus.z);
        shadowLight.copy(sunDisc.visible ? sunDir : moonDir);
        shadowLight.y = Math.max(0.22, shadowLight.y);
        shadowLight.normalize();
        const shadowMoved = lastShadowFocus.distanceToSquared(shadowFocus) > 16 ** 2;
        const lightChanged = lastShadowLight.dot(shadowLight) < 0.9995;
        if (shadowMoved || lightChanged) {
          lastShadowFocus.copy(shadowFocus);
          lastShadowLight.copy(shadowLight);
          shadowRight.crossVectors(THREE.Object3D.DEFAULT_UP, shadowLight).normalize();
          shadowUp.crossVectors(shadowLight, shadowRight);
          const texel = 2 * SHADOW_HALF_EXTENT / sun.shadow.mapSize.x;
          const u = shadowFocus.dot(shadowRight), v = shadowFocus.dot(shadowUp);
          // Recenter by whole light-space texels. Static geometry keeps the
          // same shadow sampling grid in world space when the camera moves.
          sun.target.position.copy(shadowFocus)
            .addScaledVector(shadowRight, Math.round(u / texel) * texel - u)
            .addScaledVector(shadowUp, Math.round(v / texel) * texel - v);
          sun.position.copy(sun.target.position).addScaledVector(shadowLight, 145);
          sun.target.updateMatrixWorld();
        }
        if (sun.castShadow && sun.shadow.intensity > 0 && renderer.shadowMap.enabled) {
          const now = performance.now();
          const interval = indoors ? 750 : moving ? 240 : 600;
          if ((!indoors && shadowMoved) || lightChanged || now - lastShadowAt >= interval) {
            renderer.shadowMap.needsUpdate = true;
            lastShadowAt = now;
          }
        }
        // Indoor frustum culling + M06 studio PBR IBL boost: keep nearby park/street/trees out the windows (<=165m)
        // while culling distant city blocks for 60+ FPS, and lift indoor PBR envMap reflections for wood/tile/metal realism!
        const targetFar = indoors ? 165 : STREET_CAMERA_FAR;
        if (camera.far !== targetFar) {
          camera.far = targetFar;
          camera.updateProjectionMatrix();
        }
        if (indoors && scene.environmentIntensity < 0.62) {
          scene.environmentIntensity = 0.62;
        }
        if (indoors && qualityPreset === "ultra" && renderer.getPixelRatio() > 1.26) {
          const capPr = Math.min(window.devicePixelRatio || 1, 1.25);
          renderer.setPixelRatio(capPr);
          renderer.setSize(container.clientWidth, container.clientHeight);
          if (composer) {
            composer.setPixelRatio(capPr);
            composer.setSize(container.clientWidth, container.clientHeight);
          }
        }
      }
      cameraUpdateMs = performance.now() - cameraStart - cameraRayMs;
      const canWarmup = allowWarmup && !renderer.shadowMap.needsUpdate;
      if (canWarmup) scheduleWarmupDrain();
      const programsBefore = renderer.info.programs?.length ?? 0;
      const geometriesBefore = renderer.info.memory.geometries;
      const texturesBefore = renderer.info.memory.textures;
      const shadowPassBeforeRender = renderer.shadowMap.needsUpdate;
      const renderStart = performance.now();
      // GTA 6 / Delta Force / PUBG smooth Over-the-Shoulder, Red-Dot (34°) & 8x Sniper Scope (18°) FOV zoom
      const presetFov =
        cameraPreset === "fpp" ? 68 : cameraPreset === "close" ? 58 : cameraPreset === "far" ? 54 : 56;
      const targetFov =
        photoLook === "scene"
          ? scenicFov
          : photoLook === "selfie"
            ? 61
            : aimZoomActive && mode === "street"
              ? aimScopeZoom === "sniper8x"
                ? 18
                : aimScopeZoom
                  ? 34
                  : 43
              : presetFov;
      if (Math.abs(currentAimFov - targetFov) > 0.05) {
        currentAimFov += (targetFov - currentAimFov) * Math.min(1, dt * 13);
        camera.fov = currentAimFov;
        camera.updateProjectionMatrix();
      }
      // Apply quadratic camera trauma shake & recoil roll right before render, then restore cleanly
      let shakeSavedPos: THREE.Vector3 | null = null;
      let shakeSavedRotZ = 0;
      if (cameraShakeTrauma > 0.004) {
        const s = cameraShakeTrauma * cameraShakeTrauma;
        const t = renderStart * 0.055;
        shakeSavedPos = camera.position.clone();
        shakeSavedRotZ = camera.rotation.z;
        camera.position.x += Math.sin(t * 1.7) * 0.24 * s;
        camera.position.y += Math.cos(t * 2.3) * 0.18 * s;
        camera.position.z += Math.sin(t * 1.3 + 1.1) * 0.18 * s;
        camera.rotation.z += Math.sin(t * 2.1) * 0.032 * s;
        cameraShakeTrauma = Math.max(0, cameraShakeTrauma - dt * 2.9);
      }
      beforeRenderCameraHook?.(camera, clampedDt);
      // Direct primary render on Ultra/Supreme (110-120 FPS day & night); bypass EffectComposer indoors
      // and only engage EffectComposer + Bloom outdoors when bloomStrength > 0.
      const runBloomNow = !indoors && consoleUltraMode && bloomStrength > 0;
      const matricesStart = performance.now();
      updateVisibleWorldMatrices(scene);
      const matricesEnd = performance.now();
      const autoUpdateWorld = scene.matrixWorldAutoUpdate;
      scene.matrixWorldAutoUpdate = false;
      // The wall sweep can force the camera into the player's capsule at a
      // doorway. Suppress the entire avatar for that render while inside it.
      const avatarPosition = indoorAvatar?.matrixWorld.elements;
      const hideAvatar = Boolean(indoors && indoorAvatar?.visible && avatarPosition &&
        Math.hypot(camera.position.x - avatarPosition[12]!,
          camera.position.z - avatarPosition[14]!,
          camera.position.y - THREE.MathUtils.clamp(camera.position.y, avatarPosition[13]! + 0.20, avatarPosition[13]! + 1.62)) <
          0.46 + camera.near);
      if (hideAvatar && indoorAvatar) indoorAvatar.visible = false;
      let gpuQuery: WebGLQuery | null = null;
      if (gpuTimer && gl instanceof WebGL2RenderingContext && gpuSampleRafAt !== undefined) {
        if (gl.getParameter(gpuTimer.GPU_DISJOINT_EXT)) {
          for (const { query } of gpuQueries) gl.deleteQuery(query);
          gpuQueries.length = 0;
          gpuWork.length = 0;
        } else {
          while (gpuQueries.length && gl.getQueryParameter(gpuQueries[0]!.query, gl.QUERY_RESULT_AVAILABLE)) {
            const { query, rafAt } = gpuQueries.shift()!;
            gpuWork.push({ rafAt, ms: Number(gl.getQueryParameter(query, gl.QUERY_RESULT)) / 1e6 });
            gl.deleteQuery(query);
            if (gpuWork.length > 60) gpuWork.shift();
          }
          if (++gpuSampleCounter % 8 === 0 && gpuQueries.length < 4 &&
              !gl.getQuery(gpuTimer.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) {
            gpuQuery = gl.createQuery();
            if (gpuQuery) gl.beginQuery(gpuTimer.TIME_ELAPSED_EXT, gpuQuery);
          }
        }
      }
      const drawStarted = performance.now();
      profileRendering = gpuSampleRafAt !== undefined;
      renderPhases["render.shadow"] = 0;
      try {
        if (!tunnelRenderer?.(renderer, camera)) {
          if (runBloomNow) ensureComposer().render();
          else { renderer.render(scene, camera); streetOpenings?.(renderer,camera); }
        }
      } finally {
        if (profileRendering) {
          renderPhases["render.draw"] = performance.now() - drawStarted - renderPhases["render.shadow"];
          renderPhases["render.matrices"] = matricesEnd - matricesStart;
          renderPhases["render.camera"] = cameraRayMs + cameraUpdateMs;
          renderPhases["render.sync"] = sceneSyncMs;
        }
        profileRendering = false;
        if (gpuQuery && gpuTimer && gl instanceof WebGL2RenderingContext && gpuSampleRafAt !== undefined) {
          gl.endQuery(gpuTimer.TIME_ELAPSED_EXT);
          gpuQueries.push({ query: gpuQuery, rafAt: gpuSampleRafAt });
        }
        if (hideAvatar && indoorAvatar) indoorAvatar.visible = true;
        scene.matrixWorldAutoUpdate = autoUpdateWorld;
      }
      if (nextPhoto) {
        const capture = nextPhoto;
        nextPhoto = null;
        let png = "";
        try {
          png = renderer.domElement.toDataURL("image/png");
        } catch {
          // Report an unavailable frame through the same path as an empty capture.
        }
        capture(png);
      }
      frameGrabber?.(renderer.domElement);
      if (shakeSavedPos) {
        camera.position.copy(shakeSavedPos);
        camera.rotation.z = shakeSavedRotZ;
      }
      renderMs = performance.now() - renderStart;
      const updateMs = performance.now() - updateStart;
      if (updateMs >= 25) {
        const debugWindow = window as Window & { __world2SceneSlow?: Array<Record<string, unknown>> };
        const rows = debugWindow.__world2SceneSlow ??= [];
        rows.push({
          updateMs, sceneSyncMs, cameraRayMs, cameraUpdateMs, warmupMs, renderMs,
          warmupTextures, warmupMaterials, warmupFailures, programsBefore,
          programsAfter: renderer.info.programs?.length ?? 0, geometriesBefore,
          geometriesAfter: renderer.info.memory.geometries, texturesBefore,
          texturesAfter: renderer.info.memory.textures, calls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles, x: focus.x, z: focus.z, at: performance.now(),
        });
        if (rows.length > 40) rows.splice(0, rows.length - 40);
      }
      if (renderMs >= 20 || updateMs >= 25) {
        const slowRender = {
          updateMs,
          renderMs,
          warmupMs,
          shadowPass: shadowPassBeforeRender,
          programDelta: (renderer.info.programs?.length ?? 0) - programsBefore,
          geometryDelta: renderer.info.memory.geometries - geometriesBefore,
          textureDelta: renderer.info.memory.textures - texturesBefore,
          drawCalls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          at: performance.now(),
          x: focus.x,
          z: focus.z,
        };
        const fpsOutput = document.querySelector<HTMLOutputElement>(".world2-fps");
        fpsOutput?.setAttribute("data-scene-slow", JSON.stringify(slowRender));
      }
    },
    setMode(m: "street" | "map"): void {
      if (m === mode) return;
      pointers.clear();
      // Let the shoulder camera ease down from the bird's-eye map instead of
      // snapping; the near-field collision ray still clamps it before walls.
      snapStreetCamera = false;
      mode = m;
      applyMode();
    },
    recentSlowDraws: () => slowDraws,
    warmObject(object: THREE.Object3D, onReady: () => void, priority: boolean | "street" | "ground" = false, prepareMorphs = false): () => void {
      const owner = {};
      const queuedAt = performance.now();
      const textures = new Set<THREE.Texture>();
      const programs = new Set<WarmupProgram>();
      const scheduledMorphs = new Set<THREE.BufferGeometry>();
      const scheduledVariants = new Map<THREE.Material, Set<string>>();
      const jobs: WarmupJob[] = [];
      let meshCount = 0;
      let materialCount = 0;
      object.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh && !(child as THREE.Points).isPoints) return;
        meshCount++;
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          const standard = material as THREE.MeshStandardMaterial;
          if (standard?.isMeshStandardMaterial && standard.emissiveMap) registerEmissive(standard);
          for (const value of Object.values(material)) if ((value as THREE.Texture)?.isTexture) textures.add(value as THREE.Texture);
        }
      });
      const debugWindow = window as Window & { __world2WarmupObjects?: Record<string, unknown>[] };
      const warmupObjects = debugWindow.__world2WarmupObjects ??= [];
      warmupObjects.push({ name: object.name || object.type, meshes: meshCount, materials: 0, textures: [...textures].map((texture) => {
        const image = texture.image as { width?: number; height?: number } | undefined;
        return { id: texture.id, width: image?.width ?? 0, height: image?.height ?? 0, format: texture.format, type: texture.type };
      }) });
      if (warmupObjects.length > 80) warmupObjects.splice(0, warmupObjects.length - 80);
      for (const texture of textures) {
        if (initializedTextures.has(texture)) continue;
        jobs.push({ kind: "texture", texture, priority });
      }
      object.traverse((child) => {
        const mesh = child as THREE.Mesh;
        const points = Boolean((child as THREE.Points).isPoints);
        if ((!mesh.isMesh && !points) || (!mesh.visible && !points)) return;
        const geometry = mesh.geometry;
        if (prepareMorphs && geometry.morphAttributes.position?.length &&
            !initializedMorphs.has(geometry) && !scheduledMorphs.has(geometry)) {
          scheduledMorphs.add(geometry);
          jobs.push({ kind: "morph", geometry, priority });
        }
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          const instanced = (mesh as THREE.InstancedMesh).isInstancedMesh;
          const instanceColor = instanced && Boolean((mesh as THREE.InstancedMesh).instanceColor);
          const skinned = Boolean((mesh as THREE.SkinnedMesh).isSkinnedMesh);
          const morphs = Object.entries(mesh.geometry.morphAttributes).map(([name, targets]) => `${name}:${targets.length}`).join(",");
          const key = `${Object.keys(mesh.geometry.attributes).sort().join(",")}:${morphs}:${mesh.castShadow}:${mesh.receiveShadow}:i${instanced}:c${instanceColor}:s${skinned}:p${points}`;
          const cached = warmedMaterials.get(material)?.get(key);
          if (cached !== undefined) {
            if (cached) programs.add(cached);
            continue;
          }
          let scheduled = scheduledVariants.get(material);
          if (!scheduled) {
            scheduled = new Set();
            scheduledVariants.set(material, scheduled);
          }
          if (scheduled.has(key)) continue;
          scheduled.add(key);
          materialCount++;
          jobs.push({ kind: "mesh", material, key, geometry: mesh.geometry, castShadow: mesh.castShadow, receiveShadow: mesh.receiveShadow, instanced, instanceColor, skinned, points, programs, priority });
        }
      });
      if (warmupObjects.length > 0) warmupObjects[warmupObjects.length - 1]!.materials = materialCount;
      jobs.push({ kind: "ready", name: object.name || object.type, ready: () => {
        if ((priority === "street" || priority === "ground") && import.meta.env.DEV) {
          const debugWindow = window as Window & { __world2StreetWarmup?: { name: string; queuedAt: number; readyAt: number }[] };
          const records = debugWindow.__world2StreetWarmup ??= [];
          records.push({ name: object.name || object.type, queuedAt, readyAt: performance.now() });
          if (records.length > 120) records.shift();
        }
        onReady();
      }, programs, priority });
      const label = object.userData.trafficRig
        ? `${object.name} (${object.userData.trafficRig})` : object.name || object.type;
      for (const job of jobs) {
        job.owner = owner;
        job.label = job.kind === "mesh" ? `${label} / ${job.material.name || job.material.type}` : label;
      }
      if (priority === true) warmupQueue.unshift(...jobs);
      else if (priority === "street" || priority === "ground") {
        const background = warmupQueue.findIndex((job) => !job.priority || (priority === "ground" && job.priority === "street"));
        warmupQueue.splice(background < 0 ? warmupQueue.length : background, 0, ...jobs);
      }
      else warmupQueue.push(...jobs);
      scheduleWarmupDrain();
      return () => {
        for (let index = warmupQueue.length - 1; index >= 0; index--) {
          if (warmupQueue[index]?.owner === owner) warmupQueue.splice(index, 1);
        }
      };
    },
    warmTextures(object: THREE.Object3D, onReady: () => void): void {
      const textures = new Set<THREE.Texture>();
      object.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          const standard = material as THREE.MeshStandardMaterial;
          if (standard?.isMeshStandardMaterial && standard.emissiveMap) registerEmissive(standard);
          for (const value of Object.values(material)) if ((value as THREE.Texture)?.isTexture) textures.add(value as THREE.Texture);
        }
      });
      const ordered = [...textures].filter((texture) => !initializedTextures.has(texture));
      if (!ordered.length) { onReady(); return; }
      const debugWindow = window as Window & { __world2WarmupObjects?: Record<string, unknown>[] };
      const warmupObjects = debugWindow.__world2WarmupObjects ??= [];
      warmupObjects.push({ name: `${object.name || object.type} texture batch`, meshes: 0, materials: 0, textureBatch: ordered.length, textures: ordered.map((texture) => {
        const image = texture.image as { width?: number; height?: number } | undefined;
        return { id: texture.id, width: image?.width ?? 0, height: image?.height ?? 0, format: texture.format, type: texture.type };
      }) });
      if (warmupObjects.length > 80) warmupObjects.splice(0, warmupObjects.length - 80);
      warmupQueue.unshift({ kind: "batch", textureBatch: ordered, textureIndex: 0, ready: onReady, label: object.name || object.type });
      scheduleWarmupDrain();
    },
    getMapZoom: () => mapZoom,
    setMapTilt(tilt: number, azimuth?: number): void {
      if (Number.isFinite(tilt)) mapTilt = THREE.MathUtils.clamp(tilt, 0.015, 0.92);
      if (typeof azimuth === "number" && Number.isFinite(azimuth)) mapAzimuth = azimuth;
    },
    getMapTilt: () => mapTilt,
    setRoadWetness(wetness: number): void {
      roadWetness = THREE.MathUtils.clamp(wetness, 0, 1.5);
      applyMode();
    },
    shoreFloor: () => terrainMesh?.shoreFloor,
    setShoreRoads(roads) { shoreRoads = roads; terrainMesh?.setShoreRoads(roads); },
    getRoadWetness: () => roadWetness,
    setConsoleUltraMode(enabled: boolean): void {
      this.setQualityPreset?.(enabled ? "ultra" : "high");
    },
    getConsoleUltraMode: () => consoleUltraMode,
    setQualityPreset(preset: GraphicsQualityPreset): void {
      qualityPreset = preset;
      const dpr = window.devicePixelRatio || 1;
      if (preset === "performance") {
        consoleUltraMode = false;
        prIndex = 0;
        renderer.shadowMap.enabled = false;
        renderer.setPixelRatio(Math.min(dpr, 1.0));
        renderer.setSize(container.clientWidth, container.clientHeight);
        renderer.toneMappingExposure = 0.98;
      } else if (preset === "balanced") {
        consoleUltraMode = false;
        prIndex = Math.max(0, PR_LADDER.indexOf(1.0));
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.needsUpdate = true;
        renderer.setPixelRatio(PR_LADDER[prIndex]!);
        renderer.setSize(container.clientWidth, container.clientHeight);
        renderer.toneMappingExposure = 0.98;
      } else if (preset === "high") {
        consoleUltraMode = false;
        prIndex = PR_LADDER.length - 1;
        ultraPrIndex = ULTRA_PR_LADDER.length - 1;
        prCooldown = 90;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.needsUpdate = true;
        renderer.setPixelRatio(Math.min(dpr, 1.5));
        renderer.setSize(container.clientWidth, container.clientHeight);
        renderer.toneMappingExposure = 1.02;
      } else if (preset === "supreme") {
        // Render directly to native hardware-MSAA 2.0x Retina canvas when Bloom is off (razor-sharp signs & edges!)
        consoleUltraMode = bloomStrength > 0.01;
        prIndex = PR_LADDER.length - 1;
        prCooldown = 90;
        renderer.shadowMap.enabled = true;
        if (sun.shadow.mapSize.x !== 1024) {
          sun.shadow.mapSize.set(1024, 1024);
          sun.shadow.map?.dispose();
          sun.shadow.map = null;
        }
        renderer.shadowMap.needsUpdate = true;
        renderer.setPixelRatio(2);
        renderer.setSize(container.clientWidth, container.clientHeight);
        renderer.domElement.style.filter = "";
        applyTimeOfDay();
      } else {
        consoleUltraMode = true;
        prIndex = PR_LADDER.length - 1;
        ultraPrIndex = ULTRA_PR_LADDER.length - 1;
        prCooldown = 90;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.needsUpdate = true;
        renderer.setPixelRatio(Math.min(dpr, 1.5));
        renderer.setSize(container.clientWidth, container.clientHeight);
        renderer.toneMappingExposure = 1.16;
      }
      if (preset !== "supreme") {
        renderer.domElement.style.filter = "";
        if (sun.shadow.mapSize.x !== 1024) {
          sun.shadow.mapSize.set(1024, 1024);
          sun.shadow.map?.dispose();
          sun.shadow.map = null;
        }
      }
      if (gtaoPass) gtaoPass.enabled = false;
      resizeComposer();
    },
    getQualityPreset: () => qualityPreset,
    setBloomStrength(strength: number): void {
      bloomStrength = THREE.MathUtils.clamp(strength, 0, 1.8);
      if (qualityPreset === "supreme") consoleUltraMode = bloomStrength > 0;
      if (bloomPass) bloomPass.strength = bloomStrength;
    },
    getBloomStrength: () => bloomStrength,
    setStreetCameraDistance(distance: number): void {
      if (Number.isFinite(distance)) streetCameraDistance = THREE.MathUtils.clamp(distance, 2.4, 16);
    },
    getStreetCameraDistance: () => streetCameraDistance,
    setMapZoom(zoom: number): void {
      mapZoom = THREE.MathUtils.clamp(zoom, 0.001, 4);
    },
    setTimeOfDay(hour: number): void {
      timeOfDay = ((hour % 24) + 24) % 24;
      applyTimeOfDay();
    },
    setTimeScale(scale: number): void {
      timeScale = THREE.MathUtils.clamp(scale, 0, 144);
    },
    getTimeOfDay(): number {
      return timeOfDay;
    },
    setRain(enabled: boolean): void {
      rainEnabled = enabled;
      rain.visible = enabled;
      if (enabled) {
        fog.color.set(0x8795a2);
        if (mode === "street") fog.far = 72;
      } else {
        applyTimeOfDay();
      }
      applyMode();
    },
    getCameraYaw(): number {
      return yaw;
    },
    getCameraPitch(): number {
      return streetCameraPitch;
    },
    cycleCameraPreset(): StreetCameraPreset {
      const order: StreetCameraPreset[] = ["medium", "close", "far", "fpp"];
      const next = order[(order.indexOf(cameraPreset) + 1) % order.length]!;
      api.setCameraPreset?.(next);
      return next;
    },
    getCameraPreset(): StreetCameraPreset {
      return cameraPreset;
    },
    setCameraPreset(preset: StreetCameraPreset): void {
      cameraPreset = preset;
      if (preset === "close") streetCameraDistance = 2.45;
      else if (preset === "medium") streetCameraDistance = STREET_CAM_DIST;
      else if (preset === "far") streetCameraDistance = 5.6;
    },
    captureFrame(): string {
      if (consoleUltraMode && bloomStrength > 0) ensureComposer().render();
      else renderer.render(scene, camera);
      return renderer.domElement.toDataURL("image/png");
    },
    captureNextFrame(callback): void {
      nextPhoto = callback;
    },
    setFrameGrabber(grab): void {
      frameGrabber = grab;
    },
    setPhotoLook(mode): void {
      if (mode === photoLook) return;
      nextPhoto = null;
      if (mode && !photoLook) pitchBeforePhoto = streetCameraPitch;
      if (!mode && photoLook) streetCameraPitch = pitchBeforePhoto;
      photoLook = mode;
      if (mode === "scene") {
        scenicFov = 42;
        streetCameraPitch = -0.08;
      }
      if (mode === "selfie") {
        selfieDistance = 1.65;
        streetCameraPitch = 0;
      }
    },
    addCameraShake(trauma: number, pitchKick = 0): void {
      cameraShakeTrauma = Math.min(1, cameraShakeTrauma + Math.max(0, trauma));
      if (pitchKick) {
        // Spring-recovered transient recoil kick (clamped & auto-returns to 0 — NEVER climbs permanently!)
        cameraRecoilPitch = Math.min(0.065, cameraRecoilPitch + Math.max(0, pitchKick) * 0.6);
      }
    },
    setAimZoom(active: boolean, scopeZoom: boolean | "sniper8x" = false): void {
      aimZoomActive = active;
      aimScopeZoom = active ? scopeZoom : false;
    },
    setFppEyeHeight(eyeHeightM: number): void {
      targetFppEyeHeight = THREE.MathUtils.clamp(eyeHeightM, 0.26, 1.85);
    },
    setTunnelRenderer(hook,openings) { tunnelRenderer = hook; streetOpenings = openings; },
    setBeforeRenderCameraHook(hook): void {
      beforeRenderCameraHook = hook;
    },
    setRideCamera(pose): void {
      if (pose && !rideCamera && !passengerCamera && mode === "street") camera.position.copy(pose.view);
      if (!pose && rideCamera) snapStreetCamera = true;
      rideCamera = pose;
    },
    setPassengerCamera(pose): void {
      if (pose && (!passengerCamera || pose.interior !== passengerCamera.interior)) camera.position.copy(pose.view);
      passengerCamera = pose;
    },
    setYaw(y: number, snap = false): void {
      yaw = y;
      if (snap) snapStreetCamera = true;
    },
    getYaw(): number {
      return yaw;
    },
    nudgeYawToward(targetYaw: number, dt: number, rate = 1.65): void {
      if (mode !== "street" || photoLook || passengerCamera || aimZoomActive) return;
      if (pointers.size > 0 || performance.now() - lastManualOrbitAt < 1400) return;
      let d = targetYaw - yaw;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      // Don't whip camera around when walking straight toward the lens (e.g. pressing S to look at face)
      if (Math.abs(d) > Math.PI * 0.82) return;
      yaw += d * Math.min(1, dt * rate);
    },
    setBuildingCameraCast(query): void {
      buildingCameraCast = query;
    },
    setUnderwater(active): void {
      const enabled = active && mode === "street";
      if (underwater === enabled) return;
      underwater = enabled;
      underwaterFill.visible = enabled;
      underwaterKey.visible = enabled;
      hemi.visible = !enabled;
      cityFill.visible = !enabled;
      sun.visible = !enabled;
      scene.fog = enabled ? underwaterFog : mode === "map" && mapTilt < 0.2 ? null : aerialFog;
      scene.background = enabled ? underwaterColor : aboveWaterBackground;
      sky.visible = !enabled;
      sunDisc.visible = !enabled;
      moonDisc.visible = !enabled;
      stars.visible = !enabled;
      cloudRingGroup.visible = !enabled;
      ground.visible = !enabled;
      if (terrainMesh) terrainMesh.visible = !enabled;
      if (streetRelief) streetRelief.mesh.visible = !enabled;
    },
    setUnderwaterDepth(depthM: number): void {
      if (!underwater) return;
      const t = THREE.MathUtils.clamp((depthM - 4) / 22, 0, 1);
      // Smoothly transition from sunlit turquoise shallow reef -> deep cobalt shelf -> abyssal midnight blue hole
      const r = THREE.MathUtils.lerp(0.06, 0.012, t);
      const g = THREE.MathUtils.lerp(0.43, 0.08, t);
      const b = THREE.MathUtils.lerp(0.52, 0.16, t);
      underwaterColor.setRGB(r, g, b);
      underwaterFog.color.setRGB(r, g, b);
      underwaterFog.density = THREE.MathUtils.lerp(0.022, 0.055, t);
      underwaterKey.intensity = THREE.MathUtils.lerp(1.45, 0.45, t);
      underwaterFill.intensity = THREE.MathUtils.lerp(0.85, 0.32, t);
    },
    setCameraGroundHeightAt(sample): void {
      cameraGroundHeightAt = sample;
    },
    setTerrainColliderSink(sink): void {
      terrainColliderSink = sink;
    },
    updateStreetGround(focus, snapshot): void {
      if (mode !== "street") return;
      terrainMesh?.updateHorizon(focus.x, focus.z);
      streetRelief?.rebuild(focus.x, focus.z, snapshot, terrainMesh?.sampleRevision);
    },
    updateVisualGround(focus): void {
      if (mode === "street") terrainMesh?.updateHorizon(focus.x, focus.z);
    },
    groundGeometryId: () => streetRelief?.mesh.geometry.id ?? -1,
    groundHeightAt(x, z): number {
      return streetRelief?.heightAt(x, z) ?? 0;
    },
    attachChunkStreamer(s: ChunkStreamer | null): void {
      streamer = s;
    },
    recentAssetWork: () => assetWork,
    recentGpuWork: () => gpuWork,
    renderPhases: () => renderPhases,
    stats(includeGpuBreakdown = false): PerfStats {
      const sorted = [...frameMs].sort((a, b) => a - b);
      const p95 = sorted.length > 0 ? sorted[Math.floor(sorted.length * 0.95)] ?? 0 : 0;
      // Trimmed mean (drop top 5% single-frame OS/GC outliers) keeps idle FPS readout rock-steady!
      const trimEnd = Math.max(1, Math.floor(sorted.length * 0.95));
      let sum = 0;
      for (let i = 0; i < trimEnd; i++) sum += sorted[i]!;
      const mean = sorted.length > 0 ? sum / trimEnd : 0;
      const fps = mean > 0 ? 1000 / mean : 0;
      const heapMB =
        typeof performance !== "undefined" &&
        (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory
          ? (performance as unknown as { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize / 1048576
          : null;
      const s = streamer?.stats();
      const l = streamer?.ledgerStats();
      // Skip the 9,500-mesh recursive scene walk during normal 2Hz street FPS polling
      // (only walk when explicitly requested for F3 diagnostics — eliminates idle stutter!)
      // The F3 diagnostic breakdown walks every visible scene object and sorts
      // the results. Keep its report fresh, but never make that diagnostic walk
      // a 4 Hz source of its own frame spikes while the user is inspecting it.
      const now = performance.now();
      if (includeGpuBreakdown && now - lastGpuBreakdownAt >= 2_000) {
        const rootRows: { name: string; dc: number; tris: number; shadows: number }[] = [];
        for (let i = 0; i < scene.children.length; i++) {
          const root = scene.children[i]!;
          if (!root.visible) continue;
          let dc = 0;
          let tris = 0;
          let shadows = 0;
          const walk = (o: THREE.Object3D) => {
            if (!o.visible) return;
            const m = o as THREE.Mesh;
            if (m.isMesh && m.geometry) {
              const g = m.geometry;
              const rawTris = g.index ? g.index.count / 3 : (g.attributes.position ? g.attributes.position.count / 3 : 0);
              const inst = (o as THREE.InstancedMesh).isInstancedMesh ? (o as THREE.InstancedMesh).count : 1;
              if (inst > 0 && rawTris > 0) {
                const groups = Array.isArray(m.material) && g.groups.length > 0 ? g.groups.length : 1;
                dc += groups;
                tris += rawTris * inst;
                if (m.castShadow) shadows += groups;
              }
            }
            for (let j = 0; j < o.children.length; j++) walk(o.children[j]!);
          };
          walk(root);
          if (dc > 0 || tris > 0) {
            rootRows.push({ name: root.name || `${root.type}#${i}`, dc, tris, shadows });
          }
        }
        const byDc = [...rootRows].sort((a, b) => b.dc - a.dc).slice(0, 5)
          .map((r) => `${r.name}(${r.dc}dc/${(r.tris / 1000).toFixed(0)}k${r.shadows ? `/sh${r.shadows}` : ""})`).join(" | ");
        const byTri = [...rootRows].sort((a, b) => b.tris - a.tris).slice(0, 5)
          .map((r) => `${r.name}(${(r.tris / 1000).toFixed(0)}k/${r.dc}dc)`).join(" | ");
        cachedTopGpuSummary = `topDC: ${byDc}\ntopTri: ${byTri}`;
        lastGpuBreakdownAt = now;
      }
      const usingBloom = Boolean(composer && bloomPass && consoleUltraMode && bloomStrength > 0);
      return {
        fps,
        observedFps: frameMs.length ? 1000 * frameMs.length / frameMs.reduce((total, ms) => total + ms, 0) : 0,
        frameMsP95: p95,
        drawCalls: usingBloom && lastBloomSceneCalls > 0 ? lastBloomSceneCalls : renderer.info.render.calls,
        renderWidth: renderer.domElement.width,
        renderHeight: renderer.domElement.height,
        triangles: usingBloom && lastBloomSceneTris > 0 ? lastBloomSceneTris : renderer.info.render.triangles,
        heapMB,
        geometryMB: l?.geometryMB ?? 0,
        unreferencedMB: l?.unreferencedMB ?? 0,
        chunksLoaded: s?.loaded ?? 0,
        chunksSimple: s?.simple ?? 0,
        renderMs,
        warmupMs,
        warmupKind: lastWarmupKind,
        warmupTextures,
        warmupMaterials,
        warmupFailures,
        sceneSyncMs,
        cameraRayMs,
        cameraUpdateMs,
        topGpuSummary: includeGpuBreakdown ? cachedTopGpuSummary : undefined,
      };
    },
    dispose(): void {
      disposed = true;
      warmupQueue.length = 0;
      if (gl instanceof WebGL2RenderingContext) for (const { query } of gpuQueries) gl.deleteQuery(query);
      if (warmupIdleHandle) {
        if ("cancelIdleCallback" in window) {
          (window as Window & { cancelIdleCallback: (id: number) => void }).cancelIdleCallback(warmupIdleHandle);
        } else (window as Window).clearTimeout(warmupIdleHandle);
        warmupIdleHandle = 0;
      }
      warmMorphTarget.dispose();
      warmupGeometry.dispose();
      warmupMaterial.dispose();
      resizeObserver.disconnect();
      window.removeEventListener("resize", onResize);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("wheel", onWheel);
      renderer.domElement.removeEventListener("lostpointercapture", onPointerUp);
      renderer.domElement.removeEventListener("pointercancel", onPointerUp);
      skyGeo.dispose();
      (sky.material as THREE.Material).dispose();
      (sunDisc.geometry as THREE.BufferGeometry).dispose();
      (sunDisc.material as THREE.Material).dispose();
      (sunCorona.geometry as THREE.BufferGeometry).dispose();
      (sunCorona.material as THREE.Material).dispose();
      sunHaloTex?.dispose();
      cloudPlaneGeo.dispose();
      cloudMat.dispose();
      cloudTex?.dispose();
      (moonDisc.geometry as THREE.BufferGeometry).dispose();
      (moonDisc.material as THREE.Material).dispose();
      (moonHalo.geometry as THREE.BufferGeometry).dispose();
      (moonHalo.material as THREE.Material).dispose();
      starGeo.dispose();
      starMat.dispose();
      (ground.geometry as THREE.BufferGeometry).dispose();
      (ground.material as THREE.Material).dispose();
      streetRelief?.dispose();
      if (terrainMesh) {
        scene.remove(terrainMesh);
        terrainMesh.disposeCoast();
        terrainMesh.traverse((object) => {
          const terrainObject = object as THREE.Mesh;
          if (!terrainObject.isMesh) return;
          terrainObject.geometry.dispose();
          (Array.isArray(terrainObject.material) ? terrainObject.material : [terrainObject.material]).forEach((material) => material.dispose());
        });
        terrainMesh = null;
      }
      rainGeometry.dispose();
      (rain.material as THREE.Material).dispose();
      moonHaloTex?.dispose();
      for (const pass of composer?.passes ?? []) pass.dispose();
      composer?.dispose();
      renderer.dispose();
      groundTexture?.dispose();
      renderer.domElement.remove();
    },
  };
  return api;
}

type TunnelRenderer = (renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera) => boolean;
