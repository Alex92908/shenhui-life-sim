"""Extract missing Pearl River polygons and deck centre lines from the local OSM export."""
import gzip
import json
from pathlib import Path
import sqlite3
import sys

import shapely as sh
from shapely.affinity import affine_transform
from merge_gpkg_buildings_into_tiles import lonlat_to_enu

client = Path(__file__).resolve().parents[1] / "client"
db = sqlite3.connect(Path(sys.argv[1]).as_uri()+"?mode=ro", uri=True)
a, b = lonlat_to_enu(0, 0)
matrix = [lonlat_to_enu(1, 0)[0]-a, 0, 0, -111320, a, b]
water = {}
for osm_id, name, blob in db.execute("SELECT osm_id,name,geom FROM gis_osm_water_a_free WHERE length(geom)>900"):
    g = sh.from_wkb(blob[8+[0,32,48,48,64][(blob[3]>>1)&7]:])
    if g.area < .00005:
        continue
    g = affine_transform(g, matrix)
    for x,z in [(-64900,-62600),(-34806,-27467)]:
        if g.distance(sh.Point(x,z)) > 100:
            continue
        for i in range(x//2000-2,x//2000+3):
            for j in range(z//2000-1,z//2000+2):
                cell = sh.box(i*2000,j*2000,i*2000+2000,j*2000+2000)
                for k,part in enumerate(sh.get_parts(g.intersection(cell).simplify(.8))):
                    if part.geom_type != 'Polygon' or part.area < 1:
                        continue
                    key = f'{i},{j}'
                    water.setdefault(key,[]).append(dict(id=f'river-{osm_id}-{key}-{k}',osmId=int(osm_id),
                        name=name or '珠江',kind='water',footprint=list(part.exterior.coords),
                        holes=[list(r.coords) for r in part.interiors]))
db.close()
# Preserve centre lines for gameplay, but do not build a second pair of levees in open water.
outside = {}
mask = sh.union_all([sh.Polygon(a['footprint'],a['holes']) for areas in water.values() for a in areas])
for key in water:
    path = client / ('public/world2/cities/full/tiles/'+key.replace(',','_')+'.json.gz')
    if not path.exists():
        continue
    for way in json.load(gzip.open(path)).get('waterways',[]):
        if way['kind']!='river' or len(way['points'])<2:
            continue
        line = sh.LineString(way['points'])
        if line.intersection(mask).length > 10:
            outside[way['id']] = [list(part.coords) for part in sh.get_parts(line.difference(mask)) if part.length > 1]
print(list(outside))
decks = {}
for x,z in [(-65580,-62560),(-64052,-62849),(-34806,-27467),(-22607,29576),(-326,7056)]:
    path = client/f'public/world2/cities/full/tiles/{x//2000}_{z//2000}.json.gz'
    for r in json.load(gzip.open(path))['roads']:
        if not r.get('bridge') or len(r['points'])<2:
            continue
        line = sh.LineString(r['points'])
        if line.distance(sh.Point(x,z))>20:
            continue
        print(r['id'],r['name'])
        decks[r['id']] = dict(bounds=line.bounds,points=r['points'],y=5.3+(r['layer']-1)*4.8,
                              radius=1.6 if r['kind']=='footway' else 5.3)
print(list(water))
(client/'src/world2/data/bridgeReaches.json').write_text(json.dumps(dict(water=water,outside=outside,decks=list(decks.values())),ensure_ascii=False)+'\n')
