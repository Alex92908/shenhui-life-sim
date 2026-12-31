import chains from "./driveTunnels.json";
import delta from "./zhuhaiTunnels.json";
import type { SliceCity, SliceRoad, SliceStreetLine, SliceUndergroundFeature } from "../cityData";

export const tunnelChains = chains.concat(delta.bores.map(b => ({
  ids: [b.osmId], points: b.points, lanes: b.lanes,
})));

const replaced = new Set([...delta.retired,...delta.roads.map(r=>r.osmId),...delta.bores.map(b=>b.osmId)]);
const cells:Record<string,number[]> = delta.cells;

// Replace obsolete surface through-lanes and the previous long underground
// ways together. Do not merge the flyover or slip roads into the tunnel.
export function applyTunnelUpdate(tile:SliceCity,key:string) {
  const ids = cells[key];
  if (!ids) return;
  tile.roads = tile.roads.filter(r=>!replaced.has(r.osmId))
    .concat(delta.roads.filter(r=>ids.includes(r.osmId)) as SliceRoad[]);
  tile.underground = (tile.underground??[]).filter(f=>!replaced.has(f.osmId))
    .concat(delta.bores.filter(b=>ids.includes(b.osmId)) as unknown as SliceUndergroundFeature[]);
}

// OSM wall ways follow the edge above these openings. The street importer
// drops them to pavement height. Keep their side runs, including the open
// Kai San cutting, but clip the spans across the mapped carriageway ends.
const openings = new Map<number,{x:number;z:number;radius:number}[]>();
for (const [wall,bore,end] of [
  [1230523813,884272401,-1], [1230523813,284043284,-1],
  [915776084,288198074,-1], [915776084,160554419,0],
  [915917690,288198074,-1], [916024271,288198074,-1],
] as const) {
  const chain=tunnelChains.find(c=>c.ids[0]===bore)!;
  const [x,z]=chain.points.at(end)! as [number,number];
  if (!openings.has(wall)) openings.set(wall,[]);
  openings.get(wall)!.push({x,z,radius:chain.lanes*1.7+.5});
}

export const hasPortalOpening = (line:SliceStreetLine) => openings.has(line.osmId);

// Centreline of ways 288198079 and 915776083 in full tile 12_14.
// A wall above the ramp projects lengthwise through the outer lanes.
const cwbExit = [[24583.45,28874.68],[24598.21,28860.19],[24676.33,28783.56]] as const;
// Round the shared vertex so the two angled clips leave no wall sliver.
openings.get(916024271)!.push({x:cwbExit[1][0],z:cwbExit[1][1],radius:5.6});

export function openPortalWall(line:SliceStreetLine):SliceStreetLine {
  const ends=openings.get(line.osmId);
  if (!ends || line.runs || line.kind!=="wall") return line;
  const runs:SliceStreetLine["points"][]=[];
  let run:SliceStreetLine["points"]=[];
  for (let i=1;i<line.points.length;i++) {
    const [ax,az]=line.points[i-1]!,[bx,bz]=line.points[i]!;
    const dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz);
    if (!length) continue;
    const ux=dx/length,uz=dz/length;
    let spans:[number,number][]=[[0,length]];
    function cut(lo:number,hi:number) {
      if (hi<=lo) return;
      const next:[number,number][]=[];
      for (const [a,b] of spans) {
        if (a<lo) next.push([a,Math.min(b,lo)]);
        if (b>hi) next.push([Math.max(a,hi),b]);
      }
      spans=next;
    }
    if (line.osmId===916024271 || line.osmId===915917690) {
      for (let j=1;j<cwbExit.length;j++) {
        const [x,z]=cwbExit[j-1]!, [ex,ez]=cwbExit[j]!;
        const len=Math.hypot(ex-x,ez-z), tx=(ex-x)/len,tz=(ez-z)/len;
        // Clip in road coordinates, keeping the rest of the original wall.
        let lo=0,hi=length;
        for(const [origin,rate,min,max] of [
          [(ax-x)*tx+(az-z)*tz,ux*tx+uz*tz,0,len],
          [(ax-x)*tz-(az-z)*tx,ux*tz-uz*tx,-5.6,5.6],
        ] as const) {
          if(Math.abs(rate)<1e-9) {
            if(origin<min || origin>max) hi=-1;
            continue;
          }
          const a=(min-origin)/rate,b=(max-origin)/rate;
          lo=Math.max(lo,Math.min(a,b));
          hi=Math.min(hi,Math.max(a,b));
        }
        cut(lo,hi);
      }
    }
    for (const {x,z,radius} of ends) {
      const offset=(x-ax)*uz-(z-az)*ux;
      if(Math.abs(offset)>=radius) continue;
      const middle=(x-ax)*ux+(z-az)*uz;
      const half=Math.sqrt(radius*radius-offset*offset);
      cut(middle-half,middle+half);
    }
    for(const [a,b] of spans) {
      if(a>0 || !run.length) {
        run=[[ax+a*ux,az+a*uz]];
        runs.push(run);
      }
      run.push(b===length?[bx,bz]:[ax+b*ux,az+b*uz]);
    }
    if(spans.at(-1)?.[1]!==length) run=[];
  }
  return {...line,runs};
}
