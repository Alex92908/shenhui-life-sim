import { insideReach } from "./bridgeReaches";
import { StreetClearance } from "./streetClearance";
import type { SliceRoad } from "../cityData";
/**
 * Greater Bay Area (All 11 Cities) Flagship Scenic Park Entrance Gates & Lush HD Foliage:
 *
 * Elevates 16 iconic cultural/coastal/garden scenic destinations across all 11 GBA cities
 * (complementing Shenzhen's Window of the World in `windowOfTheWorldPark.ts`) so every city's
 * flagship attractions feature:
 *   1. Authentic high-res PBR Entrance Gate / Paifang (`lingnan-paifang`, `coastal-modern`,
 *      `macau-portuguese`, `european-town`) with double-sided glowing Chinese + English fascia,
 *      walk-through central arch, stone plaza apron, and warm evening lanterns.
 *   2. 45–65 GPU-instanced HD Blender regional trees (`gba-royal-palm.glb`, `gba-banyan.glb`,
 *      `gba-flamboyant.glb`, `gba-kapok-pink.glb`, `gba-terminalia.glb`) lining the entrance
 *      promenade and framing the scenic park perimeter with strict clearance from every landmark.
 *
 * Lazy-instantiated strictly when the player is within 620 m of a scenic park, sharing a single
 * 5-species GLB template cache across all 11 cities for zero FPS or VRAM overhead.
 */
import { addScenicTreeCollider, addScenicWallCollider, type PhysicsWorld } from "../physics";
import * as THREE from "three";
import { createGLTFLoader } from "../gameplay/modelLoader";
import type { WorldRegionId } from "../cityData";
import type { GbaLandmarkSite } from "./gbaLandmarks";
import { ALL_GBA_SCENIC_SPOTS, type ScenicTicketSpec } from "../data/gba11ScenicCatalog";
import { gbaLatLonToEnu, SCENIC_SPOT_GPS } from "./scenicPhysicalWorld";
import { createScenicWaterfall } from "./scenicWaterfall";
import { surfaceCanvas } from "./surfaceKit";

type GateStyle = "lingnan-paifang" | "coastal-modern" | "macau-portuguese" | "european-town";
type EnclosureStyle = "open" | "lingnan-wall" | "iron-wall" | "stone-rail";
type SpeciesKey = "palm" | "banyan" | "flamboyant" | "kapok" | "terminalia" | "jacaranda";

interface ScenicParkSpec {
  siteId: string;
  region: WorldRegionId;
  titleZh: string;
  titleEn: string;
  gateStyle: GateStyle;
  /** Real-world enclosure: walled gardens/campuses get authentic perimeter walls; open plazas/waterfronts stay open. */
  enclosure?: EnclosureStyle;
  enclosureStyle?: EnclosureStyle;
  /** Add an animated 3D parabolic water fountain in front of the scenic plaza (1 GPU InstancedMesh draw call). */
  hasFountain?: boolean;
  compactEntrance?: boolean;
  /** Add an animated 3D cliffside waterfall + turquoise plunge pool beside mountain/lake/waterfall scenic spots. */
  hasWaterfall?: boolean;
  /** Direction vector from landmark center toward the main entrance plaza (unit XZ). */
  frontDir: [number, number];
  /** Override distance from landmark center to entrance gate (defaults to span * 0.55 + 14). */
  gateDistM?: number;
  treeCount: number;
  speciesWeights: Partial<Record<SpeciesKey, number>>;
}

const SCENIC_PARK_SPECS: ScenicParkSpec[] = [
  // ── 深圳 (SZ) ──
  {
    siteId: "gba-sz-nantou",
    region: "sz",
    titleZh: "南 头 古 城",
    titleEn: "NANTOU ANCIENT CITY · 1700 YEARS",
    gateStyle: "lingnan-paifang",
    frontDir: [0, 1],
    gateDistM: 28,
    treeCount: 48,
    speciesWeights: { banyan: 0.42, flamboyant: 0.24, kapok: 0.22, terminalia: 0.12 },
  },
  {
    siteId: "gba-sz-baywheel",
    region: "sz",
    titleZh: "欢 乐 港 湾",
    titleEn: "OH BAY · BAO'AN WATERFRONT",
    gateStyle: "coastal-modern",
    hasFountain: true,
    frontDir: [0, -1],
    gateDistM: 48,
    treeCount: 56,
    speciesWeights: { palm: 0.55, flamboyant: 0.18, kapok: 0.15, terminalia: 0.12 },
  },
  // ── 香港 (HK) ──
  // The historic clock tower opens onto the public pier. Avoid the generic
  // gate and circular planting pattern inside the Cultural Centre footprint.
  // Note: gba-hk-wheel (中环海滨摩天轮) sits directly beside 耀星街; keep the harbourfront open
  // without an artificial entrance gate/apron overlapping the street carriageway.
  {
    siteId: "gba-hk-wongtaisin",
    region: "hk",
    titleZh: "啬 色 园 黄 大 仙 祠",
    titleEn: "SIK SIK YUEN WONG TAI SIN TEMPLE",
    gateStyle: "lingnan-paifang",
    enclosure: "lingnan-wall",
    frontDir: [0, 1],
    gateDistM: 32,
    treeCount: 48,
    speciesWeights: { banyan: 0.45, kapok: 0.25, flamboyant: 0.18, terminalia: 0.12 },
  },
  // ── 澳门 (MO) ──
  // Note: gba-mo-ruins (大三巴牌坊) is itself an open historic Baroque archway & 68-step plaza;
  // do NOT spawn a second artificial front gateway blocking its steps or 大三巴斜巷.
  {
    siteId: "gba-pack-mo-wynn-palace",
    region: "mo",
    titleZh: "澳 门 永 利 皇 宫",
    titleEn: "WYNN PALACE · PERFORMANCE LAKE",
    gateStyle: "macau-portuguese",
    hasFountain: true,
    frontDir: [0, -1],
    gateDistM: 76,
    treeCount: 54,
    speciesWeights: { palm: 0.55, flamboyant: 0.22, kapok: 0.23 },
  },
  {
    siteId: "gba-pack-mo-venetian",
    region: "mo",
    titleZh: "澳 门 威 尼 斯 人",
    titleEn: "THE VENETIAN MACAO · COTAI STRIP",
    gateStyle: "macau-portuguese",
    hasFountain: true,
    frontDir: [0, -1],
    gateDistM: 80,
    treeCount: 54,
    speciesWeights: { palm: 0.52, terminalia: 0.26, flamboyant: 0.22 },
  },
  {
    siteId: "gba-pack-mo-ama-temple",
    region: "mo",
    titleZh: "澳 门 妈 阁 庙",
    titleEn: "A-MA TEMPLE · WORLD HERITAGE",
    gateStyle: "lingnan-paifang",
    enclosure: "lingnan-wall",
    frontDir: [-1, 0],
    gateDistM: 40,
    treeCount: 46,
    speciesWeights: { banyan: 0.50, flamboyant: 0.25, palm: 0.25 },
  },
  // ── 广州 (GZ) ──
  {
    siteId: "gba-gz-zhenhailou",
    region: "gz",
    titleZh: "越 秀 公 园 · 镇 海 楼",
    titleEn: "YUEXIU PARK · ZHENHAI TOWER",
    gateStyle: "lingnan-paifang",
    frontDir: [0, 1],
    gateDistM: 32,
    treeCount: 64,
    speciesWeights: { banyan: 0.38, kapok: 0.30, flamboyant: 0.20, terminalia: 0.12 },
  },
  {
    siteId: "gba-gz-cantontower",
    region: "gz",
    titleZh: "广 州 塔 · 珠 江 广 场",
    titleEn: "CANTON TOWER · PEARL RIVER PLAZA",
    gateStyle: "coastal-modern",
    hasFountain: true,
    frontDir: [0, -1],
    gateDistM: 48,
    treeCount: 58,
    speciesWeights: { palm: 0.44, kapok: 0.28, flamboyant: 0.16, terminalia: 0.12 },
  },
  {
    siteId: "gba-pack-gz-chen-clan",
    region: "gz",
    titleZh: "广 州 陈 家 祠",
    titleEn: "CHEN CLAN ANCESTRAL HALL · LINGNAN ART",
    gateStyle: "lingnan-paifang",
    enclosure: "lingnan-wall",
    frontDir: [0, 1],
    gateDistM: 52,
    treeCount: 52,
    speciesWeights: { banyan: 0.44, kapok: 0.28, terminalia: 0.16, flamboyant: 0.12 },
  },
  // ── 佛山 (FS) ──
  {
    siteId: "gba-fs-zumiao",
    region: "fs",
    titleZh: "佛 山 祖 庙",
    titleEn: "FOSHAN ANCESTRAL TEMPLE · LINGNAN",
    gateStyle: "lingnan-paifang",
    enclosure: "lingnan-wall",
    frontDir: [0, 1],
    gateDistM: 30,
    treeCount: 48,
    speciesWeights: { banyan: 0.45, flamboyant: 0.22, kapok: 0.18, terminalia: 0.15 },
  },
  {
    siteId: "gba-scenic-sc-fs-qinghui",
    region: "fs",
    titleZh: "顺 德 清 晖 园",
    titleEn: "QINGHUI GARDEN · LINGNAN FOUR GARDENS",
    gateStyle: "lingnan-paifang",
    enclosure: "lingnan-wall",
    hasFountain: true,
    frontDir: [0, 1],
    gateDistM: 46,
    treeCount: 58,
    speciesWeights: { banyan: 0.40, terminalia: 0.25, kapok: 0.20, palm: 0.15 },
  },
  {
    siteId: "gba-fs-kuixing",
    region: "fs",
    titleZh: "千 灯 湖 公 园",
    titleEn: "QIANDENGHU LAKE PARK · FOSHAN",
    gateStyle: "lingnan-paifang",
    hasFountain: true,
    frontDir: [0, 1],
    gateDistM: 30,
    treeCount: 56,
    speciesWeights: { palm: 0.34, banyan: 0.34, kapok: 0.18, terminalia: 0.14 },
  },
  {
    siteId: "gba-scenic-sc-fs-nanfeng",
    region: "fs",
    titleZh: "南 风 古 灶",
    titleEn: "NANFENG ANCIENT KILN · 500 YEARS",
    gateStyle: "lingnan-paifang",
    enclosure: "lingnan-wall",
    frontDir: [0, 1],
    gateDistM: 44,
    treeCount: 50,
    speciesWeights: { banyan: 0.48, flamboyant: 0.22, kapok: 0.16, terminalia: 0.14 },
  },
  // ── 东莞 (DG) ──
  {
    siteId: "gba-scenic-sc-dg-keyuan",
    region: "dg",
    titleZh: "东 莞 可 园",
    titleEn: "KEYUAN GARDEN · LINGNAN HERITAGE",
    gateStyle: "lingnan-paifang",
    enclosure: "lingnan-wall",
    frontDir: [0, 1],
    gateDistM: 44,
    treeCount: 54,
    speciesWeights: { banyan: 0.42, flamboyant: 0.22, terminalia: 0.20, kapok: 0.16 },
  },
  {
    siteId: "gba-pack-dg-huawei-oxhorn",
    region: "dg",
    titleZh: "松 山 湖 溪 流 背 坡 村",
    titleEn: "SONGSHAN LAKE · OX HORN CAMPUS",
    gateStyle: "european-town",
    enclosure: "iron-wall",
    hasFountain: true,
    frontDir: [0, 1],
    gateDistM: 76,
    treeCount: 68,
    speciesWeights: { terminalia: 0.30, flamboyant: 0.25, kapok: 0.25, palm: 0.20 },
  },
  {
    siteId: "gba-pack-dg-humen-fort",
    region: "dg",
    titleZh: "虎 门 威 远 炮 台",
    titleEn: "WEIYUAN FORT · HUMEN HISTORIC SITE",
    gateStyle: "lingnan-paifang",
    frontDir: [0, -1],
    gateDistM: 48,
    treeCount: 50,
    speciesWeights: { banyan: 0.44, palm: 0.30, flamboyant: 0.26 },
  },
  // ── 珠海 (ZH) ──
  {
    siteId: "gba-zh-sunmoon",
    region: "zh",
    titleZh: "珠 海 日 月 贝",
    titleEn: "ZHUHAI GRAND THEATRE · YELI ISLAND",
    gateStyle: "coastal-modern",
    hasFountain: true,
    frontDir: [-1, 0],
    gateDistM: 54,
    treeCount: 58,
    speciesWeights: { palm: 0.56, flamboyant: 0.20, kapok: 0.14, terminalia: 0.10 },
  },
  {
    siteId: "gba-scenic-sc-zh-fishergirl",
    region: "zh",
    titleZh: "情 侣 路 · 珠 海 渔 女",
    titleEn: "LOVERS' ROAD · ZHUHAI FISHER GIRL",
    gateStyle: "coastal-modern",
    frontDir: [-1, 0],
    gateDistM: 30,
    treeCount: 48,
    speciesWeights: { palm: 0.60, flamboyant: 0.22, terminalia: 0.18 },
  },
  {
    siteId: "gba-pack-zh-chimelong",
    region: "zh",
    titleZh: "珠 海 长 隆 海 洋 王 国",
    titleEn: "CHIMELONG OCEAN KINGDOM · HENGQIN",
    gateStyle: "coastal-modern",
    enclosure: "iron-wall",
    hasFountain: true,
    frontDir: [0, -1],
    gateDistM: 70,
    treeCount: 64,
    speciesWeights: { palm: 0.58, flamboyant: 0.22, kapok: 0.20 },
  },
  {
    siteId: "gba-scenic-sc-zh-yuanming",
    region: "zh",
    titleZh: "珠 海 圆 明 新 园",
    titleEn: "NEW YUANMING PALACE · ZHUHAI",
    gateStyle: "lingnan-paifang",
    // Lanpu Road borders the gate. Keep the public paths through the block open.
    compactEntrance: true,
    frontDir: [0, 1],
    gateDistM: 56,
    treeCount: 60,
    speciesWeights: { banyan: 0.40, terminalia: 0.24, kapok: 0.20, palm: 0.16 },
  },
  // ── 中山 (ZS) ──
  {
    siteId: "gba-pack-zs-sunyatsen",
    region: "zs",
    titleZh: "孙 中 山 故 居",
    titleEn: "DR. SUN YAT-SEN'S FORMER RESIDENCE",
    gateStyle: "lingnan-paifang",
    enclosure: "lingnan-wall",
    frontDir: [0, 1],
    gateDistM: 44,
    treeCount: 56,
    speciesWeights: { banyan: 0.38, kapok: 0.26, palm: 0.20, terminalia: 0.16 },
  },
  {
    siteId: "gba-zs-wheel",
    region: "zs",
    titleZh: "兴 中 广 场 · 岐 江 滨 水",
    titleEn: "XINGZHONG PLAZA · QIJIANG RIVERFRONT",
    gateStyle: "coastal-modern",
    hasFountain: true,
    frontDir: [0, 1],
    gateDistM: 38,
    treeCount: 48,
    speciesWeights: { palm: 0.48, flamboyant: 0.28, terminalia: 0.24 },
  },
  {
    siteId: "gba-scenic-sc-zs-zhanyuan",
    region: "zs",
    titleZh: "中 山 詹 园",
    titleEn: "ZHANYUAN LINGNAN WATER GARDEN",
    gateStyle: "lingnan-paifang",
    enclosure: "lingnan-wall",
    hasFountain: true,
    frontDir: [0, 1],
    gateDistM: 48,
    treeCount: 56,
    speciesWeights: { banyan: 0.42, terminalia: 0.24, kapok: 0.18, palm: 0.16 },
  },
  // ── 惠州 (HZ) ──
  {
    siteId: "gba-hz-sizhou",
    region: "hz",
    titleZh: "惠 州 西 湖",
    titleEn: "HUIZHOU WEST LAKE · SIZHOU PAGODA",
    gateStyle: "lingnan-paifang",
    frontDir: [1, 0],
    gateDistM: 28,
    treeCount: 54,
    speciesWeights: { banyan: 0.40, terminalia: 0.26, kapok: 0.20, palm: 0.14 },
  },
  {
    siteId: "gba-hz-chaojing",
    region: "hz",
    titleZh: "惠 州 朝 京 门",
    titleEn: "CHAOJING GATE · MING CITY WALL",
    gateStyle: "lingnan-paifang",
    frontDir: [0, 1],
    gateDistM: 30,
    treeCount: 46,
    speciesWeights: { banyan: 0.44, kapok: 0.28, flamboyant: 0.28 },
  },
  {
    siteId: "gba-scenic-sc-hz-luofushan",
    region: "hz",
    titleZh: "罗 浮 山 · 冲 虚 古 观",
    titleEn: "MT. LUOFU · CHONGXU TEMPLE 5A",
    gateStyle: "lingnan-paifang",
    enclosure: "lingnan-wall",
    frontDir: [0, 1],
    gateDistM: 48,
    treeCount: 64,
    speciesWeights: { banyan: 0.46, terminalia: 0.26, kapok: 0.16, flamboyant: 0.12 },
  },
  {
    siteId: "gba-scenic-sc-hz-shuangyue",
    region: "hz",
    titleZh: "双 月 湾 观 景 台",
    titleEn: "DOUBLE MOON BAY · HUIDONG COAST",
    gateStyle: "coastal-modern",
    frontDir: [0, -1],
    gateDistM: 40,
    treeCount: 48,
    speciesWeights: { palm: 0.62, flamboyant: 0.20, terminalia: 0.18 },
  },
  // ── 江门 (JM) ──
  {
    siteId: "gba-scenic-sc-jm-liyuan",
    region: "jm",
    titleZh: "开 平 立 园",
    titleEn: "KAIPING LIYUAN · WORLD HERITAGE DIAOLOU",
    gateStyle: "lingnan-paifang",
    enclosure: "lingnan-wall",
    frontDir: [0, 1],
    gateDistM: 46,
    treeCount: 58,
    speciesWeights: { banyan: 0.36, palm: 0.28, flamboyant: 0.20, terminalia: 0.16 },
  },
  {
    siteId: "gba-pack-jm-chikan",
    region: "jm",
    titleZh: "赤 坎 华 侨 古 镇",
    titleEn: "CHIKAN OVERSEAS CHINESE ANCIENT TOWN",
    gateStyle: "lingnan-paifang",
    enclosure: "lingnan-wall",
    frontDir: [0, 1],
    gateDistM: 56,
    treeCount: 58,
    speciesWeights: { banyan: 0.42, palm: 0.24, flamboyant: 0.18, terminalia: 0.16 },
  },
  {
    siteId: "gba-scenic-sc-jm-bird",
    region: "jm",
    titleZh: "小 鸟 天 堂 湿 地",
    titleEn: "BIRDS' PARADISE · XINHUI WETLAND",
    gateStyle: "lingnan-paifang",
    frontDir: [0, 1],
    gateDistM: 38,
    treeCount: 64,
    speciesWeights: { banyan: 0.60, terminalia: 0.24, kapok: 0.16 },
  },
  // ── 肇庆 (ZQ) ──
  // Note: gba-pack-zq-qixing-arch (七星岩牌坊广场) is itself a 1:1 bespoke paifang GLB;
  // do NOT spawn a duplicate synthetic paifang/slab on top of 端州四路 in front of it.
  {
    siteId: "gba-scenic-sc-zq-dinghushan",
    region: "zq",
    titleZh: "鼎 湖 山 · 庆 云 寺",
    titleEn: "DINGHU MOUNTAIN · NATIONAL RESERVE 5A",
    gateStyle: "lingnan-paifang",
    frontDir: [0, 1],
    gateDistM: 48,
    treeCount: 68,
    speciesWeights: { banyan: 0.46, terminalia: 0.24, kapok: 0.18, flamboyant: 0.12 },
  },
  {
    siteId: "gba-zq-songwall",
    region: "zq",
    titleZh: "肇 庆 宋 城 墙 · 披 云 楼",
    titleEn: "SONG DYNASTY CITY WALL · PIYUN TOWER",
    gateStyle: "lingnan-paifang",
    frontDir: [0, 1],
    gateDistM: 30,
    treeCount: 48,
    speciesWeights: { banyan: 0.44, kapok: 0.28, flamboyant: 0.28 },
  },
  // ── 深圳补齐旗舰景区（莲花山、深圳湾公园、大梅沙、梧桐山、海上世界） ──
  {
    siteId: "gba-scenic-sc-sz-lianhuashan",
    region: "sz",
    titleZh: "莲 花 山 公 园",
    titleEn: "LIANHUASHAN PARK · SUMMIT PLAZA",
    gateStyle: "lingnan-paifang",
    frontDir: [0, 1],
    gateDistM: 42,
    treeCount: 64,
    hasFountain: true,
    speciesWeights: { banyan: 0.34, kapok: 0.28, flamboyant: 0.22, palm: 0.16 },
  },
  {
    siteId: "gba-scenic-sc-sz-baypark",
    region: "sz",
    titleZh: "深 圳 湾 公 园",
    titleEn: "SHENZHEN BAY COASTAL PARK",
    gateStyle: "coastal-modern",
    frontDir: [0, -1],
    gateDistM: 38,
    treeCount: 62,
    hasFountain: true,
    speciesWeights: { palm: 0.48, flamboyant: 0.24, kapok: 0.16, terminalia: 0.12 , jacaranda: 0.045 },
  },
  {
    siteId: "gba-scenic-sc-sz-dameisha",
    region: "sz",
    titleZh: "大 梅 沙 海 滨 公 园",
    titleEn: "DAMEISHA SEASIDE PARK",
    gateStyle: "coastal-modern",
    frontDir: [0, -1],
    gateDistM: 42,
    treeCount: 68,
    hasFountain: true,
    speciesWeights: { palm: 0.56, flamboyant: 0.22, kapok: 0.12, terminalia: 0.10 },
  },
  {
    siteId: "gba-scenic-sc-sz-wutongshan",
    region: "sz",
    titleZh: "梧 桐 山 风 景 名 胜 区",
    titleEn: "WUTONG MOUNTAIN SCENIC AREA",
    gateStyle: "lingnan-paifang",
    frontDir: [0, 1],
    gateDistM: 44,
    treeCount: 72,
    speciesWeights: { banyan: 0.44, terminalia: 0.28, kapok: 0.16, flamboyant: 0.12 },
  },
  {
    siteId: "gba-pack-sz-seaworld-ship",
    region: "sz",
    titleZh: "海 上 世 界 · 明 华 轮",
    titleEn: "SEA WORLD SHEKOU · MINGHUA SHIP",
    gateStyle: "coastal-modern",
    frontDir: [0, 1],
    gateDistM: 52,
    treeCount: 54,
    hasFountain: true,
    speciesWeights: { palm: 0.46, kapok: 0.24, flamboyant: 0.18, banyan: 0.12 },
  },
  // ── 广州补齐旗舰景区（沙面岛、长隆、白云山、永庆坊、余荫山房、六榕寺） ──
  {
    siteId: "gba-scenic-sc-gz-shamian",
    region: "gz",
    titleZh: "沙 面 岛 历 史 文 化 街 区",
    titleEn: "SHAMIAN ISLAND HERITAGE DISTRICT",
    gateStyle: "macau-portuguese",
    frontDir: [0, -1],
    gateDistM: 44,
    treeCount: 66,
    hasFountain: true,
    speciesWeights: { banyan: 0.50, kapok: 0.22, flamboyant: 0.16, palm: 0.12 },
  },
  {
    siteId: "gba-scenic-sc-gz-chimelong",
    region: "gz",
    titleZh: "广 州 长 隆 野 生 动 物 世 界",
    titleEn: "CHIMELONG SAFARI PARK GUANGZHOU",
    gateStyle: "coastal-modern",
    frontDir: [0, 1],
    gateDistM: 48,
    treeCount: 78,
    hasFountain: true,
    enclosureStyle: "stone-rail",
    speciesWeights: { palm: 0.40, banyan: 0.28, flamboyant: 0.18, terminalia: 0.14 },
  },
  {
    siteId: "gba-scenic-sc-gz-baiyunshan",
    region: "gz",
    titleZh: "白 云 山 风 景 名 胜 区",
    titleEn: "BAIYUN MOUNTAIN SCENIC AREA",
    gateStyle: "lingnan-paifang",
    frontDir: [0, 1],
    gateDistM: 46,
    treeCount: 74,
    enclosureStyle: "lingnan-wall",
    speciesWeights: { banyan: 0.42, terminalia: 0.26, kapok: 0.20, flamboyant: 0.12 },
  },
  {
    siteId: "gba-scenic-sc-gz-yongqing",
    region: "gz",
    titleZh: "永 庆 坊 · 粤 剧 艺 术 博 物 馆",
    titleEn: "YONGQINGFANG · CANTONESE OPERA",
    gateStyle: "lingnan-paifang",
    frontDir: [0, 1],
    gateDistM: 36,
    treeCount: 52,
    hasFountain: true,
    speciesWeights: { banyan: 0.44, kapok: 0.30, flamboyant: 0.16, palm: 0.10 },
  },
  {
    siteId: "gba-scenic-sc-gz-yuyin",
    region: "gz",
    titleZh: "余 荫 山 房 · 广 东 四 大 名 园",
    titleEn: "YUYIN SHANFANG CLASSICAL GARDEN",
    gateStyle: "lingnan-paifang",
    frontDir: [0, 1],
    gateDistM: 38,
    treeCount: 58,
    hasFountain: true,
    enclosureStyle: "lingnan-wall",
    speciesWeights: { banyan: 0.40, kapok: 0.26, terminalia: 0.20, flamboyant: 0.14 },
  },
  {
    siteId: "gba-gz-liurong",
    region: "gz",
    titleZh: "六 榕 寺 千 佛 花 塔",
    titleEn: "LIURONG TEMPLE · FLOWER PAGODA",
    gateStyle: "lingnan-paifang",
    frontDir: [0, 1],
    gateDistM: 30,
    treeCount: 48,
    enclosureStyle: "lingnan-wall",
    speciesWeights: { banyan: 0.52, kapok: 0.24, terminalia: 0.24 },
  },
];

const TREE_SPECIES: ReadonlyArray<{ key: SpeciesKey; url: string; targetH: number }> = [
  { key: "palm", url: "./models/world/vegetation/gba-royal-palm.glb", targetH: 11.2 },
  { key: "banyan", url: "./models/world/vegetation/gba-banyan.glb", targetH: 10.6 },
  { key: "flamboyant", url: "./models/world/vegetation/gba-flamboyant.glb", targetH: 9.2 },
  { key: "kapok", url: "./models/world/vegetation/gba-kapok-pink.glb", targetH: 9.5 },
  { key: "terminalia", url: "./models/world/vegetation/gba-terminalia.glb", targetH: 8.8 },
  { key: "jacaranda", url: "./models/world/vegetation/jacaranda-street.glb", targetH: 9.2 },
];

const ACTIVE_RADIUS_M = 185;

/**
 * Ticketed / gated scenic parks across the 11 GBA cities where commercial food-delivery riders
 * (`外卖骑手` / delivery e-bikes & vans) are not permitted inside the park gates.
 */
const TICKETED_PARK_ZONES: Array<{ x: number; z: number; r: number }> = [];

export function registerTicketedScenicZone(x: number, z: number, r: number): void {
  TICKETED_PARK_ZONES.push({ x, z, r });
}

export function isInsideTicketedScenicPark(x: number, z: number): boolean {
  // Shenzhen Window of the World (gated theme park perimeter wall)
  if (x >= 1566 && x <= 2190 && z >= 1074 && z <= 1670) return true;
  for (let i = 0; i < TICKETED_PARK_ZONES.length; i++) {
    const z0 = TICKETED_PARK_ZONES[i]!;
    if ((x - z0.x) ** 2 + (z - z0.z) ** 2 <= z0.r * z0.r) return true;
  }
  return false;
}

interface CachedSpeciesTemplate {
  normScale: number;
  baseYOffset: number;
  parts: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material; localMatrix: THREE.Matrix4 }>;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makePlaqueTexture(titleZh: string, titleEn: string, style: GateStyle): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  if (style === "lingnan-paifang") {
    ctx.fillStyle = "#5c1111";
    ctx.fillRect(0, 0, 1024, 192);
    ctx.strokeStyle = "#f0c966";
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 1004, 172);
    ctx.fillStyle = "#ffe58f";
    ctx.font = "bold 72px 'Songti SC', 'STSong', 'PingFang SC', serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(titleZh, 512, 76);
    ctx.fillStyle = "#f4dfb0";
    ctx.font = "600 26px 'Helvetica Neue', Arial, sans-serif";
    ctx.fillText(titleEn, 512, 144);
  } else if (style === "coastal-modern") {
    const grad = ctx.createLinearGradient(0, 0, 1024, 0);
    grad.addColorStop(0, "#0b2540");
    grad.addColorStop(0.5, "#113a63");
    grad.addColorStop(1, "#0b2540");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 192);
    ctx.strokeStyle = "#62e6ff";
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 1008, 176);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 70px 'PingFang SC', 'Microsoft YaHei', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(titleZh, 512, 74);
    ctx.fillStyle = "#9ef0ff";
    ctx.font = "600 26px 'Helvetica Neue', Arial, sans-serif";
    ctx.fillText(titleEn, 512, 144);
  } else if (style === "macau-portuguese") {
    ctx.fillStyle = "#f5ebd6";
    ctx.fillRect(0, 0, 1024, 192);
    ctx.strokeStyle = "#2b4d82";
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, 1004, 172);
    ctx.fillStyle = "#1d3a68";
    ctx.font = "bold 72px 'Songti SC', 'PingFang SC', serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(titleZh, 512, 74);
    ctx.fillStyle = "#3a5a8c";
    ctx.font = "600 26px 'Georgia', serif";
    ctx.fillText(titleEn, 512, 144);
  } else {
    ctx.fillStyle = "#2d231c";
    ctx.fillRect(0, 0, 1024, 192);
    ctx.strokeStyle = "#d9b468";
    ctx.lineWidth = 7;
    ctx.strokeRect(10, 10, 1004, 172);
    ctx.fillStyle = "#f8e2a8";
    ctx.font = "bold 66px 'PingFang SC', serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(titleZh, 512, 74);
    ctx.fillStyle = "#dfd2bc";
    ctx.font = "600 26px 'Georgia', serif";
    ctx.fillText(titleEn, 512, 144);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function buildScenicGate(spec: ScenicParkSpec): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  group.name = `scenic-gate-${spec.siteId}`;
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => { geos.push(g); return g; };
  const trackMat = <T extends THREE.Material>(m: T): T => { mats.push(m); return m; };

  // Paved stone entrance plaza apron (flush at y=0.022, 2cm below ROAD_Y=0.042 so it never buries roads/crosswalks!)
  const apronColor = spec.gateStyle === "macau-portuguese" ? 0xd8d1c2 : spec.gateStyle === "coastal-modern" ? 0xd2d8de : 0xc5bfb2;
  const apronMat = trackMat(new THREE.MeshStandardMaterial({
    color: apronColor,
    roughness: 0.78,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 2,
  }));
  const apron = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(24, 0.022, 8.5)), apronMat);
  apron.position.set(0, 0.011, 0);
  apron.receiveShadow = true;
  group.add(apron);

  let plaqueY = 6.9;
  let plaqueW = 9.4;
  let plaqueH = 1.75;
  let plaqueZ = 0.85;

  if (spec.gateStyle === "lingnan-paifang") {
    const crimsonMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x8e1e1c, roughness: 0.42, metalness: 0.08 }));
    const jadeRoofMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1d684c, roughness: 0.32, metalness: 0.16 }));
    const stoneMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd9d2c4, roughness: 0.65, metalness: 0.04 }));
    const goldMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6be5a, emissive: 0x3b2608, emissiveIntensity: 0.35, roughness: 0.28, metalness: 0.82 }));
    const lanternMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xff3b28, emissive: 0xff4518, emissiveIntensity: 1.45, roughness: 0.35 }));

    // 4 carved stone plinths + 4 crimson Lingnan columns (central 8.2m portal + 2 side bays)
    const plinthGeo = trackGeo(new THREE.BoxGeometry(1.15, 1.05, 1.35));
    const colGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.36, 7.6, 18));
    const sideColGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.32, 6.2, 18));
    for (const [x, tall] of [[-9.2, false], [-4.5, true], [4.5, true], [9.2, false]] as const) {
      const plinth = new THREE.Mesh(plinthGeo, stoneMat);
      plinth.position.set(x, 0.525, 0);
      group.add(plinth);
      const col = new THREE.Mesh(tall ? colGeo : sideColGeo, crimsonMat);
      col.position.set(x, tall ? 4.35 : 3.65, 0);
      group.add(col);
    }

    // Main carved crossbeams & upturned Lingnan jade-glazed roof tiers
    const mainBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(20.6, 1.15, 1.25)), crimsonMat);
    mainBeam.position.set(0, 6.3, 0);
    group.add(mainBeam);

    const upperBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.8, 1.25, 1.3)), crimsonMat);
    upperBeam.position.set(0, 7.65, 0);
    group.add(upperBeam);

    // Central grand hip-and-gable jade roof + 2 side wing roofs
    const centerRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(12.2, 0.55, 2.7)), jadeRoofMat);
    centerRoof.position.set(0, 8.65, 0);
    group.add(centerRoof);
    const centerRidge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11.4, 0.42, 0.52)), goldMat);
    centerRidge.position.set(0, 9.15, 0);
    group.add(centerRidge);

    const sideRoofGeo = trackGeo(new THREE.BoxGeometry(5.8, 0.44, 2.15));
    for (const sx of [-7.1, 7.1]) {
      const sRoof = new THREE.Mesh(sideRoofGeo, jadeRoofMat);
      sRoof.position.set(sx, 6.95, 0);
      group.add(sRoof);
    }

    // Glowing festive red lanterns suspended from the main beam by dark bronze rods + gold caps & tassels
    const lanternGeo = trackGeo(new THREE.SphereGeometry(0.32, 14, 12));
    const cordGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.62, 8));
    const capGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 0.07, 12));
    const tasselGeo = trackGeo(new THREE.CylinderGeometry(0.025, 0.052, 0.24, 8));
    const rodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.45, metalness: 0.7 }));
    for (const lx of [-7.0, -2.5, 2.5, 7.0]) {
      const rod = new THREE.Mesh(cordGeo, rodMat);
      rod.position.set(lx, 5.76, 0);
      group.add(rod);
      const topCap = new THREE.Mesh(capGeo, goldMat);
      topCap.position.set(lx, 5.72, 0);
      group.add(topCap);
      const l = new THREE.Mesh(lanternGeo, lanternMat);
      l.scale.set(1, 1.22, 1);
      l.position.set(lx, 5.35, 0);
      group.add(l);
      const botCap = new THREE.Mesh(capGeo, goldMat);
      botCap.position.set(lx, 4.98, 0);
      group.add(botCap);
      const tassel = new THREE.Mesh(tasselGeo, goldMat);
      tassel.position.set(lx, 4.82, 0);
      group.add(tassel);
    }
    plaqueY = 7.45;
    plaqueW = 8.4;
    plaqueH = 1.55;
    plaqueZ = 0.72;
  } else if (spec.gateStyle === "coastal-modern") {
    const whiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf0f4f8, roughness: 0.28, metalness: 0.14 }));
    const cyanGlowMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5be8ff, emissive: 0x26c6ff, emissiveIntensity: 1.35, roughness: 0.2 }));

    // Sweeping modern sail/wave arch canopy + sculpted slanted piers
    const pierGeo = trackGeo(new THREE.BoxGeometry(1.4, 7.4, 2.2));
    for (const sx of [-7.4, 7.4]) {
      const pier = new THREE.Mesh(pierGeo, whiteMat);
      pier.position.set(sx, 3.7, 0);
      pier.rotation.z = sx < 0 ? -0.14 : 0.14;
      group.add(pier);
    }
    const canopy = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(22.5, 1.35, 3.4)), whiteMat);
    canopy.position.set(0, 7.45, 0);
    group.add(canopy);
    const waveArch = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(6.8, 0.36, 14, 40, Math.PI)), whiteMat);
    waveArch.position.set(0, 2.2, 0);
    group.add(waveArch);
    const accentStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(21.8, 0.16, 3.52)), cyanGlowMat);
    accentStrip.position.set(0, 6.72, 0);
    group.add(accentStrip);

    plaqueY = 7.48;
    plaqueW = 10.2;
    plaqueH = 1.65;
    plaqueZ = 1.74;
  } else if (spec.gateStyle === "macau-portuguese") {
    const ochreMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6cfa4, roughness: 0.48, metalness: 0.05 }));
    const creamMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf4eee0, roughness: 0.42, metalness: 0.05 }));
    const lampMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffe4a8, emissive: 0xffc864, emissiveIntensity: 1.3, roughness: 0.2 }));

    const colGeo = trackGeo(new THREE.CylinderGeometry(0.42, 0.48, 7.4, 20));
    for (const x of [-8.8, -5.2, 5.2, 8.8]) {
      const c = new THREE.Mesh(colGeo, creamMat);
      c.position.set(x, 3.7, 0);
      group.add(c);
    }
    const entablature = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(20.4, 1.7, 2.2)), ochreMat);
    entablature.position.set(0, 7.85, 0);
    group.add(entablature);
    const arch = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(4.8, 0.38, 14, 36, Math.PI)), creamMat);
    arch.position.set(0, 2.8, 0);
    group.add(arch);
    const globeGeo = trackGeo(new THREE.SphereGeometry(0.3, 12, 10));
    for (const lx of [-8.8, 8.8]) {
      const lamp = new THREE.Mesh(globeGeo, lampMat);
      lamp.position.set(lx, 9.1, 0);
      group.add(lamp);
    }
    plaqueY = 7.85;
    plaqueW = 9.2;
    plaqueH = 1.55;
    plaqueZ = 1.14;
  } else {
    // European Town Sandstone Gateway
    const sandstoneMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdcc7a4, roughness: 0.56, metalness: 0.04 }));
    const slateMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b4858, roughness: 0.42, metalness: 0.22 }));
    const towerGeo = trackGeo(new THREE.CylinderGeometry(1.55, 1.75, 9.4, 20));
    const spireGeo = trackGeo(new THREE.ConeGeometry(1.85, 3.6, 20));
    for (const sx of [-7.6, 7.6]) {
      const t = new THREE.Mesh(towerGeo, sandstoneMat);
      t.position.set(sx, 4.7, 0);
      group.add(t);
      const sp = new THREE.Mesh(spireGeo, slateMat);
      sp.position.set(sx, 11.2, 0);
      group.add(sp);
    }
    const bridge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14.2, 2.3, 2.4)), sandstoneMat);
    bridge.position.set(0, 7.3, 0);
    group.add(bridge);
    const arch = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(4.6, 0.42, 14, 36, Math.PI)), sandstoneMat);
    arch.position.set(0, 2.4, 0);
    group.add(arch);
    plaqueY = 7.35;
    plaqueW = 9.4;
    plaqueH = 1.65;
    plaqueZ = 1.24;
  }

  const plaqueTex = makePlaqueTexture(spec.titleZh, spec.titleEn, spec.gateStyle);
  if (plaqueTex) {
    texs.push(plaqueTex);
    const plaqueMat = trackMat(new THREE.MeshBasicMaterial({ map: plaqueTex, toneMapped: false }));
    const plaqueGeo = trackGeo(new THREE.PlaneGeometry(plaqueW, plaqueH));
    const front = new THREE.Mesh(plaqueGeo, plaqueMat);
    front.position.set(0, plaqueY, plaqueZ);
    group.add(front);
    const back = new THREE.Mesh(plaqueGeo, plaqueMat);
    back.position.set(0, plaqueY, -plaqueZ);
    back.rotation.y = Math.PI;
    group.add(back);
  }

  return {
    group,
    dispose() {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      for (const t of texs) t.dispose();
    },
  };
}

function buildGardenEnclosure(
  centerX: number,
  centerZ: number,
  halfSpan: number,
  fx: number,
  fz: number,
  style: "lingnan-wall" | "iron-wall",
  groundHeightAt: (x: number, z: number) => number,
  physics?: PhysicsWorld,
): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const rx = -fz;
  const rz = fx;
  const gateHalfOpen = 11.5;

  const pt = (u: number, v: number): [number, number] => [
    centerX + rx * u + fx * v,
    centerZ + rz * u + fz * v,
  ];
  const segments: Array<[[number, number], [number, number]]> = [
    // Front wall split cleanly around the Entrance Gate
    [pt(-halfSpan, halfSpan), pt(-gateHalfOpen, halfSpan)],
    [pt(gateHalfOpen, halfSpan), pt(halfSpan, halfSpan)],
    // Right, Back, Left walls
    [pt(halfSpan, halfSpan), pt(halfSpan, -halfSpan)],
    [pt(halfSpan, -halfSpan), pt(-halfSpan, -halfSpan)],
    [pt(-halfSpan, -halfSpan), pt(-halfSpan, halfSpan)],
  ];

  const bayMats: THREE.Matrix4[] = [];
  const pierMats: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  for (const [[ax, az], [bx, bz]] of segments) {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 2) continue;
    const count = Math.max(1, Math.round(len / 12));
    const step = len / count;
    const yaw = Math.atan2(-dz, dx);
    for (let i = 0; i < count; i++) {
      const mx = ax + dx * ((i + 0.5) / count);
      const mz = az + dz * ((i + 0.5) / count);
      const my = groundHeightAt(mx, mz);
      dummy.position.set(mx, Number.isFinite(my) ? my : 0, mz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(step, 1, 1);
      dummy.updateMatrix();
      bayMats.push(dummy.matrix.clone());
      if (physics) addScenicWallCollider(physics, dummy, style === "lingnan-wall" ? 2.91 : 2.705, style === "lingnan-wall" ? 0.42 : 0.44);

      const px = ax + dx * (i / count);
      const pz = az + dz * (i / count);
      const py = groundHeightAt(px, pz);
      dummy.position.set(px, Number.isFinite(py) ? py : 0, pz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pierMats.push(dummy.matrix.clone());
    }
    const ey = groundHeightAt(bx, bz);
    dummy.position.set(bx, Number.isFinite(ey) ? ey : 0, bz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    pierMats.push(dummy.matrix.clone());
  }

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const insts: THREE.InstancedMesh[] = [];
  const makeInst = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[]) => {
    geos.push(geo);
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    inst.castShadow = false;
    inst.receiveShadow = false;
    for (let i = 0; i < list.length; i++) inst.setMatrixAt(i, list[i]!);
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
    insts.push(inst);
  };

  if (style === "lingnan-wall") {
    const plasterMat = new THREE.MeshStandardMaterial({ color: 0xe8e2d4, roughness: 0.72, metalness: 0.03 });
    const tileCapMat = new THREE.MeshStandardMaterial({ color: 0x38434a, roughness: 0.45, metalness: 0.12 });
    mats.push(plasterMat, tileCapMat);
    const wallGeo = new THREE.BoxGeometry(1, 2.65, 0.42);
    wallGeo.translate(0, 1.325, 0);
    const capGeo = new THREE.BoxGeometry(1, 0.26, 0.68);
    capGeo.translate(0, 2.78, 0);
    const pierGeo = new THREE.BoxGeometry(0.68, 3.05, 0.68);
    pierGeo.translate(0, 1.525, 0);
    makeInst(wallGeo, plasterMat, bayMats);
    makeInst(capGeo, tileCapMat, bayMats);
    makeInst(pierGeo, plasterMat, pierMats);
  } else {
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd9cfb8, roughness: 0.62, metalness: 0.05 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x262d34, roughness: 0.38, metalness: 0.72 });
    mats.push(stoneMat, ironMat);
    const plinthGeo = new THREE.BoxGeometry(1, 1.05, 0.44);
    plinthGeo.translate(0, 0.525, 0);
    const grilleGeo = new THREE.BoxGeometry(1, 1.65, 0.08);
    grilleGeo.translate(0, 1.88, 0);
    const pierGeo = new THREE.BoxGeometry(0.72, 2.95, 0.72);
    pierGeo.translate(0, 1.475, 0);
    makeInst(plinthGeo, stoneMat, bayMats);
    makeInst(grilleGeo, ironMat, bayMats);
    makeInst(pierGeo, stoneMat, pierMats);
  }

  return {
    group,
    dispose() {
      for (const i of insts) i.dispose();
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}

/**
 * Zero-PointLight GPU-instanced scenic park street lamps & ground architectural uplight spotlights
 * ringing every flagship landmark and entrance promenade across all 11 GBA cities.
 */
function buildScenicParkLighting(
  siteX: number,
  siteZ: number,
  siteSpan: number,
  gateX: number,
  gateZ: number,
  fx: number,
  fz: number,
  style: GateStyle,
  groundHeightAt: (x: number, z: number) => number,
  compact = false,
): { refresh: (lanes: StreetClearance) => void; group: THREE.Group; setNightFactor: (night: number) => void; dispose: () => void } {
  const group = new THREE.Group();
  const rx = -fz;
  const rz = fx;
  const dummy = new THREE.Object3D();

  // 1. Ornamental park street lamp posts flanking the entrance promenade + ringing the scenic park loop
  const lampPts: Array<[number, number]> = [];
  for (const d of compact ? [-2] : [-12, -2, 8, 18]) {
    for (const side of [-1, 1]) {
      lampPts.push([gateX + fx * d + rx * side * 9.5, gateZ + fz * d + rz * side * 9.5]);
    }
  }
  const lampRingR = Math.max(22, siteSpan * 0.68 + 8.5);
  for (let k = 0; !compact && k < 10; k++) {
    const a = (k * Math.PI * 2) / 10;
    lampPts.push([siteX + Math.cos(a) * lampRingR, siteZ + Math.sin(a) * lampRingR]);
  }
  // 2. 6 inward-angled ground architectural uplights ringing the hero landmark + 2 washing the gate
  const uplightR = Math.max(14, siteSpan * 0.54 + 3.2);
  const uplightPts: Array<{ x: number; z: number; tx: number; tz: number; h: number; r: number }> = [
    { x: gateX - rx * 6.5 + fx * 2.4, z: gateZ - rz * 6.5 + fz * 2.4, tx: gateX - rx * 6.5, tz: gateZ - rz * 6.5, h: 9.0, r: 1.9 },
    { x: gateX + rx * 6.5 + fx * 2.4, z: gateZ + rz * 6.5 + fz * 2.4, tx: gateX + rx * 6.5, tz: gateZ + rz * 6.5, h: 9.0, r: 1.9 },
  ];
  for (let k = 0; !compact && k < 6; k++) {
    const a = k * (Math.PI * 2) / 6;
    uplightPts.push({
      x: siteX + Math.cos(a) * uplightR,
      z: siteZ + Math.sin(a) * uplightR,
      tx: siteX,
      tz: siteZ,
      h: 13.5,
      r: 2.8,
    });
  }

  let beamAlphaTex: THREE.CanvasTexture | null = null;
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = 4;
    c.height = 64;
    const ctx = c.getContext("2d");
    if (ctx) {
      const g = ctx.createLinearGradient(0, 0, 0, 64);
      g.addColorStop(0.0, "rgba(255,255,255,0.0)");
      g.addColorStop(0.45, "rgba(255,255,255,0.22)");
      g.addColorStop(0.85, "rgba(255,255,255,0.75)");
      g.addColorStop(1.0, "rgba(255,255,255,1.0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 4, 64);
    }
    beamAlphaTex = new THREE.CanvasTexture(c);
  }

  const warmTint = style === "coastal-modern" ? 0x9ceeff : 0xffd782;
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x262c32, roughness: 0.35, metalness: 0.78 });
  const globeMat = new THREE.MeshStandardMaterial({ color: 0xfff2d0, emissive: warmTint, emissiveIntensity: 1.65, roughness: 0.18 });
  const poolMat = new THREE.MeshBasicMaterial({
    color: warmTint,
    transparent: true,
    opacity: 0.18,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const beamMat = new THREE.MeshBasicMaterial({
    color: warmTint,
    alphaMap: beamAlphaTex,
    transparent: true,
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const postGeo = new THREE.CylinderGeometry(0.06, 0.10, 3.5, 8);
  postGeo.translate(0, 1.75, 0);
  const globeGeo = new THREE.SphereGeometry(0.22, 10, 8);
  globeGeo.translate(0, 3.62, 0);
  const poolGeo = new THREE.CircleGeometry(3.0, 14);
  poolGeo.rotateX(-Math.PI / 2);
  poolGeo.translate(0, 0.06, 0);
  const fixGeo = new THREE.CylinderGeometry(0.22, 0.26, 0.16, 10);
  fixGeo.translate(0, 0.08, 0);
  const coneGeo = new THREE.CylinderGeometry(1.0, 0.16, 1.0, 10, 1, true);
  coneGeo.translate(0, 0.5, 0);

  const postInst = new THREE.InstancedMesh(postGeo, poleMat, lampPts.length);
  const globeInst = new THREE.InstancedMesh(globeGeo, globeMat, lampPts.length);
  const poolInst = new THREE.InstancedMesh(poolGeo, poolMat, lampPts.length);
  const refresh = (lanes: StreetClearance) => {
    let count = 0;
    for (const [lx,lz] of lampPts) {
      if (insideReach(lx,lz) || lanes.overlaps(lx,lz,0.55,true)) continue;
      const ly = groundHeightAt(lx,lz);
      dummy.position.set(lx, Number.isFinite(ly) ? ly : 0, lz);
      dummy.rotation.set(0,0,0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      for (const mesh of [postInst, globeInst, poolInst]) mesh.setMatrixAt(count, dummy.matrix);
      count++;
    }
    for (const mesh of [postInst, globeInst, poolInst]) {
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  };

  const fixInst = new THREE.InstancedMesh(fixGeo, poleMat, uplightPts.length);
  const beamInst = new THREE.InstancedMesh(coneGeo, beamMat, uplightPts.length);
  for (let i = 0; i < uplightPts.length; i++) {
    const u = uplightPts[i]!;
    const uy = groundHeightAt(u.x, u.z);
    const aimYaw = Math.atan2(u.tx - u.x, u.tz - u.z);
    dummy.position.set(u.x, Number.isFinite(uy) ? uy : 0, u.z);
    dummy.rotation.order = "YXZ";
    dummy.rotation.set(0.38, aimYaw, 0); // Tilt 22° inward onto the landmark facade!
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    fixInst.setMatrixAt(i, dummy.matrix);
    dummy.scale.set(u.r, u.h, u.r);
    dummy.updateMatrix();
    beamInst.setMatrixAt(i, dummy.matrix);
  }

  const insts = [postInst, globeInst, poolInst, fixInst, beamInst];
  for (const inst of insts) {
    inst.castShadow = false;
    inst.receiveShadow = false;
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  }

  // Start OFF in daytime; smoothly turn on only at dusk/night via setNightFactor()!
  poolInst.visible = false;
  beamInst.visible = false;
  globeMat.emissiveIntensity = 0;

  return {
    group, refresh,
    setNightFactor(night: number) {
      const active = night >= 0.16;
      const strength = active ? Math.min(1, (night - 0.16) / 0.45) : 0;
      poolInst.visible = active;
      beamInst.visible = active;
      globeMat.emissiveIntensity = strength * 1.65;
      poolMat.opacity = strength * 0.18;
      beamMat.opacity = strength * 0.13;
    },
    dispose() {
      for (const inst of insts) inst.dispose();
      postGeo.dispose(); globeGeo.dispose(); poolGeo.dispose(); fixGeo.dispose(); coneGeo.dispose();
      poleMat.dispose(); globeMat.dispose(); poolMat.dispose(); beamMat.dispose();
      beamAlphaTex?.dispose();
    },
  };
}

export function createGbaScenicParks(
  parent: THREE.Group,
  allSites: readonly GbaLandmarkSite[],
  groundHeightAt: (x: number, z: number) => number,
  physics?: PhysicsWorld,
) {
  const root = new THREE.Group();
  root.name = "gba-11city-scenic-parks";
  parent.add(root);

  const siteById = new Map<string, GbaLandmarkSite>();
  for (const s of allSites) siteById.set(s.id, s);

  // Shared 5-species HD Blender tree template cache (loaded lazily on first nearby scenic park)
  const loader = createGLTFLoader();
  const speciesCache = new Map<SpeciesKey, Promise<CachedSpeciesTemplate | null>>();
  const loadSpecies = (key: SpeciesKey): Promise<CachedSpeciesTemplate | null> => {
    const existing = speciesCache.get(key);
    if (existing) return existing;
    const def = TREE_SPECIES.find((s) => s.key === key)!;
    const promise = loader.loadAsync(def.url).then((gltf) => {
      const tpl = gltf.scene;
      tpl.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(tpl);
      const rawH = Math.max(0.5, box.max.y - box.min.y);
      const normScale = def.targetH / rawH;
      const baseYOffset = -box.min.y * normScale;
      const parts: CachedSpeciesTemplate["parts"] = [];
      tpl.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
        const mat = Array.isArray(obj.material) ? obj.material[0]! : obj.material;
        if (mat instanceof THREE.MeshStandardMaterial && mat.map && mat.transparent && mat.opacity === 1 && mat.alphaTest === 0) {
          // The tree atlases use alpha to cut out leaf silhouettes. Write
          // depth for the leaves and let MSAA smooth their edges, so each
          // crown no longer blends both sides of every overlapping leaf card.
          mat.transparent = false;
          mat.depthWrite = true;
          mat.alphaTest = 0.36;
          mat.alphaToCoverage = true;
        }
        parts.push({ geometry: obj.geometry, material: mat, localMatrix: obj.matrixWorld.clone() });
      });
      return { normScale, baseYOffset, parts };
    }).catch(() => null);
    speciesCache.set(key, promise);
    return promise;
  };

  interface LivePark {
    spec: ScenicParkSpec;
    site: { x: number; z: number; span?: number };
    group: THREE.Group;
    built: boolean;
    refreshRoads?: () => void;
    gateDispose: (() => void) | null;
    setLightingNight: ((night: number) => void) | null;
    tickFountain: ((dt: number) => void) | null;
    instancedMeshes: THREE.InstancedMesh[];
  }

  let currentNightFactor = 0;
  let lanes = new StreetClearance();
  let vegetationReserved: ((x:number,z:number,radius:number,height:number)=>boolean) | undefined;
  const treeBatches: { refresh: () => void; dispose: () => void }[] = [];
  const parks: LivePark[] = [];
  TICKETED_PARK_ZONES.length = 0;
  for (const spec of SCENIC_PARK_SPECS) {
    const site = siteById.get(spec.siteId);
    if (!site) continue;
    if (spec.enclosure === "lingnan-wall" || spec.enclosure === "iron-wall") {
      const gateDist = spec.gateDistM ?? Math.max(24, (site.span ?? 36) * 0.55 + 14);
      TICKETED_PARK_ZONES.push({ x: site.x, z: site.z, r: gateDist + 4 });
    }
    const group = new THREE.Group();
    group.name = `gba-scenic-park-${spec.siteId}`;
    group.visible = false;
    root.add(group);
    parks.push({ spec, site, group, built: false, gateDispose: null, setLightingNight: null, tickFountain: null, instancedMeshes: [] });
  }

  // Auto-generate Window-of-the-World-grade scenic parks for every remaining spot in ALL_GBA_SCENIC_SPOTS
  // that does not already have a bespoke park within 140m (skipping open public piers/airports/narrow historic steps).
  const SKIP_AUTO_GATE_RE = /大三巴|钟楼|鐘樓|中环海滨摩天轮|宝安国际机场|无边际泳池|世界之窗/;
  const WATERFALL_SPOT_RE = /山|瀑|潭|湖|峡|岩|岭|溪|林|植物园|大佛|昂坪|生态/;
  const EURO_SPOT_RE = /迪士尼|长隆|威尼斯|巴黎人|欧|茵特拉根|玛雅|海洋王国|欢乐谷/;
  const LINGNAN_SPOT_RE = /古城|古镇|古村|祠|寺|庙|书院|园林|园|山|岭|碉楼|祖庙|清晖|可园|牌坊|故居|大佛|昂坪|塔|院/;

  // Also upgrade existing hand-authored mountain/waterfall/lake parks with animated cliffside waterfalls
  for (const p of parks) {
    if (!p.spec.hasFountain && !p.spec.hasWaterfall && WATERFALL_SPOT_RE.test(p.spec.titleZh.replace(/\s+/g, ""))) {
      p.spec = { ...p.spec, hasWaterfall: true };
    }
  }

  const pickAutoGateStyle = (spot: ScenicTicketSpec): GateStyle => {
    if (spot.cityId === "mo") return "macau-portuguese";
    if (EURO_SPOT_RE.test(spot.name)) return "european-town";
    if (LINGNAN_SPOT_RE.test(spot.name) || spot.actionKind === "hiking_sunrise" || spot.actionKind === "hiking_nightview" || spot.actionKind === "cable_car") {
      return "lingnan-paifang";
    }
    return "coastal-modern";
  };

  const pickAutoWeights = (spot: ScenicTicketSpec): Partial<Record<SpeciesKey, number>> => {
    if (spot.actionKind === "swimming" || spot.actionKind === "fishing" || spot.actionKind === "yacht" || spot.actionKind === "speedboat") {
      return { palm: 0.52, flamboyant: 0.20, kapok: 0.16, terminalia: 0.12 };
    }
    if (LINGNAN_SPOT_RE.test(spot.name)) {
      return { banyan: 0.42, kapok: 0.24, jacaranda: 0.18, terminalia: 0.16 };
    }
    return { palm: 0.30, banyan: 0.28, flamboyant: 0.22, jacaranda: 0.20 };
  };

  const existingCenters: Array<{ x: number; z: number }> = [
    { x: 1876, z: 1114 }, // Window of the World (handled by windowOfTheWorldPark.ts)
  ];
  for (const p of parks) existingCenters.push({ x: p.site.x, z: p.site.z });

  for (const spot of ALL_GBA_SCENIC_SPOTS) {
    if (spot.cityId === "all" || SKIP_AUTO_GATE_RE.test(spot.name)) continue;
    const gps = SCENIC_SPOT_GPS[spot.id];
    if (!gps) continue;
    const enu = gbaLatLonToEnu(gps.lat, gps.lon);
    if (existingCenters.some((c) => Math.hypot(c.x - enu.x, c.z - enu.z) < 140)) continue;
    existingCenters.push({ x: enu.x, z: enu.z });

    const shortTitle = spot.name.split(/[·&（(]/)[0]!.trim();
    const spacedZh = shortTitle.length <= 7 ? shortTitle.split("").join(" ") : shortTitle;
    const isWaterfall = WATERFALL_SPOT_RE.test(spot.name) || spot.actionKind === "hiking_sunrise" || spot.actionKind === "cable_car";
    const isFountain = !isWaterfall && (spot.actionKind === "coaster" || spot.actionKind === "ferris" || spot.actionKind === "disneyland" || spot.actionKind === "city_tour_ferris" || /广场|湾|塔|乐园|港/.test(spot.name));

    const autoSpec: ScenicParkSpec = {
      siteId: `auto-scenic-${spot.id}`,
      region: spot.cityId,
      titleZh: spacedZh,
      titleEn: `${spot.cityName} · GBA SCENIC PARK`,
      gateStyle: pickAutoGateStyle(spot),
      hasFountain: isFountain,
      hasWaterfall: isWaterfall,
      frontDir: [0, 1],
      gateDistM: 28,
      treeCount: 48,
      speciesWeights: pickAutoWeights(spot),
    };
    const group = new THREE.Group();
    group.name = `gba-scenic-park-${autoSpec.siteId}`;
    group.visible = false;
    root.add(group);
    parks.push({
      spec: autoSpec,
      site: { x: enu.x, z: enu.z, span: 34 },
      group,
      built: false,
      gateDispose: null,
      setLightingNight: null,
      tickFountain: null,
      instancedMeshes: [],
    });
  }

  let disposed = false;

  const buildPark = (park: LivePark) => {
    if (park.built || disposed) return;
    park.built = true;
    const { spec, site, group } = park;

    const dirLen = Math.hypot(spec.frontDir[0], spec.frontDir[1]) || 1;
    const fx = spec.frontDir[0] / dirLen;
    const fz = spec.frontDir[1] / dirLen;
    const rx = -fz;
    const rz = fx;
    const gateDist = spec.gateDistM ?? Math.max(24, (site.span ?? 36) * 0.55 + 14);
    const gateX = site.x + fx * gateDist;
    const gateZ = site.z + fz * gateDist;
    const gateYaw = Math.atan2(fx, fz);

    // 1. Build iconic Entrance Gate facing outward along frontDir
    const gate = buildScenicGate(spec);
    const gateY = groundHeightAt(gateX, gateZ);
    const baseGateY = Number.isFinite(gateY) ? gateY : 0;
    gate.group.position.set(gateX, baseGateY, gateZ);
    gate.group.rotation.y = gateYaw;
    gate.group.updateMatrixWorld(true);
    gate.group.traverse((o) => { o.matrixAutoUpdate = false; });
    group.add(gate.group);

    // 1a. Textured stone flagstone entrance plaza apron & axial ceremonial promenade + granite planter borders
    const promLen = Math.max(18, gateDist - 4);
    const apronGeo = new THREE.PlaneGeometry(22, promLen + 14);
    const apronUvs = apronGeo.attributes.uv as THREE.BufferAttribute;
    for (let ui = 0; ui < apronUvs.count; ui++) {
      apronUvs.setXY(ui, apronUvs.getX(ui) * 5.5, apronUvs.getY(ui) * ((promLen + 14) / 3.6));
    }
    const apronMat = new THREE.MeshStandardMaterial({
      color: spec.gateStyle === "macau-portuguese" ? 0xefe6d5 : 0xdad7cf,
      map: surfaceCanvas("pavers"),
      roughness: 0.86,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    const apronMesh = new THREE.Mesh(apronGeo, apronMat);
    apronMesh.rotation.order = "YXZ";
    apronMesh.rotation.y = gateYaw;
    apronMesh.rotation.x = -Math.PI / 2;
    const midPromX = site.x + fx * (gateDist * 0.55 + 3);
    const midPromZ = site.z + fz * (gateDist * 0.55 + 3);
    apronMesh.position.set(midPromX, baseGateY + 0.022, midPromZ);
    apronMesh.receiveShadow = true;
    apronMesh.matrixAutoUpdate = false;
    apronMesh.updateMatrix();
    group.add(apronMesh);
    const apronDispose = () => {
      apronGeo.dispose();
      apronMat.dispose();
    };

    // 1b. Add authentic courtyard/perimeter wall ONLY for genuinely enclosed gardens & campuses
    let wallDispose: (() => void) | null = null;
    if (spec.enclosure === "lingnan-wall" || spec.enclosure === "iron-wall") {
      const wall = buildGardenEnclosure(site.x, site.z, gateDist, fx, fz, spec.enclosure, groundHeightAt, physics);
      wall.group.updateMatrixWorld(true);
      wall.group.traverse((o) => { o.matrixAutoUpdate = false; });
      group.add(wall.group);
      wallDispose = wall.dispose;
    }
    // 1c. Add zero-PointLight park garden lamps & ground architectural uplight spotlights
    const lighting = buildScenicParkLighting(
      site.x, site.z, site.span ?? 36, gateX, gateZ, fx, fz, spec.gateStyle, groundHeightAt, spec.compactEntrance,
    );
    park.refreshRoads = () => lighting.refresh(lanes);
    park.refreshRoads();
    lighting.setNightFactor(currentNightFactor);
    lighting.group.updateMatrixWorld(true);
    lighting.group.traverse((o) => { o.matrixAutoUpdate = false; });
    group.add(lighting.group);
    park.setLightingNight = lighting.setNightFactor;

    // 1d. Optional animated 3D plaza musical fountain (1 GPU InstancedMesh draw call, only animated when nearby!)
    let fountainDispose: (() => void) | null = null;
    if (spec.hasFountain) {
      const fX = gateX + fx * 12;
      const fZ = gateZ + fz * 12;
      const fY = groundHeightAt(fX, fZ);
      const baseY = Number.isFinite(fY) ? fY : 0;
      const basinGeo = new THREE.CylinderGeometry(4.8, 5.1, 0.55, 24);
      const waterGeo = new THREE.CylinderGeometry(4.4, 4.4, 0.58, 24);
      const basinMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c6, roughness: 0.58, metalness: 0.06 });
      const waterMat = new THREE.MeshStandardMaterial({ color: 0x2692ba, roughness: 0.14, metalness: 0.25 });
      const basin = new THREE.Mesh(basinGeo, basinMat);
      basin.position.set(fX, baseY + 0.28, fZ);
      basin.matrixAutoUpdate = false;
      basin.updateMatrix();
      const water = new THREE.Mesh(waterGeo, waterMat);
      water.position.set(fX, baseY + 0.30, fZ);
      water.matrixAutoUpdate = false;
      water.updateMatrix();
      group.add(basin, water);

      const JETS = 10;
      const DROPS = 5;
      const dropGeo = new THREE.SphereGeometry(0.11, 6, 5);
      const dropMat = new THREE.MeshBasicMaterial({ color: 0xe6f8ff, transparent: true, opacity: 0.84, depthWrite: false });
      const fInst = new THREE.InstancedMesh(dropGeo, dropMat, (JETS + 1) * DROPS);
      fInst.name = `scenic-fountain-${spec.siteId}`;
      fInst.castShadow = false;
      fInst.receiveShadow = false;
      fInst.frustumCulled = false;
      group.add(fInst);

      const fDummy = new THREE.Object3D();
      let fElapsed = 0;
      const tick = (dt: number) => {
        fElapsed += Math.min(0.05, Math.max(0, dt));
        let idx = 0;
        for (let d = 0; d < DROPS; d++) {
          const ph = (fElapsed * 1.15 + d / DROPS) % 1;
          const y = baseY + 0.75 + 4.8 * (4 * ph * (1 - ph));
          const ang = d * 1.9 + fElapsed * 0.8;
          const sc = 0.75 + Math.sin(ph * Math.PI) * 0.6;
          fDummy.position.set(fX + Math.cos(ang) * ph * 0.55, y, fZ + Math.sin(ang) * ph * 0.55);
          fDummy.scale.set(sc * 0.9, sc * 1.6, sc * 0.9);
          fDummy.updateMatrix();
          fInst.setMatrixAt(idx++, fDummy.matrix);
        }
        for (let j = 0; j < JETS; j++) {
          const a = (j / JETS) * Math.PI * 2;
          const ca = Math.cos(a), sa = Math.sin(a);
          for (let d = 0; d < DROPS; d++) {
            const ph = (fElapsed * 0.9 + d / DROPS + (j % 3) * 0.18) % 1;
            const r = 0.35 + ph * 3.8;
            const y = baseY + 0.65 + 3.0 * (4 * ph * (1 - ph));
            const sc = 0.65 + Math.sin(ph * Math.PI) * 0.5;
            fDummy.position.set(fX + ca * r, y, fZ + sa * r);
            fDummy.scale.set(sc, sc * 1.35, sc);
            fDummy.updateMatrix();
            fInst.setMatrixAt(idx++, fDummy.matrix);
          }
        }
        fInst.instanceMatrix.needsUpdate = true;
      };
      tick(0);
      park.refreshRoads = () => {
        lighting.refresh(lanes);
        const clear = !insideReach(fX,fZ) && !lanes.overlaps(fX,fZ,5.45,true);
        basin.visible = water.visible = fInst.visible = clear;
        park.tickFountain = clear ? tick : null;
      };
      park.refreshRoads();
      fountainDispose = () => {
        fInst.dispose();
        basinGeo.dispose(); waterGeo.dispose(); dropGeo.dispose();
        basinMat.dispose(); waterMat.dispose(); dropMat.dispose();
      };
    }

    // 1e. Optional animated 3D Lingnan rockery waterfall + stone-rimmed turquoise pond for mountain/lake/garden parks
    let waterfallDispose: (() => void) | null = null;
    if (spec.hasWaterfall) {
      const wf = createScenicWaterfall(6.4, 3.2, true);
      const wfX = site.x + rx * 28 - fx * 12;
      const wfZ = site.z + rz * 28 - fz * 12;
      const wfY = groundHeightAt(wfX, wfZ);
      wf.group.position.set(wfX, Number.isFinite(wfY) ? wfY : 0, wfZ);
      wf.group.rotation.y = gateYaw - 0.35;
      group.add(wf.group);
      const prevTick = park.tickFountain;
      park.tickFountain = (dt: number) => {
        prevTick?.(dt);
        wf.update(dt);
      };
      waterfallDispose = () => wf.dispose();
    }

    park.gateDispose = () => {
      gate.dispose();
      apronDispose();
      wallDispose?.();
      lighting.dispose();
      fountainDispose?.();
      waterfallDispose?.();
    };

    // 2. Plan landscaped Entrance Boulevard + Scenic Perimeter Grove trees
    const rand = mulberry32(hashString(spec.siteId));
    const nearbySites = allSites.filter(
      (s) => Math.hypot(s.x - site.x, s.z - site.z) < 220,
    );
    const placed: Array<{ x: number; z: number }> = [];
    const bySpecies: Record<SpeciesKey, Array<{ x: number; z: number; scale: number; yaw: number }>> = {
      palm: [],
      banyan: [],
      flamboyant: [],
      kapok: [],
      terminalia: [],
      jacaranda: [],
    };

    const weightedKeys: Array<{ key: SpeciesKey; acc: number }> = [];
    let totalW = 0;
    for (const [k, w] of Object.entries(spec.speciesWeights) as Array<[SpeciesKey, number]>) {
      if (w > 0) {
        totalW += w;
        weightedKeys.push({ key: k, acc: totalW });
      }
    }
    const pickSpecies = (): SpeciesKey => {
      const r = rand() * (totalW || 1);
      for (const item of weightedKeys) if (r <= item.acc) return item.key;
      return "banyan";
    };

    const isClear = (x: number, z: number, minGap = 8.5): boolean => {
      if (insideReach(x,z) || lanes.overlaps(x,z,2.4,true)) return false;
      // Clear entrance gate plaza apron
      const gx = (x - gateX) * rx + (z - gateZ) * rz;
      const gz = (x - gateX) * fx + (z - gateZ) * fz;
      if (Math.abs(gx) < 15.5 && Math.abs(gz) < 8.5) return false;
      // Clear every nearby landmark footprint (diagonal corner radius span * 0.78 + 7.5m
      // so NO tree trunk or branch ever clips into a square stone plinth or courtyard!)
      for (let i = 0; i < nearbySites.length; i++) {
        const s = nearbySites[i]!;
        const clearR = Math.max(12, (s.span ?? 24) * 0.78 + 7.5);
        if ((x - s.x) ** 2 + (z - s.z) ** 2 < clearR * clearR) return false;
      }
      const gap2 = minGap * minGap;
      for (let i = 0; i < placed.length; i++) {
        const p = placed[i]!;
        if ((x - p.x) ** 2 + (z - p.z) ** 2 < gap2) return false;
      }
      // Avoid clipping into existing bus shelters, kiosks, or street booths (one-time build check)
      if (physics) {
        const gy = groundHeightAt(x, z);
        const baseY = Number.isFinite(gy) ? gy : 0;
        const hit = physics.world.castRay(
          new physics.rapier.Ray({ x, y: baseY + 5.2, z }, { x: 0, y: -1, z: 0 }),
          4.8,
          true,
          undefined,
          undefined,
          undefined,
          undefined,
          (col) => !col.isSensor() && col.shapeType() !== physics.rapier.ShapeType.Capsule,
        );
        if (hit && baseY + 5.2 - hit.timeOfImpact > baseY + 0.45) return false;
      }
      return true;
    };

    const addTree = (sp: SpeciesKey, x: number, z: number, sMin: number, sMax: number, minGap = 8.5): boolean => {
      if (!isClear(x, z, minGap)) return false;
      placed.push({ x, z });
      bySpecies[sp].push({
        x,
        z,
        scale: sMin + rand() * (sMax - sMin),
        yaw: rand() * Math.PI * 2,
      });
      return true;
    };

    // Symmetrical flanking trees along the Entrance Gate promenade
    const promSpecies: SpeciesKey = (spec.speciesWeights.palm ?? 0) >= 0.3 ? "palm" : "banyan";
    for (const d of [-10, 6, 16, 26]) {
      for (const side of [-1, 1]) {
        const tx = gateX + fx * d + rx * side * 12.5;
        const tz = gateZ + fz * d + rz * side * 12.5;
        addTree(promSpecies, tx, tz, 0.92, 1.14, 7.5);
      }
    }

    // Full lush concentric park canopy ring framing the landmark & scenic plaza
    const innerR = Math.max(20, (site.span ?? 36) * 0.58 + 7);
    const outerR = innerR + 58;
    let added = placed.length;
    for (let attempt = 0; attempt < spec.treeCount * 10 && added < spec.treeCount; attempt++) {
      const ang = rand() * Math.PI * 2;
      const rad = innerR + Math.sqrt(rand()) * (outerR - innerR);
      const tx = site.x + Math.cos(ang) * rad;
      const tz = site.z + Math.sin(ang) * rad;
      if (addTree(pickSpecies(), tx, tz, 0.84, 1.22, 10.5)) {
        added++;
      }
    }

    // Instantiate GPU InstancedMeshes per species using shared GLB cache
    const dummy = new THREE.Object3D();
    const partMat = new THREE.Matrix4();
    for (const sp of TREE_SPECIES) {
      const list = bySpecies[sp.key];
      if (!list.length) continue;
      void loadSpecies(sp.key).then((tpl) => {
        if (!tpl || disposed) return;
        if (!tpl.parts.length) return;
        const meshes = tpl.parts.map(part => {
          const inst = new THREE.InstancedMesh(part.geometry, part.material, list.length);
          inst.name = `scenic-${spec.siteId}-${sp.key}`;
          group.add(inst);
          park.instancedMeshes.push(inst);
          return inst;
        });
        const trunks = new Map<number, ReturnType<typeof addScenicTreeCollider>>();
        // Road tiles can arrive after the GLB. Compact every part in lockstep
        // and retire the physics body at the same time as the visible trunk.
        const refresh = () => {
          let count = 0;
          list.forEach((p,i) => {
            if (insideReach(p.x,p.z) || lanes.overlaps(p.x,p.z,2.4,true) || vegetationReserved?.(p.x,p.z,5*p.scale,14*p.scale)) {
              const trunk = trunks.get(i);
              if (trunk) physics?.world.removeCollider(trunk,true);
              trunks.delete(i);
              return;
            }
            const gy = groundHeightAt(p.x,p.z) || 0;
            if (physics && !trunks.has(i)) trunks.set(i,addScenicTreeCollider(physics,p.x,gy,p.z,p.scale,sp.key==="palm"));
            dummy.position.set(p.x,gy+tpl.baseYOffset*p.scale,p.z);
            dummy.rotation.set(0,p.yaw,0);
            dummy.scale.setScalar(tpl.normScale*p.scale);
            dummy.updateMatrix();
            meshes.forEach((mesh,j) => {
              partMat.multiplyMatrices(dummy.matrix,tpl.parts[j]!.localMatrix);
              mesh.setMatrixAt(count,partMat);
            });
            count++;
          });
          for (const mesh of meshes) {
            mesh.count = count;
            mesh.instanceMatrix.needsUpdate = true;
            mesh.computeBoundingSphere();
          }
        };
        refresh();
        treeBatches.push({ refresh, dispose() {
          for (const trunk of trunks.values()) physics?.world.removeCollider(trunk,true);
          trunks.clear();
        } });
      });
    }
  };

  return {
    setRoads(roads: readonly SliceRoad[], reserved?: typeof vegetationReserved) {
      vegetationReserved = reserved;
      lanes = new StreetClearance();
      for (const road of roads) lanes.add(road);
      for (const park of parks) park.refreshRoads?.();
      for (const batch of treeBatches) batch.refresh();
    },
    setNightFactor(night: number) {
      currentNightFactor = night;
      for (let i = 0; i < parks.length; i++) {
        parks[i]!.setLightingNight?.(night);
      }
    },
    update(focus: { x: number; z: number }, enabledRegions: ReadonlySet<WorldRegionId> | null, dt = 0) {
      for (let i = 0; i < parks.length; i++) {
        const park = parks[i]!;
        const regOk = !enabledRegions || enabledRegions.has(park.spec.region);
        const near = regOk && Math.hypot(focus.x - park.site.x, focus.z - park.site.z) < ACTIVE_RADIUS_M;
        park.group.visible = near;
        if (near) {
          if (!park.built) buildPark(park);
          if (dt > 0) park.tickFountain?.(dt);
        }
      }
    },
    dispose() {
      disposed = true;
      for (const batch of treeBatches) batch.dispose();
      for (const park of parks) {
        park.gateDispose?.();
        for (const m of park.instancedMeshes) m.dispose();
        park.group.removeFromParent();
      }
      root.removeFromParent();
    },
  };
}
