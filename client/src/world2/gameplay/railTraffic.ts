import * as THREE from "three";
import type { MetroAccessData } from "../data/metroAccess";
import { getRailLineStyle, getTransitLedTexture, type TransitLineStyle } from "../data/gbaTransitLivery";
import { createGLTFLoader } from "./modelLoader";

const METRO_GLB_URL = "./models/train/gba-metro-car.glb?v=2";
const METRO_MID_GLB_URL = "./models/train/gba-metro-mid.glb?v=2";
const HSR_GLB_URL = "./models/train/gba-hsr-cr400af.glb?v=2";
const HSR_MID_GLB_URL = "./models/train/gba-hsr-mid.glb?v=2";

type RailTier = "elevated" | "surface" | "underground" | "hsr";

interface TrackSample {
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  dist: number;
}

interface RailCorridor {
  id: string;
  line: string;
  fromStation: string;
  toStation: string;
  tier: RailTier;
  style: TransitLineStyle;
  samples: TrackSample[];
  totalLength: number;
  midX: number;
  midZ: number;
  speedMps: number;
}

interface LiveTrain {
  corridor: RailCorridor;
  direction: 1 | -1;
  /** Fixed lateral track lane (+1.9 m / -1.9 m) so a train never hops sideways when reversing. */
  trackOffset: number;
  /** Center arc-length distance of the entire 6-car trainset along the corridor (invariant to direction!). */
  centerDist: number;
  dwell: number;
  root: THREE.Group;
  cars: THREE.Object3D[];
  carSpacing: number;
}

export interface RailTrafficSystem {
  update(dt: number, focus: { x: number; z: number }, undergroundVisible: boolean): void;
  setData(regionId: string, data: MetroAccessData | null, focus?: { x: number; z: number }): void;
  dispose(): void;
}

/**
 * Curated real GBA High-Speed Rail corridors (in world meters relative to Shenzhen origin)
 * so CR400AF Fuxing trains visibly glide across elevated HSR viaducts even in regions
 * whose OSM subway pack only contains metro lines.
 */
const GBA_HSR_FALLBACK_CORRIDORS: Record<string, Array<{
  line: string;
  from: string;
  to: string;
  points: [number, number, number][];
}>> = {
  sz: [
    {
      line: "广深港高铁 G6501",
      from: "深圳北站",
      to: "香港西九龙",
      points: [
        [7280, 12.5, -8600], [7260, 12.5, -5200], [7240, 11.5, -1800],
        [7200, -14.0, 600], [7180, -16.0, 2600],
      ],
    },
    {
      line: "广深城际 C7012",
      from: "深圳站",
      to: "广州东站",
      points: [
        [15680, 10.5, 980], [15620, 10.5, -1800], [15500, 11.0, -5200], [15400, 11.0, -8800],
      ],
    },
  ],
  hk: [
    {
      line: "廣深港高鐵 G5602",
      from: "香港西九龍",
      to: "深圳北",
      points: [
        [21120, -14.0, 26200], [20880, -14.0, 24800], [20450, 11.5, 22600], [19950, 12.0, 19800],
      ],
    },
  ],
  gz: [
    {
      line: "广深港高铁 G6201",
      from: "广州南站",
      to: "深圳北站",
      points: [
        [-64900, 13.5, -49200], [-63200, 13.5, -47800], [-61400, 13.5, -46200],
      ],
    },
  ],
};

const _trainProtoCache = new Map<string, Promise<THREE.Object3D | null>>();
const NOSE_SIGN_GEO = new THREE.PlaneGeometry(1.55, 0.30);
const SIDE_SIGN_GEO = new THREE.PlaneGeometry(2.1, 0.34);
const VIADUCT_DRAW_RADIUS_M = 1100;
const TRAIN_VISIBLE_RADIUS_M = 580;

function loadTrainPrototype(url: string): Promise<THREE.Object3D | null> {
  const cached = _trainProtoCache.get(url);
  if (cached) return cached;
  const loader = createGLTFLoader();
  const p = loader.loadAsync(url).then((gltf) => {
    gltf.scene.traverse((n) => {
      if (n instanceof THREE.Mesh) {
        n.castShadow = false;
        n.receiveShadow = true;
      }
    });
    return gltf.scene as THREE.Object3D;
  }).catch((err) => {
    console.warn(`[railTraffic] Failed to load ${url}:`, err);
    return null;
  });
  _trainProtoCache.set(url, p);
  return p;
}

function buildSmoothSamples(rawPoints: [number, number, number][]): { samples: TrackSample[]; total: number } {
  const vecs: THREE.Vector3[] = [];
  for (const [x, y, z] of rawPoints) {
    if (!vecs.length || vecs[vecs.length - 1]!.distanceToSquared(new THREE.Vector3(x, y, z)) > 1.0) {
      vecs.push(new THREE.Vector3(x, y, z));
    }
  }
  if (vecs.length < 2) return { samples: [], total: 0 };

  let approxLen = 0;
  for (let i = 1; i < vecs.length; i++) approxLen += vecs[i]!.distanceTo(vecs[i - 1]!);
  if (approxLen < 60) return { samples: [], total: 0 };

  const curve = new THREE.CatmullRomCurve3(vecs, false, "centripetal", 0.5);
  const steps = Math.max(24, Math.min(480, Math.ceil(approxLen / 6)));
  const pts = curve.getSpacedPoints(steps);
  const samples: TrackSample[] = [];
  let total = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    if (i > 0) total += p.distanceTo(pts[i - 1]!);
    const prev = pts[Math.max(0, i - 1)]!;
    const next = pts[Math.min(pts.length - 1, i + 1)]!;
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const dz = next.z - prev.z;
    const len = Math.max(1e-5, Math.hypot(dx, dy, dz));
    samples.push({ x: p.x, y: p.y, z: p.z, tx: dx / len, ty: dy / len, tz: dz / len, dist: total });
  }
  return { samples, total };
}

function sampleTrack(samples: TrackSample[], dist: number, outPos: THREE.Vector3, outYaw: { yaw: number; pitch: number }) {
  const clamped = Math.max(0, Math.min(samples[samples.length - 1]!.dist, dist));
  let lo = 0;
  let hi = samples.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid]!.dist <= clamped) lo = mid;
    else hi = mid;
  }
  const a = samples[lo]!;
  const b = samples[hi]!;
  const span = Math.max(1e-4, b.dist - a.dist);
  const t = (clamped - a.dist) / span;
  outPos.set(
    a.x + (b.x - a.x) * t,
    a.y + (b.y - a.y) * t,
    a.z + (b.z - a.z) * t,
  );
  // Smoothly interpolate unit tangent so cars glide around curves with zero vertex snapping!
  const tx = a.tx + (b.tx - a.tx) * t;
  const ty = a.ty + (b.ty - a.ty) * t;
  const tz = a.tz + (b.tz - a.tz) * t;
  const horiz = Math.max(1e-4, Math.hypot(tx, tz));
  outYaw.yaw = Math.atan2(tx, tz);
  outYaw.pitch = -Math.atan2(ty, horiz);
}

function buildViaductGeometry(corridors: RailCorridor[], fx: number, fz: number) {
  const group = new THREE.Group();
  group.name = "world2-live-rail-tracks";

  const materials = {
    deck: new THREE.MeshStandardMaterial({ color: 0xb8bec6, roughness: 0.78, metalness: 0.08 }),
    rail: new THREE.MeshStandardMaterial({ color: 0x56606d, roughness: 0.34, metalness: 0.82 }),
    pier: new THREE.MeshStandardMaterial({ color: 0x9aa2ad, roughness: 0.82, metalness: 0.05 }),
  };
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  type Part = keyof typeof materials;
  type Placement = [x: number, y: number, z: number, yaw: number, width: number, height: number, length: number];
  const buckets: Record<Part, Placement[]> = { deck: [], rail: [], pier: [] };
  const maxDistSq = VIADUCT_DRAW_RADIUS_M * VIADUCT_DRAW_RADIUS_M;

  // Build consolidated viaduct deck, pier & twin steel rail InstancedMeshes (max 3 draw calls total!)
  for (const c of corridors) {
    if (c.tier === "underground") continue;
    const isElev = c.tier === "elevated" || c.tier === "hsr";
    const deckW = c.tier === "hsr" ? 4.4 : 3.8;
    const pts = c.samples;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const midX = (a.x + b.x) * 0.5;
      const midY = (a.y + b.y) * 0.5;
      const midZ = (a.z + b.z) * 0.5;
      // Skip deep tunnel sections (e.g. West Kowloon HSR underground portal) and far-off track spans
      if (midY < -1.0) continue;
      if ((midX - fx) ** 2 + (midZ - fz) ** 2 > maxDistSq) continue;
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      if (segLen < 2.0) continue;
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);

      if (isElev && midY > 2.2) {
        buckets.deck.push([midX, midY - 0.42, midZ, yaw, deckW, 0.72, segLen + 0.4]);

        if (i % 3 === 0 && midY > 3.5) {
          buckets.pier.push([a.x, (midY - 0.7) * 0.5, a.z, yaw, 1.4, midY - 0.7, 1.4]);
        }
      }

      // Twin steel running rails (1435 mm standard gauge -> ±0.72 m)
      const nx = Math.cos(yaw);
      const nz = -Math.sin(yaw);
      for (const side of [-0.72, 0.72]) {
        buckets.rail.push([midX + nx * side, midY + 0.04, midZ + nz * side, yaw, 0.11, 0.14, segLen + 0.1]);
      }
    }
  }

  const transform = new THREE.Object3D();
  for (const part of ["deck", "rail", "pier"] as const) {
    const placements = buckets[part];
    if (placements.length === 0) continue;
    const mesh = new THREE.InstancedMesh(geometry, materials[part], placements.length);
    mesh.name = `rail-viaduct-${part}`;
    for (let i = 0; i < placements.length; i++) {
      const [x, y, z, yaw, width, height, length] = placements[i]!;
      transform.position.set(x, y, z);
      transform.rotation.y = yaw;
      transform.scale.set(width, height, length);
      transform.updateMatrix();
      mesh.setMatrixAt(i, transform.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  return { group, dispose() {
    for (const mesh of group.children as THREE.InstancedMesh[]) mesh.dispose();
    geometry.dispose();
    for (const material of Object.values(materials)) material.dispose();
  } };
}

function buildTrainset(
  leadProto: THREE.Object3D,
  midProto: THREE.Object3D | null,
  corridor: RailCorridor,
  direction: 1 | -1,
): LiveTrain {
  const isHsr = corridor.style.isHsr;
  // Standard 6-car articulated formation: [Lead Cab, 4× Flat-End Middle Cars, Rear Cab]
  const carCount = 6;
  const carSpacing = isHsr ? 16.2 : 14.5;
  const lineColor = new THREE.Color(corridor.style.color);

  const root = new THREE.Group();
  root.name = `live-train-${corridor.line}`;
  const cars: THREE.Object3D[] = [];

  const dest = direction === 1 ? corridor.toStation : corridor.fromStation;
  const ledTex = getTransitLedTexture(
    corridor.style.badge,
    dest,
    corridor.style.color,
    "#f8fafc",
  );
    const ledMat = ledTex ? new THREE.MeshBasicMaterial({ map: ledTex, toneMapped: false }) : null;
  if (ledMat) ledMat.userData.ownedByLiveTrain = true;
  const stripeMatCache = new Map<THREE.Material, THREE.Material>();

  for (let i = 0; i < carCount; i++) {
    const isEndCar = i === 0 || i === carCount - 1;
    const car = (isEndCar || !midProto ? leadProto : midProto).clone(true);
    car.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      const next = mats.map((m) => {
        if (!m) return m;
        if (m.name === "Mat_LineStripe" || corridor.tier === "underground") {
          let cached = stripeMatCache.get(m);
          if (!cached) {
            const cloned = m.clone() as THREE.MeshStandardMaterial;
            if (m.name === "Mat_LineStripe") cloned.color.copy(lineColor);
            if (corridor.tier === "underground") cloned.depthTest = false;
            cloned.userData.ownedByLiveTrain = true;
            stripeMatCache.set(m, cloned);
            cached = cloned;
          }
          return cached;
        }
        return m;
      });
      node.material = Array.isArray(node.material) ? next : next[0]!;
    });

    // Reverse the rear lead car so both ends have aerodynamic noses!
    if (i === carCount - 1) car.rotation.y = Math.PI;

    // Mount glowing LED line badge on lead car nose & side of every car (using shared static PlaneGeometry)
    if (ledMat) {
      if (i === 0) {
        const noseSign = new THREE.Mesh(NOSE_SIGN_GEO, ledMat);
        noseSign.position.set(0, isHsr ? 3.15 : 3.20, isHsr ? 5.6 : 7.05);
        car.add(noseSign);
      }
      for (const side of [-1, 1]) {
        const sideSign = new THREE.Mesh(SIDE_SIGN_GEO, ledMat);
        sideSign.position.set(side * (isHsr ? 1.69 : 1.53), isHsr ? 2.95 : 2.95, 0);
        sideSign.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
        car.add(sideSign);
      }
    }

    root.add(car);
    cars.push(car);
  }

  const halfTrain = ((carCount - 1) * carSpacing) * 0.5;
  const usableMin = Math.min(corridor.totalLength * 0.5, halfTrain + 4);
  const usableMax = Math.max(usableMin, corridor.totalLength - halfTrain - 4);
  const initialCenter = usableMin + (usableMax - usableMin) * (0.2 + Math.random() * 0.6);

  return {
    corridor,
    direction,
    trackOffset: direction * 1.9,
    centerDist: initialCenter,
    dwell: 0,
    root,
    cars,
    carSpacing,
  };
}

export function createRailTrafficSystem(
  scene: THREE.Scene,
  groundHeightAt: (x: number, z: number) => number,
): RailTrafficSystem {
  const rootGroup = new THREE.Group();
  rootGroup.name = "world2-rail-traffic-root";
  scene.add(rootGroup);

  let allCorridors: RailCorridor[] = [];
  let activeTracks: ReturnType<typeof buildViaductGeometry> | null = null;
  let activeTrains: LiveTrain[] = [];
  let lastFocusX = Infinity;
  let lastFocusZ = Infinity;
  let rebuildGen = 0;
  let disposed = false;

  const _bogieFront = new THREE.Vector3();
  const _bogieRear = new THREE.Vector3();
  const _bogieMid = new THREE.Vector3();
  const _centerSample = new THREE.Vector3();
  const _tmpAng = { yaw: 0, pitch: 0 };

  const clearActive = () => {
    if (activeTracks) {
      rootGroup.remove(activeTracks.group);
      activeTracks.dispose();
      activeTracks = null;
    }
    const disposedMats = new Set<THREE.Material>();
    for (const t of activeTrains) {
      rootGroup.remove(t.root);
      t.root.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        for (const m of mats) {
          if (m && m.userData?.ownedByLiveTrain && !disposedMats.has(m)) {
            disposedMats.add(m);
            m.dispose();
          }
        }
      });
    }
    activeTrains = [];
  };

  const corridorDistance = (c: RailCorridor, fx: number, fz: number): number => {
    let best = Math.hypot(c.midX - fx, c.midZ - fz);
    const step = Math.max(1, Math.floor(c.samples.length / 8));
    for (let i = 0; i < c.samples.length; i += step) {
      const s = c.samples[i]!;
      const d = Math.hypot(s.x - fx, s.z - fz);
      if (d < best) best = d;
    }
    return best;
  };

  const setTrainXray = (train: LiveTrain, xray: boolean) => {
    if (train.root.userData.xray === xray) return;
    train.root.userData.xray = xray;
    train.root.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      node.renderOrder = xray ? 18 : 0;
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      for (const m of mats) {
        if (!m) continue;
        if (m.depthTest === xray) {
          m.depthTest = !xray;
          m.needsUpdate = true;
        }
      }
    });
  };

  const rebuildNearFocus = (fx: number, fz: number) => {
    lastFocusX = fx;
    lastFocusZ = fz;
    if (!allCorridors.length) return;
    const gen = ++rebuildGen;

    // Select up to 6 closest corridors within 2,000 m (up to 3 elevated/HSR/surface + up to 3 underground)
    const ranked = allCorridors
      .map((c) => ({ c, d: corridorDistance(c, fx, fz) }))
      .filter((item) => item.d <= 2000)
      .sort((a, b) => a.d - b.d);

    const chosen: RailCorridor[] = [];
    let elevCount = 0;
    let underCount = 0;
    for (const { c } of ranked) {
      if (c.tier === "underground") {
        if (underCount >= 3) continue;
        underCount++;
      } else {
        if (elevCount >= 3) continue;
        elevCount++;
      }
      chosen.push(c);
      if (chosen.length >= 6) break;
    }

    clearActive();
    if (!chosen.length) return;

    activeTracks = buildViaductGeometry(chosen, fx, fz);
    rootGroup.add(activeTracks.group);

    void Promise.all([
      loadTrainPrototype(METRO_GLB_URL),
      loadTrainPrototype(METRO_MID_GLB_URL),
      loadTrainPrototype(HSR_GLB_URL),
      loadTrainPrototype(HSR_MID_GLB_URL),
    ]).then(([metroLead, metroMid, hsrLead, hsrMid]) => {
      if (disposed || gen !== rebuildGen) return;
      for (const c of chosen) {
        const leadProto = c.style.isHsr ? (hsrLead ?? metroLead) : (metroLead ?? hsrLead);
        const midProto = c.style.isHsr ? (hsrMid ?? metroMid) : (metroMid ?? hsrMid);
        if (!leadProto) continue;
        // One articulated 6-car trainset per active corridor keeps rail motion vivid while eliminating 1,000+ redundant car draw calls
        const dirs: Array<1 | -1> = c.style.isHsr && c.totalLength > 1200 ? [1, -1] : [1];
        for (const dir of dirs) {
          const train = buildTrainset(leadProto, midProto, c, dir);
          train.root.visible = false;
          rootGroup.add(train.root);
          activeTrains.push(train);
        }
      }
    });
  };

  return {
    setData(regionId: string, data: MetroAccessData | null, focus?: { x: number; z: number }) {
      rebuildGen++;
      allCorridors = [];
      clearActive();
      lastFocusX = Infinity;
      lastFocusZ = Infinity;

      if (data?.connections) {
        for (const [key, [line, rawPts]] of Object.entries(data.connections)) {
          if (!rawPts || rawPts.length < 2) continue;
          const [fromStation = "", toStation = ""] = key.split("|");
          const style = getRailLineStyle(regionId, line);
          const isSurfaceLightRail = /轻轨|輕鐵|有轨|有軌|電車|电车|tram|light\s*rail/i.test(line);
          const raw3d: [number, number, number][] = [];
          let maxY = -Infinity;
          let minY = Infinity;
          let hasExplicitY = false;
          for (let i = 0; i < rawPts.length; i++) {
            const [px, pz, pyRaw] = rawPts[i]!;
            const explicit = Number.isFinite(pyRaw);
            if (explicit) hasExplicitY = true;
            // Metro connections without explicit 3D elevation are underground subway tunnels (-12.5m),
            // NOT surface streetcars cutting through ground-level streets and buildings!
            const defaultOffset = style.isHsr || isSurfaceLightRail ? 0 : -12.5;
            const py = explicit ? (pyRaw as number) : groundHeightAt(px, pz) + defaultOffset;
            if (py > maxY) maxY = py;
            if (py < minY) minY = py;
            raw3d.push([px, py, pz]);
          }
          const { samples, total } = buildSmoothSamples(raw3d);
          if (total < 60 || samples.length < 2) continue;
          const tier: RailTier = style.isHsr
            ? "hsr"
            : maxY > 2.5
              ? "elevated"
              : (!hasExplicitY && !isSurfaceLightRail) || minY < -2.0
                ? "underground"
                : "surface";
          const mid = samples[Math.floor(samples.length / 2)]!;
          allCorridors.push({
            id: `${regionId}:${key}`,
            line,
            fromStation,
            toStation,
            tier,
            style,
            samples,
            totalLength: total,
            midX: mid.x,
            midZ: mid.z,
            speedMps: style.isHsr ? 42 : tier === "elevated" ? 22 : 20,
          });
        }
      }

      // Append curated real GBA HSR corridors for this region
      for (const hsr of GBA_HSR_FALLBACK_CORRIDORS[regionId] ?? []) {
        const { samples, total } = buildSmoothSamples(hsr.points);
        if (total < 60 || samples.length < 2) continue;
        const mid = samples[Math.floor(samples.length / 2)]!;
        allCorridors.push({
          id: `${regionId}:hsr:${hsr.line}`,
          line: hsr.line,
          fromStation: hsr.from,
          toStation: hsr.to,
          tier: "hsr",
          style: getRailLineStyle(regionId, hsr.line),
          samples,
          totalLength: total,
          midX: mid.x,
          midZ: mid.z,
          speedMps: 46,
        });
      }

      if (focus) rebuildNearFocus(focus.x, focus.z);
    },

    update(dt: number, focus: { x: number; z: number }, undergroundVisible: boolean) {
      if (!allCorridors.length) return;
      if (Math.hypot(focus.x - lastFocusX, focus.z - lastFocusZ) > 650) {
        rebuildNearFocus(focus.x, focus.z);
      }

      // Smooth frame-delta filtering + ease-in/out station ramps + dual-bogie lookAt
      // so the entire 6-car trainset glides continuously as one rigid-coupled articulated
      // train with ZERO car telescoping, ZERO slope-pitch mismatch, and ZERO vertex snapping.
      const stepDt = Math.min(0.033, Math.max(0.001, dt));
      const visRadiusSq = TRAIN_VISIBLE_RADIUS_M * TRAIN_VISIBLE_RADIUS_M;
      for (const train of activeTrains) {
        const isUnderground = train.corridor.tier === "underground";
        if (isUnderground && !undergroundVisible) {
          train.root.visible = false;
          continue;
        }

        const totalLen = train.corridor.totalLength;
        const halfTrainLen = ((train.cars.length - 1) * train.carSpacing) * 0.5;
        const minCenter = Math.min(totalLen * 0.5, halfTrainLen + 5);
        const maxCenter = Math.max(minCenter, totalLen - halfTrainLen - 5);
        const canMove = maxCenter > minCenter + 6;

        if (!canMove) {
          train.centerDist = totalLen * 0.5;
        } else if (train.dwell > 0) {
          train.dwell = Math.max(0, train.dwell - stepDt);
        } else {
          // Smooth S-curve acceleration/braking near both station ends
          const distToEnd = train.direction === 1 ? (maxCenter - train.centerDist) : (train.centerDist - minCenter);
          const distFromStart = train.direction === 1 ? (train.centerDist - minCenter) : (maxCenter - train.centerDist);
          const ramp = Math.min(1, Math.max(0.16, Math.min(distToEnd, distFromStart) / 70));
          train.centerDist += train.direction * train.corridor.speedMps * ramp * stepDt;
          if (train.centerDist >= maxCenter) {
            train.centerDist = maxCenter;
            train.direction = -1;
            train.dwell = 2.6;
          } else if (train.centerDist <= minCenter) {
            train.centerDist = minCenter;
            train.direction = 1;
            train.dwell = 2.6;
          }
        }

        // Distance-cull distant trains & tunnel-portal trains (>580m or deep below ground when X-ray is off)
        sampleTrack(train.corridor.samples, train.centerDist, _centerSample, _tmpAng);
        const distSq = (_centerSample.x - focus.x) ** 2 + (_centerSample.z - focus.z) ** 2;
        const inTunnelBelowStreet = !isUnderground && !undergroundVisible && _centerSample.y < -3.0;
        if (distSq > visRadiusSq || inTunnelBelowStreet) {
          train.root.visible = false;
          continue;
        }
        train.root.visible = true;
        if (isUnderground) setTrainXray(train, undergroundVisible);

        // Place every car by sampling its exact front & rear bogie positions on the smooth spline!
        // Both bogies sit 100% flush on the rails regardless of slope, curve, or travel direction.
        const halfCarCount = (train.cars.length - 1) * 0.5;
        const bogieHalfWheelbase = train.corridor.style.isHsr ? 5.0 : 4.5;
        const lateralOffset = train.trackOffset;
        for (let ci = 0; ci < train.cars.length; ci++) {
          const car = train.cars[ci]!;
          // Car 0 is always at the +s end, Car N-1 at the -s end -> zero order-flip or telescoping!
          const carDist = train.centerDist + (halfCarCount - ci) * train.carSpacing;
          sampleTrack(train.corridor.samples, carDist + bogieHalfWheelbase, _bogieFront, _tmpAng);
          const fx = Math.cos(_tmpAng.yaw) * lateralOffset;
          const fz = -Math.sin(_tmpAng.yaw) * lateralOffset;
          _bogieFront.x += fx;
          _bogieFront.z += fz;

          sampleTrack(train.corridor.samples, carDist - bogieHalfWheelbase, _bogieRear, _tmpAng);
          const rx = Math.cos(_tmpAng.yaw) * lateralOffset;
          const rz = -Math.sin(_tmpAng.yaw) * lateralOffset;
          _bogieRear.x += rx;
          _bogieRear.z += rz;

          _bogieMid.addVectors(_bogieFront, _bogieRear).multiplyScalar(0.5);
          car.position.set(_bogieMid.x, _bogieMid.y + 0.05, _bogieMid.z);
          // Rear cab (ci === last) faces -s so both ends of the 6-car train have outward noses!
          if (ci === train.cars.length - 1) {
            car.lookAt(_bogieRear.x, _bogieRear.y + 0.05, _bogieRear.z);
          } else {
            car.lookAt(_bogieFront.x, _bogieFront.y + 0.05, _bogieFront.z);
          }
        }
      }
    },

    dispose() {
      disposed = true;
      clearActive();
      scene.remove(rootGroup);
    },
  };
}
