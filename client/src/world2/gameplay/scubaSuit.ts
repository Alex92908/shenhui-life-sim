import * as THREE from "three";

/** Keep the existing skinned surface at elbows and knees. The fitted suit
 * overlays it, and the same neoprene material covers any exposed joint. */
export function fitScubaUnderlayer(mesh: THREE.SkinnedMesh): THREE.BufferGeometry | null {
  const source = mesh.geometry;
  const joints = source.getAttribute("skinIndex");
  const weights = source.getAttribute("skinWeight");
  if (!joints || !weights || Array.isArray(mesh.material)) return null;

  const exposed = mesh.skeleton.bones.map((bone) =>
    /Head|Neck|Eye|Jaw|Hand/i.test(bone.name));
  const lanes = ["getX", "getY", "getZ", "getW"] as const;
  const keepSkin = new Uint8Array(joints.count);
  for (let vertex = 0; vertex < joints.count; vertex++) {
    let exposedWeight = 0;
    for (const lane of lanes) {
      if (exposed[joints[lane](vertex)]) exposedWeight += weights[lane](vertex);
    }
    keepSkin[vertex] = Number(exposedWeight >= 0.60);
  }

  const index = source.index;
  const skin: number[] = [], suit: number[] = [];
  for (let i = 0; i + 2 < (index?.count ?? joints.count); i += 3) {
    const a = index?.getX(i) ?? i;
    const b = index?.getX(i + 1) ?? i + 1;
    const c = index?.getX(i + 2) ?? i + 2;
    (keepSkin[a]! + keepSkin[b]! + keepSkin[c]! >= 2 ? skin : suit).push(a, b, c);
  }
  if (!suit.length) return null;
  const geometry = source.clone();
  geometry.setIndex([...skin, ...suit]);
  geometry.clearGroups();
  geometry.addGroup(0, skin.length, 0);
  geometry.addGroup(skin.length, suit.length, 1);
  return geometry;
}
