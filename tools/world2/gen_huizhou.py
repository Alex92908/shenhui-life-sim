#!/usr/bin/env python3
"""Huizhou on the same ENU frame as Shenzhen.

1.0 places use the real lat/lon anchors from tools/hz/gen_hz_places.py.
The shore east of Shenzhen is the OSM coastline in guangdong-261113.osm.pbf.
Writes client/src/world2/data/huizhouWide.ts.

Data (c) OpenStreetMap contributors, ODbL.
"""

from __future__ import annotations

import json
import math
from pathlib import Path

import osmium

ROOT = Path(__file__).resolve().parents[2]
PBF = ROOT / "guangdong-261113.osm.pbf"
ORIGIN = {"lat": 22.54875, "lon": 113.9515}
M = 111320.0


def enu(lat: float, lon: float) -> tuple[float, float]:
    x = (lon - ORIGIN["lon"]) * M * math.cos(math.radians(ORIGIN["lat"]))
    z = (ORIGIN["lat"] - lat) * M
    return (round(x, 1), round(z, 1))


# id, name, kind, lat, lon, height, span, shape, action, cost, mood, gig, workPay, workEnergy, workName, eat, blurb
PLACES = [
    ("loc-hz-luofu", "罗浮山", "peak", 23.2677, 114.0302, 0, 80, "", "登罗浮山", 25, 26, "", 0, 0, "", 0, "爬到飞云顶看云海，下山吃一碗山水豆腐花。"),
    ("loc-hz-nankun", "南昆山", "peak", 23.6391, 113.8674, 0, 90, "", "南昆山竹海徒步", 20, 27, "", 0, 0, "", 0, "钻进竹海听瀑布。"),
    ("loc-hz-xiangtou", "象头山", "peak", 23.2898, 114.3899, 0, 70, "", "象头山溪谷徒步", 0, 24, "", 0, 0, "", 0, "沿着溪谷往上走。"),
    ("loc-hz-gaobang", "高榜山", "peak", 23.0843, 114.3687, 0, 40, "", "登高榜山看西湖全景", 0, 20, "", 0, 0, "", 0, "爬到挂榜阁，西湖和老城都在脚下。"),
    ("loc-hz-xihu", "惠州西湖", "park", 23.0870, 114.3970, 0, 80, "", "西湖泛舟", 30, 22, "", 0, 0, "", 0, "租条小船划到湖心。"),
    ("loc-hz-honghua", "红花湖", "park", 23.0779, 114.3781, 0, 70, "", "环湖骑行", 0, 16, "", 0, 0, "", 0, "环湖绿道。"),
    ("loc-hz-dongjiang", "东江公园", "park", 23.1015, 114.4105, 0, 50, "", "东江边散步放风筝", 0, 19, "", 0, 0, "", 0, "沿着江边绿道走。"),
    ("loc-hz-botanic", "惠州植物园", "park", 23.0965, 114.3761, 0, 50, "", "植物园温室看花", 10, 21, "", 0, 0, "", 0, "钻进温室看热带植物。"),
    ("loc-hz-library", "惠州市图书馆", "library", 23.1175, 114.4098, 24, 40, "civic", "进去坐一会", 0, 8, "", 0, 0, "", 0, "东江边的新馆。"),
    ("loc-hz-museum", "惠州博物馆", "museum", 23.1089, 114.4129, 24, 40, "civic", "看东江历史展", 0, 17, "", 0, 0, "", 0, "东江流域的历史和客家文化。"),
    ("loc-hz-hospital", "惠州市第一人民医院", "hospital", 23.1160, 114.4053, 54, 48, "civic", "在医院看看", 0, 4, "", 0, 0, "", 0, "惠州市第一人民医院。"),
    ("loc-hz-mall", "港惠商场", "mall", 23.0706, 114.4120, 32, 50, "bar", "进去逛逛", 0, 8, "周末促销兼职", 0, 0, "", 0, "惠州人逛街的老牌商场。"),
    ("loc-hz-huamao", "江北华贸天地", "mall", 23.1066, 114.4098, 48, 70, "campus", "进去逛逛", 0, 8, "品牌促销兼职", 0, 0, "", 0, "江北 CBD 的地标商场。"),
    ("loc-hz-hejiang", "合江楼", "attraction", 23.0905, 114.4135, 28, 24, "civic", "东江夜游坐船", 40, 24, "", 0, 0, "", 0, "船行江心，合江楼的灯影碎在水面上。"),
    ("loc-hz-food", "老街夜市", "attraction", 23.0939, 114.4048, 8, 28, "", "吃一顿", 0, 6, "", 0, 0, "", 36, "梅菜扣肉、海鲜大排档、肠粉豆浆。"),
    ("loc-hz-qiaodong", "桥东二手市集", "attraction", 23.0950, 114.4250, 12, 24, "", "慢慢逛一圈", 0, 8, "旧货整理 / 修小电器", 0, 0, "", 0, "老街边的二手市集。"),
    ("loc-hz-ktv", "东江酒吧街", "attraction", 23.1000, 114.4200, 16, 28, "bar", "唱一会儿", 0, 10, "", 0, 0, "", 0, "东江边的夜生活。"),
    ("loc-hz-bank", "惠州农商银行", "attraction", 23.1100, 114.4180, 36, 28, "civic", "从门口经过", 0, 2, "", 0, 0, "", 0, "存钱、买理财的网点。"),
    ("loc-hz-work", "仲恺公司", "attraction", 23.0400, 114.3400, 28, 40, "bar", "上一班", 0, 0, "", 480, 28, "仲恺公司", 0, "惠州的工作地。"),
    ("loc-hz-tcl", "TCL科技园", "attraction", 23.0344, 114.3343, 40, 80, "campus", "上一班", 0, 0, "", 600, 28, "TCL", 0, "仲恺高新区的 TCL 总部和液晶产业园。"),
    ("loc-hz-desay", "德赛西威", "attraction", 23.0472, 114.3428, 36, 48, "mast", "上一班", 0, 0, "", 648, 27, "德赛西威", 0, "蓝玻璃研发楼，楼下一条测试车道。"),
    ("loc-hz-eve", "亿纬锂能", "attraction", 23.0605, 114.2376, 24, 90, "campus", "上一班", 0, 0, "", 576, 30, "亿纬锂能", 0, "潼湖的锂电池产业园。"),
    ("loc-hz-petro", "中海油大亚湾", "attraction", 22.7548, 114.5875, 40, 120, "terminal", "上一班", 0, 0, "", 720, 30, "中海油", 0, "大亚湾石化区。"),
    ("loc-hz-metro", "龙丰城轨站", "attraction", 23.0659, 114.3897, 14, 40, "terminal", "看看站台", 0, 4, "站口兼职", 0, 0, "", 0, "莞惠城际龙丰站。"),
    ("loc-hz-south", "惠州南站", "attraction", 22.7880, 114.4850, 22, 80, "terminal", "看看站台", 0, 4, "车站接送 / 跑腿", 0, 0, "", 0, "厦深高铁大站。"),
    ("loc-hz-airport", "惠州平潭机场", "attraction", 23.0517, 114.6005, 18, 120, "terminal", "看看航站楼", 0, 4, "机场接送 / 摆渡", 0, 0, "", 0, "惠州的空中门户。"),
    ("loc-hz-danshui", "淡水老城", "historic", 22.7850, 114.4620, 12, 40, "", "看看老街", 0, 12, "老城摆摊 / 帮工", 0, 0, "", 0, "惠阳淡水的老骑楼街。"),
    ("loc-hz-dayawan", "大亚湾黄金海岸", "beach", 22.7768, 114.6692, 0, 120, "", "黄金海岸踏浪", 12, 24, "", 0, 0, "", 0, "沙子细、海水清。"),
    ("loc-hz-xiayong", "霞涌海鲜街", "attraction", 22.7705, 114.6513, 10, 36, "bar", "慢慢逛一圈", 0, 8, "海鲜街帮工 / 摆摊", 0, 0, "", 0, "现捞现称现加工。"),
    ("loc-hz-xunliao", "巽寮湾", "beach", 22.6808, 114.7454, 0, 140, "", "去海边玩水", 0, 18, "渔港帮工 / 海钓向导", 0, 0, "", 0, "渔船回港时最热闹。"),
    ("loc-hz-hotel", "巽寮温泉酒店", "attraction", 22.9700, 114.7200, 28, 50, "bar", "看看大堂", 0, 6, "温泉酒店帮工 / 接待", 0, 0, "", 0, "巽寮湾边的温泉酒店。"),
    ("loc-hz-tanyue", "檀悦豪生", "attraction", 22.6900, 114.7450, 32, 60, "bar", "海景度假一天", 380, 32, "", 0, 0, "", 0, "上午泡泳池，下午沙滩晒太阳。"),
    ("loc-hz-delta", "三角洲岛", "beach", 22.6450, 114.7700, 0, 80, "", "坐快艇上三角洲岛", 80, 28, "", 0, 0, "", 0, "快艇劈开浪花上岛。"),
    ("loc-hz-twin", "双月湾", "beach", 22.6005, 114.9085, 0, 120, "", "去海边坐一会", 0, 20, "", 0, 0, "", 0, "沙滩、海浪、日落。"),
    ("loc-hz-turtle", "海龟湾", "beach", 22.5526, 114.8909, 0, 90, "", "海龟湾看海龟", 30, 25, "", 0, 0, "", 0, "走海边栈道吹风。"),
    ("loc-hz-home", "海边出租屋", "attraction", 22.6270, 114.8880, 12, 16, "", "回屋歇一会", 0, 6, "", 0, 0, "", 0, "推窗能闻到海风。"),
    ("loc-hz-hostel", "西湖青旅", "attraction", 23.0820, 114.3920, 14, 20, "bar", "进去坐一会", 0, 8, "", 0, 0, "", 0, "西湖边的青年旅舍。"),
]


def place_row(row: tuple) -> dict:
    pid, name, kind, lat, lon, height, span, shape, action, cost, mood, gig, pay, energy, work, eat, blurb = row
    x, z = enu(lat, lon)
    return {
        "id": pid, "name": name, "kind": kind, "x": x, "z": z,
        "blurb": blurb, "action": action, "cost": cost, "mood": mood,
        "radius": 28 if kind in ("beach", "park", "peak") else 16,
        "height": height, "span": span, "gig": gig,
        "workPay": pay, "workEnergy": energy, "workName": work,
        "eat": eat, "shape": shape,
    }


class Coast(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.runs: list[list[tuple[float, float]]] = []

    def way(self, w):
        if w.tags.get("natural") != "coastline":
            return
        run: list[tuple[float, float]] = []
        for node in w.nodes:
            if not node.location.valid():
                continue
            lat, lon = node.location.lat, node.location.lon
            # East of Shenzhen's shore, so the two coastlines meet instead of doubling 大鹏.
            if not (22.40 <= lat <= 23.05 and 114.55 <= lon <= 115.50):
                if len(run) >= 2:
                    self.runs.append(run)
                run = []
                continue
            point = enu(lat, lon)
            if not run or math.hypot(point[0] - run[-1][0], point[1] - run[-1][1]) >= 180:
                run.append(point)
        if len(run) >= 2:
            self.runs.append(run)


def main() -> None:
    places = [place_row(row) for row in PLACES]
    coast = Coast()
    if PBF.exists():
        coast.apply_file(str(PBF), locations=True)
    runs = [run for run in coast.runs if len(run) >= 2]
    out = ROOT / "client/src/world2/data/huizhouWide.ts"
    out.write_text(
        "// GENERATED by tools/world2/gen_huizhou.py — do not edit.\n"
        "// 1.0 Huizhou places at real lat/lon, and the OSM shore east of Shenzhen.\n"
        "// Same ENU frame as Shenzhen (origin 22.54875 N, 113.9515 E).\n"
        "// Data © OpenStreetMap contributors, ODbL.\n"
        'import type { WidePlace } from "./shenzhenWide";\n\n'
        f"export const HUIZHOU_PLACES: WidePlace[] = {json.dumps(places, ensure_ascii=False)};\n\n"
        f"export const HUIZHOU_COAST: [number, number][][] = {json.dumps(runs)};\n"
    )
    print("places", len(places), "coast runs", len(runs), "coast pts", sum(len(run) for run in runs))


if __name__ == "__main__":
    main()
