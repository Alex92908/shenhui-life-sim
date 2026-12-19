import type { SliceFixture, SliceRoad } from "../cityData";
import { isElevatedRoad, roadWidth } from "./roads";
import { normalizeStopName } from "../data/busRoutes";

type Segment = {
  ax: number; az: number; dx: number; dz: number; length: number; width: number;
  drivable: boolean;
  stopApproach: boolean;
  oneway: number;
};
const CELL = 48;
const key = (x: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;

function project(segment: Segment, x: number, z: number) {
  const t = Math.min(1, Math.max(0, ((x - segment.ax) * segment.dx + (z - segment.az) * segment.dz) / segment.length ** 2));
  const px = segment.ax + t * segment.dx;
  const pz = segment.az + t * segment.dz;
  return { x: px, z: pz, distance: Math.hypot(x - px, z - pz) };
}

/** The same surface geometry supplies gate orientation and safe bus-stop setbacks. */
export function createCurbPlacement(rightHandDrive = false) {
  const bins = new Map<string, Segment[]>();
  function addRoad(road: SliceRoad) {
    if (isElevatedRoad(road) || (road.layer ?? 0) !== 0) return;
    const width = roadWidth(road.kind, road.widthM);
    const drivable = !/^(footway|pedestrian|path|cycleway|steps|bridleway|construction)$/i.test(road.kind);
    const stopApproach = drivable && !/^(motorway|trunk)(_link)?$/i.test(road.kind);
    const padding = Math.max(14, width / 2 + 4);
    for (let i = 1; i < road.points.length; i++) {
      const [ax, az] = road.points[i - 1]!, [bx, bz] = road.points[i]!;
      const dx = bx - ax, dz = bz - az;
      const length = Math.hypot(dx, dz);
      if (length < 0.1) continue;
      const segment = { ax, az, dx, dz, length, width, drivable, stopApproach, oneway: road.oneway ?? 0 };
      for (let x = Math.floor((Math.min(ax, bx) - padding) / CELL); x <= Math.floor((Math.max(ax, bx) + padding) / CELL); x++) {
        for (let z = Math.floor((Math.min(az, bz) - padding) / CELL); z <= Math.floor((Math.max(az, bz) + padding) / CELL); z++) {
          const address = `${x},${z}`;
          const bucket = bins.get(address);
          if (bucket) bucket.push(segment);
          else bins.set(address, [segment]);
        }
      }
    }
  }
  function closest(x: number, z: number, forBus: boolean) {
    let best: (ReturnType<typeof project> & { segment: Segment }) | undefined;
    for (const segment of bins.get(key(x, z)) ?? []) {
      if (forBus && !segment.stopApproach) continue;
      const pose = project(segment, x, z);
      if (pose.distance < (best?.distance ?? 12)) best = { ...pose, segment };
    }
    return best;
  }
  function roadClear(x: number, z: number, gap: number) {
    return !(bins.get(key(x, z)) ?? []).some((segment) =>
      segment.drivable && project(segment, x, z).distance < segment.width / 2 + gap);
  }
  function walkAccess(x: number, z: number) {
    return (bins.get(key(x, z)) ?? []).some((segment) => (segment.stopApproach || !segment.drivable) &&
      project(segment, x, z).distance <= segment.width / 2 + (segment.drivable ? 8 : 6));
  }
  function pose(fixture: SliceFixture) {
    const [x, z] = fixture.position;
    const nearest = closest(x, z, false);
    return {
      x, z,
      yaw: fixture.yaw ?? (nearest ? Math.atan2(nearest.segment.dx, nearest.segment.dz) : 0),
      width: fixture.widthM ?? (nearest ? Math.max(2.25, nearest.segment.width + 0.9) : fixture.kind === "barrier" ? 2.2 : 3.4),
    };
  }
  function busStop(fixture: SliceFixture, crossings: readonly SliceFixture[] = []) {
    const [x, z] = fixture.position;
    const nearest = closest(x, z, true);
    if (!nearest) return roadClear(x, z, 2.3) ? { x, z, yaw: 0, pullIn: undefined } : null;
    const { dx, dz, length, width, oneway } = nearest.segment;
    const vx = dx / length, vz = dz / length;
    const nx = vz, nz = -vx;
    const side = Math.sign((x - nearest.x) * nx + (z - nearest.z) * nz) || 1;
    // Move along the original street first. A platform point may mark the
    // vehicle's stopping position or a corner on the other leg of a junction.
    for (const along of [0, 8, -8, 15, -15, 22, -22, 29, -29]) {
      for (const extra of [0, 1.3]) {
        const offset = Math.max(width / 2 + 1.3, nearest.distance) + extra;
        const px = nearest.x + vx * along + nx * side * offset;
        const pz = nearest.z + vz * along + nz * side * offset;
        if (crossings.some(({ position }) => Math.hypot(px - position[0], pz - position[1]) < 6.2)) continue;
        const signs = [-1, 0, 1];
        if (signs.every((a) => signs.every((n) => roadClear(px + vx * a * 2.75 + nx * n * 1.05, pz + vz * a * 2.75 + nz * n * 1.05, 0.12)))) {
          const laneOffset = Math.max(0, width / 2 - 1.72) * side;
          const direction = oneway || (rightHandDrive ? side : -side);
          return { x: px, z: pz, yaw: Math.atan2(-vz, vx), pullIn: {
            x: nearest.x + vx * along + nx * laneOffset,
            z: nearest.z + vz * along + nz * laneOffset,
            yaw: Math.atan2(vx * direction, vz * direction),
          } };
        }
      }
    }
    return null;
  }
  return { addRoad, pose, busStop, roadClear, walkAccess };
}

export type BusPlatform = NonNullable<ReturnType<ReturnType<typeof createCurbPlacement>["busStop"]>> & { name: string };

export function sameBusPlatform(a: BusPlatform, b: BusPlatform): boolean {
  const distance = Math.hypot(a.x - b.x, a.z - b.z);
  if (!a.pullIn || !b.pullIn) return distance < 5;
  const heading = a.pullIn.yaw;
  if (Math.cos(heading - b.pullIn.yaw) < 0.96) return false;
  if (distance < 5) return true;
  if (distance > 27 || a.name === "公交站" || normalizeStopName(a.name) !== normalizeStopName(b.name)) return false;
  return Math.abs((a.x - b.x) * Math.cos(heading) - (a.z - b.z) * Math.sin(heading)) < 3.6;
}
