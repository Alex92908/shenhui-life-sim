import * as THREE from "three";
import { SEDAN_STEERING_WHEEL, SEDAN_WIPER_PIVOT } from "./sedanFinish";
import { UTILITY_STEERING } from "./rideContacts";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type WheelBinding = { radius: number; front: boolean; restY: number; lateral: number };
type Wheel = { steer: THREE.Group; roll: THREE.Group; binding: WheelBinding };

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

function materialVisualKey(mat: THREE.Material): string {
  if (mat instanceof THREE.MeshStandardMaterial) {
    const p = mat as THREE.MeshPhysicalMaterial;
    return [
      mat.type,
      mat.color.getHexString(),
      mat.roughness.toFixed(2),
      mat.metalness.toFixed(2),
      mat.emissive.getHexString(),
      mat.emissiveIntensity.toFixed(2),
      mat.transparent ? "t" : "o",
      mat.opacity.toFixed(2),
      mat.side,
      mat.alphaTest.toFixed(2),
      mat.vertexColors ? "vc" : "nvc",
      mat.map?.uuid ?? "",
      mat.normalMap?.uuid ?? "",
      mat.roughnessMap?.uuid ?? "",
      mat.metalnessMap?.uuid ?? "",
      mat.emissiveMap?.uuid ?? "",
      (p.clearcoat ?? 0).toFixed(2),
    ].join("|");
  }
  return mat.uuid;
}

function copyAttrFloat32(attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, itemSize: number): THREE.Float32BufferAttribute {
  const count = attr.count;
  const arr = new Float32Array(count * itemSize);
  for (let i = 0; i < count; i++) {
    arr[i * itemSize] = attr.getX(i);
    if (itemSize > 1) arr[i * itemSize + 1] = attr.getY(i);
    if (itemSize > 2) arr[i * itemSize + 2] = attr.getZ(i);
    if (itemSize > 3) arr[i * itemSize + 3] = attr.getW(i);
  }
  return new THREE.Float32BufferAttribute(arr, itemSize);
}

function normalizeForBatch(
  src: THREE.BufferGeometry,
  matrix: THREE.Matrix4,
  keepUv: boolean,
  keepColor: boolean,
  bakeSolidColor?: THREE.Color,
): THREE.BufferGeometry {
  const g = src.index ? src.toNonIndexed() : src.clone();
  g.applyMatrix4(matrix);
  if (!g.getAttribute("normal")) g.computeVertexNormals();
  const pos = g.getAttribute("position");
  const norm = g.getAttribute("normal");
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", copyAttrFloat32(pos, 3));
  out.setAttribute("normal", copyAttrFloat32(norm, 3));
  if (keepUv) {
    const uv = g.getAttribute("uv");
    out.setAttribute("uv", uv ? copyAttrFloat32(uv, 2) : new THREE.Float32BufferAttribute(new Float32Array(pos.count * 2), 2));
  }
  if (bakeSolidColor) {
    const arr = new Float32Array(pos.count * 3);
    const r = bakeSolidColor.r, gr = bakeSolidColor.g, b = bakeSolidColor.b;
    for (let i = 0; i < pos.count; i++) {
      arr[i * 3] = r;
      arr[i * 3 + 1] = gr;
      arr[i * 3 + 2] = b;
    }
    out.setAttribute("color", new THREE.Float32BufferAttribute(arr, 3));
  } else if (keepColor) {
    const col = g.getAttribute("color");
    out.setAttribute("color", col ? copyAttrFloat32(col, 3) : new THREE.Float32BufferAttribute(new Float32Array(pos.count * 3).fill(1), 3));
  }
  g.dispose();
  return out;
}

function batchSubtreeMeshes(root: THREE.Object3D, skipDynamicPivots: boolean, collapseGrainTrims = false) {
  const batches = new Map<string, { material: THREE.Material; meshes: THREE.Mesh[] }>();
  const solidBatches = new Map<string, { side: THREE.Side; glossy: boolean; meshes: Array<{ mesh: THREE.Mesh; color: THREE.Color }> }>();
  const glassBatches = new Map<THREE.Side, Array<{ mesh: THREE.Mesh; color: THREE.Color }>>();
  const emissiveBatches = new Map<THREE.Side, Array<{ mesh: THREE.Mesh; color: THREE.Color }>>();
  root.updateWorldMatrix(true, true);
  const toRoot = root.matrixWorld.clone().invert();
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (
      !mesh.isMesh ||
      !mesh.visible ||
      mesh instanceof THREE.InstancedMesh ||
      (mesh as THREE.SkinnedMesh).isSkinnedMesh ||
      Array.isArray(mesh.material)
    ) return;
    if (skipDynamicPivots) {
      for (let part: THREE.Object3D | null = mesh.parent; part && part !== root; part = part.parent) {
        if (part.name === SEDAN_STEERING_WHEEL || part.name === SEDAN_WIPER_PIVOT ||
          part.name === UTILITY_STEERING || part.name === "vehicle-wheel-roll" || part.name.startsWith("Sedan_Door_") ||
          /^Door_(?:[LR]|[12][ab])$/.test(part.name) ||
          part.name.startsWith("Dozer_") || part.name.startsWith("Lift_Ram_") || part.name === "Blade") return;
      }
    }
    const material = mesh.material as THREE.MeshPhysicalMaterial;
    if (material.transmission > 0) return;
    if (material instanceof THREE.MeshStandardMaterial && !material.vertexColors) {
      const matNameLower = material.name.toLowerCase();
      const noColorTex = (!material.map || /^(?:glass\.|clearlens$)/.test(matNameLower)) && !material.emissiveMap && material.alphaTest === 0;
      if (material.transparent && noColorTex) {
        const list = glassBatches.get(material.side) ?? [];
        list.push({ mesh, color: material.color });
        glassBatches.set(material.side, list);
        return;
      }
      if (!material.transparent && !material.map && !material.emissiveMap && material.alphaTest === 0 && material.emissive.getHex() !== 0 && material.emissiveIntensity > 0.01) {
        const emCol = material.emissive.clone().multiplyScalar(Math.min(1.6, material.emissiveIntensity));
        emCol.r = Math.min(1, Math.max(emCol.r, material.color.r * 0.25));
        emCol.g = Math.min(1, Math.max(emCol.g, material.color.g * 0.25));
        emCol.b = Math.min(1, Math.max(emCol.b, material.color.b * 0.25));
        const list = emissiveBatches.get(material.side) ?? [];
        list.push({ mesh, color: emCol });
        emissiveBatches.set(material.side, list);
        return;
      }
      if (collapseGrainTrims && !material.transparent && material.alphaTest === 0 && (material.emissive.getHex() === 0 || material.emissiveIntensity <= 0.01)) {
        const label = `${matNameLower} ${mesh.name.toLowerCase()}`;
        const isChromeOrSteel = /^(?:chrome|steel\.001)$/.test(matNameLower);
        const isTireRubber = !isChromeOrSteel && (/\b(?:tyre|tire|tread|sidewall|rubber)\b/.test(label) || /^rubber\./.test(matNameLower));
        const isDarkPlasticTrim = !isChromeOrSteel && !isTireRubber && (
          /\b(?:plastic|trim|seal|seat|seat_insert|liner|mudguard|underbody)\b/.test(label) ||
          /^(?:interior|black\.001)$/.test(matNameLower)
        );
        if (isChromeOrSteel || isTireRubber || isDarkPlasticTrim) {
          const glossy = isChromeOrSteel;
          const skey = `${material.side}|${glossy ? "g" : "m"}`;
          const sb = solidBatches.get(skey) ?? { side: material.side, glossy, meshes: [] };
          const bakedColor = isChromeOrSteel
            ? new THREE.Color(matNameLower === "chrome" ? 0xdde4ec : 0xb8c2cc)
            : isTireRubber
              ? new THREE.Color(0x1e2024)
              : new THREE.Color(0x25282f);
          sb.meshes.push({ mesh, color: bakedColor });
          solidBatches.set(skey, sb);
          return;
        }
      }
    }
    const isUntexturedOpaqueSolid =
      material instanceof THREE.MeshStandardMaterial &&
      !material.map &&
      !material.normalMap &&
      !material.roughnessMap &&
      !material.metalnessMap &&
      !material.emissiveMap &&
      !material.transparent &&
      !material.vertexColors &&
      (material.emissive.getHex() === 0 || material.emissiveIntensity <= 0.01);
    if (isUntexturedOpaqueSolid) {
      const glossy = material.roughness < 0.45 || material.metalness > 0.35;
      const skey = `${material.side}|${glossy ? "g" : "m"}`;
      const sb = solidBatches.get(skey) ?? { side: material.side, glossy, meshes: [] };
      sb.meshes.push({ mesh, color: material.color });
      solidBatches.set(skey, sb);
      return;
    }
    const key = materialVisualKey(material);
    const batch = batches.get(key) ?? { material, meshes: [] };
    batch.meshes.push(mesh);
    batches.set(key, batch);
  });
  for (const { side, glossy, meshes } of solidBatches.values()) {
    if (meshes.length < 2) continue;
    const transform = new THREE.Matrix4();
    const sources = meshes.map(({ mesh, color }) => {
      transform.multiplyMatrices(toRoot, mesh.matrixWorld);
      return normalizeForBatch(mesh.geometry, transform, false, false, color);
    });
    const merged = mergeGeometries(sources, false);
    for (const source of sources) source.dispose();
    if (!merged) continue;
    for (const { mesh } of meshes) mesh.visible = false;
    const sharedMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: glossy ? 0.28 : 0.82,
      metalness: glossy ? 0.36 : 0.05,
      envMapIntensity: glossy ? 1.15 : 0.72,
      side,
    });
    const mergedMesh = new THREE.Mesh(merged, sharedMat);
    mergedMesh.name = "vehicle-solid-batch";
    mergedMesh.castShadow = false;
    mergedMesh.receiveShadow = false;
    root.add(mergedMesh);
  }
  for (const [side, meshes] of glassBatches) {
    if (meshes.length < 2) continue;
    const transform = new THREE.Matrix4();
    const sources = meshes.map(({ mesh, color }) => {
      transform.multiplyMatrices(toRoot, mesh.matrixWorld);
      return normalizeForBatch(mesh.geometry, transform, false, false, color);
    });
    const merged = mergeGeometries(sources, false);
    for (const source of sources) source.dispose();
    if (!merged) continue;
    for (const { mesh } of meshes) mesh.visible = false;
    const glassMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      roughness: 0.12,
      metalness: 0.16,
      envMapIntensity: 1.25,
      side,
    });
    const mergedMesh = new THREE.Mesh(merged, glassMat);
    mergedMesh.name = "vehicle-glass-batch";
    mergedMesh.castShadow = false;
    mergedMesh.receiveShadow = false;
    root.add(mergedMesh);
  }
  for (const [side, meshes] of emissiveBatches) {
    if (meshes.length < 2) continue;
    const transform = new THREE.Matrix4();
    const sources = meshes.map(({ mesh, color }) => {
      transform.multiplyMatrices(toRoot, mesh.matrixWorld);
      return normalizeForBatch(mesh.geometry, transform, false, false, color);
    });
    const merged = mergeGeometries(sources, false);
    for (const source of sources) source.dispose();
    if (!merged) continue;
    for (const { mesh } of meshes) mesh.visible = false;
    const emMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side,
    });
    const mergedMesh = new THREE.Mesh(merged, emMat);
    mergedMesh.name = "vehicle-emissive-batch";
    mergedMesh.castShadow = false;
    mergedMesh.receiveShadow = false;
    root.add(mergedMesh);
  }
  for (const { material, meshes } of batches.values()) {
    if (meshes.length < 2) continue;
    const std = material as THREE.MeshStandardMaterial;
    const keepUv = Boolean(std.map || std.normalMap || std.roughnessMap || std.metalnessMap || std.emissiveMap);
    const keepColor = Boolean(std.vertexColors);
    const transform = new THREE.Matrix4();
    const sources = meshes.map((mesh) => {
      transform.multiplyMatrices(toRoot, mesh.matrixWorld);
      return normalizeForBatch(mesh.geometry, transform, keepUv, keepColor);
    });
    const merged = mergeGeometries(sources, false);
    for (const source of sources) source.dispose();
    if (!merged) continue;
    for (const mesh of meshes) mesh.visible = false;
    const mergedMesh = new THREE.Mesh(merged, material);
    mergedMesh.name = "vehicle-body-batch";
    mergedMesh.castShadow = false;
    mergedMesh.receiveShadow = false;
    root.add(mergedMesh);
  }
}

/** Consolidate rigid body parts that share identical visual PBR properties, and
 * merge untextured solid-color parts into vertex-colored batches.
 * Never merge across `vehicle-wheel-roll` pivots so wheel axle transforms stay exact! */
export function batchVehicleBody(model: THREE.Object3D, collapseGrainTrims = true) {
  batchSubtreeMeshes(model, true, collapseGrainTrims);
  const subPivots: THREE.Object3D[] = [];
  model.traverse((part) => {
    if (
      part !== model &&
      (part.name === "vehicle-wheel-roll" || part.name === SEDAN_STEERING_WHEEL || part.name === SEDAN_WIPER_PIVOT ||
        part.name.startsWith("Sedan_Door_") || /^Door_(?:[LR]|[12][ab])$/.test(part.name))
    ) {
      subPivots.push(part);
    }
  });
  for (const pivot of subPivots) {
    batchSubtreeMeshes(pivot, false, collapseGrainTrims);
  }
}

function createTrackRig(model: THREE.Object3D) {
  const pad = model.getObjectByName("Track_Pad");
  const front = model.getObjectByName("Track_Front");
  const rear = model.getObjectByName("Track_Rear");
  if (!(pad instanceof THREE.Mesh) || !front || !rear) return null;
  pad.visible = false;
  const run = front.position.z - rear.position.z;
  const radius = 0.36;
  const end = Math.PI * radius;
  const perimeter = 2 * (run + end);
  const links = Math.round(perimeter / 0.178);
  const lateral = front.position.x;
  const worldScale = model.getWorldScale(new THREE.Vector3()).z;
  const belt = new THREE.InstancedMesh(pad.geometry, pad.material, links * 2);
  belt.name = "dozer-track-links";
  belt.receiveShadow = true;
  model.add(belt);
  const transform = new THREE.Object3D();
  const phases = [0, 0];
  const update = (distance: number, yaw: number) => {
    for (const side of [0, 1] as const) {
      const x = side === 0 ? -lateral : lateral;
      phases[side] = THREE.MathUtils.euclideanModulo(phases[side]! + distance / worldScale - x * yaw, perimeter);
      for (let i = 0; i < links; i++) {
        const at = (phases[side]! + i * perimeter / links) % perimeter;
        let angle = 0, y = radius, z = rear.position.z + at;
        if (at >= run + end && at < 2 * run + end) {
          angle = Math.PI; y = -radius; z = front.position.z - (at - run - end);
        } else if (at >= run) {
          const frontTurn = at < run + end;
          angle = frontTurn ? (at - run) / radius : Math.PI + (at - 2 * run - end) / radius;
          y = Math.cos(angle) * radius;
          z = (frontTurn ? front.position.z : rear.position.z) + Math.sin(angle) * radius;
        }
        transform.position.set(x, front.position.y + y, z);
        transform.rotation.x = angle;
        transform.updateMatrix();
        belt.setMatrixAt(side * links + i, transform.matrix);
      }
    }
    belt.instanceMatrix.needsUpdate = true;
  };
  update(0, 0);
  belt.computeBoundingSphere();
  belt.boundingSphere!.radius += 0.18;
  return update;
}

function createDozerBlade(model: THREE.Object3D) {
  const blade = model.getObjectByName("Blade");
  const edge = model.getObjectByName("Dozer_Cutting_Edge");
  const leftLever = model.getObjectByName("Dozer_Lever_L");
  const rightLever = model.getObjectByName("Dozer_Lever_R");
  if (!blade || !edge || !leftLever || !rightLever) return null;
  const direction = new THREE.Vector3(), target = new THREE.Vector3();
  const delta = new THREE.Quaternion();
  const cylinders = (["L", "R"] as const).flatMap((side) => {
    const cylinder = model.getObjectByName("Lift_Ram_" + side);
    const rod = model.getObjectByName("Lift_Ram_" + side + "_Rod");
    const pin = blade.getObjectByName("Dozer_Arm_Pin_" + side);
    if (!cylinder?.parent || !rod || !pin) return [];
    const parent = cylinder.parent;
    const rest = parent.worldToLocal(pin.getWorldPosition(new THREE.Vector3())).sub(cylinder.position);
    return [{ cylinder, parent, rod, pin, restDistance: rest.length(), direction: rest.normalize(),
      rotation: cylinder.quaternion.clone(), extension: rod.position.y }];
  });
  const restPitch = blade.rotation.x;
  let position = 0;
  return {
    update(work: boolean, throttle: number, steer: number, dt: number) {
      position = THREE.MathUtils.damp(position, work ? 1 : 0, 5.5, dt);
      blade.rotation.x = restPitch - (1 - position) * 0.16;
      leftLever.rotation.x = THREE.MathUtils.damp(leftLever.rotation.x, throttle * 0.19, 11, dt);
      leftLever.rotation.z = THREE.MathUtils.damp(leftLever.rotation.z, steer * 0.21, 11, dt);
      rightLever.rotation.x = (work ? 1 - position : -position) * 0.55;
      for (const ram of cylinders) {
        ram.parent.worldToLocal(ram.pin.getWorldPosition(target));
        direction.copy(target).sub(ram.cylinder.position);
        ram.rod.position.y = ram.extension + direction.length() - ram.restDistance;
        delta.setFromUnitVectors(ram.direction, direction.normalize());
        ram.cylinder.quaternion.copy(delta).multiply(ram.rotation);
      }
    },
    cuttingEdge: (out: THREE.Vector3) => edge.getWorldPosition(out),
    get lowered() { return position > 0.88; },
  };
}

/** Build the axle pivots in the fitted vehicle's coordinate system (+Z forward). */
export function createVehicleWheelRig(root: THREE.Group, model: THREE.Object3D) {
  const tracks = createTrackRig(model);
  const blade = createDozerBlade(model);
  const parts: THREE.Mesh[] = [];
  const authored: THREE.Object3D[] = [];
  const wheels: Wheel[] = [];
  root.traverse((node) => {
    const binding = node.userData.vehicleWheel as WheelBinding | undefined;
    const roll = binding && node.children.find((child) => child.name === "vehicle-wheel-roll");
    if (node instanceof THREE.Group && roll instanceof THREE.Group && binding) {
      wheels.push({ steer: node, roll, binding });
    }
  });
  // A traffic handoff clones the full prepared scene, including the axle pivots.
  if (wheels.length === 0) model.traverse((node) => {
    if (node.userData.wheelAssembly) authored.push(node);
    if (node instanceof THREE.Mesh) parts.push(node);
  });
  if (authored.length) parts.length = 0;
  root.updateWorldMatrix(true, true);
  const toRoot = root.matrixWorld.clone().invert();
  const centers = new Map<THREE.Mesh, THREE.Vector3>();
  const splitGeometries: THREE.BufferGeometry[] = [];
  const addWheel = (box: THREE.Box3, members: THREE.Object3D[], front?: boolean, axleCenter = box.getCenter(new THREE.Vector3())) => {
    const steer = new THREE.Group();
    const roll = new THREE.Group();
    steer.name = "vehicle-axle";
    roll.name = "vehicle-wheel-roll";
    steer.position.copy(root.worldToLocal(axleCenter));
    root.add(steer);
    steer.add(roll);
    for (const member of members) roll.attach(member);
    batchVehicleBody(roll);
    const radius = (box.max.y - box.min.y) / 2;
    const binding: WheelBinding = {
      radius, front: front ?? (steer.position.z > 0), restY: steer.position.y, lateral: steer.position.x,
    };
    steer.userData.vehicleWheel = binding;
    wheels.push({ steer, roll, binding });
  };
  for (const node of authored) {
    const box = new THREE.Box3().setFromObject(node, true);
    if (!box.isEmpty()) addWheel(box, [node], Boolean(node.userData.wheelSteers), node.getWorldPosition(new THREE.Vector3()));
  }
  const handled = new Set<THREE.Mesh>();
  // Truck GLBs split each wheel into rubber, rim and hub meshes. The tag
  // axle is fixed, even if its tire name lacks a front/rear designation.
  const wheelStem = (name: string) => /^(wheel[-_](?:(?:front|rear|back)[-_](?:left|right)|tag[-_]-?\d+))(?=$|[_/.-]|rubber|metal|accent|hub|rim)/i.exec(name)?.[1];
  const primaryTire = (name: string) => /^(?:front_tire|rear_tire|107_reused_sculpted_tyre)(?:[._]?\d+)?$/i.test(name)
    || Boolean(wheelStem(name) && (name === wheelStem(name) || /rubber$/i.test(name)));
  const tires = new Set(parts.filter((part) => primaryTire(part.name)));
  for (const tire of tires) {
    if (handled.has(tire)) continue;
    const box = new THREE.Box3().setFromObject(tire, true);
    const center = box.getCenter(new THREE.Vector3());
    const assembly = wheelStem(tire.name);
    const stem = tire.name.replace(/_\d+$/, "");
    const bikeSide = /^(front|rear)_tire$/i.exec(tire.name)?.[1];
    const radius = (box.max.y - box.min.y) / 2;
    const members = parts.filter((part) => {
      if (handled.has(part)) return false;
      if (part === tire) return true;
      if (assembly) return wheelStem(part.name) === assembly;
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
    addWheel(box, members, assembly ? /^wheel[-_]front/i.test(assembly) : undefined);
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
    blade,
    fitGround(sample?: (x: number, z: number) => number) {
      for (const wheel of wheels) wheel.steer.position.y = wheel.binding.restY;
      if (!sample || wheels.length < 4) return;
      // Suspension only samples direct steering pivots. Leave the cabin,
      // passengers and wheel graphics for the renderer's normal traversal.
      root.updateWorldMatrix(true, false);
      for (const wheel of wheels) {
        if (!wheel.steer.parent) continue;
        wheel.steer.updateWorldMatrix(wheel.steer.parent !== root, false);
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
        const treadReach = wheel.binding.radius * scale * Math.sqrt(Math.max(0, 1 - axleProjection * axleProjection));
        const gap = (hub.y - sample(hub.x, hub.z)) * normal.y - treadReach;
        if (Number.isFinite(gap)) wheel.steer.position.y -= THREE.MathUtils.clamp(gap / travelProjection, -0.22, 0.48);
      }
    },
    bindFrontAxleTo(fork: THREE.Group) {
      for (const wheel of wheels) {
        if (!wheel.binding.front) continue;
        fork.attach(wheel.steer);
        wheel.binding.front = false;
        wheel.binding.restY = wheel.steer.position.y;
      }
    },
    dispose() {
      for (const geometry of splitGeometries) geometry.dispose();
    },
    update(distance: number, steer: number, dt: number, yawDelta = 0) {
      if (Math.abs(distance) + Math.abs(yawDelta) > 0.0001) tracks?.(distance, yawDelta);
      for (const wheel of wheels) {
        const travel = distance - wheel.binding.lateral * yawDelta;
        wheel.roll.rotation.x = (wheel.roll.rotation.x + travel / Math.max(0.08, wheel.binding.radius)) % (2 * Math.PI);
        if (wheel.binding.front) wheel.steer.rotation.y = THREE.MathUtils.damp(wheel.steer.rotation.y, -steer * 0.36, 12, dt);
      }
    },
  };
}
