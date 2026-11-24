#!/usr/bin/env python3
"""Export playable OSM rail segments and selected ferry routes in shared metres."""

from collections import defaultdict
import json
import math
import re

import osmium
from shapely import Point, STRtree

from gen_exploration_atlas import Boundaries, GD_PBF, HK_PBF, OUT, write
from gen_shenzhen_metro import Tracks, world

OUTPUT = OUT.parent / "transit"
STOP_ROLE = {"stop", "stop_position", "stop_entry_only", "stop_exit_only"}
RAIL = {"subway", "light_rail", "tram", "monorail", "rail"}
HK_LINES = {"TWL": "荃灣綫", "KTL": "觀塘綫", "ISL": "港島綫", "AEL": "機場快綫", "TCL": "東涌綫",
            "TKL": "將軍澳綫", "EAL": "東鐵綫", "TML": "屯馬綫", "SIL": "南港島綫", "DRL": "迪士尼綫"}
MACAO_LINES = {"Taipa": "氹仔線", "Seac Pai Van": "石排灣線", "Hengqin": "橫琴線"}
# Published station sequences on the Guangzhu main line and Jiangmen branch.
# OSM carries the tracks and stations but does not include their route relations.
GUANGZHU_STOPS = [
    ["珠海", "前山", "明珠", "唐家湾", "珠海北"],
    ["南朗", "中山", "中山北", "东升", "小榄"],
    ["江门东", "新会"],
]


def service(tags):
    network = tags.get("network", "")
    ref = tags.get("ref", "")
    route, name = tags.get("route"), tags.get("name", "")
    if route == "subway":
        if "港鐵" in network:
            return HK_LINES.get(ref)
        for item in ("广州地铁", "佛山地铁", "东莞轨道交通"):
            if item in network and ref:
                number = ref.removeprefix("F") if item == "佛山地铁" else ref
                return f"{item}{number}号线"
    if route in {"light_rail", "tram"}:
        if "澳門輕軌" in network:
            return MACAO_LINES.get(ref, "澳門輕軌")
        if "佛山有轨" in network:
            return "南海有轨电车1号线"
        if "广州地铁" in network and "有轨电车" in name:
            return re.split(r"[：:]", name.split(" ", 1)[-1])[0]
        if "輕鐵" in network and ref:
            return f"輕鐵{ref}"
    if route == "train" and "城际" in name and "快车" not in name:
        line = re.split(r"[:：]", name)[0].strip()
        return line if line in {"广惠城际", "广肇城际", "穗深城际", "广珠城际", "广州东环-广佛南环-广肇城际",
                                      "广州东环-琶莲-佛莞城际"} else None
    return None


class Routes(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.routes = []
        self.stop_ids = set()
        self.track_ids = set()

    def relation(self, relation):
        line = service(relation.tags)
        if not line:
            return
        stops = [m.ref for m in relation.members if m.type == "n" and m.role in STOP_ROLE]
        tracks = [m.ref for m in relation.members if m.type == "w" and not m.role.startswith(("stop", "platform"))]
        if len(stops) >= 2 and tracks:
            self.routes.append((line, stops, tracks))
            self.stop_ids.update(stops)
            self.track_ids.update(tracks)


def height(tags):
    try:
        layer = int(tags.get("layer", "0"))
    except ValueError:
        layer = 0
    if tags.get("location") == "underground" or tags.get("tunnel", "no") not in {"no", "building_passage"} or layer < 0:
        return -10.5 - max(0, -layer - 1) * 2.4
    if tags.get("location") == "elevated" or tags.get("bridge", "no") != "no" or layer > 0:
        return 7 + max(0, layer - 1) * 2.4
    return 0.35


class Features(osmium.SimpleHandler):
    def __init__(self, routes):
        super().__init__()
        self.routes = routes
        self.stops = {}
        self.tracks = {}
        self.entrances = []
        self.intercity_stations = {}
        self.intercity_tracks = []

    def node(self, node):
        tags = node.tags
        exit_node = tags.get("railway") == "subway_entrance"
        intercity = tags.get("railway") == "station" and tags.get("train") == "yes" and any(tags.get("name") in row for row in GUANGZHU_STOPS)
        if (node.id not in self.routes.stop_ids and not exit_node and not intercity) or not node.location.valid():
            return
        x, z = world(node.location)
        if exit_node:
            ref = tags.get("ref", "")
            self.entrances.append((node.id, x, z, ref))
        else:
            name = tags.get("name:zh") or tags.get("name:zh-Hans") or tags.get("name")
            if name:
                # Some stop-position nodes prefix the passenger name with an operating code.
                name = re.sub(r"^(?:[A-Z]{2,5}|[0-9]+)[ -]+(?=[\u3400-\u9fff])", "", name).strip()
                name = re.split(r" (?=[A-Za-z])", name)[0]
                self.stops[node.id] = (name, (x, z))
                if intercity:
                    self.intercity_stations[name] = node.id

    def way(self, way):
        tags = way.tags
        intercity = tags.get("railway") == "rail" and tags.get("name") in {"广珠线", "广珠城际线", "广珠城际铁路", "江门线"}
        if (way.id not in self.routes.track_ids and not intercity) or tags.get("railway") not in RAIL:
            return
        if not all(node.location.valid() for node in way.nodes):
            return
        points = [world(node.location) for node in way.nodes]
        level = height(way.tags)
        self.tracks[way.id] = [(a, b, level) for a, b in zip(points, points[1:]) if math.dist(a, b) >= 0.2]
        if intercity:
            self.intercity_tracks.append(way.id)


def main():
    boundaries = Boundaries()
    boundaries.apply_file(GD_PBF, locations=True, idx="flex_mem")
    if "hk" not in boundaries.regions:
        boundaries.apply_file(HK_PBF, locations=True, idx="flex_mem")
    regions = list(boundaries.regions)
    areas = STRtree([boundaries.regions[region] for region in regions])
    routes = Routes()
    routes.apply_file(GD_PBF)
    features = Features(routes)
    features.apply_file(GD_PBF, locations=True, idx="flex_mem")
    cells = set(json.loads((OUT / "index.json").read_text())["cells"])
    packs = {region: {"stations": {}, "connections": {}, "parallelConnections": {}} for region in regions if region != "sz"}
    for sequence in GUANGZHU_STOPS:
        route = [features.intercity_stations.get(name) for name in sequence]
        routes.routes.append(("广珠城际", route, features.intercity_tracks))

    def region_of(point):
        x, z = point
        if f"{math.floor(x / 2000)},{math.floor(z / 2000)}" not in cells:
            return None
        return next((regions[i] for i in areas.query(Point(point), predicate="covered_by")), None)

    for line, stops, way_ids in routes.routes:
        track = Tracks([edge for osm_id in way_ids for edge in features.tracks.get(osm_id, [])])
        for before, after in zip(stops, stops[1:]):
            a, b = features.stops.get(before), features.stops.get(after)
            if not a or not b or a[0] == b[0]:
                continue
            first, last = region_of(a[1]), region_of(b[1])
            if first != last or first not in packs:
                continue
            result = packs[first]
            left, right = sorted((a[0], b[0]))
            key = f"{left}|{right}"
            existing = result["connections"].get(key)
            parallel = result["parallelConnections"]
            if existing and (existing[0] == line or line in parallel.get(key, {})):
                continue
            section = track.section(a[1], b[1])
            if not section:
                continue
            directed = section if a[0] == left else section[::-1]
            if existing:
                parallel.setdefault(key, {})[line] = directed
            else:
                result["connections"][key] = [line, directed]
            for (name, point), track_point in ((a, section[0]), (b, section[-1])):
                station = result["stations"].setdefault(name, {"x": point[0], "z": point[1], "levels": {}, "entrances": []})
                nearest = track.nearest(point)
                if nearest:
                    (x1, z1), (x2, z2), grade = track.edges[nearest[0][0]]
                    station["levels"].setdefault(line, [grade, round(math.atan2(x2 - x1, z2 - z1), 3)])
                else:
                    station["levels"].setdefault(line, [track_point[2], 0])

    OUTPUT.mkdir(exist_ok=True)
    for region, pack in packs.items():
        stations = list(pack["stations"].items())
        index = STRtree([Point(stop["x"], stop["z"]) for _, stop in stations])
        for entrance in features.entrances:
            _, x, z, _ = entrance
            nearest = index.query_nearest(Point(x, z), max_distance=240)
            if len(nearest):
                stations[nearest[0]][1]["entrances"].append(entrance)
        write(OUTPUT / f"{region}-rail.json.gz", pack)
        print(region, len(stations), len(pack["connections"]), flush=True)


if __name__ == "__main__":
    main()
