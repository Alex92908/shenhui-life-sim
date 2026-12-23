import rawData from "./zhuyahomeShowcases.json";
import { createResidence, residenceCatalog } from "./residenceCollection";
import type { HomeBlueprint, HomeFloorplanId } from "./homeDesignerBlueprint";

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
  omitted?: boolean;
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
  placementId?: string;
  supportId?: string;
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

export const ZHUYAHOME_CATALOG: Record<string, ZhuyahomeCatalogItem> = {
  ...BUNDLE.catalog,
  ...residenceCatalog(BUNDLE.catalog),
  // One model contains both benches and their shared table. Preserve its proportions.
  "seat-diner-booth": { ...BUNDLE.catalog["seat-diner-booth"]!, w: 1.18, d: 2.64, h: 0.99, fit: "contain" },
  "desk-standing": { ...BUNDLE.catalog["desk-standing"]!, h: 0.74, fit: "fill" },
  "chair-ergonomic": { ...BUNDLE.catalog["chair-ergonomic"]!, h: 1.08, fit: "contain" },
};

const restaurant = BUNDLE.showcases.set_restaurant;
const office = BUNDLE.showcases.set_office;
const removedOfficeItems = new Set([
  "plant-potted-pack", "plant-hanging-pothos", "decor-globe", "decor-coffee-mug",
  "decor-books-pile", "decor-tulip", "toy-hunter", "elec-data-center-rack",
]);

function layoutOfficeRoom(room: ZhuyahomeRoom): ZhuyahomeRoom {
  return {
    ...room,
    doors: room.doors.map((door) => {
      if (door.len >= 105) return door;
      const span = door.wall === "N" || door.wall === "S" ? room.w : room.d;
      return { ...door, pos: Math.min(span - 120, Math.max(15, door.pos - (105 - door.len) / 2)), len: 105 };
    }),
    items: room.items.flatMap((item) => {
      if (removedOfficeItems.has(item.furnitureId)) return [];
      if (room.id !== "living") return [item];
      if (!item.mountCeiling && item.x > 1040 && item.x < 1350 && item.z > 1060) return [];
      if (office.floors[0]?.some((enclosed) => enclosed !== room &&
          item.x > enclosed.x && item.x < enclosed.x + enclosed.w &&
          item.z > enclosed.y && item.z < enclosed.y + enclosed.d)) return [];
      // Leave gaps between banks of workstations so occupants can cross the room.
      if (!item.mountCeiling &&
          ((item.x < 390 && ((item.z >= 480 && item.z <= 600) || (item.z >= 920 && item.z <= 1050))) ||
           (item.x > 1750 && item.z >= 1000 && item.z <= 1100))) return [];
      if (!item.mountCeiling && item.x > 390 && item.x < 455 && item.z > 330 && item.z < 1130) return [];
      return [item.x >= 100 && item.x <= 390 ? { ...item, x: item.x - 27 } : item];
    }),
  };
}
const removedRestaurantItems = new Set([
  "dining_table-cafe-small", "outdoor-patio-set", "proc-chandelier-crystal",
  "decor-cocktail", "decor-fruit-bowl", "decor-utensils", "decor-tea-set", "decor-restaurant-sign",
  "decor-coffee-mug", "decor-books-pile", "decor-cutlery", "plant-hanging-pothos", "proc-lantern-pole",
]);

const restaurantTables = new Set([
  "dining_table-mahogany", "dining-marble-round", "dining_table-round-set", "dining_table-cafe-marble",
]);

function layoutRestaurantRoom(room: ZhuyahomeRoom): ZhuyahomeRoom {
  const items = room.items.flatMap((item) => {
    const id = item.furnitureId;
    if (removedRestaurantItems.has(id)) return [];
    if (
      (id === "decor-menu-chalkboard" || id === "decor-welcome-sign") &&
      (item.elevationY ?? 0) > 0
    ) return [];
    if (room.id === "living") {
      if (id === "seat-diner-booth" && item.x !== 2740) return [];
      // Keep the aisle beside the two complete booths and the south entrance clear.
      if (item.x >= 2330 && item.z >= 530 && id !== "seat-diner-booth") return [];
      if (item.x >= 1500 && item.x <= 1680 && item.z >= 855) {
        if (id === "electronics-pos") return [{ ...item, x: item.x + 205, z: 930, elevationY: 115 }];
        return [{ ...item, x: item.x + 205 }];
      }
      if (item.x >= 1370 && item.x < 1500 && item.z >= 915) return [];
    }
    if (id === "dining_table-cafe-rustic") {
      return [{ ...item, furnitureId: "dining-marble-round", scaleW: 0.75, scaleD: 0.75 }];
    }
    if (id === "coffee-marble-rect") return [{ ...item, furnitureId: "coffee-oak-round" }];
    return [item];
  });
  const tables = items.filter((item) => restaurantTables.has(item.furnitureId));
  return {
    ...room,
    items: items.map((chair) => {
      if (!chair.furnitureId.startsWith("chair-")) return chair;
      let table: ZhuyahomePlacedItem | undefined;
      let nearestCm = 142;
      for (const candidate of tables) {
        const distanceCm = Math.hypot(candidate.x - chair.x, candidate.z - chair.z);
        if (distanceCm >= nearestCm) continue;
        table = candidate;
        nearestCm = distanceCm;
      }
      if (!table) return chair;
      const tableSize = ZHUYAHOME_CATALOG[table.furnitureId]!;
      const size = ZHUYAHOME_CATALOG[chair.furnitureId]!;
      const angle = chair.rotation * Math.PI / 180;
      const moveOnX = Math.abs(Math.sin(angle)) > Math.abs(Math.cos(angle));
      const axis = moveOnX ? "x" : "z";
      const tableSpan = moveOnX ? tableSize.w * (table.scaleW ?? 1) : tableSize.d * (table.scaleD ?? 1);
      const minGapCm = (tableSpan + size.d) * 50 + 6;
      const offset = chair[axis] - table[axis];
      if (Math.abs(offset) >= minGapCm) return chair;
      const next = table[axis] + (offset < 0 ? -minGapCm : minGapCm);
      if (next < 0 || next > (moveOnX ? room.w : room.d)) return chair;
      return { ...chair, [axis]: next };
    }),
  };
}

export const ZHUYAHOME_SHOWCASES: Record<ZhuyahomeShowcaseId, ZhuyahomeShowcase> = {
  ...BUNDLE.showcases,
  set_cafe: {
    ...BUNDLE.showcases.set_cafe,
    exterior: {
      ...BUNDLE.showcases.set_cafe.exterior,
      wallColor: "#D3C8B8",
      roofSlabColor: "#65594F",
      roofOverhang: 0.42,
    },
  },
  set_office: {
    ...office,
    floors: office.floors.map((floor) => floor.map(layoutOfficeRoom)),
    exterior: {
      ...BUNDLE.showcases.set_office.exterior,
      wallColor: "#C7CED3",
      roofSlabColor: "#65717D",
      roofOverhang: 0.26,
      roofOverhangSouthExtra: 0.38,
    },
  },
  set_restaurant: {
    ...restaurant,
    exterior: {
      ...restaurant.exterior,
      wallColor: "#C8BDA9",
      roofSlabColor: "#745F4B",
      roofOverhang: 0.44,
      parapetHeight: 0.24,
    },
    floors: restaurant.floors.map((floor) => floor.map(layoutRestaurantRoom)),
  },
};

/** Standard floor-to-floor height in meters (2.80m clear ceiling + 0.20m slab, matching designer-home). */
export const ZHUYAHOME_FLOOR_H = 3.0;
export const ZHUYAHOME_CLEAR_H = 2.8;

const ZHUYAHOME_IDS = new Set<string>(Object.keys(ZHUYAHOME_SHOWCASES));

export function isZhuyahomeShowcaseId(id: HomeFloorplanId | string | undefined): id is ZhuyahomeShowcaseId {
  return Boolean(id && ZHUYAHOME_IDS.has(id));
}

export function isSkippedShowcaseItem(cat: ZhuyahomeCatalogItem | undefined): boolean {
  if (!cat || cat.omitted || cat.category === "vehicle") return true;
  return false;
}

/**
 * Matches zhuyahomeBuilder.ts's exact doorway clearance filter so 2D CAD floorplans
 * NEVER show ghost rectangles for items that get culled by a doorway in 3D!
 */
export function isBlockedByShowcaseDoor(
  room: ZhuyahomeRoom,
  floorRooms: readonly ZhuyahomeRoom[],
  item: ZhuyahomePlacedItem,
): boolean {
  const cat = ZHUYAHOME_CATALOG[item.furnitureId];
  if (!cat || item.mountCeiling || (item.elevationY ?? 0) >= 25) return false;
  const targetH = cat.h * (item.scaleH ?? 1);
  if (targetH <= 0.18 || cat.category === "rug" || cat.category === "vehicle") return false;
  const wx = room.x + item.x;
  const wz = room.y + item.z;
  const yaw = ((item.rotation ?? 0) * Math.PI) / 180;
  const wCm = cat.w * (item.scaleW ?? 1) * 100;
  const dCm = cat.d * (item.scaleD ?? 1) * 100;
  for (const r of floorRooms) {
    for (const d of r.doors) {
      let dxDoor = 0;
      let dzDoor = 0;
      let horiz = true;
      if (d.wall === "N") {
        dxDoor = r.x + d.pos + d.len / 2;
        dzDoor = r.y;
        horiz = true;
      } else if (d.wall === "S") {
        dxDoor = r.x + d.pos + d.len / 2;
        dzDoor = r.y + r.d;
        horiz = true;
      } else if (d.wall === "W") {
        dxDoor = r.x;
        dzDoor = r.y + d.pos + d.len / 2;
        horiz = false;
      } else if (d.wall === "E") {
        dxDoor = r.x + r.w;
        dzDoor = r.y + d.pos + d.len / 2;
        horiz = false;
      } else {
        continue;
      }
      const halfAlong = horiz
        ? (wCm * Math.abs(Math.cos(yaw)) + dCm * Math.abs(Math.sin(yaw))) / 2
        : (wCm * Math.abs(Math.sin(yaw)) + dCm * Math.abs(Math.cos(yaw))) / 2;
      const halfPerp = horiz
        ? (wCm * Math.abs(Math.sin(yaw)) + dCm * Math.abs(Math.cos(yaw))) / 2
        : (wCm * Math.abs(Math.cos(yaw)) + dCm * Math.abs(Math.sin(yaw))) / 2;
      const distAlong = horiz ? Math.abs(wx - dxDoor) : Math.abs(wz - dzDoor);
      const distPerp = horiz ? Math.abs(wz - dzDoor) : Math.abs(wx - dxDoor);
      if (distAlong < d.len / 2 + halfAlong && distPerp < 78 + halfPerp) {
        return true;
      }
    }
  }
  return false;
}

export function isMovableShowcaseItem(item: ZhuyahomePlacedItem): boolean {
  const cat = ZHUYAHOME_CATALOG[item.furnitureId];
  if (isSkippedShowcaseItem(cat)) return false;
  const category = cat?.category ?? "";
  if (item.elevationY || item.mountCeiling) return false;
  // Allow moving & rotating all floor-standing furniture (sofas, beds, cabinets, tables, chairs,
  // TV stands, wardrobes, plants, appliances, rugs, etc.) while keeping wall/structural fixtures fixed.
  return !/^(?:artwork|ceiling_light|range_hood|stair|stairs|door|window|pool|vehicle|car|moto)$/i.test(category);
}

const preparedShowcases = new Map<string, ZhuyahomeShowcase>();

export function getZhuyahomeShowcase(id: HomeFloorplanId | string | undefined, blueprint?: HomeBlueprint): ZhuyahomeShowcase | null {
  if (!isZhuyahomeShowcaseId(id)) return null;
  const cacheKey = `${id}:${!blueprint || blueprint.residenceVersion === 1 ? "current" : "legacy"}`;
  let prepared = preparedShowcases.get(cacheKey);
  if (!prepared) {
    const legacy = ZHUYAHOME_SHOWCASES[id];
    const original = (id === "villa_pbr" || id === "villa_glass") && (!blueprint || blueprint.residenceVersion === 1)
      ? createResidence(legacy, id === "villa_glass") : legacy;
    prepared = {
      ...original,
      floors: original.floors.map((floor, fi) => floor.map((room) => {
        const items = room.items.map((item) => {
          const cat = ZHUYAHOME_CATALOG[item.furnitureId];
          // Fix wall-mounted range hoods (e.g. hood-side-black) that lacked elevationY and dropped to the floor!
          const fixedElevationY =
            cat?.category === "range_hood" && !(item.elevationY && item.elevationY > 0) && !(cat.yOffset && cat.yOffset > 0.5)
              ? 162
              : item.elevationY;
          return {
            ...item,
            ...(fixedElevationY !== undefined ? { elevationY: fixedElevationY } : {}),
            placementId: `${fi}/${room.id}/${item.furnitureId}/${item.x}/${item.z}`,
          };
        });
        return {
          ...room,
          items: items.flatMap((item) => {
            if (!item.elevationY || !/^(decor-(?:dinner|tableware|cutlery|tea|coffee|fruit|books|cappuccino|cocktail|globe)|electronics-pos|elec-(?:personal-computer|keyboard|monitor)|lamp-desk-)/.test(item.furnitureId)) return [item];
            let support: typeof item | undefined;
            let best = Infinity;
            for (const table of items) {
              const cat = ZHUYAHOME_CATALOG[table.furnitureId];
              if (!cat || table.elevationY || !/table|counter|bar|desk/.test(cat.category)) continue;
              const gap = Math.abs(cat.h * (table.scaleH ?? 1) * 100 - item.elevationY);
              if (gap > 52) continue;
              const dx = item.x - table.x;
              const dz = item.z - table.z;
              const yaw = table.rotation * Math.PI / 180;
              if (Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) > cat.w * (table.scaleW ?? 1) * 50 + 13 ||
                  Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw)) > cat.d * (table.scaleD ?? 1) * 50 + 13) continue;
              const score = Math.hypot(dx, dz) + gap * 0.5;
              if (score < best) { support = table; best = score; }
            }
            return support ? [{ ...item, supportId: support.placementId }] : [];
          }),
        };
      })),
    };
    preparedShowcases.set(cacheKey, prepared);
  }
  const moves = blueprint?.floorplanId === id ? blueprint.showcaseMoves : undefined;
  const deletedList = blueprint?.floorplanId === id ? blueprint.showcaseDeleted : undefined;
  const deletedSet = deletedList?.length ? new Set(deletedList) : null;
  const rawScale = blueprint?.floorplanId === id ? blueprint.showcaseScale : undefined;
  const roomScales = blueprint?.floorplanId === id ? blueprint.showcaseRoomScales : undefined;
  const roomEdits = blueprint?.floorplanId === id ? blueprint.showcaseRoomEdits : undefined;
  const sx = rawScale && Number.isFinite(rawScale.x) ? Math.max(0.75, Math.min(1.45, rawScale.x)) : 1;
  const sz = rawScale && Number.isFinite(rawScale.z) ? Math.max(0.75, Math.min(1.45, rawScale.z)) : 1;
  const hasScale = Math.abs(sx - 1) > 1e-3 || Math.abs(sz - 1) > 1e-3;
  const hasRoomScales = Boolean(roomScales && Object.keys(roomScales).length);
  const hasRoomEdits = Boolean(roomEdits && Object.keys(roomEdits).length);
  const hasMoves = Boolean(moves && Object.keys(moves).length);
  const hideGarage = blueprint?.floorplanId === id && blueprint?.yard?.garage === false;
  if (!hasScale && !hasRoomScales && !hasRoomEdits && !hasMoves && !deletedSet && !hideGarage) return prepared;
  return {
    ...prepared,
    floors: prepared.floors.map((floor) => floor.filter((r) => !(hideGarage && r.id === "garage")).map((baseRoom) => {
      const rs = roomScales?.[baseRoom.id];
      const re = roomEdits?.[baseRoom.id];
      const rw = rs && Number.isFinite(rs.w) ? Math.max(0.65, Math.min(1.6, rs.w)) : 1;
      const rd = rs && Number.isFinite(rs.d) ? Math.max(0.65, Math.min(1.6, rs.d)) : 1;
      const effSx = sx * rw;
      const effSz = sz * rd;
      const edx = re && Number.isFinite(re.dx) ? re.dx : 0;
      const edy = re && Number.isFinite(re.dy) ? re.dy : 0;
      const edw = re && Number.isFinite(re.dw) ? re.dw : 0;
      const edd = re && Number.isFinite(re.dd) ? re.dd : 0;
      const roomScaled =
        hasScale ||
        Math.abs(rw - 1) > 1e-3 ||
        Math.abs(rd - 1) > 1e-3 ||
        edx !== 0 ||
        edy !== 0 ||
        edw !== 0 ||
        edd !== 0;
      const baseW = Math.round(baseRoom.w * sx);
      const baseD = Math.round(baseRoom.d * sz);
      const scaledW = Math.round(baseRoom.w * effSx);
      const scaledD = Math.round(baseRoom.d * effSz);
      const nextW = Math.max(140, scaledW + edw);
      const nextD = Math.max(140, scaledD + edd);
      // Keep individual scale centered, then apply directional wall edge drag offsets (edx, edy)
      const dxRoom = Math.round((baseW - scaledW) * 0.5) + edx;
      const dyRoom = Math.round((baseD - scaledD) * 0.5) + edy;
      const polyScaleX = baseRoom.w > 0 ? nextW / baseRoom.w : effSx;
      const polyScaleZ = baseRoom.d > 0 ? nextD / baseRoom.d : effSz;
      const room: ZhuyahomeRoom = roomScaled
        ? {
            ...baseRoom,
            x: Math.round(baseRoom.x * sx) + dxRoom,
            y: Math.round(baseRoom.y * sz) + dyRoom,
            w: nextW,
            d: nextD,
            ...(baseRoom.poly
              ? { poly: baseRoom.poly.map(([px, py]) => [Math.round(px * polyScaleX), Math.round(py * polyScaleZ)] as [number, number]) }
              : {}),
            items: baseRoom.items.map((it) => {
              const cat = ZHUYAHOME_CATALOG[it.furnitureId];
              const yaw = ((it.rotation || 0) * Math.PI) / 180;
              const hw = cat ? cat.w * (it.scaleW ?? 1) * 50 : 25;
              const hd = cat ? cat.d * (it.scaleD ?? 1) * 50 : 25;
              const mX = Math.min(nextW * 0.44, Math.abs(Math.cos(yaw)) * hw + Math.abs(Math.sin(yaw)) * hd + 4);
              const mZ = Math.min(nextD * 0.44, Math.abs(Math.sin(yaw)) * hw + Math.abs(Math.cos(yaw)) * hd + 4);
              return {
                ...it,
                x: Math.max(mX, Math.min(nextW - mX, Math.round(it.x * polyScaleX))),
                z: Math.max(mZ, Math.min(nextD - mZ, Math.round(it.z * polyScaleZ))),
              };
            }),
          }
        : baseRoom;
      const filteredItems = deletedSet
        ? room.items.filter((it) => !(it.placementId && deletedSet.has(it.placementId)) && !(it.supportId && deletedSet.has(it.supportId)))
        : room.items;
      if (!hasMoves || !moves) {
        return deletedSet ? { ...room, items: filteredItems } : room;
      }
      const original = new Map(filteredItems.map((item) => [item.placementId, item]));
      const offset = (item: ZhuyahomePlacedItem) => {
        const move = item.placementId ? moves[item.placementId] : undefined;
        if (!isMovableShowcaseItem(item) || !move || !Number.isFinite(move.x) || !Number.isFinite(move.z)) {
          return { x: 0, z: 0, rotation: undefined as number | undefined };
        }
        return {
          x: Math.min(room.w - 10, Math.max(10, move.x)) - item.x,
          z: Math.min(room.d - 10, Math.max(10, move.z)) - item.z,
          rotation: Number.isFinite(move.rotation) ? move.rotation : undefined,
        };
      };
      return {
        ...room,
        items: filteredItems.map((item) => {
          const delta = offset(original.get(item.supportId) ?? item);
          const ownMove = item.placementId ? moves[item.placementId] : undefined;
          return {
            ...item,
            x: item.x + delta.x,
            z: item.z + delta.z,
            rotation: ownMove && Number.isFinite(ownMove.rotation) ? ownMove.rotation! : item.rotation,
          };
        }),
      };
    })),
  };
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
    if (sc.sourceId.startsWith("residence-")) {
      const [x, z] = cmToWorldXZ(living.x + living.w * 0.87, living.y + 55, bounds);
      return { x, z, yaw: Math.PI };
    }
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
    const [wx, wz] = cmToWorldXZ(living.x + 1180, living.y + living.d - 140, bounds);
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
