import * as THREE from "three";
import { metroStationLabel, railServiceCopy, type MetroGrade, type RailService } from "../data/metroAccess";
import type { PhysicsWorld } from "../physics";
import type { CharacterRig, Vec3Like } from "./character";
import { loadRailAsset, instantiateRailAsset } from "../render/railAssets";
import { getRailLineStyle } from "../data/gbaTransitLivery";
import { createMetroBoarding } from "./metroBoarding";

type Collider = ReturnType<PhysicsWorld["world"]["createCollider"]>;
export type MetroStationZone = "entry" | "stairs" | "hall" | "gate" | "platform";
export type MetroLiftFloor = "street" | "hall" | "platform";
export const METRO_LIFT_LABELS: Record<MetroLiftFloor, string> = { street: "街面出入口", hall: "站厅", platform: "站台" };
export const METRO_STAFF = {
  security: { name: "安检员", line: "从站厅闸机进入付费区，沿通道前往站台。" },
  cashier: { name: "票务员", line: "可在站台选目的站并查看票价。登车发车后扣费，离站可取消候车。" },
  cleaner: { name: "保洁员", line: "请留在黄色安全线内，车门打开后先下后上。" },
} as const;

const ENTRY = 14.6;
const GATE = -3.24;

export function buildMetroStationInterior(
  group: THREE.Group, physics: PhysicsWorld, origin: Vec3Like, station: string, grade: MetroGrade, colliders: Collider[], rig?: CharacterRig,
  streetPlatform = false, service: RailService = "metro", metroLine?: string, plaza = false,
) {
  const copy = railServiceCopy(service);
  const direction = grade === "underground" ? -1 : grade === "elevated" ? 1 : 0;
  const hallY = direction * 3.35;
  const platformY = streetPlatform ? 0 : direction ? direction * 6.35 : 1.08;
  const makeStationTex = (w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, rep?: [number, number]) => {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    draw(ctx);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    if (rep) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
    return t;
  };
  const terrazzoMap = makeStationTex(256, 256, (ctx) => {
    ctx.fillStyle = "#cfd8dc";
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "rgba(15,23,42,0.09)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 256; i += 64) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
    }
    for (let i = 0; i < 360; i++) {
      const rx = ((Math.sin(i * 19.3) * 43758.5) % 1 + 1) % 1 * 256;
      const ry = ((Math.sin(i * 71.7) * 43758.5) % 1 + 1) % 1 * 256;
      ctx.fillStyle = i % 2 ? "rgba(255,255,255,0.45)" : "rgba(30,41,59,0.14)";
      ctx.fillRect(rx, ry, 2.4, 2.4);
    }
  }, [6, 6]);
  const tvmScreenMap = makeStationTex(256, 192, (ctx) => {
    ctx.fillStyle = "#0b2538";
    ctx.fillRect(0, 0, 256, 192);
    ctx.fillStyle = "#0ea5a4";
    ctx.fillRect(0, 0, 256, 36);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 20px system-ui";
    ctx.fillText("自助购票 · TICKETS", 18, 25);
    for (let r = 0; r < 2; r++) {
      for (let col = 0; col < 3; col++) {
        ctx.fillStyle = r === 0 ? "#0284c7" : "#0f766e";
        ctx.fillRect(16 + col * 76, 52 + r * 58, 66, 44);
        ctx.fillStyle = "#e0f2fe";
        ctx.font = "700 18px system-ui";
        ctx.fillText(`¥${2 + r * 3 + col * 2}`, 32 + col * 76, 80 + r * 58);
      }
    }
  });
  const psdRouteMap = makeStationTex(1024, 96, (ctx) => {
    ctx.fillStyle = "#08202c";
    ctx.fillRect(0, 0, 1024, 96);
    ctx.fillStyle = service === "intercity" ? "#2563eb" : "#10b981";
    ctx.fillRect(0, 0, 1024, 12);
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(80, 46); ctx.lineTo(944, 46); ctx.stroke();
    for (let i = 0; i < 7; i++) {
      const sx = 80 + i * 144;
      ctx.fillStyle = i === 3 ? "#facc15" : "#e0f2fe";
      ctx.beginPath(); ctx.arc(sx, 46, i === 3 ? 11 : 7, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 24px system-ui";
    ctx.textAlign = "center";
    ctx.fillText(`${metroStationLabel(station)}  ·  下一班列车 约 2 分钟到达  ·  NEXT TRAIN 2 MIN`, 512, 82);
  });

  const painted = new THREE.MeshStandardMaterial({ color: 0xe6eef0, roughness: 0.44, metalness: 0.14, side: THREE.DoubleSide });
  const trim = new THREE.MeshStandardMaterial({ color: service === "intercity" ? 0x1e3a8a : 0x0f766e, roughness: 0.36, metalness: 0.35 });
  const stone = new THREE.MeshStandardMaterial({ color: 0xd8e1e4, map: terrazzoMap, roughness: 0.28, metalness: 0.08 });
  const titanium = new THREE.MeshStandardMaterial({ color: 0xb8c7ce, roughness: 0.24, metalness: 0.78 });
  const tread = new THREE.MeshStandardMaterial({ color: 0x26353d, roughness: 0.68, metalness: 0.35 });
  const safety = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.48 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xbbe6f7, transparent: true, opacity: 0.42, roughness: 0.10, metalness: 0.15, clearcoat: 0.9, depthWrite: false });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: grade === "elevated" ? 0xe0f2fe : 0xcffafe, emissiveIntensity: 1.5, roughness: 0.15 });
  const accentGlow = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.3, roughness: 0.2 });
  const marker = new THREE.MeshPhysicalMaterial({ color: 0xf43f5e, emissive: 0xe11d48, emissiveIntensity: 0.65, transparent: true, opacity: 0.78, roughness: 0.12, clearcoat: 0.8 });
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const items = new Map<THREE.Material, THREE.Matrix4[]>();
  const concourseItems = new Map<THREE.Material, THREE.Matrix4[]>();
  let buildingConcourse = false;
  let disposed = false;
  let concourseAsset: ReturnType<typeof instantiateRailAsset> | undefined;
  const setup = new THREE.Object3D();
  const escalators: { treads: THREE.InstancedMesh; front: number; back: number; top: number; bottom: number; x: number; direction: number }[] = [];

  function panel(x: number, y: number, z: number, w: number, h: number, d: number,
    material: THREE.Material = painted, solid = false, tilt = 0) {
    setup.position.set(x, y, z);
    setup.rotation.set(tilt, 0, 0);
    setup.scale.set(w, h, d);
    setup.updateMatrix();
    const batches = buildingConcourse ? concourseItems : items;
    const list = batches.get(material) ?? [];
    list.push(setup.matrix.clone());
    batches.set(material, list);
    if (solid) {
      const collider = physics.world.createCollider(physics.rapier.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
        .setTranslation(origin.x + x, origin.y + y, origin.z + z));
      physics.markBuildingCollider(collider);
      colliders.push(collider);
    }
  }

  const hasConcourse = grade === "underground" && !streetPlatform;
  // One continuous camera surface below the lights. The stepped visual
  // ceiling would otherwise let the chase camera clip through on ascent.
  function cameraCeiling(y: number, z: number, width: number, length: number, tilt = 0) {
    const sensor = physics.world.createCollider(physics.rapier.ColliderDesc.cuboid(width / 2, .14, length / 2)
      .setTranslation(origin.x, origin.y + y, origin.z + z)
      .setRotation({ x: Math.sin(tilt / 2), y: 0, z: 0, w: Math.cos(tilt / 2) })
      .setSensor(true));
    physics.markCameraOccluder(sensor);
    colliders.push(sensor);
  }
  function floor(w: number, back: number, front: number, y: number, concourse = false) {
    const mid = (front + back) / 2, d = front - back;
    panel(0, y - 0.12, mid, w, 0.24, d, stone, true);
    for (const side of [-1, 1]) {
      const wall = grade === "elevated" || streetPlatform ? glass : painted;
      if (concourse && side === 1) {
        for (const [lo, hi] of [[back, -0.9], [1.9, front]]) {
          panel(w / 2 + 0.09, y + 1.62, (lo! + hi!) / 2, 0.18, 3.24, hi! - lo!, wall, true);
          panel(w / 2 - 0.015, y + 0.20, (lo! + hi!) / 2, 0.11, 0.40, hi! - lo!, trim);
        }
        panel(w / 2 + 0.09, y + 3.02, 0.5, 0.18, 0.44, 2.8, wall, true);
      } else {
        panel(side * (w / 2 + 0.09), y + 1.62, mid, 0.18, 3.24, d, wall, true);
        panel(side * (w / 2 - 0.015), y + 0.20, mid, 0.11, 0.40, d, trim);
      }
      for (let z = back + 0.9; grade === "elevated" && z < front; z += 2.4) {
        panel(side * (w / 2 + 0.05), y + 1.6, z, 0.13, 3.2, 0.095, titanium);
      }
    }
    cameraCeiling(y + 3.18, mid, w + .3, d);
    panel(0, y + 3.31, mid, w + 0.3, 0.14, d, painted, true);
    // Dual recessed architectural LED light coves + suspended linear acoustic ceiling baffles
    for (const lx of [-w * 0.26, w * 0.26]) {
      panel(lx, y + 3.22, mid, 0.22, 0.05, Math.max(0.5, d - 0.6), lamp);
    }
    for (let bz = back + 0.9; bz < front - 0.5; bz += 1.6) {
      panel(0, y + 3.16, bz, w * 0.92, 0.12, 0.08, titanium);
    }
  }

  function flight(front: number, back: number, top: number, bottom: number, width: number) {
    const span = front - back;
    const offset = (width - 6) / 2;
    if (Math.abs(top - bottom) < 0.1) {
      floor(width, back, front, bottom);
      return;
    }
    // Collision follows the step nosings as a continuous ramp. Rendering
    // keeps individual rises and nosed treads, even when descending.
    const a = [-width / 2, top, front], b = [width / 2, top, front];
    const c = [-width / 2, bottom, back], d = [width / 2, bottom, back];
    const collider = physics.world.createCollider(physics.rapier.ColliderDesc.trimesh(
      Float32Array.from([...a, ...b, ...c, ...d]), Uint32Array.of(0, 1, 2, 1, 3, 2),
      physics.rapier.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED,
    ).setTranslation(origin.x, origin.y, origin.z).setFriction(0.82));
    physics.markWalkableSlope(collider);
    colliders.push(collider);

    const count = Math.ceil(Math.abs(top - bottom) / 0.158);
    for (let i = 0; i < count; i++) {
      const ratio = (i + 0.5) / count;
      const actual = THREE.MathUtils.lerp(top, bottom, ratio);
      const rise = Math.abs(top - bottom) / count;
      const z = front - span * ratio;
      panel(1.03, actual - rise / 2 - 0.065, z, width - 2.06, rise + 0.13, span / count + 0.002, stone);
      panel(1.03, actual - rise / 2 - 0.001, z + span / count * (top > bottom ? -0.43 : 0.43), width - 2.07, 0.014, 0.037, safety);
      if (!offset) panel(0, actual + 3.34, z, width + 0.3, 0.14 + rise, span / count + 0.002);
      if (!offset) panel(0, actual + 3.22, z, 0.46, 0.05 + rise, span / count + 0.002, lamp);
      for (const side of [-1, 1]) {
        panel(side * (width / 2 + 0.09), offset ? (actual + 1.15)/2 : actual + 1.5, z, 0.19, offset ? 1.5 - actual : 3.4, span / count + 0.002, painted, true);
      }
    }
    const tilt = Math.atan2(bottom - top, span);
    const railLength = Math.hypot(span, top - bottom);
    if (!offset) cameraCeiling((top + bottom) / 2 + 3.13, (front + back) / 2, width + .3, railLength, tilt);
    for (const x of [-width / 2 + 0.15, -1.97-offset, -0.94-offset, width / 2 - 0.25]) {
      for (const y of [0.70, 1.06]) {
        panel(x, (top + bottom) / 2 + y, (front + back) / 2, 0.075, 0.075, railLength, trim, false, tilt);
        panel(x, top + y, front + 0.18, 0.075, 0.075, 0.36, trim);
        panel(x, bottom + y, back - 0.18, 0.075, 0.075, 0.36, trim);
      }
      for (const t of [0.05, 0.22, 0.39, 0.56, 0.73, 0.90, 0.99]) {
        panel(x, THREE.MathUtils.lerp(top, bottom, t) + 0.52, front - span * t, 0.06, 1.04, 0.06, titanium, x === -0.94-offset || x === -1.97-offset);
      }
    }
    for (const [x, direction] of [[-2.39-offset, -1], [-1.45-offset, 1]] as const) {
      const treads = new THREE.InstancedMesh(cube, tread, count);
      treads.name = direction < 0 ? "进站自动扶梯" : "出站自动扶梯";
      treads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      treads.frustumCulled = false;
      group.add(treads);
      escalators.push({ treads, front, back, top, bottom, x, direction });
    }
  }

  function sign(text: string, x: number, y: number, z: number, width: number, reverse = false, yaw = 0) {
    if (typeof document === "undefined") return;
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 144;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const grad = ctx.createLinearGradient(0, 0, 1024, 0);
    grad.addColorStop(0, service === "intercity" ? "#0f172a" : "#0b3b3c");
    grad.addColorStop(1, service === "intercity" ? "#1e3a8a" : "#0f766e");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 144);
    ctx.fillStyle = service === "intercity" ? "#f59e0b" : "#2dd4bf";
    ctx.fillRect(0, 132, 1024, 12);
    ctx.fillStyle = "#f0fdfa";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "800 58px system-ui, sans-serif";
    ctx.fillText(text, 512, 68, 960);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, width * 144 / 1024), new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }));
    mesh.name = text;
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw + (reverse ? Math.PI : 0);
    group.add(mesh);
  }

  const entryWidth = plaza ? 10 : 6;
  if (plaza) {
    panel(0,-.12,14.6,entryWidth,.24,5.2,stone,true);
    for (const side of [-1,1]) {
      panel(side*5.09,.6,14.6,.18,1.2,5.2,glass,true);
      panel(side*5.09,1.22,14.6,.2,.08,5.2,titanium);
    }
    panel(0,.58,4.52,10,1.36,.20,painted,true);
    panel(0,.06,4.65,10,.12,.12,lamp);
    sign("B1  坪洲站 A口   ·   宝安大仟里 →",0,.56,4.65,6.1);
  } else floor(6, 12, 17.2, 0);
  flight(12, 4.5, 0, hallY, entryWidth);
  floor(14, -4, 4.5, hallY, hasConcourse);
  flight(-4, -11.5, hallY, platformY, 6);
  floor(14, -20, -11.5, platformY);
  // The street landing is finite. If the destination tile is still
  // loading or blocked, stop safely before walking off the last slab.
  const stop = physics.world.createCollider(physics.rapier.ColliderDesc.cuboid(entryWidth/2+.25,2,.12)
    .setTranslation(origin.x, origin.y+1.7, origin.z+17.16));
  colliders.push(stop);
  for (const side of [-1, 1]) panel(side * (entryWidth/2-.68), 1.5, 17.2, 1.56, 3, 0.13, painted, true);
  for (const side of [-1, 1]) {
    panel(side * (3.5+entryWidth/4), hallY + 1.58, 4.52, 7-entryWidth/2, 3.25, 0.17, painted, true);
    panel(side * 4.98, hallY + 1.58, -4, 4, 3.25, 0.17, painted, true);
    panel(side * 4.98, platformY + 1.58, -11.5, 4, 3.25, 0.17, painted, true);
    panel(side * 5.04, hallY + 0.54, GATE, 4.0, 1.08, 0.25, glass, true);
  }
  if (!plaza) sign(`${metroStationLabel(station)}  ${grade === "elevated" ? "上楼" : grade === "underground" ? "下楼" : ""}进站 ↓`, 0, 2.65, 12.5, 4.9);
  sign(streetPlatform ? "沿标线前往候车区 ↓" : copy.hallSign, 0, hallY + 2.56, -2.5, 5.6);
  panel(0, 2.58, 17.05, entryWidth, .53, .1, trim);
  sign("出站 ↑", 0, 2.54, 16.94, 2.94, true);
  sign(`${metroStationLabel(station)}  ${grade === "elevated" ? "高架站台" : grade === "surface" ? "地面站台" : "地下站台"}`, 0, platformY + 2.63, -19.045, 5.8);
  if (hasConcourse) {
    buildingConcourse = true;
    // A walkable retail passage branches off the unpaid hall. Shop bays
    // open onto the passage and share its floor elevation.
    panel(13.5, hallY - 0.12, 0.5, 13, 0.24, 7.2, stone, true);
    panel(13.5, hallY + 3.31, 0.5, 13, 0.14, 7.2, painted, true);
    panel(20.0, hallY + 1.62, 0.5, 0.18, 3.24, 7.2, painted, true);
    for (const x of [8.5, 11.5, 14.5, 17.5]) {
      panel(x, hallY + 3.20, 0.5, 0.20, 0.06, 6.8, lamp);
      panel(x, hallY + 0.012, 0.5, 0.08, 0.024, 2.5, trim);
    }
    const retailNames = ["便利店", "咖啡店", "面包店", "生活服务"];
    let shop = 0;
    for (const side of [-1, 1]) {
      const edge = 0.5 + side * 3.6;
      const back = edge + side * 2.8;
      panel(13.5, hallY - 0.12, edge + side * 1.4, 13, 0.24, 2.8, stone, true);
      panel(13.5, hallY + 3.31, edge + side * 1.4, 13, 0.14, 2.8, painted, true);
      panel(13.5, hallY + 1.62, back, 13, 3.24, 0.18, painted, true);
      for (const x of [7.1, 10.3, 13.5, 16.7, 19.9]) {
        panel(x, hallY + 1.62, edge, 0.22, 3.24, 0.22, titanium, true);
      }
      for (const x of [8.7, 15.1]) {
        panel(x, hallY + 1.62, edge, 2.95, 3.24, 0.12, glass, true);
        panel(x, hallY + 0.48, edge - side * 0.04, 2.9, 0.95, 0.15, trim);
      }
      for (const x of [11.9, 18.3]) {
        panel(x, hallY + 2.94, edge, 2.95, 0.60, 0.16, trim);
        sign(retailNames[shop++]!, x, hallY + 2.94, edge - side * 0.10, 2.1, side > 0);
        panel(x, hallY + 0.47, back - side * 0.42, 2.2, 0.94, 0.65, titanium, true);
      }
    }
    buildingConcourse = false;
    if (plaza) {
      panel(19.82,hallY+1.17,.5,.10,2.34,3.64,trim);
      for (const side of [-1,1]) {
        panel(19.73,hallY+1.15,.5+side*.87,.06,2.24,1.68,glass);
        panel(19.62,hallY+1.08,.5+side*.18,.08,.72,.05,titanium);
      }
      sign("E   宝安大仟里  B1",19.78,hallY+2.63,.5,3.6,false,-Math.PI/2);
    }
    sign(plaza ? "宝安大仟里  B1 →" : "地下商业通道  ·  SHOPPING", 6.90, hallY + 2.83, 0.5, 3.0, false, -Math.PI / 2);
  }
  panel(0, platformY + 0.014, -18.85, 13.8, 0.028, 0.34, safety);
  panel(0, platformY + 2.77, -19.16, 14.1, 0.95, 0.16, painted, true);
  // Full-width illuminated PSD dynamic route strip & next-train arrival bar above screen doors
  if (psdRouteMap) {
    const psdBar = new THREE.Mesh(
      new THREE.PlaneGeometry(13.2, 0.44),
      new THREE.MeshBasicMaterial({ map: psdRouteMap }),
    );
    psdBar.position.set(0, platformY + 2.48, -19.04);
    group.add(psdBar);
  }
  for (const side of [-1, 1]) {
    for (let n = 0; n < 5; n++) {
      const x = side * (0.89 + 1.22 * (n + 0.5));
      panel(x, platformY + 1.15, -19.16, 1.22, 2.3, 0.10, glass, true);
      panel(x - side * 0.61, platformY + 1.15, -19.09, 0.085, 2.3, 0.085, titanium);
    }
    for (const z of [-17.7, -16.7, -15.7]) panel(side * 1.25, platformY + 0.013, z, 0.73, 0.024, 0.15, trim);
  }
  const boarding = createMetroBoarding(group, physics, origin, platformY, colliders, rig, !streetPlatform, metroLine, station);
  const lifts: Partial<Record<MetroLiftFloor, Vec3Like>> = streetPlatform ? {} : {
    street: { x: plaza ? 4.1 : 2.06, y: 0, z: 14.2 },
    hall: { x: 5.65, y: hallY, z: 2.8 },
    platform: { x: 5.58, y: platformY, z: -13.0 },
  };
  for (const lift of Object.values(lifts)) {
    panel(lift.x, lift.y + 1.18, lift.z + 0.65, 1.5, 2.36, 0.13, titanium);
    panel(lift.x, lift.y + 1.18, lift.z + 0.57, 0.035, 2.34, 0.036, trim);
    panel(lift.x - 0.86, lift.y + 1.14, lift.z + 0.58, 0.13, 0.28, 0.08, trim);
    sign("直梯 ↕", lift.x, lift.y + 2.65, lift.z + 0.55, 1.35, true);
  }
  // The cabin is loaded with the active station, outside its public walkways.
  // Interior visuals can stay stable while the level indicator changes.
  const cabinX = 13;
  if (!streetPlatform) {
    panel(cabinX, -0.10, 0, 2.32, 0.20, 2.3, stone, true);
    panel(cabinX, 2.66, 0, 2.4, 0.12, 2.4, painted, true);
    panel(cabinX, 1.24, -1.16, 2.42, 2.48, 0.12, titanium, true);
    panel(cabinX, 1.24, 1.16, 2.42, 2.48, 0.12, titanium, true);
    for (const side of [-1, 1]) {
      panel(cabinX + side * 1.2, 1.24, 0, 0.12, 2.48, 2.32, painted, true);
      panel(cabinX + side * 1.09, 0.96, 0, 0.055, 0.055, 2.08, trim);
    }
    panel(cabinX, 2.56, 0, 1.46, 0.06, 0.9, lamp);
    sign("站内无障碍电梯", cabinX, 2.22, -1.08, 1.67);
    for (const x of plaza ? [-6.38,-5.34] : [-5.3, -4.16, -3.02]) {
      panel(x, hallY + 0.87, 1.3, 0.78, 1.78, 0.56, titanium, true);
      panel(x, hallY + 1.66, 1.3, 0.80, 0.14, 0.58, trim);
      if (tvmScreenMap) {
        const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.42), new THREE.MeshBasicMaterial({ map: tvmScreenMap }));
        scr.position.set(x, hallY + 1.28, 1.59);
        group.add(scr);
      } else {
        panel(x, hallY + 1.29, 1.60, 0.57, 0.37, 0.05, lamp);
      }
    }
  }
  for (const x of [-4.8, 4.8]) {
    panel(x, platformY + 0.46, -15.2, 2.8, 0.12, 0.58, titanium, true);
    panel(x, platformY + 0.77, -14.94, 2.8, 0.48, 0.08, trim, true);
    panel(x - 1.25, platformY + 0.24, -15.2, 0.12, 0.44, 0.46, titanium);
    panel(x + 1.25, platformY + 0.24, -15.2, 0.12, 0.44, 0.46, titanium);
  }
  for (const x of streetPlatform ? [] : [-2.65, -0.88, 0.88, 2.65]) {
    panel(x, hallY + 0.52, GATE, 0.38, 1.04, 0.92, titanium, true);
    panel(x, hallY + 1.05, GATE + 0.30, 0.24, 0.03, 0.24, accentGlow);
  }

  const barrier = new THREE.Group();
  barrier.name = copy.barrier;
  const gateColliders: Collider[] = [];
  for (const x of streetPlatform ? [] : [-1.77, 0, 1.77]) {
    const wing = new THREE.Mesh(cube, marker);
    wing.position.set(x, hallY + 0.74, GATE);
    wing.scale.set(1.42, 0.55, 0.12);
    barrier.add(wing);
    gateColliders.push(physics.world.createCollider(physics.rapier.ColliderDesc.cuboid(0.713, 0.60, 0.065)
      .setTranslation(origin.x + x, origin.y + hallY + 0.60, origin.z + GATE)));
  }
  colliders.push(...gateColliders);
  if (!streetPlatform) group.add(barrier);
  else marker.dispose();

  for (const [material, transforms] of items) {
    const batch = new THREE.InstancedMesh(cube, material, transforms.length);
    transforms.forEach((transform, index) => batch.setMatrixAt(index, transform));
    batch.instanceMatrix.needsUpdate = true;
    group.add(batch);
  }
  const concourseFallback = new THREE.Group();
  group.add(concourseFallback);
  for (const [material, transforms] of concourseItems) {
    const batch = new THREE.InstancedMesh(cube, material, transforms.length);
    transforms.forEach((transform, index) => batch.setMatrixAt(index, transform));
    batch.instanceMatrix.needsUpdate = true;
    concourseFallback.add(batch);
  }
  if (hasConcourse) void loadRailAsset("concourse").then((template) => {
    if (!template || disposed) return;
    concourseAsset = instantiateRailAsset(template, getRailLineStyle("sz", metroLine ?? "").color);
    group.add(concourseAsset.object);
    concourseFallback.visible = false;
  });
  const light = new THREE.HemisphereLight(0xe7fafe, 0x94a3b8, grade === "elevated" ? 1.55 : 1.25);
  group.add(light);
  const hallLight = new THREE.PointLight(0xe0f2fe, 2.2, 24, 1.3);
  hallLight.position.set(0, hallY + 2.8, 0.5);
  const platLight = new THREE.PointLight(0xe0f7ff, 2.4, 24, 1.3);
  platLight.position.set(0, platformY + 2.8, -15.5);
  group.add(hallLight, platLight);
  const staff = rig ? ([
    ["security", 3.45, hallY, -1.25], ["cashier", plaza ? -5.8 : -4.18, hallY, 0.56], ["cleaner", 4.66, platformY, -16.92],
  ] as const).filter(([id]) => !streetPlatform || id === "cleaner").map(([id, x, y, z]) => {
    const actor = rig.createActor({
      streetPedestrian: true,
      faceSeed: METRO_STAFF[id].name,
      shirt: id === "cleaner" ? 0x317b72 : 0x254955,
      pants: 0x0f172a,
      hairColor: 0x131419,
      skinTone: 0xe2b388,
    });
    actor.group.name = METRO_STAFF[id].name;
    actor.group.position.set(x, y, z);
    actor.setState("idle");
    actor.update(0.25);
    group.add(actor.group);
    const collider = physics.world.createCollider(physics.rapier.ColliderDesc.capsule(0.52, 0.24)
      .setTranslation(origin.x + x, origin.y + y + 0.82, origin.z + z));
    colliders.push(collider);
    return { id, actor, z, collider };
  }) : [];
  const at = (z: number, y: number) => ({ x: origin.x, y: origin.y + y, z: origin.z + z });
  let open = streetPlatform;
  let animationClock = 0;
  let lastTreads = -1;
  function animateTreads(dt: number) {
    animationClock += dt;
    const frame = Math.floor(animationClock * 24);
    if (frame === lastTreads) return;
    lastTreads = frame;
    for (const { id, actor, z, collider } of staff) {
      if (id === "cleaner") {
        actor.group.position.z = z + Math.sin(animationClock * 0.5) * 0.81;
        actor.setFacing(Math.cos(animationClock * 0.5) > 0 ? 0 : Math.PI);
        actor.setState(Math.abs(Math.cos(animationClock * 0.5)) > 0.36 ? "walk" : "idle");
        collider.setTranslation({ x: origin.x + actor.group.position.x,
          y: origin.y + actor.group.position.y + 0.82, z: origin.z + actor.group.position.z });
      }
      actor.update(1 / 24);
    }
    for (const { treads, front, back, top, bottom, x, direction } of escalators) {
      const count = treads.count;
      const drift = ((animationClock * 0.9 / (front - back) * -direction) % 1 + 1) % 1;
      for (let i = 0; i < count; i++) {
        const t = (i / count + drift) % 1;
        setup.position.set(x, THREE.MathUtils.lerp(top, bottom, t) - 0.06, THREE.MathUtils.lerp(front, back, t));
        setup.rotation.set(0, 0, 0);
        setup.scale.set(0.87, 0.12, (front - back) / count + 0.004);
        setup.updateMatrix();
        treads.setMatrixAt(i, setup.matrix);
      }
      treads.instanceMatrix.needsUpdate = true;
    }
  }
  animateTreads(0);
  return {
    entry: at(ENTRY, 0),
    arrival: at(-15.2, platformY),
    mallDoor: plaza ? { x: origin.x + 18.55, y: origin.y + hallY, z: origin.z + .5 } : null,
    boarding,
    animateTreads,
    staffAt(position: Vec3Like) {
      return staff.find(({ actor }) => Math.hypot(position.x - origin.x - actor.group.position.x,
        position.z - origin.z - actor.group.position.z, position.y - origin.y - actor.group.position.y - 0.9) < 1.42)?.id ?? null;
    },
    dispose() {
      disposed = true;
      concourseAsset?.dispose();
      boarding.dispose();
      for (const { actor } of staff) { actor.group.removeFromParent(); actor.dispose(); }
    },
    liftCabin: streetPlatform ? null : { x: origin.x + cabinX, y: origin.y, z: origin.z + 0.24 },
    liftAt(position: Vec3Like) {
      for (const [floor, local] of Object.entries(lifts)) {
        if (Math.hypot(position.x - origin.x - local.x, position.z - origin.z - local.z) < 1.2) return floor as MetroLiftFloor;
      }
      return null;
    },
    liftExit(floor: MetroLiftFloor) {
      const local = lifts[floor];
      if (!local) return null;
      return { x: origin.x + local.x - 0.1, y: origin.y + local.y, z: origin.z + local.z - 0.68 };
    },
    alignEscalator(position: Vec3Like, forward: number) {
      const x = position.x - origin.x, z = position.z - origin.z;
      // Guide a straight approach between the balustrades before the
      // capsule touches a post. Never pull someone across a divider.
      const lane = escalators.find(item => item.direction * forward > .95 &&
        Math.abs(x - item.x) < .41 && z <= item.front + 1.15 && z >= item.back - 1.15);
      return lane ? THREE.MathUtils.clamp((lane.x - x) * 2.6, -.45, .45) : 0;
    },
    groundMotion(position: Vec3Like) {
      const x = position.x - origin.x, z = position.z - origin.z;
      const lane = escalators.find((item) => Math.abs(x - item.x) < 0.43 &&
        z <= item.front + 0.06 && z >= item.back - 0.06);
      return lane ? lane.direction * 0.9 : 0;
    },
    zone(position: Vec3Like): MetroStationZone {
      const z = position.z - origin.z;
      if (hasConcourse && position.x - origin.x > 7 && z > -7 && z < 8) return "hall";
      if (z > 13.65) return "entry";
      if (streetPlatform) return z <= -11.55 ? "platform" : "hall";
      if (z > 4.55 || (z < -3.9 && z > -11.55)) return "stairs";
      if (z <= -11.55) return "platform";
      return z < -1.15 ? "gate" : "hall";
    },
    openGate() {
      if (open) return false;
      open = true;
      barrier.visible = false;
      for (const collider of gateColliders) {
        const at = colliders.indexOf(collider);
        if (at >= 0) colliders.splice(at, 1);
        physics.world.removeCollider(collider, true);
      }
      return true;
    },
    get gateOpen() { return open; },
  };
}
