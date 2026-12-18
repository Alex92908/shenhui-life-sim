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
  variant: "hero_exec" | "npc_boss" | "athletic_man";
  height: number; // 0.88 .. 1.16 (1.0 = ~175cm)
  shoulderWidth: number; // 0.86 .. 1.18
  bodyBuild: number; // 0.85 .. 1.20 (slim -> broad)
  skinTone: number;
  hairStyle: "cropped" | "long" | "ponytail" | "bun" | "curls";
  hairColor: number;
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

export const DEFAULT_CHARACTER_CUSTOMIZATION: CharacterCustomization = {
  gender: "male",
  variant: "hero_exec",
  height: 1.02,
  shoulderWidth: 1.03,
  bodyBuild: 1.0,
  skinTone: 0xeac09f,
  hairStyle: "cropped",
  hairColor: 0x18181b,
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
  headgear: "none",
  eyewear: "none",
  gear: "none",
};

export const GBA_COSTUME_PRESETS: CostumePreset[] = [
  {
    id: "tech_geek",
    name: "南山科技园极客",
    emoji: "🧑‍💻",
    desc: "智能AR眼镜 · 深灰卫衣 · 都市双肩包",
    patch: {
      gender: "male",
      variant: "hero_exec",
      height: 1.01,
      bodyBuild: 0.98,
      hairStyle: "cropped",
      hairColor: 0x18181b,
      shirtColor: 0x1e293b,
      pantsColor: 0x0f172a,
      headgear: "none",
      eyewear: "smart_glasses",
      gear: "backpack",
    },
  },
  {
    id: "central_exec",
    name: "中环金融精英",
    emoji: "🤵",
    desc: "定制深蓝西装 · 飞行员墨镜 · 挺拔身型",
    patch: {
      gender: "male",
      variant: "npc_boss",
      height: 1.06,
      shoulderWidth: 1.08,
      bodyBuild: 1.04,
      hairStyle: "cropped",
      hairColor: 0x141416,
      shirtColor: 0x0f172a,
      pantsColor: 0x090d16,
      headgear: "none",
      eyewear: "aviator",
      gear: "tote",
    },
  },
  {
    id: "bay_athlete",
    name: "深圳湾运动女神",
    emoji: "🏃‍♀️",
    desc: "高马尾 · 活力运动装 · 头戴降噪耳机",
    patch: {
      gender: "female",
      variant: "athletic_man",
      height: 0.97,
      shoulderWidth: 0.94,
      bodyBuild: 0.92,
      hairStyle: "ponytail",
      hairColor: 0x2b1d14,
      shirtColor: 0x0284c7,
      pantsColor: 0x1e293b,
      headgear: "headphones",
      eyewear: "none",
      gear: "none",
    },
  },
  {
    id: "gba_engineer",
    name: "湾区基建总工",
    emoji: "👷",
    desc: "工地安全帽 · 荧光反光背心 · 巡检必备",
    patch: {
      gender: "male",
      variant: "hero_exec",
      height: 1.04,
      shoulderWidth: 1.08,
      bodyBuild: 1.06,
      hairStyle: "cropped",
      hairColor: 0x1c1917,
      shirtColor: 0x334155,
      pantsColor: 0x1e293b,
      headgear: "hard_hat",
      eyewear: "none",
      gear: "hi_vis_vest",
    },
  },
  {
    id: "street_trend",
    name: "福田潮酷先锋",
    emoji: "🎧",
    desc: "棒球帽 · 银白潮发 · 墨镜 + 街头撞色",
    patch: {
      gender: "female",
      variant: "athletic_man",
      height: 0.99,
      bodyBuild: 0.95,
      hairStyle: "bun",
      hairColor: 0xd1d5db,
      shirtColor: 0xe11d48,
      pantsColor: 0x18181b,
      headgear: "baseball_cap",
      eyewear: "aviator",
      gear: "backpack",
    },
  },
  {
    id: "hk_retro",
    name: "港风复古文艺",
    emoji: "🎞️",
    desc: "渔夫帽 · 焦糖棕发 · 暖米色质感穿搭",
    patch: {
      gender: "male",
      variant: "hero_exec",
      height: 1.02,
      bodyBuild: 0.97,
      hairStyle: "curls",
      hairColor: 0x5c3a21,
      shirtColor: 0xb45309,
      pantsColor: 0x292524,
      headgear: "bucket_hat",
      eyewear: "smart_glasses",
      gear: "tote",
    },
  },
  {
    id: "qianhai_director",
    name: "前海职场女总监",
    emoji: "👩‍💼",
    desc: "气质长发 · 象牙白西装 · 轻奢手提包",
    patch: {
      gender: "female",
      variant: "athletic_man",
      height: 1.0,
      shoulderWidth: 0.95,
      bodyBuild: 0.92,
      hairStyle: "long",
      hairColor: 0x241c18,
      shirtColor: 0xf8fafc,
      pantsColor: 0x1e293b,
      headgear: "none",
      eyewear: "smart_glasses",
      gear: "tote",
    },
  },
  {
    id: "bay_pilot",
    name: "湾区低空飞行员",
    emoji: "🚁",
    desc: "飞行员墨镜 · 机长藏青夹克 · 降噪耳麦",
    patch: {
      gender: "male",
      variant: "npc_boss",
      height: 1.05,
      shoulderWidth: 1.06,
      bodyBuild: 1.03,
      hairStyle: "cropped",
      hairColor: 0x141416,
      shirtColor: 0x1e3a5f,
      pantsColor: 0x0f172a,
      headgear: "headphones",
      eyewear: "aviator",
      gear: "backpack",
    },
  },
  {
    id: "livehouse_singer",
    name: "滨海乐队主唱",
    emoji: "🎸",
    desc: "绯红舞台夹克 · 潮酷卷发 · 墨镜气场",
    patch: {
      gender: "male",
      variant: "hero_exec",
      height: 1.03,
      bodyBuild: 0.96,
      hairStyle: "curls",
      hairColor: 0x991b1b,
      shirtColor: 0xe11d48,
      pantsColor: 0x111827,
      headgear: "none",
      eyewear: "aviator",
      gear: "none",
    },
  },
  {
    id: "oct_curator",
    name: "华侨城艺术策展人",
    emoji: "🎨",
    desc: "翡翠绿极简衬衫 · 渔夫帽 · 文艺托特包",
    patch: {
      gender: "female",
      variant: "athletic_man",
      height: 0.98,
      bodyBuild: 0.93,
      hairStyle: "long",
      hairColor: 0x5c3a21,
      shirtColor: 0x0f766e,
      pantsColor: 0xf8fafc,
      headgear: "bucket_hat",
      eyewear: "smart_glasses",
      gear: "tote",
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
    flatTint:
      cfg.shirtColor !== DEFAULT_CHARACTER_CUSTOMIZATION.shirtColor || cfg.pantsColor !== DEFAULT_CHARACTER_CUSTOMIZATION.pantsColor,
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

  const spine2 = actorGroup.getObjectByName("mixamorig:Spine2") ?? actorGroup.getObjectByName("Spine2");
  if (spine2) {
    const sh = Math.max(0.85, Math.min(1.2, cfg.shoulderWidth));
    spine2.scale.set(sh, 1, 1);
  }

  // 3. Apply head/jaw proportion subtly on Head bone
  const head = actorGroup.getObjectByName("mixamorig:Head") ?? actorGroup.getObjectByName("Head");
  if (head) {
    const jawScaleX = 0.92 + cfg.jawWidth * 0.16; // 0.92 .. 1.08
    const noseDepthZ = 0.94 + cfg.noseLength * 0.12;
    head.scale.set(jawScaleX, 1, noseDepthZ);
  }

  // 4. Drive real ARKit / VRM Morph Targets (blendshapes) on all skinned meshes
  const eyeCol = new THREE.Color(cfg.eyeColor);
  const smileVal = Math.max(0, Math.min(1, cfg.mouthSmile));
  const eyeWide = Math.max(0, (cfg.eyeSize - 0.5) * 1.4);
  const eyeSquint = Math.max(0, (0.5 - cfg.eyeSize) * 1.2);
  const noseSneer = Math.max(0, (cfg.noseWidth - 0.5) * 0.9);
  const mouthStretch = Math.max(0, (cfg.mouthWidth - 0.5) * 1.1);
  const mouthPucker = Math.max(0, (0.5 - cfg.mouthWidth) * 0.9);
  const jawOpen = Math.max(0, (cfg.mouthSmile - 0.72) * 0.45);

  actorGroup.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;

    // Tint iris / eye materials if present
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      const std = mat as THREE.MeshStandardMaterial;
      if (!std?.color) continue;
      const n = `${mesh.name} ${std.name || ""}`;
      if (/(eye|iris|pupil)/i.test(n) && !/(lash|brow|lid|sclera|cornea)/i.test(n)) {
        std.color.copy(eyeCol);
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

  // 5. Attach subtle sculpted facial-detail accents on Head if user pushes ear/curls sliders
  if (head) {
    const prevDetail = head.getObjectByName("studio-face-detail");
    if (prevDetail) prevDetail.removeFromParent();
    const detailGrp = new THREE.Group();
    detailGrp.name = "studio-face-detail";

    // Subtle ear size & curl volume
    if (cfg.hairStyle === "curls" || cfg.hairStyle === "long") {
      const hairMat = new THREE.MeshStandardMaterial({ color: cfg.hairColor, roughness: 0.76 });
      if (cfg.hairStyle === "long") {
        const backHair = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.28, 6, 10), hairMat);
        backHair.position.set(0, -0.02, -0.105);
        detailGrp.add(backHair);
      } else {
        for (const sx of [-0.082, 0, 0.082]) {
          const curl = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 8), hairMat);
          curl.position.set(sx, 0.145, -0.02 + Math.abs(sx) * 0.25);
          detailGrp.add(curl);
        }
      }
    }

    if (Math.abs(cfg.earSize - 0.5) > 0.14) {
      const skinMat = new THREE.MeshStandardMaterial({ color: cfg.skinTone, roughness: 0.68 });
      const earR = 0.022 + cfg.earSize * 0.018;
      for (const sx of [-0.095, 0.095]) {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(earR, 8, 8), skinMat);
        ear.scale.set(0.45, 1.2, 0.75);
        ear.position.set(sx, 0.055, -0.01);
        detailGrp.add(ear);
      }
    }

    if (detailGrp.children.length > 0) {
      head.add(detailGrp);
    }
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
