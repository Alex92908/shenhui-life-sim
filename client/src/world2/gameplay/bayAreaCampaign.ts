/**
 * 4-Stage "Bay Area Comeback Life" (《大湾区逆袭人生》) Campaign,
 * Prestige Assets (Supercars / Yacht / Helicopter / Mansions),
 * and 5 Multi-Chapter Storyline NPCs with persistent memory.
 */

export interface CampaignMilestoneSpec {
  id: string;
  stage: 1 | 2 | 3 | 4;
  stageTitle: string;
  title: string;
  desc: string;
  rewardYuan: number;
  titleReward?: string;
  actionHint: string;
}

export const CAMPAIGN_MILESTONES: readonly CampaignMilestoneSpec[] = [
  // 阶段 1 · 落脚湾区：口袋只剩 ¥500，靠送外卖/三和日结/跑腿起家
  { id: "gigs_3", stage: 1, stageTitle: "落脚湾区", title: "靠双手吃饭", desc: "完成 3 次跑腿/外卖路线或三和日结零工", rewardYuan: 300, actionHint: "去三和人才市场做日结，或在手机接外卖/跑腿单" },
  { id: "earn_first_pot", stage: 1, stageTitle: "落脚湾区", title: "赚取第一桶金", desc: "让现金达到 ¥1,500", rewardYuan: 600, titleReward: "湾区追梦人", actionHint: "继续打工、日结、跑单" },
  { id: "buy_first_home", stage: 1, stageTitle: "落脚湾区", title: "湾区有个落脚处", desc: "租下白石洲城中村单间", rewardYuan: 800, actionHint: "在「豪车与豪宅」购入单间" },
  // 阶段 2 · 站稳脚跟
  { id: "buy_mid_apartment", stage: 2, stageTitle: "站稳脚跟", title: "搬进南山公寓", desc: "租下南山科技园精装江景公寓", rewardYuan: 1500, actionHint: "在「豪车与豪宅」购入江景公寓" },
  { id: "campus_degree", stage: 2, stageTitle: "站稳脚跟", title: "考取名校学历", desc: "在湾区高校完成至少 1 门课程考核", rewardYuan: 1500, titleReward: "湾区精英", actionHint: "前往大学校园（深大/中大/港大…）参加考核" },
  { id: "buy_first_ride", stage: 2, stageTitle: "站稳脚跟", title: "人生第一台座驾", desc: "在车库购入第一台载具", rewardYuan: 1000, actionHint: "在「豪车与豪宅」购置座驾" },
  { id: "love_partner", stage: 2, stageTitle: "站稳脚跟", title: "结识伙伴并恋爱", desc: "和任意一位湾区伙伴确定恋爱关系", rewardYuan: 1200, actionHint: "去约会地点与伙伴相处，好感够了表白" },
  { id: "trade_goods", stage: 2, stageTitle: "站稳脚跟", title: "跨城倒卖特产", desc: "完成 2 次跨城特产倒卖并盈利", rewardYuan: 1400, actionHint: "在城际市场低买高卖特产" },
  // 阶段 3 · 财富自由
  { id: "chain_store", stage: 3, stageTitle: "财富自由", title: "开起自己的店", desc: "开设首家湾区实体店/公司", rewardYuan: 3000, titleReward: "湾区老板", actionHint: "在人生系统「创业」里开店" },
  { id: "landlord", stage: 3, stageTitle: "财富自由", title: "买楼收租", desc: "购入南山江景公寓并领取 2 次房租", rewardYuan: 3200, actionHint: "房产页点击「收租」" },
  { id: "macau_pro", stage: 3, stageTitle: "财富自由", title: "澳门·马场·直播间", desc: "赢一把牌局、参加一场赛马、完成一次直播带货", rewardYuan: 4000, actionHint: "去澳门牌桌、赛马场和直播间" },
  { id: "buy_supercar_or_yacht", stage: 3, stageTitle: "财富自由", title: "超跑或游艇入库", desc: "购入超跑或维港游艇", rewardYuan: 4500, titleReward: "湾区新贵", actionHint: "在「豪车与豪宅」购入" },
  // 阶段 4 · 湾区传奇
  { id: "buy_bay_mansion", stage: 4, stageTitle: "湾区传奇", title: "入主顶层江景豪宅", desc: "购入深圳湾一号顶层复式豪宅", rewardYuan: 12000, actionHint: "在「豪车与豪宅」购入顶层豪宅" },
  { id: "buy_private_heli", stage: 4, stageTitle: "湾区传奇", title: "私人直升机与停机坪", desc: "购入直升机，并从深圳湾一号顶层豪宅的停机坪起飞一次", rewardYuan: 8000, actionHint: "购入后在豪宅屋顶召唤" },
  { id: "hidden_all", stage: 4, stageTitle: "湾区传奇", title: "解锁全城隐藏成就", desc: "解锁全部 5 项隐藏成就", rewardYuan: 6000, actionHint: "继续探索：麻将、日结、出海、飞行、剧情" },
  { id: "legend_all", stage: 4, stageTitle: "湾区传奇", title: "湾区传奇大满贯", desc: "达成其余全部里程碑", rewardYuan: 20000, titleReward: "👑 湾区之王", actionHint: "完成全部里程碑自动达成" },
];

export interface HiddenAchievementSpec {
  id: string;
  icon: string;
  title: string;
  hint: string;
  stat: string;
  target: number;
}

export const HIDDEN_ACHIEVEMENTS: readonly HiddenAchievementSpec[] = [
  { id: "ha_sanhe", icon: "🍜", title: "三和大神", hint: "做满 10 次日结零工", stat: "gigs", target: 10 },
  { id: "ha_table", icon: "🀄", title: "牌桌常青树", hint: "在各类牌局中赢 5 次", stat: "board_wins", target: 5 },
  { id: "ha_sea", icon: "⛵", title: "出海看湾区", hint: "驾驶游艇出海一次", stat: "yacht_trips", target: 1 },
  { id: "ha_sky", icon: "🚁", title: "俯瞰十一城", hint: "驾驶直升机起飞一次", stat: "heli_trips", target: 1 },
  { id: "ha_friend", icon: "🤝", title: "湾区知己", hint: "完成任意一位剧情人物的 3 章", stat: "story_arcs", target: 1 },
];

export interface PrestigeVehicleSpec {
  id: string;
  name: string;
  icon: string;
  price: number;
  rideKey: string; // matches vehicle.selectType or helicopter launch
  kind: "car" | "boat" | "heli";
  perk: string;
}

export const PRESTIGE_VEHICLES: readonly PrestigeVehicleSpec[] = [
  { id: "ebike_pro", name: "湾区通勤电驴 Pro", icon: "🛵", price: 1200, rideKey: "电动车", kind: "car", perk: "穿梭城中村与商圈零堵车" },
  { id: "exec_sedan", name: "珠光白 · 迈巴赫 S680", icon: "🚗", price: 3800, rideKey: "珠光白 · 迈巴赫 S680", kind: "car", perk: "L4 智驾巡航 · 商务接待首选" },
  { id: "gt_supercar", name: "法拉利红 · 湾区超跑 GT", icon: "🏎️", price: 12000, rideKey: "法拉利红 · 湾区超跑 GT", kind: "car", perk: "极速 240+ km/h · 澳门东望洋赛道王者" },
  { id: "harbour_yacht", name: "维港豪华游艇", icon: "🚤", price: 18000, rideKey: "维港豪华游艇", kind: "boat", perk: "随时驰骋深圳湾与维多利亚港" },
  { id: "private_heli", name: "私人空中直升机", icon: "🚁", price: 38000, rideKey: "helicopter", kind: "heli", perk: "随时原地起飞俯瞰大湾区 11 城天际线" },
];

export interface PrestigePropertySpec {
  id: string;
  name: string;
  city: string;
  icon: string;
  price: number;
  dailyRent: number;
  tierLabel: string;
  floorplanId: "apartment_2bed" | "villa_glass" | "villa_pbr";
  styleId: "nordic" | "luxury" | "japanese" | "chinese" | "industrial";
}

export const PRESTIGE_PROPERTIES: readonly PrestigePropertySpec[] = [
  { id: "urban_village_room", name: "白石洲温馨单间", city: "深圳 · 南山", icon: "🏠", price: 1200, dailyRent: 80, tierLabel: "起步落脚", floorplanId: "apartment_2bed", styleId: "industrial" },
  { id: "nanshan_river_apt", name: "南山科技园精装江景公寓", city: "深圳 · 科技园", icon: "🏢", price: 8800, dailyRent: 480, tierLabel: "中产跃迁", floorplanId: "apartment_2bed", styleId: "nordic" },
  { id: "bay_one_penthouse", name: "深圳湾一号顶层复式豪宅", city: "深圳 · 后海湾", icon: "🏰", price: 35000, dailyRent: 2200, tierLabel: "传奇巅峰", floorplanId: "villa_glass", styleId: "luxury" },
];

export interface StoryNpcChapter {
  title: string;
  dialogue: string;
  choices: [
    { text: string; reply: string; rewardYuan: number; affinityGain: number },
    { text: string; reply: string; rewardYuan: number; affinityGain: number },
  ];
}

export interface StoryNpcSpec {
  id: string;
  name: string;
  avatar: string;
  role: string;
  city: string;
  chapters: [StoryNpcChapter, StoryNpcChapter, StoryNpcChapter];
}

export const STORY_NPCS: readonly StoryNpcSpec[] = [
  {
    id: "auntie_chen",
    name: "房东陈姨",
    avatar: "👩🏻‍🦱",
    role: "嘴硬心软的粤语包租婆",
    city: "深圳 · 南山",
    chapters: [
      {
        title: "第一章：押二付一的温柔",
        dialogue: "「后生仔，刚来深圳手头紧系唔系？楼下靓汤煲好咗，饮一碗先再讲房租！」",
        choices: [
          { text: "嘴甜道谢，顺手帮陈姨修好楼道感应灯", reply: "「乖仔！呢个月房租减你三百，得闲多落嚟饮汤！」", rewardYuan: 300, affinityGain: 25 },
          { text: "客气收下，承诺下周一定按时交齐房租", reply: "「有骨气！陈姨看好你喺深圳闯出名堂！」", rewardYuan: 150, affinityGain: 15 },
        ],
      },
      {
        title: "第二章：包租婆的理财课",
        dialogue: "「靠死工资几时买到楼呀？我教你睇南山同前海嘅地段租金回报！」",
        choices: [
          { text: "认真记下核心商圈回报率，请教整租改造技巧", reply: "「醒目！呢笔定金返现算陈姨赞助你起步！」", rewardYuan: 680, affinityGain: 30 },
          { text: "先拿出一小笔钱跟陈姨合租一间工作室试水", reply: "「稳扎稳打都好，头个月分红先转给你！」", rewardYuan: 450, affinityGain: 22 },
        ],
      },
      {
        title: "第三章：合伙拿下整栋公寓",
        dialogue: "「后生仔，你而家已经系大老板啦！隔篱栋旧楼改造，有冇兴趣同陈姨拍档？」",
        choices: [
          { text: "爽快签约，引入智能家居打造成湾区网红人才公寓", reply: "「大赚特赚！陈姨把顶楼江景房留俾你，分红即刻到账！」", rewardYuan: 1800, affinityGain: 45 },
          { text: "提出先做精品长租社区，口碑做响再扩张", reply: "「有格局！首批签约奖励先给你分红！」", rewardYuan: 1350, affinityGain: 35 },
        ],
      },
    ],
  },
  {
    id: "brother_qiang",
    name: "跑单王阿强",
    avatar: "🛵",
    role: "全深圳最懂近路的骑手老哥",
    city: "深圳 · 龙华/福田",
    chapters: [
      {
        title: "第一章：科技园午高峰秘籍",
        dialogue: "「兄弟，别傻等红绿灯了！我把科兴科学园和车公庙的黄金接单路线全划给你！」",
        choices: [
          { text: "请阿强喝杯冰柠茶，拜师学多单顺路拼单技巧", reply: "「够义气！今天午高峰这波大单佣金咱俩平分！」", rewardYuan: 360, affinityGain: 25 },
          { text: "记下路线图，马上出发实战冲单", reply: "「行动派！跑完这单给你发新人冲单奖！」", rewardYuan: 240, affinityGain: 18 },
        ],
      },
      {
        title: "第二章：组建同城急送小队",
        dialogue: "「华强北好多老板急着寄样板去香港和东莞，咱自己拉个高端急送车队怎么样？」",
        choices: [
          { text: "立刻答应，用数码追踪小程序接高端加急单", reply: "「第一天就爆了 20 单！兄弟你天生适合创业！」", rewardYuan: 880, affinityGain: 32 },
          { text: "先专注深圳南山到福田的半小时达专线", reply: "「稳！客户回头率超高，首批运费结算给你！」", rewardYuan: 620, affinityGain: 24 },
        ],
      },
      {
        title: "第三章：湾区智慧物流合伙人",
        dialogue: "「当年咱俩在三和门口啃面包，现在车队都跑遍 11 城了，敬我们的青春！」",
        choices: [
          { text: "干杯！给全体兄弟发季度奖金，进军无人配送车队", reply: "「霸气！大湾区物流专线年度分红已打入你的账户！」", rewardYuan: 2200, affinityGain: 45 },
          { text: "干杯！稳步扩张深港冷链专线，做品质标杆", reply: "「靠谱！首批冷链大客户尾款分红到账！」", rewardYuan: 1650, affinityGain: 35 },
        ],
      },
    ],
  },
  {
    id: "lin_zhixia",
    name: "林知夏",
    avatar: "👩🏻‍💻",
    role: "深圳湾海归 AI 产品总监",
    city: "深圳 · 后海",
    chapters: [
      {
        title: "第一章：海上世界咖啡馆偶遇",
        dialogue: "「真巧，你也在看大湾区空间计算的白皮书？我正缺一位懂实景体验的共创伙伴。」",
        choices: [
          { text: "聊起自己对 11 城实景漫游与交互体验的构想", reply: "「太惊艳了！这是顾问定金，下周我们一起做原型！」", rewardYuan: 500, affinityGain: 28 },
          { text: "先请她喝一杯手冲瑰夏，听她讲硅谷与深圳的差异", reply: "「和你聊天很舒服，期待下次深圳湾日落再约！」", rewardYuan: 280, affinityGain: 22 },
        ],
      },
      {
        title: "第二章：前海路演斩获天使轮",
        dialogue: "「投资人马上进场了，核心 Demo 还差一个压轴亮点，你怎么定？」",
        choices: [
          { text: "现场演示 L4 自动驾驶跨海大桥 + 实时多人联机", reply: "「全场起立鼓掌！天使轮首笔签约奖金立刻分给你！」", rewardYuan: 1200, affinityGain: 35 },
          { text: "主打岭南文化 + 真实棋牌社交的超高留存数据", reply: "「投资人当场拍板！这是项目里程碑奖金！」", rewardYuan: 920, affinityGain: 28 },
        ],
      },
      {
        title: "第三章：深圳湾烟花下的约定",
        dialogue: "「从咖啡馆到后海总部大厦，这一路幸好有你并肩。今晚的维港烟花，只属于我们。」",
        choices: [
          { text: "牵起她的手：「下一站，我们一起把公司做到全球第一！」", reply: "「一言为定！公司 A 轮期权分红和我的心都交给你啦～」", rewardYuan: 2600, affinityGain: 50 },
          { text: "微笑递上鲜花：「先享受今晚，明天继续一起创造传奇！」", reply: "「真浪漫！项目分红到账，以后我们就是最强拍档！」", rewardYuan: 2000, affinityGain: 40 },
        ],
      },
    ],
  },
  {
    id: "macau_he",
    name: "澳门牌王何生",
    avatar: "🎩",
    role: "新葡京传奇牌桌绅士",
    city: "澳门 · 路氹",
    chapters: [
      {
        title: "第一章：牌桌上的心理博弈",
        dialogue: "「年轻人，打德州同广东麻将一样，七分算概率，三分读人心。敢不敢跟我练一手？」",
        choices: [
          { text: "沉着冷静跟注，精准算出听牌与底池赔率", reply: "「好眼力！这叠筹码算我送给有缘人的见面礼。」", rewardYuan: 650, affinityGain: 26 },
          { text: "虚心请教何生多年总结的止损与风控心法", reply: "「懂得见好就收才是真高手，赏你一份茶资！」", rewardYuan: 420, affinityGain: 20 },
        ],
      },
      {
        title: "第二章：沙田与澳门赛马贵宾席",
        dialogue: "「我名下有匹纯血赛马今天出赛，帮我挑一套最佳冲刺配速策略！」",
        choices: [
          { text: "前程保存耐力、最后 150 米弯道外切全速冲刺", reply: "「绝杀夺冠！马主分红立刻转给你！」", rewardYuan: 1500, affinityGain: 34 },
          { text: "起跑抢占内栏领放，稳扎稳打压制对手", reply: "「稳稳拿下亚军，贵宾席红利分你一份！」", rewardYuan: 1050, affinityGain: 25 },
        ],
      },
      {
        title: "第三章：港澳名流贵宾会徽章",
        dialogue: "「你既有胆识又有格局，这枚澳门黄金贵宾徽章，全湾区没几个人配得上。」",
        choices: [
          { text: "郑重接过徽章，与何生共建大湾区马术与文体基金", reply: "「好魄力！基金启动红利与荣誉奖金即刻入账！」", rewardYuan: 2800, affinityGain: 45 },
          { text: "感谢何生提携，邀请他常来深圳湾喝早茶叙旧", reply: "「哈哈一定！这笔贵宾礼金收好，后会有期！」", rewardYuan: 2100, affinityGain: 38 },
        ],
      },
    ],
  },
  {
    id: "hk_zhou",
    name: "港岛实业家周生",
    avatar: "👔",
    role: "中环跨城贸易大亨",
    city: "香港 · 中环",
    chapters: [
      {
        title: "第一章：深港跨城套利第一课",
        dialogue: "「华强北嘅电子、顺德嘅美食、香港嘅免税精品，喺 11 城之间流动就系黄金！」",
        choices: [
          { text: "当场规划「深圳进货 → 港岛/澳门高溢价出货」路线", reply: "「有商业嗅觉！这批试单利润直接归你！」", rewardYuan: 720, affinityGain: 26 },
          { text: "请教如何用港珠澳大桥压低跨城物流成本", reply: "「懂成本才能做大生意，给你一笔调研资助！」", rewardYuan: 480, affinityGain: 20 },
        ],
      },
      {
        title: "第二章：珠江西岸供应链布局",
        dialogue: "「佛山制造、中山灯饰、江门陈皮、珠海港口，你打算先打通哪条大动脉？」",
        choices: [
          { text: "联动深中通道，打通深圳研发 + 珠西智造极速闭环", reply: "「一针见血！首季供应链分红马上结算给你！」", rewardYuan: 1650, affinityGain: 35 },
          { text: "打造岭南非遗精品电商出海矩阵", reply: "「海外订单爆了！这是你的策划分红！」", rewardYuan: 1200, affinityGain: 28 },
        ],
      },
      {
        title: "第三章：冠名大湾区传奇地标",
        dialogue: "「周氏集团准备在粤港澳核心区联名打造新地标，我想把你的名字刻在牌匾上。」",
        choices: [
          { text: "携手共筑大湾区青年创新中心，回馈百万追梦人", reply: "「名利双收的大格局！战略合作巨额分红到账！」", rewardYuan: 3200, affinityGain: 50 },
          { text: "强强联合，签下 11 城高端商业综合体联营协议", reply: "「合作愉快！首期联营分红已入账！」", rewardYuan: 2500, affinityGain: 40 },
        ],
      },
    ],
  },
];

export interface BayAreaCampaignState {
  claimedMilestones: string[];
  ownedVehicles: string[];
  ownedProperties: string[];
  storyProgress: Record<string, number>; // npcId -> completed chapters 0..3
  storyAffinity: Record<string, number>;
  activeTitle: string;
  stats: Record<string, number>;
  renovation: Record<string, number>;
  ownedOutfits: string[];
  equippedOutfit: string | null;
  /** NPC id -> list of choice summaries (dialogue memory) */
  storyMemory: Record<string, string[]>;
}

const STORAGE_KEY = "bay_area_campaign_v1";

export function createDefaultCampaignState(): BayAreaCampaignState {
  return {
    claimedMilestones: [],
    ownedVehicles: [],
    ownedProperties: [],
    storyProgress: {},
    storyAffinity: {},
    activeTitle: "湾区新人",
    stats: {},
    renovation: {},
    ownedOutfits: [],
    equippedOutfit: null,
    storyMemory: {},
  };
}

export function loadCampaignState(): BayAreaCampaignState {
  if (typeof window === "undefined") return createDefaultCampaignState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultCampaignState();
    const parsed = JSON.parse(raw) as Partial<BayAreaCampaignState>;
    return {
      claimedMilestones: Array.isArray(parsed.claimedMilestones) ? parsed.claimedMilestones : [],
      ownedVehicles: Array.isArray(parsed.ownedVehicles) ? parsed.ownedVehicles : [],
      ownedProperties: Array.isArray(parsed.ownedProperties) ? parsed.ownedProperties : [],
      storyProgress: parsed.storyProgress && typeof parsed.storyProgress === "object" ? parsed.storyProgress : {},
      storyAffinity: parsed.storyAffinity && typeof parsed.storyAffinity === "object" ? parsed.storyAffinity : {},
      activeTitle: typeof parsed.activeTitle === "string" ? parsed.activeTitle : "湾区新人",
      stats: parsed.stats && typeof parsed.stats === "object" ? parsed.stats : {},
      renovation: parsed.renovation && typeof parsed.renovation === "object" ? parsed.renovation : {},
      ownedOutfits: Array.isArray(parsed.ownedOutfits) ? parsed.ownedOutfits : [],
      equippedOutfit: typeof parsed.equippedOutfit === "string" ? parsed.equippedOutfit : null,
      storyMemory: parsed.storyMemory && typeof parsed.storyMemory === "object" ? parsed.storyMemory : {},
    };
  } catch {
    return createDefaultCampaignState();
  }
}

export function saveCampaignState(state: BayAreaCampaignState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function renovationRentMultiplier(level: number): number {
  return 1 + 0.25 * Math.max(0, Math.min(3, level));
}

export function computeCampaignDailyRent(state: BayAreaCampaignState): number {
  const base = PRESTIGE_PROPERTIES.reduce(
    (sum, p) =>
      sum + (state.ownedProperties.includes(p.id) ? p.dailyRent * renovationRentMultiplier(state.renovation[p.id] ?? 0) : 0),
    0,
  );
  return Math.floor(base * (1 + computeIncomeBonus(state, "rent")));
}

export interface CampaignLifeSnapshot {
  completedCourses: number;
  hasPartner: boolean;
  hasBiz: boolean;
}

export const EMPTY_LIFE: CampaignLifeSnapshot = { completedCourses: 0, hasPartner: false, hasBiz: false };

export function bumpStat(state: BayAreaCampaignState, key: string, by = 1): BayAreaCampaignState {
  return { ...state, stats: { ...state.stats, [key]: (state.stats[key] ?? 0) + by } };
}

/** Classify a gameplay payout/toast into campaign stat keys (money > 0 only for wins). */
export function classifyCampaignEvent(source: "viral" | "board" | "venue" | "economy", money: number, toast = ""): string[] {
  const keys: string[] = [];
  const win = money > 0;
  if (source === "viral") {
    if (win && /日结|快递|分拣|质检|跑腿|外卖/.test(toast)) keys.push("gigs");
    if (win && /德州|斗地主|21 ?点|获胜/.test(toast)) keys.push("board_wins", "poker_wins");
    if (win && /直播|带货/.test(toast)) keys.push("stream_runs");
  } else if (source === "board") {
    if (win) keys.push("board_wins");
    if (win && /德州|扑克/.test(toast)) keys.push("poker_wins");
  } else if (source === "economy") {
    if (win && /净赚/.test(toast)) keys.push("trades");
  }
  return keys;
}

export function campaignProgress(
  id: string,
  state: BayAreaCampaignState,
  money: number,
  _life: CampaignLifeSnapshot,
): [number, number] | null {
  const st = (k: string) => state.stats[k] ?? 0;
  switch (id) {
    case "gigs_3": return [Math.min(3, st("gigs")), 3];
    case "earn_first_pot": return [Math.min(1500, Math.floor(money)), 1500];
    case "trade_goods": return [Math.min(2, st("trades")), 2];
    case "landlord": return [Math.min(2, st("rent_collected")), 2];
    case "macau_pro": {
      const parts = [st("poker_wins") + st("board_wins") > 0, st("horse_races") > 0, st("stream_runs") > 0];
      return [parts.filter(Boolean).length, 3];
    }
    case "hidden_all": return [HIDDEN_ACHIEVEMENTS.filter((h) => isHiddenUnlocked(h, state)).length, HIDDEN_ACHIEVEMENTS.length];
    default: return null;
  }
}

export function isHiddenUnlocked(h: HiddenAchievementSpec, state: BayAreaCampaignState): boolean {
  if (h.id === "ha_friend") return Object.values(state.storyProgress).some((v) => v >= 3);
  return (state.stats[h.stat] ?? 0) >= h.target;
}

export function evaluateMilestoneReady(
  id: string,
  state: BayAreaCampaignState,
  money: number,
  life: CampaignLifeSnapshot | number,
): boolean {
  const lf: CampaignLifeSnapshot = typeof life === "number" ? { ...EMPTY_LIFE, completedCourses: life } : life;
  const st = (k: string) => state.stats[k] ?? 0;
  switch (id) {
    case "gigs_3": return st("gigs") >= 3;
    case "earn_first_pot": return money >= 1500;
    case "buy_first_home": return state.ownedProperties.length >= 1;
    case "buy_mid_apartment": return state.ownedProperties.includes("nanshan_river_apt") || state.ownedProperties.includes("bay_one_penthouse");
    case "campus_degree": return lf.completedCourses >= 1;
    case "buy_first_ride": return state.ownedVehicles.length >= 1;
    case "love_partner": return lf.hasPartner;
    case "trade_goods": return st("trades") >= 2;
    case "chain_store": return lf.hasBiz;
    case "landlord": return state.ownedProperties.includes("nanshan_river_apt") && st("rent_collected") >= 2;
    case "macau_pro": return st("poker_wins") + st("board_wins") > 0 && st("horse_races") > 0 && st("stream_runs") > 0;
    case "buy_supercar_or_yacht": return state.ownedVehicles.includes("gt_supercar") || state.ownedVehicles.includes("harbour_yacht");
    case "buy_bay_mansion": return state.ownedProperties.includes("bay_one_penthouse");
    case "buy_private_heli": return state.ownedVehicles.includes("private_heli") && state.ownedProperties.includes("bay_one_penthouse") && st("heli_pad") >= 1;
    case "hidden_all": return HIDDEN_ACHIEVEMENTS.every((h) => isHiddenUnlocked(h, state));
    case "legend_all": return state.claimedMilestones.length >= CAMPAIGN_MILESTONES.length - 1;
    default: return false;
  }
}

export function getCurrentCampaignStage(state: BayAreaCampaignState): {
  stage: 1 | 2 | 3 | 4;
  stageTitle: string;
  nextMilestone: CampaignMilestoneSpec | null;
  doneCount: number;
  totalCount: number;
} {
  const doneCount = state.claimedMilestones.length;
  const nextMilestone = CAMPAIGN_MILESTONES.find((m) => !state.claimedMilestones.includes(m.id)) ?? null;
  return {
    stage: nextMilestone ? nextMilestone.stage : 4,
    stageTitle: nextMilestone ? nextMilestone.stageTitle : "湾区传奇",
    nextMilestone,
    doneCount,
    totalCount: CAMPAIGN_MILESTONES.length,
  };
}

// ── Real-world landmark triggers (play where it belongs) & progressive unlock ──

export type LandmarkAction =
  | "sanhe"
  | "campus"
  | "teahouse_boardgames"
  | "macau_cards"
  | "racecourse"
  | "harbour_assets"
  | "livestream"
  | "home_assets"
  | "trade_market"
  | "story";

export interface LandmarkTrigger {
  id: string;
  name: string;
  icon: string;
  lat: number;
  lon: number;
  radiusM: number;
  prompt: string;
  action: LandmarkAction;
  /** number of claimed milestones needed before this landmark's play is unlocked */
  unlockAt: number;
  milestoneIds: string[];
  storyNpcId?: string;
}

export const LANDMARK_TRIGGERS: readonly LandmarkTrigger[] = [
  { id: "lm_sanhe", name: "龙华三和人力资源市场", icon: "🏮", lat: 22.6345, lon: 114.0255, radiusM: 90, prompt: "排队领日结零工：电子厂质检 / 快递分拣", action: "sanhe", unlockAt: 0, milestoneIds: ["gigs_3", "earn_first_pot"] },
  { id: "lm_home", name: "白石洲城中村", icon: "🏠", lat: 22.5425, lon: 113.9549, radiusM: 120, prompt: "看房：城中村单间 / 南山江景公寓", action: "home_assets", unlockAt: 0, milestoneIds: ["buy_first_home", "buy_mid_apartment", "landlord"] },
  { id: "lm_campus", name: "深圳大学粤海校区", icon: "🎓", lat: 22.5336, lon: 113.9343, radiusM: 160, prompt: "进校报名：随堂结业考核", action: "campus", unlockAt: 1, milestoneIds: ["campus_degree", "love_partner"] },
  { id: "lm_teahouse", name: "广州泮溪酒家茶楼", icon: "🀄", lat: 23.1198, lon: 113.2394, radiusM: 80, prompt: "坐下来打四人麻将 / 象棋", action: "teahouse_boardgames", unlockAt: 2, milestoneIds: ["macau_pro"] },
  { id: "lm_huaqiangbei", name: "华强北直播基地", icon: "🎙️", lat: 22.5458, lon: 114.0869, radiusM: 100, prompt: "开播带货 PK", action: "livestream", unlockAt: 4, milestoneIds: ["macau_pro"] },
  { id: "lm_luohu", name: "罗湖口岸跨城商贸", icon: "📦", lat: 22.5313, lon: 114.1130, radiusM: 110, prompt: "低买高卖，倒卖各城特产", action: "trade_market", unlockAt: 2, milestoneIds: ["trade_goods", "chain_store"] },
  { id: "lm_venetian", name: "澳门威尼斯人", icon: "🎰", lat: 22.1469, lon: 113.5603, radiusM: 140, prompt: "入座牌桌：21 点 / 德州扑克 / 斗地主", action: "macau_cards", unlockAt: 5, milestoneIds: ["macau_pro"] },
  { id: "lm_happyvalley", name: "香港跑马地马场", icon: "🐎", lat: 22.2714, lon: 114.1829, radiusM: 170, prompt: "赛马日：参加一场 400m 比赛", action: "racecourse", unlockAt: 5, milestoneIds: ["macau_pro"] },
  { id: "lm_penthouse", name: "深圳湾一号 · 私人停机坪", icon: "🚁", lat: 22.5154, lon: 113.9505, radiusM: 120, prompt: "顶层豪宅：进入装修 / 直升机停机坪起飞", action: "home_assets", unlockAt: 10, milestoneIds: ["buy_bay_mansion", "buy_private_heli"] },
  { id: "lm_harbour", name: "蛇口太子湾游艇码头", icon: "⛵", lat: 22.4805, lon: 113.9166, radiusM: 130, prompt: "看车库：超跑 / 游艇 / 直升机", action: "harbour_assets", unlockAt: 7, milestoneIds: ["buy_supercar_or_yacht", "buy_private_heli"] },
  { id: "lm_npc_chen", name: "白石洲 · 房东陈姨的汤铺", icon: "👩🏻‍🦱", lat: 22.5421, lon: 113.9553, radiusM: 70, prompt: "陈姨在楼下煲汤，找你聊聊", action: "story", unlockAt: 0, milestoneIds: ["story_arc"], storyNpcId: "auntie_chen" },
  { id: "lm_npc_qiang", name: "科兴科学园 · 跑单王阿强", icon: "🛵", lat: 22.5476, lon: 113.9421, radiusM: 80, prompt: "阿强在路边等单，招手叫你", action: "story", unlockAt: 0, milestoneIds: ["story_arc"], storyNpcId: "brother_qiang" },
  { id: "lm_npc_lin", name: "深圳湾公园 · 林知夏", icon: "👩🏻‍💻", lat: 22.5140, lon: 113.9540, radiusM: 100, prompt: "知夏在海边看日落", action: "story", unlockAt: 2, milestoneIds: ["story_arc"], storyNpcId: "lin_zhixia" },
  { id: "lm_npc_he", name: "澳门 · 牌王何生", icon: "🃏", lat: 22.1478, lon: 113.5610, radiusM: 120, prompt: "何生坐在贵宾厅，邀你同桌", action: "story", unlockAt: 4, milestoneIds: ["story_arc"], storyNpcId: "macau_he" },
  { id: "lm_npc_zhou", name: "香港中环 · 实业家周生", icon: "🎩", lat: 22.2823, lon: 114.1588, radiusM: 110, prompt: "周生在中环会所约你喝茶", action: "story", unlockAt: 6, milestoneIds: ["story_arc"], storyNpcId: "hk_zhou" },
];

export function getLandmark(id: string): LandmarkTrigger | undefined {
  return LANDMARK_TRIGGERS.find((l) => l.id === id);
}

/** Next unclaimed milestone → nearest relevant landmark to guide the player. */
export function landmarkForMilestone(milestoneId: string): LandmarkTrigger | null {
  return LANDMARK_TRIGGERS.find((l) => l.milestoneIds.includes(milestoneId)) ?? null;
}

export type FeatureGate = "scenic" | "aviation" | "hall_racing" | "hall_street" | "hall_viral" | "hall_life";

const FEATURE_NEED: Record<FeatureGate, number> = {
  hall_life: 0,
  scenic: 0,
  hall_racing: 0,
  aviation: 0,
  hall_street: 0,
  hall_viral: 0,
};

export function isFeatureUnlocked(gate: FeatureGate, state: BayAreaCampaignState): boolean {
  if ((state.stats.unlock_all ?? 0) >= 1) return true;
  return state.claimedMilestones.length >= FEATURE_NEED[gate];
}

export function featureNeed(gate: FeatureGate): number {
  return FEATURE_NEED[gate];
}

export function distanceM(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

// ── 潮牌衣橱 & 称号加成 ──

export type IncomeKind = "gig" | "board" | "rent";

export interface OutfitSpec {
  id: string;
  name: string;
  icon: string;
  price: number;
  perk: string;
  bonus: Partial<Record<IncomeKind | "all", number>>;
  /** Appearance patch applied to the hero (shirt/pants/eyewear/gear/headgear). */
  patch: {
    variant: "hero_exec" | "npc_boss" | "athletic_man";
    shirtColor: number;
    pantsColor: number;
    headgear: "none" | "headphones" | "hard_hat";
    eyewear: "none" | "smart_glasses" | "aviator";
    gear: "none" | "backpack" | "tote";
  };
}

export const OUTFITS: readonly OutfitSpec[] = [
  { id: "street_hoodie", name: "街头潮牌卫衣", icon: "🧥", price: 600, perk: "日结/零工收入 +8%", bonus: { gig: 0.08 }, patch: { variant: "athletic_man", shirtColor: 0xdc2626, pantsColor: 0x111827, headgear: "headphones", eyewear: "none", gear: "backpack" } },
  { id: "central_suit", name: "中环商务西装", icon: "🤵", price: 2400, perk: "牌局/直播收入 +10%", bonus: { board: 0.1 }, patch: { variant: "npc_boss", shirtColor: 0x0f172a, pantsColor: 0x090d16, headgear: "none", eyewear: "aviator", gear: "tote" } },
  { id: "designer_lux", name: "轻奢设计师款", icon: "🧣", price: 6800, perk: "房租收入 +15%", bonus: { rent: 0.15 }, patch: { variant: "hero_exec", shirtColor: 0xf5e6c8, pantsColor: 0x3b2f2a, headgear: "none", eyewear: "smart_glasses", gear: "tote" } },
  { id: "legend_gold", name: "湾区传奇金装", icon: "👑", price: 16000, perk: "全部收入 +8%", bonus: { all: 0.08 }, patch: { variant: "hero_exec", shirtColor: 0xd4a017, pantsColor: 0x1c1917, headgear: "none", eyewear: "aviator", gear: "none" } },
];

export const TITLE_PERKS: Record<string, { all: number; label: string }> = {
  "湾区追梦人": { all: 0.02, label: "全部收入 +2%" },
  "湾区精英": { all: 0.03, label: "全部收入 +3%" },
  "湾区老板": { all: 0.04, label: "全部收入 +4%" },
  "湾区新贵": { all: 0.05, label: "全部收入 +5%" },
  "👑 湾区之王": { all: 0.08, label: "全部收入 +8%" },
};

export function computeIncomeBonus(state: BayAreaCampaignState, kind: IncomeKind): number {
  let pct = TITLE_PERKS[state.activeTitle]?.all ?? 0;
  const outfit = OUTFITS.find((o) => o.id === state.equippedOutfit && state.ownedOutfits.includes(o.id));
  if (outfit) pct += (outfit.bonus.all ?? 0) + (outfit.bonus[kind] ?? 0);
  return pct;
}
