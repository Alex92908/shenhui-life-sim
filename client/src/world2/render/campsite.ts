import * as THREE from "three";
import type { PhysicsWorld } from "../physics";
import { detailMapsFromCanvas } from "./pbrMaps";
import type { BenchSeat } from "./streetAmenities";

const TENT = { x: -3.75, z: -3.05, halfWidth: 1.60, halfDepth: 1.95 };
const FIRE = { x: 0.35, z: -1.35 };
const SEAT_HEIGHT = 0.45;
export const CAMP_CHAIRS = [{ x: 1.95, z: 0.7 }, { x: 2.65, z: -2.35 }] as const;

export type CampInteraction =
  | { kind: "seat"; seat: BenchSeat }
  | { kind: "tent"; x: number; y: number; z: number; entering: boolean };

function tentRoofHeight(localX: number): number {
  const t = THREE.MathUtils.clamp(localX / TENT.halfWidth, -0.99, 0.99);
  const sinA = Math.sqrt(Math.max(0.001, 1 - t * t));
  return Math.pow(sinA, 0.39) * 2.35;
}

export function isInsideCampTent(x: number, z: number): boolean {
  return Math.abs(x - TENT.x) < TENT.halfWidth - 0.10 &&
    Math.abs(z - TENT.z) < TENT.halfDepth - 0.035;
}

export function campsiteView(anchor: { x: number; y: number; z: number }, x: number, z: number, yaw: number) {
  const lx = x - anchor.x, lz = z - anchor.z;
  if (!isInsideCampTent(lx, lz)) return null;
  const clamp = THREE.MathUtils.clamp;
  const minX = TENT.x - 1.24, maxX = TENT.x + 1.24;
  const minZ = TENT.z - 1.76, maxZ = TENT.z + 1.82;
  const idealDist = 1.42;
  let vx = clamp(lx - Math.sin(yaw) * idealDist, minX, maxX);
  let vz = clamp(lz - Math.cos(yaw) * idealDist, minZ, maxZ);

  // Prevent wall clamping from collapsing the camera into the player's head/body
  // (which caused near-plane slicing and body flicker inside the tent).
  const minSep = 1.05;
  const dx = vx - lx;
  const dz = vz - lz;
  const horiz = Math.hypot(dx, dz);
  if (horiz < minSep) {
    const dirX = horiz > 0.05 ? dx / horiz : (lx > TENT.x ? -1 : 1);
    const dirZ = horiz > 0.05 ? dz / horiz : (lz > TENT.z ? -1 : 1);
    vx = clamp(lx + dirX * minSep, minX, maxX);
    vz = clamp(lz + dirZ * minSep, minZ, maxZ);
    // If still tight in a corner, slide toward the more spacious open center of the tent.
    if (Math.hypot(vx - lx, vz - lz) < minSep * 0.85) {
      const toCenterX = TENT.x - lx;
      const toCenterZ = (TENT.z + 0.35) - lz;
      const cLen = Math.hypot(toCenterX, toCenterZ) || 1;
      vx = clamp(lx + (toCenterX / cLen) * minSep, minX, maxX);
      vz = clamp(lz + (toCenterZ / cLen) * minSep, minZ, maxZ);
    }
  }

  const ceiling = tentRoofHeight(vx - TENT.x) - 0.18;
  return {
    x: anchor.x + vx,
    y: anchor.y + Math.min(1.78, Math.max(1.42, ceiling)),
    z: anchor.z + vz,
  };
}

export function nearestCampChair(anchor: { x: number; y: number; z: number }, x: number, z: number, maxDist = 5.5): BenchSeat | null {
  const lx = x - anchor.x, lz = z - anchor.z;
  let best: (typeof CAMP_CHAIRS)[number] | null = null;
  let bestD = maxDist;
  for (const chair of CAMP_CHAIRS) {
    const d = Math.hypot(lx - chair.x, lz - chair.z);
    if (d < bestD) { bestD = d; best = chair; }
  }
  if (!best) return null;
  const yaw = Math.atan2(FIRE.x - best.x, FIRE.z - best.z);
  return {
    x: anchor.x + best.x,
    z: anchor.z + best.z,
    floorY: anchor.y,
    seatY: anchor.y + SEAT_HEIGHT,
    yaw,
    exitX: anchor.x + best.x + Math.sin(yaw) * 0.65,
    exitZ: anchor.z + best.z + Math.cos(yaw) * 0.65,
  };
}

export function campsiteBedPose(anchor: { x: number; y: number; z: number }) {
  // Bed center is at (TENT.x - 0.68, 0.024, TENT.z - 0.52); pillows sit at bed-local z = -0.71 (TENT.z - 1.23).
  // When lying down (model.rotation.x = -PI/2, model.position.z = +0.78), head is at pose.z - 0.88
  // -> pose.z = TENT.z - 0.35 places head squarely in the center of the pillow and feet at the mattress foot!
  return {
    x: anchor.x + TENT.x - 0.68,
    y: anchor.y + 0.36,
    z: anchor.z + TENT.z - 0.35,
    yaw: 0,
    exitX: anchor.x + TENT.x + 0.26,
    exitZ: anchor.z + TENT.z - 0.22,
    shoeX: anchor.x + TENT.x + 0.14,
    shoeY: anchor.y + 0.032,
    shoeZ: anchor.z + TENT.z - 0.20,
    shoeYaw: Math.PI * 0.48,
  };
}

export function campsiteInteraction(anchor: { x: number; y: number; z: number }, x: number, z: number): CampInteraction | null {
  const lx = x - anchor.x, lz = z - anchor.z;
  const door = TENT.z + TENT.halfDepth;
  const inside = isInsideCampTent(lx, lz);
  if (inside || (Math.abs(lx - TENT.x) < 0.85 && lz >= door && lz - door < 1.15)) {
    const entering = !inside;
    return { kind: "tent", x: anchor.x + TENT.x, y: anchor.y, z: anchor.z + door + (entering ? -1.05 : 0.77), entering };
  }
  const chair = CAMP_CHAIRS.find((seat) => Math.hypot(lx - seat.x, lz - seat.z) < 1.2);
  if (!chair) return null;
  const yaw = Math.atan2(FIRE.x - chair.x, FIRE.z - chair.z);
  return {
    kind: "seat",
    seat: { x: anchor.x + chair.x, z: anchor.z + chair.z, floorY: anchor.y, seatY: anchor.y + SEAT_HEIGHT,
      yaw, exitX: anchor.x + chair.x + Math.sin(yaw) * 0.63, exitZ: anchor.z + chair.z + Math.cos(yaw) * 0.63 },
  };
}

// ---- Procedural PBR textures (DOM-guarded so Node unit tests remain fast & headless-safe) ----

function makeCanvasPbr(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  opts: { repeatX?: number; repeatY?: number; strength?: number; baseRoughness?: number; grain?: number } = {},
) {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  draw(ctx, size);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(opts.repeatX ?? 1, opts.repeatY ?? 1);
  map.anisotropy = 4;
  const details = detailMapsFromCanvas(canvas, {
    size: Math.min(256, size),
    strength: opts.strength ?? 1.8,
    baseRoughness: opts.baseRoughness ?? 0.86,
    grain: opts.grain ?? 0.035,
  });
  for (const t of [details.normal, details.roughMetal, details.ao]) {
    t.repeat.set(opts.repeatX ?? 1, opts.repeatY ?? 1);
  }
  return { map, details };
}

function createRoundedRectShape(w: number, d: number, r: number): THREE.Shape {
  const hw = w / 2, hd = d / 2;
  const cr = Math.min(r, hw * 0.45, hd * 0.45);
  const s = new THREE.Shape();
  s.moveTo(-hw + cr, -hd);
  s.lineTo(hw - cr, -hd);
  s.quadraticCurveTo(hw, -hd, hw, -hd + cr);
  s.lineTo(hw, hd - cr);
  s.quadraticCurveTo(hw, hd, hw - cr, hd);
  s.lineTo(-hw + cr, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - cr);
  s.lineTo(-hw, -hd + cr);
  s.quadraticCurveTo(-hw, -hd, -hw + cr, -hd);
  return s;
}

/** Smoothly rounded, softly pinched plush pillow geometry (zero boxy corners). */
function createPlushPillowGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.5, 28, 20);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i) * 2; // -1..1
    const uy = pos.getY(i) * 2;
    const uz = pos.getZ(i) * 2;
    // Superellipsoid-like pillow fullness with gentle edge taper & subtle center dip
    const sx = Math.sign(ux) * Math.pow(Math.abs(ux), 0.72);
    const sz = Math.sign(uz) * Math.pow(Math.abs(uz), 0.72);
    const edgePinch = 1 - 0.28 * (sx * sx * sz * sz);
    const centerCrease = 1 - 0.07 * Math.exp(-(sx * sx * 4 + sz * sz * 4));
    const sy = Math.sign(uy) * Math.pow(Math.abs(uy), 0.85) * edgePinch * centerCrease;
    pos.setXYZ(i, sx * (w * 0.5), sy * (h * 0.5), sz * (d * 0.5));
  }
  geo.computeVertexNormals();
  return geo;
}

export function createCampsite(physics?: PhysicsWorld) {
  const group = new THREE.Group();

  // ---- Rich PBR Materials ----
  const canvasPbr = makeCanvasPbr(256, (ctx, s) => {
    ctx.fillStyle = "#b5a684";
    ctx.fillRect(0, 0, s, s);
    // Subtle cotton twill cross-weave
    for (let y = 0; y < s; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? "rgba(255,248,232,0.09)" : "rgba(70,58,38,0.06)";
      ctx.fillRect(0, y, s, 2);
    }
    for (let x = 0; x < s; x += 4) {
      ctx.fillStyle = x % 8 === 0 ? "rgba(255,248,232,0.07)" : "rgba(70,58,38,0.05)";
      ctx.fillRect(x, 0, 2, s);
    }
    // Stitched canvas panel seam
    ctx.strokeStyle = "rgba(85,72,48,0.22)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.5);
    ctx.lineTo(s, s * 0.5);
    ctx.stroke();
  }, { repeatX: 4, repeatY: 3, strength: 1.2, baseRoughness: 0.88 });

  const quiltPbr = makeCanvasPbr(256, (ctx, s) => {
    ctx.fillStyle = "#ebe4d6";
    ctx.fillRect(0, 0, s, s);
    // Soft diamond quilting stitches
    ctx.strokeStyle = "rgba(155,142,122,0.34)";
    ctx.lineWidth = 2;
    const step = 32;
    for (let i = -s; i < s * 2; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + s, s);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i + s, 0);
      ctx.lineTo(i, s);
      ctx.stroke();
    }
    // Gentle tufted dimples at diamond intersections
    ctx.fillStyle = "rgba(130,118,100,0.22)";
    for (let y = 0; y < s; y += step) {
      for (let x = 0; x < s; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, { repeatX: 2, repeatY: 3, strength: 2.2, baseRoughness: 0.90 });

  const rugPbr = makeCanvasPbr(256, (ctx, s) => {
    ctx.fillStyle = "#d9cdb8";
    ctx.fillRect(0, 0, s, s);
    // Warm Boho kilim stripes & diamond medallions
    const bands: [number, number, string][] = [
      [0, 22, "#465147"],
      [26, 14, "#b86b43"],
      [48, 8, "#3a3530"],
      [s - 22, 22, "#465147"],
      [s - 40, 14, "#b86b43"],
      [s - 56, 8, "#3a3530"],
    ];
    for (const [y, h, color] of bands) {
      ctx.fillStyle = color;
      ctx.fillRect(0, y, s, h);
    }
    // Center geometric diamonds
    ctx.fillStyle = "#b86b43";
    for (let x = 32; x < s; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, s * 0.5 - 38);
      ctx.lineTo(x + 26, s * 0.5);
      ctx.lineTo(x, s * 0.5 + 38);
      ctx.lineTo(x - 26, s * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#e6dcc8";
      ctx.beginPath();
      ctx.moveTo(x, s * 0.5 - 18);
      ctx.lineTo(x + 12, s * 0.5);
      ctx.lineTo(x, s * 0.5 + 18);
      ctx.lineTo(x - 12, s * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#b86b43";
    }
    // Woven yarn texture lines
    for (let y = 0; y < s; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.07)";
      ctx.fillRect(0, y, s, 1);
    }
  }, { repeatX: 1, repeatY: 1, strength: 1.9, baseRoughness: 0.94 });

  const woodPbr = makeCanvasPbr(256, (ctx, s) => {
    ctx.fillStyle = "#8a623f";
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 2) {
      const wave = Math.sin(y * 0.14) * 14;
      ctx.fillStyle = y % 6 === 0 ? "rgba(58,36,20,0.22)" : "rgba(182,138,94,0.12)";
      ctx.fillRect(0, y, s, 2 + (wave > 6 ? 1 : 0));
    }
  }, { repeatX: 2, repeatY: 2, strength: 1.6, baseRoughness: 0.68 });

  const fabric = new THREE.MeshStandardMaterial({
    color: canvasPbr ? 0xffffff : 0xb3a583,
    map: canvasPbr?.map ?? null,
    normalMap: canvasPbr?.details.normal ?? null,
    normalScale: new THREE.Vector2(0.45, 0.45),
    emissive: 0x2a1f12,
    emissiveIntensity: 0.28,
    roughness: 0.88,
    side: THREE.DoubleSide,
  });
  const trim = new THREE.MeshStandardMaterial({ color: 0x38423b, roughness: 0.46, metalness: 0.22 });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x4c4a42, roughness: 0.92, metalness: 0.04 });
  const chairCloth = new THREE.MeshStandardMaterial({ color: 0x54674d, roughness: 0.9, side: THREE.DoubleSide });
  const wood = new THREE.MeshStandardMaterial({
    color: woodPbr ? 0xffffff : 0x806044,
    map: woodPbr?.map ?? null,
    normalMap: woodPbr?.details.normal ?? null,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughness: 0.68,
    metalness: 0.05,
  });
  const darkWood = new THREE.MeshStandardMaterial({
    color: 0x5c3e26,
    map: woodPbr?.map ?? null,
    roughness: 0.62,
    metalness: 0.06,
  });
  const mattressMat = new THREE.MeshStandardMaterial({
    color: quiltPbr ? 0xf6f1e7 : 0xeae3d4,
    map: quiltPbr?.map ?? null,
    normalMap: quiltPbr?.details.normal ?? null,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughness: 0.88,
  });
  const duvetMat = new THREE.MeshStandardMaterial({
    color: 0x5d7261,
    map: quiltPbr?.map ?? null,
    normalMap: quiltPbr?.details.normal ?? null,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.90,
  });
  const duvetCuffMat = new THREE.MeshStandardMaterial({ color: 0xf4eee2, roughness: 0.88 });
  const throwBlanketMat = new THREE.MeshStandardMaterial({ color: 0xc26e45, roughness: 0.93 });
  const pillowLinenMat = new THREE.MeshStandardMaterial({ color: 0xf7f2e8, roughness: 0.86 });
  const pillowAccentMat = new THREE.MeshStandardMaterial({ color: 0x768974, roughness: 0.89 });
  const rugMat = new THREE.MeshStandardMaterial({
    color: rugPbr ? 0xffffff : 0xd6c8b0,
    map: rugPbr?.map ?? null,
    normalMap: rugPbr?.details.normal ?? null,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.94,
  });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc89b4b, roughness: 0.28, metalness: 0.82 });
  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfff3d4,
    emissive: 0xffb85c,
    emissiveIntensity: 2.1,
    roughness: 0.22,
  });
  const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xeae4d8, roughness: 0.24, metalness: 0.08 });
  const bark = new THREE.MeshStandardMaterial({ color: 0x413020, roughness: 0.96 });
  const stone = new THREE.MeshStandardMaterial({ color: 0x666057, roughness: 0.97 });

  const box = (parent: THREE.Object3D, material: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const tube = (parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, radius: number, material = trim, endMaterial: THREE.Material = material) => {
    const axis = new THREE.Vector3().subVectors(b, a);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.95, radius, axis.length(), 16), [material, endMaterial, endMaterial]);
    mesh.position.copy(a).lerp(b, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
    parent.add(mesh);
    return mesh;
  };

  // ---- Glamping Tent Shell ----
  const tent = new THREE.Group();
  tent.position.set(TENT.x, 0, TENT.z);
  group.add(tent);
  const crossSection = (t: number) => {
    const angle = t * Math.PI;
    return new THREE.Vector2(-Math.cos(angle) * TENT.halfWidth, Math.sin(angle) ** 0.39 * 2.35);
  };
  const cloth = new THREE.BufferGeometry();
  const vertices: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (let row = 0; row <= 16; row++) {
    const z = -TENT.halfDepth + row * TENT.halfDepth / 8;
    for (let col = 0; col <= 48; col++) {
      const point = crossSection(col / 48);
      vertices.push(point.x, point.y + 0.028 * Math.sin(row * Math.PI / 4) * Math.sin(col * Math.PI / 48), z);
      uvs.push(col / 48, row / 16);
      if (row && col) {
        const id = row * 49 + col;
        indices.push(id - 50, id - 1, id - 49, id - 49, id - 1, id);
      }
    }
  }
  cloth.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  cloth.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  cloth.setIndex(indices);
  cloth.computeVertexNormals();
  const clothMesh = new THREE.Mesh(cloth, fabric);
  clothMesh.receiveShadow = true;
  tent.add(clothMesh);

  const backWall = new THREE.Shape(Array.from({ length: 49 }, (_, i) => crossSection(i / 48)));
  const backGeo = new THREE.ShapeGeometry(backWall);
  const backPos = backGeo.attributes.position as THREE.BufferAttribute;
  const backUv = new Float32Array(backPos.count * 2);
  for (let i = 0; i < backPos.count; i++) {
    backUv[i * 2] = (backPos.getX(i) + TENT.halfWidth) / (TENT.halfWidth * 2);
    backUv[i * 2 + 1] = backPos.getY(i) / 2.35;
  }
  backGeo.setAttribute("uv", new THREE.BufferAttribute(backUv, 2));
  const rear = new THREE.Mesh(backGeo, fabric);
  rear.position.z = -TENT.halfDepth;
  rear.receiveShadow = true;
  tent.add(rear);

  // Arched rear mesh window with dark trim & rolled canvas shade
  const winShape = new THREE.Shape();
  winShape.absarc(0, 1.05, 0.56, 0, Math.PI, false);
  winShape.lineTo(-0.56, 0.88);
  winShape.lineTo(0.56, 0.88);
  winShape.closePath();
  const winScreenMat = new THREE.MeshStandardMaterial({
    color: 0x26323d,
    emissive: 0x1a2838,
    emissiveIntensity: 0.45,
    roughness: 0.72,
  });
  const winScreen = new THREE.Mesh(new THREE.ShapeGeometry(winShape, 24), winScreenMat);
  winScreen.position.set(0, 0, -TENT.halfDepth + 0.015);
  tent.add(winScreen);
  const winArcPts = Array.from({ length: 25 }, (_, i) => {
    const a = (i / 24) * Math.PI;
    return new THREE.Vector3(-Math.cos(a) * 0.57, 1.05 + Math.sin(a) * 0.57, -TENT.halfDepth + 0.025);
  });
  tent.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(winArcPts), 28, 0.018, 8, false), trim));
  box(tent, trim, 1.16, 0.03, 0.03, 0, 0.88, -TENT.halfDepth + 0.025);
  const winShadeRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 1.14, 16), fabric);
  winShadeRoll.rotation.z = Math.PI / 2;
  winShadeRoll.position.set(0, 1.62, -TENT.halfDepth + 0.06);
  tent.add(winShadeRoll);

  // Heavy waterproof groundsheet + raised edge lip (cleanly above coastal beach sand at y=0.023)
  box(tent, floorMat, 3.2, 0.024, 3.9, 0, 0.028, 0);

  // ---- Boho Kilim Woven Area Rug (walkway & right lounge zone) ----
  const rugGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(1.16, 2.08, 0.06), {
    depth: 0.014,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  rugGeo.rotateX(-Math.PI / 2);
  // Normalize UVs cleanly to [0,1] across the rug surface
  const rPos = rugGeo.attributes.position as THREE.BufferAttribute;
  const rUv = new Float32Array(rPos.count * 2);
  for (let i = 0; i < rPos.count; i++) {
    rUv[i * 2] = (rPos.getX(i) + 0.58) / 1.16;
    rUv[i * 2 + 1] = (rPos.getZ(i) + 1.04) / 2.08;
  }
  rugGeo.setAttribute("uv", new THREE.BufferAttribute(rUv, 2));
  const rug = new THREE.Mesh(rugGeo, rugMat);
  rug.position.set(0.56, 0.025, -0.05);
  rug.receiveShadow = true;
  tent.add(rug);
  // Decorative woven rug fringes at both ends
  for (const endZ of [-1.11, 1.01]) {
    for (let i = 0; i < 11; i++) {
      const fx = 0.06 + i * 0.10;
      box(tent, duvetCuffMat, 0.018, 0.007, 0.075, fx, 0.028, endZ);
    }
  }

  // ---- Luxury Glamping Bed (Slatted Walnut Frame + Quilted Mattress + Draped Duvet + Sculpted Pillows) ----
  const bed = new THREE.Group();
  bed.position.set(-0.68, 0.024, -0.52);
  tent.add(bed);

  // 1. Slatted walnut folding camp cot frame
  const frameW = 1.04, frameL = 1.96, frameY = 0.17;
  // Perimeter rails
  box(bed, darkWood, 0.055, 0.065, frameL, -frameW / 2 + 0.028, frameY, 0);
  box(bed, darkWood, 0.055, 0.065, frameL, frameW / 2 - 0.028, frameY, 0);
  box(bed, darkWood, frameW, 0.065, 0.055, 0, frameY, -frameL / 2 + 0.028);
  box(bed, darkWood, frameW, 0.065, 0.055, 0, frameY, frameL / 2 - 0.028);
  // Slats & 6 sturdy tapered legs
  for (let i = 0; i < 9; i++) {
    const sz = -frameL / 2 + 0.14 + i * ((frameL - 0.28) / 8);
    box(bed, wood, frameW - 0.08, 0.02, 0.075, 0, frameY - 0.01, sz);
  }
  for (const lx of [-frameW / 2 + 0.08, frameW / 2 - 0.08]) {
    for (const lz of [-frameL / 2 + 0.14, 0, frameL / 2 - 0.14]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.021, frameY, 12), darkWood);
      leg.position.set(lx, frameY / 2, lz);
      bed.add(leg);
    }
  }

  // 2. Thick beveled quilted mattress
  const matW = 0.96, matL = 1.88, matH = 0.12;
  const matGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(matW, matL, 0.09), {
    depth: matH,
    bevelEnabled: true,
    bevelThickness: 0.036,
    bevelSize: 0.036,
    bevelSegments: 5,
  });
  matGeo.rotateX(-Math.PI / 2);
  const mPos = matGeo.attributes.position as THREE.BufferAttribute;
  const mUv = new Float32Array(mPos.count * 2);
  for (let i = 0; i < mPos.count; i++) {
    mUv[i * 2] = (mPos.getX(i) + matW / 2) / matW;
    mUv[i * 2 + 1] = (mPos.getZ(i) + matL / 2) / matL;
  }
  matGeo.setAttribute("uv", new THREE.BufferAttribute(mUv, 2));
  const mattress = new THREE.Mesh(matGeo, mattressMat);
  mattress.position.set(0, frameY + 0.04, 0);
  mattress.receiveShadow = true;
  bed.add(mattress);

  // 3. Realistic thin, softly draped quilted cloth duvet + folded white linen cuff + draped foot throw
  const duvetW = matW + 0.26;
  const duvetL = 1.60;
  const matTopLocalY = frameY + 0.04 + matH + 0.036; // exact mattress top surface in bed-local Y (≈ 0.366)
  const duvetGeo = new THREE.PlaneGeometry(duvetW, duvetL, 32, 28);
  duvetGeo.rotateX(-Math.PI / 2);
  const duvetPosAttr = duvetGeo.attributes.position as THREE.BufferAttribute;
  const duvetBaseX = new Float32Array(duvetPosAttr.count);
  const duvetBaseZ = new Float32Array(duvetPosAttr.count);
  for (let i = 0; i < duvetPosAttr.count; i++) {
    duvetBaseX[i] = duvetPosAttr.getX(i);
    duvetBaseZ[i] = duvetPosAttr.getZ(i);
  }
  duvetMat.side = THREE.DoubleSide;
  const duvet = new THREE.Mesh(duvetGeo, duvetMat);
  duvet.receiveShadow = true;
  bed.add(duvet);

  // Soft thin folded white linen top cuff along the chest edge of the duvet
  const cuffGeo = new THREE.PlaneGeometry(duvetW + 0.01, 0.16, 26, 4);
  cuffGeo.rotateX(-Math.PI / 2);
  const cuffPosAttr = cuffGeo.attributes.position as THREE.BufferAttribute;
  const cuffBaseX = new Float32Array(cuffPosAttr.count);
  const cuffBaseZ = new Float32Array(cuffPosAttr.count);
  for (let i = 0; i < cuffPosAttr.count; i++) {
    cuffBaseX[i] = cuffPosAttr.getX(i);
    cuffBaseZ[i] = cuffPosAttr.getZ(i);
  }
  duvetCuffMat.side = THREE.DoubleSide;
  const cuff = new THREE.Mesh(cuffGeo, duvetCuffMat);
  bed.add(cuff);

  // Thin terracotta woven throw blanket draped cleanly (+0.009m) over the foot of the duvet (zero z-fighting!)
  const throwGeo = new THREE.PlaneGeometry(duvetW + 0.02, 0.38, 26, 6);
  throwGeo.rotateX(-Math.PI / 2);
  const throwPosAttr = throwGeo.attributes.position as THREE.BufferAttribute;
  const throwBaseX = new Float32Array(throwPosAttr.count);
  const throwBaseZ = new Float32Array(throwPosAttr.count);
  for (let i = 0; i < throwPosAttr.count; i++) {
    throwBaseX[i] = throwPosAttr.getX(i);
    throwBaseZ[i] = throwPosAttr.getZ(i);
  }
  throwBlanketMat.side = THREE.DoubleSide;
  const throwBlanket = new THREE.Mesh(throwGeo, throwBlanketMat);
  bed.add(throwBlanket);

  // Sculpt cloth height at any bed-local (bx, bz) with natural mattress-edge drape + soft body contour when occupied
  const clothHeightAt = (bx: number, bz: number, pull: number): number => {
    const halfMatW = matW * 0.49;
    const edgeOverX = Math.max(0, Math.abs(bx) - halfMatW);
    const edgeOverFoot = Math.max(0, bz - matL * 0.48);
    // Smooth cloth drape downward over mattress sides & foot
    const sideDrop = edgeOverX * 1.15 + edgeOverFoot * 1.10;
    // Soft fabric micro-folds (gentle natural wrinkles)
    const wrinkle =
      (Math.sin(bx * 8.5 + bz * 4.5) * 0.006 + Math.cos(bz * 7.2 - bx * 3.1) * 0.005) *
      Math.max(0, 1 - edgeOverX * 4);
    // When someone is under the duvet (pull > 0), softly tent the cloth across torso, arms, legs & feet
    // with generous clearance so neither hands, knees nor toes ever poke through!
    let bodyDome = 0;
    if (pull > 0.001) {
      const xProfile = Math.exp(-Math.pow(Math.abs(bx) / 0.42, 3.0));
      const zInBody = THREE.MathUtils.smoothstep(bz, -0.46, -0.22) * (1 - THREE.MathUtils.smoothstep(bz, 0.96, 1.12));
      const torsoLift = Math.exp(-((bz + 0.02) * (bz + 0.02)) / (2 * 0.50 * 0.50)) * 0.32;
      const legLift = Math.exp(-((bz - 0.52) * (bz - 0.52)) / (2 * 0.44 * 0.44)) * 0.31;
      const feetLift = Math.exp(-((bz - 0.88) * (bz - 0.88)) / (2 * 0.24 * 0.24)) * 0.26;
      bodyDome = pull * xProfile * Math.max(zInBody * 0.295, torsoLift, legLift, feetLift);
    }
    return matTopLocalY + 0.018 + bodyDome + wrinkle - sideDrop;
  };

  const applyDuvetCloth = (pull: number) => {
    // Shift duvet cleanly from below chin (bz ≈ -0.44) all the way past the shoes (bz ≈ +1.16)
    const centerZ = 0.35;
    for (let i = 0; i < duvetPosAttr.count; i++) {
      const bx = duvetBaseX[i]!;
      const bz = duvetBaseZ[i]! + centerZ;
      duvetPosAttr.setXYZ(i, bx, clothHeightAt(bx, bz, pull), bz);
    }
    duvetPosAttr.needsUpdate = true;
    duvetGeo.computeVertexNormals();

    const cuffCenterZ = centerZ - duvetL * 0.5 + 0.08;
    for (let i = 0; i < cuffPosAttr.count; i++) {
      const bx = cuffBaseX[i]!;
      const bz = cuffBaseZ[i]! + cuffCenterZ;
      cuffPosAttr.setXYZ(i, bx, clothHeightAt(bx, bz, pull) + 0.014, bz);
    }
    cuffPosAttr.needsUpdate = true;
    cuffGeo.computeVertexNormals();

    const throwCenterZ = centerZ + duvetL * 0.5 - 0.22;
    for (let i = 0; i < throwPosAttr.count; i++) {
      const bx = throwBaseX[i]!;
      const bz = throwBaseZ[i]! + throwCenterZ;
      throwPosAttr.setXYZ(i, bx, clothHeightAt(bx, bz, pull) + 0.016, bz);
    }
    throwPosAttr.needsUpdate = true;
    throwGeo.computeVertexNormals();
  };
  applyDuvetCloth(0);

  // 4. Two sculpted plush linen pillows (softly indented & low-profile so lying head rests cleanly on top!)
  const pillowGeo = createPlushPillowGeometry(0.46, 0.105, 0.32);
  for (const [px, pz, rotY, tiltX] of [[-0.22, -0.71, 0.05, 0.06], [0.22, -0.71, -0.05, 0.06]] as const) {
    const pillow = new THREE.Mesh(pillowGeo, pillowLinenMat);
    pillow.position.set(px, matTopLocalY + 0.042, pz);
    pillow.rotation.set(tiltX, rotY, 0);
    pillow.receiveShadow = true;
    bed.add(pillow);
  }
  const bolsterGroup = new THREE.Group();
  const bolster = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.50, 20), pillowAccentMat);
  bolster.rotation.z = Math.PI / 2;
  bolster.position.set(0, matTopLocalY + 0.062, -0.49);
  bolsterGroup.add(bolster);
  for (const bx of [-0.25, 0.25]) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 12), pillowAccentMat);
    cap.scale.set(0.45, 1, 1);
    cap.position.set(bx, matTopLocalY + 0.062, -0.49);
    bolsterGroup.add(cap);
  }
  bed.add(bolsterGroup);

  // ---- Slatted Walnut Folding Nightstand + Vintage Brass Camp Lantern + Mug ----
  const sideTable = new THREE.Group();
  sideTable.position.set(0.86, 0.024, -1.16);
  tent.add(sideTable);
  const tH = 0.38;
  for (let s = 0; s < 5; s++) {
    box(sideTable, wood, 0.50, 0.022, 0.082, 0, tH, -0.18 + s * 0.09);
  }
  for (const lx of [-0.21, 0.21]) {
    tube(sideTable, new THREE.Vector3(lx, 0.01, -0.17), new THREE.Vector3(lx, tH - 0.01, 0.17), 0.016, darkWood);
    tube(sideTable, new THREE.Vector3(lx, 0.01, 0.17), new THREE.Vector3(lx, tH - 0.01, -0.17), 0.016, darkWood);
  }
  tube(sideTable, new THREE.Vector3(-0.21, 0.19, 0), new THREE.Vector3(0.21, 0.19, 0), 0.012, darkWood);

  // Vintage Brass LED Camp Lantern (Lathe/layered smooth silhouette)
  const lantern = new THREE.Group();
  lantern.position.set(-0.08, tH + 0.012, -0.04);
  sideTable.add(lantern);
  const lanternBase = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.082, 0.055, 20), brassMat);
  lanternBase.position.y = 0.028;
  lantern.add(lanternBase);
  const lanternGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.052, 0.135, 20), lanternGlowMat);
  lanternGlass.position.y = 0.122;
  lantern.add(lanternGlass);
  const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.082, 0.048, 20), brassMat);
  lanternCap.position.y = 0.212;
  lantern.add(lanternCap);
  const lanternHandle = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.005, 8, 20, Math.PI), brassMat);
  lanternHandle.position.y = 0.22;
  lantern.add(lanternHandle);
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.145, 8), brassMat);
    rod.position.set(Math.cos(a) * 0.065, 0.125, Math.sin(a) * 0.065);
    lantern.add(rod);
  }

  // Enamel camp mug + open book on the side table
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.035, 0.078, 18), ceramicMat);
  mug.position.set(0.14, tH + 0.05, 0.08);
  sideTable.add(mug);
  const mugHandle = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.005, 8, 14, Math.PI), ceramicMat);
  mugHandle.rotation.z = -Math.PI / 2;
  mugHandle.position.set(0.178, tH + 0.05, 0.08);
  sideTable.add(mugHandle);
  box(sideTable, new THREE.MeshStandardMaterial({ color: 0x3b4e5a, roughness: 0.72 }), 0.15, 0.024, 0.20, 0.11, tH + 0.023, -0.08);

  // Cozy woven canvas storage basket with rolled spare blanket in back-right corner
  const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.145, 0.26, 20, 1, true), fabric);
  basket.position.set(0.95, 0.155, -1.62);
  tent.add(basket);
  const rolledSpare = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.24, 16), throwBlanketMat);
  rolledSpare.rotation.set(0.24, 0.3, 0.18);
  rolledSpare.position.set(0.93, 0.26, -1.62);
  tent.add(rolledSpare);

  // ---- Overhead Warm Fairy String Lights (zero dynamic PointLight -> zero body/ground flicker) ----
  const fairyPts = Array.from({ length: 17 }, (_, i) => {
    const t = i / 16;
    const z = -TENT.halfDepth + 0.25 + t * (TENT.halfDepth * 2 - 0.50);
    const sag = Math.sin(t * Math.PI) * 0.16;
    return new THREE.Vector3(0, 2.26 - sag, z);
  });
  const fairyCurve = new THREE.CatmullRomCurve3(fairyPts);
  tent.add(new THREE.Mesh(new THREE.TubeGeometry(fairyCurve, 32, 0.005, 6, false), trim));
  const bulbGeo = new THREE.SphereGeometry(0.026, 12, 10);
  for (let i = 1; i <= 9; i++) {
    const pt = fairyCurve.getPoint(i / 10);
    const bulb = new THREE.Mesh(bulbGeo, lanternGlowMat);
    bulb.position.set(pt.x, pt.y - 0.032, pt.z);
    tent.add(bulb);
  }

  // Tent structural arch poles & rolled entrance doors
  for (const z of [-1.95, 0, 1.95]) {
    const arc = Array.from({ length: 41 }, (_, i) => {
      const { x, y } = crossSection(i / 40);
      return new THREE.Vector3(x * 1.005, y + 0.022, z);
    });
    tent.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arc), 48, 0.019, 9, false), trim));
  }
  // ---- Animated Front Zippered Tent Door (open <-> zipped closed) ----
  const frontDoorGroup = new THREE.Group();
  frontDoorGroup.position.z = TENT.halfDepth;
  tent.add(frontDoorGroup);
  const makeDoorFlap = (startIdx: number, endIdx: number, pivotX: number) => {
    const pts: THREE.Vector2[] = [new THREE.Vector2(0 - pivotX, 0)];
    for (let i = startIdx; i <= endIdx; i++) {
      const p = crossSection(i / 48);
      pts.push(new THREE.Vector2(p.x - pivotX, p.y));
    }
    pts.push(new THREE.Vector2(0 - pivotX, 0));
    const shape = new THREE.Shape(pts);
    const geo = new THREE.ShapeGeometry(shape);
    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const uvArr = new Float32Array(posAttr.count * 2);
    for (let i = 0; i < posAttr.count; i++) {
      uvArr[i * 2] = (posAttr.getX(i) + pivotX + TENT.halfWidth) / (TENT.halfWidth * 2);
      uvArr[i * 2 + 1] = posAttr.getY(i) / 2.35;
    }
    geo.setAttribute("uv", new THREE.BufferAttribute(uvArr, 2));
    const mesh = new THREE.Mesh(geo, fabric);
    mesh.position.x = pivotX;
    mesh.receiveShadow = true;
    frontDoorGroup.add(mesh);
    return mesh;
  };
  const leftDoorFlap = makeDoorFlap(0, 24, -TENT.halfWidth);
  const rightDoorFlap = makeDoorFlap(24, 48, TENT.halfWidth);
  const zipperTrack = new THREE.Mesh(new THREE.BoxGeometry(0.026, 2.28, 0.022), trim);
  zipperTrack.position.set(0, 1.16, 0.012);
  frontDoorGroup.add(zipperTrack);
  const zipperPull = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.085, 0.036), brassMat);
  zipperPull.position.set(0, 0.12, 0.022);
  frontDoorGroup.add(zipperPull);
  frontDoorGroup.visible = false;

  const rolledDoorMeshes: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const rolledDoor = tube(tent, new THREE.Vector3(side * 1.46, 0.11, 1.94),
      new THREE.Vector3(side * 1.35, 1.33, 1.95), 0.065, fabric);
    rolledDoor.castShadow = true;
    rolledDoorMeshes.push(rolledDoor);
    tube(tent, new THREE.Vector3(side * 1.48, 1.36, 1.76), new THREE.Vector3(side * 2.25, 0.03, 2.21), 0.008);
  }

  for (const chair of CAMP_CHAIRS) {
    const seat = new THREE.Group();
    seat.position.set(chair.x, 0, chair.z);
    seat.rotation.y = Math.atan2(FIRE.x - chair.x, FIRE.z - chair.z);
    group.add(seat);
    box(seat, chairCloth, 0.54, 0.028, 0.48, 0, SEAT_HEIGHT - 0.014, 0);
    const back = box(seat, chairCloth, 0.50, 0.36, 0.028, 0, 0.67, -0.27);
    back.rotation.x = -0.15;
    for (const side of [-1, 1]) {
      const x = side * 0.28;
      tube(seat, new THREE.Vector3(x, 0.024, -0.29), new THREE.Vector3(x, SEAT_HEIGHT, 0.25), 0.018);
      tube(seat, new THREE.Vector3(x, 0.024, 0.29), new THREE.Vector3(x, 0.89, -0.31), 0.018);
      tube(seat, new THREE.Vector3(x, 0.63, -0.25), new THREE.Vector3(x, 0.61, 0.22), 0.022);
    }
  }
  for (let n = 0; n < 8; n++) box(group, wood, 0.104, 0.036, 0.56, 2.88 + n * 0.11, 0.59, 0.22);
  for (const x of [2.94, 3.60]) {
    tube(group, new THREE.Vector3(x, 0.025, -0.06), new THREE.Vector3(x, 0.58, 0.46), 0.022);
    tube(group, new THREE.Vector3(x, 0.025, 0.50), new THREE.Vector3(x, 0.58, -0.02), 0.022);
  }

  // ---- Outdoor Charcoal BBQ Grill Stand (烧烤摊 / 炭火烤架) beside the camp table ----
  const bbqGroup = new THREE.Group();
  bbqGroup.position.set(3.35, 0, -1.15);
  group.add(bbqGroup);
  const bbqSteelMat = new THREE.MeshStandardMaterial({ color: 0x1e242b, metalness: 0.65, roughness: 0.42 });
  const bbqChromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.88, roughness: 0.20 });
  const bbqCoalMat = new THREE.MeshStandardMaterial({ color: 0x291712, emissive: 0xea580c, emissiveIntensity: 0.72, roughness: 0.92 });
  // 4 sturdy angled steel legs + bottom storage rack
  for (const [lx, lz] of [[-0.52, -0.20], [0.52, -0.20], [-0.52, 0.20], [0.52, 0.20]] as const) {
    tube(bbqGroup, new THREE.Vector3(lx * 1.12, 0, lz * 1.18), new THREE.Vector3(lx, 0.78, lz), 0.018, bbqSteelMat);
  }
  box(bbqGroup, bbqSteelMat, 1.06, 0.02, 0.40, 0, 0.28, 0);
  // Charcoal firebox basin
  box(bbqGroup, bbqSteelMat, 1.16, 0.18, 0.48, 0, 0.78, 0);
  // Glowing red-orange charcoal briquette bed
  box(bbqGroup, bbqCoalMat, 1.06, 0.045, 0.40, 0, 0.855, 0);
  for (let c = 0; c < 14; c++) {
    const coal = new THREE.Mesh(new THREE.DodecahedronGeometry(0.036, 0), bbqCoalMat);
    coal.position.set(-0.44 + (c % 7) * 0.145, 0.885, c < 7 ? -0.09 : 0.09);
    bbqGroup.add(coal);
  }
  // Stainless steel grill grate bars
  for (let g = 0; g < 11; g++) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 1.12, 6), bbqChromeMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0.905, -0.20 + g * 0.04);
    bbqGroup.add(bar);
  }
  // Wooden side prep shelf + seasoning jars (孜然 / 辣椒面 / 蒜蓉油碗)
  box(bbqGroup, wood, 0.36, 0.028, 0.44, 0.76, 0.82, 0);
  for (const [sx, sz, col] of [[0.68, -0.10, 0xd97706], [0.78, -0.10, 0xdc2626], [0.73, 0.06, 0xfacc15]] as const) {
    const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.085, 10), new THREE.MeshStandardMaterial({ color: col, roughness: 0.45 }));
    jar.position.set(sx, 0.875, sz);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.016, 10), bbqChromeMat);
    lid.position.set(sx, 0.922, sz);
    bbqGroup.add(jar, lid);
  }
  // Sizzling 3D skewers, wagyu steak, oysters & buttered corn right on the grill grate!
  const skewerWoodMat = new THREE.MeshStandardMaterial({ color: 0xd6b57c, roughness: 0.75 });
  const meatMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.48 });
  const steakMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.42 });
  const oysterShellMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.88 });
  const oysterMeatMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.35 });
  const cornMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 });
  for (let k = 0; k < 4; k++) {
    const skX = -0.44 + k * 0.095;
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.42, 6), skewerWoodMat);
    stick.rotation.x = Math.PI / 2;
    stick.position.set(skX, 0.922, 0.04);
    bbqGroup.add(stick);
    for (let m = 0; m < 4; m++) {
      const chunk = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.026, 0.044), meatMat);
      chunk.position.set(skX, 0.924, -0.10 + m * 0.058);
      bbqGroup.add(chunk);
    }
  }
  const steak = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.115, 0.028, 16), steakMat);
  steak.scale.set(1.25, 1, 0.85);
  steak.position.set(0.04, 0.924, 0.0);
  bbqGroup.add(steak);
  for (const oz of [-0.09, 0.09]) {
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.05, 0.022, 14), oysterShellMat);
    shell.scale.set(1.2, 1, 0.8);
    shell.position.set(0.28, 0.92, oz);
    const flesh = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), oysterMeatMat);
    flesh.scale.set(1.2, 0.45, 0.8);
    flesh.position.set(0.28, 0.935, oz);
    bbqGroup.add(shell, flesh);
  }
  const corn = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.18, 12), cornMat);
  corn.rotation.x = Math.PI / 2;
  corn.position.set(0.44, 0.932, 0.0);
  bbqGroup.add(corn);

  // Plated dishes served dynamically onto the wooden folding camp table (3.27, 0.61, 0.22) beside the grill & chairs!
  const tableFoodGroup = new THREE.Group();
  tableFoodGroup.position.set(3.27, 0.61, 0.22);
  group.add(tableFoodGroup);
  const plateMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28 });
  const beerGlassMat = new THREE.MeshPhysicalMaterial({ color: 0xd97706, roughness: 0.14, transparent: true, opacity: 0.78, depthWrite: false, clearcoat: 0.9 });
  const tableSlots: Array<[number, number]> = [
    [-0.28, -0.13], [0.0, -0.13], [0.28, -0.13],
    [-0.28, 0.13], [0.0, 0.13], [0.28, 0.13],
  ];
  interface TableFoodEntry {
    slotIdx: number;
    foodId: string;
    label: string;
    energy: number;
    mood: number;
    mesh: THREE.Group;
  }
  const tableItems: TableFoodEntry[] = [];
  const serveFoodOnTable = (foodId: string, label = foodId, energy = 18, mood = 10): boolean => {
    const used = new Set(tableItems.map((t) => t.slotIdx));
    let slotIdx = -1;
    for (let i = 0; i < tableSlots.length; i++) {
      if (!used.has(i)) { slotIdx = i; break; }
    }
    if (slotIdx < 0) return false;
    const [sx, sz] = tableSlots[slotIdx]!;
    const dish = new THREE.Group();
    dish.name = `table-slot-${slotIdx}`;
    dish.position.set(sx, 0, sz);
    if (foodId === "beer") {
      const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.040, 0.035, 0.14, 16), beerGlassMat);
      mug.position.y = 0.07;
      const foam = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.040, 0.024, 16), plateMat);
      foam.position.y = 0.148;
      dish.add(mug, foam);
    } else {
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.095, 0.014, 18), plateMat);
      plate.position.y = 0.007;
      dish.add(plate);
      if (foodId === "steak") {
        const st = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.078, 0.024, 14), steakMat);
        st.scale.set(1.25, 1, 0.85);
        st.position.y = 0.024;
        dish.add(st);
      } else if (foodId === "oyster") {
        for (const ox of [-0.04, 0.04]) {
          const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.032, 0.018, 12), oysterShellMat);
          sh.position.set(ox, 0.020, 0);
          const fl = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), oysterMeatMat);
          fl.scale.set(1.2, 0.45, 0.8);
          fl.position.set(ox, 0.032, 0);
          dish.add(sh, fl);
        }
      } else if (foodId === "corn") {
        const cb = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.024, 0.14, 12), cornMat);
        cb.rotation.z = Math.PI / 2;
        cb.position.y = 0.036;
        dish.add(cb);
      } else {
        const col = foodId === "prawn" ? 0xf97316 : foodId === "wings" ? 0xb45309 : foodId === "mushroom" ? 0xe7e5e4 : 0x92400e;
        const itemMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.45 });
        for (let i = 0; i < 3; i++) {
          const piece = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.065, 6, 8), itemMat);
          piece.rotation.z = Math.PI / 2;
          piece.position.set(0, 0.028, (i - 1) * 0.042);
          dish.add(piece);
        }
      }
    }
    tableFoodGroup.add(dish);
    tableItems.push({ slotIdx, foodId, label, energy, mood, mesh: dish });
    return true;
  };
  const consumeFoodFromTable = (slotIdx?: number): { slotIdx: number; foodId: string; label: string; energy: number; mood: number } | null => {
    if (!tableItems.length) return null;
    const idx = slotIdx !== undefined ? tableItems.findIndex((t) => t.slotIdx === slotIdx) : tableItems.length - 1;
    if (idx < 0) return null;
    const [removed] = tableItems.splice(idx, 1);
    if (!removed) return null;
    tableFoodGroup.remove(removed.mesh);
    return { slotIdx: removed.slotIdx, foodId: removed.foodId, label: removed.label, energy: removed.energy, mood: removed.mood };
  };

  const fire = new THREE.Group();
  fire.position.set(FIRE.x, 0, FIRE.z);
  group.add(fire);
  for (let i = 0; i < 12; i++) {
    const angle = i * Math.PI / 6 + 0.035 * Math.sin(i * 3);
    const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(0.19, 3), stone);
    rock.position.set(Math.cos(angle) * 0.61, 0.095, Math.sin(angle) * 0.61);
    rock.scale.set(0.98 + (i % 4) * 0.11, 0.58 + (i % 3) * 0.14, 0.93);
    rock.rotation.set(i * 0.94, angle, i * 0.53);
    fire.add(rock);
  }
  const char = new THREE.MeshStandardMaterial({ color: 0x41251a, emissive: 0xf35d20, emissiveIntensity: 0.19, roughness: 0.92 });
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4;
    tube(fire, new THREE.Vector3(Math.cos(a) * 0.43, 0.065, Math.sin(a) * 0.43),
      new THREE.Vector3(-Math.cos(a) * 0.24, 0.17 + (i % 3) * 0.04, -Math.sin(a) * 0.24), 0.037 + (i % 3) * 0.007, bark, char);
  }
  const flame = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 }, phase: { value: 0 } },
    vertexShader: "varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
    fragmentShader: `
      varying vec2 v;
      uniform float time, phase;
      void main(){
        float y=v.y;
        float wave=sin(y*8.0-time*4.2+phase)*.09*y+sin(y*16.0-time*5.8+phase)*.032;
        float x=abs(v.x-.5-wave);
        float width=(.34-.30*y)*(.92+.08*sin(time*4.0+y*6.0+phase));
        float silhouette=(1.0-smoothstep(width*.28,width,x))*smoothstep(0.0,.10,y)*(1.0-smoothstep(.55,1.0,y));
        vec3 color=mix(vec3(.92,.68,.24),vec3(.86,.22,.04),clamp(y+x,0.0,1.0));
        gl_FragColor=vec4(color,silhouette*.56);
      }`,
  });
  const tongues = Array.from({length: 5}, (_, i) => {
    const material = flame.clone();
    material.uniforms.phase!.value = i * 1.7;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.65 + (i % 2) * 0.10, 0.82), material);
    mesh.position.set(Math.sin(i * 2.4) * 0.16, 0.55, Math.cos(i * 2.4) * 0.16);
    mesh.rotation.y = i * Math.PI / 5;
    fire.add(mesh);
    return mesh;
  });
  flame.dispose();
  // Soft baked radial firelight glow pool on the ground around the fire pit
  // (replaces dynamic THREE.PointLight so Metal/WebGL never flickers skin or sand meshes!).
  let fireGlowTex: THREE.CanvasTexture | null = null;
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const g = c.getContext("2d");
    if (g) {
      const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
      grad.addColorStop(0, "rgba(255, 178, 86, 0.62)");
      grad.addColorStop(0.45, "rgba(255, 126, 44, 0.28)");
      grad.addColorStop(1, "rgba(255, 96, 20, 0)");
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
      fireGlowTex = new THREE.CanvasTexture(c);
      fireGlowTex.colorSpace = THREE.SRGBColorSpace;
    }
  }
  const firePool = new THREE.Mesh(
    new THREE.CircleGeometry(1.65, 32),
    new THREE.MeshBasicMaterial({
      color: 0xffa64d,
      map: fireGlowTex,
      transparent: true,
      opacity: fireGlowTex ? 0.44 : 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    }),
  );
  firePool.rotation.x = -Math.PI / 2;
  firePool.position.y = 0.032;
  fire.add(firePool);

  type Collider = ReturnType<PhysicsWorld["world"]["createCollider"]>;
  let colliders: Collider[] = [];
  let doorCollider: Collider | null = null;
  let lastAnchor: { x: number; y: number; z: number } | null = null;
  let tentZipped = false;
  let zipProgress = 0;
  let bedCovered = false;
  let duvetPull = 0;
  let lastUpdateTime = 0;

  const syncDoorCollider = () => {
    if (!physics) return;
    if (doorCollider) {
      physics.world.removeCollider(doorCollider, true);
      doorCollider = null;
    }
    if (tentZipped && lastAnchor) {
      doorCollider = physics.world.createCollider(
        physics.rapier.ColliderDesc.cuboid(1.38, 0.92, 0.055)
          .setTranslation(lastAnchor.x + TENT.x, lastAnchor.y + 0.92, lastAnchor.z + TENT.z + TENT.halfDepth),
      );
    }
  };

  const applyZipVisual = (p: number) => {
    const openEnough = p > 0.02;
    frontDoorGroup.visible = openEnough;
    const flapScaleX = THREE.MathUtils.clamp(p, 0.001, 1);
    leftDoorFlap.scale.x = flapScaleX;
    rightDoorFlap.scale.x = flapScaleX;
    zipperTrack.scale.y = Math.max(0.01, p);
    zipperTrack.position.y = 0.06 + p * 1.10;
    zipperPull.position.y = 0.08 + p * 2.16;
    for (const roll of rolledDoorMeshes) {
      roll.visible = p < 0.95;
      const rollScale = Math.max(0.08, 1 - p * 0.92);
      roll.scale.set(rollScale, 1, rollScale);
    }
  };

  const clear = () => {
    if (physics) {
      for (const collider of colliders) physics.world.removeCollider(collider, true);
      if (doorCollider) physics.world.removeCollider(doorCollider, true);
    }
    colliders = [];
    doorCollider = null;
    lastAnchor = null;
  };
  return {
    group,
    activate(anchor: { x: number; y: number; z: number }) {
      clear();
      lastAnchor = { ...anchor };
      tentZipped = false;
      zipProgress = 0;
      bedCovered = false;
      duvetPull = 0;
      applyDuvetCloth(0);
      bolsterGroup.visible = true;
      applyZipVisual(0);
      tableFoodGroup.clear();
      tableItems.length = 0;
      if (!physics) return;
      for (const side of [-1, 1]) colliders.push(physics.world.createCollider(
        physics.rapier.ColliderDesc.cuboid(0.055, 0.92, TENT.halfDepth)
          .setTranslation(anchor.x + TENT.x + side * 1.37, anchor.y + 0.92, anchor.z + TENT.z)));
      colliders.push(physics.world.createCollider(
        physics.rapier.ColliderDesc.cuboid(1.38, 0.92, 0.055)
          .setTranslation(anchor.x + TENT.x, anchor.y + 0.92, anchor.z + TENT.z - TENT.halfDepth)));
      colliders.push(physics.world.createCollider(
        physics.rapier.ColliderDesc.cylinder(0.19, 0.61)
          .setTranslation(anchor.x + FIRE.x, anchor.y + 0.19, anchor.z + FIRE.z)));
      // Solid furniture colliders so players never walk through the bed, side table, camp chairs, or camp table!
      colliders.push(physics.world.createCollider(
        physics.rapier.ColliderDesc.cuboid(0.42, 0.34, 0.94)
          .setTranslation(anchor.x + TENT.x - 0.80, anchor.y + 0.34, anchor.z + TENT.z - 0.52)));
      colliders.push(physics.world.createCollider(
        physics.rapier.ColliderDesc.cuboid(0.28, 0.34, 0.26)
          .setTranslation(anchor.x + TENT.x + 0.86, anchor.y + 0.34, anchor.z + TENT.z - 1.16)));
      for (const chair of CAMP_CHAIRS) {
        colliders.push(physics.world.createCollider(
          physics.rapier.ColliderDesc.cuboid(0.29, 0.44, 0.29)
            .setTranslation(anchor.x + chair.x, anchor.y + 0.44, anchor.z + chair.z)));
      }
      colliders.push(physics.world.createCollider(
        physics.rapier.ColliderDesc.cuboid(0.46, 0.32, 0.30)
          .setTranslation(anchor.x + 3.27, anchor.y + 0.32, anchor.z + 0.22)));
      // Solid collider for the outdoor charcoal BBQ grill stand
      colliders.push(physics.world.createCollider(
        physics.rapier.ColliderDesc.cuboid(0.76, 0.46, 0.28)
          .setTranslation(anchor.x + 3.45, anchor.y + 0.46, anchor.z - 1.15)));
    },
    isZipped() {
      return tentZipped;
    },
    toggleZipper(force?: boolean) {
      tentZipped = force !== undefined ? force : !tentZipped;
      syncDoorCollider();
      return tentZipped;
    },
    setBedCovered(covered: boolean) {
      bedCovered = covered;
      return bedCovered;
    },
    serveFoodOnTable(foodId: string, label?: string, energy?: number, mood?: number) {
      return serveFoodOnTable(foodId, label, energy, mood);
    },
    consumeFoodFromTable(slotIdx?: number) {
      return consumeFoodFromTable(slotIdx);
    },
    getTableItems() {
      return tableItems.map(({ slotIdx, foodId, label, energy, mood }) => ({ slotIdx, foodId, label, energy, mood }));
    },
    isBedCovered() {
      return bedCovered;
    },
    clear,
    update(time: number) {
      const dt = lastUpdateTime > 0 ? Math.min(0.1, Math.max(0.001, time - lastUpdateTime)) : 1 / 60;
      lastUpdateTime = time;
      const targetZip = tentZipped ? 1 : 0;
      if (Math.abs(zipProgress - targetZip) > 0.002) {
        zipProgress = THREE.MathUtils.damp(zipProgress, targetZip, 7.5, dt);
        applyZipVisual(zipProgress);
      }
      const targetDuvet = bedCovered ? 1 : 0;
      if (Math.abs(duvetPull - targetDuvet) > 0.002) {
        duvetPull = THREE.MathUtils.damp(duvetPull, targetDuvet, 7.5, dt);
        applyDuvetCloth(duvetPull);
        // Move decorative bolster cushion aside when someone lies down so it never clips their shoulders!
        bolsterGroup.visible = duvetPull < 0.25;
      }
      for (const tongue of tongues) tongue.material.uniforms.time!.value = time;
    },
  };
}
