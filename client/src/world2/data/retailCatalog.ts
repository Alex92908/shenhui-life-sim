import type { HomeFixtureId } from "../gameplay/interiors";

export type RetailStationId = Extract<
  HomeFixtureId,
  | "retail_seafood"
  | "retail_produce"
  | "retail_fridge"
  | "retail_oden"
  | "retail_gondola"
  | "retail_cart"
  | "retail_fashion"
  | "retail_luxury"
  | "retail_cosmetics"
  | "retail_bookstore"
  | "retail_kiosk"
  | "retail_cashier"
  | "venue_clinic"
  | "venue_pharmacy"
  | "venue_cinema"
  | "venue_casino"
  | "venue_esports"
  | "venue_ktv"
  | "venue_gym"
  | "venue_dojo"
  | "venue_diner"
  | "venue_dimsum"
  | "venue_hotel"
  | "venue_barber"
  | "venue_showroom"
  | "venue_ev_charge"
  | "venue_car_wash"
  | "venue_bank"
  | "venue_police"
  | "venue_court"
  | "venue_school"
  | "venue_transit"
>;

export interface RetailProduct {
  id: string;
  name: string;
  emoji: string;
  price: number;
  tag: string;
  hunger?: number;
  energy?: number;
  mood?: number;
  /** Optional immediate action/preview mode at the station. */
  previewMode?: "drink" | "eat" | "try_outfit" | "perfume" | "read" | "heal" | "gamble" | "workout" | "bank_bonus" | "service";
  /** Optional outfit tint hex when trying on garments or styling at a salon. */
  outfitTint?: number;
}

export interface RetailStationDef {
  id: RetailStationId;
  title: string;
  subtitle: string;
  emoji: string;
  products: RetailProduct[];
}

export const RETAIL_STATIONS: Record<Exclude<RetailStationId, "retail_cart" | "retail_kiosk" | "retail_cashier">, RetailStationDef> = {
  retail_seafood: {
    id: "retail_seafood",
    title: "盒马蓝光海鲜水产池",
    subtitle: "鲜活直供 · 可加购至购物车或现场加工品尝",
    emoji: "🦞",
    products: [
      { id: "sf_lobster", name: "鲜活波士顿龙虾", emoji: "🦞", price: 168, tag: "热销", hunger: 38, mood: 18, previewMode: "eat" },
      { id: "sf_crab", name: "俄罗斯活帝王蟹", emoji: "🦀", price: 498, tag: "镇店", hunger: 55, mood: 30, previewMode: "eat" },
      { id: "sf_abalone", name: "阳江鲜活鲍鱼(6只)", emoji: "🐚", price: 88, tag: "湾区直采", hunger: 26, mood: 14, previewMode: "eat" },
      { id: "sf_salmon", name: "挪威三文鱼厚切刺身", emoji: "🍣", price: 68, tag: "即食", hunger: 24, mood: 14, previewMode: "eat" },
    ],
  },
  retail_produce: {
    id: "retail_produce",
    title: "原木生鲜蔬果中岛",
    subtitle: "每日空运当季鲜果 · 支持称重加购",
    emoji: "🍎",
    products: [
      { id: "pr_cherry", name: "智利 JJ 车厘子(500g)", emoji: "🍒", price: 58, tag: "当季", hunger: 16, mood: 14, previewMode: "eat" },
      { id: "pr_lychee", name: "增城挂绿妃子笑荔枝", emoji: "🍈", price: 45, tag: "岭南特产", hunger: 14, mood: 15, previewMode: "eat" },
      { id: "pr_avocado", name: "有机即食牛油果礼盒", emoji: "🥑", price: 36, tag: "轻食", hunger: 18, energy: 10, previewMode: "eat" },
      { id: "pr_grape", name: "阳光玫瑰青提礼盒", emoji: "🍇", price: 48, tag: "精选", hunger: 15, mood: 12, previewMode: "eat" },
    ],
  },
  retail_fridge: {
    id: "retail_fridge",
    title: "24H 冰爽发光冷饮立柜",
    subtitle: "4°C 恒温冰镇 · 拧盖即饮或批量加购",
    emoji: "🥤",
    products: [
      { id: "dr_lemon", name: "港式维他冰柠檬茶", emoji: "🧃", price: 6, tag: "经典", energy: 12, mood: 8, previewMode: "drink" },
      { id: "dr_milktea", name: "丝袜冰镇港式奶茶", emoji: "🧋", price: 16, tag: "招牌", energy: 18, mood: 14, previewMode: "drink" },
      { id: "dr_sparkling", name: "冰镇青柠气泡水", emoji: "🥤", price: 12, tag: "零糖", energy: 14, mood: 8, previewMode: "drink" },
      { id: "dr_craft", name: "湾区精酿冰鲜白啤", emoji: "🍺", price: 22, tag: "微醺", mood: 20, previewMode: "drink" },
    ],
  },
  retail_gondola: {
    id: "retail_gondola",
    title: "商超零食与日百货架",
    subtitle: "进口零食 · 港澳伴手礼 · 居家精选",
    emoji: "🛍️",
    products: [
      { id: "gd_almond", name: "澳门手信杏仁饼礼盒", emoji: "🍪", price: 38, tag: "伴手礼", hunger: 18, mood: 12, previewMode: "eat" },
      { id: "gd_choco", name: "比利时 72% 黑巧脆片", emoji: "🍫", price: 28, tag: "提神", energy: 14, mood: 12, previewMode: "eat" },
      { id: "gd_matcha", name: "宇治抹茶夹心曲奇", emoji: "🍵", price: 24, tag: "人气", hunger: 14, mood: 10, previewMode: "eat" },
      { id: "gd_olive", name: "西班牙特级初榨橄榄油", emoji: "🫒", price: 68, tag: "居家", mood: 10 },
    ],
  },
  retail_oden: {
    id: "retail_oden",
    title: "热气腾腾关东煮 & 便利热食台",
    subtitle: "现煮高汤热食 · 支持即点即吃或一并扫码结账",
    emoji: "🍢",
    products: [
      { id: "od_combo", name: "秘制关东煮全家桶", emoji: "🍢", price: 22, tag: "热销", hunger: 28, mood: 14, previewMode: "eat" },
      { id: "od_fishball", name: "港式秘制咖喱鱼蛋", emoji: "🍡", price: 15, tag: "街头味", hunger: 20, mood: 14, previewMode: "eat" },
      { id: "od_sausage", name: "黑椒火山石烤肠", emoji: "🌭", price: 10, tag: "现烤", hunger: 16, mood: 10, previewMode: "eat" },
      { id: "od_teaegg", name: "五香卤汁茶叶蛋(2枚)", emoji: "🥚", price: 6, tag: "早餐", hunger: 12, energy: 8, previewMode: "eat" },
    ],
  },
  retail_fashion: {
    id: "retail_fashion",
    title: "买手店高定成衣架",
    subtitle: "支持 3D 角色现场换色试穿与加购",
    emoji: "👗",
    products: [
      { id: "fa_coat", name: "轻奢驼色羊绒大衣", emoji: "🧥", price: 1280, tag: "秋冬新款", mood: 26, previewMode: "try_outfit", outfitTint: 0xc29d76 },
      { id: "fa_crimson", name: "法式绯红丝绒礼裙", emoji: "👗", price: 980, tag: "限定", mood: 24, previewMode: "try_outfit", outfitTint: 0x9e2432 },
      { id: "fa_navy", name: "意式藏青剪裁西装", emoji: "👔", price: 1580, tag: "高定", mood: 28, previewMode: "try_outfit", outfitTint: 0x1e3558 },
      { id: "fa_ivory", name: "极简象牙白真丝套装", emoji: "👚", price: 780, tag: "百搭", mood: 22, previewMode: "try_outfit", outfitTint: 0xeae4d8 },
    ],
  },
  retail_luxury: {
    id: "retail_luxury",
    title: "高奢珠宝腕表透明展柜",
    subtitle: "玻璃展柜近距鉴赏 · 尊享礼盒包装",
    emoji: "💎",
    products: [
      { id: "lx_watch", name: "瑞士月相机械腕表", emoji: "⌚", price: 12800, tag: "典藏", mood: 45 },
      { id: "lx_bag", name: "焦糖手工缝线牛皮手袋", emoji: "👜", price: 8600, tag: "旗舰", mood: 38 },
      { id: "lx_necklace", name: "18K 鎏金钻石吊坠", emoji: "💎", price: 6800, tag: "高珠", mood: 35 },
    ],
  },
  retail_cosmetics: {
    id: "retail_cosmetics",
    title: "高奢美妆香氛发光中岛",
    subtitle: "专柜试香试色 · 精致礼盒直购",
    emoji: "💄",
    products: [
      { id: "cs_perfume", name: "蔚蓝雪松木质浓香水", emoji: "🧴", price: 980, tag: "专柜试香", mood: 24, previewMode: "perfume" },
      { id: "cs_lipstick", name: "丝绒正红鎏金口红", emoji: "💄", price: 340, tag: "明星色", mood: 18, previewMode: "perfume" },
      { id: "cs_serum", name: "海蓝奢宠修护精华", emoji: "✨", price: 1280, tag: "贵妇", mood: 24, previewMode: "perfume" },
    ],
  },
  retail_bookstore: {
    id: "retail_bookstore",
    title: "通顶实木发光书墙",
    subtitle: "静享阅读时光 · 可免费翻阅或购书收藏",
    emoji: "📚",
    products: [
      { id: "bk_arch", name: "《粤港澳建筑图鉴》精装", emoji: "📘", price: 98, tag: "馆藏", mood: 18, previewMode: "read" },
      { id: "bk_design", name: "《现代室内设计年鉴》", emoji: "📙", price: 128, tag: "专业", mood: 20, previewMode: "read" },
      { id: "bk_free", name: "现场免费翻阅艺术期刊", emoji: "📖", price: 0, tag: "免费体验", mood: 10, previewMode: "read" },
    ],
  },
  venue_clinic: {
    id: "venue_clinic",
    title: "三甲医院分诊 & CT 影像中心",
    subtitle: "挂号诊疗、全身 CT 体检与精力快速恢复",
    emoji: "🏥",
    products: [
      { id: "cl_checkup", name: "全科门诊挂号与体格检查", emoji: "🩺", price: 50, tag: "医保直付", energy: 35, mood: 20, previewMode: "heal" },
      { id: "cl_ct", name: "高清螺旋 CT 深度体检", emoji: "🩻", price: 280, tag: "精准影像", energy: 50, mood: 25, previewMode: "heal" },
      { id: "cl_iv", name: "营养维C点滴快速回血", emoji: "💉", price: 120, tag: "立效", energy: 60, mood: 22, previewMode: "heal" },
    ],
  },
  venue_pharmacy: {
    id: "venue_pharmacy",
    title: "医院智慧发药柜台",
    subtitle: "处方取药 · 养生补剂与随身急救包",
    emoji: "💊",
    products: [
      { id: "ph_vit", name: "复合维生素能量片", emoji: "💊", price: 48, tag: "保健", energy: 28, mood: 12, previewMode: "heal" },
      { id: "ph_herbal", name: "岭南凉茶润喉冲剂", emoji: "🍵", price: 26, tag: "广式", energy: 18, mood: 14, previewMode: "drink" },
      { id: "ph_kit", name: "户外随身急救医疗包", emoji: "🩹", price: 88, tag: "常备", mood: 16, previewMode: "heal" },
    ],
  },
  venue_cinema: {
    id: "venue_cinema",
    title: "IMAX 影城卖品吧 & 售票处",
    subtitle: "焦糖爆米花可乐套餐 · 巨幕新片选座观影",
    emoji: "🍿",
    products: [
      { id: "cn_imax", name: "IMAX 3D 巨幕电影票", emoji: "🎟️", price: 78, tag: "热映", mood: 30, previewMode: "service" },
      { id: "cn_combo", name: "焦糖爆米花 + 冰可乐双人餐", emoji: "🍿", price: 46, tag: "招牌", hunger: 24, mood: 20, previewMode: "eat" },
      { id: "cn_vip", name: "贵宾厅双人真皮躺椅套票", emoji: "🎬", price: 168, tag: "VIP", energy: 20, mood: 38, previewMode: "service" },
    ],
  },
  venue_casino: {
    id: "venue_casino",
    title: "澳门鎏金 VIP 娱乐桌台",
    subtitle: "真钱筹码实时开局 · 赢取 2~3 倍高额彩金（小赌怡情）",
    emoji: "🎰",
    products: [
      { id: "cs_bet200", name: "幸运筹码下注 ¥200（百家乐/轮盘）", emoji: "🎲", price: 200, tag: "2倍赔率", mood: 15, previewMode: "gamble" },
      { id: "cs_bet500", name: "VIP 高额下注 ¥500（金钻桌）", emoji: "🃏", price: 500, tag: "2.5倍", mood: 22, previewMode: "gamble" },
      { id: "cs_slot", name: "霓虹老虎机拉杆 ¥100（赢3倍）", emoji: "🎰", price: 100, tag: "幸运星", mood: 14, previewMode: "gamble" },
    ],
  },
  venue_esports: {
    id: "venue_esports",
    title: "赛博电竞三联 RGB 战队舱",
    subtitle: "4090 顶配主机 · 组队开黑冲刺湾区大师段位",
    emoji: "🎮",
    products: [
      { id: "es_rank", name: "上机开黑 1 小时排位赛", emoji: "🎮", price: 28, tag: "RTX4090", mood: 26, previewMode: "service" },
      { id: "es_vip", name: "包夜电竞 VIP 舱 + 冰镇功能饮", emoji: "⚡", price: 68, tag: "通宵", energy: 15, mood: 34, previewMode: "drink" },
    ],
  },
  venue_ktv: {
    id: "venue_ktv",
    title: "豪华 KTV 鎏金包厢点歌台",
    subtitle: "海阔天空 · 喜欢你 · 浮夸 · 粤语经典连唱",
    emoji: "🎤",
    products: [
      { id: "ktv_canton", name: "点唱《海阔天空》粤语金曲", emoji: "🎤", price: 0, tag: "免费点歌", mood: 24, previewMode: "service" },
      { id: "ktv_party", name: "豪华果盘 + 精酿畅饮欢唱包", emoji: "🍻", price: 188, tag: "聚会", hunger: 20, mood: 38, previewMode: "drink" },
    ],
  },
  venue_gym: {
    id: "venue_gym",
    title: "高端商业健身房器械区",
    subtitle: "商用跑步机有氧燃脂 · 奥林匹克深蹲架力量突破",
    emoji: "🏋️",
    products: [
      { id: "gm_run", name: "商用跑步机 30 分钟 HIIT 燃脂", emoji: "🏃", price: 0, tag: "免费锻炼", mood: 18, previewMode: "workout" },
      { id: "gm_squat", name: "奥林匹克杠铃深蹲力量训练", emoji: "🏋️", price: 0, tag: "增肌", mood: 22, previewMode: "workout" },
      { id: "gm_shake", name: "运动乳清蛋白冰摇奶昔", emoji: "🥤", price: 32, tag: "补给", hunger: 18, energy: 24, mood: 12, previewMode: "drink" },
    ],
  },
  venue_dojo: {
    id: "venue_dojo",
    title: "岭南咏春木人桩武馆",
    subtitle: "佛山正宗咏春拳法 · 木人桩一百零八式对练",
    emoji: "🥋",
    products: [
      { id: "dj_dummy", name: "咏春木人桩日字冲拳演练", emoji: "🥋", price: 0, tag: "传承", mood: 22, previewMode: "workout" },
      { id: "dj_master", name: "拜师一对一咏春实战私教课", emoji: "🐉", price: 160, tag: "进阶", energy: 10, mood: 34, previewMode: "workout" },
    ],
  },
  venue_diner: {
    id: "venue_diner",
    title: "苍蝇馆子 / 港式大排档明档灶",
    subtitle: "猛火镬气现炒 · 深夜烟火气招牌粤菜",
    emoji: "🔥",
    products: [
      { id: "dn_hefen", name: "猛火干炒牛河（镬气十足）", emoji: "🍜", price: 32, tag: "必点", hunger: 36, mood: 18, previewMode: "eat" },
      { id: "dn_crab", name: "避风塘蒜香炒肉蟹", emoji: "🦀", price: 148, tag: "招牌", hunger: 48, mood: 28, previewMode: "eat" },
      { id: "dn_clams", name: "紫苏爆炒花甲王 + 冰啤", emoji: "🦪", price: 56, tag: "宵夜", hunger: 32, mood: 22, previewMode: "eat" },
    ],
  },
  venue_dimsum: {
    id: "venue_dimsum",
    title: "岭南早茶不锈钢点心推车",
    subtitle: "一盅两件 · 现蒸竹笼广式茶点随拿随吃",
    emoji: "🥟",
    products: [
      { id: "ds_shrimp", name: "晶莹鲜虾饺皇（一笼4只）", emoji: "🥟", price: 36, tag: "头牌", hunger: 26, mood: 18, previewMode: "eat" },
      { id: "ds_claw", name: "豉汁蒸虎皮凤爪 + 干蒸烧卖", emoji: "🍗", price: 42, tag: "经典", hunger: 30, mood: 20, previewMode: "eat" },
      { id: "ds_puer", name: "十年陈皮普洱功夫茶一壶", emoji: "🍵", price: 28, tag: "解腻", energy: 20, mood: 18, previewMode: "drink" },
    ],
  },
  venue_hotel: {
    id: "venue_hotel",
    title: "五星级酒店鎏金大理石前台",
    subtitle: "办理贵宾入住 · 海景行政套房深度休整",
    emoji: "🛎️",
    products: [
      { id: "ht_room", name: "豪华城景大床房入住（满血恢复）", emoji: "🛏️", price: 488, tag: "五星", energy: 80, mood: 36, previewMode: "heal" },
      { id: "ht_suite", name: "顶层海景行政套房 + 下午茶", emoji: "🥂", price: 1280, tag: "尊享", energy: 100, mood: 50, previewMode: "heal" },
    ],
  },
  venue_barber: {
    id: "venue_barber",
    title: "潮牌美发环灯镜台造型区",
    subtitle: "总监洗剪吹 · 湾区潮流造型焕新",
    emoji: "💈",
    products: [
      { id: "bb_cut", name: "首席设计师精剪造型", emoji: "✂️", price: 88, tag: "人气", mood: 24, previewMode: "service" },
      { id: "bb_spa", name: "头皮精油舒缓 SPA 护理", emoji: "💆", price: 158, tag: "放松", energy: 30, mood: 32, previewMode: "heal" },
    ],
  },
  venue_showroom: {
    id: "venue_showroom",
    title: "旗舰 4S 店旋转展车台",
    subtitle: "近距赏鉴概念电动轿跑 · 预约 VIP 道路试驾",
    emoji: "🏎️",
    products: [
      { id: "sr_tour", name: "免费静态品鉴与座舱讲解", emoji: "🚘", price: 0, tag: "免费", mood: 16, previewMode: "service" },
      { id: "sr_drive", name: "预约湾区赛道 VIP 试驾体验", emoji: "🏁", price: 0, tag: "尊享", mood: 24, previewMode: "service" },
    ],
  },
  venue_ev_charge: {
    id: "venue_ev_charge",
    title: "液冷双枪 800V 超充桩",
    subtitle: "1 秒 1 公里极速补能 · 支持扫码即充",
    emoji: "⚡",
    products: [
      { id: "ev_fast", name: "800V 液冷极速满电快充", emoji: "⚡", price: 45, tag: "10分钟", mood: 14, previewMode: "service" },
    ],
  },
  venue_car_wash: {
    id: "venue_car_wash",
    title: "B2 地下车库精洗美容龙门架",
    subtitle: "高压无接触精洗 · 纳米镀晶打蜡",
    emoji: "🚿",
    products: [
      { id: "cw_std", name: "全自动无接触泡沫精洗", emoji: "🫧", price: 38, tag: "快洗", mood: 14, previewMode: "service" },
      { id: "cw_wax", name: "漆面纳米镀晶打蜡精护", emoji: "✨", price: 168, tag: "焕新", mood: 24, previewMode: "service" },
    ],
  },
  venue_bank: {
    id: "venue_bank",
    title: "私人银行防弹玻璃大理石柜台",
    subtitle: "跨境理财分红领取 · 资产管理与贵宾咨询",
    emoji: "🏦",
    products: [
      { id: "bk_dividend", name: "领取大湾区跨境理财日息红利 (+¥300)", emoji: "💰", price: 0, tag: "每日收益", mood: 18, previewMode: "bank_bonus" },
      { id: "bk_vip", name: "私人银行贵宾室资产体检", emoji: "📊", price: 0, tag: "贵宾", mood: 12, previewMode: "service" },
    ],
  },
  venue_police: {
    id: "venue_police",
    title: "110 智慧接警三联屏指挥台",
    subtitle: "治安求助 · 公益普法与安全登记",
    emoji: "🚓",
    products: [
      { id: "pl_report", name: "查询社区治安态势与安全登记", emoji: "🛡️", price: 0, tag: "便民", mood: 12, previewMode: "service" },
      { id: "pl_clear", name: "主动缴纳违章罚款（清空通缉）", emoji: "📋", price: 200, tag: "守法", mood: 16, previewMode: "service" },
    ],
  },
  venue_court: {
    id: "venue_court",
    title: "庄严审判庭高台法官席",
    subtitle: "旁听公开庭审 · 感受湾区法治精神",
    emoji: "⚖️",
    products: [
      { id: "ct_listen", name: "旁听民商事公开庭审", emoji: "⚖️", price: 0, tag: "法治", mood: 14, previewMode: "service" },
    ],
  },
  venue_school: {
    id: "venue_school",
    title: "高校阶梯讲堂 & 创客实验室",
    subtitle: "聆听大湾区前沿公开课 · 动手做科技实验",
    emoji: "🎓",
    products: [
      { id: "sc_lecture", name: "旁听 AI 与机器人前沿讲座", emoji: "🎓", price: 0, tag: "公开课", mood: 18, previewMode: "read" },
      { id: "sc_lab", name: "动手完成创客芯片焊接实验", emoji: "🔬", price: 0, tag: "实操", mood: 22, previewMode: "service" },
    ],
  },
  venue_transit: {
    id: "venue_transit",
    title: "航空 / 高铁 / 地铁智慧值机与闸机",
    subtitle: "自助打印登机牌 · 一卡通刷卡过闸 · 实时班次查询",
    emoji: "✈️",
    products: [
      { id: "tr_checkin", name: "自助办理值机与打印登机牌", emoji: "🎫", price: 0, tag: "秒办", mood: 14, previewMode: "service" },
      { id: "tr_lounge", name: "贵宾候机候车休息室体验", emoji: "☕", price: 88, tag: "VIP", energy: 30, mood: 24, previewMode: "drink" },
    ],
  },
};

export function isRetailFixture(id: HomeFixtureId): id is RetailStationId {
  return id.startsWith("retail_") || id.startsWith("venue_");
}
