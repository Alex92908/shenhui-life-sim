// Bay Area Life 2.0 — Stage 1 slice: character rig + third-person controller.
//
// SEAM — the files this module was designed to sit next to do not exist
// yet (data/physics/nav/render agents own them). Nothing here imports a
// missing module: the physics body and the camera yaw arrive as small
// structural interfaces (PlayerBodyLike / getCameraYaw) that the real
// physics.ts / render/scene.ts types satisfy by shape. When those files
// land, delete the local interfaces and import the real ones; the call
// sites do not change.
//
// Character source: Mixamo is primary (files landed 2026-11-12 —
// michelle.glb / remy.glb + 17 anim clips + 34 breakdance clips, staged
// in ~/workspace/character-candidates/mixamo/). The GLBs are NOT in the
// repo (binaries cannot be snapshot-pushed); lee copies them in from the
// zip — see CHARACTER_DIR / the slice report for the step. Until they
// are copied, the loader falls back to the Quaternius stand-in, then to
// the primitive makeFigure body (same load-or-fallback pattern as the
// Ping An GLB in MapView).
//
// Mixamo clips live in SEPARATE skeleton-only GLBs (one clip per file,
// every clip named "mixamo.com" — take animations[0], never match by
// name). They retarget onto either character because the bone names
// (mixamorig:*) match. Verified 2026-11-12: all 17 anim GLBs carry
// exactly one "mixamo.com" clip, no mesh/skin; Walking/Running Hips
// X/Z span <= 4 cm (in place — no root-motion teleporting).

import * as THREE from "three";
import { createGLTFLoader } from "./modelLoader";
import { clone as skeletonClone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { addAccessory, disposeGroup, faceSpecFor, makeFigure } from "../../figure";

/** Game models live here (copied in by lee — never snapshot-pushed):
 *  michelle.glb, remy.glb, quaternius-casual-female-locomotion.glb,
 *  anims/*.glb (17 Mixamo clips), anims/dance/*.glb (34 breakdance clips).
 *  Zip contents go in as-is: characters/ -> models/characters/,
 *  anims/ -> models/characters/anims/. */
export const CHARACTER_DIR = "./models/characters";

/** Quaternius is ~1.89 units tall; ×1.16 lands on the game's ~2.2 figure
 *  (character research §6: Quaternius 1.89 -> x1.16; Mixamo ~1.8 -> x1.22). */
export const QUATERNIUS_SCALE = 1.16;
export const MIXAMO_SCALE = 1.22;

/** The player defaults to Michelle; NPC profiles explicitly select the
 *  matching female/male rig, rather than alternating models by list order. */
export type CharacterVariant = "michelle" | "remy" | "quaternius";
export const CHARACTER_VARIANT: CharacterVariant = "michelle";

interface VariantDef {
  url: string;
  scale: number;
  /** Mixamo variants load clips from separate anim GLBs; Quaternius
   *  embeds its clips in the character GLB. */
  mixamo: boolean;
}

export const VARIANT_DEFS: Record<CharacterVariant, VariantDef> = {
  michelle: { url: `${CHARACTER_DIR}/michelle.glb`, scale: MIXAMO_SCALE, mixamo: true },
  remy: { url: `${CHARACTER_DIR}/remy.glb`, scale: MIXAMO_SCALE, mixamo: true },
  quaternius: {
    url: `${CHARACTER_DIR}/quaternius-casual-female-locomotion.glb`,
    scale: QUATERNIUS_SCALE,
    mixamo: false,
  },
};

/** The player character GLB URL (the slice report's "point this at
 *  michelle.glb / remy.glb" is now the CHARACTER_VARIANT switch above). */
export const CHARACTER_GLB_URL = VARIANT_DEFS[CHARACTER_VARIANT].url;

/** Minimal 3-vector — THREE.Vector3 satisfies it, so the real physics
 *  body return values slot in without conversion. */
export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

/**
 * Structural mirror of the physics.ts PlayerBody contract
 * (createPlayerCapsule): position / velocity / move / jump / grounded.
 * NOTE — there is deliberately NO teleport here: the real Rapier
 * PlayerBody has no setTranslation in the Stage-1 contract. Interior
 * entry/exit and vehicle exit move the player by RESPAWNING the capsule
 * (World2App respawnPlayer: dispose the controller, create a fresh
 * capsule at the target, re-create the controller around the same
 * actor). If physics.ts later gains a teleport/setTranslation, replace
 * respawnPlayer with it — one call site.
 */
export interface PlayerBodyLike {
  position(): Vec3Like;
  /** Optional render-only position between fixed physics snapshots. */
  renderPosition?(): Vec3Like;
  velocity(): Vec3Like;
  move(dirX: number, dirZ: number, speed: number): void;
  jump(): void;
  grounded(): boolean;
}

/**
 * The physics capsule's position() is its CENTRE, which stands
 * PLAYER_HALF_HEIGHT + PLAYER_RADIUS = 0.55 + 0.35 = 0.9 m above the
 * ground when standing (physics.ts). The actor group's origin is at
 * its feet, so the actor sits 0.9 m below the body position.
 */
export const BODY_CENTER_OFFSET = 0.9;

export type AnimState = "idle" | "walk" | "run" | "jump" | "sit";

export interface CharacterActorOpts {
  shirt?: number;
  pants?: number;
  faceSeed?: string;
  accessory?: string;
  gender?: "female" | "male";
  build?: "slim" | "average" | "broad" | "heavy";
  height?: number;
  skinTone?: number;
  hairColor?: number;
  faceStyle?: "glasses" | "beard" | "freckles" | "none";
  hairStyle?: "ponytail" | "bun" | "long" | "curls" | "cropped";
}

export interface CharacterActor {
  group: THREE.Group;
  readonly isGlb: boolean;
  setState(state: AnimState): void;
  /** One-shot jump: plays the Jump clip (GLB) or a leg tuck (primitive),
   *  then returns to the locomotion state. */
  playJump(): void;
  setFacing(angleRad: number): void;
  /** Bicycle cadence in revolutions per second; 0 restores the seated pose. */
  setBikePedaling(cadence: number, vehicleName?: string, contacts?: BikeRiderContactPoints | null): void;
  update(dt: number, alignSeat?: () => void): void;
  dispose(): void;
}

export interface BikeRiderContactPoints {
  posture?: "driver";
  leftGrip: THREE.Vector3;
  rightGrip: THREE.Vector3;
  leftPedal: THREE.Vector3;
  rightPedal: THREE.Vector3;
  /** Horizontal direction from the handlebar back toward the saddle. */
  rearward: THREE.Vector3;
}

export interface CharacterRig {
  readonly kind: "glb" | "primitive";
  /** Which model the rig actually serves ("primitive" when no GLB loaded). */
  readonly variant: CharacterVariant | "primitive";
  readonly url: string | null;
  createActor(opts?: CharacterActorOpts): CharacterActor;
}

// ---------------------------------------------------------------------------
// Clip matching (works for Quaternius AND Mixamo names)
// ---------------------------------------------------------------------------

function pickClip(clips: THREE.AnimationClip[], want: string): THREE.AnimationClip | undefined {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
  const w = norm(want);
  return (
    clips.find((c) => norm(c.name) === w) ??
    clips.find((c) => norm(c.name).includes(w))
  );
}

interface ResolvedClips {
  idle?: THREE.AnimationClip;
  walk?: THREE.AnimationClip;
  run?: THREE.AnimationClip;
  jump?: THREE.AnimationClip;
  sit?: THREE.AnimationClip;
}

function resolveClips(clips: THREE.AnimationClip[]): ResolvedClips {
  return {
    idle: pickClip(clips, "idle"),
    walk: pickClip(clips, "walk"),
    run: pickClip(clips, "run"),
    jump: pickClip(clips, "jump"),
    sit: pickClip(clips, "sittingidle") ?? pickClip(clips, "sit"),
  };
}

// ---------------------------------------------------------------------------
// GLB actor — one SkeletonUtils.clone + one AnimationMixer per actor
// ---------------------------------------------------------------------------

function rotateBoneToward(
  root: THREE.Object3D,
  bone: THREE.Object3D,
  child: THREE.Object3D,
  targetWorld: THREE.Vector3,
): void {
  root.updateMatrixWorld(true);
  const start = bone.getWorldPosition(new THREE.Vector3());
  const currentEnd = child.getWorldPosition(new THREE.Vector3());
  const from = currentEnd.sub(start).normalize();
  const to = targetWorld.clone().sub(start).normalize();
  if (from.lengthSq() < 1e-8 || to.lengthSq() < 1e-8 || !bone.parent) return;
  const align = new THREE.Quaternion().setFromUnitVectors(from, to);
  const desiredWorld = align.multiply(bone.getWorldQuaternion(new THREE.Quaternion()));
  const local = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(desiredWorld);
  bone.quaternion.copy(local);
  root.updateMatrixWorld(true);
}

export function mixamoBone(root: THREE.Object3D, name: string): THREE.Object3D | undefined {
  // GLTFLoader strips the namespace colon from the exported Mixamo names.
  const suffix = name.replace(/^mixamorig:?/, "");
  return root.getObjectByName(`mixamorig${suffix}`) ?? root.getObjectByName(`mixamorig:${suffix}`);
}

/** Two-bone IK places the wrist/ankle on a measured bike contact point. */
function applyCyclingLimbIK(
  root: THREE.Object3D,
  side: "Left" | "Right",
  limb: "Arm" | "UpLeg",
  lowerLimb: "ForeArm" | "Leg",
  endLimb: "Hand" | "Foot",
  sideSign: 1 | -1,
  localTarget: THREE.Vector3,
  bendPole: THREE.Vector3,
): void {
  const upper = mixamoBone(root, `${side}${limb}`);
  const fore = mixamoBone(root, `${side}${lowerLimb}`);
  const end = mixamoBone(root, `${side}${endLimb}`);
  if (!upper || !fore || !end) return;
  root.updateMatrixWorld(true);
  const start = upper.getWorldPosition(new THREE.Vector3());
  const elbow = fore.getWorldPosition(new THREE.Vector3());
  const wrist = end.getWorldPosition(new THREE.Vector3());
  const upperLength = start.distanceTo(elbow);
  const foreLength = elbow.distanceTo(wrist);
  if (upperLength < 0.01 || foreLength < 0.01) return;
  const target = root.localToWorld(localTarget.clone());
  const toTarget = target.clone().sub(start);
  const distance = Math.max(0.001, toTarget.length());
  const direction = toTarget.multiplyScalar(1 / distance);
  const reach = THREE.MathUtils.clamp(distance, Math.abs(upperLength - foreLength) + 0.005, upperLength + foreLength - 0.005);
  if (distance !== reach) target.copy(start).addScaledVector(direction, reach);
  const along = (upperLength * upperLength - foreLength * foreLength + reach * reach) / (2 * reach);
  const bend = Math.sqrt(Math.max(0, upperLength * upperLength - along * along));
  const polePoint = root.localToWorld(bendPole.clone().setX(Math.abs(bendPole.x) * sideSign));
  const pole = polePoint.sub(start);
  pole.addScaledVector(direction, -pole.dot(direction));
  if (pole.lengthSq() < 1e-8) pole.set(sideSign, -0.5, -0.5);
  pole.normalize();
  const elbowTarget = start.clone().addScaledVector(direction, along).addScaledVector(pole, bend);
  rotateBoneToward(root, upper, fore, elbowTarget);
  rotateBoneToward(root, fore, end, target);
}

function bindRideHand(
  root: THREE.Object3D,
  side: "Left" | "Right",
  grip: THREE.Vector3,
  rearward: THREE.Vector3,
  driver: boolean,
) {
  const hand = mixamoBone(root, `${side}Hand`);
  const knuckle = mixamoBone(root, `${side}HandMiddle1`);
  const palmLength = hand && knuckle
    ? THREE.MathUtils.clamp(hand.getWorldPosition(new THREE.Vector3()).distanceTo(knuckle.getWorldPosition(new THREE.Vector3())), 0.034, 0.105)
    : 0.06;
  const palmTarget = grip.clone().add(new THREE.Vector3(0, driver ? 0 : 0.020, 0));
  const wrist = palmTarget.clone().addScaledVector(rearward, palmLength);
  applyCyclingLimbIK(root, side, "Arm", "ForeArm", "Hand", side === "Left" ? 1 : -1,
    root.worldToLocal(wrist), new THREE.Vector3(0.33, 0.70, 0.29));
  if (hand && knuckle) rotateBoneToward(root, hand, knuckle, palmTarget);
}

const BIKE_POSES = {
  "自行车": {
    scale: 1.8 / 1.78, seat: new THREE.Vector3(0, 1.015, -0.26),
    grips: [new THREE.Vector3(0.2375, 1.0525, 0.4505), new THREE.Vector3(-0.2375, 1.0525, 0.4505)] as const,
    crank: new THREE.Vector3(0, 0.29, -0.08), radius: 0.14, pedalSide: 0.13,
  },
  "电动车": {
    scale: 1.8 / 1.90, seat: new THREE.Vector3(0, 0.998, -0.17),
    grips: [new THREE.Vector3(0.29, 1.01, 0.70), new THREE.Vector3(-0.29, 1.01, 0.70)] as const,
    crank: new THREE.Vector3(0, 0.35, 0), radius: 0.16, pedalSide: 0.15,
  },
} as const;

function bikePointInActorSpace(root: THREE.Object3D, point: THREE.Vector3, modelScale: number): THREE.Vector3 {
  const inVehicle = point.clone().multiplyScalar(modelScale);
  const inWorld = root.parent ? root.parent.localToWorld(inVehicle) : inVehicle;
  return root.worldToLocal(inWorld);
}

function createGlbActor(
  source: THREE.Group,
  clips: ResolvedClips,
  scale: number,
  opts: CharacterActorOpts = {},
): CharacterActor {
  const model = skeletonClone(source) as THREE.Group;
  const group = new THREE.Group();
  group.name = `actor:${opts.faceSeed ?? "anonymous"}`;
  const identityScale = Math.max(0.9, Math.min(1.1, opts.height ?? (opts.faceSeed ? 0.96 + (hashString(opts.faceSeed) % 9) * 0.01 : 1)));
  const buildScale = ({ slim: [0.93, 1.02, 0.93], average: [1, 1, 1], broad: [1.08, 1, 1.07], heavy: [1.12, 0.97, 1.1] } as const)[opts.build ?? "average"];
  model.scale.set(scale * identityScale * buildScale[0], scale * identityScale * buildScale[1], scale * identityScale * buildScale[2]);
  group.add(model);
  // The Mixamo GLBs have different authored root offsets. Normalize the
  // actual skinned mesh bounds once so NPCs, players and vehicle riders all
  // share the same foot-on-ground origin regardless of source model.
  model.updateMatrixWorld(true);
  const modelBounds = new THREE.Box3().setFromObject(model);
  // Walking clips swing one foot a little below the static bind-pose bound;
  // keep a small ground clearance so the planted shoe isn't sliced by road
  // surfaces while the opposite leg is in its stride phase.
  if (Number.isFinite(modelBounds.min.y)) model.position.y += -modelBounds.min.y + 0.075;
  const modelBaseY = model.position.y;
  const footBones = ["LeftFoot", "RightFoot", "LeftToeBase", "RightToeBase"]
    .map((name) => mixamoBone(model, name)).filter((bone): bone is THREE.Object3D => !!bone);
  const footPosition = new THREE.Vector3();
  const lowestFoot = () => Math.min(...footBones.map((bone) => group.worldToLocal(bone.getWorldPosition(footPosition)).y));
  const bindFootHeight = lowestFoot();
  // SkeletonUtils shares source materials and geometry across clones. Give
  // each person owned material instances so clothing can vary without
  // recolouring their neighbours or disposing a shared GLTF resource.
  const materialClones = new Map<THREE.Material, THREE.Material>();
  const textureClones: THREE.Texture[] = [];
  const personalizeMichelleAtlas = (material: THREE.MeshStandardMaterial) => {
    if ((!opts.skinTone && !opts.shirt && !opts.pants && !opts.hairColor) || !material.map?.image || typeof document === "undefined") return;
    const source = material.map;
    const side = 1024;
    const canvas = document.createElement("canvas");
    canvas.width = side;
    canvas.height = side;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return;
    context.drawImage(source.image, 0, 0, side, side);
    const image = context.getImageData(0, 0, side, side);
    const data = image.data;
    // The Michelle atlas packs the face, hair and clothing into one material.
    // Recolor only the corresponding atlas islands, retaining the authored
    // mesh, seams, highlights and fabric folds.
    const x0 = Math.floor(side * 0.79), y0 = 0, x1 = side, y1 = Math.floor(side * 0.29);
    if (opts.skinTone) {
      const target = new THREE.Color(opts.skinTone);
      const targetHex = target.getHex(THREE.SRGBColorSpace);
      const targetRgb = [(targetHex >> 16) & 0xff, (targetHex >> 8) & 0xff, targetHex & 0xff];
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const i = (y * side + x) * 4;
        const red = data[i]!, green = data[i + 1]!, blue = data[i + 2]!;
        // Face skin is warm mid-tone; skip dark hair, brows, eyes and mouth.
        if (red < 65 || red < green * 1.08 || green < blue * 1.06) continue;
        const shade = THREE.MathUtils.clamp((red * 0.36 + green * 0.43 + blue * 0.21) / 128, 0.55, 1.6);
        data[i] = Math.min(255, targetRgb[0]! * shade);
        data[i + 1] = Math.min(255, targetRgb[1]! * shade);
        data[i + 2] = Math.min(255, targetRgb[2]! * shade);
      }
    }
    const recolorIsland = (bounds: [number, number, number, number], targetHex: number, accepts: (r: number, g: number, b: number) => boolean) => {
      const target = new THREE.Color(targetHex);
      const targetHexRgb = target.getHex(THREE.SRGBColorSpace);
      const rgb = [(targetHexRgb >> 16) & 0xff, (targetHexRgb >> 8) & 0xff, targetHexRgb & 0xff];
      const [left, top, right, bottom] = bounds.map((v) => Math.floor(v * side));
      for (let y = top!; y < bottom!; y++) for (let x = left!; x < right!; x++) {
        const i = (y * side + x) * 4;
        const red = data[i]!, green = data[i + 1]!, blue = data[i + 2]!;
        if (!accepts(red, green, blue)) continue;
        const lum = (red * 0.3 + green * 0.59 + blue * 0.11) / 128;
        const shade = THREE.MathUtils.clamp(lum, 0.36, 1.55);
        data[i] = Math.min(255, rgb[0]! * shade);
        data[i + 1] = Math.min(255, rgb[1]! * shade);
        data[i + 2] = Math.min(255, rgb[2]! * shade);
      }
    };
    // Upper torso UV island: neutral cloth only, retaining dark trim and skin.
    if (opts.shirt) recolorIsland([0.47, 0.3, 0.69, 0.59], opts.shirt,
      (r, g, b) => Math.max(r, g, b) > 52 && Math.max(r, g, b) - Math.min(r, g, b) < 44 && r + g + b < 510);
    // Trouser UV island: the source model's yellow fabric; retain seams and buttons.
    if (opts.pants) recolorIsland([0, 0.59, 0.53, 0.92], opts.pants,
      (r, g, b) => r > 115 && g > 90 && r > g * 1.14 && g > b * 1.45);
    // Hair islands only; do not tint the whole combined skin/clothing atlas.
    if (opts.hairColor) {
      const darkHair = (r: number, g: number, b: number) => Math.max(r, g, b) < 95 && Math.max(r, g, b) - Math.min(r, g, b) < 55;
      recolorIsland([0, 0.2, 0.31, 0.61], opts.hairColor, darkHair);
      recolorIsland([0.72, 0.28, 0.89, 0.58], opts.hairColor, darkHair);
    }
    context.putImageData(image, 0, 0);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = source.colorSpace;
    map.wrapS = source.wrapS;
    map.wrapT = source.wrapT;
    map.flipY = source.flipY;
    map.repeat.copy(source.repeat);
    map.offset.copy(source.offset);
    map.center.copy(source.center);
    map.rotation = source.rotation;
    map.needsUpdate = true;
    material.map = map;
    material.needsUpdate = true;
    textureClones.push(map);
  };
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.castShadow = true;
    const recolor = (material: THREE.Material) => {
      let clone = materialClones.get(material);
      if (!clone) {
        clone = material.clone();
        materialClones.set(material, clone);
      }
      if (clone instanceof THREE.MeshStandardMaterial) {
        const meshName = m.name.toLowerCase();
        // Let the authored skin, hair and fabric textures carry the color.
        // A strong brown emissive made faces and clothing look self-lit and
        // muddy; soft environment reflections preserve shape under daylight.
        clone.emissive.set(0x100c09);
        clone.emissiveIntensity = 0.12;
        clone.envMapIntensity = Math.max(clone.envMapIntensity, 0.52);
        clone.roughness = THREE.MathUtils.clamp(clone.roughness, 0.62, 0.94);
        if (meshName.includes("top") || meshName.includes("shirt")) clone.color.set(opts.shirt ?? 0xffffff);
        else if (meshName.includes("bottom") || meshName.includes("pants")) clone.color.set(opts.pants ?? 0xffffff);
        else if ((meshName.includes("body") || meshName.includes("skin") || meshName.includes("face")) && opts.skinTone) clone.color.set(opts.skinTone);
        else if (meshName.includes("hair") && opts.hairColor) clone.color.set(opts.hairColor);
        else if (meshName === "ch03") personalizeMichelleAtlas(clone);
      }
      return clone;
    };
    m.material = Array.isArray(m.material) ? m.material.map(recolor) : recolor(m.material);
  });
  // The source Mixamo models have no facial morphs. Stable head-bone
  // proportions plus individually tinted skin/hair, eye material and
  // identity wear create visible differences without changing animation.
  const head = mixamoBone(group, "Head") ?? group.getObjectByName("Head");
  if (head) {
    const h = hashString(opts.faceSeed ?? "person");
    const width = 0.9 + (h % 12) * 0.02;
    head.scale.set(width, 0.94 + ((h >>> 4) % 7) * 0.02, 0.92 + ((h >>> 8) % 10) * 0.02);
    const face = new THREE.Group();
    face.name = "npc-face-identity";
    const metal = new THREE.MeshStandardMaterial({ color: opts.faceStyle === "glasses" ? 0x25252a : 0x4b3028, metalness: 0.55, roughness: 0.38 });
    if (opts.faceStyle === "glasses") {
      // Thin frames sit on the face instead of replacing the textured eyes.
      for (const x of [-0.047, 0.047]) {
        const lens = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.006, 5, 16), metal);
        lens.position.set(x, 0.015, 0.087);
        face.add(lens);
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.007, 0.008), metal);
      bridge.position.set(0, 0.015, 0.087);
      face.add(bridge);
    } else if (opts.faceStyle === "beard") {
      metal.dispose();
      const beard = new THREE.Mesh(new THREE.SphereGeometry(0.061, 10, 7), new THREE.MeshStandardMaterial({ color: opts.hairColor ?? 0x30241e, roughness: 0.95 }));
      beard.scale.set(1.1, 0.48, 0.38);
      beard.position.set(0, -0.047, 0.064);
      face.add(beard);
    } else if (opts.faceStyle === "freckles") {
      metal.dispose();
      const freckleMat = new THREE.MeshStandardMaterial({ color: 0x87563f, roughness: 1 });
      for (const x of [-0.032, -0.018, 0.018, 0.032]) {
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.004, 5, 4), freckleMat);
        dot.position.set(x, -0.005 + (Math.abs(x) % 0.01), 0.084);
        face.add(dot);
      }
    }
    if (opts.faceStyle !== "glasses" && opts.faceStyle !== "beard" && opts.faceStyle !== "freckles") metal.dispose();
    if (face.children.length) head.add(face);
  }
  const accessories = new THREE.Group();
  accessories.name = "npc-identity-accessories";
  if (opts.accessory && opts.accessory !== "none") {
    group.add(accessories);
    const attachTo = /^(cap|helmet)$/.test(opts.accessory) ? head : mixamoBone(group, "Spine1");
    if (opts.accessory === "helmet" && head) {
      // The 1.0 primitive helmet is a full sphere at a fixed figure height.
      // Fit an open shell to the actual crown and bind it to the head joint.
      const shell = new THREE.Mesh(
        new THREE.SphereGeometry(0.129 * identityScale, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
        new THREE.MeshStandardMaterial({ color: 0xe8af47, roughness: 0.55 }),
      );
      const crown = modelBounds.max.y + modelBaseY;
      const headPosition = group.worldToLocal(head.getWorldPosition(new THREE.Vector3()));
      shell.position.set(headPosition.x, crown - 0.09, headPosition.z);
      shell.scale.set(1, 1, 1.12);
      accessories.add(shell);
    } else {
      addAccessory(accessories, opts.accessory);
      accessories.scale.setScalar(0.8 * identityScale);
    }
    attachTo?.attach(accessories);
  }
  const mixer = new THREE.AnimationMixer(model);
  const actions = new Map<AnimState, THREE.AnimationAction>();
  const byState: Record<AnimState, THREE.AnimationClip | undefined> = {
    idle: clips.idle,
    walk: clips.walk,
    run: clips.run,
    jump: clips.jump,
    sit: clips.sit,
  };
  for (const s of ["idle", "walk", "run", "jump", "sit"] as const) {
    const clip = byState[s];
    if (clip) actions.set(s, mixer.clipAction(clip, group));
  }
  let current: AnimState = "idle";
  let jumpTimer = 0;
  let lastLocomotion: AnimState = "idle";
  let bikeCadence = 0;
  let bikeVehicleName = "自行车";
  let bikeContacts: BikeRiderContactPoints | null = null;
  let pedalPhase = 0;
  let pedalBase: THREE.Quaternion[] | null = null;
  const bikePoseNames = [
    "mixamorig:Hips", "mixamorig:Spine", "mixamorig:Spine1", "mixamorig:Spine2", "mixamorig:Neck", "mixamorig:Head",
    "mixamorig:LeftShoulder", "mixamorig:LeftArm", "mixamorig:LeftForeArm",
    "mixamorig:RightShoulder", "mixamorig:RightArm", "mixamorig:RightForeArm",
    "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
    "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
  ];
  const bikePoseBones = bikePoseNames.map((name) => mixamoBone(group, name));
  const bikePoseEulers: THREE.Euler[] = [];
  const bikeAngles = new Map<string, number>();
  const first = actions.get("idle") ?? actions.values().next().value;
  if (first) first.play();

  const crossfadeTo = (next: AnimState) => {
    const action = actions.get(next);
    if (!action) return;
    const prev = actions.get(current);
    if (prev && prev !== action) {
      action.reset().setEffectiveTimeScale(1).setEffectiveWeight(1);
      // Crossfade 0.2s — inside the 0.15–0.25s band from the loader plan.
      prev.crossFadeTo(action, 0.2, false);
    }
    action.play();
    current = next;
  };

  return {
    group,
    isGlb: true,
    setState(state: AnimState) {
      if (state === "jump") {
        this.playJump();
        return;
      }
      if (jumpTimer > 0) {
        // Jump owns the mixer until the one-shot finishes.
        lastLocomotion = state;
        return;
      }
      if (state === current) return;
      lastLocomotion = state;
      crossfadeTo(state);
    },
    playJump() {
      const jump = actions.get("jump");
      if (!jump) return;
      lastLocomotion = current === "jump" ? lastLocomotion : current;
      jump.reset().setLoop(THREE.LoopOnce, 1);
      jump.clampWhenFinished = true;
      const prev = actions.get(current);
      if (prev && prev !== jump) prev.crossFadeTo(jump, 0.15, false);
      jump.play();
      current = "jump";
      jumpTimer = (jump.getClip().duration || 0.6) * 0.95;
    },
    setFacing(angleRad: number) {
      group.rotation.y = angleRad;
    },
    setBikePedaling(cadence: number, vehicleName = "自行车", contacts: BikeRiderContactPoints | null = null) {
      const next = Math.max(0, cadence);
      if (next > 0 && current !== "sit") crossfadeTo("sit");
      if (next === 0 && bikeCadence > 0) {
        pedalBase = null;
      }
      bikeCadence = next;
      bikeVehicleName = vehicleName;
      bikeContacts = contacts;
    },
    update(dt: number, alignSeat?: () => void) {
      mixer.update(dt);
      model.position.y = modelBaseY;
      if (!alignSeat && current !== "jump" && current !== "sit" && footBones.length) {
        // A retargeted clip can move a different-height rig's hips under the
        // street. Restore only missing ground clearance, preserving the stride.
        model.position.y += THREE.MathUtils.clamp(bindFootHeight - lowestFoot(), 0, 0.65);
      }
      alignSeat?.();
      if (bikeCadence > 0 && bikePoseBones.every((bone): bone is THREE.Object3D => bone !== undefined)) {
        if (!pedalBase) {
          pedalBase = bikePoseBones.map((bone) => bone.quaternion.clone());
          bikePoseEulers.length = 0;
          pedalBase.forEach((quaternion) => bikePoseEulers.push(new THREE.Euler().setFromQuaternion(quaternion, "XYZ")));
        }
        if (pedalBase) {
          pedalPhase = (pedalPhase + dt * bikeCadence * Math.PI * 2) % (Math.PI * 2);
          bikeAngles.clear();
          // A city-bike rider sits with a forward-tilted pelvis and torso;
          // this brings the shoulder line within arm reach of the real grips.
          const driver = bikeContacts?.posture === "driver";
          bikeAngles.set("mixamorig:Hips", THREE.MathUtils.degToRad(driver ? 4 : 8));
          bikeAngles.set("mixamorig:Spine", THREE.MathUtils.degToRad(driver ? 1 : 24));
          bikeAngles.set("mixamorig:Spine1", THREE.MathUtils.degToRad(driver ? 1 : 14));
          bikeAngles.set("mixamorig:Spine2", THREE.MathUtils.degToRad(driver ? 0 : 7));
          bikeAngles.set("mixamorig:Neck", THREE.MathUtils.degToRad(driver ? -4 : -12));
          bikeAngles.set("mixamorig:Head", THREE.MathUtils.degToRad(driver ? -6 : -14));
          bikePoseBones.forEach((bone, index) => {
            const base = bikePoseEulers[index]!;
            const x = bikeAngles.get(bikePoseNames[index]!) ?? base.x;
            bone.quaternion.setFromEuler(new THREE.Euler(x, base.y, base.z, "XYZ"));
          });
          for (const side of ["Left", "Right"]) {
            for (const finger of ["Index", "Middle", "Ring", "Pinky"]) {
              for (const joint of [1, 2, 3]) {
                const bone = mixamoBone(group, `${side}Hand${finger}${joint}`);
                if (bone) bone.rotation.x = THREE.MathUtils.degToRad(joint === 1 ? 35 : 48);
              }
            }
          }
          alignSeat?.();
          group.updateMatrixWorld(true);
          const layout = BIKE_POSES[bikeVehicleName as keyof typeof BIKE_POSES] ?? BIKE_POSES["自行车"];
          // The bike marker is the center of the rubber grip. Put the wrist
          // just behind and above it so the palm/fingers wrap around the bar
          // instead of the wrist being driven into the handlebar mesh.
          if (bikeContacts) {
            bindRideHand(group, "Left", bikeContacts.leftGrip, bikeContacts.rearward, driver);
            bindRideHand(group, "Right", bikeContacts.rightGrip, bikeContacts.rearward, driver);
          } else {
            applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
              bikePointInActorSpace(group, layout.grips[0], layout.scale), new THREE.Vector3(0.42, 0.76, 0.38));
            applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
              bikePointInActorSpace(group, layout.grips[1], layout.scale), new THREE.Vector3(0.42, 0.76, 0.38));
          }
          const pedalTarget = (sideSign: 1 | -1, phase: number) => bikePointInActorSpace(group, new THREE.Vector3(
            sideSign * layout.pedalSide,
            layout.crank.y + Math.cos(phase) * layout.radius + 0.09,
            layout.crank.z + Math.sin(phase) * layout.radius,
          ), layout.scale);
          const footTarget = (side: "leftPedal" | "rightPedal", sideSign: 1 | -1, phase: number) => bikeContacts
            // IK endpoint is the ankle joint; place it above the pedal so the
            // sole, rather than the ankle, makes contact with the pedal face.
            ? group.worldToLocal(bikeContacts[side].clone().add(new THREE.Vector3(0, 0.105, 0)))
            : pedalTarget(sideSign, phase);
          applyCyclingLimbIK(group, "Left", "UpLeg", "Leg", "Foot", 1,
            footTarget("leftPedal", 1, pedalPhase - 0.52), new THREE.Vector3(0.35, 0.48, 0.65));
          applyCyclingLimbIK(group, "Right", "UpLeg", "Leg", "Foot", -1,
            footTarget("rightPedal", -1, pedalPhase + Math.PI - 0.52), new THREE.Vector3(0.35, 0.48, 0.65));
        }
      }
      if (jumpTimer > 0) {
        jumpTimer -= dt;
        if (jumpTimer <= 0) crossfadeTo(lastLocomotion);
      }
    },
    dispose() {
      mixer.stopAllAction();
      // Source GLTF geometry/materials are cached across actors. Dispose
      // only per-person material clones and accessory meshes here.
      for (const material of materialClones.values()) material.dispose();
      for (const texture of textureClones) texture.dispose();
      disposeGroup(accessories);
      if (head) {
        const face = head.getObjectByName("npc-face-identity");
        if (face) disposeGroup(face as THREE.Group);
      }
    },
  };
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return hash >>> 0;
}

// ---------------------------------------------------------------------------
// Primitive actor — makeFigure fallback, procedural limb swing
// ---------------------------------------------------------------------------

function createPrimitiveActor(opts: CharacterActorOpts): CharacterActor {
  const mat = (c: number, r = 0.7) =>
    new THREE.MeshStandardMaterial({ color: c, roughness: r, emissive: new THREE.Color(c).multiplyScalar(0.055), emissiveIntensity: 1 });
  const spec = faceSpecFor(opts.faceSeed ?? "slice-player");
  const fig = makeFigure(
    mat,
    opts.shirt ?? 0x4a7fb5,
    opts.pants ?? 0x3a3f4a,
    opts.skinTone ?? spec.skin,
    opts.faceSeed ?? "slice-player",
  );
  const widthByBuild = ({ slim: 0.92, average: 1, broad: 1.08, heavy: 1.12 } as const)[opts.build ?? "average"];
  const height = Math.max(0.9, Math.min(1.1, opts.height ?? 1));
  fig.g.scale.set(widthByBuild * (opts.gender === "female" ? 0.97 : 1), height, widthByBuild);
  fig.torso.scale.x *= opts.gender === "female" ? 0.92 : 1.05;
  if (opts.hairColor && fig.mats?.hair) fig.mats.hair.color.set(opts.hairColor);
  const group = fig.g;
  // The lightweight fallback used to give every NPC the same round cap and
  // rectangular fringe. Add a few distinct silhouettes with low-cost meshes
  // so age/gender/profile variation is still visible when a GLB is unavailable.
  const hairMaterial = fig.mats?.hair ?? new THREE.MeshStandardMaterial({ color: opts.hairColor ?? 0x241b18, roughness: 0.88 });
  const hairStyle = opts.hairStyle ?? (opts.gender === "female" ? "ponytail" : "cropped");
  const addHair = (geometry: THREE.BufferGeometry, x: number, y: number, z: number, sx: number, sy: number, sz: number, rotationZ = 0) => {
    const mesh = new THREE.Mesh(geometry, hairMaterial);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.rotation.z = rotationZ;
    mesh.castShadow = true;
    group.add(mesh);
    return mesh;
  };
  if (hairStyle === "long") {
    for (const side of [-1, 1]) {
      addHair(new THREE.SphereGeometry(0.105, 12, 10), side * 0.155, 1.83, -0.015, 0.78, 1.65, 0.75, side * -0.08);
    }
  } else if (hairStyle === "ponytail") {
    addHair(new THREE.SphereGeometry(0.11, 12, 10), 0, 1.91, -0.2, 0.82, 0.9, 0.82);
    addHair(new THREE.CapsuleGeometry(0.065, 0.27, 4, 8), 0, 1.79, -0.27, 0.78, 1, 0.8, -0.12);
  } else if (hairStyle === "bun") {
    for (const side of [-1, 1]) addHair(new THREE.SphereGeometry(0.105, 12, 10), side * 0.18, 2.1, -0.015, 1, 0.9, 0.9);
  } else if (hairStyle === "curls") {
    for (let i = 0; i < 7; i++) {
      const angle = (i / 7) * Math.PI * 2;
      addHair(new THREE.SphereGeometry(0.072, 9, 8), Math.cos(angle) * 0.18, 2.04 + Math.sin(angle) * 0.09, Math.sin(angle) * 0.13, 1, 1, 1);
    }
  } else {
    // Short crop: close-fitting crown and a shaped front hairline.
    addHair(new THREE.SphereGeometry(0.195, 18, 12), 0, 2.065, -0.015, 1, 0.46, 0.96);
    addHair(new THREE.SphereGeometry(0.125, 12, 8), 0, 2.045, 0.105, 1, 0.34, 0.52);
  }
  let state: AnimState = "idle";
  let phase = 0;
  let jumpTimer = 0;
  let bikeCadence = 0;
  const swing = (amp: number) => {
    fig.legL.rotation.x = Math.sin(phase) * amp;
    fig.legR.rotation.x = -Math.sin(phase) * amp;
    fig.armL.rotation.x = -Math.sin(phase) * amp * 0.7;
    fig.armR.rotation.x = Math.sin(phase) * amp * 0.7;
  };
  return {
    group,
    isGlb: false,
    setState(s: AnimState) {
      if (s === "jump") {
        this.playJump();
        return;
      }
      state = s;
      if (s === "idle") swing(0);
      if (s === "sit") {
        swing(0);
        fig.legL.rotation.x = fig.legR.rotation.x = -0.95;
        fig.armL.rotation.x = fig.armR.rotation.x = -1.1;
      }
    },
    playJump() {
      if (jumpTimer > 0) return;
      jumpTimer = 0.55;
      fig.legL.rotation.x = -0.9;
      fig.legR.rotation.x = -0.5;
      fig.armL.rotation.x = -2.4;
      fig.armR.rotation.x = -2.4;
    },
    setFacing(angleRad: number) {
      group.rotation.y = angleRad;
    },
    setBikePedaling(cadence: number) {
      bikeCadence = Math.max(0, cadence);
    },
    update(dt: number) {
      if (bikeCadence > 0 && state === "sit") {
        phase += dt * bikeCadence * Math.PI * 2;
        fig.legL.rotation.x = -0.95 + Math.sin(phase) * 0.42;
        fig.legR.rotation.x = -0.95 - Math.sin(phase) * 0.42;
        return;
      }
      if (jumpTimer > 0) {
        jumpTimer -= dt;
        if (jumpTimer <= 0) swing(0);
        return;
      }
      if (state === "walk") {
        phase += dt * 7;
        swing(0.55);
      } else if (state === "run") {
        phase += dt * 11;
        swing(0.85);
      }
    },
    dispose() {
      disposeGroup(group);
    },
  };
}

// ---------------------------------------------------------------------------
// Rig loader — Mixamo first, Quaternius, then primitive fallback
// (Ping An pattern: a missing GLB is NOT an error, the slice still plays)
// ---------------------------------------------------------------------------

const gltfLoader = createGLTFLoader();

/** Mixamo core locomotion clips, one file each under
 *  client/public/models/characters/anims/. Every file carries exactly
 *  one animation named "mixamo.com" — take animations[0], never match
 *  by name. Loaded once and shared by both Mixamo variants: the clips
 *  retarget onto either character because the bone names match. */
export const MIXAMO_CORE_CLIPS = {
  idle: "Standing_Idle.glb",
  walk: "Walking.glb",
  run: "Running.glb",
  jump: "Jump.glb",
  sit: "Sitting_Idle.glb",
} as const;

const mixamoClipCache = new Map<string, Promise<THREE.AnimationClip | null>>();

/** Load one Mixamo clip by path relative to client/public/models/characters/
 *  (e.g. "anims/Walking.glb", "anims/dance/breakdance_ready.glb").
 *  Returns null when the file is missing — never throws. */
export function loadMixamoClipFile(relPath: string): Promise<THREE.AnimationClip | null> {
  const url = `${CHARACTER_DIR}/${relPath}`;
  let p = mixamoClipCache.get(url);
  if (!p) {
    p = gltfLoader.loadAsync(url).then(
      (g) => g.animations?.[0] ?? null,
      (err) => {
        console.warn(`[world2] Mixamo clip not available (${url})`, err);
        return null;
      },
    );
    mixamoClipCache.set(url, p);
  }
  return p;
}

async function loadMixamoCoreClips(): Promise<ResolvedClips> {
  const [idle, walk, run, jump, sit] = await Promise.all([
    loadMixamoClipFile(`anims/${MIXAMO_CORE_CLIPS.idle}`),
    loadMixamoClipFile(`anims/${MIXAMO_CORE_CLIPS.walk}`),
    loadMixamoClipFile(`anims/${MIXAMO_CORE_CLIPS.run}`),
    loadMixamoClipFile(`anims/${MIXAMO_CORE_CLIPS.jump}`),
    loadMixamoClipFile(`anims/${MIXAMO_CORE_CLIPS.sit}`),
  ]);
  return {
    idle: idle ?? undefined,
    walk: walk ?? undefined,
    run: run ?? undefined,
    jump: jump ?? undefined,
    sit: sit ?? undefined,
  };
}

const rigCache = new Map<CharacterVariant, Promise<CharacterRig>>();

/** Load once per variant, clone per actor. */
export function loadCharacterRig(variant: CharacterVariant = CHARACTER_VARIANT): Promise<CharacterRig> {
  let p = rigCache.get(variant);
  if (!p) {
    p = loadRig(variant);
    rigCache.set(variant, p);
  }
  return p;
}

async function loadRig(variant: CharacterVariant): Promise<CharacterRig> {
  const def = VARIANT_DEFS[variant];
  try {
    const gltf = await gltfLoader.loadAsync(def.url);
    // NOTE: the character GLBs each embed one "mixamo.com" clip of their
    // own — it is NOT used. Locomotion always comes from the separate
    // anim GLBs (Mixamo) or the embedded clips (Quaternius).
    const clips = def.mixamo ? await loadMixamoCoreClips() : resolveClips(gltf.animations ?? []);
    if (!clips.idle && !clips.walk) {
      console.warn(`[world2] ${def.url} loaded but has no Idle/Walk clips — falling back`);
      return fallbackRig(variant);
    }
    let scale = def.scale;
    if (def.mixamo) {
      const height = new THREE.Box3().setFromObject(gltf.scene, true).getSize(new THREE.Vector3()).y;
      scale = 1.76 / Math.max(0.1, height);
      const restHip = mixamoBone(gltf.scene, "Hips")?.position;
      if (restHip) {
        // Core clips were exported from the same 1.027 m rest hip. Retarget
        // translations as well as rotations for rigs authored at another scale.
        const sourceHipHeight = 1.0271474;
        const ratio = restHip.y / sourceHipHeight;
        for (const state of ["idle", "walk", "run", "jump", "sit"] as const) {
          const clip = clips[state]?.clone();
          const track = clip?.tracks.find((item) => /Hips\.position$/.test(item.name));
          if (!clip || !track) continue;
          for (let i = 0; i < track.values.length; i += 3) {
            track.values[i] = restHip.x + track.values[i]! * ratio;
            track.values[i + 1] = track.values[i + 1]! * ratio;
            track.values[i + 2] = restHip.z + track.values[i + 2]! * ratio;
          }
          clips[state] = clip;
        }
      }
    }
    return {
      kind: "glb",
      variant,
      url: def.url,
      createActor: (opts) => createGlbActor(gltf.scene, clips, scale, opts),
    };
  } catch (err) {
    console.warn(
      `[world2] character GLB not available (${def.url}) — falling back. ` +
        `Copy the GLBs into client/public/models/characters/ to use the rigged models.`,
      err,
    );
    return fallbackRig(variant);
  }
}

/** Mixamo missing -> Quaternius (shared cache, so both variants fall back
 *  onto the same single Quaternius load); Quaternius missing -> primitives. */
async function fallbackRig(failed: CharacterVariant): Promise<CharacterRig> {
  if (failed !== "quaternius") return loadCharacterRig("quaternius");
  return primitiveRig();
}

function primitiveRig(): CharacterRig {
  return {
    kind: "primitive",
    variant: "primitive",
    url: null,
    createActor: (opts) => createPrimitiveActor(opts ?? {}),
  };
}

// ---------------------------------------------------------------------------
// Third-person controller — movement + animation + facing only.
// The camera itself is owned by render/scene.ts (it follows the player
// position each frame); the controller only reads the camera yaw so WASD
// stays camera-relative.
// ---------------------------------------------------------------------------

export interface CharacterControllerOpts {
  body: PlayerBodyLike;
  actor: CharacterActor;
  /** Camera yaw (radians) from the renderer — forward is (-sin yaw, -cos yaw). */
  getCameraYaw: () => number;
  /** Touch joystick vector, same convention as the legacy StreetStick:
   *  x = strafe right, y = forward, each -1..1. */
  stick: { x: number; y: number };
  autoForward?: () => boolean;
  groundMotion?: (position: Vec3Like) => number;
  onStopAutoForward?: () => void;
  playFootstep?: (running: boolean) => void;
  /** E / interact key — the caller supplies the context action. */
  onInteract?: () => void;
  /** When false (driving, a panel is open, inside a cutscene) input is ignored. */
  enabled?: () => boolean;
  walkSpeed?: number; // default 3 m/s
  runSpeed?: number; // default 6 m/s
}

export interface CharacterController {
  update(dt: number, speedMultiplier?: number): void;
  dispose(): void;
  setActorVisible(v: boolean): void;
  position(): Vec3Like;
  readonly moving: boolean;
  readonly speed: number;
}

const WALK_SPEED = 3;
const RUN_SPEED = 6;

export function createCharacterController(opts: CharacterControllerOpts): CharacterController {
  const walkSpeed = opts.walkSpeed ?? WALK_SPEED;
  const runSpeed = opts.runSpeed ?? RUN_SPEED;
  const keys = new Set<string>();
  let facing = 0;
  let moving = false;
  let speed = 0;
  let stride = 0;

  const onKeyDown = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (e.repeat || e.defaultPrevented || (e.target instanceof HTMLElement &&
      (e.target.isContentEditable || e.target.matches("input, textarea, select") ||
        e.target.matches("button") && (k === " " || k === "enter")))) return;
    keys.add(k);
    if (k === " " ) {
      e.preventDefault();
      if (opts.enabled?.() === false) return;
      if (opts.body.grounded()) {
        opts.body.jump();
        opts.actor.playJump();
      }
    }
    if (k === "e" || k === "enter") {
      if (opts.enabled?.() === false) return;
      opts.onInteract?.();
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.key.toLowerCase());
  };
  const onBlur = () => keys.clear();
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);

  const controller: CharacterController = {
    get moving() {
      return moving;
    },
    get speed() {
      return speed;
    },
    setActorVisible(v: boolean) {
      opts.actor.group.visible = v;
    },
    position() {
      return opts.body.position();
    },
    update(dt: number, speedMultiplier = 1) {
      const enabled = opts.enabled?.() !== false;
      let ix = 0;
      let iy = 0;
      if (enabled) {
        const reverse = keys.has("s") || keys.has("arrowdown");
        const automatic = opts.autoForward?.() === true;
        if (automatic && (reverse || opts.stick.y < -0.12)) opts.onStopAutoForward?.();
        if (keys.has("w") || keys.has("arrowup") || (automatic && !reverse && opts.stick.y >= -0.12)) iy += 1;
        if (reverse) iy -= 1;
        if (keys.has("a") || keys.has("arrowleft")) ix -= 1;
        if (keys.has("d") || keys.has("arrowright")) ix += 1;
        ix += opts.stick.x;
        iy += opts.stick.y;
      }
      const mag = Math.hypot(ix, iy);
      const running = keys.has("shift") || Math.hypot(opts.stick.x, opts.stick.y) > 0.84;
      let onMovingBelt = false;
      if (mag > 0.01) {
        const nx = ix / Math.max(1, mag);
        const ny = iy / Math.max(1, mag);
        const yaw = opts.getCameraYaw();
        // Camera-relative: forward = (-sin yaw, -cos yaw), right = (cos yaw, -sin yaw).
        const fx = -Math.sin(yaw);
        const fz = -Math.cos(yaw);
        const rx = Math.cos(yaw);
        const rz = -Math.sin(yaw);
        const dirX = fx * ny + rx * nx;
        const dirZ = fz * ny + rz * nx;
        const targetSpeed = Math.min(1, mag) * (running ? runSpeed : walkSpeed) * Math.max(0.55, speedMultiplier);
        opts.body.move(dirX, dirZ, targetSpeed);
        const targetFacing = Math.atan2(dirX, dirZ);
        // Shortest-arc facing lerp so the character turns instead of snapping.
        let d = targetFacing - facing;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        facing += d * Math.min(1, dt * 12);
        opts.actor.setFacing(facing);
      } else {
        const belt = enabled ? opts.groundMotion?.(opts.body.position()) ?? 0 : 0;
        onMovingBelt = Boolean(belt);
        opts.body.move(0, Math.sign(belt), Math.abs(belt));
      }
      const velocity = opts.body.velocity();
      speed = Math.hypot(velocity.x, velocity.z);
      moving = !onMovingBelt && speed > (moving ? 0.18 : 0.38);
      const jogging = running && speed > 3.5;
      opts.actor.setState(moving ? jogging ? "run" : "walk" : "idle");
      if (opts.playFootstep && moving && enabled) {
        stride += speed * dt;
        if (stride >= (jogging ? 1.68 : 1.14)) {
          stride = 0;
          if (opts.body.grounded()) opts.playFootstep(jogging);
        }
      } else stride = 0;
      // Keep the actor glued to the physics body. The body position is
      // the capsule CENTRE (0.9 m up when standing); the actor's origin
      // is at its feet.
      const p = opts.body.renderPosition?.() ?? opts.body.position();
      opts.actor.group.position.set(p.x, p.y - BODY_CENTER_OFFSET, p.z);
      opts.actor.update(dt);
    },
    dispose() {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    },
  };
  return controller;
}
