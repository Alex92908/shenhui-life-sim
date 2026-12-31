import * as THREE from "three";
import { createGLTFLoader } from "./modelLoader";

let taxiBeacon: Promise<THREE.Group> | undefined;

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
    grip.position.set(0, 0.071, side * 0.126);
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

export function getCarContactShadowTex(): THREE.CanvasTexture | null {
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

const sedanPaintSwatchCache = new WeakMap<THREE.MeshPhysicalMaterial, Map<number, THREE.MeshPhysicalMaterial>>();

/**
 * Upgrade sedan & supercar materials with Three.js `webgl_materials_car` showroom recipe:
 * metallic flake micro-normal map + clearcoat=1.0 + deep glass tint + grounded contact shadow.
 */
export function finishSedan(
  model: THREE.Object3D,
  fitted: THREE.Group,
  livery: "private" | "taxi" | "robotaxi",
  length: number,
  customPaintHex?: number,
  rightHandDrive = false,
) {
  fitSedanWipers(model);
  model.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const next = list.map((raw) => {
      const material = raw as THREE.MeshPhysicalMaterial;
      if (!material) return raw;
      if (/^glass\./.test(material.name)) {
        material.color.set(0x6b90a8);
        material.transparent = true;
        material.opacity = 0.38;
        material.depthWrite = false;
        material.transmission = 0;
        material.roughness = 0.08;
        material.metalness = 0.22;
        if ("clearcoat" in material) material.clearcoat = 0;
        material.envMapIntensity = 1.25;
        return material;
      }
      if (material.name === "paint") {
        const resolvedHex = livery === "taxi"
          ? (rightHandDrive ? 0xc81e1e : 0x0284c7)
          : livery === "robotaxi"
            ? 0xe2e8f0
            : (customPaintHex ?? 0x334155);
        let bucket = sedanPaintSwatchCache.get(material);
        if (!bucket) {
          bucket = new Map();
          sedanPaintSwatchCache.set(material, bucket);
        }
        const hit = bucket.get(resolvedHex);
        if (hit) return hit;
        const cloned = material.clone();
        cloned.color.set(resolvedHex);
        cloned.roughness = 0.14;
        cloned.metalness = 0.42;
        cloned.normalMap = null;
        if ("clearcoat" in cloned) {
          cloned.clearcoat = 0.92;
          cloned.clearcoatRoughness = 0.06;
        }
        cloned.envMapIntensity = 1.05;
        cloned.needsUpdate = true;
        bucket.set(resolvedHex, cloned);
        return cloned;
      }
      return material;
    });
    mesh.material = Array.isArray(mesh.material) ? next : next[0]!;
  });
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
  if (livery === "taxi" && typeof document !== "undefined") {
    const socket = new THREE.Group();
    socket.name = "taxi-roof-light";
    // The model is already fitted. Seat the rubber flange on the actual roof.
    model.updateWorldMatrix(true,true);
    const top = new THREE.Box3().setFromObject(model,true).max.y;
    const origin = fitted.getWorldPosition(new THREE.Vector3());
    origin.y = top;
    socket.position.y = fitted.worldToLocal(origin).y - 0.009;
    fitted.add(socket);
    taxiBeacon ??= createGLTFLoader().loadAsync("./models/vehicles/taxi-beacon.glb").then(asset => asset.scene);
    void taxiBeacon.then(template => socket.add(template.clone())).catch(() => { taxiBeacon = undefined; });
  }
}
