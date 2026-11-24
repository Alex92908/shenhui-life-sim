import * as THREE from "three";

type Ring = [number, number][];

export function ringContains(ring: Ring, x: number, z: number) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j]!, [bx, bz] = ring[i]!;
    if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) inside = !inside;
  }
  return inside;
}

export function ringDistance(ring: Ring, x: number, z: number, closed = true) {
  let best = Infinity;
  for (let i = closed ? 0 : 1, j = closed ? ring.length - 1 : 0; i < ring.length; j = i++) {
    const [ax, az] = ring[j]!, [bx, bz] = ring[i]!;
    const dx = bx - ax, dz = bz - az;
    const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    best = Math.min(best, (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2);
  }
  return Math.sqrt(best);
}

/** A short shallow band on the water side of the mapped lake and island
 * shores. Clip the strip through narrow inlets instead of spilling over land. */
export function buildLakeShelf(outer: Ring, holes: Ring[], y: number) {
  const positions: number[] = [];
  const inWater = (x: number, z: number) => ringContains(outer, x, z) && !holes.some((hole) => ringContains(hole, x, z));
  for (const ring of [outer, ...holes]) {
    let winding = 0;
    for (let i = 1; i < ring.length; i++) {
      const [ax, az] = ring[i - 1]!, [bx, bz] = ring[i]!;
      winding += ax * bz - bx * az;
    }
    const side = Math.sign(winding) * (ring === outer ? 1 : -1);
    for (let i = 1; i < ring.length; i++) {
      const [ax, az] = ring[i - 1]!, [bx, bz] = ring[i]!;
      const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz);
      if (length < 0.25) continue;
      const nx = -dz / length * side, nz = dx / length * side;
      const width = Math.min(3.1, length * 0.7);
      for (let j = 0, count = Math.ceil(length / 12); j < count; j++) {
        const q = j / count, r = (j + 1) / count;
        const lx = ax + dx * q, lz = az + dz * q, rx = ax + dx * r, rz = az + dz * r;
        const check = (d: number) => inWater((lx + rx) / 2 + nx * d, (lz + rz) / 2 + nz * d)
          && inWater(lx + (rx - lx) * 0.2 + nx * d, lz + (rz - lz) * 0.2 + nz * d)
          && inWater(lx + (rx - lx) * 0.8 + nx * d, lz + (rz - lz) * 0.8 + nz * d);
        const offset = check(width) ? width : width / 3;
        if (!check(offset)) continue;
        const a = [lx, y, lz], b = [rx, y, rz], c = [lx + nx * offset, y, lz + nz * offset], d = [rx + nx * offset, y, rz + nz * offset];
        positions.push(...a, ...c, ...b, ...b, ...c, ...d);
      }
    }
  }
  if (!positions.length) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}
