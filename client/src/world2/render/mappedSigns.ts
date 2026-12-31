import * as THREE from "three";
import { buildingDisplayName, type SliceCity } from "../cityData";
import { classifyBuildingForKit, isBespokeLandmarkOccupied } from "./gbaBuildingKit";
import type { PhysicsWorld } from "../physics";
import { doorPositionFor } from "./buildings";
import { isElevatedRoad, roadWidth, sidewalkWidth } from "./roads";
import { browserFrameCallbacks, type WorldFrameCallbacks } from "./worldFrameQueue";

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
  faceKey: string;
  cancelWarmup?: () => void;
  collider?: ReturnType<PhysicsWorld["world"]["createCollider"]>;
  fall?: { axis: THREE.Vector3; angle: number; velocity: number };
}

const CELL = 72;
const keyAt = (x: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;

export function createMappedStreetSigns(
  scene: THREE.Scene,
  physics: PhysicsWorld,
  base: SliceCity,
  bakedBuildingNames: ReadonlyMap<string, unknown>,
  frames: WorldFrameCallbacks = browserFrameCallbacks,
  warmSign?: (object: THREE.Object3D, ready: () => void) => () => void,
  hasFacade?: (id: string, x: number, z: number) => boolean,
  currentRegion?: () => string,
) {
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
  let warmingSign: string | undefined;
  let faceCacheHits = 0;
  let maxPlaceMs = 0;
  const faces = new Map<string, { material: THREE.MeshBasicMaterial; users: number }>();
  const trimFaces = () => {
    let unused = 0;
    for (const face of faces.values()) if (face.users === 0) unused++;
    if (unused <= 32) return;
    for (const [key, face] of faces) {
      if (face.users) continue;
      face.material.map?.dispose();
      face.material.dispose();
      faces.delete(key);
      if (--unused <= 32) break;
    }
  };
  const add = (index: Map<string, Sign[]>, s: Sign) => {
    const k = keyAt(s.x, s.z);
    const list = index.get(k);
    if (list) list.push(s);
    else index.set(k, [s]);
  };
  const remove = (id: string) => {
    const record = visible.get(id);
    if (!record) return;
    record.cancelWarmup?.();
    if (warmingSign === id) warmingSign = undefined;
    record.group.removeFromParent();
    record.board.geometry.dispose();
    const face = faces.get(record.faceKey)!;
    face.users--;
    trimFaces();
    if (record.collider) physics.world.removeCollider(record.collider, true);
    visible.delete(id);
  };
  const place = (sign: Sign) => {
    const started = performance.now();
    const region = sign.road ? currentRegion?.() : undefined;
    const local = region === "hk" || region === "mo";
    const bilingual = local && sign.name.match(/^(.+?[\u3400-\u9fff])\s+([A-Za-zÀ-ÿ].*)$/u);
    const height = local ? 0.73 : sign.road ? 0.59 : 0.48;
    const width = Math.min(4.5, Math.max(1.35, [...sign.name].length * 0.37));
    const faceKey = `${local ? region : sign.road ? "road" : "building"}:${sign.name}`;
    let face = faces.get(faceKey);
    if (face) {
      faceCacheHits++;
      faces.delete(faceKey);
      faces.set(faceKey, face);
    } else {
      const canvas = document.createElement("canvas");
      canvas.height = 192;
      canvas.width = Math.ceil(width / height * canvas.height);
      const ctx = canvas.getContext("2d")!;
      const ink = region === "mo" ? "#174487" : "#181b1e";
      ctx.fillStyle = local ? "#fcfbf5" : sign.road ? "#17628a" : "#25353d";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = local ? ink : sign.road ? "#ecf4fa" : "#ead8b9";
      ctx.lineWidth = 7;
      ctx.strokeRect(13, 13, canvas.width - 26, canvas.height - 26);
      if (region === "mo") {
        ctx.lineWidth = 2;
        ctx.strokeRect(22, 22, canvas.width - 44, canvas.height - 44);
        for (const x of [22, canvas.width - 22]) for (const y of [22, canvas.height - 22]) {
          ctx.fillStyle = ink;
          ctx.beginPath();
          ctx.arc(x, y, 9, 0, 2 * Math.PI);
          ctx.fill();
        }
      }
      ctx.fillStyle = local ? ink : "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const label = (name: string, size: number, y: number) => {
        ctx.font = `700 ${size}px Arial, "PingFang SC", "Microsoft YaHei", sans-serif`;
        ctx.fillText(name, canvas.width / 2, y, canvas.width - 68);
      };
      if (bilingual) {
        const [, zh, latin] = bilingual;
        label(zh!, 74, region === "hk" ? 132 : 69);
        label(region === "mo" ? latin!.toUpperCase() : latin!, 55, region === "hk" ? 55 : 139);
      } else label(sign.name, 118, canvas.height / 2);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 16;
      texture.name = sign.name;
      face = { material: new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }), users: 0 };
      faces.set(faceKey, face);
    }
    face.users++;
    const board = new THREE.Mesh(new THREE.PlaneGeometry(width, height), face.material);
    const group = new THREE.Group();
    group.name = `mapped-sign:${sign.name}`;
    group.position.set(sign.x, 0, sign.z);
    group.rotation.y = Math.atan2(sign.nx, sign.nz);
    board.position.set(0, sign.road ? 2.65 : 2.95, 0.056);
    group.add(board);
    const record: SignRecord = { group, board, faceKey };
    if (sign.road) {
      const shaft = new THREE.Mesh(pole, metal);
      shaft.position.y = 1.35;
      const rear = new THREE.Mesh(board.geometry, board.material);
      rear.position.copy(board.position).setZ(-0.056);
      rear.rotation.y = Math.PI;
      group.add(shaft, rear);
    }
    if (!sign.road) group.userData.wallSign = sign;
    visible.set(sign.id, record);
    const publish = () => {
      if (visible.get(sign.id) !== record) return;
      warmingSign = undefined;
      record.cancelWarmup = undefined;
      if (sign.road) {
        record.collider = physics.world.createCollider(
          physics.rapier.ColliderDesc.cylinder(1.25, 0.095).setTranslation(sign.x, 1.25, sign.z),
        );
        physics.onVehicleImpact(record.collider, (direction, speed) => {
          if (!record.fall) record.fall = { axis: new THREE.Vector3(direction.z, 0, -direction.x), angle: 0, velocity: Math.min(5, 1.6 + speed * 0.38) };
        });
      }
      root.add(group);
    };
    if (warmSign) {
      warmingSign = sign.id;
      const cancel = warmSign(group, publish);
      if (warmingSign === sign.id) record.cancelWarmup = cancel;
    } else publish();
    maxPlaceMs = Math.max(maxPlaceMs, performance.now() - started);
  };

  function setCity(city: SliceCity) {
    const generation = ++revision;
    frames.cancel(graphRaf);
    const index = new Map<string, Sign[]>();
    function* signs() {
      // Build spatial grids of elevated bridges/ramps/stairs AND all ground motor roads
      // so road-name sign poles NEVER land on asphalt, zebra crossings, or elevated ramps!
      const ELEV_CELL = 48;
      type SegRec = { ax: number; az: number; bx: number; bz: number; halfW: number };
      const elevGrid = new Map<string, SegRec[]>();
      const motorGrid = new Map<string, SegRec[]>();
      const insertGrid = (grid: Map<string, SegRec[]>, seg: SegRec, pad: number) => {
        const x0 = Math.floor((Math.min(seg.ax, seg.bx) - seg.halfW - pad) / ELEV_CELL);
        const x1 = Math.floor((Math.max(seg.ax, seg.bx) + seg.halfW + pad) / ELEV_CELL);
        const z0 = Math.floor((Math.min(seg.az, seg.bz) - seg.halfW - pad) / ELEV_CELL);
        const z1 = Math.floor((Math.max(seg.az, seg.bz) + seg.halfW + pad) / ELEV_CELL);
        for (let gx = x0; gx <= x1; gx++) {
          for (let gz = z0; gz <= z1; gz++) {
            const k = `${gx},${gz}`;
            const b = grid.get(k);
            if (b) b.push(seg);
            else grid.set(k, [seg]);
          }
        }
      };
      for (const r of city.roads) {
        const halfW = Math.max(1.8, roadWidth(r.kind, r.widthM) * 0.5);
        const isElev = isElevatedRoad(r) || Boolean(r.bridge) || r.kind === "steps";
        const isGroundMotor = !isElev && (r.layer ?? 0) === 0 && !/footway|pedestrian|path|steps|cycleway|track/i.test(r.kind);
        if (!isElev && !isGroundMotor) continue;
        for (let i = 1; i < r.points.length; i++) {
          const [ax, az] = r.points[i - 1]!, [bx, bz] = r.points[i]!;
          const seg: SegRec = { ax, az, bx, bz, halfW };
          if (isElev) insertGrid(elevGrid, seg, 3);
          if (isGroundMotor) insertGrid(motorGrid, seg, 2);
        }
      }
      const hitsGrid = (grid: Map<string, SegRec[]>, px: number, pz: number, pad: number): boolean => {
        const bucket = grid.get(`${Math.floor(px / ELEV_CELL)},${Math.floor(pz / ELEV_CELL)}`);
        if (!bucket) return false;
        for (let i = 0; i < bucket.length; i++) {
          const s = bucket[i]!;
          const dx = s.bx - s.ax, dz = s.bz - s.az;
          const l2 = dx * dx + dz * dz;
          const t = l2 > 1e-4 ? Math.max(0, Math.min(1, ((px - s.ax) * dx + (pz - s.az) * dz) / l2)) : 0;
          const lim = s.halfW + pad;
          if ((px - (s.ax + dx * t)) ** 2 + (pz - (s.az + dz * t)) ** 2 < lim * lim) return true;
        }
        return false;
      };
      const placedRoadSignsByName = new Map<string, Array<{ x: number; z: number }>>();
      for (const road of city.roads) {
        const sw = sidewalkWidth(road.kind);
        if (!road.name || !sw || road.bridge || (road.layer ?? 0) !== 0) { yield; continue; }
        const normSignName = road.name.trim();
        let crossed = 14;
        for (let i = 1; i < road.points.length; i++) {
          const a = road.points[i - 1]!, b = road.points[i]!;
          const dx = b[0] - a[0], dz = b[1] - a[1];
          const length = Math.hypot(dx, dz);
          if (length > 1) {
            const ux = dx / length, uz = dz / length;
            const nx = -uz, nz = ux;
            const offset = roadWidth(road.kind, road.widthM) / 2 + Math.max(1.2, sw * 0.78);
            for (; crossed < length; crossed += 128) {
              // Try right sidewalk, then left sidewalk, then shifted along road; never place a pole on any carriageway!
              let placed: { x: number; z: number; nx: number; nz: number } | null = null;
              for (const alongShift of [0, 8, -8]) {
                const dAlong = crossed + alongShift;
                if (dAlong < 4 || dAlong > length - 4) continue;
                for (const sideSign of [1, -1] as const) {
                  const sx = a[0] + dAlong * ux + sideSign * nx * offset;
                  const sz = a[1] + dAlong * uz + sideSign * nz * offset;
                  if (!hitsGrid(elevGrid, sx, sz, 2.4) && !hitsGrid(motorGrid, sx, sz, 1.15)) {
                    placed = { x: sx, z: sz, nx: -sideSign * nx, nz: -sideSign * nz };
                    break;
                  }
                }
                if (placed) break;
              }
              if (!placed) continue;
              // Deduplicate identical road-name signs across split dual-carriageways / adjacent OSM ways (< 92m)
              const priorSameName = placedRoadSignsByName.get(normSignName);
              if (priorSameName?.some((p) => (p.x - placed!.x) ** 2 + (p.z - placed!.z) ** 2 < 92 * 92)) {
                continue;
              }
              if (priorSameName) priorSameName.push({ x: placed.x, z: placed.z });
              else placedRoadSignsByName.set(normSignName, [{ x: placed.x, z: placed.z }]);
              add(index, {
                id: `road:${road.id}:${i}:${crossed.toFixed(1)}`,
                name: road.name,
                x: placed.x,
                z: placed.z,
                nx: placed.nx,
                nz: placed.nz,
                road: true,
              });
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
      if (!result.done) { graphRaf = frames.request(build); return; }
      regions.clear();
      for (const [key, list] of index) regions.set(key, list);
      previousCell = "";
    };
    graphRaf = frames.request(build);
  }
  setCity(base);
  return {
    setCity,
    stats: () => ({ queued: queue.length, warmingSign, retainedFaces: faces.size, faceCacheHits, maxPlaceMs }),
    update(x: number, z: number, enabled: boolean, dt: number) {
      root.visible = enabled;
      if (!enabled) return;
      const cell = `${currentRegion?.()}:${Math.floor(x / 16)},${Math.floor(z / 16)}`;
      if (cell !== previousCell) {
        previousCell = cell;
        const nearby: Sign[] = [];
        for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
          for (const sign of regions.get(keyAt(x + i * CELL, z + j * CELL)) ?? []) {
            if ((sign.x - x) ** 2 + (sign.z - z) ** 2 < 145 ** 2) nearby.push(sign);
          }
        }
        nearby.sort((a, b) => (a.x - x) ** 2 + (a.z - z) ** 2 - (b.x - x) ** 2 - (b.z - z) ** 2);
        const keptRoads: Sign[] = [];
        for (const s of nearby) {
          if (!s.road) continue;
          if (keptRoads.some((k) => k.name.trim() === s.name.trim() && (k.x - s.x) ** 2 + (k.z - s.z) ** 2 < 96 * 96)) continue;
          keptRoads.push(s);
          if (keptRoads.length >= 8) break;
        }
        const kept = [...keptRoads, ...nearby.filter((s) => !s.road).slice(0, 10)];
        const wanted = new Set(kept.map((s) => s.id));
        for (const id of visible.keys()) if (!wanted.has(id)) remove(id);
        queue = kept.filter((s) => !visible.has(s.id));
      }
      // Prepare one sign at a time. Publish its pole collider with the
      // warmed label instead of uploading several canvases in a render frame.
      if (!warmingSign) {
        const next = queue.shift();
        if (next) place(next);
      }
      for (const record of visible.values()) {
        const wall = record.group.userData.wallSign as Sign | undefined;
        if (wall && hasFacade) record.group.visible = hasFacade(wall.id, wall.x, wall.z);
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
      frames.cancel(graphRaf);
      for (const id of visible.keys()) remove(id);
      for (const { material } of faces.values()) {
        material.map?.dispose();
        material.dispose();
      }
      faces.clear();
      pole.dispose();
      metal.dispose();
      root.removeFromParent();
    },
  };
}
