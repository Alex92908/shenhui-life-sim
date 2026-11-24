import * as THREE from "three";
import { mixamoBone, type BikeRiderContactPoints } from "./character";

export interface VehicleContacts {
  leftGrip: THREE.Object3D;
  rightGrip: THREE.Object3D;
  leftPedal: THREE.Object3D;
  rightPedal: THREE.Object3D;
  saddle: THREE.Object3D;
}

export function buildRideContacts(fitted: THREE.Group, model: THREE.Object3D, kind: string) {
  let bikeContacts: VehicleContacts | null = null;
  let mountPoint: THREE.Vector3 | null = null;
  let crankPivot: THREE.Group | null = null;
  let bicycleFork: THREE.Group | null = null;
  const pedalPlatforms: THREE.Object3D[] = [];
  fitted.updateWorldMatrix(true, true);
  const marker = (name: string, parent: THREE.Object3D = fitted) => {
    const match = model.getObjectByName(name.replace(/ /g, "_").replace(/\./g, ""));
    if (!match) return null;
    const joint = new THREE.Object3D();
    joint.name = `vehicle-contact-${name}`;
    joint.position.copy(parent.worldToLocal(new THREE.Box3().setFromObject(match, true).getCenter(new THREE.Vector3())));
    parent.add(joint);
    return joint;
  };
  const contactAt = (name: string, x: number, y: number, z: number) => {
    const point = new THREE.Object3D();
    point.name = `vehicle-contact-${name}`;
    point.position.copy(fitted.worldToLocal(model.localToWorld(new THREE.Vector3(x, y, z))));
    fitted.add(point);
    return point;
  };
  if (kind === "自行车") {
    const crank = new THREE.Group();
    crank.name = "vehicle-crank";
    crank.position.copy(fitted.worldToLocal(model.localToWorld(new THREE.Vector3(0, 0.29, -0.08))));
    fitted.add(crank);
    const leftGrip = marker("Grip.001");
    const rightGrip = marker("Grip");
    const leftPedal = marker("Pedal.001", crank);
    const rightPedal = marker("Pedal", crank);
    const saddle = marker("Saddle");
    const fork = new THREE.Group();
    fork.name = "vehicle-bicycle-steering";
    fork.position.copy(fitted.worldToLocal(model.localToWorld(new THREE.Vector3(0, 0.78, 0.46))));
    fitted.add(fork);
    for (const name of ["Fork", "Fork001", "Stem", "Handlebar", "Brake_lever", "Brake_lever001", "Grip", "Grip001"]) {
      const part = model.getObjectByName(name);
      if (part) fork.attach(part);
    }
    if (leftGrip && rightGrip) {
      fork.attach(leftGrip);
      fork.attach(rightGrip);
    }
    bicycleFork = fork;
    if (leftGrip && rightGrip && leftPedal && rightPedal && saddle) {
      bikeContacts = { leftGrip, rightGrip, leftPedal, rightPedal, saddle };
      mountPoint = saddle.position.clone().add(new THREE.Vector3(0, 0.035, 0.045));
    }
    for (const name of ["Crank_arm", "Crank_arm001", "Pedal", "Pedal001", "48_tooth_chainring"]) {
      const part = model.getObjectByName(name);
      if (part) crank.attach(part);
    }
    crankPivot = crank;
  } else if (kind === "电动车" || kind === "电助力自行车" || kind === "摩托车" || kind === "踏板摩托") {
    // Contact locations measured in the source GLBs. Powered rides keep
    // their feet on pegs or the floorboard while the wheels turn.
    const layout = kind === "电助力自行车"
      ? { grip: [0.30, 1.02, 0.62], foot: [0.13, 0.22, 0.02], seat: [1.025, -0.17] }
      : kind === "摩托车"
        ? { grip: [2.9, 8.3, 2.34], foot: [1.85, 2.56, -0.65], seat: [6.55, -2.52] }
        : { grip: [0.217, -0.223, 0.276], foot: [0.115, -0.79, 0.08], seat: [-0.40, -0.20] };
    const [gx, gy, gz] = layout.grip as [number, number, number];
    const [fx, fy, fz] = layout.foot as [number, number, number];
    const [sy, sz] = layout.seat as [number, number];
    bikeContacts = {
      leftGrip: contactAt("left-grip", gx, gy, gz), rightGrip: contactAt("right-grip", -gx, gy, gz),
      leftPedal: contactAt("left-foot", fx, fy, fz), rightPedal: contactAt("right-foot", -fx, fy, fz),
      saddle: contactAt("saddle", 0, sy, sz),
    };
    mountPoint = bikeContacts.saddle.position.clone();
  } else if (kind === "driver") {
    bikeContacts = {
      leftGrip: contactAt("steering-left", -0.88, 0.99, 0.54),
      rightGrip: contactAt("steering-right", -0.88, 0.99, 0.26),
      leftPedal: contactAt("dead-pedal", -1.02, 0.42, 0.53),
      rightPedal: contactAt("accelerator", -1.04, 0.42, 0.31),
      saddle: contactAt("driver-seat", -0.43, 0.665, 0.40),
    };
    mountPoint = bikeContacts.saddle.position.clone();
  }

  // Independent pedal bearings keep the platforms level as they orbit
  // the crank. The foot targets use these same moving nodes.
  if (crankPivot && bikeContacts) {
    for (const [name, contact] of [["Pedal001", bikeContacts.leftPedal], ["Pedal", bikeContacts.rightPedal]] as const) {
      const platform = crankPivot.getObjectByName(name);
      if (!platform) continue;
      contact.attach(platform);
      pedalPlatforms.push(contact);
    }
  }
  return { contacts: bikeContacts, seat: mountPoint, crank: crankPivot, fork: bicycleFork, pedals: pedalPlatforms };
}

export function sampleRideContacts(nodes: VehicleContacts, driver = false): BikeRiderContactPoints {
  const leftGrip = nodes.leftGrip.getWorldPosition(new THREE.Vector3());
  const rightGrip = nodes.rightGrip.getWorldPosition(new THREE.Vector3());
  const gripCenter = leftGrip.clone().add(rightGrip).multiplyScalar(0.5);
  const rearward = nodes.saddle.getWorldPosition(new THREE.Vector3()).sub(gripCenter);
  rearward.y = 0;
  rearward.normalize();
  return {
    posture: driver ? "driver" : undefined,
    leftGrip,
    rightGrip,
    leftPedal: nodes.leftPedal.getWorldPosition(new THREE.Vector3()),
    rightPedal: nodes.rightPedal.getWorldPosition(new THREE.Vector3()),
    rearward,
  };
}

export function alignRideSeat(rider: THREE.Object3D, localSeat: THREE.Vector3) {
  const hips = mixamoBone(rider, "Hips");
  if (!hips || !rider.parent) return;
  const localHips = rider.parent.worldToLocal(hips.getWorldPosition(new THREE.Vector3()));
  rider.position.add(localSeat.clone().sub(localHips));
}
