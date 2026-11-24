/**
 * Real places inside the Nanshan slice.
 *
 * Positions come from the OSM snapshot (buildings, parks, the greenway,
 * metro entrances, bus stops). Copy describes what is actually there.
 * Landmarks that sit outside this tile are not moved in.
 */
import type { SliceBuilding, SliceCity } from "../cityData";
import { latLonToEnu } from "../cityData";
import type { SliceLedger } from "./task";

/** OSM tags 大冲郑氏宗祠 as 128 m / 43 floors. It is a one-storey hall. */
export const ANCESTRAL_HALL_HEIGHT_M = 9;

export function correctMappedCity(city: SliceCity): SliceCity {
  let changed = false;
  const buildings = city.buildings.map((building) => {
    if (building.name !== "大冲郑氏宗祠") return building;
    changed = true;
    return { ...building, height: ANCESTRAL_HALL_HEIGHT_M, levels: 1 };
  });
  return changed ? { ...city, buildings } : city;
}

export interface RealPlace {
  id: string;
  name: string;
  blurb: string;
  action: string;
  cost: number;
  mood: number;
  x: number;
  z: number;
  radius: number;
  /** Street prop that matches the real thing: a gate, a metro canopy, a hoop. */
  marker: string;
}

interface PlaceCopy {
  id: string;
  blurb: string;
  action: string;
  cost: number;
  mood: number;
  radius?: number;
  marker?: string;
}

const COPY: Record<string, PlaceCopy> = {
  "大冲郑氏宗祠": {
    id: "zongci",
    blurb: "大冲村郑氏的祠堂。村子建成华润城以后，祠堂还留在原地，是一座矮祠堂。",
    action: "进祠堂看看",
    cost: 0,
    mood: 12,
    radius: 8,
    marker: "hall",
  },
  "华润城剧场": {
    id: "theatre",
    blurb: "华润城剧场，夹在大冲这几座写字楼中间。",
    action: "买张票看一场",
    cost: 48,
    mood: 16,
    radius: 8,
    marker: "theatre",
  },
  "科苑公园": {
    id: "keyuan",
    blurb: "科苑公园。东边是沙河，南边是这片楼。",
    action: "在公园里走走",
    cost: 0,
    mood: 14,
    radius: 16,
    marker: "park",
  },
  "大沙河生态长廊": {
    id: "dasha",
    blurb: "大沙河生态长廊，沿河的绿道，水是沙河。",
    action: "沿绿道走走",
    cost: 0,
    mood: 12,
    radius: 12,
    marker: "river",
  },
  "高新园站": {
    id: "gaoxinyuan",
    blurb: "地铁 1 号线高新园站。出口在深南大道北侧，科技园上下班从这里走。",
    action: "在站口站一会",
    cost: 0,
    mood: 6,
    radius: 8,
    marker: "metro",
  },
  "华润置地总部大厦": {
    id: "cr-hq",
    blurb: "华润置地总部大厦，这片地图里最高的楼。",
    action: "在楼下抬头看看",
    cost: 0,
    mood: 8,
  },
  "大冲国际中心": {
    id: "dachong-intl",
    blurb: "大冲国际中心，大冲这一片的写字楼。",
    action: "在门口看看",
    cost: 0,
    mood: 5,
  },
  "北京银行大厦": {
    id: "bob",
    blurb: "北京银行大厦，大冲的银行写字楼。",
    action: "在门口看看",
    cost: 0,
    mood: 5,
  },
  "南山金融大厦": {
    id: "finance",
    blurb: "南山金融大厦，大冲的写字楼。",
    action: "在门口看看",
    cost: 0,
    mood: 5,
  },
  "万象府": {
    id: "wanxiangfu",
    blurb: "万象府，华润城的住宅。旁边公交站的站名是万象天地。",
    action: "在楼下看看",
    cost: 0,
    mood: 5,
  },
  "华为": {
    id: "huawei-shop",
    blurb: "这里标着华为，是大冲街上的一间门店，楼大约十一米高。",
    action: "在门口看看",
    cost: 0,
    mood: 4,
    radius: 7,
  },
  "万象天地": {
    id: "mixc-stop",
    blurb: "万象天地公交站，站牌在华润城住宅旁边。",
    action: "在站牌下看看",
    cost: 0,
    mood: 4,
    radius: 7,
  },
  "华润城公交首末站": {
    id: "cr-bus",
    blurb: "华润城公交首末站，上客区在这边。",
    action: "在首末站看看",
    cost: 0,
    mood: 4,
    radius: 7,
  },
  "高尔夫练习场": {
    id: "golf",
    blurb: "高尔夫练习场，在这片地图东边。",
    action: "在场边看看",
    cost: 0,
    mood: 6,
    radius: 14,
  },
  "深南大道": {
    id: "shennan",
    blurb: "深南大道，科技园南边的主干道，从这片地图的南沿穿过。",
    action: "沿深南大道走走",
    cost: 0,
    mood: 6,
    radius: 10,
    marker: "avenue",
  },
  "大冲都市花园": {
    id: "garden",
    blurb: "大冲都市花园的公交站，站名就是这个小区。",
    action: "在站牌下看看",
    cost: 0,
    mood: 4,
    radius: 7,
  },
  "沙河西铜鼓天桥": {
    id: "tonggu",
    blurb: "沙河西铜鼓人行天桥，跨在沙河西路上。",
    action: "在天桥上看看",
    cost: 0,
    mood: 6,
    radius: 8,
    marker: "bridge",
  },
  "沙河西大冲天桥": {
    id: "dachong-bridge",
    blurb: "沙河西大冲人行天桥，跨在沙河西路大冲这一段。",
    action: "在天桥上看看",
    cost: 0,
    mood: 6,
    radius: 8,
    marker: "bridge",
  },
  "篮球场": {
    id: "basketball",
    blurb: "科苑公园南边的篮球场，场地范围是地图上的。",
    action: "投几个球",
    cost: 0,
    mood: 10,
    radius: 12,
    marker: "court",
  },
  "足球场": {
    id: "soccer",
    blurb: "科苑公园东南方的足球场，再往南是华润城。场地范围是地图上的。",
    action: "在场上踢一会儿",
    cost: 0,
    mood: 10,
    radius: 14,
    marker: "pitch",
  },
};

function towerCopy(name: string): PlaceCopy | null {
  if (name.startsWith("大冲商务中心")) {
    return {
      id: `biz-${name}`,
      blurb: "大冲商务中心的一座写字楼。A、B、C、D 四座都在这片。",
      action: "在门口看看",
      cost: 0,
      mood: 5,
    };
  }
  if (name.startsWith("华润置地大厦")) {
    return {
      id: `cr-${name}`,
      blurb: "华润置地大厦的一座。总部是另外一栋，叫华润置地总部大厦。",
      action: "在门口看看",
      cost: 0,
      mood: 5,
    };
  }
  return null;
}

export function sliceBounds(city: SliceCity): { minX: number; maxX: number; minZ: number; maxZ: number } {
  const origin = city.origin;
  const westSouth = latLonToEnu(city.bbox.minLat, city.bbox.minLon, origin);
  const eastNorth = latLonToEnu(city.bbox.maxLat, city.bbox.maxLon, origin);
  return { minX: westSouth[0], maxX: eastNorth[0], minZ: eastNorth[1], maxZ: westSouth[1] };
}

function insideBounds(
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
  x: number,
  z: number,
  inset = 0,
): boolean {
  return x >= bounds.minX + inset && x <= bounds.maxX - inset && z >= bounds.minZ + inset && z <= bounds.maxZ - inset;
}

interface Box {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function aabbOf(building: SliceBuilding): Box {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of building.footprint) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  return { minX, maxX, minZ, maxZ };
}

function blockedBy(x: number, z: number, boxes: Box[], gap: number): boolean {
  for (const box of boxes) {
    if (x > box.minX - gap && x < box.maxX + gap && z > box.minZ - gap && z < box.maxZ + gap) return true;
  }
  return false;
}

function standClear(x: number, z: number, boxes: Box[]): { x: number; z: number } | null {
  if (!blockedBy(x, z, boxes, 1.5)) return { x, z };
  for (let k = 0; k < 8; k++) {
    const angle = (k / 8) * Math.PI * 2;
    const clear = clearAlong(x, z, Math.cos(angle), Math.sin(angle), boxes);
    if (clear) return clear;
  }
  return null;
}

/** Walk outward from a wall until the point clears every building box. */
function clearAlong(
  x: number,
  z: number,
  nx: number,
  nz: number,
  boxes: Box[],
  gap = 1.5,
): { x: number; z: number } | null {
  for (let dist = 2.2; dist <= 40; dist += 0.8) {
    const px = x + nx * dist;
    const pz = z + nz * dist;
    if (!blockedBy(px, pz, boxes, gap)) return { x: px, z: pz };
  }
  return null;
}

function ring(footprint: [number, number][]): [number, number][] {
  if (footprint.length > 1) {
    const a = footprint[0]!;
    const b = footprint[footprint.length - 1]!;
    if (a[0] === b[0] && a[1] === b[1]) return footprint.slice(0, -1);
  }
  return footprint;
}

function centroid(points: [number, number][]): { x: number; z: number } {
  let x = 0;
  let z = 0;
  for (const [px, pz] of points) {
    x += px;
    z += pz;
  }
  const n = Math.max(1, points.length);
  return { x: x / n, z: z / n };
}

/** A stand point just outside the building, trying the long sides first. */
function doorStep(building: SliceBuilding, boxes: Box[]): { x: number; z: number } | null {
  const points = ring(building.footprint);
  const c = centroid(points.length ? points : building.footprint);
  const edges = points.map((a, i) => {
    const b = points[(i + 1) % points.length]!;
    return { a, b, len: Math.hypot(b[0] - a[0], b[1] - a[1]) };
  }).filter((edge) => edge.len > 1).sort((p, q) => q.len - p.len);
  for (const edge of edges) {
    const mx = (edge.a[0] + edge.b[0]) / 2;
    const mz = (edge.a[1] + edge.b[1]) / 2;
    const dx = edge.b[0] - edge.a[0];
    const dz = edge.b[1] - edge.a[1];
    let nx = dz / edge.len;
    let nz = -dx / edge.len;
    if ((mx - c.x) * nx + (mz - c.z) * nz < 0) {
      nx = -nx;
      nz = -nz;
    }
    const clear = clearAlong(mx, mz, nx, nz, boxes);
    if (clear) return clear;
  }
  return null;
}

function areaPoint(
  footprint: [number, number][],
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
): { x: number; z: number } | null {
  const inside = ring(footprint).filter(([x, z]) => insideBounds(bounds, x, z, 12));
  if (inside.length === 0) return null;
  const c = centroid(inside);
  if (!insideBounds(bounds, c.x, c.z, 8)) return null;
  return c;
}

function make(name: string, copy: PlaceCopy, x: number, z: number): RealPlace {
  return {
    id: copy.id,
    name,
    blurb: copy.blurb,
    action: copy.action,
    cost: copy.cost,
    mood: copy.mood,
    x,
    z,
    radius: copy.radius ?? 6.5,
    marker: copy.marker ?? "sign",
  };
}

function namedPoints(city: SliceCity, name: string): [number, number][] {
  const points: [number, number][] = [];
  for (const road of city.roads) {
    if (road.name !== name) continue;
    for (const point of road.points) points.push(point);
  }
  return points;
}

export function resolveRealPlaces(city: SliceCity): RealPlace[] {
  const bounds = sliceBounds(city);
  const boxes = city.buildings.map(aabbOf);
  const places: RealPlace[] = [];
  const seen = new Set<string>();

  const add = (place: RealPlace | null) => {
    if (!place || seen.has(place.id)) return;
    if (!insideBounds(bounds, place.x, place.z, 4)) return;
    seen.add(place.id);
    places.push(place);
  };

  for (const building of city.buildings) {
    if (!building.name || building.enterable) continue;
    const copy = COPY[building.name] ?? towerCopy(building.name);
    if (!copy) continue;
    const stepped = doorStep(building, boxes);
    if (!stepped) continue;
    add(make(building.name, copy, stepped.x, stepped.z));
  }

  for (const area of city.greenAreas ?? []) {
    if (!area.name) continue;
    const copy = COPY[area.name];
    if (!copy) continue;
    const point = areaPoint(area.footprint, bounds);
    if (!point) continue;
    const clear = blockedBy(point.x, point.z, boxes, 1.2) ? clearAlong(point.x, point.z, 1, 0, boxes, 1.2) : point;
    if (!clear || !insideBounds(bounds, clear.x, clear.z, 4)) continue;
    add(make(area.name, copy, clear.x, clear.z));
  }

  const greenway = COPY["大沙河生态长廊"]!;
  let path: { x: number; z: number; d: number } | null = null;
  for (const road of city.roads) {
    if (road.name !== "大沙河生态长廊绿道") continue;
    for (const [x, z] of road.points) {
      if (!insideBounds(bounds, x, z, 12)) continue;
      const d = Math.hypot(x - 240, z - 40);
      if (!path || d < path.d) path = { x, z, d };
    }
  }
  if (path) {
    const clear = blockedBy(path.x, path.z, boxes, 1.2) ? clearAlong(path.x, path.z, 0, 1, boxes, 1.2) : path;
    if (clear) add(make("大沙河生态长廊", greenway, clear.x, clear.z));
  }

  const station = COPY["高新园站"]!;
  const entrance = (city.underground ?? []).find((feature) => feature.kind === "subway_entrance" && feature.name === "A" && feature.position);
  if (entrance?.position) {
    const spot = standClear(entrance.position[0], entrance.position[1], boxes);
    if (spot) add(make("高新园站", station, spot.x, spot.z));
  }

  const mixc = (city.fixtures ?? []).find((fixture) => fixture.name === "万象天地");
  if (mixc) {
    const spot = standClear(mixc.position[0], mixc.position[1], boxes);
    if (spot) add(make("万象天地", COPY["万象天地"]!, spot.x, spot.z));
  }
  const depot = (city.fixtures ?? []).find((fixture) => fixture.name === "华润城公交首末站 (上客区)");
  if (depot) {
    const spot = standClear(depot.position[0], depot.position[1], boxes);
    if (spot) add(make("华润城公交首末站", COPY["华润城公交首末站"]!, spot.x, spot.z));
  }
  const garden = (city.fixtures ?? []).find((fixture) => fixture.name === "大冲都市花园");
  if (garden) {
    const spot = standClear(garden.position[0], garden.position[1], boxes);
    if (spot) add(make("大冲都市花园", COPY["大冲都市花园"]!, spot.x, spot.z));
  }

  let avenue: { x: number; z: number; d: number } | null = null;
  for (const [x, z] of namedPoints(city, "深南大道")) {
    // The avenue sits on the south edge of the tile. Step onto its north sidewalk,
    // which is the part that still lies inside the mapped block.
    const spot = { x, z: z - 16 };
    if (!insideBounds(bounds, spot.x, spot.z, 8)) continue;
    const d = Math.abs(spot.x - 430);
    if (!avenue || d < avenue.d) avenue = { ...spot, d };
  }
  if (avenue) {
    const spot = standClear(avenue.x, avenue.z, boxes);
    if (spot) add(make("深南大道", COPY["深南大道"]!, spot.x, spot.z));
  }

  const bridges: [string, string][] = [
    ["沙河西铜鼓人行天桥", "沙河西铜鼓天桥"],
    ["沙河西大冲人行天桥", "沙河西大冲天桥"],
  ];
  for (const [roadName, placeName] of bridges) {
    const points = namedPoints(city, roadName).filter(([x, z]) => insideBounds(bounds, x, z, 8));
    if (points.length === 0) continue;
    const mid = centroid(points);
    const spot = standClear(mid.x, mid.z, boxes);
    if (spot) add(make(placeName, COPY[placeName]!, spot.x, spot.z));
  }

  const pitchPrefer: Record<string, { x: number; z: number }> = {
    basketball: { x: -580, z: -200 },
    soccer: { x: -350, z: -250 },
  };
  for (const sport of ["basketball", "soccer"] as const) {
    const copy = COPY[sport === "basketball" ? "篮球场" : "足球场"]!;
    const prefer = pitchPrefer[sport]!;
    let best: { x: number; z: number; d: number } | null = null;
    for (const area of city.greenAreas ?? []) {
      if (area.sport !== sport) continue;
      const center = centroid(ring(area.footprint));
      if (!insideBounds(bounds, center.x, center.z, 8)) continue;
      const d = Math.hypot(center.x - prefer.x, center.z - prefer.z);
      if (!best || d < best.d) best = { x: center.x, z: center.z, d };
    }
    if (!best) continue;
    const spot = standClear(best.x, best.z, boxes);
    if (spot) add(make(copy.id === "basketball" ? "篮球场" : "足球场", copy, spot.x, spot.z));
  }

  return places;
}

/** Mood for a visit. Parks, the river path and the courts are better in the morning and evening. */
export function visitReward(place: RealPlace, hour: number): { mood: number; note: string } {
  const h = ((hour % 24) + 24) % 24;
  const morning = h >= 6.5 && h < 9;
  const evening = h >= 17 && h < 20;
  if ((place.id === "keyuan" || place.id === "dasha") && (morning || evening)) {
    return { mood: place.mood + 6, note: morning ? "早上这边人还不多。" : "傍晚沿这边走正好。" };
  }
  if ((place.id === "basketball" || place.id === "soccer") && (morning || evening)) {
    return { mood: place.mood + 6, note: morning ? "早上场地还空着。" : "傍晚适合来打一会儿。" };
  }
  if (place.id === "cr-hq" && h >= 19 && h < 23) {
    return { mood: place.mood + 4, note: "楼身的灯还亮着。" };
  }
  return { mood: place.mood, note: "" };
}

export function nearestRealPlace(
  places: RealPlace[],
  pos: { x: number; z: number },
): RealPlace | null {
  let best: RealPlace | null = null;
  let bestD = Infinity;
  for (const place of places) {
    const d = Math.hypot(place.x - pos.x, place.z - pos.z);
    if (d <= place.radius && d < bestD) {
      best = place;
      bestD = d;
    }
  }
  return best;
}

/** Pay the visit. A free place always succeeds. The ledger is unchanged when the balance is short. */
export function visitPlace(ledger: SliceLedger, place: RealPlace): { ok: boolean; error?: string } {
  if (place.cost > 0 && !ledger.debit(place.cost)) return { ok: false, error: "钱不够" };
  return { ok: true };
}
