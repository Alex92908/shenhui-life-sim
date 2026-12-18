import * as THREE from "three";

export interface HeroIdentityLook {
  /** Protagonist exclusively uses photorealistic Avaturn / Ara 3D Gen rigs (hero_exec, npc_boss, athletic_man) — never remy (reserved for NPCs). */
  variant: "hero_exec" | "npc_boss" | "athletic_man";
  gender: "male" | "female";
  shirt: number;
  /** When true, replace clothing textures with the flat shirt/pants colours so a custom outfit is clearly visible. */
  flatTint?: boolean;
  pants: number;
  hairColor: number;
  skinTone: number;
  height: number;
  build: "slim" | "average" | "broad" | "heavy";
  hairStyle: "cropped" | "long" | "ponytail" | "bun" | "curls";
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
      headgear: "headphones",
      eyewear: "aviator",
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

/**
 * Applies identity-specific outfit tinting, hairstyle silhouettes, eyewear & career gear
 * onto the protagonist's GLB rig (cleanly replacing any previous identity accessories).
 */
export function applyHeroIdentityProps(actorGroup: THREE.Object3D, look: HeroIdentityLook): void {
  const prev = actorGroup.getObjectByName("hero-identity-props");
  if (prev) prev.removeFromParent();

  // Tint clothing materials smoothly toward the career palette
  const shirtCol = new THREE.Color(look.shirt);
  const pantsCol = new THREE.Color(look.pants);
  actorGroup.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial;
      if (!std || !("color" in std)) continue;
      const n = (std.name || child.name || "").toLowerCase();
      if (/(skin|head|face|eye|teeth|hair|body)/i.test(n)) continue;
      const isTop = /(outfit_top|top|shirt|torso|jacket|hoodie|vest|cloth|^outfit$|camisole|dress)/i.test(n);
      const isBottom = !isTop && /(outfit_bottom|bottom|pant|leg|trouser|short)/i.test(n);
      if (!isTop && !isBottom) continue;
      const ud = std.userData as { __origMap?: THREE.Texture | null; __origColor?: THREE.Color };
      if (ud.__origColor === undefined) {
        ud.__origColor = std.color.clone();
        ud.__origMap = std.map ?? null;
      }
      const target = isTop ? shirtCol : pantsCol;
      if (look.flatTint) {
        std.map = null;
        std.color.copy(target);
      } else {
        std.map = ud.__origMap ?? null;
        std.color.copy(ud.__origColor).lerp(target, 0.52);
      }
      std.needsUpdate = true;
    }
  });

  const head = actorGroup.getObjectByName("mixamorig:Head") ?? actorGroup.getObjectByName("Head");
  const spine = actorGroup.getObjectByName("mixamorig:Spine2") ?? actorGroup.getObjectByName("Spine2");

  const headProps = new THREE.Group();
  headProps.name = "hero-identity-props";
  if (head) {
    // Hairstyle silhouette accent
    const hairMat = new THREE.MeshStandardMaterial({ color: look.hairColor, roughness: 0.78 });
    if (look.hairStyle === "ponytail") {
      const pony = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.22, 6, 10), hairMat);
      pony.position.set(0, 0.04, -0.14);
      pony.rotation.x = 0.28;
      headProps.add(pony);
    } else if (look.hairStyle === "bun") {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), hairMat);
      bun.position.set(0, 0.16, -0.09);
      headProps.add(bun);
    }

    // Eyewear
    if (look.eyewear === "aviator") {
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x11161d, metalness: 0.75, roughness: 0.22 });
      const lensMat = new THREE.MeshPhysicalMaterial({ color: 0x060b12, roughness: 0.08, metalness: 0.55, clearcoat: 1.0 });
      for (const sx of [-0.036, 0.036]) {
        const lens = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.028, 0.014), lensMat);
        lens.position.set(sx, 0.085, 0.098);
        headProps.add(lens);
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.008, 0.012), frameMat);
      bridge.position.set(0, 0.092, 0.102);
      headProps.add(bridge);
    } else if (look.eyewear === "smart_glasses") {
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.8, roughness: 0.25 });
      const lensMat = new THREE.MeshPhysicalMaterial({ color: 0xdbeafe, roughness: 0.06, transparent: true, opacity: 0.35 });
      for (const sx of [-0.034, 0.034]) {
        const lens = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.024, 0.01), lensMat);
        lens.position.set(sx, 0.085, 0.096);
        headProps.add(lens);
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.006, 0.01), frameMat);
      bridge.position.set(0, 0.09, 0.098);
      headProps.add(bridge);
    }

    // Career headgear
    if (look.headgear === "police_cap") {
      const navyMat = new THREE.MeshStandardMaterial({ color: 0x0f223d, roughness: 0.5 });
      const badgeMat = new THREE.MeshStandardMaterial({ color: 0xf4c430, metalness: 0.88, roughness: 0.22 });
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.102, 0.068, 14), navyMat);
      top.position.set(0, 0.155, 0);
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.152, 0.012, 0.096), new THREE.MeshStandardMaterial({ color: 0x090d12, roughness: 0.18 }));
      brim.position.set(0, 0.125, 0.096);
      const badge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.014), badgeMat);
      badge.position.set(0, 0.158, 0.106);
      headProps.add(top, brim, badge);
    } else if (look.headgear.startsWith("helmet_")) {
      const colorMap: Record<string, number> = {
        helmet_yellow: 0xfacc15,
        helmet_blue: 0x0284c7,
        helmet_red: 0xdc2626,
        helmet_black: 0x18181b,
      };
      const shellMat = new THREE.MeshPhysicalMaterial({ color: colorMap[look.headgear] ?? 0xfacc15, roughness: 0.22, metalness: 0.25, clearcoat: 0.9 });
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.124, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), shellMat);
      dome.position.set(0, 0.108, -0.005);
      const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.126, 0.126, 0.055, 14, 1, true, -Math.PI * 0.36, Math.PI * 0.72), new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.08, transparent: true, opacity: 0.7 }));
      visor.position.set(0, 0.088, 0.015);
      headProps.add(dome, visor);
    } else if (look.headgear === "hard_hat") {
      const hatMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.28, metalness: 0.12 });
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.122, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hatMat);
      dome.position.set(0, 0.115, 0);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.014, 16), hatMat);
      brim.position.set(0, 0.118, 0.015);
      headProps.add(dome, brim);
    } else if (look.headgear === "bucket_hat") {
      const bucketMat = new THREE.MeshStandardMaterial({ color: 0xd6c7ae, roughness: 0.8 });
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.112, 0.08, 14), bucketMat);
      crown.position.set(0, 0.145, 0);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.158, 0.172, 0.012, 16), bucketMat);
      brim.position.set(0, 0.115, 0);
      headProps.add(crown, brim);
    } else if (look.headgear === "baseball_cap") {
      const capMat = new THREE.MeshStandardMaterial({ color: look.shirt, roughness: 0.6 });
      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), capMat);
      crown.position.set(0, 0.118, -0.006);
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.012, 0.095), capMat);
      brim.position.set(0, 0.128, 0.092);
      headProps.add(crown, brim);
    } else if (look.headgear === "headphones") {
      const hpMat = new THREE.MeshStandardMaterial({ color: 0x181c24, roughness: 0.3, metalness: 0.65 });
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.012, 8, 18, Math.PI), hpMat);
      band.position.set(0, 0.095, 0);
      headProps.add(band);
      for (const sx of [-0.105, 0.105]) {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.024, 12), hpMat);
        cup.rotation.z = Math.PI / 2;
        cup.position.set(sx, 0.068, 0);
        headProps.add(cup);
      }
    }
    head.add(headProps);
  }

  const prevGear = actorGroup.getObjectByName("hero-identity-gear");
  if (prevGear) prevGear.removeFromParent();
  if (spine && look.gear !== "none") {
    const gearGrp = new THREE.Group();
    gearGrp.name = "hero-identity-gear";
    if (look.gear === "backpack") {
      const pack = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.34, 0.13),
        new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.72, metalness: 0.08 }),
      );
      pack.position.set(0, 0.04, -0.155);
      gearGrp.add(pack);
    } else if (look.gear === "tote") {
      const tote = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.26, 0.24),
        new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.45, metalness: 0.18 }),
      );
      tote.position.set(0.21, -0.14, 0.02);
      gearGrp.add(tote);
    } else if (look.gear === "hi_vis_vest") {
      // Form-fitting tapered safety vest + horizontal silver reflective bands (never a boxy slab)
      const vestMat = new THREE.MeshStandardMaterial({ color: 0xa3e635, emissive: new THREE.Color(0x4d7c0f), emissiveIntensity: 0.18, roughness: 0.62 });
      const stripeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.22, emissive: new THREE.Color(0x94a3b8), emissiveIntensity: 0.25 });
      const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.145, 0.34, 14, 1, true), vestMat);
      shell.scale.set(1.08, 1, 0.72);
      shell.position.set(0, 0.01, 0);
      const bandTop = new THREE.Mesh(new THREE.CylinderGeometry(0.158, 0.156, 0.032, 14, 1, true), stripeMat);
      bandTop.scale.set(1.09, 1, 0.73);
      bandTop.position.set(0, 0.08, 0);
      const bandBot = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.150, 0.032, 14, 1, true), stripeMat);
      bandBot.scale.set(1.09, 1, 0.73);
      bandBot.position.set(0, -0.05, 0);
      gearGrp.add(shell, bandTop, bandBot);
    }
    spine.add(gearGrp);
  }
}
