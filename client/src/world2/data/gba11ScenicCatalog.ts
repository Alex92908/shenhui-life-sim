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
  { id: "sz_dameisha_swim", cityId: "sz", cityName: "深圳", name: "大梅沙海滨浴场 · 下水游泳与沙滩晒太阳", emoji: "🏖️", desc: "免费滨海浴场 · 3D 浪花畅游（自由泳/蛙泳/仰泳）+ 遮阳伞躺椅日光浴", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "swimming", accent: "#06b6d4" },
  { id: "sz_xiaomeisha_beach", cityId: "sz", cityName: "深圳", name: "小梅沙海滨浴场 · 东方夏威夷沙滩", emoji: "🌴", desc: "美团参考票 ¥50 · 月牙形细沙滩下水游泳、沙滩椅晒太阳与日落烧烤", ticketPrice: 50, vipExtra: 20, queuePeople: 6, queueSec: 2, actionKind: "swimming", accent: "#0ea5e9" },
  { id: "sz_yangmeikeng", cityId: "sz", cityName: "深圳", name: "杨梅坑 · 鹿嘴山庄美人鱼玻璃海", emoji: "🧜", desc: "免费最美海岸线 · 玻璃海浮潜畅游、沙滩日光浴打卡美人鱼悬崖海湾", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "swimming", accent: "#0284c7" },
  { id: "sz_infinity_pool", cityId: "sz", cityName: "深圳", name: "深圳湾天空无边际泳池 · 恒温泳道", emoji: "🏊", desc: "高端会所次卡 ¥128 · 25m 3D 蓝光标准恒温泳池畅游 + 池畔躺椅日光浴", ticketPrice: 128, vipExtra: 35, queuePeople: 4, queueSec: 2, actionKind: "swimming", accent: "#38bdf8" },
  { id: "sz_lianhuashan", cityId: "sz", cityName: "深圳", name: "莲花山公园 · 山顶广场（真实地形爬山）", emoji: "🏔️", desc: "免费入园 · 真实 NASA SRTM 多山头连绵山脊，登顶 106m 俯瞰福田 CBD 中轴线", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "hiking_sunrise", accent: "#22c55e", peakElevationM: 106 },
  { id: "sz_bay_fishing", cityId: "sz", cityName: "深圳", name: "深圳湾观海栈道 · 实景垂钓", emoji: "🎣", desc: "免费海钓 · 钓金鲳石斑赚 ¥120~1680", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "fishing", accent: "#10b981" },
  { id: "sz_oct_east", cityId: "sz", cityName: "深圳", name: "东部华侨城 · 茵特拉根云海索道", emoji: "🚡", desc: "携程套票 ¥180 · 打卡瑞士钟楼小镇并乘云海丛林缆车俯瞰大梅沙", ticketPrice: 180, vipExtra: 45, queuePeople: 14, queueSec: 3, actionKind: "cable_car", accent: "#dc2626", peakElevationM: 480 },
  { id: "sz_dapeng_fortress", cityId: "sz", cityName: "深圳", name: "大鹏所城 & 较场尾 · 600年古城漫步", emoji: "🏯", desc: "免费打卡鹏城起源明代古城墙、将军第与彩色民宿海岸", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "city_tour_indoor", accent: "#b45309" },
  { id: "sz_gankeng_town", cityId: "sz", cityName: "深圳", name: "甘坑古镇 · 客家排屋与凤凰谷灯笼夜", emoji: "🏮", desc: "免费入园 · 漫步客家吊脚楼古巷、打卡状元府与满街红灯笼", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "city_tour_indoor", accent: "#e11d48" },
  { id: "sz_penguin_island", cityId: "sz", cityName: "深圳", name: "腾讯全球总部「企鹅岛」· 未来科技城", emoji: "🐧", desc: "免费预约参访 · 打卡前海大铲湾腾讯云楼、四翼空中连廊与海滨绿岛", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "city_tour_indoor", accent: "#0284c7" },
  { id: "sz_dji_sky_city", cityId: "sz", cityName: "深圳", name: "大疆「天空之城」· 96m 悬空连桥打卡", emoji: "🛸", desc: "打卡南山留仙洞 192m 悬挑玻璃方盒双塔与高空悬索连桥科技地标", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "city_tour_indoor", accent: "#38bdf8" },
  { id: "sz_fairy_lake", cityId: "sz", cityName: "深圳", name: "仙湖植物园 & 弘法寺 · 梧桐山祈福", emoji: "⛩️", desc: "美团门票 ¥15 · 打卡金瓦弘法寺大雄宝殿与热带雨林化石森林", ticketPrice: 15, vipExtra: 15, queuePeople: 10, queueSec: 2, actionKind: "city_tour_indoor", accent: "#d97706" },
  { id: "sz_splendid_china", cityId: "sz", cityName: "深圳", name: "锦绣中华民俗村 · 微缩名胜与民族秀", emoji: "🏯", desc: "携程成人票 ¥220 · 一步游遍长城布达拉宫微缩名胜与大型民俗演艺", ticketPrice: 220, vipExtra: 50, queuePeople: 14, queueSec: 3, actionKind: "city_tour_indoor", accent: "#dc2626" },
  { id: "sz_pingan_cloud", cityId: "sz", cityName: "深圳", name: "平安金融中心 · 547m 云际观光层", emoji: "🏙️", desc: "携程门票 ¥200 · 登顶深圳第一高楼 116 层全透明玻璃悬空观景台", ticketPrice: 200, vipExtra: 50, queuePeople: 16, queueSec: 3, actionKind: "city_tour_ferris", accent: "#0ea5e9" },
  { id: "sz_baoan_t3_spot", cityId: "sz", cityName: "深圳", name: "深圳宝安国际机场 · T3 大飞鱼航站楼", emoji: "✈️", desc: "打卡 30m 标志性蜂窝天窗 T3 航站楼，过安检按 E 直接登机起飞！", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "city_tour_indoor", accent: "#0284c7" },

  // ======================== 广州 (Guangzhou — 7 大携程/美团热门) ========================
  { id: "gz_canton_drop", cityId: "gz", cityName: "广州", name: "广州塔 · 480m 极速云霄速降", emoji: "🪂", desc: "携程套票 ¥398 · 世界最高垂直速降跳楼机", ticketPrice: 398, vipExtra: 60, queuePeople: 20, queueSec: 4, actionKind: "bungee_drop", accent: "#f43f5e", peakElevationM: 480 },
  { id: "gz_canton_tower", cityId: "gz", cityName: "广州", name: "广州塔 · 460m 摩天轮套票", emoji: "🗼", desc: "携程套票 ¥298 · 高空横向泡泡舱俯瞰珠江新城", ticketPrice: 298, vipExtra: 50, queuePeople: 22, queueSec: 4, actionKind: "city_tour_ferris", accent: "#ec4899" },
  { id: "gz_baiyun_mt", cityId: "gz", cityName: "广州", name: "白云山 · 摩星岭登高看日出", emoji: "🏔️", desc: "羊城第一秀 · 爬山登顶382m俯瞰广州全景", ticketPrice: 10, vipExtra: 15, queuePeople: 6, queueSec: 2, actionKind: "hiking_sunrise", accent: "#16a34a", peakElevationM: 382 },
  { id: "gz_pearl_cruise", cityId: "gz", cityName: "广州", name: "珠江夜游 · 豪华观光游轮", emoji: "🛥️", desc: "购票登船欣赏猎德大桥与广州塔灯光秀", ticketPrice: 118, vipExtra: 35, queuePeople: 14, queueSec: 3, actionKind: "yacht", accent: "#6366f1" },
  { id: "gz_chimelong_coaster", cityId: "gz", cityName: "广州", name: "长隆欢乐世界 · 垂直过山车", emoji: "🎢", desc: "携程成人票 ¥235 · 经典十环/垂直过山车", ticketPrice: 235, vipExtra: 65, queuePeople: 20, queueSec: 4, actionKind: "coaster", accent: "#dc2626" },
  { id: "gz_chimelong_safari", cityId: "gz", cityName: "广州", name: "长隆野生动物世界 · 长颈鹿稀树草原", emoji: "🦒", desc: "携程成人票 ¥300 · 步入 3D 稀树草原园区近距离打卡长颈鹿与考拉树林", ticketPrice: 300, vipExtra: 75, queuePeople: 24, queueSec: 4, actionKind: "city_tour_indoor", accent: "#d97706" },
  { id: "gz_chimelong_circus", cityId: "gz", cityName: "广州", name: "长隆国际大马戏 · 环形火圈魔幻大秀", emoji: "🎪", desc: "携程普通座 ¥350 · 3D 圆形马戏主舞台观赏烈焰火圈与高空飞人", ticketPrice: 350, vipExtra: 90, queuePeople: 22, queueSec: 4, actionKind: "city_tour_indoor", accent: "#e11d48" },
  { id: "gz_shamian_island", cityId: "gz", cityName: "广州", name: "沙面岛 · 百年欧陆历史建筑群漫步", emoji: "🏛️", desc: "免费打卡广州百年欧陆洋楼、古榕林荫大道与白鹅潭江景", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "city_tour_indoor", accent: "#d97706" },
  { id: "gz_yongqingfang", cityId: "gz", cityName: "广州", name: "永庆坊 · 粤剧艺术博物馆与月亮桥", emoji: "🏮", desc: "免费游览西关骑楼、李小龙祖居与荔枝湾月亮桥岭南园林", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "city_tour_indoor", accent: "#dc2626" },
  { id: "gz_chen_clan", cityId: "gz", cityName: "广州", name: "陈家祠 · 广东民间工艺博物馆", emoji: "🏯", desc: "携程门票 ¥10 · 岭南建筑艺术明珠「三雕两塑」百年宗祠", ticketPrice: 10, vipExtra: 15, queuePeople: 8, queueSec: 2, actionKind: "city_tour_indoor", accent: "#b45309" },
  { id: "gz_sunac_snow", cityId: "gz", cityName: "广州", name: "广州热雪奇迹 · 华南最大室内滑雪场", emoji: "⛷️", desc: "美团滑雪票 ¥268 · 四季零下 6°C 步入 3D 冰雪极光滑雪世界", ticketPrice: 268, vipExtra: 60, queuePeople: 18, queueSec: 3, actionKind: "city_tour_indoor", accent: "#38bdf8" },
  { id: "gz_yuexiu_park", cityId: "gz", cityName: "广州", name: "越秀公园 · 镇海楼与五羊雕像", emoji: "🐏", desc: "免费登越秀山瞻仰羊城五羊石雕与明代五层朱红镇海楼", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "city_tour_indoor", accent: "#16a34a" },

  // ======================== 香港 (Hong Kong — 6 大景区) ========================
  { id: "hk_disneyland", cityId: "hk", cityName: "香港", name: "香港迪士尼乐园 · 奇妙梦想城堡+旋转木马", emoji: "🏰", desc: "携程一日票 ¥588 · 打卡奇妙梦想城堡、乘3D旋转木马看城堡烟花秀", ticketPrice: 588, vipExtra: 120, queuePeople: 26, queueSec: 4, actionKind: "disneyland", accent: "#ec4899" },
  { id: "hk_victoria_peak", cityId: "hk", cityName: "香港", name: "太平山顶 · 复古缆车+凌霄阁联票", emoji: "🚠", desc: "携程往返联票 ¥112 · 45°斜坡复古缆车看百万夜景", ticketPrice: 112, vipExtra: 45, queuePeople: 22, queueSec: 3, actionKind: "cable_car", accent: "#8b5cf6", peakElevationM: 552 },
  { id: "hk_ngong_ping", cityId: "hk", cityName: "香港", name: "昂坪 360 水晶缆车 · 天坛大佛", emoji: "🚡", desc: "携程往返票 ¥235 · 全透明水晶车厢飞越大屿山海峡直抵 34m 天坛大佛", ticketPrice: 235, vipExtra: 60, queuePeople: 18, queueSec: 3, actionKind: "cable_car", accent: "#f59e0b", peakElevationM: 520 },
  { id: "hk_victoria_yacht", cityId: "hk", cityName: "香港", name: "维多利亚港 · 星光游轮", emoji: "🛳️", desc: "购票登船夜游中环与尖沙咀海滨", ticketPrice: 138, vipExtra: 40, queuePeople: 16, queueSec: 3, actionKind: "yacht", accent: "#3b82f6" },
  { id: "hk_ocean_park", cityId: "hk", cityName: "香港", name: "香港海洋公园 · 动感快车过山车", emoji: "🎢", desc: "临海悬崖极速过山车体验", ticketPrice: 360, vipExtra: 70, queuePeople: 19, queueSec: 4, actionKind: "coaster", accent: "#0284c7" },
  { id: "hk_repulse_bay", cityId: "hk", cityName: "香港", name: "浅水湾海滨 · 畅游与海钓", emoji: "🏊", desc: "香港经典月牙形海湾下水游泳", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "swimming", accent: "#06b6d4" },
  { id: "hk_avenue_stars", cityId: "hk", cityName: "香港", name: "尖沙咀星光大道 · 金像奖维港长廊", emoji: "🌟", desc: "免费漫步维港海滨长廊，打卡金像奖女神雕塑与巨星手印", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "city_tour_indoor", accent: "#f59e0b" },
  { id: "hk_west_kowloon", cityId: "hk", cityName: "香港", name: "西九文化区 · 香港故宫文化博物馆", emoji: "🏛️", desc: "携程门票 ¥60 · 打卡金色琉璃故宫建筑与维港日落艺术草坪", ticketPrice: 60, vipExtra: 30, queuePeople: 12, queueSec: 3, actionKind: "city_tour_indoor", accent: "#b45309" },
  { id: "hk_sky100", cityId: "hk", cityName: "香港", name: "天际 100 香港观景台 · ICC 393m", emoji: "🏙️", desc: "携程门票 ¥168 · 60 秒直达全港最高室内观景台 360° 俯瞰维港", ticketPrice: 168, vipExtra: 45, queuePeople: 14, queueSec: 3, actionKind: "city_tour_ferris", accent: "#6366f1" },

  // ======================== 澳门 (Macau — 6 大景区) ========================
  { id: "mo_bungee", cityId: "mo", cityName: "澳门", name: "澳门旅游塔 · 233m 极限笨猪跳", emoji: "🪂", desc: "全球最高商业蹦极 · 含观光层+勇敢者证书", ticketPrice: 2888, vipExtra: 120, queuePeople: 8, queueSec: 3, actionKind: "bungee_drop", accent: "#ef4444", peakElevationM: 233 },
  { id: "mo_tower", cityId: "mo", cityName: "澳门", name: "澳门旅游塔 · 高空全景观光", emoji: "🏙️", desc: "338m 玻璃观光舱俯瞰路氹金光大道", ticketPrice: 168, vipExtra: 50, queuePeople: 14, queueSec: 3, actionKind: "city_tour_ferris", accent: "#f59e0b" },
  { id: "mo_house_water", cityId: "mo", cityName: "澳门", name: "新濠天地 · 水舞间水上特技大剧场", emoji: "🎭", desc: "3D 环形水池实景剧场 · 升降海盗船与音乐喷泉水幕秀", ticketPrice: 260, vipExtra: 75, queuePeople: 20, queueSec: 4, actionKind: "city_tour_indoor", accent: "#e11d48" },
  { id: "mo_hac_sa", cityId: "mo", cityName: "澳门", name: "黑沙海滩 · 海滨游泳与快艇", emoji: "🚤", desc: "购票乘豪华快艇出海兜风", ticketPrice: 88, vipExtra: 30, queuePeople: 6, queueSec: 2, actionKind: "speedboat", accent: "#2563eb" },
  { id: "mo_venetian_gondola", cityId: "mo", cityName: "澳门", name: "澳门威尼斯人 · 大运河贡多拉游船", emoji: "🛶", desc: "携程船票 ¥138 · 乘意式贡多拉穿行路氹金色穹顶运河听船夫高歌", ticketPrice: 138, vipExtra: 40, queuePeople: 15, queueSec: 3, actionKind: "speedboat", accent: "#d97706" },
  { id: "mo_ruins_st_paul", cityId: "mo", cityName: "澳门", name: "大三巴牌坊 · 世界遗产石阶漫步", emoji: "⛪", desc: "免费打卡澳门地标 · 登 68 级大石阶领略巴洛克立面与老城风情", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "city_tour_indoor", accent: "#b45309" },
  { id: "mo_parisian_tower", cityId: "mo", cityName: "澳门", name: "澳门巴黎人铁塔 · 路氹金光夜景", emoji: "🗼", desc: "携程观景票 ¥78 · 打卡路氹 1:2 埃菲尔铁塔与金光大道灯光秀", ticketPrice: 78, vipExtra: 25, queuePeople: 12, queueSec: 3, actionKind: "city_tour_indoor", accent: "#eab308" },
  { id: "mo_fisherman_wharf", cityId: "mo", cityName: "澳门", name: "澳门渔人码头 · 古罗马斗兽场", emoji: "🏛️", desc: "免费打卡三层半圆形古罗马石柱斗兽场与海滨欧陆风情街", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "city_tour_indoor", accent: "#d97706" },

  // ======================== 珠海 (Zhuhai — 9 大景区 · 完整横琴长隆度假区) ========================
  { id: "zh_chimelong", cityId: "zh", cityName: "珠海", name: "长隆海洋王国 · 鲸鲨馆海底隧道", emoji: "🐋", desc: "携程平日票 ¥395 · 步入吉尼斯世界最大亚克力鲸鲨海底隧道", ticketPrice: 395, vipExtra: 80, queuePeople: 24, queueSec: 4, actionKind: "city_tour_indoor", accent: "#0284c7" },
  { id: "zh_chimelong_parrot", cityId: "zh", cityName: "珠海", name: "长隆海洋王国 · 鹦鹉过山车", emoji: "🎢", desc: "亚洲顶级翠绿翼式滑翔过山车 · 130km/h 360°重力翻转俯冲", ticketPrice: 120, vipExtra: 60, queuePeople: 22, queueSec: 4, actionKind: "coaster", accent: "#059669" },
  { id: "zh_chimelong_penguin", cityId: "zh", cityName: "珠海", name: "长隆海洋王国 · 极地企鹅馆", emoji: "🐧", desc: "步入 3D 极地冰雪极光栖息池，近距离打卡摇摆帝企鹅群", ticketPrice: 98, vipExtra: 35, queuePeople: 12, queueSec: 3, actionKind: "city_tour_indoor", accent: "#38bdf8" },
  { id: "zh_chimelong_beluga", cityId: "zh", cityName: "珠海", name: "长隆海洋王国 · 白鲸剧场水中芭蕾", emoji: "🐬", desc: "3D 白鲸剧场跃水演艺池，观赏白鲸优雅跃水与发光水泡环", ticketPrice: 128, vipExtra: 45, queuePeople: 16, queueSec: 3, actionKind: "city_tour_indoor", accent: "#0ea5e9" },
  { id: "zh_chimelong_spaceship", cityId: "zh", cityName: "珠海", name: "长隆飞船乐园 · 虎鲸与深海潜艇", emoji: "🚀", desc: "携程平日票 ¥355 · 全球最大全室内宇宙飞船 · 发光水母深海潜航", ticketPrice: 355, vipExtra: 75, queuePeople: 20, queueSec: 4, actionKind: "city_tour_indoor", accent: "#6366f1" },
  { id: "zh_chimelong_rapids", cityId: "zh", cityName: "珠海", name: "长隆海象山超级激流 & 富祥河游船", emoji: "🚤", desc: "横琴湾城堡码头登船游览富祥河与海象山激流水域", ticketPrice: 95, vipExtra: 30, queuePeople: 10, queueSec: 3, actionKind: "speedboat", accent: "#06b6d4" },
  { id: "zh_chimelong_fireworks", cityId: "zh", cityName: "珠海", name: "长隆海洋王国 · 海洋保卫战烟花秀", emoji: "🎆", desc: "横琴海湖面烟花+无人机+水上飞人盛典（支持空格亲手燃放礼花）", ticketPrice: 168, vipExtra: 40, queuePeople: 18, queueSec: 3, actionKind: "fireworks_show", accent: "#a855f7" },
  { id: "zh_lovers_road", cityId: "zh", cityName: "珠海", name: "情侣路香炉湾 · 海滨游泳/垂钓", emoji: "🏊", desc: "浪漫海岸线免费下水畅游", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "swimming", accent: "#06b6d4" },
  { id: "zh_dongao_boat", cityId: "zh", cityName: "珠海", name: "东澳岛/外伶仃岛 · 豪华快艇", emoji: "🚤", desc: "买船票乘快艇出海跳岛游", ticketPrice: 110, vipExtra: 35, queuePeople: 10, queueSec: 3, actionKind: "speedboat", accent: "#0ea5e9" },
  { id: "zh_riyuebei", cityId: "zh", cityName: "珠海", name: "珠海大剧院「日月贝」· 海岛歌剧漫步", emoji: "🐚", desc: "打卡中国唯一海岛双贝壳歌剧院「日月贝」与野狸岛环海栈道", ticketPrice: 88, vipExtra: 30, queuePeople: 10, queueSec: 3, actionKind: "city_tour_indoor", accent: "#0ea5e9" },
  { id: "zh_yuanming_new", cityId: "zh", cityName: "珠海", name: "珠海圆明新园 · 皇家园林游船", emoji: "🏯", desc: "免费入园 · 打卡正大光明殿与福海皇家园林画舫游湖", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "city_tour_indoor", accent: "#ca8a04" },
  { id: "zh_hzmb_bridge", cityId: "zh", cityName: "珠海", name: "港珠澳大桥 · 蓝海豚人工岛游览", emoji: "🌉", desc: "携程专线票 ¥198 · 登临世纪工程蓝海豚岛近距离仰望风帆三索塔", ticketPrice: 198, vipExtra: 45, queuePeople: 16, queueSec: 3, actionKind: "city_tour_indoor", accent: "#0284c7" },

  // ======================== 佛山 (Foshan — 3 大景区) ========================
  { id: "fs_lingnan", cityId: "fs", cityName: "佛山", name: "岭南天地/祖庙 · 非遗醒狮剧场", emoji: "🦁", desc: "步入室内演武剧场观赏醒狮与黄飞鸿武术", ticketPrice: 68, vipExtra: 25, queuePeople: 8, queueSec: 2, actionKind: "city_tour_indoor", accent: "#dc2626" },
  { id: "fs_xiqiao_mt", cityId: "fs", cityName: "佛山", name: "西樵山 · 爬山登顶看晨曦", emoji: "🏔️", desc: "珠江文明灯塔 · 登顶346m看岭南云海日出", ticketPrice: 55, vipExtra: 20, queuePeople: 7, queueSec: 2, actionKind: "hiking_sunrise", accent: "#15803d", peakElevationM: 346 },
  { id: "fs_shunde_eye", cityId: "fs", cityName: "佛山", name: "顺德欢乐海岸 · 顺德眼摩天轮", emoji: "🎡", desc: "99m 摩天轮俯瞰顺德美食之都", ticketPrice: 90, vipExtra: 30, queuePeople: 11, queueSec: 3, actionKind: "ferris", accent: "#f43f5e" },
  { id: "fs_qiandeng_lake", cityId: "fs", cityName: "佛山", name: "千灯湖 · 魁星阁七层灯塔夜游船", emoji: "🏮", desc: "乘画舫游船畅游千灯湖灯光秀，仰望七层金光魁星阁", ticketPrice: 68, vipExtra: 25, queuePeople: 9, queueSec: 2, actionKind: "speedboat", accent: "#f59e0b" },
  { id: "fs_qinghui_garden", cityId: "fs", cityName: "佛山", name: "顺德清晖园 · 广东四大名园之首", emoji: "🌿", desc: "携程门票 ¥15 · 漫步明代状元府邸亭台水榭与满洲窗彩玻璃", ticketPrice: 15, vipExtra: 10, queuePeople: 8, queueSec: 2, actionKind: "city_tour_indoor", accent: "#15803d" },

  // ======================== 东莞 (Dongguan — 3 大景区) ========================
  { id: "dg_songshan_boat", cityId: "dg", cityName: "东莞", name: "松山湖 · 滨湖游船观光", emoji: "⛵", desc: "乘船游览松山湖欧洲小镇沿岸", ticketPrice: 58, vipExtra: 20, queuePeople: 7, queueSec: 2, actionKind: "speedboat", accent: "#10b981" },
  { id: "dg_yinping_mt", cityId: "dg", cityName: "东莞", name: "银瓶山 · 东莞第一峰爬山看日出", emoji: "🌅", desc: "登顶898m东莞最高峰观云海日出", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "hiking_sunrise", accent: "#ea580c", peakElevationM: 898 },
  { id: "dg_songshan_fish", cityId: "dg", cityName: "东莞", name: "松山湖生态栈道 · 垂钓休闲", emoji: "🎣", desc: "免费湖畔钓鱼体验", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "fishing", accent: "#14b8a6" },
  { id: "dg_humen_fort", cityId: "dg", cityName: "东莞", name: "虎门海战博物馆 & 威远炮台", emoji: "⚓", desc: "免费预约 · 瞻仰珠江口虎门百年海防古炮台与虎门大桥全景", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "city_tour_indoor", accent: "#0284c7" },
  { id: "dg_keyuan_garden", cityId: "dg", cityName: "东莞", name: "东莞可园 · 邀山阁（广东四大名园）", emoji: "🏯", desc: "美团门票 ¥8 · 漫步岭南画派发源地四层邀山阁与水榭曲廊", ticketPrice: 8, vipExtra: 10, queuePeople: 6, queueSec: 2, actionKind: "city_tour_indoor", accent: "#15803d" },
  { id: "dg_guanyin_mt", cityId: "dg", cityName: "东莞", name: "观音山国家森林公园 · 登高祈福", emoji: "🏔️", desc: "携程门票 ¥45 · 登森林氧吧瞻仰 33m 花岗岩莲花圣像看云海", ticketPrice: 45, vipExtra: 20, queuePeople: 8, queueSec: 2, actionKind: "hiking_sunrise", accent: "#d97706", peakElevationM: 488 },

  // ======================== 中山 (Zhongshan — 3 大景区) ========================
  { id: "zs_sunwen", cityId: "zs", cityName: "中山", name: "孙文西路 · 岭南文化大戏院", emoji: "🏛️", desc: "体验百年骑楼室内粤剧演艺", ticketPrice: 45, vipExtra: 15, queuePeople: 5, queueSec: 2, actionKind: "city_tour_indoor", accent: "#8b5cf6" },
  { id: "zs_wugui_mt", cityId: "zs", cityName: "中山", name: "五桂山 · 登高徒步看日出", emoji: "🏔️", desc: "中山绿肺 · 登顶531m主峰看湾区晨曦", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "hiking_sunrise", accent: "#16a34a", peakElevationM: 531 },
  { id: "zs_qijiang_ferris", cityId: "zs", cityName: "中山", name: "兴中广场 · 幻彩摩天轮", emoji: "🎡", desc: "俯瞰岐江河两岸灯火", ticketPrice: 68, vipExtra: 20, queuePeople: 8, queueSec: 2, actionKind: "ferris", accent: "#ec4899" },
  { id: "zs_sun_yatsen_home", cityId: "zs", cityName: "中山", name: "孙中山故居纪念馆 · 翠亨村 5A 景区", emoji: "🏛️", desc: "免费预约 · 打卡翠亨村中西合璧故居红楼与岭南古村风貌", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "city_tour_indoor", accent: "#dc2626" },
  { id: "zs_zhanyuan_garden", cityId: "zs", cityName: "中山", name: "中山詹园 · 岭南最大私家古典园林", emoji: "🌿", desc: "美团门票 ¥55 · 漫步飞檐四合院与湖心亭体验岭南孝道名园", ticketPrice: 55, vipExtra: 15, queuePeople: 7, queueSec: 2, actionKind: "city_tour_indoor", accent: "#16a34a" },
  { id: "zs_shenzhong_link", cityId: "zs", cityName: "中山", name: "深中通道 · 伶仃洋大桥与西人工岛", emoji: "🌉", desc: "打卡连通前海与中山马鞍岛的世界级跨海悬索桥与鲲鹏人工岛", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "city_tour_indoor", accent: "#06b6d4" },

  // ======================== 惠州 (Huizhou — 4 大景区) ========================
  { id: "hz_luofu_cable", cityId: "hz", cityName: "惠州", name: "罗浮山 · 门票+往返高山索道套票", emoji: "🚠", desc: "携程套票 ¥135 · 乘高山缆车直达鹰嘴岩俯瞰群山", ticketPrice: 135, vipExtra: 30, queuePeople: 12, queueSec: 3, actionKind: "cable_car", accent: "#ea580c", peakElevationM: 676 },
  { id: "hz_westlake", cityId: "hz", cityName: "惠州", name: "惠州西湖 · 画舫泛舟游湖", emoji: "🛶", desc: "登船畅游五湖六桥十八景", ticketPrice: 58, vipExtra: 20, queuePeople: 6, queueSec: 2, actionKind: "speedboat", accent: "#14b8a6" },
  { id: "hz_luofu_mt", cityId: "hz", cityName: "惠州", name: "罗浮山 · 飞云顶徒步爬山看日出", emoji: "🌅", desc: "大门票 ¥54 · 登顶1296m飞云顶看金色日出云海", ticketPrice: 54, vipExtra: 20, queuePeople: 9, queueSec: 2, actionKind: "hiking_sunrise", accent: "#f97316", peakElevationM: 1296 },
  { id: "hz_xunliao_swim", cityId: "hz", cityName: "惠州", name: "巽寮湾 · 白沙滩海滨畅游与晒太阳", emoji: "🏖️", desc: "粤东最美白沙滩下水游泳 + 沙滩椅晒太阳", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "swimming", accent: "#06b6d4" },
  { id: "hz_shuangyue_bay", cityId: "hz", cityName: "惠州", name: "双月湾 · 大星山观景台（双湾奇观）", emoji: "🌅", desc: "登顶大星山观景台俯瞰世界罕见左平右浪双月海湾奇观", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "hiking_sunrise", accent: "#0284c7", peakElevationM: 215 },
  { id: "hz_tanyue_howard", cityId: "hz", cityName: "惠州", name: "双月湾檀悦豪生 · 水滴无边际泳池温泉", emoji: "🏊", desc: "打卡惠州地标水滴海景塔楼，畅游 3D 恒温无边际泳池与池畔日光浴", ticketPrice: 168, vipExtra: 45, queuePeople: 8, queueSec: 2, actionKind: "swimming", accent: "#0ea5e9" },

  // ======================== 江门 (Jiangmen — 3 大景区) ========================
  { id: "jm_kaiping", cityId: "jm", cityName: "江门", name: "开平碉楼 · 侨乡风情演艺厅", emoji: "🏰", desc: "打卡世界文化遗产室内侨乡剧场", ticketPrice: 78, vipExtra: 25, queuePeople: 9, queueSec: 2, actionKind: "city_tour_indoor", accent: "#ca8a04" },
  { id: "jm_guifeng_mt", cityId: "jm", cityName: "江门", name: "圭峰山 · 绿护桃源爬山看日出", emoji: "🏔️", desc: "登顶545m俯瞰新会侨乡晨雾", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "hiking_sunrise", accent: "#15803d", peakElevationM: 545 },
  { id: "jm_chuandao_boat", cityId: "jm", cityName: "江门", name: "上下川岛 · 快艇出海与海钓", emoji: "🚤", desc: "买船票乘快艇畅游南海明珠", ticketPrice: 92, vipExtra: 30, queuePeople: 8, queueSec: 2, actionKind: "speedboat", accent: "#0284c7" },
  { id: "jm_chikan_town", cityId: "jm", cityName: "江门", name: "赤坎华侨古镇 · 百年骑楼与铛铛车", emoji: "🚃", desc: "携程门票 ¥120 · 漫步百年华侨骑楼长廊、钟楼与潭江游船", ticketPrice: 120, vipExtra: 35, queuePeople: 12, queueSec: 3, actionKind: "city_tour_indoor", accent: "#d97706" },
  { id: "jm_gudou_hotspring", cityId: "jm", cityName: "江门", name: "古兜温泉小镇 · 咸淡双温泉汤池", emoji: "♨️", desc: "美团温泉票 ¥138 · 畅泡唐宫咸淡双温泉与 3D 恒温无边际泳池", ticketPrice: 138, vipExtra: 35, queuePeople: 9, queueSec: 2, actionKind: "swimming", accent: "#0ea5e9" },

  // ======================== 肇庆 (Zhaoqing — 3 大景区) ========================
  { id: "zq_sevenstar", cityId: "zq", cityName: "肇庆", name: "七星岩 · 大门票+星湖溶洞游船联票", emoji: "⛰️", desc: "携程联票 ¥115（门票¥70+游船¥45）穿梭喀斯特山水", ticketPrice: 115, vipExtra: 25, queuePeople: 10, queueSec: 3, actionKind: "speedboat", accent: "#059669" },
  { id: "zq_dinghu_mt", cityId: "zq", cityName: "肇庆", name: "鼎湖山 · 登高吸氧看日出", emoji: "🌅", desc: "北回归线绿宝石 · 登顶1000m鸡笼山看日出", ticketPrice: 70, vipExtra: 20, queuePeople: 8, queueSec: 2, actionKind: "hiking_sunrise", accent: "#16a34a", peakElevationM: 1000 },
  { id: "zq_starlake_fish", cityId: "zq", cityName: "肇庆", name: "星湖湿地 · 滨水栈道垂钓", emoji: "🎣", desc: "免费垂钓打卡七星岩倒影", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "fishing", accent: "#0d9488" },
  { id: "zq_song_wall", cityId: "zq", cityName: "肇庆", name: "肇庆宋城墙 & 披云楼 · 千年府城", emoji: "🏯", desc: "免费登千年宋代青砖古城垣与三层朱红披云楼俯瞰端州", ticketPrice: 0, vipExtra: 0, queuePeople: 0, queueSec: 0, actionKind: "city_tour_indoor", accent: "#dc2626" },
  { id: "zq_ziyungu", cityId: "zq", cityName: "肇庆", name: "肇庆紫云谷 · 端砚古坑溪谷溯溪", emoji: "💦", desc: "携程门票 ¥60 · 探访中国端砚发源地老坑溪谷与山泉飞瀑", ticketPrice: 60, vipExtra: 20, queuePeople: 7, queueSec: 2, actionKind: "city_tour_indoor", accent: "#0891b2" },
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
