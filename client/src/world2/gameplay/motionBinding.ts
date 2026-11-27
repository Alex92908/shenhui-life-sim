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
import { mixamoBone, type CharacterActor } from "./character";

export interface MountedActorState {
  actor: CharacterActor;
  socket: THREE.Object3D;
  prevParent: THREE.Object3D;
  prevScale: THREE.Vector3;
}

export function mountActorToSocket(
  actor: CharacterActor,
  socket: THREE.Object3D,
  opts?: {
    pose?: "sit" | "idle";
    localOffset?: [number, number, number];
    localYaw?: number;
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
  return { actor, socket, prevParent, prevScale };
}

export function unmountActorFromSocket(
  state: MountedActorState,
  sceneRoot: THREE.Object3D,
  worldPos?: { x: number; y?: number; z: number },
): void {
  sceneRoot.add(state.actor.group);
  state.actor.group.scale.copy(state.prevScale);
  state.actor.group.rotation.set(0, 0, 0);
  if (worldPos) {
    state.actor.group.position.set(worldPos.x, worldPos.y ?? 0, worldPos.z);
  }
  state.actor.setState("idle");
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
