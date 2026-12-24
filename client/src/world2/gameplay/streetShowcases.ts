import * as THREE from "three";
import { PLAYER_HEIGHT, PLAYER_RADIUS, type PhysicsWorld } from "../physics";
import type { Vec3Like } from "./character";
import type { HomeBlueprint, HomeFloorLevel } from "../data/homeDesignerBlueprint";
import {
  cmToWorldXZ,
  getShowcaseBounds,
  getShowcaseSpawnPoint,
  getZhuyahomeShowcase,
  ZHUYAHOME_FLOOR_H,
  type ZhuyahomeShowcaseId,
} from "../data/zhuyahomeShowcases";
import {
  buildZhuyahomeShowcaseScene,
  purgeZhuyahomeCaches,
  type BuildZhuyahomeResult,
} from "../render/zhuyahomeBuilder";
import { createGLTFLoader } from "./modelLoader";
import type { HomeFixtureMatch } from "./interiors";
import { connectShowcaseDoors } from "./showcaseDoors";

const VILLA_EXTERIOR_URL = "./models/world/villa-luxury-envelope.glb";
let villaExteriorPromise: Promise<THREE.Group | null> | null = null;
function loadVillaExteriorTemplate(): Promise<THREE.Group | null> {
  if (!villaExteriorPromise) {
    villaExteriorPromise = createGLTFLoader()
      .loadAsync(VILLA_EXTERIOR_URL)
      .then((gltf) => {
        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = false;
            obj.receiveShadow = true;
          }
        });
        return gltf.scene;
      })
      .catch(() => null);
  }
  return villaExteriorPromise;
}

export interface StreetShowcasePlacement {
  slotId: string;
  showcaseId: ZhuyahomeShowcaseId;
  x: number;
  y: number;
  z: number;
  facadeOverride?: "stucco" | "glass";
  label: string;
}

interface ActiveStreetShowcase {
  placement: StreetShowcasePlacement;
  showcaseData: ReturnType<typeof getZhuyahomeShowcase>;
  built: BuildZhuyahomeResult;
  furnitureMounted: boolean;
  furnitureBuilt: BuildZhuyahomeResult | null;
  colliders: ReturnType<PhysicsWorld["world"]["createCollider"]>[];
  doors: ReturnType<typeof connectShowcaseDoors>;
  boundsWorld: { minX: number; maxX: number; minZ: number; maxZ: number; maxY: number };
  lastStreamedFloor: number | null;
  cancelWarmup: (() => void)[];
  shellWarmQueued: boolean;
}

export interface StreetShowcasesOpts {
  scene: THREE.Scene;
  physics: PhysicsWorld;
  groundHeightAt: (x: number, z: number) => number;
  isWater: (x: number, z: number) => boolean;
  alternateLotCenters: (x: number, z: number) => Array<{ x: number; z: number }>;
  nearestPedestrian?: (at: Vec3Like) => Vec3Like | undefined;
  isBlocked?: (x: number, z: number, radius: number) => boolean;
  warmExterior?: (object: THREE.Object3D) => () => void;
}

export interface StreetShowcases {
  /** Place or replace a 1:1 showcase building directly on the real street (y = groundHeight). */
  placeShowcase(opts: {
    slotId: string;
    showcaseId: ZhuyahomeShowcaseId;
    preferredX: number;
    preferredZ: number;
    facadeOverride?: "stucco" | "glass";
    blueprint?: HomeBlueprint;
    label?: string;
  }): { spawn: Vec3Like; lot: StreetShowcasePlacement } | null;
  /** Place or update the player's home/custom blueprint on the street (villas -> villa district, sets -> rental lot). */
  applyHomeBlueprint(bp: HomeBlueprint, preferredPlot: { x: number; z: number }): { spawn: Vec3Like; lot: StreetShowcasePlacement } | null;
  /** Per-frame update: GTA-style distance furniture streaming (>30m hides interior furniture) + automatic door animations. */
  update(dt: number, playerPos: Vec3Like): void;
  /** True when player is physically inside any street-level 1:1 showcase (triggers tight indoor camera whiskers). */
  isPlayerInside(playerPos: Vec3Like): boolean;
  blocksVegetation(x: number, z: number, radius: number): boolean;
  blocksPedestrian(x: number, z: number, radius: number, movingDoors?: boolean): boolean;
  /** Nearest interactive furniture fixture inside a street-level showcase for [E] sit/lie/cook/work actions. */
  nearFixture(playerPos: Vec3Like): HomeFixtureMatch | null;
  /** Get spawn point inside an existing slot (if placed). */
  getSlotSpawn(slotId: string, floor?: HomeFloorLevel): Vec3Like | null;
  /** Multi-floor elevator info when player is standing inside a real-street 2F/3F showcase building. */
  getActiveMultiFloorInfo(playerPos: Vec3Like): { count: number; currentFloor: number; labels: string[] } | null;
  /** Teleport to a specific floor (0-based) of the real-street showcase building the player is currently inside. */
  teleportActiveFloor(playerPos: Vec3Like, floorIndex: number): Vec3Like | null;
  /** List all active street-level showcase lots (for minimap / teleport / debugging). */
  listSlots(): StreetShowcasePlacement[];
  dispose(): void;
}

const STREAM_FURNITURE_RADIUS_M = 54;
/** Use the authored meter dimensions with the game's 1.80 m player capsule. */
const SHOWCASE_WORLD_SCALE = 1;

export function createStreetShowcases(opts: StreetShowcasesOpts): StreetShowcases {
  const { scene, physics, groundHeightAt, isWater, isBlocked } = opts;
  const root = new THREE.Group();
  root.name = "world2-street-showcases";
  scene.add(root);

  const slots = new Map<string, ActiveStreetShowcase>();

  function findClearLot(prefX: number, prefZ: number, slotId: string, halfW: number, halfD: number) {
    const clearanceR = Math.hypot(halfW, halfD);
    const columns = Math.ceil(halfW / 4) * 2;
    const rows = Math.ceil(halfD / 4) * 2;
    const tryPos = (x: number, z: number) => {
      if (isWater(x, z)) return null;
      for (const existing of slots.values()) {
        if (existing.placement.slotId === slotId) continue;
        const bounds = existing.boundsWorld;
        if (x + halfW + 6 >= bounds.minX && x - halfW - 6 <= bounds.maxX &&
            z + halfD + 6 >= bounds.minZ && z - halfD - 6 <= bounds.maxZ) return null;
      }
      let high = -Infinity;
      let low = Infinity;
      for (let iz = 0; iz <= rows; iz++) for (let ix = 0; ix <= columns; ix++) {
        const sx = x - halfW + ix / columns * halfW * 2;
        const sz = z - halfD + iz / rows * halfD * 2;
        if (isWater(sx, sz)) return null;
        const height = groundHeightAt(sx, sz);
        if (!Number.isFinite(height) || height < -0.5 || height > 24) return null;
        high = Math.max(high, height);
        low = Math.min(low, height);
        if (high - low > 0.65) return null;
      }
      for (const offset of [-1.25, 0, 1.25]) {
        const exitZ = z + halfD + 2.0;
        if (isWater(x + offset, exitZ) || Math.abs(high - groundHeightAt(x + offset, exitZ)) > 0.27) return null;
      }
      if (isBlocked?.(x, z, clearanceR)) return null;
      return { x, y: high + 0.08, z };
    };
    for (const center of [{ x: prefX, z: prefZ }, ...opts.alternateLotCenters(prefX, prefZ)]) {
      const direct = tryPos(center.x, center.z);
      if (direct) return direct;
      for (let r = 14; r <= 406; r += 14) {
        for (let i = 0; i < 16; i++) {
          const ang = (i / 16) * Math.PI * 2;
          const hit = tryPos(center.x + Math.cos(ang) * r, center.z + Math.sin(ang) * r);
          if (hit) return hit;
        }
      }
    }
    return null;
  }

  function removeSlot(slotId: string) {
    const existing = slots.get(slotId);
    if (!existing) return;
    slots.delete(slotId);
    for (const cancel of existing.cancelWarmup) cancel();
    for (const c of existing.colliders) {
      try {
        physics.world.removeCollider(c, true);
      } catch {}
    }
    if (existing.furnitureBuilt) {
      root.remove(existing.furnitureBuilt.group);
      existing.furnitureBuilt.dispose();
    }
    root.remove(existing.built.group);
    existing.built.dispose();
  }

  function findEntryPoint(sc: NonNullable<ReturnType<typeof getZhuyahomeShowcase>>, built: BuildZhuyahomeResult) {
    const start = getShowcaseSpawnPoint(sc);
    const firstFloor = sc.floors[0] ?? [];
    const clearance = PLAYER_RADIUS / SHOWCASE_WORLD_SCALE + 0.12;
    const free = (x: number, z: number) => {
      const inRoom = firstFloor.some((room) => {
        if (room.id === "stair") return false;
        const [minX, minZ] = cmToWorldXZ(room.x, room.y, built.bounds);
        const [maxX, maxZ] = cmToWorldXZ(room.x + room.w, room.y + room.d, built.bounds);
        return x > minX + clearance && x < maxX - clearance && z > minZ + clearance && z < maxZ - clearance;
      });
      return inRoom && !built.colliders.some((box) => {
        if (box.cy + box.hy < 0.07 || box.cy - box.hy > PLAYER_HEIGHT / SHOWCASE_WORLD_SCALE + 0.04) return false;
        const dx = x - box.cx;
        const dz = z - box.cz;
        const angle = box.yaw ?? 0;
        const along = dx * Math.cos(angle) - dz * Math.sin(angle);
        const across = dx * Math.sin(angle) + dz * Math.cos(angle);
        return Math.abs(along) < box.hx + clearance && Math.abs(across) < box.hz + clearance;
      });
    };
    const hasExit = (x: number, z: number) => free(x, z) &&
      [[0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]].some(([dx, dz]) => free(x + dx!, z + dz!));
    if (hasExit(start.x, start.z)) return start;
    for (let radius = 0.4; radius <= 5; radius += 0.4) {
      for (let i = 0; i < 16; i++) {
        const angle = i * Math.PI / 8;
        const x = start.x + radius * Math.cos(angle);
        const z = start.z + radius * Math.sin(angle);
        if (hasExit(x, z)) return { x, z };
      }
    }
    return null;
  }

  function placeShowcase(p: {
    slotId: string;
    showcaseId: ZhuyahomeShowcaseId;
    preferredX: number;
    preferredZ: number;
    facadeOverride?: "stucco" | "glass";
    blueprint?: HomeBlueprint;
    label?: string;
  }) {
    const rawSc = getZhuyahomeShowcase(p.showcaseId, p.blueprint);
    if (!rawSc) return null;

    const prev = slots.get(p.slotId);
    const keepCoords = prev && prev.placement.showcaseId === p.showcaseId
      ? { x: prev.placement.x, y: prev.placement.y, z: prev.placement.z }
      : null;

    const sc =
      (p.showcaseId === "villa_pbr" || p.showcaseId === "villa_glass") && p.facadeOverride
        ? {
            ...rawSc,
            exterior: {
              ...rawSc.exterior,
              facadeSystem: p.facadeOverride === "glass" ? ("curtain-wall" as const) : ("punched-window" as const),
            },
          }
        : rawSc;

    const S = SHOWCASE_WORLD_SCALE;
    const bounds = getShowcaseBounds(sc);
    const halfW = Math.max(bounds.centerXCm - bounds.minXCm, bounds.maxXCm - bounds.centerXCm) * S / 100 + 1.2;
    const halfD = Math.max(bounds.centerYCm - bounds.minYCm, bounds.maxYCm - bounds.centerYCm) * S / 100 + 1.2;
    const lotPos = findClearLot(keepCoords?.x ?? p.preferredX, keepCoords?.z ?? p.preferredZ, p.slotId, halfW, halfD);
    if (!lotPos) return null;

    // Build lightweight outdoor architectural shell ONLY (includeFurniture: false -> ZERO 2M+ interior GLB triangles
    // or textures loaded while the player is outdoors! Interior furniture lazily mounts on entry and disposes on exit.)
    const built = buildZhuyahomeShowcaseScene({
      showcase: sc,
      includeRoof: true,
      includeGround: false,
      collectPhysics: true,
      includeFurniture: false,
    });
    const entry = findEntryPoint(sc, built);
    if (!entry) {
      built.dispose();
      return null;
    }
    removeSlot(p.slotId);
    built.group.position.set(lotPos.x, lotPos.y, lotPos.z);
    built.group.scale.setScalar(S);

    // Deep architectural stone plinth under the building footprint so sloped terrain never leaves a gap or clips the 1F floor
    const apronW = (built.bounds.maxXCm - built.bounds.minXCm) / 100 + 2.4;
    const apronD = (built.bounds.maxYCm - built.bounds.minYCm) / 100 + 2.4;
    const apronCx = ((built.bounds.minXCm + built.bounds.maxXCm) / 2 - built.bounds.centerXCm) / 100;
    const apronCz = ((built.bounds.minYCm + built.bounds.maxYCm) / 2 - built.bounds.centerYCm) / 100;
    const apronH = 0.90;
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(apronW, apronH, apronD),
      new THREE.MeshStandardMaterial({ color: "#C8C4BC", roughness: 0.86, metalness: 0.02 }),
    );
    apron.position.set(apronCx, -apronH / 2, apronCz);
    apron.receiveShadow = true;
    built.group.add(apron);

    const cancelWarmup: (() => void)[] = [];
    // Mount bespoke Blender photorealistic cantilevered luxury villa architectural envelope
    // (travertine eaves, warm cedar louvers, bronze fascia, rooftop pergola, courtyard infinity pool)
    // around villa_pbr / villa_glass so the exterior looks like a real Shenzhen Bay / HK Peak villa!
    if (p.showcaseId === "villa_pbr" || p.showcaseId === "villa_glass") {
      const footprintW = Math.max(8, (built.bounds.maxXCm - built.bounds.minXCm) / 100);
      const footprintD = Math.max(7, (built.bounds.maxYCm - built.bounds.minYCm) / 100);
      const targetGroup = built.group;
      void loadVillaExteriorTemplate().then((tpl) => {
        if (!tpl || !targetGroup.parent) return;
        const env = tpl.clone(true);
        env.name = "luxury-villa-blender-envelope";
        // Unit envelope in Blender is 15.8m wide x 11.6m deep x 6.75m tall (2 stories)
        env.scale.set(footprintW / 15.8, (ZHUYAHOME_FLOOR_H * 2) / 6.75, footprintD / 11.6);
        env.position.set(apronCx, 0, apronCz);
        if (opts.warmExterior) cancelWarmup.push(opts.warmExterior(env));
        targetGroup.add(env);
      });
    }

    // Start with all interior furniture hidden until player approaches within doorway range or enters,
    // and disable expensive real-time shadow-casting on showcase interior/shell meshes so street gameplay stays 60+ FPS!
    built.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = false;
      }
    });
    for (const fg of built.floorFurnitureGroups) {
      if (fg) fg.visible = false;
    }

    const warmAtStartup = p.showcaseId === "villa_pbr" || p.showcaseId === "villa_glass" || p.showcaseId === "set_cafe";
    if (warmAtStartup && opts.warmExterior) cancelWarmup.push(opts.warmExterior(built.group));
    root.add(built.group);

    // Register Rapier colliders in real street world coordinates (uniformly scaled by S)!
    const colliders: ReturnType<PhysicsWorld["world"]["createCollider"]>[] = [];
    // Solid foundation floor slab
    colliders.push(
      physics.world.createCollider(
        physics.rapier.ColliderDesc.cuboid((apronW * S) / 2, 0.18 * S, (apronD * S) / 2).setTranslation(
          lotPos.x + apronCx * S,
          lotPos.y - 0.18 * S,
          lotPos.z + apronCz * S,
        ),
      ),
    );
    for (const c of built.colliders) {
      const shape = physics.rapier.ColliderDesc.cuboid(Math.max(0.03, c.hx * S), Math.max(0.03, c.hy * S), Math.max(0.03, c.hz * S))
        .setTranslation(lotPos.x + c.cx * S, lotPos.y + c.cy * S, lotPos.z + c.cz * S);
      if (c.yaw) shape.setRotation({ x: 0, y: Math.sin(c.yaw / 2), z: 0, w: Math.cos(c.yaw / 2) });
      const col = physics.world.createCollider(shape);
      if (c.label === "stair_landing") {
        physics.markWalkableSlope(col);
      } else if (
        c.label?.startsWith("wall_") ||
        c.label?.startsWith("floor_") ||
        c.label === "rooftop_slab" ||
        c.label === "rooftop_rail"
      ) {
        physics.markBuildingCollider(col);
      }
      colliders.push(col);
    }
    for (const r of built.ramps) {
      const scaledVerts = new Float32Array(r.vertices.length);
      for (let vi = 0; vi < r.vertices.length; vi++) scaledVerts[vi] = r.vertices[vi]! * S;
      const rampCol = physics.world.createCollider(
        physics.rapier.ColliderDesc.trimesh(
          scaledVerts,
          r.indices,
          physics.rapier.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED,
        )
          .setTranslation(lotPos.x, lotPos.y, lotPos.z)
          .setFriction(0.85),
      );
      physics.markWalkableSlope(rampCol);
      colliders.push(rampCol);
    }
    const doors = connectShowcaseDoors(physics, built.doors, colliders);

    const placement: StreetShowcasePlacement = {
      slotId: p.slotId,
      showcaseId: p.showcaseId,
      x: lotPos.x,
      y: lotPos.y,
      z: lotPos.z,
      facadeOverride: p.facadeOverride,
      label: p.label ?? sc.name,
    };

    const minX = lotPos.x + ((built.bounds.minXCm - built.bounds.centerXCm) / 100) * S;
    const maxX = lotPos.x + ((built.bounds.maxXCm - built.bounds.centerXCm) / 100) * S;
    const minZ = lotPos.z + ((built.bounds.minYCm - built.bounds.centerYCm) / 100) * S;
    const maxZ = lotPos.z + ((built.bounds.maxYCm - built.bounds.centerYCm) / 100) * S;
    const maxY = lotPos.y + sc.floors.length * ZHUYAHOME_FLOOR_H * S + 0.5;

    slots.set(p.slotId, {
      placement,
      showcaseData: sc,
      built,
      furnitureMounted: false,
      furnitureBuilt: null,
      colliders,
      doors,
      boundsWorld: { minX, maxX, minZ, maxZ, maxY },
      lastStreamedFloor: null,
      cancelWarmup,
      shellWarmQueued: warmAtStartup,
    });

    const bCount = sc.basementFloors ?? 0;
    const entrySpawn = bCount > 0
      ? { x: lotPos.x, y: lotPos.y + bCount * ZHUYAHOME_FLOOR_H * S + 0.08, z: lotPos.z + 2.6 }
      : { x: lotPos.x + entry.x * S, y: lotPos.y + 0.05, z: lotPos.z + entry.z * S };
    return {
      spawn: entrySpawn,
      lot: placement,
    };
  }

  function applyHomeBlueprint(bp: HomeBlueprint, preferredPlot: { x: number; z: number }) {
    const id = bp.floorplanId;
    const scId: ZhuyahomeShowcaseId =
      id === "villa_pbr" || id === "villa_glass" || id === "set_cafe" || id === "set_office" || id === "set_restaurant"
        ? id
        : "villa_pbr";
    const isVilla = scId === "villa_pbr" || scId === "villa_glass";
    const slotId = isVilla ? "villa_home" : `street_${scId}`;
    const res = placeShowcase({
      slotId,
      showcaseId: scId,
      preferredX: preferredPlot.x,
      preferredZ: preferredPlot.z,
      facadeOverride: isVilla ? bp.facadeStyle : undefined,
      blueprint: bp,
    });
    if (!res) return null;
    const S = SHOWCASE_WORLD_SCALE;
    if (isVilla && bp.floor === "2F") {
      return {
        ...res,
        spawn: { x: res.lot.x, y: res.lot.y + ZHUYAHOME_FLOOR_H * S + 0.05, z: res.lot.z - 0.1 },
      };
    }
    if (isVilla && bp.floor === "rooftop") {
      return {
        ...res,
        spawn: { x: res.lot.x, y: res.lot.y + ZHUYAHOME_FLOOR_H * 2 * S + 0.05, z: res.lot.z - 0.1 },
      };
    }
    return res;
  }

  function update(dt: number, playerPos: Vec3Like) {
    const S = SHOWCASE_WORLD_SCALE;
    const floorH = ZHUYAHOME_FLOOR_H * S;
    const playerInsideAny = isPlayerInside(playerPos);
    for (const active of slots.values()) {
      const { placement, built, boundsWorld } = active;
      const dist = Math.hypot(playerPos.x - placement.x, playerPos.z - placement.z);
      if (!active.shellWarmQueued && opts.warmExterior && dist < 180) {
        active.shellWarmQueued = true;
        active.cancelWarmup.push(opts.warmExterior(built.group));
      }
      const insideThis =
        playerPos.x >= boundsWorld.minX - 1.2 &&
        playerPos.x <= boundsWorld.maxX + 1.2 &&
        playerPos.z >= boundsWorld.minZ - 1.2 &&
        playerPos.z <= boundsWorld.maxZ + 1.2 &&
        playerPos.y >= placement.y - 1.5 &&
        playerPos.y <= boundsWorld.maxY + 2.0;
      // Mount interior furniture ONLY while physically inside this building (plus 1.2m doorstep buffer);
      // the instant the player steps outdoors (!insideThis), IMMEDIATELY dispose & free all interior VRAM!
      const wantsFurniture = insideThis;
      const shouldUnloadFurniture = !insideThis;
      if (wantsFurniture && !active.furnitureMounted && active.showcaseData) {
        const furnBuilt = buildZhuyahomeShowcaseScene({
          showcase: active.showcaseData,
          includeRoof: false,
          includeGround: false,
          collectPhysics: false,
          includeFurniture: true,
          onlyFurniture: true,
          placementDoors: built.doors,
          seatFixtures: built.fixtures,
        });
        furnBuilt.group.position.copy(built.group.position);
        furnBuilt.group.scale.copy(built.group.scale);
        furnBuilt.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh) obj.castShadow = false;
        });
        root.add(furnBuilt.group);
        active.furnitureBuilt = furnBuilt;
        active.furnitureMounted = true;
        active.lastStreamedFloor = null;
      } else if (shouldUnloadFurniture && active.furnitureMounted && active.furnitureBuilt) {
        root.remove(active.furnitureBuilt.group);
        active.furnitureBuilt.dispose();
        active.furnitureBuilt = null;
        active.furnitureMounted = false;
        active.lastStreamedFloor = null;
        let anyMounted = false;
        for (const s of slots.values()) {
          if (s.furnitureMounted) {
            anyMounted = true;
            break;
          }
        }
        if (!anyMounted) purgeZhuyahomeCaches();
      }

      const near = insideThis || (!playerInsideAny && dist <= 11);
      // Cull distant showcase shells (>75m outdoors, or other showcases while indoors)
      built.group.visible = playerInsideAny ? insideThis : dist <= 75;
      const furnSource = active.furnitureBuilt;
      if (furnSource) {
        furnSource.group.visible = near;
        const py = playerPos.y - placement.y;
        const maxFloor = Math.max(0, (active.showcaseData?.floors.length ?? 1) - 1);
        const curFloor = near
          ? Math.max(0, Math.min(maxFloor, Math.floor((py + floorH * 0.35) / floorH)))
          : -1;
        if (curFloor !== active.lastStreamedFloor) {
          active.lastStreamedFloor = curFloor;
          for (let fi = 0; fi < furnSource.floorFurnitureGroups.length; fi++) {
            const fg = furnSource.floorFurnitureGroups[fi];
            if (fg) fg.visible = curFloor >= 0 && fi === curFloor;
          }
        }
        if (curFloor >= 0 && furnSource.roomFurnitureBuckets.length) {
          const lx = (playerPos.x - placement.x) / S;
          const lz = (playerPos.z - placement.z) / S;
          for (const bucket of furnSource.roomFurnitureBuckets) {
            if (bucket.floorIndex !== curFloor) continue;
            const dx = lx < bucket.minX ? bucket.minX - lx : lx > bucket.maxX ? lx - bucket.maxX : 0;
            const dz = lz < bucket.minZ ? bucket.minZ - lz : lz > bucket.maxZ ? lz - bucket.maxZ : 0;
            bucket.group.visible = dx * dx + dz * dz <= 38.0 * 38.0;
          }
        }
      }
      active.doors.update(dt, near ? playerPos : undefined, dist < 42 ? opts.nearestPedestrian : undefined);
    }
  }

  function isPlayerInside(playerPos: Vec3Like): boolean {
    for (const active of slots.values()) {
      const b = active.boundsWorld;
      if (
        playerPos.x >= b.minX - 0.3 &&
        playerPos.x <= b.maxX + 0.3 &&
        playerPos.z >= b.minZ - 0.3 &&
        playerPos.z <= b.maxZ + 0.3 &&
        playerPos.y >= active.placement.y - 0.5 &&
        playerPos.y <= b.maxY
      ) {
        return true;
      }
    }
    return false;
  }

  function blocksVegetation(x: number, z: number, radius: number): boolean {
    for (const { boundsWorld: b } of slots.values()) {
      const dx = Math.max(b.minX - x, 0, x - b.maxX);
      const dz = Math.max(b.minZ - z, 0, z - b.maxZ);
      if (dx * dx + dz * dz <= (radius + 0.8) ** 2) return true;
    }
    return false;
  }

  function blocksPedestrian(x: number, z: number, radius: number, movingDoors = true): boolean {
    const pad = Math.min(radius, 0.29);
    for (const { placement, boundsWorld, built, doors } of slots.values()) {
      if (x < boundsWorld.minX - pad || x > boundsWorld.maxX + pad || z < boundsWorld.minZ - pad || z > boundsWorld.maxZ + pad) continue;
      const lx = (x - placement.x) / SHOWCASE_WORLD_SCALE;
      const lz = (z - placement.z) / SHOWCASE_WORLD_SCALE;
      const dy = pad / SHOWCASE_WORLD_SCALE;
      for (const shape of built.colliders) {
        if (shape.cy - shape.hy > 1.5 || shape.cy + shape.hy < 0.25) continue;
        const dx = lx - shape.cx;
        const dz = lz - shape.cz;
        const cos = Math.cos(shape.yaw ?? 0);
        const sin = Math.sin(shape.yaw ?? 0);
        if (Math.abs(dx * cos - dz * sin) < shape.hx + dy && Math.abs(dx * sin + dz * cos) < shape.hz + dy) return true;
      }
      if (movingDoors && doors.blocksWalkAt(x, placement.y + 0.9, z, pad)) return true;
    }
    return false;
  }

  function nearFixture(playerPos: Vec3Like): HomeFixtureMatch | null {
    const S = SHOWCASE_WORLD_SCALE;
    let bestDist = Infinity;
    let bestMatch: HomeFixtureMatch | null = null;
    for (const active of slots.values()) {
      const { placement, built } = active;
      if (Math.hypot(playerPos.x - placement.x, playerPos.z - placement.z) > STREAM_FURNITURE_RADIUS_M) continue;
      const lx = (playerPos.x - placement.x) / S;
      const ly = (playerPos.y - placement.y) / S;
      const lz = (playerPos.z - placement.z) / S;
      for (const fx of built.fixtures) {
        if (Math.abs(ly - fx.y) > 1.6) continue;
        if ((fx.id === "sofa" || fx.id === "chair") && (!fx.seat || !active.furnitureMounted)) continue;
        const d = Math.hypot(lx - fx.x, lz - fx.z);
        if (d > fx.radius + 1.15 || d >= bestDist) continue;
        bestDist = d;
        const wx = placement.x + fx.x * S;
        const wz = placement.z + fx.z * S;
        const fy = placement.y + fx.y * S;
        const exitX = wx + Math.sin(fx.seatYaw) * 1.35;
        const exitZ = wz + Math.cos(fx.seatYaw) * 1.35;
        const measured = fx.seat;
        const seat = measured && {
          x: placement.x + measured.x * S, z: placement.z + measured.z * S, floorY: fy,
          seatY: placement.y + measured.y * S, yaw: measured.yaw,
          footTarget: { x: placement.x + measured.footX * S, z: placement.z + measured.footZ * S },
          exitX: placement.x + measured.footX * S + Math.sin(measured.yaw) * 0.42,
          exitZ: placement.z + measured.footZ * S + Math.cos(measured.yaw) * 0.42,
        };
        if (fx.id === "sofa") {
          // Seat deeply back against sofa backrest/pillows (-0.22m backward from center, height 0.48m) to compensate for sitAtSeat forward hip offset!
          bestMatch = {
            id: "sofa", label: fx.label, emoji: "🛋️", actionLabel: "坐下休息",
            seat,
          };
        } else if (fx.id === "bed") {
          bestMatch = {
            id: "bed", label: fx.label, emoji: "🛏️", actionLabel: "躺下休息睡觉",
            seat: { x: wx, z: wz, floorY: fy + 0.62, seatY: fy + 0.66, yaw: fx.seatYaw, exitX: wx + 1.9, exitZ: wz },
          };
        } else if (fx.id === "chair") {
          bestMatch = {
            id: "chair", label: fx.label, emoji: "🪑", actionLabel: "落座",
            seat,
          };
        } else if (fx.id === "desk") {
          bestMatch = {
            id: "desk", label: fx.label, emoji: "💻", actionLabel: "使用桌台",
            seat: { x: wx + Math.sin(fx.seatYaw) * 0.8, z: wz + Math.cos(fx.seatYaw) * 0.8, floorY: fy, seatY: fy + 0.52, yaw: fx.seatYaw + Math.PI, exitX, exitZ },
          };
        } else if (fx.id === "kitchen") {
          bestMatch = { id: "kitchen", label: fx.label, emoji: "🍳", actionLabel: "制作餐饮" };
        } else if (fx.id === "bath") {
          bestMatch = { id: "bath", label: fx.label, emoji: "🛁", actionLabel: "使用卫浴" };
        } else if (fx.id === "tv") {
          bestMatch = { id: "tv", label: fx.label, emoji: "📺", actionLabel: "观看影音" };
        } else if (fx.id === "retail_seafood") {
          bestMatch = { id: "retail_seafood", label: fx.label, emoji: "🦞", actionLabel: "挑选生猛海鲜" };
        } else if (fx.id === "retail_produce") {
          bestMatch = { id: "retail_produce", label: fx.label, emoji: "🍎", actionLabel: "挑选生鲜蔬果" };
        } else if (fx.id === "retail_fridge") {
          bestMatch = { id: "retail_fridge", label: fx.label, emoji: "🥤", actionLabel: "拿取冰镇冷饮" };
        } else if (fx.id === "retail_oden") {
          bestMatch = { id: "retail_oden", label: fx.label, emoji: "🍢", actionLabel: "选购关东煮 / 结账" };
        } else if (fx.id === "retail_gondola") {
          bestMatch = { id: "retail_gondola", label: fx.label, emoji: "🛍️", actionLabel: "选购零食日百" };
        } else if (fx.id === "retail_cart") {
          bestMatch = { id: "retail_cart", label: fx.label, emoji: "🛒", actionLabel: "取用 / 归还购物车" };
        } else if (fx.id === "retail_fashion") {
          bestMatch = { id: "retail_fashion", label: fx.label, emoji: "👗", actionLabel: "试穿与选购成衣" };
        } else if (fx.id === "retail_luxury") {
          bestMatch = { id: "retail_luxury", label: fx.label, emoji: "💎", actionLabel: "鉴赏高奢珠宝腕表" };
        } else if (fx.id === "retail_cosmetics") {
          bestMatch = { id: "retail_cosmetics", label: fx.label, emoji: "💄", actionLabel: "专柜试香与选购" };
        } else if (fx.id === "retail_bookstore") {
          bestMatch = { id: "retail_bookstore", label: fx.label, emoji: "📚", actionLabel: "翻阅与选购好书" };
        } else if (fx.id === "retail_kiosk") {
          bestMatch = { id: "retail_kiosk", label: fx.label, emoji: "🗺️", actionLabel: "查看商场楼层导视" };
        } else if (fx.id === "retail_cashier") {
          bestMatch = { id: "retail_cashier", label: fx.label, emoji: "🧾", actionLabel: "扫码结算购物车" };
        } else if (fx.id === "venue_clinic") {
          bestMatch = { id: "venue_clinic", label: fx.label, emoji: "🏥", actionLabel: "挂号体检 / 诊疗回血" };
        } else if (fx.id === "venue_pharmacy") {
          bestMatch = { id: "venue_pharmacy", label: fx.label, emoji: "💊", actionLabel: "处方取药 / 营养补给" };
        } else if (fx.id === "venue_cinema") {
          bestMatch = { id: "venue_cinema", label: fx.label, emoji: "🍿", actionLabel: "购影票 / 买爆米花套餐" };
        } else if (fx.id === "venue_casino") {
          bestMatch = { id: "venue_casino", label: fx.label, emoji: "🎰", actionLabel: "筹码下注开局" };
        } else if (fx.id === "venue_esports") {
          bestMatch = { id: "venue_esports", label: fx.label, emoji: "🎮", actionLabel: "上机开黑排位" };
        } else if (fx.id === "venue_ktv") {
          bestMatch = { id: "venue_ktv", label: fx.label, emoji: "🎤", actionLabel: "点歌欢唱粤语金曲" };
        } else if (fx.id === "venue_gym") {
          bestMatch = { id: "venue_gym", label: fx.label, emoji: "🏋️", actionLabel: "有氧/力量燃脂训练" };
        } else if (fx.id === "venue_dojo") {
          bestMatch = { id: "venue_dojo", label: fx.label, emoji: "🥋", actionLabel: "咏春木人桩对练" };
        } else if (fx.id === "venue_diner") {
          bestMatch = { id: "venue_diner", label: fx.label, emoji: "🔥", actionLabel: "点现炒镬气粤菜" };
        } else if (fx.id === "venue_dimsum") {
          bestMatch = { id: "venue_dimsum", label: fx.label, emoji: "🥟", actionLabel: "推车自选广式点心" };
        } else if (fx.id === "venue_hotel") {
          bestMatch = { id: "venue_hotel", label: fx.label, emoji: "🛎️", actionLabel: "办理五星级酒店入住" };
        } else if (fx.id === "venue_barber") {
          bestMatch = { id: "venue_barber", label: fx.label, emoji: "💈", actionLabel: "洗剪吹与潮流造型" };
        } else if (fx.id === "venue_showroom") {
          bestMatch = { id: "venue_showroom", label: fx.label, emoji: "🏎️", actionLabel: "赏车与预约试驾" };
        } else if (fx.id === "venue_ev_charge") {
          bestMatch = { id: "venue_ev_charge", label: fx.label, emoji: "⚡", actionLabel: "新能源 800V 极速超充" };
        } else if (fx.id === "venue_car_wash") {
          bestMatch = { id: "venue_car_wash", label: fx.label, emoji: "🚿", actionLabel: "全自动精洗打蜡" };
        } else if (fx.id === "venue_bank") {
          bestMatch = { id: "venue_bank", label: fx.label, emoji: "🏦", actionLabel: "银行柜台 / 领理财分红" };
        } else if (fx.id === "venue_police") {
          bestMatch = { id: "venue_police", label: fx.label, emoji: "🚓", actionLabel: "110 便民咨询 / 缴罚" };
        } else if (fx.id === "venue_court") {
          bestMatch = { id: "venue_court", label: fx.label, emoji: "⚖️", actionLabel: "旁听公开庭审" };
        } else if (fx.id === "venue_school") {
          bestMatch = { id: "venue_school", label: fx.label, emoji: "🎓", actionLabel: "听公开课 / 创客实验" };
        } else if (fx.id === "venue_transit") {
          bestMatch = { id: "venue_transit", label: fx.label, emoji: "✈️", actionLabel: "自助值机 / 刷卡过闸" };
        }
      }
    }
    return bestMatch;
  }

  function getSlotSpawn(slotId: string, floor?: HomeFloorLevel): Vec3Like | null {
    const S = SHOWCASE_WORLD_SCALE;
    const active = slots.get(slotId);
    if (!active) return null;
    const sc = active.showcaseData;
    if (!sc) return null;
    const bCount = sc.basementFloors ?? 0;
    const defaultEntryFloor = bCount > 0 ? Math.min(bCount, sc.floors.length - 1) : 0;
    if (floor === "2F") return { x: active.placement.x, y: active.placement.y + (defaultEntryFloor + 1) * ZHUYAHOME_FLOOR_H * S + 0.08, z: active.placement.z + 2.2 };
    if (floor === "rooftop") return { x: active.placement.x, y: active.placement.y + (sc.floors.length - 1) * ZHUYAHOME_FLOOR_H * S + 0.08, z: active.placement.z + 2.2 };
    if (defaultEntryFloor > 0) {
      return {
        x: active.placement.x,
        y: active.placement.y + defaultEntryFloor * ZHUYAHOME_FLOOR_H * S + 0.08,
        z: active.placement.z + 2.6,
      };
    }
    const entry = findEntryPoint(sc, active.built);
    return entry ? { x: active.placement.x + entry.x * S, y: active.placement.y + 0.05, z: active.placement.z + entry.z * S } : null;
  }

  function findActiveInside(playerPos: Vec3Like): ActiveStreetShowcase | null {
    for (const active of slots.values()) {
      const b = active.boundsWorld;
      if (
        playerPos.x >= b.minX - 0.5 &&
        playerPos.x <= b.maxX + 0.5 &&
        playerPos.z >= b.minZ - 0.5 &&
        playerPos.z <= b.maxZ + 0.5 &&
        playerPos.y >= active.placement.y - 1.0 &&
        playerPos.y <= b.maxY + 1.5
      ) {
        return active;
      }
    }
    return null;
  }

  function getActiveMultiFloorInfo(playerPos: Vec3Like) {
    const active = findActiveInside(playerPos);
    const sc = active?.showcaseData;
    if (!active || !sc || sc.floors.length < 2) return null;
    const relY = Math.max(0, playerPos.y - active.placement.y);
    const currentFloor = Math.max(0, Math.min(sc.floors.length - 1, Math.round(relY / (ZHUYAHOME_FLOOR_H * SHOWCASE_WORLD_SCALE))));
    const labels = sc.floors.map((floorRooms, fi) => {
      const candidates = floorRooms.filter((r) => r.id !== "stair");
      const mainRoom =
        candidates.find((r) => r.id === "living" || r.id === "hallway") ??
        candidates.sort((a, b) => b.w * b.d - a.w * a.d)[0] ??
        floorRooms[0];
      const bCount = sc.basementFloors ?? 0;
      const defaultTag = sc.id === "set_parking"
        ? `B${fi + 1}`
        : fi < bCount
          ? `B${bCount - fi}`
          : bCount > 0
            ? `L${fi - bCount + 1}`
            : `${fi + 1}F`;
      const cleanName = mainRoom?.name?.replace(/^(?:[1-9]F|L[1-9]|B[1-9])\s*/i, "").slice(0, 7) ?? "";
      return cleanName ? `${defaultTag} ${cleanName}` : defaultTag;
    });
    return { count: sc.floors.length, currentFloor, labels };
  }

  function teleportActiveFloor(playerPos: Vec3Like, floorIndex: number): Vec3Like | null {
    const active = findActiveInside(playerPos);
    const sc = active?.showcaseData;
    if (!active || !sc || floorIndex < 0 || floorIndex >= sc.floors.length) return null;
    const S = SHOWCASE_WORLD_SCALE;
    if (floorIndex === 0 && !(sc.basementFloors && sc.basementFloors > 0)) {
      const entry = findEntryPoint(sc, active.built);
      return entry
        ? { x: active.placement.x + entry.x * S, y: active.placement.y + 0.06, z: active.placement.z + entry.z * S }
        : { x: active.placement.x, y: active.placement.y + 0.06, z: active.placement.z };
    }
    const floorRooms = sc.floors[floorIndex]!;
    const candidates = floorRooms.filter((r) => r.id !== "stair");
    const mainRoom =
      candidates.find((r) => r.id === "living" || r.id === "hallway") ??
      candidates.sort((a, b) => b.w * b.d - a.w * a.d)[0] ??
      floorRooms[0];
    const bounds = active.built.bounds;
    const rx = mainRoom ? (mainRoom.x + mainRoom.w / 2 - bounds.centerXCm) / 100 : 0;
    const rz = mainRoom ? (mainRoom.y + mainRoom.d * 0.68 - bounds.centerYCm) / 100 : 2.2;
    return {
      x: active.placement.x + rx * S,
      y: active.placement.y + floorIndex * ZHUYAHOME_FLOOR_H * S + 0.08,
      z: active.placement.z + rz * S,
    };
  }

  return {
    placeShowcase,
    applyHomeBlueprint,
    update,
    isPlayerInside,
    blocksVegetation,
    blocksPedestrian,
    nearFixture,
    getSlotSpawn,
    getActiveMultiFloorInfo,
    teleportActiveFloor,
    listSlots: () => [...slots.values()].map((s) => s.placement),
    dispose() {
      for (const id of [...slots.keys()]) removeSlot(id);
      scene.remove(root);
    },
  };
}
