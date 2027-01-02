import * as THREE from "three";
import type { SliceCity } from "../cityData";
import type { VehicleController } from "../gameplay/vehicle";
import { BORE_GROUPS, STREET_GROUPS, type PhysicsWorld } from "../physics";
import approaches from "../data/parkingApproaches.json";
import { entranceLocal, streetFlight } from "./stationStairs";
import { loadRailAsset, instantiateRailAsset } from "./railAssets";

type Ramp = {
  id: number; x:number; z:number; yaw:number; group:THREE.Group;
  mesh?: NonNullable<Awaited<ReturnType<typeof streetFlight>>>;
};
const source: Record<string,number[]> = approaches;
const depth=3.35;
export const garageFloor = (front:number) => THREE.MathUtils.clamp(front/20,-1,0)*depth;

// Entrance and heading are from the source driveway. Interior dimensions
// are a shared driving simulation, never imported as real building geometry.
export function createParkingAccess(w:PhysicsWorld,street:THREE.Scene) {
  const ramps = new Map<number,Ramp>();
  const room = new THREE.Scene();
  room.background = new THREE.Color(0x657589);
  room.add(new THREE.HemisphereLight(0xffffff,0xd9e4ef,2.2));
  const lamp = new THREE.PointLight(0xfff5dd,45,18);
  room.add(lamp);
  const cam = new THREE.PerspectiveCamera();
  const solids: ReturnType<typeof w.world.createCollider>[]=[];
  let live: {r:Ramp; car:VehicleController} | undefined;
  let bays: ReturnType<typeof instantiateRailAsset> | undefined;
  let disposed=false, loading=false;
  let previous:SliceCity["underground"],lastX=Infinity,lastZ=Infinity;
  function leave() {
    if (!live) return;
    live.car.body.setCollisionGroups?.(STREET_GROUPS);
    for (const c of solids) w.world.removeCollider(c,true);
    solids.length=0;
    live.r.mesh!.outside.value=true;
    street.add(live.r.group);
    live=undefined;
  }
  function enter(r:Ramp,car:VehicleController) {
    const box=(x:number,y:number,z:number,width:number,h:number,d:number,tilt=0)=>{
      const q=r.group.quaternion;
      const p=new THREE.Vector3(x,y,z).applyQuaternion(q).add(r.group.position);
      const rotation=q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),tilt));
      solids.push(w.world.createCollider(w.rapier.ColliderDesc.cuboid(width/2,h/2,d/2)
        .setTranslation(p.x,p.y,p.z).setRotation(rotation).setCollisionGroups(BORE_GROUPS).setFriction(.9)));
    };
    box(0,-depth/2-.13,-10,6,.25,Math.hypot(20,depth),-Math.atan(depth/20));
    box(0,-depth-.125,-21,6,.25,2.03);
    box(0,-depth-.125,-34,24,.25,24.02);
    box(0,-depth+1.5,-46,24,3,.2);
    for(const side of [-1,1]){
      box(side*3.06,-1,-11,.18,5,22);
      box(side*7.5,-depth+1.5,-22,9,3,.16);
      box(side*12,-depth+1.5,-34,.2,3,24);
      for (const z of [-23.6,-34,-44.4]) box(side*6.2,-depth+1.5,z,.55,3,.6);
    }
    car.body.setCollisionGroups?.(BORE_GROUPS);
    r.mesh!.outside.value=false;
    room.add(r.group);
    bays!.object.position.copy(r.group.position);
    bays!.object.quaternion.copy(r.group.quaternion);
    live={r,car};
  }
  function release(r:Ramp) {
    r.group.removeFromParent();
    r.mesh?.dispose();
    const sign=r.group.getObjectByName("garage-sign") as THREE.Mesh<THREE.PlaneGeometry,THREE.MeshBasicMaterial>;
    sign.material.map?.dispose();
    sign.geometry.dispose();
    sign.material.dispose();
  }
  function refresh(features:SliceCity["underground"],x:number,z:number) {
    if (features===previous && Math.hypot(lastX-x,lastZ-z)<18) return;
    lastX=x; lastZ=z; previous=features;
    const wanted=new Set<number>();
    for (const f of features??[]) {
      if (f.kind!=="parking_entrance" || !f.position || !f.osmId) continue;
      const yaw=source[f.osmId]?.[1];
      const [px,pz]=f.position;
      if (yaw===undefined || Math.hypot(px-x,pz-z)>140) continue;
      wanted.add(f.osmId);
      if (ramps.has(f.osmId)) continue;
      const group=new THREE.Group();
      const r:Ramp={id:f.osmId,x:px,z:pz,yaw,group};
      group.name="parking-"+r.id;
      group.position.set(px,0,pz);
      group.rotation.y=yaw;
      const panel=document.createElement("canvas");
      panel.width=1024;panel.height=80;
      const ctx=panel.getContext("2d")!;
      ctx.fillStyle="#0d344d";ctx.fillRect(0,0,1024,80);
      ctx.fillStyle="#fff";ctx.font="bold 48px system-ui";ctx.textAlign="center";
      ctx.fillText("P  ↓   "+(f.name || "地下停车场")+"   ·   模拟车库",512,57,990);
      const map=new THREE.CanvasTexture(panel);map.colorSpace=THREE.SRGBColorSpace;
      const sign=new THREE.Mesh(new THREE.PlaneGeometry(6,.43),new THREE.MeshBasicMaterial({map}));
      sign.name="garage-sign";sign.position.set(0,3.13,.25);
      group.add(sign);
      ramps.set(r.id,r);
      street.add(group);
      void streetFlight("garage",group,"#207176").then(asset=>{
        if (!asset) return;
        if (group.parent) r.mesh=asset;
        else asset.dispose();
      });
    }
    for(const [id,r] of ramps) if(!wanted.has(id)){release(r);ramps.delete(id);}
    if (ramps.size && !loading && !bays) {
      loading=true;
      void loadRailAsset("bays").then(template=>{
        loading=false;
        if (!disposed && template) {
          bays=instantiateRailAsset(template,"#207176");
          room.add(bays.object);
        }
      });
    }
  }
  return {
    get active(){return live?.r.id;},
    heightAt(x:number,z:number){
      return live ? garageFloor(entranceLocal(live.r,x,z).front) : null;
    },
    update(features:SliceCity["underground"],car:VehicleController,focus:{x:number;z:number}){
      if (live) {
        const p=car.body.position();
        const {front,across}=entranceLocal(live.r,p.x,p.z);
        if (!car.driving || front>-.15 || front< -47 || Math.abs(across)>13 || Math.abs(p.y-car.vehicleSpec.height/2-garageFloor(front))>1.6) leave();
        return;
      }
      refresh(features,focus.x,focus.z);
      if (!car.driving || car.isWatercraft || !bays || !car.body.setCollisionGroups || car.vehicleSpec.height>2.75) return;
      const p=car.body.position();
      for (const r of ramps.values()) {
        if (!r.mesh || Math.hypot(p.x-r.x,p.z-r.z)>3) continue;
        const {front,across}=entranceLocal(r,p.x,p.z);
        const h=car.body.heading();
        if (front>-.25 || front< -1.6 || Math.abs(across)+car.vehicleSpec.width/2>2.95 ||
          Math.abs(p.y-car.vehicleSpec.height/2)>.35 || Math.abs(Math.sin(h+r.yaw))<.93) continue;
        enter(r,car);
        return;
      }
    },
    render(renderer:THREE.WebGLRenderer,camera:THREE.PerspectiveCamera) {
      if(!live) return false;
      const {car,r}=live;
      const group=car.carGroup, parent=group.parent;
      if(!parent) return false;
      const p=group.position,h=car.body.renderHeading?.()??car.body.heading();
      const dx=Math.cos(h),dz=Math.sin(h);
      cam.copy(camera,false);cam.near=.06;cam.updateProjectionMatrix();
      const {front}=entranceLocal(r,p.x,p.z);
      const arm=front> -24?4.9:3.9;
      cam.position.set(p.x-arm*dx,0,p.z-arm*dz);
      const eye=entranceLocal(r,cam.position.x,cam.position.z);
      if (eye.front< -45.4 || Math.abs(eye.across)>(eye.front> -22?2.74:11.5)) cam.position.set(p.x,0,p.z);
      cam.position.y=garageFloor(entranceLocal(r,cam.position.x,cam.position.z).front)+2.38;
      cam.lookAt(p.x+dx*4,p.y+.44,p.z+dz*4);
      lamp.position.set(p.x+dx*2,p.y+1.7,p.z+dz*2);
      const clear=renderer.autoClear;
      room.add(group);
      try{
        if (front> -8) {
          room.background=null;
          renderer.render(street,cam);
          renderer.autoClear=false;renderer.clearDepth();
        } else room.background=street.background;
        renderer.render(room,cam);
      } finally {renderer.autoClear=clear;parent.add(group);}
      return true;
    },
    dispose(){disposed=true;leave();bays?.dispose();ramps.forEach(release);ramps.clear();}
  };
}
