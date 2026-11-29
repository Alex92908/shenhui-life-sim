import * as THREE from "three";
import { buildingDisplayName, type SliceCity } from "../cityData";
import { classifyBuildingForKit, isBespokeLandmarkOccupied } from "./gbaBuildingKit";
import type { PhysicsWorld } from "../physics";
import { doorPositionFor } from "./buildings";
import { roadWidth, sidewalkWidth } from "./roads";

interface Sign {
  id: string;
  name: string;
  x: number;
  z: number;
  nx: number;
  nz: number;
  road: boolean;
}

interface SignRecord {
  group: THREE.Group;
  board: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  collider?: ReturnType<PhysicsWorld["world"]["createCollider"]>;
  fall?: { axis: THREE.Vector3; angle: number; velocity: number };
}

const CELL = 72;
const keyAt = (x: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;

export function createMappedStreetSigns(scene: THREE.Scene, physics: PhysicsWorld, base: SliceCity, bakedBuildingNames: ReadonlyMap<string, unknown>) {
  const root = new THREE.Group();
  root.name = "mapped-street-name-signs";
  scene.add(root);
  const pole = new THREE.CylinderGeometry(0.052, 0.065, 2.7, 10);
  const metal = new THREE.MeshStandardMaterial({ color: 0x616e74, metalness: 0.45, roughness: 0.52 });
  const regions = new Map<string, Sign[]>();
  const visible = new Map<string, SignRecord>();
  let previousCell = "";
  let queue: Sign[] = [];
  let graphRaf = 0;
  let revision = 0;
  const add = (index: Map<string, Sign[]>, s: Sign) => {
    const k = keyAt(s.x, s.z);
    const list = index.get(k);
    if (list) list.push(s);
    else index.set(k, [s]);
  };
  const remove = (id: string) => {
    const record = visible.get(id);
    if (!record) return;
    record.group.removeFromParent();
    record.board.geometry.dispose();
    record.board.material.map?.dispose();
    record.board.material.dispose();
    if (record.collider) physics.world.removeCollider(record.collider, true);
    visible.delete(id);
  };
  const place = (sign: Sign) => {
    const canvas = document.createElement("canvas");
    const height = sign.road ? 0.59 : 0.48;
    const width = Math.min(4.5, Math.max(1.35, [...sign.name].length * 0.37));
    canvas.height = 192;
    canvas.width = Math.ceil(width / height * canvas.height);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = sign.road ? "#17628a" : "#25353d";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = sign.road ? "#ecf4fa" : "#ead8b9";
    ctx.lineWidth = 7;
    ctx.strokeRect(13, 13, canvas.width - 26, canvas.height - 26);
    ctx.fillStyle = "#ffffff";
    ctx.font = '700 118px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(sign.name, canvas.width / 2, canvas.height / 2, canvas.width - 64);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    const board = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
    const group = new THREE.Group();
    group.name = `mapped-sign:${sign.name}`;
    group.position.set(sign.x, 0, sign.z);
    group.rotation.y = Math.atan2(sign.nx, sign.nz);
    board.position.set(0, sign.road ? 2.65 : 2.95, 0.056);
    group.add(board);
    const record: SignRecord = { group, board };
    if (sign.road) {
      const shaft = new THREE.Mesh(pole, metal);
      shaft.position.y = 1.35;
      const rear = new THREE.Mesh(board.geometry, board.material);
      rear.position.copy(board.position).setZ(-0.056);
      rear.rotation.y = Math.PI;
      group.add(shaft, rear);
      record.collider = physics.world.createCollider(
        physics.rapier.ColliderDesc.cylinder(1.25, 0.095).setTranslation(sign.x, 1.25, sign.z),
      );
      physics.onVehicleImpact(record.collider, (direction, speed) => {
        if (!record.fall) record.fall = { axis: new THREE.Vector3(direction.z, 0, -direction.x), angle: 0, velocity: Math.min(5, 1.6 + speed * 0.38) };
      });
    }
    root.add(group);
    visible.set(sign.id, record);
  };

  function setCity(city: SliceCity) {
    const generation = ++revision;
    cancelAnimationFrame(graphRaf);
    const index = new Map<string, Sign[]>();
    function* signs() {
      for (const road of city.roads) {
        const sw = sidewalkWidth(road.kind);
        if (!road.name || !sw || road.bridge || (road.layer ?? 0) !== 0) { yield; continue; }
        let crossed = 9;
        for (let i = 1; i < road.points.length; i++) {
          const a = road.points[i - 1]!, b = road.points[i]!;
          const dx = b[0] - a[0], dz = b[1] - a[1];
          const length = Math.hypot(dx, dz);
          if (length > 1) {
            const nx = -dz / length, nz = dx / length;
            const offset = roadWidth(road.kind, road.widthM) / 2 + sw * 0.7;
            for (; crossed < length; crossed += 94) {
              add(index, { id: `road:${road.id}:${i}:${crossed.toFixed(1)}`, name: road.name,
                x: a[0] + crossed * dx / length + nx * offset, z: a[1] + crossed * dz / length + nz * offset,
                nx: -nx, nz: -nz, road: true });
            }
            crossed -= length;
          }
          yield;
        }
      }
      for (const building of city.buildings) {
        if (isBespokeLandmarkOccupied(building)) continue;
        if (classifyBuildingForKit(building) !== null) continue;
        const name = buildingDisplayName(building);
        if (name && !bakedBuildingNames.has(building.id) && building.footprint.length >= 4) {
          const d = doorPositionFor(building);
          add(index, { id: building.id, name, x: d.x + d.nx * 0.13, z: d.z + d.nz * 0.13, nx: d.nx, nz: d.nz, road: false });
        }
        yield;
      }
    }
    const work = signs();
    const build = () => {
      if (generation !== revision) return;
      const started = performance.now();
      let result = work.next();
      while (!result.done && performance.now() - started < 2) result = work.next();
      if (!result.done) { graphRaf = requestAnimationFrame(build); return; }
      regions.clear();
      for (const [key, list] of index) regions.set(key, list);
      previousCell = "";
    };
    graphRaf = requestAnimationFrame(build);
  }
  setCity(base);
  return {
    setCity,
    update(x: number, z: number, enabled: boolean, dt: number) {
      root.visible = enabled;
      if (!enabled) return;
      const cell = `${Math.floor(x / 16)},${Math.floor(z / 16)}`;
      if (cell !== previousCell) {
        previousCell = cell;
        const nearby: Sign[] = [];
        for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
          for (const sign of regions.get(keyAt(x + i * CELL, z + j * CELL)) ?? []) {
            if ((sign.x - x) ** 2 + (sign.z - z) ** 2 < 220 ** 2) nearby.push(sign);
          }
        }
        nearby.sort((a, b) => (a.x - x) ** 2 + (a.z - z) ** 2 - (b.x - x) ** 2 - (b.z - z) ** 2);
        const kept = [...nearby.filter((s) => s.road).slice(0, 18), ...nearby.filter((s) => !s.road).slice(0, 24)];
        const wanted = new Set(kept.map((s) => s.id));
        for (const id of visible.keys()) if (!wanted.has(id)) remove(id);
        queue = kept.filter((s) => !visible.has(s.id));
      }
      // Upload up to 3 signs per frame so road signs appear smoothly well ahead while driving.
      for (let k = 0; k < 3; k++) {
        const next = queue.shift();
        if (!next) break;
        place(next);
      }
      for (const record of visible.values()) {
        const fall = record.fall;
        if (!fall || fall.angle >= 1.54) continue;
        if (record.collider) {
          physics.world.removeCollider(record.collider, true);
          record.collider = undefined;
        }
        const angle = Math.min(1.54, fall.angle + fall.velocity * dt);
        record.group.rotateOnWorldAxis(fall.axis, angle - fall.angle);
        fall.angle = angle;
        fall.velocity += 3.5 * dt;
      }
    },
    dispose() {
      revision++;
      cancelAnimationFrame(graphRaf);
      for (const id of visible.keys()) remove(id);
      pole.dispose();
      metal.dispose();
      root.removeFromParent();
    },
  };
}
