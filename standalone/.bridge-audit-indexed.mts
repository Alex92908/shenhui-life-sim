import { readFileSync, writeFileSync, appendFileSync, existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { Scene } from "three";
import { addStreetLineColliders, createPhysicsWorld, createVehicle } from "../client/src/world2/physics";
import { mergeFullCityTiles, createEmptySliceCity, type SliceCity, type SliceRoad } from "../client/src/world2/cityData";
import { clearGroundRoadGuardRails } from "../client/src/world2/citySceneSnapshot";
import { createElevatedRoads } from "../client/src/world2/render/elevatedRoads";
import { isElevatedRoad } from "../client/src/world2/render/roads";
const root="client/public/world2/cities";
const read=(path:string)=>JSON.parse(gunzipSync(readFileSync(path)).toString());
const regions=read(root+"/exploration/regions.json.gz");
const output=process.argv[2];
const selected=new Set(process.argv.slice(3));
const probeKey=(r)=>JSON.stringify([r.region,r.id,r.type,r.route,r.center]);
const saved=new Map();
const shardCount=Number(process.env.BRIDGE_SHARD_COUNT??1);
const shardIndex=Number(process.env.BRIDGE_SHARD_INDEX??0);
const belongs=(id:string)=>{
 let hash=0;
 for(const code of id) hash=(Math.imul(31,hash)+code.charCodeAt(0))>>>0;
 return hash%shardCount===shardIndex;
};
for(const source of [output, process.env.BRIDGE_RESUME_LOG].filter(Boolean) as string[])
if(existsSync(source))for(const line of readFileSync(source,"utf8").trim().split("\n")){
 if(!line)continue;
 const row=JSON.parse(line);
 saved.set(probeKey(row),row);
}
type P=[number,number];
type Probe={center:P; along:P; type:"underpass"|"seam"; route:string};
const motor=/^(motorway|trunk|primary|secondary|tertiary|unclassified|residential)(_link)?$/;
const keyOf=([x,z]:P)=>`${Math.round(x*4)},${Math.round(z*4)}`;
const load=(key:string):SliceCity|null=>{
 const p=`${root}/full/tiles/${key.replace(",","_")}.json.gz`;
 return existsSync(p)?read(p):null;
};
const loadCache=new Map<string,SliceCity|null>();
function cached(key:string){
 if(!loadCache.has(key)) loadCache.set(key,load(key));
 if(loadCache.size>80)loadCache.delete(loadCache.keys().next().value!);
 return loadCache.get(key)??null;
}
const surveyCell=128;
function roadLookup(roads:SliceRoad[]){
 const grid=new Map<string,Set<SliceRoad>>();
 for(const road of roads){
  if(!motor.test(road.kind)||road.tunnel)continue;
  for(let i=1;i<road.points.length;i++){
   const [x,z]=road.points[i-1]!,[u,v]=road.points[i]!;
   for(let gx=Math.floor(Math.min(x,u)/surveyCell);gx<=Math.floor(Math.max(x,u)/surveyCell);gx++){
    for(let gz=Math.floor(Math.min(z,v)/surveyCell);gz<=Math.floor(Math.max(z,v)/surveyCell);gz++){
     const key=`${gx},${gz}`;
     let bucket=grid.get(key);
     if(!bucket){bucket=new Set();grid.set(key,bucket);}
     bucket.add(road);
    }
   }
  }
 }
 return (bridge:SliceRoad)=>{
  const points=bridge.points;
  const keys=new Set<string>();
  for(let i=1;i<points.length;i++){
   const [x,z]=points[i-1]!,[u,v]=points[i]!;
   for(let gx=Math.floor((Math.min(x,u)-.3)/surveyCell);gx<=Math.floor((Math.max(x,u)+.3)/surveyCell);gx++){
    for(let gz=Math.floor((Math.min(z,v)-.3)/surveyCell);gz<=Math.floor((Math.max(z,v)+.3)/surveyCell);gz++) keys.add(`${gx},${gz}`);
   }
  }
  const nearby=new Set<SliceRoad>();
  for(const key of keys)for(const road of grid.get(key)??[])nearby.add(road);
  return [...nearby];
 };
}
function probes(bridge:SliceRoad,local:SliceRoad[]):Probe[]{
 const out:Probe[]=[];
 const pts=bridge.points;
 const minX=Math.min(...pts.map(p=>p[0])), maxX=Math.max(...pts.map(p=>p[0]));
 const minZ=Math.min(...pts.map(p=>p[1])), maxZ=Math.max(...pts.map(p=>p[1]));
 const ground=local.filter(r=>!isElevatedRoad(r)&&!r.tunnel&&(r.layer??0)===0&&motor.test(r.kind));
 for(const road of ground){
  for(let i=1;i<road.points.length;i++){
   const [x,z]=road.points[i-1]!, [u,v]=road.points[i]!;
   if(Math.max(x,u)<minX||Math.min(x,u)>maxX||Math.max(z,v)<minZ||Math.min(z,v)>maxZ)continue;
   const dx=u-x,dz=v-z,len=Math.hypot(dx,dz);
   if(len<1)continue;
   for(let j=1;j<pts.length;j++){
    const [a,b]=pts[j-1]!,[c,d]=pts[j]!;
    const ax=c-a,az=d-b,k=dx*az-dz*ax;
    if(Math.abs(k)<0.35*len*Math.hypot(ax,az))continue;
    const t=((a-x)*az-(b-z)*ax)/k, s=((a-x)*dz-(b-z)*dx)/k;
    if(t<0||t>1||s<=0||s>=1)continue;
    const center:P=[x+t*dx,z+t*dz];
    if(!out.some(p=>p.route===road.id&&Math.hypot(p.center[0]-center[0],p.center[1]-center[1])<5))
      out.push({center,along:[dx/len,dz/len],type:"underpass",route:road.id});
   }
  }
 }
 if(motor.test(bridge.kind))for(const end of [0,pts.length-1]){
  const p=pts[end]!,q=pts[end===0?1:end-1]!;
  const dx=q[0]-p[0],dz=q[1]-p[1],m=Math.hypot(dx,dz);
  if(m<0.1)continue;
  for(const peer of local){
   if(peer.id===bridge.id||!motor.test(peer.kind)||peer.tunnel)continue;
   const at=peer.points.findIndex(point=>keyOf(point)===keyOf(p));
   if(at<0)continue;
   if([peer.points[at-1],peer.points[at+1]].some(other=>{
    if(!other)return false;const ox=other[0]-p[0],oz=other[1]-p[1];
    return (ox*dx+oz*dz)/(Math.hypot(ox,oz)*m)<-.92;
   })) out.push({center:p,along:[dx/m,dz/m],type:"seam",route:peer.id});
  }
 }
 return out;
}
for(const [region,meta] of Object.entries(regions) as [string,{cells:string[]}][]){
 if(selected.size&&!selected.has(region))continue;
 const unique=new Set<string>();
 const totals={region,bridges:0,crossings:0,seams:0,untested:0,passed:0,blocked:0};
 for(const key of meta.cells){
  const tile=cached(key);if(!tile)continue;
  const structures=tile.roads.filter(r=>isElevatedRoad(r)&&r.points.length>=2&&belongs(r.id)&&!unique.has(r.id));
  if(!structures.length)continue;
  const [gx,gz]=key.split(",").map(Number);
  const adjacent:SliceCity[]=[];
  for(let x=gx-1;x<=gx+1;x++)for(let z=gz-1;z<=gz+1;z++){
   if(x===gx&&z===gz)continue;
   const neighbor=cached(`${x},${z}`);if(neighbor)adjacent.push(neighbor);
  }
  const city=mergeFullCityTiles(tile,adjacent);
  const roadsNearBridge=roadLookup(city.roads);
  let runtime: {w: Awaited<ReturnType<typeof createPhysicsWorld>>; elevated: ReturnType<typeof createElevatedRoads>; ground: any; car: ReturnType<typeof createVehicle>} | undefined;
  try {
  for(const bridge of structures){
   if(unique.has(bridge.id))continue;
   unique.add(bridge.id);totals.bridges++;
   const all=probes(bridge,roadsNearBridge(bridge));
   if(!all.length){totals.untested++;if(!saved.has(probeKey({region,id:bridge.id})))appendFileSync(output,JSON.stringify({region,id:bridge.id,name:bridge.name,status:"no-route"})+"\n");continue;}
   for(const probe of all){
    totals[probe.type==="seam"?"seams":"crossings"]++;
    const identity=probeKey({region,id:bridge.id,...probe});
    const previous=saved.get(identity);
    if(previous){
      totals[previous.results.every(d=>d>=3)?"passed":"blocked"]++;
      continue;
    }
    const [x,z]=probe.center;
    if (!runtime) {
      const local = clearGroundRoadGuardRails(city);
      const w = await createPhysicsWorld();
      const elevated = createElevatedRoads(new Scene(), w, local.roads);
      const ground = w.world.createCollider(w.rapier.ColliderDesc.cuboid(80,.5,80).setTranslation(x,-.5,z).setFriction(.9));
      addStreetLineColliders(w,local.streetLines??[]);
      runtime={w,elevated,ground,car:createVehicle(w,x,z,0)};
    }
    const {w,elevated,ground,car}=runtime;
    ground.setTranslation({x,y:-.5,z});
    for(let i=0;i<85;i++) elevated.update(x,z,true);
     const results=[];
     for(const sign of [1,-1]){
      const [ux,uz]=probe.along, dx=ux*sign,dz=uz*sign;
      const sx=x-dx*6,sz=z-dz*6;
      const y=probe.type==="seam"?(elevated.deckHeightAt(sx,sz)??0):0;
      car.place(sx,sz,Math.atan2(dz,dx),y);
      for(let i=0;i<145;i++){car.drive(0,0.62,false);w.step(1/60);const p=car.position();if((p.x-x)*dx+(p.z-z)*dz>3)break;}
      const p=car.position(),distance=(p.x-x)*dx+(p.z-z)*dz;
      results.push(Number(distance.toFixed(2)));
     }
     const pass=results.every(d=>d>=3);
     totals[pass?"passed":"blocked"]++;
     appendFileSync(output,JSON.stringify({region,id:bridge.id,name:bridge.name,...probe,status:pass?"pass":"blocked",results})+"\n");
   }
  }
  } finally {
    runtime?.elevated.dispose();
    runtime?.w.dispose();
  }
 }
 console.log(JSON.stringify(totals));
}
