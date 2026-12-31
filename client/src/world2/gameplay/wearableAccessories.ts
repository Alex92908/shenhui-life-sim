import * as THREE from "three";
import { mixamoBone } from "./character";
import { createGLTFLoader } from "./modelLoader";

export type WearableKind =
  | "helmet"
  | "hard_hat"
  | "cap"
  | "bucket_hat"
  | "backpack"
  | "hi_vis_vest"
  | "headphones"
  | "glasses_smart"
  | "glasses_aviator"
  | "tote"
  | "hair_short_textured"
  | "hair_medium_layered"
  | "hair_bun_updo"
  | "hair_long_straight";

const WEARABLE_URLS: Record<WearableKind, string> = {
  helmet: "./models/accessories/helmet-courier-street.glb",
  hard_hat: "./models/accessories/hardhat-construction.glb?v=2",
  cap: "./models/accessories/cap-baseball.glb?v=2",
  bucket_hat: "./models/accessories/hat-bucket.glb?v=2",
  backpack: "./models/accessories/backpack-commuter.glb",
  hi_vis_vest: "./models/accessories/vest-hivis-tailored.glb",
  headphones: "./models/accessories/headphones-overear.glb",
  glasses_smart: "./models/accessories/glasses-smart.glb?v=2",
  glasses_aviator: "./models/accessories/glasses-aviator.glb?v=2",
  tote: "./models/accessories/tote-luxury-grip.glb",
  hair_short_textured: "./models/accessories/hair-short-textured.glb",
  hair_medium_layered: "./models/accessories/hair-medium-layered.glb",
  hair_bun_updo: "./models/accessories/hair-bun-updo.glb",
  hair_long_straight: "./models/accessories/hair-long-straight.glb",
};

const PRIMARY_MAT_NAME: Record<WearableKind, string> = {
  helmet: "HelmetShell",
  hard_hat: "HelmetShell",
  cap: "CapFabric",
  bucket_hat: "CapFabric",
  backpack: "PackFabric",
  hi_vis_vest: "VestFabric",
  headphones: "HeadphoneBand",
  glasses_smart: "GlassesFrame",
  glasses_aviator: "GlassesFrame",
  tote: "ToteLeather",
  hair_short_textured: "*",
  hair_medium_layered: "*",
  hair_bun_updo: "*",
  hair_long_straight: "*",
};

interface ToteBinding {
  center: THREE.Vector3;
  orientation: THREE.Quaternion;
  fingers: { bone: THREE.Object3D; grip: THREE.Quaternion }[];
  mount?: THREE.Group;
}

const toteBindings = new WeakMap<THREE.Object3D, ToteBinding>();

/** Measure the palm and each finger's flex plane once, in the rig's bind pose. */
export function prepareToteGrip(actor: THREE.Object3D): void {
  const hand = mixamoBone(actor, "RightHand");
  const index = mixamoBone(actor, "RightHandIndex1");
  const middle = mixamoBone(actor, "RightHandMiddle1");
  const next = mixamoBone(actor, "RightHandMiddle2");
  const pinky = mixamoBone(actor, "RightHandPinky1");
  if (!hand || !index || !middle || !next || !pinky) return;
  const point = (bone: THREE.Object3D) => hand.worldToLocal(bone.getWorldPosition(new THREE.Vector3()));
  const knuckle = point(middle);
  const segment = point(next).sub(knuckle);
  const along = segment.clone().normalize();
  const across = point(index).sub(point(pinky));
  across.addScaledVector(along, -across.dot(along)).normalize();
  const palm = across.clone().cross(along).normalize();
  if (palm.lengthSq() < 0.5) return;
  const center = knuckle.clone().addScaledVector(along, segment.length() * 0.37)
    .addScaledVector(palm, segment.length() * 0.42);
  const orientation = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, along, palm));
  const handWorld = hand.getWorldQuaternion(new THREE.Quaternion());
  const palmWorld = palm.clone().applyQuaternion(handWorld);
  const fingers: ToteBinding["fingers"] = [];
  for (const digit of ["Index", "Middle", "Ring", "Pinky", "Thumb"] as const) {
    for (const joint of [1, 2, 3]) {
      const bone = mixamoBone(actor, `RightHand${digit}${joint}`);
      if (!bone) continue;
      const child = bone.children.find((candidate) => candidate instanceof THREE.Bone);
      const direction = child ? child.position.clone().normalize() : new THREE.Vector3(0, 1, 0);
      const inverse = bone.getWorldQuaternion(new THREE.Quaternion()).invert();
      const inward = digit === "Thumb"
        ? hand.localToWorld(center.clone()).sub(bone.getWorldPosition(new THREE.Vector3())).applyQuaternion(inverse)
        : palmWorld.clone().applyQuaternion(inverse);
      const axis = direction.cross(inward).normalize();
      const curl = (digit === "Thumb" ? [0.44, 0.44, 0.24] : [0.80, 1.34, 0.74])[joint - 1]!;
      const grip = bone.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(axis, axis.lengthSq() ? curl : 0));
      fingers.push({ bone, grip });
    }
  }
  toteBindings.set(actor, { center, orientation, fingers });
}

export function updateToteGrip(actor: THREE.Object3D, canCarry: boolean): void {
  const binding = toteBindings.get(actor);
  const mount = binding?.mount;
  if (!binding || !mount?.parent) return;
  mount.visible = canCarry;
  if (!canCarry) return;
  for (const finger of binding.fingers) finger.bone.quaternion.copy(finger.grip);
}

const tintCache = new WeakMap<THREE.MeshStandardMaterial, Map<number, THREE.MeshStandardMaterial>>();
const templateCache = new Map<WearableKind, Promise<THREE.Group | null>>();

function loadWearableTemplate(kind: WearableKind): Promise<THREE.Group | null> {
  let cached = templateCache.get(kind);
  if (!cached) {
    cached = createGLTFLoader()
      .loadAsync(WEARABLE_URLS[kind])
      .then((gltf) => {
        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = false;
            obj.receiveShadow = false;
          }
        });
        return gltf.scene;
      })
      .catch(() => null);
    templateCache.set(kind, cached);
  }
  return cached;
}

/**
 * Attach a realistic Blender-authored wearable GLB onto a character's Mixamo bone
 * (`Head` for helmet/cap, `Spine2` for commuter backpack), auto-compensated for any
 * rig scale (0.01 Mixamo cm-scale vs 1.0 m-scale).
 */
export function attachWearableToActor(
  actorGroup: THREE.Object3D,
  kind: WearableKind,
  color?: number,
): Promise<void> | undefined {
  const boneName =
    kind === "backpack" || kind === "hi_vis_vest"
      ? "Spine2"
      : kind === "tote"
        ? "RightHand"
        : "Head";
  const bone = mixamoBone(actorGroup, boneName);
  if (!bone || (boneName === "Head" && !(bone instanceof THREE.Bone))) return;
  const isHair = kind.startsWith("hair_");
  const isEyewear = kind.startsWith("glasses_");
  const tag = isHair ? "wearable-hair" : isEyewear ? "wearable-eyewear" : `wearable-${kind}`;
  const staleOnBone = bone.children.filter((c) => c.name === tag);
  for (const existing of staleOnBone) removeWearable(existing);
  if (kind === "tote" && !toteBindings.has(actorGroup)) prepareToteGrip(actorGroup);
  const mount = new THREE.Group();
  mount.name = tag;
  bone.add(mount);

  return loadWearableTemplate(kind).then((template) => {
    if (!template || !mount.parent || actorGroup.userData?.__actorDisposed) return;
    const clone = template.clone(true);
    if (color !== undefined) {
      const targetMat = PRIMARY_MAT_NAME[kind];
      const tint = new THREE.Color(color);
      clone.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const next = mats.map((m) => {
          if (m instanceof THREE.MeshStandardMaterial && (targetMat === "*" || m.name === targetMat)) {
            let colors = tintCache.get(m);
            if (!colors) tintCache.set(m, colors = new Map());
            const cached = colors.get(color);
            if (cached) return cached;
            const tinted = m.clone();
            if (isHair) {
              tinted.color.lerp(tint, 0.52);
              tinted.metalness = 0;
              tinted.roughness = Math.max(0.7, tinted.roughness);
              tinted.envMapIntensity = 0.35;
            } else {
              tinted.color.copy(tint);
            }
            // Studio sliders can supply arbitrary colors. Keep this cache bounded.
            if (colors.size < 24) colors.set(color, tinted);
            else (mount.userData.tintMaterials ??= []).push(tinted);
            return tinted;
          }
          return m;
        });
        obj.material = Array.isArray(obj.material) ? next : next[0]!;
      });
    }
    // Measure live bone world scale so the wearable is always true 1:1 meters on every rig.
    bone.updateWorldMatrix(true, false);
    const ws = new THREE.Vector3();
    bone.getWorldScale(ws);
    const actorScale = new THREE.Vector3();
    actorGroup.getWorldScale(actorScale);
    const relScale = Math.max(0.002, ((ws.x + ws.y + ws.z) / 3) / Math.max(0.1, (actorScale.x + actorScale.y + actorScale.z) / 3));
    const fitBoost = kind === "helmet" ? 1.06 : isHair ? 1.03 : 1.0;
    clone.scale.setScalar(fitBoost / relScale);
    // Authored offsets for individual headwear. The tote uses the exported grip marker.
    if (kind === "helmet") clone.position.set(0, -0.012 / relScale, 0.008 / relScale);
    else if (kind === "bucket_hat") clone.position.set(0, 0.016 / relScale, 0);
    else if (kind === "tote") {
      const binding = toteBindings.get(actorGroup);
      const grip = template.getObjectByName("ToteGrip");
      if (!binding || !grip) return;
      const handle = grip.getWorldPosition(new THREE.Vector3()).applyMatrix4(template.matrixWorld.clone().invert());
      clone.quaternion.copy(binding.orientation);
      clone.position.copy(binding.center).sub(handle.multiplyScalar(fitBoost / relScale).applyQuaternion(clone.quaternion));
      binding.mount = mount;
    } else if (kind === "hair_long_straight") clone.position.set(0, 0.028 / relScale, -0.012 / relScale);
    mount.add(clone);
  });
}

export function removeWearable(mount: THREE.Object3D): void {
  mount.removeFromParent();
  for (const material of mount.userData.tintMaterials ?? []) material.dispose();
}

export function disposeWearableTints(actor: THREE.Object3D): void {
  actor.traverse((object) => {
    for (const material of object.userData.tintMaterials ?? []) material.dispose();
    delete object.userData.tintMaterials;
  });
}
