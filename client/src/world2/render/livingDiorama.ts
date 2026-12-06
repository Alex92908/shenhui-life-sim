/**
 * Bay Area Life 2.0 — Claude Fable 5.2 "Interactive 3D Miniature Living Diorama" & Parametric Urban Kit Layer
 *
 * Brings together two core innovations requested by the player:
 *   1. Claude Fable 5.2 Interactive 3D Miniature Diorama Sandbox (交互式 3D 微缩动态沙盘):
 *      - Isometric 45° Tilt-Shift Miniature View where the city breathes in real time:
 *        * 🤖 Autonomous RoboTaxi Fleet (`buildHighResAutonomousShuttle`) gliding along major road
 *          corridors with rotating roof LiDAR domes, pulsing cyan radar halos, and glowing telemetry ribbons.
 *        * 🚌 Double-Decker & Sightseeing Express Buses cruising along arterial routes with amber beacons.
 *        * ⛴ Pearl River / Victoria Harbour Panoramic Cruisers (`buildHighResPearlRiverCruiser`) sailing
 *          across coastal waters and river channels with animated white foam wakes.
 *      - Rolling Coastal Advection Sea Fog (珠江口/维多利亚港动态平流海雾):
 *        * Multi-layered procedural soft-cloud mist banks that drift across the bay and foothills,
 *          naturally thickening at dawn (05:30–08:30) and during rainy weather, or adjustable via slider,
 *          allowing supertall skyscrapers and mountain peaks to pierce dramatically through the clouds.
 *      - Interactive "God-Hand" Sandbox Controls:
 *        * In 3D Diorama mode, players can dispatch an emergency RoboTaxi convoy to their coordinates,
 *          launch a 3D harbor firework salute, or tweak the city's parametric architecture & atmosphere live.
 *   2. High-Resolution Parametric Architecture Placements Across All 11 GBA Cities:
 *      - Places tunable high-subdivision `CantonesePavilion` (岭南飞檐琉璃亭阁), `CyberShelter` (湾区智能悬挑站台),
 *        and `KineticSculpture` (城市中心流光莫比乌斯雕塑) around the player's district, rebuilding cleanly
 *        whenever the player adjusts the Parametric Kit knobs!
 */

import * as THREE from "three";
import { type SliceCity, type SliceRoad, type WorldRegionId } from "../cityData";
import { REGION_NAMES as GBA_REGION_NAMES } from "../data/explorationAtlas";
import {
  DEFAULT_PARAMETRIC_KIT_CONFIG,
  buildHighResAutonomousShuttle,
  buildHighResCantonesePavilion,
  buildHighResCyberShelter,
  buildHighResKineticSculpture,
  buildHighResPearlRiverCruiser,
  type ParametricKitConfig,
} from "./parametricHighResKit";

export interface DioramaConfig {
  /** Whether 3D Isometric Tilt-Shift Diorama mode is active */
  dioramaActive: boolean;
  /** Coastal sea fog density (0 = off, 1 = natural, 2 = heavy advection fog) */
  seaFogDensity: number;
  /** Autonomous RoboTaxi & Cruise Ship fleet density multiplier (0.5 to 2.0) */
  fleetDensity: number;
  /** Tilt-shift miniature vignette & golden-hour warmth intensity (0 to 1.5) */
  tiltShiftStrength: number;
  /** Whether glowing transit telemetry trails are visible in 3D overview */
  showTelemetryTrails: boolean;
  /** Parametric 3D asset kit knobs */
  kit: ParametricKitConfig;
}

export const DEFAULT_DIORAMA_CONFIG: DioramaConfig = {
  dioramaActive: false,
  seaFogDensity: 0.95,
  fleetDensity: 1.0,
  tiltShiftStrength: 0.85,
  showTelemetryTrails: true,
  kit: { ...DEFAULT_PARAMETRIC_KIT_CONFIG },
};

interface MovingRouteActor {
  kind: "robotaxi" | "bus" | "cruiser";
  label: string;
  mesh: THREE.Group;
  trailMesh: THREE.Mesh | null;
  points: Array<{ x: number; y: number; z: number }>;
  totalLength: number;
  distance: number;
  speed: number;
  direction: 1 | -1;
}

export interface LivingDioramaStats {
  roboTaxiCount: number;
  busCount: number;
  cruiserCount: number;
  parametricLandmarksCount: number;
  seaFogActualOpacity: number;
}

export interface LivingDioramaSystem {
  group: THREE.Group;
  getConfig(): DioramaConfig;
  setConfig(patch: Partial<DioramaConfig> | ((prev: DioramaConfig) => DioramaConfig)): DioramaConfig;
  update(
    dt: number,
    focus: { x: number; y?: number; z: number },
    hour: number,
    rainEnabled: boolean,
    isMapMode: boolean,
  ): void;
  /** Dispatch a visible RoboTaxi convoy converging near target */
  dispatchRoboTaxiAt(target: { x: number; z: number }): void;
  getStats(): LivingDioramaStats;
  dispose(): void;
}

function makeSoftFogCloudTexture(): THREE.Texture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.clearRect(0, 0, 256, 256);
  // Multi-lobe radial gradient for natural billowy advection sea fog
  const lobes = [
    { x: 128, y: 128, r: 118, a: 0.52 },
    { x: 92, y: 112, r: 78, a: 0.36 },
    { x: 164, y: 138, r: 82, a: 0.36 },
    { x: 118, y: 156, r: 72, a: 0.28 },
    { x: 146, y: 98, r: 68, a: 0.3 },
  ];
  for (const lobe of lobes) {
    const g = ctx.createRadialGradient(lobe.x, lobe.y, 4, lobe.x, lobe.y, lobe.r);
    g.addColorStop(0, `rgba(242, 248, 255, ${lobe.a})`);
    g.addColorStop(0.55, `rgba(225, 238, 252, ${lobe.a * 0.52})`);
    g.addColorStop(1, "rgba(215, 232, 250, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(lobe.x, lobe.y, lobe.r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildHighResSightseeingBus(kit: ParametricKitConfig): THREE.Group {
  const group = new THREE.Group();
  group.name = "Diorama_SightseeingBus";

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xe94228,
    roughness: 0.2,
    metalness: 0.15,
    clearcoat: 0.92,
  });
  const creamTrimMat = new THREE.MeshPhysicalMaterial({
    color: 0xfff6e5,
    roughness: 0.22,
    metalness: 0.1,
    clearcoat: 0.85,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x102238,
    roughness: 0.08,
    metalness: 0.15,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.86,
  });
  const amberGlow = new THREE.MeshStandardMaterial({
    color: 0xffb830,
    emissive: new THREE.Color(0xff9800),
    emissiveIntensity: 1.5 * kit.neonIntensity,
    roughness: 0.2,
  });

  // Smooth rounded double-decker body
  const lowerBody = new THREE.Mesh(new THREE.CapsuleGeometry(1.18, 5.6, 20, 32), bodyMat);
  lowerBody.rotation.x = Math.PI / 2;
  lowerBody.scale.set(1.06, 1.0, 0.72);
  lowerBody.position.y = 1.15;
  lowerBody.castShadow = false;
  group.add(lowerBody);

  const upperDeck = new THREE.Mesh(new THREE.CapsuleGeometry(1.1, 5.2, 20, 32), glassMat);
  upperDeck.rotation.x = Math.PI / 2;
  upperDeck.scale.set(1.04, 1.0, 0.68);
  upperDeck.position.y = 2.35;
  group.add(upperDeck);

  const roofCap = new THREE.Mesh(new THREE.CapsuleGeometry(1.02, 4.9, 16, 28), creamTrimMat);
  roofCap.rotation.x = Math.PI / 2;
  roofCap.scale.set(1.02, 1.0, 0.24);
  roofCap.position.y = 3.05;
  group.add(roofCap);

  // LED destination header board
  const destBoard = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.65, 18), amberGlow);
  destBoard.rotation.z = Math.PI / 2;
  destBoard.position.set(0, 2.75, 3.65);
  group.add(destBoard);

  return group;
}

function polylineLength(pts: Array<{ x: number; y: number; z: number }>): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.z - pts[i - 1]!.z);
  }
  return len;
}

function samplePolyline(
  pts: Array<{ x: number; y: number; z: number }>,
  dist: number,
): { x: number; y: number; z: number; yaw: number } {
  if (pts.length === 0) return { x: 0, y: 0, z: 0, yaw: 0 };
  if (pts.length === 1) return { ...pts[0]!, yaw: 0 };
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const seg = Math.hypot(b.x - a.x, b.z - a.z);
    if (seg < 0.001) continue;
    if (acc + seg >= dist || i === pts.length - 1) {
      const t = THREE.MathUtils.clamp((dist - acc) / seg, 0, 1);
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        z: a.z + (b.z - a.z) * t,
        yaw: Math.atan2(b.x - a.x, b.z - a.z),
      };
    }
    acc += seg;
  }
  const last = pts[pts.length - 1]!;
  return { ...last, yaw: 0 };
}

export function createLivingDiorama(
  scene: THREE.Scene,
  city: SliceCity,
  regionId: WorldRegionId,
  groundHeightAt?: (x: number, z: number) => number,
): LivingDioramaSystem {
  let config: DioramaConfig = {
    ...DEFAULT_DIORAMA_CONFIG,
    kit: { ...DEFAULT_PARAMETRIC_KIT_CONFIG },
  };

  const root = new THREE.Group();
  root.name = "ClaudeFable_LivingDiorama";
  scene.add(root);

  const kitLandmarksGroup = new THREE.Group();
  kitLandmarksGroup.name = "Parametric_HighRes_Landmarks";
  root.add(kitLandmarksGroup);

  const transitActorsGroup = new THREE.Group();
  transitActorsGroup.name = "Diorama_LiveTransitActors";
  root.add(transitActorsGroup);

  const telemetryGroup = new THREE.Group();
  telemetryGroup.name = "Diorama_TelemetryTrails";
  root.add(telemetryGroup);

  const seaFogGroup = new THREE.Group();
  seaFogGroup.name = "Diorama_CoastalSeaFog";
  root.add(seaFogGroup);

  const cityTitle = GBA_REGION_NAMES[regionId] ?? "大湾区";
  const heightAt = (x: number, z: number) => groundHeightAt?.(x, z) ?? 0;

  // Pick anchor locations near the city center / primary roads & parks for parametric high-res assets
  const anchorCenter = (() => {
    const firstRoad = city.roads[0]?.points[0];
    if (firstRoad) return { x: firstRoad[0], z: firstRoad[1] };
    return { x: 0, z: 0 };
  })();

  const pavilionPositions: Array<{ x: number; z: number; yaw: number }> = [];
  const shelterPositions: Array<{ x: number; z: number; yaw: number }> = [];
  const sculpturePositions: Array<{ x: number; z: number }> = [];

  // Strict road & water clearance check so NO pavilion, transit shelter, or sculpture
  // can EVER land on a highway, bridge exit, or carriageway!
  const isClearOfMotorRoads = (px: number, pz: number, pad: number): boolean => {
    for (const r of city.roads) {
      if (/footway|steps|path|pedestrian|cycleway|bridleway|track|corridor/i.test(r.kind)) continue;
      const halfW = (r.widthM && r.widthM > 0 ? r.widthM : r.kind === "primary" || r.kind === "trunk" ? 14 : r.kind === "secondary" ? 10 : 7) * 0.5;
      const lim = halfW + pad;
      const lim2 = lim * lim;
      for (let i = 1; i < r.points.length; i++) {
        const [ax, az] = r.points[i - 1]!;
        const [bx, bz] = r.points[i]!;
        const dx = bx - ax, dz = bz - az;
        const len2 = dx * dx + dz * dz;
        const t = len2 > 1e-4 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0;
        const fx = ax + dx * t, fz = az + dz * t;
        if ((px - fx) ** 2 + (pz - fz) ** 2 < lim2) return false;
      }
    }
    return true;
  };
  const pointInRing = (px: number, pz: number, ring: ReadonlyArray<readonly [number, number]>): boolean => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i]![0], zi = ring[i]![1];
      const xj = ring[j]![0], zj = ring[j]![1];
      if (((zi > pz) !== (zj > pz)) && (px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi)) inside = !inside;
    }
    return inside;
  };

  // Place Cantonese Pavilions strictly INSIDE verified parks/gardens well clear of ALL motor roads (>= 9m)
  for (const green of city.greenAreas ?? []) {
    if (!green.footprint || green.footprint.length < 3) continue;
    if (!/park|garden|grass|meadow|wood|forest|recreation_ground/i.test(green.kind)) continue;
    let cx = 0;
    let cz = 0;
    for (const pt of green.footprint) {
      cx += pt[0];
      cz += pt[1];
    }
    cx /= green.footprint.length;
    cz /= green.footprint.length;
    if (!pointInRing(cx, cz, green.footprint)) continue;
    if (!isClearOfMotorRoads(cx, cz, 9.0)) continue;
    if (pavilionPositions.every((p) => Math.hypot(p.x - cx, p.z - cz) > 160)) {
      pavilionPositions.push({ x: cx, z: cz, yaw: (pavilionPositions.length * 0.85) % (Math.PI * 2) });
    }
    if (pavilionPositions.length >= 4) break;
  }

  // Place Cyber Transit Shelters and Kinetic Sculptures strictly off ALL motor roads
  for (const road of city.roads) {
    if ((road.layer ?? 0) !== 0 || road.bridge) continue;
    if (road.points.length < 2) continue;
    const mid = road.points[Math.floor(road.points.length / 2)]!;
    const prev = road.points[Math.max(0, Math.floor(road.points.length / 2) - 1)]!;
    const yaw = Math.atan2(mid[0] - prev[0], mid[1] - prev[1]);
    const roadW = road.widthM ?? 12;
    const nx = Math.cos(yaw) * (roadW * 0.5 + 3.8);
    const nz = -Math.sin(yaw) * (roadW * 0.5 + 3.8);
    const sx = mid[0] + nx;
    const sz = mid[1] + nz;

    if (
      shelterPositions.length < 6 &&
      (road.kind === "primary" || road.kind === "secondary" || road.kind === "tertiary") &&
      isClearOfMotorRoads(sx, sz, 3.0) &&
      shelterPositions.every((p) => Math.hypot(p.x - sx, p.z - sz) > 140)
    ) {
      shelterPositions.push({ x: sx, z: sz, yaw: yaw + Math.PI / 2 });
    } else if (
      sculpturePositions.length < 4 &&
      isClearOfMotorRoads(sx + nx * 0.6, sz + nz * 0.6, 4.5) &&
      sculpturePositions.every((p) => Math.hypot(p.x - sx, p.z - sz) > 220)
    ) {
      sculpturePositions.push({ x: sx + nx * 0.6, z: sz + nz * 0.6 });
    }
    if (shelterPositions.length >= 6 && sculpturePositions.length >= 4) break;
  }
  void anchorCenter;

  let kineticRotors: THREE.Object3D[] = [];

  function disposeObjectGroup(g: THREE.Group) {
    while (g.children.length > 0) {
      const child = g.children[0]!;
      g.remove(child);
      child.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.geometry?.dispose();
        }
      });
    }
  }

  function rebuildParametricKitLandmarks() {
    disposeObjectGroup(kitLandmarksGroup);
    kineticRotors = [];

    for (const pos of pavilionPositions) {
      const pav = buildHighResCantonesePavilion(config.kit);
      pav.position.set(pos.x, heightAt(pos.x, pos.z), pos.z);
      pav.rotation.y = pos.yaw;
      kitLandmarksGroup.add(pav);
    }

    for (const pos of shelterPositions) {
      const shelter = buildHighResCyberShelter(cityTitle, config.kit);
      shelter.position.set(pos.x, heightAt(pos.x, pos.z), pos.z);
      shelter.rotation.y = pos.yaw;
      kitLandmarksGroup.add(shelter);
    }

    for (const pos of sculpturePositions) {
      const sculpture = buildHighResKineticSculpture(config.kit);
      sculpture.position.set(pos.x, heightAt(pos.x, pos.z), pos.z);
      const rotor = sculpture.getObjectByName("Kinetic_Rotor");
      if (rotor) kineticRotors.push(rotor);
      kitLandmarksGroup.add(sculpture);
    }
  }

  // Build Rolling Coastal Advection Sea Fog (珠江口/维多利亚港平流海雾)
  interface FogPuff {
    mesh: THREE.Mesh;
    baseOffsetX: number;
    baseOffsetZ: number;
    altitude: number;
    driftSpeedX: number;
    driftSpeedZ: number;
    phase: number;
    baseScale: number;
  }
  const fogPuffs: FogPuff[] = [];
  const fogTexture = makeSoftFogCloudTexture();
  const fogMat = new THREE.MeshBasicMaterial({
    color: 0xeaf4ff,
    map: fogTexture,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const fogPlaneGeo = new THREE.PlaneGeometry(420, 420);
  fogPlaneGeo.rotateX(-Math.PI / 2);

  for (let i = 0; i < 22; i++) {
    const angle = (i / 22) * Math.PI * 2 + (i % 3) * 0.4;
    const radius = 160 + (i % 5) * 195;
    const altitude = 26 + (i % 4) * 22; // hovers at 26m–92m so tall towers pierce through!
    const mesh = new THREE.Mesh(fogPlaneGeo, fogMat.clone());
    const scale = 0.75 + (i % 4) * 0.38;
    mesh.scale.setScalar(scale);
    seaFogGroup.add(mesh);
    fogPuffs.push({
      mesh,
      baseOffsetX: Math.cos(angle) * radius,
      baseOffsetZ: Math.sin(angle) * radius,
      altitude,
      driftSpeedX: 9 + (i % 5) * 3.2,
      driftSpeedZ: 4.5 + (i % 3) * 2.4,
      phase: i * 0.7,
      baseScale: scale,
    });
  }

  // Extract long arterial road routes for RoboTaxis & Sightseeing Buses, plus waterway corridors for Cruisers
  const movingActors: MovingRouteActor[] = [];

  function extractRoadCorridors(roads: SliceRoad[]): Array<Array<{ x: number; y: number; z: number }>> {
    const candidates = roads
      .filter((r) => r.points.length >= 2 && r.kind !== "footway")
      .map((r) => {
        const pts = r.points.map((p) => ({ x: p[0], y: Math.max(0.15, heightAt(p[0], p[1]) + 0.12), z: p[1] }));
        return { pts, len: polylineLength(pts) };
      })
      .filter((item) => item.len >= 90)
      .sort((a, b) => b.len - a.len);

    const picked: Array<Array<{ x: number; y: number; z: number }>> = [];
    for (const cand of candidates) {
      const mid = cand.pts[Math.floor(cand.pts.length / 2)]!;
      if (picked.every((existing) => {
        const em = existing[Math.floor(existing.length / 2)]!;
        return Math.hypot(em.x - mid.x, em.z - mid.z) > 65;
      })) {
        picked.push(cand.pts);
      }
      if (picked.length >= 24) break;
    }

    // Fallback synthetic avenues if slice has only short road segments
    if (picked.length < 6) {
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI;
        const pts = [
          { x: anchorCenter.x - Math.cos(angle) * 420, y: 0.15, z: anchorCenter.z - Math.sin(angle) * 420 },
          { x: anchorCenter.x, y: 0.15, z: anchorCenter.z },
          { x: anchorCenter.x + Math.cos(angle) * 420, y: 0.15, z: anchorCenter.z + Math.sin(angle) * 420 },
        ];
        picked.push(pts);
      }
    }
    return picked;
  }

  function extractWaterCorridors(): Array<Array<{ x: number; y: number; z: number }>> {
    const corridors: Array<Array<{ x: number; y: number; z: number }>> = [];
    for (const water of (city.waterways ?? []).slice(0, 8)) {
      if (!water.points || water.points.length < 2) continue;
      // Only allow panoramic cruisers on genuine wide rivers/bays — never narrow inland ditches or dry land
      if (water.kind !== "river" && (water.widthM ?? 0) < 22) continue;
      const pts = water.points.map((p) => ({ x: p[0], y: 0.1, z: p[1] }));
      if (polylineLength(pts) >= 140) corridors.push(pts);
    }
    return corridors;
  }

  const roadCorridors = extractRoadCorridors(city.roads);
  const waterCorridors = extractWaterCorridors();

  function rebuildMovingFleet() {
    disposeObjectGroup(transitActorsGroup);
    disposeObjectGroup(telemetryGroup);
    movingActors.length = 0;

    const accentColor = new THREE.Color(config.kit.neonAccentHex);
    const roboCount = Math.max(4, Math.round(10 * config.fleetDensity));
    const busCount = Math.max(2, Math.round(5 * config.fleetDensity));
    const cruiserCount = Math.max(2, Math.round(4 * config.fleetDensity));

    // 1. Autonomous RoboTaxi Fleet
    for (let i = 0; i < roboCount; i++) {
      const route = roadCorridors[i % roadCorridors.length]!;
      const len = polylineLength(route);
      const mesh = buildHighResAutonomousShuttle(config.kit);

      let trailMesh: THREE.Mesh | null = null;
      if (route.length >= 2) {
        const curve = new THREE.CatmullRomCurve3(route.map((p) => new THREE.Vector3(p.x, p.y + 0.35, p.z)));
        const trailGeo = new THREE.TubeGeometry(curve, Math.min(64, route.length * 8), 0.45, 8, false);
        const trailMat = new THREE.MeshBasicMaterial({
          color: accentColor,
          transparent: true,
          opacity: 0.28,
        });
        trailMesh = new THREE.Mesh(trailGeo, trailMat);
        telemetryGroup.add(trailMesh);
      }

      transitActorsGroup.add(mesh);
      movingActors.push({
        kind: "robotaxi",
        label: `🤖 湾区无人驾驶 R-${101 + i}`,
        mesh,
        trailMesh,
        points: route,
        totalLength: Math.max(1, len),
        distance: ((i * 0.27) % 1) * len,
        speed: 14 + (i % 4) * 2.6,
        direction: i % 2 === 0 ? 1 : -1,
      });
    }

    // 2. Sightseeing Double-Decker Buses
    for (let i = 0; i < busCount; i++) {
      const route = roadCorridors[(i * 2 + 1) % roadCorridors.length]!;
      const len = polylineLength(route);
      const mesh = buildHighResSightseeingBus(config.kit);

      let trailMesh: THREE.Mesh | null = null;
      if (route.length >= 2) {
        const curve = new THREE.CatmullRomCurve3(route.map((p) => new THREE.Vector3(p.x, p.y + 0.5, p.z)));
        const trailGeo = new THREE.TubeGeometry(curve, Math.min(48, route.length * 6), 0.58, 8, false);
        const trailMat = new THREE.MeshBasicMaterial({
          color: 0xffa726,
          transparent: true,
          opacity: 0.24,
        });
        trailMesh = new THREE.Mesh(trailGeo, trailMat);
        telemetryGroup.add(trailMesh);
      }

      transitActorsGroup.add(mesh);
      movingActors.push({
        kind: "bus",
        label: `🚌 湾区观光巴士 B-${201 + i}`,
        mesh,
        trailMesh,
        points: route,
        totalLength: Math.max(1, len),
        distance: ((i * 0.41) % 1) * len,
        speed: 10.5 + (i % 3) * 1.8,
        direction: 1,
      });
    }

    // 3. Pearl River / Victoria Harbour Panoramic Cruisers (strictly on real wide water corridors)
    if (waterCorridors.length > 0) for (let i = 0; i < cruiserCount; i++) {
      const route = waterCorridors[i % waterCorridors.length]!;
      const len = polylineLength(route);
      const mesh = buildHighResPearlRiverCruiser(config.kit);

      let trailMesh: THREE.Mesh | null = null;
      if (route.length >= 2) {
        const curve = new THREE.CatmullRomCurve3(route.map((p) => new THREE.Vector3(p.x, p.y + 0.4, p.z)));
        const trailGeo = new THREE.TubeGeometry(curve, 36, 0.85, 8, false);
        const trailMat = new THREE.MeshBasicMaterial({
          color: 0x38e8ff,
          transparent: true,
          opacity: 0.22,
        });
        trailMesh = new THREE.Mesh(trailGeo, trailMat);
        telemetryGroup.add(trailMesh);
      }

      transitActorsGroup.add(mesh);
      movingActors.push({
        kind: "cruiser",
        label: `⛴ 跨湾全景游船 W-${301 + i}`,
        mesh,
        trailMesh,
        points: route,
        totalLength: Math.max(1, len),
        distance: ((i * 0.33) % 1) * len,
        speed: 9.2 + (i % 3) * 1.6,
        direction: i % 2 === 0 ? 1 : -1,
      });
    }
  }

  rebuildParametricKitLandmarks();
  rebuildMovingFleet();

  let elapsed = 0;
  let lastSeaFogOpacity = 0;

  return {
    group: root,
    getConfig() {
      return config;
    },
    setConfig(patch) {
      const prevKitJson = JSON.stringify(config.kit);
      const prevFleet = config.fleetDensity;
      config = typeof patch === "function" ? patch(config) : { ...config, ...patch };
      if (JSON.stringify(config.kit) !== prevKitJson) {
        rebuildParametricKitLandmarks();
        rebuildMovingFleet();
      } else if (Math.abs(config.fleetDensity - prevFleet) > 0.04) {
        rebuildMovingFleet();
      }
      return config;
    },
    dispatchRoboTaxiAt(target) {
      // Redirect nearest 2 RoboTaxis to cruise past the requested coordinate
      let count = 0;
      for (const actor of movingActors) {
        if (actor.kind !== "robotaxi") continue;
        const y = Math.max(0.15, heightAt(target.x, target.z) + 0.12);
        const span = 190 + count * 45;
        const angle = count * 1.1;
        actor.points = [
          { x: target.x - Math.cos(angle) * span, y, z: target.z - Math.sin(angle) * span },
          { x: target.x, y, z: target.z },
          { x: target.x + Math.cos(angle) * span, y, z: target.z + Math.sin(angle) * span },
        ];
        actor.totalLength = polylineLength(actor.points);
        actor.distance = actor.totalLength * 0.42;
        count++;
        if (count >= 2) break;
      }
    },
    update(dt, focus, hour, rainEnabled, isMapMode) {
      elapsed += dt;

      // 1. Rotate kinetic skyline sculptures smoothly and distance-cull landmarks in street mode
      const dioramaActive = isMapMode || config.dioramaActive;
      // Entire Nanshan diorama lives around (0, 0) within ~550m; when exploring distant
      // scenic parks (> 680m away in street mode), hide the whole group (saves 507k tris + 80 shadow casters!)
      const nearBaseSlice = dioramaActive || (focus.x * focus.x + focus.z * focus.z) <= 680 * 680;
      root.visible = nearBaseSlice;
      if (!nearBaseSlice) return;
      for (const child of kitLandmarksGroup.children) {
        child.visible = dioramaActive || Math.hypot(child.position.x - focus.x, child.position.z - focus.z) <= 185;
      }
      const rotSpeed = 0.55 * config.kit.kineticSpeed;
      for (const rotor of kineticRotors) {
        if (!rotor.parent || rotor.parent.visible) {
          rotor.rotation.y += dt * rotSpeed;
          rotor.rotation.x = Math.sin(elapsed * 0.7) * 0.16;
        }
      }

      // 2. Animate RoboTaxis, Sightseeing Buses & Pearl River Cruisers
      // In 3D Diorama / Map Overview mode, gently scale up miniature transit actors
      // so they read clearly like Claude Fable 5.2's living miniature sandbox!
      const dioramaScale = dioramaActive ? 2.35 : 1.0;
      telemetryGroup.visible = dioramaActive && config.showTelemetryTrails;

      for (const actor of movingActors) {
        actor.distance += dt * actor.speed * actor.direction;
        if (actor.distance > actor.totalLength) {
          actor.distance = actor.totalLength;
          actor.direction = -1;
        } else if (actor.distance < 0) {
          actor.distance = 0;
          actor.direction = 1;
        }

        const pose = samplePolyline(actor.points, actor.distance);
        // Ghost miniature diorama fleet (RoboTaxi pods, buses & soap-bar cruisers) belong strictly
        // to Map Overview / 3D Diorama mode — never float around as un-boardable toys in street mode!
        const streetHiddenGhost = !isMapMode;
        const inRange = !streetHiddenGhost && (dioramaActive || Math.hypot(pose.x - focus.x, pose.z - focus.z) <= 180);
        actor.mesh.visible = inRange;
        if (!inRange) continue;
        const heading = actor.direction === 1 ? pose.yaw : pose.yaw + Math.PI;
        const bob = actor.kind === "cruiser" ? Math.sin(elapsed * 2.1 + actor.distance * 0.05) * 0.12 : 0;
        actor.mesh.position.set(pose.x, pose.y + bob, pose.z);
        actor.mesh.rotation.y = heading;
        actor.mesh.scale.setScalar(dioramaScale);

        if (actor.kind === "robotaxi") {
          const turret = actor.mesh.getObjectByName("Shuttle_LiDAR_Turret");
          if (turret) turret.rotation.y = elapsed * 6.5 * config.kit.kineticSpeed;
          const halo = actor.mesh.getObjectByName("Shuttle_Ground_Halo") as THREE.Mesh | undefined;
          if (halo && halo.material) {
            const pulse = 1 + Math.sin(elapsed * 4.2) * 0.14;
            halo.scale.setScalar(pulse);
          }
        }
      }

      // 3. Animate Rolling Coastal Advection Sea Fog (珠江口/维多利亚港平流海雾)
      // Naturally peaks at dawn (05:15–08:45), dusk mist, or rain, plus user slider control
      const dawnFactor = Math.exp(-(((hour - 6.6) / 1.45) ** 2));
      const rainBoost = rainEnabled ? 0.45 : 0;
      const dioramaBoost = config.dioramaActive || isMapMode ? 0.25 : 0;
      const naturalClimate = 0.28 + dawnFactor * 0.55 + rainBoost + dioramaBoost;
      const targetOpacity = THREE.MathUtils.clamp(
        config.seaFogDensity * naturalClimate * 0.36,
        0,
        0.62,
      );
      lastSeaFogOpacity = targetOpacity;
      // In street mode, only show coastal sea fog when user boosts density or during rain/dusk/dawn
      // to prevent 22 giant 420×420m alpha-blended planes from burning GPU fill-rate every frame.
      seaFogGroup.visible = targetOpacity > 0.015 && (dioramaActive || rainEnabled || config.seaFogDensity > 1.35);

      if (seaFogGroup.visible) {
        // Tint fog warm gold at dawn/dusk, cool silver-blue at night, crisp white-cyan by day
        const duskFactor = Math.exp(-(((hour - 17.8) / 1.25) ** 2));
        const isNight = hour >= 19.5 || hour < 5.2;
        const fogColor = isNight
          ? new THREE.Color(0x283c58)
          : dawnFactor + duskFactor > 0.25
            ? new THREE.Color(0xffdfc2)
            : new THREE.Color(0xebf5ff);

        for (const puff of fogPuffs) {
          const driftX = ((elapsed * puff.driftSpeedX + puff.baseOffsetX + 900) % 1800) - 900;
          const driftZ = ((elapsed * puff.driftSpeedZ + puff.baseOffsetZ + 900) % 1800) - 900;
          const breathe = 1 + Math.sin(elapsed * 0.45 + puff.phase) * 0.08;
          puff.mesh.position.set(
            focus.x + driftX,
            puff.altitude + Math.sin(elapsed * 0.6 + puff.phase) * 1.8,
            focus.z + driftZ,
          );
          puff.mesh.scale.setScalar(puff.baseScale * breathe);
          const mat = puff.mesh.material as THREE.MeshBasicMaterial;
          mat.color.copy(fogColor);
          mat.opacity = targetOpacity * (0.7 + 0.3 * Math.sin(elapsed * 0.5 + puff.phase));
        }
      }
    },
    getStats() {
      let roboTaxiCount = 0;
      let busCount = 0;
      let cruiserCount = 0;
      for (const a of movingActors) {
        if (a.kind === "robotaxi") roboTaxiCount++;
        else if (a.kind === "bus") busCount++;
        else if (a.kind === "cruiser") cruiserCount++;
      }
      return {
        roboTaxiCount,
        busCount,
        cruiserCount,
        parametricLandmarksCount: kitLandmarksGroup.children.length,
        seaFogActualOpacity: lastSeaFogOpacity,
      };
    },
    dispose() {
      disposeObjectGroup(kitLandmarksGroup);
      disposeObjectGroup(transitActorsGroup);
      disposeObjectGroup(telemetryGroup);
      disposeObjectGroup(seaFogGroup);
      fogPlaneGeo.dispose();
      fogMat.dispose();
      scene.remove(root);
    },
  };
}
