import * as THREE from "three";
import { createGLTFLoader } from "./modelLoader";

type AircraftKind = "drone" | "helicopter" | "plane";
interface Aircraft {
  kind: AircraftKind;
  group: THREE.Group;
  center: { x: number; z: number };
  elapsed: number;
  rotors: Array<{ node: THREE.Object3D; axis: "x" | "y" | "z" }>;
}

const AIRCRAFT: { kind: AircraftKind; url: string; length: number }[] = [
  { kind: "drone", url: "./models/world/vehicles/camera_quadcopter.glb", length: 0.9 },
  { kind: "helicopter", url: "./models/world/vehicles/utility_helicopter.glb", length: 14 },
  { kind: "plane", url: "./models/world/vehicles/propeller_plane.glb", length: 21 },
];

export function createAerialTraffic(
  scene: THREE.Scene,
  center: { x: number; z: number },
  warmObject?: (object: THREE.Object3D, onReady: () => void) => void,
) {
  const loader = createGLTFLoader();
  const actors: Aircraft[] = AIRCRAFT.map(({ kind }) => {
    const group = new THREE.Group();
    group.name = `aerial-${kind}`;
    group.visible = false;
    scene.add(group);
    return { kind, group, center: { ...center }, elapsed: 0, rotors: [] };
  });
  let disposed = false;

  for (const [index, asset] of AIRCRAFT.entries()) {
    void loader.loadAsync(asset.url).then((gltf) => {
      if (disposed) { disposeModel(gltf.scene); return; }
      const actor = actors[index]!;
      const model = gltf.scene;
      model.name = `aerial-model-${asset.kind}`;
      const sourceBox = new THREE.Box3().setFromObject(model);
      const sourceSize = sourceBox.getSize(new THREE.Vector3());
      if (sourceSize.x > sourceSize.z * 1.12) model.rotation.y = -Math.PI / 2;
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      model.scale.multiplyScalar(asset.length / Math.max(size.x, size.z, 0.01));
      const fitted = new THREE.Box3().setFromObject(model);
      const mid = fitted.getCenter(new THREE.Vector3());
      model.position.set(-mid.x, -mid.y, -mid.z);
      model.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.isMesh) { mesh.castShadow = true; mesh.receiveShadow = true; }
        const name = object.name.toLowerCase();
        // Match ONLY dedicated propeller/rotor sub-nodes — never the fuselage root `propeller-plane*`!
        if (name === "propeller") {
          actor.rotors.push({ node: object, axis: "z" });
        } else if (name === "tail-rotor") {
          actor.rotors.push({ node: object, axis: "x" });
        } else if (name === "main-rotor" || /^rotor[-_]/.test(name)) {
          actor.rotors.push({ node: object, axis: "y" });
        }
      });
      const attach = () => {
        if (disposed) { disposeModel(model); return; }
        actor.group.add(model);
        actor.group.visible = true;
      };
      if (warmObject) warmObject(model, attach);
      else attach();
    }).catch((error: unknown) => console.warn(`[world2] aerial model unavailable: ${asset.url}`, error));
  }

  return {
    count: actors.length,
    update(dt: number, focus: { x: number; z: number }) {
      for (const actor of actors) {
        actor.elapsed += Math.min(0.1, dt);
        if (actor.kind === "drone") {
          const t = actor.elapsed * 0.24;
          actor.group.position.set(actor.center.x + Math.cos(t) * 36, 68 + Math.sin(t * 1.7) * 1.8, actor.center.z + Math.sin(t) * 36);
          actor.group.rotation.y = -t;
          for (const rotor of actor.rotors) rotor.node.rotation[rotor.axis] += dt * 24;
        } else if (actor.kind === "helicopter") {
          const t = actor.elapsed * 0.035;
          actor.group.position.set(actor.center.x + Math.cos(t) * 145, 165 + Math.sin(t * 2) * 3.0, actor.center.z + Math.sin(t) * 145);
          actor.group.rotation.y = -t + Math.PI / 2;
          for (const rotor of actor.rotors) rotor.node.rotation[rotor.axis] += dt * 18;
        } else {
          const across = (actor.elapsed * 44) % 1400 - 700;
          actor.group.position.set(actor.center.x + across, 260 + Math.sin(actor.elapsed * 0.15) * 2, actor.center.z - 210);
          actor.group.rotation.y = Math.PI / 2;
          for (const rotor of actor.rotors) rotor.node.rotation[rotor.axis] += dt * 40;
        }
        const distance = Math.hypot(actor.group.position.x - focus.x, actor.group.position.z - focus.z);
        actor.group.visible = distance < 740 && actor.group.children.length > 0;
      }
    },
    dispose() {
      disposed = true;
      for (const actor of actors) {
        actor.group.traverse((object) => {
          const mesh = object as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.geometry.dispose();
            for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
          }
        });
        scene.remove(actor.group);
      }
    },
  };
}

function disposeModel(root: THREE.Object3D): void {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
  });
}
