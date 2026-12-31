// Bay Area Life 2.0 — renderer: buildings (real meters).
//
// The SliceCity contract lives in `../cityData`; the complete 175-footprint
// snapshot is `../data/slice-city.json`, expanded Nanshan bbox, OSM base 2026-11-13T15:44:50Z.
// Coordinate convention: x east, z south, y up, meters, origin = bbox center.
//
// What this file does:
//   * `buildBuildings(city, materials, opts?)` — every building as an
//     extruded footprint prism at its real height, built from per-edge wall
//     quads (not ExtrudeGeometry) so each wall face gets whole-tile facade
//     UVs, exactly like the 10h `tileBoxUVs` rule (one tile per 2.6 m,
//     repeats rounded to whole tiles, windows never cut mid-pane).
//   * Facades reuse the 10h technique: a procedural canvas texture (daylight
//     windows) + a matching emissive canvas (same window layout on black),
//     one pair per kind, shared across all buildings. No per-building
//     materials: 5 facade materials (office / residential / commercial /
//     civic / glassy) + 3 trim materials (matte / sign / dark).
//   * Mapped ground footprints remain the building mass through the roof;
//     unseen upper-floor profiles are never inferred from a random style.
//     Facade materials, parapets, and rooftop equipment add detail without
//     moving the mapped wall. Residential fronts get balconies; commercial
//     ground floors get a glass shopfront + sign band.
//   * Enterable buildings get a REAL door opening: the front wall is split
//     around a 2.2 x 3.0 m portal, with a recessed dark interior (back +
//     sides + top quads, 0.4 m deep) and a sign-board mesh above — geometry,
//     not a flat texture.
//   * Chunking: a building whose footprint crosses chunk borders is CLIPPED
//     to the chunk rect (Sutherland-Hodgman, pure data) by `buildBuildings`
//     when `opts.clipRect` is set, so neighbouring chunks continue the same
//     wall with no gap and no duplicate (no z-fighting). Door / balcony /
//     roof props are built only in the chunk holding their anchor point.
//   * Ownership (10g rule): all geometries in the returned group are
//     chunk-owned and freed by `disposeBuildings`; the shared materials and
//     textures are NEVER disposed here.
//
// Pure-data helpers (no THREE) are exported for the Node smoke test:
// `enuFromLatLon`, `clipPolygonToRect`, `clipBuildingToRect`,
// `footprintBBox`, `footprintArea`, `doorPositionFor`, `setbackFor`.
import * as THREE from "three";
import huaqiaoFacadePilot from "../data/huaqiaoFacadePilot.json";
import { clipGeometrySteps } from "./clipGeometry";
import { cutPodiumVehiclePassageSteps, hasPodiumVehiclePassage, overlapsPodiumVehiclePassages } from "./westKowloonVehiclePassages";
import { createGLTFLoader } from "../gameplay/modelLoader";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { buildingDisplayName, type SliceBuilding, type SliceCity } from "../cityData";
import { attachWorldSpaceNightWindows, type NightWindowUniform } from "./nightBuildingShader";

/** Re-exported so roads.ts / streaming.ts can import the contract from here. */
export type { SliceBuilding, SliceCity, SliceRoad } from "../cityData";

/** One facade tile per 2.6 m of frontage and height (10h `FACADE_TILE`). */
export const FACADE_TILE = 2.6;
/** Setback threshold: towers taller than this get one setback (10h rule). */
export const SETBACK_HEIGHT_M = 60;
/** Ground-floor height for shopfront / enterable treatment. */
export const GROUND_FLOOR_H = 3.2;
/** Door opening (enterable buildings): 2.2 m wide x 3.0 m high, 0.4 m deep. */
export const DOOR_W = 2.2;
export const DOOR_H = 3.0;
export const DOOR_DEPTH = 0.4;

/* ---- pure helpers ---- */

/** Deterministic string hash (same shape as the 10g `hash`). */
export function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Seeded PRNG (mulberry32) — deterministic per building, like MapView's `mulberry`. */
export function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Lat/lon -> ENU meters: use `latLonToEnu` from ../cityData (canonical,
   M_PER_DEG = 111320 on both axes). No local copy — one conversion. */

export interface BBox {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}
export function footprintBBox(footprint: [number, number][]): BBox {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of footprint) {
    if (x < minX) minX = x;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (z > maxZ) maxZ = z;
  }
  return { minX, minZ, maxX, maxZ };
}

/** Shoelace area (m^2) of a footprint polygon. */
export function footprintArea(footprint: [number, number][]): number {
  let a = 0;
  for (let i = 0; i < footprint.length; i++) {
    const [x1, z1] = footprint[i]!;
    const [x2, z2] = footprint[(i + 1) % footprint.length]!;
    a += x1 * z2 - x2 * z1;
  }
  return Math.abs(a) / 2;
}

function centroidOf(footprint: [number, number][]): [number, number] {
  let x = 0;
  let z = 0;
  for (const [px, pz] of footprint) {
    x += px;
    z += pz;
  }
  return [x / Math.max(1, footprint.length), z / Math.max(1, footprint.length)];
}

/**
 * Sutherland-Hodgman clip of a polygon against an axis-aligned rect.
 * Pure data, no THREE. Returns the clipped polygon, or null when nothing
 * of the polygon lies inside the rect. The clip region is convex, so the
 * result is a single (possibly concave) polygon.
 */
export function clipPolygonToRect(
  poly: [number, number][],
  rect: BBox,
): [number, number][] | null {
  let out: [number, number][] = poly.slice();
  // Clip against x >= minX, x <= maxX, z >= minZ, z <= maxZ in turn.
  const edges: {
    inside: (p: [number, number]) => boolean;
    intersect: (a: [number, number], b: [number, number]) => [number, number];
  }[] = [
    {
      inside: (p) => p[0] >= rect.minX,
      intersect: (a, b) => {
        const t = (rect.minX - a[0]) / (b[0] - a[0]);
        return [rect.minX, a[1] + (b[1] - a[1]) * t];
      },
    },
    {
      inside: (p) => p[0] <= rect.maxX,
      intersect: (a, b) => {
        const t = (rect.maxX - a[0]) / (b[0] - a[0]);
        return [rect.maxX, a[1] + (b[1] - a[1]) * t];
      },
    },
    {
      inside: (p) => p[1] >= rect.minZ,
      intersect: (a, b) => {
        const t = (rect.minZ - a[1]) / (b[1] - a[1]);
        return [a[0] + (b[0] - a[0]) * t, rect.minZ];
      },
    },
    {
      inside: (p) => p[1] <= rect.maxZ,
      intersect: (a, b) => {
        const t = (rect.maxZ - a[1]) / (b[1] - a[1]);
        return [a[0] + (b[0] - a[0]) * t, rect.maxZ];
      },
    },
  ];
  for (const edge of edges) {
    if (out.length === 0) break;
    const next: [number, number][] = [];
    for (let i = 0; i < out.length; i++) {
      const cur = out[i]!;
      const prev = out[(i + out.length - 1) % out.length]!;
      const curIn = edge.inside(cur);
      const prevIn = edge.inside(prev);
      if (curIn) {
        if (!prevIn) next.push(edge.intersect(prev, cur));
        next.push(cur);
      } else if (prevIn) {
        next.push(edge.intersect(prev, cur));
      }
    }
    out = next;
  }
  // Drop degenerate slivers (a wall clipped to a line has no area).
  if (out.length < 3 || footprintArea(out) < 0.5) return null;
  return out;
}

/** A building with its footprint clipped to `rect`, or null when it does not reach the rect. */
export function clipBuildingToRect(b: SliceBuilding, rect: BBox): SliceBuilding | null {
  const clipped = clipPolygonToRect(b.footprint, rect);
  if (!clipped) return null;
  return { ...b, footprint: clipped };
}

/** Setback split for towers: null when no setback applies. */
export function setbackFor(
  height: number,
): { lowerH: number; upperScale: number } | null {
  if (height <= SETBACK_HEIGHT_M) return null;
  return { lowerH: height * 0.6, upperScale: 0.76 };
}

/** Door anchor from a surveyed entrance or the centre of the longest edge. */
export function doorPositionFor(b: SliceBuilding): {
  x: number;
  z: number;
  nx: number;
  nz: number;
  edgeLength: number;
} {
  const [originX, originZ] = b.footprint[0]!;
  const winding = b.footprint.reduce((area, [x, z], i) => {
    const [nextX, nextZ] = b.footprint[(i + 1) % b.footprint.length]!;
    return area + (x - originX) * (nextZ - originZ) - (nextX - originX) * (z - originZ);
  }, 0) >= 0 ? 1 : -1;
  let best = -Infinity;
  let fraction = 0.5;
  let bestA: [number, number] = b.footprint[0]!;
  let bestB: [number, number] = b.footprint[1] ?? b.footprint[0]!;
  for (let i = 0; i < b.footprint.length; i++) {
    const a = b.footprint[i]!;
    const p = b.footprint[(i + 1) % b.footprint.length]!;
    const len = Math.hypot(p[0] - a[0], p[1] - a[1]);
    if (len < 0.1) continue;
    const edgeT = b.entrance ? Math.min(1, Math.max(0, ((b.entrance[0] - a[0]) * (p[0] - a[0]) +
      (b.entrance[1] - a[1]) * (p[1] - a[1])) / (len * len))) : 0.5;
    const score = b.entrance ? -Math.hypot(a[0] + edgeT * (p[0] - a[0]) - b.entrance[0],
      a[1] + edgeT * (p[1] - a[1]) - b.entrance[1]) : len;
    if (score > best) {
      best = score;
      fraction = b.entrance && len > 3.3 ? THREE.MathUtils.clamp(edgeT, 1.65 / len, 1 - 1.65 / len) : 0.5;
      bestA = a;
      bestB = p;
    }
  }
  const mx = THREE.MathUtils.lerp(bestA[0], bestB[0], fraction);
  const mz = THREE.MathUtils.lerp(bestA[1], bestB[1], fraction);
  // Ring winding determines which side is outdoors, even in concave courtyards.
  const dx = bestB[0] - bestA[0];
  const dz = bestB[1] - bestA[1];
  const len = Math.hypot(dx, dz) || 1;
  return { x: mx, z: mz, nx: winding * dz / len, nz: -winding * dx / len, edgeLength: len };
}

/* ---- facade textures (10h technique, per kind) ---- */

interface FacadeSpec {
  /** Window rects [x, y, w, h] inside the 128x128 tile, and which are lit at night. */
  windows: { x: number; y: number; w: number; h: number; lit: boolean }[];
  wall: string;
  glass: string;
  glint: string;
}

function facadeSpec(kind: SliceBuilding["kind"]): FacadeSpec {
  const rnd = mulberry(7); // same seed as 10h: lit windows match day/night
  // Balanced occupancy (~28%) reads as lively city windows at night without
  // lighting every single floor into one solid block.
  const lit = () => rnd() > 0.72;
  switch (kind) {
    case "office":
      // Dense grid: three narrow bays per tile.
      return {
        wall: "#eef0f0",
        glass: "#2b3644",
        glint: "#7fa8c8",
        windows: [6, 48, 90].map((x) => ({ x, y: 24, w: 32, h: 56, lit: lit() })),
      };
    case "residential":
      // 10h layout: two windows, warm wall; balconies are geometry (see below).
      return {
        wall: "#efe6d2",
        glass: "#232c38",
        glint: "#7fa8c8",
        windows: [16, 72].map((x) => ({ x, y: 24, w: 40, h: 56, lit: lit() })),
      };
    case "commercial":
      // Wide glass panes (upper floors; the ground floor is a real shopfront).
      return {
        wall: "#e6ddcb",
        glass: "#2a3542",
        glint: "#9fc4d8",
        windows: [8, 68].map((x) => ({ x, y: 20, w: 52, h: 64, lit: lit() })),
      };
    case "public":
    case "other":
    default:
      // Civic: tall panes, pale stone wall.
      return {
        wall: "#e9ecec",
        glass: "#2b3644",
        glint: "#7fa8c8",
        windows: [16, 72].map((x) => ({ x, y: 16, w: 40, h: 72, lit: lit() })),
      };
  }
}

function paintFacadeCanvas(kind: SliceBuilding["kind"], emissive: boolean, variant = 0): HTMLCanvasElement {
  const spec = facadeSpec(kind);
  if (variant > 0) {
    const palettes: Record<SliceBuilding["kind"], string[]> = {
      residential: ["#ebe8e1", "#e4ded4", "#dfe5e8", "#e6e3dc", "#eae5da"],
      office: ["#dce5ec", "#cfdbe6", "#e6e4de", "#d4e0e9", "#dfe3e8"],
      commercial: ["#ebe2d5", "#e2d7c6", "#dfe6e8", "#d8e3ea", "#e8dfd2"],
      public: ["#e2e3de", "#d6dad8", "#dfd9ce", "#d4dfdf", "#e0dcd4"],
      other: ["#dfdbd2", "#d4dad8", "#ddd6ca", "#d6e0e5", "#dedcd2"],
    };
    spec.wall = palettes[kind][(variant - 1) % 5]!;
    // Six distinct window languages: paired apartments, ribbon glazing,
    // narrow office bays, small punched windows, and tall residential bays.
    // The same deterministic style is reused by every chunk of a building.
    const layouts: { x: number; y: number; w: number; h: number }[][] = [
      [{ x: 12, y: 24, w: 40, h: 72 }, { x: 76, y: 24, w: 40, h: 72 }],
      [{ x: 5, y: 32, w: 118, h: 54 }],
      [{ x: 7, y: 12, w: 25, h: 104 }, { x: 52, y: 12, w: 25, h: 104 }, { x: 96, y: 12, w: 25, h: 104 }],
      [{ x: 10, y: 20, w: 32, h: 38 }, { x: 86, y: 20, w: 32, h: 38 }, { x: 10, y: 70, w: 32, h: 38 }, { x: 86, y: 70, w: 32, h: 38 }],
      [{ x: 15, y: 14, w: 42, h: 100 }, { x: 71, y: 14, w: 42, h: 100 }],
    ];
    const vRnd = mulberry(19 + variant * 37);
    spec.windows = layouts[(variant - 1) % layouts.length]!.map((window, index) => ({
      ...window,
      lit: vRnd() > 0.68 || index === variant % 2,
    }));
  }
  const c = document.createElement("canvas");
  // A 4x working canvas keeps the repeating facade tile crisp at street
  // distance. The former 128px tile made every wall read as a blurry box.
  c.width = 512;
  c.height = 512;
  const g = c.getContext("2d")!;
  g.scale(4, 4);
  g.fillStyle = emissive ? "#000000" : spec.wall;
  g.fillRect(0, 0, 128, 128);
  if (!emissive) {
    // Crisp architectural stone/aluminum cladding panel seams + floor-slab relief
    // (no random per-pixel noise that shimmers at distance — clean structural lines only).
    g.fillStyle = "rgba(38,45,54,0.18)";
    g.fillRect(0, 0, 2, 128);
    g.fillRect(126, 0, 2, 128);
    g.fillRect(63, 0, 1.5, 128);
    g.fillStyle = "rgba(255,255,255,0.22)";
    g.fillRect(0, 3, 128, 2);
    g.fillRect(0, 116, 128, 2);
    g.fillStyle = "rgba(24,30,38,0.10)";
    g.fillRect(0, 62, 128, 1.5);
    g.fillRect(0, 123, 128, 5);
  }
  for (const w of spec.windows) {
    if (!emissive) {
      // Recess shadow, projecting sill and header; all details remain in
      // the shared atlas, so chunk streaming does not multiply draw calls.
      g.fillStyle = "rgba(20,25,30,0.34)";
      g.fillRect(w.x - 3, w.y - 3, w.w + 6, w.h + 8);
      g.fillStyle = "rgba(250,246,235,0.9)";
      g.fillRect(w.x - 3, w.y - 3, w.w + 6, 3);
      g.fillRect(w.x - 3, w.y + w.h + 2, w.w + 6, 4);
    }
    g.fillStyle = emissive ? (w.lit ? "#f5ebd9" : "#0b1118") : spec.glass;
    g.fillRect(w.x, w.y, w.w, w.h);
    if (!emissive) {
      // Clean architectural daytime low-E glass depth (NEVER paint loud yellow/beige squares in daylight!)
      const roomGrad = g.createLinearGradient(w.x, w.y, w.x, w.y + w.h);
      roomGrad.addColorStop(0, spec.glint);
      roomGrad.addColorStop(0.28, "#4c6c88");
      roomGrad.addColorStop(0.74, "#293d52");
      roomGrad.addColorStop(1, "#182534");
      g.fillStyle = roomGrad;
      g.fillRect(w.x + 2, w.y + 2, w.w - 4, w.h - 4);
      // Subtle recessed top venetian blind louver shadow
      g.fillStyle = "rgba(185,214,238,0.24)";
      g.fillRect(w.x + 4, w.y + 4, w.w - 8, 3);
      g.fillRect(w.x + 4, w.y + 10, w.w - 8, 2);
      // Lower desk / furniture silhouette inside the room
      g.fillStyle = "rgba(18,24,32,0.52)";
      g.fillRect(w.x + 4, w.y + w.h - 14, (w.w - 8) * 0.62, 11);
      // Diagonal sky reflection sheen across glass pane
      g.fillStyle = "rgba(255,255,255,0.14)";
      g.beginPath();
      g.moveTo(w.x + 2, w.y + w.h - 6);
      g.lineTo(w.x + w.w * 0.45, w.y + 2);
      g.lineTo(w.x + w.w * 0.65, w.y + 2);
      g.lineTo(w.x + 10, w.y + w.h - 2);
      g.closePath();
      g.fill();
      // Sleek dark anodized aluminum mullions (replaces chunky cream bars)
      g.fillStyle = "rgba(34,42,52,0.92)";
      if (variant !== 3) g.fillRect(w.x + w.w / 2 - 1.5, w.y, 3, w.h);
      if (variant === 0 || variant === 4) g.fillRect(w.x, w.y + w.h / 2 - 1.5, w.w, 3);
      if (variant === 5) {
        g.fillRect(w.x, w.y + w.h / 3 - 1, w.w, 2);
        g.fillRect(w.x, w.y + w.h * 2 / 3 - 1, w.w, 2);
      }
    } else {
      if (w.lit) {
        // Night interior depth: warm ceiling fixture + amber back wall + dark desk silhouette
        const nightGrad = g.createLinearGradient(w.x, w.y, w.x, w.y + w.h);
        nightGrad.addColorStop(0, "#fff9eb");
        nightGrad.addColorStop(0.35, "#ffd99c");
        nightGrad.addColorStop(0.8, "#d48b46");
        nightGrad.addColorStop(1, "#3b2310");
        g.fillStyle = nightGrad;
        g.fillRect(w.x + 2, w.y + 2, w.w - 4, w.h - 4);
        g.fillStyle = "#12151a";
        g.fillRect(w.x + 5, w.y + w.h - 13, (w.w - 10) * 0.58, 10);
      }
      g.fillStyle = "#000000";
      if (variant !== 3) g.fillRect(w.x + w.w / 2 - 2, w.y, 4, w.h);
      if (variant === 0 || variant === 4) g.fillRect(w.x, w.y + w.h / 2 - 2, w.w, 4);
      if (variant === 5) {
        g.fillRect(w.x, w.y + w.h / 3 - 1, w.w, 2);
        g.fillRect(w.x, w.y + w.h * 2 / 3 - 1, w.w, 2);
      }
    }
  }
  if (!emissive) {
    g.fillStyle = "#d8d0bd";
    g.fillRect(0, 118, 128, 5);
    g.fillStyle = "rgba(0,0,0,0.10)";
    g.fillRect(0, 123, 128, 5);
  }
  return c;
}

function canvasTexture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  // Grazing street views minify many repeated window tiles; higher anisotropy
  // prevents them from breaking into crawling dark speckles during movement.
  tex.anisotropy = 16;
  return tex;
}

/* ---- shared materials ---- */

export interface BuildingMaterials {
  /** Per-kind facade materials (the 5 facade materials). */
  office: THREE.MeshStandardMaterial;
  residential: THREE.MeshStandardMaterial;
  commercial: THREE.MeshStandardMaterial;
  civic: THREE.MeshStandardMaterial;
  /** Tall towers (> 60 m upper tier) + shopfront glass. */
  glassy: THREE.MeshStandardMaterial;
  /** Roofs, parapets, AC/tanks, balconies, doorsteps. */
  matte: THREE.MeshStandardMaterial;
  /** Sign bands + door sign boards (unlit so they read in shade). */
  sign: THREE.MeshBasicMaterial;
  /** Recessed doorway interiors. */
  dark: THREE.MeshStandardMaterial;
  /** Shared O(1) night-window & 1F street-podium uniform across foreground/fallback buildings. */
  nightUniform?: NightWindowUniform;
  /** Shared atlas and UV lookup for real OSM building-name plaques. */
  nameSign: THREE.MeshBasicMaterial;
  nameLabels: Map<string, { u0: number; u1: number; v0: number; v1: number }>;
  /** Owned textures (disposed only by `disposeBuildingMaterials`). */
  textures: THREE.Texture[];
  variants: Record<string, THREE.MeshStandardMaterial>;
  variantCount: number;
  /** Authored entrances keyed by building id. Chunk builds batch them with other opaque trim. */
  storefronts?: ReadonlyMap<string, THREE.BufferGeometry>;
  /** Ground-floor frontages mounted separately on the mapped building. */
  mountedStorefronts?: ReadonlySet<string>;
}

/** The dessert shop uses its own modeled ground-floor frontage. */
export const DESSERT_STOREFRONT_BUILDING_ID = "b489928265";

/** Nanshan pilot entrances. */
export const NANSHAN_STOREFRONTS: Record<string, string> = {
  [DESSERT_STOREFRONT_BUILDING_ID]: "nanshan-storefront.glb",
  b489345499: "nanshan-awning.glb",
  b489345498: "nanshan-lobby.glb",
};

/** 8 Blender-authored ground-floor storefront and portal archetypes shared across all 11 GBA cities. */
export const GBA_STOREFRONT_CATALOG: Record<string, string> = {
  ...NANSHAN_STOREFRONTS,
  "style:masonry": "nanshan-storefront.glb",
  "style:awning": "nanshan-awning.glb",
  "style:lobby": "nanshan-lobby.glb",
  "style:qilou": "gba-qilou.glb?v=2",
  "style:hk_shop": "gba-hk-shop.glb?v=2",
  "style:residential": "gba-residential.glb?v=2",
  "style:civic": "gba-civic.glb?v=2",
  "style:convenience": "gba-convenience.glb?v=2",
};

/** Select a region- and building-kind-appropriate Blender entrance key for any building across the 11 GBA cities. */
export function selectGbaStorefrontKey(building: SliceBuilding, door: { x: number; z: number }): string {
  if (building.id in NANSHAN_STOREFRONTS) return building.id;
  const h = hashStr(building.id);
  const name = building.venue?.name ?? building.name ?? "";
  // Rough spatial region classification in shared ENU (origin = Shenzhen Nanshan)
  const isHkOrMacau = door.z > 9000 || (door.x < -32000 && door.z > 20000);
  const isLingnanCore = door.z < -22000 || door.x < -18000; // Guangzhou, Foshan, Jiangmen, Zhaoqing, Zhongshan, Dongguan

  if (/超市|便利店|7-Eleven|全家|美宜佳|百佳|惠康|supermarket|convenience/i.test(name)) {
    return "style:convenience";
  }
  if (building.kind === "public" || /医院|学校|图书馆|政府|剧院|法院|祠|寺|庙|hospital|school|library/i.test(name)) {
    return "style:civic";
  }
  if (building.kind === "office" || building.enterable?.role === "office" || building.height >= 45) {
    return h % 3 === 0 ? "style:masonry" : "style:lobby";
  }
  if (building.kind === "commercial" || building.enterable?.role === "shop") {
    if (isHkOrMacau) {
      return (["style:hk_shop", "style:hk_shop", "style:convenience", "style:awning"] as const)[h % 4]!;
    }
    if (isLingnanCore) {
      return (["style:qilou", "style:qilou", "style:awning", "style:convenience"] as const)[h % 4]!;
    }
    return (["style:awning", "style:masonry", "style:convenience", "style:qilou", "style:hk_shop"] as const)[h % 5]!;
  }
  if (building.kind === "residential") {
    if (isLingnanCore && building.height <= 24 && h % 3 === 0) return "style:qilou";
    if (isHkOrMacau && h % 3 === 0) return "style:hk_shop";
    return h % 4 === 0 ? "style:lobby" : "style:residential";
  }
  return (["style:residential", "style:masonry", "style:civic", "style:lobby"] as const)[h % 4]!;
}

async function loadStorefrontGeometry(file: string): Promise<THREE.BufferGeometry | undefined> {
  try {
    const { scene } = await createGLTFLoader().loadAsync(`./models/world/streetscape/${file}`);
    scene.updateMatrixWorld(true);
    let storefront: THREE.BufferGeometry | undefined;
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const mesh = object.geometry;
      const color = mesh.getAttribute("color");
      if (!storefront && color && mesh.getAttribute("normal") && mesh.getAttribute("uv")) {
        const geometry: THREE.BufferGeometry = mesh.index ? mesh.toNonIndexed() : mesh.clone();
        geometry.applyMatrix4(object.matrixWorld);
        const tint = geometry.getAttribute("color");
        const rgb = new Float32Array(tint.count * 3);
        for (let i = 0; i < tint.count; i++) rgb.set([tint.getX(i), tint.getY(i), tint.getZ(i)], i * 3);
        geometry.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
        storefront = geometry;
      }
      mesh.dispose();
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose();
    });
    return storefront;
  } catch (error) {
    console.warn("[world2] Blender storefront unavailable", file, error);
    return undefined;
  }
}

/** Load the 8 authored GBA entrance geometries once (deduped by file) and index by building id and style key. */
export async function loadStorefrontPilot(): Promise<Map<string, THREE.BufferGeometry>> {
  const loaded = new Map<string, THREE.BufferGeometry>();
  const uniqueFiles = [...new Set(Object.values(GBA_STOREFRONT_CATALOG))];
  const byFile = new Map<string, THREE.BufferGeometry>();
  await Promise.all(uniqueFiles.map(async (file) => {
    const geometry = await loadStorefrontGeometry(file);
    if (geometry) byFile.set(file, geometry);
  }));
  for (const [key, file] of Object.entries(GBA_STOREFRONT_CATALOG)) {
    const geometry = byFile.get(file);
    if (geometry) loaded.set(key, geometry);
  }
  return loaded;
}

function deriveFacadePbrMaps(dayCanvas: HTMLCanvasElement | undefined): {
  roughnessMap: THREE.Texture | null;
  bumpMap: THREE.Texture | null;
} {
  if (!dayCanvas || typeof document === "undefined") return { roughnessMap: null, bumpMap: null };
  const w = dayCanvas.width;
  const h = dayCanvas.height;
  const srcCtx = dayCanvas.getContext("2d");
  if (!srcCtx) return { roughnessMap: null, bumpMap: null };
  let srcData: Uint8ClampedArray;
  try {
    srcData = srcCtx.getImageData(0, 0, w, h).data;
  } catch {
    return { roughnessMap: null, bumpMap: null };
  }
  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = w;
  roughCanvas.height = h;
  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const rCtx = roughCanvas.getContext("2d");
  const bCtx = bumpCanvas.getContext("2d");
  if (!rCtx || !bCtx) return { roughnessMap: null, bumpMap: null };
  const rImg = rCtx.createImageData(w, h);
  const bImg = bCtx.createImageData(w, h);
  const rd = rImg.data;
  const bd = bImg.data;
  for (let i = 0; i < srcData.length; i += 4) {
    const r = srcData[i]!;
    const g = srcData[i + 1]!;
    const b = srcData[i + 2]!;
    const lum = r * 0.299 + g * 0.587 + b * 0.114;
    // Glass panes are darker / cooler-toned than concrete spandrels & mullions.
    // Give glass glossy low roughness (~0.10) + recessed depth, and walls matte
    // high roughness (~0.88) + raised relief.
    const isGlass = lum < 138 || (b > r + 14 && lum < 185);
    const roughVal = isGlass ? 26 : 224;
    const bumpVal = isGlass ? 48 : 220;
    rd[i] = rd[i + 1] = rd[i + 2] = roughVal;
    rd[i + 3] = 255;
    bd[i] = bd[i + 1] = bd[i + 2] = bumpVal;
    bd[i + 3] = 255;
  }
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  const roughnessMap = canvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  const bumpMap = canvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  return { roughnessMap, bumpMap };
}

const blenderFacadeLoader = typeof window !== "undefined" ? new THREE.TextureLoader() : null;
const blenderFacadeCache = new Map<string, THREE.Texture>();

function loadBlenderFacadeTexture(url: string, textures: THREE.Texture[]): THREE.Texture | null {
  if (!blenderFacadeLoader) return null;
  let tex = blenderFacadeCache.get(url);
  if (!tex) {
    tex = blenderFacadeLoader.load(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 16;
    blenderFacadeCache.set(url, tex);
    textures.push(tex);
  }
  return tex;
}

function loadTiledPbrFacadeMap(
  url: string,
  repU: number,
  repV: number,
  srgb: boolean,
  textures: THREE.Texture[],
): THREE.Texture | null {
  if (!blenderFacadeLoader) return null;
  const cacheKey = `${url}|${repU.toFixed(4)}|${repV.toFixed(4)}`;
  let tex = blenderFacadeCache.get(cacheKey);
  if (!tex) {
    tex = blenderFacadeLoader.load(url);
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repU, repV);
    tex.anisotropy = srgb ? 8 : 4;
    blenderFacadeCache.set(cacheKey, tex);
    textures.push(tex);
  }
  return tex;
}

function facadeMaterial(
  kind: SliceBuilding["kind"],
  textures: THREE.Texture[],
  variant = 0,
  nightUniform?: NightWindowUniform,
): THREE.MeshStandardMaterial {
  const style: "office" | "commercial" | "residential" | "residential_cool" =
    kind === "office"
      ? "office"
      : kind === "commercial" || kind === "public"
        ? "commercial"
        : variant % 2 === 1
          ? "residential_cool"
          : "residential";
  const repU = style === "office" ? 1 / 6 : 0.25;
  const repV = style === "commercial" || style === "residential_cool" ? 0.25 : 0.20;
  const pbrColor = loadTiledPbrFacadeMap(`/textures/ambientcg/${style}_color.jpg?v=9`, repU, repV, true, textures);
  const pbrRough = loadTiledPbrFacadeMap(`/textures/ambientcg/${style}_rough.jpg?v=9`, repU, repV, false, textures);
  const pbrNormal = loadTiledPbrFacadeMap(`/textures/ambientcg/${style}_normal.jpg?v=9`, repU, repV, false, textures);

  let day: THREE.Texture;
  let night: THREE.Texture | undefined;
  let roughnessMap: THREE.Texture | null = pbrRough;
  let bumpMap: THREE.Texture | null = null;
  if (pbrColor) {
    day = pbrColor;
  } else {
    const dayCanvas = paintFacadeCanvas(kind, false, variant);
    day = canvasTexture(dayCanvas);
    night = canvasTexture(paintFacadeCanvas(kind, true, variant));
    const derived = deriveFacadePbrMaps(dayCanvas);
    roughnessMap = derived.roughnessMap;
    bumpMap = derived.bumpMap;
    textures.push(day, night);
    if (roughnessMap) textures.push(roughnessMap);
    if (bumpMap) textures.push(bumpMap);
  }

  const variantTints = [0xf7f8fa, 0xf6f0e6, 0xe8eff7, 0xf2ece2, 0xe6f0ee, 0xf5eeea];
  const mat = new THREE.MeshStandardMaterial({
    color: style === "office" ? 0xd2e4f6 : (variantTints[variant % variantTints.length] ?? 0xf7f8fa),
    vertexColors: true,
    map: day,
    roughnessMap: roughnessMap ?? undefined,
    normalMap: pbrNormal ?? undefined,
    normalScale: pbrNormal ? new THREE.Vector2(style === "office" ? 0.36 : 0.46, style === "office" ? 0.36 : 0.46) : undefined,
    bumpMap: pbrNormal ? undefined : (bumpMap ?? undefined),
    bumpScale: 0.04,
    roughness: pbrRough ? 1.0 : 0.72,
    metalness: style === "office" ? 0.44 : style === "commercial" ? 0.24 : 0.06,
    envMapIntensity: style === "office" ? 1.65 : style === "commercial" ? 1.15 : 0.72,
    emissive: night ? 0xf6e8d4 : 0x000000,
    emissiveMap: night,
    emissiveIntensity: 0,
    side: THREE.FrontSide,
  });
  if (nightUniform) {
    attachWorldSpaceNightWindows(
      mat,
      nightUniform,
      style === "office" ? 1.24 : 0.94,
      kind === "commercial" ? "shop" : "entry",
    );
  }
  return mat;
}

/**
 * Build the shared material set. Needs `document` (canvas textures) — call
 * once at scene setup, never per chunk. The caller owns the result and frees
 * it with `disposeBuildingMaterials` at scene teardown only.
 */
export function createBuildingMaterials(
  buildings: SliceBuilding[] = [],
  options: { variantCount?: number; skipNightShader?: boolean } = {},
): BuildingMaterials {
  const variantCount = Math.max(0, Math.min(5, Math.floor(options.variantCount ?? 5)));
  const nightUniform: NightWindowUniform | undefined = options.skipNightShader ? undefined : { value: 0 };
  const textures: THREE.Texture[] = [];
  const officeDay =
    loadTiledPbrFacadeMap("/textures/ambientcg/office_color.jpg?v=9", 1 / 6, 0.20, true, textures) ??
    canvasTexture(paintFacadeCanvas("office", false));
  const officeRough = loadTiledPbrFacadeMap("/textures/ambientcg/office_rough.jpg?v=9", 1 / 6, 0.20, false, textures);
  const officeNormal = loadTiledPbrFacadeMap("/textures/ambientcg/office_normal.jpg?v=9", 1 / 6, 0.20, false, textures);
  const glassy = new THREE.MeshPhysicalMaterial({
    color: 0xd8e8f8,
    vertexColors: true,
    roughness: officeRough ? 1.0 : 0.16,
    roughnessMap: officeRough ?? undefined,
    normalMap: officeNormal ?? undefined,
    normalScale: officeNormal ? new THREE.Vector2(0.36, 0.36) : undefined,
    metalness: 0.56,
    clearcoat: 0.85,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.75,
    map: officeDay,
    side: THREE.FrontSide,
  });
  if (nightUniform) {
    attachWorldSpaceNightWindows(glassy, nightUniform, 1.28, "entry");
  }
  const variants: Record<string, THREE.MeshStandardMaterial> = {};
  for (const kind of ["office", "residential", "commercial", "public", "other"] as const) {
    for (let v = 1; v <= variantCount; v++) variants[kind + v] = facadeMaterial(kind, textures, v, nightUniform);
  }
  const { texture: nameTexture, labels: nameLabels } = buildNameAtlas(buildings);
  textures.push(nameTexture);
  const podiumDiff = loadBlenderFacadeTexture("/textures/polyhaven/concrete_diff.jpg", textures);
  const podiumNor = loadBlenderFacadeTexture("/textures/polyhaven/concrete_nor.jpg", textures);
  if (podiumNor) podiumNor.colorSpace = THREE.NoColorSpace;
  return {
    office: facadeMaterial("office", textures, 0, nightUniform),
    residential: facadeMaterial("residential", textures, 0, nightUniform),
    commercial: facadeMaterial("commercial", textures, 0, nightUniform),
    civic: facadeMaterial("public", textures, 0, nightUniform),
    glassy,
    nightUniform,
    matte: new THREE.MeshStandardMaterial({
      color: 0xeee8df,
      vertexColors: true,
      map: podiumDiff ?? undefined,
      normalMap: podiumNor ?? undefined,
      normalScale: podiumNor ? new THREE.Vector2(0.65, 0.65) : undefined,
      roughness: 0.88,
      metalness: 0.04,
      side: THREE.FrontSide,
    }),
    sign: new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true }),
    dark: new THREE.MeshStandardMaterial({
      vertexColors: true,
      color: 0xb8ad9c,
      map: podiumDiff ?? undefined,
      normalMap: podiumNor ?? undefined,
      normalScale: podiumNor ? new THREE.Vector2(0.55, 0.55) : undefined,
      roughness: 0.86,
      emissive: 0xffe4bd,
      emissiveIntensity: 0.08,
    }),
    nameSign: new THREE.MeshBasicMaterial({ map: nameTexture, side: THREE.DoubleSide, transparent: true, depthWrite: false }),
    nameLabels,
    textures,
    variants,
    variantCount,
  };
}

/** Teardown-only: frees the shared materials + textures. Never call per chunk. */
export function disposeBuildingMaterials(m: BuildingMaterials): void {
  if (m.storefronts) {
    new Set(m.storefronts.values()).forEach((geometry) => geometry.dispose());
  }
  for (const t of m.textures) t.dispose();
  for (const material of Object.values(m.variants ?? {})) material.dispose();
  m.office.dispose();
  m.residential.dispose();
  m.commercial.dispose();
  m.civic.dispose();
  m.glassy.dispose();
  m.matte.dispose();
  m.sign.dispose();
  m.dark.dispose();
  m.nameSign.dispose();
}

function buildNameAtlas(buildings: SliceBuilding[]): { texture: THREE.CanvasTexture; labels: Map<string, { u0: number; u1: number; v0: number; v1: number }> } {
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d")!;
  const cellW = 128;
  const cellH = 48;
  const cols = canvas.width / cellW;
  const labels = new Map<string, { u0: number; u1: number; v0: number; v1: number }>();
  const named = buildings.flatMap((building) => {
    const name = buildingDisplayName(building);
    return name ? [{ id: building.id, name }] : [];
  }).sort((a, b) => a.id.localeCompare(b.id));
  named.forEach(({ id, name }, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    if ((row + 1) * cellH > canvas.height) return;
    const x = col * cellW;
    const y = row * cellH;
    ctx.fillStyle = "#18242d";
    ctx.fillRect(x + 3, y + 4, cellW - 6, cellH - 8);
    ctx.fillStyle = "#c99b61";
    ctx.fillRect(x + 3, y + 4, 3, cellH - 8);
    ctx.strokeStyle = "rgba(241,223,190,0.8)";
    ctx.lineWidth = 1.4;
    ctx.strokeRect(x + 5, y + 5, cellW - 10, cellH - 10);
    ctx.fillStyle = "#f5ead7";
    ctx.font = "bold 24px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(name, x + cellW / 2 + 1, y + cellH / 2, cellW - 18);
    labels.set(id, {
      u0: (x + 3) / canvas.width,
      u1: (x + cellW - 3) / canvas.width,
      v0: 1 - (y + cellH - 4) / canvas.height,
      v1: 1 - (y + 4) / canvas.height,
    });
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  return { texture, labels };
}

/* ---- geometry helpers ---- */

const KIND_COLOR: Record<SliceBuilding["kind"], number> = {
  office: 0xd8e8f6,
  commercial: 0xebd8b8,
  residential: 0xf4e7cf,
  public: 0xe6edf2,
  other: 0xe4dfd6,
};
const TOWER_PALETTE = [
  0x9ec4e2, 0xe4d4bf, 0x8cc2bc, 0xb2c3dc,
  0xd4b29a, 0x92bad8, 0xd8d4c8, 0x8fb9ad,
] as const;
const SIGN_COLORS = [0xd9a86a, 0x7fb3a8, 0xc96f5a, 0x8fa8d8];

type Bucket = THREE.BufferGeometry[];
interface Buckets {
  office: Bucket;
  residential: Bucket;
  commercial: Bucket;
  civic: Bucket;
  glassy: Bucket;
  matte: Bucket;
  sign: Bucket;
  dark: Bucket;
  nameSign: Bucket;
}

function newBuckets(): Buckets {
  return { office: [], residential: [], commercial: [], civic: [], glassy: [], matte: [], sign: [], dark: [], nameSign: [] };
}

function facadeBucket(buckets: Buckets, kind: SliceBuilding["kind"]): Bucket {
  switch (kind) {
    case "office":
      return buckets.office;
    case "residential":
      return buckets.residential;
    case "commercial":
      return buckets.commercial;
    default:
      return buckets.civic;
  }
}

/** Fill a `color` vertex attribute (10h `paint`). */
function paint(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const n = geo.attributes.position!.count;
  const arr = new Float32Array(n * 3);
  const c = new THREE.Color(hex);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  return geo;
}

const shade = (hex: number, f: number): number => new THREE.Color(hex).multiplyScalar(f).getHex();

function parseMappedRoofColor(value: string | null | undefined): number | null {
  if (!value) return null;
  const names: Record<string, number> = {
    black: 0x303238, grey: 0x77766f, gray: 0x77766f, white: 0xd7d4cb,
    red: 0x9e5146, brown: 0x755442, green: 0x526b4c, blue: 0x526e83,
    copper: 0x8e644d, silver: 0x969c9d,
  };
  const color = value.trim().toLowerCase();
  if (names[color] !== undefined) return names[color]!;
  if (/^#[0-9a-f]{6}$/i.test(color)) return Number.parseInt(color.slice(1), 16);
  return null;
}

/** Small deterministic material variation keeps repeated OSM building
 * categories from collapsing into one identical city-block silhouette. */
function facadeTint(hex: number, seed: string, towerStyle: number): number {
  const color = new THREE.Color(hex);
  const hash = hashStr(seed);
  const hsl = { h: 0, s: 0, l: 0 };
  color.getHSL(hsl);
  color.setHSL(
    (hsl.h + ([0, -0.012, 0.018, -0.025, 0.032, -0.04, 0.008, 0.052][towerStyle] ?? 0) + 1) % 1,
    Math.max(0, Math.min(1, hsl.s * 0.85)),
    Math.max(0.12, Math.min(0.88, hsl.l + ((hash % 9) - 4) * 0.012)),
  );
  return color.getHex();
}

/** Non-indexed geometry (mergeGeometries needs consistent index-ness). */
function flat(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  return geo.index ? geo.toNonIndexed() : geo;
}

type V3 = [number, number, number];
/**
 * Push one quad (two triangles) with explicit UVs and an outward normal.
 * Winding is fixed against `nrm` so OSM polygon winding cannot flip a wall
 * inside-out. `color` null = no color attribute (dark bucket).
 */
function pushQuad(
  bucket: Bucket,
  bl: V3,
  br: V3,
  tr: V3,
  tl: V3,
  nrm: V3,
  uv: { u0: number; u1: number; v0: number; v1: number },
  color: number | null,
): void {
  // Triangle order (bl, br, tr) + (bl, tr, tl); flip when its geometric
  // normal points away from the wanted outward normal.
  const e1: V3 = [br[0] - bl[0], br[1] - bl[1], br[2] - bl[2]];
  const e2: V3 = [tr[0] - bl[0], tr[1] - bl[1], tr[2] - bl[2]];
  const n: V3 = [
    e1[1] * e2[2] - e1[2] * e2[1],
    e1[2] * e2[0] - e1[0] * e2[2],
    e1[0] * e2[1] - e1[1] * e2[0],
  ];
  const dot = n[0] * nrm[0] + n[1] * nrm[1] + n[2] * nrm[2];
  const tris: V3[] =
    dot >= 0
      ? [bl, br, tr, bl, tr, tl]
      : [bl, tr, br, bl, tl, tr];
  const uvs: [number, number][] =
    dot >= 0
      ? [
          [uv.u0, uv.v0],
          [uv.u1, uv.v0],
          [uv.u1, uv.v1],
          [uv.u0, uv.v0],
          [uv.u1, uv.v1],
          [uv.u0, uv.v1],
        ]
      : [
          [uv.u0, uv.v0],
          [uv.u1, uv.v1],
          [uv.u1, uv.v0],
          [uv.u0, uv.v0],
          [uv.u0, uv.v1],
          [uv.u1, uv.v1],
        ];
  const pos = new Float32Array(18);
  const uvArr = new Float32Array(12);
  const nrmArr = new Float32Array(18);
  for (let i = 0; i < 6; i++) {
    const v = tris[i]!;
    pos[i * 3] = v[0];
    pos[i * 3 + 1] = v[1];
    pos[i * 3 + 2] = v[2];
    uvArr[i * 2] = uvs[i]![0];
    uvArr[i * 2 + 1] = uvs[i]![1];
    nrmArr[i * 3] = nrm[0];
    nrmArr[i * 3 + 1] = nrm[1];
    nrmArr[i * 3 + 2] = nrm[2];
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nrmArr, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvArr, 2));
  if (color !== null) paint(geo, color);
  bucket.push(geo);
}

/** Wall quad for one footprint edge, UV-tiled in whole tiles (10h rule). */
function pushWall(
  bucket: Bucket,
  a: [number, number],
  b: [number, number],
  y0: number,
  y1: number,
  nrm: [number, number],
  color: number,
  opts?: { u0?: number; u1?: number },
): void {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const repU = Math.max(1, Math.round(len / FACADE_TILE));
  const repV = Math.max(1, Math.round((y1 - y0) / FACADE_TILE));
  const u0 = opts?.u0 ?? 0;
  const u1 = opts?.u1 ?? repU;
  pushQuad(
    bucket,
    [a[0], y0, a[1]],
    [b[0], y0, b[1]],
    [b[0], y1, b[1]],
    [a[0], y1, a[1]],
    [nrm[0], 0, nrm[1]],
    { u0, u1, v0: 0, v1: repV },
    color,
  );
}

/** Add a recessed return behind a facade panel. A small, real shell thickness
 * makes exposed corners and cutaway views read as masonry instead of cards. */
function pushWallShell(
  bucket: Bucket,
  a: [number, number], b: [number, number], y0: number, y1: number,
  nrm: [number, number], color: number,
): void {
  const depth = 0.32;
  pushWall(bucket, a, b, y0, y1, nrm, color);
  const ia: [number, number] = [a[0] - nrm[0] * depth, a[1] - nrm[1] * depth];
  const ib: [number, number] = [b[0] - nrm[0] * depth, b[1] - nrm[1] * depth];
  pushWall(bucket, ib, ia, y0, y1, [-nrm[0], -nrm[1]], shade(color, 0.76));
  // Top coping and bottom soffit close the 0.32m wall shell vertically so
  // looking up at eaves or across clipped walls never exposes a paper gap.
  pushQuad(
    bucket,
    [a[0], y1, a[1]],
    [b[0], y1, b[1]],
    [ib[0], y1, ib[1]],
    [ia[0], y1, ia[1]],
    [0, 1, 0],
    { u0: 0, u1: 1, v0: 0, v1: 0.12 },
    shade(color, 0.82),
  );
  if (y0 > 0) {
    pushQuad(
      bucket,
      [ia[0], y0, ia[1]],
      [ib[0], y0, ib[1]],
      [b[0], y0, b[1]],
      [a[0], y0, a[1]],
      [0, -1, 0],
      { u0: 0, u1: 1, v0: 0, v1: 0.12 },
      shade(color, 0.68),
    );
  }
  // Close both vertical end-cap jambs (a->ia and b->ib) so curved building facets and
  // corner junctions form watertight 0.32m solid masonry instead of open paper-thin shells.
  const ex = b[0] - a[0], ez = b[1] - a[1];
  const el = Math.hypot(ex, ez) || 1;
  const tx = ex / el, tz = ez / el;
  pushQuad(
    bucket,
    [ia[0], y0, ia[1]],
    [a[0], y0, a[1]],
    [a[0], y1, a[1]],
    [ia[0], y1, ia[1]],
    [-tx, 0, -tz],
    { u0: 0, u1: 0.12, v0: 0, v1: 1 },
    shade(color, 0.80),
  );
  pushQuad(
    bucket,
    [b[0], y0, b[1]],
    [ib[0], y0, ib[1]],
    [ib[0], y1, ib[1]],
    [b[0], y1, b[1]],
    [tx, 0, tz],
    { u0: 0, u1: 0.12, v0: 0, v1: 1 },
    shade(color, 0.80),
  );
}

function pushWallReveal(
  bucket: Bucket, point: [number, number], y0: number, y1: number,
  nrm: [number, number], toward: [number, number], color: number,
): void {
  const inside: [number, number] = [point[0] - nrm[0] * 0.32, point[1] - nrm[1] * 0.32];
  pushQuad(bucket, [point[0], y0, point[1]], [inside[0], y0, inside[1]], [inside[0], y1, inside[1]], [point[0], y1, point[1]],
    [toward[0], 0, toward[1]], { u0: 0, u1: 0.12, v0: 0, v1: 1 }, shade(color, 0.68));
}

/** Outward normal of an edge (perpendicular pointing away from the centroid). */
function edgeOutward(
  a: [number, number],
  b: [number, number],
  c: [number, number],
): [number, number] {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz) || 1;
  let nx = dz / len;
  let nz = -dx / len;
  const mx = (a[0] + b[0]) / 2 - c[0];
  const mz = (a[1] + b[1]) / 2 - c[1];
  if (mx * nx + mz * nz < 0) {
    nx = -nx;
    nz = -nz;
  }
  return [nx, nz];
}

export function supportsRoofFixture(footprint: [number, number][], x: number, z: number, w: number, d: number): boolean {
  const contains = (px: number, pz: number) => {
    let inside = false;
    for (let i = 0, j = footprint.length - 1; i < footprint.length; j = i++) {
      const [ax, az] = footprint[i]!;
      const [bx, bz] = footprint[j]!;
      if ((az > pz) !== (bz > pz) && px < ax + (bx - ax) * (pz - az) / (bz - az)) inside = !inside;
    }
    return inside;
  };
  if (!contains(x, z)) return false;
  // A narrow re-entrant corner can pass between even nine test points.
  // A segment intersects the rectangle if no box axis or edge normal separates them.
  const hx = w / 2, hz = d / 2;
  for (let i = 0; i < footprint.length; i++) {
    const [a,b] = footprint[i]!, [c,e] = footprint[(i+1) % footprint.length]!;
    if (Math.max(a,c) < x-hx || Math.min(a,c) > x+hx ||
        Math.max(b,e) < z-hz || Math.min(b,e) > z+hz) continue;
    if (Math.abs((x-a)*(e-b) - (z-b)*(c-a)) <= hx*Math.abs(e-b) + hz*Math.abs(c-a)) return false;
  }
  return true;
}

function roofFixtureInChunk(rect: BBox | undefined, x: number, z: number, w: number, d: number) {
  return !rect || (x - w / 2 >= rect.minX && x + w / 2 <= rect.maxX && z - d / 2 >= rect.minZ && z + d / 2 <= rect.maxZ);
}

/** Low-rise roof planes follow mapped OSM roof tags; unknown roofs stay flat. */
function pushRoof(bucket: Bucket, footprint: [number, number][], y: number, color: number, roofShape?: string | null): void {
  if (footprint.length < 3) return;
  const ring = footprint[0]![0] === footprint[footprint.length - 1]![0] && footprint[0]![1] === footprint[footprint.length - 1]![1]
    ? footprint.slice(0, -1) : footprint;
  // Only apply gabled/hipped pitched roofs to rectangular footprints;
  // curved or L-shaped OSM commercial blocks create massive diagonal roof-wedge artifacts!
  if ((roofShape === "gabled" || roofShape === "hipped") && ring.length === 4 && ring.every(([x,z],i) => {
    const [a,b] = ring[(i+1)%4]!, [c,d] = ring[(i+3)%4]!;
    const lengths = Math.hypot(a-x,b-z) * Math.hypot(c-x,d-z);
    return lengths > 0.01 && Math.abs((a-x)*(c-x)+(b-z)*(d-z)) < 0.025 * lengths;
  })) {
    // Wind the slopes upward and the gable ends outward for both source windings.
    const reverse = ring.reduce((sum, [x,z], i) => {
      const [nx,nz] = ring[(i+1)%ring.length]!;
      return sum + x*nz - nx*z;
    }, 0) > 0;
    let longest = 0, axisX = 1, axisZ = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
      const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
      if (length > longest) { longest = length; axisX = dx / length; axisZ = dz / length; }
    }
    let minAlong = Infinity, maxAlong = -Infinity, minAcross = Infinity, maxAcross = -Infinity;
    const centerX = ring.reduce((sum, p) => sum + p[0], 0) / ring.length;
    const centerZ = ring.reduce((sum, p) => sum + p[1], 0) / ring.length;
    const coords = ring.map(([x, z]) => {
      const dx = x - centerX, dz = z - centerZ;
      const along = dx * axisX + dz * axisZ;
      const across = -dx * axisZ + dz * axisX;
      minAlong = Math.min(minAlong, along); maxAlong = Math.max(maxAlong, along);
      minAcross = Math.min(minAcross, across); maxAcross = Math.max(maxAcross, across);
      return { along, across };
    });
    const midAcross = (minAcross + maxAcross) / 2;
    const rise = Math.min(2.4, Math.max(0.65, (maxAcross - minAcross) * (roofShape === "hipped" ? 0.17 : 0.21)));
    const at = (along: number, across: number, yy: number): THREE.Vector3 => new THREE.Vector3(
      centerX + axisX * along - axisZ * across, yy,
      centerZ + axisZ * along + axisX * across,
    );
    const positions: number[] = [];
    const uvs: number[] = [];
    const pushTriangle = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
      for (const p of reverse ? [a, c, b] : [a, b, c]) { positions.push(p.x, p.y, p.z); uvs.push(p.x / 4, p.z / 4); }
    };
    for (let i = 0; i < ring.length; i++) {
      const j = (i + 1) % ring.length;
      const a = ring[i]!, b = ring[j]!, ca = coords[i]!, cb = coords[j]!;
      const eaveA = new THREE.Vector3(a[0], y, a[1]);
      const eaveB = new THREE.Vector3(b[0], y, b[1]);
      const ridgeA = at(ca.along, midAcross, y + rise);
      const ridgeB = at(cb.along, midAcross, y + rise);
      pushTriangle(eaveA, eaveB, ridgeB);
      pushTriangle(eaveA, ridgeB, ridgeA);
    }
    const pitched = new THREE.BufferGeometry();
    pitched.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    pitched.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    pitched.computeVertexNormals();
    paint(pitched, color);
    bucket.push(flat(pitched));
    return;
  }
  const shape = new THREE.Shape();
  // Rotation about X maps shape Y to world -Z. Negate Z when
  // constructing the shape so the roof lands on the surveyed walls.
  shape.moveTo(footprint[0]![0], -footprint[0]![1]);
  for (let i = 1; i < footprint.length; i++) shape.lineTo(footprint[i]![0], -footprint[i]![1]);
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, y, 0);
  // Roof samples a plain wall patch (10h top-face rule); colour does the work.
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 0.22);
  paint(geo, color);
  bucket.push(flat(geo));
}

function pushBox(
  bucket: Bucket,
  cx: number,
  cy: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  color: number,
  /** Y rotation (radians): +x of the box maps to (cos ry, 0, -sin ry). */
  ry = 0,
): void {
  const geo = flat(new THREE.BoxGeometry(w, h, d));
  if (ry !== 0) geo.rotateY(ry);
  geo.translate(cx, cy, cz);
  paint(geo, color);
  bucket.push(geo);
}

/** Y rotation that maps a box's +x axis onto the (tx, tz) tangent. */
const tangentRy = (tx: number, tz: number): number => Math.atan2(-tz, tx);

function scaleFootprint(
  footprint: [number, number][],
  c: [number, number],
  s: number,
): [number, number][] {
  return footprint.map(([x, z]) => [c[0] + (x - c[0]) * s, c[1] + (z - c[1]) * s]);
}

/* ---- main build ---- */

const huaqiaoFrontages = huaqiaoFacadePilot as Readonly<Partial<Record<string, { side: number; ground: GroundFrontage }>>>;
type GroundFrontage = "shop" | "entry";
type BuildingEdge = { a: [number, number]; b: [number, number] };

/** Cut a bounded row of real window openings into the lower brickwork. */
function pushRecessedWindowBand(
  masonry: Bucket, glass: Bucket, { a, b }: BuildingEdge,
  bottom: number, top: number, nrm: [number, number], color: number, ground?: GroundFrontage,
): void {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const count = ground === "entry" ? 1 : Math.min(4, Math.max(1, Math.floor(length / (ground ? 3.4 : 2.6))));
  const at = (d: number): [number, number] => [
    a[0] + (b[0] - a[0]) * d / length, a[1] + (b[1] - a[1]) * d / length,
  ];
  const inner = ([x, z]: [number, number]): [number, number] => [x - nrm[0] * 0.24, z - nrm[1] * 0.24];
  const tx = (b[0] - a[0]) / length;
  const tz = (b[1] - a[1]) / length;
  const uv = { u0: 0, u1: 0.5, v0: 0, v1: 0.5 };
  const bay = length / count;
  const halfWindow = Math.min(ground === "shop" ? 1.55 : ground ? 1.12 : 0.86, bay * (ground ? 0.41 : 0.29));
  let previous = a;
  for (let i = 0; i < count; i++) {
    const distance = (i + 0.5) * bay;
    const left = at(distance - halfWindow);
    const right = at(distance + halfWindow);
    const insetLeft = inner(left);
    const insetRight = inner(right);
    pushWall(masonry, previous, left, bottom, top, nrm, color);
    pushWall(glass, insetLeft, insetRight, bottom, top, nrm, ground === "shop" ? 0x657578 : i % 3 === 0 ? 0x354854 : 0x25343d);
    const point = ([x, z]: [number, number], y: number): [number, number, number] => [x, y, z];
    pushQuad(masonry, point(left, bottom), point(insetLeft, bottom), point(insetLeft, top), point(left, top), [tx, 0, tz], uv, shade(color, 0.75));
    pushQuad(masonry, point(insetRight, bottom), point(right, bottom), point(right, top), point(insetRight, top), [-tx, 0, -tz], uv, shade(color, 0.75));
    pushQuad(masonry, point(left, bottom), point(right, bottom), point(insetRight, bottom), point(insetLeft, bottom), [0, 1, 0], uv, shade(color, 0.94));
    pushQuad(masonry, point(insetLeft, top), point(insetRight, top), point(right, top), point(left, top), [0, -1, 0], uv, shade(color, 0.67));
    const [x, z] = inner(at(distance));
    pushBox(masonry, x + nrm[0] * 0.025, (top + bottom) / 2, z + nrm[1] * 0.025,
      0.045, top - bottom, 0.045, 0xa8a298, tangentRy(tx, tz));
    previous = right;
  }
  pushWall(masonry, previous, b, bottom, top, nrm, color);
  if (ground) {
    const [x, z] = at(length / 2);
    const ry = tangentRy(tx, tz);
    const canopyDepth = ground === "shop" ? 0.49 : 0.38;
    const canopyWidth = ground === "shop" ? length - 0.55 : 2.8;
    pushBox(masonry, x + nrm[0] * canopyDepth / 2, top + 0.13, z + nrm[1] * canopyDepth / 2,
      canopyWidth, 0.13, canopyDepth, ground === "shop" ? 0x69766b : 0x8d8170, ry);
    // Shallow threshold joins the existing pavement without narrowing the carriageway.
    pushBox(masonry, x + nrm[0] * 0.28, 0.05, z + nrm[1] * 0.28,
      canopyWidth, 0.12, 0.56, 0xa49784, ry);
  }
}

export interface BuildBuildingsOpts {
  /** Map-only footprint/height massing, without street-level ornament. */
  detail?: "full" | "overview";
  /** When set, each footprint is clipped to this rect (chunk build). */
  clipRect?: BBox;
  /**
   * When set, door / balcony / roof props are built only when their anchor
   * point lies in this chunk rect (prevents duplicates across chunks).
   * Omit for a whole-city build.
   */
  propRect?: BBox;
  /**
   * Optional filter to skip buildings rendered by an external GPU instanced
   * architectural kit (e.g. Blender modular GBA buildings). Defaults to undefined.
   */
  excludeBuilding?: (b: SliceBuilding) => boolean;
  /** Shared facade ownership when this chunk is generated in several batches. */
  coveredWalls?: ReadonlyMap<string, Map<number, number>>;
}

/** Build one prism tier (walls + roof) for a footprint at [y0, y1]. */
function buildTier(
  buckets: Buckets,
  bucket: Bucket,
  footprint: [number, number][],
  y0: number,
  y1: number,
  color: number,
  doorGap?: { a: [number, number]; b: [number, number]; at: number; w: number; h: number },
  roofColor?: number,
  roofShape?: string | null,
  wallBottoms?: ReadonlyMap<number, number>,
  streetFrontage = false,
  windowFrontage?: BuildingEdge,
  groundFrontage?: GroundFrontage,
): void {
  // Footprints can contain hundreds of OSM vertices. Compute winding once
  // per tier; reducing the whole ring inside the edge loop made this O(n²)
  // and caused visible one-frame stalls when a detailed building streamed in.
  let signedArea = 0;
  for (let i = 0; i < footprint.length; i++) {
    const point = footprint[i]!;
    const next = footprint[(i + 1) % footprint.length]!;
    signedArea += point[0] * next[1] - next[0] * point[1];
  }
  const sign = signedArea >= 0 ? 1 : -1;
  for (let i = 0; i < footprint.length; i++) {
    const a = footprint[i]!;
    const b = footprint[(i + 1) % footprint.length]!;
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.01) continue; // closed-ring seam
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const nrm: [number, number] = [sign * (b[1] - a[1]) / length, sign * (a[0] - b[0]) / length];
    const wallY = Math.max(y0, wallBottoms?.get(i) ?? 0);
    if (wallY >= y1) continue;
    const wall = (start: [number, number], end: [number, number], low: number, high: number) => {
      if (streetFrontage) pushWallShell(bucket, start, end, low, high, nrm, color);
      else pushWall(bucket, start, end, low, high, nrm, color);
      if (!streetFrontage || low !== 0) return;
      const ledge = 0.096;
      const sa: [number, number] = [start[0] + nrm[0] * ledge, start[1] + nrm[1] * ledge];
      const sb: [number, number] = [end[0] + nrm[0] * ledge, end[1] + nrm[1] * ledge];
      const stoneTop = Math.min(0.56, high * 0.18);
      pushWall(buckets.matte, sa, sb, -0.025, stoneTop, nrm, shade(color, 0.89));
      pushQuad(buckets.matte, [sa[0], stoneTop, sa[1]], [sb[0], stoneTop, sb[1]], [end[0], stoneTop, end[1]], [start[0], stoneTop, start[1]],
        [0, 1, 0], { u0: 0, u1: 1, v0: 0, v1: 1 }, shade(color, 1.02));
    };
    const bandBottom = GROUND_FLOOR_H + 0.70;
    const bandTop = bandBottom + 1.25;
    const recessed = windowFrontage?.a === a && windowFrontage.b === b
      && length >= 4 && wallY < bandBottom && y1 > bandTop + 0.35;
    const lowerTop = recessed ? bandBottom : y1;
    if (recessed) {
      pushRecessedWindowBand(buckets.matte, buckets.dark, { a, b }, bandBottom, bandTop, nrm, color);
      wall(a, b, bandTop, y1);
    }
    if (recessed && groundFrontage) {
      const base = groundFrontage === "entry" ? 0.11 : 0.36;
      const head = groundFrontage === "entry" ? 2.55 : 2.75;
      if (wallY < base) pushWall(buckets.matte, a, b, wallY, base, nrm, shade(color, 0.82));
      pushRecessedWindowBand(buckets.matte, buckets.dark, { a, b }, base, head, nrm, color, groundFrontage);
      pushWall(buckets.matte, a, b, head, lowerTop, nrm, color);
      continue;
    }
    if (doorGap && a === doorGap.a && b === doorGap.b && y0 === 0) {
      // Real door opening: split the wall around the portal (gap from the
      // ground to DOOR_H), lintel above the door.
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const ux = (b[0] - a[0]) / len;
      const uz = (b[1] - a[1]) / len;
      const s0 = doorGap.at - doorGap.w / 2;
      const s1 = doorGap.at + doorGap.w / 2;
      const p = (s: number): [number, number] => [a[0] + ux * s, a[1] + uz * s];
      if (s0 > 0.01) wall(a, p(s0), y0, lowerTop);
      if (s1 < len - 0.01) wall(p(s1), b, y0, lowerTop);
      pushWallReveal(bucket, p(s0), y0, DOOR_H, nrm, [ux, uz], color);
      pushWallReveal(bucket, p(s1), y0, DOOR_H, nrm, [-ux, -uz], color);
      // Lintel over the doorway.
      pushWallShell(bucket, p(s0), p(s1), DOOR_H, lowerTop, nrm, color);
    } else {
      wall(a, b, wallY, lowerTop);
    }
  }
  pushRoof(buckets.matte, footprint, y1, roofColor ?? shade(color, 0.82), roofShape);
}

function sealStreamedFootprint(bucket: Bucket, ring: [number, number][], height: number, color: number, rect: BBox) {
  const bounds = footprintBBox(ring);
  const sides = [
    { axis: 0 as const, at: rect.minX, lo: rect.minZ, hi: rect.maxZ, outward: -1 },
    { axis: 0 as const, at: rect.maxX, lo: rect.minZ, hi: rect.maxZ, outward: 1 },
    { axis: 1 as const, at: rect.minZ, lo: rect.minX, hi: rect.maxX, outward: -1 },
    { axis: 1 as const, at: rect.maxZ, lo: rect.minX, hi: rect.maxX, outward: 1 },
  ];
  for (const { axis, at, lo, hi, outward } of sides) {
    const min = axis === 0 ? bounds.minX : bounds.minZ;
    const max = axis === 0 ? bounds.maxX : bounds.maxZ;
    if (min >= at - 0.025 || max <= at + 0.025) continue;
    const edge = at - 0.007 * outward;
    const other = axis === 0 ? 1 : 0;
    const hits: number[] = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
      if ((a[axis] > edge) === (b[axis] > edge)) continue;
      hits.push(THREE.MathUtils.lerp(a[other], b[other], (edge - a[axis]) / (b[axis] - a[axis])));
    }
    hits.sort((a, b) => a - b);
    for (let i = 0; i + 1 < hits.length; i += 2) {
      // Keep the cap behind the original exterior wall and its window
      // recesses where a chunk boundary meets the footprint perimeter.
      const start = Math.max(lo, hits[i]! + 0.33), end = Math.min(hi, hits[i + 1]! - 0.33);
      if (end - start < 0.035) continue;
      // A streamed cut can be seen from either side while the neighboring
      // chunk is loading. Give the cap the same masonry depth as the facade.
      if (axis === 0) {
        pushWallShell(bucket, [edge, start], [edge, end], 0, height, [outward, 0], color);
      } else {
        pushWallShell(bucket, [start, edge], [end, edge], 0, height, [0, outward], color);
      }
    }
  }
}

/** OSM podiums and towers can share outward-facing edges under distinct IDs. */
export function facadeOwnership(buildings: readonly SliceBuilding[]) {
  const edges = new Map<string, { building: SliceBuilding; index: number; height: number }[]>();
  const covered = new Map<string, Map<number, number>>();
  const pointKey = ([x, z]: [number, number]) => `${Math.round(x * 100)},${Math.round(z * 100)}`;
  for (const building of buildings) {
    const { footprint } = building;
    let area = 0;
    for (let i = 0; i < footprint.length; i++) {
      const [x, z] = footprint[i]!;
      const [nx, nz] = footprint[(i + 1) % footprint.length]!;
      area += x * nz - nx * z;
    }
    for (let i = 0; i < footprint.length; i++) {
      const a = pointKey(footprint[i]!);
      const b = pointKey(footprint[(i + 1) % footprint.length]!);
      if (a === b) continue;
      const key = area >= 0 ? `${a}:${b}` : `${b}:${a}`;
      const row = { building, index: i, height: Math.min(300, Math.max(3, building.height || building.levels * 3 || 9)) };
      const matches = edges.get(key);
      if (matches) matches.push(row);
      else edges.set(key, [row]);
    }
  }
  for (const matches of edges.values()) {
    if (matches.length < 2) continue;
    matches.sort((a, b) => Number(!!b.building.enterable) - Number(!!a.building.enterable)
      || a.height - b.height || a.building.id.localeCompare(b.building.id));
    let top = matches[0]!.height;
    for (const { building, index, height } of matches.slice(1)) {
      const bottoms = covered.get(building.id) ?? new Map<number, number>();
      bottoms.set(index, top);
      covered.set(building.id, bottoms);
      top = Math.max(top, height);
    }
  }
  return covered;
}

/**
 * Build buildings into one THREE.Group, merged per material bucket.
 * `materials` is the shared set from `createBuildingMaterials` (never
 * disposed here). With `opts.clipRect`, footprints are clipped to the rect
 * (chunk streaming); without it the whole city is built in one group
 * (the map-mode merged path, ~8 draw calls for the whole slice).
 */
export function buildBuildings(
  city: SliceCity,
  materials: BuildingMaterials,
  opts: BuildBuildingsOpts = {},
): THREE.Group {
  const build = buildBuildingSteps(city, materials, opts);
  let next = build.next();
  while (!next.done) next = build.next();
  return next.value;
}

export function* buildBuildingSteps(
  city: SliceCity,
  materials: BuildingMaterials,
  opts: BuildBuildingsOpts = {},
): Generator<void, THREE.Group> {
  const buckets = newBuckets();
  const variantBuckets: Record<string, Bucket> = {};
  const group = new THREE.Group();
  let built = 0;
  const buildingIds = new Set<string>();
  let skipped = 0;
  const coveredWalls = opts.coveredWalls ?? facadeOwnership(city.buildings);

  for (const b of city.buildings) {
    yield;
    if (opts.excludeBuilding?.(b)) {
      // Never spawn orphan ground-floor doorway frames for excluded buildings
      // (road-punched, landmark-excluded, or Pro-Block-replaced footprints).
      skipped++;
      continue;
    }
    // OSM tags 大冲郑氏宗祠 as 128 m. It is a one-storey hall, so the mesh
    // stays low even if a caller still passes the raw snapshot height.
    let height = Math.min(300, Math.max(3, b.height || b.levels * 3 || 9));
    const isAncestralHall = b.name === "大冲郑氏宗祠";
    if (isAncestralHall) height = Math.min(height, 9);
    let footprint: [number, number][] = b.footprint;
    if (footprint.length < 3 || !Number.isFinite(height) || footprint.some(([x, z]) => !Number.isFinite(x) || !Number.isFinite(z))) {
      skipped++;
      continue;
    }
    if (opts.clipRect) {
      const clipped = clipPolygonToRect(footprint, opts.clipRect);
      if (!clipped) {
        skipped++;
        continue;
      }
      // Keep the original footprint; clip finished triangles below.
    }
    // OSM gives us the surveyed ground footprint and (sometimes) height, but
    // not upper-floor setbacks. Do not invent a narrower crown from a hash:
    // the collider is extruded from this same footprint, and a fabricated
    // visual profile would make the visible wall disagree with collision.
    // Named facade materials remain useful, but massing stays footprint-faithful
    // until a building-specific upper profile is sourced and authored.
    const isShangmeiTower = b.name === "尚美科技大厦";
    const isChinaResourcesTower = b.name === "华润置地总部大厦";
    const isTower = height > SETBACK_HEIGHT_M;
    // Deterministic variation selects facade color/material only; it no
    // longer changes the mapped building's outline.
    const towerStyle = b.name === "华润置地总部大厦" ? 2 : hashStr(b.id) % TOWER_PALETTE.length;
    const mappedMaterial = (b.material ?? "").toLowerCase().replace(/[ -]/g, "_");
    const materialColor: Record<string, number> = {
      glass: 0x9ab8c5, curtain_wall: 0x9ab8c5, concrete: 0xb6b2a7,
      brick: 0xa9664f, stone: 0xb3aa98, wood: 0x987957, metal: 0x89999d,
    };
    const pilot = huaqiaoFrontages[b.id];
    const residential = pilot || b.kind === "residential";
    const facadeKind = pilot ? "residential" : b.kind;
    const baseColor = materialColor[mappedMaterial] ?? (isTower ? TOWER_PALETTE[towerStyle]! : KIND_COLOR[facadeKind] ?? KIND_COLOR.other);
    const color = isShangmeiTower ? 0x9fb9c5 : facadeTint(baseColor, b.id, towerStyle);
    const mappedRoofColor = parseMappedRoofColor(b.roofColor);
    // Some towers & major luxury podiums (e.g. HK Elements b1415166820) use sleek reflective curtain wall.
    const isModernPodium = hasPodiumVehiclePassage(b.id);
    let bucket = mappedMaterial === "glass" || mappedMaterial === "curtain_wall" || isModernPodium || isShangmeiTower || isChinaResourcesTower || (isTower && [0, 2, 5, 7].includes(towerStyle))
      ? buckets.glassy : facadeBucket(buckets, facadeKind);
    const facadeVariant = hashStr(b.id) % (materials.variantCount + 1);
    const variantKey = facadeKind + facadeVariant;
    if (bucket !== buckets.glassy && facadeVariant && materials.variants?.[variantKey]) {
      bucket = variantBuckets[variantKey] ??= [];
    }
    if (opts.clipRect) sealStreamedFootprint(buckets.matte, footprint, height, shade(color, 0.82), opts.clipRect);
    if (opts.detail === "overview") {
      buildTier(buckets, bucket, footprint, 0, height, color, undefined, mappedRoofColor ?? undefined, b.roofShape, coveredWalls.get(b.id), true);
      // Even in overview/distant LOD chunks, add roof parapet and mechanical crown
      // so medium-distance buildings read as real architecture rather than flat boxes.
      if (!b.roofShape || b.roofShape === "flat") {
        const oc = centroidOf(footprint);
        for (let i = 0; i < footprint.length; i++) {
          const a = footprint[i]!;
          const p = footprint[(i + 1) % footprint.length]!;
          const el = Math.hypot(p[0] - a[0], p[1] - a[1]);
          if (el < 2) continue;
          const nrm = edgeOutward(a, p, oc);
          pushBox(
            buckets.matte,
            (a[0] + p[0]) / 2 + nrm[0] * 0.15,
            height + 0.42,
            (a[1] + p[1]) / 2 + nrm[1] * 0.15,
            el,
            0.84,
            0.3,
            shade(color, 0.72),
            tangentRy((p[0] - a[0]) / el, (p[1] - a[1]) / el),
          );
        }
        const obb = footprintBBox(footprint);
        const roomW = Math.min(5.2, (obb.maxX - obb.minX) * 0.28);
        const roomD = Math.min(4.6, (obb.maxZ - obb.minZ) * 0.28);
        if (Math.min(roomW, roomD) >= 1.8 && supportsRoofFixture(footprint, oc[0], oc[1], roomW, roomD)
            && roofFixtureInChunk(opts.clipRect, oc[0], oc[1], roomW, roomD)) {
          pushBox(buckets.matte, oc[0], height + 1.1, oc[1], roomW, 2.2, roomD, shade(color, 0.78));
        }
      }
      buildingIds.add(b.id);
      built++;
      continue;
    }
    const c = centroidOf(footprint);
    const propHere = true; // Finished geometry, including props, is clipped to the tile.

    // Build the doorway on its original facade. Chunk clipping is applied
    // after geometry, so signs and interaction points share the same side.
    let doorGap: { a: [number, number]; b: [number, number]; at: number; w: number; h: number } | undefined;
    let door: { x: number; z: number; nx: number; nz: number } | undefined;
    if (propHere && (!pilot || b.enterable) && height >= DOOR_H + 0.4) {
      const d = doorPositionFor({ ...b, footprint });
      door = d;
      // Project onto the facade rather than comparing edge midpoints.
      let bestDist = Infinity;
      let bestEdge: { a: [number, number]; b: [number, number]; at: number } | undefined;
      for (let i = 0; i < footprint.length; i++) {
        const a = footprint[i]!;
        const p = footprint[(i + 1) % footprint.length]!;
        const len = Math.hypot(p[0] - a[0], p[1] - a[1]);
        if (len < 0.1) continue;
        const at = ((d.x - a[0]) * (p[0] - a[0]) + (d.z - a[1]) * (p[1] - a[1])) / len;
        if (at < 0 || at > len) continue;
        const mx = a[0] + (p[0] - a[0]) * at / len;
        const mz = a[1] + (p[1] - a[1]) * at / len;
        const dist = Math.hypot(mx - d.x, mz - d.z);
        if (dist < bestDist) {
          bestDist = dist;
          bestEdge = { a, b: p, at };
        }
      }
      if (bestEdge && bestEdge.at > DOOR_W / 2 + 0.5 && bestEdge.at < Math.hypot(bestEdge.b[0] - bestEdge.a[0], bestEdge.b[1] - bestEdge.a[1]) - DOOR_W / 2 - 0.5) {
        doorGap = { ...bestEdge, w: DOOR_W, h: DOOR_H };
      }
    }
    let windowFrontage: BuildingEdge | undefined = residential && bucket !== buckets.glassy ? doorGap : undefined;
    if (pilot) {
      // Each sample facade faces the 二巷 centerline from its own side.
      let bestFrontage = 0;
      for (let i = 0; i < footprint.length; i++) {
        const a = footprint[i]!;
        const b = footprint[(i + 1) % footprint.length]!;
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (length < 4) continue;
        const [nx, nz] = edgeOutward(a, b, c);
        const facing = pilot.side * (nx * 0.81437 + nz * 0.58034);
        if (facing > bestFrontage) {
          bestFrontage = facing;
          windowFrontage = { a, b };
        }
      }
    }
    const authoredDoor = doorGap && door
      ? (materials.storefronts?.get(b.id) ?? materials.storefronts?.get(selectGbaStorefrontKey(b, door)))
      : undefined;
    const customShopfront = materials.mountedStorefronts?.has(b.id);

    if (isAncestralHall) {
      // Grey-brick walls, a dark tile roof with a ridge, and a red lintel
      // on the long side. The footprint still comes from the mapped hall.
      const wallH = 6.2;
      buildTier(buckets, buckets.matte, footprint, 0, wallH, 0x8c7358);
      buildTier(buckets, buckets.matte, scaleFootprint(footprint, c, 1.05), wallH, height, 0x3f3832);
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const [x, z] of footprint) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minZ = Math.min(minZ, z);
        maxZ = Math.max(maxZ, z);
      }
      const spanX = maxX - minX;
      const spanZ = maxZ - minZ;
      if (spanX >= spanZ) pushBox(buckets.matte, c[0], height + 0.28, c[1], spanX * 0.7, 0.55, 0.9, 0x2a2622);
      else pushBox(buckets.matte, c[0], height + 0.28, c[1], 0.9, 0.55, spanZ * 0.7, 0x2a2622);
      const gate = doorPositionFor({ ...b, footprint });
      const ry = tangentRy(-gate.nz, gate.nx);
      const gx = gate.x + gate.nx * 0.45;
      const gz = gate.z + gate.nz * 0.45;
      pushBox(buckets.matte, gx - gate.nz * 1.35, 1.7, gz + gate.nx * 1.35, 0.28, 3.4, 0.32, 0x6d5644, ry);
      pushBox(buckets.matte, gx + gate.nz * 1.35, 1.7, gz - gate.nx * 1.35, 0.28, 3.4, 0.32, 0x6d5644, ry);
      pushBox(buckets.sign, gx, 3.35, gz, 3.1, 0.42, 0.22, 0x8e2e2e, ry);
    } else {
      buildTier(buckets, bucket, footprint, 0, height, color, doorGap, mappedRoofColor ?? undefined, b.roofShape, coveredWalls.get(b.id), true, windowFrontage, b.enterable ? undefined : pilot?.ground);
      // Parapet on the roof edge.
      for (let i = 0; i < footprint.length; i++) {
        if (b.roofShape && b.roofShape !== "flat") break;
        const a = footprint[i]!;
        const p = footprint[(i + 1) % footprint.length]!;
        const nrm = edgeOutward(a, p, c);
        const el = Math.hypot(p[0] - a[0], p[1] - a[1]);
        if (el < 0.01) continue;
        pushBox(buckets.matte, (a[0] + p[0]) / 2 + (nrm[0] * 0.15), height + 0.45, (a[1] + p[1]) / 2 + (nrm[1] * 0.15), el, 0.9, 0.3, shade(color, 0.7), tangentRy((p[0] - a[0]) / (el || 1), (p[1] - a[1]) / (el || 1)));
      }
    }

    if (propHere) {
      const rnd = mulberry(hashStr(b.id));
      const bb = footprintBBox(footprint);
      // Roof props: GTA6-style rich rooftop life (AC units, elevator penthouses,
      // helipads on tall office towers, rooftop pools/pergolas on commercial/apartments,
      // solar water heaters on residential roofs, and aviation warning beacons).
      const flatRoof = !b.roofShape || b.roofShape === "flat";
      const acN = flatRoof ? 2 + Math.floor(rnd() * 3) : 0;
      for (let i = 0; i < acN; i++) {
        const px = bb.minX + 3 + rnd() * Math.max(1, bb.maxX - bb.minX - 6);
        const pz = bb.minZ + 3 + rnd() * Math.max(1, bb.maxZ - bb.minZ - 6);
        if (supportsRoofFixture(footprint, px, pz, 2.4, 2.2) && roofFixtureInChunk(opts.clipRect, px, pz, 2.4, 2.2)) {
          // Metallic HVAC chiller unit with top fan intake & twin exhaust ducts
          pushBox(buckets.matte, px, height + 0.62, pz, 2.2, 1.24, 2.0, 0x9aa2a8);
          pushBox(buckets.matte, px, height + 1.28, pz, 1.45, 0.14, 1.45, 0x454f58);
          pushBox(buckets.matte, px - 0.5, height + 1.38, pz, 0.42, 0.16, 0.42, 0x2e363d);
          pushBox(buckets.matte, px + 0.5, height + 1.38, pz, 0.42, 0.16, 0.42, 0x2e363d);
        }
      }
      if (flatRoof && supportsRoofFixture(footprint, c[0], c[1], 7.2, 7.2) && roofFixtureInChunk(opts.clipRect, c[0], c[1], 7.2, 7.2)) {
        if (isTower && b.kind === "office" && height >= 45) {
          // Rooftop helipad pad + illuminated H marker + red aviation beacon + glowing Shenzhen crown ring
          pushBox(buckets.matte, c[0], height + 0.18, c[1], 7.2, 0.36, 7.2, 0x3b444c);
          pushBox(buckets.sign, c[0] - 1.1, height + 0.38, c[1], 0.38, 0.06, 2.8, 0xf7c844);
          pushBox(buckets.sign, c[0] + 1.1, height + 0.38, c[1], 0.38, 0.06, 2.8, 0xf7c844);
          pushBox(buckets.sign, c[0], height + 0.38, c[1], 2.2, 0.06, 0.38, 0xf7c844);
          pushBox(buckets.sign, c[0] + 3.2, height + 0.52, c[1] + 3.2, 0.32, 0.32, 0.32, 0xff3b30);
          // Rooftop illuminated corporate crown light bar (Shenzhen HSAE / Futian night skyline look)
          const crownColor = rnd() > 0.5 ? 0xdff6ff : 0xffe9b5;
          pushBox(buckets.sign, c[0], height + 0.635, c[1] - 3.3, 5.8, 0.55, 0.24, crownColor);
          pushBox(buckets.sign, c[0], height + 0.635, c[1] + 3.3, 5.8, 0.55, 0.24, crownColor);
        } else if (b.kind === "commercial" && height >= 16) {
          // Rooftop sky-lounge pool + twin cooling tower mechanical plant
          pushBox(buckets.matte, c[0], height + 0.22, c[1], 6.4, 0.44, 4.4, 0xd8cfc0);
          pushBox(buckets.sign, c[0], height + 0.46, c[1], 5.4, 0.06, 3.4, 0x38b6ff);
        } else if (b.kind === "residential") {
          // Elevator machine room + rooftop solar water heater array & greenery planter
          pushBox(buckets.matte, c[0] - 1.4, height + 1.15, c[1], 2.8, 2.3, 2.6, shade(color, 0.78));
          pushBox(buckets.matte, c[0] + 1.8, height + 0.45, c[1], 2.2, 0.9, 1.4, 0x2c4257);
          pushBox(buckets.matte, c[0] + 1.8, height + 0.35, c[1] + 1.8, 2.4, 0.65, 1.1, 0x4b7a47);
        }
      }
      if (isTower) {
        if (flatRoof && supportsRoofFixture(footprint, bb.minX + 4, bb.minZ + 4, 2.6, 2.6) &&
          roofFixtureInChunk(opts.clipRect, bb.minX + 4, bb.minZ + 4, 2.6, 2.6)) {
          // Mechanical penthouse + twin cooling tower vents + steel telecom mast
          pushBox(buckets.matte, bb.minX + 4, height + 1.3, bb.minZ + 4, 2.4, 2.6, 2.4, 0x7e8a94);
          pushBox(buckets.matte, bb.minX + 4, height + 2.75, bb.minZ + 4, 1.8, 0.3, 1.8, 0x4c5660);
          pushBox(buckets.matte, bb.minX + 4, height + 4.4, bb.minZ + 4, 0.16, 3.2, 0.16, 0xb8c2cc);
        }
        // Keep roof equipment inside the mapped mass. We do not synthesize
        // smaller roof crowns without per-building source geometry.
        if (towerStyle === 1) {
          // Recessed mechanical-floor belts at a restrained interval create
          // visible vertical rhythm without adding per-window draw calls.
          for (let y = 18; y < height - 6; y += 24) {
            for (let i = 0; i < footprint.length - 1; i++) {
              const a = footprint[i]!;
              const p = footprint[i + 1]!;
              const edgeLength = Math.hypot(p[0] - a[0], p[1] - a[1]);
              if (edgeLength < 2) continue;
              pushBox(buckets.matte, (a[0] + p[0]) / 2, y, (a[1] + p[1]) / 2, edgeLength, 0.2, 0.14, shade(color, 0.68), tangentRy((p[0] - a[0]) / edgeLength, (p[1] - a[1]) / edgeLength));
            }
          }
        }
        if (towerStyle === 3) {
          // Exposed corner fins are a separate facade language from the
          // smooth curtain-wall and belt-lined tower variants.
          for (let i = 0; i < footprint.length - 1; i++) {
            const [x, z] = footprint[i]!;
            pushBox(buckets.matte, x, height / 2, z, 0.24, height, 0.24, shade(color, 0.76));
          }
        }
      }

      // Physical street-level structure: piers, projecting sills, AC and canopies.
      // Limit to the first 12m; upper floors remain batched texture detail.
      const areaSign = footprint.reduce((sum, point, i) => {
        const next = footprint[(i + 1) % footprint.length]!;
        return sum + point[0] * next[1] - next[0] * point[1];
      }, 0) >= 0 ? 1 : -1;
      for (let edge = 0; edge < footprint.length - 1; edge++) {
        const a = footprint[edge]!, end = footprint[edge + 1]!;
        const length = Math.hypot(end[0] - a[0], end[1] - a[1]);
        if (length < 3) continue;
        const tx = (end[0] - a[0]) / length, tz = (end[1] - a[1]) / length;
        const nx = tz * areaSign, nz = -tx * areaSign;
        const ry = tangentRy(tx, tz);
        const bays = Math.max(1, Math.round(length / (b.kind === "office" ? 5.2 : 3.9)));
        const bay = length / bays;
        const trim = b.kind === "residential" ? 0xddd1bb : 0x8d9da5;
        for (let j = 0; j < bays; j++) {
          const x = a[0] + tx * (j + 0.5) * bay;
          const z = a[1] + tz * (j + 0.5) * bay;
          if (opts.clipRect && (x < opts.clipRect.minX - bay || x > opts.clipRect.maxX + bay || z < opts.clipRect.minZ - bay || z > opts.clipRect.maxZ + bay)) continue;
          if (authoredDoor && door && Math.hypot(x - door.x, z - door.z) < bay / 2 + 1.7) continue;
          if (b.kind === "office" || b.kind === "public") {
            const pierHeight = Math.min(height, 7.2);
            if (door && Math.hypot(x - door.x, z - door.z) < DOOR_W / 2 + 0.45) continue;
            if ((coveredWalls.get(b.id)?.get(edge) ?? 0) > 0) continue;
            pushBox(buckets.matte, x - nx * 0.12, pierHeight / 2, z - nz * 0.12, 0.28, pierHeight, 0.22, trim, ry);
          } else if (!hasPodiumVehiclePassage(b.id) && b.kind !== "commercial") {
            for (let y = 3.5; y < Math.min(height - 1, 12); y += 3.2) {
              if (y <= (coveredWalls.get(b.id)?.get(edge) ?? 0)) continue;
              pushBox(buckets.matte, x + nx * 0.055, y, z + nz * 0.055, bay * 0.75, 0.14, 0.1, trim, ry);
              if ((j + Math.floor(y) + facadeVariant) % 2 === 0) {
                // Exterior condenser units with a dark grille and sun cap;
                // a common, recognizable detail on Pearl River Delta residential blocks.
                pushBox(buckets.matte, x + nx * 0.09, y + 0.48, z + nz * 0.09, 0.88, 0.54, 0.38, 0xc0c4c1, ry);
                pushBox(buckets.matte, x + nx * 0.285, y + 0.48, z + nz * 0.285, 0.025, 0.31, 0.026, 0x536066, ry);
                pushBox(buckets.matte, x + nx * 0.09, y + 0.79, z + nz * 0.09, 0.94, 0.07, 0.42, 0x899194, ry);
              }
            }
          }
          const overlapsCustomShop = customShopfront && door && Math.hypot(x - door.x, z - door.z) < 3 + bay / 2;
          if (!overlapsCustomShop && !hasPodiumVehiclePassage(b.id) && (b.kind === "commercial" || b.enterable?.role === "shop") && j % 2 === 0) {
            const shopColor = SIGN_COLORS[(hashStr(b.id) + j) % SIGN_COLORS.length]!;
            // A layered fascia, projecting fabric awning and narrow supports
            // turn the ground floor into a street frontage instead of a
            // repeated blank office texture.
            pushBox(buckets.matte, x + nx * 0.11, 3.13, z + nz * 0.11, bay * 0.9, 0.2, 0.22, shopColor, ry);
            if (b.kind === "commercial" && bay >= 2.4) {
              pushBox(buckets.matte, x + nx * 0.34, 2.88, z + nz * 0.34, bay * 0.82, 0.08, 0.9, shade(shopColor, 1.12), ry);
              for (const side of [-1, 1]) {
                pushBox(buckets.matte, x + nx * 0.34 + tx * side * bay * 0.37, 2.48, z + nz * 0.34 + tz * side * bay * 0.37, 0.055, 0.78, 0.055, 0x554b42, ry);
              }
            }
          }
        }
      }

      // Follow the modeled frontage where available, with bounded balcony geometry.
      if (residential) {
        let made = 0;
        for (let i = 0; i < footprint.length && made < 6; i++) {
          const a = footprint[i]!;
          const p = footprint[(i + 1) % footprint.length]!;
          const nrm = edgeOutward(a, p, c);
          if (windowFrontage ? windowFrontage.a !== a : nrm[1] <= 0.5) continue;
          const len = Math.hypot(p[0] - a[0], p[1] - a[1]);
          if (len < 0.5) continue;
          const floors = Math.floor(height / FACADE_TILE);
          for (let f = 2; f < floors && made < 6; f += 2) {
            const y = f * FACADE_TILE + 0.4;
            const mx = (a[0] + p[0]) / 2 + nrm[0] * 0.55;
            const mz = (a[1] + p[1]) / 2 + nrm[1] * 0.55;
            pushBox(buckets.matte, mx, y, mz, Math.min(len * 0.7, 3.2), 0.15, 1.1, shade(color, 0.85), tangentRy((p[0] - a[0]) / len, (p[1] - a[1]) / len));
            pushBox(buckets.matte, mx + nrm[0] * 0.48, y + 0.52, mz + nrm[1] * 0.48,
              Math.min(len * 0.7, 3.2), 0.76, 0.09, shade(color, 0.79), tangentRy((p[0] - a[0]) / len, (p[1] - a[1]) / len));
            made++;
          }
        }
      }

      // Commercial ground floor: glass shopfront + sign band on the longest edge.
      if (!customShopfront && !authoredDoor && (b.kind === "commercial" || b.enterable?.role === "shop")) {
        const d = door ?? doorPositionFor({ ...b, footprint });
        const len = Math.min(18, Math.hypot(bb.maxX - bb.minX, bb.maxZ - bb.minZ));
        const signColor = SIGN_COLORS[hashStr(b.id) % SIGN_COLORS.length]!;
        const shopRy = tangentRy(-d.nz, d.nx);
        const frontW = Math.max(3, len);
        const nx = d.nx, nz = d.nz;
        const tx = -nz, tz = nx;
        const pillars = Math.max(2, Math.round(frontW / 3));
        for (let bay = 0; bay <= pillars; bay++) {
          const along = (bay / pillars - 0.5) * frontW;
          if (door && Math.abs(along) < DOOR_W / 2 + 0.22) continue;
          pushBox(buckets.matte, d.x + tx * along + nx * 0.09, GROUND_FLOOR_H / 2, d.z + tz * along + nz * 0.09,
            0.19, GROUND_FLOOR_H, 0.28, 0xd8c4a7, shopRy);
        }
        const support = d.x + nx * 0.24;
        const supportZ = d.z + nz * 0.24;
        pushBox(buckets.matte, support, 0.30, supportZ, frontW, 0.60, 0.20, 0xba9f83, shopRy);
        pushBox(buckets.sign, support, GROUND_FLOOR_H + 0.34, supportZ, frontW, 0.34, 0.20, signColor, shopRy);
        pushBox(buckets.sign, support + nx * 0.09, GROUND_FLOOR_H + 0.10, supportZ + nz * 0.09, frontW - 0.22, 0.04, 0.08, 0xffe0b0, shopRy);
      }

      // A real recessed doorway with masonry jambs. Ordinary buildings have
      // a closed double glazed door at the back of the reveal.
      if (door && authoredDoor && !customShopfront) {
        const storefront = authoredDoor.clone();
        storefront.rotateY(Math.atan2(door.nx, door.nz));
        storefront.translate(door.x, 0, door.z);
        buckets.matte.push(storefront);
      } else if (door && doorGap && !customShopfront) {
        const { x, z, nx, nz } = door;
        const office = b.kind === "office" || b.enterable?.role === "office";
        const retail = b.kind === "commercial" || b.enterable?.role === "shop";
        const frame = office ? 0x81939e : retail ? 0x425761 : 0xb9a68d;
        const panel = office ? 0x447287 : retail ? 0x467681 : 0x5d655d;
        // Portal interior: back plane 0.4 m inside, plus sides + top.
        const bx = x - nx * DOOR_DEPTH;
        const bz = z - nz * DOOR_DEPTH;
        const tx = -nz; // tangent along the wall
        const tz = nx;
        const hw = DOOR_W / 2;
        if (b.enterable) {
          pushQuad(buckets.dark, [bx - tx * hw, 0, bz - tz * hw], [bx + tx * hw, 0, bz + tz * hw], [bx + tx * hw, DOOR_H, bz + tz * hw], [bx - tx * hw, DOOR_H, bz - tz * hw], [nx, 0, nz], { u0: 0, u1: 1, v0: 0, v1: 1 }, 0xffffff);
        }
        // Sides + top of the recess (dark).
        pushQuad(buckets.dark, [x - tx * hw, 0, z - tz * hw], [bx - tx * hw, 0, bz - tz * hw], [bx - tx * hw, DOOR_H, bz - tz * hw], [x - tx * hw, DOOR_H, z - tz * hw], [-tx, 0, -tz], { u0: 0, u1: 1, v0: 0, v1: 1 }, 0xffffff);
        pushQuad(buckets.dark, [bx + tx * hw, 0, bz + tz * hw], [x + tx * hw, 0, z + tz * hw], [x + tx * hw, DOOR_H, z + tz * hw], [bx + tx * hw, DOOR_H, bz + tz * hw], [tx, 0, tz], { u0: 0, u1: 1, v0: 0, v1: 1 }, 0xffffff);
        pushQuad(buckets.dark, [x - tx * hw, DOOR_H, z - tz * hw], [x + tx * hw, DOOR_H, z + tz * hw], [bx + tx * hw, DOOR_H, bz + tz * hw], [bx - tx * hw, DOOR_H, bz - tz * hw], [0, -1, 0], { u0: 0, u1: 1, v0: 0, v1: 1 }, 0xffffff);
        // Sign board above the door (real geometry) + doorstep slab.
        const doorRy = tangentRy(tx, tz);
        if (!b.enterable) {
          pushBox(buckets.matte, bx, DOOR_H / 2, bz, DOOR_W, DOOR_H, 0.07, panel, doorRy);
          pushBox(buckets.matte, bx + nx * 0.06, DOOR_H / 2, bz + nz * 0.06, 0.068, DOOR_H, 0.045, 0xb7b0a2, doorRy);
          pushBox(buckets.matte, bx + nx * 0.075, DOOR_H * 0.78, bz + nz * 0.075, DOOR_W, 0.05, 0.05, 0xc6c0b0, doorRy);
        }
        for (const side of [-1, 1]) {
          pushBox(buckets.matte, x + tx * side * (hw + 0.12), DOOR_H / 2, z + tz * side * (hw + 0.12), 0.24, DOOR_H, 0.30, frame, doorRy);
        }
        if (!b.enterable) {
          for (const side of [-1, 1]) {
            pushBox(buckets.matte, bx + tx * side * 0.20 + nx * 0.095, 1.04, bz + tz * side * 0.20 + nz * 0.095,
              0.05, 0.32, 0.07, 0xbbbcb2, doorRy);
          }
        }
        const canopy = office ? 1.24 : retail ? 0.84 : 0.47;
        pushBox(buckets.matte, x + nx * canopy * 0.31, DOOR_H + 0.13, z + nz * canopy * 0.31, 2.9,
          office ? 0.15 : 0.24, canopy, frame, doorRy);
        pushBox(buckets.sign, x + nx * 0.26, DOOR_H + 0.02, z + nz * 0.26, 1.72, 0.065, 0.08, 0xffdfaf, doorRy);
        pushBox(buckets.matte, x + nx * 0.7, 0.06, z + nz * 0.7, 2.8, 0.12, 1.4, shade(color, 0.75), doorRy);
      }

      // Give named landmarks a readable identity at street level. The plaque
      // is a single shared-atlas plane, merged with all other name plaques.
      const nameUv = materials.nameLabels.get(b.id);
      const buildingName = nameUv && !pilot ? buildingDisplayName(b) : null;
      if (nameUv && buildingName) {
        const edge = footprint.slice(0, -1).reduce<{ a: [number, number]; b: [number, number]; length: number } | null>((best, a, i, points) => {
          const p = points[(i + 1) % points.length]!;
          const length = Math.hypot(p[0] - a[0], p[1] - a[1]);
          return !best || length > best.length ? { a, b: p, length } : best;
        }, null);
        if (edge && edge.length > 1) {
          const [ax, az] = edge.a;
          const [bx, bz] = edge.b;
          const midX = door?.x ?? (ax + bx) / 2;
          const midZ = door?.z ?? (az + bz) / 2;
          // Orient toward the outside of the footprint.
          const outward = door ? [door.nx, door.nz] as const : edgeOutward(edge.a, edge.b, c);
          const width = Math.min(Math.max(3.1, [...buildingName].length * 0.47), Math.min(edge.length * 0.78, 10));
          const plaqueHeight = Math.min(0.79, height * 0.25);
          const headroom = height - plaqueHeight / 2 - 0.03;
          const plaqueY = Math.min(headroom, doorGap ? DOOR_H + 0.68 : Math.max(1.05, Math.min(3.6, height * 0.45)));
          const plaqueYaw = Math.atan2(outward[0], outward[1]);
          const plaqueX = midX + outward[0] * 0.13;
          const plaqueZ = midZ + outward[1] * 0.13;
          pushBox(buckets.matte, plaqueX, plaqueY, plaqueZ, width + 0.16, plaqueHeight + 0.10, 0.18, 0x263640, plaqueYaw);
          const plaque = new THREE.PlaneGeometry(width, plaqueHeight);
          const uvs = plaque.getAttribute("uv");
          for (let i = 0; i < uvs.count; i++) {
            const u = uvs.getX(i);
            const v = uvs.getY(i);
            uvs.setXY(i, nameUv.u0 + u * (nameUv.u1 - nameUv.u0), nameUv.v0 + v * (nameUv.v1 - nameUv.v0));
          }
          plaque.rotateY(Math.atan2(outward[0], outward[1]));
          plaque.translate(midX + outward[0] * 0.23, plaqueY, midZ + outward[1] * 0.23);
          buckets.nameSign.push(plaque);
        }
      }
    }
    buildingIds.add(b.id);
    built++;
  }

  const matFor: [Bucket, THREE.Material][] = [
    [buckets.office, materials.office],
    [buckets.residential, materials.residential],
    [buckets.commercial, materials.commercial],
    [buckets.civic, materials.civic],
    [buckets.glassy, materials.glassy],
    [buckets.matte, materials.matte],
    [buckets.sign, materials.sign],
    [buckets.dark, materials.dark],
    [buckets.nameSign, materials.nameSign],
  ];
  for (const [key, bucket] of Object.entries(variantBuckets)) matFor.push([bucket, materials.variants[key]!]);
  for (const [bucket, mat] of matFor) {
    if (bucket.length === 0) continue;
    yield;
    const merged = mergeGeometries(bucket, false);
    for (const geometry of bucket) geometry.dispose();
    if (!merged) continue;
    yield;
    const clipped = opts.clipRect ? yield* clipGeometrySteps(merged, opts.clipRect) : merged;
    if (clipped !== merged) merged.dispose();
    const geometry = !opts.clipRect || overlapsPodiumVehiclePassages(opts.clipRect)
      ? yield* cutPodiumVehiclePassageSteps(clipped)
      : clipped;
    if (geometry !== clipped) clipped.dispose();
    if (!geometry.attributes.position?.count) { geometry.dispose(); continue; }
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.castShadow = true;
    // Batched facade planes are enormous and texture mapped. The player-following
    // shadow map has too little texel density for these walls, producing black
    // speckle in shadowed areas as the camera moves. Keep them as casters so
    // buildings still shade streets and the player, but don't sample the coarse
    // map back onto the facade; window recesses retain their baked AO detail.
    mesh.receiveShadow = false;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  group.userData = { kind: "world2-buildings", buildingCount: built, buildingIds, skipped };
  return group;
}

/**
 * Free a group built by `buildBuildings`. Disposes ONLY chunk-owned
 * geometries — the shared materials/textures are never disposed here
 * (10g ownership rule; disposing one would black out the whole city).
 */
export function disposeBuildings(group: THREE.Group): void {
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry) m.geometry.dispose();
  });
  group.removeFromParent();
}
