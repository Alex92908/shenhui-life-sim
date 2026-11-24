import * as THREE from "three";
import type { BusStop } from "../render/streetAmenities";
import type { CharacterRig, Vec3Like } from "./character";

export const BUS_BOARDING_SECONDS = 5;

export function createCityBus() {
  const root = new THREE.Group();
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const tire = new THREE.CylinderGeometry(0.47, 0.47, 0.25, 18);
  const body = new THREE.MeshStandardMaterial({ color: 0xe1eef0, roughness: 0.42, metalness: 0.16 });
  const accent = new THREE.MeshStandardMaterial({ color: 0x147989, roughness: 0.4 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x254b61, roughness: 0.29, metalness: 0.24 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x252c32, roughness: 0.88 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x758797, roughness: 0.34 });
  const lamp = new THREE.MeshBasicMaterial({ color: 0xfff4d5 });
  const box = (material: THREE.Material, p: [number, number, number], size: [number, number, number], parent: THREE.Group = root) => {
    const m = new THREE.Mesh(cube, material);
    m.position.set(...p);
    m.scale.set(...size);
    parent.add(m);
  };
  box(body, [0, 2.68, 0], [2.42, 0.21, 7.7]);
  box(accent, [0, 0.49, 0], [2.39, 0.50, 7.65]);
  box(rubber, [0, 0.62, 0], [2.32, 0.10, 7.57]);
  box(glass, [0, 1.74, 3.82], [2.31, 1.68, 0.12]);
  box(body, [0, 1.07, -3.82], [2.40, 1.40, 0.16]);
  box(glass, [0, 2.08, -3.825], [2.27, 0.88, 0.11]);
  box(trim, [0, 2.825, -0.7], [1.48, 0.10, 2.25]);
  for (const side of [-1, 1]) {
    box(lamp, [side * 0.87, 0.89, 3.915], [0.30, 0.12, 0.04]);
    box(body, [side * 1.19, 2.51, 0], [0.09, 0.26, 7.62]);
    for (const z of [-2.79, -1.23, 0.33, 1.89, 3.04]) {
      if (side === 1 && z > 1.5) continue;
      box(body, [side * 1.18, 1.03, z], [0.10, 0.55, 1.48]);
      box(glass, [side * 1.195, 1.82, z], [0.085, 1.09, 1.48]);
    }
    for (const z of [-2.35, 2.41]) {
      const wheel = new THREE.Mesh(tire, rubber);
      wheel.position.set(side * 1.08, 0.45, z);
      wheel.rotation.z = Math.PI / 2;
      root.add(wheel);
    }
  }
  const doors = [-1, 1].map((side) => {
    const leaf = new THREE.Group();
    leaf.name = "公交滑动门";
    leaf.position.x = 1.23;
    box(accent, [0, 0.92, 0], [0.10, 0.47, 0.72], leaf);
    box(glass, [0, 1.75, 0], [0.10, 1.24, 0.72], leaf);
    box(body, [0, 2.405, 0], [0.10, 0.125, 0.72], leaf);
    root.add(leaf);
    return { side, leaf };
  });
  const setOpen = (open: number) => {
    for (const { side, leaf } of doors) leaf.position.z = 2.64 + side * (0.374 + open * 0.59);
  };
  setOpen(0);
  return {
    root, setOpen,
    dispose() {
      root.removeFromParent();
      cube.dispose(); tire.dispose();
      for (const material of [body, accent, glass, rubber, trim, lamp]) material.dispose();
    },
  };
}

export function createBusBoarding(
  scene: THREE.Scene, stop: BusStop, rig: CharacterRig, groundHeight: (x: number, z: number) => number,
) {
  const pose = stop.pullIn!;
  const group = new THREE.Group();
  group.name = "公交候车队列";
  scene.add(group);
  const bus = createCityBus();
  bus.root.name = "靠站公交车";
  group.add(bus.root);
  const dx = Math.sin(pose.yaw), dz = Math.cos(pose.yaw);
  const floor = groundHeight(pose.x, pose.z);
  bus.root.position.set(pose.x - dx * 14, floor, pose.z - dz * 14);
  bus.root.rotation.y = pose.yaw;
  const door = { x: pose.x + dx * 2.64 + dz * 1.23, z: pose.z + dz * 2.64 - dx * 1.23 };
  const riders = [0, 1, 2].map((i) => {
    const actor = rig.createActor({ faceSeed: `公交乘客 ${i + 1}` });
    actor.group.name = `公交排队乘客 ${i + 1}`;
    const x = stop.x + dx * (1.2 - i), z = stop.z + dz * (1.2 - i);
    actor.group.position.set(x, groundHeight(x, z), z);
    actor.setFacing(Math.atan2(door.x - x, door.z - z));
    actor.setState("idle");
    group.add(actor.group);
    return { actor, x, z };
  });
  let elapsed = 0;
  let animationTime = 0;
  return {
    update(dt: number) {
      elapsed += dt;
      const progress = THREE.MathUtils.smoothstep(elapsed, 1.2, BUS_BOARDING_SECONDS);
      bus.root.position.set(pose.x - dx * 14 * (1 - progress), floor, pose.z - dz * 14 * (1 - progress));
      bus.setOpen(THREE.MathUtils.smoothstep(elapsed, BUS_BOARDING_SECONDS, BUS_BOARDING_SECONDS + 0.55));
      animationTime += dt;
      if (animationTime < 1 / 24) return;
      riders.forEach(({ actor, x, z }, i) => {
        const t = THREE.MathUtils.clamp((elapsed - BUS_BOARDING_SECONDS - 0.55 - i * 0.65) * 0.72, 0, 1);
        actor.group.position.set(THREE.MathUtils.lerp(x, door.x, t), THREE.MathUtils.lerp(groundHeight(x, z), floor + 0.47, t),
          THREE.MathUtils.lerp(z, door.z, t));
        actor.group.visible = t < 1;
        actor.setState(t > 0 && t < 1 ? "walk" : "idle");
        if (actor.group.visible) actor.update(animationTime);
      });
      animationTime = 0;
    },
    status() {
      return { seconds: Math.max(0, Math.ceil(BUS_BOARDING_SECONDS - elapsed)), queued: riders.filter(({ actor }) => actor.group.visible).length,
        open: elapsed >= BUS_BOARDING_SECONDS + 0.55 };
    },
    canBoard(player: Vec3Like) {
      return elapsed >= BUS_BOARDING_SECONDS + 0.55 && Math.hypot(player.x - door.x, player.z - door.z) < 2.75;
    },
    dispose() {
      for (const { actor } of riders) { actor.group.removeFromParent(); actor.dispose(); }
      bus.dispose();
      group.removeFromParent();
    },
  };
}
