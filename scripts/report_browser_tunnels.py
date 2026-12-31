"""Validate and archive a complete browser run. No inferred passes or missing routes."""
from collections import Counter
import csv
import json
from pathlib import Path
import sys
from zipfile import ZipFile, ZIP_DEFLATED

target=Path('reports/world2/driving/tunnels')
source=Path(sys.argv[1]) if len(sys.argv)>1 else target/'chrome'
rows=[]
with (target/'drives.csv').open() as f:
    inventory=[r for r in csv.DictReader(f) if r['region']!='outside']
for road in inventory:
    key=road['ids'].split('|')[0]
    result=json.loads((source/(key+'.json')).read_text())
    assert str(result['id'])==key and result['region']==road['region']
    assert (source/(key+'.jpg')).stat().st_size>5000
    trace=result['trace']
    assert trace[0][5]==0 and trace[0][0]==0
    assert all(0<=b[0]-a[0]<=60 for a,b in zip(trace,trace[1:]))
    active=[i for i,t in enumerate(trace) if t[5]]
    if result['result']=='pass':
        assert result['entered'] and result['exited'] and result['frames']>=3
        assert active==list(range(active[0],active[-1]+1))
        assert all(trace[i][5]==(929778930 if key=='929778933' else int(key)) for i in active)
        assert trace[-1][5]==0 and result['error']<.1
        assert trace[active[0]][4]<=8 and trace[active[-1]+1][4]>=int(road['length'])-1.2
    rows.append([road['region'],key,road['name'],road['length'],road['speedKmh'],result['result'],
                 len(trace),result['frames'],trace[-1][4],result['error'],key+'.jpg',key+'.json'])
assert len(set(row[1] for row in rows))==len(inventory)
with (target/'chrome.csv').open('w') as out:
    writer=csv.writer(out,lineterminator='\n')
    writer.writerow('region,id,name,lengthM,targetKmh,result,samples,webglFrames,lastStationM,maxErrorM,images,trajectory'.split(','))
    writer.writerows(rows)
with ZipFile(target/'chrome.zip','w',compression=ZIP_DEFLATED) as archive:
    archive.write(target/'chrome.csv','chrome.csv')
    for row in rows:
        for name in row[-2:]:
            archive.write(source/name,name)
print('unique',len(rows),Counter(r[5] for r in rows),'samples',sum(r[6] for r in rows),'renders',sum(r[7] for r in rows))
