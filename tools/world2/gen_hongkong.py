#!/usr/bin/env python3
"""Hong Kong on the same ENU frame as Shenzhen.

1.0 places use the real lat/lon in tools/hk/gen_hk_places.py.
The shore is the OSM coastline in hong-kong-261113.osm.pbf.
Writes client/src/world2/data/hongkongWide.ts.

Data (c) OpenStreetMap contributors, ODbL.
"""

from __future__ import annotations

import json
import math
from pathlib import Path

import osmium

ROOT = Path(__file__).resolve().parents[2]
PBF = ROOT / "hong-kong-261113.osm.pbf"
ORIGIN = {"lat": 22.54875, "lon": 113.9515}
M = 111320.0


def enu(lat: float, lon: float) -> tuple[float, float]:
    x = (lon - ORIGIN["lon"]) * M * math.cos(math.radians(ORIGIN["lat"]))
    z = (ORIGIN["lat"] - lat) * M
    return (round(x, 1), round(z, 1))


# id, name, kind, lat, lon, height, span, shape, action, cost, mood, gig, workPay, workEnergy, workName, eat, blurb
PLACES = [
    ("loc-hk-home", "深水埗唐楼", "attraction", 22.3307, 114.1622, 18, 16, "", "回屋歇一会", 0, 6, "", 0, 0, "", 0, "深水埗的旧唐楼。"),
    ("loc-hk-westkowloon", "香港西九龙站", "attraction", 22.3036, 114.1663, 22, 80, "terminal", "看看站台", 0, 4, "车站接送 / 行李帮忙", 0, 0, "", 0, "广深港高铁的香港总站。"),
    ("loc-hk-luohu", "罗湖站", "attraction", 22.5283, 114.1135, 16, 40, "terminal", "看看站台", 0, 4, "口岸向导 / 行李帮忙", 0, 0, "", 0, "东铁线尽头。"),
    ("loc-hk-lokmachau", "落马洲管制站", "attraction", 22.5070, 114.0750, 14, 40, "terminal", "看看口岸", 0, 2, "口岸向导 / 跨境跑腿", 0, 0, "", 0, "对面就是深圳皇岗口岸。"),
    ("loc-hk-spur", "落马洲支线站", "attraction", 22.5145, 114.0657, 14, 36, "terminal", "看看站台", 0, 2, "口岸向导 / 行李帮忙", 0, 0, "", 0, "过连廊就是福田口岸。"),
    ("loc-hk-szbay", "深圳湾口岸", "attraction", 22.4890, 113.9850, 16, 50, "terminal", "看看口岸", 0, 2, "口岸巴士带路 / 跑腿", 0, 0, "", 0, "一地两检。"),
    ("loc-hk-mankamto", "文锦渡管制站", "attraction", 22.5320, 114.1300, 12, 30, "terminal", "看看口岸", 0, 2, "货柜车调度 / 跑腿", 0, 0, "", 0, "货运管制站。"),
    ("loc-hk-shataukok", "沙头角管制站", "attraction", 22.5440, 114.2225, 12, 28, "terminal", "看看口岸", 0, 2, "口岸跑腿", 0, 0, "", 0, "对着深圳沙头角口岸。"),
    ("loc-hk-heungyuenwai", "香园围口岸", "attraction", 22.5560, 114.1620, 14, 36, "terminal", "看看口岸", 0, 2, "口岸向导 / 跨境跑腿", 0, 0, "", 0, "对着深圳莲塘。"),
    ("loc-hk-hzmb", "港珠澳大桥香港口岸", "attraction", 22.3170, 113.9440, 16, 60, "terminal", "看看口岸", 0, 4, "口岸向导 / 跨境跑腿", 0, 0, "", 0, "机场旁边的人工岛。"),
    ("loc-hk-macauferry", "港澳客轮码头", "attraction", 22.2890, 114.1520, 16, 36, "terminal", "看看码头", 0, 4, "码头行李帮忙 / 跑腿", 0, 0, "", 0, "上环海边的老码头。"),
    ("loc-hk-chinaferry", "中国客运码头", "attraction", 22.2990, 114.1665, 16, 36, "terminal", "看看码头", 0, 4, "码头行李帮忙 / 跑腿", 0, 0, "", 0, "尖沙咀广东道的码头。"),
    ("loc-hk-kaitak", "启德邮轮码头", "attraction", 22.3060, 114.2130, 18, 70, "terminal", "看看码头", 0, 6, "邮轮客接送 / 跑腿", 0, 0, "", 0, "旧启德机场跑道尽头。"),
    ("loc-hk-central", "中环", "attraction", 22.2810, 114.1588, 80, 70, "crown", "慢慢逛一圈", 0, 8, "", 0, 0, "", 0, "中银大厦、汇丰总行、遮打花园。"),
    ("loc-hk-kwuntong", "观塘", "attraction", 22.3122, 114.2256, 36, 40, "bar", "慢慢逛一圈", 0, 6, "", 0, 0, "", 0, "旧工厦变身文创区。"),
    ("loc-hk-sheungwan", "上环食街", "attraction", 22.2866, 114.1517, 14, 28, "bar", "吃一顿", 0, 6, "", 0, 0, "", 36, "茶餐厅、云吞面、点心酒楼。"),
    ("loc-hk-temple", "庙街", "attraction", 22.3090, 114.1700, 12, 28, "bar", "吃一顿", 0, 8, "", 0, 0, "", 36, "煲仔饭和炒蟹。"),
    ("loc-hk-mongkok", "旺角", "attraction", 22.3190, 114.1708, 28, 36, "bar", "慢慢逛一圈", 0, 10, "", 0, 0, "", 0, "女人街、金鱼街、花墟。"),
    ("loc-hk-chunyeung", "春秧街街市", "attraction", 22.2917, 114.2005, 12, 30, "bar", "逛街市", 0, 8, "", 0, 0, "", 0, "电车直接驶进街市中间。"),
    ("loc-hk-causeway", "铜锣湾", "mall", 22.2802, 114.1838, 48, 50, "campus", "进去逛逛", 0, 8, "", 0, 0, "", 0, "时代广场、崇光百货。"),
    ("loc-hk-shatin", "沙田新城市广场", "mall", 22.3822, 114.1886, 40, 70, "campus", "进去逛逛", 0, 8, "", 0, 0, "", 0, "新界东的巨型商场。"),
    ("loc-hk-hsbc", "汇丰银行总行", "attraction", 22.2802, 114.1590, 180, 48, "civic", "上一班", 0, 0, "", 768, 28, "汇丰", 0, "皇后大道中 1 号。"),
    ("loc-hk-hospital", "玛丽医院", "hospital", 22.2701, 114.1311, 48, 50, "civic", "在医院看看", 0, 4, "", 0, 0, "", 0, "薄扶林的公立大医院。"),
    ("loc-hk-library", "香港中央图书馆", "library", 22.2797, 114.1910, 36, 40, "civic", "进去坐一会", 0, 8, "", 0, 0, "", 0, "铜锣湾摩顿台的十二层大馆。"),
    ("loc-hk-vicpark", "维多利亚公园", "park", 22.2820, 114.1880, 0, 60, "", "维园晨跑一圈", 0, 18, "", 0, 0, "", 0, "铜锣湾闹市中的大草坪。"),
    ("loc-hk-tst", "尖沙咀海滨", "park", 22.2935, 114.1700, 0, 50, "", "坐天星小轮过海", 5, 24, "", 0, 0, "", 0, "星光大道对着维港。"),
    ("loc-hk-peak", "太平山顶", "peak", 22.2711, 114.1500, 0, 70, "", "坐山顶缆车上山看夜景", 88, 28, "", 0, 0, "", 0, "海拔 552 米。"),
    ("loc-hk-tram", "湾仔电车路", "attraction", 22.2775, 114.1730, 8, 20, "bar", "坐叮叮电车慢游港岛", 3, 18, "", 0, 0, "", 0, "双层电车慢悠悠碌过港岛北岸。"),
    ("loc-hk-disney", "香港迪士尼乐园", "themepark", 22.3130, 114.0413, 28, 140, "campus", "迪士尼玩一整天", 639, 32, "", 0, 0, "", 0, "大屿山竹篙湾。"),
    ("loc-hk-ngongping", "昂坪", "attraction", 22.2540, 113.9049, 34, 40, "civic", "缆车上昂坪拜大佛", 235, 26, "", 0, 0, "", 0, "天坛大佛和宝莲禅寺。"),
    ("loc-hk-taio", "大澳渔村", "beach", 22.2530, 113.8620, 0, 50, "", "大澳坐艇找白海豚", 50, 25, "", 0, 0, "", 0, "水上棚屋渔村。"),
    ("loc-hk-tungchung", "东涌", "attraction", 22.2890, 113.9410, 24, 40, "terminal", "看看站台", 0, 4, "缆车站 / 商场帮工", 0, 0, "", 0, "机场旁的新市镇。"),
    ("loc-hk-airport", "香港国际机场", "attraction", 22.3080, 113.9185, 22, 160, "terminal", "看看航站楼", 0, 4, "机场地勤 / 行李帮忙", 0, 0, "", 0, "赤鱲角的人工岛机场。"),
    ("loc-hk-ocean", "海洋公园", "themepark", 22.2467, 114.1757, 24, 100, "campus", "海洋公园坐缆车看海", 498, 28, "", 0, 0, "", 0, "大熊猫、缆车、山上山下。"),
    ("loc-hk-stanley", "赤柱", "beach", 22.2185, 114.2120, 0, 60, "", "赤柱市集逛海边", 60, 25, "", 0, 0, "", 0, "港岛南岸的慢活小镇。"),
    ("loc-hk-saikung", "西贡", "attraction", 22.3816, 114.2735, 12, 36, "bar", "西贡食海鲜坐船出海", 200, 27, "", 0, 0, "", 0, "海滨长廊一排海鲜酒家。"),
    ("loc-hk-wongtai", "黄大仙祠", "historic", 22.3420, 114.1937, 16, 30, "civic", "黄大仙祠求签祈福", 0, 20, "", 0, 0, "", 0, "啬色园。"),
    ("loc-hk-tko", "将军澳", "attraction", 22.3075, 114.2600, 28, 40, "bar", "跨湾大桥踩单车", 30, 22, "", 0, 0, "", 0, "海滨单车道。"),
    ("loc-hk-yuenlong", "元朗", "historic", 22.4445, 114.0222, 14, 36, "", "看看老街", 0, 10, "老店帮工 / 饼铺兼职", 0, 0, "", 0, "新界西的老城。"),
    ("loc-hk-tuenmun", "屯门黄金海岸", "beach", 22.3700, 113.9890, 0, 70, "", "黄金海岸踏浪看日落", 15, 23, "", 0, 0, "", 0, "屯门码头和黄金海岸。"),
    ("loc-hk-lankwai", "兰桂坊", "attraction", 22.2810, 114.1555, 20, 24, "bar", "进去坐一会", 0, 10, "", 0, 0, "", 0, "中环旁边的酒吧街。"),
    ("loc-hk-hotel", "尖沙咀酒店", "attraction", 22.2960, 114.1720, 48, 30, "bar", "看看大堂", 0, 6, "", 0, 0, "", 0, "弥敦道上的酒店。"),
    ("loc-hk-hkex", "港交所", "attraction", 22.2840, 114.1580, 160, 46, "mast", "上一班", 0, 0, "", 840, 32, "港交所", 0, "中环海旁的交易广场。"),
    ("loc-hk-cathay", "国泰航空城", "attraction", 22.2985, 113.9395, 28, 80, "campus", "上一班", 0, 0, "", 672, 30, "国泰航空", 0, "赤鱲角机场旁的总部。"),
    ("loc-hk-swire", "太古地产", "attraction", 22.2860, 114.2120, 140, 42, "mast", "上一班", 0, 0, "", 720, 26, "太古", 0, "鲗鱼涌的写字楼群。"),
    ("loc-hk-stp", "香港科学园", "attraction", 22.4250, 114.2100, 28, 90, "campus", "上一班", 0, 0, "", 648, 30, "科学园", 0, "吐露港海边的科创园区。"),
    ("loc-hk-mtr", "港铁总部", "attraction", 22.3230, 114.2080, 80, 40, "mast", "上一班", 0, 0, "", 624, 28, "港铁", 0, "九龙湾车厂上盖的总部。"),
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


class Towers(osmium.SimpleHandler):
    """8+ floor masses south of the Shenzhen export, so the two sets do not stack."""

    def __init__(self, reserved: list[tuple[float, float]]):
        super().__init__()
        self.reserved = reserved
        self.blocks: list[list[float]] = []

    def way(self, w):
        if not w.tags.get("building"):
            return
        levels = 0.0
        try:
            levels = float(w.tags.get("building:levels", "0"))
        except ValueError:
            levels = 0.0
        raw = str(w.tags.get("height", "")).replace("m", "").strip()
        tagged = 0.0
        try:
            tagged = float(raw)
        except ValueError:
            tagged = 0.0
        if levels < 8 and tagged < 24:
            return
        height = tagged if tagged >= 24 else levels * 3.2
        if height < 24:
            return
        height = min(599.0, height)
        lat = lon = None
        count = 0
        for node in w.nodes:
            if not node.location.valid():
                continue
            lat = (lat or 0) + node.location.lat
            lon = (lon or 0) + node.location.lon
            count += 1
        if count == 0 or lat is None or lon is None:
            return
        lat /= count
        lon /= count
        if 22.43 <= lat <= 22.86 and 113.75 <= lon <= 114.63:
            return
        if not (22.13 <= lat <= 22.56 and 113.82 <= lon <= 114.50):
            return
        x, z = enu(lat, lon)
        if -616.9 - 24 <= x <= 616.9 + 24 and -584.4 - 24 <= z <= 584.4 + 24:
            return
        for sx, sz in self.reserved:
            if math.hypot(x - sx, z - sz) < 70:
                return
        self.blocks.append([x, z, round(height, 1)])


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
            if not (22.13 <= lat <= 22.56 and 113.82 <= lon <= 114.50):
                if len(run) >= 2:
                    self.runs.append(run)
                run = []
                continue
            point = enu(lat, lon)
            if not run or math.hypot(point[0] - run[-1][0], point[1] - run[-1][1]) >= 160:
                run.append(point)
        if len(run) >= 2:
            self.runs.append(run)


def main() -> None:
    places = [place_row(row) for row in PLACES]
    reserved = [(place["x"], place["z"]) for place in places if place["height"] >= 12]
    coast = Coast()
    towers = Towers(reserved)
    if PBF.exists():
        coast.apply_file(str(PBF), locations=True)
        towers.apply_file(str(PBF), locations=True)
    runs = [run for run in coast.runs if len(run) >= 2]
    out = ROOT / "client/src/world2/data/hongkongWide.ts"
    out.write_text(
        "// GENERATED by tools/world2/gen_hongkong.py — do not edit.\n"
        "// 1.0 Hong Kong places at real lat/lon, the OSM shore, and 8+ floor masses.\n"
        "// Same ENU frame as Shenzhen (origin 22.54875 N, 113.9515 E).\n"
        "// Data © OpenStreetMap contributors, ODbL.\n"
        'import type { WidePlace } from "./shenzhenWide";\n\n'
        f"export const HONGKONG_PLACES: WidePlace[] = {json.dumps(places, ensure_ascii=False)};\n\n"
        f"export const HONGKONG_COAST: [number, number][][] = {json.dumps(runs)};\n\n"
        f"export const HONGKONG_BLOCKS: [number, number, number][] = {json.dumps(towers.blocks)};\n"
    )
    print(
        "places", len(places),
        "coast runs", len(runs),
        "coast pts", sum(len(run) for run in runs),
        "blocks", len(towers.blocks),
    )


if __name__ == "__main__":
    main()
