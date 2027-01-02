import csv,json,collections,math
from pathlib import Path
d=Path("client/src/world2/data")
base=Path("reports/world2/driving")
paths=json.loads((d/"driveTunnels.json").read_text())+[dict(ids=[r['osmId']],points=r['points']) for r in json.loads((d/"zhuhaiTunnels.json").read_text())["bores"]]
src={i:p for p in paths for i in p['ids']}
perms=json.loads((d/'tunnelTraffic.json').read_text())
physical={int(r['id']):r['result'] for r in csv.DictReader((base.parent/'gaps/chrome.csv').open())}
terrain={int(i):r['status'] for r in csv.DictReader((base/'tunnels/terrain.csv').open()) for i in r['ids'].split('|') if i.isdigit()}
stats=collections.Counter()
results=[]
for row in list(csv.reader((base/'bridge-ends.csv').open(encoding='utf-8-sig')))[1:]:
 cases=[]
 for cand in row[6].split():
  a=cand.split('/')
  if a[0]!='隧道':continue
  i=int(a[1]);p=src.get(i)
  if a[-1] not in ('双向或中间节点',row[2]):cases.append((0,i,'',''));continue
  if p is None:cases.append((1,i,'',''));continue
  k=str(p['ids'][0])
  if k not in perms:cases.append((2,i,k,''));continue
  side=-1 if row[2]=='接入' else 0
  coords=list(map(float,row[3:5]));dist=min(math.dist(p['points'][j],coords) for j in ([side] if perms[k]&1 else [0,-1]))
  cases.append((3 if dist>.04 else 4,i,k,round(dist,4)))
 level,i,k,dist=max(cases,default=(-1,'','',''))
 state={-1:'无同节点隧道候选',0:'方向不符',1:'未在普通通道表匹配',2:'普通车流受限',3:'端点超出容差',4:'平面和方向匹配'}[level]
 proof=physical.get(int(k or i or 0),'未关联')
 stats[state,terrain.get(i,''),proof]+=1
 results.append([*row[:6],state,i,k,dist,terrain.get(i,''),proof,row[6]])
print(stats)
assert len(results)==507
with (base.parent/'gaps/bridge-tunnel-review.csv').open('w',encoding='utf-8-sig',newline='') as f:
 w=csv.writer(f,lineterminator='\n')
 w.writerow(['桥路名称','桥段及方向','待核端点','X','Z','同节点道路类型','匹配结果（不代表通车）','候选隧道路段','普通通道首段','平面距离米','地形清单状态','仅隧道专项结果','候选原始记录'])
 w.writerows(sorted(results,key=lambda r:(r[6]=='平面和方向匹配',r[6]=='无同节点隧道候选',r[0])))
# Pipe the selected directed endpoints to drive_bridge_ends.mts.
import sys
if len(sys.argv)>1:
 Path(sys.argv[1]).write_text(json.dumps([dict(roads=r[1],into=r[2]=='接出',x=float(r[3]),z=float(r[4]),id=int(r[8])) for r in results if r[6]=='平面和方向匹配']))
