// Bay Area Life 2.0 — renderer: procedural PBR detail maps.
//
// Real-looking surfaces without downloading texture packs: every colour
// texture the city already paints (facade tiles, asphalt, paving, ground)
// gets a matching normal map (relief: recessed windows, sills, aggregate,
// joints), a roughness/metalness map (glass is smooth and reflective,
// plaster and concrete are rough) and an ambient-occlusion map (cavities and
// window recesses darken). Height is derived from the painted image itself
// (dark = low), the classic photo-to-normal trick, plus fine noise so flat
// paint still catches grazing light. Generated once at startup, at most
// 256 px per map — a few ms in total and three extra texture samples per
// pixel on the GPU, which costs nothing measurable even on phones.
import * as THREE from "three";

export interface DetailMaps {
  normal: THREE.Texture;
  /** G = roughness, B = metalness (three.js reads those channels) */
  roughMetal: THREE.Texture;
  /** R = ambient occlusion */
  ao: THREE.Texture;
}

export interface DetailOptions {
  /** relief strength: how strongly height differences tilt the normal */
  strength?: number;
  /** extra fine noise added to the height (0 = none) */
  grain?: number;
  /** roughness of flat, mid-luminance surfaces */
  baseRoughness?: number;
  /** dark, saturated-blue pixels (glass) become smooth and slightly metallic */
  glass?: boolean;
  /** how deep cavities darken in the AO map (0..1) */
  aoDepth?: number;
  size?: number;
  seed?: number;
}

function linearTexture(canvas: HTMLCanvasElement, like?: THREE.Texture): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.NoColorSpace; // data, not colour
  t.wrapS = like?.wrapS ?? THREE.RepeatWrapping;
  t.wrapT = like?.wrapT ?? THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Build normal / roughness-metalness / AO maps from a painted colour canvas. */
export function detailMapsFromCanvas(source: HTMLCanvasElement, opts: DetailOptions = {}): DetailMaps {
  const size = opts.size ?? 256;
  const strength = opts.strength ?? 2.2;
  const grain = opts.grain ?? 0.03;
  const baseRough = opts.baseRoughness ?? 0.82;
  const aoDepth = opts.aoDepth ?? 0.55;
  const work = document.createElement("canvas");
  work.width = size; work.height = size;
  const wg = work.getContext("2d", { willReadFrequently: true })!;
  wg.drawImage(source, 0, 0, size, size);
  const src = wg.getImageData(0, 0, size, size).data;

  let seed = (opts.seed ?? 0x1234567) | 0;
  const rnd = () => { seed = (Math.imul(seed ^ (seed >>> 15), seed | 1) + 0x6d2b79f5) | 0; return ((seed ^ (seed >>> 14)) >>> 0) / 4294967296; };

  // height = luminance + fine grain; glass mask from colour
  const n = size * size;
  const h = new Float32Array(n);
  const glassMask = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = src[i * 4]! / 255, g = src[i * 4 + 1]! / 255, b = src[i * 4 + 2]! / 255;
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    h[i] = lum + (rnd() - 0.5) * grain;
    if (opts.glass) glassMask[i] = lum < 0.42 && b >= r ? 1 : 0;
  }
  const at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)]!;

  // blurred height (box 5x5, wrapping) for the cavity term of the AO
  const blur = new Float32Array(n);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let s = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) s += at(x + dx, y + dy);
    blur[y * size + x] = s / 25;
  }

  const mk = () => { const c = document.createElement("canvas"); c.width = size; c.height = size; return c; };
  const nC = mk(), rC = mk(), aC = mk();
  const nI = nC.getContext("2d")!.createImageData(size, size);
  const rI = rC.getContext("2d")!.createImageData(size, size);
  const aI = aC.getContext("2d")!.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    // Sobel gradient -> tangent-space normal (+Y up in the texture = +V)
    const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1));
    const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1));
    let nx = -dx * strength, ny = dy * strength, nz = 1;
    const len = Math.hypot(nx, ny, nz); nx /= len; ny /= len; nz /= len;
    nI.data[i * 4] = (nx * 0.5 + 0.5) * 255;
    nI.data[i * 4 + 1] = (ny * 0.5 + 0.5) * 255;
    nI.data[i * 4 + 2] = (nz * 0.5 + 0.5) * 255;
    nI.data[i * 4 + 3] = 255;
    // roughness: glass smooth, recesses a touch rougher, slight noise
    const g = glassMask[i]!;
    const cavity = Math.max(0, blur[i]! - h[i]!);
    const rough = THREE.MathUtils.clamp(baseRough + cavity * 0.6 + (rnd() - 0.5) * 0.08, 0.05, 1) * (1 - g) + 0.08 * g;
    rI.data[i * 4] = 255;
    rI.data[i * 4 + 1] = rough * 255;
    rI.data[i * 4 + 2] = g * 0.55 * 255; // metalness: glass reflects like coated glazing
    rI.data[i * 4 + 3] = 255;
    // AO: cavities (lower than their surroundings) darken
    const ao = THREE.MathUtils.clamp(1 - cavity * 6 * aoDepth, 1 - aoDepth, 1);
    aI.data[i * 4] = ao * 255; aI.data[i * 4 + 1] = ao * 255; aI.data[i * 4 + 2] = ao * 255; aI.data[i * 4 + 3] = 255;
  }
  nC.getContext("2d")!.putImageData(nI, 0, 0);
  rC.getContext("2d")!.putImageData(rI, 0, 0);
  aC.getContext("2d")!.putImageData(aI, 0, 0);
  return { normal: linearTexture(nC), roughMetal: linearTexture(rC), ao: linearTexture(aC) };
}

/** Attach detail maps to a standard material (keeps its colour map and everything else). */
export function applyDetailMaps(material: THREE.MeshStandardMaterial, maps: DetailMaps, normalScale = 1, aoIntensity = 1): void {
  material.normalMap = maps.normal;
  material.normalScale.set(normalScale, normalScale);
  material.roughnessMap = maps.roughMetal;
  material.metalnessMap = maps.roughMetal;
  material.roughness = 1; // the map carries the value
  material.metalness = 1; // the map B channel carries 0..1
  material.aoMap = maps.ao;
  material.aoMapIntensity = aoIntensity;
  material.needsUpdate = true;
}

export function disposeDetailMaps(maps: DetailMaps): void {
  maps.normal.dispose(); maps.roughMetal.dispose(); maps.ao.dispose();
}
