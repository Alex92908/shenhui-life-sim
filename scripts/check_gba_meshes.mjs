// Compare decoded above-ground vertices to the source footprints, independently of collision data.
// Run with node scripts/check_gba_meshes.mjs from the repository root.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
const read = path => readFileSync("client/public/" + path);
const lib = "standalone/node_modules/three/examples/jsm/libs/draco/gltf/";
const factory = new Function("require", "exports", "module", "__dirname", readFileSync(lib+"draco_wasm_wrapper.js","utf8")+";return DracoDecoderModule;");
import {createRequire} from "node:module";
const codec = await factory(createRequire(import.meta.url), {}, {}, lib)({wasmBinary: readFileSync(lib+"draco_decoder.wasm")});
const decoder = new codec.Decoder();
function vertices(meta, row) {
  const bytes = read(meta.url.split("?")[0]);
  const end = 20 + bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.subarray(20,end));
  const grid = new Map();
  const parcels = new Set();
  for (const mesh of doc.meshes) for (const primitive of mesh.primitives) {
    const ext = primitive.extensions.KHR_draco_mesh_compression;
    const view = doc.bufferViews[ext.bufferView];
    const start = end + 8 + (view.byteOffset || 0);
    const buffer = new codec.DecoderBuffer(), result = new codec.Mesh();
    buffer.Init(new Int8Array(bytes.buffer,bytes.byteOffset+start,view.byteLength),view.byteLength);
    const status = decoder.DecodeBufferToMesh(buffer,result);
    if (!status.ok() || !result.num_faces()) throw Error(meta.id);
    // Each baked parcel uses the same two-byte ID on its walls, cap and roof.
    // Check the compressed payload, since quantization can merge IDs.
    if (ext.attributes.TEXCOORD_1 == null) throw Error("Missing parcel channel " + meta.id);
    const parcel = decoder.GetAttributeByUniqueId(result, ext.attributes.TEXCOORD_1);
    const size = result.num_points()*2;
    const memory = codec._malloc(size*4);
    decoder.GetAttributeDataArrayForAllPoints(result, parcel, codec.DT_FLOAT32, size*4, memory);
    const uv = new Float32Array(codec.HEAPF32.buffer, memory, size);
    for (let i=0; i<size; i+=2) {
      const id = Math.round(uv[i]) + 256*Math.round(uv[i+1]);
      if (!(id >= 1 && id <= meta.buildingCount)) throw Error("Invalid parcel ID " + meta.id);
      parcels.add(id);
    }
    codec._free(memory);
    const attr = decoder.GetAttributeByUniqueId(result,ext.attributes.POSITION);
    const length = result.num_points()*3;
    const ptr = codec._malloc(length*4);
    decoder.GetAttributeDataArrayForAllPoints(result,attr,codec.DT_FLOAT32,length*4,ptr);
    const roof = doc.materials[primitive.material]?.name === "Pro_DarkRoof";
    const count = roof ? result.num_faces()*3 : 0;
    const indices = roof ? codec._malloc(count*4) : 0;
    if (roof && !decoder.GetTrianglesUInt32Array(result,count*4,indices)) throw Error(meta.id);
    // Acquire both views after allocations as WASM memory can grow.
    const a = new Float32Array(codec.HEAPF32.buffer,ptr,length);
    for(let i=0;i<length;i+=3) {
      if(a[i+1]<2) continue;
      const x=a[i]+meta.originX, z=a[i+2]+meta.originZ;
      const key=Math.floor(x)*1000000+Math.floor(z);
      if(!grid.has(key)) grid.set(key,[]);
      grid.get(key).push(x,z);
    }
    if (roof) {
      const faces = new Uint32Array(codec.HEAPF32.buffer, indices, count);
      for (let i=0; i<count; i+=3) {
        const p=3*faces[i], q=3*faces[i+1], r=3*faces[i+2];
        if (Math.abs(a[p+1]-a[q+1])+Math.abs(a[p+1]-a[r+1]) >= 0.01) continue;
        const up=(a[q+2]-a[p+2])*(a[r]-a[p])-(a[q]-a[p])*(a[r+2]-a[p+2]);
        // Ignore quantization slivers up to 0.1 square metres.
        if (up < -0.2) row.invertedRoofFaces++;
      }
      codec._free(indices);
    }
    codec._free(ptr);
    codec.destroy(buffer);
    codec.destroy(result);
  }
  if (parcels.size !== meta.buildingCount) throw Error("Merged parcels " + meta.id);
  return ([x,z])=>{
    for(let i=Math.floor(x)-1;i<=Math.floor(x)+1;i++) for(let j=Math.floor(z)-1;j<=Math.floor(z)+1;j++){
      const points=grid.get(i*1000000+j);
      if(points) for(let k=0;k<points.length;k+=2)
        if((points[k]-x)**2+(points[k+1]-z)**2<0.45**2) return true;
    }
    return false;
  };
}
const report = {};
for(const b of JSON.parse(read("models/world/pro-blocks/manifest.json")).blocks) {
  const row = report[b.region] ??= {decoded:0,checked:0,matched:0,invertedRoofFaces:0,gaps:[]};
  const matches = vertices(b, row);
  row.decoded++;
  const tile = JSON.parse(gunzipSync(read("world2/cities/full/tiles/"+b.id+".json.gz")));
  const missing = [];
  for (const building of tile.buildings) {
    row.checked++;
    const pts=building.footprint.slice();
    if(pts.length && pts[0][0]===pts.at(-1)[0] && pts[0][1]===pts.at(-1)[1]) pts.pop();
    if(pts.length>=3 && pts.filter(matches).length>=Math.ceil(pts.length*.75)) row.matched++;
    else missing.push(building.id);
  }
  if(missing.length) row.gaps.push([b.id,missing]);
}
codec.destroy(decoder);
console.log(JSON.stringify(report));
