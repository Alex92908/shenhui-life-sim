import type { ZhuyahomeCatalogItem, ZhuyahomePlacedItem, ZhuyahomeRoom, ZhuyahomeShowcase } from "./zhuyahomeShowcases";

type Catalog = Record<string, ZhuyahomeCatalogItem>;
type Door = ZhuyahomeRoom["doors"][number];
type Window = ZhuyahomeRoom["windows"][number];

const door = (wall: Door["wall"], pos: number, len = 140, style = "open"): Door =>
  ({ wall, pos, len, h: 245, style });
const win = (wall: Window["wall"], pos: number, len: number, sill = 25): Window =>
  ({ wall, pos, len, sill, h: 270 - sill });
const item = (furnitureId: string, x: number, z: number, rotation = 0, extra: Partial<ZhuyahomePlacedItem> = {}): ZhuyahomePlacedItem =>
  ({ furnitureId, x, z, rotation, ...extra });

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
  floorColor = "#C8A882",
  wallColor = "#E8E1D5",
): ZhuyahomeRoom {
  return { id, name, x, y, w, d, poly: null, doors, windows, items, hiddenWalls, floorColor, wallColor };
}

/** Register the 8 custom Blender Draco GLB flagship venue centerpieces. */
export function flagshipVenueCatalog(base: Catalog): Catalog {
  const specs: [string, string, string, string, number, number, number, string?][] = [
    ["fs-sbux-bar", "counter-bar-wood", "星巴克臻选胡桃木咖啡吧台", "flagship_starbucks_bar", 4.8, 1.35, 1.35, "counter"],
    ["fs-roaster", "decor-plant", "臻选铜制咖啡烘焙机", "flagship_coffee_roaster", 1.8, 1.8, 2.35, "decor"],
    ["fs-peace-chandelier", "lamp-pendant-modern", "和平饭店三层 Art Deco 水晶大吊灯", "flagship_peace_chandelier", 2.6, 2.6, 1.05, "ceiling_light"],
    ["fs-jazz-stage", "sofa-modular-green", "和平饭店爵士乐队演出舞台", "flagship_jazz_stage", 4.2, 2.6, 2.15, "decor"],
    ["fs-grand-bar", "counter-bar-wood", "360° 透光玛瑙旗舰中岛酒吧台", "flagship_grand_bar_island", 5.2, 2.4, 2.45, "counter"],
    ["fs-exec-table", "dining-oak-rect", "跨国总部董事局胡桃木长桌", "flagship_exec_boardroom_table", 5.4, 1.95, 0.78, "table"],
    ["fs-billiards", "dining-oak-rect", "富豪会所美式祖母绿台球桌", "flagship_villa_bar_billiards", 2.65, 1.48, 0.84, "table"],
    ["fs-cinema-wall", "tvunit-walnut", "120 吋私人影院与 Hi-Fi 背景墙", "flagship_villa_cinema_wall", 3.6, 0.55, 2.45, "decor"],
  ];
  const fallback = Object.values(base)[0]!;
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
      rotY: 0,
      preRotX: 0,
      preRotZ: 0,
      yOffset: 0,
      selfLit: false,
      glbUrl: `/models/world/interiors/blender-designed/${file}.glb`,
    }];
  })) as Catalog;
}

/** 1. Starbucks Reserve Roastery Flagship Cafe (星巴克臻选烘焙工坊 · 旗舰店, 235㎡) */
export function createStarbucksFlagshipCafe(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const hall = room(
    "living",
    "星巴克臻选烘焙大厅",
    0,
    0,
    1600,
    1100,
    [door("S", 700, 200, "open"), door("N", 1320, 130, "wood_panel")],
    [win("S", 80, 560), win("S", 960, 560), win("W", 120, 860), win("E", 120, 860)],
    [
      // Hero Starbucks Reserve Walnut & Brass Coffee Bar (back-center)
      item("fs-sbux-bar", 820, 240, 0),
      ...[620, 700, 780, 860, 940, 1020].map((x) => item("seat-bar-stool", x, 375, 180)),
      item("res-linear-pendant", 720, 240, 0, { mountCeiling: true }),
      item("res-linear-pendant", 920, 240, 0, { mountCeiling: true }),
      // Signature Copper Coffee Roaster Atrium (west-center)
      item("fs-roaster", 290, 320, 0),
      item("res-wine", 1320, 95, 0), // Reserve Bean & Tumbler Merch Wall
      // Warm Oak Communal Work Table (center)
      item("res-dining", 800, 660, 0),
      ...[700, 800, 900].flatMap((x) => [item("res-seat", x, 565, 180), item("res-seat", x, 755, 0)]),
      item("res-linear-pendant", 800, 660, 0, { mountCeiling: true }),
      // Cozy Leather Armchair & Sofa Reading Lounge (west-south)
      item("res-rug", 290, 790, 0),
      item("res-sofa", 290, 650, 0),
      item("res-stone-table", 290, 790, 0),
      item("res-chair", 130, 820, 90),
      item("res-chair", 450, 820, 270),
      item("res-reading-light", 110, 660, 0),
      // Window-side Marble Cafe Sets (east wing)
      item("dining-marble-round", 1340, 460, 0),
      item("res-seat", 1245, 460, 90),
      item("res-seat", 1435, 460, 270),
      item("dining-marble-round", 1340, 780, 0),
      item("res-seat", 1245, 780, 90),
      item("res-seat", 1435, 780, 270),
      // Greenery & Ambient Artwork
      item("res-plant", 95, 110, 0),
      item("res-plant", 1505, 110, 0),
      item("res-plant", 1505, 990, 0),
      item("res-plant", 95, 990, 0),
      item("res-art-ochre", 1588, 620, 270, { elevationY: 135 }),
    ],
    [],
    "#9E7B58",
    "#E5DDD0",
  );
  const backroom = room(
    "kitchen",
    "咖啡豆烘焙与备餐间",
    1150,
    -320,
    450,
    320,
    [door("S", 170, 130, "wood_panel")],
    [win("N", 80, 280, 100)],
    [
      item("res-kitchen", 225, 50, 0),
      item("res-shelf", 60, 180, 90),
    ],
    [],
    "#D9D5CE",
    "#EAE6DF",
  );
  const patio = room(
    "hallway",
    "星巴克阳光露天外摆区",
    0,
    1100,
    1600,
    320,
    [],
    [],
    [
      item("dining-marble-round", 280, 160, 0),
      item("res-seat", 190, 160, 90),
      item("res-seat", 370, 160, 270),
      item("dining-marble-round", 1280, 160, 0),
      item("res-seat", 1190, 160, 90),
      item("res-seat", 1370, 160, 270),
      item("res-plant", 90, 240, 0),
      item("res-plant", 1510, 240, 0),
    ],
    ["S", "E", "W"],
    "#C8C2B8",
    "#E5DDD0",
  );
  patio.exteriorStyle = "open";
  return {
    ...base,
    name: "星巴克臻选烘焙工坊 · 旗舰店",
    badge: "星巴克臻选 · 烘焙工坊",
    subtitle: "铜制咖啡烘焙机 · 4.8m 臻选手冲吧台 · 共享长桌与阳光外摆",
    areaSqm: 235,
    exterior: {
      ...base.exterior,
      wallColor: "#2F3A32",
      roofSlabColor: "#3D342D",
      windowFrameColor: "#24221F",
      roofOverhang: 0.45,
      woodSoffit: true,
    },
    floors: [[hall, backroom, patio]],
  };
}

/** 2. Shanghai Peace Hotel Art Deco Grand Dining Hall (和平饭店 · 爵士大餐厅, 420㎡) */
export function createPeaceHotelRestaurant(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const grandHall = room(
    "living",
    "和平饭店 · 华懋爵士宴会大厅",
    0,
    460,
    2600,
    1200,
    [door("S", 1200, 220, "open"), door("N", 360, 160, "open"), door("N", 1240, 160, "open"), door("N", 2040, 160, "open")],
    [win("S", 120, 960), win("S", 1520, 960), win("W", 140, 920), win("E", 140, 920)],
    [
      // Iconic Peace Hotel Live Jazz Band Stage + Grand Piano (west focal end)
      item("fs-jazz-stage", 260, 600, 90),
      item("res-piano", 560, 260, 180),
      // 3 Grand Art Deco Sunburst Chandeliers along the central promenade
      item("fs-peace-chandelier", 760, 600, 0, { mountCeiling: true }),
      item("fs-peace-chandelier", 1360, 600, 0, { mountCeiling: true }),
      item("fs-peace-chandelier", 1960, 600, 0, { mountCeiling: true }),
      // Twin Illuminated Wine Cellar Cabinets flanking VIP entrance
      item("res-wine", 920, 75, 0),
      item("res-wine", 1680, 75, 0),
      // Grand Marble Banquet Round Tables (north & south rows, wide 3m central promenade)
      ...[980, 1400, 1820, 2220].flatMap((tx) => [
        item("dining-marble-round", tx, 310, 0),
        item("res-seat", tx - 105, 310, 90),
        item("res-seat", tx + 105, 310, 270),
        item("res-seat", tx, 205, 180),
        item("res-seat", tx, 415, 0),
        item("dining-marble-round", tx, 890, 0),
        item("res-seat", tx - 105, 890, 90),
        item("res-seat", tx + 105, 890, 270),
        item("res-seat", tx, 785, 180),
        item("res-seat", tx, 995, 0),
      ]),
      // 2 Plush Art Deco Oxblood Booths along East Wall with clear aisle
      item("seat-diner-booth", 2520, 640, 270),
      item("seat-diner-booth", 2520, 960, 270),
      // Reception & Host Concierge Desk near South Entrance
      item("res-console", 1030, 1080, 180),
      item("res-vase", 1030, 1080, 0, { elevationY: 61 }),
      // Lush Palm/Monstera Planters
      item("res-plant", 100, 100, 0),
      item("res-plant", 100, 1100, 0),
      item("res-plant", 2500, 100, 0),
      item("res-plant", 2260, 1100, 0),
    ],
    [],
    "#4B3D32",
    "#DFD3BC",
  );
  const kitchen = room(
    "kitchen",
    "主厨法餐与本帮明档后厨",
    0,
    0,
    880,
    460,
    [door("S", 360, 160, "open")],
    [win("N", 120, 640, 100)],
    [
      item("res-kitchen", 260, 55, 0),
      item("res-kitchen", 620, 55, 0),
      item("res-island", 440, 250, 0),
      item("res-linear-pendant", 440, 250, 0, { mountCeiling: true }),
    ],
    [],
    "#D6D2CB",
    "#ECE7DE",
  );
  const vip1 = room(
    "dining",
    "九国套房 · 翡翠私宴包间",
    880,
    0,
    860,
    460,
    [door("S", 360, 160, "open")],
    [win("N", 140, 580)],
    [
      item("res-dining", 430, 230, 0),
      ...[330, 430, 530].flatMap((x) => [item("res-seat", x, 135, 180), item("res-seat", x, 325, 0)]),
      item("decor-dinnerware", 430, 230, 0, { elevationY: 78 }),
      item("fs-peace-chandelier", 430, 230, 0, { mountCeiling: true }),
      item("res-wine", 790, 230, 270),
      item("res-art-ochre", 22, 230, 90, { elevationY: 130 }),
    ],
    [],
    "#574537",
    "#E3D7C3",
  );
  const vip2 = room(
    "study",
    "外滩金厅 · 总统私宴厅",
    1740,
    0,
    860,
    460,
    [door("S", 300, 160, "open")],
    [win("N", 140, 580)],
    [
      item("res-dining", 430, 230, 0),
      ...[330, 430, 530].flatMap((x) => [item("res-seat", x, 135, 180), item("res-seat", x, 325, 0)]),
      item("decor-dinnerware", 430, 230, 0, { elevationY: 78 }),
      item("fs-peace-chandelier", 430, 230, 0, { mountCeiling: true }),
      item("res-fireplace", 825, 230, 270),
      item("res-plant", 90, 90, 0),
    ],
    [],
    "#574537",
    "#E3D7C3",
  );
  return {
    ...base,
    name: "和平饭店 · Art Deco 爵士大餐厅",
    badge: "和平饭店 · 传世 Art Deco",
    subtitle: "三盏传世水晶吊灯 · 老爵士乐队舞台与三角钢琴 · 双私宴金厅",
    areaSqm: 420,
    exterior: {
      ...base.exterior,
      wallColor: "#C8BDA9",
      roofSlabColor: "#5C4B3B",
      windowFrameColor: "#3D3127",
      roofOverhang: 0.44,
      parapetHeight: 0.30,
    },
    floors: [[grandHall, kitchen, vip1, vip2]],
  };
}

/** 3. Grand Flagship Whisky & Jazz Cocktail Bar (外滩九号 · 旗舰威士忌爵士酒吧, 240㎡) */
export function createGrandFlagshipBar(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const mainLounge = room(
    "living",
    "外滩九号 · 360° 威士忌中岛主厅",
    0,
    0,
    1800,
    1000,
    [door("S", 800, 200, "open"), door("E", 420, 180, "open")],
    [win("S", 100, 620), win("S", 1080, 620), win("W", 120, 760)],
    [
      // Hero 5.2m 360-degree Backlit Onyx & Brass Island Bar
      item("fs-grand-bar", 900, 480, 0),
      ...[700, 800, 900, 1000, 1100].flatMap((x) => [
        item("seat-bar-stool", x, 315, 0),
        item("seat-bar-stool", x, 645, 180),
      ]),
      // Live Jazz Band Stage (west wall)
      item("fs-jazz-stage", 220, 490, 90),
      // Twin Illuminated Whisky Cellar Walls (north wall)
      item("res-wine", 620, 75, 0),
      item("res-wine", 1180, 75, 0),
      // Art Deco Chandeliers
      item("fs-peace-chandelier", 560, 480, 0, { mountCeiling: true }),
      item("fs-peace-chandelier", 1240, 480, 0, { mountCeiling: true }),
      // 4 Plush Oxblood VIP Booths along North & South flanks
      item("seat-diner-booth", 1580, 220, 270),
      item("seat-diner-booth", 1580, 760, 270),
      item("res-sofa", 420, 860, 180),
      item("res-stone-table", 420, 740, 0),
      item("res-sofa", 1360, 860, 180),
      item("res-stone-table", 1360, 740, 0),
      item("res-plant", 90, 90, 0),
      item("res-plant", 90, 910, 0),
    ],
    [],
    "#332924",
    "#473B34",
  );
  const vipClub = room(
    "dining",
    "雪茄台球 VIP 私密沙龙",
    1800,
    0,
    600,
    1000,
    [door("W", 420, 180, "open")],
    [win("E", 140, 720)],
    [
      item("fs-billiards", 310, 320, 0),
      item("res-linear-pendant", 310, 320, 0, { mountCeiling: true }),
      item("res-rug", 310, 740, 0),
      item("res-sofa", 310, 850, 180),
      item("res-stone-table", 310, 730, 0),
      item("res-chair", 150, 730, 90),
      item("res-fireplace", 310, 65, 0),
      item("res-plant", 510, 900, 0),
    ],
    [],
    "#3B2E26",
    "#52443B",
  );
  return {
    ...base,
    name: "外滩九号 · 旗舰威士忌爵士酒吧",
    badge: "旗舰爵士酒吧 · 240㎡",
    subtitle: "5.2m 透光玛瑙中岛吧台 · 现场爵士舞台 · VIP 台球雪茄沙龙",
    areaSqm: 240,
    exterior: {
      ...base.exterior,
      wallColor: "#2C2521",
      roofSlabColor: "#1F1B18",
      windowFrameColor: "#4A3A28",
      roofOverhang: 0.36,
    },
    floors: [[mainLounge, vipClub]],
  };
}

/** 4. Grand Tech HQ Panoramic Office Floor (湾区超级总部 · 旗舰全景办公层, 420㎡) */
export function createFlagshipTechOffice(base: ZhuyahomeShowcase): ZhuyahomeShowcase {
  const openFloor = room(
    "living",
    "超级总部 · 全景开放研发大厅",
    0,
    600,
    2400,
    1200,
    [door("S", 1100, 220, "open"), door("N", 360, 150, "open"), door("N", 1120, 150, "open"), door("N", 1900, 150, "open")],
    [win("S", 100, 920), win("S", 1380, 920), win("W", 120, 960), win("E", 120, 960)],
    [
      // 3 Spacious Engineering Workstation Pods (wide navigable aisles)
      ...[420, 1180, 1940].flatMap((px) => [
        item("res-desk", px - 120, 340, 0),
        item("res-office", px - 120, 435, 180),
        item("res-desk", px + 120, 340, 0),
        item("res-office", px + 120, 435, 180),
        item("res-desk", px - 120, 760, 180),
        item("res-office", px - 120, 665, 0),
        item("res-desk", px + 120, 760, 180),
        item("res-office", px + 120, 665, 0),
        item("res-linear-pendant", px, 550, 0, { mountCeiling: true }),
      ]),
      // Grand Reception & Visitor Lounge near South Entrance
      item("res-console", 820, 1060, 180),
      item("res-rug", 1620, 1020, 0),
      item("res-sofa", 1620, 1110, 180),
      item("res-stone-table", 1620, 1000, 0),
      item("res-plant", 100, 100, 0),
      item("res-plant", 2300, 100, 0),
      item("res-plant", 100, 1100, 0),
      item("res-plant", 2300, 1100, 0),
    ],
    [],
    "#C8C5BE",
    "#E7EAEE",
  );
  const boardroom = room(
    "dining",
    "董事局旗舰战略会议室",
    0,
    0,
    800,
    600,
    [door("S", 325, 150, "open")],
    [win("N", 80, 640), win("W", 80, 440)],
    [
      item("fs-exec-table", 420, 310, 0),
      ...[210, 315, 420, 525, 630].flatMap((x) => [
        item("res-office", x, 175, 0),
        item("res-office", x, 445, 180),
      ]),
      item("res-office", 110, 310, 90),
      item("res-office", 730, 310, 270),
      item("fs-cinema-wall", 420, 48, 0),
      item("res-linear-pendant", 320, 310, 0, { mountCeiling: true }),
      item("res-linear-pendant", 520, 310, 0, { mountCeiling: true }),
    ],
    [],
    "#8E765E",
    "#E6E2DA",
  );
  const ceoSuite = room(
    "master",
    "CEO 董事长全景行政套间",
    800,
    0,
    720,
    600,
    [door("S", 285, 150, "open")],
    [win("N", 80, 560)],
    [
      item("res-desk", 240, 210, 0),
      item("res-office", 240, 120, 0),
      item("res-shelf", 55, 310, 90),
      item("res-rug", 510, 330, 0),
      item("res-sofa", 510, 210, 0),
      item("res-stone-table", 510, 330, 0),
      item("res-chair", 370, 330, 90),
      item("res-fireplace", 685, 310, 270),
      item("res-plant", 640, 90, 0),
    ],
    [],
    "#7E654D",
    "#E5DDD0",
  );
  const pantryLounge = room(
    "kitchen",
    "总部星巴克级咖啡休闲吧",
    1520,
    0,
    880,
    600,
    [door("S", 365, 150, "open")],
    [win("N", 100, 680), win("E", 80, 440)],
    [
      item("fs-sbux-bar", 440, 140, 0),
      ...[280, 380, 480, 580].map((x) => item("seat-bar-stool", x, 265, 180)),
      item("res-sofa", 260, 460, 180),
      item("res-stone-table", 260, 360, 0),
      item("dining-marble-round", 670, 410, 0),
      item("res-seat", 580, 410, 90),
      item("res-seat", 760, 410, 270),
      item("res-plant", 800, 110, 0),
    ],
    [],
    "#B69A7B",
    "#ECE7DF",
  );
  return {
    ...base,
    name: "湾区超级总部 · 旗舰全景办公层",
    badge: "跨国总部 · 420㎡",
    subtitle: "5.4m 董事局会议室 · CEO 行政套间 · 总部咖啡吧与全景研发大厅",
    areaSqm: 420,
    exterior: {
      ...base.exterior,
      wallColor: "#C7CED3",
      roofSlabColor: "#54606B",
      windowFrameColor: "#2C353D",
      roofOverhang: 0.28,
      roofOverhangSouthExtra: 0.38,
    },
    floors: [[openFloor, boardroom, ceoSuite, pantryLounge]],
  };
}
