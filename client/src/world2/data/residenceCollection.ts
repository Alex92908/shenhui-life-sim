import type { ZhuyahomeCatalogItem, ZhuyahomeRoom, ZhuyahomeShowcase, ZhuyahomePlacedItem } from "./zhuyahomeShowcases";

type Catalog = Record<string, ZhuyahomeCatalogItem>;
type Door = ZhuyahomeRoom["doors"][number];
type Window = ZhuyahomeRoom["windows"][number];

// Original furniture specifications. The source entries provide category metadata only.
// Geometry comes from the project's independently authored Blender collection.
export function residenceCatalog(base: Catalog): Catalog {
  const specs: [string, string, string, string, number, number, number][] = [
    ["res-sofa", "sofa-modular-green", "弧形织物组合沙发", "residence_curved_sofa", 3.1, 1.35, .9],
    ["res-stone-table", "coffee-marble-rect", "椭圆石材茶几", "residence_stone_table", 1.72, .98, .49],
    ["res-chair", "sofa-armchair", "休闲扶手椅", "armchair", 1.05, .96, .9],
    ["res-dining", "dining-oak-rect", "实木餐桌", "table", 2.4, 1.15, .78],
    ["res-seat", "chair-modern-gray", "软包餐椅", "chair", .55, .57, .88],
    ["res-bed", "bed-lux", "软包主卧床", "bed", 2.2, 2.35, 1.15],
    ["res-night", "nightstand-oak", "床头柜", "nightstand", .65, .52, .57],
    ["res-wardrobe", "wardrobe-slide-white", "通顶衣柜", "wardrobe", 2.4, .6, 2.4],
    ["res-kitchen", "kitchen_cabinet-full", "嵌入式厨房柜组", "kitchen", 3, .65, .92],
    ["res-island", "kitchen_cabinet-island-pan", "中岛操作台", "kitchen", 1.95, 1.0, .94],
    ["res-bath", "bathtub-freestanding", "独立浴缸", "bathtub", 1.7, .8, .65],
    ["res-vanity", "vanity-double-marble", "双盆洗手台", "vanity", 1.5, .55, 1.0],
    ["res-shower", "shower-cabin-glass", "玻璃淋浴房", "shower", 1.21, .97, 2.1],
    ["res-toilet", "toilet-standard", "壁挂坐便器", "toilet", .5, .7, .8],
    ["res-plant", "plant-monstera", "阔叶盆栽", "plant", .65, .65, 1.3],
    ["res-console", "tvunit-walnut", "胡桃木格栅边柜", "residence_fluted_console", 2.2, .5, .603],
    ["res-desk", "desk-standing", "书房写字台", "desk", 1.6, .75, .76],
    ["res-office", "chair-modern-gray", "书房座椅", "officechair", .65, .65, 1.0],
    ["res-lamp", "lamp-bedside", "床头灯", "tablelamp", .25, .25, .42],
    ["res-pendant", "lamp-pendant-modern", "餐厅吊灯", "pendant", .6, .6, .65],
    ["res-rug", "rug-modern-gray", "客厅羊毛地毯", "residence_rug", 3.2, 2.4, .025],
    ["res-books", "decor-book-stack", "桌面书册", "books", .22, .16, .08],
    ["res-shelf", "storage-shelving", "书房陈列柜", "shelf", 1.65, .42, 2.1],
    ["res-reading-light", "lamp-bedside", "黄铜亚麻阅读灯", "residence_reading_lamp", .48, .48, 1.69],
    ["res-vase", "decor-vase-single", "手作瓷瓶与枝叶", "residence_vase", .68, .68, .78],
    ["res-tray", "decor-book-stack", "藏书与黄铜摆件托盘", "residence_tray_books", .58, .36, .19],
    ["res-place-settings", "decor-books-pile", "餐桌瓷器与餐具", "residence_table_settings", 1.86, .96, .12],
    ["res-cushions", "decor-books-pile", "织物靠垫组合", "residence_cushions", .74, .17, .38],
    ["res-shelf-books", "decor-books-pile", "书架藏书与瓷器", "residence_shelf_books", .88, .20, .32],
    ["res-linear-pendant", "lamp-pendant-modern", "线性黄铜吊灯", "residence_linear_light", 1.42, .16, .65],
    ["res-drapery", "curtain-drape", "亚麻褶帘", "residence_drapery", 2.16, .12, 2.76],
    ["res-piano", "desk-standing", "三角钢琴与琴凳", "residence_grand_piano", 1.6, 2.5, .86],
    ["res-wine", "storage-shelving", "藏酒展示柜", "residence_wine_cabinet", 1.8, .48, 2.24],
    ["res-ottoman", "decor-ottoman", "织物软包脚凳", "residence_ottoman", 1.2, .8, .55],
    ["res-fireplace", "tvunit-walnut", "石材壁炉", "residence_fireplace", 2.28, .48, 2.67],
    ["res-pergola", "pergola", "庭院廊架", "pergola", 3, 3, 2.5],
  ];
  const catalog = Object.fromEntries(specs.map(([id, source, name, file, w, d, h]) => {
    const original = base[source];
    if (!original) throw new Error(`Missing residence catalog entry ${source}`);
    return [id, { ...original, id, name, w, d, h, fit: "contain", rotY: 0, preRotX: 0, preRotZ: 0,
      yOffset: 0, selfLit: false, glbUrl: `/models/world/interiors/blender-designed/${file}.glb` }];
  })) as Catalog;
  catalog["res-piano"] = { ...catalog["res-piano"]!, category: "decor" };
  catalog["res-ottoman"] = { ...catalog["res-ottoman"]!, category: "chair" };
  catalog["res-fireplace"] = { ...catalog["res-fireplace"]!, category: "decor" };
  catalog["res-art-ochre"] = { ...base["artwork-abstract"]!, id: "res-art-ochre", name: "赭岩抽象画",
    w: 1.4, d: .045, h: .93, glbUrl: undefined, artworkUrl: "/textures/residence/ochre-study.svg" };
  catalog["res-art"] = { ...base["artwork-abstract"]!, id: "res-art", name: "潮汐画作",
    w: 1.45, d: .045, h: .97, glbUrl: undefined, artworkUrl: "/textures/residence/tidal-study.svg" };
  return catalog;
}

const door = (wall: Door["wall"], pos: number, len = 100, style = "wood_panel"): Door =>
  ({ wall, pos, len, h: 235, style });
const win = (wall: Window["wall"], pos: number, len: number, sill = 35): Window =>
  ({ wall, pos, len, sill, h: 270 - sill });
const item = (furnitureId: string, x: number, z: number, rotation = 0, extra: Partial<ZhuyahomePlacedItem> = {}): ZhuyahomePlacedItem =>
  ({ furnitureId, x, z, rotation, ...extra });
function room(id: string, name: string, x: number, y: number, w: number, d: number,
  doors: Door[], windows: Window[], items: ZhuyahomePlacedItem[], hiddenWalls: string[] = [],
  floorColor = "#C8A882"): ZhuyahomeRoom {
  return { id, name, x, y, w, d, poly: null, doors, windows, items, hiddenWalls,
    floorColor, wallColor: "#E8E1D5" };
}

/** Two original residential plans with a shared structural grid and stair shaft. */
export function createResidence(base: ZhuyahomeShowcase, glass: boolean): ZhuyahomeShowcase {
  const living = room("living", glass ? "通厅景观客厅" : "景观客厅", 0, 580, glass ? 1000 : 760, 440, [], [win("S", 40, 175), win("S", 490, 200), win("W", 45, 340)], [
    item("res-rug", 360, 245), item("res-sofa", 345, 105),
    item("res-stone-table", 345, 245), item("res-chair", 100, 255, 90),
    item("fs-peace-chandelier", 350, 245, 0, { mountCeiling: true }),
    item("res-fireplace", 350, 410, 180),
    item("res-art-ochre", 350, 405, 180, { elevationY: 150 }),
    ...(!glass ? [item("res-piano", 650, 220)] : [item("res-chair", 610, 255, 270), item("res-piano", 870, 220),
      item("res-shelf", 975, 220, 270),
      ...[18, 66, 113, 161].map(y => item("res-shelf-books", 975, 220, 270, { elevationY: y }))]),
    item("res-plant", 55, 390), item("res-tray", 345, 245, 0, { elevationY: 49 }),
    item("res-reading-light", 75, 165),
    item("res-drapery", 590, 431, 180),
    item("res-drapery", 128, 431, 180),
    ...(!glass ? [item("res-art", 748, 225, 270, { elevationY: 105 })] : []),
    
  ], ["N"]);
  const kitchen = room("kitchen", glass ? "岛台开放厨房" : "开放厨房", 0, 0, 450, 420, [door("S", glass ? 30 : 165, glass ? 390 : 125, "open")], [win("N", 45, 350, 95)], [
    item("res-kitchen", 225, 45), item("res-island", 225, 230), item("res-linear-pendant", 225, 230, 0, { mountCeiling: true }),
    item("res-vase", 285, 230, 0, { elevationY: 94 }),
  ], [], "#E5E2DC");
  const dining = room("dining", glass ? "观景餐厅" : "正式餐厅", 450, 0, 550, 420,
    [door("S", 215, 120, "open")], [win("N", 35, 480)], [
      item("res-dining", 270, 205), ...[180, 360].flatMap(x => [
        item("res-seat", x, 125, 180), item("res-seat", x, 285),
      ]), item("res-linear-pendant", 270, 205, 0, { mountCeiling: true }),
      item("res-place-settings", 270, 205, 0, { elevationY: 78 }),
      item("res-wine", 523, 205, 270),
    ]);
  const stair = () => room("stair", "楼梯间", 1000, 0, 240, 420, [], [win("N", 55, 130)],
    [item("staircase-u-shaped", 120, 210)], ["S"]);
  const hall = (y: number) => room("hallway", "中央交通厅", 0, y, 1240, 160, [], [], [], ["N", "S"]);
  const study = room("study", glass ? "景观书房" : "私人书房", 760, 580, 240, 440,
    [door("N", 60)], [win("S", 25, 190)], [
      item("res-desk", 120, 335, 180), item("res-office", 120, 240),
      item("res-shelf", 35, 120, 90),
      item("res-tray", 120, 335, 0, { elevationY: 76 }),
      ...[18, 66, 113, 161].map(y => item("res-shelf-books", 35, 120, 90, { elevationY: y })),
    ]);
  const foyer = room("foyer", "入户玄关", 1000, 580, 240, 440,
    [door("N", 60, 110, "open"), door("S", 55, 130, "wood_panel")], [], [
      item("res-console", 35, 250, 90), item("res-plant", 195, 360),
      item("res-vase", 35, 250, 90, { elevationY: 61 }),
    ]);
  const master = room("master", "主卧套房", 0, 0, 620, 420, [door("S", 260)], [win("N", 45, 530)], [
    item("res-bed", 310, 145), item("res-night", 165, 95), item("res-night", 455, 95),
    item("res-lamp", 165, 95, 0, { elevationY: 57 }), item("res-lamp", 455, 95, 0, { elevationY: 57 }),
    item("res-plant", 55, 350), item("res-drapery", 310, 12),
    item("res-tray", 455, 95, 0, { elevationY: 57 }),
  ]);
  const bath = room("bathroom", "主卫与更衣", 620, 0, 380, 420, [door("S", 135)],
    [win("N", 60, 260, 120)], [
      item("res-bath", 115, 90), item("res-vanity", 300, 140, 90),
      item("res-shower", 75, 320), item("res-toilet", 285, 335),
    ], [], "#E5E2DC");
  const guest = room("bedroom", "客卧套房", 0, 580, 620, 440, [door("N", 260)], [win("S", 40, 530)], [
    item("res-bed", 300, 145), item("res-night", 150, 95), item("res-night", 450, 95),
    item("res-wardrobe", 110, 310, 90), item("res-plant", 550, 350),
    item("res-drapery", 310, 431, 180), item("res-lamp", 150, 95, 0, { elevationY: 57 }),
  ]);
  const lounge = room("lounge", "私人影院与台球会所", 620, 580, 620, 440, [door("N", 350)],
    [win("S", 40, 540)], [
      item("fs-billiards", 215, 235, 0),
      item("res-linear-pendant", 215, 235, 0, { mountCeiling: true }),
      item("fs-cinema-wall", 585, 220, 270),
      item("res-chair", 435, 220, 90),
      item("res-ottoman", 485, 345),
      item("res-wine", 145, 48, 0),
      item("res-plant", 540, 385),
      item("res-drapery", 310, 431, 180),
    ]);
  const garage = room("garage", "独立车库", -700, 0, 500, 320,
    [door("S", 65, 370, "roller_shutter")], [win("W", 65, 170, 110)], [], [], "#E5E2DC");
  const roofStair = room("stair", "楼梯出口", 1000, 0, 240, 420, [], [win("N", 55, 130)], [], ["S"]);
  const terrace = room("terrace", "富豪屋顶空中花园露台", 0, 0, 1000, 1020, [], [], [
    item("res-pergola", 380, 680, 0),
    item("res-sofa", 380, 560, 0),
    item("res-chair", 220, 680, 90), item("res-chair", 540, 680, 270),
    item("res-stone-table", 380, 680), item("res-plant", 80, 900),
    item("res-plant", 860, 900), item("res-plant", 80, 120),
  ], [], "#E5E2DC");
  terrace.exteriorStyle = "open";
  terrace.hiddenWalls = ["N", "S", "E", "W"];
  return { ...base, sourceId: glass ? "residence-glass" : "residence-stone",
    name: glass ? "澄景玻璃宅" : "澜庭石材宅",
    badge: glass ? "景观玻璃 · 双层套房" : "石材庭院 · 双层套房",
    subtitle: "原创住宅方案 · 景观客厅、开放厨房、主卧套房与屋顶露台",
    areaSqm: 253, exterior: { ...base.exterior, wallColor: glass ? "#C8C2B7" : "#C5B9A6",
      roofSlabColor: "#554B40", windowFrameColor: "#403930", glassColor: "#AFC8CD",
      roofOverhang: .52, roofOverhangSouthExtra: .24, parapetHeight: .3,
      woodSoffit: true, hasRooftop: true, rooftopGlassRailing: glass },
    floors: [[living, kitchen, dining, stair(), hall(420), ...(glass ? [] : [study]), foyer, garage],
      [master, bath, stair(), hall(420), guest, lounge], [roofStair, terrace]] };
}
