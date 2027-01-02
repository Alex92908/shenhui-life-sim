"""Reconcile seeded heights against matching OSM ways. Re-bake changed Pro tiles afterwards.
python3 scripts/sync_tagged_floors.py path.osm.pbf --all > floors.csv
The --all mode requires matching geometry and only visits existing baked blocks.
Use the distinct first column of changed rows for bake_gba_pro_blocks.py --tile.
"""
from pathlib import Path
import gzip, json, sys, osmium, re
from merge_gpkg_buildings_into_tiles import lonlat_to_enu


class Tagged(osmium.SimpleHandler):
    def __init__(self, verify=False):
        super().__init__()
        self.tags = {}
        self.outlines = {} if verify else None

    def way(self, way):
        t = way.tags
        if t.get('building') not in ('apartments','residential','office','commercial','hotel','house','yes'):
            return
        levels = t.get('building:levels','')
        if not levels.isdigit() or not 2 <= int(levels) <= 70:
            return
        if any(k in t for k in ('min_height','building:min_level','layer','location')):
            return
        height = t.get('height','')
        if height:
            if not re.fullmatch(r'\d+(?:\.\d+)? ?m?',height):
                return
            height = float(height.rstrip(' m'))
            if not 2.65 <= height/int(levels) <= 4.6:
                return
        if self.outlines is not None:
            if not way.is_closed() or not all(n.location.valid() for n in way.nodes):
                return
            self.outlines[way.id] = [lonlat_to_enu(n.lon,n.lat) for n in way.nodes]
        self.tags[way.id] = (int(levels),height)


def reconcile(tile, tags, outlines=None):
    path = Path('client/public/world2/cities/full/tiles') / (tile+'.json.gz')
    data = json.load(gzip.open(path))
    excluded = set()
    if outlines is not None:
        from shapely import Polygon
        extra = path.parents[2]/'neighborhood-buildings'/path.name
        if extra.exists():
            with gzip.open(extra) as stream:
                supplement = json.load(stream)
            excluded.update(supplement.get('removeBuildings', []))
            excluded.update(supplement.get('lowRiseHeights', {}))
    count = 0
    for b in data['buildings']:
        oid = b.get('osmId')
        if oid not in tags or b['id'] != f'b{oid}' or b.get('enterable'):
            continue
        if not b.get('levels') or b['height'] != round(b['levels']*3.4,1):
            continue
        levels, measured = tags[oid]
        height = measured or round(levels*3.4,1)
        if levels == b['levels'] and height == b['height']:
            continue
        if outlines is not None:
            if b['id'] in excluded:
                continue
            a, z = Polygon(b['footprint']), Polygon(outlines[oid])
            if not (a.is_valid and z.is_valid and a.area > 0 and a.intersection(z).area >= .98*a.union(z).area):
                continue
        print(tile,b['id'],b['levels'],levels,b['height'],height,'OSM' if measured else 'estimated',sep=',')
        b.update(levels=levels,height=height)
        count += 1
    if count:
        payload = json.dumps(data,ensure_ascii=False,separators=(',',':')).encode()
        path.write_bytes(gzip.compress(payload,mtime=0))


if __name__ == '__main__':
    keys = sys.argv[2:]
    verify = keys == ['--all']
    if verify:
        manifest = Path('client/public/models/world/pro-blocks/manifest.json')
        keys = [b['id'] for b in json.loads(manifest.read_text())['blocks']]
        print('tile,id,oldLevels,levels,oldHeight,height,heightSource')
    source = Tagged(verify)
    source.apply_file(sys.argv[1],locations=verify)
    for key in keys:
        reconcile(key,source.tags,source.outlines)
