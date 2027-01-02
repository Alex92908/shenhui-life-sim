import cover from "../data/tunnelTerrain.json";
import * as THREE from "three";
import { tunnelChains as records } from "../data/tunnelInventory";
import { roadTunnel, type Bore } from "./roadTunnel";
import type { SliceUndergroundFeature } from "../cityData";

// Only build a profile for a chain currently streamed by the city. Intermediate
// OSM way boundaries must never become extra surface entries.
const byWay = new Map<number,typeof records[number]>();
for (const chain of records) for (const id of chain.ids) byWay.set(id,chain);
export function mappedChain(f:SliceUndergroundFeature) {
  return byWay.get(f.osmId);
}
export function mappedPath(chain:typeof records[number]) {
  const terrain = (cover as Record<string,string>)[chain.ids[0]!];
  // SRTM measures the surface, not the pavement. Keep the local street
  // datum through relief or an overhead structure. Never infer a dip from
  // length alone. Existing crossing profiles are simulation clearances.
  const crossing = terrain==="underpass" || terrain==="water" || terrain==="river" || terrain==="ridge-and-river";
  return roadTunnel({parkingAisle:terrain==="parking-aisle",depthM:crossing ? undefined : 0,kind:"road_tunnel",osmId:chain.ids[0]!,name:null,id:"ug"+chain.ids[0],
    points:chain.points as [number,number][]},undefined,chain.lanes,chain.sections);
}

/** Sweep the pavement, haunches, lining, curbs, markings and LED rows along
 * exactly the same section rings as the collider. One draw per finish. */
export function buildMappedBore(path:Bore, entrance?:THREE.Group) {
  const root = new THREE.Group();
  const [ox,oz] = path.points[0]!;
  const w=path.width/2;
  const batches = new Map<string,{v:number[];uv:number[];idx:number[];mat:THREE.MeshStandardMaterial}>();
  function finish(name:string,color:number,roughness:number,lit=false) {
    const mat = new THREE.MeshStandardMaterial({color,roughness,side:THREE.DoubleSide});
    mat.name=name;
    if(lit){mat.emissive.setHex(color);mat.emissiveIntensity=3;}
    const batch={mat,v:[] as number[],uv:[] as number[],idx:[] as number[]};
    batches.set(name,batch);
    return batch;
  }
  const deck=finish("Porous asphalt",0x373a40,.93);
  const wall=finish("Glazed ivory panels",0xb5b8af,.42);
  const ceiling=finish("Roof",0x333943,.78);
  const trim=finish("Guidance ribbon",0x18788a,.48);
  const enamel=finish("Lane enamel",0xf9f1d9,.55);
  const light=finish("LED row",0xe6f6ff,.24,true);
  function strip(b:typeof deck, x:number,y:number,u:number,v:number,period=0,divider=0) {
    const length=Math.hypot(x-u,y-v);
    for(let i=0;i<path.points.length;i++) {
      const s=path.distances[i]!, j=i*12, p=path.positions;
      const span=path.widths?.[i]??path.width;
      const nx=(p[j+3]!-p[j]!)/span,nz=(p[j+5]!-p[j+2]!)/span;
      const extra=(span-path.width)*.5;
      const left=x+(divider ? -extra : Math.sign(x)*extra);
      const right=u+(divider ? -extra : Math.sign(u)*extra);
      const dx=path.points[i]![0]-ox,dz=path.points[i]![1]-oz,h=path.heights[i]!;
      const k=b.v.length/3;
      b.v.push(dx+nx*left,h+y,dz+nz*left,dx+nx*right,h+v,dz+nz*right);
      b.uv.push(s/5,0,s/5,length/5);
      if(i && (!divider || right<span/2-.6) && (!period || s%period<period*.55)) b.idx.push(k-2,k-1,k,k,k-1,k+1);
    }
  }
  strip(deck,-w,0,w,0);
  // Project into the same metre grid as the two outdoor carriageways.
  // A local origin keeps the UVs precise even in a distant city's tiles.
  const du=ox/3.2-Math.round(ox/3.2), dv=oz/3.2-Math.round(oz/3.2);
  const tint:number[]=[];
  for(let i=0;i<path.distances.length;i++){
    const s=path.distances[i]!;
    const core=THREE.MathUtils.smoothstep(Math.min(s,path.total-s),0,12);
    for(let j=2*i;j<2*i+2;j++){
      deck.uv[2*j]=deck.v[3*j]!/3.2+du;
      deck.uv[2*j+1]=deck.v[3*j+2]!/3.2+dv;
      tint.push(.39+.61*core,.47+.53*core,.59+.41*core);
    }
  }
  // Only surface-covered ways have a visible outside shell. Extending
  // this over ordinary buried tunnels would cut through surface roads.
  if ((cover as Record<string,string>)[path.spec.osmId]==="covered") {
    const precast=finish("Portal precast",0x8e9496,.86);
    const rim=w+.12*path.width/2;
    strip(precast,-rim,5.94,rim,5.94);
    for(const sign of [-1,1]){
      const edge=sign*rim;
      strip(precast,edge,-.08,edge,5.94);
      strip(precast,edge,-.08,sign*w,-.08);
    }
  }
  strip(ceiling,-w+.6,5.2,w-.6,5.2);
  for(const a of [-1,1]) {
    const x=w*a;
    strip(wall,x,0,x,4.6);
    strip(ceiling,x,4.6,x-a*.6,5.2);
    strip(trim,x-a*.012,.86,x-a*.012,1.17);
    strip(wall,x,.18,x-a*.28,.18);
    strip(wall,x-a*.28,.18,x-a*.28,0);
    strip(enamel,x-a*.42,.016,x-a*.55,.016);
    strip(light,x-a*.96,5.11,x-a*1.16,5.11,10);
  }
  const maxLanes=path.widths ? Math.max(...path.widths.map(w=>Math.round((w-1)/3.4))) : path.spec.lanes;
  for(let i=1;i<maxLanes;i++){
    const x=(i-path.spec.lanes/2)*3.4;
    strip(enamel,x-.075,.016,x+.075,.016,9,i);
  }
  // Local -Z enters the bore. The outside faces never occupy the running
  // rectangle. Reuse the same GPU buffers across every opening.
  if (entrance) {
    for (const i of [0,path.points.length-1]) {
      const [x,z] = path.points[i]!;
      const [a,b] = path.points[i === 0 ? 1 : i-1]!;
      const head = entrance.clone();
      head.name = "road-headwall";
      head.rotation.y = Math.atan2(x-a,z-b);
      head.position.set(x-ox,path.heights[i]!,z-oz);
      head.scale.x = (path.widths?.[i] ?? path.width)/7.8;
      root.add(head);
    }
  } else {
    // Frame each open ring without putting any face across the roadway.
    // Both ends reuse the same finishes. Reflectors share the lamp batch.
    const stone=finish("Portal concrete",0x909493,.82);
    const dark=finish("Portal fascia",0x3e4950,.53);
    for (const i of [0,path.points.length-1]) {
      const [x,z]=path.points[i]!;
      const [x1,z1]=path.points[i===0?1:i-1]!;
      const len=Math.hypot(x1-x,z1-z);
      const dx=(x1-x)/len, dz=(z1-z)/len;
      const panel=(mat:typeof stone,left:number,right:number,y0:number,y1:number,s0:number,s1:number)=>{
        // Flat normals per panel face, including returns visible from the sides.
        const corners = [[left,y0,s0],[right,y0,s0],[right,y1,s0],[left,y1,s0],
          [left,y0,s1],[right,y0,s1],[right,y1,s1],[left,y1,s1]];
        for (const face of [[0,1,2,3],[4,7,6,5],[0,3,7,4],[1,5,6,2],[3,2,6,7],[0,4,5,1]]) {
          const k=mat.v.length/3;
          for (const j of face) {
            const [u,v,d]=corners[j]! as [number,number,number];
            mat.v.push(x-ox+dx*d-dz*u,v,z-oz+dz*d+dx*u);
          }
          mat.uv.push(0,0,1,0,1,1,0,1);
          mat.idx.push(k,k+1,k+2,k,k+2,k+3);
        }
      };
      panel(stone,-w-.56,w+.56,5.22,5.94,-.25,3);
      panel(dark,-w-.62,w+.62,5.94,6.09,-.31,3.04);
      for (const sign of [-1,1]) {
        const edge=sign*(w+.025);
        panel(stone,Math.min(edge,edge+sign*.56),Math.max(edge,edge+sign*.56),-.1,5.2,-.25,3);
        const centre=edge+sign*.29;
        for (let h=.42;h<2.8;h+=.54) panel(light,centre-.065,centre+.065,h,h+.16,-.28,-.26);
        const vent=sign*w*.43;
        for (let h=5.39;h<5.82;h+=.105) panel(dark,vent-w*.28,vent+w*.28,h,h+.055,-.3,-.255);
      }
    }
  }
  for(const b of batches.values()) {
    const geo=new THREE.BufferGeometry();
    geo.setAttribute("position",new THREE.Float32BufferAttribute(b.v,3));
    geo.setAttribute("uv",new THREE.Float32BufferAttribute(b.uv,2));
    if (b===deck) {
      b.mat.vertexColors=true;
      geo.setAttribute("color",new THREE.Float32BufferAttribute(tint,3));
    }
    geo.setIndex(b.idx);
    geo.computeVertexNormals();
    root.add(new THREE.Mesh(geo,b.mat));
  }
  return root;
}
