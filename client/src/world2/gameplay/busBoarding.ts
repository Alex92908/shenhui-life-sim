import * as THREE from "three";
import type { BusStop } from "../render/streetAmenities";
import type { CharacterActor, CharacterRig, Vec3Like } from "./character";
import { alignRideSeat, sampleRideContacts } from "./rideContacts";
import { attachBusLedDisplays } from "../data/gbaTransitLivery";
import { createGLTFLoader } from "./modelLoader";
import { batchVehicleBody, simplifyVehicleGlass } from "./vehicleRig";
import { createTransportAudio } from "../../sound";
import type { PhysicsWorld } from "../physics";

export const BUS_BOARDING_SECONDS = 5;

const FRONT_DOOR_Z = 4.76;
const BUS_FLOOR = 0.37;
const BUS_URL = "./models/vehicles/city-bus-street.glb";
let busTemplates: Promise<readonly [THREE.Group, THREE.Group] | null> | undefined;

function keepBusLetteringReadable(model: THREE.Group) {
  model.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || Array.isArray(object.material) ||
      !/^(Signs|Labels|Plate)$/.test(object.material.name)) return;
    const geometry = object.geometry.clone();
    const uv = geometry.getAttribute("uv");
    const indices = geometry.index;
    if (!uv || !indices) return;
    const groups = new Map<number, Set<number>>();
    for (let i = 0; i < indices.count; i += 3) {
      const points = [indices.getX(i), indices.getX(i + 1), indices.getX(i + 2)];
      const patch = groups.get(points[0]!) ?? groups.get(points[1]!) ?? groups.get(points[2]!) ?? new Set<number>();
      for (const point of points) {
        const neighbor = groups.get(point);
        if (neighbor && neighbor !== patch) for (const vertex of neighbor) patch.add(vertex);
        patch.add(point);
      }
      for (const vertex of patch) groups.set(vertex, patch);
    }
    // Flip each decal within its own UV island so it stays on the same
    // part of the atlas after the chassis is mirrored for the other curb.
    for (const patch of new Set(groups.values())) {
      let low = Infinity, high = -Infinity;
      for (const vertex of patch) {
        low = Math.min(low, uv.getX(vertex));
        high = Math.max(high, uv.getX(vertex));
      }
      for (const vertex of patch) uv.setX(vertex, low + high - uv.getX(vertex));
    }
    object.geometry = geometry;
  });
}

/** The street bus has separate hinged door leaves and wheel nodes. Cloned
 * buses own their transforms, while sharing the original mesh and textures. */
export async function createCityBus(doorSide = 1, rig?: CharacterRig) {
  busTemplates ??= createGLTFLoader().loadAsync(BUS_URL).then(({ scene }) => {
    simplifyVehicleGlass(scene);
    const mirrored = scene.clone(true);
    keepBusLetteringReadable(mirrored);
    for (const variant of [scene, mirrored]) {
      // Batch the body, each door and each wheel independently. The
      // original textures and all articulated transforms stay intact.
      for (const part of variant.children) batchVehicleBody(part);
    }
    mirrored.scale.x = -1;
    return [scene, mirrored] as const;
  }).catch((error) => {
    console.warn("[world2] 公交模型暂未加载", error);
    busTemplates = undefined;
    return null;
  });
  const templates = await busTemplates;
  if (!templates) return null;
  const root = new THREE.Group();
  const model = templates[doorSide > 0 ? 1 : 0].clone(true);
  // The authored bus has its doors on local -X. Match the curb where
  // this service stops and keep the rider and collision roots unmirrored.
  root.add(model);
  const front = model.getObjectByName("Door_1a");
  const back = model.getObjectByName("Door_1b");
  if (!front || !back) return null;
  const frontRest = front.rotation.y, backRest = back.rotation.y;
  const hip = model.getObjectByName("Driver_Hip");
  const footwell = model.getObjectByName("Driver_Footwell");
  const steering = model.getObjectByName("Steering_Wheel");
  const driver = rig && hip && footwell && steering ? rig.createActor({ faceSeed: "公交司机" }) : undefined;
  if (driver && hip && footwell && steering) {
    const local = (node: THREE.Object3D) => root.worldToLocal(node.getWorldPosition(new THREE.Vector3()));
    const marker = (base: THREE.Vector3, x: number, y = 0) => {
      const node = new THREE.Object3D();
      node.position.copy(base).add(new THREE.Vector3(x, y, 0));
      root.add(node);
      return node;
    };
    const wheel = local(steering), pedals = local(footwell), seat = local(hip);
    seat.y += 0.075;
    const wheelHub = new THREE.Object3D();
    wheelHub.position.copy(wheel);
    root.add(wheelHub);
    const wheelGrip = (name: string, x: number, y: number, z: number) => {
      const node = new THREE.Object3D();
      node.name = `vehicle-contact-${name}`;
      node.position.set(x, y, z);
      wheelHub.add(node);
      return node;
    };
    const contacts = {
      driver: true, saddle: hip,
      leftGrip: wheelGrip("steering-left", 0.175, 0.055, -0.045),
      rightGrip: wheelGrip("steering-right", -0.175, 0.055, -0.045),
      leftPedal: marker(pedals, 0.10), rightPedal: marker(pedals, -0.10),
    };
    driver.group.name = "公交司机";
    root.add(driver.group);
    driver.group.scale.setScalar(0.9);
    driver.group.position.copy(seat);
    driver.setState("sit");
    driver.setBikePedaling(1, "城市公交", sampleRideContacts(contacts, true));
    driver.update(0.24, () => alignRideSeat(driver.group, seat));
  }
  const wheels: { node: THREE.Object3D; rotation: THREE.Quaternion; direction: number }[] = [];
  for (const side of ["L", "R"]) for (const axle of ["Front", "Rear"]) {
    const node = model.getObjectByName(`Wheel_${axle}_${side}`);
    if (node) wheels.push({ node, rotation: node.quaternion.clone(), direction: side === "L" ? 1 : -1 });
  }
  const spin = new THREE.Quaternion(), axis = new THREE.Vector3(1, 0, 0);
  const cabinRiders = new Set<CharacterActor>();
  let roll = 0;
  return {
    root, doorSide,
    setOpen(open: number) {
      front.rotation.y = frontRest - open * 1.54;
      back.rotation.y = backRest + open * 1.54;
    },
    roll(distance: number) {
      roll = (roll + distance / 0.48) % (Math.PI * 2);
      for (const wheel of wheels) wheel.node.quaternion.copy(wheel.rotation)
        .multiply(spin.setFromAxisAngle(axis, roll * wheel.direction));
    },
    ownRider(rider: CharacterActor) { cabinRiders.add(rider); },
    dispose() {
      for (const rider of cabinRiders) rider.dispose();
      cabinRiders.clear();
      driver?.dispose();
      root.removeFromParent();
    },
  };
}

type CityBus = NonNullable<Awaited<ReturnType<typeof createCityBus>>>;

export function createBusCollision(physics: PhysicsWorld, bus: THREE.Object3D) {
  const { rapier, world } = physics;
  const body = world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased());
  const collider = world.createCollider(rapier.ColliderDesc.cuboid(1.29, 1.48, 6.08)
    .setFriction(0.55).setRestitution(0).setTranslation(0, 1.57, 0), body);
  physics.markVehicleCollider(collider);
  body.setEnabled(false);
  const shape = new rapier.Cuboid(1.33, 1.46, 6.16);
  const rotation = (yaw: number) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
  const atHeight = (x: number, y: number, z: number) => ({ x, y: y + 1.62, z });
  const solid = (other: typeof collider) => !other.isSensor();
  return {
    clearance(x: number, y: number, z: number, yaw: number, lookAhead: number) {
      const dx = x - bus.position.x, dz = z - bus.position.z;
      const travel = Math.hypot(dx, dz);
      const rot = rotation(yaw);
      const occupied = world.intersectionWithShape(atHeight(x, y, z), rot, shape,
        undefined, undefined, undefined, body, solid);
      if (occupied) return 0;
      if (travel <= 0.0001 || lookAhead <= 0) return Infinity;
      const hit = world.castShape(atHeight(bus.position.x, bus.position.y, bus.position.z), rot,
        { x: dx / travel, y: 0, z: dz / travel }, shape, 0.04, travel + lookAhead, false,
        undefined, undefined, undefined, body, solid);
      return hit?.time_of_impact ?? Infinity;
    },
    sync() {
      const rot = rotation(bus.rotation.y);
      if (!body.isEnabled()) {
        body.setTranslation(bus.position, true);
        body.setRotation(rot, true);
        body.setEnabled(true);
      }
      body.setNextKinematicTranslation(bus.position);
      body.setNextKinematicRotation(rot);
    },
    dispose() { world.removeRigidBody(body); },
  };
}

export function createBusBoarding(
  scene: THREE.Scene, stop: BusStop, rig: CharacterRig, groundHeight: (x: number, z: number) => number, bus: CityBus,
  physics: PhysicsWorld, routeLabel?: string,
) {
  const pose = stop.pullIn!;
  const group = new THREE.Group();
  group.name = "公交候车队列";
  scene.add(group);
  const side = bus.doorSide;
  bus.root.name = "靠站公交车";
  if (routeLabel) {
    const parts = routeLabel.trim().split(/\s+/);
    const ref = parts[0] || "公交";
    const dest = parts.slice(1).join(" ") || stop.name;
    attachBusLedDisplays(bus.root, ref, dest, "#0ea5e9");
  }
  group.add(bus.root);
  const dx = Math.sin(pose.yaw), dz = Math.cos(pose.yaw);
  const floor = groundHeight(pose.x, pose.z);
  const approach = 14;
  bus.root.position.set(pose.x - dx * approach, floor, pose.z - dz * approach);
  bus.root.rotation.y = pose.yaw;
  bus.root.visible = false;
  const collision = createBusCollision(physics, bus.root);
  const door = { x: pose.x + dx * FRONT_DOOR_Z + dz * side * 1.23, z: pose.z + dz * FRONT_DOOR_Z - dx * side * 1.23 };
  const waitingPoint = { x: door.x + dz * side * 1.12, z: door.z - dx * side * 1.12 };
  // The stop coordinate is the center of the shelter bench. Reserve the
  // curb-facing strip and keep the first passenger closest to the door.
  const benchOffset = ((stop.x - pose.x) * dz - (stop.z - pose.z) * dx) * side;
  const queueOffset = Math.min(1.10, Math.max(0.72, benchOffset - 1.9));
  const riders = [0, 1, 2].map((i) => {
    const actor = rig.createActor({
      faceSeed: `公交乘客 ${i + 1}`,
      shirt: [0x657a84, 0x81556d, 0x506747][i],
    });
    actor.group.name = `公交排队乘客 ${i + 1}`;
    const x = stop.x + dx * (1.25 - i * 1.15) - dz * side * queueOffset;
    const z = stop.z + dz * (1.25 - i * 1.15) + dx * side * queueOffset;
    actor.group.position.set(x, groundHeight(x, z), z);
    actor.setFacing(Math.atan2(door.x - x, door.z - z));
    actor.setState("idle");
    actor.update(1 / 24);
    group.add(actor.group);
    return { actor, x, z, seated: false };
  });
  let elapsed = 0;
  let animationTime = 0;
  let priorProgress = 0;
  const clearQueue = () => {
    for (const { actor, seated } of riders.splice(0)) if (!seated) { actor.group.removeFromParent(); actor.dispose(); }
    group.removeFromParent();
  };
  return {
    update(dt: number) {
      const progress = THREE.MathUtils.smoothstep(elapsed + dt, 1.2, BUS_BOARDING_SECONDS);
      const x = pose.x - dx * approach * (1 - progress), z = pose.z - dz * approach * (1 - progress);
      const blocked = elapsed < BUS_BOARDING_SECONDS &&
        collision.clearance(x, floor, z, pose.yaw, 0.3) <= approach * (progress - priorProgress) + 0.05;
      if (!blocked) {
        elapsed += dt;
        bus.root.visible = true;
        bus.root.position.set(x, floor, z);
        collision.sync();
        bus.roll((progress - priorProgress) * approach);
        priorProgress = progress;
        bus.setOpen(THREE.MathUtils.smoothstep(elapsed, BUS_BOARDING_SECONDS, BUS_BOARDING_SECONDS + 0.55));
      }
      animationTime += dt;
      if (animationTime < 1 / 24) return;
      riders.forEach((rider, i) => {
        if (rider.seated) return;
        const { actor, x, z } = rider;
        const t = elapsed - BUS_BOARDING_SECONDS - 0.55 - i * 1.35;
        const curb = new THREE.Vector3(side * 1.8, 0, FRONT_DOOR_Z);
        const step = new THREE.Vector3(side * 1.02, BUS_FLOOR, FRONT_DOOR_Z);
        const aisle = new THREE.Vector3(0, BUS_FLOOR, FRONT_DOOR_Z);
        const row = new THREE.Vector3(0, BUS_FLOOR, [1.30, -1.78, -0.94][i]!);
        const seat = new THREE.Vector3(-side * 0.54, BUS_FLOOR, row.z);
        const untilDoor = 1.15;
        if (t < untilDoor) {
          const ahead = THREE.MathUtils.clamp(t / untilDoor, 0, 1);
          const target = bus.root.localToWorld(curb);
          actor.group.position.set(THREE.MathUtils.lerp(x, target.x, ahead), groundHeight(x, z),
            THREE.MathUtils.lerp(z, target.z, ahead));
          actor.setFacing(Math.atan2(target.x - x, target.z - z));
          actor.setState(t > 0 ? "walk" : "idle");
        } else {
          if (actor.group.parent !== bus.root) bus.root.add(actor.group);
          const time = t - untilDoor;
          if (time >= 3.05) {
            actor.group.position.copy(seat);
            actor.setFacing(0);
            actor.setState("sit");
            actor.update(0.26, undefined, { seatY: 0.87, floorY: BUS_FLOOR, relativeToParent: true });
            rider.seated = true;
            bus.ownRider(actor);
            return;
          }
          const pair = time < 0.42 ? [curb, step, time / 0.42] as const
            : time < 0.85 ? [step, aisle, (time - 0.42) / 0.43] as const
              : time < 2.55 ? [aisle, row, (time - 0.85) / 1.7] as const
                : [row, seat, (time - 2.55) / 0.5] as const;
          actor.group.position.copy(pair[0]).lerp(pair[1], pair[2]);
          actor.setFacing(Math.atan2(pair[1].x - pair[0].x, pair[1].z - pair[0].z));
          actor.setState("walk");
        }
        actor.update(animationTime);
      });
      animationTime = 0;
    },
    status() {
      return { seconds: Math.max(0, Math.ceil(BUS_BOARDING_SECONDS - elapsed)), queued: riders.filter(({ seated }) => !seated).length,
        open: elapsed >= BUS_BOARDING_SECONDS + 0.55 };
    },
    canBoard(player: Vec3Like) {
      const curbSide = ((player.x - pose.x) * dz - (player.z - pose.z) * dx) * side;
      const along = (player.x - pose.x) * dx + (player.z - pose.z) * dz;
      // Anywhere on the curb side of the parked bus counts (both doors and the
      // shelter in between), not just a 5.8 m circle around the front door.
      const besideBus = curbSide >= 1.15 && curbSide <= 4.8 && along >= -6.8 && along <= FRONT_DOOR_Z + 2.2;
      return elapsed >= BUS_BOARDING_SECONDS + 0.55 && riders.every(({ seated }) => seated) &&
        Math.abs(player.y - floor - 0.9) < 1.8 && (besideBus || (curbSide >= 1.15 && Math.hypot(player.x - door.x, player.z - door.z) <= 5.8));
    },
    door,
    waitingPoint,
    takeBus() {
      // The waiting group is in world coordinates. Preserve the authored
      // pure-Y rotation rather than decomposing it into three Euler axes.
      scene.add(bus.root);
      clearQueue();
      return { bus, collision };
    },
    dispose() {
      collision.dispose();
      bus.dispose();
      clearQueue();
    },
  };
}

export type BusCabinSpot = {
  id: string;
  label: string;
  kind: "seat" | "stand";
  row: number;
  col: "left" | "aisle" | "right";
  x: number;
  z: number;
  occupied: boolean;
};

export type BusStopStatus = {
  station: BusStop;
  boarding: boolean;
  doorsOpen: boolean;
  terminal: boolean;
  spotId: string;
  spots: readonly BusCabinSpot[];
};
export type BusLeg = { stop: BusStop; path: [number, number][] };

const NPC_SEAT_Z = [1.30, -1.78, -0.94] as const;

function buildBusCabinSpots(doorSide: number): BusCabinSpot[] {
  const occupiedZ = new Set<number>(NPC_SEAT_Z);
  const rows: ReadonlyArray<{ row: number; label: string; z: number; stand?: string }> = [
    { row: 0, label: "1排", z: 2.05, stand: "前部扶手" },
    { row: 1, label: "2排", z: 1.30 },
    { row: 2, label: "3排", z: 0.50, stand: "中门扶手" },
    { row: 3, label: "4排", z: -0.94 },
    { row: 4, label: "5排", z: -1.78, stand: "后部扶手" },
    { row: 5, label: "6排", z: -2.62 },
  ];
  const spots: BusCabinSpot[] = [];
  for (const r of rows) {
    spots.push({
      id: `L${r.row + 1}`,
      label: `${r.label}左`,
      kind: "seat",
      row: r.row,
      col: "left",
      x: -doorSide * 0.54,
      z: r.z,
      occupied: occupiedZ.has(r.z),
    });
    if (r.stand) {
      spots.push({
        id: `S${r.row + 1}`,
        label: r.stand,
        kind: "stand",
        row: r.row,
        col: "aisle",
        x: 0,
        z: r.z,
        occupied: false,
      });
    }
    spots.push({
      id: `R${r.row + 1}`,
      label: `${r.label}右`,
      kind: "seat",
      row: r.row,
      col: "right",
      x: doorSide * 0.52,
      z: r.z,
      occupied: false,
    });
  }
  return spots;
}

export function createScheduledBusTrip(
  { bus, collision }: ReturnType<ReturnType<typeof createBusBoarding>["takeBus"]>,
  rider: CharacterActor, start: Vec3Like, legs: readonly BusLeg[],
  groundHeight: (x: number, z: number) => number,
  exitFloor: (x: number, z: number) => number | null,
  onStop: (status: BusStopStatus) => void,
  origin?: BusStop,
) {
  const { root, doorSide } = bus;
  const originalParent = rider.group.parent!;
  const originalScale = rider.group.scale.clone();
  const floor = groundHeight(start.x, start.z);
  const entry = root.worldToLocal(new THREE.Vector3(start.x, floor, start.z));
  const step = new THREE.Vector3(doorSide * 1.02, BUS_FLOOR, FRONT_DOOR_Z);
  const aisle = new THREE.Vector3(0, BUS_FLOOR, FRONT_DOOR_Z);
  const spots = buildBusCabinSpots(doorSide);
  let activeSpot = spots.find((s) => s.id === "R1")!;
  let cabinMove: {
    from: BusCabinSpot;
    to: BusCabinSpot;
    t: number;
    standUpDur: number;
    aisleDur: number;
    settleDur: number;
  } | null = null;
  const row = new THREE.Vector3(0, BUS_FLOOR, activeSpot.z);
  const seat = new THREE.Vector3(activeSpot.x, 0.99, activeSpot.z);
  const exitFromAisle = new THREE.Vector3(0, BUS_FLOOR, activeSpot.z);
  const exitFromSeat = new THREE.Vector3(activeSpot.x, 0.99, activeSpot.z);
  const seatSurface = { seatY: 0.86, floorY: BUS_FLOOR, relativeToParent: true };
  const view = new THREE.Vector3(), target = new THREE.Vector3();
  const audio = createTransportAudio();
  const paths = legs.map(({ path }) => {
    const curve = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 1; i < path.length; i++) {
      const [ax, az] = path[i - 1]!, [bx, bz] = path[i]!;
      if (Math.hypot(bx - ax, bz - az) > 0.02) curve.add(new THREE.LineCurve3(new THREE.Vector3(ax, 0, az), new THREE.Vector3(bx, 0, bz)));
    }
    return { curve, duration: Math.max(5, curve.getLength() / 9.0 + 2) };
  });
  const angleTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
  const curb = new THREE.Vector3(doorSide * Math.max(1.78, Math.min(2.2, Math.abs(entry.x))), entry.y, FRONT_DOOR_Z);
  let leg = 0, elapsed = 0;
  let speedFactor = 1;
  let phase: "boarding" | "moving" | "stopped" | "leaving" = "boarding";
  let exit: Vec3Like | null = null;
  let exitLocal: THREE.Vector3 | null = null;
  /** Seconds the bus has been held in place by its clearance check. */
  let blocked = 0;
  const reportStop = (boarding: boolean, doorsOpen: boolean, station = legs[leg]!.stop) => {
    onStop({
      station,
      boarding,
      doorsOpen,
      terminal: leg === legs.length - 1,
      spotId: cabinMove ? cabinMove.to.id : activeSpot.id,
      spots,
    });
  };
  rider.group.visible = true;
  root.add(rider.group);
  rider.stopGesture?.();
  rider.setWeaponPosture?.("none");
  rider.setBikePedaling(0);
  rider.setProne?.(false);
  rider.setUmbrella?.(false);
  rider.setRaincoat?.(false);
  reportStop(true, false);
  const walk = (from: THREE.Vector3, to: THREE.Vector3, t: number, dt: number) => {
    rider.group.position.copy(from).lerp(to, THREE.MathUtils.clamp(t, 0, 1));
    rider.setFacing(Math.atan2(to.x - from.x, to.z - from.z));
    rider.setState("walk");
    rider.update(dt);
  };
  const sitAt = (spot: BusCabinSpot, dt: number, amount = 1) => {
    const spotRow = row.set(0, BUS_FLOOR, spot.z);
    const spotSeat = seat.set(spot.x, 0.99, spot.z);
    const seatSide = Math.sign(spot.x) || doorSide;
    if (amount >= 0.999) {
      rider.group.position.set(spotSeat.x, BUS_FLOOR, spotSeat.z);
      rider.setFacing(0);
      rider.setState("sit");
      rider.update(dt, undefined, seatSurface);
      return;
    }
    rider.group.position.copy(spotRow).lerp(spotSeat, amount);
    rider.setFacing(seatSide * Math.PI / 2 * (1 - amount));
    rider.setState("sit");
    target.set(spotRow.x, spotRow.y + 0.72, spotRow.z).lerp(spotSeat, amount);
    rider.update(dt, () => alignRideSeat(rider.group, target));
  };
  const sit = (dt: number, amount = 1) => sitAt(activeSpot, dt, amount);
  const moveAisleFrom = new THREE.Vector3();
  const moveAisleTo = new THREE.Vector3();
  const updateCabinOccupant = (dt: number, busSpeedKmh: number) => {
    if (cabinMove) {
      cabinMove.t += dt;
      const { from, to, t, standUpDur, aisleDur, settleDur } = cabinMove;
      if (t < standUpDur && from.kind === "seat") {
        sitAt(from, dt, 1 - THREE.MathUtils.smoothstep(t, 0, standUpDur));
        return;
      }
      const walkT = t - standUpDur;
      if (walkT < aisleDur) {
        moveAisleFrom.set(0, BUS_FLOOR, from.z);
        moveAisleTo.set(0, BUS_FLOOR, to.z);
        walk(moveAisleFrom, moveAisleTo, aisleDur > 0.01 ? walkT / aisleDur : 1, dt);
        return;
      }
      const settleT = walkT - aisleDur;
      if (to.kind === "seat" && settleT < settleDur) {
        sitAt(to, dt, THREE.MathUtils.smoothstep(settleT, 0, settleDur));
        return;
      }
      activeSpot = to;
      cabinMove = null;
      reportStop(false, phase === "stopped");
    }
    if (activeSpot.kind === "seat") {
      sitAt(activeSpot, dt, 1);
    } else {
      const sway = busSpeedKmh > 1 ? Math.sin(performance.now() * 0.0045) * 0.015 : 0;
      rider.group.position.set(activeSpot.x + sway, BUS_FLOOR, activeSpot.z);
      rider.setFacing(0);
      rider.setState("idle");
      rider.update(dt);
    }
  };
  return {
    moveToSpot(spotId: string) {
      if (phase === "boarding" || phase === "leaving") return false;
      const next = spots.find((s) => s.id === spotId && !s.occupied);
      if (!next) return false;
      const currentTarget = cabinMove ? cabinMove.to : activeSpot;
      if (currentTarget.id === next.id) return false;
      // If already mid-walk, start the new walk smoothly from the current aisle Z.
      const fromSpot: BusCabinSpot = cabinMove
        ? { ...activeSpot, kind: "stand", x: 0, z: rider.group.position.z }
        : activeSpot;
      const standUpDur = fromSpot.kind === "seat" ? 0.45 : 0;
      const aisleDist = Math.abs(next.z - fromSpot.z);
      const aisleDur = aisleDist > 0.05 ? Math.max(0.28, aisleDist / 1.5) : 0;
      const settleDur = next.kind === "seat" ? 0.48 : 0;
      cabinMove = { from: fromSpot, to: next, t: 0, standUpDur, aisleDur, settleDur };
      reportStop(false, phase === "stopped");
      return true;
    },
    requestExit() {
      // Doors only open at a platform with the bus standing still: either a
      // scheduled stop, or still parked at the departure curb (e.g. held by
      // traffic before pulling out).
      const [startX, startZ] = legs[leg]!.path[0]!;
      const heldAtDeparture = phase === "moving" && blocked > 0.6 &&
        Math.hypot(root.position.x - startX, root.position.z - startZ) < 4;
      if (phase !== "stopped" && !heldAtDeparture) return false;
      const stop = phase === "stopped" ? legs[leg]!.stop : leg > 0 ? legs[leg - 1]!.stop : origin;
      if (!stop) return false;
      const atDoor = root.localToWorld(new THREE.Vector3(doorSide * 2.0, 0, FRONT_DOOR_Z));
      const fromDoor = new THREE.Vector3(atDoor.x, 0, atDoor.z);
      // Step out onto the same sidewalk as the doors. The sign is a
      // reference point and can itself have a shelter or pole collider.
      for (const setback of [0, 0.6, 1.2, 1.9]) {
        const candidate = fromDoor.clone().add(new THREE.Vector3(Math.cos(root.rotation.y) * doorSide * setback, 0,
          -Math.sin(root.rotation.y) * doorSide * setback));
        if (Math.hypot(candidate.x - stop.x, candidate.z - stop.z) > 7) continue;
        const y = exitFloor(candidate.x, candidate.z);
        if (y === null) continue;
        exit = { x: candidate.x, y, z: candidate.z };
        exitLocal = root.worldToLocal(candidate.setY(y));
        const curSpot = cabinMove ? { ...activeSpot, kind: "stand" as const, x: 0, z: rider.group.position.z } : activeSpot;
        activeSpot = curSpot;
        cabinMove = null;
        exitFromAisle.set(0, BUS_FLOOR, curSpot.z);
        exitFromSeat.set(curSpot.x, 0.99, curSpot.z);
        phase = "leaving";
        elapsed = 0;
        reportStop(false, false, stop);
        return true;
      }
      return false;
    },
    exitPoint: () => exit,
    update(dt: number) {
      if (phase !== "moving") elapsed += dt;
      const section = paths[leg]!;
      const stop = legs[leg]!.stop;
      let speed = 0;
      if (phase === "boarding") {
        // Walk along the curb to the front door at a natural pace, even when
        // the player pressed E from beside the rear door.
        const toDoor = Math.max(0.8, Math.hypot(curb.x - entry.x, curb.z - entry.z) / 1.5);
        const b = elapsed - (toDoor - 0.8);
        if (elapsed < toDoor) walk(entry, curb, elapsed / toDoor, dt);
        else if (b < 1.35) walk(curb, step, (b - 0.8) / 0.55, dt);
        else if (b < 1.8) walk(step, aisle, (b - 1.35) / 0.45, dt);
        else if (b < 2.95) walk(aisle, row, (b - 1.8) / 1.15, dt);
        else sit(dt, THREE.MathUtils.smoothstep(b, 2.95, 3.45));
        bus.setOpen(1 - THREE.MathUtils.smoothstep(b, 3.45, 4.0));
        if (b >= 4.0) { phase = "moving"; elapsed = 0; reportStop(false, false); }
      } else if (phase === "moving") {
        const nextElapsed = elapsed + dt * speedFactor;
        const travel = THREE.MathUtils.clamp(nextElapsed / section.duration, 0, 1);
        // Ease into the stop without making the middle of a short trip crawl.
        const flex = Math.min(0.24, 2 / section.duration);
        const at = travel < flex ? travel * travel / (2 * flex * (1 - flex))
          : travel > 1 - flex ? 1 - (1 - travel) ** 2 / (2 * flex * (1 - flex))
            : (travel - flex / 2) / (1 - flex);
        const position = section.curve.getPoint(at);
        const before = section.curve.getPoint(Math.max(0, at - 0.008));
        const after = section.curve.getPoint(Math.min(1, at + 0.008));
        const heading = Math.atan2(after.x - before.x, after.z - before.z);
        const yaw = heading + angleTo(heading, stop.pullIn!.yaw) * THREE.MathUtils.smoothstep(at, 0.94, 1);
        const nextYaw = travel >= 1 ? stop.pullIn!.yaw : root.rotation.y + angleTo(root.rotation.y, yaw) * (1 - Math.exp(-dt * 8));
        const y = groundHeight(position.x, position.z);
        const distance = Math.hypot(position.x - root.position.x, position.z - root.position.z);
        const clearance = collision.clearance(position.x, y, position.z, nextYaw, 4);
        const free = clearance > distance + 0.14;
        blocked = free ? 0 : blocked + dt;
        // A scheduled bus may wait for traffic, but never forever: if a car,
        // curb prop or shelter edge keeps the swept box "occupied" for 2.5 s
        // (mutual yielding or a static overlap at the curb), pull out anyway.
        const forced = !free && blocked > 2.5;
        const clear = free || forced;
        const targetSpeed = forced ? 0.55 : THREE.MathUtils.clamp((clearance - distance - 0.14) / 3.7, 0, 1);
        speedFactor = Math.max(0.12, THREE.MathUtils.damp(speedFactor, targetSpeed, 9, dt));
        updateCabinOccupant(dt, clear ? (distance / dt) * 3.6 : 0);
        if (clear) {
          elapsed = nextElapsed;
          bus.roll(distance);
          root.position.set(position.x, y, position.z);
          root.rotation.y = nextYaw;
          collision.sync();
          speed = (distance / dt) * 3.6;
        }
        if (clear && travel === 1) {
          phase = "stopped"; elapsed = 0; reportStop(false, true);
        }
      } else if (phase === "stopped") {
        updateCabinOccupant(dt, 0);
        const terminal = leg === legs.length - 1;
        bus.setOpen(THREE.MathUtils.smoothstep(elapsed, 0, 0.45) *
          (terminal ? 1 : 1 - THREE.MathUtils.smoothstep(elapsed, 4.7, 5.25)));
        if (!terminal && elapsed >= 5.25) { leg++; elapsed = 0; phase = "moving"; reportStop(false, false); }
      } else {
        bus.setOpen(1);
        const standDur = activeSpot.kind === "seat" ? 0.55 : 0;
        const aisleDist = Math.abs(aisle.z - exitFromAisle.z);
        const aisleDur = Math.max(0.85, aisleDist / 1.8);
        const t1 = standDur;
        const t2 = t1 + aisleDur;
        const t3 = t2 + 0.45;
        if (elapsed < t1) {
          row.copy(exitFromAisle);
          seat.copy(exitFromSeat);
          sitAt(activeSpot, dt, 1 - THREE.MathUtils.smoothstep(elapsed, 0, t1));
        } else if (elapsed < t2) walk(exitFromAisle, aisle, (elapsed - t1) / aisleDur, dt);
        else if (elapsed < t3) walk(aisle, step, (elapsed - t2) / 0.45, dt);
        else walk(step, exitLocal!, (elapsed - t3) / 0.85, dt);
      }
      audio.update("car", speed, 0.58);
      const { x, y, z } = root.position;
      const yaw = root.rotation.y;
      view.set(x - Math.sin(yaw) * 8.6 + Math.cos(yaw) * 3.6, y + 3.9, z - Math.cos(yaw) * 8.6 - Math.sin(yaw) * 3.6);
      target.set(x, y + 1.28, z);
      const leaveDoneAt = (activeSpot.kind === "seat" ? 0.55 : 0) + Math.max(0.85, Math.abs(aisle.z - exitFromAisle.z) / 1.8) + 1.3;
      return { position: root.position, view, target, progress: 0, done: phase === "leaving" && elapsed >= leaveDoneAt, tunnel: false };
    },
    dispose() {
      originalParent.add(rider.group);
      rider.group.scale.copy(originalScale);
      rider.setState("idle");
      collision.dispose();
      bus.dispose();
      audio.dispose();
    },
  };
}
