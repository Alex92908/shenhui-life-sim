import * as THREE from "three";
import { clone as skeletonClone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { createGLTFLoader } from "./modelLoader";
import { groundCoverElevation } from "../render/streetscape";
import type { SliceGreenArea, SliceRoad, SliceWaterway } from "../cityData";

interface AquaticActor {
  kind: "duck" | "fish" | "crab";
  group: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  home: THREE.Vector3;
  target: THREE.Vector3 | null;
  ring?: [number, number][];
  line?: [number, number][];
  wait: number;
  phase: number;
  speed: number;
  baseY: number;
  waterAreaId?: string;
  allowsPosition?: (x: number, z: number) => boolean;
}

const loader = createGLTFLoader();
const DUCK_URL = "./models/world/animals/mallard-pond.glb";
const KOI_URL = "./models/world/animals/koi-pond.glb";
const CRAB_URL = "./models/world/animals/fiddler-crab.glb";

/** Animated ducks, koi fish schools, and shore crabs inside OSM-mapped ponds, lakes, and rivers. */
export function createWaterfowl(
  scene: THREE.Scene,
  areas: SliceGreenArea[],
  waterways: SliceWaterway[] = [],
  roads: SliceRoad[] = [],
  surface?: { hasWaterArea(id: string): boolean; groundHeightAt(x: number, z: number): number },
) {
  const actors: AquaticActor[] = [];
  let disposed = false;
  let duckTemplate: THREE.Object3D | null = null;
  let duckClips: THREE.AnimationClip[] = [];
  let koiTemplate: THREE.Object3D | null = null;
  let koiClips: THREE.AnimationClip[] = [];
  let crabTemplate: THREE.Object3D | null = null;
  let crabClips: THREE.AnimationClip[] = [];
  let checkOnRoad: (px: number, pz: number) => boolean = () => false;

  const attachModel = (actor: AquaticActor) => {
    if (actor.group.children.length > 0) return;
    if (actor.kind === "duck" && duckTemplate) {
      const model = duckTemplate.clone(true);
      actor.group.add(model);
      const mixer = new THREE.AnimationMixer(model);
      const clip = duckClips.find((candidate) => /swim/i.test(candidate.name)) ?? duckClips[0];
      if (clip) mixer.clipAction(clip).play();
      actor.mixer = mixer;
    } else if (actor.kind === "fish" && koiTemplate) {
      const model = skeletonClone(koiTemplate);
      actor.group.add(model);
      const mixer = new THREE.AnimationMixer(model);
      const clip = koiClips[0];
      if (clip) {
        const action = mixer.clipAction(clip);
        action.time = Math.random() * clip.duration;
        action.timeScale = 1.4 + Math.random() * 0.5;
        action.play();
      }
      actor.mixer = mixer;
    } else if (actor.kind === "crab" && crabTemplate) {
      const model = skeletonClone(crabTemplate);
      actor.group.add(model);
      const mixer = new THREE.AnimationMixer(model);
      const clip = crabClips[0];
      if (clip) {
        const action = mixer.clipAction(clip);
        action.time = Math.random() * clip.duration;
        action.play();
      }
      actor.mixer = mixer;
    }
  };

  const clearActors = () => {
    for (const actor of actors) {
      actor.mixer?.stopAllAction();
      scene.remove(actor.group);
    }
    actors.length = 0;
  };

  const populate = (nextAreas: SliceGreenArea[], nextWaterways: SliceWaterway[] = [], nextRoads: SliceRoad[] = []) => {
    clearActors();
    // Build fast ground-road + sidewalk exclusion segments so ducks, koi fish, and crabs NEVER
    // spawn or swim across flat asphalt avenues or pedestrian sidewalks (e.g. 赤岗涌 under 艺苑路).
    type Segment = [number, number, number, number, number, number, number, number, number];
    // Index expanded bounds so wide roads also cover samples across cell edges.
    const cells = new Map<number, Segment[]>();
    const cell = (v: number) => Math.floor(v / 64);
    const key = (x: number, z: number) => x * 65536 + z;
    for (const r of nextRoads) {
      if ((r.layer ?? 0) !== 0 || r.bridge || r.tunnel) continue;
      if (/footway|pedestrian|path|steps|cycleway|service|track/i.test(r.kind)) continue;
      const halfW = Math.max(4.5, (r.widthM && r.widthM > 0 ? r.widthM : 10) * 0.5) + 4.2;
      const clearSq = halfW * halfW;
      const pts = r.points;
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1]!, [bx, bz] = pts[i]!;
        const segment: Segment = [
          ax, az, bx, bz, clearSq,
          Math.min(ax, bx) - halfW, Math.max(ax, bx) + halfW,
          Math.min(az, bz) - halfW, Math.max(az, bz) + halfW,
        ];
        for (let x = cell(segment[5]); x <= cell(segment[6]); x++) {
          for (let z = cell(segment[7]); z <= cell(segment[8]); z++) {
            const id = key(x, z);
            const bucket = cells.get(id);
            if (bucket) bucket.push(segment);
            else cells.set(id, [segment]);
          }
        }
      }
    }
    const isOnRoad = (px: number, pz: number): boolean => {
      const roadSegs = cells.get(key(cell(px), cell(pz)));
      if (!roadSegs) return false;
      for (let i = 0; i < roadSegs.length; i++) {
        const s = roadSegs[i]!;
        if (px < s[5] || px > s[6] || pz < s[7] || pz > s[8]) continue;
        const dx = s[2] - s[0], dz = s[3] - s[1];
        const lenSq = dx * dx + dz * dz;
        const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((px - s[0]) * dx + (pz - s[1]) * dz) / lenSq)) : 0;
        const ex = px - (s[0] + dx * t), ez = pz - (s[1] + dz * t);
        if (ex * ex + ez * ez <= s[4]) return true;
      }
      return false;
    };
    checkOnRoad = isOnRoad;
    const clipRiverToSafeSubSegments = (points: [number, number][]): Array<[[number, number], [number, number]]> => {
      const safe: Array<[[number, number], [number, number]]> = [];
      for (let i = 0; i + 1 < points.length; i++) {
        const [ax, az] = points[i]!, [bx, bz] = points[i + 1]!;
        const segLen = Math.hypot(bx - ax, bz - az);
        if (segLen < 5) continue;
        const steps = Math.max(2, Math.ceil(segLen / 3));
        let runStart: [number, number] | null = null;
        let runEnd: [number, number] | null = null;
        const flush = () => {
          if (runStart && runEnd && Math.hypot(runEnd[0] - runStart[0], runEnd[1] - runStart[1]) >= 5) {
            safe.push([runStart, runEnd]);
          }
          runStart = null;
          runEnd = null;
        };
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const px = ax + (bx - ax) * t;
          const pz = az + (bz - az) * t;
          if (isOnRoad(px, pz)) {
            flush();
          } else {
            if (!runStart) runStart = [px, pz];
            runEnd = [px, pz];
          }
        }
        flush();
      }
      return safe;
    };

    const bounds = (ring: [number, number][]) => ({
      minX: Math.min(...ring.map(([x]) => x)), maxX: Math.max(...ring.map(([x]) => x)),
      minZ: Math.min(...ring.map(([, z]) => z)), maxZ: Math.max(...ring.map(([, z]) => z)),
    });
    const dryAreas = nextAreas.filter((area) => area.footprint.length >= 4 && !/^(water|aquaculture)$/.test(area.kind))
      .map((area) => ({ area, elevation: groundCoverElevation(area), ...bounds(area.footprint) }));
    const isCovered = (ring: [number, number][], elevation: number) => {
      const extent = bounds(ring);
      const overlapping = dryAreas.filter((dry) => dry.elevation > elevation &&
        dry.maxX >= extent.minX && dry.minX <= extent.maxX && dry.maxZ >= extent.minZ && dry.minZ <= extent.maxZ);
      return (x: number, z: number) =>
        (surface?.groundHeightAt(x, z) ?? 0) > Math.max(0.02, elevation) ||
        overlapping.some((dry) => x >= dry.minX && x <= dry.maxX && z >= dry.minZ && z <= dry.maxZ &&
          pointInRing(x, z, dry.area.footprint) && !dry.area.holes?.some((hole) => pointInRing(x, z, hole)));
    };

    // Only spawn aquatic fish & ducks in true open-water ponds/lakes (never in grass/mangrove `wetland` parks!)
    const ponds = nextAreas.filter((area) => area.kind === "water" && area.footprint.length >= 4);
    for (const pond of ponds) {
      const ring = pond.footprint.slice(0, -1);
      if (ring.length < 3) continue;
      const elevation = groundCoverElevation(pond);
      const covered = isCovered(ring, elevation);
      const allowsPosition = (x: number, z: number) => !isOnRoad(x, z) &&
        pointInRing(x, z, ring) && !pond.holes?.some((hole) => pointInRing(x, z, hole)) && !covered(x, z);
      const areaSize = polygonArea(ring);
      const duckCount = pond.kind === "water" ? Math.max(1, Math.min(3, Math.ceil(areaSize / 90))) : 0;
      for (let i = 0; i < duckCount && actors.length < 72; i++) {
        const p = pointInRingRandom(ring);
        if (!p || !allowsPosition(p[0], p[1])) continue;
        const home = new THREE.Vector3(p[0], 0.055, p[1]);
        const group = new THREE.Group();
        group.name = "pond-duck";
        group.position.copy(home);
        group.visible = false;
        scene.add(group);
        const actor: AquaticActor = {
          kind: "duck", group, mixer: null, home, target: null, ring, waterAreaId: pond.id, allowsPosition,
          wait: 0.5 + Math.random() * 3, phase: Math.random() * Math.PI * 2, speed: 0.42, baseY: 0.055,
        };
        attachModel(actor);
        actors.push(actor);
      }
      // Vibrant Koi fish schools swimming visibly near the pond surface
      const fishCount = Math.max(5, Math.min(12, Math.ceil(areaSize / 35)));
      for (let i = 0; i < fishCount && actors.length < 180; i++) {
        const p = pointInRingRandom(ring);
        if (!p || !allowsPosition(p[0], p[1])) continue;
        const home = new THREE.Vector3(p[0], 0.022, p[1]);
        const group = new THREE.Group();
        group.name = "water-koi-fish";
        group.position.copy(home);
        group.visible = false;
        scene.add(group);
        const actor: AquaticActor = {
          kind: "fish", group, mixer: null, home, target: null, ring, waterAreaId: pond.id, allowsPosition,
          wait: Math.random() * 0.9, phase: Math.random() * Math.PI * 2, speed: 0.95 + Math.random() * 0.45, baseY: 0.022,
        };
        attachModel(actor);
        actors.push(actor);
      }
      // Shore crabs along the pond bank
      const crabCount = Math.max(1, Math.min(3, Math.floor(ring.length / 4)));
      for (let i = 0; i < crabCount && actors.length < 200; i++) {
        const vertex = ring[(i * 3) % ring.length]!;
        const next = ring[(i * 3 + 1) % ring.length]!;
        const x = (vertex[0] + next[0]) * 0.5;
        const z = (vertex[1] + next[1]) * 0.5;
        if (isOnRoad(x, z) || isOnRoad(vertex[0], vertex[1]) || isOnRoad(next[0], next[1])) continue;
        const home = new THREE.Vector3(x, 0.045, z);
        const group = new THREE.Group();
        group.name = "water-shore-crab";
        group.position.copy(home);
        group.visible = false;
        scene.add(group);
        const actor: AquaticActor = {
          kind: "crab", group, mixer: null, home, target: null, line: [vertex, next], waterAreaId: pond.id,
          wait: 0.8 + Math.random() * 2.5, phase: Math.random() * Math.PI * 2, speed: 0.28, baseY: 0.045,
        };
        attachModel(actor);
        actors.push(actor);
      }
    }
    // Wide mapped rivers and canals only — clipped strictly to road-free open-water sub-segments
    // so koi fish stay inside the canal surface and never swim onto sidewalks or asphalt roads!
    for (const river of nextWaterways) {
      if (river.points.length < 2 || !/^(river|canal)$/i.test(river.kind)) continue;
      const safeSubSegs = clipRiverToSafeSubSegments(river.points);
      const stride = Math.max(1, Math.floor(safeSubSegs.length / 10));
      for (let i = 0; i < safeSubSegs.length && actors.length < 260; i += stride) {
        const [a, b] = safeSubSegs[i]!;
        const covered = isCovered([a, b], 0.014);
        const allowsPosition = (x: number, z: number) => !isOnRoad(x, z) && !covered(x, z);
        for (let k = 0; k < 3 && actors.length < 260; k++) {
          const t = 0.2 + k * 0.3;
          const x = a[0] + (b[0] - a[0]) * t;
          const z = a[1] + (b[1] - a[1]) * t;
          if (!allowsPosition(x, z)) continue;
          const home = new THREE.Vector3(x, 0.022, z);
          const group = new THREE.Group();
          group.name = "river-koi-fish";
          group.position.copy(home);
          group.visible = false;
          scene.add(group);
          const actor: AquaticActor = {
            kind: "fish", group, mixer: null, home, target: null, line: [a, b], allowsPosition,
            wait: Math.random() * 0.8, phase: Math.random() * Math.PI * 2, speed: 1.05, baseY: 0.022,
          };
          attachModel(actor);
          actors.push(actor);
        }
      }
    }
  };

  populate(areas, waterways, roads);

  const loadTemplate = (url: string, targetSize: number, onReady: (tpl: THREE.Object3D, clips: THREE.AnimationClip[]) => void, kind: AquaticActor["kind"]) => {
    void loader.loadAsync(url).then((gltf) => {
      if (disposed) { disposeModel(gltf.scene); return; }
      const tpl = gltf.scene;
      tpl.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(tpl);
      const size = bounds.getSize(new THREE.Vector3());
      const factor = targetSize / Math.max(kind === "crab" ? size.x : size.z, 0.01);
      const center = bounds.getCenter(new THREE.Vector3());
      const waterline = kind === "fish" ? center.y + size.y * 0.28
        : kind === "duck" ? bounds.min.y + size.y * 0.53 : bounds.min.y;
      tpl.scale.multiplyScalar(factor);
      tpl.position.set(-center.x * factor, -waterline * factor, -center.z * factor);
      tpl.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          // The current models animate with morph targets. Their geometry
          // box includes those targets, so both camera and shadow passes can
          // cull offscreen animals without clipping a tail or claw mid-cycle.
          mesh.frustumCulled = !(mesh instanceof THREE.SkinnedMesh);
          if (mesh.frustumCulled) {
            const geometry = mesh.geometry;
            if (!geometry.boundingBox) geometry.computeBoundingBox();
            geometry.boundingSphere = geometry.boundingBox?.getBoundingSphere(new THREE.Sphere()) ?? null;
          }
        }
      });
      onReady(tpl, gltf.animations);
      for (const actor of actors) attachModel(actor);
    }).catch((error: unknown) => console.warn(`[world2] aquatic model unavailable: ${url}`, error));
  };

  const requestModel = {
    duck: () => loadTemplate(DUCK_URL, 0.72, (tpl, clips) => { duckTemplate = tpl; duckClips = clips; }, "duck"),
    fish: () => loadTemplate(KOI_URL, 0.58, (tpl, clips) => { koiTemplate = tpl; koiClips = clips; }, "fish"),
    crab: () => loadTemplate(CRAB_URL, 0.32, (tpl, clips) => { crabTemplate = tpl; crabClips = clips; }, "crab"),
  };
  const requested = new Set<AquaticActor["kind"]>();

  return {
    get count() { return actors.length; },
    setAreas(nextAreas: SliceGreenArea[], nextWaterways: SliceWaterway[] = [], nextRoads: SliceRoad[] = []) {
      if (disposed) return;
      populate(nextAreas, nextWaterways, nextRoads);
    },
    update(dt: number, focus: { x: number; z: number }) {
      for (const actor of actors) {
        actor.phase += dt;
        const distance = Math.hypot(actor.home.x - focus.x, actor.home.z - focus.z);
        if (distance < 125 && !requested.has(actor.kind)) {
          requested.add(actor.kind);
          requestModel[actor.kind]();
        }
        actor.group.visible = distance < 95 && actor.group.children.length > 0 &&
          (!actor.waterAreaId || !surface || surface.hasWaterArea(actor.waterAreaId)) &&
          (!actor.allowsPosition || actor.allowsPosition(actor.group.position.x, actor.group.position.z));
        if (!actor.group.visible) continue;
        if (!actor.target) {
          actor.wait -= dt;
          if (actor.wait <= 0) {
            if (actor.ring) {
              const p = pointInRingRandom(actor.ring, actor.home.x, actor.home.z, actor.kind === "fish" ? 5.5 : 3.5);
              if (p && actor.allowsPosition?.(p[0], p[1])) actor.target = new THREE.Vector3(p[0], 0, p[1]);
              else actor.wait = 1.2;
            } else if (actor.line && actor.line.length >= 2) {
              const a = actor.line[0]!;
              const b = actor.line[1]!;
              const t = 0.1 + Math.random() * 0.8;
              const jitter = actor.kind === "crab" ? Math.random() - 0.5 : 0;
              const tx = a[0] + (b[0] - a[0]) * t + jitter;
              const tz = a[1] + (b[1] - a[1]) * t - jitter;
              if (actor.allowsPosition ? actor.allowsPosition(tx, tz) : !checkOnRoad(tx, tz)) actor.target = new THREE.Vector3(tx, 0, tz);
              else actor.wait = 0.6;
            }
          }
        }
        if (actor.target) {
          const dx = actor.target.x - actor.group.position.x;
          const dz = actor.target.z - actor.group.position.z;
          const distanceToTarget = Math.hypot(dx, dz);
          const step = Math.min(distanceToTarget, dt * actor.speed);
          const x = actor.group.position.x + (dx / Math.max(distanceToTarget, 0.001)) * step;
          const z = actor.group.position.z + (dz / Math.max(distanceToTarget, 0.001)) * step;
          if (actor.allowsPosition && !actor.allowsPosition(x, z)) {
            actor.target = null;
            actor.wait = 0.6;
            continue;
          }
          actor.group.position.x = x;
          actor.group.position.z = z;
          actor.group.rotation.y = Math.atan2(dx, dz) + (actor.kind === "crab" ? Math.PI / 2 : 0);
          if (distanceToTarget < 0.12) {
            actor.target = null;
            actor.wait = actor.kind === "fish" ? 0.2 + Math.random() * 0.9 : 1.5 + Math.random() * 4;
          }
        }
        if (actor.kind === "duck") actor.group.rotation.z = Math.sin(actor.phase * 2.2) * 0.025;
        if (actor.kind === "crab") {
          if (actor.target) actor.mixer?.update(dt);
        } else {
          actor.group.position.y = actor.baseY + Math.sin(actor.phase * (actor.kind === "fish" ? 3.4 : 2.2)) * (actor.kind === "fish" ? 0.014 : 0.025);
          actor.mixer?.update(dt);
        }
      }
    },
    dispose() {
      disposed = true;
      clearActors();
      if (duckTemplate) { disposeModel(duckTemplate); duckTemplate = null; }
      if (koiTemplate) { disposeModel(koiTemplate); koiTemplate = null; }
      if (crabTemplate) { disposeModel(crabTemplate); crabTemplate = null; }
    },
  };
}

function pointInRing(x: number, z: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

function pointInRingRandom(ring: [number, number][], cx?: number, cz?: number, radius?: number): [number, number] | null {
  const minX = cx === undefined ? Math.min(...ring.map((p) => p[0])) : cx - (radius ?? 0);
  const maxX = cx === undefined ? Math.max(...ring.map((p) => p[0])) : cx + (radius ?? 0);
  const minZ = cz === undefined ? Math.min(...ring.map((p) => p[1])) : cz - (radius ?? 0);
  const maxZ = cz === undefined ? Math.max(...ring.map((p) => p[1])) : cz + (radius ?? 0);
  for (let i = 0; i < 40; i++) {
    const x = minX + Math.random() * (maxX - minX);
    const z = minZ + Math.random() * (maxZ - minZ);
    if (pointInRing(x, z, ring)) return [x, z];
  }
  return null;
}

function polygonArea(ring: [number, number][]): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    area += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(area) / 2;
}

function disposeModel(root: THREE.Object3D): void {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
  });
}
