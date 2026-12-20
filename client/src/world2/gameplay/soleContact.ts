import * as THREE from "three";

interface SolePoint {
  restY: number;
  weights: { bone: string; local: THREE.Vector3; weight: number }[];
}

type SoleShapes = [(SolePoint | undefined)[], (SolePoint | undefined)[]];
const sourceShapes = new WeakMap<THREE.Object3D, SoleShapes>();

function captureSoleShapes(root: THREE.Object3D, floor: number): SoleShapes {
  const left: (SolePoint | undefined)[] = new Array(4);
  const right: (SolePoint | undefined)[] = new Array(4);
  const position = new THREE.Vector3();
  const posed = new THREE.Vector3();
  const inverse = root.matrixWorld.clone().invert();

  root.traverse((mesh) => {
    if (!(mesh instanceof THREE.SkinnedMesh)) return;
    const { position: vertices, skinIndex, skinWeight } = mesh.geometry.attributes;
    if (!vertices || !skinIndex || !skinWeight) return;
    const { bones, boneInverses } = mesh.skeleton;
    const footBones = bones.map((bone) => /(?:Left|Right)(?:Foot|ToeBase)/.test(bone.name));
    if (!footBones.some(Boolean)) return;
    for (let index = 0; index < vertices.count; index++) {
      let footWeight = 0;
      for (let channel = 0; channel < 4; channel++) {
        if (footBones[skinIndex.getComponent(index, channel)]) footWeight += skinWeight.getComponent(index, channel);
      }
      if (footWeight < 0.5) continue;
      mesh.getVertexPosition(index, posed).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse);
      if (posed.y > floor + 0.13) continue;
      const shoe = posed.x < 0 ? left : right;
      const side = Math.abs(posed.x) > 0.085 ? 1 : 0;
      const slot = side + (posed.z >= 0.055 ? 2 : 0);
      if (shoe[slot] && shoe[slot]!.restY <= posed.y) continue;
      position.fromBufferAttribute(vertices, index).applyMatrix4(mesh.bindMatrix);
      const weights: SolePoint["weights"] = [];
      for (let channel = 0; channel < 4; channel++) {
        const joint = skinIndex.getComponent(index, channel);
        const bone = bones[joint];
        const weight = skinWeight.getComponent(index, channel);
        if (!bone || weight <= 0) continue;
        weights.push({ bone: bone.name, weight, local: position.clone().applyMatrix4(boneInverses[joint]!) });
      }
      shoe[slot] = { restY: posed.y, weights };
    }
  });
  return [left, right];
}

/** Cache the sampled shoe vertices once per rig and bind each actor's own joints. */
export function measureSoles(root: THREE.Object3D, floor: number, source: THREE.Object3D): ((() => [number, number]) & { levelFeet: (blend: number) => void }) | undefined {
  let shapes = sourceShapes.get(source);
  if (!shapes) {
    shapes = captureSoleShapes(root, floor);
    sourceShapes.set(source, shapes);
  }
  if (!shapes[0].some(Boolean) || !shapes[1].some(Boolean)) return undefined;
  const bones = new Map<string, THREE.Bone>();
  root.traverse((node) => { if (node instanceof THREE.Bone) bones.set(node.name, node); });
  const joints = new Set<THREE.Bone>();
  const bind = (shape: SoleShapes[number]) => shape.flatMap((point) => point ? [point.weights.flatMap((influence) => {
    const bone = bones.get(influence.bone);
    if (!bone) return [];
    joints.add(bone);
    return [{ ...influence, bone }];
  })] : []);
  const shoes = shapes.map((shape) => ({
    sole: bind(shape),
    heel: bind(shape.slice(0, 2)),
    toe: bind(shape.slice(2, 4)),
    foot: undefined as THREE.Bone | undefined,
  }));
  for (const shoe of shoes) {
    const joint = shoe.sole.flat().find(({ bone }) => /(?:Left|Right)(?:Foot|ToeBase)/.test(bone.name));
    const side = joint?.bone.name.match(/Left|Right/)?.[0];
    if (side) shoe.foot = [...bones.values()].find((bone) => new RegExp(`${side}Foot(?:_\\d+)?$`).test(bone.name));
  }
  const posed = new THREE.Vector3();
  const pointWorld = (point: ReturnType<typeof bind>[number], out: THREE.Vector3) => {
    out.set(0, 0, 0);
    for (const { bone, local, weight } of point) {
      out.addScaledVector(posed.copy(local).applyMatrix4(bone.matrixWorld), weight);
    }
  };
  const point = new THREE.Vector3();
  const sample = (sole: ReturnType<typeof bind>) => {
    let y = Infinity;
    for (const influence of sole) {
      pointWorld(influence, point);
      y = Math.min(y, point.y - root.matrixWorld.elements[13]!);
    }
    return y;
  };
  const heel = new THREE.Vector3(), toe = new THREE.Vector3(), axis = new THREE.Vector3();
  const world = new THREE.Quaternion(), parent = new THREE.Quaternion(), correction = new THREE.Quaternion();
  const updateJoints = () => {
    for (const joint of joints) joint.updateWorldMatrix(true, false);
  };
  const lowestPoint = (sole: ReturnType<typeof bind>, out: THREE.Vector3) => {
    out.set(0, Infinity, 0);
    for (const influence of sole) {
      pointWorld(influence, point);
      if (point.y < out.y) out.copy(point);
    }
  };
  const heights: [number, number] = [0, 0];
  const read = () => {
    updateJoints();
    heights[0] = sample(shoes[0]!.sole);
    heights[1] = sample(shoes[1]!.sole);
    return heights;
  };
  return Object.assign(read, {
    levelFeet(blend: number) {
      updateJoints();
      for (const { foot, heel: back, toe: front } of shoes) {
        if (!foot?.parent || !back.length || !front.length) continue;
        lowestPoint(back, heel);
        lowestPoint(front, toe);
        toe.sub(heel);
        const length = Math.hypot(toe.x, toe.z);
        if (length < 0.05) continue;
        const angle = THREE.MathUtils.clamp(Math.atan2(toe.y, length), -0.65, 0.65);
        if (Math.abs(angle) < 0.01) continue;
        axis.set(toe.z / length, 0, -toe.x / length);
        correction.setFromAxisAngle(axis, angle * blend).multiply(foot.getWorldQuaternion(world));
        foot.quaternion.copy(foot.parent.getWorldQuaternion(parent).invert().multiply(correction));
      }
    },
  });
}
