"""Use original OSM tags stripped by the old tile exporter to suppress non-surface buildings."""
import gzip, json, sys
from pathlib import Path
import osmium
from shapely.geometry import Polygon, box
from shapely.strtree import STRtree

hidden=set()
for way in osmium.FileProcessor(sys.argv[1],osmium.osm.WAY).with_filter(osmium.filter.KeyFilter('building')):
    t=way.tags
    if (t.get('location')=='underground' or
        t.get('building:levels')=='0' and t.get('layer','').startswith('-') or
        t['building'] in ('demolished','razed','no','underground')):
        hidden.add(way.id)
root=Path('client/public/world2/cities/full/tiles')
matches={}
for path in root.glob('*.gz'):
    data=json.load(gzip.open(path))
    for b in data['buildings']:
        if b['osmId'] in hidden:
            matches[b['osmId']]=b['footprint']
# A static GLB cut must never tear out another structure occupying the same space.
cuts=[]
for oid,ring in matches.items():
    bounds=Polygon(ring).bounds
    if not bounds: continue
    x,z,x2,z2=bounds
    if max(x2-x,z2-z)>180: continue
    others=[]
    for i in range(int(x//2000),int(x2//2000)+1):
        for j in range(int(z//2000),int(z2//2000)+1):
            f=root/f'{i}_{j}.json.gz'
            if not f.exists(): continue
            others.extend(Polygon(b['footprint']) for b in json.load(gzip.open(f))['buildings']
                          if b['osmId'] not in hidden and len(b['footprint'])>=3)
    if not len(STRtree(others).query(box(*bounds),predicate='intersects')):
        cuts.append(dict(minX=x,minZ=z,maxX=x2,maxZ=z2))
print(len(matches),len(cuts))
Path('client/src/world2/data/undergroundBuildings.json').write_text(json.dumps(
    dict(ids=sorted(matches),cuts=sorted(cuts,key=lambda a:a['minX'])),separators=(',',':'))+'\n')
