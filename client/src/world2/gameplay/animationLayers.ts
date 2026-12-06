/**
 * Dual-Layer Upper/Lower Body Animation Mask + Sketchbook/ecctrl Jump & Roll Helpers
 *
 * Allows real Mixamo mocap gesture clips (Waving, Cheering, Clapping, Greeting, Texting,
 * Looking Around) to play smoothly on the upper body (`Spine..Head + Both Arms/Hands`)
 * while the lower body continues walking, running, or jumping uninterrupted — matching
 * GTA 6 / PUBG / Sketchbook / pmndrs ecctrl locomotion standards.
 */
import * as THREE from "three";
import { createGLTFLoader } from "./modelLoader";

export type UpperGestureId = "wave" | "cheer" | "clap" | "greet" | "text" | "look" | "sit" | "lie";

const GESTURE_FILES: Record<UpperGestureId, string> = {
  wave: "./models/characters/anims/Waving.glb",
  cheer: "./models/characters/anims/Cheering.glb",
  clap: "./models/characters/anims/Clapping.glb",
  greet: "./models/characters/anims/Standing_Greeting.glb",
  text: "./models/characters/anims/Texting_While_Standing.glb",
  look: "./models/characters/anims/Looking_Around.glb",
  sit: "./models/characters/anims/Sitting_Idle.glb",
  lie: "./models/characters/anims/Idle.glb",
};

const UPPER_BODY_BONE_RE =
  /(?:^|:)(Spine|Spine1|Spine2|Neck|Head|LeftShoulder|LeftArm|LeftForeArm|LeftHand|RightShoulder|RightArm|RightForeArm|RightHand)/i;

const rawGestureCache = new Map<UpperGestureId, Promise<THREE.AnimationClip | null>>();
const maskedGestureCache = new Map<string, THREE.AnimationClip>();

/**
 * Filter a full-body Mixamo AnimationClip down to upper-body tracks only
 * (preserving legs & hips for lower-body locomotion/jumping).
 */
export function createUpperBodyClip(
  clip: THREE.AnimationClip,
  stripMixamoPrefix: boolean,
  nameSuffix = "upper",
): THREE.AnimationClip {
  const tracks: THREE.KeyframeTrack[] = [];
  for (const track of clip.tracks) {
    // Only keep rotational tracks on upper-body bones (never override root/hips translation)
    if (!track.name.endsWith(".quaternion")) continue;
    const bonePath = track.name.slice(0, -".quaternion".length);
    if (!UPPER_BODY_BONE_RE.test(bonePath)) continue;
    const cloned = track.clone();
    if (stripMixamoPrefix) {
      cloned.name = cloned.name.replace(/^mixamorig:?/, "");
    }
    tracks.push(cloned);
  }
  return new THREE.AnimationClip(`${clip.name}_${nameSuffix}`, clip.duration, tracks);
}

/** Lazy-load and cache a Mixamo mocap gesture clip masked to the upper body. */
export function loadUpperBodyGestureClip(
  gesture: UpperGestureId,
  stripMixamoPrefix: boolean,
): Promise<THREE.AnimationClip | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  const cacheKey = `${gesture}:${stripMixamoPrefix ? "1" : "0"}`;
  const existing = maskedGestureCache.get(cacheKey);
  if (existing) return Promise.resolve(existing);

  let rawPromise = rawGestureCache.get(gesture);
  if (!rawPromise) {
    const loader = createGLTFLoader();
    rawPromise = loader
      .loadAsync(GESTURE_FILES[gesture])
      .then((gltf) => gltf.animations[0] ?? null)
      .catch(() => null);
    rawGestureCache.set(gesture, rawPromise);
  }
  return rawPromise.then((raw) => {
    if (!raw) return null;
    const masked = createUpperBodyClip(raw, stripMixamoPrefix, gesture);
    maskedGestureCache.set(cacheKey, masked);
    return masked;
  });
}

/**
 * Sketchbook / pmndrs ecctrl Jump Feel Tracker:
 * - Coyote Time (0.14s): allows jumping cleanly just after stepping off a curb/ledge
 * - Jump Buffer (0.15s): pressing Space just before touchdown fires immediately on land
 */
export class JumpFeelState {
  coyoteTimer = 0;
  bufferTimer = 0;
  wasGrounded = true;
  airTime = 0;
  peakFallSpeed = 0;

  requestJump(): void {
    this.bufferTimer = 0.15;
  }

  /**
   * Step jump feel timers. Returns `{ shouldJump, landedImpactSpeed }`.
   */
  step(dt: number, grounded: boolean, vy: number): { shouldJump: boolean; landedImpactSpeed: number } {
    let landedImpactSpeed = 0;
    if (grounded) {
      if (!this.wasGrounded && this.airTime > 0.14) {
        landedImpactSpeed = Math.max(2.0, this.peakFallSpeed);
      }
      this.coyoteTimer = 0.14;
      this.airTime = 0;
      this.peakFallSpeed = 0;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      this.airTime += dt;
      if (vy < 0) this.peakFallSpeed = Math.max(this.peakFallSpeed, -vy);
    }
    this.wasGrounded = grounded;

    if (this.bufferTimer > 0) {
      this.bufferTimer = Math.max(0, this.bufferTimer - dt);
      if (this.coyoteTimer > 0) {
        this.bufferTimer = 0;
        this.coyoteTimer = 0;
        return { shouldJump: true, landedImpactSpeed };
      }
    }
    return { shouldJump: false, landedImpactSpeed };
  }
}
