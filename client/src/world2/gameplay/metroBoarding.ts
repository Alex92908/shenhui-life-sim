import * as THREE from "three";
import type { PhysicsWorld } from "../physics";
import type { CharacterRig, Vec3Like } from "./character";

type Collider = ReturnType<PhysicsWorld["world"]["createCollider"]>;
export type MetroBoardingStage = "waiting" | "boarding" | "closing" | "departed";
export type MetroBoardingStatus = { stage: MetroBoardingStage; seconds: number; queued: number };

const ARRIVAL_SECONDS = 5;
const DOOR_SECONDS = 0.72;
const QUEUE_INTERVAL = 0.65;
const QUEUE_SIZE = 4;
const SCREEN_Z = -19.16;

export function createMetroBoarding(
  station: THREE.Group, physics: PhysicsWorld, origin: Vec3Like, floor: number, colliders: Collider[], rig?: CharacterRig,
  screenDoors = true,
) {
  const doors = new THREE.Group();
  const train = new THREE.Group();
  doors.name = "站台滑动屏蔽门";
  train.name = "候车列车";
  station.add(doors, train);
  doors.visible = screenDoors;
  train.visible = false;

  const cube = new THREE.BoxGeometry(1, 1, 1);
  const steel = new THREE.MeshStandardMaterial({ color: 0xd9e0e3, metalness: 0.4, roughness: 0.38 });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x425565, roughness: 0.83 });
  const body = new THREE.MeshStandardMaterial({ color: 0xf6f7f7, metalness: 0.19, roughness: 0.42 });
  const accent = new THREE.MeshStandardMaterial({ color: 0x189585, roughness: 0.47 });
  const windowMat = new THREE.MeshStandardMaterial({ color: 0x94c9db, transparent: true, opacity: 0.42, depthWrite: false });
  const light = new THREE.MeshBasicMaterial({ color: 0xe2fcff });
  const box = (group: THREE.Group, material: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) => {
    const mesh = new THREE.Mesh(cube, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    group.add(mesh);
  };
  const solid = (x: number, y: number, z: number, w: number, h: number, d: number) => {
    const collider = physics.world.createCollider(physics.rapier.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
      .setTranslation(origin.x + x, origin.y + y, origin.z + z));
    physics.markBuildingCollider(collider);
    colliders.push(collider);
    return collider;
  };
  let screenStop: Collider | null = solid(0, floor + 1.15, SCREEN_Z, 1.78, 2.3, 0.16);
  const blockPlatformExit = () => {
    screenStop ??= solid(0, floor + 1.15, SCREEN_Z, 1.78, 2.3, 0.16);
  };
  const unblockPlatformExit = () => {
    if (!screenStop) return;
    colliders.splice(colliders.indexOf(screenStop), 1);
    physics.world.removeCollider(screenStop, true);
    screenStop = null;
  };

  // One double-leaf doorway is aligned with the station's queue marks.
  // Other train faces and the small gap filler share the platform floor height.
  box(train, floorMat, 0, floor - 0.11, -21.51, 13.8, 0.22, 3.18);
  box(train, body, 0, floor + 2.64, -21.51, 13.8, 0.18, 3.18);
  box(train, light, 0, floor + 2.53, -21.55, 13.1, 0.045, 0.32);
  box(train, body, 0, floor + 1.26, -23.03, 13.8, 2.52, 0.14);
  solid(0, floor - 0.11, -21.51, 13.8, 0.22, 3.18);
  solid(0, floor + 1.26, -23.03, 13.8, 2.52, 0.14);
  for (const side of [-1, 1]) {
    box(train, body, side * 6.87, floor + 1.26, -21.51, 0.16, 2.52, 3.18);
    solid(side * 6.87, floor + 1.26, -21.51, 0.16, 2.52, 3.18);
    box(train, body, side * 3.92, floor + 0.45, -19.96, 5.98, 0.9, 0.13);
    box(train, body, side * 3.92, floor + 2.29, -19.96, 5.98, 0.56, 0.13);
    box(train, windowMat, side * 3.92, floor + 1.45, -19.96, 5.98, 1.23, 0.12);
    solid(side * 3.92, floor + 1.26, -19.96, 5.98, 2.52, 0.13);
    box(train, accent, side * 3.92, floor + 0.74, -19.88, 5.98, 0.19, 0.03);
    box(train, accent, side * 3.75, floor + 0.45, -22.69, 4.2, 0.19, 0.57);
    box(train, accent, side * 3.75, floor + 0.76, -22.96, 4.2, 0.48, 0.15);
    box(train, steel, side * 2.18, floor + 1.25, -21.6, 0.055, 2.50, 0.055);
    box(train, light, side * 2.3, floor + 2.22, -19.875, 0.22, 0.075, 0.03);
  }

  const leaves = [-1, 1].map((side) => {
    const screen = new THREE.Group();
    const car = new THREE.Group();
    doors.add(screen);
    train.add(car);
    screen.position.z = SCREEN_Z;
    car.position.z = -19.93;
    box(screen, windowMat, 0, floor + 1.2, 0, 0.89, 2.28, 0.085);
    for (const x of [-0.425, 0.425]) box(screen, steel, x, floor + 1.2, 0.016, 0.046, 2.32, 0.12);
    box(screen, accent, 0, floor + 0.69, 0.055, 0.90, 0.18, 0.03);
    box(car, body, 0, floor + 0.46, 0, 0.89, 0.88, 0.10);
    box(car, body, 0, floor + 2.18, 0, 0.89, 0.40, 0.10);
    box(car, windowMat, 0, floor + 1.45, 0, 0.89, 1.08, 0.095);
    for (const x of [-0.425, 0.425]) box(car, body, x, floor + 1.47, 0, 0.065, 1.12, 0.11);
    return { side, screen, car };
  });
  const moveDoors = (open: number) => {
    for (const { side, screen, car } of leaves) screen.position.x = car.position.x = side * (0.448 + open * 0.92);
  };
  moveDoors(0);

  type Rider = { actor: ReturnType<CharacterRig["createActor"]>; x: number; z: number };
  const riders: Rider[] = [];
  let stage: MetroBoardingStage | null = null;
  let elapsed = 0;
  let animationStep = 0;
  const removeRiders = () => {
    for (const { actor } of riders) {
      actor.group.removeFromParent();
      actor.dispose();
    }
    riders.length = 0;
  };

  return {
    begin() {
      if (stage) return false;
      stage = "waiting";
      elapsed = 0;
      train.visible = true;
      train.position.x = -23;
      if (rig) for (let i = 0; i < QUEUE_SIZE; i++) {
        const actor = rig.createActor({ faceSeed: `地铁乘客${i + 1}` });
        actor.group.name = `排队乘客 ${i + 1}`;
        const x = i < 2 ? -1.18 : 1.18;
        const z = -17.83 + (i % 2) * 0.94;
        actor.group.position.set(x, floor, z);
        actor.setFacing(Math.PI);
        actor.setState("idle");
        station.add(actor.group);
        riders.push({ actor, x, z });
      }
      return true;
    },
    update(dt: number, player?: Vec3Like) {
      if (!stage || stage === "departed") return;
      elapsed += dt;
      if (stage === "waiting") {
        const progress = THREE.MathUtils.smoothstep(elapsed, 1.4, ARRIVAL_SECONDS);
        train.position.x = -23 * (1 - progress);
        if (elapsed >= ARRIVAL_SECONDS) { stage = "boarding"; elapsed = 0; }
      } else if (stage === "boarding") {
        moveDoors(THREE.MathUtils.smoothstep(elapsed, 0, DOOR_SECONDS));
        if (elapsed >= DOOR_SECONDS) {
          unblockPlatformExit();
          if (player && player.z - origin.z < -20.8 && Math.abs(player.x - origin.x) < 6.7 &&
            (!riders.length || elapsed >= DOOR_SECONDS + QUEUE_SIZE * QUEUE_INTERVAL + 1.1)) {
            blockPlatformExit();
            stage = "closing";
            elapsed = 0;
          }
        }
      } else {
        moveDoors(1 - THREE.MathUtils.smoothstep(elapsed, 0, DOOR_SECONDS));
        if (elapsed >= 1.15) stage = "departed";
      }

      animationStep += dt;
      if (animationStep < 1 / 24) return;
      riders.forEach(({ actor, x, z }, i) => {
        if (stage === "boarding") {
          const t = elapsed - DOOR_SECONDS - QUEUE_INTERVAL * i;
          if (t > 0) {
            const toward = THREE.MathUtils.clamp(t * 1.6, 0, 1);
            const through = THREE.MathUtils.clamp((t - 0.55) * 0.92, 0, 1);
            const seat = THREE.MathUtils.clamp((t - 1.65) * 1.2, 0, 1);
            actor.group.position.x = THREE.MathUtils.lerp(x, Math.sign(x) * 0.33, toward) + Math.sign(x) * (1.4 + (i % 2) * 0.67) * seat;
            actor.group.position.z = THREE.MathUtils.lerp(z, -21.52, through);
            actor.setFacing(seat > 0.12 ? Math.sign(x) * Math.PI / 2 : Math.PI);
            actor.setState(seat === 1 ? "idle" : "walk");
            actor.group.name = through === 1 ? `车内乘客 ${i + 1}` : `排队乘客 ${i + 1}`;
          }
        } else if (stage === "closing") actor.setState("idle");
        actor.update(animationStep);
      });
      animationStep = 0;
    },
    status(): MetroBoardingStatus | null {
      if (!stage) return null;
      const queued = stage === "waiting" ? riders.length : riders.filter(({ actor }) => actor.group.position.z > -20.45).length;
      return { stage, seconds: stage === "waiting" ? Math.max(1, Math.ceil(ARRIVAL_SECONDS - elapsed)) : 0, queued };
    },
    reset() {
      stage = null;
      train.visible = false;
      moveDoors(0);
      blockPlatformExit();
      removeRiders();
    },
    dispose: removeRiders,
  };
}
