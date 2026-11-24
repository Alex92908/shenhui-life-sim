import * as THREE from "three";
import type { SliceGreenArea } from "../cityData";

interface Butterfly {
  group: THREE.Group;
  left: THREE.Mesh;
  right: THREE.Mesh;
  home: THREE.Vector3;
  ring: [number, number][];
  target: THREE.Vector3 | null;
  wait: number;
  phase: number;
}

const PALETTE = [0xffbc42, 0xf07167, 0x70c1b3, 0xb388eb, 0xff8fab];

/** Low-poly butterflies flutter only inside mapped parks, gardens and grass areas. */
export function createParkInsects(scene: THREE.Scene, areas: SliceGreenArea[]) {
  const green = areas.filter((area) => /park|garden|playground|grass|meadow|recreation_ground|village_green/i.test(area.kind) && area.kind !== "pitch");
  const butterflies: Butterfly[] = [];
  for (const area of green) {
    const ring = area.footprint.slice(0, -1);
    if (ring.length < 3) continue;
    const areaSize = polygonArea(ring);
    const count = Math.min(10, Math.max(2, Math.floor(areaSize / 45)));
    for (let i = 0; i < count && butterflies.length < 32; i++) {
      const point = randomPointInRing(ring);
      if (!point) continue;
      const group = new THREE.Group();
      const color = PALETTE[(butterflies.length + i) % PALETTE.length]!;
      const wingMaterial = new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.72, emissive: color, emissiveIntensity: 0.08 });
      const bodyMaterial = new THREE.MeshStandardMaterial({ color: 0x27232a, roughness: 0.82 });
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.12, 2, 5), bodyMaterial);
      body.position.y = 0.06;
      group.add(body);
      const wingGeometry = new THREE.PlaneGeometry(0.19, 0.15, 1, 1);
      const leftPivot = new THREE.Group();
      const rightPivot = new THREE.Group();
      leftPivot.position.x = -0.025;
      rightPivot.position.x = 0.025;
      const left = new THREE.Mesh(wingGeometry, wingMaterial);
      const right = new THREE.Mesh(wingGeometry, wingMaterial);
      left.position.set(-0.085, 0.07, 0);
      right.position.set(0.085, 0.07, 0);
      leftPivot.add(left);
      rightPivot.add(right);
      group.add(leftPivot, rightPivot);
      group.position.set(point[0], 0.85, point[1]);
      group.visible = false;
      scene.add(group);
      butterflies.push({ group, left, right, home: new THREE.Vector3(point[0], 0.85, point[1]), ring, target: null, wait: Math.random() * 2, phase: Math.random() * Math.PI * 2 });
    }
  }

  return {
    count: butterflies.length,
    update(dt: number, focus: { x: number; z: number }) {
      for (const butterfly of butterflies) {
        butterfly.phase += dt;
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
        const flap = Math.sin(butterfly.phase * 12) * 0.72;
        butterfly.left.rotation.x = flap;
        butterfly.right.rotation.x = -flap;
      }
    },
    dispose() {
      for (const butterfly of butterflies) {
        const geometries = new Set<THREE.BufferGeometry>();
        const materials = new Set<THREE.Material>();
        butterfly.group.traverse((object) => {
          const mesh = object as THREE.Mesh;
          if (!mesh.isMesh) return;
          geometries.add(mesh.geometry);
          for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material);
        });
        geometries.forEach((geometry) => geometry.dispose());
        materials.forEach((material) => material.dispose());
        scene.remove(butterfly.group);
      }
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
