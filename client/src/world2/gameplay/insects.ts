import * as THREE from "three";
import { clone as skeletonClone } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { SliceGreenArea } from "../cityData";
import { createGLTFLoader } from "./modelLoader";

interface Butterfly {
  group: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  home: THREE.Vector3;
  ring: [number, number][];
  target: THREE.Vector3 | null;
  wait: number;
}

const BUTTERFLY_URL = "./models/world/animals/butterfly.glb";
const WINGSPAN_M = 0.34;
const loader = createGLTFLoader();

/** Photo-textured monarchs flutter only inside mapped parks, gardens and grass. */
export function createParkInsects(scene: THREE.Scene, areas: SliceGreenArea[]) {
  const green = areas.filter((area) => /park|garden|playground|grass|meadow|recreation_ground|village_green/i.test(area.kind) && area.kind !== "pitch");
  const butterflies: Butterfly[] = [];
  let disposed = false;
  let template: THREE.Object3D | null = null;
  for (const area of green) {
    const ring = area.footprint.slice(0, -1);
    if (ring.length < 3) continue;
    const areaSize = polygonArea(ring);
    const count = Math.min(10, Math.max(2, Math.floor(areaSize / 45)));
    for (let i = 0; i < count && butterflies.length < 32; i++) {
      const point = randomPointInRing(ring);
      if (!point) continue;
      const group = new THREE.Group();
      group.name = "monarch-butterfly";
      group.position.set(point[0], 0.85, point[1]);
      group.visible = false;
      scene.add(group);
      butterflies.push({ group, mixer: null, home: new THREE.Vector3(point[0], 0.85, point[1]), ring, target: null, wait: Math.random() * 2 });
    }
  }

  void loader.loadAsync(BUTTERFLY_URL).then((gltf) => {
    if (disposed) { disposeObject(gltf.scene); return; }
    const upright = new THREE.Group();
    upright.rotation.x = Math.PI / 2;
    upright.add(gltf.scene);
    upright.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(upright);
    const size = bounds.getSize(new THREE.Vector3());
    const factor = WINGSPAN_M / Math.max(size.x, size.y, size.z, 0.001);
    const center = bounds.getCenter(new THREE.Vector3());
    upright.scale.multiplyScalar(factor);
    upright.position.set(-center.x * factor, -center.y * factor, -center.z * factor);
    template = upright;
    template.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) {
        const standard = material as THREE.MeshStandardMaterial;
        standard.side = THREE.DoubleSide;
        standard.transparent = true;
        standard.alphaTest = 0.35;
        standard.depthWrite = true;
      }
    });
    const clip = gltf.animations.find((item) => item.name === "Flying") ?? gltf.animations[0];
    for (const butterfly of butterflies) {
      const model = skeletonClone(template);
      butterfly.group.add(model);
      if (!clip) continue;
      const mixer = new THREE.AnimationMixer(model);
      const action = mixer.clipAction(clip);
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.time = Math.random() * clip.duration;
      action.timeScale = 2.4;
      action.play();
      butterfly.mixer = mixer;
    }
  }).catch((error: unknown) => console.warn(`[world2] butterfly model unavailable: ${BUTTERFLY_URL}`, error));

  return {
    count: butterflies.length,
    update(dt: number, focus: { x: number; z: number }) {
      for (const butterfly of butterflies) {
        const distance = Math.hypot(butterfly.home.x - focus.x, butterfly.home.z - focus.z);
        butterfly.group.visible = distance < 46;
        if (!butterfly.group.visible) continue;
        if (!butterfly.target) {
          butterfly.wait -= dt;
          if (butterfly.wait <= 0) {
            const point = randomPointInRing(butterfly.ring, butterfly.home.x, butterfly.home.z, 4.5);
            if (point) butterfly.target = new THREE.Vector3(point[0], 0.85 + Math.random() * 0.5, point[1]);
            else butterfly.wait = 1.5;
          }
        }
        if (butterfly.target) {
          const dx = butterfly.target.x - butterfly.group.position.x;
          const dz = butterfly.target.z - butterfly.group.position.z;
          const distanceToTarget = Math.hypot(dx, dz);
          const step = Math.min(distanceToTarget, dt * 0.85);
          butterfly.group.position.x += dx / Math.max(distanceToTarget, 0.001) * step;
          butterfly.group.position.z += dz / Math.max(distanceToTarget, 0.001) * step;
          butterfly.group.position.y += (butterfly.target.y - butterfly.group.position.y) * Math.min(1, dt * 1.3);
          butterfly.group.rotation.y = Math.atan2(dx, dz);
          if (distanceToTarget < 0.12) { butterfly.target = null; butterfly.wait = 0.4 + Math.random() * 2; }
        }
        butterfly.mixer?.update(dt);
      }
    },
    dispose() {
      disposed = true;
      for (const butterfly of butterflies) {
        butterfly.mixer?.stopAllAction();
        scene.remove(butterfly.group);
      }
      butterflies.length = 0;
      if (template) { disposeObject(template); template = null; }
    },
  };
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const textured = material as THREE.MeshStandardMaterial;
      textured.map?.dispose();
      material.dispose();
    }
  });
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

function randomPointInRing(ring: [number, number][], cx?: number, cz?: number, radius?: number): [number, number] | null {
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
