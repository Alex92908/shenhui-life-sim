import * as THREE from "three";

export type RailCabinAction = "stand" | "seat" | "floor" | "horizontal" | "vertical" | "wall" | "joint" | "window" | "next" | "previous" | "crowd";
export const RAIL_CAR_LENGTH = 15.6;
export const RAIL_CAR_OFFSETS = [-RAIL_CAR_LENGTH, 0, RAIL_CAR_LENGTH] as const;
export const RAIL_ACTION_LABELS: Record<RailCabinAction, string> = {
  stand: "站立 / 起身", seat: "坐椅子", floor: "坐地上", horizontal: "握横杆",
  vertical: "握竖杆", wall: "靠墙", joint: "靠车厢接缝", window: "看窗外", next: "下一节车厢", previous: "上一节车厢",
  crowd: "切换客流",
};
export interface RailContact {
  action: Exclude<RailCabinAction, "stand" | "floor" | "next" | "previous" | "crowd">;
  position: THREE.Vector3;
  yaw: number;
  seatY?: number;
  hand?: THREE.Vector3;
}
export function railCarIndex(z: number): number {
  return THREE.MathUtils.clamp(Math.round(z / RAIL_CAR_LENGTH), -1, 1) || 0;
}

/** Contact locations follow the same dimensions as the cabin furniture. */
export function railContacts(hsr: boolean): RailContact[] {
  const contacts: RailContact[] = [];
  for (const offset of RAIL_CAR_OFFSETS) {
    for (const side of [-1, 1]) {
      if (hsr) {
        for (let z = -5.4; z <= 5.4; z += 1.35) {
          contacts.push({ action: "seat", position: new THREE.Vector3(side * 0.64, 0.87, offset + z), yaw: 0, seatY: 1.24 });
        }
      } else {
        for (const z of [-6.15, -2.05, 2.05, 6.15]) {
          if (side === 1 && z === 6.15) continue;
          contacts.push({ action: "seat", position: new THREE.Vector3(side * 1.04, 0.87, offset + z), yaw: -side * Math.PI / 2, seatY: 1.295 });
          contacts.push({ action: "vertical", position: new THREE.Vector3(side * 0.40, 0.87, offset + z + 1.75),
            yaw: side * Math.PI / 2, hand: new THREE.Vector3(side * 0.74, 1.88, offset + z + 1.75) });
          contacts.push({ action: "horizontal", position: new THREE.Vector3(side * 0.39, 0.87, offset + z + 0.62),
            yaw: side * Math.PI / 2, hand: new THREE.Vector3(side * 0.74, 2.57, offset + z + 0.62) });
        }
      }
      for (const z of [-5, -1, 3]) {
        contacts.push({ action: "window", position: new THREE.Vector3(side * (hsr ? 0.28 : 0.62), 0.87, offset + z), yaw: side * Math.PI / 2 });
        contacts.push({ action: "wall", position: new THREE.Vector3(side * 0.26, 0.87, offset + side * 7.30), yaw: side > 0 ? 0 : Math.PI });
      }
    }
    if (hsr) {
      for (const side of [-1, 1]) {
        contacts.push({ action: "vertical", position: new THREE.Vector3(side * 0.22, 0.87, offset + 6.65),
          yaw: side * Math.PI / 2, hand: new THREE.Vector3(side * 0.54, 1.88, offset + 6.65) });
        contacts.push({ action: "horizontal", position: new THREE.Vector3(side * 0.22, 0.87, offset + 6.20),
          yaw: side * Math.PI / 2, hand: new THREE.Vector3(side * 0.54, 1.48, offset + 6.20) });
      }
    }
    contacts.push({ action: "joint", position: new THREE.Vector3(0.30, 0.87, offset + 7.18), yaw: Math.PI / 2 });
    contacts.push({ action: "joint", position: new THREE.Vector3(-0.30, 0.87, offset - 7.18), yaw: -Math.PI / 2 });
  }
  return contacts;
}

export function nearestRailContact(contacts: readonly RailContact[], action: RailContact["action"], position: THREE.Vector3) {
  let best: RailContact | undefined;
  let distance = Infinity;
  for (const contact of contacts) {
    if (contact.action !== action || railCarIndex(contact.position.z) !== railCarIndex(position.z)) continue;
    const d = Math.hypot(contact.position.x - position.x, contact.position.z - position.z);
    if (d < distance) { best = contact; distance = d; }
  }
  return best;
}

/** Travel through the clear aisle before moving sideways into a seat/contact. */
export function railApproach(from: THREE.Vector3, to: THREE.Vector3): THREE.Vector3[] {
  return [from.clone(), new THREE.Vector3(0, from.y, from.z), new THREE.Vector3(0, to.y, to.z), to.clone()];
}
export function sampleRailPath(points: readonly THREE.Vector3[], distance: number) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!, length = a.distanceTo(b);
    if (distance <= length && length > 1e-6) {
      return { position: a.clone().lerp(b, Math.max(0, distance) / length), yaw: Math.atan2(b.x - a.x, b.z - a.z), done: false };
    }
    distance -= length;
  }
  return { position: points[points.length - 1]!.clone(), yaw: 0, done: true };
}
