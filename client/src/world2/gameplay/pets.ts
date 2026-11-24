import * as THREE from "three";
import { createGLTFLoader } from "./modelLoader";
import type { Vec3Like } from "./character";

const ANIMALS = [
  { id: "shiba", name: "小柴", url: "./models/world/animals/ShibaInu.glb", offset: { x: -2.2, z: 1.2 }, height: 0.92 },
  { id: "husky", name: "阿雪", url: "./models/world/animals/Husky.glb", offset: { x: 2.1, z: -1.3 }, height: 0.92 },
  { id: "cat", name: "小橘", url: "./models/world/animals/Cat.glb", offset: { x: 0.4, z: 2.4 }, height: 0.38 },
] as const;
const loader = createGLTFLoader();

export interface PetNav {
  randomPointNear(x: number, z: number, radius: number): [number, number] | null;
  findPath?(from: [number, number], to: [number, number]): [number, number][];
}
export interface PetInfo { id: string; name: string; position: Vec3Like; bond: number }
export interface Pets {
  update(dt: number, playerPosition?: Vec3Like): void;
  nearest(position: Vec3Like, radius: number): PetInfo | null;
  pet(id: string): { text: string; bond: number } | null;
  bonds(): Record<string, number>;
  dispose(): void;
}

interface LivePet {
  id: string;
  name: string;
  group: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: { idle: THREE.AnimationAction; walk: THREE.AnimationAction; pet: THREE.AnimationAction };
  position: THREE.Vector3;
  home: THREE.Vector3;
  target: THREE.Vector3 | null;
  route: THREE.Vector3[];
  wait: number;
  petUntil: number;
  mode: "idle" | "walk" | "pet";
  bond: number;
}

/** Two animated, CC0 companion dogs that wander on the slice navmesh and respond to E. */
export function createPets(scene: THREE.Scene, nav: PetNav, spawn: Vec3Like, savedBonds: Record<string, number> = {}): Pets {
  const pets: LivePet[] = [];
  const bondMap: Record<string, number> = { ...savedBonds };
  let disposed = false;
  let clock = 0;

  for (const def of ANIMALS) {
    const point = nav.randomPointNear(spawn.x + def.offset.x, spawn.z + def.offset.z, 5);
    const x = point?.[0] ?? spawn.x + def.offset.x;
    const z = point?.[1] ?? spawn.z + def.offset.z;
    void loader.loadAsync(def.url).then(({ scene: model, animations }) => {
      if (disposed) { disposeObject(model); return; }
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      const factor = def.height / Math.max(size.y, 0.01);
      const center = bounds.getCenter(new THREE.Vector3());
      model.scale.multiplyScalar(factor);
      model.position.set(-center.x * factor, -bounds.min.y * factor, -center.z * factor);
      model.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.isMesh) { mesh.castShadow = true; mesh.receiveShadow = true; }
      });
      const group = new THREE.Group();
      group.position.set(x, 0, z);
      group.add(model);
      scene.add(group);
      const mixer = new THREE.AnimationMixer(model);
      const clip = (name: string) => animations.find((a) => a.name.toLowerCase().includes(name.toLowerCase()));
      const idleClip = clip("Idle") ?? animations[0]!;
      const walkClip = clip("Walk") ?? idleClip;
      const petClip = clip("Eating") ?? clip("Idle_2_HeadLow") ?? idleClip;
      const idle = mixer.clipAction(idleClip);
      const walk = mixer.clipAction(walkClip);
      const pet = mixer.clipAction(petClip);
      idle.play();
      pets.push({
        id: def.id,
        name: def.name,
        group,
        mixer,
        actions: { idle, walk, pet },
        position: new THREE.Vector3(x, 0, z),
        home: new THREE.Vector3(x, 0, z),
        target: null,
        route: [],
        wait: 1 + Math.random() * 2,
        petUntil: 0,
        mode: "idle",
        bond: Math.max(0, Math.min(100, Math.floor(bondMap[def.id] ?? 0))),
      });
    }).catch((error: unknown) => console.warn(`[world2] pet model unavailable: ${def.url}`, error));
  }

  const setWalkTarget = (pet: LivePet, x: number, z: number) => {
    const path = nav.findPath?.([pet.position.x, pet.position.z], [x, z]) ?? [];
    pet.route = path.length > 1
      ? path.slice(1).map(([px, pz]) => new THREE.Vector3(px, 0, pz))
      : [];
    pet.target = pet.route.shift() ?? new THREE.Vector3(x, 0, z);
  };

  return {
    update(dt, playerPosition) {
      clock += dt;
      for (const pet of pets) {
        const isBeingPetted = clock < pet.petUntil;
        if (!isBeingPetted) {
          if (!pet.target) {
            pet.wait -= dt;
            if (pet.wait <= 0) {
              if (pet.bond >= 30 && playerPosition) {
                const playerDistance = Math.hypot(playerPosition.x - pet.position.x, playerPosition.z - pet.position.z);
                if (playerDistance > 2.6) {
                  const target = nav.randomPointNear(playerPosition.x, playerPosition.z, 2.2);
                  if (target) setWalkTarget(pet, target[0], target[1]);
                }
              } else {
                const target = nav.randomPointNear(pet.home.x, pet.home.z, 9);
                if (target && Math.hypot(target[0] - pet.position.x, target[1] - pet.position.z) > 1.5) {
                  setWalkTarget(pet, target[0], target[1]);
                }
              }
              if (!pet.target) pet.wait = 1.5 + Math.random() * 2.5;
            }
          }
          if (pet.target) {
            const dx = pet.target.x - pet.position.x;
            const dz = pet.target.z - pet.position.z;
            const distance = Math.hypot(dx, dz);
            const step = Math.min(distance, dt * 1.25);
            pet.position.x += (dx / Math.max(distance, 1e-5)) * step;
            pet.position.z += (dz / Math.max(distance, 1e-5)) * step;
            pet.group.rotation.y = Math.atan2(dx, dz);
            pet.group.position.copy(pet.position);
            if (distance < 0.08) {
              pet.target = pet.route.shift() ?? null;
              if (!pet.target) pet.wait = 2.5 + Math.random() * 5;
            }
          }
        }
        const mode = isBeingPetted ? "pet" : pet.target ? "walk" : "idle";
        if (mode !== pet.mode) {
          pet.actions.idle.fadeOut(0.2);
          pet.actions.walk.fadeOut(0.2);
          pet.actions.pet.fadeOut(0.15);
          pet.actions[mode].reset().fadeIn(0.2).play();
          pet.mode = mode;
        }
        pet.mixer.update(dt);
      }
    },
    nearest(position, radius) {
      let found: LivePet | null = null;
      let best = radius;
      for (const pet of pets) {
        const distance = Math.hypot(pet.position.x - position.x, pet.position.z - position.z);
        if (distance < best) { best = distance; found = pet; }
      }
      return found ? { id: found.id, name: found.name, position: { x: found.position.x, y: 0, z: found.position.z }, bond: found.bond } : null;
    },
    pet(id) {
      const pet = pets.find((candidate) => candidate.id === id);
      if (!pet) return null;
      pet.target = null;
      pet.route.length = 0;
      pet.wait = 2.5;
      pet.petUntil = clock + 2.4;
      pet.bond = Math.min(100, pet.bond + 5);
      bondMap[pet.id] = pet.bond;
      return {
        bond: pet.bond,
        text: pet.id === "cat"
          ? (pet.bond >= 30 ? `${pet.name}认出你了，绕着你的腿走 · 亲密度 ${pet.bond}` : `${pet.name}用头蹭了蹭你的手 · 亲密度 ${pet.bond}`)
          : (pet.bond >= 30 ? `${pet.name}认出你了，摇着尾巴跟上来 · 亲密度 ${pet.bond}` : `${pet.name}蹭了蹭你的手 · 亲密度 ${pet.bond}`),
      };
    },
    bonds() { return { ...bondMap }; },
    dispose() {
      disposed = true;
      for (const pet of pets) {
        scene.remove(pet.group);
        pet.mixer.stopAllAction();
        disposeObject(pet.group);
      }
      pets.length = 0;
    },
  };
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
  });
}
