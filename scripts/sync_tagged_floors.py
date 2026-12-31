"""Reconcile seeded heights against matching OSM ways. Re-bake changed Pro tiles afterwards.
python3 scripts/sync_tagged_floors.py path.osm.pbf 11_14 11_13 10_14 -21_19 -22_19
"""
from pathlib import Path
import gzip, json, sys, osmium, re


class Tagged(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.tags = {}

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
        self.tags[way.id] = (int(levels),height)


def reconcile(tile, tags):
    path = Path('client/public/world2/cities/full/tiles') / (tile+'.json.gz')
    data = json.load(gzip.open(path))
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
        print(tile,b['id'],b['levels'],levels,b['height'],height,'OSM' if measured else 'estimated',sep=',')
        b.update(levels=levels,height=height)
        count += 1
    if count:
        payload = json.dumps(data,ensure_ascii=False,separators=(',',':')).encode()
        path.write_bytes(gzip.compress(payload,mtime=0))


if __name__ == '__main__':
    source = Tagged()
    source.apply_file(sys.argv[1])
    for key in sys.argv[2:]:
        reconcile(key,source.tags)
