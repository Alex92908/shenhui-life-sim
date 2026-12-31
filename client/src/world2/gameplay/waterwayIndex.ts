import type { SliceCity, SliceGreenArea, SliceWaterway } from "../cityData";
import { ringContains } from "../render/shoreGeometry";

const cell = (n: number) => Math.floor(n / 128);
const key = (i: number, j: number) => i * 65536 + j;
interface Segment {
  x: number; z: number; dx: number; dz: number; length2: number;
  radius: number; deepRadius: number;
}

// Reuse the centreline tests for police probes, wheel probes and recovery.
// Rebuild only when streaming replaces the underlying map arrays.
export function createWaterwayQuery() {
  let lines: SliceWaterway[] | undefined, areas: SliceGreenArea[] | undefined;
  const channels = new Map<number, Segment[]>();
  const lakes = new Map<number, SliceGreenArea[]>();
  function insert<T>(bins: Map<number,T[]>, item: T, x0: number, z0: number, x1: number, z1: number) {
    for (let i = cell(x0); i <= cell(x1); i++) for (let j = cell(z0); j <= cell(z1); j++) {
      const k = key(i,j), list = bins.get(k);
      if (list) list.push(item);
      else bins.set(k,[item]);
    }
  }
  return (city: SliceCity, x: number, z: number, deep = false) => {
    if (lines !== city.waterways) {
      lines = city.waterways;
      channels.clear();
      for (const line of lines ?? []) {
        const radius = Math.max(2.6, (line.widthM ?? 6) * 0.5);
        const deepRadius = /^(river|canal|tidal_channel)$/.test(line.kind) && (line.widthM ?? 10) >= 18
          ? line.widthM! * 0.45 : 0;
        for (let i = 1; i < line.points.length; i++) {
          const [ax,az] = line.points[i-1]!, [bx,bz] = line.points[i]!;
          const dx = bx-ax, dz = bz-az;
          insert(channels, { x: ax, z: az, dx, dz, length2: dx*dx+dz*dz, radius, deepRadius },
            Math.min(ax,bx)-radius, Math.min(az,bz)-radius, Math.max(ax,bx)+radius, Math.max(az,bz)+radius);
        }
      }
    }
    const k = key(cell(x),cell(z));
    const nearby = channels.get(k);
    if (nearby) for (const s of nearby) {
      const r = deep ? s.deepRadius : s.radius;
      if (!r) continue;
      const u = x-s.x, v = z-s.z;
      const t = s.length2 > 1e-6 ? Math.max(0, Math.min(1, (u*s.dx+v*s.dz)/s.length2)) : 0;
      if ((u-t*s.dx)**2 + (v-t*s.dz)**2 <= r*r) return true;
    }
    if (!deep) return false;
    if (areas !== city.greenAreas) {
      areas = city.greenAreas;
      lakes.clear();
      for (const area of areas ?? []) {
        if (!/^(water|aquaculture)$/.test(area.kind)) continue;
        let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
        for (const [px,pz] of area.footprint) {
          x0 = Math.min(x0,px); z0 = Math.min(z0,pz);
          x1 = Math.max(x1,px); z1 = Math.max(z1,pz);
        }
        if (Math.min(x1-x0,z1-z0) >= 36 && (x1-x0)*(z1-z0) >= 5000) insert(lakes,area,x0,z0,x1,z1);
      }
    }
    return lakes.get(k)?.some(a => ringContains(a.footprint,x,z) && !a.holes?.some(h => ringContains(h,x,z))) ?? false;
  };
}
