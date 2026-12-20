/**
 * Bay Area Life 2.0 — 3D Character Studio & Wardrobe System (`#world2`)
 *
 * Supports:
 *   - Gender & Hero Rig selection (Avaturn / Ara 3D PBR rigs + optional .vrm import)
 *   - Facial sculpting: Eyes (size, spacing, color), Ears (size), Nose (length, width),
 *     Mouth (width, smile/expression), Jaw width — drives real ARKit / VRM morph targets
 *     when present on the rig AND subtle bone/facial-prop sculpting for immediate visual feedback
 *   - Hairstyles & Hair colors
 *   - Height, shoulder width, body build & skin tone
 *   - Modular Wardrobe (top/bottom colors, headgear, eyewear, back/body gear)
 *   - 6 one-click GBA Costume Presets + localStorage persistence
 */
import * as THREE from "three";
import { mixamoBone } from "./character";
import { applyHeroIdentityProps, heroLookForLifePath, type HeroIdentityLook } from "./heroIdentityLooks";

export const GBA_HOMETOWNS = [
  "深圳", "广州", "香港", "澳门", "珠海", "佛山", "东莞", "中山", "惠州", "江门", "肇庆",
] as const;

export interface PlayerProfile {
  /** Whether the user has completed or skipped first-time character creation. */
  created: boolean;
  name: string;
  age: number;
  hometown: string;
  bio: string;
  /** When true, switching career overlays that career's uniform & props onto your custom face/body. */
  wearCareerUniform: boolean;
}

const PROFILE_STORAGE_KEY = "world2_player_profile_v1";

export const DEFAULT_PLAYER_PROFILE: PlayerProfile = {
  created: false,
  name: "小文",
  age: 24,
  hometown: "深圳",
  bio: "在粤港澳大湾区开启属于自己的精彩人生。",
  wearCareerUniform: true,
};

export function loadPlayerProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PLAYER_PROFILE };
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    return {
      ...DEFAULT_PLAYER_PROFILE,
      ...parsed,
      name: (parsed.name ?? DEFAULT_PLAYER_PROFILE.name).trim().slice(0, 12) || DEFAULT_PLAYER_PROFILE.name,
      age: Math.max(18, Math.min(65, Number(parsed.age) || DEFAULT_PLAYER_PROFILE.age)),
      hometown: parsed.hometown || DEFAULT_PLAYER_PROFILE.hometown,
      bio: (parsed.bio ?? DEFAULT_PLAYER_PROFILE.bio).slice(0, 60),
      wearCareerUniform: parsed.wearCareerUniform ?? true,
    };
  } catch {
    return { ...DEFAULT_PLAYER_PROFILE };
  }
}

export function savePlayerProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage quota errors
  }
}

export interface CharacterCustomization {
  gender: "male" | "female";
  variant: "hero_exec" | "hero_hoodie" | "asian_male_street" | "npc_boss" | "asian_woman_coat" | "asian_woman_sweater" | "carla_street" | "athletic_man";
  height: number; // 0.88 .. 1.16 (1.0 = ~175cm)
  shoulderWidth: number; // 0.86 .. 1.18
  bodyBuild: number; // 0.85 .. 1.20 (slim -> broad)
  skinTone: number;
  hairStyle: "default" | "cropped" | "long" | "ponytail" | "bun" | "curls";
  hairColor: number;
  facePresetId?: string;
  // Face sculpting (0..1 normalized, 0.5 = neutral)
  eyeSize: number;
  eyeSpacing: number;
  eyeColor: number;
  earSize: number;
  noseLength: number;
  noseWidth: number;
  mouthWidth: number;
  mouthSmile: number; // 0..1
  jawWidth: number;
  // Wardrobe & accessories
  shirtColor: number;
  pantsColor: number;
  shoeColor?: number;
  headgear: HeroIdentityLook["headgear"];
  eyewear: HeroIdentityLook["eyewear"];
  gear: HeroIdentityLook["gear"];
}

export interface CostumePreset {
  id: string;
  name: string;
  emoji: string;
  desc: string;
  patch: Partial<CharacterCustomization>;
}

const STORAGE_KEY = "world2_character_studio_v3";

export interface BaseFacePreset {
  id: string;
  label: string;
  desc: string;
  patch: Pick<
    CharacterCustomization,
    "eyeSize" | "eyeSpacing" | "noseLength" | "noseWidth" | "mouthWidth" | "mouthSmile" | "jawWidth"
  >;
}

export const BASE_FACE_PRESETS: BaseFacePreset[] = [
  {
    id: "balanced",
    label: "标准清俊",
    desc: "自然东方均衡比例",
    patch: { eyeSize: 0.52, eyeSpacing: 0.5, noseLength: 0.5, noseWidth: 0.48, mouthWidth: 0.5, mouthSmile: 0.25, jawWidth: 0.5 },
  },
  {
    id: "v_sharp",
    label: "精致瓜子脸",
    desc: "修长下颌 · 明亮眼眸",
    patch: { eyeSize: 0.68, eyeSpacing: 0.52, noseLength: 0.54, noseWidth: 0.36, mouthWidth: 0.44, mouthSmile: 0.35, jawWidth: 0.24 },
  },
  {
    id: "chiseled",
    label: "硬朗方颌",
    desc: "立体下颌 · 挺拔鼻梁",
    patch: { eyeSize: 0.42, eyeSpacing: 0.48, noseLength: 0.68, noseWidth: 0.56, mouthWidth: 0.56, mouthSmile: 0.14, jawWidth: 0.82 },
  },
  {
    id: "sunny",
    label: "阳光亲和",
    desc: "柔和微笑 · 灵动眼神",
    patch: { eyeSize: 0.64, eyeSpacing: 0.54, noseLength: 0.46, noseWidth: 0.46, mouthWidth: 0.58, mouthSmile: 0.62, jawWidth: 0.46 },
  },
  {
    id: "cool_chic",
    label: "高冷禁欲",
    desc: "微眯冷峻 · 清晰轮廓",
    patch: { eyeSize: 0.32, eyeSpacing: 0.46, noseLength: 0.62, noseWidth: 0.4, mouthWidth: 0.42, mouthSmile: 0.08, jawWidth: 0.38 },
  },
  {
    id: "soft_oval",
    label: "柔和鹅蛋脸",
    desc: "圆润自然 · 优雅耐看",
    patch: { eyeSize: 0.58, eyeSpacing: 0.52, noseLength: 0.48, noseWidth: 0.44, mouthWidth: 0.48, mouthSmile: 0.4, jawWidth: 0.56 },
  },
];

export const BASE_HEAD_PRESETS: {
  id: string;
  gender: "male" | "female";
  variant: CharacterCustomization["variant"];
  label: string;
  sub: string;
  emoji: string;
}[] = [
  { id: "cn_hero", gender: "male", variant: "hero_exec", label: "清俊男主", sub: "51项ARKit精捏", emoji: "🧑" },
  { id: "cn_geek", gender: "male", variant: "asian_male_street", label: "文艺极客男", sub: "潮酷亚裔面孔", emoji: "👓" },
  { id: "cn_coat", gender: "female", variant: "asian_woman_coat", label: "优雅御姐", sub: "写实亚裔女主", emoji: "👩" },
  { id: "cn_sweet", gender: "female", variant: "asian_woman_sweater", label: "温柔甜系女", sub: "自然东方面孔", emoji: "🌸" },
  { id: "cn_sport", gender: "female", variant: "athletic_man", label: "高精长发女", sub: "34项ARKit精捏", emoji: "✨" },
  { id: "cn_exec", gender: "female", variant: "carla_street", label: "干练都市女", sub: "欧美职场风格", emoji: "💼" },
];

export const DEFAULT_CHARACTER_CUSTOMIZATION: CharacterCustomization = {
  gender: "male",
  variant: "hero_exec",
  height: 0.98,
  shoulderWidth: 1.0,
  bodyBuild: 0.98,
  skinTone: 0xeac09f,
  hairStyle: "default",
  hairColor: 0x18181b,
  facePresetId: "balanced",
  eyeSize: 0.5,
  eyeSpacing: 0.5,
  eyeColor: 0x2b1d12,
  earSize: 0.5,
  noseLength: 0.5,
  noseWidth: 0.5,
  mouthWidth: 0.5,
  mouthSmile: 0.25,
  jawWidth: 0.5,
  shirtColor: 0x1e293b,
  pantsColor: 0x111827,
  shoeColor: 0x18181b,
  headgear: "none",
  eyewear: "none",
  gear: "none",
};

export const GBA_COSTUME_PRESETS: CostumePreset[] = [
  {
    id: "tech_geek",
    name: "南山科技园极客",
    emoji: "🧑‍💻",
    desc: "同款帅气中国男主 · 米色卫衣+牛仔夹克 · 双肩包",
    patch: {
      gender: "male",
      variant: "hero_hoodie",
      height: 1.0,
      bodyBuild: 1.0,
      hairStyle: "cropped",
      hairColor: 0x18181b,
      shirtColor: 0x1e293b,
      pantsColor: 0x0f172a,
      headgear: "none",
      eyewear: "none",
      gear: "backpack",
    },
  },
  {
    id: "central_exec",
    name: "中环金融精英",
    emoji: "🤵",
    desc: "同款帅气中国男主 · 白衬衫领带 · 深灰马甲西装",
    patch: {
      gender: "male",
      variant: "npc_boss",
      height: 1.02,
      shoulderWidth: 1.04,
      bodyBuild: 1.0,
      hairStyle: "cropped",
      hairColor: 0x141416,
      shirtColor: 0x0f172a,
      pantsColor: 0x090d16,
      headgear: "none",
      eyewear: "none",
      gear: "none",
    },
  },
  {
    id: "bay_athlete",
    name: "深圳湾运动女神",
    emoji: "🏃‍♀️",
    desc: "写实长发 · 活力运动短袖短裤 · 轻盈体态",
    patch: {
      gender: "female",
      variant: "athletic_man",
      height: 0.98,
      shoulderWidth: 0.96,
      bodyBuild: 0.96,
      hairStyle: "long",
      hairColor: 0x2b1d14,
      shirtColor: 0x0284c7,
      pantsColor: 0x1e293b,
      headgear: "none",
      eyewear: "none",
      gear: "none",
    },
  },
  {
    id: "gba_engineer",
    name: "湾区基建总工",
    emoji: "👷",
    desc: "工程安全头盔 · 反光巡检背心 · 帅气皮衣内搭",
    patch: {
      gender: "male",
      variant: "hero_exec",
      height: 1.02,
      shoulderWidth: 1.04,
      bodyBuild: 1.02,
      hairStyle: "cropped",
      hairColor: 0x1c1917,
      shirtColor: 0x1e293b,
      pantsColor: 0x111827,
      headgear: "hard_hat",
      eyewear: "none",
      gear: "hi_vis_vest",
    },
  },
  {
    id: "street_trend",
    name: "福田潮酷先锋",
    emoji: "🎧",
    desc: "帅气中国男主 · 黑色机车皮衣 · 棒球帽 + 双肩包",
    patch: {
      gender: "male",
      variant: "hero_exec",
      height: 1.0,
      bodyBuild: 1.0,
      hairStyle: "cropped",
      hairColor: 0x18181b,
      shirtColor: 0x1e293b,
      pantsColor: 0x111827,
      headgear: "baseball_cap",
      eyewear: "none",
      gear: "backpack",
    },
  },
  {
    id: "hk_retro",
    name: "港风温柔秋冬",
    emoji: "🎞️",
    desc: "写实亚裔女主 · 深灰高领针织毛衣 · 复古牛仔裤",
    patch: {
      gender: "female",
      variant: "asian_woman_sweater",
      height: 0.99,
      bodyBuild: 0.98,
      hairStyle: "cropped",
      hairColor: 0x3b2314,
      shirtColor: 0x334155,
      pantsColor: 0x60a5fa,
      headgear: "none",
      eyewear: "none",
      gear: "none",
    },
  },
  {
    id: "qianhai_director",
    name: "前海职场女总监",
    emoji: "👩‍💼",
    desc: "写实亚裔女主 · 驼色秋冬长风衣 · 灰牛仔与高跟鞋",
    patch: {
      gender: "female",
      variant: "asian_woman_coat",
      height: 1.0,
      shoulderWidth: 0.98,
      bodyBuild: 0.98,
      hairStyle: "bun",
      hairColor: 0x241c18,
      shirtColor: 0xd4a373,
      pantsColor: 0x334155,
      headgear: "none",
      eyewear: "none",
      gear: "none",
    },
  },
  {
    id: "bay_pilot",
    name: "湾区低空飞行员",
    emoji: "🚁",
    desc: "帅气中国男主 · 黑色机车皮夹克 · 挺拔机长风范",
    patch: {
      gender: "male",
      variant: "hero_exec",
      height: 1.03,
      shoulderWidth: 1.05,
      bodyBuild: 1.02,
      hairStyle: "cropped",
      hairColor: 0x141416,
      shirtColor: 0x1e293b,
      pantsColor: 0x111827,
      headgear: "none",
      eyewear: "none",
      gear: "backpack",
    },
  },
  {
    id: "livehouse_singer",
    name: "滨海乐队主唱",
    emoji: "🎸",
    desc: "帅气中国男主 · 黑色机车皮衣 + 牛仔裤舞台造型",
    patch: {
      gender: "male",
      variant: "hero_exec",
      height: 1.01,
      bodyBuild: 0.99,
      hairStyle: "cropped",
      hairColor: 0x18181b,
      shirtColor: 0x1e293b,
      pantsColor: 0x111827,
      headgear: "none",
      eyewear: "none",
      gear: "none",
    },
  },
  {
    id: "oct_curator",
    name: "华侨城艺术策展人",
    emoji: "🎨",
    desc: "写实商务女装 · 黑色西装外套 · 格纹九分裤",
    patch: {
      gender: "female",
      variant: "carla_street",
      height: 0.99,
      bodyBuild: 0.98,
      hairStyle: "bun",
      hairColor: 0x18181b,
      shirtColor: 0x18181b,
      pantsColor: 0x94a3b8,
      headgear: "none",
      eyewear: "none",
      gear: "none",
    },
  },
];

export function loadCharacterCustomization(): CharacterCustomization {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CHARACTER_CUSTOMIZATION };
    return { ...DEFAULT_CHARACTER_CUSTOMIZATION, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_CHARACTER_CUSTOMIZATION };
  }
}

export function saveCharacterCustomization(cfg: CharacterCustomization): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage quota errors
  }
}

export function customizationToHeroLook(cfg: CharacterCustomization): HeroIdentityLook {
  const build: HeroIdentityLook["build"] =
    cfg.bodyBuild < 0.93 ? "slim" : cfg.bodyBuild > 1.1 ? "heavy" : cfg.bodyBuild > 1.03 ? "broad" : "average";
  return {
    variant: cfg.variant,
    gender: cfg.gender,
    shirt: cfg.shirtColor,
    pants: cfg.pantsColor,
    shoes: cfg.shoeColor,
    flatTint:
      cfg.shirtColor !== DEFAULT_CHARACTER_CUSTOMIZATION.shirtColor ||
      cfg.pantsColor !== DEFAULT_CHARACTER_CUSTOMIZATION.pantsColor ||
      (cfg.shoeColor !== undefined && cfg.shoeColor !== DEFAULT_CHARACTER_CUSTOMIZATION.shoeColor),
    hairColor: cfg.hairColor,
    skinTone: cfg.skinTone,
    height: cfg.height,
    build,
    hairStyle: cfg.hairStyle,
    headgear: cfg.headgear,
    eyewear: cfg.eyewear,
    gear: cfg.gear,
    faceSeed: `studio-${cfg.gender}-${cfg.hairStyle}`,
  };
}

/**
 * Applies full 3D Character Studio customization (body proportions, ARKit/VRM facial morph targets,
 * eye color, ear/nose/mouth/jaw sculpting, hair, and wardrobe) directly onto the live hero actor.
 */
export function applyCharacterCustomization(actorGroup: THREE.Group, cfg: CharacterCustomization): void {
  // 1. Apply wardrobe, headgear, eyewear, gear, hair silhouette & PBR material tinting
  applyHeroIdentityProps(actorGroup, customizationToHeroLook(cfg));

  // 2. Apply live body proportion scaling (height, shoulder width, build)
  const buildScaleXZ = Math.max(0.84, Math.min(1.22, cfg.bodyBuild));
  const heightScaleY = Math.max(0.86, Math.min(1.18, cfg.height));
  actorGroup.scale.set(buildScaleXZ, heightScaleY, buildScaleXZ);

  const spine2 = mixamoBone(actorGroup, "Spine2");
  if (spine2) {
    const sh = Math.max(0.85, Math.min(1.2, cfg.shoulderWidth));
    spine2.scale.set(sh, 1, 1);
  }

  // 3. Apply head/jaw proportion subtly on Head bone
  const head = mixamoBone(actorGroup, "Head");
  if (head) {
    const jawScaleX = 0.92 + cfg.jawWidth * 0.16; // 0.92 .. 1.08
    const noseDepthZ = 0.94 + cfg.noseLength * 0.12;
    head.scale.set(jawScaleX, 1, noseDepthZ);
  }

  // 4. Drive real ARKit / VRM Morph Targets (blendshapes) on all skinned meshes
  // and persist them on userData.__studioSculpt so character.ts layers live blink/expressions
  // ADDITIVELY on top of your sculpted face (Peacekeeper Elite / PUBG Mobile style!).
  const eyeCol = new THREE.Color(cfg.eyeColor);
  const smileVal = Math.max(0, Math.min(1, cfg.mouthSmile));
  const eyeWide = Math.max(0, (cfg.eyeSize - 0.5) * 1.4);
  const eyeSquint = Math.max(0, (0.5 - cfg.eyeSize) * 1.2);
  const noseSneer = Math.max(0, (cfg.noseWidth - 0.5) * 0.9);
  const mouthStretch = Math.max(0, (cfg.mouthWidth - 0.5) * 1.1);
  const mouthPucker = Math.max(0, (0.5 - cfg.mouthWidth) * 0.9);
  const jawOpen = Math.max(0, (cfg.mouthSmile - 0.72) * 0.45);
  actorGroup.userData.__studioSmile = smileVal;
  actorGroup.userData.__studioSculpt = {
    smile: smileVal,
    eyeWide,
    eyeSquint,
    noseSneer,
    mouthStretch,
    mouthPucker,
    jawOpen,
    jawScaleX: 0.92 + cfg.jawWidth * 0.16,
    noseDepthZ: 0.94 + cfg.noseLength * 0.12,
    shoulderWidth: Math.max(0.85, Math.min(1.2, cfg.shoulderWidth)),
  };

  actorGroup.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;

    // Tint iris / eye materials gently (preserving natural sclera texture unless user picks a custom iris color)
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const isCustomEyeColor = cfg.eyeColor !== DEFAULT_CHARACTER_CUSTOMIZATION.eyeColor;
    for (const mat of mats) {
      const std = mat as THREE.MeshStandardMaterial;
      if (!std?.color) continue;
      const n = `${mesh.name} ${std.name || ""}`;
      if (/(eye|iris|pupil)/i.test(n) && !/(lash|brow|lid|sclera|cornea|occlusion|tearline)/i.test(n)) {
        const ud = std.userData as { __origEyeColor?: THREE.Color };
        if (!ud.__origEyeColor) ud.__origEyeColor = std.color.clone();
        if (isCustomEyeColor) {
          std.color.copy(ud.__origEyeColor).lerp(eyeCol, 0.45);
        } else {
          std.color.copy(ud.__origEyeColor);
        }
      }
    }

    // Drive morph targets (ARKit / Avaturn / VRM standard names)
    const dict = mesh.morphTargetDictionary;
    const infl = mesh.morphTargetInfluences;
    if (!dict || !infl) return;

    const setMorph = (names: string[], value: number) => {
      for (const name of names) {
        const idx = dict[name];
        if (idx !== undefined && idx < infl.length) {
          infl[idx] = Math.max(0, Math.min(1, value));
        }
      }
    };

    setMorph(["mouthSmileLeft", "mouthSmileRight", "mouthSmile", "happy", "Joy"], smileVal);
    setMorph(["eyeWideLeft", "eyeWideRight", "surprised"], eyeWide);
    setMorph(["eyeSquintLeft", "eyeSquintRight"], eyeSquint);
    setMorph(["noseSneerLeft", "noseSneerRight"], noseSneer);
    setMorph(["mouthStretchLeft", "mouthStretchRight"], mouthStretch);
    setMorph(["mouthPucker", "mouthFunnel"], mouthPucker);
    setMorph(["jawOpen", "aa"], jawOpen);
  });

  // 5. Remove any legacy primitive studio-face-detail meshes (never attach Sphere/Capsule hair or ear blobs!)
  if (head) {
    const prevDetail = head.getObjectByName("studio-face-detail");
    if (prevDetail) prevDetail.removeFromParent();
  }
}

/**
 * Merges the player's saved custom face/hair/body/gender (`cfg`) with their active career's
 * uniform & props (`lifePathId`). The player's own sculpted face, skin, hair, height & build
 * are ALWAYS preserved — switching careers never overwrites your character's identity!
 */
export function customizationWithCareerOverlay(
  cfg: CharacterCustomization,
  lifePathId: string,
  wearCareerUniform: boolean,
): CharacterCustomization {
  if (!wearCareerUniform) return cfg;
  const career = heroLookForLifePath(lifePathId);
  return {
    ...cfg,
    shirtColor: career.shirt,
    pantsColor: career.pants,
    headgear: career.headgear === "police_cap" ? "none" : career.headgear,
    eyewear: career.eyewear !== "none" ? career.eyewear : cfg.eyewear,
    // Keep native PBR back silhouette clean (only attach career vest/tote, not blocky procedural cube backpacks)
    gear: career.gear === "hi_vis_vest" || career.gear === "tote" ? career.gear : cfg.gear,
  };
}

export function mergeIdentityWithCustomization(
  cfg: CharacterCustomization,
  lifePathId: string,
  wearCareerUniform: boolean,
): HeroIdentityLook {
  return customizationToHeroLook(customizationWithCareerOverlay(cfg, lifePathId, wearCareerUniform));
}
