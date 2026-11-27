import * as THREE from "three";
import { createGLTFLoader } from "./modelLoader";
import type { Vec3Like } from "./character";
import type { PetNav } from "./pets";

const BIRD_URL = "./models/world/animals/Pigeon.glb";
const BIRD_COUNT = 10;
const ROAM_RADIUS = 16;
const loader = createGLTFLoader();

interface Bird {
  group: THREE.Group;
  mixer: THREE.AnimationMixer;
  idle: THREE.AnimationAction;
  walk: THREE.AnimationAction;
  position: THREE.Vector3;
  origin: THREE.Vector3;
  destination: THREE.Vector3 | null;
  route: THREE.Vector3[];
  wait: number;
  walking: boolean;
  flying: boolean;
  flightAlt: number;
  phase: number;
}

/** A small flock of animated pigeons walking and wandering on the real slice navmesh. */
export function createStreetBirds(scene: THREE.Scene, nav: PetNav, center: Vec3Like) {
  const birds: Bird[] = [];
  let disposed = false;
  let template: THREE.Object3D | null = null;
  let clips: THREE.AnimationClip[] = [];

  void loader.loadAsync(BIRD_URL).then((gltf) => {
    template = gltf.scene;
    clips = gltf.animations;
    const bounds = new THREE.Box3().setFromObject(template);
    const size = bounds.getSize(new THREE.Vector3());
    const factor = 0.28 / Math.max(size.y, 0.01);
    const origin = bounds.getCenter(new THREE.Vector3());
    template.scale.multiplyScalar(factor);
    template.position.set(-origin.x * factor, -bounds.min.y * factor, -origin.z * factor);
    template.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) { mesh.castShadow = true; mesh.receiveShadow = true; }
    });
    if (disposed) { disposeObject(template); template = null; return; }

    for (let i = 0; i < BIRD_COUNT; i++) {
      const angle = (i / BIRD_COUNT) * Math.PI * 2;
      const initial = nav.randomPointNear(center.x + Math.cos(angle) * 4, center.z + Math.sin(angle) * 4, 3);
      const x = initial?.[0] ?? center.x + Math.cos(angle) * 4;
      const z = initial?.[1] ?? center.z + Math.sin(angle) * 4;
      const group = new THREE.Group();
      group.position.set(x, 0, z);
      group.rotation.y = Math.random() * Math.PI * 2;
      group.add(template.clone(true));
      scene.add(group);
      const mixer = new THREE.AnimationMixer(group);
      const idleClip = clips.find((clip) => clip.name.toLowerCase().includes("idle")) ?? clips[0]!;
      const walkClip = clips.find((clip) => clip.name.toLowerCase().includes("walk")) ?? idleClip;
      const idle = mixer.clipAction(idleClip);
      const walk = mixer.clipAction(walkClip);
      const flying = i >= 6;
      const flightAlt = flying ? 2.6 + (i % 3) * 1.1 : 0;
      (flying ? walk : idle).play();
      const position = new THREE.Vector3(x, flightAlt, z);
      group.position.y = flightAlt;
      birds.push({
        group, mixer, idle, walk, position, origin: position.clone(), destination: null,
        route: [], wait: Math.random() * 2, walking: flying, flying, flightAlt, phase: Math.random() * Math.PI * 2,
      });
    }
  }).catch((error: unknown) => console.warn(`[world2] street birds unavailable: ${BIRD_URL}`, error));

  return {
    count: BIRD_COUNT,
    update(dt: number, focus: Vec3Like) {
      for (const bird of birds) {
        bird.phase += dt;
        const visible = Math.hypot(bird.position.x - focus.x, bird.position.z - focus.z) < 68;
        bird.group.visible = visible;
        if (!visible) continue;
        if (!bird.destination) {
          bird.wait -= dt;
          if (bird.wait <= 0) {
            const destination = nav.randomPointNear(bird.origin.x, bird.origin.z, bird.flying ? ROAM_RADIUS * 1.6 : ROAM_RADIUS);
            if (destination && Math.hypot(destination[0] - bird.position.x, destination[1] - bird.position.z) > 1.2) {
              const path = !bird.flying ? (nav.findPath?.([bird.position.x, bird.position.z], destination) ?? []) : [];
              bird.route = path.length > 1
                ? path.slice(1).map(([x, z]) => new THREE.Vector3(x, 0, z))
                : [];
              bird.destination = bird.route.shift() ?? new THREE.Vector3(destination[0], bird.flightAlt, destination[1]);
            } else bird.wait = 1 + Math.random() * 2;
          }
        }
        if (bird.destination) {
          const dx = bird.destination.x - bird.position.x;
          const dz = bird.destination.z - bird.position.z;
          const distance = Math.hypot(dx, dz);
          const speed = bird.flying ? 2.2 : 0.85;
          const step = Math.min(distance, dt * speed);
          bird.position.x += (dx / Math.max(distance, 1e-5)) * step;
          bird.position.z += (dz / Math.max(distance, 1e-5)) * step;
          bird.group.rotation.y = Math.atan2(dx, dz);
          bird.position.y = bird.flying ? bird.flightAlt + Math.sin(bird.phase * 2.5) * 0.45 : 0;
          bird.group.position.copy(bird.position);
          if (distance < 0.08) {
            bird.destination = bird.route.shift() ?? null;
            if (!bird.destination) bird.wait = bird.flying ? 0.15 : 2 + Math.random() * 5;
          }
        }
        const walking = bird.flying || bird.destination !== null;
        if (walking !== bird.walking) {
          const from = bird.walking ? bird.walk : bird.idle;
          const to = walking ? bird.walk : bird.idle;
          from.fadeOut(0.2);
          to.reset().fadeIn(0.2).play();
          bird.walking = walking;
        }
        bird.mixer.update(dt);
      }
    },
    dispose() {
      disposed = true;
      for (const bird of birds) {
        scene.remove(bird.group);
        bird.mixer.stopAllAction();
      }
      birds.length = 0;
      if (template) { disposeObject(template); template = null; }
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
