"""Audit full-world road tunnel inventory and generate the local runtime terrain hints.
Run from repository root with the same Guangdong PBF used by build_drive_tunnels.py.
"""
import collections, csv, gzip, json, math, sys
from pathlib import Path
import numpy as np
import osmium
import shapely as shp

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from tools.terrain.build_dem_tiles import load_hgt

CITIES = ROOT / 'client/public/world2/cities'
DATA = ROOT / 'client/src/world2/data'
REPORT = ROOT / 'reports/world2/driving/tunnels'
MOTOR = {'motorway','trunk','primary','secondary','tertiary','residential','unclassified','service','living_street'}
SPECIAL = {263954726,293134835,929778930,929778933}


def read(path):
    with gzip.open(path) as f:
        return json.load(f)


def collect(pbf):
    source, tracks = {}, []
    processor = osmium.FileProcessor(str(pbf)).with_locations().with_filter(
        osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.KeyFilter('tunnel','railway','covered'))
    for way in processor:
        t = way.tags
        rail = t.get('railway') in ('rail','light_rail','subway','tram') and t.get('tunnel','no') == 'no'
        if not rail and not (t.get('highway') and ('tunnel' in t or 'covered' in t)):
            continue
        pts = [[round((n.lon-113.9515)*111320*math.cos(math.radians(22.54875)),2),
                round((22.54875-n.lat)*111320,2)] for n in way.nodes if n.location.valid()]
        if len(pts)<2:
            continue
        if rail:
            tracks.append(pts)
        else:
            source[way.id] = [dict(t),pts]
    roads, water, buildings, lines = {}, {}, {}, {}
    for path in sorted((CITIES/'full/tiles').glob('*.json.gz')):
        data=read(path)
        for u in data.get('underground',[]):
            if u['kind']=='road_tunnel' and len(u.get('points',[]))>=2:
                lines[u['osmId']]=u
        if not any(u['kind']=='road_tunnel' for u in data.get('underground',[])):
            continue
        for r in data['roads']:
            if r['kind'].split('_')[0] in MOTOR and len(r['points'])>=2:
                roads[r['id']]=[r['points'],r.get('layer',0),r.get('bridge') not in (None,'no',False)]
        for r in data.get('waterways',[]):
            if len(r['points'])>=2 and r['kind'] in ('river','canal','tidal_channel'):
                water[r['id']]=r['points']
        for b in data['buildings']:
            if len(b['footprint'])>=3:
                buildings[b['id']]=b['footprint']
    return dict(source=source,tracks=tracks,roads=roads,water=water,buildings=buildings,lines=lines)


if __name__=='__main__' and '--collect' in sys.argv:
    with gzip.open(sys.argv[3],'wt',compresslevel=1) as f:
        json.dump(collect(sys.argv[1]),f,separators=(',',':'))
    sys.exit(0)


def terrain_index():
    rasters = {}
    def height(x,z):
        lat,lon=22.54875-z/111320,113.9515+x/(111320*math.cos(math.radians(22.54875)))
        a,b=math.floor(lat),math.floor(lon)
        if (a,b) not in rasters:
            rasters[a,b]=load_hgt(a,b,{})
        return rasters[a,b][round((a+1-lat)*3600)*3601+round((lon-b)*3600)]
    return height


def audit(data):
    source=data['source']
    lines=data['lines']
    delta=json.loads((DATA/'zhuhaiTunnels.json').read_text())
    for i in delta['retired']: data['roads'].pop('r'+str(i),None)
    for r in delta['roads']:
        data['roads'][r['id']]=[r['points'],r['layer'],False]
    mapped=json.loads((DATA/'driveTunnels.json').read_text())
    mapped.extend(dict(ids=[b['osmId']],points=b['points']) for b in delta['bores'])
    regions={k:shp.unary_union([shp.Polygon(r).buffer(0) for r in d['outline']])
             for k,d in read(CITIES/'exploration/regions.json.gz').items()}
    for region in regions.values():
        shp.prepare(region)
    coast=read(CITIES/'bay-coast.json.gz')
    sea=shp.STRtree([shp.Polygon(poly[0],poly[1:]).buffer(0)
                     for cell in coast['cells'].values() for poly in cell[0] if len(poly[0])>=3])
    # Inland polygonal waterways often have no centreline and are
    # intentionally absent from the marine coastline layer.
    polygons={}
    for cell in json.loads((DATA/'bridgeReaches.json').read_text())['water'].values():
        for area in cell:
            polygons[area['id']]=area
    cells=set()
    for item in mapped:
        xs,zs=zip(*item['points'])
        for i in range(math.floor(min(xs)/2000),math.floor(max(xs)/2000)+1):
            for j in range(math.floor(min(zs)/2000),math.floor(max(zs)/2000)+1):
                cells.add((i,j))
    for i,j in sorted(cells):
        path=CITIES/'full/tiles'/f'{i}_{j}.json.gz'
        if not path.exists(): continue
        for area in read(path).get('greenAreas',[]):
            if area['kind']=='water' and len(area['footprint'])>=3:
                polygons[area['id']]=area
    inland=shp.STRtree([shp.Polygon(a['footprint'],a.get('holes')).buffer(0) for a in polygons.values()])
    rivers=shp.STRtree([shp.LineString(p) for p in data['water'].values()])
    rail=shp.STRtree([shp.LineString(p) for p in data['tracks']])
    ignore={'b'+str(i) for i in json.loads((DATA/'undergroundBuildings.json').read_text())['ids']+[548648190]}
    footprints=[(i,p) for i,p in data['buildings'].items() if i not in ignore]
    buildings=shp.STRtree([shp.Polygon(p).buffer(0) for i,p in footprints])
    road_info=list(data['roads'].values())
    roads=shp.STRtree([shp.LineString(r[0]) for r in road_info])
    endpoints=set(tuple(pt) for r in road_info for pt in r[0])
    # Use the actual motor-way nodes on BOTH sides of each mouth.
    # Do not extend a tunnel tangent through an unrelated building.
    from shapely.ops import substring
    street_ends=collections.defaultdict(list)
    for rid,(pts,layer,bridge) in data['roads'].items():
        # A ramp or an underground continuation ending at the exact
        # same OSM node is valid too. Do not use mere 2D intersections.
        for seg in (pts,pts[::-1]):
            street_ends[tuple(seg[0])].append((rid,seg))
    cuts=[]
    def gaps(row):
        for pts in (row['points'],row['points'][::-1]):
            mouth=tuple(pts[0])
            approaches=street_ends.get(mouth)
            if not approaches: continue
            start=shp.LineString(pts)
            a=start.interpolate(6)
            def alignment(road):
                b=road.interpolate(min(6,road.length))
                return ((b.x-mouth[0])*(a.x-mouth[0])+(b.y-mouth[1])*(a.y-mouth[1]))/max(.01,b.distance(shp.Point(mouth))*6)
            links=[(rid,shp.LineString(v)) for rid,v in approaches]
            rid,link=min(links,key=lambda r:alignment(r[1]))
            if alignment(link)>-.25: continue
            corridor=shp.LineString(list(substring(link,12,0).coords)[:-1]+list(substring(start,0,7).coords))
            if not corridor.is_simple: continue
            hits=buildings.query(corridor,predicate='dwithin',distance=1.3)
            if not len(hits): continue
            cuts.append(dict(road=rid,bore=row['ids'][0],buildings=sorted(footprints[i][0] for i in hits),
                             width=row['lanes']*3.4+1,
                             points=[[round(x,3),0,round(z,3)] for x,z in corridor.coords]))
    height=terrain_index()
    def region_at(line):
        pt=line.interpolate(.5,normalized=True)
        return '+'.join(k for k,obj in regions.items() if obj.contains(pt)) or 'outside'
    def inspect(ids,pts,status):
        line=shp.LineString(pts)
        length=line.length
        name=next((source[str(i)][0][key] for key in ('tunnel:name','name') for i in ids
                   if str(i) in source and source[str(i)][0].get(key)), '')
        t=source.get(str(ids[0]),[{}])[0]
        step=max(4,math.ceil(length/25))
        samples=shp.line_interpolate_point(line,np.linspace(0,1,step+1),normalized=True)
        h=[height(x,y) for x,y in shp.get_coordinates(samples)]
        # A single radar return from a tower is not evidence of a ridge.
        crest=0
        if min(h)>-32000 and step>=6:
            excess=[v-h[0]-(h[-1]-h[0])*j/step for j,v in enumerate(h)]
            crest=max(0,max(min(excess[j-1:j+2]) for j in range(2,step-1)))
        sea_pts=set(sea.query(samples,predicate='within')[0].tolist())
        inland_pts=set(inland.query(samples,predicate='within')[0].tolist())
        fresh=round(sum(j in inland_pts for j in range(1,step))*length/step)
        wet=round(sum(j in sea_pts for j in range(1,step))*length/step)
        across=bridges=0
        for j in roads.query(line,predicate='crosses'):
            layer,bridge=road_info[j][1:]
            if bridge or (layer or 0)>0:
                bridges+=1
            elif not layer:
                across+=1
        river=len(rivers.query(line,predicate='crosses'))
        train=len(rail.query(line,predicate='crosses'))
        bases=buildings.query(line,predicate='intersects')
        # Names can refer to a long route even on its dry approach. Only
        # water masks and explicit project references establish crossings.
        project=''
        if ids[0] in (41888399,41888392): project='hk-1895'
        elif ids[0] in (160554419,288198074): project='hk-td-cwb'
        elif ids[0] in (886876957,886876958): project='sasac-35356969'
        elif ids[0] in (1582915779,1582915780): project='hizh-20260128'
        elif ids[0] in (1582915785,1582915786): project='hizh-20260920'
        elif ids[0] in (689375219,1299456304): project='sz-10662561'
        elif ids[0] in (888688801,888688804): project='hk-20201218'
        elif ids[0] in (1080261824,293134831): project='hzmb-main'
        if project=='hk-1895': kind='ridge'
        elif project=='sasac-35356969': kind='ridge-and-river'
        elif project in ('sz-10662561','hk-20201218','hzmb-main'): kind='water'
        # A level street crossing or a surface rail line still needs clearance
        # on flat land. Do not flatten such cases on DEM evidence alone.
        elif ids[0] in (1582915779,1582915780,1582915785,1582915786): kind='underpass'
        elif t.get('tunnel')=='building_passage': kind='building'
        elif t.get('tunnel') in ('no','culvert'): kind='non-road-bore'
        elif t.get('service')=='parking_aisle': kind='parking-aisle'
        elif (wet>=50 and len(sea_pts)>=3): kind='water'
        elif fresh>=50 and len(inland_pts)>=3: kind='river'
        elif crest>=16 and length>=140 and (not len(bases) or crest>=40): kind='ridge'
        elif river and length>=150: kind='river'
        elif across or train: kind='underpass'
        elif len(bases) or t.get('covered')=='yes': kind='covered'
        elif bridges: kind='bridge'
        else: kind='unresolved'
        flags=[]
        if any((math.dist(a,b)**2+math.dist(b,c)**2-math.dist(a,c)**2)>math.dist(a,b)*math.dist(b,c)
               for a,b,c in zip(pts,pts[1:],pts[2:])): flags.append('tight-return')
        if any(t.get(a) in ('private','permit','no') for a in ('access','motor_vehicle','vehicle','motorcar')):
            flags.append('restricted')
        if sea_pts.intersection({0,step}): flags.append('wet-end')
        if buildings.query(line.boundary,predicate='intersects').size: flags.append('building-end')
        if min(h)<-32000: flags.append('dem-void')
        if t.get('location')=='surface' or str(t.get('layer','')).isdigit(): flags.append('check-layer')
        if kind in ('water','river','underpass') and length<250: flags.append('short-cover')
        if kind=='ridge' and (river or train or len(bases)): flags.append('multiple-signals')
        if kind=='unresolved': flags.append('no-confirmed-cover')
        return dict(region=region_at(line),ids='|'.join(map(str,ids)),name=name,status=status,kind=kind,
                    length=round(length),startDEM=h[0],endDEM=h[-1],peakDEM=max(h),relief=round(crest),sea=wet,inland=fresh,rivers=river,roads=across,rail=train,
                    bridges=bridges,buildings=len(bases),layer=t.get('layer',''),project=project,flags='|'.join(flags))
    results=[]
    hints={}
    seen=set()
    for item in mapped:
        rec=inspect(item['ids'],item['points'],'mapped' if str(item['ids'][0]) in lines else 'updated')
        gaps(item)
        seen.update(map(str,item['ids']))
        results.append(rec)
        hints[item['ids'][0]]=rec['kind']
    for k,v in lines.items():
        if k in seen: continue
        t=source.get(k,[{}])[0]
        if int(k) in (1499019027,1499019028): status='superseded'
        elif int(k) in SPECIAL: status='bespoke'
        elif not t: status='no-source-match'
        elif t.get('tunnel')!='yes': status='other-tag'
        elif t.get('highway','').split('_')[0] not in MOTOR: status='nonmotor-or-construction'
        elif any(t.get(a) in ('private','permit','no') for a in ('access','vehicle','motor_vehicle','motorcar')): status='restricted'
        elif tuple(v['points'][0]) not in endpoints or tuple(v['points'][-1]) not in endpoints: status='check-connections'
        elif shp.LineString(v['points']).length<60: status='short'
        else: status='check-junction-or-overlap'
        results.append(inspect([int(k)],v['points'],status))
    for k,(t,pts) in source.items():
        if k in seen or k in lines or t.get('tunnel')!='yes' or t['highway'].split('_')[0] not in MOTOR: continue
        if region_at(shp.LineString(pts))!='outside':
            results.append(inspect([int(k)],pts,'absent-from-tiles'))
    REPORT.mkdir(parents=True,exist_ok=True)
    with (REPORT/'terrain.csv').open('w') as f:
        writer=csv.DictWriter(f,fieldnames=results[0].keys(),lineterminator='\n')
        writer.writeheader()
        writer.writerows(results)
    print(collections.Counter(r['status'] for r in results))
    print(collections.Counter(hints.values()))
    print(len(cuts),'passages')
    (DATA/'tunnelCuts.json').write_text(json.dumps(cuts,separators=(',',':'))+'\n')
    (DATA/'tunnelTerrain.json').write_text(json.dumps(hints,separators=(',',':'))+'\n')


if __name__=='__main__':
    audit(read(sys.argv[1]) if sys.argv[1].endswith('.gz') else collect(sys.argv[1]))
