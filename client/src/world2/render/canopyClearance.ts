import type { SliceBuilding } from "../cityData";
import type { Object3D } from "three";
import { Box3, Vector3 } from "three";

const CELL = 32;

/** Includes the outer leaves, diagonal branches and tree supports after GLB fitting. */
export function canopyRadius(template: Object3D) {
  const bounds = new Box3().setFromObject(template);
  const size = bounds.getSize(new Vector3());
  return Math.hypot(size.x, size.z) * 0.5;
}

/** Keep the uncut parcels even when traffic or LOD temporarily suppresses a wall. */
export class CanopyClearance {
  private readonly cells = new Map<string, SliceBuilding[]>();

  add(building: SliceBuilding) {
    if (!building.footprint || building.footprint.length < 3) return;
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const [x, z] of building.footprint) {
      left = Math.min(left, x);
      top = Math.min(top, z);
      right = Math.max(right, x);
      bottom = Math.max(bottom, z);
    }
    for (let i = Math.floor(left / CELL); i <= Math.floor(right / CELL); i++) {
      for (let j = Math.floor(top / CELL); j <= Math.floor(bottom / CELL); j++) {
        const key = i + "," + j;
        const bucket = this.cells.get(key);
        if (bucket) bucket.push(building);
        else this.cells.set(key, [building]);
      }
    }
  }

  overlaps(x: number, z: number, radius: number) {
    // Small extra setback for projecting window frames and coordinate quantisation.
    const r = radius + 0.45;
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) {
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
        const bucket = this.cells.get(i + "," + j);
        if (!bucket) continue;
        for (const { footprint } of bucket) {
          let inside = false;
          let [a, b] = footprint[footprint.length - 1]!;
          for (const [c, d] of footprint) {
            const dx = c - a, dz = d - b;
            if ((b > z) !== (d > z) && x < a + dx * (z - b) / dz) inside = !inside;
            const t = Math.max(0, Math.min(1, ((x-a)*dx + (z-b)*dz) / (dx*dx + dz*dz || 1)));
            if ((x-a-t*dx)**2 + (z-b-t*dz)**2 <= r*r) return true;
            a = c;
            b = d;
          }
          if (inside) return true;
        }
      }
    }
    return false;
  }
}
