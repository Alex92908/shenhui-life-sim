/**
 * Bay Area Life 2.0 — Stage 1 physics (Rapier).
 *
 * Rapier physics with Three.js polygon triangulation; no renderer or React.
 *
 * Coordinate convention (shared with city-data / nav):
 *   x = east, z = south, y = up, all in meters. Ground plane is y = 0.
 *   Heading 0 = +x (east), increasing toward +z (south); see
 *   `headingToQuaternion` for the exact mapping.
 *
 * Decisions (Stage 1, single-player slice):
 * - Rapier `@dimforge/rapier3d-compat` 0.21.0. The `-compat` build inlines
 *   its WASM as base64, so `await RAPIER.init()` works in Node, in a Vite
 *   browser build, and in a worker with no extra asset/copy step.
 * - Fixed timestep 1/60 s with an accumulator inside `step()`; incoming
 *   `dt` is clamped to 0.25 s and at most 5 substeps run per call (any
 *   backlog beyond that is dropped, so a hitch can never spiral).
 * - Buildings use static closed triangle meshes extruded from their mapped
 *   footprints. Concave courtyards and rotated walls remain traversable
 *   outside the actual polygon, unlike whole-building bounding boxes.
 * - The vehicle is a SIMPLE arcade vehicle: one dynamic cuboid rigid
 *   body + velocity steering. It is NOT Rapier's raycast-vehicle
 *   controller (no suspension, no wheels, no slip model). It does
 *   steering / braking / collision / parking only, top speed 40 km/h,
 *   and collides with buildings + ground. A raycast vehicle would give
 *   believable suspension and drifting, but for a 40 km/h park loop the
 *   arcade body is the same player-visible behaviour for far less
 *   tuning surface; revisit if the slice ever wants drifting, curbs, or
 *   ramps.
 */

import { BufferGeometry, Float32BufferAttribute, Matrix4, ShapeUtils, Vector2 } from "three";
import { cutPodiumVehiclePassages, hasPodiumVehiclePassage } from "./render/westKowloonVehiclePassages";
import RAPIER from "@dimforge/rapier3d-compat";
import type { SliceBuilding, SliceStreetLine } from "./cityData";

/** Fixed physics timestep (s). */
export const FIXED_DT = 1 / 60;
/** Hard cap on substeps per step() call; backlog beyond this is dropped. */
const MAX_SUBSTEPS = 5;
/** Incoming dt above this is treated as a hitch and clamped. */
const MAX_DT = 0.25;

const GRAVITY_Y = -9.81;
// React StrictMode mounts the scene twice in development. Rapier's WASM
// module is process-global, so concurrent init calls can re-enter bindings
// while each effect is creating its own World. Share the one initialization.
let rapierInitPromise: Promise<void> | null = null;

/** Player capsule: radius 0.35 m, cylindrical half-height 0.55 m. */
export const PLAYER_RADIUS = 0.35;
export const PLAYER_HALF_HEIGHT = 0.55;
/** Total player height = 2 * (0.55 + 0.35) = 1.8 m. */
export const PLAYER_HEIGHT = 2 * (PLAYER_HALF_HEIGHT + PLAYER_RADIUS);
/** Jump take-off speed (m/s); ~1.5 m jump height under -9.81 gravity. */
const JUMP_SPEED = 5.5;
/** Grounded ray length: capsule centre sits 0.9 m above ground when
 *  standing, so a 0.98 m ray gives ~8 cm of step/curb tolerance. */
const GROUNDED_RAY_LENGTH = PLAYER_HALF_HEIGHT + PLAYER_RADIUS + 0.08;

/** Vehicle: top speed 40 km/h (park speed limit = gameplay constraint). */
export const VEHICLE_MAX_SPEED_KMH = 40;
export const VEHICLE_MAX_SPEED = VEHICLE_MAX_SPEED_KMH / 3.6;
/** Reverse is capped well below forward speed. */
const VEHICLE_MAX_REVERSE = 22 / 3.6;
const VEHICLE_BRAKE_DECEL = 12; // m/s^2
const VEHICLE_COAST_DECEL = 3; // m/s^2 when no throttle
const VEHICLE_DECEL = 8; // m/s^2 when easing off the throttle
/** Steering rate (rad/s) at full lock and full speed; scaled down at low
 *  speed so the car cannot spin on the spot. */
const VEHICLE_STEER_RATE = 1.1;
export interface VehicleSpec { width: number; height: number; length: number; maxSpeedKmh: number; acceleration: number; steerRate: number; massKg?: number; tracked?: boolean }
export const DEFAULT_VEHICLE_SPEC: VehicleSpec = { width: 1.8, height: 1.2, length: 4.2, maxSpeedKmh: VEHICLE_MAX_SPEED_KMH, acceleration: 6, steerRate: VEHICLE_STEER_RATE };

export interface PhysicsWorld {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  /** Register a static building collider for camera spring-arm queries. */
  markBuildingCollider(collider: RAPIER.Collider): void;
  /** Register a camera-only sensor for a projecting architectural feature. */
  markCameraOccluder(collider: RAPIER.Collider): void;
  isBuildingCollider(collider: RAPIER.Collider): boolean;
  markWalkableSlope(collider: RAPIER.Collider, roadId?: string): void;
  deckRoadId(collider: RAPIER.Collider): string | undefined;
  markVehicleCollider(collider: RAPIER.Collider): void;
  isVehicleCollider(collider: RAPIER.Collider): boolean;
  slopeBelow(
    origin: { x: number; y: number; z: number },
    range: number,
    footYRange?: { minY: number; maxY: number },
    groups?: number,
  ): RAPIER.Vector | null;
  onVehicleImpact(collider: RAPIER.Collider, react: (direction: { x: number; z: number }, speed: number) => void): void;
  dispatchVehicleImpact(collider: RAPIER.Collider, direction: { x: number; z: number }, speed: number): boolean;
  /** Nearest hit distance against building colliders only, or null. */
  castBuildingRay(origin: { x: number; y: number; z: number }, direction: { x: number; y: number; z: number }, maxToi: number): number | null;
  /** Nearest hit point + exact surface normal against building colliders (for 3D wall bullet craters & LOS cover). */
  castBuildingRayWithNormal(
    origin: { x: number; y: number; z: number },
    direction: { x: number; y: number; z: number },
    maxToi: number,
  ): { toi: number; point: { x: number; y: number; z: number }; normal: { x: number; y: number; z: number } } | null;
  /** Sweep the outdoor camera's near-plane clearance against building colliders. */
  castBuildingCamera(
    origin: { x: number; y: number; z: number },
    direction: { x: number; y: number; z: number },
    maxToi: number,
    radius: number,
  ): number | null;
  /** Nearest solid obstacle hit (buildings, vehicles, trees, fences, walls, piers) via volumetric sphere sweep. */
  castSurfaceObstacleRay(
    origin: { x: number; y: number; z: number },
    direction: { x: number; y: number; z: number },
    maxToi: number,
    radius?: number,
  ): { toi: number; normal: { x: number; y: number; z: number } } | null;
  /** Fractional remainder for rendering between fixed physics snapshots. */
  interpolationAlpha(): number;
  readonly completedSteps: number;
  step(dt: number, timings?: Record<string, number>): void;
  dispose(): void;
}

/** Per-substep controller, driven from PhysicsWorld.step(). */
interface WorldController {
  /** Runs before world.step(): write velocities / rotations. */
  preStep(dt: number): void;
  /** Runs after world.step(): reconcile scripted state with reality. */
  postStep(): void;
}

/** Controllers registered against their world (keyed by the world object). */
const controllersByWorld = new WeakMap<object, WorldController[]>();

function approach(value: number, target: number, maxDelta: number): number {
  if (value < target) return Math.min(value + maxDelta, target);
  if (value > target) return Math.max(value - maxDelta, target);
  return value;
}

// Default Rapier membership includes every bit. Reserve a separate contact
// layer so a car inside a road bore cannot touch the ground or traffic above.
export const STREET_GROUPS = 0x00010001;
export const BORE_GROUPS = 0x00020002;
class StreetWorld extends RAPIER.World {
  override createCollider(desc: RAPIER.ColliderDesc, parent?: RAPIER.RigidBody) {
    if ((desc.collisionGroups >>> 0) === 0xffffffff) desc.setCollisionGroups(STREET_GROUPS);
    return super.createCollider(desc, parent);
  }
}

export async function createPhysicsWorld(): Promise<PhysicsWorld> {
  rapierInitPromise ??= RAPIER.init();
  await rapierInitPromise;
  const world = new StreetWorld({ x: 0, y: GRAVITY_Y, z: 0 });
  world.timestep = FIXED_DT;
  const buildingColliders = new WeakSet<RAPIER.Collider>();
  const cameraOccluders = new WeakSet<RAPIER.Collider>();
  const deckRoads = new WeakMap<RAPIER.Collider, string>();
  const walkableSlopes = new WeakSet<RAPIER.Collider>();
  const vehicleColliders = new WeakSet<RAPIER.Collider>();
  const vehicleImpactListeners = new WeakMap<RAPIER.Collider, (direction: { x: number; z: number }, speed: number) => void>();

  let accumulator = 0;
  let completedSteps = 0;
  let disposed = false;
  const controllers: WorldController[] = [];
  controllersByWorld.set(world, controllers);

  function step(dt: number, timings?: Record<string, number>): void {
    if (disposed) return;
    const clamped = Math.min(Math.max(dt, 0), MAX_DT);
    accumulator += clamped;
    let substeps = 0;
    let preStepMs = 0, solverMs = 0, postStepMs = 0;
    while (accumulator >= FIXED_DT && substeps < MAX_SUBSTEPS) {
      const start = timings ? performance.now() : 0;
      for (const c of controllers) c.preStep(FIXED_DT);
      const solveStart = timings ? performance.now() : 0;
      world.step();
      const postStart = timings ? performance.now() : 0;
      for (const c of controllers) c.postStep();
      completedSteps++;
      if (timings) {
        preStepMs += solveStart - start;
        solverMs += postStart - solveStart;
        postStepMs += performance.now() - postStart;
      }
      accumulator -= FIXED_DT;
      substeps++;
    }
    if (timings) {
      timings["physics.preStep"] = preStepMs;
      timings["physics.rapier"] = solverMs;
      timings["physics.postStep"] = postStepMs;
    }
    if (substeps === MAX_SUBSTEPS) accumulator = 0; // drop backlog
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    controllersByWorld.delete(world);
    world.free();
  }

  function castBuildingRay(
    origin: { x: number; y: number; z: number },
    direction: { x: number; y: number; z: number },
    maxToi: number,
  ): number | null {
    if (disposed || !(maxToi > 0)) return null;
    const ray = new RAPIER.Ray(origin, direction);
    const hit = world.castRay(ray, maxToi, false, undefined, undefined, undefined, undefined,
      (collider) => buildingColliders.has(collider));
    return hit?.timeOfImpact ?? null;
  }

  function castBuildingRayWithNormal(
    origin: { x: number; y: number; z: number },
    direction: { x: number; y: number; z: number },
    maxToi: number,
  ): { toi: number; point: { x: number; y: number; z: number }; normal: { x: number; y: number; z: number } } | null {
    if (disposed || !(maxToi > 0)) return null;
    const len = Math.hypot(direction.x, direction.y, direction.z);
    if (len < 1e-6) return null;
    const dx = direction.x / len;
    const dy = direction.y / len;
    const dz = direction.z / len;
    const ray = new RAPIER.Ray(origin, { x: dx, y: dy, z: dz });
    const hit = world.castRayAndGetNormal(ray, maxToi, false, undefined, undefined, undefined, undefined,
      (collider) => buildingColliders.has(collider) && !collider.isSensor());
    if (!hit) return null;
    const toi = hit.timeOfImpact;
    return {
      toi,
      point: {
        x: origin.x + dx * toi,
        y: origin.y + dy * toi,
        z: origin.z + dz * toi,
      },
      normal: {
        x: hit.normal.x,
        y: hit.normal.y,
        z: hit.normal.z,
      },
    };
  }

  const identityRot = { x: 0, y: 0, z: 0, w: 1 };
  const buildingFilter = (collider: RAPIER.Collider) =>
    cameraOccluders.has(collider) || (buildingColliders.has(collider) && !collider.isSensor());
  // This shape belongs to the camera only. Reuse it across the render loop.
  const cameraBall = new RAPIER.Ball(0.35);
  function castBuildingCamera(
    origin: RAPIER.Vector,
    direction: RAPIER.Vector,
    maxToi: number,
    radius: number,
  ): number | null {
    if (disposed || !(maxToi > 0)) return null;
    cameraBall.radius = radius;
    // When the player is already close to a wall, allow the camera to
    // move away from an initial overlap instead of pinning it there.
    const hit = world.castShape(origin, identityRot, direction, cameraBall, 0.02, maxToi, false,
      undefined, undefined, undefined, undefined, buildingFilter);
    return hit?.time_of_impact ?? null;
  }
  function castSurfaceObstacleRay(
    origin: { x: number; y: number; z: number },
    direction: { x: number; y: number; z: number },
    maxToi: number,
    radius = 0.45,
  ): { toi: number; normal: { x: number; y: number; z: number } } | null {
    if (disposed || !(maxToi > 0)) return null;
    const shape = new RAPIER.Ball(Math.max(0.15, radius));
    const hit = world.castShape(
      origin,
      identityRot,
      direction,
      shape,
      0.02,
      maxToi,
      true,
      undefined,
      undefined,
      undefined,
      undefined,
      (collider) =>
        !walkableSlopes.has(collider) &&
        !collider.isSensor() &&
        collider.shapeType() !== RAPIER.ShapeType.Capsule,
    );
    if (!hit || Math.abs(hit.normal1.y) > 0.72) return null;
    return {
      toi: hit.time_of_impact,
      normal: { x: hit.normal1.x, y: hit.normal1.y, z: hit.normal1.z },
    };
  }

  return {
    rapier: RAPIER,
    world,
    markBuildingCollider: (collider) => buildingColliders.add(collider),
    markCameraOccluder: (collider) => cameraOccluders.add(collider),
    isBuildingCollider: (collider) => buildingColliders.has(collider),
    markWalkableSlope: (collider, roadId) => {
      walkableSlopes.add(collider);
      if (roadId) deckRoads.set(collider, roadId);
    },
    deckRoadId: (collider) => deckRoads.get(collider),
    markVehicleCollider: (collider) => vehicleColliders.add(collider),
    isVehicleCollider: (collider) => vehicleColliders.has(collider),
    slopeBelow(origin, range, footYRange, groups = STREET_GROUPS) {
      const ray = new RAPIER.Ray(origin, { x: 0, y: -1, z: 0 });
      const hit = world.castRayAndGetNormal(ray, range, false, undefined, groups, undefined, undefined,
        (candidate) => walkableSlopes.has(candidate));
      if (!hit) return null;
      if (footYRange) {
        const hitY = origin.y - hit.timeOfImpact;
        if (hitY < footYRange.minY || hitY > footYRange.maxY) return null;
      }
      return hit.normal;
    },
    onVehicleImpact: (collider, react) => vehicleImpactListeners.set(collider, react),
    dispatchVehicleImpact(collider, direction, speed) {
      let hit = false;
      world.contactPairsWith(collider, (other) => {
        let solidContact = false;
        world.contactPair(collider, other, (manifold) => {
          if (manifold.numSolverContacts() === 0) return;
          const normal = manifold.normal();
          if (Math.abs(normal.y) < 0.62 && Math.abs(direction.x * normal.x + direction.z * normal.z) > 0.30) solidContact = true;
        });
        if (!solidContact) return;
        hit = true;
        vehicleImpactListeners.get(other)?.(direction, speed);
      });
      return hit;
    },
    castBuildingRay,
    castBuildingRayWithNormal,
    castBuildingCamera,
    castSurfaceObstacleRay,
    interpolationAlpha: () => Math.max(0, Math.min(1, accumulator / FIXED_DT)),
    get completedSteps() { return completedSteps; },
    step,
    dispose,
  };
}

/**
 * Big flat ground collider for the 500 m block. A single cuboid whose top
 * face is y = 0 (half-extent 0.5 m, centred at y = -0.5).
 *
 * NOTE — sizeM must cover the data extent, not just the nominal 500 m
 * bbox: in the current slice snapshot some footprints extend past
 * ±250 m ENU (max |x| 286.7 m, max |z| 272.0 m), so a 500 m ground
 * plane would leave those buildings standing past the ground edge and
 * the player would fall into the void walking toward them. Pass
 * sizeM >= 600 for this snapshot (or derive it from the data extent).
 */
/** A box standing on the city datum. Used for landmark masses outside the sliced tile. */
export function addPointColliders(
  w: PhysicsWorld,
  solids: { x: number; z: number; height: number; span: number }[],
): void {
  for (const solid of solids) {
    if (!(solid.height >= 12) || !(solid.span > 0)) continue;
    const half = Math.max(4, solid.span / 2);
    w.world.createCollider(
      RAPIER.ColliderDesc.cuboid(half, solid.height / 2, half * 0.72)
        .setTranslation(solid.x, solid.height / 2, solid.z)
        .setFriction(0.6),
    );
  }
}

export function addGroundPlane(w: PhysicsWorld, sizeM: number): void {
  const half = sizeM / 2;
  w.world.createCollider(
    RAPIER.ColliderDesc.cuboid(half, 0.5, half)
      .setTranslation(0, -0.5, 0)
      .setFriction(0.9),
  );
}

/** Keep local ground cuboids under the actors, including a parked vehicle.
 * Huge kilometre-wide cuboids lose contact precision far from the origin. */
export function createGroundTileGrid(w: PhysicsWorld, groups = STREET_GROUPS) {
  const edge = 128;
  const tiles = new Map<string, RAPIER.Collider>();
  let lastCells = "";
  return {
    update(...points: { x: number; z: number }[]) {
      const cells = points.map((p) => [Math.floor(p.x / edge), Math.floor(p.z / edge)] as const);
      const key = cells.join("|");
      if (lastCells === key) return;
      lastCells = key;
      const missing = new Set(tiles.keys());
      for (const [cellX, cellZ] of cells) {
        for (let i = cellX - 1; i <= cellX + 1; i++) {
          for (let j = cellZ - 1; j <= cellZ + 1; j++) {
            const key = `${i},${j}`;
            missing.delete(key);
            if (tiles.has(key)) continue;
            tiles.set(key, w.world.createCollider(
              RAPIER.ColliderDesc.cuboid(edge / 2 + 0.02, 0.55, edge / 2 + 0.02)
                .setTranslation((i + 0.5) * edge, -0.55, (j + 0.5) * edge)
                .setCollisionGroups(groups)
                .setFriction(0.9),
            ));
          }
        }
      }
      for (const key of missing) {
        w.world.removeCollider(tiles.get(key)!, true);
        tiles.delete(key);
      }
    },
  };
}

/** Collision surface copied from the near SRTM mesh (the city datum remains flat inside mapped streets). */
export function addTerrainCollider(w: PhysicsWorld, positions: Float32Array, indices: Uint32Array): RAPIER.Collider | null {
  if (positions.length < 9 || indices.length < 3 || positions.some((value) => !Number.isFinite(value))) return null;
  // The mapped street datum and the large fallback ground collider are flat
  // at y=0. Keep only raised relief triangles so those coplanar surfaces do
  // not fight each other in Rapier's contact solver.
  const reliefIndices: number[] = [];
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = indices[i]!; const b = indices[i + 1]!; const c = indices[i + 2]!;
    if (a * 3 + 2 >= positions.length || b * 3 + 2 >= positions.length || c * 3 + 2 >= positions.length) continue;
    const high = Math.max(positions[a * 3 + 1]!, positions[b * 3 + 1]!, positions[c * 3 + 1]!);
    if (high > 0.02) reliefIndices.push(a, b, c);
  }
  if (reliefIndices.length < 3) return null;
  try {
    const collider = w.world.createCollider(
      RAPIER.ColliderDesc.trimesh(new Float32Array(positions), new Uint32Array(reliefIndices), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES)
        .setFriction(0.9),
    );
    w.markWalkableSlope(collider);
    return collider;
  } catch (error) {
    console.warn("[world2] SRTM terrain collision mesh rejected:", error);
    return null;
  }
}

// Hong Kong West Kowloon sky-podium towers perched above the Elements podium (0-11.5m cleared for viaduct ramps)
const SKY_PODIUM_VIADUCT_CLEARANCE_IDS = new Set([
  "b294457120", "b200720170", "b200726103", "b25590249",
]);

/** Static footprint extrusion: one collider per building, including concave outlines. */
export function addBuildingColliders(w: PhysicsWorld, buildings: SliceBuilding[]): RAPIER.Collider[] {
  const colliders: RAPIER.Collider[] = [];
  for (const building of buildings) {
    if (!(building.height > 0) || !Number.isFinite(building.height)) continue;
    const baseY = SKY_PODIUM_VIADUCT_CLEARANCE_IDS.has(building.id) && building.height >= 20 ? 11.5 : 0;
    const ring: Vector2[] = [];
    for (const [x, z] of building.footprint) {
      if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
      const point = new Vector2(x, z);
      if (!ring.length || point.distanceToSquared(ring[ring.length - 1]!) > 1e-10) ring.push(point);
    }
    if (ring.length > 1 && ring[0]!.distanceToSquared(ring[ring.length - 1]!) < 1e-10) ring.pop();
    if (ring.length < 3 || Math.abs(ShapeUtils.area(ring)) < 0.01) continue;
    if (ShapeUtils.isClockWise(ring)) ring.reverse();
    const triangles = ShapeUtils.triangulateShape(ring, []);
    if (!triangles.length) continue;
    const origin = ring[0]!;
    const n = ring.length;
    const vertices = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const point = ring[i]!;
      vertices.set([point.x - origin.x, baseY, point.y - origin.y], i * 3);
      vertices.set([point.x - origin.x, building.height, point.y - origin.y], (i + n) * 3);
    }
    const indices: number[] = [];
    for (const [a, b, c] of triangles as [number, number, number][]) {
      indices.push(a, b, c, a + n, c + n, b + n);
    }
    // Street doors enter a separate interior scene via interaction. Keep
    // the exterior boundary closed so neither pedestrians nor cars enter
    // the space behind the decorative door.
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      indices.push(i, i + n, j, j, i + n, j + n);
    }
    let collisionVertices = vertices;
    let collisionIndices = new Uint32Array(indices);
    if (hasPodiumVehiclePassage(building.id)) {
      const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(vertices, 3)).setIndex(indices);
      const open = cutPodiumVehiclePassages(geometry, new Matrix4().makeTranslation(origin.x, 0, origin.y));
      if (open !== geometry) {
        const position = open.attributes.position!;
        collisionVertices = Float32Array.from(position.array);
        collisionIndices = Uint32Array.from(open.index!.array);
        open.dispose();
      }
      geometry.dispose();
    }
    const collider = w.world.createCollider(RAPIER.ColliderDesc.trimesh(collisionVertices, collisionIndices)
      .setTranslation(origin.x, 0, origin.y).setFriction(0.5));
    w.markBuildingCollider(collider);
    colliders.push(collider);
  }
  return colliders;
}

/** Physical counterparts for mapped OSM walls and guard rails (shrubs/hedges are drive-through like GTA). */
export function addStreetLineColliders(w: PhysicsWorld, lines: SliceStreetLine[]): RAPIER.Collider[] {
  const colliders: RAPIER.Collider[] = [];
  for (const line of lines) {
    // Low park hedges/twigs should never act as indestructible invisible concrete walls!
    if (line.kind === "hedge") continue;
    for (const run of line.runs ?? [line.points]) for (let i = 0; i + 1 < run.length; i++) {
      const a = run[i]!;
      const b = run[i + 1]!;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const length = Math.hypot(dx, dz);
      if (!Number.isFinite(length) || length < 0.35 || !Number.isFinite(a[0]) || !Number.isFinite(a[1]) || !Number.isFinite(b[0]) || !Number.isFinite(b[1])) continue;

      const kindStr = line.kind as string;
      const dimensions = kindStr === "wall"
        ? { height: 1.24, depth: 0.24 }
        : kindStr === "hedge"
          ? { height: 1.3, depth: 0.9 }
          : kindStr === "guard_rail"
            ? { height: 0.95, depth: 0.12 }
            : { height: 1.45, depth: 0.1 };
      // Three's positive Y rotation maps local +X to (cos θ, -sin θ).
      // Align the box's long axis to the mapped segment itself.
      const theta = Math.atan2(-dz, dx);
      const collider = w.world.createCollider(
        RAPIER.ColliderDesc.cuboid(length / 2, dimensions.height / 2, dimensions.depth / 2)
          .setTranslation((a[0] + b[0]) / 2, dimensions.height / 2, (a[1] + b[1]) / 2)
          .setRotation({ x: 0, y: Math.sin(theta / 2), z: 0, w: Math.cos(theta / 2) })
          .setFriction(0.7),
      );
      colliders.push(collider);
    }
  }
  return colliders;
}

export type PlayerStance = "stand" | "crouch" | "prone";

export interface PlayerBody {
  position(): { x: number; y: number; z: number };
  /** Render-only fixed-step interpolation. Gameplay and networking use position(). */
  renderPosition(): { x: number; y: number; z: number };
  velocity(): { x: number; y: number; z: number };
  move(dirX: number, dirZ: number, speed: number): void;
  jump(): void;
  grounded(): boolean;
  clearTerrain(floorY: number): void;
  setMounted?(mounted: boolean): void;
  isExitClear?(x: number, z: number, floorY: number): boolean;
  setPosition?(x: number, y: number, z: number): void;
  setStance?(stance: PlayerStance): void;
  centerOffset?(): number;
  dispose?(): void;
}

/**
 * Dynamic capsule, r 0.35 m, cylindrical half-height 0.55 m (~1.8 m
 * tall), rotations locked, CCD on. Spawned standing on the given floor height.
 * Movement records a desired horizontal velocity; PhysicsWorld.step()
 * approaches it with fixed-step acceleration and braking. Vertical velocity
 * is preserved so jumping and falling remain independent of ground movement.
 */
export function createPlayerCapsule(
  w: PhysicsWorld,
  x: number,
  z: number,
  groundY = 0,
): PlayerBody {
  const body = w.world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, groundY + PLAYER_HALF_HEIGHT + PLAYER_RADIUS, z)
      .setLinearDamping(0)
      .lockRotations()
      .setCcdEnabled(true),
  );
  // ~70 kg: capsule volume is ~0.60 m^3, so density ~116 kg/m^3.
  const collider = w.world.createCollider(
    RAPIER.ColliderDesc.capsule(PLAYER_HALF_HEIGHT, PLAYER_RADIUS)
      .setFriction(0.8)
      .setRestitution(0)
      .setDensity(116),
    body,
  );

  const initial = body.translation();
  let previousRenderPosition = { x: initial.x, y: initial.y, z: initial.z };
  let currentRenderPosition = { ...previousRenderPosition };

  // Desired horizontal velocity (m/s), set by move(). The physics controller
  // accelerates toward it so thumbstick sampling/render cadence cannot cause
  // abrupt velocity snaps at the start, stop, or during a direction change.
  let desiredX = 0;
  let desiredZ = 0;
  let jumpGrace = 0;
  let currentStance: PlayerStance = "stand";
  let activeHalfHeight = PLAYER_HALF_HEIGHT;
  let activeRadius = PLAYER_RADIUS;
  const controllers = controllersByWorld.get(w.world);
  const controller = {
      preStep(dt: number): void {
        if (!body.isEnabled()) return;
        jumpGrace = Math.max(0, jumpGrace - dt);
        const v = body.linvel();
        const currentSpeed = Math.hypot(v.x, v.z);
        const targetSpeed = Math.hypot(desiredX, desiredZ);
        const reversing = currentSpeed > 0.05 && targetSpeed > 0.05 && v.x * desiredX + v.z * desiredZ < 0;
        const maxDelta = (targetSpeed < currentSpeed || reversing ? 24 : 16) * dt;
        const dx = desiredX - v.x;
        const dz = desiredZ - v.z;
        const delta = Math.hypot(dx, dz);
        const scale = delta > maxDelta && delta > 0 ? maxDelta / delta : 1;
        const x = v.x + dx * scale, z = v.z + dz * scale;
        let y = v.y;
        if (targetSpeed > 0.15 && v.y < 4.5) {
          const p = body.translation();
          const footY = p.y - (activeHalfHeight + activeRadius);
          // Only climb walkable ramps/stairs whose surface is near the player's actual feet!
          // Prevents an overhead footbridge staircase soffit (0.40m–0.90m above ground) from
          // latching onto chest-level downward rays and dragging/pulling a ground pedestrian upward.
          const footBand = { minY: footY - 0.36, maxY: footY + 0.36 };
          const lead = PLAYER_RADIUS * 0.82 / targetSpeed;
          const rayRange = GROUNDED_RAY_LENGTH + 0.24;
          const leadNormal = w.slopeBelow({ x: p.x + desiredX * lead, y: p.y, z: p.z + desiredZ * lead }, rayRange, footBand);
          const centerNormal = w.slopeBelow(p, rayRange, footBand);
          // Pick the steeper valid walkable-slope normal (bent staircases & steep Hong Kong bridge
          // ramps can have a steeper inner triangle right ahead of the capsule while center is milder).
          const isClimbable = (n: { x: number; y: number; z: number } | null): n is { x: number; y: number; z: number } =>
            Boolean(n && n.y > 0.24 && n.y < 0.998);
          const normal = isClimbable(leadNormal) && isClimbable(centerNormal)
            ? (leadNormal.y < centerNormal.y ? leadNormal : centerNormal)
            : isClimbable(leadNormal) ? leadNormal : isClimbable(centerNormal) ? centerNormal : null;
          if (normal) {
            // Move tangent to an actual walkable ramp/stair, so the capsule
            // doesn't repeatedly drive into it horizontally and stall at bends.
            const velRise = -(x * normal.x + z * normal.z) / normal.y;
            const desiredRise = -(desiredX * normal.x + desiredZ * normal.z) / normal.y;
            const maxRise = Math.min(4.2, Math.max(2.4, targetSpeed * 1.05));
            const stallAssist = Math.hypot(x, z) < targetSpeed * 0.55 ? desiredRise * 0.72 : 0;
            const rise = Math.min(maxRise, Math.max(velRise, stallAssist));
            if (rise > 0) y = Math.max(y, rise);
          }
        }
        body.setLinvel({ x, y, z }, true);
      },
      postStep(): void {
        previousRenderPosition = currentRenderPosition;
        const t = body.translation();
        if (body.isEnabled() && jumpGrace === 0) {
          const velocity = body.linvel();
          const horizontal = Math.hypot(velocity.x, velocity.z);
          const dx = t.x - previousRenderPosition.x, dz = t.z - previousRenderPosition.z;
          if (velocity.y > 1.8 || t.y - previousRenderPosition.y > 0.12 || horizontal > 8.5 || dx * dx + dz * dz > 0.2 * 0.2) {
            let touchesVehicle = false;
            w.world.contactPairsWith(collider, (other) => {
              if (w.isVehicleCollider(other)) touchesVehicle = true;
            });
            if (touchesVehicle) {
              // A kinematic vehicle (e.g. a bus pulling into its bay or a
              // car brushing past) can clip the capsule and convert into a
              // large upward OR sideways impulse that flings the player far
              // away. Keep the contact as a gentle shove instead.
              const y = Math.min(t.y, previousRenderPosition.y + 0.05);
              const step = Math.hypot(dx, dz);
              const k = step > 0.12 ? 0.12 / step : 1;
              const x = previousRenderPosition.x + dx * k, z = previousRenderPosition.z + dz * k;
              const cap = horizontal > 6 ? 6 / horizontal : 1;
              body.setTranslation({ x, y, z }, true);
              body.setLinvel({ x: velocity.x * cap, y: Math.min(0, velocity.y), z: velocity.z * cap }, true);
              currentRenderPosition = { x, y, z };
              return;
            }
          }
        }
        currentRenderPosition = { x: t.x, y: t.y, z: t.z };
      },
  };
  controllers?.push(controller);

  function position(): { x: number; y: number; z: number } {
    const t = body.translation();
    return { x: t.x, y: t.y, z: t.z };
  }

  function renderPosition(): { x: number; y: number; z: number } {
    const alpha = w.interpolationAlpha();
    return {
      x: previousRenderPosition.x + (currentRenderPosition.x - previousRenderPosition.x) * alpha,
      y: previousRenderPosition.y + (currentRenderPosition.y - previousRenderPosition.y) * alpha,
      z: previousRenderPosition.z + (currentRenderPosition.z - previousRenderPosition.z) * alpha,
    };
  }

  function velocity(): { x: number; y: number; z: number } {
    const v = body.linvel();
    return { x: v.x, y: v.y, z: v.z };
  }

  function grounded(): boolean {
    const p = body.translation();
    const ray = new RAPIER.Ray(
      { x: p.x, y: p.y, z: p.z },
      { x: 0, y: -1, z: 0 },
    );
    const hit = w.world.castRay(
      ray,
      GROUNDED_RAY_LENGTH,
      true,
      undefined,
      undefined,
      collider,
    );
    if (hit !== null) return true;
    // On steep staircases/ramps, the capsule's bottom hemisphere contacts the slope
    // off-center so the vertical distance under center is halfHeight + radius/cos(θ).
    const footY = p.y - (activeHalfHeight + activeRadius);
    return w.slopeBelow(p, GROUNDED_RAY_LENGTH + 0.16, { minY: footY - 0.32, maxY: footY + 0.32 }) !== null;
  }

  function move(dirX: number, dirZ: number, speed: number): void {
    const len = Math.hypot(dirX, dirZ);
    if (len < 1e-6) {
      desiredX = 0;
      desiredZ = 0;
      return;
    }
    const s = speed / len;
    desiredX = dirX * s;
    desiredZ = dirZ * s;
  }

  function jump(): void {
    if (!grounded()) return;
    jumpGrace = 0.55;
    const v = body.linvel();
    body.setLinvel({ x: v.x, y: JUMP_SPEED, z: v.z }, true);
  }

  return {
    position, renderPosition, velocity, move, jump, grounded,
    clearTerrain(floorY) {
      if (!Number.isFinite(floorY)) return;
      const v = body.linvel();
      if (v.y > 0.15) return; // never interrupt an active upward jump
      const p = body.translation();
      const y = floorY + activeHalfHeight + activeRadius;
      if (p.y + 0.02 >= y) return;
      body.setTranslation({ x: p.x, y, z: p.z }, true);
      if (v.y < 0) body.setLinvel({ x: v.x, y: 0, z: v.z }, true);
      previousRenderPosition = currentRenderPosition = { x: p.x, y, z: p.z };
    },
    setMounted(mounted) { body.setEnabled(!mounted); },
    isExitClear(x: number, z: number, floorY: number) { return isPlayerExitClear(w, x, z, floorY, body); },
    setPosition(x: number, y: number, z: number) {
      jumpGrace = 0;
      body.setTranslation({ x, y, z }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      desiredX = 0;
      desiredZ = 0;
      previousRenderPosition = currentRenderPosition = { x, y, z };
    },
    setStance(stance: PlayerStance) {
      if (stance === currentStance) return;
      const oldOffset = activeHalfHeight + activeRadius;
      currentStance = stance;
      if (stance === "crouch") {
        activeHalfHeight = 0.24;
        activeRadius = 0.32;
      } else if (stance === "prone") {
        activeHalfHeight = 0.08;
        activeRadius = 0.24;
      } else {
        activeHalfHeight = PLAYER_HALF_HEIGHT;
        activeRadius = PLAYER_RADIUS;
      }
      const newOffset = activeHalfHeight + activeRadius;
      collider.setHalfHeight(activeHalfHeight);
      collider.setRadius(activeRadius);
      const p = body.translation();
      const ny = p.y - oldOffset + newOffset;
      body.setTranslation({ x: p.x, y: ny, z: p.z }, true);
      previousRenderPosition = currentRenderPosition = { x: p.x, y: ny, z: p.z };
    },
    centerOffset() {
      return activeHalfHeight + activeRadius;
    },
    dispose() {
      const index = controllers?.indexOf(controller) ?? -1;
      if (index >= 0) controllers?.splice(index, 1);
      w.world.removeRigidBody(body);
    },
  };
}

export interface VehicleBody {
  position(): { x: number; y: number; z: number };
  /** Render-only fixed-step interpolation. Simulation and networking use position(). */
  renderPosition(): { x: number; y: number; z: number };
  heading(): number;
  renderHeading(): number;
  speedKmh(): number;
  drive(steer: number, throttle: number, brake: boolean, boost?: boolean): void;
  consumeImpact(): number;
  setParked(parked: boolean): void;
  setEnabled(enabled: boolean): void;
  setCollisionGroups(groups: number): void;
  configure(spec: VehicleSpec): void;
  place(x: number, z: number, heading: number, floorY?: number): void;
  /** Smoothly elevate the vehicle onto a ramp/bridge deck without zeroing forward speed. */
  liftToFloor(floorY: number): void;
  snapToFloor(floorY: number): void;
}

/** Heading (0 = +x east, + toward +z south) to a Y-axis quaternion.
 *  Rapier/three use a right-handed y-up frame, where rotation about +y
 *  by theta maps +x to (cos theta, 0, -sin theta); to get forward
 *  (cos h, 0, sin h) the rotation angle is therefore -h. */
function headingToQuaternion(heading: number): {
  x: number;
  y: number;
  z: number;
  w: number;
} {
  const half = -heading / 2;
  return { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
}

export function isVehicleParkingClear(w: PhysicsWorld, position: { x: number; z: number; heading: number; floorY?: number }, spec: VehicleSpec): boolean {
  return !w.world.intersectionWithShape(
    { x: position.x, y: (position.floorY ?? 0) + spec.height / 2 + 0.16, z: position.z },
    headingToQuaternion(position.heading),
    new RAPIER.Cuboid(spec.length / 2 + 0.16, spec.height / 2, spec.width / 2 + 0.16),
  );
}

export function isPlayerExitClear(w: PhysicsWorld, x: number, z: number, floorY: number, ignore?: RAPIER.RigidBody): boolean {
  return !w.world.intersectionWithShape(
    { x, y: floorY + PLAYER_HEIGHT / 2 + 0.12, z },
    { x: 0, y: 0, z: 0, w: 1 },
    new RAPIER.Capsule(PLAYER_HALF_HEIGHT, PLAYER_RADIUS + 0.06),
    undefined, undefined, undefined, ignore,
  );
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(-1, v));
}

/**
 * SIMPLE arcade vehicle: one dynamic cuboid rigid body + velocity
 * steering (NOT Rapier's raycast-vehicle). `drive()` only records the
 * inputs; the speed / heading integration and the velocity write happen
 * inside PhysicsWorld.step() at the fixed 1/60 s timestep, so the car
 * behaves identically at any frame rate. Steering / braking /
 * collision / parking only; top speed 40 km/h; collides with buildings
 * + ground. Hitting a wall stops the car (see postStep).
 */
export function createVehicle(
  w: PhysicsWorld,
  x: number,
  z: number,
  heading: number,
  initialSpec: VehicleSpec = DEFAULT_VEHICLE_SPEC,
): VehicleBody {
  let spec = { ...initialSpec };
  // Disable CCD on the 4.6m vehicle cuboid: a car moves <=0.4m/step (10x smaller than its
  // length, so it cannot tunnel walls), whereas Rapier CCD clamps sub-frame TOI at every
  // 1.35m concave bridge-ramp trimesh seam, causing severe 20-30Hz forward/vertical judder!
  const body = w.world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, spec.height / 2, z)
      .setRotation(headingToQuaternion(heading))
      .setLinearDamping(0)
      .lockRotations(),
  );
  // Compound vehicle collider (standard AAA arcade racing architecture):
  // 1) Centered bottom wheel sphere rides ground & curved/concave bridge ramps at a single
  //    smooth contact point — zero 1.35m trimesh facet snagging or 20Hz judder!
  // 2) Raised full-length/width chassis roundCuboid handles building walls, concrete bridge
  //    guardrails, and vehicle impacts while clearing steep concave bridge ramp angles.
  const chassisClearance = (s: VehicleSpec) => Math.min(s.height * 0.36, Math.max(0.28, s.length * 0.095));
  let vehicleGroups = STREET_GROUPS;
  const createVehicleColliders = (s: VehicleSpec) => {
    const density = Math.max(18, Math.min(160, 1180 / Math.max(0.15, s.width * s.height * s.length)));
    const wheelR = Math.max(0.18, Math.min(s.height * 0.5, s.width * 0.46, s.length * 0.46));
    const wheelCol = w.world.createCollider(
      RAPIER.ColliderDesc.ball(wheelR)
        .setTranslation(0, -s.height * 0.5 + wheelR, 0)
        .setFriction(0.06)
        .setRestitution(0)
        .setDensity(density * 0.45),
      body,
    );
    const clear = chassisClearance(s);
    const bodyH = Math.max(0.24, s.height - clear);
    const r = Math.min(0.16, bodyH * 0.25, s.width * 0.2, s.length * 0.15);
    const isTwoWheeler = s.width < 0.95;
    const chassisCol = w.world.createCollider(
      RAPIER.ColliderDesc.roundCuboid(
        Math.max(0.05, s.length / 2 - r),
        Math.max(0.05, bodyH / 2 - r),
        Math.max(0.05, s.width / 2 - r),
        r,
      )
        .setTranslation(0, clear * 0.5, 0)
        .setFriction(isTwoWheeler ? 0.03 : 0.12)
        .setRestitution(0)
        .setDensity(density * 0.55),
      body,
    );
    if (s.massKg) {
      wheelCol.setMass(s.massKg * 0.08);
      chassisCol.setMass(s.massKg * 0.92);
    }
    wheelCol.setCollisionGroups(vehicleGroups);
    chassisCol.setCollisionGroups(vehicleGroups);
    w.markVehicleCollider(wheelCol);
    w.markVehicleCollider(chassisCol);
    return { wheelCol, chassisCol };
  };
  let { wheelCol: wheelCollider, chassisCol: collider } = createVehicleColliders(spec);

  let currentHeading = heading;
  let previousRenderPosition = { x, y: spec.height / 2, z };
  let currentRenderPosition = { ...previousRenderPosition };
  let previousRenderHeading = heading;
  let currentRenderHeading = heading;
  let speed = 0; // signed m/s along the forward axis
  let steer = 0;
  let throttle = 0;
  let brake = false;
  let boost = false;
  let parked = false;
  let heavyBrake = false;
  let impact = 0;
  let smoothedSlopeVy = 0;
  const makeSteeringShape = (s: VehicleSpec) =>
    new RAPIER.Cuboid(Math.max(0.05, s.length / 2 - 0.035), Math.max(0.05, (s.height - chassisClearance(s)) / 2), Math.max(0.05, s.width / 2 - 0.035));
  let steeringShape = makeSteeringShape(spec);

  function configure(next: VehicleSpec): void {
    spec = { ...next };
    if (heavyBrake) body.setEnabledTranslations(true, true, true, true);
    heavyBrake = false;
    steeringShape = makeSteeringShape(spec);
    w.world.removeCollider(collider, true);
    w.world.removeCollider(wheelCollider, true);
    ({ wheelCol: wheelCollider, chassisCol: collider } = createVehicleColliders(spec));
    const p = body.translation();
    body.setTranslation({ x: p.x, y: spec.height / 2, z: p.z }, true);
    speed = 0;
    const placed = body.translation();
    previousRenderPosition = currentRenderPosition = { x: placed.x, y: placed.y, z: placed.z };
  }

  function place(x: number, z: number, heading: number, floorY = 0): void {
    currentHeading = heading;
    speed = 0;
    steer = 0;
    throttle = 0;
    brake = true;
    boost = false;
    const y = floorY + spec.height / 2;
    body.setTranslation({ x, y, z }, true);
    body.setRotation(headingToQuaternion(currentHeading), true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.wakeUp();
    previousRenderPosition = currentRenderPosition = { x, y, z };
    previousRenderHeading = currentRenderHeading = heading;
  }

  function liftToFloor(floorY: number): void {
    const p = body.translation();
    const targetY = floorY + spec.height / 2;
    if (p.y >= targetY) return;
    body.setTranslation({ x: p.x, y: targetY, z: p.z }, true);
    const v = body.linvel();
    if (v.y < 0) body.setLinvel({ x: v.x, y: 0, z: v.z }, true);
    // Keep previousRenderPosition close to targetY so interpolation never snaps downward on lift.
    previousRenderPosition = {
      x: previousRenderPosition.x,
      y: Math.max(previousRenderPosition.y, targetY - 0.06),
      z: previousRenderPosition.z,
    };
    currentRenderPosition = { x: p.x, y: targetY, z: p.z };
  }

  function snapToFloor(floorY: number): void {
    const p = body.translation();
    const y = floorY + spec.height / 2;
    body.setTranslation({ x: p.x, y, z: p.z }, true);
    const v = body.linvel();
    body.setLinvel({ x: v.x, y: 0, z: v.z }, true);
    previousRenderPosition = currentRenderPosition = { x: p.x, y, z: p.z };
  }

  function forward(): { x: number; z: number } {
    return { x: Math.cos(currentHeading), z: Math.sin(currentHeading) };
  }

  const controller: WorldController = {
    preStep(dt: number): void {
      if (parked) return;
      if (brake) {
        speed = approach(speed, 0, VEHICLE_BRAKE_DECEL * dt);
      } else {
        const target =
          throttle >= 0
            ? throttle * (spec.maxSpeedKmh / 3.6) * (boost ? 1.38 : 1)
            : Math.max(throttle * (spec.maxSpeedKmh / 3.6), -Math.min(VEHICLE_MAX_REVERSE, Math.max(4.5, spec.maxSpeedKmh / 4.5)));
        const rate =
          target > speed
            ? spec.acceleration * (boost && throttle > 0 ? 1.55 : 1)
            : throttle === 0
              ? VEHICLE_COAST_DECEL
              : VEHICLE_DECEL;
        speed = approach(speed, target, rate * dt);
      }
      // Engage physical parking handbrake on X & Z axes ONLY (keep Y translation enabled for gravity!)
      // so walking players CANNOT push a stopped car sideways, while a car bumped upward onto a curb/hood
      // still settles smoothly back down to the ground instead of freezing in mid-air!
      const holdHeavyVehicle = (brake || Math.abs(throttle) < 0.01) && Math.abs(speed) < 0.05;
      if (holdHeavyVehicle !== heavyBrake) {
        heavyBrake = holdHeavyVehicle;
        body.setEnabledTranslations(!heavyBrake, true, !heavyBrake, true);
        if (heavyBrake) {
          const curVel = body.linvel();
          body.setLinvel({ x: 0, y: Math.min(0, curVel.y), z: 0 }, true);
        }
      }
      if (Math.abs(steer) > 0.005 && (spec.tracked || Math.abs(speed) > 0.05)) {
        const turnFactor = spec.tracked ? 1 : Math.min(1, Math.abs(speed) / 6) * Math.sign(speed);
        const turned = currentHeading +
          steer *
          spec.steerRate *
          turnFactor *
          dt;
        const at = body.translation();
        // Test the raised chassis, whose bottom already clears the wheels'
        // contact surface. A full-height box treats walkable plaza trimeshes
        // as walls whenever the tires are resting on them.
        const chassis = { x: at.x, y: at.y + chassisClearance(spec) / 2, z: at.z };
        const hitsWall = w.world.intersectionWithShape(chassis, headingToQuaternion(turned), steeringShape,
          undefined, vehicleGroups, collider, body, w.isBuildingCollider);
        if (!hitsWall) currentHeading = turned;
      }
      const f = forward();
      const v = body.linvel();
      let vy = v.y;
      // Clamp excessive upward pop (+Y > 2.2 m/s) from kinematic traffic contact while allowing normal ramp climbs
      if (vy > 2.2 && Math.abs(speed) < 3.0) vy = 0;
      // Move tangent to walkable bridge/terrain ramps so the horizontal rotation-locked
      // vehicle collider glides smoothly without ramming into 1.35m ramp facets or bouncing.
      if (vehicleGroups === BORE_GROUPS) {
        // A constant upward bias accumulates along long climbs. Target the
        // next wheel contact on this bore only, never the surface above it.
        const p = body.translation();
        const ray = new RAPIER.Ray({ x:p.x+f.x*speed*dt, y:p.y, z:p.z+f.z*speed*dt },
          {x:0,y:-1,z:0});
        const hit = w.world.castRay(ray,spec.height*.5+.85,false,undefined,BORE_GROUPS,collider,body);
        if (hit && dt>0) vy = Math.max(-4,Math.min(4,(spec.height*.5-hit.timeOfImpact)/dt));
        smoothedSlopeVy = 0;
      } else if (Math.abs(speed) > 0.05) {
        const p = body.translation();
        const rayRange = spec.height * 0.5 + 0.85;
        const leadDist = Math.sign(speed) * spec.length * 0.35;
        const frontNormal = w.slopeBelow({ x: p.x + f.x * leadDist, y: p.y + 0.22, z: p.z + f.z * leadDist }, rayRange + 0.22, undefined, vehicleGroups);
        const centerNormal = w.slopeBelow({ x: p.x, y: p.y + 0.22, z: p.z }, rayRange + 0.22, undefined, vehicleGroups);
        const isRamp = (n: { x: number; y: number; z: number } | null): n is { x: number; y: number; z: number } =>
          Boolean(n && n.y > 0.55 && n.y < 0.999);
        const computeSlopeVy = (n: { x: number; y: number; z: number }) =>
          -(f.x * speed * n.x + f.z * speed * n.z) / n.y;
        const fValid = isRamp(frontNormal);
        const cValid = isRamp(centerNormal);
        if (fValid || cValid) {
          const rawSlopeVy = fValid && cValid
            ? (computeSlopeVy(frontNormal) + computeSlopeVy(centerNormal)) * 0.5
            : computeSlopeVy((fValid ? frontNormal : centerNormal)!);
          // Smooth target slope velocity across 1.35m trimesh facet seams
          smoothedSlopeVy += (rawSlopeVy - smoothedSlopeVy) * Math.min(1, dt * 16);
          if (smoothedSlopeVy > 0) {
            vy = Math.min(8, smoothedSlopeVy + 0.12);
          } else {
            vy = Math.max(v.y, smoothedSlopeVy - 0.15);
          }
          vy = Math.min(vy, Math.max(0, smoothedSlopeVy) + 0.28);
        } else if (frontNormal || centerNormal) {
          smoothedSlopeVy += (0 - smoothedSlopeVy) * Math.min(1, dt * 14);
          if (vy > 0.22) vy = 0.22;
        } else {
          smoothedSlopeVy *= Math.max(0, 1 - dt * 10);
        }
      } else {
        smoothedSlopeVy = 0;
      }
      // Clamp upward velocity so Rapier contact solver can NEVER catapult a ground vehicle into the sky
      if (vy > 5.5) vy = 5.5;
      body.setLinvel({ x: f.x * speed, y: vy, z: f.z * speed }, true);
      body.setRotation(headingToQuaternion(currentHeading), true);
    },
    postStep(): void {
      const f = forward();
      const v = body.linvel();
      if (v.y > 5.5) {
        body.setLinvel({ x: v.x, y: 5.5, z: v.z }, true);
      }
      const actual = v.x * f.x + v.z * f.z;
      // The solver killed our forward motion: we are pressed against
      // something (usually a building). Drop the scripted speed to the
      // actual speed so the car stops instead of grinding the wall.
      const speedLoss = Math.abs(speed) - Math.abs(actual);
      if (speedLoss > 2.25 && Math.abs(actual) < Math.abs(speed) * 0.72) {
        const sign = Math.sign(speed);
        if (w.dispatchVehicleImpact(collider, { x: f.x * sign, z: f.z * sign }, speedLoss) && Math.abs(impact) < speedLoss) {
          impact = speedLoss * sign;
        }
      }
      if (speed > 0.5 && actual < speed * 0.6) speed = Math.max(0, actual);
      else if (speed < -0.5 && actual > speed * 0.6)
        speed = Math.min(0, actual);
      previousRenderPosition = currentRenderPosition;
      const t = body.translation();
      currentRenderPosition = { x: t.x, y: t.y, z: t.z };
      previousRenderHeading = currentRenderHeading;
      currentRenderHeading = currentHeading;
    },
  };

  const controllers = controllersByWorld.get(w.world);
  if (controllers) controllers.push(controller);

  function position(): { x: number; y: number; z: number } {
    const t = body.translation();
    return { x: t.x, y: t.y, z: t.z };
  }

  function renderPosition(): { x: number; y: number; z: number } {
    const alpha = w.interpolationAlpha();
    return {
      x: previousRenderPosition.x + (currentRenderPosition.x - previousRenderPosition.x) * alpha,
      y: previousRenderPosition.y + (currentRenderPosition.y - previousRenderPosition.y) * alpha,
      z: previousRenderPosition.z + (currentRenderPosition.z - previousRenderPosition.z) * alpha,
    };
  }

  return {
    position,
    renderPosition,
    heading(): number {
      return currentHeading;
    },
    renderHeading(): number {
      const delta = Math.atan2(Math.sin(currentRenderHeading - previousRenderHeading), Math.cos(currentRenderHeading - previousRenderHeading));
      return previousRenderHeading + delta * w.interpolationAlpha();
    },
    speedKmh(): number {
      const v = body.linvel();
      return Math.hypot(v.x, v.z) * 3.6;
    },
    drive(nextSteer: number, nextThrottle: number, nextBrake: boolean, nextBoost = false): void {
      steer = clamp01(nextSteer);
      throttle = clamp01(nextThrottle);
      brake = nextBrake;
      boost = nextBoost;
    },
    configure,
    place,
    liftToFloor,
    snapToFloor,
    setEnabled(enabled) { body.setEnabled(enabled); },
    setCollisionGroups(groups) {
      if (vehicleGroups === groups) return;
      vehicleGroups = groups;
      wheelCollider.setCollisionGroups(groups);
      collider.setCollisionGroups(groups);
      body.wakeUp();
    },
    setParked(next) {
      if (next === parked) return;
      parked = next;
      speed = 0;
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setBodyType(next ? RAPIER.RigidBodyType.Fixed : RAPIER.RigidBodyType.Dynamic, true);
    },
    consumeImpact() { const pending = impact; impact = 0; return pending; },
  };
}

/** Register a wall bay using the same position, yaw and length as its render instance. */
export function addScenicWallCollider(
  physics: PhysicsWorld,
  transform: { position: { x: number; y: number; z: number }; quaternion: { x: number; y: number; z: number; w: number }; scale: { x: number } },
  height: number,
  depth: number,
): RAPIER.Collider {
  const { position, quaternion, scale } = transform;
  const collider = physics.world.createCollider(
    physics.rapier.ColliderDesc.cuboid(scale.x / 2, height / 2, depth / 2)
      .setRotation(quaternion)
      .setTranslation(position.x, position.y + height / 2, position.z),
  );
  physics.markBuildingCollider(collider);
  return collider;
}

export function addScenicTreeCollider(
  physics: PhysicsWorld, x: number, y: number, z: number, scale: number, palm: boolean,
) {
  const halfHeight = 1.35 * scale;
  const collider = physics.world.createCollider(
    physics.rapier.ColliderDesc.cylinder(halfHeight, (palm ? 0.23 : 0.34) * scale)
      .setTranslation(x, y + halfHeight, z),
  );
  physics.markBuildingCollider(collider);
  return collider;
}
