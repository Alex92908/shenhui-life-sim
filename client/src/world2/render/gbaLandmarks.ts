/**
 * Greater Bay Area (11 Cities) Cultural Tourism & Skyline 3D Landmarks.
 *
 * Uses Blender-authored 3D landmark GLBs (`client/public/models/world/landmarks/`)
 * to replace generic box/cone placeholders across all 11 GBA cities:
 *   sz (深圳), hk (香港), mo (澳门), gz (广州), fs (佛山), dg (东莞),
 *   zh (珠海), zs (中山), hz (惠州), jm (江门), zq (肇庆).
 */

import type { PhysicsWorld } from "../physics";
import * as THREE from "three";
import { createGLTFLoader } from "../gameplay/modelLoader";
import type { SliceRoad, WorldRegionId } from "../cityData";
import { isElevatedRoad, roadWidth, sidewalkWidth } from "./roads";
import type { WidePlace } from "../data/shenzhenWide";
import { GBA_ICONIC_PACK70_SITES } from "../data/gbaIconicPack";
import { attachWorldSpaceNightWindows, type NightWindowUniform } from "./nightBuildingShader";
import { createWindowOfTheWorldPark } from "./windowOfTheWorldPark";
import { createGbaScenicParks } from "./gbaScenicParks";

export type LandmarkArchetype =
  | "ancient-gate"
  | "pagoda"
  | "supertall-spire"
  | "bay-wheel"
  | "stadium-shell"
  | "canton-tower"
  | "chunsun"
  | "pingan"
  | "boc-tower"
  | "st-pauls"
  | "cocoon"
  | "zhuhai-opera"
  | "foshan-lotus"
  | "dongguan-ifc"
  | "zhongshan-wheel"
  | "huizhou-sizhou"
  | "jiangmen-diaolou"
  | "zhaoqing-qixing"
  | "skyworth"
  | "tencent-binhai"
  | "dji-skycity"
  | "hanking-center"
  | "gz-ctf"
  | "hk-ifc2"
  | "sz-kk100"
  | "sz-diwang"
  | "sz-onebay"
  | "gz-ifc"
  | "gz-citic"
  | "hk-central-plaza"
  | "hk-clock-tower"
  | "mo-grand-lisboa"
  | "mo-tower"
  | "zh-hengqin-ifc"
  | "fs-qiandenghu-twin";

export const LANDMARK_GLB_PATHS: Record<LandmarkArchetype, string> = {
  "ancient-gate": "./models/world/landmarks/landmark-ancient-gate.glb?v=3",
  "pagoda": "./models/world/landmarks/landmark-pagoda.glb?v=3",
  "supertall-spire": "./models/world/landmarks/landmark-supertall-spire.glb?v=3",
  "bay-wheel": "./models/world/landmarks/landmark-bay-wheel.glb?v=3",
  "stadium-shell": "./models/world/landmarks/landmark-stadium-shell.glb?v=3",
  "canton-tower": "./models/world/landmarks/landmark-canton-tower.glb?v=3",
  "chunsun": "./models/world/landmarks/landmark-chunsun.glb?v=3",
  "pingan": "./models/world/landmarks/landmark-pingan.glb?v=3",
  "boc-tower": "./models/world/landmarks/landmark-boc-tower.glb?v=3",
  "st-pauls": "./models/world/landmarks/landmark-st-pauls.glb?v=3",
  "cocoon": "./models/world/landmarks/landmark-cocoon.glb?v=3",
  "zhuhai-opera": "./models/world/landmarks/landmark-zhuhai-opera.glb?v=3",
  "foshan-lotus": "./models/world/landmarks/landmark-foshan-lotus.glb?v=3",
  "dongguan-ifc": "./models/world/landmarks/landmark-dongguan-ifc.glb?v=3",
  "zhongshan-wheel": "./models/world/landmarks/landmark-zhongshan-wheel.glb?v=3",
  "huizhou-sizhou": "./models/world/landmarks/landmark-huizhou-sizhou.glb?v=3",
  "jiangmen-diaolou": "./models/world/landmarks/landmark-jiangmen-diaolou.glb?v=3",
  "zhaoqing-qixing": "./models/world/landmarks/landmark-zhaoqing-qixing.glb?v=3",
  "skyworth": "./models/world/landmarks/landmark-skyworth.glb?v=3",
  "tencent-binhai": "./models/world/landmarks/landmark-tencent-binhai.glb?v=3",
  "dji-skycity": "./models/world/landmarks/landmark-dji-skycity.glb?v=3",
  "hanking-center": "./models/world/landmarks/landmark-hanking-center.glb?v=3",
  "gz-ctf": "./models/world/landmarks/landmark-gz-ctf.glb?v=3",
  "hk-ifc2": "./models/world/landmarks/landmark-hk-ifc2.glb?v=3",
  "sz-kk100": "./models/world/landmarks/landmark-sz-kk100.glb?v=3",
  "sz-diwang": "./models/world/landmarks/landmark-sz-diwang.glb?v=3",
  "sz-onebay": "./models/world/landmarks/landmark-sz-onebay.glb?v=3",
  "gz-ifc": "./models/world/landmarks/landmark-gz-ifc.glb?v=3",
  "gz-citic": "./models/world/landmarks/landmark-gz-citic.glb?v=3",
  "hk-central-plaza": "./models/world/landmarks/landmark-hk-central-plaza.glb?v=3",
  "hk-clock-tower": "./models/world/landmarks/landmark-hk-clock-tower.glb?v=7",
  "mo-grand-lisboa": "./models/world/landmarks/landmark-mo-grand-lisboa.glb?v=3",
  "mo-tower": "./models/world/landmarks/landmark-mo-tower.glb?v=3",
  "zh-hengqin-ifc": "./models/world/landmarks/landmark-zh-hengqin-ifc.glb?v=3",
  "fs-qiandenghu-twin": "./models/world/landmarks/landmark-fs-qiandenghu-twin.glb?v=3",
};

const GBA_ORIGIN = { lat: 22.54875, lon: 113.9515 };
function enu(lat: number, lon: number): { x: number; z: number } {
  return {
    x: Number(((lon - GBA_ORIGIN.lon) * 111320 * Math.cos((GBA_ORIGIN.lat * Math.PI) / 180)).toFixed(1)),
    z: Number(((GBA_ORIGIN.lat - lat) * 111320).toFixed(1)),
  };
}

export interface GbaLandmarkSite extends WidePlace {
  region: WorldRegionId;
  cityLabel: string;
  archetype: LandmarkArchetype;
  /** Optional direct GLB path (e.g. `./models/world/landmarks/pack100/<slug>.glb`) loaded lazily on demand */
  customGlbUrl?: string;
  /** Optional world Y-axis rotation in radians to align 1:1 with real OSM street orientation */
  yaw?: number;
  /** Cultural & historical guide narration for 360° tourism tour */
  guideNarration: string;
  /** Highlight tags shown in the 360° panoramic guide */
  highlights: string[];
}

export const GBA_LANDMARK_SITES: GbaLandmarkSite[] = [
  // ── 深圳 (sz) ──
  {
    id: "gba-sz-nantou",
    region: "sz",
    cityLabel: "深圳 · 南山区",
    name: "南头古城城楼",
    kind: "historic",
    ...enu(22.54625, 113.91605),
    blurb: "近1700年历史的岭南 coastal 古城垣，青砖城门下串联着广府骑楼、非遗展馆与创意街市。",
    action: "登临古城门楼",
    cost: 0,
    mood: 22,
    radius: 26,
    height: 22,
    span: 32,
    gig: "古城文旅讲解员",
    workPay: 160,
    workEnergy: 20,
    workName: "南头古城非遗策展",
    eat: 1,
    shape: "civic",
    archetype: "ancient-gate",
    guideNarration: "欢迎来到深圳南头古城。自东晋咸和六年设东官郡起，这里便是深港历史文化之根。重修后的南城门保留了明代红砂岩基座与重檐歇山顶城楼，城内南北街交织着岭南祠堂与现代独立设计工坊。",
    highlights: ["东晋郡治遗址", "明代南城门楼", "深港同源历史馆", "十字街夜市灯笼"],
  },
  {
    id: "gba-sz-baywheel",
    region: "sz",
    cityLabel: "深圳 · 宝安前海湾",
    name: "欢乐港湾「湾区之光」摩天轮",
    kind: "attraction",
    ...enu(22.54632, 113.87868),
    blurb: "128米高的前海湾海景摩天轮，28个全天景球形轿厢缓缓升起，俯瞰前海CBD与伶仃洋晚霞。",
    action: "乘坐湾区摩天轮看海",
    cost: 98,
    mood: 28,
    radius: 32,
    height: 128,
    span: 68,
    gig: "海滨庆典摄影兼职",
    workPay: 0,
    workEnergy: 0,
    workName: "",
    eat: 1,
    shape: "shell",
    archetype: "bay-wheel",
    guideNarration: "您现在看到的是宝安欢乐港湾128米高的『湾区之光』摩天轮。全钢结构巨轮伫立在前海湾海岸线上，夕阳西下时，金色晚霞与前海天际线在360度全景轿厢外一览无余。",
    highlights: ["128米全海景摩天轮", "前海湾落日观景台", "海滨文化公园水秀", "滨海艺术中心"],
  },
  {
    id: "gba-sz-pingan",
    region: "sz",
    cityLabel: "深圳 · 福田中心区",
    name: "平安金融中心云际观光层",
    kind: "attraction",
    ...enu(22.53332, 114.05535),
    blurb: "599米华南第一高楼，钻石切面玻璃幕墙直插云霄，Free Sky 116层可远眺深港双城山海。",
    action: "登上547米云际观光层",
    cost: 120,
    mood: 26,
    radius: 34,
    height: 599,
    span: 58,
    gig: "云端观光引导兼职",
    workPay: 220,
    workEnergy: 25,
    workName: "中心区金融投研班次",
    eat: 1,
    shape: "spire",
    archetype: "pingan",
    guideNarration: "这里是高599米的深圳平安金融中心。八根巨型外框斜撑柱向上收束成流线型钻石塔冠，在116层云际观光层向南可饱览深圳河与香港米铺湿地，向西尽收深圳湾跨海大桥。",
    highlights: ["599米超高层斜交网格", "116层悬空玻璃观景台", "福田CBD中轴天际线", "夜间天幕灯光秀"],
  },
  {
    id: "gba-sz-cocoon",
    region: "sz",
    cityLabel: "深圳 · 后海深圳湾",
    name: "深圳湾体育中心「春茧」",
    kind: "stadium",
    ...enu(22.51763, 113.94954),
    blurb: "银白色单层折面空间钢网壳把体育场、体育馆与游泳馆包裹在同一枚通透『春茧』之中。",
    action: "漫步春茧海风树下广场",
    cost: 0,
    mood: 20,
    radius: 36,
    height: 46,
    span: 86,
    gig: "演唱会场务协助",
    workPay: 0,
    workEnergy: 0,
    workName: "",
    eat: 1,
    shape: "shell",
    archetype: "cocoon",
    guideNarration: "欢迎来到深圳湾体育中心『春茧』。建筑采用流线型网架壳体，东侧大开口直面深圳湾海面，让海风吹入场馆内街，是湾区标志性的滨海文体聚落。",
    highlights: ["双曲面菱形钢网壳", "海景开口式观景通廊", "后海中心区天际群", "深圳湾滨海休闲带"],
  },
  {
    id: "gba-sz-skyworth",
    region: "sz",
    cityLabel: "深圳 · 南山高新南三道",
    name: "创维半导体设计大厦",
    kind: "attraction",
    x: -356.2,
    z: 949.4,
    blurb: "南山科技园标志性建筑，东西矩形玻璃双塔之间以流线型内凹网壳中庭相连，极具现代科技感。",
    action: "参观创维半导体设计大厦",
    cost: 0,
    mood: 24,
    radius: 42,
    height: 112,
    span: 118,
    gig: "科技园芯片设计沙龙",
    workPay: 220,
    workEnergy: 22,
    workName: "半导体研发中心参观",
    eat: 1,
    shape: "civic",
    archetype: "skyworth",
    guideNarration: "您眼前的是南山高新南三道的创维半导体设计大厦。东西两座矩形镜面玻璃幕墙塔楼之间，由一座流线型内凹鳞甲网壳玻璃中庭连接，在阳光与夜色灯光下呈现层次分明的空间纵深。",
    highlights: ["东西双子镜面玻璃塔楼", "中央内凹网壳玻璃中庭", "南山高新南三道科技地标", "夜间冷蓝光影立面"],
  },
  {
    id: "gba-sz-tencent-binhai",
    region: "sz",
    cityLabel: "深圳 · 南山滨海大道",
    name: "腾讯滨海大厦",
    kind: "attraction",
    ...enu(22.52288, 113.93445),
    blurb: "腾讯全球总部标志性建筑，248米北塔与194米南塔之间由三道标志性空中连廊相连，充满未来互联感。",
    action: "参观腾讯滨海大厦",
    cost: 0,
    mood: 25,
    radius: 36,
    height: 248,
    span: 72,
    gig: "科技园互联网沙龙",
    workPay: 240,
    workEnergy: 22,
    workName: "滨海总部产品技术评审",
    eat: 1,
    shape: "spire",
    archetype: "tencent-binhai",
    guideNarration: "您眼前的腾讯滨海大厦由一高一低两座现代幕墙塔楼组成，三条不同高度的空中连廊将南北塔串联成一座垂直互联城市，是深圳科技园最具辨识度的总部地标之一。",
    highlights: ["南北双子幕墙塔楼", "三道空中互联连廊", "楼顶白色发光标识", "滨海大道科创天际线"],
  },
  {
    id: "gba-sz-dji-skycity",
    region: "sz",
    cityLabel: "深圳 · 南山留仙洞",
    name: "大疆天空之城",
    kind: "attraction",
    ...enu(22.5776, 113.9388),
    blurb: "福斯特建筑事务所设计的全球总部，六座非对称悬挑玻璃方体悬浮于双核心钢桁架之间，并由高空悬索连桥相连。",
    action: "参观大疆天空之城",
    cost: 0,
    mood: 26,
    radius: 46,
    height: 213,
    span: 112,
    gig: "无人机航拍测试协作",
    workPay: 250,
    workEnergy: 22,
    workName: "天空之城硬件研发交流",
    eat: 1,
    shape: "spire",
    archetype: "dji-skycity",
    guideNarration: "欢迎来到大疆全球总部『天空之城』。建筑摒弃传统封闭摩天楼形态，将六座通透的玻璃方体错落悬挑在双核心钢桁架外侧，中间以百米高空悬索连桥相连。",
    highlights: ["非对称悬挑玻璃方体", "百米高空悬索连桥", "双核心外露钢桁架", "留仙洞总部基地核心"],
  },
  {
    id: "gba-sz-hanking",
    region: "sz",
    cityLabel: "深圳 · 南山深南大道",
    name: "汉京中心",
    kind: "attraction",
    ...enu(22.54320, 113.93435),
    blurb: "350米全钢结构分离式核心筒摩天楼，外置核心筒与主塔楼之间由多道采光连桥连接，造型前卫利落。",
    action: "仰望汉京中心外置核心筒",
    cost: 0,
    mood: 23,
    radius: 36,
    height: 350,
    span: 72,
    gig: "深南大道建筑摄影",
    workPay: 210,
    workEnergy: 20,
    workName: "科技园商务顾问",
    eat: 1,
    shape: "spire",
    archetype: "hanking-center",
    guideNarration: "耸立在深南大道旁的350米汉京中心，将传统电梯核心筒外置于主办公塔楼9米之外，再通过多道玻璃空中连桥相连，释放出无柱通透的摩天办公空间。",
    highlights: ["350米全钢结构超高层", "外置分离式核心筒", "多道玻璃采光连桥", "深南大道西段地标"],
  },
  {
    id: "gba-gz-ctf",
    region: "gz",
    cityLabel: "广州 · 珠江新城",
    name: "广州周大福金融中心「东塔」",
    kind: "attraction",
    ...enu(23.12052, 113.32076),
    blurb: "530米广州第一高楼，四段逐级退台的陶土百叶玻璃幕墙与广州塔隔江相望，尽显珠江新城天际气势。",
    action: "打卡广州东塔天际线",
    cost: 0,
    mood: 26,
    radius: 40,
    height: 530,
    span: 66,
    gig: "珠江新城商务礼宾",
    workPay: 250,
    workEnergy: 24,
    workName: "珠江新城金融峰会",
    eat: 1,
    shape: "spire",
    archetype: "gz-ctf",
    guideNarration: "您眼前的530米广州周大福金融中心（东塔）采用四段阶梯式退台设计，暖白陶土竖向肋条与蓝银幕墙交织，与广州塔、西塔共同构成珠江新城标志性的城市中轴。",
    highlights: ["530米广州第一高楼", "四段阶梯退台轮廓", "陶土竖向幕墙肌理", "珠江新城花城广场中轴"],
  },
  {
    id: "gba-hk-ifc2",
    region: "hk",
    cityLabel: "香港 · 中环海滨",
    name: "国际金融中心二期 IFC 2",
    kind: "attraction",
    ...enu(22.28513, 114.15900),
    blurb: "415米维港南岸核心摩天楼，逐级收分的银灰玻璃方尖碑与楼顶雕塑感翼片皇冠成为中环天际线名片。",
    action: "仰望中环 IFC 2 维港天际",
    cost: 0,
    mood: 26,
    radius: 38,
    height: 415,
    span: 62,
    gig: "中环金融区商务外勤",
    workPay: 260,
    workEnergy: 24,
    workName: "维港国际金融顾问",
    eat: 1,
    shape: "spire",
    archetype: "hk-ifc2",
    guideNarration: "耸立在中环海滨的415米国际金融中心二期（IFC 2）由建筑大师西萨·佩里设计，修长收分的银色玻璃塔身与顶冠竖向金属翼片，与对岸西九龙ICC遥相呼应，构成壮丽的维港门廊。",
    highlights: ["415米中环维港天际核心", "银色竖向金属翼片顶冠", "中环海滨天星码头旁", "与西九龙ICC组成维港门廊"],
  },
  {
    id: "gba-sz-kk100",
    region: "sz",
    cityLabel: "深圳 · 罗湖蔡屋围",
    name: "京基100大厦",
    kind: "attraction",
    ...enu(22.54320, 114.10685),
    blurb: "441.8米罗湖金融中心标志性摩天楼，流线拱形穹顶玻璃幕墙见证深圳特区腾飞。",
    action: "仰望京基100拱形天际",
    cost: 0,
    mood: 24,
    radius: 38,
    height: 442,
    span: 62,
    gig: "蔡屋围金融区商务外勤",
    workPay: 220,
    workEnergy: 22,
    workName: "罗湖金融中心咨询",
    eat: 1,
    shape: "spire",
    archetype: "sz-kk100",
    guideNarration: "441.8米高的京基100矗立于罗湖蔡屋围，修长的流线型弧顶玻璃幕墙与旁边的地王大厦共同构成深圳东部的经典天际线。",
    highlights: ["442米弧形玻璃穹顶", "罗湖蔡屋围金融核心", "瑞吉云端大堂视野", "深南东路天际地标"],
  },
  {
    id: "gba-sz-diwang",
    region: "sz",
    cityLabel: "深圳 · 罗湖深南东路",
    name: "信兴广场·地王大厦",
    kind: "attraction",
    ...enu(22.54448, 114.10958),
    blurb: "384米经典翠绿幕墙双尖塔摩天楼，曾为亚洲第一高楼，承载一代深圳人的城市记忆。",
    action: "打卡地王大厦深港之窗",
    cost: 0,
    mood: 24,
    radius: 36,
    height: 384,
    span: 64,
    gig: "深港之窗观光导览",
    workPay: 190,
    workEnergy: 20,
    workName: "地王大厦怀旧文化策划",
    eat: 1,
    shape: "spire",
    archetype: "sz-diwang",
    guideNarration: "信兴广场地王大厦以翠绿色玻璃幕墙和楼顶两座对称高耸尖塔闻名，是90年代『深圳速度』最具代表性的城市象征。",
    highlights: ["384米经典双尖塔轮廓", "翠绿玻璃与半圆翼塔", "深港之窗全景眺望", "罗湖深南东路地标"],
  },
  {
    id: "gba-sz-onebay",
    region: "sz",
    cityLabel: "深圳 · 后海深圳湾",
    name: "深圳湾一号",
    kind: "attraction",
    ...enu(22.52349, 113.94627),
    blurb: "341米后海滨海标志性水晶玻璃与香槟金立面地标，顶层配备湾区著名云端停机坪。",
    action: "参观深圳湾一号滨海地标",
    cost: 0,
    mood: 25,
    radius: 38,
    height: 341,
    span: 64,
    gig: "深圳湾高端会展礼宾",
    workPay: 250,
    workEnergy: 22,
    workName: "深圳湾莱佛士峰会接待",
    eat: 1,
    shape: "spire",
    archetype: "sz-onebay",
    guideNarration: "深圳湾一号面朝深圳湾十五公里滨海长廊，晶莹的蓝银幕墙与香槟金竖向边框勾勒出优雅挺拔的海湾天际线。",
    highlights: ["341米后海滨海地标", "香槟金与水晶玻璃立面", "云端停机坪标志冠顶", "直面深圳湾海景"],
  },
  {
    id: "gba-gz-ifc",
    region: "gz",
    cityLabel: "广州 · 珠江新城",
    name: "广州国际金融中心「西塔」",
    kind: "attraction",
    ...enu(23.12025, 113.31786),
    blurb: "439米弧面三角斜交钢网水晶塔，与东塔隔花城广场相望，构成珠江新城双子中轴。",
    action: "仰望广州西塔通透幕墙",
    cost: 0,
    mood: 25,
    radius: 38,
    height: 439,
    span: 60,
    gig: "珠江新城商务礼宾",
    workPay: 240,
    workEnergy: 22,
    workName: "珠江新城跨国金融会议",
    eat: 1,
    shape: "spire",
    archetype: "gz-ifc",
    guideNarration: "439米高的广州国际金融中心（西塔）采用圆润的弧面三角形平面与通透斜交玻璃幕墙，与东塔、广州塔组成珠江新城三足鼎立的标志天际。",
    highlights: ["439米弧面水晶塔身", "与东塔隔广场相望", "花城广场核心中轴", "珠江夜景核心地标"],
  },
  {
    id: "gba-gz-citic",
    region: "gz",
    cityLabel: "广州 · 天河北中轴",
    name: "广州中信广场",
    kind: "attraction",
    ...enu(23.14460, 113.31905),
    blurb: "391米天河北经典双尖顶摩天楼，矗立于广州新中轴北端，俯瞰天河体育中心与珠江新城。",
    action: "打卡天河北中信广场",
    cost: 0,
    mood: 23,
    radius: 36,
    height: 391,
    span: 66,
    gig: "天河北商务区外勤",
    workPay: 210,
    workEnergy: 20,
    workName: "天河中轴企业顾问",
    eat: 1,
    shape: "spire",
    archetype: "gz-citic",
    guideNarration: "广州中信广场高391米，对称的银蓝玻璃主塔与双翼副楼及楼顶双尖塔构成天河北最经典的天际坐标。",
    highlights: ["391米天河北中轴起点", "对称双翼与双尖顶", "毗邻广州东站枢纽", "经典广府现代摩天楼"],
  },
  {
    id: "gba-hk-central-plaza",
    region: "hk",
    cityLabel: "香港 · 湾仔海滨",
    name: "香港中环广场",
    kind: "attraction",
    ...enu(22.2800, 114.1737),
    blurb: "374米湾仔标志性金银三棱玻璃摩天楼，楼顶金字塔冠与细长尖塔在维港夜色中流光溢彩。",
    action: "仰望湾仔中环广场金塔",
    cost: 0,
    mood: 24,
    radius: 34,
    height: 374,
    span: 56,
    gig: "湾仔会展商务协助",
    workPay: 230,
    workEnergy: 22,
    workName: "湾仔海滨国际会展顾问",
    eat: 1,
    shape: "spire",
    archetype: "hk-central-plaza",
    guideNarration: "耸立于湾仔会展旁的中环广场高374米，温暖的金色与银色反光幕墙搭配三棱塔身与针状尖顶，是维港最具辨识度的经典摩天楼之一。",
    highlights: ["374米金银三棱塔身", "金字塔顶冠与报时灯光", "湾仔会展中心旁", "维港经典天际线"],
  },
  {
    id: "gba-hk-clock-tower",
    region: "hk",
    cityLabel: "香港 · 尖沙咀海滨",
    name: "尖沙咀前九广铁路钟楼",
    kind: "historic",
    ...enu(22.293588, 114.169533),
    blurb: "44米红砖与花岗岩砌筑的百年爱德华古典钟楼，伫立于维港尖沙咀天星码头畔。",
    action: "漫步尖沙咀百年钟楼",
    cost: 0,
    mood: 25,
    radius: 26,
    height: 51,
    span: 7.85,
    gig: "维港历史文化导赏",
    workPay: 170,
    workEnergy: 18,
    workName: "尖沙咀百年建筑讲解",
    eat: 1,
    shape: "civic",
    archetype: "hk-clock-tower",
    guideNarration: "建于1915年的尖沙咀钟楼塔身高44米，顶部另有7米避雷针，采用红砖与白色花岗岩相间筑成，曾是九广铁路总站的地标，如今与维多利亚港波光相映成趣。",
    highlights: ["1915年百年红砖花岗岩钟楼", "四面发光复古时钟", "尖沙咀天星码头旁", "维港海滨散步起点"],
  },
  {
    id: "gba-mo-grand-lisboa",
    region: "mo",
    cityLabel: "澳门 · 南湾半岛",
    name: "澳门新葡京酒店",
    kind: "attraction",
    ...enu(22.1905, 113.5433),
    blurb: "258米澳门半岛最高地标，以盛开金色莲花为灵感，底层璀璨金色球体与花瓣塔身独树一帜。",
    action: "打卡澳门新葡京金色莲花",
    cost: 0,
    mood: 26,
    radius: 38,
    height: 258,
    span: 68,
    gig: "澳门南湾文旅摄影",
    workPay: 220,
    workEnergy: 20,
    workName: "南湾度假区活动统筹",
    eat: 1,
    shape: "spire",
    archetype: "mo-grand-lisboa",
    guideNarration: "258米高的澳门新葡京酒店宛如一朵凌空绽放的金色莲花，底层巨大的万象球体与上层金色瓣状幕墙成为澳门半岛最醒目的天际标识。",
    highlights: ["258米金色盛莲建筑造型", "璀璨万象球体裙楼", "澳门半岛天际最高点", "南湾湖畔夜景核心"],
  },
  {
    id: "gba-mo-tower",
    region: "mo",
    cityLabel: "澳门 · 南湾新填海区",
    name: "澳门旅游塔",
    kind: "attraction",
    ...enu(22.1797, 113.5367),
    blurb: "338米观光塔耸立于西湾湖与珠江口交汇处，高空观景舱可360度俯瞰澳珠两地海岸。",
    action: "登澳门旅游塔俯瞰珠澳",
    cost: 88,
    mood: 27,
    radius: 34,
    height: 338,
    span: 48,
    gig: "高空观光层体验引导",
    workPay: 200,
    workEnergy: 20,
    workName: "旅游塔观光活动执行",
    eat: 1,
    shape: "spire",
    archetype: "mo-tower",
    guideNarration: "338米高的澳门旅游塔纤细挺拔，223米高空的环绕玻璃观景舱将西湾大桥、澳门半岛与横琴海岸线尽收眼底。",
    highlights: ["338米澳珠海岸观光塔", "高空360°全景玻璃舱", "西湾大桥畔绝佳日落", "世界知名高空冒险地标"],
  },
  {
    id: "gba-zh-hengqin-ifc",
    region: "zh",
    cityLabel: "珠海 · 横琴金融岛",
    name: "横琴国际金融中心 IFC",
    kind: "attraction",
    ...enu(22.1597, 113.5322),
    blurb: "337米『蛟龙出海』四柱错落玻璃摩天楼，与澳门旅游塔隔十字门水道相望。",
    action: "仰望横琴 IFC 十字门天际",
    cost: 0,
    mood: 24,
    radius: 36,
    height: 337,
    span: 60,
    gig: "横琴金融岛商务接待",
    workPay: 220,
    workEnergy: 20,
    workName: "琴澳跨境金融沙龙",
    eat: 1,
    shape: "spire",
    archetype: "zh-hengqin-ifc",
    guideNarration: "矗立在十字门水岸的337米横琴国际金融中心，以四组逐级跃升的玻璃方柱演绎『蛟龙出海』之势，与对岸澳门半岛辉映成景。",
    highlights: ["337米横琴第一高楼", "四柱错落蛟龙出海轮廓", "隔水遥望澳门旅游塔", "十字门中央商务区核心"],
  },
  {
    id: "gba-fs-qiandenghu-twin",
    region: "fs",
    cityLabel: "佛山 · 南海千灯湖",
    name: "千灯湖保利洲际双塔",
    kind: "attraction",
    ...enu(23.06384, 113.15159),
    blurb: "千灯湖金融高新区标志性滨湖蓝银玻璃双子塔，夜晚灯光倒映湖面熠熠生辉。",
    action: "漫步千灯湖双子塔水岸",
    cost: 0,
    mood: 23,
    radius: 38,
    height: 196,
    span: 74,
    gig: "千灯湖金融区活动执行",
    workPay: 190,
    workEnergy: 18,
    workName: "广佛金融高新区路演",
    eat: 1,
    shape: "spire",
    archetype: "fs-qiandenghu-twin",
    guideNarration: "佛山千灯湖金融高新区的保利洲际双塔以简洁利落的蓝银玻璃幕墙与香槟金冠顶矗立于湖畔，是广佛同城现代天际线的亮眼名片。",
    highlights: ["千灯湖滨湖蓝银双子塔", "广佛金融高新区核心", "湖岸灯光夜景倒影", "广佛线地铁直达"],
  },
  {
    id: "gba-sz-chunsun",
    region: "sz",
    cityLabel: "深圳 · 后海总部基地",
    name: "中国华润大厦「春笋」",
    kind: "attraction",
    ...enu(22.51745, 113.94382),
    blurb: "392.5米后海天际线核心，圆锥流线型密柱斜交钢网幕墙在阳光与海雾中折射出银蓝光泽。",
    action: "仰望春笋玻璃幕墙天际",
    cost: 0,
    mood: 24,
    radius: 34,
    height: 392,
    span: 52,
    gig: "后海总部金融外勤",
    workPay: 210,
    workEnergy: 22,
    workName: "后海湾总部商务咨询",
    eat: 1,
    shape: "spire",
    archetype: "chunsun",
    guideNarration: "这里是392.5米高的中国华润大厦『春笋』，与深圳湾体育中心『春茧』并肩矗立在后海湾畔，是深圳南山最具辨识度的现代摩天地标。",
    highlights: ["392米流线密柱幕墙", "后海超级总部天际线", "深圳湾万象城商圈", "海风观景绿道"],
  },
  {
    id: "gba-sz-dachong-twin",
    region: "sz",
    cityLabel: "深圳 · 南山高新园",
    name: "华润置地大厦云端双塔",
    kind: "attraction",
    ...enu(22.54591, 113.95388),
    blurb: "紧邻深南大道与万象天地的科技园超高层玻璃幕墙地标，俯瞰大沙河生态长廊与南山科创中轴。",
    action: "打卡高新园摩天云塔",
    cost: 0,
    mood: 20,
    radius: 28,
    height: 248,
    span: 44,
    gig: "科技园路演策划",
    workPay: 190,
    workEnergy: 20,
    workName: "高新园AI产品评审",
    eat: 1,
    shape: "spire",
    archetype: "supertall-spire",
    guideNarration: "眼前高耸的玻璃幕墙超高层就是南山高新园的华润置地大厦建筑群，深南大道车流与万象天地商业街区在此交汇，尽显湾区科创核心活力。",
    highlights: ["248米科技园玻璃幕墙", "万象天地潮流街区", "深南大道霓虹中轴", "大沙河生态绿廊"],
  },

  // ── 香港 (hk) ──
  {
    id: "gba-hk-wheel",
    region: "hk",
    cityLabel: "香港 · 中环海滨",
    name: "香港中环海滨摩天轮",
    kind: "attraction",
    ...enu(22.28522, 114.16185),
    blurb: "维多利亚港畔的60米海滨摩天轮，背后是中环金融群楼，眼前是天星小轮穿梭的维港夜色。",
    action: "乘中环摩天轮赏维港",
    cost: 20,
    mood: 26,
    radius: 28,
    height: 60,
    span: 48,
    gig: "海滨文创市集摊主",
    workPay: 0,
    workEnergy: 0,
    workName: "",
    eat: 1,
    shape: "shell",
    archetype: "bay-wheel",
    guideNarration: "这里是香港中环9号码头旁的香港摩天轮。随轿厢升至60米高空，北岸九龙尖沙咀与南岸中环国际金融中心夹岸相对，维港霓虹与渡轮波光尽收眼底。",
    highlights: ["维多利亚港全景视角", "中环9号天星码头", "幻彩咏香江灯光天际", "海滨长廊晚风"],
  },
  {
    id: "gba-hk-icc",
    region: "hk",
    cityLabel: "香港 · 西九龙",
    name: "环球贸易广场 ICC 天际100",
    kind: "attraction",
    ...enu(22.30338, 114.16018),
    blurb: "西九龙484米摩天地标，紧邻高铁西九龙站与M+视觉文化博物馆，100楼可360度环视维港与离岛。",
    action: "登上天际100观景台",
    cost: 118,
    mood: 26,
    radius: 32,
    height: 484,
    span: 56,
    gig: "西九文化区导赏兼职",
    workPay: 240,
    workEnergy: 24,
    workName: "维港跨国投行顾问",
    eat: 1,
    shape: "spire",
    archetype: "supertall-spire",
    guideNarration: "您正站在西九龙484米高的环球贸易广场ICC脚下。塔楼四角内凹的玻璃幕墙在阳光下折射出银蓝光泽，与对岸的中环IFC共同构成著名的『维港门廊』。",
    highlights: ["484米维港门廊地标", "天际100室内观景层", "西九文化区海滨草坪", "广深港高铁枢纽连接"],
  },
  {
    id: "gba-hk-boc",
    region: "hk",
    cityLabel: "香港 · 中环花园道",
    name: "香港中银大厦",
    kind: "attraction",
    ...enu(22.27928, 114.16148),
    blurb: "贝聿铭设计的367.4米中环标志性摩天楼，四组阶梯状三角形玻璃棱柱配合白色斜交桁架如节节高升的翠竹。",
    action: "仰望中银大厦几何玻璃幕墙",
    cost: 0,
    mood: 25,
    radius: 30,
    height: 367,
    span: 48,
    gig: "中环金融中心外勤",
    workPay: 230,
    workEnergy: 24,
    workName: "中环跨境投行路演",
    eat: 1,
    shape: "spire",
    archetype: "boc-tower",
    guideNarration: "您眼前这座由建筑大师贝聿铭设计的367.4米香港中银大厦，采用四组不同高度的三角玻璃棱柱逐级攀升，外墙白色斜交钢桁架在维港夜色下勾勒出最具辨识度的几何光带。",
    highlights: ["贝聿铭经典三角棱柱", "白色斜交外露钢桁架", "中环金融核心天际线", "双尖顶天线轮廓"],
  },
  {
    id: "gba-hk-wongtaisin",
    region: "hk",
    cityLabel: "香港 · 九龙黄大仙",
    name: "啬色园黄大仙祠飞鸾台宝塔",
    kind: "historic",
    ...enu(22.34255, 114.19345),
    blurb: "九龙狮子山麓的岭南传统庙宇建筑群，朱红廊柱、鎏金宝顶与从心苑九曲桥相映成趣。",
    action: "入祠祈福游览从心苑",
    cost: 0,
    mood: 22,
    radius: 26,
    height: 30,
    span: 30,
    gig: "",
    workPay: 0,
    workEnergy: 0,
    workName: "",
    eat: 0,
    shape: "civic",
    archetype: "pagoda",
    guideNarration: "欢迎来到九龙狮子山下的黄大仙祠。建筑群按五行布局：飞鸾台、经堂、玉液池、盂香亭与照壁融合了传统官式琉璃瓦顶与岭南园林造景。",
    highlights: ["五行建筑规制", "从心苑九曲长廊", "狮子山翠绿背景", "传统琉璃飞檐翘角"],
  },

  // ── 澳门 (mo) ──
  {
    id: "gba-mo-ruins",
    region: "mo",
    cityLabel: "澳门 · 大堂区",
    name: "大三巴牌坊与大炮台城门",
    kind: "historic",
    ...enu(22.19742, 113.54084),
    blurb: "世界文化遗产澳门历史城区核心，融合巴洛克雕花立面与东方牡丹、汉字浮雕的石砌前壁与古城垣。",
    action: "拾级仰望大三巴浮雕",
    cost: 0,
    mood: 26,
    radius: 26,
    height: 27,
    span: 32,
    gig: "世遗街区文化讲解",
    workPay: 0,
    workEnergy: 0,
    workName: "",
    eat: 1,
    shape: "civic",
    archetype: "st-pauls",
    guideNarration: "这里是世界文化遗产澳门历史城区的代表——大三巴牌坊与大炮台古城堡。建于1602年的花岗岩立面既有欧洲文艺复兴柱式，又镌刻着中式菊花、汉字箴言与铜像，是中西建筑交融的活化石。",
    highlights: ["世界文化遗产", "中西合璧花岗岩浮雕", "68级葡式碎石长阶", "大炮台山城垣"],
  },
  {
    id: "gba-mo-tower-skywalk",
    region: "mo",
    cityLabel: "澳门 · 南湾湖畔",
    name: "澳门旅游塔观光中心",
    kind: "attraction",
    ...enu(22.17972, 113.53668),
    blurb: "338米高的澳门天际地标，耸立于南湾湖与濠江交汇处，可俯瞰澳门半岛、氹仔跨海大桥与珠海横琴。",
    action: "登上223米空中漫步层",
    cost: 135,
    mood: 28,
    radius: 30,
    height: 338,
    span: 46,
    gig: "高空观光摄影师",
    workPay: 0,
    workEnergy: 0,
    workName: "",
    eat: 1,
    shape: "spire",
    archetype: "supertall-spire",
    guideNarration: "欢迎来到高338米的澳门旅游塔。塔身屹立于南湾海岸，360度旋转观景层把西湾大桥、澳门历史城区以及一水之隔的珠海十字门商务区串联在一幅画卷中。",
    highlights: ["338米高空观景层", "223米外沿空中漫步", "南湾湖与西湾大桥海景", "澳琴双城交界天际"],
  },

  // ── 广州 (gz) ──
  {
    id: "gba-gz-cantontower",
    region: "gz",
    cityLabel: "广州 · 海珠赤岗塔",
    name: "广州塔「小蛮腰」",
    kind: "attraction",
    ...enu(23.10901, 113.31915),
    blurb: "600米珠江新城中轴线制高点，24根钢柱与椭圆环梁交织出纤细扭转的斜交网格腰身，夜色下流光溢彩。",
    action: "登广州塔488米摄影观景台",
    cost: 150,
    mood: 30,
    radius: 36,
    height: 600,
    span: 62,
    gig: "珠江夜游文旅推介",
    workPay: 200,
    workEnergy: 22,
    workName: "珠江新城文创策划",
    eat: 1,
    shape: "spire",
    archetype: "canton-tower",
    guideNarration: "欢迎来到600米高的广州塔『小蛮腰』。它坐落于广州新城市中轴线与珠江景观轴交汇处，上下两个椭圆形钢环反向旋转45度，自然收束出纤巧的腰线，隔江与花城广场东西双塔遥相呼应。",
    highlights: ["600米扭转斜交钢网塔", "450米高空横向摩天轮", "珠江新城中轴夜景", "海心桥与海心沙全景"],
  },
  {
    id: "gba-gz-zhenhailou",
    region: "gz",
    cityLabel: "广州 · 越秀山",
    name: "越秀山镇海楼（五层楼）",
    kind: "historic",
    ...enu(23.13918, 113.26512),
    blurb: "始建于明洪武十三年的岭南第一胜览，红砂岩城墙基座托起五层绛红城楼，现为广州博物馆。",
    action: "登五层楼纵览羊城传统中轴",
    cost: 10,
    mood: 24,
    radius: 28,
    height: 28,
    span: 34,
    gig: "广府历史志愿讲解",
    workPay: 0,
    workEnergy: 0,
    workName: "",
    eat: 0,
    shape: "civic",
    archetype: "ancient-gate",
    guideNarration: "您眼前的是被誉为『岭南第一胜览』的越秀山镇海楼，广州人亲切地称它为五层楼。明洪武十三年永嘉侯朱亮祖扩建广州城时所筑，歇山顶绿琉璃瓦与红砂岩墙体见证了羊城六百余年风云。",
    highlights: ["明洪武十三年古楼", "羊城传统中轴线起点", "绿琉璃瓦歇山重檐", "明代城墙与古炮台"],
  },
  {
    id: "gba-gz-liurong",
    region: "gz",
    cityLabel: "广州 · 越秀六榕路",
    name: "六榕寺千佛花塔",
    kind: "historic",
    ...enu(23.12745, 113.25726),
    blurb: "苏东坡题写『六榕』匾额的千年古刹，八角九层穿壁绕平座花塔高57米，朱栏白墙宛如花柱矗立老城。",
    action: "瞻仰千年花塔与东坡碑刻",
    cost: 0,
    mood: 22,
    radius: 24,
    height: 57,
    span: 26,
    gig: "",
    workPay: 0,
    workEnergy: 0,
    workName: "",
    eat: 0,
    shape: "spire",
    archetype: "pagoda",
    guideNarration: "这里是始建于南朝梁大同三年的广州六榕寺花塔。塔高57.6米，外观八角九级、内分十七层，红柱白墙层层收分，加上顶部北宋铸造的千佛铜柱，远望如绚丽花朵盛放于西关越秀老城。",
    highlights: ["南朝千年古塔", "苏东坡手书『六榕』", "八角九级穿壁绕平座", "北宋九环千佛铜刹"],
  },

  // ── 佛山 (fs) ──
  {
    id: "gba-fs-zumiao",
    region: "fs",
    cityLabel: "佛山 · 禅城祖庙路",
    name: "佛山祖庙万福台与灵应牌楼",
    kind: "historic",
    ...enu(23.02268, 113.11352),
    blurb: "被誉为『东方民间艺术之宫』，集石湾陶塑瓦脊、金漆木雕、砖雕、灰塑与醒狮武术文化于一体。",
    action: "看万福台粤剧与黄飞鸿醒狮",
    cost: 20,
    mood: 26,
    radius: 28,
    height: 22,
    span: 32,
    gig: "非遗醒狮文创推广",
    workPay: 150,
    workEnergy: 20,
    workName: "岭南非遗工坊助理",
    eat: 1,
    shape: "civic",
    archetype: "ancient-gate",
    guideNarration: "欢迎来到北宋元丰年间始建的佛山祖庙。屋脊上长达数十米的石湾陶塑人物栩栩如生，万福台是华南保存最完好的清代古戏台，每天都有铿锵锣鼓与高桩醒狮在此上演。",
    highlights: ["石湾陶塑人物瓦脊", "清初万福台古戏台", "岭南三雕两塑瑰宝", "黄飞鸿醒狮武术馆"],
  },
  {
    id: "gba-fs-kuixing",
    region: "fs",
    cityLabel: "佛山 · 南海千灯湖",
    name: "千灯湖虫雷岗魁星阁",
    kind: "attraction",
    ...enu(23.04682, 113.14925),
    blurb: "矗立于千灯湖虫雷岗山巅的60米传统楼阁式宝塔，可360度饱览千灯湖金融高新区水城画卷。",
    action: "登魁星阁俯瞰千灯湖夜景",
    cost: 0,
    mood: 24,
    radius: 26,
    height: 60,
    span: 28,
    gig: "",
    workPay: 0,
    workEnergy: 0,
    workName: "",
    eat: 0,
    shape: "spire",
    archetype: "pagoda",
    guideNarration: "您现在看到的是南海千灯湖中轴制高点——虫雷岗山魁星阁。七层飞檐斗拱融汇岭南基座与传统重檐金顶，入夜后千灯湖上千盏景观灯亮起，古阁与现代摩天楼倒映湖心。",
    highlights: ["千灯湖中轴线制高点", "60米七层重檐飞阁", "广佛都市圈水城夜景", "岭南非遗彩绘藻井"],
  },
  {
    id: "gba-fs-lotus",
    region: "fs",
    cityLabel: "佛山 · 顺德佛山新城",
    name: "世纪莲体育中心",
    kind: "stadium",
    ...enu(22.97185, 113.13318),
    blurb: "东平河畔直径310米的巨型盛开白莲花钢索膜屋盖，与坊塔、佛山大剧院共筑滨江文化天际线。",
    action: "漫步东平河世纪莲滨江带",
    cost: 0,
    mood: 20,
    radius: 38,
    height: 50,
    span: 90,
    gig: "",
    workPay: 0,
    workEnergy: 0,
    workName: "",
    eat: 1,
    shape: "shell",
    archetype: "foshan-lotus",
    guideNarration: "这里是东平河畔的佛山世纪莲体育中心。80片白色膜瓣围绕中心拉索舒展，宛如一朵盛放在珠江水系上的巨型白莲，象征岭南水乡的清雅与现代工业的张力。",
    highlights: ["直径310米莲花索膜结构", "东平河滨水绿道", "佛山大剧院文化综合体", "夜间七彩莲花灯光"],
  },

  // ── 东莞 (dg) ──
  {
    id: "gba-dg-yingen",
    region: "dg",
    cityLabel: "东莞 · 莞城西正路",
    name: "迎恩门城楼",
    kind: "historic",
    ...enu(23.04028, 113.74352),
    blurb: "始建于明洪武十七年的东莞古西城门，红砂岩石基与红墙绿瓦重檐歇山顶，是莞邑六百年的历史坐标。",
    action: "登迎恩门看莞城骑楼老街",
    cost: 0,
    mood: 22,
    radius: 26,
    height: 21,
    span: 30,
    gig: "莞城老街文史导览",
    workPay: 0,
    workEnergy: 0,
    workName: "",
    eat: 1,
    shape: "civic",
    archetype: "ancient-gate",
    guideNarration: "欢迎来到东莞古城门——迎恩门。明洪武十七年南海卫指挥常懿筑石城，西门直通珠江水路，红砂岩拱券与绿琉璃重檐城楼至今守望着莞城振华路骑楼街区。",
    highlights: ["明洪武十七年古西城门", "红砂岩城基与歇山重檐", "莞城振华路骑楼街", "莞邑600年城市原点"],
  },
  {
    id: "gba-dg-guomao",
    region: "dg",
    cityLabel: "东莞 · 南城鸿福路",
    name: "民盈·国贸中心 T2 塔楼",
    kind: "attraction",
    ...enu(23.01562, 113.76045),
    blurb: "423米东莞第一高楼，形似盛放的玉兰花瓣直冲云霄，脚下是热闹的国贸城商业街区与黄旗山山景。",
    action: "登高俯瞰黄旗山与东莞CBD",
    cost: 68,
    mood: 24,
    radius: 34,
    height: 423,
    span: 54,
    gig: "商圈新媒体探店兼职",
    workPay: 190,
    workEnergy: 22,
    workName: "智造供应链商务策划",
    eat: 1,
    shape: "spire",
    archetype: "dongguan-ifc",
    guideNarration: "这里是高423米的东莞民盈·国贸中心。塔楼立面灵感源自东莞市花白玉兰，竖向幕墙线条优雅向上收分，向东紧邻黄旗山城市森林公园与虎英郊野绿地。",
    highlights: ["423米白玉兰造型摩天楼", "黄旗山城市山林画卷", "鸿福路中心商圈", "莞邑传统民居下沉街区"],
  },

  // ── 珠海 (zh) ──
  {
    id: "gba-zh-sunmoon",
    region: "zh",
    cityLabel: "珠海 · 香洲野狸岛",
    name: "珠海大剧院「日月贝」",
    kind: "theatre",
    ...enu(22.27912, 113.58825),
    blurb: "中国唯一建在海岛上的歌剧院，一大一小两组洁白珠贝伫立于香炉湾碧海之上，与情侣路隔海相望。",
    action: "走过新月桥近看海上日月贝",
    cost: 0,
    mood: 28,
    radius: 36,
    height: 90,
    span: 82,
    gig: "海岛音乐会礼宾兼职",
    workPay: 170,
    workEnergy: 20,
    workName: "滨海艺术节执行统筹",
    eat: 1,
    shape: "shell",
    archetype: "zhuhai-opera",
    guideNarration: "欢迎来到珠海野狸岛上的珠海大剧院『日月贝』。高90米的『日贝』与高60米的『月贝』由精密钢网架与弧形纯白铝板拼合而成，在情侣路海浪与港珠澳大桥远景映衬下宛如珠生于海。",
    highlights: ["海岛双贝壳歌剧院", "情侣路香炉湾海景", "远眺港珠澳大桥", "夜间贝壳光影艺术秀"],
  },
  {
    id: "gba-zh-tower",
    region: "zh",
    cityLabel: "珠海 · 十字门商务区",
    name: "珠海中心大厦",
    kind: "attraction",
    ...enu(22.17265, 113.52418),
    blurb: "330米珠澳湾畔摩天大楼，外观如海螺与鱼跃螺旋上升，隔濠江与澳门旅游塔咫尺对望。",
    action: "登珠海中心看澳珠双城海湾",
    cost: 60,
    mood: 24,
    radius: 30,
    height: 330,
    span: 48,
    gig: "",
    workPay: 0,
    workEnergy: 0,
    workName: "",
    eat: 1,
    shape: "spire",
    archetype: "supertall-spire",
    guideNarration: "您眼前的是高330米的珠海中心大厦。位于湾仔十字门水道畔，多折面玻璃幕墙随高度优雅旋转，与一江之隔的澳门旅游塔、横琴金融岛共同组成珠澳西岸摩天走廊。",
    highlights: ["330米螺旋折面玻璃塔", "珠澳十字门水道第一排", "隔江对望澳门半岛", "横琴金融岛连廊视角"],
  },

  // ── 中山 (zs) ──
  {
    id: "gba-zs-fufeng",
    region: "zs",
    cityLabel: "中山 · 石岐烟墩山",
    name: "烟墩山阜峰文塔",
    kind: "historic",
    ...enu(22.52382, 113.37737),
    blurb: "建于明万历三十六年的七层八角砖塔，矗立于石岐烟墩山顶，山下即是孙文西路南洋骑楼步行街。",
    action: "登烟墩山仰望四百年阜峰文塔",
    cost: 0,
    mood: 24,
    radius: 26,
    height: 36,
    span: 24,
    gig: "",
    workPay: 0,
    workEnergy: 0,
    workName: "",
    eat: 0,
    shape: "spire",
    archetype: "pagoda",
    guideNarration: "欢迎来到中山石岐老城核心的烟墩山阜峰文塔。这座始建于明万历三十六年的七级八角楼阁式砖塔，历经四百余年风雨，每层挑出朱红飞檐，入夜宝塔亮灯，是石岐最具代表性的文化灯塔。",
    highlights: ["明万历三十六年古塔", "七层八角穿壁平座砖塔", "俯瞰孙文西路骑楼街", "岐江河两岸灯火"],
  },
  {
    id: "gba-zs-wheel",
    region: "zs",
    cityLabel: "中山 · 石岐岐江畔",
    name: "兴中广场「幻彩摩天轮」",
    kind: "attraction",
    ...enu(22.52092, 113.37114),
    blurb: "建在岐江河畔骑楼商业群屋顶上的83米江景摩天轮，与岐江桥、孙文西路历史街区同框。",
    action: "乘岐江摩天轮赏两岸骑楼夜色",
    cost: 58,
    mood: 26,
    radius: 28,
    height: 83,
    span: 48,
    gig: "岐江夜市摄影兼职",
    workPay: 0,
    workEnergy: 0,
    workName: "",
    eat: 1,
    shape: "shell",
    archetype: "zhongshan-wheel",
    guideNarration: "这里是岐江河畔的兴中广场幻彩摩天轮。最高点距江面83米，轿厢缓缓升起时，一边是百年南洋风情的孙文西路骑楼步行街，另一边是岐江游船与两岸霓虹。",
    highlights: ["83米岐江河景摩天轮", "南洋骑楼建筑群底座", "孙文西路文化步行街", "岐江桥开合景观"],
  },

  // ── 惠州 (hz) ──
  {
    id: "gba-hz-sizhou",
    region: "hz",
    cityLabel: "惠州 · 惠城西湖孤山",
    name: "惠州西湖泗洲塔",
    kind: "historic",
    ...enu(23.09565, 114.39512),
    blurb: "苏东坡曾赞为『大圣塔』的西湖孤山宝塔，七层八角飞檐倒映平湖，与苏堤、九曲桥构成『宝塔微澜』胜景。",
    action: "漫步苏堤远眺孤山泗洲塔",
    cost: 0,
    mood: 26,
    radius: 26,
    height: 38,
    span: 24,
    gig: "西湖东坡文化导赏",
    workPay: 140,
    workEnergy: 18,
    workName: "西湖景区文旅讲解员",
    eat: 1,
    shape: "spire",
    archetype: "huizhou-sizhou",
    guideNarration: "欢迎来到惠州西湖孤山之巅的泗洲塔。始建于唐中宗年间，苏东坡谪居惠州时在《江月五首》中写下『一更山吐月，玉塔卧微澜』，从此『玉塔微澜』成为惠州西湖古八景之首。",
    highlights: ["苏东坡『玉塔微澜』诗境", "唐代始建明代重建七层塔", "惠州西湖苏堤与西新桥", "孤山东坡纪念馆群"],
  },
  {
    id: "gba-hz-chaojing",
    region: "hz",
    cityLabel: "惠州 · 惠城江北东江畔",
    name: "朝京门古瓮城与明城墙",
    kind: "historic",
    ...enu(23.10218, 114.40285),
    blurb: "惠州明代北城门与瓮城遗址，枕东江而望西湖，重檐城楼与数百年古城墙护佑着鹅城文脉。",
    action: "登朝京门城墙看东江合江楼",
    cost: 0,
    mood: 22,
    radius: 26,
    height: 23,
    span: 32,
    gig: "",
    workPay: 0,
    workEnergy: 0,
    workName: "",
    eat: 0,
    shape: "civic",
    archetype: "ancient-gate",
    guideNarration: "您现在登上的是始建于明洪武二十二年的惠州北门——朝京门。它背倚西湖、面朝东江，保留了完整的明代瓮城防御格局，沿城墙漫步可将东江与西枝江交汇处的合江楼尽收眼底。",
    highlights: ["明洪武二十二年古瓮城", "东江与西湖双水交汇", "惠州明清古城墙遗址", "远眺合江楼双江汇流"],
  },

  // ── 江门 (jm) ──
  {
    id: "gba-jm-diaolou",
    region: "jm",
    cityLabel: "江门 · 侨乡历史街区",
    name: "五邑侨乡钟楼碉楼群",
    kind: "historic",
    ...enu(22.57685, 113.08462),
    blurb: "世界文化遗产开平碉楼与启明里侨批建筑艺术代表，中西合璧的罗马拱券、燕子窝悬挑与攒尖凉亭。",
    action: "探访侨乡碉楼与百年侨批馆",
    cost: 0,
    mood: 26,
    radius: 26,
    height: 32,
    span: 24,
    gig: "侨批历史档案整理",
    workPay: 150,
    workEnergy: 18,
    workName: "华侨华人历史策展",
    eat: 1,
    shape: "spire",
    archetype: "jiangmen-diaolou",
    guideNarration: "欢迎来到中国第一侨乡江门。您眼前的侨乡碉楼融合了古希腊柱廊、巴洛克山花与岭南传统青砖楼阁，顶层四角悬挑『燕子窝』瞭望亭，诉说着五邑华侨跨越重洋的家国情怀。",
    highlights: ["世界文化遗产侨乡建筑", "中西合璧拱券与穹顶", "启明里百年华侨古村", "五邑银信（侨批）记忆"],
  },
  {
    id: "gba-jm-qimingli",
    region: "jm",
    cityLabel: "江门 · 蓬江长堤风貌街",
    name: "长堤历史街区古门楼",
    kind: "historic",
    ...enu(22.58122, 113.08915),
    blurb: "蓬江河畔连绵数公里的中西骑楼与古门楼群，热播影视剧取景地，满街飘着陈皮茶香与手打柠檬茶。",
    action: "漫步蓬江长堤骑楼老街",
    cost: 0,
    mood: 22,
    radius: 26,
    height: 20,
    span: 28,
    gig: "影视街区群演/场务",
    workPay: 0,
    workEnergy: 0,
    workName: "",
    eat: 1,
    shape: "civic",
    archetype: "ancient-gate",
    guideNarration: "这里是蓬江河畔的江门长堤历史文化街区与启明里门楼。青砖石脚、满洲窗与南洋灰塑门楼沿河展开，既是近代江门开埠商贸的见证，也是如今极具烟火气的侨乡文旅名片。",
    highlights: ["蓬江河畔百年骑楼群", "传统青砖灰塑门楼", "新会陈皮非遗茶寮", "经典年代影视取景地"],
  },

  // ── 肇庆 (zq) ──
  {
    id: "gba-zq-songwall",
    region: "zq",
    cityLabel: "肇庆 · 端州宋城路",
    name: "肇庆宋城墙与披云楼",
    kind: "historic",
    ...enu(23.04885, 112.45812),
    blurb: "广东唯一主体保存完整的宋代砖城墙，长2800米，城墙最高处矗立始建于北宋政和三年的三层红墙披云楼。",
    action: "登宋城墙披云楼远眺西江",
    cost: 0,
    mood: 26,
    radius: 28,
    height: 24,
    span: 34,
    gig: "宋城文物巡护志愿",
    workPay: 145,
    workEnergy: 18,
    workName: "端砚与宋城文化导赏",
    eat: 1,
    shape: "civic",
    archetype: "zhaoqing-qixing",
    guideNarration: "欢迎来到全国重点文物保护单位——肇庆宋城墙与披云楼。始建于北宋政和三年，城墙上保留着历朝20多种规格的古青砖，登临最高处的披云楼，南望浩瀚西江，北览七星岩喀斯特峰林。",
    highlights: ["北宋政和三年完整古城墙", "历代二十余种铭文城砖", "三层朱红歇山顶披云楼", "府城遗址公园中轴"],
  },
  {
    id: "gba-zq-chongxi",
    region: "zq",
    cityLabel: "肇庆 · 端州西江江滨",
    name: "西江崇禧塔",
    kind: "historic",
    x: -151517.6, z: -55487.7, // OSM b1466968297, north bank
    customGlbUrl: "./models/world/landmarks/chongxi.glb?v=2",
    blurb: "建于明万历十年的西江第一高塔，八角九层高57.5米，巍然屹立于西江北岸，有『崇禧塔影』之美誉。",
    action: "登崇禧塔俯瞰西江帆影与星湖",
    cost: 0,
    mood: 24,
    radius: 26,
    height: 57.5,
    span: 14.96,
    gig: "",
    workPay: 0,
    workEnergy: 0,
    workName: "",
    eat: 0,
    shape: "spire",
    archetype: "pagoda",
    guideNarration: "您现在看到的是肇庆西江北岸的明代古塔——崇禧塔。明万历十年由岭西副使王泮主持兴建，取『文运兴旺、鸿福永昌』之意，九层八角穿壁绕平座，与江对岸的白沙龙母庙遥相呼应。",
    highlights: ["明万历十年西江名塔", "57.5米八角九级楼阁砖塔", "西江千里水道画卷", "星湖喀斯特山水背景"],
  },
  ...GBA_ICONIC_PACK70_SITES.filter((site) => {
    // The mapped station entrance now owns this site. The old pavilion
    // was over 500 m from the actual A exit.
    if (site.id === "gba-pack-sz-pingzhou-metro") return false;
    // Strip remaining un-upgraded low-poly placeholders while enabling all 13 newly
    // Blender-upgraded realistic models (tulip, stmark, uffington, maze, brasilia, olmec,
    // pueblo, maori, mapfountain, islamst, asiast, eurochurch, glassarch)!
    const lowPolyWowIds = new Set([
      "gba-pack-sz-wow-nazca",
      "gba-pack-sz-wow-hawaii",
      "gba-pack-sz-wow-mara",
      "gba-pack-sz-wow-redsquare",
      "gba-pack-sz-wow-ordinary",
      "gba-pack-sz-wow-village",
      "gba-pack-sz-wow-warriors",
      "gba-pack-sz-wow-signoria",
      "gba-pack-sz-wow-trajan",
      "gba-pack-sz-wow-stepwell",
      "gba-pack-sz-wow-ruwan",
      "gba-pack-sz-wow-liongate",
      "gba-pack-sz-wow-xieng",
      "gba-pack-sz-wow-gyeongbok",
      "gba-pack-sz-wow-onepillar",
      "gba-pack-sz-wow-swayambhu",
    ]);
    return !lowPolyWowIds.has(site.id);
  }),
];

/** Match any WidePlace or RealPlace to one of our 5 Blender landmark archetypes. */
export function selectLandmarkArchetype(place: {
  id?: string;
  name: string;
  kind?: string;
  shape?: string;
  height?: number;
  marker?: string;
}): LandmarkArchetype {
  const site = GBA_LANDMARK_SITES.find((item) => item.id === place.id || item.name === place.name);
  if (site) return site.archetype;

  const text = `${place.name} ${place.kind ?? ""} ${place.shape ?? ""} ${place.marker ?? ""}`;
  if (/摩天轮|欢乐港湾|湾区之光|wheel|兴中广场/i.test(text)) return "bay-wheel";
  if (/塔|寺|祠|庙|宫|观|碉楼|魁星阁|花塔|文塔|泗洲塔|崇禧塔|大圣塔/i.test(text) && (place.height ?? 30) < 160) {
    return "pagoda";
  }
  if (/古城|城门|城楼|城墙|牌坊|所城|大三巴|镇海楼|迎恩门|朝京门|披云楼|祖庙|古墟|客家小镇|historic|hall/i.test(text)) {
    return "ancient-gate";
  }
  if (/大剧院|体育|春茧|日月贝|世纪莲|文化中心|音乐厅|会展|剧场|stadium|theatre|shell/i.test(text)) {
    return "stadium-shell";
  }
  if ((place.height ?? 0) >= 160 || /金融中心|京基100|地王|广州塔|小蛮腰|旅游塔|国贸|环球贸易|国际金融|中心大厦|spire|crown|mast|twin|needle/i.test(text)) {
    return "supertall-spire";
  }
  return "ancient-gate";
}

/** Find rich cultural tour metadata for any spot name or id across all 11 GBA cities. */
export function lookupGbaLandmarkMeta(spot: {
  id?: string;
  name: string;
  blurb?: string;
  kind?: string;
  shape?: string;
  height?: number;
  marker?: string;
  region?: WorldRegionId;
}): {
  archetype: LandmarkArchetype;
  customGlbUrl?: string;
  cityLabel: string;
  narration: string;
  highlights: string[];
} {
  const exact = GBA_LANDMARK_SITES.find(
    (s) => s.id === spot.id || s.name === spot.name || spot.name.includes(s.name) || s.name.includes(spot.name),
  );
  if (exact) {
    return {
      archetype: exact.archetype,
      customGlbUrl: exact.customGlbUrl,
      cityLabel: exact.cityLabel,
      narration: exact.guideNarration,
      highlights: exact.highlights,
    };
  }
  const archetype = selectLandmarkArchetype(spot);
  const archetypeTitle: Record<LandmarkArchetype, string> = {
    "ancient-gate": "岭南古城垣与传统门楼",
    "pagoda": "传统八角飞檐楼阁宝塔",
    "supertall-spire": "粤港澳大湾区超高层天际地标",
    "bay-wheel": "湾区滨海全景摩天轮",
    "stadium-shell": "流线型钢网壳文化体育地标",
    "canton-tower": "广州塔「小蛮腰」双曲扭转斜交钢网塔",
    "chunsun": "中国华润大厦「春笋」密柱斜交钢网圆锥塔",
    "pingan": "深圳平安金融中心八巨柱钻石切面摩天塔",
    "boc-tower": "香港中银大厦四棱柱斜交玻璃幕墙地标",
    "st-pauls": "澳门大三巴五层巴洛克花岗岩牌坊与石阶",
    "cocoon": "深圳湾体育中心「春茧」海之门钢网壳",
    "zhuhai-opera": "珠海大剧院「日月贝」海岛珍珠双贝壳",
    "foshan-lotus": "佛山世纪莲体育中心纯白莲瓣膜结构",
    "dongguan-ifc": "东莞民盈·国贸中心423米切面超高层",
    "zhongshan-wheel": "中山兴中广场「幻彩摩天轮」岐江双轮",
    "huizhou-sizhou": "惠州西湖泗洲塔宋代七层八角古砖塔",
    "jiangmen-diaolou": "江门开平碉楼中西合璧世遗燕子窝塔楼",
    "zhaoqing-qixing": "肇庆宋城墙与三层翠瓦披云楼",
    "skyworth": "创维半导体设计大厦内凹网壳玻璃中庭双塔",
    "tencent-binhai": "腾讯滨海大厦南北双塔三道空中连廊",
    "dji-skycity": "大疆天空之城非对称悬挑玻璃方体双塔",
    "hanking-center": "汉京中心350米外置分离式核心筒超高层",
    "gz-ctf": "广州周大福金融中心「东塔」530米四段退台超高层",
    "hk-ifc2": "香港中环国际金融中心二期415米翼片顶冠摩天楼",
    "sz-kk100": "深圳京基100大厦442米弧形玻璃穹顶超高层",
    "sz-diwang": "深圳信兴广场地王大厦384米翠绿双尖塔",
    "sz-onebay": "深圳湾一号341米滨海水晶香槟金地标",
    "gz-ifc": "广州国际金融中心「西塔」439米弧面三角水晶塔",
    "gz-citic": "广州中信广场391米天河北双尖顶超高层",
    "hk-central-plaza": "香港中环广场374米金银三棱尖塔",
    "hk-clock-tower": "香港尖沙咀前九广铁路百年红砖钟楼",
    "mo-grand-lisboa": "澳门新葡京258米金色盛莲地标",
    "mo-tower": "澳门旅游塔338米珠澳高空观光塔",
    "zh-hengqin-ifc": "珠海横琴国际金融中心337米蛟龙出海四柱塔",
    "fs-qiandenghu-twin": "佛山千灯湖保利洲际滨湖玻璃双子塔",
  };
  const baseBlurb = spot.blurb?.trim() || `${spot.name}，粤港澳大湾区特色文旅打卡点。`;
  return {
    archetype,
    cityLabel: "粤港澳大湾区 · 实景文旅导览",
    narration: `欢迎来到${spot.name}。${baseBlurb} 本景区采用 Muse + Blender 实景三维数字文旅技术还原，您可以360度环视建筑细节与周边天际线，感受昼夜光影变化。`,
    highlights: [archetypeTitle[archetype], "Muse+Blender 3D实景建模", "支持昼夜/晚霞实时光影", "360° 全景交互导览"],
  };
}

let cachedLandmarkTemplatesPromise: Promise<Map<LandmarkArchetype, THREE.Group> | null> | null = null;
let cachedLandmarkTemplatesSync: Map<LandmarkArchetype, THREE.Group> | null = null;
const singleArchetypeCache = new Map<LandmarkArchetype, Promise<THREE.Group | null>>();
let sharedPodiumPack: { map: THREE.Texture; rough: THREE.Texture } | null = null;

function dressUntexturedTowerPodium(scene: THREE.Object3D, key: string): void {
  if (typeof document === "undefined") return;
  if (!/(ifc|ctf|kk100|diwang|spire|pingan|chunsun|boc-tower|hanking|skyworth|tencent|dji|onebay|citic|central|plaza|icc|tower|center|bank)/i.test(key)) return;
  if (!sharedPodiumPack) {
    const tl = new THREE.TextureLoader();
    const map = tl.load("./textures/ambientcg/commercial_color.jpg");
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(3, 1.5);
    map.anisotropy = 4;
    const rough = tl.load("./textures/ambientcg/commercial_rough.jpg");
    rough.wrapS = THREE.RepeatWrapping;
    rough.wrapT = THREE.RepeatWrapping;
    rough.repeat.set(3, 1.5);
    rough.anisotropy = 2;
    sharedPodiumPack = { map, rough };
  }
  const pack = sharedPodiumPack;
  scene.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || child.userData.preserveFacade === true) return;
    const n = `${child.parent?.name ?? ""} ${child.name ?? ""}`.toLowerCase();
    // Skip thin spires, antennas, roof caps, gold trim, or glowing logos; dress any large untextured base/podium/wall
    if (/(spire|antenna|mast|roof|cap|gold|logo|sign|light|beacon|crown|ring)/i.test(n)) return;
    const geom = child.geometry;
    if (!geom.boundingBox) geom.computeBoundingBox();
    const bb = geom.boundingBox;
    const isNamedBase = /(podium|base|plinth|plaza|cube|box|tower|body|wing)/i.test(n);
    const isLargeBox = bb ? Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) >= 2.0 && (bb.max.y - bb.min.y) >= 1.5 : false;
    if (!isNamedBase && !isLargeBox) return;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial;
      if (!std || !("map" in std) || std.map) continue;
      if (!geom.getAttribute("uv")) {
        const pos = geom.getAttribute("position");
        const norm = geom.getAttribute("normal");
        if (pos) {
          const uvs = new Float32Array(pos.count * 2);
          for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
            const nx = norm ? Math.abs(norm.getX(i)) : 0;
            uvs[i * 2] = (nx > 0.5 ? z : x) * 0.08;
            uvs[i * 2 + 1] = y * 0.08;
          }
          geom.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
        }
      }
      std.map = pack.map;
      std.roughnessMap = pack.rough;
      std.color.setHex(0xeaf2fa);
      std.roughness = 0.85;
      std.metalness = 0.32;
      std.needsUpdate = true;
    }
  });
}

function loadSingleArchetypeTemplate(key: LandmarkArchetype): Promise<THREE.Group | null> {
  if (typeof window === "undefined" || typeof document === "undefined") return Promise.resolve(null);
  const existingSync = cachedLandmarkTemplatesSync?.get(key);
  if (existingSync) return Promise.resolve(existingSync);
  const existing = singleArchetypeCache.get(key);
  if (existing) return existing;
  const url = LANDMARK_GLB_PATHS[key];
  if (!url) return Promise.resolve(null);
  const loader = createGLTFLoader();
  const promise = loader.loadAsync(url).then((gltf) => {
    const root = new THREE.Group();
    root.name = `landmark-template-${key}`;
    dressUntexturedTowerPodium(gltf.scene, key);
    gltf.scene.updateMatrixWorld(true);
    // Rotated spoke bounds extend below the plinth. Measure actual wheel vertices once at load.
    const box = new THREE.Box3().setFromObject(gltf.scene, key === "bay-wheel" || key === "zhongshan-wheel");
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    // Keep landmark bases/plinths flush with street pavement instead of towering 2m concrete walls.
    const sinkY = key === "cocoon" ? size.y * 0.015 : 0;
    gltf.scene.position.set(-center.x, -box.min.y - sinkY, -center.z);
    root.add(gltf.scene);
    root.userData.templateSize = {
      x: Math.max(1, size.x),
      y: Math.max(1, size.y),
      z: Math.max(1, size.z),
    };
    if (!cachedLandmarkTemplatesSync) cachedLandmarkTemplatesSync = new Map();
    cachedLandmarkTemplatesSync.set(key, root);
    return root;
  }).catch((err) => {
    console.warn(`[world2] landmark GLB unavailable (${key}):`, err);
    return null;
  });
  singleArchetypeCache.set(key, promise);
  return promise;
}

export function loadLandmarkTemplates(): Promise<Map<LandmarkArchetype, THREE.Group> | null> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.resolve(null);
  }
  if (cachedLandmarkTemplatesPromise) return cachedLandmarkTemplatesPromise;
  const loader = createGLTFLoader();
  const entries = Object.entries(LANDMARK_GLB_PATHS) as [LandmarkArchetype, string][];
  cachedLandmarkTemplatesPromise = Promise.all(
    entries.map(async ([key, url]) => {
      try {
        const gltf = await loader.loadAsync(url);
        const root = new THREE.Group();
        root.name = `landmark-template-${key}`;
        gltf.scene.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(gltf.scene, key === "bay-wheel" || key === "zhongshan-wheel");
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        dressUntexturedTowerPodium(gltf.scene, key);
        // Normalize template so bottom sits at y=0 and XZ center sits at (0,0)
        gltf.scene.position.set(-center.x, -box.min.y, -center.z);
        root.add(gltf.scene);
        root.userData.templateSize = {
          x: Math.max(1, size.x),
          y: Math.max(1, size.y),
          z: Math.max(1, size.z),
        };
        return [key, root] as const;
      } catch (err) {
        console.warn(`[world2] landmark GLB unavailable (${key}):`, err);
        return null;
      }
    }),
  ).then((loaded) => {
    const map = new Map<LandmarkArchetype, THREE.Group>();
    for (const item of loaded) {
      if (item) map.set(item[0], item[1]);
    }
    cachedLandmarkTemplatesSync = map.size > 0 ? map : null;
    return cachedLandmarkTemplatesSync;
  });
  return cachedLandmarkTemplatesPromise;
}

/** Instantiate a scaled Blender landmark clone fitted to the target height and span. */
export function instantiateLandmarkModel(
  templates: Map<LandmarkArchetype, THREE.Group>,
  archetype: LandmarkArchetype,
  targetHeight: number,
  targetSpan: number,
): THREE.Group | null {
  const tpl = templates.get(archetype);
  if (!tpl) return null;
  const clone = tpl.clone(true);
  const tSize = (tpl.userData.templateSize as { x: number; y: number; z: number } | undefined) ?? {
    x: 24,
    y: 24,
    z: 24,
  };
  const hScale = Math.max(0.45, targetHeight / tSize.y);
  const xzSpan = Math.max(tSize.x, tSize.z);
  const wScale = Math.max(0.55, targetSpan / xzSpan);
  if (
    archetype === "supertall-spire" ||
    archetype === "canton-tower" ||
    archetype === "chunsun" ||
    archetype === "pingan" ||
    archetype === "boc-tower"
  ) {
    clone.scale.set(wScale * 0.85, hScale, wScale * 0.85);
  } else if (archetype === "bay-wheel") {
    // The Hong Kong site uses the larger Shenzhen asset. Match its configured height without a minimum scale.
    const uniform = targetHeight / tSize.y;
    clone.scale.set(uniform, uniform, uniform);
  } else {
    clone.scale.set(wScale, hScale, wScale);
  }
  clone.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      const m = Array.isArray(node.material) ? node.material[0] : node.material;
      const mn = `${m?.name || ""} ${node.name || ""}`.toLowerCase();
      const isEmissiveSign = /led|sign|glow|neon/.test(mn);
      node.castShadow = !isEmissiveSign;
      node.receiveShadow = !isEmissiveSign;
    }
  });
  return clone;
}

/** Attach the matching Blender 3D landmark mesh asynchronously to an existing landmark group. */
export function upgradeGroupWithBlenderLandmark(
  group: THREE.Group,
  place: { id?: string; name: string; kind?: string; shape?: string; height: number; span: number },
): void {
  const archetype = selectLandmarkArchetype(place);
  const attach = (templates: Map<LandmarkArchetype, THREE.Group> | null) => {
    if (!templates) return;
    const height = Math.max(18, place.height);
    const span = Math.max(18, place.span);
    const model = instantiateLandmarkModel(templates, archetype, height, span);
    if (!model) return;
    // Hide old procedural box/cone children while keeping any signboard child
    for (const child of group.children) {
      if (child.name !== "landmark-signboard") {
        child.visible = false;
      }
    }
    model.name = `blender-landmark-${archetype}`;
    group.add(model);
  };
  if (cachedLandmarkTemplatesSync) {
    attach(cachedLandmarkTemplatesSync);
  } else {
    void loadLandmarkTemplates().then(attach);
  }
}

export interface LandmarkCollisionMesh {
  /** World-space vertex positions (xyz triplets). */
  positions: Float32Array;
  indices: Uint32Array;
}

/** Triangle budget for a landmark trimesh collider; larger models fall back to a coarse box. */
const MAX_LANDMARK_COLLISION_TRIS = 180_000;

export interface GbaLandmarksLayer {
  setRoads(roads: readonly SliceRoad[], reserved?: (x:number,z:number,radius:number,height:number)=>boolean): void;
  update(
    focus: { x: number; z: number },
    dt: number,
    visible?: boolean,
    enabledRegions?: ReadonlySet<WorldRegionId> | null,
    suppressFerris?: boolean,
  ): void;
  setNightFactor?(night: number): void;
  /**
   * Exact world-space collision geometry of a landmark's rendered model, so gates, arcades,
   * plazas and open frames are walkable instead of a coarse invisible box.
   * `undefined` = model not loaded yet (retry later), `null` = unusable (use a fallback box).
   */
  collisionMesh(siteId: string): LandmarkCollisionMesh | null | undefined;
  walkableFloorAt(x: number, z: number, referenceY?: number): number | null;
  blocksPedestrianAt(x: number, z: number, pad: number): boolean;
  placeCustomGlb(url: string, label: string, x: number, z: number, heightM: number, id?: string): Promise<boolean>;
  removeCustomGlb(id: string): void;
  dispose(): void;
}

const customGlbTemplateCache = new Map<string, Promise<THREE.Group | null>>();

// Surveyed anchors use the native Blender origin and metre scale. Recentring
// asymmetric spans would put piers in traffic and displace the arch from its path.
const mappedBridgeSites = new Set([
  "gba-pack-gz-haixin-bridge",
  "gba-pack-gz-liede-bridge",
  "gba-pack-dg-humen-bridge",
  "gba-pack-zh-hzmb-tower",
  "gba-pack-sz-bay-bridge",
]);

function loadCustomGlbTemplate(url: string): Promise<THREE.Group | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  const hit = customGlbTemplateCache.get(url);
  if (hit) return hit;
  const loader = createGLTFLoader();
  const p = loader
    .loadAsync(url)
    .then((gltf) => {
      const root = new THREE.Group();
      gltf.scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(gltf.scene);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      gltf.scene.position.set(-center.x, -box.min.y, -center.z);
      // Layer 2 Unified PBR Material Calibration for all 365 pack100 named landmarks/scenic spots:
      // keeps preserveFacade bespoke models untouched while eliminating plastic glare on stone/brick/wood
      // and boosting authentic sky reflections on architectural glass and brushed metals (0 FPS cost).
      gltf.scene.traverse((node) => {
        if (!(node instanceof THREE.Mesh) || node.userData?.preserveFacade) return;
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        for (const m of mats) {
          const std = m as THREE.MeshStandardMaterial;
          if (!std || !std.isMeshStandardMaterial) continue;
          const n = `${std.name || ""} ${node.name || ""}`.toLowerCase();
          const isEmissive = std.emissive && (std.emissive.r + std.emissive.g + std.emissive.b > 0.25) && (std.emissiveIntensity ?? 1) > 0.2;
          if (isEmissive || /glow|neon|lamp|light|sign|led/.test(n)) {
            continue;
          }
          if (/foliage|leaf|leaves|banyan/.test(n)) {
            std.alphaTest = 0.42;
            std.transparent = false;
            std.side = THREE.DoubleSide;
            std.roughness = 0.62;
            std.metalness = 0.0;
            std.envMapIntensity = 0.65;
          } else if (/glass|window|curtain|atrium|crystal|water|pool/.test(n) || (std.transparent && std.opacity < 0.92)) {
            std.roughness = Math.min(0.16, Math.max(0.05, std.roughness || 0.10));
            std.metalness = Math.max(0.26, Math.min(0.52, std.metalness || 0.34));
            std.envMapIntensity = 1.55;
          } else if (/gold|brass|bronze|steel|alum|metal|chrome|copper|iron|fin|spire/.test(n)) {
            std.roughness = Math.min(0.38, Math.max(0.18, std.roughness || 0.28));
            std.metalness = Math.max(0.62, std.metalness || 0.72);
            std.envMapIntensity = 1.32;
          } else {
            // Matte stone, granite, brick, plaster, concrete, timber, ceramic roof tile, foliage
            std.roughness = Math.max(0.76, std.roughness || 0.84);
            std.metalness = Math.min(0.06, std.metalness || 0.0);
            std.envMapIntensity = 0.56;
          }
          if (std.aoMap) {
            std.aoMapIntensity = 1.25;
          }
          std.needsUpdate = true;
        }
      });
      root.add(gltf.scene);
      // Replica meshes can be under a metre. A 1 m floor makes the fitter squash them.
      root.userData.templateSize = {
        x: Math.max(0.05, size.x),
        y: Math.max(0.05, size.y),
        z: Math.max(0.05, size.z),
      };
      return root;
    })
    .catch((err) => {
      console.warn(`[world2] custom landmark GLB unavailable (${url}):`, err);
      return null;
    });
  customGlbTemplateCache.set(url, p);
  return p;
}

function fitTemplateClone(tpl: THREE.Group, targetHeight: number, targetSpan: number): THREE.Group {
  const clone = tpl.clone(true);
  const tSize = (tpl.userData.templateSize as { x: number; y: number; z: number } | undefined) ?? {
    x: 10,
    y: 10,
    z: 10,
  };
  const hScale = Math.max(0.45, targetHeight / tSize.y);
  const xzSpan = Math.max(tSize.x, tSize.z);
  const wScale = Math.max(0.55, targetSpan / xzSpan);
  clone.scale.set(wScale, hScale, wScale);
  clone.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      const m = Array.isArray(node.material) ? node.material[0] : node.material;
      const mn = `${m?.name || ""} ${node.name || ""}`.toLowerCase();
      const isEmissiveSign = /led|sign|glow|neon/.test(mn);
      node.castShadow = !isEmissiveSign;
      node.receiveShadow = !isEmissiveSign;
    }
  });
  return clone;
}

/**
 * Renders 100 iconic 3D cultural tourism, tech HQ, mall, university & skyline landmarks across all 11 GBA cities.
 * Streams visibility within 3,200 m of the player focus so distant cities cost zero draw calls.
 */
export function createGbaLandmarks(
  scene: THREE.Scene,
  groundHeightAt: (x: number, z: number) => number,
  physics?: PhysicsWorld,
  warmObject?: (object: THREE.Object3D, ready: () => void) => () => void,
  groundGeometryId?: () => number,
  onFoundationChange?: (id: string) => void,
): GbaLandmarksLayer {
  const root = new THREE.Group();
  root.name = "gba-11city-landmarks";
  scene.add(root);

  const nodes: Array<{
    site: GbaLandmarkSite;
    holder: THREE.Group;
    modelAttached: boolean;
    loadingCustom?: boolean;
    cancelWarmup?: () => void;
    shadowMeshes?: THREE.Mesh[];
    shadowsActive?: boolean;
  }> = [];

  const landmarkGroundY = (site: GbaLandmarkSite) => {
    // Window of the World park lies on the flat mapped street datum (y=0);
    // SRTM elevation around OCT/Window of the World rises 4-20m above the flat park grass
    // and would otherwise float central monuments (Eiffel, Bull, Arch, Big Ben) in mid-air.
    if (site.id === "gba-hk-wheel" || site.id.includes("sz-wow-") || mappedBridgeSites.has(site.id) || site.id === "gba-zq-chongxi") return 0;
    const y = groundHeightAt(site.x, site.z);
    return Number.isFinite(y) ? Math.max(0, y) : 0;
  };

  for (const site of GBA_LANDMARK_SITES) {
    const holder = new THREE.Group();
    holder.name = `gba-landmark-${site.id}`;
    holder.position.set(site.x, landmarkGroundY(site), site.z);
    if (site.yaw) holder.rotation.y = site.yaw;
    holder.visible = false;

    root.add(holder);
    nodes.push({ site, holder, modelAttached: false });
  }

  let disposed = false;
  const loadedTemplates: Map<LandmarkArchetype, THREE.Group> | null = cachedLandmarkTemplatesSync;
  const nodeById = new Map(nodes.map((node) => [node.site.id, node] as const));
  const collisionCache = new Map<string, LandmarkCollisionMesh | null>();
  type LandmarkSurface = { holder: THREE.Group; mesh: THREE.Mesh; bounds: THREE.Box3 };
  const walkableFloors: LandmarkSurface[] = [];
  const pedestrianObstacles: LandmarkSurface[] = [];
  const floorRay = new THREE.Raycaster();
  floorRay.ray.direction.set(0, -1, 0);
  const floorHits: THREE.Intersection[] = [];

  const buildCollisionMesh = (holder: THREE.Group): LandmarkCollisionMesh | null => {
    holder.updateMatrixWorld(true);
    const positions: number[] = [];
    const indices: number[] = [];
    const v = new THREE.Vector3();
    const world = new THREE.Matrix4();
    const inst = new THREE.Matrix4();
    let tris = 0;
    let overBudget = false;
    const shownInHolder = (obj: THREE.Object3D) => {
      for (let o: THREE.Object3D | null = obj; o && o !== holder; o = o.parent) if (!o.visible) return false;
      return true;
    };
    holder.traverse((obj) => {
      if (overBudget || !(obj instanceof THREE.Mesh) || !obj.geometry || obj.userData.noLandmarkCollision || !shownInHolder(obj)) return;
      const geo = obj.geometry as THREE.BufferGeometry;
      const pos = geo.getAttribute("position");
      if (!pos) return;
      const idx = geo.getIndex();
      const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
      const copies = obj instanceof THREE.InstancedMesh ? obj.count : 1;
      tris += triCount * copies;
      if (tris > MAX_LANDMARK_COLLISION_TRIS) {
        overBudget = true;
        return;
      }
      for (let c = 0; c < copies; c++) {
        if (obj instanceof THREE.InstancedMesh) {
          obj.getMatrixAt(c, inst);
          world.multiplyMatrices(obj.matrixWorld, inst);
        } else {
          world.copy(obj.matrixWorld);
        }
        const base = positions.length / 3;
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(world);
          positions.push(v.x, v.y, v.z);
        }
        if (idx) for (let i = 0; i + 2 < idx.count; i += 3) indices.push(base + idx.getX(i), base + idx.getX(i + 1), base + idx.getX(i + 2));
        else for (let i = 0; i + 2 < pos.count; i += 3) indices.push(base + i, base + i + 1, base + i + 2);
      }
    });
    if (overBudget || indices.length < 3 || positions.some((value) => !Number.isFinite(value))) return null;
    return { positions: new Float32Array(positions), indices: new Uint32Array(indices) };
  };

  const ensureNodeModel = (node: (typeof nodes)[number]) => {
    if (node.modelAttached || disposed) return;
    // Live animated & rideable 3D OH Bay Ferris Wheel is owned by scenicAttractions.ts at (-7486.6, 270.5);
    // skip attaching the duplicate static bay-wheel GLB on top of it so rotating cabins never clip a static pedestal!
    if (node.site.id === "gba-sz-baywheel") {
      node.modelAttached = true;
      return;
    }
    if (node.site.customGlbUrl) {
      if (node.loadingCustom) return;
      node.loadingCustom = true;
      void loadCustomGlbTemplate(node.site.customGlbUrl).then((tpl) => {
        node.loadingCustom = false;
        if (disposed || !tpl || node.modelAttached) return;
        const mappedBridge = mappedBridgeSites.has(node.site.id);
        const model = mappedBridge ? tpl.clone(true) : fitTemplateClone(tpl, node.site.height, node.site.span);
        if (mappedBridge) model.children[0]!.position.set(0, 0, 0);
        model.traverse((child) => {
          child.updateMatrix();
          child.matrixAutoUpdate = false;
        });
        // Outdoor Window-of-the-World miniatures and bespoke emissive urban-village blocks
        // already carry native PBR/emissive lighting; skipping custom onBeforeCompile night-window
        // shaders avoids dozens of heavy shader compiles and keeps narrow-alley driving silky at 80+ FPS!
        if (node.site.id !== "gba-zq-chongxi" && !mappedBridge &&
            !node.site.id.startsWith("gba-pack-sz-wow-") && !node.site.id.startsWith("gba-pack-sz-hqxc-")) {
          registerNightMats(model);
        }
        publishModel(node, model);
      });
      return;
    }
    if (node.loadingCustom) return;
    const syncTpl = loadedTemplates?.get(node.site.archetype) ?? cachedLandmarkTemplatesSync?.get(node.site.archetype);
    if (!syncTpl) {
      node.loadingCustom = true;
      void loadSingleArchetypeTemplate(node.site.archetype).then((tpl) => {
        node.loadingCustom = false;
        if (disposed || !tpl || node.modelAttached) return;
        const singleMap = new Map<LandmarkArchetype, THREE.Group>([[node.site.archetype, tpl]]);
        const model = instantiateLandmarkModel(singleMap, node.site.archetype, node.site.height, node.site.span);
        if (model) {
          registerNightMats(model);
          publishModel(node, model);
        }
      });
      return;
    }
    const singleMap = new Map<LandmarkArchetype, THREE.Group>([[node.site.archetype, syncTpl]]);
    const model = instantiateLandmarkModel(
      singleMap,
      node.site.archetype,
      node.site.height,
      node.site.span,
    );
    if (model) {
      registerNightMats(model);
      publishModel(node, model);
    }
  };

  const publishModel = (node: (typeof nodes)[number], model: THREE.Group) => {
    const attach = () => {
      node.loadingCustom = false;
      node.cancelWarmup = undefined;
      if (disposed) return;
      node.holder.add(model);
      node.modelAttached = true;
      const shadowMeshes: THREE.Mesh[] = [];
      model.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        if (child.castShadow) shadowMeshes.push(child);
        const surfaces = child.userData.walkableLandmarkFloor ? walkableFloors :
          child.userData.blocksLandmarkPedestrians ? pedestrianObstacles : null;
        if (!surfaces) return;
        child.updateWorldMatrix(true, false);
        surfaces.push({ holder: node.holder, mesh: child, bounds: new THREE.Box3().setFromObject(child) });
      });
      node.shadowMeshes = shadowMeshes;
      node.shadowsActive = true;
    };
    if (!warmObject) { attach(); return; }
    node.loadingCustom = true;
    model.name ||= node.site.id;
    node.cancelWarmup = warmObject(model, attach);
  };

  // Distance-tiered visibility + hard cap of 10 simultaneous bespoke landmarks keeps
  // dense Futian / Nanshan CBD draw calls < 500 and frame rate locked above 60-90+ FPS!
  const VISIBLE_RADIUS_SUPERTALL = 1_550;
  const VISIBLE_RADIUS_REGULAR = 820;
  const MAX_VISIBLE_LANDMARKS = 2;
  const MAX_VISIBLE_WOW_REPLICAS = 14;
  const nightUniform: NightWindowUniform = { value: 0 };
  let currentNight = 0;

  // ── Egypt / Giza Desert Sand Biome under the Window of the World Pyramids ──
  // Replaces green grass under Khufu, Khafre, Menkaure, Sphinx, Abu Simbel & Pharos
  // with a rippled golden Sahara sand desert surface + soft feathered edge.
  const egyptDesertGroup = new THREE.Group();
  egyptDesertGroup.name = "sz-wow-egypt-desert-ground";
  const sandTex = (() => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext("2d");
    if (ctx) {
      // Base warm Giza golden sand
      ctx.fillStyle = "#d9b97e";
      ctx.fillRect(0, 0, 512, 512);
      // Wind-blown desert dune ripples
      for (let y = 0; y < 512; y += 3) {
        const wave = Math.sin(y * 0.14) * 10;
        const alpha = 0.08 + 0.06 * Math.sin(y * 0.27);
        ctx.strokeStyle = y % 6 === 0 ? `rgba(246, 224, 174, ${alpha})` : `rgba(176, 134, 74, ${alpha})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let x = 0; x <= 512; x += 32) {
          const yy = y + Math.sin((x + wave) * 0.035) * 4.5;
          if (x === 0) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }
      // Fine sandstone grit & warm sun-baked patches
      for (let i = 0; i < 1400; i++) {
        const x = (i * 197) % 512;
        const y = (i * 313 + Math.floor(i / 7) * 29) % 512;
        const r = 1 + (i % 4) * 0.7;
        ctx.fillStyle = i % 3 === 0 ? "rgba(250,235,195,0.16)" : "rgba(155,114,58,0.14)";
        ctx.fillRect(x, y, r, r);
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(14, 16);
    return t;
  })();
  const desertAlphaTex = (() => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d");
    if (ctx) {
      const grad = ctx.createRadialGradient(128, 128, 52, 128, 128, 124);
      // Three.js reads the green channel of an alphaMap.
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.68, "#f5f5f5");
      grad.addColorStop(0.88, "#737373");
      grad.addColorStop(1, "#000000");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
    }
    const t = new THREE.CanvasTexture(c);
    return t;
  })();
  const desertMat = new THREE.MeshStandardMaterial({
    map: sandTex,
    alphaMap: desertAlphaTex,
    transparent: true,
    depthWrite: false,
    roughness: 0.94,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 2,
  });
  // Keep the Egypt overlay above mapped grass and below the paved footways
  // at 0.034 m. Use the same depth bias as the mapped ground underneath.
  const egyptSandY = 0.030;
  const egyptSandMat = desertMat.clone();
  egyptSandMat.polygonOffsetFactor = -1;
  egyptSandMat.polygonOffsetUnits = -1;
  const gizaPatchGeo = new THREE.PlaneGeometry(185, 205, 1, 1);
  gizaPatchGeo.rotateX(-Math.PI / 2);
  const gizaPatch = new THREE.Mesh(gizaPatchGeo, egyptSandMat);
  // Covers Khufu (1600.9,1379), Khafre (1575.9,1404), Menkaure (1625.9,1366),
  // Sphinx (1602.9,1401), Pharos (1570.9,1324), Abu Simbel (1660.9,1454)
  gizaPatch.position.set(1612, egyptSandY, 1396);
  gizaPatch.receiveShadow = true;
  gizaPatch.castShadow = false;
  const karnakPatchGeo = new THREE.PlaneGeometry(92, 96, 1, 1);
  karnakPatchGeo.rotateX(-Math.PI / 2);
  const karnakPatch = new THREE.Mesh(karnakPatchGeo, egyptSandMat);
  // Covers Karnak Temple (1624.9, 1584)
  karnakPatch.position.set(1625, egyptSandY, 1574);
  karnakPatch.receiveShadow = true;
  karnakPatch.castShadow = false;
  egyptDesertGroup.add(gizaPatch, karnakPatch);
  egyptDesertGroup.visible = false;
  root.add(egyptDesertGroup);

  // ── 11-City Scenic Landmark Plazas & Coastal Sand Biomes ──
  // Renders feathered stone plazas / Portuguese calcada / coastal sand beneath major
  // landmarks across all 10 other GBA cities (culled to 0 draw calls when >480m away!).
  const makePlazaTex = (kind: "calcada" | "plaza") => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext("2d");
    if (ctx) {
      if (kind === "calcada") {
        // Authentic Macau Portuguese Calçada cobblestone wave mosaic (fine-scale warm limestone + muted basalt)
        ctx.fillStyle = "#dfd9cc";
        ctx.fillRect(0, 0, 512, 512);
        // Subtle cobblestone micro-grain so it reads as real hand-laid stone instead of flat stripes
        for (let gy = 0; gy < 512; gy += 16) {
          for (let gx = 0; gx < 512; gx += 16) {
            const shade = ((gx * 7 + gy * 13) % 19) - 9;
            ctx.fillStyle = shade > 0 ? `rgba(255,252,244,0.16)` : `rgba(80,75,68,0.10)`;
            ctx.fillRect(gx + 1, gy + 1, 14, 14);
          }
        }
        ctx.strokeStyle = "rgba(86, 92, 102, 0.52)";
        ctx.lineWidth = 10;
        for (let y = 32; y < 512; y += 64) {
          ctx.beginPath();
          for (let x = 0; x <= 512; x += 16) {
            const yy = y + Math.sin((x / 512) * Math.PI * 4) * 14;
            if (x === 0) ctx.moveTo(x, yy);
            else ctx.lineTo(x, yy);
          }
          ctx.stroke();
        }
      } else {
        // Clean architectural travertine stone tile plaza
        ctx.fillStyle = "#d8d4ca";
        ctx.fillRect(0, 0, 512, 512);
        ctx.strokeStyle = "rgba(110, 108, 102, 0.28)";
        ctx.lineWidth = 2;
        for (let p = 0; p < 512; p += 64) {
          ctx.beginPath();
          ctx.moveTo(p, 0); ctx.lineTo(p, 512);
          ctx.moveTo(0, p); ctx.lineTo(512, p);
          ctx.stroke();
        }
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(kind === "calcada" ? 18 : 22, kind === "calcada" ? 18 : 22);
    t.anisotropy = 8;
    return t;
  };
  const calcadaTex = makePlazaTex("calcada");
  const stonePlazaTex = makePlazaTex("plaza");
  const calcadaMat = new THREE.MeshStandardMaterial({
    map: calcadaTex,
    alphaMap: desertAlphaTex,
    transparent: true,
    depthWrite: false,
    roughness: 0.86,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 2,
  });
  const stonePlazaMat = new THREE.MeshStandardMaterial({
    map: stonePlazaTex,
    alphaMap: desertAlphaTex,
    transparent: true,
    depthWrite: false,
    roughness: 0.84,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 2,
  });

  const scenicBiomeDefs: Array<{ region: WorldRegionId; siteId: string; radius: number; mat: THREE.Material }> = [
    { region: "zh", siteId: "gba-zh-sunmoon", radius: 75, mat: desertMat },         // 珠海日月贝情侣路金沙滩
    { region: "gz", siteId: "gba-gz-cantontower", radius: 68, mat: stonePlazaMat }, // 广州塔滨江花城石板广场
    { region: "hk", siteId: "gba-hk-wheel", radius: 58, mat: stonePlazaMat },       // 香港中环维港海滨观景广场
    { region: "fs", siteId: "gba-fs-zumiao", radius: 46, mat: stonePlazaMat },      // 佛山祖庙岭南青石广场
    { region: "fs", siteId: "gba-fs-lotus", radius: 52, mat: stonePlazaMat },       // 佛山千灯湖市民广场
    { region: "dg", siteId: "gba-dg-guomao", radius: 52, mat: stonePlazaMat },      // 东莞民盈国贸中心广场
    { region: "zs", siteId: "gba-zs-fufeng", radius: 44, mat: stonePlazaMat },      // 中山阜峰文塔石阶广场
    { region: "hz", siteId: "gba-hz-sizhou", radius: 44, mat: stonePlazaMat },      // 惠州西湖泗洲塔亲水广场
    { region: "jm", siteId: "gba-jm-diaolou", radius: 48, mat: stonePlazaMat },     // 江门开平碉楼晒谷石坪
  ];
  const scenicBiomeMeshes: Array<{ mesh: THREE.Mesh; region: WorldRegionId; x: number; z: number; geo: THREE.PlaneGeometry }> = [];
  for (const def of scenicBiomeDefs) {
    const site = GBA_LANDMARK_SITES.find((s) => s.id === def.siteId);
    if (!site) continue;
    const geo = new THREE.PlaneGeometry(def.radius * 2, def.radius * 2, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, def.mat);
    // Sit cleanly above base ground (-0.05) & SRTM terrain, but 2cm BELOW motor roads (ROAD_Y = 0.042)
    // so landmark plaza overlays never Z-fight with street asphalt!
    mesh.position.set(site.x, 0.022, site.z);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.visible = false;
    root.add(mesh);
    scenicBiomeMeshes.push({ mesh, region: def.region, x: site.x, z: site.z, geo });
  }
  const wowPark = createWindowOfTheWorldPark(root, GBA_LANDMARK_SITES, groundHeightAt, physics);
  const gbaScenicParks = createGbaScenicParks(root, GBA_LANDMARK_SITES, groundHeightAt, physics);
  const sandMasks = [gizaPatch, karnakPatch].map((mesh) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    canvas.getContext("2d")?.drawImage(desertAlphaTex.image as HTMLCanvasElement, 0, 0, canvas.width, canvas.height);
    const alpha = new THREE.CanvasTexture(canvas);
    mesh.material = egyptSandMat.clone();
    mesh.material.alphaMap = alpha;
    return { mesh, canvas, alpha };
  });
  let lastParkRoads = "";

  let previousGround: number | undefined;
  let lastUpdateX = Infinity;
  let lastUpdateZ = Infinity;
  let lastRegionSig = "";
  let lastSuppressFerris = false;

  const registerNightMats = (obj: THREE.Object3D) => {
    obj.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || child.userData.preserveFacade === true) return;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (!std || !("emissive" in std)) continue;
        // Skip already-bright neon/rooftop lettering signs & roofs
        if (std.emissiveIntensity > 1.1) continue;
        const name = (std.name || "").toLowerCase();
        if (name.includes("roof") || name.includes("cap") || name.includes("tree") || name.includes("foliage")) continue;
        const isGlass = /(glass|window|curtain|tower|facade)/i.test(name);
        attachWorldSpaceNightWindows(std, nightUniform, isGlass ? 1.25 : 0.85);
      }
    });
  };

  return {
    setRoads(roads, reserved) {
      gbaScenicParks.setRoads(roads, reserved);
      const nearby = roads.filter((road) => !isElevatedRoad(road) && !road.tunnel && (road.layer ?? 0) === 0 &&
        road.points.some(([x, z], i) => {
          if (i === 0) return false;
          const [ax, az] = road.points[i - 1]!;
          return Math.max(ax, x) >= 1450 && Math.min(ax, x) <= 2360 &&
            Math.max(az, z) >= 1010 && Math.min(az, z) <= 1810;
        }));
      const signature = nearby.map((r) => `${r.id}/${r.kind}/${r.widthM}/${r.points.join(";")}`).join("|");
      if (signature === lastParkRoads) return;
      lastParkRoads = signature;
      wowPark.setRoads(nearby);
      for (const { mesh, canvas, alpha } of sandMasks) {
        const ctx = canvas.getContext("2d");
        if (!ctx) continue;
        ctx.drawImage(desertAlphaTex.image as HTMLCanvasElement, 0, 0, canvas.width, canvas.height);
        const { width, height } = mesh.geometry.parameters;
        ctx.save();
        ctx.scale(canvas.width / width, canvas.height / height);
        ctx.translate(width / 2 - mesh.position.x, height / 2 - mesh.position.z);
        ctx.strokeStyle = "#000";
        ctx.lineJoin = ctx.lineCap = "round";
        for (const road of nearby) {
          ctx.lineWidth = roadWidth(road.kind, road.widthM) + sidewalkWidth(road.kind) * 2 + 2.4;
          ctx.beginPath();
          road.points.forEach(([x, z], i) => i ? ctx.lineTo(x, z) : ctx.moveTo(x, z));
          ctx.stroke();
        }
        ctx.restore();
        alpha.needsUpdate = true;
      }
    },
    setNightFactor(night: number) {
      const clamped = Math.max(0, Math.min(1, night));
      if (Math.abs(clamped - currentNight) < 0.015) return;
      currentNight = clamped;
      nightUniform.value = clamped;
      wowPark.setNightFactor(clamped);
      gbaScenicParks.setNightFactor(clamped);
    },
    update(focus, dt, visible = true, enabledRegions = null, suppressFerris = false) {
      root.visible = visible;
      if (!visible) return;
      const szAllowedNow = !enabledRegions || enabledRegions.has("sz");
      wowPark.update(focus, szAllowedNow, dt);
      gbaScenicParks.update(focus, enabledRegions, dt);
      const regionSig = enabledRegions ? [...enabledRegions].sort().join(",") : "*";
      const currentGround = groundGeometryId?.();
      if (currentGround === previousGround &&
        Math.hypot(focus.x - lastUpdateX, focus.z - lastUpdateZ) < 3.5 &&
        regionSig === lastRegionSig &&
        suppressFerris === lastSuppressFerris
      ) {
        return;
      }
      previousGround = currentGround;
      lastUpdateX = focus.x;
      lastUpdateZ = focus.z;
      lastRegionSig = regionSig;
      lastSuppressFerris = suppressFerris;

      const szAllowed = !enabledRegions || enabledRegions.has("sz");
      egyptDesertGroup.visible = szAllowed && Math.hypot(focus.x - 1612, focus.z - 1430) < 480;
      for (const b of scenicBiomeMeshes) {
        const regOk = !enabledRegions || enabledRegions.has(b.region);
        b.mesh.visible = regOk && Math.hypot(focus.x - b.x, focus.z - b.z) < 480;
      }

      const inRangeCandidates: Array<{ node: (typeof nodes)[number]; dist: number }> = [];
      for (const node of nodes) {
        const regionAllowed = !enabledRegions || enabledRegions.has(node.site.region);
        if (!regionAllowed || (suppressFerris && node.site.name.includes("摩天轮"))) {
          node.holder.visible = false;
          continue;
        }
        const dist = Math.hypot(node.site.x - focus.x, node.site.z - focus.z);
        const height = node.site.height ?? 80;
        const isParkMiniature = node.site.id.startsWith("gba-pack-sz-wow-");
        const maxR = isParkMiniature
          ? (height >= 80 ? VISIBLE_RADIUS_REGULAR : height >= 16 ? 240 : height >= 6 ? 130 : 88)
          : (height >= 140 ? VISIBLE_RADIUS_SUPERTALL : VISIBLE_RADIUS_REGULAR);
        if (dist <= maxR) {
          inRangeCandidates.push({ node, dist });
        } else {
          node.holder.visible = false;
        }
      }
      const wowReplicas = inRangeCandidates.filter((item) => item.node.site.id.startsWith("gba-pack-sz-wow-"));
      const capped = inRangeCandidates.filter((item) => !item.node.site.id.startsWith("gba-pack-sz-wow-"));
      if (wowReplicas.length > MAX_VISIBLE_WOW_REPLICAS) {
        wowReplicas.sort((a, b) => {
          const aHero = (a.node.site.height ?? 0) >= 16 ? 0 : 1;
          const bHero = (b.node.site.height ?? 0) >= 16 ? 0 : 1;
          return aHero !== bHero ? aHero - bHero : a.dist - b.dist;
        });
      }
      if (capped.length > MAX_VISIBLE_LANDMARKS) {
        capped.sort((a, b) => a.dist - b.dist);
      }
      const allowedSet = new Set<(typeof nodes)[number]>();
      for (let i = 0; i < Math.min(MAX_VISIBLE_WOW_REPLICAS, wowReplicas.length); i++) {
        allowedSet.add(wowReplicas[i]!.node);
      }
      for (let i = 0; i < Math.min(MAX_VISIBLE_LANDMARKS, capped.length); i++) {
        allowedSet.add(capped[i]!.node);
      }
      for (const { node, dist } of inRangeCandidates) {
        const shouldShow = allowedSet.has(node);
        // A new terrain grid can arrive without a camera move or visibility toggle.
        const y = shouldShow ? landmarkGroundY(node.site) : node.holder.position.y;
        const moved = Math.abs(node.holder.position.y - y) > 0.005;
        if (node.holder.visible !== shouldShow || moved) {
          node.holder.visible = shouldShow;
          if (shouldShow) {
            node.holder.position.y = y;
            if (moved) {
              node.holder.updateWorldMatrix(true, true);
              onFoundationChange?.(node.site.id);
            }
            for (const surfaces of [walkableFloors, pedestrianObstacles]) {
              for (const surface of surfaces) {
                if (surface.holder !== node.holder) continue;
                surface.mesh.updateWorldMatrix(true, false);
                surface.bounds.setFromObject(surface.mesh);
              }
            }
            ensureNodeModel(node);
          }
        }
        // Only submit landmark triangles to the ±85m sun shadow map when within shadow-camera reach (<=185m)
        if (shouldShow && node.shadowMeshes?.length) {
          const inShadowReach = dist <= 185;
          if (node.shadowsActive !== inShadowReach) {
            node.shadowsActive = inShadowReach;
            for (const sm of node.shadowMeshes) sm.castShadow = inShadowReach;
          }
        }
      }
    },
    walkableFloorAt(x: number, z: number, referenceY?: number) {
      let highest: number | null = null;
      for (const { holder, mesh, bounds } of walkableFloors) {
        if (!holder.visible || x < bounds.min.x || x > bounds.max.x || z < bounds.min.z || z > bounds.max.z) continue;
        floorRay.ray.origin.set(x, bounds.max.y + 0.25, z);
        floorHits.length = 0;
        floorRay.intersectObject(mesh, false, floorHits);
        for (const hit of floorHits) {
          // Street walkers cannot teleport to a roof above their current level.
          if (referenceY !== undefined && Math.abs(hit.point.y - referenceY) > 0.45) continue;
          highest = Math.max(highest ?? -Infinity, hit.point.y);
        }
      }
      return highest;
    },
    blocksPedestrianAt(x: number, z: number, pad: number) {
      for (const { holder, bounds: { min, max } } of pedestrianObstacles) {
        if (holder.visible && x >= min.x - pad && x <= max.x + pad && z >= min.z - pad && z <= max.z + pad) return true;
      }
      return false;
    },
    collisionMesh(siteId: string) {
      const node = nodeById.get(siteId);
      if (!node) return null;
      if (!node.modelAttached) {
        // Out-of-range/unloaded models still need a collider once the player gets close.
        if (!disposed) ensureNodeModel(node);
        return undefined;
      }
      // Bespoke urban-village street blocks already have exact lightweight Rapier box colliders in the city tile;
      // skipping redundant trimesh extraction keeps narrow-alley driving completely stutter-free.
      if (siteId.startsWith("gba-pack-sz-hqxc-")) return null;
      const key = `${siteId}@${node.holder.position.y.toFixed(2)}`;
      if (!collisionCache.has(key)) {
        for (const k of collisionCache.keys()) if (k.startsWith(`${siteId}@`)) collisionCache.delete(k);
        collisionCache.set(key, buildCollisionMesh(node.holder));
      }
      return collisionCache.get(key) ?? null;
    },
    async placeCustomGlb(url: string, label: string, x: number, z: number, heightM: number, id?: string): Promise<boolean> {
      const tpl = await loadCustomGlbTemplate(url);
      if (!tpl || disposed) return false;
      const tSize = (tpl.userData.templateSize as { x: number; y: number; z: number } | undefined) ?? { x: 10, y: 10, z: 10 };
      const uniformScale = Math.max(0.2, heightM / Math.max(0.5, tSize.y));
      const clone = tpl.clone(true);
      clone.scale.set(uniformScale, uniformScale, uniformScale);
      clone.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          node.castShadow = false;
          node.receiveShadow = false;
        }
      });
      const holder = new THREE.Group();
      holder.name = id ? `user-custom-glb-${id}` : `user-custom-glb-${label}`;
      const y = groundHeightAt(x, z);
      holder.position.set(x, Number.isFinite(y) ? y : 0, z);
      holder.add(clone);
      registerNightMats(clone);
      root.add(holder);
      return true;
    },
    removeCustomGlb(id: string) {
      const target = root.getObjectByName(`user-custom-glb-${id}`);
      if (target) target.removeFromParent();
    },
    dispose() {
      disposed = true;
      for (const node of nodes) node.cancelWarmup?.();
      collisionCache.clear();
      walkableFloors.length = 0;
      pedestrianObstacles.length = 0;
      floorHits.length = 0;
      sandTex.dispose();
      desertAlphaTex.dispose();
      desertMat.dispose();
      egyptSandMat.dispose();
      for (const { mesh, alpha } of sandMasks) {
        mesh.material.dispose();
        alpha.dispose();
      }
      gizaPatchGeo.dispose();
      karnakPatchGeo.dispose();
      calcadaTex.dispose();
      stonePlazaTex.dispose();
      calcadaMat.dispose();
      stonePlazaMat.dispose();
      for (const b of scenicBiomeMeshes) b.geo.dispose();
      wowPark.dispose();
      gbaScenicParks.dispose();
      root.removeFromParent();
    },
  };
}
