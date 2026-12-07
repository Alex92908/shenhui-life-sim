import * as THREE from "three";
import type { PhysicsWorld } from "../physics";
import type { CharacterRig, Vec3Like } from "./character";

export const AIRPORT_SERVICES = {
  ticket: { name: "自助购票机", x: -5.2, z: 6.65 },
  checkIn: { name: "值机柜台", x: 5.3, z: 3.95 },
  security: { name: "安检区", x: -1.4, z: 1.7 },
  dutyFree: { name: "免税店", x: -6.9, z: -2.7 },
  cafe: { name: "星巴克", x: 6.6, z: -2.8 },
  snacks: { name: "航站楼便利店", x: -6.7, z: -6.6 },
  seat: { name: "候机座位", x: 3.34, z: -5.45 },
  gate303: { name: "303 登机口", x: -3.15, z: -8.44 },
  gate304: { name: "304 登机口", x: 3.15, z: -8.44 },
} as const;

export type AirportService = keyof typeof AIRPORT_SERVICES;
export type AirportStage = "ticket" | "checkIn" | "security" | "boarding";
export type AirportGate = "gate303" | "gate304";
export const SIGHTSEEING_GATE: AirportGate = "gate303";
export type AirportBoardingStatus = { stage: "waiting" | "walk" | "aboard"; seconds: number };
export function nearestAirportService(x: number, z: number): AirportService | null {
  let best: AirportService | null = null;
  let distance = 1.4 ** 2;
  for (const id of Object.keys(AIRPORT_SERVICES) as AirportService[]) {
    const service = AIRPORT_SERVICES[id];
    const d = (service.x - x) ** 2 + (service.z - z) ** 2;
    if (d < distance) { distance = d; best = id; }
  }
  return best;
}

export function buildAirportServices({ room, physics, origin, colliders, securityOpen, rig }: {
  room: THREE.Group;
  physics: PhysicsWorld;
  origin: Vec3Like;
  colliders: ReturnType<PhysicsWorld["world"]["createCollider"]>[];
  securityOpen: boolean;
  rig?: CharacterRig;
}) {
  const group = new THREE.Group();
  group.name = "机场值机和安检设施";
  room.add(group);
  const metal = 0xb8c7ce, green = 0x155e49, dark = 0x1e293b, shell = 0xf1f5f9, aqua = 0x0c4a6e;
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const materials = new Map<number, THREE.MeshStandardMaterial>();
  const matOf = (color: number) => {
    let mat = materials.get(color);
    if (!mat) {
      const isMetal = color === metal;
      const isShell = color === shell;
      mat = new THREE.MeshStandardMaterial({
        color,
        roughness: isMetal ? 0.24 : isShell ? 0.28 : 0.46,
        metalness: isMetal ? 0.80 : isShell ? 0.08 : 0.22,
      });
      materials.set(color, mat);
    }
    return mat;
  };
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.36,
    roughness: 0.08,
    metalness: 0.15,
    clearcoat: 0.95,
    depthWrite: false,
  });
  const ledCyanMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.45,
    roughness: 0.18,
  });
  const ledWarmMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.25,
    roughness: 0.2,
  });
  const seatLeatherMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.50 });
  const carpetMat = new THREE.MeshStandardMaterial({ color: 0x172554, roughness: 0.88 });
  const shape = (color: number, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(cube, matOf(color));
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const addCustom = (mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, rz = 0) => {
    const mesh = new THREE.Mesh(cube, mat);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, 0, rz);
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const block = (w: number, h: number, d: number, x: number, y: number, z: number, tilt = 0) => {
    const descriptor = physics.rapier.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
      .setTranslation(origin.x + x, origin.y + y, origin.z + z);
    if (tilt) descriptor.setRotation({ x: Math.sin(tilt / 2), y: 0, z: 0, w: Math.cos(tilt / 2) });
    const collider = physics.world.createCollider(descriptor);
    colliders.push(collider);
    return collider;
  };
  const sign = (label: string, x: number, y: number, z: number, background = "#0b2a3d") => {
    if (typeof document === "undefined") return;
    const canvas = document.createElement("canvas");
    canvas.width = 640; canvas.height = 112;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const grad = ctx.createLinearGradient(0, 0, 640, 0);
    grad.addColorStop(0, background);
    grad.addColorStop(1, "#0f172a");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 640, 112);
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(0, 102, 640, 10);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 50px system-ui, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(label, 320, 52, 600);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.85, 0.50), new THREE.MeshBasicMaterial({ map, toneMapped: false, side: THREE.DoubleSide }));
    mesh.position.set(x, y, z);
    group.add(mesh);
  };

  for (const x of [-7.5, -6.35, -5.2, -4.05]) {
    shape(metal, 0.67, 1.67, 0.56, x, 0.835, 5.36);
    shape(dark, 0.53, 0.6, 0.07, x, 1.22, 5.659);
    shape(aqua, 0.4, 0.49, 0.021, x, 1.22, 5.705);
    shape(dark, 0.36, 0.1, 0.1, x, 0.75, 5.69);
    block(0.67, 1.67, 0.56, x, 0.835, 5.36);
  }
  sign("自助购票", -5.68, 2.62, 5.45);

  for (const x of [3.28, 5.3, 7.32]) {
    shape(aqua, 1.7, 1.12, 0.83, x, 0.56, 2.73);
    shape(shell, 1.8, 0.075, 0.94, x, 1.153, 2.73);
    shape(dark, 0.46, 0.32, 0.08, x + 0.34, 1.34, 2.65);
    block(1.7, 1.12, 0.83, x, 0.56, 2.73);
  }
  sign("值机柜台", 5.3, 2.68, 2.28);

  const securityMeshes: THREE.Mesh[] = [];
  const securityGates: ReturnType<PhysicsWorld["world"]["createCollider"]>[] = [];
  for (const x of [-4.2, -1.4, 1.4, 4.2]) {
    for (const side of [-1, 1]) {
      shape(metal, 0.22, 2.48, 0.36, x + side * 0.76, 1.24, 0.16);
      shape(dark, 0.32, 0.12, 0.52, x + side * 0.76, 1.02, 0.53);
      block(0.22, 2.48, 0.34, x + side * 0.76, 1.24, 0.16);
    }
    shape(metal, 1.74, 0.16, 0.36, x, 2.42, 0.16);
    addCustom(ledCyanMat, 1.56, 0.05, 0.38, x, 2.52, 0.16);
    // Translucent cyan security barrier wing
    const secWing = addCustom(glassMat, 1.32, 0.88, 0.05, x, 0.88, 0.16);
    securityMeshes.push(secWing);
    securityGates.push(block(1.32, 2.85, 0.09, x, 1.425, 0.16));
  }
  // X-ray baggage scanner conveyor tunnels flanking the checkpoint
  for (const xx of [-5.6, 5.6]) {
    shape(dark, 1.15, 0.92, 1.85, xx, 0.46, 0.16);
    shape(metal, 1.05, 0.58, 0.88, xx, 1.18, 0.16);
    addCustom(ledWarmMat, 0.85, 0.06, 0.90, xx, 1.48, 0.16);
  }
  for (const x of [-9.1, 9.1]) {
    shape(shell, 5.23, 1.36, 0.19, x, 0.68, 0.16);
    block(5.23, 2.8, 0.2, x, 1.4, 0.16);
  }
  for (const x of [-5.6, -2.8, 0, 2.8, 5.6]) {
    shape(shell, 1.27, 1.34, 0.20, x, 0.67, 0.16);
    block(1.27, 2.8, 0.2, x, 1.4, 0.16);
  }
  sign("安检 · SECURITY", 0, 3.15, 0.22);
  // A short queue near the checkpoint, leaving a clear centre aisle.
  for (const x of [-2.15, -0.65]) {
    for (const z of [1.4, 2.95, 4.5]) shape(metal, 0.08, 0.86, 0.08, x, 0.43, z);
    shape(dark, 0.065, 0.07, 3.1, x, 0.78, 2.95);
  }

  function shop(label: string, x: number, z: number, color: number) {
    shape(color, 3.45, 0.99, 0.76, x, 0.495, z - 1.03);
    shape(shell, 3.52, 0.065, 0.91, x, 1.02, z - 1.03);
    block(3.5, 1.07, 0.92, x, 0.535, z - 1.03);
    sign(label, x, 2.7, z - 1.19, color === green ? "#155541" : "#264250");
    for (let i = 0; i < 5; i++) {
      shape(i % 2 ? 0xdcae76 : shell, 0.2, 0.22, 0.16, x - 0.86 + i * 0.43, 1.16, z - 1.08);
    }
  }
  shop("免税店", -6.9, -2.7, dark);
  shop("星巴克", 6.6, -2.8, green);
  shop("便利店", -6.7, -6.6, aqua);
  sign("303", -3.15, 2.72, -9.61);
  sign("304", 3.15, 2.72, -9.61);
  const gatePanels = new Map<AirportGate, { door: THREE.Mesh; collider: ReturnType<typeof block> }>();
  for (const gate of ["gate303", "gate304"] as const) {
    const x = AIRPORT_SERVICES[gate].x;
    shape(aqua, 1.36, 0.91, 0.61, x - 1.06, 0.46, -9.2);
    block(1.36, 0.91, 0.61, x - 1.06, 0.46, -9.2);
    gatePanels.set(gate, {
      door: shape(aqua, 2.17, 2.44, 0.12, x, 1.22, -10.48),
      collider: block(2.17, 2.5, 0.12, x, 1.25, -10.48),
    });
  }
  const bridgeX = AIRPORT_SERVICES[SIGHTSEEING_GATE].x;
  sign("廊桥 · BOARDING BRIDGE", bridgeX, 2.52, -16.82);
  // === 1. Glass-Walled Accordion Boarding Jetbridge (z: -10.5 .. -17.2) ===
  {
    const bz = -13.85, bw = 2.18, bl = 6.78;
    addCustom(carpetMat, bw, 0.18, bl, bridgeX, -0.09, bz);
    block(bw, 0.18, bl, bridgeX, -0.09, bz);
    shape(shell, bw, 0.12, bl, bridgeX, 2.55, bz);
    addCustom(ledCyanMat, 0.16, 0.04, bl - 0.4, bridgeX, 2.47, bz);
    for (const side of [-1, 1]) {
      addCustom(glassMat, 0.06, 2.45, bl, bridgeX + side * (bw / 2), 1.25, bz);
      block(0.16, 2.5, bl, bridgeX + side * (bw / 2), 1.25, bz);
      shape(metal, 0.14, 0.72, bl, bridgeX + side * (bw / 2 - 0.04), 0.36, bz);
      for (let offset = -bl / 2 + 0.5; offset < bl / 2; offset += 1.35) {
        shape(metal, 0.12, 2.52, 0.10, bridgeX + side * (bw / 2), 1.25, bz + offset);
      }
    }
  }
  // === 2. Walk-In Curved Fuselage Airplane Cabin (z: -17.2 .. -23.6) ===
  {
    const cz = -20.42, cw = 3.66, cl = 6.37;
    addCustom(carpetMat, cw, 0.18, cl, bridgeX, -0.09, cz);
    block(cw, 0.18, cl, bridgeX, -0.09, cz);
    // Curved Boeing/C919 Sky Interior fuselage vault + blue mood LED coves
    const cabinHull = new THREE.Mesh(
      new THREE.CylinderGeometry(1.92, 1.92, cl, 24, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.34, metalness: 0.08, side: THREE.BackSide }),
    );
    cabinHull.rotation.x = Math.PI / 2;
    cabinHull.position.set(bridgeX, 1.35, cz);
    group.add(cabinHull);
    for (const side of [-1, 1]) {
      block(0.16, 2.5, cl, bridgeX + side * (cw / 2), 1.25, cz);
      // Curved overhead luggage bins + Sky Interior blue mood strips + floor escape LEDs
      addCustom(matOf(shell), 0.76, 0.42, cl - 0.2, bridgeX + side * 1.12, 2.38, cz, 0, side * 0.24);
      addCustom(ledCyanMat, 0.06, 0.04, cl - 0.3, bridgeX + side * 0.74, 2.56, cz);
      addCustom(ledCyanMat, 0.03, 0.015, cl - 0.3, bridgeX + side * 0.42, 0.01, cz);
      // Illuminated oval airplane windows
      for (let wz = -18.2; wz >= -22.6; wz -= 1.08) {
        const win = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 14), ledCyanMat);
        win.rotation.z = Math.PI / 2;
        win.scale.set(1.25, 1, 0.95);
        win.position.set(bridgeX + side * 1.76, 1.36, wz);
        group.add(win);
      }
      // Sculpted contoured leather airline seats with crisp white headrest covers & armrests
      for (const z of [-19.15, -20.66, -22.17]) {
        const sx = bridgeX + side * 1.24;
        addCustom(seatLeatherMat, 0.62, 0.14, 0.54, sx, 0.46, z);
        addCustom(seatLeatherMat, 0.62, 0.76, 0.11, sx, 0.88, z + 0.22, 0.14);
        shape(shell, 0.48, 0.22, 0.12, sx, 1.18, z + 0.20);
        shape(dark, 0.36, 0.42, 0.34, sx, 0.21, z);
        shape(dark, 0.06, 0.06, 0.42, sx - side * 0.34, 0.64, z + 0.02);
        block(0.65, 1.1, 0.62, sx, 0.55, z);
      }
    }
    shape(shell, 3.8, 2.6, 0.12, bridgeX, 1.30, -23.56);
    block(3.8, 2.5, 0.12, bridgeX, 1.25, -23.56);
    sign("✈ 湾区航空客舱 · 请按座号入座", bridgeX, 2.08, -23.42, "#0c4a6e");
    const cabinLight = new THREE.PointLight(0xbae6fd, 2.2, 12, 1.2);
    cabinLight.position.set(bridgeX, 2.3, cz);
    group.add(cabinLight);
  }
  for (const x of [-10.06, 10.06]) {
    const rise = 1.98, length = 5.4, width = 1.08;
    const tilt = Math.atan2(rise, length);
    for (let i = 0; i < 15; i++) {
      const step = (i + 1) * rise / 15;
      shape(i % 2 ? dark : metal, width, 0.14, length / 15 + 0.015, x, step - 0.07, -1.71 - i * length / 15);
    }
    for (const side of [-1, 1]) {
      const handrail = shape(metal, 0.09, 0.08, Math.hypot(rise, length), x + side * (width / 2 + 0.03), rise / 2 + 0.94, -4.24);
      handrail.rotation.x = tilt;
      block(0.08, 0.91, Math.hypot(rise, length), handrail.position.x, rise / 2 + 0.43, -4.24, tilt);
    }
    block(width, 0.18, Math.hypot(rise, length), x, rise / 2 - 0.064, -4.24, tilt);
    shape(shell, 1.81, 0.18, 2.8, x, rise - 0.08, -8.4);
    block(1.81, 0.18, 2.8, x, rise - 0.08, -8.4);
    shape(metal, 1.81, 1.02, 0.11, x, rise + 0.49, -9.8);
    block(1.81, 1.02, 0.11, x, rise + 0.49, -9.8);
  }

  function setSecurityOpen(open: boolean) {
    for (const mesh of securityMeshes) mesh.visible = !open;
    for (const gate of securityGates) gate.setEnabled(!open);
  }
  const animated = new Set(securityMeshes);
  for (const { door } of gatePanels.values()) animated.add(door);
  for (const mat of materials.values()) {
    const solid = group.children.filter((child): child is THREE.Mesh => child instanceof THREE.Mesh &&
      child.geometry === cube && child.material === mat && !animated.has(child));
    if (solid.length < 2) continue;
    const batch = new THREE.InstancedMesh(cube, mat, solid.length);
    batch.receiveShadow = true;
    solid.forEach((part, index) => {
      part.updateMatrix();
      batch.setMatrixAt(index, part.matrix);
      part.removeFromParent();
    });
    group.add(batch);
  }
  setSecurityOpen(securityOpen);
  let stage: AirportBoardingStatus["stage"] | null = null;
  let elapsed = 0;
  let animationStep = 0;
  const queue: ReturnType<CharacterRig["createActor"]>[] = [];
  const clearQueue = () => {
    for (const actor of queue) {
      actor.group.removeFromParent();
      actor.dispose();
    }
    queue.length = 0;
  };
  return {
    setSecurityOpen,
    beginBoarding() {
      if (stage) return false;
      stage = "waiting";
      elapsed = 0;
      if (rig) for (let i = 0; i < 3; i++) {
        const actor = rig.createActor({ faceSeed: `观光航班旅客 ${i + 1}` });
        actor.group.name = `登机队列 ${i + 1}`;
        actor.group.position.set(bridgeX + 0.52, 0, -9.1 + i * 1.02);
        actor.setFacing(Math.PI);
        actor.setState("idle");
        group.add(actor.group);
        queue.push(actor);
      }
      return true;
    },
    update(dt: number, player?: Vec3Like) {
      if (!stage || stage === "aboard") return;
      elapsed += dt;
      if (stage === "waiting" && elapsed >= 5) {
        stage = "walk";
        elapsed = 0;
        const gate = gatePanels.get(SIGHTSEEING_GATE)!;
        gate.door.visible = false;
        gate.collider.setEnabled(false);
      } else if (stage === "walk" && player && player.z - origin.z < -19.45 && Math.abs(player.x - origin.x - bridgeX) < 1.55) {
        stage = "aboard";
      }
      animationStep += dt;
      if (animationStep < 1 / 24) return;
      queue.forEach((actor, i) => {
        if (stage === "walk") {
          const progress = Math.max(0, elapsed - i * 1.15);
          actor.group.position.z = Math.max(-21.6 - i * 0.47, -9.1 + i * 1.02 - progress * 2.1);
          actor.setState(progress > 0 && actor.group.position.z > -21.6 - i * 0.47 ? "walk" : "idle");
        }
        actor.update(animationStep);
      });
      animationStep = 0;
    },
    boardingStatus(): AirportBoardingStatus | null {
      return stage ? { stage, seconds: stage === "waiting" ? Math.max(1, Math.ceil(5 - elapsed)) : 0 } : null;
    },
    resetBoarding() {
      stage = null;
      clearQueue();
      const gate = gatePanels.get(SIGHTSEEING_GATE)!;
      gate.door.visible = true;
      gate.collider.setEnabled(true);
    },
    dispose: clearQueue,
  };
}
