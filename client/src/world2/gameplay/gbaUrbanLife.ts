/**
 * GTA 6 / Sleeping Dogs / Lagos Life — Greater Bay Area Urban Life Ecosystem
 *
 * Covers the full spectrum of a living subtropical bay metropolis across all 11 GBA cities:
 *   1. 12 Bay Area Life Paths ("湾区十二种人生" — Career & Identity Switching):
 *      Players can switch or experience any of 12 iconic Greater Bay Area identities at any time
 *      from their Phone / Life Hub or by interacting with profession mentors on the street:
 *        - 🚔 湾区特警 / 治安巡警 (Police / Sleeping Dogs Vigilante Patrol)
 *        - 🥋 岭南武馆宗师 (Wing Chun / Hung Ga Martial Arts Sifu — Sparring & Lion Dance)
 *        - 🩺 三甲医院急诊主任 (Chief ER Physician — Medical Rescue & Triage)
 *        - 💻 南山/科学城硬核创业者 (Tech Founder / AI Architect)
 *        - 🍲 米其林粤菜大厨 / 烧腊主理人 (Cantonese Culinary Master / Dai Pai Dong King)
 *        - 📱 跨境直播带货顶流 (GBA Livestream & Influencer Star)
 *        - 🎬 港风电影导演 / 制片人 (HK & GBA Action Film Director)
 *        - ⛵ 维港/深圳湾游艇船长 (Yacht & Cross-Bay Ferry Captain)
 *        - 🛵 极限同城王牌骑手 (Ace Delivery & Street Courier)
 *        - 🏛️ 非遗文旅策展人 (Intangible Heritage & 3D Cultural Curator)
 *        - 📈 中环/珠江新城跨境投行合伙人 (Cross-Border FinTech & Quant Partner)
 *        - 🎸 大湾区独立乐队主唱 (Livehouse Indie Band Frontperson)
 *   2. High-Definition, High-Fidelity Venues (高清晰度、高还原度场地):
 *      - Coastal Beach & Waterfront Boardwalk Life (canvas-textured parasols, wooden boardwalk deck,
 *        lifeguard watchtowers, surfboard racks, neon coconut bar)
 *      - Lingnan Martial Arts & Lion Dance Dojo Plaza (咏春木人桩 Wing Chun wooden dummies,
 *        梅花桩 Lion Dance high poles, weapon racks, martial banner)
 *      - Police Patrol & Emergency Triage Outposts (flashing red/blue lightbars, barrier cones, triage tent)
 *      - Night Dai Pai Dong & Street Food Canopies (high-res canvas neon signs, warm string lights,
 *        red folding tables, steaming woks)
 *   3. People & Dynamic Street Encounters (人 · 事):
 *      - Diverse professions on the street (Police officers, Doctors, Chefs, Martial Artists,
 *        Couriers, Tech Founders, Buskers, Influencers).
 *      - Interactive encounters including Sleeping-Dogs-style Wing Chun Sparring, Police Crime-Stop
 *        Patrol, Emergency Roadside Medical Aid, Livestream Interviews, and Midnight Dai Pai Dong Feasts!
 */

import * as THREE from "three";
import type { SliceCity, SliceGreenArea, SliceRoad } from "../cityData";
import { mixamoBone, type CharacterActor, type CharacterRig } from "./character";
import { createGLTFLoader } from "./modelLoader";

/**
 * Weapon GLB map. `muzzle` is the barrel-tip point in model space (+Z forward, +Y up),
 * verified against each GLB's measured bounding box (accessor min/max).
 * `grip` is the grip-center point in model space: character.ts snaps the
 * `firearm-aim-socket` origin to the RightHand palm every frame, so the gun group is
 * shifted by -grip*scale to seat the grip itself in the palm. The model origin is NOT
 * at the grip (shotgun origin sits ~15cm ahead of its grip; pistol/taser ~3cm above it).
 * `scale` rescales an out-of-scale model (RPG-7 GLB is 1.70m long; the real launcher is
 * 0.95m) and is applied to the whole gun group so muzzle/optic/laser stay consistent.
 */
const WEAPON_GLB_MAP: Partial<Record<GbaWeaponId, { url: string; muzzle: [number, number, number]; scale?: number; grip?: [number, number, number]; dual?: boolean }>> = {
  pistol_9mm: { url: "./models/weapons/pistol-glock.glb", muzzle: [0, 0.072, 0.20], grip: [0, -0.03, 0.01] },
  smg_mp5: { url: "./models/weapons/smg-mp5.glb", muzzle: [0, 0.070, 0.50], grip: [0, -0.03, -0.02] },
  shotgun_m870: { url: "./models/weapons/shotgun-m870.glb", muzzle: [0, 0.078, 0.76], grip: [0, -0.02, -0.15] },
  minigun_m134: { url: "./models/weapons/minigun-m134.glb", muzzle: [0, 0.045, 0.91] },
  rpg_7: { url: "./models/weapons/rpg7-launcher.glb", muzzle: [0, 0.085, 0.95], scale: 0.56, grip: [0, -0.02, 0.05] },
  butterfly_swords: { url: "./models/weapons/butterfly-sword.glb", muzzle: [0, 0.0, 0.46], dual: true },
  tactical_baton: { url: "./models/weapons/tactical-baton.glb", muzzle: [0, 0.0, 0.58] },
  taser_gun: { url: "./models/weapons/taser-gun.glb", muzzle: [0, 0.062, 0.20], grip: [0, -0.025, 0.01] },
  grenade_he: { url: "./models/weapons/grenade-he.glb", muzzle: [0, 0.04, 0.05] },
  dragon_staff: { url: "./models/weapons/dragon-staff.glb", muzzle: [0, 0.0, 1.26] },
};
const weaponGlbCache = new Map<string, Promise<THREE.Group | null>>();
function loadWeaponGlbTemplate(url: string): Promise<THREE.Group | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  const existing = weaponGlbCache.get(url);
  if (existing) return existing;
  const loader = createGLTFLoader();
  const promise = loader.loadAsync(url).then((gltf) => {
    const root = new THREE.Group();
    gltf.scene.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = false;
        child.receiveShadow = false;
      }
    });
    root.add(gltf.scene);
    return root;
  }).catch(() => null);
  weaponGlbCache.set(url, promise);
  return promise;
}

export interface BayLifePath {
  id: string;
  emoji: string;
  title: string;
  cityOrigin: string;
  tagline: string;
  dailyAction: string;
  shiftPay: number;
  moodBonus: number;
  energyCost: number;
  outcomeToast: string;
  perks: string[];
  /** 4-tier industry progression titles from rookie -> industry tycoon (行业大佬). */
  ranks?: readonly [string, string, string, string];
}

export interface GbaTradeGood {
  id: string;
  emoji: string;
  name: string;
  hub: string;
  basePrice: number;
  minPrice: number;
  maxPrice: number;
  unit: string;
}

export const GBA_TRADE_GOODS: readonly GbaTradeGood[] = [
  { id: "shuibei_gold", emoji: "🪙", name: "罗湖水贝足金999", hub: "深圳水贝", basePrice: 585, minPrice: 520, maxPrice: 685, unit: "克" },
  { id: "hqb_shanzhai", emoji: "📱", name: "华强北爆款杂牌机/主板", hub: "深圳华强北 · 东莞", basePrice: 260, minPrice: 145, maxPrice: 440, unit: "台" },
  { id: "hk_daigou_box", emoji: "🛍️", name: "尖沙咀限量美妆/潮鞋箱", hub: "香港尖沙咀 · 罗湖口岸", basePrice: 420, minPrice: 280, maxPrice: 690, unit: "箱" },
  { id: "hqb_gpu", emoji: "🎮", name: "华强北二手 RTX 旗舰显卡", hub: "赛格广场一米柜台", basePrice: 1280, minPrice: 820, maxPrice: 1980, unit: "张" },
];

export function careerRankFor(path: BayLifePath, xp: number): { level: number; title: string; mult: number; nextXp: number | null } {
  const titles = path.ranks ?? (["入行新人", "熟手骨干", "档口/团队老板", "湾区行业大佬"] as const);
  if (xp >= 10) return { level: 4, title: titles[3], mult: 2.4, nextXp: null };
  if (xp >= 5) return { level: 3, title: titles[2], mult: 1.7, nextXp: 10 };
  if (xp >= 2) return { level: 2, title: titles[1], mult: 1.3, nextXp: 5 };
  return { level: 1, title: titles[0], mult: 1.0, nextXp: 2 };
}

export const GBA_LIFE_PATHS: readonly BayLifePath[] = [
  {
    id: "police_patrol",
    emoji: "🚔",
    title: "湾区治安特警 / 飞虎巡逻官",
    cityOrigin: "香港西九龙 · 深圳南山",
    tagline: "驾驶闪灯警车巡逻海湾街区，制止街头飙车与扒手，守护十一城平安（致敬《热血无赖》警探线）。",
    dailyAction: "执行街区治安巡逻与突发出警",
    shiftPay: 280,
    moodBonus: 22,
    energyCost: 18,
    outcomeToast: "🚔 完成一轮高危街区巡逻，成功震慑飞车党并协助市民！获得警务津贴 ¥280 · 心情 +22",
    perks: ["街头制暴正义加成", "红蓝警灯巡逻哨岗", "全城治安声望"],
  },
  {
    id: "kungfu_sifu",
    emoji: "🥋",
    title: "岭南咏春 / 洪拳武馆宗师",
    cityOrigin: "佛山祖庙 · 香港油麻地",
    tagline: "在街头木人桩与梅花桩锤炼寸劲，与各路武林高手点到为止切磋功夫，传承高桩醒狮。",
    dailyAction: "木人桩演武与武馆切磋授徒",
    shiftPay: 240,
    moodBonus: 28,
    energyCost: 20,
    outcomeToast: "🥋 木人桩连消带打行云流水，与武馆师兄弟切磋获胜！收得束脩 ¥240 · 心情 +28",
    perks: ["咏春寸劲切磋连招", "高桩醒狮采青特技", "强健体魄低精力消耗"],
  },
  {
    id: "er_doctor",
    emoji: "🩺",
    title: "三甲医院急诊主任医师",
    cityOrigin: "广州中山医 · 深圳港大医院",
    tagline: "在急诊室与街头医疗点争分夺秒，处理突发中暑、运动创伤与夜间急症。",
    dailyAction: "坐诊三甲急诊与街头医疗巡诊",
    shiftPay: 340,
    moodBonus: 24,
    energyCost: 22,
    outcomeToast: "🩺 成功处置三例急诊病患并完成街头急救科普！获得主任诊金 ¥340 · 心情 +24",
    perks: ["街头突发急救专长", "全城医院诊所绿色通道", "高额专家诊金"],
  },
  {
    id: "tech_founder",
    emoji: "💻",
    title: "南山科技园 AI 独角兽创始人",
    cityOrigin: "深圳高新园 · 东莞松山湖",
    tagline: "白天在甲级写字楼调优具身智能大模型，晚上在华强北与创投路演敲定千万级融资。",
    dailyAction: "主持 AI 产品路演与硬核研发冲刺",
    shiftPay: 420,
    moodBonus: 20,
    energyCost: 26,
    outcomeToast: "💻 新一代三维城市数字孪生引擎路演大获成功！获得天使分红 ¥420 · 心情 +20",
    perks: ["科技写字楼高额分红", "无人机与智能载具视野", "创业路演爆发收益"],
  },
  {
    id: "cantonese_chef",
    emoji: "🍲",
    title: "粤菜黑珍珠主厨 / 大排档镬气王",
    cityOrigin: "顺德大良 · 广州西关",
    tagline: "早上主理茶楼虾饺烧鹅明档，深夜化身大排档砂锅粥与避风塘炒蟹掌勺人。",
    dailyAction: "掌勺早茶明档与深夜猛火大排档",
    shiftPay: 260,
    moodBonus: 30,
    energyCost: 16,
    outcomeToast: "🍲 猛火快炒镬气冲天，食客排队长达百米！今日餐饮纯利 ¥260 · 饱腹全满 · 心情 +30",
    perks: ["烹饪自动回满饱腹", "夜市大排档双倍营收", "顺德粤菜非遗名厨声望"],
  },
  {
    id: "film_director",
    emoji: "🎬",
    title: "港风警匪动作片导演",
    cityOrigin: "香港中环 · 江门长堤影视街",
    tagline: "在骑楼老街、天台与维港码头架起摇臂机位，指导飞车追逐与天台对手戏。",
    dailyAction: "实景街区勘景与动作戏现场执导",
    shiftPay: 320,
    moodBonus: 26,
    energyCost: 20,
    outcomeToast: "🎬 『Cut！这条天台长镜头太绝了！』完成重头戏实景拍摄，片酬入账 ¥320 · 心情 +26",
    perks: ["电影级画幅镜头美感", "11城古街天台取景加成", "群演与明星互动"],
  },
  {
    id: "livestream_star",
    emoji: "📱",
    title: "大湾区百万粉文旅探店主播",
    cityOrigin: "深圳欢乐港湾 · 澳门大三巴",
    tagline: "带着补光灯走遍11城骑楼夜市、摩天观景台与海滨栈道，把湾区烟火气直播给全国观众。",
    dailyAction: "开启全景机位街头直播与好物带货",
    shiftPay: 290,
    moodBonus: 25,
    energyCost: 16,
    outcomeToast: "📱 直播间同时在线破十万，非遗手信秒空！带货佣金与打赏到账 ¥290 · 心情 +25",
    perks: ["360° 景点打卡额外打赏", "街头随时开播互动", "超高人气粉丝偶遇"],
  },
  {
    id: "yacht_captain",
    emoji: "⛵",
    title: "伶仃洋游艇船长 / 跨海领航员",
    cityOrigin: "珠海情侣路 · 香港维多利亚港",
    tagline: "掌舵豪华游艇与高速客船穿梭港珠澳大桥、维港与大小梅沙海湾，追逐海上金色晚霞。",
    dailyAction: "执航跨海观光游艇与日落海钓航次",
    shiftPay: 310,
    moodBonus: 27,
    energyCost: 18,
    outcomeToast: "⛵ 伴随伶仃洋落日晚霞平安靠泊码头，VIP包船小费与航次收入 ¥310 · 心情 +27",
    perks: ["海岸码头与渡轮行家", "海风疗愈高心情回复", "海湾全景领航"],
  },
  {
    id: "quant_partner",
    emoji: "📈",
    title: "跨境金融投行合伙人",
    cityOrigin: "香港中环 IFC · 深圳福田 CBD",
    tagline: "穿梭深港双城摩天大楼与云端酒廊，把脉全球市场脉搏，享受天际线顶层人生。",
    dailyAction: "跨境并购敲钟与云端酒廊路演",
    shiftPay: 460,
    moodBonus: 18,
    energyCost: 25,
    outcomeToast: "📈 跨境科技并购案顺利交割，投行绩效奖金到账 ¥460 · 心情 +18",
    perks: ["全湾区最高单班薪酬", "摩天楼顶直升机通勤范儿", "五星酒店礼宾优待"],
  },
  {
    id: "heritage_curator",
    emoji: "🏛️",
    title: "岭南非遗与数字文旅策展人",
    cityOrigin: "惠州西湖 · 肇庆宋城墙 · 中山石岐",
    tagline: "用 Muse + Blender 实景三维技术活化古城墙、碉楼与古塔，策划国潮非遗艺术节。",
    dailyAction: "主持古建三维数字化与非遗特展",
    shiftPay: 270,
    moodBonus: 28,
    energyCost: 15,
    outcomeToast: "🏛️ 11城古建三维数字特展引爆口碑，获文旅基金奖励 ¥270 · 心情 +28",
    perks: ["全11城地标导览专家", "文化场馆高心情加成", "非遗工坊特权"],
    ranks: ["文博实习生", "数字策展人", "非遗工坊主理人", "岭南文旅宗师"],
  },
  {
    id: "coder_nanshan",
    emoji: "👨‍💻",
    title: "南山科技园程序员 / 全栈架构师",
    cityOrigin: "深圳高新园 · 腾讯/百度/金蝶周边",
    tagline: "白天在科技园写代码、修 P0 线上故障、重构高并发架构，晚上拿年终奖与股票期权冲向技术大佬。",
    dailyAction: "上线核心版本并解决 P0 故障",
    shiftPay: 360,
    moodBonus: 18,
    energyCost: 22,
    outcomeToast: "👨‍💻 核心版本零故障灰度上线，获绩效奖金与期权激励 ¥360 · 心情 +18",
    perks: ["高新园高薪稳定产出", "晋升架构师/CTO 翻倍分红", "免费夜宵与打车报销"],
    ranks: ["初级 CRUD 码农", "高级全栈工程师", "首席系统架构师", "湾区互联网 CTO 大佬"],
  },
  {
    id: "hqb_repair_tycoon",
    emoji: "🔧",
    title: "华强北电子维修 / 杂牌机教父（莞城人生线）",
    cityOrigin: "深圳华强北 · 东莞长安",
    tagline: "从赛格一米柜台飞线修主板、攒杂牌机与华强北耳机起步，一路开贴片厂、做白牌出海，逆袭成消费电子行业大佬！",
    dailyAction: "一米柜台飞线修主板 & 组装爆款杂牌机",
    shiftPay: 330,
    moodBonus: 24,
    energyCost: 20,
    outcomeToast: "🔧 妙手飞线修好 5 块旗舰主板并出一批爆款杂牌机，纯利入账 ¥330 · 心情 +24",
    perks: ["华强北/东莞供应链暴利", "倒卖杂牌机与二手显卡专精", "从学徒逆袭百亿电子大佬"],
    ranks: ["一米柜台学徒", "主板飞线大神", "杂牌机贴片厂老板", "百亿消费电子教父"],
  },
  {
    id: "hk_daigou",
    emoji: "🛍️",
    title: "深港跨境代购 / 买手供应链大王",
    cityOrigin: "香港尖沙咀 · 罗湖/福田口岸",
    tagline: "熟知港岛免税折扣与汇率差，拖着行李箱经口岸扫货美妆、潮鞋与限量手办，做成跨城买手帝国。",
    dailyAction: "深港跨境扫货与口岸免税差价套利",
    shiftPay: 310,
    moodBonus: 25,
    energyCost: 19,
    outcomeToast: "🛍️ 尖沙咀限定款扫货秒清，跨境代购佣金与汇率差纯赚 ¥310 · 心情 +25",
    perks: ["深港口岸通关达人", "限量潮品高溢价套利", "自带跨境买手团渠道"],
    ranks: ["口岸散客代购", "金牌港货买手", "跨境保税仓主理人", "深港买手帝国大佬"],
  },
  {
    id: "shuibei_gold",
    emoji: "🪙",
    title: "罗湖水贝黄金操盘手 / 珠宝大亨",
    cityOrigin: "深圳罗湖水贝国际珠宝交易中心",
    tagline: "扎根全国最大黄金珠宝集散地水贝，紧盯国际金价波动低吸高抛、按克加工古法足金，闷声发大财。",
    dailyAction: "水贝按克拿货加工古法金 & 盯盘套利",
    shiftPay: 390,
    moodBonus: 21,
    energyCost: 18,
    outcomeToast: "🪙 精准踩中金价波段出货 30 克古法足金，工费+差价落袋 ¥390 · 心情 +21",
    perks: ["水贝黄金批发源头价", "抗通胀高额现金流", "珠宝展厅大客户人脉"],
    ranks: ["水贝看盘学徒", "古法金加工档主", "黄金批发展厅老板", "湾区黄金珠宝巨鳄"],
  },
  {
    id: "dongguan_factory",
    emoji: "🏭",
    title: "莞城精密制造厂长 / 跨境出海大佬",
    cityOrigin: "东莞松山湖 · 惠州仲恺",
    tagline: "从两台注塑机和小作坊代工起家，接下大湾区新能源与智能硬件大单，升级黑灯工厂成为实业大佬。",
    dailyAction: "盯产线良率 & 签下跨境大单",
    shiftPay: 370,
    moodBonus: 22,
    energyCost: 22,
    outcomeToast: "🏭 首批 2000 套智能硬件零缺陷出货，工厂尾款到账 ¥370 · 心情 +22",
    perks: ["莞惠产业链实业根基", "大宗订单爆发利润", "晋升实业集团董事长"],
    ranks: ["车间产线技工", "贴片小厂厂长", "精密智造总经理", "湾区实业集团大佬"],
  },
  {
    id: "gba_courier_king",
    emoji: "🛵",
    title: "湾区单王骑手 / 同城配送站点老板",
    cityOrigin: "深圳福田 · 广州天河 · 全11城",
    tagline: "骑着电动车穿梭写字楼与城中村，熟悉每一条近道，暴雨天单价翻倍狂飙，最终承包片区配送站点。",
    dailyAction: "高峰期连抢 6 单极速送达",
    shiftPay: 250,
    moodBonus: 20,
    energyCost: 17,
    outcomeToast: "🛵 零超时完成午高峰 6 连单，获单王冲单奖励 ¥250 · 心情 +20",
    perks: ["全城小巷极速路线", "雨天配送费暴涨", "逆袭承包同城物流站"],
    ranks: ["新人众包骑手", "商圈午高峰单王", "片区配送站站长", "湾区同城物流大佬"],
  },
  {
    id: "night_market_boss",
    emoji: "🍢",
    title: "城中村夜宵大排档老板 / 餐饮连锁大亨",
    cityOrigin: "深圳白石洲 · 广州上下九 · 潮汕",
    tagline: "从城中村一辆手推车隆江猪脚饭、炭火烧烤做起，做出排队两小时的潮汕牛肉火锅连锁品牌。",
    dailyAction: "城中村夜宵摊爆单翻台",
    shiftPay: 280,
    moodBonus: 29,
    energyCost: 18,
    outcomeToast: "🍢 炭火生蚝与潮汕牛肉锅座无虚席！今晚大排档纯利 ¥280 · 饱腹恢复 · 心情 +29",
    perks: ["城中村烟火人气王", "收摊自带免费夜宵", "从路边摊开成湾区连锁"],
    ranks: ["城中村手推车摊主", "夜宵大排档老板", "网红火锅品牌主理", "岭南餐饮连锁大亨"],
  },
  {
    id: "real_estate_mogul",
    emoji: "🏢",
    title: "城中村包租公 / 湾区商业地产大佬",
    cityOrigin: "深圳岗厦 · 广州猎德 · 珠海横琴",
    tagline: "拎着一串钥匙收租抄水电表起步，改造青年精装公寓，最终拿下甲级写字楼整层成为地产传奇。",
    dailyAction: "巡楼收租与精装公寓资产运营",
    shiftPay: 440,
    moodBonus: 26,
    energyCost: 14,
    outcomeToast: "🏢 本期整栋精装公寓租金顺利入账 ¥440 · 低耗精力 · 心情 +26",
    perks: ["超低精力消耗躺赚", "全城样板房资产视野", "湾区顶级包租大佬"],
    ranks: ["合租二房东", "握手楼整栋房东", "精装长租公寓老板", "湾区商业地产巨鳄"],
  },
  {
    id: "sanhe_dashen",
    emoji: "🍜",
    title: "龙华三和大神 / 日结游侠",
    cityOrigin: "深圳龙华景乐新村 · 三和人才市场",
    tagline: "『做一天阔以玩三天！』早上蹲日结大巴进厂打螺丝，收工喝两块大水吃挂逼面，网吧通宵，一路逆袭成龙华劳务派遣大佬。",
    dailyAction: "抢龙华高价日结单（现结日薪）",
    shiftPay: 190,
    moodBonus: 32,
    energyCost: 14,
    outcomeToast: "🍜 干完一天日结现结 ¥190！买瓶大水吃碗清汤面，网吧开黑爽玩三天 · 心情 +32",
    perks: ["极低精力消耗日结现结", "网吧/挂逼面超高心情回复", "终极逆袭龙华劳务大佬"],
    ranks: ["海信大水新人", "三和日结老油条", "景乐包夜战神", "龙华劳务派遣大佬"],
  },
  {
    id: "unemployed_renter",
    emoji: "🛌",
    title: "城中村出租房待业青年 / 超级个体",
    cityOrigin: "深圳白石洲/西丽 · 广州车陂城中村",
    tagline: "蜗居城中村握手楼单间海投简历、吃拼好饭，白天逛公园图书馆免费吹空调，晚上接副业私单/做独立产品，熬过空窗期逆袭翻身！",
    dailyAction: "出租房海投简历 & 接副业私单回血",
    shiftPay: 165,
    moodBonus: 22,
    energyCost: 12,
    outcomeToast: "🛌 熬夜交完一单外包私活并收到大厂面试邀约！回血 ¥165 · 房租稳了 · 心情 +22",
    perks: ["最低精力消耗宅家苟住", "图书馆/公园零成本续命", "独立开发/副业爆发逆袭"],
    ranks: ["海投已读不回", "城中村副业自救", "独立接单回血", "湾区超级个体大佬"],
  },
  {
    id: "gba_student",
    emoji: "🎓",
    title: "湾区高校大学生 / 研究生",
    cityOrigin: "深圳大学 · 港大 · 中山大学 · 澳大",
    tagline: "在荔园、康乐园或港大百年校园赶早八、泡图书馆写论文、接家教兼职、参加创新创业大赛拿国奖。",
    dailyAction: "泡图书馆刷绩点 & 接高薪家教/实习",
    shiftPay: 145,
    moodBonus: 28,
    energyCost: 14,
    outcomeToast: "🎓 高数与课题答辩双双拿优，顺带完成两小时家教兼职！入账 ¥145 · 青春满满 · 心情 +28",
    perks: ["校园低消费高心情", "奖学金与名企校招直通", "跨城高校学术交流"],
    ranks: ["大一早八萌新", "奖学金卷王学霸", "顶会论文研究生", "湾区青年科创之星"],
  },
  {
    id: "gba_researcher",
    emoji: "🔬",
    title: "大湾区实验室科研人员 / 首席科学家",
    cityOrigin: "东莞松山湖材料实验室 · 深圳鹏城实验室 · 港科大",
    tagline: "在散裂中子源、芯片实验室与具身智能研究所攻克卡脖子技术，发 Nature/Science 顶刊并转化科研专利。",
    dailyAction: "推进前沿实验攻关 & 申报科研专利",
    shiftPay: 410,
    moodBonus: 24,
    energyCost: 23,
    outcomeToast: "🔬 新一代固态电池/AI 芯片实验数据突破纪录！获科研专项津贴 ¥410 · 心情 +24",
    perks: ["高额政府科研补贴", "专利转化爆发收益", "深港河套科研双城通行"],
    ranks: ["在读科研助理", "博士后研究员", "重点实验室 PI", "湾区院士级首席科学家"],
  },
  {
    id: "civil_servant",
    emoji: "🏛️",
    title: "大湾区公务员 / 政务规划专员",
    cityOrigin: "深圳市民中心 · 广州珠江新城 · 珠海横琴",
    tagline: "从基层街道办网格员与政务大厅窗口起步，统筹深港融合、民生实事与智慧城市规划，造福湾区千万市民。",
    dailyAction: "主持湾区跨城民生调研与政务审批",
    shiftPay: 300,
    moodBonus: 23,
    energyCost: 17,
    outcomeToast: "🏛️ 顺利落地深港跨境民生便利新政，市民好评如潮！获得职务薪资 ¥300 · 心情 +23",
    perks: ["五险一金稳健高福利", "全城政务大厅与公共设施优待", "城市治理高声望"],
    ranks: ["街道办科员", "区政务中心股长", "湾区协同发展处长", "都市圈总规划专员"],
  },
  {
    id: "nurse_medic",
    emoji: "👩‍⚕️",
    title: "三甲医院急诊护师 / 社区全科医护",
    cityOrigin: "深圳港大医院 · 广州省医 · 香港玛丽医院",
    tagline: "穿行在急诊抢救室、社区社康中心与急救车之间，细致照护每一位市民，是城市最温暖的白衣天使。",
    dailyAction: "完成三甲急诊护理与社区健康巡诊",
    shiftPay: 275,
    moodBonus: 27,
    energyCost: 20,
    outcomeToast: "👩‍⚕️ 圆满完成高强度夜班护理，收到患者手写感谢信！获得绩效津贴 ¥275 · 心情 +27",
    perks: ["自带回血急救专长", "全城医院零挂号费", "极高市民好感度"],
    ranks: ["规培轮转护士", "三甲主管护师", "急诊科护士长", "湾区护理学科带头人"],
  },
  {
    id: "gba_teacher",
    emoji: "📚",
    title: "湾区名校教师 / 大学教授",
    cityOrigin: "深圳中学 · 广州华师附中 · 香港中文大学",
    tagline: "站上三尺讲台春风化雨，带学生冲刺竞赛金牌、批改作业、指导毕业论文，桃李满大湾区。",
    dailyAction: "主讲精品公开课 & 辅导学生竞赛",
    shiftPay: 295,
    moodBonus: 29,
    energyCost: 17,
    outcomeToast: "📚 公开课掌声不断，所带学生斩获湾区科创一等奖！获课时与教学奖 ¥295 · 心情 +29",
    perks: ["寒暑假高心情加成", "校园与图书馆专属增益", "桃李满天下高声望"],
    ranks: ["见习青年教师", "重点中学骨干名师", "特级教研组长", "湾区高校终身教授"],
  },
  {
    id: "hk_barrister",
    emoji: "⚖️",
    title: "香港中环大律师 / 跨境商事大状",
    cityOrigin: "香港中环律政中心 · 前海深港国际法务区",
    tagline: "戴上假发长袍出庭高等法院，精研普通法与大湾区跨境商事仲裁，是港剧里最飒的律政精英。",
    dailyAction: "出庭中环高院辩护 & 处理跨境并购合约",
    shiftPay: 480,
    moodBonus: 20,
    energyCost: 24,
    outcomeToast: "⚖️ 庭审结案陈词字字珠玑，成功赢下跨境商事大案！律师费入账 ¥480 · 心情 +20",
    perks: ["全湾区顶级专业时薪", "法院与警署豁免减罚", "深港双执业大状声望"],
    ranks: ["实习事务律师", "中环执业大状", "律所高级合伙人", "香港资深大律师 SC"],
  },
  {
    id: "macau_dealer",
    emoji: "🎰",
    title: "澳门金光大道荷官 / 综合度假村高管",
    cityOrigin: "澳门路氹金光大道 · 新葡京 · 威尼斯人",
    tagline: "在璀璨水晶灯下的澳门综合度假村精准发牌、接待全球 VIP，一路晋升至大型文旅度假村运营高管。",
    dailyAction: "执掌 VIP 贵宾厅运营与国际文旅接待",
    shiftPay: 380,
    moodBonus: 24,
    energyCost: 19,
    outcomeToast: "🎰 今晚金光大道贵宾厅满座，专业服务获赞无数！薪资+小费入账 ¥380 · 心情 +24",
    perks: ["澳门五星度假村高额小费", "葡式美食与夜景高心情", "跨国文旅管理履历"],
    ranks: ["见习发牌员", "贵宾厅金牌荷官", "度假村区域经理", "澳门综合度假村总裁"],
  },
  {
    id: "macau_bakery",
    emoji: "🥧",
    title: "澳门手信老字号 / 葡挞非遗饼家",
    cityOrigin: "澳门官也街 · 大三巴手信街",
    tagline: "凌晨四点烤出焦糖酥脆的葡式蛋挞、杏仁饼与猪扒包，香气飘满官也街，把老字号开遍大湾区。",
    dailyAction: "现烤焦糖葡挞 & 炭烧杏仁饼爆卖",
    shiftPay: 270,
    moodBonus: 31,
    energyCost: 16,
    outcomeToast: "🥧 刚出炉的 300 盒焦糖葡挞与杏仁饼半小时售罄！纯利 ¥270 · 饱腹恢复 · 心情 +31",
    perks: ["自带热腾腾葡挞回饱腹", "官也街超高游客人气", "老字号连锁扩张收益"],
    ranks: ["饼房揉面学徒", "葡挞烘焙主厨", "官也街老字号掌柜", "港澳手信非遗大王"],
  },
  {
    id: "hk_bus_captain",
    emoji: "🚌",
    title: "香港双层巴士车长 / 跨境巴士队长",
    cityOrigin: "香港弥敦道 · 港珠澳大桥穿梭线",
    tagline: "稳稳驾驶红色双层大巴穿行弥敦道霓虹与跨海大桥，见证早晚高峰的香江百态与城市温度。",
    dailyAction: "执驾双层观光巴士穿越维港与大桥",
    shiftPay: 265,
    moodBonus: 25,
    energyCost: 16,
    outcomeToast: "🚌 零延误安全跑完港珠澳跨海班次，乘客纷纷道谢！车长津贴 ¥265 · 心情 +25",
    perks: ["大型载具驾驶稳如泰山", "全城公交地铁免费乘", "港岛/大桥全线熟路"],
    ranks: ["见习巴士车长", "弥敦道金牌车长", "港珠澳金巴车队长", "跨境客运集团总调度"],
  },
  {
    id: "gba_modern_farmer",
    emoji: "🌾",
    title: "岭南现代新农人 / 荔枝陈皮庄园主",
    cityOrigin: "江门新会陈皮村 · 惠州罗浮山 · 肇庆高要",
    tagline: "扎根广袤岭南山水田园，种植新会大红柑陈皮、罗浮山桂味荔枝与高要罗氏沼虾，用无人机+电商把乡土好物卖向全球！",
    dailyAction: "无人机巡园采摘荔枝/晒制新会陈皮",
    shiftPay: 290,
    moodBonus: 33,
    energyCost: 18,
    outcomeToast: "🌾 新会老陈皮与现摘荔枝冷链发往深港秒空！农庄纯利 ¥290 · 田园治愈 · 心情 +33",
    perks: ["全职业最高田园心情治愈", "无人机智慧农业加成", "新会陈皮/荔枝高溢价电商"],
    ranks: ["返乡种地新农人", "百亩荔枝/柑橘果农", "岭南生态农庄主", "湾区现代农业集团大佬"],
  },
  {
    id: "sf_express_courier",
    emoji: "📦",
    title: "顺丰 / 同城快递小哥 · 物流网点老板",
    cityOrigin: "深圳宝安分拨中心 · 广州白云 · 全11城",
    tagline: "开着电动三轮与厢式配送车走遍写字楼与社区驿站，双十一派件破千零投诉，一路承包加盟网点当老板。",
    dailyAction: "写字楼与社区极速揽收派件",
    shiftPay: 265,
    moodBonus: 21,
    energyCost: 18,
    outcomeToast: "📦 全天派件+揽收 180 单零差评，签下科技园大客户月结协议！入账 ¥265 · 心情 +21",
    perks: ["全城写字楼与小区熟门熟路", "大促爆单额外派件提成", "晋升承包片区快递网点"],
    ranks: ["新人派件小哥", "金牌揽收专员", "片区快递驿站老板", "湾区智慧物流加盟大佬"],
  },
  {
    id: "ridehail_driver",
    emoji: "🚕",
    title: "新能源网约车老司机 / 车队租赁老板",
    cityOrigin: "深圳宝安机场 · 广州南站 · 珠海拱北",
    tagline: "开着纯电轿跑穿梭机场、高铁站与深夜科技园，听遍湾区打工人百态故事，攒钱买车组车队当租车行大佬。",
    dailyAction: "机场/科技园高峰连单 + 跨城顺风大单",
    shiftPay: 295,
    moodBonus: 23,
    energyCost: 18,
    outcomeToast: "🚕 接到宝安机场往福田 CBD 豪华大单 + 乘客五星好评！流水纯利 ¥295 · 心情 +23",
    perks: ["800V 超充站电费超低", "雨天/深夜溢价流水翻倍", "全城地标活地图 + 车队扩张"],
    ranks: ["租车跑单新手", "五星口碑老司机", "跨城专车车队长", "湾区新能源租车行大佬"],
  },
  {
    id: "interior_designer",
    emoji: "🏗️",
    title: "湾区室内设计师 / 别墅主创（联动 home-designer）",
    cityOrigin: "深圳华侨城 OCT · 广州琶洲 · 香港中环",
    tagline: "承接大湾区豪宅、网红咖啡馆与度假别墅全案设计，用三维实景方案一次过审，拿设计费买下自己的海景别墅！",
    dailyAction: "交付 3D 别墅全案设计 & 现场软装验收",
    shiftPay: 430,
    moodBonus: 28,
    energyCost: 20,
    outcomeToast: "🏗️ 客户走进 3D 实景样板房当场拍板签约！设计尾款入账 ¥430 · 心情 +28",
    perks: ["直通 25 套 3D PBR 样板房", "豪宅全案超高设计费", "晋升湾区知名设计事务所主理"],
    ranks: ["CAD 绘图助理", "全案室内设计师", "豪宅设计总监", "湾区建筑空间设计大师"],
  },
  {
    id: "drone_pilot",
    emoji: "🤖",
    title: "低空经济无人机飞手 / 灯光秀总控",
    cityOrigin: "深圳南山大疆天空之城 · 人才公园",
    tagline: "执飞美团低空外卖航线、摩天楼外墙巡检与深圳湾千架无人机编队灯光秀，站在大湾区低空经济风口。",
    dailyAction: "执飞低空物流航线 & 编排千架无人机秀",
    shiftPay: 350,
    moodBonus: 27,
    energyCost: 17,
    outcomeToast: "🤖 千架无人机在深圳湾夜空拼出巨龙与『大湾区』字样引爆全网！演出费 ¥350 · 心情 +27",
    perks: ["低空经济高薪蓝海", "航拍上帝视角专属浪漫", "节庆灯光秀额外大单"],
    ranks: ["CAAC 持证飞手", "低空物流机长", "千架编队主控师", "湾区低空科技独角兽大佬"],
  },
  {
    id: "foreign_trade",
    emoji: "🚢",
    title: "盐田港外贸货代 / 跨境独立站大佬",
    cityOrigin: "深圳盐田港 · 蛇口港 · 广州南沙港",
    tagline: "紧盯欧美黑五与海运集装箱运价，把莞惠佛山源头好货发往全球港口，打造年销过亿的出海 DTC 品牌。",
    dailyAction: "盐田港整柜报关出海 & 独立站爆单",
    shiftPay: 395,
    moodBonus: 22,
    energyCost: 21,
    outcomeToast: "🚢 欧美黑五独立站单日爆单，三个高柜顺利装船出港！净利润 ¥395 · 心情 +22",
    perks: ["全球最大港口群供应链", "汇率结汇高额利润", "打造出海全球化品牌"],
    ranks: ["外贸跟单业务员", "跨境独立站操盘手", "盐田港货代老板", "百亿跨境出海集团大佬"],
  },
  {
    id: "bay_fisherman",
    emoji: "🐟",
    title: "南澳 / 珠海渔民 & 海鲜码头拍卖行主",
    cityOrigin: "深圳大鹏南澳 · 珠海香洲港 · 惠州双月湾",
    tagline: "清晨驾船驶出伶仃洋捕捞野生石斑与大对虾，回盐田海鲜街与码头开档拍卖，吹着海风数钞票。",
    dailyAction: "出海捕捞野生海鲜 & 码头早市竞拍",
    shiftPay: 315,
    moodBonus: 31,
    energyCost: 19,
    outcomeToast: "🐟 一网起获野生东星斑与肥美海胆，海鲜街老板当场高价收走！纯利 ¥315 · 心情 +31",
    perks: ["游艇快艇海上驾轻就熟", "海鲜大餐随时回血回饱腹", "码头冷链水产大亨"],
    ranks: ["近海小艇渔民", "南澳捕捞船长", "海鲜街拍卖档主", "湾区远洋水产集团大佬"],
  },
  {
    id: "firefighter_ems",
    emoji: "🔥",
    title: "119 湾区消防特勤 / 120 急救车长",
    cityOrigin: "深圳南山消防站 · 香港消防处 · 全11城",
    tagline: "闻警即动！驾驶消防车高压水炮扑灭火情、开救护车争分夺秒抢占黄金四分钟，是全城最硬核的逆行英雄。",
    dailyAction: "出动 119/120 紧急救援排险",
    shiftPay: 325,
    moodBonus: 30,
    energyCost: 21,
    outcomeToast: "🔥 成功扑灭商铺险情并安全转移全部群众，获颁城市英雄锦旗！津贴 ¥325 · 心情 +30",
    perks: ["全城最高市民敬意与声望", "火场抗伤减伤加成", "随时召唤 119/120 支援"],
    ranks: ["见习消防战斗员", "特勤班救援尖兵", "湾区消防中队长", "十一城应急救援总指挥"],
  },
  {
    id: "cantopop_busker",
    emoji: "🎸",
    title: "粤语 Livehouse 乐队主唱 / 深圳湾驻唱",
    cityOrigin: "深圳湾日落草坪 · 广州太古仓 · 香港中环码头",
    tagline: "抱着木吉他在海风与落日余晖里唱响《海阔天空》与《富士山下》，万人大合唱点亮手机星海。",
    dailyAction: "海滨日落路演 & Livehouse 专场演出",
    shiftPay: 255,
    moodBonus: 36,
    energyCost: 15,
    outcomeToast: "🎸 深圳湾日落草坪千人合唱《海阔天空》！打赏与演出分成 ¥255 · 心情 +36",
    perks: ["全职业最高心情治愈 +36", "街头路演自带粉丝围观", "巡演红馆/春茧体育场梦想"],
    ranks: ["地铁口弹唱新人", "深圳湾人气主唱", "湾区 Livehouse 巡演乐队", "红馆万人演唱会天后/天王"],
  },
  {
    id: "pet_cafe_owner",
    emoji: "🐱",
    title: "湾区网红猫咖主理人 / 宠物洗护店主",
    cityOrigin: "深圳南头古城 · 广州东山口 · 珠海北山",
    tagline: "在文艺老街开一家满屋布偶猫与柯基的治愈系宠物馆，兼营宠物美容寄养，每天被毛孩子包围。",
    dailyAction: "经营网红猫咖 & 宠物 SPA 美容",
    shiftPay: 270,
    moodBonus: 34,
    energyCost: 14,
    outcomeToast: "🐱 周末猫咖全天满座，12 只毛孩子洗护预约排到下周！纯利 ¥270 · 心情 +34",
    perks: ["超低耗精力高治愈体验", "街头撸猫撸狗双倍好感", "湾区连锁宠物品牌主理"],
    ranks: ["宠物美容学徒", "社区洗护店主", "东山口网红猫咖主理", "湾区高端宠物连锁大亨"],
  },
];

export interface GbaClimateEvent {
  id: "sunny" | "typhoon8" | "dragonboat_rain" | "humid_south";
  emoji: string;
  name: string;
  desc: string;
  deliveryMult: number;
  moodDelta: number;
}

export const GBA_CLIMATE_EVENTS: readonly GbaClimateEvent[] = [
  { id: "sunny", emoji: "🌤️", name: "湾区晴好微风", desc: "能见度极佳，海滨骑行、游艇出海与拍片最佳天气。", deliveryMult: 1.0, moodDelta: 5 },
  { id: "typhoon8", emoji: "🌀", name: "悬挂 8 号风球（台风来袭）", desc: "全城停工停课、海浪翻涌、外卖/网约车单价暴涨 ×2.5！", deliveryMult: 2.5, moodDelta: -4 },
  { id: "dragonboat_rain", emoji: "🌧️", name: "广东龙舟水特大暴雨", desc: "倾盆大雨连绵，打车与跑单溢价 ×1.8，适合躲进咖啡馆/商场。", deliveryMult: 1.8, moodDelta: -2 },
  { id: "humid_south", emoji: "🌫️", name: "岭南回南天（墙壁冒水）", desc: "空气湿度 98%，除湿机与热姜茶畅销，室内待着最舒服。", deliveryMult: 1.2, moodDelta: -1 },
];

export interface GbaPropertyTier {
  id: "village_room" | "nanshan_apt" | "glass_villa" | "resort_villa";
  emoji: string;
  name: string;
  price: number;
  desc: string;
  layout: "apartment" | "styleNordic" | "villaGlass" | "villaResort";
  w: number;
  d: number;
  h: number;
}

export const GBA_PROPERTY_TIERS: readonly GbaPropertyTier[] = [
  { id: "village_room", emoji: "🏠", name: "城中村握手楼单间（起始租房）", price: 0, desc: "白石洲/西丽合租单间 · 梦开始的地方", layout: "apartment", w: 11.5, d: 9.8, h: 3.2 },
  { id: "nanshan_apt", emoji: "❄️", name: "南山北欧轻奢精装公寓", price: 3200, desc: "拎包入住精装大一居 · 告别城中村", layout: "styleNordic", w: 12.0, d: 10.0, h: 3.3 },
  { id: "glass_villa", emoji: "🏛️", name: "通透玻璃幕墙海景别墅（home-designer 同款）", price: 12800, desc: "胡桃木挑檐 · 独立书房与轻奢大厅", layout: "villaGlass", w: 14.5, d: 11.5, h: 4.2 },
  { id: "resort_villa", emoji: "🏡", name: "大湾区顶级度假泳池别墅（终极豪宅）", price: 28800, desc: "岛台酒柜 · 主卧套房 · 人生巅峰", layout: "villaResort", w: 14.5, d: 11.5, h: 4.0 },
];

export const GBA_RANDOM_ENCOUNTERS = [
  { emoji: "💘", title: "莲花山相亲角奇遇", cash: 0, mood: 32, toast: "💘 在莲花山相亲角偶遇聊得超投缘的湾区同龄人，一起去深圳湾看了日落并互加微信！心情 +32" },
  { emoji: "🤝", title: "偶遇科技园大佬晨跑", cash: 500, mood: 24, toast: "🤝 深圳湾绿道晨跑偶遇大厂高管，聊起 AI 与三维城市直接拿到内推伯乐奖 +¥500 · 心情 +24" },
  { emoji: "🎁", title: "华强北盲盒淘到稀缺神卡", cash: 680, mood: 28, toast: "🎁 在赛格一米柜台花小钱淘到成色极新的旗舰显卡，转手净赚 +¥680 · 心情 +28" },
  { emoji: "🎬", title: "维港港片剧组拉你客串", cash: 360, mood: 30, toast: "🎬 路过港风老街被导演一眼相中客串警匪片特约演员，一条过关领盒饭+片酬 +¥360 · 心情 +30" },
  { emoji: "🀄", title: "城中村棋牌室血战广东麻将", cash: 240, mood: 26, toast: "🀄 连胡三把清一色十三幺！牌友直呼雀神降临，赢回茶水彩头 +¥240 · 心情 +26" },
  { emoji: "🧧", title: "迎春花市 & 珠江赛龙舟盛会", cash: 288, mood: 35, toast: "🧧 逛迎春花市买年桔桃花、看大沙河赛龙舟，抢到湾区文旅锦鲤红包 +¥288 · 心情 +35" },
] as const;

export interface StreetEncounter {
  id: string;
  title: string;
  category:
    | "kungfu_spar"
    | "police_patrol"
    | "medical_aid"
    | "busker"
    | "livestream"
    | "car_trouble"
    | "night_stall"
    | "film_shoot";
  npcName: string;
  npcProfession: string;
  bubble: string;
  actionLabel: string;
  rewardMoney: number;
  rewardMood: number;
  toastResult: string;
  x: number;
  z: number;
  completed: boolean;
}

const ENCOUNTER_TEMPLATES: ReadonlyArray<Omit<StreetEncounter, "id" | "x" | "z" | "completed">> = [
  {
    title: "岭南武馆街头木人桩切磋",
    category: "kungfu_spar",
    npcName: "叶师傅 (咏春拳馆教头)",
    npcProfession: "武术宗师",
    bubble: "🥋 正在木人桩前演练摊膀伏手：『后生仔，骨架不错！来搭手切磋三招咏春寸劲，点到为止！』",
    actionLabel: "🥋 抱拳切磋三招咏春功夫",
    rewardMoney: 130,
    rewardMood: 28,
    toastResult: "🥋 摊手、日字冲拳一气呵成！叶师傅抚掌大笑：『好俊的身手！』获武馆彩头 ¥130 · 心情 +28",
  },
  {
    title: "治安铁骑联合拦截扒手",
    category: "police_patrol",
    npcName: "阿Sir 陈警官 (西九龙/南山巡警)",
    npcProfession: "特警巡逻官",
    bubble: "🚔 按住对讲机急呼：『前面那个抢手机的黄牛往街角跑了！热心市民帮我堵住右侧通道！』",
    actionLabel: "🚔 飞身卡位协助阿Sir擒获扒手",
    rewardMoney: 180,
    rewardMood: 25,
    toastResult: "🚔 一记干净利落的过肩擒拿配合阿Sir当场控制嫌疑人！获见义勇为奖金 ¥180 · 心情 +25",
  },
  {
    title: "三甲急诊医生街头急救协助",
    category: "medical_aid",
    npcName: "林主任 (三甲急诊科医师)",
    npcProfession: "急诊科医生",
    bubble: "🩺 正打开急救箱处置中暑路人：『快！帮我从旁边自动售货机递一瓶冰电解质水并撑开遮阳伞！』",
    actionLabel: "🩺 递送冰水协助林医生完成急救",
    rewardMoney: 110,
    rewardMood: 26,
    toastResult: "🩺 中暑跑者顺利恢复意识，林主任向你竖起大拇指！获急救公益补贴 ¥110 · 心情 +26",
  },
  {
    title: "港风动作大片街头实景拍摄",
    category: "film_shoot",
    npcName: "杜导 (湾区电影制片人)",
    npcProfession: "电影导演",
    bubble: "🎬 坐在监视器前喊话：『特约群演临时堵车没到！你气质超正，来客串一个街头特工回眸镜头！』",
    actionLabel: "🎬 走进机位客串港风特工镜头",
    rewardMoney: 160,
    rewardMood: 24,
    toastResult: "🎬 一条过！杜导当场发了特约演员现金红包 ¥160 · 心情 +24",
  },
  {
    title: "街头独立乐队粤语金曲路演",
    category: "busker",
    npcName: "阿杰 (Livehouse 主唱)",
    npcProfession: "独立音乐人",
    bubble: "🎸 正在弹唱《海阔天空》与《喜欢你》，围观街坊挥舞手机闪光灯大合唱",
    actionLabel: "🎸 接过副麦合唱粤语副歌",
    rewardMoney: 60,
    rewardMood: 30,
    toastResult: "🎸 你的高音引爆整条街区掌声，乐队分了你路演打赏彩头 ¥60 · 心情 +30",
  },
  {
    title: "湾区文旅网红 4K 街拍直播",
    category: "livestream",
    npcName: "CC (百万粉文旅博主)",
    npcProfession: "新媒体主播",
    bubble: "📱 补光灯亮起：『家人们！随机采访一位路过的湾区靓仔/靓女，分享最爱的本地美食！』",
    actionLabel: "📱 接受镜头采访安利湾区美食",
    rewardMoney: 98,
    rewardMood: 20,
    toastResult: "📱 你的妙语连珠冲上同城热搜榜首，获直播间锦鲤红包 ¥98 · 心情 +20",
  },
  {
    title: "新能源跑车路边爆胎救援",
    category: "car_trouble",
    npcName: "张总 (科技园创投合伙人)",
    npcProfession: "科技投资人",
    bubble: "🚗 打着双闪焦急看表：『赶去前海路演，千斤顶卡住了，能搭把手帮我换下备胎吗？』",
    actionLabel: "🚗 撸起袖子帮忙快速换好备胎",
    rewardMoney: 150,
    rewardMood: 18,
    toastResult: "🚗 三分钟换好备胎，张总留下名片并转了感谢红包 ¥150 · 心情 +18",
  },
  {
    title: "深夜大排档猛火砂锅试吃局",
    category: "night_stall",
    npcName: "顺德强哥 (粤菜大排档主厨)",
    npcProfession: "粤菜大厨",
    bubble: "🍲 铁锅火焰窜起半米高：『刚出锅的避风塘炒肉蟹和膏蟹砂锅粥，来评评够不够镬气！』",
    actionLabel: "🍲 品尝招牌猛火宵夜并点评",
    rewardMoney: 70,
    rewardMood: 28,
    toastResult: "🍲 鲜甜滚烫的膏蟹粥下肚，强哥还免单送了试吃品鉴礼金 ¥70 · 心情 +28",
  },
];

function makeHighResSignTexture(title: string, subtitle: string, bgHex: string, accentHex: string): THREE.Texture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 512, 160);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, 500, 148);
    ctx.fillStyle = accentHex;
    ctx.font = "900 44px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(title, 256, 76);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 24px system-ui, -apple-system, sans-serif";
    ctx.fillText(subtitle, 256, 124);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeBoardwalkDeckTexture(): THREE.Texture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const planks = ["#8d6346", "#9c6f4f", "#7f583d", "#93684a"];
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = planks[i % planks.length]!;
      ctx.fillRect(0, i * 16, 256, 15);
      ctx.fillStyle = "#3d281a";
      ctx.fillRect(0, i * 16 + 15, 256, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 3);
  return tex;
}

export type GbaWeaponId =
  | "wing_chun"
  | "pistol_9mm"
  | "smg_mp5"
  | "shotgun_m870"
  | "butterfly_swords"
  | "dragon_staff"
  | "tactical_baton"
  | "taser_gun"
  | "lion_shield"
  | "minigun_m134"
  | "rpg_7"
  | "grenade_he";

export interface GbaWeaponSpec {
  id: GbaWeaponId;
  emoji: string;
  name: string;
  origin: string;
  description: string;
  category: "melee" | "firearm" | "special";
  damage: number;
  magSize?: number;
  fireRateMs?: number;
  pellets?: number;
  reachM: number;
  comboMoves: readonly [string, string, string];
  trailColor: number;
  bonusPay: number;
  bonusMood: number;
}

export const GBA_WEAPONS: readonly GbaWeaponSpec[] = [
  {
    id: "wing_chun",
    emoji: "🥋",
    name: "咏春寸劲拳脚",
    origin: "佛山祖庙 · 咏春宗支",
    description: "中线防御、连消带打，近身短桥寸劲与无影脚三连击。",
    category: "melee",
    damage: 24,
    fireRateMs: 280,
    reachM: 4.5,
    comboMoves: ["第一式：摊手日字连环冲拳", "第二式：沉桥寸劲破防", "第三式：佛山凌空旋风无影脚"],
    trailColor: 0xffbe0b,
    bonusPay: 18,
    bonusMood: 8,
  },
  {
    id: "pistol_9mm",
    emoji: "🔫",
    name: "9mm 战术手枪",
    origin: "GTA / 热血无赖标准配枪",
    description: "高精度半自动手枪，12 发弹匣，支持右键举枪瞄准、左键点射与 R 键换弹。",
    category: "firearm",
    damage: 36,
    magSize: 12,
    fireRateMs: 220,
    pellets: 1,
    reachM: 42,
    comboMoves: ["精准点射", "双发速射", "战术压制射击"],
    trailColor: 0xffd166,
    bonusPay: 26,
    bonusMood: 9,
  },
  {
    id: "smg_mp5",
    emoji: "🔫",
    name: "MP5 战术冲锋枪",
    origin: "香港飞虎队 SDU 制式",
    description: "30 发高射速微冲，极快射速压制中近距离目标，带炙热曳光弹道。",
    category: "firearm",
    damage: 22,
    magSize: 30,
    fireRateMs: 110,
    pellets: 1,
    reachM: 45,
    comboMoves: ["三发点射", "快速连发扫射", "全自动火力压制"],
    trailColor: 0xff9f1c,
    bonusPay: 30,
    bonusMood: 10,
  },
  {
    id: "shotgun_m870",
    emoji: "💥",
    name: "M870 泵动霰弹枪",
    origin: "重火力近战清场装备",
    description: "每次发射 5 颗扇形扩散弹丸，近距离一枪击飞目标，爆发力极强。",
    category: "firearm",
    damage: 68,
    magSize: 6,
    fireRateMs: 620,
    pellets: 5,
    reachM: 24,
    comboMoves: ["近距散射轰击", "重击破门喷射", "满膛雷霆齐射"],
    trailColor: 0xff4d4f,
    bonusPay: 36,
    bonusMood: 12,
  },
  {
    id: "butterfly_swords",
    emoji: "⚔️",
    name: "咏春八斩双刀",
    origin: "岭南武林秘传刀法",
    description: "精钢锻造护手双短刀，贴身快斩如银蝶穿花，刀锋带寒芒流光。",
    category: "melee",
    damage: 38,
    fireRateMs: 260,
    reachM: 5.5,
    comboMoves: ["第一式：双蝶穿花十字快斩", "第二式：滚手护桥反撩双刃", "第三式：八斩刀罡破浪旋斩"],
    trailColor: 0x00f0ff,
    bonusPay: 28,
    bonusMood: 10,
  },
  {
    id: "dragon_staff",
    emoji: "🥢",
    name: "六点半白蜡龙棍",
    origin: "广东十虎 · 少林南棍",
    description: "两米二韧性白蜡木烫金长棍，枪扎一条线、棍扫一大片，破防范围极广。",
    category: "melee",
    damage: 34,
    fireRateMs: 320,
    reachM: 6.8,
    comboMoves: ["第一式：平山标棍直取中宫", "第二式：流水行云横扫千军", "第三式：六点半崩雷劈山击"],
    trailColor: 0xff6d00,
    bonusPay: 30,
    bonusMood: 11,
  },
  {
    id: "tactical_baton",
    emoji: "🚔",
    name: "PTU 脉冲战术警棍",
    origin: "西九龙冲锋队 · 深圳特警",
    description: "航空钛合金伸缩电弧警棍，自带高频蓝光脉冲震慑飞车党与扒手。",
    category: "melee",
    damage: 32,
    fireRateMs: 260,
    reachM: 5.2,
    comboMoves: ["第一式：战术快拔斜劈锁腕", "第二式：高频电弧脉冲震击", "第三式：飞虎过肩雷霆制服"],
    trailColor: 0x3a86ff,
    bonusPay: 32,
    bonusMood: 10,
  },
  {
    id: "taser_gun",
    emoji: "⚡",
    name: "非致命脉冲眩晕枪",
    origin: "湾区智慧警务装备",
    description: "发射远距离双极电脉冲束与电磁眩晕网，可在 16 米外安全制服嫌犯。",
    category: "special",
    damage: 30,
    magSize: 8,
    fireRateMs: 420,
    pellets: 1,
    reachM: 18,
    comboMoves: ["第一发：激光辅助锁定脉冲束", "第二发：双极高压电弧眩晕网", "第三发：全频EMP超载震荡波"],
    trailColor: 0x72efdd,
    bonusPay: 35,
    bonusMood: 12,
  },
  {
    id: "lion_shield",
    emoji: "🦁",
    name: "非遗瑞狮鎏金铜锣盾",
    origin: "佛山醒狮 · 广府庙会",
    description: "高浮雕红金醒狮盾牌配紫铜开道锣，击打时发出震撼狮吼音波气浪。",
    category: "melee",
    damage: 35,
    fireRateMs: 360,
    reachM: 6.2,
    comboMoves: ["第一式：金锣开道震退八方", "第二式：醒狮采青踏步冲撞", "第三式：岭南瑞狮金光咆哮波"],
    trailColor: 0xff2a55,
    bonusPay: 30,
    bonusMood: 14,
  },
  {
    id: "minigun_m134",
    emoji: "🔥",
    name: "M134 加特林重机枪",
    origin: "GTA6 重火力六管转管机枪",
    description: "120 发弹鼓、70ms 极速射速，六管高速旋转倾泻双束炽热曳光弹幕，压制整条街区。",
    category: "firearm",
    damage: 28,
    magSize: 120,
    fireRateMs: 70,
    pellets: 2,
    reachM: 55,
    comboMoves: ["六管预热齐射", "双束炽热弹幕", "风暴级重火力压制"],
    trailColor: 0xff7b00,
    bonusPay: 45,
    bonusMood: 16,
  },
  {
    id: "rpg_7",
    emoji: "🚀",
    name: "RPG-7 重型火箭筒",
    origin: "GTA6 肩扛式反装甲重武器",
    description: "肩扛式高爆火箭发射器，命中产生 11 米烈焰冲击波并引燃街头大火，瞬间触发 119 消防与特警追击。",
    category: "firearm",
    damage: 145,
    magSize: 1,
    fireRateMs: 1250,
    pellets: 1,
    reachM: 68,
    comboMoves: ["肩扛锁定发射", "高爆破甲火箭弹", "震天烈焰冲击波"],
    trailColor: 0xff3b00,
    bonusPay: 60,
    bonusMood: 18,
  },
  {
    id: "grenade_he",
    emoji: "💣",
    name: "高爆破片手雷",
    origin: "GTA6 战术范围爆破装备",
    description: "投掷后在前方引爆破片与烈焰气浪，覆盖 9 米范围击退并引燃目标，惊散周边人群。",
    category: "special",
    damage: 120,
    magSize: 6,
    fireRateMs: 850,
    pellets: 1,
    reachM: 26,
    comboMoves: ["拉环低抛破片雷", "高抛弧线爆破", "连环震荡清场"],
    trailColor: 0xff5500,
    bonusPay: 48,
    bonusMood: 15,
  },
];

export interface WeaponAmmoState {
  weaponId: GbaWeaponId;
  ammo: number;
  maxAmmo: number;
  reloading: boolean;
}

export interface CombatTargetInput {
  id: string;
  x: number;
  y: number;
  z: number;
  alive: boolean;
}

export interface StrikeResult {
  fired: boolean;
  hitEncounter: StreetEncounter | null;
  hitTargetIds: string[];
  hitPoint: { x: number; y: number; z: number } | null;
  damage: number;
  headshot?: boolean;
  heavy?: boolean;
  moveLabel: string;
  weapon: GbaWeaponSpec;
  comboStep: number;
  ammoState: WeaponAmmoState;
}

export interface GbaUrbanLife {
  setCity(city: SliceCity): void;
  update(dt: number, focus: { x: number; z: number }, hour: number, visible: boolean): void;
  nearestEncounter(pos: { x: number; z: number }, radius?: number): StreetEncounter | null;
  completeEncounter(id: string): StreetEncounter | null;
  getEquippedWeapon(): GbaWeaponSpec;
  getAmmoState(): WeaponAmmoState;
  reloadWeapon(): WeaponAmmoState;
  setEquippedWeapon(id: GbaWeaponId, playerActorGroup?: THREE.Object3D | null): GbaWeaponSpec;
  /** Police arrest: confiscates all firearms & explosives, zeroes their ammo, and strips 3D held weapons. */
  confiscateWeapons(playerActorGroup?: THREE.Object3D | null): number;
  cycleWeapon(playerActorGroup?: THREE.Object3D | null): GbaWeaponSpec;
  spawnBloodBurst(pos: { x: number; y?: number; z: number }, intensity?: number): void;
  spawnHitSparks(pos: { x: number; y?: number; z: number }, color?: number): void;
  triggerKungFuStrike(
    pos: { x: number; y?: number; z: number },
    yaw: number,
    targets?: readonly CombatTargetInput[],
    opts?: { aiming?: boolean; heavy?: boolean },
  ): StrikeResult;
  spawnDodgeDust?(pos: { x: number; y?: number; z: number }): void;
  triggerFireworkShow(pos: { x: number; y?: number; z: number }): void;
  dispose(): void;
}

export function createGbaUrbanLife(
  scene: THREE.Scene,
  initialCity: SliceCity,
  groundAt: (x: number, z: number) => number,
  rigs?: CharacterRig[],
): GbaUrbanLife {
  const root = new THREE.Group();
  root.name = "gta6-gba-urban-life";
  scene.add(root);

  const venueGroup = new THREE.Group();
  venueGroup.name = "gba-venues-and-props";
  root.add(venueGroup);

  const nightMarketGroup = new THREE.Group();
  nightMarketGroup.name = "gba-night-daipaidong";
  root.add(nightMarketGroup);

  const encounterGroup = new THREE.Group();
  encounterGroup.name = "gba-street-encounters";
  root.add(encounterGroup);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = (t: THREE.Texture | null): THREE.Texture | null => {
    if (t) textures.push(t);
    return t;
  };

  // High-detail segmented geometries
  const boxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const cylGeo = trackGeo(new THREE.CylinderGeometry(1, 1, 1, 20));
  const parasolGeo = trackGeo(new THREE.ConeGeometry(1, 0.55, 16, 1, true));
  const sphereGeo = trackGeo(new THREE.SphereGeometry(1, 14, 10));
  const ringGeo = trackGeo(new THREE.RingGeometry(0.95, 1.38, 32));
  ringGeo.rotateX(-Math.PI / 2);

  const deckTex = trackTex(makeBoardwalkDeckTexture());
  const dojoSignTex = trackTex(makeHighResSignTexture("岭南国术醒狮馆", "咏春木人桩 · 高桩醒狮 · 功夫切磋", "#4a1212", "#f6c945"));
  const daipaidongTex = trackTex(makeHighResSignTexture("老字号猛火大排档", "避风塘炒蟹 · 海鲜砂锅粥 · 广式烧腊", "#141e30", "#ff4d6d"));
  const policeSignTex = trackTex(makeHighResSignTexture("湾区警务治安岗亭", "24H 铁骑巡逻 · 见义勇为联防点", "#102542", "#4cc9f0"));

  const deckMat = trackMat(new THREE.MeshStandardMaterial({ map: deckTex, color: 0xc89f7c, roughness: 0.78, side: THREE.DoubleSide }));
  const dojoSignMat = trackMat(new THREE.MeshBasicMaterial({ map: dojoSignTex, color: dojoSignTex ? 0xffffff : 0xf6c945, side: THREE.DoubleSide }));
  const daipaidongSignMat = trackMat(new THREE.MeshBasicMaterial({ map: daipaidongTex, color: daipaidongTex ? 0xffffff : 0xff4d6d, side: THREE.DoubleSide }));
  const policeSignMat = trackMat(new THREE.MeshBasicMaterial({ map: policeSignTex, color: policeSignTex ? 0xffffff : 0x4cc9f0, side: THREE.DoubleSide }));

  const metalMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b4654, roughness: 0.42, metalness: 0.68 }));
  const chromeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd8e2ec, roughness: 0.25, metalness: 0.85 }));
  const lockerMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2b5b84, roughness: 0.42, metalness: 0.38 }));
  const vendingScreenMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x72efdd }));
  const neonPinkMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xff4d6d }));
  const neonAmberMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffbe0b }));
  const neonCyanMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x00e5ff }));
  const sirenRedMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xff1e27 }));
  const sirenBlueMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x1e90ff }));
  const umbrellaMats = [
    trackMat(new THREE.MeshStandardMaterial({ color: 0xff595e, roughness: 0.58, side: THREE.DoubleSide })),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x1982c4, roughness: 0.58, side: THREE.DoubleSide })),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xffca3a, roughness: 0.58, side: THREE.DoubleSide })),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x8ac926, roughness: 0.58, side: THREE.DoubleSide })),
  ];
  const loungerMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf8f5eb, roughness: 0.65 }));
  const woodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x8d5b3c, roughness: 0.72 }));
  const redPlasticMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.55 }));
  const canopyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1d3557, roughness: 0.7, side: THREE.DoubleSide }));

  const encounters: StreetEncounter[] = [];
  const sirenPairs: Array<{ red: THREE.Mesh; blue: THREE.Mesh }> = [];
  const encounterVisuals: Array<{
    encounter: StreetEncounter;
    holder: THREE.Group;
    markerRing: THREE.Mesh;
    actor: CharacterActor | null;
    phase: number;
  }> = [];

  const clearChildren = (grp: THREE.Group) => {
    while (grp.children.length > 0) {
      grp.remove(grp.children[0]!);
    }
  };

  const disposeActors = () => {
    for (const ev of encounterVisuals) {
      ev.actor?.dispose();
    }
    encounterVisuals.length = 0;
    encounters.length = 0;
    sirenPairs.length = 0;
  };

  /** Build a high-detail Wing Chun Wooden Dummy (咏春木人桩) */
  const createWingChunDummy = (x: number, y: number, z: number): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    // Main hardwood trunk + base stand
    const base = new THREE.Mesh(boxGeo, metalMat);
    base.scale.set(1.2, 0.08, 0.9);
    base.position.y = 0.04;
    g.add(base);
    const trunk = new THREE.Mesh(cylGeo, woodMat);
    trunk.scale.set(0.14, 1.65, 0.14);
    trunk.position.y = 0.86;
    g.add(trunk);
    // Two upper arms + one central lower arm + bent leg
    for (const [ax, ay, az, yaw] of [
      [-0.14, 1.32, 0.24, -0.22],
      [0.14, 1.32, 0.24, 0.22],
      [0, 1.06, 0.26, 0],
    ] as const) {
      const arm = new THREE.Mesh(cylGeo, woodMat);
      arm.scale.set(0.035, 0.42, 0.035);
      arm.rotation.x = Math.PI / 2;
      arm.rotation.z = yaw;
      arm.position.set(ax, ay, az);
      g.add(arm);
    }
    const leg = new THREE.Mesh(boxGeo, woodMat);
    leg.scale.set(0.09, 0.42, 0.36);
    leg.position.set(0, 0.42, 0.22);
    g.add(leg);
    return g;
  };

  const buildBeachAndParkVenues = (areas: SliceGreenArea[]) => {
    let beachCount = 0;
    let parkCount = 0;
    for (const area of areas) {
      if (area.footprint.length < 4) continue;
      const ring = area.footprint.slice(0, -1);
      const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
      const cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;

      if (/beach|sand/i.test(area.kind) || /沙滩|海滩|湾/i.test(area.name ?? "")) {
        if (beachCount >= 12) continue;
        beachCount++;
        const by = groundAt(cx, cz);

        // High-resolution timber boardwalk promenade deck + surfboard rack
        const boardwalk = new THREE.Mesh(boxGeo, deckMat);
        boardwalk.scale.set(24, 0.12, 5.2);
        boardwalk.position.set(cx, by + 0.06, cz - 4.2);
        venueGroup.add(boardwalk);

        for (let i = 0; i < 4; i++) {
          const ux = cx + (i - 1.5) * 5.8;
          const uz = cz + (i % 2) * 2.8;
          const uy = groundAt(ux, uz);
          const pole = new THREE.Mesh(cylGeo, chromeMat);
          pole.scale.set(0.045, 2.35, 0.045);
          pole.position.set(ux, uy + 1.18, uz);
          venueGroup.add(pole);

          const shade = new THREE.Mesh(parasolGeo, umbrellaMats[i % umbrellaMats.length]!);
          shade.scale.set(1.95, 1.35, 1.95);
          shade.position.set(ux, uy + 2.32, uz);
          venueGroup.add(shade);

          // Articulated sun lounger with angled backrest & side drink table
          const chairBase = new THREE.Mesh(boxGeo, loungerMat);
          chairBase.scale.set(0.78, 0.22, 1.75);
          chairBase.position.set(ux + 0.9, uy + 0.16, uz);
          venueGroup.add(chairBase);
          const backrest = new THREE.Mesh(boxGeo, loungerMat);
          backrest.scale.set(0.76, 0.55, 0.14);
          backrest.rotation.x = -0.45;
          backrest.position.set(ux + 0.9, uy + 0.44, uz - 0.72);
          venueGroup.add(backrest);
        }

        // High-detail Lifeguard Watchtower with stilted legs, railing & rescue buoy
        const tx = cx - 11.5;
        const tz = cz - 3.8;
        const ty = groundAt(tx, tz);
        for (const [lx, lz] of [
          [-0.9, -0.9],
          [0.9, -0.9],
          [-0.9, 0.9],
          [0.9, 0.9],
        ] as const) {
          const stilt = new THREE.Mesh(cylGeo, woodMat);
          stilt.scale.set(0.09, 2.2, 0.09);
          stilt.position.set(tx + lx, ty + 1.1, tz + lz);
          venueGroup.add(stilt);
        }
        const cabin = new THREE.Mesh(boxGeo, loungerMat);
        cabin.scale.set(2.1, 1.85, 2.1);
        cabin.position.set(tx, ty + 2.95, tz);
        venueGroup.add(cabin);
        const towerRoof = new THREE.Mesh(parasolGeo, umbrellaMats[0]!);
        towerRoof.scale.set(1.85, 1.4, 1.85);
        towerRoof.position.set(tx, ty + 4.18, tz);
        venueGroup.add(towerRoof);
      } else if (/park|garden|recreation_ground|pedestrian_area/i.test(area.kind) && parkCount < 16) {
        parkCount++;
        const py = groundAt(cx, cz);

        // Lingnan Kung Fu & Lion Dance Dojo Corner (武馆木人桩 + 醒狮梅花桩 + 牌匾)
        const dojoPlatform = new THREE.Mesh(boxGeo, deckMat);
        dojoPlatform.scale.set(8.6, 0.14, 6.2);
        dojoPlatform.position.set(cx + 3.5, py + 0.07, cz);
        venueGroup.add(dojoPlatform);

        // 2 Wing Chun Wooden Dummies
        venueGroup.add(createWingChunDummy(cx + 1.2, py + 0.14, cz - 1.6));
        venueGroup.add(createWingChunDummy(cx + 3.4, py + 0.14, cz - 1.6));

        // 5 Lion Dance High Poles (醒狮梅花桩)
        for (let p = 0; p < 5; p++) {
          const poleH = 0.65 + p * 0.18;
          const pole = new THREE.Mesh(cylGeo, redPlasticMat);
          pole.scale.set(0.11, poleH, 0.11);
          pole.position.set(cx + 1.4 + p * 0.95, py + 0.14 + poleH / 2, cz + 1.25);
          venueGroup.add(pole);
          const pad = new THREE.Mesh(cylGeo, chromeMat);
          pad.scale.set(0.28, 0.06, 0.28);
          pad.position.set(cx + 1.4 + p * 0.95, py + 0.14 + poleH + 0.03, cz + 1.25);
          venueGroup.add(pad);
        }

        // Dojo Signboard Arch
        const signPostL = new THREE.Mesh(cylGeo, woodMat);
        signPostL.scale.set(0.1, 3.2, 0.1);
        signPostL.position.set(cx + 1.6, py + 1.6, cz - 2.7);
        const signPostR = new THREE.Mesh(cylGeo, woodMat);
        signPostR.scale.set(0.1, 3.2, 0.1);
        signPostR.position.set(cx + 5.4, py + 1.6, cz - 2.7);
        const signBoard = new THREE.Mesh(boxGeo, dojoSignMat);
        signBoard.scale.set(4.1, 1.15, 0.16);
        signBoard.position.set(cx + 3.5, py + 2.85, cz - 2.7);
        venueGroup.add(signPostL, signPostR, signBoard);
      }
    }
  };

  const buildStreetPropsAndNightStalls = (roads: SliceRoad[]) => {
    let propCount = 0;
    let stallCount = 0;
    let encounterIdx = 0;

    for (let r = 0; r < roads.length; r++) {
      if (propCount >= 28 && stallCount >= 18 && encounterIdx >= 16) break;
      const road = roads[r]!;
      if ((road.layer ?? 0) !== 0 || road.points.length < 2) continue;
      if (r % 4 !== 0 && r % 6 !== 1 && r % 7 !== 2) continue;
      if (!/^(primary|secondary|tertiary|residential|living_street|pedestrian)$/.test(road.kind)) continue;
      if ((road.layer ?? 0) !== 0 || road.bridge) continue;

      const p0 = road.points[0]!;
      const p1 = road.points[Math.min(1, road.points.length - 1)]!;
      const dx = p1[0] - p0[0];
      const dz = p1[1] - p0[1];
      const len = Math.hypot(dx, dz);
      if (len < 24) continue;

      const tx = dx / len;
      const tz = dz / len;
      const nx = -tz;
      const nz = tx;
      const roadHalfW = (road.widthM && road.widthM > 0 ? road.widthM : road.kind === "primary" ? 14 : road.kind === "secondary" ? 10 : 7) * 0.5;
      const curbOff = roadHalfW + 3.2;
      const midX = (p0[0] + p1[0]) / 2 + nx * curbOff;
      const midZ = (p0[1] + p1[1]) / 2 + nz * curbOff;
      // Strict cross-road & multi-lane clearance so NO vending kiosk, parcel locker, police booth,
      // or night-market stall can EVER land on any motor carriageway or zebra crossing!
      let hitsMotorRoad = false;
      for (const mr of roads) {
        if ((mr.layer ?? 0) !== 0 || mr.bridge) continue;
        if (/footway|steps|path|pedestrian|cycleway|bridleway|track|corridor/i.test(mr.kind)) continue;
        const mHalf = (mr.widthM && mr.widthM > 0 ? mr.widthM : mr.kind === "primary" || mr.kind === "trunk" ? 14 : mr.kind === "secondary" ? 10 : 7) * 0.5 + 2.4;
        const mLim2 = mHalf * mHalf;
        for (let k = 1; k < mr.points.length; k++) {
          const a = mr.points[k - 1]!, b = mr.points[k]!;
          const sdx = b[0] - a[0], sdz = b[1] - a[1];
          const sl2 = sdx * sdx + sdz * sdz;
          const t = sl2 > 1e-4 ? Math.max(0, Math.min(1, ((midX - a[0]) * sdx + (midZ - a[1]) * sdz) / sl2)) : 0;
          if ((midX - (a[0] + sdx * t)) ** 2 + (midZ - (a[1] + sdz * t)) ** 2 < mLim2) {
            hitsMotorRoad = true;
            break;
          }
        }
        if (hitsMotorRoad) break;
      }
      if (hitsMotorRoad) continue;
      const y = groundAt(midX, midZ);
      const yaw = Math.atan2(tx, tz);

      // Every 4th eligible road: 24h Smart Vending Kiosk + Smart Parcel Locker + Police Patrol Post
      if (r % 4 === 0 && propCount < 28) {
        propCount++;
        const vending = new THREE.Mesh(boxGeo, lockerMat);
        vending.scale.set(1.18, 2.1, 0.84);
        vending.position.set(midX, y + 1.05, midZ);
        vending.rotation.y = yaw;
        venueGroup.add(vending);

        const screen = new THREE.Mesh(boxGeo, vendingScreenMat);
        screen.scale.set(0.9, 1.28, 0.88);
        screen.position.set(midX, y + 1.2, midZ);
        screen.rotation.y = yaw;
        venueGroup.add(screen);

        // Smart parcel locker (丰巢快递柜)
        const locker = new THREE.Mesh(boxGeo, metalMat);
        locker.scale.set(2.45, 1.98, 0.68);
        locker.position.set(midX + tx * 2.15, y + 0.99, midZ + tz * 2.15);
        locker.rotation.y = yaw;
        venueGroup.add(locker);

        // Police & Emergency Patrol Outpost with flashing Red/Blue beacons every 8th prop site
        if (propCount % 3 === 0) {
          const px = midX - tx * 2.4;
          const pz = midZ - tz * 2.4;
          const py = groundAt(px, pz);
          const booth = new THREE.Mesh(boxGeo, lockerMat);
          booth.scale.set(1.85, 2.35, 1.85);
          booth.position.set(px, py + 1.18, pz);
          booth.rotation.y = yaw;
          const pSign = new THREE.Mesh(boxGeo, policeSignMat);
          pSign.scale.set(1.9, 0.55, 0.14);
          pSign.position.set(px, py + 2.55, pz);
          pSign.rotation.y = yaw;
          const redBeacon = new THREE.Mesh(sphereGeo, sirenRedMat);
          redBeacon.scale.setScalar(0.16);
          redBeacon.position.set(px - 0.55, py + 2.45, pz);
          const blueBeacon = new THREE.Mesh(sphereGeo, sirenBlueMat);
          blueBeacon.scale.setScalar(0.16);
          blueBeacon.position.set(px + 0.55, py + 2.45, pz);
          venueGroup.add(booth, pSign, redBeacon, blueBeacon);
          sirenPairs.push({ red: redBeacon, blue: blueBeacon });
        }
      }

      // Every 6th road: High-Res Night Market / Dai Pai Dong open-air food stall (active 17:30 - 05:30)
      if (r % 6 === 1 && stallCount < 18) {
        stallCount++;
        const sx = midX - tx * 3.5;
        const sz = midZ - tz * 3.5;
        const sy = groundAt(sx, sz);

        // 4 canopy support poles + pitched awning + high-res Cantonese neon signboard + warm lanterns
        for (const [px, pz] of [
          [-1.7, -1.3],
          [1.7, -1.3],
          [-1.7, 1.3],
          [1.7, 1.3],
        ] as const) {
          const post = new THREE.Mesh(cylGeo, metalMat);
          post.scale.set(0.05, 2.55, 0.05);
          post.position.set(sx + px, sy + 1.27, sz + pz);
          nightMarketGroup.add(post);
        }

        const canopy = new THREE.Mesh(boxGeo, canopyMat);
        canopy.scale.set(3.8, 0.16, 3.0);
        canopy.position.set(sx, sy + 2.58, sz);
        canopy.rotation.y = yaw;
        nightMarketGroup.add(canopy);

        const signBand = new THREE.Mesh(boxGeo, daipaidongSignMat);
        signBand.scale.set(3.6, 0.82, 0.14);
        signBand.position.set(sx, sy + 3.05, sz);
        signBand.rotation.y = yaw;
        nightMarketGroup.add(signBand);

        // Glowing hanging lanterns under the awning
        for (const lx of [-1.2, 0, 1.2]) {
          const lantern = new THREE.Mesh(sphereGeo, neonAmberMat);
          lantern.scale.set(0.18, 0.22, 0.18);
          lantern.position.set(sx + lx, sy + 2.32, sz);
          nightMarketGroup.add(lantern);
        }

        // Stainless steel wok cooking cart + red folding table & stools
        const wokCart = new THREE.Mesh(boxGeo, chromeMat);
        wokCart.scale.set(1.45, 0.92, 0.75);
        wokCart.position.set(sx - 1.1, sy + 0.46, sz - 0.8);
        wokCart.rotation.y = yaw;
        nightMarketGroup.add(wokCart);

        const table = new THREE.Mesh(cylGeo, redPlasticMat);
        table.scale.set(0.78, 0.76, 0.78);
        table.position.set(sx + 0.65, sy + 0.38, sz + 0.35);
        nightMarketGroup.add(table);

        for (const [ox, oz] of [
          [1.05, 0],
          [-1.05, 0],
          [0, 1.05],
          [0, -1.05],
        ] as const) {
          const stool = new THREE.Mesh(cylGeo, redPlasticMat);
          stool.scale.set(0.2, 0.46, 0.2);
          stool.position.set(sx + 0.65 + ox, sy + 0.23, sz + 0.35 + oz);
          nightMarketGroup.add(stool);
        }
      }

      // Spawn interactive GTA6 / Sleeping Dogs street encounters along major streets
      if (r % 7 === 2 && encounterIdx < 16) {
        const tpl = ENCOUNTER_TEMPLATES[encounterIdx % ENCOUNTER_TEMPLATES.length]!;
        const ex = midX + tx * 4.2;
        const ez = midZ + tz * 4.2;
        if (encounters.some((e) => Math.hypot(e.x - ex, e.z - ez) < 48)) continue;
        const ey = groundAt(ex, ez);
        const enc: StreetEncounter = {
          ...tpl,
          id: `gba-encounter-${encounterIdx}`,
          x: ex,
          z: ez,
          completed: false,
        };
        encounters.push(enc);

        const holder = new THREE.Group();
        holder.position.set(ex, ey, ez);

        const markerRing = new THREE.Mesh(
          ringGeo,
          tpl.category === "police_patrol"
            ? sirenBlueMat
            : tpl.category === "kungfu_spar" || tpl.category === "night_stall"
              ? neonPinkMat
              : tpl.category === "livestream" || tpl.category === "medical_aid"
                ? neonCyanMat
                : neonAmberMat,
        );
        markerRing.position.y = 0.06;
        holder.add(markerRing);

        // Profession-specific 3D props at the encounter site
        if (tpl.category === "kungfu_spar") {
          holder.add(createWingChunDummy(0.85, 0, 0.55));
        } else if (tpl.category === "police_patrol") {
          const cone1 = new THREE.Mesh(parasolGeo, sirenRedMat);
          cone1.scale.set(0.24, 0.95, 0.24);
          cone1.position.set(0.8, 0.26, 0.5);
          holder.add(cone1);
        } else if (tpl.category === "medical_aid") {
          const medKit = new THREE.Mesh(boxGeo, loungerMat);
          medKit.scale.set(0.52, 0.34, 0.36);
          medKit.position.set(0.65, 0.17, 0.45);
          const redCross = new THREE.Mesh(boxGeo, sirenRedMat);
          redCross.scale.set(0.24, 0.24, 0.38);
          redCross.position.set(0.65, 0.2, 0.45);
          holder.add(medKit, redCross);
        } else if (tpl.category === "livestream" || tpl.category === "film_shoot") {
          const stand = new THREE.Mesh(cylGeo, chromeMat);
          stand.scale.set(0.04, 1.55, 0.04);
          stand.position.set(0.65, 0.77, 0.55);
          holder.add(stand);
          const ringLight = new THREE.Mesh(ringGeo, neonCyanMat);
          ringLight.rotation.x = Math.PI / 2;
          ringLight.scale.setScalar(0.28);
          ringLight.position.set(0.65, 1.62, 0.55);
          holder.add(ringLight);
        } else if (tpl.category === "busker") {
          const amp = new THREE.Mesh(boxGeo, metalMat);
          amp.scale.set(0.52, 0.58, 0.38);
          amp.position.set(-0.65, 0.29, 0.45);
          holder.add(amp);
        }

        let actor: CharacterActor | null = null;
        if (rigs && rigs.length > 0) {
          // Prefer remy / athletic_man for male encounters so we don't trigger
          // a 1024x1024 CPU getImageData/putImageData canvas recolor on Michelle's atlas!
          const maleRig = rigs.find((candidate) => candidate.variant === "remy");
          const femaleRig = rigs.find((candidate) => candidate.variant === "athletic_man" || candidate.variant === "michelle");
          const isMale = encounterIdx % 2 === 0;
          const rig = (isMale ? maleRig : femaleRig) ?? rigs[encounterIdx % rigs.length]!;
          const shirtByCategory: Record<StreetEncounter["category"], number> = {
            police_patrol: 0x102542, // Police navy tactical uniform
            medical_aid: 0xf4f9fc,   // Doctor white coat
            kungfu_spar: 0x7c1d1d,   // Wing Chun crimson tunic
            film_shoot: 0x22262e,    // Director black vest
            busker: 0x9d4edd,
            livestream: 0xff4d6d,
            car_trouble: 0x00b4d8,
            night_stall: 0xffbe0b,
          };
          // Omit per-pixel canvas recoloring on encounter spawns during tile streaming
          // so tile transitions remain 0-stutter!
          actor = rig.createActor(
            rig.variant === "michelle"
              ? { faceSeed: enc.id, gender: "female" }
              : {
                  faceSeed: enc.id,
                  gender: "male",
                  shirt: shirtByCategory[tpl.category],
                  pants: tpl.category === "medical_aid" ? 0x3b6e8c : 0x1e242b,
                },
          );
          actor.setState("idle");
          actor.group.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (mesh.isMesh) mesh.castShadow = false;
          });
          holder.add(actor.group);
        }

        encounterGroup.add(holder);
        encounterVisuals.push({
          encounter: enc,
          holder,
          markerRing,
          actor,
          phase: encounterIdx * 1.1,
        });
        encounterIdx++;
      }
    }
  };

  const rebuild = (city: SliceCity) => {
    clearChildren(venueGroup);
    clearChildren(nightMarketGroup);
    clearChildren(encounterGroup);
    disposeActors();
    buildBeachAndParkVenues(city.greenAreas ?? []);
    buildStreetPropsAndNightStalls(city.roads ?? []);
  };

  rebuild(initialCity);
  let sirenClock = 0;

  const fxGroup = new THREE.Group();
  fxGroup.name = "gba-action-fx";
  root.add(fxGroup);

  let equippedWeaponIndex = 0;
  let comboStep = 0;
  let lastStrikeAt = 0;
  let weaponRecoil = 0;
  let reloadUntil = 0;
  const ammoByWeapon = new Map<GbaWeaponId, number>();
  for (const w of GBA_WEAPONS) {
    if (w.magSize) ammoByWeapon.set(w.id, w.magSize);
  }
  let attachedWeaponMesh: THREE.Group | null = null;
  let attachedOffhandMesh: THREE.Group | null = null;

  const getAmmoState = (): WeaponAmmoState => {
    const spec = GBA_WEAPONS[equippedWeaponIndex]!;
    const maxAmmo = spec.magSize ?? 0;
    const now = performance.now();
    if (reloadUntil > 0 && now >= reloadUntil) {
      reloadUntil = 0;
      if (maxAmmo > 0) ammoByWeapon.set(spec.id, maxAmmo);
    }
    return {
      weaponId: spec.id,
      ammo: maxAmmo > 0 ? (ammoByWeapon.get(spec.id) ?? maxAmmo) : 0,
      maxAmmo,
      reloading: reloadUntil > now,
    };
  };

  const buildHighDetailWeaponModel = (weaponId: GbaWeaponId, handLocal: boolean): { main: THREE.Group; offhand?: THREE.Group } => {
    const g = new THREE.Group();
    g.name = "player-equipped-3d-weapon";
    const steelMat = trackMat(new THREE.MeshPhysicalMaterial({
      color: 0xe6eef8,
      roughness: 0.14,
      metalness: 0.92,
      clearcoat: 1.0,
    }));
    const gunmetalMat = trackMat(new THREE.MeshStandardMaterial({
      color: 0x22272e,
      roughness: 0.34,
      metalness: 0.82,
    }));
    const brassMat = trackMat(new THREE.MeshStandardMaterial({
      color: 0xd9a441,
      roughness: 0.24,
      metalness: 0.85,
    }));
    const gripMat = trackMat(new THREE.MeshStandardMaterial({
      color: 0x3b1d12,
      roughness: 0.65,
    }));
    const arcMat = trackMat(new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: new THREE.Color(0x00e5ff),
      emissiveIntensity: 1.8,
      roughness: 0.2,
    }));

    // Mixamo RightHand bone local axes (arm hanging at side, palm inward):
    //   +Y = down along fingers, +X = forward (thumb side), +Z = inward out of palm.
    //   rotation.set(0, Math.PI / 2, Math.PI) maps weapon +Z (barrel/tip) -> +X (forward)
    //   and weapon +Y (top) -> -Y (up).
    // Mixamo LeftHand is mirrored (+Y = down, -X = forward):
    //   rotation.set(0, -Math.PI / 2, Math.PI) maps weapon +Z -> -X (forward), +Y -> -Y (up).
    const isFirearmSocket =
      weaponId === "pistol_9mm" ||
      weaponId === "taser_gun" ||
      weaponId === "smg_mp5" ||
      weaponId === "shotgun_m870" ||
      weaponId === "minigun_m134" ||
      weaponId === "rpg_7";

    // High-detail Blender-baked PBR Draco GLB weapons (firearms, sculpted Wing Chun butterfly swords,
    // tactical baton, taser, M67 grenade, waxed dragon staff — all exported with +Z forward, +Y up).
    const glbSpec = WEAPON_GLB_MAP[weaponId];
    if (glbSpec) {
      const mountSingle = (isLeft: boolean) => {
        const gun = new THREE.Group();
        const muzzleTip = new THREE.Object3D();
        muzzleTip.name = "weapon-muzzle";
        muzzleTip.position.set(glbSpec.muzzle[0], glbSpec.muzzle[1], glbSpec.muzzle[2]);
        gun.add(muzzleTip);
        void loadWeaponGlbTemplate(glbSpec.url).then((tpl) => {
          if (!tpl) return;
          const clone = tpl.clone(true);
          // NOTE: model scale lives on the `gun` group (see below), NOT on the clone —
          // scaling here as well would double-scale the weapon.
          // Upgrade weapon GLB materials to crisp metallic PBR (gunmetal clearcoat + micro-roughness)
          clone.traverse((c) => {
            const m = c as THREE.Mesh;
            if (!m.isMesh) return;
            const std = m.material as THREE.MeshStandardMaterial;
            if (std && "metalness" in std) {
              std.metalness = Math.max(std.metalness ?? 0.35, 0.68);
              std.roughness = Math.min(std.roughness ?? 0.55, 0.32);
              std.envMapIntensity = 1.45;
            }
          });
          gun.add(clone);
          // Attach high-detail tactical holographic red-dot optic + muzzle brake + underbarrel laser on firearms
          if (isFirearmSocket) {
            const opticMat = new THREE.MeshStandardMaterial({ color: 0x111827, metalness: 0.85, roughness: 0.24 });
            const dotMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
            const brakeMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.92, roughness: 0.2 });
            const optic = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.024, 0.048), opticMat);
            optic.position.set(0, glbSpec.muzzle[1] + 0.026, Math.min(0.12, glbSpec.muzzle[2] * 0.35));
            const redDot = new THREE.Mesh(new THREE.SphereGeometry(0.0045, 8, 8), dotMat);
            redDot.position.set(0, glbSpec.muzzle[1] + 0.028, optic.position.z - 0.01);
            const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.015, 0.045, 12), brakeMat);
            brake.rotation.x = Math.PI / 2;
            brake.position.set(glbSpec.muzzle[0], glbSpec.muzzle[1], glbSpec.muzzle[2] - 0.015);
            const laser = new THREE.Mesh(
              new THREE.CylinderGeometry(0.0022, 0.0022, 1.4, 6),
              new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.42 }),
            );
            laser.rotation.x = Math.PI / 2;
            laser.position.set(glbSpec.muzzle[0], glbSpec.muzzle[1] - 0.016, glbSpec.muzzle[2] + 0.7);
            gun.add(optic, redDot, brake, laser);
          }
        });
        if (isFirearmSocket) {
          // Industry-standard TPS character-space socket: character.ts positions & aims `firearm-aim-socket`
          // directly along the crosshair aim line (+Z forward, +Y up) and locks both hands via IK!
          // Seat the grip in the palm: the socket origin IS the palm, so shift the whole gun
          // (GLB + muzzle tip + optic + brake + laser — all children of `gun`) by -grip*scale,
          // and scale the whole group so out-of-scale models (RPG-7) shrink consistently.
          // The muzzle tip moves with the gun, so muzzle-flash/tracer alignment is preserved.
          const s = glbSpec.scale ?? 1;
          const gp = glbSpec.grip ?? [0, 0, 0];
          gun.scale.setScalar(s);
          gun.position.set(-gp[0] * s, -gp[1] * s, -gp[2] * s);
          gun.rotation.set(0, 0, 0);
        } else if (handLocal) {
          if (weaponId === "dragon_staff") {
            gun.position.set(0.02, 0.08, -0.01);
            gun.rotation.order = "YZX";
            gun.rotation.set(0, Math.PI / 2, Math.PI - 0.14);
          } else if (isLeft) {
            gun.position.set(-0.02, 0.075, 0.01);
            gun.rotation.set(0, -Math.PI / 2, Math.PI);
          } else {
            gun.position.set(0.02, 0.075, 0.01);
            gun.rotation.set(0, Math.PI / 2, Math.PI);
          }
        } else {
          gun.position.set(isLeft ? -0.26 : 0.26, 1.15, 0.24);
        }
        return gun;
      };
      if (isFirearmSocket) g.name = "firearm-aim-socket";
      g.add(mountSingle(false));
      if (glbSpec.dual && handLocal) {
        const off = new THREE.Group();
        off.name = "player-equipped-3d-offhand";
        off.add(mountSingle(true));
        return { main: g, offhand: off };
      } else if (glbSpec.dual) {
        g.add(mountSingle(true));
      }
      return { main: g };
    }

    if (weaponId === "pistol_9mm") {
      const gun = new THREE.Group();
      const slide = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.046, 0.21)), gunmetalMat);
      slide.position.set(0, 0.065, 0.08);
      const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.05, 10)), steelMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.07, 0.20);
      const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, 0.105, 0.044)), gripMat);
      grip.rotation.x = -0.22;
      grip.position.set(0, 0, 0);
      const muzzleTip = new THREE.Object3D();
      muzzleTip.name = "weapon-muzzle";
      muzzleTip.position.set(0, 0.07, 0.24);
      gun.add(slide, barrel, grip, muzzleTip);
      if (handLocal) {
        gun.position.set(0.02, 0.08, 0.02);
        gun.rotation.set(0, Math.PI / 2, Math.PI);
      } else {
        gun.position.set(0.28, 1.05, 0.26);
      }
      g.add(gun);
    } else if (weaponId === "smg_mp5") {
      const gun = new THREE.Group();
      const receiver = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.046, 0.072, 0.34)), gunmetalMat);
      receiver.position.set(0, 0.06, 0.12);
      const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.013, 0.013, 0.15, 10)), steelMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.07, 0.34);
      const mag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.026, 0.15, 0.04)), gunmetalMat);
      mag.rotation.x = 0.18;
      mag.position.set(0, -0.05, 0.18);
      const stock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.058, 0.18)), gripMat);
      stock.position.set(0, 0.05, -0.10);
      const muzzleTip = new THREE.Object3D();
      muzzleTip.name = "weapon-muzzle";
      muzzleTip.position.set(0, 0.07, 0.44);
      gun.add(receiver, barrel, mag, stock, muzzleTip);
      if (handLocal) {
        gun.position.set(0.02, 0.08, 0.02);
        gun.rotation.set(0, Math.PI / 2, Math.PI);
      } else {
        gun.position.set(0.28, 1.05, 0.26);
      }
      g.add(gun);
    } else if (weaponId === "shotgun_m870") {
      const gun = new THREE.Group();
      const receiver = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.07, 0.26)), gunmetalMat);
      receiver.position.set(0, 0.055, 0.10);
      const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.50, 10)), steelMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.075, 0.44);
      const pump = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.023, 0.023, 0.17, 10)), gripMat);
      pump.rotation.x = Math.PI / 2;
      pump.position.set(0, 0.04, 0.36);
      const stock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.042, 0.08, 0.25)), gripMat);
      stock.rotation.x = 0.12;
      stock.position.set(0, 0.02, -0.14);
      const muzzleTip = new THREE.Object3D();
      muzzleTip.name = "weapon-muzzle";
      muzzleTip.position.set(0, 0.075, 0.72);
      gun.add(receiver, barrel, pump, stock, muzzleTip);
      if (handLocal) {
        gun.position.set(0.02, 0.08, 0.02);
        gun.rotation.set(0, Math.PI / 2, Math.PI);
      } else {
        gun.position.set(0.28, 1.05, 0.26);
      }
      g.add(gun);
    } else if (weaponId === "minigun_m134") {
      // Heavy 6-barrel rotary minigun (hip-carried GTA6 heavy stance)
      const gun = new THREE.Group();
      const housing = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.085, 0.095, 0.30, 12)), gunmetalMat);
      housing.rotation.x = Math.PI / 2;
      housing.position.set(0, 0.02, 0.04);
      const drum = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.16, 12)), gripMat);
      drum.position.set(0, -0.11, -0.02);
      const handleTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, 0.08, 0.22)), steelMat);
      handleTop.position.set(0, 0.13, 0.02);
      gun.add(housing, drum, handleTop);
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const b = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.013, 0.013, 0.62, 6)), steelMat);
        b.rotation.x = Math.PI / 2;
        b.position.set(Math.cos(ang) * 0.046, 0.02 + Math.sin(ang) * 0.046, 0.46);
        gun.add(b);
      }
      const clampRing = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.04, 12)), brassMat);
      clampRing.rotation.x = Math.PI / 2;
      clampRing.position.set(0, 0.02, 0.64);
      const muzzleTip = new THREE.Object3D();
      muzzleTip.name = "weapon-muzzle";
      muzzleTip.position.set(0, 0.02, 0.80);
      gun.add(clampRing, muzzleTip);
      if (handLocal) {
        gun.position.set(0.04, 0.04, -0.04);
        gun.rotation.set(0, Math.PI / 2, Math.PI);
      } else {
        gun.position.set(0.32, 0.94, 0.28);
      }
      g.add(gun);
    } else if (weaponId === "rpg_7") {
      // Shoulder-mounted RPG-7 launcher with olive warhead cone
      const rpg = new THREE.Group();
      const tube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.042, 0.042, 1.05, 12)), gunmetalMat);
      tube.rotation.x = Math.PI / 2;
      tube.position.set(0, 0.12, 0.05);
      const oliveMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4b5d3b, roughness: 0.45, metalness: 0.35 }));
      const warhead = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.072, 0.26, 12)), oliveMat);
      warhead.rotation.x = Math.PI / 2;
      warhead.position.set(0, 0.12, 0.68);
      const coneRear = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.065, 0.16, 12)), steelMat);
      coneRear.rotation.x = -Math.PI / 2;
      coneRear.position.set(0, 0.12, -0.52);
      const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.12, 0.05)), gripMat);
      grip.position.set(0, 0.03, 0.14);
      const muzzleTip = new THREE.Object3D();
      muzzleTip.name = "weapon-muzzle";
      muzzleTip.position.set(0, 0.12, 0.84);
      rpg.add(tube, warhead, coneRear, grip, muzzleTip);
      if (handLocal) {
        rpg.position.set(0.02, 0.08, 0.02);
        rpg.rotation.set(0, Math.PI / 2, Math.PI);
      } else {
        rpg.position.set(0.28, 1.38, 0.18);
      }
      g.add(rpg);
    } else if (weaponId === "grenade_he") {
      // Palm-held fragmentation grenade
      const oliveMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3f5432, roughness: 0.5, metalness: 0.25 }));
      const bodyMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.055, 10, 8)), oliveMat);
      bodyMesh.scale.set(0.88, 1.15, 0.88);
      const pin = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.035, 8)), steelMat);
      pin.position.y = 0.07;
      const gren = new THREE.Group();
      gren.add(bodyMesh, pin);
      if (handLocal) {
        gren.position.set(0.02, 0.06, 0.02);
      } else {
        gren.position.set(0.26, 1.05, 0.22);
      }
      g.add(gren);
    } else if (weaponId === "butterfly_swords") {
      const makeSword = () => {
        const sword = new THREE.Group();
        const blade = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.016, 0.075, 0.44)), steelMat);
        blade.position.z = 0.26;
        const guard = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.06, 0.011, 10, 20, Math.PI * 1.3)), brassMat);
        guard.rotation.y = Math.PI / 2;
        const handle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.017, 0.019, 0.14, 12)), gripMat);
        handle.rotation.x = Math.PI / 2;
        handle.position.z = -0.02;
        sword.add(blade, guard, handle);
        return sword;
      };
      const rightSword = makeSword();
      if (handLocal) {
        rightSword.position.set(0.02, 0.08, 0.02);
        rightSword.rotation.set(0, Math.PI / 2, Math.PI);
        g.add(rightSword);
        const off = new THREE.Group();
        off.name = "player-equipped-3d-offhand";
        const leftSword = makeSword();
        leftSword.position.set(-0.02, 0.08, 0.02);
        leftSword.rotation.set(0, -Math.PI / 2, Math.PI);
        off.add(leftSword);
        return { main: g, offhand: off };
      } else {
        rightSword.position.set(0.28, 0.96, 0.22);
        const leftSword = makeSword();
        leftSword.position.set(-0.28, 0.96, 0.22);
        g.add(rightSword, leftSword);
      }
    } else if (weaponId === "dragon_staff") {
      // 2.05m White Wax Dragon Staff gripped along the walking axis (+X in RightHand)
      const staffGrp = new THREE.Group();
      const shaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.02, 0.024, 2.0, 16)), gripMat);
      shaft.rotation.x = Math.PI / 2;
      shaft.position.z = 0.28;
      const tipFront = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.16, 14)), brassMat);
      tipFront.rotation.x = Math.PI / 2;
      tipFront.position.z = 1.24;
      const tipBack = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.12, 14)), brassMat);
      tipBack.rotation.x = Math.PI / 2;
      tipBack.position.z = -0.68;
      staffGrp.add(shaft, tipFront, tipBack);
      if (handLocal) {
        staffGrp.position.set(0.02, 0.08, -0.02);
        // Point forward along character walking direction, angled slightly upward to clear legs
        staffGrp.rotation.order = "YZX";
        staffGrp.rotation.set(0, Math.PI / 2, Math.PI - 0.18);
      } else {
        staffGrp.position.set(0.30, 1.02, 0.18);
      }
      g.add(staffGrp);
    } else if (weaponId === "tactical_baton") {
      const baton = new THREE.Group();
      const shaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.017, 0.021, 0.60, 14)), steelMat);
      shaft.rotation.x = Math.PI / 2;
      shaft.position.z = 0.24;
      const coil = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.024, 0.007, 10, 18)), arcMat);
      coil.position.z = 0.50;
      baton.add(shaft, coil);
      if (handLocal) {
        baton.position.set(0.02, 0.08, 0.02);
        baton.rotation.set(0, Math.PI / 2, Math.PI);
      } else {
        baton.position.set(0.3, 0.98, 0.28);
      }
      g.add(baton);
    } else if (weaponId === "taser_gun") {
      const taser = new THREE.Group();
      const receiver = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.095, 0.24)), steelMat);
      receiver.position.set(0, 0.055, 0.09);
      const muzzle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.07, 12)), arcMat);
      muzzle.rotation.x = Math.PI / 2;
      muzzle.position.set(0, 0.06, 0.23);
      const muzzleTip = new THREE.Object3D();
      muzzleTip.name = "weapon-muzzle";
      muzzleTip.position.set(0, 0.06, 0.28);
      taser.add(receiver, muzzle, muzzleTip);
      if (handLocal) {
        taser.position.set(0.02, 0.08, 0.02);
        taser.rotation.set(0, Math.PI / 2, Math.PI);
      } else {
        taser.position.set(0.3, 1.02, 0.28);
      }
      g.add(taser);
    } else if (weaponId === "lion_shield") {
      const shield = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.04, 24)), brassMat);
      shield.rotation.x = Math.PI / 2;
      const rim = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.32, 0.026, 12, 24)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0xb81d13, roughness: 0.35 })),
      );
      rim.position.z = 0.02;
      const sGrp = new THREE.Group();
      sGrp.add(shield, rim);
      if (handLocal) {
        sGrp.position.set(0, 0.06, 0.08);
        const off = new THREE.Group();
        off.name = "player-equipped-3d-offhand";
        off.add(sGrp);
        return { main: g, offhand: off };
      } else {
        sGrp.position.set(-0.32, 1.05, 0.25);
        g.add(sGrp);
      }
    }
    return { main: g };
  };

  const attachScaledToBone = (bone: THREE.Object3D, mesh: THREE.Group) => {
    bone.updateWorldMatrix(true, false);
    const ws = new THREE.Vector3();
    bone.getWorldScale(ws);
    const inv = 1 / Math.max(0.01, (ws.x + ws.y + ws.z) / 3);
    mesh.scale.setScalar(inv);
    bone.add(mesh);
  };

  const syncPlayerWeaponVisual = (playerActorGroup?: THREE.Object3D | null) => {
    if (attachedWeaponMesh) {
      attachedWeaponMesh.removeFromParent();
      attachedWeaponMesh = null;
    }
    if (attachedOffhandMesh) {
      attachedOffhandMesh.removeFromParent();
      attachedOffhandMesh = null;
    }
    const spec = GBA_WEAPONS[equippedWeaponIndex]!;
    if (!playerActorGroup || spec.id === "wing_chun") return;
    const rightHand = mixamoBone(playerActorGroup, "RightHand");
    const leftHand = mixamoBone(playerActorGroup, "LeftHand");
    const built = buildHighDetailWeaponModel(spec.id, Boolean(rightHand));
    if (built.main.name === "firearm-aim-socket") {
      // Mount firearms directly in character space so barrel aim is 100% bone-roll-proof!
      playerActorGroup.add(built.main);
      attachedWeaponMesh = built.main;
    } else if (rightHand && built.main.children.length > 0) {
      attachScaledToBone(rightHand, built.main);
      attachedWeaponMesh = built.main;
    } else if (built.main.children.length > 0) {
      playerActorGroup.add(built.main);
      attachedWeaponMesh = built.main;
    }
    if (built.offhand) {
      if (leftHand) {
        attachScaledToBone(leftHand, built.offhand);
      } else {
        playerActorGroup.add(built.offhand);
      }
      attachedOffhandMesh = built.offhand;
    }
  };

  const activeBursts: Array<{
    mesh: THREE.Object3D;
    age: number;
    duration: number;
    kind: "kungfu" | "firework" | "slash" | "beam" | "blood" | "sparks" | "decal" | "flash" | "tracer" | "shell" | "smoke";
    velocities?: Float32Array;
    vx?: number;
    vy?: number;
    vz?: number;
    spinX?: number;
    spinY?: number;
    spinZ?: number;
    floorY?: number;
    startScale?: number;
    endScale?: number;
    fadeColor?: boolean;
  }> = [];

  // Dynamic single-pool muzzle & explosion PointLight — MUST stay visible=true ALWAYS
  // (toggling light.visible changes NUM_POINT_LIGHTS and forces a 300ms full-scene shader recompile!)
  const impactLight = new THREE.PointLight(0xffb84d, 0, 18, 1.7);
  impactLight.visible = true;
  fxGroup.add(impactLight);
  let impactLightAge = 0;
  let impactLightDur = 0.08;
  let impactLightPeak = 0;

  const triggerImpactLight = (pos: { x: number; y: number; z: number }, color: number, intensity: number, distance: number, duration: number) => {
    impactLight.color.setHex(color);
    impactLight.distance = distance;
    impactLight.position.set(pos.x, pos.y, pos.z);
    impactLight.intensity = intensity;
    impactLightAge = 0;
    impactLightDur = duration;
    impactLightPeak = intensity;
  };

  // Pre-allocated shared FX geometries (zero per-shot GPU buffer allocation / leak!)
  const sharedTracerGeo = trackGeo(new THREE.CylinderGeometry(0.010, 0.022, 2.4, 5));
  sharedTracerGeo.rotateX(Math.PI / 2);
  const sharedTaserBeamGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 1.0, 6));
  sharedTaserBeamGeo.rotateX(Math.PI / 2);
  const sharedShockRingGeo = trackGeo(new THREE.RingGeometry(0.7, 1.25, 20));
  sharedShockRingGeo.rotateX(-Math.PI / 2);
  const MAX_ACTIVE_BURSTS = 42;
  const pushBurst = (entry: (typeof activeBursts)[number]) => {
    while (activeBursts.length >= MAX_ACTIVE_BURSTS) {
      const old = activeBursts.shift()!;
      fxGroup.remove(old.mesh);
      if (old.mesh instanceof THREE.Points) {
        old.mesh.geometry.dispose();
        (old.mesh.material as THREE.Material).dispose();
      } else if (old.mesh instanceof THREE.Sprite) {
        (old.mesh.material as THREE.Material).dispose();
      } else if (old.kind === "decal" || old.kind === "flash" || old.kind === "tracer" || old.kind === "kungfu" || old.kind === "slash" || old.kind === "beam") {
        const mat = (old.mesh as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((mm) => mm.dispose());
        else if (mat && mat !== brassShellMat && mat !== shotgunShellMat) mat.dispose();
      }
    }
    activeBursts.push(entry);
  };

  // Soft radial alpha sprite texture for volumetric smoke, fireballs, scorch marks & muzzle bloom
  const makeRadialFxTex = (stops: Array<[number, string]>) => {
    if (typeof document === "undefined") return null;
    const cv = document.createElement("canvas");
    cv.width = 128;
    cv.height = 128;
    const ctx = cv.getContext("2d");
    if (!ctx) return null;
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    for (const [offset, col] of stops) grad.addColorStop(offset, col);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return trackTex(tex);
  };

  const softSmokeTex = makeRadialFxTex([
    [0, "rgba(255,255,255,0.92)"],
    [0.35, "rgba(255,255,255,0.58)"],
    [0.72, "rgba(255,255,255,0.18)"],
    [1, "rgba(255,255,255,0)"],
  ]);
  const scorchTex = makeRadialFxTex([
    [0, "rgba(10,10,12,0.94)"],
    [0.45, "rgba(24,18,14,0.72)"],
    [0.8, "rgba(32,26,20,0.22)"],
    [1, "rgba(0,0,0,0)"],
  ]);
  const muzzleStarTex = (() => {
    if (typeof document === "undefined") return null;
    const cv = document.createElement("canvas");
    cv.width = 128;
    cv.height = 128;
    const ctx = cv.getContext("2d");
    if (!ctx) return null;
    ctx.clearRect(0, 0, 128, 128);
    ctx.translate(64, 64);
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 3);
      const g = ctx.createLinearGradient(0, 0, 0, -60);
      g.addColorStop(0, "rgba(255,255,240,1)");
      g.addColorStop(0.35, "rgba(255,210,90,0.85)");
      g.addColorStop(0.75, "rgba(255,115,24,0.32)");
      g.addColorStop(1, "rgba(255,60,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-7, 0);
      ctx.lineTo(0, -60);
      ctx.lineTo(7, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    const core = ctx.createRadialGradient(0, 0, 1, 0, 0, 26);
    core.addColorStop(0, "rgba(255,255,255,1)");
    core.addColorStop(0.5, "rgba(255,235,140,0.85)");
    core.addColorStop(1, "rgba(255,140,20,0)");
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fill();
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return trackTex(tex);
  })();

  const shellGeo = trackGeo(new THREE.CylinderGeometry(0.006, 0.006, 0.026, 6));
  const brassShellMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6b84c, metalness: 0.92, roughness: 0.22 }));
  const shotgunShellMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xcc2222, metalness: 0.35, roughness: 0.4 }));
  const flashPlaneGeo = trackGeo(new THREE.PlaneGeometry(0.68, 0.68));
  const scorchGeo = trackGeo(new THREE.PlaneGeometry(3.8, 3.8));
  scorchGeo.rotateX(-Math.PI / 2);

  const spawnShellCasing = (origin: THREE.Vector3, rightX: number, rightZ: number, isShotgun: boolean) => {
    const shell = new THREE.Mesh(shellGeo, isShotgun ? shotgunShellMat : brassShellMat);
    if (isShotgun) shell.scale.set(1.6, 1.8, 1.6);
    shell.position.copy(origin);
    fxGroup.add(shell);
    const spd = 2.0 + Math.random() * 1.4;
    pushBurst({
      mesh: shell,
      age: 0,
      duration: 1.4,
      kind: "shell",
      vx: rightX * spd + (Math.random() - 0.5) * 0.7,
      vy: 1.7 + Math.random() * 1.0,
      vz: rightZ * spd + (Math.random() - 0.5) * 0.7,
      spinX: (Math.random() - 0.5) * 26,
      spinY: (Math.random() - 0.5) * 26,
      spinZ: (Math.random() - 0.5) * 26,
      floorY: groundAt(origin.x, origin.z) + 0.02,
    });
  };

  const spawnSmokePuff = (pos: { x: number; y: number; z: number }, colorHex: number, startScale: number, endScale: number, duration: number, vy = 1.6, fadeColor = false) => {
    const mat = new THREE.SpriteMaterial({
      map: softSmokeTex,
      color: colorHex,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: fadeColor ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.set(pos.x, pos.y, pos.z);
    sp.scale.setScalar(startScale);
    fxGroup.add(sp);
    pushBurst({
      mesh: sp,
      age: 0,
      duration,
      kind: "smoke",
      vx: (Math.random() - 0.5) * 1.8,
      vy,
      vz: (Math.random() - 0.5) * 1.8,
      startScale,
      endScale,
      fadeColor,
    });
  };

  const bloodDecalGeo = trackGeo(new THREE.CircleGeometry(0.78, 16));
  bloodDecalGeo.rotateX(-Math.PI / 2);

  const spawnBloodBurst = (pos: { x: number; y?: number; z: number }, intensity = 1) => {
    const baseY = pos.y ?? groundAt(pos.x, pos.z) + 1.0;
    const count = Math.min(44, Math.max(18, Math.round(24 * intensity)));
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = pos.x;
      positions[i * 3 + 1] = baseY;
      positions[i * 3 + 2] = pos.z;
      const theta = Math.random() * Math.PI * 2;
      const spd = 1.8 + Math.random() * 4.2 * intensity;
      velocities[i * 3] = Math.cos(theta) * spd;
      velocities[i * 3 + 1] = 1.6 + Math.random() * 3.0;
      velocities[i * 3 + 2] = Math.sin(theta) * spd;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xd90b18,
      size: 0.42,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
    });
    const pts = new THREE.Points(geo, mat);
    fxGroup.add(pts);
    activeBursts.push({ mesh: pts, age: 0, duration: 0.95, kind: "blood", velocities });

    // Ground blood splatter decal
    const decalMat = new THREE.MeshBasicMaterial({
      color: 0x8a0912,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    const decal = new THREE.Mesh(bloodDecalGeo, decalMat);
    const floorY = groundAt(pos.x, pos.z);
    decal.position.set(pos.x + (Math.random() - 0.5) * 0.3, floorY + 0.065, pos.z + (Math.random() - 0.5) * 0.3);
    const s = 0.8 + Math.random() * 0.8 * intensity;
    decal.scale.set(s, 1, s * (0.8 + Math.random() * 0.4));
    fxGroup.add(decal);
    activeBursts.push({ mesh: decal, age: 0, duration: 16.0, kind: "decal" });
  };

  const spawnHitSparks = (pos: { x: number; y?: number; z: number }, color = 0xffd166) => {
    const baseY = pos.y ?? groundAt(pos.x, pos.z) + 1.0;
    const count = 18;
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = pos.x;
      positions[i * 3 + 1] = baseY;
      positions[i * 3 + 2] = pos.z;
      const theta = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 5.2;
      velocities[i * 3] = Math.cos(theta) * spd;
      velocities[i * 3 + 1] = 1.8 + Math.random() * 3.6;
      velocities[i * 3 + 2] = Math.sin(theta) * spd;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color,
      size: 0.22,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
    });
    const pts = new THREE.Points(geo, mat);
    fxGroup.add(pts);
    activeBursts.push({ mesh: pts, age: 0, duration: 0.38, kind: "sparks", velocities });
  };

  return {
    setCity(city: SliceCity) {
      rebuild(city);
    },
    update(dt, focus, hour, visible) {
      root.visible = visible;
      if (!visible) return;
      const isNightMarketHours = hour >= 17.5 || hour < 5.5;
      nightMarketGroup.visible = isNightMarketHours;

      // Distance-cull distant beach/park venues & night-market stalls (>185m) to cut ~508 draw calls down to ~35
      const CULL_SQ = 185 * 185;
      for (let i = 0; i < venueGroup.children.length; i++) {
        const c = venueGroup.children[i]!;
        const dx = c.position.x - focus.x;
        const dz = c.position.z - focus.z;
        c.visible = dx * dx + dz * dz <= CULL_SQ;
      }
      if (isNightMarketHours) {
        for (let i = 0; i < nightMarketGroup.children.length; i++) {
          const c = nightMarketGroup.children[i]!;
          const dx = c.position.x - focus.x;
          const dz = c.position.z - focus.z;
          c.visible = dx * dx + dz * dz <= CULL_SQ;
        }
      }

      // Weapon recoil timer decay (actual arm/wrist recoil & muzzle climb is driven by CharacterActor IK)
      if (weaponRecoil > 0.001) {
        weaponRecoil = Math.max(0, weaponRecoil - dt * 6.5);
      }

      // Dynamic impact / muzzle flash PointLight decay (keep visible=true to avoid shader recompile!)
      if (impactLightPeak > 0) {
        impactLightAge += dt;
        const lt = Math.min(1, impactLightAge / Math.max(0.01, impactLightDur));
        impactLight.intensity = impactLightPeak * (1 - lt) * (1 - lt);
        if (lt >= 1) {
          impactLight.intensity = 0;
          impactLightPeak = 0;
        }
      }

      // Update active kung-fu shockwaves, tracers, ejecting shells, volumetric smoke, blood & sparks
      for (let i = activeBursts.length - 1; i >= 0; i--) {
        const b = activeBursts[i]!;
        b.age += dt;
        const t = Math.min(1, b.age / b.duration);
        if (b.kind === "kungfu") {
          const s = 0.6 + t * 3.8;
          b.mesh.scale.set(s, 1, s);
          b.mesh.position.y += dt * 0.45;
          const m = (b.mesh as THREE.Mesh).material as THREE.MeshBasicMaterial;
          if (m && "opacity" in m) m.opacity = Math.max(0, (1 - t) * 0.85);
        } else if (b.kind === "slash") {
          const s = 0.85 + t * 2.2;
          b.mesh.scale.set(s, 1, s);
          b.mesh.rotation.y += dt * 14.0;
          const m = (b.mesh as THREE.Mesh).material as THREE.MeshBasicMaterial;
          if (m && "opacity" in m) m.opacity = Math.max(0, (1 - t) * 0.92);
        } else if (b.kind === "beam") {
          b.mesh.scale.x = 1 - t * 0.78;
          b.mesh.scale.y = 1 - t * 0.78;
          const m = (b.mesh as THREE.Mesh).material as THREE.MeshBasicMaterial;
          if (m && "opacity" in m) m.opacity = Math.max(0, 1 - t);
        } else if (b.kind === "tracer") {
          b.mesh.position.x += (b.vx ?? 0) * dt;
          b.mesh.position.y += (b.vy ?? 0) * dt;
          b.mesh.position.z += (b.vz ?? 0) * dt;
          const m = (b.mesh as THREE.Mesh).material as THREE.MeshBasicMaterial;
          if (m && "opacity" in m) m.opacity = Math.max(0, 1 - t * 0.85);
        } else if (b.kind === "shell") {
          b.vy = (b.vy ?? 0) - 13.5 * dt;
          b.mesh.position.x += (b.vx ?? 0) * dt;
          b.mesh.position.y += (b.vy ?? 0) * dt;
          b.mesh.position.z += (b.vz ?? 0) * dt;
          const fy = b.floorY ?? 0.02;
          if (b.mesh.position.y < fy) {
            b.mesh.position.y = fy;
            b.vy = Math.abs(b.vy) * 0.36;
            b.vx = (b.vx ?? 0) * 0.62;
            b.vz = (b.vz ?? 0) * 0.62;
            b.spinX = (b.spinX ?? 0) * 0.5;
            b.spinY = (b.spinY ?? 0) * 0.5;
            b.spinZ = (b.spinZ ?? 0) * 0.5;
          }
          b.mesh.rotation.x += (b.spinX ?? 0) * dt;
          b.mesh.rotation.y += (b.spinY ?? 0) * dt;
          b.mesh.rotation.z += (b.spinZ ?? 0) * dt;
        } else if (b.kind === "smoke") {
          b.mesh.position.x += (b.vx ?? 0) * dt;
          b.mesh.position.y += (b.vy ?? 1.2) * dt;
          b.mesh.position.z += (b.vz ?? 0) * dt;
          const sc = THREE.MathUtils.lerp(b.startScale ?? 0.5, b.endScale ?? 2.8, Math.sqrt(t));
          b.mesh.scale.setScalar(sc);
          const sm = (b.mesh as THREE.Sprite).material as THREE.SpriteMaterial;
          if (sm) sm.opacity = Math.max(0, (1 - t) * (1 - t) * 0.85);
        } else if (b.kind === "flash") {
          b.mesh.scale.setScalar(1.25 - t * 0.95);
        } else if (b.kind === "decal") {
          const mat = (b.mesh as THREE.Mesh).material as THREE.MeshBasicMaterial;
          if (t > 0.75) mat.opacity = 0.82 * (1 - (t - 0.75) / 0.25);
        } else if ((b.kind === "firework" || b.kind === "blood" || b.kind === "sparks") && b.mesh instanceof THREE.Points && b.velocities) {
          const posAttr = b.mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
          const grav = b.kind === "blood" ? 13.5 : b.kind === "sparks" ? 12.5 : 9.8;
          for (let p = 0; p < posAttr.count; p++) {
            const vx = b.velocities[p * 3]!;
            const vy = b.velocities[p * 3 + 1]! - b.age * grav;
            const vz = b.velocities[p * 3 + 2]!;
            posAttr.setXYZ(
              p,
              posAttr.getX(p) + vx * dt,
              Math.max(0.03, posAttr.getY(p) + vy * dt),
              posAttr.getZ(p) + vz * dt,
            );
          }
          posAttr.needsUpdate = true;
          (b.mesh.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - t);
        }
        if (b.age >= b.duration) {
          fxGroup.remove(b.mesh);
          if (b.mesh instanceof THREE.Points) {
            b.mesh.geometry.dispose();
            (b.mesh.material as THREE.Material).dispose();
          } else if (b.mesh instanceof THREE.Sprite) {
            (b.mesh.material as THREE.Material).dispose();
          } else if (b.kind === "decal" || b.kind === "flash" || b.kind === "tracer" || b.kind === "kungfu" || b.kind === "slash" || b.kind === "beam") {
            const mat = (b.mesh as THREE.Mesh).material;
            if (Array.isArray(mat)) mat.forEach((mm) => mm.dispose());
            else if (mat && mat !== brassShellMat && mat !== shotgunShellMat) mat.dispose();
          }
          activeBursts.splice(i, 1);
        }
      }

      // Animate police outpost red/blue strobe beacons
      sirenClock += dt * 7.5;
      const redOn = Math.sin(sirenClock) >= 0;
      for (const pair of sirenPairs) {
        pair.red.scale.setScalar(redOn ? 0.22 : 0.11);
        pair.blue.scale.setScalar(redOn ? 0.11 : 0.22);
      }

      for (const ev of encounterVisuals) {
        if (ev.encounter.completed) {
          ev.holder.visible = false;
          continue;
        }
        const dist = Math.hypot(ev.encounter.x - focus.x, ev.encounter.z - focus.z);
        const inView = dist <= 185;
        ev.holder.visible = inView;
        if (!inView) continue;

        ev.phase += dt * 2.4;
        const pulse = 1 + Math.sin(ev.phase) * 0.14;
        ev.markerRing.scale.set(pulse, 1, pulse);
        if (dist < 20) {
          const lookYaw = Math.atan2(focus.x - ev.encounter.x, focus.z - ev.encounter.z);
          ev.actor?.setFacing(lookYaw);
        }
        ev.actor?.update(dt);
      }
    },
    getEquippedWeapon() {
      return GBA_WEAPONS[equippedWeaponIndex]!;
    },
    getAmmoState,
    reloadWeapon() {
      const spec = GBA_WEAPONS[equippedWeaponIndex]!;
      const maxAmmo = spec.magSize ?? 0;
      if (maxAmmo > 0) {
        const cur = ammoByWeapon.get(spec.id) ?? maxAmmo;
        if (cur < maxAmmo && reloadUntil <= performance.now()) {
          reloadUntil = performance.now() + 1050;
        }
      }
      return getAmmoState();
    },
    setEquippedWeapon(id, playerActorGroup) {
      const idx = GBA_WEAPONS.findIndex((w) => w.id === id);
      if (idx >= 0) equippedWeaponIndex = idx;
      comboStep = 0;
      reloadUntil = 0;
      syncPlayerWeaponVisual(playerActorGroup);
      return GBA_WEAPONS[equippedWeaponIndex]!;
    },
    confiscateWeapons(playerActorGroup) {
      let seized = 0;
      for (const w of GBA_WEAPONS) {
        if (w.category === "firearm" || w.id === "grenade_he") {
          const curAmmo = ammoByWeapon.get(w.id) ?? (w.magSize ?? 0);
          if (curAmmo > 0 || GBA_WEAPONS[equippedWeaponIndex]?.id === w.id) seized++;
          ammoByWeapon.set(w.id, 0);
        }
      }
      const fistIdx = GBA_WEAPONS.findIndex((w) => w.id === "wing_chun");
      equippedWeaponIndex = fistIdx >= 0 ? fistIdx : 0;
      comboStep = 0;
      reloadUntil = 0;
      syncPlayerWeaponVisual(playerActorGroup);
      return seized;
    },
    cycleWeapon(playerActorGroup) {
      equippedWeaponIndex = (equippedWeaponIndex + 1) % GBA_WEAPONS.length;
      comboStep = 0;
      reloadUntil = 0;
      syncPlayerWeaponVisual(playerActorGroup);
      return GBA_WEAPONS[equippedWeaponIndex]!;
    },
    spawnBloodBurst,
    spawnHitSparks,
    spawnDodgeDust(pos: { x: number; y?: number; z: number }) {
      const gy = pos.y ?? groundAt(pos.x, pos.z);
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2 + Math.random() * 0.6;
        spawnSmokePuff(
          { x: pos.x + Math.cos(ang) * 0.4, y: gy + 0.25, z: pos.z + Math.sin(ang) * 0.4 },
          0xd6d3d1,
          0.32,
          1.35,
          0.42,
          0.7,
          false,
        );
      }
    },
    triggerKungFuStrike(pos, yaw, targets = [], strikeOpts = {}) {
      const now = performance.now();
      const weapon = GBA_WEAPONS[equippedWeaponIndex]!;
      const isHeavy = Boolean(strikeOpts.heavy);
      const isAiming = Boolean(strikeOpts.aiming);
      const cooldown = isHeavy ? Math.max(420, (weapon.fireRateMs ?? 260) * 1.45) : (weapon.fireRateMs ?? 260);
      const ammoStateBefore = getAmmoState();
      if (now - lastStrikeAt < cooldown || ammoStateBefore.reloading) {
        return {
          fired: false,
          hitEncounter: null,
          hitTargetIds: [],
          hitPoint: null,
          damage: 0,
          moveLabel: weapon.comboMoves[comboStep % 3]!,
          weapon,
          comboStep: (comboStep % 3) + 1,
          ammoState: ammoStateBefore,
        };
      }
      if (weapon.magSize) {
        if (ammoStateBefore.ammo <= 0) {
          reloadUntil = now + 1050;
          return {
            fired: false,
            hitEncounter: null,
            hitTargetIds: [],
            hitPoint: null,
            damage: 0,
            moveLabel: "弹匣已空 · 自动换弹中…",
            weapon,
            comboStep: 1,
            ammoState: getAmmoState(),
          };
        }
        ammoByWeapon.set(weapon.id, ammoStateBefore.ammo - 1);
      }
      if (now - lastStrikeAt > 1800) comboStep = 0;
      const moveLabel = weapon.comboMoves[comboStep % 3]!;
      const currentStep = (comboStep % 3) + 1;
      comboStep = (comboStep + 1) % 3;
      lastStrikeAt = now;
      weaponRecoil = weapon.category === "firearm" ? (weapon.id === "shotgun_m870" ? 1.3 : 0.85) : 1.0;

      const y = (pos.y ?? groundAt(pos.x, pos.z)) + 1.36;
      const fwdX = -Math.sin(yaw);
      const fwdZ = -Math.cos(yaw);
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);

      // Resolve exact muzzle tip world position from the equipped 3D firearm if attached
      const muzzlePos = new THREE.Vector3(
        pos.x + fwdX * 0.78 + rightX * 0.14,
        y,
        pos.z + fwdZ * 0.78 + rightZ * 0.14,
      );
      if (attachedWeaponMesh) {
        const muzzleObj = attachedWeaponMesh.getObjectByName("weapon-muzzle");
        if (muzzleObj) {
          muzzleObj.updateWorldMatrix(true, false);
          const wp = muzzleObj.getWorldPosition(new THREE.Vector3());
          // Only trust the bone muzzle position when it is reasonably close to the player
          if (Math.hypot(wp.x - pos.x, wp.z - pos.z) < 2.2) {
            muzzlePos.copy(wp);
          }
        }
      }

      // Hit detection against live NPCs in front cone / ray (generous third-person aim assist + headshot & 360° heavy slash)
      const hitTargetIds: string[] = [];
      let bestHitDist = weapon.reachM;
      let hitPoint: { x: number; y: number; z: number } | null = null;
      let headshot = false;
      const isExplosive = weapon.id === "rpg_7" || weapon.id === "grenade_he";
      const isRanged = weapon.category === "firearm" || weapon.id === "taser_gun" || weapon.id === "grenade_he";
      const effectiveReach = isHeavy && !isRanged ? Math.max(3.8, weapon.reachM * 1.55) : weapon.reachM;
      const coneCos = isHeavy && !isRanged ? -1.0 : isRanged ? (weapon.id === "shotgun_m870" ? 0.68 : 0.82) : 0.25;
      const hitRadius = isRanged ? (weapon.id === "shotgun_m870" ? 3.5 : isAiming ? 2.6 : 2.2) : effectiveReach;

      for (const target of targets) {
        if (!target.alive) continue;
        const dx = target.x - pos.x;
        const dz = target.z - pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.15 || dist > effectiveReach) continue;
        const dot = (dx * fwdX + dz * fwdZ) / dist;
        if (dot < coneCos) continue;
        // Lateral distance from aiming ray for firearms (tight center = GTA Headshot Crit!)
        if (isRanged) {
          const perp = Math.abs(dx * fwdZ - dz * fwdX);
          if (perp > hitRadius) continue;
          if (!isExplosive && (perp < 0.62 || (isAiming && perp < 0.95))) {
            headshot = true;
          }
        }
        hitTargetIds.push(target.id);
        if (dist < bestHitDist) {
          bestHitDist = dist;
          hitPoint = { x: target.x, y: target.y + (headshot ? 1.52 : 1.05), z: target.z };
        }
      }

      // Explosive AOE blast for RPG-7 and HE Grenade
      if (isExplosive) {
        const blastDist = hitPoint ? bestHitDist : Math.min(weapon.id === "rpg_7" ? 26 : 14, weapon.reachM);
        const blastCenter = hitPoint ?? {
          x: pos.x + fwdX * blastDist,
          y: groundAt(pos.x + fwdX * blastDist, pos.z + fwdZ * blastDist) + 0.6,
          z: pos.z + fwdZ * blastDist,
        };
        hitPoint = blastCenter;
        const blastRadius = weapon.id === "rpg_7" ? 11.5 : 9.0;
        for (const target of targets) {
          if (!target.alive || hitTargetIds.includes(target.id)) continue;
          if (Math.hypot(target.x - blastCenter.x, target.z - blastCenter.z) <= blastRadius) {
            hitTargetIds.push(target.id);
          }
        }
        // Multi-layered volumetric explosion: dynamic orange PointLight + blinding core + billowing fire/smoke plumes + charred road crater
        const isRpg = weapon.id === "rpg_7";
        const floorY = groundAt(blastCenter.x, blastCenter.z);
        triggerImpactLight({ x: blastCenter.x, y: blastCenter.y + 1.8, z: blastCenter.z }, 0xff7b29, isRpg ? 26 : 18, 28, 0.34);

        // Blinding white-hot flash core sprite
        spawnSmokePuff({ x: blastCenter.x, y: blastCenter.y + 0.9, z: blastCenter.z }, 0xfff3c4, isRpg ? 2.4 : 1.7, isRpg ? 6.2 : 4.4, 0.24, 0.8, true);
        // Inner incandescent fire clouds + rising dark charcoal smoke plumes
        const puffCount = isRpg ? 8 : 6;
        for (let k = 0; k < puffCount; k++) {
          const ang = (k / puffCount) * Math.PI * 2 + Math.random() * 0.5;
          const r = (isRpg ? 1.4 : 1.0) * Math.random();
          const px = blastCenter.x + Math.cos(ang) * r;
          const pz = blastCenter.z + Math.sin(ang) * r;
          spawnSmokePuff({ x: px, y: blastCenter.y + 0.4 + Math.random() * 0.9, z: pz }, k % 2 === 0 ? 0xff6218 : 0xffaa2b, 1.2, isRpg ? 4.8 : 3.5, 0.52 + Math.random() * 0.22, 2.2 + Math.random() * 1.4, true);
          spawnSmokePuff({ x: px, y: blastCenter.y + 0.7 + Math.random() * 0.8, z: pz }, 0x1c1e24, 1.5, isRpg ? 6.4 : 4.6, 1.35 + Math.random() * 0.45, 2.6 + Math.random() * 1.5, false);
        }

        // Blackened asphalt scorch crater decal
        const scorchMat = new THREE.MeshBasicMaterial({
          map: scorchTex,
          transparent: true,
          opacity: 0.92,
          depthWrite: false,
        });
        const scorch = new THREE.Mesh(scorchGeo, scorchMat);
        scorch.position.set(blastCenter.x, floorY + 0.055, blastCenter.z);
        scorch.scale.setScalar(isRpg ? 1.45 : 1.05);
        fxGroup.add(scorch);
        activeBursts.push({ mesh: scorch, age: 0, duration: 22.0, kind: "decal" });

        // Crisp ground shockwave dust ring (reuses pre-allocated geometry)
        const shockRing = new THREE.Mesh(
          sharedShockRingGeo,
          new THREE.MeshBasicMaterial({ color: 0xffdfb0, side: THREE.DoubleSide, transparent: true, opacity: 0.72, depthWrite: false, blending: THREE.AdditiveBlending }),
        );
        shockRing.position.set(blastCenter.x, floorY + 0.14, blastCenter.z);
        fxGroup.add(shockRing);
        pushBurst({ mesh: shockRing, age: 0, duration: 0.42, kind: "kungfu" });
        spawnHitSparks(blastCenter, 0xff6b1a);
        spawnHitSparks({ x: blastCenter.x, y: blastCenter.y + 1.1, z: blastCenter.z }, 0xffe680);
      }

      const makeTrailMat = (col: number, op = 0.92) =>
        new THREE.MeshBasicMaterial({
          color: col,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: op,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });

      if (weapon.category === "firearm") {
        // Dynamic PointLight + crossed star-shaped additive muzzle flash (lights up character & street!)
        const isShotgun = weapon.id === "shotgun_m870";
        const isMinigun = weapon.id === "minigun_m134";
        triggerImpactLight(muzzlePos, 0xffc45c, isShotgun ? 14 : isMinigun ? 11 : 8, 12, 0.075);

        const flashGrp = new THREE.Group();
        flashGrp.position.copy(muzzlePos);
        const flashMat = new THREE.MeshBasicMaterial({
          map: muzzleStarTex,
          color: 0xffe89e,
          transparent: true,
          opacity: 0.98,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
        });
        const flashSize = isShotgun ? 1.05 : isMinigun ? 0.92 : 0.62;
        const p1 = new THREE.Mesh(flashPlaneGeo, flashMat);
        const p2 = new THREE.Mesh(flashPlaneGeo, flashMat);
        p2.rotation.y = Math.PI / 2;
        p1.rotation.z = Math.random() * Math.PI;
        p2.rotation.z = Math.random() * Math.PI;
        flashGrp.scale.setScalar(flashSize);
        flashGrp.add(p1, p2);
        fxGroup.add(flashGrp);
        pushBurst({ mesh: flashGrp, age: 0, duration: 0.065, kind: "flash" });

        // Subtle rising barrel gunsmoke puff (skip every other round on minigun to stay 60+ FPS)
        if (!isMinigun || Math.random() < 0.45) {
          spawnSmokePuff(muzzlePos, 0x9aa4b2, 0.14, isShotgun ? 0.95 : 0.55, 0.36, 0.85, false);
        }

        // Eject spinning brass shell casing from right ejection port
        if (!isExplosive && (!isMinigun || Math.random() < 0.5)) {
          const ejectOrigin = muzzlePos.clone().add(new THREE.Vector3(-fwdX * 0.28 + rightX * 0.08, 0.02, -fwdZ * 0.28 + rightZ * 0.08));
          spawnShellCasing(ejectOrigin, rightX, rightZ, isShotgun);
        }

        // High-speed flying tapered tracer streaks (shared pre-allocated geometry, zero leak!)
        const pellets = Math.min(4, weapon.pellets ?? 1);
        const travelDist = Math.max(3.5, Math.min(bestHitDist, weapon.reachM));
        const bulletSpeed = 155;
        const flightDur = Math.max(0.045, Math.min(0.22, travelDist / bulletSpeed));
        for (let p = 0; p < pellets; p++) {
          const spreadYaw = pellets > 1 ? (p - (pellets - 1) / 2) * 0.075 + (Math.random() - 0.5) * 0.03 : (Math.random() - 0.5) * 0.012;
          const sy = yaw + spreadYaw;
          const sx = -Math.sin(sy);
          const sz = -Math.cos(sy);
          const tracer = new THREE.Mesh(sharedTracerGeo, makeTrailMat(0xffe69c, 0.95));
          tracer.position.set(muzzlePos.x + sx * 0.6, muzzlePos.y, muzzlePos.z + sz * 0.6);
          tracer.rotation.y = sy;
          fxGroup.add(tracer);
          pushBurst({
            mesh: tracer,
            age: 0,
            duration: flightDur,
            kind: "tracer",
            vx: sx * bulletSpeed,
            vy: (Math.random() - 0.5) * 2.5,
            vz: sz * bulletSpeed,
          });
        }
        if (hitPoint) {
          spawnBloodBurst(hitPoint, isShotgun ? 1.5 : 1.0);
          spawnHitSparks(hitPoint, 0xffd166);
        } else {
          // Concrete/asphalt ricochet spark at range end
          const endPt = { x: muzzlePos.x + fwdX * Math.min(18, weapon.reachM), y: Math.max(groundAt(muzzlePos.x + fwdX * 14, muzzlePos.z + fwdZ * 14) + 0.15, muzzlePos.y - 0.25), z: muzzlePos.z + fwdZ * Math.min(18, weapon.reachM) };
          spawnHitSparks(endPt, 0xffe08a);
        }
      } else if (weapon.id === "taser_gun") {
        // Long-range electric pulse beam from taser muzzle (reuses pre-allocated geometry)
        const beamLen = Math.max(2.5, Math.min(bestHitDist, 14));
        const beam = new THREE.Mesh(sharedTaserBeamGeo, makeTrailMat(weapon.trailColor, 0.95));
        beam.scale.z = beamLen;
        beam.position.set(muzzlePos.x + fwdX * (beamLen * 0.5 + 0.06), muzzlePos.y, muzzlePos.z + fwdZ * (beamLen * 0.5 + 0.06));
        beam.rotation.y = yaw;
        fxGroup.add(beam);
        pushBurst({ mesh: beam, age: 0, duration: 0.22, kind: "beam" });
        triggerImpactLight(muzzlePos, 0x00e5ff, 9, 10, 0.12);
        if (hitPoint) spawnHitSparks(hitPoint, 0x72efdd);
      } else if (weapon.id === "butterfly_swords" || weapon.id === "dragon_staff" || weapon.id === "tactical_baton") {
        // Grounded realistic GTA 6 / Sleeping Dogs melee: zero cartoon magic rings or glowing floor discs!
        // Only crisp metallic/impact sparks + directional blood spray on actual contact.
        if (hitPoint) {
          spawnHitSparks(hitPoint, 0xffe4a3);
          if (isHeavy) spawnHitSparks({ x: hitPoint.x, y: hitPoint.y + 0.15, z: hitPoint.z }, 0xffb347);
          spawnBloodBurst(hitPoint, isHeavy ? 1.25 : 0.75);
        }
      } else {
        // Grounded Wing Chun / Lion Shield physical impact: crisp contact sparks only, no glowing magic rings.
        if (hitPoint) {
          spawnHitSparks(hitPoint, 0xffe09e);
          if (isHeavy) spawnBloodBurst(hitPoint, 0.85);
        }
      }

      const finalDamage = Math.round(weapon.damage * (headshot ? 2.0 : 1.0) * (isHeavy ? 1.75 : 1.0));
      const finalLabel = headshot ? `💀 爆头暴击 · ${moveLabel}` : isHeavy ? `⚡ 重击破防 · ${moveLabel}` : moveLabel;

      const ammoStateAfter = getAmmoState();
      if (weapon.magSize && ammoStateAfter.ammo === 0) {
        reloadUntil = now + 1050;
      }

      const near = this.nearestEncounter(pos, weapon.reachM);
      if (near && (near.category === "kungfu_spar" || near.category === "police_patrol")) {
        spawnHitSparks({ x: near.x, y: groundAt(near.x, near.z) + 1.0, z: near.z }, weapon.trailColor);
        return {
          fired: true,
          hitEncounter: this.completeEncounter(near.id),
          hitTargetIds,
          hitPoint: hitPoint ?? { x: near.x, y: groundAt(near.x, near.z) + 1.0, z: near.z },
          damage: finalDamage,
          headshot,
          heavy: isHeavy,
          moveLabel: finalLabel,
          weapon,
          comboStep: currentStep,
          ammoState: getAmmoState(),
        };
      }
      return {
        fired: true,
        hitEncounter: null,
        hitTargetIds,
        hitPoint,
        damage: finalDamage,
        headshot,
        heavy: isHeavy,
        moveLabel: finalLabel,
        weapon,
        comboStep: currentStep,
        ammoState: getAmmoState(),
      };
    },
    triggerFireworkShow(pos) {
      const baseY = (pos.y ?? groundAt(pos.x, pos.z)) + 16;
      const colors = [0xff4d6d, 0xffbe0b, 0x00e5ff, 0x72efdd, 0x9d4edd];
      for (let b = 0; b < 3; b++) {
        const count = 56;
        const positions = new Float32Array(count * 3);
        const velocities = new Float32Array(count * 3);
        const bx = pos.x + (b - 1) * 7;
        const by = baseY + (b % 2) * 5;
        const bz = pos.z - 8 + b * 4;
        for (let i = 0; i < count; i++) {
          positions[i * 3] = bx;
          positions[i * 3 + 1] = by;
          positions[i * 3 + 2] = bz;
          const theta = Math.random() * Math.PI * 2;
          const phi = Math.random() * Math.PI;
          const speed = 6 + Math.random() * 11;
          velocities[i * 3] = Math.sin(phi) * Math.cos(theta) * speed;
          velocities[i * 3 + 1] = Math.cos(phi) * speed + 4;
          velocities[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        const mat = new THREE.PointsMaterial({
          color: colors[(b + Math.floor(Math.random() * colors.length)) % colors.length]!,
          size: 0.65,
          transparent: true,
          opacity: 0.95,
        });
        const pts = new THREE.Points(geo, mat);
        fxGroup.add(pts);
        activeBursts.push({ mesh: pts, age: 0, duration: 1.85, kind: "firework", velocities });
      }
    },
    nearestEncounter(pos, radius = 9.5) {
      let best: StreetEncounter | null = null;
      let bestD = radius;
      for (const enc of encounters) {
        if (enc.completed) continue;
        const d = Math.hypot(enc.x - pos.x, enc.z - pos.z);
        if (d <= bestD) {
          bestD = d;
          best = enc;
        }
      }
      return best;
    },
    completeEncounter(id: string) {
      const enc = encounters.find((e) => e.id === id && !e.completed);
      if (!enc) return null;
      enc.completed = true;
      const vis = encounterVisuals.find((v) => v.encounter.id === id);
      if (vis) vis.holder.visible = false;
      return enc;
    },
    dispose() {
      disposeActors();
      clearChildren(venueGroup);
      clearChildren(nightMarketGroup);
      clearChildren(encounterGroup);
      root.removeFromParent();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
