import { planElevatedRoads } from "../render/elevatedRoads";
import { canSeeExit, clipAtExit } from "../render/boreSight";
import { tunnelConnectorWidth } from "../render/roads";
import { prepareStreetSurface, type SliceCity, type SliceRoad } from "../cityData";
import { BORE_GROUPS, STREET_GROUPS, createPhysicsWorld, createVehicle, DEFAULT_VEHICLE_SPEC } from "../physics";
import { boreContact } from "../render/roadTunnel";
import { createRailSchedule } from "../gameplay/railSchedule";
import assert from "node:assert/strict";
import * as THREE from "three";
import { tunnelChains as records } from "../data/tunnelInventory";
import { buildMappedBore, mappedPath } from "../render/mappedBores";
import { portalContact } from "../render/roadTunnel";
import { createRailBore } from "../render/railBore";

const ids = new Set<number>();
assert.ok(records.length > 0);
for (const row of records) {
  for (const id of row.ids) {
    assert.ok(!ids.has(id));
    ids.add(id);
  }
  const bore = mappedPath(row);
  assert.ok(bore, String(row.ids));
  assert.ok(bore.positions.every(Number.isFinite));
  assert.ok(bore.heights[0] === 0);
  assert.ok(bore.heights.at(-1) === 0);
  const edges = new Map<number,number>();
  const count = bore.positions.length/3;
  for (let i=0; i<bore.indices.length; i++) {
    const a = bore.indices[i]!, b = bore.indices[i%3===2 ? i-2 : i+1]!;
    const key = Math.min(a,b)*count+Math.max(a,b);
    edges.set(key,(edges.get(key) ?? 0)+1);
  }
  let boundary=0;
  for (const [key,n] of edges) {
    if (n===2) continue;
    assert.equal(n,1);
    assert.ok((Math.floor(key/count)<4 && key%count<4) || Math.floor(key/count)>=count-4);
    boundary++;
  }
  assert.equal(boundary,8);
  for (let j=1; j<bore.points.length; j++) {
    const grade = (bore.heights[j]!-bore.heights[j-1]!)/(bore.distances[j]!-bore.distances[j-1]!);
    assert.ok(Math.abs(grade)<=.073);
  }
  for (const reverse of [true,false]) {
    const j = reverse ? bore.points.length-1 : 0;
    const [x,z] = bore.points[j]!, [u,v] = bore.points[j+(reverse?-1:1)]!;
    const yaw = Math.atan2(v-z,u-x);
    const contact = (angle:number,height:number): ReturnType<typeof portalContact> =>
      portalContact(bore,x+3*Math.cos(yaw),z+3*Math.sin(yaw),height,angle,2);
    assert.ok(contact(yaw,0), String(row.ids));
    assert.equal(contact(yaw,5),null);
    assert.equal(contact(yaw+Math.PI/2,0),null);
  }
}
console.log(records.length,"closed road bores,",ids.size,"source ways");
const track=new THREE.CurvePath<THREE.Vector3>();
track.add(new THREE.LineCurve3(new THREE.Vector3(0,0,500),new THREE.Vector3(0,-18,0)));
const group=new THREE.Group();
const rail=createRailBore(group,track,false);
rail.update(.5);
const v=(group.children[0] as THREE.Mesh).geometry.attributes.position as THREE.BufferAttribute;
const before=v.version;
rail.update(.5);
assert.equal(v.version,before);
assert.ok(v.array.every(Number.isFinite));
const bed=group.children[5] as THREE.InstancedMesh;
const matrix=new THREE.Matrix4();
bed.getMatrixAt(30,matrix);
assert.ok(matrix.elements[13]! < -8.9);
rail.update(.65);
assert.ok(v.version>before);
rail.dispose();
assert.equal(group.children.length,0);

const through = createRailSchedule([200,800,1000],[],40);
assert.equal(through.duration,40);
assert.equal(through.sample(20).stopping,false);
const local = createRailSchedule([200,800,1000],[1,2],40);
assert.equal(local.duration,68);
assert.equal(local.sample(9).at,.2);
assert.equal(local.sample(21).at,.2);
assert.equal(local.sample(22).stopping,false);
assert.equal(local.sample(48).at,.8);
assert.equal(local.sample(68).at,1);

// One mapped straight section per region. Use the actual world coordinates
// (including the large western offsets), vehicle controller and street datum.
// This isolates the floor transition from streamed buildings and traffic.
const examples = {dg:398339614,fs:553043788,gz:586992074,hk:854485546,hz:794203385,
  jm:690299286,mo:183827698,sz:756238757,zh:1408467223,zq:1249381453,zs:1418716088};
for (const [city,id] of Object.entries(examples)) {
  const path = mappedPath(records.find(r=>r.ids[0]===id)!)!;
  const w = await createPhysicsWorld();
  try {
    const [x,z]=path.points[0]!,[u,v]=path.points.at(-1)!;
    const yaw=Math.atan2(v-z,u-x), tx=Math.cos(yaw),tz=Math.sin(yaw);
    w.world.createCollider(w.rapier.ColliderDesc.cuboid(600,.5,600).setTranslation(x,-.5,z));
    const shell=w.world.createCollider(w.rapier.ColliderDesc.trimesh(path.positions,path.indices,
      w.rapier.TriMeshFlags.FIX_INTERNAL_EDGES).setCollisionGroups(BORE_GROUPS));
    w.markWalkableSlope(shell);
    const car=createVehicle(w,x-10*tx,z-10*tz,yaw);
    let entered=false, exited=false, through=false;
    for (let i=0;i<60*(path.total/8+8);i++) {
      const p=car.position();
      const q=boreContact(path,p.x,p.z);
      const floor=p.y-DEFAULT_VEHICLE_SPEC.height/2;
      if (!entered && portalContact(path,p.x,p.z,floor,car.heading(),DEFAULT_VEHICLE_SPEC.width)) {
        car.setCollisionGroups(BORE_GROUPS);
        entered=true;
      }
      if (entered && !exited) {
        assert.ok(Math.abs(floor-q.height)<.04,city+" lost tunnel floor "+JSON.stringify({floor,q,p,i}));
        if (q.inset<.6) {car.setCollisionGroups(STREET_GROUPS);exited=true;}
      }
      if (q.station>path.total+5) {through=Math.abs(floor)<.1;break;}
      const side=(p.z-z)*tx-(p.x-x)*tz;
      const error=yaw-Math.atan2(side,9)-car.heading();
      car.drive(THREE.MathUtils.clamp(error*3,-1,1),1,false);
      w.step(1/60);
    }
    assert.ok(entered && exited && through,city+" "+id+" incomplete drive");
    console.log("PASS",city,id,"street → tunnel → street");
  } finally {w.dispose();}
}

const link:SliceRoad={id:"r784464013",osmId:784464013,kind:"primary",layer:-1,
  name:"連翔道地下行車道",points:[[21829.15,27066.21],[21830,27034.37]]};
assert.equal(tunnelConnectorWidth(link),7.8);
assert.equal(tunnelConnectorWidth({...link,tunnel:"yes"}),null);
assert.equal(tunnelConnectorWidth({...link,kind:"footway"}),null);
assert.equal(tunnelConnectorWidth({...link,points:[[21829.15,27066.21],[21830,27035]]}),null);
const cwbRamp:SliceRoad={id:"r288198079",osmId:288198079,kind:"motorway",layer:-1,
  name:"中環灣仔繞道",incline:"up",lanes:3,points:[[24583.45,28874.68],[24598.21,28860.19]]};
assert.equal(tunnelConnectorWidth(cwbRamp),11.2);
assert.equal(tunnelConnectorWidth({...cwbRamp,incline:"down"}),null);
assert.equal(tunnelConnectorWidth({...cwbRamp,bridge:"viaduct"}),null);
assert.equal(tunnelConnectorWidth({...cwbRamp,tunnel:"yes"}),null);
assert.equal(tunnelConnectorWidth({...cwbRamp,incline:"down",points:[...cwbRamp.points].reverse()}),11.2);
const cwbWall={osmId:916024271,id:"s916024271",kind:"wall",points:[
  [24586.07,28873.45],[24590.81,28866.7],[24607.83,28844.48],[24636.09,28808.7]]};
const cwbCity=prepareStreetSurface({buildings:[],streetLines:[cwbWall]} as unknown as SliceCity);
const sideRuns=cwbCity.streetLines![0]!.runs!;
assert.equal(sideRuns.length,1);
assert.ok(Math.abs(sideRuns[0]![0]![0]-24613.34)<.01);
assert.deepEqual(sideRuns[0]!.at(-1),cwbWall.points.at(-1));

// The raw motorway routes fork underground. The island portals must stay
// connected to each other even when their ramp branches are separate ways.
for (const [id,last] of [[689375219,1299456285],[1299456304,791586523],[1080261824,165957815]] as const) {
  const row=records.find(r=>r.ids[0]===id)!;
  assert.equal(row.ids.at(-1),last);
  const bore=mappedPath(row)!;
  assert.ok(bore.total>6000 && Math.min(...bore.heights)<0);
}
for (const id of [41888399,41888392,1336391252,1336391248]) {
  const row=records.find(r=>r.ids[0]===id)!;
  assert.equal(row.ids.length,1);
  assert.ok(mappedPath(row)!.heights.every(h=>h===0));
}
for (const id of [1582915779,1582915780,1582915785,1582915786]) {
  const row=records.find(r=>r.ids[0]===id)!;
  assert.equal(row.lanes,3);
  assert.ok(mappedPath(row)!.heights.some(h=>h<0));
}
const cuttingWall={osmId:1230523813,id:"s1230523813",kind:"wall",points:[
  [25557.55,23830.63],[25554.19,23836.56],[25547.87,23834.48],
  [25537.91,23803.8],[25540.98,23798.29],[25548.01,23800.59]]};
const cuttingCity=prepareStreetSurface({buildings:[],streetLines:[cuttingWall]} as unknown as SliceCity);
const kept=cuttingCity.streetLines![0]!.runs!;
assert.ok(kept.some(run=>run.some(pt=>pt[0]===25547.87) && run.some(pt=>pt[0]===25537.91)));
for(const pt of kept.flat()) for(const end of [cuttingWall.points[1]!,cuttingWall.points[4]!])
  assert.ok(Math.hypot(pt[0]-end[0]!,pt[1]-end[1]!)>3.89);

// Changing the parking-aisle sweep must not move the street portals.
for (const id of [938466009,1321761311]) {
  const row=records.find(r=>r.ids[0]===id)!;
  const path=mappedPath(row)!;
  assert.deepEqual(path.points[0],row.points[0]);
  assert.deepEqual(path.points.at(-1),row.points.at(-1));
  for (let i=1;i<path.points.length-1;i++) {
    const [x,z]=path.points[i]!,[a,b]=path.points[i-1]!,[c,d]=path.points[i+1]!;
    assert.ok((x-a)*(c-x)+(z-b)*(d-z)>0);
  }
}

for(const [id,extreme] of [[160554419,14.6],[288198074,7.8]] as const) {
  const bore=mappedPath(records.find(r=>r.ids[0]===id)!)!;
  assert.ok(bore.widths);
  assert.ok(bore.widths.some(w=>Math.abs(w-extreme)<.001));
  assert.equal(bore.widths[0],bore.width);
  assert.equal(bore.widths.at(-1),bore.width);
  for(let i=0;i<bore.widths.length;i++) {
    const j=i*12,v=bore.positions;
    assert.ok(Math.abs(Math.hypot(v[j]!-v[j+3]!,v[j+2]!-v[j+5]!)-bore.widths[i]!)<.01);
  }
}

// Cheung Tung Road has a clear line of sight beyond the former 45 m cut-off.
// Keep the city on the far side of each portal, even with an oblique view.
for (const end of [true,false]) {
  const path=mappedPath(records.find(r=>r.ids[0]===854485546)!)!;
  const last=path.points.length-1;
  const near=end ? 0 : last, far=end ? last : 0;
  const [x,z]=path.points[near]!, [a,b]=path.points[far]!;
  const direction=new THREE.Vector3(a-x,0,b-z).normalize();
  const cam=new THREE.PerspectiveCamera(60,1.6,.06,2000);
  cam.position.set(x,2.5,z).addScaledVector(direction,10);
  const exit=new THREE.Vector3(a,2.5,b);
  assert.ok(cam.position.distanceTo(exit)>45);
  cam.lookAt(exit.clone().add(new THREE.Vector3(5,0,0)));
  cam.updateMatrixWorld();
  assert.ok(canSeeExit(path,cam.position,near,end));
  const clipped=new THREE.PerspectiveCamera();
  clipAtExit(clipped,cam,path,end);
  assert.ok(exit.clone().addScaledVector(direction,-5).project(clipped).z < -1);
  assert.ok(Math.abs(exit.clone().addScaledVector(direction,5).project(clipped).z) < 1);
}

// The curve in Macau must still block the distant city.
const kaHo=mappedPath(records.find(r=>r.ids[0]===679365019)!)!;
const [kx,kz]=kaHo.points[0]!;
assert.equal(canSeeExit(kaHo,new THREE.Vector3(kx,2.5,kz),0,true),false);

// These short links are between real bridge ends. Both portals must
// meet the road datum and keep the lane count in the source survey.
for (const [id, lanes] of [[429447771,3],[429447772,3],[662187528,3],[1341278815,2]] as const) {
  const record = records.find(r => r.ids[0] === id);
  assert.ok(record);
  const bore = mappedPath(record)!;
  assert.equal(bore.spec.lanes, lanes);
  assert.ok(bore.width >= lanes * 3.4);
  for (const [x,z] of [bore.points[0]!, bore.points.at(-1)!]) {
    assert.ok(boreContact(bore,x,z));
  }
}

// Shells wrap covered roads only. The street and tunnel share the asphalt
// grid at both openings, regardless of their orientations or lengths.
for (const id of [429447771,662187528]) {
  const path=mappedPath(records.find(r=>r.ids[0]===id)!)!;
  const model=buildMappedBore(path,new THREE.Group());
  const parts=model.children.filter((m):m is THREE.Mesh=>m instanceof THREE.Mesh);
  assert.equal(parts.some(m=>!Array.isArray(m.material) && m.material.name==="Portal precast"),id===429447771);
  const geo=parts.find(m=>!Array.isArray(m.material) && m.material.name==="Porous asphalt")!.geometry;
  const p=geo.getAttribute("position"), uv=geo.getAttribute("uv");
  assert.equal(geo.getAttribute("color").count,p.count);
  const [x,z]=path.points[0]!;
  for(const i of [0,1,p.count-2,p.count-1]) {
    const du=(p.getX(i)+x)/3.2-uv.getX(i),dv=(p.getZ(i)+z)/3.2-uv.getY(i);
    assert.ok(Math.hypot(du-Math.round(du),dv-Math.round(dv))<.0001);
  }
}

// The same portal feeds two elevated ways. Neither may start a layer
// above it or form a raised wedge across the other while they overlap.
{
  const [x,z] = mappedPath(records.find(r=>r.ids[0]===724737811)!)!.points.at(-1)!;
  const roads = [
    {id:"main",kind:"trunk",points:[[x,z],[x,z+320]]},
    {id:"slip",kind:"primary_link",points:[[x,z],[x-4,z+23],[x-20,z+78]]},
    {id:"next",kind:"primary_link",points:[[x-20,z+78],[x-60,z+210]]},
  ].map(r=>({...r,bridge:"yes",layer:2} as SliceRoad));
  const [main,slip,next] = planElevatedRoads(roads);
  assert.equal(slip!.heights.at(-1),next!.heights[0]);
  for(let i=1;i<slip!.heights.length;i++){
    const [ax,az]=slip!.road.points[i-1]!,[bx,bz]=slip!.road.points[i]!;
    assert.ok(Math.abs(slip!.heights[i]!-slip!.heights[i-1]!)<=.16*Math.hypot(ax-bx,az-bz)+1e-6);
  }
  assert.equal(main!.heights[0],0);
  assert.equal(slip!.heights[0],0);
  for (const [i,[,pz]] of slip!.road.points.entries()) {
    if(pz-z>20)break;
    const j=main!.road.points.findIndex(p=>p[1]>=pz);
    assert.ok(j>=0 && Math.abs(main!.heights[j]!-slip!.heights[i]!)<.12);
  }
}
