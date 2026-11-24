import * as THREE from "three";

export type CommercialLayout = "cafe" | "market" | "mall" | "classroom" | "clinic" | "library" | "officeLobby";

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
  { x: -3.6, z: 1.7 }, { x: 3.6, z: 1.7 }, { x: -3.6, z: -0.8 },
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
    add(x, 1.07, z, 3.66, 0.10, 0.96, 0xc5bbab);
    add(x + 0.83, 1.27, z - 0.10, 0.43, 0.29, 0.10, 0x354645);
    occupy(x, z, 3.66, 0.96, 1.13);
  };
  if (layout === "cafe") {
    add(0.7, 0.51, rear + 1.65, 5.4, 1.02, 0.83, 0x855e42);
    add(0.7, 1.065, rear + 1.65, 5.55, 0.09, 0.93, 0xc6baaa);
    occupy(0.7, rear + 1.65, 5.55, 0.93, 1.10);
    add(1.4, 1.38, rear + 1.87, 1.40, 0.51, 0.28, 0x567174);
    add(1.4, 1.14, rear + 2.045, 1.40, 0.08, 0.52, 0x304443);
    for (const x of [-1.34, -0.95, -0.52]) {
      add(x, 1.18, rear + 1.64, 0.22, 0.15, 0.22, 0xe6d9b7);
    }
    for (const { x, z } of CAFE_TABLES) {
      const sx = Math.sign(x) * (width / 2 - 0.41);
      add(sx, 0.443, z, 0.67, 0.17, 1.66, 0x557169);
      add(sx + Math.sign(x) * 0.25, 0.75, z, 0.16, 0.57, 1.64, 0x557169);
      add(sx, 0.21, z, 0.57, 0.43, 1.58, 0x96785d);
      occupy(sx, z, 0.74, 1.66, 1.0);
    }
  } else if (layout === "market") {
    const colors = [0x597c8c, 0xcf9864, 0x87a089, 0xdab878, 0xb86e65, 0xe5dfc6];
    for (const x of [-4.15, 0, 4.15]) {
      for (const z of [rear + 2.3, rear + 5.7]) {
        const shelfWidth = 2.55, shelfDepth = 0.78;
        occupy(x, z, shelfWidth, shelfDepth, 1.68);
        add(x, 0.81, z, shelfWidth, 1.62, 0.052, 0x768a91);
        for (const side of [-1, 1]) add(x + side * 1.25, 0.80, z, 0.07, 1.60, shelfDepth, 0x87979b);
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
    for (const x of [-2.3, 2.3]) {
      const z = depth / 2 - 2.04;
      add(x, 0.44, z, 2.6, 0.88, 0.78, 0x607882);
      add(x - 0.28, 0.91, z, 1.7, 0.06, 0.74, 0x3f4d52);
      add(x + 1.03, 1.12, z, 0.4, 0.32, 0.1, 0x2a393d);
      occupy(x, z, 2.6, 0.78, 0.96);
    }
  } else if (layout === "classroom") {
    add(0, 1.96, rear + 0.19, 5.6, 1.43, 0.09, 0x294c43);
    add(0, 1.22, rear + 0.22, 5.7, 0.06, 0.18, 0xb9c2bc);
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
    for (const x of [-4.25, 4.25]) {
      add(x, 1.36, rear + 2.25, 0.09, 2.72, 3.65, 0xc0d4d0);
      occupy(x, rear + 2.25, 0.12, 3.65, 2.7);
      add(x * 1.32, 0.64, rear + 2.6, 0.89, 0.21, 2.0, 0x86a49e);
      add(x * 1.32, 0.34, rear + 2.6, 0.73, 0.65, 1.72, 0x93a0a0);
      occupy(x * 1.32, rear + 2.6, 0.9, 2, 0.77);
    }
    add(0, 0.54, rear + 1.4, 4.7, 1.08, 0.81, 0x729998);
    add(0, 1.12, rear + 1.4, 4.8, 0.09, 0.9, 0xe3e8e2);
    occupy(0, rear + 1.4, 4.8, 0.9, 1.17);
    for (const x of [-4.4, 4.4]) for (const z of [0.6, 2.8]) {
      add(x, 0.45, z, 2.0, 0.13, 0.57, 0x78928a);
      add(x, 0.68, z - 0.23, 2.0, 0.46, 0.10, 0x78928a);
      add(x, 0.22, z, 1.85, 0.43, 0.27, 0x9aadaa);
      occupy(x, z, 2.0, 0.58, 0.91);
    }
  } else if (layout === "library") {
    counter(4.25, rear + 1.55);
    for (const x of [-4.6, 0]) for (const z of [rear + 1.8, rear + 4.4]) {
      occupy(x, z, 2.92, 0.76, 1.63);
      add(x, 0.81, z, 2.9, 1.62, 0.10, 0x64554a);
      for (const side of [-1, 1]) add(x + 1.43 * side, 0.81, z, 0.06, 1.62, 0.76, 0x9b8165);
      for (const y of [0.23, 0.62, 1.01, 1.59]) add(x, y, z, 2.9, 0.055, 0.76, 0xaf9477);
      const covers = [0x586f82, 0xb08363, 0x755c76, 0x637b68, 0xc0a577];
      for (const base of [0.38, 0.77, 1.16]) for (let i = 0; i < 15; i++) {
        const h = 0.17 + 0.026 * (i % 4);
        add(x - 1.27 + i * 0.18, base - 0.12 + h / 2, z + 0.18, 0.15, h, 0.3, covers[(i + Math.round(base * 10)) % covers.length]!);
      }
    }
  } else if (layout === "officeLobby") {
    counter(0, rear + 2.25);
    add(0, 1.53, rear + 0.21, 5.8, 3.02, 0.18, 0x56736c);
    occupy(0, rear + 0.21, 5.8, 0.18, 3.04);
    for (const x of [-5.5, 5.5]) {
      add(x, 0.012, 1.2, 3.4, 0.022, 2.75, 0x798b84);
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
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.7 }), parts.length);
  mesh.name = { cafe: "咖啡馆吧台与卡座", market: "超市收银区与货架", classroom: "教室课桌与讲台", clinic: "医院候诊与登记", mall: "商场店铺与中庭",
    library: "图书馆服务台与书架", officeLobby: "办公楼接待大堂" }[layout];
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
