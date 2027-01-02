// Interior definitions stay keyed to their street building. Only the active
// room has scene objects and physics, in a space above the outdoor geometry.

import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { createGLTFLoader } from "./modelLoader";
import { simplifyVehicleGlass } from "./vehicleRig";
import { DETAILED_SEDAN_URL } from "./sedanFinish";
import type { PhysicsWorld } from "../physics";
import { loadCharacterRig, type CharacterActor, type CharacterActorOpts, type CharacterRig, type CharacterVariant, type Vec3Like } from "./character";
import { attachWearableToActor, type WearableKind } from "./wearableAccessories";
import { alignRideSeat } from "./rideContacts";
import { buildAirportServices, nearestAirportService, type AirportBoardingStatus, type AirportService, type AirportStage } from "./terminalServices";
import { elementsCirculation, placeCommercialInterior, type CommercialLayout } from "./commercialInteriors";
import type { MetroGrade, RailService } from "../data/metroAccess";
import { buildMetroStationInterior, type METRO_STAFF, type MetroLiftFloor, type MetroStationZone } from "./metroStationInterior";
import {
  computeHomeFurnitureScale,
  getEffectiveFloorData,
  getHomeArchitectureSpec,
  HOME_FURNITURE_CATALOG,
  HOME_STYLE_PRESETS,
  loadHomeBlueprint,
  type HomeBlueprint,
  type HomeFloorLevel,
} from "../data/homeDesignerBlueprint";
import {
  getShowcaseSpawnPoint,
  getZhuyahomeShowcase,
  ZHUYAHOME_FLOOR_H,
} from "../data/zhuyahomeShowcases";
import {
  buildZhuyahomeShowcaseScene,
  type ShowcaseFixturePoint,
  type ShowcaseRoomFurnitureBucket,
} from "../render/zhuyahomeBuilder";
import { connectShowcaseDoors } from "./showcaseDoors";
import type { BenchSeat } from "../render/streetAmenities";
import type { MetroBoardingStatus } from "./metroBoarding";

const ROOM_MODELS = {
  sofa: "./models/world/interiors/blender-designed/sofa.glb",
  sofaClassic: "./models/world/interiors/blender-designed/sofa.glb",
  table: "./models/world/interiors/blender-designed/roundtable.glb",
  desk: "./models/world/interiors/blender-designed/desk.glb",
  metalDesk: "./models/world/interiors/blender-designed/desk.glb",
  bookshelf: "./models/world/interiors/blender-designed/shelf.glb",
  bed: "./models/world/interiors/blender-designed/bed.glb",
  dining: "./models/world/interiors/blender-designed/table.glb",
  plant: "./models/world/interiors/blender-designed/plant.glb",
  tvConsole: "./models/world/interiors/blender-designed/tvconsole.glb",
  kitchenSink: "./models/world/interiors/blender-designed/sink.glb",
  kitchenCabinet: "./models/world/interiors/blender-designed/kitchen.glb",
  modernCoffeeTable: "./models/world/interiors/blender-designed/coffee_table.glb",
  floorLamp: "./models/world/interiors/blender-designed/floorlamp.glb",
  steelShelves: "./models/world/interiors/blender-designed/shelf.glb",
  // Compressed HD character GLBs (from Downloads GLB + USDZ batch, Draco + resized textures)
  nurseWoman: "./models/characters/nurse_woman.glb",
  ladyBlackDress: "./models/characters/lady_black_dress.glb",
  cyberpunkHero: "./models/characters/cyberpunk_hero.glb?v=3",
  alinaWoman: "./models/characters/alina_woman.glb",
  asianWoman: "./models/characters/asian_woman.glb?v=3",
  vanity: "./models/world/interiors/blender-designed/vanity.glb",
  toilet: "./models/world/interiors/blender-designed/toilet.glb",
  // Curated studio-grade filmset PBR GLBs from home-designer (all audited: Draco+KTX2/WebP, multi-texture)
  barCounterWood: "./models/world/interiors/blender-designed/counter.glb",
  backBarBottles: "./models/world/interiors/blender-designed/backbar.glb",
  espressoMachine: "./models/world/interiors/blender-designed/espresso.glb",
  cakeDisplay: "./models/world/interiors/blender-designed/display.glb",
  dinerBooth: "./models/world/interiors/blender-designed/booth.glb",
  cafeTableSet: "./models/world/interiors/blender-designed/cafe_set.glb",
  barStool: "./models/world/interiors/blender-designed/stool.glb",
  drinkFridge: "./models/world/interiors/blender-designed/display_fridge.glb",
  posRegister: "./models/world/interiors/blender-designed/pos.glb",
  menuChalkboard: "./models/world/interiors/blender-designed/board.glb",
  conferenceTable: "./models/world/interiors/blender-designed/conference.glb",
  whiteboard: "./models/world/interiors/blender-designed/board.glb",
  waterDispenser: "./models/world/interiors/blender-designed/dispenser.glb",
  diningChair: "./models/world/interiors/blender-designed/chair.glb",
  officeChair: "./models/world/interiors/blender-designed/officechair.glb",
  serverRack: "./models/world/interiors/blender-designed/rack.glb",
} as const;
const roomModelLoader = createGLTFLoader();
const MAX_ROOM_FURNITURE_BYTES = 96 * 1024 * 1024;
const MAX_ROOM_FURNITURE_TRIANGLES = 850_000;

export type InteriorRole = "office" | "shop" | "lobby" | "home";

export type HomeFixtureId =
  | "kitchen"
  | "sofa"
  | "bed"
  | "window"
  | "chair"
  | "desk"
  | "bath"
  | "tv"
  | "retail_seafood"
  | "retail_produce"
  | "retail_fridge"
  | "retail_oden"
  | "retail_gondola"
  | "retail_cart"
  | "retail_fashion"
  | "retail_luxury"
  | "retail_cosmetics"
  | "retail_bookstore"
  | "retail_kiosk"
  | "retail_cashier"
  | "venue_clinic"
  | "venue_pharmacy"
  | "venue_cinema"
  | "venue_casino"
  | "venue_esports"
  | "venue_ktv"
  | "venue_gym"
  | "venue_dojo"
  | "venue_diner"
  | "venue_dimsum"
  | "venue_hotel"
  | "venue_barber"
  | "venue_showroom"
  | "venue_ev_charge"
  | "venue_car_wash"
  | "venue_bank"
  | "venue_police"
  | "venue_court"
  | "venue_school"
  | "venue_transit";

export interface HomeFixtureMatch {
  id: HomeFixtureId;
  label: string;
  emoji: string;
  actionLabel: string;
  seat?: BenchSeat;
}

export interface EnterableDef {
  id: string;
  name: string;
  role: InteriorRole;
  transit?: "airport" | "rail" | "metro";
  station?: string;
  metroGrade?: MetroGrade;
  metroPlaza?: boolean;
  metroDoorId?: string;
  metroLine?: string;
  railService?: RailService;
  layout?: CommercialLayout;
  /** Optional user-authored home-designer blueprint (Floorplan -> 2D Room -> 3D Home). */
  customHomeBlueprint?: HomeBlueprint;
  /** Street-side door position (meters, x east / z south). */
  door: Vec3Like;
  /** Outward normal of the door wall (unit xz) — exit steps out along it. */
  normal?: { x: number; z: number };
  /** Interior room size in meters. */
  /** Optional override trigger radius around `door` (used for large 1:1 pack100 landmarks). */
  doorRadius?: number;
  size: { w: number; d: number; h: number };
}

export interface InteriorsOpts {
  scene: THREE.Scene;
  buildings: EnterableDef[];
  physics: PhysicsWorld;
  pocketOrigin?: Vec3Like;
  warmObject?: (object: THREE.Object3D, onReady: () => void) => void;
  peopleRig?: CharacterRig;
  isDoorReady?: (def: EnterableDef) => boolean;
}

export interface Interiors {
  readonly inside: boolean;
  readonly current: EnterableDef | null;
  readonly assetStats: { models: number; estimatedBytes: number; triangles: number };
  readonly airportStage: AirportStage;
  nearbyAirportService(player: Vec3Like): AirportService | null;
  advanceAirport(stage: AirportStage): boolean;
  resetAirport(): void;
  beginAirportBoarding(): boolean;
  airportBoardingStatus(): AirportBoardingStatus | null;
  resetAirportBoarding(): Vec3Like | null;
  enterDefinition(building: EnterableDef, atPlatform?: boolean): Vec3Like | null;
  metroMallLink(player: Vec3Like): "station" | "mall" | null;
  transferMetroMall(player: Vec3Like): Vec3Like | null;
  metroZone(player: Vec3Like): MetroStationZone | null;
  openMetroGate(): boolean;
  readonly metroGateOpen: boolean;
  metroLiftAt(player: Vec3Like): MetroLiftFloor | null;
  metroLiftCabin(): Vec3Like | null;
  metroLiftExit(floor: MetroLiftFloor): Vec3Like | null;
  alignEscalator(player: Vec3Like, forward: number): number;
  metroGroundMotion(player: Vec3Like): number;
  metroStaffAt(player: Vec3Like): keyof typeof METRO_STAFF | null;
  beginMetroBoarding(): boolean;
  metroBoardingStatus(): MetroBoardingStatus | null;
  resetMetroBoarding(): Vec3Like | null;
  update(dt: number, player?: Vec3Like): void;
  /** Building whose street door the player is near (<= 2.5 m), else null. */
  nearDoor(playerPos: Vec3Like): EnterableDef | null;
  /** True when the player is near the interior exit door. */
  nearExit(playerPos: Vec3Like): boolean;
  /** True when the player walked out past the exterior doorway threshold of a pocket showcase and should seamlessly return to the street. */
  shouldAutoExit(playerPos: Vec3Like): boolean;
  /** Enter a building: returns the interior spawn for the player body. */
  enter(buildingId: string): Vec3Like | null;
  /** Street return point that can be stored while the player is inside. */
  streetExit(): { x: number; z: number } | null;
  /** Exit: returns the street door position for the player body. */
  exit(): { x: number; z: number } | null;
  /** Home fixture the player is standing at, while inside that flat. */
  nearFixture(playerPos: Vec3Like): HomeFixtureMatch | null;
  /** Villa staircase floor transition when standing on/near the NE stairwell. */
  nearStairs(playerPos: Vec3Like): { targetFloor: HomeFloorLevel; label: string; autoTrigger: boolean } | null;
  /** Multi-floor elevator info for any 2F/3F showcase interior (returns null for single-floor rooms). */
  getMultiFloorInfo(playerY?: number): { count: number; currentFloor: number; labels: string[] } | null;
  /** Teleport to the main hall of a specific floor (0-based) in a multi-floor showcase interior. */
  teleportToFloor(floorIndex: number): Vec3Like | null;
  /** Detect when the player steps onto a 3D mall escalator and return the next floor target. */
  checkEscalatorRide(playerPos: Vec3Like): { targetFloor: number; direction: "up" | "down"; label: string; spawn: Vec3Like } | null;
  /** Toggle the interactive push-open casement window in a custom home (returns new open state). */
  toggleWindow(): boolean | null;
  readonly windowOpen: boolean;
  /** Show purchased furniture in the flat. Ids match gameplay/home.ts. */
  setFurnished(ids: readonly string[]): void;
  /** Street sign on the flat: for rent, or already home. */
  setHomeSign(rented: boolean): void;
  homeFloorPlan(): { width: number; depth: number; furniture: { id: string; x: number; z: number; w: number; d: number }[] } | null;
  /** Add interiors for streamed buildings discovered after the initial load. */
  setBuildings(buildings: readonly EnterableDef[], replaceExisting?: boolean): void;
  setCommercialBuildings(buildings: readonly EnterableDef[]): void;
  dispose(): void;
}

export const DOOR_TRIGGER_RADIUS = 2.5;
const DEFAULT_POCKET_ORIGIN = { x: 0, y: 2048, z: 0 };

function mat(color: number, roughness = 0.85): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness });
}

function box(
  w: number,
  h: number,
  d: number,
  color: number,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function buildRoomShell(w: number, d: number, h: number, wallColor: number, floorColor: number): THREE.Group {
  const g = new THREE.Group();
  const t = 0.2; // wall thickness
  const floor = new THREE.Mesh(new THREE.BoxGeometry(w, t, d), mat(floorColor, 0.95));
  floor.position.y = -t / 2;
  floor.receiveShadow = true;
  g.add(floor);
  const ceil = new THREE.Mesh(new THREE.BoxGeometry(w, t, d), mat(0xf5f1e8, 0.95));
  ceil.position.y = h + t / 2;
  g.add(ceil);
  // North wall (z = -d/2), west, east — solid.
  const north = box(w, h, t, wallColor, 0, h / 2, -d / 2);
  const west = box(t, h, d, wallColor, -w / 2, h / 2, 0);
  const east = box(t, h, d, wallColor, w / 2, h / 2, 0);
  g.add(north, west, east);
  // South wall with a doorway (1.4 m wide, 2.4 m high, centred).
  const doorW = 1.4;
  const doorH = 2.4;
  const sideW = (w - doorW) / 2;
  const left = box(sideW, h, t, wallColor, -(doorW / 2 + sideW / 2), h / 2, d / 2);
  const right = box(sideW, h, t, wallColor, doorW / 2 + sideW / 2, h / 2, d / 2);
  const lintel = box(doorW, h - doorH, t, wallColor, 0, doorH + (h - doorH) / 2, d / 2);
  g.add(left, right, lintel, box(doorW, doorH, t, 0x514038, 0, doorH / 2, d / 2));
  return g;
}

function officeFurniture(w: number, d: number, name: string): THREE.Group {
  const g = new THREE.Group();
  const back = -d / 2;
  g.add(
    box(w - 1.5, 2.55, 0.09, 0x596d70, 0, 1.33, back + 0.16),
    box(3.3, 0.92, 0.76, 0x8c7256, 0, 0.46, back + 1.28),
    box(3.42, 0.07, 0.86, 0xf1e8d6, 0, 0.95, back + 1.28),
    box(0.48, 0.31, 0.06, 0x263a44, -0.85, 1.14, back + 1.22),
    box(0.25, 0.02, 0.12, 0x263a44, -0.85, 1, back + 1.22),
  );
  const receptionSign = textSign(name);
  receptionSign.scale.set(2, 0.82, 1);
  receptionSign.position.set(0, 2.12, back + 0.22);
  g.add(receptionSign);
  for (const side of [-1, 1]) {
    const x = side * (w / 2 - 1.05);
    for (let i = 0; i < 5; i++) {
      g.add(box(0.08, 2.5, 0.14, 0x9b8064, x + (i - 2) * 0.16, 1.31, back + 0.24));
    }
  }
  const deskFallback = new THREE.Group();
  deskFallback.name = "fallback:desk";
  deskFallback.add(box(1.6, 0.75, 0.8, 0x6b5a44, -w / 2 + 2.2, 0.375, d / 2 - 2));
  g.add(deskFallback);
  const screen = box(0.9, 0.55, 0.06, 0x1c2733, -w / 2 + 2.2, 1.05, d / 2 - 2.3);
  g.add(screen);
  for (const [x, z] of [[-2.5, -0.6], [2.5, -0.6]] as const) {
    g.add(box(0.68, 0.14, 0.65, 0x526c69, x, 0.42, z));
    g.add(box(0.68, 0.43, 0.12, 0x526c69, x, 0.66, z - 0.28));
    for (const dx of [-0.27, 0.27]) {
      g.add(box(0.042, 0.36, 0.56, 0x333d42, x + dx, 0.18, z));
    }
  }
  // Green ball until the potted-plant model replaces this group.
  const plant = new THREE.Group();
  plant.name = "fallback:plant";
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.4, 12), mat(0xa85b32));
  pot.position.set(0, 0.2, 0);
  pot.castShadow = true;
  const leaves = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), mat(0x3d7a3a, 0.9));
  leaves.position.set(0, 0.85, 0);
  leaves.castShadow = true;
  plant.add(pot, leaves);
  plant.position.set(w / 2 - 1.8, 0, back + 1.6);
  g.add(plant);
  return g;
}

function shopFurniture(w: number, d: number): THREE.Group {
  const g = new THREE.Group();
  // Counter (the shopkeeper stands behind it) + shelves of goods + fridge.
  g.add(box(3.4, 1.05, 0.7, 0x7a4a2b, 0, 0.525, -d / 2 + 1.6));
  for (const sx of [-1, 1]) {
    const shelf = new THREE.Group();
    shelf.name = `fallback:shelf:${sx}`;
    for (let level = 0; level < 3; level++) {
      shelf.add(box(2.6, 0.08, 0.5, 0x9a7b52, 0, 0.5 + level * 0.6, 0));
    }
    shelf.position.set(sx * (w / 2 - 1.8), 0, 1.5);
    g.add(shelf);
    const goods = new THREE.Group();
    goods.position.copy(shelf.position);
    for (let level = 0; level < 3; level++) {
      for (let i = 0; i < 5; i++) {
        const jar = box(
          0.32, 0.34, 0.32,
          [0xe8b4b8, 0xf5d76e, 0x9fc4d8, 0xb8e0b0, 0xe8a87c][i % 5]!,
          -1 + i * 0.5, 0.72 + level * 0.6, 0,
        );
        goods.add(jar);
      }
    }
    g.add(goods);
  }
  g.add(box(1.1, 1.9, 0.8, 0xdfe8ee, w / 2 - 1, 0.95, -d / 2 + 0.8));
  return g;
}

function furnishing(id: string, mesh: THREE.Object3D): THREE.Object3D {
  mesh.name = `furn:${id}`;
  mesh.visible = false;
  return mesh;
}

/** Open flat: kitchen along the east wall, living room and bed nook to the west. */
function homeFurniture(w: number, d: number, h: number): THREE.Group {
  const g = new THREE.Group();
  const wood = 0x8d6844;
  const cabinet = 0x2f4f46;
  // Coloured zones keep the starter flat from reading as an empty grey box.
  const rug = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.035, 3.5), mat(0x315d70, 0.98));
  rug.position.set(-3.8, 0.025, 0.45);
  rug.receiveShadow = true;
  g.add(rug);
  const rugBorder = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.012, 0.08), new THREE.MeshStandardMaterial({ color: 0xd3a85e, roughness: 0.8, emissive: 0x3b2410, emissiveIntensity: 0.22 }));
  rugBorder.position.set(-3.8, 0.05, -1.27);
  g.add(rugBorder);
  // A real window, dark metal mullions, and curtains on the west wall.
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x4b86a4, roughness: 0.2, metalness: 0.12, emissive: 0x173d59, emissiveIntensity: 0.42 });
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.65, 3.0), glassMat);
  glass.position.set(-w / 2 + 0.15, 1.9, -1.35);
  g.add(glass);
  const windowFrame = new THREE.Group();
  const frameMat = mat(0x293b48, 0.5);
  for (const z of [-2.9, 0.2]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.85, 0.12), frameMat);
    bar.position.set(-w / 2 + 0.08, 1.9, z);
    windowFrame.add(bar);
  }
  for (const y of [1.0, 2.8]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 3.2), frameMat);
    bar.position.set(-w / 2 + 0.08, y, -1.35);
    windowFrame.add(bar);
  }
  const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.72, 0.08), frameMat);
  mullion.position.set(-w / 2 + 0.08, 1.9, -1.35);
  windowFrame.add(mullion);
  g.add(windowFrame);
  const curtainMat = mat(0xb46a5b, 0.9);
  for (const z of [-3.25, 0.55]) {
    const curtain = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.95, 0.62), curtainMat);
    curtain.position.set(-w / 2 + 0.42, 1.88, z);
    g.add(curtain);
  }
  // A warm ceiling fixture plus cool window bounce give the room visible depth.
  const ceilingPanel = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.72), new THREE.MeshStandardMaterial({ color: 0xffe5b5, emissive: 0xffa94f, emissiveIntensity: 1.3, roughness: 0.35 }));
  ceilingPanel.position.set(0, h - 0.065, -0.3);
  g.add(ceilingPanel);
  const windowBounce = new THREE.PointLight(0xb8d8ff, 20, 11, 2);
  windowBounce.position.set(-w / 2 + 0.9, 2.28, -1.2);
  g.add(windowBounce);
  const kitchenStrip = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.035, 0.06), new THREE.MeshStandardMaterial({ color: 0xffdca0, emissive: 0xffa33e, emissiveIntensity: 1.1, roughness: 0.4 }));
  kitchenStrip.position.set(w / 2 - 3.4, 1.48, -d / 2 + 1.12);
  g.add(kitchenStrip);
  for (let i = 0; i < 5; i++) {
    const x = 2.65 + i * 0.94;
    g.add(box(0.91, 0.87, 0.59, cabinet, x, 0.435, -d / 2 + 0.63));
    g.add(box(0.23, 0.027, 0.055, 0xc0a476, x, 0.738, -d / 2 + 0.955));
    g.add(box(0.91, 0.65, 0.35, 0xdad1b9, x, 2.01, -d / 2 + 0.25));
  }
  g.add(box(4.75, 0.06, 0.7, 0xe1d2b7, 4.53, 0.9, -d / 2 + 0.62));
  g.add(box(4.74, 0.67, 0.04, 0xc5bfa7, 4.53, 1.27, -d / 2 + 0.14));
  g.add(box(0.57, 0.035, 0.56, 0x222222, 5.78, 0.944, -d / 2 + 0.64));
  g.add(furnishing("dining", box(1.5, 0.08, 0.9, wood, 3.4, 0.74, 0.2)));
  g.add(furnishing("dining", box(0.1, 0.7, 0.1, wood, 2.85, 0.35, -0.1)));
  g.add(furnishing("dining", box(0.1, 0.7, 0.1, wood, 3.95, 0.35, -0.1)));
  g.add(furnishing("dining", box(0.1, 0.7, 0.1, wood, 2.85, 0.35, 0.5)));
  g.add(furnishing("dining", box(0.1, 0.7, 0.1, wood, 3.95, 0.35, 0.5)));
  const sofa = new THREE.Group();
  sofa.add(box(2.3, 0.45, 0.9, 0xc46a4a, 0, 0.28, 0));
  sofa.add(box(2.3, 0.55, 0.16, 0xc46a4a, 0, 0.7, -0.36));
  sofa.add(box(0.16, 0.4, 0.9, 0xc46a4a, -1.1, 0.5, 0));
  sofa.add(box(0.16, 0.4, 0.9, 0xc46a4a, 1.1, 0.5, 0));
  sofa.position.set(-4.4, 0, -0.4);
  g.add(furnishing("sofa", sofa));
  const tv = new THREE.Group();
  tv.add(box(1.6, 0.9, 0.06, 0x111418, 0, 1.5, 0));
  tv.add(box(1.7, 0.08, 0.12, 0x2a241c, 0, 0.95, 0.04));
  tv.position.set(-4.4, 0, -d / 2 + 0.35);
  g.add(furnishing("tv", tv));
  const plant = new THREE.Group();
  plant.add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.4, 10), mat(0xa85b32)));
  const leaves = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), mat(0x3d7a3a, 0.9));
  leaves.position.y = 0.55;
  plant.add(leaves);
  plant.position.set(-6.4, 0.2, 1.4);
  g.add(furnishing("plant", plant));
  const bed = new THREE.Group();
  bed.add(box(2.1, 0.4, 1.5, 0xd7d2ea, 0, 0.35, 0));
  bed.add(box(2.1, 0.45, 0.12, 0x6d5a86, 0, 0.7, -0.7));
  bed.add(box(0.55, 0.12, 0.35, 0xf4f1ea, -0.45, 0.6, -0.4));
  bed.position.set(-4.2, 0, 2.6);
  g.add(furnishing("bed", bed));
  return g;
}

function woodFloor(w: number, d: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const colors = ["#b99a72", "#c1a17c", "#caa985", "#bd9e78", "#c6a580", "#b99870"];
  for (let row = 0; row < 8; row++) {
    for (let segment = -1; segment < 4; segment++) {
      const x = segment * 160 + (row % 3) * 49;
      const y = row * 32;
      ctx.fillStyle = colors[(row * 5 + segment + 6) % colors.length]!;
      ctx.fillRect(x, y, 160, 32);
      ctx.fillStyle = "rgba(82,53,24,0.19)";
      ctx.fillRect(x, y, 160, 1);
      ctx.fillRect(x, y, 1.5, 32);
      for (let line = 0; line < 10; line++) {
        ctx.strokeStyle = line % 3 ? "rgba(73,44,22,0.08)" : "rgba(248,229,193,0.11)";
        ctx.lineWidth = 0.65;
        ctx.beginPath();
        ctx.moveTo(x, y + 3 + line * 2.6);
        ctx.bezierCurveTo(x + 45, y + line * 2.6, x + 126, y + 5 + line * 2.6, x + 160, y + 3 + line * 2.6);
        ctx.stroke();
      }
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(w / 2.9, d / 1.7);
  texture.anisotropy = 4;
  return texture;
}

function marbleFloor(w: number, d: number, dark = false) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = dark ? "#1e242d" : "#eee9df";
  ctx.fillRect(0, 0, 512, 512);
  // Subtle natural marble veins + gold/stone tile grid
  ctx.strokeStyle = dark ? "rgba(212,175,55,0.22)" : "rgba(155,142,124,0.24)";
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 128) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
  }
  for (let v = 0; v < 18; v++) {
    ctx.strokeStyle = dark ? "rgba(255,255,255,0.06)" : "rgba(120,108,92,0.10)";
    ctx.lineWidth = 1.2 + (v % 3) * 0.6;
    ctx.beginPath();
    const y0 = (v * 37) % 512;
    ctx.moveTo(0, y0);
    ctx.bezierCurveTo(160, y0 + 28, 340, y0 - 24, 512, y0 + 14);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(w / 3.2, d / 3.2);
  texture.anisotropy = 4;
  return texture;
}

function lobbyFurniture(w: number, d: number): THREE.Group {
  const g = new THREE.Group();
  // Sofa + coffee table + notice board (the public / residential lobby).
  const sofaFallback = new THREE.Group();
  sofaFallback.name = "fallback:sofa";
  sofaFallback.add(box(2.4, 0.5, 0.9, 0x5a6b7a, -1.5, 0.25, -d / 2 + 1.6));
  sofaFallback.add(box(2.4, 0.5, 0.18, 0x5a6b7a, -1.5, 0.75, -d / 2 + 2.0));
  const tableFallback = new THREE.Group();
  tableFallback.name = "fallback:table";
  tableFallback.add(box(1.2, 0.4, 0.7, 0x8a6d4b, -1.5, 0.2, -d / 2 + 3.0));
  g.add(sofaFallback, tableFallback);
  g.add(box(1.8, 1.2, 0.06, 0xf5f1e8, w / 2 - 0.15, 1.6, 0));
  g.add(box(1.6, 0.08, 1.0, 0x3d7a3a, 1.5, 0.04, 1.5));
  return g;
}

type RoleActorKind = "nurse" | "hostess" | "tech" | "vip";

interface ActiveRoom {
  def: EnterableDef;
  group: THREE.Group;
  colliders: ReturnType<PhysicsWorld["world"]["createCollider"]>[];
  furnitureColliders: ReturnType<PhysicsWorld["world"]["createCollider"]>[];
  scheduled: Set<string>;
  models: Map<string, { scene: THREE.Object3D; triangles: number; animations?: THREE.AnimationClip[]; skinned?: boolean }>;
  estimatedBytes: number;
  triangles: number;
  airport: ReturnType<typeof buildAirportServices> | null;
  metro: ReturnType<typeof buildMetroStationInterior> | null;
  people: {
    actor: CharacterActor;
    seat?: THREE.Vector3;
    queue?: boolean;
    patrol?: { x: number; z: number; spanZ?: number };
    baseYaw?: number;
    phase?: number;
    greetPlayer?: boolean;
  }[];
  roleActors: Array<{
    wrapper: THREE.Group;
    role: RoleActorKind;
    baseYaw: number;
    baseY: number;
    phase: number;
    mixer?: THREE.AnimationMixer;
  }>;
  casementWindow?: {
    open: boolean;
    progress: number;
    leftPivot: THREE.Group;
    rightPivot: THREE.Group;
    leftCurtain: THREE.Mesh;
    rightCurtain: THREE.Mesh;
    curtainSpanX: number;
    winCenterX: number;
    winCenterZ: number;
  };
  swingDoors: Array<{
    pivot: THREE.Group;
    x: number;
    z: number;
    restYaw: number;
    openYaw: number;
  }>;
  zhuyahomeFixtures?: ShowcaseFixturePoint[];
  zhuyahomeDoors?: ReturnType<typeof connectShowcaseDoors>;
  zhuyahomeFloorShells?: THREE.Group[];
  zhuyahomeFloorFurniture?: THREE.Group[];
  zhuyahomeRoomBuckets?: ShowcaseRoomFurnitureBucket[];
  zhuyahomeSpawn?: { x: number; y: number; z: number };
  zhuyahomeFloorSpawns?: { x: number; y: number; z: number; label: string }[];
  zhuyahomeGroundY?: number;
  zhuyahomeExit?: { x: number; z: number };
  zhuyahomeAutoExitBox?: { minX: number; maxX: number; minZ: number; maxZ: number };
  zhuyahomeDispose?: () => void;
}

function modelCost(model: THREE.Object3D) {
  let bytes = 0, triangles = 0;
  const seen = new Set<object>();
  model.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    triangles += Math.floor((mesh.geometry.index?.count ?? mesh.geometry.getAttribute("position")?.count ?? 0) / 3);
    for (const attribute of [...Object.values(mesh.geometry.attributes), mesh.geometry.index]) {
      const buffer = attribute?.array;
      if (!buffer || seen.has(buffer)) continue;
      seen.add(buffer);
      bytes += buffer.byteLength * 2;
    }
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      for (const value of Object.values(material)) {
        const texture = value as THREE.Texture | undefined;
        if (!texture?.isTexture || seen.has(texture.source)) continue;
        seen.add(texture.source);
        const image = texture.image as { width?: number; height?: number } | null;
        const mips = texture.mipmaps as Array<{ data?: ArrayBufferView }> | undefined;
        const compressedBytes = mips?.reduce((sum, mip) => sum + (mip.data?.byteLength ?? 0), 0) ?? 0;
        bytes += compressedBytes ? compressedBytes * 2 : (image?.width ?? 0) * (image?.height ?? 0) * 9.34;
      }
    }
  });
  return { bytes: Math.ceil(bytes), triangles };
}

function limitFurnitureMipSize(model: THREE.Object3D, size: number) {
  const visited = new Set<THREE.Texture>();
  model.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      for (const value of Object.values(material)) {
        if (!(value instanceof THREE.CompressedTexture) || visited.has(value)) continue;
        visited.add(value);
        // Keep the authored mip chain below the first allowed level. This
        // works with native GPU texture formats and the RGBA fallback alike.
        const mipmaps = value.mipmaps;
        if (!mipmaps) continue;
        const index = mipmaps.findIndex((mip) => Math.max(mip.width, mip.height) <= size);
        if (index <= 0) continue;
        value.mipmaps = mipmaps.slice(index);
        const mip = mipmaps[index]!;
        value.image = { width: mip.width, height: mip.height };
        value.needsUpdate = true;
      }
    }
  });
}

const INDOOR_FULL_TROUSER_VARIANTS: readonly CharacterVariant[] = [
  "asian_commuter",
  "asian_male_street",
  "eric_street",
  "band_man_street",
  "carla_street",
  "claudia_street",
  "asian_girl_street",
  "senior_auntie",
];

function hashIndoorSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createInteriors(opts: InteriorsOpts): Interiors {
  const origin = opts.pocketOrigin ?? DEFAULT_POCKET_ORIGIN;
  const definitions = new Map<string, EnterableDef>();
  const homeSigns = new Map<string, THREE.Mesh>();
  const loadedVariantRigs = new Map<CharacterVariant, CharacterRig>();
  let indoorRigsWarmed = false;
  const ensureIndoorVariantRigs = () => {
    if (indoorRigsWarmed || !opts.peopleRig) return;
    indoorRigsWarmed = true;
    for (const v of INDOOR_FULL_TROUSER_VARIANTS) {
      void loadCharacterRig(v).then((rig) => {
        loadedVariantRigs.set(v, rig);
      }).catch(() => {});
    }
  };
  ensureIndoorVariantRigs();
  let active: ActiveRoom | null = null;
  let lastKnownPlayerPos: Vec3Like | null = null;
  let assetQueue = Promise.resolve();
  let airportStage: AirportStage = "ticket";
  let peopleElapsed = 0;
  let peopleClock = 0;
  let furnished = new Set<string>();
  let rented = false;

  function addBuildings(buildings: readonly EnterableDef[]) {
    for (const def of buildings) {
      if (definitions.has(def.id)) continue;
      definitions.set(def.id, def);
      if (def.role !== "home") continue;
      const sign = textSign(rented ? "家" : "出租");
      sign.position.set(def.door.x, 3.1, def.door.z);
      const outward = def.normal ?? { x: 0, z: 1 };
      sign.lookAt(def.door.x + outward.x, 3.1, def.door.z + outward.z);
      opts.scene.add(sign);
      homeSigns.set(def.id, sign);
    }
  }
  addBuildings(opts.buildings);

  function createRoom(def: EnterableDef): ActiveRoom {
    const { w, d, h } = def.size;
    const group = new THREE.Group();
    group.name = `interior:${def.id}`;
    group.position.set(origin.x, origin.y, origin.z);
    if (def.station && def.metroGrade) {
      const colliders: ActiveRoom["colliders"] = [];
      const metro = buildMetroStationInterior(group, opts.physics, origin, def.station, def.metroGrade, colliders, opts.peopleRig, def.metroLine === "有轨电车", def.railService ?? "metro", def.metroLine, def.metroPlaza);
      opts.scene.add(group);
      return { def, group, colliders, metro, furnitureColliders: [], scheduled: new Set(), models: new Map(),
        estimatedBytes: 0, triangles: 0, airport: null, people: [], roleActors: [], swingDoors: [] };
    }

    // ── 1:1 Zhuyahome Showcase walkable 3D interior (wired to all flagship multi-floor PBR interiors!) ──
    const LAYOUT_TO_ZHUYAHOME: Record<string, string> = {
      cafe: "set_cafe",
      techOffice: "set_office",
      restaurant: "set_restaurant",
      villaResort: "villa_pbr",
      villaGlass: "villa_glass",
      apartment: "set_apartment",
      hotel: "set_hotel",
      barLounge: "set_bar",
      gym: "set_gym",
      market: "set_market",
      convenienceStore: "set_market",
      ktv: "set_ktv",
      officeLobby: "set_office_lobby",
      undergroundParking: "set_parking",
      mall: "set_mall",
      daqianli: "set_daqianli",
      clinic: "set_clinic",
      erClinic: "set_clinic",
      classroom: "set_classroom",
      universityCampus: "set_classroom",
      cinema: "set_cinema",
      macauCasinoHall: "set_casino",
      metroHubHall: "set_metro",
      szNorthHsr: "set_hsr",
      baoanAirportT3: "set_airport",
      airportGates: "set_airport",
      nightMarketDiner: "set_diner",
      hkChaChaanTeng: "set_diner",
      daipaidongKitchen: "set_diner",
      teahouse: "set_teahouse",
      gzDimSumHall: "set_teahouse",
      barberFashion: "set_barber",
      barberShop: "set_barber",
      carShowroom: "set_showroom",
      esportsLounge: "set_esports",
      dojo: "set_dojo",
      busTerminal: "set_bus_hub",
      policeStation: "set_police",
      courthouse: "set_courtroom",
      bankHall: "set_bank",
      library: "set_library",
      fireStation: "set_fire",
      borderPort: "set_border",
      styleNordic: "set_style_nordic",
      styleLuxury: "set_style_luxury",
      styleIndustrial: "set_style_industrial",
      styleJapanese: "set_style_japanese",
      styleChinese: "set_style_chinese",
    };
    const resolvedShowcaseId =
      def.customHomeBlueprint?.floorplanId
      ?? (def.layout ? LAYOUT_TO_ZHUYAHOME[def.layout] : undefined)
      ?? (def.role === "home" ? loadHomeBlueprint().floorplanId : undefined);
    const bp = def.customHomeBlueprint ?? (def.role === "home" ? loadHomeBlueprint() : undefined);
    const zhShowcaseRaw = getZhuyahomeShowcase(resolvedShowcaseId, bp);
    if (zhShowcaseRaw) {
      const zhShowcase =
        bp && (bp.floorplanId === "villa_pbr" || bp.floorplanId === "villa_glass") && bp.facadeStyle
          ? {
              ...zhShowcaseRaw,
              exterior: {
                ...zhShowcaseRaw.exterior,
                facadeSystem: bp.facadeStyle === "glass" ? ("curtain-wall" as const) : ("punched-window" as const),
              },
            }
          : zhShowcaseRaw;
      const built = buildZhuyahomeShowcaseScene({
        showcase: zhShowcase,
        includeRoof: true,
        includeGround: true,
        collectPhysics: true,
        yard: bp?.yard,
      });
      group.add(built.group);

      // Lightweight indoor fill light (main scene.ts already runs sun + hemi; keeping 1 light prevents fragment shader FPS drop!)
      const fillHemi = new THREE.HemisphereLight(0xf8fafc, 0xcbd5e1, 0.72);
      group.add(fillHemi);

      const colliders: ActiveRoom["colliders"] = [];
      // Solid 1F + exterior courtyard ground slab
      colliders.push(
        opts.physics.world.createCollider(
          opts.physics.rapier.ColliderDesc.cuboid(34, 0.25, 34).setTranslation(origin.x, origin.y - 0.25, origin.z),
        ),
      );
      // Wall, upper-floor slab, stair landing, and furniture colliders
      for (const c of built.colliders) {
        const shape = opts.physics.rapier.ColliderDesc.cuboid(Math.max(0.03, c.hx), Math.max(0.03, c.hy), Math.max(0.03, c.hz))
          .setTranslation(origin.x + c.cx, origin.y + c.cy, origin.z + c.cz);
        if (c.yaw) shape.setRotation({ x: 0, y: Math.sin(c.yaw / 2), z: 0, w: Math.cos(c.yaw / 2) });
        const col = opts.physics.world.createCollider(shape);
        if (c.label === "stair_landing") {
          opts.physics.markWalkableSlope(col);
        } else if (
          c.label?.startsWith("wall_") ||
          c.label?.startsWith("floor_") ||
          c.label === "rooftop_slab" ||
          c.label === "rooftop_rail"
        ) {
          // Register walls & floor slabs with camera spring-arm raycast so camera NEVER clips through walls!
          opts.physics.markBuildingCollider(col);
        }
        colliders.push(col);
      }
      // Walkable U-shaped staircase ramps (1F -> 2F -> 3F rooftop)
      for (const r of built.ramps) {
        const rampCol = opts.physics.world.createCollider(
          opts.physics.rapier.ColliderDesc.trimesh(
            r.vertices,
            r.indices,
            opts.physics.rapier.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED,
          )
            .setTranslation(origin.x, origin.y, origin.z)
            .setFriction(0.85),
        );
        opts.physics.markWalkableSlope(rampCol);
        colliders.push(rampCol);
      }

      const sp = getShowcaseSpawnPoint(zhShowcase);
      const spawnFloorY =
        bp && (bp.floorplanId === "villa_pbr" || bp.floorplanId === "villa_glass") && bp.floor === "2F"
          ? ZHUYAHOME_FLOOR_H
          : bp && (bp.floorplanId === "villa_pbr" || bp.floorplanId === "villa_glass") && bp.floor === "rooftop"
            ? ZHUYAHOME_FLOOR_H * 2
            : 0;
      const minXM = (built.bounds.minXCm - built.bounds.centerXCm) / 100;
      const maxXM = (built.bounds.maxXCm - built.bounds.centerXCm) / 100;
      const minZM = (built.bounds.minYCm - built.bounds.centerYCm) / 100;
      const maxZM = (built.bounds.maxYCm - built.bounds.centerYCm) / 100;

      const bCount = zhShowcase.basementFloors ?? 0;
      const zhuyahomeFloorSpawns = zhShowcase.floors.map((floorRooms, fi) => {
        const candidates = floorRooms.filter((r) => r.id !== "stair");
        const mainRoom =
          candidates.find((r) => r.id === "living" || r.id === "hallway") ??
          candidates.sort((a, b) => b.w * b.d - a.w * a.d)[0] ??
          floorRooms[0];
        const rx = mainRoom ? (mainRoom.x + mainRoom.w / 2 - built.bounds.centerXCm) / 100 : sp.x;
        const rz = mainRoom ? (mainRoom.y + mainRoom.d * 0.68 - built.bounds.centerYCm) / 100 : sp.z;
        const defaultTag = zhShowcase.id === "set_parking"
          ? `B${fi + 1}`
          : fi < bCount
            ? `B${bCount - fi}`
            : bCount > 0
              ? `L${fi - bCount + 1}`
              : `${fi + 1}F`;
        const cleanName = mainRoom?.name?.replace(/^(?:[1-9]F|L[1-9]|B[1-9])\s*/i, "").slice(0, 8) ?? "";
        const useEntry = fi === 0 && bCount === 0;
        return {
          x: origin.x + (useEntry ? sp.x : rx),
          y: origin.y + fi * ZHUYAHOME_FLOOR_H + 0.06,
          z: origin.z + (useEntry ? sp.z : Math.min(rz, maxZM - 1.2)),
          label: cleanName ? `${defaultTag} ${cleanName}` : defaultTag,
        };
      });
      const defaultL1Spawn = def.metroPlaza && def.layout === "daqianli" ? zhuyahomeFloorSpawns[Math.max(0, bCount - 1)] : bCount > 0 ? zhuyahomeFloorSpawns[Math.min(bCount, zhuyahomeFloorSpawns.length - 1)] : null;
      const zhuyahomeSpawn =
        spawnFloorY > 0
          ? { x: origin.x + 0.0, y: origin.y + spawnFloorY, z: origin.z - 0.1 }
          : defaultL1Spawn
            ? { x: defaultL1Spawn.x, y: defaultL1Spawn.y, z: defaultL1Spawn.z }
            : { x: origin.x + sp.x, y: origin.y, z: origin.z + sp.z };

      opts.scene.add(group);
      const zhuyahomeDoors = connectShowcaseDoors(opts.physics, built.doors, colliders);
      const zhRoom: ActiveRoom = {
        def,
        group,
        colliders,
        furnitureColliders: [],
        scheduled: new Set(),
        models: new Map(),
        estimatedBytes: 0,
        triangles: 0,
        airport: null,
        metro: null,
        people: [],
        roleActors: [],
        swingDoors: [],
        zhuyahomeFixtures: built.fixtures,
        zhuyahomeDoors,
        zhuyahomeFloorShells: built.floorShellGroups,
        zhuyahomeFloorFurniture: built.floorFurnitureGroups,
        zhuyahomeRoomBuckets: built.roomFurnitureBuckets,
        zhuyahomeSpawn,
        zhuyahomeFloorSpawns,
        zhuyahomeGroundY: bCount * ZHUYAHOME_FLOOR_H,
        zhuyahomeExit: { x: sp.x, z: maxZM },
        zhuyahomeAutoExitBox: {
          minX: minXM - 1.2,
          maxX: maxXM + 1.2,
          minZ: minZM - 1.2,
          maxZ: maxZM - 0.3,
        },
        zhuyahomeDispose: built.dispose,
      };
      // Populate venue-authentic multi-rig GBA East Asian NPCs (zero untinted blonde-shorts clones, zero counter clipping, zero A-pose!)
      const isPrivateHome =
        zhShowcase.id === "villa_pbr" ||
        zhShowcase.id === "villa_glass" ||
        zhShowcase.id === "set_apartment" ||
        zhShowcase.id.startsWith("set_style_");
      if (!isPrivateHome && opts.peopleRig) {
        ensureIndoorVariantRigs();
        const isHkVenue = /香港|尖沙咀|油麻地|旺角|中环|铜锣湾|湾仔|西九龙|九龙|港鐵|警务处|警署/.test(def.name);
        const floorBaseY = bCount * ZHUYAHOME_FLOOR_H;
        // Extract all 1F/ground-hall solid obstacles (counters, consoles, benches, stairs, partition walls)
        const obstacleBoxes = built.colliders.filter((col) => {
          if (col.label?.startsWith("floor_") || col.label === "rooftop_slab") return false;
          const minY = col.cy - col.hy;
          const maxY = col.cy + col.hy;
          return maxY > floorBaseY + 0.16 && minY < floorBaseY + 1.95;
        });
        const placedSpots: { x: number; z: number }[] = [];
        const entryLocalX = zhuyahomeSpawn.x - origin.x;
        const entryLocalZ = zhuyahomeSpawn.z - origin.z;
        const isIndoorSpotClear = (x: number, z: number, pad = 0.56): boolean => {
          if (x < minXM + 0.95 || x > maxXM - 0.95 || z < minZM + 0.95 || z > maxZM - 1.05) return false;
          if (Math.hypot(x - entryLocalX, z - entryLocalZ) < 1.35) return false;
          for (const prev of placedSpots) {
            if (Math.hypot(x - prev.x, z - prev.z) < 1.15) return false;
          }
          for (const ob of obstacleBoxes) {
            const dx = x - ob.cx;
            const dz = z - ob.cz;
            const yaw = ob.yaw ?? 0;
            const cos = Math.cos(-yaw);
            const sin = Math.sin(-yaw);
            const lx = Math.abs(dx * cos - dz * sin);
            const lz = Math.abs(dx * sin + dz * cos);
            if (lx < ob.hx + pad && lz < ob.hz + pad) return false;
          }
          return true;
        };
        const findClearIndoorSpot = (prefX: number, prefZ: number): { x: number; z: number } => {
          const cx = Math.max(minXM + 1.0, Math.min(maxXM - 1.0, prefX));
          const cz = Math.max(minZM + 1.0, Math.min(maxZM - 1.1, prefZ));
          if (isIndoorSpotClear(cx, cz)) return { x: cx, z: cz };
          for (const r of [0.55, 1.05, 1.55, 2.1, 2.7, 3.4, 4.2]) {
            const steps = 16;
            for (let s = 0; s < steps; s++) {
              const ang = (s / steps) * Math.PI * 2;
              const tx = cx + Math.cos(ang) * r;
              const tz = cz + Math.sin(ang) * r;
              if (isIndoorSpotClear(tx, tz)) return { x: tx, z: tz };
            }
          }
          return { x: cx, z: cz };
        };

        const uniformByVenue: Record<string, { shirt: number; pants: number; capColor?: number }> = {
          set_police: isHkVenue
            ? { shirt: 0x6fa4c8, pants: 0x0f172a, capColor: 0x0f172a } // HK Police tactical sky-blue shirt + dark navy duty trousers & peaked cap
            : { shirt: 0x4d7ea8, pants: 0x111827, capColor: 0x111827 }, // Mainland 110 Police sky-blue shirt + dark police trousers & cap
          set_fire: { shirt: 0xb91c1c, pants: 0x172033, capColor: 0xd97706 },
          set_clinic: { shirt: 0xe2f1f8, pants: 0xdbeafe },
          set_courtroom: { shirt: 0x1e293b, pants: 0x0f172a },
          set_bank: { shirt: 0x1e293b, pants: 0x0f172a },
          set_border: { shirt: 0x1e3a5f, pants: 0x0f172a, capColor: 0x0f172a },
          set_casino: { shirt: 0x581c2c, pants: 0x18181b },
          set_airport: { shirt: 0x1e3a5f, pants: 0x0f172a },
          set_hsr: { shirt: 0x1e3a5f, pants: 0x172554, capColor: 0x172554 },
          set_metro: { shirt: 0x1d4ed8, pants: 0x1e293b },
          set_diner: { shirt: 0xb5442e, pants: 0x1f2937 },
          set_teahouse: { shirt: 0x7f4f24, pants: 0x27272a },
          set_hotel: { shirt: 0x292524, pants: 0x18181b },
        };
        const staffStyle = uniformByVenue[zhShowcase.id] ?? { shirt: 0x334155, pants: 0x1e293b };
        const citizenPalette: ReadonlyArray<{
          variant: CharacterVariant;
          gender: "male" | "female";
          shirt: number;
          pants: number;
          hair: number;
          skin: number;
          height: number;
          build: "slim" | "average" | "broad";
          wearable?: { kind: WearableKind; color?: number };
        }> = [
          { variant: "claudia_street", gender: "female", shirt: 0xd97757, pants: 0x1e293b, hair: 0x181412, skin: 0xf0caa3, height: 0.97, build: "slim", wearable: { kind: "tote", color: 0x3f2e24 } },
          { variant: "eric_street", gender: "male", shirt: 0x3b5978, pants: 0x1f242d, hair: 0x121318, skin: 0xdfb186, height: 1.03, build: "average", wearable: { kind: "glasses_smart", color: 0x1e293b } },
          { variant: "asian_girl_street", gender: "female", shirt: 0x64748b, pants: 0x27272a, hair: 0x231a16, skin: 0xf2ccb0, height: 0.95, build: "slim" },
          { variant: "band_man_street", gender: "male", shirt: 0x4b5563, pants: 0x18181b, hair: 0x16171c, skin: 0xd8a578, height: 1.05, build: "broad", wearable: { kind: "backpack", color: 0x27272a } },
          { variant: "senior_auntie", gender: "female", shirt: 0x7c4a58, pants: 0x27272a, hair: 0x2a2422, skin: 0xe2b388, height: 0.94, build: "average" },
        ];

        const venueSeed = hashIndoorSeed(`${def.id}:${zhShowcase.id}`);
        const c1 = citizenPalette[venueSeed % citizenPalette.length]!;
        const c2 = citizenPalette[(venueSeed + 2) % citizenPalette.length]!;

        const crowdSpecs: Array<{
          name: string;
          variant: CharacterVariant;
          gender: "male" | "female";
          prefX: number;
          prefZ: number;
          dir: number;
          shirt: number;
          pants: number;
          hairColor: number;
          skinTone: number;
          height: number;
          build: "slim" | "average" | "broad";
          wearable?: { kind: WearableKind; color?: number };
          canPatrol?: boolean;
          greetPlayer?: boolean;
        }> = zhShowcase.id === "set_police"
          ? [
              {
                name: `${def.id}-duty-sergeant`,
                variant: "asian_commuter",
                gender: "male",
                prefX: -3.35,
                prefZ: 1.85, // Stationed cleanly behind the white reception desk facing incoming citizens
                dir: 0.12,
                shirt: staffStyle.shirt,
                pants: staffStyle.pants,
                hairColor: 0x111216,
                skinTone: 0xe1b287,
                height: 1.02,
                build: "broad",
                wearable: { kind: "cap", color: staffStyle.capColor },
                greetPlayer: true,
              },
              {
                name: `${def.id}-command-inspector`,
                variant: "asian_male_street",
                gender: "male",
                prefX: -2.45,
                prefZ: 0.95, // At the left 110 dispatch command console
                dir: 0.25,
                shirt: isHkVenue ? 0x16243b : staffStyle.shirt,
                pants: staffStyle.pants,
                hairColor: 0x191615,
                skinTone: 0xd9a679,
                height: 1.04,
                build: "average",
                wearable: { kind: "cap", color: staffStyle.capColor },
              },
              {
                name: `${def.id}-duty-officer-female`,
                variant: "carla_street",
                gender: "female",
                prefX: 2.65,
                prefZ: 0.95, // At the right 110 dispatch command console
                dir: -0.28,
                shirt: staffStyle.shirt,
                pants: staffStyle.pants,
                hairColor: 0x151314,
                skinTone: 0xeec6a0,
                height: 0.98,
                build: "slim",
                wearable: { kind: "cap", color: staffStyle.capColor },
                canPatrol: true,
              },
              {
                name: `${def.id}-reporting-citizen-1`,
                variant: c1.variant,
                gender: c1.gender,
                prefX: -1.65,
                prefZ: 3.15, // Standing in the open hall in front of reception
                dir: -1.15,
                shirt: c1.shirt,
                pants: c1.pants,
                hairColor: c1.hair,
                skinTone: c1.skin,
                height: c1.height,
                build: c1.build,
                wearable: c1.wearable,
              },
              {
                name: `${def.id}-waiting-citizen-2`,
                variant: c2.variant,
                gender: c2.gender,
                prefX: 2.15,
                prefZ: 2.55, // Waiting near the right hall seating area
                dir: -0.45,
                shirt: c2.shirt,
                pants: c2.pants,
                hairColor: c2.hair,
                skinTone: c2.skin,
                height: c2.height,
                build: c2.build,
                wearable: c2.wearable,
              },
            ]
          : [
              {
                name: `${def.id}-staff-1`,
                variant: "asian_commuter",
                gender: "male",
                prefX: sp.x - 2.1,
                prefZ: sp.z - 1.7,
                dir: 0.38,
                shirt: staffStyle.shirt,
                pants: staffStyle.pants,
                hairColor: 0x121318,
                skinTone: 0xe2b388,
                height: 1.01,
                build: "average",
                wearable: staffStyle.capColor !== undefined ? { kind: "cap", color: staffStyle.capColor } : undefined,
                greetPlayer: true,
              },
              {
                name: `${def.id}-guest-1`,
                variant: c1.variant,
                gender: c1.gender,
                prefX: sp.x + 2.2,
                prefZ: sp.z - 1.5,
                dir: -0.55,
                shirt: c1.shirt,
                pants: c1.pants,
                hairColor: c1.hair,
                skinTone: c1.skin,
                height: c1.height,
                build: c1.build,
                wearable: c1.wearable,
              },
              {
                name: `${def.id}-guest-2`,
                variant: c2.variant,
                gender: c2.gender,
                prefX: sp.x - 1.7,
                prefZ: sp.z - 3.1,
                dir: 0.22,
                shirt: c2.shirt,
                pants: c2.pants,
                hairColor: c2.hair,
                skinTone: c2.skin,
                height: c2.height,
                build: c2.build,
                wearable: c2.wearable,
                canPatrol: true,
              },
              {
                name: `${def.id}-staff-2`,
                variant: "carla_street",
                gender: "female",
                prefX: sp.x + 1.85,
                prefZ: sp.z - 2.9,
                dir: -0.35,
                shirt: staffStyle.shirt,
                pants: staffStyle.pants,
                hairColor: 0x1a1615,
                skinTone: 0xeec6a0,
                height: 0.97,
                build: "slim",
                wearable: staffStyle.capColor !== undefined ? { kind: "cap", color: staffStyle.capColor } : undefined,
              },
            ];

        const baseRig = opts.peopleRig;
        crowdSpecs.forEach((c, idx) => {
          const spot = findClearIndoorSpot(c.prefX, c.prefZ);
          placedSpots.push(spot);
          let patrolSpanZ = 0;
          if (c.canPatrol) {
            if (isIndoorSpotClear(spot.x, spot.z - 1.1, 0.5) && isIndoorSpotClear(spot.x, spot.z + 1.1, 0.5)) {
              patrolSpanZ = 1.05;
            }
          }
          const actorOpts: CharacterActorOpts = {
            streetPedestrian: true,
            faceSeed: c.name,
            gender: c.gender,
            shirt: c.shirt,
            pants: c.pants,
            hairColor: c.hairColor,
            skinTone: c.skinTone,
            height: c.height,
            build: c.build,
          };
          const mountConfiguredActor = (rigToUse: CharacterRig): CharacterActor => {
            const builtActor = rigToUse.createActor(actorOpts);
            builtActor.group.name = c.name;
            builtActor.group.position.set(spot.x, floorBaseY, spot.z);
            builtActor.setFacing(c.dir);
            builtActor.setState("idle");
            // Advance skeleton mixer immediately so no indoor NPC EVER appears in bind/A-pose on entry!
            builtActor.update(0.28 + idx * 0.41);
            if (c.wearable && builtActor.isGlb) {
              attachWearableToActor(builtActor.group, c.wearable.kind, c.wearable.color);
            }
            builtActor.group.traverse((object: THREE.Object3D) => {
              if (object instanceof THREE.Mesh) object.castShadow = false;
            });
            return builtActor;
          };

          const cachedVariantRig = loadedVariantRigs.get(c.variant);
          const initialActor = mountConfiguredActor(cachedVariantRig ?? baseRig);
          group.add(initialActor.group);
          const personEntry: ActiveRoom["people"][number] = {
            actor: initialActor,
            baseYaw: c.dir,
            phase: idx * 1.37,
            greetPlayer: c.greetPlayer,
            patrol: patrolSpanZ > 0 ? { x: spot.x, z: spot.z, spanZ: patrolSpanZ } : undefined,
          };
          zhRoom.people.push(personEntry);

          if (!cachedVariantRig) {
            void loadCharacterRig(c.variant).then((readyRig) => {
              loadedVariantRigs.set(c.variant, readyRig);
              if (active !== zhRoom || !initialActor.group.parent) return;
              const upgraded = mountConfiguredActor(readyRig);
              upgraded.group.position.copy(initialActor.group.position);
              initialActor.group.removeFromParent();
              initialActor.dispose?.();
              group.add(upgraded.group);
              personEntry.actor = upgraded;
            }).catch(() => {});
          }
        });
      }
      return zhRoom;
    }
    const customWallHex = def.customHomeBlueprint ? new THREE.Color(HOME_STYLE_PRESETS[def.customHomeBlueprint.styleId].wallHex).getHex() : null;
    const wallColor = customWallHex ?? (def.transit ? 0xdae4e9 : def.role === "shop" ? 0xf3e2c8 : def.role === "office" ? 0xdfe6ee : 0xe8e0d0);
    const floorColor = def.transit ? 0x9fadb5 : def.role === "shop" ? 0x9a7b52 : 0xa9a499;
    const shell = buildRoomShell(w, d, h, wallColor, floorColor);
    if (def.transit === "airport") {
      const back = shell.children[2] as THREE.Mesh;
      back.removeFromParent();
      back.geometry.dispose();
      (back.material as THREE.Material).dispose();
      for (const [x, width] of [[-8.05, 7.9], [0, 4.1], [8.05, 7.9]] as const) {
        shell.add(box(width, h, 0.2, wallColor, x, h / 2, -d / 2));
      }
      shell.add(box(w, h - 2.5, 0.2, wallColor, 0, (h + 2.5) / 2, -d / 2));
    } else if (def.customHomeBlueprint) {
      const bpFloor = def.customHomeBlueprint.floor ?? "1F";
      const isVillaBp = def.customHomeBlueprint.floorplanId === "villa_pbr" || def.customHomeBlueprint.floorplanId === "villa_glass";
      const isDualStoryVilla = isVillaBp && bpFloor !== "rooftop";
      const h2 = 3.6;
      const totalH = isDualStoryVilla ? h + h2 : h;
      const t = 0.2;
      // Remove legacy north wall, south door box, and (for dual-story) east/west/ceiling so we build exact 2-story architecture!
      const toRemove = isDualStoryVilla
        ? [shell.children[1], shell.children[2], shell.children[3], shell.children[4], shell.children[5], shell.children[6], shell.children[7], shell.children[8]].filter(Boolean) as THREE.Mesh[]
        : [shell.children[2], shell.children[5], shell.children[6], shell.children[7], shell.children[8]].filter(Boolean) as THREE.Mesh[];
      for (const m of toRemove) {
        m.removeFromParent();
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
      // Clean solid south wall (and full 2-story west/east outer walls + 2F floor slab + 2F roof for villa_pbr!)
      shell.add(box(w, totalH, t, wallColor, 0, totalH / 2, d / 2));
      if (isDualStoryVilla) {
        shell.add(box(t, totalH, d, wallColor, -w / 2, totalH / 2, 0));
        shell.add(box(t, totalH, d, wallColor, w / 2, totalH / 2, 0));
        // 2F Walkable Floor Slab (top surface at EXACT y = h = 3.80m), leaving NE stairwell (x: 4.9..9.0, z: -6.5..-1.95) wide open!
        shell.add(box(13.9, t, d, 0xf5f1e8, -2.05, h - t / 2, 0));
        shell.add(box(4.1, t, 8.45, 0xf5f1e8, 6.95, h - t / 2, 2.275));
        // Full 2F roof ceiling at y = totalH = 7.40m
        shell.add(box(w, t, d, 0xf5f1e8, 0, totalH + t / 2, 0));
      }
      const homeArch = getHomeArchitectureSpec(def.customHomeBlueprint);
      const winCenterX = homeArch.windowCenterX;
      const winW = homeArch.windowW;
      const sillY = 0.72;
      const winTopY = Math.min(h - 0.26, 2.88);
      const leftEdge = winCenterX - winW / 2;
      const rightEdge = winCenterX + winW / 2;
      const leftW = Math.max(0.4, leftEdge - (-w / 2));
      const rightW = Math.max(0.4, (w / 2) - rightEdge);
      // 1F North wall with casement window aperture
      shell.add(box(leftW, h, t, wallColor, -w / 2 + leftW / 2, h / 2, -d / 2));
      shell.add(box(rightW, h, t, wallColor, rightEdge + rightW / 2, h / 2, -d / 2));
      shell.add(box(winW, sillY, t, wallColor, winCenterX, sillY / 2, -d / 2));
      shell.add(box(winW, Math.max(0.2, h - winTopY), t, wallColor, winCenterX, (winTopY + h) / 2, -d / 2));
      // 2F North wall with panoramic 2F bay window aperture (x: -0.2 .. +3.8, y: h+0.72 .. h+2.88)
      if (isDualStoryVilla) {
        const w2Left = -0.2;
        const w2Right = 3.8;
        const w2W = w2Right - w2Left;
        const w2CX = (w2Left + w2Right) / 2;
        const w2LeftW = w2Left - (-w / 2);
        const w2RightW = (w / 2) - w2Right;
        shell.add(box(w2LeftW, h2, t, wallColor, -w / 2 + w2LeftW / 2, h + h2 / 2, -d / 2));
        shell.add(box(w2RightW, h2, t, wallColor, w2Right + w2RightW / 2, h + h2 / 2, -d / 2));
        shell.add(box(w2W, 0.72, t, wallColor, w2CX, h + 0.36, -d / 2));
        shell.add(box(w2W, h2 - 2.88, t, wallColor, w2CX, h + 2.88 + (h2 - 2.88) / 2, -d / 2));
      }
    }
    if (def.role === "home" || def.layout === "cafe" || def.layout === "library" || def.layout === "classroom" || def.layout === "dojo" || def.layout === "teahouse" || def.layout === "apartment" || def.layout === "villaResort" || def.layout === "styleNordic" || def.layout === "styleJapanese" || def.layout === "styleChinese") {
      const floor = shell.children[0] as THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
      floor.material.color.setHex(0xffffff);
      floor.material.map = woodFloor(w, d);
      floor.material.roughness = 0.36;
      floor.material.envMapIntensity = 1.25;
    } else if (def.layout === "hotel" || def.layout === "mall" || def.layout === "officeLobby" || def.layout === "techOffice" || def.layout === "barLounge" || def.layout === "restaurant" || def.layout === "clinic" || def.layout === "cinema" || def.layout === "gym" || def.layout === "ktv" || def.layout === "policeStation" || def.layout === "courthouse" || def.layout === "villaGlass" || def.layout === "styleLuxury" || def.layout === "styleIndustrial" || def.layout === "convenienceStore" || def.layout === "borderPort" || def.layout === "nightMarketDiner" || def.layout === "barberFashion" || def.layout === "carShowroom" || def.layout === "esportsLounge" || def.layout === "bankHall" || def.layout === "undergroundParking" || def.role === "office" || def.role === "lobby") {
      const floor = shell.children[0] as THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
      const isDark = def.layout === "cinema" || def.layout === "hotel" || def.layout === "ktv" || def.layout === "gym" || def.layout === "barLounge" || def.layout === "styleIndustrial" || def.layout === "styleLuxury" || def.layout === "esportsLounge" || def.layout === "undergroundParking" || def.layout === "carShowroom";
      floor.material.color.setHex(0xffffff);
      floor.material.map = marbleFloor(w, d, isDark);
      floor.material.roughness = isDark ? 0.18 : 0.24;
      floor.material.metalness = 0.08;
      floor.material.envMapIntensity = 1.55;
    }
    group.add(shell);
    const { physics } = opts;
    const colliders = shell.children.map((object) => {
      const panel = object as THREE.Mesh<THREE.BoxGeometry>;
      const { width, height, depth } = panel.geometry.parameters;
      const p = panel.position;
      const collider = physics.world.createCollider(
        physics.rapier.ColliderDesc.cuboid(width / 2, height / 2, depth / 2)
          .setTranslation(origin.x + p.x, origin.y + p.y, origin.z + p.z),
      );
      physics.markBuildingCollider(collider);
      return collider;
    });
    let airport: ActiveRoom["airport"] = null;
    let casementWindow: ActiveRoom["casementWindow"] = undefined;
    const swingDoors: ActiveRoom["swingDoors"] = [];
    const people: ActiveRoom["people"] = [];
    if (def.transit === "airport") {
      airport = buildAirportServices({ room: group, physics, origin, colliders, securityOpen: airportStage === "boarding", rig: opts.peopleRig });
      for (const x of [2.58, 3.34, 4.10]) {
        group.add(box(0.66, 0.14, 0.6, 0x367883, x, 0.45, -6.33), box(0.65, 0.46, 0.1, 0x367883, x, 0.69, -6.57));
        group.add(box(0.49, 0.44, 0.3, 0x637783, x, 0.22, -6.35));
        colliders.push(physics.world.createCollider(physics.rapier.ColliderDesc.cuboid(0.33, 0.45, 0.3)
          .setTranslation(origin.x + x, origin.y + 0.45, origin.z - 6.33)));
      }
      const rig = opts.peopleRig;
      if (rig) {
        for (const entry of [
          { name: "值机员 01", x: 3.28, z: 2.05, direction: 0, uniform: 0x21416a },
          { name: "值机员 02", x: 7.32, z: 2.05, direction: 0, uniform: 0x21416a },
          { name: "安检员 01", x: -2.37, z: -0.78, direction: 0, uniform: 0x273746 },
          { name: "安检员 02", x: 5.12, z: -0.82, direction: 0, uniform: 0x273746 },
          { name: "免税店店员", x: -6.9, z: -4.4, direction: 0, uniform: 0x534160 },
          { name: "咖啡店店员", x: 6.6, z: -4.48, direction: 0, uniform: 0x24765a },
          { name: "便利店收银员", x: -6.7, z: -8.24, direction: 0, uniform: 0x316988 },
          { name: "303 登机口地勤", x: -4.26, z: -9.8, direction: 0, uniform: 0x2d506a },
          { name: "304 登机口地勤", x: 2.11, z: -9.8, direction: 0, uniform: 0x2d506a },
          { name: "排队旅客", x: -1.4, z: 3.8, direction: Math.PI, queue: true },
          { name: "候机旅客 01", x: 4.10, z: -6.36, direction: 0, sitting: true },
          { name: "候机旅客 02", x: 2.58, z: -6.36, direction: 0, sitting: true },
          { name: "航站楼保洁", x: 8.48, z: -6.28, direction: 0, patrol: true, uniform: 0x3f7e73 },
        ]) {
          const variantChoice = INDOOR_FULL_TROUSER_VARIANTS[hashIndoorSeed(entry.name) % INDOOR_FULL_TROUSER_VARIANTS.length]!;
          const chosenRig = loadedVariantRigs.get(variantChoice) ?? rig;
          const actor = chosenRig.createActor({
            streetPedestrian: true,
            faceSeed: entry.name,
            shirt: entry.uniform ?? 0x3b5978,
            pants: entry.uniform ? 0x0f172a : 0x1f2937,
            hairColor: 0x14151a,
            skinTone: 0xe3b58a,
          });
          actor.group.name = entry.name;
          actor.group.position.set(entry.x, 0, entry.z);
          actor.setFacing(entry.direction);
          actor.setState(entry.sitting ? "sit" : entry.queue ? "walk" : "idle");
          actor.update(0.24 + (hashIndoorSeed(entry.name) % 7) * 0.13);
          actor.group.traverse((object) => { if (object instanceof THREE.Mesh) object.castShadow = false; });
          group.add(actor.group);
          people.push({ actor, seat: entry.sitting ? new THREE.Vector3(entry.x, 0.58, entry.z) : undefined, queue: entry.queue,
            patrol: entry.patrol ? { x: entry.x, z: entry.z } : undefined });
        }
      }
    } else if (def.transit) {
      const bezel = 0x26414e;
      const blockWalk = (x: number, z: number, width: number, depth: number, height: number) => {
        colliders.push(physics.world.createCollider(physics.rapier.ColliderDesc.cuboid(width / 2, height / 2, depth / 2)
          .setTranslation(origin.x + x, origin.y + height / 2, origin.z + z)));
      };
      for (const lane of [-1, 1]) {
        for (const row of [0.26, 0.04, -0.18]) {
          const z = row * d;
          const x = lane * w * 0.30;
          blockWalk(x, z, 3.08, 0.58, 0.95);
          group.add(box(3.08, 0.16, 0.57, bezel, x, 0.49, z));
          for (const seat of [-1, 0, 1]) {
            group.add(box(0.78, 0.43, 0.10, 0x347884, x + seat * 0.95, 0.73, z - 0.25));
          }
          group.add(box(0.10, 0.51, 0.12, 0x758a95, x - 0.94, 0.25, z), box(0.10, 0.51, 0.12, 0x758a95, x + 0.94, 0.25, z));
        }
      }
      const counterZ = -d / 2 + 3;
      blockWalk(0, counterZ, 4.92, 1.09, 1.21);
      group.add(box(4.8, 1.16, 0.95, 0x426474, 0, 0.58, counterZ));
      group.add(box(4.92, 0.08, 1.09, 0xe5edf0, 0, 1.17, counterZ));
      const information = textSign(def.transit === "metro" ? "购票 · 站台" : "候车厅 · WAITING HALL");
      information.position.set(0, 3.42, counterZ - 0.36);
      information.scale.set(5.4, 1.3, 1);
      group.add(information);
    } else if (def.id === "b1415166820") {
      const plan = elementsCirculation();
      const well = 3.6;
      const slabW = w - well;
      const slabX = -w / 2 + well + slabW / 2;
      const occupy = (x: number, y: number, z: number, width: number, height: number, depth: number) => {
        const collider = physics.world.createCollider(physics.rapier.ColliderDesc.cuboid(width / 2, height / 2, depth / 2)
          .setTranslation(origin.x + x, origin.y + y, origin.z + z));
        physics.markBuildingCollider(collider);
        colliders.push(collider);
      };
      plan.zones.forEach((zone, index) => {
        const x = -6 + index * 3;
        const z = -d / 2 + 2.1;
        group.add(box(2.4, 1.02, 0.72, 0x8d6b4a, x, 0.51, z));
        occupy(x, 0.51, z, 2.4, 1.02, 0.72);
        const sign = textSign(zone);
        sign.name = `圆方${zone}`;
        sign.position.set(x, 1.85, z + 0.4);
        group.add(sign);
      });
      const directory = textSign("GF–L3 金木水火土");
      directory.name = "圆方楼层目录";
      directory.position.set(0, 2.35, d / 2 - 1.35);
      directory.rotation.y = Math.PI;
      group.add(directory);
      const taxi = textSign("GF 的士落客站");
      taxi.name = "圆方地面的士落客站";
      taxi.position.set(4.6, 2.15, d / 2 - 1.35);
      taxi.rotation.y = Math.PI;
      group.add(taxi);
      for (const level of plan.floors) {
        if (level.y > 0) {
          group.add(box(slabW, 0.16, d - 0.8, 0xc8c2b6, slabX, level.y, 0));
          occupy(slabX, level.y, 0, slabW, 0.16, d - 0.8);
          for (const z of [-5.2, 0, 5.2]) {
            group.add(box(0.16, 0.9, 2.2, 0x9aa7a4, -w / 2 + well, level.y + 0.5, z));
            occupy(-w / 2 + well, level.y + 0.5, z, 0.16, 0.9, 2.2);
          }
        }
        const plate = textSign(level.name);
        plate.name = `圆方${level.name}`;
        plate.position.set(w / 2 - 0.35, level.y + 1.7, 0);
        plate.rotation.y = -Math.PI / 2;
        group.add(plate);
      }
      for (const flight of plan.escalators) {
        const front = flight.side < 0 ? 3.4 : -3.4;
        const back = -front;
        const width = 2.2;
        const x = -w / 2 + well / 2;
        const a = [x - width / 2, flight.toY, front];
        const b = [x + width / 2, flight.toY, front];
        const c = [x - width / 2, flight.fromY, back];
        const d = [x + width / 2, flight.fromY, back];
        const collider = physics.world.createCollider(physics.rapier.ColliderDesc.trimesh(
          Float32Array.from([...a, ...b, ...c, ...d]), Uint32Array.of(0, 1, 2, 1, 3, 2),
          physics.rapier.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED,
        ).setTranslation(origin.x, origin.y, origin.z).setFriction(0.82));
        physics.markWalkableSlope(collider);
        colliders.push(collider);
        group.add(box(well - 0.4, 0.16, 2.1, 0xc8c2b6, x, flight.toY, front));
        occupy(x, flight.toY, front, well - 0.4, 0.16, 2.1);
        const ramp = box(width, 0.08, Math.hypot(front - back, flight.toY - flight.fromY), 0x6e7c84, x, (flight.fromY + flight.toY) / 2, 0);
        ramp.name = flight.name;
        ramp.rotation.x = Math.atan2(flight.toY - flight.fromY, front - back);
        group.add(ramp);
      }
    } else if (def.customHomeBlueprint) {
      const bp = def.customHomeBlueprint;
      const st = HOME_STYLE_PRESETS[bp.styleId];
      const wallCol = new THREE.Color(st.wallHex);
      const accentCol = new THREE.Color(st.accentHex);
      const trimCol = new THREE.Color(st.trimHex);
      // Procedural PBR styled floor texture (oak planks / marble tiles / walnut / cement)
      let floorTex: THREE.CanvasTexture | null = null;
      if (typeof document !== "undefined") {
        const fc = document.createElement("canvas");
        fc.width = 256; fc.height = 256;
        const fctx = fc.getContext("2d");
        if (fctx) {
          fctx.fillStyle = st.floorHex;
          fctx.fillRect(0, 0, 256, 256);
          fctx.strokeStyle = st.floorGrainHex;
          fctx.lineWidth = st.floorPattern === "marble" ? 2 : 1.5;
          if (st.floorPattern === "marble") {
            for (let i = 0; i < 256; i += 64) {
              fctx.beginPath(); fctx.moveTo(i, 0); fctx.lineTo(i, 256); fctx.stroke();
              fctx.beginPath(); fctx.moveTo(0, i); fctx.lineTo(256, i); fctx.stroke();
            }
          } else {
            for (let y = 0; y < 256; y += 32) {
              fctx.beginPath(); fctx.moveTo(0, y); fctx.lineTo(256, y); fctx.stroke();
              const xOff = (y / 32) % 2 === 0 ? 128 : 64;
              fctx.beginPath(); fctx.moveTo(xOff, y); fctx.lineTo(xOff, y + 32); fctx.stroke();
            }
          }
          floorTex = new THREE.CanvasTexture(fc);
          floorTex.colorSpace = THREE.SRGBColorSpace;
          floorTex.wrapS = THREE.RepeatWrapping;
          floorTex.wrapT = THREE.RepeatWrapping;
          floorTex.repeat.set(Math.max(2, Math.round(w / 2.2)), Math.max(2, Math.round(d / 2.2)));
        }
      }
      const floorOverlay = new THREE.Mesh(
        new THREE.PlaneGeometry(w - 0.08, d - 0.08),
        new THREE.MeshStandardMaterial({
          color: floorTex ? 0xffffff : new THREE.Color(st.floorHex),
          map: floorTex,
          roughness: st.floorPattern === "marble" ? 0.22 : st.floorPattern === "cement" ? 0.72 : 0.44,
          metalness: st.floorPattern === "marble" ? 0.12 : 0.04,
        }),
      );
      floorOverlay.rotation.x = -Math.PI / 2;
      floorOverlay.position.y = 0.012;
      floorOverlay.receiveShadow = true;
      group.add(floorOverlay);

      // Styled Accent Feature Wall (west, offset +0.14m inward to eliminate outer-wall Z-fighting)
      // + Real Push-Open Dual-Leaf Casement Window (`推开窗`) + Full-Height Floor-to-Ceiling Pleated Curtains!
      const accentWall = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, h - 0.16, d - 0.36),
        new THREE.MeshStandardMaterial({ color: accentCol, roughness: 0.55 }),
      );
      accentWall.position.set(-w / 2 + 0.14, h / 2, 0);
      group.add(accentWall);

      const homeArch = getHomeArchitectureSpec(bp);
      const winCenterX = homeArch.windowCenterX;
      const winW = homeArch.windowW;
      const sillY = 0.72;
      const winTopY = Math.min(h - 0.26, 2.88);
      const winH = winTopY - sillY;
      const winZ = -d / 2;

      // Exterior Bay-View Sky & Distant Horizon Backdrop (visible right through the open window!)
      let skyTex: THREE.CanvasTexture | null = null;
      if (typeof document !== "undefined") {
        const sc = document.createElement("canvas");
        sc.width = 512; sc.height = 256;
        const sctx = sc.getContext("2d");
        if (sctx) {
          const grad = sctx.createLinearGradient(0, 0, 0, 256);
          if (bp.lightingMood === "cinema") {
            grad.addColorStop(0, "#0b192c"); grad.addColorStop(0.55, "#1e3a5f"); grad.addColorStop(1, "#0f172a");
          } else {
            grad.addColorStop(0, "#60a5fa"); grad.addColorStop(0.58, "#bae6fd"); grad.addColorStop(0.84, "#e0f2fe"); grad.addColorStop(1, "#93c5fd");
          }
          sctx.fillStyle = grad;
          sctx.fillRect(0, 0, 512, 256);
          sctx.fillStyle = bp.lightingMood === "cinema" ? "rgba(30,41,59,0.9)" : "rgba(148,163,184,0.38)";
          for (let bx = 18; bx < 494; bx += 28) {
            const bh = 22 + ((bx * 37) % 58);
            sctx.fillRect(bx, 188 - bh, 18, bh);
          }
          sctx.fillStyle = bp.lightingMood === "cinema" ? "#0c2442" : "#38bdf8";
          sctx.globalAlpha = 0.35;
          sctx.fillRect(0, 188, 512, 68);
          skyTex = new THREE.CanvasTexture(sc);
          skyTex.colorSpace = THREE.SRGBColorSpace;
        }
      }
      const skyBackdrop = new THREE.Mesh(
        new THREE.PlaneGeometry(winW + 4.4, winH + 2.4),
        new THREE.MeshBasicMaterial({ map: skyTex, color: skyTex ? 0xffffff : 0xbae6fd }),
      );
      skyBackdrop.position.set(winCenterX, sillY + winH / 2, winZ - 2.4);
      group.add(skyBackdrop);

      // Architectural Outer Window Frame + Marble Windowsill Ledge
      const frameMat = new THREE.MeshStandardMaterial({ color: trimCol, roughness: 0.34, metalness: 0.35 });
      const sillMat = new THREE.MeshStandardMaterial({ color: 0xf1ece4, roughness: 0.26, metalness: 0.08 });
      const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.25, metalness: 0.85 });
      const clearGlassMat = new THREE.MeshPhysicalMaterial({
        color: 0xe0f2fe,
        roughness: 0.06,
        metalness: 0.08,
        transparent: true,
        opacity: 0.22,
        clearcoat: 1.0,
        side: THREE.DoubleSide,
      });
      const sillLedge = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.28, 0.07, 0.34), sillMat);
      sillLedge.position.set(winCenterX, sillY + 0.02, winZ + 0.06);
      group.add(sillLedge);
      const topFrame = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.16, 0.08, 0.24), frameMat);
      topFrame.position.set(winCenterX, winTopY - 0.02, winZ);
      group.add(topFrame);
      for (const sx of [-winW / 2, winW / 2]) {
        const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.08, winH, 0.24), frameMat);
        jamb.position.set(winCenterX + sx, sillY + winH / 2, winZ);
        group.add(jamb);
      }

      // Dual-Leaf Hinged Push-Open Casement Sashes (`推开窗` — swing outward 0° ↔ 68°!)
      const leafW = (winW - 0.10) / 2;
      const leafH = winH - 0.10;
      const buildCasementLeaf = (side: -1 | 1) => {
        const pivot = new THREE.Group();
        pivot.position.set(winCenterX + side * (winW / 2 - 0.05), sillY + 0.05, winZ - 0.04);
        const cx = -side * (leafW / 2);
        const cy = leafH / 2;
        const railT = 0.065;
        const topR = new THREE.Mesh(new THREE.BoxGeometry(leafW, railT, 0.06), frameMat);
        topR.position.set(cx, leafH - railT / 2, 0);
        const botR = new THREE.Mesh(new THREE.BoxGeometry(leafW, railT, 0.06), frameMat);
        botR.position.set(cx, railT / 2, 0);
        const outR = new THREE.Mesh(new THREE.BoxGeometry(railT, leafH, 0.06), frameMat);
        outR.position.set(-side * (railT / 2), cy, 0);
        const inR = new THREE.Mesh(new THREE.BoxGeometry(railT, leafH, 0.06), frameMat);
        inR.position.set(-side * (leafW - railT / 2), cy, 0);
        const midMullion = new THREE.Mesh(new THREE.BoxGeometry(0.036, leafH - railT * 2, 0.04), frameMat);
        midMullion.position.set(cx, cy, 0);
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(leafW - railT * 2, leafH - railT * 2), clearGlassMat);
        pane.position.set(cx, cy, 0);
        const handle = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.16, 0.055), brassMat);
        handle.position.set(-side * (leafW - 0.055), cy - 0.12, 0.055);
        pivot.add(topR, botR, outR, inR, midMullion, pane, handle);
        group.add(pivot);
        return pivot;
      };
      const leftPivot = buildCasementLeaf(-1);
      const rightPivot = buildCasementLeaf(1);

      // Full-Height Ceiling-to-Floor Pleated Linen Curtains (`通顶落地窗帘`, 100% matched to window top!)
      const rodY = Math.min(h - 0.14, winTopY + 0.10);
      const rodW = winW + 0.85;
      const rodMat = new THREE.MeshStandardMaterial({ color: 0x3b332b, roughness: 0.3, metalness: 0.78 });
      const curtainRod = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, rodW, 12), rodMat);
      curtainRod.rotation.z = Math.PI / 2;
      curtainRod.position.set(winCenterX, rodY, winZ + 0.24);
      group.add(curtainRod);
      for (const fx of [-rodW / 2, rodW / 2]) {
        const finial = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), brassMat);
        finial.position.set(winCenterX + fx, rodY, winZ + 0.24);
        group.add(finial);
      }
      const drapeH = rodY - 0.05;
      const drapeW = 0.88;
      const makePleatedCurtain = (side: -1 | 1) => {
        const geo = new THREE.PlaneGeometry(drapeW, drapeH, 24, 2);
        const posAttr = geo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < posAttr.count; i++) {
          const px = posAttr.getX(i);
          const u = (px + drapeW / 2) / drapeW;
          posAttr.setZ(i, Math.sin(u * Math.PI * 10) * 0.042);
        }
        geo.computeVertexNormals();
        const mat = new THREE.MeshStandardMaterial({
          color: bp.styleId === "luxury" ? 0xd6cfc4 : 0xf4efe6,
          roughness: 0.84,
          metalness: 0.02,
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(geo, mat);
        const baseX = winCenterX + side * (winW / 2 + 0.14);
        mesh.position.set(baseX, 0.05 + drapeH / 2, winZ + 0.24);
        group.add(mesh);
        return mesh;
      };
      const leftCurtain = makePleatedCurtain(-1);
      const rightCurtain = makePleatedCurtain(1);
      casementWindow = {
        open: false,
        progress: 0,
        leftPivot,
        rightPivot,
        leftCurtain,
        rightCurtain,
        curtainSpanX: winW / 2 + 0.14,
        winCenterX,
        winCenterZ: winZ + 0.4,
      };

      const ledMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: bp.lightingMood === "daylight" ? 0xe0f2fe : bp.lightingMood === "warm" ? 0xfde68a : 0x38bdf8,
        emissiveIntensity: bp.lightingMood === "cinema" ? 0.85 : 1.35,
      });
      for (const lz of [-d * 0.26, d * 0.26]) {
        const cove = new THREE.Mesh(new THREE.BoxGeometry(w - 1.2, 0.04, 0.14), ledMat);
        cove.position.set(0, h - 0.08, lz);
        group.add(cove);
      }
      // Full-Height Architectural Partition Walls (for dual-story villa 1F/2F, always render 1F partitions at y=0!)
      const isVillaBp = bp.floorplanId === "villa_pbr" || bp.floorplanId === "villa_glass";
      const floorData = isVillaBp && (bp.floor ?? "1F") !== "rooftop"
        ? getEffectiveFloorData({ ...bp, floor: "1F" })
        : getEffectiveFloorData(bp);
      const partMat = new THREE.MeshStandardMaterial({ color: wallCol, roughness: 0.68, metalness: 0.02 });
      const baseTrimMat = new THREE.MeshStandardMaterial({ color: trimCol, roughness: 0.34, metalness: 0.18 });
      // Matching perimeter baseboards along all 4 outer walls so trim is 100% consistent
      const northBase = new THREE.Mesh(new THREE.BoxGeometry(w - 0.2, 0.11, 0.04), baseTrimMat);
      northBase.position.set(0, 0.055, -d / 2 + 0.11);
      const southBase = new THREE.Mesh(new THREE.BoxGeometry(w - 0.2, 0.11, 0.04), baseTrimMat);
      southBase.position.set(0, 0.055, d / 2 - 0.11);
      const westBase = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.11, d - 0.2), baseTrimMat);
      westBase.position.set(-w / 2 + 0.18, 0.055, 0);
      const eastBase = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.11, d - 0.2), baseTrimMat);
      eastBase.position.set(w / 2 - 0.11, 0.055, 0);
      group.add(northBase, southBase, westBase, eastBase);
      for (const part of floorData.partitions) {
        if (!part.enabled) continue;
        const pm = new THREE.Mesh(new THREE.BoxGeometry(part.w, h, part.d), partMat);
        pm.position.set(part.x, h / 2, part.z);
        pm.receiveShadow = true;
        group.add(pm);
        const trim = new THREE.Mesh(new THREE.BoxGeometry(part.w + 0.03, 0.11, part.d + 0.03), baseTrimMat);
        trim.position.set(part.x, 0.055, part.z);
        group.add(trim);
        const crown = new THREE.Mesh(new THREE.BoxGeometry(part.w + 0.03, 0.08, part.d + 0.03), baseTrimMat);
        crown.position.set(part.x, h - 0.04, part.z);
        group.add(crown);
        const col = physics.world.createCollider(
          physics.rapier.ColliderDesc.cuboid(part.w / 2, h / 2, part.d / 2)
            .setTranslation(origin.x + part.x, origin.y + h / 2, origin.z + part.z),
        );
        physics.markBuildingCollider(col);
        colliders.push(col);
      }

      // 1:1 Villa Rich Architectural Details (Corridor Wood Floor, Living Room Area Rug, U-Staircase 1F→2F, Full 2F, Interior Doors, Yard & Detached Garage!)
      if (isVillaBp) {
        const yard = bp.yard ?? { pool: true, garage: true, pergola: true, gardenTrees: true };
        if (floorData.floor === "1F") {
          // Warm honey-oak central corridor runner (走廊) & bright porcelain living/kitchen zones
          const corrFloor = new THREE.Mesh(
            new THREE.PlaneGeometry(w - 0.24, 2.35),
            new THREE.MeshStandardMaterial({ color: 0xdec49e, roughness: 0.42, metalness: 0.04 }),
          );
          corrFloor.rotation.x = -Math.PI / 2;
          corrFloor.position.set(0, 0.022, -1.05);
          corrFloor.receiveShadow = true;
          group.add(corrFloor);

          // Geometric diamond-patterned Living Room Area Rug (客厅地毯)
          let rugTex: THREE.CanvasTexture | null = null;
          if (typeof document !== "undefined") {
            const rc = document.createElement("canvas");
            rc.width = 256; rc.height = 256;
            const rctx = rc.getContext("2d");
            if (rctx) {
              rctx.fillStyle = "#e8d6b9";
              rctx.fillRect(0, 0, 256, 256);
              rctx.fillStyle = "#7c5433";
              for (let gy = 20; gy < 256; gy += 36) {
                for (let gx = 20; gx < 256; gx += 36) {
                  rctx.beginPath();
                  rctx.moveTo(gx, gy - 8);
                  rctx.lineTo(gx + 7, gy);
                  rctx.lineTo(gx, gy + 8);
                  rctx.lineTo(gx - 7, gy);
                  rctx.closePath();
                  rctx.fill();
                }
              }
              rugTex = new THREE.CanvasTexture(rc);
              rugTex.colorSpace = THREE.SRGBColorSpace;
            }
          }
          const livingRug = new THREE.Mesh(
            new THREE.BoxGeometry(homeArch.livingRug?.w ?? 3.4, 0.018, homeArch.livingRug?.d ?? 4.2),
            new THREE.MeshStandardMaterial({ color: rugTex ? new THREE.Color(st.rugHex).lerp(new THREE.Color(0xffffff), 0.55) : new THREE.Color(st.rugHex), map: rugTex, roughness: 0.92 }),
          );
          livingRug.position.set(homeArch.livingRug?.x ?? -4.0, 0.024, homeArch.livingRug?.z ?? 2.8);
          livingRug.receiveShadow = true;
          group.add(livingRug);

          // Architectural Walkable U-Shaped 1F→2F Staircase (y = 0.00m → Mid-Landing 1.90m → 2F Flat Floor 3.80m!)
          const stairMat = new THREE.MeshStandardMaterial({ color: 0xded3c1, roughness: 0.44 });
          const railSteelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.28, metalness: 0.78 });
          // Flight 1 (East side, x=7.92, z=-2.05..-5.05, y=0.00..1.90m)
          for (let st = 0; st < 10; st++) {
            const tread = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.19, 0.31), stairMat);
            tread.position.set(7.92, 0.095 + st * 0.19, -2.20 - st * 0.30);
            tread.receiveShadow = true;
            group.add(tread);
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.92, 8), railSteelMat);
            post.position.set(7.05, 0.56 + st * 0.19, -2.20 - st * 0.30);
            group.add(post);
          }
          // Mid-Landing (x=5.00..8.85, z=-6.35..-5.05, flat at y=1.90m)
          const midLanding = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.16, 1.32), stairMat);
          midLanding.position.set(6.92, 1.82, -5.70);
          midLanding.receiveShadow = true;
          group.add(midLanding);
          // Flight 2 (West side, x=5.90, z=-5.05..-2.05, y=1.90..3.80m — lands FLUSH on 2F floor!)
          for (let st = 0; st < 10; st++) {
            const tread = new THREE.Mesh(new THREE.BoxGeometry(1.70, 0.19, 0.31), stairMat);
            tread.position.set(5.90, 1.995 + st * 0.19, -4.90 + st * 0.30);
            tread.receiveShadow = true;
            group.add(tread);
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.92, 8), railSteelMat);
            post.position.set(6.75, 2.46 + st * 0.19, -4.90 + st * 0.30);
            group.add(post);
          }
          // Angled Steel Handrails for both flights
          const flightLen = Math.hypot(1.90, 3.00);
          const flightSlope = Math.atan2(1.90, 3.00);
          const rail1 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, flightLen), railSteelMat);
          rail1.position.set(7.05, 1.92, -3.55);
          rail1.rotation.x = flightSlope;
          const rail2 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, flightLen), railSteelMat);
          rail2.position.set(6.75, 3.82, -3.55);
          rail2.rotation.x = -flightSlope;
          group.add(rail1, rail2);

          // Exact Walkable Rapier Colliders for Flight 1, Mid-Landing, and Flight 2 (ZERO teleport needed!)
          const f1Ramp = physics.world.createCollider(
            physics.rapier.ColliderDesc.trimesh(
              Float32Array.from([
                7.04, 0.00, -2.05,
                8.82, 0.00, -2.05,
                7.04, 1.90, -5.05,
                8.82, 1.90, -5.05,
              ]),
              Uint32Array.of(0, 1, 2, 1, 3, 2),
              physics.rapier.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED,
            ).setTranslation(origin.x, origin.y, origin.z).setFriction(0.85),
          );
          physics.markWalkableSlope(f1Ramp);
          colliders.push(f1Ramp);
          const midCol = physics.world.createCollider(
            physics.rapier.ColliderDesc.cuboid(1.94, 0.08, 0.68)
              .setTranslation(origin.x + 6.92, origin.y + 1.82, origin.z - 5.70),
          );
          physics.markWalkableSlope(midCol);
          colliders.push(midCol);
          const f2Ramp = physics.world.createCollider(
            physics.rapier.ColliderDesc.trimesh(
              Float32Array.from([
                5.02, 1.90, -5.05,
                6.78, 1.90, -5.05,
                5.02, h, -2.05,
                6.78, h, -2.05,
              ]),
              Uint32Array.of(0, 1, 2, 1, 3, 2),
              physics.rapier.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED,
            ).setTranslation(origin.x, origin.y, origin.z).setFriction(0.85),
          );
          physics.markWalkableSlope(f2Ramp);
          colliders.push(f2Ramp);

          // Warm stairwell lighting + sconce
          const upperLight = new THREE.PointLight(0xfff4d6, 12, 14, 1.8);
          upperLight.position.set(6.9, h + 2.8, -4.0);
          group.add(upperLight);
          const sconce = new THREE.Mesh(
            new THREE.SphereGeometry(0.11, 12, 10),
            new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xf59e0b, emissiveIntensity: 1.6 }),
          );
          sconce.position.set(5.12, 2.35, -4.4);
          group.add(sconce);

          // 5 Architectural Molded Panel Doors with 3D Jambs, Ceiling-Height Lintels & Proximity Auto-Swing!
          const doorPanelMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.34, metalness: 0.05 });
          const doorInsetMat = new THREE.MeshStandardMaterial({ color: 0xe9eef4, roughness: 0.42, metalness: 0.04 });
          const doorCasingMat = new THREE.MeshStandardMaterial({ color: 0xded6c8, roughness: 0.40, metalness: 0.08 });
          const doorHandleMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.22, metalness: 0.88 });
          // Exact 1.05m doorway openings from shared architecture spec
          const doorSpecs = homeArch.interiorDoors;
          const doorW = 1.05;
          const doorH = 2.18;
          for (const [hx, dz, restYaw, openYaw] of doorSpecs) {
            const cx = hx + doorW / 2;
            // Ceiling-height wall header lintel + continuous crown molding above doorway so walls & trim look 100% seamless!
            const lintelH = Math.max(0.2, h - doorH);
            const lintel = new THREE.Mesh(new THREE.BoxGeometry(doorW, lintelH, 0.16), partMat);
            lintel.position.set(cx, doorH + lintelH / 2, dz);
            const lintelCrown = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.04, 0.08, 0.19), baseTrimMat);
            lintelCrown.position.set(cx, h - 0.04, dz);
            group.add(lintel, lintelCrown);
            // 3D Door Jambs & Top Casing Trim
            const jambL = new THREE.Mesh(new THREE.BoxGeometry(0.06, doorH, 0.21), doorCasingMat);
            jambL.position.set(hx + 0.03, doorH / 2, dz);
            const jambR = new THREE.Mesh(new THREE.BoxGeometry(0.06, doorH, 0.21), doorCasingMat);
            jambR.position.set(hx + doorW - 0.03, doorH / 2, dz);
            const jambTop = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.06, 0.07, 0.21), doorCasingMat);
            jambTop.position.set(cx, doorH + 0.01, dz);
            group.add(jambL, jambR, jambTop);

            // Molded 2-panel door leaf mounted on smooth-swinging pivot
            const dPivot = new THREE.Group();
            dPivot.position.set(hx + 0.05, 0, dz);
            dPivot.rotation.y = restYaw;
            const leafW = doorW - 0.10;
            const leaf = new THREE.Mesh(new THREE.BoxGeometry(leafW, doorH - 0.04, 0.048), doorPanelMat);
            leaf.position.set(leafW / 2, (doorH - 0.04) / 2, 0);
            const upperPanel = new THREE.Mesh(new THREE.BoxGeometry(leafW - 0.22, 0.78, 0.056), doorInsetMat);
            upperPanel.position.set(leafW / 2, 1.52, 0);
            const lowerPanel = new THREE.Mesh(new THREE.BoxGeometry(leafW - 0.22, 0.62, 0.056), doorInsetMat);
            lowerPanel.position.set(leafW / 2, 0.56, 0);
            const knob = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.028, 0.11), doorHandleMat);
            knob.position.set(leafW - 0.11, 1.02, 0);
            dPivot.add(leaf, upperPanel, lowerPanel, knob);
            group.add(dPivot);
            swingDoors.push({ pivot: dPivot, x: cx, z: dz, restYaw, openYaw });
          }

          // Modern Color-Block Wall Painting beside TV wall + Sleek White Robot Vacuum (扫地机器人) in Corridor
          const artFrame = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.35, 0.95), railSteelMat);
          artFrame.position.set(-0.32, 1.65, 0.85);
          const artRed = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.72, 0.86), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 }));
          artRed.position.set(-0.33, 1.88, 0.85);
          const artBlue = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.52, 0.42), new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45 }));
          artBlue.position.set(-0.33, 1.28, 1.06);
          group.add(artFrame, artRed, artBlue);

          const vacBody = new THREE.Mesh(
            new THREE.CylinderGeometry(0.18, 0.18, 0.08, 18),
            new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.18, clearcoat: 0.9 }),
          );
          vacBody.position.set(-1.35, 0.045, -0.35);
          const vacLidar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 12), railSteelMat);
          vacLidar.position.set(-1.35, 0.095, -0.35);
          group.add(vacBody, vacLidar);

          // =====================================================================
          // FULL LUXURY 2F FLAT FLOOR AT y = h (3.80m) — DIRECTLY REACHED BY STAIRS!
          // =====================================================================
          const h2 = 3.6;
          const f2Data = getEffectiveFloorData({ ...bp, floor: "2F" });
          // 2F Styled Floor Overlay (West slab + SE slab, leaving NE stairwell open!)
          const f2FloorMat = new THREE.MeshStandardMaterial({
            color: floorTex ? 0xffffff : new THREE.Color(st.floorHex),
            map: floorTex,
            roughness: st.floorPattern === "marble" ? 0.22 : 0.44,
          });
          const f2FloorW = new THREE.Mesh(new THREE.PlaneGeometry(13.86, d - 0.12), f2FloorMat);
          f2FloorW.rotation.x = -Math.PI / 2;
          f2FloorW.position.set(-2.05, h + 0.012, 0);
          f2FloorW.receiveShadow = true;
          const f2FloorSE = new THREE.Mesh(new THREE.PlaneGeometry(4.06, 8.40), f2FloorMat);
          f2FloorSE.rotation.x = -Math.PI / 2;
          f2FloorSE.position.set(6.95, h + 0.012, 2.27);
          f2FloorSE.receiveShadow = true;
          group.add(f2FloorW, f2FloorSE);

          // 2F Master Bath Porcelain Marble Floor Zone (NW corner)
          const bathTile = new THREE.Mesh(
            new THREE.PlaneGeometry(7.2, 4.4),
            new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.20, metalness: 0.08 }),
          );
          bathTile.rotation.x = -Math.PI / 2;
          bathTile.position.set(-5.2, h + 0.02, -4.1);
          bathTile.receiveShadow = true;
          group.add(bathTile);

          // 2F Luxury Rugs (Master Suite, Guest Suite, 2F Lounge)
          const f2RugMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(st.rugHex), roughness: 0.92 });
          for (const [rx, rz, rw, rd] of [[-5.4, 3.1, 4.2, 3.6], [2.8, 3.2, 3.6, 3.2], [1.8, -4.1, 3.2, 2.6]] as const) {
            const rm = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.018, rd), f2RugMat);
            rm.position.set(rx, h + 0.022, rz);
            rm.receiveShadow = true;
            group.add(rm);
          }

          // 2F West Accent Wall + Perimeter Baseboards + Ceiling LED Coves + Warm Lights
          const f2Accent = new THREE.Mesh(new THREE.BoxGeometry(0.06, h2 - 0.16, d - 0.36), new THREE.MeshStandardMaterial({ color: accentCol, roughness: 0.55 }));
          f2Accent.position.set(-w / 2 + 0.14, h + h2 / 2, 0);
          group.add(f2Accent);
          for (const [bx, bz, bw, bd] of [
            [0, -d / 2 + 0.11, w - 0.2, 0.04],
            [0, d / 2 - 0.11, w - 0.2, 0.04],
            [-w / 2 + 0.18, 0, 0.04, d - 0.2],
            [w / 2 - 0.11, 2.25, 0.04, 8.4],
          ] as const) {
            const bb = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.11, bd), baseTrimMat);
            bb.position.set(bx, h + 0.055, bz);
            group.add(bb);
          }
          for (const lz of [-d * 0.26, d * 0.26]) {
            // Stop north 2F ceiling cove before the open NE stairwell (x < 4.4) so no light bar floats across the shaft!
            const coveW = lz < 0 ? w - 5.4 : w - 1.4;
            const coveX = lz < 0 ? -2.0 : 0;
            const cove2 = new THREE.Mesh(new THREE.BoxGeometry(coveW, 0.04, 0.14), ledMat);
            cove2.position.set(coveX, h + h2 - 0.08, lz);
            group.add(cove2);
            const lt2 = new THREE.PointLight(0xfff2e0, 12, Math.max(12, d + w), 2);
            lt2.position.set(coveX, h + h2 - 0.25, lz);
            group.add(lt2);
          }

          // 2F Panoramic North Window Glass + Pleated Floor-to-Ceiling Curtains
          const w2Glass = new THREE.Mesh(new THREE.PlaneGeometry(3.9, 2.12), clearGlassMat);
          w2Glass.position.set(1.8, h + 1.80, -d / 2);
          const w2Sill = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.07, 0.32), sillMat);
          w2Sill.position.set(1.8, h + 0.74, -d / 2 + 0.06);
          const w2Rod = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 4.8, 12), rodMat);
          w2Rod.rotation.z = Math.PI / 2;
          w2Rod.position.set(1.8, h + h2 - 0.22, -d / 2 + 0.24);
          group.add(w2Glass, w2Sill, w2Rod);
          for (const side of [-1, 1] as const) {
            const c2 = new THREE.Mesh(
              new THREE.PlaneGeometry(0.9, h2 - 0.28),
              new THREE.MeshStandardMaterial({ color: bp.styleId === "luxury" ? 0xd6cfc4 : 0xf4efe6, roughness: 0.85, side: THREE.DoubleSide }),
            );
            c2.position.set(1.8 + side * 2.15, h + (h2 - 0.28) / 2 + 0.04, -d / 2 + 0.24);
            group.add(c2);
          }

          // 2F Full-Height Partition Walls + Baseboards + Crown Molding + Rapier Colliders
          for (const p2 of f2Data.partitions) {
            if (!p2.enabled) continue;
            const pm2 = new THREE.Mesh(new THREE.BoxGeometry(p2.w, h2, p2.d), partMat);
            pm2.position.set(p2.x, h + h2 / 2, p2.z);
            pm2.receiveShadow = true;
            const tr2 = new THREE.Mesh(new THREE.BoxGeometry(p2.w + 0.03, 0.11, p2.d + 0.03), baseTrimMat);
            tr2.position.set(p2.x, h + 0.055, p2.z);
            const cr2 = new THREE.Mesh(new THREE.BoxGeometry(p2.w + 0.03, 0.08, p2.d + 0.03), baseTrimMat);
            cr2.position.set(p2.x, h + h2 - 0.04, p2.z);
            group.add(pm2, tr2, cr2);
            const col2 = physics.world.createCollider(
              physics.rapier.ColliderDesc.cuboid(p2.w / 2, h2 / 2, p2.d / 2)
                .setTranslation(origin.x + p2.x, origin.y + h + h2 / 2, origin.z + p2.z),
            );
            physics.markBuildingCollider(col2);
            colliders.push(col2);
          }

          // 2F Molded Panel Doors: Master Bath (-3.20..-2.15) & Guest Bedroom (-0.85..+0.20) at z = -1.6!
          for (const [hx2, dz2] of [[-3.20, -1.6], [-0.85, -1.6]] as const) {
            const cx2 = hx2 + doorW / 2;
            const lintel2H = Math.max(0.2, h2 - doorH);
            const lintel2 = new THREE.Mesh(new THREE.BoxGeometry(doorW, lintel2H, 0.16), partMat);
            lintel2.position.set(cx2, h + doorH + lintel2H / 2, dz2);
            const cr2 = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.04, 0.08, 0.19), baseTrimMat);
            cr2.position.set(cx2, h + h2 - 0.04, dz2);
            const jL2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, doorH, 0.21), doorCasingMat);
            jL2.position.set(hx2 + 0.03, h + doorH / 2, dz2);
            const jR2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, doorH, 0.21), doorCasingMat);
            jR2.position.set(hx2 + doorW - 0.03, h + doorH / 2, dz2);
            const jT2 = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.06, 0.07, 0.21), doorCasingMat);
            jT2.position.set(cx2, h + doorH + 0.01, dz2);
            const dp2 = new THREE.Group();
            dp2.position.set(hx2 + 0.05, h, dz2);
            dp2.rotation.y = -0.32;
            const lw2 = doorW - 0.10;
            const lf2 = new THREE.Mesh(new THREE.BoxGeometry(lw2, doorH - 0.04, 0.048), doorPanelMat);
            lf2.position.set(lw2 / 2, (doorH - 0.04) / 2, 0);
            const kn2 = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.028, 0.11), doorHandleMat);
            kn2.position.set(lw2 - 0.11, 1.02, 0);
            dp2.add(lf2, kn2);
            group.add(lintel2, cr2, jL2, jR2, jT2, dp2);
            swingDoors.push({ pivot: dp2, x: cx2, z: dz2, restYaw: -0.32, openYaw: -1.32 });
          }

          // 2F Frameless Glass Stairwell Safety Balustrade (South-East edge x: 6.85..8.90, z = -1.98 — leaves Flight 2 exit x: 5.05..6.75 WIDE OPEN!)
          const balGlass = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.05, 0.05), clearGlassMat);
          balGlass.position.set(7.88, h + 0.54, -1.98);
          const balTop = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.05, 0.07), railSteelMat);
          balTop.position.set(7.88, h + 1.08, -1.98);
          group.add(balGlass, balTop);
          const balCol = physics.world.createCollider(
            physics.rapier.ColliderDesc.cuboid(1.04, 0.55, 0.06)
              .setTranslation(origin.x + 7.88, origin.y + h + 0.55, origin.z - 1.98),
          );
          colliders.push(balCol);
        } else if (floorData.floor === "rooftop") {
          // Open-Air Rooftop Terrace: hide ceiling, add frameless glass balustrade + walnut pergola!
          const ceilingMesh = shell.children[1] as THREE.Mesh | undefined;
          if (ceilingMesh) ceilingMesh.visible = false;
          const pergMat = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.45 });
          for (const [px, pz] of [[2.8, -2.0], [8.0, -2.0], [2.8, 5.2], [8.0, 5.2]] as const) {
            const col = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.1, 0.18), pergMat);
            col.position.set(px, 1.55, pz);
            group.add(col);
          }
          for (let bz = -2.0; bz <= 5.2; bz += 0.65) {
            const slat = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.10, 0.12), pergMat);
            slat.position.set(5.4, 3.12, bz);
            group.add(slat);
          }
        }

        // Full 3D Landscaped Villa Courtyard (院子景观) + Infinity Pool + Detached Double Garage (独立车库) visible outside!
        const yardGroup = new THREE.Group();
        const lawn = new THREE.Mesh(
          new THREE.PlaneGeometry(52, 42),
          new THREE.MeshStandardMaterial({ color: 0x4d7c46, roughness: 0.92 }),
        );
        lawn.rotation.x = -Math.PI / 2;
        lawn.position.set(-2.5, -0.06, -1.0);
        yardGroup.add(lawn);
        // Stone patio deck around villa
        const patio = new THREE.Mesh(
          new THREE.BoxGeometry(w + 4.4, 0.08, d + 4.4),
          new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.65 }),
        );
        patio.position.set(0, -0.03, 0);
        yardGroup.add(patio);
        // Infinity Swimming Pool (恒温无边泳池 — synced with HomeStudio3DViewer!)
        if (yard.pool) {
          const pool = homeArch.yard.pool;
          const poolDeck = new THREE.Mesh(
            new THREE.BoxGeometry(pool.deckW, 0.12, pool.deckD),
            new THREE.MeshStandardMaterial({ color: 0xa47551, roughness: 0.58 }),
          );
          poolDeck.position.set(pool.x, -0.02, pool.z);
          const poolWater = new THREE.Mesh(
            new THREE.PlaneGeometry(pool.waterW, pool.waterD),
            new THREE.MeshPhysicalMaterial({ color: 0x06b6d4, roughness: 0.08, metalness: 0.1, clearcoat: 1.0, transparent: true, opacity: 0.88 }),
          );
          poolWater.rotation.x = -Math.PI / 2;
          poolWater.position.set(pool.x, 0.055, pool.z);
          yardGroup.add(poolDeck, poolWater);
        }
        // Garden Pergola Pavilion (庭院胡桃木凉亭 — synced with HomeStudio3DViewer!)
        if (yard.pergola) {
          const pg = homeArch.yard.pergola;
          const half = pg.size / 2 - 0.3;
          const pergMat = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.45 });
          const deck = new THREE.Mesh(new THREE.BoxGeometry(pg.size, 0.12, pg.size), pergMat);
          deck.position.set(pg.x, 0.0, pg.z);
          yardGroup.add(deck);
          for (const [cx, cz] of [[-half, -half], [half, -half], [-half, half], [half, half]] as const) {
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.8, 0.16), pergMat);
            post.position.set(pg.x + cx, 1.4, pg.z + cz);
            yardGroup.add(post);
          }
          for (let s = -half; s <= half; s += 0.6) {
            const slat = new THREE.Mesh(new THREE.BoxGeometry(pg.size, 0.09, 0.12), pergMat);
            slat.position.set(pg.x, 2.85, pg.z + s);
            yardGroup.add(slat);
          }
        }
        // Detached Double Garage (独立车库 — synced with HomeStudio3DViewer!)
        if (yard.garage) {
          const gar = homeArch.yard.garage;
          const garStucco = new THREE.MeshStandardMaterial({ color: 0xf1ece4, roughness: 0.62 });
          const garDoorMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.36, metalness: 0.45 });
          const gx = gar.x;
          const gz = gar.z;
          const gFloor = new THREE.Mesh(new THREE.BoxGeometry(gar.w, 0.12, gar.d), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.72 }));
          gFloor.position.set(gx, 0.0, gz);
          const gBack = new THREE.Mesh(new THREE.BoxGeometry(gar.w, 3.1, 0.22), garStucco);
          gBack.position.set(gx, 1.55, gz - gar.d / 2 + 0.1);
          const gLeft = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.1, gar.d), garStucco);
          gLeft.position.set(gx - gar.w / 2 + 0.1, 1.55, gz);
          const gRight = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.1, gar.d), garStucco);
          gRight.position.set(gx + gar.w / 2 - 0.1, 1.55, gz);
          const gRoof = new THREE.Mesh(new THREE.BoxGeometry(gar.w + 0.3, 0.18, gar.d + 0.3), garStucco);
          gRoof.position.set(gx, 3.15, gz);
          const gShutter = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.65, 0.14), garDoorMat);
          gShutter.position.set(gx, 2.72, gz + gar.d / 2 - 0.05);
          yardGroup.add(gFloor, gBack, gLeft, gRight, gRoof, gShutter);
        }
        // Garden trees are loaded as real PBR GLB trees (old_olive_tree.glb / gba-banyan.glb) in loadFurniture — zero low-poly spheres!
        group.add(yardGroup);
      }

      // Studio-grade PBR Wall-Mounted Smart Water Heater (壁挂智能恒温热水器) on bathroom wall
      const whGroup = new THREE.Group();
      if (bp.floorplanId === "villa_pbr" && floorData.floor === "1F") {
        whGroup.position.set(-0.56, 2.08, -4.2);
      } else {
        whGroup.position.set(w / 2 - 0.24, 2.08, d * 0.28);
      }
      const whBodyMat = new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.16, metalness: 0.08, clearcoat: 0.92 });
      const whTank = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.42, 10, 18), whBodyMat);
      whTank.rotation.x = Math.PI / 2;
      const whTrimMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.24, metalness: 0.65 });
      const whPanel = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.24), whTrimMat);
      whPanel.position.set(-0.185, -0.02, 0);
      const whLedMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.5, roughness: 0.15 });
      const whLed = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.06, 0.12), whLedMat);
      whLed.position.set(-0.20, -0.02, 0);
      const pipeChrome = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.18, metalness: 0.92 });
      const hotRing = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 });
      const coldRing = new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.35 });
      for (const [pz, ringMat] of [[-0.08, hotRing], [0.08, coldRing]] as const) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.36, 10), pipeChrome);
        pipe.position.set(-0.04, -0.34, pz);
        const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.035, 10), ringMat);
        valve.position.set(-0.04, -0.22, pz);
        whGroup.add(pipe, valve);
      }
      whGroup.add(whTank, whPanel, whLed);
      group.add(whGroup);

      // Initial rough furniture colliders are replaced with exact loaded-GLB Box3 colliders in loadRoomModel
      // so the player capsule NEVER clips into modular sofas, coffee tables, beds, or cabinets!
      // Living Area Rug — only add fallback rug when floorplan doesn't already have its dedicated livingRug!
      if (!homeArch.livingRug) {
        const rugAnchor = floorData.items.find((it) => it.itemId === "coffeeTable") ?? floorData.items.find((it) => it.itemId === "sofa");
        const rug = new THREE.Mesh(
          new THREE.BoxGeometry(4.0, 0.02, 2.8),
          new THREE.MeshStandardMaterial({ color: new THREE.Color(st.rugHex), roughness: 0.92 }),
        );
        rug.position.set(rugAnchor ? rugAnchor.x : -w * 0.18, 0.02, rugAnchor ? rugAnchor.z + 0.25 : d * 0.14);
        group.add(rug);
      }
      // Mood Lighting
      const moodColor = bp.lightingMood === "daylight" ? 0xf0f9ff : bp.lightingMood === "warm" ? 0xffedd5 : 0x93c5fd;
      const moodIntensity = bp.lightingMood === "cinema" ? 1.45 : 2.55;
      const roomLight = new THREE.PointLight(moodColor, moodIntensity, Math.max(w, d) * 1.4, 1.2);
      roomLight.position.set(0, h - 0.35, 0);
      group.add(roomLight);
    } else if (def.layout) {
      const rendered = placeCommercialInterior(def.layout, w, d);
      group.add(rendered.mesh);
      for (const fixture of rendered.obstacles) colliders.push(physics.world.createCollider(
        physics.rapier.ColliderDesc.cuboid(fixture.w / 2, fixture.h / 2, fixture.d / 2)
          .setTranslation(origin.x + fixture.x, origin.y + fixture.h / 2, origin.z + fixture.z),
      ));
    } else {
      group.add(def.role === "shop" ? shopFurniture(w, d)
        : def.role === "office" ? officeFurniture(w, d, def.name)
        : def.role === "home" ? homeFurniture(w, d, h)
        : lobbyFurniture(w, d));
    }
    if (def.role === "home" && !def.customHomeBlueprint) {
      const divider = (x: number, z: number, width: number, depth: number, height: number, base = 0) => {
        group.add(box(width, height, depth, 0xe5e1d3, x, base + height / 2, z));
        const collider = physics.world.createCollider(physics.rapier.ColliderDesc.cuboid(width / 2, height / 2, depth / 2)
          .setTranslation(origin.x + x, origin.y + base + height / 2, origin.z + z));
        physics.markBuildingCollider(collider);
        colliders.push(collider);
      };
      divider(6.23, 1.45, 3.27, 0.13, h);
      divider(4.6, 2.34, 0.14, 1.77, h);
      divider(4.6, 4.95, 0.14, 1.08, h);
      divider(4.6, 3.82, 0.14, 1.19, h - 2.13, 2.13);
      group.add(box(3.23, 0.02, 3.91, 0xa7b6b8, 6.29, 0.014, 3.46));
      group.add(box(2.85, 0.06, 0.58, 0xc0c5c7, 6.25, 2.84, 3.6));
      group.add(box(0.21, 0.018, 1.19, 0x8e9d9f, 4.6, 0.021, 3.82));
      colliders.push(physics.world.createCollider(physics.rapier.ColliderDesc.cuboid(2.37, 0.45, 0.35)
        .setTranslation(origin.x + 4.53, origin.y + 0.45, origin.z - d / 2 + 0.62)));
    }
    if (def.role === "office" || def.role === "lobby") {
      const columns = Math.ceil(w / 1.2);
      const rows = Math.ceil(d / 1.2);
      const seams = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.005, 1), mat(0x827b70), columns + rows - 2);
      seams.receiveShadow = true;
      const matrix = new THREE.Matrix4();
      let index = 0;
      for (let column = 1; column < columns; column++) {
        matrix.makeScale(0.016, 1, d).setPosition(-w / 2 + column * (w / columns), 0.004, 0);
        seams.setMatrixAt(index++, matrix);
      }
      for (let row = 1; row < rows; row++) {
        matrix.makeScale(w, 1, 0.016).setPosition(0, 0.004, -d / 2 + row * (d / rows));
        seams.setMatrixAt(index++, matrix);
      }
      group.add(seams);
    }
    if (def.customHomeBlueprint) {
      const matX = getHomeArchitectureSpec(def.customHomeBlueprint).entryDoorX;
      group.add(box(1.5, 0.02, 0.72, 0x646f68, matX, 0.015, d / 2 - 0.55));
    } else {
      const sign = textSign(def.name);
      sign.scale.set(2.2, 0.72, 1);
      sign.position.set(0, 2.65, d / 2 - 0.13);
      sign.rotation.y = Math.PI;
      group.add(sign, box(1.8, 0.03, 0.9, 0x646f68, 0, 0.015, d / 2 - 0.7));
    }
    for (const z of [-d / 4, d / 4]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(Math.min(2.8, w / 3), 0.065, 0.62), new THREE.MeshBasicMaterial({ color: 0xe6e2d8 }));
      panel.position.set(0, h - 0.06, z);
      const light = new THREE.PointLight(0xfff2e0, def.role === "home" ? 11 : 14, Math.max(12, d + w), 2);
      light.position.set(0, h - 0.19, z);
      group.add(panel, light);
    }
    opts.scene.add(group);
    return { def, group, colliders, furnitureColliders: [], scheduled: new Set(), models: new Map(), estimatedBytes: 0, triangles: 0, airport, metro: null, people, roleActors: [], casementWindow, swingDoors };
  }

  function releaseRoom() {
    if (!active) return;
    const { group, colliders, furnitureColliders, metro, airport, models, people, zhuyahomeDispose } = active;
    active = null;
    for (const collider of colliders) opts.physics.world.removeCollider(collider, true);
    for (const collider of furnitureColliders) opts.physics.world.removeCollider(collider, true);
    for (const { actor } of people) { actor.group.removeFromParent(); actor.dispose(); }
    metro?.dispose();
    airport?.dispose();
    opts.scene.remove(group);
    if (zhuyahomeDispose) {
      zhuyahomeDispose();
    } else {
      disposeObject(group);
    }
    group.clear();
    models.clear();
  }

  function updateFurniture(room: ActiveRoom) {
    room.group.traverse((object) => {
      const id = object.userData.ownedFurniture ?? (object.name.startsWith("furn:") ? object.name.slice(5) : null);
      if (id) object.visible = furnished.has(id);
    });
    updateFurnitureCollisions(room);
  }

  function updateFurnitureCollisions(room: ActiveRoom) {
    if (room.def.role !== "home" && room.def.layout !== "cafe" && room.def.layout !== "library" && room.def.layout !== "officeLobby") return;
    const { physics } = opts;
    for (const collider of room.furnitureColliders) physics.world.removeCollider(collider, false);
    room.furnitureColliders.length = 0;
    const boxes = new Map<string, THREE.Box3>();
    room.group.traverseVisible((object) => {
      if (!/^(furn:(sofa|bed|dining|plant)|home:(vanity|toilet|tv-console)|(?:cafe-table|library-table|office-seat|office-table):\d+)$/.test(object.name)) return;
      const bounds = new THREE.Box3().setFromObject(object);
      const aggregate = boxes.get(object.name);
      if (aggregate) aggregate.union(bounds);
      else if (!bounds.isEmpty()) boxes.set(object.name, bounds);
    });
    for (const bounds of boxes.values()) {
      const position = bounds.getCenter(new THREE.Vector3());
      const half = bounds.getSize(new THREE.Vector3()).multiplyScalar(0.5);
      if (Math.min(half.x, half.y, half.z) < 0.045) continue;
      room.furnitureColliders.push(physics.world.createCollider(
        physics.rapier.ColliderDesc.cuboid(half.x, half.y, half.z).setTranslation(position.x, position.y, position.z),
      ));
    }
  }

  const loadRoomModel = (
    room: ActiveRoom,
    url: string,
    fallbackName: string,
    placement: { x: number; z: number; width: number; depth: number; height: number; y?: number; yaw?: number; owned?: string; role?: RoleActorKind },
  ) => {
    const owned = placement.owned ?? (fallbackName.startsWith("furn:") ? fallbackName.slice(5) : null);
    if (room.scheduled.has(fallbackName) || (owned && !furnished.has(owned))) return;
    room.scheduled.add(fallbackName);
    assetQueue = assetQueue.then(async () => {
      if (active !== room) return;
      if (owned && !furnished.has(owned)) { room.scheduled.delete(fallbackName); return; }

      let asset = room.models.get(url);
      if (!asset) {
        const gltf = await roomModelLoader.loadAsync(url);
        const { scene } = gltf;
        if (url === DETAILED_SEDAN_URL) simplifyVehicleGlass(scene);
        scene.name = fallbackName;
        limitFurnitureMipSize(scene, 512);
        let cost = modelCost(scene);
        const isRoleActor = Boolean(placement.role);
        const maxRoomBytes = room.def.customHomeBlueprint ? 512 * 1024 * 1024 : MAX_ROOM_FURNITURE_BYTES;
        const maxRoomTris = room.def.customHomeBlueprint ? 12_000_000 : MAX_ROOM_FURNITURE_TRIANGLES;
        if (!isRoleActor) {
          if (room.estimatedBytes + cost.bytes > maxRoomBytes) {
            limitFurnitureMipSize(scene, 256);
            cost = modelCost(scene);
          }
          if (active !== room || room.estimatedBytes + cost.bytes > maxRoomBytes ||
            room.triangles + cost.triangles > maxRoomTris) {
            disposeObject(scene);
            return;
          }
        }
        let skinned = false;
        scene.traverse((object) => {
          const mesh = object as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.receiveShadow = true;
            if (isRoleActor) mesh.frustumCulled = false;
          }
          if ((object as THREE.SkinnedMesh).isSkinnedMesh) {
            skinned = true;
            object.frustumCulled = false;
          }
        });
        if (opts.warmObject) await new Promise<void>((ready) => opts.warmObject!(scene, ready));
        if (active !== room) { disposeObject(scene); return; }
        asset = { scene, triangles: cost.triangles, animations: gltf.animations, skinned };
        room.models.set(url, asset);
        if (!isRoleActor) room.estimatedBytes += cost.bytes;
      }

      const maxRoomTrisCheck = room.def.customHomeBlueprint ? 12_000_000 : MAX_ROOM_FURNITURE_TRIANGLES;
      if (!placement.role && room.triangles + asset.triangles > maxRoomTrisCheck) return;
      const model = asset.skinned ? cloneSkinned(asset.scene) : asset.scene.clone(true);
      model.traverse((object) => {
        if ((object as THREE.Mesh).isMesh && (placement.role || asset!.skinned)) {
          object.frustumCulled = false;
        }
      });
      model.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      const factor = placement.role
        ? placement.height / Math.max(size.y, 0.05)
        : computeHomeFurnitureScale(size, placement.width, placement.depth, placement.height);
      const center = bounds.getCenter(new THREE.Vector3());
      const normalized = new THREE.Group();
      normalized.add(model);
      normalized.scale.setScalar(factor);
      normalized.position.set(-center.x * factor, -bounds.min.y * factor, -center.z * factor);
      const wrapper = new THREE.Group();
      wrapper.name = fallbackName;
      wrapper.userData.ownedFurniture = owned;
      wrapper.visible = !owned || furnished.has(owned);
      wrapper.position.set(placement.x, placement.y ?? 0, placement.z);
      wrapper.rotation.y = placement.yaw ?? 0;
      wrapper.add(normalized);
      if (placement.role) {
        let mixer: THREE.AnimationMixer | undefined;
        const nativeClip = asset.animations?.find((c) => c.duration > 0.25 && !/a-?pose|t-?pose/i.test(c.name));
        if (nativeClip) {
          // Strip root/pelvis translation tracks so Sketchfab/UE4 cm-scale motion clips never launch the character away!
          const inPlaceTracks = nativeClip.tracks.filter((tr) => !/(root|hips|pelvis)[^.]*\.position$/i.test(tr.name));
          const safeClip = inPlaceTracks.length > 0
            ? new THREE.AnimationClip(nativeClip.name, nativeClip.duration, inPlaceTracks)
            : nativeClip;
          mixer = new THREE.AnimationMixer(model);
          const act = mixer.clipAction(safeClip);
          act.timeScale = 0.85;
          act.play();
        }
        room.roleActors.push({
          wrapper,
          role: placement.role,
          baseYaw: placement.yaw ?? 0,
          baseY: placement.y ?? 0,
          phase: (placement.x * 1.7 + placement.z * 2.3) % (Math.PI * 2),
          mixer,
        });
      }
      const replaced: THREE.Object3D[] = [];
      room.group.traverse((object) => {
        if (object.name === fallbackName) replaced.push(object);
      });
      for (const object of replaced) {
        object.removeFromParent();
        disposeObject(object);
      }
      model.name = "furniture-model";
      room.group.add(wrapper);
      room.triangles += asset.triangles;
      // Create exact Rapier collider matching the ACTUAL loaded GLB bounds for all custom-home floor furniture (1F & 2F)!
      const floorBaseY = fallbackName.startsWith("custom-home:2f:") ? room.def.size.h : 0;
      const localMountY = (placement.y ?? 0) - floorBaseY;
      if (
        room.def.customHomeBlueprint &&
        fallbackName.startsWith("custom-home:") &&
        !fallbackName.includes("arch-door") &&
        !fallbackName.includes("yard-tree") &&
        !fallbackName.includes("garage-") &&
        localMountY < 0.45
      ) {
        wrapper.updateMatrixWorld(true);
        const exactBox = new THREE.Box3().setFromObject(wrapper);
        const exactSize = exactBox.getSize(new THREE.Vector3());
        const exactCenter = exactBox.getCenter(new THREE.Vector3());
        if (exactSize.x > 0.15 && exactSize.z > 0.15 && exactSize.y > 0.12) {
          const col = opts.physics.world.createCollider(
            opts.physics.rapier.ColliderDesc.cuboid(
              Math.max(0.18, exactSize.x * 0.48),
              Math.max(0.22, exactSize.y * 0.5),
              Math.max(0.18, exactSize.z * 0.48),
            ).setTranslation(exactCenter.x, exactCenter.y, exactCenter.z),
          );
          room.colliders.push(col);
        }
      }
      updateFurnitureCollisions(room);
    }).catch((error: unknown) => console.warn(`[world2] interior asset unavailable: ${url}`, error));
  };

  function loadFurniture(room: ActiveRoom) {
    if (room.def.transit) return;
    if (room.def.customHomeBlueprint) {
      const catMap = new Map(HOME_FURNITURE_CATALOG.map((c) => [c.id, c]));
      const { h } = room.def.size;
      const floorData = getEffectiveFloorData(room.def.customHomeBlueprint);
      const homeArch = getHomeArchitectureSpec(room.def.customHomeBlueprint);
      // Load real designer-home architectural entry door & ALL 1F + 2F indoor furniture FIRST (before yard trees/garage)
      // so every indoor room on both 1F and 2F is 100% furnished immediately!
      loadRoomModel(room, "./models/world/interiors/blender-designed/door.glb", "custom-home:arch-door", {
        x: homeArch.entryDoorX,
        z: homeArch.entryDoorZ - 0.14,
        width: 1.45,
        depth: 0.42,
        height: Math.min(2.45, h - 0.35),
        yaw: Math.PI,
      });
      const isVillaBp = room.def.customHomeBlueprint.floorplanId === "villa_pbr" || room.def.customHomeBlueprint.floorplanId === "villa_glass";
      const isDualStoryVilla = isVillaBp && (room.def.customHomeBlueprint.floor ?? "1F") !== "rooftop";
      const baseFloorItems = isDualStoryVilla
        ? getEffectiveFloorData({ ...room.def.customHomeBlueprint, floor: "1F" }).items
        : floorData.items;
      for (const it of baseFloorItems) {
        const meta = catMap.get(it.itemId);
        if (!meta) continue;
        loadRoomModel(room, meta.glbUrl, `custom-home:${it.uid}`, {
          x: it.x,
          y: meta.y ?? 0,
          z: it.z,
          width: meta.w,
          depth: meta.d,
          height: meta.h,
          yaw: (it.yawDeg * Math.PI) / 180,
        });
      }
      if (isDualStoryVilla) {
        const f2Items = getEffectiveFloorData({ ...room.def.customHomeBlueprint, floor: "2F" }).items;
        for (const it of f2Items) {
          const meta = catMap.get(it.itemId);
          if (!meta) continue;
          loadRoomModel(room, meta.glbUrl, `custom-home:2f:${it.uid}`, {
            x: it.x,
            y: h + (meta.y ?? 0),
            z: it.z,
            width: meta.w,
            depth: meta.d,
            height: meta.h,
            yaw: (it.yawDeg * Math.PI) / 180,
          });
        }
      }
      // Outdoor garage vehicles & yard trees load after indoor rooms are populated
      if (isVillaBp) {
        const yard = room.def.customHomeBlueprint.yard ?? { pool: true, garage: true, pergola: true, gardenTrees: true };
        if (yard.garage) {
          const gar = homeArch.yard.garage;
          loadRoomModel(room, "./models/vehicles/graphite-sedan-street.glb", "custom-home:garage-car", {
            x: gar.carX, y: 0.06, z: gar.z, width: 2.0, depth: 4.4, height: 1.45, yaw: 0,
          });
          loadRoomModel(room, "./models/vehicles/sport-touring-motorcycle-street.glb", "custom-home:garage-moto", {
            x: gar.motoX, y: 0.06, z: gar.z, width: 0.95, depth: 2.3, height: 1.22, yaw: 0,
          });
        }
        if (yard.gardenTrees) {
          homeArch.yard.trees.forEach(([tx, tz, sc], idx) => {
            loadRoomModel(
              room,
              idx % 2 === 0 ? "./models/world/vegetation/old_olive_tree.glb" : "./models/world/vegetation/gba-banyan.glb",
              `custom-home:yard-tree:${idx}`,
              { x: tx, y: -0.04, z: tz, width: 3.4 * sc, depth: 3.4 * sc, height: 4.2 * sc, yaw: idx * 1.1 },
            );
          });
        }
      }
      return;
    }
    if (room.def.layout) {
      if (room.def.layout === "cafe") {
        const rearZ = -room.def.size.d / 2;
        loadRoomModel(room, ROOM_MODELS.barCounterWood, "cafe-bar:0", { x: 0.6, z: rearZ + 1.65, width: 3.8, depth: 2.2, height: 1.18 });
        loadRoomModel(room, ROOM_MODELS.espressoMachine, "cafe-espresso:0", { x: 1.45, y: 1.05, z: rearZ + 1.62, width: 0.72, depth: 0.52, height: 0.58 });
        loadRoomModel(room, ROOM_MODELS.cakeDisplay, "cafe-cake:0", { x: -1.75, z: rearZ + 1.65, width: 1.15, depth: 0.68, height: 1.22 });
        loadRoomModel(room, ROOM_MODELS.posRegister, "cafe-pos:0", { x: 0.25, y: 1.05, z: rearZ + 1.65, width: 0.42, depth: 0.36, height: 0.38 });
        loadRoomModel(room, ROOM_MODELS.menuChalkboard, "cafe-menu:0", { x: -2.6, z: rearZ + 1.45, width: 0.72, depth: 0.48, height: 1.25, yaw: 0.25 });
        [-0.4, 0.7, 1.8].forEach((bx, idx) =>
          loadRoomModel(room, ROOM_MODELS.barStool, `cafe-stool:${idx}`, { x: bx, z: rearZ + 2.48, width: 0.46, depth: 0.46, height: 0.78 }),
        );
        loadRoomModel(room, ROOM_MODELS.dinerBooth, "cafe-booth:0", { x: -room.def.size.w / 2 + 1.45, z: 1.5, width: 2.2, depth: 2.8, height: 1.15, yaw: Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.dinerBooth, "cafe-booth:1", { x: room.def.size.w / 2 - 1.45, z: 1.5, width: 2.2, depth: 2.8, height: 1.15, yaw: -Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.cafeTableSet, "cafe-set:0", { x: -1.4, z: 1.2, width: 2.4, depth: 2.8, height: 0.9 });
        loadRoomModel(room, ROOM_MODELS.cafeTableSet, "cafe-set:1", { x: 1.6, z: 1.2, width: 2.4, depth: 2.8, height: 0.9 });
        loadRoomModel(room, ROOM_MODELS.floorLamp, "cafe-lamp:0", { x: -room.def.size.w / 2 + 0.9, z: rearZ + 0.9, width: 0.48, depth: 0.48, height: 1.75 });
        loadRoomModel(room, ROOM_MODELS.plant, "cafe-plant:0", { x: room.def.size.w / 2 - 0.95, z: rearZ + 0.95, width: 0.85, depth: 0.85, height: 1.4 });
      }
      if (room.def.layout === "barLounge") {
        const rearZ = -room.def.size.d / 2;
        loadRoomModel(room, ROOM_MODELS.barCounterWood, "bar-counter:0", { x: 0, z: rearZ + 1.85, width: 4.4, depth: 2.2, height: 1.2 });
        loadRoomModel(room, ROOM_MODELS.backBarBottles, "bar-bottles:0", { x: 0, z: rearZ + 0.72, width: 3.6, depth: 2.2, height: 2.25 });
        loadRoomModel(room, ROOM_MODELS.drinkFridge, "bar-fridge:0", { x: 3.2, z: rearZ + 0.72, width: 0.92, depth: 0.78, height: 1.98 });
        [-1.5, -0.5, 0.5, 1.5].forEach((bx, idx) =>
          loadRoomModel(room, ROOM_MODELS.barStool, `bar-stool:${idx}`, { x: bx, z: rearZ + 2.75, width: 0.46, depth: 0.46, height: 0.82 }),
        );
        loadRoomModel(room, ROOM_MODELS.dinerBooth, "bar-booth:0", { x: -room.def.size.w / 2 + 1.45, z: 1.4, width: 2.2, depth: 2.8, height: 1.15, yaw: Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.dinerBooth, "bar-booth:1", { x: room.def.size.w / 2 - 1.45, z: 1.4, width: 2.2, depth: 2.8, height: 1.15, yaw: -Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.cafeTableSet, "bar-table:0", { x: 0, z: 1.55, width: 2.4, depth: 2.8, height: 0.9 });
        loadRoomModel(room, ROOM_MODELS.floorLamp, "bar-lamp:0", { x: -room.def.size.w / 2 + 0.85, z: rearZ + 0.9, width: 0.48, depth: 0.48, height: 1.75 });
        loadRoomModel(room, ROOM_MODELS.plant, "bar-plant:0", { x: room.def.size.w / 2 - 0.95, z: 2.8, width: 0.85, depth: 0.85, height: 1.4 });
        loadRoomModel(room, ROOM_MODELS.ladyBlackDress, "bar-hostess:0", { x: 1.85, z: rearZ + 3.25, width: 1.2, depth: 1.2, height: 1.72, yaw: -0.25, role: "hostess" });
      }
      if (room.def.layout === "techOffice") {
        const rearZ = -room.def.size.d / 2;
        loadRoomModel(room, ROOM_MODELS.conferenceTable, "tech-conf:0", { x: 0, z: rearZ + 2.4, width: 3.6, depth: 1.55, height: 0.78 });
        loadRoomModel(room, ROOM_MODELS.cyberpunkHero, "tech-lead:0", { x: 2.35, z: rearZ + 2.4, width: 0.78, depth: 0.78, height: 1.80, yaw: -Math.PI / 2, role: "tech" });
        [-1.1, 1.1].forEach((cx, i) => {
          loadRoomModel(room, ROOM_MODELS.officeChair, `tech-conf-chair-n:${i}`, { x: cx, z: rearZ + 1.42, width: 0.65, depth: 0.65, height: 1.02 });
          loadRoomModel(room, ROOM_MODELS.officeChair, `tech-conf-chair-s:${i}`, { x: cx, z: rearZ + 3.38, width: 0.65, depth: 0.65, height: 1.02, yaw: Math.PI });
        });
        loadRoomModel(room, ROOM_MODELS.whiteboard, "tech-wb:0", { x: 0, z: rearZ + 0.42, width: 1.85, depth: 0.45, height: 1.75 });
        [-3.4, 3.4].forEach((dx, i) => {
          loadRoomModel(room, ROOM_MODELS.desk, `tech-desk:${i}`, { x: dx, z: 1.4, width: 1.65, depth: 0.88, height: 0.78 });
          loadRoomModel(room, ROOM_MODELS.officeChair, `tech-chair:${i}`, { x: dx, z: 2.25, width: 0.65, depth: 0.65, height: 1.02, yaw: Math.PI });
        });
        loadRoomModel(room, ROOM_MODELS.serverRack, "tech-rack:0", { x: -room.def.size.w / 2 + 0.85, z: rearZ + 0.85, width: 0.82, depth: 0.95, height: 2.15 });
        loadRoomModel(room, ROOM_MODELS.waterDispenser, "tech-water:0", { x: room.def.size.w / 2 - 0.75, z: rearZ + 0.85, width: 0.45, depth: 0.45, height: 1.28 });
        loadRoomModel(room, ROOM_MODELS.steelShelves, "tech-shelf:0", { x: room.def.size.w / 2 - 0.65, z: 1.6, width: 1.55, depth: 0.48, height: 2.05, yaw: -Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.plant, "tech-plant:0", { x: -room.def.size.w / 2 + 0.95, z: 2.8, width: 0.85, depth: 0.85, height: 1.4 });
      }
      if (room.def.layout === "library") {
        [-4.5, 4.5].forEach((x, i) => loadRoomModel(room, ROOM_MODELS.dining, `library-table:${i}`, {
          x, z: 2.15, width: 2.1, depth: 1.25, height: 0.8,
        }));
        loadRoomModel(room, ROOM_MODELS.bookshelf, "library-shelf:0", {
          x: -room.def.size.w / 2 + 0.9, z: 0.2, width: 2.4, depth: 0.75, height: 2.35, yaw: Math.PI / 2,
        });
      }
      if (room.def.layout === "officeLobby") {
        [-5.5, 5.5].forEach((x, i) => {
          loadRoomModel(room, ROOM_MODELS.sofa, `office-seat:${i}`, { x, z: 0.6, width: 2.65, depth: 1.4, height: 1.07 });
          loadRoomModel(room, ROOM_MODELS.modernCoffeeTable, `office-table:${i}`, { x, z: 2.02, width: 1.22, depth: 0.82, height: 0.46 });
          loadRoomModel(room, ROOM_MODELS.plant, `office-plant:${i}`, { x: x * 1.12, z: -2.2, width: 0.9, depth: 0.9, height: 1.45 });
        });
        loadRoomModel(room, ROOM_MODELS.waterDispenser, "office-water:0", { x: 4.2, z: -room.def.size.d / 2 + 0.9, width: 0.45, depth: 0.45, height: 1.28 });
        loadRoomModel(room, ROOM_MODELS.asianWoman, "office-guest:0", { x: 0.0, z: 0.6, width: 1.2, depth: 1.2, height: 1.70, yaw: 0.0, role: "vip" });
      }
      if (room.def.layout === "hotel") {
        [-3.8, 3.8].forEach((x, i) => {
          loadRoomModel(room, ROOM_MODELS.sofa, `hotel-sofa:${i}`, { x, z: 1.1, width: 2.6, depth: 1.2, height: 0.95 });
          loadRoomModel(room, ROOM_MODELS.modernCoffeeTable, `hotel-table:${i}`, { x, z: 2.2, width: 1.25, depth: 0.82, height: 0.48 });
          loadRoomModel(room, ROOM_MODELS.floorLamp, `hotel-lamp:${i}`, { x: x + (i === 0 ? -1.45 : 1.45), z: 1.1, width: 0.48, depth: 0.48, height: 1.75 });
          loadRoomModel(room, ROOM_MODELS.plant, `hotel-plant:${i}`, { x: x * 1.18, z: -1.6, width: 0.95, depth: 0.95, height: 1.5 });
        });
      }
      if (room.def.layout === "restaurant") {
        const rearZ = -room.def.size.d / 2;
        loadRoomModel(room, ROOM_MODELS.barCounterWood, "rest-bar:0", { x: 0, z: rearZ + 1.55, width: 4.4, depth: 2.2, height: 1.18 });
        loadRoomModel(room, ROOM_MODELS.backBarBottles, "rest-bottles:0", { x: 0, z: rearZ + 0.52, width: 3.4, depth: 0.52, height: 2.05 });
        loadRoomModel(room, ROOM_MODELS.drinkFridge, "rest-fridge:0", { x: 3.1, z: rearZ + 0.72, width: 0.88, depth: 0.76, height: 1.92 });
        loadRoomModel(room, ROOM_MODELS.dinerBooth, "rest-booth:0", { x: -room.def.size.w / 2 + 1.25, z: 0.4, width: 1.75, depth: 1.25, height: 1.05, yaw: Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.dinerBooth, "rest-booth:1", { x: room.def.size.w / 2 - 1.25, z: 0.4, width: 1.75, depth: 1.25, height: 1.05, yaw: -Math.PI / 2 });
        for (const [i, x] of ([-2.4, 2.4] as const).entries()) {
          loadRoomModel(room, ROOM_MODELS.dining, `rest-table:${i}`, { x, z: 2.25, width: 1.55, depth: 1.25, height: 0.78 });
          loadRoomModel(room, ROOM_MODELS.diningChair, `rest-chair-a:${i}`, { x: x - 0.95, z: 2.25, width: 0.52, depth: 0.52, height: 0.88, yaw: Math.PI / 2 });
          loadRoomModel(room, ROOM_MODELS.diningChair, `rest-chair-b:${i}`, { x: x + 0.95, z: 2.25, width: 0.52, depth: 0.52, height: 0.88, yaw: -Math.PI / 2 });
        }
        loadRoomModel(room, ROOM_MODELS.plant, "rest-plant:0", { x: -room.def.size.w / 2 + 1.1, z: rearZ + 1.1, width: 0.9, depth: 0.9, height: 1.4 });
      }
      if (room.def.layout === "clinic") {
        const rearZ = -room.def.size.d / 2;
        loadRoomModel(room, ROOM_MODELS.desk, "clinic-desk:0", { x: -3.0, z: rearZ + 1.55, width: 1.85, depth: 0.92, height: 0.82 });
        loadRoomModel(room, ROOM_MODELS.officeChair, "clinic-chair:0", { x: -3.0, z: rearZ + 0.78, width: 0.65, depth: 0.65, height: 1.02 });
        loadRoomModel(room, ROOM_MODELS.bed, "clinic-bed:0", { x: 2.6, z: rearZ + 1.85, width: 2.1, depth: 2.1, height: 1.05, yaw: -Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.bed, "clinic-bed:1", { x: 2.6, z: 1.6, width: 2.1, depth: 2.1, height: 1.05, yaw: -Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.waterDispenser, "clinic-water:0", { x: -room.def.size.w / 2 + 0.75, z: 2.2, width: 0.45, depth: 0.45, height: 1.28 });
        loadRoomModel(room, ROOM_MODELS.steelShelves, "clinic-shelf:0", { x: -room.def.size.w / 2 + 0.65, z: 0.2, width: 1.45, depth: 0.45, height: 1.98, yaw: Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.plant, "clinic-plant:0", { x: 3.9, z: rearZ + 0.9, width: 0.8, depth: 0.8, height: 1.3 });
        loadRoomModel(room, ROOM_MODELS.nurseWoman, "clinic-nurse:0", { x: -1.35, z: rearZ + 1.55, width: 1.2, depth: 1.2, height: 1.68, yaw: 0.15, role: "nurse" });
      }
      if (room.def.layout === "classroom") {
        const rearZ = -room.def.size.d / 2;
        loadRoomModel(room, ROOM_MODELS.whiteboard, "class-wb:0", { x: 0, z: rearZ + 0.42, width: 2.1, depth: 0.45, height: 1.82 });
        loadRoomModel(room, ROOM_MODELS.desk, "class-podium:0", { x: -2.4, z: rearZ + 1.55, width: 1.55, depth: 0.82, height: 0.84 });
        loadRoomModel(room, ROOM_MODELS.officeChair, "class-chair:0", { x: -2.4, z: rearZ + 0.82, width: 0.62, depth: 0.62, height: 1.0 });
        loadRoomModel(room, ROOM_MODELS.steelShelves, "class-shelf:0", { x: room.def.size.w / 2 - 0.65, z: 0, width: 2.1, depth: 0.55, height: 2.1, yaw: -Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.waterDispenser, "class-water:0", { x: -room.def.size.w / 2 + 0.75, z: rearZ + 0.85, width: 0.45, depth: 0.45, height: 1.28 });
      }
      if (room.def.layout === "mall") {
        [-5.4, 5.4].forEach((x, i) => {
          loadRoomModel(room, ROOM_MODELS.sofaClassic, `mall-bench:${i}`, { x, z: 1.6, width: 2.2, depth: 0.95, height: 0.85 });
          loadRoomModel(room, ROOM_MODELS.plant, `mall-plant:${i}`, { x, z: -1.6, width: 0.95, depth: 0.95, height: 1.5 });
        });
        loadRoomModel(room, ROOM_MODELS.alinaWoman, "mall-vip:0", { x: 0.0, z: -3.4, width: 1.2, depth: 1.2, height: 1.70, yaw: 0, role: "vip" });
      }
      if (room.def.layout === "apartment") {
        loadRoomModel(room, ROOM_MODELS.sofa, "apt-sofa:0", { x: -room.def.size.w * 0.22, z: 2.35, width: 2.5, depth: 1.25, height: 0.95, yaw: Math.PI });
        loadRoomModel(room, ROOM_MODELS.modernCoffeeTable, "apt-coffee-table:0", { x: -room.def.size.w * 0.22, z: 1.05, width: 1.25, depth: 0.72, height: 0.44 });
        loadRoomModel(room, ROOM_MODELS.floorLamp, "apt-floor-lamp:0", { x: -room.def.size.w * 0.22 - 1.55, z: 2.35, width: 0.48, depth: 0.48, height: 1.72 });
        loadRoomModel(room, ROOM_MODELS.steelShelves, "apt-shelves:0", { x: room.def.size.w / 2 - 0.55, z: -0.6, width: 1.65, depth: 0.48, height: 2.05, yaw: -Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.kitchenCabinet, "apt-kitchen-cab:0", { x: room.def.size.w * 0.22, z: -room.def.size.d / 2 + 0.52, width: 1.85, depth: 0.68, height: 0.9 });
        loadRoomModel(room, ROOM_MODELS.bed, "apt-bed:0", { x: -room.def.size.w * 0.26, z: -room.def.size.d / 2 + 1.65, width: 2.8, depth: 2.8, height: 1.5 });
        loadRoomModel(room, ROOM_MODELS.dining, "apt-dining:0", { x: room.def.size.w * 0.24, z: 1.45, width: 1.4, depth: 1.1, height: 0.78 });
        loadRoomModel(room, ROOM_MODELS.plant, "apt-plant:0", { x: room.def.size.w * 0.36, z: 2.4, width: 0.85, depth: 0.85, height: 1.35 });
      }
      if (room.def.layout === "ktv") {
        loadRoomModel(room, ROOM_MODELS.sofa, "ktv-sofa:0", { x: 0, z: 2.1, width: 3.4, depth: 1.4, height: 0.95, yaw: Math.PI });
        loadRoomModel(room, ROOM_MODELS.table, "ktv-table:0", { x: 0, z: 0.85, width: 1.45, depth: 0.95, height: 0.52 });
      }
      if (room.def.layout === "policeStation") {
        [-3.2, 3.2].forEach((x, i) => {
          loadRoomModel(room, ROOM_MODELS.metalDesk, `police-desk:${i}`, { x, z: 0.3, width: 1.75, depth: 0.88, height: 0.82 });
        });
      }
      if (room.def.layout === "teahouse" || room.def.layout === "dojo") {
        loadRoomModel(room, ROOM_MODELS.bookshelf, "heritage-shelf:0", { x: 0, z: -room.def.size.d / 2 + 0.55, width: 2.8, depth: 0.65, height: 2.25 });
        loadRoomModel(room, ROOM_MODELS.plant, "heritage-plant:0", { x: -room.def.size.w / 2 + 1.1, z: 1.8, width: 0.9, depth: 0.9, height: 1.4 });
      }
      if (room.def.layout === "villaResort" || room.def.layout === "villaGlass") {
        const rearZ = -room.def.size.d / 2;
        const halfW = room.def.size.w / 2;
        loadRoomModel(room, ROOM_MODELS.sofa, "villa-sofa:0", { x: -1.6, z: 1.9, width: 3.1, depth: 1.45, height: 0.98, yaw: Math.PI });
        loadRoomModel(room, ROOM_MODELS.modernCoffeeTable, "villa-coffee:0", { x: -1.6, z: 0.45, width: 1.45, depth: 0.85, height: 0.45 });
        loadRoomModel(room, ROOM_MODELS.floorLamp, "villa-lamp:0", { x: -3.55, z: 1.9, width: 0.52, depth: 0.52, height: 1.82 });
        loadRoomModel(room, ROOM_MODELS.barCounterWood, "villa-island:0", { x: 3.2, z: rearZ + 2.1, width: 3.8, depth: 2.2, height: 1.2 });
        loadRoomModel(room, ROOM_MODELS.backBarBottles, "villa-wine:0", { x: 3.2, z: rearZ + 0.72, width: 3.4, depth: 2.2, height: 2.25 });
        [2.3, 3.2, 4.1].forEach((bx, i) =>
          loadRoomModel(room, ROOM_MODELS.barStool, `villa-stool:${i}`, { x: bx, z: rearZ + 2.95, width: 0.46, depth: 0.46, height: 0.78 }),
        );
        loadRoomModel(room, ROOM_MODELS.dining, "villa-dining:0", { x: 3.2, z: 1.85, width: 1.85, depth: 1.25, height: 0.78 });
        loadRoomModel(room, ROOM_MODELS.diningChair, "villa-chair:0", { x: 2.15, z: 1.85, width: 0.52, depth: 0.52, height: 0.88, yaw: Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.diningChair, "villa-chair:1", { x: 4.25, z: 1.85, width: 0.52, depth: 0.52, height: 0.88, yaw: -Math.PI / 2 });
        if (room.def.layout === "villaGlass") {
          loadRoomModel(room, ROOM_MODELS.desk, "villa-study-desk:0", { x: -halfW + 1.65, z: rearZ + 1.8, width: 1.75, depth: 0.92, height: 0.78 });
          loadRoomModel(room, ROOM_MODELS.officeChair, "villa-study-chair:0", { x: -halfW + 1.65, z: rearZ + 1.0, width: 0.64, depth: 0.64, height: 1.02 });
        } else {
          loadRoomModel(room, ROOM_MODELS.bed, "villa-bed:0", { x: -halfW + 2.15, z: rearZ + 2.1, width: 2.8, depth: 2.8, height: 1.5 });
        }
        loadRoomModel(room, ROOM_MODELS.steelShelves, "villa-shelf:0", { x: halfW - 0.65, z: 0.2, width: 1.8, depth: 0.5, height: 2.15, yaw: -Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.plant, "villa-plant:0", { x: -halfW + 0.95, z: 2.8, width: 0.95, depth: 0.95, height: 1.55 });
        loadRoomModel(room, ROOM_MODELS.plant, "villa-plant:1", { x: halfW - 0.95, z: 2.8, width: 0.95, depth: 0.95, height: 1.55 });
      }
      if (room.def.layout === "styleNordic" || room.def.layout === "styleLuxury" || room.def.layout === "styleJapanese" || room.def.layout === "styleChinese") {
        const rearZ = -room.def.size.d / 2;
        const halfW = room.def.size.w / 2;
        loadRoomModel(room, ROOM_MODELS.sofa, "style-sofa:0", { x: -1.35, z: 2.05, width: 2.75, depth: 1.32, height: 0.96, yaw: Math.PI });
        loadRoomModel(room, ROOM_MODELS.modernCoffeeTable, "style-coffee:0", { x: -1.35, z: 0.72, width: 1.32, depth: 0.78, height: 0.44 });
        loadRoomModel(room, ROOM_MODELS.floorLamp, "style-lamp:0", { x: -3.05, z: 2.05, width: 0.48, depth: 0.48, height: 1.76 });
        loadRoomModel(room, room.def.layout === "styleChinese" || room.def.layout === "styleJapanese" ? ROOM_MODELS.bookshelf : ROOM_MODELS.steelShelves, "style-shelf:0", {
          x: halfW - 0.62, z: -0.4, width: 2.1, depth: 0.58, height: 2.15, yaw: -Math.PI / 2,
        });
        loadRoomModel(room, ROOM_MODELS.dining, "style-dining:0", { x: 2.35, z: 1.65, width: 1.55, depth: 1.15, height: 0.78 });
        loadRoomModel(room, ROOM_MODELS.diningChair, "style-chair:0", { x: 1.45, z: 1.65, width: 0.5, depth: 0.5, height: 0.88, yaw: Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.diningChair, "style-chair:1", { x: 3.25, z: 1.65, width: 0.5, depth: 0.5, height: 0.88, yaw: -Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.kitchenCabinet, "style-cab:0", { x: 2.25, z: rearZ + 0.58, width: 1.95, depth: 0.68, height: 0.92 });
        loadRoomModel(room, ROOM_MODELS.bed, "style-bed:0", { x: -2.25, z: rearZ + 1.55, width: 2.8, depth: 2.8, height: 1.5 });
        loadRoomModel(room, ROOM_MODELS.plant, "style-plant:0", { x: -halfW + 0.95, z: 2.4, width: 0.9, depth: 0.9, height: 1.45 });
        loadRoomModel(room, ROOM_MODELS.plant, "style-plant:1", { x: halfW - 0.95, z: rearZ + 1.05, width: 0.88, depth: 0.88, height: 1.42 });
      }
      if (room.def.layout === "styleIndustrial") {
        const rearZ = -room.def.size.d / 2;
        const halfW = room.def.size.w / 2;
        loadRoomModel(room, ROOM_MODELS.barCounterWood, "ind-bar:0", { x: 1.9, z: rearZ + 1.75, width: 3.6, depth: 2.2, height: 1.18 });
        loadRoomModel(room, ROOM_MODELS.espressoMachine, "ind-esp:0", { x: 2.55, y: 1.04, z: rearZ + 1.72, width: 0.7, depth: 0.5, height: 0.56 });
        loadRoomModel(room, ROOM_MODELS.backBarBottles, "ind-bottles:0", { x: 1.9, z: rearZ + 0.55, width: 2.8, depth: 0.52, height: 2.05 });
        [1.1, 2.0, 2.9].forEach((bx, i) =>
          loadRoomModel(room, ROOM_MODELS.barStool, `ind-stool:${i}`, { x: bx, z: rearZ + 2.58, width: 0.46, depth: 0.46, height: 0.78 }),
        );
        loadRoomModel(room, ROOM_MODELS.sofa, "ind-sofa:0", { x: -2.0, z: 1.85, width: 2.65, depth: 1.3, height: 0.95, yaw: Math.PI });
        loadRoomModel(room, ROOM_MODELS.modernCoffeeTable, "ind-coffee:0", { x: -2.0, z: 0.52, width: 1.3, depth: 0.78, height: 0.44 });
        loadRoomModel(room, ROOM_MODELS.steelShelves, "ind-shelf:0", { x: -halfW + 0.62, z: -0.2, width: 2.0, depth: 0.52, height: 2.15, yaw: Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.desk, "ind-desk:0", { x: 2.4, z: 1.85, width: 1.65, depth: 0.88, height: 0.78 });
        loadRoomModel(room, ROOM_MODELS.officeChair, "ind-chair:0", { x: 2.4, z: 2.65, width: 0.64, depth: 0.64, height: 1.02, yaw: Math.PI });
        loadRoomModel(room, ROOM_MODELS.floorLamp, "ind-lamp:0", { x: -3.6, z: 1.85, width: 0.48, depth: 0.48, height: 1.78 });
      }
      if (room.def.layout === "convenienceStore") {
        const rearZ = -room.def.size.d / 2;
        const halfW = room.def.size.w / 2;
        loadRoomModel(room, ROOM_MODELS.drinkFridge, "cvs-fridge:0", { x: 1.6, z: rearZ + 0.72, width: 0.92, depth: 0.78, height: 1.98 });
        loadRoomModel(room, ROOM_MODELS.drinkFridge, "cvs-fridge:1", { x: 2.75, z: rearZ + 0.72, width: 0.92, depth: 0.78, height: 1.98 });
        loadRoomModel(room, ROOM_MODELS.cakeDisplay, "cvs-oden:0", { x: -0.6, z: rearZ + 1.55, width: 1.15, depth: 0.68, height: 1.18 });
        loadRoomModel(room, ROOM_MODELS.posRegister, "cvs-pos:0", { x: -2.4, y: 0.96, z: rearZ + 1.5, width: 0.44, depth: 0.36, height: 0.38 });
        loadRoomModel(room, ROOM_MODELS.steelShelves, "cvs-shelf:0", { x: -halfW + 0.65, z: 1.1, width: 2.1, depth: 0.52, height: 2.0, yaw: Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.steelShelves, "cvs-shelf:1", { x: halfW - 0.65, z: 1.1, width: 2.1, depth: 0.52, height: 2.0, yaw: -Math.PI / 2 });
        [-1.0, 0, 1.0].forEach((bx, i) =>
          loadRoomModel(room, ROOM_MODELS.barStool, `cvs-stool:${i}`, { x: bx, z: 2.6, width: 0.46, depth: 0.46, height: 0.78 }),
        );
      }
      if (room.def.layout === "borderPort") {
        const rearZ = -room.def.size.d / 2;
        const halfW = room.def.size.w / 2;
        loadRoomModel(room, ROOM_MODELS.desk, "port-customs:0", { x: -3.2, z: rearZ + 1.6, width: 1.85, depth: 0.9, height: 0.85 });
        loadRoomModel(room, ROOM_MODELS.desk, "port-customs:1", { x: 3.2, z: rearZ + 1.6, width: 1.85, depth: 0.9, height: 0.85 });
        loadRoomModel(room, ROOM_MODELS.officeChair, "port-chair:0", { x: -3.2, z: rearZ + 0.82, width: 0.62, depth: 0.62, height: 1.0 });
        loadRoomModel(room, ROOM_MODELS.officeChair, "port-chair:1", { x: 3.2, z: rearZ + 0.82, width: 0.62, depth: 0.62, height: 1.0 });
        loadRoomModel(room, ROOM_MODELS.steelShelves, "port-dutyfree:0", { x: halfW - 0.65, z: 2.1, width: 2.1, depth: 0.52, height: 2.05, yaw: -Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.plant, "port-plant:0", { x: -halfW + 0.9, z: 2.6, width: 0.9, depth: 0.9, height: 1.5 });
      }
      if (room.def.layout === "nightMarketDiner") {
        const rearZ = -room.def.size.d / 2;
        loadRoomModel(room, ROOM_MODELS.barCounterWood, "diner-bar:0", { x: 0, z: rearZ + 1.55, width: 4.2, depth: 2.2, height: 1.18 });
        loadRoomModel(room, ROOM_MODELS.drinkFridge, "diner-fridge:0", { x: 3.1, z: rearZ + 0.72, width: 0.9, depth: 0.76, height: 1.95 });
        loadRoomModel(room, ROOM_MODELS.menuChalkboard, "diner-menu:0", { x: -3.1, z: rearZ + 1.25, width: 0.72, depth: 0.48, height: 1.25, yaw: 0.25 });
        [-2.4, 0, 2.4].forEach((tx, i) => {
          loadRoomModel(room, ROOM_MODELS.cafeTableSet, `diner-tbl:${i}`, { x: tx, z: 1.55, width: 1.5, depth: 1.5, height: 0.82 });
        });
      }
      if (room.def.layout === "barberFashion") {
        const rearZ = -room.def.size.d / 2;
        [-3.0, 0, 3.0].forEach((mx, i) => {
          loadRoomModel(room, ROOM_MODELS.officeChair, `salon-chair:${i}`, { x: mx, z: rearZ + 1.35, width: 0.68, depth: 0.68, height: 1.04, yaw: Math.PI });
        });
        loadRoomModel(room, ROOM_MODELS.sofa, "salon-wait:0", { x: 2.6, z: 2.1, width: 2.35, depth: 1.15, height: 0.92, yaw: Math.PI });
        loadRoomModel(room, ROOM_MODELS.modernCoffeeTable, "salon-table:0", { x: 2.6, z: 0.95, width: 1.1, depth: 0.68, height: 0.44 });
        loadRoomModel(room, ROOM_MODELS.floorLamp, "salon-lamp:0", { x: 4.1, z: 2.1, width: 0.48, depth: 0.48, height: 1.78 });
        loadRoomModel(room, ROOM_MODELS.plant, "salon-plant:0", { x: -4.2, z: 2.5, width: 0.85, depth: 0.85, height: 1.4 });
      }
      if (room.def.layout === "carShowroom") {
        const rearZ = -room.def.size.d / 2;
        const halfW = room.def.size.w / 2;
        loadRoomModel(room, ROOM_MODELS.conferenceTable, "show-deal:0", { x: -halfW + 2.2, z: rearZ + 1.85, width: 2.2, depth: 1.15, height: 0.78 });
        loadRoomModel(room, ROOM_MODELS.officeChair, "show-chair:0", { x: -halfW + 2.2, z: rearZ + 1.0, width: 0.64, depth: 0.64, height: 1.02 });
        loadRoomModel(room, ROOM_MODELS.sofa, "show-lounge:0", { x: halfW - 2.2, z: rearZ + 1.85, width: 2.45, depth: 1.2, height: 0.95 });
        loadRoomModel(room, ROOM_MODELS.plant, "show-plant:0", { x: -halfW + 0.95, z: 3.0, width: 0.95, depth: 0.95, height: 1.55 });
        loadRoomModel(room, ROOM_MODELS.plant, "show-plant:1", { x: halfW - 0.95, z: 3.0, width: 0.95, depth: 0.95, height: 1.55 });
      }
      if (room.def.layout === "esportsLounge") {
        const rearZ = -room.def.size.d / 2;
        [-3.2, -1.1, 1.1, 3.2].forEach((dx, i) => {
          loadRoomModel(room, ROOM_MODELS.desk, `esport-desk:${i}`, { x: dx, z: rearZ + 1.45, width: 1.45, depth: 0.82, height: 0.78 });
          loadRoomModel(room, ROOM_MODELS.officeChair, `esport-chair:${i}`, { x: dx, z: rearZ + 2.28, width: 0.65, depth: 0.65, height: 1.05, yaw: Math.PI });
        });
        loadRoomModel(room, ROOM_MODELS.drinkFridge, "esport-fridge:0", { x: 5.2, z: rearZ + 0.75, width: 0.88, depth: 0.76, height: 1.95 });
      }
      if (room.def.layout === "bankHall") {
        const rearZ = -room.def.size.d / 2;
        [-2.2, 0, 2.2].forEach((bx, i) => {
          loadRoomModel(room, ROOM_MODELS.officeChair, `bank-teller:${i}`, { x: bx, z: rearZ + 0.82, width: 0.62, depth: 0.62, height: 1.0 });
        });
        loadRoomModel(room, ROOM_MODELS.sofa, "bank-wait:0", { x: 2.4, z: 1.85, width: 2.65, depth: 1.2, height: 0.95, yaw: Math.PI });
        loadRoomModel(room, ROOM_MODELS.waterDispenser, "bank-water:0", { x: 4.8, z: rearZ + 1.0, width: 0.45, depth: 0.45, height: 1.28 });
        loadRoomModel(room, ROOM_MODELS.plant, "bank-plant:0", { x: 4.8, z: 2.4, width: 0.9, depth: 0.9, height: 1.45 });
      }
      if (room.def.layout === "undergroundParking") {
        const rearZ = -room.def.size.d / 2;
        loadRoomModel(room, ROOM_MODELS.desk, "park-guard:0", { x: 0, z: 2.6, width: 1.65, depth: 0.82, height: 0.85 });
        loadRoomModel(room, ROOM_MODELS.officeChair, "park-chair:0", { x: 0, z: 1.9, width: 0.62, depth: 0.62, height: 1.0 });
        loadRoomModel(room, ROOM_MODELS.waterDispenser, "park-water:0", { x: -5.2, z: rearZ + 1.0, width: 0.45, depth: 0.45, height: 1.28 });
      }
      return;
    }
    if (room.def.role === "office") {
      loadRoomModel(room, ROOM_MODELS.desk, "fallback:desk", {
        x: -room.def.size.w / 2 + 2.2, z: room.def.size.d / 2 - 2,
        width: 2.5, depth: 1.8, height: 0.95,
      });
      loadRoomModel(room, ROOM_MODELS.plant, "fallback:plant", {
        x: room.def.size.w / 2 - 1.8, z: -room.def.size.d / 2 + 1.6,
        width: 0.7, depth: 0.7, height: 1.15,
      });
    } else if (room.def.role === "home") {
      const back = -room.def.size.d / 2;
      loadRoomModel(room, ROOM_MODELS.kitchenSink, "home:kitchen-sink", {
        x: 3.36, z: back + 0.63, y: 0.87, width: 0.95, depth: 0.61, height: 0.48,
      });
      loadRoomModel(room, ROOM_MODELS.vanity, "home:vanity", {
        x: 6.28, z: 1.97, width: 1.55, depth: 0.72, height: 1.9,
      });
      loadRoomModel(room, ROOM_MODELS.toilet, "home:toilet", {
        x: 6.85, z: 4.77, width: 0.58, depth: 0.81, height: 0.91, yaw: Math.PI,
      });
      loadRoomModel(room, ROOM_MODELS.sofa, "furn:sofa", {
        x: -4.4, z: -0.4, width: 3.15, depth: 1.83, height: 1.16, yaw: Math.PI,
      });
      loadRoomModel(room, ROOM_MODELS.bed, "furn:bed", {
        x: -4.2, z: 2.6, width: 2.3, depth: 1.8, height: 1.35,
      });
      loadRoomModel(room, ROOM_MODELS.dining, "furn:dining", {
        x: 2.8, z: -0.12, width: 1.4, depth: 1.4, height: 0.77,
      });
      loadRoomModel(room, ROOM_MODELS.plant, "furn:plant", {
        x: -6.4, z: 1.4, width: 0.83, depth: 0.88, height: 1.28,
      });
      loadRoomModel(room, ROOM_MODELS.tvConsole, "home:tv-console", {
        x: -4.4, z: back + 0.41, width: 2.2, depth: 0.64, height: 0.55, owned: "tv",
      });
      loadRoomModel(room, ROOM_MODELS.modernCoffeeTable, "home:coffee-table", {
        x: -4.4, z: -1.85, width: 1.28, depth: 0.72, height: 0.44, owned: "coffeeTable",
      });
      loadRoomModel(room, ROOM_MODELS.floorLamp, "home:floor-lamp", {
        x: -6.25, z: -0.45, width: 0.46, depth: 0.46, height: 1.72, owned: "sofa",
      });
      loadRoomModel(room, ROOM_MODELS.desk, "home:adjustable-desk", {
        x: 5.2, z: 2.8, width: 1.55, depth: 0.78, height: 0.76, yaw: -Math.PI / 2, owned: "desk",
      });
      loadRoomModel(room, ROOM_MODELS.officeChair, "home:office-chair", {
        x: 4.35, z: 2.8, width: 0.65, depth: 0.65, height: 1.12, yaw: Math.PI / 2, owned: "chair",
      });
      loadRoomModel(room, ROOM_MODELS.bookshelf, "home:bookshelf", {
        x: 6.55, z: 1.1, width: 1.45, depth: 0.42, height: 2.08, yaw: -Math.PI / 2, owned: "bookshelf",
      });
      loadRoomModel(room, ROOM_MODELS.waterDispenser, "home:water-dispenser", {
        x: 0.65, z: back + 0.45, width: 0.42, depth: 0.42, height: 1.05, owned: "dispenser",
      });
      loadRoomModel(room, ROOM_MODELS.serverRack, "home:smart-rack", {
        x: -6.55, z: 3.1, width: 0.72, depth: 0.78, height: 1.92, yaw: Math.PI / 2, owned: "smartRack",
      });
      loadRoomModel(room, ROOM_MODELS.steelShelves, "home:steel-shelves", {
        x: -6.85, z: -2.4, width: 1.65, depth: 0.46, height: 2.05, yaw: Math.PI / 2,
      });
      loadRoomModel(room, ROOM_MODELS.kitchenCabinet, "home:kitchen-cabinet", {
        x: 1.65, z: back + 0.58, width: 1.65, depth: 0.66, height: 0.88,
      });
    } else if (room.def.role === "lobby") {
      loadRoomModel(room, ROOM_MODELS.sofa, "fallback:sofa", {
        x: -1.5, z: -room.def.size.d / 2 + 1.6, width: 2.8, depth: 1.7, height: 1.2,
      });
      loadRoomModel(room, ROOM_MODELS.table, "fallback:table", {
        x: -1.5, z: -room.def.size.d / 2 + 3.0, width: 1.5, depth: 1.5, height: 0.75,
      });
    } else if (room.def.role === "shop") {
      for (const side of [-1, 1] as const) {
        loadRoomModel(room, ROOM_MODELS.bookshelf, `fallback:shelf:${side}`, {
          x: side * (room.def.size.w / 2 - 1.8), z: 1.5,
          width: 2.6, depth: 0.7, height: 2.4,
          yaw: side < 0 ? Math.PI / 2 : -Math.PI / 2,
        });
      }
    }
  }

  function streetExit() {
    if (!active) return null;
    const { door, normal = { x: 0, z: 1 } } = active.def;
    return { x: door.x + normal.x * 1.5, z: door.z + normal.z * 1.5 };
  }

  return {
    beginMetroBoarding() { return active?.metro?.boarding.begin() ?? false; },
    metroBoardingStatus() { return active?.metro?.boarding.status() ?? null; },
    resetMetroBoarding() {
      active?.metro?.boarding.reset();
      return active?.metro?.arrival ?? null;
    },
    update(dt, player) {
      active?.metro?.animateTreads(dt);
      active?.metro?.boarding.update(dt, player);
      active?.airport?.update(dt, player);
      if (active?.casementWindow) {
        const cw = active.casementWindow;
        const target = cw.open ? 1 : 0;
        cw.progress += (target - cw.progress) * Math.min(1, dt * 6.5);
        const swingAngle = cw.progress * 1.18; // ~68° outward push-open!
        cw.leftPivot.rotation.y = swingAngle;
        cw.rightPivot.rotation.y = -swingAngle;
        const partShift = cw.progress * 0.34;
        const partScaleX = 1 - cw.progress * 0.36;
        cw.leftCurtain.position.x = cw.winCenterX - (cw.curtainSpanX + partShift);
        cw.rightCurtain.position.x = cw.winCenterX + (cw.curtainSpanX + partShift);
        cw.leftCurtain.scale.x = partScaleX;
        cw.rightCurtain.scale.x = partScaleX;
      }
      if (active?.swingDoors.length) {
        const px = player ? player.x - active.group.position.x : 999;
        const pz = player ? player.z - active.group.position.z : 999;
        for (const sd of active.swingDoors) {
          const dist = Math.hypot(px - sd.x, pz - sd.z);
          const targetYaw = dist < 2.2 ? sd.openYaw : sd.restYaw;
          sd.pivot.rotation.y += (targetYaw - sd.pivot.rotation.y) * Math.min(1, dt * 7.5);
        }
      }
      if (active?.zhuyahomeFloorFurniture?.length) {
        const py = player ? player.y - active.group.position.y : 0;
        const maxFl = Math.max(0, active.zhuyahomeFloorFurniture.length - 1);
        const curFloor = Math.max(0, Math.min(maxFl, Math.floor((py + ZHUYAHOME_FLOOR_H * 0.35) / ZHUYAHOME_FLOOR_H)));
        for (let fi = 0; fi < active.zhuyahomeFloorFurniture.length; fi++) {
          const fg = active.zhuyahomeFloorFurniture[fi];
          if (fg) fg.visible = fi === curFloor;
        }
        // On 4+ floor complexes (malls/hospitals/offices), keep curFloor ± 1 shells visible
        // for full multi-level atrium sightlines while culling floors hidden behind 2+ solid slabs.
        const shells = active.zhuyahomeFloorShells;
        if (shells && shells.length >= 4) {
          for (let fi = 0; fi < shells.length; fi++) {
            const sg = shells[fi];
            if (sg) sg.visible = Math.abs(fi - curFloor) <= 1;
          }
        }
        // Per-room behind-wall furniture culling on large multi-room floors (>6 rooms)
        const buckets = active.zhuyahomeRoomBuckets;
        if (buckets && buckets.length > 6 && player) {
          const lx = player.x - active.group.position.x;
          const lz = player.z - active.group.position.z;
          for (const b of buckets) {
            if (b.floorIndex !== curFloor) continue;
            const isOpenHall = /^(living|hallway|atrium|corridor|lobby|terrace|concourse)/i.test(b.roomId);
            if (isOpenHall) {
              b.group.visible = true;
              continue;
            }
            const dx = lx < b.minX ? b.minX - lx : lx > b.maxX ? lx - b.maxX : 0;
            const dz = lz < b.minZ ? b.minZ - lz : lz > b.maxZ ? lz - b.maxZ : 0;
            b.group.visible = dx * dx + dz * dz <= 28 * 28;
          }
        }
      }
      active?.zhuyahomeDoors?.update(dt, player);
      if (active?.roleActors.length) {
        const t = performance.now() * 0.001;
        for (const ra of active.roleActors) {
          ra.mixer?.update(dt);
          // Role-aware welcoming turn toward player when nearby, plus gentle breathing/poise sway
          let targetYaw = ra.baseYaw + Math.sin(t * (ra.role === "hostess" ? 0.75 : 0.55) + ra.phase) * (ra.role === "tech" ? 0.07 : 0.12);
          if (player) {
            const dx = (player.x - active.group.position.x) - ra.wrapper.position.x;
            const dz = (player.z - active.group.position.z) - ra.wrapper.position.z;
            if (dx * dx + dz * dz < 4.8 * 4.8) {
              targetYaw = Math.atan2(dx, dz);
            }
          }
          let diff = targetYaw - ra.wrapper.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          ra.wrapper.rotation.y += diff * Math.min(1, dt * 3.8);
          if (!ra.mixer) {
            ra.wrapper.position.y = ra.baseY + Math.sin(t * 2.1 + ra.phase) * 0.008;
            ra.wrapper.rotation.z = ra.role === "hostess" ? Math.sin(t * 1.15 + ra.phase) * 0.022 : Math.sin(t * 0.9 + ra.phase) * 0.01;
          }
        }
      }
      if (!active?.people.length) return;
      peopleElapsed += dt;
      if (peopleElapsed < 1 / 24) return;
      peopleClock += peopleElapsed;
      for (const person of active.people) {
        const { actor, seat, queue, patrol, baseYaw, phase, greetPlayer } = person;
        if (queue) {
          const qPhase = peopleClock % 7;
          actor.group.position.z = qPhase < 2.2 ? 3.95 - qPhase * 0.81 : qPhase < 4.4 ? 2.17 : 2.17 + (qPhase - 4.4) * 0.685;
          actor.setFacing(qPhase >= 4.4 ? 0 : Math.PI);
          actor.setState(qPhase >= 2.2 && qPhase < 4.4 ? "idle" : "walk");
        } else if (patrol) {
          const span = patrol.spanZ ?? 1.72;
          const progress = peopleClock * 0.55 + (phase ?? 0);
          actor.group.position.set(patrol.x, actor.group.position.y, patrol.z + Math.sin(progress) * span);
          actor.setFacing(Math.cos(progress) > 0 ? 0 : Math.PI);
          actor.setState(Math.abs(Math.cos(progress)) > 0.22 ? "walk" : "idle");
        } else if (!seat && baseYaw !== undefined) {
          let targetYaw = baseYaw + Math.sin(peopleClock * 0.65 + (phase ?? 0)) * 0.14;
          if (greetPlayer && player) {
            const dx = player.x - (actor.group.position.x + origin.x);
            const dz = player.z - (actor.group.position.z + origin.z);
            if (dx * dx + dz * dz < 4.5 * 4.5) {
              targetYaw = Math.atan2(dx, dz);
            }
          }
          actor.setFacing(targetYaw);
        }
        if (!queue && !patrol && !seat && player && Math.hypot(actor.group.position.x + origin.x - player.x,
          actor.group.position.z + origin.z - player.z) > 42) continue;
        actor.update(peopleElapsed, seat ? () => alignRideSeat(actor.group, seat) : undefined,
          seat ? { seatY: seat.y - 0.13, floorY: 0, relativeToParent: true } : undefined);
      }
      peopleElapsed = 0;
    },
    get airportStage() { return airportStage; },
    nearbyAirportService(player) {
      if (!active?.airport || player.y > origin.y + 2.1) return null;
      return nearestAirportService(player.x - origin.x, player.z - origin.z);
    },
    advanceAirport(stage) {
      if (!active?.airport || stage !== airportStage || stage === "boarding") return false;
      airportStage = stage === "ticket" ? "checkIn" : stage === "checkIn" ? "security" : "boarding";
      active.airport.setSecurityOpen(airportStage === "boarding");
      return true;
    },
    resetAirport() { airportStage = "ticket"; active?.airport?.setSecurityOpen(false); },
    beginAirportBoarding() { return airportStage === "boarding" && (active?.airport?.beginBoarding() ?? false); },
    airportBoardingStatus() { return active?.airport?.boardingStatus() ?? null; },
    resetAirportBoarding() {
      if (!active?.airport) return null;
      active.airport.resetBoarding();
      return { x: origin.x - 3.15, y: origin.y, z: origin.z - 8.1 };
    },
    metroMallLink(player) {
      if (!active?.def.metroPlaza) return null;
      const door = active.metro?.mallDoor ?? active.zhuyahomeSpawn;
      if (!door || Math.abs(player.y - door.y - .9) > .6 ||
          Math.abs(player.x - door.x) > 1.65 || Math.abs(player.z - door.z) > 1.95) return null;
      if (active.metro) return "mall";
      return active.def.id === "passage:pingzhou-b1" ? "station" : null;
    },
    transferMetroMall(player) {
      const link = this.metroMallLink(player);
      if (!active || !link) return null;
      const from = active.def;
      // A return from the shops goes back to the unpaid end of the
      // corridor. Rebuild the closed gates, without initiating a ride.
      const target: EnterableDef | undefined = link === "station"
        ? definitions.get("active-metro-station")
        : {
          id: "passage:pingzhou-b1", role: "shop", layout: "daqianli", metroPlaza: true,
          name: "宝安大仟里", door: from.door, normal: from.normal, size: { w: 32, d: 30, h: 4.5 },
        };
      if (!target?.metroPlaza || opts.isDoorReady?.(target) === false) return null;
      this.exit();
      const spawn = this.enterDefinition(target);
      if (!spawn) return this.enterDefinition(from);
      return active?.metro?.mallDoor ?? spawn;
    },
    metroZone(player) { return active?.metro?.zone(player) ?? null; },
    metroLiftAt(player) { return active?.metro?.liftAt(player) ?? null; },
    metroLiftCabin() { return active?.metro?.liftCabin ?? null; },
    metroLiftExit(floor) { return active?.metro?.liftExit(floor) ?? null; },
    alignEscalator(player, forward) { return active?.metro?.alignEscalator(player, forward) ?? 0; },
    metroGroundMotion(player) { return active?.metro?.groundMotion(player) ?? 0; },
    metroStaffAt(player) { return active?.metro?.staffAt(player) ?? null; },
    get metroGateOpen() { return active?.metro?.gateOpen ?? false; },
    openMetroGate() { return active?.metro?.openGate() ?? false; },
    enterDefinition(building, atPlatform) {
      if (active) return null;
      definitions.set(building.id, building);
      const spawn = this.enter(building.id);
      const metro = (active as ActiveRoom | null)?.metro;
      if (!atPlatform || !metro) return spawn;
      metro.openGate();
      return metro.arrival;
    },
    homeFloorPlan() {
      if (active?.def.role !== "home") return null;
      const room = active;
      const boundsByFurniture = new Map<string, THREE.Box3>();
      room.group.traverse((object) => {
        if (!object.visible || !/^(furn:|home:)/.test(object.name)) return;
        const id = object.name.slice(5);
        const bounds = new THREE.Box3().setFromObject(object);
        const previous = boundsByFurniture.get(id);
        if (previous) previous.union(bounds);
        else if (!bounds.isEmpty()) boundsByFurniture.set(id, bounds);
      });
      const { w, d } = room.def.size;
      return { width: w, depth: d, furniture: [...boundsByFurniture].map(([id, bounds]) => ({
        id, x: bounds.min.x - origin.x + w / 2, z: bounds.min.z - origin.z + d / 2,
        w: bounds.max.x - bounds.min.x, d: bounds.max.z - bounds.min.z,
      })) };
    },
    get inside() {
      return active !== null;
    },
    get current() {
      return active?.def ?? null;
    },
    get assetStats() {
      return { models: active?.models.size ?? 0, estimatedBytes: active?.estimatedBytes ?? 0, triangles: active?.triangles ?? 0 };
    },
    nearDoor(playerPos) {
      if (active) return null;
      let nearest: EnterableDef | null = null;
      let bestDist = Infinity;
      for (const def of definitions.values()) {
        // A transferred room has no independent door on the street.
        if (def.metroPlaza || def.id === "active-metro-station") continue;
        const maxR = def.doorRadius ?? DOOR_TRIGGER_RADIUS;
        const distance = Math.hypot(playerPos.x - def.door.x, playerPos.z - def.door.z);
        if (def.id.startsWith("commercial:pack:") && def.normal &&
            ((playerPos.x-def.door.x)*def.normal.x + (playerPos.z-def.door.z)*def.normal.z < -0.8 ||
             Math.abs(playerPos.y-def.door.y) > 2.5)) continue;
        if (distance > maxR || distance >= bestDist || opts.isDoorReady?.(def) === false) continue;
        nearest = def;
        bestDist = distance;
      }
      return nearest;
    },
    nearExit(playerPos) {
      if (active?.metro) return playerPos.z - origin.z > 15.3 && Math.abs(playerPos.x - origin.x) < (active.def.metroPlaza ? 4.9 : 2.9);
      if (!active) return false;
      if (active.zhuyahomeExit) {
        const groundY = origin.y + (active.zhuyahomeGroundY ?? 0);
        return (
          Math.abs(playerPos.y - groundY) < 1.8 &&
          Math.hypot(playerPos.x - (origin.x + active.zhuyahomeExit.x), playerPos.z - (origin.z + active.zhuyahomeExit.z)) <= DOOR_TRIGGER_RADIUS + 1.0
        );
      }
      const exitX = active.def.customHomeBlueprint
        ? getHomeArchitectureSpec(active.def.customHomeBlueprint).entryDoorX
        : 0;
      return Math.hypot(playerPos.x - (origin.x + exitX), playerPos.z - (origin.z + active.def.size.d / 2)) <= DOOR_TRIGGER_RADIUS;
    },
    shouldAutoExit(playerPos) {
      if (active?.metro) return playerPos.z - origin.z > 16.25;
      if (!active || active.airport) return false;
      const lx = playerPos.x - origin.x;
      const lz = playerPos.z - origin.z;
      if (active.zhuyahomeAutoExitBox) {
        const groundY = origin.y + (active.zhuyahomeGroundY ?? 0);
        if (playerPos.y > groundY + 1.8) return false; // Also catch a missed edge below the street floor.
        const b = active.zhuyahomeAutoExitBox;
        return lx < b.minX || lx > b.maxX || lz < b.minZ || lz > b.maxZ;
      }
      // Universal seamless walk-out for all procedural/custom rooms (residences, villas, shops, offices, civic venues)
      if (Math.abs(playerPos.y - origin.y) > 1.8) return false;
      const exitX = active.def.customHomeBlueprint
        ? getHomeArchitectureSpec(active.def.customHomeBlueprint).entryDoorX
        : 0;
      const halfD = active.def.size.d / 2;
      return lz >= halfD - 0.45 && Math.abs(lx - exitX) <= 2.4;
    },
    enter(buildingId) {
      const def = definitions.get(buildingId);
      if (!def || active || opts.isDoorReady?.(def) === false) return null;
      const room = createRoom(def);
      active = room;
      if (room.metro) return room.metro.entry;
      if (room.zhuyahomeSpawn) return room.zhuyahomeSpawn;
      updateFurniture(room);
      loadFurniture(room);
      if (def.customHomeBlueprint?.floorplanId === "villa_pbr" || def.customHomeBlueprint?.floorplanId === "villa_glass") {
        if ((def.customHomeBlueprint.floor ?? "1F") === "2F") {
          // Spawn directly on the real 2F flat floor (y = origin.y + h = 3.80m)!
          return { x: origin.x + 1.8, y: origin.y + def.size.h, z: origin.z - 1.2 };
        }
        return { x: origin.x - 3.5, y: origin.y, z: origin.z - 0.9 };
      }
      if (def.customHomeBlueprint) {
        return { x: origin.x + 0.0, y: origin.y, z: origin.z + 1.2 };
      }
      if (def.layout === "apartment" && def.id.startsWith("filmset:")) {
        return { x: origin.x, y: origin.y, z: origin.z + def.size.d / 2 - 3.3 };
      }
      return def.role === "home"
        ? { x: origin.x - 1.5, y: origin.y, z: origin.z - 1.2 }
        : { x: origin.x, y: origin.y, z: origin.z + def.size.d / 2 - 3.3 };
    },
    toggleWindow() {
      if (active?.zhuyahomeDoors) {
        const res = active.zhuyahomeDoors.toggleNearestWindow(lastKnownPlayerPos ?? undefined);
        if (res !== null) return res;
      }
      if (!active?.casementWindow) return null;
      active.casementWindow.open = !active.casementWindow.open;
      return active.casementWindow.open;
    },
    get windowOpen() {
      return active?.casementWindow?.open ?? false;
    },
    nearStairs(playerPos) {
      const bp = active?.def.customHomeBlueprint;
      if (!active || !bp || (bp.floorplanId !== "villa_pbr" && bp.floorplanId !== "villa_glass")) return null;
      const floor = bp.floor ?? "1F";
      const lx = playerPos.x - origin.x;
      const ly = playerPos.y - origin.y;
      const lz = playerPos.z - origin.z;
      const inStairwell = lx >= 4.6 && lx <= 8.9 && lz >= -6.4 && lz <= -1.2;
      if (!inStairwell) return null;
      // 1F ↔ 2F is 100% physically walkable via the U-shaped staircase (ZERO teleport needed)!
      // Only offer rooftop access when on 2F landing, or return to 2F when on rooftop.
      if (floor === "rooftop") {
        return { targetFloor: "2F", label: "下二楼 (2F)", autoTrigger: false };
      }
      if (ly >= active.def.size.h - 0.4) {
        return { targetFloor: "rooftop", label: "上天台露台", autoTrigger: false };
      }
      return null;
    },
    nearFixture(playerPos) {
      lastKnownPlayerPos = playerPos;
      if (!active) return null;
      const bp = active.def.customHomeBlueprint;
      if (active.def.role !== "home" && !bp) return null;
      const lx = playerPos.x - origin.x;
      const ly = playerPos.y - origin.y;
      const lz = playerPos.z - origin.z;
      const isVillaBp = bp?.floorplanId === "villa_pbr" || bp?.floorplanId === "villa_glass";
      const onSecondFloor = isVillaBp && (bp?.floor ?? "1F") !== "rooftop" && ly >= active.def.size.h - 0.5;
      const floorY = onSecondFloor ? origin.y + active.def.size.h : origin.y;

      // 1:1 Zhuyahome showcase interactive furniture scan (all floors 1F / 2F / 3F)
      if (active.zhuyahomeFixtures?.length) {
        let bestDist = Infinity;
        let bestFx: ShowcaseFixturePoint | null = null;
        for (const fx of active.zhuyahomeFixtures) {
          if (Math.abs(ly - fx.y) > 1.6) continue;
          if ((fx.id === "sofa" || fx.id === "chair") && !fx.seat) continue;
          const dist = Math.hypot(lx - fx.x, lz - fx.z);
          if (dist <= fx.radius + 0.85 && dist < bestDist) {
            bestDist = dist;
            bestFx = fx;
          }
        }
        if (bestFx) {
          const wx = origin.x + bestFx.x;
          const wz = origin.z + bestFx.z;
          const fy = origin.y + bestFx.y;
          const exitX = wx + Math.sin(bestFx.seatYaw) * 1.15;
          const exitZ = wz + Math.cos(bestFx.seatYaw) * 1.15;
          const measured = bestFx.seat;
          const seat = measured && {
            x: origin.x + measured.x, z: origin.z + measured.z, floorY: fy, seatY: origin.y + measured.y, yaw: measured.yaw,
            footTarget: { x: origin.x + measured.footX, z: origin.z + measured.footZ },
            exitX: origin.x + measured.footX + Math.sin(measured.yaw) * 0.42,
            exitZ: origin.z + measured.footZ + Math.cos(measured.yaw) * 0.42,
          };
          if (bestFx.id === "sofa") {
            return {
              id: "sofa", label: bestFx.label, emoji: "🛋️", actionLabel: "坐下休息",
              seat,
            };
          }
          if (bestFx.id === "bed") {
            return {
              id: "bed", label: bestFx.label, emoji: "🛏️", actionLabel: "躺下休息睡觉",
              seat: { x: wx, z: wz, floorY: fy + 0.52, seatY: fy + 0.56, yaw: bestFx.seatYaw, exitX: wx + 1.6, exitZ: wz },
            };
          }
          if (bestFx.id === "chair") {
            return {
              id: "chair", label: bestFx.label, emoji: "🪑", actionLabel: "落座",
              seat,
            };
          }
          if (bestFx.id === "desk") {
            return {
              id: "desk", label: bestFx.label, emoji: "💻", actionLabel: "使用桌台",
              seat: { x: wx + Math.sin(bestFx.seatYaw) * 0.65, z: wz + Math.cos(bestFx.seatYaw) * 0.65, floorY: fy, seatY: fy + 0.46, yaw: bestFx.seatYaw + Math.PI, exitX, exitZ },
            };
          }
          if (bestFx.id === "kitchen") {
            return { id: "kitchen", label: bestFx.label, emoji: "🍳", actionLabel: "制作餐饮" };
          }
          if (bestFx.id === "bath") {
            return { id: "bath", label: bestFx.label, emoji: "🛁", actionLabel: "使用卫浴" };
          }
          if (bestFx.id === "tv") {
            return { id: "tv", label: bestFx.label, emoji: "📺", actionLabel: "观看影音" };
          }
        }
        return null;
      }

      // Scan ALL real placed furniture on the player's current floor (1F / 2F / rooftop) so every piece supports interactive 3D actions!
      if (bp) {
        const curFloorData = onSecondFloor
          ? getEffectiveFloorData({ ...bp, floor: "2F" })
          : isVillaBp && (bp.floor ?? "1F") !== "rooftop"
            ? getEffectiveFloorData({ ...bp, floor: "1F" })
            : getEffectiveFloorData(bp);
        let bestDist = Infinity;
        let bestMatch: HomeFixtureMatch | null = null;
        for (const it of curFloorData.items) {
          const d = Math.hypot(lx - it.x, lz - it.z);
          if (d > 2.25 || d >= bestDist) continue;
          const yawRad = (it.yawDeg * Math.PI) / 180;
          const wx = origin.x + it.x;
          const wz = origin.z + it.z;
          const exitX = wx + Math.sin(yawRad) * 1.15;
          const exitZ = wz + Math.cos(yawRad) * 1.15;
          if (it.itemId === "sofa") {
            bestDist = d;
            // Seat on the front edge of the sofa cushion (+0.38m forward) at true cushion height (+0.56m) so legs rest in front!
            bestMatch = {
              id: "sofa", label: "意式沙发", emoji: "🛋️", actionLabel: "坐下休息",
              seat: {
                x: wx + Math.sin(yawRad) * 0.38,
                z: wz + Math.cos(yawRad) * 0.38,
                floorY,
                seatY: floorY + 0.56,
                yaw: yawRad,
                exitX: wx + Math.sin(yawRad) * 1.25,
                exitZ: wz + Math.cos(yawRad) * 1.25,
              },
            };
          } else if (it.itemId === "diningChair" || it.itemId === "officeChair") {
            bestDist = d;
            bestMatch = {
              id: "chair", label: it.itemId === "officeChair" ? "人体工学椅" : "餐椅", emoji: "🪑", actionLabel: "落座",
              seat: { x: wx, z: wz, floorY, seatY: floorY + 0.50, yaw: yawRad, exitX, exitZ },
            };
          } else if (it.itemId === "bed") {
            bestDist = d;
            bestMatch = {
              id: "bed", label: "卧室大床", emoji: "🛏️", actionLabel: "躺下休息睡觉",
              seat: { x: wx, z: wz, floorY: floorY + 0.54, seatY: floorY + 0.58, yaw: yawRad, exitX: wx + 1.85, exitZ: wz },
            };
          } else if (it.itemId === "desk" || it.itemId === "monitor" || it.itemId === "pcFuturistic") {
            bestDist = d;
            bestMatch = {
              id: "desk", label: "书房工作站", emoji: "💻", actionLabel: "坐下办公/电竞",
              seat: { x: wx + Math.sin(yawRad) * 0.72, z: wz + Math.cos(yawRad) * 0.72, floorY, seatY: floorY + 0.46, yaw: yawRad + Math.PI, exitX: wx + Math.sin(yawRad) * 1.45, exitZ: wz + Math.cos(yawRad) * 1.45 },
            };
          } else if (it.itemId === "kitchenCabinet" || it.itemId === "kitchenSink" || it.itemId === "fridge" || it.itemId === "microwave" || it.itemId === "riceCooker" || it.itemId === "kettle") {
            bestDist = d;
            bestMatch = { id: "kitchen", label: "现代厨房", emoji: "🍳", actionLabel: "下厨做饭" };
          } else if (it.itemId === "bathtub" || it.itemId === "shower" || it.itemId === "toilet" || it.itemId === "vanity") {
            bestDist = d;
            const isSeat = it.itemId === "bathtub" || it.itemId === "toilet";
            bestMatch = {
              id: "bath",
              label: it.itemId === "bathtub" ? "独立浴缸" : it.itemId === "shower" ? "玻璃淋浴房" : it.itemId === "toilet" ? "智能马桶" : "洗手台",
              emoji: it.itemId === "bathtub" ? "🛁" : it.itemId === "shower" ? "🚿" : it.itemId === "toilet" ? "🚽" : "🪥",
              actionLabel: it.itemId === "bathtub" ? "泡澡放松" : it.itemId === "shower" ? "冲凉提神" : it.itemId === "toilet" ? "使用卫浴" : "洗漱整理",
              ...(isSeat ? { seat: { x: wx, z: wz, floorY, seatY: floorY + 0.42, yaw: yawRad, exitX, exitZ } } : {}),
            };
          } else if (it.itemId === "tvConsole" || it.itemId === "tvCurved" || it.itemId === "speaker") {
            bestDist = d;
            bestMatch = { id: "tv", label: "家庭影音", emoji: "📺", actionLabel: "看大片 / 放音乐" };
          }
        }
        if (bestMatch) return bestMatch;
        if (active.casementWindow && !onSecondFloor && (bp.floor ?? "1F") !== "rooftop") {
          if (Math.abs(lx - active.casementWindow.winCenterX) <= 3.0 && Math.abs(lz - active.casementWindow.winCenterZ) <= 2.6) {
            return { id: "window", label: "观景推开窗", emoji: "🪟", actionLabel: active.casementWindow.open ? "合上观景窗" : "推开观景窗透气" };
          }
        }
        return null;
      }

      const fixtures = [
        { id: "kitchen", label: "厨房", emoji: "🍳", actionLabel: "做饭", x: 4.7, z: -active.def.size.d / 2 + 1.85 },
        { id: "sofa", label: "客厅", emoji: "🛋", actionLabel: "在沙发上休息", x: -4.4, z: -0.4 },
        { id: "bed", label: "卧室", emoji: "🛏️", actionLabel: "上床睡觉", x: -4.2, z: 2.6 },
      ] as const;
      for (const fixture of fixtures) {
        if (Math.hypot(lx - fixture.x, lz - fixture.z) <= 1.8) {
          return { id: fixture.id, label: fixture.label, emoji: fixture.emoji, actionLabel: fixture.actionLabel };
        }
      }
      return null;
    },
    setFurnished(ids) {
      furnished = new Set(ids);
      if (active) {
        updateFurniture(active);
        loadFurniture(active);
      }
    },
    setHomeSign(nextRented) {
      if (rented === nextRented) return;
      rented = nextRented;
      for (const sign of homeSigns.values()) {
        const next = textSign(rented ? "家" : "出租");
        const previous = sign.material as THREE.MeshBasicMaterial;
        sign.material = next.material;
        next.geometry.dispose();
        previous.map?.dispose();
        previous.dispose();
      }
    },
    setBuildings(buildings, replaceExisting = false) {
      for (const id of definitions.keys()) {
        if (!replaceExisting && !id.startsWith("regional-")) continue;
        definitions.delete(id);
        const sign = homeSigns.get(id);
        if (!sign) continue;
        opts.scene.remove(sign);
        disposeObject(sign);
        homeSigns.delete(id);
      }
      addBuildings(buildings);
    },
    setCommercialBuildings(buildings) {
      for (const id of definitions.keys()) if (id.startsWith("commercial:")) definitions.delete(id);
      addBuildings(buildings);
    },
    streetExit,
    getMultiFloorInfo(playerY) {
      const spawns = active?.zhuyahomeFloorSpawns;
      if (!spawns || spawns.length < 2) return null;
      const y = playerY ?? spawns[0]!.y;
      const relY = Math.max(0, y - origin.y);
      const currentFloor = Math.max(0, Math.min(spawns.length - 1, Math.round(relY / ZHUYAHOME_FLOOR_H)));
      return {
        count: spawns.length,
        currentFloor,
        labels: spawns.map((s) => s.label),
      };
    },
    teleportToFloor(floorIndex) {
      const spawns = active?.zhuyahomeFloorSpawns;
      if (!spawns || floorIndex < 0 || floorIndex >= spawns.length) return null;
      const target = spawns[floorIndex]!;
      return { x: target.x, y: target.y, z: target.z };
    },
    checkEscalatorRide(playerPos) {
      const spawns = active?.zhuyahomeFloorSpawns;
      const fixtures = active?.zhuyahomeFixtures;
      if (!active || !spawns || spawns.length < 2 || !fixtures?.length) return null;
      const lx = playerPos.x - origin.x;
      const ly = playerPos.y - origin.y;
      const lz = playerPos.z - origin.z;
      const curFloor = Math.max(0, Math.min(spawns.length - 1, Math.round(Math.max(0, ly) / ZHUYAHOME_FLOOR_H)));
      for (const fx of fixtures) {
        if (fx.label !== "双联玻璃自动扶梯") continue;
        if (Math.abs(ly - fx.y) > 1.7) continue;
        if (Math.hypot(lx - fx.x, lz - fx.z) > 2.45) continue;
        // Left escalator (x < 0) rides UP; right escalator (x >= 0) rides DOWN (flip at top/bottom floor)
        let direction: "up" | "down" = fx.x < 0 ? "up" : "down";
        if (direction === "up" && curFloor >= spawns.length - 1) direction = "down";
        if (direction === "down" && curFloor <= 0) direction = "up";
        const targetFloor = direction === "up" ? curFloor + 1 : curFloor - 1;
        const target = spawns[targetFloor];
        if (!target) return null;
        return {
          targetFloor,
          direction,
          label: target.label,
          spawn: { x: target.x, y: target.y, z: target.z },
        };
      }
      return null;
    },
    exit() {
      const point = streetExit();
      releaseRoom();
      return point;
    },
    dispose() {
      releaseRoom();
      for (const sign of homeSigns.values()) {
        opts.scene.remove(sign);
        disposeObject(sign);
      }
      homeSigns.clear();
      definitions.clear();
    },
  };
}

function textSign(label: string): THREE.Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.scale(4, 4);
    ctx.fillStyle = "#1a120c";
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = "#ffb15a";
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 240, 112);
    ctx.fillStyle = "#ffb15a";
    ctx.font = "700 72px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, 128, 68, 228);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 0.7),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, toneMapped: false }),
  );
}

function disposeObject(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    if ((mesh as THREE.InstancedMesh).isInstancedMesh) (mesh as THREE.InstancedMesh).dispose();
    geometries.add(mesh.geometry);
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) textures.add(value);
      }
    }
  });
  for (const geometry of geometries) geometry.dispose();
  const images = new Set<ImageBitmap>();
  for (const texture of textures) {
    if (typeof ImageBitmap !== "undefined" && texture.image instanceof ImageBitmap) images.add(texture.image);
    texture.dispose();
  }
  for (const image of images) image.close();
  for (const material of materials) material.dispose();
}
