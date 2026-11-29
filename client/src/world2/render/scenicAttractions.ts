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
import type { ScenicActionKind } from "../data/gba11ScenicCatalog";
import type { CharacterActor, CharacterRig } from "../gameplay/character";
import { attachPropToHandSocket, mountActorToSocket } from "../gameplay/motionBinding";
import { createRealSrtmMountain, type RealSrtmMountainResult } from "./realMountainTerrain";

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

export type ScenicEntryPhase = "none" | "booth" | "queue" | "turnstile";

export interface ScenicHeldTicket {
  attractionName: string;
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
  fishingPhase: FishingPhase;
  activeLifeAction: FreeLifeActionId | null;
  tipsyLevel: number; // 0..1
  /** Viewpoint markers the player has walked up to this session (ids from getViewpoints()). */
  viewpointsReached?: string[];
}

/**
 * Walk-up entry point for one playable scenic site.
 *
 * VERIFIED GAP (2026-11-29): the 8 playable 3D sites render at their real GPS
 * spots, but only 欢乐港湾 / 欢乐谷 have an in-range WidePlace E-prompt at the
 * rendered site (欢乐港湾 7 m, 欢乐谷 entrance 0 m from its anchor); the WOW
 * plaza, pier, both mountain trailheads/summits, Disney castle plaza and Macau
 * Tower have none — you walk up to the big rendered attraction and nothing
 * happens. These points sit AT the rendered attraction / trailhead so the
 * existing E-prompt -> ticket-hall flow can fire there.
 */
export interface ScenicEntryPoint {
  /** gba11ScenicCatalog id — the ticket hall opens with this spot pre-selected. */
  specId: string;
  name: string;
  emoji: string;
  actionKind: ScenicActionKind;
  x: number;
  z: number;
  radiusM: number;
  /**
   * Name to hand to the existing server-verified visit path
   * (World2App recordLegacyAtlasVisit -> api.world2VisitPlace). Must match a
   * WORLD2_SCENIC anchor name, otherwise the server's 30 m anchor match fails.
   */
  checkInName: string;
  /**
   * True only where a WORLD2_SCENIC anchor sits within 30 m of this point
   * (the server's world2VisitPlace limit). False entries still open the ticket
   * hall — they just cannot complete a server check-in until an anchor lands
   * nearby (server/src/world2Scenic.ts, not this file).
   */
  serverCheckIn: boolean;
}

/** One in-world viewpoint marker: a sign board + ground ring the player walks up to. */
export interface ScenicViewpoint {
  id: string;
  name: string;
  sub: string;
  x: number;
  z: number;
}

export interface ScenicAttractionsSystem {
  update(
    dt: number,
    playerPos: { x: number; z: number },
    actorGroup: THREE.Object3D | null | undefined,
    visible: boolean,
  ): {
    overridePlayerPos?: { x: number; y: number; z: number; yaw: number };
    toast?: string;
    cameraSway?: number;
    setSkyHour?: number;
    completedRideMode?: ScenicRideMode;
    turnstileVerified?: boolean;
    /** Set once, the frame the world-window theater gate opens. */
    enterInteriorName?: string;
    /** Nearest walk-up scenic entry point (only while on foot, not riding/entering). */
    nearestEntry?: ScenicEntryPoint & { distM: number };
    /** Set once, the frame the player first walks up to a viewpoint marker. */
    viewpointReached?: { id: string; name: string; reachedCount: number; totalCount: number };
    /** Set once, the frame a hike / cable-car run first reaches the summit. */
    summitReached?: { peakName: string; elevationM: number };
    /** Attraction the turnstile just verified (held ticket name). */
    turnstileAttractionName?: string;
    /** Attraction whose entry sequence just completed (held ticket name). */
    completedAttractionName?: string;
  };
  startRide(
    mode: ScenicRideMode,
    playerPos: { x: number; z: number },
    hikeOpts?: { peakName: string; peakElevationM: number; isNightView?: boolean },
  ): { x: number; y: number; z: number } | null;
  /** Runs the authentic 3D Ticket Booth -> Handheld Ticket -> Queue Lane -> Turnstile Scan -> Board sequence! */
  startTicketedEntry(
    mode: ScenicRideMode,
    playerPos: { x: number; z: number },
    actorGroup: THREE.Object3D | null | undefined,
    ticket: Omit<ScenicHeldTicket, "verified">,
    hikeOpts?: { peakName: string; peakElevationM: number; isNightView?: boolean },
  ): { x: number; y: number; z: number };
  /** Returns the scene-graph SeatSocket for unified `mountActorToSocket` binding (zero jitter!). */
  getRideSeatSocket(mode: ScenicRideMode): THREE.Object3D | null;
  /** Seats 3 real rigged `remy.glb` companion NPCs inside Ferris Wheel Cabin #0 via `mountActorToSocket`. */
  mountFerrisCompanions(rig: CharacterRig): void;
  stopRide(): { x: number; z: number } | null;
  castFishingLine(playerPos: { x: number; z: number }, facingYaw: number): void;
  reelFishingLine(): { caught: boolean; fishName?: string; reward?: number; message: string };
  stopFishing(): void;
  triggerLifeAction(action: FreeLifeActionId, actorGroup: THREE.Object3D | null | undefined): {
    hungerDelta: number;
    energyDelta: number;
    moodDelta: number;
    toast: string;
  };
  getAttractionLocations(): {
    coaster: { x: number; z: number };
    ferris: { x: number; z: number };
    worldWindow: { x: number; z: number };
    pier: { x: number; z: number };
  };
  /** Walk-up entry points for the 8 playable scenic sites (see ScenicEntryPoint). */
  getEntryPoints(): ScenicEntryPoint[];
  /** In-world viewpoint markers (see ScenicViewpoint). */
  getViewpoints(): ScenicViewpoint[];
  /** Live SRTM mountains (visual height field + origins) for free-roam hiking. */
  getMountains(): {
    lianhua: RealSrtmMountainResult;
    wutong: RealSrtmMountainResult;
    lianhuaOrigin: { x: number; z: number };
    wutongOrigin: { x: number; z: number };
    lianhuaBaseY: number;
    wutongBaseY: number;
  };
  snapshot(): ScenicSnapshot;
  dispose(): void;
}

const GBA_FISH_TABLE = [
  { name: "珠江野生海鲈鱼", reward: 120, weight: 0.35 },
  { name: "深圳湾黄金鲳", reward: 260, weight: 0.30 },
  { name: "伶仃洋青衣石斑", reward: 580, weight: 0.22 },
  { name: "大鹏湾龙虾王", reward: 920, weight: 0.09 },
  { name: "传说·南海蓝鳍金枪鱼", reward: 1680, weight: 0.04 },
];

export function createScenicAttractionsSystem(
  scene: THREE.Scene,
  groundHeightAt: (x: number, z: number) => number,
  anchorCenter: { x: number; z: number },
): ScenicAttractionsSystem {
  const root = new THREE.Group();
  root.name = "world2-scenic-attractions";
  scene.add(root);

  // Place every attraction at its EXACT 1:1 real-world GBA GPS coordinate (never invented near spawn!)
  const coasterOrigin = gbaEnu(22.54160, 113.98021);    // 深圳欢乐谷 (华侨城，空旷轨道区 minBldg=41m, minRoad=84m)
  // Exact 1:1 real-world OH Bay seaside park lawn coordinate (matching gbaLandmarks.ts:144, 67m clear of all buildings & 142m clear of roads!)
  const ferrisOrigin = gbaEnu(22.54632, 113.87868);     // 宝安欢乐港湾「湾区之光」摩天轮
  // Published Eiffel replica: 22.5370361°N, 113.9693083°E. The old pack point sat ~420 m too far east.
  const worldWindowOrigin = gbaEnu(22.5370361, 113.9693083);
  const pierOrigin = gbaEnu(22.5210, 113.9510);         // 深圳湾公园观海栈道
  const mountainOrigin = gbaEnu(22.5762, 114.2138);     // 深圳梧桐山 (鹏城第一峰 943.7m)
  const lianhuaOrigin = gbaEnu(22.5535, 114.0585);      // 深圳莲花山公园 (福田 106m 多山头)
  const disneyOrigin = gbaEnu(22.31336, 114.04153);     // 香港迪士尼乐园 (大屿山奇妙梦想城堡广场 minBldg=36m, minRoad=79m)
  const bungeeOrigin = gbaEnu(22.1797, 113.5367);       // 澳门旅游塔 233m 蹦极塔
  void anchorCenter;

  // -------------------------------------------------------------------------
  // 1. 🎢 Happy Valley Roller Coaster (Twin-Rail Steel Track + Station + Banked 3-Car Train + Wind FX)
  // -------------------------------------------------------------------------
  const coasterGroup = new THREE.Group();
  const cY = groundHeightAt(coasterOrigin.x, coasterOrigin.z);
  coasterGroup.position.set(coasterOrigin.x, cY, coasterOrigin.z);
  root.add(coasterGroup);

  const coasterPoints = [
    new THREE.Vector3(0, 2.2, 24),
    new THREE.Vector3(0, 14.5, 6),
    new THREE.Vector3(2, 34.0, -16),  // 34m high lift hill peak!
    new THREE.Vector3(18, 30.5, -28),
    new THREE.Vector3(32, 4.8, -10),  // Screaming 72-deg first drop!
    new THREE.Vector3(26, 20.5, 14),  // Airtime camelback
    new THREE.Vector3(12, 11.5, 29),  // Banked helix turn
    new THREE.Vector3(-18, 18.5, 22),
    new THREE.Vector3(-30, 7.2, 0),
    new THREE.Vector3(-18, 3.0, -18),
    new THREE.Vector3(-4, 2.2, 12),
  ];
  const coasterCurve = new THREE.CatmullRomCurve3(coasterPoints, true, "catmullrom", 0.45);
  const trackGeo = new THREE.TubeGeometry(coasterCurve, 150, 0.34, 8, true);
  const trackMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.62, roughness: 0.28 });
  const trackMesh = new THREE.Mesh(trackGeo, trackMat);
  coasterGroup.add(trackMesh);

  // Twin parallel chrome running rails + 96 instanced steel crosstie ribs (only 3 Draw Calls total!)
  const railChromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.22 });
  const railLeftPts: THREE.Vector3[] = [];
  const railRightPts: THREE.Vector3[] = [];
  const RIB_COUNT = 96;
  const ribGeo = new THREE.BoxGeometry(1.42, 0.14, 0.16);
  const ribInst = new THREE.InstancedMesh(ribGeo, trackMat, RIB_COUNT);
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
  const railLeftMesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railLeftPts, true), 120, 0.085, 6, true), railChromeMat);
  const railRightMesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railRightPts, true), 120, 0.085, 6, true), railChromeMat);
  coasterGroup.add(ribInst, railLeftMesh, railRightMesh);

  // Instanced steel support columns under track (18 columns -> 1 Draw Call!)
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.55, roughness: 0.38 });
  const colGeo = new THREE.CylinderGeometry(0.28, 0.38, 1, 8);
  const colInst = new THREE.InstancedMesh(colGeo, pillarMat, 18);
  let colCount = 0;
  for (let i = 0; i < 18; i++) {
    const pt = coasterCurve.getPointAt(i / 18);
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
  const stationDeck = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.9, 10.5), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72 }));
  stationDeck.position.set(0, 0.95, 23.5);
  const stationCanopy = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.32, 11.0), new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.45, roughness: 0.35 }));
  stationCanopy.position.set(0, 5.4, 23.5);
  const stationArchGlow = new THREE.Mesh(new THREE.BoxGeometry(8.24, 0.14, 11.04), new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 0.9 }));
  stationArchGlow.position.set(0, 5.2, 23.5);
  coasterGroup.add(stationDeck, stationCanopy, stationArchGlow);

  // 3-Car Sleek Open-Cockpit Coaster Train + Co-Rider SeatSockets + Wind Speed Streaks!
  const carMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.52, roughness: 0.22 });
  const accentRedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.46, roughness: 0.25 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.4 });
  const coasterCars: THREE.Group[] = [];
  const coasterCoRiderSockets: THREE.Object3D[] = [];
  const coasterCoRiderActors: CharacterActor[] = [];
  for (let c = 0; c < 3; c++) {
    const car = new THREE.Group();
    const bogie = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.26, 1.55), trimMat);
    bogie.position.y = 0.54;
    const floor = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.16, 2.28), trimMat);
    floor.position.y = 0.76;
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.58, 2.24), carMat);
    leftWall.position.set(-0.7, 1.08, 0);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.58, 2.24), carMat);
    rightWall.position.set(0.7, 1.08, 0);
    const backrest = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.92, 0.18), accentRedMat);
    backrest.position.set(0, 1.28, -0.96);
    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.48, 0.56), c === 0 ? accentRedMat : carMat);
    nose.position.set(0, 1.04, 1.08);
    // Over-the-shoulder U-shaped safety harness bar
    const lapBar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.32, 10), trimMat);
    lapBar.rotation.z = Math.PI / 2;
    lapBar.position.set(0, 1.34, 0.28);
    car.add(bogie, floor, leftWall, rightWall, backrest, nose, lapBar);
    const seatSock = new THREE.Object3D();
    seatSock.name = `coaster-seat-socket-${c}`;
    seatSock.position.set(0, 0.84, 0.05);
    car.add(seatSock);
    if (c > 0) coasterCoRiderSockets.push(seatSock);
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

  // -------------------------------------------------------------------------
  // 2. 🎡 Bay Glory Ferris Wheel (42m Tall + 16 Glass Panoramic Gondolas)
  // -------------------------------------------------------------------------
  const ferrisGroup = new THREE.Group();
  const fY = groundHeightAt(ferrisOrigin.x, ferrisOrigin.z);
  ferrisGroup.position.set(ferrisOrigin.x, fY, ferrisOrigin.z);
  root.add(ferrisGroup);

  const WHEEL_RADIUS = 19.5;
  const HUB_Y = 23.0;
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.72, roughness: 0.25 });
  const neonRingMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.35,
    roughness: 0.2,
  });

  // A-frame support legs placed OUTSIDE the twin rims (z = ±3.2) so legs NEVER touch cabins!
  const RIM_Z = 2.55; // Twin rims at z = -2.55 and z = +2.55 -> 5.1m wide bay, 0.85m clearance on each side of cabin!
  for (const sx of [-1, 1]) {
    for (const sz of [-3.35, 3.35]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.72, HUB_Y + 3.5, 10), wheelMat);
      leg.position.set(sx * 7.4, HUB_Y * 0.5, sz);
      leg.rotation.z = sx * 0.31;
      ferrisGroup.add(leg);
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

  // -------------------------------------------------------------------------
  // 2b. 🎫 3D 景区售票厅 + 美团/微信/支付宝扫码立牌 + 蛇形排队通道 + 自动验票闸机
  //     同一套闸机可以落在欢乐港湾，也可以落在世界之窗塔前广场。
  // -------------------------------------------------------------------------
  interface ScenicTicketPlaza {
    id: "ferris" | "wow";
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

  const boothBodyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.35 });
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

  const buildTicketPlaza = (
    id: "ferris" | "wow",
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
    const boothFloor = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.08, 2.8), boothBodyMat);
    boothFloor.position.y = 0.04;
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
    const clerkSocket = new THREE.Object3D();
    clerkSocket.position.set(0, 0.08, 0.45);
    boothGroup.add(clerkSocket);

    const stanchionPts: [number, number][] = [
      [-1.4, 15.4], [0.2, 15.4], [1.8, 15.4],
      [-1.4, 12.8], [0.2, 12.8], [1.8, 12.8],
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
      [0, 1], [1, 2], [3, 4], [4, 5], [0, 3], [2, 5], [3, 6], [5, 7], [6, 8], [7, 9],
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
    { x: ferrisOrigin.x, y: fY, z: ferrisOrigin.z },
    "湾区之光 · 售票厅",
    "#38bdf8",
    0x38bdf8,
    0x0284c7,
  );
  const wowGate = { x: worldWindowOrigin.x + 70, z: worldWindowOrigin.z - 210 };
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

  // 3b-legacy: Mountain Peak Cable Car & Golden Sunrise Viewing Deck
  const mountainGroup = new THREE.Group();
  const mY = groundHeightAt(mountainOrigin.x, mountainOrigin.z);
  mountainGroup.position.set(mountainOrigin.x, mY, mountainOrigin.z);
  root.add(mountainGroup);

  const rockMat = new THREE.MeshStandardMaterial({ color: 0x525b66, roughness: 0.9, metalness: 0.05 });
  const lushMat = new THREE.MeshStandardMaterial({ color: 0x2d6a3e, roughness: 0.86 });
  const pineMat = new THREE.MeshStandardMaterial({ color: 0x1e4d2b, roughness: 0.88 });
  const deckWoodMat = new THREE.MeshStandardMaterial({ color: 0x9a6332, roughness: 0.68 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0xd6b083, roughness: 0.65 });

  // Natural terraced Lingnan green mountain (flat summit plateau at y=34m — ZERO rock behind camera!)
  const mBase = new THREE.Mesh(new THREE.CylinderGeometry(10.5, 44, 34, 16), lushMat);
  mBase.position.y = 17;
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
  // Lush mountain pines encircling the slope below the viewing deck
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const pine = new THREE.Mesh(new THREE.ConeGeometry(2.4, 6.2, 7), pineMat);
    pine.position.set(Math.cos(ang) * 14.5, 31.5 + (i % 3) * 0.8, Math.sin(ang) * 14.5);
    mountainGroup.add(pine);
  }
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
  mountainGroup.add(mBase, summitDeck, deckRail, peakBoulder, cloudSea1, cloudSea2, sunriseOrb, sunriseHalo);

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

  // 3c. 🚠 Aerial Cable Car / Peak Tram Line (from base to mountain summit) + Overhead Pulley Carriage
  const cableStart = new THREE.Vector3(0, 2.2, 42);
  const cableEnd = new THREE.Vector3(0, 35.6, 4.5);
  const cableCurve = new THREE.LineCurve3(cableStart, cableEnd);
  const cableLine = new THREE.Mesh(
    new THREE.TubeGeometry(cableCurve, 12, 0.08, 6, false),
    new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.85, roughness: 0.25 }),
  );
  // Summit Hexagonal Lingnan Viewing Pavilion (鹏城第一峰 · 观景亭)
  const pavGroup = new THREE.Group();
  pavGroup.position.set(5.2, 34.5, -4.8);
  const pavRoof = new THREE.Mesh(new THREE.ConeGeometry(3.4, 1.8, 6), new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.52 }));
  pavRoof.position.y = 3.8;
  pavGroup.add(pavRoof);
  const pavPillarMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.65 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.0, 8), pavPillarMat);
    pil.position.set(Math.cos(a) * 2.3, 1.5, Math.sin(a) * 2.3);
    pavGroup.add(pil);
  }
  mountainGroup.add(pavGroup);

  const cableCabin = new THREE.Group();
  const tramBody = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 1.9, 3.2),
    new THREE.MeshStandardMaterial({ color: 0xb91c1c, metalness: 0.35, roughness: 0.25 }),
  );
  const tramGlass = new THREE.Mesh(
    new THREE.BoxGeometry(2.16, 0.85, 2.6),
    new THREE.MeshStandardMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.52, roughness: 0.12 }),
  );
  tramGlass.position.y = 0.2;
  // Steel suspension hanger arm + twin pulley carriage gripping the overhead cable
  const pulleyMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.78, roughness: 0.28 });
  const hangerArm = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.65, 8), pulleyMat);
  hangerArm.position.y = 1.68;
  const pulleyBar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 1.35), pulleyMat);
  pulleyBar.position.y = 2.48;
  const cableSeatSocket = new THREE.Object3D();
  cableSeatSocket.name = "cable-seat-socket";
  cableSeatSocket.position.set(0, -0.82, 0.2);
  cableCabin.add(tramBody, tramGlass, hangerArm, pulleyBar, cableSeatSocket);
  cableCabin.position.copy(cableStart);
  mountainGroup.add(cableLine, cableCabin);

  // 3d. 🪂 62m High-Altitude Bungee & Drop Tower at Macau Tower + Real Elastic Bungee Cord!
  const bungeeTowerGroup = new THREE.Group();
  const bY = groundHeightAt(bungeeOrigin.x, bungeeOrigin.z);
  bungeeTowerGroup.position.set(bungeeOrigin.x, bY, bungeeOrigin.z);
  const towerShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(1.1, 1.8, 62, 14),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.75, roughness: 0.25 }),
  );
  towerShaft.position.y = 31;
  const skyDeck = new THREE.Mesh(
    new THREE.CylinderGeometry(5.6, 4.8, 1.2, 20),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0x0284c7, emissiveIntensity: 0.6, metalness: 0.7 }),
  );
  skyDeck.position.y = 61.5;
  const skyGlassRing = new THREE.Mesh(
    new THREE.CylinderGeometry(5.7, 5.7, 2.2, 24, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.35, side: THREE.DoubleSide, roughness: 0.12 }),
  );
  skyGlassRing.position.y = 63.0;
  const jumpArm = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.25, 6.0), new THREE.MeshStandardMaterial({ color: 0xfacc15 }));
  jumpArm.position.set(0, 62.2, 5.2);
  // Real dynamic stretching elastic bungee cord (anchored at jump ledge tip z=7.2, y=62.2)
  const bungeeCordMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 1, 8),
    new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.6 }),
  );
  bungeeCordMesh.position.set(0, 62.0, 7.2);
  bungeeCordMesh.visible = false;
  bungeeTowerGroup.add(towerShaft, skyDeck, skyGlassRing, jumpArm, bungeeCordMesh);
  root.add(bungeeTowerGroup);

  // 3e. 🚢 Real 24m Multi-Deck Luxury Cruise Ship (湾区之星号双层豪华游轮 + 实景海湾航线 + 同船游客)
  const cruiseGroup = new THREE.Group();
  cruiseGroup.name = "gba-luxury-cruise-ship";
  root.add(cruiseGroup);

  const cruiseHullMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28, metalness: 0.22 });
  const cruiseNavyMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.45 });
  const cruiseGoldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.28, metalness: 0.75 });
  const cruiseTeakMat = new THREE.MeshStandardMaterial({ color: 0x9a6332, roughness: 0.72 });
  const cruiseGlassMat = new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x0369a1, emissiveIntensity: 0.35, roughness: 0.12, metalness: 0.3, transparent: true, opacity: 0.62 });
  const cruiseWarmMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfbbf24, emissiveIntensity: 1.4, roughness: 0.2 });

  // Sculpted 24m white hull + pointed bow + navy waterline stripe + gold trim
  const hullMain = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.4, 18.0), cruiseHullMat);
  hullMain.position.set(0, 1.1, 0);
  const hullBow = new THREE.Mesh(new THREE.ConeGeometry(4.8, 7.5, 4), cruiseHullMat);
  hullBow.rotation.x = Math.PI / 2;
  hullBow.rotation.y = Math.PI / 4;
  hullBow.scale.set(1.0, 1.0, 0.36);
  hullBow.position.set(0, 1.15, 12.6);
  const waterline = new THREE.Mesh(new THREE.BoxGeometry(6.95, 0.55, 18.2), cruiseNavyMat);
  waterline.position.set(0, 0.22, 0);
  const goldStripe = new THREE.Mesh(new THREE.BoxGeometry(6.92, 0.16, 18.1), cruiseGoldMat);
  goldStripe.position.set(0, 2.15, 0);

  // Main Deck Teak Promenade + Panoramic Glass Lounge Cabin
  const lowerDeck = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.18, 17.6), cruiseTeakMat);
  lowerDeck.position.set(0, 2.35, 0);
  const loungeCabin = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.5, 11.8), cruiseHullMat);
  loungeCabin.position.set(0, 3.65, -1.2);
  const loungeGlass = new THREE.Mesh(new THREE.BoxGeometry(5.32, 1.55, 10.6), cruiseGlassMat);
  loungeGlass.position.set(0, 3.85, -1.0);

  // Upper Panoramic Observation Sky Deck + Bridge + Twin Smokestacks + Warm Deck Lights
  const upperDeck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.2, 13.8), cruiseTeakMat);
  upperDeck.position.set(0, 4.95, -0.4);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.8, 3.6), cruiseHullMat);
  bridge.position.set(0, 5.9, 3.6);
  const bridgeGlass = new THREE.Mesh(new THREE.BoxGeometry(4.32, 0.85, 2.2), cruiseNavyMat);
  bridgeGlass.position.set(0, 6.1, 4.4);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 4.2, 8), cruiseHullMat);
  mast.position.set(0, 8.6, 3.2);
  const radarBar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 0.2), cruiseGoldMat);
  radarBar.position.set(0, 10.2, 3.2);
  for (const sx of [-1.1, 1.1]) {
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.58, 2.4, 10), cruiseNavyMat);
    stack.position.set(sx, 6.2, -4.6);
    const stackBand = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.5, 0.35, 10), cruiseGoldMat);
    stackBand.position.set(sx, 6.9, -4.6);
    cruiseGroup.add(stack, stackBand);
  }
  // Upper deck safety railings (glass + chrome top rail)
  for (const sx of [-2.72, 2.72]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.95, 13.4), cruiseGlassMat);
    rail.position.set(sx, 5.48, -0.4);
    cruiseGroup.add(rail);
  }
  const bowRail = new THREE.Mesh(new THREE.BoxGeometry(5.45, 0.95, 0.08), cruiseGlassMat);
  bowRail.position.set(0, 5.48, 6.35);
  // Warm festoon deck string lights
  const deckLightGeo = new THREE.SphereGeometry(0.11, 6, 6);
  const deckLightInst = new THREE.InstancedMesh(deckLightGeo, cruiseWarmMat, 14);
  for (let i = 0; i < 14; i++) {
    const side = i < 7 ? -2.6 : 2.6;
    const zi = (i % 7) * 2.0 - 6.2;
    cDummy.position.set(side, 6.1, zi);
    cDummy.rotation.set(0, 0, 0);
    cDummy.scale.set(1, 1, 1);
    cDummy.updateMatrix();
    deckLightInst.setMatrixAt(i, cDummy.matrix);
  }
  deckLightInst.instanceMatrix.needsUpdate = true;

  // Illuminated Cruise Ship Nameboards on Port & Starboard Sides
  const cruiseSignTex = makeTicketSignTex("湾区之星 · 深圳湾豪华游轮", "BAY STAR LUXURY CRUISE · 双层全景甲板", "#0f172a", "#facc15");
  for (const side of [-1, 1]) {
    const board = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 1.1), new THREE.MeshBasicMaterial({ map: cruiseSignTex }));
    board.position.set(side * 3.45, 1.45, 0.5);
    board.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    cruiseGroup.add(board);
  }

  // Animated twin white foam wake trails behind the stern
  const wakeMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
  const wakeL = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 18), wakeMat);
  wakeL.rotation.x = -Math.PI / 2;
  wakeL.rotation.z = 0.18;
  wakeL.position.set(-2.4, 0.14, -17.5);
  const wakeR = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 18), wakeMat);
  wakeR.rotation.x = -Math.PI / 2;
  wakeR.rotation.z = -0.18;
  wakeR.position.set(2.4, 0.14, -17.5);

  // Player Panoramic Deck Socket (standing on the upper observation deck facing the open bay bow!)
  const cruiseSeatSocket = new THREE.Object3D();
  cruiseSeatSocket.name = "cruise-deck-socket";
  cruiseSeatSocket.position.set(0, 5.05, 1.2);
  cruiseGroup.add(
    hullMain, hullBow, waterline, goldStripe, lowerDeck, loungeCabin, loungeGlass,
    upperDeck, bridge, bridgeGlass, mast, radarBar, bowRail, deckLightInst, wakeL, wakeR, cruiseSeatSocket,
  );
  cruiseGroup.position.set(pierOrigin.x, 0.08, pierOrigin.z - 26);

  // Fellow cruise passengers (3 real rigged remy.glb tourists on upper observation deck!)
  const cruisePassengerSockets: THREE.Object3D[] = [];
  const cruisePassengerActors: CharacterActor[] = [];
  const cruisePaxPos: [number, number, number, number][] = [
    [-2.0, 5.05, 0.2, -Math.PI / 2],
    [2.0, 5.05, -0.8, Math.PI / 2],
    [-1.8, 5.05, -3.2, -Math.PI / 2],
  ];
  for (const [px, py, pz, pyaw] of cruisePaxPos) {
    const s = new THREE.Object3D();
    s.position.set(px, py, pz);
    s.rotation.y = pyaw;
    cruiseGroup.add(s);
    cruisePassengerSockets.push(s);
  }
  const cruiseRoute = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(pierOrigin.x, 0.08, pierOrigin.z - 28),
      new THREE.Vector3(pierOrigin.x + 120, 0.08, pierOrigin.z - 85),
      new THREE.Vector3(pierOrigin.x + 210, 0.08, pierOrigin.z - 190),
      new THREE.Vector3(pierOrigin.x + 90, 0.08, pierOrigin.z - 270),
      new THREE.Vector3(pierOrigin.x - 90, 0.08, pierOrigin.z - 230),
      new THREE.Vector3(pierOrigin.x - 130, 0.08, pierOrigin.z - 110),
    ],
    true,
  );

  // 3f. 🎆 Real Expanding Radial Particle-Burst Fireworks (320 Instanced Glowing Sparks -> 1 Draw Call!)
  const fireworksGroup = new THREE.Group();
  fireworksGroup.position.set(worldWindowOrigin.x, wY, worldWindowOrigin.z);
  fireworksGroup.visible = false;
  root.add(fireworksGroup);
  const fwColors = [0xff2e63, 0xfacc15, 0x00f5ff, 0xc084fc, 0x4ade80, 0xfb923c];
  const FW_SHELLS = 10;
  const SPARKS_PER_SHELL = 32;
  const sparkGeo = new THREE.SphereGeometry(0.24, 6, 4);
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
      bx: (i - 4.5) * 6.8,
      by: 16 + (i % 3) * 6.0,
      bz: -8 + (i % 2) * 8,
      color: col,
      dirs,
    });
  }
  if (fwSparkInst.instanceColor) fwSparkInst.instanceColor.needsUpdate = true;
  fireworksGroup.add(fwSparkInst);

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

  // Grand Castle Base & Multi-Spire Fairytale Turrets (28m tall)
  const castleBase = new THREE.Mesh(new THREE.BoxGeometry(16, 8.5, 10), castleStoneMat);
  castleBase.position.set(0, 4.25, -18);
  const castleMid = new THREE.Mesh(new THREE.BoxGeometry(10.5, 9.5, 7.5), castleStoneMat);
  castleMid.position.set(0, 12.2, -18);
  disneyGroup.add(castleBase, castleMid);

  const spireSpecs: [number, number, number, number, number, boolean][] = [
    [0, 17, -18, 2.2, 11.5, true],
    [-4.8, 12, -16, 1.5, 8.5, false],
    [4.8, 12, -16, 1.5, 8.5, false],
    [-7.6, 8.5, -14.5, 1.3, 6.8, true],
    [7.6, 8.5, -14.5, 1.3, 6.8, true],
    [-3.0, 16, -20.5, 1.2, 7.5, false],
    [3.0, 16, -20.5, 1.2, 7.5, false],
  ];
  for (const [tx, ty, tz, rad, h, isBlue] of spireSpecs) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.82, rad, h, 10), castleStoneMat);
    shaft.position.set(tx, ty, tz);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(rad * 1.15, h * 0.65, 10), isBlue ? castleBlueMat : castlePinkMat);
    roof.position.set(tx, ty + h * 0.5 + h * 0.32, tz);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), castleGoldMat);
    finial.position.set(tx, ty + h * 0.5 + h * 0.68, tz);
    disneyGroup.add(shaft, roof, finial);
  }
  const castleSignTex = makeTicketSignTex("香港迪士尼乐园 · 奇妙梦想城堡", "HONG KONG DISNEYLAND · 旋转木马 & 烟花大秀", "#1e1b4b", "#f472b6");
  const castleBanner = new THREE.Mesh(new THREE.PlaneGeometry(9.5, 1.6), new THREE.MeshBasicMaterial({ map: castleSignTex }));
  castleBanner.position.set(0, 8.8, -12.9);
  disneyGroup.add(castleBanner);

  // Spinning 3D Cinderella Carousel right in front of the Castle Plaza (at z = +4)
  const carouselRotor = new THREE.Group();
  carouselRotor.position.set(0, 0, 4);
  disneyGroup.add(carouselRotor);
  const carPlatform = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.5, 0.45, 24), castleStoneMat);
  carPlatform.position.y = 0.22;
  const carCenter = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 4.2, 14), castlePinkMat);
  carCenter.position.y = 2.3;
  const carCanopy = new THREE.Mesh(new THREE.ConeGeometry(5.6, 2.2, 16), castleBlueMat);
  carCanopy.position.y = 5.4;
  const carTrim = new THREE.Mesh(new THREE.TorusGeometry(5.55, 0.14, 8, 28), castleGoldMat);
  carTrim.rotation.x = Math.PI / 2;
  carTrim.position.y = 4.35;
  carouselRotor.add(carPlatform, carCenter, carCanopy, carTrim);

  const carouselHorses: THREE.Group[] = [];
  const horseMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.3, metalness: 0.12 });
  const saddleMat = new THREE.MeshStandardMaterial({ color: 0xec4899, roughness: 0.4 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 4.1, 8), castleGoldMat);
    pole.position.set(Math.cos(a) * 3.6, 2.35, Math.sin(a) * 3.6);
    carouselRotor.add(pole);

    const horse = new THREE.Group();
    horse.position.set(Math.cos(a) * 3.6, 1.45, Math.sin(a) * 3.6);
    horse.rotation.y = -a;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.5, 1.25), horseMat);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.6, 0.35), horseMat);
    neck.position.set(0, 0.4, 0.45);
    neck.rotation.x = 0.35;
    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.55), saddleMat);
    saddle.position.y = 0.28;
    horse.add(body, neck, saddle);
    carouselRotor.add(horse);
    carouselHorses.push(horse);
  }
  // Rigid SeatSocket on Carousel Horse #0 -> ZERO stutter when riding the Disneyland Carousel!
  const disneySeatSocket = new THREE.Object3D();
  disneySeatSocket.name = "disney-carousel-socket";
  disneySeatSocket.position.set(0, 0.25, 0);
  carouselHorses[0]!.add(disneySeatSocket);

  // -------------------------------------------------------------------------
  // 4. 🎣 Fishing Visuals & 🏊 Swimming Ripple Visuals
  // -------------------------------------------------------------------------
  const fishingGroup = new THREE.Group();
  fishingGroup.visible = false;
  scene.add(fishingGroup);
  const rodMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.028, 2.8, 8),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.6, roughness: 0.3 }),
  );
  rodMesh.rotation.x = Math.PI * 0.34;
  rodMesh.position.set(0.32, 1.55, 1.15);
  const bobberMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, emissiveIntensity: 0.6, roughness: 0.25 }),
  );
  bobberMesh.position.set(0.32, 0.15, 4.4);
  fishingGroup.add(rodMesh, bobberMesh);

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
  let coasterSpeedKmh = 0;
  let cruiseT = 0;
  let cruiseSpeedKnots = 18;
  let ferrisAngle = 0;
  let hikeT = 0;
  let hikePeakName = "梧桐山 · 鹏城第一峰";
  let hikePeakElevationM = 943;
  let hikeIsNightView = false;
  let hikeSummitAnnounced = false;
  /** One-shot: the summitReached update event has been emitted for this climb. */
  let summitEventSent = false;
  let bungeeClock = 0;
  let bungeeSpeedKmh = 0;
  let bungeeDoneAnnounced = false;
  let cableT = 0;
  let preRideReturnPos: { x: number; z: number } | null = null;
  let fishingPhase: FishingPhase = "idle";
  let fishingTimer = 0;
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

  // -------------------------------------------------------------------------
  // 8. 🚶 Walk-up entry points + 📷 viewpoint markers (scenic play flow)
  //
  // Entry points sit AT the rendered attraction / trailhead (never invented
  // near spawn). Trailheads are the exact SRTM trail starts: Wutong
  // trailWaypointsXZ[0] = (-420, 680) and Lianhua [0] = (0, 360) — the same
  // spots World2App navigates hikers to. serverCheckIn is true only where a
  // WORLD2_SCENIC anchor sits within the server's 30 m match radius:
  // 欢乐谷 anchor 0 m, 欢乐港湾 anchor 7 m, 埃菲尔铁塔 anchor 13 m from the
  // WOW plaza (hence checkInName "埃菲尔铁塔" there — the anchor name is what
  // the server returns, and the atlas lookup needs an exact name match).
  // Markers copy the placeSigns.ts pattern (canvas-texture name board on
  // poles + ground ring), distance-culled to 150 m, animated only while
  // visible, no scene.traverse() anywhere.
  // -------------------------------------------------------------------------
  const SCENIC_ENTRY_POINTS: ScenicEntryPoint[] = [
    { specId: "sz_happy_valley", name: "深圳欢乐谷", emoji: "🎢", actionKind: "coaster", x: 3341.3, z: 862.7, radiusM: 18, checkInName: "欢乐谷", serverCheckIn: true },
    { specId: "sz_bay_glory", name: "欢乐港湾 · 湾区之光摩天轮", emoji: "🎡", actionKind: "ferris", x: ferrisOrigin.x, z: ferrisOrigin.z, radiusM: 18, checkInName: "欢乐港湾", serverCheckIn: true },
    { specId: "sz_world_outdoor", name: "世界之窗", emoji: "🗼", actionKind: "world_outdoor", x: worldWindowOrigin.x, z: worldWindowOrigin.z, radiusM: 18, checkInName: "埃菲尔铁塔", serverCheckIn: true },
    { specId: "sz_bay_fishing", name: "深圳湾观海栈道", emoji: "🎣", actionKind: "fishing", x: pierOrigin.x, z: pierOrigin.z, radiusM: 18, checkInName: "深圳湾观海栈道", serverCheckIn: false },
    { specId: "sz_wutong_sunrise", name: "梧桐山 · 爬山登顶看日出", emoji: "🌅", actionKind: "hiking_sunrise", x: mountainOrigin.x - 420, z: mountainOrigin.z + 680, radiusM: 18, checkInName: "梧桐山", serverCheckIn: false },
    { specId: "sz_lianhuashan", name: "莲花山公园 · 山顶广场", emoji: "🏔️", actionKind: "hiking_sunrise", x: lianhuaOrigin.x, z: lianhuaOrigin.z + 360, radiusM: 18, checkInName: "莲花山公园", serverCheckIn: false },
    { specId: "hk_disneyland", name: "香港迪士尼乐园", emoji: "🏰", actionKind: "disneyland", x: disneyOrigin.x, z: disneyOrigin.z, radiusM: 18, checkInName: "香港迪士尼乐园", serverCheckIn: false },
    { specId: "mo_bungee", name: "澳门旅游塔 · 233m 笨猪跳", emoji: "🪂", actionKind: "bungee_drop", x: bungeeOrigin.x, z: bungeeOrigin.z, radiusM: 18, checkInName: "澳门旅游塔", serverCheckIn: false },
  ];
  const VIEWPOINT_VISIBLE_M = 150;
  const VIEWPOINT_REACH_M = 6;

  interface ViewpointMarker {
    id: string;
    name: string;
    sub: string;
    group: THREE.Group;
    ring: THREE.Mesh;
    ringMat: THREE.MeshBasicMaterial;
    boardRedraw: (reached: boolean) => void;
    boardTex: THREE.CanvasTexture;
    boardMat: THREE.MeshBasicMaterial;
    x: number;
    z: number;
    faceX: number;
    faceZ: number;
    reached: boolean;
    positioned: boolean;
    resolvePos: (() => { x: number; y: number; z: number } | null) | null;
  }

  const viewpointMarkers: ViewpointMarker[] = [];
  const viewpointBoardGeo = new THREE.PlaneGeometry(3.4, 1.12);
  const viewpointPoleGeo = new THREE.CylinderGeometry(0.055, 0.07, 2.2, 6);
  const viewpointPoleMat = new THREE.MeshStandardMaterial({ color: 0x3d4a3a, metalness: 0.45, roughness: 0.5 });
  const viewpointRingGeo = new THREE.RingGeometry(1.7, 2.2, 40);

  function makeViewpointBoard(title: string, sub: string): { tex: THREE.CanvasTexture; redraw: (reached: boolean) => void } {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 168;
    const ctx = canvas.getContext("2d")!;
    const draw = (reached: boolean) => {
      ctx.clearRect(0, 0, 512, 168);
      ctx.fillStyle = reached ? "#0d331f" : "#12261d";
      ctx.fillRect(0, 0, 512, 168);
      ctx.strokeStyle = reached ? "#22c55e" : "#d4af37";
      ctx.lineWidth = 6;
      ctx.strokeRect(6, 6, 500, 156);
      ctx.textAlign = "center";
      ctx.fillStyle = reached ? "#86efac" : "#facc15";
      ctx.font = "bold 30px system-ui, sans-serif";
      ctx.fillText(reached ? "✓ 已打卡 · 观景点" : "📷 观景点", 256, 44, 480);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 40px system-ui, sans-serif";
      ctx.fillText(title, 256, 98, 480);
      ctx.fillStyle = "rgba(226,232,240,0.85)";
      ctx.font = "26px system-ui, sans-serif";
      ctx.fillText(sub, 256, 138, 480);
    };
    draw(false);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return { tex, redraw: draw };
  }

  function addViewpointMarker(
    id: string,
    name: string,
    sub: string,
    x: number,
    z: number,
    faceX: number,
    faceZ: number,
    resolvePos: ViewpointMarker["resolvePos"],
  ): void {
    const board = makeViewpointBoard(name, sub);
    const boardMat = new THREE.MeshBasicMaterial({ map: board.tex, side: THREE.DoubleSide });
    const group = new THREE.Group();
    group.name = `scenic-viewpoint-${id}`;
    group.visible = false;
    const yaw = Math.atan2(faceX - x, faceZ - z);
    const boardMesh = new THREE.Mesh(viewpointBoardGeo, boardMat);
    boardMesh.position.set(0, 2.0, 0);
    boardMesh.rotation.y = yaw;
    group.add(boardMesh);
    for (const side of [-1.35, 1.35]) {
      const pole = new THREE.Mesh(viewpointPoleGeo, viewpointPoleMat);
      pole.position.set(Math.cos(yaw) * side, 1.1, -Math.sin(yaw) * side);
      group.add(pole);
    }
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false,
    });
    const ring = new THREE.Mesh(viewpointRingGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.12;
    group.add(ring);
    root.add(group);
    const marker: ViewpointMarker = {
      id, name, sub, group, ring, ringMat,
      boardRedraw: board.redraw, boardTex: board.tex, boardMat,
      x, z, faceX, faceZ, reached: false, positioned: resolvePos === null, resolvePos,
    };
    if (resolvePos === null) {
      const gy = groundHeightAt(x, z);
      group.position.set(x, Number.isFinite(gy) ? gy : 0, z);
    }
    viewpointMarkers.push(marker);
  }

  addViewpointMarker("vp-coaster", "过山车观景台", "雪域雄鹰 · 95km/h 弹射俯冲", coasterOrigin.x + 30, coasterOrigin.z + 34, coasterOrigin.x, coasterOrigin.z, null);
  addViewpointMarker("vp-ferris", "湾区之光观景台", "42m 全景座舱 · 前海湾", ferrisOrigin.x + 16, ferrisOrigin.z + 30, ferrisOrigin.x, ferrisOrigin.z, null);
  addViewpointMarker("vp-wow", "世界之窗观景台", "108m 铁塔 · 园内仿建", worldWindowOrigin.x - 8, worldWindowOrigin.z + 34, worldWindowOrigin.x, worldWindowOrigin.z, null);
  addViewpointMarker("vp-pier", "深圳湾观海栈道", "观海栈道 · 伶仃洋日落", pierOrigin.x, pierOrigin.z - 28, pierOrigin.x, pierOrigin.z, null);
  addViewpointMarker("vp-disney", "迪士尼城堡广场", "奇妙梦想城堡 · 旋转木马", disneyOrigin.x, disneyOrigin.z + 30, disneyOrigin.x, disneyOrigin.z, null);
  addViewpointMarker("vp-bungee", "澳门旅游塔观景台", "233m 极限笨猪跳", bungeeOrigin.x, bungeeOrigin.z + 22, bungeeOrigin.x, bungeeOrigin.z, null);
  // Summit markers resolve lazily: the SRTM trail curve end is the true summit
  // (same getPointAt(1) the hike itself walks to — never a guessed coordinate).
  addViewpointMarker("vp-wutong-summit", "梧桐山顶 · 鹏城第一峰", "943m 日出云海", mountainOrigin.x, mountainOrigin.z, mountainOrigin.x - 420, mountainOrigin.z + 680, () => {
    try {
      const end = realWutong.trailCurve.getPointAt(1);
      return { x: mountainOrigin.x + end.x, y: wutongY + end.y, z: mountainOrigin.z + end.z };
    } catch {
      return null;
    }
  });
  addViewpointMarker("vp-lianhua-summit", "莲花山顶广场", "106m 福田 CBD 中轴线", lianhuaOrigin.x, lianhuaOrigin.z, lianhuaOrigin.x, lianhuaOrigin.z + 360, () => {
    try {
      const end = realLianhua.trailCurve.getPointAt(1);
      return { x: lianhuaOrigin.x + end.x, y: lianhuaY + end.y, z: lianhuaOrigin.z + end.z };
    } catch {
      return null;
    }
  });

  return {
    update(dt, playerPos, actorGroup, visible) {
      root.visible = visible;
      elapsed += dt;

      // Every attraction sits permanently at its real-world GPS location and renders naturally
      // whenever the player approaches that real location (never hidden, never fabricated elsewhere!):
      coasterGroup.visible =
        rideMode === "coaster" || Math.hypot(coasterOrigin.x - playerPos.x, coasterOrigin.z - playerPos.z) < 480;
      ferrisGroup.visible =
        rideMode === "ferris" ||
        (entryPhase !== "none" && activePlaza.id === "ferris") ||
        Math.hypot(ferrisOrigin.x - playerPos.x, ferrisOrigin.z - playerPos.z) < 480;
      for (const plaza of [ferrisPlaza, wowPlaza]) {
        const near = Math.hypot(plaza.group.position.x - playerPos.x, plaza.group.position.z - playerPos.z) < 240;
        const liveEntry = entryPhase !== "none" && plaza === activePlaza;
        const wowLive = plaza.id === "wow" && (rideMode === "fireworks" || rideMode === "world_plaza" || rideMode === "world_theater");
        // Hide ground ticket plaza + clerk/tourist while already riding high up in the Ferris Wheel gondola (saves ~40 DC!)
        plaza.group.visible = (near || liveEntry || wowLive) && !(plaza.id === "ferris" && rideMode === "ferris");
        if (!plaza.group.visible) continue;
        plaza.clerk?.setState("idle");
        plaza.clerk?.update(dt);
        const qShift = liveEntry
          ? entryPhase === "queue"
            ? Math.min(1, entryTimer / 2.2)
            : entryPhase === "turnstile"
              ? 1
              : 0
          : 0;
        for (const qt of plaza.tourists) {
          qt.actor.group.position.set(qt.baseX, 0, qt.baseZ - qShift * 2.4);
          qt.actor.group.rotation.y = Math.PI;
          qt.actor.setState(liveEntry && entryPhase === "queue" ? "walk" : "idle");
          qt.actor.update(dt);
        }
      }
      worldWindowGroup.visible =
        rideMode === "fireworks" ||
        rideMode === "world_plaza" ||
        (entryPhase !== "none" && activePlaza.id === "wow") ||
        Math.hypot(worldWindowOrigin.x - playerPos.x, worldWindowOrigin.z - playerPos.z) < 480;
      const isLianhuaHike = rideMode === "hiking" && hikePeakName.includes("莲花山");
      const isWutongRealHike = rideMode === "hiking" && !isLianhuaHike && realWutong.ready;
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
      mountainGroup.visible =
        rideMode === "cable_car" ||
        (rideMode === "hiking" && !isLianhuaHike && !realWutong.ready);
      bungeeTowerGroup.visible =
        rideMode === "bungee" || Math.hypot(bungeeOrigin.x - playerPos.x, bungeeOrigin.z - playerPos.z) < 480;
      cruiseGroup.visible =
        rideMode === "cruise" || Math.hypot(cruiseGroup.position.x - playerPos.x, cruiseGroup.position.z - playerPos.z) < 520;
      disneyGroup.visible =
        rideMode === "disneyland" || Math.hypot(disneyOrigin.x - playerPos.x, disneyOrigin.z - playerPos.z) < 520;
      if (disneyGroup.visible) {
        carouselRotor.rotation.y += dt * 0.55;
        for (let hi = 0; hi < carouselHorses.length; hi++) {
          carouselHorses[hi]!.position.y = 1.45 + Math.sin(elapsed * 2.6 + hi * 0.85) * 0.24;
        }
      }
      fireworksGroup.visible = rideMode === "fireworks";
      if (fireworksGroup.visible) {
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

      // Animate Roller Coaster continuously (true gravity physics + Frenet-frame banked turns + wind speed streaks!)
      const curPt = coasterCurve.getPointAt(coasterT % 1);
      const gravitySpeed = THREE.MathUtils.clamp(0.032 + (35.0 - curPt.y) * 0.0032, 0.028, 0.145);
      coasterT = (coasterT + dt * gravitySpeed) % 1;
      coasterSpeedKmh = Math.round(gravitySpeed * 820);

      if (coasterGroup.visible) {
        const upVec = new THREE.Vector3(0, 1, 0);
        for (let c = 0; c < coasterCars.length; c++) {
          const ct = (coasterT - c * 0.0145 + 1) % 1;
          const p = coasterCurve.getPointAt(ct);
          const tan = coasterCurve.getTangentAt(ct);
          const tanNext = coasterCurve.getTangentAt((ct + 0.012) % 1);
          // Curvature vector for realistic lateral banking into turns
          const latTurn = new THREE.Vector3().subVectors(tanNext, tan);
          const right = new THREE.Vector3().crossVectors(tan, upVec).normalize();
          const bankAngle = THREE.MathUtils.clamp(latTurn.dot(right) * 5.2, -0.52, 0.52);
          const car = coasterCars[c]!;
          car.position.copy(p);
          car.lookAt(p.clone().add(tan));
          car.rotateZ(-bankAngle);
        }
        for (const cr of coasterCoRiderActors) {
          cr.setState("sit");
          cr.update(dt);
        }
        windStreaksGroup.visible = rideMode === "coaster" && coasterSpeedKmh > 62;
        if (windStreaksGroup.visible) {
          for (const sm of windStreakMeshes) {
            sm.position.z -= dt * (18 + coasterSpeedKmh * 0.18);
            if (sm.position.z < -3.5) sm.position.z = 3.2;
          }
        }
      }

      // Animate 24m Luxury Cruise Ship along the Shenzhen Bay scenic loop + wave bobbing + radar + wake!
      if (cruiseGroup.visible) {
        cruiseT = (cruiseT + dt * (rideMode === "cruise" ? 0.011 : 0.004)) % 1;
        const cp = cruiseRoute.getPointAt(cruiseT);
        const cTan = cruiseRoute.getTangentAt(cruiseT);
        const heave = Math.sin(elapsed * 1.45) * 0.16;
        const roll = Math.sin(elapsed * 1.1) * 0.028;
        const pitch = Math.cos(elapsed * 0.9) * 0.016;
        cruiseGroup.position.set(cp.x, 0.08 + heave, cp.z);
        cruiseGroup.rotation.set(pitch, Math.atan2(cTan.x, cTan.z), roll);
        radarBar.rotation.y += dt * 2.4;
        wakeL.scale.y = 0.92 + Math.sin(elapsed * 4.5) * 0.1;
        wakeR.scale.y = 0.92 + Math.cos(elapsed * 4.5) * 0.1;
        for (const pax of cruisePassengerActors) {
          pax.setState("idle");
          pax.update(dt);
        }
      }

      // Animate Ferris Wheel continuously + self-leveling glass gondolas + Bay Glory RGB night light show
      ferrisAngle = (ferrisAngle + dt * 0.14) % (Math.PI * 2);
      wheelRotor.rotation.z = ferrisAngle;
      if (ferrisGroup.visible) {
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
          cabin.rotation.z = -ferrisAngle;
        }
        for (const comp of ferrisCompanionActors) {
          comp.setState("sit");
          comp.update(dt);
        }
      }

      let overridePlayerPos: { x: number; y: number; z: number; yaw: number } | undefined;
      let toast: string | undefined;
      let setSkyHour: number | undefined;
      let nearestEntry: (ScenicEntryPoint & { distM: number }) | undefined;
      let viewpointReachedEvent: { id: string; name: string; reachedCount: number; totalCount: number } | undefined;
      let summitReachedEvent: { peakName: string; elevationM: number } | undefined;

      // --- Walk-up entry prompt + viewpoint markers (fixed tiny arrays, no traverse) ---
      // Summit markers resolve lazily from the live SRTM trail curve end.
      for (const mk of viewpointMarkers) {
        if (mk.positioned || !mk.resolvePos) continue;
        const pos = mk.resolvePos();
        if (!pos) continue;
        mk.x = pos.x;
        mk.z = pos.z;
        mk.group.position.set(pos.x, pos.y, pos.z);
        mk.positioned = true;
      }
      if (visible && rideMode === "none" && entryPhase === "none") {
        let bestD = Infinity;
        for (const ep of SCENIC_ENTRY_POINTS) {
          const d = Math.hypot(ep.x - playerPos.x, ep.z - playerPos.z);
          if (d <= ep.radiusM && d < bestD) {
            bestD = d;
            nearestEntry = { ...ep, distM: d };
          }
        }
      }
      for (const mk of viewpointMarkers) {
        if (!mk.positioned) continue;
        const d = Math.hypot(mk.x - playerPos.x, mk.z - playerPos.z);
        const near = visible && d < VIEWPOINT_VISIBLE_M;
        mk.group.visible = near;
        if (!near) continue;
        const pulse = 1 + Math.sin(elapsed * 2.4) * 0.08;
        mk.ring.scale.setScalar(pulse);
        mk.ringMat.opacity = mk.reached ? 0.95 : 0.55 + Math.sin(elapsed * 2.4) * 0.25;
        if (d < VIEWPOINT_REACH_M && !mk.reached) {
          mk.reached = true;
          mk.boardRedraw(true);
          mk.ringMat.color.setHex(0x22c55e);
          const reachedCount = viewpointMarkers.filter((m) => m.reached).length;
          viewpointReachedEvent = { id: mk.id, name: mk.name, reachedCount, totalCount: viewpointMarkers.length };
          toast = `📷 已打卡「${mk.name}」观景点（${reachedCount}/${viewpointMarkers.length}）`;
        }
      }

      if (rideMode === "coaster") {
        const frontCar = coasterCars[0]!;
        const wp = new THREE.Vector3();
        frontCar.getWorldPosition(wp);
        const tan = coasterCurve.getTangentAt(coasterT % 1);
        const yaw = Math.atan2(tan.x, tan.z);
        // Seat rider cleanly inside the elevated open cockpit (never clipping through floor/track)
        overridePlayerPos = { x: wp.x, y: wp.y + 1.42, z: wp.z, yaw };
      } else if (rideMode === "ferris") {
        const cabin = ferrisCabins[0]!;
        const wp = new THREE.Vector3();
        cabin.getWorldPosition(wp);
        // Seat the player cleanly on the front panoramic bench inside the 4-person glass gondola!
        overridePlayerPos = { x: wp.x, y: wp.y - 2.35, z: wp.z + 0.72, yaw: Math.PI };
      } else if (rideMode === "hiking") {
        hikeT = Math.min(1, hikeT + dt * 0.085);
        const useLianhua = hikePeakName.includes("莲花山");
        const activeCurve = useLianhua ? realLianhua.trailCurve : realWutong.ready ? realWutong.trailCurve : mountainTrail;
        const activeOrigin = useLianhua ? lianhuaOrigin : mountainOrigin;
        const activeBaseY = useLianhua ? lianhuaY : realWutong.ready ? wutongY : mY;
        const pt = activeCurve.getPointAt(hikeT);
        const tan = activeCurve.getTangentAt(Math.min(0.99, hikeT));
        // Natural stair-climbing cadence bob while ascending, settling smoothly at the summit
        const stepBob = hikeT < 1 ? Math.abs(Math.sin(elapsed * 6.4)) * 0.055 : 0;
        const wx = activeOrigin.x + pt.x;
        const wy = activeBaseY + pt.y + 0.86 + stepBob;
        const wz = activeOrigin.z + pt.z;
        const yaw = hikeT >= 1 ? Math.PI : Math.atan2(tan.x, tan.z);
        overridePlayerPos = { x: wx, y: wy, z: wz, yaw };
        // Smoothly transition sky into golden sunrise / twilight during the upper climb
        if (!useLianhua && hikeT > 0.35 && hikeT < 1) {
          const targetHour = hikeIsNightView ? 20.5 : 6.08;
          const startHour = hikeIsNightView ? 18.8 : 5.45;
          setSkyHour = THREE.MathUtils.lerp(startHour, targetHour, (hikeT - 0.35) / 0.65);
        }
        if (hikeT >= 1 && !hikeSummitAnnounced) {
          hikeSummitAnnounced = true;
          if (!summitEventSent) {
            summitEventSent = true;
            summitReachedEvent = { peakName: hikePeakName, elevationM: hikePeakElevationM };
          }
          if (!useLianhua) setSkyHour = hikeIsNightView ? 20.5 : 6.08;
          toast = useLianhua
            ? `🏔️ 已登顶「莲花山公园 · 山顶广场 ${realLianhua.realPeakElevationM}m」！真实 SRTM 群峰云海与福田 CBD 中轴线尽收眼底！`
            : hikeIsNightView
              ? `🌃 已登顶「${hikePeakName} ${hikePeakElevationM}m」！璀璨百万夜景尽收眼底 · 可点 📸 打卡留念`
              : `🌅 已登顶「${hikePeakName} ${realWutong.realPeakElevationM}m」！金色日出丁达尔圣光与流动云海震撼呈现！`;
        }
      } else if (rideMode === "cable_car") {
        cableT = Math.min(1, cableT + dt * 0.16);
        const cp = cableCurve.getPointAt(cableT);
        cableCabin.position.copy(cp);
        const wx = mountainOrigin.x + cp.x;
        const wy = mY + cp.y + 0.4;
        const wz = mountainOrigin.z + cp.z;
        overridePlayerPos = { x: wx, y: wy, z: wz, yaw: Math.PI };
        if (cableT >= 1 && !hikeSummitAnnounced) {
          hikeSummitAnnounced = true;
          if (!summitEventSent) {
            summitEventSent = true;
            summitReachedEvent = { peakName: hikePeakName, elevationM: hikePeakElevationM };
          }
          setSkyHour = hikeIsNightView ? 20.5 : 6.08;
          toast = hikeIsNightView
            ? `🚠 缆车已抵达「${hikePeakName}」山顶站！维港百万夜景震撼呈现！`
            : `🚠 高山索道已抵达「${hikePeakName}」鹰嘴岩观景台！金色晨曦尽收眼底！`;
        }
      } else if (rideMode === "bungee") {
        bungeeClock += dt;
        const bx = bungeeOrigin.x;
        const bz = bungeeOrigin.z + 7.2;
        let by = 62.5;
        if (bungeeClock < 2.2) {
          // Suspense pause on 62m sky ledge
          by = 62.5;
          bungeeSpeedKmh = 0;
        } else {
          // Thrilling damped elastic bungee freefall & rebound!
          const t = bungeeClock - 2.2;
          const prevY = 14 + 48.5 * Math.exp(-0.48 * Math.max(0, t - dt)) * Math.cos(2.6 * Math.max(0, t - dt));
          by = Math.max(6, 14 + 48.5 * Math.exp(-0.48 * t) * Math.cos(2.6 * t));
          bungeeSpeedKmh = Math.min(132, Math.round(Math.abs((by - prevY) / Math.max(0.001, dt)) * 3.6));
          if (t > 4.2 && !bungeeDoneAnnounced) {
            bungeeDoneAnnounced = true;
            toast = `🏅 挑战成功！已解锁「${hikePeakName}」极限高空勇敢者电子证书！`;
          }
        }
        // Physically stretch the orange elastic bungee cord from ledge anchor (62.2m) down to player's harness (by)
        const cordLen = Math.max(0.2, 62.2 - by);
        bungeeCordMesh.visible = true;
        bungeeCordMesh.position.set(0, by + cordLen * 0.5, 7.2);
        bungeeCordMesh.scale.set(1, cordLen, 1);
        overridePlayerPos = { x: bx, y: bY + by, z: bz, yaw: 0 };
      } else if (rideMode === "cruise") {
        bungeeCordMesh.visible = false;
        const wp = new THREE.Vector3();
        cruiseSeatSocket.getWorldPosition(wp);
        overridePlayerPos = { x: wp.x, y: wp.y, z: wp.z, yaw: cruiseGroup.rotation.y };
      } else if (rideMode === "fireworks") {
        bungeeCordMesh.visible = false;
        // Standing in front of Window of the World watching 3D fireworks show
        if (!hikeSummitAnnounced) {
          hikeSummitAnnounced = true;
          setSkyHour = 20.5;
        }
      } else if (rideMode === "swimming") {
        swimRippleGroup.visible = true;
        const gy = groundHeightAt(playerPos.x, playerPos.z);
        swimRippleGroup.position.set(playerPos.x, gy + 0.15, playerPos.z);
        for (let i = 0; i < rippleRings.length; i++) {
          const ph = (elapsed * 0.9 + i * 0.5) % 1;
          const ring = rippleRings[i]!;
          ring.scale.setScalar(0.7 + ph * 2.2);
          (ring.material as THREE.MeshBasicMaterial).opacity = (1 - ph) * 0.65;
        }
      } else {
        swimRippleGroup.visible = false;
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
              : "🚶 正在蛇形护栏排队通道跟队前进（前方 3 位游客）…";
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
            const inside = at(0, activePlaza.id === "wow" ? -32 : 5.8);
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
            if (target === "world_theater") {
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
              summitEventSent = false;
              hikePeakName = entryHikeOpts?.peakName ?? "梧桐山 · 鹏城第一峰";
              hikePeakElevationM = entryHikeOpts?.peakElevationM ?? 943;
              hikeIsNightView = Boolean(entryHikeOpts?.isNightView);
            } else if (target === "bungee") {
              bungeeClock = 0;
              bungeeSpeedKmh = 0;
              bungeeDoneAnnounced = false;
              hikePeakName = entryHikeOpts?.peakName ?? "澳门旅游塔 · 233m 笨猪跳";
              hikePeakElevationM = entryHikeOpts?.peakElevationM ?? 233;
            } else if (target === "fireworks") {
              hikeSummitAnnounced = false;
              hikePeakName = entryHikeOpts?.peakName ?? "世界之窗 · 夜场烟花秀";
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
      for (const plaza of [ferrisPlaza, wowPlaza]) {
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
        nearestEntry,
        viewpointReached: viewpointReachedEvent,
        summitReached: summitReachedEvent,
        turnstileAttractionName: turnstileVerified ? heldTicket?.attractionName : undefined,
        completedAttractionName: completedRideMode ? heldTicket?.attractionName : undefined,
      };
    },

    startTicketedEntry(mode, playerPos, actorGroup, ticket, hikeOpts) {
      if (rideMode === "none" && entryPhase === "none") {
        // When exiting Ferris Wheel, step out cleanly onto the Happy Harbor plaza outside the exit gate
        preRideReturnPos = mode === "ferris"
          ? { x: ferrisOrigin.x + 4.5, z: ferrisOrigin.z + 17.5 }
          : { x: playerPos.x, z: playerPos.z };
      }
      fishingPhase = "idle";
      heldTicket = { ...ticket, verified: false };
      attachHandheldTicket(actorGroup, heldTicket);

      // Full 3D Ticket Booth -> Queue Lane -> Turnstile Scan. Ferris stays at Happy Harbor;
      // Window of the World day/night/plaza tickets use the tower-front gate.
      if (mode === "ferris" || mode === "fireworks" || mode === "world_plaza" || mode === "world_theater") {
        activePlaza = mode === "ferris" ? ferrisPlaza : wowPlaza;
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

      // Other real-world GPS attractions (Coaster / Mountain / Cable Car / Bungee / Fireworks):
      // Issue the 3D handheld ticket + mark verified on arrival at that attraction's own real-world location!
      entryPhase = "none";
      heldTicket = { ...ticket, verified: true };
      rideMode = mode;
      if (mode === "coaster") {
        return { x: coasterOrigin.x, y: cY + 3, z: coasterOrigin.z + 24 };
      }
      if (mode === "hiking" || mode === "cable_car") {
        hikeT = 0;
        cableT = 0;
        hikeSummitAnnounced = false;
        summitEventSent = false;
        hikePeakName = hikeOpts?.peakName ?? "梧桐山 · 鹏城第一峰";
        hikePeakElevationM = hikeOpts?.peakElevationM ?? 943;
        hikeIsNightView = Boolean(hikeOpts?.isNightView);
        if (mode === "hiking" && hikePeakName.includes("莲花山")) {
          const sp = realLianhua.trailCurve.getPointAt(0);
          return { x: lianhuaOrigin.x + sp.x, y: lianhuaY + sp.y + 1, z: lianhuaOrigin.z + sp.z };
        }
        if (mode === "hiking" && realWutong.ready) {
          const sp = realWutong.trailCurve.getPointAt(0);
          return { x: mountainOrigin.x + sp.x, y: wutongY + sp.y + 1, z: mountainOrigin.z + sp.z };
        }
        return { x: mountainOrigin.x, y: mY + 2, z: mountainOrigin.z + 40 };
      }
      if (mode === "bungee") {
        bungeeClock = 0;
        bungeeSpeedKmh = 0;
        bungeeDoneAnnounced = false;
        hikePeakName = hikeOpts?.peakName ?? "澳门旅游塔 · 233m 笨猪跳";
        hikePeakElevationM = hikeOpts?.peakElevationM ?? 233;
        return { x: bungeeOrigin.x, y: bY + 62, z: bungeeOrigin.z + 7 };
      }
      if (mode === "cruise") {
        return { x: cruiseGroup.position.x, y: 5.5, z: cruiseGroup.position.z };
      }
      if (mode === "disneyland") {
        return { x: disneyOrigin.x, y: dY + 2, z: disneyOrigin.z + 4 };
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
        return { x: coasterOrigin.x, y: cY + 3, z: coasterOrigin.z + 24 };
      }
      if (mode === "ferris") {
        return { x: ferrisOrigin.x, y: fY + 4, z: ferrisOrigin.z };
      }
      if (mode === "hiking" || mode === "cable_car") {
        hikeT = 0;
        cableT = 0;
        hikeSummitAnnounced = false;
        summitEventSent = false;
        hikePeakName = hikeOpts?.peakName ?? "梧桐山 · 鹏城第一峰";
        hikePeakElevationM = hikeOpts?.peakElevationM ?? 943;
        hikeIsNightView = Boolean(hikeOpts?.isNightView);
        if (mode === "hiking" && hikePeakName.includes("莲花山")) {
          const sp = realLianhua.trailCurve.getPointAt(0);
          return { x: lianhuaOrigin.x + sp.x, y: lianhuaY + sp.y + 1, z: lianhuaOrigin.z + sp.z };
        }
        if (mode === "hiking" && realWutong.ready) {
          const sp = realWutong.trailCurve.getPointAt(0);
          return { x: mountainOrigin.x + sp.x, y: wutongY + sp.y + 1, z: mountainOrigin.z + sp.z };
        }
        return { x: mountainOrigin.x, y: mY + 2, z: mountainOrigin.z + 40 };
      }
      if (mode === "bungee") {
        bungeeClock = 0;
        bungeeSpeedKmh = 0;
        bungeeDoneAnnounced = false;
        hikePeakName = hikeOpts?.peakName ?? "澳门旅游塔 · 233m 笨猪跳";
        hikePeakElevationM = hikeOpts?.peakElevationM ?? 233;
        return { x: bungeeOrigin.x, y: bY + 62, z: bungeeOrigin.z + 7 };
      }
      if (mode === "cruise") {
        return { x: cruiseGroup.position.x, y: 5.5, z: cruiseGroup.position.z };
      }
      if (mode === "disneyland") {
        return { x: disneyOrigin.x, y: dY + 2, z: disneyOrigin.z + 4 };
      }
      if (mode === "fireworks") {
        hikeSummitAnnounced = false;
        hikePeakName = hikeOpts?.peakName ?? "世界之窗 · 夜场烟花秀";
        return { x: worldWindowOrigin.x + 40, y: wY + 1, z: worldWindowOrigin.z - 120 };
      }
      if (mode === "swimming") {
        return { x: pierOrigin.x, y: groundHeightAt(pierOrigin.x, pierOrigin.z), z: pierOrigin.z };
      }
      return null;
    },

    getRideSeatSocket(mode) {
      if (mode === "ferris") return ferrisSeatSockets[0] ?? null;
      if (mode === "coaster") return coasterSeatSocket;
      if (mode === "cable_car") return cableSeatSocket;
      if (mode === "cruise") return cruiseSeatSocket;
      if (mode === "disneyland") return disneySeatSocket;
      if (mode === "fireworks") return wowViewSocket;
      return null;
    },

    mountFerrisCompanions(rig) {
      if (ferrisCompanionActors.length > 0) return;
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
          height: 0.92,
        });
        npc.group.traverse((c) => {
          if ((c as THREE.Mesh).isMesh) {
            c.castShadow = false;
            c.receiveShadow = false;
          }
        });
        mountActorToSocket(npc, sock, { pose: "sit" });
        ferrisCompanionActors.push(npc);
      }
      // Ticket clerks + queue tourists at Happy Harbor and at Window of the World.
      for (const plaza of [ferrisPlaza, wowPlaza]) {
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
      if (coasterCoRiderActors.length === 0) {
        const cOutfits = [
          { shirt: 0x3b82f6, pants: 0x0f172a, hairColor: 0x18181b, seed: "coaster-rider-2" },
          { shirt: 0xa855f7, pants: 0x1e293b, hairColor: 0x4a3222, seed: "coaster-rider-3" },
        ];
        for (let i = 0; i < coasterCoRiderSockets.length; i++) {
          const sock = coasterCoRiderSockets[i]!;
          const o = cOutfits[i]!;
          const rider = rig.createActor({
            faceSeed: o.seed,
            shirt: o.shirt,
            pants: o.pants,
            hairColor: o.hairColor,
            height: 0.92,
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
      // Spawn 3 real rigged remy.glb Fellow Cruise Passengers on the Luxury Cruise Ship upper deck!
      if (cruisePassengerActors.length === 0) {
        const pOutfits = [
          { shirt: 0xf8fafc, pants: 0x1e3a5f, hairColor: 0x18181b, seed: "cruise-pax-1" },
          { shirt: 0xf43f5e, pants: 0x334155, hairColor: 0x3b2314, seed: "cruise-pax-2" },
          { shirt: 0x0ea5e9, pants: 0x0f172a, hairColor: 0x18181b, seed: "cruise-pax-3" },
        ];
        for (let i = 0; i < cruisePassengerSockets.length; i++) {
          const sock = cruisePassengerSockets[i]!;
          const o = pOutfits[i]!;
          const pax = rig.createActor({
            faceSeed: o.seed,
            shirt: o.shirt,
            pants: o.pants,
            hairColor: o.hairColor,
            height: 0.94,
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
      const ret = preRideReturnPos ?? { x: coasterOrigin.x + 12, z: coasterOrigin.z + 26 };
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
      let picked = GBA_FISH_TABLE[0]!;
      for (const f of GBA_FISH_TABLE) {
        acc += f.weight;
        if (roll <= acc) {
          picked = f;
          break;
        }
      }
      fishingPhase = "waiting";
      fishingTimer = 3.0 + Math.random() * 2.6;
      return {
        caught: true,
        fishName: picked.name,
        reward: picked.reward,
        message: `🐟 漂亮！钓上一条【${picked.name}】，海鲜市场现卖 +¥${picked.reward}！`,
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
        ferris: ferrisOrigin,
        worldWindow: worldWindowOrigin,
        pier: pierOrigin,
      };
    },

    getEntryPoints() {
      return SCENIC_ENTRY_POINTS.map((ep) => ({ ...ep }));
    },

    getViewpoints() {
      return viewpointMarkers.map((mk) => ({ id: mk.id, name: mk.name, sub: mk.sub, x: mk.x, z: mk.z }));
    },

    getMountains() {
      return {
        lianhua: realLianhua,
        wutong: realWutong,
        lianhuaOrigin,
        wutongOrigin: mountainOrigin,
        lianhuaBaseY: lianhuaY,
        wutongBaseY: wutongY,
      };
    },

    snapshot() {
      let alt = 0;
      if (rideMode === "coaster") {
        alt = Math.round(coasterCurve.getPointAt(coasterT % 1).y);
      } else if (rideMode === "ferris") {
        const wp = new THREE.Vector3();
        ferrisCabins[0]!.getWorldPosition(wp);
        alt = Math.max(0, Math.round(wp.y - fY));
      } else if (rideMode === "hiking") {
        alt = Math.round(hikeT * hikePeakElevationM);
      } else if (rideMode === "cable_car") {
        alt = Math.round(cableT * hikePeakElevationM);
      } else if (rideMode === "bungee") {
        alt = Math.round(hikePeakElevationM * Math.max(0.08, Math.min(1, 0.25 + 0.75 * Math.exp(-0.48 * Math.max(0, bungeeClock - 2.2)))));
      }
      return {
        rideMode,
        entryPhase,
        heldTicket,
        queueAheadCount,
        rideSpeedKmh: rideMode === "coaster" ? coasterSpeedKmh : rideMode === "bungee" ? bungeeSpeedKmh : rideMode === "cruise" ? cruiseSpeedKnots : 0,
        rideAltitudeM: alt,
        hikeProgressPct: Math.round((rideMode === "cable_car" ? cableT : hikeT) * 100),
        hikePeakName,
        hikeSummitReached: rideMode === "cable_car" ? cableT >= 1 : rideMode === "bungee" ? bungeeDoneAnnounced : hikeT >= 1,
        fishingPhase,
        activeLifeAction,
        tipsyLevel,
        viewpointsReached: viewpointMarkers.filter((m) => m.reached).map((m) => m.id),
      };
    },

    dispose() {
      clearLifeProp();
      for (const mk of viewpointMarkers) {
        mk.boardTex.dispose();
        mk.boardMat.dispose();
        mk.ringMat.dispose();
        mk.group.removeFromParent();
      }
      viewpointBoardGeo.dispose();
      viewpointPoleGeo.dispose();
      viewpointPoleMat.dispose();
      viewpointRingGeo.dispose();
      scene.remove(root);
      scene.remove(fishingGroup);
      scene.remove(swimRippleGroup);
      trackGeo.dispose();
      trackMat.dispose();
      pillarMat.dispose();
      carMat.dispose();
      trimMat.dispose();
      wheelMat.dispose();
      neonRingMat.dispose();
      cabinMat.dispose();
      cabinRoofMat.dispose();
      wowViewSocket.removeFromParent();
    },
  };
}
