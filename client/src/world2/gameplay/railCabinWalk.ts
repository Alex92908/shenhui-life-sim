import * as THREE from "three";
import { RAIL_CAR_LENGTH, railCarIndex } from "./railCabinActivities";

/** Coordinates are in the moving carriage's frame, in metres. */
export function stepRailCabin(
  position: THREE.Vector3, input: { x: number; y: number }, cameraYaw: number,
  dt: number, hsr: boolean, doorsOpen = false, connectedCars = false,
): number | undefined {
  const length = Math.hypot(input.x, input.y);
  if (length < 0.12) return undefined;
  const speed = 1.65 * Math.min(1, length) * dt / length;
  const dx = (Math.cos(cameraYaw) * input.x - Math.sin(cameraYaw) * input.y) * speed;
  const dz = (-Math.sin(cameraYaw) * input.x - Math.cos(cameraYaw) * input.y) * speed;
  const aisle = hsr ? 0.32 : 0.72;
  const localZ = position.z - railCarIndex(position.z) * RAIL_CAR_LENGTH;
  const nextZ = THREE.MathUtils.clamp(position.z + dz, connectedCars ? -23.05 : -6.85, connectedCars ? 23.05 : 6.85);
  const atJoint = connectedCars && Math.abs(nextZ - railCarIndex(nextZ) * RAIL_CAR_LENGTH) > 7.1;
  const limit = atJoint ? 0.29 : aisle;
  const x = THREE.MathUtils.clamp(position.x + dx, -limit,
    doorsOpen && railCarIndex(position.z) === 0 && localZ > 6.05 ? 1.28 : limit);
  const z = nextZ;
  const movedX = x - position.x;
  const movedZ = z - position.z;
  position.x = x;
  position.z = z;
  return Math.hypot(movedX, movedZ) > 1e-6 ? Math.atan2(movedX, movedZ) : undefined;
}
