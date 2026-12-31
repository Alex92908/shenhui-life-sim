"""December 2026 OSM change set for the two Zhuhai Avenue underpasses.
Retain the mapped surface slip roads and the separate Shuanghu flyover.
"""
import json, math
from pathlib import Path

DATA = Path(__file__).resolve().parents[1]/'client/src/world2/data'
BORES = (1582915779,1582915780,1582915785,1582915786)
ROADS = (309722310,309722313,309722314,563891398,824133760,824133761,824234489,877276650,
         877276653,891958836,891958844,891958845,892740444,1019733374,1352279002,1425485973,
         1425485974,1425485980,1482377547,1499019027,1499019028,1582915777,1582915778,
         1582915781,1582915782,1582915783,1582915784)
RETIRED = (1204412807,1425485979,1425485981,1425485982)


def write_update(source):
    roads,bores=[],[]
    for i in (*BORES,*ROADS):
        t,points=source[str(i)]
        record=dict(osmId=i,points=points,name=t.get('name'),lanes=int(t['lanes']) if t.get('lanes','').isdigit() else None)
        if i in BORES:
            assert t['tunnel']=='yes' and record['lanes']==3
            bores.append(dict(record,id='ug'+str(i),kind='road_tunnel',layer=int(t.get('layer',-1))))
        else:
            assert 'tunnel' not in t
            roads.append(dict(record,id='r'+str(i),kind=t['highway'],layer=int(t.get('layer',0)),
                              oneway={'yes':1,'-1':-1}.get(t.get('oneway'),0)))
    for b in bores:
        assert any(r['points'][-1]==b['points'][0] for r in roads)
        assert any(r['points'][0]==b['points'][-1] for r in roads)
    cells={}
    for r in roads+bores:
        xs,zs=zip(*r['points'])
        for x in range(math.floor(min(xs)/2000),math.floor(max(xs)/2000)+1):
            for z in range(math.floor(min(zs)/2000),math.floor(max(zs)/2000)+1):
                cells.setdefault(f'{x},{z}',[]).append(r['osmId'])
    (DATA/'zhuhaiTunnels.json').write_text(json.dumps(dict(roads=roads,bores=bores,cells=cells,retired=RETIRED),
                                                       ensure_ascii=False,separators=(',',':'))+'\n')


if __name__=='__main__':
    import sys, osmium
    source={}
    for w in osmium.FileProcessor(sys.argv[1]).with_locations().with_filter(
            osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.IdFilter([*BORES,*ROADS])):
        source[str(w.id)]=[dict(w.tags),[[round((n.lon-113.9515)*111320*math.cos(math.radians(22.54875)),2),
                                        round((22.54875-n.lat)*111320,2)] for n in w.nodes]]
    write_update(source)
