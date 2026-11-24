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
//   * Sun shadows ONLY in street mode, in a ~60 m box following the focus.
//     Map mode turns the shadow caster off (a 500 m shadow map would be a
//     blurry waste).
//   * pixelRatio is capped at 1.25 on desktop and 1 on narrow/mobile
//     screens; render cost grows roughly with the square of this value.
//   * Ground: one base plane under the near (24 m) tile and the Shenzhen-wide
//     SRTM mesh. The plane stays at the street datum so the rest of the city
//     is not left over a pit.
import * as THREE from "three";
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
import { applyDetailMaps, detailMapsFromCanvas } from "./pbrMaps";

/** Street fog (m): near / far — the 10g numbers, already meters. */
export const STREET_FOG_NEAR = 62;
export const STREET_FOG_FAR = 88;
// Street mode only streams detailed geometry around the player and fades the
// rest of the world by 88 m. A 48 km far plane still submits every visible
// region backdrop mesh to Three.js, even though fog makes it indistinguishable.
// Keep a 1 km horizon for silhouettes while culling the rest; bird's-eye mode
// sets its own much larger far plane below.
const STREET_CAMERA_FAR = 1_000;
/** Map fog (m): the whole city outline stays clear. Street fog is unchanged. */
export const MAP_FOG_NEAR = 220_000;
export const MAP_FOG_FAR = 600_000;
/** Third-person street camera: distance behind the focus, eye height, height floor. */
export const STREET_CAM_DIST = 6.2;
export const STREET_CAM_HEIGHT = 3.0;
export const STREET_CAM_HEIGHT_FLOOR = 1.6;
/** Sun shadow box half-extent (m): a ~60 m box following the focus. */
export const SHADOW_HALF_EXTENT = 30;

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

export interface World2Scene {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  update(dt: number, focus: { x: number; y?: number; z: number }, frameIntervalMs?: number, indoors?: boolean, moving?: boolean): void;
  /** Upload one mesh material to a tiny offscreen target per frame, then expose the model. */
  warmObject(object: THREE.Object3D, onReady: () => void, priority?: boolean): void;
  /** Upload a large layer's textures in small batches before making it visible. */
  warmTextures(object: THREE.Object3D, onReady: () => void): void;
  setMode(mode: "street" | "map"): void;
  setMapZoom(zoom: number): void;
  getMapZoom(): number;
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
  setPassengerCamera(pose: { view: THREE.Vector3; target: THREE.Vector3 } | null): void;
  setYaw(yaw: number, snap?: boolean): void;
  /** Rapier broadphase query for the third-person camera spring arm. */
  setBuildingRaycast(query: ((origin: THREE.Vector3, direction: THREE.Vector3, maxDistance: number) => number | null) | null): void;
  /** Install the matching Rapier surface when the asynchronous near DEM arrives. */
  setTerrainColliderSink(sink: ((positions: Float32Array, indices: Uint32Array) => void) | null): void;
  updateStreetGround(focus: { x: number; z: number }, city: SliceCity): void;
  groundHeightAt(x: number, z: number): number;
  /** Feed chunk numbers into stats() (harness-owned streamer). */
  attachChunkStreamer(streamer: ChunkStreamer | null): void;
  stats(): PerfStats;
  dispose(): void;
}

export function createWorld2Scene(container: HTMLElement, city: SliceCity, coastData?: Promise<CoastData | null>): World2Scene {
  const compactViewport = window.innerWidth < 900;
  const renderer = new THREE.WebGLRenderer({
    // MSAA is cheap on tile-based phone GPUs; adaptive resolution below keeps the frame rate up.
    antialias: true,
    powerPreference: "high-performance",
    logarithmicDepthBuffer: true,
  });
  // The game is commonly played in a tall mobile viewport. A retina 2x
  // buffer multiplies fragment work by four, so use a lighter render scale.
  // Render at native CSS pixels on narrow screens. The old 0.82 scale was
  // enlarged by the browser and made character faces, fabric and facade
  // edges visibly soft; native resolution is still capped below device DPR.
  // Adaptive resolution: start at a crisp scale and step it down only when
  // frames actually run long (see update()); steps back up when there is headroom.
  const deviceRatio = window.devicePixelRatio || 1;
  const PR_LADDER = [0.52, 0.62, 0.75, 0.88, 1, 1.125, 1.25, 1.5].filter((r) => r <= Math.max(1, Math.min(deviceRatio, compactViewport ? 1.75 : 2)));
  const maxRenderPixels = compactViewport ? 1_050_000 : 2_650_000;
  let prIndex = PR_LADDER.indexOf(1);
  while (prIndex > 0 && container.clientWidth * container.clientHeight * PR_LADDER[prIndex]! ** 2 > maxRenderPixels) prIndex--;
  let prCheckFrames = 0;
  let prCooldown = 0;
  let lastShadowAt = -Infinity;
  let warmupFrames = 0;
  renderer.setPixelRatio(PR_LADDER[prIndex]!);
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Khronos PBR Neutral keeps hues and saturation (ACES washes bright colours toward grey).
  renderer.toneMapping = THREE.NeutralToneMapping;
  // Neutral tone mapping keeps saturated signs and paint clean; a small
  // exposure lift preserves facade and road detail on laptop/mobile panels.
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  traceInvalidGeometryBounds(scene);
  const camera = new THREE.PerspectiveCamera(
    62,
    container.clientWidth / Math.max(1, container.clientHeight),
    0.1,
    STREET_CAMERA_FAR,
  );

  // ---- sky: gradient dome + sun disc ----
  const skyRadius = 7000;
  const skyGeo = new THREE.SphereGeometry(skyRadius, 24, 12);
  const skyPos = skyGeo.attributes.position as THREE.BufferAttribute;
  const skyCol = new Float32Array(skyPos.count * 3);
  const top = new THREE.Color(0x2a7bd4);
  const horizon = new THREE.Color(0xb6d5ee);
  for (let i = 0; i < skyPos.count; i++) {
    const t = Math.max(0, Math.min(1, skyPos.getY(i) / skyRadius));
    const c = horizon.clone().lerp(top, t);
    skyCol[i * 3] = c.r;
    skyCol[i * 3 + 1] = c.g;
    skyCol[i * 3 + 2] = c.b;
  }
  skyGeo.setAttribute("color", new THREE.BufferAttribute(skyCol, 3));
  const sky = new THREE.Mesh(
    skyGeo,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false, depthTest: false }),
  );
  sky.renderOrder = -1;
  scene.add(sky);
  const sunDir = new THREE.Vector3(0.5, 1, 0.35).normalize();
  const sunDisc = new THREE.Mesh(
    new THREE.CircleGeometry(40, 24),
    new THREE.MeshBasicMaterial({ color: 0xfff2c0, fog: false }),
  );
  sunDisc.position.copy(sunDir).multiplyScalar(1400);
  sunDisc.lookAt(0, 0, 0);
  scene.add(sunDisc);
  scene.background = new THREE.Color(0xb6d5ee);

  // ---- image-based lighting: a pre-filtered sky so glass, paint and wet
  // roads reflect a blue sky and the shaded sides get soft coloured light.
  // Built once (a few ms); scene.environmentIntensity follows the time of day.
  {
    const envScene = new THREE.Scene();
    const envGeo = new THREE.SphereGeometry(100, 32, 16);
    const envPos = envGeo.attributes.position as THREE.BufferAttribute;
    const envCol = new Float32Array(envPos.count * 3);
    const zenith = new THREE.Color(0x3a86d8), haze = new THREE.Color(0xd8e8f4), groundTone = new THREE.Color(0x6d6558);
    for (let i = 0; i < envPos.count; i++) {
      const h = envPos.getY(i) / 100;
      const c = h >= 0 ? haze.clone().lerp(zenith, Math.pow(h, 0.6)) : haze.clone().lerp(groundTone, Math.min(1, -h * 4));
      envCol[i * 3] = c.r; envCol[i * 3 + 1] = c.g; envCol[i * 3 + 2] = c.b;
    }
    envGeo.setAttribute("color", new THREE.BufferAttribute(envCol, 3));
    envScene.add(new THREE.Mesh(envGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const envSun = new THREE.Mesh(new THREE.SphereGeometry(6, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.95, 0.85).multiplyScalar(14) }));
    envSun.position.set(50, 70, 35);
    envScene.add(envSun);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(envScene, 0.02).texture;
    pmrem.dispose();
    envGeo.dispose();
  }

  // ---- fog + lights ----
  // The fog colour is the horizon haze, so distance turns light blue (aerial
  // perspective) instead of the old grey murk.
  const fog = new THREE.Fog(0xb6d5ee, STREET_FOG_NEAR, STREET_FOG_FAR);
  // Keep the fog instance for legacy time-of-day tuning, but do not attach it
  // to the scene: the player explicitly wants an unobscured city view.
  scene.fog = null;
  // Keep the ground and the unlit side of the player readable at night.
  // The previous 0.18 night fill made the street nearly black on mobile.
  const hemi = new THREE.HemisphereLight(0xf4f4ef, 0xb6aea0, 0.45);
  scene.add(hemi);
  // A low, broad fill keeps faces, dark clothes and shopfronts readable in
  // the night cycle without flattening the directional key light. A neutral
  // warm-grey fill avoids tinting all unlit concrete and facades blue.
  const cityFill = new THREE.AmbientLight(0xd8d3c8, 0.12);
  scene.add(cityFill);
  const sun = new THREE.DirectionalLight(0xfff0d8, 3.0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(compactViewport ? 1024 : 2048, compactViewport ? 1024 : 2048);
  sun.shadow.camera.left = -SHADOW_HALF_EXTENT;
  sun.shadow.camera.right = SHADOW_HALF_EXTENT;
  sun.shadow.camera.top = SHADOW_HALF_EXTENT;
  sun.shadow.camera.bottom = -SHADOW_HALF_EXTENT;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 300;
  // A small positive depth bias prevents shadow acne on mapped facade planes;
  // the old negative bias produced visible black stippling during movement.
  sun.shadow.bias = 0.00012;
  sun.shadow.normalBias = 0.045;
  sun.shadow.radius = 3;
  scene.add(sun);
  scene.add(sun.target);

  // One plane under the whole city. The playable streets are still the Nanshan tile.
  const groundW = Math.max(CITY_GROUND_M, REGION_GROUND_M);
  const groundD = groundW;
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
  // A scanned-looking concrete albedo breaks up the enormous fallback city
  // plane. It is tiled at 24 m and used only where mapped roads/landcover do
  // not provide a more specific surface.
  const groundTexture = new THREE.TextureLoader().load("/textures/urban-concrete-tile.jpg");
  groundTexture.colorSpace = THREE.SRGBColorSpace;
  groundTexture.wrapS = THREE.RepeatWrapping;
  groundTexture.wrapT = THREE.RepeatWrapping;
  groundTexture.repeat.set(Math.max(1, groundW / 24), Math.max(1, groundD / 24));
  // Concrete is viewed at a shallow angle in third-person mode; a modest
  // anisotropy bump keeps aggregate and slab seams legible into the distance.
  groundTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const groundMaterial = new THREE.MeshStandardMaterial({
    // Concrete should remain a neutral warm grey under the strongly blue
    // Shenzhen sky environment. The previous near-white albedo picked up too
    // much skylight and made every open lot read as blue slate.
    color: 0xf0e8db,
    map: groundTexture,
    roughness: 0.96,
    metalness: 0,
    // A restrained self-lit lift keeps concrete readable in deep building
    // shadows after sunset, without flattening architectural lighting.
    emissive: new THREE.Color(0x655f55),
    emissiveIntensity: 0.33,
  });
  {
    // relief + roughness variation from the painted ground (cracks, aggregate, patches)
    const d = detailMapsFromCanvas(groundTextureCanvas, { strength: 3, grain: 0.05, baseRoughness: 0.92, aoDepth: 0.4, seed: 0x9e01 });
    for (const t of [d.normal, d.roughMetal, d.ao]) { t.repeat.copy(groundTexture.repeat); t.anisotropy = groundTexture.anisotropy; }
    applyDetailMaps(groundMaterial, d, 0.8, 0.34);
  }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(groundW, groundD), groundMaterial);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(groundCx, 0, groundCz);
  ground.receiveShadow = true;
  scene.add(ground);
  // Leave the ground at the street datum until DEM data arrives, preserving
  // a correct visual fallback if the browser cannot decode/fetch the raster.
  // The terrain mesh then owns the visible surface and the plane drops below it.
  let terrainMesh: SrtmTerrain | null = null;
  let terrainColliderSink: ((positions: Float32Array, indices: Uint32Array) => void) | null = null;
  let streetRelief: ReturnType<typeof createStreetRelief> | null = null;
  let lastBuildingRayAt = -Infinity;
  let lastBuildingRayOrigin = new THREE.Vector3(Infinity, Infinity, Infinity);
  let lastBuildingRayDirection = new THREE.Vector3();
  let cachedBuildingHit: number | null = null;
  void buildSrtmTerrain(city, coastData).then((mesh) => {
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
      streetRelief = createStreetRelief(mesh.elevationAt, (positions, indices) => terrainColliderSink?.(positions, indices), mesh.surveyHeight);
      scene.add(mesh);
      scene.add(streetRelief.mesh);
      applyMode();
      // Keep the concrete fallback albedo neutral when DEM terrain arrives.
      // A former deep-blue override tinted the entire playable ground plane,
      // making plazas and streets look blue-black even in daylight.
    }
  }).catch((error: unknown) => console.warn("[world2] SRTM terrain unavailable:", error));

  const rainPositions = new Float32Array(900 * 3);
  for (let i = 0; i < 900; i++) {
    rainPositions[i * 3] = (Math.random() - 0.5) * 42;
    rainPositions[i * 3 + 1] = Math.random() * 24;
    rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 42;
  }
  const rainGeometry = new THREE.BufferGeometry();
  rainGeometry.setAttribute("position", new THREE.BufferAttribute(rainPositions, 3));
  const rain = new THREE.Points(rainGeometry, new THREE.PointsMaterial({ color: 0xb9d8f2, size: 0.075, transparent: true, opacity: 0.62, depthWrite: false }));
  rain.visible = false;
  scene.add(rain);
  // A dark sheet follows the player while it rains. It sits just above the
  // asphalt so the street reads as wet without a reflection pass.
  const wet = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 34),
    new THREE.MeshBasicMaterial({ color: 0x163246, transparent: true, opacity: 0.38, depthWrite: false }),
  );
  wet.rotation.x = -Math.PI / 2;
  wet.position.y = 0.06;
  wet.visible = false;
  wet.renderOrder = 2;
  const wetSheen = new THREE.Mesh(
    new THREE.CircleGeometry(6.5, 20),
    new THREE.MeshBasicMaterial({ color: 0xb7d4e4, transparent: true, opacity: 0.16, depthWrite: false }),
  );
  wetSheen.rotation.x = -Math.PI / 2;
  wetSheen.position.y = 0.01;
  wet.add(wetSheen);
  scene.add(wet);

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
  let yaw = Math.PI; // camera starts south of the player, looking north (World2App stub convention)
  // Third-person look pitch; default preserves the current shoulder camera.
  let streetCameraPitch = 0.24;
  // PUBG/GTA-style shoulder camera: scroll or two-finger pinch changes the
  // follow distance, while the existing drag gesture continues to orbit.
  let streetCameraDistance = STREET_CAM_DIST;
  let streamer: ChunkStreamer | null = null;
  let passengerCamera: { view: THREE.Vector3; target: THREE.Vector3 } | null = null;
  let disposed = false;
  const frameMs: number[] = []; // ring buffer of recent frame times (ms)
  let renderMs = 0;
  let warmupMs = 0;
  let warmupTextures = 0;
  let warmupMaterials = 0;
  let warmupFailures = 0;
  let sceneSyncMs = 0;
  let cameraRayMs = 0;
  let cameraUpdateMs = 0;
  const warmupScene = new THREE.Scene();
  const warmupGeometry = new THREE.BoxGeometry(0.6, 0.6, 0.6);
  const warmupMaterial = new THREE.MeshBasicMaterial();
  const warmupMesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(warmupGeometry, warmupMaterial);
  warmupMesh.receiveShadow = true;
  warmupScene.add(warmupMesh);
  const warmupCamera = new THREE.PerspectiveCamera(50, 1, 0.1, 10);
  warmupCamera.position.z = 2.2;
  warmupCamera.lookAt(0, 0, 0);
  const warmedMaterials = new WeakMap<THREE.Material, Set<string>>();
  const initializedTextures = new WeakSet<THREE.Texture>();
  const supportsBackgroundCompile = Boolean(renderer.getContext().getExtension("KHR_parallel_shader_compile"));
  const shaderChecks = new Set<{ isReady(): boolean }>();
  type WarmupJob =
    | { kind: "texture"; texture: THREE.Texture }
    | { kind: "batch"; textureBatch: THREE.Texture[]; textureIndex: number; ready: () => void }
    | { kind: "mesh"; material: THREE.Material; geometry: THREE.BufferGeometry; castShadow: boolean; receiveShadow: boolean }
    | { kind: "ready"; ready: () => void };
  const warmupQueue: WarmupJob[] = [];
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
  const cameraRayDirection = new THREE.Vector3();
  let buildingRaycast: ((origin: THREE.Vector3, direction: THREE.Vector3, maxDistance: number) => number | null) | null = null;

  const applyMode = () => {
    if (mode === "street") {
      fog.near = STREET_FOG_NEAR;
      fog.far = rainEnabled ? 72 : STREET_FOG_FAR;
      camera.near = 0.1;
      camera.far = STREET_CAMERA_FAR;
      sun.castShadow = true;
    } else {
      fog.near = MAP_FOG_NEAR;
      fog.far = MAP_FOG_FAR;
      camera.near = 1;
      camera.far = 500_000;
      sun.castShadow = false;
    }
    camera.updateProjectionMatrix();
    wet.visible = rainEnabled && mode === "street";
    terrainMesh?.setOverview(mode === "map");
    streetRelief?.mesh.traverse((object) => object.layers.set(mode === "map" ? 1 : 0));
    // City roads/buildings are authored at street datum (y=0). Match the
    // fallback slab exactly in street mode; lower it only when the DEM is on.
    ground.position.y = mode === "map" && terrainMesh ? -0.8 : 0;
  };
  const applyTimeOfDay = () => {
    const daylight = THREE.MathUtils.smoothstep(Math.sin(((timeOfDay - 6) / 12) * Math.PI), -0.18, 0.5);
    const night = 1 - daylight;
    renderer.toneMappingExposure = 1.12 + night * 0.20;
    // Lift the night palette from near-black navy into a readable blue hour.
    // The darker swatch crushed skin, concrete and water on phone displays.
    const skyColor = new THREE.Color(0x30465e).lerp(new THREE.Color(0xb6d5ee), daylight);
    scene.background = skyColor;
    fog.color.copy(rainEnabled ? new THREE.Color(0x8795a2) : skyColor);
    // the dome itself darkens toward night (its vertex colours are the daytime gradient)
    (sky.material as THREE.MeshBasicMaterial).color.setRGB(0.28 + daylight * 0.72, 0.34 + daylight * 0.66, 0.44 + daylight * 0.56);
    // Strong warm key + modest cool fill = real light and shade. Night keeps
    // enough fill (plus the lit windows) to stay readable on a phone.
    // Raise shadow-side fill at night so concrete does not collapse into a
    // nearly black blue sheet on phone displays.
    hemi.intensity = 0.99 + daylight * 0.07;
    cityFill.intensity = 0.39 + night * 0.46;
    sun.intensity = 0.2 + daylight * 2.8;
    // low sun (morning / evening) turns golden
    sun.color.set(0xffc2a0).lerp(new THREE.Color(0xfff5e7), THREE.MathUtils.smoothstep(daylight, 0.25, 0.75));
    scene.environmentIntensity = (rainEnabled ? 0.48 : 0.42) + daylight * 0.58;
    sunDisc.visible = daylight > 0.08;
    scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) {
        if (!material) continue;
        const standard = material as THREE.MeshStandardMaterial;
        if (standard.isMeshStandardMaterial && standard.emissiveMap) {
          // Keep sparse occupied windows warm without washing entire facades
          // in saturated yellow at night.
          // Window tiles repeat on every floor; keep the glow subtle enough
          // that repeated warm pixels read as occupied rooms, not yellow bars.
          standard.emissiveIntensity = night * 0.12;
        }
      }
    });
  };
  applyMode();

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
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (mode === "map") {
      const g = pointerGeometry();
      if (pointers.size >= 2) {
        if (lastMapDistance > 0 && g.distance > 0) mapZoom = THREE.MathUtils.clamp(mapZoom * g.distance / lastMapDistance, 0.001, 4);
        mapAzimuth += g.angle - lastAngle;
        mapTilt = THREE.MathUtils.clamp(mapTilt + (g.y - lastMapCenter.y) * 0.0025, 0.015, 0.9);
        lastAngle = g.angle; lastMapDistance = g.distance; lastMapCenter = { x: g.x, y: g.y };
      } else {
        mapAzimuth -= (e.clientX - dragLast.x) * 0.006;
        mapTilt = THREE.MathUtils.clamp(mapTilt + (e.clientY - dragLast.y) * 0.003, 0.015, 0.9);
        dragLast = { x: e.clientX, y: e.clientY };
      }
    } else if (pointers.size >= 2) {
      const g = pointerGeometry();
      if (lastStreetPinchDistance > 0 && g.distance > 0) {
        streetCameraDistance = THREE.MathUtils.clamp(streetCameraDistance * lastStreetPinchDistance / g.distance, 2.4, 16);
      }
      lastStreetPinchDistance = g.distance;
      lastMapCenter = { x: g.x, y: g.y };
    } else {
      yaw -= (e.clientX - dragLast.x) * 0.005;
      streetCameraPitch = THREE.MathUtils.clamp(
        streetCameraPitch + (e.clientY - dragLast.y) * 0.003,
        -0.08,
        0.72,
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
    else api.setStreetCameraDistance(streetCameraDistance * Math.exp(e.deltaY * units * 0.0012));
  };
  renderer.domElement.addEventListener("wheel", onWheel, { passive: false });
  renderer.domElement.addEventListener("lostpointercapture", onPointerUp);

  const onResize = () => {
    camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
  };
  const resizeObserver = new ResizeObserver(onResize);
  resizeObserver.observe(container);
  window.addEventListener("resize", onResize);

  const api: World2Scene = {
    renderer,
    scene,
    camera,
    update(dt: number, focus: { x: number; y?: number; z: number }, frameIntervalMs = dt * 1000, indoors = false, moving = false): void {
      if (disposed) return;
      const clampedDt = Math.min(0.1, Math.max(0.001, dt));
      const updateStart = performance.now();
      cameraRayMs = 0;
      const syncStart = performance.now();
      // Simulation deltas are capped for stability; diagnostics must retain
      // the actual frame interval, including stalls longer than 50 ms.
      frameMs.push(Math.max(0.001, frameIntervalMs));
      if (frameMs.length > 120) frameMs.shift();
      // adaptive resolution: every ~1.5 s look at the recent frame time and
      // step the render scale down when frames run long, up when there is headroom
      if (prCooldown > 0) prCooldown--;
      if (++prCheckFrames >= 24 && frameMs.length >= 24 && prCooldown === 0) {
        prCheckFrames = 0;
        const recent = frameMs.slice(-36).sort((a, b) => a - b);
        const p75 = recent[Math.floor(recent.length * 0.75)]!;
        const larger = PR_LADDER[prIndex + 1] ?? 0;
        const canIncrease = larger > 0 && container.clientWidth * container.clientHeight * larger ** 2 < maxRenderPixels;
        const next = p75 > 26 ? Math.max(0, prIndex - 2) : p75 > 18.7 ? Math.max(0, prIndex - 1)
          : !moving && p75 < 11.5 && canIncrease ? prIndex + 1 : prIndex;
        if (next !== prIndex && next >= 0 && next < PR_LADDER.length) {
          prCooldown = next < prIndex ? 42 : 160;
          prIndex = next;
          renderer.setPixelRatio(PR_LADDER[prIndex]!);
          renderer.setSize(container.clientWidth, container.clientHeight);
        }
      }
      const fy = focus.y ?? 0;
      autoTimeAccumulator += clampedDt;
      if (autoTimeAccumulator >= 4) {
        timeOfDay = (timeOfDay + autoTimeAccumulator * timeScale / 180) % 24;
        autoTimeAccumulator = 0;
        applyTimeOfDay();
      }
      if (rainEnabled) {
        rain.position.set(focus.x, 0, focus.z);
        wet.position.x = focus.x;
        wet.position.z = focus.z;
        const positions = rainGeometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < positions.count; i++) {
          let y = positions.getY(i) - clampedDt * 18;
          if (y < 0) y = 18 + Math.random() * 6;
          positions.setY(i, y);
        }
        positions.needsUpdate = true;
      }
      sceneSyncMs = performance.now() - syncStart;
      const cameraStart = performance.now();
      const skyCenterX = focus.x;
      const skyCenterZ = focus.z;
      sky.position.set(skyCenterX, 0, skyCenterZ);
      sky.scale.setScalar(mode === "map" ? 40 : 1);
      sunDisc.position.set(skyCenterX, 0, skyCenterZ).addScaledVector(sunDir, mode === "map" ? 200_000 : 6000);
      sunDisc.lookAt(skyCenterX, 0, skyCenterZ);
      if (passengerCamera) {
        camera.position.lerp(passengerCamera.view, 1 - Math.exp(-clampedDt * 12));
        camera.lookAt(passengerCamera.target);
      } else if (mode === "map") {
        const h = mapHeight();
        const horizontal = h * Math.sin(mapTilt);
        camera.position.set(focus.x + Math.sin(mapAzimuth) * horizontal, h * Math.cos(mapTilt), focus.z + Math.cos(mapAzimuth) * horizontal);
        camera.lookAt(focus.x, 0, focus.z);
      } else {
        lookTarget.set(focus.x, fy + (indoors ? 0.2 : 1.5), focus.z);
        const distance = indoors ? Math.min(streetCameraDistance, 4.5) : streetCameraDistance;
        const pitch = indoors ? Math.min(streetCameraPitch, Math.PI / 9) : streetCameraPitch;
        const cameraHorizontal = distance * Math.cos(pitch);
        camTarget.set(
          focus.x + Math.sin(yaw) * cameraHorizontal,
          Math.max(STREET_CAM_HEIGHT_FLOOR, lookTarget.y + Math.sin(pitch) * distance),
          focus.z + Math.cos(yaw) * cameraHorizontal,
        );
        const rayLength = camTarget.distanceTo(lookTarget);
        cameraRayDirection.subVectors(camTarget, lookTarget).normalize();
        const rayNow = performance.now();
        const rayOriginMoved = lastBuildingRayOrigin.distanceToSquared(lookTarget) > 0.09;
        const rayTurned = lastBuildingRayDirection.dot(cameraRayDirection) < 0.9995;
        if (buildingRaycast && (rayOriginMoved || rayTurned || rayNow - lastBuildingRayAt >= 90)) {
          const rayStart = performance.now();
          cachedBuildingHit = buildingRaycast(lookTarget, cameraRayDirection, rayLength);
          cameraRayMs = performance.now() - rayStart;
          lastBuildingRayOrigin.copy(lookTarget);
          lastBuildingRayDirection.copy(cameraRayDirection);
          lastBuildingRayAt = rayNow;
        }
        const hitDistance = cachedBuildingHit;
        const obstruction = hitDistance !== null && Number.isFinite(hitDistance) && hitDistance < rayLength;
        if (obstruction) {
          // Rapier's broadphase query tests mapped building colliders only,
          // skipping the player, traffic and decorative visuals.
          camTarget.copy(lookTarget).addScaledVector(cameraRayDirection, Math.max(0.05, hitDistance - 0.22));
        }
        // Smooth follow when clear. If a wall is between the player and the
        // camera, clamp immediately so interpolation cannot spend frames on
        // the far side of the wall.
        const k = 1 - Math.exp(-clampedDt * 10);
        if (obstruction || snapStreetCamera) camera.position.copy(camTarget);
        else camera.position.lerp(camTarget, k);
        snapStreetCamera = false;
        camera.lookAt(lookTarget);
        // Sun shadow box follows the focus.
        sun.position.set(
          focus.x + sunDir.x * 120,
          fy + sunDir.y * 120,
          focus.z + sunDir.z * 120,
        );
        sun.target.position.set(focus.x, fy, focus.z);
        sun.target.updateMatrixWorld();
      }
      cameraUpdateMs = performance.now() - cameraStart - cameraRayMs;
      warmupMs = 0;
      for (const program of shaderChecks) if (program.isReady()) shaderChecks.delete(program);
      const needsFrameTime = frameIntervalMs >= (moving ? 14 : 20);
      const warmup = !needsFrameTime || ++warmupFrames % 5 === 0 ? warmupQueue.shift() : undefined;
      if (warmup) {
        const warmStart = performance.now();
        if (warmup.kind === "batch") {
          const texture = warmup.textureBatch[warmup.textureIndex++];
          if (texture) uploadTexture(texture);
          if (warmup.textureIndex < warmup.textureBatch.length) warmupQueue.unshift(warmup);
          else warmup.ready();
        }
        else if (warmup.kind === "ready") {
          if (shaderChecks.size) warmupQueue.unshift(warmup);
          else warmup.ready();
        }
        else if (warmup.kind === "texture") {
          uploadTexture(warmup.texture);
        } else {
          warmupMesh.material = warmup.material;
          warmupMesh.geometry = warmup.geometry;
          warmupMesh.castShadow = warmup.castShadow;
          warmupMesh.receiveShadow = warmup.receiveShadow;
          warmupMesh.frustumCulled = false;
          // Submit the actual scene's shader variant without drawing a
          // second shadow pass or waiting for an offscreen draw to finish.
          renderer.compile(warmupScene, warmupCamera, scene);
          if (supportsBackgroundCompile) {
            const { currentProgram } = renderer.properties.get(warmup.material) as { currentProgram?: { isReady(): boolean } };
            if (currentProgram && !currentProgram.isReady()) shaderChecks.add(currentProgram);
          }
          warmupMaterials++;
          warmupMesh.geometry = warmupGeometry;
          warmupMesh.castShadow = false;
          warmupMesh.receiveShadow = true;
          warmupMesh.frustumCulled = true;
        }
        warmupMs = performance.now() - warmStart;
      }
      const programsBefore = renderer.info.programs?.length ?? 0;
      const geometriesBefore = renderer.info.memory.geometries;
      const texturesBefore = renderer.info.memory.textures;
      const renderStart = performance.now();
      // The directional light can reuse the previous map between updates.
      // Long frames get a smaller shadow refresh rate without changing the
      // camera, scene scale, or Rapier timestep.
      if (renderStart - lastShadowAt >= (frameIntervalMs > 20 ? 66 : 33)) {
        lastShadowAt = renderStart;
        renderer.shadowMap.needsUpdate = true;
      }
      renderer.render(scene, camera);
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
    warmObject(object: THREE.Object3D, onReady: () => void, priority = false): void {
      const textures = new Set<THREE.Texture>();
      const jobs: WarmupJob[] = [];
      let meshCount = 0;
      let materialCount = 0;
      object.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
        meshCount++;
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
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
        jobs.push({ kind: "texture", texture });
      }
      object.traverse((child) => {
        const mesh = child as THREE.Mesh;
          if (!mesh.isMesh || !mesh.visible || (mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          const key = `${Object.keys(mesh.geometry.attributes).sort().join(",")}:${mesh.castShadow}:${mesh.receiveShadow}`;
          let warmed = warmedMaterials.get(material);
          if (!warmed) {
            warmed = new Set();
            warmedMaterials.set(material, warmed);
          }
          if (warmed.has(key)) continue;
          warmed.add(key);
          materialCount++;
          jobs.push({ kind: "mesh", material, geometry: mesh.geometry, castShadow: mesh.castShadow, receiveShadow: mesh.receiveShadow });
        }
      });
      if (warmupObjects.length > 0) warmupObjects[warmupObjects.length - 1]!.materials = materialCount;
      jobs.push({ kind: "ready", ready: onReady });
      if (priority) warmupQueue.unshift(...jobs);
      else warmupQueue.push(...jobs);
    },
    warmTextures(object: THREE.Object3D, onReady: () => void): void {
      const textures = new Set<THREE.Texture>();
      object.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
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
      warmupQueue.unshift({ kind: "batch", textureBatch: ordered, textureIndex: 0, ready: onReady });
    },
    getMapZoom: () => mapZoom,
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
      wet.visible = enabled && mode === "street";
      if (enabled) {
        fog.color.set(0x8795a2);
        if (mode === "street") fog.far = 72;
      } else {
        applyTimeOfDay();
        applyMode();
      }
    },
    getCameraYaw(): number {
      return yaw;
    },
    setPassengerCamera(pose): void {
      if (pose && !passengerCamera) camera.position.copy(pose.view);
      passengerCamera = pose;
    },
    setYaw(y: number, snap = false): void {
      yaw = y;
      if (snap) snapStreetCamera = true;
    },
    setBuildingRaycast(query): void {
      buildingRaycast = query;
    },
    setTerrainColliderSink(sink): void {
      terrainColliderSink = sink;
    },
    updateStreetGround(focus, snapshot): void {
      if (mode !== "street") return;
      terrainMesh?.updateHorizon(focus.x, focus.z);
      streetRelief?.rebuild(focus.x, focus.z, snapshot);
    },
    groundHeightAt(x, z): number {
      return streetRelief?.heightAt(x, z) ?? 0;
    },
    attachChunkStreamer(s: ChunkStreamer | null): void {
      streamer = s;
    },
    stats(): PerfStats {
      const sorted = [...frameMs].sort((a, b) => a - b);
      const p95 = sorted.length > 0 ? sorted[Math.floor(sorted.length * 0.95)] ?? 0 : 0;
      const mean = sorted.length > 0 ? sorted.reduce((a, b) => a + b, 0) / sorted.length : 0;
      const fps = mean > 0 ? 1000 / mean : 0;
      const heapMB =
        typeof performance !== "undefined" &&
        (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory
          ? (performance as unknown as { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize / 1048576
          : null;
      const s = streamer?.stats();
      const l = streamer?.ledgerStats();
      return {
        fps,
        frameMsP95: p95,
        drawCalls: renderer.info.render.calls,
        renderWidth: renderer.domElement.width,
        renderHeight: renderer.domElement.height,
        triangles: renderer.info.render.triangles,
        heapMB,
        geometryMB: l?.geometryMB ?? 0,
        unreferencedMB: l?.unreferencedMB ?? 0,
        chunksLoaded: s?.loaded ?? 0,
        chunksSimple: s?.simple ?? 0,
        renderMs,
        warmupMs,
        warmupTextures,
        warmupMaterials,
        warmupFailures,
        sceneSyncMs,
        cameraRayMs,
        cameraUpdateMs,
      };
    },
    dispose(): void {
      disposed = true;
      warmupQueue.length = 0;
      shaderChecks.clear();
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
      wet.geometry.dispose();
      (wet.material as THREE.Material).dispose();
      wetSheen.geometry.dispose();
      (wetSheen.material as THREE.Material).dispose();
      renderer.dispose();
      groundTexture.dispose();
      renderer.domElement.remove();
    },
  };
  return api;
}
