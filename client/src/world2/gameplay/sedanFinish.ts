import * as THREE from "three";

export const DETAILED_SEDAN_URL = "./models/vehicles/graphite-sedan-street.glb";

/** Make the authored cabin visible through the glass and fit a taxi livery to the same body. */
export function finishSedan(model: THREE.Object3D, fitted: THREE.Group, livery: "private" | "taxi" | "robotaxi", length: number) {
  const materials = new Set<THREE.MeshPhysicalMaterial>();
  model.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      materials.add(material as THREE.MeshPhysicalMaterial);
    }
  });
  for (const material of materials) {
    if (/^glass\./.test(material.name)) {
      material.color.set(0x87a1ac);
      material.transparent = true;
      material.opacity = 0.35;
      material.depthWrite = false;
      material.transmission = 0;
      material.roughness = 0.24;
      material.metalness = 0.03;
    } else if (material.name === "paint" && livery !== "private") {
      material.color.set(livery === "taxi" ? 0x2c9cbd : 0xceced1);
    }
  }
  const badge = new THREE.Mesh(
    new THREE.CircleGeometry(0.049, 20),
    new THREE.MeshStandardMaterial({ color: 0xc4d0d8, roughness: 0.34, metalness: 0.58 }),
  );
  badge.name = "sedan-front-emblem";
  badge.position.set(0, 0.57 * length / 4.2, length / 2 + 0.004);
  fitted.add(badge);
  if (livery === "taxi") {
    const light = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.093, 0.20),
      new THREE.MeshStandardMaterial({ color: 0xf5eed7, emissive: 0xffdab0, emissiveIntensity: 0.25, roughness: 0.72 }));
    light.name = "taxi-roof-light";
    light.position.set(0, 1.39 * length / 4.2, 0);
    fitted.add(light);
  }
}
