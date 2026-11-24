import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as skeletonClone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { PET_MODEL, type Pet } from "./round2/pets";

const FILES = {
  cat: "./models/world/animals/Cat.glb",
  dog: "./models/world/animals/ShibaInu.glb",
} as const;

interface CachedAnimal {
  scene: THREE.Object3D;
  clips: THREE.AnimationClip[];
}

const loader = new GLTFLoader();
const cache = new Map<string, Promise<CachedAnimal>>();

function loadAnimal(url: string): Promise<CachedAnimal> {
  let pending = cache.get(url);
  if (!pending) {
    pending = loader.loadAsync(url).then((gltf) => ({ scene: gltf.scene, clips: gltf.animations }));
    cache.set(url, pending);
  }
  return pending;
}

function exactClip(clips: THREE.AnimationClip[], name: string): THREE.AnimationClip | undefined {
  return clips.find((clip) => (clip.name.split("|").pop() ?? clip.name) === name);
}

/** A rigged cat or dog. The group can tick walk and idle clips; coat colour stays on the model. */
export function createRealPet(pet: Pet): THREE.Group {
  const group = new THREE.Group();
  group.name = `pet-${pet.kind}`;
  const height = PET_MODEL[pet.kind].height;
  let mixer: THREE.AnimationMixer | null = null;
  let idle: THREE.AnimationAction | null = null;
  let walk: THREE.AnimationAction | null = null;
  let mode: "idle" | "walk" = "idle";
  group.userData.tick = (dt: number, pose: string) => {
    if (!mixer || !idle || !walk) return;
    const next = pose === "follow" || pose === "play" ? "walk" : "idle";
    if (next !== mode) {
      (next === "walk" ? idle : walk).fadeOut(0.15);
      (next === "walk" ? walk : idle).reset().fadeIn(0.15).play();
      mode = next;
    }
    walk.timeScale = pose === "play" ? 1.6 : 1;
    mixer.update(dt);
  };
  void loadAnimal(FILES[pet.kind]).then((asset) => {
    if (group.userData.disposed) return;
    const model = skeletonClone(asset.scene);
    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    const factor = height / Math.max(size.y, 0.01);
    const center = bounds.getCenter(new THREE.Vector3());
    model.scale.multiplyScalar(factor);
    model.position.set(-center.x * factor, -bounds.min.y * factor, -center.z * factor);
    model.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry = mesh.geometry.clone();
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mesh.material = materials.map((material) => material.clone());
      mesh.castShadow = true;
      mesh.frustumCulled = false;
    });
    group.add(model);
    const idleClip = exactClip(asset.clips, "Idle") ?? asset.clips[0];
    const walkClip = exactClip(asset.clips, "Walk") ?? idleClip;
    if (!idleClip || !walkClip) return;
    mixer = new THREE.AnimationMixer(model);
    idle = mixer.clipAction(idleClip);
    walk = mixer.clipAction(walkClip);
    idle.play();
  }).catch((error: unknown) => console.warn(`[pet] ${pet.kind} model unavailable`, error));
  return group;
}
