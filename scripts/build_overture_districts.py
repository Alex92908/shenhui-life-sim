"""Run after fetch_overture_districts.py with staging directory and Guangdong GeoPackage.
Only accept additional measured outlines on mapped urban land. Heights are estimates.
To preserve current outlines, pass a staging output directory and --extend.
Requires shapely 2, numpy, duckdb. Outputs a separate optional ODbL layer.
"""
from functools import lru_cache
import gzip, json, math, sqlite3, sys, uuid
from collections import defaultdict
from pathlib import Path
import duckdb
import numpy as np
import shapely as sh
from shapely.geometry import Polygon, LineString
from merge_gpkg_buildings_into_tiles import lonlat_to_enu

root=Path('client/public/world2/cities')
dest=Path(sys.argv[3]) if len(sys.argv)>3 else root/'overture'
dest.mkdir(exist_ok=True)
extend = '--extend' in sys.argv
if extend:
    assert len(sys.argv)==5 and sys.argv[4]=='--extend' and dest.resolve() != (root/'overture').resolve()
    assert not list(dest.glob('*.gz')), 'use an empty staging directory'
    regions=json.load(gzip.open(root/'exploration/regions.json.gz'))
    boundary=sh.unary_union([Polygon(r).buffer(0) for region in regions.values() for r in region['outline']])
    sh.prepare(boundary)
    previous={}
    oldids=set()
    for f in sorted((root/'overture').glob('*.json.gz')):
        rows=json.load(gzip.open(f))
        previous[f.name]=rows
        oldids.update(b['id'][3:] for b in rows)
    assert len(oldids)==sum(map(len,previous.values()))
    accepted=set()
    evidence=[]
cells=set(json.loads((root/'full/index.json').read_text())['cells'])
# Some harbours sit outside the GPKG inland water layer. Use the same
# polygon rings (including island holes) as the game's coast renderer.
coast = json.load(gzip.open(root/'bay-coast.json.gz'))
assert coast['cellSize'] == 2000
urban,blocked=[],[]
uses=[]
db=sqlite3.connect(Path(sys.argv[2]).resolve().as_uri()+'?mode=ro',uri=True)
for table in ('landuse','water','traffic','transport','natural','protected_areas','pois'):
    for kind,blob in db.execute(f'SELECT fclass,geom FROM gis_osm_{table}_a_free'):
        if not blob: continue
        if table == 'pois' and kind not in ('pitch','school','park','swimming_pool','playground','track',
            'kindergarten','graveyard','sports_centre','stadium','university','college','golf_course','zoo','garden'):
            continue
        offset=8+[0,32,48,48,64][(blob[3]>>1)&7]
        poly=sh.from_wkb(blob[offset:])
        if not poly.is_valid: continue
        if kind in ('commercial','residential','industrial','retail'): uses.append(kind)
        (urban if kind in ('commercial','residential','industrial','retail') else blocked).append(poly)
db.close()
land=sh.STRtree(urban)
exclusion=sh.STRtree(blocked)
candidates=defaultdict(list)
scale=np.array([111320*math.cos(math.radians(22.54875)),-111320])
origin=np.array([113.9515,22.54875])
sources = sorted(Path(sys.argv[1]).glob('ov*.parquet'))
if not {f'ov{i}.parquet' for i in (377,378,379)}.issubset({f.name for f in sources}):
    raise SystemExit('Expected all three district exports')
for source in sources:
    result=duckdb.connect().execute(f"""select id,geom from '{source}' where dataset='doi:10.5281/zenodo.8174931'
      and not is_underground order by id""")
    while rows:=result.fetchmany(20000):
        ids, blobs=zip(*rows)
        shapes=sh.from_wkb(blobs)
        valid=(sh.get_type_id(shapes)==3)&(sh.get_num_interior_rings(shapes)==0)&sh.is_valid(shapes)
        shapes=shapes[valid]
        ids=np.asarray(ids)[valid]
        allowed=np.ones(len(shapes),dtype=bool)
        allowed[exclusion.query(shapes,predicate='intersects')[0]]=False
        urban_mask=np.zeros(len(shapes),dtype=bool)
        inside, areas_idx=land.query(shapes,predicate='within')
        urban_mask[inside]=True
        if extend:
            # New infill requires an explicit land-use polygon and a source
            # footprint. Never infer a building from nearby streets alone.
            allowed &= urban_mask
            tags=defaultdict(set)
            for i,j in zip(inside,areas_idx):
                tags[i].add(uses[j])
        polys=sh.transform(shapes,lambda xy:(xy-origin)*scale)
        areas=sh.area(polys)
        allowed &= (areas>=64)&(areas<=12000)&(2*areas>=3.6*sh.length(polys))
        for idx in np.flatnonzero(allowed):
            p=polys[idx]
            if extend:
                if str(ids[idx]) in oldids or len(tags[idx])!=1 or not boundary.contains(p): continue
                # Check the snapped geometry actually used for rendering.
                p=Polygon(np.round(sh.get_coordinates(p),2))
                if not p.is_valid or p.area<64 or 2*p.area < 3.6*p.length: continue
                footprint=sh.transform(p,lambda xy:xy/scale+origin)
                if len(exclusion.query(footprint,predicate='intersects')): continue
                if {uses[j] for j in land.query(footprint,predicate='within')}!=tags[idx]: continue
            a,b,c,d=p.bounds
            key=f'{math.floor(a/2000)},{math.floor(b/2000)}'
            if key not in cells or math.floor(a/2000)!=math.floor(c/2000) or math.floor(b/2000)!=math.floor(d/2000): continue
            if extend and min(a%2000,b%2000,2000-c%2000,2000-d%2000)<1.25: continue
            candidates[key].append((str(ids[idx]),p,next(iter(tags[idx])) if extend else urban_mask[idx]))
    result.close()
print('candidate cells',len(candidates),flush=True)
width={'motorway':18,'trunk':16,'primary':14,'secondary':10,'tertiary':8,'residential':7,
       'service':5,'footway':2.5,'path':2.5,'pedestrian':2.5}
@lru_cache(maxsize=48)
def obstacles_for(name):
    obstacles, streets, mapped = [], [], []
    for folder in ('full/tiles','neighborhood-buildings'):
        f=root/folder/name
        if not f.exists(): continue
        data=json.load(gzip.open(f))
        for b in data.get('buildings',[])+data.get('greenAreas',[]):
            ring=b['footprint']
            if len(ring)>=3:
                shape=Polygon(ring)
                obstacles.append(shape)
                if b.get('height',0)>2: mapped.append(shape)
        for r in data.get('roads',[])+data.get('waterways',[]):
            if len(r['points'])<2: continue
            w=r.get('widthM') or width.get(r['kind'],12)
            line=LineString(r['points'])
            obstacles.append(line.buffer(w/2+1.6,quad_segs=3))
            if r['kind'] in ('residential','tertiary','secondary','primary','unclassified','living_street','service'):
                streets.append(line)
    if extend:
        obstacles.extend(Polygon(b['footprint']) for b in previous.get(name,[]))
    return obstacles,streets,mapped

counts={}
for key,group in sorted(candidates.items()):
    streets,mapped=[],[]
    obstacles=[]
    i,j=map(int,key.split(','))
    for outer,*holes in coast['cells'].get(key,[[]])[0]:
        sea = Polygon(outer,holes)
        obstacles.append(sea if sea.is_valid else sh.make_valid(sea))
    for dx in (-1,0,1):
        for dz in (-1,0,1):
            name=f'{i+dx}_{j+dz}.json.gz'
            objects, segments, existing = obstacles_for(name)
            obstacles.extend(objects)
            streets.extend(segments)
            mapped.extend(existing)
    grid=sh.STRtree(obstacles)
    adjacent=sh.STRtree(streets)
    neighbours=sh.STRtree(mapped)
    overlaps=sh.STRtree([p for uid,p,urban in group])
    additions=[]
    for uid,p,urban in group:
        if len(grid.query(p,predicate='dwithin',distance=1.2)): continue
        if len(overlaps.query(p,predicate='dwithin',distance=1.2) if extend else overlaps.query(p,predicate='intersects'))>1: continue
        if extend:
            if uid in accepted: continue
            accepted.add(uid)
            evidence.append([key.replace(',','_'),uid,urban,round(p.area,1)])
        # For unlabelled land require independent evidence from a mapped
        # street, an existing built block and a cluster of measured rooftops.
        if not urban and (not len(adjacent.query(p,predicate='dwithin',distance=65))
            or not len(neighbours.query(p,predicate='dwithin',distance=160))
            or len(overlaps.query(p,predicate='dwithin',distance=45))<4): continue
        footprint=[[round(x,2),round(z,2)] for x,z in p.exterior.coords]
        levels=3 if p.area<450 else 4
        additions.append(dict(id='ov-'+uid,osmId=-(uuid.UUID(uid).int%(2**52)+1),kind="other",name=None,enterable=None,
                              levels=levels,height=round(3.35*levels,2),footprint=footprint))
    if additions:
        if extend: additions=previous.get(key.replace(',','_')+'.json.gz',[])+additions
        counts[key]=len(additions)
        buf=json.dumps(additions,separators=(',',':')).encode()
        (dest/(key.replace(',','_')+'.json.gz')).write_bytes(gzip.compress(buf,mtime=0))
if extend:
    import csv
    for name,rows in previous.items():
        counts.setdefault(name[:-8].replace('_',','),len(rows))
    assert sum(counts.values())==len(oldids)+len(evidence)
    with (dest/'added.csv').open('w') as f:
        writer=csv.writer(f,lineterminator='\n')
        writer.writerow(['tile','overtureId','parcelUse','areaM2'])
        writer.writerows(evidence)
    print('new outlines',len(accepted))
print(len(counts),sum(counts.values()))
(dest/'index.json' if len(sys.argv)>3 else Path('client/src/world2/data/overtureCells.json')).write_text(json.dumps(counts,sort_keys=True,indent=2)+'\n')
