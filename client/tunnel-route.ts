import type { SliceCity } from "./src/world2/cityData";
import type { Bore } from "./src/world2/render/roadTunnel";

export function sample(t:Bore,s:number,j:number) {
  while(j<t.points.length-2 && t.distances[j+1]!<s) j++;
  const [x,z]=t.points[j]!,[u,v]=t.points[j+1]!;
  const f=(s-t.distances[j]!)/(t.distances[j+1]!-t.distances[j]!);
  return [x+f*(u-x),z+f*(v-z)];
}

// At a T junction a tangent extrapolation can start inside a shop or
// finish across a boundary wall. Follow a connected OSM motor road instead.
export function approach(path:Bore,entering:boolean,tile:(x:number,z:number)=>SliceCity) {
  const [x,z]=entering?path.points[0]!:path.points.at(-1)!;
  const [u,v]=sample(path,entering?-10:path.total+10,0);
  let best=-Infinity,route:[number,number][]=[];
  for(const r of tile(x,z).roads) {
    if(!/^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|living_street|service)(_link)?$/.test(r.kind)) continue;
    const j=r.points.findIndex(p=>p[0]===x && p[1]===z);
    if(j<0) continue;
    for(const direction of [-1,1]) {
      if(r.oneway && r.oneway!==direction*(entering?-1:1)) continue;
      const points=direction===1?r.points.slice(j):r.points.slice(0,j+1).reverse();
      const [a,b]=points[1]??[x,z];
      const length=Math.hypot(a-x,b-z);
      if(!length) continue;
      const score=((a-x)*(u!-x)+(b-z)*(v!-z))/length;
      if(score>best) {best=score;route=points;}
    }
  }
  return (distance:number)=>{
    for(let j=1;j<route.length;j++) {
      const [a,b]=route[j-1]!,[c,d]=route[j]!;
      const length=Math.hypot(c-a,d-b);
      if(length>0 && distance<=length)return [a+(c-a)*distance/length,b+(d-b)*distance/length];
      distance-=length;
    }
    return route.at(-1);
  };
}
