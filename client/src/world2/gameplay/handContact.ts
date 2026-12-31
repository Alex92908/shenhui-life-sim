import { Bone, BufferGeometry, Matrix4, MeshBasicMaterial, Object3D, Quaternion, Skeleton, SkinnedMesh, Vector3 } from "three";
import { CCDIKSolver } from "three/addons/animation/CCDIKSolver.js";

export interface FingerContact {
  bones: [Object3D, Object3D, Object3D];
  tip: Vector3;
  target: Vector3;
  opposing?: boolean;
  curlToward?: Vector3;
  contactWeight?: number;
  maxSplay?: number;
  distalBaseTarget?: Vector3;
}

/** Run Three.js CCD against a temporary chain, leaving the avatar's skin binding intact. */
function seedFinger(finger: FingerContact, prop: Object3D): Quaternion[] {
  const geometry = new BufferGeometry();
  const material = new MeshBasicMaterial();
  const proxy = new SkinnedMesh(geometry, material);
  const root = new Object3D();
  finger.bones[0].parent!.updateWorldMatrix(true, false);
  finger.bones[0].parent!.matrixWorld.decompose(root.position, root.quaternion, root.scale);
  proxy.add(root);
  const joints = finger.bones.map((source) => {
    const bone = new Bone();
    bone.position.copy(source.position);
    bone.quaternion.copy(source.quaternion);
    bone.scale.copy(source.scale);
    return bone;
  });
  root.add(joints[0]!);
  joints[0]!.add(joints[1]!);
  joints[1]!.add(joints[2]!);
  const tip = new Bone();
  tip.position.copy(finger.tip);
  joints[2]!.add(tip);
  const target = new Bone();
  target.position.copy(prop.localToWorld(finger.target.clone()));
  proxy.add(target);
  proxy.updateMatrixWorld(true);
  proxy.bind(new Skeleton([...joints, tip, target]));
  new CCDIKSolver(proxy, [{
    target: 4, effector: 3, links: [{ index: 2 }, { index: 1 }, { index: 0 }],
    iteration: 12, maxAngle: 0.3,
  }]).update();
  geometry.dispose();
  material.dispose();
  return joints.map((joint) => joint.quaternion.clone());
}

/**
 * Fit fingertips and phalanges in prop-local metres. Clearance is positive
 * outside the surface, negative inside. Each digit can approach from its own direction.
 */
export function fitHandContacts(
  prop: Object3D,
  fingers: FingerContact[],
  clearanceAt: (point: Vector3) => number,
  minClearance = 0.009,
) {
  const propRotation = prop.getWorldQuaternion(new Quaternion());
  const rotation = new Quaternion();
  const sample = new Vector3();
  const jointPosition = new Vector3();
  const center = prop.position.clone();
  const axes = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
  const chains = fingers.map((finger) => ({
    ...finger,
    joints: finger.bones.map((bone, i) => {
      const direction = (finger.bones[i + 1]?.position ?? finger.tip).clone().normalize();
      const localNormal = (finger.curlToward?.clone() ?? new Vector3(0, 0, 1))
        .applyQuaternion(propRotation).applyQuaternion(bone.getWorldQuaternion(rotation).invert());
      const flex = direction.clone().cross(localNormal).normalize();
      return {
        bone, rest: bone.quaternion.clone(), flex,
        spread: flex.clone().cross(direction).normalize(),
        bend: finger.opposing ? 0 : 0.45,
        splay: 0,
        minBend: finger.opposing ? -1.0 : i === 0 ? 0.08 : 0.32,
        maxBend: i === 0 ? 1.35 : 1.65,
      };
    }),
  }));
  type Joint = (typeof chains)[number]["joints"][number];
  const apply = (joint: Joint) => {
    joint.bone.quaternion.copy(joint.rest)
      .multiply(rotation.setFromAxisAngle(joint.spread, joint.splay))
      .multiply(rotation.setFromAxisAngle(joint.flex, joint.bend));
  };
  // The wrist is fixed while fitting one grip. A trial rotates only the
  // digit's three joints. Refresh those in parent order once per trial,
  // then sample their matrices without walking back up the entire avatar.
  const inverseProp = new Matrix4();
  const refreshProp = () => {
    prop.updateWorldMatrix(true, false);
    inverseProp.copy(prop.matrixWorld).invert();
  };
  refreshProp();
  const loss = (chain: (typeof chains)[number]) => {
    for (let i = 0; i < chain.bones.length; i++) {
      const bone = chain.bones[i]!;
      // Some rigs insert a helper between phalanges.
      bone.updateWorldMatrix(i > 0 && bone.parent !== chain.bones[i - 1], false);
    }
    const distal = chain.bones[2].matrixWorld;
    const tip = sample.copy(chain.tip).applyMatrix4(distal).applyMatrix4(inverseProp);
    let error = tip.distanceToSquared(chain.target) * (chain.contactWeight ?? (chain.opposing ? 2 : 1));
    if (chain.distalBaseTarget) {
      jointPosition.setFromMatrixPosition(distal).applyMatrix4(inverseProp);
      error += 2 * jointPosition.distanceToSquared(chain.distalBaseTarget);
    }
    for (const [index, joint] of chain.joints.entries()) {
      const end = chain.bones[index + 1]?.position ?? chain.tip;
      for (const fraction of [0, 0.25, 0.55, 0.85]) {
        jointPosition.copy(end).multiplyScalar(fraction).applyMatrix4(joint.bone.matrixWorld).applyMatrix4(inverseProp);
        const clearance = clearanceAt(jointPosition);
        // Finger skin radius scales with avatar hand size (~8-9mm at 1:1 adult scale).
        error += 28 * Math.max(0, minClearance - clearance) ** 2;
      }
    }
    return error;
  };

  for (const chain of chains) {
    for (const [index, joint] of chain.joints.entries()) {
      // Allow full anatomical PIP/DIP curl (up to ~108°) when wrapping slender steering rims & bars
      if (!chain.opposing && index > 0) joint.maxBend = 1.88;
    }
    const seed = seedFinger(chain, prop);
    chain.joints.forEach(apply);
    const initial = loss(chain);
    const prior = chain.joints.map(({ bend, splay }) => ({ bend, splay }));
    for (const [index, joint] of chain.joints.entries()) {
      const delta = joint.rest.clone().invert().multiply(seed[index]!);
      const axis = new Vector3(delta.x, delta.y, delta.z);
      if (axis.lengthSq() < 1e-10) continue;
      const angle = 2 * Math.atan2(axis.length(), delta.w);
      axis.normalize().multiplyScalar(angle > Math.PI ? angle - 2 * Math.PI : angle);
      joint.bend = Math.max(joint.minBend, Math.min(joint.maxBend, axis.dot(joint.flex)));
      const maxSplay = chain.maxSplay ?? (chain.opposing ? 1 : 0.26);
      joint.splay = Math.max(-maxSplay, Math.min(maxSplay, axis.dot(joint.spread)));
      apply(joint);
    }
    if (loss(chain) > initial) {
      for (const [index, joint] of chain.joints.entries()) {
        Object.assign(joint, prior[index]);
        apply(joint);
      }
    }
  }
  const refineFingers = (angleStep: number) => {
    for (const chain of chains) {
      for (const joint of [...chain.joints].reverse()) {
        for (const control of ["bend", "splay"] as const) {
          const original = joint[control];
          let best = original;
          let bestCost = loss(chain) + 0.00006 * joint.splay ** 2;
          const limit = control === "bend" ? joint.maxBend : (chain.maxSplay ?? (chain.opposing ? 1 : 0.26));
          const minimum = control === "bend" ? joint.minBend : -limit;
          for (const sign of [-1, 1]) {
            joint[control] = Math.max(minimum, Math.min(limit, original + sign * angleStep));
            apply(joint);
            const cost = loss(chain) + 0.00006 * joint.splay ** 2;
            if (cost < bestCost) {
              best = joint[control];
              bestCost = cost;
            }
          }
          joint[control] = best;
          apply(joint);
        }
      }
    }
  };
  const parentScale = prop.parent?.getWorldScale(sample).x ?? 1;
  for (const [angleStep, translationStep] of [[0.48, 0.012], [0.24, 0.008], [0.12, 0.004], [0.06, 0.002], [0.06, 0.002], [0.03, 0.001], [0.015, 0.001]] as const) {
    refineFingers(angleStep);
    const cost = () => chains.reduce((sum, chain) => sum + loss(chain), 0)
      + 0.15 * prop.position.distanceToSquared(center) * parentScale ** 2;
    const step = translationStep / parentScale;
    for (const axis of axes) {
      const initial = prop.position.clone();
      let best = initial;
      let bestCost = cost();
      for (const sign of [-1, 1]) {
        prop.position.copy(initial).addScaledVector(axis, sign * step);
        refreshProp();
        const candidate = cost();
        if (candidate < bestCost) {
          best = prop.position.clone();
          bestCost = candidate;
        }
      }
      prop.position.copy(best);
      refreshProp();
    }
  }

  // Translation is now fixed. Refit the fingers against the final edge positions.
  for (const step of [0.36, 0.24, 0.18, 0.12, 0.08, 0.05, 0.03, 0.015]) {
    refineFingers(step);
    refineFingers(step);
  }

  const joints = chains.flatMap((chain) => chain.joints.map(({ bone, rest }) =>
    ({ bone, rest, held: bone.quaternion.clone() })));
  return {
    apply: () => joints.forEach(({ bone, held }) => bone.quaternion.copy(held)),
    restore: () => joints.forEach(({ bone, rest }) => bone.quaternion.copy(rest)),
  };
}

export function fitHandToBox(prop: Object3D, half: Vector3, fingers: FingerContact[]) {
  return fitHandContacts(prop, fingers, (point) => Math.max(
    Math.abs(point.x) - half.x,
    Math.abs(point.y) - half.y,
    Math.abs(point.z) - half.z,
  ));
}
