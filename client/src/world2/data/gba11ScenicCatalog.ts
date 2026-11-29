import type { WorldRegionId } from "../cityData";

export type ScenicActionKind =
  | "coaster"
  | "ferris"
  | "world_theater"
  | "world_outdoor"
  | "fishing"
  | "swimming"
  | "speedboat"
  | "yacht"
  | "city_tour_indoor"
  | "city_tour_ferris"
  | "hiking_sunrise"
  | "hiking_nightview"
  | "bungee_drop"
  | "cable_car"
  | "fireworks_show"
  | "disneyland";

export interface ScenicTicketSpec {
  id: string;
  cityId: WorldRegionId | "all";
  cityName: string;
  name: string;
  emoji: string;
  desc: string;
  ticketPrice: number; // 0 = free public park
  vipExtra: number; // fast-pass surcharge
  queuePeople: number;
  queueSec: number;
  actionKind: ScenicActionKind;
  accent: string;
  peakElevationM?: number; // for mountain hiking spots (e.g., 梧桐山 943m)
}

export const ALL_GBA_SCENIC_SPOTS: ReadonlyArray<ScenicTicketSpec> = [
  // ======================== 深圳 (Shenzhen — 8 大携程/美团热门景区) ========================
  { id: "sz_wutong_sunrise", cityId: "sz", cityName: "深圳", name: "梧桐山 · 爬山登顶看日出", emoji: "🌅", desc: "免费登山步道 · 登顶943m鹏城第一峰看金色日出云海", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "hiking_sunrise", accent: "#f97316", peakElevationM: 943 },
  { id: "sz_happy_valley", cityId: "sz", cityName: "深圳", name: "欢乐谷 · 全日票（雪域雄鹰过山车）", emoji: "🎢", desc: "携程/美团参考价 ¥230 · 3D 轨道 95km/h 弹射俯冲", ticketPrice: 230, vipExtra: 60, queuePeople: 18, queueSec: 4, actionKind: "coaster", accent: "#ef4444" },
  { id: "sz_bay_glory", cityId: "sz", cityName: "深圳", name: "欢乐港湾 · 湾区之光摩天轮", emoji: "🎡", desc: "42m 透明全景座舱 · 360° 俯瞰前海湾", ticketPrice: 98, vipExtra: 35, queuePeople: 12, queueSec: 3, actionKind: "ferris", accent: "#0ea5e9" },
  { id: "sz_world_theater", cityId: "sz", cityName: "深圳", name: "世界之窗 · 日场全票（室内剧场）", emoji: "🎭", desc: "携程参考价 ¥220 · 塔前售票厅扫码出票，排队过闸后进入环球演艺大剧场", ticketPrice: 220, vipExtra: 50, queuePeople: 15, queueSec: 3, actionKind: "world_theater", accent: "#f59e0b" },
  { id: "sz_world_night_fireworks", cityId: "sz", cityName: "深圳", name: "世界之窗 · 夜场特惠（烟花无人机秀）", emoji: "🎆", desc: "17:00后夜场特惠 ¥125 · 闸机核销后站上观景台看实景烟花", ticketPrice: 125, vipExtra: 35, queuePeople: 14, queueSec: 3, actionKind: "fireworks_show", accent: "#a855f7" },
  { id: "sz_world_outdoor", cityId: "sz", cityName: "深圳", name: "世界之窗 · 园区", emoji: "🗼", desc: "深南正门入园。八大区点名仿建已按园内比例放好：铁塔 108 米，东京铁塔 22.2 米，尼亚加拉面宽 82 米", ticketPrice: 120, vipExtra: 35, queuePeople: 9, queueSec: 2, actionKind: "world_outdoor", accent: "#d97706" },
  { id: "sz_dameisha_swim", cityId: "sz", cityName: "深圳", name: "大梅沙海滨浴场 · 下水游泳", emoji: "🏊", desc: "免费滨海浴场 · 动态水波自由畅游", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "swimming", accent: "#06b6d4" },
  { id: "sz_lianhuashan", cityId: "sz", cityName: "深圳", name: "莲花山公园 · 山顶广场（真实地形爬山）", emoji: "🏔️", desc: "免费入园 · 真实 NASA SRTM 多山头连绵山脊，登顶 106m 俯瞰福田 CBD 中轴线", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "hiking_sunrise", accent: "#22c55e", peakElevationM: 106 },
  { id: "sz_bay_fishing", cityId: "sz", cityName: "深圳", name: "深圳湾观海栈道 · 实景垂钓", emoji: "🎣", desc: "免费海钓 · 钓金鲳石斑赚 ¥120~1680", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "fishing", accent: "#10b981" },

  // ======================== 广州 (Guangzhou — 5 大携程/美团热门) ========================
  { id: "gz_canton_drop", cityId: "gz", cityName: "广州", name: "广州塔 · 480m 极速云霄速降", emoji: "🪂", desc: "携程套票 ¥398 · 世界最高垂直速降跳楼机", ticketPrice: 398, vipExtra: 60, queuePeople: 20, queueSec: 4, actionKind: "bungee_drop", accent: "#f43f5e", peakElevationM: 480 },
  { id: "gz_canton_tower", cityId: "gz", cityName: "广州", name: "广州塔 · 460m 摩天轮套票", emoji: "🗼", desc: "携程套票 ¥298 · 高空横向泡泡舱俯瞰珠江新城", ticketPrice: 298, vipExtra: 50, queuePeople: 22, queueSec: 4, actionKind: "city_tour_ferris", accent: "#ec4899" },
  { id: "gz_baiyun_mt", cityId: "gz", cityName: "广州", name: "白云山 · 摩星岭登高看日出", emoji: "🏔️", desc: "羊城第一秀 · 爬山登顶382m俯瞰广州全景", ticketPrice: 10, vipExtra: 15, queuePeople: 6, queueSec: 2, actionKind: "hiking_sunrise", accent: "#16a34a", peakElevationM: 382 },
  { id: "gz_pearl_cruise", cityId: "gz", cityName: "广州", name: "珠江夜游 · 豪华观光游轮", emoji: "🛥️", desc: "购票登船欣赏猎德大桥与广州塔灯光秀", ticketPrice: 118, vipExtra: 35, queuePeople: 14, queueSec: 3, actionKind: "yacht", accent: "#6366f1" },
  { id: "gz_chimelong_coaster", cityId: "gz", cityName: "广州", name: "长隆欢乐世界 · 垂直过山车", emoji: "🎢", desc: "携程成人票 ¥235 · 经典十环/垂直过山车", ticketPrice: 235, vipExtra: 65, queuePeople: 20, queueSec: 4, actionKind: "coaster", accent: "#dc2626" },

  // ======================== 香港 (Hong Kong — 5 大景区) ========================
  { id: "hk_disneyland", cityId: "hk", cityName: "香港", name: "香港迪士尼乐园 · 奇妙梦想城堡+旋转木马", emoji: "🏰", desc: "携程一日票 ¥588 · 打卡奇妙梦想城堡、乘3D旋转木马看城堡烟花秀", ticketPrice: 588, vipExtra: 120, queuePeople: 26, queueSec: 4, actionKind: "disneyland", accent: "#ec4899" },
  { id: "hk_victoria_peak", cityId: "hk", cityName: "香港", name: "太平山顶 · 复古缆车+凌霄阁联票", emoji: "🚠", desc: "携程往返联票 ¥112 · 45°斜坡复古缆车看百万夜景", ticketPrice: 112, vipExtra: 45, queuePeople: 22, queueSec: 3, actionKind: "cable_car", accent: "#8b5cf6", peakElevationM: 552 },
  { id: "hk_victoria_yacht", cityId: "hk", cityName: "香港", name: "维多利亚港 · 星光游轮", emoji: "🛳️", desc: "购票登船夜游中环与尖沙咀海滨", ticketPrice: 138, vipExtra: 40, queuePeople: 16, queueSec: 3, actionKind: "yacht", accent: "#3b82f6" },
  { id: "hk_ocean_park", cityId: "hk", cityName: "香港", name: "香港海洋公园 · 动感快车过山车", emoji: "🎢", desc: "临海悬崖极速过山车体验", ticketPrice: 360, vipExtra: 70, queuePeople: 19, queueSec: 4, actionKind: "coaster", accent: "#0284c7" },
  { id: "hk_repulse_bay", cityId: "hk", cityName: "香港", name: "浅水湾海滨 · 畅游与海钓", emoji: "🏊", desc: "香港经典月牙形海湾下水游泳", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "swimming", accent: "#06b6d4" },

  // ======================== 澳门 (Macau — 4 大景区) ========================
  { id: "mo_bungee", cityId: "mo", cityName: "澳门", name: "澳门旅游塔 · 233m 极限笨猪跳", emoji: "🪂", desc: "全球最高商业蹦极 · 含观光层+勇敢者证书", ticketPrice: 2888, vipExtra: 120, queuePeople: 8, queueSec: 3, actionKind: "bungee_drop", accent: "#ef4444", peakElevationM: 233 },
  { id: "mo_tower", cityId: "mo", cityName: "澳门", name: "澳门旅游塔 · 高空全景观光", emoji: "🏙️", desc: "338m 玻璃观光舱俯瞰路氹金光大道", ticketPrice: 168, vipExtra: 50, queuePeople: 14, queueSec: 3, actionKind: "city_tour_ferris", accent: "#f59e0b" },
  { id: "mo_house_water", cityId: "mo", cityName: "澳门", name: "新濠天地 · 水舞间室内大剧场", emoji: "🎭", desc: "沉浸式 3D 室内顶级演艺大秀", ticketPrice: 260, vipExtra: 75, queuePeople: 20, queueSec: 4, actionKind: "city_tour_indoor", accent: "#e11d48" },
  { id: "mo_hac_sa", cityId: "mo", cityName: "澳门", name: "黑沙海滩 · 海滨游泳与快艇", emoji: "🚤", desc: "购票乘豪华快艇出海兜风", ticketPrice: 88, vipExtra: 30, queuePeople: 6, queueSec: 2, actionKind: "speedboat", accent: "#2563eb" },

  // ======================== 珠海 (Zhuhai — 4 大景区) ========================
  { id: "zh_chimelong", cityId: "zh", cityName: "珠海", name: "长隆海洋王国 · 全日票（鲸鲨馆）", emoji: "🐋", desc: "携程平日票 ¥395 · 巨型鲸鲨馆与三大演艺剧场", ticketPrice: 395, vipExtra: 80, queuePeople: 24, queueSec: 4, actionKind: "city_tour_indoor", accent: "#0284c7" },
  { id: "zh_chimelong_fireworks", cityId: "zh", cityName: "珠海", name: "长隆海洋王国 · 海洋幻彩烟花秀", emoji: "🎆", desc: "夜间湖面烟花+无人机+水上飞人盛典", ticketPrice: 168, vipExtra: 40, queuePeople: 18, queueSec: 3, actionKind: "fireworks_show", accent: "#a855f7" },
  { id: "zh_lovers_road", cityId: "zh", cityName: "珠海", name: "情侣路香炉湾 · 海滨游泳/垂钓", emoji: "🏊", desc: "浪漫海岸线免费下水畅游", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "swimming", accent: "#06b6d4" },
  { id: "zh_dongao_boat", cityId: "zh", cityName: "珠海", name: "东澳岛/外伶仃岛 · 豪华快艇", emoji: "🚤", desc: "买船票乘快艇出海跳岛游", ticketPrice: 110, vipExtra: 35, queuePeople: 10, queueSec: 3, actionKind: "speedboat", accent: "#0ea5e9" },

  // ======================== 佛山 (Foshan — 3 大景区) ========================
  { id: "fs_lingnan", cityId: "fs", cityName: "佛山", name: "岭南天地/祖庙 · 非遗醒狮剧场", emoji: "🦁", desc: "步入室内演武剧场观赏醒狮与黄飞鸿武术", ticketPrice: 68, vipExtra: 25, queuePeople: 8, queueSec: 2, actionKind: "city_tour_indoor", accent: "#dc2626" },
  { id: "fs_xiqiao_mt", cityId: "fs", cityName: "佛山", name: "西樵山 · 爬山登顶看晨曦", emoji: "🏔️", desc: "珠江文明灯塔 · 登顶346m看岭南云海日出", ticketPrice: 55, vipExtra: 20, queuePeople: 7, queueSec: 2, actionKind: "hiking_sunrise", accent: "#15803d", peakElevationM: 346 },
  { id: "fs_shunde_eye", cityId: "fs", cityName: "佛山", name: "顺德欢乐海岸 · 顺德眼摩天轮", emoji: "🎡", desc: "99m 摩天轮俯瞰顺德美食之都", ticketPrice: 90, vipExtra: 30, queuePeople: 11, queueSec: 3, actionKind: "ferris", accent: "#f43f5e" },

  // ======================== 东莞 (Dongguan — 3 大景区) ========================
  { id: "dg_songshan_boat", cityId: "dg", cityName: "东莞", name: "松山湖 · 滨湖游船观光", emoji: "⛵", desc: "乘船游览松山湖欧洲小镇沿岸", ticketPrice: 58, vipExtra: 20, queuePeople: 7, queueSec: 2, actionKind: "speedboat", accent: "#10b981" },
  { id: "dg_yinping_mt", cityId: "dg", cityName: "东莞", name: "银瓶山 · 东莞第一峰爬山看日出", emoji: "🌅", desc: "登顶898m东莞最高峰观云海日出", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "hiking_sunrise", accent: "#ea580c", peakElevationM: 898 },
  { id: "dg_songshan_fish", cityId: "dg", cityName: "东莞", name: "松山湖生态栈道 · 垂钓休闲", emoji: "🎣", desc: "免费湖畔钓鱼体验", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "fishing", accent: "#14b8a6" },

  // ======================== 中山 (Zhongshan — 3 大景区) ========================
  { id: "zs_sunwen", cityId: "zs", cityName: "中山", name: "孙文西路 · 岭南文化大戏院", emoji: "🏛️", desc: "体验百年骑楼室内粤剧演艺", ticketPrice: 45, vipExtra: 15, queuePeople: 5, queueSec: 2, actionKind: "city_tour_indoor", accent: "#8b5cf6" },
  { id: "zs_wugui_mt", cityId: "zs", cityName: "中山", name: "五桂山 · 登高徒步看日出", emoji: "🏔️", desc: "中山绿肺 · 登顶531m主峰看湾区晨曦", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "hiking_sunrise", accent: "#16a34a", peakElevationM: 531 },
  { id: "zs_qijiang_ferris", cityId: "zs", cityName: "中山", name: "兴中广场 · 幻彩摩天轮", emoji: "🎡", desc: "俯瞰岐江河两岸灯火", ticketPrice: 68, vipExtra: 20, queuePeople: 8, queueSec: 2, actionKind: "ferris", accent: "#ec4899" },

  // ======================== 惠州 (Huizhou — 4 大景区) ========================
  { id: "hz_luofu_cable", cityId: "hz", cityName: "惠州", name: "罗浮山 · 门票+往返高山索道套票", emoji: "🚠", desc: "携程套票 ¥135 · 乘高山缆车直达鹰嘴岩俯瞰群山", ticketPrice: 135, vipExtra: 30, queuePeople: 12, queueSec: 3, actionKind: "cable_car", accent: "#ea580c", peakElevationM: 676 },
  { id: "hz_westlake", cityId: "hz", cityName: "惠州", name: "惠州西湖 · 画舫泛舟游湖", emoji: "🛶", desc: "登船畅游五湖六桥十八景", ticketPrice: 58, vipExtra: 20, queuePeople: 6, queueSec: 2, actionKind: "speedboat", accent: "#14b8a6" },
  { id: "hz_luofu_mt", cityId: "hz", cityName: "惠州", name: "罗浮山 · 飞云顶徒步爬山看日出", emoji: "🌅", desc: "大门票 ¥54 · 登顶1296m飞云顶看金色日出云海", ticketPrice: 54, vipExtra: 20, queuePeople: 9, queueSec: 2, actionKind: "hiking_sunrise", accent: "#f97316", peakElevationM: 1296 },
  { id: "hz_xunliao_swim", cityId: "hz", cityName: "惠州", name: "巽寮湾/双月湾 · 海滨畅游", emoji: "🏊", desc: "粤东最美白沙滩下水游泳", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "swimming", accent: "#06b6d4" },

  // ======================== 江门 (Jiangmen — 3 大景区) ========================
  { id: "jm_kaiping", cityId: "jm", cityName: "江门", name: "开平碉楼 · 侨乡风情演艺厅", emoji: "🏰", desc: "打卡世界文化遗产室内侨乡剧场", ticketPrice: 78, vipExtra: 25, queuePeople: 9, queueSec: 2, actionKind: "city_tour_indoor", accent: "#ca8a04" },
  { id: "jm_guifeng_mt", cityId: "jm", cityName: "江门", name: "圭峰山 · 绿护桃源爬山看日出", emoji: "🏔️", desc: "登顶545m俯瞰新会侨乡晨雾", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "hiking_sunrise", accent: "#15803d", peakElevationM: 545 },
  { id: "jm_chuandao_boat", cityId: "jm", cityName: "江门", name: "上下川岛 · 快艇出海与海钓", emoji: "🚤", desc: "买船票乘快艇畅游南海明珠", ticketPrice: 92, vipExtra: 30, queuePeople: 8, queueSec: 2, actionKind: "speedboat", accent: "#0284c7" },

  // ======================== 肇庆 (Zhaoqing — 3 大景区) ========================
  { id: "zq_sevenstar", cityId: "zq", cityName: "肇庆", name: "七星岩 · 大门票+星湖溶洞游船联票", emoji: "⛰️", desc: "携程联票 ¥115（门票¥70+游船¥45）穿梭喀斯特山水", ticketPrice: 115, vipExtra: 25, queuePeople: 10, queueSec: 3, actionKind: "speedboat", accent: "#059669" },
  { id: "zq_dinghu_mt", cityId: "zq", cityName: "肇庆", name: "鼎湖山 · 登高吸氧看日出", emoji: "🌅", desc: "北回归线绿宝石 · 登顶1000m鸡笼山看日出", ticketPrice: 70, vipExtra: 20, queuePeople: 8, queueSec: 2, actionKind: "hiking_sunrise", accent: "#16a34a", peakElevationM: 1000 },
  { id: "zq_starlake_fish", cityId: "zq", cityName: "肇庆", name: "星湖湿地 · 滨水栈道垂钓", emoji: "🎣", desc: "免费垂钓打卡七星岩倒影", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "fishing", accent: "#0d9488" },
];

export const CORE_SCENIC_ATTRACTIONS = ALL_GBA_SCENIC_SPOTS.slice(0, 8);
export const GBA_11_CITY_SIGNATURE_PARKS = ALL_GBA_SCENIC_SPOTS.slice(8);

const ANNUAL_PASS_KEY = "world2_gba11_annual_pass_v1";
export const ANNUAL_PASS_PRICE = 888;

export function hasGbaAnnualPass(): boolean {
  try {
    return localStorage.getItem(ANNUAL_PASS_KEY) === "1";
  } catch {
    return false;
  }
}

export function setGbaAnnualPassOwned(): void {
  try {
    localStorage.setItem(ANNUAL_PASS_KEY, "1");
  } catch {
    // ignore
  }
}
