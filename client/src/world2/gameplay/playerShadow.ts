import * as THREE from "three";

/** A single instanced shadow caster follows the animated joints without skinning the hero twice. */
export function createPlayerShadow(root: THREE.Group, bone: (name: string) => THREE.Object3D | undefined) {
  const segments = [
    ["Hips", "Spine2", 0.185], ["Spine2", "Neck", 0.145], ["Neck", "Head", 0.107],
    ["LeftArm", "LeftForeArm", 0.058], ["LeftForeArm", "LeftHand", 0.045],
    ["RightArm", "RightForeArm", 0.058], ["RightForeArm", "RightHand", 0.045],
    ["LeftUpLeg", "LeftLeg", 0.087], ["LeftLeg", "LeftFoot", 0.061],
    ["RightUpLeg", "RightLeg", 0.087], ["RightLeg", "RightFoot", 0.061],
  ] as const;
  const joints = segments.flatMap(([start, end, radius]) => {
    const a = bone(start), b = bone(end);
    return a && b ? [{ a, b, radius }] : [];
  });
  if (!joints.length) return null;
  const geometry = new THREE.CapsuleGeometry(0.5, 1, 3, 6);
  const material = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const shadow = new THREE.InstancedMesh(geometry, material, joints.length);
  shadow.name = "player-shadow-silhouette";
  shadow.castShadow = true;
  shadow.frustumCulled = false;
  shadow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  root.add(shadow);
  const inverse = new THREE.Matrix4();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), delta = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const transform = new THREE.Object3D();
  return {
    update() {
      root.updateMatrixWorld(true);
      inverse.copy(root.matrixWorld).invert();
      joints.forEach((joint, i) => {
        a.setFromMatrixPosition(joint.a.matrixWorld).applyMatrix4(inverse);
        b.setFromMatrixPosition(joint.b.matrixWorld).applyMatrix4(inverse);
        delta.subVectors(b, a);
        const length = delta.length();
        transform.position.copy(a).lerp(b, 0.5);
        transform.quaternion.setFromUnitVectors(up, delta.normalize());
        transform.scale.set(joint.radius * 2, length * 0.5 + joint.radius, joint.radius * 2);
        transform.updateMatrix();
        shadow.setMatrixAt(i, transform.matrix);
      });
      shadow.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      shadow.removeFromParent();
      shadow.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
