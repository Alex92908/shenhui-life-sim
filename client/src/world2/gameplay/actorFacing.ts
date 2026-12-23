import type { Object3D, Quaternion } from "three";

/** Heading of the actor's +Z axis, independent of Euler decomposition. */
export function actorHeading(q: Quaternion): number {
  return Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
}

/** Start each standing turn in a yaw-first frame. */
export function setActorHeading(actor: Object3D, heading: number): void {
  actor.rotation.set(0, heading, 0, "YXZ");
}
