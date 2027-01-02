"""Usage: python3 scripts/report_bridge_runs.py /tmp/routes.json /tmp/runs*.jsonl"""
import csv
import json
import re
import sys
from collections import Counter
from pathlib import Path

import os
out = Path(os.environ.get("BRIDGE_OUT","reports/world2/driving"))
out.mkdir(exist_ok=True, parents=True)
network = json.loads(Path(sys.argv[1]).read_text())
ways = network["ways"]
rows = [json.loads(line) for file in sys.argv[2:] for line in Path(file).read_text().splitlines()]
# Supply the optional slow runs after the normal run files.
def key(r):
    return tuple((c["id"], c["dir"]) for c in r["chain"])

slow = {key(r): r for r in rows if r.get("throttle") == 0.26}
rows = [r for r in rows if r.get("throttle") != 0.26]
for i, normal in enumerate(rows):
    retry = slow.pop(key(normal), None)
    if not retry:
        continue
    result = retry if retry["status"] in ("passed", "open-end") else normal
    result["normal"] = normal["status"]
    result["slow"] = retry["status"]
    rows[i] = result
if slow:
    raise ValueError("Unmatched retry")
retried = sum("slow" in r for r in rows)
recovered = sum(r.get("slow") == "passed" for r in rows)
expected = {(i, d) for i in network["targets"]
            for d in ([ways[i]["oneway"]] if ways[i].get("oneway") else [1, -1])}
actual = Counter((c["id"], c["dir"]) for row in rows for c in row["chain"])
if actual != Counter(expected):
    raise ValueError("Missing, duplicate or unexpected bridge directions")

def label(c):
    return f"{c['id']}:{c['dir']}" if c else ""

rows.sort(key=lambda r: (r["status"] == "passed", r["name"] or "~", label(r["chain"][0])))
with (out / "crossings.csv").open("w", encoding="utf-8-sig", newline="") as file:
    writer = csv.writer(file, lineterminator="\n")
    writer.writerow("桥路名称,状态,接入,路段及方向,接出,计划米,已行米,最大高差米,终止X,终止Y,终止Z,常规测试,低速复测".split(","))
    for r in rows:
        join = r.get("joins",{})
        entry = label(r["entry"]) or ("隧道/"+str(join["before"]) if join.get("before") else "")
        exit_label = label(r["exit"]) or ("隧道/"+str(join["after"]) if join.get("after") else "")
        writer.writerow([r["name"], r["status"], entry, " ".join(map(label,r["chain"])),
                         exit_label, r["metres"], r["travelled"], r["maxError"],
                         *(round(r["end"][k], 2) for k in "xyz"), r.get("normal", r["status"]), r.get("slow", "")])

named = [r for r in rows if re.search("大桥|大橋|Bridge", r["name"] or "", re.I)]
counts, subset = (Counter(r["status"] for r in group) for group in (rows, named))
descriptions = dict(passed="两端有接路且驶到终点", **{"open-end":"走完已有路线，至少一端未匹配到接路"},
                    height="车底与规划路面高差超过 1.1 米", blocked="连续 106 步无前进",
                    edge="车辆中心超出规划路宽", timeout="仿真超时", **{"no-switch":"未完成碰撞切换"})
extensions="标有隧道的接路按对应方向加载实际通道碰撞并向洞内延伸最多 32 米，检查碰撞层切换。" if any(r.get("joins") for r in rows) else ""
with (out / "crossings.md").open("w") as file:
    print(f"""# 大湾区桥梁驾驶检查

扫描 11 城共用 full 地图的机动车桥段，选取长度至少 150 米或名称含「大桥」「大橋」「Bridge」的路段。共 {len(network['targets']):,} 个路段、{len(expected):,} 个方向，串联后试跑 {len(rows):,} 条路线。按路段编号和方向校验，无重复或漏测。筛选可能遗漏由短段组成且未按上述方式命名的桥。

|状态|含义|全部路线|其中名称匹配|
|---|---|---:|---:|""", file=file)
    for key, desc in descriptions.items():
        if key=="no-switch" and not counts[key]: continue
        print(f"|{key}|{desc}|{counts[key]}|{subset[key]}|", file=file)
    print(f"""
对首次高度异常、停滞或偏离的 {retried} 条路线用 26% 油门重新试跑，{recovered} 条低速通过。首次测试用 75% 油门。表中统计包含低速通过，明细末两列保留各次结果。

[逐条记录](crossings.csv) 按未通过优先排序，1 为原方向，-1 为反向。空接入或接出表示端点、方向或转角未匹配。坐标采用游戏世界米制坐标。

使用游戏车辆和桥面碰撞，按每秒 60 步循迹驾驶。沿相邻同名目标段选择方向最顺的分支，一般接路最多延长 7 米。{extensions}只加载路线及关联道路，地面采用平面。未覆盖实景地形、交通、建筑碰撞和分块加载。失败可能来自测试车转向或接路识别。分段、匝道和同名异地桥梁均可能产生多个结果，路线数不能视为实体桥数，也无法证明从两岸市区一路开通。

## 名称匹配且仍需核查的路线

|名称|首段及方向|已行 / 计划（米）|状态|
|---|---|---:|---|""", file=file)
    for r in named:
        if r["status"] != "passed":
            print(f"|{r['name']}|{label(r['chain'][0])}|{r['travelled']} / {r['metres']}|{r['status']}|", file=file)
