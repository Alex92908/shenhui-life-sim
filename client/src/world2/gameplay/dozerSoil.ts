import * as THREE from "three";
import { surfaceCanvas } from "../render/surfaceKit";

/** Movable loose fill for blade work. The street and base terrain stay intact. */
export function createDozerSoil(scene: THREE.Scene, groundAt: (x: number, z: number) => number) {
  const geometry = new THREE.PlaneGeometry(3.7, 2.7, 30, 22);
  geometry.rotateX(-Math.PI / 2);
  const vertices = geometry.getAttribute("position");
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i), z = vertices.getZ(i);
    const radius = Math.hypot(x / 1.85, z / 1.35);
    const falloff = Math.max(0, 1 - radius ** 2) ** 1.55;
    const grain = 0.055 * Math.sin(x * 18 + z * 9) * Math.cos(z * 16 - x * 3);
    vertices.setY(i, 0.015 + falloff * (0.53 + grain + 0.12 * Math.cos(z * 5 + x * 2)));
  }
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ color: 0x9a7250, map: surfaceCanvas("sand"), roughness: 0.96 });
  const soil = new THREE.Mesh(geometry, material);
  soil.name = "dozer-loose-fill";
  soil.castShadow = soil.receiveShadow = true;
  soil.visible = false;
  scene.add(soil);
  const move = (x: number, z: number) => soil.position.set(x, groundAt(x, z), z);
  return {
    place(x: number, z: number, yaw: number) {
      move(x, z);
      soil.scale.set(1, 1, 1);
      soil.rotation.y = yaw;
      soil.visible = true;
    },
    push(edge: THREE.Vector3, yaw: number, travel: number, clear: (x: number, z: number) => boolean) {
      if (!soil.visible || travel <= 0.001 || Math.abs(edge.y - soil.position.y) > 0.34) return false;
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      const dx = soil.position.x - edge.x, dz = soil.position.z - edge.z;
      const ahead = dx * fx + dz * fz;
      const across = dx * fz - dz * fx;
      if (ahead < -0.20 || ahead > 1.4 || Math.abs(across) > 1.35) return false;
      const advance = Math.min(0.18, Math.max(travel * 0.87, 1.02 - ahead));
      const x = soil.position.x + fx * advance, z = soil.position.z + fz * advance;
      if (!clear(x, z)) return false;
      move(x, z);
      soil.scale.z = Math.min(1.55, soil.scale.z + advance * 0.026);
      soil.scale.y = 1 / soil.scale.z;
      return true;
    },
    dispose() { soil.removeFromParent(); geometry.dispose(); material.dispose(); },
  };
}
