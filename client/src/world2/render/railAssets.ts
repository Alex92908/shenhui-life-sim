import * as THREE from "three";
import { createGLTFLoader } from "../gameplay/modelLoader";

type RailAsset = "metro" | "hsr" | "entrance" | "concourse" | "cab" | "plaza" | "down" | "up" | "garage" | "bays";
const templates = new Map<RailAsset, Promise<THREE.Object3D | null>>();

export function loadRailAsset(kind: RailAsset): Promise<THREE.Object3D | null> {
  const existing = templates.get(kind);
  if (existing) return existing;
  const loading = createGLTFLoader().loadAsync(`./models/train/gba-rail-${kind}-detail.glb?v=2`)
    .then(({ scene }) => scene)
    .catch((error: unknown) => {
      templates.delete(kind);
      console.warn("[world2] 地铁模型加载失败", kind, error);
      return null;
    });
  templates.set(kind, loading);
  return loading;
}

/** Geometry and most materials remain shared. Only the line colour is per instance. */
export function instantiateRailAsset(template: THREE.Object3D, color: string) {
  const object = template.clone(true);
  const accent = new Map<THREE.Material, THREE.Material>();
  object.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const tint = (mat: THREE.Material) => {
      if (mat.name !== "LineAccent" || !(mat instanceof THREE.MeshStandardMaterial)) return mat;
      let copy = accent.get(mat);
      if (!copy) {
        const colored = mat.clone();
        colored.color.set(color);
        copy = colored;
        accent.set(mat, copy);
      }
      return copy;
    };
    node.material = Array.isArray(node.material) ? node.material.map(tint) : tint(node.material);
  });
  return { object, dispose() { object.removeFromParent(); accent.forEach((m) => m.dispose()); } };
}

const exteriorTemplates = new Map<string, Promise<THREE.Object3D>>();
export async function loadRailExterior(hsr: boolean): Promise<THREE.Group> {
  const load = (name: string) => {
    let promise = exteriorTemplates.get(name);
    if (!promise) {
      promise = createGLTFLoader().loadAsync(`./models/train/${name}.glb?v=2`).then((g) => g.scene)
        .catch((error) => { exteriorTemplates.delete(name); throw error; });
      exteriorTemplates.set(name, promise);
    }
    return promise;
  };
  const [lead, middle] = await Promise.all([
    load(hsr ? "gba-hsr-cr400af" : "gba-metro-car"),
    load(hsr ? "gba-hsr-mid" : "gba-metro-mid"),
  ]);
  const train = new THREE.Group();
  train.userData.sharedRailAssets = true;
  for (const index of [-1, 0, 1]) {
    const car = (index === 0 ? middle : lead).clone(true);
    car.position.z += index * (hsr ? 16.2 : 15.6);
    if (index < 0) car.rotation.y += Math.PI;
    train.add(car);
  }
  return train;
}
