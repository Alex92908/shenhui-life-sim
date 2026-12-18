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
  { job: "硬件架构师", emoji: "💻", role: "commuter", shirtPalette: [0x2b3440, 0x3b4859, 0x4b5563, 0xd1d5db], pantsPalette: [0x1f242b, 0x2a313b, 0x3b3832], accessories: ["glasses", "backpack"], line: "刚从南山科技园开完评审会，打算去楼下买杯美式透透气。" },
  { job: "投行分析师", emoji: "📊", role: "commuter", shirtPalette: [0x1e293b, 0x273449, 0xe2e8f0, 0x334155], pantsPalette: [0x181c24, 0x262b36], accessories: ["briefcase", "glasses"], line: "深港两地通勤早就习惯了，一会儿还得看收盘数据。" },
  { job: "建筑设计师", emoji: "📐", role: "wanderer", shirtPalette: [0x27272a, 0x52525b, 0xd6d3d1, 0x3f3f46], pantsPalette: [0x1c1917, 0x292524], accessories: ["glasses", "tote"], line: "这片街区的天际线和立面比例挺耐看，出来拍几张光影参考。" },
  { job: "精品咖啡师", emoji: "☕", role: "wanderer", shirtPalette: [0x44403c, 0x5c4a3d, 0xd6cfc7, 0x3a4a3f], pantsPalette: [0x292524, 0x3b3530], accessories: ["none", "tote"], line: "午后换班出来走走，今天新烘了一批耶加雪菲豆子。" },
  { job: "纪实摄影师", emoji: "📷", role: "wanderer", shirtPalette: [0x3d4838, 0x374151, 0x57534e, 0x292524], pantsPalette: [0x27272a, 0x4b463d], accessories: ["backpack", "none"], line: "蹲一下黄昏的逆光，大湾区海风吹过来特别出片。" },
  { job: "律所顾问", emoji: "⚖️", role: "commuter", shirtPalette: [0x1f2937, 0x312e42, 0xe5e7eb], pantsPalette: [0x18181b, 0x27272a], accessories: ["briefcase", "glasses"], line: "刚处理完跨境商事合同，顺路去附近吃个简餐。" },
  { job: "医院医师", emoji: "🩺", role: "commuter", shirtPalette: [0x3b5266, 0x475569, 0xdbeafe, 0xe2e8f0], pantsPalette: [0x1e293b, 0x334155], accessories: ["glasses", "tote"], line: "值完班出来散步放松下，提醒大家多喝水少熬夜。" },
  { job: "高校讲师", emoji: "📚", role: "wanderer", shirtPalette: [0x4a5568, 0x5c5346, 0xcbd5e1, 0x3f4e4f], pantsPalette: [0x2d3748, 0x3f3a34], accessories: ["glasses", "briefcase"], line: "准备去书店挑几本城市规划的新书，顺便观察街区人流。" },
  { job: "跨境买手", emoji: "🛍️", role: "wanderer", shirtPalette: [0x5b4636, 0x6b4c4c, 0xd8cfc4, 0x36454f], pantsPalette: [0x262626, 0x3b3b44], accessories: ["tote", "none"], line: "深圳香港两边跑，今天汇率和免税折扣都挺合适。" },
  { job: "音乐制作人", emoji: "🎧", role: "wanderer", shirtPalette: [0x262626, 0x3b3446, 0x4a3f35, 0x2f3e46], pantsPalette: [0x171717, 0x2a2f3a], accessories: ["none", "backpack"], line: "晚上要去海滨音乐节试音，先在街上采点城市环境声。" },
  { job: "酒店经理", emoji: "🏨", role: "commuter", shirtPalette: [0x1e2530, 0x2e3540, 0xd4d4d8], pantsPalette: [0x17191f, 0x27272a], accessories: ["briefcase", "none"], line: "这周入住率特别高，趁空档出来巡一下周边商圈。" },
  { job: "健身教练", emoji: "🏃", role: "wanderer", shirtPalette: [0x2f3e46, 0x354f52, 0x374151, 0x4b5563], pantsPalette: [0x1f2937, 0x27272a], accessories: ["none", "backpack"], line: "刚带完一节力量课，沿着人行道慢跑放松下心率。" },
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
