import { AnimationClip, Matrix4, SkinnedMesh } from "three";

/** SkeletonUtils.clone creates a Skeleton per glTF primitive. Three uploads
 * one palette per Skeleton per frame. Only reunite rigid sibling primitives
 * of this actor, before the renderer has allocated their bone textures. */
export function actorSkinRegistry(clips: readonly (AnimationClip | undefined)[]) {
  const animated = new Set<string>();
  for (const clip of clips) {
    for (const track of clip?.tracks ?? []) {
      const match = /(?:^|[/:])([^/:]*)\.(?:position|rotation|quaternion|scale|matrix)(?:\[.*\])?$/.exec(track.name);
      if (match) animated.add(match[1]!);
    }
  }
  const identity = new Matrix4();
  const owners: { mesh: SkinnedMesh; bind: Matrix4 }[] = [];
  return (mesh: SkinnedMesh) => {
    const skin = mesh.skeleton;
    if (!mesh.parent || !skin?.bones.length || !mesh.matrix.equals(identity)
        || animated.has(mesh.name) || animated.has(mesh.uuid)) return;
    for (const { mesh: owner, bind } of owners) {
      const other = owner.skeleton;
      if (owner.parent === mesh.parent && other.boneInverses === skin.boneInverses
          && bind.equals(mesh.bindMatrix) && other.bones.length === skin.bones.length
          && other.bones.every((bone, i) => bone === skin.bones[i])) {
        mesh.skeleton = other;
        return;
      }
    }
    // The local-space skinning patch resets the owner's bind matrix.
    owners.push({ mesh, bind: mesh.bindMatrix.clone() });
  };
}
