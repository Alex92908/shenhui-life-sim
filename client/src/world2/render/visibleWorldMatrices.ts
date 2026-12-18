import { Object3D } from "three";

/** Mirrors Object3D's matrix update for the visible render tree. Shadow and
 * color passes both skip hidden subtrees, which can hold thousands of meshes. */
export function updateVisibleWorldMatrices(object: Object3D, force = false): void {
  if (!object.visible) {
    // An inherited transform change still needs to reach this subtree when
    // it is shown again, including children with frozen local transforms.
    if (force) object.matrixWorldNeedsUpdate = true;
    return;
  }
  if (object.updateMatrixWorld !== Object3D.prototype.updateMatrixWorld) {
    // SkinnedMesh and Camera maintain additional derived matrices.
    object.updateMatrixWorld(force);
    return;
  }
  if (object.matrixAutoUpdate) object.updateMatrix();
  if (object.matrixWorldNeedsUpdate || force) {
    if (object.matrixWorldAutoUpdate) {
      if (object.parent) object.matrixWorld.multiplyMatrices(object.parent.matrixWorld, object.matrix);
      else object.matrixWorld.copy(object.matrix);
    }
    object.matrixWorldNeedsUpdate = false;
    force = true;
  }
  for (const child of object.children) updateVisibleWorldMatrices(child, force);
}
