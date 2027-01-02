import * as THREE from "three";
import type { Bore } from "./roadTunnel";

// Intersect the projected bounds of the cross sections. Reject only if
// there is no common ray. Concrete, vehicles and curbs still depth-test.
export function canSeeExit(path:Bore, eye:THREE.Vector3, index:number, end:boolean) {
  const far=end ? path.points.length-1 : 0;
  const sign=end ? 1 : -1;
  const dx=path.points[far]![0]-eye.x, dz=path.points[far]![1]-eye.z;
  const length=Math.hypot(dx,dz);
  if (length<path.width) return true;
  const ux=dx/length, uz=dz/length;
  let l=-Infinity,r=Infinity,lo=-Infinity,hi=Infinity;
  for (let i=far; (i-index)*sign>0; i-=sign) {
    const p=path.positions, j=i*12;
    const ax=p[j]!-eye.x, az=p[j+2]!-eye.z;
    const bx=p[j+3]!-eye.x, bz=p[j+5]!-eye.z;
    const a=ax*ux+az*uz, b=bx*ux+bz*uz;
    if (a<=.01 || b<=.01) continue;
    const u=(az*ux-ax*uz)/a, v=(bz*ux-bx*uz)/b;
    const bottom=p[j+1]!-eye.y, top=p[j+7]!-eye.y;
    l=Math.max(l,Math.min(u,v)); r=Math.min(r,Math.max(u,v));
    lo=Math.max(lo,Math.min(bottom/a,bottom/b)); hi=Math.min(hi,Math.max(top/a,top/b));
    if (l>r+.0001 || lo>hi+.0001) return false;
  }
  return true;
}

// Only draw the city beyond the exit plane. A normal perspective near
// plane would cut the street diagonally as the driver approaches at an angle.
export function clipAtExit(out:THREE.PerspectiveCamera, source:THREE.PerspectiveCamera, t:Bore, end:boolean) {
  out.copy(source,false);
  out.updateMatrixWorld();
  const i=end ? t.points.length-1 : 0;
  const [x,z]=t.points[i]!, [a,b]=t.points[end ? i-1 : 1]!;
  const n=new THREE.Vector3(x-a,0,z-b).normalize();
  const plane=new THREE.Plane(n,-x*n.x-z*n.z).applyMatrix4(out.matrixWorldInverse);
  if (plane.constant>=-.08) return;
  const c=new THREE.Vector4(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
  const q=new THREE.Vector4(Math.sign(c.x),Math.sign(c.y),1,1).applyMatrix4(out.projectionMatrixInverse);
  if (c.dot(q)<=.00001) return;
  c.multiplyScalar(2/c.dot(q));
  const m=out.projectionMatrix.elements;
  m[2]=c.x; m[6]=c.y; m[10]=c.z+1; m[14]=c.w;
  out.projectionMatrixInverse.copy(out.projectionMatrix).invert();
}

// Replace only the *visible* opening in the street depth buffer. The
// stencil is written at the actual mouth depth, so a car in front of the
// entrance still hides the lane behind it. No depth compression or screenshot.
export function createOpeningMask() {
  const geometry=new THREE.BufferGeometry();
  const vertices=new THREE.BufferAttribute(new Float32Array(12),3);
  geometry.setAttribute("position",vertices);
  geometry.setIndex([0,1,2,2,1,3]);
  const mask=new THREE.MeshBasicMaterial({side:THREE.DoubleSide,colorWrite:false,depthWrite:false,
    stencilWrite:true,stencilRef:1,stencilZPass:THREE.ReplaceStencilOp});
  const reset=new THREE.ShaderMaterial({
    side:THREE.DoubleSide,depthFunc:THREE.AlwaysDepth,colorWrite:false,
    vertexShader:"void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader:"void main(){gl_FragDepth=1.;gl_FragColor=vec4(0.);}",
  });
  const stamp=new THREE.Mesh<THREE.BufferGeometry,THREE.Material>(geometry,mask);
  stamp.frustumCulled=false;
  const scene=new THREE.Scene();
  scene.add(stamp);
  const view=new THREE.Matrix4(), frustum=new THREE.Frustum(), bounds=new THREE.Sphere();
  return {
    prepare(camera:THREE.PerspectiveCamera) {
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    },
    visible(path:Bore,end:boolean,eye:THREE.Vector3) {
      const i=end ? path.points.length-1 : 0;
      const [x,z]=path.points[i]!, [a,b]=path.points[end ? i-1 : 1]!;
      if ((eye.x-x)*(a-x)+(eye.z-z)*(b-z)>=0) return false;
      bounds.center.set(x,2.6,z);
      bounds.radius=Math.hypot((path.widths?.[i]??path.width)/2,2.6);
      return frustum.intersectsSphere(bounds);
    },
    draw(renderer:THREE.WebGLRenderer,camera:THREE.PerspectiveCamera,path:Bore,end:boolean,paint:(resetDepth:()=>void)=>void) {
      const j=end ? path.positions.length-12 : 0;
      const [x,z]=path.points[end ? path.points.length-1 : 0]!;
      stamp.position.set(x,0,z);
      for (let k=0;k<4;k++) {
        const a=j+k*3;
        vertices.setXYZ(k,path.positions[a]!-x,path.positions[a+1]!,path.positions[a+2]!-z);
      }
      vertices.needsUpdate=true;
      const stencil=renderer.state.buffers.stencil,gl=renderer.getContext();
      const clear=renderer.autoClear;
      renderer.autoClear=false;
      try {
        renderer.clearStencil();
        stamp.material=mask;
        renderer.render(scene,camera);
        stencil.setTest(true);
        stencil.setFunc(gl.EQUAL,1,255);
        stencil.setOp(gl.KEEP,gl.KEEP,gl.KEEP);
        stencil.setMask(0);
        stencil.setLocked(true);
        stamp.material=reset;
        const resetDepth=()=>renderer.render(scene,camera);
        resetDepth();
        paint(resetDepth);
      } finally {
        stencil.setLocked(false);
        stencil.setMask(255);
        stencil.setTest(false);
        renderer.autoClear=clear;
      }
    },
    dispose() { geometry.dispose(); mask.dispose(); reset.dispose(); },
  };
}
