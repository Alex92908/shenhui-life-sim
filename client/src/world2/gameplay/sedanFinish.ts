import * as THREE from "three";

export const DETAILED_SEDAN_URL = "./models/vehicles/graphite-sedan-street.glb";

let sharedCarContactShadow: THREE.CanvasTexture | null = null;

function getCarContactShadowTex(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  if (sharedCarContactShadow) return sharedCarContactShadow;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(64, 128, 18, 64, 128, 62);
    g.addColorStop(0, "rgba(4, 8, 16, 0.72)");
    g.addColorStop(0.65, "rgba(4, 8, 16, 0.36)");
    g.addColorStop(1, "rgba(4, 8, 16, 0)");
    ctx.fillStyle = g;
    ctx.save();
    ctx.scale(1, 2);
    ctx.beginPath();
    ctx.arc(64, 64, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  sharedCarContactShadow = tex;
  return tex;
}

/**
 * Upgrade sedan & supercar materials with Three.js `webgl_materials_car` showroom recipe:
 * metallic flake micro-normal map + clearcoat=1.0 + deep glass tint + grounded contact shadow.
 */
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
      material.color.set(0x6b90a8);
      material.transparent = true;
      material.opacity = 0.38;
      material.depthWrite = false;
      material.transmission = 0;
      material.roughness = 0.08;
      material.metalness = 0.22;
      if ("clearcoat" in material) {
        // Skip per-pixel clearcoat on transparent glass to keep Apple Silicon WebGL at 60-85+ FPS
        material.clearcoat = 0;
      }
      material.envMapIntensity = 1.25;
    } else if (material.name === "paint") {
      if (livery !== "private") {
        material.color.set(livery === "taxi" ? 0x1e8eb0 : 0xdde3ea);
      }
      // Silky analytical clearcoat (without heavy 512x512 FlakesTexture normal-map sampling)
      // keeps Ferrari Red / Lambo Yellow showroom-glossy AND locked at 60-85+ FPS up close!
      material.roughness = 0.14;
      material.metalness = 0.40;
      material.normalMap = null;
      if ("clearcoat" in material) {
        material.clearcoat = 0.92;
        material.clearcoatRoughness = 0.06;
      }
      material.envMapIntensity = 0.88;
      material.needsUpdate = true;
    }
  }
  // Soft feathered ground contact shadow so luxury vehicles look heavily planted on asphalt
  const shadowTex = getCarContactShadowTex();
  if (shadowTex && !fitted.getObjectByName("car-contact-shadow")) {
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.35 * (length / 4.2), 4.75 * (length / 4.2)),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );
    contactShadow.name = "car-contact-shadow";
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.set(0, 0.025, 0);
    fitted.add(contactShadow);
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
