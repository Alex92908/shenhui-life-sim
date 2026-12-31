// Compare the mapped shells against the same road cuts used for street rendering.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { buildRoadCorridorGrid, overlapsCorridor, usableRoadParcel } from "../client/src/world2/render/gbaProBlocks";
import type { SliceCity } from "../client/src/world2/cityData";

const root="client/public/";
const {blocks}=JSON.parse(readFileSync(root+"models/world/pro-blocks/manifest.json","utf8"));
const counts: Record<string,{checked:number; overlap:number; retained:number; excluded:number}>={};
const seen=new Set<string>();
for (const {tx,tz,region} of blocks) {
  const file=root+"world2/cities/full/tiles/"+tx+"_"+tz+".json.gz";
  const tile: SliceCity=JSON.parse(gunzipSync(readFileSync(file)).toString());
  const grid=buildRoadCorridorGrid(tile.roads,0);
  const row=counts[region]??={checked:0,overlap:0,retained:0,excluded:0};
  for (const b of tile.buildings) {
    if(seen.has(b.id)) continue;
    seen.add(b.id);
    row.checked++;
    if(!overlapsCorridor(b.footprint,grid)) continue;
    row.overlap++;
    if(usableRoadParcel(b.footprint,grid)) row.retained++;
    else row.excluded++;
  }
}
console.log(JSON.stringify(counts,null,2));
