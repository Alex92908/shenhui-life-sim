import * as THREE from "three";

// Reuse a bounded stretch of lining. Ring stations are locked to the same
// distance along the track as the carriage, including stops and gradients.
export function createRailBore(parent:THREE.Group, track:THREE.CurvePath<THREE.Vector3>, highSpeed:boolean) {
  const lengths=track.getCurveLengths(), total=lengths.at(-1) ?? 0;
  const sample=(s:number)=>{
    let lo=0,hi=lengths.length-1;
    while(lo<hi){
      const mid=(lo+hi)>>1;
      if(lengths[mid]!<s) lo=mid+1; else hi=mid;
    }
    const start=lengths[lo-1] ?? 0;
    const edge=track.curves[lo] as THREE.LineCurve3;
    return edge.v1.clone().lerp(edge.v2,(s-start)/Math.max(.001,lengths[lo]!-start));
  };
  const radius=highSpeed ? 5.6 : 4.65;
  const span=180,step=3, sides=48;
  const geo=new THREE.BufferGeometry();
  const vertices=new THREE.BufferAttribute(new Float32Array((span/step+1)*sides*3),3);
  geo.setAttribute("position",vertices);
  const index:number[]=[];
  for (let i=0;i<span/step;i++) for(let j=0;j<sides;j++){
    const a=i*sides+j,b=i*sides+(j+1)%sides;
    index.push(a,b,a+sides,b,b+sides,a+sides);
  }
  geo.setIndex(index);
  const lining=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color:0x465059,roughness:.86,side:THREE.DoubleSide}));
  parent.add(lining);
  const parts:THREE.InstancedMesh<THREE.BufferGeometry,THREE.Material>[]=[];
  function repeat(g:THREE.BufferGeometry,m:THREE.Material,count:number){
    const mesh=new THREE.InstancedMesh(g,m,count);
    mesh.name="rail-bore-fixture";
    parts.push(mesh);
    parent.add(mesh);
    return mesh;
  }
  const steel=new THREE.MeshStandardMaterial({color:0x717b83,metalness:.68,roughness:.37});
  const concrete=new THREE.MeshStandardMaterial({color:0x525858,roughness:.93});
  const led=new THREE.MeshBasicMaterial({color:highSpeed?0xffedaf:0xe0f5ff});
  const rings=repeat(new THREE.TorusGeometry(radius-.03,.046,8,sides),concrete,span/step);
  const lights=repeat(new THREE.BoxGeometry(.13,.085,2.35),led,span/step);
  const rails=repeat(new THREE.BoxGeometry(.079,.15,1),steel,2*span/step);
  const conduits=repeat(new THREE.CylinderGeometry(.052,.052,1,12).rotateX(Math.PI/2),steel,4*span/step);
  const bed=repeat(new THREE.BoxGeometry(6,.26,1),concrete,span/step);
  const sleepers=repeat(new THREE.BoxGeometry(2.45,.11,.22),concrete,span);
  const o=new THREE.Object3D();
  const basis=new THREE.Matrix4();
  let previous=NaN;
  return {
    update(progress:number){
      if(total<=0) return;
      const origin=Math.floor(progress*total/30)*30-span/2;
      if(previous===origin) return;
      previous=origin;
      for(const part of parts) part.count=0;
      let prev:THREE.Vector3|undefined;
      for(let i=0;i<=span/step;i++){
        const s=origin+i*step;
        const p=sample(s), axis=sample(s+1).sub(sample(s-1)).normalize();
        const right=new THREE.Vector3(axis.z,0,-axis.x).normalize();
        const up=axis.clone().cross(right).normalize();
        p.y+=1.75;
        for(let j=0;j<sides;j++){
          const theta=j*2*Math.PI/sides;
          const v=p.clone().addScaledVector(right,radius*Math.cos(theta)).addScaledVector(up,radius*Math.sin(theta));
          vertices.setXYZ(i*sides+j,v.x,v.y,v.z);
        }
        if(prev){
          const centre=prev.clone().lerp(p,.5);
          const delta=p.clone().sub(prev), len=delta.length();
          // A shortest-arc rotation alone flips the floor on southbound grades.
          delta.normalize();
          const horizontal = new THREE.Vector3(delta.z,0,-delta.x).normalize();
          o.quaternion.setFromRotationMatrix(basis.makeBasis(horizontal,delta.clone().cross(horizontal),delta));
          const add=(mesh:typeof rails,x:number,y:number,z=0,depth=1)=>{
            o.position.set(x,y,z).applyQuaternion(o.quaternion).add(centre);
            o.scale.set(1,1,depth);
            o.updateMatrix();
            mesh.setMatrixAt(mesh.count++,o.matrix);
          };
          add(rings,0,0);
          add(bed,0,-2.13,0,len+.03);
          for(const z of [-1,0,1]) add(sleepers,0,-1.95,z);
          for(const side of [-1,1]){
            add(rails,side*.7175,-1.82,0,len+.02);
            for(const y of [-.68,-.45]) add(conduits,side*(radius-.15),y,0,len+.03);
            if(s%9===0) add(lights,side*(radius-.5),1.6);
          }
        }
        prev=p;
      }
      vertices.needsUpdate=true;
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
      for(const mesh of parts){
        mesh.instanceMatrix.needsUpdate=true;
        mesh.computeBoundingSphere();
      }
    },
    dispose(){
      geo.dispose();
      lining.material.dispose();
      for(const part of parts){part.geometry.dispose();part.dispose();}
      steel.dispose(); concrete.dispose(); led.dispose();
      parent.clear();
    },
  };
}
