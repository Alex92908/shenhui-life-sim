import * as THREE from "three";
import { metroStationLabel, railServiceCopy, type MetroGrade, type RailService } from "../data/metroAccess";
import type { PhysicsWorld } from "../physics";
import type { CharacterRig, Vec3Like } from "./character";
import { createMetroBoarding } from "./metroBoarding";

type Collider = ReturnType<PhysicsWorld["world"]["createCollider"]>;
export type MetroStationZone = "entry" | "stairs" | "hall" | "gate" | "platform";
export type MetroLiftFloor = "street" | "hall" | "platform";
export const METRO_LIFT_LABELS: Record<MetroLiftFloor, string> = { street: "街面出入口", hall: "站厅", platform: "站台" };
export const METRO_STAFF = {
  security: { name: "安检员", line: "从站厅闸机进入付费区，沿通道前往站台。" },
  cashier: { name: "票务员", line: "可在站台选目的站并查看票价。登车发车后扣费，离站可取消候车。" },
  cleaner: { name: "保洁员", line: "请留在黄色安全线内，车门打开后先下后上。" },
} as const;

const ENTRY = 14.6;
const GATE = -3.24;

export function buildMetroStationInterior(
  group: THREE.Group, physics: PhysicsWorld, origin: Vec3Like, station: string, grade: MetroGrade, colliders: Collider[], rig?: CharacterRig,
  streetPlatform = false, service: RailService = "metro",
) {
  const copy = railServiceCopy(service);
  const direction = grade === "underground" ? -1 : grade === "elevated" ? 1 : 0;
  const hallY = direction * 3.35;
  const platformY = streetPlatform ? 0 : direction ? direction * 6.35 : 1.08;
  const painted = new THREE.MeshStandardMaterial({ color: 0xdfe5e4, roughness: 0.88, side: THREE.DoubleSide });
  const trim = new THREE.MeshStandardMaterial({ color: 0x37616b, roughness: 0.62 });
  const stone = new THREE.MeshStandardMaterial({ color: 0xb2b8b6, roughness: 0.88 });
  const titanium = new THREE.MeshStandardMaterial({ color: 0x899ca0, roughness: 0.43, metalness: 0.28 });
  const tread = new THREE.MeshStandardMaterial({ color: 0x3b5156, roughness: 0.91 });
  const safety = new THREE.MeshStandardMaterial({ color: 0xdca52e, roughness: 0.9 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x9ebec5, transparent: true, opacity: 0.52, roughness: 0.42, depthWrite: false });
  const lamp = new THREE.MeshBasicMaterial({ color: grade === "elevated" ? 0xebf8ff : 0xe4feff });
  const marker = new THREE.MeshBasicMaterial({ color: 0xc94f43 });
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const items = new Map<THREE.Material, THREE.Matrix4[]>();
  const setup = new THREE.Object3D();
  const escalators: { treads: THREE.InstancedMesh; front: number; back: number; top: number; bottom: number; x: number; direction: number }[] = [];

  function panel(x: number, y: number, z: number, w: number, h: number, d: number,
    material: THREE.Material = painted, solid = false, tilt = 0) {
    setup.position.set(x, y, z);
    setup.rotation.set(tilt, 0, 0);
    setup.scale.set(w, h, d);
    setup.updateMatrix();
    const list = items.get(material) ?? [];
    list.push(setup.matrix.clone());
    items.set(material, list);
    if (solid) {
      const collider = physics.world.createCollider(physics.rapier.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
        .setTranslation(origin.x + x, origin.y + y, origin.z + z));
      physics.markBuildingCollider(collider);
      colliders.push(collider);
    }
  }

  function floor(w: number, back: number, front: number, y: number) {
    const mid = (front + back) / 2, d = front - back;
    panel(0, y - 0.12, mid, w, 0.24, d, stone, true);
    for (const side of [-1, 1]) {
      const wall = grade === "elevated" || streetPlatform ? glass : painted;
      panel(side * (w / 2 + 0.09), y + 1.62, mid, 0.18, 3.24, d, wall, true);
      panel(side * (w / 2 - 0.015), y + 0.20, mid, 0.11, 0.40, d, trim);
      for (let z = back + 0.9; grade === "elevated" && z < front; z += 2.4) {
        panel(side * (w / 2 + 0.05), y + 1.6, z, 0.13, 3.2, 0.095, titanium);
      }
    }
    panel(0, y + 3.31, mid, w + 0.3, 0.14, d, painted, true);
    panel(0, y + 3.22, mid, w * 0.18, 0.05, Math.max(0.5, d - 0.5), lamp);
  }

  function flight(front: number, back: number, top: number, bottom: number, width: number) {
    const span = front - back;
    if (Math.abs(top - bottom) < 0.1) {
      floor(width, back, front, bottom);
      return;
    }
    // Collision follows the step nosings as a continuous ramp. Rendering
    // keeps individual rises and nosed treads, even when descending.
    const a = [-width / 2, top, front], b = [width / 2, top, front];
    const c = [-width / 2, bottom, back], d = [width / 2, bottom, back];
    const collider = physics.world.createCollider(physics.rapier.ColliderDesc.trimesh(
      Float32Array.from([...a, ...b, ...c, ...d]), Uint32Array.of(0, 1, 2, 1, 3, 2),
      physics.rapier.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED,
    ).setTranslation(origin.x, origin.y, origin.z).setFriction(0.82));
    physics.markWalkableSlope(collider);
    colliders.push(collider);

    const count = Math.ceil(Math.abs(top - bottom) / 0.158);
    for (let i = 0; i < count; i++) {
      const ratio = (i + 0.5) / count;
      const actual = THREE.MathUtils.lerp(top, bottom, ratio);
      const rise = Math.abs(top - bottom) / count;
      const z = front - span * ratio;
      panel(1.03, actual - rise / 2 - 0.065, z, width - 2.06, rise + 0.13, span / count + 0.002, stone);
      panel(1.03, actual - rise / 2 - 0.001, z + span / count * (top > bottom ? -0.43 : 0.43), width - 2.07, 0.014, 0.037, safety);
      panel(0, actual + 3.34, z, width + 0.3, 0.14 + rise, span / count + 0.002);
      panel(0, actual + 3.22, z, 0.46, 0.05 + rise, span / count + 0.002, lamp);
      for (const side of [-1, 1]) {
        panel(side * (width / 2 + 0.09), actual + 1.5, z, 0.19, 3.4, span / count + 0.002, painted, true);
      }
    }
    const tilt = Math.atan2(bottom - top, span);
    const railLength = Math.hypot(span, top - bottom);
    for (const x of [-width / 2 + 0.15, -1.97, -0.94, width / 2 - 0.25]) {
      for (const y of [0.70, 1.06]) {
        panel(x, (top + bottom) / 2 + y, (front + back) / 2, 0.075, 0.075, railLength, trim, false, tilt);
        panel(x, top + y, front + 0.18, 0.075, 0.075, 0.36, trim);
        panel(x, bottom + y, back - 0.18, 0.075, 0.075, 0.36, trim);
      }
      for (const t of [0.05, 0.22, 0.39, 0.56, 0.73, 0.90, 0.99]) {
        panel(x, THREE.MathUtils.lerp(top, bottom, t) + 0.52, front - span * t, 0.06, 1.04, 0.06, titanium, x === -0.94 || x === -1.97);
      }
    }
    for (const [x, direction] of [[-2.39, -1], [-1.45, 1]] as const) {
      const treads = new THREE.InstancedMesh(cube, tread, count);
      treads.name = direction < 0 ? "进站自动扶梯" : "出站自动扶梯";
      treads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      treads.frustumCulled = false;
      group.add(treads);
      escalators.push({ treads, front, back, top, bottom, x, direction });
    }
  }

  function sign(text: string, x: number, y: number, z: number, width: number, reverse = false) {
    const canvas = document.createElement("canvas");
    canvas.width = 768;
    canvas.height = 112;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#105a51";
    ctx.fillRect(0, 0, 768, 112);
    ctx.fillStyle = "#e9fbf8";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "700 54px system-ui";
    ctx.fillText(text, 384, 55, 726);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, width * 112 / 768), new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }));
    mesh.name = text;
    mesh.position.set(x, y, z);
    if (reverse) mesh.rotation.y = Math.PI;
    group.add(mesh);
  }

  floor(6, 12, 17.2, 0);
  flight(12, 4.5, 0, hallY, 6);
  floor(14, -4, 4.5, hallY);
  flight(-4, -11.5, hallY, platformY, 6);
  floor(14, -20, -11.5, platformY);
  panel(0, 1.5, 17.2, 6.2, 3, 0.13, painted, true);
  for (const side of [-1, 1]) {
    panel(side * 4.98, hallY + 1.58, 4.52, 4, 3.25, 0.17, painted, true);
    panel(side * 4.98, hallY + 1.58, -4, 4, 3.25, 0.17, painted, true);
    panel(side * 4.98, platformY + 1.58, -11.5, 4, 3.25, 0.17, painted, true);
    panel(side * 5.04, hallY + 0.54, GATE, 4.0, 1.08, 0.25, glass, true);
  }
  sign(`${metroStationLabel(station)}  ${grade === "elevated" ? "上楼" : grade === "underground" ? "下楼" : ""}进站 ↓`, 0, 2.65, 12.5, 4.9);
  sign(streetPlatform ? "沿标线前往候车区 ↓" : copy.hallSign, 0, hallY + 2.56, -2.5, 5.6);
  sign("出站 ↑", 0, 2.54, 16.94, 2.94, true);
  sign(`${metroStationLabel(station)}  ${grade === "elevated" ? "高架站台" : grade === "surface" ? "地面站台" : "地下站台"}`, 0, platformY + 2.63, -19.045, 5.8);
  panel(0, platformY + 0.014, -18.85, 13.8, 0.028, 0.34, safety);
  panel(0, platformY + 2.77, -19.16, 14.1, 0.95, 0.16, painted, true);
  for (const side of [-1, 1]) {
    for (let n = 0; n < 5; n++) {
      const x = side * (0.89 + 1.22 * (n + 0.5));
      panel(x, platformY + 1.15, -19.16, 1.22, 2.3, 0.10, glass, true);
      panel(x - side * 0.61, platformY + 1.15, -19.09, 0.085, 2.3, 0.085, titanium);
    }
    for (const z of [-17.7, -16.7, -15.7]) panel(side * 1.25, platformY + 0.013, z, 0.73, 0.024, 0.15, trim);
  }
  const boarding = createMetroBoarding(group, physics, origin, platformY, colliders, rig, !streetPlatform);
  const lifts: Partial<Record<MetroLiftFloor, Vec3Like>> = streetPlatform ? {} : {
    street: { x: 2.06, y: 0, z: 14.2 },
    hall: { x: 5.65, y: hallY, z: 2.8 },
    platform: { x: 5.58, y: platformY, z: -13.0 },
  };
  for (const lift of Object.values(lifts)) {
    panel(lift.x, lift.y + 1.18, lift.z + 0.65, 1.5, 2.36, 0.13, titanium);
    panel(lift.x, lift.y + 1.18, lift.z + 0.57, 0.035, 2.34, 0.036, trim);
    panel(lift.x - 0.86, lift.y + 1.14, lift.z + 0.58, 0.13, 0.28, 0.08, trim);
    sign("直梯 ↕", lift.x, lift.y + 2.65, lift.z + 0.55, 1.35, true);
  }
  // The cabin is loaded with the active station, outside its public walkways.
  // Interior visuals can stay stable while the level indicator changes.
  const cabinX = 13;
  if (!streetPlatform) {
    panel(cabinX, -0.10, 0, 2.32, 0.20, 2.3, stone, true);
    panel(cabinX, 2.66, 0, 2.4, 0.12, 2.4, painted, true);
    panel(cabinX, 1.24, -1.16, 2.42, 2.48, 0.12, titanium, true);
    panel(cabinX, 1.24, 1.16, 2.42, 2.48, 0.12, titanium, true);
    for (const side of [-1, 1]) {
      panel(cabinX + side * 1.2, 1.24, 0, 0.12, 2.48, 2.32, painted, true);
      panel(cabinX + side * 1.09, 0.96, 0, 0.055, 0.055, 2.08, trim);
    }
    panel(cabinX, 2.56, 0, 1.46, 0.06, 0.9, lamp);
    sign("站内无障碍电梯", cabinX, 2.22, -1.08, 1.67);
    for (const x of [-5.3, -4.16, -3.02]) {
      panel(x, hallY + 0.87, 1.3, 0.76, 1.74, 0.54, trim, true);
      panel(x, hallY + 1.29, 1.60, 0.57, 0.37, 0.05, lamp);
    }
  }
  for (const x of [-4.8, 4.8]) {
    panel(x, platformY + 0.46, -15.2, 2.8, 0.16, 0.58, trim, true);
    panel(x, platformY + 0.77, -14.94, 2.8, 0.52, 0.095, trim, true);
  }
  for (const x of streetPlatform ? [] : [-2.65, -0.88, 0.88, 2.65]) {
    panel(x, hallY + 0.52, GATE, 0.43, 1.04, 0.78, titanium, true);
  }

  const barrier = new THREE.Group();
  barrier.name = copy.barrier;
  const gateColliders: Collider[] = [];
  for (const x of streetPlatform ? [] : [-1.77, 0, 1.77]) {
    const wing = new THREE.Mesh(cube, marker);
    wing.position.set(x, hallY + 0.74, GATE);
    wing.scale.set(1.42, 0.55, 0.12);
    barrier.add(wing);
    gateColliders.push(physics.world.createCollider(physics.rapier.ColliderDesc.cuboid(0.713, 0.60, 0.065)
      .setTranslation(origin.x + x, origin.y + hallY + 0.60, origin.z + GATE)));
  }
  colliders.push(...gateColliders);
  if (!streetPlatform) group.add(barrier);
  else marker.dispose();

  for (const [material, transforms] of items) {
    const batch = new THREE.InstancedMesh(cube, material, transforms.length);
    transforms.forEach((transform, index) => batch.setMatrixAt(index, transform));
    batch.instanceMatrix.needsUpdate = true;
    group.add(batch);
  }
  const light = new THREE.HemisphereLight(0xe7fafe, 0xbecfce, grade === "elevated" ? 1.55 : 1.25);
  group.add(light);
  const staff = rig ? ([
    ["security", 3.45, hallY, -1.25], ["cashier", -4.18, hallY, 0.56], ["cleaner", 4.66, platformY, -16.92],
  ] as const).filter(([id]) => !streetPlatform || id === "cleaner").map(([id, x, y, z]) => {
    const actor = rig.createActor({ faceSeed: METRO_STAFF[id].name, shirt: id === "cleaner" ? 0x317b72 : 0x254955 });
    actor.group.name = METRO_STAFF[id].name;
    actor.group.position.set(x, y, z);
    actor.setState("idle");
    group.add(actor.group);
    return { id, actor, z };
  }) : [];
  const at = (z: number, y: number) => ({ x: origin.x, y: origin.y + y, z: origin.z + z });
  let open = streetPlatform;
  let animationClock = 0;
  let lastTreads = -1;
  function animateTreads(dt: number) {
    animationClock += dt;
    const frame = Math.floor(animationClock * 24);
    if (frame === lastTreads) return;
    lastTreads = frame;
    for (const { id, actor, z } of staff) {
      if (id === "cleaner") {
        actor.group.position.z = z + Math.sin(animationClock * 0.5) * 0.81;
        actor.setFacing(Math.cos(animationClock * 0.5) > 0 ? 0 : Math.PI);
        actor.setState(Math.abs(Math.cos(animationClock * 0.5)) > 0.36 ? "walk" : "idle");
      }
      actor.update(1 / 24);
    }
    for (const { treads, front, back, top, bottom, x, direction } of escalators) {
      const count = treads.count;
      const drift = ((animationClock * 0.9 / (front - back) * -direction) % 1 + 1) % 1;
      for (let i = 0; i < count; i++) {
        const t = (i / count + drift) % 1;
        setup.position.set(x, THREE.MathUtils.lerp(top, bottom, t) - 0.06, THREE.MathUtils.lerp(front, back, t));
        setup.rotation.set(0, 0, 0);
        setup.scale.set(0.87, 0.12, (front - back) / count + 0.004);
        setup.updateMatrix();
        treads.setMatrixAt(i, setup.matrix);
      }
      treads.instanceMatrix.needsUpdate = true;
    }
  }
  animateTreads(0);
  return {
    entry: at(ENTRY, 0),
    arrival: at(-15.2, platformY),
    boarding,
    animateTreads,
    staffAt(position: Vec3Like) {
      return staff.find(({ actor }) => Math.hypot(position.x - origin.x - actor.group.position.x,
        position.z - origin.z - actor.group.position.z, position.y - origin.y - actor.group.position.y - 0.9) < 1.42)?.id ?? null;
    },
    dispose() {
      boarding.dispose();
      for (const { actor } of staff) { actor.group.removeFromParent(); actor.dispose(); }
    },
    liftCabin: streetPlatform ? null : { x: origin.x + cabinX, y: origin.y, z: origin.z + 0.24 },
    liftAt(position: Vec3Like) {
      for (const [floor, local] of Object.entries(lifts)) {
        if (Math.hypot(position.x - origin.x - local.x, position.z - origin.z - local.z) < 1.2) return floor as MetroLiftFloor;
      }
      return null;
    },
    liftExit(floor: MetroLiftFloor) {
      const local = lifts[floor];
      if (!local) return null;
      return { x: origin.x + local.x - 0.1, y: origin.y + local.y, z: origin.z + local.z - 0.68 };
    },
    groundMotion(position: Vec3Like) {
      const x = position.x - origin.x, z = position.z - origin.z;
      const lane = escalators.find((item) => Math.abs(x - item.x) < 0.43 &&
        z <= item.front + 0.06 && z >= item.back - 0.06);
      return lane ? lane.direction * 0.9 : 0;
    },
    zone(position: Vec3Like): MetroStationZone {
      const z = position.z - origin.z;
      if (z > 13.65) return "entry";
      if (streetPlatform) return z <= -11.55 ? "platform" : "hall";
      if (z > 4.55 || (z < -3.9 && z > -11.55)) return "stairs";
      if (z <= -11.55) return "platform";
      return z < -1.15 ? "gate" : "hall";
    },
    openGate() {
      if (open) return false;
      open = true;
      barrier.visible = false;
      for (const collider of gateColliders) {
        const at = colliders.indexOf(collider);
        if (at >= 0) colliders.splice(at, 1);
        physics.world.removeCollider(collider, true);
      }
      return true;
    },
    get gateOpen() { return open; },
  };
}
