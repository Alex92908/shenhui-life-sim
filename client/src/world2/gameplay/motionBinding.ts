/**
 * Unified Scene-Graph Motion & Socket Binding Engine (`#world2` — "万事万物统一运动绑定")
 *
 * Replaces ad-hoc per-frame world-coordinate copying with true parent-child socket attachment:
 *   - `mountActorToSocket`: parents any CharacterActor directly inside a moving SeatSocket
 *     (Ferris wheel gondola, roller coaster cockpit, cable car, boat, chair), locks Rapier
 *     gravity (`setMounted(true)`), and applies seated posture with ZERO jitter or frame lag.
 *   - `unmountActorFromSocket`: cleanly returns the actor to the world scene root and unlocks physics.
 *   - `attachPropToHandSocket`: binds handheld items (beer bottle, dim sum bowl, coffee cup, rod)
 *     directly to the character's live `RightHand` bone so props move naturally with every animation.
 */
import * as THREE from "three";
import { applyCyclingLimbIK, mixamoBone, type CharacterActor } from "./character";
import type { SportRigState } from "../render/aviationAndSports";

export interface MountedActorState {
  actor: CharacterActor;
  socket: THREE.Object3D;
  prevParent: THREE.Object3D;
  prevScale: THREE.Vector3;
  prevVisible?: boolean;
}

export function mountActorToSocket(
  actor: CharacterActor,
  socket: THREE.Object3D,
  opts?: {
    pose?: "sit" | "idle";
    localOffset?: [number, number, number];
    localYaw?: number;
    enclosedCabin?: boolean;
  },
): MountedActorState {
  const prevParent = actor.group.parent ?? socket;
  const prevScale = actor.group.scale.clone();
  socket.add(actor.group);
  const [ox, oy, oz] = opts?.localOffset ?? [0, 0, 0];
  actor.group.position.set(ox, oy, oz);
  actor.group.rotation.set(0, opts?.localYaw ?? 0, 0);
  if (opts?.pose) {
    actor.setState(opts.pose);
  }
  const prevVisible = opts?.enclosedCabin ? actor.group.visible : undefined;
  if (opts?.enclosedCabin) actor.group.visible = false;
  return { actor, socket, prevParent, prevScale, prevVisible };
}

export function unmountActorFromSocket(
  state: MountedActorState,
  sceneRoot: THREE.Object3D,
  worldPos?: { x: number; y?: number; z: number },
): void {
  sceneRoot.add(state.actor.group);
  state.actor.group.scale.copy(state.prevScale);
  if (state.prevVisible !== undefined) state.actor.group.visible = state.prevVisible;
  state.actor.group.rotation.set(0, 0, 0);
  if (worldPos) {
    state.actor.group.position.set(worldPos.x, worldPos.y ?? 0, worldPos.z);
  }
  state.actor.setState("idle");
}

/** Cockpit contacts are relative to the pilot's floor socket, facing the nose (+Z). */
export function updateHelicopterPilot(
  actor: CharacterActor,
  dt: number,
  controls: THREE.Vector4,
): void {
  const { group } = actor;
  const socket = group.parent;
  const hips = mixamoBone(group, "Hips");
  if (!socket || !hips) {
    actor.update(dt);
    return;
  }
  const hipPosition = new THREE.Vector3();
  actor.update(dt, () => {
    socket.worldToLocal(hips.getWorldPosition(hipPosition)).sub(group.position);
    group.position.set(-hipPosition.x, 0.53 - hipPosition.y, -0.18 - hipPosition.z);
  });

  const contact = new THREE.Vector3();
  const pole = new THREE.Vector3();
  const local = (x: number, y: number, z: number) => contact.set(x, y, z).sub(group.position);
  applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
    local(-0.10 - controls.x * 0.09, 0.68, 0.25 - controls.y * 0.08), pole.set(-0.53, 0.62, -0.22));
  applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
    local(0.25, 0.57 + controls.z * 0.14, 0.02 - controls.z * 0.05), pole.set(0.54, 0.55, -0.23));
  applyCyclingLimbIK(group, "Left", "UpLeg", "Leg", "Foot", 1,
    local(0.16, 0.13, 0.52 + controls.w * 0.045), pole.set(0.22, 0.75, 0.57));
  applyCyclingLimbIK(group, "Right", "UpLeg", "Leg", "Foot", -1,
    local(-0.16, 0.13, 0.52 - controls.w * 0.045), pole.set(-0.22, 0.75, 0.57));
}

const _sportHipPos = new THREE.Vector3();
const _sportContact = new THREE.Vector3();
const _sportPole = new THREE.Vector3();
const _sportWorld = new THREE.Vector3();

function socketPointToActor(
  socket: THREE.Object3D,
  actorGroup: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  _sportWorld.set(x, y, z);
  socket.localToWorld(_sportWorld);
  return actorGroup.worldToLocal(out.copy(_sportWorld));
}

function objectPointToActor(
  obj: THREE.Object3D,
  actorGroup: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  _sportWorld.set(x, y, z);
  obj.localToWorld(_sportWorld);
  return actorGroup.worldToLocal(out.copy(_sportWorld));
}

/**
 * Full-body real-sport 2-bone IK + spine/head posing for all 6 mounted action sports:
 *   - `coastal_cycling`: butt on saddle, torso forward, hands gripping handlebars, feet pumping rotating pedals
 *   - `skateboard`: sideways regular stance, feet planted on grip tape, arms out for carving balance
 *   - `roller_skates`: forward crouch, feet locked inside the striding inline skate boots, opposite arm swing
 *   - `surfing`: low wide sideways surf crouch, feet planted on fiberglass deck, wide wave-balance arms
 *   - `kayak`: seated deep in cockpit, torso twisting with stroke, hands gripping the live moving double paddle
 *   - `skiing`: downhill alpine crouch, feet locked inside ski boots on skis, hands gripping the ski pole handles
 */
export function updateSportRiderPose(
  actor: CharacterActor,
  rig: SportRigState,
  dt: number,
): void {
  const { group } = actor;
  const socket = group.parent;
  const hips = mixamoBone(group, "Hips");
  if (!socket || !hips) {
    actor.update(dt);
    return;
  }

  const mode = rig.mode;
  const moving = Math.abs(rig.speedMps) > 0.35;
  const speedNorm = Math.min(1, Math.abs(rig.speedMps) / 10);

  // Target hip position in socket space + actor stance yaw
  let hipX = 0;
  let hipY = 0.92;
  let hipZ = 0;
  let stanceYaw = 0;
  let spinePitch = 0;
  let spine1Pitch = 0;
  let spineYaw = 0;
  let headPitch = 0;
  let headYaw = 0;

  if (mode === "coastal_cycling") {
    hipY = 0.99;
    hipZ = -0.28;
    spinePitch = 0.44;
    spine1Pitch = 0.16;
    headPitch = -0.32;
  } else if (mode === "skateboard") {
    stanceYaw = 1.15;
    hipY = 0.96;
    spinePitch = 0.16;
    headYaw = -0.88;
  } else if (mode === "roller_skates") {
    hipY = 0.94;
    hipZ = -0.04;
    spinePitch = 0.26;
    spine1Pitch = 0.10;
    headPitch = -0.20;
  } else if (mode === "surfing") {
    stanceYaw = 1.18;
    hipY = 0.88;
    spinePitch = 0.22;
    headYaw = -0.92;
  } else if (mode === "kayak") {
    hipY = 0.28;
    hipZ = -0.08;
    spinePitch = 0.10;
    spineYaw = rig.paddle ? rig.paddle.rotation.y * 0.42 : 0;
  } else if (mode === "skiing") {
    hipY = 0.88;
    hipZ = -0.07;
    spinePitch = 0.30;
    spine1Pitch = 0.14;
    headPitch = -0.24;
  }

  group.rotation.set(0, stanceYaw, 0);
  socket.updateWorldMatrix(true, true);

  actor.update(dt, () => {
    const spine = mixamoBone(group, "Spine");
    const spine1 = mixamoBone(group, "Spine1");
    const neck = mixamoBone(group, "Neck");
    const head = mixamoBone(group, "Head");
    if (spine) {
      spine.rotation.x += spinePitch;
      spine.rotation.y += spineYaw;
    }
    if (spine1) spine1.rotation.x += spine1Pitch;
    if (neck) neck.rotation.x += headPitch * 0.5;
    if (head) {
      head.rotation.x += headPitch * 0.5;
      head.rotation.y += headYaw;
    }
    group.updateMatrixWorld(true);
    socket.worldToLocal(hips.getWorldPosition(_sportHipPos)).sub(group.position);
    group.position.set(hipX - _sportHipPos.x, hipY - _sportHipPos.y, hipZ - _sportHipPos.z);
  });

  socket.updateWorldMatrix(true, true);
  group.updateMatrixWorld(true);

  if (mode === "coastal_cycling") {
    // Hands locked to road handlebar grips (y=1.00, z=0.45, x=±0.22)
    applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
      socketPointToActor(socket, group, 0.22, 1.01, 0.45, _sportContact), _sportPole.set(0.36, 0.82, 0.16));
    applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
      socketPointToActor(socket, group, -0.22, 1.01, 0.45, _sportContact), _sportPole.set(-0.36, 0.82, 0.16));
    // Feet locked onto the live rotating crankset pedals (crank center y=0.36, z=0.02, r=0.145, side=±0.135)
    const ca = rig.crankAngle;
    const ly = 0.36 + 0.145 * Math.cos(ca) + 0.095;
    const lz = 0.02 + 0.145 * Math.sin(ca);
    const ry = 0.36 - 0.145 * Math.cos(ca) + 0.095;
    const rz = 0.02 - 0.145 * Math.sin(ca);
    applyCyclingLimbIK(group, "Left", "UpLeg", "Leg", "Foot", 1,
      socketPointToActor(socket, group, 0.135, ly, lz, _sportContact), _sportPole.set(0.18, 0.72, 0.55));
    applyCyclingLimbIK(group, "Right", "UpLeg", "Leg", "Foot", -1,
      socketPointToActor(socket, group, -0.135, ry, rz, _sportContact), _sportPole.set(-0.18, 0.72, 0.55));
  } else if (mode === "skateboard") {
    // Feet planted squarely on skateboard grip tape (deck top y=0.162 -> ankle y=0.252)
    const pushKick = moving && rig.trickTimer <= 0 ? Math.max(0, Math.sin(rig.elapsed * 4.5)) * 0.04 : 0;
    applyCyclingLimbIK(group, "Left", "UpLeg", "Leg", "Foot", 1,
      socketPointToActor(socket, group, 0, 0.252, 0.20, _sportContact), _sportPole.set(0.22, 0.55, 0.48));
    applyCyclingLimbIK(group, "Right", "UpLeg", "Leg", "Foot", -1,
      socketPointToActor(socket, group, 0, 0.252 + pushKick, -0.20, _sportContact), _sportPole.set(-0.22, 0.55, 0.48));
    // Outstretched skater balance arms swaying dynamically with carving roll
    const sway = Math.sin(rig.elapsed * 3.4) * (0.04 + speedNorm * 0.05) + rig.roll * 0.28;
    applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
      socketPointToActor(socket, group, 0.32, 1.24 + sway, 0.44, _sportContact), _sportPole.set(0.42, 0.92, -0.12));
    applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
      socketPointToActor(socket, group, -0.30, 1.20 - sway, -0.40, _sportContact), _sportPole.set(-0.42, 0.92, -0.12));
  } else if (mode === "roller_skates") {
    // Feet locked directly inside the left (+0.095) and right (-0.095) striding inline skate boots!
    applyCyclingLimbIK(group, "Left", "UpLeg", "Leg", "Foot", 1,
      socketPointToActor(socket, group, 0.095, 0.20, 0.03 + rig.strideZ, _sportContact), _sportPole.set(0.16, 0.58, 0.58));
    applyCyclingLimbIK(group, "Right", "UpLeg", "Leg", "Foot", -1,
      socketPointToActor(socket, group, -0.095, 0.20, 0.03 - rig.strideZ, _sportContact), _sportPole.set(-0.16, 0.58, 0.58));
    // Speed-skating opposite arm swing
    const armSwing = rig.strideZ * 2.1;
    applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
      socketPointToActor(socket, group, 0.34, 1.06 + Math.abs(armSwing) * 0.14, 0.22 - armSwing, _sportContact), _sportPole.set(0.48, 0.92, -0.25));
    applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
      socketPointToActor(socket, group, -0.34, 1.06 + Math.abs(armSwing) * 0.14, 0.22 + armSwing, _sportContact), _sportPole.set(-0.48, 0.92, -0.25));
  } else if (mode === "surfing") {
    // Wide sideways surf stance planted flat on the fiberglass deck (deck top y=0.155 -> ankle y=0.245)
    applyCyclingLimbIK(group, "Left", "UpLeg", "Leg", "Foot", 1,
      socketPointToActor(socket, group, 0, 0.245, 0.34, _sportContact), _sportPole.set(0.24, 0.50, 0.50));
    applyCyclingLimbIK(group, "Right", "UpLeg", "Leg", "Foot", -1,
      socketPointToActor(socket, group, 0, 0.245, -0.34, _sportContact), _sportPole.set(-0.24, 0.50, 0.50));
    // Wide outstretched surfer balance arms
    const waveSway = Math.sin(rig.elapsed * 3.0) * 0.06 + rig.roll * 0.35;
    applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
      socketPointToActor(socket, group, 0.38, 1.18 + waveSway, 0.50, _sportContact), _sportPole.set(0.45, 0.85, -0.15));
    applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
      socketPointToActor(socket, group, -0.36, 1.14 - waveSway, -0.46, _sportContact), _sportPole.set(-0.45, 0.85, -0.15));
  } else if (mode === "kayak") {
    // Legs braced forward inside the kayak hull
    applyCyclingLimbIK(group, "Left", "UpLeg", "Leg", "Foot", 1,
      socketPointToActor(socket, group, 0.13, 0.22, 0.56, _sportContact), _sportPole.set(0.18, 0.55, 0.32));
    applyCyclingLimbIK(group, "Right", "UpLeg", "Leg", "Foot", -1,
      socketPointToActor(socket, group, -0.13, 0.22, 0.56, _sportContact), _sportPole.set(-0.18, 0.55, 0.32));
    // Both hands locked directly onto the live moving double-bladed paddle shaft grips!
    if (rig.paddle) {
      rig.paddle.updateWorldMatrix(true, false);
      applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
        objectPointToActor(rig.paddle, group, 0.34, 0, 0, _sportContact), _sportPole.set(0.48, 0.62, -0.05));
      applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
        objectPointToActor(rig.paddle, group, -0.34, 0, 0, _sportContact), _sportPole.set(-0.48, 0.62, -0.05));
    }
  } else if (mode === "skiing") {
    // Feet locked directly inside the left (+0.14) and right (-0.14) alpine ski boots clipped to the skis
    applyCyclingLimbIK(group, "Left", "UpLeg", "Leg", "Foot", 1,
      socketPointToActor(socket, group, 0.14, 0.19, 0.01, _sportContact), _sportPole.set(0.18, 0.54, 0.60));
    applyCyclingLimbIK(group, "Right", "UpLeg", "Leg", "Foot", -1,
      socketPointToActor(socket, group, -0.14, 0.19, 0.01, _sportContact), _sportPole.set(-0.18, 0.54, 0.60));
    // Both hands locked directly onto the left & right ski pole grips!
    if (rig.skiPoles.length >= 2) {
      rig.skiPoles[0]!.updateWorldMatrix(true, false);
      rig.skiPoles[1]!.updateWorldMatrix(true, false);
      applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
        objectPointToActor(rig.skiPoles[0]!, group, 0, 0, 0, _sportContact), _sportPole.set(-0.46, 0.85, -0.16));
      applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
        objectPointToActor(rig.skiPoles[1]!, group, 0, 0, 0, _sportContact), _sportPole.set(0.46, 0.85, -0.16));
    }
  }
}

export function attachPropToHandSocket(
  actorGroup: THREE.Object3D,
  prop: THREE.Object3D,
  propName: string,
  hand: "RightHand" | "LeftHand" = "RightHand",
): boolean {
  actorGroup.getObjectByName(propName)?.removeFromParent();
  prop.name = propName;
  const bone = mixamoBone(actorGroup, hand);
  if (bone) {
    bone.add(prop);
    prop.position.set(0.02, 0.09, 0.04);
    prop.rotation.set(0, 0, 0);
    return true;
  }
  actorGroup.add(prop);
  return false;
}
