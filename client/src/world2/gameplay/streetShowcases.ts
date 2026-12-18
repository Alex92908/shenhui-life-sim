import * as THREE from "three";
import type { PhysicsWorld } from "../physics";
import type { Vec3Like } from "./character";
import type { HomeBlueprint, HomeFloorLevel } from "../data/homeDesignerBlueprint";
import {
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

const VILLA_EXTERIOR_URL = "./models/world/villa-luxury-exterior.glb?v=2";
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
  boundsWorld: { minX: number; maxX: number; minZ: number; maxZ: number; maxY: number };
  lastStreamedFloor: number | null;
  cancelWarmup: (() => void)[];
  shellWarmQueued: boolean;
}

export interface StreetShowcasesOpts {
  scene: THREE.Scene;
  physics: PhysicsWorld;
  groundHeightAt: (x: number, z: number) => number;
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
    label?: string;
  }): { spawn: Vec3Like; lot: StreetShowcasePlacement } | null;
  /** Place or update the player's home/custom blueprint on the street (villas -> villa district, sets -> rental lot). */
  applyHomeBlueprint(bp: HomeBlueprint, preferredPlot: { x: number; z: number }): { spawn: Vec3Like; lot: StreetShowcasePlacement } | null;
  /** Per-frame update: GTA-style distance furniture streaming (>30m hides interior furniture) + automatic door animations. */
  update(dt: number, playerPos: Vec3Like): void;
  /** True when player is physically inside any street-level 1:1 showcase (triggers tight indoor camera whiskers). */
  isPlayerInside(playerPos: Vec3Like): boolean;
  /** Nearest interactive furniture fixture inside a street-level showcase for [E] sit/lie/cook/work actions. */
  nearFixture(playerPos: Vec3Like): HomeFixtureMatch | null;
  /** Get spawn point inside an existing slot (if placed). */
  getSlotSpawn(slotId: string, floor?: HomeFloorLevel): Vec3Like | null;
  /** List all active street-level showcase lots (for minimap / teleport / debugging). */
  listSlots(): StreetShowcasePlacement[];
  dispose(): void;
}

const STREAM_FURNITURE_RADIUS_M = 34;
/** #world2's third-person hero is ~2.20m tall (vs 1.72m real human). Scaling the 1:1 metric showcase by 1.28x matches door height (2.8m), ceiling (3.6m), sofas, beds, and desks proportionally to the hero! */
const SHOWCASE_WORLD_SCALE = 1.28;

export function createStreetShowcases(opts: StreetShowcasesOpts): StreetShowcases {
  const { scene, physics, groundHeightAt, isBlocked } = opts;
  const root = new THREE.Group();
  root.name = "world2-street-showcases";
  scene.add(root);

  const slots = new Map<string, ActiveStreetShowcase>();

  function findClearLot(prefX: number, prefZ: number, clearanceR: number): { x: number; y: number; z: number } {
    // Try preferred position first, then expanding spiral rings until clear of buildings & water
    const tryPos = (x: number, z: number) => {
      if (isBlocked && isBlocked(x, z, clearanceR)) return null;
      // Avoid overlapping or crowding another already-placed street showcase's entrance
      for (const existing of slots.values()) {
        const dx = x - existing.placement.x;
        const dz = z - existing.placement.z;
        if (Math.hypot(dx, dz) < clearanceR + 36) return null;
      }
      const y = groundHeightAt(x, z);
      if (!Number.isFinite(y) || y < -0.5 || y > 24) return null;
      return { x, y, z };
    };

    const direct = tryPos(prefX, prefZ);
    if (direct) return direct;

    for (let r = 14; r <= 360; r += 14) {
      const steps = 16;
      for (let i = 0; i < steps; i++) {
        const ang = (i / steps) * Math.PI * 2;
        const hit = tryPos(prefX + Math.cos(ang) * r, prefZ + Math.sin(ang) * r);
        if (hit) return hit;
      }
    }
    return { x: prefX, y: Math.max(0, groundHeightAt(prefX, prefZ)), z: prefZ };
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

  function placeShowcase(p: {
    slotId: string;
    showcaseId: ZhuyahomeShowcaseId;
    preferredX: number;
    preferredZ: number;
    facadeOverride?: "stucco" | "glass";
    label?: string;
  }) {
    const rawSc = getZhuyahomeShowcase(p.showcaseId);
    if (!rawSc) return null;

    // Remove previous occupant of this slot before finding/reusing lot
    const prev = slots.get(p.slotId);
    const keepCoords = prev && prev.placement.showcaseId === p.showcaseId
      ? { x: prev.placement.x, y: prev.placement.y, z: prev.placement.z }
      : null;
    removeSlot(p.slotId);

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
    const clearanceR = (p.showcaseId === "set_restaurant" ? 16 : p.showcaseId === "set_office" ? 13 : 10) * S;
    const lotPos = keepCoords ?? findClearLot(p.preferredX, p.preferredZ, clearanceR);

    // Sample center + 4 footprint corners so sloped park grass/asphalt NEVER pokes through the 1F floor!
    const probeR = Math.max(8, clearanceR * 0.7);
    const maxGroundY = Math.max(
      lotPos.y,
      groundHeightAt(lotPos.x - probeR, lotPos.z - probeR),
      groundHeightAt(lotPos.x + probeR, lotPos.z - probeR),
      groundHeightAt(lotPos.x - probeR, lotPos.z + probeR),
      groundHeightAt(lotPos.x + probeR, lotPos.z + probeR),
    );
    lotPos.y = maxGroundY + 0.24;

    // Build lightweight outdoor architectural shell ONLY (includeFurniture: false -> ZERO 2M+ interior GLB triangles
    // or textures loaded while the player is outdoors! Interior furniture lazily mounts on entry and disposes on exit.)
    const built = buildZhuyahomeShowcaseScene({
      showcase: sc,
      includeRoof: true,
      includeGround: false,
      collectPhysics: true,
      includeFurniture: false,
    });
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
      const col = physics.world.createCollider(
        physics.rapier.ColliderDesc.cuboid(Math.max(0.03, c.hx * S), Math.max(0.03, c.hy * S), Math.max(0.03, c.hz * S))
          .setTranslation(lotPos.x + c.cx * S, lotPos.y + c.cy * S, lotPos.z + c.cz * S),
      );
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
      boundsWorld: { minX, maxX, minZ, maxZ, maxY },
      lastStreamedFloor: null,
      cancelWarmup,
      shellWarmQueued: warmAtStartup,
    });

    const sp = getShowcaseSpawnPoint(sc);
    return {
      spawn: { x: lotPos.x + sp.x * S, y: lotPos.y + 0.05, z: lotPos.z + sp.z * S },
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
        const curFloor = near
          ? (py >= floorH * 1.65 ? 2 : py >= floorH * 0.65 ? 1 : 0)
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
            bucket.group.visible = dx * dx + dz * dz <= 2.4 * 2.4;
          }
        }
      }
      const py = playerPos.y - placement.y;

      // Animate doors only when player is near this building
      if (near && built.doors.length) {
        const px = (playerPos.x - placement.x) / S;
        const pyLocal = py / S;
        const pz = (playerPos.z - placement.z) / S;
        for (const zd of built.doors) {
          const sameFloor = Math.abs(pyLocal - zd.y) < 1.8;
          const dDist = Math.hypot(px - zd.x, pz - zd.z);
          const target = sameFloor && dDist < 3.1 ? 1 : 0;
          if (Math.abs(target - zd.progress) < 0.002) continue;
          zd.progress += (target - zd.progress) * Math.min(1, dt * 6.5);
          if (zd.kind === "swing_single") {
            zd.leafA.rotation.y = zd.progress * (Math.PI * 0.48);
          } else if (zd.kind === "swing_double") {
            zd.leafA.rotation.y = zd.progress * (Math.PI * 0.48);
            if (zd.leafB) zd.leafB.rotation.y = -zd.progress * (Math.PI * 0.48);
          } else if (zd.kind === "slide_x") {
            zd.leafA.position.x = zd.progress * (zd.doorW * 0.92);
          } else if (zd.kind === "roll_y") {
            zd.leafA.position.y = zd.progress * (zd.doorH * 0.88);
            zd.leafA.scale.y = Math.max(0.08, 1 - zd.progress * 0.88);
          }
        }
      }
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
        const d = Math.hypot(lx - fx.x, lz - fx.z);
        if (d > fx.radius + 1.15 || d >= bestDist) continue;
        bestDist = d;
        const wx = placement.x + fx.x * S;
        const wz = placement.z + fx.z * S;
        const fy = placement.y + fx.y * S;
        const exitX = wx + Math.sin(fx.seatYaw) * 1.35;
        const exitZ = wz + Math.cos(fx.seatYaw) * 1.35;
        if (fx.id === "sofa") {
          // Seat deeply back against sofa backrest/pillows (-0.22m backward from center, height 0.48m) to compensate for sitAtSeat forward hip offset!
          bestMatch = {
            id: "sofa", label: fx.label, emoji: "🛋️", actionLabel: "坐下休息",
            seat: { x: wx - Math.sin(fx.seatYaw) * 0.22, z: wz - Math.cos(fx.seatYaw) * 0.22, floorY: fy, seatY: fy + 0.48, yaw: fx.seatYaw, exitX, exitZ },
          };
        } else if (fx.id === "bed") {
          bestMatch = {
            id: "bed", label: fx.label, emoji: "🛏️", actionLabel: "躺下休息睡觉",
            seat: { x: wx, z: wz, floorY: fy + 0.62, seatY: fy + 0.66, yaw: fx.seatYaw, exitX: wx + 1.9, exitZ: wz },
          };
        } else if (fx.id === "chair") {
          bestMatch = {
            id: "chair", label: fx.label, emoji: "🪑", actionLabel: "落座",
            seat: { x: wx, z: wz, floorY: fy, seatY: fy + 0.54, yaw: fx.seatYaw, exitX, exitZ },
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
        }
      }
    }
    return bestMatch;
  }

  function getSlotSpawn(slotId: string, floor?: HomeFloorLevel): Vec3Like | null {
    const S = SHOWCASE_WORLD_SCALE;
    const active = slots.get(slotId);
    if (!active) return null;
    const sc = getZhuyahomeShowcase(active.placement.showcaseId);
    if (!sc) return null;
    if (floor === "2F") return { x: active.placement.x, y: active.placement.y + ZHUYAHOME_FLOOR_H * S + 0.05, z: active.placement.z - 0.1 };
    if (floor === "rooftop") return { x: active.placement.x, y: active.placement.y + ZHUYAHOME_FLOOR_H * 2 * S + 0.05, z: active.placement.z - 0.1 };
    const sp = getShowcaseSpawnPoint(sc);
    return { x: active.placement.x + sp.x * S, y: active.placement.y + 0.05, z: active.placement.z + sp.z * S };
  }

  return {
    placeShowcase,
    applyHomeBlueprint,
    update,
    isPlayerInside,
    nearFixture,
    getSlotSpawn,
    listSlots: () => [...slots.values()].map((s) => s.placement),
    dispose() {
      for (const id of [...slots.keys()]) removeSlot(id);
      scene.remove(root);
    },
  };
}
