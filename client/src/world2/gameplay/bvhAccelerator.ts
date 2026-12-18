/**
 * `three-mesh-bvh` Accelerated Raycasting Integration (`#world2`)
 *
 * Patches Three.js BufferGeometry & Mesh prototypes once at startup so vehicle bullet-hole
 * hitscans, cover/wall raycasts, and combat line-of-sight queries run 10-100x faster
 * with zero per-shot frame drops.
 */
import * as THREE from "three";
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from "three-mesh-bvh";

let installed = false;

export function installMeshBvh(): void {
  if (installed) return;
  installed = true;
  (THREE.BufferGeometry.prototype as THREE.BufferGeometry & { computeBoundsTree?: typeof computeBoundsTree }).computeBoundsTree =
    computeBoundsTree;
  (THREE.BufferGeometry.prototype as THREE.BufferGeometry & { disposeBoundsTree?: typeof disposeBoundsTree }).disposeBoundsTree =
    disposeBoundsTree;
  THREE.Mesh.prototype.raycast = acceleratedRaycast;
}

/** Lazily compute BVH acceleration trees on all non-skinned meshes under `root`. */
export function ensureObjectBvh(root: THREE.Object3D, preserveIndex = false): void {
  installMeshBvh();
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || obj instanceof THREE.SkinnedMesh) return;
    const geo = obj.geometry as THREE.BufferGeometry & { boundsTree?: unknown; computeBoundsTree?: typeof computeBoundsTree };
    if (!geo || geo.boundsTree || !geo.attributes?.position) return;
    if (geo.attributes.position.count < 24) return;
    try {
      geo.computeBoundsTree?.(preserveIndex ? { indirect: true } : undefined);
    } catch {
      // Ignore non-indexed or exotic geometries safely
    }
  });
}
