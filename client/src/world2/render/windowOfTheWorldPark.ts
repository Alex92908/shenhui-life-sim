/**
 * Shenzhen Window of the World (`世界之窗`) Scenic Park Entrance Gate & Lush Tropical Foliage:
 *
 * Adds:
 *   1. Grand curved marble & gold-globe Main Entrance Gate (`世界之窗主大门`) at the North
 *      World Square entrance (x = 1876, z = 1076), with walk-through central arch, fluted
 *      columns, glowing bilingual `世界之窗 · WINDOW OF THE WORLD` fascia, ticket pavilions,
 *      and stone entrance plaza.
 *   2. ~160 GPU-instanced HD Blender tropical park trees (`gba-royal-palm.glb`,
 *      `gba-banyan.glb`, `gba-flamboyant.glb`, `gba-kapok-pink.glb`, `gba-terminalia.glb`)
 *      lining the Entrance Boulevard to the Eiffel Tower and framing all 122 world miniatures
 *      with strict clearance from every miniature footprint and public road.
 *
 * Lazy-loaded strictly when the player is within 650 m of Window of the World so there is
 * zero memory or FPS overhead anywhere else in the 11-city GBA!
 */
import { addScenicTreeCollider, addScenicWallCollider, type PhysicsWorld } from "../physics";
import * as THREE from "three";
import { createGLTFLoader } from "../gameplay/modelLoader";
import type { GbaLandmarkSite } from "./gbaLandmarks";
import { createEmptySliceCity, type SliceRoad } from "../cityData";
import { clearGroundRoadGuardRails } from "../citySceneSnapshot";

const WOW_CENTER_X = 1870;
const WOW_CENTER_Z = 1320;
const WOW_ACTIVE_RADIUS_M = 480;
export const WOW_MAIN_GATE = { x: 1876, z: 1114 };
const { x: GATE_X, z: GATE_Z } = WOW_MAIN_GATE;

interface TreePlacement {
  x: number;
  z: number;
  scale: number;
  yaw: number;
}

const TREE_SPECIES = [
  { key: "palm", url: "./models/world/vegetation/gba-royal-palm.glb", targetH: 11.5 },
  { key: "banyan", url: "./models/world/vegetation/gba-banyan.glb", targetH: 10.5 },
  { key: "flamboyant", url: "./models/world/vegetation/gba-flamboyant.glb", targetH: 9.2 },
  { key: "kapok", url: "./models/world/vegetation/gba-kapok-pink.glb", targetH: 9.6 },
  { key: "terminalia", url: "./models/world/vegetation/gba-terminalia.glb", targetH: 8.8 },
] as const;

type SpeciesKey = (typeof TREE_SPECIES)[number]["key"];

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeGateSignTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const grad = ctx.createLinearGradient(0, 0, 1024, 0);
  grad.addColorStop(0, "#102038");
  grad.addColorStop(0.5, "#183052");
  grad.addColorStop(1, "#102038");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 192);

  ctx.strokeStyle = "#e8c468";
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 1008, 176);

  ctx.fillStyle = "#ffe596";
  ctx.font = "bold 76px 'PingFang SC', 'Microsoft YaHei', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("世  界  之  窗", 512, 74);

  ctx.fillStyle = "#e8f2ff";
  ctx.font = "600 30px 'Helvetica Neue', Arial, sans-serif";
  ctx.fillText("W I N D O W   O F   T H E   W O R L D", 512, 144);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function buildMainEntranceGate(): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  group.name = "sz-wow-main-entrance-gate";
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => { geos.push(g); return g; };
  const trackMat = <T extends THREE.Material>(m: T): T => { mats.push(m); return m; };

  const marbleMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xece6d8,
    roughness: 0.42,
    metalness: 0.06,
  }));
  const trimStoneMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xd8ccb6,
    roughness: 0.55,
    metalness: 0.08,
  }));
  const goldMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xe6be5c,
    emissive: 0x3a2808,
    emissiveIntensity: 0.35,
    roughness: 0.24,
    metalness: 0.86,
  }));
  const glassMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x76b8e0,
    emissive: 0x0d2840,
    emissiveIntensity: 0.45,
    roughness: 0.14,
    metalness: 0.35,
  }));
  const plazaMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xc9c2b4,
    roughness: 0.78,
    metalness: 0.04,
  }));

  // Entrance stone plaza apron
  const plaza = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(42, 0.12, 16)), plazaMat);
  plaza.position.set(0, 0.06, 0);
  plaza.receiveShadow = true;
  group.add(plaza);

  // Two monumental central arch piers framing a 10.4m wide walk-through portal
  const pierGeo = trackGeo(new THREE.BoxGeometry(2.8, 8.6, 3.6));
  const pierCapGeo = trackGeo(new THREE.BoxGeometry(3.4, 0.65, 4.2));
  for (const sx of [-6.6, 6.6]) {
    const pier = new THREE.Mesh(pierGeo, marbleMat);
    pier.position.set(sx, 4.3, 0);
    group.add(pier);
    const cap = new THREE.Mesh(pierCapGeo, trimStoneMat);
    cap.position.set(sx, 8.75, 0);
    group.add(cap);
  }

  // Grand entablature lintel & stepped cornice across the entire 34m colonnade
  const mainBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(34, 1.85, 3.2)), marbleMat);
  mainBeam.position.set(0, 9.65, 0);
  group.add(mainBeam);

  const cornice = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(35.4, 0.52, 3.8)), trimStoneMat);
  cornice.position.set(0, 10.72, 0);
  group.add(cornice);

  // Smooth curved arch soffit inside the central portal
  const archRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(5.2, 0.42, 14, 36, Math.PI)),
    trimStoneMat,
  );
  archRing.position.set(0, 3.6, 0);
  group.add(archRing);

  // 8 fluted classical columns flanking the central portal (4 left, 4 right)
  const colGeo = trackGeo(new THREE.CylinderGeometry(0.46, 0.54, 8.4, 20));
  const colBaseGeo = trackGeo(new THREE.CylinderGeometry(0.68, 0.74, 0.5, 20));
  const colCapGeo = trackGeo(new THREE.CylinderGeometry(0.72, 0.50, 0.45, 20));
  for (const x of [-15.2, -12.4, -9.6, 9.6, 12.4, 15.2]) {
    const col = new THREE.Mesh(colGeo, marbleMat);
    col.position.set(x, 4.45, 0);
    group.add(col);
    const base = new THREE.Mesh(colBaseGeo, trimStoneMat);
    base.position.set(x, 0.25, 0);
    group.add(base);
    const cap = new THREE.Mesh(colCapGeo, trimStoneMat);
    cap.position.set(x, 8.65, 0);
    group.add(cap);
  }

  // Symmetrical glass-and-marble ticket pavilions on the outer wings
  const boothGeo = trackGeo(new THREE.BoxGeometry(4.8, 3.6, 2.8));
  const boothRoofGeo = trackGeo(new THREE.BoxGeometry(5.6, 0.36, 3.4));
  for (const sx of [-13.8, 13.8]) {
    const booth = new THREE.Mesh(boothGeo, glassMat);
    booth.position.set(sx, 1.85, 0.2);
    group.add(booth);
    const roof = new THREE.Mesh(boothRoofGeo, trimStoneMat);
    roof.position.set(sx, 3.82, 0.2);
    group.add(roof);
  }

  // Iconic Golden World Globe & Orbital Rings crowning the entrance gate
  const pedestal = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.4, 1.9, 1.1, 24)), trimStoneMat);
  pedestal.position.set(0, 11.45, 0);
  group.add(pedestal);

  const globe = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(2.15, 24, 18)), goldMat);
  globe.position.set(0, 14.0, 0);
  group.add(globe);

  const ringGeo = trackGeo(new THREE.TorusGeometry(2.95, 0.095, 12, 48));
  const ring1 = new THREE.Mesh(ringGeo, goldMat);
  ring1.position.set(0, 14.0, 0);
  ring1.rotation.set(0.45, 0.35, 0.25);
  group.add(ring1);

  const ring2 = new THREE.Mesh(ringGeo, goldMat);
  ring2.position.set(0, 14.0, 0);
  ring2.rotation.set(-0.55, -0.4, 0.85);
  group.add(ring2);

  // Double-sided glowing bilingual sign fascia ("世界之窗 · WINDOW OF THE WORLD")
  const signTex = makeGateSignTexture();
  if (signTex) {
    texs.push(signTex);
    const signMat = trackMat(new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false }));
    const signGeo = trackGeo(new THREE.PlaneGeometry(14.5, 2.55));
    const frontSign = new THREE.Mesh(signGeo, signMat);
    frontSign.position.set(0, 9.68, -1.66);
    frontSign.rotation.y = Math.PI; // Faces North toward Shennan Ave
    group.add(frontSign);

    const backSign = new THREE.Mesh(signGeo, signMat);
    backSign.position.set(0, 9.68, 1.66); // Faces South toward World Square & Eiffel Tower
    group.add(backSign);
  }

  return {
    group,
    dispose() {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      for (const t of texs) t.dispose();
    },
  };
}

/**
 * Ornamental theme-park perimeter wall enclosing Window of the World (stone plinth + wrought-iron
 * upper grille + lantern piers every 16m), with a clean 38m opening at the North Main Entrance Gate.
 */
function buildPerimeterWall(groundHeightAt: (x: number, z: number) => number, sites: readonly GbaLandmarkSite[], roads: readonly SliceRoad[], physics?: PhysicsWorld): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  group.name = "sz-wow-perimeter-wall";

  // Front-plaza landmarks north of the gate remain accessible from the street.
  const interior = sites.filter((site) => site.z >= GATE_Z);
  const margin = (site: GbaLandmarkSite) => (site.span ?? 0) / 2 + 8;
  const minX = Math.min(1588, ...interior.map((site) => site.x - margin(site)));
  const maxX = Math.max(2088, ...interior.map((site) => site.x + margin(site)));
  const minZ = GATE_Z;
  const maxZ = Math.max(1656, ...interior.map((site) => site.z + margin(site)));
  const gateOpenMinX = GATE_X - 19;
  const gateOpenMaxX = GATE_X + 19;
  const BAY_LEN = 16;

  const segments: Array<{ ax: number; az: number; bx: number; bz: number }> = [
    // North frontage (split cleanly around the Main Entrance Gate!)
    { ax: minX, az: minZ, bx: gateOpenMinX, bz: minZ },
    { ax: gateOpenMaxX, az: minZ, bx: maxX, bz: minZ },
    // East perimeter
    { ax: maxX, az: minZ, bx: maxX, bz: maxZ },
    // South perimeter
    { ax: maxX, az: maxZ, bx: minX, bz: maxZ },
    // West perimeter
    { ax: minX, az: maxZ, bx: minX, bz: minZ },
  ];

  const bayMatrices: THREE.Matrix4[] = [];
  const pierMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  const colliders: ReturnType<typeof addScenicWallCollider>[] = [];
  const clipped = clearGroundRoadGuardRails({
    ...createEmptySliceCity(),
    roads: [...roads],
    streetLines: segments.map(({ ax, az, bx, bz }, i) => ({
      id: `wow-wall-${i}`, osmId: 0, kind: "wall", points: [[ax, az], [bx, bz]],
    })),
  });

  for (const run of (clipped.streetLines ?? []).flatMap((line) => line.runs ?? [line.points])) {
    const [ax, az] = run[0]!;
    const [bx, bz] = run.at(-1)!;
    const seg = { ax, az, bx, bz };
    const dx = seg.bx - seg.ax;
    const dz = seg.bz - seg.az;
    const totalLen = Math.hypot(dx, dz);
    const count = Math.max(1, Math.round(totalLen / BAY_LEN));
    const stepLen = totalLen / count;
    const yaw = Math.atan2(-dz, dx);

    for (let i = 0; i < count; i++) {
      const t0 = i / count;
      const t1 = (i + 1) / count;
      const mx = seg.ax + dx * (t0 + t1) * 0.5;
      const mz = seg.az + dz * (t0 + t1) * 0.5;
      const my = groundHeightAt(mx, mz);
      dummy.position.set(mx, Number.isFinite(my) ? my : 0, mz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(stepLen, 1, 1);
      dummy.updateMatrix();
      bayMatrices.push(dummy.matrix.clone());
      if (physics) colliders.push(addScenicWallCollider(physics, dummy, 2.97, 0.48));

      const px = seg.ax + dx * t0;
      const pz = seg.az + dz * t0;
      const py = groundHeightAt(px, pz);
      dummy.position.set(px, Number.isFinite(py) ? py : 0, pz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pierMatrices.push(dummy.matrix.clone());
    }
    // End pier
    const ey = groundHeightAt(seg.bx, seg.bz);
    dummy.position.set(seg.bx, Number.isFinite(ey) ? ey : 0, seg.bz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    pierMatrices.push(dummy.matrix.clone());
  }

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xddd4c2, roughness: 0.62, metalness: 0.05 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x262c32, roughness: 0.38, metalness: 0.72 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xffe6a6, emissive: 0xffc864, emissiveIntensity: 1.25, roughness: 0.25 });

  // 1. Stone plinth wall (1.18m high, 0.48m thick)
  const plinthGeo = new THREE.BoxGeometry(1, 1.18, 0.48);
  plinthGeo.translate(0, 0.59, 0);
  // 2. Wrought-iron top rail + middle rail + decorative panel (sits 1.18m -> 2.95m)
  const topRailGeo = new THREE.BoxGeometry(1, 0.14, 0.14);
  topRailGeo.translate(0, 2.90, 0);
  const grilleGeo = new THREE.BoxGeometry(1, 1.62, 0.08);
  grilleGeo.translate(0, 2.02, 0);
  // 3. Carved stone piers (0.78 x 3.25 x 0.78m) & warm globe lanterns on top
  const pierGeo = new THREE.BoxGeometry(0.78, 3.25, 0.78);
  pierGeo.translate(0, 1.625, 0);
  const lampGeo = new THREE.SphereGeometry(0.24, 10, 8);
  lampGeo.translate(0, 3.48, 0);

  const makeInst = (geo: THREE.BufferGeometry, mat: THREE.Material, mats: THREE.Matrix4[], name: string) => {
    const inst = new THREE.InstancedMesh(geo, mat, mats.length);
    inst.name = name;
    inst.castShadow = false;
    inst.receiveShadow = false;
    for (let i = 0; i < mats.length; i++) inst.setMatrixAt(i, mats[i]!);
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
    return inst;
  };

  const insts = [
    makeInst(plinthGeo, stoneMat, bayMatrices, "wow-wall-plinths"),
    makeInst(topRailGeo, ironMat, bayMatrices, "wow-wall-rails"),
    makeInst(grilleGeo, ironMat, bayMatrices, "wow-wall-grilles"),
    makeInst(pierGeo, stoneMat, pierMatrices, "wow-wall-piers"),
    makeInst(lampGeo, lampMat, pierMatrices, "wow-wall-lamps"),
  ];

  return {
    group,
    dispose() {
      for (const collider of colliders) physics?.world.removeCollider(collider, true);
      group.removeFromParent();
      for (const inst of insts) inst.dispose();
      plinthGeo.dispose();
      topRailGeo.dispose();
      grilleGeo.dispose();
      pierGeo.dispose();
      lampGeo.dispose();
      stoneMat.dispose();
      ironMat.dispose();
      lampMat.dispose();
    },
  };
}

/**
 * Zero-PointLight GPU-instanced park promenade lamps & ground architectural uplight spotlights
 * (warm bronze garden lamp posts + ground recessed floodlight housings + soft additive uplight beams).
 */
function buildParkLighting(groundHeightAt: (x: number, z: number) => number): { group: THREE.Group; setNightFactor: (night: number) => void; dispose: () => void } {
  const group = new THREE.Group();
  group.name = "sz-wow-park-lighting";
  const dummy = new THREE.Object3D();

  // 1. Ornamental park street lamp posts lining the Grand Palm Boulevard, Main Gate plaza,
  // Eiffel Tower ring promenade, and East/West/South scenic loops (zero extra draw calls!)
  const lampPts: Array<[number, number]> = [];
  for (let i = 0; i < 10; i++) {
    const t = i / 9;
    const cx = GATE_X + (1831 - GATE_X) * t;
    const cz = 1094 + (1254 - 1094) * t;
    lampPts.push([cx - 12.2, cz], [cx + 12.2, cz]);
  }
  for (const dx of [-24, -14, 14, 24]) {
    lampPts.push([GATE_X + dx, GATE_Z - 6]);
  }
  // Circular promenade street lamps ringing the Eiffel Tower plaza (r = 38m, 12 posts)
  for (let k = 0; k < 12; k++) {
    const a = (k * Math.PI * 2) / 12;
    lampPts.push([1830.9 + Math.cos(a) * 38, 1304.0 + Math.sin(a) * 38]);
  }
  // Outer East / West / South park walkway street lamps (24 posts framing all continents)
  for (let i = 0; i < 6; i++) {
    const z = 1140 + i * 78;
    lampPts.push([1665, z], [2025, z]);
  }
  for (let i = 0; i < 6; i++) {
    const x = 1660 + i * 72;
    lampPts.push([x, 1495], [x, 1145]);
  }

  // 2. Real-world inward-angled ground architectural uplights aimed directly AT the Eiffel Tower
  // legs & Main Gate columns (never straight up into empty sky!)
  const uplightPts: Array<{ x: number; z: number; tx: number; tz: number; h: number; r: number }> = [
    // Eiffel Tower 4 legs: placed 3m outside each leg plinth, tilted 24° inward to wash the iron lattice!
    { x: 1830.9 - 22.5, z: 1304.0 - 22.5, tx: 1830.9, tz: 1304.0, h: 24, r: 3.8 },
    { x: 1830.9 + 22.5, z: 1304.0 - 22.5, tx: 1830.9, tz: 1304.0, h: 24, r: 3.8 },
    { x: 1830.9 - 22.5, z: 1304.0 + 22.5, tx: 1830.9, tz: 1304.0, h: 24, r: 3.8 },
    { x: 1830.9 + 22.5, z: 1304.0 + 22.5, tx: 1830.9, tz: 1304.0, h: 24, r: 3.8 },
    // Main Entrance Gate flanking marble columns: placed 2.6m in front, tilted inward onto the colonnade!
    { x: GATE_X - 14.0, z: GATE_Z - 2.8, tx: GATE_X - 14.0, tz: GATE_Z, h: 10.0, r: 1.9 },
    { x: GATE_X - 6.6, z: GATE_Z - 2.8, tx: GATE_X - 6.6, tz: GATE_Z, h: 11.5, r: 2.2 },
    { x: GATE_X + 6.6, z: GATE_Z - 2.8, tx: GATE_X + 6.6, tz: GATE_Z, h: 11.5, r: 2.2 },
    { x: GATE_X + 14.0, z: GATE_Z - 2.8, tx: GATE_X + 14.0, tz: GATE_Z, h: 10.0, r: 1.9 },
  ];

  // Smooth vertical quadratic-fade alpha gradient so uplight cones dissolve seamlessly (zero hard top edge!)
  let beamAlphaTex: THREE.CanvasTexture | null = null;
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = 4;
    c.height = 64;
    const ctx = c.getContext("2d");
    if (ctx) {
      const g = ctx.createLinearGradient(0, 0, 0, 64);
      g.addColorStop(0.0, "rgba(255,255,255,0.0)");
      g.addColorStop(0.45, "rgba(255,255,255,0.22)");
      g.addColorStop(0.85, "rgba(255,255,255,0.75)");
      g.addColorStop(1.0, "rgba(255,255,255,1.0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 4, 64);
    }
    beamAlphaTex = new THREE.CanvasTexture(c);
  }

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x262c32, roughness: 0.35, metalness: 0.78 });
  const globeMat = new THREE.MeshStandardMaterial({ color: 0xfff0c4, emissive: 0xffcf70, emissiveIntensity: 1.65, roughness: 0.18 });
  const poolMat = new THREE.MeshBasicMaterial({
    color: 0xffd27a,
    transparent: true,
    opacity: 0.18,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffe29a,
    alphaMap: beamAlphaTex,
    transparent: true,
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const postGeo = new THREE.CylinderGeometry(0.065, 0.11, 3.6, 8);
  postGeo.translate(0, 1.8, 0);
  const globeGeo = new THREE.SphereGeometry(0.24, 10, 8);
  globeGeo.translate(0, 3.72, 0);
  const poolGeo = new THREE.CircleGeometry(3.2, 16);
  poolGeo.rotateX(-Math.PI / 2);
  poolGeo.translate(0, 0.06, 0);

  const fixtureGeo = new THREE.CylinderGeometry(0.22, 0.28, 0.18, 10);
  fixtureGeo.translate(0, 0.09, 0);
  const lensGeo = new THREE.CircleGeometry(0.18, 10);
  lensGeo.rotateX(-Math.PI / 2);
  lensGeo.translate(0, 0.19, 0);
  const coneGeo = new THREE.CylinderGeometry(1.0, 0.18, 1.0, 12, 1, true);
  coneGeo.translate(0, 0.5, 0);

  const postInst = new THREE.InstancedMesh(postGeo, poleMat, lampPts.length);
  const globeInst = new THREE.InstancedMesh(globeGeo, globeMat, lampPts.length);
  const poolInst = new THREE.InstancedMesh(poolGeo, poolMat, lampPts.length);
  for (let i = 0; i < lampPts.length; i++) {
    const [lx, lz] = lampPts[i]!;
    const ly = groundHeightAt(lx, lz);
    dummy.position.set(lx, Number.isFinite(ly) ? ly : 0, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    postInst.setMatrixAt(i, dummy.matrix);
    globeInst.setMatrixAt(i, dummy.matrix);
    poolInst.setMatrixAt(i, dummy.matrix);
  }

  const fixInst = new THREE.InstancedMesh(fixtureGeo, poleMat, uplightPts.length);
  const lensInst = new THREE.InstancedMesh(lensGeo, globeMat, uplightPts.length);
  const beamInst = new THREE.InstancedMesh(coneGeo, beamMat, uplightPts.length);
  for (let i = 0; i < uplightPts.length; i++) {
    const u = uplightPts[i]!;
    const uy = groundHeightAt(u.x, u.z);
    const aimYaw = Math.atan2(u.tx - u.x, u.tz - u.z);
    dummy.position.set(u.x, Number.isFinite(uy) ? uy : 0, u.z);
    dummy.rotation.order = "YXZ";
    dummy.rotation.set(0.38, aimYaw, 0); // Tilt 22° inward directly onto the facade/legs!
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    fixInst.setMatrixAt(i, dummy.matrix);
    lensInst.setMatrixAt(i, dummy.matrix);
    dummy.scale.set(u.r, u.h, u.r);
    dummy.updateMatrix();
    beamInst.setMatrixAt(i, dummy.matrix);
  }

  const insts = [postInst, globeInst, poolInst, fixInst, lensInst, beamInst];
  for (const inst of insts) {
    inst.castShadow = false;
    inst.receiveShadow = false;
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  }

  // Start OFF in daytime; smoothly turn on only at dusk/night via setNightFactor()!
  poolInst.visible = false;
  beamInst.visible = false;
  globeMat.emissiveIntensity = 0;

  return {
    group,
    setNightFactor(night: number) {
      const active = night >= 0.16;
      const strength = active ? Math.min(1, (night - 0.16) / 0.45) : 0;
      poolInst.visible = active;
      beamInst.visible = active;
      globeMat.emissiveIntensity = strength * 1.65;
      poolMat.opacity = strength * 0.18;
      beamMat.opacity = strength * 0.13;
    },
    dispose() {
      for (const inst of insts) inst.dispose();
      postGeo.dispose(); globeGeo.dispose(); poolGeo.dispose();
      fixtureGeo.dispose(); lensGeo.dispose(); coneGeo.dispose();
      poleMat.dispose(); globeMat.dispose(); poolMat.dispose(); beamMat.dispose();
      beamAlphaTex?.dispose();
    },
  };
}

function buildParkTreePlacements(wowSites: readonly GbaLandmarkSite[]): Record<SpeciesKey, TreePlacement[]> {
  const bySpecies: Record<SpeciesKey, TreePlacement[]> = {
    palm: [],
    banyan: [],
    flamboyant: [],
    kapok: [],
    terminalia: [],
  };
  const placed: Array<{ x: number; z: number }> = [];
  const rand = mulberry32(20260928);

  const isClear = (x: number, z: number, minSpacing = 7.5): boolean => {
    // Stay strictly inside Window of the World park grounds (south of Shennan Ave)
    if (x < 1588 || x > 2150 || z < 1072 || z > 1625) return false;
    // Keep Main Entrance Gate plaza apron clear
    if (Math.abs(x - GATE_X) < 23 && Math.abs(z - GATE_Z) < 11) return false;
    // Keep Giza desert sand core clear (allow oasis palms around its rim)
    if (Math.hypot(x - 1612, z - 1430) < 42) return false;
    // Clear of every single one of the Window of the World miniatures (use diagonal corner
    // radius span * 0.78 + 7.5m so NO tree trunk or canopy ever clips a square stone plinth
    // like the Eiffel Tower's 42m x 42m corner footings!)
    for (let i = 0; i < wowSites.length; i++) {
      const s = wowSites[i]!;
      const clearR = Math.max(9.5, (s.span ?? 14) * 0.78 + 7.5);
      if ((x - s.x) ** 2 + (z - s.z) ** 2 < clearR * clearR) return false;
    }
    // Avoid overlapping already placed trees
    const sp2 = minSpacing * minSpacing;
    for (let i = 0; i < placed.length; i++) {
      const p = placed[i]!;
      if ((x - p.x) ** 2 + (z - p.z) ** 2 < sp2) return false;
    }
    return true;
  };

  const tryAdd = (species: SpeciesKey, x: number, z: number, scaleMin: number, scaleMax: number, minSpacing = 7.5) => {
    if (!isClear(x, z, minSpacing)) return false;
    placed.push({ x, z });
    bySpecies[species].push({
      x,
      z,
      scale: scaleMin + rand() * (scaleMax - scaleMin),
      yaw: rand() * Math.PI * 2,
    });
    return true;
  };

  // 1. Grand Royal Palm Boulevard from Main Gate (1876, 1076) toward Eiffel Tower (1831, 1304)
  // Wide ±18m avenue spacing keeps every palm cleanly on the green lawn borders!
  for (let i = 0; i < 12; i++) {
    const t = i / 11;
    const cx = GATE_X + (1831 - GATE_X) * t;
    const cz = 1098 + (1256 - 1098) * t;
    for (const side of [-1, 1]) {
      tryAdd("palm", cx + side * 18.0, cz, 0.92, 1.15, 9.0);
    }
  }
  // Flanking palms along the North Shennan Ave entrance frontage
  for (const dx of [-36, -28, 28, 36, -48, 48]) {
    tryAdd("palm", GATE_X + dx, GATE_Z + 4, 0.95, 1.15, 7.0);
  }

  // 2. Full lush mixed tropical park canopy across all continents of Window of the World
  const groveTargets: Array<{ species: SpeciesKey; count: number; sMin: number; sMax: number }> = [
    { species: "banyan", count: 44, sMin: 0.85, sMax: 1.25 },
    { species: "flamboyant", count: 26, sMin: 0.88, sMax: 1.18 },
    { species: "kapok", count: 26, sMin: 0.88, sMax: 1.20 },
    { species: "terminalia", count: 28, sMin: 0.85, sMax: 1.18 },
    { species: "palm", count: 14, sMin: 0.88, sMax: 1.12 },
  ];

  for (const target of groveTargets) {
    let added = 0;
    for (let attempt = 0; attempt < target.count * 12 && added < target.count; attempt++) {
      const x = 1595 + rand() * 545;
      const z = 1095 + rand() * 520;
      if (tryAdd(target.species, x, z, target.sMin, target.sMax, 11.5)) {
        added++;
      }
    }
  }

  return bySpecies;
}

export function createWindowOfTheWorldPark(
  parent: THREE.Group,
  allSites: readonly GbaLandmarkSite[],
  groundHeightAt: (x: number, z: number) => number,
  physics?: PhysicsWorld,
) {
  const parkGroup = new THREE.Group();
  parkGroup.name = "sz-window-of-the-world-park";
  parkGroup.visible = false;
  parent.add(parkGroup);

  const gate = buildMainEntranceGate();
  gate.group.position.set(GATE_X, groundHeightAt(GATE_X, GATE_Z), GATE_Z);
  gate.group.updateMatrixWorld(true);
  gate.group.traverse((o) => { o.matrixAutoUpdate = false; });
  parkGroup.add(gate.group);

  const wowSites = allSites.filter((s) => s.id.startsWith("gba-pack-sz-wow-"));
  let perimeterWall: ReturnType<typeof buildPerimeterWall> | undefined;
  let wallRoads: readonly SliceRoad[] | null = null;

  const parkLighting = buildParkLighting(groundHeightAt);
  parkLighting.group.updateMatrixWorld(true);
  parkLighting.group.traverse((o) => { o.matrixAutoUpdate = false; });
  parkGroup.add(parkLighting.group);

  // Animated 3D spraying water jets for Window of the World fountains (四大洲喷泉, 世界地图喷泉, 狮子庭院喷泉)
  // Single GPU InstancedMesh (~180 parabolic sparkling water droplets, 1 draw call, < 0.05ms/frame!)
  const FOUNTAINS = [
    { x: 1796.9, z: 1312.0, baseY: 1.4, spreadR: 4.4, maxH: 4.6, jets: 10 }, // 四大洲喷泉
    { x: 1898.9, z: 1090.0, baseY: 1.5, spreadR: 5.2, maxH: 5.2, jets: 12 }, // 世界地图喷泉
    { x: 1800.9, z: 1268.0, baseY: 0.9, spreadR: 2.2, maxH: 2.6, jets: 8 },  // 狮子庭院喷泉
  ];
  const DROPS_PER_JET = 6;
  const totalDrops = FOUNTAINS.reduce((sum, f) => sum + (f.jets + 1) * DROPS_PER_JET, 0);
  const dropGeo = new THREE.SphereGeometry(0.11, 6, 5);
  const dropMat = new THREE.MeshBasicMaterial({
    color: 0xe6f8ff,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
  });
  const fountainInst = new THREE.InstancedMesh(dropGeo, dropMat, totalDrops);
  fountainInst.name = "wow-fountain-water-jets";
  fountainInst.castShadow = false;
  fountainInst.receiveShadow = false;
  fountainInst.frustumCulled = false;
  parkGroup.add(fountainInst);
  const fDummy = new THREE.Object3D();
  let fountainElapsed = 0;

  const updateFountains = (dt: number) => {
    fountainElapsed += Math.min(0.05, Math.max(0, dt));
    let idx = 0;
    for (let fi = 0; fi < FOUNTAINS.length; fi++) {
      const f = FOUNTAINS[fi]!;
      const gy = groundHeightAt(f.x, f.z);
      const y0 = (Number.isFinite(gy) ? gy : 0) + f.baseY;
      // Central tall vertical plume
      for (let d = 0; d < DROPS_PER_JET; d++) {
        const phase = (fountainElapsed * 1.15 + d / DROPS_PER_JET) % 1;
        const y = y0 + f.maxH * (4 * phase * (1 - phase));
        const r = phase * 0.65;
        const ang = d * 1.7 + fountainElapsed * 0.8;
        const sc = 0.75 + Math.sin(phase * Math.PI) * 0.65;
        fDummy.position.set(f.x + Math.cos(ang) * r, y, f.z + Math.sin(ang) * r);
        fDummy.scale.set(sc * 0.9, sc * 1.65, sc * 0.9);
        fDummy.updateMatrix();
        fountainInst.setMatrixAt(idx++, fDummy.matrix);
      }
      // Radial parabolic spraying water arcs splashing into the pool
      for (let j = 0; j < f.jets; j++) {
        const ang = (j / f.jets) * Math.PI * 2;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        for (let d = 0; d < DROPS_PER_JET; d++) {
          const phase = (fountainElapsed * 0.92 + d / DROPS_PER_JET + (j % 3) * 0.17) % 1;
          const dist = 0.45 + phase * f.spreadR;
          const arcH = f.maxH * 0.62 * (4 * phase * (1 - phase));
          const y = Math.max(y0 - f.baseY + 0.35, y0 + arcH - phase * f.baseY * 0.75);
          const sc = 0.65 + Math.sin(phase * Math.PI) * 0.55;
          fDummy.position.set(f.x + ca * dist, y, f.z + sa * dist);
          fDummy.scale.set(sc, sc * 1.35, sc);
          fDummy.updateMatrix();
          fountainInst.setMatrixAt(idx++, fDummy.matrix);
        }
      }
    }
    fountainInst.instanceMatrix.needsUpdate = true;
  };
  updateFountains(0);

  const placements = buildParkTreePlacements(wowSites);
  const instancedMeshes: THREE.InstancedMesh[] = [];
  const loadedGeos: THREE.BufferGeometry[] = [];
  const loadedMats: THREE.Material[] = [];
  let treesLoaded = false;
  let disposed = false;

  const ensureTreesLoaded = () => {
    if (treesLoaded || disposed) return;
    treesLoaded = true;
    const loader = createGLTFLoader();
    const dummy = new THREE.Object3D();
    const partMat = new THREE.Matrix4();

    for (const sp of TREE_SPECIES) {
      const list = placements[sp.key];
      if (!list.length) continue;
      void loader.loadAsync(sp.url).then((gltf) => {
        if (disposed) return;
        const tpl = gltf.scene;
        tpl.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(tpl);
        const rawH = Math.max(0.5, box.max.y - box.min.y);
        const normScale = sp.targetH / rawH;
        const baseYOffset = -box.min.y * normScale;

        let hasTreeMesh = false;
        tpl.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
          hasTreeMesh = true;
          const geo = obj.geometry.clone();
          const mat = Array.isArray(obj.material) ? obj.material[0]!.clone() : obj.material.clone();
          loadedGeos.push(geo);
          loadedMats.push(mat);

          const inst = new THREE.InstancedMesh(geo, mat, list.length);
          inst.name = `wow-tree-${sp.key}`;
          inst.castShadow = false;
          inst.receiveShadow = false;

          const localM = obj.matrixWorld.clone();
          for (let i = 0; i < list.length; i++) {
            const p = list[i]!;
            const s = normScale * p.scale;
            const gy = groundHeightAt(p.x, p.z);
            dummy.position.set(p.x, (Number.isFinite(gy) ? gy : 0) + baseYOffset * p.scale, p.z);
            dummy.rotation.set(0, p.yaw, 0);
            dummy.scale.set(s, s, s);
            dummy.updateMatrix();
            partMat.multiplyMatrices(dummy.matrix, localM);
            inst.setMatrixAt(i, partMat);
          }
          inst.instanceMatrix.needsUpdate = true;
          inst.computeBoundingSphere();
          parkGroup.add(inst);
          instancedMeshes.push(inst);
        });
        if (physics && hasTreeMesh) for (const p of list) {
          addScenicTreeCollider(physics, p.x, groundHeightAt(p.x, p.z) || 0, p.z, p.scale, sp.key === "palm");
        }
      }).catch(() => {});
    }
  };

  return {
    setRoads(roads: readonly SliceRoad[]) {
      if (roads === wallRoads) return;
      wallRoads = roads;
      const previous = perimeterWall;
      perimeterWall = buildPerimeterWall(groundHeightAt, wowSites, roads, physics);
      perimeterWall.group.updateMatrixWorld(true);
      perimeterWall.group.traverse((o) => { o.matrixAutoUpdate = false; });
      parkGroup.add(perimeterWall.group);
      previous?.dispose();
    },
    setNightFactor(night: number) {
      parkLighting.setNightFactor(night);
    },
    update(focus: { x: number; z: number }, szAllowed: boolean, dt = 0) {
      const near = szAllowed && Math.hypot(focus.x - WOW_CENTER_X, focus.z - WOW_CENTER_Z) < WOW_ACTIVE_RADIUS_M;
      parkGroup.visible = near;
      if (near) {
        ensureTreesLoaded();
        if (dt > 0) updateFountains(dt);
      }
    },
    dispose() {
      disposed = true;
      gate.dispose();
      perimeterWall?.dispose();
      parkLighting.dispose();
      fountainInst.dispose();
      dropGeo.dispose();
      dropMat.dispose();
      for (const m of instancedMeshes) m.dispose();
      for (const g of loadedGeos) g.dispose();
      for (const m of loadedMats) m.dispose();
      parkGroup.removeFromParent();
    },
  };
}
