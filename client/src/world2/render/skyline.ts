// The bay sheet south of 深圳湾公园. Landmark towers are real places
// in shenzhenCity, not a ring of invented blocks around 大冲.

import * as THREE from "three";
import { SHENZHEN_BAY } from "../data/shenzhenWide";

export interface DistantCity {
  setTime(hour: number): void;
  dispose(): void;
}

export function createDistantCity(scene: THREE.Scene): DistantCity {
  const root = new THREE.Group();
  root.name = "distant-city";

  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(11000, 4200),
    new THREE.MeshBasicMaterial({ color: 0x123044, fog: false }),
  );
  water.rotation.x = -Math.PI / 2;
  // South of the park (larger z). The near edge sits just past the park, not over 大冲.
  water.position.set(SHENZHEN_BAY.x, 0.05, SHENZHEN_BAY.z + 2500);
  root.add(water);

  const shore = new THREE.Mesh(
    new THREE.PlaneGeometry(11000, 220),
    new THREE.MeshBasicMaterial({ color: 0x1c4d6e, fog: false, transparent: true, opacity: 0.85 }),
  );
  shore.rotation.x = -Math.PI / 2;
  shore.position.set(SHENZHEN_BAY.x, 0.08, SHENZHEN_BAY.z + 360);
  root.add(shore);
  scene.add(root);

  return {
    setTime() {},
    dispose() {
      scene.remove(root);
      root.traverse((node) => {
        const mesh = node as THREE.Mesh;
        mesh.geometry?.dispose();
        const material = mesh.material;
        if (Array.isArray(material)) material.forEach((item) => item.dispose());
        else material?.dispose();
      });
    },
  };
}
