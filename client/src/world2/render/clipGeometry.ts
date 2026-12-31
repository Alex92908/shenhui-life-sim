import * as THREE from "three";

/** Clip finished triangles, preserving the original building shape, normals and UVs.
 * Never extrude the clipped footprint: tile boundaries are not exterior walls.
 */
export function* clipGeometrySteps(
  geometry: THREE.BufferGeometry,
  rect: { minX: number; maxX: number; minZ: number; maxZ: number },
): Generator<void, THREE.BufferGeometry> {
  const { minX, maxX, minZ, maxZ } = rect;
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  if (box.min.x >= minX && box.max.x <= maxX && box.min.z >= minZ && box.max.z <= maxZ) return geometry;
  const source = geometry.index ? geometry.toNonIndexed() : geometry;
  const positions = source.attributes.position!;
  const attributes = Object.entries(source.attributes);
  const offsets: number[] = [];
  let stride = 0;
  for (const [, attribute] of attributes) { offsets.push(stride); stride += attribute.itemSize; }
  const positionOffset = offsets[attributes.findIndex(([name]) => name === "position")]!;
  const output: number[][] = attributes.map(() => []);
  const planes = [[0, minX, 1], [0, maxX, -1], [2, minZ, 1], [2, maxZ, -1]];
  for (let i = 0; i < positions.count; i += 3) {
    if (i > 0 && i % 1200 === 0) yield;
    const ax = positions.getX(i), bx = positions.getX(i + 1), cx = positions.getX(i + 2);
    const az = positions.getZ(i), bz = positions.getZ(i + 1), cz = positions.getZ(i + 2);
    const west = Math.min(ax, bx, cx), east = Math.max(ax, bx, cx);
    const north = Math.min(az, bz, cz), south = Math.max(az, bz, cz);
    if (east < minX || west > maxX || south < minZ || north > maxZ) continue;
    if (west >= minX && east <= maxX && north >= minZ && south <= maxZ) {
      for (let k = 0; k < attributes.length; k++) {
        const attr = attributes[k]![1], target = output[k]!;
        for (let n = i * attr.itemSize; n < (i + 3) * attr.itemSize; n++) target.push(attr.array[n]!);
      }
      continue;
    }
    let polygon = [0, 1, 2].map((corner) => attributes.flatMap(([, a]) =>
      Array.from({ length: a.itemSize }, (_, j) => a.array[(i + corner) * a.itemSize + j]!)));
    for (const [axis, boundary, sign] of planes) {
      const next: number[][] = [];
      for (let j = 0; j < polygon.length; j++) {
        const a = polygon[j]!, b = polygon[(j + 1) % polygon.length]!;
        const da = (a[positionOffset + axis!]! - boundary!) * sign!;
        const db = (b[positionOffset + axis!]! - boundary!) * sign!;
        if (da >= 0) next.push(a);
        if ((da >= 0) !== (db >= 0)) {
          const t = da / (da - db);
          next.push(a.map((v, k) => v + (b[k]! - v) * t));
        }
      }
      polygon = next;
      if (!polygon.length) break;
    }
    for (let j = 1; j + 1 < polygon.length; j++) {
      for (const v of [polygon[0]!, polygon[j]!, polygon[j + 1]!]) {
        attributes.forEach(([, a], k) => {
          for (let n = 0; n < a.itemSize; n++) output[k]!.push(v[offsets[k]! + n]!);
        });
      }
    }
  }
  yield;
  const result = new THREE.BufferGeometry();
  attributes.forEach(([name, a], k) => result.setAttribute(name, new THREE.Float32BufferAttribute(output[k]!, a.itemSize)));
  if (source !== geometry) source.dispose();
  return result;
}

export function clipGeometry(geometry: THREE.BufferGeometry, rect: { minX: number; maxX: number; minZ: number; maxZ: number }): THREE.BufferGeometry {
  const gen = clipGeometrySteps(geometry, rect);
  let res = gen.next();
  while (!res.done) res = gen.next();
  return res.value;
}
