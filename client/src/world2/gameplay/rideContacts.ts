import * as THREE from "three";
import { mixamoBone, type BikeRiderContactPoints } from "./character";

export interface VehicleContacts {
  driver?: boolean;
  compactCabin?: boolean;
  /** Height in the fitted vehicle above the driver's hip socket. */
  headroom?: number;
  accelerator?: THREE.Group;
  leftGrip: THREE.Object3D;
  rightGrip: THREE.Object3D;
  leftPedal: THREE.Object3D;
  rightPedal: THREE.Object3D;
  saddle: THREE.Object3D;
}

export const UTILITY_STEERING = "vehicle-cabin-steering";

export function buildRideContacts(fitted: THREE.Group, model: THREE.Object3D, kind: string, rightHandDrive = false) {
  if (kind === "装甲巡逻车") return { contacts: null, seat: null, crank: null, fork: null, pedals: [] };
  const driverSide = rightHandDrive ? -1 : 1;
  let bikeContacts: VehicleContacts | null = null;
  let mountPoint: THREE.Vector3 | null = null;
  let crankPivot: THREE.Group | null = null;
  let bicycleFork: THREE.Group | null = null;
  const pedalPlatforms: THREE.Object3D[] = [];
  if (kind === "自行车" || kind === "电动车" || kind === "电助力自行车" || kind === "摩托车" || kind === "踏板摩托") {
    const bicycle = kind === "自行车";
    const contact = (name: string) => fitted.getObjectByName(`vehicle-contact-${name}`);
    const leftGrip = contact(bicycle ? "Grip.001" : "left-grip");
    const rightGrip = contact(bicycle ? "Grip" : "right-grip");
    const leftPedal = contact(bicycle ? "Pedal.001" : "left-foot");
    const rightPedal = contact(bicycle ? "Pedal" : "right-foot");
    const saddle = contact(bicycle ? "Saddle" : "saddle");
    if (leftGrip && rightGrip && leftPedal && rightPedal && saddle) {
      return {
        contacts: { leftGrip, rightGrip, leftPedal, rightPedal, saddle },
        seat: fitted.worldToLocal(saddle.getWorldPosition(new THREE.Vector3()))
          .add(new THREE.Vector3(0, bicycle ? 0.025 : 0, bicycle ? 0.075 : 0)),
        crank: fitted.getObjectByName("vehicle-crank") as THREE.Group | undefined ?? null,
        fork: fitted.getObjectByName("vehicle-bicycle-steering") as THREE.Group | undefined ?? null,
        pedals: bicycle ? [leftPedal, rightPedal] : [],
      };
    }
  }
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
  if (kind === "推土机") {
    const saddle = model.getObjectByName("Driver_Hip");
    const leftGrip = model.getObjectByName("Dozer_Grip_L");
    const rightGrip = model.getObjectByName("Dozer_Grip_R");
    const leftPedal = model.getObjectByName("Dozer_Foot_L");
    const rightPedal = model.getObjectByName("Dozer_Foot_R");
    if (saddle && leftGrip && rightGrip && leftPedal && rightPedal) {
      bikeContacts = { driver: true, leftGrip, rightGrip, leftPedal, rightPedal, saddle };
      mountPoint = fitted.worldToLocal(saddle.getWorldPosition(new THREE.Vector3()));
    }
  } else if (kind === "自行车") {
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
      mountPoint = saddle.position.clone().add(new THREE.Vector3(0, 0.025, 0.075));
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
      driver: true,
      leftGrip: model.getObjectByName("vehicle-contact-steering-left") ?? contactAt("steering-left", -0.88, 0.99, driverSide * 0.40 + 0.14),
      rightGrip: model.getObjectByName("vehicle-contact-steering-right") ?? contactAt("steering-right", -0.88, 0.99, driverSide * 0.40 - 0.14),
      leftPedal: contactAt("dead-pedal", -1.02, 0.42, driverSide * 0.40 + 0.13),
      rightPedal: contactAt("accelerator", -1.04, 0.42, driverSide * 0.40 - 0.09),
      saddle: contactAt("driver-seat", -0.43, 0.58, driverSide * 0.40),
    };
    mountPoint = bikeContacts.saddle.position.clone();
  } else if (/^(面包车|配送货车|货车|大型货车|城市公交|双层观光巴士)$/.test(kind) || model.getObjectByName("Steering_Wheel") || model.getObjectByName("seatbase001")) {
    const existingWheel = fitted.getObjectByName(UTILITY_STEERING);
    const existingSeat = fitted.getObjectByName("vehicle-contact-driver-seat");
    const existingLeft = existingWheel?.getObjectByName("vehicle-contact-steering-left");
    const existingRight = existingWheel?.getObjectByName("vehicle-contact-steering-right");
    const existingDeadPedal = fitted.getObjectByName("vehicle-contact-dead-pedal");
    const existingAccelerator = fitted.getObjectByName("vehicle-contact-accelerator");
    if (existingSeat && existingLeft && existingRight && existingDeadPedal && existingAccelerator) {
      return {
        contacts: { driver: true, compactCabin: Boolean(existingSeat.userData.compactCabin), headroom: existingSeat.userData.headroom, saddle: existingSeat, leftGrip: existingLeft, rightGrip: existingRight,
          leftPedal: existingDeadPedal, rightPedal: existingAccelerator,
          accelerator: existingAccelerator.parent instanceof THREE.Group ? existingAccelerator.parent : undefined },
        seat: fitted.worldToLocal(existingSeat.getWorldPosition(new THREE.Vector3())),
        crank: null, fork: null, pedals: [],
      };
    }
    const originalSeat = model.getObjectByName("seatbase");
    const oppositeSeat = model.getObjectByName("seatbase001");
    const toCabin = (object: THREE.Object3D) => fitted.worldToLocal(object.getWorldPosition(new THREE.Vector3()));
    // World2 vehicle models face +Z, so +X is the driver's left.
    const seatMesh = originalSeat && oppositeSeat
      ? driverSide * toCabin(originalSeat).x > driverSide * toCabin(oppositeSeat).x ? originalSeat : oppositeSeat
      : originalSeat;
    const windscreen = model.getObjectByName("windscreen");
    const authoredWheel = model.getObjectByName("Steering_Wheel");
    const authoredHip = model.getObjectByName("Driver_Hip");
    const authoredFootwell = model.getObjectByName("Driver_Footwell");
    const compactCabin = Boolean(seatMesh && windscreen) ||
      Boolean(authoredHip && new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).y < 2.75);
    const seat = new THREE.Vector3();
    if (authoredWheel) {
      const wheelCenter = toCabin(authoredWheel);
      const wheelParent = authoredWheel.parent;
      if (wheelParent && Math.abs(wheelCenter.x) > 0.05 && Math.sign(wheelCenter.x) !== driverSide) {
        wheelCenter.x = driverSide * Math.abs(wheelCenter.x);
        authoredWheel.position.copy(wheelParent.worldToLocal(fitted.localToWorld(wheelCenter.clone())));
      }
      if (authoredHip) {
        seat.copy(toCabin(authoredHip));
        if (Math.abs(seat.x) > 0.05 && Math.sign(seat.x) !== driverSide) {
          // Only the bus uses a single dedicated seat mesh. The vans and
          // trucks already have full seats on both sides of the cabin.
          const seatShift = new THREE.Vector3(-2 * seat.x, 0, 0);
          model.traverse((node) => {
            if (!(node instanceof THREE.Mesh) || Array.isArray(node.material) || node.material.name !== "Seat_Driver" || !node.parent) return;
            const moved = toCabin(node).add(seatShift);
            node.position.copy(node.parent.worldToLocal(fitted.localToWorld(moved)));
          });
          seat.x = driverSide * Math.abs(seat.x);
        }
      } else {
        seat.copy(wheelCenter);
        seat.y -= 0.31;
        seat.z -= 0.50;
      }
    } else if (seatMesh) {
      new THREE.Box3().setFromObject(seatMesh, true).getCenter(seat);
      fitted.worldToLocal(seat);
      seat.y += 0.13;
      seat.z -= 0.045;
    } else {
      // The heavy truck, bus and APC mesh do not have individual seat nodes.
      // These offsets are relative to the fitted cab, measured toward its front glass.
      const bounds = new THREE.Box3().setFromObject(model, true);
      if (bounds.isEmpty()) return { contacts: null, seat: null, crank: null, fork: null, pedals: [] };
      const size = bounds.getSize(new THREE.Vector3());
      const setback = kind === "城市公交" ? 0.95 : kind === "大型货车" ? 1.14 : 2.0;
      fitted.worldToLocal(seat.set(bounds.min.x + size.x * (0.5 + driverSide * 0.20), bounds.min.y + size.y * 0.49, bounds.max.z - setback));
    }
    const wheel = new THREE.Group();
    wheel.name = UTILITY_STEERING;
    const material = new THREE.MeshStandardMaterial({ color: 0x1c2125, roughness: 0.67, metalness: 0.15 });
    const radius = authoredWheel ? new THREE.Box3().setFromObject(authoredWheel, true).getSize(new THREE.Vector3()).x /
      (2 * authoredWheel.getWorldScale(new THREE.Vector3()).x) : compactCabin ? 0.15 : 0.18;
    const windBounds = windscreen ? new THREE.Box3().setFromObject(windscreen, true) : null;
    const frontGlassBase = windBounds && fitted.worldToLocal(new THREE.Vector3(windBounds.max.x, windBounds.min.y, windBounds.max.z));
    if (compactCabin) {
      model.traverse((node) => {
        if (!(node instanceof THREE.Mesh) || !/^(windscreen|side-window)/.test(node.name)) return;
        // These cab assets ship opaque window materials. Keep the tint, but
        // allow the seated driver to be seen through the intact window.
        const glass = (source: THREE.Material) => {
          if (source.transparent && !source.depthWrite) return source;
          const material = source.clone();
          material.transparent = true;
          material.opacity = 0.38;
          material.depthWrite = false;
          return material;
        };
        node.material = Array.isArray(node.material) ? node.material.map(glass) : glass(node.material);
      });
    }
    if (authoredWheel?.parent) {
      const wheelMount = new THREE.Group();
      wheelMount.position.copy(authoredWheel.position);
      wheelMount.quaternion.copy(authoredWheel.quaternion);
      authoredWheel.parent.add(wheelMount);
      wheelMount.add(wheel);
      wheel.attach(authoredWheel);
      const hub = toCabin(wheelMount);
      const dash = hub.clone().add(new THREE.Vector3(0, -0.085, 0.16));
      const axis = dash.clone().sub(hub);
      const column = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.037, axis.length(), 16), material);
      column.position.copy(hub).lerp(dash, 0.5);
      column.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
      fitted.add(column);
    } else {
      const wheelMount = new THREE.Group();
      if (compactCabin && frontGlassBase) {
        wheelMount.position.set(seat.x, frontGlassBase.y + 0.17, frontGlassBase.z - 0.30);
      } else {
        wheelMount.position.copy(seat).add(new THREE.Vector3(0, 0.28, 0.40));
      }
      wheelMount.rotation.x = -0.42;
      fitted.add(wheelMount);
      wheelMount.add(wheel);
      wheel.add(new THREE.Mesh(new THREE.TorusGeometry(radius, 0.019, 10, 32), material));
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.045, 16), material);
      hub.rotation.x = Math.PI / 2;
      wheel.add(hub);
      for (const angle of [Math.PI / 2, -Math.PI / 6, -5 * Math.PI / 6]) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(radius, 0.024, 0.022), material);
        spoke.position.set(Math.cos(angle) * radius / 2, Math.sin(angle) * radius / 2, 0);
        spoke.rotation.z = angle;
        wheel.add(spoke);
      }
      const column = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.029, 0.17, 12), material);
      column.rotation.x = Math.PI / 2;
      column.position.z = 0.07;
      wheelMount.add(column);
    }
    const point = (name: string, parent: THREE.Object3D, x: number, y: number, z: number) => {
      const node = new THREE.Object3D();
      node.name = `vehicle-contact-${name}`;
      node.position.set(x, y, z);
      parent.add(node);
      return node;
    };
    const accelerator = new THREE.Group();
    const pedalAnchor = authoredFootwell && toCabin(authoredFootwell);
    const footwellY = pedalAnchor?.y ?? (compactCabin && frontGlassBase ? frontGlassBase.y - 0.19 : seat.y - 0.50);
    const footwellZ = pedalAnchor?.z ?? (compactCabin && frontGlassBase ? frontGlassBase.z - 0.36 : seat.z + 0.52);
    accelerator.position.set(seat.x - 0.09, footwellY, footwellZ);
    fitted.add(accelerator);
    const pedal = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.10, 0.022), material);
    pedal.position.y = 0.047;
    accelerator.add(pedal);
    const saddle = point("driver-seat", fitted, seat.x, seat.y, seat.z);
    saddle.userData.compactCabin = compactCabin;
    let headroom: number | undefined;
    if (authoredHip) {
      model.traverse((node) => {
        if (!(node instanceof THREE.Mesh) || Array.isArray(node.material) || !/headliner/i.test(node.material.name)) return;
        node.geometry.computeBoundingBox();
        const liner = node.geometry.boundingBox;
        if (!liner) return;
        const bottom = liner.getCenter(new THREE.Vector3()).setY(liner.min.y);
        const clearance = toCabin(saddle).y;
        const height = fitted.worldToLocal(node.localToWorld(bottom)).y - clearance;
        if (height > 0.35) headroom = Math.min(headroom ?? Infinity, height);
      });
    }
    saddle.userData.headroom = headroom;
    bikeContacts = {
      driver: true,
      compactCabin,
      headroom,
      accelerator,
      leftGrip: point("steering-left", wheel, radius * 0.866, radius * 0.50, 0),
      rightGrip: point("steering-right", wheel, -radius * 0.866, radius * 0.50, 0),
      leftPedal: point("dead-pedal", fitted, seat.x + 0.11, footwellY + 0.01, footwellZ - 0.05),
      rightPedal: point("accelerator", accelerator, 0, 0.045, -0.015),
      saddle,
    };
    mountPoint = seat;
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

export function fitCabinRiderScale(rider: THREE.Object3D, width: number, height: number, depth: number,
  headroom: number | undefined, hipLift: number) {
  const bodyHeight = rider.userData.headroomAboveHips;
  const fittedHeight = headroom !== undefined && bodyHeight > 0
    ? Math.min(height, Math.max(0.50, (headroom - hipLift - 0.045) / bodyHeight)) : height;
  rider.scale.set(width, fittedHeight, depth);
}

export function sampleRideContacts(nodes: VehicleContacts, driver = false): BikeRiderContactPoints {
  const leftGrip = nodes.leftGrip.getWorldPosition(new THREE.Vector3());
  const rightGrip = nodes.rightGrip.getWorldPosition(new THREE.Vector3());
  const gripCenter = leftGrip.clone().add(rightGrip).multiplyScalar(0.5);
  const rearward = nodes.saddle.getWorldPosition(new THREE.Vector3()).sub(gripCenter);
  rearward.y = 0;
  rearward.normalize();
  return {
    posture: driver || nodes.driver ? "driver" : undefined,
    leftGrip,
    rightGrip,
    leftGripUp: nodes.driver && nodes.leftGrip.name === "vehicle-contact-steering-left"
      ? steeringTangent(nodes.leftGrip, rearward) : undefined,
    rightGripUp: nodes.driver && nodes.rightGrip.name === "vehicle-contact-steering-right"
      ? steeringTangent(nodes.rightGrip, rearward) : undefined,
    leftPedal: nodes.leftPedal.getWorldPosition(new THREE.Vector3()),
    rightPedal: nodes.rightPedal.getWorldPosition(new THREE.Vector3()),
    rearward,
  };
}

function steeringTangent(grip: THREE.Object3D, rearward: THREE.Vector3) {
  if (!grip.parent) return undefined;
  const radial = grip.getWorldPosition(new THREE.Vector3()).sub(grip.parent.getWorldPosition(new THREE.Vector3()));
  const tangent = new THREE.Vector3().crossVectors(rearward, radial).normalize();
  // The two hands face each other. Keep each tangent's sign relative to
  // the unturned wheel even when steering rotates the rim past vertical.
  const isLeft = grip.name.endsWith("-left");
  return tangent.multiplyScalar(isLeft ? -1 : 1);
}

export function alignRideSeat(rider: THREE.Object3D, localSeat: THREE.Vector3) {
  const hips = mixamoBone(rider, "Hips");
  if (!hips || !rider.parent) return;
  const localHips = rider.parent.worldToLocal(hips.getWorldPosition(new THREE.Vector3()));
  rider.position.add(localSeat.clone().sub(localHips));
}
