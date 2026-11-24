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

export function taxiPath(roads: readonly SliceRoad[], from: TripStop, to: TripStop): Point[] {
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
      const cost = next.cost + length;
      if (cost >= (costs.get(id) ?? Infinity)) continue;
      costs.set(id, cost);
      previous.set(id, next.id);
      const [nx, nz] = nodes.get(id)!.point;
      frontier.push({ id, cost, score: cost + Math.hypot(nx - to.x, nz - to.z) });
    }
  }
  return [];
}

function makeAirliner() {
  const plane = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: 0xf5f0e7, metalness: 0.24, roughness: 0.36 });
  const blue = new THREE.MeshStandardMaterial({ color: 0x237197, metalness: 0.22, roughness: 0.38 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x183c51, roughness: 0.25 });
  const tube = new THREE.Mesh(new THREE.CapsuleGeometry(1.85, 26, 8, 18), paint);
  tube.rotation.x = Math.PI / 2;
  plane.add(tube);
  const wing = (points: [number, number][], material: THREE.Material, y: number) => {
    const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
    const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.17, bevelEnabled: false }), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = y;
    plane.add(mesh);
    return mesh;
  };
  wing([[-15, -5.7], [-15, -6.9], [-2, -3.3], [2, -3.3], [15, -6.9], [15, -5.7], [2, 4], [-2, 4]], paint, -0.6);
  wing([[-5.2, -13.8], [-5.2, -14.8], [5.2, -14.8], [5.2, -13.8], [1.5, -10.3], [-1.5, -10.3]], paint, 0.55);
  const tail = wing([[0, 0], [4.6, 2.7], [4.6, 4.1], [0, 5.3]], blue, 1.05);
  tail.rotation.set(Math.PI / 2, Math.PI / 2, 0);
  tail.position.z = -10;
  const windshield = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 10), glass);
  windshield.scale.set(1.38, 0.46, 0.73);
  windshield.position.set(0, 0.9, 14);
  plane.add(windshield);
  const engineGeometry = new THREE.CapsuleGeometry(0.86, 1.45, 5, 12);
  const turbineGeometry = new THREE.CircleGeometry(0.69, 12);
  const windowGeometry = new THREE.SphereGeometry(1, 8, 6);
  const windows = new THREE.InstancedMesh(windowGeometry, glass, 40);
  const transform = new THREE.Object3D();
  let index = 0;
  for (const side of [-1, 1]) {
    const engine = new THREE.Mesh(engineGeometry, paint);
    engine.rotation.x = Math.PI / 2;
    engine.position.set(side * 4.6, -1.6, 0);
    const turbine = new THREE.Mesh(turbineGeometry, glass);
    turbine.position.set(side * 4.6, -1.6, 1.16);
    plane.add(engine, turbine);
    for (let j = 0; j < 20; j++) {
      transform.position.set(side * 1.77, 0.35, -10 + j * 1.03);
      transform.scale.set(0.065, 0.19, 0.15);
      transform.updateMatrix();
      windows.setMatrixAt(index++, transform.matrix);
    }
  }
  plane.add(windows);
  const rubber = new THREE.MeshStandardMaterial({ color: 0x282c30, roughness: 0.88 });
  const tire = new THREE.CylinderGeometry(0.41, 0.41, 0.25, 14);
  const strut = new THREE.CylinderGeometry(0.09, 0.11, 1.2, 8);
  for (const [x, z] of [[-2.05, -1.15], [2.05, -1.15], [0, 9.7]]) {
    const leg = new THREE.Mesh(strut, paint);
    leg.position.set(x!, -1.92, z!);
    plane.add(leg);
    for (const side of [-1, 1]) {
      const wheel = new THREE.Mesh(tire, rubber);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x! + side * 0.21, -2.52, z!);
      plane.add(wheel);
    }
  }
  const rig = new THREE.Group();
  plane.position.y = 2.93;
  rig.add(plane);
  return rig;
}

function makeMetroTrain() {
  const train = new THREE.Group();
  const shell = new THREE.MeshBasicMaterial({ color: 0xe2e8e7 });
  const windowGlass = new THREE.MeshBasicMaterial({ color: 0x264653 });
  const trim = new THREE.MeshBasicMaterial({ color: 0x247c66 });
  const black = new THREE.MeshBasicMaterial({ color: 0x35434b });
  const headlamp = new THREE.MeshBasicMaterial({ color: 0xf4f3cf });
  const profile = new THREE.Shape([
    [-1.28, 0.52], [-1.48, 0.99], [-1.48, 2.86], [-1.18, 3.24], [1.18, 3.24],
    [1.48, 2.86], [1.48, 0.99], [1.28, 0.52],
  ].map(([x, y]) => new THREE.Vector2(x, y)));
  const carbody = new THREE.Mesh(new THREE.ExtrudeGeometry(profile, { depth: 15.2, bevelEnabled: true, bevelSize: 0.09, bevelThickness: 0.13, bevelSegments: 2 }), shell);
  carbody.position.z = -7.6;
  train.add(carbody);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const add = (material: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) => {
    const mesh = new THREE.Mesh(box, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    train.add(mesh);
  };
  const wheels = new THREE.CylinderGeometry(0.36, 0.36, 0.19, 16);
  for (const side of [-1, 1]) {
    add(trim, side * 1.561, 1.32, 0, 0.035, 0.18, 14.9);
    for (const z of [-5.9, -2, 2, 5.9]) {
      add(black, side * 1.561, 1.88, z, 0.04, 2.04, 1.56);
      for (const leaf of [-1, 1]) {
        add(shell, side * 1.588, 1.88, z + leaf * 0.388, 0.034, 1.97, 0.744);
        add(windowGlass, side * 1.61, 2.26, z + leaf * 0.388, 0.024, 0.84, 0.56);
      }
    }
    for (const z of [-4, 0, 4]) add(windowGlass, side * 1.57, 2.25, z, 0.038, 0.91, 1.96);
    for (const z of [-5.8, -4.45, 4.45, 5.8]) {
      const wheel = new THREE.Mesh(wheels, black);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(side * 0.83, 0.36, z);
      train.add(wheel);
    }
    add(windowGlass, 0, 2.39, side * 7.756, 2.58, 0.94, 0.057);
    for (const x of [-0.92, 0.92]) add(headlamp, x, 1.48, side * 7.78, 0.4, 0.19, 0.065);
  }
  return train;
}

export async function preparePassengerModel(kind: TripKind) {
  if (kind === "taxi") return createRemoteRideVisual("出租车");
  if (kind === "bus") return createCityBus().root;
  if (kind === "ferry") return makeCoastalFerry();
  if (kind === "plane") return makeAirliner();
  if (kind === "metro") return makeMetroTrain();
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
  const metro = metroRide ? createMetroRideScenes(scene, root, stationNames ?? ["出发", "到达"], peopleRig) : null;
  const tube = metroRide ? new THREE.CylinderGeometry(5.6, 5.6, 112, 16, 1, true, Math.PI / 2, Math.PI * 2) : null;
  const tunnelMaterial = new THREE.MeshBasicMaterial({ color: 0x30434a, side: THREE.BackSide });
  const lightMaterial = new THREE.MeshBasicMaterial({ color: 0xb5d8eb });
  const lampShape = new THREE.BoxGeometry(0.32, 0.06, 2.9);
  if (tube) {
    const lining = new THREE.Mesh(tube, tunnelMaterial);
    lining.rotation.x = -Math.PI / 2;
    lining.rotation.y = Math.PI / 16;
    tunnel.add(lining);
    for (let i = -7; i <= 7; i++) {
      const lamp = new THREE.Mesh(lampShape, lightMaterial);
      lamp.position.set(0, 5.1, i * 7);
      tunnel.add(lamp);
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
        for (let i = 1; i < tunnel.children.length; i++) tunnel.children[i]!.position.z = (i - 8) * 7 - (elapsed * 19) % 7;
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
        } else if (inTunnel) {
          model.visible = false;
          metro.inside(view, target, dt);
        } else {
          metro.outside(pos, h);
        }
      }
      audio.update(metroRide ? "rail" : seaTrip ? "boat" : kind === "taxi" || kind === "bus" ? "car" : kind,
        metroRide && (travel === 0 || travel === 1) ? 0 : seaTrip ? 26 * climb : speed * 3.6 * (kind === "taxi" || kind === "bus" ? 0.7 : 0.24 + climb * 0.76), 0.65);
      return { position: pos, view, target, progress, done: progress === 1, tunnel: inTunnel };
    },
    dispose() {
      audio.dispose();
      metro?.dispose();
      root.removeFromParent();
      tunnel.removeFromParent();
      tube?.dispose(); tunnelMaterial.dispose(); lightMaterial.dispose(); lampShape.dispose();
      if (kind !== "taxi") {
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
