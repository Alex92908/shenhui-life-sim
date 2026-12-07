// Interior definitions stay keyed to their street building. Only the active
// room has scene objects and physics, in a space above the outdoor geometry.

import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { createGLTFLoader } from "./modelLoader";
import type { PhysicsWorld } from "../physics";
import type { CharacterActor, CharacterRig, Vec3Like } from "./character";
import { alignRideSeat } from "./rideContacts";
import { buildAirportServices, nearestAirportService, type AirportBoardingStatus, type AirportService, type AirportStage } from "./terminalServices";
import { elementsCirculation, placeCommercialInterior, type CommercialLayout } from "./commercialInteriors";
import type { MetroGrade, RailService } from "../data/metroAccess";
import { buildMetroStationInterior, type METRO_STAFF, type MetroLiftFloor, type MetroStationZone } from "./metroStationInterior";
import { HOME_FURNITURE_CATALOG, HOME_STYLE_PRESETS, type HomeBlueprint } from "../data/homeDesignerBlueprint";
import type { MetroBoardingStatus } from "./metroBoarding";

const ROOM_MODELS = {
  sofa: "./models/world/interiors/home-designer/modular-l-sofa.glb",
  sofaClassic: "./models/world/interiors/sofa_02.glb",
  table: "./models/world/interiors/coffee_table_round_01.glb",
  desk: "./models/world/interiors/home-designer/adjustable-desk.glb",
  metalDesk: "./models/world/interiors/metal_office_desk.glb",
  bookshelf: "./models/world/interiors/wooden_bookshelf_worn.glb",
  bed: "./models/world/interiors/home-designer/bed-07.glb",
  dining: "./models/world/interiors/home-designer/dining-table.glb",
  plant: "./models/world/interiors/home-designer/potted-plant.glb",
  tvConsole: "./models/world/interiors/home-designer/tv-console.glb",
  kitchenSink: "./models/world/interiors/home-designer/kitchen-sink.glb",
  kitchenCabinet: "./models/world/interiors/home-designer/kitchen-cabinet.glb",
  modernCoffeeTable: "./models/world/interiors/home-designer/modern-coffee-table.glb",
  floorLamp: "./models/world/interiors/home-designer/pbr-floor-lamp.glb",
  steelShelves: "./models/world/interiors/home-designer/steel-frame-shelves.glb",
  // Compressed HD character GLBs (from Downloads GLB + USDZ batch, Draco + resized textures)
  nurseWoman: "./models/characters/nurse_woman.glb",
  ladyBlackDress: "./models/characters/lady_black_dress.glb",
  cyberpunkHero: "./models/characters/cyberpunk_hero.glb",
  alinaWoman: "./models/characters/alina_woman.glb",
  asianWoman: "./models/characters/asian_woman.glb",
  vanity: "./models/world/interiors/home-designer/bathroom-vanity.glb",
  toilet: "./models/world/interiors/home-designer/bathroom-toilet.glb",
  // Curated studio-grade filmset PBR GLBs from home-designer (all audited: Draco+KTX2/WebP, multi-texture)
  barCounterWood: "./models/world/interiors/home-designer/bar_counter_wood.glb",
  backBarBottles: "./models/world/interiors/home-designer/back_bar_bottles.glb",
  espressoMachine: "./models/world/interiors/home-designer/espresso_machine.glb",
  cakeDisplay: "./models/world/interiors/home-designer/cake_display.glb",
  dinerBooth: "./models/world/interiors/home-designer/diner_booth.glb",
  cafeTableSet: "./models/world/interiors/home-designer/cafe_table_set.glb",
  barStool: "./models/world/interiors/home-designer/bar_stool.glb",
  drinkFridge: "./models/world/interiors/home-designer/drink_fridge.glb",
  posRegister: "./models/world/interiors/home-designer/pos_register.glb",
  menuChalkboard: "./models/world/interiors/home-designer/menu_chalkboard.glb",
  conferenceTable: "./models/world/interiors/home-designer/conference_table.glb",
  whiteboard: "./models/world/interiors/home-designer/whiteboard.glb",
  waterDispenser: "./models/world/interiors/home-designer/water_dispenser.glb",
  diningChair: "./models/world/interiors/home-designer/dining_chair_02_1k.glb",
  officeChair: "./models/world/interiors/home-designer/office_chair.glb",
  serverRack: "./models/world/interiors/home-designer/server_rack.glb",
} as const;
const roomModelLoader = createGLTFLoader();
const MAX_ROOM_FURNITURE_BYTES = 96 * 1024 * 1024;
const MAX_ROOM_FURNITURE_TRIANGLES = 850_000;

export type InteriorRole = "office" | "shop" | "lobby" | "home";

export type HomeFixtureId = "kitchen" | "sofa" | "bed";

export interface EnterableDef {
  id: string;
  name: string;
  role: InteriorRole;
  transit?: "airport" | "rail" | "metro";
  station?: string;
  metroGrade?: MetroGrade;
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
  metroZone(player: Vec3Like): MetroStationZone | null;
  openMetroGate(): boolean;
  readonly metroGateOpen: boolean;
  metroLiftAt(player: Vec3Like): MetroLiftFloor | null;
  metroLiftCabin(): Vec3Like | null;
  metroLiftExit(floor: MetroLiftFloor): Vec3Like | null;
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
  /** Enter a building: returns the interior spawn for the player body. */
  enter(buildingId: string): Vec3Like | null;
  /** Street return point that can be stored while the player is inside. */
  streetExit(): { x: number; z: number } | null;
  /** Exit: returns the street door position for the player body. */
  exit(): { x: number; z: number } | null;
  /** Home fixture the player is standing at, while inside that flat. */
  nearFixture(playerPos: Vec3Like): { id: HomeFixtureId } | null;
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
  people: { actor: CharacterActor; seat?: THREE.Vector3; queue?: boolean; patrol?: { x: number; z: number } }[];
  roleActors: Array<{
    wrapper: THREE.Group;
    role: RoleActorKind;
    baseYaw: number;
    baseY: number;
    phase: number;
    mixer?: THREE.AnimationMixer;
  }>;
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

export function createInteriors(opts: InteriorsOpts): Interiors {
  const origin = opts.pocketOrigin ?? DEFAULT_POCKET_ORIGIN;
  const definitions = new Map<string, EnterableDef>();
  const homeSigns = new Map<string, THREE.Mesh>();
  let active: ActiveRoom | null = null;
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
      const metro = buildMetroStationInterior(group, opts.physics, origin, def.station, def.metroGrade, colliders, opts.peopleRig, def.metroLine === "有轨电车", def.railService ?? "metro");
      opts.scene.add(group);
      return { def, group, colliders, metro, furnitureColliders: [], scheduled: new Set(), models: new Map(),
        estimatedBytes: 0, triangles: 0, airport: null, people: [], roleActors: [] };
    }
    const wallColor = def.transit ? 0xdae4e9 : def.role === "shop" ? 0xf3e2c8 : def.role === "office" ? 0xdfe6ee : 0xe8e0d0;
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
          const actor = rig.createActor({ faceSeed: entry.name, shirt: entry.uniform });
          actor.group.name = entry.name;
          actor.group.position.set(entry.x, 0, entry.z);
          actor.setFacing(entry.direction);
          actor.setState(entry.sitting ? "sit" : entry.queue ? "walk" : "idle");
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
      // + Panoramic North Glass Window + Recessed Ceiling LED Coves
      const accentWall = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, h - 0.16, d - 0.36),
        new THREE.MeshStandardMaterial({ color: accentCol, roughness: 0.55 }),
      );
      accentWall.position.set(-w / 2 + 0.14, h / 2, 0);
      group.add(accentWall);
      const panoGlass = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.68, h - 0.8, 0.06),
        new THREE.MeshPhysicalMaterial({ color: bp.lightingMood === "cinema" ? 0x1e3a5f : 0xbae6fd, emissive: bp.lightingMood === "cinema" ? 0x0f172a : 0x7dd3fc, emissiveIntensity: bp.lightingMood === "cinema" ? 0.35 : 0.65, roughness: 0.12, metalness: 0.2, clearcoat: 0.9 }),
      );
      panoGlass.position.set(0, h * 0.52, -d / 2 + 0.14);
      group.add(panoGlass);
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
      // Interior Partition Walls from User Blueprint (with real Rapier building colliders)
      const partMat = new THREE.MeshStandardMaterial({ color: wallCol, roughness: 0.52 });
      const baseTrimMat = new THREE.MeshStandardMaterial({ color: trimCol, roughness: 0.38, metalness: 0.25 });
      for (const part of bp.partitions) {
        if (!part.enabled) continue;
        const pm = new THREE.Mesh(new THREE.BoxGeometry(part.w, h - 0.06, part.d), partMat);
        pm.position.set(part.x, (h - 0.06) / 2, part.z);
        pm.receiveShadow = true;
        group.add(pm);
        const trim = new THREE.Mesh(new THREE.BoxGeometry(part.w + 0.04, 0.10, part.d + 0.04), baseTrimMat);
        trim.position.set(part.x, 0.05, part.z);
        group.add(trim);
        const col = physics.world.createCollider(
          physics.rapier.ColliderDesc.cuboid(part.w / 2, h / 2, part.d / 2)
            .setTranslation(origin.x + part.x, origin.y + h / 2, origin.z + part.z),
        );
        physics.markBuildingCollider(col);
        colliders.push(col);
      }
      // Colliders for every placed furniture item + sleek base counter under drop-in kitchenSink
      const catMap = new Map(HOME_FURNITURE_CATALOG.map((c) => [c.id, c]));
      for (const it of bp.items) {
        const meta = catMap.get(it.itemId);
        if (!meta) continue;
        const rot90 = it.yawDeg === 90 || it.yawDeg === 270;
        const cw = (rot90 ? meta.d : meta.w) * 0.82;
        const cd = (rot90 ? meta.w : meta.d) * 0.82;
        if (it.itemId === "kitchenSink") {
          const baseCab = new THREE.Mesh(
            new THREE.BoxGeometry(rot90 ? 0.72 : 1.56, 0.84, rot90 ? 1.56 : 0.72),
            new THREE.MeshStandardMaterial({ color: wallCol, roughness: 0.42 }),
          );
          baseCab.position.set(it.x, 0.42, it.z);
          baseCab.receiveShadow = true;
          group.add(baseCab);
          const topSlab = new THREE.Mesh(
            new THREE.BoxGeometry(rot90 ? 0.76 : 1.60, 0.05, rot90 ? 1.60 : 0.76),
            new THREE.MeshStandardMaterial({ color: trimCol, roughness: 0.25, metalness: 0.15 }),
          );
          topSlab.position.set(it.x, 0.85, it.z);
          group.add(topSlab);
        }
        if ((meta.y ?? 0) < 1.2) {
          colliders.push(
            physics.world.createCollider(
              physics.rapier.ColliderDesc.cuboid(cw / 2, meta.h / 2, cd / 2)
                .setTranslation(origin.x + it.x, origin.y + meta.h / 2, origin.z + it.z),
            ),
          );
        }
      }
      // Living Area Rug — automatically centered under the user's placed coffeeTable / sofa!
      const rugAnchor = bp.items.find((it) => it.itemId === "coffeeTable") ?? bp.items.find((it) => it.itemId === "sofa");
      const rug = new THREE.Mesh(
        new THREE.BoxGeometry(4.2, 0.025, 3.0),
        new THREE.MeshStandardMaterial({ color: new THREE.Color(st.rugHex), roughness: 0.92 }),
      );
      rug.position.set(rugAnchor ? rugAnchor.x : -w * 0.18, 0.024, rugAnchor ? rugAnchor.z + 0.35 : d * 0.14);
      group.add(rug);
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
    if (def.role === "home") {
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
    const sign = textSign(def.name);
    sign.scale.set(2.2, 0.72, 1);
    sign.position.set(0, 2.65, d / 2 - 0.13);
    sign.rotation.y = Math.PI;
    group.add(sign, box(1.8, 0.03, 0.9, 0x646f68, 0, 0.015, d / 2 - 0.7));
    for (const z of [-d / 4, d / 4]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(Math.min(2.8, w / 3), 0.065, 0.62), new THREE.MeshBasicMaterial({ color: 0xe6e2d8 }));
      panel.position.set(0, h - 0.06, z);
      const light = new THREE.PointLight(0xfff2e0, def.role === "home" ? 11 : 14, Math.max(12, d + w), 2);
      light.position.set(0, h - 0.19, z);
      group.add(panel, light);
    }
    opts.scene.add(group);
    return { def, group, colliders, furnitureColliders: [], scheduled: new Set(), models: new Map(), estimatedBytes: 0, triangles: 0, airport, metro: null, people, roleActors: [] };
  }

  function releaseRoom() {
    if (!active) return;
    const { group, colliders, furnitureColliders, metro, airport, models, people } = active;
    active = null;
    for (const collider of colliders) opts.physics.world.removeCollider(collider, true);
    for (const collider of furnitureColliders) opts.physics.world.removeCollider(collider, true);
    for (const { actor } of people) { actor.group.removeFromParent(); actor.dispose(); }
    metro?.dispose();
    airport?.dispose();
    opts.scene.remove(group);
    disposeObject(group);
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
        scene.name = fallbackName;
        limitFurnitureMipSize(scene, 512);
        let cost = modelCost(scene);
        if (room.estimatedBytes + cost.bytes > MAX_ROOM_FURNITURE_BYTES) {
          limitFurnitureMipSize(scene, 256);
          cost = modelCost(scene);
        }
        if (active !== room || room.estimatedBytes + cost.bytes > MAX_ROOM_FURNITURE_BYTES ||
          room.triangles + cost.triangles > MAX_ROOM_FURNITURE_TRIANGLES) {
          disposeObject(scene);
          return;
        }
        let skinned = false;
        scene.traverse((object) => {
          const mesh = object as THREE.Mesh;
          if (mesh.isMesh) mesh.receiveShadow = true;
          if ((object as THREE.SkinnedMesh).isSkinnedMesh) skinned = true;
        });
        if (opts.warmObject) await new Promise<void>((ready) => opts.warmObject!(scene, ready));
        if (active !== room) { disposeObject(scene); return; }
        asset = { scene, triangles: cost.triangles, animations: gltf.animations, skinned };
        room.models.set(url, asset);
        room.estimatedBytes += cost.bytes;
      }

      if (room.triangles + asset.triangles > MAX_ROOM_FURNITURE_TRIANGLES) return;
      const bounds = new THREE.Box3().setFromObject(asset.scene);
      const size = bounds.getSize(new THREE.Vector3());
      const factor = Math.min(placement.width / Math.max(size.x, 0.01),
        placement.depth / Math.max(size.z, 0.01), placement.height / Math.max(size.y, 0.01));
      const center = bounds.getCenter(new THREE.Vector3());
      const model = asset.skinned ? cloneSkinned(asset.scene) : asset.scene.clone(true);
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
          mixer = new THREE.AnimationMixer(model);
          const act = mixer.clipAction(nativeClip);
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
      updateFurnitureCollisions(room);
    }).catch((error: unknown) => console.warn(`[world2] interior asset unavailable: ${url}`, error));
  };

  function loadFurniture(room: ActiveRoom) {
    if (room.def.transit) return;
    if (room.def.customHomeBlueprint) {
      const catMap = new Map(HOME_FURNITURE_CATALOG.map((c) => [c.id, c]));
      const { w, d, h } = room.def.size;
      // For the Showcase Glass Villa (`villa_pbr`), mount the real designer-home `villa_pbr.glb` showcase model
      // cleanly outside the North panoramic glass (z = -d/2 - 12.0) so ZERO beams clip into the room!
      if (room.def.customHomeBlueprint.floorplanId === "villa_pbr") {
        loadRoomModel(room, "./models/world/interiors/home-designer/villa_pbr.glb", "custom-home:villa-pbr-showcase", {
          x: 0,
          y: 0,
          z: -d / 2 - 12.0,
          width: w * 1.15,
          depth: d * 0.75,
          height: h * 1.7,
        });
      }
      // Load real designer-home architectural entry door, panoramic window frame & full-height curtains
      loadRoomModel(room, "./models/world/interiors/home-designer/arch-door.glb", "custom-home:arch-door", {
        x: 0,
        z: d / 2 - 0.14,
        width: 1.45,
        depth: 0.42,
        height: Math.min(2.45, h - 0.35),
        yaw: Math.PI,
      });
      loadRoomModel(room, "./models/world/interiors/home-designer/arch-window.glb", "custom-home:arch-window", {
        x: 0,
        y: 0.52,
        z: -d / 2 + 0.16,
        width: Math.min(5.2, w * 0.44),
        depth: 0.45,
        height: Math.min(2.55, h - 0.82),
      });
      loadRoomModel(room, "./models/world/interiors/home-designer/modern-curtains.glb", "custom-home:curtains", {
        x: 0,
        y: 0.18,
        z: -d / 2 + 0.32,
        width: Math.min(6.4, w * 0.56),
        depth: 0.75,
        height: h - 0.28,
      });
      for (const it of room.def.customHomeBlueprint.items) {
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
      return;
    }
    if (room.def.layout) {
      if (room.def.layout === "cafe") {
        const rearZ = -room.def.size.d / 2;
        loadRoomModel(room, ROOM_MODELS.barCounterWood, "cafe-bar:0", { x: 0.6, z: rearZ + 1.65, width: 3.6, depth: 0.95, height: 1.08 });
        loadRoomModel(room, ROOM_MODELS.espressoMachine, "cafe-espresso:0", { x: 1.45, y: 1.05, z: rearZ + 1.62, width: 0.72, depth: 0.52, height: 0.58 });
        loadRoomModel(room, ROOM_MODELS.cakeDisplay, "cafe-cake:0", { x: -1.75, z: rearZ + 1.65, width: 1.15, depth: 0.68, height: 1.22 });
        loadRoomModel(room, ROOM_MODELS.posRegister, "cafe-pos:0", { x: 0.25, y: 1.05, z: rearZ + 1.65, width: 0.42, depth: 0.36, height: 0.38 });
        loadRoomModel(room, ROOM_MODELS.menuChalkboard, "cafe-menu:0", { x: -2.6, z: rearZ + 1.45, width: 0.72, depth: 0.48, height: 1.25, yaw: 0.25 });
        [-0.4, 0.7, 1.8].forEach((bx, idx) =>
          loadRoomModel(room, ROOM_MODELS.barStool, `cafe-stool:${idx}`, { x: bx, z: rearZ + 2.48, width: 0.46, depth: 0.46, height: 0.78 }),
        );
        loadRoomModel(room, ROOM_MODELS.dinerBooth, "cafe-booth:0", { x: -room.def.size.w / 2 + 1.25, z: 1.5, width: 1.65, depth: 1.25, height: 1.05, yaw: Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.dinerBooth, "cafe-booth:1", { x: room.def.size.w / 2 - 1.25, z: 1.5, width: 1.65, depth: 1.25, height: 1.05, yaw: -Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.cafeTableSet, "cafe-set:0", { x: -1.4, z: 1.2, width: 1.45, depth: 1.45, height: 0.82 });
        loadRoomModel(room, ROOM_MODELS.cafeTableSet, "cafe-set:1", { x: 1.6, z: 1.2, width: 1.45, depth: 1.45, height: 0.82 });
        loadRoomModel(room, ROOM_MODELS.floorLamp, "cafe-lamp:0", { x: -room.def.size.w / 2 + 0.9, z: rearZ + 0.9, width: 0.48, depth: 0.48, height: 1.75 });
        loadRoomModel(room, ROOM_MODELS.plant, "cafe-plant:0", { x: room.def.size.w / 2 - 0.95, z: rearZ + 0.95, width: 0.85, depth: 0.85, height: 1.4 });
      }
      if (room.def.layout === "barLounge") {
        const rearZ = -room.def.size.d / 2;
        loadRoomModel(room, ROOM_MODELS.barCounterWood, "bar-counter:0", { x: 0, z: rearZ + 1.85, width: 4.4, depth: 1.0, height: 1.1 });
        loadRoomModel(room, ROOM_MODELS.backBarBottles, "bar-bottles:0", { x: 0, z: rearZ + 0.55, width: 3.6, depth: 0.55, height: 2.15 });
        loadRoomModel(room, ROOM_MODELS.drinkFridge, "bar-fridge:0", { x: 3.2, z: rearZ + 0.72, width: 0.92, depth: 0.78, height: 1.98 });
        [-1.5, -0.5, 0.5, 1.5].forEach((bx, idx) =>
          loadRoomModel(room, ROOM_MODELS.barStool, `bar-stool:${idx}`, { x: bx, z: rearZ + 2.75, width: 0.46, depth: 0.46, height: 0.82 }),
        );
        loadRoomModel(room, ROOM_MODELS.dinerBooth, "bar-booth:0", { x: -room.def.size.w / 2 + 1.35, z: 1.4, width: 1.85, depth: 1.3, height: 1.05, yaw: Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.dinerBooth, "bar-booth:1", { x: room.def.size.w / 2 - 1.35, z: 1.4, width: 1.85, depth: 1.3, height: 1.05, yaw: -Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.cafeTableSet, "bar-table:0", { x: 0, z: 1.55, width: 1.55, depth: 1.55, height: 0.82 });
        loadRoomModel(room, ROOM_MODELS.floorLamp, "bar-lamp:0", { x: -room.def.size.w / 2 + 0.85, z: rearZ + 0.9, width: 0.48, depth: 0.48, height: 1.75 });
        loadRoomModel(room, ROOM_MODELS.plant, "bar-plant:0", { x: room.def.size.w / 2 - 0.95, z: 2.8, width: 0.85, depth: 0.85, height: 1.4 });
        loadRoomModel(room, ROOM_MODELS.ladyBlackDress, "bar-hostess:0", { x: 1.85, z: rearZ + 3.25, width: 0.72, depth: 0.72, height: 1.72, yaw: -0.25, role: "hostess" });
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
        loadRoomModel(room, ROOM_MODELS.asianWoman, "office-guest:0", { x: -2.4, z: -0.8, width: 0.74, depth: 0.74, height: 1.70, yaw: 0.35, role: "vip" });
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
        loadRoomModel(room, ROOM_MODELS.barCounterWood, "rest-bar:0", { x: 0, z: rearZ + 1.55, width: 4.2, depth: 0.95, height: 1.08 });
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
        loadRoomModel(room, ROOM_MODELS.bed, "clinic-bed:0", { x: 2.6, z: rearZ + 1.85, width: 1.95, depth: 1.15, height: 0.95, yaw: -Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.bed, "clinic-bed:1", { x: 2.6, z: 1.6, width: 1.95, depth: 1.15, height: 0.95, yaw: -Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.waterDispenser, "clinic-water:0", { x: -room.def.size.w / 2 + 0.75, z: 2.2, width: 0.45, depth: 0.45, height: 1.28 });
        loadRoomModel(room, ROOM_MODELS.steelShelves, "clinic-shelf:0", { x: -room.def.size.w / 2 + 0.65, z: 0.2, width: 1.45, depth: 0.45, height: 1.98, yaw: Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.plant, "clinic-plant:0", { x: 3.9, z: rearZ + 0.9, width: 0.8, depth: 0.8, height: 1.3 });
        loadRoomModel(room, ROOM_MODELS.nurseWoman, "clinic-nurse:0", { x: -1.35, z: rearZ + 1.55, width: 0.72, depth: 0.72, height: 1.68, yaw: 0.15, role: "nurse" });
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
        [-2.8, 2.8].forEach((x, i) => {
          loadRoomModel(room, ROOM_MODELS.sofaClassic, `mall-bench:${i}`, { x, z: 0.4, width: 2.2, depth: 0.95, height: 0.85 });
          loadRoomModel(room, ROOM_MODELS.plant, `mall-plant:${i}`, { x, z: -1.4, width: 0.95, depth: 0.95, height: 1.5 });
        });
        loadRoomModel(room, ROOM_MODELS.alinaWoman, "mall-vip:0", { x: 0.0, z: -1.2, width: 0.74, depth: 0.74, height: 1.70, yaw: 0, role: "vip" });
      }
      if (room.def.layout === "apartment") {
        loadRoomModel(room, ROOM_MODELS.sofa, "apt-sofa:0", { x: -room.def.size.w * 0.22, z: 2.35, width: 2.5, depth: 1.25, height: 0.95, yaw: Math.PI });
        loadRoomModel(room, ROOM_MODELS.modernCoffeeTable, "apt-coffee-table:0", { x: -room.def.size.w * 0.22, z: 1.05, width: 1.25, depth: 0.72, height: 0.44 });
        loadRoomModel(room, ROOM_MODELS.floorLamp, "apt-floor-lamp:0", { x: -room.def.size.w * 0.22 - 1.55, z: 2.35, width: 0.48, depth: 0.48, height: 1.72 });
        loadRoomModel(room, ROOM_MODELS.steelShelves, "apt-shelves:0", { x: room.def.size.w / 2 - 0.55, z: -0.6, width: 1.65, depth: 0.48, height: 2.05, yaw: -Math.PI / 2 });
        loadRoomModel(room, ROOM_MODELS.kitchenCabinet, "apt-kitchen-cab:0", { x: room.def.size.w * 0.22, z: -room.def.size.d / 2 + 0.52, width: 1.85, depth: 0.68, height: 0.9 });
        loadRoomModel(room, ROOM_MODELS.bed, "apt-bed:0", { x: -room.def.size.w * 0.26, z: -room.def.size.d / 2 + 1.55, width: 2.1, depth: 1.8, height: 1.15 });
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
        loadRoomModel(room, ROOM_MODELS.barCounterWood, "villa-island:0", { x: 3.2, z: rearZ + 2.1, width: 3.2, depth: 0.95, height: 1.02 });
        loadRoomModel(room, ROOM_MODELS.backBarBottles, "villa-wine:0", { x: 3.2, z: rearZ + 0.6, width: 2.8, depth: 0.52, height: 2.1 });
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
          loadRoomModel(room, ROOM_MODELS.bed, "villa-bed:0", { x: -halfW + 1.85, z: rearZ + 2.1, width: 2.2, depth: 1.95, height: 1.15 });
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
        loadRoomModel(room, ROOM_MODELS.bed, "style-bed:0", { x: -2.25, z: rearZ + 1.65, width: 2.1, depth: 1.85, height: 1.12 });
        loadRoomModel(room, ROOM_MODELS.plant, "style-plant:0", { x: -halfW + 0.95, z: 2.4, width: 0.9, depth: 0.9, height: 1.45 });
        loadRoomModel(room, ROOM_MODELS.plant, "style-plant:1", { x: halfW - 0.95, z: rearZ + 1.05, width: 0.88, depth: 0.88, height: 1.42 });
      }
      if (room.def.layout === "styleIndustrial") {
        const rearZ = -room.def.size.d / 2;
        const halfW = room.def.size.w / 2;
        loadRoomModel(room, ROOM_MODELS.barCounterWood, "ind-bar:0", { x: 1.9, z: rearZ + 1.75, width: 3.2, depth: 0.92, height: 1.06 });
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
        loadRoomModel(room, ROOM_MODELS.barCounterWood, "diner-bar:0", { x: 0, z: rearZ + 1.55, width: 4.1, depth: 0.95, height: 1.06 });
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
      for (const { actor, seat, queue, patrol } of active.people) {
        if (queue) {
          const phase = peopleClock % 7;
          actor.group.position.z = phase < 2.2 ? 3.95 - phase * 0.81 : phase < 4.4 ? 2.17 : 2.17 + (phase - 4.4) * 0.685;
          actor.setFacing(phase >= 4.4 ? 0 : Math.PI);
          actor.setState(phase >= 2.2 && phase < 4.4 ? "idle" : "walk");
        }
        if (patrol) {
          const progress = peopleClock * 0.55;
          actor.group.position.set(patrol.x, 0, patrol.z + Math.sin(progress) * 1.72);
          actor.setFacing(Math.cos(progress) > 0 ? 0 : Math.PI);
          actor.setState(Math.abs(Math.cos(progress)) > 0.2 ? "walk" : "idle");
        }
        if (!queue && !patrol && !seat && player && Math.hypot(actor.group.position.x + origin.x - player.x,
          actor.group.position.z + origin.z - player.z) > 11) continue;
        actor.update(peopleElapsed, seat ? () => alignRideSeat(actor.group, seat) : undefined);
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
    metroZone(player) { return active?.metro?.zone(player) ?? null; },
    metroLiftAt(player) { return active?.metro?.liftAt(player) ?? null; },
    metroLiftCabin() { return active?.metro?.liftCabin ?? null; },
    metroLiftExit(floor) { return active?.metro?.liftExit(floor) ?? null; },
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
        const maxR = def.doorRadius ?? DOOR_TRIGGER_RADIUS;
        const distance = Math.hypot(playerPos.x - def.door.x, playerPos.z - def.door.z);
        if (distance > maxR || distance >= bestDist) continue;
        nearest = def;
        bestDist = distance;
      }
      return nearest;
    },
    nearExit(playerPos) {
      if (active?.metro) return playerPos.z - origin.z > 15.3 && Math.abs(playerPos.x - origin.x) < 2.9;
      return active !== null &&
        Math.hypot(playerPos.x - origin.x, playerPos.z - origin.z - active.def.size.d / 2) <= DOOR_TRIGGER_RADIUS;
    },
    enter(buildingId) {
      const def = definitions.get(buildingId);
      if (!def || active) return null;
      const room = createRoom(def);
      active = room;
      if (room.metro) return room.metro.entry;
      updateFurniture(room);
      loadFurniture(room);
      return def.role === "home"
        ? { x: origin.x - 1.5, y: origin.y, z: origin.z - 1.2 }
        : { x: origin.x, y: origin.y, z: origin.z + def.size.d / 2 - 3.3 };
    },
    nearFixture(playerPos) {
      if (active?.def.role !== "home") return null;
      const fixtures = [
        { id: "kitchen", x: 4.7, z: -active.def.size.d / 2 + 1.85 },
        { id: "sofa", x: -4.4, z: -0.4 },
        { id: "bed", x: -4.2, z: 2.6 },
      ] as const;
      for (const fixture of fixtures) {
        if (Math.hypot(playerPos.x - origin.x - fixture.x, playerPos.z - origin.z - fixture.z) <= 1.8) return { id: fixture.id };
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
