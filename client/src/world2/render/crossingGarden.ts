import * as THREE from "three";
import { createGLTFLoader } from "../gameplay/modelLoader";

let source: Promise<THREE.Group> | undefined;
export function crossingPart(name: "Foliage" | "Flowers" | "Housing", target: THREE.BufferGeometry) {
  if (typeof window === "undefined") return;
  source ??= createGLTFLoader().loadAsync("/models/world/crossing-garden.glb").then(asset => asset.scene);
  let live = true;
  const release = () => { live = false; };
  target.addEventListener("dispose", release);
  void source.then(group => {
    const mesh = group.getObjectByName(name);
    if (live && mesh instanceof THREE.Mesh) {
      target.dispose();
      target.copy(mesh.geometry);
    }
  }).catch(error => {
    source = undefined;
    console.warn("[world2] street fixture", name, error);
  }).finally(() => target.removeEventListener("dispose", release));
}

// Local XY LED matrix. Both faces share the same signal phase.
export function pedestrianLED(walk: boolean) {
  const lines: [number, number, number, number][] = walk ? [[0,4,-1,0],[-1,0,-4,-5],[-1,0,3,-5],[0,3,-4,0],[0,3,4,1]]
    : [[0,4,0,0],[0,0,-1,-5],[0,0,1,-5],[-2,3,-2,0],[2,3,2,0],[-2,3,2,3]];
  const xy: number[] = [];
  for (let i=-6;i<=6;i++) for (let j=-6;j<=7;j++) {
    if ((i*i+(j-6)**2)>1.6 && !lines.some(([a,b,c,d]) => {
      const dx=c-a, dy=d-b;
      const t=THREE.MathUtils.clamp(((i-a)*dx+(j-b)*dy)/(dx*dx+dy*dy),0,1);
      return (i-a-t*dx)**2+(j-b-t*dy)**2 < .68;
    })) continue;
    const x=i*.012,y=j*.012,r=.005;
    xy.push(x-r,y-r,0,x+r,y-r,0,x+r,y+r,0,x-r,y-r,0,x+r,y+r,0,x-r,y+r,0);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(xy,3));
  geo.computeVertexNormals();
  return geo;
}
