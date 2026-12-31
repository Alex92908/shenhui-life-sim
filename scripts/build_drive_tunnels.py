"""Match mapped tunnels to actual game roads. Run with the Guangdong OSM PBF as argv[1]."""
import collections
import gzip, json, math, sys
from pathlib import Path
import osmium
from shapely import LineString, STRtree

tiles = sorted(Path('client/public/world2/cities/full/tiles').glob('*.json.gz'))
lines = {}
endpoints = set()
for file in tiles:
    data = json.load(gzip.open(file))
    for u in data.get('underground',[]):
        if u['kind']=='road_tunnel' and len(u.get('points',[]))>=2:
            lines[u['osmId']]=u
    for road in data['roads']:
        if road['kind'] in ('footway','path','steps','pedestrian','cycleway','track','construction','proposed','bridleway'): continue
        for pt in road['points']:
            endpoints.add(tuple(pt))

tags={}
if sys.argv[1].endswith('.json'):
    tags = {int(k):v for k,v in json.load(open(sys.argv[1])).items()}
else:
    for w in osmium.FileProcessor(sys.argv[1]).with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.KeyFilter('tunnel')):
        if w.id in lines: tags[w.id]=dict(w.tags)
edges=collections.defaultdict(list)
for i,u in lines.items():
    t=tags.get(i,{})
    if i in (929778930,929778933,293134835,263954726) or t.get('tunnel')!='yes': continue
    if t.get('highway','').split('_')[0] not in ('motorway','trunk','primary','secondary','tertiary','residential','unclassified','service'): continue
    if any(t.get(k) in ('no','private','permit') for k in ('access','motorcar','motor_vehicle','vehicle')):continue
    for p in [u['points'][0],u['points'][-1]]: edges[tuple(p)].append(i)
seen=set()
tunnels=[]
for a in sorted(edges):
    if len(edges[a])!=1 or a not in endpoints: continue
    ids=[]; pts=[]; p=a
    while True:
        fresh=[i for i in edges[p] if i not in seen]
        if len(fresh)!=1: break
        i=fresh[0]; seen.add(i); ids.append(i)
        path=lines[i]['points']
        if tuple(path[0])!=p:path=path[::-1]
        for v in path:
            if not pts or pts[-1]!=v:pts.append(v)
        p=tuple(path[-1])
        if len(edges[p])!=2: break
    if not ids or p not in endpoints or len(edges[p])!=1 or p==a:continue
    length=sum(math.dist(x,y) for x,y in zip(pts,pts[1:]))
    if length<60:continue
    t=tags[ids[0]]
    raw=t.get('lanes','')
    lanes=min(5,max(1,int(raw))) if raw.isdecimal() else (1 if t.get('oneway')=='yes' and t['highway']=='service' else 2)
    tunnels.append(dict(ids=ids,points=pts,lanes=lanes))
# Reject overlapping mouths and self-crossings. Surface and underground
# crossings in the middle of the bore are unaffected by this check.
shapes=[LineString(t["points"]) for t in tunnels]
index=STRtree(shapes)
def clear(i):
    shape=shapes[i]
    if not shape.is_simple or shape.boundary.is_empty: return False
    for j in index.query(shape.boundary,predicate='dwithin',distance=20):
        if i!=j and shape.boundary.distance(shapes[j]) < (tunnels[i]['lanes']+tunnels[j]['lanes'])*1.7+1.4:
            return False
    return True
tunnels=[t for i,t in enumerate(tunnels) if clear(i)]
from tunnel_alignment import align, include_crossings, include_mainlines
tunnels=list(align(tunnels,lines,tags,endpoints))
include_crossings(tunnels,lines,tags,endpoints)
include_mainlines(tunnels,lines,tags,endpoints)
print(len(lines),len(tunnels),sum(len(v['ids']) for v in tunnels))
out=Path('client/src/world2/data/driveTunnels.json')
out.write_text(json.dumps(tunnels,separators=(',',':'))+'\n')
