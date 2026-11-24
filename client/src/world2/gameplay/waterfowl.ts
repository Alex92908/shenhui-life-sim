import * as THREE from "three";
import { createGLTFLoader } from "./modelLoader";
import type { SliceGreenArea } from "../cityData";

interface DuckActor {
  group: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  home: THREE.Vector3;
  target: THREE.Vector3 | null;
  ring: [number, number][];
  wait: number;
  phase: number;
}

const loader = createGLTFLoader();
const DUCK_URL = "./models/world/animals/Duck.glb";

/** Animated ducks stay inside OSM-mapped ponds instead of being scattered decor. */
export function createWaterfowl(scene: THREE.Scene, areas: SliceGreenArea[]) {
  const ponds = areas.filter((area) => area.kind === "water" && area.footprint.length >= 4);
  const actors: DuckActor[] = [];
  for (const pond of ponds) {
    const ring = pond.footprint.slice(0, -1);
    const areaSize = polygonArea(ring);
    const count = Math.max(1, Math.min(3, Math.ceil(areaSize / 90)));
    for (let i = 0; i < count; i++) {
      const p = pointInRingRandom(ring);
      if (!p) continue;
      const home = new THREE.Vector3(p[0], 0, p[1]);
      const group = new THREE.Group();
      group.position.set(home.x, 0.05, home.z);
      group.visible = false;
      scene.add(group);
      actors.push({ group, mixer: null, home, target: null, ring, wait: 0.5 + Math.random() * 3, phase: Math.random() * Math.PI * 2 });
    }
  }

  let disposed = false;
  let template: THREE.Object3D | null = null;
  let clips: THREE.AnimationClip[] = [];
  void loader.loadAsync(DUCK_URL).then((gltf) => {
    if (disposed) { disposeModel(gltf.scene); return; }
    template = gltf.scene;
    clips = gltf.animations;
    const bounds = new THREE.Box3().setFromObject(template);
    const size = bounds.getSize(new THREE.Vector3());
    const factor = 0.58 / Math.max(size.y, 0.01);
    const center = bounds.getCenter(new THREE.Vector3());
    template.scale.multiplyScalar(factor);
    template.position.set(-center.x * factor, -bounds.min.y * factor, -center.z * factor);
    template.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) { mesh.castShadow = true; mesh.receiveShadow = true; }
    });
    for (const actor of actors) {
      const model = template.clone(true);
      actor.group.add(model);
      actor.group.visible = true;
      const mixer = new THREE.AnimationMixer(model);
      const clip = clips.find((candidate) => /idle|swim|walk/i.test(candidate.name)) ?? clips[0];
      if (clip) mixer.clipAction(clip).play();
      actor.mixer = mixer;
    }
  }).catch((error: unknown) => console.warn(`[world2] mapped pond ducks unavailable: ${DUCK_URL}`, error));

  return {
    count: actors.length,
    update(dt: number, focus: { x: number; z: number }) {
      for (const actor of actors) {
        actor.phase += dt;
        const distance = Math.hypot(actor.home.x - focus.x, actor.home.z - focus.z);
        actor.group.visible = distance < 95 && actor.group.children.length > 0;
        if (!actor.group.visible) continue;
        if (!actor.target) {
          actor.wait -= dt;
          if (actor.wait <= 0) {
            const p = pointInRingRandom(actor.ring, actor.home.x, actor.home.z, 3.5);
            if (p) actor.target = new THREE.Vector3(p[0], 0, p[1]);
            else actor.wait = 2;
          }
        }
        if (actor.target) {
          const dx = actor.target.x - actor.group.position.x;
          const dz = actor.target.z - actor.group.position.z;
          const distanceToTarget = Math.hypot(dx, dz);
          const step = Math.min(distanceToTarget, dt * 0.32);
          actor.group.position.x += dx / Math.max(distanceToTarget, 0.001) * step;
          actor.group.position.z += dz / Math.max(distanceToTarget, 0.001) * step;
          actor.group.rotation.y = Math.atan2(dx, dz);
          if (distanceToTarget < 0.12) { actor.target = null; actor.wait = 2 + Math.random() * 5; }
        }
        actor.group.position.y = 0.06 + Math.sin(actor.phase * 2.2) * 0.035;
        actor.mixer?.update(dt);
      }
    },
    dispose() {
      disposed = true;
      for (const actor of actors) {
        actor.mixer?.stopAllAction();
        scene.remove(actor.group);
      }
      if (template) { disposeModel(template); template = null; }
      actors.length = 0;
    },
  };
}

function pointInRing(x: number, z: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

function pointInRingRandom(ring: [number, number][], cx?: number, cz?: number, radius?: number): [number, number] | null {
  const minX = cx === undefined ? Math.min(...ring.map((p) => p[0])) : cx - (radius ?? 0);
  const maxX = cx === undefined ? Math.max(...ring.map((p) => p[0])) : cx + (radius ?? 0);
  const minZ = cz === undefined ? Math.min(...ring.map((p) => p[1])) : cz - (radius ?? 0);
  const maxZ = cz === undefined ? Math.max(...ring.map((p) => p[1])) : cz + (radius ?? 0);
  for (let i = 0; i < 40; i++) {
    const x = minX + Math.random() * (maxX - minX);
    const z = minZ + Math.random() * (maxZ - minZ);
    if (pointInRing(x, z, ring)) return [x, z];
  }
  return null;
}

function polygonArea(ring: [number, number][]): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    area += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(area) / 2;
}

function disposeModel(root: THREE.Object3D): void {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
  });
}
