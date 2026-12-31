import * as THREE from "three";

type Ring = [number, number][];

export function ringContains(ring: readonly [number, number][], x: number, z: number) {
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

function isCellClipEdge(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cellBounds?: readonly [number, number, number, number],
): boolean {
  if (!cellBounds) return false;
  const [x0, z0, x1, z1] = cellBounds;
  return (
    (Math.abs(ax - x0) < 0.6 && Math.abs(bx - x0) < 0.6) ||
    (Math.abs(ax - x1) < 0.6 && Math.abs(bx - x1) < 0.6) ||
    (Math.abs(az - z0) < 0.6 && Math.abs(bz - z0) < 0.6) ||
    (Math.abs(az - z1) < 0.6 && Math.abs(bz - z1) < 0.6)
  );
}

/**
 * Physical sandy beach / coastal foreshore embankment band straddling the mapped GBA coastline
 * so land-to-ocean boundaries feature warm golden foreshore sand & wet tidal edge instead of a sharp flat cut.
 */
export function buildCoastalForeshoreBand(
  outer: Ring,
  holes: Ring[],
  y: number,
  origin: [number, number] = [0, 0],
  cellBounds?: readonly [number, number, number, number],
  natural?: ReadonlyMap<Ring, Map<number, string>>,
): THREE.BufferGeometry | null {
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const drySand = [0.87, 0.80, 0.65] as const;
  const wetSand = [0.58, 0.54, 0.45] as const;

  for (const ring of [outer, ...holes]) {
    let winding = 0;
    for (let i = 1; i < ring.length; i++) {
      const [ax, az] = ring[i - 1]!, [bx, bz] = ring[i]!;
      winding += ax * bz - bx * az;
    }
    const waterSide = Math.sign(winding) * (ring === outer ? 1 : -1);
    for (let i = 1; i < ring.length; i++) {
      const [ax, az] = ring[i - 1]!, [bx, bz] = ring[i]!;
      if (isCellClipEdge(ax, az, bx, bz, cellBounds)) continue;
      const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz);
      if (length < 0.8) continue;
      // Outward normal toward land (-waterSide)
      const landNx = (dz / length) * waterSide;
      const landNz = (-dx / length) * waterSide;
      const kind = natural?.get(ring)?.get(i);
      const vegetated = kind === "vegetation";
      const landW = kind === "sand" ? 4.8 : vegetated ? 1.8 : 1.2;
      const seaW = 1.4;
      const axL = ax - origin[0], azL = az - origin[1];
      const bxL = bx - origin[0], bzL = bz - origin[1];
      const pLandA: [number, number, number] = [axL + landNx * landW, y + 0.004, azL + landNz * landW];
      const pLandB: [number, number, number] = [bxL + landNx * landW, y + 0.004, bzL + landNz * landW];
      const pWetA: [number, number, number] = [axL - landNx * seaW, y - 0.003, azL - landNz * seaW];
      const pWetB: [number, number, number] = [bxL - landNx * seaW, y - 0.003, bzL - landNz * seaW];
      positions.push(...pLandA, ...pWetA, ...pLandB, ...pLandB, ...pWetA, ...pWetB);
      for (const p of [pLandA, pWetA, pLandB, pLandB, pWetA, pWetB]) {
        uvs.push(p[0] / 4.5, p[2] / 4.5);
      }
      const dry = vegetated ? [0.36,0.43,0.26] : drySand;
      const wet = vegetated ? [0.23,0.26,0.19] : wetSand;
      colors.push(...dry, ...wet, ...dry, ...dry, ...wet, ...wet);
    }
  }
  if (!positions.length) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Engineered 3D Coastal Seawall, Sloped Armor-Stone Flood Levee & Waterfront Promenade Balustrade ("海堤与防浪堤坝"):
 *   1) Sloped granite armor-stone revetment face rising from -0.85m underwater up to +0.58m seawall crest
 *   2) Solid 1.35m-wide 3D granite wave-deflector coping crown + smooth landward flood-levee berm (+0.58m -> +0.02m)
 *   3) 3D stone/steel waterfront guardrail posts & dual horizontal rails (+0.58m..+1.42m) with periodic pier/beach openings
 */
export function buildCoastalSeawallLevee(
  outer: Ring,
  holes: Ring[],
  origin: [number, number] = [0, 0],
  cellBounds?: readonly [number, number, number, number],
  crossings?: readonly { ax:number; az:number; dx:number; dz:number; radius:number }[],
  natural?: ReadonlyMap<Ring, Map<number, string>>,
  addFloor?: (strip: number[]) => void,
): THREE.BufferGeometry | null {
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];

  const pushQuad = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
    colBottom: readonly [number, number, number],
    colTop: readonly [number, number, number],
    tileM = 3.2,
  ) => {
    positions.push(...a, ...b, ...c, ...c, ...b, ...d);
    for (const p of [a, b, c, c, b, d]) uvs.push(p[0] / tileM, (p[2] + p[1] * 1.4) / tileM);
    colors.push(...colBottom, ...colBottom, ...colTop, ...colTop, ...colBottom, ...colTop);
  };

  // Continuous 3-face rail extrusion (front, back, top — zero hidden internal end-cap triangles!)
  const pushRailSpan = (
    ax0: number,
    az0: number,
    bx0: number,
    bz0: number,
    y0: number,
    y1: number,
    nx: number,
    nz: number,
    halfAcross: number,
    col: readonly [number, number, number],
  ) => {
    const aSea: [number, number] = [ax0 - nx * halfAcross, az0 - nz * halfAcross];
    const bSea: [number, number] = [bx0 - nx * halfAcross, bz0 - nz * halfAcross];
    const aLand: [number, number] = [ax0 + nx * halfAcross, az0 + nz * halfAcross];
    const bLand: [number, number] = [bx0 + nx * halfAcross, bz0 + nz * halfAcross];
    pushQuad([aSea[0], y0, aSea[1]], [bSea[0], y0, bSea[1]], [aSea[0], y1, aSea[1]], [bSea[0], y1, bSea[1]], col, col, 1.8);
    pushQuad([bLand[0], y0, bLand[1]], [aLand[0], y0, aLand[1]], [bLand[0], y1, bLand[1]], [aLand[0], y1, aLand[1]], col, col, 1.8);
    pushQuad([aSea[0], y1, aSea[1]], [bSea[0], y1, bSea[1]], [aLand[0], y1, aLand[1]], [bLand[0], y1, bLand[1]], col, col, 1.8);
  };

  const pushPost = (
    cx: number,
    y0: number,
    y1: number,
    cz: number,
    tx: number,
    tz: number,
    nx: number,
    nz: number,
    halfW: number,
    col: readonly [number, number, number],
  ) => {
    const c00: [number, number] = [cx - tx * halfW - nx * halfW, cz - tz * halfW - nz * halfW];
    const c10: [number, number] = [cx + tx * halfW - nx * halfW, cz + tz * halfW - nz * halfW];
    const c11: [number, number] = [cx + tx * halfW + nx * halfW, cz + tz * halfW + nz * halfW];
    const c01: [number, number] = [cx - tx * halfW + nx * halfW, cz - tz * halfW + nz * halfW];
    pushQuad([c00[0], y0, c00[1]], [c10[0], y0, c10[1]], [c00[0], y1, c00[1]], [c10[0], y1, c10[1]], col, col, 1.6);
    pushQuad([c10[0], y0, c10[1]], [c11[0], y0, c11[1]], [c10[0], y1, c10[1]], [c11[0], y1, c11[1]], col, col, 1.6);
    pushQuad([c11[0], y0, c11[1]], [c01[0], y0, c01[1]], [c11[0], y1, c11[1]], [c01[0], y1, c01[1]], col, col, 1.6);
    pushQuad([c01[0], y0, c01[1]], [c00[0], y0, c00[1]], [c01[0], y1, c01[1]], [c00[0], y1, c00[1]], col, col, 1.6);
    pushQuad([c00[0], y1, c00[1]], [c10[0], y1, c10[1]], [c01[0], y1, c01[1]], [c11[0], y1, c11[1]], col, col, 1.6);
  };

  const wetBaseCol = [0.28, 0.31, 0.34] as const;
  const revetTopCol = [0.66, 0.68, 0.70] as const;
  const crownCol = [0.78, 0.80, 0.82] as const;
  const bermFootCol = [0.62, 0.64, 0.62] as const;
  const postCol = [0.72, 0.74, 0.77] as const;
  const railCol = [0.34, 0.38, 0.43] as const;

  let runDist = 0;
  let nextPostAt = 0;
  for (const ring of [outer, ...holes]) {
    let winding = 0;
    for (let i = 1; i < ring.length; i++) {
      const [ax, az] = ring[i - 1]!, [bx, bz] = ring[i]!;
      winding += ax * bz - bx * az;
    }
    const waterSide = Math.sign(winding) * (ring === outer ? 1 : -1);
    for (let i = 1; i < ring.length; i++) {
      const [ax, az] = ring[i - 1]!, [bx, bz] = ring[i]!;
      if (isCellClipEdge(ax, az, bx, bz, cellBounds)) continue;
      const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz);
      if (length < 1.0 || natural?.get(ring)?.has(i)) continue;
      const tx = dx / length, tz = dz / length;
      const landNx = tz * waterSide;
      const landNz = -tx * waterSide;

      // Split only shoreline spans near a crossing; remove the berm, posts
      // and rails together where the bridge meets the road.
      const nearby = crossings?.filter(s =>
        Math.max(ax,bx)+s.radius >= Math.min(s.ax,s.ax+s.dx) && Math.min(ax,bx)-s.radius <= Math.max(s.ax,s.ax+s.dx) &&
        Math.max(az,bz)+s.radius >= Math.min(s.az,s.az+s.dz) && Math.min(az,bz)-s.radius <= Math.max(s.az,s.az+s.dz));
      const pieces = Math.max(1, Math.ceil(length / (nearby?.length ? 1 : 6)));
      const step = length/pieces;
      for (let piece=0;piece<pieces;piece++) {
        const length = step, dx = tx*step, dz = tz*step;
        const axL = ax + piece*dx - origin[0], azL = az + piece*dz - origin[1];
        const bxL = axL + dx, bzL = azL + dz;
        if (nearby?.some(s => {
          const x=ax+(piece+0.5)*dx-s.ax, z=az+(piece+0.5)*dz-s.az;
          const t=Math.max(0,Math.min(1,(x*s.dx+z*s.dz)/(s.dx*s.dx+s.dz*s.dz || 1)));
          return (x-t*s.dx)**2+(z-t*s.dz)**2 <= s.radius**2;
        })) {
          runDist += length;
          nextPostAt = runDist;
          continue;
        }

        // Cross-section offsets along landNx/landNz (negative = seaward, positive = landward):
        //   seaToe (-1.55m, y=-0.85m) -> splashLip (-0.12m, y=+0.58m) -> crownBack (+1.22m, y=+0.58m) -> landToe (+3.45m, y=+0.02m)
        const ptAt = (bx0: number, bz0: number, off: number, py: number): [number, number, number] => [
          bx0 + landNx * off, py, bz0 + landNz * off,
        ];
        // 1) Sloped seaward granite armor-stone revetment (faces sea & sky)
        pushQuad(
          ptAt(axL, azL, -1.55, -0.85), ptAt(bxL, bzL, -1.55, -0.85),
          ptAt(axL, azL, -0.12, 0.58), ptAt(bxL, bzL, -0.12, 0.58),
          wetBaseCol, revetTopCol, 2.8,
        );
        // Share the actual clipped coping and landward ramp with physics.
        const stripStart = positions.length;
        // 2) Raised 1.34m granite seawall crest promenade coping slab
        pushQuad(
          ptAt(axL, azL, -0.12, 0.58), ptAt(bxL, bzL, -0.12, 0.58),
          ptAt(axL, azL, 1.22, 0.58), ptAt(bxL, bzL, 1.22, 0.58),
          crownCol, crownCol, 2.4,
        );
        // 3) Sloped landward flood-levee embankment back-berm
        pushQuad(
          ptAt(bxL, bzL, 3.45, 0.02), ptAt(axL, azL, 3.45, 0.02),
          ptAt(bxL, bzL, 1.22, 0.58), ptAt(axL, azL, 1.22, 0.58),
          bermFootCol, crownCol, 2.8,
        );

        if (addFloor) {
          const strip: number[] = [];
          for (const vertex of [0,1,2,5,7,6]) {
            const k = stripStart + 3*vertex;
            strip.push(positions[k]! + origin[0], positions[k+1]!, positions[k+2]! + origin[1]);
          }
          addFloor(strip);
        }
        // 4) 3D Waterfront balustrade posts & dual safety rails along seawall crest (leaving 6m stair/beach openings every 42m)
        const isAccessGap = ((runDist + length / 2) % 42) >= 36;
        if (!isAccessGap) {
          const rAx = axL + landNx * 0.16, rAz = azL + landNz * 0.16;
          const rBx = bxL + landNx * 0.16, rBz = bzL + landNz * 0.16;
          pushRailSpan(rAx, rAz, rBx, rBz, 1.30, 1.38, landNx, landNz, 0.055, railCol);
          pushRailSpan(rAx, rAz, rBx, rBz, 0.94, 1.00, landNx, landNz, 0.04, railCol);
          while (nextPostAt <= runDist + length) {
            const f = THREE.MathUtils.clamp((nextPostAt - runDist) / length, 0, 1);
            pushPost(rAx + dx * f, 0.56, 1.44, rAz + dz * f, tx, tz, landNx, landNz, 0.10, postCol);
            nextPostAt += 4.8;
          }
        } else if (nextPostAt < runDist + length) {
          nextPostAt = runDist + length;
        }
        runDist += length;
      }
    }
  }
  if (!positions.length) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * 3D Battered Ashlar Stone River Embankment & Flood-Control Levee ("城市河道石砌驳岸与防洪河堤"):
 * Builds a raised 3D stone quay wall (-0.36m..+0.44m), 1.1m granite coping crest, sloped outer levee berm,
 * and low stone riverside bollards along both banks of a river/canal span.
 */
export function buildRiverLevee3D(points: Ring, riverWidth: number): THREE.BufferGeometry | null {
  if (points.length < 2) return null;
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const halfW = riverWidth * 0.5;

  const pushQuad = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
    colB: readonly [number, number, number],
    colT: readonly [number, number, number],
  ) => {
    positions.push(...a, ...b, ...c, ...c, ...b, ...d);
    for (const p of [a, b, c, c, b, d]) uvs.push(p[0] / 2.6, (p[2] + p[1] * 1.3) / 2.6);
    colors.push(...colB, ...colB, ...colT, ...colT, ...colB, ...colT);
  };

  const mossBase = [0.32, 0.36, 0.33] as const;
  const stoneWall = [0.68, 0.69, 0.68] as const;
  const copingCol = [0.80, 0.81, 0.80] as const;
  const outerBerm = [0.52, 0.58, 0.49] as const;

  for (const side of [1, -1] as const) {
    for (let i = 1; i < points.length; i++) {
      const [ax, az] = points[i - 1]!, [bx, bz] = points[i]!;
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
      if (len < 0.6) continue;
      const nx = (-dz / len) * side;
      const nz = (dx / len) * side;
      const pt = (x0: number, z0: number, off: number, y: number): [number, number, number] => [
        x0 + nx * off, y, z0 + nz * off,
      ];
      const aToe = pt(ax, az, halfW - 0.12, -0.36);
      const bToe = pt(bx, bz, halfW - 0.12, -0.36);
      const aLip = pt(ax, az, halfW + 0.28, 0.44);
      const bLip = pt(bx, bz, halfW + 0.28, 0.44);
      const aBack = pt(ax, az, halfW + 1.38, 0.44);
      const bBack = pt(bx, bz, halfW + 1.38, 0.44);
      const aOuter = pt(ax, az, halfW + 2.95, 0.015);
      const bOuter = pt(bx, bz, halfW + 2.95, 0.015);
      if (side === 1) {
        pushQuad(aToe, bToe, aLip, bLip, mossBase, stoneWall);
        pushQuad(aLip, bLip, aBack, bBack, copingCol, copingCol);
        pushQuad(bOuter, aOuter, bBack, aBack, outerBerm, copingCol);
      } else {
        pushQuad(bToe, aToe, bLip, aLip, mossBase, stoneWall);
        pushQuad(bLip, aLip, bBack, aBack, copingCol, copingCol);
        pushQuad(aOuter, bOuter, aBack, bBack, outerBerm, copingCol);
      }
    }
  }
  if (!positions.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}
