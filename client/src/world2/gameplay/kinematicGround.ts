type Point = { x: number; y: number; z: number };
type KinematicBody = {
  translation(): Point;
  setTranslation(position: Point, wakeUp: boolean): void;
  setNextKinematicTranslation(position: Point): void;
};

/** Streamed ground and relocated actors can change level in one update.
 * Reset the body first so Rapier does not interpret the change as velocity. */
export function setGroundedKinematicTarget(body: KinematicBody, target: Point): void {
  const current = body.translation();
  if (Math.abs(target.y - current.y) > 0.65 ||
      Math.hypot(target.x - current.x, target.z - current.z) > 2.5) {
    body.setTranslation(target, true);
  }
  body.setNextKinematicTranslation(target);
}
