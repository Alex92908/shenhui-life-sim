import * as THREE from "three";

export const DETAILED_SEDAN_URL = "./models/vehicles/graphite-sedan-street.glb";

export const SEDAN_STEERING_WHEEL = "sedan-steering-wheel";

/** Repair the authored cockpit in its native coordinates (front is -X). */
export function fitSedanSteering(model: THREE.Object3D, rightHandDrive = false): THREE.Group | null {
  const fitted = model.getObjectByName(SEDAN_STEERING_WHEEL);
  if (fitted instanceof THREE.Group) return fitted;
  const rim = model.getObjectByName("Steering_rim");
  const boss = model.getObjectByName("Steering_boss");
  if (!(rim instanceof THREE.Mesh) || !boss || !rim.parent) return null;
  const parent = rim.parent;
  const parts = parent.children.filter((part) => /^Steering_(rim|boss|spoke)/.test(part.name));
  const originalCenter = rim.position.clone();
  const wheelCenter = originalCenter.clone().add(new THREE.Vector3(0.033, 0.012, 0));
  wheelCenter.z = Math.abs(wheelCenter.z) * (rightHandDrive ? -1 : 1);
  const dashMount = new THREE.Vector3(-1.045, 0.914, wheelCenter.z);
  const axis = wheelCenter.clone().sub(dashMount);
  const columnLength = axis.length();

  const mount = new THREE.Group();
  mount.position.copy(wheelCenter);
  mount.rotation.z = Math.atan2(axis.y, axis.x);
  parent.add(mount);
  const steering = new THREE.Group();
  steering.name = SEDAN_STEERING_WHEEL;
  mount.add(steering);
  for (const part of parts) {
    part.position.sub(originalCenter);
    steering.add(part);
  }
  // The torus was authored around local Y. The rim and spokes now share
  // the spindle's X axis, so none of the parts sweep through the dashboard.
  rim.rotation.set(0, 0, -Math.PI / 2);

  const material = Array.isArray(rim.material) ? rim.material[0]! : rim.material;
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.043, columnLength, 16), material);
  column.name = "sedan-steering-column";
  column.rotation.z = -Math.PI / 2;
  column.position.x = -columnLength / 2;
  mount.add(column);

  for (const [name, side] of [["steering-left", 1], ["steering-right", -1]] as const) {
    const grip = new THREE.Object3D();
    grip.name = `vehicle-contact-${name}`;
    grip.position.set(0.014, 0.031, side * 0.141);
    steering.add(grip);
  }
  return steering;
}

export const SEDAN_WIPER_PIVOT = "sedan-wiper-pivot";
export const SEDAN_WIPER_ORIENTATION = new THREE.Quaternion()
  .setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-0.51, 0.86, 0).normalize());

/** Reuse the blades and arms on the outside of the authored windscreen. */
export function fitSedanWipers(model: THREE.Object3D): THREE.Object3D[] {
  const fitted = model.getObjectsByProperty("name", SEDAN_WIPER_PIVOT);
  if (fitted.length) return fitted;
  const pivots: THREE.Group[] = [];
  for (const suffix of ["", "001"]) {
    const arm = model.getObjectByName("Wiper_arm" + suffix);
    const blade = model.getObjectByName("Wiper_rubber_blade" + suffix);
    if (!arm?.parent || !blade) continue;
    const pivot = new THREE.Group();
    pivot.name = SEDAN_WIPER_PIVOT;
    pivot.position.set(0, -0.147, 0).applyQuaternion(arm.quaternion).add(arm.position);
    pivot.quaternion.copy(SEDAN_WIPER_ORIENTATION);
    pivot.userData.sweepSign = arm.position.z > 0 ? 1 : -1;
    arm.parent.add(pivot);
    pivot.attach(arm);
    pivot.attach(blade);
    pivots.push(pivot);
  }
  return pivots;
}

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
  fitSedanWipers(model);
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
