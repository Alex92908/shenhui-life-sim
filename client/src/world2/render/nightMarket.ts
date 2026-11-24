// Night market row for the Nanshan slice. Stalls sit on the sidewalk of the
// road nearest the anchor (大冲六路 when that way passes the shop). Geometry
// is merged by material so the row stays a handful of draw calls. Signs stay
// separate because each one carries its own text.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { SliceRoad } from "../cityData";
import { STALLS, type StallOffer } from "../gameplay/stalls";

export interface MarketStallSpot {
  id: string;
  sign: string;
  name: string;
  item: string;
  price: number;
  hunger: number;
  mood: number;
  x: number;
  z: number;
}

export interface NightMarket {
  readonly stalls: MarketStallSpot[];
  nearest(position: { x: number; z: number }, radius: number): MarketStallSpot | null;
  setTime(hour: number): void;
  setRain(enabled: boolean): void;
  dispose(): void;
}

const REACH = 2.6;

export function createNightMarket(
  scene: THREE.Scene,
  roads: SliceRoad[],
  anchor: { x: number; z: number },
): NightMarket | null {
  const road = pickRoad(roads, anchor);
  if (!road) return null;
  const spots = layoutStalls(road, anchor);
  if (spots.length < 4) return null;

  const root = new THREE.Group();
  root.name = "night-market";
  const wood: THREE.BufferGeometry[] = [];
  const goods: THREE.BufferGeometry[] = [];
  const crates: THREE.BufferGeometry[] = [];
  const awnings = new Map<string, THREE.BufferGeometry[]>();
  const bodies: Array<{ x: number; y: number; z: number; rot: number; color: number }> = [];
  const heads: Array<{ x: number; y: number; z: number }> = [];
  const bulbs: Array<{ x: number; y: number; z: number }> = [];
  const puddles: THREE.BufferGeometry[] = [];

  spots.forEach((spot, index) => {
    const offer = STALLS[index]!;
    const yaw = spot.yaw;
    const right = { x: Math.cos(yaw), z: Math.sin(yaw) };
    const forward = { x: Math.sin(yaw), z: -Math.cos(yaw) };
    const place = (lx: number, ly: number, lz: number): [number, number, number] => [
      spot.x + right.x * lx + forward.x * lz,
      ly,
      spot.z + right.z * lx + forward.z * lz,
    ];
    // Local +z faces the sidewalk, where the player stands. The vendor is behind the counter.
    wood.push(box(2.4, 0.9, 0.7, ...place(0, 0.45, -0.15), yaw));
    wood.push(box(2.4, 0.08, 0.74, ...place(0, 0.92, -0.15), yaw));
    const stripeKey = offer.stripes.join("-");
    const awning = awnings.get(stripeKey) ?? [];
    awning.push(box(2.7, 0.08, 1.8, ...place(0, 2.35, 0.05), yaw));
    awning.push(box(0.08, 1.5, 0.08, ...place(-1.2, 1.6, 0.7), yaw));
    awning.push(box(0.08, 1.5, 0.08, ...place(1.2, 1.6, 0.7), yaw));
    awnings.set(stripeKey, awning);
    for (let i = 0; i < 4; i++) {
      goods.push(box(0.22, 0.34, 0.16, ...place(-0.7 + i * 0.42, 1.55, -0.05), yaw));
    }
    crates.push(box(0.45, 0.38, 0.45, ...place(-1.35, 0.19, -0.9), yaw));
    crates.push(box(0.38, 0.3, 0.38, ...place(1.3, 0.15, -0.75), yaw));
    const vendor = place(0, 0, -0.95);
    bodies.push({ x: vendor[0], y: 0.95, z: vendor[2], rot: yaw, color: index % 2 ? 0xc4522a : 0x2f6f4e });
    heads.push({ x: vendor[0], y: 1.62, z: vendor[2] });
    for (const side of [-1.15, 1.15]) {
      const bulb = place(side, 2.15, 0.45);
      bulbs.push({ x: bulb[0], y: bulb[1], z: bulb[2] });
    }
    const [px, , pz] = place(0, 0.045, 1.15);
    puddles.push(flatDisc(1.35, 0.75, px, pz, yaw));

    const sign = neonBoard(offer);
    const [sx, sy, sz] = place(0, 2.05, 0.95);
    sign.position.set(sx, sy, sz);
    // The sidewalk is on local +z, and a plane's front faces +z, so turn
    // the board around or the shop name reads backwards.
    sign.rotation.y = yaw + Math.PI;
    root.add(sign);
  });

  const woodMesh = merged(wood, new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.84 }));
  const goodsMesh = merged(goods, new THREE.MeshStandardMaterial({ color: 0xd8572a, roughness: 0.6 }));
  const crateMesh = merged(crates, new THREE.MeshStandardMaterial({ color: 0x6d5132, roughness: 0.9 }));
  if (woodMesh) root.add(woodMesh);
  if (goodsMesh) root.add(goodsMesh);
  if (crateMesh) root.add(crateMesh);
  for (const [key, geos] of awnings) {
    const [a, b] = key.split("-");
    const mesh = merged(geos, new THREE.MeshStandardMaterial({ map: stripeTexture(a!, b!), roughness: 0.75 }));
    if (mesh) root.add(mesh);
  }

  const bodyMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.46, 0.85, 0.3),
    new THREE.MeshStandardMaterial({ roughness: 0.8 }),
    bodies.length,
  );
  const headMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.16, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xe6c2a2, roughness: 0.7 }),
    heads.length,
  );
  const dummy = new THREE.Object3D();
  bodies.forEach((body, i) => {
    dummy.position.set(body.x, body.y, body.z);
    dummy.rotation.set(0, body.rot, 0);
    dummy.updateMatrix();
    bodyMesh.setMatrixAt(i, dummy.matrix);
    bodyMesh.setColorAt(i, new THREE.Color(body.color));
  });
  heads.forEach((head, i) => {
    dummy.position.set(head.x, head.y, head.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    headMesh.setMatrixAt(i, dummy.matrix);
  });
  bodyMesh.instanceMatrix.needsUpdate = true;
  if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true;
  root.add(bodyMesh, headMesh);

  const bulbMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.07, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffe1a0 }),
    bulbs.length,
  );
  bulbs.forEach((bulb, i) => {
    dummy.position.set(bulb.x, bulb.y, bulb.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    bulbMesh.setMatrixAt(i, dummy.matrix);
  });
  root.add(bulbMesh);

  const puddleMesh = merged(
    puddles,
    new THREE.MeshBasicMaterial({ color: 0x163044, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  if (puddleMesh) {
    puddleMesh.visible = false;
    puddleMesh.renderOrder = 3;
    puddleMesh.name = "market-puddles";
    root.add(puddleMesh);
  }

  scene.add(root);
  const offers = spots.map((spot) => ({
    id: spot.id,
    sign: spot.sign,
    name: spot.name,
    item: spot.item,
    price: spot.price,
    hunger: spot.hunger,
    mood: spot.mood,
    x: spot.x + Math.sin(spot.yaw) * 1.45,
    z: spot.z + Math.cos(spot.yaw) * 1.45,
  }));

  return {
    stalls: offers,
    nearest(position, radius) {
      const limit = Math.min(radius, REACH);
      let best: MarketStallSpot | null = null;
      let bestD = limit;
      for (const stall of offers) {
        const d = Math.hypot(position.x - stall.x, position.z - stall.z);
        if (d <= bestD) {
          bestD = d;
          best = stall;
        }
      }
      return best;
    },
    setTime(hour) {
      const night = nightAmount(hour);
      bulbMesh.material.color.set(night > 0.35 ? 0xffe1a0 : 0xc9b48a);
    },
    setRain(enabled) {
      if (puddleMesh) puddleMesh.visible = enabled;
    },
    dispose() {
      scene.remove(root);
      root.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const material of materials) {
          const mapped = material as THREE.MeshStandardMaterial;
          mapped.map?.dispose();
          material.dispose();
        }
      });
    },
  };
}

interface LaidOut extends MarketStallSpot {
  yaw: number;
}

function pickRoad(roads: SliceRoad[], anchor: { x: number; z: number }): SliceRoad | null {
  const scored = roads
    .filter((road) => road.points.length >= 4 && !/footway|pedestrian|path|steps|cycleway/i.test(road.kind))
    .map((road) => ({ road, distance: distanceToRoad(road, anchor), length: polylineLength(road.points) }))
    .filter((item) => item.length > 40 && item.distance < 80);
  scored.sort((a, b) => {
    const an = a.road.name === "大冲六路" ? 0 : 1;
    const bn = b.road.name === "大冲六路" ? 0 : 1;
    if (an !== bn) return an - bn;
    return a.distance - b.distance;
  });
  return scored[0]?.road ?? null;
}

function layoutStalls(road: SliceRoad, anchor: { x: number; z: number }): LaidOut[] {
  const points = road.points;
  let bestI = 1;
  let bestD = Infinity;
  let bestT = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len2 = dx * dx + dz * dz;
    if (len2 < 1) continue;
    const t = THREE.MathUtils.clamp(((anchor.x - a[0]) * dx + (anchor.z - a[1]) * dz) / len2, 0, 1);
    const x = a[0] + dx * t;
    const z = a[1] + dz * t;
    const d = Math.hypot(x - anchor.x, z - anchor.z);
    if (d < bestD) {
      bestD = d;
      bestI = i;
      bestT = t;
    }
  }
  const a = points[bestI - 1]!;
  const b = points[bestI]!;
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz) || 1;
  const tx = dx / len;
  const tz = dz / len;
  // Sidewalk side: the one facing the anchor, so stalls open toward the shop.
  const nx = -tz;
  const nz = tx;
  const midX = a[0] + dx * bestT;
  const midZ = a[1] + dz * bestT;
  const side = Math.sign((anchor.x - midX) * nx + (anchor.z - midZ) * nz) || 1;
  const offset = 5.4;
  const spacing = 7.2;
  const start = -((STALLS.length - 1) * spacing) / 2;
  return STALLS.map((offer, index) => {
    const along = start + index * spacing;
    const x = midX + tx * along + nx * side * offset;
    const z = midZ + tz * along + nz * side * offset;
    return {
      id: offer.id,
      sign: offer.sign,
      name: offer.name,
      item: offer.item,
      price: offer.price,
      hunger: offer.hunger,
      mood: offer.mood,
      x,
      z,
      // Front of the stall points back toward the roadway.
      yaw: Math.atan2(nx * side, nz * side),
    };
  });
}

function distanceToRoad(road: SliceRoad, anchor: { x: number; z: number }): number {
  let best = Infinity;
  for (const [x, z] of road.points) best = Math.min(best, Math.hypot(x - anchor.x, z - anchor.z));
  return best;
}

function polylineLength(points: [number, number][]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]);
  }
  return total;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, rotY: number): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(w, h, d);
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY),
    new THREE.Vector3(1, 1, 1),
  );
  geometry.applyMatrix4(matrix);
  return geometry;
}

function flatDisc(rx: number, rz: number, x: number, z: number, rotY: number): THREE.BufferGeometry {
  const geometry = new THREE.CircleGeometry(1, 14);
  geometry.rotateX(-Math.PI / 2);
  geometry.scale(rx, 1, rz);
  geometry.applyMatrix4(new THREE.Matrix4().makeRotationY(rotY));
  geometry.translate(x, 0.05, z);
  return geometry;
}

function merged(geometries: THREE.BufferGeometry[], material: THREE.Material): THREE.Mesh | null {
  const geometry = mergeGeometries(geometries, false);
  for (const item of geometries) item.dispose();
  if (!geometry) {
    material.dispose();
    return null;
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function stripeTexture(a: string, b: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 32;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 === 0 ? a : b;
      ctx.fillRect(i * 16, 0, 16, 32);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function neonBoard(offer: StallOffer): THREE.Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#14080c";
    ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = offer.neon;
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 236, 76);
    ctx.fillStyle = offer.neon;
    ctx.font = "700 54px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(offer.sign, 128, 50);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 0.64),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, toneMapped: false }),
  );
  return mesh;
}

function nightAmount(hour: number): number {
  const daylight = THREE.MathUtils.smoothstep(Math.sin(((hour - 6) / 12) * Math.PI), -0.18, 0.5);
  return 1 - daylight;
}
