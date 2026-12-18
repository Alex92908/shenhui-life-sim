import * as THREE from "three";

export type SurvivalBiome = "none" | "island" | "forest";

export interface SurvivalNode {
  id: string;
  kind: "wood" | "stone" | "food" | "water" | "crate";
  label: string;
  x: number;
  z: number;
  harvested: boolean;
  respawnSec: number;
  mesh: THREE.Group;
  beacon: THREE.Mesh;
}

export interface SurvivalHazard {
  id: string;
  name: string;
  x: number;
  z: number;
  angle: number;
  orbitR: number;
  speed: number;
  hp: number;
  cooldown: number;
  mesh: THREE.Group;
}

export interface SurvivalSnapshot {
  biome: SurvivalBiome;
  dayCount: number;
  survivedSec: number;
  hp: number;
  hunger: number;
  thirst: number;
  warmth: number;
  wood: number;
  stone: number;
  rawFood: number;
  cookedFood: number;
  cleanWater: number;
  hasCampfire: boolean;
  hasShelter: boolean;
  hasPurifier: boolean;
  flareLaunched: boolean;
  nearCampfire: boolean;
  nearbyNodeLabel: string | null;
  nearbyHazardName: string | null;
  statusHint: string;
}

export interface WildernessSurvivalSystem {
  start(biome: Exclude<SurvivalBiome, "none">, origin: { x: number; z: number; y: number }): { spawn: { x: number; y: number; z: number }; toast: string };
  stop(): { returnPos: { x: number; y: number; z: number } | null; rewardYuan: number; toast: string };
  isActive(): boolean;
  update(dt: number, playerPos: { x: number; y: number; z: number }, isNight: boolean): { toast?: string; rewardYuan?: number; damage?: number };
  harvestNearby(playerPos: { x: number; z: number }): { ok: boolean; toast: string };
  craft(recipe: "campfire" | "shelter" | "purifier" | "cook" | "eat" | "drink" | "flare", playerPos: { x: number; z: number }): { ok: boolean; toast: string; rewardYuan?: number };
  attackNearbyHazard(playerPos: { x: number; z: number }): { hit: boolean; toast: string };
  snapshot(): SurvivalSnapshot;
  dispose(): void;
}

export function createWildernessSurvivalSystem(scene: THREE.Scene): WildernessSurvivalSystem {
  const root = new THREE.Group();
  root.name = "world2-wilderness-survival";
  root.visible = false;
  scene.add(root);

  let biome: SurvivalBiome = "none";
  let anchor = { x: 0, y: 0, z: 0 };
  let returnPos: { x: number; y: number; z: number } | null = null;
  let survivedSec = 0;
  let hp = 100;
  let hunger = 100;
  let thirst = 100;
  let warmth = 100;
  let wood = 2;
  let stone = 1;
  let rawFood = 1;
  let cookedFood = 0;
  let cleanWater = 1;
  let hasCampfire = false;
  let hasShelter = false;
  let hasPurifier = false;
  let flareLaunched = false;
  let campfirePos: { x: number; z: number } | null = null;
  let flameMesh: THREE.Mesh | null = null;
  let flameLight: THREE.PointLight | null = null;
  let flareMesh: THREE.Mesh | null = null;
  let flareY = 0;
  let nearCampfire = false;
  let nearbyNodeLabel: string | null = null;
  let nearbyHazardName: string | null = null;
  let statusHint = "按 F 采集木材/石块/野果，搭建篝火与庇护所存活并点燃求救信号！";

  const nodes: SurvivalNode[] = [];
  const hazards: SurvivalHazard[] = [];
  const builtMeshes: THREE.Object3D[] = [];
  const envMeshes: THREE.Object3D[] = [];

  const clearWorld = () => {
    for (const o of [...envMeshes, ...builtMeshes]) {
      root.remove(o);
      o.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose();
          if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
          else child.material.dispose();
        }
      });
    }
    for (const n of nodes) {
      root.remove(n.mesh);
      n.mesh.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose();
          if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
          else child.material.dispose();
        }
      });
    }
    for (const h of hazards) {
      root.remove(h.mesh);
      h.mesh.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose();
          if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
          else child.material.dispose();
        }
      });
    }
    envMeshes.length = 0;
    builtMeshes.length = 0;
    nodes.length = 0;
    hazards.length = 0;
    campfirePos = null;
    flameMesh = null;
    flameLight = null;
    flareMesh = null;
  };

  const makeNodeMesh = (kind: SurvivalNode["kind"], currentBiome: Exclude<SurvivalBiome, "none">): { group: THREE.Group; beacon: THREE.Mesh } => {
    const g = new THREE.Group();
    if (kind === "wood") {
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.22, 1.55, 8),
        new THREE.MeshStandardMaterial({ color: currentBiome === "island" ? 0x8b6b4a : 0x5c3d24, roughness: 0.92 }),
      );
      trunk.rotation.z = Math.PI * 0.46;
      trunk.position.y = 0.22;
      g.add(trunk);
    } else if (kind === "stone") {
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.55, 0),
        new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.94 }),
      );
      rock.scale.set(1.25, 0.72, 1.05);
      rock.position.y = 0.32;
      g.add(rock);
    } else if (kind === "food") {
      const bush = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.62, 1),
        new THREE.MeshStandardMaterial({ color: currentBiome === "island" ? 0x3f7d20 : 0x166534, roughness: 0.86 }),
      );
      bush.position.y = 0.55;
      g.add(bush);
      const fruitMat = new THREE.MeshStandardMaterial({ color: currentBiome === "island" ? 0x713f12 : 0xef4444, roughness: 0.55 });
      for (const [fx, fy, fz] of [[-0.25, 0.72, 0.35], [0.28, 0.65, 0.28], [0, 0.88, -0.22]] as const) {
        const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), fruitMat);
        fruit.position.set(fx, fy, fz);
        g.add(fruit);
      }
    } else if (kind === "water") {
      const pool = new THREE.Mesh(
        new THREE.CylinderGeometry(1.6, 1.7, 0.14, 18),
        new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.18, metalness: 0.15, transparent: true, opacity: 0.85 }),
      );
      pool.position.y = 0.08;
      g.add(pool);
    } else {
      const crate = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 0.68, 0.72),
        new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.84 }),
      );
      crate.position.y = 0.35;
      g.add(crate);
    }
    const beaconCol = kind === "wood" ? 0xf59e0b : kind === "stone" ? 0x94a3b8 : kind === "food" ? 0x22c55e : kind === "water" ? 0x38bdf8 : 0xfacc15;
    const beacon = new THREE.Mesh(
      new THREE.TorusGeometry(0.46, 0.032, 8, 18),
      new THREE.MeshBasicMaterial({ color: beaconCol, transparent: true, opacity: 0.78 }),
    );
    beacon.rotation.x = Math.PI / 2;
    beacon.position.y = 1.25;
    g.add(beacon);
    return { group: g, beacon };
  };

  const buildBiomeScene = (nextBiome: Exclude<SurvivalBiome, "none">) => {
    clearWorld();
    const isIsland = nextBiome === "island";

    // Procedural organic ground texture (rippled tropical sand OR rich mossy forest soil)
    let groundTex: THREE.CanvasTexture | null = null;
    if (typeof document !== "undefined") {
      const c = document.createElement("canvas");
      c.width = 256; c.height = 256;
      const ctx = c.getContext("2d");
      if (ctx) {
        ctx.fillStyle = isIsland ? "#d8be85" : "#2e4c2e";
        ctx.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 1200; i++) {
          const rx = (i * 73) % 256;
          const ry = (i * 137) % 256;
          ctx.fillStyle = isIsland
            ? (i % 2 === 0 ? "rgba(255,244,210,0.22)" : "rgba(160,130,80,0.20)")
            : (i % 3 === 0 ? "rgba(32,64,34,0.34)" : i % 3 === 1 ? "rgba(86,118,56,0.24)" : "rgba(68,52,36,0.26)");
          ctx.fillRect(rx, ry, 3 + (i % 4), 2 + (i % 3));
        }
        groundTex = new THREE.CanvasTexture(c);
        groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
        groundTex.repeat.set(14, 14);
      }
    }

    // 1. Sculpted 3D survival terrain plateau (isolated offshore island OR deep mountain forest)
    const groundGeo = new THREE.CylinderGeometry(isIsland ? 38 : 44, isIsland ? 46 : 52, 0.85, 48);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: groundTex ?? undefined,
      roughness: 0.93,
      metalness: 0.02,
    });
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.position.y = -0.42;
    groundMesh.receiveShadow = true;
    root.add(groundMesh);
    envMeshes.push(groundMesh);

    if (isIsland) {
      // Vast 360° turquoise tropical ocean stretching to the horizon (zero city buildings!)
      const oceanGeo = new THREE.RingGeometry(36.5, 420, 64);
      const oceanMat = new THREE.MeshStandardMaterial({
        color: 0x0369a1,
        roughness: 0.18,
        metalness: 0.18,
        side: THREE.DoubleSide,
      });
      const ocean = new THREE.Mesh(oceanGeo, oceanMat);
      ocean.rotation.x = -Math.PI / 2;
      ocean.position.y = -0.25;
      root.add(ocean);
      envMeshes.push(ocean);

      // Shallow turquoise lagoon reef collar around the sandbar
      const lagoonGeo = new THREE.RingGeometry(36.5, 58, 48);
      const lagoonMat = new THREE.MeshStandardMaterial({
        color: 0x14b8a6,
        roughness: 0.20,
        metalness: 0.10,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      });
      const lagoon = new THREE.Mesh(lagoonGeo, lagoonMat);
      lagoon.rotation.x = -Math.PI / 2;
      lagoon.position.y = -0.20;
      root.add(lagoon);
      envMeshes.push(lagoon);

      // Ring of curved multi-segment tropical coconut palms & volcanic coastal boulders
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7c5836, roughness: 0.90 });
      const leafMat = new THREE.MeshStandardMaterial({ color: 0x2a6b2c, roughness: 0.80 });
      const rockMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.94 });
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2 + 0.14;
        const r = 15 + (i % 4) * 5.2;
        const px = Math.cos(a) * r;
        const pz = Math.sin(a) * r;
        const palm = new THREE.Group();
        // Gently curved 2-segment trunk
        const lowerT = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.28, 3.4, 8), trunkMat);
        lowerT.position.set(0, 1.7, 0);
        lowerT.rotation.z = 0.08;
        const upperT = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.20, 3.4, 8), trunkMat);
        upperT.position.set(0.38, 4.9, 0);
        upperT.rotation.z = 0.18;
        palm.add(lowerT, upperT);
        for (let f = 0; f < 7; f++) {
          const fa = (f / 7) * Math.PI * 2;
          const frond = new THREE.Mesh(new THREE.ConeGeometry(0.68, 3.1, 5), leafMat);
          frond.scale.set(1.0, 1.0, 0.35);
          frond.position.set(0.72 + Math.cos(fa) * 1.25, 6.45, Math.sin(fa) * 1.25);
          frond.rotation.z = -Math.PI * 0.38;
          frond.rotation.y = -fa;
          palm.add(frond);
        }
        palm.position.set(px, 0, pz);
        palm.rotation.y = a;
        root.add(palm);
        envMeshes.push(palm);
      }
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + 0.4;
        const r = 26 + (i % 3) * 3.8;
        const boulder = new THREE.Mesh(new THREE.DodecahedronGeometry(1.5 + (i % 3) * 0.55, 1), rockMat);
        boulder.scale.set(1.35, 0.68, 1.15);
        boulder.position.set(Math.cos(a) * r, 0.52, Math.sin(a) * r);
        root.add(boulder);
        envMeshes.push(boulder);
      }
    } else {
      // Deep mountain rainforest perimeter wall: 60 multi-tier pines & broadleaf banyans + rocky cliffs!
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3525, roughness: 0.92 });
      const canopyMat1 = new THREE.MeshStandardMaterial({ color: 0x1b4d2b, roughness: 0.88 });
      const canopyMat2 = new THREE.MeshStandardMaterial({ color: 0x2d6a36, roughness: 0.88 });
      const canopyMat3 = new THREE.MeshStandardMaterial({ color: 0x3b7a38, roughness: 0.86 });
      const cliffMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.95 });
      for (let i = 0; i < 56; i++) {
        const a = (i / 56) * Math.PI * 2 + (i % 3) * 0.05;
        const r = 13.5 + (i % 6) * 5.2;
        const tree = new THREE.Group();
        const h = 7.5 + (i % 4) * 2.4;
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, h, 7), trunkMat);
        trunk.position.y = h * 0.5;
        tree.add(trunk);
        if (i % 2 === 0) {
          // Layered 3-tier Masson pine silhouette
          for (let tier = 0; tier < 3; tier++) {
            const c = new THREE.Mesh(new THREE.ConeGeometry(2.9 - tier * 0.65, 3.8 - tier * 0.4, 7), canopyMat1);
            c.position.y = h - 1.2 + tier * 2.1;
            tree.add(c);
          }
        } else {
          // Multi-lobe subtropical banyan crown
          const c1 = new THREE.Mesh(new THREE.IcosahedronGeometry(2.7, 1), canopyMat2);
          c1.scale.set(1.25, 0.78, 1.2);
          c1.position.y = h + 0.4;
          const c2 = new THREE.Mesh(new THREE.IcosahedronGeometry(2.0, 1), canopyMat3);
          c2.position.set(1.1, h + 1.2, 0.7);
          tree.add(c1, c2);
        }
        tree.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
        root.add(tree);
        envMeshes.push(tree);
      }
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const cliff = new THREE.Mesh(new THREE.DodecahedronGeometry(6.5 + (i % 3) * 2.2, 1), cliffMat);
        cliff.scale.set(1.6, 1.4, 1.2);
        cliff.position.set(Math.cos(a) * 44, 3.8, Math.sin(a) * 44);
        root.add(cliff);
        envMeshes.push(cliff);
      }
    }

    // 2. Spawn interactive 3D resource nodes
    const nodeSpecs: Array<[SurvivalNode["kind"], string, number, number]> = isIsland
      ? [
          ["wood", "海滩浮木 (+2木材)", -5.2, -4.5],
          ["wood", "枯椰树干 (+2木材)", 6.4, -3.8],
          ["wood", "沉船木板 (+2木材)", -8.5, 5.2],
          ["stone", "海蚀礁石 (+2石块)", 4.8, 5.5],
          ["stone", "海岸燧石 (+2石块)", -4.2, 8.2],
          ["food", "热带椰子丛 (+2鲜果)", 8.5, 2.0],
          ["food", "野生香蕉灌木 (+2鲜果)", -7.5, -7.8],
          ["water", "天然岩石雨水洼 (+2清水)", 1.5, -8.5],
          ["crate", "冲岸求生补给箱 (+木材/石块/鲜果)", -11.5, -1.5],
          ["crate", "失事游艇应急箱 (+木材/石块/清水)", 11.2, -6.4],
        ]
      : [
          ["wood", "倒伏松木 (+2木材)", -5.5, -4.2],
          ["wood", "林间干柴堆 (+2木材)", 6.2, -4.6],
          ["wood", "风折樟木 (+2木材)", -9.2, 4.8],
          ["stone", "山涧青石 (+2石块)", 5.2, 5.2],
          ["stone", "苔藓花岗岩 (+2石块)", -3.8, 8.8],
          ["food", "野生树莓灌木 (+2野果)", 8.2, 1.5],
          ["food", "林下松茸丛 (+2野果)", -7.2, -8.2],
          ["water", "清澈山泉溪潭 (+2山泉水)", 0.8, -8.8],
          ["crate", "护林员补给箱 (+木材/石块/野果)", -11.8, -2.2],
          ["crate", "登山者遗留背包 (+木材/石块/清水)", 10.6, -6.2],
        ];
    nodeSpecs.forEach(([kind, label, lx, lz], idx) => {
      const { group, beacon } = makeNodeMesh(kind, nextBiome);
      group.position.set(lx, 0, lz);
      root.add(group);
      nodes.push({ id: `surv-node-${idx}`, kind, label, x: lx, z: lz, harvested: false, respawnSec: 0, mesh: group, beacon });
    });

    // 3. Spawn patrolling 3D wilderness hazards (Island giant crabs / Forest wild boars)
    const hazardSpecs = isIsland
      ? [
          { name: "巨型椰子蟹", r: 12.5, spd: 0.42, phase: 0.5 },
          { name: "滩涂毒鳄", r: 16.5, spd: -0.35, phase: 2.8 },
        ]
      : [
          { name: "山林野猪", r: 13.0, spd: 0.48, phase: 0.8 },
          { name: "密林孤狼", r: 17.5, spd: -0.55, phase: 3.4 },
        ];
    hazardSpecs.forEach((hs, idx) => {
      const hg = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 0.65, 0.72),
        new THREE.MeshStandardMaterial({ color: isIsland ? 0xb91c1c : 0x3f2e21, roughness: 0.85 }),
      );
      body.position.y = 0.45;
      const head = new THREE.Mesh(
        new THREE.BoxGeometry(0.46, 0.42, 0.48),
        new THREE.MeshStandardMaterial({ color: isIsland ? 0xdc2626 : 0x292018, roughness: 0.85 }),
      );
      head.position.set(0.68, 0.52, 0);
      hg.add(body, head);
      root.add(hg);
      hazards.push({
        id: `surv-haz-${idx}`,
        name: hs.name,
        x: Math.cos(hs.phase) * hs.r,
        z: Math.sin(hs.phase) * hs.r,
        angle: hs.phase,
        orbitR: hs.r,
        speed: hs.spd,
        hp: 100,
        cooldown: 0,
        mesh: hg,
      });
    });
  };

  const api: WildernessSurvivalSystem = {
    start(nextBiome, origin) {
      biome = nextBiome;
      returnPos = { ...origin };
      // Relocate to true remote offshore island / deep mountain wilderness coordinates (ZERO city buildings or street NPCs!)
      anchor = nextBiome === "island"
        ? { x: 52_000, y: 0.2, z: -18_000 }
        : { x: 48_000, y: 0.2, z: -24_000 };
      root.position.set(anchor.x, anchor.y, anchor.z);
      survivedSec = 0;
      hp = 100;
      hunger = 92;
      thirst = 90;
      warmth = 95;
      wood = 2;
      stone = 1;
      rawFood = 1;
      cookedFood = 0;
      cleanWater = 1;
      hasCampfire = false;
      hasShelter = false;
      hasPurifier = false;
      flareLaunched = false;
      buildBiomeScene(nextBiome);
      root.visible = true;
      const title = nextBiome === "island" ? "🏝️ 孤岛荒野求生" : "🌲 密林荒野求生";
      statusHint = `已进入【${title}】！按 F 采集周边 3D 资源，建造篝火/庇护所并点燃求救信号撤离！`;
      return {
        spawn: { x: anchor.x, y: anchor.y + 0.15, z: anchor.z + 2.5 },
        toast: statusHint,
      };
    },
    stop() {
      const prev = returnPos;
      const bonus = flareLaunched ? 3500 : Math.min(1200, Math.round(survivedSec * 8));
      biome = "none";
      root.visible = false;
      clearWorld();
      returnPos = null;
      return {
        returnPos: prev,
        rewardYuan: bonus,
        toast: flareLaunched
          ? `🚁 救援直升机已接你安全返回大湾区！求生圆满成功 +¥${bonus}`
          : `🏕️ 已结束荒野求生返回城市（坚持 ${Math.round(survivedSec)} 秒，补贴 +¥${bonus}）`,
      };
    },
    isActive() {
      return biome !== "none";
    },
    update(dt, playerPos, isNight) {
      if (biome === "none") return {};
      const cdt = Math.min(0.1, dt);
      survivedSec += cdt;

      const lx = playerPos.x - anchor.x;
      const lz = playerPos.z - anchor.z;

      // Vitals decay
      hunger = Math.max(0, hunger - cdt * 0.42);
      thirst = Math.max(0, thirst - cdt * 0.58);
      nearCampfire = Boolean(campfirePos && Math.hypot(lx - campfirePos.x, lz - campfirePos.z) < 5.5);
      if (nearCampfire) {
        warmth = Math.min(100, warmth + cdt * 5.2);
      } else {
        warmth = Math.max(0, warmth - cdt * (isNight ? 0.85 : 0.18));
      }
      if (hunger <= 1 || thirst <= 1 || warmth <= 1) {
        hp = Math.max(5, hp - cdt * 1.4);
      } else if (nearCampfire && hunger > 45 && thirst > 45) {
        hp = Math.min(100, hp + cdt * 1.2);
      }

      // Animate campfire flame & soaring rescue flare
      if (flameMesh) {
        const flicker = 0.88 + Math.sin(survivedSec * 14) * 0.16;
        flameMesh.scale.set(1, flicker, 1);
      }
      if (flareMesh && flareLaunched) {
        flareY = Math.min(85, flareY + cdt * 24);
        flareMesh.position.y = flareY;
      }

      // Node respawn & proximity check
      let bestNode: SurvivalNode | null = null;
      let bestNodeDist = 3.6;
      for (const n of nodes) {
        if (n.harvested) {
          n.respawnSec -= cdt;
          if (n.respawnSec <= 0) {
            n.harvested = false;
            n.mesh.visible = true;
          }
        } else {
          n.beacon.position.y = 1.25 + Math.sin(survivedSec * 3.2 + n.x) * 0.14;
          const d = Math.hypot(lx - n.x, lz - n.z);
          if (d < bestNodeDist) {
            bestNodeDist = d;
            bestNode = n;
          }
        }
      }
      nearbyNodeLabel = bestNode ? bestNode.label : null;

      // Patrolling wilderness hazards (repelled by campfire!)
      let nearHaz: SurvivalHazard | null = null;
      let damage = 0;
      let toast: string | undefined;
      for (const h of hazards) {
        if (h.hp <= 0) continue;
        h.angle += h.speed * cdt;
        h.x = Math.cos(h.angle) * h.orbitR;
        h.z = Math.sin(h.angle) * h.orbitR;
        h.mesh.position.set(h.x, 0, h.z);
        h.mesh.rotation.y = -h.angle;
        if (h.cooldown > 0) h.cooldown = Math.max(0, h.cooldown - cdt);
        const d = Math.hypot(lx - h.x, lz - h.z);
        if (d < 4.5) nearHaz = h;
        if (d < 2.2 && !nearCampfire && h.cooldown <= 0) {
          h.cooldown = 3.2;
          damage = 12;
          hp = Math.max(5, hp - damage);
          toast = `⚠️ 遭到【${h.name}】袭击 -12 生命！靠近篝火驱兽或按 J 反击猎取生肉！`;
        }
      }
      nearbyHazardName = nearHaz ? nearHaz.name : null;

      return { toast, damage };
    },
    harvestNearby(playerPos) {
      if (biome === "none") return { ok: false, toast: "" };
      const lx = playerPos.x - anchor.x;
      const lz = playerPos.z - anchor.z;
      let best: SurvivalNode | null = null;
      let bestD = 4.2;
      for (const n of nodes) {
        if (n.harvested) continue;
        const d = Math.hypot(lx - n.x, lz - n.z);
        if (d < bestD) { bestD = d; best = n; }
      }
      if (!best) return { ok: false, toast: "附近 4m 内没有可采集的 3D 资源点，请走向发光光环！" };
      best.harvested = true;
      best.respawnSec = 28;
      best.mesh.visible = false;
      if (best.kind === "wood") { wood += 2; return { ok: true, toast: `🪵 采集【${best.label}】成功（木材 ${wood}）` }; }
      if (best.kind === "stone") { stone += 2; return { ok: true, toast: `🪨 采集【${best.label}】成功（石块 ${stone}）` }; }
      if (best.kind === "food") { rawFood += 2; return { ok: true, toast: `🥥 采集【${best.label}】成功（食材 ${rawFood}）` }; }
      if (best.kind === "water") { cleanWater += 2; return { ok: true, toast: `💧 收集【${best.label}】成功（清水 ${cleanWater}）` }; }
      wood += 2; stone += 1; rawFood += 1; cleanWater += 1;
      return { ok: true, toast: `📦 打开【${best.label}】！获得 木材+2、石块+1、鲜果+1、清水+1！` };
    },
    craft(recipe, playerPos) {
      if (biome === "none") return { ok: false, toast: "" };
      const lx = playerPos.x - anchor.x;
      const lz = playerPos.z - anchor.z;
      if (recipe === "campfire") {
        if (wood < 3 || stone < 2) return { ok: false, toast: "建造篝火需要 3 木材 + 2 石块！" };
        wood -= 3; stone -= 2;
        hasCampfire = true;
        campfirePos = { x: lx + 1.8, z: lz - 1.6 };
        const cg = new THREE.Group();
        cg.position.set(campfirePos.x, 0, campfirePos.z);
        const stoneMat = new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.94 });
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), stoneMat);
          st.position.set(Math.cos(a) * 0.58, 0.14, Math.sin(a) * 0.58);
          cg.add(st);
        }
        const logMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.9 });
        for (let i = 0; i < 3; i++) {
          const log = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.95, 6), logMat);
          log.rotation.z = Math.PI * 0.45;
          log.rotation.y = (i / 3) * Math.PI;
          log.position.y = 0.14;
          cg.add(log);
        }
        flameMesh = new THREE.Mesh(
          new THREE.ConeGeometry(0.36, 0.92, 7),
          new THREE.MeshBasicMaterial({ color: 0xf97316 }),
        );
        flameMesh.position.y = 0.52;
        flameLight = new THREE.PointLight(0xff922b, 3.6, 14);
        flameLight.position.y = 1.05;
        cg.add(flameMesh, flameLight);
        root.add(cg);
        builtMeshes.push(cg);
        return { ok: true, toast: "🔥 已在眼前搭建 3D 篝火！靠近可回暖、驱兽并烤制热食！" };
      }
      if (recipe === "shelter") {
        if (wood < 4 || stone < 1) return { ok: false, toast: "搭建原木庇护所需要 4 木材 + 1 石块！" };
        wood -= 4; stone -= 1;
        hasShelter = true;
        const sg = new THREE.Group();
        sg.position.set(lx - 2.6, 0, lz - 2.2);
        const roofMat = new THREE.MeshStandardMaterial({ color: biome === "island" ? 0x65a30d : 0x5c3d24, roughness: 0.9 });
        const leftSlope = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 2.8), roofMat);
        leftSlope.position.set(-0.82, 1.05, 0);
        leftSlope.rotation.z = 0.68;
        const rightSlope = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 2.8), roofMat);
        rightSlope.position.set(0.82, 1.05, 0);
        rightSlope.rotation.z = -0.68;
        sg.add(leftSlope, rightSlope);
        root.add(sg);
        builtMeshes.push(sg);
        hp = Math.min(100, hp + 30);
        warmth = Math.min(100, warmth + 35);
        return { ok: true, toast: "⛺ 已建成 3D 原木庇护所！生命+30、体温+35！" };
      }
      if (recipe === "purifier") {
        if (wood < 2 || stone < 2) return { ok: false, toast: "制作滤水/海水蒸馏器需要 2 木材 + 2 石块！" };
        wood -= 2; stone -= 2;
        hasPurifier = true;
        cleanWater += 3;
        const pg = new THREE.Group();
        pg.position.set(lx + 2.4, 0, lz + 1.8);
        const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.45, 0.55, 10), new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35 }));
        basin.position.y = 0.28;
        pg.add(basin);
        root.add(pg);
        builtMeshes.push(pg);
        return { ok: true, toast: "💧 已建成 3D 净水/海水蒸馏器！立即产出 +3 份纯净饮用水！" };
      }
      if (recipe === "cook") {
        if (!hasCampfire) return { ok: false, toast: "需要先搭建 3D 篝火才能烤制热食！" };
        if (rawFood < 1) return { ok: false, toast: "没有生食材/鲜果，先按 F 采集或狩猎野兽！" };
        rawFood -= 1;
        cookedFood += 1;
        return { ok: true, toast: `🍖 在篝火上烤制出香喷喷的热食！（热食 ${cookedFood}）` };
      }
      if (recipe === "eat") {
        if (cookedFood > 0) {
          cookedFood -= 1;
          hunger = Math.min(100, hunger + 45);
          hp = Math.min(100, hp + 18);
          return { ok: true, toast: "🍖 享用篝火热食！饱食度+45、生命+18！" };
        }
        if (rawFood > 0) {
          rawFood -= 1;
          hunger = Math.min(100, hunger + 22);
          return { ok: true, toast: "🥥 食用生鲜野果！饱食度+22（烤熟后效果翻倍）" };
        }
        return { ok: false, toast: "背包没有食物，请先按 F 采集！" };
      }
      if (recipe === "drink") {
        if (cleanWater < 1) return { ok: false, toast: "没有清水，请到水潭按 F 取水或建造净水器！" };
        cleanWater -= 1;
        thirst = Math.min(100, thirst + 48);
        return { ok: true, toast: "💧 畅饮干净淡水！水分+48！" };
      }
      if (recipe === "flare") {
        if (wood < 4 || stone < 2) return { ok: false, toast: "发射求救烽火信号需要 4 木材 + 2 石块！" };
        wood -= 4; stone -= 2;
        flareLaunched = true;
        flareY = 1.5;
        flareMesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.65, 12, 10),
          new THREE.MeshBasicMaterial({ color: 0xff2d55 }),
        );
        flareMesh.position.set(lx, flareY, lz);
        root.add(flareMesh);
        builtMeshes.push(flareMesh);
        return { ok: true, rewardYuan: 3500, toast: "🆘 红色求救信号弹直冲云霄！海事/山林救援队已锁定你的坐标（奖励 +¥3,500）！" };
      }
      return { ok: false, toast: "" };
    },
    attackNearbyHazard(playerPos) {
      if (biome === "none") return { hit: false, toast: "" };
      const lx = playerPos.x - anchor.x;
      const lz = playerPos.z - anchor.z;
      for (const h of hazards) {
        if (h.hp <= 0) continue;
        if (Math.hypot(lx - h.x, lz - h.z) < 5.5) {
          h.hp = 0;
          h.mesh.visible = false;
          rawFood += 3;
          return { hit: true, toast: `🥩 击退【${h.name}】并收获 +3 份鲜肉！快回篝火烤制！` };
        }
      }
      return { hit: false, toast: "" };
    },
    snapshot() {
      return {
        biome,
        dayCount: 1 + Math.floor(survivedSec / 90),
        survivedSec: Math.round(survivedSec),
        hp: Math.round(hp),
        hunger: Math.round(hunger),
        thirst: Math.round(thirst),
        warmth: Math.round(warmth),
        wood,
        stone,
        rawFood,
        cookedFood,
        cleanWater,
        hasCampfire,
        hasShelter,
        hasPurifier,
        flareLaunched,
        nearCampfire,
        nearbyNodeLabel,
        nearbyHazardName,
        statusHint,
      };
    },
    dispose() {
      clearWorld();
      scene.remove(root);
    },
  };
  return api;
}
