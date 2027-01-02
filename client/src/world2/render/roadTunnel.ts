import type { SliceUndergroundFeature } from "../cityData";

// OSM guangdong-261202. These restrictions describe the source data, not a
// public routing permission. The Sai Van lower carriageways lack lane counts.
export const bridgePortals = [
  { osmId: 263954726, lanes: 4, access: "permit", approach: "r704635460", entry: true, bridge: "r263954725" },
  { osmId: 293134835, lanes: 3, access: "permit", approach: "r293134829", entry: false, bridge: "r704635443" },
  { osmId: 929778930, lanes: 1, access: "private", approach: "r1104000414", entry: false, bridge: "r404512917" },
  { osmId: 929778933, lanes: 1, access: "private", approach: "r1104000415", entry: true, bridge: "r404563703" },
] as const;

// Rounded bends in sparsely sampled parking aisles. Arc endpoints lie
// on the original tangents, and the arc stays within the mapped strip.
// Do not invent a turnaround when the two offsets would fold over.
function aisleBends(line: [number,number][], width:number) {
  const out: [number,number][]=[line[0]!];
  const half=width/2;
  for(let i=1;i<line.length-1;i++){
    const [x,z]=line[i]!,[a,b]=line[i-1]!,[c,d]=line[i+1]!;
    const before=Math.hypot(x-a,z-b),after=Math.hypot(c-x,d-z);
    const heading=Math.atan2(z-b,x-a);
    const delta=Math.atan2(d-z,c-x)-heading;
    const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
    const angle=Math.abs(turn);
    if(angle<Math.PI/5 || angle>Math.PI*.6) { out.push(line[i]!); continue; }
    const scale=Math.tan(angle/2);
    const radius=Math.min(half*2.5,Math.min(before,after)*.48/scale,
      (half-.6)/(1-Math.cos(angle/2)));
    if(radius<=half+.15) { out.push(line[i]!); continue; }
    const r=Math.sign(turn)*radius;
    const cx=x-radius*scale*Math.cos(heading)-r*Math.sin(heading);
    const cz=z-radius*scale*Math.sin(heading)+r*Math.cos(heading);
    const count=Math.ceil(angle*radius/1.25);
    for(let k=0;k<=count;k++){
      const t=heading+turn*k/count;
      out.push([cx+r*Math.sin(t),cz-r*Math.cos(t)]);
    }
  }
  out.push(line.at(-1)!);
  return out;
}

/** Shared cutaway and test track geometry. Depth, clearance and lane widths
 * are design estimates. The first and last eight metres meet the city datum. */
export function roadTunnel(feature: SliceUndergroundFeature, sharedWidth?: number, mappedLanes?: number, sections?: number[][]) {
  const spec = bridgePortals.find(t => t.osmId === feature.osmId) ??
    (mappedLanes ? {osmId:feature.osmId, lanes:mappedLanes, access:"mapped", entry:false, approach:"", bridge:""} : null);
  const line = feature.points;
  if (!spec || feature.kind !== "road_tunnel" || !line || line.length < 2) return null;
  const width = sharedWidth ?? spec.lanes * 3.4 + 1;
  const path = feature.parkingAisle ? aisleBends(line,width) : line;
  const points: [number, number][] = [path[0]!];
  const distances = [0];
  const changes: {s:number;before:number;after:number}[]=[];
  let lanes=spec.lanes;
  for (let i = 1; i < path.length; i++) {
    const [x,z] = path[i-1]!, [bx,bz] = path[i]!;
    const length = Math.hypot(bx-x,bz-z);
    const section=sections?.find(([j])=>j===i-1);
    if (section && section[1]!==lanes) {
      changes.push({s:distances.at(-1)!,before:lanes,after:section[1]!});
      lanes=section[1]!;
    }
    const count = Math.ceil(length/4);
    const start = distances.at(-1)!;
    for (let j=1; j<=count; j++) {
      const t = j/count;
      points.push([x+(bx-x)*t,z+(bz-z)*t]);
      distances.push(start+t*length);
    }
  }
  const total = distances.at(-1)!;
  // Two 8 m level landings plus at least 16 m for the transition.
  // The mapped Jinshan Bridge underpass is 32.7 m from portal to portal.
  if (total < (mappedLanes ? 32 : 40)) return null;
  const ramp = Math.min(185,total/2-8);
  const depth = Math.min(feature.depthM ?? 7,ramp * 0.048);
  const heights = distances.map(s => {
    const u = Math.max(0, Math.min(1,(Math.min(s,total-s)-8)/ramp));
    return -depth*u*u*(3-2*u);
  });
  // Lane change stations are OSM vertices. Blend the width between
  // rings near a merge to avoid a perpendicular collision face.
  const widths = changes.length ? distances.map(s=>{
    let w=width;
    for(const change of changes) {
      const f=Math.max(0,Math.min(1,(s-change.s+18)/36));
      w+=(change.after-change.before)*3.4*f*f*(3-2*f);
    }
    return w;
  }) : undefined;
  const positions: number[] = [], indices: number[] = [];
  for (let i=0; i<points.length; i++) {
    const [x,z] = points[i]!;
    const [ax,az] = points[Math.max(0,i-1)]!;
    const [bx,bz] = points[Math.min(points.length-1,i+1)]!;
    const scale = (widths?.[i] ?? width) / (2*Math.hypot(bx-ax,bz-az));
    const nx = (az-bz)*scale, nz = (bx-ax)*scale;
    const y = heights[i]!;
    positions.push(x-nx,y,z-nz,x+nx,y,z+nz,x-nx,y+5.2,z-nz,x+nx,y+5.2,z+nz);
    if (!i) continue;
    const a = (i-1)*4;
    // Shared section corners close all four faces. Leave only the end rings open.
    indices.push(a,a+1,a+4,a+4,a+1,a+5, a,a+4,a+2,a+2,a+4,a+6, a+1,a+3,a+5,a+5,a+3,a+7,
      a+2,a+6,a+3,a+3,a+6,a+7);
  }
  return {spec,points,heights,distances,width,widths,total,positions:new Float32Array(positions),indices:new Uint32Array(indices)};
}

export type Bore = NonNullable<ReturnType<typeof roadTunnel>>;

/** Keep longitudinal overrun separate from side clearance at the open ends. */
export function boreContact(t: Bore, x: number, z: number, near?: number) {
  let best = Infinity, index = 0, station = 0, height = 0, heading = 0;
  const end = t.points.length - 1;
  for (let i = near === undefined ? 0 : Math.max(0, near - 4);
       i < (near === undefined ? end : Math.min(end, near + 5)); i++) {
    const [ax,az] = t.points[i]!, [bx,bz] = t.points[i+1]!;
    const dx = bx-ax, dz = bz-az;
    const u = ((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz);
    const k = Math.min(1,Math.max(0,u));
    const d2 = (x-ax-k*dx)**2 + (z-az-k*dz)**2;
    if (d2 >= best) continue;
    best = d2;
    index = i;
    const f = (i===0 && u<0) || (i===end-1 && u>1) ? u : k;
    station = t.distances[i]! + f*(t.distances[i+1]!-t.distances[i]!);
    height = t.heights[i]! + k*(t.heights[i+1]!-t.heights[i]!);
    heading = Math.atan2(dz,dx);
  }
  const width = t.widths?.[index] ?? t.width;
  return { index, height, heading, width, station, distance: Math.sqrt(best), inset: Math.min(station,t.total-station) };
}

export function portalContact(t: Bore, x: number, z: number, floor: number, angle: number, width: number) {
  if (Math.abs(floor) > 0.85) return null;
  const a = t.points[0]!, b = t.points.at(-1)!;
  if ((x-a[0])**2+(z-a[1])**2 > 144 && (x-b[0])**2+(z-b[1])**2 > 144) return null;
  const p = boreContact(t,x,z);
  return p.inset >= 2 && p.inset <= 8 && p.distance + width/2 < t.width/2 &&
    Math.abs(Math.cos(angle-p.heading)) > 0.7 ? p : null;
}

// The two Sai Van lines describe opposite directions through one approach.
// Parameterise by distance because their vertex counts and spacing differ.
export function sharedSaiVan(features: readonly SliceUndergroundFeature[]) {
  const ways = [929778930,929778933].map(id => features.find(f=>f.osmId===id));
  if (!ways[0] || !ways[1]) return null;
  const a = roadTunnel(ways[0]), b = roadTunnel(ways[1]);
  if (!a || !b) return null;
  function sample(t:Bore, u:number) {
    const s = u*t.total;
    const j = Math.max(1,t.distances.findIndex(d=>d>=s));
    const f = (s-t.distances[j-1]!)/(t.distances[j]!-t.distances[j-1]!);
    const [x,z] = t.points[j-1]!, [bx,bz] = t.points[j]!;
    return [x+(bx-x)*f,z+(bz-z)*f] as const;
  }
  const count = Math.ceil(Math.max(a.total,b.total)/4);
  const points: [number,number][] = [];
  for (let i=0;i<=count;i++) {
    const [x,z] = sample(a,i/count), [bx,bz] = sample(b,1-i/count);
    points.push([(x+bx)*.5,(z+bz)*.5]);
  }
  return roadTunnel({...ways[0],points}, 9.2);
}
