import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { RealPlace } from "../gameplay/realPlaces";

export interface PlaceSigns {
  setDensity(density: "few" | "normal" | "all"): void;
  dispose(): void;
}

/** Parks, pitches and the river are recognised by the prop. A name board is a shop sign. */
const SIGNED = new Set(["metro", "theatre", "hall", "avenue", "sign"]);

interface TierBatch {
  group: THREE.Group;
  boxes: { matrix: THREE.Matrix4; color: number }[];
  frameGeos: THREE.BufferGeometry[];
  backGeos: THREE.BufferGeometry[];
  boardGeos: THREE.BufferGeometry[];
  bulbMatrices: THREE.Matrix4[];
  rimMatrices: THREE.Matrix4[];
  drumMatrices: THREE.Matrix4[];
}

function makeTierBatch(name: string): TierBatch {
  const group = new THREE.Group();
  group.name = name;
  return {
    group,
    boxes: [],
    frameGeos: [],
    backGeos: [],
    boardGeos: [],
    bulbMatrices: [],
    rimMatrices: [],
    drumMatrices: [],
  };
}

/** A standing board at the places that would have one, facing back toward the middle of the slice. */
export function createPlaceSigns(scene: THREE.Scene, places: RealPlace[]): PlaceSigns {
  const group = new THREE.Group();
  group.name = "real-places";

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const signFrame = new THREE.MeshStandardMaterial({ color: 0x48565c, metalness: 0.58, roughness: 0.42 });
  const signBack = new THREE.MeshStandardMaterial({ color: 0xf0eee5, metalness: 0.12, roughness: 0.68 });
  const boxMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 });
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffcc66, emissiveIntensity: 0.7, roughness: 0.4 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xe26a1a, roughness: 0.5 });
  const drumMat = new THREE.MeshStandardMaterial({ color: 0x9a8b78, roughness: 0.9 });
  materials.push(signFrame, signBack, boxMat, bulbMat, rimMat, drumMat);

  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const bulbGeo = new THREE.SphereGeometry(0.07, 6, 6);
  const rimGeo = new THREE.TorusGeometry(0.28, 0.035, 6, 12);
  rimGeo.rotateX(Math.PI / 2);
  const drumGeo = new THREE.CylinderGeometry(0.38, 0.42, 0.7, 8);
  geometries.push(unitBoxGeo, bulbGeo, rimGeo, drumGeo);

  const signedPlaces = places.filter((place) => SIGNED.has(place.marker));
  const cellW = 512;
  const cellH = 128;
  const columns = 8;
  const atlasHeight = THREE.MathUtils.ceilPowerOfTwo(Math.max(cellH, Math.ceil(signedPlaces.length / columns) * cellH));
  const canvas = document.createElement("canvas");
  canvas.width = columns * cellW;
  canvas.height = atlasHeight;
  const ctx = canvas.getContext("2d");
  const signUv = new Map<string, { u0: number; u1: number; v0: number; v1: number }>();
  if (ctx) {
    signedPlaces.forEach((place, index) => {
      const col = index % columns;
      const row = Math.floor(index / columns);
      const x = col * cellW;
      const y = row * cellH;
      const avenue = place.marker === "avenue";
      ctx.fillStyle = avenue ? "#1a4f8b" : "#1b2422";
      ctx.fillRect(x, y, cellW, cellH);
      ctx.strokeStyle = avenue ? "#f4f7fb" : "#e4d3b4";
      ctx.lineWidth = 6;
      ctx.strokeRect(x + 6, y + 6, cellW - 12, cellH - 12);
      ctx.fillStyle = avenue ? "#f7fbff" : "#f6efe2";
      ctx.font = "bold 52px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(place.name, x + cellW / 2, y + cellH / 2, cellW - 18);
      signUv.set(place.id, {
        u0: x / canvas.width,
        u1: (x + cellW) / canvas.width,
        v0: 1 - (y + cellH) / canvas.height,
        v1: 1 - y / canvas.height,
      });
    });
  }
  const atlas = new THREE.CanvasTexture(canvas);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 16;
  atlas.magFilter = THREE.LinearFilter;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  const boardMaterial = new THREE.MeshBasicMaterial({ map: atlas, side: THREE.DoubleSide });
  materials.push(boardMaterial);

  // Batch all 687+ individual place meshes into 3 density tiers (~8 draw calls total!)
  const tierSigned = makeTierBatch("places-tier-signed");
  const tierNormalExtra = makeTierBatch("places-tier-normal");
  const tierAllExtra = makeTierBatch("places-tier-all");
  const dummy = new THREE.Object3D();

  const pushBox = (tier: TierBatch, w: number, h: number, d: number, x: number, y: number, z: number, color: number) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    tier.boxes.push({ matrix: dummy.matrix.clone(), color });
  };

  const pushMatrix = (list: THREE.Matrix4[], x: number, y: number, z: number) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    list.push(dummy.matrix.clone());
  };

  for (const [index, place] of places.entries()) {
    const isSigned = SIGNED.has(place.marker);
    const tier = isSigned ? tierSigned : index % 2 === 0 ? tierNormalExtra : tierAllExtra;
    const { x, z, marker } = place;

    if (marker === "metro") {
      pushBox(tier, 0.22, 3.2, 0.22, x - 1.7, 1.6, z, 0xc5ccd1);
      pushBox(tier, 0.22, 3.2, 0.22, x + 1.7, 1.6, z, 0xc5ccd1);
      pushBox(tier, 4.6, 0.16, 2.2, x, 3.25, z, 0x008c2e);
    } else if (marker === "park") {
      pushBox(tier, 0.42, 2.5, 0.42, x - 1.7, 1.25, z, 0x8d877c);
      pushBox(tier, 0.42, 2.5, 0.42, x + 1.7, 1.25, z, 0x8d877c);
      pushBox(tier, 3.8, 0.28, 0.42, x, 2.45, z, 0x6e8f62);
    } else if (marker === "theatre") {
      pushBox(tier, 3.6, 0.22, 0.36, x, 2.82, z, 0x6e2430);
      for (const side of [-1.2, -0.4, 0.4, 1.2]) {
        pushMatrix(tier.bulbMatrices, x + side, 2.82, z + 0.16);
      }
    } else if (marker === "bridge" || marker === "river") {
      pushBox(tier, 0.12, 1.1, 0.12, x - 1.6, 0.55, z, 0x9aa3a8);
      pushBox(tier, 0.12, 1.1, 0.12, x + 1.6, 0.55, z, 0x9aa3a8);
      pushBox(tier, 3.4, 0.08, 0.08, x, 1.05, z, 0xd5dbe0);
    } else if (marker === "court") {
      pushBox(tier, 0.12, 3.2, 0.12, x + 5.5, 1.6, z, 0x4b5560);
      pushBox(tier, 1.15, 0.8, 0.08, x + 5.5, 3.05, z, 0xf4f6f8);
      pushMatrix(tier.rimMatrices, x + 5.2, 2.7, z);
    } else if (marker === "pitch") {
      pushBox(tier, 0.12, 2.3, 0.12, x + 6, 1.15, z - 2.2, 0xf7f7f7);
      pushBox(tier, 0.12, 2.3, 0.12, x + 6, 1.15, z + 2.2, 0xf7f7f7);
      pushBox(tier, 0.1, 0.1, 4.5, x + 6, 2.25, z, 0xf7f7f7);
    } else if (marker === "hall") {
      for (const side of [-1.4, 1.4]) {
        pushMatrix(tier.drumMatrices, x + side, 0.35, z);
      }
    }

    if (!isSigned) continue;
    const uv = signUv.get(place.id);
    if (!uv) continue;
    const width = Math.min(4.6, Math.max(2.2, [...place.name].length * 0.42));
    const postX = width * 0.38;
    const signYaw = Math.atan2(-place.x, -place.z);
    const boardY = place.marker === "park" ? 1.85 : place.marker === "metro" ? 2.55 : 2.28;

    for (const side of [-1, 1]) {
      const poleGeo = new THREE.CylinderGeometry(0.045, 0.065, 2.5, 6);
      poleGeo.translate(place.x + Math.cos(signYaw) * side * postX, 1.05, place.z - Math.sin(signYaw) * side * postX);
      tier.frameGeos.push(poleGeo);
    }
    const backingGeo = new THREE.BoxGeometry(width + 0.12, 0.98, 0.12);
    backingGeo.rotateY(signYaw);
    backingGeo.translate(place.x, boardY, place.z);
    tier.backGeos.push(backingGeo);

    const boardGeo = new THREE.PlaneGeometry(width - 0.08, 0.78);
    const uvs = boardGeo.getAttribute("uv");
    for (let vertex = 0; vertex < uvs.count; vertex++) {
      uvs.setXY(vertex, uvs.getX(vertex) === 0 ? uv.u0 : uv.u1, uvs.getY(vertex) === 0 ? uv.v0 : uv.v1);
    }
    uvs.needsUpdate = true;
    boardGeo.rotateY(signYaw);
    boardGeo.translate(place.x + Math.sin(signYaw) * 0.066, boardY, place.z + Math.cos(signYaw) * 0.066);
    tier.boardGeos.push(boardGeo);

    for (const yOffset of [-0.48, 0.48]) {
      const railGeo = new THREE.BoxGeometry(width + 0.14, 0.045, 0.16);
      railGeo.rotateY(signYaw);
      railGeo.translate(place.x, boardY + yOffset, place.z);
      tier.frameGeos.push(railGeo);
    }
  }

  const finalizeTier = (tier: TierBatch) => {
    if (tier.boxes.length > 0) {
      const inst = new THREE.InstancedMesh(unitBoxGeo, boxMat, tier.boxes.length);
      const col = new THREE.Color();
      tier.boxes.forEach((b, i) => {
        inst.setMatrixAt(i, b.matrix);
        inst.setColorAt(i, col.setHex(b.color));
      });
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      tier.group.add(inst);
    }
    const addInst = (geo: THREE.BufferGeometry, mat: THREE.Material, mats: THREE.Matrix4[]) => {
      if (!mats.length) return;
      const inst = new THREE.InstancedMesh(geo, mat, mats.length);
      mats.forEach((m, i) => inst.setMatrixAt(i, m));
      inst.instanceMatrix.needsUpdate = true;
      tier.group.add(inst);
    };
    addInst(bulbGeo, bulbMat, tier.bulbMatrices);
    addInst(rimGeo, rimMat, tier.rimMatrices);
    addInst(drumGeo, drumMat, tier.drumMatrices);

    const addMerged = (geos: THREE.BufferGeometry[], mat: THREE.Material) => {
      if (!geos.length) return;
      const normalized = geos.map((g) => (g.index ? g.toNonIndexed() : g));
      const merged = mergeGeometries(normalized, false);
      for (const g of geos) g.dispose();
      for (const n of normalized) {
        if (!geos.includes(n)) n.dispose();
      }
      if (!merged) return;
      geometries.push(merged);
      tier.group.add(new THREE.Mesh(merged, mat));
    };
    addMerged(tier.frameGeos, signFrame);
    addMerged(tier.backGeos, signBack);
    addMerged(tier.boardGeos, boardMaterial);
    group.add(tier.group);
  };

  finalizeTier(tierSigned);
  finalizeTier(tierNormalExtra);
  finalizeTier(tierAllExtra);
  scene.add(group);

  return {
    setDensity(density): void {
      tierSigned.group.visible = true;
      tierNormalExtra.group.visible = density === "normal" || density === "all";
      tierAllExtra.group.visible = density === "all";
    },
    dispose() {
      scene.remove(group);
      group.traverse((o) => {
        if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
      });
      for (const geometry of geometries) geometry.dispose();
      atlas.dispose();
      for (const material of materials) material.dispose();
    },
  };
}
