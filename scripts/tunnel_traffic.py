"""Extract direction and public motor access from the local Guangdong OSM extract.
Run after build_drive_tunnels.py and zhuhai_tunnel_update.py.
"""
import json
import sys
from pathlib import Path
import osmium

data = Path(__file__).resolve().parents[1]/'client/src/world2/data'
routes = json.loads((data/'driveTunnels.json').read_text())
routes += [dict(ids=[b['osmId']]) for b in json.loads((data/'zhuhaiTunnels.json').read_text())['bores']]
ids = {i for r in routes for i in r['ids']}
tags = {w.id: dict(w.tags) for w in osmium.FileProcessor(sys.argv[1]).with_filter(
    osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.IdFilter(list(ids)))}
assert ids <= tags.keys()
policy = {}
for row in routes:
    parts = [tags[i] for i in row['ids']]
    if any(t.get(k) not in (None,'yes','permissive','designated','official')
           for t in parts for k in ('access','vehicle','motor_vehicle','motorcar')):
        continue
    if any(t['highway'] == 'service' or t.get('oneway') not in (None,'yes','1','true','-1','no','0','false')
           or 'oneway:conditional' in t for t in parts):
        continue
    # tunnel_alignment.align has already reversed -1 ways in the inventory.
    directions = {t.get('oneway','yes' if t['highway']=='motorway' else 'no') in ('yes','1','true','-1') for t in parts}
    if len(directions) != 1:
        continue
    buses = all(t['highway'].split('_')[0] in ('trunk','primary','secondary','tertiary','motorway')
                and t.get('bus')!='no' and t.get('psv')!='no' for t in parts)
    policy[row['ids'][0]] = (1 if directions.pop() else 0) | (2 if buses else 0)
(data/'tunnelTraffic.json').write_text(json.dumps(policy,separators=(',',':'))+'\n')
print(len(policy),'motor corridors',sum(v & 1 for v in policy.values()),'one-way')
