// Bay Area Life 2.0 — Complete 25-Career 3D Interactive Gameplay, Street Vendor Stalls,
// Chengguan Patrol Evasion (躲城管), Outdoor/Indoor Livestreaming & 4-Tier Empire Progression
// (流动小摊 → 临街固定档口 → 招募帮手员工 → 湾区连锁分店).
//
// Zero toast-only careers! Every single one of the 21 GBA life paths + 4 street vendor stalls
// spawns a real in-world 3D workstation/stall/rig with interactive timing/rhythm/spatial gameplay.

import * as THREE from "three";

export type StreetStallId = "stall_fruit" | "stall_bbq" | "stall_fried_noodle" | "stall_grocery";

export type GrassrootsCareerId =
  | "scavenger_recycle"
  | "street_cleaner"
  | "village_landlord"
  | "secondhand_furniture"
  | "night_designated_driver"
  | "locksmith_plumber"
  | "ebike_mechanic"
  | "lemon_tea_barista"
  | "moving_huolala"
  | "barber_tony"
  | "pet_walker"
  | "security_captain";

export type DeepCareerId =
  | StreetStallId
  | GrassrootsCareerId
  | "cantonese_chef"
  | "hqb_repair_tycoon"
  | "er_doctor"
  | "gba_courier_king"
  | "livestream_star"
  | "hk_daigou"
  | "shuibei_gold"
  | "night_market_boss"
  | "drone_pilot"
  | "kungfu_sifu"
  | "tech_founder"
  | "film_director"
  | "yacht_captain"
  | "quant_partner"
  | "heritage_curator"
  | "coder_nanshan"
  | "dongguan_factory"
  | "real_estate_mogul"
  | "sanhe_dashen"
  | "unemployed_renter"
  | "gba_student"
  | "gba_researcher"
  | "civil_servant"
  | "nurse_medic"
  | "gba_teacher"
  | "hk_barrister"
  | "macau_dealer"
  | "macau_bakery"
  | "hk_bus_captain"
  | "gba_modern_farmer"
  | "sf_express_courier"
  | "ridehail_driver"
  | "interior_designer"
  | "drone_lightshow"
  | "foreign_trade"
  | "bay_fisherman"
  | "firefighter_ems"
  | "cantopop_busker"
  | "pet_cafe_owner"
  | "police_officer"
  | "judge_prosecutor"
  | "customs_inspector";

export interface CareerEmpireTierInfo {
  tier: 1 | 2 | 3 | 4;
  label: string;
  mult: number;
  upgradeCost: number | null;
  nextLabel: string | null;
  passiveBonus: number;
}

const EMPIRE_TIERS: readonly CareerEmpireTierInfo[] = [
  { tier: 1, label: "Lv.1 流动小摊 / 单兵起步", mult: 1.0, upgradeCost: 600, nextLabel: "Lv.2 临街固定档口 (¥600)", passiveBonus: 0 },
  { tier: 2, label: "Lv.2 临街固定档口", mult: 1.45, upgradeCost: 1800, nextLabel: "Lv.3 招募员工帮手 (¥1,800)", passiveBonus: 60 },
  { tier: 3, label: "Lv.3 招募帮手 / 专属团队", mult: 2.0, upgradeCost: 4800, nextLabel: "Lv.4 湾区连锁分店 (¥4,800)", passiveBonus: 140 },
  { tier: 4, label: "Lv.4 湾区连锁分店", mult: 2.8, upgradeCost: null, nextLabel: null, passiveBonus: 280 },
] as const;

const EMPIRE_STORAGE_KEY = "gba_career_empire_v1";

export function loadCareerEmpireTiers(): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(EMPIRE_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export function saveCareerEmpireTiers(map: Record<string, number>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(EMPIRE_STORAGE_KEY, JSON.stringify(map));
  } catch { /* ignore */ }
}

export function getCareerTierInfo(careerId: string, tiersMap?: Record<string, number>): CareerEmpireTierInfo {
  const map = tiersMap ?? loadCareerEmpireTiers();
  const t = Math.max(1, Math.min(4, Math.floor(map[careerId] ?? 1)));
  return EMPIRE_TIERS[t - 1]!;
}

export interface DeepCareerHudSnapshot {
  active: boolean;
  careerId: DeepCareerId | null;
  title: string;
  stageLabel: string;
  step: number;
  totalSteps: number;
  needle: number;
  sweetMin: number;
  sweetMax: number;
  perfectCount: number;
  distanceM?: number;
  hint: string;
  /** True when this is a roadside stall subject to Chengguan patrol */
  isStreetStall: boolean;
  /** True when Chengguan patrol vehicle is actively approaching */
  chengguanAlert: boolean;
  /** Distance in metres from approaching Chengguan patrol */
  chengguanDistM: number;
  /** Earned cash buffered on the stall before packing up */
  stallEarnedYuan: number;
  /** Current empire tier info */
  tierInfo: CareerEmpireTierInfo;
  /** True when indoors livestreaming is supported */
  allowIndoors: boolean;
}

export interface DeepCareerActionResult {
  handled: boolean;
  finished?: boolean;
  rewardYuan?: number;
  fineYuan?: number;
  xpGain?: number;
  rating?: "S" | "A" | "B";
  toast?: string;
}

export interface GbaCareerGameplaySystem {
  readonly active: boolean;
  start(
    careerId: DeepCareerId,
    playerPos: { x: number; z: number },
    playerYaw: number,
    opts?: { indoors?: boolean },
  ): { ok: boolean; toast: string };
  triggerAction(): DeepCareerActionResult;
  /** Pack up street stall immediately to evade approaching Chengguan patrol! */
  packUpAndEvade(): DeepCareerActionResult;
  /** Upgrade career empire tier (stall -> shop -> staff -> chain) */
  upgradeTier(careerId: DeepCareerId, currentMoney: number): { ok: boolean; cost: number; newTier: CareerEmpireTierInfo; toast: string };
  cancel(): void;
  update(dt: number, playerPos: { x: number; z: number }): DeepCareerActionResult | null;
  snapshot(): DeepCareerHudSnapshot;
  getActiveWaypoint(): { x: number; z: number; label: string } | null;
  dispose(): void;
}

type PropVisualKind =
  | "wok"
  | "pcb"
  | "aed"
  | "beacon"
  | "livestream"
  | "stall_fruit"
  | "stall_bbq"
  | "stall_fried_noodle"
  | "stall_grocery"
  | "daigou"
  | "gold"
  | "wooden_dummy"
  | "desk_terminal"
  | "camera_rig"
  | "drone_pad"
  | "barber_chair"
  | "locksmith_door"
  | "judge_gavel"
  | "police_podium"
  | "recycle_scale"
  | "ebike_lift"
  | "milk_tea_bar"
  | "pet_groom_table"
  | "customs_xray"
  | "music_stage";

interface CareerSpec {
  title: string;
  stages: string[];
  baseReward: number;
  sweetHalf: number;
  speed: number;
  hint: string;
  visual: PropVisualKind;
  isStreetStall?: boolean;
  allowIndoors?: boolean;
}

export const STREET_STALL_CATALOG: Array<{ id: StreetStallId; emoji: string; label: string; desc: string }> = [
  { id: "stall_fruit", emoji: "🍉", label: "岭南水果摊", desc: "荔枝/西瓜/芒果称重叫卖 · 注意城管巡逻！" },
  { id: "stall_bbq", emoji: "🍢", label: "炭火烧烤摊", desc: "猛火刷油撒孜然翻面 · 夜市人气爆棚" },
  { id: "stall_fried_noodle", emoji: "🍜", label: "猛火炒粉摊", desc: "铁锅颠勺抛火炒河粉 · 城中村灵魂宵夜" },
  { id: "stall_grocery", emoji: "🛍️", label: "副食品百货摊", desc: "饮料零食日用百货打包 · 稳健走量" },
];

export const GRASSROOTS_CAREER_CATALOG: Array<{ id: GrassrootsCareerId; emoji: string; label: string }> = [
  { id: "scavenger_recycle", emoji: "♻️", label: "小区拾荒回收" },
  { id: "street_cleaner", emoji: "🧹", label: "街道保洁员" },
  { id: "village_landlord", emoji: "🔑", label: "城中村房东" },
  { id: "secondhand_furniture", emoji: "🛋️", label: "二手家具回收" },
  { id: "night_designated_driver", emoji: "🚗", label: "夜间代驾师傅" },
  { id: "locksmith_plumber", emoji: "🔧", label: "开锁水电急修" },
  { id: "ebike_mechanic", emoji: "🛞", label: "电动车补胎换电" },
  { id: "lemon_tea_barista", emoji: "🧋", label: "手打柠檬茶店员" },
  { id: "moving_huolala", emoji: "🚚", label: "货拉拉搬家师傅" },
  { id: "barber_tony", emoji: "💇", label: "理发师 Tony" },
  { id: "pet_walker", emoji: "🐕", label: "上门喂宠遛狗" },
  { id: "security_captain", emoji: "🛡️", label: "小区保安队长" },
];

const CAREER_META: Record<DeepCareerId, CareerSpec> = {
  // ---- 4 Street Vendor Stalls (摆摊 + 躲城管) ----
  stall_fruit: {
    title: "🍉 岭南鲜果摊 · 称重叫卖",
    stages: ["① 挑鲜荔枝芒果装袋", "② 电子秤精准压秤", "③ 扫码收款吆喝下一单"],
    baseReward: 220, sweetHalf: 0.16, speed: 1.45,
    hint: "盯准绿色称重区间按 [E] 成交！听到警笛立即按 [R] 收摊躲城管！",
    visual: "stall_fruit", isStreetStall: true,
  },
  stall_bbq: {
    title: "🍢 夜市炭火烧烤摊 · 翻面刷油",
    stages: ["① 炭火预热刷秘制油", "② 精准翻面锁住肉汁", "③ 撒孜然辣椒面出炉"],
    baseReward: 280, sweetHalf: 0.14, speed: 1.62,
    hint: "火候指针进金色区按 [E] 翻串！城管靠近时按 [R] 一键收摊跑路！",
    visual: "stall_bbq", isStreetStall: true,
  },
  stall_fried_noodle: {
    title: "🍜 流动猛火炒粉摊 · 铁锅颠勺",
    stages: ["① 热锅滑油下蛋液", "② 猛火抛锅炒散河粉", "③ 淋生抽豆芽装盒出锅"],
    baseReward: 260, sweetHalf: 0.14, speed: 1.68,
    hint: "卡准「锅气金区」按 [E] 颠勺！发现蓝白巡逻车按 [R] 速撤！",
    visual: "stall_fried_noodle", isStreetStall: true,
  },
  stall_grocery: {
    title: "🛍️ 副食品百货摊 · 扫码打包",
    stages: ["① 整理冰饮零食货箱", "② 推荐组合套餐打包", "③ 快捷扫码结账补货"],
    baseReward: 210, sweetHalf: 0.17, speed: 1.42,
    hint: "在绿色打包区按 [E] 出单！城管来了按 [R] 折叠货箱快跑！",
    visual: "stall_grocery", isStreetStall: true,
  },

  // ---- 12 Grassroots GBA Careers (市井百业全 3D 实操) ----
  scavenger_recycle: {
    title: "♻️ 小区拾荒回收 · 垃圾桶寻纸皮饮料瓶",
    stages: ["① 翻找垃圾桶捡纸皮箱与矿泉水瓶", "② 踩扁纸皮易拉罐装进编织袋", "③ 拉去废品站电子秤过秤结算"],
    baseReward: 160, sweetHalf: 0.17, speed: 1.40,
    hint: "盯准绿色分类区按 [E] 捡拾打包，升级 Lv.2 解锁电动三轮车！",
    visual: "recycle_scale",
  },
  street_cleaner: {
    title: "🧹 街道/小区保洁员 · 环卫清扫实战",
    stages: ["① 清扫人行道落叶与烟头", "② 高压水枪冲洗油污地面", "③ 清理垃圾桶套袋完工打卡"],
    baseReward: 190, sweetHalf: 0.16, speed: 1.46,
    hint: "扫把节奏进绿区按 [E] 深度保洁！",
    visual: "stall_grocery", allowIndoors: true,
  },
  village_landlord: {
    title: "🔑 城中村房东 / 二房东 · 抄表招租收租",
    stages: ["① 核对楼道水电表度数", "② 带新租客看握手楼精装单间", "③ 签电子合同收押二付一租金"],
    baseReward: 420, sweetHalf: 0.15, speed: 1.48,
    hint: "谈判指针落入金区按 [E] 成交收租！",
    visual: "desk_terminal", allowIndoors: true,
  },
  secondhand_furniture: {
    title: "🛋️ 二手家具家电回收 · 翻新转卖实战",
    stages: ["① 上门估价低收旧沙发冰箱", "② 仓库除锈清洗翻新换件", "③ 挂牌卖给新租客赚差价"],
    baseReward: 340, sweetHalf: 0.14, speed: 1.56,
    hint: "估价指针落入绿色高利区按 [E] 收售翻新！",
    visual: "recycle_scale", allowIndoors: true,
  },
  night_designated_driver: {
    title: "🚗 夜间代驾师傅 · 折叠车接单护送",
    stages: ["① 折叠电动车装进车主后备箱", "② 平稳驾车避开夜查与坑洼", "③ 安全送达小区地库结算夜班费"],
    baseReward: 310, sweetHalf: 0.14, speed: 1.62,
    hint: "车速指针落入绿色稳驾区按 [E] 安全护送！",
    visual: "drone_pad",
  },
  locksmith_plumber: {
    title: "🔧 开锁 / 水电疏通师傅 · 24H 上门急修",
    stages: ["① 听诊拨片精准对齐锁芯弹子", "② 更换防爆角阀并高压疏通", "③ 试水验锁收取夜间急修费"],
    baseReward: 360, sweetHalf: 0.12, speed: 1.74,
    hint: "锁芯弹子对准绿区按 [E] 咔哒开锁！",
    visual: "locksmith_door", allowIndoors: true,
  },
  ebike_mechanic: {
    title: "🛞 路边电动车补胎换电 · 骑手救星",
    stages: ["① 撬棍拆胎找出铁钉漏气点", "② 打磨冷补胶片并充气测压", "③ 更换满电锂电池试车交付"],
    baseReward: 270, sweetHalf: 0.15, speed: 1.55,
    hint: "胎压表落入绿区按 [E] 完美补胎！",
    visual: "ebike_lift",
  },
  lemon_tea_barista: {
    title: "🧋 手打柠檬茶店员 · 暴打香水柠檬",
    stages: ["① 切香水柠檬加冰块手锤暴打", "② 注入鸭屎香茶底雪克摇匀", "③ 封口贴标喊号出杯"],
    baseReward: 250, sweetHalf: 0.15, speed: 1.66,
    hint: "跟随手打节拍在金色区按 [E] 摇出满杯香气！",
    visual: "milk_tea_bar", allowIndoors: true,
  },
  moving_huolala: {
    title: "🚚 货拉拉 / 城中村搬家 · 装车极速直达",
    stages: ["① 沿 3D 导航光带将家具箱送达新家"],
    baseReward: 330, sweetHalf: 0.25, speed: 0.0,
    hint: "沿地面 3D 导航光带把搬家货物送达前方发光坐标！",
    visual: "beacon",
  },
  barber_tony: {
    title: "💇 城中村理发师 Tony · 洗剪吹造型",
    stages: ["① 温水洗护按压太阳穴", "② 推子修鬓角与碎盖层次剪裁", "③ 吹风定型顺手推荐 VIP 会员卡"],
    baseReward: 280, sweetHalf: 0.14, speed: 1.58,
    hint: "剪刀落入绿色造型区按 [E] 剪出爆款发型！",
    visual: "barber_chair", allowIndoors: true,
  },
  pet_walker: {
    title: "🐕 上门喂宠 / 遛狗师 · 社区萌宠陪伴",
    stages: ["① 上门换干净饮水加冻干猫粮", "② 牵绳带柴犬公园慢跑遛弯", "③ 文明铲屎拍视频发给主人验收"],
    baseReward: 230, sweetHalf: 0.16, speed: 1.44,
    hint: "互动条落入绿区按 [E] 收获五星好评！",
    visual: "pet_groom_table", allowIndoors: true,
  },
  security_captain: {
    title: "🛡️ 小区 / 写字楼保安队长 · 门岗巡逻",
    stages: ["① 核验访客二维码抬杆放行", "② 劝离消防通道违停车辆", "③ 夜间定点打卡巡逻保平安"],
    baseReward: 240, sweetHalf: 0.16, speed: 1.50,
    hint: "门禁信号进绿区按 [E] 规范执勤！",
    visual: "wooden_dummy",
  },

  // ---- Flagship Deep 3D Careers ----
  cantonese_chef: {
    title: "🍜 粤菜黑珍珠主厨 · 猛火灶台实战",
    stages: ["① 爆香姜葱蒜起油", "② 猛火抛锅颠勺出锅气", "③ 勾芡拉油摆盘出菜"],
    baseReward: 360, sweetHalf: 0.14, speed: 1.55,
    hint: "盯准金色「锅气火候区间」，按 [E] 颠勺出菜！",
    visual: "wok", allowIndoors: true,
  },
  hqb_repair_tycoon: {
    title: "📱 华强北精修 · 芯片飞线实战",
    stages: ["① 拆屏蔽罩测主板短路", "② 0.4mm 焊点精准植锡", "③ 通电开机亮屏验机"],
    baseReward: 420, sweetHalf: 0.12, speed: 1.75,
    hint: "焊头对准绿色「微米焊盘区间」按 [E] 落锡！",
    visual: "pcb", allowIndoors: true,
  },
  er_doctor: {
    title: "🚑 三甲急诊医师 · 黄金四分钟抢救",
    stages: ["① 胸外按压 · 110 BPM", "② 气道开放 · 节律 2", "③ 持续按压 · 节律 3", "④ AED 除颤放电"],
    baseReward: 400, sweetHalf: 0.15, speed: 1.82,
    hint: "跟随心电波峰，在绿色区间按 [E] 施救！",
    visual: "aed", allowIndoors: true,
  },
  gba_courier_king: {
    title: "🛵 湾区单王闪送 · 实景极速直达",
    stages: ["① 疾驰送往实景定位光柱"],
    baseReward: 280, sweetHalf: 0.25, speed: 0.0,
    hint: "沿地面 3D 青色导航光带冲向前方发光送达点！",
    visual: "beacon",
  },
  livestream_star: {
    title: "📱 湾区爆款直播间 · 户外/室内带货",
    stages: ["① 环形补光开播拉人气", "② 互动答疑锁住停留", "③ 3-2-1 上链接秒杀逼单"],
    baseReward: 380, sweetHalf: 0.14, speed: 1.65,
    hint: "人气波峰进入金色区间时按 [E] 喊「上链接」！室内外随时可播！",
    visual: "livestream", allowIndoors: true,
  },
  hk_daigou: {
    title: "🛍️ 深港跨境代购 · 挑货过关实战",
    stages: ["① 尖沙咀扫货验真伪", "② 合理装箱控重分单", "③ 口岸绿通平稳通关"],
    baseReward: 410, sweetHalf: 0.13, speed: 1.70,
    hint: "在绿色「合规免税区间」按 [E] 装箱通关！",
    visual: "daigou", allowIndoors: true,
  },
  shuibei_gold: {
    title: "🪙 罗湖水贝黄金 · 验纯操盘实战",
    stages: ["① 光谱测足金 999 纯度", "② 精密克重电子秤复核", "③ 锁定实时金价成交"],
    baseReward: 450, sweetHalf: 0.12, speed: 1.78,
    hint: "金价波谷进入金色区按 [E] 锁价成交！",
    visual: "gold", allowIndoors: true,
  },
  night_market_boss: {
    title: "🔥 城中村大排档 · 猛火宵夜出餐",
    stages: ["① 备齐避风塘炒蟹配料", "② 猛火爆炒颠锅出香", "③ 上桌冰啤加单结账"],
    baseReward: 350, sweetHalf: 0.14, speed: 1.58,
    hint: "盯准金色火候区按 [E] 颠锅出餐！",
    visual: "wok",
  },
  drone_pilot: {
    title: "🚁 湾区低空飞手 · 无人机起降校准",
    stages: ["① 飞控陀螺仪水平校准", "② 抗风悬停航线锁定", "③ 精准降落停机坪"],
    baseReward: 390, sweetHalf: 0.13, speed: 1.68,
    hint: "姿态指针进入绿色平衡区按 [E] 锁稳飞行！",
    visual: "drone_pad",
  },
  kungfu_sifu: {
    title: "🥋 岭南咏春宗师 · 木人桩实战演练",
    stages: ["① 摊手问路 · 中线压制", "② 膀手化劲 · 连消带打", "③ 寸劲崩拳 · 震桩收势"],
    baseReward: 340, sweetHalf: 0.14, speed: 1.72,
    hint: "趁木人桩发力节点按 [E] 出招！",
    visual: "wooden_dummy", allowIndoors: true,
  },
  tech_founder: {
    title: "🚀 南山 AI 创始人 · 路演融资实战",
    stages: ["① 核心 Demo 现场演示", "② 拆解商业护城河", "③ 敲定领投 TermSheet"],
    baseReward: 480, sweetHalf: 0.12, speed: 1.76,
    hint: "抓住投资人兴趣峰值按 [E] 敲定融资！",
    visual: "desk_terminal", allowIndoors: true,
  },
  film_director: {
    title: "🎬 港风动作片导演 · 现场机位执导",
    stages: ["① 轨道机位构图校准", "② 爆破走位同步口令", "③ 黄金一镜 Cut 封条"],
    baseReward: 410, sweetHalf: 0.13, speed: 1.65,
    hint: "焦点对准绿区按 [E] 喊 Action / Cut！",
    visual: "camera_rig", allowIndoors: true,
  },
  yacht_captain: {
    title: "⚓ 伶仃洋游艇船长 · 航道靠泊实战",
    stages: ["① 潮汐风向舵角修正", "② 避让深港航道货轮", "③ 游艇会泊位丝滑靠岸"],
    baseReward: 440, sweetHalf: 0.13, speed: 1.60,
    hint: "罗盘指针进绿区按 [E] 稳舵靠泊！",
    visual: "drone_pad",
  },
  quant_partner: {
    title: "📈 跨境量化合伙人 · 毫秒盘口狙击",
    stages: ["① 捕捉深港通价差信号", "② 阿尔法因子风控校验", "③ 毫秒撮合平仓落袋"],
    baseReward: 500, sweetHalf: 0.11, speed: 1.90,
    hint: "盘口信号进入绿区按 [E] 精准下单！",
    visual: "desk_terminal", allowIndoors: true,
  },
  heritage_curator: {
    title: "🏮 岭南非遗策展人 · 醒狮广彩修复",
    stages: ["① 矿物颜料精细调色", "② 广彩金线勾勒补笔", "③ 展柜恒湿布展亮灯"],
    baseReward: 330, sweetHalf: 0.15, speed: 1.48,
    hint: "笔触稳定在金色区按 [E] 完成修复！",
    visual: "gold", allowIndoors: true,
  },
  coder_nanshan: {
    title: "💻 南山全栈架构师 · 零宕机发版实战",
    stages: ["① 压测定位高并发瓶颈", "② 灰度切流验证零报错", "③ 全量发布上线庆祝"],
    baseReward: 420, sweetHalf: 0.13, speed: 1.72,
    hint: "监控绿灯亮起时按 [E] 推进发版！",
    visual: "desk_terminal", allowIndoors: true,
  },
  dongguan_factory: {
    title: "🏭 莞城精密厂长 · CNC 良品率质检",
    stages: ["① 五轴刀头微米对刀", "② 抽检公差 ±0.01mm", "③ 整柜贴标发往盐田港"],
    baseReward: 430, sweetHalf: 0.13, speed: 1.68,
    hint: "游标卡尺落入绿区按 [E] 通过质检！",
    visual: "pcb", allowIndoors: true,
  },
  real_estate_mogul: {
    title: "🏢 城中村包租公 · 旺铺招租签约",
    stages: ["① 核算楼栋水电抄表", "② 洽谈临街旺铺租约", "③ 盖章收租到账银行卡"],
    baseReward: 460, sweetHalf: 0.14, speed: 1.52,
    hint: "租金谈判落入金色区按 [E] 落笔签约！",
    visual: "desk_terminal", allowIndoors: true,
  },
  sanhe_dashen: {
    title: "📦 龙华日结游侠 · 极速分拣日结",
    stages: ["① 传送带扫码分拣包裹", "② 核对粤港澳跨境面单", "③ 下班现场领现金日结"],
    baseReward: 230, sweetHalf: 0.16, speed: 1.55,
    hint: "扫码枪对准绿区按 [E] 分拣拿日结！",
    visual: "stall_grocery",
  },
  unemployed_renter: {
    title: "🎧 超级个体 · 爆款短视频卡点剪辑",
    stages: ["① 粗剪高光素材节奏", "② 音画节拍精准卡点", "③ 一键全网发布接商单"],
    baseReward: 260, sweetHalf: 0.15, speed: 1.62,
    hint: "音频波形进入金色区按 [E] 卡点剪辑！",
    visual: "livestream", allowIndoors: true,
  },
  gba_student: {
    title: "🎓 湾区高校学霸 · 课题答辩冲刺",
    stages: ["① 实验数据可视化校验", "② 讲台汇报核心创新点", "③ 精准回答导师提问"],
    baseReward: 240, sweetHalf: 0.16, speed: 1.50,
    hint: "节奏进入绿区按 [E] 拿满绩点奖学金！",
    visual: "desk_terminal", allowIndoors: true,
  },
  gba_researcher: {
    title: "🔬 湾区实验室首席 · 芯片样品标定",
    stages: ["① 洁净台光学显微对焦", "② 低温超导频谱采集", "③ 顶级期刊论文数据锁存"],
    baseReward: 410, sweetHalf: 0.13, speed: 1.66,
    hint: "光谱波形进入绿色校准区按 [E] 锁定实验成果！",
    visual: "pcb", allowIndoors: true,
  },
  civil_servant: {
    title: "🏛️ 湾区政务专员 · 民生规划批复",
    stages: ["① 核验跨城轨交规划红线", "② 协调深港政务一网通办", "③ 盖章批复惠民重点工程"],
    baseReward: 300, sweetHalf: 0.15, speed: 1.48,
    hint: "进度条进入绿区按 [E] 高效签批！",
    visual: "desk_terminal", allowIndoors: true,
  },
  nurse_medic: {
    title: "👩‍⚕️ 三甲急诊护师 · 生命体征监护",
    stages: ["① 快速建立静脉输液通路", "② 精准核对心电监护波形", "③ 稳定体征交班病房"],
    baseReward: 275, sweetHalf: 0.14, speed: 1.62,
    hint: "心率波峰进入绿区按 [E] 完成护理操作！",
    visual: "aed", allowIndoors: true,
  },
  gba_teacher: {
    title: "📚 湾区名校教授 · 公开课板书授课",
    stages: ["① 拆解核心数学物理推导", "② 课堂互动点拨学生解题", "③ 结课押中湾区竞赛真题"],
    baseReward: 295, sweetHalf: 0.15, speed: 1.46,
    hint: "讲解节奏进入金色区按 [E] 赢得满堂掌声！",
    visual: "desk_terminal", allowIndoors: true,
  },
  hk_barrister: {
    title: "⚖️ 中环大状 · 跨境商事庭辩举证",
    stages: ["① 宣读核心判例法理依据", "② 精准反驳对方交叉盘问", "③ 结案陈词一锤定音胜诉"],
    baseReward: 480, sweetHalf: 0.12, speed: 1.78,
    hint: "抓住庭辩黄金窗口按 [E] 提出关键质证！",
    visual: "judge_gavel", allowIndoors: true,
  },
  macau_dealer: {
    title: "🎰 澳门金光荷官 · 精准派牌控台",
    stages: ["① 丝滑洗牌切牌验牌靴", "② 精准派发筹码零失误", "③ 豪客台面核账圆满交班"],
    baseReward: 380, sweetHalf: 0.13, speed: 1.72,
    hint: "手速节拍进入金色区按 [E] 优雅派牌！",
    visual: "gold", allowIndoors: true,
  },
  macau_bakery: {
    title: "🥧 澳门非遗饼家 · 葡挞现烤出炉",
    stages: ["① 酥皮起酥叠层注蛋液", "② 高温炭炉焦糖斑控温", "③ 热腾腾葡挞装盒排队售罄"],
    baseReward: 270, sweetHalf: 0.15, speed: 1.54,
    hint: "炉温指针进入焦糖金色区按 [E] 出炉！",
    visual: "stall_bbq", allowIndoors: true,
  },
  hk_bus_captain: {
    title: "🚌 跨境双层巴车长 · 精准进站停靠",
    stages: ["① 沿 3D 导航光带驶抵前方发光公交站台"],
    baseReward: 265, sweetHalf: 0.25, speed: 0.0,
    hint: "沿地面 3D 导航光带将双层巴精准停靠前方发光站台！",
    visual: "beacon",
  },
  gba_modern_farmer: {
    title: "🌾 岭南新农人 · 荔枝陈皮智慧采收",
    stages: ["① 无人机多光谱测糖度", "② 晨露黄金时段鲜果采摘", "③ 冷链直发粤港澳商超"],
    baseReward: 290, sweetHalf: 0.15, speed: 1.48,
    hint: "糖度指标进入绿区按 [E] 采收装箱！",
    visual: "stall_fruit",
  },
  sf_express_courier: {
    title: "📦 顺丰快递小哥 · 同城极速派件",
    stages: ["① 沿 3D 导航光带抵达写字楼快递驿站"],
    baseReward: 265, sweetHalf: 0.25, speed: 0.0,
    hint: "沿地面 3D 导航光带抵达前方发光快递驿站完成派件！",
    visual: "beacon",
  },
  ridehail_driver: {
    title: "🚕 新能源网约车 · 精准接驾送达",
    stages: ["① 沿 3D 导航光带抵达发光乘客接驾点"],
    baseReward: 295, sweetHalf: 0.25, speed: 0.0,
    hint: "沿地面 3D 导航光带抵达前方发光接驾点拿五星好评！",
    visual: "beacon",
  },
  interior_designer: {
    title: "🏗️ 湾区室内主创 · 3D 样板间验收",
    stages: ["① 校准全屋动线与采光比例", "② 匹配石材胡桃木色板", "③ 客户签字通过豪宅终验"],
    baseReward: 430, sweetHalf: 0.13, speed: 1.64,
    hint: "软装配色进入金色区按 [E] 拿下全案尾款！",
    visual: "desk_terminal", allowIndoors: true,
  },
  drone_lightshow: {
    title: "🤖 千架无人机灯光秀 · 编队总控",
    stages: ["① 同步 1000 架 RTK 厘米定位", "② 切换深圳湾巨龙阵型", "③ 压轴『大湾区』灯光定格"],
    baseReward: 350, sweetHalf: 0.13, speed: 1.70,
    hint: "编队同步节拍进入绿区按 [E] 切换阵型！",
    visual: "drone_pad",
  },
  foreign_trade: {
    title: "🚢 盐田港外贸货代 · 整柜报关出海",
    stages: ["① 锁舱抢订欧美快船舱位", "② 电子关单秒审放行装柜", "③ 独立站黑五爆单结汇"],
    baseReward: 395, sweetHalf: 0.13, speed: 1.66,
    hint: "运价窗口落入绿区按 [E] 锁定整柜利润！",
    visual: "daigou", allowIndoors: true,
  },
  bay_fisherman: {
    title: "🐟 南澳海鲜渔民 · 码头起网拍卖",
    stages: ["① 声呐锁定深水石斑鱼群", "② 稳拉绞盘满舱鲜活起网", "③ 码头海鲜拍卖最高价成交"],
    baseReward: 315, sweetHalf: 0.14, speed: 1.58,
    hint: "拉力指针进入绿色区按 [E] 稳收渔网！",
    visual: "stall_fruit",
  },
  firefighter_ems: {
    title: "🔥 119 消防特勤 · 应急抢险救援",
    stages: ["① 沿 3D 导航光带火速抵达发光救援点"],
    baseReward: 325, sweetHalf: 0.25, speed: 0.0,
    hint: "沿地面 3D 导航光带火速抵达前方发光救援点实施抢险！",
    visual: "beacon",
  },
  cantopop_busker: {
    title: "🎸 深圳湾粤语驻唱 · Livehouse 弹唱",
    stages: ["① 吉他扫弦起调《海阔天空》", "② 副歌高音引发全场合唱", "③ 安可加场收获打赏满桶"],
    baseReward: 255, sweetHalf: 0.15, speed: 1.56,
    hint: "音符节拍落入金色区按 [E] 引爆大合唱！",
    visual: "music_stage", allowIndoors: true,
  },
  pet_cafe_owner: {
    title: "🐱 湾区网红猫咖 · 撸猫洗护营业",
    stages: ["① 现做猫爪拉花与猫条投喂", "② 布偶猫 SPA 顺毛吹干", "③ 顾客打卡小红书客流爆满"],
    baseReward: 270, sweetHalf: 0.15, speed: 1.48,
    hint: "猫咪心情条进入金色区按 [E] 收获五星好评！",
    visual: "pet_groom_table", allowIndoors: true,
  },
  police_officer: {
    title: "👮 湾区民警 / 刑侦队长 · 110 接警办案",
    stages: ["① 110 指挥屏锁定嫌疑人轨迹", "② 调取天网监控固定关键证据", "③ 现场调解纠纷并依法办结案件"],
    baseReward: 340, sweetHalf: 0.14, speed: 1.60,
    hint: "信号波峰落入蓝色警务区按 [E] 迅速破案！",
    visual: "police_podium", allowIndoors: true,
  },
  judge_prosecutor: {
    title: "👨‍⚖️ 湾区法官 / 检察官 · 庭审宣判合议",
    stages: ["① 审查起诉书与物证链完整性", "② 主持原被告质证归纳争议焦点", "③ 敲响法槌依法公正宣判结案"],
    baseReward: 420, sweetHalf: 0.13, speed: 1.56,
    hint: "法槌指针落入金色区按 [E] 公正宣判！",
    visual: "judge_gavel", allowIndoors: true,
  },
  customs_inspector: {
    title: "🛂 深港/珠澳口岸关员 · 智慧旅检通关",
    stages: ["① 核验 e-道生物识别与通行证", "② X 光机扫描识别违禁夹带品", "③ 合规旅客绿通秒放与查验结案"],
    baseReward: 330, sweetHalf: 0.14, speed: 1.62,
    hint: "X 光扫描框进入绿区按 [E] 精准查验放行！",
    visual: "customs_xray", allowIndoors: true,
  },
};

export const ALL_DEEP_CAREER_IDS: readonly DeepCareerId[] = Object.keys(CAREER_META) as DeepCareerId[];

export function isDeepCareerId(id: string): id is DeepCareerId {
  return Object.prototype.hasOwnProperty.call(CAREER_META, id);
}

export function createGbaCareerGameplaySystem(
  scene: THREE.Scene,
  groundAt: (x: number, z: number) => number,
): GbaCareerGameplaySystem {
  const root = new THREE.Group();
  root.name = "world2-deep-career-3d";
  scene.add(root);

  let empireTiers = loadCareerEmpireTiers();
  let activeCareer: DeepCareerId | null = null;
  let step = 0;
  let perfectCount = 0;
  let stallEarnedYuan = 0;
  let needlePhase = 0;
  let needle = 0.5;
  let sweetCenter = 0.5;
  let animKick = 0;
  let elapsed = 0;
  let activeIndoors = false;
  let lastBeaconDistM: number | undefined = undefined;
  let targetPos: { x: number; z: number } | null = null;
  let stationGroup: THREE.Group | null = null;
  let animatedProp: THREE.Object3D | null = null;
  let glowProp: THREE.Mesh | null = null;

  // Chengguan 3D Patrol Vehicle state (for roadside street stalls!)
  let chengguanGroup: THREE.Group | null = null;
  let chengguanPos: { x: number; z: number } | null = null;
  let chengguanSpawnAt = Infinity;
  let chengguanAlert = false;
  let chengguanDistM = 999;

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMats.push(m);
    return m;
  };

  const clearChengguan = () => {
    if (chengguanGroup) {
      root.remove(chengguanGroup);
      chengguanGroup = null;
    }
    chengguanPos = null;
    chengguanAlert = false;
    chengguanDistM = 999;
    chengguanSpawnAt = Infinity;
  };

  const clearStation = () => {
    if (stationGroup) {
      root.remove(stationGroup);
      stationGroup = null;
    }
    animatedProp = null;
    glowProp = null;
    targetPos = null;
    clearChengguan();
  };

  const spawnChengguanPatrol = (stallAnchor: { x: number; z: number }) => {
    if (chengguanGroup) return;
    const ang = Math.random() * Math.PI * 2;
    const dist = 34;
    const cx = stallAnchor.x + Math.cos(ang) * dist;
    const cz = stallAnchor.z + Math.sin(ang) * dist;
    const grp = new THREE.Group();
    const whiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.2 }));
    const blueMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.35, metalness: 0.3 }));
    const glassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.15, metalness: 0.5 }));
    const beaconBlue = trackMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    const beaconAmber = trackMat(new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.85, 1.05, 4.1)), whiteMat);
    body.position.set(0, 0.72, 0);
    const stripe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.90, 0.34, 4.14)), blueMat);
    stripe.position.set(0, 0.65, 0);
    const cab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.68, 0.68, 2.2)), glassMat);
    cab.position.set(0, 1.52, -0.15);
    const lBar1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.16, 0.24)), beaconBlue);
    lBar1.position.set(-0.32, 1.94, 0.1);
    const lBar2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.16, 0.24)), beaconAmber);
    lBar2.position.set(0.32, 1.94, 0.1);
    grp.add(body, stripe, cab, lBar1, lBar2);
    grp.position.set(cx, groundAt(cx, cz), cz);
    grp.rotation.y = Math.atan2(stallAnchor.x - cx, stallAnchor.z - cz);
    root.add(grp);
    chengguanGroup = grp;
    chengguanPos = { x: cx, z: cz };
    chengguanAlert = true;
    chengguanDistM = dist;
  };

  const spawnStationMesh = (careerId: DeepCareerId, anchor: { x: number; z: number }, yaw: number) => {
    clearStation();
    const spec = CAREER_META[careerId];
    const tierInfo = getCareerTierInfo(careerId, empireTiers);
    const g = new THREE.Group();
    const y = groundAt(anchor.x, anchor.z);
    g.position.set(anchor.x, y, anchor.z);
    g.rotation.y = yaw;

    const steelMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.28, metalness: 0.78 }));
    const darkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.4 }));
    const woodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7c4a21, roughness: 0.65 }));

    if (spec.visual === "wok" || spec.visual === "stall_fried_noodle") {
      const counter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.6, 0.86, 0.84)), steelMat);
      counter.position.set(0, 0.43, 0);
      const burner = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.22, 0.045, 10, 24)), trackMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8 })));
      burner.rotation.x = Math.PI / 2;
      burner.position.set(0, 0.88, 0);
      const wokPivot = new THREE.Group();
      wokPivot.position.set(0, 0.94, 0);
      const wok = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.32, 24, 14, 0, Math.PI * 2, Math.PI * 0.56, Math.PI * 0.44)), darkMat);
      wok.position.set(0, 0.22, 0);
      const flame = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.24, 0.52, 16)), trackMat(new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false })));
      flame.position.set(0, 0.26, 0);
      wokPivot.add(wok, flame);
      g.add(counter, burner, wokPivot);
      if (spec.visual === "stall_fried_noodle") {
        // Foldable red canopy umbrella for roadside fried-noodle cart
        const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 2.3, 10)), steelMat);
        pole.position.set(-0.68, 1.15, -0.32);
        const canopy = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.35, 0.42, 8)), trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.65 })));
        canopy.position.set(-0.68, 2.38, -0.32);
        g.add(pole, canopy);
      }
      animatedProp = wokPivot;
      glowProp = flame;
    } else if (spec.visual === "stall_fruit") {
      // Wooden fruit cart + umbrella + colorful lychee/mango/watermelon crates
      const cart = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.75, 0.82, 0.92)), woodMat);
      cart.position.set(0, 0.41, 0);
      const colors = [0xef4444, 0xfacc15, 0x22c55e];
      for (let i = 0; i < 3; i++) {
        const crate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.48, 0.22, 0.68)), trackMat(new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.7 })));
        crate.position.set(-0.55 + i * 0.55, 0.92, 0);
        const pile = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.22, 14, 10)), trackMat(new THREE.MeshStandardMaterial({ color: colors[i]!, roughness: 0.45 })));
        pile.scale.set(1.0, 0.62, 1.25);
        pile.position.set(-0.55 + i * 0.55, 1.04, 0);
        g.add(crate, pile);
      }
      const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 2.35, 10)), steelMat);
      pole.position.set(0, 1.18, -0.38);
      const canopy = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.45, 0.44, 8)), trackMat(new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.6 })));
      canopy.position.set(0, 2.42, -0.38);
      g.add(cart, pole, canopy);
      animatedProp = canopy;
    } else if (spec.visual === "stall_bbq") {
      // Stainless BBQ charcoal grill + glowing ember bed + skewer rack
      const grill = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.65, 0.26, 0.58)), steelMat);
      grill.position.set(0, 0.86, 0);
      for (const lx of [-0.72, 0.72]) {
        for (const lz of [-0.22, 0.22]) {
          const leg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.86, 8)), darkMat);
          leg.position.set(lx, 0.43, lz);
          g.add(leg);
        }
      }
      const embers = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.48, 0.08, 0.44)), trackMat(new THREE.MeshBasicMaterial({ color: 0xff4500 })));
      embers.position.set(0, 0.98, 0);
      const skewerPivot = new THREE.Group();
      skewerPivot.position.set(0, 1.06, 0);
      for (let s = -2; s <= 2; s++) {
        const sk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.42, 8)), trackMat(new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.5 })));
        sk.rotation.x = Math.PI / 2;
        sk.position.set(s * 0.26, 0, 0);
        skewerPivot.add(sk);
      }
      g.add(grill, embers, skewerPivot);
      animatedProp = skewerPivot;
      glowProp = embers;
    } else if (spec.visual === "stall_grocery") {
      // Foldable convenience & snack stall with colorful beverage/snack cartons
      const table = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.72, 0.80, 0.82)), steelMat);
      table.position.set(0, 0.40, 0);
      const boxColors = [0x0ea5e9, 0xf97316, 0x10b981, 0xe11d48];
      for (let i = 0; i < 4; i++) {
        const item = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.34, 0.32)), trackMat(new THREE.MeshStandardMaterial({ color: boxColors[i]!, roughness: 0.4 })));
        item.position.set(-0.56 + i * 0.37, 0.97, 0);
        g.add(item);
      }
      const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 2.3, 10)), steelMat);
      pole.position.set(0, 1.15, -0.35);
      const canopy = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.4, 0.4, 8)), trackMat(new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.6 })));
      canopy.position.set(0, 2.36, -0.35);
      g.add(table, pole, canopy);
      animatedProp = canopy;
    } else if (spec.visual === "livestream") {
      // 3D Livestream Tripod + Glowing Ring Light + Smartphone Gimbal (works both outdoors & indoors!)
      const tripod = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.025, 0.04, 1.48, 12)), darkMat);
      tripod.position.set(0, 0.74, 0);
      const ringLight = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.24, 0.03, 12, 28)), trackMat(new THREE.MeshBasicMaterial({ color: 0xfff7ed })));
      ringLight.position.set(0, 1.56, 0);
      const phone = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.09, 0.17, 0.018)), trackMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8 })));
      phone.position.set(0, 1.56, 0.02);
      g.add(tripod, ringLight, phone);
      animatedProp = ringLight;
      glowProp = ringLight;
    } else if (spec.visual === "pcb") {
      const desk = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.5, 0.82, 0.78)), steelMat);
      desk.position.set(0, 0.41, 0);
      const esdMat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.26, 0.02, 0.60)), trackMat(new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.65 })));
      esdMat.position.set(0, 0.83, 0);
      const pcb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.018, 0.32)), trackMat(new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.35, metalness: 0.3 })));
      pcb.position.set(0, 0.85, 0.02);
      const chip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.025, 0.11)), trackMat(new THREE.MeshBasicMaterial({ color: 0xfacc15 })));
      chip.position.set(0, 0.87, 0.02);
      const scopePost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.03, 0.035, 0.56, 12)), darkMat);
      scopePost.position.set(-0.32, 1.10, -0.16);
      const scopeHead = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.055, 0.045, 0.26, 14)), darkMat);
      scopeHead.position.set(-0.08, 1.24, -0.02);
      scopeHead.rotation.z = -0.35;
      g.add(desk, esdMat, pcb, chip, scopePost, scopeHead);
      animatedProp = scopeHead;
      glowProp = chip;
    } else if (spec.visual === "aed") {
      const caseMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.24, 0.44)), trackMat(new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.32, metalness: 0.18 })));
      caseMesh.position.set(-0.42, 0.12, 0.18);
      const ring = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.45, 0.62, 32)), trackMat(new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide, transparent: true, opacity: 0.82 })));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(0.18, 0.05, 0);
      g.add(caseMesh, ring);
      animatedProp = ring;
      glowProp = ring;
    } else if (spec.visual === "wooden_dummy") {
      // Lingnan Wing Chun Red-Wood Muk Yan Jong (咏春木人桩)
      const trunk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.12, 1.65, 16)), woodMat);
      trunk.position.set(0, 0.85, 0);
      const arm1 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.03, 0.035, 0.36, 10)), woodMat);
      arm1.rotation.x = Math.PI / 2;
      arm1.position.set(-0.09, 1.25, 0.22);
      const arm2 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.03, 0.035, 0.36, 10)), woodMat);
      arm2.rotation.x = Math.PI / 2;
      arm2.position.set(0.09, 1.18, 0.22);
      const base = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.42, 0.45, 0.08, 20)), darkMat);
      base.position.set(0, 0.04, 0);
      g.add(trunk, arm1, arm2, base);
      animatedProp = trunk;
    } else if (spec.visual === "daigou" || spec.visual === "gold") {
      // Cross-border luxury suitcase / Shuibei gold assay desk
      const desk = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.5, 0.84, 0.78)), steelMat);
      desk.position.set(0, 0.42, 0);
      const accent = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.54, 0.26, 0.38)),
        trackMat(new THREE.MeshStandardMaterial({ color: spec.visual === "gold" ? 0xfbbf24 : 0xec4899, roughness: 0.22, metalness: spec.visual === "gold" ? 0.92 : 0.25 })),
      );
      accent.position.set(0, 0.97, 0);
      g.add(desk, accent);
      animatedProp = accent;
    } else if (spec.visual === "drone_pad" || spec.visual === "camera_rig") {
      const pad = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.85, 0.92, 0.08, 24)), darkMat);
      pad.position.set(0, 0.04, 0);
      const craft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.52, 0.16, 0.52)), trackMat(new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.25, metalness: 0.6 })));
      craft.position.set(0, 0.95, 0);
      g.add(pad, craft);
      animatedProp = craft;
    } else if (spec.visual === "desk_terminal") {
      const desk = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.55, 0.78, 0.76)), woodMat);
      desk.position.set(0, 0.39, 0);
      const screen = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.92, 0.48, 0.04)), trackMat(new THREE.MeshBasicMaterial({ color: 0x0ea5e9 })));
      screen.position.set(0, 1.08, -0.14);
      g.add(desk, screen);
      animatedProp = screen;
      glowProp = screen;
    } else if (spec.visual === "barber_chair") {
      // Hydraulic salon chair + illuminated mirror + rotating red-white-blue barber pole
      const base = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.38, 0.42, 0.08, 20)), steelMat);
      base.position.set(0, 0.04, 0.18);
      const stem = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 0.48, 12)), steelMat);
      stem.position.set(0, 0.30, 0.18);
      const leather = trackMat(new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.38 }));
      const seat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.62, 0.14, 0.56)), leather);
      seat.position.set(0, 0.58, 0.18);
      const back = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.60, 0.64, 0.12)), leather);
      back.position.set(0, 0.92, 0.44);
      const mirrorFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.05, 1.48, 0.08)), darkMat);
      mirrorFrame.position.set(0, 1.08, -0.46);
      const mirrorGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.92, 1.32, 0.02)), trackMat(new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.05, metalness: 0.92 })));
      mirrorGlass.position.set(0, 1.08, -0.41);
      const poleGrp = new THREE.Group();
      poleGrp.position.set(0.76, 1.15, -0.40);
      const poleRed = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.09, 0.68, 16)), trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 })));
      const poleBlue = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.19, 0.24, 0.19)), trackMat(new THREE.MeshBasicMaterial({ color: 0x2563eb })));
      poleGrp.add(poleRed, poleBlue);
      g.add(base, stem, seat, back, mirrorFrame, mirrorGlass, poleGrp);
      animatedProp = poleGrp;
    } else if (spec.visual === "locksmith_door") {
      // Steel security door frame + brass smart lock cylinder + copper pipe & pressure valve
      const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.02, 1.98, 0.10)), darkMat);
      door.position.set(-0.22, 0.99, 0);
      const lockPlate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.36, 0.14)), trackMat(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.24, metalness: 0.88 })));
      lockPlate.position.set(0.16, 1.02, 0.02);
      const handle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.20, 0.05, 0.16)), steelMat);
      handle.position.set(0.08, 1.02, 0.08);
      const pipe = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.04, 0.04, 1.35, 12)), trackMat(new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.32, metalness: 0.82 })));
      pipe.position.set(0.58, 0.68, 0);
      const valve = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.14, 0.028, 10, 18)), trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 })));
      valve.position.set(0.58, 1.02, 0.08);
      g.add(door, lockPlate, handle, pipe, valve);
      animatedProp = valve;
    } else if (spec.visual === "judge_gavel") {
      // Mahogany judicial bench + crimson runner + animated wooden gavel striking block
      const bench = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.65, 1.02, 0.72)), trackMat(new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.42 })));
      bench.position.set(0, 0.51, 0);
      const trim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.55, 0.06, 0.04)), trackMat(new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.25, metalness: 0.88 })));
      trim.position.set(0, 0.88, 0.37);
      const block = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.16, 0.06, 18)), woodMat);
      block.position.set(0.28, 1.05, 0.06);
      const gavelPivot = new THREE.Group();
      gavelPivot.position.set(0.0, 1.18, 0.06);
      const handle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.022, 0.024, 0.36, 10)), woodMat);
      handle.rotation.z = Math.PI / 2;
      handle.position.set(0.14, 0, 0);
      const head = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 0.16, 14)), trackMat(new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.35 })));
      head.position.set(0.28, 0, 0);
      gavelPivot.add(handle, head);
      g.add(bench, trim, block, gavelPivot);
      animatedProp = gavelPivot;
    } else if (spec.visual === "police_podium") {
      // Navy 110 tactical command podium + dual CCTV screens + pulsing red/blue police lightbar
      const navyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.36, metalness: 0.25 }));
      const podium = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.48, 0.96, 0.72)), navyMat);
      podium.position.set(0, 0.48, 0);
      const monitor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.12, 0.52, 0.05)), trackMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8 })));
      monitor.position.set(0, 1.24, -0.14);
      const barBlue = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.12, 0.14)), trackMat(new THREE.MeshBasicMaterial({ color: 0x2563eb })));
      barBlue.position.set(-0.22, 1.58, -0.14);
      const barRed = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.12, 0.14)), trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 })));
      barRed.position.set(0.22, 1.58, -0.14);
      g.add(podium, monitor, barBlue, barRed);
      animatedProp = monitor;
      glowProp = barBlue;
    } else if (spec.visual === "recycle_scale") {
      // Electronic platform scale + cardboard bale + blue & green sorting bins
      const scaleBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.86, 0.12, 0.72)), steelMat);
      scaleBase.position.set(-0.35, 0.06, 0);
      const scalePost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 1.08, 10)), steelMat);
      scalePost.position.set(-0.72, 0.58, -0.28);
      const readout = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.18, 0.06)), trackMat(new THREE.MeshBasicMaterial({ color: 0x22c55e })));
      readout.position.set(-0.72, 1.16, -0.26);
      const cardboard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.62, 0.46, 0.52)), trackMat(new THREE.MeshStandardMaterial({ color: 0xb4824c, roughness: 0.82 })));
      cardboard.position.set(-0.35, 0.35, 0);
      const binBlue = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.52, 0.78, 0.48)), trackMat(new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.55 })));
      binBlue.position.set(0.45, 0.39, 0);
      g.add(scaleBase, scalePost, readout, cardboard, binBlue);
      animatedProp = cardboard;
      glowProp = readout;
    } else if (spec.visual === "ebike_lift") {
      // Hydraulic e-bike repair stand + scooter wheel/frame + red tool chest
      const lift = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.55, 0.22, 0.72)), darkMat);
      lift.position.set(-0.15, 0.11, 0);
      const wheel1 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.24, 0.07, 10, 20)), darkMat);
      wheel1.position.set(-0.58, 0.46, 0);
      const wheel2 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.24, 0.07, 10, 20)), darkMat);
      wheel2.position.set(0.26, 0.46, 0);
      const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 0.34, 0.32)), trackMat(new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.28, metalness: 0.45 })));
      body.position.set(-0.16, 0.68, 0);
      const toolbox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.76, 0.46)), trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.4 })));
      toolbox.position.set(0.92, 0.38, -0.10);
      g.add(lift, wheel1, wheel2, body, toolbox);
      animatedProp = wheel2;
    } else if (spec.visual === "milk_tea_bar") {
      // Stainless tea bar + yellow perfume-lemon bowl + animated cocktail shaker + boba sealer
      const counter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.62, 0.88, 0.76)), steelMat);
      counter.position.set(0, 0.44, 0);
      const lemonPile = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.20, 14, 10)), trackMat(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 })));
      lemonPile.scale.set(1.2, 0.65, 1.0);
      lemonPile.position.set(-0.46, 0.96, 0.05);
      const shaker = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.048, 0.28, 14)), steelMat);
      shaker.position.set(0.02, 1.04, 0.06);
      const sealer = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.34, 0.48, 0.34)), trackMat(new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.35 })));
      sealer.position.set(0.52, 1.12, -0.04);
      const sealerLed = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.06, 0.04)), trackMat(new THREE.MeshBasicMaterial({ color: 0x4ade80 })));
      sealerLed.position.set(0.52, 1.28, 0.14);
      g.add(counter, lemonPile, shaker, sealer, sealerLed);
      animatedProp = shaker;
      glowProp = sealerLed;
    } else if (spec.visual === "pet_groom_table") {
      // Pet grooming table + chrome leash arm + cute stylized pet silhouette + bowls
      const table = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.25, 0.78, 0.74)), trackMat(new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.45 })));
      table.position.set(0, 0.39, 0);
      const arm = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.72, 10)), steelMat);
      arm.position.set(-0.54, 1.12, 0);
      const petBody = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.22, 14, 12)), trackMat(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.72 })));
      petBody.scale.set(1.25, 0.85, 0.85);
      petBody.position.set(0.0, 0.96, 0);
      const petHead = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.14, 14, 10)), trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.7 })));
      petHead.position.set(0.24, 1.12, 0);
      const bowl = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.12, 0.14, 0.07, 14)), trackMat(new THREE.MeshStandardMaterial({ color: 0xec4899, roughness: 0.35 })));
      bowl.position.set(-0.34, 0.82, 0.20);
      g.add(table, arm, petBody, petHead, bowl);
      animatedProp = petHead;
    } else if (spec.visual === "customs_xray") {
      // Border customs X-ray baggage conveyor tunnel + glowing green scan arch + suitcase
      const belt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 0.14, 0.76)), darkMat);
      belt.position.set(0, 0.68, 0);
      const tunnel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 0.88, 0.84)), steelMat);
      tunnel.position.set(0, 1.12, 0);
      const scanLed = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.98, 0.08, 0.88)), trackMat(new THREE.MeshBasicMaterial({ color: 0x22c55e })));
      scanLed.position.set(0, 1.54, 0);
      const suitcase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.32, 0.34)), trackMat(new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.38 })));
      suitcase.position.set(-0.72, 0.91, 0);
      g.add(belt, tunnel, scanLed, suitcase);
      animatedProp = suitcase;
      glowProp = scanLed;
    } else if (spec.visual === "music_stage") {
      // Busker mic stand + acoustic guitar body + amplifier cube + warm stage light
      const amp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.56, 0.36)), darkMat);
      amp.position.set(-0.56, 0.28, -0.18);
      const micStand = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.02, 0.025, 1.52, 10)), steelMat);
      micStand.position.set(0, 0.76, 0);
      const micHead = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.05, 12, 10)), steelMat);
      micHead.position.set(0, 1.54, 0.04);
      const guitar = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.24, 14, 12)), woodMat);
      guitar.scale.set(0.85, 1.35, 0.35);
      guitar.position.set(0.52, 0.48, -0.10);
      const spot = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.52, 0.68, 28)), trackMat(new THREE.MeshBasicMaterial({ color: 0xfbbf24, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })));
      spot.rotation.x = -Math.PI / 2;
      spot.position.set(0, 0.04, 0);
      g.add(amp, micStand, micHead, guitar, spot);
      animatedProp = guitar;
      glowProp = spot;
    } else {
      // Glowing 3D street delivery beacon pillar
      const ring = new THREE.Mesh(trackGeo(new THREE.RingGeometry(1.1, 1.55, 32)), trackMat(new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(0, 0.08, 0);
      const pillar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.85, 1.1, 14, 20, 1, true)), trackMat(new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })));
      pillar.position.set(0, 7.0, 0);
      g.add(ring, pillar);
      animatedProp = ring;
      glowProp = pillar;
    }

    // Visual Empire Tier Upgrades on the 3D station itself!
    if (spec.visual !== "beacon") {
      if (tierInfo.tier >= 2) {
        // Lv.2+ Glowing Neon Shop Signboard mounted above the stall/station
        const signBar = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(1.85, 0.26, 0.08)),
          trackMat(new THREE.MeshBasicMaterial({ color: tierInfo.tier >= 4 ? 0xfbbf24 : 0x2dd4bf })),
        );
        signBar.position.set(0, 2.58, -0.35);
        g.add(signBar);
      }
      if (tierInfo.tier >= 3) {
        // Lv.3+ Hired Staff Helper silhouette standing beside the workstation
        const helperBody = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 1.18, 14)),
          trackMat(new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.55 })),
        );
        helperBody.position.set(1.15, 0.59, -0.18);
        const helperHead = new THREE.Mesh(
          trackGeo(new THREE.SphereGeometry(0.14, 14, 12)),
          trackMat(new THREE.MeshStandardMaterial({ color: 0xf1c79d, roughness: 0.6 })),
        );
        helperHead.position.set(1.15, 1.34, -0.18);
        g.add(helperBody, helperHead);
      }
    }

    root.add(g);
    stationGroup = g;
    targetPos = { x: anchor.x, z: anchor.z };
  };

  return {
    get active() {
      return activeCareer !== null;
    },
    start(careerId, playerPos, playerYaw, opts) {
      const meta = CAREER_META[careerId];
      if (!meta) {
        return { ok: false, toast: `未知职业：${careerId}` };
      }
      if (opts?.indoors && !meta.allowIndoors) {
        return { ok: false, toast: `${meta.title} 需要室外街道场地，请先走出室内再开工！` };
      }
      activeCareer = careerId;
      step = 0;
      perfectCount = 0;
      stallEarnedYuan = 0;
      needlePhase = 0;
      needle = 0.5;
      sweetCenter = 0.5;
      animKick = 0;
      elapsed = 0;
      activeIndoors = Boolean(opts?.indoors);
      lastBeaconDistM = undefined;
      const tierInfo = getCareerTierInfo(careerId, empireTiers);

      if (meta.visual === "beacon") {
        const dist = 78 + Math.random() * 38;
        const ang = playerYaw + (Math.random() - 0.5) * 0.9;
        const tx = playerPos.x - Math.sin(ang) * dist;
        const tz = playerPos.z - Math.cos(ang) * dist;
        lastBeaconDistM = Math.round(dist);
        spawnStationMesh(careerId, { x: tx, z: tz }, 0);
        return { ok: true, toast: `${meta.title}（${tierInfo.label}）已接单！沿 3D 导航光带前往 ${Math.round(dist)}m 外的发光坐标点！` };
      }

      const sx = playerPos.x - Math.sin(playerYaw) * 1.95;
      const sz = playerPos.z - Math.cos(playerYaw) * 1.95;
      spawnStationMesh(careerId, { x: sx, z: sz }, playerYaw + Math.PI);

      // Schedule Chengguan patrol for roadside street stalls (Lv.1 high frequency, Lv.2+ fixed shop rarely checked)
      if (meta.isStreetStall && !activeIndoors && tierInfo.tier === 1) {
        chengguanSpawnAt = 8 + Math.random() * 6;
      } else {
        chengguanSpawnAt = Infinity;
      }

      return { ok: true, toast: `${meta.title}（${tierInfo.label}）开张！${meta.hint}` };
    },
    triggerAction() {
      if (!activeCareer) return { handled: false };
      const meta = CAREER_META[activeCareer];
      if (meta.visual === "beacon") return { handled: false };
      const tierInfo = getCareerTierInfo(activeCareer, empireTiers);
      // Lv.3+ hired staff widens the sweet-spot zone by +25%!
      const effectiveSweet = meta.sweetHalf * (tierInfo.tier >= 3 ? 1.25 : 1.0);
      const inSweet = Math.abs(needle - sweetCenter) <= effectiveSweet;
      if (inSweet) perfectCount += 1;
      animKick = 1.0;
      step += 1;
      sweetCenter = 0.28 + Math.random() * 0.44;

      if (meta.isStreetStall) {
        const stepPay = Math.round((meta.baseReward / meta.stages.length) * (inSweet ? 1.35 : 0.9) * tierInfo.mult);
        stallEarnedYuan += stepPay;
      }

      if (step >= meta.stages.length) {
        const ratio = perfectCount / meta.stages.length;
        const rating: "S" | "A" | "B" = ratio >= 0.9 ? "S" : ratio >= 0.5 ? "A" : "B";
        const mult = (rating === "S" ? 1.55 : rating === "A" ? 1.2 : 0.85) * tierInfo.mult;
        const rewardYuan = Math.round(meta.baseReward * mult) + tierInfo.passiveBonus;
        const xpGain = rating === "S" ? 45 : rating === "A" ? 30 : 18;
        const title = meta.title;
        activeCareer = null;
        clearStation();
        return {
          handled: true,
          finished: true,
          rewardYuan,
          xpGain,
          rating,
          toast: `🏆 ${title} 完成！评级【${rating}】· ${tierInfo.label} · 收入 +¥${rewardYuan}${tierInfo.passiveBonus > 0 ? `（含分店分红 ¥${tierInfo.passiveBonus}）` : ""}`,
        };
      }
      return {
        handled: true,
        finished: false,
        toast: inSweet
          ? `✨ 精准命中！进入 ${meta.stages[step]}`
          : `👌 稳健过关！进入 ${meta.stages[step]}`,
      };
    },
    packUpAndEvade() {
      if (!activeCareer) return { handled: false };
      const meta = CAREER_META[activeCareer];
      const saved = Math.max(0, stallEarnedYuan);
      const wasAlert = chengguanAlert;
      activeCareer = null;
      clearStation();
      return {
        handled: true,
        finished: true,
        rewardYuan: saved,
        toast: wasAlert
          ? `🏃 极限收摊成功甩开城管！保住全部营业额 +¥${saved}（零罚款！）`
          : `🛒 已收起【${meta.title}】，结算营业额 +¥${saved}`,
      };
    },
    upgradeTier(careerId, currentMoney) {
      const cur = getCareerTierInfo(careerId, empireTiers);
      if (!cur.upgradeCost) {
        return { ok: false, cost: 0, newTier: cur, toast: "🏆 已达最高阶「湾区连锁分店」，畅享 2.8× 收益与自动分红！" };
      }
      if (currentMoney < cur.upgradeCost) {
        return { ok: false, cost: 0, newTier: cur, toast: `升级「${cur.nextLabel}」还差 ¥${cur.upgradeCost - currentMoney}` };
      }
      const nextTier = (cur.tier + 1) as 2 | 3 | 4;
      empireTiers = { ...empireTiers, [careerId]: nextTier };
      saveCareerEmpireTiers(empireTiers);
      const updated = getCareerTierInfo(careerId, empireTiers);
      return {
        ok: true,
        cost: cur.upgradeCost,
        newTier: updated,
        toast: `🎉 产业升级成功！解锁【${updated.label}】（收益 ×${updated.mult.toFixed(2)} · 分店分红 +¥${updated.passiveBonus}）`,
      };
    },
    cancel() {
      activeCareer = null;
      clearStation();
    },
    update(dt, playerPos) {
      if (!activeCareer) return null;
      elapsed += dt;
      const meta = CAREER_META[activeCareer];
      const tierInfo = getCareerTierInfo(activeCareer, empireTiers);
      if (animKick > 0) animKick = Math.max(0, animKick - dt * 3.2);

      // Chengguan Patrol spawn & approach for Lv.1 roadside stalls
      if (meta.isStreetStall && !activeIndoors && targetPos) {
        if (!chengguanGroup && elapsed >= chengguanSpawnAt) {
          spawnChengguanPatrol(targetPos);
        }
        if (chengguanGroup && chengguanPos) {
          const dx = targetPos.x - chengguanPos.x;
          const dz = targetPos.z - chengguanPos.z;
          const dist = Math.hypot(dx, dz);
          chengguanDistM = Math.round(dist);
          if (dist > 4.2) {
            const speed = 4.6;
            chengguanPos.x += (dx / dist) * speed * dt;
            chengguanPos.z += (dz / dist) * speed * dt;
            chengguanGroup.position.set(chengguanPos.x, groundAt(chengguanPos.x, chengguanPos.z), chengguanPos.z);
            chengguanGroup.rotation.y = Math.atan2(dx, dz);
          } else {
            // Caught by Chengguan before packing up!
            const fine = 120;
            activeCareer = null;
            clearStation();
            return {
              handled: true,
              finished: true,
              fineYuan: fine,
              toast: `🚨 没来得及收摊被城管查处！占道经营罚款 -¥${fine}（升级 Lv.2 固定档口即可合法经营！）`,
            };
          }
        }
      }

      if (meta.visual === "beacon" && targetPos) {
        const dist = Math.hypot(targetPos.x - playerPos.x, targetPos.z - playerPos.z);
        lastBeaconDistM = Math.round(dist);
        needle = Math.max(0.15, 1 - elapsed / 75);
        if (animatedProp) {
          animatedProp.rotation.z += dt * 1.4;
          const s = 1 + Math.sin(elapsed * 5) * 0.08;
          animatedProp.scale.set(s, s, 1);
        }
        if (dist <= 4.5) {
          const rating: "S" | "A" | "B" = needle >= 0.72 ? "S" : needle >= 0.45 ? "A" : "B";
          const rewardYuan = Math.round(meta.baseReward * (rating === "S" ? 1.6 : rating === "A" ? 1.25 : 0.9) * tierInfo.mult) + tierInfo.passiveBonus;
          const title = meta.title;
          activeCareer = null;
          lastBeaconDistM = undefined;
          clearStation();
          return {
            handled: true,
            finished: true,
            rewardYuan,
            xpGain: rating === "S" ? 42 : 28,
            rating,
            toast: `🏆 ${title} 准时完成！评级【${rating}】· ${tierInfo.label} · 收入 +¥${rewardYuan}`,
          };
        }
        return null;
      }

      needlePhase += dt * meta.speed * (1 + step * 0.14);
      needle = 0.5 + Math.sin(needlePhase * Math.PI) * 0.46;

      if (animatedProp) {
        if (meta.visual === "wok" || meta.visual === "stall_fried_noodle") {
          animatedProp.position.y = 0.94 + Math.sin(animKick * Math.PI) * 0.24;
          animatedProp.rotation.x = -Math.sin(animKick * Math.PI) * 0.42;
        } else if (meta.visual === "stall_bbq") {
          animatedProp.rotation.z = Math.sin(animKick * Math.PI) * Math.PI;
        } else if (meta.visual === "aed") {
          const pulse = 1 + Math.sin(needlePhase * Math.PI * 2) * 0.12 + animKick * 0.25;
          animatedProp.scale.set(pulse, pulse, 1);
        } else if (meta.visual === "drone_pad") {
          animatedProp.position.y = 0.95 + Math.sin(elapsed * 3.5) * 0.14 + animKick * 0.25;
          animatedProp.rotation.y += dt * 1.2;
        } else if (meta.visual === "wooden_dummy") {
          animatedProp.rotation.z = Math.sin(animKick * Math.PI * 2) * 0.14;
        } else if (meta.visual === "barber_chair") {
          animatedProp.rotation.y += dt * 2.6;
        } else if (meta.visual === "judge_gavel") {
          animatedProp.rotation.z = -Math.sin(animKick * Math.PI) * 0.65;
        } else if (meta.visual === "milk_tea_bar") {
          animatedProp.position.y = 1.04 + Math.sin(elapsed * 9) * 0.06 + animKick * 0.18;
          animatedProp.rotation.z = Math.sin(elapsed * 9) * 0.25;
        } else if (meta.visual === "locksmith_door" || meta.visual === "ebike_lift") {
          animatedProp.rotation.z += dt * (1.2 + animKick * 6.0);
        } else if (meta.visual === "customs_xray") {
          animatedProp.position.x = -0.72 + ((elapsed * 0.45) % 1.44);
        }
      }
      if (glowProp && (meta.visual === "wok" || meta.visual === "stall_fried_noodle" || meta.visual === "livestream" || meta.visual === "police_podium" || meta.visual === "customs_xray" || meta.visual === "music_stage")) {
        const pulse = 0.85 + Math.sin(elapsed * 8) * 0.15 + animKick * 0.45;
        glowProp.scale.setScalar(pulse);
      }
      return null;
    },
    snapshot() {
      const defaultTier = EMPIRE_TIERS[0]!;
      if (!activeCareer) {
        return {
          active: false,
          careerId: null,
          title: "",
          stageLabel: "",
          step: 0,
          totalSteps: 0,
          needle: 0.5,
          sweetMin: 0.35,
          sweetMax: 0.65,
          perfectCount: 0,
          hint: "",
          isStreetStall: false,
          chengguanAlert: false,
          chengguanDistM: 999,
          stallEarnedYuan: 0,
          tierInfo: defaultTier,
          allowIndoors: false,
        };
      }
      const meta = CAREER_META[activeCareer];
      const tierInfo = getCareerTierInfo(activeCareer, empireTiers);
      const effectiveSweet = meta.sweetHalf * (tierInfo.tier >= 3 ? 1.25 : 1.0);
      return {
        active: true,
        careerId: activeCareer,
        title: meta.title,
        stageLabel: meta.stages[Math.min(step, meta.stages.length - 1)] ?? "",
        step: step + 1,
        totalSteps: meta.stages.length,
        needle,
        sweetMin: Math.max(0.05, sweetCenter - effectiveSweet),
        sweetMax: Math.min(0.95, sweetCenter + effectiveSweet),
        perfectCount,
        distanceM: targetPos && meta.visual === "beacon" ? lastBeaconDistM : undefined,
        hint: meta.hint,
        isStreetStall: Boolean(meta.isStreetStall),
        chengguanAlert,
        chengguanDistM,
        stallEarnedYuan,
        tierInfo,
        allowIndoors: Boolean(meta.allowIndoors),
      };
    },
    getActiveWaypoint() {
      if (!activeCareer || !targetPos) return null;
      return { x: targetPos.x, z: targetPos.z, label: CAREER_META[activeCareer].title };
    },
    dispose() {
      clearStation();
      scene.remove(root);
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
    },
  };
}
