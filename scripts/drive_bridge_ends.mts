// python3 scripts/bridge_routes.py /tmp/routes.json
// python3 scripts/review_bridge_tunnels.py /tmp/ends.json
// standalone/node_modules/.bin/tsx scripts/drive_bridge_ends.mts /tmp/routes.json /tmp/ends.json
// Local seam check only. No extrapolated approaches, no teleport at the portal.
import { readFileSync } from 'node:fs';
import { Scene } from 'three';
import { createPhysicsWorld, createGroundTileGrid, createVehicle, DEFAULT_VEHICLE_SPEC as spec,
  STREET_GROUPS, BORE_GROUPS } from '../client/src/world2/physics';
import { createElevatedRoads, planElevatedRoads } from '../client/src/world2/render/elevatedRoads';
import { mappedPath } from '../client/src/world2/render/mappedBores';
import { tunnelChains } from '../client/src/world2/data/tunnelInventory';
import { boreContact, portalContact } from '../client/src/world2/render/roadTunnel';
import type { SliceRoad } from '../client/src/world2/cityData';
type Join={roads:string;into:boolean;x:number;z:number;id:number};
const {ways,adj}:{ways:Record<string,SliceRoad>;adj:Record<string,string[][]>}=JSON.parse(readFileSync(process.argv[2]!,'utf8'));
const ends:Join[]=JSON.parse(readFileSync(process.argv[3]!,'utf8'));
const records=new Map(tunnelChains.map(c=>[c.ids[0],c]));
type Point={x:number;z:number;y:number;w:number;s:number};
async function test(row:Join){
  const path=mappedPath(records.get(row.id)!)!;
  const chain=row.roads.split(' ').map(token=>token.split(':') as [string,string]);
  const ids=new Set(chain.flatMap(([id])=>[id,...(adj[id]?.flat()??[])]));
  const roads=Array.from(ids,id=>ways[id]!);
  const plans=planElevatedRoads(roads);
  if(process.env.TRACE)for(const p of plans){
    if(p.road.points.some(([x,z])=>Math.hypot(x-row.x,z-row.z)<.1)){
      const [x,z]=p.road.points[0]!;
      const ys=Math.hypot(x-row.x,z-row.z)<.1?p.heights:[...p.heights].reverse();
      console.error(p.road.id,p.widths[0],ys.filter((_,i)=>i%4===0).slice(0,12).map(v=>v.toFixed(2)).join(' '),ys.at(-1));
    }
  }
  const bridge:Point[]=[], tunnel:Point[]=[];
  const add=(a:Point[],x:number,z:number,y:number,w:number)=>{
    const p=a.at(-1), d=p?Math.hypot(x-p.x,z-p.z):0;
    if(!p||d>.001)a.push({x,z,y,w,s:(p?.s??0)+d});
  };
  for(const [id,dir] of chain){
    const plan=plans.find(p=>p.road.id===id);
    if(!plan)return {result:'no-profile',id};
    const points=plan.road.points;
    for(let k=0;k<points.length;k++){
      const i=dir==='1'?k:points.length-1-k;
      add(bridge,...points[i]!,plan.heights[i]!,plan.widths[i]!);
    }
  }
  const atStart=Math.hypot(path.points[0]![0]-row.x,path.points[0]![1]-row.z)<.05;
  for(let k=0;k<path.points.length;k++){
    const i=atStart===row.into?k:path.points.length-1-k;
    add(tunnel,...path.points[i]!,path.heights[i]!,path.widths?.[i]??path.width);
  }
  const [a,b]=row.into?[bridge,tunnel]:[tunnel,bridge];
  const seam=a.at(-1)!;
  if(Math.hypot(seam.x-b[0]!.x,seam.z-b[0]!.z)>.05)return {result:'shifted'};
  const step=+Math.abs(seam.y-b[0]!.y).toFixed(3);
  const begin=-Math.min(32,seam.s-1),end=Math.min(32,b.at(-1)!.s-1);
  if(begin>-10||end<10)return {result:'short',step};
  const point=(s:number)=>{
    const arr=s<0?a:b, u=s<0?s+seam.s:s;
    let lo=0,hi=arr.length-1;
    while(hi-lo>1){const i=(hi+lo)>>1;if(arr[i]!.s<u)lo=i;else hi=i;}
    const p=arr[lo]!,q=arr[hi]!,t=(u-p.s)/(q.s-p.s);
    return {x:p.x+t*(q.x-p.x),z:p.z+t*(q.z-p.z),y:p.y+t*(q.y-p.y),w:p.w+t*(q.w-p.w)};
  };
  const w=await createPhysicsWorld(),ground=createGroundTileGrid(w);
  const start=point(begin),aim=point(begin+2);
  ground.update(start);
  const runtime=createElevatedRoads(new Scene(),w,roads);
  try {
    for(let i=0;i<roads.length+4;i++)runtime.update(start.x,start.z,true);
    const shell=w.world.createCollider(w.rapier.ColliderDesc.trimesh(path.positions,path.indices,
      w.rapier.TriMeshFlags.FIX_INTERNAL_EDGES).setCollisionGroups(BORE_GROUPS).setFriction(.9));
    w.markWalkableSlope(shell);
    const yaw=Math.atan2(aim.z-start.z,aim.x-start.x);
    const car=createVehicle(w,start.x,start.z,yaw);
    car.place(start.x,start.z,yaw,start.y+.042);
    let switched=false,s=begin,stall=0,error=0;
    if(!row.into)car.setCollisionGroups(BORE_GROUPS);
    const record=(result:string)=>({result,step,switched,station:+s.toFixed(2),error:+error.toFixed(3)});
    for(let frame=0;frame<3600;frame++){
      const p=car.position(),floor=p.y-spec.height/2;
      if(frame%18===0){ground.update(p);runtime.update(p.x,p.z,true);}
      const old=s;
      let best=Infinity;
      for(let j=0;j<=10;j++){
        const t=Math.min(end,old+j*.1),q=point(t),d=Math.hypot(p.x-q.x,p.z-q.z);
        if(d<best){best=d;s=t;}
      }
      const q=point(s);
      if(process.env.TRACE && frame%120===0)console.error(row.id,frame,s,p,car.speedKmh(),best,end);
      error=Math.max(error,Math.abs(floor-q.y));
      if(error>1.1)return record('height');
      if(best>q.w/2)return record('edge');
      if(!switched){
        if(row.into && portalContact(path,p.x,p.z,floor,car.heading(),spec.width)){
          car.setCollisionGroups(BORE_GROUPS);switched=true;
        }else if(!row.into && boreContact(path,p.x,p.z).inset<.6){
          car.setCollisionGroups(STREET_GROUPS);switched=true;
        }
      }
      if(s>=end-.3)return record(switched?'pass':'no-switch');
      stall=old===s?stall+1:0;
      if(stall>105)return record('blocked');
      const look=point(Math.min(end,s+5)),delta=Math.atan2(look.z-p.z,look.x-p.x)-car.heading();
      car.drive(Math.max(-1,Math.min(1,4*Math.atan2(Math.sin(delta),Math.cos(delta)))),.60,false);
      w.step(1/60);
    }
    return record('timeout');
  }finally{runtime.dispose();w.dispose();}
}
for(const row of ends)console.log(JSON.stringify({...row,...await test(row)}));
