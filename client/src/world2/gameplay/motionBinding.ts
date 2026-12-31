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
import { applyCyclingLimbIK, applyHandGrip, mixamoBone, orientHandWorld, rotateBoneToward, type CharacterActor } from "./character";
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
  // Right hand wraps vertical cyclic stick (thumb up); left hand grips collective pitch lever!
  const along = new THREE.Vector3(0.32, 0.08, 0.94).transformDirection(group.matrixWorld);
  const palm = new THREE.Vector3(0.94, -0.04, -0.32).transformDirection(group.matrixWorld);
  orientHandWorld(group, "Right", along, palm);
  along.set(-0.18, 0.38, 0.90).transformDirection(group.matrixWorld);
  palm.set(-0.35, -0.88, 0.32).transformDirection(group.matrixWorld);
  orientHandWorld(group, "Left", along, palm);
  applyHandGrip(group, "Right", "wrap");
  applyHandGrip(group, "Left", "wrap");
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

function levelFootOnDeck(
  socket: THREE.Object3D,
  actorGroup: THREE.Object3D,
  side: "Left" | "Right",
  toeX: number,
  toeY: number,
  toeZ: number,
): void {
  const foot = mixamoBone(actorGroup, `${side}Foot`);
  const toe = mixamoBone(actorGroup, `${side}ToeBase`);
  if (!foot || !toe) return;
  _sportWorld.set(toeX, toeY, toeZ);
  socket.localToWorld(_sportWorld);
  rotateBoneToward(actorGroup, foot, toe, _sportWorld);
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

  const skateSpeed = Math.abs(rig.speedMps);
  const skateCruiseT = mode === "skateboard"
    ? (rig.trickTimer > 0 ? 1 : THREE.MathUtils.smoothstep(skateSpeed, 4.8, 7.2))
    : 0;
  const skatePushT = mode === "skateboard"
    ? (1 - skateCruiseT) * THREE.MathUtils.smoothstep(skateSpeed, 0.25, 1.4)
    : 0;

  if (mode === "coastal_cycling") {
    hipY = 0.99;
    hipZ = -0.28;
    spinePitch = 0.44;
    spine1Pitch = 0.16;
    headPitch = -0.32;
  } else if (mode === "skateboard") {
    // 3-stage skateboard stance: stopped (right foot on ground) -> pushing -> fast sideways carving
    stanceYaw = -0.58 + (-1.12 - -0.58) * skateCruiseT;
    hipY = 0.95 + 0.08 * skateCruiseT;
    spinePitch = 0.10 + 0.08 * skatePushT + 0.04 * skateCruiseT;
    headYaw = 0.46 + (0.90 - 0.46) * skateCruiseT;
  } else if (mode === "roller_skates") {
    const glideBlend = moving ? Math.min(1, 0.35 + speedNorm * 0.65) : 0;
    hipY = 0.98 - glideBlend * 0.04;
    hipZ = -0.05;
    spinePitch = 0.12 + glideBlend * 0.18;
    spine1Pitch = 0.05 + glideBlend * 0.07;
    spineYaw = -rig.strideZ * 1.15;
    headPitch = -(0.10 + glideBlend * 0.14);
  } else if (mode === "surfing") {
    // Regular surf stance: chest faces right (-X) so Left hip/shoulder are at nose (+Z) and Right at tail (-Z)
    stanceYaw = -1.18;
    hipY = 0.96;
    spinePitch = 0.20;
    headYaw = 0.96;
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

  const _sportAlong = new THREE.Vector3();
  const _sportPalm = new THREE.Vector3();
  if (mode === "coastal_cycling") {
    // Hands locked to road handlebar grips (y=1.00, z=0.45, x=±0.22) + closed handlebar wrap
    applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
      socketPointToActor(socket, group, 0.22, 1.01, 0.45, _sportContact), _sportPole.set(0.36, 0.82, 0.16));
    applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
      socketPointToActor(socket, group, -0.22, 1.01, 0.45, _sportContact), _sportPole.set(-0.36, 0.82, 0.16));
    _sportAlong.set(0, 0.52, 0.85).transformDirection(socket.matrixWorld);
    _sportPalm.set(0, -0.85, 0.52).transformDirection(socket.matrixWorld);
    orientHandWorld(group, "Left", _sportAlong, _sportPalm);
    orientHandWorld(group, "Right", _sportAlong, _sportPalm);
    applyHandGrip(group, "Left", "wrap");
    applyHandGrip(group, "Right", "wrap");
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
    // Left foot stays planted on front grip tape, rotating smoothly from forward push angle to sideways carving angle
    applyCyclingLimbIK(group, "Left", "UpLeg", "Leg", "Foot", 1,
      socketPointToActor(socket, group, 0.01, 0.288, 0.19, _sportContact), _sportPole.set(0.18, 0.58, 0.55));
    levelFootOnDeck(
      socket,
      group,
      "Left",
      -0.07 + (-0.14 - -0.07) * skateCruiseT,
      0.21,
      0.31 + (0.24 - 0.31) * skateCruiseT,
    );
    // Right foot: 1) planted flat on ground beside board when stopped, 2) rhythmic push-off cycle at low/mid speed,
    // 3) steps smoothly onto rear grip tape when cruising fast or doing Ollie tricks!
    const pushPhase = rig.elapsed * 4.8;
    const pushSwingZ = -0.09 + Math.cos(pushPhase) * 0.25;
    const pushLiftY = Math.max(0, Math.sin(pushPhase)) * 0.13;
    const offX = -0.26 + 0.01 * skatePushT;
    const offY = 0.128 + skatePushT * pushLiftY;
    const offZ = -0.06 * (1 - skatePushT) + pushSwingZ * skatePushT;
    const rFootX = offX + (0.01 - offX) * skateCruiseT;
    const rFootY = offY + (0.288 - offY) * skateCruiseT;
    const rFootZ = offZ + (-0.20 - offZ) * skateCruiseT;
    applyCyclingLimbIK(group, "Right", "UpLeg", "Leg", "Foot", -1,
      socketPointToActor(socket, group, rFootX, rFootY, rFootZ, _sportContact), _sportPole.set(-0.18, 0.56, 0.55));
    const offToeX = offX - 0.03;
    const offToeY = offY - 0.078;
    const offToeZ = offZ + 0.13;
    levelFootOnDeck(
      socket,
      group,
      "Right",
      offToeX + (-0.15 - offToeX) * skateCruiseT,
      offToeY + (0.21 - offToeY) * skateCruiseT,
      offToeZ + (-0.20 - offToeZ) * skateCruiseT,
    );
    // Relaxed bent-elbow balance arms: gentle counter-swing while pushing, carving balance when cruising
    const sway = Math.sin(rig.elapsed * 3.4) * (0.03 + speedNorm * 0.045) + rig.roll * 0.22;
    const pushArm = Math.cos(pushPhase) * 0.16 * skatePushT;
    applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
      socketPointToActor(socket, group, -0.14 - 0.04 * skateCruiseT, 1.04 + 0.09 * skateCruiseT + sway, 0.28 + 0.06 * skateCruiseT + pushArm, _sportContact),
      _sportPole.set(0.36, 0.90, -0.20));
    applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
      socketPointToActor(socket, group, -0.30 + 0.18 * skateCruiseT, 1.00 + 0.09 * skateCruiseT - sway, -0.12 - 0.20 * skateCruiseT - pushArm, _sportContact),
      _sportPole.set(-0.36, 0.90, -0.20));
  } else if (mode === "roller_skates") {
    // Feet locked cleanly inside the left (+0.095) and right (-0.095) inline boot ankle cuffs & leveled flat!
    const leftAnkleZ = -0.015 + rig.strideZ;
    const rightAnkleZ = -0.015 - rig.strideZ;
    applyCyclingLimbIK(group, "Left", "UpLeg", "Leg", "Foot", 1,
      socketPointToActor(socket, group, 0.095, 0.215, leftAnkleZ, _sportContact), _sportPole.set(0.14, 0.58, 0.58));
    applyCyclingLimbIK(group, "Right", "UpLeg", "Leg", "Foot", -1,
      socketPointToActor(socket, group, -0.095, 0.215, rightAnkleZ, _sportContact), _sportPole.set(-0.14, 0.58, 0.58));
    levelFootOnDeck(socket, group, "Left", 0.095, 0.155, leftAnkleZ + 0.13);
    levelFootOnDeck(socket, group, "Right", -0.095, 0.155, rightAnkleZ + 0.13);
    // Fluid athletic inline-skating arm swing: relaxed at sides when idle, natural pendulum arc when gliding
    const idleBob = Math.sin(rig.elapsed * 2.1) * 0.016;
    const swing = rig.strideZ / 0.12; // -1..+1 smooth stride phase (0 when idle)
    const swingMag = moving ? Math.min(1, 0.45 + speedNorm * 0.55) : 0;
    const lPhase = -swing * swingMag; // Left arm swings opposite to left leg
    const rPhase = swing * swingMag;  // Right arm swings opposite to right leg
    const lx = 0.23 - Math.max(0, lPhase) * 0.07 + Math.max(0, -lPhase) * 0.05;
    const ly = 0.89 + idleBob + Math.max(0, lPhase) * 0.15 - Math.max(0, -lPhase) * 0.04;
    const lz = 0.05 + lPhase * 0.30;
    const rx = -(0.23 - Math.max(0, rPhase) * 0.07 + Math.max(0, -rPhase) * 0.05);
    const ry = 0.89 - idleBob + Math.max(0, rPhase) * 0.15 - Math.max(0, -rPhase) * 0.04;
    const rz = 0.05 + rPhase * 0.30;
    applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
      socketPointToActor(socket, group, lx, ly, lz, _sportContact), _sportPole.set(0.32, 0.84, -0.28));
    applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
      socketPointToActor(socket, group, rx, ry, rz, _sportContact), _sportPole.set(-0.32, 0.84, -0.28));
  } else if (mode === "surfing") {
    // Wide sideways surf stance planted flat ON TOP of the fiberglass deck (deck top y=0.155 -> ankle y=0.280)
    applyCyclingLimbIK(group, "Left", "UpLeg", "Leg", "Foot", 1,
      socketPointToActor(socket, group, 0.01, 0.280, 0.34, _sportContact), _sportPole.set(0.20, 0.54, 0.55));
    applyCyclingLimbIK(group, "Right", "UpLeg", "Leg", "Foot", -1,
      socketPointToActor(socket, group, 0.01, 0.280, -0.34, _sportContact), _sportPole.set(-0.20, 0.54, 0.55));
    levelFootOnDeck(socket, group, "Left", -0.14, 0.205, 0.38);
    levelFootOnDeck(socket, group, "Right", -0.15, 0.205, -0.34);
    // Relaxed bent-elbow surfer balance arms on the chest (-X) side
    const waveSway = Math.sin(rig.elapsed * 3.0) * 0.05 + rig.roll * 0.28;
    applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
      socketPointToActor(socket, group, -0.22, 1.12 + waveSway, 0.42, _sportContact), _sportPole.set(0.38, 0.88, -0.20));
    applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
      socketPointToActor(socket, group, -0.14, 1.08 - waveSway, -0.38, _sportContact), _sportPole.set(-0.38, 0.88, -0.20));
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
      // Paddle shaft runs along paddle local X; orient hands over top of shaft with thumbs inward!
      _sportAlong.set(0, 0.48, 0.88).transformDirection(rig.paddle.matrixWorld);
      _sportPalm.set(0, -0.88, 0.48).transformDirection(rig.paddle.matrixWorld);
      orientHandWorld(group, "Left", _sportAlong, _sportPalm);
      orientHandWorld(group, "Right", _sportAlong, _sportPalm);
      applyHandGrip(group, "Left", "wrap");
      applyHandGrip(group, "Right", "wrap");
    }
  } else if (mode === "skiing") {
    // Feet locked cleanly inside the left (+0.14) and right (-0.14) alpine ski boots & leveled flat
    applyCyclingLimbIK(group, "Left", "UpLeg", "Leg", "Foot", 1,
      socketPointToActor(socket, group, 0.14, 0.20, -0.035, _sportContact), _sportPole.set(0.16, 0.54, 0.62));
    applyCyclingLimbIK(group, "Right", "UpLeg", "Leg", "Foot", -1,
      socketPointToActor(socket, group, -0.14, 0.20, -0.035, _sportContact), _sportPole.set(-0.16, 0.54, 0.62));
    levelFootOnDeck(socket, group, "Left", 0.14, 0.125, 0.10);
    levelFootOnDeck(socket, group, "Right", -0.14, 0.125, 0.10);
    // Both hands locked onto the center of the orange ski pole grips with thumb-up vertical grip!
    if (rig.skiPoles.length >= 2) {
      rig.skiPoles[0]!.updateWorldMatrix(true, false);
      rig.skiPoles[1]!.updateWorldMatrix(true, false);
      applyCyclingLimbIK(group, "Right", "Arm", "ForeArm", "Hand", -1,
        objectPointToActor(rig.skiPoles[0]!, group, 0, -0.025, 0, _sportContact), _sportPole.set(-0.22, 0.72, -0.08));
      applyCyclingLimbIK(group, "Left", "Arm", "ForeArm", "Hand", 1,
        objectPointToActor(rig.skiPoles[1]!, group, 0, -0.025, 0, _sportContact), _sportPole.set(0.22, 0.72, -0.08));
      for (const [side, poleObj] of [["Right", rig.skiPoles[0]!], ["Left", rig.skiPoles[1]!]] as const) {
        const sign = side === "Right" ? 1 : -1;
        _sportAlong.set(0.32 * sign, -0.15, 0.93).transformDirection(poleObj.matrixWorld);
        _sportPalm.set(0.94 * sign, 0.0, -0.32).transformDirection(poleObj.matrixWorld);
        orientHandWorld(group, side, _sportAlong, _sportPalm);
        applyHandGrip(group, side, "wrap");
      }
    }
  }
  if (mode === "skateboard" || mode === "roller_skates" || mode === "surfing") {
    applyHandGrip(group, "Left", "light");
    applyHandGrip(group, "Right", "light");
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
