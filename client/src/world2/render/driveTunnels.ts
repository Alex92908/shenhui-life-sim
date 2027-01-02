import { canSeeExit, clipAtExit, createOpeningMask } from "./boreSight";
import { createParkingAccess } from "./parkingAccess";
import * as THREE from "three";
import type { SliceCity } from "../cityData";
import type { VehicleController } from "../gameplay/vehicle";
import { createGLTFLoader } from "../gameplay/modelLoader";
import { BORE_GROUPS, STREET_GROUPS, type PhysicsWorld } from "../physics";
import { boreContact, portalContact, roadTunnel, sharedSaiVan, type Bore } from "./roadTunnel";
import { mappedChain, mappedPath, buildMappedBore } from "./mappedBores";
import { dispose, prepareBore, portalCollar } from "./boreMaterials";

type Tube = { path: Bore; model?: THREE.Group; loading?: boolean; outside?: {value:boolean} };

export function createDriveTunnels(w: PhysicsWorld, street: THREE.Scene, traffic?: {
  tunnelGroup(id:number): THREE.Group | undefined;
  crossing: ReadonlyMap<THREE.Group,number>;
}) {
  const parking = createParkingAccess(w,street);
  // Share asphalt and concrete GPU uploads across all nearby portals.
  const textures: THREE.Texture[] = [];
  const tubes = new Map<number, Tube>();
  let previous: SliceCity["underground"];
  let active: { tube: Tube; contact: ReturnType<typeof boreContact>; car: VehicleController;
    shell: ReturnType<PhysicsWorld["world"]["createCollider"]> } | undefined;
  const inside = new THREE.Scene();
  inside.fog = new THREE.FogExp2(0x56616a,0.00145);
  const lamp = new THREE.PointLight(0xfff0ce, 40, 22);
  inside.add(lamp, new THREE.HemisphereLight(0xfffaf3,0xbecada,1.7));
  const camera = new THREE.PerspectiveCamera();
  const exitCamera = new THREE.PerspectiveCamera();
  const opening = createOpeningMask();
  const nearby = new Set<Tube>();
  const direction = new THREE.Vector3();
  const loader = createGLTFLoader();
  let headwall: Promise<THREE.Group | undefined> | undefined;
  function roadEntrance() {
    return headwall ??= loader.loadAsync("./models/world/tunnels/road-portal.glb").then(({scene}) => {
      prepareBore(scene,textures);
      scene.traverse(node => {
        if (node instanceof THREE.Mesh) node.userData.sharedHeadwall = true;
      });
      return scene;
    }).catch(error => {
      console.warn("洞口构件加载失败，保留通行截面", error);
      return undefined;
    });
  }
  const corner = new THREE.Vector3(), size = new THREE.Vector2();
  const originalScissor = new THREE.Vector4();
  const savedColor = new THREE.Color();
  // Only the open ring can reveal the outdoor scene. Keep the original
  // camera and pixel density, limiting outdoor fragment work to its bounds.
  function renderExit(renderer: THREE.WebGLRenderer, t:Bore, end:boolean) {
    clipAtExit(exitCamera,camera,t,end);
    const offset = end ? t.positions.length-12 : 0;
    let x0=1,y0=1,x1=-1,y1=-1;
    for (let j=0;j<4;j++) {
      corner.fromArray(t.positions,offset+3*j).project(camera);
      if (corner.z>1 || corner.z< -1) { renderer.render(street,exitCamera); return; }
      x0=Math.min(x0,corner.x); x1=Math.max(x1,corner.x);
      y0=Math.min(y0,corner.y); y1=Math.max(y1,corner.y);
    }
    renderer.getSize(size);
    const left=Math.max(0,Math.floor((x0+1)*size.x/2)-4);
    const bottom=Math.max(0,Math.floor((y0+1)*size.y/2)-4);
    const right=Math.min(size.x,Math.ceil((x1+1)*size.x/2)+4);
    const top=Math.min(size.y,Math.ceil((y1+1)*size.y/2)+4);
    if (right<=left || top<=bottom) return;
    const scissorTest=renderer.getScissorTest();
    renderer.getScissor(originalScissor);
    renderer.setScissor(left,bottom,right-left,top-bottom);
    renderer.setScissorTest(true);
    try { renderer.render(street,exitCamera); }
    finally {
      renderer.setScissorTest(scissorTest);
      renderer.setScissor(originalScissor);
    }
  }
  function drawBore(renderer:THREE.WebGLRenderer,tube:Tube,end:boolean,index:number,resetDepth:()=>void) {
    const t=tube.path, model=tube.model!;
    const parent=model.parent;
    const vehicles=traffic?.tunnelGroup(t.spec.osmId);
    const background=street.background, clear=renderer.autoClear;
    const outside=tube.outside!.value;
    if (vehicles) inside.add(vehicles);
    if (parent!==inside) inside.add(model);
    tube.outside!.value=false;
    try {
      // A Color background forces a WebGL clear, which ignores stencil.
      // Preserve the street depth everywhere except the aperture.
      renderer.autoClear=false;
      street.background=null;
      if (canSeeExit(t,camera.position,index,end)) {
        renderExit(renderer,t,end);
        resetDepth();
      }
      if (traffic) for (const [car,id] of traffic.crossing) {
        if (id===t.spec.osmId && car.visible) inside.add(car);
      }
      renderer.render(inside,camera);
    } finally {
      street.background=background;
      renderer.autoClear=clear;
      tube.outside!.value=outside;
      if (parent && parent!==inside) parent.add(model);
      vehicles?.removeFromParent();
      if (traffic) for (const car of traffic.crossing.keys()) {
        if (car.parent===inside) street.add(car);
      }
    }
  }
  function streetOpenings(renderer:THREE.WebGLRenderer,eye:THREE.PerspectiveCamera) {
    if (active || parking.active || !nearby.size) return;
    camera.copy(eye,false);
    opening.prepare(camera);
    for (const tube of nearby) {
      const path=tube.path;
      for (const end of [false,true]) {
        if (!opening.visible(path,end,camera.position)) continue;
        const i=end?path.points.length-1:0;
        const [x,z]=path.points[i]!, [a,b]=path.points[end?i-1:1]!;
        const scale=5/Math.hypot(a-x,b-z);
        lamp.position.set(x+(a-x)*scale,3,z+(b-z)*scale);
        opening.draw(renderer,camera,path,end,reset=>drawBore(renderer,tube,!end,i,reset));
      }
    }
  }
  function load(t: Tube) {
    if (t.loading || t.model) return;
    t.loading = true;
    const id = t.path.spec.osmId;
    const loaded = t.path.spec.access === "mapped" ? roadEntrance().then(entrance => ({scene:buildMappedBore(t.path,entrance)}))
      : loader.loadAsync("./models/world/tunnels/"+id+".glb?v=5");
    loaded.then(({scene:model})=>{
      if (tubes.get(id)!==t) { dispose(model); return; }
      prepareBore(model,textures);
      const [x,z] = t.path.points[0]!;
      model.position.set(x,0,z);
      model.name = "road-tunnel-"+id;
      t.outside = portalCollar(model,t.path);
      t.model = model;
      street.add(model);
    }).catch(error=>{ console.warn("隧道加载失败", id, error); if (tubes.get(id)===t) tubes.delete(id); });
  }
  function release(tube: Tube) {
    tube.model?.removeFromParent();
    if (tube.model) dispose(tube.model);
  }
  function leave() {
    if (!active) return;
    active.car.body.setCollisionGroups?.(STREET_GROUPS);
    w.world.removeCollider(active.shell,true);
    if (active.tube.outside) active.tube.outside.value = true;
    if (active.tube.model) street.add(active.tube.model);
    active = undefined;
  }
  function update(features: SliceCity["underground"], car: VehicleController, focus: {x:number;z:number}) {
    if (!active) {
      parking.update(features,car,focus);
      if (parking.active) return;
    }
    if (features !== previous) {
      previous = features;
      const needed = new Set<number>();
      for (const f of features ?? []) {
        if (f.kind !== "road_tunnel") continue;
        const chain = mappedChain(f);
        const key = chain?.ids[0] ?? (f.osmId===929778933 ? 929778930 : f.osmId);
        needed.add(key);
        if (tubes.has(key)) continue;

        const path = chain ? mappedPath(chain) : key === 929778930 ? sharedSaiVan(features ?? []) : roadTunnel(f);
        if (path) tubes.set(key,{path});
      }
      for (const [id,tube] of tubes) {
        if (needed.has(id) || tube===active?.tube || tube.path.spec.access!=="mapped") continue;
        release(tube);
        tubes.delete(id);
      }
    }
    if (active) {
      const {x,z,y} = car.body.position();
      const path = active.tube.path;
      const p = boreContact(path,x,z,active.contact.index);
      if (!car.driving || car.isWatercraft || p.inset < 0.6 || p.distance > p.width/2+0.5 ||
          Math.abs(y-car.vehicleSpec.height/2-p.height)>1.8) leave();
      else { active.contact = p; return; }
    }
    nearby.clear();
    let candidate: {tube:Tube; contact:ReturnType<typeof boreContact>} | undefined;
    let nextLoad: Tube | undefined;
    let closest = 185**2;
    for (const tube of tubes.values()) {
      const t = tube.path;
      const a = t.points[0]!, b = t.points.at(-1)!;
      const d2 = Math.min((focus.x-a[0])**2+(focus.z-a[1])**2,
        (focus.x-b[0])**2+(focus.z-b[1])**2);
      const visible = d2 < 185**2;
      if (tube.model) tube.model.visible = visible;
      if (!visible) continue;
      if (!tube.model) {
        if (!tube.loading && d2<closest) { closest=d2; nextLoad=tube; }
        continue;
      }
      nearby.add(tube);
      if (!car.driving || car.isWatercraft || !car.body.setCollisionGroups) continue;
      const {x,y,z} = car.body.position();
      const contact = portalContact(t,x,z,y-car.vehicleSpec.height/2,car.body.heading(),car.vehicleSpec.width);
      if (contact && (!candidate || contact.distance < candidate.contact.distance)) candidate = {tube,contact};
    }
    if (nextLoad) load(nextLoad);
    if (!candidate) return;
    const t = candidate.tube.path;
    const desc = w.rapier.ColliderDesc.trimesh(t.positions,t.indices,w.rapier.TriMeshFlags.FIX_INTERNAL_EDGES);
    const shell = w.world.createCollider(desc.setCollisionGroups(BORE_GROUPS).setFriction(.9));
    w.markWalkableSlope(shell);
    car.body.setCollisionGroups?.(BORE_GROUPS);
    candidate.tube.outside!.value = false;
    inside.add(candidate.tube.model!);
    active = {...candidate,car,shell};
  }
  return {
    update, streetOpenings,
    get active() { return active?.tube.path.spec.osmId ?? parking.active; },
    heightAt(x:number,z:number) {
      return active ? boreContact(active.tube.path,x,z,active.contact.index).height : parking.heightAt(x,z);
    },
    render(renderer: THREE.WebGLRenderer, outdoorCamera: THREE.PerspectiveCamera) {
      if (!active) return parking.render(renderer,outdoorCamera);
      const {car,contact,tube} = active;
      const group = car.carGroup;
      const parent = group.parent;
      if (!parent) return false;
      const p = group.position;
      camera.copy(outdoorCamera,false);
      camera.near = .06;
      camera.updateProjectionMatrix();
      const yaw = car.body.renderHeading?.() ?? car.body.heading();
      direction.set(Math.cos(yaw),0,Math.sin(yaw));
      camera.position.copy(p).addScaledVector(direction,-5.4);
      const rear = boreContact(tube.path,camera.position.x,camera.position.z,contact.index);
      if (rear.distance > tube.path.width/2-.3 && rear.inset > 0) {
        camera.position.copy(p).addScaledVector(direction,-.2);
        camera.position.y += 1.85;
      } else camera.position.y = rear.height+2.6;
      camera.lookAt(p.x+direction.x*7,p.y+1.1,p.z+direction.z*7);
      lamp.position.copy(p).addScaledVector(direction,4);
      lamp.position.y += 2.9;
      const towardEnd = Math.cos(yaw-contact.heading) > 0;
      camera.updateMatrixWorld();
      if (rear.inset < 0) {
        // The chase camera is still outside after the front axle enters.
        // Render the approach and the portion of the car outside first.
        street.add(tube.model!);
        tube.outside!.value=true;
        try {
          renderer.render(street,camera);
          inside.add(group);
          opening.draw(renderer,camera,tube.path,!towardEnd,reset=>
            drawBore(renderer,tube,towardEnd,contact.index,reset));
        } finally {
          tube.outside!.value=false;
          inside.add(tube.model!);
          parent.add(group);
        }
      } else {
        inside.add(group);
        try {
          const saved = renderer.getClearColor(savedColor);
          const opacity = renderer.getClearAlpha();
          if (street.background instanceof THREE.Color) renderer.setClearColor(street.background);
          renderer.clear();
          renderer.setClearColor(saved,opacity);
          drawBore(renderer,tube,towardEnd,rear.index,()=>renderer.clearDepth());
        } finally { parent.add(group); }
      }
      return true;
    },
    dispose() {
      opening.dispose();
      parking.dispose();
      leave();
      for (const tube of tubes.values()) release(tube);
      tubes.clear();
      void headwall?.then(model => {
        if (model) dispose(model,true);
        for (const texture of textures) texture.dispose();
      });
      if (!headwall) for (const texture of textures) texture.dispose();
    },
  };
}
