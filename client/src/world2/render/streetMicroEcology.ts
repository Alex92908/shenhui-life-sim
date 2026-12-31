import { canopyRadius, type CanopyClearance } from "./canopyClearance";
import { crossingPart, pedestrianLED } from "./crossingGarden";
/**
 * Shenzhen Core-District Street Micro-Ecology (`#world2`):
 *
 * Adds authentic 0–5.5m street-level density ("烟火气") along real OSM road curbs
 * and intersections inside a 165m streaming bubble around the player using HD
 * Blender 5.3.0 Draco PBR GLBs & GPU InstancedMeshes (zero FPS hit!):
 *   1. Brushed-steel architectural sidewalk safety bollards (`hd-safety-bollard.glb`)
 *   2. Beveled granite planter troughs + botanical leaf fronds & bougainvillea (`hd-granite-planter.glb`)
 *   3. Cast-iron municipal red fire hydrants with brass nozzles (`hd-fire-hydrant.glb`)
 *   4. Streamed Shenzhen cantilever intersection traffic lights (poles, overhang arms,
 *      housings & animated glowing Red/Amber/Green LED lenses across ALL 11 GBA cities!)
 */
import * as THREE from "three";
import type { SliceBuilding, SliceRoad } from "../cityData";
import { createGLTFLoader } from "../gameplay/modelLoader";
import { findIntersections, isElevatedRoad, MARKING_Y, roadWidth, SIDEWALK_Y, sidewalkWidth } from "./roads";
import type { PhysicsWorld } from "../physics";

export interface StreetMicroEcology {
  update(
    focus: { x: number; z: number },
    roads: ReadonlyArray<SliceRoad>,
    visible: boolean,
    dt?: number,
    buildings?: ReadonlyArray<SliceBuilding>,
    canopy?: CanopyClearance,
  ): void;
  /** Exact visual pavement elevation above terrain base y (sidewalk / marking / road / plaza) so feet never sink. */
  surfaceLiftAt(x: number, z: number): number;
  isPoleBlocked(x: number, z: number, radius?: number): boolean;
  forEachActivePole(cb: (x: number, z: number, r: number) => void): void;
  dispose(): void;
}

const MAX_BOLLARDS = 260;
const MAX_PLANTERS = 140;
const MAX_HYDRANTS = 70;
const MAX_SIGNALS = 64;
const MAX_PED_SIGNALS = 64;
const MAX_STREET_TREES = 72;
const MAX_MEDIAN_BEDS = 64;
const STREAM_RADIUS_M = 220;
const TREE_STREAM_RADIUS_M = 165;

interface InstancedPart {
  mesh: THREE.InstancedMesh;
  localMatrix: THREE.Matrix4;
  geometry: THREE.BufferGeometry;
  materials: THREE.Material[];
}

function buildInstancedPartsFromGlb(
  template: THREE.Object3D,
  maxCount: number,
  namePrefix: string,
  targetHeightM?: number,
): InstancedPart[] {
  template.updateMatrixWorld(true);
  if (targetHeightM && targetHeightM > 0) {
    const box = new THREE.Box3().setFromObject(template);
    const size = box.getSize(new THREE.Vector3());
    const scale = targetHeightM / Math.max(0.05, size.y);
    template.scale.multiplyScalar(scale);
    template.updateMatrixWorld(true);
    const fitted = new THREE.Box3().setFromObject(template);
    const center = fitted.getCenter(new THREE.Vector3());
    template.position.x -= center.x;
    template.position.y -= fitted.min.y;
    template.position.z -= center.z;
    template.updateMatrixWorld(true);
  }
  const parts: InstancedPart[] = [];
  template.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !node.geometry) return;
    const baseGeo = node.geometry.clone();
    const groups = baseGeo.groups.length > 0 && Array.isArray(node.material)
      ? baseGeo.groups
      : [{ start: 0, count: baseGeo.index ? baseGeo.index.count : baseGeo.attributes.position!.count, materialIndex: 0 }];
    const rawMats = Array.isArray(node.material) ? node.material : [node.material];
    for (let gi = 0; gi < groups.length; gi++) {
      const grp = groups[gi]!;
      const srcMat = rawMats[grp.materialIndex ?? 0] ?? rawMats[0];
      if (!srcMat) continue;
      let geo = baseGeo.clone();
      geo.clearGroups();
      if (groups.length > 1 && geo.index) {
        const subIdx = geo.index.array.slice(grp.start, grp.start + grp.count);
        geo.setIndex(new THREE.BufferAttribute(subIdx, 1));
      }
      const mat = srcMat.clone() as THREE.MeshStandardMaterial;
      if (mat && (mat.transparent || /leaf|leaves|frond|foliage/i.test(mat.name))) {
        mat.transparent = false;
        mat.alphaTest = Math.max(mat.alphaTest ?? 0, 0.42);
        mat.depthWrite = true;
        mat.depthTest = true;
        mat.side = THREE.DoubleSide;
        mat.needsUpdate = true;
      }
      const inst = new THREE.InstancedMesh(geo, mat, maxCount);
      inst.name = `${namePrefix}-${parts.length}`;
      inst.count = 0;
      inst.castShadow = false;
      inst.receiveShadow = false;
      inst.frustumCulled = true;
      parts.push({
        mesh: inst,
        localMatrix: node.matrixWorld.clone(),
        geometry: geo,
        materials: [mat],
      });
    }
    baseGeo.dispose();
  });
  return parts;
}

function roadYawAtPoint(road: SliceRoad, x: number, z: number): number {
  let bestD2 = Infinity;
  let yaw = 0;
  for (let i = 0; i < road.points.length - 1; i++) {
    const [ax, az] = road.points[i]!;
    const [bx, bz] = road.points[i + 1]!;
    const dx = bx - ax;
    const dz = bz - az;
    const len2 = dx * dx + dz * dz;
    if (len2 < 1e-4) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
    const px = ax + dx * t;
    const pz = az + dz * t;
    const d2 = (px - x) ** 2 + (pz - z) ** 2;
    if (d2 < bestD2) {
      bestD2 = d2;
      yaw = Math.atan2(-dz, dx);
    }
  }
  return yaw;
}

export function createStreetMicroEcology(
  scene: THREE.Scene,
  groundHeightAt: (x: number, z: number) => number,
  baseSignals: ReadonlyArray<{ x: number; z: number }> = [],
  physics?: PhysicsWorld,
): StreetMicroEcology {
  const root = new THREE.Group();
  root.name = "world2-street-micro-ecology";
  scene.add(root);
  const poleColliders: ReturnType<PhysicsWorld["world"]["createCollider"]>[] = [];
  const clearPoleColliders = () => {
    if (!physics) return;
    for (const c of poleColliders) physics.world.removeCollider(c, true);
    poleColliders.length = 0;
  };

  let disposed = false;
  let bollardParts: InstancedPart[] = [];
  let planterParts: InstancedPart[] = [];
  let hydrantParts: InstancedPart[] = [];
  let banyanTreeParts: InstancedPart[] = [];
  let terminaliaTreeParts: InstancedPart[] = [];
  let palmTreeParts: InstancedPart[] = [];
  let hedgeBedParts: InstancedPart[] = [];

  // ── Streamed Dual-Type Shenzhen Traffic Signals (GPU InstancedMesh, zero FPS hit) ──
  // Type A: Overhead L-Cantilever Vehicle Signal (6.2m sidewalk pole + 5.6m cross-arm over lanes
  //         + double-sided horizontal Red/Amber/Green LED bar at y=5.58m).
  const sigPoleGeo = new THREE.CylinderGeometry(0.10, 0.14, 6.2, 10);
  sigPoleGeo.translate(0, 3.1, 0);
  const sigArmGeo = new THREE.CylinderGeometry(0.07, 0.095, 5.6, 8);
  sigArmGeo.rotateZ(Math.PI / 2);
  sigArmGeo.translate(2.75, 5.95, 0);
  // Horizontal Chinese urban signal bar suspended from the overhead cantilever arm over the lanes
  // Includes integrated Shenzhen digital LED countdown screen on the left end (x=3.12)!
  const sigBoxGeo = new THREE.BoxGeometry(2.08, 0.48, 0.34);
  sigBoxGeo.translate(3.96, 5.58, 0);
  const sigLensGeo = new THREE.SphereGeometry(0.13, 10, 8);
  const sigTimerGeo = new THREE.PlaneGeometry(0.46, 0.40);

  // Type B: Ground-Level Standing Pedestrian Crosswalk Signal (落地式行人过街红绿灯)
  // Dedicated 2.75m slim sidewalk post right at the zebra crossing corner with a base flange,
  // vertical 2-aspect signal box (y=2.48m), and double-sided glowing Red (top) / Green (bottom) lenses.
  const pedPoleGeo = new THREE.CylinderGeometry(0.055, 0.075, 2.75, 32);
  pedPoleGeo.translate(0, 1.375, 0);
  const pedBaseGeo = new THREE.CylinderGeometry(0.14, 0.17, 0.12, 32);
  pedBaseGeo.translate(0, 0.06, 0);
  const pedBoxGeo = new THREE.BufferGeometry();
  crossingPart("Housing", pedBoxGeo);
  const stopLED = pedestrianLED(false);
  const walkLED = pedestrianLED(true);

  const sigMetalMat = new THREE.MeshStandardMaterial({ color: 0x3a4046, metalness: 0.55, roughness: 0.42 });
  const sigHousingMat = new THREE.MeshStandardMaterial({ color: 0x1e2226, metalness: 0.25, roughness: 0.58 });
  const makeLensMat = (color: number, emissive: number, intensity: number) =>
    new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: intensity, roughness: 0.22 });

  const lensMats = [
    {
      red: makeLensMat(0x7a201c, 0xff2119, 2.0),
      amber: makeLensMat(0x8a651b, 0xffb51d, 0.06),
      green: makeLensMat(0x195a36, 0x22ff78, 0.06),
    },
    {
      red: makeLensMat(0x7a201c, 0xff2119, 0.06),
      amber: makeLensMat(0x8a651b, 0xffb51d, 0.06),
      green: makeLensMat(0x195a36, 0x22ff78, 2.0),
    },
  ] as const;

  const pedLensMats = [
    {
      red: makeLensMat(0x7a201c, 0xff261e, 2.1),
      green: makeLensMat(0x175a38, 0x1aff7a, 0.06),
    },
    {
      red: makeLensMat(0x7a201c, 0xff261e, 0.06),
      green: makeLensMat(0x175a38, 0x1aff7a, 2.1),
    },
  ] as const;

  sigHousingMat.side = THREE.DoubleSide;
  for (const phase of pedLensMats) {
    phase.red.side = phase.green.side = THREE.DoubleSide;
    phase.red.color.setHex(0x210906);
    phase.green.color.setHex(0x05180a);
  }
  const makeInst = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, maxCount = MAX_SIGNALS) => {
    const m = new THREE.InstancedMesh(geo, mat, maxCount);
    m.name = name;
    m.count = 0;
    m.castShadow = false;
    m.receiveShadow = false;
    m.frustumCulled = false;
    root.add(m);
    return m;
  };
  const sigPoleInst = makeInst(sigPoleGeo, sigMetalMat, "streamed-signal-poles", MAX_SIGNALS);
  const sigArmInst = makeInst(sigArmGeo, sigMetalMat, "streamed-signal-arms", MAX_SIGNALS);
  const sigBoxInst = makeInst(sigBoxGeo, sigHousingMat, "streamed-signal-housings", MAX_SIGNALS);
  const sigLenses = [
    {
      red: makeInst(sigLensGeo, lensMats[0].red, "streamed-signal-red-0", MAX_SIGNALS * 2),
      amber: makeInst(sigLensGeo, lensMats[0].amber, "streamed-signal-amber-0", MAX_SIGNALS * 2),
      green: makeInst(sigLensGeo, lensMats[0].green, "streamed-signal-green-0", MAX_SIGNALS * 2),
    },
    {
      red: makeInst(sigLensGeo, lensMats[1].red, "streamed-signal-red-1", MAX_SIGNALS * 2),
      amber: makeInst(sigLensGeo, lensMats[1].amber, "streamed-signal-amber-1", MAX_SIGNALS * 2),
      green: makeInst(sigLensGeo, lensMats[1].green, "streamed-signal-green-1", MAX_SIGNALS * 2),
    },
  ] as const;

  // Shared 64x64 Shenzhen LED countdown canvases (1 per axis, redrawn at most 1 Hz — zero FPS impact!)
  const makeTimerPanel = () => {
    const canvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
    if (canvas) { canvas.width = 64; canvas.height = 64; }
    const ctx = canvas?.getContext("2d") ?? null;
    const tex = canvas ? new THREE.CanvasTexture(canvas) : null;
    if (tex) tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: 0xffffff, toneMapped: false });
    return { canvas, ctx, tex, mat, lastKey: "" };
  };
  const timerPanels = [makeTimerPanel(), makeTimerPanel()] as const;
  const drawTimerPanel = (axis: 0 | 1, sec: number, hexColor: string) => {
    const p = timerPanels[axis];
    const key = `${sec}:${hexColor}`;
    if (p.lastKey === key || !p.ctx || !p.tex) return;
    p.lastKey = key;
    const ctx = p.ctx;
    ctx.fillStyle = "#090b0d";
    ctx.fillRect(0, 0, 64, 64);
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, 60, 60);
    ctx.fillStyle = hexColor;
    ctx.font = "bold 42px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(sec).padStart(2, "0"), 32, 34);
    p.tex.needsUpdate = true;
  };
  drawTimerPanel(0, 5, "#24ff82");
  drawTimerPanel(1, 6, "#ff3428");

  const sigTimers = [
    makeInst(sigTimerGeo, timerPanels[0].mat, "streamed-signal-timer-0", MAX_SIGNALS * 2),
    makeInst(sigTimerGeo, timerPanels[1].mat, "streamed-signal-timer-1", MAX_SIGNALS * 2),
  ] as const;

  const pedPoleInst = makeInst(pedPoleGeo, sigMetalMat, "streamed-ped-signal-poles", MAX_PED_SIGNALS);
  const pedBaseInst = makeInst(pedBaseGeo, sigMetalMat, "streamed-ped-signal-bases", MAX_PED_SIGNALS);
  const pedBoxInst = makeInst(pedBoxGeo, sigHousingMat, "streamed-ped-signal-housings", MAX_PED_SIGNALS);
  const pedLenses = [
    {
      red: makeInst(stopLED, pedLensMats[0].red, "streamed-ped-red-0", MAX_PED_SIGNALS * 2),
      green: makeInst(walkLED, pedLensMats[0].green, "streamed-ped-green-0", MAX_PED_SIGNALS * 2),
    },
    {
      red: makeInst(stopLED, pedLensMats[1].red, "streamed-ped-red-1", MAX_PED_SIGNALS * 2),
      green: makeInst(walkLED, pedLensMats[1].green, "streamed-ped-green-1", MAX_PED_SIGNALS * 2),
    },
  ] as const;

  const bollardMatrices: THREE.Matrix4[] = [];
  const planterMatrices: THREE.Matrix4[] = [];
  const hydrantMatrices: THREE.Matrix4[] = [];
  const banyanMatrices: THREE.Matrix4[] = [];
  const terminaliaMatrices: THREE.Matrix4[] = [];
  const palmMatrices: THREE.Matrix4[] = [];
  const treePitMatrices: THREE.Matrix4[] = [];
  const treeShadeMatrices: THREE.Matrix4[] = [];
  const medianBedMatrices: THREE.Matrix4[] = [];
  const activePoles: Array<{ x: number; z: number; r: number }> = [];
  const tmpMat = new THREE.Matrix4();
  const lensOffsetMat = new THREE.Matrix4();

  // Architectural beveled dark-granite sidewalk tree-pit curb + dark soil grate + soft dappled canopy contact shade (3 draw calls total!)
  const treePitRimGeo = new THREE.BoxGeometry(1.66, 0.11, 1.66);
  treePitRimGeo.translate(0, 0.055, 0);
  const treePitRimMat = new THREE.MeshStandardMaterial({ color: 0x7a7e84, roughness: 0.78, metalness: 0.06 });
  const treePitRimInst = makeInst(treePitRimGeo, treePitRimMat, "streamed-tree-pit-rims", MAX_STREET_TREES * 2);

  const treePitSoilGeo = new THREE.BoxGeometry(1.30, 0.125, 1.30);
  treePitSoilGeo.translate(0, 0.062, 0);
  const treePitSoilMat = new THREE.MeshStandardMaterial({ color: 0x3b332a, roughness: 0.96, metalness: 0.02 });
  const treePitSoilInst = makeInst(treePitSoilGeo, treePitSoilMat, "streamed-tree-pit-soil", MAX_STREET_TREES * 2);

  const treeShadeCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  if (treeShadeCanvas) {
    treeShadeCanvas.width = 128;
    treeShadeCanvas.height = 128;
    const sctx = treeShadeCanvas.getContext("2d");
    if (sctx) {
      for (const l of [
        { x: 64, y: 64, r: 54, a: 0.30 },
        { x: 46, y: 54, r: 30, a: 0.18 },
        { x: 80, y: 58, r: 28, a: 0.18 },
        { x: 60, y: 80, r: 26, a: 0.16 },
      ]) {
        const g = sctx.createRadialGradient(l.x, l.y, 4, l.x, l.y, l.r);
        g.addColorStop(0, `rgba(16, 26, 34, ${l.a})`);
        g.addColorStop(0.65, `rgba(20, 30, 38, ${l.a * 0.45})`);
        g.addColorStop(1, "rgba(20, 30, 38, 0)");
        sctx.fillStyle = g;
        sctx.beginPath();
        sctx.arc(l.x, l.y, l.r, 0, Math.PI * 2);
        sctx.fill();
      }
    }
  }
  const treeShadeTex = treeShadeCanvas ? new THREE.CanvasTexture(treeShadeCanvas) : null;
  if (treeShadeTex) treeShadeTex.colorSpace = THREE.SRGBColorSpace;
  const treeShadeGeo = new THREE.PlaneGeometry(5.6, 5.6);
  treeShadeGeo.rotateX(-Math.PI / 2);
  const treeShadeMat = new THREE.MeshBasicMaterial({
    ...(treeShadeTex ? { map: treeShadeTex } : { color: 0x162028 }),
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const treeShadeInst = makeInst(treeShadeGeo, treeShadeMat, "streamed-tree-canopy-shades", MAX_STREET_TREES * 2);
  treeShadeInst.renderOrder = 3;

  const syncSingleInst = (inst: THREE.InstancedMesh, matrices: THREE.Matrix4[]) => {
    const count = Math.min(inst.instanceMatrix.count, matrices.length);
    for (let i = 0; i < count; i++) inst.setMatrixAt(i, matrices[i]!);
    inst.count = count;
    inst.visible = count > 0;
    inst.instanceMatrix.needsUpdate = true;
  };

  const syncParts = (parts: InstancedPart[], matrices: THREE.Matrix4[]) => {
    for (const part of parts) {
      const count = Math.min(matrices.length, part.mesh.instanceMatrix.count);
      for (let i = 0; i < count; i++) {
        tmpMat.multiplyMatrices(matrices[i]!, part.localMatrix);
        part.mesh.setMatrixAt(i, tmpMat);
      }
      part.mesh.count = count;
      part.mesh.visible = count > 0;
      if (!count) continue;
      part.mesh.instanceMatrix.clearUpdateRanges();
      part.mesh.instanceMatrix.addUpdateRange(0, count * 16);
      part.mesh.instanceMatrix.needsUpdate = true;
      part.mesh.computeBoundingSphere();
    }
  };

  const loader = createGLTFLoader();
  void loader.loadAsync("./models/world/streetscape/hd-granite-planter.glb?v=2").then((gltf) => {
    if (disposed) return;
    planterParts = buildInstancedPartsFromGlb(gltf.scene, MAX_PLANTERS, "hd-planter");
    for (const p of planterParts) root.add(p.mesh);
    syncParts(planterParts, planterMatrices);
  }).catch(() => {});

  void loader.loadAsync("./models/world/streetscape/hd-safety-bollard.glb").then((gltf) => {
    if (disposed) return;
    bollardParts = buildInstancedPartsFromGlb(gltf.scene, MAX_BOLLARDS, "hd-bollard");
    for (const p of bollardParts) root.add(p.mesh);
    syncParts(bollardParts, bollardMatrices);
  }).catch(() => {});

  void loader.loadAsync("./models/world/streetscape/hd-fire-hydrant.glb").then((gltf) => {
    if (disposed) return;
    hydrantParts = buildInstancedPartsFromGlb(gltf.scene, MAX_HYDRANTS, "hd-hydrant");
    for (const p of hydrantParts) root.add(p.mesh);
    syncParts(hydrantParts, hydrantMatrices);
  }).catch(() => {});

  const radii = [Infinity, Infinity, Infinity];
  void loader.loadAsync("./models/world/vegetation/gba-banyan.glb").then((gltf) => {
    if (disposed) return;
    banyanTreeParts = buildInstancedPartsFromGlb(gltf.scene, MAX_STREET_TREES, "hd-street-banyan", 8.8);
    for (const p of banyanTreeParts) root.add(p.mesh);
    radii[0] = canopyRadius(gltf.scene);
    lastCx = Infinity;
  }).catch(() => {});

  void loader.loadAsync("./models/world/vegetation/gba-terminalia.glb").then((gltf) => {
    if (disposed) return;
    terminaliaTreeParts = buildInstancedPartsFromGlb(gltf.scene, MAX_STREET_TREES, "hd-street-terminalia", 8.4);
    for (const p of terminaliaTreeParts) root.add(p.mesh);
    radii[1] = canopyRadius(gltf.scene);
    lastCx = Infinity;
  }).catch(() => {});

  void loader.loadAsync("./models/world/vegetation/gba-royal-palm.glb").then((gltf) => {
    if (disposed) return;
    palmTreeParts = buildInstancedPartsFromGlb(gltf.scene, MAX_STREET_TREES, "hd-street-palm", 10.6);
    for (const p of palmTreeParts) root.add(p.mesh);
    radii[2] = canopyRadius(gltf.scene);
    lastCx = Infinity;
  }).catch(() => {});

  void loader.loadAsync("./models/world/streetscape/hd-hedge-bed-segment.glb?v=2").then((gltf) => {
    if (disposed) return;
    hedgeBedParts = buildInstancedPartsFromGlb(gltf.scene, MAX_MEDIAN_BEDS, "hd-median-hedge");
    for (const p of hedgeBedParts) root.add(p.mesh);
    syncParts(hedgeBedParts, medianBedMatrices);
  }).catch(() => {});

  const dummy = new THREE.Object3D();
  let lastCx = Infinity;
  let lastCz = Infinity;
  let lastRoads: readonly SliceRoad[] | undefined;
  let lastBuildings: readonly SliceBuilding[] | undefined;
  let lastCanopy: CanopyClearance | undefined;
  let signalElapsed = 0;
  let lastSignalPhase = -1;
  type CachedGroundSeg = { ax: number; az: number; ux: number; uz: number; len: number; halfW: number; sw: number };
  let cachedGroundSegs: CachedGroundSeg[] = [];

  return {
    update(focus, roads, visible, dt = 0, buildings = [], canopy) {
      root.visible = visible;
      if (!visible) return;

      // Cycle glowing LED lenses smoothly at 2 Hz (zero matrix updates, 6 float writes)
      signalElapsed += Math.max(0, dt);
      const stateTick = Math.floor((signalElapsed % 12) * 2);
      if (stateTick !== lastSignalPhase) {
        lastSignalPhase = stateTick;
        const phase = signalElapsed % 12;
        for (let axis = 0 as 0 | 1; axis <= 1; axis = (axis + 1) as 0 | 1) {
          const green = axis === 0 ? phase < 4.8 : phase >= 6 && phase < 10.8;
          const amber = axis === 0 ? phase >= 4.8 && phase < 5.5 : phase >= 10.8 && phase < 11.5;
          lensMats[axis].red.emissiveIntensity = green || amber ? 0.06 : 2.1;
          lensMats[axis].amber.emissiveIntensity = amber ? 2.1 : 0.06;
          lensMats[axis].green.emissiveIntensity = green ? 2.1 : 0.06;
          // Pedestrian crosswalk signal: Green while parallel vehicles have green, Red during amber/red
          pedLensMats[axis].green.emissiveIntensity = green ? 2.2 : 0.06;
          pedLensMats[axis].red.emissiveIntensity = green ? 0.06 : 2.2;
          // Update 3D Shenzhen LED countdown display (redrawn only when integer second changes!)
          if (green) {
            const rem = axis === 0 ? 4.8 - phase : 10.8 - phase;
            drawTimerPanel(axis, Math.max(1, Math.ceil(rem)), "#24ff82");
          } else if (amber) {
            drawTimerPanel(axis, 1, "#ffbc28");
          } else {
            const rem = axis === 0 ? 12 - phase : (phase < 6 ? 6 - phase : 18 - phase);
            drawTimerPanel(axis, Math.max(1, Math.ceil(rem)), "#ff3428");
          }
        }
      }

      const cx = Math.floor(focus.x / 36);
      const cz = Math.floor(focus.z / 36);
      if (cx === lastCx && cz === lastCz && roads === lastRoads && buildings === lastBuildings && canopy === lastCanopy) return;
      lastCx = cx;
      lastCz = cz;
      lastRoads = roads;
      lastBuildings = buildings;
      lastCanopy = canopy;

      bollardMatrices.length = 0;
      planterMatrices.length = 0;
      hydrantMatrices.length = 0;
      banyanMatrices.length = 0;
      terminaliaMatrices.length = 0;
      palmMatrices.length = 0;
      treePitMatrices.length = 0;
      treeShadeMatrices.length = 0;
      medianBedMatrices.length = 0;
      const r2 = STREAM_RADIUS_M * STREAM_RADIUS_M;
      const localMotorRoads: SliceRoad[] = [];
      type MotorSeg = { id: string; name: string; ax: number; az: number; bx: number; bz: number; ux: number; uz: number; len: number; halfW: number; sw: number };
      const localMotorSegs: MotorSeg[] = [];
      const reserved: MotorSeg[] = [];

      // Pre-filter nearby building footprints so NO street tree canopy, planter, or pole ever clips into building walls!
      const bSearchR = TREE_STREAM_RADIUS_M + 26;
      const localBuildings: Array<{ minX: number; maxX: number; minZ: number; maxZ: number; fp: [number, number][] }> = [];
      for (let bi = 0; bi < buildings.length; bi++) {
        const fp = buildings[bi]!.footprint;
        if (!fp || fp.length < 3) continue;
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (let pi = 0; pi < fp.length; pi++) {
          const pt = fp[pi]!;
          if (pt[0] < minX) minX = pt[0];
          if (pt[0] > maxX) maxX = pt[0];
          if (pt[1] < minZ) minZ = pt[1];
          if (pt[1] > maxZ) maxZ = pt[1];
        }
        if (maxX < focus.x - bSearchR || minX > focus.x + bSearchR || maxZ < focus.z - bSearchR || minZ > focus.z + bSearchR) continue;
        localBuildings.push({ minX, maxX, minZ, maxZ, fp });
      }
      const minBuildingClearanceAt = (px: number, pz: number, maxCheck: number): number => {
        let minD2 = maxCheck * maxCheck;
        for (let bi = 0; bi < localBuildings.length; bi++) {
          const b = localBuildings[bi]!;
          if (px < b.minX - maxCheck || px > b.maxX + maxCheck || pz < b.minZ - maxCheck || pz > b.maxZ + maxCheck) continue;
          const ring = b.fp;
          let inside = false;
          for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const a = ring[i]!, c = ring[j]!;
            if (((a[1] > pz) !== (c[1] > pz)) && px < ((c[0] - a[0]) * (pz - a[1])) / (c[1] - a[1]) + a[0]) {
              inside = !inside;
            }
            const ex = c[0] - a[0], ez = c[1] - a[1];
            const el2 = ex * ex + ez * ez;
            const t = el2 > 1e-6 ? Math.max(0, Math.min(1, ((px - a[0]) * ex + (pz - a[1]) * ez) / el2)) : 0;
            const dx = px - (a[0] + ex * t), dz = pz - (a[1] + ez * t);
            const d2 = dx * dx + dz * dz;
            if (d2 < minD2) minD2 = d2;
          }
          if (inside) return 0;
        }
        return Math.sqrt(minD2);
      };

      // Pass 1: collect all nearby ground-level motor road segments so NO prop or traffic pole
      // can EVER land on any crossing/parallel carriageway, median island, or intersection crosswalk!
      for (const road of roads) {
        if ((road.layer ?? 0) < 0 || (road.tunnel && road.tunnel !== "no")) continue;
        if (/steps|path|cycleway|bridleway|track|corridor/i.test(road.kind)) continue;
        // Reserve the projected deck too. Never grow a canopy through a flyover.
        const decorate = !road.layer && !road.bridge && !/motorway|footway/i.test(road.kind);
        if (road.points.length < 2) continue;
        const halfW = roadWidth(road.kind, road.widthM) * 0.5;
        const sw = sidewalkWidth(road.kind);
        const normName = (road.name ?? "").trim();
        let roadNear = false;
        for (let i = 0; i < road.points.length - 1; i++) {
          const a = road.points[i]!;
          const b = road.points[i + 1]!;
          const reach = STREAM_RADIUS_M + halfW + 8;
          if (Math.min(a[0], b[0]) > focus.x + reach || Math.max(a[0], b[0]) < focus.x - reach ||
              Math.min(a[1], b[1]) > focus.z + reach || Math.max(a[1], b[1]) < focus.z - reach) continue;
          const dx = b[0] - a[0], dz = b[1] - a[1];
          const len = Math.hypot(dx, dz);
          if (len < 0.2) continue;
          const segment = { id: road.id, name: normName, ax: a[0], az: a[1], bx: b[0], bz: b[1], ux: dx / len, uz: dz / len, len, halfW, sw };
          reserved.push(segment);
          if (!decorate) continue;
          roadNear = true;
          localMotorSegs.push(segment);
        }
        if (roadNear) localMotorRoads.push(road);
      }
      cachedGroundSegs = localMotorSegs.map((s) => ({
        ax: s.ax, az: s.az, ux: s.ux, uz: s.uz, len: s.len, halfW: s.halfW, sw: s.sw,
      }));

      const isOnAnyMotorRoad = (px: number, pz: number, pad = 0.65): boolean => {
        for (let i = 0; i < reserved.length; i++) {
          const s = reserved[i]!;
          const t = Math.max(0, Math.min(s.len, (px - s.ax) * s.ux + (pz - s.az) * s.uz));
          const fx = s.ax + s.ux * t, fz = s.az + s.uz * t;
          const lim = s.halfW + pad;
          if ((px - fx) ** 2 + (pz - fz) ** 2 < lim * lim) return true;
        }
        return false;
      };

      // Reject inner dual-carriageway medians (e.g. HK Austin Road West / Jordan Road) so sidewalk planters,
      // bollards, and fire hydrants ONLY spawn on genuine outer building-side sidewalks!
      // Helper to inspect parallel median partner (with exact gap width for wide landscaped median islands)
      const findMedianPartner = (
        sx: number,
        sz: number,
        ux: number,
        uz: number,
        sideNx: number,
        sideNz: number,
        selfHalfW: number,
        selfId: string,
        selfName: string,
      ): { gapM: number; otherId: string } | null => {
        let best: { gapM: number; otherId: string } | null = null;
        for (let i = 0; i < localMotorSegs.length; i++) {
          const s = localMotorSegs[i]!;
          if (s.id === selfId) continue;
          if (Math.abs(ux * s.ux + uz * s.uz) < 0.62) continue;
          const along = (sx - s.ax) * s.ux + (sz - s.az) * s.uz;
          if (along < -3.0 || along > s.len + 3.0) continue;
          const t = Math.max(0, Math.min(s.len, along));
          const vx = (s.ax + s.ux * t) - sx;
          const vz = (s.az + s.uz * t) - sz;
          const sideProj = vx * sideNx + vz * sideNz;
          if (sideProj <= 0.5) continue;
          const dist = Math.hypot(vx, vz);
          if (sideProj < dist * 0.7) continue;
          const maxGap = selfName && s.name && selfName === s.name ? 17.0 : 8.5;
          const gapM = dist - selfHalfW - s.halfW;
          if (gapM <= maxGap && (!best || gapM < best.gapM)) best = { gapM, otherId: s.id };
        }
        return best;
      };
      const isMedianSideOfRoad = (
        sx: number,
        sz: number,
        ux: number,
        uz: number,
        sideNx: number,
        sideNz: number,
        selfHalfW: number,
        selfId: string,
        selfName: string,
      ): boolean => findMedianPartner(sx, sz, ux, uz, sideNx, sideNz, selfHalfW, selfId, selfName) !== null;

      // Collect nearby elevated bridges, overpasses, and pedestrian staircases BEFORE Pass 2
      // so fire hydrants, planters, bollards, and 6.2m traffic gantries NEVER land on overpass
      // stairs or poke up through elevated highway decks!
      const elevatedSegs: Array<{ ax: number; az: number; bx: number; bz: number; halfW: number }> = [];
      const stairAndBridgeSegs: Array<{ ax: number; az: number; bx: number; bz: number; halfW: number }> = [];
      for (const r of roads) {
        if (r.points.length < 2) continue;
        const elev = isElevatedRoad(r);
        const isStairOrBridge = elev || r.kind === "steps" || Boolean(r.bridge);
        if (!isStairOrBridge) continue;
        const p0 = r.points[0]!;
        if ((p0[0] - focus.x) ** 2 + (p0[1] - focus.z) ** 2 > (STREAM_RADIUS_M + 260) ** 2) continue;
        const halfW = Math.max(1.8, roadWidth(r.kind, r.widthM) * 0.5);
        for (let i = 1; i < r.points.length; i++) {
          const [ax, az] = r.points[i - 1]!;
          const [bx, bz] = r.points[i]!;
          const seg = { ax, az, bx, bz, halfW };
          stairAndBridgeSegs.push(seg);
          if (elev) elevatedSegs.push(seg);
        }
      }
      const isNearSegList = (
        segs: ReadonlyArray<{ ax: number; az: number; bx: number; bz: number; halfW: number }>,
        px: number,
        pz: number,
        extraMargin: number,
      ): boolean => {
        for (let i = 0; i < segs.length; i++) {
          const s = segs[i]!;
          const lim = s.halfW + extraMargin;
          if (
            px < Math.min(s.ax, s.bx) - lim || px > Math.max(s.ax, s.bx) + lim ||
            pz < Math.min(s.az, s.bz) - lim || pz > Math.max(s.az, s.bz) + lim
          ) continue;
          const dx = s.bx - s.ax, dz = s.bz - s.az;
          const l2 = dx * dx + dz * dz;
          const t = l2 > 1e-4 ? THREE.MathUtils.clamp(((px - s.ax) * dx + (pz - s.az) * dz) / l2, 0, 1) : 0;
          if ((px - (s.ax + dx * t)) ** 2 + (pz - (s.az + dz * t)) ** 2 < lim * lim) return true;
        }
        return false;
      };
      const isNearElevatedBridge = (px: number, pz: number, extraMargin = 2.4): boolean =>
        isNearSegList(elevatedSegs, px, pz, extraMargin);
      const isOnStairOrBridge = (px: number, pz: number, extraMargin = 2.6): boolean =>
        isNearSegList(stairAndBridgeSegs, px, pz, extraMargin);

      const rawJunctions = findIntersections(localMotorRoads);
      const isNearJunctionApron = (px: number, pz: number, minR = 13.5): boolean => {
        const rSq = minR * minR;
        for (let i = 0; i < rawJunctions.length; i++) {
          const j = rawJunctions[i]!;
          if ((j.x - px) ** 2 + (j.z - pz) ** 2 < rSq) return true;
        }
        return false;
      };

      // Pass 2: place sidewalk bollards, planters & hydrants strictly on OUTER sidewalks OFF all motor carriageways,
      // divided-avenue center medians, crosswalk aprons, pedestrian overpass staircases, and bridge ramps
      for (const road of localMotorRoads) {
        const halfW = roadWidth(road.kind, road.widthM) * 0.5;
        const curbOffset = halfW + 1.55;
        const roadNormName = (road.name ?? "").trim();

        for (let i = 0; i < road.points.length - 1; i++) {
          const a = road.points[i]!;
          const b = road.points[i + 1]!;
          const mx = (a[0] + b[0]) * 0.5;
          const mz = (a[1] + b[1]) * 0.5;
          if ((mx - focus.x) ** 2 + (mz - focus.z) ** 2 > r2) continue;

          const dx = b[0] - a[0];
          const dz = b[1] - a[1];
          const segLen = Math.hypot(dx, dz);
          if (segLen < 18) continue;

          const ux = dx / segLen;
          const uz = dz / segLen;
          const nx = -uz;
          const nz = ux;
          const yaw = Math.atan2(ux, uz);
          const steps = Math.min(8, Math.floor(segLen / 20));

          for (let s = 1; s <= steps; s++) {
            const t = s / (steps + 1);
            // Keep well clear of intersection crosswalk zones near segment endpoints
            if (t * segLen < 11.5 || (1 - t) * segLen < 11.5) continue;
            const sx = a[0] + dx * t;
            const sz = a[1] + dz * t;
            const side = (s + i) % 2 === 0 ? 1 : -1;
            if (isMedianSideOfRoad(sx, sz, ux, uz, nx * side, nz * side, halfW, road.id, roadNormName)) continue;
            const hash = Math.abs(Math.round((sx + nx * curbOffset * side) * 3 + (sz + nz * curbOffset * side) * 7)) % 5;
            // Set fire hydrants deeper onto the inner sidewalk so turning cars don't clip them
            const offset = hash === 2 ? halfW + 2.25 : curbOffset;
            const px = sx + nx * offset * side;
            const pz = sz + nz * offset * side;
            if (isOnAnyMotorRoad(px, pz, hash === 2 ? 1.85 : 1.45)) continue;
            if (isNearJunctionApron(px, pz, 13.5)) continue;
            if (isOnStairOrBridge(px, pz, 3.2)) continue;
            if (minBuildingClearanceAt(px, pz, 0.9) < 0.58) continue;
            const py = groundHeightAt(px, pz);

            if (hash <= 1 && planterMatrices.length < MAX_PLANTERS) {
              dummy.position.set(px, py, pz);
              dummy.rotation.set(0, yaw, 0);
              dummy.scale.setScalar(1);
              dummy.updateMatrix();
              planterMatrices.push(dummy.matrix.clone());
            } else if (hash === 2 && hydrantMatrices.length < MAX_HYDRANTS) {
              dummy.position.set(px, py, pz);
              dummy.rotation.set(0, yaw, 0);
              dummy.scale.setScalar(1);
              dummy.updateMatrix();
              hydrantMatrices.push(dummy.matrix.clone());
            } else if (bollardMatrices.length < MAX_BOLLARDS) {
              dummy.position.set(px, py, pz);
              dummy.rotation.set(0, 0, 0);
              dummy.scale.setScalar(1);
              dummy.updateMatrix();
              bollardMatrices.push(dummy.matrix.clone());
            }
          }
        }
      }

      syncParts(bollardParts, bollardMatrices);
      syncParts(planterParts, planterMatrices);
      syncParts(hydrantParts, hydrantMatrices);

      // Pass 2B: Redesigned Authentic South China Boulevard Landscaping (GPU-instanced PBR Banyan, Terminalia & Royal Palm)
      //   - Outer sidewalks along avenues/streets: beveled dark-granite square tree pits + shade trees spaced every ~22m
      //   - Wide divided boulevard medians (gap 3.6m..16.5m, e.g. Shennan Ave / wide Austin Rd reserves): sculpted granite hedge-bed + Royal Palm / Banyan green islands
      //   - Open roadside plaza corners (>9m clear of roads): pocket green tree + granite hedge bed clusters
      const placedTrees: Array<{ x: number; z: number }> = [];
      const isTooCloseToTree = (tx: number, tz: number, minD: number): boolean => {
        const d2 = minD * minD;
        for (let ti = 0; ti < placedTrees.length; ti++) {
          const p = placedTrees[ti]!;
          if ((p.x - tx) ** 2 + (p.z - tz) ** 2 < d2) return true;
        }
        return false;
      };
      const pushInstancedTree = (
        tx: number,
        tz: number,
        tyaw: number,
        tscale: number,
        species: 0 | 1 | 2,
        withGranitePit: boolean,
      ) => {
        const radius = radii[species]! * tscale;
        if (!Number.isFinite(radius)) return false;
        if (canopy ? canopy.overlaps(tx, tz, radius)
            : minBuildingClearanceAt(tx, tz, radius + 1) <= radius + 0.45) return false;
        const bucket = species === 0 ? banyanMatrices : species === 1 ? terminaliaMatrices : palmMatrices;
        if (bucket.length >= MAX_STREET_TREES) return false;
        const ty = groundHeightAt(tx, tz);
        placedTrees.push({ x: tx, z: tz });
        dummy.position.set(tx, ty, tz);
        dummy.rotation.set(0, tyaw, 0);
        dummy.scale.setScalar(tscale);
        dummy.updateMatrix();
        bucket.push(dummy.matrix.clone());

        dummy.position.set(tx + 0.95, ty + 0.062, tz + 0.72);
        dummy.rotation.set(0, tyaw, 0);
        dummy.scale.set(tscale * (species === 2 ? 0.72 : 1.05), 1, tscale * (species === 2 ? 0.72 : 1.05));
        dummy.updateMatrix();
        treeShadeMatrices.push(dummy.matrix.clone());

        if (withGranitePit) {
          dummy.position.set(tx, ty, tz);
          dummy.rotation.set(0, tyaw, 0);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          treePitMatrices.push(dummy.matrix.clone());
        }
        return true;
      };

      const treeR2 = TREE_STREAM_RADIUS_M * TREE_STREAM_RADIUS_M;
      for (const road of localMotorRoads) {
        if (/service|living_street/i.test(road.kind)) continue;
        const halfW = roadWidth(road.kind, road.widthM) * 0.5;
        const isMajorAve = /^(trunk|primary|secondary)$/.test(road.kind);
        const treeSpacing = isMajorAve ? 24 : 28;
        const treeCurbOffset = halfW + (isMajorAve ? 2.15 : 1.85);
        const roadNormName = (road.name ?? "").trim();

        for (let i = 0; i < road.points.length - 1; i++) {
          const a = road.points[i]!;
          const b = road.points[i + 1]!;
          const mx = (a[0] + b[0]) * 0.5;
          const mz = (a[1] + b[1]) * 0.5;
          if ((mx - focus.x) ** 2 + (mz - focus.z) ** 2 > treeR2) continue;
          const dx = b[0] - a[0];
          const dz = b[1] - a[1];
          const segLen = Math.hypot(dx, dz);
          if (segLen < 24) continue;
          const ux = dx / segLen;
          const uz = dz / segLen;
          const nx = -uz;
          const nz = ux;
          const roadYaw = Math.atan2(ux, uz);

          for (let d = 15; d <= segLen - 15; d += treeSpacing) {
            const sx = a[0] + ux * d;
            const sz = a[1] + uz * d;
            if ((sx - focus.x) ** 2 + (sz - focus.z) ** 2 > treeR2) continue;

            for (const side of [1, -1] as const) {
              const partner = findMedianPartner(sx, sz, ux, uz, nx * side, nz * side, halfW, road.id, roadNormName);
              if (!partner) {
                // 1) Outer sidewalk avenue tree in beveled dark-granite tree pit (17.5m clear of junction crosswalks
                //    AND strictly >= 4.55m clear of building facades so Banyan/Terminalia branches NEVER clip into walls!)
                const tx = sx + nx * treeCurbOffset * side;
                const tz = sz + nz * treeCurbOffset * side;
                if (isOnAnyMotorRoad(tx, tz, 2.3)) continue;
                if (isNearJunctionApron(tx, tz, 17.5)) continue;
                if (isOnStairOrBridge(tx, tz, 3.8)) continue;
                if (isTooCloseToTree(tx, tz, 16.0)) continue;
                const bClear = minBuildingClearanceAt(tx, tz, 4.9);
                if (bClear < 3.45) continue; // Narrow streets (e.g. HK Kwun Chung St) skip sidewalk trees cleanly
                const seed = Math.abs(Math.round(tx * 11 + tz * 17));
                // Only plant wide-canopy Banyan/Terminalia when >= 4.55m clear of walls; 3.45..4.55m uses slender upright Royal Palm
                const species: 0 | 1 | 2 = bClear < 4.55
                  ? 2
                  : isMajorAve
                    ? (seed % 5 === 0 ? 2 : seed % 2 === 0 ? 0 : 1)
                    : (seed % 2 === 0 ? 1 : 0);
                const tscale = (bClear < 4.55 ? 0.78 : 0.84) + (seed % 18) * 0.008;
                const yaw = roadYaw + (seed % 7) * 0.45;
                if (!pushInstancedTree(tx, tz, yaw, tscale, species, true) && species !== 2) {
                  pushInstancedTree(tx, tz, yaw, 0.78, 2, true);
                }

                // 3) Pocket roadside green bed on open urban plaza setbacks (strictly >= 4.9m clear of all building walls!)
                const pocketX = sx + nx * (treeCurbOffset + 6.4) * side;
                const pocketZ = sz + nz * (treeCurbOffset + 6.4) * side;
                if (
                  seed % 3 === 0 &&
                  medianBedMatrices.length < MAX_MEDIAN_BEDS - 2 &&
                  !isOnAnyMotorRoad(pocketX, pocketZ, 5.2) &&
                  !isNearJunctionApron(pocketX, pocketZ, 16.0) &&
                  !isOnStairOrBridge(pocketX, pocketZ, 4.2) &&
                  !isTooCloseToTree(pocketX, pocketZ, 11.5) &&
                  minBuildingClearanceAt(pocketX, pocketZ, 5.2) >= 4.90
                ) {
                  const py = groundHeightAt(pocketX, pocketZ);
                  for (const bedOff of [-1.08, 1.08]) {
                    dummy.position.set(pocketX + ux * bedOff, py, pocketZ + uz * bedOff);
                    dummy.rotation.set(0, roadYaw, 0);
                    dummy.scale.set(1.12, 0.92, 1.0);
                    dummy.updateMatrix();
                    medianBedMatrices.push(dummy.matrix.clone());
                  }
                  pushInstancedTree(pocketX, pocketZ, roadYaw + 1.1, 0.82 + (seed % 18) * 0.01, (seed % 3) as 0 | 1 | 2, false);
                }
              } else if (
                // 2) Wide divided boulevard landscaped green median island (gap >= 3.8m, deduplicated by road.id < partner.otherId)
                isMajorAve &&
                partner.gapM >= 3.8 &&
                partner.gapM <= 16.5 &&
                road.id < partner.otherId
              ) {
                const medX = sx + nx * (halfW + partner.gapM * 0.5) * side;
                const medZ = sz + nz * (halfW + partner.gapM * 0.5) * side;
                if (isOnAnyMotorRoad(medX, medZ, 2.3)) continue;
                if (isNearJunctionApron(medX, medZ, 15.0)) continue;
                if (isOnStairOrBridge(medX, medZ, 3.5)) continue;
                if (isTooCloseToTree(medX, medZ, 15.5)) continue;
                if (minBuildingClearanceAt(medX, medZ, 4.6) < 4.35) continue;
                const seed = Math.abs(Math.round(medX * 13 + medZ * 19));
                const my = groundHeightAt(medX, medZ);
                if (medianBedMatrices.length < MAX_MEDIAN_BEDS - 2) {
                  for (const bedOff of [-1.08, 1.08]) {
                    dummy.position.set(medX + ux * bedOff, my, medZ + uz * bedOff);
                    dummy.rotation.set(0, roadYaw, 0);
                    dummy.scale.set(1.0, 0.95, 1.0);
                    dummy.updateMatrix();
                    medianBedMatrices.push(dummy.matrix.clone());
                  }
                }
                const medSpecies: 0 | 1 | 2 = seed % 3 === 0 ? 0 : 2; // Royal Palm + Banyan boulevard median signature
                pushInstancedTree(medX, medZ, roadYaw + (seed % 5) * 0.6, 0.90 + (seed % 20) * 0.01, medSpecies, false);
              }
            }
          }
        }
      }

      syncParts(banyanTreeParts, banyanMatrices);
      syncParts(terminaliaTreeParts, terminaliaMatrices);
      syncParts(palmTreeParts, palmMatrices);
      syncParts(hedgeBedParts, medianBedMatrices);
      syncSingleInst(treePitRimInst, treePitMatrices);
      syncSingleInst(treePitSoilInst, treePitMatrices);
      syncSingleInst(treeShadeInst, treeShadeMatrices);

      // ── Streamed Dual-Type Intersection Traffic Lights across ALL 11 GBA cities ──

      const roadById = new Map<string, SliceRoad>();
      for (const r of localMotorRoads) roadById.set(r.id, r);
      const placedJunctions: Array<{ x: number; z: number }> = [];
      const placedSignalPoles: Array<{ x: number; z: number }> = [];
      const placedPedPoles: Array<{ x: number; z: number }> = [];
      activePoles.length = 0;
      let sigTotal = 0;
      const axisCount: [number, number] = [0, 0];
      let pedTotal = 0;
      const pedAxisCount: [number, number] = [0, 0];

      const isTooCloseToPole = (
        px: number,
        pz: number,
        list: ReadonlyArray<{ x: number; z: number }>,
        minDist: number,
      ): boolean => {
        const d2 = minDist * minDist;
        for (let i = 0; i < list.length; i++) {
          const p = list[i]!;
          if ((p.x - px) ** 2 + (p.z - pz) ** 2 < d2) return true;
        }
        return false;
      };

      const pushSignalPole = (px: number, pz: number, yaw: number, axis: 0 | 1) => {
        if (sigTotal >= MAX_SIGNALS) return;
        placedSignalPoles.push({ x: px, z: pz });
        activePoles.push({ x: px, z: pz, r: 0.28 });
        const py = groundHeightAt(px, pz);
        dummy.position.set(px, py, pz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        sigPoleInst.setMatrixAt(sigTotal, dummy.matrix);
        sigArmInst.setMatrixAt(sigTotal, dummy.matrix);
        sigBoxInst.setMatrixAt(sigTotal, dummy.matrix);
        sigTotal++;

        // Double-sided horizontal Red / Amber / Green LEDs + Shenzhen digital LED countdown screen (+Z and -Z)
        for (const zFace of [0.19, -0.19]) {
          const ai = axisCount[axis];
          if (ai >= MAX_SIGNALS * 2) break;
          lensOffsetMat.makeTranslation(3.72, 5.58, zFace);
          tmpMat.multiplyMatrices(dummy.matrix, lensOffsetMat);
          sigLenses[axis].red.setMatrixAt(ai, tmpMat);

          lensOffsetMat.makeTranslation(4.20, 5.58, zFace);
          tmpMat.multiplyMatrices(dummy.matrix, lensOffsetMat);
          sigLenses[axis].amber.setMatrixAt(ai, tmpMat);

          lensOffsetMat.makeTranslation(4.68, 5.58, zFace);
          tmpMat.multiplyMatrices(dummy.matrix, lensOffsetMat);
          sigLenses[axis].green.setMatrixAt(ai, tmpMat);

          // Countdown LED display panel (flipped 180° on -Z face so digits read left-to-right from both sides!)
          if (zFace > 0) {
            lensOffsetMat.makeTranslation(3.14, 5.58, 0.18);
          } else {
            lensOffsetMat.makeRotationY(Math.PI);
            lensOffsetMat.setPosition(3.14, 5.58, -0.18);
          }
          tmpMat.multiplyMatrices(dummy.matrix, lensOffsetMat);
          sigTimers[axis].setMatrixAt(ai, tmpMat);

          axisCount[axis] = ai + 1;
        }
      };

      // Ground-level standing pedestrian crosswalk signal (落地式行人过街红绿灯, 2.75m tall)
      const pushPedSignal = (px: number, pz: number, yaw: number, axis: 0 | 1) => {
        if (pedTotal >= MAX_PED_SIGNALS) return;
        placedPedPoles.push({ x: px, z: pz });
        activePoles.push({ x: px, z: pz, r: 0.24 });
        const py = groundHeightAt(px, pz);
        dummy.position.set(px, py, pz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        pedPoleInst.setMatrixAt(pedTotal, dummy.matrix);
        pedBaseInst.setMatrixAt(pedTotal, dummy.matrix);
        pedBoxInst.setMatrixAt(pedTotal, dummy.matrix);
        pedTotal++;

        // Double-sided vertical Red (top) / Green (bottom) pedestrian LEDs facing across the zebra crossing
        for (const zFace of [0.13, -0.13]) {
          const pi = pedAxisCount[axis];
          if (pi >= MAX_PED_SIGNALS * 2) break;
          lensOffsetMat.makeTranslation(0, 2.63, zFace);
          tmpMat.multiplyMatrices(dummy.matrix, lensOffsetMat);
          pedLenses[axis].red.setMatrixAt(pi, tmpMat);

          lensOffsetMat.makeTranslation(0, 2.33, zFace);
          tmpMat.multiplyMatrices(dummy.matrix, lensOffsetMat);
          pedLenses[axis].green.setMatrixAt(pi, tmpMat);
          pedAxisCount[axis] = pi + 1;
        }
      };

      for (const j of rawJunctions) {
        if (sigTotal >= MAX_SIGNALS - 2 && pedTotal >= MAX_PED_SIGNALS - 2) break;
        if ((j.x - focus.x) ** 2 + (j.z - focus.z) ** 2 > r2) continue;
        const ra = roadById.get(j.roadIds[0]);
        const rb = roadById.get(j.roadIds[1]);
        if (!ra || !rb) continue;
        // Skip tiny driveways / service stubs so avenues don't get traffic lights at every entrance!
        if (/service|living_street/i.test(ra.kind) || /service|living_street/i.test(rb.kind)) continue;
        const isArterial = (r: SliceRoad) =>
          r.kind === "trunk" || r.kind === "primary" || r.kind === "secondary";
        const isSignalRoad = (r: SliceRoad) => isArterial(r) || r.kind === "tertiary";
        const isBranchRoad = (r: SliceRoad) =>
          (r.kind === "unclassified" || r.kind === "residential") && roadWidth(r.kind, r.widthM) >= 7.0;
        const bothSignalRoads = isSignalRoad(ra) && isSignalRoad(rb);
        const arterialPlusBranch =
          (isSignalRoad(ra) && isBranchRoad(rb)) || (isSignalRoad(rb) && isBranchRoad(ra));
        if (!bothSignalRoads && !arterialPlusBranch) continue;
        // Skip junctions already covered by base-slice streetscape signals
        if (baseSignals.some((bs) => (bs.x - j.x) ** 2 + (bs.z - j.z) ** 2 < 26 * 26)) continue;
        // 58m junction deduplication merges split dual-carriageways (15–40m median) into ONE
        // clean intersection while NEVER missing real urban crossroads (70–100m+ apart)!
        if (placedJunctions.some((pj) => (pj.x - j.x) ** 2 + (pj.z - j.z) ** 2 < 58 * 58)) continue;
        placedJunctions.push({ x: j.x, z: j.z });

        const yaw = roadYawAtPoint(ra, j.x, j.z);
        const halfA = roadWidth(ra.kind, ra.widthM) * 0.5;
        const halfB = roadWidth(rb.kind, rb.widthM) * 0.5;
        const sideOff = halfA + 1.45;
        const alongOff = halfB + 2.2;
        const ux = Math.cos(yaw);
        const uz = -Math.sin(yaw);
        const nx = Math.cos(yaw + Math.PI / 2);
        const nz = -Math.sin(yaw + Math.PI / 2);

        // Place vertical poles strictly on sidewalk corners OUTSIDE BOTH crossing carriageways,
        // with the 5.6m overhead cantilever arm reaching INWARD over the middle of the roadway!
        const tryCorner = (sx: number, sz: number, armDirX: number, armDirZ: number, axis: 0 | 1) => {
          const poleYaw = Math.atan2(-armDirZ, armDirX);
          for (const extra of [0, 1.8, 3.6]) {
            const cx = j.x + sx * (sideOff + extra) * nx + sz * (alongOff + extra) * ux;
            const cz = j.z + sx * (sideOff + extra) * nz + sz * (alongOff + extra) * uz;
            // Ensure neither the 6.2m pole base NOR the 5.6m overhead light bar pokes through an elevated bridge!
            const armMidX = cx + armDirX * 2.8;
            const armMidZ = cz + armDirZ * 2.8;
            const armTipX = cx + armDirX * 5.2;
            const armTipZ = cz + armDirZ * 5.2;
            if (
              isNearElevatedBridge(cx, cz, 2.2) ||
              isNearElevatedBridge(armMidX, armMidZ, 2.2) ||
              isNearElevatedBridge(armTipX, armTipZ, 2.2)
            ) {
              continue;
            }
            if (
              !isOnAnyMotorRoad(cx, cz, 0.65) &&
              !isTooCloseToPole(cx, cz, placedSignalPoles, 16)
            ) {
              pushSignalPole(cx, cz, poleYaw, axis);
              return;
            }
          }
        };

        // Place dedicated ground-level standing pedestrian crosswalk signals (2.75m tall) on opposite
        // sidewalk corners, strictly spaced away from gantry poles and other pedestrian poles!
        const tryPedCorner = (sx: number, sz: number, faceDirX: number, faceDirZ: number, axis: 0 | 1) => {
          const pedYaw = Math.atan2(faceDirX, faceDirZ);
          for (const extra of [0, 1.4, 2.8]) {
            const px = j.x + sx * (halfA + 1.15 + extra) * nx + sz * (halfB + 1.35 + extra) * ux;
            const pz = j.z + sx * (halfA + 1.15 + extra) * nz + sz * (halfB + 1.35 + extra) * uz;
            if (isNearElevatedBridge(px, pz, 1.2)) continue;
            if (
              !isOnAnyMotorRoad(px, pz, 0.55) &&
              !isTooCloseToPole(px, pz, placedSignalPoles, 10) &&
              !isTooCloseToPole(px, pz, placedPedPoles, 16)
            ) {
              pushPedSignal(px, pz, pedYaw, axis);
              return;
            }
          }
        };

        if (bothSignalRoads && (isArterial(ra) || isArterial(rb))) {
          // True arterial-to-arterial / tertiary intersection: Clean 4-corner alternating layout —
          // 2 diagonal Overhead L-Cantilever vehicle gantries + 2 opposite ground-level
          // standing pedestrian crosswalk signals facing perpendicular ACROSS the zebra crossing (±nx, ±nz)!
          tryCorner(1, 1, -nx, -nz, 0);
          tryCorner(-1, -1, nx, nz, 0);
          tryPedCorner(-1, 1, nx, nz, 1);
          tryPedCorner(1, -1, -nx, -nz, 1);
        } else {
          // Branch / secondary crossing: 2 diagonal ground-level standing pedestrian crosswalk
          // signals facing perpendicular ACROSS the main road zebra crossing!
          tryPedCorner(1, 1, -nx, -nz, 1);
          tryPedCorner(-1, -1, nx, nz, 1);
        }
      }

      sigPoleInst.count = sigTotal;
      sigArmInst.count = sigTotal;
      sigBoxInst.count = sigTotal;
      sigPoleInst.instanceMatrix.needsUpdate = true;
      sigArmInst.instanceMatrix.needsUpdate = true;
      sigBoxInst.instanceMatrix.needsUpdate = true;
      pedPoleInst.count = pedTotal;
      pedBaseInst.count = pedTotal;
      pedBoxInst.count = pedTotal;
      pedPoleInst.instanceMatrix.needsUpdate = true;
      pedBaseInst.instanceMatrix.needsUpdate = true;
      pedBoxInst.instanceMatrix.needsUpdate = true;
      for (let axis = 0 as 0 | 1; axis <= 1; axis = (axis + 1) as 0 | 1) {
        sigLenses[axis].red.count = axisCount[axis];
        sigLenses[axis].amber.count = axisCount[axis];
        sigLenses[axis].green.count = axisCount[axis];
        sigTimers[axis].count = axisCount[axis];
        sigLenses[axis].red.instanceMatrix.needsUpdate = true;
        sigLenses[axis].amber.instanceMatrix.needsUpdate = true;
        sigLenses[axis].green.instanceMatrix.needsUpdate = true;
        sigTimers[axis].instanceMatrix.needsUpdate = true;
        pedLenses[axis].red.count = pedAxisCount[axis];
        pedLenses[axis].green.count = pedAxisCount[axis];
        pedLenses[axis].red.instanceMatrix.needsUpdate = true;
        pedLenses[axis].green.instanceMatrix.needsUpdate = true;
      }
      // Sync solid Rapier static cylinder colliders for nearby signal poles, hydrants & bollards (within 68m)
      if (physics) {
        clearPoleColliders();
        const colR2 = 68 * 68;
        for (let i = 0; i < activePoles.length; i++) {
          const p = activePoles[i]!;
          if ((p.x - focus.x) ** 2 + (p.z - focus.z) ** 2 > colR2) continue;
          const gy = groundHeightAt(p.x, p.z);
          const halfH = p.r >= 0.2 ? 1.5 : 0.55;
          poleColliders.push(
            physics.world.createCollider(
              physics.rapier.ColliderDesc.cylinder(halfH, Math.max(0.14, p.r)).setTranslation(p.x, gy + halfH, p.z),
            ),
          );
        }
      }
    },
    surfaceLiftAt(x: number, z: number): number {
      let bestLift = 0.032; // Open granite plaza / courtyard visual deck elevation above physics y=0
      for (let i = 0; i < cachedGroundSegs.length; i++) {
        const s = cachedGroundSegs[i]!;
        const t = Math.max(0, Math.min(s.len, (x - s.ax) * s.ux + (z - s.az) * s.uz));
        const fx = s.ax + s.ux * t, fz = s.az + s.uz * t;
        const d2 = (x - fx) * (x - fx) + (z - fz) * (z - fz);
        const outerLim = s.halfW + s.sw + 0.25;
        if (d2 > outerLim * outerLim) continue;
        const d = Math.sqrt(d2);
        if (s.sw > 0 && d >= s.halfW - 0.06) {
          if (SIDEWALK_Y + 0.008 > bestLift) bestLift = SIDEWALK_Y + 0.008;
        } else {
          if (MARKING_Y + 0.004 > bestLift) bestLift = MARKING_Y + 0.004;
        }
      }
      return bestLift;
    },
    isPoleBlocked(x: number, z: number, radius = 0.85): boolean {
      for (let i = 0; i < activePoles.length; i++) {
        const p = activePoles[i]!;
        const lim = radius + p.r;
        const dx = p.x - x;
        const dz = p.z - z;
        if (dx * dx + dz * dz < lim * lim) return true;
      }
      return false;
    },
    forEachActivePole(cb: (x: number, z: number, r: number) => void): void {
      for (let i = 0; i < activePoles.length; i++) {
        const p = activePoles[i]!;
        cb(p.x, p.z, p.r);
      }
    },
    dispose() {
      disposed = true;
      clearPoleColliders();
      for (const parts of [bollardParts, planterParts, hydrantParts, banyanTreeParts, terminaliaTreeParts, palmTreeParts, hedgeBedParts]) {
        for (const p of parts) {
          p.geometry.dispose();
          for (const m of p.materials) m.dispose();
          p.mesh.removeFromParent();
        }
      }
      treePitRimGeo.dispose();
      treePitRimMat.dispose();
      treePitSoilGeo.dispose();
      treePitSoilMat.dispose();
      treeShadeGeo.dispose();
      treeShadeMat.dispose();
      treeShadeTex?.dispose();
      sigPoleGeo.dispose();
      sigArmGeo.dispose();
      sigBoxGeo.dispose();
      sigLensGeo.dispose();
      sigTimerGeo.dispose();
      for (const tp of timerPanels) {
        tp.tex?.dispose();
        tp.mat.dispose();
      }
      pedPoleGeo.dispose();
      pedBaseGeo.dispose();
      pedBoxGeo.dispose();
      stopLED.dispose(); walkLED.dispose();
      sigMetalMat.dispose();
      sigHousingMat.dispose();
      for (const lm of lensMats) {
        lm.red.dispose();
        lm.amber.dispose();
        lm.green.dispose();
      }
      for (const pm of pedLensMats) {
        pm.red.dispose();
        pm.green.dispose();
      }
      root.removeFromParent();
    },
  };
}
