/**
 * Procedural Realistic GBA Citizen Identity Generator (M07 + M12).
 *
 * Automatically generates distinct, non-repeating Greater Bay Area citizens with
 * realistic names, professions, anthropometric body proportions, natural skin/hair
 * palettes, muted real-world urban fashion outfits (zero neon/cartoon clones),
 * accessories, and natural individual walking pace.
 */

import type { Npc } from "../../data";
import type { Vec3Like } from "./character";
import type { NpcCastEntry, NpcRole } from "./npcs";

const SURNAMES = ["陈", "林", "黄", "张", "李", "王", "吴", "刘", "蔡", "杨", "许", "郑", "谢", "郭", "洪", "曾", "周", "梁", "何", "罗", "邓", "叶", "苏", "潘"];
const MALE_GIVEN = ["子轩", "浩然", "嘉豪", "俊杰", "志明", "家辉", "伟强", "宇航", "铭轩", "思源", "文博", "启明", "景行", "明远"];
const FEMALE_GIVEN = ["诗琪", "嘉欣", "思敏", "婉婷", "雨萱", "芷若", "咏琳", "欣怡", "若汐", "可欣", "语嫣", "清妍", "晓彤", "静怡"];

const ARCHETYPES: ReadonlyArray<{
  job: string;
  emoji: string;
  role: NpcRole;
  shirtPalette: number[];
  pantsPalette: number[];
  accessories: Array<Npc["accessory"]>;
  line: string;
}> = [
  { job: "硬件架构师", emoji: "💻", role: "commuter", shirtPalette: [0x2b3440, 0x1e3a5f, 0x4b5563, 0xdbeafe], pantsPalette: [0x1f242b, 0x2a313b, 0x4b463d], accessories: ["glasses", "backpack"], line: "刚从南山科技园开完评审会，打算去楼下买杯美式透透气。" },
  { job: "投行分析师", emoji: "📊", role: "commuter", shirtPalette: [0x1e293b, 0x273449, 0xf1f5f9, 0x334155], pantsPalette: [0x181c24, 0x262b36], accessories: ["briefcase", "glasses"], line: "深港两地通勤早就习惯了，一会儿还得看收盘数据。" },
  { job: "建筑设计师", emoji: "📐", role: "wanderer", shirtPalette: [0xb47b4e, 0x52525b, 0xe7e0d2, 0x3f3f46], pantsPalette: [0x1c1917, 0x292524, 0x4a4238], accessories: ["glasses", "tote"], line: "这片街区的天际线和立面比例挺耐看，出来拍几张光影参考。" },
  { job: "精品咖啡师", emoji: "☕", role: "wanderer", shirtPalette: [0x5c4a3d, 0x2f5241, 0xefe7dc, 0x8c5a3c], pantsPalette: [0x292524, 0x3b3530, 0x5a5246], accessories: ["none", "tote", "cap"], line: "午后换班出来走走，今天新烘了一批耶加雪菲豆子。" },
  { job: "纪实摄影师", emoji: "📷", role: "wanderer", shirtPalette: [0x3d5a45, 0xa84432, 0x57534e, 0xc27832], pantsPalette: [0x27272a, 0x4b463d, 0x2c3e50], accessories: ["backpack", "cap"], line: "蹲一下黄昏的逆光，大湾区海风吹过来特别出片。" },
  { job: "律所顾问", emoji: "⚖️", role: "commuter", shirtPalette: [0x1f2937, 0x4c1d3d, 0xe5e7eb, 0x243447], pantsPalette: [0x18181b, 0x27272a], accessories: ["briefcase", "glasses"], line: "刚处理完跨境商事合同，顺路去附近吃个简餐。" },
  { job: "医院医师", emoji: "🩺", role: "commuter", shirtPalette: [0x3b6e8c, 0x475569, 0xdbeafe, 0xf8fafc], pantsPalette: [0x1e293b, 0x334155], accessories: ["glasses", "tote"], line: "值完班出来散步放松下，提醒大家多喝水少熬夜。" },
  { job: "高校讲师", emoji: "📚", role: "wanderer", shirtPalette: [0x8b6b4a, 0x4a5568, 0xd6cfc4, 0x3f5e5a], pantsPalette: [0x2d3748, 0x3f3a34], accessories: ["glasses", "briefcase"], line: "准备去书店挑几本城市规划的新书，顺便观察街区人流。" },
  { job: "跨境买手", emoji: "🛍️", role: "wanderer", shirtPalette: [0x9e3b3b, 0xc98a5b, 0xf3e8d8, 0x2c4a6e], pantsPalette: [0x262626, 0x3b4d63, 0x4a3f35], accessories: ["tote", "none"], line: "大仟里和壹方城折扣都不错，顺便挑几件换季外套。" },
  { job: "音乐制作人", emoji: "🎧", role: "wanderer", shirtPalette: [0x262626, 0x5b3a66, 0xb85d38, 0x2f4858], pantsPalette: [0x171717, 0x2a2f3a, 0x3d4f63], accessories: ["cap", "backpack"], line: "晚上要去海滨音乐节试音，先在街上采点城市环境声。" },
  { job: "酒店经理", emoji: "🏨", role: "commuter", shirtPalette: [0x1e2530, 0x7c2d3c, 0xe4e4e7], pantsPalette: [0x17191f, 0x27272a], accessories: ["briefcase", "none"], line: "这周入住率特别高，趁空档出来巡一下周边商圈。" },
  { job: "健身教练", emoji: "🏃", role: "wanderer", shirtPalette: [0x1d6b57, 0x2563eb, 0xd97706, 0x374151], pantsPalette: [0x1f2937, 0x27272a], accessories: ["cap", "backpack"], line: "刚带完一节力量课，沿着人行道慢跑放松下心率。" },
  { job: "时尚博主", emoji: "✨", role: "wanderer", shirtPalette: [0xc24136, 0xd4a373, 0xf5ebe0, 0x2a5c6b], pantsPalette: [0x2b3a4a, 0x3a322d, 0x1f2937], accessories: ["tote", "none"], line: "宝安大仟里门口的裸眼3D大屏和街景太好拍了！" },
  { job: "外卖骑手", emoji: "🛵", role: "courier", shirtPalette: [0xeab308, 0x0284c7, 0x16a34a], pantsPalette: [0x1f2937, 0x27272a], accessories: ["helmet", "backpack"], line: "商圈午高峰单子爆了，送完这单喝口冰水！" },
  { job: "高校学生", emoji: "🎒", role: "wanderer", shirtPalette: [0xe15b64, 0x3b82f6, 0xf3d5b5, 0x4d7c5f], pantsPalette: [0x334155, 0x475569, 0x292524], accessories: ["backpack", "cap"], line: "约了同学在坪洲地铁站A口集合，去上河坊逛吃打卡。" },
  { job: "社区居民", emoji: "🌿", role: "wanderer", shirtPalette: [0x6b8e78, 0xb5836d, 0x8d99ae, 0xd6ccc2], pantsPalette: [0x3d3b38, 0x2b2d42], accessories: ["tote", "none"], line: "家就住附近，晚饭后出来在大仟里广场乘乘凉真舒服。" },
];

const SKIN_TONES = [0xf2c8a2, 0xe8b990, 0xdda87c, 0xcf9468, 0xf6d5b5, 0xc58a5e];
const HAIR_COLORS = [0x181615, 0x241d19, 0x31261f, 0x3f3026, 0x1e1e24, 0x4c3a2c];
const BUILDS: ReadonlyArray<NonNullable<Npc["build"]>> = ["slim", "average", "average", "broad", "heavy"];
const MALE_HAIRS: ReadonlyArray<NonNullable<Npc["hairStyle"]>> = ["cropped", "curls", "cropped"];
const FEMALE_HAIRS: ReadonlyArray<NonNullable<Npc["hairStyle"]>> = ["long", "ponytail", "bun", "curls"];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

/**
 * Procedurally generate `count` distinct, realistic GBA street citizens with
 * non-repeating names, varied proportions, muted urban outfits & waypoints.
 */
export function generateProceduralGbaCitizens(
  cityId: "sz" | "hk" | "hz",
  spots: readonly Vec3Like[],
  count = 14,
  usedNames?: Set<string>,
): NpcCastEntry[] {
  const seedBase = cityId === "sz" ? 202611 : cityId === "hk" ? 202622 : 202633;
  const rng = mulberry32(seedBase);
  const seen = usedNames ?? new Set<string>();
  const out: NpcCastEntry[] = [];
  if (spots.length === 0) return out;

  for (let i = 0; i < count; i++) {
    const gender: "male" | "female" = rng() < 0.52 ? "male" : "female";
    let name = "";
    for (let tries = 0; tries < 20; tries++) {
      const candidate = `${pick(rng, SURNAMES)}${pick(rng, gender === "male" ? MALE_GIVEN : FEMALE_GIVEN)}`;
      if (!seen.has(candidate)) {
        name = candidate;
        seen.add(candidate);
        break;
      }
    }
    if (!name) name = `市民${i + 1}`;

    const arch = ARCHETYPES[i % ARCHETYPES.length]!;
    const shirt = pick(rng, arch.shirtPalette);
    const pants = pick(rng, arch.pantsPalette);
    const skinTone = pick(rng, SKIN_TONES);
    const hairColor = pick(rng, HAIR_COLORS);
    const build = pick(rng, BUILDS);
    const height = Number(((gender === "male" ? 0.98 : 0.93) + rng() * 0.10).toFixed(2));
    const hairStyle = gender === "male" ? pick(rng, MALE_HAIRS) : pick(rng, FEMALE_HAIRS);
    const accessory = pick(rng, arch.accessories);
    const faceStyle: NonNullable<Npc["faceStyle"]> =
      accessory === "glasses"
        ? "glasses"
        : gender === "male" && rng() < 0.28
          ? "beard"
          : rng() < 0.18
            ? "freckles"
            : "none";

    const home = spots[i % spots.length]!;
    const wp1 = spots[(i + 2) % spots.length]!;
    const wp2 = spots[(i + 4) % spots.length]!;

    const npc: Npc = {
      name,
      job: arch.job,
      emoji: arch.emoji,
      color: shirt,
      line: arch.line,
      outfit: `${arch.job}日常通勤穿搭`,
      shirt,
      pants,
      accessory,
      gender,
      build,
      height,
      skinTone,
      hairColor,
      faceStyle,
      hairStyle,
      behavior: arch.role === "commuter" ? "commute" : "stroll",
      preferTypes: ["food", "transit"],
      cities: [cityId],
    };

    out.push({
      npc,
      role: arch.role,
      home,
      waypoints: [home, wp1, wp2],
    });
  }
  return out;
}
