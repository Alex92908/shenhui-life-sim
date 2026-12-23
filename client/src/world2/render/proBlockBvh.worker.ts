import { BufferAttribute, BufferGeometry } from "three";
import { MeshBVH } from "three-mesh-bvh";

interface RoofMeshRequest {
  position: Float32Array;
  index: Uint16Array | Uint32Array | null;
  groups: BufferGeometry["groups"];
}

self.onmessage = ({ data }: MessageEvent<RoofMeshRequest>) => {
  try {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(data.position, 3));
    if (data.index) geometry.setIndex(new BufferAttribute(data.index, 1));
    geometry.groups = data.groups;
    const result = MeshBVH.serialize(new MeshBVH(geometry, { indirect: true }), { cloneBuffers: false });
    // Let the worker release its input position and index copies after building the tree.
    const transfers = [...result.roots];
    const indirect = result.indirectBuffer?.buffer;
    if (indirect instanceof ArrayBuffer) transfers.push(indirect);
    self.postMessage({ ...result, index: null }, { transfer: transfers });
  } catch {
    self.postMessage(null);
  }
};
