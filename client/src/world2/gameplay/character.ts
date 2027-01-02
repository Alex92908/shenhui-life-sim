import { actorSkinRegistry } from "./actorSkin";
import { closeMixamoCycle } from "./locomotionCycle";
import { setActorHeading } from "./actorFacing";
import { measureSoles } from "./soleContact";
import { prepareStreetMorphs } from "./streetMorphs";
import { disposeWearableTints, prepareToteGrip, updateToteGrip } from "./wearableAccessories";
import { createRaincoatFit } from "./raincoatFit";
import { attachFishingRod, disposeFishingRod, updateFishingRod } from "./fishingRod";
import { fitScubaUnderlayer } from "./scubaSuit";
import { fitHandContacts, fitHandToBox, type FingerContact } from "./handContact";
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
import { createPlayerShadow } from "./playerShadow";
import {
  buildRaincoatMesh,
  buildUmbrellaMesh,
  getWorldTemperatureC,
  isWorldRaining,
  RAINCOAT_CATALOG,
  NPC_RAINCOAT_CATALOG,
  UMBRELLA_CATALOG,
} from "../render/umbrellas";
import { createGLTFLoader } from "./modelLoader";
import { clone as skeletonClone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { disposeGroup, faceSpecFor, makeFigure } from "../../figure";
import { matchesKeyAction } from "./keybindings";
import { createUpperBodyClip, JumpFeelState, type UpperGestureId } from "./animationLayers";
export type { UpperGestureId } from "./animationLayers";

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

/** The player defaults to Michelle in Stage-1 unit tests; World2App defaults
 *  to `remy` (lightweight 20k-vert urban male) and lets the player switch live
 *  to `athletic_man` (Ara 3D Gen female athletic model, note: filename/node is
 *  named `Athletic_man` in the source GLB). */
export type CharacterVariant = "michelle" | "remy" | "hero_exec" | "hero_hoodie" | "asian_male_street" | "eric_street" | "npc_boss" | "asian_commuter" | "senior_uncle" | "athletic_man" | "athletic_woman_street" | "senior_auntie" | "asian_woman_coat" | "asian_woman_sweater" | "carla_street" | "claudia_street" | "band_man" | "band_man_street" | "band_asian_girl" | "asian_girl_street" | "band_kana" | "quaternius";
export const CHARACTER_VARIANT: CharacterVariant = "michelle";
export const PLAYER_HERO_VARIANT: CharacterVariant = "hero_exec";

interface VariantDef {
  url: string;
  /** Optional skinned winter/cool-weather GLB (auto-selected when temperature <= 18°C). */
  winterUrl?: string;
  scale: number;
  /** Mixamo variants load clips from separate anim GLBs; Quaternius and
   *  Athletic Man embed their clips in the character GLB (and Athletic Man
   *  also supplements Jump/Sit from the Mixamo clip library). */
  mixamo: boolean;
  /** Avaturn GLBs use bare Mixamo bone names ("Hips", "Spine") without the "mixamorig:" prefix. */
  stripMixamoPrefix?: boolean;
  /** Sketchfab-exported Mixamo GLBs append numeric indices ("mixamorig:Hips_01") to bone names. */
  stripBoneNumericSuffix?: boolean;
}

export const VARIANT_DEFS: Record<CharacterVariant, VariantDef> = {
  michelle: { url: `${CHARACTER_DIR}/michelle.glb`, scale: MIXAMO_SCALE, mixamo: true },
  remy: { url: `${CHARACTER_DIR}/remy.glb?v=3`, scale: MIXAMO_SCALE, mixamo: true },
  hero_exec: { url: `${CHARACTER_DIR}/hero-chinese-handsome.glb?v=5`, scale: 0.86, mixamo: true },
  hero_hoodie: { url: `${CHARACTER_DIR}/hero-chinese-hoodie.glb`, scale: 0.86, mixamo: true },
  asian_male_street: { url: `${CHARACTER_DIR}/hero-asian-male.glb`, scale: 0.88, mixamo: true },
  eric_street: { url: `${CHARACTER_DIR}/hero-eric-realistic.glb?v=3`, scale: 0.88, mixamo: true },
  npc_boss: { url: `${CHARACTER_DIR}/hero-chinese-suit.glb`, scale: 0.86, mixamo: true },
  asian_commuter: { url: `${CHARACTER_DIR}/asian-commuter-street.glb?v=2`, scale: 1, mixamo: true, stripMixamoPrefix: true },
  senior_uncle: { url: `${CHARACTER_DIR}/senior-uncle-street.glb?v=2`, scale: 1, mixamo: true, stripMixamoPrefix: true },
  athletic_man: { url: `${CHARACTER_DIR}/athletic-woman-street.glb?v=2`, scale: QUATERNIUS_SCALE, mixamo: false },
  athletic_woman_street: { url: `${CHARACTER_DIR}/athletic-woman-street.glb?v=2`, scale: QUATERNIUS_SCALE, mixamo: false },
  senior_auntie: { url: `${CHARACTER_DIR}/senior-auntie-street.glb?v=3`, scale: QUATERNIUS_SCALE, mixamo: false },
  asian_woman_coat: { url: `${CHARACTER_DIR}/hero-asian-female-coat.glb`, scale: 1, mixamo: true },
  asian_woman_sweater: { url: `${CHARACTER_DIR}/npc-asian-female-sweater.glb`, scale: 1, mixamo: true },
  carla_street: { url: `${CHARACTER_DIR}/npc-carla-realistic.glb?v=2`, scale: 1, mixamo: true },
  claudia_street: { url: `${CHARACTER_DIR}/npc-claudia-realistic.glb?v=3`, scale: 1, mixamo: true },
  band_man: { url: `${CHARACTER_DIR}/band_man.glb`, scale: 1, mixamo: true, stripBoneNumericSuffix: true },
  band_man_street: { url: `${CHARACTER_DIR}/band-man-street.glb`, scale: 1, mixamo: true, stripBoneNumericSuffix: true },
  band_asian_girl: { url: `${CHARACTER_DIR}/band_asian_girl.glb`, scale: 1, mixamo: true, stripBoneNumericSuffix: true },
  asian_girl_street: { url: `${CHARACTER_DIR}/asian-girl-street.glb`, scale: 1, mixamo: true, stripBoneNumericSuffix: true },
  band_kana: { url: `${CHARACTER_DIR}/band_kana.glb`, scale: 1, mixamo: true, stripBoneNumericSuffix: true },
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
  setStance?(stance: "stand" | "crouch" | "prone"): void;
  centerOffset?(): number;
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
  playerShadow?: boolean;
  /** A street pedestrian with pose updates scheduled by the crowd. */
  streetPedestrian?: boolean;
  shirt?: number;
  pants?: number;
  faceSeed?: string;
  seed?: string;
  accessory?: string;
  gender?: "female" | "male";
  build?: "slim" | "average" | "broad" | "heavy";
  height?: number;
  skinTone?: number;
  hairColor?: number;
  faceStyle?: "glasses" | "beard" | "freckles" | "none";
  hairStyle?: "ponytail" | "bun" | "long" | "curls" | "cropped";
}

export type WeaponPosture =
  | "none"
  | "pistol"
  | "rifle"
  | "rifle_ak"
  | "shotgun"
  | "sniper"
  | "minigun"
  | "rpg"
  | "dual_blade"
  | "baton"
  | "staff"
  | "grenade"
  | "shield"
  | "melee"
  | "cuffed";
export type FacialExpression = "neutral" | "happy" | "focused" | "eating" | "tired" | "angry" | "hurt";

export type HitReactionZone = "head" | "torso" | "leg";
export type CqcGrappleRole = "none" | "officer_lock" | "suspect_pinned";

export interface CharacterActor {
  group: THREE.Group;
  readonly isGlb: boolean;
  setState(state: AnimState): void;
  setLocomotionSpeed?(metresPerSecond: number, grounded: boolean): void;
  /** One-shot jump: plays the Jump clip (GLB) or a leg tuck (primitive),
   *  then returns to the locomotion state. */
  playJump(): void;
  setFacing(angleRad: number): void;
  /** Upper-body weapon grip & aiming posture (procedural two-bone IK over locomotion). */
  setWeaponPosture?(posture: WeaponPosture, aiming?: boolean): void;
  /** Play procedural magazine-swap reload arm motion while firearm is reloading. */
  setWeaponReloading?(active: boolean): void;
  /** Trigger a short procedural recoil/swing kick on attack or gunfire. */
  triggerWeaponAction?(kind: "fire" | "melee"): void;
  /** Trigger anatomical hit-zone skeletal flinch + persistent crimson clothing/body wound stain. */
  triggerHitFlinch?(zone: HitReactionZone, sideSign?: number): void;
  /** Drive realistic multi-joint knee-buckle & ground slump collapse (replaces stiff board tipping). */
  setCollapsed?(active: boolean, sideSign?: number): void;
  /** Drive visceral 3D CQC shoulder-pin / wrist-lock grapple takedown pose. */
  setCqcGrapplePose?(role: CqcGrappleRole, struggle?: number): void;
  /** Play a real Mixamo upper-body gesture (wave/cheer/clap/greet/text/look) over locomotion. */
  playGesture?(gesture: UpperGestureId, loop?: boolean): void;
  /** Lie flat on back (e.g. beach, grass, or tucked under the camping tent duvet; `inBed` removes shoes & eyewear and parks the exact shoes at `shoeSpot`). */
  setLyingDown?(active: boolean, opts?: { inBed?: boolean; shoeSpot?: { x: number; y: number; z: number; yaw?: number } }): void;
  isLyingDown?(): boolean;
  stopGesture?(): void;
  /** Drop a held gesture and return to idle. */
  stopGesture?(): void;
  setSelfiePose?(active: boolean): void;
  setReadingPhone?(active: boolean): void;
  /** Play a 360° athletic tactical dodge-roll somersault. */
  playDodgeRoll?(): void;
  /** Notify actor of touchdown impact speed for realistic landing knee/hip absorption. */
  notifyLanded?(impactSpeed: number): void;
  /** Physical head-clearance duck/crouch posture (0 = upright, 0.5 = ducking head under low roof, 1 = deep crouch). */
  setDuckAmount?(amount: number): void;
  /** Physical prone/crawl posture (lying flat on ground to crawl under low obstacles). */
  setProne?(active: boolean): void;
  /** Switch into resort swimwear/wetsuit, remove headphones/street gear, and attach swim goggles. */
  setSwimwear?(active: boolean, scuba?: boolean): void;
  alignScubaFeetToFloor?(floorY: number, dt: number): void;
  setScubaGear?(active: boolean, motion?: { effort: number; pitch: number; roll: number; strafe?: number; boosting?: boolean; grounded?: boolean }): void;
  /** Real procedural swimming stroke skeleton animation (overrides running clip in water). */
  setSwimPose?(pose: "none" | "tread" | "freestyle" | "breaststroke" | "backstroke"): void;
  updateTrekkingPole?(groundHeightAt: (x: number, z: number) => number, moving: boolean): void;
  setSportsPose?(pose: "none" | "bball_dribble" | "bball_shoot" | "bball_dunk" | "football_kick" | "football_bicycle" | "pp_ready" | "pp_swing" | "badm_ready" | "badm_smash" | "fishing_hold" | "fishing_cast" | "fishing_bait" | "fishing_fight" | "fishing_net" | "fishing_keepnet" | "archery_draw" | "guitar_play" | "bass_play" | "keys_play" | "drums_play" | "spearfishing" | "hiking_pole" | "camp_roast" | "camp_eat" | "camp_eat_steak" | "camp_eat_oyster" | "camp_eat_wing" | "camp_eat_corn" | "camp_drink_beer" | "park_bars" | "park_swing" | "park_walker", actionT?: number): void;
  /** Drive live facial morph targets (smile, jaw chew, eye blink, brow focus) & natural head/breathing micro-expressions. */
  setFacialExpression?(mood: FacialExpression): void;
  /** Open/close or cycle a realistic 3D umbrella held in the right hand with upper-body IK. */
  setUmbrella?(active: boolean, styleIndex?: number): string | null;
  /** Put on / remove a sculpted 3D waterproof hooded raincoat/poncho. */
  setFishingReelSpeed?(radiansPerSecond: number): void;
  setRaincoat?(active: boolean, styleIndex?: number): string | null;
  /** Real-time terrain slope angle in degrees (15-34° uphill lean, 34°+ hand-and-foot scrambling). */
  setSlopeGrade?(slopeDeg: number): void;
  /** Bicycle cadence in revolutions per second; 0 restores the seated pose. */
  setBikePedaling(cadence: number, vehicleName?: string, contacts?: BikeRiderContactPoints | null): void;
  gripHand?(side: "Left" | "Right", style?: GripStyle): void;
  update(dt: number, alignSeat?: () => void, bench?: { seatY: number; floorY: number; footZ?: number; footTarget?: { x: number; z: number }; relativeToParent?: boolean }): void;
  dispose(): void;
}

export type GripStyle =
  | "wrap"
  | "rim"
  | "fist"
  | "trigger"
  | "cradle"
  | "pinch"
  | "bball"
  | "flat"
  | "light";

export type RideHandGripMode =
  | "auto"
  | "steering"
  | "bar_horizontal"
  | "bar_vertical"
  | "bar_overhead";

export interface BikeRiderContactPoints {
  posture?: "driver";
  leftGrip: THREE.Vector3;
  rightGrip: THREE.Vector3;
  leftGripUp?: THREE.Vector3;
  rightGripUp?: THREE.Vector3;
  /** True 3D steering wheel plane normal pointing back & up toward the driver. */
  wheelNormal?: THREE.Vector3;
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

export function rotateBoneToward(
  root: THREE.Object3D,
  bone: THREE.Object3D,
  child: THREE.Object3D,
  targetWorld: THREE.Vector3,
): void {
  aimBoneAt(bone, child, targetWorld);
  root.updateMatrixWorld(true);
}

const aimStart = new THREE.Vector3(), aimEnd = new THREE.Vector3(), aimDirection = new THREE.Vector3();
const aimAlignment = new THREE.Quaternion(), aimWorld = new THREE.Quaternion(), aimParent = new THREE.Quaternion();
function aimBoneAt(bone: THREE.Object3D, child: THREE.Object3D, targetWorld: THREE.Vector3): void {
  const start = bone.getWorldPosition(aimStart);
  const currentEnd = child.getWorldPosition(aimEnd);
  const from = currentEnd.sub(start).normalize();
  const to = aimDirection.copy(targetWorld).sub(start).normalize();
  if (from.lengthSq() < 1e-8 || to.lengthSq() < 1e-8 || !bone.parent) return;
  const align = aimAlignment.setFromUnitVectors(from, to);
  const desiredWorld = align.multiply(bone.getWorldQuaternion(aimWorld));
  const local = bone.parent.getWorldQuaternion(aimParent).invert().multiply(desiredWorld);
  bone.quaternion.copy(local);
}

const mixamoBoneCache = new WeakMap<THREE.Object3D, Map<string, THREE.Object3D | null>>();

export function mixamoBone(root: THREE.Object3D, name: string): THREE.Object3D | undefined {
  // O(1) cached lookup per skeleton root — eliminates 100+ recursive scene-graph DFS
  // traversals per frame during jump, roll, crouch, prone, emotes & weapon stances!
  let cache = mixamoBoneCache.get(root);
  if (!cache) {
    cache = new Map<string, THREE.Object3D | null>();
    mixamoBoneCache.set(root, cache);
  }
  const suffix = name.replace(/^mixamorig:?/, "");
  const cached = cache.get(suffix);
  if (cached !== undefined) return cached ?? undefined;
  // GLTFLoader strips the namespace colon from the exported Mixamo names;
  // Ara 3D Gen / Athletic Man uses bare Mixamo bone names ("Hips", "Head", "RightHand");
  // Sketchfab Mixamo exports append a numeric joint suffix (e.g. "mixamorigLeftArm_09").
  let found: THREE.Object3D | null =
    root.getObjectByName(suffix) ??
    root.getObjectByName(`mixamorig${suffix}`) ??
    root.getObjectByName(`mixamorig:${suffix}`) ??
    null;
  // Some imported rigs also have meshes named Head or Hips.
  if (!found || !(found instanceof THREE.Bone)) {
    const fallback = found;
    found = null;
    const re = new RegExp(`^(?:mixamorig:?)?${suffix}(?:_\\d+)?$`);
    root.traverse((obj) => {
      if (!found && obj instanceof THREE.Bone && re.test(obj.name)) found = obj;
    });
    found ??= fallback;
  }
  cache.set(suffix, found);
  return found ?? undefined;
}

let iphoneScreenTexture: THREE.CanvasTexture | null = null;
const gestureClips = new Map<string, Promise<THREE.AnimationClip | undefined>>();
function loadGestureClip(url: string) {
  let clip = gestureClips.get(url);
  if (!clip) {
    clip = createGLTFLoader().loadAsync(url).then((gltf) => gltf.animations[0])
      .catch(() => { gestureClips.delete(url); return undefined; });
    gestureClips.set(url, clip);
  }
  return clip;
}

// ---------------------------------------------------------------------------
// Universal Rig-Agnostic Anatomical Hand & Finger Solver
// Works identically across Mixamo (hero-chinese-handsome, remy), Ara 3D Gen
// (athletic_man, 90°-rotated local hand axes), and custom GLB rigs by measuring
// true bind-pose anatomical axes (along, across, palmNormal) once per skeleton.
// ---------------------------------------------------------------------------

export type HandDigitName = "Thumb" | "Index" | "Middle" | "Ring" | "Pinky";

interface FingerJointCalibration {
  bone: THREE.Object3D;
  digit: HandDigitName;
  joint: 1 | 2 | 3;
  restQ: THREE.Quaternion;
  flexAxisLocal: THREE.Vector3;
  splayAxisLocal: THREE.Vector3;
}

export interface SolvedTubeGrip {
  /** World palm length (metres) at which this grip was solved so scale changes re-solve cleanly. */
  solvedWorldPalm: number;
  /** Tube centerline origin in `hand` bone-local coordinates. */
  tubePosLocal: THREE.Vector3;
  /** Inverse of `tube.quaternion` in `hand` bone-local coordinates. */
  tubeBasisInvQ: THREE.Quaternion;
  /** Pre-solved 15 finger joint quaternions (matching `cal.digits` 1:1) with exact scaled skin clearance. */
  heldQuats: THREE.Quaternion[];
}

export interface HandSideCalibration {
  hand: THREE.Object3D;
  palmLength: number;
  alongLocal: THREE.Vector3;
  acrossLocal: THREE.Vector3;
  palmLocal: THREE.Vector3;
  /** Inverse of right-handed bind-pose local basis `makeBasis(alongLocal × palmLocal, alongLocal, palmLocal)`. */
  basisInvQ: THREE.Quaternion;
  digits: FingerJointCalibration[];
  solvedRimGrip?: SolvedTubeGrip;
  solvedBarGrip?: SolvedTubeGrip;
}

interface HandRigCalibration {
  Left?: HandSideCalibration;
  Right?: HandSideCalibration;
}

const handRigCache = new WeakMap<THREE.Object3D, HandRigCalibration>();

function measureHandSide(root: THREE.Object3D, side: "Left" | "Right"): HandSideCalibration | undefined {
  const hand = mixamoBone(root, `${side}Hand`);
  const index1 = mixamoBone(root, `${side}HandIndex1`);
  const middle1 = mixamoBone(root, `${side}HandMiddle1`);
  const middle2 = mixamoBone(root, `${side}HandMiddle2`);
  const pinky1 = mixamoBone(root, `${side}HandPinky1`);
  if (!hand || !index1 || !middle1 || !pinky1) return undefined;

  const pHand = hand.getWorldPosition(new THREE.Vector3());
  const pI1 = index1.getWorldPosition(new THREE.Vector3());
  const pM1 = middle1.getWorldPosition(new THREE.Vector3());
  const pM2 = middle2 ? middle2.getWorldPosition(new THREE.Vector3()) : pM1.clone().add(pM1.clone().sub(pHand));
  const pP1 = pinky1.getWorldPosition(new THREE.Vector3());

  const palmLength = THREE.MathUtils.clamp(pHand.distanceTo(pM1), 0.034, 0.105);
  const alongWorld = pM1.clone().sub(pHand);
  if (alongWorld.lengthSq() < 1e-8) alongWorld.copy(pM2).sub(pM1);
  alongWorld.normalize();

  // `acrossWorld` points from Pinky toward Index (radial / thumb side) on BOTH hands.
  const acrossWorld = pI1.clone().sub(pP1);
  acrossWorld.addScaledVector(alongWorld, -acrossWorld.dot(alongWorld));
  if (acrossWorld.lengthSq() < 1e-8) acrossWorld.set(0, 0, 1);
  acrossWorld.normalize();

  // Chirality-aware palmar normal (verified positive thumb palmar projection across all GLB rigs):
  const palmWorld = side === "Right"
    ? new THREE.Vector3().crossVectors(acrossWorld, alongWorld).normalize()
    : new THREE.Vector3().crossVectors(alongWorld, acrossWorld).normalize();

  const invHandWorldQ = hand.getWorldQuaternion(new THREE.Quaternion()).invert();
  const alongLocal = alongWorld.clone().applyQuaternion(invHandWorldQ).normalize();
  const acrossLocal = acrossWorld.clone().applyQuaternion(invHandWorldQ).normalize();
  const palmLocal = palmWorld.clone().applyQuaternion(invHandWorldQ).normalize();
  const uLocal = new THREE.Vector3().crossVectors(alongLocal, palmLocal).normalize();
  const basisInvQ = new THREE.Quaternion()
    .setFromRotationMatrix(new THREE.Matrix4().makeBasis(uLocal, alongLocal, palmLocal))
    .invert();

  const digitNames: readonly HandDigitName[] = ["Thumb", "Index", "Middle", "Ring", "Pinky"];
  const digits: FingerJointCalibration[] = [];
  for (const digit of digitNames) {
    const b1 = mixamoBone(root, `${side}Hand${digit}1`);
    const b2 = mixamoBone(root, `${side}Hand${digit}2`);
    const b3 = mixamoBone(root, `${side}Hand${digit}3`);
    const b4 = mixamoBone(root, `${side}Hand${digit}4`);
    const chain = [b1, b2, b3] as const;
    for (let idx = 0; idx < 3; idx++) {
      const bone = chain[idx];
      if (!bone) continue;
      const joint = (idx + 1) as 1 | 2 | 3;
      const restQ = bone.quaternion.clone();
      const bonePos = bone.getWorldPosition(new THREE.Vector3());
      const nextBone = idx === 0 ? b2 : idx === 1 ? b3 : b4;
      const prevBone = idx === 2 ? b2 : idx === 1 ? b1 : hand;
      const childDirWorld = nextBone
        ? nextBone.getWorldPosition(new THREE.Vector3()).sub(bonePos)
        : prevBone
          ? bonePos.clone().sub(prevBone.getWorldPosition(new THREE.Vector3()))
          : alongWorld.clone();
      if (childDirWorld.lengthSq() < 1e-8) childDirWorld.copy(alongWorld);
      childDirWorld.normalize();

      // Positive flex curls 4 fingers straight into `palmWorld`, and curls Thumb inward across
      // the palm toward the ulnar/pinky side (`palm * 0.44 - across * 0.90`).
      const curlTargetWorld = digit === "Thumb"
        ? palmWorld.clone().multiplyScalar(0.44).addScaledVector(acrossWorld, -0.90).normalize()
        : palmWorld;
      const flexWorld = new THREE.Vector3().crossVectors(childDirWorld, curlTargetWorld);
      if (flexWorld.lengthSq() < 1e-8) {
        flexWorld.copy(digit === "Thumb" ? alongWorld : acrossWorld);
      }
      flexWorld.normalize();

      // Positive splay moves finger toward `+acrossWorld` (radial / Index side) on BOTH hands;
      // for Thumb, positive splay opposes thumb deeper out in front of the palm (`palm * 0.80 + along * 0.60`).
      const splayTargetWorld = digit === "Thumb"
        ? palmWorld.clone().multiplyScalar(0.80).addScaledVector(alongWorld, 0.60).normalize()
        : acrossWorld;
      const splayWorld = new THREE.Vector3().crossVectors(childDirWorld, splayTargetWorld);
      if (splayWorld.lengthSq() < 1e-8) splayWorld.copy(palmWorld);
      splayWorld.normalize();

      const invBoneWorldQ = bone.getWorldQuaternion(new THREE.Quaternion()).invert();
      const flexAxisLocal = flexWorld.applyQuaternion(invBoneWorldQ).normalize();
      const splayAxisLocal = splayWorld.applyQuaternion(invBoneWorldQ).normalize();
      digits.push({ bone, digit, joint, restQ, flexAxisLocal, splayAxisLocal });
    }
  }

  return { hand, palmLength, alongLocal, acrossLocal, palmLocal, basisInvQ, digits };
}

export function calibrateHandRig(root: THREE.Object3D): HandRigCalibration {
  root.updateMatrixWorld(true);
  const cal: HandRigCalibration = {
    Left: measureHandSide(root, "Left"),
    Right: measureHandSide(root, "Right"),
  };
  handRigCache.set(root, cal);
  return cal;
}

export function getHandRig(root: THREE.Object3D): HandRigCalibration {
  return handRigCache.get(root) ?? calibrateHandRig(root);
}

const _orientAlong = new THREE.Vector3();
const _orientPalm = new THREE.Vector3();
const _orientU = new THREE.Vector3();
const _orientMat = new THREE.Matrix4();
const _orientWorldQ = new THREE.Quaternion();
const _orientParentInvQ = new THREE.Quaternion();

/**
 * Orient `LeftHand` or `RightHand` in O(1) so its metacarpal/knuckle axis points along
 * `desiredAlongWorld` and its anatomical palm normal faces `desiredPalmWorld` on ANY GLB rig.
 */
export function orientHandWorld(
  root: THREE.Object3D,
  side: "Left" | "Right",
  desiredAlongWorld: THREE.Vector3,
  desiredPalmWorld: THREE.Vector3,
): boolean {
  const cal = getHandRig(root)[side];
  if (!cal || !cal.hand.parent) return false;
  _orientAlong.copy(desiredAlongWorld);
  if (_orientAlong.lengthSq() < 1e-8) return false;
  _orientAlong.normalize();
  _orientPalm.copy(desiredPalmWorld).addScaledVector(_orientAlong, -desiredPalmWorld.dot(_orientAlong));
  if (_orientPalm.lengthSq() < 1e-8) return false;
  _orientPalm.normalize();
  _orientU.crossVectors(_orientAlong, _orientPalm).normalize();
  _orientMat.makeBasis(_orientU, _orientAlong, _orientPalm);
  _orientWorldQ.setFromRotationMatrix(_orientMat).multiply(cal.basisInvQ);
  cal.hand.parent.getWorldQuaternion(_orientParentInvQ).invert();
  cal.hand.quaternion.copy(_orientParentInvQ.multiply(_orientWorldQ));
  cal.hand.updateWorldMatrix(false, true);
  return true;
}

const _gripFlexQ = new THREE.Quaternion();
const _gripSplayQ = new THREE.Quaternion();

interface DigitPoseSpec {
  Thumb: readonly [number, number, number];
  ThumbSplay: readonly [number, number, number];
  Index: readonly [number, number, number];
  Middle: readonly [number, number, number];
  Ring: readonly [number, number, number];
  Pinky: readonly [number, number, number];
  /** Per-finger radial/ulnar splay `[Index, Middle, Ring, Pinky]` at MCP joint 1 (+ = toward Index). */
  fingerSplay: readonly [number, number, number, number];
}

const GRIP_STYLE_SPECS: Record<GripStyle, DigitPoseSpec> = {
  // Steering wheel (~3.8 cm leather rim): 4 fingers closed neatly together wrapping around the outer/front
  // torus tube + thumb hooked snugly inward around the inner rim (zero splayed fingers or upward hitchhiker thumb!).
  rim: {
    Thumb: [0.68, 0.78, 0.48],
    ThumbSplay: [0.24, 0.10, 0],
    Index: [1.02, 1.24, 0.90],
    Middle: [1.06, 1.28, 0.94],
    Ring: [1.10, 1.30, 0.96],
    Pinky: [1.14, 1.34, 0.98],
    fingerSplay: [-0.045, -0.015, 0.018, 0.05],
  },
  // Cylindrical bar/handle/pole/paddle/rein grip: solid closed wrap with opposing thumb hooked underneath bar.
  wrap: {
    Thumb: [0.76, 0.88, 0.56],
    ThumbSplay: [0.32, 0.14, 0],
    Index: [0.96, 1.20, 0.88],
    Middle: [1.00, 1.24, 0.92],
    Ring: [1.06, 1.28, 0.95],
    Pinky: [1.10, 1.32, 0.98],
    fingerSplay: [-0.035, -0.01, 0.015, 0.04],
  },
  // Tight closed combat fist / drumstick fulcrum: deep 3-phalanx curl + thumb clamped tightly down over index/middle phalanges.
  fist: {
    Thumb: [0.88, 0.96, 0.62],
    ThumbSplay: [-0.08, 0.04, 0],
    Index: [1.32, 1.54, 1.18],
    Middle: [1.36, 1.58, 1.20],
    Ring: [1.40, 1.60, 1.22],
    Pinky: [1.44, 1.62, 1.24],
    fingerSplay: [-0.045, -0.015, 0.018, 0.05],
  },
  // Firearm pistol grip: index poised curved inside trigger guard; middle/ring/pinky wrapped tight on grip.
  trigger: {
    Thumb: [0.50, 0.60, 0.34],
    ThumbSplay: [0.16, 0.06, 0],
    Index: [0.38, 0.68, 0.46],
    Middle: [1.04, 1.26, 0.94],
    Ring: [1.08, 1.30, 0.98],
    Pinky: [1.12, 1.34, 1.00],
    fingerSplay: [0.06, -0.01, 0.015, 0.04],
  },
  // Supinated rifle handguard / foregrip cradle: U-shaped upward support cup.
  cradle: {
    Thumb: [0.44, 0.54, 0.32],
    ThumbSplay: [0.20, 0.08, 0],
    Index: [0.62, 0.84, 0.58],
    Middle: [0.68, 0.88, 0.62],
    Ring: [0.72, 0.92, 0.64],
    Pinky: [0.76, 0.94, 0.66],
    fingerSplay: [0.03, 0.01, -0.01, -0.03],
  },
  // 3-finger precision pinch (mahjong tiles, poker cards, bowstring draw, fork/skewer/bait, phone cradle).
  pinch: {
    Thumb: [0.60, 0.56, 0.32],
    ThumbSplay: [0.30, 0.12, 0],
    Index: [0.56, 0.78, 0.52],
    Middle: [0.66, 0.86, 0.58],
    Ring: [0.76, 0.96, 0.66],
    Pinky: [0.84, 1.02, 0.72],
    fingerSplay: [0.02, 0, -0.015, -0.03],
  },
  // Wide 5-finger athletic basketball cup (dribble, jump-shot, slam-dunk).
  bball: {
    Thumb: [0.20, 0.30, 0.22],
    ThumbSplay: [-0.18, -0.06, 0],
    Index: [0.32, 0.46, 0.36],
    Middle: [0.34, 0.48, 0.38],
    Ring: [0.36, 0.50, 0.38],
    Pinky: [0.38, 0.52, 0.40],
    fingerSplay: [0.15, 0.05, -0.06, -0.16],
  },
  // Flat open hand with fingers held neatly together (prone ground plant, swimming stroke paddles, crisp wave/clap).
  flat: {
    Thumb: [0.22, 0.14, 0.08],
    ThumbSplay: [0.08, 0, 0],
    Index: [0.06, 0.08, 0.05],
    Middle: [0.06, 0.08, 0.05],
    Ring: [0.07, 0.09, 0.06],
    Pinky: [0.08, 0.10, 0.06],
    fingerSplay: [-0.045, -0.015, 0.018, 0.05],
  },
  // Relaxed natural anatomical rest arcade (flexor tendon resting tone cascade: Index ~11° -> Pinky ~24°).
  light: {
    Thumb: [0.16, 0.18, 0.10],
    ThumbSplay: [0.08, 0.03, 0],
    Index: [0.16, 0.24, 0.14],
    Middle: [0.22, 0.32, 0.18],
    Ring: [0.28, 0.39, 0.23],
    Pinky: [0.34, 0.45, 0.27],
    fingerSplay: [0.016, 0.004, -0.012, -0.026],
  },
};

const FINGER_LANE_INDEX: Record<Exclude<HandDigitName, "Thumb">, 0 | 1 | 2 | 3> = {
  Index: 0,
  Middle: 1,
  Ring: 2,
  Pinky: 3,
};

/** Apply a calibrated, rig-independent 5-digit hand pose in O(1) without heap allocations. */
export function applyHandGrip(
  root: THREE.Object3D,
  side: "Left" | "Right",
  style: GripStyle = "wrap",
  curlScale = 1,
): void {
  const cal = getHandRig(root)[side];
  if (!cal) return;
  const spec = GRIP_STYLE_SPECS[style];
  for (let i = 0; i < cal.digits.length; i++) {
    const entry = cal.digits[i]!;
    const jIdx = entry.joint - 1;
    const flex = spec[entry.digit][jIdx]! * curlScale;
    const splay = entry.digit === "Thumb"
      ? spec.ThumbSplay[jIdx]!
      : entry.joint === 1
        ? spec.fingerSplay[FINGER_LANE_INDEX[entry.digit]]!
        : 0;
    entry.bone.quaternion.copy(entry.restQ);
    if (Math.abs(splay) > 1e-4) {
      entry.bone.quaternion.multiply(_gripSplayQ.setFromAxisAngle(entry.splayAxisLocal, splay));
    }
    if (Math.abs(flex) > 1e-4) {
      entry.bone.quaternion.multiply(_gripFlexQ.setFromAxisAngle(entry.flexAxisLocal, flex));
    }
  }
}

/** Apply custom per-joint flex/splay on a single calibrated digit relative to bind `restQ` (zero drift!). */
function applyCalibratedDigitPose(
  root: THREE.Object3D,
  side: "Left" | "Right",
  digit: HandDigitName,
  flex1: number,
  flex2: number,
  flex3: number,
  splay1 = 0,
): void {
  const cal = getHandRig(root)[side];
  if (!cal) return;
  for (let i = 0; i < cal.digits.length; i++) {
    const entry = cal.digits[i]!;
    if (entry.digit !== digit) continue;
    const flex = entry.joint === 1 ? flex1 : entry.joint === 2 ? flex2 : flex3;
    const splay = entry.joint === 1 ? splay1 : 0;
    entry.bone.quaternion.copy(entry.restQ);
    if (Math.abs(splay) > 1e-4) {
      entry.bone.quaternion.multiply(_gripSplayQ.setFromAxisAngle(entry.splayAxisLocal, splay));
    }
    if (Math.abs(flex) > 1e-4) {
      entry.bone.quaternion.multiply(_gripFlexQ.setFromAxisAngle(entry.flexAxisLocal, flex));
    }
  }
}

const SELFIE_WRIST = new THREE.Vector3(-0.21, 1.49, 0.42);
const SELFIE_ELBOW = new THREE.Vector3(-0.54, 1.19, 0.24);

function createSelfieHold(body: THREE.Object3D, hand: THREE.Object3D) {
  const phone = makeIphone();
  const cal = getHandRig(body).Right;
  const lowerArm = hand.parent!;
  const neutralHand = hand.quaternion.clone().invert();
  const parentRotation = new THREE.Quaternion();
  const forearmTwist = new THREE.Quaternion();
  const twistDelta = new THREE.Quaternion();
  const inverseForearm = new THREE.Quaternion();
  const worldToUpperArm = new THREE.Quaternion();
  const wristWorld = new THREE.Quaternion();
  const bodyWorldQ = new THREE.Quaternion();
  const forearm = new THREE.Vector3();
  const elbow = new THREE.Vector3();
  const animatedWrist = new THREE.Vector3();
  const desiredAlong = new THREE.Vector3();
  const desiredPalm = new THREE.Vector3();

  // Natural upper-body bones (head tilt & subtle spine lean; left arm stays relaxed in natural idle)
  const headBone = mixamoBone(body, "Head");
  const neckBone = mixamoBone(body, "Neck");
  const spine2Bone = mixamoBone(body, "Spine2");
  const rightShoulder = mixamoBone(body, "RightShoulder");
  const headTiltQ = new THREE.Quaternion();
  const neckTiltQ = new THREE.Quaternion();
  const spineLeanQ = new THREE.Quaternion();
  const rightShoulderQ = new THREE.Quaternion();
  let elapsed = 0;

  const poseArm = (t = 0) => {
    const swayY = Math.sin(t * 1.65) * 0.008;
    const swayX = Math.cos(t * 1.1) * 0.005;
    if (rightShoulder) {
      rightShoulderQ.setFromEuler(new THREE.Euler(0.12, 0.06, -0.14));
      rightShoulder.quaternion.multiply(rightShoulderQ);
    }
    animatedWrist.set(SELFIE_WRIST.x + swayX, SELFIE_WRIST.y + swayY, SELFIE_WRIST.z);
    applyCyclingLimbIK(body, "Right", "Arm", "ForeArm", "Hand", -1, animatedWrist, SELFIE_ELBOW);
    body.getWorldQuaternion(bodyWorldQ);
    // Right palm faces back toward the character's face (-Z in body space), fingers run horizontally
    // across the rear of the portrait iPhone (+X in body space) so Thumb/Index (+across) is UP (+Y)!
    desiredPalm.set(0.18, -0.06, -0.98).normalize().applyQuaternion(bodyWorldQ);
    desiredAlong.set(0.97, 0.14, 0.17).normalize().applyQuaternion(bodyWorldQ);
    orientHandWorld(body, "Right", desiredAlong, desiredPalm);

    // Share natural forearm supination so the wrist sleeve never pinches.
    hand.getWorldQuaternion(wristWorld);
    hand.getWorldPosition(forearm).sub(lowerArm.getWorldPosition(elbow)).normalize();
    lowerArm.getWorldQuaternion(parentRotation);
    twistDelta.copy(wristWorld).multiply(neutralHand).multiply(inverseForearm.copy(parentRotation).invert());
    const projection = twistDelta.x * forearm.x + twistDelta.y * forearm.y + twistDelta.z * forearm.z;
    const roll = 2 * Math.atan2(projection, twistDelta.w);
    const shortestRoll = Math.atan2(Math.sin(roll), Math.cos(roll));
    const maxRoll = THREE.MathUtils.degToRad(58);
    forearmTwist.setFromAxisAngle(forearm, THREE.MathUtils.clamp(shortestRoll * 0.65, -maxRoll, maxRoll));
    parentRotation.premultiply(forearmTwist);
    if (lowerArm.parent) {
      lowerArm.parent.getWorldQuaternion(worldToUpperArm);
      lowerArm.quaternion.copy(worldToUpperArm.invert().multiply(parentRotation));
      hand.quaternion.copy(parentRotation.invert().multiply(wristWorld));
    }

    const blend = Math.min(1, t / 0.28);
    const smooth = blend * blend * (3 - 2 * blend);
    if (smooth > 0.001) {
      if (spine2Bone) {
        spineLeanQ.setFromEuler(new THREE.Euler(0.03 * smooth, -0.07 * smooth, 0.04 * smooth));
        spine2Bone.quaternion.multiply(spineLeanQ);
      }
      if (neckBone) {
        neckTiltQ.setFromEuler(new THREE.Euler(0.04 * smooth, -0.05 * smooth, 0.05 * smooth));
        neckBone.quaternion.multiply(neckTiltQ);
      }
      if (headBone) {
        const microNod = Math.sin(t * 1.4) * 0.015;
        headTiltQ.setFromEuler(new THREE.Euler((0.05 + microNod) * smooth, -0.08 * smooth, 0.10 * smooth));
        headBone.quaternion.multiply(headTiltQ);
      }
    }
  };

  poseArm(0);
  hand.add(phone);
  const scale = Math.max(0.01, hand.getWorldScale(new THREE.Vector3()).x);
  phone.scale.setScalar(1 / scale);

  // Align portrait iPhone using calibrated hand local frame:
  //   phone +Z (glass screen) = palmLocal (facing character's face)
  //   phone +Y (top / Dynamic Island) = acrossLocal (pointing UP)
  //   phone +X (right titanium rail) = acrossLocal × palmLocal
  if (cal) {
    const phoneY = cal.acrossLocal.clone().normalize();
    const phoneZ = cal.palmLocal.clone().addScaledVector(phoneY, -cal.palmLocal.dot(phoneY)).normalize();
    const phoneX = new THREE.Vector3().crossVectors(phoneY, phoneZ).normalize();
    phone.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(phoneX, phoneY, phoneZ));
    const middle1 = mixamoBone(hand, "RightHandMiddle1");
    const center = middle1
      ? hand.worldToLocal(middle1.getWorldPosition(new THREE.Vector3()))
      : cal.alongLocal.clone().multiplyScalar(cal.palmLength);
    phone.position.copy(center)
      .addScaledVector(cal.alongLocal, 0.016 / scale)
      .addScaledVector(cal.palmLocal, 0.024 / scale)
      .addScaledVector(cal.acrossLocal, 0.008 / scale);
  } else {
    phone.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
      new THREE.Vector3(0, -1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1),
    ));
    phone.position.set(0.01, 0.055 / scale, 0.026 / scale);
  }
  hand.updateMatrixWorld(true);

  // Solve exact 9mm skin-cleared 5-finger titanium side-rail clamp via `fitHandToBox`!
  const digitSpecs: ReadonlyArray<{
    name: HandDigitName;
    target: THREE.Vector3;
    opposing?: boolean;
    curlToward: THREE.Vector3;
  }> = [
    { name: "Thumb", target: new THREE.Vector3(0.039, -0.014, 0.001), opposing: true, curlToward: new THREE.Vector3(-1, 0, 0.35).normalize() },
    { name: "Index", target: new THREE.Vector3(-0.039, 0.034, -0.001), curlToward: new THREE.Vector3(1, 0, 0.45).normalize() },
    { name: "Middle", target: new THREE.Vector3(-0.039, 0.008, -0.001), curlToward: new THREE.Vector3(1, 0, 0.45).normalize() },
    { name: "Ring", target: new THREE.Vector3(-0.039, -0.018, -0.001), curlToward: new THREE.Vector3(1, 0, 0.45).normalize() },
    { name: "Pinky", target: new THREE.Vector3(-0.022, -0.075, -0.001), curlToward: new THREE.Vector3(0.5, 1, 0.45).normalize() },
  ];
  const fingerContacts: FingerContact[] = [];
  for (const spec of digitSpecs) {
    const b1 = mixamoBone(hand, `RightHand${spec.name}1`);
    const b2 = mixamoBone(hand, `RightHand${spec.name}2`);
    const b3 = mixamoBone(hand, `RightHand${spec.name}3`);
    if (!b1 || !b2 || !b3) continue;
    const tipOffset = b3.position.length() > 1e-4
      ? b3.position.clone().multiplyScalar(0.85)
      : new THREE.Vector3(0, 0.018 / scale, 0);
    fingerContacts.push({
      bones: [b1, b2, b3],
      tip: tipOffset,
      target: spec.target,
      opposing: spec.opposing,
      curlToward: spec.curlToward,
    });
  }
  const fittedGrip = fingerContacts.length === 5
    ? fitHandToBox(phone, new THREE.Vector3(0.036, 0.074, 0.0045), fingerContacts)
    : null;

  return {
    update(dt = 1 / 60) {
      elapsed += Math.min(0.05, Math.max(0.001, dt));
      poseArm(elapsed);
      if (fittedGrip) {
        fittedGrip.apply();
      } else {
        applyHandGrip(body, "Right", "pinch");
      }
    },
    dispose() {
      fittedGrip?.restore();
      for (const child of phone.children) {
        const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      phone.removeFromParent();
    },
  };
}

/** Portrait iPhone: titanium frame, camera app on the glass, island and rear camera plateau. */
function makeIphone(): THREE.Group {
  const phone = new THREE.Group();
  phone.name = "iphone";
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(0.072, 0.148, 0.008),
    new THREE.MeshStandardMaterial({ color: 0xc5c8ce, metalness: 0.86, roughness: 0.24 }),
  );
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.064, 0.138),
    new THREE.MeshStandardMaterial({
      map: iphoneScreenMap(),
      emissive: 0xffffff,
      emissiveMap: iphoneScreenMap(),
      emissiveIntensity: 0.9,
      roughness: 0.18,
      metalness: 0.04,
    }),
  );
  glass.position.z = 0.0043;
  const island = new THREE.Mesh(
    new THREE.BoxGeometry(0.024, 0.0072, 0.001),
    new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.45, metalness: 0.1 }),
  );
  island.position.set(0, 0.058, 0.0048);
  const plateau = new THREE.Mesh(
    new THREE.BoxGeometry(0.03, 0.03, 0.0024),
    new THREE.MeshStandardMaterial({ color: 0x1a1a1c, metalness: 0.55, roughness: 0.32 }),
  );
  plateau.position.set(-0.015, 0.046, -0.005);
  const lensMat = new THREE.MeshStandardMaterial({ color: 0x0b1a33, metalness: 0.4, roughness: 0.15, emissive: 0x123056, emissiveIntensity: 0.35 });
  const lensA = new THREE.Mesh(new THREE.CircleGeometry(0.0055, 16), lensMat);
  const lensB = lensA.clone();
  lensA.position.set(-0.022, 0.053, -0.0064);
  lensB.position.set(-0.009, 0.040, -0.0064);
  lensA.rotation.y = Math.PI;
  lensB.rotation.y = Math.PI;
  phone.add(frame, glass, island, plateau, lensA, lensB);
  return phone;
}

function iphoneScreenMap(): THREE.CanvasTexture {
  if (iphoneScreenTexture) return iphoneScreenTexture;
  const canvas = document.createElement("canvas");
  canvas.width = 180;
  canvas.height = 390;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    iphoneScreenTexture = new THREE.CanvasTexture(canvas);
    return iphoneScreenTexture;
  }
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, 180, 390);
  const preview = ctx.createLinearGradient(0, 48, 0, 280);
  preview.addColorStop(0, "#8eb0cf");
  preview.addColorStop(0.42, "#9bb57a");
  preview.addColorStop(1, "#355233");
  ctx.fillStyle = preview;
  ctx.fillRect(10, 46, 160, 236);
  ctx.fillStyle = "#f5f5f7";
  ctx.font = "600 18px sans-serif";
  ctx.fillText("9:41", 16, 32);
  ctx.font = "12px sans-serif";
  ctx.fillStyle = "#ffd60a";
  ctx.fillText("照片", 74, 304);
  ctx.fillStyle = "rgba(245,245,247,0.72)";
  ctx.fillText("人像", 28, 304);
  ctx.fillText("视频", 124, 304);
  ctx.strokeStyle = "#f5f5f7";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(90, 344, 22, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#f5f5f7";
  ctx.beginPath();
  ctx.arc(90, 344, 15, 0, Math.PI * 2);
  ctx.fill();
  iphoneScreenTexture = new THREE.CanvasTexture(canvas);
  iphoneScreenTexture.colorSpace = THREE.SRGBColorSpace;
  iphoneScreenTexture.anisotropy = 4;
  return iphoneScreenTexture;
}

const _ikStart = new THREE.Vector3();
const _ikElbow = new THREE.Vector3();
const _ikWrist = new THREE.Vector3();
const _ikTarget = new THREE.Vector3();
const _ikToTarget = new THREE.Vector3();
const _ikPolePt = new THREE.Vector3();
const _ikPole = new THREE.Vector3();
const _ikElbowTarget = new THREE.Vector3();

/** Two-bone IK places the wrist/ankle on a measured bike contact point (zero per-call Vector3 allocations). */
export function applyCyclingLimbIK(
  root: THREE.Object3D,
  side: "Left" | "Right",
  limb: "Arm" | "UpLeg",
  lowerLimb: "ForeArm" | "Leg",
  endLimb: "Hand" | "Foot",
  sideSign: 1 | -1,
  localTarget: THREE.Vector3,
  bendPole: THREE.Vector3,
  updateWholeRig = true,
): void {
  const upper = mixamoBone(root, `${side}${limb}`);
  const fore = mixamoBone(root, `${side}${lowerLimb}`);
  const end = mixamoBone(root, `${side}${endLimb}`);
  if (!upper || !fore || !end) return;
  const start = upper.getWorldPosition(_ikStart);
  const elbow = fore.getWorldPosition(_ikElbow);
  const wrist = end.getWorldPosition(_ikWrist);
  const upperLength = start.distanceTo(elbow);
  const foreLength = elbow.distanceTo(wrist);
  if (upperLength < 0.01 || foreLength < 0.01) return;
  const target = root.localToWorld(_ikTarget.copy(localTarget));
  const toTarget = _ikToTarget.copy(target).sub(start);
  const distance = Math.max(0.001, toTarget.length());
  const direction = toTarget.multiplyScalar(1 / distance);
  const reach = THREE.MathUtils.clamp(distance, Math.abs(upperLength - foreLength) + 0.005, upperLength + foreLength - 0.005);
  if (distance !== reach) target.copy(start).addScaledVector(direction, reach);
  const along = (upperLength * upperLength - foreLength * foreLength + reach * reach) / (2 * reach);
  const bend = Math.sqrt(Math.max(0, upperLength * upperLength - along * along));
  const polePoint = root.localToWorld(_ikPolePt.copy(bendPole).setX(Math.abs(bendPole.x) * sideSign));
  const pole = _ikPole.copy(polePoint).sub(start);
  pole.addScaledVector(direction, -pole.dot(direction));
  if (pole.lengthSq() < 1e-8) pole.set(sideSign, -0.5, -0.5);
  pole.normalize();
  const elbowTarget = _ikElbowTarget.copy(start).addScaledVector(direction, along).addScaledVector(pole, bend);
  aimBoneAt(upper, fore, elbowTarget);
  aimBoneAt(fore, end, target);
  if (updateWholeRig) root.updateMatrixWorld(true);
}

const _bindSideOut = new THREE.Vector3();
const _bindInward = new THREE.Vector3();
const _bindForward = new THREE.Vector3();
const _bindWheelNormal = new THREE.Vector3();
const _bindTangent = new THREE.Vector3();
const _bindTubeX = new THREE.Vector3();
const _bindTubeY = new THREE.Vector3();
const _bindTubeZ = new THREE.Vector3();
const _bindTubeMat = new THREE.Matrix4();
const _bindHandWorldQ = new THREE.Quaternion();
const _bindParentInvQ = new THREE.Quaternion();
const _bindHandScale = new THREE.Vector3();
const _bindWristOffset = new THREE.Vector3();
const _bindWristWorld = new THREE.Vector3();
const _bindWristLocal = new THREE.Vector3();
const _bindArmPole = new THREE.Vector3();
const _bindWorldUp = new THREE.Vector3(0, 1, 0);

/**
 * Solve an exact, collision-free human 5-finger wrap around a curved steering-wheel torus
 * (`isTorus = true`, R_major = 0.15m, R_tube = 0.0165m) or cylindrical bar (`isTorus = false`)
 * using `fitHandContacts` signed-distance clearance (cached once per skeleton hand).
 */
function getSolvedTubeGrip(
  root: THREE.Object3D,
  cal: HandSideCalibration,
  side: "Left" | "Right",
  isTorus: boolean,
): SolvedTubeGrip | undefined {
  if (cal.digits.length < 15) return undefined;
  const hand = cal.hand;
  const middle1 = mixamoBone(root, `${side}HandMiddle1`);
  if (!middle1) return undefined;

  const handScaleVec = hand.getWorldScale(new THREE.Vector3());
  const handScale = Math.max(1e-4, (Math.abs(handScaleVec.x) + Math.abs(handScaleVec.y) + Math.abs(handScaleVec.z)) / 3);
  const worldPalm = Math.max(
    0.025,
    hand.getWorldPosition(new THREE.Vector3()).distanceTo(middle1.getWorldPosition(new THREE.Vector3())),
  );

  const cached = isTorus ? cal.solvedRimGrip : cal.solvedBarGrip;
  if (cached && Math.abs(cached.solvedWorldPalm - worldPalm) < 0.003) return cached;

  // Save live finger quaternions and temporarily restore bind pose for clean deterministic solve
  const savedQuats = cal.digits.map((d) => d.bone.quaternion.clone());
  for (const d of cal.digits) d.bone.quaternion.copy(d.restQ);
  hand.updateWorldMatrix(true, true);

  const s = side === "Left" ? 1 : -1;
  const anatomicalScale = THREE.MathUtils.clamp(worldPalm / 0.080, 0.45, 1.35);
  // 1.0 unit inside `tube` local space === 1.0 TRUE WORLD METRE (so 15.5 mm real steering wheel rim
  // is solved at its exact 15.5 mm thickness even when the cabin rider is scaled to 0.68x!)
  const localMetre = 1 / handScale;

  // Exact anatomical SO(3) hand-to-rim posture:
  //   On a tilted 10-and-2 steering wheel (`isTorus`), `rimTangent` points upward & inward (~55° up, ~29° in),
  //   matching the human forearm vector from the seated elbow! Setting `beta = 36° (0.63 rad)` and `alpha = 15° (0.26 rad)`
  //   keeps the wrist-to-forearm bend at a natural ~15° while advancing all 4 MCP knuckles right onto the outer rim!
  const alpha = isTorus ? 0.28 : 0.36;
  const beta = isTorus ? 0.54 : 0.18;
  // Palmar transverse-arch roll `gamma` (~14° on curved torus rim) lifts Index1 outward (+rad)
  // so all 4 MCP knuckles (Index1, Middle1, Ring1, Pinky1) sit equidistant (~20mm) from the rim!
  const gamma = isTorus ? 0.19 : 0.09;
  const sinA = Math.sin(alpha), cosA = Math.cos(alpha);
  const sinB = Math.sin(beta), cosB = Math.cos(beta);
  const sinG = Math.sin(gamma), cosG = Math.cos(gamma);
  const acrossG = cal.acrossLocal.clone().multiplyScalar(cosG).addScaledVector(cal.palmLocal, sinG).normalize();
  const palmG = cal.palmLocal.clone().multiplyScalar(cosG).addScaledVector(cal.acrossLocal, -sinG).normalize();

  const tubeY = cal.alongLocal.clone().multiplyScalar(sinB)
    .addScaledVector(acrossG, cosB)
    .normalize();
  const tubeX = cal.alongLocal.clone().multiplyScalar(cosB * sinA)
    .addScaledVector(acrossG, -sinB * sinA)
    .addScaledVector(palmG, -cosA);
  tubeX.addScaledVector(tubeY, -tubeX.dot(tubeY)).normalize().multiplyScalar(s);
  const tubeZ = new THREE.Vector3().crossVectors(tubeX, tubeY).normalize();

  const tube = new THREE.Object3D();
  tube.scale.setScalar(localMetre);
  tube.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(tubeX, tubeY, tubeZ));
  const m1Local = hand.worldToLocal(middle1.getWorldPosition(new THREE.Vector3()));
  // Seed tube center snugly against the upper palm / MCP crease so ALL FOUR MCP knuckles (Index..Pinky)
  // sit outside r >= 20mm on the outer rim and bend together side-by-side (zero pointing Index finger!)
  tube.position.copy(m1Local)
    .addScaledVector(palmG, 0.019 * anatomicalScale * localMetre)
    .addScaledVector(cal.alongLocal, 0.004 * anatomicalScale * localMetre);
  hand.add(tube);
  hand.updateWorldMatrix(true, true);

  const rTube = isTorus ? 0.0155 : 0.0150; // True world tube radius (15.5 mm sedan steering rim / 15.0 mm bar)
  const skinPad = 0.0068 * anatomicalScale; // Joint centerline pad (~4.7 mm at 0.68x, ~6.8 mm at 1.0x)
  const chordClearance = 0.0048 * anatomicalScale; // Inside phalanx chord clearance (~3.3 mm at 0.68x -> zero skin clip!)
  const rContact = rTube + skinPad;
  const rMajor = 0.140; // True world steering wheel torus major radius (140 mm)

  const specs: ReadonlyArray<{
    name: HandDigitName;
    y: number;
    ang: number;
    distAng?: number;
    distY?: number;
    opposing?: boolean;
  }> = [
    // 4 fingers wrap tightly side-by-side over outer edge (0°) -> front face (90°) -> inner side (180°..208°)
    { name: "Index", y: 0.017 * anatomicalScale, ang: Math.PI * 1.14, distAng: Math.PI * 0.88 },
    { name: "Middle", y: 0.006 * anatomicalScale, ang: Math.PI * 1.16, distAng: Math.PI * 0.90 },
    { name: "Ring", y: -0.009 * anatomicalScale, ang: Math.PI * 1.14, distAng: Math.PI * 0.88 },
    { name: "Pinky", y: -0.023 * anatomicalScale, ang: Math.PI * 1.06, distAng: Math.PI * 0.80 },
    // Real human thumb rests smoothly UPWARD along the driver-facing inner side of the rim
    {
      name: "Thumb",
      y: 0.050 * anatomicalScale,
      distY: 0.036 * anatomicalScale,
      ang: -Math.PI * 0.86,
      distAng: -Math.PI * 0.80,
      opposing: true,
    },
  ];

  const torusRadialShift = (yVal: number) =>
    isTorus ? -(rMajor - Math.sqrt(Math.max(0, rMajor * rMajor - yVal * yVal))) : 0;

  const fingerCurlDir = new THREE.Vector3(-s * cosA, 0, sinA).normalize();
  const thumbCurlDir = new THREE.Vector3(s * 0.55, 0.10, 0.83).normalize();

  const contacts: FingerContact[] = [];
  for (const sp of specs) {
    const b1 = mixamoBone(root, `${side}Hand${sp.name}1`);
    const b2 = mixamoBone(root, `${side}Hand${sp.name}2`);
    const b3 = mixamoBone(root, `${side}Hand${sp.name}3`);
    if (!b1 || !b2 || !b3) continue;
    const tip = b3.position.length() > 1e-4
      ? b3.position.clone().multiplyScalar(0.82)
      : new THREE.Vector3(0, 0.018 * anatomicalScale * localMetre, 0);
    const shift = torusRadialShift(sp.y);
    const dY = sp.distY ?? sp.y;
    const dShift = torusRadialShift(dY);
    contacts.push({
      bones: [b1, b2, b3],
      tip,
      target: new THREE.Vector3(s * (Math.cos(sp.ang) * rContact + shift), sp.y, Math.sin(sp.ang) * rContact),
      distalBaseTarget: sp.distAng !== undefined
        ? new THREE.Vector3(s * (Math.cos(sp.distAng) * rContact + dShift), dY, Math.sin(sp.distAng) * rContact)
        : undefined,
      opposing: sp.opposing,
      curlToward: sp.opposing ? thumbCurlDir : fingerCurlDir,
      maxSplay: sp.opposing ? 0.52 : 0.12,
    });
  }

  let solved: SolvedTubeGrip | undefined;
  if (contacts.length === 5) {
    fitHandContacts(
      tube,
      contacts,
      (pt) => {
        if (isTorus) {
          const qx = Math.hypot(pt.x + s * rMajor, pt.y) - rMajor;
          return Math.hypot(qx, pt.z) - rTube;
        }
        return Math.hypot(pt.x, pt.z) - rTube;
      },
      chordClearance,
    );
    solved = {
      solvedWorldPalm: worldPalm,
      tubePosLocal: tube.position.clone(),
      tubeBasisInvQ: tube.quaternion.clone().invert(),
      heldQuats: cal.digits.map((d) => d.bone.quaternion.clone()),
    };
    if (isTorus) cal.solvedRimGrip = solved;
    else cal.solvedBarGrip = solved;
  }

  hand.remove(tube);
  cal.digits.forEach((d, i) => d.bone.quaternion.copy(savedQuats[i]!));
  return solved;
}

export function bindRideHand(
  root: THREE.Object3D,
  side: "Left" | "Right",
  grip: THREE.Vector3,
  rearward: THREE.Vector3,
  driver: boolean,
  gripAtPalm = false,
  rimTangent?: THREE.Vector3,
  gripMode: RideHandGripMode = "auto",
  wheelNormal?: THREE.Vector3,
) {
  const cal = getHandRig(root)[side];
  const hand = cal?.hand ?? mixamoBone(root, `${side}Hand`);
  if (!hand) return;
  const sideSign: 1 | -1 = side === "Left" ? 1 : -1;

  const resolvedMode: Exclude<RideHandGripMode, "auto"> =
    gripMode !== "auto"
      ? gripMode
      : gripAtPalm
        ? "bar_vertical"
        : driver && rimTangent
          ? "steering"
          : driver
            ? "bar_vertical"
            : "bar_horizontal";

  _bindForward.copy(rearward).negate();
  if (_bindForward.lengthSq() < 1e-8) _bindForward.set(0, 0, 1);
  _bindForward.normalize();

  _bindSideOut.crossVectors(_bindWorldUp, rearward);
  if (_bindSideOut.lengthSq() < 1e-8) _bindSideOut.set(1, 0, 0);
  _bindSideOut.normalize().multiplyScalar(side === "Left" ? -1 : 1);
  _bindInward.copy(_bindSideOut).negate();

  // Build right-handed world tube frame [worldTubeX, worldTubeY, worldTubeZ] centered at `grip`:
  //   worldTubeY = cylinder/rim tangent pointing toward the Thumb/Index side of this hand
  //   worldTubeZ = forward wrap direction (away from palm approach into curled middle phalanges)
  //   worldTubeX = worldTubeY × worldTubeZ (guaranteed right-handed SO(3) with det = +1!)
  if (resolvedMode === "steering") {
    if (wheelNormal && wheelNormal.lengthSq() > 1e-6) {
      _bindWheelNormal.copy(wheelNormal).normalize();
    } else {
      _bindWheelNormal.copy(rearward).multiplyScalar(0.91).addScaledVector(_bindWorldUp, 0.41).normalize();
    }
    if (rimTangent && rimTangent.lengthSq() > 1e-6) {
      _bindTangent.copy(rimTangent).normalize();
    } else {
      _bindTangent.copy(_bindWorldUp);
    }
    _bindTubeY.copy(_bindTangent);
    // Forward direction perpendicular to the tilted steering wheel plane (-wheelNormal), orthogonalized against rimTangent
    _bindTubeZ.copy(_bindWheelNormal).negate();
    _bindTubeZ.addScaledVector(_bindTubeY, -_bindTubeZ.dot(_bindTubeY));
    if (_bindTubeZ.lengthSq() < 1e-6) _bindTubeZ.copy(_bindForward);
    _bindTubeZ.normalize();
    _bindTubeX.crossVectors(_bindTubeY, _bindTubeZ).normalize();
    // Place natural seated driver elbow pole ~0.30m below the actual shoulder in root-local space
    // (never at y=0.34 ankle height, which dropped elbows too low and bent wrists 67°!)
    const armBone = mixamoBone(root, `${side}Arm`);
    if (armBone) {
      armBone.getWorldPosition(_bindArmPole);
      root.worldToLocal(_bindArmPole);
      _bindArmPole.set(Math.abs(_bindArmPole.x) + 0.13, _bindArmPole.y - 0.24, _bindArmPole.z + 0.06);
    } else {
      _bindArmPole.set(0.30, 1.14, 0.04);
    }
  } else if (resolvedMode === "bar_overhead") {
    _bindTubeY.copy(_bindInward).normalize();
    _bindTubeZ.copy(_bindForward).multiplyScalar(0.72).addScaledVector(_bindWorldUp, 0.69);
    _bindTubeZ.addScaledVector(_bindTubeY, -_bindTubeZ.dot(_bindTubeY)).normalize();
    _bindTubeX.crossVectors(_bindTubeY, _bindTubeZ).normalize();
    _bindArmPole.set(0.36, 0.92, 0.14);
  } else if (resolvedMode === "bar_vertical") {
    _bindTubeY.copy(_bindWorldUp);
    _bindTubeZ.copy(_bindForward).multiplyScalar(0.66).addScaledVector(_bindInward, 0.75);
    _bindTubeZ.addScaledVector(_bindTubeY, -_bindTubeZ.dot(_bindTubeY)).normalize();
    _bindTubeX.crossVectors(_bindTubeY, _bindTubeZ).normalize();
    _bindArmPole.set(0.42, 0.76, -0.12);
  } else {
    // Horizontal bicycle / e-bike / scooter / motorcycle handlebar
    _bindTubeY.copy(_bindInward).normalize();
    _bindTubeZ.copy(_bindForward).multiplyScalar(0.78).addScaledVector(_bindWorldUp, -0.62);
    _bindTubeZ.addScaledVector(_bindTubeY, -_bindTubeZ.dot(_bindTubeY)).normalize();
    _bindTubeX.crossVectors(_bindTubeY, _bindTubeZ).normalize();
    _bindArmPole.set(0.34, 0.72, 0.26);
  }

  const solved = cal ? getSolvedTubeGrip(root, cal, side, resolvedMode === "steering") : undefined;
  if (solved && hand.parent) {
    _bindTubeMat.makeBasis(_bindTubeX, _bindTubeY, _bindTubeZ);
    _bindHandWorldQ.setFromRotationMatrix(_bindTubeMat).multiply(solved.tubeBasisInvQ);
    // Compute exact wrist world target so `hand.localToWorld(solved.tubePosLocal)` lands on `grip` to 0.0 mm!
    hand.getWorldScale(_bindHandScale);
    _bindWristOffset.copy(solved.tubePosLocal).multiply(_bindHandScale).applyQuaternion(_bindHandWorldQ);
    _bindWristWorld.copy(grip).sub(_bindWristOffset);
    _bindWristLocal.copy(_bindWristWorld);
    root.worldToLocal(_bindWristLocal);
    applyCyclingLimbIK(root, side, "Arm", "ForeArm", "Hand", sideSign, _bindWristLocal, _bindArmPole, false);

    hand.parent.getWorldQuaternion(_bindParentInvQ).invert();
    hand.quaternion.copy(_bindParentInvQ.multiply(_bindHandWorldQ));
    for (let i = 0; i < cal!.digits.length; i++) {
      cal!.digits[i]!.bone.quaternion.copy(solved.heldQuats[i]!);
    }
    hand.updateWorldMatrix(false, true);
    return;
  }

  // Fallback for minimal non-15-digit test skeletons
  const palmLength = cal?.palmLength ?? 0.06;
  _bindWristWorld.copy(grip).addScaledVector(rearward, palmLength * 0.85);
  _bindWristLocal.copy(_bindWristWorld);
  root.worldToLocal(_bindWristLocal);
  applyCyclingLimbIK(root, side, "Arm", "ForeArm", "Hand", sideSign, _bindWristLocal, _bindArmPole, false);
  hand.updateWorldMatrix(false, true);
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

export function createGlbActor(
  source: THREE.Group,
  clips: ResolvedClips,
  scale: number,
  opts: CharacterActorOpts = {},
  applyStreetMorphs?: (model: THREE.Object3D) => void,
): CharacterActor {
  const model = skeletonClone(source) as THREE.Group;
  applyStreetMorphs?.(model);
  const group = new THREE.Group();
  // Yaw must remain the first Euler axis even when the actor turns past 90°.
  // XYZ decomposition can represent a pure yaw as simultaneous X/Z half turns.
  group.rotation.order = "YXZ";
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
  group.userData.heightPreference = identityScale;
  const hips = mixamoBone(model, "Hips");
  if (hips) group.userData.headroomAboveHips = modelBounds.max.y - hips.getWorldPosition(new THREE.Vector3()).y;
  const isPlayerActor = Boolean(opts.playerShadow) || opts.faceSeed === "slice-player";
  const sampleSoles = (isPlayerActor || opts.streetPedestrian) && Number.isFinite(modelBounds.min.y)
    ? measureSoles(group, modelBounds.min.y, source)
    : undefined;
  if (Number.isFinite(modelBounds.min.y)) model.position.y += -modelBounds.min.y + (sampleSoles ? 0 : 0.075);
  const modelBaseY = model.position.y;
  const footBones = ["LeftFoot", "RightFoot", "LeftToeBase", "RightToeBase"]
    .map((name) => mixamoBone(model, name)).filter((bone): bone is THREE.Object3D => !!bone);
  const footPosition = new THREE.Vector3();
  const invGroupMatrix = new THREE.Matrix4();
  const lowestFoot = () => {
    group.updateWorldMatrix(true, false);
    invGroupMatrix.copy(group.matrixWorld).invert();
    let minY = Infinity;
    for (let i = 0; i < footBones.length; i++) {
      footBones[i]!.getWorldPosition(footPosition).applyMatrix4(invGroupMatrix);
      if (footPosition.y < minY) minY = footPosition.y;
    }
    return minY;
  };
  // Radius in metres around each support joint. During a fall a shoe is no
  // longer necessarily the lowest point of a moving skeleton.
  const fallSupports = Object.entries({
    Spine:.14, Spine2:.15, Head:.12, LeftArm:.09, RightArm:.09,
    LeftForeArm:.065, RightForeArm:.065, LeftHand:.045, RightHand:.045,
    LeftLeg:.08, RightLeg:.08, LeftFoot:.075, RightFoot:.075, LeftToeBase:.034, RightToeBase:.034,
  }).flatMap(([name,radius])=>{
    const bone = mixamoBone(model,name);
    return bone ? [{bone,radius}] : [];
  });
  const fallPivot = new THREE.Vector3(), fallGoal = new THREE.Vector3();
  const fallDelta = new THREE.Quaternion(), fallParent = new THREE.Quaternion();
  const bindFootHeight = footBones.length ? lowestFoot() : 0;
  group.updateMatrixWorld(true);
  const _bLF = mixamoBone(model, "LeftFoot");
  const _bRF = mixamoBone(model, "RightFoot");
  const _bLT = mixamoBone(model, "LeftToeBase");
  const _bRT = mixamoBone(model, "RightToeBase");
  const _bLFPos = _bLF ? group.worldToLocal(_bLF.getWorldPosition(new THREE.Vector3())) : null;
  const _bRFPos = _bRF ? group.worldToLocal(_bRF.getWorldPosition(new THREE.Vector3())) : null;
  const _bLTPos = _bLT ? group.worldToLocal(_bLT.getWorldPosition(new THREE.Vector3())) : null;
  const _bRTPos = _bRT ? group.worldToLocal(_bRT.getWorldPosition(new THREE.Vector3())) : null;
  const bindAnkleRefY = _bLFPos && _bRFPos ? Math.min(_bLFPos.y, _bRFPos.y) : 0.095;
  const bindSoleRefY = _bLTPos && _bRTPos
    ? Math.min(_bLTPos.y, _bRTPos.y)
    : _bLFPos && _bRFPos
      ? Math.min(_bLFPos.y, _bRFPos.y)
      : 0.035;
  const bindLFootDropY = _bLFPos && _bLTPos ? _bLTPos.y - _bLFPos.y : -0.06;
  const bindRFootDropY = _bRFPos && _bRTPos ? _bRTPos.y - _bRFPos.y : -0.06;
  const shareSkin = actorSkinRegistry(Object.values(clips));
  // SkeletonUtils shares source materials and geometry across clones. Give
  // each person owned material instances so clothing can vary without
  // recolouring their neighbours or disposing a shared GLTF resource.
  const materialClones = new Map<THREE.Material, THREE.Material>();
  const textureClones: THREE.Texture[] = [];
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const meshNameLower = m.name.toLowerCase();
    const isAthleticMesh = meshNameLower.includes("athletic_man");
    const firstMatName = ((Array.isArray(m.material) ? m.material[0]?.name : m.material?.name) ?? "").toLowerCase();
    // athletic_man.glb splits a 25.7k-vertex mesh into 11 SkinnedMesh primitives
    // (282k verts total). Hide internal mouth geometry (teeth 7.1k tris, tongue,
    // mouth) invisible in third-person and skip shadow-map passes on tiny facial
    // layers (eyes, eyebrows, eyelashes, skin details) to keep walking/running
    // smooth at high FPS.
    if (isAthleticMesh && (firstMatName === "teeth" || firstMatName === "tongue" || firstMatName === "mouth")) {
      m.visible = false;
      m.castShadow = false;
      return;
    }
    // Never run a duplicate high-vertex WebGL skinned shadow pass on hero SkinnedMeshes
    // (> 6k verts per primitive or athletic_man.glb); contact shadows keep 120 FPS walking
    // silky smooth with zero skinned shadow-map stalls.
    const vertCount = (m.geometry as THREE.BufferGeometry | undefined)?.getAttribute("position")?.count ?? 0;
    m.castShadow = !opts.playerShadow && !isAthleticMesh && !(m instanceof THREE.SkinnedMesh && vertCount > 6000);
    // Keep all SkinnedMeshes exempt from static bind-pose frustum culling AND compute bone matrices
    // in mesh-local Float64 space so far-from-origin regions (e.g. Dapeng/Yangmeikeng at x=63,000m)
    // NEVER suffer GPU Float32 (+63000 - 63000) skin-vertex quantization flicker on ANY submesh!
    if (m instanceof THREE.SkinnedMesh) {
      m.frustumCulled = false;
      shareSkin(m);
      const skel = m.skeleton;
      if (skel) {
        if (!(skel as { __float64LocalPatched?: boolean }).__float64LocalPatched) {
          (skel as { __float64LocalPatched?: boolean }).__float64LocalPatched = true;
          const ownerMesh = m;
          const invMeshMat = new THREE.Matrix4();
          const localBoneMat = new THREE.Matrix4();
          const offsetMat = new THREE.Matrix4();
          const bindOrig = ownerMesh.bindMatrix.clone();
          const origUpdate = skel.update.bind(skel);
          skel.update = function patchedLocalUpdate() {
            const bones = this.bones;
            const boneInverses = this.boneInverses;
            const boneMatrices = this.boneMatrices;
            const boneTexture = this.boneTexture;
            if (!bones.length || !boneMatrices) { origUpdate(); return; }
            // A hidden first primitive can still own visible siblings' palette.
            if (!ownerMesh.visible) ownerMesh.updateWorldMatrix(false, false);
            invMeshMat.copy(ownerMesh.matrixWorld).invert();
            for (let i = 0; i < bones.length; i++) {
              const bone = bones[i];
              if (!bone) continue;
              localBoneMat.multiplyMatrices(invMeshMat, bone.matrixWorld);
              offsetMat.multiplyMatrices(localBoneMat, boneInverses[i]!);
              offsetMat.multiply(bindOrig);
              offsetMat.toArray(boneMatrices, i * 16);
            }
            if (boneTexture) boneTexture.needsUpdate = true;
          };
        }
        // Apply DetachedBindMode + identity bindMatrix to EVERY SkinnedMesh sharing this skeleton
        // (previously only the first mesh got it, leaving the skin/body submesh in AttachedBindMode!).
        m.bindMode = THREE.DetachedBindMode;
        m.bindMatrix.identity();
        m.bindMatrixInverse.identity();
      }
    }
    const recolor = (material: THREE.Material) => {
      let clone = materialClones.get(material);
      if (!clone) {
        clone = material.clone();
        materialClones.set(material, clone);
      }
      if (clone instanceof THREE.MeshStandardMaterial) {
        const meshName = m.name.toLowerCase();
        const matName = (clone.name || "").toLowerCase();
        const isAthleticMan = meshName.includes("athletic_man");
        // GTA 6 / Next-Gen Character Shading: warm epidermis fill, high-Sheen
        // environment reflection, and distinct roughness for skin vs hair vs fabric.
        const isSkin =
          matName === "skin" ||
          meshName.includes("body") ||
          meshName.includes("skin") ||
          meshName.includes("face") ||
          meshName === "ch03";
        const isHair = matName === "hair" || meshName.includes("hair");
        const isEyes = matName === "eyes";
        const isOutfit = matName === "outfit" || meshName.includes("top") || meshName.includes("shirt");
        const isShoesOrBottom = matName === "shoes" || meshName.includes("bottom") || meshName.includes("pants");
        if (isEyes) {
          clone.roughness = 0.08;
          clone.envMapIntensity = 1.45;
        } else {
          clone.emissive.set(isSkin ? 0x1c110d : 0x100c09);
          clone.emissiveIntensity = isSkin ? 0.14 : 0.10;
          clone.envMapIntensity = Math.max(clone.envMapIntensity, isHair ? 0.35 : isSkin ? 0.78 : 0.65);
          clone.roughness = isHair ? 0.78 : isSkin ? 0.54 : THREE.MathUtils.clamp(clone.roughness, 0.58, 0.88);
          if (isHair) clone.metalness = 0.0;
        }
        // Modular Base Model + Parametric Multi-Attribute Variation:
        // Works on both Ara 3D Gen (11-material Athletic_man) and Mixamo (15-material Remy)
        // via instant GPU tinting while preserving normal maps & high-res albedo details!
        if (isAthleticMan) {
          // For NPCs or custom variations (when faceSeed is not the default hero "slice-player"),
          // blend outfit, shoes, hair, and skin tone multipliers onto the 11-channel PBR textures.
          if (opts.faceSeed && opts.faceSeed !== "slice-player") {
            if (isOutfit && opts.shirt) {
              clone.color.set(opts.shirt).lerp(new THREE.Color(0xffffff), 0.25);
            } else if (isShoesOrBottom && opts.pants) {
              clone.color.set(opts.pants).lerp(new THREE.Color(0xffffff), 0.3);
            } else if (isHair && opts.hairColor) {
              clone.color.set(opts.hairColor).lerp(new THREE.Color(0xffffff), 0.2);
            } else if (isSkin && opts.skinTone) {
              clone.color.set(opts.skinTone).lerp(new THREE.Color(0xffffff), 0.45);
            }
          }
        } else {
          // For street NPCs (not the player protagonist), clear dark base albedo maps on shirt/pants
          // while preserving fabric normalMap & roughnessMap so every citizen wears genuinely distinct
          // crisp PBR clothing colors instead of dark-navy clones!
          // Never wipe baked photorealistic textures on Renderpeople / Avaturn / CC4 / MetaPerson scan characters.
          const isPhotorealScan = /avaturn_|cc_base_|avatarhead|avatarbody|outfit_top|outfit_bottom|outfit_shoes|long_slim_coat|rocker_jeans|topcloth_|pantsgeo_|rolled_sleeves|high_heels|^rp_|_800_/i.test(
            `${meshName} ${matName}`,
          );
          const isStreetNpc = !isPhotorealScan && Boolean(opts.faceSeed && opts.faceSeed !== "slice-player");
          const npcSeed = isStreetNpc ? hashString(opts.faceSeed ?? "gba-npc") : 0;
          const effHair = opts.hairColor ?? (isStreetNpc
            ? ([0x121318, 0x1b1715, 0x241c18, 0x2c211b, 0x17191f] as const)[npcSeed % 5]
            : undefined);
          const effPants = opts.pants ?? (isStreetNpc
            ? ([0x1e293b, 0x1f242d, 0x27272a, 0x2d3640, 0x172554, 0x334155] as const)[(npcSeed >>> 3) % 6]
            : undefined);
          const effSkin = opts.skinTone ?? (isStreetNpc
            ? ([0xeac096, 0xe2b388, 0xd9a477, 0xf0caa3, 0xd19a6d] as const)[(npcSeed >>> 6) % 5]
            : undefined);
          if (isPhotorealScan) {
            // Preserve authentic photorealistic PBR albedo/normal/roughness untouched
          } else if (isOutfit && opts.shirt) {
            if (isStreetNpc) clone.map = null;
            clone.color.set(opts.shirt);
            clone.needsUpdate = true;
          } else if (isShoesOrBottom && effPants) {
            if (isStreetNpc) clone.map = null;
            clone.color.set(effPants);
            clone.needsUpdate = true;
          } else if (isSkin && effSkin && meshName !== "ch03") clone.color.set(effSkin);
          else if (isHair && effHair) {
            if (isStreetNpc) clone.map = null;
            clone.color.set(effHair);
            clone.needsUpdate = true;
          }
        }
      }
      return clone;
    };
    m.material = Array.isArray(m.material) ? m.material.map(recolor) : recolor(m.material);
  });
  // The source Mixamo models have no facial morphs. Stable head-bone
  // proportions plus individually tinted skin/hair create visible differences
  // without gluing primitive Torus/Sphere prosthetics (which clip cheeks/hair).
  const head = mixamoBone(group, "Head") ?? group.getObjectByName("Head");
  const isAthleticHero = Boolean(group.getObjectByName("Athletic_man"));
  if (head && !isAthleticHero) {
    const h = hashString(opts.faceSeed ?? "person");
    const width = 0.94 + (h % 9) * 0.015;
    head.scale.set(width, 0.96 + ((h >>> 4) % 6) * 0.015, 0.94 + ((h >>> 8) % 8) * 0.015);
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
  const walkCadenceSeed = Math.abs((opts.seed ?? "npc").split("").reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
  const walkCadenceScale = 0.94 + (walkCadenceSeed % 13) * 0.01; // 0.94..1.06 subtle per-NPC cadence
  const walkPhaseOffset = isPlayerActor ? 0 : (walkCadenceSeed % 97) / 97;
  for (const s of ["idle", "walk", "run", "jump", "sit"] as const) {
    const clip = byState[s];
    if (clip) {
      const act = mixer.clipAction(clip, group);
      if (s === "walk") {
        act.time = walkPhaseOffset * (clip.duration || 1);
      }
      actions.set(s, act);
    }
  }
  let current: AnimState = "idle";
  let jumpTimer = 0;
  let lastLocomotion: AnimState = "idle";
  let landSquashTimer = 0;
  let landSquashStrength = 0;
  let dodgeRollTimer = 0;
  let activeMocapAction: THREE.AnimationAction | null = null;
  let gestureTimer = 0;
  let gestureSerial = 0;
  let lyingDown = false;
  let lyingInBed = false;
  let lieBlend = 0;
  let hitFlinchTimer = 0;
  let hitFlinchZone: HitReactionZone = "torso";
  let hitFlinchSide = 1;
  const woundDecals: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>[] = [];
  let collapsedActive = false;
  let collapseProgress = 0;
  let collapseSide = 1;
  let cqcGrappleRole: CqcGrappleRole = "none";
  let cqcGrappleStruggle = 0;
  let cqcGrappleBlend = 0;
  const bedRemovedGear = new Map<{ visible: boolean }, boolean>();
  let parkedBedShoes: THREE.Group | null = null;
  const syncBedGear = (remove: boolean, shoeSpot?: { x: number; y: number; z: number; yaw?: number }) => {
    if (remove) {
      if (bedRemovedGear.size === 0) {
        const bedGearRe = /(?:footwear|sneaker|shoes?|boots?|glasses|sunglass|headphone|eyewear)/i;
        const shoeOnlyRe = /(?:footwear|sneaker|shoes?|boots?)/i;
        const shoeMeshes: THREE.Mesh[] = [];
        group.traverse((node) => {
          if (
            node.name === "hero-identity-props" ||
            node.name === "hero-identity-gear" ||
            node.name === "npc-identity-accessories"
          ) {
            if (!bedRemovedGear.has(node)) {
              bedRemovedGear.set(node, node.visible);
              node.visible = false;
            }
            return;
          }
          if (!(node instanceof THREE.Mesh)) return;
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          const isShoe = shoeOnlyRe.test(node.name) || mats.some((m) => shoeOnlyRe.test(m.name));
          const match = isShoe || bedGearRe.test(node.name) || mats.some((m) => bedGearRe.test(m.name));
          if (match && !bedRemovedGear.has(node)) {
            if (isShoe && node.visible) shoeMeshes.push(node);
            bedRemovedGear.set(node, node.visible);
            node.visible = false;
          }
        });
        // Clone the player's OWN exact PBR sneaker mesh(es) in bind pose and park them flat on the rug beside the bed!
        if (shoeSpot && shoeMeshes.length > 0 && group.parent) {
          if (parkedBedShoes) { parkedBedShoes.removeFromParent(); parkedBedShoes = null; }
          const wrapper = new THREE.Group();
          wrapper.name = "actor-bedside-shoes";
          const inner = new THREE.Group();
          const ws = new THREE.Vector3();
          for (const sm of shoeMeshes) {
            // Static Mesh (not SkinnedMesh) renders the exact bind-pose sneakers with identical PBR textures & laces!
            const copy = new THREE.Mesh(sm.geometry, sm.material);
            sm.getWorldScale(ws);
            copy.scale.copy(ws);
            copy.castShadow = false;
            copy.receiveShadow = true;
            inner.add(copy);
          }
          inner.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(inner);
          if (!box.isEmpty()) {
            const cx = (box.min.x + box.max.x) * 0.5;
            const cz = (box.min.z + box.max.z) * 0.5;
            inner.position.set(-cx, -box.min.y, -cz);
          }
          wrapper.add(inner);
          wrapper.position.set(shoeSpot.x, shoeSpot.y, shoeSpot.z);
          wrapper.rotation.y = shoeSpot.yaw ?? 0;
          group.parent.add(wrapper);
          parkedBedShoes = wrapper;
        }
      }
    } else {
      if (bedRemovedGear.size > 0) {
        for (const [obj, vis] of bedRemovedGear) obj.visible = vis;
        bedRemovedGear.clear();
      }
      if (parkedBedShoes) {
        parkedBedShoes.removeFromParent();
        parkedBedShoes = null;
      }
    }
  };
  let groundSitBlend = 0;
  let phoneProp: THREE.Object3D | null = null;
  let readingPhone: THREE.Group | null = null;
  let selfieHold: ReturnType<typeof createSelfieHold> | null = null;
  let weaponPosture: WeaponPosture = "none";
  let weaponSprintBlend = 0;
  let targetDuckAmount = 0;
  let targetProne = false;
  let swimwearActive = false;
  let scubaSuit = false;
  let scubaGearActive = false;
  const scubaStreetwear = new Map<{ visible: boolean }, boolean>();
  let scubaEffort = 0;
  let scubaStrafe = 0;
  let scubaBoosting = false;
  let scubaGrounded = false;
  let scubaFloorCorrection = 0;
  let scubaNeoprene: THREE.MeshStandardMaterial | undefined;
  const scubaLinings: { mesh: THREE.SkinnedMesh; street: THREE.BufferGeometry; suit: THREE.BufferGeometry; skin: THREE.Material }[] = [];
  const scubaSuitPanels: { start: THREE.Object3D; end: THREE.Object3D; mesh: THREE.Mesh }[] = [];
  const sleeveStart = new THREE.Vector3();
  const sleeveEnd = new THREE.Vector3();
  const sleeveAxis = new THREE.Vector3(0, 1, 0);
  const scubaParts: THREE.Group[] = [];
  const scubaFins: THREE.Group[] = [];
  const scubaFinBounds = new THREE.Box3();
  const scubaHip = new THREE.Vector3();
  const scubaKnee = new THREE.Vector3();
  const scubaAnkle = new THREE.Vector3();
  const scubaToe = new THREE.Vector3();
  const propForward = new THREE.Vector3();
  const propDirection = new THREE.Vector3();
  const arrowAxis = new THREE.Vector3(0, 1, 0);
  const propWorldQ = new THREE.Quaternion();
  const propParentQ = new THREE.Quaternion();
  let swimPoseMode: "none" | "tread" | "freestyle" | "breaststroke" | "backstroke" = "none";
  let sportsPoseMode: "none" | "bball_dribble" | "bball_shoot" | "bball_dunk" | "football_kick" | "football_bicycle" | "pp_ready" | "pp_swing" | "badm_ready" | "badm_smash" | "fishing_hold" | "fishing_cast" | "fishing_bait" | "fishing_fight" | "fishing_net" | "fishing_keepnet" | "archery_draw" | "guitar_play" | "bass_play" | "keys_play" | "drums_play" | "spearfishing" | "hiking_pole" | "camp_roast" | "camp_eat" | "camp_eat_steak" | "camp_eat_oyster" | "camp_eat_wing" | "camp_eat_corn" | "camp_drink_beer" | "park_bars" | "park_swing" | "park_walker" = "none";
  let facialExpression: FacialExpression = "neutral";
  let expressionClock = 0;
  let cachedFaceMorphMeshes: THREE.Mesh[] | null = null;
  let umbrellaActive = false;
  let umbrellaOpenProgress = 0;
  let umbrellaStyleIdx = 0;
  let umbrellaMesh: THREE.Group | null = null;
  let raincoatActive = false;
  let raincoatStyleIdx = 0;
  let raincoatMesh: THREE.Group | null = null;
  let fitRaincoat: ((seated: boolean, elapsed: number) => void) | undefined;
  let actorDisposed = false;
  const raincoatFitter = (visual: THREE.Group) => {
    if (actorDisposed || !raincoatMesh || visual.parent !== raincoatMesh) return;
    fitRaincoat = createRaincoatFit(visual, (name) => mixamoBone(group, name));
  };
  let manualRainGearOverride = false;
  const actorSeed = (() => {
    const s = opts.faceSeed ?? `${opts.shirt ?? 0}-${opts.pants ?? 0}`;
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return Math.abs(h);
  })();
  let sportsActionT = 0;
  const _spTarget = new THREE.Vector3();
  const _spPole = new THREE.Vector3();
  const _umbrellaPole = new THREE.Vector3(-0.38, 1.12, 0.04);
  const _umbrellaWristWorld = new THREE.Vector3();
  const _umbrellaKnuckleWorld = new THREE.Vector3();
  const _umbrellaVerticalTarget = new THREE.Vector3();
  const _umbrellaPalmWorld = new THREE.Vector3();
  const _umbrellaChestWorld = new THREE.Vector3();
  const _umbrellaFingerDirection = new THREE.Vector3();
  /** Character-local fist direction (knuckles forward, slightly toward the midline). */
  const _umbrellaFistForwardLocal = new THREE.Vector3(0.42, 0, 1).normalize();
  /** Character-local palm normal for the right hand: faces the body midline (thumb up). */
  const _umbrellaPalmLocal = new THREE.Vector3(0, 1, 0).cross(_umbrellaFistForwardLocal).normalize();
  const _umbrellaFistAxis = new THREE.Vector3();
  const _umbrellaDesiredPalm = new THREE.Vector3();
  const _umbrellaCurrentPalm = new THREE.Vector3();
  const _umbrellaRollCross = new THREE.Vector3();
  const _umbrellaRollQuaternion = new THREE.Quaternion();
  const _umbrellaParentWorldQuaternion = new THREE.Quaternion();
  const _umbrellaGroupWorldQuaternion = new THREE.Quaternion();
  // Tight power-grip curl (radians, applied ON TOP of each bone's bind rotation)
  // so the four fingers close fully around a ~3 cm umbrella handle.
  const _umbrellaFingerCurl = new Map<string, [number, number, number]>([
    ["Thumb", [0.34, 0.48, 0.26]],
    ["Index", [1.10, 1.30, 0.90]],
    ["Middle", [1.15, 1.35, 0.95]],
    ["Ring", [1.20, 1.40, 0.98]],
    ["Pinky", [1.25, 1.45, 1.00]],
  ]);
  const _umbrellaCurlQuaternion = new THREE.Quaternion();
  const _umbrellaCurlEuler = new THREE.Euler();
  const _umbrellaRingPoint = new THREE.Vector3();
  const _umbrellaWorldQuaternion = new THREE.Quaternion();
  const _umbrellaHandWorldQuaternion = new THREE.Quaternion();
  const _umbrellaEuler = new THREE.Euler();
  let sportsPhase = 0;
  const trekkingGrip = new THREE.Vector3();
  const trekkingTip = new THREE.Vector3();
  const trekkingDown = new THREE.Vector3(0, -1, 0);
  let sportsHandProp: THREE.Object3D | null = null;
  let sportsBackQuiver: THREE.Object3D | null = null;
  const fishingUp = new THREE.Vector3(0, 1, 0);
  const fishingDirection = new THREE.Vector3();
  const fishingRotation = new THREE.Quaternion();
  const fishingHandRotation = new THREE.Quaternion();
  let fishingExtension = 0.12;
  let fishingCrankAngle = 0;
  let fishingCrankSpeed = 0;
  let sportsHandPropKind: "none" | "paddle" | "racket" | "rod" | "bow" | "guitar" | "bass" | "drumsticks" | "speargun" | "trek_pole" | "skewer" | "food_steak" | "food_oyster" | "food_wing" | "food_corn" | "food_beer" = "none";
  let swimPhase = 0;
  let swimGogglesGroup: THREE.Group | null = null;
  const savedSwimColors = new Map<THREE.MeshStandardMaterial, THREE.Color>();
  const savedSwimMaps = new Map<THREE.MeshStandardMaterial, THREE.Texture | null>();
  const savedHiddenAccessories = new Map<THREE.Object3D, boolean>();
  let currentProneBlend = 0;
  let proneCrawlPhase = 0;
  let crouchWalkBlend = 0;
  let targetSlopeDeg = 0;
  let currentSlopeDeg = 0;
  let climbCyclePhase = 0;
  let currentDuckAmount = 0;
  let weaponAiming = false;
  let weaponReloading = false;
  let weaponReloadPhase = 0;
  let weaponActionTimer = 0;
  let weaponActionKind: "fire" | "melee" = "fire";
  let meleeComboParity = 0;
  let weaponAimHoldTimer = 0;
  let weaponAimBlend = 0;
  let prevFacingRad = 0;
  let smoothTurnBank = 0;
  let breathClock = Math.random() * Math.PI * 2;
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
  const guitarPalm = new THREE.Vector3();
  const guitarWrist = new THREE.Vector3();
  const guitarFingerTarget = new THREE.Vector3();
  const guitarAcross = new THREE.Vector3();
  const guitarUp = new THREE.Vector3();
  const guitarNormal = new THREE.Vector3();
  const guitarBasis = new THREE.Matrix4();
  const guitarFrom = new THREE.Quaternion();
  const guitarTo = new THREE.Quaternion();
  const guitarBasisRotation = (across: THREE.Vector3, along: THREE.Vector3, result: THREE.Quaternion) => {
    along.normalize();
    across.addScaledVector(along, -across.dot(along)).normalize();
    guitarNormal.crossVectors(across, along).normalize();
    return result.setFromRotationMatrix(guitarBasis.makeBasis(across, along, guitarNormal));
  };
  const guitarDigits = (["Left", "Right"] as const).flatMap((side) =>
    (["Thumb", "Index", "Middle", "Ring", "Pinky"] as const).flatMap((digit) =>
      [1, 2, 3].flatMap((joint) => {
        const bone = mixamoBone(group, `${side}Hand${digit}${joint}`);
        return bone ? [{ bone, side, digit, joint, restX: bone.rotation.x }] : [];
      })));
  const bikeFingerBones: Array<{ bone: THREE.Object3D; angle: number }> = [];
  const gripFingerBones: Array<{ bone: THREE.Object3D; side: "Left" | "Right"; digit: "Thumb" | "Index" | "Middle" | "Ring" | "Pinky"; joint: number }> = [];
  const umbrellaGripFingerBones: Array<{ bone: THREE.Object3D; digit: string; joint: number; rest: THREE.Quaternion }> = [];
  for (const side of ["Left", "Right"] as const) {
    for (const finger of ["Thumb", "Index", "Middle", "Ring", "Pinky"] as const) {
      for (const joint of [1, 2, 3]) {
        const bone = mixamoBone(group, `${side}Hand${finger}${joint}`);
        if (!bone) continue;
        gripFingerBones.push({ bone, side, digit: finger, joint });
        if (finger !== "Thumb") bikeFingerBones.push({ bone, angle: THREE.MathUtils.degToRad(joint === 1 ? 35 : 48) });
      }
    }
  }
  // Capture each foot & toe bone's rest-pose sole-up vector (in pure flat-floor T-pose)
  // so Standing_Idle plants BOTH heels & toes 100% flat on the ground (zero tiptoe/heel-lift!).
  group.updateMatrixWorld(true);
  // Calibrate true anatomical bind-pose hand & finger axes once before any animation plays!
  calibrateHandRig(group);
  const upperMixer = new THREE.AnimationMixer(group);
  let activeUpperAction: THREE.AnimationAction | null = null;
  let activeGestureKind: UpperGestureId | null = null;
  let upperGestureElapsed = 0;
  let upperGestureDuration = 0;
  let upperGestureLoop = false;
  const upperMaskBoneNames = [
    "Spine", "Spine1", "Spine2", "Neck", "Head",
    "LeftShoulder", "LeftArm", "LeftForeArm", "LeftHand",
    "RightShoulder", "RightArm", "RightForeArm", "RightHand",
  ] as const;
  const upperMaskBones = upperMaskBoneNames
    .map((n) => mixamoBone(group, n))
    .filter((b): b is THREE.Object3D => Boolean(b));
  const savedLocoQuats = upperMaskBones.map(() => new THREE.Quaternion());
  const _handAlongW = new THREE.Vector3();
  const _handPalmW = new THREE.Vector3();
  const orientActorHand = (
    side: "Left" | "Right",
    ax: number, ay: number, az: number,
    px: number, py: number, pz: number,
  ) => {
    _handAlongW.set(ax, ay, az).transformDirection(group.matrixWorld);
    _handPalmW.set(px, py, pz).transformDirection(group.matrixWorld);
    orientHandWorld(group, side, _handAlongW, _handPalmW);
  };
  const _footUpWorld = new THREE.Vector3(0, 1, 0);
  const _footCurUp = new THREE.Vector3();
  const _footWorldQ = new THREE.Quaternion();
  const _footParentQ = new THREE.Quaternion();
  const _footLevelQ = new THREE.Quaternion();
  const _legDeltaQ = new THREE.Quaternion();
  const _legEuler = new THREE.Euler(0, 0, 0, "XYZ");
  const locoLegStabilizers = (["Left", "Right"] as const).flatMap((side) => {
    const upLeg = mixamoBone(group, `${side}UpLeg`);
    const leg = mixamoBone(group, `${side}Leg`);
    const foot = mixamoBone(group, `${side}Foot`);
    if (!upLeg || !leg || Math.abs(upLeg.quaternion.z) < 0.85 || leg.position.y < 0.05) return [];
    const upRestQ = upLeg.quaternion.clone();
    const upRestInvQ = upRestQ.clone().invert();
    const upSlant = Math.atan2(leg.position.x, leg.position.y);
    const lgSlant = foot && foot.position.y > 0.05 ? Math.atan2(foot.position.x, foot.position.y) : 0;
    return [{ upLeg, leg, upRestQ, upRestInvQ, upSlant, lgSlant }];
  });
  const idleFootLevelers = (["Left", "Right"] as const).flatMap((side) => {
    const foot = mixamoBone(group, `${side}Foot`);
    if (!foot) return [];
    const toe = mixamoBone(group, `${side}ToeBase`);
    const invQ = new THREE.Quaternion();
    foot.getWorldQuaternion(invQ).invert();
    const soleUpLocal = new THREE.Vector3(0, 1, 0).applyQuaternion(invQ).normalize();
    const toeRestQ = toe ? toe.quaternion.clone() : null;
    return [{ foot, toe, soleUpLocal, toeRestQ }];
  });
  const stanceLegs = (isPlayerActor || opts.streetPedestrian)
    ? (["Left", "Right"] as const).flatMap((side) => {
      const hip = mixamoBone(group, `${side}UpLeg`);
      const foot = mixamoBone(group, `${side}Foot`);
      return hip?.parent && foot?.parent ? [{ hip, foot, hipParent: hip.parent, footParent: foot.parent }] : [];
    }) : [];
  const stanceArms = (isPlayerActor || opts.streetPedestrian)
    ? (["Left", "Right"] as const).flatMap((side) => {
      const arm = mixamoBone(group, `${side}Arm`);
      const hand = mixamoBone(group, `${side}Hand`);
      const sideSign: 1 | -1 = side === "Left" ? 1 : -1;
      return arm?.parent && hand ? [{ arm, hand, armParent: arm.parent, sideSign }] : [];
    }) : [];
  const stanceHip = new THREE.Vector3(), stanceFoot = new THREE.Vector3(), stanceAxis = new THREE.Vector3();
  const stanceShoulder = new THREE.Vector3(), stanceWrist = new THREE.Vector3();
  const stanceRotation = new THREE.Quaternion(), stanceFootRotation = new THREE.Quaternion();
  // Set an actual opposing thumb plus curled fingers after limb IK using our
  // rig-agnostic bind-pose anatomical calibration (works across Mixamo, Remy & Ara 3D).
  let smoothLocoFingerCurl = 1.0;
  let smoothDriverSteer = 0;
  const poseGrip = (side: "Left" | "Right", style: GripStyle = "wrap", curlScale = 1) => {
    applyHandGrip(group, side, style, curlScale);
  };
  for (const digit of ["Thumb", "Index", "Middle", "Ring", "Pinky"]) {
    for (const joint of [1, 2, 3]) {
      const bone = mixamoBone(group, `RightHand${digit}${joint}`);
      if (bone) umbrellaGripFingerBones.push({ bone, digit, joint, rest: bone.quaternion.clone() });
    }
  }
  const bikePoseEulers: THREE.Euler[] = [];
  const bikeAngles = new Map<string, number>();
  let smoothedFootLift = 0;
  let idleMixerAccum = 0;
  let footGroundAccum = 0;
  let cachedFootLiftTarget: number | null = null;
  // Pre-cached sit IK bone references & scratch vectors (zero per-frame tree traversal or GC churn)
  const playerShadow = opts.playerShadow ? createPlayerShadow(group, (name) => mixamoBone(model, name)) : null;
  const sitLFoot = mixamoBone(model, "LeftFoot");
  const sitRFoot = mixamoBone(model, "RightFoot");
  const sitLToe = mixamoBone(model, "LeftToeBase");
  const sitRToe = mixamoBone(model, "RightToeBase");
  const sitLHip = mixamoBone(model, "LeftUpLeg");
  const sitLKnee = mixamoBone(model, "LeftLeg");
  const sitRHip = mixamoBone(model, "RightUpLeg");
  const sitRKnee = mixamoBone(model, "RightLeg");
  const sitTmpA = new THREE.Vector3();
  const sitTmpB = new THREE.Vector3();
  const sitTmpC = new THREE.Vector3();
  const sitTmpD = new THREE.Vector3();
  const sitPoleLLeg = new THREE.Vector3(0.18, 0.56, 0.72);
  const sitPoleRLeg = new THREE.Vector3(-0.18, 0.56, 0.72);
  const sitPoleLArm = new THREE.Vector3(0.56, 0.54, -0.18);
  const sitPoleRArm = new THREE.Vector3(-0.56, 0.54, -0.18);
  if (isPlayerActor) prepareToteGrip(group);
  let locomotionSpeed: number | undefined;
  let hasFloorContact = false;
  let floorAdjustment = 0;
  let standingAdjustment = 0;
  let flatFootBlend = 0;
  const first = actions.get("idle") ?? actions.values().next().value;
  if (first) first.play();

  const crossfadeTo = (next: AnimState) => {
    const action = actions.get(next);
    if (!action) return;
    const prev = actions.get(current);
    if (prev && prev !== action) {
      const syncingLocomotion = (current === "walk" && next === "run") || (current === "run" && next === "walk");
      if (syncingLocomotion) {
        const prevDur = prev.getClip().duration || 1;
        const nextDur = action.getClip().duration || 1;
        action.enabled = true;
        action.time = ((prev.time % prevDur) / prevDur) * nextDur;
        action.setEffectiveTimeScale(next === "walk" ? walkCadenceScale : 1).setEffectiveWeight(1);
      } else {
        const speed = locomotionSpeed === undefined || (next !== "walk" && next !== "run")
          ? (next === "walk" ? walkCadenceScale : 1)
          : THREE.MathUtils.clamp(locomotionSpeed / ((next === "walk" ? 2.8 : 8.6) * identityScale), 0.92, next === "walk" ? 1.22 : 1.36);
        action.reset().setEffectiveTimeScale(speed).setEffectiveWeight(1);
        if (next === "walk") {
          action.time = walkPhaseOffset * (action.getClip().duration || 1);
        }
      }
      const gaitTransition = [current, next].every((state) => state === "idle" || state === "walk" || state === "run");
      prev.crossFadeTo(action, gaitTransition ? 0.25 : 0.2, false);
    }
    action.play();
    current = next;
  };

  return {
    gripHand: poseGrip,
    group,
    isGlb: true,
    setLocomotionSpeed(speed, grounded) {
      locomotionSpeed = speed;
      hasFloorContact = grounded;
    },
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
      setActorHeading(group, angleRad);
    },
    setDuckAmount(amount: number) {
      targetDuckAmount = THREE.MathUtils.clamp(amount, 0, 1);
    },
    setProne(active: boolean) {
      targetProne = active;
    },
    setSwimPose(pose: "none" | "tread" | "freestyle" | "breaststroke" | "backstroke") {
      swimPoseMode = pose;
    },
    updateTrekkingPole(groundHeightAt, moving) {
      const pole = sportsHandProp;
      if (sportsHandPropKind !== "trek_pole" || !pole?.parent) return;
      pole.getWorldPosition(trekkingGrip);
      const phase = moving ? sportsPhase : 0;
      const lift = Math.max(0, -Math.sin(phase)) * 0.18;
      const stride = moving ? Math.cos(phase) * 0.20 : 0;
      const yaw = group.rotation.y;
      trekkingTip.set(
        trekkingGrip.x + Math.sin(yaw) * stride - Math.cos(yaw) * 0.12,
        0,
        trekkingGrip.z + Math.cos(yaw) * stride + Math.sin(yaw) * 0.12,
      );
      trekkingTip.y = groundHeightAt(trekkingTip.x, trekkingTip.z) + lift;
      if (!Number.isFinite(trekkingTip.y)) trekkingTip.y = group.position.y + lift;
      pole.parent.worldToLocal(trekkingTip).sub(pole.position);
      const length = trekkingTip.length();
      if (length < 1e-5) return;
      pole.quaternion.setFromUnitVectors(trekkingDown, trekkingTip.divideScalar(length));
      pole.scale.y = length / 1.14;
    },
    setFacialExpression(mood: FacialExpression) {
      facialExpression = mood;
    },
    setUmbrella(active: boolean, styleIndex?: number) {
      manualRainGearOverride = true;
      const nextIdx = styleIndex !== undefined
        ? ((styleIndex % UMBRELLA_CATALOG.length) + UMBRELLA_CATALOG.length) % UMBRELLA_CATALOG.length
        : umbrellaStyleIdx;
      const spec = UMBRELLA_CATALOG[nextIdx]!;
      if (!active) {
        umbrellaActive = false;
        return null;
      }
      if (raincoatMesh) raincoatMesh.visible = false;
      raincoatActive = false;
      if (!umbrellaMesh || nextIdx !== umbrellaStyleIdx) {
        if (umbrellaMesh) umbrellaMesh.removeFromParent();
        umbrellaStyleIdx = nextIdx;
        umbrellaMesh = buildUmbrellaMesh(spec);
        umbrellaMesh.position.set(-0.20, 1.38, 0.22);
        umbrellaMesh.rotation.set(-0.08, 0, -0.06);
        group.add(umbrellaMesh);
      }
      umbrellaActive = true;
      umbrellaMesh.visible = true;
      return spec.label;
    },
    setFishingReelSpeed(radiansPerSecond) {
      fishingCrankSpeed = radiansPerSecond;
    },
    setRaincoat(active: boolean, styleIndex?: number) {
      manualRainGearOverride = true;
      const nextIdx = styleIndex !== undefined
        ? ((styleIndex % RAINCOAT_CATALOG.length) + RAINCOAT_CATALOG.length) % RAINCOAT_CATALOG.length
        : raincoatStyleIdx;
      const spec = RAINCOAT_CATALOG[nextIdx]!;
      if (!active) {
        raincoatActive = false;
        if (raincoatMesh) raincoatMesh.visible = false;
        return null;
      }
      if (umbrellaMesh) umbrellaMesh.visible = false;
      umbrellaActive = false;
      if (!raincoatMesh || nextIdx !== raincoatStyleIdx) {
        if (raincoatMesh) raincoatMesh.removeFromParent();
        raincoatStyleIdx = nextIdx;
        fitRaincoat = undefined;
        raincoatMesh = buildRaincoatMesh(spec, raincoatFitter);
        group.add(raincoatMesh);
      }
      raincoatActive = true;
      raincoatMesh.visible = true;
      return spec.label;
    },
    setSportsPose(pose: "none" | "bball_dribble" | "bball_shoot" | "bball_dunk" | "football_kick" | "football_bicycle" | "pp_ready" | "pp_swing" | "badm_ready" | "badm_smash" | "fishing_hold" | "fishing_cast" | "fishing_bait" | "fishing_fight" | "fishing_net" | "fishing_keepnet" | "archery_draw" | "guitar_play" | "bass_play" | "keys_play" | "drums_play" | "spearfishing" | "hiking_pole" | "camp_roast" | "camp_eat" | "camp_eat_steak" | "camp_eat_oyster" | "camp_eat_wing" | "camp_eat_corn" | "camp_drink_beer" | "park_bars" | "park_swing" | "park_walker", actionT = 0) {
      if ((sportsPoseMode === "guitar_play" || sportsPoseMode === "bass_play") && pose !== "guitar_play" && pose !== "bass_play") {
        for (const { bone, restX } of guitarDigits) bone.rotation.x = restX;
      }
      sportsPoseMode = pose;
      sportsActionT = actionT;
      const wantProp: "none" | "paddle" | "racket" | "rod" | "bow" | "guitar" | "bass" | "drumsticks" | "speargun" | "trek_pole" | "skewer" | "food_steak" | "food_oyster" | "food_wing" | "food_corn" | "food_beer" =
        pose === "pp_ready" || pose === "pp_swing"
          ? "paddle"
          : pose === "badm_ready" || pose === "badm_smash"
            ? "racket"
            : pose === "fishing_hold" || pose === "fishing_cast" || pose === "fishing_bait" || pose === "fishing_fight" || pose === "fishing_net" || pose === "fishing_keepnet"
              ? "rod"
              : pose === "archery_draw"
                ? "bow"
                : pose === "guitar_play"
                  ? "guitar"
                  : pose === "bass_play"
                    ? "bass"
                    : pose === "drums_play"
                      ? "drumsticks"
                      : pose === "spearfishing"
                        ? "speargun"
                    : pose === "hiking_pole"
                      ? "trek_pole"
                      : pose === "camp_roast" || pose === "camp_eat"
                        ? "skewer"
                        : pose === "camp_eat_steak"
                          ? "food_steak"
                          : pose === "camp_eat_oyster"
                            ? "food_oyster"
                            : pose === "camp_eat_wing"
                              ? "food_wing"
                              : pose === "camp_eat_corn"
                                ? "food_corn"
                                : pose === "camp_drink_beer"
                                  ? "food_beer"
                                  : "none";
      if (wantProp !== sportsHandPropKind) {
        if (sportsHandProp) {
          if (sportsHandPropKind === "rod") disposeFishingRod(sportsHandProp);
          sportsHandProp.removeFromParent();
          sportsHandProp = null;
          fishingCrankSpeed = 0;
        }
        if (sportsBackQuiver) {
          sportsBackQuiver.removeFromParent();
          sportsBackQuiver = null;
        }
        sportsHandPropKind = wantProp;
        if (wantProp !== "none") {
          const handBone = wantProp === "guitar" || wantProp === "bass" ? group : mixamoBone(group, wantProp === "bow" ? "LeftHand" : "RightHand");
          if (handBone) {
            handBone.updateWorldMatrix(true, false);
            const ws = new THREE.Vector3();
            handBone.getWorldScale(ws);
            const inv = 1 / Math.max(0.01, (ws.x + ws.y + ws.z) / 3);
            const prop = new THREE.Group();
            if (wantProp === "paddle") {
              // Authentic red-rubber wooden-handle ping-pong paddle
              const handle = new THREE.Mesh(
                new THREE.CylinderGeometry(0.014, 0.016, 0.11, 10),
                new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.6 }),
              );
              handle.position.y = 0.05;
              const blade = new THREE.Mesh(
                new THREE.CylinderGeometry(0.085, 0.085, 0.014, 18),
                new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 }),
              );
              blade.rotation.x = Math.PI / 2;
              blade.position.y = 0.17;
              prop.add(handle, blade);
            } else if (wantProp === "racket") {
              // Authentic badminton racket (grip + slim shaft + oval frame + strings)
              const grip = new THREE.Mesh(
                new THREE.CylinderGeometry(0.014, 0.015, 0.16, 10),
                new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 }),
              );
              grip.position.y = 0.07;
              const shaft = new THREE.Mesh(
                new THREE.CylinderGeometry(0.005, 0.005, 0.28, 8),
                new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.6, roughness: 0.25 }),
              );
              shaft.position.y = 0.28;
              const rim = new THREE.Mesh(
                new THREE.TorusGeometry(0.11, 0.008, 8, 20),
                new THREE.MeshStandardMaterial({ color: 0x10b981, metalness: 0.5, roughness: 0.25 }),
              );
              rim.scale.set(0.84, 1.15, 1);
              rim.position.y = 0.53;
              const strings = new THREE.Mesh(
                new THREE.CircleGeometry(0.105, 16),
                new THREE.MeshBasicMaterial({ color: 0xf8fafc, wireframe: true, transparent: true, opacity: 0.65, side: THREE.DoubleSide }),
              );
              strings.scale.set(0.84, 1.15, 1);
              strings.position.y = 0.53;
              prop.add(grip, shaft, rim, strings);
            } else if (wantProp === "rod") {
              // Carbon spinning fishing rod + metallic spinning reel + articulated crank handle
              const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.016, 0.26, 10), new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.75 }));
              const blank = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.012, 1.65, 8), new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.4, roughness: 0.3 }));
              blank.position.y = 0.88;
              const reelMetal = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.78, roughness: 0.22 });
              const reelBody = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.046, 14), reelMetal);
              reelBody.rotation.z = Math.PI / 2;
              reelBody.position.set(0, 0.16, 0.052);
              const reelStem = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.024, 0.052), reelMetal);
              reelStem.position.set(0, 0.16, 0.024);
              // Rotating crank arm + rubber handle knob on the left side (+X) for LeftHand IK lock!
              const reelCrank = new THREE.Group();
              reelCrank.name = "sports-fishing-reel-crank";
              reelCrank.position.set(0.034, 0.16, 0.052);
              const crankArm = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.068, 0.010), reelMetal);
              crankArm.position.set(0.008, 0.032, 0);
              const crankKnob = new THREE.Mesh(
                new THREE.CylinderGeometry(0.013, 0.013, 0.036, 10),
                new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.72 }),
              );
              crankKnob.name = "sports-fishing-reel-knob";
              crankKnob.rotation.z = Math.PI / 2;
              crankKnob.position.set(0.028, 0.064, 0);
              reelCrank.add(crankArm, crankKnob);
              prop.userData.fishingRod = { crank: reelCrank, knob: crankKnob };
              attachFishingRod(prop);
              const tip = new THREE.Object3D();
              tip.name = "sports-fishing-rod-tip";
              tip.position.y = blank.position.y + 1.65 / 2;
              prop.add(cork, blank, reelStem, reelBody, reelCrank, tip);
            } else if (wantProp === "bow") {
              // Recurve bow with ergonomic leather grip + dynamic bowstring + full 3D arrow (steel arrowhead + fletching!)
              const curve = new THREE.CatmullRomCurve3([
                new THREE.Vector3(0, -0.58, -0.15), new THREE.Vector3(0, -0.28, -0.01),
                new THREE.Vector3(0, 0, 0.02), new THREE.Vector3(0, 0.28, -0.01), new THREE.Vector3(0, 0.58, -0.15),
              ]);
              const limbs = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.015, 10),
                new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.42 }));
              const bowGrip = new THREE.Mesh(
                new THREE.CylinderGeometry(0.019, 0.019, 0.14, 12),
                new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.85 }),
              );
              bowGrip.position.set(0, 0, 0.018);
              const stringGeometry = new THREE.BufferGeometry();
              stringGeometry.setAttribute("position", new THREE.Float32BufferAttribute([0, -0.58, -0.15, 0, 0, -0.15, 0, 0.58, -0.15], 3));
              const bowString = new THREE.Line(stringGeometry, new THREE.LineBasicMaterial({ color: 0xf8fafc }));
              bowString.name = "sports-bow-string";
              bowString.frustumCulled = false;

              // Full 3D arrow (length 0.86m along +Y from tail nock y=0 to steel tip y=0.86)
              const arrow = new THREE.Group();
              arrow.name = "sports-bow-arrow";
              const shaft = new THREE.Mesh(
                new THREE.CylinderGeometry(0.0045, 0.0045, 0.80, 8),
                new THREE.MeshStandardMaterial({ color: 0xd6bc8e, roughness: 0.52 }),
              );
              shaft.position.y = 0.40;
              const steelMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.88, roughness: 0.18 });
              const arrowHead = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.068, 6), steelMat);
              arrowHead.position.y = 0.834;
              const headCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.022, 8), steelMat);
              headCollar.position.y = 0.79;
              const fletchMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6, side: THREE.DoubleSide });
              const fletchWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6, side: THREE.DoubleSide });
              for (let f = 0; f < 3; f++) {
                const vane = new THREE.Mesh(new THREE.PlaneGeometry(0.024, 0.085), f === 0 ? fletchWhite : fletchMat);
                const ang = (f * Math.PI * 2) / 3;
                vane.position.set(Math.cos(ang) * 0.013, 0.065, Math.sin(ang) * 0.013);
                vane.rotation.y = -ang;
                arrow.add(vane);
              }
              arrow.add(shaft, headCollar, arrowHead);
              prop.add(limbs, bowGrip, bowString, arrow);

              // Crafted 3D Leather Back Quiver with 5 feathered arrows slung diagonally across Spine2!
              const spine2 = mixamoBone(group, "Spine2") ?? mixamoBone(group, "Spine1") ?? mixamoBone(group, "Spine");
              if (spine2) {
                const quiver = new THREE.Group();
                quiver.name = "sports-bow-quiver";
                const leatherMat = new THREE.MeshStandardMaterial({ color: 0x5c361d, roughness: 0.78 });
                const brassTrim = new THREE.MeshStandardMaterial({ color: 0xc89b4b, metalness: 0.78, roughness: 0.28 });
                const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.048, 0.46, 16), leatherMat);
                const rim = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.009, 8, 18), brassTrim);
                rim.rotation.x = Math.PI / 2;
                rim.position.y = 0.22;
                const strap = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.42, 0.012), leatherMat);
                strap.position.set(0, 0.02, 0.055);
                quiver.add(tube, rim, strap);
                for (let k = 0; k < 5; k++) {
                  const ka = (k * Math.PI * 2) / 5;
                  const qShaft = new THREE.Mesh(
                    new THREE.CylinderGeometry(0.004, 0.004, 0.24, 6),
                    new THREE.MeshStandardMaterial({ color: 0xd6bc8e, roughness: 0.55 }),
                  );
                  qShaft.position.set(Math.cos(ka) * 0.026, 0.29 + (k % 2) * 0.02, Math.sin(ka) * 0.026);
                  const qFletch = new THREE.Mesh(new THREE.PlaneGeometry(0.022, 0.068), k % 2 === 0 ? fletchMat : fletchWhite);
                  qFletch.position.set(Math.cos(ka) * 0.026, 0.38 + (k % 2) * 0.02, Math.sin(ka) * 0.026);
                  qFletch.rotation.y = ka;
                  quiver.add(qShaft, qFletch);
                }
                quiver.position.set(-0.04, 0.08, -0.15);
                quiver.rotation.set(0.10, 0, -0.44);
                spine2.add(quiver);
                sportsBackQuiver = quiver;
              }
            } else if (wantProp === "guitar") {
              // Sunburst acoustic/electric guitar strapped stably across Spine2 chest!
              const bodyLower = new THREE.Mesh(
                new THREE.CylinderGeometry(0.18, 0.19, 0.08, 22),
                new THREE.MeshPhysicalMaterial({ color: 0xd97706, roughness: 0.18, clearcoat: 0.9 }),
              );
              bodyLower.rotation.x = Math.PI / 2;
              bodyLower.scale.set(0.92, 1.0, 1.08);
              bodyLower.position.set(-0.08, -0.06, 0.0);
              const bodyUpper = new THREE.Mesh(
                new THREE.CylinderGeometry(0.135, 0.14, 0.08, 20),
                new THREE.MeshPhysicalMaterial({ color: 0xb45309, roughness: 0.22, clearcoat: 0.85 }),
              );
              bodyUpper.rotation.x = Math.PI / 2;
              bodyUpper.position.set(0.06, 0.04, 0.0);
              const hole = new THREE.Mesh(new THREE.CircleGeometry(0.052, 18), new THREE.MeshBasicMaterial({ color: 0x0f172a }));
              hole.position.set(-0.02, -0.01, 0.044);
              const neck = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.58, 0.024), new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.5 }));
              neck.rotation.z = -0.92;
              neck.position.set(0.32, 0.18, 0.01);
              const headstock = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.12, 0.024), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 }));
              headstock.rotation.z = -0.92;
              headstock.position.set(0.56, 0.33, 0.01);
              const strings = new THREE.BufferGeometry();
              const paths: number[] = [];
              for (let i = 0; i < 6; i++) {
                const spread = (i - 2.5) * 0.005;
                paths.push(-0.153 - spread * 0.56, -0.102 + spread * 0.83, 0.049,
                  0.55 - spread * 0.56, 0.35 + spread * 0.83, 0.049);
              }
              strings.setAttribute("position", new THREE.Float32BufferAttribute(paths, 3));
              prop.add(bodyLower, bodyUpper, hole, neck, headstock,
                new THREE.LineSegments(strings, new THREE.LineBasicMaterial({ color: 0xa59a83 })));
            } else if (wantProp === "bass") {
              // Sleek gloss-black / crimson 4-string Electric Bass with white pickguard, dual chrome pickups & longer bass neck!
              const bassBodyMat = new THREE.MeshPhysicalMaterial({ color: 0x111827, roughness: 0.14, metalness: 0.25, clearcoat: 1.0 });
              const pickGuardMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28 });
              const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.14 });
              const bodyMain = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.185, 0.046, 22), bassBodyMat);
              bodyMain.rotation.x = Math.PI / 2;
              bodyMain.scale.set(0.95, 1.0, 1.12);
              bodyMain.position.set(-0.08, -0.05, 0.0);
              const upperHorn = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.13, 6, 10), bassBodyMat);
              upperHorn.rotation.z = -0.65;
              upperHorn.position.set(0.06, 0.10, 0.0);
              const lowerHorn = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.09, 6, 10), bassBodyMat);
              lowerHorn.rotation.z = -1.35;
              lowerHorn.position.set(0.11, -0.06, 0.0);
              const pickguard = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.008, 18), pickGuardMat);
              pickguard.rotation.x = Math.PI / 2;
              pickguard.scale.set(1.05, 1.0, 0.82);
              pickguard.position.set(0.01, -0.02, 0.024);
              const pickup1 = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.095, 0.014), chromeMat);
              pickup1.rotation.z = -0.92;
              pickup1.position.set(-0.02, -0.01, 0.030);
              const pickup2 = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.095, 0.014), chromeMat);
              pickup2.rotation.z = -0.92;
              pickup2.position.set(-0.10, -0.06, 0.030);
              const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.088, 0.016), chromeMat);
              bridge.rotation.z = -0.92;
              bridge.position.set(-0.17, -0.10, 0.030);
              for (let k = 0; k < 3; k++) {
                const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.016, 10), chromeMat);
                knob.rotation.x = Math.PI / 2;
                knob.position.set(-0.07 + k * 0.036, -0.14 + k * 0.012, 0.030);
                prop.add(knob);
              }
              const neck = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.72, 0.022), new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.42 }));
              neck.rotation.z = -0.92;
              neck.position.set(0.38, 0.22, 0.008);
              const headstock = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.15, 0.022), bassBodyMat);
              headstock.rotation.z = -0.92;
              headstock.position.set(0.68, 0.40, 0.008);
              // 4 thick steel electric bass strings
              const strings = new THREE.BufferGeometry();
              const paths: number[] = [];
              for (let i = 0; i < 4; i++) {
                const spread = (i - 1.5) * 0.0085;
                paths.push(-0.17 - spread * 0.56, -0.10 + spread * 0.83, 0.039,
                  0.66 - spread * 0.56, 0.39 + spread * 0.83, 0.039);
              }
              strings.setAttribute("position", new THREE.Float32BufferAttribute(paths, 3));
              prop.add(bodyMain, upperHorn, lowerHorn, pickguard, pickup1, pickup2, bridge, neck, headstock,
                new THREE.LineSegments(strings, new THREE.LineBasicMaterial({ color: 0xd1d5db })));
            } else if (wantProp === "drumsticks") {
              // Wooden hickory drumsticks in BOTH RightHand and LeftHand, extending forward along +Y finger axis!
              const stickMat = new THREE.MeshStandardMaterial({ color: 0xe6c896, roughness: 0.48 });
              const tipMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.35 });
              const makeStick = () => {
                const sg = new THREE.Group();
                const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.007, 0.38, 10), stickMat);
                shaft.position.y = 0.15;
                const tip = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 8, 8), tipMat);
                tip.position.y = 0.345;
                sg.add(shaft, tip);
                sg.position.set(0, 0.02, 0.02);
                sg.rotation.x = 0.12;
                return sg;
              };
              prop.add(makeStick());
              const lHand = mixamoBone(group, "LeftHand");
              if (lHand) {
                lHand.updateWorldMatrix(true, false);
                const lWorldSc = new THREE.Vector3();
                lHand.getWorldScale(lWorldSc);
                const leftStickWrap = new THREE.Group();
                leftStickWrap.scale.set(
                  1 / Math.max(0.001, lWorldSc.x),
                  1 / Math.max(0.001, lWorldSc.y),
                  1 / Math.max(0.001, lWorldSc.z),
                );
                leftStickWrap.add(makeStick());
                lHand.add(leftStickWrap);
                sportsBackQuiver = leftStickWrap;
              }
            } else if (wantProp === "speargun") {
              // Pro carbon-fiber reef speargun: ergonomic grip, carbon barrel, twin amber sling bands, stainless trident spear!
              const carbonMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.28, metalness: 0.45 });
              const bandMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 });
              const steelMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.14 });
              const grip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.11, 0.042), new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 }));
              const barrelAssembly = new THREE.Group();
              barrelAssembly.position.y = 0.075;
              barrelAssembly.rotation.x = Math.PI / 2;
              const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.92, 12), carbonMat);
              barrel.position.set(0, 0.46, 0.03);
              const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.05, 0.036), new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 }));
              muzzle.position.set(0, 0.90, 0.03);
              const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.032, 14), carbonMat);
              reel.rotation.z = Math.PI / 2;
              reel.position.set(0, 0.32, 0.068);
              // Twin amber latex power bands
              for (const bx of [-0.022, 0.022]) {
                const band = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.62, 8), bandMat);
                band.position.set(bx, 0.58, 0.028);
                barrelAssembly.add(band);
              }
              // Stainless steel spear shaft + barbed tip extending ahead of muzzle
              const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 1.24, 8), steelMat);
              shaft.position.set(0, 0.68, 0.018);
              const tip = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.095, 6), steelMat);
              tip.position.set(0, 1.32, 0.018);
              barrelAssembly.add(barrel, muzzle, reel, shaft, tip);
              prop.add(grip, barrelAssembly);
            } else if (wantProp === "trek_pole") {
              const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.015, 0.15, 10), new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.55 }));
              const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.006, 1.12, 10), new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.65, roughness: 0.28 }));
              shaft.position.y = -0.58;
              const basket = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.007, 6, 14), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 }));
              basket.rotation.x = Math.PI / 2;
              basket.position.y = -1.06;
              prop.add(handle, shaft, basket);
            } else if (wantProp === "food_steak") {
              // Stainless fork holding a juicy seared Wagyu steak bite
              const forkHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.006, 0.16, 8), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.88, roughness: 0.2 }));
              forkHandle.position.y = 0.07;
              const steakBite = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.032, 0.052), new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.38 }));
              steakBite.position.y = 0.165;
              prop.add(forkHandle, steakBite);
            } else if (wantProp === "food_oyster") {
              // Half-shell charcoal grilled oyster with golden garlic butter
              const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.042, 0.024, 14), new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85 }));
              shell.scale.set(1.25, 1, 0.82);
              shell.position.set(0, 0.06, 0.02);
              const meat = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.32 }));
              meat.scale.set(1.2, 0.5, 0.85);
              meat.position.set(0, 0.076, 0.02);
              prop.add(shell, meat);
            } else if (wantProp === "food_wing") {
              // Glazed golden-amber roasted chicken wing
              const wingMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.34, metalness: 0.06 });
              const drum = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.065, 6, 10), wingMat);
              drum.position.set(0, 0.07, 0.01);
              drum.rotation.z = 0.35;
              const flat = new THREE.Mesh(new THREE.CapsuleGeometry(0.020, 0.055, 6, 10), wingMat);
              flat.position.set(0.035, 0.11, 0.01);
              flat.rotation.z = -0.65;
              prop.add(drum, flat);
            } else if (wantProp === "food_corn") {
              // Buttered golden corn on the cob held horizontally
              const cob = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.025, 0.17, 14), new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.42 }));
              cob.rotation.z = Math.PI / 2;
              cob.position.set(0, 0.07, 0.02);
              prop.add(cob);
            } else if (wantProp === "food_beer") {
              // Frothy amber craft beer mug: handle centered in RightHand palm, glass body cleanly forward of fingers!
              const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xd97706, roughness: 0.14, transparent: true, opacity: 0.78, depthWrite: false, clearcoat: 0.9 });
              const handle = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.007, 8, 14, Math.PI), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25 }));
              handle.rotation.z = Math.PI / 2;
              handle.position.set(0.012, 0.015, 0.0);
              const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.033, 0.135, 16), glassMat);
              mug.position.set(0.056, 0.015, 0.015);
              const foam = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.038, 0.024, 16), new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.85 }));
              foam.position.set(0.056, 0.090, 0.015);
              prop.add(handle, mug, foam);
            } else {
              // Campfire roasting skewer with golden sizzling BBQ chunks
              const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.42, 8), new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.78 }));
              stick.position.y = 0.20;
              for (let m = 0; m < 3; m++) {
                const chunk = new THREE.Mesh(
                  new THREE.SphereGeometry(0.028, 10, 8),
                  new THREE.MeshStandardMaterial({ color: m === 1 ? 0xef4444 : 0xd97706, roughness: 0.42 }),
                );
                chunk.scale.set(1.0, 0.85, 1.0);
                chunk.position.y = 0.24 + m * 0.055;
                prop.add(chunk);
              }
              prop.add(stick);
            }
            prop.scale.setScalar(inv);
            if (wantProp === "guitar") {
              prop.scale.setScalar(0.82);
              prop.position.set(-0.08, 1.03, 0.28);
            } else if (wantProp === "bow" || wantProp === "speargun") {
              prop.position.set(0, 0, 0);
            } else {
              prop.position.set(0, 0.04 * inv, 0.02 * inv);
            }
            handBone.add(prop);
            sportsHandProp = prop;
          }
        }
      }
    },
    alignScubaFeetToFloor(floorY, dt) {
      if (!scubaGearActive || !scubaGrounded || !scubaFins.length) return;
      let sole = Infinity;
      for (const fin of scubaFins) {
        fin.updateWorldMatrix(true, false);
        sole = Math.min(sole, scubaFinBounds.setFromObject(fin).min.y);
      }
      if (Number.isFinite(sole)) {
        scubaFloorCorrection = THREE.MathUtils.damp(scubaFloorCorrection, floorY - sole, 8, dt);
        group.position.y += scubaFloorCorrection;
      }
    },
    setScubaGear(active, motion) {
      if (active) {
        group.rotation.order = "YXZ";
        scubaGrounded = Boolean(motion?.grounded);
        if (!scubaGrounded) scubaFloorCorrection = 0;
        group.rotation.x = scubaGrounded ? 0 : (motion?.pitch ?? 0.72);
        group.rotation.z = scubaGrounded ? 0 : (motion?.roll ?? 0);
        scubaEffort = motion?.effort ?? 0;
        scubaStrafe = motion?.strafe ?? 0;
        scubaBoosting = motion?.boosting ?? false;
      }
      if (scubaGearActive === active) return;
      scubaGearActive = active;
      if (active) {
        const streetwear = /(?:outfit|footwear|sneaker|shoes?|boots?|jacket|shirt|^tops?$|^bottoms?$|glasses)/i;
        const hide = (item: { visible: boolean }) => {
          scubaStreetwear.set(item, item.visible);
          item.visible = false;
        };
        model.traverse((node) => {
          if (!(node instanceof THREE.Mesh)) return;
          if (streetwear.test(node.name)) hide(node);
          else for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
            if (!scubaStreetwear.has(material) && streetwear.test(material.name)) hide(material);
          }
        });
      } else {
        group.rotation.x = 0;
        group.rotation.z = 0;
        for (const [part, visible] of scubaStreetwear) part.visible = visible;
        scubaStreetwear.clear();
      }
      if (active && !scubaNeoprene) {
        const rubber = scubaNeoprene = new THREE.MeshStandardMaterial({ color: 0x101d27, roughness: 0.83 });
        model.traverse((node) => {
          if (!(node instanceof THREE.SkinnedMesh) || Array.isArray(node.material) ||
              !/^(wolf3d_body|body)$/i.test(node.name)) return;
          const suit = fitScubaUnderlayer(node);
          if (suit) scubaLinings.push({ mesh: node, street: node.geometry, suit, skin: node.material });
        });
        const finMat = new THREE.MeshStandardMaterial({ color: 0x326b74, roughness: 0.67 });
        const tankMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.25 });
        const attach = (boneName: string, part: THREE.Group, offset: THREE.Vector3) => {
          const bone = mixamoBone(group, boneName);
          if (!bone) return;
          group.add(part);
          part.position.copy(group.worldToLocal(bone.getWorldPosition(new THREE.Vector3()))).add(offset);
          bone.attach(part);
          scubaParts.push(part);
        };
        const pack = new THREE.Group();
        const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.077, 0.28, 5, 12), tankMat);
        pack.add(tank);
        attach("Spine2", pack, new THREE.Vector3(0, -0.12, -0.19));
        const mask = new THREE.Group();
        const regulator = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), rubber);
        regulator.scale.set(1.25, 0.7, 0.65);
        mask.add(regulator);
        const lens = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.060, 0.009),
          new THREE.MeshPhysicalMaterial({ color: 0xc5f1f3, roughness: 0.15, transparent: true, opacity: 0.16, depthWrite: false }));
        lens.position.set(0, 0.051, 0.014);
        mask.add(lens);
        for (const side of [-1, 1]) {
          const rim = new THREE.Mesh(new THREE.BoxGeometry(0.148, 0.008, 0.017), rubber);
          rim.position.set(0, 0.051 + side * 0.034, 0.014);
          mask.add(rim);
          const edge = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.070, 0.017), rubber);
          edge.position.set(side * 0.072, 0.051, 0.014);
          mask.add(edge);
        }
        attach("Head", mask, new THREE.Vector3(0, 0.04, 0.14));
        const addSuitPanel = (from: string, to: string, geometry: THREE.BufferGeometry) => {
          const start = mixamoBone(group, from);
          const end = mixamoBone(group, to);
          if (!start || !end) { geometry.dispose(); return; }
          const mesh = new THREE.Mesh(geometry, rubber);
          group.add(mesh);
          scubaSuitPanels.push({ start, end, mesh });
        };
        const torso = new THREE.LatheGeometry([
          new THREE.Vector2(0, -0.60), new THREE.Vector2(0.155, -0.55),
          new THREE.Vector2(0.17, -0.35), new THREE.Vector2(0.15, -0.12),
          new THREE.Vector2(0.18, 0.12), new THREE.Vector2(0.195, 0.28),
          new THREE.Vector2(0.164, 0.38), new THREE.Vector2(0.078, 0.53),
          new THREE.Vector2(0.069, 0.58),
        ], 36);
        torso.scale(1, 1, 0.72);
        addSuitPanel("Hips", "Neck", torso);
        for (const side of ["Left", "Right"]) {
          for (const [upper, lower, r1, r2] of [
            ["Arm", "ForeArm", 0.079, 0.054],
            ["ForeArm", "Hand", 0.057, 0.033],
            ["UpLeg", "Leg", 0.105, 0.067],
            ["Leg", "Foot", 0.068, 0.042],
          ] as const) {
            const panel = new THREE.LatheGeometry([
              new THREE.Vector2(r1 * 0.72, -0.63),
              new THREE.Vector2(r1, -0.44),
              new THREE.Vector2(r2 + (r1 - r2) * 0.48, 0.07),
              new THREE.Vector2(r2, 0.46),
              new THREE.Vector2(r2 * 0.80, 0.59),
            ], 24);
            addSuitPanel(side + upper, side + lower, panel);
          }
          const fin = new THREE.Group();
          const boot = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), rubber);
          boot.scale.set(0.063, 0.066, 0.138);
          boot.position.set(0, -0.047, 0.074);
          const shape = new THREE.Shape();
          shape.moveTo(-0.052, 0.10);
          shape.bezierCurveTo(-0.066, 0.22, -0.119, 0.35, -0.097, 0.42);
          shape.quadraticCurveTo(0, 0.46, 0.097, 0.42);
          shape.bezierCurveTo(0.119, 0.35, 0.066, 0.22, 0.052, 0.10);
          shape.closePath();
          const blade = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, {
            depth: 0.012, bevelSize: 0.006, bevelThickness: 0.005, bevelSegments: 3, curveSegments: 16,
          }), finMat);
          blade.rotation.x = Math.PI / 2;
          blade.position.y = -0.082;
          fin.add(boot, blade);
          const foot = mixamoBone(group, `${side}Foot`);
          const toe = mixamoBone(group, `${side}ToeBase`);
          if (foot && toe) {
            group.worldToLocal(foot.getWorldPosition(scubaAnkle));
            group.worldToLocal(toe.getWorldPosition(scubaToe));
            scubaToe.sub(scubaAnkle).normalize();
            if (scubaToe.lengthSq() > 0.5) fin.quaternion.setFromUnitVectors(scubaKnee.set(0, 0, 1), scubaToe);
          }
          attach(`${side}Foot`, fin, new THREE.Vector3());
          if (fin.parent) scubaFins.push(fin);
        }
      }
      for (const { mesh, street, suit, skin } of scubaLinings) {
        mesh.geometry = active ? suit : street;
        mesh.material = active && scubaNeoprene ? [skin, scubaNeoprene] : skin;
      }
      for (const part of scubaParts) part.visible = active;
      for (const { mesh } of scubaSuitPanels) mesh.visible = active;
    },
    setSwimwear(active: boolean, scuba = false) {
      if (swimwearActive === active && scubaSuit === scuba) return;
      swimwearActive = active;
      scubaSuit = scuba;
      // Hide headphones, sunglasses, hats, backpacks & street accessories while swimming!
      group.traverse((node) => {
        if (
          node.name === "hero-identity-props" ||
          node.name === "hero-identity-gear" ||
          node.name === "npc-identity-accessories"
        ) {
          if (active) {
            if (!savedHiddenAccessories.has(node)) savedHiddenAccessories.set(node, node.visible);
            node.visible = false;
          } else if (savedHiddenAccessories.has(node)) {
            node.visible = savedHiddenAccessories.get(node)!;
          }
        }
        if (!(node instanceof THREE.Mesh)) return;
        const meshName = (node.name || "").toLowerCase();
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        for (const m of mats) {
          const std = m as THREE.MeshStandardMaterial;
          if (!std || !("color" in std)) continue;
          const matName = (std.name || "").toLowerCase();
          const isUnifiedOutfit = matName === "outfit";
          const isTop = !isUnifiedOutfit && (meshName.includes("top") || meshName.includes("shirt") || meshName.includes("jacket"));
          const isBottom = meshName.includes("bottom") || meshName.includes("pants") || meshName.includes("trouser");
          const isShoes = matName === "shoes" || meshName.includes("shoe") || meshName.includes("boot") || meshName.includes("sneaker");
          if (!isUnifiedOutfit && !isTop && !isBottom && !isShoes) continue;
          if (active) {
            if (!savedSwimColors.has(std)) savedSwimColors.set(std, std.color.clone());
            if (!savedSwimMaps.has(std)) savedSwimMaps.set(std, std.map);
            std.map = null;
            if (scuba) {
              std.color.setHex(0x102a39);
              std.roughness = 0.65;
            } else if (isShoes) {
              std.color.setHex(0xd8a882); // barefoot skin tone
              std.roughness = 0.72;
            } else if (isUnifiedOutfit) {
              // Sleek dark-navy neoprene triathlon wetsuit (avoids looking like a recolored polo+trousers!)
              std.color.setHex(0x0c2d48);
              std.roughness = 0.36;
              std.metalness = 0.08;
            } else if (isBottom) {
              std.color.setHex(0x0284c7); // ocean-blue swim trunks
            } else {
              std.color.setHex(0xd8a882); // sunlit bare torso for separate-mesh rigs
            }
          } else {
            const orig = savedSwimColors.get(std);
            if (orig) std.color.copy(orig);
            if (savedSwimMaps.has(std)) std.map = savedSwimMaps.get(std) ?? null;
          }
          std.needsUpdate = true;
        }
      });
      // Attach sleek 3D swim goggles on head while swimming (hidden on land)
      if (active && !scuba) {
        if (!swimGogglesGroup && head) {
          swimGogglesGroup = new THREE.Group();
          swimGogglesGroup.name = "swim-goggles-prop";
          const lensMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.12, metalness: 0.65 });
          const strapMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 });
          // Mixamo Head bone origin sits near the jaw/neck; eyes are at y ≈ 0.095
          for (const gx of [-0.036, 0.036]) {
            const lens = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.026, 0.018), lensMat);
            lens.position.set(gx, 0.095, 0.098);
            swimGogglesGroup.add(lens);
          }
          const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.008, 0.014), strapMat);
          bridge.position.set(0, 0.095, 0.102);
          const strap = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.007, 6, 20), strapMat);
          strap.rotation.x = Math.PI / 2;
          strap.position.set(0, 0.095, 0.002);
          swimGogglesGroup.add(bridge, strap);
          head.add(swimGogglesGroup);
        }
        if (swimGogglesGroup) swimGogglesGroup.visible = true;
      } else if (swimGogglesGroup) {
        swimGogglesGroup.visible = false;
      }
    },
    setSlopeGrade(slopeDeg: number) {
      targetSlopeDeg = THREE.MathUtils.clamp(slopeDeg, 0, 75);
    },
    setWeaponPosture(posture: WeaponPosture, aiming = false) {
      weaponPosture = posture;
      weaponAiming = aiming;
    },
    setWeaponReloading(active: boolean) {
      if (active && !weaponReloading) weaponReloadPhase = 0;
      weaponReloading = active;
    },
    triggerWeaponAction(kind: "fire" | "melee") {
      weaponActionKind = kind;
      weaponActionTimer = kind === "fire" ? 0.18 : 0.32;
      if (kind === "fire") weaponAimHoldTimer = 1.65;
      if (kind === "melee") meleeComboParity = (meleeComboParity + 1) % 3;
    },
    triggerHitFlinch(zone: HitReactionZone, sideSign = 1) {
      hitFlinchZone = zone;
      hitFlinchSide = sideSign >= 0 ? 1 : -1;
      hitFlinchTimer = zone === "leg" ? 0.56 : 0.44;
      facialExpression = "hurt";
      // Stamp up to 4 persistent 3D crimson blood wound patches onto the struck anatomical bone!
      if (woundDecals.length < 4) {
        const targetBone =
          zone === "head"
            ? (mixamoBone(group, "Neck") ?? mixamoBone(group, "Spine2"))
            : zone === "leg"
              ? mixamoBone(group, sideSign >= 0 ? "RightUpLeg" : "LeftUpLeg")
              : (mixamoBone(group, "Spine1") ?? mixamoBone(group, "Spine2"));
        if (targetBone) {
          targetBone.updateWorldMatrix(true, false);
          const ws = new THREE.Vector3();
          targetBone.getWorldScale(ws);
          const inv = 1 / Math.max(0.01, (ws.x + ws.y + ws.z) / 3);
          const stain = new THREE.Mesh(
            new THREE.SphereGeometry(zone === "head" ? 0.042 : 0.068, 8, 6),
            new THREE.MeshStandardMaterial({
              color: 0x5c050a,
              emissive: new THREE.Color(0x220103),
              roughness: 0.32,
              metalness: 0.05,
            }),
          );
          stain.name = "actor-wound-stain";
          stain.scale.set(inv * 1.15, inv * 1.35, inv * 0.42);
          stain.position.set(
            (sideSign >= 0 ? -0.045 : 0.045) * inv * (0.6 + Math.random() * 0.7),
            (zone === "head" ? 0.03 : 0.04) * inv,
            (zone === "head" ? 0.075 : 0.115) * inv,
          );
          targetBone.add(stain);
          woundDecals.push(stain);
        }
      }
    },
    setCollapsed(active: boolean, sideSign = 1) {
      if (collapsedActive === active) return;
      collapsedActive = active;
      collapseSide = sideSign >= 0 ? 1 : -1;
      if (!active) {
        collapseProgress = 0;
        model.rotation.set(0, 0, 0);
        model.position.set(0, modelBaseY, 0);
        for (const stain of woundDecals) {
          stain.removeFromParent();
          stain.geometry.dispose();
          stain.material.dispose();
        }
        woundDecals.length = 0;
        hitFlinchTimer = 0;
      } else {
        gestureTimer = 0;
        facialExpression = "hurt";
        crossfadeTo("idle");
      }
    },
    setCqcGrapplePose(role: CqcGrappleRole, struggle = 0) {
      cqcGrappleRole = role;
      cqcGrappleStruggle = struggle;
    },
    setSelfiePose(active) {
      if (active === Boolean(selfieHold)) return;
      if (!active) {
        selfieHold?.dispose();
        selfieHold = null;
        return;
      }
      const hand = mixamoBone(group, "RightHand");
      if (hand) selfieHold = createSelfieHold(group, hand);
    },
    setReadingPhone(active) {
      if (active && !readingPhone) {
        readingPhone = makeIphone();
        group.add(readingPhone);
      } else if (!active && readingPhone) {
        readingPhone.removeFromParent();
        readingPhone.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.geometry.dispose();
            const materials = Array.isArray(o.material) ? o.material : [o.material];
            materials.forEach((m) => m.dispose());
          }
        });
        readingPhone = null;
      }
    },
    setLyingDown(active: boolean, opts?: { inBed?: boolean; shoeSpot?: { x: number; y: number; z: number; yaw?: number } }) {
      lyingDown = active;
      lyingInBed = active && Boolean(opts?.inBed);
      syncBedGear(lyingInBed, opts?.shoeSpot);
      if (active) {
        gestureTimer = 0;
        if (activeMocapAction) {
          activeMocapAction.fadeOut(0.12);
          activeMocapAction = null;
        }
        crossfadeTo("idle");
      }
    },
    isLyingDown() {
      return lyingDown;
    },
    stopGesture() {
      gestureTimer = 0;
      activeGestureKind = null;
      upperGestureLoop = false;
      lyingDown = false;
      lyingInBed = false;
      syncBedGear(false);
      selfieHold?.dispose();
      selfieHold = null;
      weaponActionTimer = 0;
      dodgeRollTimer = 0;
      if (activeUpperAction) {
        activeUpperAction.stop();
        activeUpperAction = null;
      }
      if (phoneProp) {
        phoneProp.removeFromParent();
        phoneProp = null;
      }
      if (activeMocapAction) {
        activeMocapAction.fadeOut(0.12);
        activeMocapAction = null;
      }
      if (current === "sit" || current === "jump") {
        crossfadeTo("idle");
      }
    },
    playGesture(gesture: UpperGestureId, loop = false) {
      const serial = ++gestureSerial;
      if (gesture === "lie") {
        lyingDown = !lyingDown;
        activeGestureKind = lyingDown ? "lie" : null;
        if (lyingDown) {
          gestureTimer = 0;
          if (activeUpperAction) {
            activeUpperAction.stop();
            activeUpperAction = null;
          }
          if (activeMocapAction) {
            activeMocapAction.fadeOut(0.12);
            activeMocapAction = null;
          }
          crossfadeTo("idle");
        }
        return;
      }
      lyingDown = false;
      if (gesture === "sit") {
        // Toggle real Mixamo Sitting_Idle pose (stays seated cleanly on bench/ground until player moves or clicks again!)
        const sitAct = actions.get("sit");
        if (activeMocapAction && activeMocapAction === sitAct) {
          gestureTimer = 0.01;
          activeGestureKind = null;
          return;
        }
        if (sitAct) {
          if (activeUpperAction) {
            activeUpperAction.stop();
            activeUpperAction = null;
          }
          if (activeMocapAction) activeMocapAction.fadeOut(0.14);
          sitAct.reset().setLoop(THREE.LoopRepeat, Infinity);
          const prev = actions.get(current);
          if (prev && prev !== sitAct) prev.crossFadeTo(sitAct, 0.20, false);
          sitAct.play();
          activeMocapAction = sitAct;
          activeGestureKind = "sit";
          gestureTimer = 9999;
          return;
        }
      }
      const files: Record<Exclude<UpperGestureId, "sit" | "lie">, string> = {
        wave: "./models/characters/anims/Waving.glb",
        cheer: "./models/characters/anims/Cheering.glb",
        clap: "./models/characters/anims/Clapping.glb",
        greet: "./models/characters/anims/Standing_Greeting.glb",
        text: "./models/characters/anims/Texting_While_Standing.glb",
        look: "./models/characters/anims/Looking_Around.glb",
      };
      if (gesture === "sit") return;
      void loadGestureClip(files[gesture]).then((raw) => {
        if (serial !== gestureSerial) return;
        if (!raw) return;
        // Mask social emotes strictly to upper-body rotational tracks (via createUpperBodyClip + live bone-name
        // resolution) so lower-body walk/run/jump locomotion continues 100% uninterrupted while waving/cheering!
        const upperOnly = createUpperBodyClip(raw, false, gesture);
        const strictUpperRe = /(?:^|:)(Spine|Spine1|Spine2|Neck|Head|LeftShoulder|LeftArm|LeftForeArm|LeftHand|RightShoulder|RightArm|RightForeArm|RightHand)$/i;
        upperOnly.tracks = upperOnly.tracks
          .map((t) => {
            const dot = t.name.indexOf(".");
            if (dot <= 0) return null;
            const rawBone = t.name.slice(0, dot);
            if (!strictUpperRe.test(rawBone)) return null;
            const actualBone = mixamoBone(group, rawBone);
            if (!actualBone) return null;
            const ct = t.clone();
            ct.name = `${actualBone.name}${t.name.slice(dot)}`;
            return ct;
          })
          .filter((t): t is THREE.KeyframeTrack => t !== null);
        // Mixamo "Texting While Standing": loop the two-hand hold, not the reach in and out.
        const held = gesture === "text" && loop
          ? THREE.AnimationUtils.subclip(upperOnly, "text-hold", 195, 270, 30)
          : upperOnly;
        if (activeUpperAction) {
          activeUpperAction.stop();
          activeUpperAction = null;
        }
        if (activeMocapAction && activeMocapAction !== actions.get("sit")) {
          activeMocapAction.fadeOut(0.14);
          activeMocapAction = null;
        }
        const action = upperMixer.clipAction(held, group);
        action.reset().setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
        action.clampWhenFinished = !loop;
        action.setEffectiveWeight(1);
        action.play();
        activeUpperAction = action;
        activeGestureKind = gesture;
        upperGestureElapsed = 0;
        upperGestureLoop = loop;
        upperGestureDuration = loop ? 9999 : Math.min(3.2, Math.max(0.95, held.duration || 2.0));
        gestureTimer = upperGestureDuration;
        if (phoneProp) { phoneProp.removeFromParent(); phoneProp = null; }
        if (gesture === "text") {
          const phone = makeIphone();
          phoneProp = phone;
          const rCal = getHandRig(group).Right;
          const rHand = rCal?.hand ?? mixamoBone(group, "RightHand");
          if (rHand) {
            rHand.updateWorldMatrix(true, false);
            const ws = new THREE.Vector3();
            rHand.getWorldScale(ws);
            const inv = 1 / Math.max(0.01, (ws.x + ws.y + ws.z) / 3);
            phone.scale.setScalar(inv);
            if (rCal) {
              // Nest portrait phone cleanly into upward-cupped right palm across ALL rig conventions:
              // screen (+Z) faces out of palm toward face, top (+Y) tilts along fingers/thumb toward face.
              const phoneZ = rCal.palmLocal.clone().normalize();
              const phoneY = rCal.alongLocal.clone().addScaledVector(phoneZ, -rCal.alongLocal.dot(phoneZ)).normalize();
              const phoneX = new THREE.Vector3().crossVectors(phoneY, phoneZ).normalize();
              phone.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(phoneX, phoneY, phoneZ));
              phone.position.copy(rCal.alongLocal).multiplyScalar(0.056 * inv)
                .addScaledVector(rCal.palmLocal, 0.026 * inv);
            } else {
              phone.position.set(0, 0.058 * inv, 0.032 * inv);
              phone.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
                new THREE.Vector3(0, 0, -1),
                new THREE.Vector3(0, 1, 0),
                new THREE.Vector3(1, 0, 0),
              ));
            }
            rHand.add(phone);
          } else {
            group.add(phone);
          }
        }
      }).catch(() => {});
    },
    playDodgeRoll() {
      if (dodgeRollTimer > 0) return;
      // Crisp 360° tactical forward roll (0.56s) with brief jump tuck — zero frame drops!
      const jump = actions.get("jump");
      if (jump) {
        if (activeMocapAction) { activeMocapAction.fadeOut(0.08); activeMocapAction = null; gestureTimer = 0; }
        jump.reset().setLoop(THREE.LoopOnce, 1);
        jump.clampWhenFinished = false;
        jump.timeScale = 1.65;
        const prev = actions.get(current);
        if (prev && prev !== jump) prev.crossFadeTo(jump, 0.08, false);
        jump.play();
        current = "jump";
        jumpTimer = 0.56;
      }
      dodgeRollTimer = 0.56;
    },
    notifyLanded(impactSpeed: number) {
      landSquashTimer = 0.22;
      landSquashStrength = THREE.MathUtils.clamp((impactSpeed - 1.5) / 8.0, 0.22, 1.0);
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
    update(dt: number, alignSeat?: () => void, bench?: { seatY: number; floorY: number; footZ?: number; footTarget?: { x: number; z: number }; relativeToParent?: boolean }) {
      // The crowd scheduler already supplies each pedestrian's elapsed time.
      if (!isPlayerActor && !opts.streetPedestrian && !alignSeat && bikeCadence === 0) {
        idleMixerAccum += dt;
        const stepInterval = 1 / 60;
        if (idleMixerAccum < stepInterval) return;
        dt = Math.min(0.1, idleMixerAccum);
        idleMixerAccum = 0;
      } else if (idleMixerAccum > 0) {
        dt += idleMixerAccum;
        idleMixerAccum = 0;
      }
      if (locomotionSpeed !== undefined && (current === "walk" || current === "run")) {
        const action = actions.get(current);
        if (action) {
          const referenceSpeed = current === "walk" ? 2.45 : 8.2;
          const minRate = current === "walk" ? 0.72 : 0.84;
          const maxRate = current === "walk" ? 1.26 : 1.36;
          const rate = THREE.MathUtils.clamp(locomotionSpeed / (referenceSpeed * identityScale), minRate, maxRate);
          action.setEffectiveTimeScale(THREE.MathUtils.damp(action.timeScale, rate, 8, dt));
        }
      }
      const stepDt = Math.min(0.05, dt);
      mixer.update(stepDt);
      if (activeUpperAction && gestureTimer > 0) {
        for (let bi = 0; bi < upperMaskBones.length; bi++) {
          savedLocoQuats[bi]!.copy(upperMaskBones[bi]!.quaternion);
        }
        upperGestureElapsed += stepDt;
        upperMixer.update(stepDt);
        const fadeIn = THREE.MathUtils.clamp(upperGestureElapsed / 0.16, 0, 1);
        const fadeOut = upperGestureLoop
          ? 1
          : THREE.MathUtils.clamp(gestureTimer / 0.22, 0, 1);
        const blend = Math.min(fadeIn, fadeOut);
        if (blend < 0.999) {
          for (let bi = 0; bi < upperMaskBones.length; bi++) {
            upperMaskBones[bi]!.quaternion.slerpQuaternions(savedLocoQuats[bi]!, upperMaskBones[bi]!.quaternion, blend);
          }
        }
        // Apply clean rig-agnostic finger poses matching each social emote (prevents sideways finger
        // retarget twist on Ara 3D / athletic_man and missing pinky/thumb tracks in Clapping.glb!).
        if (activeGestureKind === "wave" || activeGestureKind === "greet") {
          poseGrip("Right", "flat", 1 + Math.sin(upperGestureElapsed * 7.5) * 0.35);
          poseGrip("Left", "light", 0.95);
        } else if (activeGestureKind === "clap") {
          const clapPulse = 1 + Math.max(0, Math.sin(upperGestureElapsed * 11.0)) * 0.45;
          poseGrip("Left", "flat", clapPulse);
          poseGrip("Right", "flat", clapPulse);
        } else if (activeGestureKind === "cheer") {
          poseGrip("Left", "fist", 0.96 + Math.sin(upperGestureElapsed * 6.0) * 0.06);
          poseGrip("Right", "fist", 0.96 + Math.cos(upperGestureElapsed * 6.0) * 0.06);
        } else if (activeGestureKind === "text") {
          poseGrip("Right", "pinch", 0.92 + Math.sin(upperGestureElapsed * 9.5) * 0.14);
          poseGrip("Left", "pinch", 0.92 + Math.cos(upperGestureElapsed * 8.2) * 0.12);
        } else if (activeGestureKind === "look") {
          poseGrip("Left", "light", 1.05);
          poseGrip("Right", "light", 1.15);
        }
      }
      model.position.y = modelBaseY;
      const sitActionActive = current === "sit" || (activeMocapAction !== null && activeMocapAction === actions.get("sit"));
      // Only apply foot-lift compensation during sitting clips (Mixamo Sitting_Idle drops hips below y=0);
      // applying it during walk/run fights Mixamo's natural hip bounce and causes stiff zombie-like stomping.
      if (sitActionActive && !alignSeat && !bench && !isAthleticHero && footBones.length) {
        // A retargeted clip (especially Mixamo sittingidle) can move hips below y=0.
        // Sample lowestFoot() at 60Hz instead of 120Hz to halve full-hierarchy worldMatrix inversions.
        footGroundAccum += dt;
        if (footGroundAccum >= 1 / 60 || cachedFootLiftTarget === null) {
          footGroundAccum = 0;
          const maxLift = sitActionActive ? 1.25 : 0.65;
          cachedFootLiftTarget = THREE.MathUtils.clamp(bindFootHeight - lowestFoot(), 0, maxLift);
        }
        smoothedFootLift += (cachedFootLiftTarget - smoothedFootLift) * Math.min(1, dt * 18);
        model.position.y += smoothedFootLift;
      } else {
        smoothedFootLift = 0;
        cachedFootLiftTarget = null;
      }
      alignSeat?.();
      if (bench && sitActionActive && !alignSeat) {
        const hips = mixamoBone(model, "Hips");
        if (hips) {
          hips.getWorldPosition(sitTmpA);
          if (bench.relativeToParent) group.parent?.worldToLocal(sitTmpA);
          const hipY = sitTmpA.y;
          const target = bench.seatY + 0.13 * identityScale;
          model.position.y += THREE.MathUtils.clamp(target - hipY, -1.2, 1.2);
        }
      }
      // Natural seated feet-on-ground + hand placement on benches (when not riding a custom vehicle/coaster seat):
      // Plant both feet flat on the ground in front of the bench via 2-bone leg IK, then rest hands on top of mid-thighs!
      if (sitActionActive && bikeCadence === 0) {
        if (!alignSeat || bench) {
          group.updateMatrixWorld(true);
          if (sitLFoot && sitRFoot) {
            const scaleY = Math.max(0.2, group.scale.y);
            const scaleZ = Math.max(0.2, group.scale.z);
            const floor = bench ? (bench.floorY - group.position.y) / scaleY : 0;
            group.worldToLocal(sitLFoot.getWorldPosition(sitTmpA));
            group.worldToLocal(sitRFoot.getWorldPosition(sitTmpB));
            if (bench?.footTarget) {
              sitTmpC.set(bench.footTarget.x, bench.floorY, bench.footTarget.z);
              if (bench.relativeToParent) group.parent?.localToWorld(sitTmpC);
              group.worldToLocal(sitTmpC);
              const fz = THREE.MathUtils.clamp(sitTmpC.z, 0.42, 0.78);
              sitTmpC.set(0.12, floor + 0.08, fz);
              sitTmpD.set(-0.12, floor + 0.08, fz);
            } else if (bench?.footZ !== undefined) {
              // Vehicle footwell: tuck both feet cleanly inside the cabin footwell (forward + narrow stance)
              // so shoes never poke through the floor pan or side door sill.
              const fz = THREE.MathUtils.clamp((bench.footZ - group.position.z) / scaleZ, 0.28, 0.72);
              sitTmpC.set(0.11, floor + 0.08, fz);
              sitTmpD.set(-0.11, floor + 0.08, fz);
            } else {
              sitTmpC.set(sitTmpA.x, floor + 0.09, Math.max(0.32, sitTmpA.z + 0.04));
              sitTmpD.set(sitTmpB.x, floor + 0.09, Math.max(0.32, sitTmpB.z + 0.04));
            }
            const isVehicleCabin = bench?.footZ !== undefined;
            const legPoleL = isVehicleCabin ? new THREE.Vector3(0.09, 0.58, 0.78) : sitPoleLLeg;
            const legPoleR = isVehicleCabin ? new THREE.Vector3(-0.09, 0.58, 0.78) : sitPoleRLeg;
            applyCyclingLimbIK(group, "Left", "UpLeg", "Leg", "Foot", 1, sitTmpC, legPoleL, false);
            applyCyclingLimbIK(group, "Right", "UpLeg", "Leg", "Foot", -1, sitTmpD, legPoleR, false);
            if (sitLToe) {
              group.worldToLocal(sitLFoot.getWorldPosition(sitTmpA));
              sitTmpC.set(sitTmpA.x, floor + 0.03, sitTmpA.z + 0.12);
              rotateBoneToward(group, sitLFoot, sitLToe, group.localToWorld(sitTmpC));
            }
            if (sitRToe) {
              group.worldToLocal(sitRFoot.getWorldPosition(sitTmpB));
              sitTmpD.set(sitTmpB.x, floor + 0.03, sitTmpB.z + 0.12);
              rotateBoneToward(group, sitRFoot, sitRToe, group.localToWorld(sitTmpD));
            }
          }
        }
        if (gestureTimer <= 0 && !selfieHold && !readingPhone && weaponPosture === "none") {
          if (sitLHip && sitLKnee && sitRHip && sitRKnee) {
            group.worldToLocal(sitLHip.getWorldPosition(sitTmpA));
            group.worldToLocal(sitLKnee.getWorldPosition(sitTmpB));
            group.worldToLocal(sitRHip.getWorldPosition(sitTmpC));
            group.worldToLocal(sitRKnee.getWorldPosition(sitTmpD));
            const asym = ((actorSeed % 5) - 2) * 0.012;
            const breathShift = Math.sin(expressionClock * 1.4 + actorSeed) * 0.004;
            sitTmpA.lerp(sitTmpB, 0.60 + asym);
            sitTmpA.x += 0.052;
            sitTmpA.y += 0.124 + breathShift;
            sitTmpC.lerp(sitTmpD, 0.63 - asym);
            sitTmpC.x -= 0.052;
            sitTmpC.y += 0.124 + breathShift;
            applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1, sitTmpA, sitPoleLArm, false);
            applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1, sitTmpC, sitPoleRArm, false);
            group.updateMatrixWorld(true);
            orientActorHand("Left", -0.16, -0.18, 0.97, -0.22, -0.96, -0.18);
            orientActorHand("Right", 0.16, -0.18, 0.97, 0.22, -0.96, -0.18);
            const sitHandRelax = 0.96 + Math.sin(expressionClock * 1.1 + actorSeed) * 0.07;
            poseGrip("Left", "light", sitHandRelax);
            poseGrip("Right", "light", sitHandRelax + 0.05);
          }
        }
      }
      if (readingPhone) readingPhone.visible = sitActionActive && bikeCadence === 0;
      if (readingPhone && sitActionActive && bikeCadence === 0) {
        const hip = mixamoBone(group, "Hips");
        if (hip) {
          group.worldToLocal(hip.getWorldPosition(sitTmpA));
          const phoneY = sitTmpA.y + 0.26, phoneZ = sitTmpA.z + 0.36;
          readingPhone.position.set(0, phoneY, phoneZ);
          readingPhone.rotation.set(0.42, Math.PI, 0);
          // Place both wrists directly beneath & cradling the left/right edges of the tilted iPhone,
          // with supinated palms facing up-inward toward the screen and thumbs poised over the glass!
          applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
            sitTmpB.set(0.058, phoneY - 0.032, phoneZ - 0.016), sitPoleLArm, false);
          applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
            sitTmpC.set(-0.058, phoneY - 0.032, phoneZ - 0.016), sitPoleRArm, false);
          group.updateMatrixWorld(true);
          orientActorHand("Left", -0.58, 0.42, 0.69, -0.45, 0.65, -0.61);
          orientActorHand("Right", 0.58, 0.42, 0.69, 0.45, 0.65, -0.61);
          poseGrip("Left", "pinch");
          poseGrip("Right", "pinch");
          const head = mixamoBone(group, "Head");
          if (head) head.rotation.x += 0.16;
        }
      }
      if (bikeCadence > 0) {
        if (!pedalBase) {
          pedalBase = bikePoseBones.map((bone) => bone?.quaternion.clone() ?? new THREE.Quaternion());
          bikePoseEulers.length = 0;
          pedalBase.forEach((quaternion) => bikePoseEulers.push(new THREE.Euler().setFromQuaternion(quaternion, "XYZ")));
        }
        if (pedalBase) {
          pedalPhase = (pedalPhase + dt * bikeCadence * Math.PI * 2) % (Math.PI * 2);
          bikeAngles.clear();
          // Calibrate torso lean & neck/head counter-pitch so the rider ALWAYS looks
          // straight ahead down the road (0° eye level), with natural bucket-seat backrest
          // recline, breathing, steering head-follow, and pedaling hip rhythm (zero frozen robot!).
          const driver = bikeContacts?.posture === "driver";
          const horseback = bikeVehicleName === "马匹";
          const paraglider = bikeVehicleName === "滑翔伞";
          const bicycle = bikeVehicleName === "自行车" || bikeVehicleName === "电助力自行车";
          const uprightScooter = bikeVehicleName === "电动车" || bikeVehicleName === "踏板摩托";
          const rideBreath = Math.sin(expressionClock * 1.7 + actorSeed) * 0.011;
          const rawSteerTurn = driver && bikeContacts
            ? THREE.MathUtils.clamp((bikeContacts.leftGrip.y - bikeContacts.rightGrip.y) / 0.13, -1, 1)
            : 0;
          smoothDriverSteer = THREE.MathUtils.damp(smoothDriverSteer, rawSteerTurn, 9, dt);
          const pedalSway = !driver && !paraglider && !horseback && bikeCadence > 0.05
            ? Math.sin(pedalPhase) * (bicycle ? 0.034 : 0.014)
            : 0;
          bikeAngles.set("mixamorig:Hips", THREE.MathUtils.degToRad(paraglider ? 2 : driver ? -3 : horseback ? 6 : uprightScooter ? 4 : bicycle ? 14 : 8));
          bikeAngles.set("mixamorig:Spine", THREE.MathUtils.degToRad(paraglider ? -2 : driver ? -2 : horseback ? 14 : uprightScooter ? 11 : bicycle ? 29 : 20) + rideBreath * 0.5);
          bikeAngles.set("mixamorig:Spine1", THREE.MathUtils.degToRad(paraglider ? -1 : driver ? 2 : horseback ? 9 : uprightScooter ? 7 : bicycle ? 17 : 12) + rideBreath);
          bikeAngles.set("mixamorig:Spine2", THREE.MathUtils.degToRad(paraglider ? 1 : driver ? 3 : horseback ? 4 : uprightScooter ? 4 : 6) + rideBreath * 0.8);
          bikeAngles.set("mixamorig:Neck", THREE.MathUtils.degToRad(paraglider ? 1 : driver ? 1 : horseback ? -14 : uprightScooter ? -13 : -22));
          bikeAngles.set("mixamorig:Head", THREE.MathUtils.degToRad(paraglider ? 0 : driver ? 0 : horseback ? -15 : uprightScooter ? -15 : bicycle ? -38 : -24));
          bikePoseBones.forEach((bone, index) => {
            if (!bone) return;
            const base = bikePoseEulers[index]!;
            const bName = bikePoseNames[index]!;
            const x = bikeAngles.get(bName) ?? base.x;
            let y = base.y;
            let z = base.z;
            if (driver) {
              if (bName === "mixamorig:Spine1") y -= smoothDriverSteer * 0.045;
              else if (bName === "mixamorig:Spine2") z -= smoothDriverSteer * 0.032;
              else if (bName === "mixamorig:Neck") y -= smoothDriverSteer * 0.11 + Math.sin(expressionClock * 0.45 + actorSeed) * 0.018;
              else if (bName === "mixamorig:Head") {
                y -= smoothDriverSteer * 0.14 + Math.sin(expressionClock * 0.45 + actorSeed) * 0.022;
                z += smoothDriverSteer * 0.028;
              }
            } else if (pedalSway !== 0) {
              if (bName === "mixamorig:Hips") z += pedalSway;
              else if (bName === "mixamorig:Spine1") z -= pedalSway * 0.75;
              else if (bName === "mixamorig:Spine2") y += pedalSway * 0.65;
            }
            bone.quaternion.setFromEuler(new THREE.Euler(x, y, z, "XYZ"));
          });
          alignSeat?.();
          group.updateMatrixWorld(true);
          const layout = BIKE_POSES[bikeVehicleName as keyof typeof BIKE_POSES] ?? BIKE_POSES["自行车"];
          // The bike marker is the center of the rubber grip. Put the wrist
          // just behind and above it so the palm/fingers wrap around the bar
          // instead of the wrist being driven into the handlebar mesh.
          if (paraglider) {
            // Overhead paraglider / deployed ram-air parachute brake-toggle grip:
            // both hands raised above shoulders gripping the left/right orange brake toggles!
            const togglePole = new THREE.Vector3(0.42, 1.02, -0.18);
            applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1, new THREE.Vector3(0.24, 1.38, 0.14), togglePole, false);
            applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1, new THREE.Vector3(-0.24, 1.38, 0.14), togglePole, false);
            const harnessKneePole = new THREE.Vector3(0.16, 0.56, 0.72);
            applyCyclingLimbIK(group, "Left", "UpLeg", "Leg", "Foot", 1, new THREE.Vector3(0.14, 0.24, 0.36), harnessKneePole, false);
            applyCyclingLimbIK(group, "Right", "UpLeg", "Leg", "Foot", -1, new THREE.Vector3(-0.14, 0.24, 0.36), harnessKneePole, true);
            orientActorHand("Left", -0.25, 0.85, 0.46, -0.88, -0.12, -0.45);
            orientActorHand("Right", 0.25, 0.85, 0.46, 0.88, -0.12, -0.45);
            poseGrip("Left", "wrap");
            poseGrip("Right", "wrap");
          } else if (horseback) {
            // Equestrian rein & stirrup 2-bone IK: lock onto live horse tack contacts when supplied,
            // orient both wrists thumbs-up holding the leather reins, and close fingers in a firm rein wrap!
            const reinPole = new THREE.Vector3(0.42, 0.62, -0.38);
            const leftReinLocal = bikeContacts
              ? group.worldToLocal(bikeContacts.leftGrip.clone())
              : new THREE.Vector3(0.14, 0.88, 0.26);
            const rightReinLocal = bikeContacts
              ? group.worldToLocal(bikeContacts.rightGrip.clone())
              : new THREE.Vector3(-0.14, 0.88, 0.26);
            applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1, leftReinLocal, reinPole, false);
            applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1, rightReinLocal, reinPole, false);
            const stirrupKneePole = new THREE.Vector3(0.36, 0.42, 0.78);
            const leftStirrupLocal = bikeContacts
              ? group.worldToLocal(bikeContacts.leftPedal.clone().add(new THREE.Vector3(0, 0.09, 0)))
              : new THREE.Vector3(0.26, 0.32, 0.06);
            const rightStirrupLocal = bikeContacts
              ? group.worldToLocal(bikeContacts.rightPedal.clone().add(new THREE.Vector3(0, 0.09, 0)))
              : new THREE.Vector3(-0.26, 0.32, 0.06);
            applyCyclingLimbIK(group, "Left", "UpLeg", "Leg", "Foot", 1, leftStirrupLocal, stirrupKneePole, false);
            applyCyclingLimbIK(group, "Right", "UpLeg", "Leg", "Foot", -1, rightStirrupLocal, stirrupKneePole, true);
            orientActorHand("Left", -0.34, 0.06, 0.94, -0.94, -0.08, -0.34);
            orientActorHand("Right", 0.34, 0.06, 0.94, 0.94, -0.08, -0.34);
            poseGrip("Left", "wrap");
            poseGrip("Right", "wrap");
          } else {
            if (bikeContacts) {
              // Anatomical Seat-Rail Reach Fitter: guarantee that on EVERY vehicle model (cars, supercars,
              // vans, trucks, 46cm flat-wheel buses, tractors, bikes) and EVERY character variant/height,
              // the shoulders sit close enough to the steering wheel / handlebar for both wrists to reach
              // with a natural ~22° elbow bend (zero arms locked short in mid-air behind the rim!).
              const lArmB = mixamoBone(group, "LeftArm");
              const lForeB = mixamoBone(group, "LeftForeArm");
              const lHandB = mixamoBone(group, "LeftHand");
              const rArmB = mixamoBone(group, "RightArm");
              const rForeB = mixamoBone(group, "RightForeArm");
              const rHandB = mixamoBone(group, "RightHand");
              if (lArmB && lForeB && lHandB && rArmB && rForeB && rHandB) {
                const shL = lArmB.getWorldPosition(new THREE.Vector3());
                const elL = lForeB.getWorldPosition(new THREE.Vector3());
                const wrL = lHandB.getWorldPosition(new THREE.Vector3());
                const shR = rArmB.getWorldPosition(new THREE.Vector3());
                const maxArm = Math.min(
                  shL.distanceTo(elL) + elL.distanceTo(wrL),
                  shR.distanceTo(rForeB.getWorldPosition(new THREE.Vector3())) +
                    rForeB.getWorldPosition(new THREE.Vector3()).distanceTo(rHandB.getWorldPosition(new THREE.Vector3())),
                );
                const palmWorld = getHandRig(group).Left
                  ? wrL.distanceTo(mixamoBone(group, "LeftHandMiddle1")!.getWorldPosition(new THREE.Vector3()))
                  : 0.055;
                const fwdDir = (bikeContacts.wheelNormal ? bikeContacts.wheelNormal.clone().negate() : bikeContacts.rearward.clone().negate()).normalize();
                const tanL = (bikeContacts.leftGripUp ?? new THREE.Vector3(0, 1, 0)).clone().normalize();
                const tanR = (bikeContacts.rightGripUp ?? new THREE.Vector3(0, 1, 0)).clone().normalize();
                const estWristL = bikeContacts.leftGrip.clone()
                  .addScaledVector(fwdDir, -palmWorld * 0.78)
                  .addScaledVector(tanL, driver ? -palmWorld * 0.52 : 0);
                const estWristR = bikeContacts.rightGrip.clone()
                  .addScaledVector(fwdDir, -palmWorld * 0.78)
                  .addScaledVector(tanR, driver ? -palmWorld * 0.52 : 0);
                const worstDist = Math.max(shL.distanceTo(estWristL), shR.distanceTo(estWristR));
                const safeReach = maxArm * 0.91;
                if (worstDist > safeReach && maxArm > 0.12) {
                  const slideWorld = Math.min(0.16, (worstDist - safeReach) + 0.014);
                  const shMid = shL.clone().add(shR).multiplyScalar(0.5);
                  const wrMid = estWristL.clone().add(estWristR).multiplyScalar(0.5);
                  const slideDir = wrMid.sub(shMid);
                  // Keep seat-rail adjustment primarily horizontal along the cushion (+ small vertical cushion settle, never lifting through roof!)
                  slideDir.y = THREE.MathUtils.clamp(slideDir.y, -0.06, 0.02);
                  if (slideDir.lengthSq() > 1e-6) {
                    slideDir.normalize().multiplyScalar(slideWorld);
                    if (group.parent) {
                      const curWorld = group.getWorldPosition(new THREE.Vector3()).add(slideDir);
                      group.position.copy(group.parent.worldToLocal(curWorld));
                    } else {
                      group.position.add(slideDir);
                    }
                    group.updateMatrixWorld(true);
                  }
                }
              }
              const isDozer = bikeVehicleName === "推土机";
              bindRideHand(group, "Left", bikeContacts.leftGrip, bikeContacts.rearward, driver, isDozer, bikeContacts.leftGripUp, "auto", bikeContacts.wheelNormal);
              bindRideHand(group, "Right", bikeContacts.rightGrip, bikeContacts.rearward, driver, isDozer, bikeContacts.rightGripUp, "auto", bikeContacts.wheelNormal);
            } else {
              applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
                bikePointInActorSpace(group, layout.grips[0], layout.scale), new THREE.Vector3(0.42, 0.76, 0.38));
              applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
                bikePointInActorSpace(group, layout.grips[1], layout.scale), new THREE.Vector3(0.42, 0.76, 0.38));
              orientActorHand("Left", 0, 0.52, 0.85, 0, -0.85, 0.52);
              orientActorHand("Right", 0, 0.52, 0.85, 0, -0.85, 0.52);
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
            const kneePole = bikeVehicleName === "推土机"
              ? new THREE.Vector3(0.16, 0.48, 0.71)
              : driver
                ? new THREE.Vector3(0.08, 0.54, 0.78)
                : uprightScooter
                  ? new THREE.Vector3(0.13, 0.56, 0.72)
                  : new THREE.Vector3(0.32, 0.48, 0.65);
            applyCyclingLimbIK(group, "Left", "UpLeg", "Leg", "Foot", 1,
              footTarget("leftPedal", 1, pedalPhase - 0.52), kneePole);
            applyCyclingLimbIK(group, "Right", "UpLeg", "Leg", "Foot", -1,
              footTarget("rightPedal", -1, pedalPhase + Math.PI - 0.52), kneePole);
          }
          if (!bikeContacts) {
            poseGrip("Left");
            poseGrip("Right");
          }
        }
      }
      if (dodgeRollTimer > 0) {
        dodgeRollTimer = Math.max(0, dodgeRollTimer - dt);
        const rollDur = 0.56;
        const p = THREE.MathUtils.clamp(1 - dodgeRollTimer / rollDur, 0, 1);
        // Smooth 360° athletic forward somersault tuck around hip pivot (0 -> 2π)
        const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        model.rotation.x = ease * Math.PI * 2;
        model.position.y = modelBaseY + Math.sin(p * Math.PI) * 0.38;
      } else if (Math.abs(model.rotation.x) > 1e-4 && !collapsedActive && !lyingDown) {
        model.rotation.x = 0;
      }
      if (weaponActionTimer > 0) weaponActionTimer = Math.max(0, weaponActionTimer - dt);
      if (weaponReloading) {
        weaponReloadPhase = Math.min(1, weaponReloadPhase + dt / 1.02);
      } else if (weaponReloadPhase > 0) {
        weaponReloadPhase = Math.max(0, weaponReloadPhase - dt * 6);
      }
      // Smooth turn banking + organic idle chest breathing so locomotion & standing never look rigid
      breathClock += dt * (current === "run" ? 4.4 : current === "walk" ? 2.6 : 1.55);
      let yawDelta = group.rotation.y - prevFacingRad;
      while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
      while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
      prevFacingRad = group.rotation.y;
      const targetBank = (current === "run" || current === "walk") && !alignSeat && bikeCadence === 0
        ? THREE.MathUtils.clamp((yawDelta / Math.max(dt, 0.008)) * (current === "run" ? 0.032 : 0.016), -0.11, 0.11)
        : 0;
      smoothTurnBank += (targetBank - smoothTurnBank) * Math.min(1, dt * 8.5);
      if (!alignSeat && bikeCadence === 0 && !lyingDown && sportsPoseMode === "none") {
        const s1 = mixamoBone(group, "Spine1");
        const s2 = mixamoBone(group, "Spine2");
        const breath = Math.sin(breathClock) * (current === "idle" ? 0.015 : 0.009);
        if (s1) {
          s1.rotation.z += smoothTurnBank * 0.55;
          s1.rotation.x += breath * 0.55;
        }
        if (s2) {
          s2.rotation.z += smoothTurnBank * 0.45;
          s2.rotation.x += breath * 0.45;
        }
      }
      // Physical head-clearance ducking / crouch posture (0 = upright, 0.5 = low-ceiling duck, 1.0 = deep crouch)
      currentDuckAmount += (targetDuckAmount - currentDuckAmount) * Math.min(1, dt * 10);
      currentSlopeDeg += (targetSlopeDeg - currentSlopeDeg) * Math.min(1, dt * 8);
      if (currentSlopeDeg > 12 && current !== "sit" && !alignSeat && bikeCadence === 0) {
        const slopeT = THREE.MathUtils.clamp((currentSlopeDeg - 12) / 36, 0, 1);
        const scrambleT = THREE.MathUtils.clamp((currentSlopeDeg - 32) / 18, 0, 1);
        const moving = current === "walk" || current === "run";
        if (moving) climbCyclePhase += dt * (4.2 + scrambleT * 2.2);
        const s1 = mixamoBone(group, "Spine1");
        const s2 = mixamoBone(group, "Spine2");
        const nk = mixamoBone(group, "Neck");
        const hd = mixamoBone(group, "Head");
        if (s1) s1.rotation.x += 0.24 * slopeT;
        if (s2) s2.rotation.x += 0.22 * slopeT;
        if (nk) nk.rotation.x -= 0.14 * slopeT;
        if (hd) hd.rotation.x -= 0.14 * slopeT;
        if (scrambleT > 0.05 && weaponPosture === "none") {
          const lArm = mixamoBone(group, "LeftArm");
          const rArm = mixamoBone(group, "RightArm");
          const lFore = mixamoBone(group, "LeftForeArm");
          const rFore = mixamoBone(group, "RightForeArm");
          const reachL = moving ? Math.sin(climbCyclePhase) : 0.4;
          const reachR = moving ? Math.sin(climbCyclePhase + Math.PI) : -0.2;
          if (lArm) lArm.rotation.x -= (0.95 + reachL * 0.42) * scrambleT;
          if (rArm) rArm.rotation.x -= (0.95 + reachR * 0.42) * scrambleT;
          if (lFore) lFore.rotation.x -= (0.55 - reachL * 0.25) * scrambleT;
          if (rFore) rFore.rotation.x -= (0.55 - reachR * 0.25) * scrambleT;
        }
      }
      if (currentDuckAmount > 0.01 && !targetProne && currentProneBlend < 0.05) {
        const d = currentDuckAmount;
        if (current !== "sit") {
          // True biomechanical athletic / tactical crouch & stealth crouch-walk (PUBG / GTA 6 standard):
          // Staggered lead-foot base, distributed lumbar-thoracic counterbalance lean, exact 0.0mm sole ground-lock,
          // dedicated stealth crouch-walk foot-lift cycle, and forward-balanced forearms with collinear wrists!
          const crouchWalk = current === "walk" || current === "run";
          crouchWalkBlend += ((crouchWalk ? 1 : 0) - crouchWalkBlend) * Math.min(1, dt * 8);
          if (crouchWalk) proneCrawlPhase += dt * 5.8;
          const crouchSin = Math.sin(proneCrawlPhase);
          const crouchCos = Math.cos(proneCrawlPhase);
          const crouchBreath = Math.sin(expressionClock * 1.9 + actorSeed) * 0.012 * d;

          // 1. Sample current animated foot X/Z before lowering pelvis, while anchoring ground Y to invariant bindSoleRefY!
          group.updateMatrixWorld(true);
          const lFoot = mixamoBone(group, "LeftFoot");
          const rFoot = mixamoBone(group, "RightFoot");
          const lToe = mixamoBone(group, "LeftToeBase");
          const rToe = mixamoBone(group, "RightToeBase");
          const lf0 = lFoot ? group.worldToLocal(lFoot.getWorldPosition(new THREE.Vector3())) : null;
          const rf0 = rFoot ? group.worldToLocal(rFoot.getWorldPosition(new THREE.Vector3())) : null;
          const standingSoleRefY = bindSoleRefY;
          const baseAnkleY = bindAnkleRefY;
          const lFootDropY = bindLFootDropY;
          const rFootDropY = bindRFootDropY;

          // 2. Low center-of-gravity pelvis drop (~0.35m) + subtle stealth stride vertical bob
          const strideBob = crouchWalkBlend * Math.abs(crouchSin) * 0.020;
          const hipDrop = (THREE.MathUtils.lerp(0.35, 0.30, crouchWalkBlend) - strideBob) * d * identityScale;
          model.position.y -= hipDrop;

          const hipsC = mixamoBone(group, "Hips");
          const spine0 = mixamoBone(group, "Spine");
          const spine1 = mixamoBone(group, "Spine1");
          const spine2 = mixamoBone(group, "Spine2");
          const neck = mixamoBone(group, "Neck");
          const headBone = mixamoBone(group, "Head");
          const torsoLean = THREE.MathUtils.lerp(0.32, 0.38, crouchWalkBlend);
          if (hipsC && crouchWalkBlend > 0.05) {
            hipsC.rotation.y += crouchSin * 0.07 * crouchWalkBlend * d;
            hipsC.rotation.z += crouchCos * 0.035 * crouchWalkBlend * d;
          }
          if (spine0) spine0.rotation.x += torsoLean * 0.28 * d;
          if (spine1) {
            spine1.rotation.x += torsoLean * 0.40 * d + crouchBreath;
            if (weaponPosture === "none") {
              spine1.rotation.y += THREE.MathUtils.lerp(0.11, -crouchSin * 0.08, crouchWalkBlend) * d;
            }
          }
          if (spine2) spine2.rotation.x += torsoLean * 0.32 * d + crouchBreath * 0.6;
          if (neck) {
            neck.rotation.x -= torsoLean * 0.50 * d;
            if (weaponPosture === "none") neck.rotation.y -= 0.05 * (1 - crouchWalkBlend) * d;
          }
          if (headBone) {
            headBone.rotation.x -= torsoLean * 0.44 * d;
            if (weaponPosture === "none") headBone.rotation.y -= 0.06 * (1 - crouchWalkBlend) * d;
          }

          group.updateMatrixWorld(true);
          if (lf0 && rf0 && lFoot && rFoot) {
            // Staggered athletic crouch stance when stationary; dedicated low-clearance stealth stride when moving
            const idleLX = 0.155 * identityScale;
            const idleRX = -0.155 * identityScale;
            const idleLZ = 0.22 * identityScale;
            const idleRZ = -0.16 * identityScale;
            const walkLX = 0.135 * identityScale;
            const walkRX = -0.135 * identityScale;
            const walkLZ = crouchSin * 0.22 * identityScale;
            const walkRZ = -crouchSin * 0.22 * identityScale;
            const walkLY = baseAnkleY + Math.max(0, crouchCos) * 0.068 * identityScale;
            const walkRY = baseAnkleY + Math.max(0, -crouchCos) * 0.068 * identityScale;

            const lFootTarget = new THREE.Vector3(
              THREE.MathUtils.lerp(lf0.x, THREE.MathUtils.lerp(idleLX, walkLX, crouchWalkBlend), d),
              THREE.MathUtils.lerp(lf0.y, THREE.MathUtils.lerp(baseAnkleY, walkLY, crouchWalkBlend), d),
              THREE.MathUtils.lerp(lf0.z, THREE.MathUtils.lerp(idleLZ, walkLZ, crouchWalkBlend), d),
            );
            const rFootTarget = new THREE.Vector3(
              THREE.MathUtils.lerp(rf0.x, THREE.MathUtils.lerp(idleRX, walkRX, crouchWalkBlend), d),
              THREE.MathUtils.lerp(rf0.y, THREE.MathUtils.lerp(baseAnkleY + 0.012, walkRY, crouchWalkBlend), d),
              THREE.MathUtils.lerp(rf0.z, THREE.MathUtils.lerp(idleRZ, walkRZ, crouchWalkBlend), d),
            );
            applyCyclingLimbIK(group, "Left", "UpLeg", "Leg", "Foot", 1, lFootTarget, new THREE.Vector3(0.20, 0.54, 0.86));
            applyCyclingLimbIK(group, "Right", "UpLeg", "Leg", "Foot", -1, rFootTarget, new THREE.Vector3(-0.21, 0.50, 0.76));

            // Level both shoes parallel to ground (with slight natural toe-down flex on the trailing/lifted stealth foot)
            group.updateMatrixWorld(true);
            if (lToe) {
              const lfNow = group.worldToLocal(lFoot.getWorldPosition(new THREE.Vector3()));
              const flatL = group.localToWorld(new THREE.Vector3(lfNow.x + 0.015, lfNow.y + lFootDropY, lfNow.z + 0.14));
              rotateBoneToward(group, lFoot, lToe, flatL);
            }
            if (rToe) {
              const rfNow = group.worldToLocal(rFoot.getWorldPosition(new THREE.Vector3()));
              const flatR = group.localToWorld(new THREE.Vector3(rfNow.x - 0.015, rfNow.y + rFootDropY, rfNow.z + 0.14));
              rotateBoneToward(group, rFoot, rToe, flatR);
            }
            // Exact ground-lock: plant the supporting sole flush at standingSoleRefY (0.0mm float/sink!)
            group.updateMatrixWorld(true);
            const currentSoleRefY = lToe && rToe
              ? Math.min(
                  group.worldToLocal(lToe.getWorldPosition(new THREE.Vector3())).y,
                  group.worldToLocal(rToe.getWorldPosition(new THREE.Vector3())).y,
                )
              : Math.min(
                  group.worldToLocal(lFoot.getWorldPosition(new THREE.Vector3())).y,
                  group.worldToLocal(rFoot.getWorldPosition(new THREE.Vector3())).y,
                );
            const groundErr = currentSoleRefY - standingSoleRefY;
            if (Math.abs(groundErr) > 0.002) {
              model.position.y -= THREE.MathUtils.clamp(groundErr, -0.45, 0.45);
              group.updateMatrixWorld(true);
            }
          }
          // 3. Unarmed athletic crouch arms & hands: forearms balanced forward near upper thighs/knees
          // with wrists aligned cleanly to forearms and soft curved resting fingers (zero sideways penguin flippers!)
          if (weaponPosture === "none" && gestureTimer <= 0 && !selfieHold && !umbrellaActive) {
            group.updateMatrixWorld(true);
            const hipsBone = mixamoBone(group, "Hips");
            const hipPos = hipsBone ? group.worldToLocal(hipsBone.getWorldPosition(new THREE.Vector3())) : new THREE.Vector3(0, 0.60, 0);
            const armSwing = crouchWalkBlend * (-crouchSin * 0.11);
            const lHandTarget = new THREE.Vector3(0.16 * identityScale, hipPos.y + 0.02 + crouchBreath, 0.24 * identityScale + armSwing);
            const rHandTarget = new THREE.Vector3(-0.17 * identityScale, hipPos.y - 0.01 + crouchBreath, 0.18 * identityScale - armSwing);
            applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1, lHandTarget, new THREE.Vector3(0.29, hipPos.y + 0.15, -0.10));
            applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1, rHandTarget, new THREE.Vector3(-0.29, hipPos.y + 0.15, -0.10));
            group.updateMatrixWorld(true);
            // Align both wrists directly along their live solved forearm directions so wrist angle is <10° (zero bent wrists!)
            for (const side of ["Left", "Right"] as const) {
              const s = side === "Left" ? 1 : -1;
              const foreB = mixamoBone(group, `${side}ForeArm`);
              const handB = mixamoBone(group, `${side}Hand`);
              if (foreB && handB) {
                const fLocal = group.worldToLocal(foreB.getWorldPosition(new THREE.Vector3()));
                const hLocal = group.worldToLocal(handB.getWorldPosition(new THREE.Vector3()));
                const dir = hLocal.sub(fLocal).normalize();
                orientActorHand(side, dir.x, dir.y, dir.z, -0.82 * s, -0.50, -0.26);
              }
            }
            poseGrip("Left", "light", 1.38);
            poseGrip("Right", "light", 1.42);
          }
        } else {
          // Seated duck (e.g. tall avatar clearing Ferris cabin roof)
          const spine1 = mixamoBone(group, "Spine1");
          const spine2 = mixamoBone(group, "Spine2");
          const neck = mixamoBone(group, "Neck");
          if (spine1) spine1.rotation.x += 0.22 * d;
          if (spine2) spine2.rotation.x += 0.24 * d;
          if (neck) neck.rotation.x += 0.14 * d;
        }
      } else {
        crouchWalkBlend = 0;
      }
      // Pelvis-centered biomechanical Prone & Military Low Army-Crawl (Z key):
      // Pivots around the belly/pelvis (z=0 on capsule, Hips at y~0.14m on ground, chest propped on elbows at y~0.24m),
      // alternating hand lift-reach-pull + opposite frog-leg knee drive, and wide sniper V-brace when armed!
      currentProneBlend += ((targetProne && current !== "sit" ? 1 : 0) - currentProneBlend) * Math.min(1, dt * 10);
      if (currentProneBlend > 0.01) {
        const pb = currentProneBlend;
        const crawling = current === "walk" || current === "run";
        if (crawling) proneCrawlPhase += dt * 4.8;
        const crawlSin = crawling ? Math.sin(proneCrawlPhase) : 0;
        const crawlCos = crawling ? Math.cos(proneCrawlPhase) : 0;
        const proneBreath = Math.sin(expressionClock * 1.65 + actorSeed) * 0.005 * pb;

        const proneArmed =
          weaponPosture === "pistol" ||
          weaponPosture === "rifle" ||
          weaponPosture === "rifle_ak" ||
          weaponPosture === "shotgun" ||
          weaponPosture === "sniper" ||
          weaponPosture === "rpg" ||
          weaponPosture === "minigun";
        model.rotation.x = pb * (proneArmed ? 1.45 : 1.39);
        model.rotation.z = crawling ? crawlSin * 0.10 * pb : 0;
        model.position.y = THREE.MathUtils.lerp(modelBaseY, (proneArmed ? -0.095 : -0.045) * identityScale, pb) + proneBreath;
        model.position.z = THREE.MathUtils.lerp(0, (proneArmed ? -0.94 : -0.92) * identityScale, pb);

        const sp1 = mixamoBone(group, "Spine1");
        const sp2 = mixamoBone(group, "Spine2");
        const nk = mixamoBone(group, "Neck");
        const hd = mixamoBone(group, "Head");
        // Smooth thoracic + cervical arch so head & eyes look naturally forward along the horizon (never face-planted!)
        if (sp1) sp1.rotation.x -= (proneArmed ? 0.08 : 0.14) * pb;
        if (sp2) sp2.rotation.x -= (proneArmed ? 0.10 : 0.16) * pb;
        if (nk) nk.rotation.x -= (proneArmed ? 0.42 : 0.52) * pb;
        if (hd) hd.rotation.x -= (proneArmed ? 0.38 : 0.46) * pb;

        if (pb > 0.35) {
          group.updateMatrixWorld(true);
          // Anchor prone pelvis cleanly onto the pavement (Hips joint center at y ~ 0.108m -> front of jeans/belt touches y = 0.01m!)
          const hipsProne = mixamoBone(group, "Hips");
          if (hipsProne) {
            const liveHipsY = group.worldToLocal(hipsProne.getWorldPosition(new THREE.Vector3())).y;
            const targetHipsY = 0.108 * identityScale;
            if (liveHipsY > targetHipsY + 0.005) {
              model.position.y -= (liveHipsY - targetHipsY) * pb;
              group.updateMatrixWorld(true);
            }
          }
          // 1. Forearm-propped ground hands when unarmed (advancing hand lifts 4cm during reach, plants flat at 3.8cm on pull!)
          if (weaponPosture === "none") {
            const lArm = mixamoBone(group, "LeftArm");
            const rArm = mixamoBone(group, "RightArm");
            if (lArm && rArm) {
              const ls = group.worldToLocal(lArm.getWorldPosition(new THREE.Vector3()));
              const rs = group.worldToLocal(rArm.getWorldPosition(new THREE.Vector3()));
              const reachL = crawlSin * 0.20;
              const reachR = -crawlSin * 0.20;
              const liftL = crawling ? Math.max(0, crawlCos) * 0.042 : 0;
              const liftR = crawling ? Math.max(0, -crawlCos) * 0.042 : 0;
              const lCrawlTarget = new THREE.Vector3(ls.x + 0.06, 0.040 + liftL, ls.z + 0.28 + reachL);
              const rCrawlTarget = new THREE.Vector3(rs.x - 0.06, 0.040 + liftR, rs.z + 0.28 + reachR);
              applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1, lCrawlTarget, new THREE.Vector3(ls.x + 0.26, 0.055, ls.z + 0.04));
              applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1, rCrawlTarget, new THREE.Vector3(rs.x - 0.26, 0.055, rs.z + 0.04));
              group.updateMatrixWorld(true);
              orientActorHand("Left", -0.10, 0, 0.99, 0, -1, 0);
              orientActorHand("Right", 0.10, 0, 0.99, 0, -1, 0);
              poseGrip("Left", "flat", 1.15);
              poseGrip("Right", "flat", 1.15);
            }
          }
          // 2. Grounded prone legs: tactical V-splay when armed for recoil stability; alternating knee push-off when crawling!
          const lHip = mixamoBone(group, "LeftUpLeg");
          const rHip = mixamoBone(group, "RightUpLeg");
          if (lHip && rHip) {
            const lh = group.worldToLocal(lHip.getWorldPosition(new THREE.Vector3()));
            const rh = group.worldToLocal(rHip.getWorldPosition(new THREE.Vector3()));
            const bendL = crawling ? Math.max(0, -crawlSin) : 0;
            const bendR = crawling ? Math.max(0, crawlSin) : 0;
            const legSpread = weaponPosture !== "none" ? 0.12 : 0.05;
            const legExt = 0.88 * identityScale;
            const lFootCrawl = new THREE.Vector3(lh.x + legSpread + bendL * 0.14, 0.065 + bendL * 0.03, lh.z - legExt + bendL * 0.34);
            const rFootCrawl = new THREE.Vector3(rh.x - legSpread - bendR * 0.14, 0.065 + bendR * 0.03, rh.z - legExt + bendR * 0.34);
            applyCyclingLimbIK(group, "Left", "UpLeg", "Leg", "Foot", 1, lFootCrawl, new THREE.Vector3(lh.x + 0.16 + bendL * 0.28, 0.075, lh.z - 0.40));
            applyCyclingLimbIK(group, "Right", "UpLeg", "Leg", "Foot", -1, rFootCrawl, new THREE.Vector3(rh.x - 0.16 - bendR * 0.28, 0.075, rh.z - 0.40));
            const lFootBone = mixamoBone(group, "LeftFoot");
            const rFootBone = mixamoBone(group, "RightFoot");
            const lToeBone = mixamoBone(group, "LeftToeBase");
            const rToeBone = mixamoBone(group, "RightToeBase");
            group.updateMatrixWorld(true);
            if (lFootBone && lToeBone) {
              const lfNow = group.worldToLocal(lFootBone.getWorldPosition(new THREE.Vector3()));
              rotateBoneToward(group, lFootBone, lToeBone, group.localToWorld(new THREE.Vector3(lfNow.x + 0.07, 0.025, lfNow.z - 0.13)));
            }
            if (rFootBone && rToeBone) {
              const rfNow = group.worldToLocal(rFootBone.getWorldPosition(new THREE.Vector3()));
              rotateBoneToward(group, rFootBone, rToeBone, group.localToWorld(new THREE.Vector3(rfNow.x - 0.07, 0.025, rfNow.z - 0.13)));
            }
          }
        }
      } else if (dodgeRollTimer <= 0) {
        model.rotation.x = 0;
        model.rotation.z = 0;
      }
      // Procedural swimming stroke skeleton animation (replaces running leg/arm clip in water!)
      if (swimPoseMode !== "none") {
        const strokeFreq = scubaGearActive ? 1.4 + scubaEffort * 5.2 + (scubaBoosting ? 1.6 : 0) : swimPoseMode === "freestyle" ? 5.6 : swimPoseMode === "breaststroke" ? 3.8 : swimPoseMode === "backstroke" ? 4.8 : 2.6;
        swimPhase = (swimPhase + dt * strokeFreq) % (Math.PI * 2);
        const s = Math.sin(swimPhase);
        const c = Math.cos(swimPhase);
        const lArm = mixamoBone(group, "LeftArm");
        const rArm = mixamoBone(group, "RightArm");
        const lFore = mixamoBone(group, "LeftForeArm");
        const rFore = mixamoBone(group, "RightForeArm");
        const lUpLeg = mixamoBone(group, "LeftUpLeg");
        const rUpLeg = mixamoBone(group, "RightUpLeg");
        const lLeg = mixamoBone(group, "LeftLeg");
        const rLeg = mixamoBone(group, "RightLeg");
        const neckBone = mixamoBone(group, "Neck");
        const headBone = mixamoBone(group, "Head");
        if (scubaGearActive) {
          // Solve in actor space. The GLB leg axes are authored differently across rigs.
          const ankleSwing = 0.055 + scubaEffort * (scubaBoosting ? 0.17 : 0.12);
          for (const side of ["Left", "Right"] as const) {
            const sign = side === "Left" ? 1 : -1;
            const hip = side === "Left" ? lUpLeg : rUpLeg;
            const knee = side === "Left" ? lLeg : rLeg;
            const ankle = mixamoBone(group, `${side}Foot`);
            const toe = mixamoBone(group, `${side}ToeBase`);
            if (!hip || !knee || !ankle || !toe) continue;
            group.worldToLocal(hip.getWorldPosition(scubaHip));
            group.worldToLocal(knee.getWorldPosition(scubaKnee));
            group.worldToLocal(ankle.getWorldPosition(scubaAnkle));
            const reach = scubaHip.distanceTo(scubaKnee) + scubaKnee.distanceTo(scubaAnkle);
            const kick = sign * s * ankleSwing * (1 + sign * scubaStrafe * 0.28);
            scubaAnkle.set(
              scubaHip.x + sign * (0.025 + Math.max(0, sign * scubaStrafe) * 0.055),
              scubaHip.y - reach * (scubaBoosting ? 0.98 : 0.95),
              scubaHip.z - 0.02 + kick,
            );
            scubaKnee.set(scubaHip.x + sign * 0.04, scubaHip.y - 0.16, scubaHip.z + 0.32);
            applyCyclingLimbIK(group, side, "UpLeg", "Leg", "Foot", sign, scubaAnkle, scubaKnee);
            group.worldToLocal(ankle.getWorldPosition(scubaAnkle));
            scubaToe.copy(scubaAnkle).add(scubaKnee.set(sign * 0.015, -0.25, kick * 0.45 + 0.045));
            rotateBoneToward(group, ankle, toe, group.localToWorld(scubaToe));
          }
        } else if (swimPoseMode === "tread") {
          // Upright chest-deep treading water: gentle sculling arms & slow flutter kick
          if (lArm) { lArm.rotation.x = 0.25 + s * 0.22; lArm.rotation.z = 0.55 + c * 0.18; }
          if (rArm) { rArm.rotation.x = 0.25 - s * 0.22; rArm.rotation.z = -0.55 - c * 0.18; }
          if (lFore) lFore.rotation.x = -0.55;
          if (rFore) rFore.rotation.x = -0.55;
          if (lUpLeg) lUpLeg.rotation.x = s * 0.22;
          if (rUpLeg) rUpLeg.rotation.x = -s * 0.22;
          if (lLeg) lLeg.rotation.x = 0.28 + Math.max(0, -s) * 0.25;
          if (rLeg) rLeg.rotation.x = 0.28 + Math.max(0, s) * 0.25;
        } else if (swimPoseMode === "breaststroke") {
          // Synchronized breaststroke forward reach & wide sweep + frog kick
          const sweep = (s + 1) * 0.5;
          if (lArm) { lArm.rotation.x = -1.65 + sweep * 0.95; lArm.rotation.z = 0.25 + Math.max(0, c) * 0.85; }
          if (rArm) { rArm.rotation.x = -1.65 + sweep * 0.95; rArm.rotation.z = -0.25 - Math.max(0, c) * 0.85; }
          if (lFore) lFore.rotation.x = -0.45 - Math.max(0, c) * 0.45;
          if (rFore) rFore.rotation.x = -0.45 - Math.max(0, c) * 0.45;
          const frog = Math.max(0, -s);
          if (lUpLeg) { lUpLeg.rotation.x = -0.15 - frog * 0.55; lUpLeg.rotation.z = 0.08 + frog * 0.32; }
          if (rUpLeg) { rUpLeg.rotation.x = -0.15 - frog * 0.55; rUpLeg.rotation.z = -0.08 - frog * 0.32; }
          if (lLeg) lLeg.rotation.x = 0.14 + frog * 0.95;
          if (rLeg) rLeg.rotation.x = 0.14 + frog * 0.95;
          if (neckBone) neckBone.rotation.x = -0.45;
          if (headBone) headBone.rotation.x = -0.35;
        } else {
          // Freestyle & Backstroke: alternating full overhead windmill arms + straight flutter kick!
          const dir = swimPoseMode === "backstroke" ? -1 : 1;
          if (lArm) { lArm.rotation.x = -1.45 * dir + s * 1.18; lArm.rotation.z = 0.22 + Math.max(0, c) * 0.35; }
          if (rArm) { rArm.rotation.x = -1.45 * dir - s * 1.18; rArm.rotation.z = -0.22 - Math.max(0, -c) * 0.35; }
          if (lFore) lFore.rotation.x = -0.35 * dir;
          if (rFore) rFore.rotation.x = -0.35 * dir;
          const kick = Math.sin(swimPhase * 2.0);
          if (lUpLeg) { lUpLeg.rotation.x = kick * 0.26; lUpLeg.rotation.z = 0.04; }
          if (rUpLeg) { rUpLeg.rotation.x = -kick * 0.26; rUpLeg.rotation.z = -0.04; }
          if (lLeg) lLeg.rotation.x = 0.14 + Math.max(0, -kick) * 0.18;
          if (rLeg) rLeg.rotation.x = 0.14 + Math.max(0, kick) * 0.18;
          if (neckBone) neckBone.rotation.x = swimPoseMode === "backstroke" ? 0.22 : -0.42;
          if (headBone) headBone.rotation.x = swimPoseMode === "backstroke" ? 0.18 : -0.32;
        }
        // Hydrodynamic cupped flat-paddle fingers during all swimming & diving strokes
        poseGrip("Left", "flat");
        poseGrip("Right", "flat");
      }
      // Procedural basketball dribbling / overhead jump-shot / slam-dunk arm pose
      if (sportsPoseMode !== "none") {
        sportsPhase = (sportsPhase + dt * 6.2) % (Math.PI * 2);
        const lArm = mixamoBone(group, "LeftArm");
        const rArm = mixamoBone(group, "RightArm");
        const spineBone = mixamoBone(group, "Spine");
        const neckBone = mixamoBone(group, "Neck");
        const t = THREE.MathUtils.clamp(sportsActionT, 0, 1);
        if (sportsPoseMode === "bball_dribble") {
          // Real one-handed athletic basketball dribble:
          // - Right hand ONLY pumps over the bouncing ball (synced 1:1 with ball bounce via sportsActionT)
          // - Left arm held up bent ~95° at chest/rib level as a steady protective guard arm (护球手)
          let rigScaleY = 1.0;
          if (rArm) {
            group.updateMatrixWorld(true);
            const shLocal = group.worldToLocal(rArm.getWorldPosition(_spPole));
            rigScaleY = THREE.MathUtils.clamp(shLocal.y / 1.44, 0.78, 1.18);
          }
          const pump = sportsActionT > 0 ? THREE.MathUtils.clamp(sportsActionT, 0, 1) : Math.abs(Math.sin(sportsPhase));
          if (spineBone) {
            spineBone.rotation.x += 0.14;
            spineBone.rotation.y += 0.10;
          }
          applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
            _spTarget.set(-0.28, (0.94 + pump * 0.16) * rigScaleY, 0.28),
            _spPole.set(-0.46, 1.20 * rigScaleY, -0.16));
          applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
            _spTarget.set(0.32, 1.22 * rigScaleY, 0.24),
            _spPole.set(0.58, 1.14 * rigScaleY, -0.06));
          orientActorHand("Right", 0.08, -0.22, 0.97, 0.05, -0.97, -0.22);
          orientActorHand("Left", -0.55, 0.12, 0.82, -0.25, -0.28, 0.92);
        } else if (sportsPoseMode === "bball_shoot") {
          // Real 3-phase jump shot: gather at forehead (0..0.28) -> jump & extend overhead release (0.28..0.68) -> follow-through (0.68..1)
          const jumpArc = Math.sin(t * Math.PI);
          model.position.y += jumpArc * 0.48;
          if (spineBone) spineBone.rotation.x += 0.12 * (1 - jumpArc) - 0.06 * jumpArc;
          if (neckBone) neckBone.rotation.x -= 0.24 * jumpArc;
          const releaseP = THREE.MathUtils.smoothstep(t, 0.22, 0.62);
          const rx = THREE.MathUtils.lerp(-0.10, -0.08, releaseP);
          const ry = THREE.MathUtils.lerp(1.52, 2.08, releaseP);
          const rz = THREE.MathUtils.lerp(0.28, 0.38, releaseP);
          applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
            _spTarget.set(rx, ry, rz), _spPole.set(-0.28, 1.38, 0.28));
          applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
            _spTarget.set(0.14, THREE.MathUtils.lerp(1.48, 1.88, releaseP), 0.30), _spPole.set(0.32, 1.32, 0.22));
          // Gather with palm under ball -> classic gooseneck downward wrist snap on release!
          const flick = THREE.MathUtils.smoothstep(t, 0.40, 0.72);
          orientActorHand(
            "Right",
            0.05,
            THREE.MathUtils.lerp(0.76, -0.62, flick),
            THREE.MathUtils.lerp(0.65, 0.78, flick),
            0.08,
            THREE.MathUtils.lerp(0.55, -0.78, flick),
            THREE.MathUtils.lerp(0.83, -0.62, flick),
          );
          orientActorHand("Left", -0.18, 0.85, 0.50, -0.92, -0.15, 0.36);
        } else if (sportsPoseMode === "park_bars") {
          // Real parallel-bar dips: wrist placed +8cm above bar centerline (1.34m + 0.032m bar radius)
          // so palms rest cleanly ON TOP of the yellow bars without clipping through; legs stay cleanly straight & upright (zero sticky bone curl on dismount)!
          const barWristY = THREE.MathUtils.lerp(1.09, 0.89, t);
          if (spineBone) spineBone.rotation.x += 0.08 * (1 - t);
          applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
            _spTarget.set(0.32, barWristY, 0.02), _spPole.set(0.40, 1.42, -0.58));
          applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
            _spTarget.set(-0.32, barWristY, 0.02), _spPole.set(-0.40, 1.42, -0.58));
          // Parallel bars run fore-aft (+Z): palms press downward & inward onto the bars, fingers wrap outward!
          orientActorHand("Left", 0.72, -0.55, 0.42, -0.55, -0.83, 0.08);
          orientActorHand("Right", -0.72, -0.55, 0.42, 0.55, -0.83, 0.08);
        } else if (sportsPoseMode === "park_walker") {
          // Space Walker: both hands stay glued to the fixed yellow front handlebar (bar at z=+0.34m, world y=1.30m),
          // legs stay naturally extended along the smooth ±0.24 rad pendulum stride, and both feet level flat on the charcoal footplates!
          const ang = (t - 0.5) * 2 * 0.24;
          const L = 1.17;
          const arcRise = L * (1 - Math.cos(ang));
          const bodyLift = arcRise * 0.85;
          const handY = 0.99 - bodyLift;
          applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
            _spTarget.set(0.20, handY, 0.30), _spPole.set(0.32, handY - 0.07, -0.18));
          applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
            _spTarget.set(-0.20, handY, 0.30), _spPole.set(-0.32, handY - 0.07, -0.18));
          orientActorHand("Left", 0, 0.52, 0.85, 0, -0.85, 0.52);
          orientActorHand("Right", 0, 0.52, 0.85, 0, -0.85, 0.52);
          poseGrip("Left", "wrap");
          poseGrip("Right", "wrap");
          const zL = L * Math.sin(ang);
          const yFoot = 0.08 + (arcRise - bodyLift);
          const zR = -zL;
          applyCyclingLimbIK(group, "Left", "UpLeg", "Leg", "Foot", 1,
            _spTarget.set(0.12, yFoot, zL), _spPole.set(0.12, 0.48, 0.55 + zL * 0.6), false);
          applyCyclingLimbIK(group, "Right", "UpLeg", "Leg", "Foot", -1,
            _spTarget.set(-0.12, yFoot, zR), _spPole.set(-0.12, 0.48, 0.55 + zR * 0.6), false);
          // Keep both shoes level & pointing straight forward on the charcoal footplates
          if (sitLFoot && sitLToe) {
            group.worldToLocal(sitLFoot.getWorldPosition(sitTmpA));
            sitTmpC.set(sitTmpA.x, Math.max(0.02, sitTmpA.y - 0.055), sitTmpA.z + 0.13);
            rotateBoneToward(group, sitLFoot, sitLToe, group.localToWorld(sitTmpC));
          }
          if (sitRFoot && sitRToe) {
            group.worldToLocal(sitRFoot.getWorldPosition(sitTmpB));
            sitTmpD.set(sitTmpB.x, Math.max(0.02, sitTmpB.y - 0.055), sitTmpB.z + 0.13);
            rotateBoneToward(group, sitRFoot, sitRToe, group.localToWorld(sitTmpD));
          }
        } else if (sportsPoseMode === "park_swing") {
          // Both hands naturally grip the two vertical chrome swing chains at x = ±0.17m (thumbs up!)
          applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
            _spTarget.set(0.17, 1.06, 0.02), _spPole.set(0.36, 0.92, -0.22));
          applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
            _spTarget.set(-0.17, 1.06, 0.02), _spPole.set(-0.36, 0.92, -0.22));
          orientActorHand("Left", -0.35, 0.08, 0.93, -0.93, -0.05, -0.35);
          orientActorHand("Right", 0.35, 0.08, 0.93, 0.93, -0.05, -0.35);
        } else if (sportsPoseMode === "bball_dunk") {
          // High tomahawk slam-dunk leap + full overhead arm extension!
          const leap = Math.sin(t * Math.PI);
          model.position.y += leap * 0.88;
          if (spineBone) spineBone.rotation.x += -0.10 * leap;
          if (neckBone) neckBone.rotation.x -= 0.28 * leap;
          const slamP = THREE.MathUtils.smoothstep(t, 0.32, 0.72);
          applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
            _spTarget.set(-0.14, THREE.MathUtils.lerp(1.92, 2.16, Math.sin(t * Math.PI)) - slamP * 0.35, 0.20 + slamP * 0.28),
            _spPole.set(-0.34, 1.55, 0.12));
          applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
            _spTarget.set(0.38, 1.24, 0.10), _spPole.set(0.48, 1.05, -0.18));
          orientActorHand("Right", 0, THREE.MathUtils.lerp(0.75, -0.35, slamP), 0.85, 0, -0.78, 0.62);
        } else if (sportsPoseMode === "football_kick" || sportsPoseMode === "football_bicycle") {
          // Real 3-phase soccer kick: wind-up backswing (0..0.30) -> explosive whip strike (0.30..0.65) -> follow-through
          const isBike = sportsPoseMode === "football_bicycle";
          if (isBike) {
            const leap = Math.sin(t * Math.PI);
            model.position.y += leap * 0.62;
            if (spineBone) spineBone.rotation.x -= leap * 0.68;
            applyCyclingLimbIK(group, "Right", "UpLeg", "Leg", "Foot", -1,
              _spTarget.set(-0.14, 0.35 + leap * 1.15, 0.22 + leap * 0.32), _spPole.set(-0.22, 1.10, 0.55));
            applyCyclingLimbIK(group, "Left", "UpLeg", "Leg", "Foot", 1,
              _spTarget.set(0.16, 0.28 + leap * 0.45, -0.18), _spPole.set(0.22, 0.75, 0.45));
            applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1, _spTarget.set(0.48, 1.18, 0.12), _spPole.set(0.54, 0.95, -0.15));
            applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1, _spTarget.set(-0.46, 1.12, -0.16), _spPole.set(-0.54, 0.95, -0.15));
          } else {
            const wind = t < 0.30 ? t / 0.30 : Math.max(0, 1 - (t - 0.30) / 0.18);
            const strike = THREE.MathUtils.smoothstep(t, 0.24, 0.58) * (1 - THREE.MathUtils.smoothstep(t, 0.65, 1.0));
            const footZ = -0.40 * wind + 0.58 * strike;
            const footY = 0.14 + 0.24 * wind + 0.34 * strike;
            if (spineBone) {
              spineBone.rotation.z += 0.14 * (wind + strike);
              spineBone.rotation.y += -0.26 * wind + 0.28 * strike;
            }
            applyCyclingLimbIK(group, "Right", "UpLeg", "Leg", "Foot", -1,
              _spTarget.set(-0.12, footY, footZ), _spPole.set(-0.18, 0.62, 0.55));
            applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
              _spTarget.set(0.44, 1.14, 0.18 + strike * 0.18), _spPole.set(0.50, 0.92, -0.18));
            applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
              _spTarget.set(-0.34, 1.02, -0.18 - strike * 0.16), _spPole.set(-0.46, 0.88, -0.22));
          }
        } else if (sportsPoseMode === "pp_ready") {
          // Table-tennis athletic semi-crouch: right hand holding red paddle poised forward at table height
          const sway = Math.sin(sportsPhase * 0.65) * 0.04;
          if (spineBone) spineBone.rotation.x += 0.20;
          applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
            _spTarget.set(-0.28 + sway, 0.96, 0.32), _spPole.set(-0.42, 0.86, -0.14));
          applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
            _spTarget.set(0.28, 0.98, 0.28), _spPole.set(0.40, 0.86, -0.14));
        } else if (sportsPoseMode === "pp_swing") {
          // Real forehand topspin loop: wind-up back-right (0..0.28) -> whip across chest up-left (0.28..0.70) -> recover
          if (spineBone) spineBone.rotation.x += 0.20;
          const wind = t < 0.28 ? t / 0.28 : Math.max(0, 1 - (t - 0.28) / 0.16);
          const whip = THREE.MathUtils.smoothstep(t, 0.22, 0.68) * (1 - THREE.MathUtils.smoothstep(t, 0.72, 1.0));
          if (spineBone) spineBone.rotation.y += -0.40 * wind + 0.42 * whip;
          const hx = -0.28 - 0.18 * wind + 0.44 * whip;
          const hy = 0.96 - 0.14 * wind + 0.34 * whip;
          const hz = 0.32 - 0.26 * wind + 0.18 * whip;
          applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
            _spTarget.set(hx, hy, hz), _spPole.set(-0.42, 0.86, -0.18));
          applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
            _spTarget.set(0.32, 0.98, 0.22 - whip * 0.12), _spPole.set(0.44, 0.86, -0.16));
        } else if (sportsPoseMode === "badm_ready") {
          if (spineBone) spineBone.rotation.x += 0.10;
          applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
            _spTarget.set(-0.26, 1.18, 0.34), _spPole.set(-0.40, 0.96, -0.14));
          applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
            _spTarget.set(0.30, 1.12, 0.26), _spPole.set(0.42, 0.94, -0.14));
        } else if (sportsPoseMode === "badm_smash") {
          // Real overhead badminton jump-smash: trophy cock (0..0.30) -> high overhead strike & whip across (0.30..0.72) -> land
          const leap = Math.sin(t * Math.PI);
          model.position.y += leap * 0.42;
          const cock = t < 0.30 ? t / 0.30 : Math.max(0, 1 - (t - 0.30) / 0.16);
          const strike = THREE.MathUtils.smoothstep(t, 0.26, 0.68) * (1 - THREE.MathUtils.smoothstep(t, 0.74, 1.0));
          if (spineBone) {
            spineBone.rotation.y += -0.44 * cock + 0.40 * strike;
            spineBone.rotation.x += -0.10 * cock + 0.16 * strike;
          }
          if (neckBone) neckBone.rotation.x -= 0.24 * leap;
          const hx = -0.26 - 0.12 * cock + 0.44 * strike;
          const hy = 1.18 + 0.64 * cock + 0.72 * Math.sin(THREE.MathUtils.clamp((t - 0.20) / 0.42, 0, 1) * Math.PI) - 0.26 * strike;
          const hz = 0.34 - 0.34 * cock + 0.14 * strike;
          applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
            _spTarget.set(hx, hy, hz), _spPole.set(-0.38, 1.28, -0.12));
          applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
            _spTarget.set(0.28, 1.14 + 0.38 * cock, 0.28 + 0.10 * cock), _spPole.set(0.42, 0.98, -0.14));
        } else if (
          sportsPoseMode === "fishing_hold" ||
          sportsPoseMode === "fishing_cast" ||
          sportsPoseMode === "fishing_bait" ||
          sportsPoseMode === "fishing_fight" ||
          sportsPoseMode === "fishing_net" ||
          sportsPoseMode === "fishing_keepnet"
        ) {
          // Authentic two-handed fishing IK:
          // - fishing_bait: both hands pinch shrimp bait onto the hook at chest height
          // - fishing_cast: 3-phase overhead whip cast
          // - fishing_hold / fishing_fight: LeftHand locks directly onto the rotating spinning-reel knob!
          // - fishing_net: torso leans forward over dock; RightHand lifts rod high, LeftHand scoops landing net!
          // - fishing_keepnet: torso rotates right toward keepnet; LeftHand grabs fish and drops it into keepnet!
          let fScaleY = 1.0;
          if (rArm) {
            group.updateMatrixWorld(true);
            fScaleY = THREE.MathUtils.clamp(group.worldToLocal(rArm.getWorldPosition(_spPole)).y / 1.44, 0.78, 1.18);
          }
          const isCast = sportsPoseMode === "fishing_cast";
          const isBait = sportsPoseMode === "fishing_bait";
          const isFight = sportsPoseMode === "fishing_fight";
          const isNet = sportsPoseMode === "fishing_net";
          const isKeepnet = sportsPoseMode === "fishing_keepnet";
          const wind = isCast ? (t < 0.34 ? t / 0.34 : Math.max(0, 1 - (t - 0.34) / 0.18)) : 0;
          const whip = isCast ? THREE.MathUtils.smoothstep(t, 0.28, 0.68) * (1 - THREE.MathUtils.smoothstep(t, 0.74, 1.0)) : 0;
          const tensionPull = isFight ? 0.45 + 0.55 * t : 0;
          const fightSway = isFight ? Math.sin(sportsPhase * 3.4) * 0.055 * tensionPull : 0;
          const bob = Math.sin(sportsPhase * 0.45) * 0.022;

          if (spineBone) {
            if (isBait) {
              spineBone.rotation.x += 0.16;
            } else if (isFight) {
              spineBone.rotation.x += -0.20 * tensionPull;
            } else if (isNet) {
              // Lean forward to dip net (t < 0.5), then rise up while lifting net onto dock
              const lean = t < 0.5 ? THREE.MathUtils.smoothstep(t, 0, 0.45) : 1 - 0.55 * THREE.MathUtils.smoothstep(t, 0.5, 1);
              spineBone.rotation.x += 0.32 * lean;
              spineBone.rotation.y += 0.18 * lean;
            } else if (isKeepnet) {
              // Rotate upper body smoothly right toward the hanging keepnet!
              const turn = t < 0.4 ? THREE.MathUtils.smoothstep(t, 0, 0.4) * 0.25 : 0.25 + THREE.MathUtils.smoothstep(t, 0.4, 0.82) * 0.52;
              spineBone.rotation.y -= turn;
              spineBone.rotation.x += 0.16 * THREE.MathUtils.smoothstep(t, 0.42, 0.85);
            } else {
              spineBone.rotation.x += -0.14 * wind + 0.18 * whip + 0.05;
            }
          }

          // Right hand (rod grip)
          if (isBait) {
            const pinch = Math.sin(t * Math.PI * 3) * 0.03;
            applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
              _spTarget.set(-0.08, (1.10 + pinch) * fScaleY, 0.38),
              _spPole.set(-0.38, 1.04 * fScaleY, 0.02));
          } else if (isNet) {
            // Pull rod high & back to guide the exhausted fish into the net!
            const lift = THREE.MathUtils.smoothstep(t, 0, 0.5);
            applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
              _spTarget.set(-0.26, (1.28 + 0.20 * lift) * fScaleY, 0.20 - 0.08 * lift),
              _spPole.set(-0.48, 1.24 * fScaleY, -0.14));
          } else if (isKeepnet) {
            // Hold rod comfortably tucked to right hip while left hand transfers fish
            applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
              _spTarget.set(-0.28, 1.04 * fScaleY, 0.26),
              _spPole.set(-0.46, 0.98 * fScaleY, -0.06));
          } else {
            applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
              _spTarget.set(
                -0.14 + fightSway,
                (isFight ? 1.18 + 0.14 * tensionPull : 1.08 + 0.48 * wind + 0.18 * whip + bob) * fScaleY,
                isFight ? 0.28 - 0.08 * tensionPull : 0.36 - 0.24 * wind + 0.16 * whip,
              ),
              _spPole.set(-0.42, (1.10 + 0.22 * wind + (isFight ? 0.14 : 0)) * fScaleY, -0.10));
          }

          // Keep the rod origin on the palm while the blank follows the cast.
          let reelKnob: THREE.Object3D | undefined;
          const palm = mixamoBone(group, "RightHandMiddle1");
          if (sportsHandProp?.parent && palm) {
            const prop = sportsHandProp;
            const hand = prop.parent!;
            const castArc = isCast ? wind * 1.52 - whip * 1.67 : 0;
            const pitch = (isNet ? 0.84 : isFight ? 0.64 + tensionPull * 0.40 : isKeepnet ? 0.85 : 0.37) + castArc;
            fishingDirection.set(isKeepnet ? -0.4 : -0.16, Math.sin(pitch), Math.cos(pitch)).normalize();
            fishingRotation.setFromUnitVectors(fishingUp, fishingDirection);
            group.getWorldQuaternion(fishingHandRotation);
            fishingRotation.premultiply(fishingHandRotation);
            hand.getWorldQuaternion(fishingHandRotation).invert();
            prop.quaternion.copy(fishingRotation.premultiply(fishingHandRotation));
            prop.position.copy(palm.position).multiplyScalar(0.76);
            const extension = isBait || isKeepnet ? 0.12 : isCast ? THREE.MathUtils.smoothstep(t, 0.1, 0.43) : 1;
            fishingExtension = THREE.MathUtils.damp(fishingExtension, extension, 16, dt);
            if (isFight) fishingCrankAngle = (fishingCrankAngle + dt * fishingCrankSpeed) % (Math.PI * 2);
            reelKnob = updateFishingRod(prop, fishingExtension, fishingCrankAngle);
          }

          // Left hand (reel crank lock / baiting / landing net scoop / fish-to-keepnet)
          if (isBait) {
            // Dip toward waist bait pouch (t < 0.35), then bring up to right hand to thread bait onto hook!
            const dip = t < 0.35 ? Math.sin((t / 0.35) * Math.PI) : 0;
            const thread = t >= 0.35 ? Math.sin(((t - 0.35) / 0.65) * Math.PI * 2) * 0.035 : 0;
            applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
              _spTarget.set(0.05 + dip * 0.14, (1.09 - dip * 0.24 + thread) * fScaleY, 0.39 - dip * 0.10),
              _spPole.set(0.36, 1.02 * fScaleY, 0.04));
          } else if (isNet) {
            // Reach forward & down into water (t < 0.48), then scoop firmly upward onto dock!
            const reach = t < 0.48 ? THREE.MathUtils.smoothstep(t, 0, 0.48) : 1;
            const scoopUp = t >= 0.48 ? THREE.MathUtils.smoothstep(t, 0.48, 1) : 0;
            applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
              _spTarget.set(
                0.16 - scoopUp * 0.06,
                (1.06 - 0.30 * reach + 0.42 * scoopUp) * fScaleY,
                0.30 + 0.34 * reach - 0.16 * scoopUp,
              ),
              _spPole.set(0.44, (1.02 - 0.12 * reach + 0.16 * scoopUp) * fScaleY, 0.08));
          } else if (isKeepnet) {
            // Grab fish from lifted net (t < 0.4), swing across to the right-side keepnet hoop and release!
            const swingRight = THREE.MathUtils.smoothstep(t, 0.36, 0.80);
            const dropDip = THREE.MathUtils.smoothstep(t, 0.72, 0.96);
            applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
              _spTarget.set(
                THREE.MathUtils.lerp(0.12, -0.32, swingRight),
                (1.16 + Math.sin(swingRight * Math.PI) * 0.14 - dropDip * 0.22) * fScaleY,
                0.38 + swingRight * 0.14,
              ),
              _spPole.set(0.34 - swingRight * 0.22, 1.12 * fScaleY, 0.06));
          } else if ((isFight || sportsPoseMode === "fishing_hold") && reelKnob && !isCast) {
            reelKnob.getWorldPosition(_spTarget);
            fishingDirection.set(0.88, -0.12, -0.42).transformDirection(group.matrixWorld);
            bindRideHand(group, "Left", _spTarget, fishingDirection, true);
          } else {
            // Overhead cast follow-through
            applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
              _spTarget.set(0.06, (1.04 + 0.36 * wind) * fScaleY, 0.30 - 0.18 * wind),
              _spPole.set(0.38, 1.02 * fScaleY, -0.10));
          }
        } else if (sportsPoseMode === "archery_draw") {
          // Authentic side-on Olympic archery IK: left palm grips bow riser straight ahead at shoulder/sight height,
          // right hand draws arrow nock + bowstring horizontally straight back to cheek/jaw anchor!
          let aScaleY = 1.0;
          if (rArm) {
            group.updateMatrixWorld(true);
            aScaleY = THREE.MathUtils.clamp(group.worldToLocal(rArm.getWorldPosition(_spPole)).y / 1.44, 0.78, 1.18);
          }
          const drawP = t > 0
            ? (t < 0.42 ? THREE.MathUtils.smoothstep(t, 0.04, 0.42) : 1 - THREE.MathUtils.smoothstep(t, 0.42, 0.62))
            : 0.18 + Math.sin(sportsPhase * 0.4) * 0.03;
          const recoil = t > 0.42 ? Math.sin(THREE.MathUtils.clamp((t - 0.42) / 0.30, 0, 1) * Math.PI) : 0;
          // Textbook side-on Olympic archery stance: rotate torso so LEFT shoulder points toward target (+Z)
          // and RIGHT shoulder pulls back (-Z); head turns back toward target (+Z).
          // (Mixamo local: +X is character-left, -X is character-right, +Z is forward.)
          const stanceTurn = THREE.MathUtils.lerp(0.45, 0.74, Math.min(1, drawP * 1.4));
          if (spineBone) spineBone.rotation.y -= stanceTurn;
          if (neckBone) neckBone.rotation.y += stanceTurn * 0.90;
          group.updateMatrixWorld(true);
          const sightY = 1.40 * aScaleY;
          // Left arm extended straight forward at sight height holding the bow riser
          applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
            _spTarget.set(0.03, sightY + recoil * 0.015, 0.64),
            _spPole.set(0.44, sightY - 0.05, 0.28));
          // Right hand draws bowstring horizontally back at the EXACT same sight height (level arrow!)
          applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
            _spTarget.set(-0.04 - recoil * 0.05, sightY + 0.01, 0.32 - drawP * 0.24),
            _spPole.set(-0.54, sightY + 0.05, -0.36));
          // Orient left bow-hand thumb-up around the vertical recurve riser, and right draw-hand inward to cheek
          orientActorHand("Left", -0.35, 0.05, 0.93, -0.93, -0.04, -0.35);
          orientActorHand("Right", 0.22, 0.04, -0.97, 0.97, 0.0, 0.22);
          if (sportsHandProp?.parent) {
            // Refresh world matrices AFTER archery IK so bowstring & arrow nock lock 100% onto live RightHand!
            group.updateMatrixWorld(true);
            sportsHandProp.position.set(0, 0.065, 0.015);
            group.getWorldQuaternion(propWorldQ);
            sportsHandProp.parent.getWorldQuaternion(propParentQ).invert();
            sportsHandProp.quaternion.copy(propParentQ.multiply(propWorldQ));
            sportsHandProp.updateMatrixWorld(true);
            const drawHand = mixamoBone(group, "RightHand");
            const string = sportsHandProp.getObjectByName("sports-bow-string") as THREE.Line | undefined;
            if (string && drawHand) {
              sportsHandProp.worldToLocal(drawHand.getWorldPosition(propForward));
              const positions = string.geometry.getAttribute("position");
              if (t > 0.48) propForward.set(0, 0, -0.15);
              positions.setXYZ(1, propForward.x, propForward.y, propForward.z);
              positions.needsUpdate = true;
              const arrow = sportsHandProp.getObjectByName("sports-bow-arrow");
              if (arrow) {
                arrow.visible = t <= 0.48;
                // Tail nock sits directly on the bowstring at draw hand; arrow rests horizontally across the bow shelf (+Z)
                propDirection.set(0.018, 0.02, 0.04).sub(propForward).normalize();
                arrow.position.copy(propForward);
                arrow.quaternion.setFromUnitVectors(arrowAxis, propDirection);
              }
            }
          }
        } else if (sportsPoseMode === "guitar_play" || sportsPoseMode === "bass_play") {
          // Smooth live acoustic guitar / electric bass IK: left hand fretting neck, right hand strumming/plucking!
          let gScaleY = 1.0;
          if (rArm) {
            group.updateMatrixWorld(true);
            gScaleY = THREE.MathUtils.clamp(group.worldToLocal(rArm.getWorldPosition(_spPole)).y / 1.44, 0.78, 1.18);
          }
          const groove = Math.sin(sportsPhase * 0.85);
          const strum = t > 0 ? Math.sin(t * Math.PI * 2) * 0.075 : Math.sin(sportsPhase * 2.2) * 0.032;
          if (spineBone) {
            spineBone.rotation.z += groove * 0.04;
            spineBone.rotation.x += 0.05 + (t > 0 ? Math.sin(t * Math.PI) * 0.05 : 0);
          }
          if (neckBone) neckBone.rotation.x += 0.04 + Math.abs(groove) * 0.05;
          group.updateMatrixWorld(true);
          const guitar = sportsHandProp;
          if (guitar) {
            // Keep guitar cleanly in front of torso (z=0.28) so body never clips through the back of the guitar!
            guitar.position.set(-0.08, 1.03 * gScaleY, 0.28);
            guitar.rotation.z = groove * 0.025;
            guitar.updateWorldMatrix(true, false);
            for (const side of ["Left", "Right"] as const) {
              const fretting = side === "Left";
              const hand = mixamoBone(group, `${side}Hand`);
              const knuckle = mixamoBone(group, `${side}HandMiddle1`);
              if (!hand || !knuckle) continue;
              guitarPalm.set(
                fretting ? 0.33 + Math.sin(sportsPhase * 0.5) * 0.03 : -0.02,
                fretting ? 0.185 : -0.015 + strum * 0.75,
                fretting ? 0.068 : 0.108,
              );
              guitarWrist.copy(guitarPalm).add(fretting
                ? guitarFingerTarget.set(0.015, -0.082, -0.015)
                : guitarFingerTarget.set(-0.115, 0.055, 0.035));
              group.worldToLocal(guitar.localToWorld(guitarWrist));
              // Right elbow pole sits IN FRONT & OUTSIDE the upper bout (z=0.22) so forearm clears the guitar top;
              // Left elbow pole sits below & forward (z=0.18) so left hand cups smoothly under the neck!
              applyCyclingLimbIK(group, side, "Arm", "ForeArm", "Hand", fretting ? 1 : -1, guitarWrist,
                _spPole.set(fretting ? 0.32 : -0.50, (fretting ? 0.88 : 1.18) * gScaleY, fretting ? 0.18 : 0.22));
              const index = mixamoBone(group, `${side}HandIndex1`);
              const pinky = mixamoBone(group, `${side}HandPinky1`);
              if (!index || !pinky || !hand.parent) {
                rotateBoneToward(group, hand, knuckle, guitar.localToWorld(guitarPalm));
                continue;
              }
              hand.updateWorldMatrix(true, true);
              index.getWorldPosition(guitarAcross).sub(pinky.getWorldPosition(guitarFingerTarget));
              knuckle.getWorldPosition(guitarUp).sub(hand.getWorldPosition(guitarFingerTarget));
              if (guitarAcross.lengthSq() < 1e-6 || guitarUp.lengthSq() < 1e-6) continue;
              guitarBasisRotation(guitarAcross, guitarUp, guitarFrom).invert();
              if (fretting) {
                // Cup left hand under the neck with fingers curving FORWARD (+Z) onto the front of the fretboard!
                guitarAcross.set(0.84, 0.54, 0).transformDirection(guitar.matrixWorld);
                guitarUp.set(-0.50, 0.82, 0.28).transformDirection(guitar.matrixWorld);
              } else {
                // Right palm faces inward (-Z) toward the soundhole strings, fingers sweeping down-left cleanly over strings.
                guitarAcross.set(0.32, 0.92, -0.20).transformDirection(guitar.matrixWorld);
                guitarUp.set(0.86, -0.45, -0.22).transformDirection(guitar.matrixWorld);
              }
              guitarBasisRotation(guitarAcross, guitarUp, guitarTo);
              hand.getWorldQuaternion(propWorldQ);
              hand.parent.getWorldQuaternion(propParentQ).invert();
              hand.quaternion.copy(propParentQ.multiply(guitarTo).multiply(guitarFrom).multiply(propWorldQ));
              // Angle the thumb around the back of the neck, opposing the fretting fingers.
              if (fretting) {
                const thumb = mixamoBone(group, "LeftHandThumb1");
                const thumbJoint = mixamoBone(group, "LeftHandThumb2");
                if (thumb && thumbJoint) {
                  guitarFingerTarget.copy(guitarPalm);
                  guitarFingerTarget.x += 0.028;
                  guitarFingerTarget.y += 0.022;
                  guitarFingerTarget.z = -0.020;
                  rotateBoneToward(group, thumb, thumbJoint, guitar.localToWorld(guitarFingerTarget));
                }
              }
            }
            for (const side of ["Left", "Right"] as const) {
              const fretting = side === "Left";
              applyCalibratedDigitPose(group, side, "Thumb", 0.28, 0.34, 0.22, fretting ? 0.12 : 0.18);
              for (const digit of ["Index", "Middle", "Ring", "Pinky"] as const) {
                const pinch = side === "Right" && digit === "Index";
                const b1 = pinch ? 0.50 : fretting ? 0.46 + (digit === "Pinky" ? 0.10 : 0) : 0.66;
                const b2 = pinch ? 0.76 : fretting ? 0.76 : 0.84;
                const b3 = pinch ? 0.52 : fretting ? 0.62 : 0.58;
                applyCalibratedDigitPose(group, side, digit, b1, b2, b3, fretting ? 0.03 : 0);
              }
            }
          }
        } else if (sportsPoseMode === "keys_play") {
          // Expressive 88-key digital keyboard playing IK: elbows bent naturally (~95°),
          // palms oriented FLAT DOWNWARD over the white keys, and curved piano-playing fingers!
          let kScaleY = 1.0;
          if (rArm) {
            group.updateMatrixWorld(true);
            kScaleY = THREE.MathUtils.clamp(group.worldToLocal(rArm.getWorldPosition(_spPole)).y / 1.44, 0.78, 1.18);
          }
          const groove = Math.sin(sportsPhase * 1.1);
          const pressPulse = t > 0 ? Math.sin(t * Math.PI) * 0.045 : 0;
          if (spineBone) {
            spineBone.rotation.x += 0.08 + pressPulse * 0.5;
            spineBone.rotation.z += groove * 0.04;
          }
          if (neckBone) neckBone.rotation.x += 0.16 + Math.abs(groove) * 0.04;
          const glideL = Math.sin(sportsPhase * 0.9) * 0.075;
          const glideR = Math.cos(sportsPhase * 1.15) * 0.085;
          const tapL = Math.abs(Math.sin(sportsPhase * 3.1)) * 0.025 - pressPulse * 0.55;
          const tapR = Math.abs(Math.cos(sportsPhase * 3.4)) * 0.028 - pressPulse * 0.70;
          applyCyclingLimbIK(
            group, "Left", "Arm", "ForeArm", "Hand", 1,
            _spTarget.set(0.22 + glideL, (0.97 + tapL) * kScaleY, 0.36),
            _spPole.set(0.34, 0.88 * kScaleY, 0.02),
          );
          applyCyclingLimbIK(
            group, "Right", "Arm", "ForeArm", "Hand", -1,
            _spTarget.set(-0.22 + glideR, (0.97 + tapR) * kScaleY, 0.36),
            _spPole.set(-0.34, 0.88 * kScaleY, 0.02),
          );
          // Orient both hands so palms face FLAT DOWN (-Y) and fingers point FORWARD (+Z) over the keys!
          group.updateMatrixWorld(true);
          for (const side of ["Left", "Right"] as const) {
            const left = side === "Left";
            orientActorHand(side, 0, -0.16, 0.987, 0, -0.987, -0.16);
            // Curved piano-playing finger arch + subtle alternating keystroke ripple (restQ-relative, zero drift, includes Thumb!)
            const thumbRipple = Math.max(0, Math.sin(sportsPhase * 4.6 + (left ? 0.8 : 2.9))) * 0.18;
            applyCalibratedDigitPose(group, side, "Thumb", 0.24 + thumbRipple, 0.28, 0.16, 0.14);
            const fingers = ["Index", "Middle", "Ring", "Pinky"] as const;
            for (let fi = 0; fi < fingers.length; fi++) {
              const ripple = Math.max(0, Math.sin(sportsPhase * 5.2 + fi * 1.4 + (left ? 0 : 2.1))) * 0.28;
              applyCalibratedDigitPose(
                group,
                side,
                fingers[fi]!,
                0.34 + ripple,
                0.54 + ripple * 0.4,
                0.34 + ripple * 0.3,
              );
            }
          }
        } else if (sportsPoseMode === "drums_play") {
          // Seated live drummer 2-bone IK: forward-bent knees & feet on pedals (via applyCyclingLimbIK, never raw Euler!),
          // elbows relaxed at sides, hands gripping drumsticks & striking snare/hi-hat!
          let dScaleY = 1.0;
          if (rArm) {
            group.updateMatrixWorld(true);
            dScaleY = THREE.MathUtils.clamp(group.worldToLocal(rArm.getWorldPosition(_spPole)).y / 1.44, 0.78, 1.18);
          }
          const hitPulse = t > 0 ? Math.sin(t * Math.PI * 2) * 0.12 : 0;
          const liftL = Math.max(0, Math.sin(sportsPhase * 4.2)) * 0.09 + Math.max(0, hitPulse);
          const liftR = Math.max(0, Math.sin(sportsPhase * 4.2 + Math.PI)) * 0.12 + Math.max(0, -hitPulse);
          if (spineBone) {
            spineBone.rotation.x += 0.08 + (liftL + liftR) * 0.10;
            spineBone.rotation.z += Math.sin(sportsPhase * 2.1) * 0.03;
          }
          if (neckBone) neckBone.rotation.x += 0.08 + Math.abs(Math.sin(sportsPhase * 2.1)) * 0.06;
          // True 2-bone seated leg IK (knees pointing forward +Z, feet resting on stage/pedals at y = 0.40 above lowered root)
          const kickBounce = Math.max(0, Math.sin(sportsPhase * 4.2)) * 0.04;
          applyCyclingLimbIK(
            group, "Left", "UpLeg", "Leg", "Foot", 1,
            _spTarget.set(0.20, 0.42 * dScaleY, 0.40),
            _spPole.set(0.24, 0.88 * dScaleY, 0.56),
          );
          applyCyclingLimbIK(
            group, "Right", "UpLeg", "Leg", "Foot", -1,
            _spTarget.set(-0.18, (0.42 + kickBounce) * dScaleY, 0.42),
            _spPole.set(-0.22, 0.88 * dScaleY, 0.56),
          );
          // Alternating hi-hat (left) & snare/tom (right) strikes with relaxed downward elbow poles
          applyCyclingLimbIK(
            group, "Left", "Arm", "ForeArm", "Hand", 1,
            _spTarget.set(0.20, (1.02 + liftL) * dScaleY, 0.36),
            _spPole.set(0.34, 0.94 * dScaleY, 0.02),
          );
          applyCyclingLimbIK(
            group, "Right", "Arm", "ForeArm", "Hand", -1,
            _spTarget.set(-0.16, (1.00 + liftR) * dScaleY, 0.38),
            _spPole.set(-0.34, 0.94 * dScaleY, 0.02),
          );
          // American 45° matched drumstick grip + dynamic wrist flick & tight fulcrum finger closure!
          group.updateMatrixWorld(true);
          orientActorHand("Left", -0.32, -0.22 + liftL * 1.6, 0.92, -0.38, -0.90, -0.20);
          orientActorHand("Right", 0.32, -0.22 + liftR * 1.6, 0.92, 0.38, -0.90, -0.20);
          poseGrip("Left", "fist");
          poseGrip("Right", "fist");
        } else if (sportsPoseMode === "spearfishing") {
          const recoil = t > 0 ? Math.sin(t * Math.PI) * 0.14 : 0;
          const aimX = Math.sin(group.rotation.y);
          const aimZ = Math.cos(group.rotation.y);
          if (rArm) {
            rArm.getWorldPosition(scubaAnkle);
            scubaAnkle.x += aimX * (0.33 - recoil);
            scubaAnkle.z += aimZ * (0.33 - recoil);
            scubaAnkle.y -= 0.14;
            group.worldToLocal(scubaAnkle);
            applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
              scubaAnkle, _spPole.set(-0.47, scubaAnkle.y - 0.25, scubaAnkle.z - 0.16));
          }
          const gun = sportsHandProp;
          const gripHand = mixamoBone(group, "RightHand");
          if (gun && gripHand) {
            const knuckle = mixamoBone(group, "RightHandMiddle1");
            gripHand.getWorldPosition(scubaAnkle);
            propForward.copy(scubaAnkle).add(propDirection.set(aimX, -0.06, aimZ).multiplyScalar(0.1));
            if (knuckle) rotateBoneToward(group, gripHand, knuckle, propForward);
            // Hold the pistol grip in the palm and aim the barrel along the dive heading.
            if (knuckle) scubaAnkle.lerp(knuckle.getWorldPosition(propForward), 0.74);
            gun.position.copy(gripHand.worldToLocal(scubaAnkle));
            propWorldQ.setFromAxisAngle(propDirection.set(0, 1, 0), group.rotation.y);
            gripHand.getWorldQuaternion(propParentQ).invert();
            gun.quaternion.copy(propParentQ.multiply(propWorldQ));
            if (lArm) {
              // The support hand catches the underside of the stock instead of hanging at the hip.
              gun.localToWorld(scubaAnkle.set(0.033, 0.026, scubaBoosting ? 0.20 : 0.25));
              bindRideHand(group, "Left", scubaAnkle, propDirection.set(-aimX, 0, -aimZ), true);
            }
            poseGrip("Right", "trigger");
          }
          if (spineBone) spineBone.rotation.x -= recoil * 0.22;
        } else if (sportsPoseMode === "hiking_pole") {
          // Smooth alpine trekking pole IK: natural forward plant & push-off with thumb-up vertical grip!
          let hScaleY = 1.0;
          if (rArm) {
            group.updateMatrixWorld(true);
            hScaleY = THREE.MathUtils.clamp(group.worldToLocal(rArm.getWorldPosition(_spPole)).y / 1.44, 0.78, 1.18);
          }
          const surge = t > 0 ? Math.sin(t * Math.PI) * 0.22 : Math.sin(sportsPhase * 0.75) * 0.12;
          if (spineBone) spineBone.rotation.x += 0.12 + (t > 0 ? Math.sin(t * Math.PI) * 0.08 : 0);
          applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
            _spTarget.set(-0.26, (1.02 + Math.abs(surge) * 0.12) * hScaleY, 0.26 + surge),
            _spPole.set(-0.44, 1.10 * hScaleY, -0.18));
          applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
            _spTarget.set(0.26, 0.98 * hScaleY, 0.16 - surge * 0.7),
            _spPole.set(0.42, 1.06 * hScaleY, -0.16));
          orientActorHand("Right", 0.34, 0.04, 0.94, 0.94, -0.05, -0.34);
        } else if (sportsPoseMode === "camp_roast") {
          // Smooth campfire BBQ skewer roasting IK: gentle turning over flames & active flip on action!
          let cScaleY = 1.0;
          if (rArm) {
            group.updateMatrixWorld(true);
            cScaleY = THREE.MathUtils.clamp(group.worldToLocal(rArm.getWorldPosition(_spPole)).y / 1.44, 0.78, 1.18);
          }
          const flip = t > 0 ? Math.sin(t * Math.PI * 2) * 0.12 : Math.sin(sportsPhase * 0.5) * 0.04;
          if (spineBone) spineBone.rotation.x += 0.15;
          applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
            _spTarget.set(-0.20, (1.04 + flip) * cScaleY, 0.36),
            _spPole.set(-0.42, 1.08 * cScaleY, -0.12));
          applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
            _spTarget.set(0.22, (1.06 + Math.sin(sportsPhase * 0.4) * 0.03) * cScaleY, 0.28),
            _spPole.set(0.40, 1.06 * cScaleY, -0.10));
        } else if (
          sportsPoseMode === "camp_eat" ||
          sportsPoseMode === "camp_eat_steak" ||
          sportsPoseMode === "camp_eat_oyster" ||
          sportsPoseMode === "camp_eat_wing" ||
          sportsPoseMode === "camp_eat_corn" ||
          sportsPoseMode === "camp_drink_beer"
        ) {
          // Real 3D eating/drinking animation anchored to LIVE Head/Shoulder bones (works both standing & seated!)
          group.updateMatrixWorld(true);
          const headBoneLive = mixamoBone(group, "Head");
          const shoulderY = rArm ? group.worldToLocal(rArm.getWorldPosition(_spPole)).y : 1.40;
          const mouthY = headBoneLive ? group.worldToLocal(headBoneLive.getWorldPosition(_spPole)).y - 0.02 : shoulderY + 0.16;
          const isBeer = sportsPoseMode === "camp_drink_beer";
          const isDrink = isBeer || sportsPoseMode === "camp_eat_oyster";
          const cycle = isDrink
            ? Math.sin(THREE.MathUtils.clamp(t * 1.25, 0, 1) * Math.PI) // smooth raise -> tilt & sip -> lower
            : Math.max(0, Math.sin(t * Math.PI * 3)); // 2 crisp hand-to-mouth bites
          const chew = isDrink ? 0 : Math.sin(t * Math.PI * 14) * 0.055;
          if (neckBone) neckBone.rotation.x += (isDrink ? -0.22 * cycle : 0.06 * cycle + chew);
          group.updateMatrixWorld(true);
          const isCorn = sportsPoseMode === "camp_eat_corn";
          const eatY = THREE.MathUtils.lerp(shoulderY - 0.18, mouthY - 0.06, cycle);
          if (isBeer) {
            // Raise beer mug by its vertical handle cleanly in front of lower lip (thumb up!)
            applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
              _spTarget.set(-0.09, THREE.MathUtils.lerp(shoulderY - 0.20, mouthY - 0.11, cycle), 0.29 - cycle * 0.02),
              _spPole.set(-0.30, shoulderY - 0.24, 0.18));
            orientActorHand("Right", 0.36, 0.10, 0.93, 0.93, -0.06, -0.36);
          } else {
            applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
              _spTarget.set(isCorn ? -0.085 : -0.07 + cycle * 0.05, eatY, 0.27),
              _spPole.set(-0.34, shoulderY - 0.18, 0.12));
          }
          if (isCorn) {
            // Hold horizontal corn on the cob with BOTH hands pinching its left and right ends!
            applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
              _spTarget.set(0.085, eatY, 0.27),
              _spPole.set(0.34, shoulderY - 0.18, 0.12));
            orientActorHand("Left", -0.35, 0.15, 0.92, -0.92, -0.08, -0.35);
            orientActorHand("Right", 0.35, 0.15, 0.92, 0.92, -0.08, -0.35);
          } else {
            applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
              _spTarget.set(0.20, shoulderY - 0.28, 0.18),
              _spPole.set(0.36, shoulderY - 0.28, -0.04));
          }
          // Keep beer mug & half-shell oyster UPRIGHT in world space and smoothly tilt rim toward lips when sipping!
          if (isDrink && sportsHandProp?.parent) {
            group.updateMatrixWorld(true);
            group.getWorldQuaternion(propWorldQ);
            sportsHandProp.parent.getWorldQuaternion(propParentQ).invert();
            sportsHandProp.quaternion.copy(propParentQ.multiply(propWorldQ));
            sportsHandProp.rotateX(-0.34 * cycle);
          }
        }
      }
      // Every prop animation solves the arms first; finish with a matching
      // palm-and-thumb pose so later IK cannot reopen fingers or erase grip.
      if (sportsPoseMode !== "none") {
        const tAct = THREE.MathUtils.clamp(sportsActionT, 0, 1);
        if (
          sportsPoseMode === "guitar_play" ||
          sportsPoseMode === "bass_play" ||
          sportsPoseMode === "keys_play" ||
          sportsPoseMode === "drums_play"
        ) {
          // Dedicated per-instrument finger poses already applied above.
        } else if (
          sportsPoseMode === "bball_dribble" ||
          sportsPoseMode === "bball_shoot" ||
          sportsPoseMode === "bball_dunk"
        ) {
          poseGrip("Right", "bball");
          poseGrip("Left", "light");
        } else if (
          sportsPoseMode === "park_bars" ||
          sportsPoseMode === "park_swing" ||
          sportsPoseMode === "park_walker"
        ) {
          poseGrip("Left", "wrap");
          poseGrip("Right", "wrap");
        } else if (sportsPoseMode === "archery_draw") {
          poseGrip("Left", "wrap");
          // Open drawing fingers cleanly at arrow release (t > 0.48)!
          poseGrip("Right", tAct > 0.48 ? "light" : "pinch");
        } else if (sportsPoseMode.startsWith("fishing_")) {
          poseGrip("Right", "wrap");
          poseGrip("Left", sportsPoseMode === "fishing_bait" ? "pinch" : sportsPoseMode === "fishing_net" || sportsPoseMode === "fishing_keepnet" ? "light" : "wrap");
        } else if (sportsPoseMode === "camp_drink_beer") {
          poseGrip("Right", "wrap");
          poseGrip("Left", "light");
        } else if (sportsPoseMode === "camp_eat_corn") {
          poseGrip("Right", "pinch");
          poseGrip("Left", "pinch");
        } else if (sportsPoseMode.startsWith("camp_eat")) {
          poseGrip("Right", "pinch");
          poseGrip("Left", "light");
        } else if (sportsPoseMode === "camp_roast") {
          poseGrip("Right", "pinch");
          poseGrip("Left", "light");
        } else if (sportsPoseMode === "hiking_pole") {
          poseGrip("Right", "wrap");
          poseGrip("Left", "light");
        } else if (sportsPoseMode === "spearfishing") {
          poseGrip("Right", "trigger");
        } else if (sportsHandPropKind !== "none") {
          poseGrip("Right", "wrap");
          poseGrip("Left", "light");
        } else {
          poseGrip("Left", "light");
          poseGrip("Right", "light");
        }
      }
      if (weaponAimHoldTimer > 0) weaponAimHoldTimer = Math.max(0, weaponAimHoldTimer - dt);
      const isDedicatedMeleeWeapon =
        weaponPosture === "dual_blade" ||
        weaponPosture === "baton" ||
        weaponPosture === "staff" ||
        weaponPosture === "grenade" ||
        weaponPosture === "shield";
      const activeMeleeOrGuard =
        sportsPoseMode === "none" &&
        (weaponPosture === "none" || weaponPosture === "melee" || isDedicatedMeleeWeapon) &&
        ((weaponActionKind === "melee" && weaponActionTimer > 0) || weaponAiming || isDedicatedMeleeWeapon);
      if (!alignSeat && bikeCadence === 0 && (weaponPosture === "cuffed" || (sportsPoseMode === "none" && (weaponPosture !== "none" || activeMeleeOrGuard)))) {
        // Procedural upper-body aiming & weapon-holding IK layered over locomotion
        const isFirearm =
          weaponPosture === "pistol" ||
          weaponPosture === "rifle" ||
          weaponPosture === "rifle_ak" ||
          weaponPosture === "shotgun" ||
          weaponPosture === "sniper" ||
          weaponPosture === "minigun" ||
          weaponPosture === "rpg";
        const isLongGun =
          weaponPosture === "rifle" ||
          weaponPosture === "rifle_ak" ||
          weaponPosture === "shotgun" ||
          weaponPosture === "sniper";
        const raised = weaponAiming || weaponAimHoldTimer > 0 || weaponActionTimer > 0;
        const targetBlend = raised ? 1 : 0;
        weaponAimBlend += (targetBlend - weaponAimBlend) * Math.min(1, dt * 12);
        const a = weaponAimBlend;
        const wantTacSprint = current === "run" && !raised && !weaponReloading && currentProneBlend < 0.08 && weaponPosture !== "minigun" && weaponPosture !== "cuffed";
        weaponSprintBlend += ((wantTacSprint ? 1 : 0) - weaponSprintBlend) * Math.min(1, dt * 10);
        const sp = weaponSprintBlend;
        const swingT = weaponActionKind === "melee" ? weaponActionTimer / 0.32 : 0;

        // Exact Rig-Calibrated Palm-Tunnel Helpers:
        // Uses `getSolvedTubeGrip` (`fitHandContacts` signed-distance clearance) so EVERY weapon handle
        // (pistol grip, forend, shotgun pump, RPG vertical dual-grips, butterfly sword hilt, baton, 2m staff)
        // seats at 0.0 mm inside the closed palm channel across ALL rigs & scales!
        const rigCal = getHandRig(group);
        const getPalmMetricsChar = (side: "Left" | "Right") => {
          const cal = side === "Left" ? rigCal.Left : rigCal.Right;
          if (!cal) return { dAlong: 0.056, dPalm: 0.020, dAcross: 0, cal: undefined, solved: undefined };
          const solved = getSolvedTubeGrip(group, cal, side, false);
          const handScaleW = cal.hand.getWorldScale(new THREE.Vector3());
          const groupScaleW = group.getWorldScale(new THREE.Vector3());
          const localToGroup =
            ((Math.abs(handScaleW.x) + Math.abs(handScaleW.y) + Math.abs(handScaleW.z)) / 3) /
            Math.max(1e-4, (Math.abs(groupScaleW.x) + Math.abs(groupScaleW.y) + Math.abs(groupScaleW.z)) / 3);
          if (solved) {
            return {
              dAlong: THREE.MathUtils.clamp(solved.tubePosLocal.dot(cal.alongLocal) * localToGroup, 0.020, 0.220),
              dPalm: THREE.MathUtils.clamp(solved.tubePosLocal.dot(cal.palmLocal) * localToGroup, -0.020, 0.080),
              dAcross: THREE.MathUtils.clamp(solved.tubePosLocal.dot(cal.acrossLocal) * localToGroup, -0.060, 0.060),
              cal,
              solved,
            };
          }
          return { dAlong: 0.058 * identityScale, dPalm: 0.020 * identityScale, dAcross: 0, cal, solved: undefined };
        };
        const buildPalmOffsetChar = (
          side: "Left" | "Right",
          alongDir: THREE.Vector3,
          palmDir: THREE.Vector3,
          metrics: { dAlong: number; dPalm: number; dAcross: number },
        ): THREE.Vector3 => {
          const a = alongDir.clone().normalize();
          const p = palmDir.clone().addScaledVector(a, -palmDir.dot(a)).normalize();
          // In calibrateHandRig: Left across = palm x along; Right across = along x palm!
          const across = side === "Left"
            ? new THREE.Vector3().crossVectors(p, a).normalize()
            : new THREE.Vector3().crossVectors(a, p).normalize();
          return a.multiplyScalar(metrics.dAlong)
            .addScaledVector(p, metrics.dPalm)
            .addScaledVector(across, metrics.dAcross);
        };
        const readLivePalmTunnelGroup = (side: "Left" | "Right", out = new THREE.Vector3()): THREE.Vector3 | null => {
          const { cal, solved } = getPalmMetricsChar(side);
          if (!cal) {
            const hb = mixamoBone(group, `${side}Hand`);
            return hb ? group.worldToLocal(hb.getWorldPosition(out)) : null;
          }
          cal.hand.updateWorldMatrix(true, false);
          if (solved) {
            out.copy(solved.tubePosLocal);
          } else {
            out.copy(cal.alongLocal).multiplyScalar(cal.palmLength * 0.78).addScaledVector(cal.palmLocal, cal.palmLength * 0.25);
          }
          cal.hand.localToWorld(out);
          return group.worldToLocal(out);
        };
        const alignHiltSocketToHand = (
          socket: THREE.Object3D | undefined,
          side: "Left" | "Right",
          hiltOffsetZ: number,
          reverseBlade = false,
        ) => {
          if (!socket) return;
          const { cal, solved } = getPalmMetricsChar(side);
          const palmPos = readLivePalmTunnelGroup(side);
          if (!cal || !palmPos) return;
          const handWorldQ = cal.hand.getWorldQuaternion(new THREE.Quaternion());
          const groupWorldQInv = group.getWorldQuaternion(new THREE.Quaternion()).invert();
          const handGroupQ = groupWorldQInv.multiply(handWorldQ);
          const axisLocal = solved
            ? new THREE.Vector3(0, 1, 0).applyQuaternion(solved.tubeBasisInvQ.clone().invert())
            : cal.acrossLocal.clone();
          if (reverseBlade) axisLocal.negate();
          const weaponZ = axisLocal.applyQuaternion(handGroupQ).normalize();
          const knuckleDir = cal.alongLocal.clone().applyQuaternion(handGroupQ).normalize();
          // Brass D-guard knuckle bow & sharp edge (-Y on butterfly-sword.glb) wrap around the FRONT of the 4 knuckles (+knuckleDir)!
          const weaponY = knuckleDir.clone().negate().addScaledVector(weaponZ, knuckleDir.dot(weaponZ));
          if (weaponY.lengthSq() < 1e-6) weaponY.set(0, 1, 0);
          weaponY.normalize();
          const weaponX = new THREE.Vector3().crossVectors(weaponY, weaponZ).normalize();
          weaponY.crossVectors(weaponZ, weaponX).normalize();
          socket.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(weaponX, weaponY, weaponZ));
          socket.position.copy(palmPos).addScaledVector(weaponZ, -hiltOffsetZ);
        };

        if (isFirearm) {
          // 3-Stance (Standing / Crouched / Prone) + Delta Force Tactical Sprint Marksman Solver:
          //   - Drives weapon buttstock, optic sightline, pistol grip, and forend/foregrip directly from LIVE
          //     RightArm shoulder, Head eye-line, and Hips coordinates + exact Blender-decoded GLB grip coordinates!
          //   - Two-pass exact palm-tunnel lock guarantees 0.0 mm floating on BOTH RightHand and LeftHand!
          const pb = currentProneBlend;
          const uprightWeight = 1 - pb;
          const fireNorm = weaponActionKind === "fire" ? THREE.MathUtils.clamp(1 - weaponActionTimer / 0.18, 0, 1) : 1;
          const recoilKick = weaponActionKind === "fire"
            ? Math.sin(Math.pow(THREE.MathUtils.clamp(weaponActionTimer / 0.18, 0, 1), 0.65) * Math.PI)
            : 0;
          const spine1 = mixamoBone(group, "Spine1");
          const spine2 = mixamoBone(group, "Spine2");
          const neck = mixamoBone(group, "Neck");
          const headBone = mixamoBone(group, "Head");
          const bladeAngle = (
            isLongGun
              ? THREE.MathUtils.lerp(0.15, 0.25, a)
              : weaponPosture === "rpg"
                ? 0.20
                : weaponPosture === "minigun"
                  ? 0.18
                  : THREE.MathUtils.lerp(0.05, 0.10, a)
          ) * uprightWeight * (1 - sp * 0.55);
          const torsoLeanX = (
            weaponPosture === "minigun"
              ? -0.10
              : THREE.MathUtils.lerp(0.04, 0.09, a) + sp * 0.08
          ) * uprightWeight - recoilKick * (weaponPosture === "shotgun" || weaponPosture === "sniper" || weaponPosture === "rpg" ? 0.075 : 0.050);
          if (spine1) {
            spine1.rotation.y -= bladeAngle * 0.45;
            spine1.rotation.x += torsoLeanX * 0.5;
          }
          if (spine2) {
            spine2.rotation.y -= bladeAngle * 0.55 - recoilKick * 0.025;
            spine2.rotation.x += torsoLeanX * 0.5;
          }
          if (neck) {
            neck.rotation.y += bladeAngle * 0.45;
            if (pb > 0.35) neck.rotation.x -= 0.10 * pb;
          }
          if (headBone) {
            headBone.rotation.y += bladeAngle * 0.55;
            // Cheek-weld onto rifle/sniper/RPG stock comb when aiming sights (ADS)
            if (isLongGun || weaponPosture === "rpg") {
              headBone.rotation.z -= (weaponPosture === "sniper" ? 0.11 : 0.08) * a * uprightWeight;
              headBone.rotation.x += 0.045 * a * uprightWeight;
            }
          }

          group.updateMatrixWorld(true);

          const rArmBone = mixamoBone(group, "RightArm");
          const lArmBone = mixamoBone(group, "LeftArm");
          const hipsBone = mixamoBone(group, "Hips");
          const shLocal = rArmBone
            ? group.worldToLocal(rArmBone.getWorldPosition(new THREE.Vector3()))
            : new THREE.Vector3(-0.17, 1.40, 0);
          const lShLocal = lArmBone
            ? group.worldToLocal(lArmBone.getWorldPosition(new THREE.Vector3()))
            : new THREE.Vector3(0.17, 1.40, 0);
          const hipLocal = hipsBone
            ? group.worldToLocal(hipsBone.getWorldPosition(new THREE.Vector3()))
            : new THREE.Vector3(0, 0.96, 0);
          const headLocal = headBone
            ? group.worldToLocal(headBone.getWorldPosition(new THREE.Vector3()))
            : new THREE.Vector3(0, shLocal.y + 0.18, shLocal.z + 0.04);
          const eyeLocal = new THREE.Vector3(
            headLocal.x - 0.022 * identityScale,
            headLocal.y + (pb > 0.5 ? 0.035 : 0.055) * identityScale,
            headLocal.z + 0.085 * identityScale,
          );

          // Subtle living tactical respiration sway + Delta Force sprint cadence heave
          const swayScale = (a > 0.5 ? (weaponPosture === "sniper" ? 0.25 : 0.42) : 1.0) * (1 - pb * 0.55);
          const sprintCadence = sp > 0.02 ? Math.sin(expressionClock * 10.8 + actorSeed) * 0.018 * sp : 0;
          const gunBreathY = Math.sin(expressionClock * 2.1 + actorSeed) * 0.0055 * swayScale + Math.abs(sprintCadence) * 0.7;
          const gunBreathX = Math.cos(expressionClock * 1.05 + actorSeed) * 0.0032 * swayScale + sprintCadence * 0.9;

          const gunSocketTarget = new THREE.Vector3();
          // Exact 3D grip coordinates in weapon-local space (decoded directly from Blender GLB primitives!)
          const rightGripOnGun = new THREE.Vector3();
          const leftGripOnGun = new THREE.Vector3();
          let rightPole: THREE.Vector3;
          let leftPole: THREE.Vector3;
          let pitchRad = 0;
          let yawOffsetRad = 0;
          let rollOffsetRad = 0;
          let rightAlongW = new THREE.Vector3(0.22, -0.14, 0.96);
          let rightPalmW = new THREE.Vector3(0.96, -0.04, -0.22);
          let leftAlongW = new THREE.Vector3(-0.36, 0.24, 0.90);
          let leftPalmW = new THREE.Vector3(-0.88, 0.36, -0.30);
          let leftGripMode: "wrap" | "cradle" = "wrap";

          if (weaponPosture === "minigun") {
            // Heavy M134 hip-slung rotary cannon: rear spade grip (0, +0.025, -0.085), top chainsaw bar (+0.010, +0.166, +0.165)
            const upPos = new THREE.Vector3(-0.11, hipLocal.y + 0.08, hipLocal.z + 0.20);
            const prPos = new THREE.Vector3(-0.08, 0.17, shLocal.z + 0.15);
            gunSocketTarget.lerpVectors(upPos, prPos, pb);
            gunSocketTarget.y += recoilKick * 0.010;
            gunSocketTarget.z -= recoilKick * 0.026;
            rightGripOnGun.set(0, 0.025, -0.085);
            leftGripOnGun.set(0.010, 0.166, 0.165);
            rightPole = new THREE.Vector3(-0.34, THREE.MathUtils.lerp(shLocal.y - 0.24, 0.06, pb), shLocal.z - 0.10);
            leftPole = new THREE.Vector3(0.32, THREE.MathUtils.lerp(lShLocal.y - 0.16, 0.08, pb), lShLocal.z + 0.10);
            pitchRad = -recoilKick * 0.038;
            yawOffsetRad = 0.04;
            leftAlongW.set(0.08, 0.26, 0.96);
            leftPalmW.set(0.0, -0.96, 0.27);
            leftGripMode = "wrap";
          } else if (weaponPosture === "rpg") {
            // RPG-7 shoulder launcher: walnut heat-shield rests squarely atop right shoulder collar (`y=+0.05..+0.12, z=-0.22..+0.14`),
            // rear vertical wooden handle at `(0, -0.004, 0.000)`, front vertical wooden trigger handle at `(0, -0.004, +0.220)`,
            // left-side PGO-7 optical sight (`x=+0.050, y=+0.148`) aligns directly with shooter's eye on ADS!
            const upCarry = new THREE.Vector3(shLocal.x - 0.01, shLocal.y + 0.008, shLocal.z + 0.14);
            const upAds = new THREE.Vector3(eyeLocal.x - 0.050, Math.max(shLocal.y + 0.004, eyeLocal.y - 0.148), shLocal.z + 0.14);
            const upPos = upCarry.lerp(upAds, a);
            const prPos = new THREE.Vector3(-0.12, Math.max(0.18, eyeLocal.y - 0.142), shLocal.z + 0.15);
            gunSocketTarget.lerpVectors(upPos, prPos, pb);
            gunSocketTarget.y += recoilKick * 0.018;
            gunSocketTarget.z -= recoilKick * 0.038;
            rightGripOnGun.set(0, -0.004, 0.000);
            leftGripOnGun.set(0, -0.004, 0.220);
            rightPole = new THREE.Vector3(-0.34, THREE.MathUtils.lerp(shLocal.y - 0.25, 0.055, pb), shLocal.z - 0.02);
            leftPole = new THREE.Vector3(0.28, THREE.MathUtils.lerp(lShLocal.y - 0.26, 0.055, pb), lShLocal.z + 0.12);
            pitchRad = THREE.MathUtils.lerp(0.04, 0.0, a) * uprightWeight + sp * 0.14 - recoilKick * 0.075;
            yawOffsetRad = sp * 0.18 * uprightWeight;
            // Exact vertical-handle palm tunnels (`across = (0, +1, 0)` on BOTH hands, knuckles wrapping around front `+Z`!):
            rightAlongW.set(0.58, -0.04, 0.81);
            rightPalmW.set(0.81, -0.02, -0.58);
            leftAlongW.set(-0.58, -0.04, 0.81);
            leftPalmW.set(-0.81, -0.02, -0.58);
            leftGripMode = "wrap";
          } else if (isLongGun) {
            // Exact per-weapon buttstock, optic height, pistol/stock grip, and handguard/pump coordinates:
            //   - MP5 (`rifle`):      opticY = 0.128, buttZ = -0.278, rGrip = (0, -0.036, -0.018), lGrip = (0.018, 0.058, 0.268) [C-Clamp!]
            //   - AKM (`rifle_ak`):   opticY = 0.125, buttZ = -0.366, rGrip = (0, -0.045, -0.022), lGrip = (0.018, 0.032, 0.295) [C-Clamp!]
            //   - M870 (`shotgun`):   opticY = 0.104, buttZ = -0.306, rGrip = (0, -0.015, -0.065), lGrip = (0.018, 0.042, 0.365 - pump)
            //   - AWM (`sniper`):     opticY = 0.146, buttZ = -0.390, rGrip = (0, -0.035, -0.022), lGrip = (0.018, 0.018, 0.335)
            const opticY =
              weaponPosture === "sniper" ? 0.146 :
              weaponPosture === "shotgun" ? 0.104 :
              weaponPosture === "rifle_ak" ? 0.125 : 0.128;
            const stockShoulderZ =
              weaponPosture === "sniper" ? 0.265 :
              weaponPosture === "rifle_ak" ? 0.255 :
              weaponPosture === "shotgun" ? 0.235 : 0.220;

            const lowReady = new THREE.Vector3(shLocal.x * 0.65, shLocal.y - 0.13, shLocal.z + stockShoulderZ - 0.02);
            const adsAim = new THREE.Vector3(eyeLocal.x - 0.020, eyeLocal.y - opticY, shLocal.z + stockShoulderZ);
            const tacSprintPos = new THREE.Vector3(shLocal.x * 0.42 + 0.03, shLocal.y - 0.10, shLocal.z + 0.19);
            const upPos = lowReady.clone().lerp(tacSprintPos, sp).lerp(adsAim, a);
            const prPos = new THREE.Vector3(-0.03, Math.max(0.11, eyeLocal.y - opticY + 0.004), shLocal.z + 0.18);
            gunSocketTarget.lerpVectors(upPos, prPos, pb);
            gunSocketTarget.y += recoilKick * (weaponPosture === "shotgun" || weaponPosture === "sniper" ? 0.020 : 0.013);
            gunSocketTarget.z -= recoilKick * (weaponPosture === "shotgun" || weaponPosture === "sniper" ? 0.042 : 0.028);

            if (weaponPosture === "shotgun") {
              const pumpPull = weaponActionKind === "fire" && fireNorm > 0.18
                ? Math.sin(((fireNorm - 0.18) / 0.82) * Math.PI) * 0.088
                : 0;
              rightGripOnGun.set(0, -0.015, -0.065);
              leftGripOnGun.set(0.018, 0.042, 0.320 - pumpPull);
              leftAlongW.set(-0.38, 0.22, 0.90);
              leftPalmW.set(-0.32, 0.90, -0.28);
              leftGripMode = "cradle";
            } else if (weaponPosture === "sniper") {
              rightGripOnGun.set(0, -0.035, -0.022);
              leftGripOnGun.set(0.018, 0.018, 0.285);
              leftAlongW.set(-0.40, 0.22, 0.89);
              leftPalmW.set(-0.30, 0.91, -0.28);
              leftGripMode = "cradle";
            } else if (weaponPosture === "rifle_ak") {
              rightGripOnGun.set(0, -0.045, -0.022);
              leftGripOnGun.set(0.018, 0.032, 0.265);
              // Delta Force Tactical C-Clamp / Side-Over Forend Grip
              leftAlongW.set(-0.34, 0.26, 0.90);
              leftPalmW.set(-0.88, 0.34, -0.32);
              leftGripMode = "wrap";
            } else {
              rightGripOnGun.set(0, -0.036, -0.018);
              leftGripOnGun.set(0.018, 0.058, 0.250);
              // Delta Force Tactical C-Clamp / Thumb-Over-Bore Handguard Grip
              leftAlongW.set(-0.34, 0.28, 0.90);
              leftPalmW.set(-0.90, 0.28, -0.33);
              leftGripMode = "wrap";
            }

            rightPole = new THREE.Vector3(
              THREE.MathUtils.lerp(-0.28, -0.60, pb),
              THREE.MathUtils.lerp(shLocal.y - 0.28, 0.16, pb),
              THREE.MathUtils.lerp(shLocal.z - 0.04, shLocal.z + 0.05, pb),
            );
            leftPole = new THREE.Vector3(
              THREE.MathUtils.lerp(0.22, 0.46, pb),
              THREE.MathUtils.lerp(lShLocal.y - 0.30, -0.02, pb),
              THREE.MathUtils.lerp(lShLocal.z + 0.12, lShLocal.z + 0.16, pb),
            );
            // Delta Force across-chest / high-port Tactical Sprint angle when sprinting (`sp -> 1`),
            // plus authentic 12° prone cant on curved-magazine AKM/MP5 so the banana mag clears the pavement!
            const basePitch = THREE.MathUtils.lerp(0.10, -0.32, sp);
            const baseYaw = THREE.MathUtils.lerp(0.16, 0.62, sp);
            const baseRoll = THREE.MathUtils.lerp(0.0, -0.26, sp);
            const proneMagCant = (weaponPosture === "rifle_ak" || weaponPosture === "rifle") ? 0.22 * pb : 0;
            pitchRad = THREE.MathUtils.lerp(basePitch, 0.0, a) * uprightWeight - recoilKick * (weaponPosture === "shotgun" || weaponPosture === "sniper" ? 0.082 : 0.050);
            yawOffsetRad = THREE.MathUtils.lerp(baseYaw, 0.0, a) * uprightWeight;
            rollOffsetRad = THREE.MathUtils.lerp(baseRoll, 0.0, a) * uprightWeight + proneMagCant;
          } else {
            // Glock / Taser modern Thumbs-Forward Isosceles & Delta Force CQB Compressed High-Ready (1:1 0.84x Glock 17 scale):
            //   - Un-aimed: compact chest retention (`z = shLocal.z + 0.25`) or CQB High-Temple Sprint (`pitch = -0.52`)
            //   - ADS: crisp extended two-handed Isosceles (`z = shLocal.z + 0.39`), Tritium sights (`y = +0.078`) at eye level!
            const cqbReady = new THREE.Vector3(-0.05, shLocal.y - 0.12, shLocal.z + 0.25);
            const tacSprintPistol = new THREE.Vector3(-0.09, shLocal.y - 0.04, shLocal.z + 0.23);
            const adsAim = new THREE.Vector3(eyeLocal.x, eyeLocal.y - 0.078, shLocal.z + 0.39);
            const upPos = cqbReady.clone().lerp(tacSprintPistol, sp).lerp(adsAim, a);
            const prPos = new THREE.Vector3(-0.02, Math.max(0.11, eyeLocal.y - 0.076), shLocal.z + 0.27);
            gunSocketTarget.lerpVectors(upPos, prPos, pb);
            gunSocketTarget.y += recoilKick * 0.018;
            gunSocketTarget.z -= recoilKick * 0.028;
            rightGripOnGun.set(0, -0.023, -0.018);
            leftGripOnGun.set(0.014, -0.026, -0.003);
            rightPole = new THREE.Vector3(
              THREE.MathUtils.lerp(-0.26, -0.46, pb),
              THREE.MathUtils.lerp(shLocal.y - 0.24, 0.05, pb),
              shLocal.z + 0.04,
            );
            leftPole = new THREE.Vector3(
              THREE.MathUtils.lerp(0.24, 0.46, pb),
              THREE.MathUtils.lerp(lShLocal.y - 0.25, 0.05, pb),
              lShLocal.z + 0.05,
            );
            const basePitch = THREE.MathUtils.lerp(0.10, -0.52, sp);
            pitchRad = THREE.MathUtils.lerp(basePitch, 0.0, a) * uprightWeight - recoilKick * 0.085;
            yawOffsetRad = THREE.MathUtils.lerp(sp * 0.16, 0.0, a) * uprightWeight;
            rollOffsetRad = THREE.MathUtils.lerp(-0.10, 0.0, a) * uprightWeight;
            rightAlongW.set(0.32, -0.14, 0.94);
            rightPalmW.set(0.94, -0.04, -0.32);
            leftAlongW.set(-0.34, -0.12, 0.93);
            leftPalmW.set(-0.93, -0.04, -0.34);
            leftGripMode = "wrap";
          }

          gunSocketTarget.x += gunBreathX;
          gunSocketTarget.y += gunBreathY;

          const localWeaponQuat = new THREE.Quaternion().setFromEuler(
            new THREE.Euler(
              pitchRad + (weaponReloading ? 0.24 * uprightWeight + 0.10 : 0),
              yawOffsetRad + (weaponReloading ? 0.30 : 0),
              rollOffsetRad + (weaponReloading ? -0.20 : 0),
              "YXZ",
            ),
          );

          const rightAlongChar = rightAlongW.clone().applyQuaternion(localWeaponQuat).normalize();
          const rightPalmChar = rightPalmW.clone().applyQuaternion(localWeaponQuat).normalize();
          const leftAlongChar = leftAlongW.clone().applyQuaternion(localWeaponQuat).normalize();
          const leftPalmChar = leftPalmW.clone().applyQuaternion(localWeaponQuat).normalize();

          const rMetrics = getPalmMetricsChar("Right");
          const lMetrics = getPalmMetricsChar("Left");
          const rPalmVec = buildPalmOffsetChar("Right", rightAlongChar, rightPalmChar, rMetrics);
          const lPalmVec = buildPalmOffsetChar("Left", leftAlongChar, leftPalmChar, lMetrics);

          // Anatomical Bi-Manual Weapon Reach Fitter:
          // Automatically fits weapon Z-extension to the actual upperArm+foreArm length of ANY character rig
          // (slim/short NPCs, Mixamo, Ara 3D heroes) so NEITHER arm ever over-extends and LeftHand NEVER floats!
          const measureArmReachLocal = (side: "Left" | "Right", shPos: THREE.Vector3) => {
            const fore = mixamoBone(group, `${side}ForeArm`);
            const hand = mixamoBone(group, `${side}Hand`);
            if (!fore || !hand) return 0.50;
            const elPos = group.worldToLocal(fore.getWorldPosition(new THREE.Vector3()));
            const wrPos = group.worldToLocal(hand.getWorldPosition(new THREE.Vector3()));
            return shPos.distanceTo(elPos) + elPos.distanceTo(wrPos);
          };
          const rSafeReach = measureArmReachLocal("Right", shLocal) * 0.965;
          const lSafeReach = measureArmReachLocal("Left", lShLocal) * 0.965;
          const rGripRot = rightGripOnGun.clone().applyQuaternion(localWeaponQuat);
          const lGripRot = leftGripOnGun.clone().applyQuaternion(localWeaponQuat);
          for (let fitIter = 0; fitIter < 3; fitIter++) {
            const testLWrist = gunSocketTarget.clone().add(lGripRot).sub(lPalmVec);
            const lDist = lShLocal.distanceTo(testLWrist);
            if (lDist > lSafeReach) {
              gunSocketTarget.addScaledVector(testLWrist.sub(lShLocal).normalize(), -(lDist - lSafeReach + 0.004));
            }
            const testRWrist = gunSocketTarget.clone().add(rGripRot).sub(rPalmVec);
            const rDist = shLocal.distanceTo(testRWrist);
            if (rDist > rSafeReach) {
              gunSocketTarget.addScaledVector(testRWrist.sub(shLocal).normalize(), -(rDist - rSafeReach + 0.004));
            }
          }

          // Pass 1: Solve RightArm IK to exact pistol/stock grip palm tunnel & lock firearm-aim-socket 0.0mm to live RightHand palm!
          const rightGripDesired = gunSocketTarget.clone().add(rightGripOnGun.clone().applyQuaternion(localWeaponQuat));
          const rightWristTarget = rightGripDesired.clone().sub(rPalmVec);
          applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1, rightWristTarget, rightPole);
          orientActorHand("Right", rightAlongChar.x, rightAlongChar.y, rightAlongChar.z, rightPalmChar.x, rightPalmChar.y, rightPalmChar.z);
          poseGrip("Right", "trigger", 1.0 + recoilKick * 0.24);

          const liveRightPalm = readLivePalmTunnelGroup("Right");
          const finalGunPos = liveRightPalm
            ? liveRightPalm.clone().sub(rightGripOnGun.clone().applyQuaternion(localWeaponQuat))
            : gunSocketTarget.clone();

          const gunSocket = group.getObjectByName("firearm-aim-socket");
          if (gunSocket) {
            gunSocket.position.copy(finalGunPos);
            gunSocket.quaternion.copy(localWeaponQuat);
          }

          // Pass 2: Solve LeftArm IK directly to the ACTUAL mounted weapon's forend/foregrip coordinate (`finalGunPos + leftGripOnGun * Q`)
          // so LeftHand NEVER floats by even 0.5mm!
          const exactLeftGripChar = finalGunPos.clone().add(leftGripOnGun.clone().applyQuaternion(localWeaponQuat));
          const leftWristTarget = exactLeftGripChar.clone().sub(lPalmVec);

          if (weaponReloading) {
            // 3-phase realistic reload: 0..0.38 drop/reach hip mag pouch -> 0.38..0.75 seat fresh mag -> 0.75..1.0 rack charging handle/slide
            const rp = weaponReloadPhase;
            const pouchPos = new THREE.Vector3(
              0.20,
              pb > 0.5 ? 0.10 : hipLocal.y + 0.04,
              hipLocal.z + 0.10,
            );
            const magWellPos = finalGunPos.clone().add(
              new THREE.Vector3(0.015, -0.065, isLongGun ? 0.14 : 0.0).applyQuaternion(localWeaponQuat),
            ).sub(lPalmVec);
            if (rp < 0.38) {
              leftWristTarget.lerp(pouchPos, rp / 0.38);
            } else if (rp < 0.75) {
              leftWristTarget.copy(pouchPos).lerp(magWellPos, (rp - 0.38) / 0.37);
            } else {
              const t = Math.sin(((rp - 0.75) / 0.25) * Math.PI);
              const chargePos = finalGunPos.clone().add(
                new THREE.Vector3(0.035, 0.068, (isLongGun ? 0.18 : 0.06) - t * 0.11).applyQuaternion(localWeaponQuat),
              ).sub(lPalmVec);
              leftWristTarget.copy(chargePos);
            }
          }

          applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1, leftWristTarget, leftPole);
          if (!weaponReloading) {
            orientActorHand("Left", leftAlongChar.x, leftAlongChar.y, leftAlongChar.z, leftPalmChar.x, leftPalmChar.y, leftPalmChar.z);
            poseGrip("Left", leftGripMode);
          } else {
            orientActorHand("Left", leftAlongChar.x, leftAlongChar.y, leftAlongChar.z, leftPalmChar.x, leftPalmChar.y, leftPalmChar.z);
            poseGrip("Left", "pinch");
          }
        } else if (isDedicatedMeleeWeapon) {
          // Dedicated Rig-Agnostic Tactical CQC Blade, Baton, Two-Handed Staff, Throwable Grenade & Riot Shield Solver!
          group.updateMatrixWorld(true);
          const spine1 = mixamoBone(group, "Spine1");
          const rArmBone = mixamoBone(group, "RightArm");
          const lArmBone = mixamoBone(group, "LeftArm");
          const shLocal = rArmBone
            ? group.worldToLocal(rArmBone.getWorldPosition(new THREE.Vector3()))
            : new THREE.Vector3(-0.17, 1.40, 0);
          const lShLocal = lArmBone
            ? group.worldToLocal(lArmBone.getWorldPosition(new THREE.Vector3()))
            : new THREE.Vector3(0.17, 1.40, 0);
          const mainSocket = group.getObjectByName("firearm-aim-socket");
          const offSocket = group.getObjectByName("offhand-weapon-socket");
          const guardBob = Math.sin(expressionClock * 3.1 + actorSeed) * 0.011;
          const guardWeave = Math.cos(expressionClock * 1.55 + actorSeed) * 0.008;
          const thrust = swingT > 0 ? Math.sin(swingT * Math.PI) : 0;

          if (weaponPosture === "staff") {
            // 2.05m Two-Handed Dragon Staff (`dragon-staff.glb`):
            // Both RightHand (rear grip `z=-0.26`) and LeftHand (front grip `z=+0.28`, 0.54m apart) grip the shaft simultaneously!
            if (spine1) {
              spine1.rotation.y += (0.28 - thrust * (meleeComboParity === 2 ? -0.55 : 0.42)) * (1 - currentProneBlend);
              spine1.rotation.x += 0.06 + thrust * 0.14;
            }
            const rGripTarget = new THREE.Vector3(-0.22 + guardWeave, shLocal.y - 0.30 + guardBob, shLocal.z + 0.18);
            const lGripTarget = new THREE.Vector3(0.14 + guardWeave, lShLocal.y - 0.14 - guardBob * 0.5, lShLocal.z + 0.38);
            if (swingT > 0) {
              if (meleeComboParity === 1) {
                // Step 1: Straight spear-thrust (`平山标棍`)
                rGripTarget.z += thrust * 0.28;
                lGripTarget.z += thrust * 0.34;
                lGripTarget.x -= thrust * 0.08;
              } else if (meleeComboParity === 2) {
                // Step 2: Wide horizontal sweep (`横扫千军`)
                const sweep = Math.cos(swingT * Math.PI) * -0.26;
                rGripTarget.x += sweep * 0.5;
                lGripTarget.x += sweep * 1.4;
                lGripTarget.z += thrust * 0.18;
              } else {
                // Step 3: High overhead downward cleave (`六点半劈山`)
                const lift = Math.sin(Math.min(1, swingT * 1.5) * Math.PI) * 0.22 - thrust * 0.12;
                rGripTarget.y += lift;
                lGripTarget.y += lift - thrust * 0.18;
                lGripTarget.z += thrust * 0.28;
              }
            }
            const staffAxis = lGripTarget.clone().sub(rGripTarget).normalize();
            // RightHand under/rear wrap (thumb toward +staffAxis), LeftHand over/front wrap (thumb toward +staffAxis)
            const rAlong = new THREE.Vector3(0.18, -0.22, 0.96).addScaledVector(staffAxis, -0.15).normalize();
            const rPalm = new THREE.Vector3().crossVectors(staffAxis, rAlong).normalize();
            const lAlong = new THREE.Vector3(-0.18, 0.25, 0.95).addScaledVector(staffAxis, -0.15).normalize();
            const lPalm = new THREE.Vector3().crossVectors(lAlong, staffAxis).normalize();

            const rM = getPalmMetricsChar("Right");
            const lM = getPalmMetricsChar("Left");
            const rWrist = rGripTarget.clone().addScaledVector(rAlong, -rM.dAlong).addScaledVector(rPalm, -rM.dPalm);
            const lWrist = lGripTarget.clone().addScaledVector(lAlong, -lM.dAlong).addScaledVector(lPalm, -lM.dPalm);

            applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1, rWrist, new THREE.Vector3(-0.38, shLocal.y - 0.32, shLocal.z - 0.08));
            applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1, lWrist, new THREE.Vector3(0.36, lShLocal.y - 0.28, lShLocal.z + 0.04));
            orientActorHand("Right", rAlong.x, rAlong.y, rAlong.z, rPalm.x, rPalm.y, rPalm.z);
            orientActorHand("Left", lAlong.x, lAlong.y, lAlong.z, lPalm.x, lPalm.y, lPalm.z);
            // 38mm thick white-waxwood staff uses 0.90 curlScale + 6mm palm clearance so fingers wrap outside the wood with zero web clip!
            poseGrip("Right", "wrap", 0.90);
            poseGrip("Left", "wrap", 0.90);

            const liveR = readLivePalmTunnelGroup("Right");
            const liveL = readLivePalmTunnelGroup("Left");
            if (mainSocket && liveR && liveL) {
              const rContact = liveR.clone().addScaledVector(rPalm, 0.005);
              const lContact = liveL.clone().addScaledVector(lPalm, 0.006);
              const liveZ = lContact.clone().sub(rContact);
              if (liveZ.lengthSq() > 1e-5) {
                liveZ.normalize();
                const upRef = Math.abs(liveZ.y) > 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
                const liveX = new THREE.Vector3().crossVectors(upRef, liveZ).normalize();
                const liveY = new THREE.Vector3().crossVectors(liveZ, liveX).normalize();
                mainSocket.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(liveX, liveY, liveZ));
                mainSocket.position.copy(rContact).addScaledVector(liveZ, 0.26);
              }
            }
          } else if (weaponPosture === "dual_blade") {
            // Delta Force / CS / Wing Chun CQC Asymmetric Twin-Blade Stance (`butterfly-sword.glb` x2):
            // Brass D-guards wrap cleanly over the front knuckles; blades cant forward at 38°/32° so they NEVER block the face!
            if (spine1) {
              const slashTurn = swingT > 0 ? (meleeComboParity === 1 ? thrust * 0.36 : meleeComboParity === 2 ? -thrust * 0.36 : 0) : 0;
              spine1.rotation.y += 0.22 + guardWeave + slashTurn;
              spine1.rotation.x += 0.05 + sp * 0.08 + thrust * 0.12;
            }
            const rPalmTarget = new THREE.Vector3(
              THREE.MathUtils.lerp(-0.18, -0.25, sp) + guardWeave,
              shLocal.y - THREE.MathUtils.lerp(0.18, 0.30, sp) + guardBob,
              shLocal.z + THREE.MathUtils.lerp(0.35, 0.20, sp),
            );
            const lPalmTarget = new THREE.Vector3(
              THREE.MathUtils.lerp(0.17, 0.25, sp) + guardWeave,
              lShLocal.y - THREE.MathUtils.lerp(0.14, 0.28, sp) - guardBob * 0.5,
              lShLocal.z + THREE.MathUtils.lerp(0.27, 0.18, sp),
            );
            // Forward-pitched saber knuckles (`along` pitched down -0.52 so blade `+Z` extends forward-up at 48° clear of eyes!)
            let rAlong = new THREE.Vector3(0.14, -0.54, 0.83).normalize();
            let rPalm = new THREE.Vector3(0.96, 0.18, -0.20).normalize();
            let lAlong = new THREE.Vector3(-0.22, -0.44, 0.87).normalize();
            let lPalm = new THREE.Vector3(-0.94, 0.22, -0.26).normalize();

            if (swingT > 0) {
              const arc = Math.cos(swingT * Math.PI);
              if (meleeComboParity === 1) {
                rPalmTarget.set(-0.08 + arc * -0.18, shLocal.y - 0.12 + thrust * 0.06, shLocal.z + 0.34 + thrust * 0.28);
                rAlong.set(0.35 - arc * 0.45, -0.15, 0.92).normalize();
              } else if (meleeComboParity === 2) {
                lPalmTarget.set(0.08 + arc * 0.18, lShLocal.y - 0.10 + thrust * 0.08, lShLocal.z + 0.34 + thrust * 0.28);
                lAlong.set(-0.35 + arc * 0.45, -0.12, 0.92).normalize();
              } else {
                rPalmTarget.set(-0.06 + arc * -0.18, shLocal.y - 0.10, shLocal.z + 0.36 + thrust * 0.30);
                lPalmTarget.set(0.06 + arc * 0.18, lShLocal.y - 0.10, lShLocal.z + 0.36 + thrust * 0.30);
              }
            }

            const rM = getPalmMetricsChar("Right");
            const lM = getPalmMetricsChar("Left");
            applyCyclingLimbIK(
              group, "Right", "Arm", "ForeArm", "Hand", -1,
              rPalmTarget.clone().addScaledVector(rAlong, -rM.dAlong).addScaledVector(rPalm, -rM.dPalm),
              new THREE.Vector3(-0.36, shLocal.y - 0.28, shLocal.z - 0.04),
            );
            applyCyclingLimbIK(
              group, "Left", "Arm", "ForeArm", "Hand", 1,
              lPalmTarget.clone().addScaledVector(lAlong, -lM.dAlong).addScaledVector(lPalm, -lM.dPalm),
              new THREE.Vector3(0.36, lShLocal.y - 0.28, lShLocal.z - 0.02),
            );
            orientActorHand("Right", rAlong.x, rAlong.y, rAlong.z, rPalm.x, rPalm.y, rPalm.z);
            orientActorHand("Left", lAlong.x, lAlong.y, lAlong.z, lPalm.x, lPalm.y, lPalm.z);
            poseGrip("Right", "wrap");
            poseGrip("Left", "wrap");

            // Lock both butterfly sword hilts (`z = -0.014` center of crimson wrap, cleanly behind `z = +0.08` brass D-guard!)
            alignHiltSocketToHand(mainSocket, "Right", -0.014, false);
            alignHiltSocketToHand(offSocket, "Left", -0.014, false);
          } else if (weaponPosture === "baton") {
            // PTU / Delta CQC High-Ready Tactical Baton (`tactical-baton.glb`) + Left Open Check Hand:
            if (spine1) {
              spine1.rotation.y += 0.22 + thrust * 0.34;
              spine1.rotation.x += 0.04 + thrust * 0.14;
            }
            const arc = swingT > 0 ? Math.cos(swingT * Math.PI) : 0;
            const rPalmTarget = swingT > 0
              ? new THREE.Vector3(-0.10 + arc * -0.18, shLocal.y - 0.10 - (1 - swingT) * 0.10, shLocal.z + 0.32 + thrust * 0.30)
              : new THREE.Vector3(-0.17 + guardWeave, shLocal.y - 0.10 + guardBob, shLocal.z + 0.30);
            const lHandTarget = new THREE.Vector3(0.14 + guardWeave, lShLocal.y - 0.14 - guardBob * 0.5, lShLocal.z + 0.34 - thrust * 0.08);
            const rAlong = new THREE.Vector3(0.14 - arc * 0.28, -0.22, 0.96).normalize();
            const rPalm = new THREE.Vector3(0.95, 0.20, -0.22).normalize();
            const rM = getPalmMetricsChar("Right");
            applyCyclingLimbIK(
              group, "Right", "Arm", "ForeArm", "Hand", -1,
              rPalmTarget.clone().addScaledVector(rAlong, -rM.dAlong).addScaledVector(rPalm, -rM.dPalm),
              new THREE.Vector3(-0.36, shLocal.y - 0.28, shLocal.z - 0.04),
            );
            applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1, lHandTarget, new THREE.Vector3(0.34, lShLocal.y - 0.28, lShLocal.z + 0.02));
            orientActorHand("Right", rAlong.x, rAlong.y, rAlong.z, rPalm.x, rPalm.y, rPalm.z);
            orientActorHand("Left", -0.22, 0.55, 0.80, -0.35, -0.22, 0.91);
            poseGrip("Right", "wrap");
            poseGrip("Left", "light");
            alignHiltSocketToHand(mainSocket, "Right", 0.0, false);
          } else if (weaponPosture === "grenade") {
            // PUBG / Delta Force HE Frag Grenade Pin-Pull Ready & Overhand Pitch Stance:
            if (spine1) {
              spine1.rotation.y += weaponAiming ? -0.26 : 0.14 + thrust * 0.45;
              spine1.rotation.x += thrust * 0.18;
            }
            const rGrenTarget = swingT > 0
              ? new THREE.Vector3(-0.18, shLocal.y + 0.06 - (1 - swingT) * 0.08, shLocal.z + 0.10 + thrust * 0.42)
              : weaponAiming
                ? new THREE.Vector3(-0.22, shLocal.y + 0.04 + guardBob * 0.5, shLocal.z + 0.10)
                : new THREE.Vector3(-0.14 + guardWeave, shLocal.y - 0.16 + guardBob, shLocal.z + 0.26);
            const lPinTarget = weaponAiming && swingT <= 0
              ? new THREE.Vector3(0.12, lShLocal.y - 0.02, lShLocal.z + 0.40) // PUBG aiming lead arm
              : new THREE.Vector3(-0.08 + guardWeave, shLocal.y - 0.12 + guardBob, shLocal.z + 0.27); // Pin-ring pinch ready!
            const rAlong = new THREE.Vector3(0.10, 0.35, 0.93).normalize();
            const rPalm = new THREE.Vector3(0.82, 0.46, -0.34).normalize();
            const rM = getPalmMetricsChar("Right");
            applyCyclingLimbIK(
              group, "Right", "Arm", "ForeArm", "Hand", -1,
              rGrenTarget.clone().addScaledVector(rAlong, -rM.dAlong * 0.85).addScaledVector(rPalm, -rM.dPalm),
              new THREE.Vector3(-0.38, shLocal.y - 0.20, shLocal.z - 0.10),
            );
            applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1, lPinTarget, new THREE.Vector3(0.34, lShLocal.y - 0.24, lShLocal.z + 0.02));
            orientActorHand("Right", rAlong.x, rAlong.y, rAlong.z, rPalm.x, rPalm.y, rPalm.z);
            orientActorHand("Left", -0.18, 0.24, 0.95, -0.92, -0.15, -0.36);
            poseGrip("Right", swingT > 0 && swingT < 0.45 ? "light" : "bball");
            poseGrip("Left", weaponAiming ? "light" : "pinch");

            const liveR = readLivePalmTunnelGroup("Right");
            if (mainSocket && liveR) {
              mainSocket.position.copy(liveR);
              mainSocket.quaternion.setFromEuler(new THREE.Euler(0.12, 0, -0.10));
            }
          } else if (weaponPosture === "shield") {
            // Riot / Lion Shield braced squarely across front-left forearm + Right chambered punch fist!
            const lShieldWrist = new THREE.Vector3(0.06, lShLocal.y - 0.18 + guardBob * 0.5, lShLocal.z + 0.34 + (weaponAiming ? 0.05 : 0));
            const rFistWrist = new THREE.Vector3(-0.18, shLocal.y - 0.18, shLocal.z + 0.26 + thrust * 0.38);
            applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1, lShieldWrist, new THREE.Vector3(0.38, lShLocal.y - 0.22, lShLocal.z + 0.06));
            applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1, rFistWrist, new THREE.Vector3(-0.36, shLocal.y - 0.26, shLocal.z - 0.08));
            orientActorHand("Left", -0.88, 0.10, 0.46, -0.45, -0.12, -0.88);
            orientActorHand("Right", 0.16, 0.32, 0.93, 0.95, -0.05, -0.30);
            poseGrip("Left", "wrap");
            poseGrip("Right", "fist");
            const liveL = readLivePalmTunnelGroup("Left");
            if (offSocket && liveL) {
              offSocket.position.copy(liveL).add(new THREE.Vector3(0, 0, 0.04));
              offSocket.quaternion.identity();
            }
          }
        } else if (weaponPosture === "melee" || activeMeleeOrGuard) {
          group.updateMatrixWorld(true);
          const spine1 = mixamoBone(group, "Spine1");
          const spine2 = mixamoBone(group, "Spine2");
          if (swingT > 0) {
            // Wing Chun 3-step chain punch / slash combo (alternating Right -> Left -> Heavy Double Strike!)
            const thrust = Math.sin(swingT * Math.PI);
            if (meleeComboParity === 1) {
              if (spine1) spine1.rotation.y += thrust * 0.32;
              if (spine2) spine2.rotation.y += thrust * 0.25;
              applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1, new THREE.Vector3(-0.08, 1.32, 0.28 + thrust * 0.42), new THREE.Vector3(-0.36, 1.12, -0.08));
              applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1, new THREE.Vector3(0.18, 1.26, 0.24), new THREE.Vector3(0.36, 1.04, -0.10));
            } else if (meleeComboParity === 2) {
              if (spine1) spine1.rotation.y -= thrust * 0.32;
              if (spine2) spine2.rotation.y -= thrust * 0.25;
              applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1, new THREE.Vector3(0.08, 1.32, 0.28 + thrust * 0.42), new THREE.Vector3(0.36, 1.12, -0.08));
              applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1, new THREE.Vector3(-0.18, 1.26, 0.24), new THREE.Vector3(-0.36, 1.04, -0.10));
            } else {
              if (spine1) spine1.rotation.x += thrust * 0.22;
              applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1, new THREE.Vector3(-0.14 + (1 - swingT) * 0.24, 1.30 + thrust * 0.08, 0.32 + thrust * 0.44), new THREE.Vector3(-0.40, 1.14, -0.08));
              applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1, new THREE.Vector3(0.14 - (1 - swingT) * 0.24, 1.30 + thrust * 0.08, 0.32 + thrust * 0.44), new THREE.Vector3(0.40, 1.14, -0.08));
            }
            group.updateMatrixWorld(true);
            orientActorHand("Left", -0.12, 0.16, 0.98, -0.98, -0.08, -0.12);
            orientActorHand("Right", 0.12, 0.16, 0.98, 0.98, -0.08, -0.12);
          } else if (weaponAiming) {
            // Crisp Wing Chun / Boxing high centerline guard with living athletic footwork rhythm
            const guardBob = Math.sin(expressionClock * 3.6 + actorSeed) * 0.013;
            const guardWeave = Math.cos(expressionClock * 1.8 + actorSeed) * 0.009;
            if (spine1) {
              spine1.rotation.y += 0.22 + guardWeave * 1.2;
              spine1.rotation.x += 0.04 + guardBob * 0.8;
            }
            applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1, new THREE.Vector3(-0.11 + guardWeave, 1.34 + guardBob, 0.32), new THREE.Vector3(-0.34, 1.02, 0.04));
            applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1, new THREE.Vector3(0.11 + guardWeave, 1.38 - guardBob * 0.6, 0.38), new THREE.Vector3(0.34, 1.02, 0.06));
            group.updateMatrixWorld(true);
            orientActorHand("Left", -0.24, 0.62, 0.75, -0.94, -0.05, -0.33);
            orientActorHand("Right", 0.24, 0.62, 0.75, 0.94, -0.05, -0.33);
          } else {
            // Crisp chest-high martial-arts / boxing ready guard stance with living athletic bounce (zero frozen statue!)
            const guardBob = Math.sin(expressionClock * 3.2 + actorSeed) * 0.015;
            const guardWeave = Math.cos(expressionClock * 1.6 + actorSeed) * 0.011;
            if (spine1) {
              spine1.rotation.y += 0.16 + guardWeave * 1.4;
              spine1.rotation.x += 0.03 + guardBob * 0.8;
            }
            const rGuard = new THREE.Vector3(-0.16 + guardWeave, 1.28 + guardBob, 0.30);
            const lGuard = new THREE.Vector3(0.15 + guardWeave, 1.32 - guardBob * 0.5, 0.36);
            applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1, rGuard, new THREE.Vector3(-0.34, 0.98, -0.02));
            applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1, lGuard, new THREE.Vector3(0.34, 0.98, 0.02));
            group.updateMatrixWorld(true);
            orientActorHand("Left", -0.24, 0.56, 0.79, -0.95, -0.05, -0.31);
            orientActorHand("Right", 0.24, 0.56, 0.79, 0.95, -0.05, -0.31);
          }
          // Tight closed combat fists on both hands (never overwrite with loose wrapCurl!)
          poseGrip("Left", "fist");
          poseGrip("Right", "fist");
        } else if (weaponPosture === "cuffed") {
          // Arrested handcuffed posture: both wrists locked together in front of waist + live-snapped 3D cuffs!
          group.updateMatrixWorld(true);
          const rArmBone = mixamoBone(group, "RightArm");
          const cuffScaleY = rArmBone
            ? THREE.MathUtils.clamp(group.worldToLocal(rArmBone.getWorldPosition(new THREE.Vector3())).y / 1.44, 0.78, 1.18)
            : 1.0;
          const cuffY = 0.98 * cuffScaleY;
          const rCuff = new THREE.Vector3(-0.056, cuffY, 0.23);
          const lCuff = new THREE.Vector3(0.056, cuffY, 0.23);
          applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1, rCuff, new THREE.Vector3(-0.42, cuffY, -0.05));
          applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1, lCuff, new THREE.Vector3(0.42, cuffY, -0.05));
          const neck = mixamoBone(group, "Neck");
          if (neck) neck.rotation.x += 0.22;
          orientActorHand("Left", -0.18, -0.45, 0.87, -0.96, 0.12, -0.24);
          orientActorHand("Right", 0.18, -0.45, 0.87, 0.96, 0.12, -0.24);
          poseGrip("Left", "light");
          poseGrip("Right", "light");
          // Snap the 3D silver handcuffs directly onto the live midpoint of the actual LeftHand & RightHand wrists!
          const cuffs = group.getObjectByName("player-arrest-cuffs");
          const rHandBone = mixamoBone(group, "RightHand");
          const lHandBone = mixamoBone(group, "LeftHand");
          if (cuffs && rHandBone && lHandBone) {
            group.updateMatrixWorld(true);
            const rW = group.worldToLocal(rHandBone.getWorldPosition(new THREE.Vector3()));
            const lW = group.worldToLocal(lHandBone.getWorldPosition(new THREE.Vector3()));
            cuffs.position.copy(rW).lerp(lW, 0.5);
            cuffs.position.y += 0.015;
            cuffs.rotation.set(0.18, Math.atan2(rW.z - lW.z, lW.x - rW.x), 0);
          }
        }
      }
      // M07/M08 Living Facial Expressions, Eye Blink, Chewing Jaw & Natural Breathing Micro-Motion
      expressionClock += dt;
      if (cachedFaceMorphMeshes === null) {
        cachedFaceMorphMeshes = [];
        group.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.morphTargetDictionary && obj.morphTargetInfluences) {
            cachedFaceMorphMeshes!.push(obj);
          }
        });
      }
      const blinkCycle = expressionClock % 4.3;
      const blinkVal = blinkCycle > 4.12 ? Math.sin(((blinkCycle - 4.12) / 0.18) * Math.PI) : 0;
      const chewVal = facialExpression === "eating" ? Math.max(0, Math.sin(expressionClock * 11.5)) * 0.42 : 0;
      const studioSculpt = group.userData.__studioSculpt as
        | { smile: number; eyeWide: number; eyeSquint: number; noseSneer: number; mouthStretch: number; mouthPucker: number; jawOpen: number; jawScaleX: number; noseDepthZ: number; shoulderWidth: number }
        | undefined;
      const studioSmile = studioSculpt?.smile ?? (typeof group.userData.__studioSmile === "number" ? group.userData.__studioSmile : 0.07);
      const smileVal = facialExpression === "happy" ? Math.max(0.65, studioSmile) : facialExpression === "eating" ? Math.max(0.25, studioSmile) : studioSmile;
      const frownVal = facialExpression === "angry" || facialExpression === "hurt" ? 0.6 : facialExpression === "tired" ? 0.28 : 0;
      const glanceWave = Math.sin(expressionClock * 0.44 + actorSeed) * 0.55 + Math.sin(expressionClock * 0.19 + actorSeed * 1.3) * 0.45;
      const eyeLookL = current === "idle" && facialExpression === "neutral" ? Math.max(0, glanceWave) * 0.24 : 0;
      const eyeLookR = current === "idle" && facialExpression === "neutral" ? Math.max(0, -glanceWave) * 0.24 : 0;
      for (let mi = 0; mi < cachedFaceMorphMeshes.length; mi++) {
        const mesh = cachedFaceMorphMeshes[mi]!;
        const dict = mesh.morphTargetDictionary!;
        const inf = mesh.morphTargetInfluences!;
        const setMorph = (keys: readonly string[], target: number) => {
          for (let ki = 0; ki < keys.length; ki++) {
            const idx = dict[keys[ki]!];
            if (idx !== undefined) {
              inf[idx] = THREE.MathUtils.damp(inf[idx] ?? 0, target, 12, dt);
            }
          }
        };
        setMorph(["eyeBlinkLeft", "eyeBlinkRight", "blink", "eyesClosed"], facialExpression === "tired" ? Math.max(blinkVal, 0.35) : blinkVal);
        setMorph(["mouthSmile", "mouthSmileLeft", "mouthSmileRight", "smile"], smileVal);
        setMorph(["jawOpen", "mouthOpen"], Math.max(studioSculpt?.jawOpen ?? 0, facialExpression === "hurt" ? 0.35 : chewVal));
        setMorph(["browDownLeft", "browDownRight", "mouthFrownLeft", "mouthFrownRight"], frownVal);
        setMorph(["eyeLookOutLeft", "eyeLookInRight"], eyeLookL);
        setMorph(["eyeLookInLeft", "eyeLookOutRight"], eyeLookR);
        if (studioSculpt) {
          setMorph(["eyeWideLeft", "eyeWideRight", "surprised"], studioSculpt.eyeWide);
          setMorph(["eyeSquintLeft", "eyeSquintRight"], studioSculpt.eyeSquint);
          setMorph(["noseSneerLeft", "noseSneerRight"], studioSculpt.noseSneer);
          setMorph(["mouthStretchLeft", "mouthStretchRight"], studioSculpt.mouthStretch);
          setMorph(["mouthPucker", "mouthFunnel"], studioSculpt.mouthPucker);
        }
      }
      if (studioSculpt) {
        const shBone = mixamoBone(group, "Spine2");
        if (shBone) shBone.scale.set(studioSculpt.shoulderWidth, 1, 1);
        const hdBone = mixamoBone(group, "Head");
        if (hdBone) hdBone.scale.set(studioSculpt.jawScaleX, 1, studioSculpt.noseDepthZ);
      }
      const exprHead = mixamoBone(group, "Head");
      const exprSpine2 = mixamoBone(group, "Spine2");
      const freeStanding =
        !collapsedActive &&
        cqcGrappleBlend < 0.05 &&
        !alignSeat &&
        bikeCadence === 0 &&
        sportsPoseMode === "none" &&
        weaponPosture === "none" &&
        gestureTimer <= 0 &&
        !lyingDown &&
        !selfieHold &&
        currentDuckAmount < 0.05 &&
        currentProneBlend < 0.05;
      if (freeStanding && (current === "walk" || current === "run")) {
        // Natural human gait biomechanics: preserve organic pelvic weight-shift (Trendelenburg tilt)
        // and shoulder-pelvis counter-rotation while taming only extreme Running.glb whip, plus subtle
        // forward momentum lean so walking & running never look like stiff vertical tin-soldier marching!
        const isRun = current === "run";
        const hipsB = mixamoBone(group, "Hips");
        const spineB = mixamoBone(group, "Spine");
        const spine1B = mixamoBone(group, "Spine1");
        const spine2B = mixamoBone(group, "Spine2");
        const neckB = mixamoBone(group, "Neck");
        const headB = mixamoBone(group, "Head");
        if (hipsB) {
          hipsB.rotation.z *= isRun ? 0.44 : 0.64;
          hipsB.rotation.y *= isRun ? 0.48 : 0.68;
        }
        if (spineB) {
          spineB.rotation.y *= isRun ? 0.42 : 0.64;
          spineB.rotation.z *= isRun ? 0.32 : 0.52;
          spineB.rotation.x += isRun ? 0.072 : 0.028;
        }
        if (spine1B) {
          spine1B.rotation.y *= isRun ? 0.56 : 0.74;
          spine1B.rotation.z *= isRun ? 0.40 : 0.58;
        }
        if (spine2B) {
          spine2B.rotation.y *= isRun ? 0.70 : 0.80;
          spine2B.rotation.z *= isRun ? 0.46 : 0.64;
        }
        // Stabilize horizon gaze gently without freezing head like a gyroscope
        const torsoYaw = (hipsB?.rotation.y ?? 0) + (spineB?.rotation.y ?? 0) + (spine1B?.rotation.y ?? 0) + (spine2B?.rotation.y ?? 0);
        if (neckB) {
          neckB.rotation.y = neckB.rotation.y * (isRun ? 0.16 : 0.30) - torsoYaw * 0.32;
          neckB.rotation.z *= isRun ? 0.18 : 0.32;
          neckB.rotation.x -= isRun ? 0.036 : 0.014;
        }
        if (headB) {
          headB.rotation.y = headB.rotation.y * (isRun ? 0.14 : 0.26) - torsoYaw * 0.40;
          headB.rotation.z *= isRun ? 0.16 : 0.28;
          headB.rotation.x -= isRun ? 0.032 : 0.012;
        }
        // Smooth continuous Mixamo-only running elbow flexion (prevents sudden 1.12 threshold snap!)
        if (isRun && !umbrellaActive && !isAthleticHero) {
          const lFore = mixamoBone(group, "LeftForeArm");
          const rFore = mixamoBone(group, "RightForeArm");
          if (lFore && lFore.rotation.z < 1.18) {
            const t = THREE.MathUtils.clamp((1.18 - lFore.rotation.z) / 0.65, 0, 1);
            lFore.rotation.z += t * t * 0.38;
          }
          if (rFore && rFore.rotation.z > -1.18) {
            const t = THREE.MathUtils.clamp((rFore.rotation.z + 1.18) / 0.65, 0, 1);
            rFore.rotation.z -= t * t * 0.38;
          }
        }
        // Eliminate bow-legged ("罗圈腿") outward knee flare while keeping natural hip weight-transfer
        // (`0.30` abduction freedom instead of `0.12` locked rail) and a true 1-DOF sagittal knee hinge.
        for (let li = 0; li < locoLegStabilizers.length; li++) {
          const { upLeg, leg, upRestQ, upRestInvQ, upSlant, lgSlant } = locoLegStabilizers[li]!;
          _legDeltaQ.copy(upRestInvQ).multiply(upLeg.quaternion);
          _legEuler.setFromQuaternion(_legDeltaQ, "XYZ");
          _legEuler.y *= 0.22;
          _legEuler.z = upSlant + (_legEuler.z - upSlant) * 0.30;
          _legDeltaQ.setFromEuler(_legEuler);
          upLeg.quaternion.copy(upRestQ).multiply(_legDeltaQ);

          _legEuler.setFromQuaternion(leg.quaternion, "XYZ");
          _legEuler.y = 0;
          _legEuler.z = lgSlant;
          leg.quaternion.setFromEuler(_legEuler);
        }
      }
      if (freeStanding) {
        // Context-aware living human hand cascade (never static plastic mannequin hands!):
        //   - idle: soft anatomical flexor resting arcade with gentle asynchronous breathing micro-relaxation
        //   - walk: natural resting arcade + pendulum follow-through coupled to actual arm-swing phase
        //   - run:  athletic half-closed runner's hand cup (~1.82x resting curl)
        //   - crouch: alert athletic curved hands (~1.35x)
        const baseCurlTarget =
          current === "run"
            ? 1.82
            : currentDuckAmount > 0.15
              ? 1.35
              : current === "walk"
                ? 1.10
                : 0.96;
        smoothLocoFingerCurl = THREE.MathUtils.damp(smoothLocoFingerCurl, baseCurlTarget, 9, dt);
        const lArmSwing = current === "walk" || current === "run"
          ? THREE.MathUtils.clamp((mixamoBone(group, "LeftArm")?.rotation.x ?? 0) * 0.22, -0.18, 0.18)
          : Math.sin(expressionClock * 1.15 + actorSeed) * 0.07;
        const rArmSwing = current === "walk" || current === "run"
          ? THREE.MathUtils.clamp((mixamoBone(group, "RightArm")?.rotation.x ?? 0) * 0.22, -0.18, 0.18)
          : Math.sin(expressionClock * 1.15 + actorSeed + 1.7) * 0.07;
        poseGrip("Left", "light", smoothLocoFingerCurl + lArmSwing);
        if (!umbrellaActive) poseGrip("Right", "light", smoothLocoFingerCurl + rArmSwing);
      }
      if (freeStanding && current === "idle") {
        // Natural human Contrapposto standing stance (breaks stiff symmetric soldier-at-attention posture!):
        // Each character shifts weight subtly onto one supporting hip in a slow S-curve counter-balanced by the spine.
        if (currentDuckAmount < 0.05) {
          const dominantSide = (actorSeed % 2 === 0 ? 1 : -1);
          const weightShift = dominantSide * (0.65 + 0.35 * Math.sin(expressionClock * 0.21 + actorSeed * 0.73));
          const hipsIdle = mixamoBone(group, "Hips");
          const spineIdle = mixamoBone(group, "Spine");
          const spine1Idle = mixamoBone(group, "Spine1");
          if (hipsIdle) hipsIdle.rotation.z += 0.026 * weightShift;
          if (spineIdle) spineIdle.rotation.z -= 0.018 * weightShift;
          if (spine1Idle) spine1Idle.rotation.z -= 0.010 * weightShift;
        }
        // Keep both shoe soles planted 100% flat on the floor (eliminates Standing_Idle heel-lift / tiptoe!)
        for (let fi = 0; fi < idleFootLevelers.length; fi++) {
          const { foot, toe, soleUpLocal, toeRestQ } = idleFootLevelers[fi]!;
          if (!foot.parent) continue;
          foot.getWorldQuaternion(_footWorldQ);
          _footCurUp.copy(soleUpLocal).applyQuaternion(_footWorldQ).normalize();
          if (_footCurUp.y > 0.35 && _footCurUp.y < 0.9999) {
            _footLevelQ.setFromUnitVectors(_footCurUp, _footUpWorld);
            foot.parent.getWorldQuaternion(_footParentQ).invert();
            foot.quaternion.copy(_footParentQ.multiply(_footLevelQ).multiply(_footWorldQ));
          }
          if (toe && toeRestQ) {
            toe.quaternion.copy(toeRestQ);
          }
        }
        // Keep arms ~4 cm clear of the thighs at idle so fingers never clip into jeans.
        const lArm = mixamoBone(group, "LeftArm");
        const rArm = mixamoBone(group, "RightArm");
        if (lArm) lArm.rotation.x -= 0.075;
        if (rArm && !umbrellaActive) rArm.rotation.x -= 0.075;
      }
      if (exprSpine2 && !alignSeat && current === "idle" && weaponPosture === "none" && !weaponAiming) {
        exprSpine2.rotation.x += Math.sin(expressionClock * 2.1) * (facialExpression === "tired" ? 0.028 : 0.012);
      }
      if (exprHead && !alignSeat && sportsPoseMode === "none") {
        if (facialExpression === "tired") {
          exprHead.rotation.x += 0.14;
        } else if (facialExpression === "happy") {
          exprHead.rotation.z += Math.sin(expressionClock * 1.8) * 0.04;
        } else if (facialExpression === "hurt") {
          exprHead.rotation.x -= 0.09;
        } else if (facialExpression === "focused" || facialExpression === "angry") {
          exprHead.rotation.x += 0.06;
        } else if (freeStanding && current === "idle") {
          exprHead.rotation.x -= 0.06;
          exprHead.rotation.y += glanceWave * 0.09;
        }
      }
      // Auto-equip diverse umbrellas (~70%) or waterproof hooded raincoats (~30%, and 100% for bike/scooter riders!)
      // on EVERY street NPC across the entire world whenever it rains!
      const worldRain = isWorldRaining();
      let sheltered = false;
      if (worldRain || umbrellaMesh || raincoatMesh) {
        for (let node=group.parent; node; node=node.parent) {
          if (node.userData.sheltered) { sheltered=true; break; }
        }
      }
      const onHorseback = bikeCadence > 0 && bikeVehicleName === "马匹";
      if (onHorseback) {
        umbrellaActive = false;
        raincoatActive = false;
      } else if (!manualRainGearOverride) {
        if (worldRain && !sheltered && sportsPoseMode === "none" && weaponPosture === "none") {
          const preferCoat = bikeCadence > 0 || group.userData.carriesTote ||
            !mixamoBone(group,"RightHand") || (actorSeed % 10) < 3;
          if (preferCoat) {
            umbrellaActive = false;
            if (!raincoatMesh) {
              raincoatStyleIdx = 0;
              raincoatMesh = buildRaincoatMesh(NPC_RAINCOAT_CATALOG[raincoatStyleIdx]!, raincoatFitter);
              group.add(raincoatMesh);
            }
            raincoatActive = true;
          } else {
            raincoatActive = false;
            if (!umbrellaMesh) {
              umbrellaStyleIdx = actorSeed % UMBRELLA_CATALOG.length;
              umbrellaMesh = buildUmbrellaMesh(UMBRELLA_CATALOG[umbrellaStyleIdx]!);
              group.add(umbrellaMesh);
            }
            umbrellaActive = true;
          }
        } else {
          umbrellaActive = false;
          raincoatActive = false;
        }
      }
      if (isPlayerActor) updateToteGrip(group, freeStanding && !umbrellaActive && umbrellaOpenProgress <= 0.012);
      if (raincoatMesh) {
        raincoatMesh.visible = !sheltered && raincoatActive && !collapsedActive && sportsPoseMode === "none";
        if (raincoatMesh.visible) fitRaincoat?.(Boolean(alignSeat) || bikeCadence > 0, expressionClock);
      }
      // Realistic right-arm IK + live RightHand bone anchoring for held umbrella (auto-hides when seated/armed/in sport)
      if (umbrellaMesh) {
        const canHoldUmbrella = !sheltered && !collapsedActive && !group.userData.carriesTote && (umbrellaActive || umbrellaOpenProgress > 0.01) && !alignSeat && sportsPoseMode === "none" && weaponPosture === "none";
        const openTarget = umbrellaActive ? 1 : 0;
        umbrellaOpenProgress = THREE.MathUtils.damp(umbrellaOpenProgress, openTarget, umbrellaActive ? 8 : 5.5, dt);
        const canopyAssembly = umbrellaMesh.getObjectByName("umbrella-canopy-assembly");
        if (canopyAssembly) canopyAssembly.scale.setScalar(Math.max(0.015, umbrellaOpenProgress));
        umbrellaMesh.visible = canHoldUmbrella && umbrellaOpenProgress > 0.012;
        if (canHoldUmbrella && umbrellaOpenProgress > 0.012) {
          const swayX = Math.sin(expressionClock * 2.4) * 0.016;
          const swayY = Math.cos(expressionClock * 4.8) * 0.010;
          // The umbrella group's origin is the grip centre. Drive the wrist
          // just below that point so the handle passes through the palm,
          // instead of pinning the end of the handle to the wrist joint.
          // Natural thumb-up umbrella fist: knuckles point forward/inward, the
          // palm faces the body midline and the shaft runs vertically through
          // the closed fingers. The wrist sits BEHIND the grip along the fist.
          const grip = _spTarget.set(-0.20 + swayX, 1.30 + swayY, 0.26);
          const wrist = _spPole.copy(grip)
            .addScaledVector(_umbrellaFistForwardLocal, -0.075)
            .addScaledVector(_umbrellaPalmLocal, -0.018);
          applyCyclingLimbIK(
            group,
            "Right",
            "Arm",
            "ForeArm",
            "Hand",
            -1,
            wrist,
            _umbrellaPole,
            false,
          );
          // Keep the shaft vertical through the palm. The middle finger axis
          // points inward toward the chest, perpendicular to the shaft; aiming
          // it up the shaft leaves the palm edge-on and never looks like a grip.
          // Curl the fingers first (bind pose × curl, so the result never depends
          // on whatever the locomotion clip left in the finger bones). The curled
          // middle fingertip then tells us which side of the hand is the palm.
          for (const entry of umbrellaGripFingerBones) {
            const curl = _umbrellaFingerCurl.get(entry.digit);
            if (!curl) continue;
            const a = curl[entry.joint - 1]!;
            if (entry.digit === "Thumb") {
              // Keep the proven thumb wrap (absolute) — stacking it on the bind
              // pose twisted the thumb into a "thumbs-up" spike.
              entry.bone.rotation.x = a;
              entry.bone.rotation.z = [-0.42, -0.18, -0.05][entry.joint - 1]!;
              continue;
            }
            _umbrellaCurlEuler.set(a, 0, 0);
            entry.bone.quaternion.copy(entry.rest).multiply(_umbrellaCurlQuaternion.setFromEuler(_umbrellaCurlEuler));
          }
          const rHandBone = mixamoBone(group, "RightHand");
          const rKnuckle = mixamoBone(group, "RightHandMiddle1");
          const rFingertip = mixamoBone(group, "RightHandMiddle3");
          if (rHandBone && rKnuckle) {
            // Parent the prop to the hand itself. Its origin is the handle's
            // grip point, so the shaft cannot drift away as the wrist animates.
            if (umbrellaMesh.parent !== rHandBone) rHandBone.attach(umbrellaMesh);
            rHandBone.getWorldPosition(_umbrellaWristWorld);
            rKnuckle.getWorldPosition(_umbrellaKnuckleWorld);
            group.getWorldQuaternion(_umbrellaGroupWorldQuaternion);
            // 1) Point the knuckles forward + slightly inward (horizontal).
            _umbrellaFingerDirection.copy(_umbrellaFistForwardLocal).applyQuaternion(_umbrellaGroupWorldQuaternion);
            _umbrellaVerticalTarget.copy(_umbrellaWristWorld).add(_umbrellaFingerDirection);
            // These world-space reads update only the hand and its ancestors.
            aimBoneAt(rHandBone, rKnuckle, _umbrellaVerticalTarget);
            rHandBone.getWorldPosition(_umbrellaWristWorld);
            rKnuckle.getWorldPosition(_umbrellaKnuckleWorld);
            const fistAxis = _umbrellaFistAxis.subVectors(_umbrellaKnuckleWorld, _umbrellaWristWorld).normalize();
            // 2) Roll the hand about its own axis so the palm faces the body midline
            //    (thumb up). Without this the palm faced the ground and the shaft
            //    stuck out of the back of the hand.
            const desiredPalm = _umbrellaDesiredPalm.copy(_umbrellaPalmLocal).applyQuaternion(_umbrellaGroupWorldQuaternion);
            desiredPalm.addScaledVector(fistAxis, -desiredPalm.dot(fistAxis)).normalize();
            if (rFingertip) {
              rFingertip.getWorldPosition(_umbrellaChestWorld);
              const curPalm = _umbrellaCurrentPalm.subVectors(_umbrellaChestWorld, _umbrellaKnuckleWorld);
              curPalm.addScaledVector(fistAxis, -curPalm.dot(fistAxis));
              if (curPalm.lengthSq() > 1e-8 && desiredPalm.lengthSq() > 1e-8) {
                curPalm.normalize();
                const angle = Math.atan2(
                  _umbrellaRollCross.crossVectors(curPalm, desiredPalm).dot(fistAxis),
                  curPalm.dot(desiredPalm),
                );
                _umbrellaRollQuaternion.setFromAxisAngle(fistAxis, angle);
                rHandBone.getWorldQuaternion(_umbrellaHandWorldQuaternion);
                _umbrellaHandWorldQuaternion.premultiply(_umbrellaRollQuaternion);
                rHandBone.parent!.getWorldQuaternion(_umbrellaParentWorldQuaternion).invert();
                rHandBone.quaternion.copy(_umbrellaParentWorldQuaternion.multiply(_umbrellaHandWorldQuaternion));
                rHandBone.updateMatrixWorld(true);
              }
            }
            // 3) Seat the shaft in the HOLE of the closed fist. The hole is ringed
            //    by knuckle → middle joints → fingertip → palm, so average all of
            //    them (fingertip extrapolated when the rig has no end bone).
            //    Joints alone bias the point forward ONTO the fingers.
            rHandBone.updateMatrixWorld(true);
            rKnuckle.getWorldPosition(_umbrellaKnuckleWorld);
            const m2 = mixamoBone(group, "RightHandMiddle2");
            const m3 = mixamoBone(group, "RightHandMiddle3");
            const m4 = mixamoBone(group, "RightHandMiddle4");
            if (m2 && m3) {
              const p2 = m2.getWorldPosition(_umbrellaRingPoint);
              const p3 = m3.getWorldPosition(_umbrellaCurrentPalm);
              const tip = m4 ? m4.getWorldPosition(_umbrellaChestWorld) : _umbrellaChestWorld.subVectors(p3, p2).multiplyScalar(0.85).add(p3);
              const palmPt = _umbrellaRollCross.copy(_umbrellaKnuckleWorld).addScaledVector(desiredPalm, 0.03).addScaledVector(fistAxis, -0.012);
              _umbrellaPalmWorld.copy(_umbrellaKnuckleWorld).add(p2).add(p3).add(tip).add(palmPt).multiplyScalar(1 / 5);
            } else {
              _umbrellaPalmWorld.copy(_umbrellaKnuckleWorld).addScaledVector(desiredPalm, 0.024);
            }
            rHandBone.worldToLocal(_umbrellaPalmWorld);
            umbrellaMesh.position.copy(_umbrellaPalmWorld);
            _umbrellaEuler.set(-0.08 + swayY * 1.2, 0, -0.05 + swayX * 1.4);
            _umbrellaWorldQuaternion.setFromEuler(_umbrellaEuler);
            rHandBone.getWorldQuaternion(_umbrellaHandWorldQuaternion).invert();
            umbrellaMesh.quaternion.copy(_umbrellaHandWorldQuaternion.multiply(_umbrellaWorldQuaternion));
          } else {
            if (rHandBone) {
              if (umbrellaMesh.parent !== rHandBone) rHandBone.attach(umbrellaMesh);
              rHandBone.getWorldPosition(_umbrellaWristWorld);
              _umbrellaPalmWorld.copy(_umbrellaFistForwardLocal).multiplyScalar(.065)
                .applyQuaternion(group.getWorldQuaternion(_umbrellaGroupWorldQuaternion)).add(_umbrellaWristWorld);
              umbrellaMesh.position.copy(rHandBone.worldToLocal(_umbrellaPalmWorld));
              umbrellaMesh.quaternion.copy(rHandBone.getWorldQuaternion(_umbrellaHandWorldQuaternion).invert());
            } else umbrellaMesh.visible = false;
          }
        }
      }
      // ── Live Facial Expressions (Morph Targets), Natural Blinking, Breathing & Refined Human Posture ──
      {
        // Per-actor desynchronized biological clock so street crowds NEVER blink, breathe, or turn heads in robotic unison!
        const nowS = expressionClock + (actorSeed % 997) * 0.618;
        // Cache morph-target meshes once on first frame (zero per-frame scene.traverse!)
        let morphMeshes = group.userData.__morphMeshes as THREE.Mesh[] | undefined;
        if (!morphMeshes) {
          morphMeshes = [];
          model.traverse((obj) => {
            if (obj instanceof THREE.Mesh && obj.morphTargetDictionary && obj.morphTargetInfluences) {
              morphMeshes!.push(obj);
            }
          });
          group.userData.__morphMeshes = morphMeshes;
        }
        // Natural asynchronous blink every ~4.1s (140ms crisp blink curve)
        const blinkCycle = nowS % 4.15;
        const blinkAmt = blinkCycle < 0.14 ? Math.sin((blinkCycle / 0.14) * Math.PI) : 0;
        const isEating =
          sportsPoseMode === "camp_eat" ||
          sportsPoseMode === "camp_eat_steak" ||
          sportsPoseMode === "camp_eat_oyster" ||
          sportsPoseMode === "camp_eat_wing" ||
          sportsPoseMode === "camp_eat_corn";
        const isDrinking = sportsPoseMode === "camp_drink_beer";
        const isCombat = weaponAiming || weaponActionTimer > 0 || (weaponPosture !== "none" && weaponPosture !== "cuffed");
        const isRelaxed = current === "sit" || lyingDown;

        const smileTarget = isEating || isDrinking ? 0.16 : isRelaxed ? 0.10 : 0.0;
        const jawTarget = isEating
          ? Math.max(0, Math.sin(nowS * 9.5)) * 0.24
          : isDrinking
            ? 0.10
            : 0.0;
        const browDownTarget = isCombat ? 0.35 : current === "run" ? 0.12 : 0.0;

        for (let mi = 0; mi < morphMeshes.length; mi++) {
          const mesh = morphMeshes[mi]!;
          const dict = mesh.morphTargetDictionary!;
          const inf = mesh.morphTargetInfluences!;
          const setM = (keys: readonly string[], val: number) => {
            for (let ki = 0; ki < keys.length; ki++) {
              const idx = dict[keys[ki]!];
              if (idx !== undefined && idx < inf.length) {
                inf[idx] = inf[idx]! + (val - inf[idx]!) * Math.min(1, dt * 14);
              }
            }
          };
          setM(["eyeBlinkLeft", "eyeBlinkRight", "eyesClosed", "Blink", "blink"], blinkAmt);
          setM(["mouthSmileLeft", "mouthSmileRight", "mouthSmile", "Smile", "smile"], smileTarget);
          setM(["jawOpen", "mouthOpen", "JawOpen"], jawTarget);
          setM(["browDownLeft", "browDownRight", "browFurrow"], browDownTarget);
          setM(["cheekSquintLeft", "cheekSquintRight"], smileTarget * 0.45);
        }

        // Subtle lifelike chest breathing + relaxed human sitting & standing shoulder posture
        const spineB = mixamoBone(group, "Spine1") ?? mixamoBone(group, "Spine");
        const neckB = mixamoBone(group, "Neck");
        const lArmB = mixamoBone(group, "LeftArm");
        const rArmB = mixamoBone(group, "RightArm");
        const breath = Math.sin(nowS * (current === "run" ? 4.4 : 1.85));
        if (spineB && !lyingDown && swimPoseMode === "none" && !isCombat && !alignSeat && bikeCadence === 0) {
          spineB.rotation.x += breath * (current === "run" ? 0.022 : 0.012);
          // Relaxed backrest recline when seated on indoor sofas/chairs (not driving)
          if (current === "sit" && !alignSeat && bikeCadence === 0 && sportsPoseMode === "none") {
            spineB.rotation.x -= 0.09;
          }
        }
        if (neckB && current === "idle" && sportsPoseMode === "none" && !weaponAiming && !lyingDown && !alignSeat && bikeCadence === 0) {
          // Non-periodic two-harmonic ambient human curiosity glance (zero metronome head-bob)
          neckB.rotation.y += (Math.sin(nowS * 0.37) * 0.6 + Math.sin(nowS * 0.16 + 1.3) * 0.4) * 0.055;
        }
        // Relax stiff wide elbows when seated on chairs/benches
        if (
          current === "sit" &&
          sportsPoseMode === "none" &&
          weaponPosture === "none" &&
          !weaponAiming &&
          !alignSeat &&
          bikeCadence === 0 &&
          !lyingDown &&
          swimPoseMode === "none"
        ) {
          if (lArmB) lArmB.rotation.z += 0.14;
          if (rArmB) rArmB.rotation.z -= 0.14;
        }
      }
      if (gestureTimer > 0) {
        gestureTimer = Math.max(0, gestureTimer - dt);
        // Only cancel full-body seated/lying poses when starting to walk/run; upper-body social emotes
        // (wave, cheer, clap, greet, look, text) play smoothly over walking, running, and jumping!
        const movedToStand =
          (activeGestureKind === "sit" || activeGestureKind === "lie") &&
          (current === "walk" || current === "run" || current === "jump");
        if (gestureTimer <= 0 || movedToStand || weaponActionTimer > 0) {
          gestureTimer = 0;
          activeGestureKind = null;
          upperGestureLoop = false;
          if (activeUpperAction) {
            activeUpperAction.stop();
            activeUpperAction = null;
          }
          if (activeMocapAction) {
            const resume = actions.get(lastLocomotion) ?? actions.get("idle");
            if (resume) {
              resume.reset().play();
              activeMocapAction.crossFadeTo(resume, 0.18, false);
            } else {
              activeMocapAction.fadeOut(0.18);
            }
            activeMocapAction = null;
          }
          if (phoneProp) {
            phoneProp.removeFromParent();
            phoneProp = null;
          }
        }
      }
      // ── Anatomical Hit-Zone Flinch, 3D CQC Takedown Grapple & Multi-Joint Biomechanical Collapse ──
      if (hitFlinchTimer > 0 && !collapsedActive) {
        hitFlinchTimer = Math.max(0, hitFlinchTimer - dt);
        const dur = hitFlinchZone === "leg" ? 0.56 : 0.44;
        const p = Math.sin(THREE.MathUtils.clamp(hitFlinchTimer / dur, 0, 1) * Math.PI);
        const spineB = mixamoBone(group, "Spine");
        const spine1B = mixamoBone(group, "Spine1");
        const neckB = mixamoBone(group, "Neck");
        const headB = mixamoBone(group, "Head");
        if (hitFlinchZone === "head") {
          if (neckB) {
            neckB.rotation.x -= 0.42 * p;
            neckB.rotation.y += 0.34 * hitFlinchSide * p;
          }
          if (headB) {
            headB.rotation.x -= 0.36 * p;
            headB.rotation.z += 0.24 * hitFlinchSide * p;
          }
          if (spine1B) spine1B.rotation.x -= 0.18 * p;
        } else if (hitFlinchZone === "torso") {
          if (spineB) {
            spineB.rotation.x += 0.34 * p;
            spineB.rotation.y += 0.28 * hitFlinchSide * p;
          }
          if (spine1B) spine1B.rotation.x += 0.26 * p;
          if (headB) headB.rotation.x += 0.20 * p;
          if (
            weaponPosture === "none" && p > 0.20 && cqcGrappleRole === "none" &&
            !alignSeat && !bench && !sitActionActive && bikeCadence === 0 && sportsPoseMode === "none" &&
            !umbrellaActive && umbrellaOpenProgress <= 0.01 && !group.userData.carriesTote
          ) {
            group.updateMatrixWorld(true);
            applyCyclingLimbIK(
              group,
              "Left",
              "Arm",
              "ForeArm",
              "Hand",
              1,
              _spTarget.set(-0.02 * hitFlinchSide, 1.19, 0.21),
              _spPole.set(0.32, 1.05, 0.04),
            );
            applyCyclingLimbIK(
              group,
              "Right",
              "Arm",
              "ForeArm",
              "Hand",
              -1,
              _spTarget.set(-0.18, 0.96, 0.12),
              _spPole.set(-0.34, 1.00, -0.10),
            );
            poseGrip("Left", "light", 1.75);
            poseGrip("Right", "light", 1.55);
          }
        } else {
          model.position.y -= 0.17 * p;
          const legBone = mixamoBone(group, hitFlinchSide >= 0 ? "RightLeg" : "LeftLeg");
          const upLegBone = mixamoBone(group, hitFlinchSide >= 0 ? "RightUpLeg" : "LeftUpLeg");
          if (upLegBone) upLegBone.rotation.x -= 0.38 * p;
          if (legBone) legBone.rotation.x += 0.72 * p;
          if (spineB) spineB.rotation.x += 0.22 * p;
        }
      }

      cqcGrappleBlend = THREE.MathUtils.damp(cqcGrappleBlend, cqcGrappleRole !== "none" && !collapsedActive ? 1 : 0, 14, dt);
      if (cqcGrappleBlend > 0.01 && !collapsedActive) {
        const gb = cqcGrappleBlend;
        const shake = Math.sin(expressionClock * 26) * 0.055 * cqcGrappleStruggle;
        const spineB = mixamoBone(group, "Spine");
        const spine1B = mixamoBone(group, "Spine1");
        const lLegB = mixamoBone(group, "LeftLeg");
        const rLegB = mixamoBone(group, "RightLeg");
        const lUpB = mixamoBone(group, "LeftUpLeg");
        const rUpB = mixamoBone(group, "RightUpLeg");
        if (cqcGrappleRole === "officer_lock") {
          model.position.y -= 0.10 * gb;
          if (spineB) spineB.rotation.x += 0.30 * gb;
          if (spine1B) spine1B.rotation.y -= 0.14 * gb;
          if (lUpB) lUpB.rotation.x -= 0.36 * gb;
          if (lLegB) lLegB.rotation.x += 0.46 * gb;
          if (rUpB) rUpB.rotation.x += 0.22 * gb;
          group.updateMatrixWorld(true);
          applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
            _spTarget.set(0.13, 1.24 + shake, 0.57),
            _spPole.set(0.36, 1.08, 0.12));
          applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
            _spTarget.set(-0.02, 0.89 - shake, 0.52),
            _spPole.set(-0.34, 0.94, 0.10));
          poseGrip("Left", "wrap");
          poseGrip("Right", "wrap");
        } else if (cqcGrappleRole === "suspect_pinned") {
          model.position.y -= 0.14 * gb;
          if (spineB) {
            spineB.rotation.x += (0.42 + shake * 1.4) * gb;
            spineB.rotation.y += shake * 2.2 * gb;
          }
          if (spine1B) spine1B.rotation.x += 0.18 * gb;
          if (lUpB) lUpB.rotation.x -= 0.28 * gb;
          if (rUpB) rUpB.rotation.x -= 0.24 * gb;
          if (lLegB) lLegB.rotation.x += 0.42 * gb;
          if (rLegB) rLegB.rotation.x += 0.38 * gb;
          group.updateMatrixWorld(true);
          applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
            _spTarget.set(-0.05 + shake, 0.94, -0.18),
            _spPole.set(-0.36, 1.05, -0.22));
          applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
            _spTarget.set(0.08 - shake, 0.90, -0.16),
            _spPole.set(0.36, 1.02, -0.20));
          poseGrip("Left", "fist");
          poseGrip("Right", "fist");
        }
      }

      if (collapsedActive) {
        collapseProgress = Math.min(1, collapseProgress + dt * 1.85);
        const s1 = THREE.MathUtils.smoothstep(collapseProgress, 0.0, 0.45);
        const s2 = THREE.MathUtils.smoothstep(collapseProgress, 0.30, 1.0);
        model.position.y = THREE.MathUtils.lerp(modelBaseY, -0.36, s1 * (1 - s2)) + THREE.MathUtils.lerp(0, 0.115, s2);
        model.position.z = THREE.MathUtils.lerp(0, -0.44, s2);
        model.rotation.x = THREE.MathUtils.lerp(0, Math.PI * 0.48, s2);
        model.rotation.z = THREE.MathUtils.lerp(0, collapseSide * 0.42, s2);
        model.rotation.y = THREE.MathUtils.lerp(0, collapseSide * 0.22, s2);
        const spineB = mixamoBone(group, "Spine");
        const neckB = mixamoBone(group, "Neck");
        const headB = mixamoBone(group, "Head");
        const lUpB = mixamoBone(group, "LeftUpLeg");
        const rUpB = mixamoBone(group, "RightUpLeg");
        const lLegB = mixamoBone(group, "LeftLeg");
        const rLegB = mixamoBone(group, "RightLeg");
        const lArmB = mixamoBone(group, "LeftArm");
        const rArmB = mixamoBone(group, "RightArm");
        const lForeB = mixamoBone(group, "LeftForeArm");
        const rForeB = mixamoBone(group, "RightForeArm");
        if (spineB) {
          spineB.rotation.x += 0.48 * s1 * (1 - s2 * 0.65);
          spineB.rotation.z += collapseSide * 0.16 * s2;
        }
        if (neckB) neckB.rotation.y += collapseSide * 0.38 * s2;
        if (headB) headB.rotation.x -= 0.18 * s2;
        if (lUpB) {
          lUpB.rotation.x = THREE.MathUtils.lerp(lUpB.rotation.x, -0.95 * (1 - s2) - 0.28 * s2, s1);
          lUpB.rotation.z += 0.16 * s2;
        }
        if (rUpB) {
          rUpB.rotation.x = THREE.MathUtils.lerp(rUpB.rotation.x, -0.82 * (1 - s2) - 0.08 * s2, s1);
          rUpB.rotation.z -= 0.14 * s2;
        }
        if (lLegB) lLegB.rotation.x = THREE.MathUtils.lerp(lLegB.rotation.x, 1.45 * (1 - s2 * 0.52), s1);
        if (rLegB) rLegB.rotation.x = THREE.MathUtils.lerp(rLegB.rotation.x, 1.22 * (1 - s2 * 0.72), s1);
        if (lArmB) {
          lArmB.rotation.x = THREE.MathUtils.lerp(lArmB.rotation.x, -0.55, s2);
          lArmB.rotation.z = THREE.MathUtils.lerp(lArmB.rotation.z, 0.42, s2);
        }
        if (rArmB) {
          rArmB.rotation.x = THREE.MathUtils.lerp(rArmB.rotation.x, -0.32, s2);
          rArmB.rotation.z = THREE.MathUtils.lerp(rArmB.rotation.z, -0.48, s2);
        }
        if (lForeB) lForeB.rotation.y = THREE.MathUtils.lerp(lForeB.rotation.y, 0.55, s2);
        if (rForeB) rForeB.rotation.y = THREE.MathUtils.lerp(rForeB.rotation.y, -0.68, s2);
      }

      // Smooth lie-down posture (flat on back for beach, grass, or glamping tent bed under duvet!)
      if (lyingDown && (current === "walk" || current === "run")) {
        lyingDown = false;
        lyingInBed = false;
        syncBedGear(false);
      }
      lieBlend = THREE.MathUtils.damp(lieBlend, lyingDown ? 1 : 0, 9, dt);
      if (lieBlend > 0.005) {
        model.rotation.x = -Math.PI * 0.5 * lieBlend;
        model.position.y = THREE.MathUtils.lerp(modelBaseY, lyingInBed ? 0.065 : 0.11, lieBlend);
        model.position.z = THREE.MathUtils.lerp(0, 0.78, lieBlend);
        const lUpLegL = mixamoBone(group, "LeftUpLeg");
        const rUpLegL = mixamoBone(group, "RightUpLeg");
        const lLegL = mixamoBone(group, "LeftLeg");
        const rLegL = mixamoBone(group, "RightLeg");
        const headL = mixamoBone(group, "Head");
        const keep = 1 - lieBlend;
        // Relax legs straight alongside the mattress
        if (lUpLegL) lUpLegL.rotation.x *= keep;
        if (rUpLegL) rUpLegL.rotation.x *= keep;
        if (lLegL) lLegL.rotation.x *= keep;
        if (rLegL) rLegL.rotation.x *= keep;
        if (headL) headL.rotation.x += 0.10 * lieBlend;
        if (lieBlend > 0.35) {
          // Use exact 2-bone IK to rest both hands snugly beside the hips/belly — NEVER splays out the sides of the duvet!
          group.updateMatrixWorld(true);
          applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
            _spTarget.set(0.16, 0.12, -0.02),
            _spPole.set(0.24, 0.06, -0.34));
          applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
            _spTarget.set(-0.16, 0.12, -0.02),
            _spPole.set(-0.24, 0.06, -0.34));
        }
      } else if (model.position.z !== 0 && !scubaGearActive && currentProneBlend <= 0.005) {
        model.position.z = 0;
      }
      // When sitting on the ground (no chair/bench/vehicle seat), lower hips onto the floor instead of hovering at chair height!
      // NEVER overwrite model.position.y here when crouching, prone, dodge-rolling, or seated lift is active!
      const isGroundSitting = !alignSeat && !bench && bikeCadence === 0 && !lyingDown && currentDuckAmount <= 0.005 && currentProneBlend <= 0.005 && activeMocapAction !== null && activeMocapAction === actions.get("sit");
      groundSitBlend = THREE.MathUtils.damp(groundSitBlend, isGroundSitting ? 1 : 0, 10, dt);
      if (groundSitBlend > 0.005 && lieBlend <= 0.005) {
        model.position.y = modelBaseY - 0.38 * groundSitBlend;
      }
      if (scubaGearActive) {
        group.updateWorldMatrix(true, false);
        for (const { start, end, mesh } of scubaSuitPanels) {
          group.worldToLocal(start.getWorldPosition(sleeveStart));
          group.worldToLocal(end.getWorldPosition(sleeveEnd));
          mesh.position.copy(sleeveStart).lerp(sleeveEnd, 0.5);
          sleeveEnd.sub(sleeveStart);
          mesh.scale.y = sleeveEnd.length() + 0.025;
          mesh.quaternion.setFromUnitVectors(sleeveAxis, sleeveEnd.normalize());
        }
      }
      const preFloorModelY = model.position.y;
      if (!collapsedActive && sampleSoles && hasFloorContact && freeStanding && !bench && !scubaGearActive &&
          jumpTimer <= 0 && dodgeRollTimer <= 0 && lieBlend <= 0.005 &&
          (current === "idle" || current === "walk" || current === "run")) {
        // Keep legs tracking naturally under the hip sockets (anatomical ~9.5-10.5cm hip width,
        // preventing wide bow-legged flare without clamping ankles onto a tightrope rail!).
        const stanceLimit = (current === "run" ? 0.090 : current === "walk" ? 0.096 : 0.106) * identityScale * buildScale[0];
        for (const { hip, foot, hipParent, footParent } of stanceLegs) {
          group.worldToLocal(foot.getWorldPosition(stanceFoot));
          const excess = stanceFoot.x - THREE.MathUtils.clamp(stanceFoot.x, -stanceLimit, stanceLimit);
          if (Math.abs(excess) < 0.003) continue;
          group.worldToLocal(hip.getWorldPosition(stanceHip));
          const drop = Math.max(0.36, stanceHip.y - stanceFoot.y);
          const angle = THREE.MathUtils.clamp(-Math.atan2(excess * 0.88, drop), -0.26, 0.26);
          foot.getWorldQuaternion(stanceFootRotation);
          stanceAxis.set(0, 0, 1).transformDirection(group.matrixWorld)
            .applyQuaternion(hipParent.getWorldQuaternion(stanceRotation).invert());
          hip.quaternion.premultiply(stanceRotation.setFromAxisAngle(stanceAxis, angle));
          foot.quaternion.copy(footParent.getWorldQuaternion(stanceRotation).invert().multiply(stanceFootRotation));
        }
        // Tuck wide A-pose / retargeted arm flare smoothly toward the ribs in actor-forward (+Z) space
        // during idle, walk, and run so arms hang and swing naturally close to the body!
        if (
          stanceArms.length > 0 &&
          sportsPoseMode === "none" &&
          weaponPosture === "none" &&
          !weaponAiming &&
          gestureTimer <= 0 &&
          !selfieHold &&
          !readingPhone &&
          !umbrellaActive &&
          activeMocapAction === null
        ) {
          const maxWristFlare = (current === "run" ? 0.038 : current === "walk" ? 0.034 : 0.028) * identityScale;
          for (const { arm, hand, armParent, sideSign } of stanceArms) {
            group.worldToLocal(arm.getWorldPosition(stanceShoulder));
            group.worldToLocal(hand.getWorldPosition(stanceWrist));
            const shoulderOut = Math.max(0.11, stanceShoulder.x * sideSign);
            const wristOut = stanceWrist.x * sideSign;
            const excessOut = wristOut - (shoulderOut + maxWristFlare);
            if (excessOut <= 0.004) continue;
            const armDrop = Math.max(0.26, stanceShoulder.y - stanceWrist.y);
            const inwardAngle = -sideSign * THREE.MathUtils.clamp(Math.atan2(excessOut * 0.90, armDrop), 0, 0.46);
            stanceAxis.set(0, 0, 1).transformDirection(group.matrixWorld)
              .applyQuaternion(armParent.getWorldQuaternion(stanceRotation).invert());
            arm.quaternion.premultiply(stanceRotation.setFromAxisAngle(stanceAxis, inwardAngle));
          }
          group.updateMatrixWorld(true);
        }
        if (isPlayerActor) {
          flatFootBlend = THREE.MathUtils.damp(flatFootBlend, current === "idle" ? 1 : 0, current === "idle" ? 13 : 24, dt);
          if (flatFootBlend > 0.01) sampleSoles.levelFeet(flatFootBlend);
        }
        const [left, right] = sampleSoles();
        const lowest = Math.min(left, right);
        // Keep the running flight phase around the calibrated standing origin.
        // In a walk cycle at least one sole always supports the body cleanly atop surface grain.
        const correction = 0.008 - lowest;
        const support = THREE.MathUtils.clamp(correction, -0.22, 0.18);
        const target = current === "run" ? Math.max(standingAdjustment, support) : support;
        floorAdjustment = THREE.MathUtils.damp(floorAdjustment, target, 27, dt);
        floorAdjustment = Math.max(floorAdjustment, support - 0.004);
        if (current !== "run") floorAdjustment = Math.min(floorAdjustment, support + 0.008);
        if (current === "idle") standingAdjustment = floorAdjustment;
        model.position.y += floorAdjustment;
      } else if (opts.streetPedestrian && freeStanding) {
        floorAdjustment = THREE.MathUtils.damp(floorAdjustment, 0, 10, dt);
        model.position.y += floorAdjustment;
      } else {
        floorAdjustment = 0;
        flatFootBlend = 0;
      }
      selfieHold?.update(dt);
      if (landSquashTimer > 0 && !alignSeat && bikeCadence === 0) {
        landSquashTimer = Math.max(0, landSquashTimer - dt);
        const p = landSquashTimer / 0.22;
        // Soft damped spring knee/hip absorption on touchdown (GTA 6 / ecctrl landing feel)
        const squash = Math.sin(p * Math.PI) * landSquashStrength;
        model.position.y -= squash * 0.14;
        const spine = mixamoBone(group, "Spine");
        if (spine) spine.rotation.x += squash * 0.18;
      }
      if (collapsedActive && hips && fallSupports.length) {
        // Settle the pelvis first. A bent wrist or knee cannot lift the
        // entire body. Rotate each penetrating limb around its parent joint.
        group.updateWorldMatrix(true,false);
        invGroupMatrix.copy(group.matrixWorld).invert();
        const hipY = hips.getWorldPosition(footPosition).applyMatrix4(invGroupMatrix).y;
        const rest = THREE.MathUtils.smoothstep(collapseProgress,.30,1);
        model.position.y += (.165-hipY)*rest;
        for (const {bone,radius} of fallSupports) {
          const pivot = bone.parent;
          if (!pivot || pivot===hips || !pivot.parent) continue;
          bone.getWorldPosition(footPosition).applyMatrix4(invGroupMatrix);
          if (footPosition.y >= radius) continue;
          pivot.getWorldPosition(fallPivot).applyMatrix4(invGroupMatrix);
          footPosition.sub(fallPivot);
          const len = footPosition.length();
          if (len < .001) continue;
          const y = THREE.MathUtils.clamp(radius-fallPivot.y,-len,len);
          fallGoal.set(footPosition.x,0,footPosition.z).setLength(Math.sqrt(Math.max(0,len*len-y*y)));
          fallGoal.y = y;
          if (fallGoal.lengthSq()<1e-8) continue;
          pivot.parent.getWorldQuaternion(fallParent).invert().multiply(group.getWorldQuaternion(fallDelta));
          fallDelta.setFromUnitVectors(footPosition.normalize().applyQuaternion(fallParent),
            fallGoal.normalize().applyQuaternion(fallParent));
          pivot.quaternion.premultiply(fallDelta);
        }
      }
      const deltaModelY = model.position.y - preFloorModelY;
      if (Math.abs(deltaModelY) > 1e-6) {
        const gunSock = group.getObjectByName("firearm-aim-socket");
        const offSock = group.getObjectByName("offhand-weapon-socket");
        if (gunSock) gunSock.position.y += deltaModelY;
        if (offSock) offSock.position.y += deltaModelY;
      }
      if (dodgeRollTimer > 0) {
        dodgeRollTimer = Math.max(0, dodgeRollTimer - dt);
        if (dodgeRollTimer <= 0) {
          const jump = actions.get("jump");
          if (jump) jump.timeScale = 1.0;
          landSquashTimer = 0.20;
          landSquashStrength = 0.55;
        }
      }
      if (jumpTimer > 0) {
        jumpTimer -= dt;
        if (jumpTimer <= 0) crossfadeTo(lastLocomotion);
      }
      playerShadow?.update();
    },
    dispose() {
      actorDisposed = true;
      group.userData.__actorDisposed = true;
      raincoatActive = false;
      umbrellaActive = false;
      fitRaincoat = undefined;
      if (raincoatMesh) {
        raincoatMesh.visible = false;
        raincoatMesh.removeFromParent();
        raincoatMesh = null;
      }
      if (umbrellaMesh) {
        umbrellaMesh.visible = false;
        umbrellaMesh.removeFromParent();
        umbrellaMesh = null;
      }
      playerShadow?.dispose();
      this.setReadingPhone?.(false);
      if (sportsHandProp && sportsHandPropKind === "rod") disposeFishingRod(sportsHandProp);
      selfieHold?.dispose();
      mixer.stopAllAction();
      disposeWearableTints(group);
      // Source GLTF geometry/materials are cached across actors. Dispose
      // only per-person material clones and accessory meshes here.
      for (const { suit } of scubaLinings) suit.dispose();
      scubaNeoprene?.dispose();
      for (const material of materialClones.values()) material.dispose();
      for (const texture of textureClones) texture.dispose();
      if (head) {
        const face = head.getObjectByName("npc-face-identity");
        if (face) disposeGroup(face as THREE.Group);
      }
      group.visible = false;
      group.removeFromParent();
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
  group.rotation.order = "YXZ";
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
      setActorHeading(group, angleRad);
    },
    setDuckAmount(_amount: number) {
      // primitive fallback no-op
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

const locomotionAxes = {
  LeftArm: "LeftForeArm", LeftForeArm: "LeftHand", LeftHand: "LeftHandMiddle1",
  RightArm: "RightForeArm", RightForeArm: "RightHand", RightHand: "RightHandMiddle1",
  LeftUpLeg: "LeftLeg", LeftLeg: "LeftFoot", LeftFoot: "LeftToeBase",
  RightUpLeg: "RightLeg", RightLeg: "RightFoot", RightFoot: "RightToeBase",
} as const;
let walkingSource: Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] } | undefined> | undefined;

function loadWalkingSource() {
  return walkingSource ??= gltfLoader.loadAsync(`${CHARACTER_DIR}/anims/${MIXAMO_CORE_CLIPS.walk}`)
    .catch(() => undefined);
}

/**
 * Keep the clip's limb directions while expressing its rotations in the new
 * joint frames. Same-name Mixamo joints can have different local child axes.
 * Cancel the parent's basis change so it doesn't accumulate down the limb.
 */
function remapLocomotionAxes(clip: THREE.AnimationClip, source: THREE.Object3D, target: THREE.Object3D) {
  const adjustments = new Map<THREE.Object3D, THREE.Quaternion>();
  for (const [joint, endpoint] of Object.entries(locomotionAxes)) {
    const bone = mixamoBone(target, joint);
    const targetChild = mixamoBone(target, endpoint);
    const sourceChild = mixamoBone(source, endpoint);
    if (!bone || targetChild?.parent !== bone || !sourceChild ||
        targetChild.position.lengthSq() < 1e-8 || sourceChild.position.lengthSq() < 1e-8) continue;
    adjustments.set(bone, new THREE.Quaternion().setFromUnitVectors(
      targetChild.position.clone().normalize(), sourceChild.position.clone().normalize(),
    ));
  }
  const rotation = new THREE.Quaternion();
  for (const track of clip.tracks) {
    if (!track.name.endsWith(".quaternion") || track.getValueSize() !== 4) continue;
    const joint = track.name.slice(0, -".quaternion".length);
    const bone = target.getObjectByName(joint);
    if (!bone) continue;
    const correction = adjustments.get(bone);
    const parent = bone.parent ? adjustments.get(bone.parent)?.clone().invert() : undefined;
    if (!correction && !parent) continue;
    for (let i = 0; i < track.values.length; i += 4) {
      rotation.fromArray(track.values, i);
      if (correction) rotation.multiply(correction);
      if (parent) rotation.premultiply(parent);
      rotation.normalize().toArray(track.values, i);
    }
  }
}

async function loadMixamoCoreClips(): Promise<ResolvedClips> {
  const [idle, walk, run, jump, sit] = await Promise.all([
    loadMixamoClipFile(`anims/${MIXAMO_CORE_CLIPS.idle}`),
    loadWalkingSource().then((gltf) => gltf?.animations[0]),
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

/** Same skeleton and PBR appearance, with unused vertices removed per material. */
export function loadStreetFemaleRig(): Promise<CharacterRig> {
  return loadCharacterRig("athletic_man");
}

async function loadRig(variant: CharacterVariant): Promise<CharacterRig> {
  const def = VARIANT_DEFS[variant];
  const url = def.winterUrl && getWorldTemperatureC() <= 18 ? def.winterUrl : def.url;
  try {
    const gltf = await gltfLoader.loadAsync(url);
    // NOTE: the character GLBs each embed one "mixamo.com" clip of their
    // own — it is NOT used. Locomotion always comes from the separate
    // anim GLBs (Mixamo) or the embedded clips (Quaternius).
    const clips = def.mixamo ? await loadMixamoCoreClips() : resolveClips(gltf.animations ?? []);
    if (!clips.idle && !clips.walk) {
      console.warn(`[world2] ${url} loaded but has no Idle/Walk clips — falling back`);
      return fallbackRig(variant);
    }
    let scale = def.scale;
    if (variant === "athletic_man" || variant === "athletic_woman_street" || variant === "senior_auntie") {
      const height = new THREE.Box3().setFromObject(gltf.scene, true).getSize(new THREE.Vector3()).y;
      scale = 1.56 / Math.max(0.1, height);
      // Supplement Jump and Sit from the Mixamo core clips, retargeting track names ("mixamorigHips" -> "Hips")
      const [jumpClip, sitClip] = await Promise.all([
        loadMixamoClipFile(`anims/${MIXAMO_CORE_CLIPS.jump}`),
        loadMixamoClipFile(`anims/${MIXAMO_CORE_CLIPS.sit}`),
      ]);
      const stripPrefix = (clip: THREE.AnimationClip | null, stripTranslation = false) => {
        if (!clip) return undefined;
        const c = clip.clone();
        c.tracks = c.tracks
          .filter((t) => !(stripTranslation && /Hips\.position$/.test(t.name)))
          .map((t) => {
            const clonedTrack = t.clone();
            clonedTrack.name = clonedTrack.name.replace(/^mixamorig:?/, "");
            return clonedTrack;
          });
        return c;
      };
      if (!clips.jump) clips.jump = stripPrefix(jumpClip, true);
      if (!clips.sit) clips.sit = stripPrefix(sitClip, true);
    } else if (def.mixamo) {
      if (def.stripBoneNumericSuffix) {
        gltf.scene.traverse((obj) => {
          if (obj.name && /^mixamorig:?.*_\d+$/.test(obj.name)) {
            obj.name = obj.name.replace(/_\d+$/, "");
          }
        });
      }
      const height = new THREE.Box3().setFromObject(gltf.scene, true).getSize(new THREE.Vector3()).y;
      scale = 1.62 / Math.max(0.1, height);
      const restHip = mixamoBone(gltf.scene, "Hips")?.position;
      if (def.stripMixamoPrefix) {
        for (const state of ["idle", "walk", "run", "jump", "sit"] as const) {
          const orig = clips[state];
          if (!orig) continue;
          const c = orig.clone();
          c.tracks = c.tracks.map((t) => {
            const clonedTrack = t.clone();
            clonedTrack.name = clonedTrack.name.replace(/^mixamorig:?/, "");
            return clonedTrack;
          });
          clips[state] = c;
        }
      }
      if (restHip) {
        const source = (await loadWalkingSource())?.scene;
        // Core clips were exported from the same 1.027 m rest hip. Retarget
        // translations as well as rotations for rigs authored at another scale.
        const sourceHipHeight = 1.0271474;
        const ratio = restHip.y / sourceHipHeight;
        for (const state of ["idle", "walk", "run", "jump", "sit"] as const) {
          const clip = clips[state]?.clone();
          const track = clip?.tracks.find((item) => /Hips\.position$/.test(item.name));
          if (!clip || !track) continue;
          const isLocomotion = state === "walk" || state === "run";
          if (source && (isLocomotion || state === "idle")) remapLocomotionAxes(clip, source, gltf.scene);
          for (let i = 0; i < track.values.length; i += 3) {
            // Lock horizontal X/Z hip translation on walk/run clips so Mixamo root-motion
            // or non-periodic Z drift NEVER causes stride-wrap stuttering ("一顿一顿的").
            track.values[i] = isLocomotion ? restHip.x : restHip.x + track.values[i]! * ratio * 0.25;
            track.values[i + 1] = track.values[i + 1]! * ratio;
            track.values[i + 2] = isLocomotion ? restHip.z : restHip.z + track.values[i + 2]! * ratio * 0.25;
          }
          clips[state] = isLocomotion ? closeMixamoCycle(clip, state) : clip;
        }
      }
    }
    let streetMorphs: ReturnType<typeof prepareStreetMorphs<ResolvedClips>> | undefined;
    let checkedStreetMorphs = false;
    return {
      kind: "glb",
      variant,
      url,
      createActor: (opts) => {
        if (!opts?.streetPedestrian || opts.playerShadow) return createGlbActor(gltf.scene, clips, scale, opts);
        if (!checkedStreetMorphs) {
          streetMorphs = prepareStreetMorphs(gltf.scene, clips);
          checkedStreetMorphs = true;
        }
        return createGlbActor(gltf.scene, streetMorphs?.clips ?? clips, scale, opts, streetMorphs?.applyTo);
      },
    };
  } catch (err) {
    console.warn(
      `[world2] character GLB not available (${url}) — falling back. ` +
        `Copy the GLBs into client/public/models/characters/ to use the rigged models.`,
      err,
    );
    return fallbackRig(variant);
  }
}

/** Mixamo missing -> Athletic Man / Remy high-detail GLB -> Quaternius -> primitives. */
async function fallbackRig(failed: CharacterVariant): Promise<CharacterRig> {
  if (failed === "michelle") return loadCharacterRig("athletic_man");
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
  /** GTA 6 / Sleeping Dogs gentle auto-follow camera: softly aligns behind facing when moving. */
  nudgeCameraYaw?: (targetYaw: number, dt: number, rate?: number) => void;
  /** Touch joystick vector, same convention as the legacy StreetStick:
   *  x = strafe right, y = forward, each -1..1. */
  stick: { x: number; y: number };
  autoForward?: () => boolean;
  walkTarget?: () => { x: number; z: number } | null;
  alignEscalator?: (forward: number) => number;
  groundMotion?: (position: Vec3Like) => number;
  onStopAutoForward?: () => void;
  playFootstep?: (running: boolean) => void;
  /** E / interact key — the caller supplies the context action. */
  onInteract?: (key: string) => void;
  /** When true (e.g. holding ADS or actively firing a gun), locks facing along camera crosshair while strafing/backing up. */
  isAimLocked?: () => boolean;
  /** When false (driving, a panel is open, inside a cutscene) input is ignored. */
  enabled?: () => boolean;
  walkSpeed?: number; // defaults to the walk clip speed
  runSpeed?: number; // defaults to the run clip speed
  onStanceChange?: (stance: "stand" | "crouch" | "prone") => void;
  /** Visual pavement deck offset above physics ground y=0 (roads, lane paint, sidewalks, plazas) so shoes never sink. */
  visualSurfaceOffset?: (x: number, z: number, physicsFootY: number) => number;
}

export interface CharacterController {
  update(dt: number, speedMultiplier?: number, timings?: Record<string, number>): void;
  dispose(): void;
  setActorVisible(v: boolean): void;
  /** Sync internal locomotion facing angle when ADS aim or bench sit rotates the actor. */
  syncFacing?(angleRad: number): void;
  /** True when the player is holding any WASD/arrow/joystick movement input. */
  hasMoveInput?(): boolean;
  readMoveInput(out: { x: number; y: number }): void;
  setStance?(stance: "stand" | "crouch" | "prone"): void;
  getStance?(): "stand" | "crouch" | "prone";
  position(): Vec3Like;
  readonly moving: boolean;
  readonly speed: number;
}

// Brisk open-world city walk & sprint speeds (m/s).
const WALK_SPEED = 3.2;
const RUN_SPEED = 10.5;

export function createCharacterController(opts: CharacterControllerOpts): CharacterController {
  const walkSpeed = opts.walkSpeed ?? WALK_SPEED;
  const runSpeed = opts.runSpeed ?? RUN_SPEED;
  const keys = new Set<string>();
  let facing = 0;
  let moving = false;
  let jogging = false;
  let stickRunning = false;
  let speed = 0;
  let stride = 0;
  let smoothedSurfaceLift = 0;
  const jumpFeel = new JumpFeelState();

  let stance: "stand" | "crouch" | "prone" = "stand";
  const applyStance = (next: "stand" | "crouch" | "prone") => {
    if (stance === next) return;
    stance = next;
    opts.body.setStance?.(stance);
    opts.actor.setDuckAmount?.(stance === "crouch" ? 0.92 : 0);
    opts.actor.setProne?.(stance === "prone");
    opts.onStanceChange?.(stance);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (e.repeat || e.defaultPrevented || (e.target instanceof HTMLElement &&
      (e.target.isContentEditable || e.target.matches("input, textarea, select") ||
        e.target.matches("button") && (k === " " || k === "enter")))) return;
    keys.add(k);
    if (k === " ") {
      e.preventDefault();
      if (opts.enabled?.() === false) return;
      if (stance !== "stand") {
        applyStance("stand");
        return;
      }
      jumpFeel.requestJump();
    }
    // Stances: C = Crouch (下蹲), Z = Prone/Crawl (匍匐), V = Dodge Roll, G/H = Gestures
    if (opts.enabled?.() !== false) {
      if (k === "g") opts.actor.playGesture?.("wave");
      else if (k === "h") opts.actor.playGesture?.("cheer");
      else if (k === "c") applyStance(stance === "crouch" ? "stand" : "crouch");
      else if (k === "z") applyStance(stance === "prone" ? "stand" : "prone");
      else if (k === "v") {
        applyStance("stand");
        opts.actor.playDodgeRoll?.();
        const yaw = opts.getCameraYaw();
        opts.body.move(-Math.sin(yaw), -Math.cos(yaw), runSpeed * 1.15);
      }
    }
    if (matchesKeyAction(e.key, "interact")) {
      if (opts.enabled?.() === false) return;
      if (!e.repeat) opts.onInteract?.(k);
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
    update(dt: number, speedMultiplier = 1, timings) {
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
      const assisted = enabled && Math.hypot(ix, iy) < 0.01 ? opts.walkTarget?.() : null;
      if (assisted) {
        const pos = opts.body.position();
        const x = assisted.x - pos.x, z = assisted.z - pos.z;
        const yaw = opts.getCameraYaw();
        const scale = Math.min(0.48 / Math.max(0.001, Math.hypot(x, z)), 1.6);
        ix = (x * Math.cos(yaw) - z * Math.sin(yaw)) * scale;
        iy = (-x * Math.sin(yaw) - z * Math.cos(yaw)) * scale;
      }
      const mag = Math.hypot(ix, iy);
      const stickMag = Math.hypot(opts.stick.x, opts.stick.y);
      stickRunning = stickMag > (stickRunning ? 0.72 : 0.84);
      const navRunMode = speedMultiplier > 1.2;
      const aimLocked = opts.isAimLocked?.() === true;
      const running = !assisted && !aimLocked && (keys.has("shift") || stickRunning || navRunMode) && stance === "stand";
      if (keys.has("shift") && !aimLocked && stance !== "stand" && mag > 0.1) applyStance("stand");
      const stanceSpeedMult = stance === "prone" ? 0.34 : stance === "crouch" ? 0.56 : 1;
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
        const aimLocked = opts.isAimLocked?.() === true;
        const targetFacing = aimLocked ? yaw + Math.PI : Math.atan2(dirX, dirZ);
        // Shortest-arc facing lerp: realistic weighty pivot when prone (no spinning like a top!),
        // crisp crosshair lock when ADS aiming/firing, athletic turn when crouched or standing.
        let d = targetFacing - facing;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        const turnRate = aimLocked ? 28 : stance === "prone" ? 5.5 : stance === "crouch" ? 11 : 16;
        facing += d * Math.min(1, dt * turnRate);
        opts.actor.setFacing(facing);
        // When prone, ease crawl speed while pivoting so the character turns on elbows/knees instead of sliding sideways
        const proneAlignMult = stance === "prone" ? 0.35 + 0.65 * Math.max(0, Math.cos(d)) : 1;
        const aimWalkMult = aimLocked ? 0.78 : 1;
        // When navMode === "run" (speedMultiplier=1.5), avoid stacking 1.5x on top of
        // the calibrated running speed.
        const effectiveMult = navRunMode && !keys.has("shift") ? 1 : Math.max(0.55, speedMultiplier);
        const targetSpeed = Math.min(1, mag) * (running && !aimLocked ? runSpeed : walkSpeed) * effectiveMult * stanceSpeedMult * proneAlignMult * aimWalkMult;
        const guide = Math.abs(dirX) < .12 && !aimLocked ? opts.alignEscalator?.(dirZ) ?? 0 : 0;
        opts.body.move(dirX + guide, dirZ, targetSpeed);
        // Gentle forward-only camera follow: never fight/drag the camera when strafing (A/D) or ADS aiming
        if (!assisted && !aimLocked && iy > 0.35) {
          opts.nudgeCameraYaw?.(facing + Math.PI, dt, stance === "prone" ? 1.15 : 0.62);
        }
      } else {
        const belt = enabled ? opts.groundMotion?.(opts.body.position()) ?? 0 : 0;
        onMovingBelt = Boolean(belt);
        opts.body.move(0, Math.sign(belt), Math.abs(belt));
      }
      const velocity = opts.body.velocity();
      // Sketchbook / ecctrl Coyote Time + Jump Buffer + Landing Knee Absorption
      const groundStart = timings ? performance.now() : 0;
      const grounded = opts.body.grounded();
      if (timings) timings["player.groundQuery"] = performance.now() - groundStart;
      const jumpStep = jumpFeel.step(dt, grounded, velocity.y);
      if (enabled && jumpStep.shouldJump) {
        opts.body.jump();
        opts.actor.playJump();
      }
      if (jumpStep.landedImpactSpeed > 0) {
        opts.actor.notifyLanded?.(jumpStep.landedImpactSpeed);
        if (opts.playFootstep && enabled) opts.playFootstep(true);
      }
      speed = Math.hypot(velocity.x, velocity.z);
      moving = !onMovingBelt && speed > (moving ? 0.18 : 0.35);
      // Enter Running.glb immediately whenever Shift / Run-mode is active instead of staying stuck in sped-up Walking.glb!
      jogging = moving && running && speed > 0.65;
      opts.actor.setLocomotionSpeed?.(speed, grounded && stance === "stand");
      opts.actor.setState(moving ? jogging ? "run" : "walk" : "idle");
      if (opts.playFootstep && moving && enabled) {
        stride += speed * dt;
        if (stride >= (jogging ? 1.30 : 0.88)) {
          stride -= jogging ? 1.30 : 0.88;
          if (grounded) opts.playFootstep(jogging);
        }
      } else stride = 0;
      // Keep the actor glued to the physics body. The body position is
      // the capsule CENTRE (0.9 m up when standing); the actor's origin
      // is at its feet.
      const p = opts.body.renderPosition?.() ?? opts.body.position();
      const centerOff = opts.body.centerOffset?.() ?? BODY_CENTER_OFFSET;
      const physicsFootY = p.y - centerOff;
      const targetSurfaceLift = (!grounded && velocity.y > 0.35)
        ? 0
        : (opts.visualSurfaceOffset?.(p.x, p.z, physicsFootY) ?? 0);
      smoothedSurfaceLift = THREE.MathUtils.damp(smoothedSurfaceLift, targetSurfaceLift, 24, dt);
      opts.actor.group.position.set(p.x, physicsFootY + smoothedSurfaceLift, p.z);
      const animationStart = timings ? performance.now() : 0;
      opts.actor.update(dt);
      if (timings) timings["player.actorPose"] = performance.now() - animationStart;
    },
    setStance(next: "stand" | "crouch" | "prone") {
      applyStance(next);
    },
    getStance() {
      return stance;
    },
    dispose() {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    },
    syncFacing(angleRad: number) {
      facing = angleRad;
      opts.actor.setFacing(angleRad);
    },
    readMoveInput(out) {
      out.x = opts.stick.x + Number(keys.has("d") || keys.has("arrowright")) - Number(keys.has("a") || keys.has("arrowleft"));
      out.y = opts.stick.y + Number(keys.has("w") || keys.has("arrowup")) - Number(keys.has("s") || keys.has("arrowdown"));
      const length = Math.max(1, Math.hypot(out.x, out.y));
      out.x /= length;
      out.y /= length;
    },
    hasMoveInput() {
      return (
        keys.has("w") || keys.has("s") || keys.has("a") || keys.has("d") ||
        keys.has("arrowup") || keys.has("arrowdown") || keys.has("arrowleft") || keys.has("arrowright") ||
        keys.has(" ") ||
        Math.hypot(opts.stick.x, opts.stick.y) > 0.14
      );
    },
  };
  return controller;
}
