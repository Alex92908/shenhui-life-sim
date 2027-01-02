import * as THREE from "three";
import type { SliceBuilding } from "../cityData";
import { ringContains } from "./shoreGeometry";
import type { CanopyClearance } from "./canopyClearance";

// Manual QA only. Begin with map footprints, including parcels culled before
// physics, and hit actual scene triangles instead of trusting the chunk flag.
export function auditParcels(scene: THREE.Scene, buildings: readonly SliceBuilding[],
  focus: {x: number; z: number}, canopy: CanopyClearance,
  active: (source: SliceBuilding) => SliceBuilding, road: (source: SliceBuilding) => boolean) {
  const models: THREE.Mesh[] = [];
  const trees: THREE.InstancedMesh[] = [];
  scene.traverseVisible(node => {
    if (!(node instanceof THREE.Mesh)) return;
    if (node instanceof THREE.InstancedMesh && /^(world-veg-inst-[0-4]-0|hd-street-(palm|banyan|terminalia)-0)$/.test(node.name)) trees.push(node);
    // Cell batching hides the individual meshes. Probe the visible merged
    // triangles as well, otherwise entire infill blocks read as empty.
    if (node.name === "fallback-cell") { models.push(node); return; }
    if (/^gba-kit-(ground|shop|building-names)/.test(node.name)) return;
    for (let p: THREE.Object3D | null = node; p; p = p.parent) {
      if (p.userData.kind === "world2-buildings" || p.name === "world2-gba-pro-blocks" ||
          p.name === "gba-11city-landmarks" || p.name.startsWith("gba-kit-")) {
        models.push(node);
        break;
      }
    }
  });
  const ray = new THREE.Raycaster();
  ray.ray.direction.set(0,-1,0);
  ray.firstHitOnly = true;
  const missing: string[] = [], roads: string[] = [];
  let checked = 0, treeCount = 0, trunksInside = 0;
  for (const tree of trees) {
    const m = new THREE.Matrix4();
    for (let i=0; i<tree.count; i++) {
      tree.getMatrixAt(i, m);
      const p = new THREE.Vector3().setFromMatrixPosition(m.premultiply(tree.matrixWorld));
      treeCount++;
      if (canopy.overlaps(p.x, p.z, 0)) trunksInside++;
    }
  }
  for (const source of buildings) {
    const fp = active(source).footprint;
    if (fp.length < 3 || !fp.some(([x,z]) => (x-focus.x)**2 + (z-focus.z)**2 < 100**2)) continue;
    checked++;
    let found = false;
    for (let i = 0; i < fp.length && !found; i++) {
      const [a,b] = fp[i]!, [c,d] = fp[(i+1)%fp.length]!;
      const len = Math.hypot(c-a,d-b);
      if (len < 0.5) continue;
      for (const side of [-0.65,0.65]) {
        const x = (a+c)/2 + (b-d)*side/len, z = (b+d)/2 + (c-a)*side/len;
        if (!ringContains(fp,x,z)) continue;
        ray.ray.origin.set(x,1000,z);
        if (models.some(mesh => ray.intersectObject(mesh,false).some(hit => hit.point.y > 2 && hit.face && Math.abs(hit.face.normal.y) > 0.25))) {
          found = true;
          break;
        }
      }
    }
    if (!found) (road(source) ? roads : missing).push(source.id);
  }
  return {checked, missing, roads, treeCount, trunksInside};
}
