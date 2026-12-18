/**
 * Bay Area Life — Unified 11-City Gameplay Core Engine (`#world2`)
 *
 * Implements the complete 11-city Greater Bay Area life simulation architecture:
 *  1. 3 Play Modes: Real Life / Sandbox / Career Challenge
 *  2. 11-City Differentiated Economies & Cross-City Industry Chain (4-stage orders)
 *  3. 12 Unified Cross-City Careers + 6 Core Skills (Lv.1–5 promotion ladder)
 *  4. 6 Core Repeatable Gameplay Loops (City Work, Delivery, Business Ops, Creative Media, Mountain, Ocean)
 *  5. 5 Ownable & Operable Businesses (linked directly to street-level 1:1 Cafe/Restaurant/Office/Villa!)
 *  6. 6 Rotating Bay Area Dynamic World Events (affecting city pay, supply chain margins & tips)
 *  7. 6 Persistent Cross-City NPC Contacts (affinity 0–100 unlocking real supply chain & trade perks)
 */

import type { ZhuyahomeShowcaseId } from "../data/zhuyahomeShowcases";

export type GbaCityCode = "sz" | "hk" | "mo" | "gz" | "zh" | "fs" | "dg" | "hz" | "zs" | "jm" | "zq";
export type GbaPlayMode = "real_life" | "sandbox" | "career_challenge";
export type GbaSkillId = "tech" | "commerce" | "culinary" | "creative" | "outdoor" | "social";
export type GbaLoopId = "city_work" | "delivery" | "business_ops" | "creative_media" | "mountain_explore" | "ocean_life";

export interface GbaCityEconomy {
  id: GbaCityCode;
  name: string;
  emoji: string;
  industries: string[];
  signaturePlay: string;
  costOfLiving: number;
  currencyLabel: string;
  chainRole: string;
  /** Primary career bonus skill when working in this city (+20% city specialization). */
  bonusSkill: GbaSkillId;
  /** Signature 1:1 PBR interior showcase mounted for this city. */
  signatureShowcaseId: ZhuyahomeShowcaseId;
  signatureShowcaseLabel: string;
}

export interface GbaCareerDef {
  id: string;
  title: string;
  city: GbaCityCode;
  emoji: string;
  industry: string;
  skill: GbaSkillId;
  basePay: number;
  energyCost: number;
  desc: string;
  loopId: GbaLoopId;
}

export interface GbaCoreLoopDef {
  id: GbaLoopId;
  emoji: string;
  name: string;
  steps: string;
  verifies: string;
  recommendedCity: GbaCityCode;
  actionLabel: string;
  /** Optional street-level 1:1 showcase slotId to jump directly into. */
  showcaseSlotId?: string;
}

export interface GbaSupplyChainBlueprint {
  id: string;
  name: string;
  emoji: string;
  category: "tech_hardware" | "lingnan_agro" | "marine_aviation";
  stages: ReadonlyArray<{
    city: GbaCityCode;
    cityName: string;
    role: string;
    costYuan: number;
    energyCost: number;
  }>;
  basePayoutYuan: number;
  desc: string;
}

export interface ActiveSupplyChainBatch {
  uid: string;
  blueprintId: string;
  stageIndex: number; // 0..stages.length (when === stages.length, settled!)
  totalInvested: number;
  startedDay: number;
}

export interface GbaBusinessDef {
  id: string;
  name: string;
  emoji: string;
  city: GbaCityCode;
  buyPrice: number;
  stockCost: number;
  baseDailyRevenue: number;
  staffHireCost: number;
  maxStaff: number;
  /** Optional landed street-level 1:1 showcase ID to walk straight into. */
  showcaseFloorplanId?: ZhuyahomeShowcaseId;
  desc: string;
}

export interface OwnedBusinessState {
  businessId: string;
  stock: number; // 0..100
  staffLevel: number; // 0..maxStaff
  totalProfit: number;
  daysOperated: number;
}

export interface GbaDynamicEvent {
  id: string;
  title: string;
  emoji: string;
  city: GbaCityCode | "all";
  desc: string;
  payMultiplier?: number;
  tradeMultiplier?: number;
  deliveryMultiplier?: number;
  affectedSkill?: GbaSkillId;
}

export interface GbaContactDef {
  id: string;
  name: string;
  role: string;
  city: GbaCityCode;
  emoji: string;
  perkDesc: string;
  perkKind: "factory_discount" | "hk_trade_bonus" | "cafe_revenue" | "career_boost" | "ocean_bonus" | "martial_energy";
}

export interface GbaLifeActionResult {
  ok: boolean;
  toast: string;
  deltaMoney?: number;
  deltaEnergy?: number;
  deltaMood?: number;
  deltaHunger?: number;
}

export interface GbaLifeState {
  version: number;
  mode: GbaPlayMode;
  activeCareerId: string;
  careerXp: Record<string, number>;
  skills: Record<GbaSkillId, number>;
  loopCounts: Record<GbaLoopId, number>;
  activeBatches: ActiveSupplyChainBatch[];
  completedBatches: number;
  ownedBusinesses: Record<string, OwnedBusinessState>;
  activeEventIndex: number;
  lastSettledDay: number;
  contactAffinity: Record<string, number>;
  totalLifetimeEarned: number;
  creativeFollowers: number;
}

// ── 11-City Differentiated Economy Profiles ──────────────────────────────────
export const GBA_CITY_ECONOMIES: readonly GbaCityEconomy[] = [
  { id: "sz", name: "深圳", emoji: "🏙️", industries: ["AI", "互联网", "科技", "金融"], signaturePlay: "科技创业 · 软件研发 · 电子设计", costOfLiving: 1.20, currencyLabel: "CNY ¥", chainRole: "研发与产品设计", bonusSkill: "tech", signatureShowcaseId: "set_office", signatureShowcaseLabel: "南山科技研发总部" },
  { id: "hk", name: "香港", emoji: "🇭🇰", industries: ["金融", "国际贸易", "航运", "影视"], signaturePlay: "国际贸易结汇 · 都市生活 · 山海探索", costOfLiving: 1.35, currencyLabel: "HKD / ¥", chainRole: "国际贸易与金融结算", bonusSkill: "commerce", signatureShowcaseId: "set_office_lobby", signatureShowcaseLabel: "中环金融写字楼大堂" },
  { id: "mo", name: "澳门", emoji: "🇲🇴", industries: ["酒店", "旅游", "会展", "演艺"], signaturePlay: "酒店经营 · 演艺创作 · 文旅度假", costOfLiving: 1.30, currencyLabel: "MOP / ¥", chainRole: "高端文旅消费", bonusSkill: "creative", signatureShowcaseId: "set_hotel", signatureShowcaseLabel: "五星度假酒店套房" },
  { id: "gz", name: "广州", emoji: "🗼", industries: ["商贸", "汽车", "医疗", "美食"], signaturePlay: "商贸批发枢纽 · 广式餐饮 · 文化生活", costOfLiving: 1.10, currencyLabel: "CNY ¥", chainRole: "商贸批发与渠道销售", bonusSkill: "culinary", signatureShowcaseId: "set_restaurant", signatureShowcaseLabel: "西关宴福楼茶楼" },
  { id: "zh", name: "珠海", emoji: "✈️", industries: ["航空", "旅游", "海洋产业"], signaturePlay: "通航飞行 · 游艇出海 · 海岛探索", costOfLiving: 1.05, currencyLabel: "CNY ¥", chainRole: "航空与海洋产业", bonusSkill: "outdoor", signatureShowcaseId: "villa_glass", signatureShowcaseLabel: "情侣路全景玻璃海景墅" },
  { id: "fs", name: "佛山", emoji: "🥋", industries: ["制造", "家具", "陶瓷", "武术"], signaturePlay: "工厂经营 · 咏春武术 · 家具设计", costOfLiving: 0.95, currencyLabel: "CNY ¥", chainRole: "工业制造与家居生产", bonusSkill: "outdoor", signatureShowcaseId: "set_gym", signatureShowcaseLabel: "岭南武馆与体能中心" },
  { id: "dg", name: "东莞", emoji: "🏭", industries: ["电子制造", "供应链", "跨境电商"], signaturePlay: "电子代工排产 · 工业自动化 · 供应链", costOfLiving: 0.95, currencyLabel: "CNY ¥", chainRole: "电子制造基地", bonusSkill: "tech", signatureShowcaseId: "set_market", signatureShowcaseLabel: "智造供应链展销中心" },
  { id: "hz", name: "惠州", emoji: "🌊", industries: ["石化", "电子", "旅游", "渔业"], signaturePlay: "滨海深潜 · 叉鱼海钓 · 登山民宿", costOfLiving: 0.85, currencyLabel: "CNY ¥", chainRole: "工业与山海旅游", bonusSkill: "outdoor", signatureShowcaseId: "villa_pbr", signatureShowcaseLabel: "双月湾山海度假民宿" },
  { id: "zs", name: "中山", emoji: "💡", industries: ["灯饰", "家电", "配套制造"], signaturePlay: "灯饰产品设计 · 配套生产 · 商业经营", costOfLiving: 0.90, currencyLabel: "CNY ¥", chainRole: "精密配套生产", bonusSkill: "commerce", signatureShowcaseId: "set_cafe", signatureShowcaseLabel: "现代灯饰美学咖啡厅" },
  { id: "jm", name: "江门", emoji: "🌾", industries: ["农业", "渔业", "侨乡文旅"], signaturePlay: "生态农场 · 乡村生活 · 古建筑探索", costOfLiving: 0.82, currencyLabel: "CNY ¥", chainRole: "农业渔业供给", bonusSkill: "culinary", signatureShowcaseId: "set_bar", signatureShowcaseLabel: "侨乡骑楼复古酒馆" },
  { id: "zq", name: "肇庆", emoji: "⛰️", industries: ["生态农业", "山地旅游", "制造"], signaturePlay: "山地探险 · 露营种植 · 生态经营", costOfLiving: 0.80, currencyLabel: "CNY ¥", chainRole: "农业与山地生态", bonusSkill: "outdoor", signatureShowcaseId: "set_library", signatureShowcaseLabel: "砚洲书院生态阅读馆" },
];

export const GBA_SKILL_LABELS: Record<GbaSkillId, { name: string; emoji: string }> = {
  tech: { name: "科技研发", emoji: "💻" },
  commerce: { name: "商业运营", emoji: "📈" },
  culinary: { name: "餐饮厨艺", emoji: "🍳" },
  creative: { name: "创意影音", emoji: "🎬" },
  outdoor: { name: "户外体能", emoji: "⛰️" },
  social: { name: "人脉社交", emoji: "🤝" },
};

// ── 12 Unified Cross-City Flagship Careers ───────────────────────────────────
export const GBA_CAREERS: readonly GbaCareerDef[] = [
  { id: "sz_ai_engineer", title: "AI 与全栈研发工程师", city: "sz", emoji: "🤖", industry: "科技研发", skill: "tech", basePay: 560, energyCost: 18, desc: "在南山科技园编写大模型与硬件固件，推动跨城科技研发立项", loopId: "city_work" },
  { id: "sz_startup_founder", title: "湾区科技创业创始人", city: "sz", emoji: "🚀", industry: "创业管理", skill: "commerce", basePay: 640, energyCost: 22, desc: "统筹深圳研发、东莞制造与香港外贸结汇，打造大湾区独角兽", loopId: "business_ops" },
  { id: "dg_supply_manager", title: "电子制造供应链主管", city: "dg", emoji: "🏭", industry: "智能制造", skill: "tech", basePay: 480, energyCost: 16, desc: "调度东莞电子产线与跨境电商物流，压缩制造周期与成本", loopId: "business_ops" },
  { id: "fs_martial_craft", title: "岭南武馆教练 / 家具设计师", city: "fs", emoji: "🥋", industry: "制造文化", skill: "outdoor", basePay: 450, energyCost: 16, desc: "上午设计实木家具工艺，下午在佛山武馆教授咏春与体能课", loopId: "city_work" },
  { id: "gz_dining_chef", title: "广式茶楼与餐厅主理人", city: "gz", emoji: "🥟", industry: "商贸餐饮", skill: "culinary", basePay: 500, energyCost: 17, desc: "在广州商贸枢纽研发广式点心与宴席菜品，联动大堂门店盈利", loopId: "business_ops" },
  { id: "hk_intl_trader", title: "维港国际贸易与金融顾问", city: "hk", emoji: "🌐", industry: "金融外贸", skill: "commerce", basePay: 680, energyCost: 20, desc: "对接香港离岸贸易与跨境结汇，放大全湾区供应链出口利润", loopId: "city_work" },
  { id: "mo_resort_director", title: "澳门五星度假酒店经理", city: "mo", emoji: "🏨", industry: "文旅演艺", skill: "social", basePay: 600, energyCost: 18, desc: "运营高端度假酒店、会展演艺与大湾区游客接待体验", loopId: "creative_media" },
  { id: "zh_aviation_captain", title: "通航飞行员与游艇船长", city: "zh", emoji: "✈️", industry: "航空海洋", skill: "outdoor", basePay: 620, energyCost: 19, desc: "驾驶低空飞行器与珠海游艇，承接海岛巡航与航展观光任务", loopId: "ocean_life" },
  { id: "hz_dive_host", title: "滨海潜水教练与民宿主", city: "hz", emoji: "🤿", industry: "山海文旅", skill: "outdoor", basePay: 460, energyCost: 16, desc: "带队惠州海潜、叉鱼海钓并打理海景民宿，兼顾收入与度假", loopId: "ocean_life" },
  { id: "zs_lighting_designer", title: "中山现代灯饰产品设计师", city: "zs", emoji: "💡", industry: "产品设计", skill: "creative", basePay: 470, energyCost: 15, desc: "设计建筑级灯饰与智能家电外观，直供大湾区样板别墅与展厅", loopId: "creative_media" },
  { id: "jm_eco_farmer", title: "江门岭南生态农场主", city: "jm", emoji: "🌾", industry: "农渔文旅", skill: "culinary", basePay: 420, energyCost: 14, desc: "经营有机果园与渔塘，向广州商贸枢纽与餐厅直供新鲜食材", loopId: "mountain_explore" },
  { id: "zq_mountain_guide", title: "肇庆山地探险与露营领队", city: "zq", emoji: "⛺", industry: "生态户外", skill: "outdoor", basePay: 440, energyCost: 16, desc: "策划山地攀登、星空露营与野外射箭探险路线", loopId: "mountain_explore" },
];

// ── 6 Core Repeatable Playable Loops ─────────────────────────────────────────
export const GBA_CORE_LOOPS: readonly GbaCoreLoopDef[] = [
  { id: "city_work", emoji: "💼", name: "城市打工与职场晋升", steps: "租房 → 11城求职 → 打卡上班/技能成长 → 升职加薪 → 购房装修", verifies: "人生 · 经济 · 职场", recommendedCity: "sz", actionLabel: "执行今日班次", showcaseSlotId: "street_set_office" },
  { id: "delivery", emoji: "🛵", name: "同城外卖与极速配送", steps: "接单 → 驾车/骑行穿城 → 取餐 → 准时送达 → 运费与小费结算", verifies: "交通 · 街区流送 · 兼职", recommendedCity: "sz", actionLabel: "接一单极速配送" },
  { id: "business_ops", emoji: "🍽️", name: "1:1 商业门店经营", steps: "开店 → 采购库存 → 雇佣员工 → 1:1实景经营 → 每日净利结算", verifies: "1:1室内 · 商业 · 产业链", recommendedCity: "gz", actionLabel: "巡店与补货", showcaseSlotId: "street_set_restaurant" },
  { id: "creative_media", emoji: "📸", name: "音乐摄影与内容创作", steps: "街拍/航拍/演奏 → 制作湾区大片 → 发布涨粉 → 流量与商单变现", verifies: "摄影 · 音频 · 社交", recommendedCity: "hk", actionLabel: "发布一期创作" },
  { id: "mountain_explore", emoji: "⛰️", name: "山地探索与户外露营", steps: "自驾进山 → 徒步/射箭/狩猎 → 星空露营 → 生态采集变现", verifies: "地形 · 户外 · 物理交互", recommendedCity: "zq", actionLabel: "开启山地探险" },
  { id: "ocean_life", emoji: "🌊", name: "海洋潜水与游艇渔业", steps: "出海巡航 → 深潜/海钓/叉鱼 → 渔获交易 → 滨海别墅度假", verifies: "水体 · 海洋经济 · 度假", recommendedCity: "hz", actionLabel: "出海渔获结算" },
];

// ── 11-City Cross-City Supply Chain Blueprints (4-stage real profit chain) ───
export const GBA_SUPPLY_CHAINS: readonly GbaSupplyChainBlueprint[] = [
  {
    id: "chain_ai_gadget",
    name: "智能穿戴硬件 · 跨城智造链",
    emoji: "📱",
    category: "tech_hardware",
    stages: [
      { city: "sz", cityName: "深圳", role: "AI 研发与工业设计", costYuan: 320, energyCost: 10 },
      { city: "dg", cityName: "东莞", role: "电子贴片与整机制造", costYuan: 480, energyCost: 10 },
      { city: "gz", cityName: "广州", role: "商贸枢纽渠道批发", costYuan: 260, energyCost: 8 },
      { city: "hk", cityName: "香港", role: "国际贸易离岸结汇", costYuan: 180, energyCost: 8 },
    ],
    basePayoutYuan: 2480,
    desc: "深圳研发 → 东莞制造 → 广州商贸 → 香港结汇，完整体验大湾区世界工厂到国际贸易的高毛利闭环。",
  },
  {
    id: "chain_smart_home",
    name: "全屋智能灯饰家具 · 佛中联产链",
    emoji: "🛋️",
    category: "tech_hardware",
    stages: [
      { city: "sz", cityName: "深圳", role: "智能家居方案设计", costYuan: 260, energyCost: 8 },
      { city: "fs", cityName: "佛山", role: "高端实木家具制造", costYuan: 420, energyCost: 10 },
      { city: "zs", cityName: "中山", role: "现代灯饰精密配套", costYuan: 240, energyCost: 8 },
      { city: "mo", cityName: "澳门", role: "五星度假酒店整装交付", costYuan: 160, energyCost: 8 },
    ],
    basePayoutYuan: 2180,
    desc: "深圳设计 → 佛山家具 → 中山灯饰 → 澳门五星酒店整装交付。",
  },
  {
    id: "chain_lingnan_fresh",
    name: "岭南山海臻鲜 · 农渔商贸链",
    emoji: "🦞",
    category: "lingnan_agro",
    stages: [
      { city: "jm", cityName: "江门", role: "生态农场鲜果采收", costYuan: 180, energyCost: 8 },
      { city: "hz", cityName: "惠州", role: "深海渔业冷链直采", costYuan: 260, energyCost: 10 },
      { city: "gz", cityName: "广州", role: "食在广州批发集散", costYuan: 160, energyCost: 8 },
      { city: "hk", cityName: "香港", role: "港澳高端餐饮直供结算", costYuan: 120, energyCost: 6 },
    ],
    basePayoutYuan: 1560,
    desc: "江门农场 + 惠州海鲜 → 广州批发 → 港澳高端餐桌，低门槛稳健现金流。",
  },
];

// ── 5 Ownable & Operable Businesses (linked directly to landed 1:1 showcases!) ─
export const GBA_BUSINESSES: readonly GbaBusinessDef[] = [
  { id: "biz_yunheng_cafe", name: "云横咖啡馆 (1:1 实景店)", emoji: "☕", city: "sz", buyPrice: 1200, stockCost: 180, baseDailyRevenue: 420, staffHireCost: 500, maxStaff: 3, showcaseFloorplanId: "set_cafe", desc: "直连街面 1:1 玻璃门面咖啡馆，进货咖啡豆与甜点、雇佣咖啡师实现每日自动营收" },
  { id: "biz_yanfu_restaurant", name: "宴福楼广式餐厅 (1:1 实景店)", emoji: "🍽️", city: "gz", buyPrice: 2400, stockCost: 320, baseDailyRevenue: 780, staffHireCost: 750, maxStaff: 3, showcaseFloorplanId: "set_restaurant", desc: "直连街面 1:1 骑楼大堂+VIP包间餐厅，高客单价餐饮旗舰现金牛" },
  { id: "biz_tech_studio", name: "南山 AI 科技工作室 (1:1 实景)", emoji: "💻", city: "sz", buyPrice: 3200, stockCost: 360, baseDailyRevenue: 980, staffHireCost: 900, maxStaff: 3, showcaseFloorplanId: "set_office", desc: "直连 28 工位 1:1 办公室，研发软件产品并持续获取湾区企业订阅分成" },
  { id: "biz_dg_factory", name: "东莞智能电子代工厂 (1:1 实景)", emoji: "🏭", city: "dg", buyPrice: 2800, stockCost: 300, baseDailyRevenue: 860, staffHireCost: 800, maxStaff: 3, showcaseFloorplanId: "set_market", desc: "承接大湾区跨城电子订单，直连 1:1 供应链展销实景，同时为你的供应链制造环节额外减免 12% 成本" },
  { id: "biz_hz_seaview_bnb", name: "惠州山海度假民宿", emoji: "🏖️", city: "hz", buyPrice: 1900, stockCost: 220, baseDailyRevenue: 620, staffHireCost: 600, maxStaff: 3, showcaseFloorplanId: "villa_pbr", desc: "海景别墅民宿与潜水度假体验，港澳及深圳周末客流稳定" },
];

// ── 6 Rotating Bay Area Dynamic Macro Events ─────────────────────────────────
export const GBA_DYNAMIC_EVENTS: readonly GbaDynamicEvent[] = [
  { id: "evt_sz_hitech_fair", title: "深圳高交会 · 科技风口周", emoji: "🚀", city: "sz", desc: "深圳科技与研发类班次收益 +35%，智能硬件供应链结汇 +20%", payMultiplier: 1.35, tradeMultiplier: 1.20, affectedSkill: "tech" },
  { id: "evt_gz_canton_fair", title: "广州广交会 · 国际商贸旺季", emoji: "🌐", city: "gz", desc: "跨城供应链结汇利润 +40%，商贸与餐饮门店日营收大幅上涨", payMultiplier: 1.25, tradeMultiplier: 1.40, affectedSkill: "commerce" },
  { id: "evt_zh_airshow", title: "中国航展（珠海）· 低空热潮", emoji: "✈️", city: "zh", desc: "珠海与户外航空海洋职业收益 +35%，创意航拍粉丝翻倍", payMultiplier: 1.35, affectedSkill: "outdoor" },
  { id: "evt_typhoon_alert", title: "南海台风外围 · 同城配送暴涨", emoji: "🌧️", city: "all", desc: "大湾区多城降雨，同城外卖配送费与小费 +50%，室内门店外卖单量上升", deliveryMultiplier: 1.50, payMultiplier: 1.15 },
  { id: "evt_fs_kungfu", title: "佛山岭南武术文化节", emoji: "🥋", city: "fs", desc: "佛山制造与文旅热度攀升，户外体能与家居供应链收益 +30%", payMultiplier: 1.30, tradeMultiplier: 1.18, affectedSkill: "outdoor" },
  { id: "evt_hkmo_golden", title: "港澳黄金周 · 文旅消费高峰", emoji: "✨", city: "hk", desc: "香港结汇、澳门酒店与全湾区商业门店日营收 +35%", payMultiplier: 1.35, tradeMultiplier: 1.30, affectedSkill: "social" },
];

// ── 6 Persistent Cross-City NPC Contacts ─────────────────────────────────────
export const GBA_CONTACTS: readonly GbaContactDef[] = [
  { id: "npc_lin_vc", name: "林致远", role: "南山硬科技投资人", city: "sz", emoji: "🕶️", perkDesc: "好感 ≥ 40：科技/商业职业班次薪资 +15%", perkKind: "career_boost" },
  { id: "npc_chen_factory", name: "陈建国", role: "东莞电子厂长", city: "dg", emoji: "🔧", perkDesc: "好感 ≥ 40：跨城供应链制造阶段成本 -15%", perkKind: "factory_discount" },
  { id: "npc_ho_trader", name: "何婉仪", role: "中环国际贸易总监", city: "hk", emoji: "💼", perkDesc: "好感 ≥ 40：香港/澳门供应链终局结汇 +18%", perkKind: "hk_trade_bonus" },
  { id: "npc_leung_chef", name: "梁师傅", role: "西关老字号点心总厨", city: "gz", emoji: "👨‍🍳", perkDesc: "好感 ≥ 40：咖啡馆与餐厅门店日营收 +20%", perkKind: "cafe_revenue" },
  { id: "npc_ye_diver", name: "叶海生", role: "惠州双月湾首席潜导", city: "hz", emoji: "🤿", perkDesc: "好感 ≥ 40：海洋与山地户外收益 +20%", perkKind: "ocean_bonus" },
  { id: "npc_ip_master", name: "叶志明", role: "佛山咏春拳馆馆主", city: "fs", emoji: "🥋", perkDesc: "好感 ≥ 40：所有工作与探险精力消耗 -20%", perkKind: "martial_energy" },
];

const STORAGE_KEY = "world2:gba-life-engine:v1";

export function createInitialGbaLifeState(): GbaLifeState {
  return {
    version: 1,
    mode: "real_life",
    activeCareerId: "sz_ai_engineer",
    careerXp: { sz_ai_engineer: 0 },
    skills: { tech: 12, commerce: 10, culinary: 8, creative: 10, outdoor: 10, social: 10 },
    loopCounts: {
      city_work: 0,
      delivery: 0,
      business_ops: 0,
      creative_media: 0,
      mountain_explore: 0,
      ocean_life: 0,
    },
    activeBatches: [],
    completedBatches: 0,
    ownedBusinesses: {},
    activeEventIndex: 0,
    lastSettledDay: 1,
    contactAffinity: {
      npc_lin_vc: 20,
      npc_chen_factory: 15,
      npc_ho_trader: 10,
      npc_leung_chef: 15,
      npc_ye_diver: 10,
      npc_ip_master: 15,
    },
    totalLifetimeEarned: 0,
    creativeFollowers: 120,
  };
}

export interface GbaLifeEngine {
  snapshot(): GbaLifeState;
  getCurrentEvent(): GbaDynamicEvent;
  getCareerLevel(careerId: string): number;
  setPlayMode(mode: GbaPlayMode): GbaLifeActionResult;
  selectCareer(careerId: string): GbaLifeActionResult;
  /** Execute a career work shift in the given current city. */
  workCareerShift(currentCity: GbaCityCode, currentEnergy: number): GbaLifeActionResult;
  /** Execute one of the 6 core loops (delivery / creative / mountain / ocean / work / biz). */
  runQuickLoopAction(loopId: GbaLoopId, currentCity: GbaCityCode, currentEnergy: number): GbaLifeActionResult;
  /** Start a new 4-stage cross-city supply chain batch. */
  startSupplyChain(blueprintId: string, currentMoney: number, currentDay: number): GbaLifeActionResult;
  /** Advance an active supply chain batch to the next city stage (or settle final payout!). */
  advanceSupplyChain(batchUid: string, currentMoney: number, currentEnergy: number): GbaLifeActionResult;
  /** Purchase a business asset. */
  buyBusiness(businessId: string, currentMoney: number): GbaLifeActionResult;
  /** Restock inventory (+50 stock) for an owned business. */
  restockBusiness(businessId: string, currentMoney: number): GbaLifeActionResult;
  /** Hire / upgrade staff (+1 staffLevel) for an owned business. */
  upgradeBusinessStaff(businessId: string, currentMoney: number): GbaLifeActionResult;
  /** Interact / socialize with a cross-city NPC contact (+12 affinity). */
  meetContact(contactId: string, currentMoney: number, withGift?: boolean): GbaLifeActionResult;
  /** Called on game-day rollover: settles daily net revenue for all owned businesses & rotates Bay Area dynamic event! */
  settleNewDay(newDay: number): { netProfit: number; event: GbaDynamicEvent; summary: string };
  /** Record passive loop completion from 3D world gameplay (e.g., fishing, delivery, metro, studio). */
  recordExternalLoop(loopId: GbaLoopId, skill?: GbaSkillId, skillGain?: number): void;
  /** Save current state to localStorage. */
  persist(): void;
}

export function createGbaLifeEngine(initial?: Partial<GbaLifeState>, storage?: Storage | null): GbaLifeEngine {
  let state: GbaLifeState = createInitialGbaLifeState();

  const resolvedStorage = storage !== undefined ? storage : (typeof window !== "undefined" ? window.localStorage : null);
  if (resolvedStorage) {
    try {
      const raw = resolvedStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<GbaLifeState>;
        state = {
          ...state,
          ...parsed,
          skills: { ...state.skills, ...(parsed.skills ?? {}) },
          loopCounts: { ...state.loopCounts, ...(parsed.loopCounts ?? {}) },
          careerXp: { ...state.careerXp, ...(parsed.careerXp ?? {}) },
          ownedBusinesses: { ...(parsed.ownedBusinesses ?? {}) },
          contactAffinity: { ...state.contactAffinity, ...(parsed.contactAffinity ?? {}) },
          activeBatches: Array.isArray(parsed.activeBatches) ? parsed.activeBatches : [],
        };
      }
    } catch {}
  }
  if (initial) {
    state = { ...state, ...initial };
  }

  function persist() {
    if (!resolvedStorage) return;
    try {
      resolvedStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
  }

  function getCurrentEvent(): GbaDynamicEvent {
    return GBA_DYNAMIC_EVENTS[state.activeEventIndex % GBA_DYNAMIC_EVENTS.length]!;
  }

  function getCareerLevel(careerId: string): number {
    const xp = state.careerXp[careerId] ?? 0;
    if (xp >= 450) return 5;
    if (xp >= 260) return 4;
    if (xp >= 130) return 3;
    if (xp >= 50) return 2;
    return 1;
  }

  function hasPerk(kind: GbaContactDef["perkKind"]): boolean {
    const c = GBA_CONTACTS.find((x) => x.perkKind === kind);
    return Boolean(c && (state.contactAffinity[c.id] ?? 0) >= 40);
  }

  function energyCostAdjusted(raw: number): number {
    if (state.mode === "sandbox") return Math.max(2, Math.round(raw * 0.35));
    return hasPerk("martial_energy") ? Math.max(4, Math.round(raw * 0.8)) : raw;
  }

  function addSkill(skill: GbaSkillId, delta: number) {
    state.skills[skill] = Math.min(100, (state.skills[skill] ?? 0) + delta);
  }

  return {
    snapshot: () => ({
      ...state,
      skills: { ...state.skills },
      loopCounts: { ...state.loopCounts },
      careerXp: { ...state.careerXp },
      ownedBusinesses: { ...state.ownedBusinesses },
      contactAffinity: { ...state.contactAffinity },
      activeBatches: state.activeBatches.map((b) => ({ ...b })),
    }),
    getCurrentEvent,
    getCareerLevel,

    setPlayMode(mode) {
      state.mode = mode;
      persist();
      const label = mode === "real_life" ? "真实人生" : mode === "sandbox" ? "自由沙盒" : "职业挑战";
      return {
        ok: true,
        toast: `🎮 已切换为【${label}】模式${mode === "sandbox" ? "（精力消耗大幅降低，自由畅玩 11 城）" : ""}`,
      };
    },

    selectCareer(careerId) {
      const def = GBA_CAREERS.find((c) => c.id === careerId);
      if (!def) return { ok: false, toast: "未找到该职业" };
      state.activeCareerId = def.id;
      if (state.careerXp[def.id] == null) state.careerXp[def.id] = 0;
      persist();
      const city = GBA_CITY_ECONOMIES.find((c) => c.id === def.city);
      return {
        ok: true,
        toast: `💼 已就职【${city?.name ?? def.city} · ${def.title}】（Lv.${getCareerLevel(def.id)}）`,
      };
    },

    workCareerShift(currentCity, currentEnergy) {
      const def = GBA_CAREERS.find((c) => c.id === state.activeCareerId) ?? GBA_CAREERS[0]!;
      const eCost = energyCostAdjusted(def.energyCost);
      if (currentEnergy < eCost) {
        return { ok: false, toast: `精力不足（需要 ${eCost}，当前 ${Math.round(currentEnergy)}），先回家睡觉或喝杯咖啡恢复吧！` };
      }
      const lvl = getCareerLevel(def.id);
      const evt = getCurrentEvent();
      const cityMatchBonus = currentCity === def.city ? 1.20 : 1.0;
      const evtBonus = (evt.city === def.city || evt.affectedSkill === def.skill) ? (evt.payMultiplier ?? 1.0) : 1.0;
      const perkBonus = (def.skill === "tech" || def.skill === "commerce") && hasPerk("career_boost") ? 1.15 : 1.0;
      const skillBonus = 1 + (state.skills[def.skill] ?? 0) * 0.005;
      const challengeBonus = state.mode === "career_challenge" ? 1.15 : 1.0;
      const pay = Math.round(def.basePay * (1 + (lvl - 1) * 0.22) * cityMatchBonus * evtBonus * perkBonus * skillBonus * challengeBonus);

      state.careerXp[def.id] = (state.careerXp[def.id] ?? 0) + 35;
      const nextLvl = getCareerLevel(def.id);
      addSkill(def.skill, 3);
      addSkill("social", 1);
      state.loopCounts[def.loopId] = (state.loopCounts[def.loopId] ?? 0) + 1;
      state.totalLifetimeEarned += pay;
      persist();

      const promo = nextLvl > lvl ? ` 🎉 晋升至 Lv.${nextLvl}！` : "";
      const homeCityTag = cityMatchBonus > 1 ? " · 本城产业加成 +20%" : "";
      return {
        ok: true,
        deltaMoney: pay,
        deltaEnergy: -eCost,
        deltaHunger: -10,
        deltaMood: 4,
        toast: `${def.emoji} 完成【${def.title}】班次，结算 ¥${pay}${homeCityTag}${promo}`,
      };
    },

    runQuickLoopAction(loopId, currentCity, currentEnergy) {
      if (loopId === "city_work") {
        return this.workCareerShift(currentCity, currentEnergy);
      }
      const evt = getCurrentEvent();
      if (loopId === "delivery") {
        const eCost = energyCostAdjusted(12);
        if (currentEnergy < eCost) return { ok: false, toast: "精力不足，先休息片刻再接外卖单！" };
        const mult = evt.deliveryMultiplier ?? 1.0;
        const pay = Math.round((145 + (state.skills.outdoor ?? 0) * 1.6) * mult);
        addSkill("outdoor", 2);
        addSkill("social", 1);
        state.loopCounts.delivery += 1;
        state.totalLifetimeEarned += pay;
        persist();
        return {
          ok: true,
          deltaMoney: pay,
          deltaEnergy: -eCost,
          deltaHunger: -8,
          deltaMood: 5,
          toast: `🛵 极速配送准时送达！结算运费+五星小费 ¥${pay}${mult > 1 ? "（天气补贴加成！）" : ""}`,
        };
      }
      if (loopId === "creative_media") {
        const eCost = energyCostAdjusted(12);
        if (currentEnergy < eCost) return { ok: false, toast: "精力不足，休息后再创作发布！" };
        const newFans = Math.round((45 + (state.skills.creative ?? 0) * 1.8) * (evt.id === "evt_zh_airshow" ? 1.8 : 1.0));
        state.creativeFollowers += newFans;
        const pay = Math.round(120 + state.creativeFollowers * 0.25);
        addSkill("creative", 3);
        addSkill("social", 2);
        state.loopCounts.creative_media += 1;
        state.totalLifetimeEarned += pay;
        persist();
        return {
          ok: true,
          deltaMoney: pay,
          deltaEnergy: -eCost,
          deltaMood: 10,
          toast: `📸 湾区摄影/音乐大片发布成功！涨粉 +${newFans}（总粉丝 ${state.creativeFollowers}），商单分成 ¥${pay}`,
        };
      }
      if (loopId === "mountain_explore") {
        const eCost = energyCostAdjusted(16);
        if (currentEnergy < eCost) return { ok: false, toast: "体力不足，先吃点东西再进山探险！" };
        const perk = hasPerk("ocean_bonus") ? 1.2 : 1.0;
        const pay = Math.round((240 + (state.skills.outdoor ?? 0) * 2.2) * perk);
        addSkill("outdoor", 3);
        state.loopCounts.mountain_explore += 1;
        state.totalLifetimeEarned += pay;
        persist();
        return {
          ok: true,
          deltaMoney: pay,
          deltaEnergy: -eCost,
          deltaHunger: -12,
          deltaMood: 14,
          toast: `⛰️ 完成山地露营与生态采集！心情 +14，生态特产变现 ¥${pay}`,
        };
      }
      if (loopId === "ocean_life") {
        const eCost = energyCostAdjusted(16);
        if (currentEnergy < eCost) return { ok: false, toast: "体力不足，先恢复精力再出海深潜！" };
        const perk = hasPerk("ocean_bonus") ? 1.2 : 1.0;
        const pay = Math.round((290 + (state.skills.outdoor ?? 0) * 2.5) * perk);
        addSkill("outdoor", 3);
        addSkill("culinary", 1);
        state.loopCounts.ocean_life += 1;
        state.totalLifetimeEarned += pay;
        persist();
        return {
          ok: true,
          deltaMoney: pay,
          deltaEnergy: -eCost,
          deltaHunger: -10,
          deltaMood: 15,
          toast: `🌊 完成湾区深潜与海钓返航！渔获直供海鲜市场结算 ¥${pay}`,
        };
      }
      // business_ops quick inspect/promote
      const owned = Object.values(state.ownedBusinesses);
      if (owned.length === 0) {
        return { ok: false, toast: "你还没有门店，去「🏪 商业经营」开一家云横咖啡馆或宴福楼餐厅吧！" };
      }
      const bonus = owned.reduce((acc, b) => acc + (b.stock > 0 ? 110 + b.staffLevel * 45 : 30), 0);
      addSkill("commerce", 2);
      state.loopCounts.business_ops += 1;
      state.totalLifetimeEarned += bonus;
      persist();
      return {
        ok: true,
        deltaMoney: bonus,
        deltaEnergy: -energyCostAdjusted(10),
        deltaMood: 6,
        toast: `🍽️ 完成 ${owned.length} 家门店实景巡店与促销，现场额外增收 ¥${bonus}！`,
      };
    },

    startSupplyChain(blueprintId, currentMoney, currentDay) {
      const bp = GBA_SUPPLY_CHAINS.find((c) => c.id === blueprintId);
      if (!bp) return { ok: false, toast: "未找到该跨城产业链蓝图" };
      if (state.activeBatches.length >= 3) {
        return { ok: false, toast: "同时最多推进 3 笔跨城供应链订单，请先推进现有批次！" };
      }
      const first = bp.stages[0]!;
      if (currentMoney < first.costYuan) {
        return { ok: false, toast: `启动资金不足（需要 ¥${first.costYuan}）` };
      }
      const uid = `batch_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      state.activeBatches.push({
        uid,
        blueprintId: bp.id,
        stageIndex: 1,
        totalInvested: first.costYuan,
        startedDay: currentDay,
      });
      addSkill("commerce", 2);
      persist();
      return {
        ok: true,
        deltaMoney: -first.costYuan,
        deltaEnergy: -energyCostAdjusted(first.energyCost),
        toast: `${bp.emoji} 已在【${first.cityName}】完成第 1 环「${first.role}」（投入 ¥${first.costYuan}），下一站：${bp.stages[1]!.cityName}！`,
      };
    },

    advanceSupplyChain(batchUid, currentMoney, currentEnergy) {
      const idx = state.activeBatches.findIndex((b) => b.uid === batchUid);
      if (idx < 0) return { ok: false, toast: "该供应链批次不存在" };
      const batch = state.activeBatches[idx]!;
      const bp = GBA_SUPPLY_CHAINS.find((c) => c.id === batch.blueprintId);
      if (!bp) return { ok: false, toast: "产业链配置异常" };
      const stage = bp.stages[batch.stageIndex];
      if (!stage) return { ok: false, toast: "该批次已完结" };

      const eCost = energyCostAdjusted(stage.energyCost);
      if (currentEnergy < eCost) return { ok: false, toast: `精力不足（需要 ${eCost}）` };

      // Apply factory discount perks on manufacturing stages (dg/fs/zs)
      const isMfg = stage.city === "dg" || stage.city === "fs" || stage.city === "zs";
      let cost = stage.costYuan;
      if (isMfg && hasPerk("factory_discount")) cost = Math.round(cost * 0.85);
      if (isMfg && state.ownedBusinesses["biz_dg_factory"]) cost = Math.round(cost * 0.88);
      if (currentMoney < cost) return { ok: false, toast: `资金不足（本环节需 ¥${cost}）` };

      batch.totalInvested += cost;
      batch.stageIndex += 1;

      if (batch.stageIndex >= bp.stages.length) {
        // Final settlement!
        const evt = getCurrentEvent();
        const evtMult = evt.tradeMultiplier ?? 1.0;
        const hkPerk = hasPerk("hk_trade_bonus") ? 1.18 : 1.0;
        const skillMult = 1 + (state.skills.commerce ?? 0) * 0.006;
        const grossPayout = Math.round(bp.basePayoutYuan * evtMult * hkPerk * skillMult);
        const netDelta = grossPayout - cost;
        const netProfit = grossPayout - batch.totalInvested;

        state.activeBatches.splice(idx, 1);
        state.completedBatches += 1;
        state.loopCounts.business_ops += 1;
        addSkill("commerce", 5);
        addSkill("social", 2);
        state.totalLifetimeEarned += Math.max(0, grossPayout);
        persist();

        return {
          ok: true,
          deltaMoney: netDelta,
          deltaEnergy: -eCost,
          deltaMood: 12,
          toast: `🎉 【${bp.name}】在${stage.cityName}结汇成功！回款 ¥${grossPayout}（本批净赚 ¥${netProfit}）`,
        };
      }

      addSkill("commerce", 2);
      persist();
      const nextStage = bp.stages[batch.stageIndex]!;
      return {
        ok: true,
        deltaMoney: -cost,
        deltaEnergy: -eCost,
        toast: `🏭 已在【${stage.cityName}】完成「${stage.role}」（投入 ¥${cost}），下一站：${nextStage.cityName}·${nextStage.role}！`,
      };
    },

    buyBusiness(businessId, currentMoney) {
      const def = GBA_BUSINESSES.find((b) => b.id === businessId);
      if (!def) return { ok: false, toast: "未找到该商业资产" };
      if (state.ownedBusinesses[def.id]) return { ok: false, toast: `你已经拥有【${def.name}】了！` };
      if (currentMoney < def.buyPrice) return { ok: false, toast: `资金不足（盘下门店需要 ¥${def.buyPrice}）` };
      state.ownedBusinesses[def.id] = {
        businessId: def.id,
        stock: 60,
        staffLevel: 1,
        totalProfit: 0,
        daysOperated: 0,
      };
      addSkill("commerce", 4);
      state.loopCounts.business_ops += 1;
      persist();
      return {
        ok: true,
        deltaMoney: -def.buyPrice,
        deltaMood: 14,
        toast: `🎊 恭喜成为【${def.name}】老板！已自带 60% 首批库存，每天自动结算营收！`,
      };
    },

    restockBusiness(businessId, currentMoney) {
      const def = GBA_BUSINESSES.find((b) => b.id === businessId);
      const owned = state.ownedBusinesses[businessId];
      if (!def || !owned) return { ok: false, toast: "尚未拥有该门店" };
      if (owned.stock >= 100) return { ok: false, toast: "库存已满（100%）" };
      if (currentMoney < def.stockCost) return { ok: false, toast: `进货资金不足（需要 ¥${def.stockCost}）` };
      owned.stock = Math.min(100, owned.stock + 50);
      persist();
      return {
        ok: true,
        deltaMoney: -def.stockCost,
        toast: `📦 已为【${def.name}】补货，当前库存 ${owned.stock}%`,
      };
    },

    upgradeBusinessStaff(businessId, currentMoney) {
      const def = GBA_BUSINESSES.find((b) => b.id === businessId);
      const owned = state.ownedBusinesses[businessId];
      if (!def || !owned) return { ok: false, toast: "尚未拥有该门店" };
      if (owned.staffLevel >= def.maxStaff) return { ok: false, toast: "团队已满级！" };
      const cost = def.staffHireCost * owned.staffLevel;
      if (currentMoney < cost) return { ok: false, toast: `扩招资金不足（需要 ¥${cost}）` };
      owned.staffLevel += 1;
      addSkill("social", 2);
      persist();
      return {
        ok: true,
        deltaMoney: -cost,
        toast: `👥 【${def.name}】团队升级至 Lv.${owned.staffLevel}，日营收能力大幅提升！`,
      };
    },

    meetContact(contactId, currentMoney, withGift = false) {
      const def = GBA_CONTACTS.find((c) => c.id === contactId);
      if (!def) return { ok: false, toast: "未找到该人脉" };
      const giftCost = withGift ? 160 : 0;
      if (withGift && currentMoney < giftCost) return { ok: false, toast: `购买伴手礼需要 ¥${giftCost}` };
      const gain = withGift ? 20 : 10;
      const prev = state.contactAffinity[def.id] ?? 0;
      const next = Math.min(100, prev + gain);
      state.contactAffinity[def.id] = next;
      addSkill("social", withGift ? 3 : 2);
      persist();
      const unlocked = prev < 40 && next >= 40 ? ` 🌟 已解锁专属加成：${def.perkDesc}！` : "";
      return {
        ok: true,
        deltaMoney: -giftCost,
        deltaMood: 6,
        toast: `🤝 与【${def.name}（${def.role}）】交流愉快，好感度 ${prev} → ${next}！${unlocked}`,
      };
    },

    settleNewDay(newDay) {
      if (newDay <= state.lastSettledDay) {
        return { netProfit: 0, event: getCurrentEvent(), summary: "" };
      }
      const daysDelta = Math.min(7, newDay - state.lastSettledDay);
      state.lastSettledDay = newDay;
      state.activeEventIndex = (newDay - 1) % GBA_DYNAMIC_EVENTS.length;
      const evt = getCurrentEvent();

      let totalProfit = 0;
      const cafePerk = hasPerk("cafe_revenue") ? 1.20 : 1.0;
      const evtBizMult = evt.id === "evt_hkmo_golden" || evt.id === "evt_gz_canton_fair" ? 1.35 : 1.0;

      for (const owned of Object.values(state.ownedBusinesses)) {
        const def = GBA_BUSINESSES.find((b) => b.id === owned.businessId);
        if (!def) continue;
        for (let d = 0; d < daysDelta; d++) {
          if (owned.stock <= 0) continue;
          const isFood = def.id === "biz_yunheng_cafe" || def.id === "biz_yanfu_restaurant";
          const rev = Math.round(
            def.baseDailyRevenue *
              (1 + (owned.staffLevel - 1) * 0.35) *
              (isFood ? cafePerk : 1.0) *
              evtBizMult,
          );
          owned.stock = Math.max(0, owned.stock - 22);
          owned.totalProfit += rev;
          owned.daysOperated += 1;
          totalProfit += rev;
        }
      }
      if (totalProfit > 0) state.totalLifetimeEarned += totalProfit;
      persist();

      const summary =
        totalProfit > 0
          ? `🌅 第 ${newDay} 天日结：旗下门店净赚 ¥${totalProfit} · 今日大湾区动态：【${evt.title}】`
          : `🌅 第 ${newDay} 天大湾区动态：【${evt.title}】(${evt.desc})`;
      return { netProfit: totalProfit, event: evt, summary };
    },

    recordExternalLoop(loopId, skill, skillGain = 2) {
      state.loopCounts[loopId] = (state.loopCounts[loopId] ?? 0) + 1;
      if (skill) addSkill(skill, skillGain);
      persist();
    },

    persist,
  };
}
