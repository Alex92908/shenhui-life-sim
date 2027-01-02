// Development-only browser test. Real WebGL tunnel scenes, default car and
// physics. Simulated time runs independently of the display refresh rate.
import * as T from 'three';
import { sample, approach } from './tunnel-route';
import { BORE_GROUPS, createPhysicsWorld, createVehicle, addBuildingColliders, addStreetLineColliders, DEFAULT_VEHICLE_SPEC as spec } from './src/world2/physics';
import { prepareStreetSurface } from './src/world2/cityData';
import { tunnelChains, applyTunnelUpdate } from './src/world2/data/tunnelInventory';
import { mappedPath } from './src/world2/render/mappedBores';
import { roadTunnel, sharedSaiVan, boreContact } from './src/world2/render/roadTunnel';
import { createDriveTunnels } from './src/world2/render/driveTunnels';
import { configureGLTFRenderer, createGLTFLoader } from './src/world2/gameplay/modelLoader';
import { buildRoads, disposeRoads, prewarmRoadSurfaces } from './src/world2/render/roads';
import { buildBuildings, createBuildingMaterials, disposeBuildings } from './src/world2/render/buildings';

const W=432,H=243, clock=document.querySelector('#state');
const renderer=new T.WebGLRenderer({antialias:true,stencil:true,preserveDrawingBuffer:true});
renderer.setSize(W,H);
document.body.append(renderer.domElement);
const film=document.createElement('canvas');
film.width=W*3; film.height=H;
document.body.append(film);
const ctx=film.getContext('2d');
const camera=new T.PerspectiveCamera(64,W/H,.06,500);
const street=new T.Scene();
street.background=new T.Color(0xa7c6e3);
const sun=new T.DirectionalLight(0xfffee9,2.2);
sun.position.set(5,8,1);
const ground=new T.Mesh(new T.PlaneGeometry(1400,1400),new T.MeshStandardMaterial({color:0x969282}));
ground.rotation.x=-Math.PI/2;
const carGroup=new T.Group();
street.add(new T.HemisphereLight(0xf6f9ff,0xb4b1a4,1.6),sun,ground,carGroup);
configureGLTFRenderer(renderer);
T.Cache.enabled=true;
const materials=createBuildingMaterials();
prewarmRoadSurfaces();
const car=(await createGLTFLoader().loadAsync('/models/vehicles/graphite-sedan-street.glb')).scene;
const box=new T.Box3().setFromObject(car),scale=spec.length/(box.max.x-box.min.x);
car.scale.multiplyScalar(scale);
car.position.set(-(box.max.x+box.min.x)/2,-box.min.y,-(box.max.z+box.min.z)/2).multiplyScalar(scale);
carGroup.add(car);
const cache=new Map();
const key=(x,z)=>Math.floor(x/2000)+'_'+Math.floor(z/2000);
async function load(id) {
  if(cache.has(id))return cache.get(id);
  const response=await fetch('/world2/cities/full/tiles/'+id+'.json.gz');
  if(!response.ok)throw Error('tile '+id+' '+response.status);
  const bytes=new Uint8Array(await response.arrayBuffer());
  const blob=new Blob([bytes]);
  const tile=await new Response(bytes[0]===31?blob.stream().pipeThrough(new DecompressionStream('gzip')):blob).json();
  applyTunnelUpdate(tile,id.replace('_',','));
  const ready=prepareStreetSurface(tile);
  if(cache.size>=16)cache.delete(cache.keys().next().value);
  cache.set(id,ready);
  return ready;
}
const routes=new Map(tunnelChains.map(t=>[t.ids[0],t]));
const wait=ms=>new Promise(r=>setTimeout(r,ms));

window.driveRoute=async ({id,region,look,leaveLook,speed,turn})=>{
  const chain=routes.get(id);
  const special=chain?null:await load(id<900000000?key(-1354,27631):key(-43165,40993));
  const path=chain?mappedPath(chain):id<900000000?roadTunnel(special.underground.find(f=>f.osmId===id)):sharedSaiVan(special.underground);
  const reverse=id===929778933, sign=reverse?-1:1;
  const station=s=>reverse?path.total-s:s;
  const ends=[path.points[0],path.points.at(-1)];
  const keys=[...new Set(ends.map(p=>key(...p)))];
  const tiles=await Promise.all(keys.map(load));
  const tile=(x,z)=>tiles[keys.indexOf(key(x,z))];
  const from=turn?approach(path,true,tile):null,to=turn?approach(path,false,tile):null;
  const [x,z]=from?.(10)??sample(path,station(-10),0), finish=to?.(10)??sample(path,station(path.total+10),0);
  const start=from?.(7)??ends[reverse?1:0];
  const w=await createPhysicsWorld(), tunnels=createDriveTunnels(w,street);
  const pieces=[];
  const trace=[];
  let result='timeout',entered=false,exited=false,error=0,frames=0,still=0,lastX=x,lastZ=z,shots=0;
  let index=reverse?path.points.length-2:0;
  ctx.clearRect(0,0,W*3,H);
  clock.textContent=region.toUpperCase()+' · '+id+' · '+Math.round(path.total)+' m';
  try {
    const features=[...new Map(tiles.flatMap(t=>t.underground??[]).map(f=>[f.id,f])).values()];
    const seen=new Set();
    for(const [a,b] of ends){
      const t=tile(a,b);
      const near=pts=>![a,b].some((v,i)=>pts.every(p=>p[i]>v+35)||pts.every(p=>p[i]<v-35));
      const buildings=t.buildings.filter(r=>near(r.footprint)&&!seen.has(r.id));
      const walls=(t.streetLines??[]).filter(r=>near(r.points)&&!seen.has(r.id));
      addBuildingColliders(w,buildings);
      addStreetLineColliders(w,walls);
      for(const f of [...buildings,...walls])seen.add(f.id);
      const local={...t,buildings,roads:t.roads.filter(r=>near(r.points)),fixtures:[]};
      const roads=buildRoads(local,{clipRect:{minX:a-35,maxX:a+35,minZ:b-35,maxZ:b+35}});
      const blocks=buildBuildings(local,materials);
      pieces.push({roads,blocks});
      street.add(roads,blocks);
    }
    w.world.createCollider(w.rapier.ColliderDesc.cuboid(Math.abs(finish[0]-x)/2+40,.5,Math.abs(finish[1]-z)/2+40)
      .setTranslation((x+finish[0])/2,-.5,(z+finish[1])/2));
    const body=createVehicle(w,x,z,Math.atan2(start[1]-z,start[0]-x));
    const controller={body,carGroup,vehicleSpec:spec,driving:true,isWatercraft:false};
    const expected=path.spec.osmId;
    for(let i=0;i<200;i++){
      tunnels.update(features,controller,body.position());
      await (i<15?Promise.resolve():wait(15));
      if(street.getObjectByName('road-tunnel-'+expected))break;
      if(i===199)throw Error('model not loaded '+expected);
    }
    const draw=(p,progress,save)=>{
      const h=body.heading(),dx=Math.cos(h),dz=Math.sin(h);
      carGroup.position.set(p.x,p.y-spec.height/2,p.z);
      carGroup.rotation.y=Math.PI-h;
      ground.position.set(p.x,-.025,p.z);
      camera.position.set(p.x-6*dx,p.y+2,p.z-6*dz);
      camera.lookAt(p.x+dx*8,p.y+.6,p.z+dz*8);
      if(!tunnels.render(renderer,camera)){renderer.render(street,camera);tunnels.streetOpenings(renderer,camera);}
      frames++;
      if(save){
        ctx.drawImage(renderer.domElement,W*shots,0);
        ctx.fillStyle='#0b1323cf';ctx.fillRect(W*shots,0,W,23);
        ctx.font='14px monospace';ctx.fillStyle='white';
        ctx.fillText(id+'   '+progress.toFixed(1)+' m    '+body.speedKmh().toFixed(1)+' km/h',W*shots+8,16);
        shots++;
      }
    };
    for(let i=0;i<60*(path.total/Math.min(5,speed*.6)+18);i++){
      const p=body.position(),q=boreContact(path,p.x,p.z,index);
      index=q.index;
      const s=station(q.station),floor=p.y-spec.height/2;
      tunnels.update(features,controller,p);
      const active=tunnels.active??0;
      const change=active!==(trace.at(-1)?.[5]??0);
      if(i%60===0||change)trace.push([i,+p.x.toFixed(2),+p.y.toFixed(3),+p.z.toFixed(2),+s.toFixed(2),active]);
      if(active && active!==expected){result='another-bore-'+active;break;}
      if(active && exited){result='reentry';break;}
      if(active){entered=true;error=Math.max(error,Math.abs(floor-q.height));}
      if(!entered && s>8){result='missed-entry';break;}
      if(entered&&!active&&!exited){
        if(s<path.total-.62){result='early-exit';break;}
        exited=true;
      }
      if(!shots || (shots===1&&active&&s>=path.total/2))draw(p,s,true);
      else if(i%180===0)draw(p,s,false);
      if(exited && ((!turn && s>path.total+5)||(turn&&Math.hypot(p.x-finish[0],p.z-finish[1])<3&&q.distance>5))){
        draw(p,s,true);
        trace.push([i,+p.x.toFixed(2),+p.y.toFixed(3),+p.z.toFixed(2),+s.toFixed(2),active]);
        result=shots===3 && error<.1 && Math.abs(floor)<.1?'pass':'floor-or-render';
        break;
      }
      if(Math.hypot(p.x-lastX,p.z-lastZ)>.25){still=0;lastX=p.x;lastZ=p.z;}
      if(++still>180){result=entered?(exited?'blocked-exit':'blocked-inside'):'blocked-entry';break;}
      let target=sample(path,q.station+sign*look,reverse?Math.max(0,index-12):index);
      if(turn&&!entered&&Math.hypot(p.x-ends[0][0],p.z-ends[0][1])>look)target=ends[0];
      if(turn&&(exited||q.station+leaveLook>path.total))target=to?.(exited?10:q.station+leaveLook-path.total)??target;
      const e=Math.atan2(target[1]-p.z,target[0]-p.x)-body.heading();
      body.drive(T.MathUtils.clamp(4*Math.atan2(Math.sin(e),Math.cos(e)),-1,1),speed/(spec.maxSpeedKmh/3.6),false);
      w.step(1/60);
    }
    if(shots<3)draw(body.position(),trace.at(-1)?.[4]??0,true);
    if(renderer.getContext().isContextLost()||renderer.getContext().getError())throw Error('WebGL failed');
    clock.textContent+=' · '+result;
    return {id,region,result,entered,exited,frames,error:+error.toFixed(4),trace,jpeg:film.toDataURL('image/jpeg',.77).split(',')[1]};
  } finally {
    tunnels.dispose();
    for(const {roads,blocks} of pieces){street.remove(roads,blocks);disposeRoads(roads);disposeBuildings(blocks);}
    w.dispose();
  }
};
clock.textContent='就绪';

// Observe the ordinary traffic controller, with no player driving it. Limit
// the graph to an actual incoming way, bore and outgoing way to make the
// selected route deterministic. Only the bridge approach datum is isolated.
window.driveNpc=async ({id,region,approachId,exitId})=>{
  const {createTraffic}=await import('./src/world2/gameplay/traffic');
  const chain=routes.get(id), path=mappedPath(chain);
  const start=path.points[0], end=path.points.at(-1);
  const a=await load(key(...start)), b=await load(key(...end));
  const roads=[a.roads.find(r=>r.osmId===approachId),b.roads.find(r=>r.osmId===exitId)];
  const features=[a,b].flatMap(t=>t.underground).filter(f=>chain.ids.includes(f.osmId));
  if(!features.length||roads.includes(undefined))throw Error('missing portal ways '+id);
  const w=await createPhysicsWorld();
  const traffic=createTraffic(street,roads,[],{physics:w,underground:features,
    rightHandDrive:region==='hk'||region==='mo',deckHeightAt:()=>0});
  const tunnels=createDriveTunnels(w,street,traffic);
  const focus={x:start[0],z:start[1]}, controller={driving:false};
  const sedan=street.getObjectByName('traffic-sedan-0');
  const trace=[];
  let result='timeout',entered=false,exited=false,frames=0,shots=0;
  const first=sample(path,-14,0);
  carGroup.visible=false;
  try {
    traffic.update(0);
    for(let n=0;n<250;n++){
      tunnels.update(features,controller,focus);
      await wait(30);
      traffic.update(0);
      if(sedan.visible && street.getObjectByName('road-tunnel-'+id))break;
    }
    if(!sedan.visible)throw Error('no sedan '+id);
    const shell=w.world.createCollider(w.rapier.ColliderDesc.trimesh(path.positions,path.indices,
      w.rapier.TriMeshFlags.FIX_INTERNAL_EDGES).setCollisionGroups(BORE_GROUPS));
    w.markWalkableSlope(shell);
    ctx.clearRect(0,0,W*3,H);
    function capture(endView){
      const eye=endView?sample(path,path.total+14,path.points.length-2):first;
      const target=endView?end:start;
      ground.position.set(target[0],-.025,target[1]);
      camera.position.set(eye[0],2.2,eye[1]);
      camera.lookAt(target[0],1.95,target[1]);
      focus.x=target[0];focus.z=target[1];
      tunnels.update(features,controller,focus);
      renderer.render(street,camera);
      tunnels.streetOpenings(renderer,camera);
      ctx.drawImage(renderer.domElement,W*shots++,0);
      frames++;
    }
    for(let i=0;i<60*260;i++){
      traffic.update(1/60);
      w.step(1/60);
      const p=sedan.position;
      const q=boreContact(path,p.x,p.z);
      const inside=sedan.parent===traffic.tunnelGroup(id);
      if(i%30===0||inside!==Boolean(trace.at(-1)?.[4]))trace.push([i,+p.x.toFixed(2),+p.y.toFixed(2),+p.z.toFixed(2),+inside,+q.station.toFixed(2)]);
      if(!sedan.visible){result='hidden';break;}
      if(!shots && q.station>=-5)capture(false);
      if(inside){
        if(!entered && q.station>5){result='late-entry';break;}
        entered=true;
        if(shots===1 && q.station>10)capture(false);
        if(Math.abs(p.y-.054-q.height)>.09){result='floor';break;}
      }else if(entered){
        if(q.station<path.total-3){result='early-exit';break;}
        exited=true;
        if(q.station>=path.total+5){
          capture(true);
          trace.push([i,p.x,p.y,p.z,0,q.station]);
          result=frames===3?'pass':'missed-view';
          break;
        }
      }
    }
    if(renderer.getContext().getError())throw Error('WebGL failed');
    return {id,region,result,entered,exited,frames,trace,jpeg:film.toDataURL('image/jpeg',.84).split(',')[1]};
  }finally{tunnels.dispose();traffic.dispose();w.dispose();carGroup.visible=true;}
};
