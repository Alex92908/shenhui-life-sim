import * as THREE from "three";
import { PLAYER_HALF_HEIGHT, PLAYER_RADIUS, type PhysicsWorld } from "../physics";
import type { ShowcaseAnimatedDoor } from "../render/zhuyahomeBuilder";
import type { Vec3Like } from "./character";

type Collider = ReturnType<PhysicsWorld["world"]["createCollider"]>;

/** Keeps the same moving door leaves solid in street and instanced interiors. */
export function connectShowcaseDoors(physics: PhysicsWorld, doors: ShowcaseAnimatedDoor[], colliders: Collider[]) {
  const doorsWithCollision = doors.map((door) => {
    const parent = door.leafA.parent!;
    const leaves = (door.leafB ? [door.leafA, door.leafB] : [door.leafA]).map((leaf) => {
      leaf.updateWorldMatrix(true, true);
      const inverse = leaf.matrixWorld.clone().invert();
      const bounds = new THREE.Box3();
      leaf.traverse((part) => {
        if (!(part instanceof THREE.Mesh)) return;
        part.geometry.computeBoundingBox();
        bounds.union(part.geometry.boundingBox!.clone().applyMatrix4(inverse.clone().multiply(part.matrixWorld)));
      });
      const center = bounds.getCenter(new THREE.Vector3());
      const half = bounds.getSize(new THREE.Vector3()).multiplyScalar(0.5);
      const collider = physics.world.createCollider(physics.rapier.ColliderDesc.cuboid(half.x, half.y, half.z));
      physics.markBuildingCollider(collider);
      colliders.push(collider);
      return { leaf, center, half, collider, worldCenter: new THREE.Vector3(), worldRotation: new THREE.Quaternion(), worldHalf: new THREE.Vector3() };
    });
    const readPose = () => {
      for (const entry of leaves) {
        const { leaf, center, half, worldCenter, worldHalf, worldRotation } = entry;
        leaf.updateWorldMatrix(true, false);
        leaf.matrixWorld.decompose(worldCenter, worldRotation, worldHalf);
        worldHalf.multiply(half);
        worldCenter.copy(center).applyMatrix4(leaf.matrixWorld);
      }
    };
    const syncCollision = () => {
      for (const { collider, worldCenter, worldRotation, worldHalf } of leaves) {
        if (door.kind === "roll_y") {
          // Once the garage roller shutter is raised (>65%), lift its collider cleanly above the lintel
          // so players & in-game vehicles can walk/drive straight into the garage without head-bonking!
          if (door.progress > 0.65) {
            collider.setTranslation({ x: worldCenter.x, y: worldCenter.y + 4.0, z: worldCenter.z });
            continue;
          }
          collider.setHalfExtents(worldHalf);
        }
        collider.setTranslation(worldCenter);
        collider.setRotation(worldRotation);
      }
    };
    readPose();
    for (const { collider, worldHalf } of leaves) collider.setHalfExtents(worldHalf);
    syncCollision();
    const origin = parent.getWorldPosition(new THREE.Vector3());
    return { door, parent, leaves, readPose, syncCollision, origin, direction: 1, nextNpcCheck: 0, pedestrian: undefined as Vec3Like | undefined };
  });

  const local = new THREE.Vector3();
  const delta = new THREE.Vector3();
  const inverseRotation = new THREE.Quaternion();
  let time = 0;
  const update = (dt: number, player?: Vec3Like, nearbyNpc?: (at: Vec3Like) => Vec3Like | undefined) => {
    time += dt;
    for (const entry of doorsWithCollision) {
      const { door, parent, leaves, readPose, syncCollision } = entry;
      const isWindow = door.kind === "window_slide" || door.kind === "window_casement";
      let target = 0;
      let actors: (Vec3Like | undefined)[] = [];
      if (isWindow) {
        target = door.manualOpen ? 1 : 0;
      } else {
        if (nearbyNpc && time >= entry.nextNpcCheck) {
          entry.nextNpcCheck = time + 0.16;
          entry.pedestrian = nearbyNpc(entry.origin);
        } else if (!nearbyNpc) entry.pedestrian = undefined;
        actors = player ? [player, entry.pedestrian] : [entry.pedestrian];
        const approaching = actors.find((actor) => {
          if (!actor) return false;
          parent.worldToLocal(local.set(actor.x, actor.y, actor.z));
          return Math.abs(local.y) < 1.75 && Math.hypot(local.x, local.z) < 2.55;
        });
        target = approaching ? 1 : 0;
        if (target === 1 && door.progress < 0.002) entry.direction = local.z >= 0 ? 1 : -1;
      }
      const next = THREE.MathUtils.lerp(door.progress, target, Math.min(1, dt * 8));
      if (Math.abs(next - door.progress) < 0.0002) continue;
      const { leafA, leafB, kind } = door;
      const setPose = (progress: number) => {
        if (kind === "swing_single" || kind === "swing_double") {
          leafA.rotation.y = entry.direction * progress * Math.PI * 0.48;
          if (leafB) leafB.rotation.y = -leafA.rotation.y;
        } else if (kind === "slide_x") {
          leafA.position.x = progress * door.doorW * 0.92;
        } else if (kind === "window_slide") {
          leafA.position.x = (door.baseLeafX ?? 0) - progress * door.doorW * 0.86;
        } else if (kind === "window_casement") {
          leafA.rotation.y = progress * Math.PI * 0.42;
        } else {
          leafA.position.y = progress * door.doorH * 0.94;
          leafA.scale.y = Math.max(0.06, 1 - progress * 0.94);
        }
      };
      setPose(next);
      readPose();
      if (actors.some((actor) => actor && leaves.some(({ worldCenter, worldRotation, worldHalf }) => {
        delta.set(actor.x, actor.y, actor.z).sub(worldCenter).applyQuaternion(inverseRotation.copy(worldRotation).invert());
        const dx = Math.max(0, Math.abs(delta.x) - worldHalf.x);
        const dz = Math.max(0, Math.abs(delta.z) - worldHalf.z);
        return Math.abs(delta.y) < worldHalf.y + PLAYER_HALF_HEIGHT + PLAYER_RADIUS && dx * dx + dz * dz < PLAYER_RADIUS ** 2;
      }))) {
        setPose(door.progress);
        readPose();
        continue;
      }
      door.progress = next;
      syncCollision();
    }
  };
  return {
    update,
    toggleNearestWindow(at?: Vec3Like): boolean | null {
      let best: (typeof doorsWithCollision)[number] | null = null;
      let bestDist = Infinity;
      for (const entry of doorsWithCollision) {
        if (entry.door.kind !== "window_slide" && entry.door.kind !== "window_casement") continue;
        const d = at
          ? Math.hypot(entry.origin.x - at.x, entry.origin.z - at.z) + Math.abs(entry.origin.y - (at.y + 1.1)) * 2
          : 0;
        if (d < bestDist && (!at || d < 4.5)) {
          bestDist = d;
          best = entry;
        }
      }
      if (!best) return null;
      best.door.manualOpen = best.door.manualOpen ? 0 : 1;
      return Boolean(best.door.manualOpen);
    },
    blocksWalkAt(x: number, y: number, z: number, pad: number) {
      return doorsWithCollision.some(({ leaves }) => leaves.some(({ worldCenter, worldRotation, worldHalf }) => {
        if (Math.abs(y - worldCenter.y) > worldHalf.y + 0.65) return false;
        delta.set(x, y, z).sub(worldCenter).applyQuaternion(inverseRotation.copy(worldRotation).invert());
        const dx = Math.max(0, Math.abs(delta.x) - worldHalf.x);
        const dz = Math.max(0, Math.abs(delta.z) - worldHalf.z);
        return dx * dx + dz * dz < pad * pad;
      }));
    },
  };
}
