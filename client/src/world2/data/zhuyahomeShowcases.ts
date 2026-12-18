import rawData from "./zhuyahomeShowcases.json";
import type { HomeFloorplanId } from "./homeDesignerBlueprint";

export type ZhuyahomeShowcaseId =
  | "villa_pbr"
  | "villa_glass"
  | "set_cafe"
  | "set_office"
  | "set_restaurant"
  | "set_apartment"
  | "set_hotel"
  | "set_police"
  | "set_courtroom"
  | "set_bar"
  | "set_gym"
  | "set_market"
  | "set_ktv"
  | "set_clinic"
  | "set_classroom"
  | "set_library"
  | "set_office_lobby"
  | "set_parking";

export interface ZhuyahomeCatalogItem {
  id: string;
  name: string;
  category: string;
  color: string;
  /** Dimensions in meters (converted from designer-home cm). */
  w: number;
  d: number;
  h: number;
  fit: "contain" | "fill" | "tile";
  rotY: number;
  scale: number;
  yOffset: number;
  preRotX: number;
  preRotZ: number;
  selfLit: boolean;
  glbUrl?: string;
  artworkUrl?: string;
}

export interface ZhuyahomeDoor {
  wall: "N" | "S" | "E" | "W";
  pos: number; // cm from room edge
  len: number; // cm
  h: number;   // cm
  style: string;
}

export interface ZhuyahomeWindow {
  wall: "N" | "S" | "E" | "W";
  pos: number;
  len: number;
  h: number;
  sill: number;
  edgeIndex?: number;
}

export interface ZhuyahomeWallDecor {
  furnitureId: string;
  wall: "N" | "S" | "E" | "W";
  u: number;
  v: number;
  label?: string;
}

export interface ZhuyahomePlacedItem {
  furnitureId: string;
  /** Room-local center coordinates in cm. */
  x: number;
  z: number;
  rotation: number; // degrees
  scaleW?: number;
  scaleD?: number;
  scaleH?: number;
  elevationY?: number; // cm
  mountCeiling?: boolean;
  mirrorX?: boolean;
  mirrorZ?: boolean;
  label?: string;
}

export interface ZhuyahomeRoom {
  id: string;
  name: string;
  /** Floor-plan top-left coordinates and dimensions in cm. */
  x: number;
  y: number;
  w: number;
  d: number;
  poly?: [number, number][] | null;
  hiddenWalls: string[];
  exteriorStyle?: "concrete" | "glass" | "open";
  doors: ZhuyahomeDoor[];
  windows: ZhuyahomeWindow[];
  wallDecor?: ZhuyahomeWallDecor[];
  floorColor?: string | null;
  wallColor?: string | null;
  items: ZhuyahomePlacedItem[];
}

export interface ZhuyahomeExterior {
  facadeSystem: "punched-window" | "curtain-wall";
  wallColor: string;
  roofSlabColor: string;
  windowFrameColor: string;
  glassColor: string;
  roofOverhang: number;
  roofOverhangSouthExtra: number;
  parapetHeight: number;
  woodSoffit: boolean;
  hasRooftop: boolean;
  rooftopGlassRailing: boolean;
}

export interface ZhuyahomeShowcase {
  id: ZhuyahomeShowcaseId;
  sourceId: string;
  name: string;
  badge: string;
  subtitle: string;
  areaSqm: number;
  exterior: ZhuyahomeExterior;
  floors: ZhuyahomeRoom[][];
}

interface RawShowcaseBundle {
  catalog: Record<string, ZhuyahomeCatalogItem>;
  showcases: Record<ZhuyahomeShowcaseId, ZhuyahomeShowcase>;
}

const BUNDLE = rawData as unknown as RawShowcaseBundle;

export const ZHUYAHOME_CATALOG: Record<string, ZhuyahomeCatalogItem> = BUNDLE.catalog;
export const ZHUYAHOME_SHOWCASES: Record<ZhuyahomeShowcaseId, ZhuyahomeShowcase> = BUNDLE.showcases;

/** Standard floor-to-floor height in meters (2.80m clear ceiling + 0.20m slab, matching designer-home). */
export const ZHUYAHOME_FLOOR_H = 3.0;
export const ZHUYAHOME_CLEAR_H = 2.8;

const ZHUYAHOME_IDS = new Set<string>(Object.keys(ZHUYAHOME_SHOWCASES));

export function isZhuyahomeShowcaseId(id: HomeFloorplanId | string | undefined): id is ZhuyahomeShowcaseId {
  return Boolean(id && ZHUYAHOME_IDS.has(id));
}

export function getZhuyahomeShowcase(id: HomeFloorplanId | string | undefined): ZhuyahomeShowcase | null {
  if (!isZhuyahomeShowcaseId(id)) return null;
  return ZHUYAHOME_SHOWCASES[id] ?? null;
}

export interface ShowcaseBounds {
  minXCm: number;
  maxXCm: number;
  minYCm: number;
  maxYCm: number;
  centerXCm: number;
  centerYCm: number;
  widthM: number;
  depthM: number;
  /** Main building bounds excluding detached garage (for villas). */
  mainMinXCm: number;
  mainMaxXCm: number;
  mainMinYCm: number;
  mainMaxYCm: number;
}

export function getShowcaseBounds(sc: ZhuyahomeShowcase): ShowcaseBounds {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  let mainMinX = Infinity, mainMaxX = -Infinity, mainMinY = Infinity, mainMaxY = -Infinity;
  for (const fl of sc.floors) {
    for (const r of fl) {
      minX = Math.min(minX, r.x);
      maxX = Math.max(maxX, r.x + r.w);
      minY = Math.min(minY, r.y);
      maxY = Math.max(maxY, r.y + r.d);
      if (r.id !== "garage") {
        mainMinX = Math.min(mainMinX, r.x);
        mainMaxX = Math.max(mainMaxX, r.x + r.w);
        mainMinY = Math.min(mainMinY, r.y);
        mainMaxY = Math.max(mainMaxY, r.y + r.d);
      }
    }
  }
  if (!Number.isFinite(mainMinX)) {
    mainMinX = minX; mainMaxX = maxX; mainMinY = minY; mainMaxY = maxY;
  }
  // Center on main building so the villa/set sits cleanly at world origin (0, 0)
  const centerXCm = (mainMinX + mainMaxX) / 2;
  const centerYCm = (mainMinY + mainMaxY) / 2;
  return {
    minXCm: minX,
    maxXCm: maxX,
    minYCm: minY,
    maxYCm: maxY,
    centerXCm,
    centerYCm,
    widthM: (mainMaxX - mainMinX) / 100,
    depthM: (mainMaxY - mainMinY) / 100,
    mainMinXCm: mainMinX,
    mainMaxXCm: mainMaxX,
    mainMinYCm: mainMinY,
    mainMaxYCm: mainMaxY,
  };
}

/** Convert floor-plan cm coordinate to centered meters (X = East, Z = South). */
export function cmToWorldXZ(xCm: number, yCm: number, bounds: ShowcaseBounds): [number, number] {
  return [(xCm - bounds.centerXCm) / 100, (yCm - bounds.centerYCm) / 100];
}

/** Compute the recommended walkable player spawn point inside 1F (just inside the main south entrance). */
export function getShowcaseSpawnPoint(sc: ZhuyahomeShowcase): { x: number; z: number; yaw: number } {
  const bounds = getShowcaseBounds(sc);
  const f0 = sc.floors[0] ?? [];
  const living = f0.find((r) => r.id === "living") ?? f0[0];
  if (!living) return { x: 0, z: 2.0, yaw: Math.PI };
  if (sc.id === "villa_pbr" || sc.id === "villa_glass") {
    // Spawn further inside the open living/hallway zone so the trailing third-person camera starts 100% indoors
    const [wx, wz] = cmToWorldXZ(living.x + 155, living.y + living.d - 265, bounds);
    return { x: wx, z: wz, yaw: Math.PI };
  }
  if (sc.id === "set_cafe") {
    // Just inside south double glass door (x=520+80=600, y=520)
    const [wx, wz] = cmToWorldXZ(living.x + 600, living.y + living.d - 90, bounds);
    return { x: wx, z: wz, yaw: Math.PI };
  }
  if (sc.id === "set_office") {
    // South corridor inside entrance
    const [wx, wz] = cmToWorldXZ(living.x + 1340, living.y + living.d - 140, bounds);
    return { x: wx, z: wz, yaw: Math.PI };
  }
  if (sc.id === "set_restaurant") {
    // Just inside main south entrance of dining hall
    const [wx, wz] = cmToWorldXZ(living.x + 1500, living.y + living.d - 110, bounds);
    return { x: wx, z: wz, yaw: Math.PI };
  }
  const [wx, wz] = cmToWorldXZ(living.x + living.w / 2, living.y + living.d - 100, bounds);
  return { x: wx, z: wz, yaw: Math.PI };
}
