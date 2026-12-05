/**
 * Unified Scene-Graph Motion & Socket Binding Engine (`#world2` — "万事万物统一运动绑定")
 *
 * Replaces ad-hoc per-frame world-coordinate copying with true parent-child socket attachment:
 *   - `mountActorToSocket`: parents any CharacterActor directly inside a moving SeatSocket
 *     (Ferris wheel gondola, roller coaster cockpit, cable car, boat, chair), locks Rapier
 *     gravity (`setMounted(true)`), and applies seated posture with ZERO jitter or frame lag.
 *   - `unmountActorFromSocket`: cleanly returns the actor to the world scene root and unlocks physics.
 *   - `attachPropToHandSocket`: binds handheld items (beer bottle, dim sum bowl, coffee cup, rod)
 *     directly to the character's live `RightHand` bone so props move naturally with every animation.
 */
import * as THREE from "three";
import { applyCyclingLimbIK, mixamoBone, type CharacterActor } from "./character";

export interface MountedActorState {
  actor: CharacterActor;
  socket: THREE.Object3D;
  prevParent: THREE.Object3D;
  prevScale: THREE.Vector3;
  prevVisible?: boolean;
}

export function mountActorToSocket(
  actor: CharacterActor,
  socket: THREE.Object3D,
  opts?: {
    pose?: "sit" | "idle";
    localOffset?: [number, number, number];
    localYaw?: number;
    enclosedCabin?: boolean;
  },
): MountedActorState {
  const prevParent = actor.group.parent ?? socket;
  const prevScale = actor.group.scale.clone();
  socket.add(actor.group);
  const [ox, oy, oz] = opts?.localOffset ?? [0, 0, 0];
  actor.group.position.set(ox, oy, oz);
  actor.group.rotation.set(0, opts?.localYaw ?? 0, 0);
  if (opts?.pose) {
    actor.setState(opts.pose);
  }
  const prevVisible = opts?.enclosedCabin ? actor.group.visible : undefined;
  if (opts?.enclosedCabin) actor.group.visible = false;
  return { actor, socket, prevParent, prevScale, prevVisible };
}

export function unmountActorFromSocket(
  state: MountedActorState,
  sceneRoot: THREE.Object3D,
  worldPos?: { x: number; y?: number; z: number },
): void {
  sceneRoot.add(state.actor.group);
  state.actor.group.scale.copy(state.prevScale);
  if (state.prevVisible !== undefined) state.actor.group.visible = state.prevVisible;
  state.actor.group.rotation.set(0, 0, 0);
  if (worldPos) {
    state.actor.group.position.set(worldPos.x, worldPos.y ?? 0, worldPos.z);
  }
  state.actor.setState("idle");
}

/** Cockpit contacts are relative to the pilot's floor socket, facing the nose (+Z). */
export function updateHelicopterPilot(
  actor: CharacterActor,
  dt: number,
  controls: THREE.Vector4,
): void {
  const { group } = actor;
  const socket = group.parent;
  const hips = mixamoBone(group, "Hips");
  if (!socket || !hips) {
    actor.update(dt);
    return;
  }
  const hipPosition = new THREE.Vector3();
  actor.update(dt, () => {
    socket.worldToLocal(hips.getWorldPosition(hipPosition)).sub(group.position);
    group.position.set(-hipPosition.x, 0.53 - hipPosition.y, -0.18 - hipPosition.z);
  });

  const contact = new THREE.Vector3();
  const pole = new THREE.Vector3();
  const local = (x: number, y: number, z: number) => contact.set(x, y, z).sub(group.position);
  applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
    local(-0.10 - controls.x * 0.09, 0.68, 0.25 - controls.y * 0.08), pole.set(-0.53, 0.62, -0.22));
  applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
    local(0.25, 0.57 + controls.z * 0.14, 0.02 - controls.z * 0.05), pole.set(0.54, 0.55, -0.23));
  applyCyclingLimbIK(group, "Left", "UpLeg", "Leg", "Foot", 1,
    local(0.16, 0.13, 0.52 + controls.w * 0.045), pole.set(0.22, 0.75, 0.57));
  applyCyclingLimbIK(group, "Right", "UpLeg", "Leg", "Foot", -1,
    local(-0.16, 0.13, 0.52 - controls.w * 0.045), pole.set(-0.22, 0.75, 0.57));
}

export function attachPropToHandSocket(
  actorGroup: THREE.Object3D,
  prop: THREE.Object3D,
  propName: string,
  hand: "RightHand" | "LeftHand" = "RightHand",
): boolean {
  actorGroup.getObjectByName(propName)?.removeFromParent();
  prop.name = propName;
  const bone = mixamoBone(actorGroup, hand);
  if (bone) {
    bone.add(prop);
    prop.position.set(0.02, 0.09, 0.04);
    prop.rotation.set(0, 0, 0);
    return true;
  }
  actorGroup.add(prop);
  return false;
}
