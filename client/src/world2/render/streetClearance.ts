import type { SliceRoad } from "../cityData";
import { isElevatedRoad, roadWidth, sidewalkWidth } from "./roads";

type Span = { x: number; z: number; dx: number; dz: number; length: number; half: number; curb: number };
const cell = (v: number) => Math.floor(v / 32);

/** Ground motor lanes only. Buildings, props and people have different clearance needs. */
export class StreetClearance {
  private cells = new Map<string, Span[]>();

  add(road: SliceRoad) {
    if (road.tunnel || road.layer || isElevatedRoad(road) ||
        !/^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|service|living_street)(_link)?$/.test(road.kind)) return;
    const half = roadWidth(road.kind, road.widthM) / 2;
    const curb = sidewalkWidth(road.kind);
    for (let i = 1; i < road.points.length; i++) {
      const [x,z] = road.points[i-1]!, [bx,bz] = road.points[i]!;
      const length = Math.hypot(bx-x,bz-z);
      if (length < 0.01) continue;
      const span = { x,z,dx:(bx-x)/length,dz:(bz-z)/length,length,half,curb };
      const pad = half + curb + 6;
      for (let cx=cell(Math.min(x,bx)-pad); cx<=cell(Math.max(x,bx)+pad); cx++) {
        for (let cz=cell(Math.min(z,bz)-pad); cz<=cell(Math.max(z,bz)+pad); cz++) {
          const key = cx+","+cz;
          const bucket = this.cells.get(key);
          if (bucket) bucket.push(span);
          else this.cells.set(key,[span]);
        }
      }
    }
  }

  nearby(x:number,z:number) {
    return this.cells.get(cell(x)+","+cell(z)) ?? [];
  }

  overlaps(x:number,z:number,radius=0, includeSidewalk=false) {
    return this.nearby(x,z).some(s => {
      const a=x-s.x, b=z-s.z;
      const d=Math.max(0,Math.min(s.length,a*s.dx+b*s.dz));
      return (a-d*s.dx)**2+(b-d*s.dz)**2 < (s.half+radius+(includeSidewalk?s.curb:0))**2;
    });
  }

  /** Use the same centreline projection as the painted crossing in roads.ts. */
  crossing(x:number,z:number) {
    let best = 12;
    let result: { x:number; z:number; a:[number,number]; b:[number,number] } | undefined;
    for (const s of this.nearby(x,z)) {
      const t=Math.max(0,Math.min(s.length,(x-s.x)*s.dx+(z-s.z)*s.dz));
      const cx=s.x+t*s.dx, cz=s.z+t*s.dz;
      const gap=Math.hypot(x-cx,z-cz);
      if (gap>=best) continue;
      best=gap;
      const offset=s.half+Math.max(0.45,s.curb/2);
      const ox=-s.dz*offset, oz=s.dx*offset;
      result={x:cx,z:cz,a:[cx+ox,cz+oz],b:[cx-ox,cz-oz]};
    }
    return result;
  }

  cutsLane(a:[number,number], b:[number,number]) {
    const steps=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0], b[1]-a[1])/1.5));
    for (let i=0;i<=steps;i++) {
      const t=i/steps;
      if (this.overlaps(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t)) return true;
    }
    return false;
  }
}
