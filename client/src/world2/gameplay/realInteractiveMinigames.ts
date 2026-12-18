/**
 * Real interactive mini-game logic & data for all 6 previously button-only activities:
 * 1. Entertainment Venues: Mixology (Bar), 4-Lane Rhythm (Nightclub/Dance), Acupoint Timing (Foot Spa/Tea)
 * 2. Sanhe Day-Labor Shifts: Electronics QC Line & Express Parcel City Sorting
 * 3. Live Commerce 30s Real-Time PK with Audience Q&A & Surge Windows
 * 4. Pet Capture Timing Ring & Hurdle Agility Race
 * 5. GBA Campus Course Exams & Multi-Choice Romantic Date Scenarios
 */

// ============================================================================
// 1. ENTERTAINMENT VENUES — MIXOLOGY, RHYTHM & ACUPOINT TIMING
// ============================================================================

export interface CocktailRecipe {
  id: string;
  name: string;
  ingredients: [string, string, string];
  price: number;
  mood: number;
}

export const BAR_INGREDIENTS: readonly string[] = [
  "单一麦芽威士忌",
  "伦敦干金酒",
  "岭南荔枝汁",
  "青柠汁",
  "烟熏苦精",
  "苏打水",
  "薄荷叶",
  "干冰橙皮",
];

export const VENUE_COCKTAIL_RECIPES: readonly CocktailRecipe[] = [
  {
    id: "smoky_old",
    name: "烟熏老式威士忌",
    ingredients: ["单一麦芽威士忌", "烟熏苦精", "干冰橙皮"],
    price: 98,
    mood: 28,
  },
  {
    id: "lychee_fizz",
    name: "维港荔枝金菲士",
    ingredients: ["伦敦干金酒", "岭南荔枝汁", "苏打水"],
    price: 88,
    mood: 26,
  },
  {
    id: "bay_mojito",
    name: "海上世界青柠特调",
    ingredients: ["伦敦干金酒", "青柠汁", "薄荷叶"],
    price: 78,
    mood: 24,
  },
];

export function scoreCocktailMix(recipe: CocktailRecipe, picked: readonly string[]): { exact: boolean; matched: number } {
  const matched = recipe.ingredients.filter((ing) => picked.includes(ing)).length;
  return { exact: matched === 3 && picked.length === 3, matched };
}

export interface TimingBarResult {
  grade: "perfect" | "good" | "miss";
  label: string;
  points: number;
}

/** Evaluate a 0..100 oscillating timing bar against a target sweet-spot [zoneStart, zoneEnd]. */
export function evaluateTimingBar(pos: number, zoneStart: number, zoneEnd: number): TimingBarResult {
  const center = (zoneStart + zoneEnd) * 0.5;
  const half = (zoneEnd - zoneStart) * 0.5;
  const dist = Math.abs(pos - center);
  if (dist <= half * 0.45) return { grade: "perfect", label: "✨ PERFECT 精准命中！", points: 100 };
  if (dist <= half) return { grade: "good", label: "👍 GOOD 节奏不错！", points: 65 };
  return { grade: "miss", label: "❌ MISS 偏了一点", points: 0 };
}

// ============================================================================
// 2. SANHE DAY-LABOR SHIFTS (电子厂质检流水线 & 物流园分拣)
// ============================================================================

export interface AssemblyPart {
  id: number;
  label: string;
  defective: boolean;
  defectReason?: string;
}

const PART_GOOD = ["精密摄像头模组", "Type-C 快充主板", "蓝牙降噪芯片", "OLED 排线模组"];
const PART_BAD = [
  { label: "精密摄像头模组", reason: "焊点虚焊" },
  { label: "Type-C 快充主板", reason: "电容脱落" },
  { label: "蓝牙降噪芯片", reason: "引脚弯曲" },
  { label: "OLED 排线模组", reason: "排线折断" },
];

export function generateAssemblyPart(seq: number): AssemblyPart {
  const defective = Math.random() < 0.45;
  if (defective) {
    const b = PART_BAD[seq % PART_BAD.length]!;
    return { id: seq, label: b.label, defective: true, defectReason: b.reason };
  }
  return { id: seq, label: PART_GOOD[seq % PART_GOOD.length]!, defective: false };
}

export type ParcelRegion = "深圳" | "广州" | "香港" | "澳门";
export const PARCEL_REGIONS: readonly ParcelRegion[] = ["深圳", "广州", "香港", "澳门"];

export interface ExpressParcel {
  id: number;
  dest: ParcelRegion;
  district: string;
}

const PARCEL_DISTRICTS: Record<ParcelRegion, readonly string[]> = {
  深圳: ["南山科技园", "福田车公庙", "龙华北站", "宝安西乡"],
  广州: ["天河珠江新城", "海珠琶洲", "番禺长隆", "越秀北京路"],
  香港: ["九龙尖沙咀", "港岛中环", "新界沙田", "旺角朗豪坊"],
  澳门: ["氹仔官也街", "大三巴牌坊", "路氹新濠", "南湾大马路"],
};

export function generateExpressParcel(seq: number): ExpressParcel {
  const dest = PARCEL_REGIONS[Math.floor(Math.random() * PARCEL_REGIONS.length)]!;
  const list = PARCEL_DISTRICTS[dest];
  return { id: seq, dest, district: list[seq % list.length]! };
}

// ============================================================================
// 3. LIVE COMMERCE 30-SECOND REAL-TIME PK Q&A EVENTS
// ============================================================================

export interface StreamQaEvent {
  question: string;
  options: [
    { text: string; boost: number; reply: string },
    { text: string; boost: number; reply: string },
    { text: string; boost: number; reply: string },
  ];
}

export const STREAM_QA_EVENTS: readonly StreamQaEvent[] = [
  {
    question: "💬 观众刷屏问：「这款商品有没有质保和运费险呀？」",
    options: [
      { text: "当场承诺：官方一年质保 + 全场包运费险！", boost: 16, reply: "🔥 观众信任度拉满，直播间瞬间涌入抢单！" },
      { text: "随便应付：买就完了别问那么多", boost: -8, reply: "💢 弹幕吐槽主播态度差，人气小幅下滑！" },
      { text: "转移话题：先点点关注再说吧", boost: 3, reply: "💬 观众观望中，转化率一般。" },
    ],
  },
  {
    question: "🔥 榜一大哥发弹幕：「主播能不能再降 ¥10 福利价，直接拍 10 单！」",
    options: [
      { text: "果断拍板：宠粉限时 10 秒立减 ¥10，321 上链接！", boost: 20, reply: "🚀 榜一大哥狂刷嘉年华！直播间流量翻倍爆发！" },
      { text: "一口回绝：一分钱都不能少", boost: -6, reply: "😅 榜一大哥跑去对面直播间了…" },
      { text: "改送小赠品：价格不变但加送限量周边", boost: 11, reply: "👏 观众觉得很实在，下单速度加快！" },
    ],
  },
  {
    question: "⚡ 对面主播正在放狠话挑衅：「今天 PK 你们输定了！」",
    options: [
      { text: "高情商回击：家人们把公屏打在【湾区必胜】上，直接上王炸福利！", boost: 18, reply: "🔥 全场沸腾，PK 进度条强势反超！" },
      { text: "沉默不语低头看手机", boost: -10, reply: "📉 对面趁机拉开分差！" },
      { text: "礼貌微笑：友谊第一比赛第二", boost: 5, reply: "🙂 氛围和谐，小幅涨粉。" },
    ],
  },
];

// ============================================================================
// 4. GBA CAMPUS REAL EXAM QUESTIONS & MULTI-CHOICE ROMANTIC DATES
// ============================================================================

export interface CampusQuizQuestion {
  q: string;
  options: [string, string, string];
  answerIdx: 0 | 1 | 2;
}

export const CAMPUS_QUIZ_BANK: Record<string, readonly CampusQuizQuestion[]> = {
  ai: [
    { q: "Transformer 架构的核心机制是什么？", options: ["自注意力机制 (Self-Attention)", "冒泡排序", "哈希碰撞"], answerIdx: 0 },
    { q: "GPU 并行计算在深度学习中主要用于加速哪种运算？", options: ["大规模矩阵乘法", "磁盘碎片整理", "DNS 域名解析"], answerIdx: 0 },
  ],
  fin: [
    { q: "衡量投资组合风险调整后收益的经典指标是？", options: ["夏普比率 (Sharpe Ratio)", "圆周率", "折射率"], answerIdx: 0 },
    { q: "沪深港通机制主要连接内地交易所与哪个金融中心？", options: ["香港联交所 (HKEX)", "南极交易所", "火星期货所"], answerIdx: 0 },
  ],
  design: [
    { q: "大湾区现代超高层建筑玻璃幕墙设计中，最重要的结构荷载之一是？", options: ["台风抗风压荷载", "雪崩荷载", "冰川推力"], answerIdx: 0 },
    { q: "广府传统骑楼建筑最核心的气候适应功能是？", options: ["遮阳避雨、通风散热", "防寒保暖蓄热", "抵御沙尘暴"], answerIdx: 0 },
  ],
  default: [
    { q: "粤港澳大湾区由香港、澳门两个特别行政区以及广东省多少个地级市组成？", options: ["9 个地级市（共 11 城）", "5 个地级市", "15 个地级市"], answerIdx: 0 },
    { q: "连接香港、珠海和澳门的超大型跨海通道是？", options: ["港珠澳大桥", "青藏铁路", "京杭大运河"], answerIdx: 0 },
  ],
};

export function getCampusQuizForCourse(courseId: string): readonly CampusQuizQuestion[] {
  if (courseId.includes("ai") || courseId.includes("cs") || courseId.includes("cuhk")) return CAMPUS_QUIZ_BANK.ai!;
  if (courseId.includes("fin") || courseId.includes("hku") || courseId.includes("econ")) return CAMPUS_QUIZ_BANK.fin!;
  if (courseId.includes("arch") || courseId.includes("poly") || courseId.includes("design")) return CAMPUS_QUIZ_BANK.design!;
  return CAMPUS_QUIZ_BANK.default!;
}

export interface DateChoiceScene {
  prompt: string;
  choices: [
    { text: string; affinityDelta: number; feedback: string },
    { text: string; affinityDelta: number; feedback: string },
    { text: string; affinityDelta: number; feedback: string },
  ];
}

export const DATE_SCENES: readonly DateChoiceScene[] = [
  {
    prompt: "🌇 傍晚海风微凉，你们漫步在海滨长廊，TA 轻轻搓了搓手臂，你会？",
    choices: [
      { text: "立刻脱下外套披在 TA 肩上，顺手递上一杯热姜撞奶", affinityDelta: 16, feedback: "💕 TA 脸颊微红，笑容甜度爆表！（好感 +16）" },
      { text: "提议加快脚步早点回室内吹空调", affinityDelta: 6, feedback: "🙂 TA 点点头跟着你走进商场。（好感 +6）" },
      { text: "调侃说「今天才 18 度哪有这么冷」", affinityDelta: -4, feedback: "😅 气氛瞬间有点尴尬，TA 默默拉开了半步距离。（好感 -4）" },
    ],
  },
  {
    prompt: "🍵 走进港式茶餐厅点单时，服务员推荐招牌菠萝油和丝袜奶茶，你会？",
    choices: [
      { text: "记得 TA 平时爱吃少糖，细心帮 TA 点好冰火菠萝油 + 少甜冻柠茶", affinityDelta: 15, feedback: "✨ TA 惊喜地说「你居然记得我的口味！」（好感 +15）" },
      { text: "把菜单递给 TA 让 TA 随便点", affinityDelta: 7, feedback: "😊 两人愉快地聊着天享用了下午茶。（好感 +7）" },
      { text: "全程低头回工作消息，随便点了一份炒牛河", affinityDelta: -5, feedback: "😕 TA 觉得你心不在焉，约会有点冷场。（好感 -5）" },
    ],
  },
];
