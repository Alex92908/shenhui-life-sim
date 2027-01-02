"""Match the shipped passenger tracks to real rail ways. Never convert layers to metres.
Usage: python3 scripts/audit_rail_cover.py guangdong-261202.osm.pbf --write
"""
import csv, gzip, json, math, sys
from pathlib import Path
import osmium
import shapely as shp
import numpy as np
from shapely.ops import substring
from rail_cover_evidence import apply_evidence
from audit_tunnel_terrain import CITIES, REPORT, DATA, read, terrain_index


def ways(pbf):
    processor = osmium.FileProcessor(pbf).with_locations().with_filter(
        osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.KeyFilter('railway'))
    for w in processor:
        if w.tags.get('railway') not in ('rail','subway','tram','monorail','light_rail'):
            continue
        pts=[[round((n.lon-113.9515)*111320*math.cos(math.radians(22.54875)),2),
              round((22.54875-n.lat)*111320,2)] for n in w.nodes if n.location.valid()]
        if len(pts)>1:
            yield w.id,dict(w.tags),pts


def cover(t):
    tube=t.get('tunnel') in ('yes','subway','railway') or t.get('location')=='underground'
    bridge=t.get('bridge','no')!='no' or t.get('location')=='elevated'
    if tube and bridge:
        return '?'
    if tube:
        return 'U'
    if bridge:
        return 'B'
    if t.get('tunnel')=='no' or t.get('location') in ('surface','overground','outdoor'):
        return 'S'
    return '?'


def main(source):
    # A station point is sometimes projected part way along an edge. Require
    # BOTH ends to lie on the same segment within the map rounding tolerance.
    segments, tags=[],[]
    alignments={}
    for ident,t,pts in source:
        alignments[ident]=shp.LineString(pts)
        for a,b in zip(pts,pts[1:]):
            if a==b:
                continue
            segments.append(shp.LineString([a,b]))
            tags.append((ident,cover(t)))
    index=shp.STRtree(segments)
    height=terrain_index()
    coast=read(CITIES/'bay-coast.json.gz')
    water={a['id']:a for cell in json.loads((DATA/'bridgeReaches.json').read_text())['water'].values() for a in cell}
    sea=shp.STRtree([shp.Polygon(poly[0],poly[1:]).buffer(0) for cell in coast['cells'].values()
                     for poly in cell[0] if len(poly[0])>=3]+
                    [shp.Polygon(a['footprint'],a.get('holes')).buffer(0) for a in water.values()])
    rows=[]
    for region in 'gz sz dg fs zh zs jm hz zq hk mo'.split():
        file=CITIES/('shenzhen-metro-access.json.gz' if region=='sz' else 'transit/'+region+'-rail.json.gz')
        pack=read(file)
        records={}
        for name,(primary,points) in pack['connections'].items():
            for service,path in [(primary,points),*pack.get('parallelConnections',{}).get(name,{}).items()]:
                line=shp.LineString([p[:2] for p in path])
                vertices=shp.points(shp.get_coordinates(line))
                matches=[set() for _ in vertices]
                for v,k in zip(*index.query(vertices,predicate='dwithin',distance=.025)):
                    matches[v].add(k)
                aligned=[path[0]]
                codes=[]
                ids=[]
                length={k:0 for k in 'UBS?'}
                for i,(a,b) in enumerate(zip(path,path[1:])):
                    sources={tags[j] for j in matches[i]&matches[i+1]}
                    # The legacy export sometimes drops a track vertex by a
                    # station. Restore intermediate nodes only on one unique
                    # simple OSM way, never snap to a nearest parallel track.
                    inner=[]
                    if not sources:
                        candidates={tags[j] for j in matches[i]} & {tags[j] for j in matches[i+1]}
                        if len(candidates)==1:
                            way,code=next(iter(candidates))
                            curve=alignments[way]
                            start,end=curve.project(vertices[i]),curve.project(vertices[i+1])
                            if curve.is_simple and 0<abs(end-start)<=1.1*math.dist(a[:2],b[:2]):
                                arc=substring(curve,start,end)
                                for x,z in list(arc.coords)[1:-1]:
                                    if min(math.dist((x,z),p[:2]) for p in (a,b))<.25:
                                        continue
                                    f=arc.project(shp.Point(x,z))/arc.length
                                    inner.append([x,z,round(a[2]*(1-f)+b[2]*f,3)])
                                sources=candidates
                    values={v for _,v in sources}
                    code=values.pop() if len(values)==1 else '?'
                    for point in [*inner,b]:
                        codes.append(code)
                        length[code]+=math.dist(aligned[-1][:2],point[:2])
                        aligned.append(point)
                    ids.extend(str(way) for way,_ in sorted(sources))
                path[:]=aligned
                line=shp.LineString([p[:2] for p in path])
                records.setdefault(name,{})[service]=''.join(codes)
                samples=shp.line_interpolate_point(line,np.linspace(0,1,max(2,math.ceil(line.length/25)+1)),normalized=True)
                heights=[height(x,z) for x,z in shp.get_coordinates(samples)]
                wet=len(set(sea.query(samples,predicate='intersects')[0]))
                rows.append([region,name,service,round(line.length),*[round(v) for v in length.values()],
                             min(heights),max(heights),wet,len(samples),''.join(codes),'|'.join(dict.fromkeys(ids))])
        if '--write' in sys.argv:
            # Keep the raw OSM audit independent of supplemental sources.
            pack['trackCover']=records
            apply_evidence(region, pack)
            raw=json.dumps(pack,ensure_ascii=False,separators=(',',':')).encode()
            file.write_bytes(gzip.compress(raw,mtime=0))
        group=[r for r in rows if r[0]==region]
        print(region,len(group),*[sum(r[i]>0 for r in group) for i in (4,5,7)],flush=True)
    REPORT.mkdir(parents=True,exist_ok=True)
    with (REPORT/'rail-cover.csv').open('w') as out:
        writer=csv.writer(out,lineterminator='\n')
        writer.writerow('region,pair,line,lengthM,tunnelM,bridgeM,openM,unknownM,minDEM,maxDEM,waterSamples,samples,edgeCover,ways'.split(','))
        writer.writerows(rows)


if __name__=='__main__':
    main(ways(sys.argv[1]))
