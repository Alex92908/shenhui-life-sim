import { sample, approach } from "../client/tunnel-route";
// standalone/node_modules/.bin/tsx scripts/drive_tunnels.mts [shard=0] [count=1] [static] > drives.jsonl
// Constant-step production vehicle/portal physics, without a browser, traffic or GPU.
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { BORE_GROUPS, STREET_GROUPS, createPhysicsWorld, createVehicle, DEFAULT_VEHICLE_SPEC as spec,
  addBuildingColliders, addStreetLineColliders } from "../client/src/world2/physics";
import { boreContact, portalContact, roadTunnel, sharedSaiVan, type Bore } from "../client/src/world2/render/roadTunnel";
import { tunnelChains, applyTunnelUpdate } from "../client/src/world2/data/tunnelInventory";
import { mappedPath } from "../client/src/world2/render/mappedBores";
import { prepareStreetSurface, type SliceCity } from "../client/src/world2/cityData";

const cache = new Map<string,SliceCity>();
function tile(x:number,z:number) {
  const key=Math.floor(x/2000)+"_"+Math.floor(z/2000);
  if (!cache.has(key)) {
    const data=JSON.parse(gunzipSync(readFileSync("client/public/world2/cities/full/tiles/"+key+".json.gz")).toString());
    applyTunnelUpdate(data,key.replace("_",","));
    if (cache.size>=12) cache.delete(cache.keys().next().value!);
    cache.set(key,prepareStreetSurface(data));
  }
  return cache.get(key)!;
}

async function drive(path:Bore,reverse=false) {
  const w=await createPhysicsWorld();
  const sign=reverse?-1:1;
  const at=(s:number)=>reverse?path.total-s:s;
  const turn=!!process.env.TURN && !reverse;
  const from=turn?approach(path,true,tile):undefined,to=turn?approach(path,false,tile):undefined;
  const [x,z]=from?.(10)??sample(path,at(-10),0),[u,v]=to?.(10)??sample(path,at(path.total+10),0);
  const start=from?.(7)??path.points[reverse?path.points.length-1:0]!;
  const yaw=Math.atan2(start[1]-z!,start[0]-x!);
  const speed=Number(process.env.SPEED??spec.maxSpeedKmh/3.6);
  const look=Number(process.env.LOOK??5);
  const leaveLook=Number(process.env.TURN_OUT??look);
  const stats={static:process.argv[4]==="static",turn,look,leaveLook,speedKmh:Math.round(speed*3.6),result:"timeout",progress:0,maxError:0,steps:0,buildings:0,fences:0};
  try {
    w.world.createCollider(w.rapier.ColliderDesc.cuboid(Math.abs(u!-x!)/2+40,.5,Math.abs(v!-z!)/2+40)
      .setTranslation((x!+u!)/2,-.5,(z!+v!)/2));
    if(process.argv[4]==="static") {
      const seen=new Set<string>();
      for (const [a,b] of [path.points[0]!,path.points.at(-1)!]) {
        const data=tile(a,b);
        function near(id:string,pts:number[][]) {
          if(seen.has(id))return false;
          for(const [axis,value] of [a,b].entries())
            if(pts.every(p=>p[axis]!>value+22)||pts.every(p=>p[axis]!<value-22))return false;
          seen.add(id);
          return true;
        }
        stats.buildings+=addBuildingColliders(w,data.buildings.filter(r=>near(r.id,r.footprint))).length;
        stats.fences+=addStreetLineColliders(w,(data.streetLines??[]).filter(r=>near(r.id,r.points))).length;
      }
    }
    const car=createVehicle(w,x!,z!,yaw);
    let entered=false,exited=false,stall=0,index=reverse?path.points.length-2:0;
    let lastX=x!,lastZ=z!;
    for (let i=0;i<60*(path.total/Math.min(5,speed*.6)+15);i++) {
      const p=car.position();
      const q=boreContact(path,p.x,p.z,index);
      index=q.index;
      const floor=p.y-spec.height/2;
      stats.progress=+at(q.station).toFixed(2);
      stats.steps=i;
      if (!entered && portalContact(path,p.x,p.z,floor,car.heading(),spec.width)) {
        const shell=w.world.createCollider(w.rapier.ColliderDesc.trimesh(path.positions,path.indices,
          w.rapier.TriMeshFlags.FIX_INTERNAL_EDGES).setCollisionGroups(BORE_GROUPS).setFriction(.9));
        w.markWalkableSlope(shell);
        car.setCollisionGroups(BORE_GROUPS);
        entered=true;
      }
      if (!entered && stats.progress>8) {stats.result="entry";break;}
      if (entered && !exited) {
        stats.maxError=Math.max(stats.maxError,Math.abs(floor-q.height));
        if(q.distance>q.width/2+.5 || stats.maxError>1.8) {stats.result="lost";break;}
        if(q.inset<.6) {
          if(stats.progress<path.total-.61) { stats.result="reversed"; break; }
          car.setCollisionGroups(STREET_GROUPS);
          exited=true;
        }
      }
      if ((!turn && stats.progress>path.total+5) || (turn && exited && Math.hypot(p.x-u!,p.z-v!)<3 && q.distance>5)) {
        stats.result=entered && exited && Math.abs(floor)<.1 && stats.maxError<.1?"pass":"floor";
        break;
      }
      if (Math.hypot(p.x-lastX,p.z-lastZ)>.25) {lastX=p.x;lastZ=p.z;stall=0;}
      if (++stall>180) {stats.result=entered?(exited?"blocked-exit":"blocked-inside"):"blocked-entry";break;}


      const toMouth=Math.hypot(p.x-path.points[0]![0],p.z-path.points[0]![1]);

      let target=sample(path,q.station+sign*look,reverse?Math.max(0,index-12):index);
      if (turn && !entered && toMouth>look) target=path.points[0]!;
      if (turn && (exited || q.station+leaveLook>path.total))
        target=to?.(exited?10:q.station+leaveLook-path.total)??target;
      if(process.env.TRACE && i%15===0 && (q.inset<10||q.distance>1)) console.error(i,p.x.toFixed(2),p.z.toFixed(2),q.station.toFixed(1),q.distance.toFixed(1),car.heading().toFixed(2),entered,exited);
      const e=Math.atan2(target[1]!-p.z,target[0]!-p.x)-car.heading();
      car.drive(Math.max(-1,Math.min(1,4*Math.atan2(Math.sin(e),Math.cos(e)))),speed/(spec.maxSpeedKmh/3.6),false);
      w.step(1/60);
    }
    stats.maxError=+stats.maxError.toFixed(4);
    return stats;
  } finally { w.dispose(); }
}

const special=[263954726,293134835,929778930,929778933];
const shard=Number(process.argv[2]??0),count=Number(process.argv[3]??1);
for(let i=shard;i<tunnelChains.length+4;i+=count) {
  const item=tunnelChains[i],id=item?.ids[0]??special[i-tunnelChains.length]!;
  if(process.env.ONLY && !process.env.ONLY.split(",").includes(String(id))) continue;
  let path:Bore|null;
  if(item) path=mappedPath(item);
  else {
    const features=(id<900000000?tile(-1354,27631):tile(-43165,40993)).underground!;
    path=id<900000000?roadTunnel(features.find(f=>f.osmId===id)!):sharedSaiVan(features);
  }
  if(!path) throw Error(String(id));
  console.log(JSON.stringify({id,length:Math.round(path.total),...await drive(path,id===929778933)}));
}
