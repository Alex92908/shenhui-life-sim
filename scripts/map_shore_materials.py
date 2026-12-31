"""Classify existing Bay coast edges against local Geofabrik polygons (OSM, ODbL)."""
import gzip
import json
from pathlib import Path
import sqlite3
import sys

import shapely as sh
from shapely.affinity import affine_transform
from merge_gpkg_buildings_into_tiles import lonlat_to_enu

root = Path(__file__).resolve().parents[1] / "client"
data = json.load(gzip.open(root / "public/world2/cities/bay-coast.json.gz"))
db = sqlite3.connect(Path(sys.argv[1]).resolve().as_uri()+"?mode=ro", uri=True)
a, b = lonlat_to_enu(0, 0)
matrix = [lonlat_to_enu(1, 0)[0]-a, 0, 0, -111320, a, b]
edges = []
points = []
for key, (sea, _) in data['cells'].items():
    for pi, polygon in enumerate(sea):
        for ri, ring in enumerate(polygon):
            for i, (p,q) in enumerate(zip(ring,ring[1:]),1):
                if any(p[j]==q[j] and p[j]%data['cellSize']==0 for j in [0,1]):
                    continue
                points.append(((p[0]+q[0])/2,(p[1]+q[1])/2))
                edges.append((f'{key}:{pi}:{ri}',i))
samples = sh.points(points)
result = {}
for label,table,kinds in [('sand','natural',('beach',)),('rock','natural',('cliff',)),('vegetation','landuse',('forest','heath','scrub'))]:
    areas=[]
    for (blob,) in db.execute(f"SELECT geom FROM gis_osm_{table}_a_free WHERE fclass in ({','.join('?'*len(kinds))})",kinds):
        offset=8+[0,32,48,48,64][(blob[3]>>1)&7]
        g=sh.from_wkb(blob[offset:])
        areas.append(affine_transform(g,matrix))
    hits = sh.STRtree(areas).query(samples,predicate='dwithin',distance=4)[0]
    print(label,len(set(hits)))
    for idx in sorted(set(hits)):
        key,i = edges[idx]
        result.setdefault(key,{}).setdefault(i,label)
db.close()
# Compact consecutive runs. Runtime matches indices only against the source Bay grid.
runs={}
for key,values in result.items():
    arr=runs[key]=[]
    for i,label in sorted(values.items()):
        if arr and arr[-1][2]==label and arr[-1][1]+1==i:
            arr[-1][1]=i
        else:
            arr.append([i,i,label])
(root/'src/world2/data/shoreMaterials.json').write_text(json.dumps(runs,separators=(',',':'))+'\n')
