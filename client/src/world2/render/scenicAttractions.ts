/**
 * GBA Playable Scenic Attractions & Free-Life Actions (`#world2`):
 *
 * 1. 🎢 欢乐谷极速过山车 (3D Catmull-Rom tubular steel track + 3-car train + gravity-driven first/third-person ride)
 * 2. 🎡 湾区之光摩天轮 (42m illuminated 3D Ferris Wheel + 16 self-leveling glass panoramic gondolas + cabin ride)
 * 3. 🗼 世界之窗 (pack100 仿建尺寸 GLB：108米铁塔、25米底边金字塔、26米跨度泰姬陵等)
 * 4. 🎣 11城滨水实景钓鱼 (3D rod + floating bobber + bite timing mini-game + real GBA fish rewards)
 * 5. 🏊 海滨下水游泳 (animated concentric water ripples + buoyancy swim bobbing)
 * 6. 🍜🍻 无限自由度生活动作 (吃饭/喝酒微醺/喝咖啡/打坐/热舞/自拍 with 3D handheld props)
 */
import * as THREE from "three";
import { latLonToEnu } from "../cityData";
import { createGLTFLoader } from "../gameplay/modelLoader";
import type { CharacterActor, CharacterRig } from "../gameplay/character";
import { attachPropToHandSocket, mountActorToSocket } from "../gameplay/motionBinding";
import { addScenicWallCollider, addTerrainCollider, type PhysicsWorld } from "../physics";
import { WOW_MAIN_GATE } from "./windowOfTheWorldPark";
import { createRealSrtmMountain } from "./realMountainTerrain";
import { createScenicWaterfall } from "./scenicWaterfall";
import {
  createBobberAndHook,
  createFishingCoolerBox,
  createFishingLine,
  createLandingNet,
  createRealisticFish,
} from "./fishingKit";

const GBA_ORIGIN = { lat: 22.54875, lon: 113.9515 };
function gbaEnu(lat: number, lon: number): { x: number; z: number } {
  const [x, z] = latLonToEnu(lat, lon, GBA_ORIGIN);
  return { x, z };
}

/** Ticket plazas face -Z. A Y rotation of PI turns that into a southbound gate. */
function scenicPlazaPoint(group: THREE.Object3D, lx: number, lz: number): { x: number; z: number } {
  const yaw = group.rotation.y;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return {
    x: group.position.x + lx * c + lz * s,
    z: group.position.z - lx * s + lz * c,
  };
}

export type ScenicRideMode = "none" | "coaster" | "ferris" | "cruise" | "disneyland" | "swimming" | "hiking" | "bungee" | "cable_car" | "fireworks" | "world_plaza" | "world_theater";

export type CruiseVoyagePhase = "boarding" | "weigh_anchor" | "sailing" | "anchored" | "docking";

export type ScenicEntryPhase = "none" | "booth" | "queue" | "turnstile" | "boarding";

export interface ScenicHeldTicket {
  attractionName: string;
  attractionId?: string;
  price: number;
  methodLabel: string;
  verifyCode: string;
  useVip: boolean;
  verified: boolean;
}

export type FishingPhase = "idle" | "waiting" | "bite";

export type FreeLifeActionId =
  | "eat_dimsum"
  | "drink_beer"
  | "drink_coffee"
  | "meditate"
  | "dance_street"
  | "selfie_pose";

export interface ScenicSnapshot {
  rideMode: ScenicRideMode;
  entryPhase: ScenicEntryPhase;
  heldTicket: ScenicHeldTicket | null;
  queueAheadCount: number;
  rideSpeedKmh: number;
  rideAltitudeM: number;
  hikeProgressPct: number;
  hikePeakName: string;
  hikeSummitReached: boolean;
  hikeSlopeDeg: number;
  hikeFreeRoam: boolean;
  fishingPhase: FishingPhase;
  activeLifeAction: FreeLifeActionId | null;
  tipsyLevel: number; // 0..1
  rideElapsedSec?: number;
  rideSpeedScale?: number;
  cruiseProgressPct?: number;
  cruisePhase?: CruiseVoyagePhase;
  cruiseAnchorDown?: boolean;
  cruiseDeckView?: "deck" | "cabin";
  cruiseNightLights?: boolean;
  bungeeState?: "ready" | "jumping" | "done";
  swimDistanceM?: number;
  swimActivity?: "swim" | "sunbathe";
  swimStroke?: "freestyle" | "breaststroke" | "backstroke";
  fishCaughtCount?: number;
}

export interface ScenicAttractionsSystem {
  update(
    dt: number,
    playerPos: { x: number; z: number },
    actorGroup: THREE.Object3D | null | undefined,
    visible: boolean,
    hikeInput?: { moveX: number; moveZ: number; camYaw: number },
  ): {
    overridePlayerPos?: { x: number; y: number; z: number; yaw: number };
    toast?: string;
    cameraSway?: number;
    setSkyHour?: number;
    completedRideMode?: ScenicRideMode;
    turnstileVerified?: boolean;
    /** Set once, the frame the world-window theater gate opens. */
    enterInteriorName?: string;
    slopeDeg?: number;
    swimPose?: "none" | "tread" | "freestyle" | "breaststroke" | "backstroke";
    hikingMoving?: boolean;
    hikingGroundHeightAt?: (x: number, z: number) => number;
  };
  readonly ticketBoothBounds: readonly { bounds: THREE.Box3; blocksGround: boolean }[];
  readonly stationDeckBounds?: readonly THREE.Box3[];
  nearestTicketBooth?(x: number, z: number, maxDist?: number): { plazaId: string; spotId: string; dist: number } | null;
  setHikeFreeRoam?(free: boolean): void;
  setRideSpeedScale?(scale: number): void;
  toggleCruiseAnchor?(): { anchored: boolean; toast: string };
  toggleCruiseDeckView?(): { view: "deck" | "cabin"; toast: string };
  setCruiseNightLights?(enabled: boolean): void;
  triggerBungeeJump?(): { ok: boolean; toast: string };
  resetBungeeLedge?(): { toast: string };
  setSwimActivity?(activity: "swim" | "sunbathe"): { toast: string; targetPos?: { x: number; z: number } };
  setSwimStroke?(stroke: "freestyle" | "breaststroke" | "backstroke"): { toast: string };
  /** Returns world-space Y of any loaded real SRTM mountain (Lianhua / Wutong) at (wx, wz), or null outside footprints. */
  mountainHeightAt(wx: number, wz: number): number | null;
  startRide(
    mode: ScenicRideMode,
    playerPos: { x: number; z: number },
    hikeOpts?: { peakName: string; peakElevationM: number; isNightView?: boolean; targetOrigin?: { x: number; z: number } },
  ): { x: number; y: number; z: number } | null;
  /** Runs the authentic 3D Ticket Booth -> Handheld Ticket -> Queue Lane -> Turnstile Scan -> Board sequence! */
  startTicketedEntry(
    mode: ScenicRideMode,
    playerPos: { x: number; z: number },
    actorGroup: THREE.Object3D | null | undefined,
    ticket: Omit<ScenicHeldTicket, "verified">,
    hikeOpts?: { peakName: string; peakElevationM: number; isNightView?: boolean; targetOrigin?: { x: number; z: number } },
  ): { x: number; y: number; z: number };
  /** Returns the scene-graph SeatSocket for unified `mountActorToSocket` binding (zero jitter!). */
  getRideSeatSocket(mode: ScenicRideMode): THREE.Object3D | null;
  /** Seats 3 real rigged `remy.glb` companion NPCs inside Ferris Wheel Cabin #0 via `mountActorToSocket`. */
  mountFerrisCompanions(rig: CharacterRig): void;
  stopRide(): { x: number; z: number } | null;
  castFishingLine(playerPos: { x: number; z: number }, facingYaw: number): void;
  reelFishingLine(): { caught: boolean; fishName?: string; reward?: number; message: string };
  stopFishing(): void;
  launchCustomFirework?(style?: "gold" | "rainbow"): { toast: string };
  triggerLifeAction(action: FreeLifeActionId, actorGroup: THREE.Object3D | null | undefined): {
    hungerDelta: number;
    energyDelta: number;
    moodDelta: number;
    toast: string;
  };
  getAttractionLocations(): {
    coaster: { x: number; z: number };
    happyValleyTicketBooth: { x: number; z: number };
    ferris: { x: number; z: number };
    worldWindow: { x: number; z: number };
    pier: { x: number; z: number };
  };
  snapshot(): ScenicSnapshot;
  dispose(): void;
}

const GBA_FISH_TABLE = [
  { name: "珠江野生海鲈鱼 (2.4斤)", reward: 120, weight: 0.28, isKing: false },
  { name: "松山湖野生翘嘴鲌 (3.1斤)", reward: 165, weight: 0.22, isKing: false },
  { name: "深圳湾黄金鲳 (4.5斤)", reward: 260, weight: 0.20, isKing: false },
  { name: "伶仃洋青衣石斑 (5.2斤)", reward: 580, weight: 0.17, isKing: false },
  { name: "👑 大鹏湾金冠龙虾王 (8.6斤)", reward: 920, weight: 0.09, isKing: true },
  { name: "👑 传说·南海蓝鳍金枪鱼王", reward: 1680, weight: 0.04, isKing: true },
] as const;

/**
 * Build a smooth closed cruise loop guaranteed to stay strictly in open water
 * (>= 32–44 m hull-to-shore clearance around every sampled point) whenever `isWaterAt` is supplied.
 */
export function buildSafeCruiseRoute(
  origin: { x: number; z: number },
  waterY: number,
  isWaterAt?: (x: number, z: number) => boolean,
): THREE.CatmullRomCurve3 {
  const defaultRoute = (ox: number, oz: number, rx = 140, rz = 115) =>
    new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(ox, waterY, oz - rz),
        new THREE.Vector3(ox + rx * 0.9, waterY, oz - rz * 0.45),
        new THREE.Vector3(ox + rx, waterY, oz + rz * 0.5),
        new THREE.Vector3(ox, waterY, oz + rz),
        new THREE.Vector3(ox - rx * 0.9, waterY, oz + rz * 0.45),
        new THREE.Vector3(ox - rx, waterY, oz - rz * 0.5),
      ],
      true,
    );

  if (!isWaterAt) {
    return new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(origin.x + 80, waterY, origin.z + 28),
        new THREE.Vector3(origin.x + 220, waterY, origin.z + 85),
        new THREE.Vector3(origin.x + 310, waterY, origin.z + 190),
        new THREE.Vector3(origin.x + 220, waterY, origin.z + 280),
        new THREE.Vector3(origin.x + 90, waterY, origin.z + 240),
        new THREE.Vector3(origin.x + 50, waterY, origin.z + 120),
      ],
      true,
    );
  }

  const isOpenWater = (x: number, z: number, margin: number): boolean => {
    if (!isWaterAt(x, z)) return false;
    const diag = margin * 0.7071;
    const half = margin * 0.5;
    return (
      isWaterAt(x + margin, z) &&
      isWaterAt(x - margin, z) &&
      isWaterAt(x, z + margin) &&
      isWaterAt(x, z - margin) &&
      isWaterAt(x + diag, z + diag) &&
      isWaterAt(x - diag, z + diag) &&
      isWaterAt(x + diag, z - diag) &&
      isWaterAt(x - diag, z - diag) &&
      isWaterAt(x + half, z) &&
      isWaterAt(x - half, z) &&
      isWaterAt(x, z + half) &&
      isWaterAt(x, z - half)
    );
  };

  const routeAllInWater = (curve: THREE.CatmullRomCurve3, margin: number): boolean => {
    for (let i = 0; i < 36; i++) {
      const p = curve.getPointAt(i / 36);
      if (!isOpenWater(p.x, p.z, margin)) return false;
    }
    return true;
  };

  const specs: Array<[number, number, number]> = [
    [150, 120, 44],
    [115, 95, 42],
    [85, 70, 38],
    [55, 45, 32],
  ];
  for (const [rx, rz, margin] of specs) {
    for (let dist = 0; dist <= 900; dist += 60) {
      const dirs = dist === 0 ? 1 : 16;
      for (let d = 0; d < dirs; d++) {
        const ang = (d / dirs) * Math.PI * 2;
        const cx = origin.x + Math.cos(ang) * dist;
        const cz = origin.z + Math.sin(ang) * dist;
        if (!isOpenWater(cx, cz, margin)) continue;
        const baseAng = Math.atan2(origin.z - cz, origin.x - cx);
        const pts: THREE.Vector3[] = [];
        for (let k = 0; k < 6; k++) {
          const a = baseAng + (k / 6) * Math.PI * 2;
          pts.push(new THREE.Vector3(cx + Math.cos(a) * rx, waterY, cz + Math.sin(a) * rz));
        }
        const candidate = new THREE.CatmullRomCurve3(pts, true);
        if (routeAllInWater(candidate, margin)) return candidate;
      }
    }
  }

  return defaultRoute(origin.x + 180, origin.z + 150);
}

export function createScenicAttractionsSystem(
  scene: THREE.Scene,
  groundHeightAt: (x: number, z: number) => number,
  anchorCenter: { x: number; z: number },
  physics?: PhysicsWorld,
  isWaterAt?: (x: number, z: number) => boolean,
  warmObject?: (object: THREE.Object3D, ready: () => void) => void,
): ScenicAttractionsSystem {
  const root = new THREE.Group();
  root.name = "world2-scenic-attractions";
  scene.add(root);

  // Place every attraction at its EXACT 1:1 real-world GBA GPS coordinate (never invented near spawn!)
  const coasterOrigin = gbaEnu(22.546871, 113.977943); // 雪域雄鹰，欢乐谷香格里拉片区
  // Exact 1:1 real-world OH Bay seaside park lawn coordinate (matching gbaLandmarks.ts:144, 67m clear of all buildings & 142m clear of roads!)
  const ferrisOrigin = gbaEnu(22.54632, 113.87868);     // 宝安欢乐港湾「湾区之光」摩天轮
  // Published Eiffel replica: 22.5370361°N, 113.9693083°E. The old pack point sat ~420 m too far east.
  const worldWindowOrigin = gbaEnu(22.5370361, 113.9693083);
  const pierOrigin = gbaEnu(22.5210, 113.9510);         // 深圳湾公园观海栈道
  const mountainOrigin = gbaEnu(22.5762, 114.2138);     // 深圳梧桐山 (鹏城第一峰 943.7m)
  const lianhuaOrigin = gbaEnu(22.5535, 114.0585);      // 深圳莲花山公园 (福田 106m 多山头)
  const disneyOrigin = gbaEnu(22.31253, 114.04052);     // 灰姑娘旋轉木馬，OSM way 492164531
  const bungeeOrigin = gbaEnu(22.1797, 113.5367);       // 澳门旅游塔 233m 蹦极塔
  void anchorCenter;

  // -------------------------------------------------------------------------
  // 1. 🎢 Happy Valley Bullet Coaster — 雪域雄鹰 (High-Res 18-Point Track + 52m Top-Hat + OTSR Harness!)
  // -------------------------------------------------------------------------
  const coasterPoints = [
    new THREE.Vector3(0, 2.2, 24),      // Boarding station
    new THREE.Vector3(0, 2.2, 6),       // Air-launch straightaway
    new THREE.Vector3(0, 18.0, -14),    // Vertical launch climb
    new THREE.Vector3(2, 52.0, -34),    // 52m Top-Hat peak!
    new THREE.Vector3(18, 46.5, -48),   // Top-Hat crest turn
    new THREE.Vector3(36, 7.5, -30),    // Screaming 78-deg first drop!
    new THREE.Vector3(48, 28.0, -4),    // High-speed overbanked turnaround
    new THREE.Vector3(38, 12.0, 22),    // Dive into valley
    new THREE.Vector3(24, 29.5, 36),    // First airtime camelback hill
    new THREE.Vector3(6, 9.0, 44),      // Valley speed surge
    new THREE.Vector3(-16, 24.0, 38),   // Second airtime camelback hill
    new THREE.Vector3(-36, 15.5, 22),   // Outer banked helix entry
    new THREE.Vector3(-42, 7.5, 0),     // Low high-G helix apex
    new THREE.Vector3(-30, 16.0, -22),  // Helix climb-out
    new THREE.Vector3(-16, 6.5, -24),   // Sweeping S-curve dive
    new THREE.Vector3(-8, 3.8, -4),     // Magnetic brake run
    new THREE.Vector3(-2, 3.1, 14),     // Station approach
  ];
  const coasterStationDecks: THREE.Mesh[] = [];
  const buildCoaster = (
    coasterOrigin: { x: number; z: number }, coasterPoints: THREE.Vector3[], railColor: number,
  ) => {
    const coasterGroup = new THREE.Group();
    const cY = groundHeightAt(coasterOrigin.x, coasterOrigin.z);
    coasterGroup.position.set(coasterOrigin.x, cY, coasterOrigin.z);
    root.add(coasterGroup);

    const coasterCurve = new THREE.CatmullRomCurve3(coasterPoints, true, "catmullrom", 0.45);
    const trackGeo = new THREE.TubeGeometry(coasterCurve, 260, 0.34, 8, true);
    const trackMat = new THREE.MeshStandardMaterial({ color: railColor, metalness: 0.62, roughness: 0.28 });
    const trackMesh = new THREE.Mesh(trackGeo, trackMat);
    trackMesh.castShadow = false;
    trackMesh.receiveShadow = false;
    coasterGroup.add(trackMesh);

    // Twin parallel chrome running rails + 160 instanced steel crosstie ribs (only 3 Draw Calls total!)
    const railChromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.22 });
    const railLeftPts: THREE.Vector3[] = [];
    const railRightPts: THREE.Vector3[] = [];
    const RIB_COUNT = 160;
    const ribGeo = new THREE.BoxGeometry(1.42, 0.14, 0.16);
    const ribInst = new THREE.InstancedMesh(ribGeo, trackMat, RIB_COUNT);
    ribInst.castShadow = false;
    ribInst.receiveShadow = false;
    const cDummy = new THREE.Object3D();
    const cUp = new THREE.Vector3(0, 1, 0);
    const cSide = new THREE.Vector3();
    for (let i = 0; i < RIB_COUNT; i++) {
      const t = i / RIB_COUNT;
      const pt = coasterCurve.getPointAt(t);
      const tan = coasterCurve.getTangentAt(t);
      cSide.crossVectors(tan, cUp).normalize();
      if (cSide.lengthSq() < 0.01) cSide.set(1, 0, 0);
      railLeftPts.push(pt.clone().addScaledVector(cSide, -0.64).add(new THREE.Vector3(0, 0.32, 0)));
      railRightPts.push(pt.clone().addScaledVector(cSide, 0.64).add(new THREE.Vector3(0, 0.32, 0)));
      cDummy.position.copy(pt).add(new THREE.Vector3(0, 0.22, 0));
      cDummy.lookAt(pt.clone().add(tan).add(new THREE.Vector3(0, 0.22, 0)));
      cDummy.scale.set(1, 1, 1);
      cDummy.updateMatrix();
      ribInst.setMatrixAt(i, cDummy.matrix);
    }
    ribInst.instanceMatrix.needsUpdate = true;
    const railLeftMesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railLeftPts, true), 220, 0.085, 6, true), railChromeMat);
    const railRightMesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railRightPts, true), 220, 0.085, 6, true), railChromeMat);
    railLeftMesh.castShadow = false;
    railRightMesh.castShadow = false;
    coasterGroup.add(ribInst, railLeftMesh, railRightMesh);

    // Instanced steel support columns under track (32 columns -> 1 Draw Call!)
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.55, roughness: 0.38 });
    const colGeo = new THREE.CylinderGeometry(0.28, 0.42, 1, 8);
    const colInst = new THREE.InstancedMesh(colGeo, pillarMat, 32);
    colInst.castShadow = false;
    colInst.receiveShadow = false;
    let colCount = 0;
    for (let i = 0; i < 32; i++) {
      const pt = coasterCurve.getPointAt(i / 32);
      if (pt.y < 1.5) continue;
      cDummy.position.set(pt.x, pt.y * 0.5, pt.z);
      cDummy.rotation.set(0, 0, 0);
      cDummy.scale.set(1, pt.y, 1);
      cDummy.updateMatrix();
      colInst.setMatrixAt(colCount++, cDummy.matrix);
    }
    colInst.count = colCount;
    colInst.instanceMatrix.needsUpdate = true;
    coasterGroup.add(colInst);

    // 3D Boarding Station Platform & Overhead Arch at (0, 0, 24)
    const stationDeckMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const stationDeck = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.9, 10.5), stationDeckMat);
    stationDeck.position.set(0, 0.98, 23.5);
    const stationCanopy = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.32, 11.0), new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.45, roughness: 0.35 }));
    stationCanopy.position.set(0, 5.4, 23.5);
    const stationArchGlow = new THREE.Mesh(new THREE.BoxGeometry(8.24, 0.14, 11.04), new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 0.9 }));
    stationArchGlow.position.set(0, 5.2, 23.5);
    coasterGroup.add(stationDeck, stationCanopy, stationArchGlow);
    coasterStationDecks.push(stationDeck);
    const deckEdge = 28.75;
    const rampEnd = 40;
    const deckHeight = 1.9;
    const rampWidth = 3.2;
    const rampRun = rampEnd - deckEdge;
    const rampStartY = groundHeightAt(coasterOrigin.x, coasterOrigin.z + rampEnd) - cY;
    const rampRise = deckHeight - rampStartY;
    const rampDepth = 0.24;
    const rampAngle = Math.atan2(rampRise, rampRun);
    const ramp = new THREE.Mesh(
      new THREE.BoxGeometry(rampWidth, rampDepth, Math.hypot(rampRun, rampRise)), stationDeck.material,
    );
    ramp.rotation.x = rampAngle;
    ramp.position.set(0, (deckHeight + rampStartY) / 2 - Math.cos(rampAngle) * rampDepth / 2,
      (deckEdge + rampEnd) / 2 - Math.sin(rampAngle) * rampDepth / 2);
    coasterGroup.add(ramp);
    const stationPosts: THREE.Mesh[] = [];
    for (const x of [-3.55, 3.55]) for (const z of [19, 28]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.35, 0.25), stationCanopy.material);
      post.position.set(x, 3.575, z);
      coasterGroup.add(post);
      stationPosts.push(post);
    }
    if (physics) {
      coasterGroup.updateWorldMatrix(true, true);
      for (const mesh of [stationDeck, stationCanopy, ...stationPosts]) {
        const bounds = new THREE.Box3().setFromObject(mesh);
        const half = bounds.getSize(new THREE.Vector3()).multiplyScalar(0.5);
        const center = bounds.getCenter(new THREE.Vector3());
        const collider = physics.world.createCollider(physics.rapier.ColliderDesc.cuboid(half.x, half.y, half.z)
          .setTranslation(center.x, center.y, center.z));
        if (mesh === stationDeck) physics.markWalkableSlope(collider);
        physics.markBuildingCollider(collider);
      }
      const halfWidth = rampWidth / 2;
      const x = coasterOrigin.x;
      const z = coasterOrigin.z;
      addTerrainCollider(physics, new Float32Array([
        x - halfWidth, cY + deckHeight, z + deckEdge,
        x + halfWidth, cY + deckHeight, z + deckEdge,
        x - halfWidth, cY + rampStartY, z + rampEnd,
        x + halfWidth, cY + rampStartY, z + rampEnd,
      ]), new Uint32Array([0, 2, 1, 1, 2, 3]));
    }

    // 3-Car Realistic 2x2 (4-Seater per Car, matching real S&S Bullet Coaster 雪域雄鹰!) Open-Cockpit Train
    const carMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.52, roughness: 0.22 });
    const accentRedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.46, roughness: 0.25 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.4 });
    const harnessPadMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.38, metalness: 0.18 });
    const buckleMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.65, roughness: 0.25 });
    const coasterCars: THREE.Group[] = [];
    const coasterCoRiderSockets: THREE.Object3D[] = [];
    const coasterCoRiderActors: CharacterActor[] = [];
    for (let c = 0; c < 3; c++) {
      const car = new THREE.Group();
      const bogie = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.22, 2.05), trimMat);
      bogie.position.y = 0.46;
      // Wide-body lowered footwell floor (2.08m wide x 2.86m long, top at y=0.64) — zero foot clipping!
      const floor = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.14, 2.86), trimMat);
      floor.position.y = 0.57;
      const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.64, 2.82), carMat);
      leftWall.position.set(-1.0, 0.96, 0);
      const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.64, 2.82), carMat);
      rightWall.position.set(1.0, 0.96, 0);
      const centerDivider = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.46, 2.65), trimMat);
      centerDivider.position.set(0, 0.87, -0.05);
      const nose = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.56, 0.64), c === 0 ? accentRedMat : carMat);
      nose.position.set(0, 0.92, 1.44);
      car.add(bogie, floor, leftWall, rightWall, centerDivider, nose);

      // Build 2 rows x 2 side-by-side bucket seats (4 seats per car!) with individual OTSR safety harnesses!
      for (const rowZ of [0.38, -0.78]) {
        for (const seatX of [-0.46, 0.46]) {
          const seatCushion = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.24, 0.56), trimMat);
          seatCushion.position.set(seatX, 0.78, rowZ);
          const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.02, 0.16), accentRedMat);
          backrest.position.set(seatX, 1.38, rowZ - 0.34);
          car.add(seatCushion, backrest);

          // Individual Over-the-Shoulder U-shaped Safety Harness (双肩式 U 型安全压杠 + 安全带锁扣)
          for (const sx of [-0.18, 0.18]) {
            const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.46, 8), harnessPadMat);
            topBar.rotation.x = Math.PI / 2;
            topBar.position.set(seatX + sx, 1.82, rowZ - 0.08);
            const frontStrap = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.58, 8), harnessPadMat);
            frontStrap.rotation.x = 0.22;
            frontStrap.position.set(seatX + sx, 1.52, rowZ + 0.18);
            car.add(topBar, frontStrap);
          }
          const chestBar = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.52, 8), buckleMat);
          chestBar.rotation.z = Math.PI / 2;
          chestBar.position.set(seatX, 1.24, rowZ + 0.26);
          const beltStrap = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.32, 0.04), trimMat);
          beltStrap.position.set(seatX, 1.07, rowZ + 0.24);
          const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.10, 0.07), accentRedMat);
          buckle.position.set(seatX, 1.24, rowZ + 0.29);
          car.add(chestBar, beltStrap, buckle);
        }
      }

      // Player sits in Car #0 Front-Left (-0.46, 0.58, 0.38); Co-rider sits right beside in Front-Right (+0.46, 0.58, 0.38)!
      const seatSock = new THREE.Object3D();
      seatSock.name = `coaster-seat-socket-${c}`;
      seatSock.position.set(-0.46, 0.58, 0.38);
      car.add(seatSock);
      if (c === 0) {
        const companionSock = new THREE.Object3D();
        companionSock.name = "coaster-seat-socket-front-right";
        companionSock.position.set(0.46, 0.58, 0.38);
        car.add(companionSock);
        coasterCoRiderSockets.push(companionSock);
      }
      coasterGroup.add(car);
      coasterCars.push(car);
    }
    const coasterSeatSocket = coasterCars[0]!.getObjectByName("coaster-seat-socket-0")!;

    // Wind-rush speed streaks attached to Front Car #0 (visible when speed > 65 km/h!)
    const windStreaksGroup = new THREE.Group();
    const streakGeo = new THREE.BoxGeometry(0.03, 0.03, 2.4);
    const streakMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.48, depthWrite: false });
    const windStreakMeshes: THREE.Mesh[] = [];
    for (let i = 0; i < 12; i++) {
      const sm = new THREE.Mesh(streakGeo, streakMat);
      const ang = (i / 12) * Math.PI * 2;
      sm.position.set(Math.cos(ang) * 1.45, 1.4 + Math.sin(ang) * 0.75, (i % 4) * 1.5 - 2.0);
      windStreaksGroup.add(sm);
      windStreakMeshes.push(sm);
    }
    windStreaksGroup.visible = false;
    coasterCars[0]!.add(windStreaksGroup);

    return {
      origin: coasterOrigin, coasterGroup, coasterCurve, coasterCars, coasterSeatSocket,
      coasterCoRiderSockets, coasterCoRiderActors, windStreaksGroup, windStreakMeshes,
      cY, rampStartY, rampEnd, deckEdge, deckHeight, rampRun,
      replaceStationCanopy(model: THREE.Object3D) {
        coasterGroup.add(model);
        stationCanopy.visible = false;
        stationArchGlow.visible = false;
        for (const post of stationPosts) post.visible = false;
      },
      dispose() {
        const geometries = new Set<THREE.BufferGeometry>();
        const materials = new Set<THREE.Material>();
        const collect = (object: THREE.Object3D) => {
          if (object.name.startsWith("coaster-seat")) return;
          for (const child of object.children) collect(child);
          if (!(object instanceof THREE.Mesh)) return;
          geometries.add(object.geometry);
          for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
        };
        collect(coasterGroup);
        for (const geometry of geometries) geometry.dispose();
        for (const material of materials) material.dispose();
      },
    };
  };
  const shenzhenCoaster = buildCoaster(coasterOrigin, coasterPoints, 0xdc2626);
  let stationRequested = false;
  let scenicDisposed = false;
  const loadHappyValleyStation = () => {
    if (stationRequested) return;
    stationRequested = true;
    void createGLTFLoader().loadAsync("./models/world/landmarks/sz-bullet-coaster-station.glb").then(({ scene: model }) => {
      if (!scenicDisposed) {
        shenzhenCoaster.replaceStationCanopy(model);
      } else {
        model.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          obj.geometry.dispose();
          for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) mat.dispose();
        });
      }
    }).catch((error: unknown) => console.warn("[world2] Happy Valley station canopy unavailable:", error));
  };
  const regionalTrack = (points: [number, number, number][]) =>
    points.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  // Gameplay track profiles placed within the named park areas. Dimensions are estimates.
  const hongKongCoaster = buildCoaster(gbaEnu(22.235692, 114.172475), regionalTrack([
    [0, 2.2, 24], [0, 13, 6], [-7, 35, -28], [28, 13, -42],
    [51, 5, -12], [28, 24, 6], [10, 15, -12], [-24, 6, -1],
    [-36, 17, 25], [-17, 7, 43], [-6, 2.2, 30],
  ]), 0xfacc15);
  const guangzhouCoaster = buildCoaster(gbaEnu(23.004355, 113.326913), regionalTrack([
    [0, 2.2, 24], [0, 15, 6], [2, 49, -26], [22, 54, -34],
    [28, 51, -31], [33, 6, -24], [58, 9, 2], [44, 27, 29],
    [19, 16, 44], [-18, 9, 36], [-10, 2.2, 27],
  ]), 0xea580c);
  // Zhuhai Chimelong Ocean Kingdom — Parrot Coaster (鹦鹉过山车, emerald green winged track!)
  const zhuhaiCoaster = buildCoaster(gbaEnu(22.0996, 113.5368), regionalTrack([
    [0, 2.2, 24], [0, 16, 4], [-4, 42, -24], [24, 38, -36],
    [42, 7, -14], [30, 24, 14], [12, 14, 32], [-20, 20, 22],
    [-32, 8, -4], [-16, 4, -18], [-6, 2.2, 16],
  ]), 0x10b981);
  const cDummy = new THREE.Object3D();
  const coasters = [shenzhenCoaster, hongKongCoaster, guangzhouCoaster, zhuhaiCoaster];
  let activeCoaster = shenzhenCoaster;

  // -------------------------------------------------------------------------
  // 2. 🎡 Bay Glory Ferris Wheel (42m Tall + 16 Glass Panoramic Gondolas)
  // -------------------------------------------------------------------------
  const bayGloryOrigin = ferrisOrigin;
  const buildFerrisWheel = (ferrisOrigin: { x: number; z: number }, radius: number, platformHeight: number, accent: number) => {
    const ferrisGroup = new THREE.Group();
    const fY = groundHeightAt(ferrisOrigin.x, ferrisOrigin.z);
    ferrisGroup.position.set(ferrisOrigin.x, fY + platformHeight, ferrisOrigin.z);
    root.add(ferrisGroup);

    const WHEEL_RADIUS = radius;
    const HUB_Y = radius + 3.5;
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.72, roughness: 0.25 });
    const neonRingMat = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.35,
      roughness: 0.2,
    });

    // A-frame support legs placed OUTSIDE the twin rims (z = ±3.2) and extended deep into the ground so legs NEVER float!
    const RIM_Z = 2.55; // Twin rims at z = -2.55 and z = +2.55 -> 5.1m wide bay, 0.85m clearance on each side of cabin!
    const extraDrop = Math.max(8, platformHeight + 6);
    const legLen = HUB_Y + 3.5 + extraDrop;
    const legTilt = 0.31;
    for (const sx of [-1, 1]) {
      for (const sz of [-3.35, 3.35]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.82, legLen, 10), wheelMat);
        // Keep top hub attachment exact while extending the lower foot down past ground datum
        leg.position.set(
          sx * (7.4 + Math.sin(legTilt) * extraDrop * 0.5),
          HUB_Y * 0.5 - Math.cos(legTilt) * extraDrop * 0.5,
          sz,
        );
        leg.rotation.z = sx * legTilt;
        ferrisGroup.add(leg);
        if (physics && ferrisOrigin !== bayGloryOrigin) {
          const footX = ferrisOrigin.x + sx * (7.4 + Math.sin(0.31) * HUB_Y * 0.5);
          const footY = fY + platformHeight;
          physics.markBuildingCollider(physics.world.createCollider(
            physics.rapier.ColliderDesc.cylinder(2.5, 0.85)
              .setTranslation(footX, footY + 2.5, ferrisOrigin.z + sz),
          ));
        }
      }
    }

    const wheelRotor = new THREE.Group();
    wheelRotor.position.set(0, HUB_Y, 0);
    ferrisGroup.add(wheelRotor);

    // Bay Glory Night Light Show Materials (dynamic RGB/cyan/gold/magenta breathing glow!)
    const innerNeonMat = new THREE.MeshStandardMaterial({
      color: 0xf472b6,
      emissive: 0xe879f9,
      emissiveIntensity: 1.8,
      roughness: 0.18,
      toneMapped: false,
    });
    const hubGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfbbf24,
      emissiveIntensity: 2.2,
      roughness: 0.15,
      toneMapped: false,
    });
    const ledBulbGeo = new THREE.SphereGeometry(0.24, 8, 6);
    const ledBulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });

    // Twin parallel outer & inner illuminated rims at z = ±RIM_Z (mathematically IMPOSSIBLE for rims or spokes to slice cabins!)
    for (const rz of [-RIM_Z, RIM_Z]) {
      const outerRim = new THREE.Mesh(new THREE.TorusGeometry(WHEEL_RADIUS, 0.34, 12, 64), neonRingMat);
      outerRim.position.z = rz;
      const innerRim = new THREE.Mesh(new THREE.TorusGeometry(WHEEL_RADIUS * 0.62, 0.20, 10, 48), innerNeonMat);
      innerRim.position.z = rz;
      const hubRing = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.24, 10, 32), hubGlowMat);
      hubRing.position.z = rz;
      wheelRotor.add(outerRim, innerRim, hubRing);
    }
    // Central glowing hub axle + soft additive night aura
    const hubCore = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, RIM_Z * 2 + 1.2, 16), hubGlowMat);
    hubCore.rotation.x = Math.PI / 2;
    wheelRotor.add(hubCore);

    // 72 GPU-instanced RGB LED rim pixel bulbs (36 per rim face -> 1 draw call!)
    const LED_PER_RIM = 36;
    const ferrisLedInst = new THREE.InstancedMesh(ledBulbGeo, ledBulbMat, LED_PER_RIM * 2);
    const ledDummy = new THREE.Object3D();
    const ledTmpColor = new THREE.Color();
    let ledIdx = 0;
    for (const rz of [-RIM_Z - 0.34, RIM_Z + 0.34]) {
      for (let li = 0; li < LED_PER_RIM; li++) {
        const a = (li / LED_PER_RIM) * Math.PI * 2;
        ledDummy.position.set(Math.cos(a) * WHEEL_RADIUS, Math.sin(a) * WHEEL_RADIUS, rz);
        ledDummy.rotation.set(0, 0, 0);
        ledDummy.scale.setScalar(1);
        ledDummy.updateMatrix();
        ferrisLedInst.setMatrixAt(ledIdx, ledDummy.matrix);
        ledTmpColor.setHSL((li / LED_PER_RIM + 0.55) % 1, 0.92, 0.66);
        ferrisLedInst.setColorAt(ledIdx, ledTmpColor);
        ledIdx++;
      }
    }
    ferrisLedInst.instanceMatrix.needsUpdate = true;
    if (ferrisLedInst.instanceColor) ferrisLedInst.instanceColor.needsUpdate = true;
    wheelRotor.add(ferrisLedInst);

    // Lightweight PBR glass & cabin materials (avoid heavy MeshPhysicalMaterial clearcoat overdraw!)
    const cabinMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      roughness: 0.14,
      metalness: 0.25,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const cabinRoofMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, metalness: 0.55, roughness: 0.28 });
    const benchMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65 });
    const tableGlowMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.55, roughness: 0.2 });
    const ferrisCabins: THREE.Group[] = [];
    const ferrisSeatSockets: THREE.Object3D[] = [];
    const ferrisCompanionActors: CharacterActor[] = [];
    const CABIN_COUNT = 12;

    // Batch all 12 spokes + 12 cross-axles into 2 InstancedMeshes (24 DC -> 2 DC)
    const spokeGeo = new THREE.CylinderGeometry(0.1, 0.1, WHEEL_RADIUS * 2, 6);
    const spokeInst = new THREE.InstancedMesh(spokeGeo, wheelMat, CABIN_COUNT);
    const axleGeo = new THREE.CylinderGeometry(0.09, 0.09, RIM_Z * 2, 8);
    axleGeo.rotateX(Math.PI / 2);
    const axleInst = new THREE.InstancedMesh(axleGeo, wheelMat, CABIN_COUNT);
    const instDummy = new THREE.Object3D();
    let spokeIdx = 0;

    // Share geometries across all 11 standard cabins
    const stdPodGeo = new THREE.SphereGeometry(1.38, 12, 8);
    const stdFloorGeo = new THREE.CylinderGeometry(1.38 * 0.78, 1.38 * 0.78, 0.14, 12);
    const stdBenchGeo = new THREE.TorusGeometry(1.38 * 0.56, 0.17, 6, 14);
    stdBenchGeo.rotateX(Math.PI / 2);
    const stdCapGeo = new THREE.CylinderGeometry(1.08, 1.35, 0.3, 10);
    const stdHangerGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.36, 6);

    for (let i = 0; i < CABIN_COUNT; i++) {
      const ang = (i / CABIN_COUNT) * Math.PI * 2;
      // Spokes sit strictly on the twin rim planes z = ±RIM_Z (never at z = 0!)
      if (i < CABIN_COUNT / 2) {
        for (const rz of [-RIM_Z, RIM_Z]) {
          instDummy.position.set(0, 0, rz);
          instDummy.rotation.set(0, 0, ang);
          instDummy.scale.set(1, 1, 1);
          instDummy.updateMatrix();
          spokeInst.setMatrixAt(spokeIdx++, instDummy.matrix);
        }
      }

      const cx = Math.cos(ang) * WHEEL_RADIUS;
      const cy = Math.sin(ang) * WHEEL_RADIUS;
      // Horizontal cross-axle spanning between the twin rims (z = -RIM_Z .. +RIM_Z)
      instDummy.position.set(cx, cy, 0);
      instDummy.rotation.set(0, 0, 0);
      instDummy.scale.set(1, 1, 1);
      instDummy.updateMatrix();
      axleInst.setMatrixAt(i, instDummy.matrix);

      // Cabin hangs cleanly at z = 0 between the twin rims with 0.85m clearance on BOTH sides!
      const cabin = new THREE.Group();
      cabin.position.set(cx, cy, 0);
      const podRadius = i === 0 ? 1.65 : 1.38;
      const pod = new THREE.Mesh(i === 0 ? new THREE.SphereGeometry(podRadius, 14, 10) : stdPodGeo, cabinMat);
      pod.scale.set(1.0, 1.06, 0.94);
      pod.position.y = -1.85;
      const floor = new THREE.Mesh(i === 0 ? new THREE.CylinderGeometry(podRadius * 0.78, podRadius * 0.78, 0.14, 14) : stdFloorGeo, benchMat);
      floor.position.y = -3.12;
      const benchRing = new THREE.Mesh(i === 0 ? new THREE.TorusGeometry(podRadius * 0.56, 0.17, 8, 18) : stdBenchGeo, benchMat);
      if (i === 0) benchRing.rotation.x = Math.PI / 2;
      benchRing.position.y = -2.76;
      const cap = new THREE.Mesh(stdCapGeo, cabinRoofMat);
      cap.position.y = -0.32;
      const hanger = new THREE.Mesh(stdHangerGeo, wheelMat);
      hanger.position.y = -0.14;
      // Sleek glowing LED accent ring under every gondola roof (iconic Shenzhen Bay Glory night silhouette!)
      const cabinGlowRing = new THREE.Mesh(
        new THREE.TorusGeometry(podRadius * 0.72, 0.055, 6, 18),
        i % 2 === 0 ? neonRingMat : innerNeonMat,
      );
      cabinGlowRing.rotation.x = Math.PI / 2;
      cabinGlowRing.position.y = -0.52;
      cabin.add(hanger, pod, floor, benchRing, cap, cabinGlowRing);

      if (i === 0) {
        const centerTable = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.2, 0.5, 12), tableGlowMat);
        centerTable.position.set(0, -2.82, 0);
        // Lightweight emissive ceiling lamp disc (ZERO dynamic PointLight shader overhead -> keeps 80+ FPS!)
        const ceilingLamp = new THREE.Mesh(
          new THREE.CylinderGeometry(0.42, 0.36, 0.08, 12),
          new THREE.MeshBasicMaterial({ color: 0xfff3d1, toneMapped: false }),
        );
        ceilingLamp.position.set(0, -0.52, 0);
        cabin.add(centerTable, ceilingLamp);
        // 4 exact-calibrated SeatSockets right on the bench ring (r=0.92, bench top y=-2.59 -> socket y=-3.14 so hips rest flush on cushion & feet on floor!)
        const seatDefs: [number, number, number, number][] = [
          [0, -3.14, 0.92, Math.PI],
          [-0.84, -3.14, -0.38, 1.15],
          [0.84, -3.14, -0.38, -1.15],
          [0, -3.14, -0.92, 0],
        ];
        for (let s = 0; s < seatDefs.length; s++) {
          const [sx, sy, sz, syaw] = seatDefs[s]!;
          const sock = new THREE.Object3D();
          sock.name = `ferris-seat-socket-${s}`;
          sock.position.set(sx, sy, sz);
          sock.rotation.y = syaw;
          cabin.add(sock);
          ferrisSeatSockets.push(sock);
        }
      }
      wheelRotor.add(cabin);
      ferrisCabins.push(cabin);
    }
    spokeInst.instanceMatrix.needsUpdate = true;
    axleInst.instanceMatrix.needsUpdate = true;
    wheelRotor.add(spokeInst, axleInst);

    return {
      origin: ferrisOrigin, fY, platformHeight, ferrisGroup, ferrisCabins, ferrisSeatSockets,
      ferrisCompanionActors, wheelRotor, neonRingMat, innerNeonMat, hubGlowMat,
      dispose() {
        const geometries = new Set<THREE.BufferGeometry>();
        const materials = new Set<THREE.Material>();
        const collect = (object: THREE.Object3D) => {
          if (object.name.startsWith("ferris-seat")) return;
          for (const child of object.children) collect(child);
          if (!(object instanceof THREE.Mesh)) return;
          geometries.add(object.geometry);
          for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
        };
        collect(ferrisGroup);
        for (const geometry of geometries) geometry.dispose();
        for (const material of materials) material.dispose();
      },
    };
  };
  const bayGlory = buildFerrisWheel(ferrisOrigin, 19.5, 0, 0x38bdf8);
  // OSM way 1255668347 and node 6322783386. The Xingzhong roof level is estimated.
  const shundeEye = buildFerrisWheel(gbaEnu(22.81894, 113.29795), 47.5, 0, 0xf43f5e);
  const xingzhongWheel = buildFerrisWheel(gbaEnu(22.52885, 113.36135), 42.5, 18, 0xec4899);
  // Guangzhou Canton Tower 460m Bubble Sky-Wheel & Macau Tower 338m Sky-Wheel at real city GPS!
  const cantonBubbleWheel = buildFerrisWheel(gbaEnu(23.1064, 113.3251), 24.0, 6, 0xec4899);
  const macauSkyWheel = buildFerrisWheel(gbaEnu(22.1797, 113.5374), 22.0, 4, 0xf59e0b);
  const ferrisWheels = [bayGlory, shundeEye, xingzhongWheel, cantonBubbleWheel, macauSkyWheel];
  let activeFerris = bayGlory;

  // -------------------------------------------------------------------------
  // 2b. 🎫 3D 景区售票厅 + 美团/微信/支付宝扫码立牌 + 蛇形排队通道 + 自动验票闸机
  //     同一套闸机可以落在欢乐港湾，也可以落在世界之窗塔前广场。
  // -------------------------------------------------------------------------
  interface ScenicTicketPlaza {
    id: "ferris" | "wow" | "coaster" | "disney" | "hengqin" | "ocean-park" | "chimelong-paradise" | "zhuhai-parrot" | "shunde" | "xingzhong" | "canton" | "macau-sky";
    group: THREE.Group;
    scanBeam: THREE.Mesh;
    flapL: THREE.Group;
    flapR: THREE.Group;
    ledMat: THREE.MeshStandardMaterial;
    clerkSocket: THREE.Object3D;
    queueSlots: [number, number][];
    clerk: CharacterActor | null;
    tourists: { actor: CharacterActor; baseX: number; baseZ: number }[];
  }

  const makeTicketSignTex = (title: string, sub: string, bg: string, accent: string): THREE.CanvasTexture => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 512, 128);
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, 512, 8);
      ctx.fillRect(0, 120, 512, 8);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 36px system-ui, 'PingFang SC', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(title, 256, 56);
      ctx.fillStyle = accent;
      ctx.font = "bold 22px system-ui, 'PingFang SC', sans-serif";
      ctx.fillText(sub, 256, 98);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

  const makeQrStandTex = (): THREE.CanvasTexture => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, 256, 128);
      // 3 columns: Meituan Yellow, WeChat Green, Alipay Blue
      const cols = [
        { x: 6, color: "#facc15", label: "美团核销" },
        { x: 90, color: "#22c55e", label: "微信支付" },
        { x: 174, color: "#0ea5e9", label: "支付宝" },
      ];
      for (const col of cols) {
        ctx.fillStyle = col.color;
        ctx.fillRect(col.x, 8, 76, 26);
        ctx.fillStyle = col.color === "#facc15" ? "#0f172a" : "#ffffff";
        ctx.font = "bold 14px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(col.label, col.x + 38, 26);
        // Mini QR pattern
        ctx.fillStyle = "#0f172a";
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 2;
        ctx.strokeRect(col.x + 12, 42, 52, 52);
        for (let r = 0; r < 5; r++) {
          for (let k = 0; k < 5; k++) {
            if ((r + k * 3 + col.x) % 2 === 0) {
              ctx.fillRect(col.x + 16 + k * 9, 46 + r * 9, 6, 6);
            }
          }
        }
        ctx.fillStyle = "#475569";
        ctx.font = "11px system-ui, sans-serif";
        ctx.fillText("扫码出票", col.x + 38, 114);
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

  const boothBodyMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.45,
    metalness: 0.35,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const boothGlassMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, roughness: 0.12, metalness: 0.2, transparent: true, opacity: 0.34, depthWrite: false });
  const counterMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.32, metalness: 0.1 });
  const steelGateMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.78, roughness: 0.26 });
  const postMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.82, roughness: 0.22 });
  const beltMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6 });
  const qrStandTex = makeQrStandTex();
  const postGeo = new THREE.CylinderGeometry(0.045, 0.055, 0.96, 8);
  const beltGeo = new THREE.BoxGeometry(1, 0.06, 0.03);
  const queueSlots: [number, number][] = [
    [0.0, 9.2],
    [0.15, 10.6],
    [-0.1, 12.0],
  ];

  const queueBarriers: { group: THREE.Group; x: number; z: number; yaw: number; length: number }[] = [];
  const ticketBooths: { floor: THREE.Mesh; counter: THREE.Mesh; roof: THREE.Mesh }[] = [];
  const buildTicketPlaza = (
    id: ScenicTicketPlaza["id"],
    origin: { x: number; y: number; z: number },
    title: string,
    accentCss: string,
    trimHex: number,
    trimEmissive: number,
  ): ScenicTicketPlaza => {
    const group = new THREE.Group();
    group.name = `${id}-ticket-hall-plaza`;
    group.position.set(origin.x, origin.y, origin.z);
    root.add(group);

    const boothGroup = new THREE.Group();
    boothGroup.position.set(-4.8, 0, 14.5);
    group.add(boothGroup);
    const boothTrimMat = new THREE.MeshStandardMaterial({ color: trimHex, emissive: trimEmissive, emissiveIntensity: 0.6, roughness: 0.25 });
    // True hollow ticket kiosk room (floor + front wainscot + left/right walls + back wall -> clerk stands naturally inside, ZERO solid-block clipping!)
    const boothFloor = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.14, 2.8), boothBodyMat);
    boothFloor.position.y = 0.08;
    const boothFrontWall = new THREE.Mesh(new THREE.BoxGeometry(5.0, 1.05, 0.22), boothBodyMat);
    boothFrontWall.position.set(0, 0.525, 1.29);
    const boothLeftWall = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.15, 2.8), boothBodyMat);
    boothLeftWall.position.set(-2.39, 1.575, 0);
    const boothRightWall = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.15, 2.8), boothBodyMat);
    boothRightWall.position.set(2.39, 1.575, 0);
    const boothCounter = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.12, 0.72), counterMat);
    boothCounter.position.set(0, 1.08, 1.42);
    const boothBack = new THREE.Mesh(new THREE.BoxGeometry(5.0, 3.15, 0.22), boothBodyMat);
    boothBack.position.set(0, 1.575, -1.29);
    const boothRoof = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.32, 3.6), boothBodyMat);
    boothRoof.position.set(0, 3.3, 0.15);
    const boothNeon = new THREE.Mesh(new THREE.BoxGeometry(5.64, 0.08, 3.64), boothTrimMat);
    boothNeon.position.set(0, 3.12, 0.15);
    const boothWindow = new THREE.Mesh(new THREE.BoxGeometry(4.56, 1.98, 0.06), boothGlassMat);
    boothWindow.position.set(0, 2.1, 1.32);
    const boothSign = new THREE.Mesh(
      new THREE.PlaneGeometry(4.8, 1.15),
      new THREE.MeshBasicMaterial({ map: makeTicketSignTex(title, "美团团购 · 微信 · 支付宝 扫码出票", "#0f172a", accentCss) }),
    );
    boothSign.position.set(0, 3.88, 1.82);
    const qrStand = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.46, 0.06),
      new THREE.MeshBasicMaterial({ map: qrStandTex }),
    );
    qrStand.position.set(0.85, 1.36, 1.56);
    qrStand.rotation.x = -0.18;
    boothGroup.add(
      boothFloor, boothFrontWall, boothLeftWall, boothRightWall,
      boothCounter, boothBack, boothRoof, boothNeon, boothWindow, boothSign, qrStand,
    );
    ticketBooths.push({ floor: boothFloor, counter: boothCounter, roof: boothRoof });
    const clerkSocket = new THREE.Object3D();
    clerkSocket.position.set(-0.35, 0.16, 0.15);
    boothGroup.add(clerkSocket);

    const stanchionPts: [number, number][] = [
      [-1.4, 15.4], [1.4, 15.4],
      [-1.4, 12.8], [1.4, 12.8],
      [-1.4, 10.2], [1.4, 10.2],
      [-1.4, 8.2], [1.4, 8.2],
    ];
    const postInst = new THREE.InstancedMesh(postGeo, postMat, stanchionPts.length);
    const qDummy = new THREE.Object3D();
    stanchionPts.forEach(([px, pz], idx) => {
      qDummy.position.set(px, 0.48, pz);
      qDummy.rotation.set(0, 0, 0);
      qDummy.scale.set(1, 1, 1);
      qDummy.updateMatrix();
      postInst.setMatrixAt(idx, qDummy.matrix);
    });
    postInst.instanceMatrix.needsUpdate = true;
    group.add(postInst);
    const beltPairs: [number, number][] = [
      [0, 2], [1, 3], [2, 4], [3, 5], [4, 6], [5, 7],
    ];
    const beltInst = new THREE.InstancedMesh(beltGeo, beltMat, beltPairs.length);
    beltPairs.forEach(([aIdx, bIdx], idx) => {
      const [ax, az] = stanchionPts[aIdx]!;
      const [bx, bz] = stanchionPts[bIdx]!;
      const len = Math.hypot(bx - ax, bz - az);
      qDummy.position.set((ax + bx) * 0.5, 0.84, (az + bz) * 0.5);
      qDummy.rotation.set(0, Math.atan2(-(bz - az), bx - ax), 0);
      qDummy.scale.set(len, 1, 1);
      qDummy.updateMatrix();
      beltInst.setMatrixAt(idx, qDummy.matrix);
      queueBarriers.push({ group, x: qDummy.position.x, z: qDummy.position.z, yaw: qDummy.rotation.y, length: len });
    });
    beltInst.instanceMatrix.needsUpdate = true;
    group.add(beltInst);

    const turnstileGroup = new THREE.Group();
    turnstileGroup.position.set(0, 0, 7.6);
    group.add(turnstileGroup);
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    const flapMat = new THREE.MeshStandardMaterial({
      color: trimHex,
      emissive: trimEmissive,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.55,
      roughness: 0.15,
    });
    for (const sx of [-0.95, 0.95]) {
      const ped = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.04, 1.45), steelGateMat);
      ped.position.set(sx, 0.52, 0);
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.24), ledMat);
      led.position.set(sx, 1.07, 0.42);
      turnstileGroup.add(ped, led);
    }
    const scanPad = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.03, 0.18),
      new THREE.MeshBasicMaterial({ color: 0x22c55e }),
    );
    scanPad.position.set(0.95, 1.06, 0.12);
    const scanBeam = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 0.55, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }),
    );
    scanBeam.position.set(0.95, 1.34, 0.12);
    scanBeam.rotation.x = Math.PI;
    scanBeam.visible = false;
    const flapL = new THREE.Group();
    flapL.position.set(-0.78, 0.56, 0);
    const flapLMesh = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.68, 0.04), flapMat);
    flapLMesh.position.x = 0.36;
    flapL.add(flapLMesh);
    const flapR = new THREE.Group();
    flapR.position.set(0.78, 0.56, 0);
    const flapRMesh = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.68, 0.04), flapMat);
    flapRMesh.position.x = -0.36;
    flapR.add(flapRMesh);
    const gateArch = new THREE.Mesh(
      new THREE.PlaneGeometry(3.1, 0.72),
      new THREE.MeshBasicMaterial({
        map: makeTicketSignTex("扫码验票闸机 · 检票口", "请持美团/微信/实体门票刷码进站", "#0f172a", "#22c55e"),
        side: THREE.DoubleSide,
      }),
    );
    gateArch.position.set(0, 2.75, 0);
    for (const sx of [-1.45, 1.45]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 2.75, 8), steelGateMat);
      pillar.position.set(sx, 1.375, 0);
      turnstileGroup.add(pillar);
    }
    turnstileGroup.add(scanPad, scanBeam, flapL, flapR, gateArch);
    return {
      id,
      group,
      scanBeam,
      flapL,
      flapR,
      ledMat,
      clerkSocket,
      queueSlots,
      clerk: null,
      tourists: [],
    };
  };

  const ferrisPlaza = buildTicketPlaza(
    "ferris",
    { x: ferrisOrigin.x, y: bayGlory.fY, z: ferrisOrigin.z },
    "湾区之光 · 售票厅",
    "#38bdf8",
    0x38bdf8,
    0x0284c7,
  );
  const wowGate = { x: WOW_MAIN_GATE.x, z: WOW_MAIN_GATE.z + 7.2 };
  const wowPlaza = buildTicketPlaza(
    "wow",
    { x: wowGate.x, y: groundHeightAt(wowGate.x, wowGate.z), z: wowGate.z },
    "世界之窗 · 售票厅",
    "#f59e0b",
    0xf59e0b,
    0xd97706,
  );
  // North gate on Shennan: the queue is toward the road, and the turnstile opens south into the park.
  wowPlaza.group.rotation.y = Math.PI;
  const buildCoasterPlaza = (id: ScenicTicketPlaza["id"], coaster: typeof shenzhenCoaster, label: string, color: number) => {
    const { x, z } = coaster.origin;
    return buildTicketPlaza(id, { x, y: groundHeightAt(x, z + 37), z: z + 37 }, label, "#facc15", color, 0x854d0e);
  };
  const coasterPlaza = buildCoasterPlaza("coaster", shenzhenCoaster, "欢乐谷 · 雪域雄鹰售票厅", 0xca8a04);
  const oceanParkPlaza = buildCoasterPlaza("ocean-park", hongKongCoaster, "海洋公園 · 動感快車", 0x0e7490);
  const chimelongPlaza = buildCoasterPlaza("chimelong-paradise", guangzhouCoaster, "长隆欢乐世界 · 过山车", 0xc2410c);
  const zhuhaiParrotPlaza = buildCoasterPlaza("zhuhai-parrot", zhuhaiCoaster, "珠海长隆 · 鹦鹉过山车", 0x059669);
  // This is the ride entrance inside Fantasyland, separate from the resort's main gate.
  const disneyPlazaZ = disneyOrigin.z + 14;
  const disneyPlaza = buildTicketPlaza(
    "disney",
    { x: disneyOrigin.x, y: groundHeightAt(disneyOrigin.x, disneyPlazaZ), z: disneyPlazaZ },
    "幻想世界 · 灰姑娘旋转木马",
    "#f9a8d4",
    0x9d174d,
    0x831843,
  );
  // OSM way 320028435 anchors the show. The in-game viewing area is on the north bank.
  const hengqinLake = gbaEnu(22.10023, 113.52924);
  const hengqinViewZ = hengqinLake.z - 110;
  const hengqinPlazaZ = hengqinViewZ - 13;
  const hengqinPlaza = buildTicketPlaza(
    "hengqin",
    { x: hengqinLake.x, y: groundHeightAt(hengqinLake.x, hengqinPlazaZ), z: hengqinPlazaZ },
    "長隆海洋王國 · 橫琴海",
    "#67e8f9",
    0x0e7490,
    0x155e75,
  );
  hengqinPlaza.group.rotation.y = Math.PI;
  const buildRegionalFerrisPlaza = (id: "shunde" | "xingzhong" | "canton" | "macau-sky", wheel: typeof bayGlory, label: string, color: number) => {
    const { x, z } = wheel.origin;
    return buildTicketPlaza(id, { x, y: groundHeightAt(x, z + 14), z: z + 14 }, label, "#f9a8d4", color, 0x9d174d);
  };
  const shundePlaza = buildRegionalFerrisPlaza("shunde", shundeEye, "顺德欢乐海岸 · 顺德眼", 0xe11d48);
  const xingzhongPlaza = buildRegionalFerrisPlaza("xingzhong", xingzhongWheel, "兴中广场 · 缤纷幻彩摩天轮", 0xdb2777);
  const cantonPlaza = buildRegionalFerrisPlaza("canton", cantonBubbleWheel, "广州塔 · 460m 泡泡舱", 0xec4899);
  const macauSkyPlaza = buildRegionalFerrisPlaza("macau-sky", macauSkyWheel, "澳门旅游塔 · 高空观光舱", 0xd97706);
  const ticketPlazas = [ferrisPlaza, shundePlaza, xingzhongPlaza, cantonPlaza, macauSkyPlaza, wowPlaza, coasterPlaza, oceanParkPlaza, chimelongPlaza, zhuhaiParrotPlaza, disneyPlaza, hengqinPlaza];
  root.updateMatrixWorld(true);
  if (physics) {
    const transform = new THREE.Object3D();
    for (const barrier of queueBarriers) {
      const point = scenicPlazaPoint(barrier.group, barrier.x, barrier.z);
      transform.position.set(point.x, barrier.group.position.y, point.z);
      transform.rotation.y = barrier.group.rotation.y + barrier.yaw;
      transform.scale.x = barrier.length;
      addScenicWallCollider(physics, transform, 0.87, 0.09);
    }
  }
  const ticketBoothBounds = ticketBooths.flatMap(({ floor, counter, roof }) => {
    const bodyBounds = new THREE.Box3().setFromObject(floor);
    const roofBounds = new THREE.Box3().setFromObject(roof);
    bodyBounds.max.y = roofBounds.min.y;
    return [
      { bounds: bodyBounds, blocksGround: true },
      { bounds: new THREE.Box3().setFromObject(counter), blocksGround: true },
      { bounds: roofBounds, blocksGround: false },
    ];
  });
  const stationDeckBounds = coasterStationDecks.map((deck) => new THREE.Box3().setFromObject(deck));
  let activePlaza: ScenicTicketPlaza = ferrisPlaza;

  // -------------------------------------------------------------------------
  // 3. 🗼 Window of the World Outdoor Mini-Wonders Plaza
  // -------------------------------------------------------------------------
  const worldWindowGroup = new THREE.Group();
  const wY = groundHeightAt(worldWindowOrigin.x, worldWindowOrigin.z);
  worldWindowGroup.position.set(worldWindowOrigin.x, wY, worldWindowOrigin.z);
  root.add(worldWindowGroup);

  // Replicas are pack100 GLBs at their own coordinates. This socket is the north lawn facing the 108 m tower.
  const wowViewSocket = new THREE.Object3D();
  wowViewSocket.name = "wow-view-socket";
  wowViewSocket.position.set(40, 0.2, -120);
  worldWindowGroup.add(wowViewSocket);
  const parkSign = new THREE.Mesh(
    new THREE.PlaneGeometry(6.4, 1.35),
    new THREE.MeshBasicMaterial({
      map: makeTicketSignTex("世界之窗 · 深南正门", "铁塔 108米 · 瀑布面宽 82米", "#1c1917", "#f59e0b"),
    }),
  );
  parkSign.position.set(0, 2.4, 20);
  wowPlaza.group.add(parkSign);

  // -------------------------------------------------------------------------
  // 3b. 🏔️ Real NASA SRTM 30m DEM Multi-Peak Mountains: 莲花山 (106m) & 梧桐山 (943.7m)
  const realLianhua = createRealSrtmMountain({
    id: "lianhuashan",
    name: "莲花山公园",
    centerLat: 22.5535,
    centerLon: 114.0585,
    spanM: 1200,
    segments: 84,
    heightScale: 0.72,
    trailWaypointsXZ: [
      [0, 360],
      [95, 250],
      [140, 110],
      [65, 20],
      [-55, -25],
      [0, 0],
    ],
  });
  const lianhuaY = groundHeightAt(lianhuaOrigin.x, lianhuaOrigin.z);
  realLianhua.group.position.set(lianhuaOrigin.x, lianhuaY, lianhuaOrigin.z);
  root.add(realLianhua.group);

  const realWutong = createRealSrtmMountain({
    id: "wutongshan",
    name: "梧桐山 · 鹏城第一峰",
    centerLat: 22.5762,
    centerLon: 114.2138,
    spanM: 1800,
    segments: 96,
    heightScale: 0.24,
    trailWaypointsXZ: [
      [-420, 680],
      [-260, 440],
      [-90, 260],
      [140, 120],
      [80, -40],
      [0, 0],
    ],
  });
  const wutongY = groundHeightAt(mountainOrigin.x, mountainOrigin.z);
  realWutong.group.position.set(mountainOrigin.x, wutongY, mountainOrigin.z);
  root.add(realWutong.group);
  const mountainColliders = new Map<THREE.Group, NonNullable<ReturnType<typeof addTerrainCollider>>>();
  const syncMountainCollider = (mountain: typeof realWutong) => {
    const geometry = mountain.terrainGeometry;
    if (!physics || !geometry?.index) return;
    const current = mountainColliders.get(mountain.group);
    if (current) {
      if (current.isEnabled() !== mountain.group.visible) current.setEnabled(mountain.group.visible);
      return;
    }
    if (!mountain.group.visible) return;
    const pos = geometry.getAttribute("position");
    const origin = mountain.group.getWorldPosition(new THREE.Vector3());
    const vertices = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      vertices[i * 3] = pos.getX(i) + origin.x;
      vertices[i * 3 + 1] = pos.getY(i) + origin.y;
      vertices[i * 3 + 2] = pos.getZ(i) + origin.z;
    }
    const collider = addTerrainCollider(physics, vertices, Uint32Array.from(geometry.index.array));
    if (collider) mountainColliders.set(mountain.group, collider);
  };


  // 3b-legacy: Mountain Peak Cable Car & Golden Sunrise Viewing Deck
  const mountainGroup = new THREE.Group();
  const mY = groundHeightAt(mountainOrigin.x, mountainOrigin.z);
  mountainGroup.position.set(mountainOrigin.x, mY, mountainOrigin.z);
  root.add(mountainGroup);

  const rockMat = new THREE.MeshStandardMaterial({ color: 0x525b66, roughness: 0.9, metalness: 0.05 });
  const deckWoodMat = new THREE.MeshStandardMaterial({ color: 0x9a6332, roughness: 0.68 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0xd6b083, roughness: 0.65 });

  // Blender-sculpted Lingnan granite-and-emerald mountain massif (replaces old green CylinderGeometry cone!)
  // Features organic multi-ridge relief, multi-lobe canopy foliage, a carved cableway valley along +Z (zero clipping!),
  // and a right-flank waterfall cliff gorge.
  const sculptedMtnHolder = new THREE.Group();
  sculptedMtnHolder.name = "gba-lingnan-mountain-glb";
  mountainGroup.add(sculptedMtnHolder);
  // Layered foothill boulders & lush Lingnan shrub collar so the mountain blends organically into flat terrain
  const foothillCanopyMat = new THREE.MeshStandardMaterial({ color: 0x2f6b3c, roughness: 0.85 });
  const foothillBoulderGeo = new THREE.DodecahedronGeometry(3.2, 1);
  const foothillShrubGeo = new THREE.IcosahedronGeometry(2.6, 1);
  for (let fi = 0; fi < 16; fi++) {
    const ang = (fi / 16) * Math.PI * 2;
    // Leave clear valley opening around +Z cableway boarding corridor
    if (Math.cos(ang) > 0.72 && Math.abs(Math.sin(ang)) < 0.42) continue;
    const rad = 31 + (fi % 3) * 3.8;
    const fx = Math.sin(ang) * rad;
    const fz = Math.cos(ang) * rad;
    const boulder = new THREE.Mesh(foothillBoulderGeo, rockMat);
    boulder.position.set(fx, 1.1, fz);
    boulder.scale.set(1.4 + (fi % 3) * 0.35, 0.55 + (fi % 2) * 0.25, 1.2 + ((fi + 1) % 3) * 0.3);
    boulder.rotation.y = ang * 1.7;
    const shrub = new THREE.Mesh(foothillShrubGeo, foothillCanopyMat);
    shrub.position.set(fx * 1.08, 1.65, fz * 1.08);
    shrub.scale.set(1.25, 0.78, 1.25);
    mountainGroup.add(boulder, shrub);
  }
  if (typeof window !== "undefined") {
    createGLTFLoader().load(
      "./models/world/scenic/gba-lingnan-mountain.glb?v=1",
      (gltf) => {
        gltf.scene.traverse((c) => {
          if ((c as THREE.Mesh).isMesh) {
            c.castShadow = false;
            c.receiveShadow = true;
          }
        });
        sculptedMtnHolder.add(gltf.scene);
      },
      undefined,
      (err) => console.warn("[world2] Failed to load gba-lingnan-mountain.glb:", err),
    );
  }
  // Animated 3D Scenic Cliffside Waterfall + Turquoise Plunge Pool + Flowing Stream in the right-flank gorge
  const scenicWaterfall = createScenicWaterfall(21.5, 5.6);
  scenicWaterfall.group.position.set(16.5, 0.0, 20.5);
  scenicWaterfall.group.rotation.y = 0.28;
  mountainGroup.add(scenicWaterfall.group);

  // Wooden panoramic summit sunrise viewing deck with safety railings
  const summitDeck = new THREE.Mesh(new THREE.CylinderGeometry(10.2, 10.6, 0.55, 24), deckWoodMat);
  summitDeck.position.set(0, 34.2, 0);
  const deckRail = new THREE.Mesh(new THREE.TorusGeometry(9.8, 0.08, 8, 32), railMat);
  deckRail.rotation.x = Math.PI / 2;
  deckRail.position.set(0, 35.4, 0);
  // Monumental "鹏城第一峰" summit boulder placed to the front-left of the viewing deck (never behind camera!)
  const peakBoulder = new THREE.Mesh(new THREE.DodecahedronGeometry(1.65, 1), rockMat);
  peakBoulder.scale.set(1.1, 1.35, 0.75);
  peakBoulder.position.set(-5.8, 35.6, -5.2);
  // Multi-layered glowing Golden Sunrise Cloud Sea (云海) floating below the summit
  const cloudSea1 = new THREE.Mesh(
    new THREE.RingGeometry(13, 68, 36),
    new THREE.MeshBasicMaterial({ color: 0xfef3c7, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false }),
  );
  cloudSea1.rotation.x = -Math.PI / 2;
  cloudSea1.position.y = 26.5;
  const cloudSea2 = new THREE.Mesh(
    new THREE.RingGeometry(16, 54, 32),
    new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }),
  );
  cloudSea2.rotation.x = -Math.PI / 2;
  cloudSea2.position.y = 29.2;
  const sunriseOrb = new THREE.Mesh(
    new THREE.SphereGeometry(7.5, 20, 16),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24 }),
  );
  sunriseOrb.position.set(0, 44, -95);
  const sunriseHalo = new THREE.Mesh(
    new THREE.SphereGeometry(13.5, 16, 14),
    new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.34, depthWrite: false }),
  );
  sunriseHalo.position.copy(sunriseOrb.position);
  mountainGroup.add(summitDeck, deckRail, peakBoulder, cloudSea1, cloudSea2, sunriseOrb, sunriseHalo);

  // Winding hiking trail spline from mountain base up to summit viewing deck
  const mountainTrail = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.6, 42),
    new THREE.Vector3(24, 9.5, 24),
    new THREE.Vector3(26, 18.0, -6),
    new THREE.Vector3(8, 26.5, -20),
    new THREE.Vector3(-12, 32.0, -4),
    new THREE.Vector3(0, 34.55, 2.5),
  ]);
  const trailRibbon = new THREE.Mesh(
    new THREE.TubeGeometry(mountainTrail, 64, 0.72, 6, false),
    new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.9 }),
  );
  mountainGroup.add(trailRibbon);
  const hikeSurfaceRay = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 2);
  const hikeSurfaces = [trailRibbon, summitDeck];

  // 3c. 🚠 High-Clearance Catenary Aerial Cable Car (zero terrain/pylon clipping + wide-portal Blender tower + return cabin!)
  const cableStart = new THREE.Vector3(0, 4.6, 48.0);
  const cableEnd = new THREE.Vector3(0, 36.2, 8.8);
  const cableCurve = new THREE.CatmullRomCurve3([
    cableStart,
    new THREE.Vector3(0, 14.8, 36.0),
    new THREE.Vector3(0, 26.2, 23.0),
    cableEnd,
  ], false, "centripetal", 0.5);
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.85, roughness: 0.25 });
  // Overhead track & haul wires suspended +1.95m above cabin center (aligned with hanger grip, never slicing the cabin!)
  const liftCurve = (xOff: number, yOff: number) =>
    new THREE.CatmullRomCurve3(
      cableCurve.getPoints(16).map((p) => new THREE.Vector3(p.x + xOff, p.y + yOff, p.z)),
    );
  const cableLine = new THREE.Mesh(new THREE.TubeGeometry(liftCurve(0, 1.95), 32, 0.08, 8, false), cableMat);
  const cableHaulLine = new THREE.Mesh(new THREE.TubeGeometry(liftCurve(-2.6, 1.95), 32, 0.065, 8, false), cableMat);
  // Wide-portal Blender steel cableway support tower (legs at X=±4.2m — cabin glides cleanly through center portal!)
  const pylonGroup = new THREE.Group();
  const midPt = cableCurve.getPointAt(0.50);
  pylonGroup.position.set(0, 0, midPt.z);
  const pylonScaleY = (midPt.y + 2.15) / 22.0;
  pylonGroup.scale.set(1, pylonScaleY, 1);
  if (typeof window !== "undefined") {
    createGLTFLoader().load(
      "./models/world/scenic/gba-cable-pylon.glb?v=1",
      (gltf) => {
        gltf.scene.traverse((c) => {
          if ((c as THREE.Mesh).isMesh) {
            c.castShadow = false;
            c.receiveShadow = true;
          }
        });
        pylonGroup.add(gltf.scene);
      },
      undefined,
      (err) => console.warn("[world2] Failed to load gba-cable-pylon.glb:", err),
    );
  }
  mountainGroup.add(cableHaulLine, pylonGroup);
  // Blender Double-Eave Hexagonal Lingnan Viewing Pavilion (岭南重檐六角观景亭)
  const pavGroup = new THREE.Group();
  pavGroup.position.set(5.4, 34.35, -4.8);
  if (typeof window !== "undefined") {
    createGLTFLoader().load(
      "./models/world/scenic/gba-lingnan-pavilion.glb?v=1",
      (gltf) => {
        gltf.scene.traverse((c) => {
          if ((c as THREE.Mesh).isMesh) {
            c.castShadow = false;
            c.receiveShadow = true;
          }
        });
        pavGroup.add(gltf.scene);
      },
      undefined,
      (err) => console.warn("[world2] Failed to load gba-lingnan-pavilion.glb:", err),
    );
  }
  mountainGroup.add(pavGroup);

  // Tian Tan Big Buddha 1:1 Sculpted Monument on Summit Deck (shown for Ngong Ping 360)
  const buddhaSummitGroup = new THREE.Group();
  buddhaSummitGroup.name = "ngong-ping-big-buddha-summit";
  buddhaSummitGroup.position.set(-1.5, 34.4, -7.5);
  buddhaSummitGroup.visible = false;
  if (typeof window !== "undefined") {
    createGLTFLoader().load(
      "./models/world/landmarks/pack100/hk-big-buddha.glb?v=1",
      (gltf) => {
        gltf.scene.scale.setScalar(0.55);
        gltf.scene.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            child.castShadow = false;
            child.receiveShadow = true;
          }
        });
        buddhaSummitGroup.add(gltf.scene);
      },
      undefined,
      (err) => console.warn("[world2] Failed to load hk-big-buddha.glb on summit:", err),
    );
  }
  mountainGroup.add(buddhaSummitGroup);

  const cableCabin = new THREE.Group();
  const cableSeatSocket = new THREE.Object3D();
  cableSeatSocket.name = "cable-seat-socket";
  // Seat rider cleanly inside the panoramic cable car cabin (feet/knees above floor, no clipping)
  cableSeatSocket.position.set(0, -0.58, 0.12);
  cableCabin.add(cableSeatSocket);
  if (typeof window !== "undefined") {
    createGLTFLoader().load(
      "./models/world/vehicles/gba-panoramic-cable-car.glb?v=1",
      (gltf) => {
        gltf.scene.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            child.castShadow = false;
            child.receiveShadow = true;
            const mats = Array.isArray((child as THREE.Mesh).material)
              ? ((child as THREE.Mesh).material as THREE.Material[])
              : [(child as THREE.Mesh).material as THREE.Material];
            for (const m of mats) {
              if (/glass|window/i.test(m.name || child.name)) {
                const std = m as THREE.MeshStandardMaterial;
                std.transparent = true;
                std.opacity = 0.30;
                std.depthWrite = false;
                std.roughness = 0.08;
                std.needsUpdate = true;
              }
            }
          }
        });
        cableCabin.add(gltf.scene);
        // Counter-moving ambient return cabin on the parallel -2.6m haul lane
        const returnClone = gltf.scene.clone(true);
        cableReturnCabin.add(returnClone);
      },
      undefined,
      (err) => console.warn("[world2] Failed to load gba-panoramic-cable-car.glb:", err),
    );
  }
  const cableReturnCabin = new THREE.Group();
  cableReturnCabin.position.copy(cableEnd).add(new THREE.Vector3(-2.6, 0, 0));
  cableCabin.position.copy(cableStart);
  mountainGroup.add(cableLine, cableCabin, cableReturnCabin);

  // 3d. 🪂 62m Sculpted High-Altitude Bungee & Drop Tower (Blender Draco GLB + Real Elastic Bungee Cord!)
  const bungeeTowerGroup = new THREE.Group();
  const bY = groundHeightAt(bungeeOrigin.x, bungeeOrigin.z);
  bungeeTowerGroup.position.set(bungeeOrigin.x, bY, bungeeOrigin.z);
  if (typeof window !== "undefined") {
    createGLTFLoader().load(
      "./models/world/vehicles/gba-skyjump-tower-deck.glb?v=1",
      (gltf) => {
        gltf.scene.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            child.castShadow = false;
            child.receiveShadow = true;
          }
        });
        bungeeTowerGroup.add(gltf.scene);
      },
      undefined,
      (err) => console.warn("[world2] Failed to load gba-skyjump-tower-deck.glb:", err),
    );
  }
  // Real dynamic stretching elastic bungee cord (anchored at gantry tip z=7.2, y=64.5)
  const bungeeCordMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 1, 8),
    new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.52 }),
  );
  bungeeCordMesh.position.set(0, 62.0, 7.2);
  bungeeCordMesh.visible = false;
  bungeeTowerGroup.add(bungeeCordMesh);
  root.add(bungeeTowerGroup);

  // 3e. 🚢 Real 32m Sculpted Multi-Deck Luxury Cruise Ship (Blender Draco PBR GLB + 实景海湾航线 + 同船游客)
  const cruiseGroup = new THREE.Group();
  cruiseGroup.name = "gba-luxury-cruise-ship";
  root.add(cruiseGroup);

  let radarBar: THREE.Object3D = new THREE.Object3D();
  let pennantFlag: THREE.Object3D | null = null;
  let cruiseModel: THREE.Group | null = null;
  let cruiseModelRequested = false;
  const disposeCruiseModel = (model: THREE.Group) => {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    model.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      geometries.add(child.geometry);
      for (const material of Array.isArray(child.material) ? child.material : [child.material]) materials.add(material);
    });
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    model.removeFromParent();
  };
  const loadCruiseModel = () => {
    if (typeof window === "undefined" || cruiseModelRequested || scenicDisposed) return;
    cruiseModelRequested = true;
    void createGLTFLoader().loadAsync("./models/world/vehicles/gba-luxury-cruise-ship.glb?v=2").then(async ({ scene: model }) => {
      if (scenicDisposed) {
        disposeCruiseModel(model);
        return;
      }
      model.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        child.castShadow = false;
        child.receiveShadow = true;
      });
      if (warmObject) await new Promise<void>((ready) => warmObject(model, ready));
      if (scenicDisposed) {
        disposeCruiseModel(model);
        return;
      }
      radarBar = model.getObjectByName("RadarScanner") ?? radarBar;
      pennantFlag = model.getObjectByName("NauticalPennant") ?? null;
      cruiseModel = model;
      cruiseGroup.add(model);
    }).catch((error) => console.warn("[world2] Failed to load cruise model:", error));
  };

  // Animated 3D Heavy Steel Bow Anchor + Chain + Water Splash Ring (starboard bow hawsepipe)
  const anchorSteelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.82, roughness: 0.32 });
  const anchorChain = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.0, 8), anchorSteelMat);
  anchorChain.position.set(1.52, 1.8, 14.2);
  const anchorHead = new THREE.Group();
  anchorHead.position.set(1.52, 1.65, 14.2);
  const anchorShank = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 1.1, 10), anchorSteelMat);
  const anchorFluke = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.10, 8, 16, Math.PI), anchorSteelMat);
  anchorFluke.rotation.z = Math.PI;
  anchorFluke.position.y = -0.35;
  anchorHead.add(anchorShank, anchorFluke);
  const anchorSplash = new THREE.Mesh(
    new THREE.RingGeometry(0.45, 1.35, 24),
    new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false }),
  );
  anchorSplash.rotation.x = -Math.PI / 2;
  anchorSplash.position.set(1.52, 0.16, 14.2);
  cruiseGroup.add(anchorChain, anchorHead, anchorSplash);

  // Illuminated Cruise Ship Nameboards on Port & Starboard Sides
  const cruiseSignTex = makeTicketSignTex("湾区之星 · 豪华观光游轮", "BAY STAR LUXURY CRUISE · 双层全景甲板", "#0f172a", "#facc15");
  for (const side of [-1, 1]) {
    const board = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 0.95), new THREE.MeshBasicMaterial({ map: cruiseSignTex }));
    board.position.set(side * 3.92, 1.65, 0.5);
    board.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    cruiseGroup.add(board);
  }

  // Animated twin white foam wake trails behind the stern
  const wakeMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.52, side: THREE.DoubleSide, depthWrite: false });
  const wakeL = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 24), wakeMat);
  wakeL.rotation.x = -Math.PI / 2;
  wakeL.rotation.z = 0.20;
  wakeL.position.set(-2.8, 0.14, -20.5);
  const wakeR = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 24), wakeMat);
  wakeR.rotation.x = -Math.PI / 2;
  wakeR.rotation.z = -0.20;
  wakeR.position.set(2.8, 0.14, -20.5);

  // Player Panoramic Deck Socket (standing on the wide open upper teak sun deck!)
  const cruiseSeatSocket = new THREE.Object3D();
  cruiseSeatSocket.name = "cruise-deck-socket";
  cruiseSeatSocket.position.set(0, 5.05, 1.4);

  // Player Illuminated Interior Lounge Cabin Socket (seated on plush velvet sofa booth facing panoramic window!)
  const cruiseCabinSocket = new THREE.Object3D();
  cruiseCabinSocket.name = "cruise-cabin-socket";
  cruiseCabinSocket.position.set(-1.55, 2.84, 0.2);
  cruiseCabinSocket.rotation.y = Math.PI / 2;

  // Illuminated Interior Lounge Cabin Furnishings (visible inside cabin & through panoramic windows at night)
  const cruiseCabinGroup = new THREE.Group();
  cruiseCabinGroup.name = "cruise-interior-lounge";
  const cabinFloor = new THREE.Mesh(
    new THREE.BoxGeometry(5.2, 0.12, 12.2),
    new THREE.MeshStandardMaterial({ color: 0xf1ece1, roughness: 0.35, metalness: 0.1 }),
  );
  cabinFloor.position.set(0, 2.66, -0.8);
  const cabinCeilingLED = new THREE.Mesh(
    new THREE.BoxGeometry(3.8, 0.08, 10.6),
    new THREE.MeshBasicMaterial({ color: 0xfef3c7 }),
  );
  cabinCeilingLED.position.set(0, 4.68, -0.8);
  const boothMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.65 });
  const tableMat = new THREE.MeshStandardMaterial({ color: 0xd4a346, metalness: 0.65, roughness: 0.25 });
  const candleMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  for (const side of [-1.75, 1.75]) {
    for (const tz of [-3.4, -0.4, 2.6]) {
      const sofa = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.72, 1.75), boothMat);
      sofa.position.set(side, 3.08, tz);
      const tbl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 0.68, 14), tableMat);
      tbl.position.set(side * 0.58, 3.06, tz);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), candleMat);
      lamp.position.set(side * 0.58, 3.50, tz);
      cruiseCabinGroup.add(sofa, tbl, lamp);
    }
  }
  const cabinPointLight = new THREE.PointLight(0xffd27d, 0, 16);
  const cabinLightOffset = new THREE.Vector3(0, 4.35, -0.4);
  cruiseCabinGroup.add(cabinFloor, cabinCeilingLED);

  // Nighttime Deck & Hull Lighting Package (cyan-gold waterline LED ribbons, warm deck lights & bridge searchlight)
  const cruiseNightGroup = new THREE.Group();
  cruiseNightGroup.name = "cruise-night-lighting";
  cruiseNightGroup.visible = false;
  const hullRibbonMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const goldRibbonMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  for (const side of [-1, 1]) {
    const cyanRibbon = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 21.8), hullRibbonMat);
    cyanRibbon.position.set(side * 3.90, 1.05, -0.8);
    const goldRibbon = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 18.2), goldRibbonMat);
    goldRibbon.position.set(side * 3.04, 4.92, -1.0);
    cruiseNightGroup.add(cyanRibbon, goldRibbon);
  }
  const deckWarmLight = new THREE.PointLight(0xfde68a, 0, 22);
  const deckLightOffset = new THREE.Vector3(0, 7.6, -1.5);
  // Distance and night culling change intensity, keeping the world shader's
  // number of lights stable as the cruise ship or its cabin comes into view.
  scene.add(cabinPointLight, deckWarmLight);
  const searchlightBeam = new THREE.Mesh(
    new THREE.ConeGeometry(3.2, 26, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false }),
  );
  searchlightBeam.rotation.x = -Math.PI / 2 + 0.08;
  searchlightBeam.position.set(0, 6.2, 19.5);
  cruiseNightGroup.add(searchlightBeam);

  cruiseGroup.add(wakeL, wakeR, cruiseSeatSocket, cruiseCabinSocket, cruiseCabinGroup, cruiseNightGroup);
  cruiseGroup.position.set(pierOrigin.x, 0.08, pierOrigin.z - 26);

  // Fellow cruise passengers (3 diverse tourists standing on open deck railings, clear of the sun loungers!)
  const cruisePassengerSockets: THREE.Object3D[] = [];
  const cruisePassengerActors: CharacterActor[] = [];
  const cruisePaxPos: [number, number, number, number][] = [
    [-0.95, 5.05, 4.8, -0.45],
    [1.15, 5.05, 2.9, Math.PI * 0.42],
    [0.85, 5.05, -4.5, Math.PI * 0.62],
  ];
  for (const [px, py, pz, pyaw] of cruisePaxPos) {
    const s = new THREE.Object3D();
    s.position.set(px, py, pz);
    s.rotation.y = pyaw;
    cruiseGroup.add(s);
    cruisePassengerSockets.push(s);
  }
  const buildCruiseRoute = (origin: { x: number; z: number }, waterY: number) =>
    buildSafeCruiseRoute(origin, waterY, isWaterAt);
  let cruiseRoute = buildCruiseRoute(pierOrigin, 0.08);
  const initialCruisePt = cruiseRoute.getPointAt(0);
  cruiseGroup.position.set(initialCruisePt.x, 0.08, initialCruisePt.z);
  let activeCruiseWaterY = 0.08;
  let activeBungeeOrigin = { x: bungeeOrigin.x, z: bungeeOrigin.z };
  let activeBungeeBaseY = bY;
  let activeCableOrigin = { x: mountainOrigin.x, z: mountainOrigin.z };
  let activeCableBaseY = mY;

  // 3f. 🎆 Real Expanding Radial Particle-Burst Fireworks (320 Instanced Glowing Sparks -> 1 Draw Call!)
  const fireworksGroup = new THREE.Group();
  fireworksGroup.name = "scenic-fireworks";
  fireworksGroup.position.set(worldWindowOrigin.x, wY, worldWindowOrigin.z);
  fireworksGroup.visible = false;
  root.add(fireworksGroup);
  const hengqinViewSocket = new THREE.Object3D();
  const hengqinLakeY = groundHeightAt(hengqinLake.x, hengqinLake.z);
  const hengqinViewY = groundHeightAt(hengqinLake.x, hengqinViewZ);
  hengqinViewSocket.position.set(hengqinLake.x, hengqinViewY + 0.08, hengqinViewZ);
  root.add(hengqinViewSocket);
  let hengqinFireworks = false;
  const fwColors = [0xff2e63, 0xfacc15, 0x00f5ff, 0xc084fc, 0x4ade80, 0xfb923c];
  const FW_SHELLS = 10;
  const SPARKS_PER_SHELL = 32;
  const sparkGeo = new THREE.SphereGeometry(0.56, 8, 6);
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const fwSparkInst = new THREE.InstancedMesh(sparkGeo, sparkMat, FW_SHELLS * SPARKS_PER_SHELL);
  const fwShells: { phase: number; bx: number; by: number; bz: number; color: THREE.Color; dirs: THREE.Vector3[] }[] = [];
  for (let i = 0; i < FW_SHELLS; i++) {
    const col = new THREE.Color(fwColors[i % fwColors.length]!);
    const dirs: THREE.Vector3[] = [];
    for (let k = 0; k < SPARKS_PER_SHELL; k++) {
      // Fibonacci sphere radial burst directions
      const y = 1 - (k / (SPARKS_PER_SHELL - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = k * 2.3999632;
      dirs.push(new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r));
      fwSparkInst.setColorAt(i * SPARKS_PER_SHELL + k, col);
    }
    fwShells.push({
      phase: i * 0.21,
      bx: (i - 4.5) * 9.5,
      by: 36 + (i % 3) * 9.0,
      bz: -16 + (i % 2) * 10,
      color: col,
      dirs,
    });
  }
  if (fwSparkInst.instanceColor) fwSparkInst.instanceColor.needsUpdate = true;
  fireworksGroup.add(fwSparkInst);

  // 3f-2. ✨ 144-Drone Synchronized 3D Aerial Light Show Formation (1 InstancedMesh Draw Call!)
  // Smoothly morphs between 4 iconic formations above Window of the World Eiffel Tower:
  //   0: Glowing Eiffel Tower  1: Pulsing 3D Heart  2: Golden Bay Wave Ring  3: "GBA" Sky Letters
  const DRONE_COUNT = 144;
  const droneShowGroup = new THREE.Group();
  droneShowGroup.name = "scenic-drone-light-show";
  droneShowGroup.position.set(worldWindowOrigin.x, wY, worldWindowOrigin.z);
  droneShowGroup.visible = false;
  root.add(droneShowGroup);
  const droneShowInst = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.42, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
    DRONE_COUNT,
  );
  droneShowInst.frustumCulled = false;
  const droneFormations: Array<Array<[number, number, number]>> = [[], [], [], []];
  // Formation 0: Glowing Eiffel Tower silhouette (y = 32..68m, z = -22m)
  for (let i = 0; i < DRONE_COUNT; i++) {
    const t = i / (DRONE_COUNT - 1);
    const layerY = 30 + t * 38;
    const halfW = 16.5 * Math.pow(1 - t, 1.55) + 0.8;
    const side = i % 3 === 0 ? -1 : i % 3 === 1 ? 1 : 0;
    const x = side === 0 ? Math.sin(t * Math.PI * 10) * halfW * 0.65 : side * halfW;
    const z = -22 + Math.cos(i * 1.7) * 2.2;
    droneFormations[0]!.push([x, layerY, z]);
  }
  // Formation 1: Giant 3D Pulsing Heart
  for (let i = 0; i < DRONE_COUNT; i++) {
    const ring = i % 2 === 0 ? 1.0 : 0.68;
    const a = (i / DRONE_COUNT) * Math.PI * 2;
    const hx = 16 * Math.pow(Math.sin(a), 3) * 1.15 * ring;
    const hy = (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) * 1.12 * ring;
    droneFormations[1]!.push([hx, 49 + hy, -22 + (ring < 1 ? 2.4 : -1.2)]);
  }
  // Formation 2: Undulating Golden Bay Wave & Halo Ring
  for (let i = 0; i < DRONE_COUNT; i++) {
    const a = (i / DRONE_COUNT) * Math.PI * 2;
    const r = 16 + (i % 4) * 2.6;
    droneFormations[2]!.push([Math.cos(a) * r, 48 + Math.sin(a * 3) * 6.5 + ((i % 3) - 1) * 2.2, -22 + Math.sin(a) * 8.5]);
  }
  // Formation 3: Glowing "GBA" 3D Sky Letters
  const gbaGlyphs: Array<[number, number]> = [
    // G
    [-22, 10], [-25, 10], [-27, 8], [-27, 4], [-27, 0], [-25, -2], [-22, -2], [-20, 0], [-20, 4], [-23, 4],
    // B
    [-8, 10], [-8, 6], [-8, 2], [-8, -2], [-5, 10], [-2, 8], [-4, 5], [-1, 2], [-4, -2], [-6, 5],
    // A
    [12, -2], [14, 3], [16, 8], [18, 10], [20, 8], [22, 3], [24, -2], [15, 3], [18, 3], [21, 3],
  ];
  for (let i = 0; i < DRONE_COUNT; i++) {
    const g = gbaGlyphs[i % gbaGlyphs.length]!;
    const layer = Math.floor(i / gbaGlyphs.length);
    const jitterX = ((layer % 3) - 1) * 0.85;
    const jitterY = (Math.floor(layer / 3) - 0.5) * 0.85;
    droneFormations[3]!.push([g[0] + jitterX, 46 + g[1] * 1.35 + jitterY, -22 + (layer % 2) * 1.2]);
  }
  const droneShowCol = new THREE.Color();
  for (let i = 0; i < DRONE_COUNT; i++) {
    droneShowCol.setHSL((i / DRONE_COUNT) % 1, 0.95, 0.65);
    droneShowInst.setColorAt(i, droneShowCol);
  }
  if (droneShowInst.instanceColor) droneShowInst.instanceColor.needsUpdate = true;
  droneShowGroup.add(droneShowInst);

  // 3g. 🏰 Hong Kong Disneyland — Castle of Magical Dreams + Spinning 3D Carousel (大屿山 1:1 GPS!)
  const disneyGroup = new THREE.Group();
  disneyGroup.name = "hk-disneyland-castle-plaza";
  const dY = groundHeightAt(disneyOrigin.x, disneyOrigin.z);
  disneyGroup.position.set(disneyOrigin.x, dY, disneyOrigin.z);
  root.add(disneyGroup);

  const castleStoneMat = new THREE.MeshStandardMaterial({ color: 0xfef3f2, roughness: 0.52, metalness: 0.08 });
  const castlePinkMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.35, metalness: 0.25 });
  const castleBlueMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.28, metalness: 0.45 });
  const castleGoldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.4, roughness: 0.22, metalness: 0.85 });

  // The castle is rendered by the georeferenced landmark layer.
  // Spinning 3D Cinderella Carousel at its mapped Fantasyland position
  const carouselRotor = new THREE.Group();
  carouselRotor.position.set(0, 0, 0);
  disneyGroup.add(carouselRotor);
  const carPlatform = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.5, 0.45, 24), castleStoneMat);
  carPlatform.position.y = 0.22;
  const carCenter = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 5.4, 14), castlePinkMat);
  carCenter.position.y = 2.95;
  const carCanopy = new THREE.Mesh(new THREE.ConeGeometry(5.6, 2.2, 16), castleBlueMat);
  carCanopy.position.y = 6.75;
  const carTrim = new THREE.Mesh(new THREE.TorusGeometry(5.55, 0.14, 8, 28), castleGoldMat);
  carTrim.rotation.x = Math.PI / 2;
  carTrim.position.y = 5.65;
  carouselRotor.add(carPlatform, carCenter, carCanopy, carTrim);
  if (physics) {
    const collider = physics.world.createCollider(
      physics.rapier.ColliderDesc.cylinder(2.1, 5.5)
        .setTranslation(disneyOrigin.x, dY + 2.1, disneyOrigin.z + carouselRotor.position.z),
    );
    physics.markBuildingCollider(collider);
  }

  const carouselHorses: THREE.Group[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 5.4, 8), castleGoldMat);
    pole.position.set(Math.cos(a) * 3.6, 2.95, Math.sin(a) * 3.6);
    carouselRotor.add(pole);

    const horse = new THREE.Group();
    horse.position.set(Math.cos(a) * 3.6, 1.45, Math.sin(a) * 3.6);
    horse.rotation.y = -a;
    carouselRotor.add(horse);
    carouselHorses.push(horse);
  }
  if (typeof window !== "undefined") {
    createGLTFLoader().load(
      "./models/world/vehicles/gba-royal-carousel-horse.glb?v=1",
      (gltf) => {
        for (const hGroup of carouselHorses) {
          const clone = gltf.scene.clone(true);
          clone.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              child.castShadow = false;
              child.receiveShadow = true;
            }
          });
          hGroup.add(clone);
        }
      },
      undefined,
      (err) => console.warn("[world2] Failed to load gba-royal-carousel-horse.glb:", err),
    );
  }
  // Rigid SeatSocket on Carousel Horse #0 -> ZERO stutter when riding the Disneyland Carousel!
  const disneySeatSocket = new THREE.Object3D();
  disneySeatSocket.name = "disney-carousel-socket";
  disneySeatSocket.position.set(0, 0.34, 0);

  // Animated 3D Sculpted Golden Castle Parade Float gliding along Main Street USA promenade!
  const paradeFloat = new THREE.Group();
  let floatCrown: THREE.Object3D = new THREE.Object3D();
  if (typeof window !== "undefined") {
    createGLTFLoader().load(
      "./models/world/vehicles/gba-parade-float.glb?v=1",
      (gltf) => {
        gltf.scene.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            child.castShadow = false;
            child.receiveShadow = true;
          }
        });
        const crown = gltf.scene.getObjectByName("BowCrownStar");
        if (crown) floatCrown = crown;
        paradeFloat.add(gltf.scene);
      },
      undefined,
      (err) => console.warn("[world2] Failed to load gba-parade-float.glb:", err),
    );
  }
  paradeFloat.position.set(-9.5, 0, 22);
  disneyGroup.add(paradeFloat);
  carouselHorses[0]!.add(disneySeatSocket);

  // -------------------------------------------------------------------------
  // 4. 🎣 Fishing Visuals & 🏊 Swimming Ripple Visuals
  // -------------------------------------------------------------------------
  const fishingGroup = new THREE.Group();
  fishingGroup.visible = false;
  scene.add(fishingGroup);
  // Timber waterfront fishing dock deck & pilings so the angler stands cleanly on a boardwalk pier!
  const dockWoodMat = new THREE.MeshStandardMaterial({ color: 0x8d5b34, roughness: 0.72 });
  const fishingDock = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 2.6), dockWoodMat);
  fishingDock.position.set(0, 0.02, 0.1);
  fishingGroup.add(fishingDock);
  for (const dx of [-1.1, 1.1]) {
    for (const dz of [-1.0, 1.2]) {
      const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.10, 1.2, 8), dockWoodMat);
      piling.position.set(dx, -0.55, dz);
      fishingGroup.add(piling);
    }
  }
  // Real 3D fishing kit on the pier: red-white striped bobber + metallic J-hook, dynamic fishing line,
  // sculpted leaping fish + 3 circling underwater fish, insulated fish cooler box (鱼箱) & landing net (抄网)!
  // (The angler holds the carbon fishing rod directly in their RightHand bone via character.ts!)
  const rodMesh = new THREE.Object3D();
  rodMesh.rotation.x = Math.PI * 0.34;
  rodMesh.position.set(0.32, 1.55, 1.15);
  const bobberMesh = createBobberAndHook();
  bobberMesh.position.set(0.32, 0.15, 4.4);
  const fishingLine = createFishingLine();
  const coolerBox = createFishingCoolerBox();
  coolerBox.position.set(-0.92, 0.08, 0.35);
  coolerBox.rotation.y = 0.25;
  const landingNet = createLandingNet();
  landingNet.position.set(-1.38, 0.08, 0.65);
  landingNet.rotation.set(0.22, -0.35, -0.18);
  const leapingFishRig = createRealisticFish(0xf59e0b, 0xfde047, 1.35);
  const leapingFish = leapingFishRig.group;
  leapingFish.visible = false;
  // 3 visibly swimming 3D fish circling around the bobber in the water
  const swimmingFishRigs = [
    { rig: createRealisticFish(0x38bdf8, 0xbae6fd, 1.0), r: 1.15, spd: 0.95, phase: 0.0 },
    { rig: createRealisticFish(0xf59e0b, 0xfde047, 1.15), r: 1.55, spd: -0.78, phase: 2.1 },
    { rig: createRealisticFish(0xf43f5e, 0xfda4af, 0.95), r: 0.85, spd: 1.25, phase: 4.2 },
  ];
  for (const sf of swimmingFishRigs) {
    sf.rig.group.position.set(0.32, -0.22, 4.4);
    fishingGroup.add(sf.rig.group);
  }
  const fishSplashRing = new THREE.Mesh(
    new THREE.RingGeometry(0.25, 0.75, 20),
    new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false }),
  );
  fishSplashRing.rotation.x = -Math.PI / 2;
  fishSplashRing.position.set(0.32, 0.12, 4.4);
  fishingGroup.add(rodMesh, bobberMesh, fishingLine.line, coolerBox, landingNet, leapingFish, fishSplashRing);
  let fishLeapT = -1;

  const swimRippleGroup = new THREE.Group();
  swimRippleGroup.visible = false;
  scene.add(swimRippleGroup);
  const rippleRings: THREE.Mesh[] = [];
  for (let r = 0; r < 2; r++) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.72, 24),
      new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.65, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    swimRippleGroup.add(ring);
    rippleRings.push(ring);
  }

  // Runtime state
  let rideMode: ScenicRideMode = "none";
  let entryPhase: ScenicEntryPhase = "none";
  let entryTimer = 0;
  let entryTargetMode: ScenicRideMode = "none";
  let entryHikeOpts: { peakName: string; peakElevationM: number; isNightView?: boolean } | undefined;
  let heldTicket: ScenicHeldTicket | null = null;
  let queueAheadCount = 3;
  let turnstileOpenAmt = 0;
  let turnstileVerifyAnnounced = false;
  let pendingInteriorName: string | null = null;
  let lastActorWithTicket: THREE.Object3D | null = null;
  let coasterT = 0;
  let coasterVelMps = 6.0;
  let coasterSpeedKmh = 0;
  const _tmpUp = new THREE.Vector3(0, 1, 0);
  const _tmpWp = new THREE.Vector3();
  let cruiseT = 0;
  let cruiseSpeedKnots = 0;
  let cruisePhase: CruiseVoyagePhase = "boarding";
  let cruisePhaseTimer = 0;
  let cruiseAnchorDepth = 1.0; // 1 = anchor down in water, 0 = stowed in bow hawsepipe
  let cruiseMidAnchorDone = false;
  let cruiseDeckView: "deck" | "cabin" = "deck";
  let cruiseNightLights = false;
  let cruisePendingSkyHour: number | null = null;
  let ferrisAngle = 0;
  let hikeT = 0;
  let hikePeakName = "梧桐山 · 鹏城第一峰";
  let hikePeakElevationM = 943;
  let hikeIsNightView = false;
  let hikeSummitAnnounced = false;
  let hikeFreeRoam = false;
  let hikeFreeLocalX = 0;
  let hikeFreeLocalZ = 0;
  let hikeFreeYaw = Math.PI;
  let hikeSlopeDeg = 0;
  let bungeeClock = 0;
  let bungeeSpeedKmh = 0;
  let bungeeDoneAnnounced = false;
  let bungeeState: "ready" | "jumping" | "done" = "ready";
  let cableT = 0;
  let preRideReturnPos: { x: number; z: number } | null = null;
  let fishingPhase: FishingPhase = "idle";
  let fishingTimer = 0;
  let fishCaughtCount = 0;
  let rideElapsedSec = 0;
  let rideSpeedScale = 1.0;
  let swimDistanceM = 0;
  let lastSwimPos: { x: number; z: number } | null = null;
  let swimActivity: "swim" | "sunbathe" = "swim";
  let swimStroke: "freestyle" | "breaststroke" | "backstroke" = "freestyle";
  let activeSwimOrigin: { x: number; z: number } = { x: pierOrigin.x, z: pierOrigin.z };
  let activeSwimIsPool = false;
  let activeLifeAction: FreeLifeActionId | null = null;
  let lifeActionTimer = 0;
  let tipsyLevel = 0;
  let elapsed = 0;
  let lastActorWithProp: THREE.Object3D | null = null;

  const clearLifeProp = () => {
    if (lastActorWithProp) {
      lastActorWithProp.getObjectByName("scenic-life-prop")?.removeFromParent();
      lastActorWithProp = null;
    }
  };

  const clearHeldTicketProp = () => {
    if (lastActorWithTicket) {
      lastActorWithTicket.getObjectByName("scenic-paper-ticket")?.removeFromParent();
      lastActorWithTicket = null;
    }
  };

  /** Builds a crisp 3D physical scenic ticket (front printed with attraction, price, payment channel, QR & gold border). */
  const attachHandheldTicket = (actorGroup: THREE.Object3D | null | undefined, ticket: ScenicHeldTicket) => {
    clearHeldTicketProp();
    if (!actorGroup) return;
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#fffbeb";
      ctx.fillRect(0, 0, 256, 128);
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, 248, 120);
      ctx.fillStyle = ticket.methodLabel.includes("美团") ? "#facc15" : ticket.methodLabel.includes("微信") ? "#22c55e" : "#0ea5e9";
      ctx.fillRect(8, 8, 240, 30);
      ctx.fillStyle = ticket.methodLabel.includes("美团") ? "#0f172a" : "#ffffff";
      ctx.font = "bold 16px system-ui, sans-serif";
      ctx.fillText(`🎫 ${ticket.methodLabel} · 实体门票`, 16, 29);
      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 18px system-ui, sans-serif";
      ctx.fillText(ticket.attractionName.slice(0, 12), 16, 62);
      ctx.fillStyle = "#b45309";
      ctx.font = "bold 17px monospace";
      ctx.fillText(`¥${ticket.price}  ${ticket.useVip ? "VIP" : "单次"}`, 16, 88);
      ctx.fillStyle = "#475569";
      ctx.font = "12px monospace";
      ctx.fillText(ticket.verifyCode, 16, 112);
      // Mini QR on right side of ticket
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(190, 48, 48, 48);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(195, 53, 38, 38);
      ctx.fillStyle = "#0f172a";
      for (let r = 0; r < 4; r++) {
        for (let k = 0; k < 4; k++) {
          if ((r + k) % 2 === 0) ctx.fillRect(198 + k * 8, 56 + r * 8, 6, 6);
        }
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const ticketGeo = new THREE.BoxGeometry(0.18, 0.095, 0.006);
    const frontMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, metalness: 0.08 });
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, metalness: 0.4 });
    const mesh = new THREE.Mesh(ticketGeo, [edgeMat, edgeMat, edgeMat, edgeMat, frontMat, frontMat]);
    mesh.name = "scenic-paper-ticket";
    mesh.position.set(0.05, 0.04, 0.06);
    mesh.rotation.set(-0.25, 0.4, 0.15);
    attachPropToHandSocket(actorGroup, mesh, "scenic-paper-ticket", "RightHand");
    lastActorWithTicket = actorGroup;
  };

  const PLAZA_SPOT_ID: Record<ScenicTicketPlaza["id"], string> = {
    ferris: "sz_bay_glory",
    coaster: "sz_happy_valley",
    wow: "sz_world_outdoor",
    disney: "hk_disneyland",
    hengqin: "zh_chimelong_fireworks",
    "ocean-park": "hk_ocean_park",
    "chimelong-paradise": "gz_chimelong_coaster",
    "zhuhai-parrot": "zh_chimelong",
    shunde: "fs_shunde_eye",
    xingzhong: "zs_qijiang_ferris",
    canton: "gz_canton_tower",
    "macau-sky": "mo_tower",
  };

  return {
    ticketBoothBounds,
    stationDeckBounds,
    nearestTicketBooth(x, z, maxDist = 5.4) {
      let best: { plazaId: string; spotId: string; dist: number } | null = null;
      for (const plaza of ticketPlazas) {
        const win = scenicPlazaPoint(plaza.group, -4.8, 16.5);
        const dist = Math.hypot(win.x - x, win.z - z);
        if (dist <= maxDist && (!best || dist < best.dist)) {
          best = { plazaId: plaza.id, spotId: PLAZA_SPOT_ID[plaza.id], dist };
        }
      }
      return best;
    },
    update(dt, playerPos, actorGroup, visible, hikeInput) {
      root.visible = visible;
      elapsed += dt;

      // Every attraction sits permanently at its real-world GPS location and renders naturally
      // whenever the player approaches that real location (never hidden, never fabricated elsewhere!):
      for (const coaster of coasters) {
        const distC = Math.hypot(coaster.origin.x - playerPos.x, coaster.origin.z - playerPos.z);
        coaster.coasterGroup.visible =
          (coaster === activeCoaster && (rideMode === "coaster" || (entryPhase !== "none" && entryTargetMode === "coaster"))) ||
          distC < 380;
        if (coaster === shenzhenCoaster && coaster.coasterGroup.visible && typeof document !== "undefined" &&
            typeof document.baseURI === "string") loadHappyValleyStation();
        // Cull coaster co-rider SkinnedMesh when browsing from afar (keeps Happy Valley ticket plaza 60+ FPS!)
        for (const cr of coaster.coasterCoRiderActors) {
          cr.group.visible = (coaster === activeCoaster && rideMode === "coaster") || distC < 55;
        }
      }
      for (const wheel of ferrisWheels) {
        wheel.ferrisGroup.visible =
          (wheel === activeFerris && (rideMode === "ferris" || (entryPhase !== "none" && entryTargetMode === "ferris"))) ||
          Math.hypot(wheel.origin.x - playerPos.x, wheel.origin.z - playerPos.z) < 480;
      }
      for (const plaza of ticketPlazas) {
        const distP = Math.hypot(plaza.group.position.x - playerPos.x, plaza.group.position.z - playerPos.z);
        const near = distP < 180;
        const liveEntry = entryPhase !== "none" && plaza === activePlaza;
        const wowLive = plaza.id === "wow" && ((rideMode === "fireworks" && !hengqinFireworks) || rideMode === "world_plaza" || rideMode === "world_theater");
        // Hide ground ticket plaza + clerk/tourist while riding Ferris Wheel or Roller Coaster (saves ~40 DC!)
        plaza.group.visible = (near || liveEntry || wowLive) && !(plaza === activePlaza && (rideMode === "ferris" || rideMode === "coaster"));
        if (!plaza.group.visible) continue;
        if (plaza.clerk) {
          plaza.clerk.group.visible = liveEntry || distP < 42;
          if (plaza.clerk.group.visible) {
            plaza.clerk.setState("idle");
            plaza.clerk.update(dt);
          }
        }
        const qShift = liveEntry
          ? entryPhase === "queue"
            ? Math.min(1, entryTimer / 2.2)
            : entryPhase === "turnstile"
              ? 1
              : 0
          : 0;
        for (const qt of plaza.tourists) {
          // Only render queue tourist during active queue/entry (saves 15 SkinnedMesh draw calls at idle plazas!)
          qt.actor.group.visible = liveEntry && entryPhase !== "none";
          if (!qt.actor.group.visible) continue;
          qt.actor.group.position.set(qt.baseX, 0, qt.baseZ - qShift * 2.4);
          qt.actor.group.rotation.y = Math.PI;
          qt.actor.setState(liveEntry && entryPhase === "queue" ? "walk" : "idle");
          qt.actor.update(dt);
        }
      }
      worldWindowGroup.visible =
        (rideMode === "fireworks" && !hengqinFireworks) ||
        rideMode === "world_plaza" ||
        (entryPhase !== "none" && activePlaza.id === "wow") ||
        Math.hypot(worldWindowOrigin.x - playerPos.x, worldWindowOrigin.z - playerPos.z) < 480;
      const isLianhuaHike = rideMode === "hiking" && hikePeakName.includes("莲花山");
      const isWutongRealHike = rideMode === "hiking" && hikePeakName.includes("梧桐山") && realWutong.ready;
      const isRegionalHike = rideMode === "hiking" && !isLianhuaHike && !isWutongRealHike;
      realLianhua.group.visible =
        isLianhuaHike || Math.hypot(lianhuaOrigin.x - playerPos.x, lianhuaOrigin.z - playerPos.z) < 900;
      if (realLianhua.group.visible) {
        realLianhua.update(dt, elapsed, isLianhuaHike ? hikeT : 0, isLianhuaHike);
      }
      realWutong.group.visible =
        isWutongRealHike || Math.hypot(mountainOrigin.x - playerPos.x, mountainOrigin.z - playerPos.z) < 1400;
      if (realWutong.group.visible) {
        realWutong.update(dt, elapsed, isWutongRealHike ? hikeT : 0, isWutongRealHike);
      }
      syncMountainCollider(realLianhua);
      syncMountainCollider(realWutong);
      mountainGroup.visible = rideMode === "cable_car" || isRegionalHike;
      if (mountainGroup.visible) {
        scenicWaterfall.update(dt);
        // Smoothly glide the counter-moving return cable car on the parallel -2.6m lane
        const retT = 1 - ((elapsed * 0.052) % 1);
        const rp = cableCurve.getPointAt(retT);
        cableReturnCabin.position.set(rp.x - 2.6, rp.y, rp.z);
        cableReturnCabin.rotation.z = Math.sin(elapsed * 1.2 + 1.4) * 0.028;
      }
      buddhaSummitGroup.visible =
        mountainGroup.visible && (hikePeakName.includes("大佛") || hikePeakName.includes("昂坪"));
      bungeeTowerGroup.visible =
        rideMode === "bungee" || Math.hypot(activeBungeeOrigin.x - playerPos.x, activeBungeeOrigin.z - playerPos.z) < 480;
      const distCruise = Math.hypot(cruiseGroup.position.x - playerPos.x, cruiseGroup.position.z - playerPos.z);
      cruiseGroup.visible = rideMode === "cruise" || distCruise < 320;
      if (visible && (rideMode === "cruise" || distCruise < 440)) loadCruiseModel();
      if (cruiseGroup.visible) {
        cruiseCabinGroup.visible = rideMode === "cruise" || distCruise < 45;
      }
      disneyGroup.visible =
        rideMode === "disneyland" || (entryPhase !== "none" && activePlaza === disneyPlaza) || Math.hypot(disneyOrigin.x - playerPos.x, disneyOrigin.z - playerPos.z) < 520;
      if (disneyGroup.visible) {
        carouselRotor.rotation.y += dt * 0.55 * (rideMode === "disneyland" ? rideSpeedScale : 1);
        for (let hi = 0; hi < carouselHorses.length; hi++) {
          carouselHorses[hi]!.position.y = 1.45 + Math.sin(elapsed * 2.6 + hi * 0.85) * 0.24;
        }
        // Glide the Golden Parade Float smoothly along Main Street USA promenade
        const pPhase = (elapsed * 0.045) % 1;
        const pZ = 48 - pPhase * 52;
        paradeFloat.position.set(-8.8 + Math.sin(elapsed * 0.6) * 0.4, 0, pZ);
        paradeFloat.rotation.y = Math.PI;
        floatCrown.rotation.z = elapsed * 1.4;
      }
      const nearWow = (playerPos.x - worldWindowOrigin.x) ** 2 + (playerPos.z - worldWindowOrigin.z) ** 2 < 220 * 220;
      droneShowGroup.visible = rideMode === "fireworks" || rideMode === "world_plaza" || nearWow;
      if (droneShowGroup.visible) {
        if (rideMode === "fireworks" && hengqinFireworks) {
          droneShowGroup.position.set(hengqinLake.x, hengqinLakeY, hengqinLake.z);
        } else {
          droneShowGroup.position.set(worldWindowOrigin.x, wY, worldWindowOrigin.z);
        }
        const cycle = elapsed / 7.0;
        const fIdx = Math.floor(cycle) % droneFormations.length;
        const nIdx = (fIdx + 1) % droneFormations.length;
        const rawT = cycle - Math.floor(cycle);
        const morphT = rawT < 0.72 ? 0 : THREE.MathUtils.smoothstep((rawT - 0.72) / 0.28, 0, 1);
        const curForm = droneFormations[fIdx]!;
        const nextForm = droneFormations[nIdx]!;
        for (let i = 0; i < DRONE_COUNT; i++) {
          const a = curForm[i]!;
          const b = nextForm[i]!;
          const hover = Math.sin(elapsed * 2.8 + i * 0.45) * 0.35;
          cDummy.position.set(
            a[0] + (b[0] - a[0]) * morphT,
            a[1] + (b[1] - a[1]) * morphT + hover,
            a[2] + (b[2] - a[2]) * morphT,
          );
          const pulse = 0.85 + 0.35 * Math.sin(elapsed * 6.5 + i * 0.3);
          cDummy.scale.setScalar(pulse);
          cDummy.rotation.set(0, 0, 0);
          cDummy.updateMatrix();
          droneShowInst.setMatrixAt(i, cDummy.matrix);
          const hue = ((elapsed * 0.08 + fIdx * 0.22 + i / DRONE_COUNT * 0.45) % 1 + 1) % 1;
          droneShowCol.setHSL(hue, 0.96, 0.64);
          droneShowInst.setColorAt(i, droneShowCol);
        }
        droneShowInst.instanceMatrix.needsUpdate = true;
        if (droneShowInst.instanceColor) droneShowInst.instanceColor.needsUpdate = true;
      }
      fireworksGroup.visible = rideMode === "fireworks" || rideMode === "disneyland";
      if (fireworksGroup.visible) {
        if (rideMode === "disneyland") {
          fireworksGroup.position.set(disneyOrigin.x, dY + 14, disneyOrigin.z - 22);
        } else if (hengqinFireworks) {
          fireworksGroup.position.set(hengqinLake.x, hengqinLakeY, hengqinLake.z);
        } else {
          fireworksGroup.position.set(worldWindowOrigin.x, wY, worldWindowOrigin.z);
        }
        let idx = 0;
        for (let si = 0; si < fwShells.length; si++) {
          const sh = fwShells[si]!;
          const p = (elapsed * 0.58 + sh.phase) % 1;
          // 0..0.22: rising golden rocket trail; 0.22..1.0: expanding radial starburst with gravity droop!
          for (let k = 0; k < SPARKS_PER_SHELL; k++) {
            if (p < 0.22) {
              const rp = p / 0.22;
              cDummy.position.set(sh.bx, 2.0 + rp * (sh.by - 2.0) - (k % 5) * 0.45, sh.bz);
              const sc = k < 5 ? 0.55 : 0.001;
              cDummy.scale.setScalar(sc);
            } else {
              const bp = (p - 0.22) / 0.78;
              const radius = 0.6 + Math.pow(bp, 0.58) * 11.5;
              const droop = bp * bp * 6.2;
              const dir = sh.dirs[k]!;
              cDummy.position.set(
                sh.bx + dir.x * radius,
                sh.by + dir.y * radius - droop,
                sh.bz + dir.z * radius,
              );
              const twinkle = 0.75 + 0.25 * Math.sin(elapsed * 18 + k * 2.1);
              const sc = Math.max(0.001, (1 - bp * 0.92) * 1.15 * twinkle);
              cDummy.scale.setScalar(sc);
            }
            cDummy.rotation.set(0, 0, 0);
            cDummy.updateMatrix();
            fwSparkInst.setMatrixAt(idx++, cDummy.matrix);
          }
        }
        fwSparkInst.instanceMatrix.needsUpdate = true;
      }

      // Animate Roller Coaster continuously (TRUE kinetic-energy gravity physics: chain-lift -> crest hang-time -> 132km/h plunge -> brake run!)
      const { coasterCurve, coasterCars } = activeCoaster;
      const awaitingCoasterBoarding = entryPhase !== "none" && entryTargetMode === "coaster";
      if (awaitingCoasterBoarding) {
        coasterT = 0;
        coasterVelMps = 5.4;
        coasterSpeedKmh = 0;
      } else {
        const curT = coasterT % 1;
        const curPt = coasterCurve.getPointAt(curT);
        const curTan = coasterCurve.getTangentAt(curT);
        const trackLenM = Math.max(260, coasterCurve.getLength());
        const effDt = Math.min(0.05, dt) * (rideMode === "coaster" ? rideSpeedScale : 1);
        if (curT < 0.24 && curTan.y > 0.10) {
          // Mechanical chain-lift ascent (~19 km/h)
          coasterVelMps += (5.4 - coasterVelMps) * Math.min(1, effDt * 4.0);
        } else if (curT > 0.90) {
          // Station magnetic brake run (~20 km/h)
          coasterVelMps += (5.6 - coasterVelMps) * Math.min(1, effDt * 3.2);
        } else {
          // True slope gravity acceleration + aerodynamic drag + dramatic crest hang-time
          const gAccel = -9.81 * 2.45 * curTan.y;
          const aeroDrag = 0.0014 * coasterVelMps * coasterVelMps;
          coasterVelMps = THREE.MathUtils.clamp(coasterVelMps + (gAccel - aeroDrag) * effDt, 4.6, 36.8);
          if (curPt.y > 38 && Math.abs(curTan.y) < 0.14 && coasterVelMps > 6.5) {
            coasterVelMps *= Math.max(0.82, 1 - effDt * 1.4);
          }
        }
        coasterT = (coasterT + (coasterVelMps * effDt) / trackLenM) % 1;
        coasterSpeedKmh = Math.round(coasterVelMps * 3.6);
      }

      for (const coaster of coasters) {
        const { coasterGroup, coasterCurve, coasterCars, coasterCoRiderActors, windStreaksGroup, windStreakMeshes } = coaster;
        if (!coasterGroup.visible) continue;
        const phase = coaster === activeCoaster ? coasterT : 0;
        const upVec = _tmpUp;
        for (let c = 0; c < coasterCars.length; c++) {
          const ct = (phase - c * 0.0145 + 1) % 1;
          const p = coasterCurve.getPointAt(ct);
          const tan = coasterCurve.getTangentAt(ct);
          const tanNext = coasterCurve.getTangentAt((ct + 0.012) % 1);
          // Curvature vector for realistic lateral banking into turns
          const latTurn = new THREE.Vector3().subVectors(tanNext, tan);
          const right = new THREE.Vector3().crossVectors(tan, upVec).normalize();
          const bankAngle = THREE.MathUtils.clamp(latTurn.dot(right) * 5.2, -0.52, 0.52);
          const car = coasterCars[c]!;
          car.position.copy(p);
          car.lookAt(p.clone().add(tan).add(coasterGroup.position));
          car.rotateZ(-bankAngle);
        }
        for (const cr of coasterCoRiderActors) {
          cr.setState("sit");
          cr.update(dt);
        }
        windStreaksGroup.visible = coaster === activeCoaster && rideMode === "coaster" && coasterSpeedKmh > 62;
        if (windStreaksGroup.visible) {
          for (const sm of windStreakMeshes) {
            sm.position.z -= dt * (18 + coasterSpeedKmh * 0.18);
            if (sm.position.z < -3.5) sm.position.z = 3.2;
          }
        }
      }

      // Animate 32m Luxury Cruise Ship: Full Maritime Lifecycle (Boarding -> Weigh Anchor -> Sailing <-> Anchored -> Docking) + Night Lighting!
      let cruisePhaseToast: string | undefined;
      if (cruiseGroup.visible) {
        if (rideMode === "cruise") {
          cruisePhaseTimer += dt;
          if (cruisePhase === "boarding" && cruisePhaseTimer >= 2.2) {
            cruisePhase = "weigh_anchor";
            cruisePhaseTimer = 0;
            cruisePhaseToast = "⚓ 汽笛长鸣！正在收起船首铁锚，豪华游轮离港起航！";
          } else if (cruisePhase === "weigh_anchor" && cruisePhaseTimer >= 2.4) {
            cruisePhase = "sailing";
            cruisePhaseTimer = 0;
            cruisePhaseToast = "🚢 已完全起锚！游轮加速至 18 节进入海湾全景航线！";
          } else if (cruisePhase === "sailing" && !cruiseMidAnchorDone && cruiseT >= 0.45) {
            cruiseMidAnchorDone = true;
            cruisePhase = "anchored";
            cruisePhaseTimer = 0;
            cruisePhaseToast = "⚓ 已抵达海湾最佳观景位并抛锚停泊！可 360° 拍照或进舱内小憩，点「起锚航行」继续续航！";
          }
          const targetSpeed = cruisePhase === "sailing" ? 18 * rideSpeedScale : cruisePhase === "weigh_anchor" ? 7 * rideSpeedScale : 0;
          cruiseSpeedKnots += (targetSpeed - cruiseSpeedKnots) * Math.min(1, dt * 2.2);
          const speedRatio = Math.max(0, Math.min(1.5, cruiseSpeedKnots / 18));
          cruiseT = (cruiseT + dt * 0.011 * speedRatio) % 1;

          // Smoothly lower (1) or winch up (0) the 3D heavy steel bow anchor & chain
          const targetAnchor = cruisePhase === "boarding" || cruisePhase === "anchored" || cruisePhase === "docking" ? 1.0 : 0.0;
          cruiseAnchorDepth += (targetAnchor - cruiseAnchorDepth) * Math.min(1, dt * 1.8);
          const chainLen = 0.25 + cruiseAnchorDepth * 2.4;
          anchorChain.scale.set(1, chainLen, 1);
          anchorChain.position.y = 1.95 - chainLen * 0.5;
          anchorHead.position.y = 1.95 - chainLen;
          const splashMat = anchorSplash.material as THREE.MeshBasicMaterial;
          if (cruiseAnchorDepth > 0.35 && cruiseAnchorDepth < 0.98) {
            splashMat.opacity = 0.65 * Math.sin(cruiseAnchorDepth * Math.PI);
            anchorSplash.scale.setScalar(0.8 + cruiseAnchorDepth * 1.6);
          } else {
            splashMat.opacity = cruiseAnchorDepth >= 0.98 ? 0.22 + Math.sin(elapsed * 2.2) * 0.08 : 0;
            anchorSplash.scale.setScalar(1.3 + Math.sin(elapsed * 2.2) * 0.15);
          }
          wakeL.visible = speedRatio > 0.12;
          wakeR.visible = speedRatio > 0.12;
          (wakeL.material as THREE.MeshBasicMaterial).opacity = Math.min(0.55, speedRatio * 0.45);
        } else {
          cruiseT = (cruiseT + dt * 0.004) % 1;
          cruiseSpeedKnots = 12;
          wakeL.visible = true;
          wakeR.visible = true;
        }

        const cp = cruiseRoute.getPointAt(cruiseT);
        const cTan = cruiseRoute.getTangentAt(cruiseT);
        const heave = Math.sin(elapsed * 1.45) * 0.16;
        const roll = Math.sin(elapsed * 1.1) * 0.028;
        const pitch = Math.cos(elapsed * 0.9) * 0.016;
        cruiseGroup.position.set(cp.x, activeCruiseWaterY + heave, cp.z);
        cruiseGroup.rotation.set(pitch, Math.atan2(cTan.x, cTan.z), roll);
        radarBar.rotation.y += dt * 2.4;
        wakeL.scale.y = 0.92 + Math.sin(elapsed * 4.5) * 0.1;
        wakeR.scale.y = 0.92 + Math.cos(elapsed * 4.5) * 0.1;

        // Night lighting package & interior cabin warm glow + fluttering nautical pennant
        cruiseNightGroup.visible = cruiseNightLights;
        cabinPointLight.intensity = visible && cruiseCabinGroup.visible ? (cruiseNightLights ? 3.4 : 1.0) : 0;
        deckWarmLight.intensity = visible && cruiseNightLights ? 2.8 : 0;
        if (cabinPointLight.intensity > 0) cruiseGroup.localToWorld(cabinPointLight.position.copy(cabinLightOffset));
        if (deckWarmLight.intensity > 0) cruiseGroup.localToWorld(deckWarmLight.position.copy(deckLightOffset));
        if (cruiseNightLights) {
          searchlightBeam.rotation.y = Math.sin(elapsed * 0.65) * 0.32;
        }
        if (pennantFlag) {
          pennantFlag.rotation.y = Math.sin(elapsed * (3.5 + cruiseSpeedKnots * 0.25)) * 0.18;
        }

        // Dynamic FPS optimization: only update passenger skeletal bones when actively riding or within 110m
        if (rideMode === "cruise" || Math.hypot(cruiseGroup.position.x - playerPos.x, cruiseGroup.position.z - playerPos.z) < 110) {
          for (const pax of cruisePassengerActors) {
            pax.setState("idle");
            pax.update(dt);
          }
        }
      } else {
        cabinPointLight.intensity = 0;
        deckWarmLight.intensity = 0;
      }

      // Animate Ferris Wheel continuously + self-leveling glass gondolas + Bay Glory RGB night light show
      const ferrisBoarding = entryPhase !== "none" && entryTargetMode === "ferris";
      ferrisAngle = ferrisBoarding ? -Math.PI / 2 : (ferrisAngle + dt * 0.14 * (rideMode === "ferris" ? rideSpeedScale : 1)) % (Math.PI * 2);
      for (const wheel of ferrisWheels) {
        const { ferrisGroup, wheelRotor, ferrisCabins, ferrisCompanionActors, neonRingMat, innerNeonMat, hubGlowMat } = wheel;
        if (!ferrisGroup.visible) continue;
        wheelRotor.rotation.z = wheel === activeFerris ? ferrisAngle : -Math.PI / 2;
        // Smooth Shenzhen Bay Glory color-wave light show (cyan -> royal blue -> magenta -> sunset gold)
        const hueA = (0.54 + Math.sin(elapsed * 0.28) * 0.14 + 1) % 1;
        const hueB = (0.86 + Math.cos(elapsed * 0.24) * 0.12 + 1) % 1;
        neonRingMat.color.setHSL(hueA, 0.92, 0.62);
        neonRingMat.emissive.setHSL(hueA, 0.95, 0.52);
        neonRingMat.emissiveIntensity = 1.85 + Math.sin(elapsed * 2.2) * 0.35;
        innerNeonMat.color.setHSL(hueB, 0.90, 0.64);
        innerNeonMat.emissive.setHSL(hueB, 0.95, 0.52);
        innerNeonMat.emissiveIntensity = 1.65 + Math.cos(elapsed * 2.0) * 0.32;
        hubGlowMat.emissiveIntensity = 2.0 + Math.sin(elapsed * 3.0) * 0.45;
        for (const cabin of ferrisCabins) {
          cabin.rotation.z = -wheelRotor.rotation.z;
        }
        // Continuously animate Ferris companion NPCs whenever riding OR visible within 135m (no frozen statues!)
        const animateFerrisComp =
          (rideMode === "ferris" && wheel === activeFerris) ||
          Math.hypot(ferrisGroup.position.x - playerPos.x, ferrisGroup.position.z - playerPos.z) < 135;
        if (animateFerrisComp) {
          for (let ci = 0; ci < ferrisCompanionActors.length; ci++) {
            const comp = ferrisCompanionActors[ci]!;
            comp.setState("sit");
            comp.update(dt);
            // Subtle lifelike head-turn & breathing looking out the panoramic glass cabin
            const head = comp.group.getObjectByName("mixamorigHead") ?? comp.group.getObjectByName("Head");
            if (head) {
              head.rotation.y = Math.sin(elapsed * 0.85 + ci * 1.7) * 0.34;
              head.rotation.x = Math.sin(elapsed * 0.55 + ci) * 0.08;
            }
          }
        }
      }

      let overridePlayerPos: { x: number; y: number; z: number; yaw: number } | undefined;
      let toast: string | undefined = cruisePhaseToast;
      let setSkyHour: number | undefined;
      if (rideMode === "cruise" && cruisePendingSkyHour !== null) {
        setSkyHour = cruisePendingSkyHour;
        cruisePendingSkyHour = null;
      }

      let hikingMoving = false;
      let hikingGroundHeightAt: ((x: number, z: number) => number) | undefined;
      let swimPose: "none" | "tread" | "freestyle" | "breaststroke" | "backstroke" = "none";
      if (rideMode !== "none") {
        rideElapsedSec += dt;
      } else {
        rideElapsedSec = 0;
      }
      if (rideMode === "coaster") {
        const frontCar = coasterCars[0]!;
        frontCar.getWorldPosition(_tmpWp);
        const tan = coasterCurve.getTangentAt(coasterT % 1);
        const yaw = Math.atan2(tan.x, tan.z);
        // Seat rider cleanly inside the elevated open cockpit (never clipping through floor/track)
        overridePlayerPos = { x: _tmpWp.x, y: _tmpWp.y + 1.42, z: _tmpWp.z, yaw };
      } else if (rideMode === "ferris") {
        const cabin = activeFerris.ferrisCabins[0]!;
        cabin.getWorldPosition(_tmpWp);
        // Seat the player cleanly on the front panoramic bench inside the 4-person glass gondola!
        overridePlayerPos = { x: _tmpWp.x, y: _tmpWp.y - 2.35, z: _tmpWp.z + 0.72, yaw: Math.PI };
      } else if (rideMode === "hiking") {
        const useLianhua = hikePeakName.includes("莲花山");
        const useRealWutong = hikePeakName.includes("梧桐山") && realWutong.ready;
        const activeMtn = useLianhua ? realLianhua : useRealWutong ? realWutong : null;
        const activeCurve = useLianhua ? realLianhua.trailCurve : useRealWutong ? realWutong.trailCurve : mountainTrail;
        const activeOrigin = useLianhua ? lianhuaOrigin : useRealWutong ? mountainOrigin : activeCableOrigin;
        const activeBaseY = useLianhua ? lianhuaY : useRealWutong ? wutongY : activeCableBaseY;

        if (activeMtn?.ready) {
          hikingGroundHeightAt = (x, z) =>
            activeBaseY + activeMtn.heightAtLocal(x - activeOrigin.x, z - activeOrigin.z);
        }

        // Pressing WASD seamlessly switches into TRUE FREE-ROAM WASD hiking & rock scrambling!
        const hasStick = hikeInput && Math.hypot(hikeInput.moveX, hikeInput.moveZ) > 0.12;
        if (hasStick && activeMtn?.ready && !hikeFreeRoam) {
          hikeFreeRoam = true;
          const curP = activeCurve.getPointAt(hikeT);
          hikeFreeLocalX = curP.x;
          hikeFreeLocalZ = curP.z;
        }

        if (hikeFreeRoam && activeMtn?.ready) {
          const halfSpan = (useLianhua ? 1200 : 2400) * 0.44;
          hikeSlopeDeg = Math.round(activeMtn.slopeDegAtLocal(hikeFreeLocalX, hikeFreeLocalZ));
          // Slope-driven speed: 0-15° walk/run, 15-32° uphill lean, 32-48° scrambling, >48° steep rock climb
          const slopeSpeed =
            5.6 - 1.8 * THREE.MathUtils.smoothstep(hikeSlopeDeg, 10, 20)
                - 1.4 * THREE.MathUtils.smoothstep(hikeSlopeDeg, 26, 38)
                - THREE.MathUtils.smoothstep(hikeSlopeDeg, 42, 54);
          if (hasStick && hikeInput) {
            const camYaw = hikeInput.camYaw;
            const dx = (-Math.sin(camYaw) * hikeInput.moveZ + Math.cos(camYaw) * hikeInput.moveX) * slopeSpeed * dt;
            const dz = (-Math.cos(camYaw) * hikeInput.moveZ - Math.sin(camYaw) * hikeInput.moveX) * slopeSpeed * dt;
            hikeFreeLocalX = THREE.MathUtils.clamp(hikeFreeLocalX + dx, -halfSpan, halfSpan);
            hikeFreeLocalZ = THREE.MathUtils.clamp(hikeFreeLocalZ + dz, -halfSpan, halfSpan);
            hikeFreeYaw = Math.atan2(dx, dz);
            hikingMoving = true;
          }
          const ly = activeMtn.heightAtLocal(hikeFreeLocalX, hikeFreeLocalZ);
          const distSummit = Math.hypot(hikeFreeLocalX - activeMtn.summitLocalPos.x, hikeFreeLocalZ - activeMtn.summitLocalPos.z);
          const startP = activeCurve.getPointAt(0);
          const totalSpan = Math.max(20, Math.hypot(startP.x - activeMtn.summitLocalPos.x, startP.z - activeMtn.summitLocalPos.z));
          hikeT = THREE.MathUtils.clamp(1 - distSummit / totalSpan, 0, 1);
          overridePlayerPos = {
            x: activeOrigin.x + hikeFreeLocalX,
            y: activeBaseY + ly + 0.86,
            z: activeOrigin.z + hikeFreeLocalZ,
            yaw: hikeFreeYaw,
          };
          if (distSummit < 14 && !hikeSummitAnnounced) {
            hikeSummitAnnounced = true;
            if (!useLianhua) setSkyHour = hikeIsNightView ? 20.5 : 6.08;
            toast = useLianhua
              ? `🏔️ 徒步登顶「莲花山公园 · 山顶广场 ${realLianhua.realPeakElevationM}m」！可按 📸 举机拍照打卡！`
              : `🌅 徒步登顶「${hikePeakName} ${realWutong.realPeakElevationM}m」！真实 NASA 多峰山脉与金色云海尽收眼底！`;
          }
        } else {
          hikeT = Math.min(1, hikeT + dt * 0.085);
          const pt = activeCurve.getPointAt(hikeT);
          const tan = activeCurve.getTangentAt(Math.min(0.99, hikeT));
          hikeSlopeDeg = activeMtn?.ready ? Math.round(activeMtn.slopeDegAtLocal(pt.x, pt.z)) : 18;
          hikingMoving = hikeT < 1;
          const wx = activeOrigin.x + pt.x;
          const wy = activeBaseY + (activeMtn?.ready ? activeMtn.heightAtLocal(pt.x, pt.z) : pt.y) + 0.86;
          const wz = activeOrigin.z + pt.z;
          const yaw = hikeT >= 1 ? Math.PI : Math.atan2(tan.x, tan.z);
          hikeFreeLocalX = pt.x;
          hikeFreeLocalZ = pt.z;
          hikeFreeYaw = yaw;
          overridePlayerPos = { x: wx, y: wy, z: wz, yaw };
          hikingGroundHeightAt ??= (x, z) => {
            const trailY = activeBaseY + pt.y + ((x - wx) * tan.x + (z - wz) * tan.z) *
              tan.y / Math.max(0.01, tan.x * tan.x + tan.z * tan.z);
            for (const surface of hikeSurfaces) surface.updateWorldMatrix(true, false);
            hikeSurfaceRay.ray.origin.set(x, trailY + 1, z);
            return hikeSurfaceRay.intersectObjects(hikeSurfaces, false)[0]?.point.y ?? trailY;
          };
          if (!useLianhua && hikeT > 0.35 && hikeT < 1) {
            const targetHour = hikeIsNightView ? 20.5 : 6.08;
            const startHour = hikeIsNightView ? 18.8 : 5.45;
            setSkyHour = THREE.MathUtils.lerp(startHour, targetHour, (hikeT - 0.35) / 0.65);
          }
          if (hikeT >= 1 && !hikeSummitAnnounced) {
            hikeSummitAnnounced = true;
            if (!useLianhua) setSkyHour = hikeIsNightView ? 20.5 : 6.08;
            toast = useLianhua
              ? `🏔️ 已登顶「莲花山公园 · 山顶广场 ${realLianhua.realPeakElevationM}m」！WASD 可在山顶自由漫步，或点 📸 举机拍照！`
              : hikeIsNightView
                ? `🌃 已登顶「${hikePeakName} ${hikePeakElevationM}m」！璀璨百万夜景尽收眼底 · 可点 📸 打卡留念`
                : `🌅 已登顶「${hikePeakName} ${realWutong.realPeakElevationM}m」！WASD 可自由漫步山脊，或点 📸 打卡留念！`;
          }
        }
      } else if (rideMode === "cable_car") {
        // Realistic cableway smooth station departure/arrival ramp + mountain breeze pendulum sway
        const stationEase = 0.42 + 0.58 * Math.sin(Math.min(1, Math.max(0.04, cableT)) * Math.PI);
        cableT = Math.min(1, cableT + dt * 0.16 * stationEase * rideSpeedScale);
        const cp = cableCurve.getPointAt(cableT);
        cableCabin.position.copy(cp);
        cableCabin.rotation.z = Math.sin(elapsed * 1.35) * 0.036 * (0.4 + stationEase * 0.6);
        cableCabin.rotation.x = Math.cos(elapsed * 0.95) * 0.022 * stationEase;
        mountainGroup.updateMatrixWorld(true);
        cableSeatSocket.getWorldPosition(_tmpWp);
        overridePlayerPos = { x: _tmpWp.x, y: _tmpWp.y + 0.85, z: _tmpWp.z, yaw: Math.PI };
        if (cableT >= 1 && !hikeSummitAnnounced) {
          hikeSummitAnnounced = true;
          setSkyHour = hikeIsNightView ? 20.5 : 6.08;
          toast = hikeIsNightView
            ? `🚠 缆车已抵达「${hikePeakName}」山顶站！维港百万夜景震撼呈现！`
            : `🚠 高山索道已抵达「${hikePeakName}」鹰嘴岩观景台！金色晨曦尽收眼底！`;
        }
      } else if (rideMode === "bungee") {
        const bx = activeBungeeOrigin.x;
        const bz = activeBungeeOrigin.z + 7.2;
        let by = 63.15;
        if (bungeeState === "ready") {
          // Player stands on top of the 62m jump ledge until they click「纵身一跃」or press Space!
          by = 63.15;
          bungeeSpeedKmh = 0;
        } else {
          // Thrilling damped elastic bungee freefall & 3 skyward rebounds!
          bungeeClock += dt;
          const t = bungeeClock;
          const prevY = 14 + 49.15 * Math.exp(-0.46 * Math.max(0, t - dt)) * Math.cos(2.65 * Math.max(0, t - dt));
          by = Math.max(6, 14 + 49.15 * Math.exp(-0.46 * t) * Math.cos(2.65 * t));
          bungeeSpeedKmh = Math.min(138, Math.round(Math.abs((by - prevY) / Math.max(0.001, dt)) * 3.6));
          if (t > 4.4 && !bungeeDoneAnnounced) {
            bungeeDoneAnnounced = true;
            bungeeState = "done";
            toast = `🏅 挑战成功！最高时速突破 130+ km/h，已解锁「${hikePeakName}」勇敢者证书！可点「再跳一次」或「结束挑战」`;
          }
        }
        // Physically stretch & thin the orange elastic bungee cord from gantry anchor (64.5m) down to player's harness (by)
        const cordLen = Math.max(0.2, 64.5 - by);
        const cordThin = Math.max(0.65, 1.0 - (cordLen / 65) * 0.32);
        bungeeCordMesh.visible = true;
        bungeeCordMesh.position.set(0, by + cordLen * 0.5, 7.2);
        bungeeCordMesh.scale.set(cordThin, cordLen, cordThin);
        overridePlayerPos = { x: bx, y: activeBungeeBaseY + by, z: bz, yaw: 0 };
      } else if (rideMode === "cruise") {
        bungeeCordMesh.visible = false;
        (cruiseDeckView === "cabin" ? cruiseCabinSocket : cruiseSeatSocket).getWorldPosition(_tmpWp);
        overridePlayerPos = { x: _tmpWp.x, y: _tmpWp.y, z: _tmpWp.z, yaw: cruiseGroup.rotation.y };
      } else if (rideMode === "fireworks") {
        bungeeCordMesh.visible = false;
        // Standing in front of Window of the World watching 3D fireworks show
        if (!hikeSummitAnnounced) {
          hikeSummitAnnounced = true;
          setSkyHour = 20.5;
        }
      } else if (rideMode === "swimming") {
        const gy = groundHeightAt(playerPos.x, playerPos.z);
        const localSwimX = playerPos.x - activeSwimOrigin.x;
        const localSwimZ = playerPos.z - activeSwimOrigin.z;
        const inWaterZone = activeSwimIsPool
          ? (Math.abs(localSwimX) <= 10.0 && localSwimZ >= -7.4 && localSwimZ <= 3.1)
          : (localSwimZ <= -4.5 || Boolean(isWaterAt?.(playerPos.x, playerPos.z)));
        if (swimActivity === "swim") {
          if (!inWaterZone) {
            // Standing/walking on the dry wooden boardwalk, sand, or stone pool deck:
            // stand upright and walk normally with zero water ripples or sinking!
            swimRippleGroup.visible = false;
            lastSwimPos = null;
            swimPose = "none";
            if (actorGroup) {
              actorGroup.rotation.x = 0;
              actorGroup.rotation.z = 0;
            }
          } else {
            swimRippleGroup.visible = true;
            swimRippleGroup.position.set(playerPos.x, gy + 0.14, playerPos.z);
            let movingInWater = false;
            if (lastSwimPos) {
              const stepD = Math.hypot(playerPos.x - lastSwimPos.x, playerPos.z - lastSwimPos.z);
              if (stepD < 12) {
                swimDistanceM += stepD;
                // Frame-rate independent speed check (works identically at 60Hz and 120Hz+)
                movingInWater = dt > 0.001 && (stepD / dt) > 0.35;
              }
            }
            lastSwimPos = { x: playerPos.x, z: playerPos.z };
            const strokeRate = swimStroke === "freestyle" ? 1.25 : swimStroke === "breaststroke" ? 0.85 : 0.65;
            for (let i = 0; i < rippleRings.length; i++) {
              const ph = (elapsed * strokeRate + i * 0.5) % 1;
              const ring = rippleRings[i]!;
              ring.scale.setScalar(0.7 + ph * 2.2);
              const mat = ring.material as THREE.MeshBasicMaterial;
              mat.color.setHex(0x7dd3fc);
              mat.opacity = (1 - ph) * 0.72;
            }
            if (actorGroup) {
              // Use YXZ Euler order so swimming pitch ALWAYS aligns with the character's forward
              // facing direction (never leaning sideways when facing East/West!).
              actorGroup.rotation.order = "YXZ";
              if (movingInWater) {
                swimPose = swimStroke;
                const targetPitch = swimStroke === "backstroke" ? -1.28 : 1.28;
                actorGroup.rotation.x = targetPitch + Math.sin(elapsed * strokeRate * 4.2) * 0.06;
                actorGroup.rotation.z = swimStroke === "freestyle" ? Math.sin(elapsed * strokeRate * 4.2) * 0.20 : 0;
                actorGroup.position.y = gy - 0.16 + Math.sin(elapsed * strokeRate * 3.0) * 0.03;
              } else {
                swimPose = "tread";
                // Treading / standing chest-deep upright IN the water (not floating on top or tilted sideways!)
                actorGroup.rotation.x = 0.04;
                actorGroup.rotation.z = 0;
                actorGroup.position.y = gy - 0.62 + Math.sin(elapsed * 2.4) * 0.04;
              }
            }
          }
        } else {
          swimRippleGroup.visible = true;
          swimRippleGroup.position.set(playerPos.x, gy + 0.25, playerPos.z);
          lastSwimPos = null;
          // Warm golden sunbathing sunlight halo on the resort lounger
          for (let i = 0; i < rippleRings.length; i++) {
            const ph = (elapsed * 0.45 + i * 0.5) % 1;
            const ring = rippleRings[i]!;
            ring.scale.setScalar(0.9 + ph * 1.4);
            const mat = ring.material as THREE.MeshBasicMaterial;
            mat.color.setHex(0xfde047);
            mat.opacity = (1 - ph) * 0.48;
          }
          if (actorGroup) {
            actorGroup.rotation.order = "YXZ";
            actorGroup.rotation.x = -0.95;
            actorGroup.rotation.z = 0;
            actorGroup.position.y = gy + 0.30;
          }
        }
      } else {
        if (swimRippleGroup.visible && actorGroup) {
          actorGroup.rotation.x = 0;
          actorGroup.rotation.z = 0;
        }
        swimRippleGroup.visible = false;
        lastSwimPos = null;
      }

      // Animate 3D leaping fish arc & expanding splash ring when a catch is reeled in!
      if (fishLeapT >= 0) {
        fishLeapT += dt * 1.45;
        if (fishLeapT >= 1) {
          fishLeapT = -1;
          leapingFish.visible = false;
          (fishSplashRing.material as THREE.MeshBasicMaterial).opacity = 0;
        } else {
          leapingFish.visible = true;
          const arcY = 0.2 + Math.sin(fishLeapT * Math.PI) * 2.4;
          const arcZ = 4.4 - fishLeapT * 3.1;
          leapingFish.position.set(0.32, arcY, arcZ);
          leapingFish.rotation.set(-Math.cos(fishLeapT * Math.PI) * 0.85, Math.sin(elapsed * 22) * 0.25, 0);
          fishSplashRing.scale.setScalar(0.8 + fishLeapT * 2.6);
          (fishSplashRing.material as THREE.MeshBasicMaterial).opacity = (1 - fishLeapT) * 0.75;
        }
      }
      // Animate taut fishing line (rod tip -> bobber/hook or hooked leaping fish) & circling 3D fish!
      if (fishingGroup.visible) {
        const targetRodPitch = fishingPhase === "bite" ? Math.PI * 0.44 + Math.sin(elapsed * 26) * 0.05 : fishLeapT >= 0 ? Math.PI * 0.18 : Math.PI * 0.34;
        rodMesh.rotation.x += (targetRodPitch - rodMesh.rotation.x) * Math.min(1, dt * 12);
        const tipX = 0.28;
        const tipY = 2.05 + Math.cos(rodMesh.rotation.x) * 0.65;
        const tipZ = 1.65 + Math.sin(rodMesh.rotation.x) * 0.85;
        const endPt = fishLeapT >= 0 ? leapingFish.position : bobberMesh.position;
        fishingLine.setEndpoints(tipX, tipY, tipZ, endPt.x, endPt.y + (fishLeapT >= 0 ? 0.05 : 0.22), endPt.z);
        leapingFishRig.tailPivot.rotation.y = Math.sin(elapsed * 26) * 0.42;
        for (let i = 0; i < swimmingFishRigs.length; i++) {
          const sf = swimmingFishRigs[i]!;
          const ang = elapsed * sf.spd + sf.phase;
          const rad = fishingPhase === "bite" && i === 1 ? 0.28 : sf.r;
          const fx = 0.32 + Math.cos(ang) * rad;
          const fz = 4.4 + Math.sin(ang) * rad;
          sf.rig.group.position.set(fx, -0.18 + Math.sin(elapsed * 2.5 + i) * 0.06, fz);
          sf.rig.group.rotation.y = -ang + (sf.spd > 0 ? 0 : Math.PI);
          sf.rig.tailPivot.rotation.y = Math.sin(elapsed * 12 + i) * 0.32;
        }
      }

      // Fishing bite timer
      if (fishingPhase !== "idle") {
        fishingGroup.visible = true;
        fishingTimer -= dt;
        if (fishingPhase === "waiting") {
          bobberMesh.position.y = 0.18 + Math.sin(elapsed * 3.5) * 0.05;
          if (fishingTimer <= 0) {
            fishingPhase = "bite";
            fishingTimer = 4.5;
            toast = "🎣 浮标剧烈下沉！大鱼咬钩了！立即点击「提竿收线」！！";
          }
        } else if (fishingPhase === "bite") {
          bobberMesh.position.y = -0.05 + Math.sin(elapsed * 22) * 0.14;
          if (fishingTimer <= 0) {
            fishingPhase = "waiting";
            fishingTimer = 3.2 + Math.random() * 3.0;
            toast = "🐟 鱼脱钩跑掉了…浮标已重新稳住，继续等待下一口！";
          }
        }
      } else {
        fishingGroup.visible = false;
      }

      // Free-life action timer & tipsy decay
      if (lifeActionTimer > 0) {
        lifeActionTimer -= dt;
        if (lifeActionTimer <= 0) {
          activeLifeAction = null;
          clearLifeProp();
        }
      }
      if (tipsyLevel > 0) {
        tipsyLevel = Math.max(0, tipsyLevel - dt * 0.035);
      }

      // Keep attached handheld prop smoothly animating at mouth/chest drinking & eating height
      if (activeLifeAction && actorGroup) {
        const prop = actorGroup.getObjectByName("scenic-life-prop");
        if (prop) {
          if (activeLifeAction === "eat_dimsum" || activeLifeAction === "drink_beer" || activeLifeAction === "drink_coffee") {
            const sip = Math.sin(elapsed * 3.8);
            prop.position.y = 1.44 + sip * 0.09;
            prop.position.z = 0.24 - Math.max(0, sip) * 0.06;
            prop.rotation.x = activeLifeAction === "drink_beer" ? -0.45 - Math.max(0, sip) * 0.55 : -0.18;
          } else if (activeLifeAction === "meditate") {
            prop.rotation.y += dt * 1.4;
          }
        }
      }

      // 4-Stage Physical Entry Sequence: 3D Ticket Booth -> Handheld Ticket -> Queue Lane -> Turnstile Scan -> Board!
      let completedRideMode: ScenicRideMode | undefined;
      let turnstileVerified = false;
      if (entryPhase !== "none") {
        entryTimer += dt;
        const entryY = activePlaza.group.position.y;
        const at = (lx: number, lz: number) => scenicPlazaPoint(activePlaza.group, lx, lz);
        const face = (from: { x: number; z: number }, to: { x: number; z: number }) => Math.atan2(to.x - from.x, to.z - from.z);
        if (entryPhase === "booth") {
          const stand = at(-4.4, 17.35);
          overridePlayerPos = { x: stand.x, y: entryY + 0.85, z: stand.z, yaw: face(stand, at(-4.4, 14.5)) };
          if (entryTimer >= 1.35) {
            entryPhase = "queue";
            entryTimer = 0;
            queueAheadCount = heldTicket?.useVip ? 0 : 3;
            toast = heldTicket?.useVip
              ? "⚡ VIP 优速通道免排队！请手持实体门票前往自动验票闸机…"
              : "🚶 正在沿护栏排队通道前进（前方 3 位游客）…";
          }
        } else if (entryPhase === "queue") {
          const queueDur = heldTicket?.useVip ? 0.9 : 2.5;
          const p = Math.min(1, entryTimer / queueDur);
          queueAheadCount = heldTicket?.useVip ? 0 : Math.max(0, Math.ceil((1 - p) * 3));
          // Step cleanly along the front walkway (z = 17.35 -> 16.8) BEFORE turning north into the queue lane
          // so the player NEVER cuts diagonally through the ticket booth counter (front edge at z = 16.28)!
          const queueFrom = p < 0.38 ? at(-4.4, 17.35) : at(0, 16.8);
          const queueTo = p < 0.38 ? at(0, 16.8) : at(0, 8.6);
          const t = p < 0.38 ? p / 0.38 : (p - 0.38) / 0.62;
          overridePlayerPos = {
            x: THREE.MathUtils.lerp(queueFrom.x, queueTo.x, t),
            y: entryY + 0.85,
            z: THREE.MathUtils.lerp(queueFrom.z, queueTo.z, t),
            yaw: face(queueFrom, queueTo),
          };
          if (p >= 1) {
            entryPhase = "turnstile";
            entryTimer = 0;
            turnstileVerifyAnnounced = false;
            toast = "📡 抵达自动验票闸机 · 正在扫描手中门票二维码…";
          }
        } else if (entryPhase === "boarding") {
          const p = Math.min(1, entryTimer / (entryTargetMode === "disneyland" ? 2.5 : 4.5));
          if (entryTargetMode === "ferris") {
            const { x, z: wheelZ } = activeFerris.origin;
            const exit = at(0, 5.8);
            const z = THREE.MathUtils.lerp(exit.z, wheelZ + 2.5, p);
            overridePlayerPos = { x, y: groundHeightAt(x, z) + 0.85, z, yaw: Math.PI };
            if (p >= 1) {
              entryPhase = "none";
              rideMode = "ferris";
              completedRideMode = "ferris";
            }
          } else if (entryTargetMode === "disneyland") {
            const z = THREE.MathUtils.lerp(disneyPlazaZ + 5.8, disneyOrigin.z + 6.2, p);
            overridePlayerPos = { x: disneyOrigin.x, y: groundHeightAt(disneyOrigin.x, z) + 0.85, z, yaw: Math.PI };
            if (p >= 1) {
              entryPhase = "none";
              rideMode = "disneyland";
              completedRideMode = "disneyland";
            }
          } else {
            const { origin: coasterOrigin, cY, rampStartY, rampEnd, deckEdge, deckHeight, rampRun } = activeCoaster;
            const gateExitZ = activePlaza.group.position.z + 5.8;
            const stationZ = coasterOrigin.z + 24;
            const z = THREE.MathUtils.lerp(gateExitZ, stationZ, p);
            const localZ = z - coasterOrigin.z;
            const y = localZ >= rampEnd ? groundHeightAt(coasterOrigin.x, z)
              : cY + THREE.MathUtils.lerp(deckHeight, rampStartY, THREE.MathUtils.clamp((localZ - deckEdge) / rampRun, 0, 1));
            overridePlayerPos = { x: coasterOrigin.x, y: y + 0.85, z, yaw: Math.PI };
            if (p >= 1) {
              entryPhase = "none";
              rideMode = "coaster";
              completedRideMode = "coaster";
            }
          }
        } else if (entryPhase === "turnstile") {
          const t = Math.min(1, entryTimer / 1.35);
          // 0..0.45s: pause at QR scanner lens while green laser scans; 0.45..1.0s: gate swings open & player steps through!
          const gate = at(0, 8.5);
          if (t < 0.45) {
            overridePlayerPos = { x: gate.x, y: entryY + 0.85, z: gate.z, yaw: face(gate, at(0, 6)) };
            activePlaza.scanBeam.visible = true;
            activePlaza.ledMat.color.setHex(0xfacc15);
            activePlaza.ledMat.emissive.setHex(0xf59e0b);
          } else {
            activePlaza.scanBeam.visible = false;
            activePlaza.ledMat.color.setHex(0x22c55e);
            activePlaza.ledMat.emissive.setHex(0x16a34a);
            turnstileOpenAmt = Math.min(1, turnstileOpenAmt + dt * 6.5);
            if (!turnstileVerifyAnnounced) {
              turnstileVerifyAnnounced = true;
              turnstileVerified = true;
              if (heldTicket) heldTicket = { ...heldTicket, verified: true };
              toast = `✅ 滴！验票通过！【${heldTicket?.methodLabel ?? "门票"}】核销成功（${heldTicket?.verifyCode ?? ""}），闸机绿灯放行！`;
            }
            const walkT = (t - 0.45) / 0.55;
            const inside = at(0, activePlaza.id === "wow" ? -32 : activePlaza.id === "hengqin" ? -13 : 5.8);
            overridePlayerPos = {
              x: THREE.MathUtils.lerp(gate.x, inside.x, walkT),
              y: entryY + 0.85,
              z: THREE.MathUtils.lerp(gate.z, inside.z, walkT),
              yaw: face(gate, inside),
            };
          }
          if (t >= 1) {
            const target = entryTargetMode;
            entryPhase = "none";
            entryTimer = 0;
            activePlaza.scanBeam.visible = false;
            if (target === "coaster" || target === "disneyland") {
              entryPhase = "boarding";
              toast = target === "coaster" ? "🎢 已通过验票，沿坡道前往过山车站台。" : "🎠 已通过验票，请前往旋转木马登乘区。";
            } else if (target === "ferris") {
              entryPhase = "boarding";
              toast = activeFerris === xingzhongWheel
                ? "🎡 已通过验票，前往屋顶摩天轮登乘入口。"
                : "🎡 已通过验票，前往摩天轮登乘点。";
            } else if (target === "world_theater") {
              rideMode = "none";
              pendingInteriorName = heldTicket?.attractionName ?? "世界之窗 · 环球演艺室内大剧场";
              completedRideMode = "world_theater";
            } else if (target === "world_plaza") {
              rideMode = "world_plaza";
              completedRideMode = "world_plaza";
              toast = "🗼 已从深南正门入园。铁塔高 108 米，尼亚加拉瀑布宽 82 米、落差 12 米，富士山是 20 米景区山体，都按园内仿建尺寸放置。";
            } else {
            // Transition seamlessly into the actual ride!
            rideMode = target;
            if (target === "hiking" || target === "cable_car") {
              hikeT = 0;
              cableT = 0;
              hikeSummitAnnounced = false;
              hikePeakName = entryHikeOpts?.peakName ?? "梧桐山 · 鹏城第一峰";
              hikePeakElevationM = entryHikeOpts?.peakElevationM ?? 943;
              hikeIsNightView = Boolean(entryHikeOpts?.isNightView);
            } else if (target === "bungee") {
              bungeeClock = 0;
              bungeeSpeedKmh = 0;
              bungeeDoneAnnounced = false;
              bungeeState = "ready";
              hikePeakName = entryHikeOpts?.peakName ?? "澳门旅游塔 · 233m 笨猪跳";
              hikePeakElevationM = entryHikeOpts?.peakElevationM ?? 233;
            } else if (target === "fireworks") {
              hengqinFireworks = activePlaza === hengqinPlaza;
              hikeSummitAnnounced = false;
              hikePeakName = heldTicket?.attractionName ?? "世界之窗 · 夜场烟花秀";
            }
            completedRideMode = target;
            }
          }
        }
      } else if (turnstileOpenAmt > 0) {
        // Smoothly close turnstile glass wings after player passes through
        turnstileOpenAmt = Math.max(0, turnstileOpenAmt - dt * 2.5);
        if (turnstileOpenAmt <= 0.05) {
          activePlaza.ledMat.color.setHex(0xf59e0b);
          activePlaza.ledMat.emissive.setHex(0xf59e0b);
        }
      }
      for (const plaza of ticketPlazas) {
        const open = plaza === activePlaza ? turnstileOpenAmt : 0;
        plaza.flapL.rotation.y = open * 1.32;
        plaza.flapR.rotation.y = -open * 1.32;
      }

      const enterInteriorName = pendingInteriorName ?? undefined;
      pendingInteriorName = null;
      return {
        overridePlayerPos,
        toast,
        setSkyHour,
        cameraSway: tipsyLevel > 0.02 ? Math.sin(elapsed * 2.1) * tipsyLevel * 0.045 : 0,
        completedRideMode,
        turnstileVerified,
        enterInteriorName,
        slopeDeg: rideMode === "hiking" ? hikeSlopeDeg : 0,
        swimPose,
        hikingMoving,
        hikingGroundHeightAt,
      };
    },

    setHikeFreeRoam(free: boolean) {
      hikeFreeRoam = free;
    },

    setRideSpeedScale(scale: number) {
      rideSpeedScale = THREE.MathUtils.clamp(scale, 0.25, 2.5);
    },

    toggleCruiseAnchor() {
      if (cruisePhase === "anchored" || cruisePhase === "boarding") {
        cruisePhase = "weigh_anchor";
        cruisePhaseTimer = 0;
        return { anchored: false, toast: "⛵ 汽笛鸣响！正在起锚收链，游轮重新加速航行！" };
      }
      cruisePhase = "anchored";
      cruisePhaseTimer = 0;
      return { anchored: true, toast: "⚓ 哗啦——铁锚入海！游轮已抛锚停泊，可 360° 赏景拍照或进舱小憩！" };
    },

    toggleCruiseDeckView() {
      cruiseDeckView = cruiseDeckView === "deck" ? "cabin" : "deck";
      return {
        view: cruiseDeckView,
        toast: cruiseDeckView === "cabin"
          ? "🛋️ 已步入下层全景灯光客舱！暖光卡座与全景落地窗尽享海景！"
          : "🌅 已登上顶层露天柚木观景甲板！海风拂面视野开阔！",
      };
    },

    setCruiseNightLights(enabled: boolean) {
      cruiseNightLights = enabled;
      cruisePendingSkyHour = enabled ? 20.5 : 10.5;
    },

    triggerBungeeJump() {
      if (rideMode !== "bungee" || bungeeState === "jumping") {
        return { ok: false, toast: "🪂 正在自由落体弹跳中！" };
      }
      bungeeState = "jumping";
      bungeeClock = 0;
      bungeeDoneAnnounced = false;
      return { ok: true, toast: "🪂 3、2、1——纵身一跃！！感受 135 km/h 极速失重！" };
    },

    resetBungeeLedge() {
      bungeeState = "ready";
      bungeeClock = 0;
      bungeeSpeedKmh = 0;
      bungeeDoneAnnounced = false;
      return { toast: "🪂 已重新升回高空跳台！准备好就点「纵身一跃」或按空格键起跳！" };
    },

    startTicketedEntry(mode, playerPos, actorGroup, ticket, hikeOpts) {
      let localCoasterPlaza = coasterPlaza;
      if (mode === "coaster") {
        activeCoaster = shenzhenCoaster;
        if (ticket.attractionId === "hk_ocean_park") {
          activeCoaster = hongKongCoaster;
          localCoasterPlaza = oceanParkPlaza;
        } else if (ticket.attractionId === "gz_chimelong_coaster") {
          activeCoaster = guangzhouCoaster;
          localCoasterPlaza = chimelongPlaza;
        } else if (ticket.attractionId === "zh_chimelong_parrot") {
          activeCoaster = zhuhaiCoaster;
          localCoasterPlaza = zhuhaiParrotPlaza;
        }
      }
      let localFerrisPlaza = ferrisPlaza;
      if (mode === "ferris") {
        activeFerris = bayGlory;
        if (ticket.attractionId === "fs_shunde_eye") {
          activeFerris = shundeEye;
          localFerrisPlaza = shundePlaza;
        } else if (ticket.attractionId === "zs_qijiang_ferris") {
          activeFerris = xingzhongWheel;
          localFerrisPlaza = xingzhongPlaza;
        } else if (ticket.attractionId === "gz_canton_tower") {
          activeFerris = cantonBubbleWheel;
          localFerrisPlaza = cantonPlaza;
        } else if (ticket.attractionId === "mo_tower") {
          activeFerris = macauSkyWheel;
          localFerrisPlaza = macauSkyPlaza;
        }
      }
      const plazaByMode: Partial<Record<ScenicRideMode, ScenicTicketPlaza>> = {
        ferris: localFerrisPlaza, coaster: localCoasterPlaza, disneyland: disneyPlaza,
        fireworks: wowPlaza, world_plaza: wowPlaza, world_theater: wowPlaza,
      };
      const plaza = mode === "fireworks" && ticket.attractionId === "zh_chimelong_fireworks"
        ? hengqinPlaza
        : plazaByMode[mode];
      if (rideMode === "none" && entryPhase === "none") {
        preRideReturnPos = plaza
          ? scenicPlazaPoint(plaza.group, 4.5, 17.35)
          : hikeOpts?.targetOrigin
            ? {
                x: hikeOpts.targetOrigin.x,
                z: hikeOpts.targetOrigin.z + (mode === "cable_car" || mode === "hiking" ? 42 : 12),
              }
            : { x: playerPos.x, z: playerPos.z };
      }
      fishingPhase = "idle";
      heldTicket = { ...ticket, verified: false };
      attachHandheldTicket(actorGroup, heldTicket);

      // Full 3D Ticket Booth -> Queue Lane -> Turnstile Scan. Ferris stays at Happy Harbor;
      // Window of the World day/night/plaza tickets use the tower-front gate.
      if (plaza) {
        activePlaza = plaza;
        rideMode = "none";
        entryTargetMode = mode;
        entryHikeOpts = hikeOpts;
        entryPhase = "booth";
        entryTimer = 0;
        queueAheadCount = ticket.useVip ? 0 : 3;
        turnstileOpenAmt = 0;
        turnstileVerifyAnnounced = false;
        const p = activePlaza.group.position;
        const stand = scenicPlazaPoint(activePlaza.group, -4.4, 17.35);
        return { x: stand.x, y: p.y, z: stand.z };
      }

      // Other real-world GPS attractions (Coaster / Mountain / Cable Car / Bungee / Cruise / Fireworks):
      // Issue the 3D handheld ticket + mark verified on arrival at that attraction's own real-world location!
      entryPhase = "none";
      heldTicket = { ...ticket, verified: true };
      rideMode = mode;
      rideElapsedSec = 0;
      const targetOrigin = hikeOpts?.targetOrigin;
      if (mode === "hiking" || mode === "cable_car") {
        const targetOrigin = hikeOpts?.targetOrigin;
        hikeT = 0;
        cableT = 0;
        hikeSummitAnnounced = false;
        hikePeakName = hikeOpts?.peakName ?? "梧桐山 · 鹏城第一峰";
        hikePeakElevationM = hikeOpts?.peakElevationM ?? 943;
        hikeIsNightView = Boolean(hikeOpts?.isNightView);
        if (mode === "cable_car") {
          activeCableOrigin = targetOrigin ?? { x: mountainOrigin.x, z: mountainOrigin.z };
          activeCableBaseY = groundHeightAt(activeCableOrigin.x, activeCableOrigin.z);
          mountainGroup.position.set(activeCableOrigin.x, activeCableBaseY, activeCableOrigin.z);
          return { x: activeCableOrigin.x, y: activeCableBaseY + 2, z: activeCableOrigin.z + 40 };
        }
        if (mode === "hiking" && hikePeakName.includes("莲花山")) {
          const sp = realLianhua.trailCurve.getPointAt(0);
          return { x: lianhuaOrigin.x + sp.x, y: lianhuaY + sp.y + 1, z: lianhuaOrigin.z + sp.z };
        }
        if (mode === "hiking" && hikePeakName.includes("梧桐山") && realWutong.ready) {
          const sp = realWutong.trailCurve.getPointAt(0);
          return { x: mountainOrigin.x + sp.x, y: wutongY + sp.y + 1, z: mountainOrigin.z + sp.z };
        }
        activeCableOrigin = targetOrigin ?? { x: mountainOrigin.x, z: mountainOrigin.z };
        activeCableBaseY = groundHeightAt(activeCableOrigin.x, activeCableOrigin.z);
        mountainGroup.position.set(activeCableOrigin.x, activeCableBaseY, activeCableOrigin.z);
        return { x: activeCableOrigin.x, y: activeCableBaseY + 2, z: activeCableOrigin.z + 40 };
      }
      if (mode === "bungee") {
        bungeeClock = 0;
        bungeeSpeedKmh = 0;
        bungeeDoneAnnounced = false;
        bungeeState = "ready";
        hikePeakName = hikeOpts?.peakName ?? "澳门旅游塔 · 233m 笨猪跳";
        hikePeakElevationM = hikeOpts?.peakElevationM ?? 233;
        activeBungeeOrigin = targetOrigin ?? { x: bungeeOrigin.x, z: bungeeOrigin.z };
        activeBungeeBaseY = groundHeightAt(activeBungeeOrigin.x, activeBungeeOrigin.z);
        bungeeTowerGroup.position.set(activeBungeeOrigin.x, activeBungeeBaseY, activeBungeeOrigin.z);
        return { x: activeBungeeOrigin.x, y: activeBungeeBaseY + 62, z: activeBungeeOrigin.z + 7 };
      }
      if (mode === "cruise") {
        const boarding = this.startRide(mode, playerPos, hikeOpts);
        if (boarding) return boarding;
      }
      return { x: playerPos.x, y: groundHeightAt(playerPos.x, playerPos.z), z: playerPos.z };
    },

    startRide(mode, playerPos, hikeOpts) {
      if (rideMode === "none") {
        preRideReturnPos = { x: playerPos.x, z: playerPos.z };
      }
      rideMode = mode;
      fishingPhase = "idle";
      if (mode === "coaster") {
        activeCoaster = shenzhenCoaster;
        return { x: coasterOrigin.x, y: shenzhenCoaster.cY + 3, z: coasterOrigin.z + 24 };
      }
      if (mode === "ferris") {
        activeFerris = bayGlory;
        return { x: ferrisOrigin.x, y: bayGlory.fY + 4, z: ferrisOrigin.z };
      }
      if (mode === "hiking" || mode === "cable_car") {
        const targetOrigin = hikeOpts?.targetOrigin;
        hikeT = 0;
        cableT = 0;
        hikeSummitAnnounced = false;
        hikePeakName = hikeOpts?.peakName ?? "梧桐山 · 鹏城第一峰";
        hikePeakElevationM = hikeOpts?.peakElevationM ?? 943;
        hikeIsNightView = Boolean(hikeOpts?.isNightView);
        if (mode === "hiking" && hikePeakName.includes("莲花山")) {
          const sp = realLianhua.trailCurve.getPointAt(0);
          return { x: lianhuaOrigin.x + sp.x, y: lianhuaY + sp.y + 1, z: lianhuaOrigin.z + sp.z };
        }
        if (mode === "hiking" && hikePeakName.includes("梧桐山") && realWutong.ready) {
          const sp = realWutong.trailCurve.getPointAt(0);
          return { x: mountainOrigin.x + sp.x, y: wutongY + sp.y + 1, z: mountainOrigin.z + sp.z };
        }
        activeCableOrigin = targetOrigin ?? { x: mountainOrigin.x, z: mountainOrigin.z };
        activeCableBaseY = groundHeightAt(activeCableOrigin.x, activeCableOrigin.z);
        mountainGroup.position.set(activeCableOrigin.x, activeCableBaseY, activeCableOrigin.z);
        return { x: activeCableOrigin.x, y: activeCableBaseY + 2, z: activeCableOrigin.z + 40 };
      }
      if (mode === "bungee") {
        bungeeClock = 0;
        bungeeSpeedKmh = 0;
        bungeeDoneAnnounced = false;
        bungeeState = "ready";
        hikePeakName = hikeOpts?.peakName ?? "澳门旅游塔 · 233m 笨猪跳";
        hikePeakElevationM = hikeOpts?.peakElevationM ?? 233;
        return { x: bungeeOrigin.x, y: bY + 62, z: bungeeOrigin.z + 7 };
      }
      if (mode === "cruise") {
        loadCruiseModel();
        cruiseT = 0;
        cruisePhase = "boarding";
        cruisePhaseTimer = 0;
        cruiseAnchorDepth = 1.0;
        cruiseMidAnchorDone = false;
        cruiseDeckView = "deck";
        cruiseSpeedKnots = 0;
        hikePeakName = hikeOpts?.peakName ?? "深圳湾全景航线";
        const isNightCruise = /夜游|星光|维多利亚港/.test(hikePeakName);
        cruiseNightLights = isNightCruise;
        cruisePendingSkyHour = isNightCruise ? 20.5 : null;
        const cOrigin = hikeOpts?.targetOrigin ?? pierOrigin;
        cruiseRoute = buildCruiseRoute(cOrigin, 0.08);
        const startPt = cruiseRoute.getPointAt(0);
        activeCruiseWaterY = isWaterAt?.(startPt.x, startPt.z)
          ? 0.08
          : Math.max(0.08, groundHeightAt(startPt.x, startPt.z));
        if (activeCruiseWaterY !== 0.08) {
          cruiseRoute = buildCruiseRoute(cOrigin, activeCruiseWaterY);
        }
        cruiseGroup.position.set(startPt.x, activeCruiseWaterY, startPt.z);
        return { x: startPt.x, y: activeCruiseWaterY + 5.5, z: startPt.z };
      }
      if (mode === "disneyland") {
        return { x: disneyOrigin.x, y: dY + 2, z: disneyOrigin.z };
      }
      if (mode === "fireworks") {
        hengqinFireworks = false;
        hikeSummitAnnounced = false;
        hikePeakName = hikeOpts?.peakName ?? "世界之窗 · 夜场烟花秀";
        return { x: worldWindowOrigin.x + 40, y: wY + 1, z: worldWindowOrigin.z - 120 };
      }
      if (mode === "swimming") {
        swimDistanceM = 0;
        lastSwimPos = null;
        swimActivity = "swim";
        swimStroke = "freestyle";
        const sOrigin = hikeOpts?.targetOrigin ?? pierOrigin;
        activeSwimOrigin = { x: sOrigin.x, z: sOrigin.z };
        activeSwimIsPool = Boolean(hikeOpts?.peakName.includes("泳池"));
        preRideReturnPos = { x: sOrigin.x, z: sOrigin.z + (activeSwimIsPool ? 6.5 : 4.2) };
        const waterZ = activeSwimIsPool ? sOrigin.z - 2.2 : sOrigin.z - 9.5;
        return { x: sOrigin.x, y: groundHeightAt(sOrigin.x, waterZ), z: waterZ };
      }
      return null;
    },

    getRideSeatSocket(mode) {
      if (mode === "ferris") return activeFerris.ferrisSeatSockets[0] ?? null;
      if (mode === "coaster") return activeCoaster.coasterSeatSocket;
      if (mode === "cable_car") return cableSeatSocket;
      if (mode === "cruise") return cruiseDeckView === "cabin" ? cruiseCabinSocket : cruiseSeatSocket;
      if (mode === "disneyland") return disneySeatSocket;
      if (mode === "fireworks") return hengqinFireworks ? hengqinViewSocket : wowViewSocket;
      return null;
    },

    mountFerrisCompanions(rig) {
      for (const { ferrisCompanionActors, ferrisSeatSockets } of ferrisWheels) {
        if (ferrisCompanionActors.length) continue;
        // Keep 1 co-rider in Cabin #0 (instead of 3 x 20k-tri remy.glb -> saves 30 DC & 40k tris!)
        const outfits: { shirt: number; pants: number; hairColor: number; seed: string }[] = [
          { shirt: 0xe11d48, pants: 0x1e293b, hairColor: 0x2b1d14, seed: "ferris-rider-1" },
        ];
        for (let i = 0; i < outfits.length; i++) {
          const sock = ferrisSeatSockets[i + 1];
          if (!sock) continue;
          const o = outfits[i]!;
          const npc = rig.createActor({
            faceSeed: o.seed,
            shirt: o.shirt,
            pants: o.pants,
            hairColor: o.hairColor,
            gender: i % 2 === 0 ? "female" : "male",
            hairStyle: i === 0 ? "long" : i === 1 ? "cropped" : "ponytail",
            build: i === 1 ? "broad" : "slim",
            faceStyle: i === 1 ? "glasses" : "none",
            accessory: i === 0 ? "tote" : i === 2 ? "hat" : "backpack",
            height: i === 0 ? 0.88 : i === 1 ? 1.0 : 0.91,
          });
          npc.group.traverse((c) => {
            if ((c as THREE.Mesh).isMesh) {
              c.castShadow = false;
              c.receiveShadow = false;
            }
          });
          mountActorToSocket(npc, sock, { pose: "sit" });
          // Immediately evaluate sit/idle pose & lower Mixamo bind-pose arms so gondola NPCs NEVER T-pose!
          npc.setState("idle");
          npc.update(0.1);
          npc.group.traverse((b) => {
            const bn = b.name.toLowerCase();
            if (bn.includes("leftarm") && !bn.includes("fore")) b.rotation.z = 1.24;
            if (bn.includes("rightarm") && !bn.includes("fore")) b.rotation.z = -1.24;
          });
          ferrisCompanionActors.push(npc);
        }
      }
      // Ticket clerks + queue tourists at Happy Harbor and at Window of the World.
      for (const plaza of ticketPlazas) {
        if (!plaza.clerk) {
          const clerk = rig.createActor({
            faceSeed: `${plaza.id}-ticket-clerk`,
            shirt: plaza.id === "wow" ? 0xb45309 : 0x0369a1,
            pants: 0x0f172a,
            hairColor: 0x18181b,
            height: 0.94,
          });
          clerk.group.traverse((c) => {
            if ((c as THREE.Mesh).isMesh) {
              c.castShadow = false;
              c.receiveShadow = false;
            }
          });
          plaza.clerkSocket.add(clerk.group);
          plaza.clerk = clerk;
        }
        if (plaza.tourists.length === 0) {
          // 1 queue tourist per plaza (instead of 3 x 20k-tri remy.glb -> saves 60 DC & 80k tris!)
          const qOutfits = [
            { shirt: 0xf59e0b, pants: 0x1e293b, hairColor: 0x2b1d14, seed: `${plaza.id}-queue-1` },
          ];
          for (let i = 0; i < Math.min(qOutfits.length, plaza.queueSlots.length); i++) {
            const [qx, qz] = plaza.queueSlots[i]!;
            const o = qOutfits[i]!;
            const tourist = rig.createActor({
              faceSeed: o.seed,
              shirt: o.shirt,
              pants: o.pants,
              hairColor: o.hairColor,
              height: 0.93,
            });
            tourist.group.traverse((c) => {
              if ((c as THREE.Mesh).isMesh) {
                c.castShadow = false;
                c.receiveShadow = false;
              }
            });
            tourist.group.position.set(qx, 0, qz);
            tourist.group.rotation.y = Math.PI;
            plaza.group.add(tourist.group);
            plaza.tourists.push({ actor: tourist, baseX: qx, baseZ: qz });
          }
        }
      }
      // Spawn 2 real rigged remy.glb Co-Riders in Roller Coaster Cars #2 & #3
      for (const { coasterCoRiderActors, coasterCoRiderSockets } of coasters) {
        if (coasterCoRiderActors.length) continue;
        const cOutfits = [
          { shirt: 0x38bdf8, pants: 0x1e293b, hairColor: 0x18181b, gender: "male" as const, hairStyle: "cropped" as const, build: "broad" as const, faceStyle: "glasses" as const, height: 1.01, seed: "coaster-rider-2" },
          { shirt: 0xf472b6, pants: 0xf8fafc, hairColor: 0x6b3e26, gender: "female" as const, hairStyle: "ponytail" as const, build: "slim" as const, faceStyle: "none" as const, height: 0.88, seed: "coaster-rider-3" },
        ];
        for (let i = 0; i < coasterCoRiderSockets.length; i++) {
          const sock = coasterCoRiderSockets[i]!;
          const o = cOutfits[i]!;
          const rider = rig.createActor({
            faceSeed: o.seed,
            shirt: o.shirt,
            pants: o.pants,
            hairColor: o.hairColor,
            gender: o.gender,
            hairStyle: o.hairStyle,
            build: o.build,
            faceStyle: o.faceStyle,
            height: o.height,
          });
          rider.group.traverse((c) => {
            if ((c as THREE.Mesh).isMesh) {
              c.castShadow = false;
              c.receiveShadow = false;
            }
          });
          mountActorToSocket(rider, sock, { pose: "sit" });
          coasterCoRiderActors.push(rider);
        }
      }
      // Spawn 3 diverse Fellow Cruise Passengers on the Luxury Cruise Ship upper deck!
      if (cruisePassengerActors.length === 0) {
        const pOutfits = [
          {
            shirt: 0xfb7185, pants: 0xf8fafc, hairColor: 0x6b3e26, skinTone: 0xf6d5b8,
            gender: "female" as const, hairStyle: "long" as const, build: "slim" as const,
            faceStyle: "none" as const, accessory: "hat", height: 0.88, seed: "cruise-pax-1",
          },
          {
            shirt: 0x38bdf8, pants: 0xe2e8f0, hairColor: 0x18181b, skinTone: 0xe6b896,
            gender: "male" as const, hairStyle: "cropped" as const, build: "broad" as const,
            faceStyle: "glasses" as const, accessory: "backpack", height: 1.03, seed: "cruise-pax-2",
          },
          {
            shirt: 0xfacc15, pants: 0x1e3a8a, hairColor: 0x3b2314, skinTone: 0xf2c8a2,
            gender: "female" as const, hairStyle: "bun" as const, build: "average" as const,
            faceStyle: "glasses" as const, accessory: "tote", height: 0.92, seed: "cruise-pax-3",
          },
        ];
        for (let i = 0; i < cruisePassengerSockets.length; i++) {
          const sock = cruisePassengerSockets[i]!;
          const o = pOutfits[i]!;
          const pax = rig.createActor({
            faceSeed: o.seed,
            shirt: o.shirt,
            pants: o.pants,
            hairColor: o.hairColor,
            skinTone: o.skinTone,
            gender: o.gender,
            hairStyle: o.hairStyle,
            build: o.build,
            faceStyle: o.faceStyle,
            accessory: o.accessory,
            height: o.height,
          });
          pax.group.traverse((c) => {
            if ((c as THREE.Mesh).isMesh) {
              c.castShadow = false;
              c.receiveShadow = false;
            }
          });
          sock.add(pax.group);
          cruisePassengerActors.push(pax);
        }
      }
    },

    stopRide() {
      let ret = preRideReturnPos ?? { x: coasterOrigin.x + 12, z: coasterOrigin.z + 26 };
      // Safety guard: NEVER drop the player in the middle of the sea after ending a cruise or water ride!
      // If the return anchor is over water, spiral outward to the nearest solid dry shore (+10m inland).
      if (isWaterAt?.(ret.x, ret.z)) {
        let foundLand: { x: number; z: number } | null = null;
        for (let r = 14; r <= 320 && !foundLand; r += 14) {
          for (let k = 0; k < 16; k++) {
            const ang = (k / 16) * Math.PI * 2;
            const tx = ret.x + Math.cos(ang) * r;
            const tz = ret.z + Math.sin(ang) * r;
            if (!isWaterAt(tx, tz)) {
              const inX = tx + Math.cos(ang) * 10;
              const inZ = tz + Math.sin(ang) * 10;
              foundLand = !isWaterAt(inX, inZ) ? { x: inX, z: inZ } : { x: tx, z: tz };
              break;
            }
          }
        }
        ret = foundLand ?? { x: coasterOrigin.x + 12, z: coasterOrigin.z + 26 };
      }
      rideMode = "none";
      entryPhase = "none";
      heldTicket = null;
      clearHeldTicketProp();
      swimRippleGroup.visible = false;
      preRideReturnPos = null;
      return ret;
    },

    castFishingLine(playerPos, facingYaw) {
      rideMode = "none";
      const gy = groundHeightAt(playerPos.x, playerPos.z);
      fishingGroup.position.set(playerPos.x, gy, playerPos.z);
      fishingGroup.rotation.y = facingYaw;
      fishingGroup.visible = true;
      fishingPhase = "waiting";
      fishingTimer = 2.6 + Math.random() * 2.8;
    },

    reelFishingLine() {
      if (fishingPhase !== "bite") {
        fishingPhase = "waiting";
        fishingTimer = 2.8 + Math.random() * 2.5;
        return { caught: false, message: "🎣 提竿太早啦！等浮标剧烈抖动下沉再提竿~" };
      }
      // Weighted GBA fish roll
      const roll = Math.random();
      let acc = 0;
      let picked: (typeof GBA_FISH_TABLE)[number] = GBA_FISH_TABLE[0];
      for (const f of GBA_FISH_TABLE) {
        acc += f.weight;
        if (roll <= acc) {
          picked = f;
          break;
        }
      }
      fishingPhase = "waiting";
      fishingTimer = 3.0 + Math.random() * 2.6;
      fishCaughtCount += 1;
      fishLeapT = 0;
      leapingFishRig.bodyMat.color.setHex(picked.isKing ? 0xfacc15 : 0x38bdf8);
      return {
        caught: true,
        fishName: picked.name,
        reward: picked.reward,
        message: picked.isKing
          ? `👑 爆护鱼王！！水花四溅钓起【${picked.name}】，海鲜市场现卖 +¥${picked.reward}！`
          : `🐟 漂亮！钓上一条【${picked.name}】，海鲜市场现卖 +¥${picked.reward}！`,
      };
    },

    launchCustomFirework(style = "gold") {
      const palette = style === "gold" ? [0xfacc15, 0xfef08a, 0xf59e0b] : [0xff2e63, 0x00f5ff, 0xc084fc];
      for (let i = 0; i < 3; i++) {
        const idx = Math.floor(Math.random() * FW_SHELLS);
        const sh = fwShells[idx]!;
        sh.phase = 0;
        const col = new THREE.Color(palette[i % palette.length]!);
        sh.color.copy(col);
        for (let k = 0; k < SPARKS_PER_SHELL; k++) {
          fwSparkInst.setColorAt(idx * SPARKS_PER_SHELL + k, col);
        }
      }
      if (fwSparkInst.instanceColor) fwSparkInst.instanceColor.needsUpdate = true;
      return {
        toast: style === "gold"
          ? "🎆 轰——亲手点燃「金色牡丹」三连定制礼花，点亮大湾区夜空！"
          : "🌈 咻——「七彩流光瀑布」定制烟花凌空绽放！",
      };
    },

    stopFishing() {
      fishingPhase = "idle";
      fishingGroup.visible = false;
    },

    triggerLifeAction(action, actorGroup) {
      clearLifeProp();
      activeLifeAction = action;
      lifeActionTimer = 6.5;

      if (actorGroup) {
        const prop = new THREE.Group();
        prop.name = "scenic-life-prop";
        if (action === "eat_dimsum") {
          const bowl = new THREE.Mesh(
            new THREE.CylinderGeometry(0.11, 0.075, 0.08, 12),
            new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2 }),
          );
          const food = new THREE.Mesh(
            new THREE.SphereGeometry(0.085, 10, 8),
            new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.55 }),
          );
          food.scale.y = 0.5;
          food.position.y = 0.03;
          prop.add(bowl, food);
          prop.position.set(0.16, 1.24, 0.34);
        } else if (action === "drink_beer") {
          const bottle = new THREE.Mesh(
            new THREE.CylinderGeometry(0.026, 0.036, 0.24, 10),
            new THREE.MeshPhysicalMaterial({ color: 0xb45309, roughness: 0.12, clearcoat: 1.0 }),
          );
          const foam = new THREE.Mesh(
            new THREE.SphereGeometry(0.032, 8, 8),
            new THREE.MeshStandardMaterial({ color: 0xfefce8, roughness: 0.8 }),
          );
          foam.position.y = 0.13;
          prop.add(bottle, foam);
          prop.position.set(0.18, 1.26, 0.32);
          tipsyLevel = Math.min(1, tipsyLevel + 0.45);
        } else if (action === "drink_coffee") {
          const cup = new THREE.Mesh(
            new THREE.CylinderGeometry(0.042, 0.034, 0.14, 12),
            new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.4 }),
          );
          const lid = new THREE.Mesh(
            new THREE.CylinderGeometry(0.045, 0.045, 0.02, 12),
            new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 }),
          );
          lid.position.y = 0.08;
          prop.add(cup, lid);
          prop.position.set(0.18, 1.24, 0.32);
        } else if (action === "meditate") {
          const aura = new THREE.Mesh(
            new THREE.TorusGeometry(0.85, 0.035, 8, 32),
            new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72 }),
          );
          aura.rotation.x = Math.PI / 2;
          aura.position.y = 0.08;
          prop.add(aura);
        }
        if (prop.children.length > 0) {
          if (action === "eat_dimsum" || action === "drink_beer" || action === "drink_coffee") {
            // Unified RightHand bone socket binding via motionBinding.ts!
            attachPropToHandSocket(actorGroup, prop, "scenic-life-prop", "RightHand");
          } else {
            actorGroup.add(prop);
          }
          lastActorWithProp = actorGroup;
        }
      }

      if (action === "eat_dimsum") {
        return { hungerDelta: 45, energyDelta: 15, moodDelta: 20, toast: "🍜 正在大快朵颐广式烧鹅虾饺！饱腹 +45 · 心情 +20" };
      }
      if (action === "drink_beer") {
        return { hungerDelta: 10, energyDelta: 5, moodDelta: 35, toast: "🍻 干杯！精酿啤酒微醺上头 · 心情 +35（视野微醺轻晃）" };
      }
      if (action === "drink_coffee") {
        return { hungerDelta: 5, energyDelta: 38, moodDelta: 18, toast: "☕ 喝了一杯手冲港式冻柠茶/拿铁 · 精力 +38 · 神清气爽！" };
      }
      if (action === "meditate") {
        return { hungerDelta: 0, energyDelta: 40, moodDelta: 28, toast: "🧘 原地咏春吐纳打坐 · 精力 +40 · 心情 +28" };
      }
      if (action === "dance_street") {
        return { hungerDelta: -5, energyDelta: -8, moodDelta: 36, toast: "💃 街头即兴热舞蹦迪！周边市民纷纷围观喝彩 · 心情 +36" };
      }
      return { hungerDelta: 0, energyDelta: 0, moodDelta: 22, toast: "🤳 摆出湾区游客打卡姿势自拍留念！心情 +22" };
    },

    getAttractionLocations() {
      return {
        coaster: coasterOrigin,
        happyValleyTicketBooth: scenicPlazaPoint(coasterPlaza.group, -4.4, 17.35),
        ferris: ferrisOrigin,
        worldWindow: worldWindowOrigin,
        pier: pierOrigin,
      };
    },

    snapshot() {
      let alt = 0;
      if (rideMode === "coaster") {
        alt = Math.round(activeCoaster.coasterCurve.getPointAt(coasterT % 1).y);
      } else if (rideMode === "ferris") {
        activeFerris.ferrisCabins[0]!.getWorldPosition(_tmpWp);
        alt = Math.max(0, Math.round(_tmpWp.y - activeFerris.fY));
      } else if (rideMode === "hiking") {
        alt = Math.round(hikeT * hikePeakElevationM);
      } else if (rideMode === "cable_car") {
        alt = Math.round(cableT * hikePeakElevationM);
      } else if (rideMode === "bungee") {
        alt = bungeeState === "ready"
          ? hikePeakElevationM
          : Math.round(hikePeakElevationM * Math.max(0.08, Math.min(1, 0.25 + 0.75 * Math.exp(-0.46 * Math.max(0, bungeeClock)))));
      }
      return {
        rideMode,
        entryPhase,
        heldTicket,
        queueAheadCount,
        rideSpeedKmh: rideMode === "coaster" ? coasterSpeedKmh : rideMode === "bungee" ? bungeeSpeedKmh : rideMode === "cruise" ? Math.round(cruiseSpeedKnots) : 0,
        rideAltitudeM: alt,
        hikeProgressPct: Math.round((rideMode === "cable_car" ? cableT : hikeT) * 100),
        hikePeakName,
        hikeSummitReached: rideMode === "cable_car" ? cableT >= 1 : rideMode === "bungee" ? bungeeDoneAnnounced : hikeT >= 1,
        hikeSlopeDeg,
        hikeFreeRoam,
        fishingPhase,
        activeLifeAction,
        tipsyLevel,
        rideElapsedSec,
        rideSpeedScale,
        cruiseProgressPct: Math.round((cruiseT % 1) * 100),
        cruisePhase,
        cruiseAnchorDown: cruiseAnchorDepth > 0.5,
        cruiseDeckView,
        cruiseNightLights,
        bungeeState,
        swimDistanceM: Math.round(swimDistanceM),
        swimActivity,
        swimStroke,
        fishCaughtCount,
      };
    },

    setSwimActivity(activity) {
      swimActivity = activity;
      lastSwimPos = null;
      if (activity === "sunbathe") {
        const targetPos = activeSwimIsPool
          ? { x: activeSwimOrigin.x - 2.5, z: activeSwimOrigin.z + 5.4 }
          : { x: activeSwimOrigin.x + 1.35, z: activeSwimOrigin.z - 1.5 };
        return {
          toast: activeSwimIsPool
            ? "☀️ 已上池畔白色度假躺椅晒太阳！暖阳日光浴中，心情与体力持续恢复！"
            : "☀️ 已躺上沙滩遮阳伞躺椅晒太阳！听着海浪吹着海风，心情与体力持续恢复！",
          targetPos,
        };
      }
      const waterPos = activeSwimIsPool
        ? { x: activeSwimOrigin.x, z: activeSwimOrigin.z - 2.2 }
        : { x: activeSwimOrigin.x, z: activeSwimOrigin.z - 9.5 };
      return {
        toast: activeSwimIsPool
          ? "🏊 扑通！已重新跃入 28°C 蓝光恒温泳道自由畅游！"
          : "🏊 扑通！已重新跃入碧蓝海浪自由畅游！",
        targetPos: waterPos,
      };
    },

    setSwimStroke(stroke) {
      swimStroke = stroke;
      const label = stroke === "freestyle" ? "自由泳（高速划水）" : stroke === "breaststroke" ? "蛙泳（标准节奏）" : "仰泳（悠闲漂浮）";
      return { toast: `🏊 已切换泳姿：${label}！` };
    },

    mountainHeightAt(wx: number, wz: number): number | null {
      let bestY: number | null = null;
      if (realLianhua.ready && realLianhua.group.visible) {
        const lx = wx - lianhuaOrigin.x;
        const lz = wz - lianhuaOrigin.z;
        if (Math.abs(lx) <= 600 && Math.abs(lz) <= 600) {
          const h = realLianhua.heightAtLocal(lx, lz);
          if (h > 0.05) bestY = lianhuaY + h;
        }
      }
      if (realWutong.ready && realWutong.group.visible) {
        const lx = wx - mountainOrigin.x;
        const lz = wz - mountainOrigin.z;
        if (Math.abs(lx) <= 900 && Math.abs(lz) <= 900) {
          const h = realWutong.heightAtLocal(lx, lz);
          if (h > 0.05) {
            const wy = wutongY + h;
            bestY = bestY === null ? wy : Math.max(bestY, wy);
          }
        }
      }
      return bestY;
    },

    dispose() {
      scenicDisposed = true;
      if (physics) for (const collider of mountainColliders.values()) physics.world.removeCollider(collider, true);
      mountainColliders.clear();
      if (cruiseModel) disposeCruiseModel(cruiseModel);
      clearLifeProp();
      scene.remove(root);
      scene.remove(cabinPointLight, deckWarmLight);
      scene.remove(fishingGroup);
      scene.remove(swimRippleGroup);
      for (const coaster of coasters) coaster.dispose();
      for (const wheel of ferrisWheels) wheel.dispose();
      scenicWaterfall.dispose();
      wowViewSocket.removeFromParent();
    },
  };
}
