import * as THREE from "three";
import { clone as skeletonClone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { createGLTFLoader } from "./modelLoader";
import { createBirdFlight, PIGEON_MODEL } from "./birdFlight";
import type { Vec3Like } from "./character";
import type { PetNav } from "./pets";

const BIRD_URL = `./models/world/animals/${PIGEON_MODEL}`;
const BIRD_COUNT = 8;
const loader = createGLTFLoader();
type Pose = "idle" | "walk" | "fly" | "glide";

interface Bird {
  group: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Record<Pose, THREE.AnimationAction>;
  origin: THREE.Vector3;
  route: THREE.Vector3[];
  wait: number;
  nextFlight: number;
  pose: Pose;
  flight: ReturnType<typeof createBirdFlight> | null;
}

function setPose(bird: Bird, pose: Pose) {
  if (bird.pose === pose) return;
  bird.actions[bird.pose].fadeOut(0.18);
  bird.actions[pose].reset().fadeIn(0.18).play();
  bird.pose = pose;
}

export function createStreetBirds(scene: THREE.Scene, nav: PetNav, center: Vec3Like, groundAt = (_x: number, _z: number) => 0) {
  const birds: Bird[] = [];
  let disposed = false;
  let template: THREE.Group | null = null;

  void loader.loadAsync(BIRD_URL).then((gltf) => {
    template = gltf.scene;
    if (disposed) { disposeObject(template); template = null; return; }
    const clips = Object.fromEntries(gltf.animations.map((clip) => [clip.name.toLowerCase(), clip]));
    const names = ["idle", "walk", "fly", "glide"] as const;
    if (!names.every((name) => clips[name])) throw new Error("Pigeon animation clips incomplete");
    for (let i = 0; i < BIRD_COUNT; i++) {
      const angle = i / BIRD_COUNT * Math.PI * 2;
      const guessX = center.x + Math.cos(angle) * 4;
      const guessZ = center.z + Math.sin(angle) * 4;
      const [x, z] = nav.randomPointNear(guessX, guessZ, 3) ?? [guessX, guessZ];
      const model = skeletonClone(template);
      const group = new THREE.Group();
      group.name = "street-rock-pigeon";
      group.position.set(x, groundAt(x, z), z);
      group.rotation.y = angle;
      group.add(model);
      scene.add(group);
      const mixer = new THREE.AnimationMixer(model);
      const actions = {
        idle: mixer.clipAction(clips.idle!), walk: mixer.clipAction(clips.walk!),
        fly: mixer.clipAction(clips.fly!), glide: mixer.clipAction(clips.glide!),
      };
      actions.idle.play();
      mixer.update(0);
      birds.push({ group, mixer, actions, origin: group.position.clone(), route: [], wait: i * 0.2,
        nextFlight: 2 + i * 2.5, pose: "idle", flight: null });
    }
  }).catch((error: unknown) => console.warn(`[world2] street birds unavailable: ${BIRD_URL}`, error));

  return {
    count: BIRD_COUNT,
    update(dt: number, focus: Vec3Like) {
      for (const bird of birds) {
        const { group } = bird;
        const distanceToPlayer = Math.hypot(group.position.x - focus.x, group.position.z - focus.z);
        group.visible = distanceToPlayer < 68;
        if (!group.visible) continue;
        bird.nextFlight -= dt;
        if (!bird.flight && (bird.nextFlight <= 0 || (bird.nextFlight < 8 && distanceToPlayer < 3))) {
          bird.route.length = 0;
          bird.flight = createBirdFlight(group.position, group.rotation.y, 7 + Math.random() * 4, 3.5 + Math.random() * 2);
        }
        if (bird.flight) {
          const pose = bird.flight.step(dt, groundAt, group.position, group.rotation);
          setPose(bird, pose);
          if (pose === "idle") {
            bird.flight = null;
            bird.nextFlight = 18 + Math.random() * 20;
            bird.wait = 1.2;
          }
        } else {
          bird.wait -= dt;
          if (!bird.route.length && bird.wait <= 0) {
            const destination = nav.randomPointNear(bird.origin.x, bird.origin.z, 11);
            if (destination) {
              const path = nav.findPath?.([group.position.x, group.position.z], destination) ?? [];
              bird.route = path.slice(1).map(([x, z]) => new THREE.Vector3(x, 0, z));
            }
            bird.wait = 2 + Math.random() * 4;
          }
          const target = bird.route[0];
          if (target) {
            const dx = target.x - group.position.x, dz = target.z - group.position.z;
            const distance = Math.hypot(dx, dz);
            if (distance < 0.06) bird.route.shift();
            else {
              const heading = Math.atan2(dx, dz);
              const turn = Math.atan2(Math.sin(heading - group.rotation.y), Math.cos(heading - group.rotation.y));
              group.rotation.y += THREE.MathUtils.clamp(turn, -dt * 6, dt * 6);
              const step = Math.min(distance, dt * 0.68);
              group.position.x += dx / distance * step;
              group.position.z += dz / distance * step;
            }
          }
          group.position.y = groundAt(group.position.x, group.position.z);
          setPose(bird, bird.route.length ? "walk" : "idle");
        }
        bird.mixer.update(dt);
      }
    },
    dispose() {
      disposed = true;
      for (const bird of birds) {
        bird.group.removeFromParent();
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
