"""Index physical motor bridge ways and all incident roads across tile boundaries."""
from pathlib import Path
import gzip,json,math,re,sys
from collections import defaultdict

def roads():
    for file in sorted(Path('client/public/world2/cities/full/tiles').glob('*.json.gz')):
        for r in json.load(gzip.open(file))['roads']:
            if len(r['points'])>1 and re.fullmatch(r'(motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|living_street)(_link)?',r['kind']):
                yield r

def bridge(r):
    return r.get('bridge') not in (None,'no',False) and r.get('tunnel') in (None,'no',False)

def key(p):
    return tuple(round(v*4) for v in p)

def ends(r):
    return [key(r['points'][i]) for i in (0,-1)]

def length(r):
    return sum(map(math.dist,r['points'],r['points'][1:]))

def main():
    ways={r['id']:r for r in roads() if bridge(r)}
    nodes=defaultdict(list)
    for r in ways.values():
        for e in ends(r): nodes[e].append(r['id'])
    selected=set()
    for r in ways.values():
        if length(r)>=150 or re.search('大桥|大橋|Bridge',r.get('name') or '',re.I):
            selected.add(r['id'])
    print(len(ways),len(selected),flush=True)
    # A bridge can join a through road at a middle vertex. Keep the
    # whole way for the planner, and its join index for routing.
    joins=defaultdict(dict)
    for r in roads():
        locs=[(i,key(p)) for i,p in enumerate(r['points']) if key(p) in nodes]
        if not locs: continue
        ways.setdefault(r['id'],r)
        for i,node in locs:
            if 0<i<len(r['points'])-1:
                joins[node][r['id']]=i
            elif r['id'] not in nodes[node]:
                nodes[node].append(r['id'])
    interior={i:[joins.get(e,{}) for e in ends(r)] for i,r in ways.items()
              if bridge(r) and any(e in joins for e in ends(r))}
    json.dump(dict(ways=ways,interior=interior,targets=sorted(selected),adj={i:[nodes[e] for e in ends(r)] for i,r in ways.items() if bridge(r)}),open(sys.argv[1],'w'),ensure_ascii=False,separators=(',',':'))
if __name__=='__main__':main()
