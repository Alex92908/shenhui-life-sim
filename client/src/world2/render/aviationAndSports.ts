import * as THREE from "three";

export type AviationSportMode =
  | "none"
  | "airplane"
  | "helicopter"
  | "flying_car"
  | "drone"
  | "hot_air_balloon"
  | "paraglider"
  | "skateboard"
  | "roller_skates"
  | "surfing"
  | "kayak"
  | "coastal_cycling"
  | "skiing"
  | "basketball"
  | "football"
  | "pingpong"
  | "badminton"
  | "camping"
  | "wild_fishing"
  | "wild_hiking"
  | "expedition"
  | "hunting"
  | "beach_concert"
  | "scuba_diving";

export type AviationSportCategory = "aviation" | "action" | "sports" | "outdoor";

export interface AviationSportMeta {
  id: Exclude<AviationSportMode, "none">;
  category: AviationSportCategory;
  name: string;
  emoji: string;
  tagline: string;
  actionLabel: string;
  secondaryActionLabel: string;
  accent: string;
}

export const AVIATION_SPORT_CATALOG: ReadonlyArray<AviationSportMeta> = [
  // Aviation & Drone (4)
  {
    id: "airplane",
    category: "aviation",
    name: "乘坐客机 · 湾区云端航线",
    emoji: "✈️",
    tagline: "驾驶/乘坐双发喷气客机冲上云霄，140m 高空俯瞰大湾区天际线与尾迹云特效",
    actionLabel: "🛫 爬升 [空格]",
    secondaryActionLabel: "🔥 加力喷射 [F]",
    accent: "#0ea5e9",
  },
  {
    id: "helicopter",
    category: "aviation",
    name: "乘坐直升机 · 城市低空观光",
    emoji: "🚁",
    tagline: "垂直起降双发观光直升机，旋翼气流特效，自由悬停穿梭摩天楼群",
    actionLabel: "⬆️ 垂直拉升 [空格]",
    secondaryActionLabel: "🔥 悬停俯冲特技 [F]",
    accent: "#ef4444",
  },
  {
    id: "flying_car",
    category: "aviation",
    name: "飞行汽车 eVTOL · 陆空两栖",
    emoji: "🛸",
    tagline: "四旋翼青光脉冲智能飞行汽车，一键垂直起飞跨越堵车高架",
    actionLabel: "🚀 垂直爬升 [空格]",
    secondaryActionLabel: "⚡ 脉冲加速 [F]",
    accent: "#06b6d4",
  },
  {
    id: "drone",
    category: "aviation",
    name: "放飞无人机 · 3D 航拍视角",
    emoji: "🎮",
    tagline: "起飞四旋翼航拍无人机自由盘旋，支持高空航拍镜头与闪光打卡",
    actionLabel: "📸 航拍打卡 [空格]",
    secondaryActionLabel: "✨ 环绕拉升 [F]",
    accent: "#8b5cf6",
  },
  {
    id: "hot_air_balloon",
    category: "aviation",
    name: "湾区观光热气球 · 云海飘浮",
    emoji: "🎈",
    tagline: "乘坐巨型红金彩条热气球吊篮，点火拉升零抖动俯瞰湾区日出云海",
    actionLabel: "🔥 点火拉升 [空格]",
    secondaryActionLabel: "📸 云端打卡 [F]",
    accent: "#f97316",
  },
  {
    id: "paraglider",
    category: "aviation",
    name: "大鹏海岸滑翔伞 · 乘风翱翔",
    emoji: "🪂",
    tagline: "展开彩色拱形滑翔伞翼从海崖起飞，乘上升气流俯瞰玻璃海与海岸公路",
    actionLabel: "⬆️ 乘气流爬升 [空格]",
    secondaryActionLabel: "🌀 螺旋特技 [F]",
    accent: "#06b6d4",
  },
  // Street Action & Surfing (3)
  {
    id: "skateboard",
    category: "action",
    name: "街头滑板 · 豚跳尖翻",
    emoji: "🛹",
    tagline: "脚踏 3D 枫木长板疾速刷街，豚跳尖翻触发金色落地火花特效",
    actionLabel: "⚡ 豚跳尖翻 [空格]",
    secondaryActionLabel: "🔥 极速冲刺 [F]",
    accent: "#f97316",
  },
  {
    id: "roller_skates",
    category: "action",
    name: "霓虹轮滑 · 花式疾行",
    emoji: "🛼",
    tagline: "双脚霓虹流光单排轮滑鞋，360° 旋转绽放霓虹粒子拖尾",
    actionLabel: "🌀 360° 旋转 [空格]",
    secondaryActionLabel: "✨ 霓虹加速 [F]",
    accent: "#ec4899",
  },
  {
    id: "surfing",
    category: "action",
    name: "海滨冲浪 · 浪尖腾空",
    emoji: "🏄",
    tagline: "大梅沙真实海岸 3D 卷浪切浪，浪尖腾空激起爆裂浪花特效",
    actionLabel: "🌊 浪尖腾空 [空格]",
    secondaryActionLabel: "💦 贴浪切水 [F]",
    accent: "#0284c7",
  },
  {
    id: "kayak",
    category: "action",
    name: "深圳湾皮划艇 · 破浪划桨",
    emoji: "🛶",
    tagline: "驾驶流线型 3D 海洋皮划艇在碧蓝海面挥桨冲刺，偶遇白鹭浮标打卡",
    actionLabel: "🛶 双桨冲刺 [空格]",
    secondaryActionLabel: "🌊 激流回旋 [F]",
    accent: "#0891b2",
  },
  {
    id: "coastal_cycling",
    category: "action",
    name: "环海绿道公路骑行 · 破风竞速",
    emoji: "🚴",
    tagline: "骑上 3D 碳纤维公路车在滨海绿道高速破风，摇车冲刺与抬车头特技",
    actionLabel: "🚴 摇车破风 [空格]",
    secondaryActionLabel: "⚡ 抬车头特技 [F]",
    accent: "#16a34a",
  },
  {
    id: "skiing",
    category: "action",
    name: "高山粉雪滑雪 · 飞台大跳台",
    emoji: "⛷️",
    tagline: "脚踏双板在 3D 粉雪赛道回转旗门高速滑降，飞台 360° 腾空激起雪浪",
    actionLabel: "⛷️ 飞台大跳台 [空格]",
    secondaryActionLabel: "❄️ 极速速降 [F]",
    accent: "#38bdf8",
  },
  // Ball Sports (4)
  {
    id: "basketball",
    category: "sports",
    name: "街头篮球 · 3D 三分投篮",
    emoji: "🏀",
    tagline: "步入 3D 户外半场篮球场，真实抛物线跳投三分与烈焰暴扣特效",
    actionLabel: "🏀 跳投三分 [空格]",
    secondaryActionLabel: "🔥 烈焰暴扣 [F]",
    accent: "#ea580c",
  },
  {
    id: "football",
    category: "sports",
    name: "绿茵足球 · 点球弧线破门",
    emoji: "⚽",
    tagline: "3D 绿茵球门与动态扑救门将，香蕉弧线球与倒挂金钩轰破死角",
    actionLabel: "⚽ 弧线射门 [空格]",
    secondaryActionLabel: "⚡ 倒挂金钩 [F]",
    accent: "#16a34a",
  },
  {
    id: "pingpong",
    category: "sports",
    name: "乒乓球 · 3D 桌面爆冲对拉",
    emoji: "🏓",
    tagline: "国球标准蓝台实时对拉，正手爆冲与弧圈旋球火花四溅",
    actionLabel: "🏓 暴冲扣杀 [空格]",
    secondaryActionLabel: "🌀 弧圈旋球 [F]",
    accent: "#2563eb",
  },
  {
    id: "badminton",
    category: "sports",
    name: "羽毛球 · 3D 跳起扣杀",
    emoji: "🏸",
    tagline: "3D 翠绿羽毛球场隔网拉吊，起跳劈杀与网前放小球光效",
    actionLabel: "🏸 跳起杀球 [空格]",
    secondaryActionLabel: "🎯 网前小球 [F]",
    accent: "#10b981",
  },
  // Outdoor Wilderness (5)
  {
    id: "camping",
    category: "outdoor",
    name: "户外露营 · 篝火烧烤与星空",
    emoji: "🏕️",
    tagline: "3D 奢华三角天幕帐篷与跃动篝火火星，烤串回血并放飞金色孔明灯",
    actionLabel: "🔥 添柴烤串 [空格]",
    secondaryActionLabel: "🏮 放飞孔明灯 [F]",
    accent: "#d97706",
  },
  {
    id: "wild_fishing",
    category: "outdoor",
    name: "户外野钓 · 溪畔跃鱼甩竿",
    emoji: "🎣",
    tagline: "山野水岸木栈道抛竿垂钓，3D 金色大鱼跃水与水花飞溅赚赏金",
    actionLabel: "🎣 抛竿/提竿 [空格]",
    secondaryActionLabel: "🍤 打窝诱鱼 [F]",
    accent: "#0891b2",
  },
  {
    id: "wild_hiking",
    category: "outdoor",
    name: "户外爬山 · 登顶云海日出",
    emoji: "🏔️",
    tagline: "沿 3D 登山石阶一路冲顶观景亭，触发金色日出佛光特效",
    actionLabel: "🥾 冲刺登顶 [空格]",
    secondaryActionLabel: "🌅 山顶打卡 [F]",
    accent: "#15803d",
  },
  {
    id: "expedition",
    category: "outdoor",
    name: "湾区远行 · 跨城背包徒步",
    emoji: "🎒",
    tagline: "背上行囊开启跨城远行打卡，燃放信号弹点亮里程碑赚旅途赏金",
    actionLabel: "🧭 徒步推进 [空格]",
    secondaryActionLabel: "🎆 信号弹休整 [F]",
    accent: "#7c3aed",
  },
  {
    id: "hunting",
    category: "outdoor",
    name: "户外狩猎 · 3D 丛林拉弓射箭",
    emoji: "🏹",
    tagline: "瞄准丛林移动野猪与梅花鹿靶标，发射发光 3D 箭矢命中爆星",
    actionLabel: "🏹 拉弓射箭 [空格]",
    secondaryActionLabel: "🔍 鹰眼锁定 [F]",
    accent: "#b45309",
  },
  {
    id: "beach_concert",
    category: "outdoor",
    name: "海滨篝火音乐节 · 霓虹舞台",
    emoji: "🎸",
    tagline: "滨海露营霓虹音浪舞台与跃动均衡器灯柱，弹唱粤语金曲引爆荧光海",
    actionLabel: "🎸 弹唱金曲 [空格]",
    secondaryActionLabel: "🎆 荧光棒合唱 [F]",
    accent: "#db2777",
  },
  {
    id: "scuba_diving",
    category: "outdoor",
    name: "大鹏珊瑚礁深海潜水 · 海龟共游",
    emoji: "🤿",
    tagline: "潜入 3D 碧蓝海底珊瑚礁秘境，伴随上升气泡流与 3D 巨型海龟水下摄影",
    actionLabel: "🤿 深潜探礁 [空格]",
    secondaryActionLabel: "📸 水下拍海龟 [F]",
    accent: "#0284c7",
  },
];

export interface AviationSportSnapshot {
  mode: AviationSportMode;
  altitudeM: number;
  speedKmh: number;
  score: number;
  aiScore?: number;
  combo: number;
  droneCameraActive: boolean;
  lastEventText: string;
}

export interface AviationSportUpdateResult {
  overridePlayerPos?: { x: number; y: number; z: number; yaw: number };
  droneCamPos?: { x: number; y: number; z: number; lookX: number; lookY: number; lookZ: number };
  toast?: string;
  rewardMood?: number;
  rewardYuan?: number;
}

export interface AviationAndSportsSystem {
  start(
    mode: Exclude<AviationSportMode, "none">,
    origin: { x: number; z: number },
  ): { spawnX: number; spawnZ: number; toast: string };
  stop(): { returnX: number; returnZ: number; toast: string } | null;
  triggerAction(): { toast: string; scored?: boolean; rewardYuan?: number; rewardMood?: number; restoreEnergy?: boolean };
  triggerSecondaryAction(): { toast: string; scored?: boolean; rewardYuan?: number; rewardMood?: number; restoreEnergy?: boolean };
  triggerDescend(): { toast: string };
  toggleDroneCamera(): { active: boolean; toast: string };
  /** Returns the rigid child seatSocket (Ferris-Wheel-grade motion binding, ZERO 1-frame jitter!). */
  getMountSeatSocket(): THREE.Object3D | null;
  update(
    dt: number,
    playerPos: { x: number; z: number },
    actorGroup: THREE.Object3D | null | undefined,
    input: { moveX: number; moveZ: number; ascend: boolean; descend: boolean; camYaw: number },
  ): AviationSportUpdateResult;
  snapshot(): AviationSportSnapshot;
  dispose(): void;
}

interface VfxParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
}

export function createAviationAndSportsSystem(
  scene: THREE.Scene,
  groundHeightAt: (x: number, z: number) => number,
): AviationAndSportsSystem {
  const root = new THREE.Group();
  root.name = "world2-aviation-and-sports";
  scene.add(root);

  let mode: AviationSportMode = "none";
  let elapsed = 0;
  let score = 0;
  let aiScore = 0;
  let combo = 0;
  let lastEventText = "";
  let droneCameraActive = false;
  let boostTimer = 0;
  let baitBonus = false;
  let eagleEyeTimer = 0;
  let hikeStepPct = 0;
  let trekKm = 0;

  // Shared kinematic state (zero per-frame allocations)
  const craftPos = new THREE.Vector3();
  let craftYaw = 0;
  let craftSpeedMps = 0;
  let craftAltOffset = 0;
  let trickTimer = 0;
  let trickType: "none" | "ollie" | "spin" | "surf_air" = "none";
  const returnAnchor = { x: 0, z: 0 };
  const courtAnchor = { x: 0, y: 0, z: 0 };

  // ---------------------------------------------------------------------------
  // 0. Pooled 3D Visual FX Engine (48 particles + expanding shockwave/splash ring)
  // ---------------------------------------------------------------------------
  const vfxGroup = new THREE.Group();
  root.add(vfxGroup);
  const vfxGeo = new THREE.OctahedronGeometry(0.16, 0);
  const vfxPool: VfxParticle[] = [];
  for (let i = 0; i < 48; i++) {
    const m = new THREE.Mesh(
      vfxGeo,
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.9 }),
    );
    m.visible = false;
    vfxGroup.add(m);
    vfxPool.push({ mesh: m, vel: new THREE.Vector3(), life: 0, maxLife: 0.8, gravity: 7.5 });
  }
  let vfxCursor = 0;

  const vfxRing = new THREE.Mesh(
    new THREE.RingGeometry(0.5, 0.95, 28),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0, side: THREE.DoubleSide }),
  );
  vfxRing.rotation.x = -Math.PI / 2;
  vfxRing.visible = false;
  vfxGroup.add(vfxRing);
  let vfxRingT = -1;

  const spawnVfxBurst = (
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count = 14,
    speed = 5.5,
    gravity = 7.5,
    ringColor?: number,
  ) => {
    for (let i = 0; i < count; i++) {
      const p = vfxPool[vfxCursor]!;
      vfxCursor = (vfxCursor + 1) % vfxPool.length;
      p.mesh.position.set(x, y, z);
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.45 + Math.random() * 0.75);
      p.vel.set(Math.cos(ang) * spd, speed * (0.4 + Math.random() * 0.85), Math.sin(ang) * spd);
      p.maxLife = 0.55 + Math.random() * 0.45;
      p.life = p.maxLife;
      p.gravity = gravity;
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(colorHex);
      mat.opacity = 0.95;
      p.mesh.scale.setScalar(0.8 + Math.random() * 0.7);
      p.mesh.visible = true;
    }
    if (ringColor !== undefined) {
      vfxRing.position.set(x, y + 0.08, z);
      (vfxRing.material as THREE.MeshBasicMaterial).color.setHex(ringColor);
      vfxRing.visible = true;
      vfxRingT = 0;
    }
  };

  // ---------------------------------------------------------------------------
  // 1. ✈️ Commercial Airliner (Jetliner)
  // ---------------------------------------------------------------------------
  const airplaneGroup = new THREE.Group();
  airplaneGroup.visible = false;
  root.add(airplaneGroup);
  const bodyWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.45, roughness: 0.22 });
  const accentBlue = new THREE.MeshStandardMaterial({ color: 0x0284c7, metalness: 0.5, roughness: 0.25 });
  const darkGlass = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.85, roughness: 0.12 });
  const engineMetal = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.78, roughness: 0.28 });

  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.35, 18.0, 20), bodyWhite);
  fuselage.rotation.x = Math.PI / 2;
  const noseCone = new THREE.Mesh(new THREE.ConeGeometry(1.45, 3.6, 20), bodyWhite);
  noseCone.rotation.x = Math.PI / 2;
  noseCone.position.z = 10.8;
  const tailCone = new THREE.Mesh(new THREE.ConeGeometry(1.35, 4.2, 20), accentBlue);
  tailCone.rotation.x = -Math.PI / 2;
  tailCone.position.z = -11.1;
  const cockpitWin = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.55, 1.4), darkGlass);
  cockpitWin.position.set(0, 0.55, 8.8);
  const mainWing = new THREE.Mesh(new THREE.BoxGeometry(20.0, 0.28, 3.2), bodyWhite);
  mainWing.position.set(0, -0.25, 0.8);
  const tailPlane = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.22, 1.6), bodyWhite);
  tailPlane.position.set(0, 0.3, -9.6);
  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.26, 4.2, 3.0), accentBlue);
  tailFin.position.set(0, 2.3, -9.4);
  const afterburners: THREE.Mesh[] = [];
  for (const sx of [-4.4, 4.4]) {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.58, 2.8, 14), engineMetal);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(sx, -0.95, 1.3);
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.48, 3.2, 12),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.78 }),
    );
    flame.rotation.x = -Math.PI / 2;
    flame.position.set(sx, -0.95, -1.7);
    airplaneGroup.add(pod, flame);
    afterburners.push(flame);
  }
  const navRed = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  navRed.position.set(-10.0, -0.15, 0.8);
  const navGreen = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
  navGreen.position.set(10.0, -0.15, 0.8);
  const airplaneSeatSocket = new THREE.Object3D();
  airplaneSeatSocket.position.set(0, 0.35, 7.2);
  airplaneGroup.add(fuselage, noseCone, tailCone, cockpitWin, mainWing, tailPlane, tailFin, navRed, navGreen, airplaneSeatSocket);

  // ---------------------------------------------------------------------------
  // 2. 🚁 Sightseeing Helicopter
  // ---------------------------------------------------------------------------
  const heliGroup = new THREE.Group();
  heliGroup.visible = false;
  root.add(heliGroup);
  const heliRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.42, roughness: 0.28 });
  const heliCabin = new THREE.Mesh(new THREE.SphereGeometry(1.65, 18, 14), heliRed);
  heliCabin.scale.set(0.95, 0.82, 1.55);
  heliCabin.position.set(0, 1.5, 0.4);
  const heliCanopy = new THREE.Mesh(
    new THREE.SphereGeometry(1.5, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0x0ea5e9, metalness: 0.75, roughness: 0.1, transparent: true, opacity: 0.65 }),
  );
  heliCanopy.scale.set(0.92, 0.74, 1.15);
  heliCanopy.position.set(0, 1.65, 1.15);
  const tailBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.42, 5.2, 10), heliRed);
  tailBoom.rotation.x = Math.PI / 2;
  tailBoom.position.set(0, 1.65, -3.8);
  const heliSkids = new THREE.Group();
  for (const sx of [-1.15, 1.15]) {
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.2, 8), engineMetal);
    skid.rotation.x = Math.PI / 2;
    skid.position.set(sx, 0.16, 0.4);
    heliSkids.add(skid);
  }
  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 3.05, 0.2);
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.35 });
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.06, 0.28), bladeMat);
  const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 8.6), bladeMat);
  const rotorDisc = new THREE.Mesh(
    new THREE.RingGeometry(1.2, 4.3, 28),
    new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.22, side: THREE.DoubleSide }),
  );
  rotorDisc.rotation.x = -Math.PI / 2;
  mainRotor.add(b1, b2, rotorDisc);
  const tailRotor = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.5, 0.16), bladeMat);
  tailRotor.position.set(0.32, 1.72, -6.2);
  const heliSeatSocket = new THREE.Object3D();
  heliSeatSocket.position.set(0, 0.95, 0.95);
  heliGroup.add(heliCabin, heliCanopy, tailBoom, heliSkids, mainRotor, tailRotor, heliSeatSocket);

  // ---------------------------------------------------------------------------
  // 3. 🛸 eVTOL Flying Car (XPeng AeroHT / EHang style)
  // ---------------------------------------------------------------------------
  const evtolGroup = new THREE.Group();
  evtolGroup.visible = false;
  root.add(evtolGroup);
  const evBody = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.92, 4.6), bodyWhite);
  evBody.position.set(0, 0.95, 0);
  const evCanopy = new THREE.Mesh(
    new THREE.BoxGeometry(1.85, 0.65, 2.55),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.85, roughness: 0.1, transparent: true, opacity: 0.78 }),
  );
  evCanopy.position.set(0, 1.55, 0.15);
  const evRotors: THREE.Object3D[] = [];
  const cyanGlow = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
  for (const [rx, rz] of [[-2.1, 1.7], [2.1, 1.7], [-2.1, -1.7], [2.1, -1.7]] as const) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.14, 0.24), engineMetal);
    arm.position.set(rx * 0.68, 1.22, rz);
    const duct = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.09, 8, 22), cyanGlow);
    duct.rotation.x = Math.PI / 2;
    duct.position.set(rx, 1.28, rz);
    const prop = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.04, 0.14), bladeMat);
    prop.position.set(rx, 1.3, rz);
    evtolGroup.add(arm, duct, prop);
    evRotors.push(prop);
  }
  const evtolSeatSocket = new THREE.Object3D();
  evtolSeatSocket.position.set(0, 0.92, 0.25);
  evtolGroup.add(evBody, evCanopy, evtolSeatSocket);

  // ---------------------------------------------------------------------------
  // 4. 🎮 Quadcopter Camera Drone (DJI Mavic style)
  // ---------------------------------------------------------------------------
  const droneGroup = new THREE.Group();
  droneGroup.visible = false;
  root.add(droneGroup);
  const droneCore = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.22, 0.85), engineMetal);
  const droneGimbal = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), darkGlass);
  droneGimbal.position.set(0, -0.12, 0.38);
  const droneProps: THREE.Object3D[] = [];
  for (const [dx, dz, col] of [[-0.62, 0.52, 0x22c55e], [0.62, 0.52, 0x22c55e], [-0.62, -0.52, 0xef4444], [0.62, -0.52, 0xef4444]] as const) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.06, 0.08), bladeMat);
    arm.position.set(dx * 0.55, 0, dz * 0.55);
    arm.rotation.y = Math.atan2(dx, dz);
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.025, 0.07), bodyWhite);
    p.position.set(dx, 0.09, dz);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 6), new THREE.MeshBasicMaterial({ color: col }));
    led.position.set(dx, -0.05, dz);
    droneGroup.add(arm, p, led);
    droneProps.push(p);
  }
  droneGroup.add(droneCore, droneGimbal);

  // ---------------------------------------------------------------------------
  // 5. 🛹 Skateboard / 🛼 Roller Skates / 🏄 Surfboard + Ocean Wave
  // ---------------------------------------------------------------------------
  const skateGroup = new THREE.Group();
  skateGroup.visible = false;
  root.add(skateGroup);
  const skateDeck = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.045, 0.88),
    new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 }),
  );
  skateDeck.position.y = 0.09;
  const wheelGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.045, 10);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3 });
  for (const [wx, wz] of [[-0.10, 0.28], [0.10, 0.28], [-0.10, -0.28], [0.10, -0.28]] as const) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, 0.045, wz);
    skateGroup.add(w);
  }
  skateGroup.add(skateDeck);

  const rollerGroup = new THREE.Group();
  rollerGroup.visible = false;
  root.add(rollerGroup);
  const neonPink = new THREE.MeshBasicMaterial({ color: 0xf472b6 });
  for (const rx of [-0.18, 0.18]) {
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.42), new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35 }));
    boot.position.set(rx, 0.15, 0);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.05, 0.44), neonPink);
    strip.position.set(rx, 0.05, 0);
    rollerGroup.add(boot, strip);
  }

  const surfGroup = new THREE.Group();
  surfGroup.visible = false;
  root.add(surfGroup);
  const surfBoard = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.24, 2.25, 14),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.3, roughness: 0.18 }),
  );
  surfBoard.rotation.x = Math.PI / 2;
  surfBoard.scale.set(1.0, 1.0, 0.22);
  surfBoard.position.y = 0.14;
  surfGroup.add(surfBoard);

  const surfWaveGroup = new THREE.Group();
  surfWaveGroup.visible = false;
  root.add(surfWaveGroup);
  const oceanPlane = new THREE.Mesh(
    new THREE.BoxGeometry(42, 0.12, 34),
    new THREE.MeshStandardMaterial({ color: 0x0284c7, emissive: 0x0369a1, emissiveIntensity: 0.45, roughness: 0.12, transparent: true, opacity: 0.88 }),
  );
  oceanPlane.position.set(0, 0.06, 0);
  const curlingWave = new THREE.Mesh(
    new THREE.CylinderGeometry(2.6, 2.6, 36, 16, 1, true, 0, Math.PI * 1.15),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.5, roughness: 0.1, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
  );
  curlingWave.rotation.z = Math.PI / 2;
  curlingWave.position.set(0, 2.1, -6.5);
  surfWaveGroup.add(oceanPlane, curlingWave);

  // ---------------------------------------------------------------------------
  // 6. 🏀 Basketball / ⚽ Football / 🏓 Ping-Pong / 🏸 Badminton 3D Courts
  // ---------------------------------------------------------------------------
  const courtGroup = new THREE.Group();
  courtGroup.visible = false;
  root.add(courtGroup);

  const bballGroup = new THREE.Group();
  bballGroup.visible = false;
  courtGroup.add(bballGroup);
  const bCourt = new THREE.Mesh(new THREE.BoxGeometry(16, 0.08, 16), new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.72, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  bCourt.position.set(0, 0.05, 0);
  const bPaint = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.09, 6.2), new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  bPaint.position.set(0, 0.06, -4.6);
  const bPole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 3.6, 10), engineMetal);
  bPole.position.set(0, 1.8, -7.2);
  const bBoard = new THREE.Mesh(
    new THREE.BoxGeometry(2.0, 1.25, 0.09),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.78, roughness: 0.15 }),
  );
  bBoard.position.set(0, 3.45, -6.5);
  const bRim = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.04, 8, 18), new THREE.MeshStandardMaterial({ color: 0xf97316, metalness: 0.5 }));
  bRim.rotation.x = Math.PI / 2;
  bRim.position.set(0, 3.05, -6.1);
  const bBall = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.55 }));
  bBall.position.set(0, 1.1, 2.0);
  // Animated 3D Opponent Defender on the Basketball Court
  const bDefender = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.32, 1.05, 6, 10),
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45 }),
  );
  bDefender.position.set(1.5, 1.0, -3.2);
  bballGroup.add(bCourt, bPaint, bPole, bBoard, bRim, bBall, bDefender);

  const fballGroup = new THREE.Group();
  fballGroup.visible = false;
  courtGroup.add(fballGroup);
  const fTurf = new THREE.Mesh(new THREE.BoxGeometry(20, 0.08, 22), new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  fTurf.position.set(0, 0.05, 0);
  const goalMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.3, roughness: 0.3 });
  const gLeft = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.6, 8), goalMat);
  gLeft.position.set(-3.6, 1.3, -8.5);
  const gRight = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.6, 8), goalMat);
  gRight.position.set(3.6, 1.3, -8.5);
  const gCross = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 7.3, 8), goalMat);
  gCross.rotation.z = Math.PI / 2;
  gCross.position.set(0, 2.6, -8.5);
  const keeper = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 1.0, 6, 10), new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 }));
  keeper.position.set(0, 1.0, -7.8);
  const fBall = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 }));
  fBall.position.set(0, 0.25, 2.0);
  // Animated 3D Opponent Striker/Defender on the Football Pitch
  const fDefender = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.32, 1.0, 6, 10),
    new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45 }),
  );
  fDefender.position.set(-2.2, 1.0, -3.4);
  fballGroup.add(fTurf, gLeft, gRight, gCross, keeper, fBall, fDefender);

  const ppGroup = new THREE.Group();
  ppGroup.visible = false;
  courtGroup.add(ppGroup);
  const ppFloor = new THREE.Mesh(new THREE.BoxGeometry(10, 0.08, 10), new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.75 }));
  ppFloor.position.set(0, 0.04, 0);
  const ppTable = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 2.95), new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.35 }));
  ppTable.position.set(0, 0.82, 0);
  const ppNet = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.18, 0.03), goalMat);
  ppNet.position.set(0, 0.94, 0);
  const ppBall = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfde047 }));
  ppBall.position.set(0, 1.05, 0.5);
  const ppOpponent = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 14), new THREE.MeshStandardMaterial({ color: 0xef4444 }));
  ppOpponent.rotation.x = Math.PI / 2;
  ppOpponent.position.set(0, 1.05, -1.65);
  ppGroup.add(ppFloor, ppTable, ppNet, ppBall, ppOpponent);

  const badmGroup = new THREE.Group();
  badmGroup.visible = false;
  courtGroup.add(badmGroup);
  const badmFloor = new THREE.Mesh(new THREE.BoxGeometry(11, 0.08, 16), new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.72 }));
  badmFloor.position.set(0, 0.04, 0);
  const badmNet = new THREE.Mesh(
    new THREE.BoxGeometry(7.2, 0.75, 0.04),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.75 }),
  );
  badmNet.position.set(0, 1.35, 0);
  const shuttle = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 10), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  shuttle.position.set(0, 2.0, 2.0);
  badmGroup.add(badmFloor, badmNet, shuttle);

  // ---------------------------------------------------------------------------
  // 7. 🏕️ Outdoor Wilderness Venues (Camping, Wild Fishing, Hiking, Expedition, Hunting)
  // ---------------------------------------------------------------------------
  // 7a. Glamping Camp + Roaring 3D Campfire
  const campGroup = new THREE.Group();
  campGroup.visible = false;
  courtGroup.add(campGroup);
  const campLawn = new THREE.Mesh(new THREE.CylinderGeometry(10.5, 10.8, 0.08, 28), new THREE.MeshStandardMaterial({ color: 0x365314, roughness: 0.9 }));
  campLawn.position.set(0, 0.04, -1.0);
  const tent = new THREE.Mesh(new THREE.ConeGeometry(3.2, 3.6, 4), new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.72 }));
  tent.rotation.y = Math.PI / 4;
  tent.position.set(-4.2, 1.85, -3.5);
  const firePit = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.2, 8, 18), new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.9 }));
  firePit.rotation.x = Math.PI / 2;
  firePit.position.set(0, 0.18, -1.5);
  const flameOuter = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.45, 10), new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.88 }));
  flameOuter.position.set(0, 0.85, -1.5);
  const flameInner = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.95, 8), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
  flameInner.position.set(0, 0.65, -1.5);
  const campLight = new THREE.PointLight(0xfb923c, 2.6, 18);
  campLight.position.set(0, 1.6, -1.5);
  campGroup.add(campLawn, tent, firePit, flameOuter, flameInner, campLight);

  // 7b. Wild Fishing Creek + Dock + Leaping Golden Fish
  const fishGroup = new THREE.Group();
  fishGroup.visible = false;
  courtGroup.add(fishGroup);
  const creekWater = new THREE.Mesh(
    new THREE.BoxGeometry(22, 0.08, 12),
    new THREE.MeshStandardMaterial({ color: 0x0e7490, emissive: 0x0891b2, emissiveIntensity: 0.42, roughness: 0.12, transparent: true, opacity: 0.86 }),
  );
  creekWater.position.set(0, 0.04, -5.2);
  const fishDock = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.12, 4.5), new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.82 }));
  fishDock.position.set(0, 0.08, 2.0);
  const bobber = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  bobber.position.set(0, 0.18, -3.6);
  const wildFish = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.85, 10), new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 0.5, metalness: 0.4 }));
  wildFish.rotation.x = Math.PI / 2;
  wildFish.visible = false;
  fishGroup.add(creekWater, fishDock, bobber, wildFish);

  // 7c. Wild Mountain Hiking Trail + Summit Pavilion
  const hikeGroup = new THREE.Group();
  hikeGroup.visible = false;
  courtGroup.add(hikeGroup);
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85 });
  for (let i = 0; i < 8; i++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.25, 1.5), stoneMat);
    step.position.set(0, 0.12 + i * 0.24, 2.0 - i * 1.4);
    hikeGroup.add(step);
  }
  const summitRoof = new THREE.Mesh(new THREE.ConeGeometry(3.2, 1.6, 6), new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.55 }));
  summitRoof.position.set(0, 5.2, -9.2);
  const sunHalo = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.12, 8, 28), new THREE.MeshBasicMaterial({ color: 0xfde047 }));
  sunHalo.position.set(0, 4.6, -10.8);
  hikeGroup.add(summitRoof, sunHalo);

  // 7d. Cross-Bay Expedition Trailhead Arch & Milestone Post
  const expGroup = new THREE.Group();
  expGroup.visible = false;
  courtGroup.add(expGroup);
  const expPath = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.08, 18), new THREE.MeshStandardMaterial({ color: 0xa16207, roughness: 0.9 }));
  expPath.position.set(0, 0.04, -2.0);
  const archL = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 4.2, 8), new THREE.MeshStandardMaterial({ color: 0x7c2d12 }));
  archL.position.set(-2.6, 2.1, -4.5);
  const archR = archL.clone();
  archR.position.set(2.6, 2.1, -4.5);
  const archTop = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.55, 0.4), new THREE.MeshStandardMaterial({ color: 0x7c3aed, emissive: 0x6d28d9, emissiveIntensity: 0.45 }));
  archTop.position.set(0, 4.2, -4.5);
  expGroup.add(expPath, archL, archR, archTop);

  // 7e. Wilderness Archery Hunting Clearing + Moving 3D Prey Targets + Glowing Arrow
  const huntGroup = new THREE.Group();
  huntGroup.visible = false;
  courtGroup.add(huntGroup);
  const huntMeadow = new THREE.Mesh(new THREE.BoxGeometry(20, 0.08, 20), new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.92 }));
  huntMeadow.position.set(0, 0.04, -2.0);
  const preyTargets: THREE.Group[] = [];
  const preyMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.72 });
  const preyHighlightMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, wireframe: true });
  for (let i = 0; i < 2; i++) {
    const pg = new THREE.Group();
    pg.position.set(i === 0 ? -3.5 : 3.5, 0.65, -7.5 - i * 3.0);
    const pBody = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.68, 0.55), preyMat);
    const pHead = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.36, 0.36), preyMat);
    pHead.position.set(0.65, 0.2, 0);
    const pRing = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.92, 16), preyHighlightMat);
    pRing.name = "eagle-ring";
    pRing.visible = false;
    pg.add(pBody, pHead, pRing);
    huntGroup.add(pg);
    preyTargets.push(pg);
  }
  const arrowMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, 1.35, 8),
    new THREE.MeshBasicMaterial({ color: 0xfef08a }),
  );
  arrowMesh.rotation.x = Math.PI / 2;
  arrowMesh.visible = false;
  huntGroup.add(huntMeadow, arrowMesh);

  // ---------------------------------------------------------------------------
  // 8. 🎈 Hot Air Balloon, 🪂 Paraglider, 🛶 Kayak, 🚴 Road Bike, 🎸 Concert, 🤿 Scuba
  // ---------------------------------------------------------------------------
  // 8a. 🎈 Hot Air Balloon (Giant Striped Envelope + Wicker Basket + Burner Flame + SeatSocket)
  const balloonGroup = new THREE.Group();
  balloonGroup.visible = false;
  root.add(balloonGroup);
  const balloonSeatSocket = new THREE.Object3D();
  balloonSeatSocket.position.set(0, 0.35, 0);
  const basket = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.15, 1.75), new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.88 }));
  basket.position.y = 0.58;
  const burnerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.95, 10), new THREE.MeshBasicMaterial({ color: 0xf97316 }));
  burnerFlame.position.y = 2.6;
  const envelope = new THREE.Mesh(
    new THREE.SphereGeometry(4.4, 24, 18),
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.48 }),
  );
  envelope.scale.set(1, 1.22, 1);
  envelope.position.y = 8.4;
  const envelopeBand = new THREE.Mesh(
    new THREE.TorusGeometry(4.36, 0.55, 10, 28),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 }),
  );
  envelopeBand.rotation.x = Math.PI / 2;
  envelopeBand.position.y = 8.4;
  for (const [rx, rz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]] as const) {
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 3.0, 6), engineMetal);
    cable.position.set(rx, 2.5, rz);
    balloonGroup.add(cable);
  }
  balloonGroup.add(basket, burnerFlame, envelope, envelopeBand, balloonSeatSocket);

  // 8b. 🪂 Coastal Paraglider (Curved Rainbow Canopy Wing + Suspension Lines + SeatSocket)
  const paragliderGroup = new THREE.Group();
  paragliderGroup.visible = false;
  root.add(paragliderGroup);
  const paraSeatSocket = new THREE.Object3D();
  paraSeatSocket.position.set(0, 0.0, 0);
  const paraWing = new THREE.Mesh(
    new THREE.CylinderGeometry(4.2, 4.2, 2.2, 18, 1, true, -Math.PI * 0.42, Math.PI * 0.84),
    new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x0284c7, emissiveIntensity: 0.25, roughness: 0.4, side: THREE.DoubleSide }),
  );
  paraWing.rotation.x = Math.PI / 2;
  paraWing.position.set(0, 1.4, 0);
  const paraStripe = new THREE.Mesh(
    new THREE.CylinderGeometry(4.23, 4.23, 0.65, 18, 1, true, -Math.PI * 0.42, Math.PI * 0.84),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, side: THREE.DoubleSide }),
  );
  paraStripe.rotation.x = Math.PI / 2;
  paraStripe.position.set(0, 1.4, 0);
  for (const sx of [-2.8, -1.4, 1.4, 2.8]) {
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 4.4, 5), bodyWhite);
    line.position.set(sx * 0.5, 2.8, 0);
    line.rotation.z = sx * 0.22;
    paragliderGroup.add(line);
  }
  paragliderGroup.add(paraWing, paraStripe, paraSeatSocket);

  // 8c. 🛶 Ocean Kayak + Double Paddle + SeatSocket
  const kayakGroup = new THREE.Group();
  kayakGroup.visible = false;
  root.add(kayakGroup);
  const kayakSeatSocket = new THREE.Object3D();
  kayakSeatSocket.position.set(0, 0.34, 0);
  const kayakHull = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.45, 4.0, 14),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.28 }),
  );
  kayakHull.rotation.x = Math.PI / 2;
  kayakHull.scale.set(1.0, 1.0, 0.52);
  kayakHull.position.y = 0.22;
  const kayakPaddle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.5, 8), engineMetal);
  kayakPaddle.rotation.z = Math.PI / 2;
  kayakPaddle.position.set(0, 0.82, 0.35);
  kayakGroup.add(kayakHull, kayakPaddle, kayakSeatSocket);

  // 8d. 🚴 Carbon Road Bike + Spinning Wheels + SeatSocket
  const bikeGroup = new THREE.Group();
  bikeGroup.visible = false;
  root.add(bikeGroup);
  const bikeSeatSocket = new THREE.Object3D();
  bikeSeatSocket.position.set(0, 0.72, -0.15);
  const bikeFrame = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.48, 1.35), new THREE.MeshStandardMaterial({ color: 0x16a34a, metalness: 0.65, roughness: 0.25 }));
  bikeFrame.position.set(0, 0.62, 0);
  const bikeWheelGeo = new THREE.TorusGeometry(0.36, 0.045, 8, 20);
  bikeWheelGeo.rotateY(Math.PI / 2);
  const bikeWheelF = new THREE.Mesh(bikeWheelGeo, bladeMat);
  bikeWheelF.position.set(0, 0.38, 0.78);
  const bikeWheelR = new THREE.Mesh(bikeWheelGeo, bladeMat);
  bikeWheelR.position.set(0, 0.38, -0.78);
  const bikeBar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.55, 8), engineMetal);
  bikeBar.rotation.z = Math.PI / 2;
  bikeBar.position.set(0, 0.96, 0.56);
  bikeGroup.add(bikeFrame, bikeWheelF, bikeWheelR, bikeBar, bikeSeatSocket);

  // 8e. 🎸 Beach Bonfire Music Festival Stage (Neon Equalizer Bars + Glowstick Crowd)
  const concertGroup = new THREE.Group();
  concertGroup.visible = false;
  courtGroup.add(concertGroup);
  const stageDeck = new THREE.Mesh(new THREE.BoxGeometry(12, 0.12, 8), new THREE.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.4 }));
  stageDeck.position.set(0, 0.06, -3.5);
  const stageArch = new THREE.Mesh(
    new THREE.TorusGeometry(5.6, 0.24, 10, 28, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0xec4899 }),
  );
  stageArch.position.set(0, 0.12, -5.8);
  const eqBars: THREE.Mesh[] = [];
  const eqColors = [0xec4899, 0xa855f7, 0x38bdf8, 0xfacc15, 0x22c55e];
  for (let i = 0; i < 5; i++) {
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 2.0, 0.35),
      new THREE.MeshBasicMaterial({ color: eqColors[i]! }),
    );
    bar.position.set((i - 2) * 1.4, 1.2, -5.8);
    concertGroup.add(bar);
    eqBars.push(bar);
  }
  concertGroup.add(stageDeck, stageArch);

  // 8f. 🤿 Dapeng Coral Reef Scuba Diving (Translucent Turquoise Reef + Corals + Animated Sea Turtle)
  const scubaGroup = new THREE.Group();
  scubaGroup.visible = false;
  courtGroup.add(scubaGroup);
  const reefSand = new THREE.Mesh(new THREE.CylinderGeometry(12, 12.4, 0.08, 28), new THREE.MeshStandardMaterial({ color: 0x0e7490, emissive: 0x0369a1, emissiveIntensity: 0.45, roughness: 0.7 }));
  reefSand.position.set(0, 0.04, -2.0);
  const coralColors = [0xf43f5e, 0xf59e0b, 0xa855f7, 0x22c55e, 0x38bdf8];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const coral = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.65 + (i % 3) * 0.25, 0),
      new THREE.MeshStandardMaterial({ color: coralColors[i % coralColors.length]!, emissive: coralColors[i % coralColors.length]!, emissiveIntensity: 0.35, roughness: 0.65 }),
    );
    coral.position.set(Math.cos(a) * 5.8, 0.55, -2.0 + Math.sin(a) * 5.8);
    scubaGroup.add(coral);
  }
  const seaTurtle = new THREE.Group();
  const turtleShell = new THREE.Mesh(new THREE.SphereGeometry(0.78, 14, 10), new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.5 }));
  turtleShell.scale.set(1.1, 0.42, 1.35);
  const turtleHead = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), new THREE.MeshStandardMaterial({ color: 0x4ade80 }));
  turtleHead.position.set(0, 0.05, 1.15);
  seaTurtle.add(turtleShell, turtleHead);
  seaTurtle.position.set(0, 2.4, -3.5);
  scubaGroup.add(reefSand, seaTurtle);

  // 8g. ⛷️ Alpine Powder Skiing (3D Snow Slope + Slalom Gates + Dual Skis Underfoot)
  const skiGroup = new THREE.Group();
  skiGroup.visible = false;
  root.add(skiGroup);
  const skiMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.25, metalness: 0.35 });
  for (const sx of [-0.18, 0.18]) {
    const ski = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.04, 1.75), skiMat);
    ski.position.set(sx, 0.04, 0);
    skiGroup.add(ski);
  }
  const skiSlopeGroup = new THREE.Group();
  skiSlopeGroup.visible = false;
  root.add(skiSlopeGroup);
  const snowField = new THREE.Mesh(
    new THREE.BoxGeometry(34, 0.08, 36),
    new THREE.MeshStandardMaterial({ color: 0xf0f9ff, roughness: 0.72, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
  );
  snowField.position.set(0, 0.05, -6.0);
  skiSlopeGroup.add(snowField);
  for (let i = 0; i < 6; i++) {
    const fCol = i % 2 === 0 ? 0xef4444 : 0x2563eb;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.9, 8), new THREE.MeshStandardMaterial({ color: fCol }));
    pole.position.set((i % 2 === 0 ? -4.2 : 4.2), 1.0, 4.0 - i * 4.2);
    skiSlopeGroup.add(pole);
  }

  // Projectile flight state for ball sports, wild fish & hunting arrows
  let ballFlightT = -1;
  let ballWillScore = false;
  let ballPowerShot = false;
  const ballStart = new THREE.Vector3();
  const ballEnd = new THREE.Vector3();

  const hideAllVisuals = () => {
    airplaneGroup.visible = false;
    heliGroup.visible = false;
    evtolGroup.visible = false;
    droneGroup.visible = false;
    skateGroup.visible = false;
    rollerGroup.visible = false;
    surfGroup.visible = false;
    surfWaveGroup.visible = false;
    courtGroup.visible = false;
    bballGroup.visible = false;
    fballGroup.visible = false;
    ppGroup.visible = false;
    badmGroup.visible = false;
    campGroup.visible = false;
    fishGroup.visible = false;
    hikeGroup.visible = false;
    expGroup.visible = false;
    huntGroup.visible = false;
    balloonGroup.visible = false;
    paragliderGroup.visible = false;
    kayakGroup.visible = false;
    bikeGroup.visible = false;
    concertGroup.visible = false;
    scubaGroup.visible = false;
    skiGroup.visible = false;
    skiSlopeGroup.visible = false;
  };

  return {
    start(nextMode, origin) {
      hideAllVisuals();
      mode = nextMode;
      score = 0;
      aiScore = 0;
      combo = 0;
      trickTimer = 0;
      trickType = "none";
      ballFlightT = -1;
      boostTimer = 0;
      baitBonus = false;
      eagleEyeTimer = 0;
      hikeStepPct = 0;
      trekKm = 0;
      droneCameraActive = false;
      returnAnchor.x = origin.x;
      returnAnchor.z = origin.z;

      const gy = groundHeightAt(origin.x, origin.z);
      craftYaw = 0;
      craftSpeedMps = 0;

      if (nextMode === "airplane") {
        craftAltOffset = 68;
        craftSpeedMps = 28;
        craftPos.set(origin.x, gy + craftAltOffset, origin.z);
        airplaneGroup.visible = true;
        airplaneGroup.position.copy(craftPos);
        spawnVfxBurst(craftPos.x, craftPos.y, craftPos.z, 0x38bdf8, 18, 8, 1.5, 0x38bdf8);
        lastEventText = "✈️ 已登机起飞！整机刚性绑定零抖动，WASD 控制航向，空格爬升，F 键加力喷射！";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }
      if (nextMode === "hot_air_balloon") {
        craftAltOffset = 28;
        craftSpeedMps = 4;
        craftPos.set(origin.x, gy + craftAltOffset, origin.z);
        balloonGroup.visible = true;
        balloonGroup.position.copy(craftPos);
        spawnVfxBurst(craftPos.x, craftPos.y + 2.5, craftPos.z, 0xf97316, 16, 4.5, -2.5, 0xfacc15);
        lastEventText = "🎈 湾区观光热气球已点火升空！空格点火拉升，F 云端打卡，Shift 缓降！";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }
      if (nextMode === "paraglider") {
        craftAltOffset = 46;
        craftSpeedMps = 14;
        craftPos.set(origin.x, gy + craftAltOffset, origin.z);
        paragliderGroup.visible = true;
        paragliderGroup.position.copy(craftPos);
        spawnVfxBurst(craftPos.x, craftPos.y, craftPos.z, 0x22d3ee, 16, 5.5, 1.2, 0x06b6d4);
        lastEventText = "🪂 海岸滑翔伞已乘风起飞！WASD 御风滑翔，空格乘上升气流爬升，F 螺旋特技！";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }
      if (nextMode === "kayak") {
        craftAltOffset = 0.08;
        craftSpeedMps = 0;
        craftPos.set(origin.x, gy + 0.08, origin.z);
        kayakGroup.visible = true;
        kayakGroup.position.copy(craftPos);
        surfWaveGroup.visible = true;
        surfWaveGroup.position.set(origin.x, gy, origin.z);
        spawnVfxBurst(origin.x, gy + 0.3, origin.z, 0x7dd3fc, 16, 5.5, 8, 0x06b6d4);
        lastEventText = "🛶 深圳湾皮划艇已下水！WASD 自由划行，空格双桨冲刺，F 激流回旋！";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }
      if (nextMode === "coastal_cycling") {
        craftAltOffset = 0.02;
        craftSpeedMps = 0;
        craftPos.set(origin.x, gy + 0.02, origin.z);
        bikeGroup.visible = true;
        bikeGroup.position.copy(craftPos);
        lastEventText = "🚴 碳纤维公路车已就位绿道！WASD 骑行，空格摇车破风冲刺，F 抬车头特技！";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }
      if (nextMode === "skiing") {
        skiGroup.visible = true;
        skiSlopeGroup.visible = true;
        skiSlopeGroup.position.set(origin.x, gy, origin.z);
        craftPos.set(origin.x, gy + 0.06, origin.z);
        spawnVfxBurst(origin.x, gy + 0.5, origin.z, 0xe0f2fe, 18, 6, 8, 0x38bdf8);
        lastEventText = "⛷️ 已踏上双板进入 3D 粉雪回转赛道！WASD 压弯滑降，空格飞台大跳台，F 极速速降！";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }
      if (nextMode === "helicopter") {
        craftAltOffset = 22;
        craftSpeedMps = 12;
        craftPos.set(origin.x, gy + craftAltOffset, origin.z);
        heliGroup.visible = true;
        heliGroup.position.copy(craftPos);
        spawnVfxBurst(craftPos.x, craftPos.y - 2, craftPos.z, 0xe2e8f0, 16, 6, 1.2, 0xe2e8f0);
        lastEventText = "🚁 观光直升机已悬停起飞！WASD 飞行，空格拉升，Shift 下降，F 俯冲特技！";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }
      if (nextMode === "flying_car") {
        craftAltOffset = 10;
        craftSpeedMps = 14;
        craftPos.set(origin.x, gy + craftAltOffset, origin.z);
        evtolGroup.visible = true;
        evtolGroup.position.copy(craftPos);
        spawnVfxBurst(craftPos.x, craftPos.y, craftPos.z, 0x22d3ee, 18, 7, 1.5, 0x22d3ee);
        lastEventText = "🛸 智能飞行汽车 eVTOL 四旋翼已展开升空！空格爬升，F 脉冲加速！";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }
      if (nextMode === "drone") {
        craftAltOffset = 10;
        craftPos.set(origin.x, gy + craftAltOffset, origin.z - 5);
        droneGroup.visible = true;
        droneGroup.position.copy(craftPos);
        droneCameraActive = true;
        spawnVfxBurst(craftPos.x, craftPos.y, craftPos.z, 0xa855f7, 12, 4, 0.5);
        lastEventText = "🎮 3D 航拍无人机已起飞！WASD 操控飞行，空格航拍打卡，F 环绕拉升！";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }
      if (nextMode === "skateboard") {
        skateGroup.visible = true;
        craftPos.set(origin.x, gy, origin.z);
        lastEventText = "🛹 已踏上 3D 枫木长板！空格豚跳尖翻，F 极速冲刺火花！";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }
      if (nextMode === "roller_skates") {
        rollerGroup.visible = true;
        craftPos.set(origin.x, gy, origin.z);
        lastEventText = "🛼 已换上霓虹轮滑鞋！空格 360° 旋转，F 霓虹加速！";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }
      if (nextMode === "surfing") {
        surfGroup.visible = true;
        surfWaveGroup.visible = true;
        surfWaveGroup.position.set(origin.x, gy, origin.z);
        craftPos.set(origin.x, gy + 0.15, origin.z);
        spawnVfxBurst(origin.x, gy + 0.4, origin.z, 0x7dd3fc, 16, 6, 8, 0x38bdf8);
        lastEventText = "🏄 已抵达大梅沙冲浪区！空格浪尖腾空，F 贴浪切水！";
        return { spawnX: origin.x, spawnZ: origin.z, toast: lastEventText };
      }

      // Courts & Outdoor Wilderness Venues
      courtGroup.visible = true;
      courtAnchor.x = origin.x;
      courtAnchor.y = gy;
      courtAnchor.z = origin.z;
      courtGroup.position.set(origin.x, gy, origin.z);

      if (nextMode === "basketball") {
        bballGroup.visible = true;
        lastEventText = "🏀 已步入 3D 街头篮球场！空格「跳投三分」，F 键「烈焰暴扣」！";
        return { spawnX: origin.x, spawnZ: origin.z + 3.2, toast: lastEventText };
      }
      if (nextMode === "football") {
        fballGroup.visible = true;
        lastEventText = "⚽ 已站上 3D 绿茵点球点！空格「弧线射门」，F 键「倒挂金钩」！";
        return { spawnX: origin.x, spawnZ: origin.z + 3.5, toast: lastEventText };
      }
      if (nextMode === "pingpong") {
        ppGroup.visible = true;
        lastEventText = "🏓 已就位 3D 国球蓝台！空格「暴冲扣杀」，F 键「弧圈旋球」！";
        return { spawnX: origin.x, spawnZ: origin.z + 2.3, toast: lastEventText };
      }
      if (nextMode === "badminton") {
        badmGroup.visible = true;
        lastEventText = "🏸 已步入 3D 羽毛球场！空格「跳起杀球」，F 键「网前小球」！";
        return { spawnX: origin.x, spawnZ: origin.z + 3.8, toast: lastEventText };
      }
      if (nextMode === "camping") {
        campGroup.visible = true;
        spawnVfxBurst(origin.x, gy + 1.0, origin.z - 1.5, 0xf97316, 16, 4.5, -2.5, 0xf59e0b);
        lastEventText = "🏕️ 3D 营地与篝火已生起！空格「添柴烤串」，F 键「放飞孔明灯」！";
        return { spawnX: origin.x, spawnZ: origin.z + 3.2, toast: lastEventText };
      }
      if (nextMode === "wild_fishing") {
        fishGroup.visible = true;
        lastEventText = "🎣 已抵达山野溪畔钓台！空格「抛竿/提竿」，F 键「打窝诱鱼」！";
        return { spawnX: origin.x, spawnZ: origin.z + 2.5, toast: lastEventText };
      }
      if (nextMode === "wild_hiking") {
        hikeGroup.visible = true;
        lastEventText = "🏔️ 已抵达户外登山步道起点！空格「冲刺登顶」，F 键「山顶打卡」！";
        return { spawnX: origin.x, spawnZ: origin.z + 3.0, toast: lastEventText };
      }
      if (nextMode === "expedition") {
        expGroup.visible = true;
        lastEventText = "🎒 湾区跨城远行已启程！空格「徒步推进」，F 键「信号弹休整」！";
        return { spawnX: origin.x, spawnZ: origin.z + 3.0, toast: lastEventText };
      }
      if (nextMode === "hunting") {
        huntGroup.visible = true;
        lastEventText = "🏹 已进入丛林狩猎靶场！空格「拉弓射箭」，F 键「鹰眼锁定」！";
        return { spawnX: origin.x, spawnZ: origin.z + 3.2, toast: lastEventText };
      }
      if (nextMode === "beach_concert") {
        concertGroup.visible = true;
        spawnVfxBurst(origin.x, gy + 2.5, origin.z - 4.0, 0xec4899, 20, 6, 3, 0xa855f7);
        lastEventText = "🎸 海滨篝火音乐节霓虹舞台已点亮！空格「弹唱金曲」，F 键「荧光棒合唱」！";
        return { spawnX: origin.x, spawnZ: origin.z + 3.2, toast: lastEventText };
      }
      scubaGroup.visible = true;
      spawnVfxBurst(origin.x, gy + 1.2, origin.z - 2.0, 0x38bdf8, 20, 4.5, -2.5, 0x06b6d4);
      lastEventText = "🤿 已潜入大鹏珊瑚礁海底秘境！空格「深潜探礁」，F 键「水下拍海龟」！";
      return { spawnX: origin.x, spawnZ: origin.z + 3.2, toast: lastEventText };
    },

    stop() {
      if (mode === "none") return null;
      const prev = mode;
      mode = "none";
      droneCameraActive = false;
      hideAllVisuals();
      const label = AVIATION_SPORT_CATALOG.find((c) => c.id === prev)?.name ?? "活动";
      return {
        returnX: returnAnchor.x,
        returnZ: returnAnchor.z,
        toast: `✅ 已结束「${label}」${score > 0 ? `（本次得分 ${score}）` : ""}，回到街头！`,
      };
    },

    toggleDroneCamera() {
      droneCameraActive = !droneCameraActive;
      return {
        active: droneCameraActive,
        toast: droneCameraActive ? "📷 已切换至无人机高空航拍镜头！" : "👁️ 已切回地面人物操控视角！",
      };
    },

    getMountSeatSocket() {
      if (mode === "airplane") return airplaneSeatSocket;
      if (mode === "helicopter") return heliSeatSocket;
      if (mode === "flying_car") return evtolSeatSocket;
      if (mode === "hot_air_balloon") return balloonSeatSocket;
      if (mode === "paraglider") return paraSeatSocket;
      if (mode === "kayak") return kayakSeatSocket;
      if (mode === "coastal_cycling") return bikeSeatSocket;
      return null;
    },

    triggerDescend() {
      if (mode === "airplane" || mode === "helicopter" || mode === "flying_car" || mode === "drone" || mode === "hot_air_balloon" || mode === "paraglider") {
        craftAltOffset = Math.max(mode === "airplane" ? 18 : 3, craftAltOffset - 12);
        spawnVfxBurst(craftPos.x, craftPos.y - 1.5, craftPos.z, 0x94a3b8, 10, 4, 2);
        return { toast: `⬇️ 已平稳下降至海拔 ${Math.round(craftAltOffset)}m！` };
      }
      return { toast: "" };
    },

    triggerAction() {
      if (mode === "airplane" || mode === "helicopter" || mode === "flying_car" || mode === "hot_air_balloon" || mode === "paraglider") {
        craftAltOffset = Math.min(180, craftAltOffset + 14);
        score += 10;
        const fxCol = mode === "hot_air_balloon" ? 0xf97316 : mode === "paraglider" ? 0x22d3ee : 0x38bdf8;
        spawnVfxBurst(craftPos.x, craftPos.y - 1, craftPos.z, fxCol, 14, 6, 1.5, fxCol);
        return { toast: `🚀 拉升至海拔 ${Math.round(craftAltOffset)}m，平稳俯瞰湾区壮丽全景！`, rewardMood: 4 };
      }
      if (mode === "kayak") {
        boostTimer = 1.6;
        combo += 1;
        score += 25;
        spawnVfxBurst(craftPos.x, craftPos.y + 0.3, craftPos.z, 0x7dd3fc, 16, 6, 8, 0x06b6d4);
        return { toast: `🛶 双桨破浪加速冲刺！水花飞溅 +25 分 (Combo x${combo})`, scored: true, rewardMood: 8 };
      }
      if (mode === "coastal_cycling") {
        boostTimer = 1.8;
        combo += 1;
        score += 30;
        spawnVfxBurst(craftPos.x, craftPos.y + 0.3, craftPos.z, 0x22c55e, 14, 6, 7, 0x16a34a);
        return { toast: `🚴 摇车破风高速冲刺！绿道疾驰 +30 分 (Combo x${combo})`, scored: true, rewardMood: 8 };
      }
      if (mode === "beach_concert") {
        combo += 1;
        score += 35;
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 2.8, courtAnchor.z - 4.5, 0xec4899, 24, 6.5, 2.5, 0xa855f7);
        return { toast: `🎸 吉他弹唱粤语金曲《海阔天空》！霓虹音浪炸裂 +¥30！`, scored: true, rewardYuan: 30, rewardMood: 15 };
      }
      if (mode === "scuba_diving") {
        combo += 1;
        score += 40;
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 1.5, courtAnchor.z - 2.5, 0x7dd3fc, 22, 4.5, -3.2, 0x0284c7);
        return { toast: `🤿 深潜探索大鹏五彩珊瑚礁！气泡流升腾，发现珍稀海星 +¥45！`, scored: true, rewardYuan: 45, rewardMood: 14 };
      }
      if (mode === "drone") {
        score += 25;
        combo += 1;
        spawnVfxBurst(craftPos.x, craftPos.y, craftPos.z, 0xfef08a, 16, 5, 0.5, 0xa855f7);
        return {
          toast: `📸 航拍大片已保存！当前海拔 ${Math.round(craftAltOffset)}m（累计航拍 ${combo} 张，+¥30）`,
          scored: true,
          rewardYuan: 30,
          rewardMood: 8,
        };
      }
      if (mode === "skateboard") {
        trickTimer = 0.72;
        trickType = "ollie";
        combo += 1;
        score += 30 * Math.min(combo, 5);
        spawnVfxBurst(skateGroup.position.x, skateGroup.position.y + 0.2, skateGroup.position.z, 0xfacc15, 16, 5.5, 9, 0xf97316);
        return { toast: `🛹 Ollie 豚跳 360° 尖翻火花四溅！+${30 * Math.min(combo, 5)} 分 (Combo x${combo})`, scored: true, rewardMood: 6 };
      }
      if (mode === "roller_skates") {
        trickTimer = 0.75;
        trickType = "spin";
        combo += 1;
        score += 25 * Math.min(combo, 5);
        spawnVfxBurst(rollerGroup.position.x, rollerGroup.position.y + 0.2, rollerGroup.position.z, 0xf472b6, 16, 5.5, 6, 0xec4899);
        return { toast: `🛼 霓虹轮滑 360° 花式旋转！+${25 * Math.min(combo, 5)} 分 (Combo x${combo})`, scored: true, rewardMood: 6 };
      }
      if (mode === "surfing") {
        trickTimer = 0.85;
        trickType = "surf_air";
        combo += 1;
        score += 40 * Math.min(combo, 5);
        spawnVfxBurst(surfGroup.position.x, surfGroup.position.y + 0.4, surfGroup.position.z, 0x7dd3fc, 22, 7.5, 10, 0x38bdf8);
        return { toast: `🌊 浪尖腾空飞跃成功！爆裂水花 +${40 * Math.min(combo, 5)} 分 (Combo x${combo})`, scored: true, rewardMood: 8 };
      }
      if (mode === "skiing") {
        trickTimer = 0.82;
        trickType = "surf_air";
        combo += 1;
        score += 45 * Math.min(combo, 5);
        spawnVfxBurst(skiGroup.position.x, skiGroup.position.y + 0.4, skiGroup.position.z, 0xe0f2fe, 24, 7.5, 9, 0x38bdf8);
        return { toast: `⛷️ 飞台大跳台 360° 抓板落地！雪浪翻涌 +${45 * Math.min(combo, 5)} 分 (Combo x${combo})`, scored: true, rewardMood: 10 };
      }

      // Outdoor Wilderness Primary Actions
      if (mode === "camping") {
        combo += 1;
        score += 20;
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 1.2, courtAnchor.z - 1.5, 0xf97316, 20, 5.0, -3.2, 0xfacc15);
        return {
          toast: `🔥 添柴烤串滋滋冒油！篝火火星冲天，心情与体力恢复（第 ${combo} 轮，+¥20）`,
          scored: true,
          rewardMood: 14,
          rewardYuan: 20,
          restoreEnergy: true,
        };
      }
      if (mode === "wild_fishing") {
        ballFlightT = 0;
        ballStart.set(0, 0.2, -3.6);
        ballEnd.set(0, 0.8, 1.5);
        const rare = baitBonus || Math.random() < 0.35;
        baitBonus = false;
        const yuan = rare ? 180 : 85;
        combo += 1;
        score += rare ? 50 : 25;
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 0.4, courtAnchor.z - 3.6, 0x7dd3fc, 20, 6.5, 9, 0x38bdf8);
        return {
          toast: rare
            ? `🐟 哇！野生大金鲳跃出水面！钓获珍稀鱼王 +¥${yuan}（累计 ${combo} 尾）`
            : `🎣 提竿成功！钓起鲜活山溪鲈鱼 +¥${yuan}（累计 ${combo} 尾）`,
          scored: true,
          rewardYuan: yuan,
          rewardMood: 12,
        };
      }
      if (mode === "wild_hiking") {
        hikeStepPct = Math.min(100, hikeStepPct + 35);
        combo += 1;
        score += 30;
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 2.2, courtAnchor.z - 4.0, 0x22c55e, 14, 5, 4, 0xfde047);
        return {
          toast: hikeStepPct >= 100
            ? `🏔️ 成功冲顶 100%！站上云海观景亭俯瞰万山，奖励 +¥60！`
            : `🥾 沿山野石阶大步冲刺！当前登顶进度 ${hikeStepPct}%`,
          scored: true,
          rewardYuan: hikeStepPct >= 100 ? 60 : 15,
          rewardMood: 10,
        };
      }
      if (mode === "expedition") {
        trekKm += 5;
        combo += 1;
        score += 35;
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 1.5, courtAnchor.z - 3.0, 0xa855f7, 16, 6, 3, 0x7c3aed);
        return {
          toast: `🧭 湾区跨城远行推进至 ${trekKm} km！点亮沿途补给里程碑 +¥40！`,
          scored: true,
          rewardYuan: 40,
          rewardMood: 10,
        };
      }
      if (mode === "hunting") {
        ballFlightT = 0;
        const target = preyTargets[combo % preyTargets.length]!;
        ballStart.set(0, 1.4, 2.8);
        ballEnd.set(target.position.x, target.position.y, target.position.z);
        const hit = eagleEyeTimer > 0 || Math.random() < 0.82;
        if (hit) {
          combo += 1;
          score += 50;
          spawnVfxBurst(courtAnchor.x + target.position.x, courtAnchor.y + 1.2, courtAnchor.z + target.position.z, 0xfacc15, 22, 7.5, 6, 0xef4444);
          return {
            toast: `🏹 正中红心！精准命中丛林猎物目标（连中 x${combo}，赏金 +¥90）`,
            scored: true,
            rewardYuan: 90,
            rewardMood: 12,
          };
        }
        combo = 0;
        return { toast: "🏹 箭矢擦肩而过！按 F 开启鹰眼锁定再射一箭！" };
      }

      // Ball Sports Primary Shots
      ballFlightT = 0;
      ballPowerShot = false;
      ballWillScore = Math.random() < 0.8;
      if (mode === "basketball") {
        ballStart.set(0, 2.0, 2.2);
        ballEnd.set(ballWillScore ? 0 : (Math.random() < 0.5 ? -0.55 : 0.55), 3.05, -6.1);
        if (ballWillScore) {
          combo += 1;
          score += 3;
          spawnVfxBurst(courtAnchor.x, courtAnchor.y + 3.1, courtAnchor.z - 6.1, 0xfacc15, 20, 6.5, 7, 0xf97316);
          return { toast: `🏀 刷网空心三分命中！金色礼花绽放 +3 分（连进 ${combo} 球，+¥15）`, scored: true, rewardYuan: 15, rewardMood: 8 };
        }
        combo = 0;
        aiScore += 2;
        return { toast: `🏀 对手紧逼防守弹筐打铁！对手反击得分（当前比分 ${score}:${aiScore}）` };
      }
      if (mode === "football") {
        const cornerX = Math.random() < 0.5 ? -2.7 : 2.7;
        ballStart.set(0, 0.25, 2.5);
        ballEnd.set(ballWillScore ? cornerX : 0, ballWillScore ? 1.85 : 1.1, -8.4);
        if (ballWillScore) {
          combo += 1;
          score += 1;
          spawnVfxBurst(courtAnchor.x + cornerX, courtAnchor.y + 1.8, courtAnchor.z - 8.4, 0x22c55e, 24, 7.5, 6, 0xfacc15);
          return { toast: `⚽ 香蕉弧线世界波直挂死角！GOAL！（比分 ${score}:${aiScore}，+¥20）`, scored: true, rewardYuan: 20, rewardMood: 10 };
        }
        combo = 0;
        aiScore += 1;
        return { toast: `🧤 被门将飞身扑出！对手反击破门（当前比分 ${score}:${aiScore}）` };
      }
      if (mode === "pingpong") {
        ballStart.set(0, 1.05, 1.35);
        ballEnd.set((Math.random() - 0.5) * 1.1, 0.92, -1.25);
        combo += 1;
        score += 1;
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 1.1, courtAnchor.z - 1.2, 0xfde047, 14, 5, 6, 0x3b82f6);
        return { toast: `🏓 正手直线爆冲制胜分！比分 ${score}（连胜 ${combo} 球，+¥10）`, scored: true, rewardYuan: 10, rewardMood: 6 };
      }
      if (mode === "badminton") {
        ballStart.set(0, 2.4, 2.8);
        ballEnd.set((Math.random() - 0.5) * 3.8, 0.25, -4.6);
        combo += 1;
        score += 1;
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 0.5, courtAnchor.z - 4.5, 0x34d399, 16, 6, 7, 0x10b981);
        return { toast: `🏸 起跳重杀直线钉地板！得分 ${score}（连杀 ${combo} 球，+¥12）`, scored: true, rewardYuan: 12, rewardMood: 7 };
      }
      return { toast: "" };
    },

    triggerSecondaryAction() {
      boostTimer = 2.2;
      if (mode === "airplane" || mode === "helicopter" || mode === "flying_car" || mode === "hot_air_balloon" || mode === "paraglider") {
        craftSpeedMps = Math.max(craftSpeedMps + 14, mode === "hot_air_balloon" ? 8 : 36);
        score += 25;
        const col = mode === "paraglider" ? 0x22d3ee : 0xf97316;
        spawnVfxBurst(craftPos.x, craftPos.y, craftPos.z, col, 24, 9, 1.2, 0x38bdf8);
        return {
          toast: mode === "hot_air_balloon"
            ? `📸 热气球云端全景大片已保存！+¥35 & 心情大涨！`
            : mode === "paraglider"
              ? `🌀 海岸滑翔伞 360° 螺旋特技！气流呼啸 +25 分！`
              : `🔥 加力涡轮全开！蓝焰尾迹划破云端（+25 分）`,
          scored: true,
          rewardYuan: mode === "hot_air_balloon" ? 35 : 0,
          rewardMood: 10,
        };
      }
      if (mode === "kayak" || mode === "coastal_cycling") {
        trickTimer = 0.75;
        combo += 1;
        score += 35;
        const col = mode === "kayak" ? 0x38bdf8 : 0xfacc15;
        spawnVfxBurst(craftPos.x, craftPos.y + 0.4, craftPos.z, col, 20, 7, 7, col);
        return {
          toast: mode === "kayak" ? `🌊 皮划艇 360° 激流回旋！浪花四溅 +35 分！` : `⚡ 公路车帅气抬车头 Wheelie 特技！+35 分！`,
          scored: true,
          rewardMood: 10,
        };
      }
      if (mode === "beach_concert") {
        score += 50;
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 3.5, courtAnchor.z - 4.0, 0xfacc15, 28, 7.5, 1.8, 0xec4899);
        return { toast: `🎆 全场观众举起荧光棒万人大合唱！气氛直冲云霄 +¥50！`, scored: true, rewardYuan: 50, rewardMood: 20 };
      }
      if (mode === "scuba_diving") {
        score += 55;
        spawnVfxBurst(courtAnchor.x + seaTurtle.position.x, courtAnchor.y + seaTurtle.position.y, courtAnchor.z + seaTurtle.position.z, 0xfef08a, 24, 5, -2.5, 0x38bdf8);
        return { toast: `📸 成功抓拍 3D 巨型海龟水下大片！获海洋摄影奖 +¥80！`, scored: true, rewardYuan: 80, rewardMood: 18 };
      }
      if (mode === "drone") {
        craftAltOffset = Math.min(110, craftAltOffset + 12);
        score += 20;
        spawnVfxBurst(craftPos.x, craftPos.y, craftPos.z, 0xc084fc, 16, 5, 0.5, 0xa855f7);
        return { toast: `✨ 无人机智能环绕拉升至 ${Math.round(craftAltOffset)}m，电影感大片运镜！`, scored: true, rewardMood: 6 };
      }
      if (mode === "skateboard" || mode === "roller_skates" || mode === "surfing" || mode === "skiing") {
        score += 35;
        combo += 1;
        const p =
          mode === "skateboard"
            ? skateGroup.position
            : mode === "roller_skates"
              ? rollerGroup.position
              : mode === "skiing"
                ? skiGroup.position
                : surfGroup.position;
        const col = mode === "skiing" ? 0xe0f2fe : mode === "surfing" ? 0x38bdf8 : mode === "roller_skates" ? 0xf472b6 : 0xf97316;
        spawnVfxBurst(p.x, p.y + 0.3, p.z, col, 24, 7.5, 7, col);
        return { toast: mode === "skiing" ? `❄️ 粉雪极速速降切雪飘逸！+35 分 (Combo x${combo})` : `🔥 极速氮气冲刺特效爆发！+35 分 (Combo x${combo})`, scored: true, rewardMood: 8 };
      }
      if (mode === "basketball" || mode === "football" || mode === "pingpong" || mode === "badminton") {
        ballFlightT = 0;
        ballPowerShot = true;
        ballWillScore = true;
        combo += 2;
        score += mode === "basketball" ? 2 : 2;
        if (mode === "basketball") {
          ballStart.set(0, 2.8, 0.2);
          ballEnd.set(0, 3.05, -6.1);
          spawnVfxBurst(courtAnchor.x, courtAnchor.y + 3.1, courtAnchor.z - 6.1, 0xf97316, 28, 8.5, 6, 0xef4444);
          return { toast: `🔥 腾空烈焰战斧暴扣！震碎全场 +2 分 +¥25！`, scored: true, rewardYuan: 25, rewardMood: 14 };
        }
        if (mode === "football") {
          ballStart.set(0, 1.8, 1.2);
          ballEnd.set(2.8, 2.2, -8.4);
          spawnVfxBurst(courtAnchor.x + 2.8, courtAnchor.y + 2.2, courtAnchor.z - 8.4, 0xfacc15, 28, 9, 6, 0x22c55e);
          return { toast: `⚡ 惊天倒挂金钩破门！全场沸腾 +2 分 +¥35！`, scored: true, rewardYuan: 35, rewardMood: 16 };
        }
        if (mode === "pingpong") {
          ballStart.set(0, 1.1, 1.35);
          ballEnd.set(-0.6, 0.9, -1.25);
          spawnVfxBurst(courtAnchor.x - 0.6, courtAnchor.y + 1.1, courtAnchor.z - 1.2, 0x38bdf8, 18, 6, 5, 0x2563eb);
          return { toast: `🌀 超级弧圈侧旋球直接得分！+2 分 +¥18！`, scored: true, rewardYuan: 18, rewardMood: 10 };
        }
        ballStart.set(0, 1.8, 1.8);
        ballEnd.set(0.4, 0.2, -1.6);
        spawnVfxBurst(courtAnchor.x + 0.4, courtAnchor.y + 0.5, courtAnchor.z - 1.6, 0x34d399, 18, 5, 6, 0x10b981);
        return { toast: `🎯 极限网前滚网小球绝杀！+2 分 +¥18！`, scored: true, rewardYuan: 18, rewardMood: 10 };
      }
      if (mode === "camping") {
        score += 40;
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 2.5, courtAnchor.z - 1.5, 0xfde047, 24, 4.5, -3.5, 0xf59e0b);
        return { toast: `🏮 放飞金色祈愿孔明灯！漫天星火升空，心情大幅提升！`, scored: true, rewardMood: 18 };
      }
      if (mode === "wild_fishing") {
        baitBonus = true;
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 0.3, courtAnchor.z - 3.6, 0xfacc15, 16, 4.5, 7, 0x06b6d4);
        return { toast: `🍤 秘制窝料打窝成功！水下鱼群聚集，下一竿必中珍稀大鱼！`, rewardMood: 6 };
      }
      if (mode === "wild_hiking") {
        score += 45;
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 4.5, courtAnchor.z - 9.5, 0xfde047, 26, 7, 1.5, 0xf59e0b);
        return { toast: `🌅 山顶观景亭日出佛光打卡成功！+¥50 & 心情大涨！`, scored: true, rewardYuan: 50, rewardMood: 16 };
      }
      if (mode === "expedition") {
        score += 30;
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 3.0, courtAnchor.z - 3.0, 0xf43f5e, 24, 8, 2.5, 0xa855f7);
        return { toast: `🎆 燃放远行信号弹并扎营休整！体力与心情瞬间回满！`, scored: true, rewardMood: 16, restoreEnergy: true };
      }
      if (mode === "hunting") {
        eagleEyeTimer = 8.0;
        spawnVfxBurst(courtAnchor.x, courtAnchor.y + 1.5, courtAnchor.z - 7.5, 0xfacc15, 16, 5, 2, 0xfacc15);
        return { toast: `🔍 鹰眼追踪已开启（8 秒内必中红心）！猎物轮廓已金色高亮！`, rewardMood: 6 };
      }
      return { toast: "" };
    },

    update(dt, playerPos, actorGroup, input) {
      elapsed += dt;
      if (boostTimer > 0) boostTimer = Math.max(0, boostTimer - dt);
      if (eagleEyeTimer > 0) eagleEyeTimer = Math.max(0, eagleEyeTimer - dt);

      // Update pooled 3D VFX particles & expanding shockwave/splash ring
      for (let i = 0; i < vfxPool.length; i++) {
        const p = vfxPool[i]!;
        if (p.life <= 0) continue;
        p.life -= dt;
        if (p.life <= 0) {
          p.mesh.visible = false;
          continue;
        }
        p.vel.y -= p.gravity * dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        p.mesh.rotation.x += dt * 6;
        p.mesh.rotation.y += dt * 8;
        const frac = p.life / p.maxLife;
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = frac * 0.95;
        p.mesh.scale.setScalar(Math.max(0.1, frac * 1.1));
      }
      if (vfxRingT >= 0) {
        vfxRingT += dt * 1.9;
        if (vfxRingT >= 1) {
          vfxRingT = -1;
          vfxRing.visible = false;
        } else {
          vfxRing.scale.setScalar(1 + vfxRingT * 4.2);
          (vfxRing.material as THREE.MeshBasicMaterial).opacity = (1 - vfxRingT) * 0.8;
        }
      }

      if (mode === "none") return {};

      // 1. Socket-Mounted Vehicle & Flight Modes (100% Ferris-Wheel-grade rigid mount, ZERO jitter!)
      if (
        mode === "airplane" ||
        mode === "helicopter" ||
        mode === "flying_car" ||
        mode === "hot_air_balloon" ||
        mode === "paraglider" ||
        mode === "kayak" ||
        mode === "coastal_cycling"
      ) {
        const isPlane = mode === "airplane";
        const isBalloon = mode === "hot_air_balloon";
        const isPara = mode === "paraglider";
        const isSurface = mode === "kayak" || mode === "coastal_cycling";
        const turnRate = isPlane ? 0.95 : isBalloon ? 0.6 : 1.9;
        if (Math.abs(input.moveX) > 0.05) {
          craftYaw -= input.moveX * turnRate * dt;
        }
        const boostBonus = boostTimer > 0 ? (isSurface ? 8 : 14) : 0;
        const targetSpeed = isPlane
          ? 28 + boostBonus + (input.moveZ < -0.1 ? 14 : input.moveZ > 0.1 ? -8 : 0)
          : isBalloon
            ? (-input.moveZ) * 8 + 2.5
            : isPara
              ? 14 + boostBonus * 0.5 + (-input.moveZ) * 6
              : mode === "kayak"
                ? (-input.moveZ) * 10 + boostBonus
                : mode === "coastal_cycling"
                  ? (-input.moveZ) * 16 + boostBonus
                  : mode === "flying_car"
                    ? (-input.moveZ) * 24 + boostBonus * 0.6
                    : (-input.moveZ) * 20 + boostBonus * 0.5;
        craftSpeedMps += (targetSpeed - craftSpeedMps) * Math.min(1, dt * 3.5);
        if (!isSurface) {
          if (input.ascend) craftAltOffset = Math.min(190, craftAltOffset + (isPlane ? 18 : 14) * dt);
          if (input.descend) craftAltOffset = Math.max(isPlane ? 22 : 3, craftAltOffset - (isPlane ? 16 : 12) * dt);
        }

        craftPos.x += Math.sin(craftYaw) * craftSpeedMps * dt;
        craftPos.z += Math.cos(craftYaw) * craftSpeedMps * dt;
        const groundBelow = groundHeightAt(craftPos.x, craftPos.z);
        craftPos.y = isSurface
          ? groundBelow + (mode === "kayak" ? 0.08 + Math.sin(elapsed * 3.2) * 0.05 : 0.02)
          : groundBelow + craftAltOffset + Math.sin(elapsed * 1.8) * 0.14;

        const bankRoll = -input.moveX * (isPlane || isPara ? 0.34 : isSurface ? 0.14 : 0.2);
        const wheeliePitch = trickTimer > 0 && mode === "coastal_cycling" ? -0.45 : 0;
        if (trickTimer > 0) trickTimer = Math.max(0, trickTimer - dt);
        const pitchTilt = wheeliePitch || (isPlane ? (input.ascend ? -0.15 : input.descend ? 0.12 : 0) : isSurface ? 0 : (-input.moveZ) * 0.14);

        if (mode === "airplane") {
          airplaneGroup.position.copy(craftPos);
          airplaneGroup.rotation.set(pitchTilt, craftYaw, bankRoll);
          const fScale = boostTimer > 0 ? 1.7 + Math.sin(elapsed * 28) * 0.25 : 0.95 + Math.sin(elapsed * 16) * 0.12;
          for (let i = 0; i < afterburners.length; i++) {
            afterburners[i]!.scale.set(1, fScale, 1);
            (afterburners[i]!.material as THREE.MeshBasicMaterial).color.setHex(boostTimer > 0 ? 0xf97316 : 0x38bdf8);
          }
        } else if (mode === "helicopter") {
          heliGroup.position.copy(craftPos);
          heliGroup.rotation.set(pitchTilt, craftYaw, bankRoll);
          mainRotor.rotation.y += dt * (boostTimer > 0 ? 40 : 28);
          tailRotor.rotation.x += dt * 36;
        } else if (mode === "flying_car") {
          evtolGroup.position.copy(craftPos);
          evtolGroup.rotation.set(pitchTilt, craftYaw, bankRoll);
          for (let i = 0; i < evRotors.length; i++) evRotors[i]!.rotation.y += dt * (boostTimer > 0 ? 48 : 34);
        } else if (mode === "hot_air_balloon") {
          balloonGroup.position.copy(craftPos);
          balloonGroup.rotation.set(0, craftYaw, Math.sin(elapsed * 0.9) * 0.04);
          burnerFlame.scale.set(1, input.ascend || boostTimer > 0 ? 1.65 : 0.75 + Math.sin(elapsed * 12) * 0.2, 1);
        } else if (mode === "paraglider") {
          paragliderGroup.position.copy(craftPos);
          paragliderGroup.rotation.set(pitchTilt, craftYaw + (boostTimer > 0 ? elapsed * 3.5 : 0), bankRoll);
        } else if (mode === "kayak") {
          kayakGroup.position.copy(craftPos);
          kayakGroup.rotation.set(0, craftYaw + (trickTimer > 0 ? (1 - trickTimer / 0.75) * Math.PI * 2 : 0), bankRoll);
          kayakPaddle.rotation.y = Math.sin(elapsed * (boostTimer > 0 ? 10 : 5)) * 0.65;
          surfWaveGroup.position.set(craftPos.x, groundBelow, craftPos.z);
        } else {
          bikeGroup.position.copy(craftPos);
          bikeGroup.rotation.set(pitchTilt, craftYaw, bankRoll);
          bikeWheelF.rotation.x += craftSpeedMps * dt * 2.8;
          bikeWheelR.rotation.x += craftSpeedMps * dt * 2.8;
        }

        return {
          overridePlayerPos: {
            x: craftPos.x,
            y: craftPos.y,
            z: craftPos.z,
            yaw: craftYaw,
          },
        };
      }

      // 2. Drone Mode
      if (mode === "drone") {
        const fwd = -input.moveZ;
        const strafe = input.moveX;
        const sinY = Math.sin(input.camYaw);
        const cosY = Math.cos(input.camYaw);
        const dSpeed = boostTimer > 0 ? 28 : 18;
        craftPos.x += (-sinY * fwd + cosY * strafe) * dSpeed * dt;
        craftPos.z += (-cosY * fwd - sinY * strafe) * dSpeed * dt;
        if (input.ascend) craftAltOffset = Math.min(120, craftAltOffset + 14 * dt);
        if (input.descend) craftAltOffset = Math.max(2.5, craftAltOffset - 12 * dt);
        craftPos.y = groundHeightAt(craftPos.x, craftPos.z) + craftAltOffset + Math.sin(elapsed * 4.0) * 0.12;
        droneGroup.position.copy(craftPos);
        droneGroup.rotation.set(fwd * 0.18, input.camYaw, -strafe * 0.18);
        for (let i = 0; i < droneProps.length; i++) droneProps[i]!.rotation.y += dt * 45;

        if (droneCameraActive) {
          return {
            droneCamPos: {
              x: craftPos.x,
              y: craftPos.y,
              z: craftPos.z,
              lookX: craftPos.x - Math.sin(input.camYaw) * 28,
              lookY: Math.max(0, craftPos.y - 10),
              lookZ: craftPos.z - Math.cos(input.camYaw) * 28,
            },
          };
        }
        return {};
      }

      // 3. Action Modes (Skateboard, Roller Skates, Surfing, Skiing)
      if (mode === "skateboard" || mode === "roller_skates" || mode === "surfing" || mode === "skiing") {
        let liftY = 0;
        let spinRot = 0;
        if (trickTimer > 0) {
          trickTimer = Math.max(0, trickTimer - dt);
          const p = 1 - trickTimer / (trickType === "surf_air" ? 0.85 : 0.72);
          liftY = Math.sin(p * Math.PI) * (trickType === "surf_air" ? 2.1 : 1.35);
          spinRot = p * Math.PI * 2;
        }
        const px = playerPos.x;
        const pz = playerPos.z;
        const groundY = groundHeightAt(px, pz);
        const py = groundY + liftY;
        const yaw = actorGroup ? actorGroup.rotation.y : 0;
        if (actorGroup && liftY > 0.01) {
          actorGroup.position.y = py + 0.14;
        }

        if (mode === "skateboard") {
          skateGroup.position.set(px, py, pz);
          skateGroup.rotation.set(trickTimer > 0 ? Math.sin(spinRot) * 0.35 : 0, yaw + spinRot, 0);
        } else if (mode === "roller_skates") {
          rollerGroup.position.set(px, py, pz);
          rollerGroup.rotation.set(0, yaw + spinRot, 0);
        } else if (mode === "skiing") {
          skiGroup.position.set(px, py + 0.04, pz);
          skiGroup.rotation.set(0, yaw + spinRot, -input.moveX * 0.22);
        } else {
          surfGroup.position.set(px, py + 0.06 + Math.sin(elapsed * 3.0) * 0.06, pz);
          surfGroup.rotation.set(Math.sin(elapsed * 2.4) * 0.08, yaw + spinRot, -input.moveX * 0.28);
          curlingWave.position.z = -6.5 + Math.sin(elapsed * 1.6) * 1.2;
        }
        return {};
      }

      // 4. Outdoor Wilderness Venue Animations
      if (mode === "camping") {
        flameOuter.scale.set(1 + Math.sin(elapsed * 14) * 0.12, 0.9 + Math.abs(Math.sin(elapsed * 11)) * 0.35, 1 + Math.cos(elapsed * 13) * 0.12);
        flameInner.scale.set(1, 0.85 + Math.abs(Math.cos(elapsed * 15)) * 0.3, 1);
      } else if (mode === "wild_fishing") {
        bobber.position.y = 0.16 + Math.sin(elapsed * 4.5) * 0.06;
      } else if (mode === "wild_hiking") {
        sunHalo.rotation.z = elapsed * 0.8;
      } else if (mode === "hunting") {
        for (let i = 0; i < preyTargets.length; i++) {
          const pg = preyTargets[i]!;
          pg.position.x = Math.sin(elapsed * (1.1 + i * 0.45) + i * 2.1) * 5.2;
          const ring = pg.getObjectByName("eagle-ring");
          if (ring) ring.visible = eagleEyeTimer > 0;
        }
      } else if (mode === "beach_concert") {
        for (let i = 0; i < eqBars.length; i++) {
          const h = 0.7 + Math.abs(Math.sin(elapsed * (4.2 + i * 1.1) + i)) * 2.4;
          eqBars[i]!.scale.set(1, h, 1);
          eqBars[i]!.position.y = h;
        }
      } else if (mode === "scuba_diving") {
        const ang = elapsed * 0.55;
        seaTurtle.position.set(Math.cos(ang) * 4.5, 2.2 + Math.sin(elapsed * 1.6) * 0.45, -2.0 + Math.sin(ang) * 4.5);
        seaTurtle.rotation.y = -ang;
      }

      // 5. Ball Sports & Projectiles (Basketball, Football, Ping-Pong, Badminton, Wild Fish, Arrow)
      if (mode === "basketball") {
        bDefender.position.x = Math.sin(elapsed * 2.1) * 2.6;
        bDefender.position.y = 1.0 + Math.abs(Math.sin(elapsed * 4.2)) * 0.25;
      }
      if (mode === "football") {
        keeper.position.x = Math.sin(elapsed * 2.4) * 2.3;
        fDefender.position.x = -Math.cos(elapsed * 1.8) * 3.2;
      }
      if (mode === "pingpong") {
        ppOpponent.position.x = Math.sin(elapsed * 3.2) * 0.65;
      }

      if (ballFlightT >= 0) {
        ballFlightT += dt * (mode === "pingpong" || mode === "hunting" ? 1.85 : 1.15);
        if (ballFlightT >= 1) {
          ballFlightT = -1;
          wildFish.visible = false;
          arrowMesh.visible = false;
        } else {
          const t = ballFlightT;
          const bx = ballStart.x + (ballEnd.x - ballStart.x) * t;
          const bz = ballStart.z + (ballEnd.z - ballStart.z) * t;
          const peakH = mode === "basketball" ? (ballPowerShot ? 1.4 : 3.2) : mode === "badminton" ? 3.6 : mode === "wild_fishing" ? 2.8 : mode === "hunting" ? 1.2 : mode === "football" ? 1.6 : 0.75;
          const by = ballStart.y + (ballEnd.y - ballStart.y) * t + Math.sin(t * Math.PI) * peakH;
          if (mode === "basketball") {
            bBall.position.set(bx, by, bz);
            bBall.rotation.x += dt * 12;
          } else if (mode === "football") {
            const curveX = Math.sin(t * Math.PI) * 1.1;
            fBall.position.set(bx + curveX, by, bz);
            fBall.rotation.z += dt * 14;
          } else if (mode === "pingpong") {
            ppBall.position.set(bx, by, bz);
          } else if (mode === "badminton") {
            shuttle.position.set(bx, by, bz);
            shuttle.rotation.x = Math.PI * 0.35 + t * 1.4;
          } else if (mode === "wild_fishing") {
            wildFish.visible = true;
            wildFish.position.set(bx, by, bz);
            wildFish.rotation.z = t * Math.PI * 2;
          } else if (mode === "hunting") {
            arrowMesh.visible = true;
            arrowMesh.position.set(bx, by, bz);
          }
        }
      } else {
        if (mode === "basketball") {
          bBall.position.set(0.6, 0.25 + Math.abs(Math.sin(elapsed * 4.5)) * 0.85, 2.2);
        } else if (mode === "pingpong") {
          const r = Math.sin(elapsed * 4.2);
          ppBall.position.set(Math.sin(elapsed * 2.1) * 0.45, 0.92 + Math.abs(Math.cos(elapsed * 4.2)) * 0.42, r * 1.15);
        } else if (mode === "badminton") {
          const r = Math.sin(elapsed * 2.2);
          shuttle.position.set(Math.sin(elapsed * 1.3) * 1.2, 1.6 + Math.abs(Math.cos(elapsed * 2.2)) * 2.2, r * 3.8);
        }
      }

      return {};
    },

    snapshot() {
      return {
        mode,
        altitudeM: Math.max(0, Math.round(craftAltOffset)),
        speedKmh: Math.round(Math.abs(craftSpeedMps) * 3.6),
        score,
        aiScore,
        combo,
        droneCameraActive,
        lastEventText,
      };
    },

    dispose() {
      root.removeFromParent();
    },
  };
}
