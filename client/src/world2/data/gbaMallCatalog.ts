/**
 * GBA 11-City Supermarket & Flagship Shopping Mall Catalog (`#world2`)
 *
 * Powers authentic indoor shopping inside all 11-city supermarkets (`market`)
 * and flagship shopping centers (`mall`), including city-exclusive local specialties.
 */
import type { WorldRegionId } from "../cityData";

export interface MallShopItem {
  id: string;
  name: string;
  emoji: string;
  category: "fresh" | "specialty" | "dining" | "lifestyle";
  price: number;
  hunger: number;
  mood: number;
  desc: string;
}

const SUPERMARKET_CORE_ITEMS: readonly MallShopItem[] = [
  { id: "sm_roast_chicken", name: "山姆招牌秘制烤鸡", emoji: "🍗", category: "fresh", price: 39, hunger: 36, mood: 14, desc: "金黄多汁整只热烤鸡，会员店必抢爆款" },
  { id: "sm_durian_cake", name: "猫山王榴莲千层蛋糕", emoji: "🍰", category: "fresh", price: 88, hunger: 28, mood: 24, desc: "十层绵密奶油配浓香榴莲果肉" },
  { id: "sm_hema_lobster", name: "盒马鲜活波士顿龙虾（现蒸）", emoji: "🦞", category: "fresh", price: 168, hunger: 45, mood: 32, desc: "生鲜水缸现捞蒜蓉粉丝蒸，鲜甜弹牙" },
  { id: "sm_mango_pomelo", name: "鲜榨杨枝甘露桶", emoji: "🥭", category: "fresh", price: 19, hunger: 16, mood: 12, desc: "冰爽芒果西柚西米露，逛街解渴神器" },
  { id: "sm_cherry_box", name: "智利 JJ 级车厘子礼盒", emoji: "🍒", category: "fresh", price: 128, hunger: 22, mood: 26, desc: "脆甜爆汁当季精选礼盒" },
  { id: "sm_coffee", name: "24H 现磨冰美式 / 拿铁", emoji: "☕", category: "fresh", price: 15, hunger: 6, mood: 14, desc: "提神醒脑，大湾区打工人续命必备" },
];

const MALL_FLAGSHIP_ITEMS: readonly MallShopItem[] = [
  { id: "ml_beef_hotpot", name: "潮汕鲜切吊龙牛肉火锅双人餐", emoji: "🍲", category: "dining", price: 158, hunger: 55, mood: 30, desc: "手打牛肉丸配沙茶酱，鲜嫩烫口" },
  { id: "ml_canton_roast", name: "米其林深井烧鹅拼蜜汁叉烧饭", emoji: "🍖", category: "dining", price: 68, hunger: 42, mood: 20, desc: "皮脆肉嫩，广府烧腊灵魂" },
  { id: "ml_imax_combo", name: "IMAX 巨幕影城双人爆米花套票", emoji: "🍿", category: "lifestyle", price: 96, hunger: 18, mood: 36, desc: "激光巨幕大片配焦糖爆米花" },
  { id: "ml_streetwear", name: "大湾区限定国潮联名卫衣", emoji: "🧥", category: "lifestyle", price: 299, hunger: 0, mood: 42, desc: "重磅纯棉刺绣潮牌单品，回头率拉满" },
  { id: "ml_earbuds", name: "空间音频主动降噪无线耳机", emoji: "🎧", category: "lifestyle", price: 499, hunger: 0, mood: 48, desc: "通勤降噪与高保真音乐一步到位" },
  { id: "ml_rooftop_tea", name: "中庭花园手打柠檬鸭屎香", emoji: "🍋", category: "dining", price: 22, hunger: 12, mood: 18, desc: "香水柠檬暴打潮汕凤凰单丛" },
];

const CITY_SPECIALTIES: Readonly<Record<WorldRegionId, readonly MallShopItem[]>> = {
  sz: [
    { id: "sp_sz_pigeon", name: "深圳光明红烧乳鸽礼盒", emoji: "🕊️", category: "specialty", price: 58, hunger: 32, mood: 22, desc: "皮脆肉滑骨香，深圳本土名菜" },
    { id: "sp_sz_oyster", name: "沙井鲜烤生蚝伴手礼", emoji: "🦪", category: "specialty", price: 66, hunger: 26, mood: 20, desc: "宝安千年蚝乡鲜味特产" },
  ],
  gz: [
    { id: "sp_gz_dimsum", name: "广州陶陶居虾饺鸡仔饼礼盒", emoji: "🥟", category: "specialty", price: 62, hunger: 30, mood: 24, desc: "西关百年老字号广式茶点" },
    { id: "sp_gz_soup", name: "广府老火靓汤（椰子鸡煲）", emoji: "🥣", category: "specialty", price: 78, hunger: 38, mood: 22, desc: "清甜滋补，羊城饭桌灵魂" },
  ],
  hk: [
    { id: "sp_hk_cookie", name: "香港尖沙咀珍妮曲奇四味铁盒", emoji: "🍪", category: "specialty", price: 118, hunger: 20, mood: 30, desc: "牛油香气浓郁，港式伴手礼顶流" },
    { id: "sp_hk_milktea", name: "兰芳园丝袜奶茶配冰火菠萝油", emoji: "🧋", category: "specialty", price: 38, hunger: 26, mood: 22, desc: "茶香丝滑，港味下午茶经典" },
  ],
  mo: [
    { id: "sp_mo_tart", name: "澳门安德鲁现烤葡式蛋挞（6入）", emoji: "🥧", category: "specialty", price: 56, hunger: 28, mood: 28, desc: "焦糖酥皮奶香浓郁，澳门必买" },
    { id: "sp_mo_almond", name: "官也街炭烧杏仁饼手信礼盒", emoji: "🎁", category: "specialty", price: 88, hunger: 22, mood: 26, desc: "古法炭烤松脆，满口杏仁香" },
  ],
  zh: [
    { id: "sp_zh_oyster", name: "珠海横琴炭烤肥美大生蚝", emoji: "🦪", category: "specialty", price: 72, hunger: 30, mood: 24, desc: "咸淡水交汇孕育的乳白鲜蚝" },
    { id: "sp_zh_crab", name: "斗门重壳蟹海鲜礼盒", emoji: "🦀", category: "specialty", price: 148, hunger: 40, mood: 30, desc: "珠海海味珍品，膏满肉厚" },
  ],
  fs: [
    { id: "sp_fs_milk", name: "顺德大良水牛奶双皮奶", emoji: "🍮", category: "specialty", price: 24, hunger: 20, mood: 22, desc: "双层奶皮香醇嫩滑，世界美食之都招牌" },
    { id: "sp_fs_cake", name: "佛山盲公饼与伦教糕礼盒", emoji: "🍘", category: "specialty", price: 42, hunger: 24, mood: 20, desc: "岭南非遗百年传统糕点" },
  ],
  dg: [
    { id: "sp_dg_sausage", name: "东莞厚街广式风干腊肠礼盒", emoji: "🌭", category: "specialty", price: 78, hunger: 28, mood: 22, desc: "酒香浓郁肥瘦相间，煲仔饭绝配" },
    { id: "sp_dg_goose", name: "莞味烧鹅濑粉套餐", emoji: "🍜", category: "specialty", price: 36, hunger: 34, mood: 20, desc: "脆皮烧鹅配弹牙手工濑粉" },
  ],
  zs: [
    { id: "sp_zs_pigeon", name: "中山石岐脆皮乳鸽皇", emoji: "🕊️", category: "specialty", price: 56, hunger: 34, mood: 24, desc: "百年名菜，外酥里嫩爆汁" },
    { id: "sp_zs_almond", name: "咀香园绿豆杏仁饼礼盒", emoji: "🥮", category: "specialty", price: 64, hunger: 22, mood: 22, desc: "香山老字号地道手信" },
  ],
  hz: [
    { id: "sp_hz_pork", name: "惠州客家梅菜扣肉礼盒", emoji: "🥘", category: "specialty", price: 68, hunger: 38, mood: 24, desc: "东江客家名菜，梅菜咸香软糯" },
    { id: "sp_hz_chicken", name: "东江手撕盐焗鸡", emoji: "🍗", category: "specialty", price: 58, hunger: 36, mood: 22, desc: "皮爽肉滑咸香入骨" },
  ],
  jm: [
    { id: "sp_jm_chenpi", name: "江门新会十年正宗大红陈皮", emoji: "🍊", category: "specialty", price: 138, hunger: 8, mood: 32, desc: "五邑非遗珍品，泡茶煲汤满室生香" },
    { id: "sp_jm_eel", name: "台山黄鳝煲仔饭", emoji: "🍚", category: "specialty", price: 48, hunger: 40, mood: 22, desc: "焦香锅巴配鲜嫩黄鳝丝" },
  ],
  zq: [
    { id: "sp_zq_zongzi", name: "肇庆端州正宗大裹蒸粽", emoji: "🫔", category: "specialty", price: 32, hunger: 38, mood: 22, desc: "冬叶包裹糯米绿豆五花肉，软糯清香" },
    { id: "sp_zq_inkstone", name: "端砚文创工艺镇纸礼盒", emoji: "🖋️", category: "specialty", price: 158, hunger: 0, mood: 36, desc: "中国四大名砚之首，极具收藏价值" },
  ],
};

export function getCommercialShopCatalog(
  layout: "market" | "mall",
  regionId: WorldRegionId,
): MallShopItem[] {
  const local = CITY_SPECIALTIES[regionId] ?? CITY_SPECIALTIES.sz;
  const base = layout === "market" ? SUPERMARKET_CORE_ITEMS : MALL_FLAGSHIP_ITEMS;
  return [...local, ...base];
}
