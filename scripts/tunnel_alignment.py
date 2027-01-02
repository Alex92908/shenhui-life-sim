"""Orient chains using signed OSM direction, retaining original source nodes."""
import math


def align(chains, lines, tags, endpoints):
    for chain in chains:
        ids = chain['ids']
        points = chain['points']
        arrows = set()
        for i in ids:
            oneway = tags[i].get('oneway')
            if oneway not in ('yes','1','true','-1'):
                continue
            a,b=lines[i]['points'][0],lines[i]['points'][-1]
            arrows.add((points.index(a)<points.index(b)) != (oneway=='-1'))
        # Two one-way bores meeting the SAME surface road. A degree-2
        # underground node here is a portal, not a hairpin inside a mountain.
        if len(ids)==2 and len(arrows)==1:
            a,b=lines[ids[0]]['points'],lines[ids[1]]['points']
            joins={tuple(a[0]),tuple(a[-1])}&{tuple(b[0]),tuple(b[-1])}&endpoints
            if joins and all(tags[i].get('oneway')=='yes' for i in ids):
                j=points.index(list(next(iter(joins))))
                if 0<j<len(points)-1:
                    u,v,w=points[j-1:j+2]
                    if math.dist(u,w)<max(math.dist(u,v),math.dist(v,w)):
                        for i in ids:
                            yield dict(chain,ids=[i],points=lines[i]['points'])
                        continue
        if arrows=={False}:
            yield dict(chain,ids=ids[::-1],points=points[::-1])
        else:
            yield chain


def include_crossings(chains, lines, tags, endpoints):
    # Shenzhen-Zhongshan east interchange has submerged branch nodes.
    # The HZMB bores require a motor vehicle permit; like Scenic Hill these
    # are geometry for the driving simulator only, not public route advice.
    seen={i for c in chains for i in c['ids']}
    for ids in ([689375219,1299456285],[1299456304,791586523],[1080261824,165957815],[293134831]):
        if seen.intersection(ids):
            assert seen.issuperset(ids)
            continue
        pts=[]
        for i in ids:
            t=tags[i]
            assert t['tunnel']=='yes' and t['highway']=='motorway' and t.get('oneway')!='-1'
            p=lines[i]['points']
            assert not pts or pts[-1]==p[0]
            pts.extend(p[1:] if pts else p)
        assert tuple(pts[0]) in endpoints and tuple(pts[-1]) in endpoints
        assert len({tags[i]['lanes'] for i in ids})==1
        chains.append(dict(ids=ids,points=pts,lanes=int(tags[ids[0]]['lanes'])))


def include_mainlines(chains, lines, tags, endpoints):
    """Only through carriageways, never attach or invent a ramp at a fork."""
    from shapely import LineString, STRtree
    # Short enclosed links at surveyed bridge ends. Keep the original
    # direction, lane count and both shared street nodes. These ways were
    # omitted by the general 60 m import threshold.
    short_links = {429447771:'motorway', 429447772:'motorway',
                   1341278815:'motorway_link', 662187528:'primary'}
    routes = [[i] for i in short_links] + [
        [1505805202,915803934], [915803931,1220279342], [1220279341,915803928],
        [173087285,277041480], [245048427,277041483], [227759791,1467919582],
        [593103673,1234861220], [1234861221,593103674],
        [288198074,661231106,661231107,288198073],
        [160554419,288198075,681882509,668766253,863275805,863275804],
    ]
    used={i for chain in chains for i in chain['ids']}
    index=STRtree([LineString(c['points']) for c in chains])
    for ids in routes:
        if used.intersection(ids):
            assert used.issuperset(ids)
            continue
        points=[]
        sections=[]
        for i in ids:
            t=tags[i]
            assert t['tunnel']=='yes'
            if i in short_links:
                assert t['highway']==short_links[i] and t['oneway']=='yes'
                assert t['lanes'].isdigit() and len(ids)==1
            else:
                assert t['highway'] in ('trunk','motorway')
            assert not any(t.get(k) in ('private','no','permit') for k in ('vehicle','access','motorcar','motor_vehicle'))
            segment=lines[i]['points']
            if t.get('oneway')=='-1': segment=segment[::-1]
            assert not points or points[-1]==segment[0],ids
            if 'lanes' in t: sections.append([max(0,len(points)-1),int(t['lanes'])])
            points.extend(segment[1:] if points else segment)
        assert tuple(points[0]) in endpoints and tuple(points[-1]) in endpoints
        lanes=max(sections,key=lambda s:sum(1 for q in sections if q[1]==s[1]))[1]
        shape=LineString(points)
        assert shape.is_simple
        for j in index.query(shape.boundary,predicate='dwithin',distance=20):
            assert shape.boundary.distance(index.geometries[j])>=(lanes+chains[j]['lanes'])*1.7+1.4, ids
        record=dict(ids=ids,points=points,lanes=lanes)
        if len({v for _,v in sections})>1: record['sections']=sections
        chains.append(record)
        used.update(ids)
