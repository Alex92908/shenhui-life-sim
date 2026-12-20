import * as THREE from "three";
import { mixamoBone } from "./character";
import { attachWearableToActor, removeWearable } from "./wearableAccessories";

export interface HeroIdentityLook {
  /** Protagonist exclusively uses photorealistic high-craft rigs (never cartoon placeholders). */
  variant: "hero_exec" | "hero_hoodie" | "asian_male_street" | "npc_boss" | "asian_woman_coat" | "asian_woman_sweater" | "carla_street" | "athletic_man";
  gender: "male" | "female";
  shirt: number;
  /** When true, replace clothing textures with the flat shirt/pants colours so a custom outfit is clearly visible. */
  flatTint?: boolean;
  pants: number;
  shoes?: number;
  hairColor: number;
  skinTone: number;
  height: number;
  build: "slim" | "average" | "broad" | "heavy";
  hairStyle: "default" | "cropped" | "long" | "ponytail" | "bun" | "curls";
  headgear:
    | "police_cap"
    | "helmet_yellow"
    | "helmet_blue"
    | "helmet_red"
    | "helmet_black"
    | "hard_hat"
    | "bucket_hat"
    | "baseball_cap"
    | "headphones"
    | "none";
  eyewear: "aviator" | "smart_glasses" | "none";
  gear: "backpack" | "tote" | "hi_vis_vest" | "none";
  faceSeed: string;
}

/**
 * Resolves a distinct protagonist 3D look (rig, outfit colors, hairstyle, face seed,
 * headgear, eyewear & gear) for each of the 39 GBA career identities.
 */
export function heroLookForLifePath(lifePathId: string): HeroIdentityLook {
  const id = (lifePathId || "tech_coder").toLowerCase();

  if (id.includes("drone_pilot") || id.includes("pilot")) {
    return {
      variant: "hero_exec",
      gender: "male",
      shirt: 0x1e3a5f,
      pants: 0x0f172a,
      hairColor: 0x141416,
      skinTone: 0xeac09f,
      height: 1.05,
      build: "broad",
      hairStyle: "cropped",
      headgear: "none",
      eyewear: "none",
      gear: "backpack",
      faceSeed: "hero-drone-pilot",
    };
  }
  if (id.includes("police") || id.includes("patrol")) {
    return {
      variant: "hero_exec",
      gender: "male",
      shirt: 0x0f2442,
      pants: 0x0b1526,
      hairColor: 0x141416,
      skinTone: 0xeac09f,
      height: 1.04,
      build: "broad",
      hairStyle: "cropped",
      headgear: "police_cap",
      eyewear: "aviator",
      gear: "none",
      faceSeed: "hero-police",
    };
  }
  if (id.includes("meituan") || id.includes("courier_yellow")) {
    return {
      variant: "hero_exec",
      gender: "male",
      shirt: 0xfacc15,
      pants: 0x1e293b,
      hairColor: 0x1c1917,
      skinTone: 0xddb08d,
      height: 1.0,
      build: "average",
      hairStyle: "cropped",
      headgear: "helmet_yellow",
      eyewear: "none",
      gear: "backpack",
      faceSeed: "hero-meituan",
    };
  }
  if (id.includes("eleme") || id.includes("courier_blue") || id.includes("rider")) {
    return {
      variant: "hero_exec",
      gender: "male",
      shirt: 0x0284c7,
      pants: 0x1e293b,
      hairColor: 0x261d17,
      skinTone: 0xeac09f,
      height: 1.01,
      build: "average",
      hairStyle: "cropped",
      headgear: "helmet_blue",
      eyewear: "none",
      gear: "backpack",
      faceSeed: "hero-eleme",
    };
  }
  if (id.includes("sf_") || id.includes("express")) {
    return {
      variant: "hero_exec",
      gender: "male",
      shirt: 0x18181b,
      pants: 0x111827,
      hairColor: 0x171717,
      skinTone: 0xd9ad8b,
      height: 1.02,
      build: "broad",
      hairStyle: "cropped",
      headgear: "helmet_black",
      eyewear: "none",
      gear: "backpack",
      faceSeed: "hero-sf",
    };
  }
  if (id.includes("firefighter")) {
    return {
      variant: "hero_exec",
      gender: "male",
      shirt: 0xb91c1c,
      pants: 0x1f2937,
      hairColor: 0x18181b,
      skinTone: 0xdca984,
      height: 1.05,
      build: "broad",
      hairStyle: "cropped",
      headgear: "helmet_red",
      eyewear: "none",
      gear: "hi_vis_vest",
      faceSeed: "hero-fire",
    };
  }
  if (id.includes("factory") || id.includes("builder") || id.includes("engineer") || id.includes("drone")) {
    return {
      variant: "hero_exec",
      gender: "male",
      shirt: 0x334155,
      pants: 0x1f2937,
      hairColor: 0x231a14,
      skinTone: 0xd9a780,
      height: 1.02,
      build: "broad",
      hairStyle: "cropped",
      headgear: "hard_hat",
      eyewear: "none",
      gear: "hi_vis_vest",
      faceSeed: "hero-engineer",
    };
  }
  if (id.includes("nurse") || id.includes("doctor")) {
    return {
      variant: "athletic_man",
      gender: "female",
      shirt: 0xf8fafc,
      pants: 0xe2e8f0,
      hairColor: 0x241812,
      skinTone: 0xf7d8c0,
      height: 0.98,
      build: "slim",
      hairStyle: "bun",
      headgear: "none",
      eyewear: "smart_glasses",
      gear: "tote",
      faceSeed: "hero-nurse",
    };
  }
  if (id.includes("daigou") || id.includes("pet_cafe") || id.includes("teacher") || id.includes("bakery")) {
    return {
      variant: "athletic_man",
      gender: "female",
      shirt: 0xbe123c,
      pants: 0x1e293b,
      hairColor: 0x3b2416,
      skinTone: 0xf5d2b8,
      height: 0.99,
      build: "slim",
      hairStyle: "ponytail",
      headgear: "none",
      eyewear: "aviator",
      gear: "tote",
      faceSeed: `hero-${id}`,
    };
  }
  if (id.includes("busker") || id.includes("cantopop") || id.includes("student") || id.includes("esports")) {
    return {
      variant: "athletic_man",
      gender: "female",
      shirt: 0x4f46e5,
      pants: 0x111827,
      hairColor: 0x1f2937,
      skinTone: 0xf4cfb4,
      height: 1.0,
      build: "slim",
      hairStyle: "long",
      headgear: "headphones",
      eyewear: "none",
      gear: "backpack",
      faceSeed: `hero-${id}`,
    };
  }
  if (id.includes("barrister") || id.includes("dealer") || id.includes("gold") || id.includes("finance") || id.includes("foreign_trade")) {
    return {
      variant: "npc_boss",
      gender: "male",
      shirt: 0x1e293b,
      pants: 0x0f172a,
      hairColor: 0x141418,
      skinTone: 0xf0c9ab,
      height: 1.04,
      build: "average",
      hairStyle: "cropped",
      headgear: "none",
      eyewear: "aviator",
      gear: "none",
      faceSeed: `hero-${id}`,
    };
  }
  if (id.includes("farmer") || id.includes("fisherman") || id.includes("tea")) {
    return {
      variant: "hero_exec",
      gender: "male",
      shirt: 0x0f766e,
      pants: 0x44403c,
      hairColor: 0x291e16,
      skinTone: 0xc99672,
      height: 1.01,
      build: "average",
      hairStyle: "cropped",
      headgear: "bucket_hat",
      eyewear: "none",
      gear: "none",
      faceSeed: `hero-${id}`,
    };
  }
  if (id.includes("sanhe") || id.includes("unemployed") || id.includes("street") || id.includes("driver")) {
    return {
      variant: "hero_exec",
      gender: "male",
      shirt: 0xd97706,
      pants: 0x292524,
      hairColor: 0x3a2618,
      skinTone: 0xddb08d,
      height: 1.0,
      build: "slim",
      hairStyle: "curls",
      headgear: "baseball_cap",
      eyewear: "none",
      gear: "backpack",
      faceSeed: `hero-${id}`,
    };
  }
  // Default: Shenzhen Tech Park Coder / Designer / Researcher
  return {
    variant: "hero_exec",
    gender: "male",
    shirt: 0x0d7377,
    pants: 0x1e242d,
    hairColor: 0x181615,
    skinTone: 0xf2ccb0,
    height: 1.03,
    build: "average",
    hairStyle: "cropped",
    headgear: "none",
    eyewear: "smart_glasses",
    gear: "backpack",
    faceSeed: `hero-${id}`,
  };
}

const dyedFabricCache = new Map<string, THREE.CanvasTexture>();

/**
 * Luminance-preserving PBR fabric dyeing: keeps 100% of real leather creases, denim weave,
 * zippers & seams while shifting albedo into the chosen color with ZERO fake emissive glow!
 */
function getDyedFabricTexture(origMap: THREE.Texture, targetHex: number): THREE.Texture {
  const key = `${origMap.uuid}_${targetHex.toString(16)}`;
  const cached = dyedFabricCache.get(key);
  if (cached) return cached;
  const img = origMap.image as HTMLImageElement | HTMLCanvasElement | ImageBitmap | undefined;
  if (!img || typeof document === "undefined") return origMap;
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return origMap;
  try {
    ctx.drawImage(img as CanvasImageSource, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size);
    const px = data.data;
    // Compute average luminance so dark leather & light cotton normalize cleanly into natural PBR dye range
    let lumSum = 0;
    let count = 0;
    for (let i = 0; i < px.length; i += 16) {
      if (px[i + 3]! > 20) {
        lumSum += 0.299 * px[i]! + 0.587 * px[i + 1]! + 0.114 * px[i + 2]!;
        count++;
      }
    }
    const meanLum = Math.max(18, count > 0 ? lumSum / count : 110);
    const tr = (targetHex >> 16) & 255;
    const tg = (targetHex >> 8) & 255;
    const tb = targetHex & 255;
    const targetBright = (0.299 * tr + 0.587 * tg + 0.114 * tb) / 255;
    for (let i = 0; i < px.length; i += 4) {
      const lum = 0.299 * px[i]! + 0.587 * px[i + 1]! + 0.114 * px[i + 2]!;
      // Preserve micro-contrast (creases, stitching, folds) around the target dye color;
      // gently lift dark-shoe/leather shadows when dyeing to bright/white colors so white shoes read cleanly white.
      const baseRel = (lum / meanLum) * 0.72 + 0.28 + targetBright * 0.14;
      const rel = Math.max(0.36, Math.min(1.45, baseRel));
      px[i] = Math.min(255, Math.round(tr * rel));
      px[i + 1] = Math.min(255, Math.round(tg * rel));
      px[i + 2] = Math.min(255, Math.round(tb * rel));
    }
    ctx.putImageData(data, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = origMap.flipY;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = origMap.wrapS;
    tex.wrapT = origMap.wrapT;
    tex.needsUpdate = true;
    dyedFabricCache.set(key, tex);
    return tex;
  } catch {
    return origMap;
  }
}

export function applyHeroIdentityProps(actorGroup: THREE.Object3D, look: HeroIdentityLook): void {
  const prev = actorGroup.getObjectByName("hero-identity-props");
  if (prev) prev.removeFromParent();

  // Tint clothing, hair & skin materials smoothly (preserving authentic studio PBR textures!)
  const shirtCol = new THREE.Color(look.shirt);
  const pantsCol = new THREE.Color(look.pants);
  const shoeCol = look.shoes !== undefined ? new THREE.Color(look.shoes) : null;
  const hairCol = new THREE.Color(look.hairColor);
  const skinCol = new THREE.Color(look.skinTone);
  const isCustomHairColor = look.hairColor !== 0x18181b && look.hairColor !== 0x141416;
  const isCustomSkinTone = look.skinTone !== 0xeac09f;
  const hairStyleSwap =
    look.hairStyle === "curls"
      ? "hair_short_textured"
      : look.hairStyle === "ponytail"
        ? "hair_medium_layered"
        : look.hairStyle === "bun"
          ? "hair_bun_updo"
          : look.hairStyle === "long"
            ? "hair_long_straight"
            : null;

  actorGroup.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    // Toggle separable native hair meshes when user swaps to a custom sculpted 3D hairstyle
    const meshMatNames = (Array.isArray(child.material) ? child.material : [child.material])
      .map((m) => (m as THREE.Material)?.name || "")
      .join(" ");
    const fullTag = `${child.name} ${meshMatNames}`.toLowerCase();
    const isSeparableNativeHair =
      !child.name.startsWith("wearable-") &&
      /(avaturn_hair|hair_tex|boudin_tex|front_tex|hair_transparency|scalp_transparency|front_transparency|red_transparency)/i.test(fullTag);
    if (isSeparableNativeHair) {
      child.visible = !hairStyleSwap;
    }

    const mats = Array.isArray(child.material) ? child.material : [child.material];
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial;
      if (!std || !("color" in std)) continue;
      const n = `${std.name || ""} ${child.name || ""}`.toLowerCase();
      const ud = std.userData as {
        __origMap?: THREE.Texture | null;
        __origColor?: THREE.Color;
        __origEmissive?: THREE.Color;
        __origEmissiveIntensity?: number;
      };
      if (ud.__origColor === undefined) {
        ud.__origColor = std.color.clone();
        ud.__origMap = std.map ?? null;
        ud.__origEmissive = std.emissive ? std.emissive.clone() : new THREE.Color(0x000000);
        ud.__origEmissiveIntensity = std.emissiveIntensity ?? 0;
      }

      // 1. Hair color tinting (works on native hair meshes across Avaturn / CC4 / Ara rigs)
      if (/(^hair$|avaturn_hair|hair_tex|boudin_tex|front_tex|hair_transparency|scalp_transparency)/i.test(n)) {
        if (isCustomHairColor) {
          std.color.copy(ud.__origColor).lerp(hairCol, 0.55);
        } else {
          std.color.copy(ud.__origColor);
        }
        std.needsUpdate = true;
        continue;
      }

      // 2. Skin tone tinting (subtle natural shift preserving photorealistic facial texture!)
      if (/(avatarhead|avatarbody|std_skin_|^skin$|skin details|avaturn_body)/i.test(n)) {
        if (isCustomSkinTone) {
          std.color.copy(ud.__origColor).lerp(skinCol, 0.24);
        } else {
          std.color.copy(ud.__origColor);
        }
        std.needsUpdate = true;
        continue;
      }

      // Preserve full-body single-atlas scan textures (Renderpeople rp_*, Avaturn head/body/hair)
      // while allowing separate outfit_top / outfit_bottom / outfit_shoes / coat / jeans / heels meshes to be styled!
      if (
        child.name === "Hero_Winter_Realistic" ||
        /^rp_.*_mesh$/i.test(child.name) ||
        /^avaturn_(body|hair|glasses)/i.test(child.name) ||
        /^Avatar(Head|Body|Eye|Teeth)/i.test(child.name)
      ) continue;

      if (/(skin|head|face|eye|teeth|hair|body|cornea|lash)/i.test(n)) continue;
      const isShoes = /(outfit_shoes|footwear|shoe|heel|sneaker|boot)/i.test(n);
      const isTop = !isShoes && /(outfit_top|topcloth|long_slim_coat|rolled_sleeves|top|shirt|torso|jacket|hoodie|vest|cloth|^outfit$|camisole|dress|avaturn_look)/i.test(n);
      const isBottom = !isShoes && !isTop && /(outfit_bottom|rocker_jeans|pantsgeo|bottom|pant|leg|trouser|short|jeans)/i.test(n);
      if (!isTop && !isBottom && !isShoes) continue;
      if (isShoes && !shoeCol) continue;
      const target = isShoes ? shoeCol! : isTop ? shirtCol : pantsCol;
      const targetHex = isShoes ? (look.shoes ?? 0x18181b) : isTop ? look.shirt : look.pants;
      // Preserve finished studio outfits 100% untouched (pure original PBR textures) unless
      // the user explicitly picks a custom color swatch (look.flatTint === true).
      // When dyeing, NEVER use fake emissive glow — re-dye the albedo texture while preserving
      // 100% of real leather creases, stitching, normal maps & physical PBR lighting!
      if (std.emissive && ud.__origEmissive) {
        std.emissive.copy(ud.__origEmissive);
        std.emissiveIntensity = ud.__origEmissiveIntensity ?? 0;
      }
      if (look.flatTint) {
        if (ud.__origMap) {
          std.map = getDyedFabricTexture(ud.__origMap, targetHex);
          std.color.setHex(0xffffff);
        } else {
          std.map = null;
          std.color.copy(ud.__origColor).lerp(target, 0.8);
        }
      } else {
        std.map = ud.__origMap ?? null;
        std.color.copy(ud.__origColor);
      }
      std.needsUpdate = true;
    }
  });

  const head = mixamoBone(actorGroup, "Head");
  const spine = mixamoBone(actorGroup, "Spine2");

  const headProps = new THREE.Group();
  headProps.name = "hero-identity-props";
  // Remove any previously mounted Blender wearable so switching career/wardrobe stays clean.
  for (const oldTag of [
    "wearable-helmet",
    "wearable-hard_hat",
    "wearable-cap",
    "wearable-bucket_hat",
    "wearable-backpack",
    "wearable-hi_vis_vest",
    "wearable-hair",
    "wearable-eyewear",
    "wearable-headphones",
    "wearable-tote",
  ]) {
    const oldWearable = actorGroup.getObjectByName(oldTag);
    if (oldWearable) removeWearable(oldWearable);
  }
  // Attach real Blender-extracted sculpted 3D hairstyle when the user selects a non-default hairstyle
  if (head && hairStyleSwap && look.headgear === "none") {
    attachWearableToActor(actorGroup, hairStyleSwap, isCustomHairColor ? look.hairColor : undefined);
  }
  // Control built-in sculpted glasses (Wolf3D_Glasses, avaturn_glasses_*) AND attach real Blender glasses
  // on any rig that doesn't have built-in glasses (zero double-glasses stacking!).
  const builtInGlasses = actorGroup.getObjectByName("Wolf3D_Glasses");
  const avaturnGlasses0 = actorGroup.getObjectByName("avaturn_glasses_0");
  const avaturnGlasses1 = actorGroup.getObjectByName("avaturn_glasses_1");
  const hasBuiltInGlasses = Boolean(builtInGlasses || avaturnGlasses0);
  if (builtInGlasses) {
    builtInGlasses.visible = look.eyewear === "smart_glasses";
  }
  if (avaturnGlasses0) avaturnGlasses0.visible = look.eyewear === "smart_glasses";
  if (avaturnGlasses1) avaturnGlasses1.visible = look.eyewear === "smart_glasses";

  if (head) {
    if (look.eyewear === "aviator") {
      attachWearableToActor(actorGroup, "glasses_aviator");
    } else if (look.eyewear === "smart_glasses" && !hasBuiltInGlasses) {
      attachWearableToActor(actorGroup, "glasses_smart");
    }

    // Keep each character's real sculpted hair and face clean — NEVER attach primitive
    // SphereGeometry hair buns, CapsuleGeometry ponytails, or BoxGeometry brick glasses!
    // Career headgear uses sculpted Blender wearables only.
    if (look.headgear === "police_cap") {
      attachWearableToActor(actorGroup, "cap", 0x0f223d);
    } else if (look.headgear === "headphones") {
      attachWearableToActor(actorGroup, "headphones", 0x181c24);
    } else if (look.headgear.startsWith("helmet_")) {
      const colorMap: Record<string, number> = {
        helmet_yellow: 0xfacc15,
        helmet_blue: 0x0284c7,
        helmet_red: 0xdc2626,
        helmet_black: 0x18181b,
      };
      attachWearableToActor(actorGroup, "helmet", colorMap[look.headgear] ?? 0xfacc15);
    } else if (look.headgear === "hard_hat") {
      attachWearableToActor(actorGroup, "hard_hat", 0xfacc15);
    } else if (look.headgear === "bucket_hat") {
      attachWearableToActor(actorGroup, "bucket_hat", 0xd4cbb8);
    } else if (look.headgear === "baseball_cap") {
      attachWearableToActor(actorGroup, "cap", 0x1e2e46);
    }
    if (headProps.children.length > 0) head.add(headProps);
  }

  const prevGear = actorGroup.getObjectByName("hero-identity-gear");
  if (prevGear) prevGear.removeFromParent();
  if (spine && look.gear !== "none") {
    if (look.gear === "backpack") {
      // Sculpted Blender commuter backpack (zero BoxGeometry cube slabs!)
      attachWearableToActor(actorGroup, "backpack", 0x1e2530);
    } else if (look.gear === "tote") {
      // Sculpted Blender luxury leather tote bag
      attachWearableToActor(actorGroup, "tote", 0x6b3e26);
    } else if (look.gear === "hi_vis_vest") {
      attachWearableToActor(actorGroup, "hi_vis_vest");
    }
  }
}
