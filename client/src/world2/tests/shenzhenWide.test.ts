import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import type { SliceCity } from "../cityData";
import { elevatedStationBuilding, metroTrackPlan, stationAccess, stationName, type MetroAccessData } from "../data/metroAccess";
import { createCurbPlacement } from "../render/curbPlacement";
import { locateMetroEntrance } from "../render/metroEntrances";
import { SHENZHEN_FERRY_DOCKS, shenzhenFerryRoute } from "../data/shenzhenFerry";
import { isCoastalWater, nearestCoastalLand } from "../render/mappedCoast";
import { ARTERIES, BRIDGES, COAST, ISLANDS, METRO_STOPS, PEAKS, RIVERS, SHENZHEN_PLACES, WATERS } from "../data/shenzhenWide";
import { GIG_PAY, playGig, playShift, playVisit } from "../gameplay/cityPlay";
import { createNeeds } from "../gameplay/needs";
import { correctMappedCity, resolveRealPlaces, sliceBounds } from "../gameplay/realPlaces";
import { enuToMini, miniToEnu, radarOffset } from "../gameplay/miniFrame";
import { resolveCityVisits } from "../gameplay/shenzhenWide";
import { createSliceLedger } from "../gameplay/task";

const loadSliceCity = (): SliceCity => JSON.parse(readFileSync(new URL("../data/slice-city.json", import.meta.url), "utf8")) as SliceCity;

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok ${name}`);
};

const city = correctMappedCity(loadSliceCity());
const bounds = sliceBounds(city);
const slicePlaces = resolveRealPlaces(city);
const visits = resolveCityVisits(city, slicePlaces);
function insideSlice(x: number, z: number): boolean {
  return x >= bounds.minX - 80 && x <= bounds.maxX + 80 && z >= bounds.minZ - 80 && z <= bounds.maxZ + 80;
}

function pointInRing(x: number, z: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i]!;
    const [x1, z1] = ring[(i + 1) % ring.length]!;
    if ((z0 > z) !== (z1 > z) && x < ((x1 - x0) * (z - z0)) / ((z1 - z0) || 1e-9) + x0) inside = !inside;
  }
  return inside;
}

const named = (name: string) => {
  const place = SHENZHEN_PLACES.find((item) => item.name === name);
  assert.ok(place, name);
  return place;
};

check("京基100 stays in Luohu", () => {
  const place = named("京基100");
  assert.ok(place.x > 14000 && place.x < 17000);
  assert.equal(place.shape, "crown");
  assert.equal(place.height, 442);
});

check("平安 is the spire, 腾讯 is the twin south of the tile", () => {
  const pingAn = named("平安金融中心");
  assert.equal(pingAn.height, 599);
  assert.equal(pingAn.shape, "spire");
  assert.equal(pingAn.workPay, 672);
  const tencent = named("腾讯滨海大厦");
  assert.equal(tencent.shape, "twin");
  assert.equal(tencent.workPay, 768);
  assert.ok(tencent.x < bounds.minX - 400 && tencent.z > bounds.maxZ + 1000);
});

check("世界之窗 and 西涌 are not pasted into 大冲", () => {
  const window = named("世界之窗");
  assert.equal(window.shape, "needle");
  assert.ok(window.x > bounds.maxX);
  const beach = named("西涌海滩");
  assert.ok(beach.x > 40000);
});

check("the slice already has 科苑公园, so the city pin is not doubled", () => {
  assert.equal(visits.some((place) => place.name === "科苑公园"), false);
  assert.ok(slicePlaces.some((place) => place.id === "keyuan"));
});

check("高新园站 still connects to 白石洲 and 深大", () => {
  const stop = METRO_STOPS.find((item) => item.name === "高新园");
  assert.ok(stop);
  const next = stop.next.map((hop) => hop.name);
  assert.ok(next.includes("白石洲"));
  assert.ok(next.includes("深大"));
});

check("street and village names keep their real kilometre places", () => {
  const shajing = named("沙井街道");
  assert.equal(shajing.kind, "area");
  assert.equal(shajing.height, 0);
  assert.ok(shajing.x < -12000 && shajing.z < -10000);
  const dongmen = named("东门街道");
  assert.ok(dongmen.x > 8000);
  assert.ok(Math.hypot(dongmen.x, dongmen.z) > 4000);
  const areas = SHENZHEN_PLACES.filter((place) => place.kind === "area");
  assert.ok(areas.length > 40);
  assert.ok(areas.every((place) => !insideSlice(place.x, place.z)));
});

check("main roads follow the real avenues", () => {
  const shennan = ARTERIES.find((road) => road.name === "深南大道");
  assert.ok(shennan);
  assert.ok(shennan.points.some(([x, z]) => Math.hypot(x, z) < 8000));
  assert.ok(shennan.points.some(([x]) => x > 10000));
  const baoan = ARTERIES.find((road) => road.name === "宝安大道");
  assert.ok(baoan && baoan.points.some(([x]) => x < -10000));
  const longgang = ARTERIES.find((road) => road.name === "龙岗大道");
  assert.ok(longgang && longgang.points.some(([x]) => x > 20000));
  assert.ok(ARTERIES.length >= 10);
  const stretch = SHENZHEN_PLACES.find((place) => place.kind === "road" && place.name === "深南大道");
  assert.ok(stretch);
  assert.ok(stretch.x > bounds.maxX + 500);
});

check("Shenzhen entrances and grades follow the station catalog and mapped rail", () => {
  const localAsset = (path: string) => JSON.parse(gunzipSync(readFileSync(new URL(`../../../public/world2/cities/${path}`, import.meta.url))).toString("utf8"));
  const metro = localAsset("shenzhen-metro-access.json.gz") as MetroAccessData;
  assert.deepEqual(new Set(Object.keys(metro.stations)), new Set(METRO_STOPS.map(({ name }) => name)));
  assert.ok(Object.values(metro.stations).every((entry) => Object.keys(entry.levels).length));
  assert.equal(stationName("深圳北站", metro), "深圳北站");
  assert.equal(stationName("深圳北站站", metro), "深圳北站");
  assert.equal(stationName("高新园站", metro), "高新园");
  for (const [a, b, line, elevated] of [
    ["清湖", "清龙", "有轨电车", false], ["坪山站", "站前路东", "云巴", true], ["沙井西", "福海西", "穗深城际", true],
  ] as const) {
    const first = metro.stations[a]!, next = metro.stations[b]!;
    const trip = metroTrackPlan(metro, [{ ...first, name: a }, { ...next, name: b }]);
    assert.equal(trip.fromLine, line);
    assert.ok(trip.path.length > 2);
    assert.ok(trip.altitudes.every((height) => elevated ? height > 2.5 : Math.abs(height) < 2.5));
  }
  const north = metro.stations["深圳北站"]!;
  const northAccess = stationAccess(metro, "深圳北站", north, "5")[0]!;
  assert.equal(northAccess.grade, "underground");
  const surface = stationAccess(metro, "清湖站", metro.stations["清湖"]!, "有轨电车")[0]!;
  assert.equal(surface.grade, "surface");
  assert.equal(surface.mapped, false);
  const curb = createCurbPlacement();
  curb.addRoad({ id: "carriageway", osmId: 1, name: null, kind: "residential", points: [[-35, 0], [35, 0]] });
  const simulated = { ...surface, x: 0, z: 0 };
  const localCity = { ...city, buildings: [], greenAreas: [], streetLines: [] };
  const placed = locateMetroEntrance(localCity, curb, simulated, (_x, z) => z >= 0);
  assert.ok(placed && placed.z < -5.5, "the simulated entrance should prefer a walkable inland road shoulder");
  assert.equal(locateMetroEntrance(localCity, createCurbPlacement(), simulated), null, "an unconnected fallback cannot create a portal");
  const highTech = metro.stations["高新园"]!;
  assert.ok(stationAccess(metro, "高新园", highTech).some(({ ref, grade }) => ref === "A" && grade === "underground"));
  const liyuan = metro.stations["梨园"]!;
  const xinsheng = metro.stations["新生"]!;
  const ride = metroTrackPlan(metro, [{ ...liyuan, name: "梨园站" }, { ...xinsheng, name: "新生站" }]);
  assert.equal(ride.fromLine, "3");
  assert.ok(ride.path.length > 10);
  assert.ok(ride.altitudes[0]! > 2.5);
  assert.ok(ride.altitudes.at(-1)! < -2);
  const tile = localAsset("full/tiles/16_-11.json.gz") as SliceCity;
  const building = tile.buildings.find(({ name }) => name === "梨园站");
  assert.ok(building);
  assert.ok(elevatedStationBuilding(metro, building), "the mapped station footprint must not become a solid block over the rails");
});

check("the coastline is the real shore, with Luohu on land", () => {
  assert.ok(COAST.length > 200);
  assert.ok(COAST.some(([x, z]) => Math.hypot(x, z) < 12000));
  assert.ok(COAST.some(([x]) => x < -5000) && COAST.some(([x]) => x > 40000));
  const jingji = named("京基100");
  assert.equal(pointInRing(jingji.x, jingji.z, COAST), true);
  const lingding = ISLANDS.find((ring) => ring.some(([x, z]) => x < -12000 && z > 10000));
  assert.ok(lingding);
  const xs = lingding.map(([x]) => x);
  const zs = lingding.map(([, z]) => z);
  assert.ok(Math.max(...xs) - Math.min(...xs) > 2000);
  assert.ok(Math.max(...zs) - Math.min(...zs) > 2000);
  assert.equal(pointInRing(jingji.x, jingji.z, lingding), false);
  const beach = named("西涌海滩");
  assert.ok(beach.x > 40000);
  assert.ok(RIVERS.length >= 4);
  assert.ok(PEAKS.some((peak) => peak.name === "梧桐山" && peak.ele === 944));
});

check("the Yantian–Nan'ao ferry stays offshore and boards from dry land", () => {
  const data = JSON.parse(gunzipSync(readFileSync(new URL("../../../public/world2/cities/shenzhen-coast.json.gz", import.meta.url))).toString("utf8"));
  const east = shenzhenFerryRoute(0), west = shenzhenFerryRoute(1);
  assert.deepEqual(east, [...west].reverse());
  for (const { x, z, berth } of SHENZHEN_FERRY_DOCKS) {
    assert.equal(isCoastalWater(data, x, z), false);
    assert.equal(isCoastalWater(data, ...berth), true);
    const land = nearestCoastalLand(data, ...berth);
    assert.ok(land && !isCoastalWater(data, land.x, land.z));
  }
  for (let i = 1; i < east.length; i++) {
    const [ax, az] = east[i - 1]!, [bx, bz] = east[i]!;
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 12);
    for (let j = 0; j <= n; j++) {
      assert.ok(isCoastalWater(data, ax + (bx - ax) * j / n, az + (bz - az) * j / n), "route must not cross a mapped shore");
    }
  }
});

check("the 1.0 headquarters keep the heights written for them", () => {
  const byte = named("字节跳动 · 后海中心");
  assert.equal(byte.height, 150);
  assert.equal(byte.shape, "crown");
  const baidu = named("百度国际大厦");
  assert.equal(baidu.shape, "twin");
  assert.ok(baidu.height >= 120);
  const cmb = named("招商银行大厦");
  assert.ok(cmb.height >= 150);
  const north = named("深圳北站");
  assert.equal(north.shape, "terminal");
  assert.ok(north.span >= 160);
  const built = SHENZHEN_PLACES.filter((place) => place.height >= 8 && !place.shape);
  assert.ok(built.length > 400);
});

check("1.0 landmarks keep a shape, and Huaqiangbei keeps its gig", () => {
  const zte = named("中兴通讯大厦");
  assert.equal(zte.shape, "mast");
  assert.equal(zte.workPay, 624);
  const cmb = named("招商银行大厦");
  assert.equal(cmb.shape, "crown");
  const valley = named("欢乐谷");
  assert.equal(valley.shape, "campus");
  assert.ok(valley.span >= 100);
  assert.equal(valley.cost, 120);
  const folk = SHENZHEN_PLACES.filter((place) => place.name.includes("锦绣中华"));
  assert.equal(folk.length, 1);
  assert.equal(folk[0]!.shape, "campus");
  const market = named("华强北");
  assert.ok(market.gig.includes("装机"));
  assert.equal(SHENZHEN_PLACES.some((place) => place.id === "loc-hq"), false);
  const town = named("南头古城");
  assert.equal(town.cost, 35);
  assert.ok(town.gig.includes("夜市"));
  assert.equal(SHENZHEN_PLACES.some((place) => place.id === "loc-nantou"), false);
  const museum = named("深圳博物馆");
  assert.equal(museum.shape, "civic");
  const port = named("蛇口邮轮母港");
  assert.equal(port.shape, "terminal");
});

check("the high summits use the OSM peaks, not the miniature warp", () => {
  const wutong = PEAKS.find((peak) => peak.name === "梧桐山");
  assert.ok(wutong);
  assert.ok(Math.abs(wutong.x - 27056) < 80 && Math.abs(wutong.z - -3731) < 80);
  const qiniang = PEAKS.find((peak) => peak.name === "七娘山");
  assert.ok(qiniang && qiniang.ele === 870 && qiniang.x > 58000 && qiniang.z > 1500);
  const meisha = PEAKS.find((peak) => peak.name === "梅沙尖");
  assert.ok(meisha && Math.hypot(meisha.x - 32708, meisha.z + 7718) < 80);
  assert.equal(PEAKS.some((peak) => peak.name.includes("惠东")), false);
  const climb = named("梧桐山");
  assert.ok(Math.hypot(climb.x - wutong.x, climb.z - wutong.z) < 80);
  const ridge = named("七娘山");
  assert.ok(Math.hypot(ridge.x - qiniang.x, ridge.z - qiniang.z) < 80);
});

check("the bay bridge and the reservoirs stay on the Shenzhen side", () => {
  const bay = BRIDGES.filter((span) => span.name === "深圳湾公路大桥");
  assert.ok(bay.length >= 1 && bay.length <= 2);
  assert.ok(bay.every((span) => span.width >= 40));
  assert.ok(bay.every((span) => span.points.some(([, z]) => z > 10000) && span.points.some(([, z]) => z < 7500)));
  assert.ok(bay.every((span) => span.points.every(([x, z]) => !insideSlice(x, z))));
  assert.equal(BRIDGES.some((span) => /港珠澳|昂船洲|汀九/.test(span.name)), false);
  const lake = WATERS.find((water) => water.name.includes("茜坑") || water.name.includes("甘坑"));
  assert.ok(lake);
  assert.ok(lake.ring.some(([x]) => Math.abs(x) > 4000));
  assert.equal(WATERS.some((water) => /薄扶林|大潭|九龙|九龍/.test(water.name)), false);
  assert.ok(RIVERS.some((river) => river.name === "大沙河" && river.points.some(([x, z]) => Math.hypot(x, z) < 2000)));
  assert.ok(RIVERS.some((river) => river.name === "深圳河"));
  assert.equal(RIVERS.some((river) => river.name === "梧桐河"), false);
});

check("a company day, a gig and a paid visit move money and energy", () => {
  const ledger = createSliceLedger(500);
  const needs = createNeeds({ energy: 80, hunger: 40, mood: 50 });
  const shift = playShift(ledger, needs, 768, 30);
  assert.equal(shift.ok, true);
  assert.equal(ledger.money, 1268);
  assert.equal(needs.energy, 50);
  const gig = playGig(ledger, needs);
  assert.equal(gig.ok, true);
  assert.equal(ledger.money, 1268 + GIG_PAY);
  assert.equal(needs.energy, 32);
  const broke = createSliceLedger(10);
  const visit = playVisit(broke, needs, 30, 24);
  assert.equal(visit.ok, false);
  assert.equal(broke.money, 10);
});

check("the street radar keeps north and the player on the 1.0 map", () => {
  const home = enuToMini(0, 0);
  assert.ok(home.x < -15 && home.x > -24, `origin x ${home.x}`);
  assert.ok(home.z > -2 && home.z < 4, `origin z ${home.z}`);
  const back = miniToEnu(home.x, home.z);
  assert.ok(Math.hypot(back.x, back.z) < 30);
  const south = radarOffset(0, 40, Math.PI);
  assert.ok(south.forward > 30 && Math.abs(south.right) < 1);
});

check("the fictional office is not dropped onto 腾讯滨海", () => {
  const office = SHENZHEN_PLACES.find((place) => place.name.includes("科技园公司"));
  const tencent = named("腾讯滨海大厦");
  if (office) {
    assert.ok(Math.hypot(office.x - tencent.x, office.z - tencent.z) > 800);
  }
});

console.log(`${passed} checks passed`);
