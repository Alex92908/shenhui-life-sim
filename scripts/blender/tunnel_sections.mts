// Feed exactly the same station coordinates to Blender and Rapier.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { roadTunnel, sharedSaiVan } from "../../client/src/world2/render/roadTunnel";
const result = [];
for (const key of ["-1_14","-22_20"]) {
  const tile = JSON.parse(gunzipSync(readFileSync("client/public/world2/cities/full/tiles/"+key+".json.gz")).toString());
  for (const feature of tile.underground) {
    const t = feature.osmId === 929778930 ? sharedSaiVan(tile.underground) : roadTunnel(feature);
    if (t) result.push({ ...t.spec, lanes:t.width===9.2 ? 2 : t.spec.lanes, width:t.width, points:t.points, heights:t.heights });
  }
}
console.log(JSON.stringify(result));
