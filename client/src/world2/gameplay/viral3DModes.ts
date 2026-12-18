import * as THREE from "three";
import { playClubBeat, playWaterSplash } from "../audio/gameFeelAudio";

// ============================================================================
// 1. 📦 搜打撤：大湾区码头「暗区突围」 (Extraction Raid 3D System)
// ============================================================================

export interface RaidLootItem {
  id: string;
  name: string;
  icon: string;
  value: number;
  rarity: "gold" | "purple" | "blue";
  collected: boolean;
  pos: THREE.Vector3;
  mesh: THREE.Group;
}

export interface RaidHudState {
  active: boolean;
  timeLeftSec: number;
  hp: number;
  bagValue: number;
  lootedCount: number;
  totalLoot: number;
  raidersAlive: number;
  extractDistM: number;
  inExtractZone: boolean;
  finished: boolean;
  toast: string;
}

export interface ExtractionRaidSystem {
  readonly active: boolean;
  start(playerPos: { x: number; y: number; z: number }, forwardYaw: number): { toast: string };
  stop(): void;
  interact(playerPos: { x: number; z: number }): { extracted: boolean; rewardYuan: number; toast: string };
  attackRaider(playerPos: { x: number; z: number }): { hit: boolean; toast: string };
  update(dt: number, playerPos: { x: number; y: number; z: number }, groundYAt: (x: number, z: number) => number): {
    hud: RaidHudState;
    toast: string;
  };
  getHudState(): RaidHudState;
  dispose(): void;
}

const LOOT_CATALOG = [
  { name: "港岛金条", icon: "🪙", value: 1200, rarity: "gold" as const },
  { name: "光刻机测试芯片", icon: "💾", value: 1800, rarity: "gold" as const },
  { name: "广彩古董花瓶", icon: "🏺", value: 950, rarity: "purple" as const },
  { name: "限量版盲盒潮玩", icon: "🧸", value: 720, rarity: "blue" as const },
  { name: "瑞士机械腕表", icon: "⌚", value: 1500, rarity: "gold" as const },
  { name: "缅甸翡翠原石", icon: "💎", value: 1100, rarity: "purple" as const },
];

export function createExtractionRaidSystem(scene: THREE.Scene): ExtractionRaidSystem {
  const root = new THREE.Group();
  root.name = "world2-extraction-raid";
  root.visible = false;
  scene.add(root);

  const containersGroup = new THREE.Group();
  const lootGroup = new THREE.Group();
  const raidersGroup = new THREE.Group();
  root.add(containersGroup, lootGroup, raidersGroup);

  // Extraction helicopter landing pad + green sky beam
  const extractGroup = new THREE.Group();
  const ezRing = new THREE.Mesh(
    new THREE.RingGeometry(2.6, 3.2, 32),
    new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false }),
  );
  ezRing.rotation.x = -Math.PI / 2;
  ezRing.position.y = 0.14;
  const ezBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.4, 1.4, 28, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false }),
  );
  ezBeam.position.y = 14;
  extractGroup.add(ezRing, ezBeam);
  root.add(extractGroup);

  let active = false;
  let timeLeftSec = 90;
  let hp = 100;
  let bagValue = 0;
  let finished = false;
  let lastToast = "";
  let elapsed = 0;
  const extractPos = new THREE.Vector3();
  const lootItems: RaidLootItem[] = [];
  const raiders: Array<{ pos: THREE.Vector3; hp: number; alive: boolean; mesh: THREE.Group; patrolAngle: number }> = [];

  const clearEntities = () => {
    while (containersGroup.children.length) containersGroup.remove(containersGroup.children[0]!);
    while (lootGroup.children.length) lootGroup.remove(lootGroup.children[0]!);
    while (raidersGroup.children.length) raidersGroup.remove(raidersGroup.children[0]!);
    lootItems.length = 0;
    raiders.length = 0;
  };

  const getHudState = (extractDistM = 0): RaidHudState => ({
    active,
    timeLeftSec: Math.max(0, Math.ceil(timeLeftSec)),
    hp: Math.round(hp),
    bagValue,
    lootedCount: lootItems.filter((l) => l.collected).length,
    totalLoot: lootItems.length,
    raidersAlive: raiders.filter((r) => r.alive).length,
    extractDistM: Math.round(extractDistM),
    inExtractZone: extractDistM <= 4.5,
    finished,
    toast: lastToast,
  });

  return {
    get active() {
      return active;
    },

    start(playerPos, forwardYaw) {
      clearEntities();
      active = true;
      finished = false;
      timeLeftSec = 90;
      hp = 100;
      bagValue = 0;
      elapsed = 0;
      root.visible = true;

      const fx = -Math.sin(forwardYaw);
      const fz = -Math.cos(forwardYaw);
      const rx = Math.cos(forwardYaw);
      const rz = -Math.sin(forwardYaw);

      // Spawn 4 industrial shipping containers forming a tactical dockyard
      const contColors = [0x991b1b, 0x1d4ed8, 0x065f46, 0xb45309];
      const contOffsets = [
        { fwd: 14, side: -8, rot: 0.1 },
        { fwd: 24, side: 9, rot: -0.2 },
        { fwd: 34, side: -6, rot: 0.35 },
        { fwd: 42, side: 7, rot: 0 },
      ];
      const contGeo = new THREE.BoxGeometry(2.6, 2.7, 6.2);
      contOffsets.forEach((o, i) => {
        const mesh = new THREE.Mesh(
          contGeo,
          new THREE.MeshStandardMaterial({ color: contColors[i % contColors.length]!, roughness: 0.65, metalness: 0.35 }),
        );
        mesh.position.set(playerPos.x + fx * o.fwd + rx * o.side, playerPos.y + 1.35, playerPos.z + fz * o.fwd + rz * o.side);
        mesh.rotation.y = forwardYaw + o.rot;
        containersGroup.add(mesh);
      });

      // Spawn 6 glowing high-value loot crates
      const lootOffsets = [
        { fwd: 11, side: -4 },
        { fwd: 17, side: 5 },
        { fwd: 23, side: -5 },
        { fwd: 29, side: 6 },
        { fwd: 36, side: -2 },
        { fwd: 41, side: 4 },
      ];
      lootOffsets.forEach((o, i) => {
        const spec = LOOT_CATALOG[i % LOOT_CATALOG.length]!;
        const g = new THREE.Group();
        const col = spec.rarity === "gold" ? 0xfacc15 : spec.rarity === "purple" ? 0xc084fc : 0x38bdf8;
        const crate = new THREE.Mesh(
          new THREE.BoxGeometry(0.9, 0.72, 0.9),
          new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.5 }),
        );
        crate.position.y = 0.36;
        const glow = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.32, 0),
          new THREE.MeshBasicMaterial({ color: col }),
        );
        glow.position.y = 1.25;
        glow.name = "loot-orb";
        g.add(crate, glow);
        const pos = new THREE.Vector3(playerPos.x + fx * o.fwd + rx * o.side, playerPos.y, playerPos.z + fz * o.fwd + rz * o.side);
        g.position.copy(pos);
        lootGroup.add(g);
        lootItems.push({
          id: `loot_${i}`,
          name: spec.name,
          icon: spec.icon,
          value: spec.value,
          rarity: spec.rarity,
          collected: false,
          pos,
          mesh: g,
        });
      });

      // Spawn 3 tactical AI raiders guarding the containers
      for (let i = 0; i < 3; i++) {
        const rg = new THREE.Group();
        const body = new THREE.Mesh(
          new THREE.CylinderGeometry(0.28, 0.32, 1.35, 10),
          new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.6 }),
        );
        body.position.y = 0.7;
        const head = new THREE.Mesh(
          new THREE.SphereGeometry(0.22, 10, 10),
          new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 }),
        );
        head.position.y = 1.56;
        const visor = new THREE.Mesh(
          new THREE.BoxGeometry(0.32, 0.09, 0.14),
          new THREE.MeshBasicMaterial({ color: 0xef4444 }),
        );
        visor.position.set(0, 1.58, 0.16);
        rg.add(body, head, visor);
        const fwd = 18 + i * 11;
        const side = i % 2 === 0 ? 3 : -3;
        const rpos = new THREE.Vector3(playerPos.x + fx * fwd + rx * side, playerPos.y, playerPos.z + fz * fwd + rz * side);
        rg.position.copy(rpos);
        raidersGroup.add(rg);
        raiders.push({ pos: rpos, hp: 100, alive: true, mesh: rg, patrolAngle: i * 2.1 });
      }

      // Extraction pad 48m ahead
      extractPos.set(playerPos.x + fx * 48, playerPos.y, playerPos.z + fz * 48);
      extractGroup.position.copy(extractPos);

      lastToast = "📦 码头暗区「搜打撤」已开启！靠近发光物资箱按 [F] 搜刮，按 [J] 击倒红眼雇佣兵，90 秒内赶到绿色撤离点按 [F] 撤离变现！";
      return { toast: lastToast };
    },

    stop() {
      active = false;
      finished = false;
      root.visible = false;
      clearEntities();
    },

    interact(playerPos) {
      if (!active || finished) return { extracted: false, rewardYuan: 0, toast: "" };
      // Check extraction zone first
      const distEz = Math.hypot(extractPos.x - playerPos.x, extractPos.z - playerPos.z);
      if (distEz <= 5.0) {
        finished = true;
        active = false;
        root.visible = false;
        const earn = bagValue + 300; // base survival bonus
        lastToast = `🚁 撤离成功！带出暗区物资总值 ¥${bagValue.toLocaleString()} + 撤离奖金 ¥300，合计入账 +¥${earn.toLocaleString()}！`;
        return { extracted: true, rewardYuan: earn, toast: lastToast };
      }
      // Check nearby loot crate
      for (const item of lootItems) {
        if (item.collected) continue;
        if (Math.hypot(item.pos.x - playerPos.x, item.pos.z - playerPos.z) <= 4.5) {
          item.collected = true;
          item.mesh.visible = false;
          bagValue += item.value;
          lastToast = `${item.icon} 搜刮到【${item.name}】(+¥${item.value})！当前背包价值 ¥${bagValue.toLocaleString()}，速去绿色撤离点！`;
          return { extracted: false, rewardYuan: 0, toast: lastToast };
        }
      }
      return { extracted: false, rewardYuan: 0, toast: "📦 附近暂无可搜刮物资箱，靠近发光箱或绿色撤离点按 [F]！" };
    },

    attackRaider(playerPos) {
      if (!active || finished) return { hit: false, toast: "" };
      for (const r of raiders) {
        if (!r.alive) continue;
        if (Math.hypot(r.pos.x - playerPos.x, r.pos.z - playerPos.z) <= 9.5) {
          r.hp -= 55;
          if (r.hp <= 0) {
            r.alive = false;
            r.mesh.visible = false;
            bagValue += 350;
            lastToast = "💥 击倒暗区雇佣兵！缴获战术装备 +¥350！";
          } else {
            lastToast = `🔫 命中暗区雇佣兵！剩余血量 ${r.hp}%，再补一枪！`;
          }
          return { hit: true, toast: lastToast };
        }
      }
      return { hit: false, toast: "" };
    },

    update(dt, playerPos, groundYAt) {
      if (!active || finished) return { hud: getHudState(0), toast: "" };
      const cdt = Math.min(0.05, Math.max(0.001, dt));
      elapsed += cdt;
      timeLeftSec -= cdt;

      // Animate loot orbs
      for (const item of lootItems) {
        if (item.collected) continue;
        item.pos.y = groundYAt(item.pos.x, item.pos.z);
        item.mesh.position.y = item.pos.y;
        const orb = item.mesh.getObjectByName("loot-orb");
        if (orb) {
          orb.rotation.y = elapsed * 2.6;
          orb.position.y = 1.25 + Math.sin(elapsed * 3.2) * 0.18;
        }
      }

      // Raiders patrol & shoot if player gets within 10m
      for (const r of raiders) {
        if (!r.alive) continue;
        r.patrolAngle += cdt * 0.9;
        r.pos.x += Math.cos(r.patrolAngle) * 1.1 * cdt;
        r.pos.z += Math.sin(r.patrolAngle) * 1.1 * cdt;
        r.pos.y = groundYAt(r.pos.x, r.pos.z);
        r.mesh.position.copy(r.pos);
        r.mesh.lookAt(playerPos.x, r.pos.y + 1, playerPos.z);
        const d = Math.hypot(r.pos.x - playerPos.x, r.pos.z - playerPos.z);
        if (d < 9.5) {
          hp = Math.max(0, hp - cdt * 12);
        }
      }

      extractPos.y = groundYAt(extractPos.x, extractPos.z);
      extractGroup.position.copy(extractPos);
      const distEz = Math.hypot(extractPos.x - playerPos.x, extractPos.z - playerPos.z);

      let toast = "";
      if (hp <= 0 || timeLeftSec <= 0) {
        finished = true;
        active = false;
        root.visible = false;
        toast = hp <= 0
          ? `💀 在暗区行动中重伤倒地，背包内 ¥${bagValue.toLocaleString()} 物资遗失！`
          : `⏱️ 撤离倒计时归零，未能登机！背包内 ¥${bagValue.toLocaleString()} 物资遗失！`;
        lastToast = toast;
      }

      return { hud: getHudState(distEz), toast };
    },

    getHudState: () => getHudState(0),

    dispose() {
      clearEntities();
      scene.remove(root);
    },
  };
}

// ============================================================================
// 2. 🏃 3D 高空霓虹跑酷塔 (Sky Parkour / Only Up 3D System)
// ============================================================================

export interface SkyParkourHudState {
  active: boolean;
  stage: number;
  totalStages: number;
  altitudeM: number;
  elapsedSec: number;
  finished: boolean;
  toast: string;
}

export interface SkyParkourSystem {
  readonly active: boolean;
  start(playerPos: { x: number; y: number; z: number }): { spawn: { x: number; y: number; z: number }; toast: string };
  stop(): void;
  jumpBoost(): { nextPos: { x: number; y: number; z: number } | null; rewardYuan: number; toast: string };
  update(dt: number, playerPos: { x: number; y: number; z: number }): { hud: SkyParkourHudState; rewardYuan: number; toast: string };
  getHudState(): SkyParkourHudState;
  dispose(): void;
}

export function createSkyParkourSystem(scene: THREE.Scene): SkyParkourSystem {
  const root = new THREE.Group();
  root.name = "world2-sky-parkour";
  root.visible = false;
  scene.add(root);

  const platforms: Array<{ mesh: THREE.Mesh; basePos: THREE.Vector3; moving: boolean; phase: number }> = [];
  let active = false;
  let stage = 0;
  let elapsedSec = 0;
  let finished = false;
  let rewardEmitted = false;
  let lastToast = "";
  let baseOrigin = new THREE.Vector3();

  const clear = () => {
    while (root.children.length) root.remove(root.children[0]!);
    platforms.length = 0;
  };

  const getHudState = (): SkyParkourHudState => ({
    active,
    stage: stage + 1,
    totalStages: Math.max(1, platforms.length),
    altitudeM: platforms[stage] ? Math.round(platforms[stage]!.mesh.position.y - baseOrigin.y) : 0,
    elapsedSec,
    finished,
    toast: lastToast,
  });

  return {
    get active() {
      return active;
    },

    start(playerPos) {
      clear();
      active = true;
      finished = false;
      rewardEmitted = false;
      stage = 0;
      elapsedSec = 0;
      baseOrigin.set(playerPos.x, playerPos.y, playerPos.z);
      root.visible = true;

      const palette = [0x0ea5e9, 0x8b5cf6, 0xec4899, 0x10b981, 0xf59e0b];
      for (let i = 0; i < 12; i++) {
        const isTop = i === 11;
        const geo = new THREE.BoxGeometry(isTop ? 5.2 : 3.4, 0.45, isTop ? 5.2 : 3.4);
        const mat = new THREE.MeshPhysicalMaterial({
          color: isTop ? 0xfacc15 : palette[i % palette.length]!,
          emissive: isTop ? 0xd97706 : palette[i % palette.length]!,
          emissiveIntensity: 0.35,
          roughness: 0.2,
          clearcoat: 0.9,
        });
        const mesh = new THREE.Mesh(geo, mat);
        const angle = i * 0.48;
        const radius = 5.5 + i * 0.4;
        const px = baseOrigin.x + Math.sin(angle) * radius;
        const py = baseOrigin.y + 2.2 + i * 2.3;
        const pz = baseOrigin.z - Math.cos(angle) * radius;
        mesh.position.set(px, py, pz);
        root.add(mesh);
        platforms.push({ mesh, basePos: new THREE.Vector3(px, py, pz), moving: i > 1 && i < 11 && i % 2 === 1, phase: i * 1.1 });
      }

      const first = platforms[0]!.basePos;
      lastToast = "🏃 3D 高空霓虹跑酷塔已展开！按 [空格] 弹跳飞跃至下一座悬浮霓虹跳台，登顶 12 层赢 ¥1,600！";
      return { spawn: { x: first.x, y: first.y + 0.6, z: first.z }, toast: lastToast };
    },

    stop() {
      active = false;
      finished = false;
      root.visible = false;
      clear();
    },

    jumpBoost() {
      if (!active || finished || platforms.length === 0) return { nextPos: null, rewardYuan: 0, toast: "" };
      const nextIdx = Math.min(platforms.length - 1, stage + 1);
      stage = nextIdx;
      const plat = platforms[nextIdx]!;
      let rewardYuan = 0;
      if (nextIdx === platforms.length - 1 && !rewardEmitted) {
        finished = true;
        rewardEmitted = true;
        rewardYuan = 1600;
        lastToast = `👑 霓虹跑酷登顶成功！用时 ${elapsedSec.toFixed(1)}s，赢得高空冠军奖金 +¥1,600！`;
      } else {
        lastToast = `⚡ 漂亮弹跳！抵达第 ${nextIdx + 1}/${platforms.length} 层霓虹跳台（高度 +${Math.round(plat.mesh.position.y - baseOrigin.y)}m）！`;
      }
      return {
        nextPos: { x: plat.mesh.position.x, y: plat.mesh.position.y + 0.65, z: plat.mesh.position.z },
        rewardYuan,
        toast: lastToast,
      };
    },

    update(dt, _playerPos) {
      if (!active) return { hud: getHudState(), rewardYuan: 0, toast: "" };
      const cdt = Math.min(0.05, Math.max(0.001, dt));
      if (!finished) elapsedSec += cdt;
      for (const p of platforms) {
        if (p.moving) {
          p.mesh.position.x = p.basePos.x + Math.sin(elapsedSec * 1.8 + p.phase) * 1.6;
        }
      }
      return { hud: getHudState(), rewardYuan: 0, toast: "" };
    },

    getHudState,

    dispose() {
      clear();
      scene.remove(root);
    },
  };
}

// ============================================================================
// 3. 🛶 清远古龙峡 3D 激流漂流 (Qingyuan Whitewater Rafting 3D System)
// ============================================================================

export interface RaftingHudState {
  active: boolean;
  distanceM: number;
  targetM: number;
  speedKmh: number;
  splashCombo: number;
  elapsedSec: number;
  finished: boolean;
  toast: string;
}

export interface QingyuanRaftingSystem {
  readonly active: boolean;
  start(playerPos: { x: number; y: number; z: number }, groundHeightAt?: (x: number, z: number) => number): { spawn: { x: number; y: number; z: number }; toast: string };
  stop(): void;
  steer(dir: number): void;
  braceSplash(): { toast: string };
  update(dt: number, groundHeightAt?: (x: number, z: number) => number): {
    hud: RaftingHudState;
    raftWorldPos: { x: number; y: number; z: number } | null;
    finishedRewardYuan: number;
    toast: string;
  };
  getHudState(): RaftingHudState;
  dispose(): void;
}

export function createQingyuanRaftingSystem(scene: THREE.Scene): QingyuanRaftingSystem {
  const root = new THREE.Group();
  root.name = "world2-qingyuan-rafting";
  root.visible = false;
  scene.add(root);

  // Sculpted 320m Qingyuan Gulong Gorge whitewater river chute + canyon rock walls + boulders
  const COURSE_LEN = 320;
  const riverMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(18, COURSE_LEN + 30),
    new THREE.MeshPhysicalMaterial({ color: 0x06b6d4, roughness: 0.16, metalness: 0.06, clearcoat: 0.95, transparent: true, opacity: 0.88 }),
  );
  riverMesh.rotation.x = -Math.PI / 2;
  root.add(riverMesh);

  // Left & right lush mossy granite canyon walls
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.88 });
  const wallGeo = new THREE.BoxGeometry(6, 11, COURSE_LEN + 30);
  const leftWall = new THREE.Mesh(wallGeo, wallMat);
  const rightWall = new THREE.Mesh(wallGeo, wallMat);
  root.add(leftWall, rightWall);

  // Bright yellow/orange 3D inflatable whitewater raft
  const raftGroup = new THREE.Group();
  const tubeMat = new THREE.MeshPhysicalMaterial({ color: 0xfacc15, roughness: 0.3, clearcoat: 0.65 });
  const raftRim = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.34, 12, 24), tubeMat);
  raftRim.rotation.x = Math.PI / 2;
  raftRim.scale.set(0.75, 1.35, 1.0);
  raftRim.position.y = 0.34;
  const raftFloor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.82, 0.82, 0.12, 16),
    new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.55 }),
  );
  raftFloor.scale.set(1.0, 1.0, 1.45);
  raftFloor.position.y = 0.18;
  // Inflatable seated thwart tube + animated double-ended whitewater rafting paddle
  const thwart = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.18, 12), tubeMat);
  thwart.rotation.z = Math.PI / 2;
  thwart.position.set(0, 0.36, -0.04);
  const paddleGroup = new THREE.Group();
  const shaftMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.7 });
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.3, metalness: 0.15 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 2.2, 8), shaftMat);
  shaft.rotation.z = Math.PI / 2;
  const bladeL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, 0.16), bladeMat);
  bladeL.position.set(-1.12, 0, 0);
  const bladeR = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, 0.16), bladeMat);
  bladeR.position.set(1.12, 0, 0);
  paddleGroup.add(shaft, bladeL, bladeR);
  paddleGroup.position.set(0, 0.88, 0.34);
  // Pooled whitewater bow-spray & paddle foam droplets
  const sprayMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.75, depthWrite: false });
  const sprayGeo = new THREE.SphereGeometry(0.11, 6, 5);
  const sprayDrops: Array<{ mesh: THREE.Mesh; phase: number; side: number }> = [];
  for (let i = 0; i < 14; i++) {
    const dm = new THREE.Mesh(sprayGeo, sprayMat);
    raftGroup.add(dm);
    sprayDrops.push({ mesh: dm, phase: (i / 14) * Math.PI * 2, side: i % 2 === 0 ? 1 : -1 });
  }
  let splashSfxTimer = 0;
  raftGroup.add(raftRim, raftFloor, thwart, paddleGroup);
  root.add(raftGroup);

  // Canyon boulders + blue waterfall boost rings
  const boulders: Array<{ x: number; z: number; mesh: THREE.Mesh }> = [];
  const boulderGeo = new THREE.DodecahedronGeometry(1.05, 1);
  const boulderMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.82 });
  for (let i = 0; i < 14; i++) {
    const bm = new THREE.Mesh(boulderGeo, boulderMat);
    const bx = ((i * 37) % 11) - 5.2;
    const bz = 24 + i * 21;
    bm.position.set(bx, 0.45, bz);
    root.add(bm);
    boulders.push({ x: bx, z: bz, mesh: bm });
  }

  let active = false;
  let anchor = new THREE.Vector3();
  let dist = 0;
  let latX = 0;
  let steerDir = 0;
  let speedMps = 11.5;
  let splashCombo = 0;
  let elapsedSec = 0;
  let finished = false;
  let rewardEmitted = false;
  let lastToast = "";

  const getHudState = (): RaftingHudState => ({
    active,
    distanceM: Math.round(dist),
    targetM: COURSE_LEN,
    speedKmh: Math.round(speedMps * 3.6),
    splashCombo,
    elapsedSec,
    finished,
    toast: lastToast,
  });

  return {
    get active() {
      return active;
    },

    start(playerPos, groundHeightAt) {
      active = true;
      finished = false;
      rewardEmitted = false;
      dist = 0;
      latX = 0;
      steerDir = 0;
      speedMps = 12.2;
      splashCombo = 0;
      elapsedSec = 0;
      // Sample hillside elevation along the 320m canyon course so the river flume & raft NEVER sink underground!
      let peakY = playerPos.y;
      if (groundHeightAt) {
        for (let d = 0; d <= COURSE_LEN; d += 20) {
          const gy = groundHeightAt(playerPos.x, playerPos.z + d);
          if (Number.isFinite(gy) && gy > peakY) peakY = gy;
        }
      }
      anchor.set(playerPos.x, peakY + 1.5, playerPos.z);
      root.position.copy(anchor);
      riverMesh.position.set(0, 0, COURSE_LEN * 0.5);
      leftWall.position.set(-12, 4.5, COURSE_LEN * 0.5);
      rightWall.position.set(12, 4.5, COURSE_LEN * 0.5);
      raftGroup.position.set(0, 0.08, 0);
      root.visible = true;
      lastToast = "🛶 清远古龙峡激流漂流出发！[A/D] 控船躲避峡谷巨石，[空格] 飞跃激流瀑布加速！";
      return { spawn: { x: anchor.x, y: anchor.y + 0.55, z: anchor.z }, toast: lastToast };
    },

    stop() {
      active = false;
      finished = false;
      root.visible = false;
    },

    steer(dir: number) {
      steerDir = Math.max(-1, Math.min(1, dir));
    },

    braceSplash() {
      if (!active || finished) return { toast: "" };
      splashCombo += 1;
      speedMps = Math.min(22.5, speedMps + 3.4);
      playWaterSplash(true);
      lastToast = `💦 破浪飞跃！浪花连击 ×${splashCombo}，时速飙升至 ${Math.round(speedMps * 3.6)} km/h！`;
      return { toast: lastToast };
    },

    update(dt, groundHeightAt) {
      if (!active) return { hud: getHudState(), raftWorldPos: null, finishedRewardYuan: 0, toast: "" };
      const cdt = Math.min(0.05, Math.max(0.001, dt));
      if (groundHeightAt) {
        const liveGy = Math.max(
          groundHeightAt(anchor.x, anchor.z + dist),
          groundHeightAt(anchor.x, anchor.z + Math.min(COURSE_LEN, dist + 24)),
        );
        if (Number.isFinite(liveGy) && liveGy + 1.6 > anchor.y) {
          anchor.y = liveGy + 1.6;
          root.position.y = anchor.y;
        }
      }
      let finishedRewardYuan = 0;
      let toast = "";
      if (!finished) {
        elapsedSec += cdt;
        speedMps = Math.max(10.2, speedMps - cdt * 1.4);
        dist += speedMps * cdt;
        latX = THREE.MathUtils.clamp(latX + steerDir * cdt * 6.5, -6.5, 6.5);
        steerDir *= 0.88;

        // Check boulder bumps
        for (const b of boulders) {
          if (Math.hypot(b.x - latX, b.z - dist) < 1.85) {
            speedMps = Math.max(7.5, speedMps - 3.5);
            latX += latX >= b.x ? 1.2 : -1.2;
          }
        }

        const waveBob = Math.sin(elapsedSec * 7.5) * 0.14;
        raftGroup.position.set(latX, 0.12 + waveBob, dist);
        raftGroup.rotation.set(Math.sin(elapsedSec * 6.0) * 0.08, steerDir * 0.22, -steerDir * 0.16);
        // Rhythmic left/right whitewater paddling stroke + bow-wave foam spray + ambient splash SFX
        paddleGroup.rotation.z = Math.sin(elapsedSec * 5.2) * 0.34;
        paddleGroup.rotation.y = Math.cos(elapsedSec * 5.2) * 0.28;
        for (const sp of sprayDrops) {
          const t = ((elapsedSec * 2.6 + sp.phase) % 1);
          sp.mesh.position.set(
            sp.side * (0.72 + t * 0.95),
            0.22 + Math.sin(t * Math.PI) * 0.68,
            1.25 - t * 2.1,
          );
          const sc = 0.55 + Math.sin(t * Math.PI) * 0.75;
          sp.mesh.scale.setScalar(sc);
        }
        splashSfxTimer -= cdt;
        if (splashSfxTimer <= 0) {
          playWaterSplash(false);
          splashSfxTimer = 0.65;
        }

        if (dist >= COURSE_LEN) {
          finished = true;
          const prize = 880 + Math.min(420, splashCombo * 45);
          toast = `🏆 清远古龙峡激流漂流完赛！用时 ${elapsedSec.toFixed(1)}s，浪花连击 ${splashCombo}，赢得奖金 +¥${prize}！`;
          lastToast = toast;
          if (!rewardEmitted) {
            rewardEmitted = true;
            finishedRewardYuan = prize;
          }
        }
      }
      return {
        hud: getHudState(),
        raftWorldPos: { x: anchor.x + raftGroup.position.x, y: anchor.y + raftGroup.position.y + 0.45, z: anchor.z + raftGroup.position.z },
        finishedRewardYuan,
        toast,
      };
    },

    getHudState,

    dispose() {
      scene.remove(root);
    },
  };
}
// ============================================================================
// 4. ♨️ 广东温泉泡澡度假池 (Guangdong Hot Spring 3D System)
// ============================================================================

export type HotSpringPoolId = "conghua_rose" | "qingyuan_sulfur" | "huizhou_bamboo";

export const GBA_HOT_SPRINGS: ReadonlyArray<{ id: HotSpringPoolId; name: string; city: string; waterHex: number; desc: string }> = [
  { id: "conghua_rose", name: "从化玫瑰花瓣温泉汤", city: "广州 · 从化", waterHex: 0x38bdf8, desc: "天然弱碱性小苏打泉 + 漫池玫瑰花瓣" },
  { id: "qingyuan_sulfur", name: "清远森波拉火山硫磺池", city: "清远", waterHex: 0x2dd4bf, desc: "矿物质养生汤，迅速消除全身疲劳" },
  { id: "huizhou_bamboo", name: "惠州南昆山竹林私汤", city: "惠州 · 南昆山", waterHex: 0x0ea5e9, desc: "山林翠竹环绕，听泉赏月治愈身心" },
];

export interface HotSpringHudState {
  active: boolean;
  poolName: string;
  soakSec: number;
  relaxedPct: number;
}

export interface HotSpringSystem {
  readonly active: boolean;
  enter(poolId: HotSpringPoolId, playerPos: { x: number; y: number; z: number }): { spawn: { x: number; y: number; z: number }; toast: string };
  exit(): { toast: string };
  update(dt: number): { hud: HotSpringHudState; healTick: boolean; poolCenter?: { x: number; y: number; z: number } };
  getHudState(): HotSpringHudState;
  dispose(): void;
}

export function createHotSpringSystem(scene: THREE.Scene): HotSpringSystem {
  const root = new THREE.Group();
  root.name = "world2-guangdong-hotspring";
  root.visible = false;
  scene.add(root);

  // Raised timber-and-stone resort terrace foundation so the hot spring sits cleanly level on mountain slopes!
  const terraceFoundation = new THREE.Mesh(
    new THREE.CylinderGeometry(5.35, 5.75, 3.8, 24),
    new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.9 }),
  );
  terraceFoundation.position.y = -1.85;
  const terraceDeck = new THREE.Mesh(
    new THREE.CylinderGeometry(5.25, 5.3, 0.16, 24),
    new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.78 }),
  );
  terraceDeck.position.y = 0.04;
  root.add(terraceFoundation, terraceDeck);

  // Natural granite boulder rim around a circular 3.8m hot spring pool
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.86 });
  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * Math.PI * 2;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68 + (i % 3) * 0.14, 1), stoneMat);
    rock.position.set(Math.cos(ang) * 3.8, 0.35, Math.sin(ang) * 3.8);
    rock.scale.set(1.2, 0.72, 1.1);
    root.add(rock);
  }
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    roughness: 0.1,
    metalness: 0.05,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.78,
  });
  const waterDisc = new THREE.Mesh(new THREE.CircleGeometry(3.65, 32), waterMat);
  waterDisc.rotation.x = -Math.PI / 2;
  waterDisc.position.y = 0.56;
  root.add(waterDisc);
  // Expanding concentric mineral water ripple rings around the soaking player
  const rippleMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
  const rippleRings: Array<{ mesh: THREE.Mesh; phase: number }> = [];
  for (let i = 0; i < 3; i++) {
    const rm = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.54, 28), rippleMat);
    rm.rotation.x = -Math.PI / 2;
    rm.position.y = 0.575;
    root.add(rm);
    rippleRings.push({ mesh: rm, phase: i / 3 });
  }

  // Warm paper lanterns + lush Lingnan bamboo grove & timber privacy screen around the pool
  const lanternMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  const bambooMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.65 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.75 });
  const fenceMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.82 });
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    const r = 4.65;
    // Wooden resort fence slat
    const slat = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.55, 0.12), fenceMat);
    slat.position.set(Math.cos(ang) * r, 0.78, Math.sin(ang) * r);
    slat.rotation.y = -ang + Math.PI / 2;
    root.add(slat);
    // Bamboo stalks rising behind the privacy fence
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 4.8 + (i % 3) * 0.9, 7), bambooMat);
    stalk.position.set(Math.cos(ang) * (r + 0.55), 2.4, Math.sin(ang) * (r + 0.55));
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.75, 8, 6), leafMat);
    canopy.scale.set(1.2, 0.55, 1.2);
    canopy.position.set(Math.cos(ang) * (r + 0.55), 4.6 + (i % 3) * 0.7, Math.sin(ang) * (r + 0.55));
    root.add(stalk, canopy);
  }
  for (const ang of [0.6, 2.5, 4.4]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.2, 8), fenceMat);
    post.position.set(Math.cos(ang) * 4.25, 1.1, Math.sin(ang) * 4.25);
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), lanternMat);
    lantern.position.set(Math.cos(ang) * 4.25, 2.25, Math.sin(ang) * 4.25);
    root.add(post, lantern);
  }

  // Rising animated steam puffs
  const steamMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.28, depthWrite: false });
  const steamPuffs: Array<{ mesh: THREE.Mesh; phase: number; ox: number; oz: number }> = [];
  for (let i = 0; i < 10; i++) {
    const sp = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 8), steamMat);
    const ox = (Math.random() - 0.5) * 4.2;
    const oz = (Math.random() - 0.5) * 4.2;
    sp.position.set(ox, 0.8, oz);
    root.add(sp);
    steamPuffs.push({ mesh: sp, phase: i * 0.63, ox, oz });
  }

  let active = false;
  let poolName = GBA_HOT_SPRINGS[0]!.name;
  let soakSec = 0;
  let healAccum = 0;

  const getHudState = (): HotSpringHudState => ({
    active,
    poolName,
    soakSec: Math.floor(soakSec),
    relaxedPct: Math.min(100, Math.round(soakSec * 5)),
  });

  return {
    get active() {
      return active;
    },

    enter(poolId, playerPos) {
      const spec = GBA_HOT_SPRINGS.find((p) => p.id === poolId) ?? GBA_HOT_SPRINGS[0]!;
      poolName = spec.name;
      active = true;
      soakSec = 0;
      healAccum = 0;
      waterMat.color.setHex(spec.waterHex);
      const terraceY = playerPos.y + 1.25;
      root.position.set(playerPos.x, terraceY, playerPos.z);
      root.visible = true;
      return {
        spawn: { x: playerPos.x, y: terraceY + 0.35, z: playerPos.z },
        toast: `♨️ 已步入【${spec.name}】山林露台私汤！生命、精力与心情正在持续快速恢复中…`,
      };
    },

    exit() {
      active = false;
      root.visible = false;
      return { toast: "♨️ 泡完温泉神清气爽，全身精力满格！" };
    },

    update(dt) {
      if (!active) return { hud: getHudState(), healTick: false };
      const cdt = Math.min(0.05, Math.max(0.001, dt));
      soakSec += cdt;
      healAccum += cdt;
      for (const s of steamPuffs) {
        const t = ((soakSec * 0.45 + s.phase) % 1);
        s.mesh.position.set(s.ox + Math.sin(soakSec + s.phase) * 0.25, 0.75 + t * 2.2, s.oz);
        const sc = 0.65 + t * 1.1;
        s.mesh.scale.set(sc, sc * 0.7, sc);
      }
      for (const rr of rippleRings) {
        const t = (soakSec * 0.38 + rr.phase) % 1;
        rr.mesh.scale.setScalar(0.8 + t * 3.8);
      }
      let healTick = false;
      if (healAccum >= 2.0) {
        healAccum = 0;
        healTick = true;
      }
      return {
        hud: getHudState(),
        healTick,
        poolCenter: { x: root.position.x, y: root.position.y, z: root.position.z },
      };
    },

    getHudState,

    dispose() {
      scene.remove(root);
    },
  };
}

// ============================================================================
// 5. 🪩 3D 霓虹电音舞池现场蹦迪 (Live 3D Neon Dance Stage + Spinning Lasers)
// ============================================================================

export interface DanceFloorHudState {
  active: boolean;
  venueName: string;
  score: number;
  combo: number;
  beatPos: number; // 0..100 oscillating beat cursor
  lastGrade: string;
}

export interface NeonDanceFloorSystem {
  readonly active: boolean;
  start(venueName: string, playerPos: { x: number; y: number; z: number }): { toast: string };
  hitBeat(): { grade: "perfect" | "good" | "miss"; points: number; hud: DanceFloorHudState };
  stop(): { rewardYuan: number; moodGain: number; toast: string };
  update(dt: number): DanceFloorHudState;
  getHudState(): DanceFloorHudState;
  dispose(): void;
}

export function createNeonDanceFloorSystem(scene: THREE.Scene): NeonDanceFloorSystem {
  const root = new THREE.Group();
  root.name = "world2-neon-dance-floor";
  root.visible = false;
  scene.add(root);

  // Glowing circular LED dance deck + pulsing outer ring
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2, metalness: 0.65, emissive: 0x3b0764, emissiveIntensity: 0.55 });
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.4, 0.14, 28), deckMat);
  deck.position.y = 0.07;
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xec4899, side: THREE.DoubleSide });
  const outerRing = new THREE.Mesh(new THREE.RingGeometry(3.85, 4.15, 32), ringMat);
  outerRing.rotation.x = -Math.PI / 2;
  outerRing.position.y = 0.15;
  const innerRingMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide });
  const innerRing = new THREE.Mesh(new THREE.RingGeometry(2.1, 2.32, 32), innerRingMat);
  innerRing.rotation.x = -Math.PI / 2;
  innerRing.position.y = 0.155;
  root.add(deck, outerRing, innerRing);

  // Overhead spinning disco mirror ball + 4 sweeping neon laser cones
  const ballMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.12, metalness: 0.95, emissive: 0x818cf8, emissiveIntensity: 0.35 });
  const discoBall = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), ballMat);
  discoBall.position.y = 4.6;
  root.add(discoBall);

  const laserGroup = new THREE.Group();
  laserGroup.position.y = 4.55;
  const laserColors = [0xec4899, 0x38bdf8, 0xa855f7, 0xfacc15];
  for (let i = 0; i < 4; i++) {
    const beamMat = new THREE.MeshBasicMaterial({ color: laserColors[i]!, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(new THREE.ConeGeometry(1.15, 5.4, 12, 1, true), beamMat);
    const ang = (i / 4) * Math.PI * 2;
    beam.position.set(Math.cos(ang) * 1.4, -2.3, Math.sin(ang) * 1.4);
    beam.rotation.z = Math.cos(ang) * 0.42;
    beam.rotation.x = -Math.sin(ang) * 0.42;
    laserGroup.add(beam);
  }
  root.add(laserGroup);

  let active = false;
  let venueName = "电音霓虹夜店 (PULSE GBA)";
  let elapsed = 0;
  let score = 0;
  let combo = 0;
  let beatPos = 50;
  let lastGrade = "按 [Space] 或点击下方按钮踩点飙舞！";
  let beatTick = 0;

  const getHudState = (): DanceFloorHudState => ({
    active,
    venueName,
    score,
    combo,
    beatPos,
    lastGrade,
  });

  return {
    get active() {
      return active;
    },
    start(name, playerPos) {
      venueName = name;
      active = true;
      elapsed = 0;
      score = 0;
      combo = 0;
      beatPos = 50;
      beatTick = 0;
      lastGrade = "🪩 3D 霓虹舞池已开启！按 [Space] 或点击踩点飙舞！";
      root.position.set(playerPos.x, playerPos.y, playerPos.z);
      root.visible = true;
      playClubBeat("perfect");
      return { toast: `🪩 已步入【${name}】3D 霓虹激光舞池！按 [Space] 跟着节拍蹦迪！` };
    },
    hitBeat() {
      const dist = Math.abs(beatPos - 50);
      if (dist <= 9) {
        combo += 1;
        const pts = 100 + combo * 15;
        score += pts;
        lastGrade = `✨ PERFECT ×${combo} (+${pts})`;
        playClubBeat("perfect");
        return { grade: "perfect", points: pts, hud: getHudState() };
      }
      if (dist <= 19) {
        combo += 1;
        const pts = 60 + combo * 8;
        score += pts;
        lastGrade = `👍 GOOD ×${combo} (+${pts})`;
        playClubBeat("good");
        return { grade: "good", points: pts, hud: getHudState() };
      }
      combo = 0;
      lastGrade = "❌ MISS 慢了半拍！";
      playClubBeat("miss");
      return { grade: "miss", points: 0, hud: getHudState() };
    },
    stop() {
      active = false;
      root.visible = false;
      const rewardYuan = Math.min(680, Math.round(score * 0.25));
      const moodGain = Math.min(48, 18 + Math.round(score * 0.04));
      return {
        rewardYuan,
        moodGain,
        toast: `🪩 3D 舞池蹦迪收场（总分 ${score}）！全场欢呼打赏 +¥${rewardYuan} · 心情 +${moodGain}！`,
      };
    },
    update(dt) {
      if (!active) return getHudState();
      const cdt = Math.min(0.05, Math.max(0.001, dt));
      elapsed += cdt;
      beatPos = 50 + Math.sin(elapsed * 4.2) * 46;
      discoBall.rotation.y += cdt * 1.6;
      laserGroup.rotation.y -= cdt * 1.15;
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 8.4);
      deckMat.emissiveIntensity = 0.35 + pulse * 0.65;
      innerRing.scale.setScalar(0.92 + pulse * 0.16);
      beatTick += cdt;
      if (beatTick >= 0.52) {
        beatTick = 0;
        playClubBeat();
      }
      return getHudState();
    },
    getHudState,
    dispose() {
      scene.remove(root);
    },
  };
}
