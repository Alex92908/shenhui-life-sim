import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type Wheel = { steer: THREE.Group; roll: THREE.Group; radius: number; front: boolean; restY: number };

/** Thin vehicle glass can use alpha blending. Physical transmission would
 * redraw the opaque street scene into a refraction target for a windshield. */
export function simplifyVehicleGlass(root: THREE.Object3D) {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (!(material instanceof THREE.MeshPhysicalMaterial) || material.transmission <= 0) continue;
      material.transmission = 0;
      material.transparent = true;
      material.opacity = Math.min(material.opacity, 0.39);
      material.depthWrite = false;
    }
  });
}

/** Consolidate rigid body parts that use the same material. Keep the
 * windscreen and moving parts separate from the body. */
export function batchVehicleBody(model: THREE.Object3D) {
  const batches = new Map<string, { material: THREE.Material; meshes: THREE.Mesh[] }>();
  model.updateWorldMatrix(true, true);
  const toRoot = model.matrixWorld.clone().invert();
  model.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible || !mesh.geometry.index || Array.isArray(mesh.material)) return;
    const material = mesh.material as THREE.MeshPhysicalMaterial;
    if (material.transparent || material.transmission > 0) return;
    const layout = Object.entries(mesh.geometry.attributes).map(([name, attr]) =>
      `${name}:${attr.itemSize}:${attr.array.constructor.name}:${attr.normalized}`).sort().join("/");
    const key = `${material.uuid}/${layout}`;
    const batch = batches.get(key) ?? { material, meshes: [] };
    batch.meshes.push(mesh);
    batches.set(key, batch);
  });
  for (const { material, meshes } of batches.values()) {
    if (meshes.length < 2) continue;
    const transform = new THREE.Matrix4();
    const sources = meshes.map((mesh) => mesh.geometry.clone().applyMatrix4(transform.multiplyMatrices(toRoot, mesh.matrixWorld)));
    const merged = mergeGeometries(sources);
    for (const source of sources) source.dispose();
    if (!merged) continue;
    for (const mesh of meshes) mesh.visible = false;
    const mesh = new THREE.Mesh(merged, material);
    mesh.name = "vehicle-body-batch";
    model.add(mesh);
  }
}

/** Build the axle pivots in the fitted vehicle's coordinate system (+Z forward). */
export function createVehicleWheelRig(root: THREE.Group, model: THREE.Object3D) {
  const parts: THREE.Mesh[] = [];
  model.traverse((node) => { if ((node as THREE.Mesh).isMesh) parts.push(node as THREE.Mesh); });
  root.updateWorldMatrix(true, true);
  const toRoot = root.matrixWorld.clone().invert();
  const centers = new Map<THREE.Mesh, THREE.Vector3>();
  const wheels: Wheel[] = [];
  const splitGeometries: THREE.BufferGeometry[] = [];
  const addWheel = (box: THREE.Box3, members: THREE.Mesh[], front?: boolean) => {
    const steer = new THREE.Group();
    const roll = new THREE.Group();
    steer.name = "vehicle-axle";
    roll.name = "vehicle-wheel-roll";
    steer.position.copy(root.worldToLocal(box.getCenter(new THREE.Vector3())));
    root.add(steer);
    steer.add(roll);
    for (const member of members) roll.attach(member);
    batchVehicleBody(roll);
    const radius = (box.max.y - box.min.y) / 2;
    wheels.push({ steer, roll, radius, front: front ?? (steer.position.z > 0), restY: steer.position.y });
  };
  const handled = new Set<THREE.Mesh>();
  const tires = new Set(parts.filter((part) => /^(front_tire|rear_tire|107_reused_sculpted_tyre|wheel[-_](?:front|rear|back))/i.test(part.name)));
  for (const tire of tires) {
    if (handled.has(tire)) continue;
    const box = new THREE.Box3().setFromObject(tire, true);
    const center = box.getCenter(new THREE.Vector3());
    const stem = tire.name.replace(/_\d+$/, "");
    const bikeSide = /^(front|rear)_tire$/i.exec(tire.name)?.[1];
    const radius = (box.max.y - box.min.y) / 2;
    const members = parts.filter((part) => {
      if (handled.has(part)) return false;
      if (part === tire) return true;
      if (tires.has(part)) return false;
      if (part.name.startsWith(stem + "_")) return true;
      if (bikeSide) return new RegExp(`^${bikeSide}_(hub|rim|spoke|reflector)`, "i").test(part.name);
      if (!/^107_reused_|siped_tread|ventilated_brake_rotor|brake_rotor_hat|rotor_drill_recess/i.test(part.name)) return false;
      let partCenter = centers.get(part);
      if (!partCenter) {
        partCenter = new THREE.Box3().setFromObject(part, true).getCenter(new THREE.Vector3());
        centers.set(part, partCenter);
      }
      return partCenter.distanceToSquared(center) < radius * radius;
    });
    for (const member of members) handled.add(member);
    addWheel(box, members);
  }

  // These models export both wheels as one indexed mesh per material. Divide
  // the triangle indices by axle and retain the original positions and UVs.
  const combined = parts.filter((part) => !handled.has(part) && (
    /_tire_0$|_tyre_rubber$|_rims,_black_anodised$|_brake_disc_steel$/i.test(part.name)
    || (!Array.isArray(part.material) && part.material.name === "wheel")
  ));
  const groups: [THREE.Mesh[], THREE.Mesh[]] = [[], []];
  const tireBounds = [new THREE.Box3(), new THREE.Box3()];
  const vertex = new THREE.Vector3();
  const triangle = new THREE.Vector3();
  const partToRoot = new THREE.Matrix4();
  for (const part of combined) {
    const position = part.geometry.getAttribute("position");
    const index = part.geometry.index;
    const geometry = part.geometry;
    const indices: [number[], number[]] = [[], []];
    partToRoot.multiplyMatrices(toRoot, part.matrixWorld);
    const expandsTireBounds = !/rims|brake_disc/i.test(part.name);
    for (let i = 0; i + 2 < (index?.count ?? position.count); i += 3) {
      const a = index?.getX(i) ?? i, b = index?.getX(i + 1) ?? i + 1, c = index?.getX(i + 2) ?? i + 2;
      triangle.copy(vertex.fromBufferAttribute(position, a))
        .add(vertex.fromBufferAttribute(position, b))
        .add(vertex.fromBufferAttribute(position, c)).multiplyScalar(1 / 3).applyMatrix4(partToRoot);
      const side = triangle.z > 0 ? 1 : 0;
      indices[side].push(a, b, c);
      if (expandsTireBounds) {
        tireBounds[side]!.expandByPoint(vertex.fromBufferAttribute(position, a).applyMatrix4(part.matrixWorld));
        tireBounds[side]!.expandByPoint(vertex.fromBufferAttribute(position, b).applyMatrix4(part.matrixWorld));
        tireBounds[side]!.expandByPoint(vertex.fromBufferAttribute(position, c).applyMatrix4(part.matrixWorld));
      }
    }
    if (indices.every((row) => row.length > 0)) {
      for (const side of [0, 1] as const) {
        const split = part.clone(false);
        split.name += side ? "-front" : "-rear";
        split.geometry = geometry.clone().setIndex(indices[side]);
        split.geometry.clearGroups();
        splitGeometries.push(split.geometry);
        part.parent?.add(split);
        groups[side].push(split);
      }
      // Keep source resources owned by the model for normal teardown.
      part.visible = false;
    }
  }
  for (const side of [0, 1] as const) {
    if (groups[side].length && !tireBounds[side]!.isEmpty()) addWheel(tireBounds[side]!, groups[side], side === 1);
  }
  const hub = new THREE.Vector3();
  const suspension = new THREE.Vector3();
  const axle = new THREE.Vector3();
  const normal = new THREE.Vector3();
  return {
    fitGround(sample?: (x: number, z: number) => number) {
      for (const wheel of wheels) wheel.steer.position.y = wheel.restY;
      if (!sample || wheels.length !== 4) return;
      root.updateWorldMatrix(true, true);
      for (const wheel of wheels) {
        if (!wheel.steer.parent) continue;
        hub.setFromMatrixPosition(wheel.steer.matrixWorld);
        suspension.setFromMatrixColumn(wheel.steer.parent.matrixWorld, 1);
        const scale = axle.setFromMatrixColumn(wheel.steer.matrixWorld, 0).length();
        if (scale < 1e-5) continue;
        axle.divideScalar(scale);
        // The tread touches the tangent plane at the rim of its circular section.
        // Solve along suspension travel, with no change to the steering or roll pivots.
        const step = 0.12;
        const dx = (sample(hub.x + step, hub.z) - sample(hub.x - step, hub.z)) / (2 * step);
        const dz = (sample(hub.x, hub.z + step) - sample(hub.x, hub.z - step)) / (2 * step);
        normal.set(-dx, 1, -dz).normalize();
        const travelProjection = normal.dot(suspension);
        if (travelProjection < 0.25) continue;
        const axleProjection = normal.dot(axle);
        const treadReach = wheel.radius * scale * Math.sqrt(Math.max(0, 1 - axleProjection * axleProjection));
        const gap = (hub.y - sample(hub.x, hub.z)) * normal.y - treadReach;
        if (Number.isFinite(gap)) wheel.steer.position.y -= THREE.MathUtils.clamp(gap / travelProjection, -0.22, 0.48);
      }
    },
    bindFrontAxleTo(fork: THREE.Group) {
      for (const wheel of wheels) {
        if (!wheel.front) continue;
        fork.attach(wheel.steer);
        wheel.front = false;
        wheel.restY = wheel.steer.position.y;
      }
    },
    dispose() {
      for (const geometry of splitGeometries) geometry.dispose();
    },
    update(distance: number, steer: number, dt: number) {
      for (const wheel of wheels) {
        wheel.roll.rotation.x = (wheel.roll.rotation.x + distance / Math.max(0.08, wheel.radius)) % (2 * Math.PI);
        if (wheel.front) wheel.steer.rotation.y = THREE.MathUtils.damp(wheel.steer.rotation.y, -steer * 0.36, 12, dt);
      }
    },
  };
}
