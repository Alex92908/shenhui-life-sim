import type { SliceBuilding } from "../cityData";
import { DOOR_W, doorPositionFor } from "../render/buildings";
import { ringContains, ringDistance } from "../render/shoreGeometry";

/** Points just outside a footprint, nearest first. Offsets are metres past the facade. */
export function outsideBuildingCandidates(building: SliceBuilding, from: { x: number; z: number }, offsets: number[]) {
  const ring = building.footprint;
  const winding = Math.sign(ring.reduce((area, [x, z], i) => {
    const [nextX, nextZ] = ring[(i + 1) % ring.length]!;
    return area + (x - from.x) * (nextZ - from.z) - (nextX - from.x) * (z - from.z);
  }, 0));
  return ring.flatMap(([x, z], i) => {
    const [nextX, nextZ] = ring[(i + 1) % ring.length]!;
    const dx = nextX - x, dz = nextZ - z, length = Math.hypot(dx, dz);
    if (length < 0.01 || !winding) return [];
    const along = ((from.x - x) * dx + (from.z - z) * dz) / length;
    return offsets.flatMap((offset) => [0, -3, 3].map((shift) => {
      const t = Math.max(0, Math.min(1, (along + shift) / length));
      return {
        x: x + dx * t + winding * dz / length * offset,
        z: z + dz * t - winding * dx / length * offset,
        heading: Math.atan2(dz, dx),
      };
    }));
  }).sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z));
}

/** A player standing in the entrance recess should keep the door interaction.
 *  Someone pressed into another interior wall, or left in the middle of a shell, should be moved outside. */
export function shouldRecoverFromShell(building: SliceBuilding, x: number, z: number) {
  if (!ringContains(building.footprint, x, z)) return false;
  const door = doorPositionFor(building);
  const lateral = Math.abs((x - door.x) * -door.nz + (z - door.z) * door.nx);
  const outward = (x - door.x) * door.nx + (z - door.z) * door.nz;
  const inDoorway = lateral < DOOR_W / 2 + 0.45 && outward > -1.05 && outward < 0.55
    && ringDistance(building.footprint, x, z) < 0.9;
  return !inDoorway;
}

/** True when the parked body covers the door, so the entrance stays walkable. */
export function vehicleCoversDoor(
  spot: { x: number; z: number; heading: number },
  spec: { length: number; width: number },
  door: { x: number; z: number },
) {
  const dx = door.x - spot.x;
  const dz = door.z - spot.z;
  const cos = Math.cos(spot.heading);
  const sin = Math.sin(spot.heading);
  const along = dx * cos + dz * sin;
  const across = -dx * sin + dz * cos;
  return Math.abs(along) < spec.length / 2 + 1.6 && Math.abs(across) < spec.width / 2 + 1.2;
}
