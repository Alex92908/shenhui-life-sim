import * as THREE from "three";
import type { PhysicsWorld } from "../physics";

export const FOOTBALL_RADIUS = 0.14;
export const PORTABLE_GOAL = { halfWidth: 3.6, height: 2.5, depth: 1.8, postRadius: 0.075 };

export function createFootballGoal(
  mouth: THREE.Vector3,
  yaw: number,
  { halfWidth, height, depth, postRadius }: typeof PORTABLE_GOAL,
) {
  const axis = new THREE.Vector3(0, 1, 0);
  const rotation = new THREE.Quaternion().setFromAxisAngle(axis, yaw);
  const toWorld = (point: THREE.Vector3) => point.applyAxisAngle(axis, yaw).add(mouth);
  const toLocal = (point: THREE.Vector3) => point.sub(mouth).applyAxisAngle(axis, -yaw);
  const net = 0.025;
  const boxes = [
    new THREE.Box3(new THREE.Vector3(-halfWidth, 0, -depth - net), new THREE.Vector3(halfWidth, height, -depth + net)),
    new THREE.Box3(new THREE.Vector3(-halfWidth, height - net, -depth), new THREE.Vector3(halfWidth, height + net, 0)),
    ...[-halfWidth, halfWidth].flatMap((x) => [
      new THREE.Box3(new THREE.Vector3(x - net, 0, -depth), new THREE.Vector3(x + net, height, 0)),
      new THREE.Box3(new THREE.Vector3(x - postRadius, 0, -postRadius), new THREE.Vector3(x + postRadius, height, postRadius)),
    ]),
    new THREE.Box3(new THREE.Vector3(-halfWidth, height - postRadius, -postRadius), new THREE.Vector3(halfWidth, height + postRadius, postRadius)),
  ];
  const ballBoxes = boxes.map((box) => box.clone().expandByScalar(FOOTBALL_RADIUS));
  const direction = new THREE.Vector3();
  const ray = new THREE.Ray();
  const hit = new THREE.Vector3();

  return {
    toWorld, toLocal, halfWidth, height, depth, postRadius,
    addColliders(physics: PhysicsWorld) {
      return boxes.map((box) => {
        const center = toWorld(box.getCenter(new THREE.Vector3()));
        const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
        return physics.world.createCollider(physics.rapier.ColliderDesc.cuboid(half.x, half.y, half.z)
          .setTranslation(center.x, center.y, center.z).setRotation(rotation));
      });
    },
    // Sweep the ball across the whole frame displacement, including fast shots.
    sweep(from: THREE.Vector3, to: THREE.Vector3): number {
      direction.subVectors(to, from);
      const distance = direction.length();
      if (distance === 0) return 1;
      ray.set(from, direction.divideScalar(distance));
      let fraction = 1;
      for (const box of ballBoxes) {
        if (box.containsPoint(from)) continue;
        if (ray.intersectBox(box, hit)) fraction = Math.min(fraction, from.distanceTo(hit) / distance);
      }
      return fraction;
    },
  };
}
