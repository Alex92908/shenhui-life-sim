"""Join deterministic sharded runs. Never count a missing test as a pass."""
import csv, json, sys
from pathlib import Path
from collections import Counter

root=Path(__file__).resolve().parents[1]/'reports/world2/driving/tunnels'
trials={}
for path in sys.argv[1:]:
    for line in open(path):
        r=json.loads(line)
        assert r['static']
        trials.setdefault(str(r['id']),[]).append(r)
inventory={row['ids'].split('|')[0]:row for row in csv.DictReader((root/'terrain.csv').open())
           if row['status'] in ('mapped','updated','bespoke')}
assert set(inventory)==set(trials),set(inventory)^set(trials)
out=[]
for key,record in inventory.items():
    attempts=trials[key]
    fast=attempts[0]
    assert fast['speedKmh']==40 and not fast['turn']
    ok=next((a for a in attempts if a['result']=='pass'),None)
    last=ok or fast
    out.append(dict(region=record['region'],ids=record['ids'],name=record['name'],kind=record['kind'],
                    length=last['length'],baseline=fast['result'],result='pass' if ok else 'review',
                    speedKmh=last['speedKmh'],approach='connected' if last['turn'] else 'tangent',
                    look=last['look'],leaveLook=last['leaveLook'],progress=last['progress'],errorM=last['maxError'],attempts=len(attempts)))
with (root/'drives.csv').open('w') as f:
    writer=csv.DictWriter(f,fieldnames=out[0].keys(),lineterminator='\n')
    writer.writeheader()
    writer.writerows(out)
for region in ['gz','sz','dg','fs','zh','zs','jm','hz','zq','hk','mo','outside','all']:
    rows=[v for v in out if region=='all' or region in v['region'].split('+')]
    print(region,len(rows),sum(r['baseline']=='pass' for r in rows),
          sum(r['result']=='pass' for r in rows),sum(r['kind']=='unresolved' for r in rows))
print('review',[(v['region'],v['ids']) for v in out if v['result']=='review'])
