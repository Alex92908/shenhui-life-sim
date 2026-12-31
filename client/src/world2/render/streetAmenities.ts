import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import type { SliceCity, SliceFixture } from "../cityData";
import { officialBusHops, type MappedBusRoute } from "../data/busRoutes";
import type { PhysicsWorld } from "../physics";
import { modeledBusBench, roadsideLampPoints } from "./streetscape";
import { createCurbPlacement, sameBusPlatform } from "./curbPlacement";
import { isElevatedRoad, roadWidth } from "./roads";

const BIN = 64;
const key = (x: number, z: number) => `${Math.floor(x / BIN)},${Math.floor(z / BIN)}`;
type Lamp = ReturnType<typeof roadsideLampPoints>[number];
type Gate = { x: number; z: number; yaw: number; width: number; lift: boolean; name: string | null };
export type BusStop = NonNullable<ReturnType<ReturnType<typeof createCurbPlacement>["busStop"]>> & {
  id: string; name: string; alreadyRendered: boolean;
};
type Furniture = { x: number; z: number; yaw: number; kind: "bench" | "waste_basket" };
export interface BenchSeat {
  x: number;
  z: number;
  floorY: number;
  seatY: number;
  yaw: number;
  footTarget?: { x: number; z: number };
  exitX: number;
  exitZ: number;
}
type StreetLabel = { x: number; z: number; yaw: number; name: string; gateWidth?: number };
type LabelObject = THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | THREE.Sprite;

export function createStreetAmenities(
  scene: THREE.Scene,
  baseCity: SliceCity,
  groundHeight: (x: number, z: number) => number,
  physics: PhysicsWorld,
  excludeLampAt?: (x: number, z: number) => boolean,
  rightHandDrive = false,
) {
  const root = new THREE.Group();
  root.name = "streamed-street-lamps-and-entrances";
  scene.add(root);
  const shaft = new THREE.CylinderGeometry(0.062, 0.108, 1, 12);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const bulbGeo = new THREE.SphereGeometry(0.18, 10, 8);
  const poolGeo = new THREE.PlaneGeometry(13.5, 13.5);
  poolGeo.rotateX(-Math.PI / 2);
  const poolCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  if (poolCanvas && typeof poolCanvas.getContext === "function") {
    poolCanvas.width = 128;
    poolCanvas.height = 128;
    const ctx = poolCanvas.getContext("2d");
    if (ctx) {
      const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
      grad.addColorStop(0, "rgba(255, 228, 168, 0.72)");
      grad.addColorStop(0.42, "rgba(255, 204, 128, 0.34)");
      grad.addColorStop(0.75, "rgba(255, 185, 100, 0.10)");
      grad.addColorStop(1, "rgba(255, 175, 85, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);
    }
  }
  const poolTex = poolCanvas ? new THREE.CanvasTexture(poolCanvas) : null;
  if (poolTex) poolTex.colorSpace = THREE.SRGBColorSpace;
  const metal = new THREE.MeshStandardMaterial({ color: 0x586269, roughness: 0.65, metalness: 0.35 });
  const lens = new THREE.MeshStandardMaterial({ color: 0xe9e3cf, roughness: 0.45, emissive: 0xffd992, emissiveIntensity: 0.08 });
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe8b0, transparent: true, opacity: 0, toneMapped: false });
  const poolMat = new THREE.MeshBasicMaterial({
    ...(poolTex ? { map: poolTex } : { color: 0xffd992 }),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const masonry = new THREE.MeshStandardMaterial({ color: 0xcbbba4, roughness: 0.9 });
  const striped = new THREE.MeshStandardMaterial({ color: 0xce643e, roughness: 0.8 });
  const timber = new THREE.MeshStandardMaterial({ color: 0x9b6f4f, roughness: 0.86 });
  const poles = new THREE.InstancedMesh(shaft, metal, 150);
  const arms = new THREE.InstancedMesh(box, metal, 150);
  const heads = new THREE.InstancedMesh(box, lens, 150);
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, 150);
  const pools = new THREE.InstancedMesh(poolGeo, poolMat, 150);
  pools.renderOrder = 2;
  // Warm glowing ground pools (`pools` InstancedMesh) + emissive bulbs illuminate every lamp at 0 GPU PointLight cost!
  const lampLights: THREE.PointLight[] = [];
  const stone = new THREE.InstancedMesh(box, masonry, 150);
  const gateTrim = new THREE.InstancedMesh(box, metal, 150);
  const barriers = new THREE.InstancedMesh(box, striped, 30);
  const shelters = new THREE.InstancedMesh(box, metal, 60);
  const seats = new THREE.InstancedMesh(box, masonry, 24);
  const frames = new THREE.InstancedMesh(box, metal, 144);
  const slats = new THREE.InstancedMesh(box, timber, 216);
  const batches = [poles, arms, heads, bulbs, pools, stone, gateTrim, barriers, shelters, seats, frames, slats];
  for (const mesh of batches) {
    mesh.count = 0;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    root.add(mesh);
  }

  const baseRoads = new Set(baseCity.roads.map((r) => r.id));
  const baseLamps = new Set((baseCity.fixtures ?? []).filter((f) => f.kind === "street_lamp").map((f) => f.id));
  const baseStops = new Set((baseCity.fixtures ?? []).filter((f) => f.kind === "bus_stop").map((f) => f.id));
  const baseFurniture = new Set((baseCity.fixtures ?? []).filter((f) => f.kind === "bench" || f.kind === "waste_basket").map((f) => f.id));
  let lamps = new Map<string, Lamp[]>();
  let activeLampList: Array<{ x: number; z: number }> = [];
  let gates = new Map<string, Gate[]>();
  let stops = new Map<string, BusStop[]>();
  let furniture = new Map<string, Furniture[]>();
  let furnitureCount = 0;
  let raf = 0;
  let last = "";
  let disposed = false;
  let entranceCount = 0;
  const gateColliders = new Map<Gate, RAPIER.Collider[]>();
  const furnitureColliders = new Map<Furniture, RAPIER.Collider>();
  const stopColliders = new Map<BusStop, RAPIER.Collider[]>();
  const lampColliders = new Map<Lamp, RAPIER.Collider>();
  const streetLabels = new Map<StreetLabel, LabelObject>();
  const labelPlane = new THREE.PlaneGeometry(1, 1);
  const gateLabels = new Map<Gate, StreetLabel>();
  let pendingLabels: StreetLabel[] = [];
  let busRoutes: readonly MappedBusRoute[] = [];
  const transform = new THREE.Object3D();
  const append = <T extends { x: number; z: number }>(index: Map<string, T[]>, position: T) => {
    const binKey = key(position.x, position.z);
    const bin = index.get(binKey);
    if (bin) bin.push(position);
    else index.set(binKey, [position]);
  };
  const nearby = <T extends { x: number; z: number }>(index: Map<string, T[]>, x: number, z: number, cells: number) => {
    const result: T[] = [];
    for (let i = -cells; i <= cells; i++) for (let j = -cells; j <= cells; j++) result.push(...(index.get(key(x + i * BIN, z + j * BIN)) ?? []));
    return result;
  };

  function setCity(city: SliceCity) {
    cancelAnimationFrame(raf);
    const nextLamps = new Map<string, Lamp[]>();
    const nextGates = new Map<string, Gate[]>();
    const nextStops = new Map<string, BusStop[]>();
    const nextFurniture = new Map<string, Furniture[]>();
    const occupancy = new Map<string, Lamp[]>();
    const placement = createCurbPlacement(rightHandDrive);
    const crossings = (city.fixtures ?? []).filter((fixture) => fixture.kind === "crossing");
    const namedGrounds = (city.greenAreas ?? []).filter((area) => area.name && (area.kind === "residential_court" || area.kind === "park" || area.kind === "garden"));
    function entranceName(fixture: SliceFixture) {
      if (fixture.name) return fixture.name;
      const [x, z] = fixture.position;
      let name = null;
      let best = 3 ** 2;
      for (const area of namedGrounds) for (let i = 1; i < area.footprint.length; i++) {
        const [ax, az] = area.footprint[i - 1]!, [bx, bz] = area.footprint[i]!;
        if (x < Math.min(ax, bx) - 3 || x > Math.max(ax, bx) + 3 || z < Math.min(az, bz) - 3 || z > Math.max(az, bz) + 3) continue;
        const dx = bx - ax, dz = bz - az;
        const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
        const square = (x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2;
        if (square >= best) continue;
        best = square;
        name = area.name;
      }
      return name;
    }
    function* index() {
      // Build O(1) spatial grids of ground motor carriageways AND elevated bridges/viaducts so
      // NO 7m street lamp pole can EVER land on a crossing road or poke up through an elevated deck!
      const ROAD_CELL = 48;
      type MotorSeg = { ax: number; az: number; bx: number; bz: number; halfW: number };
      const motorGrid = new Map<string, MotorSeg[]>();
      const elevatedGrid = new Map<string, MotorSeg[]>();
      const addToGrid = (grid: Map<string, MotorSeg[]>, seg: MotorSeg, pad: number) => {
        const x0 = Math.floor((Math.min(seg.ax, seg.bx) - seg.halfW - pad) / ROAD_CELL);
        const x1 = Math.floor((Math.max(seg.ax, seg.bx) + seg.halfW + pad) / ROAD_CELL);
        const z0 = Math.floor((Math.min(seg.az, seg.bz) - seg.halfW - pad) / ROAD_CELL);
        const z1 = Math.floor((Math.max(seg.az, seg.bz) + seg.halfW + pad) / ROAD_CELL);
        for (let gx = x0; gx <= x1; gx++) {
          for (let gz = z0; gz <= z1; gz++) {
            const k = `${gx},${gz}`;
            const b = grid.get(k);
            if (b) b.push(seg);
            else grid.set(k, [seg]);
          }
        }
      };
      const stepEndKeys = new Set<string>();
      const ptKey = (p: [number, number]) => `${Math.round(p[0] * 2)},${Math.round(p[1] * 2)}`;
      for (const r of city.roads) {
        if (isElevatedRoad(r) || r.bridge || r.kind === "steps") {
          if (r.points.length) {
            stepEndKeys.add(ptKey(r.points[0]!));
            stepEndKeys.add(ptKey(r.points[r.points.length - 1]!));
          }
        }
      }
      for (const road of city.roads) {
        placement.addRoad(road);
        const halfW = roadWidth(road.kind, road.widthM) * 0.5;
        const connectedLanding =
          /footway|path|cycleway|pedestrian/i.test(road.kind) &&
          road.points.length >= 2 &&
          (stepEndKeys.has(ptKey(road.points[0]!)) || stepEndKeys.has(ptKey(road.points[road.points.length - 1]!)));
        if (isElevatedRoad(road) || road.bridge || road.kind === "steps" || connectedLanding) {
          for (let i = 1; i < road.points.length; i++) {
            const [ax, az] = road.points[i - 1]!, [bx, bz] = road.points[i]!;
            addToGrid(elevatedGrid, { ax, az, bx, bz, halfW: Math.max(2.0, halfW) }, 3.0);
          }
        } else if ((road.layer ?? 0) === 0 && !/footway|steps|path|pedestrian|cycleway|bridleway|track|corridor/i.test(road.kind)) {
          for (let i = 1; i < road.points.length; i++) {
            const [ax, az] = road.points[i - 1]!, [bx, bz] = road.points[i]!;
            addToGrid(motorGrid, { ax, az, bx, bz, halfW }, 2.0);
          }
        }
        yield;
      }
      const isClearOfGrid = (grid: Map<string, MotorSeg[]>, px: number, pz: number, pad: number): boolean => {
        const bucket = grid.get(`${Math.floor(px / ROAD_CELL)},${Math.floor(pz / ROAD_CELL)}`);
        if (!bucket) return true;
        for (let i = 0; i < bucket.length; i++) {
          const s = bucket[i]!;
          const dx = s.bx - s.ax, dz = s.bz - s.az;
          const l2 = dx * dx + dz * dz;
          const t = l2 > 1e-4 ? THREE.MathUtils.clamp(((px - s.ax) * dx + (pz - s.az) * dz) / l2, 0, 1) : 0;
          const lim = s.halfW + pad;
          if ((px - (s.ax + dx * t)) ** 2 + (pz - (s.az + dz * t)) ** 2 < lim * lim) return false;
        }
        return true;
      };
      const isClearOfAllMotorRoads = (px: number, pz: number, pad = 1.15): boolean =>
        isClearOfGrid(motorGrid, px, pz, pad);
      const isClearOfElevatedBridges = (px: number, pz: number, pad = 2.6): boolean =>
        isClearOfGrid(elevatedGrid, px, pz, pad);
      const nearestMotorSeg = (px: number, pz: number) => {
        const bucket = motorGrid.get(`${Math.floor(px / ROAD_CELL)},${Math.floor(pz / ROAD_CELL)}`);
        if (!bucket) return null;
        let best: { seg: MotorSeg; projX: number; projZ: number; distSq: number } | null = null;
        for (let i = 0; i < bucket.length; i++) {
          const s = bucket[i]!;
          const dx = s.bx - s.ax, dz = s.bz - s.az;
          const l2 = dx * dx + dz * dz;
          const t = l2 > 1e-4 ? THREE.MathUtils.clamp(((px - s.ax) * dx + (pz - s.az) * dz) / l2, 0, 1) : 0;
          const projX = s.ax + dx * t, projZ = s.az + dz * t;
          const distSq = (px - projX) ** 2 + (pz - projZ) ** 2;
          if (!best || distSq < best.distSq) best = { seg: s, projX, projZ, distSq };
        }
        return best;
      };
      const gatePostsClear = (gx: number, gz: number, gyaw: number, gw: number, lift: boolean) => {
        const rightX = Math.cos(gyaw), rightZ = -Math.sin(gyaw);
        const col = lift ? 0.29 : gw > 4 ? 0.64 : 0.39;
        const offset = gw / 2 + col / 2;
        for (const side of [-1, 1]) {
          const postX = gx + rightX * offset * side;
          const postZ = gz + rightZ * offset * side;
          if (!isClearOfAllMotorRoads(postX, postZ, col / 2 + 0.30) || !isClearOfElevatedBridges(postX, postZ, 2.2)) {
            return false;
          }
        }
        return true;
      };
      for (const fixture of city.fixtures ?? []) {
        if (fixture.kind === "street_lamp") {
          const point = { ...placement.pose(fixture), height: 7 };
          if (!isClearOfAllMotorRoads(point.x, point.z, 1.15) || !isClearOfElevatedBridges(point.x, point.z, 2.6)) { yield; continue; }
          append(occupancy, point);
          if (!baseLamps.has(fixture.id)) append(nextLamps, point);
        } else if (fixture.kind === "barrier" && (fixture.subkind === "gate" || fixture.subkind === "lift_gate")) {
          const lift = fixture.subkind === "lift_gate";
          const pose = placement.pose(fixture);
          let gx = pose.x, gz = pose.z, gyaw = pose.yaw, gw = Math.min(11, pose.width);
          // Never allow either gate pillar (e.g. coastal seawall gates like "5号海堤口") to stand
          // inside a drivable motor lane: re-center & widen to straddle both curbs, or skip if curved/blocked.
          if (!gatePostsClear(gx, gz, gyaw, gw, lift)) {
            const near = nearestMotorSeg(gx, gz);
            if (near && near.distSq < (near.seg.halfW + 3.8) ** 2) {
              gx = near.projX;
              gz = near.projZ;
              gyaw = Math.atan2(near.seg.bx - near.seg.ax, near.seg.bz - near.seg.az);
              gw = Math.min(14, near.seg.halfW * 2 + 1.5);
            }
          }
          if (!gatePostsClear(gx, gz, gyaw, gw, lift)) { yield; continue; }
          append(nextGates, { x: gx, z: gz, yaw: gyaw, width: gw, lift, name: entranceName(fixture) });
        } else if (fixture.kind === "bus_stop") {
          const pose = placement.busStop(fixture, crossings);
          if (!pose) { yield; continue; }
          const stop = { ...pose, id: fixture.id, name: fixture.name || "公交站", alreadyRendered: baseStops.has(fixture.id) };
          const duplicate = nearby(nextStops, stop.x, stop.z, 1).find((other) => sameBusPlatform(stop, other));
          if (!duplicate) append(nextStops, stop);
          else if (stop.alreadyRendered && !duplicate.alreadyRendered) {
            const bin = nextStops.get(key(duplicate.x, duplicate.z))!;
            bin.splice(bin.indexOf(duplicate), 1);
            append(nextStops, stop);
          }
        } else if ((fixture.kind === "bench" || fixture.kind === "waste_basket") && !baseFurniture.has(fixture.id)) {
          const pose = placement.pose(fixture);
          if (!isClearOfAllMotorRoads(pose.x, pose.z, 0.9) || !isClearOfElevatedBridges(pose.x, pose.z, 1.6)) { yield; continue; }
          append(nextFurniture, { x: pose.x, z: pose.z, yaw: fixture.yaw ?? pose.yaw + Math.PI / 2, kind: fixture.kind });
        }
        yield;
      }
      for (const road of city.roads) {
        if (baseRoads.has(road.id)) { yield; continue; }
        for (const point of roadsideLampPoints(road)) {
          if (!isClearOfAllMotorRoads(point.x, point.z, 1.45)) continue;
          if (!isClearOfElevatedBridges(point.x, point.z, 2.8)) continue;
          if (crossings.some(({ position: [cx, cz] }) => (point.x - cx) ** 2 + (point.z - cz) ** 2 < 5.2 ** 2)) continue;
          if (nearby(occupancy, point.x, point.z, 1).some((lamp) => (point.x - lamp.x) ** 2 + (point.z - lamp.z) ** 2 < 14 ** 2)) continue;
          append(occupancy, point);
          append(nextLamps, point);
        }
        yield;
      }
    }
    const work = index();
    const step = () => {
      if (disposed) return;
      const start = performance.now();
      let next = work.next();
      while (!next.done && performance.now() - start < 2.2) next = work.next();
      if (!next.done) raf = requestAnimationFrame(step);
      else { lamps = nextLamps; gates = nextGates; stops = nextStops; furniture = nextFurniture; last = ""; }
    };
    raf = requestAnimationFrame(step);
  }
  setCity(baseCity);

  function instance(mesh: THREE.InstancedMesh, index: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number, tilt = 0) {
    transform.position.set(x, y, z);
    transform.rotation.set(0, yaw, tilt, "YXZ");
    transform.scale.set(sx, sy, sz);
    transform.updateMatrix();
    mesh.setMatrixAt(index, transform.matrix);
  }

  function removeLabel(entry: StreetLabel, label: LabelObject) {
    label.removeFromParent();
    label.material.map?.dispose();
    label.material.dispose();
    streetLabels.delete(entry);
  }

  function addLabel(entry: StreetLabel) {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 256;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = entry.gateWidth ? "#27352e" : "#15515e";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = entry.gateWidth ? "#d8e3dc" : "#cbe9f0";
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 14, canvas.width - 28, canvas.height - 28);
    ctx.fillStyle = "#ffffff";
    ctx.font = '800 128px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(entry.name, canvas.width / 2, canvas.height / 2 + 4, canvas.width - 88);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 16;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.magFilter = THREE.LinearFilter;
    const material = new THREE.MeshBasicMaterial({
      map,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const label = entry.gateWidth ? new THREE.Mesh(labelPlane, material) : new THREE.Sprite(new THREE.SpriteMaterial({ map, toneMapped: false }));
    if (entry.gateWidth) {
      const opposite = new THREE.Mesh(labelPlane, material);
      opposite.rotation.y = Math.PI;
      opposite.position.z = entry.gateWidth > 4 ? -0.80 : -0.56;
      label.add(opposite);
    } else material.dispose();
    label.name = `${entry.gateWidth ? "大门" : "公交站牌"} · ${entry.name}`;
    // Stand 8 cm proud of the 0.32 m beam face and hang cleanly below the top trim cap (zero Z-fighting!)
    const offset = entry.gateWidth ? (entry.gateWidth > 4 ? 0.40 : 0.28) : 0;
    const height = entry.gateWidth ? (entry.gateWidth > 4 ? 4.38 : 2.74) : 2.93;
    label.position.set(entry.x - Math.sin(entry.yaw) * offset, groundHeight(entry.x, entry.z) + height, entry.z - Math.cos(entry.yaw) * offset);
    label.rotation.y = entry.yaw + (entry.gateWidth ? Math.PI : 0);
    // Exact 4:1 aspect ratio matching the 1024×256 Retina canvas (zero horizontal squishing/blur!)
    const boardW = entry.gateWidth ? Math.min(entry.gateWidth * 0.56, 2.40) : 2.65;
    const boardH = entry.gateWidth ? boardW * 0.25 : 0.66;
    label.scale.set(boardW, boardH, 1);
    root.add(label);
    streetLabels.set(entry, label);
  }

  return {
    setCity,
    nearestStop(x: number, z: number) {
      let best: BusStop | null = null;
      let distance = 520 ** 2;
      for (const stop of nearby(stops, x, z, 9)) {
        if (!stop.pullIn) continue;
        const d = (stop.x - x) ** 2 + (stop.z - z) ** 2;
        if (d < distance) { best = stop; distance = d; }
      }
      return best;
    },
    nearestBench(x: number, z: number, maxDist = 3.8): BenchSeat | null {
      let best: BenchSeat | null = null;
      let bestDistSq = maxDist * maxDist;
      for (const item of nearby(furniture, x, z, 1)) {
        if (item.kind !== "bench") continue;
        const dSq = (item.x - x) ** 2 + (item.z - z) ** 2;
        if (dSq >= bestDistSq) continue;
        bestDistSq = dSq;
        const floorY = groundHeight(item.x, item.z);
        const nx = Math.sin(item.yaw), nz = Math.cos(item.yaw);
        best = {
          x: item.x + nx * 0.04,
          z: item.z + nz * 0.04,
          floorY,
          seatY: floorY + 0.495,
          yaw: Math.atan2(nx, nz),
          exitX: item.x + nx * 0.72,
          exitZ: item.z + nz * 0.72,
        };
      }
      for (const fixture of baseCity.fixtures ?? []) {
        if (fixture.kind !== "bench") continue;
        const [bx, bz] = fixture.position;
        const dSq = (bx - x) ** 2 + (bz - z) ** 2;
        if (dSq >= bestDistSq) continue;
        bestDistSq = dSq;
        const floorY = groundHeight(bx, bz);
        best = {
          x: bx,
          z: bz,
          floorY,
          seatY: floorY + 0.495,
          yaw: Math.atan2(x - bx, z - bz),
          exitX: bx + Math.sin(Math.atan2(x - bx, z - bz)) * 0.72,
          exitZ: bz + Math.cos(Math.atan2(x - bx, z - bz)) * 0.72,
        };
      }
      for (const stop of nearby(stops, x, z, 1)) {
        const bench = stop.alreadyRendered ? modeledBusBench(stop.x, stop.z, stop.yaw) : {
          x: stop.x, z: stop.z, yaw: stop.yaw, seatY: 0.56,
        };
        const dSq = (bench.x - x) ** 2 + (bench.z - z) ** 2;
        if (dSq >= bestDistSq) continue;
        bestDistSq = dSq;
        const surfaceY = stop.alreadyRendered ? 0 : groundHeight(stop.x, stop.z);
        const nx = Math.sin(bench.yaw), nz = Math.cos(bench.yaw);
        best = {
          x: bench.x + nx * 0.04,
          z: bench.z + nz * 0.04,
          floorY: groundHeight(bench.x + nx * 0.52, bench.z + nz * 0.52),
          seatY: surfaceY + bench.seatY,
          yaw: bench.yaw,
          exitX: bench.x + nx * 0.78,
          exitZ: bench.z + nz * 0.78,
        };
      }
      return best;
    },
    setBusRoutes(routes: readonly MappedBusRoute[]) { busRoutes = routes; },
    busDestinations(from: BusStop) {
      const seen = new Set([from.name]);
      const candidates = nearby(stops, from.x, from.z, 31).filter((stop) => stop.pullIn && stop.name !== "公交站" &&
        Math.hypot(stop.x - from.x, stop.z - from.z) > 40 && Math.hypot(stop.x - from.x, stop.z - from.z) < 1_850);
      const official = officialBusHops(from, candidates, busRoutes);
      if (official.length) {
        return official.flatMap((hop) => {
          const stop = candidates.find((item) => item.name === hop.name && Math.hypot(item.x - hop.x, item.z - hop.z) < 1);
          return stop ? [{ ...stop, route: hop.route }] : [];
        });
      }
      return candidates
        .sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z))
        .filter((stop) => {
          if (Math.hypot(stop.x - from.x, stop.z - from.z) <= 90 || seen.has(stop.name)) return false;
          seen.add(stop.name);
          return true;
        }).slice(0, 9).map((stop) => ({ ...stop, route: "" }));
    },
    get count() { return { lamps: poles.count, entrances: entranceCount, busStops: seats.count, furniture: furnitureCount }; },
    isPoleBlocked(px: number, pz: number, radius = 0.85): boolean {
      const lim = radius + 0.24;
      const lim2 = lim * lim;
      for (let i = 0; i < activeLampList.length; i++) {
        const l = activeLampList[i]!;
        const dx = l.x - px;
        const dz = l.z - pz;
        if (dx * dx + dz * dz < lim2) return true;
      }
      return false;
    },
    forEachActivePole(cb: (px: number, pz: number, r: number) => void): void {
      for (let i = 0; i < activeLampList.length; i++) {
        const l = activeLampList[i]!;
        cb(l.x, l.z, 0.32);
      }
    },
    update(x: number, z: number, daylight: number, visible: boolean) {
      root.visible = visible;
      if (!visible) {
        for (const light of lampLights) light.intensity = 0;
        return;
      }
      for (let k = 0; k < 3; k++) {
        const nextLabel = pendingLabels.shift();
        if (!nextLabel) break;
        addLabel(nextLabel);
      }
      const isNight = daylight >= 17.8 || daylight < 6.2;
      lens.emissiveIntensity = isNight ? 2.6 : 0.08;
      bulbMat.opacity = isNight ? 0.98 : 0;
      poolMat.opacity = isNight ? 0.92 : 0;
      bulbs.visible = isNight;
      pools.visible = isNight;
      const c = `${Math.floor(x / 18)},${Math.floor(z / 18)}:${isNight ? 1 : 0}`;
      if (c === last) return;
      last = c;
      const distance = (p: { x: number; z: number }) => (p.x - x) ** 2 + (p.z - z) ** 2;
      const list = nearby(lamps, x, z, 4)
        .filter((lamp) => distance(lamp) < 225 ** 2 && !excludeLampAt?.(lamp.x, lamp.z))
        .sort((a, b) => distance(a) - distance(b))
        .slice(0, 150);
      activeLampList = list;
      const solidLamps = new Set(list.filter((lamp) => distance(lamp) < 48 ** 2));
      for (const [lamp, col] of lampColliders) {
        if (solidLamps.has(lamp)) continue;
        physics.world.removeCollider(col, true);
        lampColliders.delete(lamp);
      }
      list.forEach((lamp, i) => {
        const dx = Math.cos(lamp.yaw), dz = -Math.sin(lamp.yaw);
        const ground = groundHeight(lamp.x, lamp.z);
        if (solidLamps.has(lamp) && !lampColliders.has(lamp)) {
          lampColliders.set(
            lamp,
            physics.world.createCollider(
              RAPIER.ColliderDesc.cylinder(lamp.height / 2, 0.14).setTranslation(lamp.x, ground + lamp.height / 2, lamp.z),
            ),
          );
        }
        const hx = lamp.x + dx * 1.17;
        const hz = lamp.z + dz * 1.17;
        instance(poles, i, lamp.x, ground + lamp.height / 2, lamp.z, 1, lamp.height, 1, lamp.yaw);
        instance(arms, i, lamp.x + dx * 0.64, ground + lamp.height - 0.12, lamp.z + dz * 0.64, 1.28, 0.075, 0.075, lamp.yaw);
        instance(heads, i, hx, ground + lamp.height - 0.19, hz, 0.50, 0.105, 0.23, lamp.yaw);
        instance(bulbs, i, hx, ground + lamp.height - 0.28, hz, 1, 1, 1, 0);
        instance(pools, i, hx, ground + 0.09, hz, 1, 1, 1, 0);
      });
      poles.count = arms.count = heads.count = bulbs.count = pools.count = list.length;
      lampLights.forEach((light, i) => {
        const lamp = isNight ? list[i] : undefined;
        if (!lamp || distance(lamp) > 48 ** 2) {
          light.intensity = 0;
          return;
        }
        const dx = Math.cos(lamp.yaw), dz = -Math.sin(lamp.yaw);
        const ground = groundHeight(lamp.x, lamp.z);
        light.position.set(lamp.x + dx * 1.17, ground + lamp.height - 0.35, lamp.z + dz * 1.17);
        light.intensity = 22;
        light.distance = 28;
      });

      let stoneCount = 0, trimCount = 0, armCount = 0;
      const nearbyGates = new Set(nearby(gates, x, z, 3).filter((g) => distance(g) < 210 ** 2).sort((a, b) => distance(a) - distance(b)).slice(0, 30));
      for (const [gate, colliders] of gateColliders) {
        if (nearbyGates.has(gate)) continue;
        for (const collider of colliders) physics.world.removeCollider(collider, true);
        gateColliders.delete(gate);
        gateLabels.delete(gate);
      }
      for (const gate of nearbyGates) {
        const rightX = Math.cos(gate.yaw), rightZ = -Math.sin(gate.yaw);
        const half = gate.width / 2;
        const height = gate.lift ? 1.05 : gate.width > 4 ? 4.45 : 2.75;
        const column = gate.lift ? 0.29 : gate.width > 4 ? 0.64 : 0.39;
        const floor = groundHeight(gate.x, gate.z);
        const createColliders = !gateColliders.has(gate);
        const colliders: RAPIER.Collider[] = [];
        for (const side of [-1, 1]) {
          const postX = gate.x + rightX * (half + column / 2) * side;
          const postZ = gate.z + rightZ * (half + column / 2) * side;
          instance(stone, stoneCount++, postX, floor + height / 2, postZ, column, height, column, gate.yaw);
          instance(gateTrim, trimCount++, postX, floor + 0.10, postZ, column + 0.07, 0.20, column + 0.07, gate.yaw);
          if (createColliders) colliders.push(physics.world.createCollider(RAPIER.ColliderDesc.cuboid(column / 2, height / 2, column / 2)
            .setTranslation(postX, floor + height / 2, postZ)
            .setRotation({ x: 0, y: Math.sin(gate.yaw / 2), z: 0, w: Math.cos(gate.yaw / 2) })));
        }
        if (createColliders) gateColliders.set(gate, colliders);
        if (gate.lift) {
          instance(barriers, armCount++, gate.x + rightX * (half + column / 2), floor + height + half * 0.48,
            gate.z + rightZ * (half + column / 2), 0.09, half * 0.96, 0.08, gate.yaw);
        } else {
          instance(stone, stoneCount++, gate.x, floor + height + 0.12, gate.z, gate.width + 2 * column, 0.28, column, gate.yaw);
          instance(gateTrim, trimCount++, gate.x, floor + height + 0.30, gate.z, gate.width + 2 * column + 0.26, 0.10, column + 0.48, gate.yaw);
          if (gate.name && !gateLabels.has(gate)) gateLabels.set(gate, { ...gate, name: gate.name, gateWidth: gate.width });
        }
      }
      entranceCount = nearbyGates.size;
      stone.count = stoneCount;
      gateTrim.count = trimCount;
      barriers.count = armCount;
      let shelterCount = 0, benchCount = 0;
      const nearbyStops = nearby(stops, x, z, 3).filter((p) => !p.alreadyRendered && distance(p) < 170 ** 2)
        .sort((a, b) => distance(a) - distance(b)).slice(0, 12);
      const labelled = new Set<StreetLabel>([...nearbyStops, ...gateLabels.values()].filter((entry) => distance(entry) < 100 ** 2));
      for (const [entry, label] of streetLabels) if (!labelled.has(entry)) removeLabel(entry, label);
      pendingLabels = [...labelled].filter((entry) => !streetLabels.has(entry));
      const solidStops = new Set(nearbyStops.filter((p) => distance(p) < 55 ** 2));
      for (const [stop, cols] of stopColliders) {
        if (solidStops.has(stop)) continue;
        for (const c of cols) physics.world.removeCollider(c, true);
        stopColliders.delete(stop);
      }
      for (const stop of nearbyStops) {
        const vx = Math.cos(stop.yaw), vz = -Math.sin(stop.yaw);
        const nx = Math.sin(stop.yaw), nz = Math.cos(stop.yaw);
        const floor = groundHeight(stop.x, stop.z);
        if (solidStops.has(stop) && !stopColliders.has(stop)) {
          const qRot = { x: 0, y: Math.sin(stop.yaw / 2), z: 0, w: Math.cos(stop.yaw / 2) };
          const cols: RAPIER.Collider[] = [
            // Hollow U-shape: solid back wall, 2 end columns & bench (open road-facing front)
            physics.world.createCollider(
              RAPIER.ColliderDesc.cuboid(2.12, 1.32, 0.14)
                .setTranslation(stop.x + nx * 0.56, floor + 1.32, stop.z + nz * 0.56)
                .setRotation(qRot),
            ),
            physics.world.createCollider(
              RAPIER.ColliderDesc.cuboid(0.14, 1.32, 0.68)
                .setTranslation(stop.x + vx * 2.02, floor + 1.32, stop.z + vz * 2.02)
                .setRotation(qRot),
            ),
            physics.world.createCollider(
              RAPIER.ColliderDesc.cuboid(0.14, 1.32, 0.68)
                .setTranslation(stop.x - vx * 2.02, floor + 1.32, stop.z - vz * 2.02)
                .setRotation(qRot),
            ),
            physics.world.createCollider(
              RAPIER.ColliderDesc.cuboid(1.12, 0.28, 0.22)
                .setTranslation(stop.x, floor + 0.28, stop.z)
                .setRotation(qRot),
            ),
          ];
          stopColliders.set(stop, cols);
        }
        instance(shelters, shelterCount++, stop.x, floor + 2.63, stop.z, 4.4, 0.16, 1.43, stop.yaw);
        for (const side of [-1, 1]) {
          instance(shelters, shelterCount++, stop.x + vx * side * 2.02 + nx * 0.45, floor + 1.29,
            stop.z + vz * side * 2.02 + nz * 0.45, 0.11, 2.58, 0.12, stop.yaw);
          instance(shelters, shelterCount++, stop.x + vx * side * 0.89, floor + 0.25,
            stop.z + vz * side * 0.89, 0.09, 0.5, 0.27, stop.yaw);
        }
        instance(seats, benchCount++, stop.x, floor + 0.51, stop.z, 2.25, 0.1, 0.43, stop.yaw);
      }
      shelters.count = shelterCount;
      seats.count = benchCount;
      let frameCount = 0, slatCount = 0;
      const closestFurniture = nearby(furniture, x, z, 2).filter((entry) => distance(entry) < 95 ** 2)
        .sort((a, b) => distance(a) - distance(b)).slice(0, 36);
      const solidFurniture = new Set(closestFurniture.filter((entry) => distance(entry) < 42 ** 2));
      for (const [entry, solid] of furnitureColliders) {
        if (solidFurniture.has(entry)) continue;
        physics.world.removeCollider(solid, true);
        furnitureColliders.delete(entry);
      }
      for (const item of closestFurniture) {
        const floor = groundHeight(item.x, item.z);
        if (solidFurniture.has(item) && !furnitureColliders.has(item)) {
          const bin = item.kind === "waste_basket";
          const halfHeight = bin ? 0.37 : 0.24;
          const solid = physics.world.createCollider(RAPIER.ColliderDesc.cuboid(bin ? 0.2 : 0.87, halfHeight, bin ? 0.20 : 0.22)
            .setTranslation(item.x, floor + halfHeight, item.z)
            .setRotation({ x: 0, y: Math.sin(item.yaw / 2), z: 0, w: Math.cos(item.yaw / 2) }));
          furnitureColliders.set(item, solid);
        }
        if (item.kind === "waste_basket") {
          instance(frames, frameCount++, item.x, floor + 0.37, item.z, 0.40, 0.74, 0.40, item.yaw);
          instance(slats, slatCount++, item.x, floor + 0.75, item.z, 0.43, 0.06, 0.43, item.yaw);
          continue;
        }
        const vx = Math.cos(item.yaw), vz = -Math.sin(item.yaw);
        const nx = Math.sin(item.yaw), nz = Math.cos(item.yaw);
        for (const side of [-0.68, 0.68]) {
          instance(frames, frameCount++, item.x + vx * side, floor + 0.23, item.z + vz * side, 0.075, 0.46, 0.46, item.yaw);
          instance(frames, frameCount++, item.x + vx * side - nx * 0.20, floor + 0.65, item.z + vz * side - nz * 0.20, 0.055, 0.42, 0.05, item.yaw);
        }
        for (const offset of [-0.14, 0, 0.14]) {
          instance(slats, slatCount++, item.x + nx * offset, floor + 0.47, item.z + nz * offset, 1.74, 0.05, 0.12, item.yaw);
        }
        for (const elevation of [0.65, 0.77]) {
          instance(slats, slatCount++, item.x - nx * 0.22, floor + elevation, item.z - nz * 0.22, 1.74, 0.10, 0.05, item.yaw);
        }
      }
      furnitureCount = closestFurniture.length;
      frames.count = frameCount;
      slats.count = slatCount;
      for (const mesh of batches) mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      root.removeFromParent();
      for (const colliders of gateColliders.values()) for (const collider of colliders) physics.world.removeCollider(collider, true);
      gateColliders.clear();
      for (const collider of furnitureColliders.values()) physics.world.removeCollider(collider, true);
      furnitureColliders.clear();
      for (const cols of stopColliders.values()) for (const c of cols) physics.world.removeCollider(c, true);
      stopColliders.clear();
      for (const col of lampColliders.values()) physics.world.removeCollider(col, true);
      lampColliders.clear();
      for (const [entry, label] of streetLabels) removeLabel(entry, label);
      labelPlane.dispose();
      for (const light of lampLights) scene.remove(light);
      for (const mesh of batches) mesh.dispose();
      bulbGeo.dispose(); poolGeo.dispose(); poolTex?.dispose(); bulbMat.dispose(); poolMat.dispose();
      shaft.dispose(); box.dispose(); metal.dispose(); lens.dispose(); masonry.dispose(); striped.dispose(); timber.dispose();
    },
  };
}
