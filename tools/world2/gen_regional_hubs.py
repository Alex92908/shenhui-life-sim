#!/usr/bin/env python3
"""Package surveyed terminal footprints, runways and ferry routes from OSM."""

from collections import defaultdict
import math

import osmium
from shapely import LineString, Point, Polygon, STRtree

from gen_exploration_atlas import GD_PBF, OUT, write
from gen_shenzhen_metro import world

# Operating passenger airports. Values are OSM ways for the terminal and runway.
AIRPORTS = {
    "hk": ("香港國際機場一號客運大樓", 772085062, 4956469, "07R/25L"),
    "gz": ("广州白云国际机场 T2 航站楼", 469913790, 35449797, "02L/20R"),
    "hz": ("惠州平潭机场 T2 航站楼", 759023587, 54364075, "09/27"),
    "fs": ("佛山沙堤机场航站楼", 1491447567, 39951879, "01/19"),
    "zh": ("珠海金湾机场一号航站楼", 140576961, 140576955, "05/23"),
    "mo": ("澳門國際機場客運大樓", 138258237, 678328343, "16/34"),
}
# Use the mapped ship alignment and endpoints. Fares are simulation values.
FERRIES = {
    "hk": ("天星小輪", 5, ("中環七號碼頭", "尖沙咀天星碼頭"), [224759247]),
    "gz": ("水上巴士 S06", 2, ("白鹅潭艺术中心码头", "黄沙码头"), [672658287]),
    "zh": ("九洲港—桂山岛", 38, ("九洲港客运码头", "桂山岛客运码头"), [1327433977]),
}

# Land-side waiting points on the public paths before the terminal or pier.
# These use World2's common origin. The vessel uses the separate OSM berths.
FERRY_APPROACHES = {
    "hk": [(21529.41, 29164.92), (22268.09, 28395.45)],  # Ways 1047369147, 1117587248
    "gz": [(-73381.19, -61556.77), (-73679.75, -62374.25)],  # Ways 1565576286, 1367831428
    "zh": [(-37512.42, 34159.32), (-13938.42, 45795.40)],  # Ways 532097804, 705849616
}


class Survey(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.wanted = {i for _, a, b, _ in AIRPORTS.values() for i in (a, b)}
        self.wanted.update(i for _, _, _, ids in FERRIES.values() for i in ids)
        self.ways = {}
        self.entries = []
        self.roads = []
        self.buildings = []

    def node(self, node):
        tags = node.tags
        if tags.get("entrance") in {"yes", "main", "entrance"} and node.location.valid():
            self.entries.append((node.id, tags.get("entrance"), world(node.location)))

    def way(self, way):
        tags = way.tags
        selected = way.id in self.wanted
        road = tags.get("highway") in {"primary", "secondary", "tertiary", "unclassified", "residential", "service", "pedestrian", "footway"}
        building = tags.get("building", "no") != "no" or tags.get("building:part", "no") != "no"
        if not selected and not road and not building:
            return
        if not way.nodes or not way.nodes[0].location.valid():
            return
        lon, lat = way.nodes[0].location.lon, way.nodes[0].location.lat
        if not selected and not any(abs(lon - x) < 0.018 and abs(lat - y) < 0.02 for y, x in
                                   [(22.314, 113.930), (23.399, 113.301), (23.052, 114.603), (23.071, 113.066), (22.011, 113.372), (22.157, 113.574)]):
            return
        points = [world(node.location) for node in way.nodes if node.location.valid()]
        if len(points) < 2:
            return
        if selected:
            raw = tags.get("width", "")
            self.ways[way.id] = (points, float(raw) if raw.isdecimal() else 45)
        if building and len(points) >= 4 and points[0] == points[-1]:
            shape = Polygon(points).buffer(0)
            if not shape.is_empty:
                self.buildings.append(shape)
        if road:
            try:
                layer = int(tags.get("layer", "0"))
            except ValueError:
                layer = 0
            if layer == 0 and tags.get("tunnel", "no") == "no":
                self.roads.append(LineString(points))


def approach(polygon, entries, roads, buildings):
    ring = polygon.exterior
    nearby = [road for road in roads if road.distance(polygon) < 55]
    inner = polygon.buffer(-1.0)
    walkways = [road for road in nearby if not inner.intersects(road)]
    walkway_index = STRtree(walkways)
    occupied = STRtree([building.buffer(2.5) for building in buildings if building.distance(polygon) < 45])
    def approach_distance(point):
        nearest = walkway_index.nearest(point)
        return walkways[nearest].distance(point) if nearest is not None else 30
    local_entries = [(node_id, point, kind) for node_id, kind, point in entries if ring.distance(Point(point)) < 0.8]
    if local_entries:
        landmarks = [(node_id, Point(position), 0 if kind == "main" else 12) for node_id, position, kind in local_entries]
    else:
        landmarks = [(None, ring.interpolate(i), 0) for i in range(3, int(ring.length), 6)]
    candidates = []
    for node, point, penalty in landmarks:
        for reach in (5, 8, 12, 18, 26, 40):
            for side in range(8):
                x, z = math.cos(side * math.pi / 4), math.sin(side * math.pi / 4)
                exterior = Point(point.x + x * reach, point.y + z * reach)
                if polygon.distance(exterior) < 2.5 or len(occupied.query(exterior, predicate="covered_by")):
                    continue
                distance = approach_distance(exterior)
                candidates.append((abs(distance - 3) + (reach - 5) * 0.55 + penalty, node, exterior, x, z))
    if not candidates:
        raise ValueError("No terminal approach")
    _, node, point, x, z = min(candidates, key=lambda row: row[0])
    return [round(point.x, 2), round(point.y, 2), round(x, 3), round(z, 3), node]


def main():
    survey = Survey()
    survey.apply_file(GD_PBF, locations=True, idx="flex_mem")
    airports = {}
    for region, (name, terminal, runway, ref) in AIRPORTS.items():
        outline = Polygon(survey.ways[terminal][0]).buffer(0)
        if outline.geom_type == "MultiPolygon":
            outline = max(outline.geoms, key=lambda part: part.area)
        points, width = survey.ways[runway]
        door = approach(outline, survey.entries, survey.roads, survey.buildings)
        airports[region] = {"name": name, "door": door, "runway": {"ref": ref, "width": width, "south": points[0], "north": points[-1]}}
        print(region, name, door, flush=True)
    ferries = {}
    for region, (name, fare, labels, ways) in FERRIES.items():
        points = survey.ways[ways[0]][0]
        ferries[region] = {"name": name, "fare": fare, "stops": [{"name": label, "berth": berth, "approach": entry}
                          for label, berth, entry in zip(labels, (points[0], points[-1]), FERRY_APPROACHES[region])], "path": points}
        print(region, name, points[0], points[-1], flush=True)
    out = OUT.parent / "transit"
    out.mkdir(exist_ok=True)
    write(out / "hubs.json.gz", {"airports": airports, "ferries": ferries})


if __name__ == "__main__":
    main()
