import * as THREE from "three";
import { clone as skeletonClone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { createGLTFLoader } from "./modelLoader";

/** 深圳野生动物园 attraction pin. Animals stay inside this radius. */
const ZOO = { x: 2313.2, z: -5371.2 };
const ROAM = 48;
const SHOW = 80;
const LOAD = 220;

const SPECIES = [
  { file: "Deer.glb", height: 1.25, count: 3, speed: 0.9 },
  { file: "Stag.glb", height: 1.4, count: 1, speed: 1.0 },
  { file: "Horse.glb", height: 1.55, count: 2, speed: 1.3 },
  { file: "Cow.glb", height: 1.35, count: 2, speed: 0.6 },
  { file: "Bull.glb", height: 1.4, count: 1, speed: 0.65 },
  { file: "Alpaca.glb", height: 1.15, count: 2, speed: 0.75 },
  { file: "Donkey.glb", height: 1.1, count: 2, speed: 0.8 },
  { file: "Pig.glb", height: 0.55, count: 2, speed: 0.55 },
  { file: "Zebra.glb", height: 1.3, count: 2, speed: 1.15 },
  { file: "Giraffe.glb", height: 2.6, count: 2, speed: 0.7 },
  { file: "Fox.glb", height: 0.42, count: 2, speed: 1.1 },
  { file: "Wolf.glb", height: 0.75, count: 2, speed: 1.2 },
  { file: "Lion.glb", height: 1.05, count: 2, speed: 0.85 },
] as const;

interface Animal {
  group: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  idle: THREE.AnimationAction | null;
  walk: THREE.AnimationAction | null;
  walking: boolean;
  position: THREE.Vector3;
  home: THREE.Vector3;
  target: THREE.Vector3 | null;
  wait: number;
  speed: number;
}

const loader = createGLTFLoader();

function exactClip(clips: THREE.AnimationClip[], name: string): THREE.AnimationClip | undefined {
  return clips.find((clip) => (clip.name.split("|").pop() ?? clip.name) === name);
}

/** Quaternius animals that walk only inside the safari park. Foxes and wolves stay here. */
export function createZoo(scene: THREE.Scene, groundAt: (x: number, z: number) => number) {
  const animals: Animal[] = [];
  let disposed = false;
  let started = false;

  const place = (index: number, total: number): [number, number] => {
    const ring = 14 + (index % 4) * 9;
    const angle = (index / total) * Math.PI * 2;
    return [ZOO.x + Math.cos(angle) * ring, ZOO.z + Math.sin(angle) * ring];
  };

  const load = () => {
    let index = 0;
    const total = SPECIES.reduce((sum, species) => sum + species.count, 0);
    for (const species of SPECIES) {
      void loader.loadAsync(`./models/world/animals/${species.file}`).then((gltf) => {
        if (disposed) return;
        const template = gltf.scene;
        template.updateMatrixWorld(true);
        const bounds = new THREE.Box3().setFromObject(template);
        const size = bounds.getSize(new THREE.Vector3());
        const factor = species.height / Math.max(size.y, 0.01);
        const center = bounds.getCenter(new THREE.Vector3());
        template.scale.multiplyScalar(factor);
        template.position.set(-center.x * factor, -bounds.min.y * factor, -center.z * factor);
        template.traverse((object) => {
          const mesh = object as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.frustumCulled = false;
        });
        const idleClip = gltf.animations.length ? (exactClip(gltf.animations, "Idle") ?? gltf.animations[0]) : undefined;
        const walkClip = idleClip ? (exactClip(gltf.animations, "Walk") ?? idleClip) : undefined;
        for (let n = 0; n < species.count; n++) {
          const slot = index++;
          const [x, z] = place(slot, total);
          const model = skeletonClone(template);
          const group = new THREE.Group();
          group.name = `zoo-${species.file}`;
          group.position.set(x, groundAt(x, z), z);
          group.add(model);
          scene.add(group);
          const mixer = idleClip && walkClip ? new THREE.AnimationMixer(model) : null;
          const idle = mixer && idleClip ? mixer.clipAction(idleClip) : null;
          const walk = mixer && walkClip ? mixer.clipAction(walkClip) : null;
          idle?.play();
          animals.push({
            group,
            mixer,
            idle,
            walk,
            walking: false,
            position: new THREE.Vector3(x, group.position.y, z),
            home: new THREE.Vector3(x, 0, z),
            target: null,
            wait: Math.random() * 2,
            speed: species.speed,
          });
        }
      }).catch((error: unknown) => console.warn(`[world2] zoo model unavailable: ${species.file}`, error));
    }
  };

  return {
    update(dt: number, focus: { x: number; z: number }) {
      const parkDistance = Math.hypot(focus.x - ZOO.x, focus.z - ZOO.z);
      if (!started && parkDistance < LOAD) {
        started = true;
        load();
      }
      for (const animal of animals) {
        const visible = Math.hypot(animal.position.x - focus.x, animal.position.z - focus.z) < SHOW;
        animal.group.visible = visible;
        if (!visible) continue;
        if (!animal.target) {
          animal.wait -= dt;
          if (animal.wait <= 0) {
            const angle = Math.random() * Math.PI * 2;
            const radius = 4 + Math.random() * 10;
            let x = animal.home.x + Math.cos(angle) * radius;
            let z = animal.home.z + Math.sin(angle) * radius;
            const fromPark = Math.hypot(x - ZOO.x, z - ZOO.z);
            if (fromPark > ROAM) {
              x = ZOO.x + ((x - ZOO.x) / fromPark) * ROAM;
              z = ZOO.z + ((z - ZOO.z) / fromPark) * ROAM;
            }
            if (Math.hypot(x - animal.position.x, z - animal.position.z) > 1.4) {
              animal.target = new THREE.Vector3(x, 0, z);
            } else animal.wait = 1.5;
          }
        }
        let walking = false;
        if (animal.target) {
          const dx = animal.target.x - animal.position.x;
          const dz = animal.target.z - animal.position.z;
          const distance = Math.hypot(dx, dz);
          const step = Math.min(distance, dt * animal.speed);
          animal.position.x += (dx / Math.max(distance, 1e-5)) * step;
          animal.position.z += (dz / Math.max(distance, 1e-5)) * step;
          animal.group.rotation.y = Math.atan2(dx, dz);
          walking = distance > 0.08;
          if (!walking) {
            animal.target = null;
            animal.wait = 2 + Math.random() * 4;
          }
        }
        animal.position.y = groundAt(animal.position.x, animal.position.z);
        animal.group.position.copy(animal.position);
        if (animal.mixer && animal.idle && animal.walk && walking !== animal.walking) {
          const next = walking ? animal.walk : animal.idle;
          const prev = walking ? animal.idle : animal.walk;
          prev.fadeOut(0.2);
          next.reset().fadeIn(0.2).play();
          animal.walking = walking;
        } else if (!animal.mixer) {
          animal.walking = walking;
        }
        animal.mixer?.update(dt);
      }
    },
    dispose() {
      disposed = true;
      for (const animal of animals) {
        animal.mixer?.stopAllAction();
        scene.remove(animal.group);
      }
      animals.length = 0;
    },
  };
}
