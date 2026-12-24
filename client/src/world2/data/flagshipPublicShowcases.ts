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

const stairAt = (x: number, y: number, w = 260, d = 440, exitWall: Door["wall"] = "S") => {
  const wallSpan = exitWall === "N" || exitWall === "S" ? w : d;
  return room("stair", "扶梯与楼梯间", x, y, w, d, [door(exitWall, Math.max(20, Math.round((wallSpan - 140) / 2)), 140, "open")], [], [
    item("staircase-u-shaped", Math.round(w / 2), Math.round(d / 2)),
  ], [], "#CFCBC3", "#E4E0D8");
};

/** Register all 26 bespoke Blender Draco GLB public/commercial venue props. */
export function flagshipPublicVenueCatalog(base: Catalog): Catalog {
  const specs: [string, string, string, string, number, number, number, string?][] = [
    ["pub-vitrine", "tvunit-walnut", "高奢玻璃珠宝皮具展柜", "pub_luxury_vitrine", 1.6, 0.85, 1.15, "decor"],
    ["pub-fashion-rack", "decor-plant", "精品买手店双层成衣架", "pub_fashion_rack", 2.2, 0.72, 1.78, "decor"],
    ["pub-cosmetics", "counter-bar-wood", "高奢美妆香水发光中岛", "pub_cosmetics_island", 2.6, 1.35, 1.45, "counter"],
    ["pub-cashier", "counter-bar-wood", "大理石双屏收银台", "pub_cashier_counter", 2.4, 0.88, 1.24, "counter"],
    ["pub-bookstore", "tvunit-walnut", "通顶实木发光书墙", "pub_bookstore_wall", 3.2, 0.48, 2.55, "decor"],
    ["pub-mall-kiosk", "decor-plant", "交互式数字导视灯箱", "pub_mall_kiosk_sign", 0.95, 0.45, 2.35, "decor"],
    ["pub-checkin", "counter-bar-wood", "双工位值机登机岛台", "pub_checkin_island", 4.2, 1.55, 2.35, "counter"],
    ["pub-security", "counter-bar-wood", "安检门与X光机通道", "pub_security_lane", 3.2, 1.65, 2.25, "decor"],
    ["pub-transit-gates", "counter-bar-wood", "四通道自动检票闸机", "pub_transit_gates", 3.6, 1.45, 1.18, "decor"],
    ["pub-fids", "tvunit-walnut", "宽幅航班车次LED大屏", "pub_fids_board", 3.8, 0.28, 1.55, "decor"],
    ["pub-airport-bench", "sofa-modular-green", "四连排不锈钢候机候车椅", "pub_airport_bench", 2.8, 0.72, 0.86, "sofa"],
    ["pub-dutyfree", "tvunit-walnut", "国际免税名酒香化背柜", "pub_dutyfree_shelf", 2.8, 0.65, 2.35, "decor"],
    ["pub-luggage", "decor-plant", "航站楼镀铬行李推车", "pub_luggage_trolley", 1.15, 0.65, 1.12, "decor"],
    ["pub-hospital-bed", "bed-king-walnut", "电动ICU医疗病床与监护仪", "pub_hospital_bed", 2.25, 1.25, 1.88, "bed"],
    ["pub-ct-scanner", "decor-plant", "医疗CT影像扫描仪", "pub_ct_scanner", 2.6, 2.15, 2.15, "decor"],
    ["pub-triage", "counter-bar-wood", "医院分诊挂号护士站", "pub_triage_desk", 3.6, 1.15, 1.28, "counter"],
    ["pub-pharmacy", "tvunit-walnut", "医院发光发药柜墙", "pub_pharmacy_wall", 3.0, 0.55, 2.45, "decor"],
    ["pub-lecture-podium", "tvunit-walnut", "阶梯讲堂大黑板智慧屏与讲台", "pub_lecture_podium", 4.4, 1.15, 2.40, "decor"],
    ["pub-school-desk", "dining-oak-rect", "三座实木教室课桌椅排", "pub_school_desk_row", 2.4, 1.15, 0.82, "table"],
    ["pub-lab-bench", "dining-oak-rect", "科学创客实验室中岛台", "pub_lab_bench", 2.8, 1.25, 1.68, "table"],
    ["pub-cinema-seats", "sofa-modular-green", "四连排IMAX红绒影院座椅", "pub_cinema_seats", 3.2, 0.98, 1.08, "sofa"],
    ["pub-popcorn", "counter-bar-wood", "影城爆米花饮品卖品吧", "pub_popcorn_counter", 3.6, 1.05, 1.65, "counter"],
    ["pub-baccarat", "dining-oak-rect", "澳门鎏金VIP百家乐赌桌", "pub_baccarat_table", 2.8, 1.55, 0.94, "table"],
    ["pub-roulette", "dining-oak-rect", "欧式实木铜轮盘赌桌", "pub_roulette_table", 2.7, 1.45, 1.04, "table"],
    ["pub-slot-bank", "tvunit-walnut", "三联霓虹老虎机与红绒高凳", "pub_slot_bank", 2.8, 1.05, 2.15, "decor"],
    ["pub-ceiling-grid", "lamp-pendant-modern", "建筑嵌入式LED光栅吊顶", "pub_ceiling_light_grid", 4.2, 2.4, 0.14, "ceiling_light"],
    ["pub-mall-escalator", "decor-plant", "双联不锈钢玻璃自动扶梯", "pub_mall_escalator", 2.6, 6.2, 3.1, "decor"],
    ["pub-mall-elevator", "decor-plant", "全景玻璃鎏金观光直梯", "pub_mall_elevator", 3.2, 2.6, 3.1, "decor"],
  ];
  const fallback = Object.values(base)[0]!;
  const flip180 = new Set(["pub-cinema-seats", "pub-school-desk"]);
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

/**
 * 1. 万象城 / K11 旗舰购物中心 (3 层 · 42m × 26m = 3,276㎡ 超级商综 · 双联玻璃自动扶梯 + 双全景观光直梯)
 */
export function createFlagshipMallShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  // 1F (x: 0..4200, y: 0..2600 -> 42m x 26m = 1,092㎡ per floor)
  const f1Atrium = room(
    "living",
    "1F 万象城超级挑空中庭",
    1000, 800, 2200, 1800,
    [
      door("S", 950, 300),
      door("N", 950, 300),
      door("W", 320, 200),
      door("W", 1220, 200),
      door("E", 320, 200),
      door("E", 1220, 200),
    ],
    [win("S", 120, 740), win("S", 1340, 740)],
    [
      // Grand chandeliers & 6 recessed architectural LED ceiling light grids
      item("fs-peace-chandelier", 1100, 920, 0, { mountCeiling: true }),
      item("fs-peace-chandelier", 1100, 1420, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 460, 560, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 1740, 560, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 460, 1260, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 1740, 1260, 90, { mountCeiling: true }),
      // Twin dramatic 3D Stainless & Glass Shopping Mall Escalators (Up + Down) flanking the Grand Atrium!
      item("pub-mall-escalator", 520, 620, 0),
      item("pub-mall-escalator", 1680, 620, 0),
      // Central luxury pop-up showcase pavilion (4 transparent glass vitrines + marble lounge)
      item("res-rug", 1100, 960, 0),
      item("pub-vitrine", 920, 820, 0),
      item("pub-vitrine", 1280, 820, 0),
      item("pub-vitrine", 920, 1100, 180),
      item("pub-vitrine", 1280, 1100, 180),
      item("res-stone-table", 1100, 960, 0),
      item("res-vase", 1100, 960, 0, { elevationY: 49 }),
      item("pub-airport-bench", 1100, 520, 0),
      item("pub-airport-bench", 1100, 1380, 180),
      // Dual standing digital directory totems & greenery flanking main entrance
      item("pub-mall-kiosk", 540, 1520, 0),
      item("pub-mall-kiosk", 1660, 1520, 0),
      item("res-plant", 220, 150, 0),
      item("res-plant", 1980, 150, 0),
      item("res-plant", 220, 1620, 0),
      item("res-plant", 1980, 1620, 0),
    ],
    [], "#ECE7DE", "#F4F1EA",
  );
  const f1NorthWing = room(
    "hallway",
    "1F 全景观光直梯大厅",
    1000, 0, 2200, 800,
    [door("S", 950, 300), door("W", 300, 200), door("E", 300, 200)],
    [win("N", 840, 520)],
    [
      item("pub-ceiling-grid", 600, 400, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 1600, 400, 0, { mountCeiling: true }),
      // Twin Luxury Panoramic Glass & Champagne-Brass Sightseeing Elevators!
      item("pub-mall-elevator", 560, 185, 0),
      item("pub-mall-elevator", 1640, 185, 0),
      item("pub-mall-kiosk", 1100, 260, 0),
      item("pub-airport-bench", 560, 540, 0),
      item("pub-airport-bench", 1640, 540, 0),
      item("res-plant", 160, 140, 0),
      item("res-plant", 2040, 140, 0),
    ],
    [], "#E6E1D8", "#F2EFE8",
  );
  const f1LuxuryBag = room(
    "shop_lux",
    "1F 爱马仕 / LV 高奢皮具旗舰店",
    0, 800, 1000, 900,
    [door("E", 320, 200)],
    [win("W", 140, 620)],
    [
      item("pub-ceiling-grid", 500, 450, 0, { mountCeiling: true }),
      item("pub-fashion-rack", 260, 140, 0),
      item("pub-fashion-rack", 640, 140, 0),
      item("pub-vitrine", 260, 450, 0),
      item("pub-vitrine", 580, 450, 0),
      item("pub-cashier", 420, 760, 180),
      item("res-sofa", 140, 680, 90),
      item("res-plant", 100, 120, 0),
    ],
    [], "#DFD8CC", "#F3EFE8",
  );
  const f1Starbucks = room(
    "shop_cafe",
    "1F 星巴克臻选烘焙工坊",
    0, 1700, 1000, 900,
    [door("E", 320, 200)],
    [win("W", 140, 620), win("S", 140, 720)],
    [
      item("pub-ceiling-grid", 500, 450, 0, { mountCeiling: true }),
      item("fs-sbux-bar", 420, 150, 0),
      ...[260, 360, 460, 560].map((x) => item("seat-bar-stool", x, 285, 180)),
      item("fs-roaster", 170, 560, 0),
      item("dining-marble-round", 460, 580, 0),
      item("res-seat", 360, 580, 90),
      item("res-seat", 560, 580, 270),
      item("dining-marble-round", 740, 680, 0),
      item("res-seat", 640, 680, 90),
    ],
    [], "#E2D9CB", "#EFE8DC",
  );
  const f1Jewelry = room(
    "shop_watch",
    "1F 卡地亚 / 劳力士名表珠宝馆",
    3200, 800, 1000, 900,
    [door("W", 320, 200)],
    [win("E", 140, 620)],
    [
      item("pub-ceiling-grid", 500, 450, 0, { mountCeiling: true }),
      item("pub-vitrine", 420, 180, 0),
      item("pub-vitrine", 720, 180, 0),
      item("pub-vitrine", 420, 480, 0),
      item("pub-vitrine", 720, 480, 0),
      item("pub-cashier", 560, 760, 180),
      item("pub-dutyfree", 920, 460, 270),
      item("res-ottoman", 300, 720, 0),
    ],
    [], "#D8D4CC", "#EFECE5",
  );
  const f1Beauty = room(
    "shop_beauty",
    "1F 香奈儿 / 迪奥国际美妆馆",
    3200, 1700, 1000, 900,
    [door("W", 320, 200)],
    [win("E", 140, 620), win("S", 140, 720)],
    [
      item("pub-ceiling-grid", 500, 450, 0, { mountCeiling: true }),
      item("pub-cosmetics", 440, 340, 0),
      item("pub-cosmetics", 440, 620, 0),
      item("pub-dutyfree", 520, 90, 0),
      item("pub-dutyfree", 520, 820, 180),
      item("pub-cashier", 840, 450, 270),
      item("res-plant", 880, 120, 0),
    ],
    [], "#ECE3DC", "#F7F2EE",
  );
  const f1NorthWestShop = room(
    "shop_tech",
    "1F 旗舰科技体验中心",
    0, 0, 1000, 800,
    [door("E", 300, 200)],
    [win("N", 140, 720), win("W", 140, 520)],
    [
      item("pub-ceiling-grid", 500, 400, 0, { mountCeiling: true }),
      item("pub-vitrine", 300, 240, 0),
      item("pub-vitrine", 620, 240, 0),
      item("pub-vitrine", 300, 540, 0),
      item("pub-cashier", 580, 650, 180),
      item("pub-mall-kiosk", 140, 400, 90),
    ],
    [], "#E6E9EE", "#F4F6F9",
  );
  const f1NorthEastShop = room(
    "shop_vip",
    "1F 黑金 VIP 礼宾中心",
    3200, 0, 1000, 800,
    [door("W", 300, 200)],
    [win("N", 140, 720), win("E", 140, 520)],
    [
      item("fs-peace-chandelier", 500, 400, 0, { mountCeiling: true }),
      item("life-hotel-desk", 540, 180, 0),
      item("res-sofa", 420, 540, 180),
      item("res-stone-table", 420, 420, 0),
      item("res-plant", 880, 680, 0),
    ],
    [], "#E0DACF", "#F1EDE5",
  );

  // 2F (x: 0..4200, y: 0..2600 -> Grand Fashion Gallery + Bookstore + Dining + Fresh Market Zone)
  const f2Gallery = room(
    "hallway",
    "2F 时尚连廊与挑空观景回廊",
    1000, 800, 2200, 1800,
    [door("N", 950, 300), door("W", 320, 200), door("W", 1220, 200), door("E", 320, 200), door("E", 1220, 200)],
    [win("S", 140, 1920)],
    [
      item("pub-ceiling-grid", 560, 620, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 1640, 620, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 560, 1280, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 1640, 1280, 90, { mountCeiling: true }),
      // Twin 3D Escalators continuing up to 3F!
      item("pub-mall-escalator", 520, 620, 0),
      item("pub-mall-escalator", 1680, 620, 0),
      item("pub-vitrine", 920, 840, 0),
      item("pub-vitrine", 1280, 840, 0),
      item("pub-cosmetics", 1100, 1340, 0),
      item("pub-mall-kiosk", 1100, 520, 0),
      item("pub-airport-bench", 620, 1540, 0),
      item("pub-airport-bench", 1580, 1540, 0),
      item("res-plant", 220, 150, 0),
      item("res-plant", 1980, 1620, 0),
    ],
    [], "#EAE5DC", "#F4F1EA",
  );
  const f2NorthWing = room(
    "hallway",
    "2F 全景观光直梯厅",
    1000, 0, 2200, 800,
    [door("S", 950, 300)],
    [win("N", 840, 520)],
    [
      item("pub-ceiling-grid", 600, 400, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 1600, 400, 0, { mountCeiling: true }),
      item("pub-mall-elevator", 560, 185, 0),
      item("pub-mall-elevator", 1640, 185, 0),
      item("pub-mall-kiosk", 1100, 260, 0),
      item("pub-airport-bench", 560, 540, 0),
      item("pub-airport-bench", 1640, 540, 0),
    ],
    [], "#E6E1D8", "#F2EFE8",
  );
  const f2Fashion = room(
    "shop_fashion",
    "2F 国际设计师买手集合店",
    0, 800, 1000, 900,
    [door("E", 320, 200)],
    [win("W", 140, 620)],
    [
      item("pub-ceiling-grid", 500, 450, 0, { mountCeiling: true }),
      item("pub-fashion-rack", 260, 140, 0),
      item("pub-fashion-rack", 620, 140, 0),
      item("pub-fashion-rack", 260, 450, 0),
      item("pub-fashion-rack", 620, 450, 0),
      item("pub-cashier", 420, 760, 180),
      item("pub-vitrine", 160, 740, 0),
    ],
    [], "#E0D7C9", "#F3EFE8",
  );
  const f2Bookstore = room(
    "study",
    "2F 方所旗舰书店与文创馆",
    0, 1700, 1000, 900,
    [door("E", 320, 200)],
    [win("W", 140, 620), win("S", 140, 720)],
    [
      item("pub-ceiling-grid", 500, 450, 0, { mountCeiling: true }),
      item("pub-bookstore", 440, 80, 0),
      item("pub-bookstore", 440, 820, 180),
      item("pub-bookstore", 80, 450, 90),
      item("res-dining", 460, 450, 0),
      item("res-seat", 380, 350, 180),
      item("res-seat", 540, 350, 180),
      item("res-seat", 380, 550, 0),
      item("res-seat", 540, 550, 0),
    ],
    [], "#DDD2C1", "#EFE8DC",
  );
  const f2Dining = room(
    "dining",
    "2F 黑珍珠粤菜海鲜酒楼",
    3200, 800, 1000, 900,
    [door("W", 320, 200)],
    [win("E", 140, 620)],
    [
      item("fs-peace-chandelier", 500, 450, 0, { mountCeiling: true }),
      item("life-tea-table", 420, 220, 0),
      item("life-tea-table", 760, 220, 0),
      item("life-tea-table", 420, 640, 0),
      item("life-dimsum-cart", 760, 620, 0),
      item("pub-cashier", 860, 760, 180),
    ],
    [], "#E2D9CB", "#EFE8DC",
  );
  const f2Salon = room(
    "shop_salon",
    "2F 精品进口生鲜超市专区",
    3200, 1700, 1000, 900,
    [door("W", 320, 200)],
    [win("E", 140, 620), win("S", 140, 720)],
    [
      item("pub-ceiling-grid", 500, 450, 0, { mountCeiling: true }),
      item("life-produce-island", 440, 260, 0),
      item("life-grocery-gondola", 440, 620, 0),
      item("life-drink-fridge", 920, 300, 270),
      item("life-drink-fridge", 920, 640, 270),
      item("pub-cashier", 660, 790, 180),
    ],
    [], "#E4E8EE", "#F3F6FA",
  );

  // 3F (x: 0..4200, y: 0..2600 -> IMAX Cinema + Sky Whisky Bar + Open Sky Garden Terrace + Elevator Lobby)
  const f3Concourse = room(
    "hallway",
    "3F 娱乐顶层与 IMAX 影城大堂",
    1000, 800, 2200, 900,
    [door("N", 950, 300), door("S", 950, 300), door("W", 320, 200), door("E", 320, 200)],
    [],
    [
      item("pub-ceiling-grid", 560, 450, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 1640, 450, 0, { mountCeiling: true }),
      item("pub-popcorn", 660, 200, 0),
      item("pub-popcorn", 1540, 200, 0),
      item("pub-mall-kiosk", 1100, 450, 0),
      item("pub-airport-bench", 660, 640, 0),
      item("pub-airport-bench", 1540, 640, 0),
      item("pub-fids", 1100, 50, 0, { elevationY: 95 }),
    ],
    [], "#2E323C", "#424754",
  );
  const f3NorthWing = room(
    "hallway",
    "3F 顶层全景直梯厅",
    1000, 0, 2200, 800,
    [door("S", 950, 300)],
    [win("N", 840, 520)],
    [
      item("pub-ceiling-grid", 600, 400, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 1600, 400, 0, { mountCeiling: true }),
      item("pub-mall-elevator", 560, 185, 0),
      item("pub-mall-elevator", 1640, 185, 0),
      item("pub-mall-kiosk", 1100, 260, 0),
    ],
    [], "#323742", "#464C5A",
  );
  const f3Cinema = room(
    "media",
    "3F IMAX 激光巨幕影厅",
    0, 800, 1000, 1800,
    [door("E", 320, 200)],
    [],
    [
      item("pub-ceiling-grid", 500, 550, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 500, 1250, 90, { mountCeiling: true }),
      item("fs-cinema-wall", 500, 90, 0),
      item("pub-cinema-seats", 500, 460, 0),
      item("pub-cinema-seats", 500, 740, 0),
      item("pub-cinema-seats", 500, 1020, 0),
      item("pub-cinema-seats", 500, 1300, 0),
      item("pub-cinema-seats", 500, 1580, 0),
    ],
    [], "#22242C", "#2A2C34",
  );
  const f3SkyBar = room(
    "bar",
    "3F 顶层威士忌爵士天台吧",
    3200, 800, 1000, 1800,
    [door("W", 320, 200)],
    [win("E", 180, 1440), win("S", 140, 720)],
    [
      item("fs-peace-chandelier", 500, 550, 0, { mountCeiling: true }),
      item("fs-peace-chandelier", 500, 1250, 0, { mountCeiling: true }),
      item("fs-grand-bar", 600, 620, 90),
      item("fs-jazz-stage", 500, 1480, 180),
      ...[460, 560, 660, 760].map((z) => item("seat-bar-stool", 420, z, 90)),
      item("pub-dutyfree", 920, 320, 270),
      item("res-sofa", 500, 220, 0),
    ],
    [], "#382C26", "#4A3C34",
  );
  const f3Terrace: ZhuyahomeRoom = {
    ...room(
      "terrace",
      "3F 空中花园观景露台",
      1000, 1700, 2200, 900,
      [door("N", 950, 300)],
      [],
      [
        item("res-rug", 580, 480, 0),
        item("res-sofa", 580, 340, 0),
        item("res-stone-table", 580, 490, 0),
        item("dining-marble-round", 1560, 460, 0),
        item("res-seat", 1460, 460, 90),
        item("res-seat", 1660, 460, 270),
        item("res-plant", 160, 760, 0),
        item("res-plant", 2040, 760, 0),
        item("res-plant", 1100, 760, 0),
      ],
      ["S", "E", "W"], "#8E928A", "#C4C6BE",
    ),
    exteriorStyle: "open",
  };

  // B2 (Sub-basement 2: Shenzhen Metro Line 1/5 Bao'an Center Station Exit F Direct Link + Ole'/Hema Flagship Supermarket + Smart EV Parking!)
  const b2MetroHall = room(
    "hallway",
    "B2 宝安中心地铁F口直连厅",
    1000, 800, 2200, 1800,
    [door("N", 950, 300), door("W", 320, 200), door("W", 1220, 200), door("E", 320, 200), door("E", 1220, 200)],
    [],
    [
      item("pub-ceiling-grid", 560, 620, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 1640, 620, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 560, 1280, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 1640, 1280, 90, { mountCeiling: true }),
      item("pub-mall-escalator", 520, 620, 0),
      item("pub-mall-escalator", 1680, 620, 0),
      // Direct Shenzhen Metro Line 1 & Line 5 fare gates + FIDS live train arrival board!
      item("pub-transit-gates", 1100, 1460, 0),
      item("pub-fids", 1100, 1740, 180, { elevationY: 90 }),
      item("pub-mall-kiosk", 840, 1140, 0),
      item("pub-mall-kiosk", 1360, 1140, 0),
      item("pub-airport-bench", 1100, 900, 0),
    ],
    [], "#DCE1E7", "#ECEFF3",
  );
  const b2NorthLift = room(
    "hallway",
    "B2 观光直梯厅",
    1000, 0, 2200, 800,
    [door("S", 950, 300)],
    [],
    [
      item("pub-ceiling-grid", 600, 400, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 1600, 400, 0, { mountCeiling: true }),
      item("pub-mall-elevator", 560, 185, 0),
      item("pub-mall-elevator", 1640, 185, 0),
      item("pub-mall-kiosk", 1100, 260, 0),
    ],
    [], "#D8DDE3", "#EAECEF",
  );
  const b2SupermarketWest = room(
    "shop_lux",
    "B2 壹方城精品生鲜大超市",
    0, 800, 1000, 1800,
    [door("E", 320, 200), door("E", 1220, 200)],
    [],
    [
      item("pub-ceiling-grid", 500, 520, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 500, 1280, 90, { mountCeiling: true }),
      item("life-seafood-tank", 420, 120, 0),
      item("life-produce-island", 360, 480, 0),
      item("life-produce-island", 360, 860, 0),
      item("life-grocery-gondola", 360, 1240, 0),
      item("life-drink-fridge", 70, 560, 90),
      item("life-drink-fridge", 70, 1180, 90),
      item("life-shopping-cart", 680, 1520, 90),
      item("pub-cashier", 380, 1660, 180),
    ],
    [], "#DFE4EA", "#F2F5F8",
  );
  const b2ParkingEast = room(
    "shop_watch",
    "B2 地下液冷超充车库与精洗",
    3200, 800, 1000, 1800,
    [door("W", 320, 200), door("W", 1220, 200)],
    [],
    [
      item("pub-ceiling-grid", 500, 520, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 500, 1280, 90, { mountCeiling: true }),
      item("life-ev-charger", 900, 320, 270),
      item("life-ev-charger", 900, 740, 270),
      item("life-ev-charger", 900, 1160, 270),
      item("life-car-wash", 540, 1460, 0),
      item("life-parking-pillar", 420, 480, 0),
      item("life-parking-pillar", 420, 960, 0),
    ],
    [], "#424B54", "#68737E",
  );

  // B1 (Basement 1: Trendy Food Street, Oden, Milk Tea, Cyber Esports & Pop-Culture Arcade!)
  const b1Atrium = room(
    "hallway",
    "B1 潮流美食街区与下沉中庭",
    1000, 800, 2200, 1800,
    [door("N", 950, 300), door("W", 320, 200), door("W", 1220, 200), door("E", 320, 200), door("E", 1220, 200)],
    [],
    [
      item("pub-ceiling-grid", 560, 620, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 1640, 620, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 560, 1280, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 1640, 1280, 90, { mountCeiling: true }),
      item("pub-mall-escalator", 520, 620, 0),
      item("pub-mall-escalator", 1680, 620, 0),
      item("life-oden-counter", 1100, 1020, 0),
      item("life-diner-table", 880, 1380, 0),
      item("life-diner-table", 1320, 1380, 0),
      item("pub-mall-kiosk", 1100, 620, 0),
      item("pub-airport-bench", 1100, 1580, 180),
    ],
    [], "#E2DDD4", "#F2EEE7",
  );
  const b1NorthLift = room(
    "hallway",
    "B1 观光直梯厅",
    1000, 0, 2200, 800,
    [door("S", 950, 300)],
    [],
    [
      item("pub-ceiling-grid", 600, 400, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 1600, 400, 0, { mountCeiling: true }),
      item("pub-mall-elevator", 560, 185, 0),
      item("pub-mall-elevator", 1640, 185, 0),
      item("pub-mall-kiosk", 1100, 260, 0),
    ],
    [], "#DDD8CE", "#EFECE5",
  );
  const b1FoodCourt = room(
    "dining",
    "B1 港式网红美食城",
    0, 800, 1000, 1800,
    [door("E", 320, 200), door("E", 1220, 200)],
    [],
    [
      item("pub-ceiling-grid", 500, 520, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 500, 1280, 90, { mountCeiling: true }),
      item("life-wok-stove", 420, 120, 0),
      item("life-diner-table", 320, 520, 0),
      item("life-diner-table", 640, 520, 0),
      item("life-diner-table", 320, 960, 0),
      item("life-diner-table", 640, 960, 0),
      item("life-drink-fridge", 70, 1380, 90),
      item("life-oden-counter", 420, 1660, 180),
    ],
    [], "#DCD5C8", "#EFEAE0",
  );
  const b1Arcade = room(
    "shop_beauty",
    "B1 赛博潮玩与电竞馆",
    3200, 800, 1000, 1800,
    [door("W", 320, 200), door("W", 1220, 200)],
    [],
    [
      item("pub-ceiling-grid", 500, 520, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 500, 1280, 90, { mountCeiling: true }),
      item("life-esports-pod", 560, 320, 0),
      item("life-esports-pod", 560, 740, 0),
      item("life-ktv-booth", 580, 1340, 0),
      item("pub-cashier", 720, 1660, 180),
    ],
    [], "#282C36", "#3A404E",
  );

  // L3 (Level 3: Lifestyle, Family & Concept Car Pop-Up Gallery)
  const l3Gallery = room(
    "hallway",
    "L3 生活美学与亲子连廊",
    1000, 800, 2200, 1800,
    [door("N", 950, 300), door("W", 320, 200), door("E", 320, 200)],
    [win("S", 140, 1920)],
    [
      item("pub-ceiling-grid", 560, 620, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 1640, 620, 90, { mountCeiling: true }),
      item("pub-mall-escalator", 520, 620, 0),
      item("pub-mall-escalator", 1680, 620, 0),
      item("life-car-podium", 1100, 1180, 0),
      item("pub-mall-kiosk", 1100, 560, 0),
      item("pub-airport-bench", 620, 1560, 0),
      item("pub-airport-bench", 1580, 1560, 0),
    ],
    [], "#EAE5DC", "#F4F1EA",
  );
  const l3NorthLift = room(
    "hallway",
    "L3 全景观光直梯厅",
    1000, 0, 2200, 800,
    [door("S", 950, 300)],
    [win("N", 840, 520)],
    [
      item("pub-ceiling-grid", 600, 400, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 1600, 400, 0, { mountCeiling: true }),
      item("pub-mall-elevator", 560, 185, 0),
      item("pub-mall-elevator", 1640, 185, 0),
      item("pub-mall-kiosk", 1100, 260, 0),
      item("res-plant", 160, 140, 0),
    ],
    [], "#E6E1D8", "#F2EFE8",
  );
  const l3BookClub = room(
    "study",
    "L3 亲子绘本与文创美学馆",
    0, 800, 1000, 1800,
    [door("E", 320, 200)],
    [win("W", 200, 1400)],
    [
      item("pub-ceiling-grid", 500, 520, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 500, 1280, 90, { mountCeiling: true }),
      item("pub-bookstore", 440, 80, 0),
      item("pub-bookstore", 80, 560, 90),
      item("pub-bookstore", 80, 1240, 90),
      item("res-sofa", 460, 640, 0),
      item("res-stone-table", 460, 820, 0),
      item("pub-cashier", 440, 1660, 180),
    ],
    [], "#E4DACB", "#F2ECE1",
  );
  const l3GymSpa = room(
    "shop_salon",
    "L3 高端健身与美发沙龙",
    3200, 800, 1000, 1800,
    [door("W", 320, 200)],
    [win("E", 200, 1400)],
    [
      item("pub-ceiling-grid", 500, 520, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 500, 1280, 90, { mountCeiling: true }),
      item("life-treadmill-row", 560, 320, 0),
      item("life-squat-rack", 560, 740, 0),
      item("life-barber-station", 560, 1340, 0),
      item("pub-cashier", 640, 1660, 180),
    ],
    [], "#DCE0E5", "#EEF1F5",
  );

  // L4 (Level 4: Fine Cantonese Dining, Dim Sum Teahouse & Gourmet Plaza)
  const l4Atrium = room(
    "hallway",
    "L4 饕餮美食中庭连廊",
    1000, 800, 2200, 1800,
    [door("N", 950, 300), door("W", 320, 200), door("E", 320, 200)],
    [win("S", 140, 1920)],
    [
      item("fs-peace-chandelier", 1100, 960, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 560, 620, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 1640, 620, 90, { mountCeiling: true }),
      item("pub-mall-escalator", 520, 620, 0),
      item("pub-mall-escalator", 1680, 620, 0),
      item("life-dimsum-cart", 1100, 1060, 0),
      item("pub-mall-kiosk", 1100, 560, 0),
      item("pub-airport-bench", 620, 1560, 0),
      item("pub-airport-bench", 1580, 1560, 0),
    ],
    [], "#E6DFD4", "#F2ECE2",
  );
  const l4NorthLift = room(
    "hallway",
    "L4 全景观光直梯厅",
    1000, 0, 2200, 800,
    [door("S", 950, 300)],
    [win("N", 840, 520)],
    [
      item("pub-ceiling-grid", 600, 400, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 1600, 400, 0, { mountCeiling: true }),
      item("pub-mall-elevator", 560, 185, 0),
      item("pub-mall-elevator", 1640, 185, 0),
      item("pub-mall-kiosk", 1100, 260, 0),
      item("res-plant", 2040, 140, 0),
    ],
    [], "#E2DBD0", "#EFEAE0",
  );
  const l4Cantonese = room(
    "dining",
    "L4 圣丰城 / 黑珍珠粤菜酒楼",
    0, 800, 1000, 1800,
    [door("E", 320, 200)],
    [win("W", 200, 1400)],
    [
      item("fs-peace-chandelier", 500, 560, 0, { mountCeiling: true }),
      item("fs-peace-chandelier", 500, 1260, 0, { mountCeiling: true }),
      item("life-tea-table", 340, 360, 0),
      item("life-tea-table", 340, 820, 0),
      item("life-tea-table", 340, 1280, 0),
      item("life-dimsum-cart", 660, 820, 0),
      item("pub-cashier", 460, 1660, 180),
    ],
    [], "#DFD5C5", "#EFE8DC",
  );
  const l4Gourmet = room(
    "dining",
    "L4 环球料理与岭南茶楼",
    3200, 800, 1000, 1800,
    [door("W", 320, 200)],
    [win("E", 200, 1400)],
    [
      item("fs-peace-chandelier", 500, 560, 0, { mountCeiling: true }),
      item("life-wok-stove", 540, 120, 0),
      item("life-tea-table", 600, 620, 0),
      item("life-tea-table", 600, 1140, 0),
      item("pub-dutyfree", 920, 880, 270),
      item("pub-cashier", 560, 1660, 180),
    ],
    [], "#E0D6C7", "#F0E9DD",
  );

  return {
    ...base,
    id: "set_mall",
    sourceId: "flagship-mall-uniwalk-v4",
    name: "深圳宝安壹方城 / 万象城旗舰商综 (B2-L5 七层 · 地铁F口直连)",
    badge: "B2-L5 七层 · 7,644㎡",
    subtitle: "36万㎡前海壹方城实景复刻 · B2直连宝安中心地铁1/5号线F口+精品超市+超充车库 · L1-L5扶梯观光直梯+影城露台",
    areaSqm: 7644,
    basementFloors: 2,
    exterior: { ...base.exterior, facadeSystem: "curtain-wall", hasRooftop: true, rooftopGlassRailing: true },
    floors: [
      [b2MetroHall, b2NorthLift, b2SupermarketWest, b2ParkingEast],                                             // B2
      [b1Atrium, b1NorthLift, b1FoodCourt, b1Arcade],                                                           // B1
      [f1Atrium, f1NorthWing, f1LuxuryBag, f1Starbucks, f1Jewelry, f1Beauty, f1NorthWestShop, f1NorthEastShop], // L1
      [f2Gallery, f2NorthWing, f2Fashion, f2Bookstore, f2Dining, f2Salon],                                      // L2
      [l3Gallery, l3NorthLift, l3BookClub, l3GymSpa],                                                           // L3
      [l4Atrium, l4NorthLift, l4Cantonese, l4Gourmet],                                                          // L4
      [f3Concourse, f3NorthWing, f3Cinema, f3SkyBar, f3Terrace],                                                // L5
    ],
  };
}

/**
 * 1B. 深圳宝安大仟里购物中心 (宏发QCC前城 · 坪洲地铁1号线A口 B1 直连 · B1-L5 六层 5,760㎡)
 */
export function createBaoanDaqianliShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  // B1: Pingzhou Metro Line 1 Exit A Direct Sunken Plaza + Supermarket + "就好潮玩" Arcade + Food Street (40m x 24m)
  const b1Plaza = room(
    "hallway",
    "B1 坪洲地铁A口直连广场",
    900, 700, 2200, 1700,
    [door("N", 950, 300), door("W", 300, 200), door("W", 1120, 200), door("E", 300, 200), door("E", 1120, 200)],
    [],
    [
      item("pub-ceiling-grid", 560, 560, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 1640, 560, 90, { mountCeiling: true }),
      item("pub-mall-escalator", 520, 580, 0),
      item("pub-mall-escalator", 1680, 580, 0),
      item("pub-transit-gates", 1100, 1380, 0),
      item("pub-fids", 1100, 1640, 180, { elevationY: 90 }),
      item("life-oden-counter", 1100, 920, 0),
      item("pub-mall-kiosk", 820, 1080, 0),
    ],
    [], "#DFE3E8", "#EFF2F5",
  );
  const b1Lift = room(
    "hallway", "B1 观光直梯厅", 900, 0, 2200, 700,
    [door("S", 950, 300)], [],
    [
      item("pub-ceiling-grid", 600, 350, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 1600, 350, 0, { mountCeiling: true }),
      item("pub-mall-elevator", 560, 180, 0),
      item("pub-mall-elevator", 1640, 180, 0),
      item("pub-mall-kiosk", 1100, 260, 0),
    ], [], "#DCE0E5", "#ECEFF2",
  );
  const b1Market = room(
    "shop_lux", "B1 大仟里精品生鲜超市", 0, 700, 900, 1700,
    [door("E", 300, 200), door("E", 1120, 200)], [],
    [
      item("pub-ceiling-grid", 450, 500, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 450, 1200, 90, { mountCeiling: true }),
      item("life-seafood-tank", 420, 120, 0),
      item("life-produce-island", 360, 520, 0),
      item("life-grocery-gondola", 360, 960, 0),
      item("life-drink-fridge", 70, 820, 90),
      item("life-shopping-cart", 600, 1400, 90),
      item("pub-cashier", 380, 1560, 180),
    ], [], "#E2E6EC", "#F2F5F8",
  );
  const b1Chaowan = room(
    "shop_beauty", "B1 就好潮玩 & 电竞街区", 3100, 700, 900, 1700,
    [door("W", 300, 200), door("W", 1120, 200)], [],
    [
      item("pub-ceiling-grid", 450, 500, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 450, 1200, 90, { mountCeiling: true }),
      item("life-esports-pod", 520, 320, 0),
      item("life-esports-pod", 520, 760, 0),
      item("life-ktv-booth", 540, 1280, 0),
      item("pub-cashier", 620, 1560, 180),
    ], [], "#2A2E38", "#3C4250",
  );

  // L1: Daqianli Grand Luxury & Beauty Atrium
  const l1Atrium = room(
    "living", "L1 大仟里挑空中庭", 900, 700, 2200, 1700,
    [door("S", 950, 300), door("N", 950, 300), door("W", 300, 200), door("W", 1120, 200), door("E", 300, 200), door("E", 1120, 200)],
    [win("S", 120, 740), win("S", 1340, 740)],
    [
      item("fs-peace-chandelier", 1100, 860, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 500, 560, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 1700, 560, 90, { mountCeiling: true }),
      item("pub-mall-escalator", 520, 580, 0),
      item("pub-mall-escalator", 1680, 580, 0),
      item("pub-vitrine", 920, 820, 0),
      item("pub-vitrine", 1280, 820, 0),
      item("pub-cosmetics", 1100, 1180, 0),
      item("pub-mall-kiosk", 540, 1440, 0),
      item("pub-mall-kiosk", 1660, 1440, 0),
    ], [], "#ECE7DE", "#F4F1EA",
  );
  const l1Lift = room(
    "hallway", "L1 观光直梯厅", 900, 0, 2200, 700,
    [door("S", 950, 300)], [win("N", 840, 520)],
    [
      item("pub-ceiling-grid", 600, 350, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 1600, 350, 0, { mountCeiling: true }),
      item("pub-mall-elevator", 560, 180, 0),
      item("pub-mall-elevator", 1640, 180, 0),
      item("pub-mall-kiosk", 1100, 260, 0),
    ], [], "#E6E1D8", "#F2EFE8",
  );
  const l1Jewelry = room(
    "shop_watch", "L1 黄金珠宝名表旗舰馆", 0, 700, 900, 850,
    [door("E", 300, 200)], [win("W", 120, 600)],
    [
      item("pub-ceiling-grid", 450, 425, 0, { mountCeiling: true }),
      item("pub-vitrine", 280, 240, 0),
      item("pub-vitrine", 540, 240, 0),
      item("pub-dutyfree", 80, 425, 90),
      item("pub-cashier", 420, 710, 180),
    ], [], "#DDD7CC", "#F1EDE5",
  );
  const l1Cafe = room(
    "shop_cafe", "L1 星巴克臻选与茶饮吧", 0, 1550, 900, 850,
    [door("E", 270, 200)], [win("W", 120, 600), win("S", 120, 660)],
    [
      item("pub-ceiling-grid", 450, 425, 0, { mountCeiling: true }),
      item("fs-sbux-bar", 400, 140, 0),
      ...[260, 360, 460].map((x) => item("seat-bar-stool", x, 275, 180)),
      item("dining-marble-round", 420, 560, 0),
      item("res-seat", 320, 560, 90),
      item("res-seat", 520, 560, 270),
    ], [], "#E2D9CB", "#EFE8DC",
  );
  const l1Beauty = room(
    "shop_beauty", "L1 国际美妆集合馆", 3100, 700, 900, 1700,
    [door("W", 300, 200), door("W", 1120, 200)], [win("E", 160, 1380), win("S", 120, 660)],
    [
      item("pub-ceiling-grid", 450, 500, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 450, 1200, 90, { mountCeiling: true }),
      item("pub-cosmetics", 440, 360, 0),
      item("pub-cosmetics", 440, 920, 0),
      item("pub-dutyfree", 820, 560, 270),
      item("pub-dutyfree", 820, 1180, 270),
      item("pub-cashier", 460, 1560, 180),
    ], [], "#ECE3DC", "#F7F2EE",
  );

  // L2: Fashion & Tech Gallery
  const l2Hall = room(
    "hallway", "L2 潮流服饰连廊", 900, 700, 2200, 1700,
    [door("N", 950, 300), door("W", 300, 200), door("E", 300, 200)], [win("S", 140, 1920)],
    [
      item("pub-ceiling-grid", 560, 560, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 1640, 560, 90, { mountCeiling: true }),
      item("pub-mall-escalator", 520, 580, 0),
      item("pub-mall-escalator", 1680, 580, 0),
      item("pub-vitrine", 1100, 960, 0),
      item("pub-mall-kiosk", 1100, 1340, 0),
    ], [], "#EAE5DC", "#F4F1EA",
  );
  const l2Lift = room("hallway", "L2 观光直梯厅", 900, 0, 2200, 700, [door("S", 950, 300)], [win("N", 840, 520)], [
    item("pub-ceiling-grid", 600, 350, 0, { mountCeiling: true }), item("pub-ceiling-grid", 1600, 350, 0, { mountCeiling: true }),
    item("pub-mall-elevator", 560, 180, 0), item("pub-mall-elevator", 1640, 180, 0), item("pub-mall-kiosk", 1100, 260, 0),
  ], [], "#E6E1D8", "#F2EFE8");
  const l2Fashion = room("shop_fashion", "L2 潮流男女装买手店", 0, 700, 900, 1700, [door("E", 300, 200)], [win("W", 160, 1380)], [
    item("pub-fashion-rack", 280, 240, 0), item("pub-fashion-rack", 560, 240, 0),
    item("pub-fashion-rack", 280, 780, 0), item("pub-fashion-rack", 560, 780, 0),
    item("pub-cashier", 420, 1540, 180),
  ], [], "#E0D7C9", "#F3EFE8");
  const l2Salon = room("shop_salon", "L2 潮牌美发与生活馆", 3100, 700, 900, 1700, [door("W", 300, 200)], [win("E", 160, 1380)], [
    item("pub-ceiling-grid", 450, 520, 90, { mountCeiling: true }),
    item("pub-ceiling-grid", 450, 1200, 90, { mountCeiling: true }),
    item("life-barber-station", 500, 420, 0), item("life-barber-station", 500, 980, 0),
    item("pub-cashier", 500, 1540, 180),
  ], [], "#E4E0D8", "#F2EFE8");

  // L3: "上河坊" Song-Dynasty Cultural Theme Street & Flagship Bookstore
  const l3Shanghefang = room(
    "hallway", "L3 上河坊国潮主题街区", 900, 700, 2200, 1700,
    [door("N", 950, 300), door("W", 300, 200), door("E", 300, 200)], [win("S", 140, 1920)],
    [
      item("fs-peace-chandelier", 1100, 880, 0, { mountCeiling: true }),
      item("pub-mall-escalator", 520, 580, 0),
      item("pub-mall-escalator", 1680, 580, 0),
      item("life-dimsum-cart", 960, 1080, 0),
      item("life-tea-table", 1280, 1120, 0),
      item("pub-mall-kiosk", 1100, 520, 0),
    ], [], "#DFD4C2", "#EFE6D7",
  );
  const l3Lift = room("hallway", "L3 观光直梯厅", 900, 0, 2200, 700, [door("S", 950, 300)], [win("N", 840, 520)], [
    item("pub-ceiling-grid", 600, 350, 0, { mountCeiling: true }), item("pub-ceiling-grid", 1600, 350, 0, { mountCeiling: true }),
    item("pub-mall-elevator", 560, 180, 0), item("pub-mall-elevator", 1640, 180, 0), item("pub-mall-kiosk", 1100, 260, 0),
  ], [], "#DDD4C4", "#EFE7DA");
  const l3Books = room("study", "L3 亲子绘本与旗舰书店", 0, 700, 900, 1700, [door("E", 300, 200)], [win("W", 160, 1380)], [
    item("pub-bookstore", 420, 80, 0), item("pub-bookstore", 80, 560, 90), item("pub-bookstore", 80, 1200, 90),
    item("res-sofa", 460, 740, 0), item("pub-cashier", 440, 1540, 180),
  ], [], "#DDD2C1", "#EFE8DC");
  const l3Teahouse = room("dining", "L3 岭南茶点与国潮文创", 3100, 700, 900, 1700, [door("W", 300, 200)], [win("E", 160, 1380)], [
    item("pub-ceiling-grid", 450, 520, 90, { mountCeiling: true }),
    item("life-tea-table", 500, 420, 0), item("life-tea-table", 500, 960, 0),
    item("pub-dutyfree", 820, 720, 270), item("pub-cashier", 500, 1540, 180),
  ], [], "#DFD5C5", "#EFE8DC");

  // L4: Jinyi Dual-Giant-Screen Cinema & Cantonese Dining (圣丰城 / 大鸽饭)
  const l4Hall = room(
    "hallway", "L4 金逸巨幕影城大堂", 900, 700, 2200, 1700,
    [door("N", 950, 300), door("W", 300, 200), door("E", 300, 200)], [],
    [
      item("pub-mall-escalator", 520, 580, 0),
      item("pub-mall-escalator", 1680, 580, 0),
      item("pub-popcorn", 1100, 960, 0),
      item("pub-fids", 1100, 1620, 180, { elevationY: 90 }),
      item("pub-airport-bench", 1100, 1340, 180),
    ], [], "#2E323C", "#424754",
  );
  const l4Lift = room("hallway", "L4 观光直梯厅", 900, 0, 2200, 700, [door("S", 950, 300)], [], [
    item("pub-ceiling-grid", 600, 350, 0, { mountCeiling: true }), item("pub-ceiling-grid", 1600, 350, 0, { mountCeiling: true }),
    item("pub-mall-elevator", 560, 180, 0), item("pub-mall-elevator", 1640, 180, 0), item("pub-mall-kiosk", 1100, 260, 0),
  ], [], "#323742", "#464C5A");
  const l4Cinema = room("media", "L4 金逸双巨幕 IMAX 影厅", 0, 700, 900, 1700, [door("E", 300, 200)], [], [
    item("fs-cinema-wall", 450, 90, 0),
    item("pub-cinema-seats", 450, 480, 0), item("pub-cinema-seats", 450, 780, 0),
    item("pub-cinema-seats", 450, 1080, 0), item("pub-cinema-seats", 450, 1380, 0),
  ], [], "#22242C", "#2A2C34");
  const l4Dining = room("dining", "L4 圣丰城 / 大鸽饭粤菜酒楼", 3100, 700, 900, 1700, [door("W", 300, 200)], [win("E", 160, 1380)], [
    item("fs-peace-chandelier", 450, 620, 0, { mountCeiling: true }),
    item("life-wok-stove", 500, 120, 0), item("life-tea-table", 500, 640, 0), item("life-tea-table", 500, 1140, 0),
    item("pub-cashier", 500, 1540, 180),
  ], [], "#DFD5C5", "#EFE8DC");

  // L5: Sky Flower Terrace & Rooftop Craft Jazz Bar
  const l5Terrace: ZhuyahomeRoom = {
    ...room("terrace", "L5 空中花海观景露台", 900, 700, 2200, 1700, [door("N", 950, 300), door("E", 300, 200)], [], [
      item("res-rug", 680, 780, 0), item("res-sofa", 680, 620, 0), item("res-stone-table", 680, 790, 0),
      item("dining-marble-round", 1520, 820, 0), item("res-seat", 1420, 820, 90), item("res-seat", 1620, 820, 270),
      item("res-plant", 220, 1480, 0), item("res-plant", 1980, 1480, 0), item("res-plant", 1100, 1480, 0),
    ], ["S", "W"], "#8E928A", "#C4C6BE"),
    exteriorStyle: "open",
  };
  const l5Lift = room("hallway", "L5 顶层观光直梯厅", 900, 0, 2200, 700, [door("S", 950, 300)], [win("N", 840, 520)], [
    item("pub-ceiling-grid", 600, 350, 0, { mountCeiling: true }), item("pub-ceiling-grid", 1600, 350, 0, { mountCeiling: true }),
    item("pub-mall-elevator", 560, 180, 0), item("pub-mall-elevator", 1640, 180, 0), item("pub-mall-kiosk", 1100, 260, 0),
  ], [], "#383D48", "#4A505E");
  const l5SkyBar = room("bar", "L5 顶层精酿爵士清吧", 3100, 700, 900, 1700, [door("W", 300, 200)], [win("E", 160, 1380)], [
    item("fs-peace-chandelier", 450, 680, 0, { mountCeiling: true }),
    item("fs-grand-bar", 540, 620, 90), item("fs-jazz-stage", 450, 1380, 180),
    item("pub-dutyfree", 820, 300, 270), item("res-sofa", 450, 260, 0),
  ], [], "#382C26", "#4A3C34");

  return {
    ...base,
    id: "set_daqianli",
    sourceId: "flagship-daqianli-v1",
    name: "深圳宝安大仟里购物中心 (B1-L5 六层 · 坪洲地铁A口直连)",
    badge: "B1-L5 六层 · 5,760㎡",
    subtitle: "16万㎡宏发QCC宝安大仟里实景复刻 · B1直连坪洲地铁1号线A口+超市+就好潮玩 · L3上河坊国潮街区 · L4金逸影城 · L5空中花园",
    areaSqm: 5760,
    basementFloors: 1,
    exterior: { ...base.exterior, facadeSystem: "curtain-wall", hasRooftop: true, rooftopGlassRailing: true },
    floors: [
      [b1Plaza, b1Lift, b1Market, b1Chaowan],                             // B1
      [l1Atrium, l1Lift, l1Jewelry, l1Cafe, l1Beauty],                    // L1
      [l2Hall, l2Lift, l2Fashion, l2Salon],                               // L2
      [l3Shanghefang, l3Lift, l3Books, l3Teahouse],                       // L3
      [l4Hall, l4Lift, l4Cinema, l4Dining],                               // L4
      [l5Terrace, l5Lift, l5SkyBar],                                      // L5
    ],
  };
}

/**
 * 2. 港大深圳医院 · 三甲旗舰医院 (2 层 · 10 科室与病房 · 560㎡)
 */
export function createFlagshipHospitalShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const f1Lobby = room(
    "living",
    "1F 门诊挂号大厅",
    560, 420, 1080, 780,
    [door("S", 440, 200), door("W", 140, 150), door("W", 510, 150), door("E", 140, 150), door("E", 510, 150), door("N", 460, 160)],
    [win("S", 60, 340), win("S", 680, 340)],
    [
      item("pub-ceiling-grid", 320, 390, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 760, 390, 90, { mountCeiling: true }),
      item("pub-triage", 540, 240, 0),
      item("pub-fids", 540, 40, 0, { elevationY: 110 }),
      item("pub-airport-bench", 340, 450, 0),
      item("pub-airport-bench", 740, 450, 0),
      item("pub-airport-bench", 340, 610, 0),
      item("pub-airport-bench", 740, 610, 0),
      item("pub-mall-kiosk", 210, 690, 0),
      item("pub-mall-kiosk", 870, 690, 0),
      item("res-plant", 160, 90, 0),
      item("res-plant", 920, 90, 0),
    ],
    [], "#DCE6EC", "#F2F6F9",
  );
  const f1ER = room(
    "er",
    "1F 急诊抢救室",
    0, 420, 560, 390,
    [door("E", 120, 150)],
    [win("W", 60, 270)],
    [
      item("pub-ceiling-grid", 280, 195, 0, { mountCeiling: true }),
      item("pub-hospital-bed", 150, 100, 0),
      item("pub-hospital-bed", 355, 100, 0),
      item("pub-pharmacy", 200, 35, 0),
      item("pub-triage", 210, 330, 180),
    ],
    [], "#D2E4EC", "#EFF6FA",
  );
  const f1Pharmacy = room(
    "pharmacy",
    "1F 药房与检验中心",
    0, 810, 560, 390,
    [door("E", 120, 150)],
    [win("W", 60, 270), win("S", 80, 400)],
    [
      item("pub-ceiling-grid", 280, 195, 0, { mountCeiling: true }),
      item("pub-pharmacy", 220, 45, 0),
      item("pub-pharmacy", 220, 345, 180),
      item("pub-lab-bench", 210, 195, 0),
      item("pub-cashier", 425, 315, 180),
    ],
    [], "#DDE7EC", "#F4F8FA",
  );
  const f1Imaging = room(
    "imaging",
    "1F 放射 CT 影像中心",
    1640, 420, 560, 390,
    [door("W", 120, 150)],
    [win("E", 60, 270)],
    [
      item("pub-ceiling-grid", 280, 195, 0, { mountCeiling: true }),
      item("pub-ct-scanner", 360, 185, 0),
      item("pub-pharmacy", 360, 345, 180),
      item("pub-fids", 535, 195, 270, { elevationY: 95 }),
      item("res-plant", 500, 65, 0),
    ],
    [], "#CFDCE4", "#EDF3F7",
  );
  const f1Cafe = room(
    "cafe",
    "1F 医院咖啡简餐角",
    1640, 810, 560, 390,
    [door("W", 120, 150)],
    [win("E", 60, 270), win("S", 80, 400)],
    [
      item("pub-ceiling-grid", 280, 195, 0, { mountCeiling: true }),
      item("fs-sbux-bar", 320, 95, 0),
      item("dining-marble-round", 330, 290, 0),
      item("res-seat", 255, 290, 90),
      item("res-seat", 405, 290, 270),
      item("res-plant", 505, 330, 0),
    ],
    [], "#D8D0C4", "#F2EEE8",
  );
  const f1Stair = stairAt(1000, 0, 260, 420, "S");

  // 2F
  const f2WardHall = room(
    "hallway",
    "2F 住院部连廊与护士站",
    560, 420, 1080, 780,
    [door("W", 140, 150), door("W", 510, 150), door("E", 140, 150), door("E", 510, 150), door("N", 460, 160)],
    [win("S", 80, 920)],
    [
      item("pub-ceiling-grid", 320, 390, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 760, 390, 90, { mountCeiling: true }),
      item("pub-triage", 540, 260, 0),
      item("pub-fids", 540, 40, 0, { elevationY: 110 }),
      item("pub-airport-bench", 340, 540, 0),
      item("pub-airport-bench", 740, 540, 0),
      item("pub-mall-kiosk", 540, 680, 0),
      item("res-plant", 180, 100, 0),
      item("res-plant", 900, 100, 0),
    ],
    [], "#DCE6EC", "#F2F6F9",
  );
  const f2Expert = room(
    "study",
    "2F 专家特需诊室",
    0, 420, 560, 390,
    [door("E", 120, 150)],
    [win("W", 60, 270)],
    [
      item("pub-ceiling-grid", 280, 195, 0, { mountCeiling: true }),
      item("pub-hospital-bed", 150, 110, 0),
      item("res-desk", 210, 295, 0),
      item("res-seat", 210, 355, 180),
      item("res-seat", 210, 225, 0),
      item("pub-pharmacy", 340, 45, 0),
    ],
    [], "#DFD9CE", "#F4F1EC",
  );
  const f2VipWard = room(
    "bedroom",
    "2F VIP 家庭特需病房",
    0, 810, 560, 390,
    [door("E", 120, 150)],
    [win("W", 60, 270), win("S", 80, 400)],
    [
      item("pub-ceiling-grid", 280, 195, 0, { mountCeiling: true }),
      item("pub-hospital-bed", 155, 150, 0),
      item("res-sofa", 280, 325, 180),
      item("res-stone-table", 280, 240, 0),
      item("pub-pharmacy", 360, 45, 0),
      item("res-plant", 75, 320, 0),
    ],
    [], "#DFD5C5", "#F5F0E8",
  );
  const f2DoctorConf = room(
    "office",
    "2F 医生多学科会诊室",
    1640, 420, 560, 780,
    [door("W", 140, 150), door("W", 510, 150)],
    [win("E", 80, 620), win("S", 80, 400)],
    [
      item("pub-ceiling-grid", 280, 390, 90, { mountCeiling: true }),
      item("fs-exec-table", 340, 390, 90),
      ...[270, 390, 510].map((z) => item("res-seat", 230, z, 90)),
      ...[270, 390, 510].map((z) => item("res-seat", 450, z, 270)),
      item("pub-bookstore", 340, 45, 0),
      item("pub-fids", 340, 745, 180, { elevationY: 100 }),
    ],
    [], "#D8D3CA", "#EFECE6",
  );
  const f2Stair = stairAt(1000, 0, 260, 420, "S");

  return {
    ...base,
    id: "set_clinic",
    sourceId: "flagship-hospital-v2",
    name: "港大深圳医院 · 三甲旗舰医院 (2层10科)",
    badge: "2F 三甲医院 · 10 科室",
    subtitle: "2 层 10 科室病房 · 电动 ICU 病床与监护仪 · CT 扫描仪 · 发光药房 · 挂号叫号大厅",
    areaSqm: 560,
    exterior: { ...base.exterior, facadeSystem: "curtain-wall", hasRooftop: true, rooftopGlassRailing: true },
    floors: [
      [f1Lobby, f1ER, f1Pharmacy, f1Imaging, f1Cafe, f1Stair],
      [f2WardHall, f2Expert, f2VipWard, f2DoctorConf, f2Stair],
    ],
  };
}

/**
 * 3. 湾区大学 · 教学与科研大楼 (2 层 · 9 空间 · 520㎡)
 */
export function createFlagshipSchoolShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const f1Hall = room(
    "living",
    "1F 教学楼迎宾大厅",
    640, 420, 960, 760,
    [door("S", 400, 180), door("W", 280, 160), door("E", 140, 140), door("E", 480, 140), door("N", 410, 160)],
    [win("S", 60, 300), win("S", 620, 300)],
    [
      item("pub-ceiling-grid", 480, 240, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 480, 540, 0, { mountCeiling: true }),
      item("pub-fids", 480, 40, 0, { elevationY: 110 }),
      item("pub-mall-kiosk", 240, 620, 0),
      item("pub-mall-kiosk", 720, 620, 0),
      item("pub-airport-bench", 480, 300, 0),
      item("pub-airport-bench", 480, 470, 180),
      item("res-plant", 160, 95, 0),
      item("res-plant", 800, 95, 0),
    ],
    [], "#DDD6CA", "#EFECE5",
  );
  const f1Lecture = room(
    "lecture",
    "1F 阶梯大讲堂",
    0, 420, 640, 760,
    [door("E", 280, 160)],
    [win("W", 80, 600)],
    [
      item("pub-ceiling-grid", 320, 240, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 320, 540, 0, { mountCeiling: true }),
      item("pub-lecture-podium", 300, 95, 0),
      item("pub-school-desk", 210, 290, 0),
      item("pub-school-desk", 210, 450, 0),
      item("pub-school-desk", 210, 610, 0),
      item("pub-school-desk", 460, 530, 0),
      item("pub-school-desk", 460, 680, 0),
    ],
    [], "#C9B79C", "#EFE9DF",
  );
  const f1Lab = room(
    "lab",
    "1F 创客与科学实验室",
    1600, 420, 600, 380,
    [door("W", 120, 140)],
    [win("E", 60, 260)],
    [
      item("pub-ceiling-grid", 300, 190, 0, { mountCeiling: true }),
      item("pub-lab-bench", 340, 130, 0),
      item("pub-lab-bench", 340, 285, 0),
      item("pub-pharmacy", 545, 190, 270),
      item("pub-fids", 340, 35, 0, { elevationY: 110 }),
    ],
    [], "#D5DDE2", "#EFF3F6",
  );
  const f1BookCafe = room(
    "cafe",
    "1F 校园咖啡书吧",
    1600, 800, 600, 380,
    [door("W", 120, 140)],
    [win("E", 60, 260), win("S", 80, 440)],
    [
      item("pub-ceiling-grid", 300, 190, 0, { mountCeiling: true }),
      item("fs-sbux-bar", 330, 95, 0),
      item("pub-bookstore", 545, 220, 270),
      item("dining-marble-round", 330, 275, 0),
      item("res-seat", 255, 275, 90),
      item("res-seat", 405, 275, 270),
    ],
    [], "#B89A78", "#EAE2D5",
  );
  const f1Stair = stairAt(990, 0, 260, 420, "S");

  // 2F
  const f2Hall = room(
    "hallway",
    "2F 二层教学连廊",
    640, 420, 960, 760,
    [door("W", 280, 160), door("E", 140, 140), door("E", 480, 140), door("N", 410, 160)],
    [win("S", 80, 800)],
    [
      item("pub-ceiling-grid", 480, 260, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 480, 540, 0, { mountCeiling: true }),
      item("pub-airport-bench", 480, 280, 0),
      item("pub-airport-bench", 480, 520, 180),
      item("pub-bookstore", 480, 715, 180),
      item("pub-mall-kiosk", 260, 520, 0),
      item("res-plant", 180, 100, 0),
      item("res-plant", 780, 100, 0),
    ],
    [], "#DDD6CA", "#EFECE5",
  );
  const f2Library = room(
    "library",
    "2F 大学图书馆阅览室",
    0, 420, 640, 760,
    [door("E", 280, 160)],
    [win("W", 80, 600), win("S", 80, 480)],
    [
      item("pub-ceiling-grid", 320, 240, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 320, 540, 0, { mountCeiling: true }),
      item("pub-bookstore", 240, 55, 0),
      item("pub-bookstore", 55, 240, 90),
      item("pub-bookstore", 55, 560, 90),
      item("pub-bookstore", 260, 715, 180),
      item("pub-school-desk", 320, 260, 0),
      item("pub-school-desk", 320, 520, 0),
    ],
    [], "#B89974", "#EAE1D4",
  );
  const f2ProfOffice = room(
    "study",
    "2F 教授科研工作室",
    1600, 420, 600, 380,
    [door("W", 120, 140)],
    [win("E", 60, 260)],
    [
      item("pub-ceiling-grid", 300, 190, 0, { mountCeiling: true }),
      item("pub-bookstore", 350, 50, 0),
      item("res-desk", 350, 210, 0),
      item("res-seat", 350, 275, 180),
      item("res-sofa", 470, 320, 180),
    ],
    [], "#CBB99F", "#EFEAE0",
  );
  const f2Seminar = room(
    "meeting",
    "2F 学术研讨会议室",
    1600, 800, 600, 380,
    [door("W", 120, 140)],
    [win("E", 60, 260), win("S", 80, 440)],
    [
      item("pub-ceiling-grid", 300, 190, 0, { mountCeiling: true }),
      item("fs-exec-table", 355, 200, 0),
      item("res-seat", 285, 110, 180),
      item("res-seat", 425, 110, 180),
      item("res-seat", 285, 290, 0),
      item("res-seat", 425, 290, 0),
      item("pub-fids", 555, 195, 270, { elevationY: 100 }),
    ],
    [], "#D8D3CA", "#EFECE6",
  );
  const f2Stair = stairAt(990, 0, 260, 420, "S");

  return {
    ...base,
    id: "set_classroom",
    sourceId: "flagship-school-v2",
    name: "湾区大学 · 旗舰教学科研楼 (2层9室)",
    badge: "2F 名校教学楼 · 9 室",
    subtitle: "2 层 9 教学空间 · 阶梯大讲堂黑板智慧屏 · 科学实验台 · 通顶图书馆书墙 · 校园书吧",
    areaSqm: 520,
    exterior: { ...base.exterior, facadeSystem: "curtain-wall", hasRooftop: true, rooftopGlassRailing: true },
    floors: [
      [f1Hall, f1Lecture, f1Lab, f1BookCafe, f1Stair],
      [f2Hall, f2Library, f2ProfOffice, f2Seminar, f2Stair],
    ],
  };
}

/**
 * 4. IMAX 旗舰影城 (2 层 · 7 影厅与卖品大堂 · 480㎡)
 */
export function createFlagshipCinemaShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const f1Lobby = room(
    "living",
    "1F 影城购票与爆米花大堂",
    720, 420, 960, 740,
    [door("S", 390, 180), door("W", 280, 160), door("E", 280, 160), door("N", 400, 160)],
    [win("S", 60, 280), win("S", 620, 280)],
    [
      item("fs-peace-chandelier", 480, 370, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 260, 370, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 700, 370, 90, { mountCeiling: true }),
      item("pub-popcorn", 480, 200, 0),
      item("pub-fids", 480, 35, 0, { elevationY: 115 }),
      item("pub-mall-kiosk", 210, 560, 0),
      item("pub-mall-kiosk", 750, 560, 0),
      item("pub-airport-bench", 480, 470, 0),
      item("res-plant", 150, 95, 0),
      item("res-plant", 810, 95, 0),
    ],
    [], "#282630", "#383544",
  );
  const f1Imax = room(
    "imax1",
    "1F 1号 IMAX 激光巨幕厅",
    0, 420, 720, 740,
    [door("E", 280, 160)],
    [],
    [
      item("pub-ceiling-grid", 360, 370, 90, { mountCeiling: true }),
      item("fs-cinema-wall", 320, 65, 0),
      item("pub-cinema-seats", 240, 260, 0),
      item("pub-cinema-seats", 240, 420, 0),
      item("pub-cinema-seats", 240, 580, 0),
      item("pub-cinema-seats", 500, 580, 0),
      item("pub-cinema-seats", 360, 690, 0),
    ],
    [], "#1B1A22", "#24222D",
  );
  const f1Merch = room(
    "shop_merch",
    "1F 电影周边衍生品店",
    1680, 420, 520, 740,
    [door("W", 280, 160)],
    [win("E", 100, 540), win("S", 80, 360)],
    [
      item("pub-ceiling-grid", 260, 370, 90, { mountCeiling: true }),
      item("pub-vitrine", 320, 130, 0),
      item("pub-vitrine", 320, 580, 0),
      item("pub-fashion-rack", 440, 360, 270),
      item("pub-cashier", 320, 675, 180),
      item("pub-bookstore", 320, 45, 0),
    ],
    [], "#302E38", "#42404E",
  );
  const f1Stair = stairAt(1070, 0, 260, 420, "S");

  // 2F
  const f2Lounge = room(
    "hallway",
    "2F VIP 观影鸡尾酒休息廊",
    720, 420, 960, 740,
    [door("W", 280, 160), door("E", 280, 160), door("N", 400, 160)],
    [win("S", 80, 800)],
    [
      item("fs-peace-chandelier", 480, 370, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 260, 370, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 700, 370, 90, { mountCeiling: true }),
      item("fs-grand-bar", 480, 280, 0),
      ...[360, 440, 520, 600].map((x) => item("seat-bar-stool", x, 425, 180)),
      item("pub-popcorn", 480, 620, 180),
      item("res-sofa", 240, 610, 0),
      item("res-sofa", 720, 610, 0),
    ],
    [], "#2C2935", "#3C3848",
  );
  const f2Dolby = room(
    "dolby2",
    "2F 2号杜比全景声厅",
    0, 420, 720, 740,
    [door("E", 280, 160)],
    [],
    [
      item("pub-ceiling-grid", 360, 370, 90, { mountCeiling: true }),
      item("fs-cinema-wall", 320, 65, 0),
      item("pub-cinema-seats", 240, 260, 0),
      item("pub-cinema-seats", 240, 420, 0),
      item("pub-cinema-seats", 240, 580, 0),
      item("pub-cinema-seats", 500, 580, 0),
      item("pub-cinema-seats", 360, 690, 0),
    ],
    [], "#1B1A22", "#24222D",
  );
  const f2VipHall = room(
    "vip_hall",
    "2F VIP 贵宾私享厅",
    1680, 420, 520, 740,
    [door("W", 280, 160)],
    [],
    [
      item("pub-ceiling-grid", 260, 370, 90, { mountCeiling: true }),
      item("fs-cinema-wall", 280, 65, 0),
      item("pub-cinema-seats", 300, 240, 0),
      item("pub-cinema-seats", 300, 520, 0),
      item("res-sofa", 300, 660, 180),
    ],
    [], "#231E26", "#302836",
  );
  const f2Stair = stairAt(1070, 0, 260, 420, "S");

  return {
    ...base,
    id: "set_cinema",
    sourceId: "flagship-cinema-v2",
    name: "百老汇 / IMAX 旗舰影城 (2层7厅)",
    badge: "2F IMAX 影城 · 7 厅",
    subtitle: "2 层 7 空间 · IMAX 巨幕厅与杜比厅红绒阶梯座椅 · 爆米花卖品吧 · 排片大屏 · 周边店",
    areaSqm: 480,
    exterior: { ...base.exterior, facadeSystem: "curtain-wall", hasRooftop: true, rooftopGlassRailing: true },
    floors: [
      [f1Lobby, f1Imax, f1Merch, f1Stair],
      [f2Lounge, f2Dolby, f2VipHall, f2Stair],
    ],
  };
}

/**
 * 5. 澳门旗舰娱乐场 · 威尼斯人 / 永利皇宫级 (2 层 · 8 厅廊 · 640㎡)
 */
export function createFlagshipCasinoShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const f1Atrium = room(
    "living",
    "1F 鎏金迎宾中庭",
    640, 440, 960, 820,
    [door("S", 390, 180), door("W", 320, 180), door("E", 140, 160), door("E", 520, 160), door("N", 400, 160)],
    [win("S", 60, 280), win("S", 620, 280)],
    [
      item("fs-peace-chandelier", 480, 410, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 240, 410, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 720, 410, 90, { mountCeiling: true }),
      item("res-rug", 480, 410, 0),
      item("pub-vitrine", 300, 260, 0),
      item("pub-vitrine", 660, 260, 0),
      item("pub-slot-bank", 480, 180, 0),
      item("pub-mall-kiosk", 240, 680, 0),
      item("pub-mall-kiosk", 720, 680, 0),
      item("res-stone-table", 480, 410, 0),
      item("res-vase", 480, 410, 0, { elevationY: 49 }),
      item("res-plant", 130, 100, 0),
      item("res-plant", 830, 100, 0),
    ],
    [], "#4D1E24", "#D8C5A0",
  );
  const f1MainFloor = room(
    "casino_main",
    "1F 主博彩大厅",
    0, 440, 640, 820,
    [door("E", 320, 180)],
    [],
    [
      item("fs-peace-chandelier", 300, 410, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 300, 190, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 300, 640, 0, { mountCeiling: true }),
      item("pub-baccarat", 220, 170, 0),
      item("pub-roulette", 220, 410, 0),
      item("pub-baccarat", 220, 650, 0),
      item("pub-slot-bank", 500, 140, 270),
      item("pub-slot-bank", 500, 680, 270),
    ],
    [], "#3E181E", "#5C2A2E",
  );
  const f1JazzBar = room(
    "bar",
    "1F 香槟爵士主吧",
    1600, 440, 640, 410,
    [door("W", 120, 160)],
    [win("E", 60, 290)],
    [
      item("fs-peace-chandelier", 360, 205, 0, { mountCeiling: true }),
      item("fs-grand-bar", 360, 165, 0),
      item("pub-dutyfree", 575, 205, 270),
      ...[240, 320, 400, 480].map((x) => item("seat-bar-stool", x, 315, 180)),
      item("res-plant", 560, 65, 0),
    ],
    [], "#382822", "#523B30",
  );
  const f1DutyFree = room(
    "shop_lux",
    "1F 名表免税奢侈品廊",
    1600, 850, 640, 410,
    [door("W", 120, 160)],
    [win("E", 60, 290), win("S", 80, 480)],
    [
      item("pub-ceiling-grid", 340, 205, 0, { mountCeiling: true }),
      item("pub-vitrine", 340, 115, 0),
      item("pub-vitrine", 340, 295, 0),
      item("pub-dutyfree", 575, 205, 270),
      item("pub-cashier", 480, 350, 180),
      item("res-plant", 565, 65, 0),
    ],
    [], "#34302E", "#E6DCCB",
  );
  const f1Stair = stairAt(990, 0, 260, 440, "S");

  // 2F
  const f2Gallery = room(
    "hallway",
    "2F 二层贵宾回廊",
    640, 440, 960, 820,
    [door("W", 320, 180), door("E", 140, 160), door("E", 520, 160), door("N", 400, 160)],
    [win("S", 80, 800)],
    [
      item("fs-peace-chandelier", 480, 410, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 240, 410, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 720, 410, 90, { mountCeiling: true }),
      item("pub-slot-bank", 480, 150, 0),
      item("pub-vitrine", 300, 560, 0),
      item("pub-vitrine", 660, 560, 0),
      item("pub-airport-bench", 480, 710, 180),
      item("res-plant", 150, 110, 0),
      item("res-plant", 810, 110, 0),
    ],
    [], "#4D1E24", "#D8C5A0",
  );
  const f2VipSalon = room(
    "vip_salon",
    "2F VIP 贵宾厅 (高额百家乐)",
    0, 440, 640, 820,
    [door("E", 320, 180)],
    [win("W", 100, 620)],
    [
      item("fs-peace-chandelier", 300, 410, 0, { mountCeiling: true }),
      item("pub-baccarat", 230, 180, 0),
      item("pub-roulette", 230, 420, 0),
      item("fs-billiards", 260, 660, 0),
      item("pub-dutyfree", 55, 410, 90),
      item("res-sofa", 470, 680, 180),
    ],
    [], "#3A171C", "#58282C",
  );
  const f2CigarBar = room(
    "cigar",
    "2F 私人雪茄威士忌吧",
    1600, 440, 640, 410,
    [door("W", 120, 160)],
    [win("E", 60, 290)],
    [
      item("pub-ceiling-grid", 340, 205, 0, { mountCeiling: true }),
      item("fs-grand-bar", 360, 175, 0),
      item("pub-dutyfree", 575, 205, 270),
      item("res-sofa", 360, 330, 180),
      item("res-plant", 560, 65, 0),
    ],
    [], "#36251E", "#4E382E",
  );
  const f2Michelin = room(
    "dining",
    "2F 米其林粤菜包厢",
    1600, 850, 640, 410,
    [door("W", 120, 160)],
    [win("E", 60, 290), win("S", 80, 480)],
    [
      item("fs-peace-chandelier", 360, 205, 0, { mountCeiling: true }),
      item("res-dining", 360, 205, 0),
      ...[285, 360, 435].flatMap((x) => [item("res-seat", x, 115, 180), item("res-seat", x, 295, 0)]),
      item("pub-dutyfree", 575, 205, 270),
    ],
    [], "#523A2A", "#E6DAC5",
  );
  const f2Stair = stairAt(990, 0, 260, 440, "S");

  return {
    ...base,
    id: "set_casino",
    sourceId: "flagship-casino-v2",
    name: "澳门威尼斯人 / 永利旗舰娱乐场 (2层8厅)",
    badge: "2F 旗舰娱乐场 · 8 厅",
    subtitle: "2 层 8 空间 · 鎏金百家乐/轮盘赌桌 · 霓虹老虎机排 · 香槟爵士吧 · 免税奢侈品廊",
    areaSqm: 640,
    exterior: { ...base.exterior, facadeSystem: "curtain-wall", hasRooftop: true, rooftopGlassRailing: true },
    floors: [
      [f1Atrium, f1MainFloor, f1JazzBar, f1DutyFree, f1Stair],
      [f2Gallery, f2VipSalon, f2CigarBar, f2Michelin, f2Stair],
    ],
  };
}

/**
 * 6. 深圳之眼 · 超级地铁枢纽 (2 层 · 7 站厅与商业区 · 540㎡)
 */
export function createFlagshipMetroShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const f1Concourse = room(
    "living",
    "1F 地铁闸机换乘大厅",
    560, 420, 1120, 760,
    [door("S", 460, 200), door("W", 140, 150), door("W", 500, 150), door("E", 280, 160), door("N", 480, 160)],
    [win("S", 60, 360), win("S", 700, 360)],
    [
      item("pub-ceiling-grid", 320, 380, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 800, 380, 90, { mountCeiling: true }),
      item("pub-transit-gates", 340, 240, 0),
      item("pub-transit-gates", 780, 240, 0),
      item("pub-security", 340, 520, 0),
      item("pub-security", 780, 520, 0),
      item("pub-fids", 560, 35, 0, { elevationY: 115 }),
      item("pub-mall-kiosk", 210, 670, 0),
      item("pub-mall-kiosk", 910, 670, 0),
    ],
    [], "#CFD5DC", "#EAEEF2",
  );
  const f1Convenience = room(
    "shop_conv",
    "1F 站内 24H 便利店",
    0, 420, 560, 380,
    [door("E", 120, 150)],
    [win("W", 60, 260)],
    [
      item("pub-ceiling-grid", 280, 190, 0, { mountCeiling: true }),
      item("pub-dutyfree", 220, 50, 0),
      item("pub-dutyfree", 55, 190, 90),
      item("pub-vitrine", 230, 190, 0),
      item("pub-cashier", 220, 325, 180),
    ],
    [], "#D8DCE2", "#F2F4F7",
  );
  const f1Coffee = room(
    "shop_cafe",
    "1F 站内快闪咖啡店",
    0, 800, 560, 380,
    [door("E", 120, 150)],
    [win("W", 60, 260), win("S", 80, 400)],
    [
      item("pub-ceiling-grid", 280, 190, 0, { mountCeiling: true }),
      item("pub-cashier", 220, 70, 0),
      item("fs-roaster", 120, 265, 0),
      item("dining-marble-round", 320, 275, 0),
      item("res-seat", 245, 275, 90),
      item("res-seat", 395, 275, 270),
    ],
    [], "#B89A78", "#EAE2D5",
  );
  const f1Service = room(
    "service",
    "1F 地铁客服与文创中心",
    1680, 420, 520, 760,
    [door("W", 280, 160)],
    [win("E", 100, 560), win("S", 80, 360)],
    [
      item("pub-ceiling-grid", 260, 380, 90, { mountCeiling: true }),
      item("pub-triage", 310, 190, 0),
      item("pub-fids", 310, 40, 0, { elevationY: 110 }),
      item("pub-mall-kiosk", 310, 560, 0),
      item("pub-vitrine", 310, 680, 0),
      item("pub-airport-bench", 455, 380, 270),
    ],
    [], "#CFD5DC", "#EAEEF2",
  );
  const f1Stair = stairAt(1000, 0, 260, 420, "S");

  // 2F
  const f2Platform = room(
    "hallway",
    "2F 高架站台候车厅",
    560, 420, 1120, 760,
    [door("W", 280, 160), door("E", 280, 160), door("N", 480, 160)],
    [win("S", 80, 960)],
    [
      item("pub-ceiling-grid", 320, 380, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 800, 380, 90, { mountCeiling: true }),
      item("pub-fids", 320, 35, 0, { elevationY: 115 }),
      item("pub-fids", 800, 35, 0, { elevationY: 115 }),
      item("pub-airport-bench", 340, 250, 0),
      item("pub-airport-bench", 780, 250, 0),
      item("pub-airport-bench", 340, 520, 180),
      item("pub-airport-bench", 780, 520, 180),
      item("pub-mall-kiosk", 560, 380, 0),
      item("pub-luggage", 220, 660, 0),
    ],
    [], "#C8D0D8", "#E6ECF2",
  );
  const f2BookGallery = room(
    "shop_book",
    "2F 站台书报商业廊",
    0, 420, 560, 760,
    [door("E", 280, 160)],
    [win("W", 100, 560), win("S", 80, 400)],
    [
      item("pub-ceiling-grid", 280, 380, 90, { mountCeiling: true }),
      item("pub-bookstore", 240, 50, 0),
      item("pub-bookstore", 55, 240, 90),
      item("pub-bookstore", 55, 560, 90),
      item("pub-cashier", 260, 665, 180),
      item("pub-airport-bench", 260, 240, 0),
    ],
    [], "#CBB99F", "#EFEAE0",
  );
  const f2Control = room(
    "control",
    "2F 枢纽调度控制室",
    1680, 420, 520, 760,
    [door("W", 280, 160)],
    [win("E", 100, 560)],
    [
      item("pub-ceiling-grid", 260, 380, 90, { mountCeiling: true }),
      item("pub-fids", 310, 40, 0, { elevationY: 110 }),
      item("pub-fids", 310, 720, 180, { elevationY: 110 }),
      item("pub-triage", 310, 210, 0),
      item("pub-triage", 310, 560, 180),
    ],
    [], "#28303B", "#3A4454",
  );
  const f2Stair = stairAt(1000, 0, 260, 420, "S");

  return {
    ...base,
    id: "set_metro",
    sourceId: "flagship-metro-v2",
    name: "深圳之眼 · 超级地铁枢纽 (2层7区)",
    badge: "2F 地铁枢纽 · 7 区",
    subtitle: "2 层 7 功能区 · 四通道自动闸机 · 安检通道 · 列车动态 LED 大屏 · 站内商业与调度室",
    areaSqm: 540,
    exterior: { ...base.exterior, facadeSystem: "curtain-wall", hasRooftop: true, rooftopGlassRailing: true },
    floors: [
      [f1Concourse, f1Convenience, f1Coffee, f1Service, f1Stair],
      [f2Platform, f2BookGallery, f2Control, f2Stair],
    ],
  };
}

/**
 * 7. 深圳北站 / 西九龙 · 高铁枢纽站 (2 层 · 8 候车与商业区 · 680㎡)
 */
export function createFlagshipHsrShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const f1Entry = room(
    "living",
    "1F 进站安检与检票厅",
    600, 440, 1200, 820,
    [door("S", 500, 220), door("W", 160, 160), door("W", 540, 160), door("E", 320, 180), door("N", 510, 180)],
    [win("S", 60, 400), win("S", 760, 400)],
    [
      item("pub-ceiling-grid", 320, 410, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 600, 410, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 880, 410, 90, { mountCeiling: true }),
      item("pub-transit-gates", 340, 230, 0),
      item("pub-transit-gates", 860, 230, 0),
      item("pub-security", 340, 540, 0),
      item("pub-security", 860, 540, 0),
      item("pub-fids", 600, 35, 0, { elevationY: 115 }),
      item("pub-luggage", 220, 720, 0),
      item("pub-luggage", 980, 720, 0),
      item("pub-mall-kiosk", 600, 400, 0),
    ],
    [], "#D2D8E0", "#EDF1F5",
  );
  const f1Diner = room(
    "dining",
    "1F 站内粤菜快餐厅",
    0, 440, 600, 410,
    [door("E", 140, 160)],
    [win("W", 60, 290)],
    [
      item("pub-ceiling-grid", 300, 205, 0, { mountCeiling: true }),
      item("fs-sbux-bar", 260, 90, 0),
      item("dining-marble-round", 150, 290, 0),
      item("res-seat", 80, 290, 90),
      item("res-seat", 220, 290, 270),
      item("dining-marble-round", 355, 290, 0),
      item("res-seat", 355, 220, 180),
      item("res-seat", 355, 360, 0),
    ],
    [], "#C8B69E", "#EFEAE2",
  );
  const f1Souvenir = room(
    "shop_gift",
    "1F 湾区特产手信店",
    0, 850, 600, 410,
    [door("E", 140, 160)],
    [win("W", 60, 290), win("S", 80, 440)],
    [
      item("pub-ceiling-grid", 300, 205, 0, { mountCeiling: true }),
      item("pub-dutyfree", 240, 50, 0),
      item("pub-dutyfree", 55, 205, 90),
      item("pub-vitrine", 240, 205, 0),
      item("pub-cashier", 240, 350, 180),
    ],
    [], "#D8CFC2", "#F1ECE4",
  );
  const f1Store = room(
    "shop_store",
    "1F 高铁文创便利店",
    1800, 440, 560, 820,
    [door("W", 320, 180)],
    [win("E", 100, 620), win("S", 80, 400)],
    [
      item("pub-ceiling-grid", 280, 410, 90, { mountCeiling: true }),
      item("pub-bookstore", 330, 50, 0),
      item("pub-dutyfree", 500, 240, 270),
      item("pub-dutyfree", 500, 580, 270),
      item("pub-vitrine", 320, 220, 0),
      item("pub-cashier", 320, 690, 180),
    ],
    [], "#D4D8DF", "#EFF2F6",
  );
  const f1Stair = stairAt(1080, 0, 260, 440, "S");

  // 2F
  const f2Waiting = room(
    "hallway",
    "2F 高架候车大厅 (A1–B12检票口)",
    600, 440, 1200, 820,
    [door("W", 320, 180), door("E", 320, 180), door("N", 510, 180)],
    [win("S", 80, 1040)],
    [
      item("pub-ceiling-grid", 320, 410, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 600, 410, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 880, 410, 90, { mountCeiling: true }),
      item("pub-checkin", 320, 190, 0),
      item("pub-checkin", 880, 190, 0),
      item("pub-fids", 600, 35, 0, { elevationY: 115 }),
      item("pub-airport-bench", 340, 350, 0),
      item("pub-airport-bench", 860, 350, 0),
      item("pub-airport-bench", 340, 530, 0),
      item("pub-airport-bench", 860, 530, 0),
      item("pub-airport-bench", 600, 710, 180),
      item("pub-luggage", 200, 710, 0),
      item("pub-luggage", 1000, 710, 0),
    ],
    [], "#CDD4DC", "#E9EEF3",
  );
  const f2VipLounge = room(
    "vip_lounge",
    "2F 商务座 VIP 贵宾厅",
    0, 440, 600, 820,
    [door("E", 320, 180)],
    [win("W", 100, 620), win("S", 80, 440)],
    [
      item("fs-peace-chandelier", 280, 410, 0, { mountCeiling: true }),
      item("fs-grand-bar", 280, 160, 0),
      item("pub-fids", 280, 35, 0, { elevationY: 115 }),
      item("res-rug", 250, 520, 0),
      item("res-sofa", 250, 420, 0),
      item("res-stone-table", 250, 535, 0),
      item("pub-airport-bench", 250, 710, 180),
    ],
    [], "#383430", "#EAE4DA",
  );
  const f2BookCafe = room(
    "cafe",
    "2F 候车咖啡书吧",
    1800, 440, 560, 820,
    [door("W", 320, 180)],
    [win("E", 100, 620), win("S", 80, 400)],
    [
      item("pub-ceiling-grid", 280, 410, 90, { mountCeiling: true }),
      item("fs-sbux-bar", 310, 120, 0),
      item("pub-bookstore", 500, 420, 270),
      item("dining-marble-round", 320, 330, 0),
      item("res-seat", 245, 330, 90),
      item("dining-marble-round", 320, 620, 0),
      item("res-seat", 245, 620, 90),
      item("res-seat", 395, 620, 270),
    ],
    [], "#B69978", "#EAE2D5",
  );
  const f2Stair = stairAt(1080, 0, 260, 440, "S");

  return {
    ...base,
    id: "set_hsr",
    sourceId: "flagship-hsr-v2",
    name: "深圳北站 / 西九龙 · 高铁枢纽 (2层8区)",
    badge: "2F 高铁枢纽 · 8 区",
    subtitle: "2 层 8 功能区 · 高铁安检与闸机 · 检票口服务岛 · 车次 LED 大屏 · 候车连排椅 · 商务座贵宾厅",
    areaSqm: 680,
    exterior: { ...base.exterior, facadeSystem: "curtain-wall", hasRooftop: true, rooftopGlassRailing: true },
    floors: [
      [f1Entry, f1Diner, f1Souvenir, f1Store, f1Stair],
      [f2Waiting, f2VipLounge, f2BookCafe, f2Stair],
    ],
  };
}

/**
 * 8. 宝安国际机场 T3 · 大飞鱼国际航站楼 (2 层 · 9 值机/免税/头等舱/登机区 · 760㎡)
 */
export function createFlagshipAirportShowcase(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const f1CheckIn = room(
    "living",
    "1F 国际值机与安检出发大厅",
    620, 460, 1240, 860,
    [door("S", 510, 220), door("W", 160, 160), door("W", 560, 160), door("E", 160, 160), door("E", 560, 160), door("N", 530, 180)],
    [win("S", 60, 410), win("S", 770, 410)],
    [
      item("pub-ceiling-grid", 320, 430, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 620, 430, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 920, 430, 90, { mountCeiling: true }),
      // Dual Check-In Islands with baggage belts & illuminated airline signage
      item("pub-checkin", 370, 230, 0),
      item("pub-checkin", 870, 230, 0),
      // Security checkpoint lanes
      item("pub-security", 370, 560, 0),
      item("pub-security", 870, 560, 0),
      // Wide hanging FIDS flight info display boards
      item("pub-fids", 620, 35, 0, { elevationY: 115 }),
      // Luggage trolleys & terminal directory totems
      item("pub-luggage", 210, 740, 0),
      item("pub-luggage", 1030, 740, 0),
      item("pub-mall-kiosk", 620, 410, 0),
      item("res-plant", 150, 95, 0),
      item("res-plant", 1090, 95, 0),
    ],
    [], "#D8DCE2", "#EEF2F6",
  );
  const f1DutyFreeBeauty = room(
    "df_beauty",
    "1F 国际香化酒水免税店",
    0, 460, 620, 430,
    [door("E", 140, 160)],
    [win("W", 60, 310)],
    [
      item("pub-ceiling-grid", 310, 215, 0, { mountCeiling: true }),
      item("pub-cosmetics", 260, 215, 0),
      item("pub-dutyfree", 260, 50, 0),
      item("pub-dutyfree", 55, 215, 90),
      item("pub-cashier", 250, 365, 180),
    ],
    [], "#E2D8CE", "#F5EFE8",
  );
  const f1DutyFreeLux = room(
    "df_lux",
    "1F 奢侈品名表免税店",
    0, 890, 620, 430,
    [door("E", 140, 160)],
    [win("W", 60, 310), win("S", 80, 460)],
    [
      item("pub-ceiling-grid", 310, 215, 0, { mountCeiling: true }),
      item("pub-vitrine", 210, 130, 0),
      item("pub-vitrine", 210, 295, 0),
      item("pub-fashion-rack", 415, 95, 0),
      item("pub-cashier", 415, 360, 180),
      item("pub-dutyfree", 55, 215, 90),
    ],
    [], "#302D2B", "#E8E0D2",
  );
  const f1Starbucks = room(
    "shop_cafe",
    "1F 出发层星巴克臻选",
    1860, 460, 620, 430,
    [door("W", 140, 160)],
    [win("E", 60, 310)],
    [
      item("pub-ceiling-grid", 310, 215, 0, { mountCeiling: true }),
      item("fs-sbux-bar", 360, 100, 0),
      ...[240, 320, 400, 480].map((x) => item("seat-bar-stool", x, 215, 180)),
      item("fs-roaster", 500, 325, 0),
      item("dining-marble-round", 310, 325, 0),
      item("res-seat", 235, 325, 90),
    ],
    [], "#AA8A66", "#EAE2D5",
  );
  const f1InfoCenter = room(
    "shop_info",
    "1F 航司贵宾值机服务中心",
    1860, 890, 620, 430,
    [door("W", 140, 160)],
    [win("E", 60, 310), win("S", 80, 460)],
    [
      item("pub-ceiling-grid", 310, 215, 0, { mountCeiling: true }),
      item("pub-triage", 360, 110, 0),
      item("pub-airport-bench", 360, 285, 0),
      item("pub-fids", 575, 215, 270, { elevationY: 105 }),
      item("pub-luggage", 510, 355, 0),
    ],
    [], "#D2D8E0", "#EDF1F5",
  );
  const f1Stair = stairAt(1110, 0, 260, 460, "S");

  // 2F (The flagship International Boarding Concourse!)
  const f2Gates = room(
    "hallway",
    "2F 国际登机口长廊 (Gate A01–A18)",
    620, 460, 1240, 860,
    [door("W", 160, 160), door("W", 560, 160), door("E", 160, 160), door("E", 560, 160), door("N", 530, 180)],
    [win("S", 80, 1080)],
    [
      item("pub-ceiling-grid", 320, 430, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 620, 430, 90, { mountCeiling: true }),
      item("pub-ceiling-grid", 920, 430, 90, { mountCeiling: true }),
      // Dual Boarding Gate Desks (A01 / A08) with overhead backlit signage
      item("pub-checkin", 340, 195, 0),
      item("pub-checkin", 900, 195, 0),
      // Wide FIDS Flight Information Board
      item("pub-fids", 620, 35, 0, { elevationY: 115 }),
      // Dense 6x 4-seat stainless-steel & leather airport gate seating rows (24 seats!)
      item("pub-airport-bench", 360, 370, 0),
      item("pub-airport-bench", 880, 370, 0),
      item("pub-airport-bench", 360, 540, 0),
      item("pub-airport-bench", 880, 540, 0),
      item("pub-airport-bench", 360, 720, 180),
      item("pub-airport-bench", 880, 720, 180),
      // Terminal Directory Totems & Luggage Trolleys
      item("pub-mall-kiosk", 620, 455, 0),
      item("pub-luggage", 620, 680, 0),
      item("res-plant", 150, 95, 0),
      item("res-plant", 1090, 95, 0),
    ],
    [], "#CFD6DE", "#E9EEF4",
  );
  const f2FirstClass = room(
    "vip_lounge",
    "2F 头等舱 / 商务舱贵宾休息室",
    0, 460, 620, 430,
    [door("E", 140, 160)],
    [win("W", 60, 310)],
    [
      item("fs-peace-chandelier", 280, 215, 0, { mountCeiling: true }),
      item("fs-grand-bar", 260, 115, 0),
      item("res-rug", 250, 305, 0),
      item("res-sofa", 250, 350, 180),
      item("res-stone-table", 250, 255, 0),
      item("pub-fids", 55, 215, 90, { elevationY: 105 }),
    ],
    [], "#38342E", "#EAE3D8",
  );
  const f2QuietRead = room(
    "study",
    "2F 候机静谧阅读区",
    0, 890, 620, 430,
    [door("E", 140, 160)],
    [win("W", 60, 310), win("S", 80, 460)],
    [
      item("pub-ceiling-grid", 310, 215, 0, { mountCeiling: true }),
      item("pub-bookstore", 240, 50, 0),
      item("pub-bookstore", 55, 215, 90),
      item("pub-school-desk", 260, 220, 0),
      item("pub-airport-bench", 260, 355, 180),
    ],
    [], "#C5B49A", "#EFEAE0",
  );
  const f2ViewDining = room(
    "dining",
    "2F 航站楼停机坪观景餐厅",
    1860, 460, 620, 860,
    [door("W", 160, 160), door("W", 560, 160)],
    [win("E", 100, 660), win("S", 80, 460)],
    [
      item("pub-ceiling-grid", 310, 230, 0, { mountCeiling: true }),
      item("pub-ceiling-grid", 310, 620, 0, { mountCeiling: true }),
      item("fs-sbux-bar", 360, 100, 0),
      item("dining-marble-round", 350, 310, 0),
      item("res-seat", 275, 310, 90),
      item("res-seat", 425, 310, 270),
      item("dining-marble-round", 350, 550, 0),
      item("res-seat", 275, 550, 90),
      item("res-seat", 425, 550, 270),
      item("dining-marble-round", 350, 740, 0),
      item("res-seat", 275, 740, 90),
      item("res-seat", 425, 740, 270),
    ],
    [], "#B89D7E", "#EAE3D7",
  );
  const f2Stair = stairAt(1110, 0, 260, 460, "S");

  return {
    ...base,
    id: "set_airport",
    sourceId: "flagship-airport-v2",
    name: "宝安国际机场 T3 · 大飞鱼航站楼 (2层9区)",
    badge: "2F 国际航站楼 · 9 区",
    subtitle: "2 层 9 空间 · 值机岛与安检线 · 航班动态大屏 · 国际免税店 · 头等舱贵宾室 · 24座登机长廊",
    areaSqm: 760,
    exterior: { ...base.exterior, facadeSystem: "curtain-wall", hasRooftop: true, rooftopGlassRailing: true },
    floors: [
      [f1CheckIn, f1DutyFreeBeauty, f1DutyFreeLux, f1Starbucks, f1InfoCenter, f1Stair],
      [f2Gates, f2FirstClass, f2QuietRead, f2ViewDining, f2Stair],
    ],
  };
}
