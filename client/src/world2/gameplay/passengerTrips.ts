import * as THREE from "three";
import type { SliceRoad } from "../cityData";
import { createGLTFLoader } from "./modelLoader";
import { createRemoteRideVisual } from "./vehicle";
import { createTransportAudio } from "../../sound";
import { createMetroRideScenes } from "../render/metroRideScenes";
import { createCityBus } from "./busBoarding";
import type { CharacterRig } from "./character";
import { makeCoastalFerry } from "./ferryVisual";

export type TripKind = "taxi" | "bus" | "metro" | "helicopter" | "plane" | "ferry";
export type TripStop = { x: number; z: number; name: string; altitude?: number };
type Point = [number, number];

export const TRIP_LABELS: Record<TripKind, string> = {
  taxi: "出租车", bus: "公交", metro: "地铁", helicopter: "直升机", plane: "客机", ferry: "客船",
};

export function taxiPath(roads: readonly SliceRoad[], from: TripStop, to: TripStop, headings?: { from: number; to: number }): Point[] {
  const nodes = new Map<string, { point: Point; edges: Map<string, number> }>();
  const key = ([x, z]: Point) => `${Math.round(x * 2)},${Math.round(z * 2)}`;
  const add = (p: Point) => {
    const id = key(p);
    if (!nodes.has(id)) nodes.set(id, { point: p, edges: new Map() });
    return id;
  };
  const distance = Math.hypot(to.x - from.x, to.z - from.z);
  if (distance > 2_000) return [];
  const west = Math.min(from.x, to.x) - 240, east = Math.max(from.x, to.x) + 240;
  const north = Math.min(from.z, to.z) - 240, south = Math.max(from.z, to.z) + 240;
  for (const road of roads) {
    if (road.bridge || (road.layer ?? 0) !== 0 || !/^(primary|secondary|tertiary|residential|unclassified|living_street|service)(?:_link)?$/.test(road.kind)) continue;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1]!, b = road.points[i]!;
      if (Math.max(a[0], b[0]) < west || Math.min(a[0], b[0]) > east || Math.max(a[1], b[1]) < north || Math.min(a[1], b[1]) > south) continue;
      const weight = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (weight < 0.1) continue;
      const length = Math.ceil(weight / 7);
      let previous = add(a);
      for (let j = 1; j <= length; j++) {
        const t = j / length;
        const next = add([THREE.MathUtils.lerp(a[0], b[0], t), THREE.MathUtils.lerp(a[1], b[1], t)]);
        if (road.oneway !== -1) nodes.get(previous)!.edges.set(next, weight / length);
        if (road.oneway !== 1) nodes.get(next)!.edges.set(previous, weight / length);
        previous = next;
      }
    }
  }
  const nearest = (stop: TripStop) => {
    let best = 65 ** 2;
    let result = "";
    for (const [id, { point: p, edges }] of nodes) {
      const d = (p[0] - stop.x) ** 2 + (p[1] - stop.z) ** 2;
      if (edges.size && d < best) { best = d; result = id; }
    }
    return result;
  };
  const start = nearest(from), goal = nearest(to);
  if (!start || !goal || start === goal) return [];
  const followsHeading = (a: Point, b: Point, yaw: number) => {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    return dx * Math.sin(yaw) + dz * Math.cos(yaw) > 0.35 * Math.hypot(dx, dz);
  };
  const frontier = [{ id: start, cost: 0, score: distance }];
  const costs = new Map<string, number>([[start, 0]]);
  const previous = new Map<string, string>();
  while (frontier.length) {
    frontier.sort((a, b) => b.score - a.score);
    const next = frontier.pop()!;
    if (next.cost !== costs.get(next.id)) continue;
    if (next.id === goal) {
      const route: Point[] = [];
      for (let id: string | undefined = goal; id; id = previous.get(id)) route.push(nodes.get(id)!.point);
      return route.reverse();
    }
    for (const [id, length] of nodes.get(next.id)!.edges) {
      const point = nodes.get(next.id)!.point, target = nodes.get(id)!.point;
      if (headings && ((next.id === start && !followsHeading(point, target, headings.from)) ||
          (id === goal && !followsHeading(point, target, headings.to)))) continue;
      const cost = next.cost + length;
      if (cost >= (costs.get(id) ?? Infinity)) continue;
      costs.set(id, cost);
      previous.set(id, next.id);
      const [nx, nz] = target;
      frontier.push({ id, cost, score: cost + Math.hypot(nx - to.x, nz - to.z) });
    }
  }
  return [];
}

function makeAirliner() {
  const plane = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, metalness: 0.22, roughness: 0.22, clearcoat: 0.88, clearcoatRoughness: 0.12 });
  const navy = new THREE.MeshPhysicalMaterial({ color: 0x0c4a6e, metalness: 0.32, roughness: 0.26, clearcoat: 0.8 });
  const crimson = new THREE.MeshPhysicalMaterial({ color: 0xdc2626, metalness: 0.25, roughness: 0.28, clearcoat: 0.75 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xdbe4ea, metalness: 0.88, roughness: 0.18 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0f293d, roughness: 0.12, metalness: 0.35, clearcoat: 1.0 });
  const cabinGlow = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, emissive: 0xbae6fd, emissiveIntensity: 0.9, roughness: 0.2 });
  const redLed = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const greenLed = new THREE.MeshBasicMaterial({ color: 0x22c55e });

  // Streamlined cylindrical fuselage + tapered radome nose + tail cone
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(1.88, 1.88, 25.5, 24), paint);
  tube.rotation.x = Math.PI / 2;
  plane.add(tube);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1.88, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), paint);
  nose.rotation.x = Math.PI / 2;
  nose.scale.set(1, 2.35, 0.96);
  nose.position.set(0, -0.04, 12.75);
  plane.add(nose);
  const tailCone = new THREE.Mesh(new THREE.ConeGeometry(1.88, 6.2, 24), paint);
  tailCone.rotation.x = -Math.PI / 2;
  tailCone.position.set(0, 0.12, -15.8);
  plane.add(tailCone);
  // Belly navy fairing + cheatline stripe
  const bellyStripe = new THREE.Mesh(new THREE.CylinderGeometry(1.90, 1.90, 24.8, 24, 1, true, Math.PI * 0.72, Math.PI * 0.56), navy);
  bellyStripe.rotation.x = Math.PI / 2;
  plane.add(bellyStripe);

  const wing = (points: [number, number][], material: THREE.Material, y: number, depth = 0.22) => {
    const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
    const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.04, bevelSegments: 2 }), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = y;
    plane.add(mesh);
    return mesh;
  };
  wing([[-16.2, -5.8], [-16.2, -7.1], [-2.0, -3.1], [2.0, -3.1], [16.2, -7.1], [16.2, -5.8], [2.2, 4.2], [-2.2, 4.2]], paint, -0.58, 0.24);
  wing([[-5.6, -14.2], [-5.6, -15.2], [5.6, -15.2], [5.6, -14.2], [1.6, -10.5], [-1.6, -10.5]], paint, 0.58, 0.16);
  // Upturned blended winglets + wingtip nav LEDs
  for (const side of [-1, 1]) {
    const wl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.85, 1.15), crimson);
    wl.position.set(side * 16.35, 0.22, -6.45);
    wl.rotation.z = side * -0.26;
    plane.add(wl);
    const nav = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), side < 0 ? redLed : greenLed);
    nav.position.set(side * 16.5, 0.95, -6.5);
    plane.add(nav);
  }
  // Vertical stabilizer tail fin with crimson/navy livery
  const tail = wing([[0, 0], [5.2, 2.9], [5.2, 4.5], [0, 5.8]], navy, 1.05, 0.22);
  tail.rotation.set(Math.PI / 2, Math.PI / 2, 0);
  tail.position.z = -10.2;
  const tailAccent = wing([[0.4, 0.6], [4.8, 3.0], [4.8, 3.8], [0.4, 4.4]], crimson, 1.05, 0.26);
  tailAccent.rotation.set(Math.PI / 2, Math.PI / 2, 0);
  tailAccent.position.z = -10.2;

  // Cockpit wrap-around windshield
  const windshield = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), glass);
  windshield.scale.set(1.42, 0.48, 0.78);
  windshield.position.set(0, 0.88, 14.35);
  plane.add(windshield);

  // Twin high-bypass turbofan engines with chrome intake lips & spinning dark fan cones
  const engineGeo = new THREE.CylinderGeometry(0.92, 0.84, 2.8, 20);
  const lipGeo = new THREE.TorusGeometry(0.90, 0.09, 10, 22);
  const fanGeo = new THREE.ConeGeometry(0.76, 0.55, 16);
  const windowGeo = new THREE.SphereGeometry(1, 10, 8);
  const windows = new THREE.InstancedMesh(windowGeo, cabinGlow, 44);
  const transform = new THREE.Object3D();
  let index = 0;
  for (const side of [-1, 1]) {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.85, 2.2), paint);
    pylon.position.set(side * 5.1, -1.02, 0.4);
    const engine = new THREE.Mesh(engineGeo, paint);
    engine.rotation.x = Math.PI / 2;
    engine.position.set(side * 5.1, -1.62, 0.6);
    const lip = new THREE.Mesh(lipGeo, chrome);
    lip.position.set(side * 5.1, -1.62, 2.0);
    const fan = new THREE.Mesh(fanGeo, glass);
    fan.rotation.x = Math.PI / 2;
    fan.position.set(side * 5.1, -1.62, 1.72);
    plane.add(pylon, engine, lip, fan);
    for (let j = 0; j < 22; j++) {
      transform.position.set(side * 1.84, 0.42, -10.6 + j * 1.0);
      transform.scale.set(0.06, 0.21, 0.15);
      transform.updateMatrix();
      windows.setMatrixAt(index++, transform.matrix);
    }
  }
  plane.add(windows);

  const rubber = new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.88 });
  const tire = new THREE.CylinderGeometry(0.42, 0.42, 0.26, 16);
  const strut = new THREE.CylinderGeometry(0.09, 0.11, 1.25, 10);
  for (const [x, z] of [[-2.1, -1.15], [2.1, -1.15], [0, 10.4]]) {
    const leg = new THREE.Mesh(strut, chrome);
    leg.position.set(x!, -1.94, z!);
    plane.add(leg);
    for (const side of [-1, 1]) {
      const wheel = new THREE.Mesh(tire, rubber);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x! + side * 0.22, -2.54, z!);
      plane.add(wheel);
    }
  }
  const rig = new THREE.Group();
  plane.position.y = 2.95;
  rig.add(plane);
  return rig;
}

function createPlaneCabinScene(trainRoot: THREE.Group, rig?: CharacterRig) {
  const cabin = new THREE.Group();
  cabin.name = "客机客舱内景";
  cabin.visible = false;
  trainRoot.add(cabin);

  const disposables: Array<{ dispose(): void }> = [];
  const tGeo = <T extends THREE.BufferGeometry>(g: T): T => { disposables.push(g); return g; };
  const tMat = <T extends THREE.Material>(m: T): T => { disposables.push(m); return m; };

  const box = tGeo(new THREE.BoxGeometry(1, 1, 1));
  const shellWall = tMat(new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.36, metalness: 0.08, side: THREE.BackSide }));
  const panelMat = tMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.42, metalness: 0.12 }));
  const carpetMat = tMat(new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.88 }));
  const seatLeather = tMat(new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.52 }));
  const headrestMat = tMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 }));
  const darkTrim = tMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.4 }));
  const moodBlue = tMat(new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 1.5, roughness: 0.2 }));
  const windowSky = tMat(new THREE.MeshStandardMaterial({ color: 0xbae6fd, emissive: 0x7dd3fc, emissiveIntensity: 1.15, roughness: 0.1 }));

  // Curved fuselage interior cylinder
  const hull = new THREE.Mesh(tGeo(new THREE.CylinderGeometry(1.78, 1.78, 14.4, 24, 1, true)), shellWall);
  hull.rotation.x = Math.PI / 2;
  hull.position.set(0, 1.95, 0);
  cabin.add(hull);

  const add = (mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, rx = 0, rz = 0) => {
    const m = new THREE.Mesh(box, mat);
    m.position.set(x, y, z);
    m.scale.set(w, h, d);
    m.rotation.set(rx, 0, rz);
    cabin.add(m);
    return m;
  };
  // Floor & illuminated escape-path aisle strips
  add(carpetMat, 0, 0.82, 0, 2.95, 0.12, 14.4);
  for (const side of [-1, 1]) {
    add(moodBlue, side * 0.34, 0.89, 0, 0.03, 0.015, 13.8);
    // Curved overhead luggage bins + Boeing Sky Interior blue cove LED
    add(panelMat, side * 0.98, 2.86, 0, 0.78, 0.46, 13.8, 0, side * 0.24);
    add(moodBlue, side * 0.62, 3.06, 0, 0.06, 0.04, 13.8);
    // Illuminated oval cabin windows along both fuselage walls
    for (let wz = -5.4; wz <= 5.4; wz += 1.08) {
      const win = new THREE.Mesh(tGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 14)), windowSky);
      win.rotation.z = Math.PI / 2;
      win.scale.set(1.25, 1, 0.95);
      win.position.set(side * 1.66, 1.88, wz);
      cabin.add(win);
    }
    // 2+2 Sculpted Leather Airline Seats with headrests & folding tray tables
    for (let sz = -5.0; sz <= 4.8; sz += 1.22) {
      for (const sx of [side * 0.64, side * 1.16]) {
        add(seatLeather, sx, 1.22, sz, 0.44, 0.13, 0.48);
        add(seatLeather, sx, 1.64, sz - 0.20, 0.44, 0.76, 0.11, -0.14);
        add(headrestMat, sx, 1.94, sz - 0.23, 0.36, 0.20, 0.12);
        add(darkTrim, sx, 1.02, sz, 0.28, 0.28, 0.30);
      }
      add(darkTrim, side * 0.90, 1.38, sz - 0.04, 0.06, 0.06, 0.40);
    }
  }
  // Forward galley bulkhead + illuminated "系好安全带 · FASTEN SEAT BELT" LCD sign
  add(panelMat, 0, 2.0, 7.1, 3.2, 2.4, 0.14);
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = 512; c.height = 128;
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#0b192c";
      ctx.fillRect(0, 0, 512, 128);
      ctx.fillStyle = "#38bdf8";
      ctx.font = "800 32px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("✈ 湾区航空 · 巡航高度 9,800m", 256, 48);
      ctx.fillStyle = "#facc15";
      ctx.font = "700 24px system-ui, sans-serif";
      ctx.fillText("系好安全带 · FASTEN SEAT BELT", 256, 94);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      disposables.push(tex);
      const signMat = tMat(new THREE.MeshBasicMaterial({ map: tex }));
      add(signMat, 0, 2.68, 6.98, 1.65, 0.38, 0.04);
    }
  }
  const lightA = new THREE.PointLight(0xe0f2fe, 2.6, 12, 1.2);
  lightA.position.set(0, 2.9, -2.5);
  const lightB = new THREE.PointLight(0xbae6fd, 2.4, 12, 1.2);
  lightB.position.set(0, 2.9, 2.8);
  cabin.add(lightA, lightB);

  const attendant = rig?.createActor({ faceSeed: "湾区航空乘务长", shirt: 0x0c4a6e });
  let clock = 0;
  if (attendant) {
    attendant.group.name = "客机乘务长";
    attendant.setState("walk");
    cabin.add(attendant.group);
  }
  const offset = new THREE.Vector3();
  return {
    setVisible(v: boolean) { cabin.visible = v; },
    update(view: THREE.Vector3, target: THREE.Vector3, dt: number) {
      cabin.visible = true;
      clock += dt;
      if (attendant) {
        const cyc = clock % 12;
        attendant.group.position.set(0, 0.88, cyc < 6 ? -1.8 + cyc * 0.9 : 3.6 - (cyc - 6) * 0.9);
        attendant.setFacing(cyc < 6 ? 0 : Math.PI);
        attendant.update(dt);
      }
      trainRoot.updateMatrixWorld(true);
      view.copy(trainRoot.localToWorld(offset.set(0.14, 2.15, -5.8)));
      target.copy(trainRoot.localToWorld(offset.set(-0.08, 1.88, 5.5)));
    },
    dispose() {
      if (attendant) { attendant.group.removeFromParent(); attendant.dispose(); }
      cabin.removeFromParent();
      for (const d of disposables) d.dispose();
    },
  };
}

function makeMetroTrain(isHsr = false) {
  const train = new THREE.Group();
  const shell = new THREE.MeshPhysicalMaterial({ color: 0xf1f5f9, metalness: 0.25, roughness: 0.20, clearcoat: 0.92, clearcoatRoughness: 0.1 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.45, roughness: 0.42 });
  const windowGlass = new THREE.MeshPhysicalMaterial({ color: 0x0f2537, roughness: 0.10, metalness: 0.35, clearcoat: 1.0 });
  const cabinLit = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, emissive: isHsr ? 0xfef3c7 : 0xbae6fd, emissiveIntensity: 0.45, roughness: 0.18 });
  const trim = new THREE.MeshPhysicalMaterial({ color: isHsr ? 0xdc2626 : 0x0f766e, metalness: 0.35, roughness: 0.26, clearcoat: 0.8 });
  const goldAccent = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.75, roughness: 0.22 });
  const black = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.58, metalness: 0.45 });
  const headlamp = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfef08a, emissiveIntensity: 2.2, roughness: 0.1 });
  const taillamp = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.8, roughness: 0.2 });

  const profile = new THREE.Shape([
    [-1.28, 0.52], [-1.50, 0.98], [-1.50, 2.86], [-1.16, 3.28], [1.16, 3.28],
    [1.50, 2.86], [1.50, 0.98], [1.28, 0.52],
  ].map(([x, y]) => new THREE.Vector2(x, y)));
  const carGeo = new THREE.ExtrudeGeometry(profile, { depth: 15.0, bevelEnabled: true, bevelSize: 0.09, bevelThickness: 0.12, bevelSegments: 2 });
  const box = new THREE.BoxGeometry(1, 1, 1);
  const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.20, 16);

  const buildCar = (zOffset: number, endMode: "front" | "mid" | "rear") => {
    const car = new THREE.Group();
    car.position.z = zOffset;
    const carbody = new THREE.Mesh(carGeo, shell);
    carbody.position.z = -7.5;
    car.add(carbody);

    const add = (material: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) => {
      const mesh = new THREE.Mesh(box, material);
      mesh.position.set(x, y, z);
      mesh.scale.set(w, h, d);
      car.add(mesh);
      return mesh;
    };
    // Roof HVAC pods + pantograph on center car
    add(roofMat, 0, 3.42, -3.2, 1.65, 0.22, 3.4);
    add(roofMat, 0, 3.42, 3.2, 1.65, 0.22, 3.4);
    if (endMode === "mid") {
      add(black, 0, 3.68, 0, 1.15, 0.08, 1.4);
      add(goldAccent, 0, 3.92, 0, 1.35, 0.06, 0.14);
    }
    for (const side of [-1, 1]) {
      // Livery waist stripe + gold pinstripe for Fuxing HSR
      add(trim, side * 1.57, 1.34, 0, 0.036, 0.22, 14.8);
      if (isHsr) add(goldAccent, side * 1.575, 1.50, 0, 0.032, 0.06, 14.8);
      // Recessed sliding doors + illuminated panoramic windows
      for (const z of [-5.8, -1.95, 1.95, 5.8]) {
        add(black, side * 1.565, 1.90, z, 0.035, 2.02, 1.48);
        for (const leaf of [-1, 1]) {
          add(shell, side * 1.588, 1.90, z + leaf * 0.365, 0.03, 1.94, 0.70);
          add(cabinLit, side * 1.608, 2.26, z + leaf * 0.365, 0.022, 0.82, 0.52);
        }
      }
      for (const z of [-3.9, 0, 3.9]) {
        add(windowGlass, side * 1.572, 2.26, z, 0.034, 0.96, 2.08);
        add(cabinLit, side * 1.586, 2.26, z, 0.022, 0.84, 1.92);
      }
      // Bogie frame & steel wheels
      for (const bz of [-5.2, 5.2]) {
        add(black, side * 0.92, 0.44, bz, 0.24, 0.32, 2.1);
      }
      for (const z of [-5.8, -4.5, 4.5, 5.8]) {
        const wheel = new THREE.Mesh(wheelGeo, black);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(side * 0.85, 0.38, z);
        car.add(wheel);
      }
    }
    // Aerodynamic streamlined bullet nose (HSR) or modern sloped cab front (Metro)
    if (endMode === "front" || endMode === "rear") {
      const dir = endMode === "front" ? 1 : -1;
      if (isHsr) {
        const nose = new THREE.Mesh(new THREE.SphereGeometry(1.48, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), shell);
        nose.rotation.x = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        nose.scale.set(1.0, 2.65, 0.88);
        nose.position.set(0, 1.62, dir * 7.52);
        car.add(nose);
        const noseMask = new THREE.Mesh(new THREE.SphereGeometry(1.42, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), windowGlass);
        noseMask.rotation.x = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        noseMask.scale.set(0.92, 1.55, 0.62);
        noseMask.position.set(0, 2.28, dir * 8.2);
        car.add(noseMask);
        for (const x of [-0.88, 0.88]) {
          add(dir > 0 ? headlamp : taillamp, x, 1.36, dir * 9.55, 0.38, 0.16, 0.14);
        }
      } else {
        add(windowGlass, 0, 2.38, dir * 7.66, 2.52, 0.96, 0.08);
        add(trim, 0, 1.34, dir * 7.66, 2.65, 0.24, 0.08);
        for (const x of [-0.94, 0.94]) {
          add(dir > 0 ? headlamp : taillamp, x, 1.48, dir * 7.70, 0.42, 0.18, 0.08);
        }
      }
    }
    train.add(car);
  };

  // 3-Car articulated consist with dark rubber gangway bellows between cars
  buildCar(15.7, "front");
  buildCar(0, "mid");
  buildCar(-15.7, "rear");
  for (const gz of [-7.85, 7.85]) {
    const gangway = new THREE.Mesh(box, black);
    gangway.position.set(0, 1.92, gz);
    gangway.scale.set(2.35, 2.45, 0.72);
    train.add(gangway);
  }
  return train;
}

export async function preparePassengerModel(kind: TripKind, isHsr = false) {
  if (kind === "taxi") return createRemoteRideVisual("出租车");
  if (kind === "bus") return (await createCityBus())?.root ?? null;
  if (kind === "ferry") return makeCoastalFerry();
  if (kind === "plane") return makeAirliner();
  if (kind === "metro") return makeMetroTrain(isHsr);
  const { scene: model } = await createGLTFLoader().loadAsync("./models/world/vehicles/utility_helicopter.glb");
  const extent = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
  if (extent.x > extent.z * 1.12) model.rotation.y = -Math.PI / 2;
  model.scale.multiplyScalar(14 / Math.max(extent.x, extent.z));
  const box = new THREE.Box3().setFromObject(model);
  const center = box.getCenter(new THREE.Vector3());
  model.position.set(-center.x, -box.min.y, -center.z);
  return model;
}

type TripOptions = {
  kind: TripKind;
  scene: THREE.Scene;
  path: Point[];
  model: THREE.Object3D;
  altitudes?: readonly number[];
  stationNames?: readonly [string, string];
  startAboard?: boolean;
  peopleRig?: CharacterRig;
};

export function createPassengerTrip({ kind, scene, path, model, altitudes, stationNames, startAboard, peopleRig }: TripOptions) {
  const root = new THREE.Group();
  root.name = `passenger-${kind}`;
  root.add(model);
  scene.add(root);
  const total = path.slice(1).reduce((length, p, i) => length + Math.hypot(p[0] - path[i]![0], p[1] - path[i]![1]), 0);
  const points = path.map(([x, z], i) => new THREE.Vector3(x, altitudes?.[i] ?? 0, z));
  const curve = new THREE.CurvePath<THREE.Vector3>();
  for (let i = 1; i < points.length; i++) curve.add(new THREE.LineCurve3(points[i - 1]!, points[i]!));
  const speed = kind === "metro" ? 56 : kind === "helicopter" ? 78 : kind === "plane" ? 185 : kind === "bus" ? 11 : 16;
  const seaTrip = kind === "ferry";
  const vessel = seaTrip ? model.getObjectByName("客船船体") : null;
  const travelDuration = seaTrip ? THREE.MathUtils.clamp(total / 165, 24, 120) : Math.max(6, total / speed);
  const platformTime = kind === "metro" ? 4.5 : 0;
  const departureTime = startAboard ? 0 : platformTime;
  const duration = travelDuration + departureTime + platformTime;
  const audio = createTransportAudio();
  const view = new THREE.Vector3();
  const target = new THREE.Vector3();
  const tunnel = new THREE.Group();
  const metroRide = kind === "metro";
  const isHsr = metroRide && (
    total > 4200 ||
    Boolean(stationNames?.some((n) => /北站|南站|东站|西站|高铁|城际|西九龙|机场|广州|珠海|佛山|东莞|惠州|中山|江门|肇庆/.test(n)))
  );
  const metro = metroRide ? createMetroRideScenes(scene, root, stationNames ?? ["出发", "到达"], peopleRig, isHsr) : null;
  const planeCabin = kind === "plane" ? createPlaneCabinScene(root, peopleRig) : null;
  const tube = metroRide ? new THREE.CylinderGeometry(5.6, 5.6, 120, 20, 1, true, Math.PI / 2, Math.PI * 2) : null;
  const tunnelMaterial = new THREE.MeshStandardMaterial({ color: 0x26353d, roughness: 0.85, side: THREE.BackSide });
  const ribMaterial = new THREE.MeshStandardMaterial({ color: 0x3a4d57, roughness: 0.72 });
  const lightMaterial = new THREE.MeshBasicMaterial({ color: isHsr ? 0xfef08a : 0x7dd3fc });
  const lampShape = new THREE.BoxGeometry(0.28, 0.05, 3.2);
  const ribShape = new THREE.TorusGeometry(5.52, 0.14, 6, 20);
  if (tube) {
    const lining = new THREE.Mesh(tube, tunnelMaterial);
    lining.rotation.x = -Math.PI / 2;
    lining.rotation.y = Math.PI / 20;
    tunnel.add(lining);
    for (let i = -7; i <= 7; i++) {
      const lamp = new THREE.Mesh(lampShape, lightMaterial);
      lamp.position.set(0, 5.05, i * 7.5);
      tunnel.add(lamp);
      const rib = new THREE.Mesh(ribShape, ribMaterial);
      rib.position.set(0, 0, i * 7.5);
      tunnel.add(rib);
    }
    scene.add(tunnel);
  }
  const rotors: THREE.Object3D[] = [];
  if (kind === "helicopter") model.traverse((object) => { if (/rotor/.test(object.name.toLowerCase())) rotors.push(object); });
  if (kind === "taxi") model.rotation.y = -Math.PI / 2;
  let elapsed = 0;
  const aircraft = kind === "plane" || kind === "helicopter";
  let first = true;
  return {
    update(dt: number) {
      elapsed = Math.min(duration, elapsed + dt);
      const progress = elapsed / duration;
      const travel = THREE.MathUtils.clamp((elapsed - departureTime) / travelDuration, 0, 1);
      const at = kind === "taxi" || kind === "bus" ? travel : THREE.MathUtils.smootherstep(travel, 0, 1);
      const pos = curve.getPoint(at) ?? points[0]!;
      const lookAhead = curve.getPoint(Math.min(1, at + 0.004)) ?? pos;
      const lookBehind = curve.getPoint(Math.max(0, at - 0.004)) ?? pos;
      const ax = lookAhead.x - lookBehind.x, az = lookAhead.z - lookBehind.z;
      const heading = Math.atan2(ax, az);
      const climb = Math.min(THREE.MathUtils.smootherstep(progress, 0, 0.26), THREE.MathUtils.smootherstep(1 - progress, 0, 0.26));
      if (!altitudes) pos.y = metroRide ? -14.2 : aircraft ? 0.12 + climb * (kind === "plane" ? 370 : 138) : 0.035;
      if (vessel) {
        vessel.position.y = Math.sin(elapsed * 1.5) * 0.095;
        vessel.rotation.z = Math.sin(elapsed * 1.09) * 0.019;
        vessel.rotation.x = Math.sin(elapsed * 1.38) * 0.013;
      }
      const inTunnel = metroRide && pos.y < -2;
      root.position.copy(pos);
      root.rotation.y = first ? heading : root.rotation.y + Math.atan2(Math.sin(heading - root.rotation.y), Math.cos(heading - root.rotation.y)) * (1 - Math.exp(-dt * 8));
      first = false;
      for (const rotor of rotors) rotor.rotation.y += dt * 22;
      if (inTunnel) {
        tunnel.position.set(pos.x, pos.y + 0.9, pos.z);
        tunnel.rotation.y = root.rotation.y;
        const speedScroll = (elapsed * (isHsr ? 32 : 19)) % 7.5;
        for (let i = 1; i < tunnel.children.length; i++) {
          const idx = Math.floor((i - 1) / 2);
          tunnel.children[i]!.position.z = (idx - 7) * 7.5 - speedScroll;
        }
      }
      const distance = seaTrip ? 30 : metroRide ? 18 : kind === "plane" ? 47 : aircraft ? 23 : 8.4;
      const side = seaTrip ? 14 : metroRide ? (inTunnel ? 2.6 : 9.5) : kind === "plane" ? 17 : aircraft ? 9 : 2.7;
      const h = root.rotation.y;
      view.set(pos.x - Math.sin(h) * distance + Math.cos(h) * side, pos.y + (inTunnel ? 2.8 : seaTrip ? 8.2 : aircraft ? distance * 0.43 : 3.4),
        pos.z - Math.cos(h) * distance - Math.sin(h) * side);
      target.set(pos.x, pos.y + (aircraft ? 1.8 : 1.15), pos.z);
      if (metro) {
        const departing = elapsed < departureTime;
        const arriving = travel === 1;
        tunnel.visible = inTunnel;
        model.visible = true;
        if (departing || arriving) {
          tunnel.visible = false;
          metro.stage(pos, h, arriving ? 1 : 0, inTunnel,
            departing ? elapsed / departureTime : 1 - (elapsed - departureTime - travelDuration) / platformTime, view, target);
        } else if (inTunnel || (isHsr && travel > 0.28 && travel < 0.72)) {
          model.visible = false;
          metro.inside(view, target, dt);
        } else {
          metro.outside(pos, h);
        }
      } else if (planeCabin) {
        // Showcase the sleek airliner during takeoff & approach, and switch smoothly to the
        // Sky Interior Airplane Cabin during mid-flight cruise!
        const inCruiseCabin = progress > 0.30 && progress < 0.72;
        model.visible = !inCruiseCabin;
        if (inCruiseCabin) {
          planeCabin.update(view, target, dt);
        } else {
          planeCabin.setVisible(false);
        }
      }
      audio.update(metroRide ? "rail" : seaTrip ? "boat" : kind === "taxi" || kind === "bus" ? "car" : kind,
        metroRide && (travel === 0 || travel === 1) ? 0 : seaTrip ? 26 * climb : speed * 3.6 * (kind === "taxi" || kind === "bus" ? 0.7 : 0.24 + climb * 0.76), 0.65);
      return { position: pos, view, target, progress, done: progress === 1, tunnel: inTunnel };
    },
    dispose() {
      audio.dispose();
      metro?.dispose();
      planeCabin?.dispose();
      root.removeFromParent();
      tunnel.removeFromParent();
      tube?.dispose(); tunnelMaterial.dispose(); ribMaterial.dispose(); lightMaterial.dispose(); lampShape.dispose(); ribShape.dispose();
      if (kind !== "taxi" && kind !== "bus") {
        model.traverse((object) => {
          const mesh = object as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.geometry.dispose();
          for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
        });
      }
    },
  };
}
