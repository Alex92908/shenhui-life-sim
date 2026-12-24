import type {
  ZhuyahomeCatalogItem,
  ZhuyahomePlacedItem,
  ZhuyahomeRoom,
  ZhuyahomeShowcase,
} from "./zhuyahomeShowcases";

type Catalog = Record<string, ZhuyahomeCatalogItem>;
type Door = ZhuyahomeRoom["doors"][number];
type Window = ZhuyahomeRoom["windows"][number];

const door = (wall: Door["wall"], pos: number, len = 140, style = "open"): Door =>
  ({ wall, pos, len, h: 245, style });
const win = (wall: Window["wall"], pos: number, len: number, sill = 25): Window =>
  ({ wall, pos, len, sill, h: 270 - sill });
const item = (
  furnitureId: string,
  x: number,
  z: number,
  rotation = 0,
  extra: Partial<ZhuyahomePlacedItem> = {},
): ZhuyahomePlacedItem => ({ furnitureId, x, z, rotation, ...extra });

function room(
  id: string,
  name: string,
  x: number,
  y: number,
  w: number,
  d: number,
  doors: Door[],
  windows: Window[],
  items: ZhuyahomePlacedItem[],
  hiddenWalls: string[] = [],
  floorColor = "#D8D2C8",
  wallColor = "#EAE5DC",
): ZhuyahomeRoom {
  return { id, name, x, y, w, d, poly: null, doors, windows, items, hiddenWalls, floorColor, wallColor };
}

const stairAt = (x: number, y: number, w = 260, d = 420, exitWall: Door["wall"] = "S") => {
  const wallSpan = exitWall === "N" || exitWall === "S" ? w : d;
  return room("stair", "楼梯与电梯厅", x, y, w, d, [door(exitWall, Math.max(20, Math.round((wallSpan - 140) / 2)), 140, "open")], [], [
    item("staircase-u-shaped", Math.round(w / 2), Math.round(d / 2)),
  ], [], "#CFCBC3", "#E4E0D8");
};

/** Register all 30 bespoke Batch 1-3 Blender Draco GLB everyday-life, parking, park & civic props. */
export function everydayLifeCatalog(base: Catalog): Catalog {
  const specs: [string, string, string, string, number, number, number, string?][] = [
    ["life-diner-table", "dining-oak-rect", "苍蝇馆子圆桌与红胶凳", "life_diner_table", 1.65, 1.65, 1.0, "table"],
    ["life-wok-stove", "counter-bar-wood", "明档四眼猛火灶与抽油烟罩", "life_wok_stove", 3.2, 0.95, 2.25, "counter"],
    ["life-dimsum-cart", "decor-plant", "岭南早茶不锈钢点心推车", "life_dimsum_cart", 1.35, 0.78, 1.18, "decor"],
    ["life-seafood-tank", "tvunit-walnut", "盒马蓝光双层海鲜水产池", "life_seafood_tank", 2.8, 1.15, 1.95, "decor"],
    ["life-produce-island", "dining-oak-rect", "生鲜蔬果原木陈列中岛", "life_produce_island", 2.6, 1.35, 1.48, "table"],
    ["life-drink-fridge", "tvunit-walnut", "24H便利店四门发光冷饮立柜", "life_drink_fridge", 2.6, 0.78, 2.15, "decor"],
    ["life-oden-counter", "counter-bar-wood", "便利店关东煮热食收银台", "life_oden_counter", 2.4, 0.88, 1.28, "counter"],
    ["life-tea-table", "dining-oak-rect", "岭南红木圆桌转盘与六椅", "life_tea_round_table", 2.15, 2.15, 0.92, "table"],
    ["life-barber-station", "tvunit-walnut", "潮牌美发双联环灯镜台与理发椅", "life_barber_station", 2.6, 1.25, 2.15, "decor"],
    ["life-ev-charger", "decor-plant", "液冷双枪新能源超充桩", "life_ev_charger", 1.45, 0.68, 1.98, "decor"],
    ["life-parking-barrier", "counter-bar-wood", "智慧停车道闸与收费岗亭", "life_parking_barrier", 3.8, 1.65, 2.48, "decor"],
    ["life-parking-pillar", "decor-plant", "地下车库黄黑反光警示柱", "life_parking_pillar", 0.95, 0.95, 2.8, "decor"],
    ["life-car-wash", "counter-bar-wood", "地下车库精洗美容龙门架", "life_car_wash_bay", 4.2, 2.6, 2.48, "decor"],
    ["life-car-podium", "dining-oak-rect", "4S店聚光旋转展车台与轿跑", "life_car_podium", 4.6, 2.4, 1.55, "decor"],
    ["life-park-pavilion", "decor-plant", "社区公园岭南四角凉亭", "life_park_pavilion", 4.2, 4.2, 3.45, "decor"],
    ["life-park-fitness", "decor-plant", "社区户外健身器材组合", "life_park_fitness", 3.2, 1.8, 1.85, "decor"],
    ["life-kids-playground", "decor-plant", "小区儿童滑梯与双人秋千", "life_kids_playground", 3.6, 2.6, 2.38, "decor"],
    ["life-parcel-locker", "tvunit-walnut", "小区丰巢智能快递柜", "life_parcel_locker", 2.8, 0.65, 2.12, "decor"],
    ["life-basketball-hoop", "decor-plant", "户外标准钢化玻璃篮球架", "life_basketball_hoop", 1.8, 2.2, 3.28, "decor"],
    ["life-pingpong", "dining-oak-rect", "社区户外蓝色乒乓球台", "life_pingpong_table", 2.74, 1.52, 0.92, "table"],
    ["life-esports-pod", "dining-oak-rect", "赛博电竞三联RGB战队舱", "life_esports_pod", 3.2, 1.25, 1.55, "table"],
    ["life-wooden-dummy", "decor-plant", "岭南咏春木人桩与醒狮兵器架", "life_wooden_dummy", 1.8, 1.15, 1.88, "decor"],
    ["life-treadmill-row", "dining-oak-rect", "三连排商用跑步机矩阵", "life_treadmill_row", 3.2, 1.85, 1.52, "decor"],
    ["life-squat-rack", "decor-plant", "力量深蹲架与奥林匹克杠铃", "life_squat_rack", 2.4, 1.65, 2.25, "decor"],
    ["life-ktv-booth", "sofa-modular-green", "豪华KTV环绕绒面沙发与发光茶几", "life_ktv_booth", 3.6, 2.4, 1.65, "sofa"],
    ["life-judge-bench", "counter-bar-wood", "庄严审判庭高台法官席与国徽墙", "life_judge_bench", 4.4, 1.65, 2.35, "counter"],
    ["life-police-console", "counter-bar-wood", "110智慧接警三联屏指挥台", "life_police_console", 3.8, 1.25, 2.25, "counter"],
    ["life-bank-counter", "counter-bar-wood", "银行防弹玻璃大理石柜台", "life_bank_counter", 3.8, 1.15, 2.2, "counter"],
    ["life-hotel-desk", "counter-bar-wood", "五星级酒店鎏金大理石礼宾前台", "life_hotel_desk", 4.4, 1.25, 2.38, "counter"],
    ["life-fire-locker", "tvunit-walnut", "消防特勤站战斗服装备柜", "life_fire_locker", 3.2, 0.72, 2.25, "decor"],
    ["life-shopping-cart", "decor-plant", "商超不锈钢购物车停放区", "life_shopping_cart", 1.25, 0.95, 1.02, "decor"],
    ["life-grocery-gondola", "dining-oak-rect", "双面商超零食日百货架", "life_grocery_gondola", 2.6, 0.95, 1.78, "decor"],
  ];
  const fallback = Object.values(base)[0]!;
  const flip180 = new Set(["life-esports-pod"]);
  return Object.fromEntries(specs.map(([id, source, name, file, w, d, h, category]) => {
    const orig = base[source] ?? fallback;
    return [id, {
      ...orig,
      id,
      name,
      category: category ?? orig.category,
      w,
      d,
      h,
      fit: "contain",
      rotY: flip180.has(id) ? Math.PI : 0,
      preRotX: 0,
      preRotZ: 0,
      yOffset: 0,
      selfLit: false,
      glbUrl: `/models/world/interiors/blender-designed/${file}.glb`,
    }];
  })) as Catalog;
}

// 1. 小区苍蝇馆子 & 港式大排档 (大堂圆桌红胶凳 + 明档猛火灶后厨 + 露天外摆夜市棚)
export function createStreetDinerShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const hall = room(
    "living", "苍蝇馆子 / 大排档烟火大堂", 0, 380, 1200, 780,
    [door("S", 500, 200), door("N", 500, 180)],
    [win("S", 80, 380), win("S", 740, 380), win("W", 120, 540), win("E", 120, 540)],
    [
      item("pub-ceiling-grid", 320, 390, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 880, 390, 90, { mountCeiling: true }),
      item("life-diner-table", 240, 210, 0),
      item("life-diner-table", 240, 510, 45),
      item("life-diner-table", 600, 360, 0),
      item("life-diner-table", 960, 210, 45),
      item("life-diner-table", 960, 510, 0),
      item("life-drink-fridge", 1140, 360, 270),
      item("life-oden-counter", 240, 65, 0),
      item("pub-fids", 920, 35, 0, { elevationY: 120 }),
    ],
    [], "#C8B8A2", "#EFE6D8",
  );
  const kitchen = room(
    "kitchen", "明档四眼猛火灶后厨", 0, 0, 1200, 380,
    [door("S", 500, 180)],
    [win("N", 120, 960, 100)],
    [
      item("pub-ceiling-grid", 600, 190, 0, { mountCeiling: true }),
      item("life-wok-stove", 260, 65, 0),
      item("life-wok-stove", 940, 65, 0),
      item("life-seafood-tank", 600, 75, 0),
      item("life-drink-fridge", 1140, 210, 270),
      item("pub-cashier", 180, 290, 180),
    ],
    [], "#D0D4D8", "#EAECEF",
  );
  const patio: ZhuyahomeRoom = {
    ...room(
      "terrace", "小区楼下夜市露天外摆", 0, 1160, 1200, 360,
      [door("N", 500, 200)], [],
      [
        item("life-diner-table", 230, 190, 0),
        item("life-diner-table", 600, 220, 45),
        item("life-diner-table", 970, 190, 0),
        item("res-plant", 75, 290, 0),
        item("res-plant", 1125, 290, 0),
      ],
      ["S", "E", "W"], "#8E8A82", "#B8B2A8",
    ),
    exteriorStyle: "open",
  };
  return {
    ...base,
    id: "set_diner",
    sourceId: "everyday-diner-v1",
    name: "小区苍蝇馆子 · 港式大排档 (3区烟火)",
    badge: "市井烟火 · 大排档",
    subtitle: "明档四眼猛火灶 + 不锈钢圆桌红胶凳 + 海鲜水产池 + 冰柜啤酒墙 + 露天夜市外摆",
    areaSqm: 185,
    floors: [[hall, kitchen, patio]],
  };
}

// 2. 岭南粤式早茶茶楼 (2层：1F 红木圆桌大堂+点心推车+明档点心房；2F 梅兰竹菊雅座包厢)
export function createTeahouseShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const f1Hall = room(
    "living", "1F 岭南早茶大堂", 0, 420, 1240, 820,
    [door("S", 520, 200), door("N", 530, 180)],
    [win("S", 80, 400), win("S", 760, 400), win("W", 100, 620), win("E", 100, 620)],
    [
      item("fs-peace-chandelier", 620, 410, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 260, 410, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 980, 410, 90, { mountCeiling: true }),
      item("life-tea-table", 270, 220, 0),
      item("life-tea-table", 270, 560, 0),
      item("life-tea-table", 970, 220, 0),
      item("life-tea-table", 970, 560, 0),
      item("life-dimsum-cart", 620, 280, 0),
      item("life-dimsum-cart", 620, 520, 180),
      item("pub-cashier", 250, 755, 180),
    ],
    [], "#9E7856", "#EFE5D4",
  );
  const f1Kitchen = room(
    "kitchen", "1F 现蒸点心明档房", 0, 0, 980, 420,
    [door("S", 530, 180), door("E", 140, 140)],
    [win("N", 100, 780, 100)],
    [
      item("pub-ceiling-grid", 490, 210, 0, { mountCeiling: true }),
      item("life-wok-stove", 260, 65, 0),
      item("life-seafood-tank", 700, 75, 0),
      item("life-dimsum-cart", 240, 260, 90),
      item("life-drink-fridge", 65, 240, 90),
    ],
    [], "#D4D2CC", "#EDEBE6",
  );
  const f1Stair = stairAt(980, 0, 260, 420, "W");
  const f2Vip = room(
    "dining", "2F 梅兰竹菊贵宾包厢厅", 0, 420, 1240, 820,
    [door("N", 980, 160)],
    [win("S", 100, 1040), win("W", 100, 620), win("E", 100, 620)],
    [
      item("fs-peace-chandelier", 360, 410, 0, { mountCeiling: true }),
      item("fs-peace-chandelier", 880, 410, 0, { mountCeiling: true }),
      item("life-tea-table", 320, 260, 0),
      item("life-tea-table", 320, 600, 0),
      item("life-tea-table", 880, 420, 0),
      item("life-dimsum-cart", 620, 420, 0),
      item("pub-dutyfree", 60, 410, 90),
      item("res-sofa", 880, 730, 180),
    ],
    [], "#8E6848", "#EFE4D2",
  );
  const f2Stair = stairAt(980, 0, 260, 420, "S");
  return {
    ...base,
    id: "set_teahouse",
    sourceId: "everyday-teahouse-v1",
    name: "岭南粤式早茶茶楼 (2层满配)",
    badge: "2F 岭南茶楼",
    subtitle: "红木圆桌转盘 · 竹蒸笼点心推车 · 海鲜明档点心房 · 二楼梅兰竹菊包厢",
    areaSqm: 260,
    floors: [[f1Hall, f1Kitchen, f1Stair], [f2Vip, f2Stair]],
  };
}

// 3. 盒马鲜生 / 生鲜大卖场 & 24H 社区便利店 (升级替换旧 set_market)
export function createFreshMarketShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const hall = room(
    "living", "盒马鲜生 & 24H 生鲜便利大卖场", 0, 0, 1400, 960,
    [door("S", 600, 200)],
    [win("S", 80, 460), win("S", 860, 460), win("W", 120, 720), win("E", 120, 720)],
    [
      item("pub-ceiling-grid", 360, 480, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 700, 480, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 1040, 480, 90, { mountCeiling: true }),
      // Seafood aquarium wall (north)
      item("life-seafood-tank", 320, 80, 0),
      item("life-seafood-tank", 700, 80, 0),
      item("life-seafood-tank", 1080, 80, 0),
      // Fresh produce wooden islands (north-center)
      item("life-produce-island", 380, 350, 0),
      item("life-produce-island", 1020, 350, 0),
      item("life-produce-island", 700, 490, 0),
      // Double-sided supermarket snack & daily-goods gondola aisles (south-center)
      item("life-grocery-gondola", 380, 610, 0),
      item("life-grocery-gondola", 1020, 610, 0),
      // 4-door illuminated beverage fridges (west & east walls)
      item("life-drink-fridge", 60, 320, 90),
      item("life-drink-fridge", 60, 640, 90),
      item("life-drink-fridge", 1340, 320, 270),
      item("life-drink-fridge", 1340, 640, 270),
      // Entrance chrome shopping cart corral + oden hot food & dual-POS checkout counters
      item("life-shopping-cart", 460, 845, 90),
      item("life-oden-counter", 240, 820, 180),
      item("pub-cashier", 1090, 820, 180),
    ],
    [], "#D8DCE2", "#F2F5F8",
  );
  return {
    ...base,
    id: "set_market",
    sourceId: "everyday-market-v2",
    name: "盒马鲜生 / 24H 社区生鲜便利大卖场",
    badge: "生鲜超市 · 24H便利",
    subtitle: "三联蓝光海鲜水产池 · 蔬果原木中岛 · 四排发光冷饮冰柜 · 关东煮热食收银台",
    areaSqm: 268,
    floors: [[hall]],
  };
}

// 4. B1/B2 地下智慧立体车库 (2层：B1 道闸岗亭+6台液冷超充+环氧地坪+电梯厅；B2 精洗美容工位+VIP超充区)
export function createSmartParkingShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const b1Main = room(
    "living", "B1 地下智慧车库 (A/B区 · 液冷超充站)", 0, 420, 1600, 960,
    [door("S", 680, 240), door("N", 690, 180)],
    [],
    [
      item("pub-ceiling-grid", 360, 480, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 800, 480, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 1240, 480, 90, { mountCeiling: true }),
      // Entry guard booth & auto boom barrier
      item("life-parking-barrier", 340, 770, 0),
      // 6 liquid-cooled EV superchargers along west & east parking bays
      item("life-ev-charger", 90, 200, 90),
      item("life-ev-charger", 90, 460, 90),
      item("life-ev-charger", 90, 720, 90),
      item("life-ev-charger", 1510, 200, 270),
      item("life-ev-charger", 1510, 460, 270),
      item("life-ev-charger", 1510, 720, 270),
      // Yellow/black reflective structural pillars + fire boxes
      item("life-parking-pillar", 460, 260, 0),
      item("life-parking-pillar", 1140, 260, 0),
      item("life-parking-pillar", 460, 560, 0),
      item("life-parking-pillar", 1140, 560, 0),
      // Showcase parked EV coupe on bay + parcel locker & FIDS vacancy board
      item("life-car-podium", 1240, 770, 0),
      item("life-parcel-locker", 1220, 55, 0),
      item("pub-fids", 800, 35, 0, { elevationY: 115 }),
    ],
    [], "#424B54", "#68737E",
  );
  const b1Stair = stairAt(670, 0, 260, 420, "S");
  const b2Main = room(
    "hallway", "B2 精洗美容中心与 VIP 充电车库", 0, 420, 1600, 960,
    [door("N", 690, 180)],
    [],
    [
      item("pub-ceiling-grid", 360, 480, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 800, 480, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 1240, 480, 90, { mountCeiling: true }),
      item("life-car-wash", 340, 300, 0),
      item("life-car-wash", 340, 680, 0),
      item("life-car-podium", 1200, 320, 0),
      item("life-car-podium", 1200, 680, 180),
      item("life-ev-charger", 1510, 320, 270),
      item("life-ev-charger", 1510, 680, 270),
      item("life-parking-pillar", 780, 320, 0),
      item("life-parking-pillar", 780, 680, 0),
      item("pub-cashier", 1200, 880, 180),
    ],
    [], "#38414A", "#5D6874",
  );
  const b2Stair = stairAt(670, 0, 260, 420, "S");
  return {
    ...base,
    id: "set_parking",
    sourceId: "everyday-parking-v2",
    name: "B1/B2 地下智慧立体车库 & 超充精洗中心",
    badge: "2F 智慧车库 · 超充",
    subtitle: "B1 自动道闸岗亭 + 6台液冷超充桩 + 黄黑警示柱网 · B2 双工位精洗美容龙门架",
    areaSqm: 620,
    floors: [[b1Main, b1Stair], [b2Main, b2Stair]],
  };
}

// 5. 潮牌造型美发沙龙 (set_barber)
export function createBarberSalonShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const main = room(
    "living", "潮牌造型美发主区", 0, 0, 1100, 760,
    [door("S", 460, 180)],
    [win("S", 80, 320), win("S", 700, 320), win("W", 120, 520)],
    [
      item("pub-ceiling-grid", 550, 380, 0, { mountCeiling: true }),
      item("life-barber-station", 260, 90, 0),
      item("life-barber-station", 840, 90, 0),
      item("life-barber-station", 1015, 420, 270),
      item("pub-cosmetics", 550, 380, 0),
      item("pub-cashier", 240, 670, 180),
      item("res-sofa", 840, 660, 180),
    ],
    [], "#D4CCC0", "#EFECE6",
  );
  return {
    ...base,
    id: "set_barber",
    sourceId: "everyday-barber-v1",
    name: "潮牌造型美发沙龙 · Tony 工坊",
    badge: "美发沙龙",
    subtitle: "6 工位环形补光魔镜与液压理发椅 · 美妆护发中岛 · 等候沙发与收银台",
    areaSqm: 168,
    floors: [[main]],
  };
}

// 6. 新能源汽车旗舰 4S 展厅 (2层：1F 双展车台+交付区+超充；2F VIP 洽谈咖啡吧)
export function createCarShowroomShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const f1 = room(
    "living", "1F 新能源旗舰展车大厅", 0, 420, 1440, 860,
    [door("S", 610, 220), door("N", 630, 180)],
    [win("S", 80, 480), win("S", 880, 480), win("W", 100, 660), win("E", 100, 660)],
    [
      item("pub-ceiling-grid", 360, 430, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 720, 430, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 1080, 430, 90, { mountCeiling: true }),
      item("life-car-podium", 360, 340, 0),
      item("life-car-podium", 1080, 340, 180),
      item("life-ev-charger", 90, 680, 90),
      item("life-ev-charger", 1350, 680, 270),
      item("pub-fids", 720, 35, 0, { elevationY: 115 }),
      item("pub-cashier", 340, 740, 180),
      item("pub-mall-kiosk", 1080, 720, 0),
    ],
    [], "#DCE0E6", "#F4F6F9",
  );
  const f1Stair = stairAt(590, 0, 260, 420, "S");
  const f2 = room(
    "hallway", "2F 车主 VIP 洽谈与交付咖啡廊", 0, 420, 1440, 860,
    [door("N", 630, 180)],
    [win("S", 100, 1240), win("W", 100, 660), win("E", 100, 660)],
    [
      item("pub-ceiling-grid", 360, 430, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 1080, 430, 90, { mountCeiling: true }),
      item("fs-sbux-bar", 360, 120, 0),
      item("fs-exec-table", 1080, 300, 0),
      item("res-sofa", 360, 560, 0),
      item("res-stone-table", 360, 670, 0),
      item("dining-marble-round", 1080, 660, 0),
      item("res-seat", 1000, 660, 90),
      item("res-seat", 1160, 660, 270),
    ],
    [], "#C8BFB2", "#EFECE6",
  );
  const f2Stair = stairAt(590, 0, 260, 420, "S");
  return {
    ...base,
    id: "set_showroom",
    sourceId: "everyday-showroom-v1",
    name: "新能源汽车旗舰 4S 展厅 (2层)",
    badge: "2F 新能源 4S 展厅",
    subtitle: "1F 双聚光旋转展车台 + 液冷超充演示 · 2F 车主交付咖啡吧与 VIP 洽谈廊",
    areaSqm: 495,
    floors: [[f1, f1Stair], [f2, f2Stair]],
  };
}

// 7. 赛博电竞黑科技馆 (set_esports)
export function createEsportsShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const arena = room(
    "living", "赛博电竞对战主大厅 (12席RGB战队舱)", 0, 0, 1320, 920,
    [door("S", 570, 180)],
    [],
    [
      item("pub-ceiling-grid", 340, 460, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 980, 460, 90, { mountCeiling: true }),
      item("fs-cinema-wall", 660, 55, 0),
      item("life-esports-pod", 290, 290, 0),
      item("life-esports-pod", 1030, 290, 0),
      item("life-esports-pod", 290, 570, 0),
      item("life-esports-pod", 1030, 570, 0),
      item("life-drink-fridge", 60, 740, 90),
      item("pub-cashier", 1030, 820, 180),
      item("pub-mall-kiosk", 660, 440, 0),
    ],
    [], "#181B24", "#242836",
  );
  return {
    ...base,
    id: "set_esports",
    sourceId: "everyday-esports-v1",
    name: "赛博电竞黑科技馆 (12席RGB战队舱)",
    badge: "赛博电竞馆",
    subtitle: "12 席 RGB 曲面屏电竞对战舱 · 巨幕观赛屏 · 能量冷饮墙与电竞吧台",
    areaSqm: 242,
    floors: [[arena]],
  };
}

// 8. 岭南咏春武馆 (set_dojo)
export function createDojoShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const hall = room(
    "living", "岭南咏春木人桩练功大堂", 0, 0, 1200, 840,
    [door("S", 510, 180)],
    [win("W", 120, 600), win("E", 120, 600)],
    [
      item("pub-ceiling-grid", 600, 420, 0, { mountCeiling: true }),
      item("life-wooden-dummy", 260, 200, 0),
      item("life-wooden-dummy", 600, 170, 0),
      item("life-wooden-dummy", 940, 200, 0),
      item("life-wooden-dummy", 260, 540, 90),
      item("life-wooden-dummy", 940, 540, 270),
      item("life-tea-table", 600, 520, 0),
      item("res-plant", 100, 740, 0),
      item("res-plant", 1100, 740, 0),
    ],
    [], "#A8845C", "#EFE5D4",
  );
  return {
    ...base,
    id: "set_dojo",
    sourceId: "everyday-dojo-v1",
    name: "岭南咏春木人桩武馆",
    badge: "岭南武馆",
    subtitle: "5 组咏春红木桩与醒狮兵器架 · 宗师茶席 · 原木练功地板",
    areaSqm: 202,
    floors: [[hall]],
  };
}

// 9. 大湾区长途汽车客运总站 (set_bus_hub)
export function createBusTerminalShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const hall = room(
    "living", "大湾区长途汽车客运候车大厅", 0, 0, 1360, 860,
    [door("S", 580, 200)],
    [win("S", 80, 440), win("S", 840, 440), win("N", 120, 1120)],
    [
      item("pub-ceiling-grid", 340, 430, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 1020, 430, 90, { mountCeiling: true }),
      item("pub-transit-gates", 340, 170, 0),
      item("pub-transit-gates", 1020, 170, 0),
      item("pub-fids", 680, 35, 0, { elevationY: 115 }),
      item("pub-airport-bench", 340, 430, 0),
      item("pub-airport-bench", 1020, 430, 0),
      item("pub-airport-bench", 340, 620, 0),
      item("pub-security", 1020, 630, 0),
      item("life-oden-counter", 240, 790, 180),
      item("pub-luggage", 680, 430, 0),
    ],
    [], "#D0D6DE", "#ECF0F4",
  );
  return {
    ...base,
    id: "set_bus_hub",
    sourceId: "everyday-bushub-v1",
    name: "大湾区长途汽车客运总站",
    badge: "客运总站",
    subtitle: "双组检票闸机 · 班次 LED 大屏 · 安检通道 · 候车连排椅与站内热食小卖部",
    areaSqm: 234,
    floors: [[hall]],
  };
}

// 10. 五星级海景度假酒店 (2层：1F 挑高鎏金礼宾大堂+酒廊；2F 行政海景套房)
export function createGrandHotelShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const f1 = room(
    "living", "1F 五星级酒店挑高礼宾大堂", 0, 420, 1400, 860,
    [door("S", 590, 220), door("N", 610, 180)],
    [win("S", 80, 460), win("S", 860, 460), win("W", 120, 620), win("E", 120, 620)],
    [
      item("fs-peace-chandelier", 700, 430, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 300, 430, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 1100, 430, 90, { mountCeiling: true }),
      item("life-hotel-desk", 320, 130, 0),
      item("fs-grand-bar", 1060, 220, 0),
      item("res-rug", 700, 460, 0),
      item("res-sofa", 700, 350, 0),
      item("res-stone-table", 700, 465, 0),
      item("pub-luggage", 220, 640, 0),
      item("pub-vitrine", 1120, 660, 0),
      item("res-plant", 110, 750, 0),
      item("res-plant", 1290, 750, 0),
    ],
    [], "#DFD8CC", "#F2EEE6",
  );
  const f1Stair = stairAt(570, 0, 260, 420, "S");
  const f2 = room(
    "bedroom", "2F 海景总统行政套房与观景廊", 0, 420, 1400, 860,
    [door("N", 610, 180)],
    [win("S", 100, 1200), win("W", 120, 620), win("E", 120, 620)],
    [
      item("fs-peace-chandelier", 700, 430, 0, { mountCeiling: true }),
      item("res-bed", 320, 360, 90),
      item("res-sofa", 1040, 340, 0),
      item("res-stone-table", 1040, 455, 0),
      item("fs-cinema-wall", 1040, 65, 0),
      item("res-dining", 700, 680, 0),
      item("pub-dutyfree", 1340, 440, 270),
    ],
    [], "#C8B8A2", "#F1ECE4",
  );
  const f2Stair = stairAt(570, 0, 260, 420, "S");
  return {
    ...base,
    id: "set_hotel",
    sourceId: "everyday-hotel-v2",
    name: "五星级海景度假酒店 (2层旗舰)",
    badge: "2F 五星酒店",
    subtitle: "1F 鎏金大理石礼宾前台 + 360° 大堂酒廊 · 2F 海景行政套房与私人影院",
    areaSqm: 480,
    floors: [[f1, f1Stair], [f2, f2Stair]],
  };
}

// 11. 豪华量贩 KTV 欢唱会所 (升级替换旧 set_ktv)
export function createKtvClubShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const lobby = room(
    "living", "KTV 霓虹迎宾大堂与酒水超市", 560, 0, 760, 820,
    [door("S", 290, 180), door("W", 320, 160), door("E", 320, 160)],
    [],
    [
      item("pub-ceiling-grid", 380, 410, 90, { mountCeiling: true }),
      item("fs-grand-bar", 380, 190, 0),
      item("life-drink-fridge", 380, 45, 0),
      item("pub-cashier", 380, 560, 180),
      item("pub-mall-kiosk", 150, 700, 0),
      item("res-plant", 640, 700, 0),
    ],
    [], "#201A2C", "#302642",
  );
  const vipRoom = room(
    "vip_ktv", "V888 总统豪华派对包房", 0, 0, 560, 820,
    [door("E", 320, 160)],
    [],
    [
      item("pub-ceiling-grid", 280, 410, 90, { mountCeiling: true }),
      item("fs-cinema-wall", 260, 55, 0),
      item("life-ktv-booth", 260, 390, 0),
      item("fs-billiards", 260, 690, 0),
      item("life-drink-fridge", 60, 660, 90),
    ],
    [], "#241828", "#36223C",
  );
  const midRoom = room(
    "mid_ktv", "赛博主题欢唱中包房", 1320, 0, 560, 820,
    [door("W", 320, 160)],
    [],
    [
      item("pub-ceiling-grid", 280, 410, 90, { mountCeiling: true }),
      item("fs-cinema-wall", 300, 55, 0),
      item("life-ktv-booth", 300, 420, 0),
      item("pub-dutyfree", 500, 660, 270),
      item("res-sofa", 300, 740, 180),
    ],
    [], "#1E1B2E", "#2E2946",
  );
  return {
    ...base,
    id: "set_ktv",
    sourceId: "everyday-ktv-v2",
    name: "豪华量贩 KTV 欢唱会所 (3厅满配)",
    badge: "豪华 KTV 会所",
    subtitle: "霓虹大堂酒水超市 · V888 总统派对大包（含台球+立麦+巨幕）· 赛博主题中包",
    areaSqm: 310,
    floors: [[lobby, vipRoom, midRoom]],
  };
}

// 12. 24H 都市健身会所 (2层：1F 有氧跑步机矩阵+力量深蹲区；2F 自由搏击与更衣休息廊)
export function createFitnessGymShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const f1 = room(
    "living", "1F 有氧跑步机与力量深蹲主区", 0, 420, 1360, 840,
    [door("S", 580, 200), door("N", 590, 180)],
    [win("S", 80, 440), win("S", 840, 440), win("W", 100, 640), win("E", 100, 640)],
    [
      item("pub-ceiling-grid", 340, 420, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 1020, 420, 90, { mountCeiling: true }),
      item("life-treadmill-row", 320, 210, 0),
      item("life-treadmill-row", 320, 520, 0),
      item("life-squat-rack", 1040, 210, 0),
      item("life-squat-rack", 1040, 520, 0),
      item("life-drink-fridge", 1300, 700, 270),
      item("pub-cashier", 280, 740, 180),
      item("pub-fids", 680, 35, 0, { elevationY: 115 }),
    ],
    [], "#2A2E36", "#3E444F",
  );
  const f1Stair = stairAt(550, 0, 260, 420, "S");
  const f2 = room(
    "hallway", "2F 拳击瑜伽与会员蛋白水吧廊", 0, 420, 1360, 840,
    [door("N", 590, 180)],
    [win("S", 100, 1160), win("W", 100, 640), win("E", 100, 640)],
    [
      item("pub-ceiling-grid", 340, 420, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 1020, 420, 90, { mountCeiling: true }),
      item("life-wooden-dummy", 280, 240, 0),
      item("life-squat-rack", 280, 580, 0),
      item("fs-sbux-bar", 1020, 160, 0),
      item("life-pingpong", 1020, 560, 0),
      item("res-sofa", 680, 720, 180),
    ],
    [], "#363B44", "#EAECEF",
  );
  const f2Stair = stairAt(550, 0, 260, 420, "S");
  return {
    ...base,
    id: "set_gym",
    sourceId: "everyday-gym-v2",
    name: "24H 都市旗舰健身会所 (2层)",
    badge: "2F 健身会所",
    subtitle: "1F 六台商用跑步机矩阵 + 双深蹲架力量区 · 2F 搏击乒乓与蛋白水吧",
    areaSqm: 460,
    floors: [[f1, f1Stair], [f2, f2Stair]],
  };
}

// 13. 110 智慧联防公安局 (2层：1F 接警指挥大厅；2F 刑侦办案与审讯中心)
export function createPoliceStationShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const f1 = room(
    "living", "1F 110 智慧接警与联防指挥大厅", 0, 420, 1320, 820,
    [door("S", 570, 180), door("N", 570, 180)],
    [win("S", 80, 420), win("S", 820, 420)],
    [
      item("pub-ceiling-grid", 340, 410, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 980, 410, 90, { mountCeiling: true }),
      item("life-police-console", 320, 170, 0),
      item("life-police-console", 1000, 170, 0),
      item("pub-fids", 660, 35, 0, { elevationY: 115 }),
      item("pub-triage", 320, 520, 0),
      item("pub-airport-bench", 1000, 520, 0),
      item("pub-mall-kiosk", 220, 710, 0),
      item("pub-mall-kiosk", 1100, 710, 0),
    ],
    [], "#CFD6DF", "#E9EEF5",
  );
  const f1Stair = stairAt(530, 0, 260, 420, "S");
  const f2 = room(
    "office", "2F 刑侦办案中心与标准化审讯室", 0, 420, 1320, 820,
    [door("N", 570, 180)],
    [win("S", 100, 1120)],
    [
      item("pub-ceiling-grid", 340, 410, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 980, 410, 90, { mountCeiling: true }),
      item("fs-exec-table", 340, 360, 0),
      item("life-police-console", 980, 220, 0),
      item("pub-school-desk", 980, 540, 0),
      item("pub-bookstore", 60, 410, 90),
      item("pub-fids", 1270, 410, 270, { elevationY: 105 }),
    ],
    [], "#C8D0DA", "#E6ECF3",
  );
  const f2Stair = stairAt(530, 0, 260, 420, "S");
  return {
    ...base,
    id: "set_police",
    sourceId: "everyday-police-v2",
    name: "湾区 110 智慧联防公安局 (2层)",
    badge: "2F 公安局指挥部",
    subtitle: "1F 双组 110 警情指挥台 + 接警办证大厅 · 2F 刑侦研判会议室与审讯办案区",
    areaSqm: 440,
    floors: [[f1, f1Stair], [f2, f2Stair]],
  };
}

// 14. 大湾区高等法院 (2层：1F 庄严大审判庭；2F 合议庭与律师阅卷厅)
export function createCourthouseShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const f1 = room(
    "living", "1F 大湾区高等法院第一审判庭", 0, 420, 1320, 840,
    [door("S", 570, 180), door("N", 570, 180)],
    [win("W", 120, 600), win("E", 120, 600)],
    [
      item("fs-peace-chandelier", 660, 420, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 300, 420, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 1020, 420, 90, { mountCeiling: true }),
      item("life-judge-bench", 660, 185, 0),
      item("pub-school-desk", 340, 420, 0),
      item("pub-school-desk", 980, 420, 0),
      item("pub-airport-bench", 340, 640, 0),
      item("pub-airport-bench", 980, 640, 0),
    ],
    [], "#B89D7E", "#EAE2D4",
  );
  const f1Stair = stairAt(530, 0, 260, 420, "S");
  const f2 = room(
    "study", "2F 合议庭与律师阅卷图书馆", 0, 420, 1320, 840,
    [door("N", 570, 180)],
    [win("S", 100, 1120)],
    [
      item("pub-ceiling-grid", 340, 420, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 980, 420, 90, { mountCeiling: true }),
      item("fs-exec-table", 360, 420, 0),
      item("pub-bookstore", 60, 420, 90),
      item("pub-bookstore", 1260, 420, 270),
      item("pub-school-desk", 980, 320, 0),
      item("pub-school-desk", 980, 560, 0),
    ],
    [], "#C5B49A", "#EFEAE0",
  );
  const f2Stair = stairAt(530, 0, 260, 420, "S");
  return {
    ...base,
    id: "set_courtroom",
    sourceId: "everyday-court-v2",
    name: "大湾区高等法院 (2层审判大楼)",
    badge: "2F 高等法院",
    subtitle: "1F 高台法官席与国徽壁墙 + 控辩席 + 旁听席 · 2F 合议庭与法典阅卷室",
    areaSqm: 450,
    floors: [[f1, f1Stair], [f2, f2Stair]],
  };
}

// 15. 私人银行与政务大厅 (2层：1F 防弹玻璃柜台+叫号等候；2F 私行 VIP 理财室)
export function createBankHallShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const f1 = room(
    "living", "1F 私人银行与政务办事大厅", 0, 420, 1320, 820,
    [door("S", 570, 180), door("N", 570, 180)],
    [win("S", 80, 420), win("S", 820, 420)],
    [
      item("fs-peace-chandelier", 660, 410, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 320, 410, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 1000, 410, 90, { mountCeiling: true }),
      item("life-bank-counter", 320, 170, 0),
      item("life-bank-counter", 1000, 170, 0),
      item("pub-fids", 660, 35, 0, { elevationY: 115 }),
      item("pub-airport-bench", 340, 480, 0),
      item("pub-airport-bench", 980, 480, 0),
      item("pub-mall-kiosk", 220, 700, 0),
      item("pub-mall-kiosk", 1100, 700, 0),
    ],
    [], "#DDD8CE", "#F2EFE9",
  );
  const f1Stair = stairAt(530, 0, 260, 420, "S");
  const f2 = room(
    "office", "2F 私人银行 VIP 财富中心", 0, 420, 1320, 820,
    [door("N", 570, 180)],
    [win("S", 100, 1120)],
    [
      item("fs-peace-chandelier", 660, 410, 0, { mountCeiling: true }),
      item("fs-exec-table", 360, 420, 0),
      item("res-sofa", 980, 360, 0),
      item("res-stone-table", 980, 475, 0),
      item("pub-vitrine", 980, 680, 0),
      item("pub-bookstore", 60, 410, 90),
    ],
    [], "#383430", "#EAE3D8",
  );
  const f2Stair = stairAt(530, 0, 260, 420, "S");
  return {
    ...base,
    id: "set_bank",
    sourceId: "everyday-bank-v1",
    name: "湾区私人银行与政务大厅 (2层)",
    badge: "2F 私人银行",
    subtitle: "1F 双组防弹玻璃大理石柜台 + 叫号大屏 + 自助终端 · 2F 私行 VIP 理财中心",
    areaSqm: 440,
    floors: [[f1, f1Stair], [f2, f2Stair]],
  };
}

// 16. 城市现代图书馆与非遗馆 (2层：1F 藏书大厅；2F 自习室与非遗展柜)
export function createCityLibraryShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const f1 = room(
    "living", "1F 城市图书馆挑空藏书大厅", 0, 420, 1320, 820,
    [door("S", 570, 180), door("N", 570, 180)],
    [win("S", 80, 420), win("S", 820, 420), win("W", 120, 580), win("E", 120, 580)],
    [
      item("pub-ceiling-grid", 340, 410, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 980, 410, 90, { mountCeiling: true }),
      item("pub-bookstore", 260, 50, 0),
      item("pub-bookstore", 1060, 50, 0),
      item("pub-bookstore", 60, 410, 90),
      item("pub-bookstore", 1260, 410, 270),
      item("pub-school-desk", 360, 340, 0),
      item("pub-school-desk", 960, 340, 0),
      item("pub-school-desk", 360, 580, 0),
      item("pub-cashier", 960, 620, 180),
    ],
    [], "#CBB99F", "#EFEAE0",
  );
  const f1Stair = stairAt(530, 0, 260, 420, "S");
  const f2 = room(
    "study", "2F 静谧自习室与岭南非遗展厅", 0, 420, 1320, 820,
    [door("N", 570, 180)],
    [win("S", 100, 1120)],
    [
      item("pub-ceiling-grid", 340, 410, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 980, 410, 90, { mountCeiling: true }),
      item("pub-vitrine", 340, 260, 0),
      item("pub-vitrine", 340, 560, 0),
      item("pub-school-desk", 960, 280, 0),
      item("pub-school-desk", 960, 540, 0),
      item("pub-bookstore", 1260, 410, 270),
    ],
    [], "#C5B49A", "#EFEAE0",
  );
  const f2Stair = stairAt(530, 0, 260, 420, "S");
  return {
    ...base,
    id: "set_library",
    sourceId: "everyday-library-v2",
    name: "城市现代图书馆与岭南非遗馆 (2层)",
    badge: "2F 图书馆非遗馆",
    subtitle: "1F 通顶发光书墙与阅览矩阵 · 2F 静谧自习区与岭南非遗玻璃展厅",
    areaSqm: 440,
    floors: [[f1, f1Stair], [f2, f2Stair]],
  };
}

// 17. 119 消防特勤站 (2层：1F 装备库+调度台；2F 备勤体能训练区)
export function createFireStationShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const f1 = room(
    "living", "1F 119 消防特勤装备库与调度厅", 0, 420, 1320, 820,
    [door("S", 570, 180), door("N", 570, 180)],
    [],
    [
      item("pub-ceiling-grid", 340, 410, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 980, 410, 90, { mountCeiling: true }),
      item("life-fire-locker", 240, 60, 0),
      item("life-fire-locker", 1080, 60, 0),
      item("life-fire-locker", 60, 420, 90),
      item("life-police-console", 980, 420, 270),
      item("life-car-wash", 360, 480, 0),
      item("pub-fids", 660, 35, 0, { elevationY: 115 }),
    ],
    [], "#42464D", "#E8EAEE",
  );
  const f1Stair = stairAt(530, 0, 260, 420, "S");
  const f2 = room(
    "hallway", "2F 消防员体能训练与备勤区", 0, 420, 1320, 820,
    [door("N", 570, 180)],
    [win("S", 100, 1120)],
    [
      item("pub-ceiling-grid", 340, 410, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 980, 410, 90, { mountCeiling: true }),
      item("life-treadmill-row", 320, 320, 0),
      item("life-squat-rack", 320, 620, 0),
      item("life-pingpong", 980, 340, 0),
      item("res-sofa", 980, 660, 180),
    ],
    [], "#D0D4DA", "#EEF0F4",
  );
  const f2Stair = stairAt(530, 0, 260, 420, "S");
  return {
    ...base,
    id: "set_fire",
    sourceId: "everyday-fire-v1",
    name: "119 湾区消防特勤站 (2层)",
    badge: "2F 消防特勤站",
    subtitle: "1F 三联消防战斗服装备柜 + 接警调度台 + 战车洗消工位 · 2F 体能训练备勤区",
    areaSqm: 440,
    floors: [[f1, f1Stair], [f2, f2Stair]],
  };
}

// 18. 深港 / 珠澳口岸通关大厅 (set_border)
export function createBorderPortShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const hall = room(
    "living", "深港 / 珠澳口岸 e-道自助通关大厅", 0, 0, 1440, 860,
    [door("S", 620, 200)],
    [win("S", 80, 480), win("S", 880, 480), win("N", 120, 1200)],
    [
      item("pub-ceiling-grid", 360, 430, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 720, 430, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 1080, 430, 90, { mountCeiling: true }),
      item("pub-transit-gates", 340, 220, 0),
      item("pub-transit-gates", 1100, 220, 0),
      item("pub-security", 340, 530, 0),
      item("pub-security", 1100, 530, 0),
      item("pub-fids", 720, 35, 0, { elevationY: 115 }),
      item("pub-dutyfree", 65, 430, 90),
      item("pub-dutyfree", 1375, 430, 270),
      item("pub-luggage", 720, 460, 0),
    ],
    [], "#D0D7E0", "#ECF1F6",
  );
  return {
    ...base,
    id: "set_border",
    sourceId: "everyday-border-v1",
    name: "深港 / 珠澳口岸联检通关大厅",
    badge: "跨境口岸通关",
    subtitle: "双组 e-道自助通关闸机 · 海关 X 光安检线 · 跨境免税酒水廊 · 通关指引大屏",
    areaSqm: 248,
    floors: [[hall]],
  };
}

// 19–23. 五大精装风格样板间 (北欧极简 / 意式轻奢 / 复古工业Loft / 日式侘寂 / 雅致新中式)
type DesignStyleKey = "nordic" | "luxury" | "industrial" | "japanese" | "chinese";
const STYLE_CONFIG: Record<DesignStyleKey, {
  id: "set_style_nordic" | "set_style_luxury" | "set_style_industrial" | "set_style_japanese" | "set_style_chinese";
  name: string;
  badge: string;
  subtitle: string;
  floor: string;
  wall: string;
  bedFloor: string;
  accentProp: string;
}> = {
  nordic: {
    id: "set_style_nordic",
    name: "北欧极简风精装样板间 (两室一厅)",
    badge: "北欧极简",
    subtitle: "原木白墙 · 柔和织物沙发 · 通顶书墙 · 独立主卧与观景餐厨",
    floor: "#D8CBB8",
    wall: "#F4F2ED",
    bedFloor: "#CFC1AC",
    accentProp: "pub-bookstore",
  },
  luxury: {
    id: "set_style_luxury",
    name: "意式轻奢风精装样板间 (两室一厅)",
    badge: "意式轻奢",
    subtitle: "大理石与香槟金 · 水晶吊灯 · 私人藏酒展柜 · 影院客厅与行政主卧",
    floor: "#3A3734",
    wall: "#EAE4DA",
    bedFloor: "#4A453F",
    accentProp: "pub-vitrine",
  },
  industrial: {
    id: "set_style_industrial",
    name: "复古工业 Loft 精装样板间",
    badge: "工业 Loft",
    subtitle: "水泥灰地坪 · 铁艺书墙与电竞书房 · 复古吧台与开放客厅",
    floor: "#5A5D62",
    wall: "#8C6D5A",
    bedFloor: "#4E5156",
    accentProp: "life-esports-pod",
  },
  japanese: {
    id: "set_style_japanese",
    name: "日式原木侘寂精装样板间",
    badge: "日式侘寂",
    subtitle: "浅橡木地板 · 岭南禅意茶席 · 静谧书架与极简原木卧室",
    floor: "#D2BC9E",
    wall: "#EFE8DC",
    bedFloor: "#C9B08E",
    accentProp: "life-tea-table",
  },
  chinese: {
    id: "set_style_chinese",
    name: "雅致新中式大宅样板间",
    badge: "雅致新中式",
    subtitle: "胡桃木与红木茶桌 · 岭南书墙 · 水晶主灯与东方美学主卧",
    floor: "#9E7D5C",
    wall: "#EDE5D6",
    bedFloor: "#8E6E4E",
    accentProp: "life-tea-table",
  },
};

export function createStyledApartmentShowcase(base: ZhuyahomeShowcase, style: DesignStyleKey): ZhuyahomeShowcase {
  const cfg = STYLE_CONFIG[style];
  const living = room(
    "living", `${cfg.badge} · 客餐厅主厅`, 0, 0, 920, 740,
    [door("S", 380, 160), door("E", 290, 150)],
    [win("S", 80, 260), win("S", 580, 260), win("W", 120, 500)],
    [
      item(style === "luxury" || style === "chinese" ? "fs-peace-chandelier" : "pub-ceiling-grid", 460, 370, 0, { mountCeiling: true }),
      item("fs-cinema-wall", 460, 50, 0),
      item("res-rug", 460, 340, 0),
      item("res-sofa", 460, 440, 180),
      item("res-stone-table", 460, 320, 0),
      item("res-dining", 190, 220, 90),
      item(cfg.accentProp, 190, 560, 0),
      item("res-plant", 820, 95, 0),
      item("res-plant", 820, 645, 0),
    ],
    [], cfg.floor, cfg.wall,
  );
  const bedroom = room(
    "bedroom", `${cfg.badge} · 静谧主卧套房`, 920, 0, 520, 740,
    [door("W", 290, 150)],
    [win("E", 120, 500), win("S", 80, 360)],
    [
      item("pub-ceiling-grid", 260, 370, 90, { mountCeiling: true }),
      item("res-bed", 320, 220, 270),
      item("res-desk", 320, 560, 0),
      item("res-seat", 320, 625, 180),
      item("pub-bookstore", 280, 45, 0),
      item("res-plant", 440, 650, 0),
    ],
    [], cfg.bedFloor, cfg.wall,
  );
  return {
    ...base,
    id: cfg.id,
    sourceId: `everyday-${cfg.id}-v1`,
    name: cfg.name,
    badge: cfg.badge,
    subtitle: cfg.subtitle,
    areaSqm: 178,
    floors: [[living, bedroom]],
  };
}
