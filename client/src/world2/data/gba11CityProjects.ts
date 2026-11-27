import type { WorldRegionId } from "../cityData";
import type { ConstructionKind } from "../render/constructionZones";

export interface CityConstructionBlueprint {
  kind: ConstructionKind;
  name: string;
  subtitle: string;
  offsetX: number;
  offsetZ: number;
  halfW: number;
  halfL: number;
  initialProgress: number;
}

export const GBA_11_CITIES: ReadonlyArray<{ id: WorldRegionId; name: string; tag: string }> = [
  { id: "sz", name: "深圳", tag: "科创之都" },
  { id: "gz", name: "广州", tag: "千年商都" },
  { id: "hk", name: "香港", tag: "东方之珠" },
  { id: "mo", name: "澳门", tag: "世界文旅" },
  { id: "zh", name: "珠海", tag: "浪漫海滨" },
  { id: "fs", name: "佛山", tag: "智造岭南" },
  { id: "dg", name: "东莞", tag: "湾区工厂" },
  { id: "zs", name: "中山", tag: "深中枢纽" },
  { id: "hz", name: "惠州", tag: "山海新城" },
  { id: "jm", name: "江门", tag: "中国侨都" },
  { id: "zq", name: "肇庆", tag: "生态绿城" },
];

export const GBA_11_CITY_PROJECTS: Record<WorldRegionId, ReadonlyArray<CityConstructionBlueprint>> = {
  sz: [
    { kind: "metro_road", name: "深圳地铁13号线南山出入口 & 市政修路", subtitle: "蓝白围挡 · 挖掘机土方作业 · 车辆绕行", offsetX: 38, offsetZ: 24, halfW: 5.5, halfL: 8.0, initialProgress: 42 },
    { kind: "shop_reno", name: "南山科技园临街精品咖啡旺铺装修", subtitle: "脚手架安全网 · 竣工后焕新开业", offsetX: -46, offsetZ: 32, halfW: 4.8, halfL: 4.2, initialProgress: 55 },
    { kind: "building_build", name: "前海深港科创总部大厦（盖楼）", subtitle: "塔吊旋转作业 · 主体幕墙攀升", offsetX: 68, offsetZ: -54, halfW: 9.5, halfL: 9.5, initialProgress: 35 },
    { kind: "demolition", name: "白石洲城中村城市更新拆迁地块", subtitle: "推土机+挖掘机协同破拆 · 扬尘清运", offsetX: -72, offsetZ: -48, halfW: 8.5, halfL: 8.0, initialProgress: 28 },
  ],
  gz: [
    { kind: "metro_road", name: "广州地铁18号线珠江新城段市政围挡", subtitle: "地铁盾构井 · 沥青重铺 · 车辆导改", offsetX: 40, offsetZ: 22, halfW: 5.5, halfL: 8.0, initialProgress: 48 },
    { kind: "shop_reno", name: "天河岭南骑楼广式茶楼旺铺翻新", subtitle: "满洲窗门头升级 · 竣工焕新开业", offsetX: -44, offsetZ: 30, halfW: 4.8, halfL: 4.2, initialProgress: 60 },
    { kind: "building_build", name: "广州国际金融城摩天总部封顶工程", subtitle: "双塔吊吊装 · 玻璃幕墙攀升", offsetX: 66, offsetZ: -52, halfW: 9.5, halfL: 9.5, initialProgress: 40 },
    { kind: "demolition", name: "冼村城中村旧改连片拆迁地块", subtitle: "重型破拆清运 · 腾出核心商业用地", offsetX: -70, offsetZ: -46, halfW: 8.5, halfL: 8.0, initialProgress: 32 },
  ],
  hk: [
    { kind: "metro_road", name: "西九龙柯士甸道港铁接驳市政修路", subtitle: "黄黑水马围挡 · 夜间管道升级", offsetX: 36, offsetZ: 26, halfW: 5.2, halfL: 7.8, initialProgress: 45 },
    { kind: "shop_reno", name: "旺角经典霓虹茶餐厅门头翻新", subtitle: "竹棚脚手架 · 复古灯箱焕新", offsetX: -42, offsetZ: 28, halfW: 4.6, halfL: 4.0, initialProgress: 58 },
    { kind: "building_build", name: "北部都会区创科中心高楼建设", subtitle: "高空塔吊 · 绿色装配式幕墙", offsetX: 64, offsetZ: -50, halfW: 9.2, halfL: 9.2, initialProgress: 30 },
    { kind: "demolition", name: "油麻地旧唐楼市建局重建清拆", subtitle: "机械破拆 · 抑尘喷雾清运", offsetX: -68, offsetZ: -44, halfW: 8.2, halfL: 7.8, initialProgress: 25 },
  ],
  mo: [
    { kind: "metro_road", name: "澳门轻轨东线市政道路围挡工程", subtitle: "轨道基础施工 · 环岛交通导改", offsetX: 35, offsetZ: 24, halfW: 5.2, halfL: 7.5, initialProgress: 50 },
    { kind: "shop_reno", name: "官也街葡式手信与蛋挞老铺翻新", subtitle: "南欧立面修复 · 竣工焕新开业", offsetX: -40, offsetZ: 28, halfW: 4.6, halfL: 4.0, initialProgress: 65 },
    { kind: "building_build", name: "路氹城文旅演艺新馆主体建设", subtitle: "钢结构穹顶 · 塔吊高空作业", offsetX: 62, offsetZ: -48, halfW: 9.0, halfL: 9.0, initialProgress: 38 },
    { kind: "demolition", name: "祐汉旧区都市更新拆迁试点", subtitle: "旧楼清拆 · 社区公园预留地块", offsetX: -66, offsetZ: -42, halfW: 8.0, halfL: 7.6, initialProgress: 30 },
  ],
  zh: [
    { kind: "metro_road", name: "十字门隧道横琴连接线市政修路", subtitle: "海滨大道拓宽 · 挖掘机土方作业", offsetX: 38, offsetZ: 24, halfW: 5.5, halfL: 8.0, initialProgress: 44 },
    { kind: "shop_reno", name: "情侣路海景露台咖啡馆装修升级", subtitle: "全景落地窗改造 · 竣工开业", offsetX: -44, offsetZ: 30, halfW: 4.8, halfL: 4.2, initialProgress: 52 },
    { kind: "building_build", name: "横琴粤澳深合区跨境金融塔（盖楼）", subtitle: "超高层核心筒 · 塔吊回转作业", offsetX: 66, offsetZ: -52, halfW: 9.4, halfL: 9.4, initialProgress: 36 },
    { kind: "demolition", name: "香洲老旧厂房城市更新拆迁区", subtitle: "推土机平场 · 产业升级净地", offsetX: -70, offsetZ: -46, halfW: 8.4, halfL: 8.0, initialProgress: 26 },
  ],
  fs: [
    { kind: "metro_road", name: "广佛线千灯湖站出入口扩建修路", subtitle: "跨城轨交接驳 · 蓝白市政围挡", offsetX: 38, offsetZ: 24, halfW: 5.5, halfL: 8.0, initialProgress: 46 },
    { kind: "shop_reno", name: "岭南天地非遗功夫茶室门头装修", subtitle: "青砖镬耳墙修缮 · 旺铺焕新", offsetX: -44, offsetZ: 30, halfW: 4.8, halfL: 4.2, initialProgress: 62 },
    { kind: "building_build", name: "佛山三龙湾智能制造研发大厦", subtitle: "主体结构攀升 · 工业4.0基地", offsetX: 68, offsetZ: -54, halfW: 9.5, halfL: 9.5, initialProgress: 34 },
    { kind: "demolition", name: "禅城村级工业园连片旧改拆迁", subtitle: "重型挖掘机破拆 · 腾笼换鸟", offsetX: -72, offsetZ: -48, halfW: 8.5, halfL: 8.0, initialProgress: 30 },
  ],
  dg: [
    { kind: "metro_road", name: "东莞轨道1号线松山湖段市政修路", subtitle: "深莞轨交联通 · 机械化路面施工", offsetX: 38, offsetZ: 24, halfW: 5.5, halfL: 8.0, initialProgress: 41 },
    { kind: "shop_reno", name: "东城潮玩手办概念旗舰店装修", subtitle: "潮流橱窗升级 · 竣工焕新开业", offsetX: -44, offsetZ: 30, halfW: 4.8, halfL: 4.2, initialProgress: 56 },
    { kind: "building_build", name: "滨海湾新区智能终端总部大楼", subtitle: "塔吊林立 · 幕墙安装封顶", offsetX: 66, offsetZ: -52, halfW: 9.5, halfL: 9.5, initialProgress: 38 },
    { kind: "demolition", name: "南城旧工业村城市更新拆迁区", subtitle: "推土机清表 · 渣土外运", offsetX: -70, offsetZ: -46, halfW: 8.5, halfL: 8.0, initialProgress: 29 },
  ],
  zs: [
    { kind: "metro_road", name: "深中通道翠亨连接线市政升级修路", subtitle: "跨江动脉接驳 · 沥青摊铺围挡", offsetX: 38, offsetZ: 24, halfW: 5.5, halfL: 8.0, initialProgress: 54 },
    { kind: "shop_reno", name: "孙文西路步行街百年商铺翻新", subtitle: "南洋骑楼修缮 · 焕新开业", offsetX: -44, offsetZ: 30, halfW: 4.8, halfL: 4.2, initialProgress: 58 },
    { kind: "building_build", name: "翠亨新区深中合作科创塔（盖楼）", subtitle: "海景写字楼 · 主体爬升施工", offsetX: 68, offsetZ: -54, halfW: 9.5, halfL: 9.5, initialProgress: 33 },
    { kind: "demolition", name: "石岐旧改连片低效厂房拆迁区", subtitle: "机械破拆 · 滨水公园预留", offsetX: -72, offsetZ: -48, halfW: 8.5, halfL: 8.0, initialProgress: 27 },
  ],
  hz: [
    { kind: "metro_road", name: "莞惠城际惠城站前大道市政修路", subtitle: "站城融合改造 · 蓝白围挡施工", offsetX: 38, offsetZ: 24, halfW: 5.5, halfL: 8.0, initialProgress: 45 },
    { kind: "shop_reno", name: "金山湖滨水轻食咖啡旺铺装修", subtitle: "湖景玻璃幕墙 · 竣工开业", offsetX: -44, offsetZ: 30, halfW: 4.8, halfL: 4.2, initialProgress: 50 },
    { kind: "building_build", name: "惠州仲恺新能源智造总部大楼", subtitle: "塔吊回转 · 主体结构封顶", offsetX: 66, offsetZ: -52, halfW: 9.4, halfL: 9.4, initialProgress: 36 },
    { kind: "demolition", name: "桥东老街片区棚改拆迁地块", subtitle: "推土机清运 · 城市品质升级", offsetX: -70, offsetZ: -46, halfW: 8.4, halfL: 8.0, initialProgress: 25 },
  ],
  jm: [
    { kind: "metro_road", name: "广珠城际江门站交通枢纽市政修路", subtitle: "珠西枢纽接驳 · 路面拓宽围挡", offsetX: 38, offsetZ: 24, halfW: 5.5, halfL: 8.0, initialProgress: 47 },
    { kind: "shop_reno", name: "启明里侨乡陈皮咖啡馆旺铺装修", subtitle: "百年侨屋活化 · 竣工开业", offsetX: -44, offsetZ: 30, halfW: 4.8, halfL: 4.2, initialProgress: 64 },
    { kind: "building_build", name: "江门滨江新区国际会展中心建设", subtitle: "大跨度钢构 · 塔吊作业区", offsetX: 66, offsetZ: -52, halfW: 9.4, halfL: 9.4, initialProgress: 35 },
    { kind: "demolition", name: "蓬江旧船厂片区文旅更新拆迁", subtitle: "机械拆除 · 滨江文创园腾地", offsetX: -70, offsetZ: -46, halfW: 8.4, halfL: 8.0, initialProgress: 31 },
  ],
  zq: [
    { kind: "metro_road", name: "广佛肇城际端州大道绿道市政修路", subtitle: "山水大道焕新 · 蓝白施工围挡", offsetX: 38, offsetZ: 24, halfW: 5.5, halfL: 8.0, initialProgress: 49 },
    { kind: "shop_reno", name: "七星岩牌坊文旅手作旺铺装修", subtitle: "岭南端砚文创 · 竣工开业", offsetX: -44, offsetZ: 30, halfW: 4.8, halfL: 4.2, initialProgress: 57 },
    { kind: "building_build", name: "肇庆新区粤港澳科创港大厦", subtitle: "生态商务塔楼 · 主体攀升", offsetX: 66, offsetZ: -52, halfW: 9.4, halfL: 9.4, initialProgress: 34 },
    { kind: "demolition", name: "端州老旧仓储片区城市更新拆迁", subtitle: "推土机破拆 · 生态公园腾地", offsetX: -70, offsetZ: -46, halfW: 8.4, halfL: 8.0, initialProgress: 28 },
  ],
};

const PROGRESS_STORAGE_KEY = "world2_gba11_construction_v1";

export interface SavedSiteRecord {
  progress: number;
  invested: boolean;
  payoutClaimed: boolean;
}

export function loadGba11ConstructionStore(): Record<string, SavedSiteRecord> {
  try {
    const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, SavedSiteRecord>) : {};
  } catch {
    return {};
  }
}

export function saveGba11ConstructionSite(siteId: string, rec: SavedSiteRecord): void {
  try {
    const store = loadGba11ConstructionStore();
    store[siteId] = rec;
    localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage errors
  }
}

export function getGba11CompletionSummary(): {
  totalCompleted: number;
  totalProjects: number;
  byCity: Record<WorldRegionId, { done: number; total: number }>;
  contractorRank: string;
} {
  const store = loadGba11ConstructionStore();
  let totalCompleted = 0;
  const byCity = {} as Record<WorldRegionId, { done: number; total: number }>;
  for (const c of GBA_11_CITIES) {
    const list = GBA_11_CITY_PROJECTS[c.id];
    let done = 0;
    for (const bp of list) {
      const id = `${c.id}-${bp.kind}`;
      if ((store[id]?.progress ?? bp.initialProgress) >= 100) done++;
    }
    byCity[c.id] = { done, total: list.length };
    totalCompleted += done;
  }
  const contractorRank =
    totalCompleted >= 20
      ? "🏆 大湾区11城基建大亨"
      : totalCompleted >= 10
        ? "🥇 湾区城市更新总工程师"
        : totalCompleted >= 4
          ? "🥈 跨城金牌包工头"
          : totalCompleted >= 1
            ? "🥉 湾区认证施工监理"
            : "👷 见习基建巡检员";
  return { totalCompleted, totalProjects: GBA_11_CITIES.length * 4, byCity, contractorRank };
}
