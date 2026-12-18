import * as THREE from "three";
import { createGLTFLoader } from "./modelLoader";

const linePoint = new THREE.Vector3();
const lineMaterial = new THREE.LineBasicMaterial({ color: 0xd1ddd6, transparent: true, opacity: 0.64 });

let asset: Promise<THREE.Group> | undefined;

function loadRod() {
  asset ??= createGLTFLoader().loadAsync("./models/world/activities/spinning-fishing-rod.glb")
    .then(({ scene }) => scene);
  return asset;
}

export function attachFishingRod(mount: THREE.Group): void {
  void loadRod().then((source) => {
    if (!mount.parent) return;
    const model = source.clone(true);
    const tip = model.getObjectByName("Rod_Tip");
    const crank = model.getObjectByName("Reel_Crank");
    const knob = model.getObjectByName("Reel_Knob");
    const sections = [2, 3, 4].flatMap((i) => model.getObjectByName(`Rod_Section_${i}`) ?? []);
    if (!tip || !crank || !knob || sections.length !== 3) return;
    tip.name = "sports-fishing-rod-tip";
    disposeFishingRod(mount);
    mount.clear();
    mount.add(model);
    const guides = ["Reel_Line_Guide", "Rod_Guide_1", "Rod_Guide_2", "Rod_Guide_3"]
      .flatMap((name) => model.getObjectByName(name) ?? []);
    guides.push(tip);
    const lineGeometry = new THREE.BufferGeometry();
    const linePositions = new THREE.BufferAttribute(new Float32Array(guides.length * 3), 3);
    linePositions.setUsage(THREE.DynamicDrawUsage);
    lineGeometry.setAttribute("position", linePositions);
    const line = new THREE.Line(lineGeometry, lineMaterial);
    line.frustumCulled = false;
    mount.add(line);
    mount.userData.fishingRod = {
      crank, knob, guides, linePositions, lineGeometry, extension: -1,
      sections: sections.map((node) => ({ node, extended: node.position.z })),
    };
  }).catch(() => { asset = undefined; });
}

type Rig = {
  crank: THREE.Object3D;
  knob: THREE.Object3D;
  guides?: THREE.Object3D[];
  linePositions?: THREE.BufferAttribute;
  lineGeometry?: THREE.BufferGeometry;
  extension?: number;
  sections?: Array<{ node: THREE.Object3D; extended: number }>;
};

export function updateFishingRod(mount: THREE.Object3D, extension: number, turns: number): THREE.Object3D | undefined {
  const rig = mount.userData.fishingRod as Rig | undefined;
  if (!rig) return;
  rig.crank.rotation.x = turns;
  const positions = rig.linePositions;
  if (rig.sections && positions && Math.abs(extension - (rig.extension ?? -1)) >= 0.0025) {
    rig.extension = extension;
    for (const { node, extended } of rig.sections) {
      node.position.z = THREE.MathUtils.lerp(-0.023, extended, extension);
    }
    rig.guides?.forEach((guide, i) => {
      mount.worldToLocal(guide.getWorldPosition(linePoint));
      positions.setXYZ(i, linePoint.x, linePoint.y, linePoint.z);
    });
    positions.needsUpdate = true;
  }
  return rig.knob;
}

export function disposeFishingRod(mount: THREE.Object3D): void {
  const rig = mount.userData.fishingRod as Rig | undefined;
  rig?.lineGeometry?.dispose();
  if (rig && !rig.sections) {
    mount.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      node.geometry.dispose();
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        material.dispose();
      }
    });
  }
}
