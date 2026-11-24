import * as THREE from "three";
import type { RealPlace } from "../gameplay/realPlaces";

export interface PlaceSigns {
  setDensity(density: "few" | "normal" | "all"): void;
  dispose(): void;
}

function addBox(
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  color: number,
): void {
  const geometry = new THREE.BoxGeometry(w, h, d);
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.86 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  group.add(mesh);
  geometries.push(geometry);
  materials.push(material);
}

/** Props that say what the mapped place is: a line-1 canopy, a park gate, a hoop. */
function addMarker(
  group: THREE.Group,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
  place: RealPlace,
): void {
  const { x, z, marker } = place;
  if (marker === "metro") {
    addBox(group, geometries, materials, 0.22, 3.2, 0.22, x - 1.7, 1.6, z, 0xc5ccd1);
    addBox(group, geometries, materials, 0.22, 3.2, 0.22, x + 1.7, 1.6, z, 0xc5ccd1);
    addBox(group, geometries, materials, 4.6, 0.16, 2.2, x, 3.25, z, 0x008c2e);
  } else if (marker === "park") {
    addBox(group, geometries, materials, 0.42, 2.5, 0.42, x - 1.7, 1.25, z, 0x8d877c);
    addBox(group, geometries, materials, 0.42, 2.5, 0.42, x + 1.7, 1.25, z, 0x8d877c);
    addBox(group, geometries, materials, 3.8, 0.28, 0.42, x, 2.45, z, 0x6e8f62);
  } else if (marker === "theatre") {
    addBox(group, geometries, materials, 3.6, 0.22, 0.36, x, 2.82, z, 0x6e2430);
    const bulbGeo = new THREE.SphereGeometry(0.07, 6, 6);
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffcc66, emissiveIntensity: 0.7, roughness: 0.4 });
    for (const side of [-1.2, -0.4, 0.4, 1.2]) {
      const bulb = new THREE.Mesh(bulbGeo, bulbMat);
      bulb.position.set(x + side, 2.82, z + 0.16);
      group.add(bulb);
    }
    geometries.push(bulbGeo);
    materials.push(bulbMat);
  } else if (marker === "bridge" || marker === "river") {
    addBox(group, geometries, materials, 0.12, 1.1, 0.12, x - 1.6, 0.55, z, 0x9aa3a8);
    addBox(group, geometries, materials, 0.12, 1.1, 0.12, x + 1.6, 0.55, z, 0x9aa3a8);
    addBox(group, geometries, materials, 3.4, 0.08, 0.08, x, 1.05, z, 0xd5dbe0);
  } else if (marker === "court") {
    addBox(group, geometries, materials, 0.12, 3.2, 0.12, x + 5.5, 1.6, z, 0x4b5560);
    addBox(group, geometries, materials, 1.15, 0.8, 0.08, x + 5.5, 3.05, z, 0xf4f6f8);
    const rimGeo = new THREE.TorusGeometry(0.28, 0.035, 6, 12);
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xe26a1a, roughness: 0.5 });
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(x + 5.2, 2.7, z);
    group.add(rim);
    geometries.push(rimGeo);
    materials.push(rimMat);
  } else if (marker === "pitch") {
    addBox(group, geometries, materials, 0.12, 2.3, 0.12, x + 6, 1.15, z - 2.2, 0xf7f7f7);
    addBox(group, geometries, materials, 0.12, 2.3, 0.12, x + 6, 1.15, z + 2.2, 0xf7f7f7);
    addBox(group, geometries, materials, 0.1, 0.1, 4.5, x + 6, 2.25, z, 0xf7f7f7);
  } else if (marker === "hall") {
    const drumGeo = new THREE.CylinderGeometry(0.38, 0.42, 0.7, 8);
    const drumMat = new THREE.MeshStandardMaterial({ color: 0x9a8b78, roughness: 0.9 });
    for (const side of [-1.4, 1.4]) {
      const drum = new THREE.Mesh(drumGeo, drumMat);
      drum.position.set(x + side, 0.35, z);
      group.add(drum);
    }
    geometries.push(drumGeo);
    materials.push(drumMat);
  }
}

/** Parks, pitches and the river are recognised by the prop. A name board is a shop sign. */
const SIGNED = new Set(["metro", "theatre", "hall", "avenue", "sign"]);

/** A standing board at the places that would have one, facing back toward the middle of the slice. */
export function createPlaceSigns(scene: THREE.Scene, places: RealPlace[]): PlaceSigns {
  const group = new THREE.Group();
  group.name = "real-places";
  const placeGroups: { group: THREE.Group; marker: string; index: number }[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const signFrame = new THREE.MeshStandardMaterial({ color: 0x48565c, metalness: 0.58, roughness: 0.42 });
  const signBack = new THREE.MeshStandardMaterial({ color: 0xf0eee5, metalness: 0.12, roughness: 0.68 });
  materials.push(signFrame, signBack);
  const signedPlaces = places.filter((place) => SIGNED.has(place.marker));
  const cellW = 256;
  const cellH = 64;
  const columns = 8;
  const atlasHeight = THREE.MathUtils.ceilPowerOfTwo(Math.max(cellH, Math.ceil(signedPlaces.length / columns) * cellH));
  const canvas = document.createElement("canvas");
  canvas.width = columns * cellW;
  canvas.height = atlasHeight;
  const ctx = canvas.getContext("2d");
  const signUv = new Map<string, { u0: number; u1: number; v0: number; v1: number }>();
  if (ctx) signedPlaces.forEach((place, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    const x = col * cellW;
    const y = row * cellH;
    const avenue = place.marker === "avenue";
    ctx.fillStyle = avenue ? "#1a4f8b" : "#1b2422";
    ctx.fillRect(x, y, cellW, cellH);
    ctx.strokeStyle = avenue ? "#f4f7fb" : "#e4d3b4";
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 3, y + 3, cellW - 6, cellH - 6);
    ctx.fillStyle = avenue ? "#f7fbff" : "#f6efe2";
    ctx.font = "bold 26px system-ui, sans-serif";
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
  const atlas = new THREE.CanvasTexture(canvas);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.magFilter = THREE.LinearFilter;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  const boardMaterial = new THREE.MeshBasicMaterial({ map: atlas, side: THREE.DoubleSide });
  materials.push(boardMaterial);
  for (const [index, place] of places.entries()) {
    const placeGroup = new THREE.Group();
    placeGroup.name = `place:${place.id}`;
    group.add(placeGroup);
    placeGroups.push({ group: placeGroup, marker: place.marker, index });
    addMarker(placeGroup, geometries, materials, place);
    if (!SIGNED.has(place.marker)) continue;
    const uv = signUv.get(place.id);
    if (!uv) continue;
    const width = Math.min(4.6, Math.max(2.2, [...place.name].length * 0.42));
    // A street sign should read as a piece of street furniture, not a
    // floating label plane. Build a thin enamelled box, two posts and a
    // restrained metal perimeter frame; the atlas remains shared.
    const poleGeo = new THREE.CylinderGeometry(0.045, 0.065, 2.5, 8);
    const postX = width * 0.38;
    const signYaw = Math.atan2(-place.x, -place.z);
    for (const side of [-1, 1]) {
      const pole = new THREE.Mesh(poleGeo, signFrame);
      pole.position.set(place.x + Math.cos(signYaw) * side * postX, 1.05, place.z - Math.sin(signYaw) * side * postX);
      placeGroup.add(pole);
    }
    geometries.push(poleGeo);
    const backingGeo = new THREE.BoxGeometry(width + 0.12, 0.98, 0.12);
    const backing = new THREE.Mesh(backingGeo, signBack);
    const boardY = place.marker === "park" ? 1.85 : place.marker === "metro" ? 2.55 : 2.28;
    backing.position.set(place.x, boardY, place.z);
    backing.rotation.y = signYaw;
    placeGroup.add(backing);
    geometries.push(backingGeo);
    const boardGeo = new THREE.PlaneGeometry(width - 0.08, 0.78);
    const uvs = boardGeo.getAttribute("uv");
    for (let vertex = 0; vertex < uvs.count; vertex++) {
      uvs.setXY(vertex, uvs.getX(vertex) === 0 ? uv.u0 : uv.u1, uvs.getY(vertex) === 0 ? uv.v0 : uv.v1);
    }
    uvs.needsUpdate = true;
    const board = new THREE.Mesh(boardGeo, boardMaterial);
    board.name = place.id;
    board.position.set(place.x + Math.sin(signYaw) * 0.066, boardY, place.z + Math.cos(signYaw) * 0.066);
    board.rotation.y = signYaw;
    placeGroup.add(board);
    geometries.push(boardGeo);
    const railGeo = new THREE.BoxGeometry(width + 0.14, 0.045, 0.16);
    for (const yOffset of [-0.48, 0.48]) {
      const rail = new THREE.Mesh(railGeo, signFrame);
      rail.position.set(place.x, boardY + yOffset, place.z);
      rail.rotation.y = signYaw;
      placeGroup.add(rail);
    }
    geometries.push(railGeo);
  }
  scene.add(group);
  return {
    setDensity(density): void {
      for (const place of placeGroups) {
        place.group.visible = density === "all" || (density === "few"
          ? SIGNED.has(place.marker)
          : SIGNED.has(place.marker) || place.index % 2 === 0);
      }
    },
    dispose() {
      scene.remove(group);
      for (const geometry of geometries) geometry.dispose();
      atlas.dispose();
      for (const material of materials) material.dispose();
    },
  };
}
