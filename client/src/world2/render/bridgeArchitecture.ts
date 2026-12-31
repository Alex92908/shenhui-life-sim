import * as THREE from "three";
import { createGLTFLoader } from "../gameplay/modelLoader";
import { xijiangReach, yuejiang } from "./xijiang";
import { makeWaterSurface } from "./waterSurface";

export function createBridgeArchitecture(parent: THREE.Group, replacePier: (geo: THREE.BufferGeometry) => void) {
  let destroyed = false;
  let river: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshPhysicalMaterial> | undefined;
  let bridge: THREE.Group | undefined;
  let loading = false;
  let retryAfter = 0;
  const disposeModel = (model: THREE.Group) => {
    model.removeFromParent();
    model.traverse(o => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      for (const mat of [o.material].flat()) mat.dispose();
    });
  };
  if (typeof document !== "undefined") {
    void createGLTFLoader().loadAsync("./models/world/landmarks/viaduct-bearing.glb?v=2").then(({scene}) => {
      const mesh = scene.getObjectByProperty("isMesh",true);
      if (!destroyed && mesh instanceof THREE.Mesh) {
        mesh.updateWorldMatrix(true,false);
        replacePier(mesh.geometry.clone().applyMatrix4(mesh.matrixWorld));
      }
      disposeModel(scene);
    }).catch(e => console.warn("Bridge pier unavailable",e));
  }
  return {
    update(x:number,z:number) {
      if (typeof document === "undefined") return;
      const d2=(x-yuejiang.x)**2+(z-yuejiang.z)**2;
      if (d2 > 3500**2) {
        if (river) river.visible=false;
        if (bridge) bridge.visible=false;
        return;
      }
      if (!river) {
        const shape = new THREE.Shape(xijiangReach.map(([a,b]) => new THREE.Vector2(a-yuejiang.x,yuejiang.z-b)));
        river = new THREE.Mesh(new THREE.ShapeGeometry(shape),makeWaterSurface("river"));
        river.name="Xijiang at Yuejiang Bridge";
        river.userData.worldWater=true;
        river.rotation.x=-Math.PI/2;
        river.position.set(yuejiang.x,0.025,yuejiang.z);
        parent.add(river);
      }
      river.visible=true;
      if (bridge) { bridge.visible=true; return; }
      if (loading || performance.now()<retryAfter) return;
      loading=true;
      void createGLTFLoader().loadAsync("./models/world/landmarks/yuejiang.glb?v=2").then(({scene}) => {
        if (destroyed) { disposeModel(scene); return; }
        bridge=scene;
        bridge.name="Yuejiang • 160 + 320 + 160";
        bridge.position.set(yuejiang.x,10.15,yuejiang.z);
        bridge.rotation.y=yuejiang.yaw;
        parent.add(bridge);
      }).catch(e => {retryAfter=performance.now()+15000;console.warn("Yuejiang unavailable",e);})
        .finally(()=>{loading=false;});
    },
    dispose() {
      destroyed=true;
      if (bridge) disposeModel(bridge);
      if (river) { river.removeFromParent();river.geometry.dispose();river.material.dispose(); }
    }
  };
}
