import * as THREE from "three";

export type CommercialLayout =
  | "cafe"
  | "market"
  | "mall"
  | "classroom"
  | "clinic"
  | "library"
  | "officeLobby"
  | "restaurant"
  | "hotel"
  | "cinema"
  | "gym"
  | "ktv"
  | "dojo"
  | "policeStation"
  | "courthouse"
  | "teahouse"
  | "apartment"
  | "barLounge"
  | "techOffice"
  | "villaResort"
  | "villaGlass"
  | "styleNordic"
  | "styleLuxury"
  | "styleIndustrial"
  | "styleJapanese"
  | "styleChinese"
  | "convenienceStore"
  | "borderPort"
  | "nightMarketDiner"
  | "barberFashion"
  | "carShowroom"
  | "esportsLounge"
  | "worldTheater"
  | "bankHall"
  | "undergroundParking"
  | "szNorthHsr"
  | "baoanAirportT3"
  | "busTerminal"
  | "metroHubHall";

/** Published Elements directory: GF–L3 and the five zones. This is not a traced floor plan. */
export const ELEMENTS_FLOORS = ["GF", "L1", "L2", "L3"] as const;
export const ELEMENTS_ZONES = ["金區", "木區", "水區", "火區", "土區"] as const;
const ELEMENTS_RISE = 3.15;

export function elementsCirculation() {
  const floors = ELEMENTS_FLOORS.map((name, index) => ({ name, y: index * ELEMENTS_RISE }));
  const escalators = floors.slice(0, -1).map((floor, index) => ({
    name: `${floor.name}至${floors[index + 1]!.name}扶梯`,
    fromY: floor.y,
    toY: floors[index + 1]!.y,
    side: index % 2 === 0 ? -1 : 1,
  }));
  return { floors, escalators, zones: ELEMENTS_ZONES };
}
export type InteriorFixture = { x: number; z: number; w: number; d: number; h: number };

export const CAFE_TABLES = [
  { x: -3.6, z: 1.7 },
  { x: 3.6, z: 1.7 },
  { x: -3.6, z: -0.8 },
] as const;

export function placeCommercialInterior(layout: CommercialLayout, width: number, depth: number) {
  const parts: { position: [number, number, number]; scale: [number, number, number]; color: number }[] = [];
  const obstacles: InteriorFixture[] = [];
  const add = (x: number, y: number, z: number, w: number, h: number, d: number, color: number) =>
    parts.push({ position: [x, y, z], scale: [w, h, d], color });
  const occupy = (x: number, z: number, w: number, d: number, h: number) => obstacles.push({ x, z, w, d, h });
  const rear = -depth / 2;
  const counter = (x: number, z: number) => {
    add(x, 0.51, z, 3.55, 1.02, 0.85, 0x637169);
    add(x, 1.07, z, 3.66, 0.1, 0.96, 0xc5bbab);
    add(x + 0.83, 1.27, z - 0.1, 0.43, 0.29, 0.1, 0x354645);
    occupy(x, z, 3.66, 0.96, 1.13);
  };

  if (layout === "cafe") {
    // Real PBR GLBs (bar_counter_wood, espresso_machine, cake_display, pos_register, diner_booth, cafe_table_set)
    // render the furniture; keep only the rear backlit menu board + bar collision volume so nothing clips.
    add(0.6, 2.35, rear + 0.14, 4.6, 0.82, 0.08, 0x1e2c36);
    occupy(0.6, rear + 1.65, 3.7, 0.98, 1.1);
  } else if (layout === "barLounge") {
    // Warm backlit lounge accent wall behind back_bar_bottles.glb & bar_counter_wood.glb
    add(0, 2.3, rear + 0.12, 5.2, 0.22, 0.08, 0xf59e0b);
    occupy(0, rear + 1.85, 4.5, 1.05, 1.1);
  } else if (layout === "techOffice") {
    // Sleek tech-park corporate logo wall accent behind conference_table.glb & whiteboard.glb (zero clipping)
    add(0, 2.55, rear + 0.12, 4.4, 0.28, 0.08, 0x0ea5e9);
    occupy(0, rear + 2.4, 3.6, 1.55, 0.8);
  } else if (layout === "villaResort" || layout === "villaGlass") {
    // Luxury villa architectural feature wall + panoramic floor-to-ceiling glass frame accent (real PBR GLBs fill the room)
    const accent = layout === "villaGlass" ? 0x6b4423 : 0xd4b483;
    add(0, 1.85, rear + 0.14, width * 0.65, 2.9, 0.12, accent);
    add(0, 0.02, 0.9, 4.6, 0.03, 3.2, layout === "villaGlass" ? 0x2c353f : 0xd8cbb8);
    occupy(0, rear + 1.4, 2.6, 1.2, 1.0);
  } else if (layout === "styleNordic" || layout === "styleLuxury" || layout === "styleIndustrial" || layout === "styleJapanese" || layout === "styleChinese") {
    // Curated home-designer interior style feature wall & area rug (zero clipping with PBR GLB furniture)
    const wallAccent = layout === "styleNordic" ? 0xe8d5b7
      : layout === "styleLuxury" ? 0x525866
      : layout === "styleIndustrial" ? 0x4b5563
      : layout === "styleJapanese" ? 0xdccbb2
      : 0x6b3a24;
    const rugColor = layout === "styleNordic" ? 0xeae2d6
      : layout === "styleLuxury" ? 0x3b4252
      : layout === "styleIndustrial" ? 0x52525b
      : layout === "styleJapanese" ? 0xc8b89a
      : 0x8b2e2e;
    add(0, 1.65, rear + 0.12, width * 0.56, 2.4, 0.08, wallAccent);
    add(-1.1, 0.02, 1.35, 4.0, 0.03, 2.7, rugColor);
  } else if (layout === "convenienceStore") {
    // 24H 7-Eleven / 美宜佳: glowing tri-color fascia strip + oden hot-food counter
    add(0, 2.65, rear + 0.12, width * 0.78, 0.22, 0.08, 0x16a34a);
    add(0, 2.42, rear + 0.12, width * 0.78, 0.14, 0.08, 0xf97316);
    add(-2.4, 0.48, rear + 1.5, 2.2, 0.96, 0.82, 0xf5f5f4);
    occupy(-2.4, rear + 1.5, 2.3, 0.88, 1.0);
  } else if (layout === "borderPort") {
    // 深港跨境口岸联检大厅: 4 e-Channel automated immigration gates + blue header sign
    add(0, 2.85, rear + 0.14, width * 0.75, 0.55, 0.1, 0x0f4c81);
    for (const gx of [-3.3, -1.1, 1.1, 3.3]) {
      add(gx, 0.62, 0.2, 0.32, 1.24, 1.85, 0xcbd5e1);
      add(gx + 0.52, 0.55, 0.2, 0.68, 0.92, 0.06, 0x38bdf8); // glass gate leaf
      occupy(gx, 0.2, 0.42, 1.9, 1.3);
    }
  } else if (layout === "nightMarketDiner") {
    // 城中村大排档 / 潮汕牛肉火锅店: warm neon signboard + open slicing counter
    add(0, 2.55, rear + 0.12, 5.2, 0.52, 0.1, 0xdc2626);
    add(0, 2.55, rear + 0.18, 4.4, 0.24, 0.05, 0xfacc15);
    occupy(0, rear + 1.55, 4.2, 0.98, 1.1);
  } else if (layout === "barberFashion") {
    // 理发店 & 潮牌买手店: 3 illuminated mirror styling stations + clothing rack wall
    for (const mx of [-3.0, 0, 3.0]) {
      add(mx, 1.55, rear + 0.14, 1.25, 1.65, 0.06, 0xdbeafe);
      add(mx, 0.72, rear + 0.52, 1.35, 0.1, 0.55, 0x1e293b);
      occupy(mx, rear + 0.52, 1.4, 0.6, 0.9);
    }
    // Clothing display rails along left wall
    add(-width / 2 + 0.55, 1.35, 1.2, 0.12, 0.08, 3.8, 0xd4af37);
    add(-width / 2 + 0.55, 0.72, 1.2, 0.55, 1.25, 3.4, 0x334155);
    occupy(-width / 2 + 0.55, 1.2, 0.65, 3.6, 1.5);
  } else if (layout === "carShowroom") {
    // 汽车 4S 店 & 改装车库: illuminated circular showroom turntable + brand header + lift pillars
    add(0, 0.12, 0.4, 5.4, 0.24, 5.4, 0x1e293b);
    add(0, 0.25, 0.4, 5.1, 0.04, 5.1, 0x38bdf8);
    // Stylized GT display coupe silhouette on the turntable
    add(0, 0.72, 0.4, 2.0, 0.62, 4.4, 0xe11d48);
    add(0, 1.18, 0.25, 1.68, 0.42, 2.1, 0x0f172a);
    occupy(0, 0.4, 2.2, 4.6, 1.45);
    add(0, 2.95, rear + 0.14, 6.4, 0.45, 0.1, 0x0ea5e9);
  } else if (layout === "esportsLounge") {
    // 电竞网吧 & 桌球棋牌室: pool table (green felt) + RGB neon strip + mahjong table
    add(0, 2.55, rear + 0.12, 6.2, 0.22, 0.08, 0xa855f7);
    // Billiards / Pool table
    add(3.0, 0.42, 1.6, 1.45, 0.84, 2.55, 0x3f2e21);
    add(3.0, 0.86, 1.6, 1.3, 0.06, 2.38, 0x15803d);
    occupy(3.0, 1.6, 1.55, 2.65, 0.92);
    // Automatic mahjong table
    add(-3.0, 0.4, 1.8, 1.1, 0.78, 1.1, 0x1e3a5f);
    add(-3.0, 0.8, 1.8, 0.96, 0.04, 0.96, 0x16a34a);
    occupy(-3.0, 1.8, 1.2, 1.2, 0.85);
  } else if (layout === "bankHall") {
    // 银行网点 & 政务大厅: glass teller counter + 3 ATM kiosks + queue header
    add(0, 0.52, rear + 1.5, 6.8, 1.04, 0.88, 0x1e3a5f);
    add(0, 1.52, rear + 1.5, 6.8, 0.96, 0.06, 0xbae6fd);
    occupy(0, rear + 1.5, 6.9, 0.95, 2.0);
    for (const ax of [-4.2, -3.1]) {
      add(ax, 0.95, 1.6, 0.72, 1.9, 0.65, 0x0f172a);
      add(ax, 1.28, 1.94, 0.45, 0.34, 0.04, 0x38bdf8);
      occupy(ax, 1.6, 0.8, 0.72, 1.9);
    }
  } else if (layout === "undergroundParking") {
    // 地下停车场 & 超充站: 4 EV supercharger stalls + yellow/black columns + guard booth
    for (const cx of [-4.5, -1.5, 1.5, 4.5]) {
      add(cx, 0.02, rear + 2.4, 2.45, 0.03, 4.8, 0x334155);
      // Glowing green EV supercharger pillar
      add(cx, 0.95, rear + 0.55, 0.42, 1.88, 0.32, 0xf8fafc);
      add(cx, 1.35, rear + 0.72, 0.28, 0.45, 0.04, 0x22c55e);
      occupy(cx, rear + 0.55, 0.55, 0.45, 1.9);
    }
    // Safety concrete pillars
    for (const px of [-5.2, 5.2]) {
      add(px, 1.5, 1.8, 0.62, 3.0, 0.62, 0x64748b);
      add(px, 0.65, 1.8, 0.66, 0.65, 0.66, 0xfacc15);
      occupy(px, 1.8, 0.7, 0.7, 3.0);
    }
  } else if (layout === "restaurant") {
    // Cantonese Dim Sum & Roast Goose Tea House (广式茶楼/粤菜餐厅):
    // Illuminated roast meat showcase window, tea counter, round banquet tables, red lanterns
    add(0, 0.55, rear + 1.5, 6.2, 1.1, 0.9, 0x7c3f23);
    add(0, 1.14, rear + 1.5, 6.35, 0.08, 0.98, 0xe8dcc8);
    // Roast meat hanging glass showcase
    add(-1.8, 1.65, rear + 1.5, 2.2, 0.95, 0.75, 0xf7d69c);
    // POS cashier & tea urns
    add(1.9, 1.38, rear + 1.5, 0.55, 0.42, 0.25, 0x222c35);
    occupy(0, rear + 1.5, 6.35, 0.98, 1.2);
    // Decorative lattice wall screen
    add(0, 2.1, rear + 0.14, 7.5, 1.6, 0.08, 0x9e2a2b);
    for (const x of [-3.4, 0, 3.4]) {
      for (const z of [-0.5, 2.4]) {
        // Round dining table + lazy Susan turntable + 4 chairs
        add(x, 0.38, z, 0.72, 0.74, 0.72, 0x6c462f);
        add(x, 0.77, z, 1.45, 0.07, 1.45, 0xede0d4);
        add(x, 0.82, z, 0.75, 0.03, 0.75, 0xd5bdaf);
        occupy(x, z, 1.5, 1.5, 0.85);
        for (const [cx, cz] of [
          [0.98, 0],
          [-0.98, 0],
          [0, 0.98],
          [0, -0.98],
        ] as const) {
          add(x + cx, 0.24, z + cz, 0.42, 0.46, 0.42, 0x9e2a2b);
        }
      }
    }
  } else if (layout === "hotel") {
    // 5-Star GBA Grand Hotel Lobby (五星级酒店大堂):
    // Marble concierge reception desk, golden keycard wall, luggage bellhop cart, luxury lounge sofas & chandelier
    add(0, 0.56, rear + 1.8, 6.4, 1.12, 0.95, 0x3d352e);
    add(0, 1.15, rear + 1.8, 6.6, 0.09, 1.05, 0xf2ece1);
    occupy(0, rear + 1.8, 6.6, 1.05, 1.22);
    // Golden world-clock & hotel crest wall
    add(0, 2.25, rear + 0.16, 7.2, 2.1, 0.12, 0xc9a253);
    // Bellhop brass luggage cart
    add(4.8, 0.65, rear + 2.4, 1.25, 1.25, 0.72, 0xd4af37);
    occupy(4.8, rear + 2.4, 1.3, 0.75, 1.3);
    // Twin VIP waiting lounges
    for (const side of [-1, 1]) {
      const lx = side * 3.8;
      add(lx, 0.34, 1.1, 2.6, 0.68, 0.95, 0x5e503f);
      add(lx, 0.74, 0.7, 2.6, 0.45, 0.18, 0x5e503f);
      add(lx, 0.25, 2.2, 1.4, 0.48, 0.75, 0xd8cfc2);
      occupy(lx, 1.1, 2.65, 0.98, 0.95);
    }
  } else if (layout === "cinema") {
    // IMAX Cinema & Cultural Theatre Auditorium (巨幕影院/剧场厅):
    // Glowing panoramic IMAX screen, stage platform, acoustic wall panels, and tiered plush red cinema seats
    add(0, 2.25, rear + 0.28, width * 0.78, 3.2, 0.14, 0xe8f1f8);
    add(0, 0.25, rear + 1.2, width * 0.82, 0.5, 1.8, 0x22262e);
    occupy(0, rear + 1.2, width * 0.82, 1.8, 0.55);
    const seatColors = [0xa4161a, 0xba181b, 0x660708];
    for (let row = 0; row < 3; row++) {
      const rz = -0.6 + row * 1.65;
      const tierY = row * 0.22;
      if (tierY > 0) {
        add(0, tierY / 2, rz, width * 0.76, tierY, 1.35, 0x2b2d42);
      }
      for (const sx of [-3.6, -1.8, 1.8, 3.6]) {
        add(sx, tierY + 0.28, rz, 1.35, 0.52, 0.62, seatColors[row % seatColors.length]!);
        add(sx, tierY + 0.68, rz + 0.24, 1.35, 0.55, 0.14, seatColors[row % seatColors.length]!);
        occupy(sx, rz, 1.4, 0.68, tierY + 0.95);
      }
    }
  } else if (layout === "market") {
    const colors = [0x597c8c, 0xcf9864, 0x87a089, 0xdab878, 0xb86e65, 0xe5dfc6];
    for (const x of [-4.15, 0, 4.15]) {
      for (const z of [rear + 2.3, rear + 5.7]) {
        const shelfWidth = 2.55,
          shelfDepth = 0.78;
        occupy(x, z, shelfWidth, shelfDepth, 1.68);
        add(x, 0.81, z, shelfWidth, 1.62, 0.052, 0x768a91);
        for (const side of [-1, 1]) add(x + side * 1.25, 0.8, z, 0.07, 1.6, shelfDepth, 0x87979b);
        for (let level = 0; level < 4; level++) {
          const y = 0.21 + level * 0.36;
          add(x, y, z, shelfWidth, 0.055, shelfDepth, 0xe2deda);
          add(x, y - 0.012, z + shelfDepth / 2, shelfWidth, 0.044, 0.025, 0xd0a768);
          for (let item = 0; item < 8; item++) {
            const tint = colors[(item + level * 2 + Math.round(Math.abs(x))) % colors.length]!;
            const h = 0.12 + 0.025 * (item % 3);
            const px = x - 1.03 + item * 0.295;
            add(px, y + 0.028 + h / 2, z + 0.19, 0.2, h, 0.19, tint);
            add(px, y + 0.06 + h / 2, z + 0.289, 0.16, 0.034, 0.012, 0xf4dfb5);
          }
        }
      }
    }
    // Refrigerated dairy & drink wall along the back
    add(0, 1.15, rear + 0.38, 7.6, 2.25, 0.58, 0xd6eef8);
    occupy(0, rear + 0.38, 7.6, 0.62, 2.25);
    for (const x of [-2.3, 2.3]) {
      const z = depth / 2 - 2.04;
      add(x, 0.44, z, 2.6, 0.88, 0.78, 0x607882);
      add(x - 0.28, 0.91, z, 1.7, 0.06, 0.74, 0x3f4d52);
      add(x + 1.03, 1.12, z, 0.4, 0.32, 0.1, 0x2a393d);
      occupy(x, z, 2.6, 0.78, 0.96);
    }
  } else if (layout === "classroom") {
    // Smart Blackboard + Teacher Multimedia Podium + Book Lockers + Student Desks
    add(0, 1.96, rear + 0.19, 5.6, 1.43, 0.09, 0x294c43);
    add(0, 1.96, rear + 0.25, 2.4, 1.18, 0.05, 0xd8f3dc);
    add(0, 1.22, rear + 0.22, 5.7, 0.06, 0.18, 0xb9c2bc);
    // Teacher podium & computer
    add(-2.8, 0.54, rear + 1.35, 1.35, 1.08, 0.68, 0x7f5539);
    occupy(-2.8, rear + 1.35, 1.4, 0.72, 1.1);
    for (const x of [-3.5, -1.26, 1.26, 3.5]) {
      for (const z of [-1.4, 0.35, 2.1]) {
        add(x, 0.69, z, 1.15, 0.075, 0.59, 0xbfa180);
        for (const side of [-1, 1]) add(x + side * 0.48, 0.36, z, 0.067, 0.66, 0.5, 0x5d737b);
        add(x, 0.42, z + 0.66, 0.43, 0.075, 0.42, 0x879a9d);
        add(x, 0.65, z + 0.85, 0.43, 0.42, 0.06, 0x879a9d);
        add(x, 0.22, z + 0.66, 0.12, 0.44, 0.26, 0x6d8085);
        occupy(x, z, 1.15, 0.59, 0.73);
        occupy(x, z + 0.66, 0.43, 0.42, 0.87);
      }
    }
  } else if (layout === "clinic") {
    // Triage Nurse Station + Pharmacy Window + Medical Imaging Screen + Examination Beds with Privacy Curtains
    for (const x of [-4.25, 4.25]) {
      add(x, 1.36, rear + 2.25, 0.09, 2.72, 3.65, 0xc0d4d0);
      occupy(x, rear + 2.25, 0.12, 3.65, 2.7);
      add(x * 1.32, 0.64, rear + 2.6, 0.89, 0.21, 2.0, 0x86a49e);
      add(x * 1.32, 0.34, rear + 2.6, 0.73, 0.65, 1.72, 0x93a0a0);
      // IV drip stand & vital signs monitor beside bed
      add(x * 1.32 + Math.sign(x) * 0.6, 1.1, rear + 1.8, 0.35, 0.45, 0.25, 0x48cae4);
      occupy(x * 1.32, rear + 2.6, 0.9, 2, 0.77);
    }
    add(0, 0.54, rear + 1.4, 4.7, 1.08, 0.81, 0x729998);
    add(0, 1.12, rear + 1.4, 4.8, 0.09, 0.9, 0xe3e8e2);
    // Red cross & digital queue display above nurse desk
    add(0, 2.35, rear + 0.18, 3.2, 0.68, 0.08, 0x1d3557);
    add(0, 2.35, rear + 0.24, 0.45, 0.45, 0.06, 0xe63946);
    occupy(0, rear + 1.4, 4.8, 0.9, 1.17);
    for (const x of [-4.4, 4.4])
      for (const z of [0.6, 2.8]) {
        add(x, 0.45, z, 2.0, 0.13, 0.57, 0x78928a);
        add(x, 0.68, z - 0.23, 2.0, 0.46, 0.1, 0x78928a);
        add(x, 0.22, z, 1.85, 0.43, 0.27, 0x9aadaa);
        occupy(x, z, 2.0, 0.58, 0.91);
      }
  } else if (layout === "library") {
    counter(4.25, rear + 1.55);
    for (const x of [-4.6, 0])
      for (const z of [rear + 1.8, rear + 4.4]) {
        occupy(x, z, 2.92, 0.76, 1.63);
        add(x, 0.81, z, 2.9, 1.62, 0.1, 0x64554a);
        for (const side of [-1, 1]) add(x + 1.43 * side, 0.81, z, 0.06, 1.62, 0.76, 0x9b8165);
        for (const y of [0.23, 0.62, 1.01, 1.59]) add(x, y, z, 2.9, 0.055, 0.76, 0xaf9477);
        const covers = [0x586f82, 0xb08363, 0x755c76, 0x637b68, 0xc0a577];
        for (const base of [0.38, 0.77, 1.16])
          for (let i = 0; i < 15; i++) {
            const h = 0.17 + 0.026 * (i % 4);
            add(x - 1.27 + i * 0.18, base - 0.12 + h / 2, z + 0.18, 0.15, h, 0.3, covers[(i + Math.round(base * 10)) % covers.length]!);
          }
      }
  } else if (layout === "officeLobby") {
    counter(0, rear + 2.25);
    add(0, 1.53, rear + 0.21, 5.8, 3.02, 0.18, 0x56736c);
    occupy(0, rear + 0.21, 5.8, 0.18, 3.04);
    // Elevator bank doors with glowing floor indicators
    for (const ex of [-4.2, 4.2]) {
      add(ex, 1.25, rear + 0.16, 1.5, 2.4, 0.12, 0x8d99ae);
      add(ex, 2.62, rear + 0.18, 0.48, 0.18, 0.08, 0xffbe0b);
    }
    for (const x of [-5.5, 5.5]) {
      add(x, 0.012, 1.2, 3.4, 0.022, 2.75, 0x798b84);
    }
  } else if (layout === "gym") {
    // 24H Bay Area Fitness & Boxing Gym (inspired by designer-home proc-gym-treadmill / proc-dumbbell-rack / proc-mirror-wall)
    // Full-length mirror wall + row of treadmills + bench press stations + dumbbell rack + hydration bar
    add(0, 1.55, rear + 0.12, width * 0.84, 2.5, 0.08, 0xb8d8e8); // Mirror wall
    // 4 Treadmills facing mirror wall
    for (const tx of [-4.2, -1.4, 1.4, 4.2]) {
      add(tx, 0.14, rear + 1.85, 0.88, 0.24, 1.85, 0x222831); // Deck
      add(tx, 0.78, rear + 1.05, 0.84, 1.15, 0.12, 0x393e46); // Upright posts
      add(tx, 1.32, rear + 1.12, 0.72, 0.36, 0.25, 0x00adb5); // LED console
      occupy(tx, rear + 1.85, 0.94, 1.9, 1.38);
    }
    // Dumbbell rack & free-weight benches
    add(-width / 2 + 1.1, 0.62, 1.2, 0.65, 1.18, 3.4, 0x2b2d42);
    for (const y of [0.38, 0.76, 1.12]) {
      add(-width / 2 + 1.1, y, 1.2, 0.58, 0.08, 3.2, 0x8d99ae);
    }
    occupy(-width / 2 + 1.1, 1.2, 0.75, 3.45, 1.25);
    for (const bx of [-1.6, 2.2]) {
      add(bx, 0.28, 1.5, 0.52, 0.48, 1.45, 0xd90429); // Bench pad
      add(bx, 0.68, 0.85, 1.15, 1.1, 0.12, 0x2b2d42);  // Barbell rack
      add(bx, 1.08, 0.85, 1.85, 0.06, 0.06, 0xc0c5ce); // Chrome barbell
      occupy(bx, 1.5, 1.4, 1.55, 1.15);
    }
  } else if (layout === "ktv") {
    // Cyber Livehouse & Neon KTV VIP Box (inspired by designer-home proc-ktv-screen / proc-bar-counter)
    // Giant 4K MV wall screen + stage neon platform + U-shaped plush velvet sofa + crystal cocktail table + bar counter
    add(0, 1.95, rear + 0.18, 6.2, 2.65, 0.12, 0x101828);
    add(0, 1.95, rear + 0.24, 5.8, 2.35, 0.06, 0xff2a85); // Neon MV screen
    add(0, 0.22, rear + 1.25, 6.6, 0.44, 1.6, 0x1d1128);  // Stage deck
    occupy(0, rear + 1.25, 6.6, 1.6, 0.5);
    // U-shaped VIP sofa & illuminated glass table
    add(0, 0.36, 2.1, 4.6, 0.68, 0.95, 0x4a154b);
    add(-2.4, 0.36, 0.9, 0.92, 0.68, 2.6, 0x4a154b);
    add(2.4, 0.36, 0.9, 0.92, 0.68, 2.6, 0x4a154b);
    add(0, 0.38, 0.85, 2.4, 0.52, 1.1, 0x00f0ff); // Glowing cocktail table
    occupy(0, 0.85, 2.45, 1.15, 0.6);
    occupy(0, 2.1, 4.65, 1.0, 0.78);
  } else if (layout === "dojo") {
    // Lingnan Wing Chun & Hung Ga Martial Arts Hall (岭南武馆内堂):
    // Ancestral Master plaque & weapon shrine + 3 Wing Chun wooden dummies + tatami training mat + weapon racks
    add(0, 2.15, rear + 0.16, 5.2, 1.85, 0.12, 0x7c1d1d); // Crimson ancestral plaque wall
    add(0, 0.62, rear + 0.75, 3.8, 1.12, 0.72, 0x4a2c18); // Incense & scroll altar table
    occupy(0, rear + 0.75, 3.9, 0.8, 1.2);
    // Tatami central training floor mat
    add(0, 0.03, 0.65, 6.8, 0.05, 4.8, 0xc8b88a);
    // 3 Indoor Wing Chun Wooden Dummies (室内咏春木人桩)
    for (const dx of [-3.6, 0, 3.6]) {
      add(dx, 0.88, rear + 2.35, 0.32, 1.72, 0.32, 0x8d5b34);
      add(dx, 1.18, rear + 2.62, 0.65, 0.09, 0.45, 0x6b4226);
      occupy(dx, rear + 2.35, 0.7, 0.7, 1.75);
    }
  } else if (layout === "policeStation") {
    // GBA Police Command, Evidence Briefing & Real 3D Iron-Bar Detention Cell (拘留所牢房)
    counter(-1.6, rear + 1.8);
    // Tactical Crime Map & Evidence Board on left-rear wall
    add(-1.6, 2.05, rear + 0.16, 5.2, 1.85, 0.1, 0x102542);
    add(-3.0, 2.05, rear + 0.22, 2.0, 1.35, 0.05, 0xe8e2d5); // Case evidence board
    add(-0.4, 2.05, rear + 0.22, 2.2, 1.35, 0.05, 0x00b4d8); // 11-City GIS live dispatch screen
    // Duty officer desks on left wing
    for (const dz of [0.3, 2.2]) {
      add(-3.2, 0.42, dz, 1.8, 0.76, 0.85, 0x3b4d61);
      add(-3.2, 0.96, dz - 0.15, 0.65, 0.42, 0.08, 0x1d2d44);
      occupy(-3.2, dz, 1.85, 0.9, 0.95);
    }
    // Real 3D Iron-Bar Detention Cell (拘留牢房) in right-rear wing (x: 1.6..5.4, z: rear+0.4..rear+4.0)
    const cellX0 = 1.6;
    const cellX1 = 5.4;
    const cellZFront = rear + 4.0;
    const cellZBack = rear + 0.4;
    // Cell floor concrete slab & header lintel
    add((cellX0 + cellX1) * 0.5, 0.04, (cellZFront + cellZBack) * 0.5, cellX1 - cellX0, 0.08, cellZFront - cellZBack, 0x475569);
    add((cellX0 + cellX1) * 0.5, 2.85, cellZFront, cellX1 - cellX0 + 0.16, 0.28, 0.16, 0x1e293b);
    add(cellX0, 2.85, (cellZFront + cellZBack) * 0.5, 0.16, 0.28, cellZFront - cellZBack, 0x1e293b);
    // Vertical steel prison bars along front & left walls
    for (let bx = cellX0; bx <= cellX1; bx += 0.34) {
      add(bx, 1.45, cellZFront, 0.045, 2.75, 0.045, 0x94a3b8);
    }
    for (let bz = cellZBack + 0.3; bz < cellZFront; bz += 0.34) {
      add(cellX0, 1.45, bz, 0.045, 2.75, 0.045, 0x94a3b8);
    }
    // Cell metal bunk bed + mattress + stainless detention bench
    add(cellX1 - 0.75, 0.48, cellZBack + 1.15, 1.1, 0.18, 2.0, 0x334155);
    add(cellX1 - 0.75, 0.62, cellZBack + 1.15, 1.0, 0.12, 1.9, 0x94a3b8); // lower mattress
    add(cellX1 - 0.75, 1.62, cellZBack + 1.15, 1.1, 0.14, 2.0, 0x334155); // upper bunk
    add(cellX0 + 0.65, 0.42, cellZBack + 0.6, 0.9, 0.48, 0.55, 0x64748b); // detention bench
    occupy(cellX1 - 0.75, cellZBack + 1.15, 1.2, 2.1, 1.8);
  } else if (layout === "worldTheater") {
    // Window of the World — Grand 3D Indoor World Performance Theater (世界之窗环球演艺大剧场)
    // Elevated grand stage + golden proscenium arch + glowing Earth backdrop + tiered red velvet seating
    add(0, 0.42, rear + 2.2, 9.6, 0.84, 3.8, 0x1e1b4b); // Main stage platform
    add(0, 2.45, rear + 0.35, 8.2, 3.2, 0.16, 0x0f172a); // Panoramic LED screen
    add(0, 2.5, rear + 0.5, 2.6, 2.4, 0.12, 0x0ea5e9);   // Glowing world-map globe centerpiece
    add(-4.5, 2.3, rear + 3.9, 0.55, 3.8, 0.55, 0xd97706); // Left golden proscenium pillar
    add(4.5, 2.3, rear + 3.9, 0.55, 3.8, 0.55, 0xd97706);  // Right golden proscenium pillar
    add(0, 4.0, rear + 3.9, 9.6, 0.48, 0.65, 0xf59e0b);    // Golden top arch lintel
    occupy(0, rear + 2.2, 9.6, 3.8, 1.2);
    // 3 tiered rows of crimson velvet theater seating
    for (let row = 0; row < 3; row++) {
      const rz = 0.6 + row * 1.45;
      const ry = 0.36 + row * 0.14;
      add(0, ry * 0.5, rz, 8.8, ry, 0.85, 0x312e81);
      add(0, ry + 0.32, rz + 0.25, 8.4, 0.65, 0.18, 0x991b1b); // Red velvet backrest
      occupy(0, rz, 8.8, 0.9, ry + 0.7);
    }
  } else if (layout === "courthouse") {
    // High Court Trial Chamber (inspired by designer-home proc-judge-bench / proc-witness-stand)
    // Elevated judge dais + national emblem backdrop + prosecution & defense desks + public gallery benches
    add(0, 0.25, rear + 1.65, 6.8, 0.48, 2.4, 0x5c3a21);
    add(0, 0.92, rear + 1.85, 4.6, 1.15, 0.88, 0x7c4728); // Judge bench
    add(0, 2.45, rear + 0.16, 2.2, 2.2, 0.12, 0xb81d13);  // Emblem wall
    occupy(0, rear + 1.65, 6.8, 2.4, 1.35);
    // Prosecution & Defense counsel tables
    for (const side of [-2.8, 2.8]) {
      add(side, 0.42, 0.15, 2.2, 0.78, 0.85, 0x6b4423);
      occupy(side, 0.15, 2.25, 0.9, 0.85);
    }
    // Public gallery pews
    for (const gz of [1.85, 3.1]) {
      add(0, 0.36, gz, 6.4, 0.68, 0.65, 0x7f5539);
      occupy(0, gz, 6.4, 0.7, 0.75);
    }
  } else if (layout === "teahouse") {
    // Lingnan Curio & Tatami Tea Salon (inspired by designer-home proc-bogujia / proc-tatami / proc-han-an)
    // Curio display shelf (博古架) + celadon vases + elevated tatami tea platforms + low carved rosewood tea tables
    add(0, 1.35, rear + 0.42, 5.8, 2.45, 0.48, 0x4a2c18); // Bogujia curio shelf
    occupy(0, rear + 0.42, 5.85, 0.55, 2.5);
    for (const tx of [-3.2, 0, 3.2]) {
      for (const tz of [-0.2, 2.2]) {
        add(tx, 0.08, tz, 2.2, 0.14, 1.8, 0xc8b88a); // Tatami mat
        add(tx, 0.32, tz, 1.15, 0.34, 0.72, 0x5c2c16); // Low rosewood tea table
        add(tx, 0.54, tz, 0.28, 0.16, 0.28, 0x72b095); // Celadon tea set
        occupy(tx, tz, 1.25, 0.8, 0.55);
      }
    }
  } else if (layout === "apartment") {
    // Dynamic Multi-Zone Residential Suite (inspired by designer-home FLOORPLAN_LAYOUTS + clearance rules)
    // Automatically scales to building width/depth: Living Lounge (SW), Open Kitchen & Bar (NE), Master Bedroom (NW), Bath (SE)
    const wallH = 2.65;
    // Internal partition wall with doorway between Living and Master Bedroom
    add(-width * 0.22, wallH / 2, -0.6, width * 0.42, wallH, 0.14, 0xe8e2d5);
    occupy(-width * 0.22, -0.6, width * 0.42, 0.18, wallH);
    // Master Bed & Nightstands (NW zone)
    add(-width * 0.26, 0.32, rear + 1.55, 2.1, 0.56, 1.85, 0xd8d2e8);
    add(-width * 0.26, 0.78, rear + 0.7, 2.1, 0.65, 0.16, 0x5e503f);
    occupy(-width * 0.26, rear + 1.55, 2.15, 1.9, 0.95);
    // Open Kitchen Cabinets & Island Counter (NE zone)
    add(width * 0.25, 0.46, rear + 0.55, width * 0.38, 0.9, 0.68, 0x2f4f46);
    add(width * 0.25, 0.93, rear + 0.55, width * 0.39, 0.06, 0.72, 0xf2ece1);
    occupy(width * 0.25, rear + 0.55, width * 0.39, 0.75, 0.98);
    // Living Room Rug, L-Sofa & Smart TV Console (SW zone)
    add(-width * 0.22, 0.02, 1.65, 3.8, 0.03, 2.6, 0x355c7d);
    add(-width * 0.22, 0.38, 2.35, 2.6, 0.68, 0.92, 0xc46a4a);
    add(-width * 0.22, 0.45, 0.25, 1.8, 0.52, 0.45, 0x3d352e);
    add(-width * 0.22, 1.15, 0.22, 1.55, 0.88, 0.07, 0x11161d);
    occupy(-width * 0.22, 2.35, 2.65, 0.96, 0.78);
    occupy(-width * 0.22, 0.25, 1.85, 0.5, 1.45);
    // Dining Nook (SE zone)
    add(width * 0.24, 0.4, 1.45, 1.45, 0.76, 0.95, 0x8d6844);
    occupy(width * 0.24, 1.45, 1.5, 1.0, 0.8);
  } else if (layout === "szNorthHsr") {
    // 🚄 深圳北站宏伟高铁枢纽出发大厅（钢桁架拱顶 + 巨幅LED时刻表 + 8组检票闸机 + 候车座椅阵 + 复兴号站台景观）
    const halfW = width * 0.5;
    // 5 Monumental vaulted steel-truss roof arches + blue glass skylight strips
    for (let i = 0; i < 5; i++) {
      const az = rear + 2.4 + i * ((depth - 4.8) / 4);
      add(0, 8.6, az, width - 0.6, 0.42, 0.48, 0xe2e8f0);
      add(-halfW + 0.55, 4.4, az, 0.65, 8.6, 0.65, 0xcbd5e1);
      add(halfW - 0.55, 4.4, az, 0.65, 8.6, 0.65, 0xcbd5e1);
      add(0, 8.85, az + 1.4, width - 4.0, 0.14, 1.2, 0x38bdf8);
    }
    // Giant High-Speed Rail Departure LED Board on rear concourse wall
    add(0, 5.4, rear + 0.28, Math.min(14.0, width * 0.55), 2.6, 0.18, 0x0f172a);
    add(0, 5.4, rear + 0.40, Math.min(13.2, width * 0.52), 0.22, 0.06, 0x38bdf8);
    add(0, 4.6, rear + 0.40, Math.min(12.4, width * 0.48), 0.18, 0.06, 0xfacc15);
    // Mezzanine commercial balcony gallery along both sides
    for (const sx of [-halfW + 2.2, halfW - 2.2]) {
      add(sx, 4.2, 0, 3.6, 0.28, depth - 3.0, 0xdbeafe);
      add(sx + (sx < 0 ? 1.75 : -1.75), 4.85, 0, 0.08, 1.1, depth - 3.0, 0x38bdf8);
    }
    // 8 Automatic HSR Ticket Turnstile Gates (A1-A8 检票口)
    for (let i = 0; i < 8; i++) {
      const gx = -8.4 + i * 2.4;
      add(gx, 0.58, rear + 3.2, 0.36, 1.15, 1.35, 0x1e3a8a);
      add(gx, 1.22, rear + 3.2, 0.4, 0.14, 0.4, 0x22c55e);
      occupy(gx, rear + 3.2, 0.45, 1.4, 1.25);
    }
    // Central waiting bench islands
    for (const bx of [-5.2, 5.2]) {
      for (const bz of [-1.2, 2.2, 5.4]) {
        add(bx, 0.34, bz, 4.2, 0.46, 0.95, 0x64748b);
        add(bx, 0.68, bz - 0.32, 4.2, 0.48, 0.14, 0x475569);
        occupy(bx, bz, 4.3, 1.05, 0.95);
      }
    }
    // Central HSR Customer Service Island + Fuxinghao model display
    add(0, 0.52, 1.8, 3.4, 1.04, 2.2, 0x1e40af);
    add(0, 1.10, 1.8, 3.55, 0.12, 2.35, 0xf8fafc);
    occupy(0, 1.8, 3.6, 2.4, 1.18);
  } else if (layout === "baoanAirportT3") {
    // ✈️ 深圳宝安国际机场 T3「大飞鱼」航站楼（标志性六边形蜂窝穹顶 + 树形空调柱 + A/B/C 值机岛 + 免税岛 + 航班大屏）
    const halfW = width * 0.5;
    // Iconic White Honeycomb Double-Skin Skylight Ceiling Grid (大飞鱼蜂窝穹顶)
    for (let ix = -3; ix <= 3; ix++) {
      for (let iz = -2; iz <= 2; iz++) {
        add(ix * 3.8, 9.2, iz * 3.8, 3.2, 0.24, 0.38, 0xf8fafc);
        add(ix * 3.8, 9.2, iz * 3.8, 0.38, 0.24, 3.2, 0xf8fafc);
        add(ix * 3.8 + 1.8, 9.35, iz * 3.8 + 1.8, 1.5, 0.12, 1.5, 0x7dd3fc);
      }
    }
    // Sculptural White Tree-Like Air-Conditioning Cones (T3 标志性白色树形空调柱)
    for (const [tx, tz] of [[-9.5, -4.5], [9.5, -4.5], [-9.5, 4.5], [9.5, 4.5]] as const) {
      add(tx, 2.4, tz, 1.15, 4.8, 1.15, 0xf1f5f9);
      add(tx, 5.2, tz, 2.35, 1.4, 2.35, 0xe2e8f0);
      add(tx, 6.1, tz, 2.8, 0.28, 2.8, 0x38bdf8);
      occupy(tx, tz, 1.35, 1.35, 5.0);
    }
    // Giant International Flight Information Board
    add(0, 5.8, rear + 0.3, Math.min(15.0, width * 0.54), 2.5, 0.2, 0x0f172a);
    add(0, 6.2, rear + 0.42, Math.min(14.0, width * 0.50), 0.22, 0.06, 0x22d3ee);
    add(0, 5.3, rear + 0.42, Math.min(13.0, width * 0.46), 0.18, 0.06, 0xfacc15);
    // 3 Check-in Islands (A / B / C 值机岛 + 行李传送带)
    for (const ix of [-7.2, 0, 7.2]) {
      add(ix, 0.52, -2.5, 3.8, 1.04, 1.6, 0xf8fafc);
      add(ix, 1.08, -2.5, 3.95, 0.1, 1.75, 0x0284c7);
      add(ix, 0.28, -4.1, 3.4, 0.52, 0.85, 0x334155);
      add(ix, 2.9, -2.5, 2.8, 0.45, 0.22, 0x0ea5e9);
      occupy(ix, -2.5, 4.0, 2.4, 1.2);
    }
    // Luxury Duty-Free Boutique & Boarding Lounge Seating
    for (const dx of [-5.8, 5.8]) {
      add(dx, 0.56, 4.6, 4.4, 1.12, 1.4, 0x1e293b);
      add(dx, 1.25, 4.6, 4.2, 0.22, 1.2, 0xf59e0b);
      occupy(dx, 4.6, 4.5, 1.5, 1.3);
    }
    // Security Screening Archways leading to Gates
    for (const sx of [-3.2, 0, 3.2]) {
      add(sx - 0.7, 1.3, rear + 2.4, 0.18, 2.6, 0.55, 0x94a3b8);
      add(sx + 0.7, 1.3, rear + 2.4, 0.18, 2.6, 0.55, 0x94a3b8);
      add(sx, 2.55, rear + 2.4, 1.6, 0.22, 0.55, 0x0ea5e9);
    }
    add(-halfW + 0.2, 4.5, 0, 0.25, 9.0, depth - 2.0, 0xe0f2fe);
  } else if (layout === "busTerminal") {
    // 🚌 湾区客运汽车总站（售票窗 + 4个发车检票口 + 候车区 + 班车时刻屏）
    add(0, 3.6, rear + 0.25, Math.min(10.0, width * 0.6), 1.6, 0.15, 0x0f172a);
    add(0, 3.6, rear + 0.34, Math.min(9.2, width * 0.55), 0.18, 0.05, 0xfacc15);
    counter(-4.2, rear + 2.2);
    counter(4.2, rear + 2.2);
    for (let i = 0; i < 4; i++) {
      const gx = -5.4 + i * 3.6;
      add(gx, 1.25, 3.6, 0.25, 2.5, 0.25, 0x0284c7);
      add(gx + 1.2, 2.45, 3.6, 2.4, 0.35, 0.2, 0x0ea5e9);
    }
    for (const bz of [-0.5, 1.6]) {
      add(0, 0.35, bz, 6.8, 0.45, 0.85, 0x475569);
      occupy(0, bz, 6.9, 0.95, 0.8);
    }
  } else if (layout === "metroHubHall") {
    // 🚇 深圳地铁大型换乘站厅（1/4/11号线发光导向梁 + 客服中心 + 自动售票机 + 8组进站闸机）
    add(-width * 0.28, 4.6, 0, 0.45, 0.45, depth - 2.0, 0x16a34a);
    add(0, 4.6, 0, 0.45, 0.45, depth - 2.0, 0xdc2626);
    add(width * 0.28, 4.6, 0, 0.45, 0.45, depth - 2.0, 0x7c3aed);
    // Central glass customer service kiosk
    add(0, 0.55, 1.2, 3.2, 1.1, 2.4, 0x0f766e);
    add(0, 1.75, 1.2, 3.1, 1.2, 2.3, 0x99f6e4);
    occupy(0, 1.2, 3.3, 2.5, 2.4);
    // 6 Ticket Vending Machines along west wall
    for (let i = 0; i < 6; i++) {
      const mz = -4.5 + i * 1.8;
      add(-width * 0.44, 1.05, mz, 0.65, 2.1, 0.95, 0x0284c7);
      occupy(-width * 0.44, mz, 0.75, 1.0, 2.1);
    }
    // 8 Metro Fare Gates
    for (let i = 0; i < 8; i++) {
      const gx = -7.0 + i * 2.0;
      add(gx, 0.52, rear + 3.0, 0.32, 1.04, 1.25, 0x334155);
      add(gx, 1.08, rear + 3.0, 0.34, 0.1, 0.35, 0x22c55e);
      occupy(gx, rear + 3.0, 0.4, 1.3, 1.15);
    }
  } else {
    for (const x of [-width * 0.35, width * 0.35]) {
      for (const z of [rear + 2.6, rear + 6.5, rear + 10.4]) {
        add(x, 0.53, z, 3.45, 1.06, 1.22, 0x9b7860);
        add(x, 1.11, z, 3.52, 0.09, 1.32, 0xd0c8b7);
        add(x, 1.4, z, 2.7, 0.48, 0.95, 0x9daa9e);
        occupy(x, z, 3.52, 1.32, 1.6);
      }
    }
    for (const z of [-1.7, 2.45]) {
      add(0, 0.43, z, 2.45, 0.85, 0.71, 0x82a098);
      add(0, 0.91, z, 2.51, 0.12, 0.74, 0xc4b59c);
      occupy(0, z, 2.51, 0.74, 0.98);
    }
  }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.65 }), parts.length);
  mesh.name = {
    cafe: "咖啡馆吧台与卡座",
    market: "超市收银区与货架",
    classroom: "教室课桌与讲台",
    clinic: "医院候诊与登记",
    mall: "商场店铺与中庭",
    library: "图书馆服务台与书架",
    officeLobby: "办公楼接待大堂",
    restaurant: "广式茶楼与烧腊明档",
    hotel: "五星酒店大堂与礼宾台",
    cinema: "巨幕影院与阶梯观影席",
    gym: "24H 铁馆健身房与力量区",
    ktv: "霓虹 Livehouse 与 KTV 包厢",
    dojo: "岭南武馆木人桩与演武堂",
    policeStation: "警务指挥大厅与刑侦情报板",
    courthouse: "湾区高等法院审判庭",
    teahouse: "岭南非遗茶室与博古架雅座",
    apartment: "精装样板住宅（客餐厨卧全屋）",
    barLounge: "精酿清吧与酒廊吧台",
    techOffice: "科技公司开放办公与会议区",
    villaResort: "度假泳池别墅会客厅",
    villaGlass: "通透玻璃幕墙别墅大厅",
    styleNordic: "北欧轻奢样板间",
    styleLuxury: "轻奢现代样板间",
    styleIndustrial: "工业复古 Loft 样板间",
    styleJapanese: "日式侘寂原木样板间",
    styleChinese: "新中式雅韵大宅样板间",
    convenienceStore: "24H 便利店（7-Eleven / 美宜佳）",
    borderPort: "深港跨境口岸联检大厅",
    nightMarketDiner: "城中村大排档 · 潮汕牛肉火锅",
    barberFashion: "潮牌买手店 & 造型理发沙龙",
    carShowroom: "湾区新能源 4S 店 & 超跑展厅",
    esportsLounge: "赛博电竞网吧 & 桌球棋牌室",
    worldTheater: "世界之窗 · 环球演艺室内大剧场",
    bankHall: "湾区银行网点 & 政务服务中心",
    undergroundParking: "地下超充停车场 & 车库",
    szNorthHsr: "深圳北站 · 宏伟高铁出发大厅",
    baoanAirportT3: "深圳宝安国际机场 · T3 大飞鱼航站楼",
    busTerminal: "湾区长途客运汽车总站大厅",
    metroHubHall: "深圳地铁 · 超级枢纽换乘站厅",
  }[layout];
  mesh.receiveShadow = true;
  const transform = new THREE.Object3D();
  const color = new THREE.Color();
  parts.forEach((part, i) => {
    transform.position.set(...part.position);
    transform.scale.set(...part.scale);
    transform.updateMatrix();
    mesh.setMatrixAt(i, transform.matrix);
    mesh.setColorAt(i, color.setHex(part.color));
  });
  mesh.computeBoundingSphere();
  return { mesh, obstacles };
}
