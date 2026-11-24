"""Bake Shenzhen metro elevations, access points, and adjacent-track routes from OSM."""

import argparse
from collections import defaultdict
import gzip
import heapq
import json
import math
from pathlib import Path
import re

import osmium
from shapely import LineString, Point, STRtree

ROOT = Path(__file__).resolve().parents[2]
LAT, LON = 22.54875, 113.9515
LON_METRES = 111320 * math.cos(math.radians(LAT))


def world(location):
    return round((location.lon - LON) * LON_METRES, 2), round((LAT - location.lat) * 111320, 2)


def lines_for(raw):
    if raw in {"云巴", "穗深城际"}:
        return {raw}
    if raw and raw.startswith("有轨"):
        return {"有轨电车"}
    return {("6B" if "支线" in value else value.upper()) for value in re.findall(r"\d+(?:B|号线支线)?", raw or "", flags=re.I)}


class Routes(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.ways = defaultdict(set)

    def relation(self, relation):
        tags = relation.tags
        route = tags.get("route")
        name, network = tags.get("name", ""), tags.get("network", "")
        if route in {"tram", "light_rail"} and ("深圳有轨" in network or "龙华有轨" in name):
            lines = {"有轨电车"}
        elif route in {"light_rail", "monorail"} and ("云巴" in name or "云巴" in network):
            lines = {"云巴"}
        elif route in {"train", "light_rail"} and "穗深城际" in name:
            lines = {"穗深城际"}
        elif route == "subway" and "深圳" in network:
            lines = lines_for(tags.get("ref"))
        else:
            return
        for member in relation.members:
            if member.type == "w" and member.role not in {"stop", "platform", "stop_entry_only", "stop_exit_only"}:
                self.ways[member.ref].update(lines)


class Features(osmium.SimpleHandler):
    def __init__(self, routes):
        super().__init__()
        self.routes = routes
        self.lines = defaultdict(list)
        self.entries = []
        self.surface_stops = defaultdict(list)

    def node(self, node):
        tags = node.tags
        railway = tags.get("railway")
        if railway not in {"subway_entrance", "station", "tram_stop", "stop"} or not node.location.valid():
            return
        lon, lat = node.location.lon, node.location.lat
        if not 113.65 < lon < 114.66 or not 22.39 < lat < 22.91 or tags.get("station") == "train":
            return
        x, z = world(node.location)
        if railway != "subway_entrance":
            name = tags.get("name:zh") or tags.get("name")
            if name and (tags.get("light_rail") == "yes" or railway == "tram_stop"):
                self.surface_stops[(name.removesuffix("站"), "有轨电车")].append((railway == "stop", x, z))
            if name and tags.get("monorail") == "yes":
                self.surface_stops[(name.removesuffix("站"), "云巴")].append((railway == "stop", x, z))
            if name and tags.get("train") == "yes":
                self.surface_stops[(name.removesuffix("站"), "穗深城际")].append((railway == "stop", x, z))
            return
        ref = tags.get("ref", "").removesuffix("号口").removesuffix("出口").removesuffix("口")
        name = tags.get("name") or tags.get("name:zh") or ""
        if not ref and re.fullmatch(r"[A-Za-z][0-9]?(?:号?出口|口)?", name):
            ref = re.sub(r"号?出口|口", "", name)
        self.entries.append((node.id, x, z, ref.upper(), name))

    def way(self, way):
        tags = way.tags
        railway = tags.get("railway")
        if railway not in {"subway", "light_rail", "tram", "monorail", "rail"} or tags.get("service") in {"yard", "siding", "spur"} or len(way.nodes) < 2:
            return
        name = tags.get("name", "")
        lines = self.routes.get(way.id)
        if not lines:
            if railway == "monorail" and "云巴" in name:
                lines = {"云巴"}
            elif railway in {"tram", "light_rail"} and "有轨电车" in name:
                lines = {"有轨电车"}
            elif railway == "rail" and "穗深城际" in name:
                lines = {"穗深城际"}
            elif railway == "subway" and "号线" in name:
                lines = lines_for(name)
        if not lines or any(not n.location.valid() for n in way.nodes):
            return
        try:
            layer = int(tags.get("layer", "0"))
        except ValueError:
            layer = 0
        tunnel = tags.get("tunnel") not in {None, "no", "building_passage"} or tags.get("location") == "underground"
        elevated = tags.get("bridge") not in {None, "no"} or tags.get("location") == "elevated" or layer > 0
        y = -9 - 2.4 * max(0, -layer) if tunnel or layer < 0 else 6.8 + 2.4 * max(0, layer - 1) if elevated or railway == "monorail" else 0.35
        points = [world(node.location) for node in way.nodes]
        edges = [(a, b, round(y, 1)) for a, b in zip(points, points[1:]) if math.dist(a, b) >= 0.2]
        for line in lines:
            self.lines[line].extend(edges)


class Tracks:
    def __init__(self, edges):
        self.edges = list(dict.fromkeys(edges))
        self.lines = [LineString([a, b]) for a, b, _ in self.edges]
        self.index = STRtree(self.lines)
        self.adjacency = defaultdict(list)
        for a, b, height in self.edges:
            distance = math.dist(a, b)
            self.adjacency[a].append((b, distance, height))
            self.adjacency[b].append((a, distance, height))

    def nearest(self, point, distance=145):
        if not self.lines:
            return None
        ref = Point(point)
        hits, distances = self.index.query_nearest(ref, max_distance=distance, return_distance=True)
        return [(int(i), float(d)) for i, d in zip(hits, distances)]

    def section(self, start, end):
        p, q = Point(start), Point(end)

        def choices(point):
            found = []
            for i in self.index.query(point, predicate="dwithin", distance=105):
                a, b, y = self.edges[i]
                line = self.lines[i]
                off = line.distance(point)
                foot = line.interpolate(line.project(point))
                for node in (a, b):
                    found.append((math.dist(node, (foot.x, foot.y)) + off * 2.7, node, (foot.x, foot.y, y), off))
            return sorted(found, key=lambda v: v[0])[:14]

        first, last = choices(p), choices(q)
        if not first or not last:
            return None
        destination = {}
        for extra, node, tip, off in last:
            if node not in destination:
                destination[node] = (extra, tip, off)
        best, parent, initial = {}, {}, {}
        queue = []
        for cost, node, foot, off in first:
            if node in best:
                continue
            best[node] = cost
            initial[node] = (foot, off)
            heapq.heappush(queue, (cost, node))
        winner = None
        max_cost = math.dist(start, end) * 2.25 + 280
        while queue:
            cost, node = heapq.heappop(queue)
            if cost > max_cost or winner and cost >= winner[0]:
                break
            if cost > best[node]:
                continue
            if node in destination:
                extra, tip, off = destination[node]
                if winner is None or cost + extra < winner[0]:
                    winner = (cost + extra, node, tip, off)
            for adjacent, distance, grade in self.adjacency[node]:
                next_cost = cost + distance
                if next_cost >= best.get(adjacent, math.inf):
                    continue
                best[adjacent] = next_cost
                parent[adjacent] = (node, grade)
                heapq.heappush(queue, (next_cost, adjacent))
        if winner is None:
            return None
        _, node, tip, off = winner
        route = [tip]
        while node in parent:
            previous, height = parent[node]
            route.append((*node, height))
            node = previous
        foot, _ = initial[node]
        route.append(foot)
        route.reverse()
        result = []
        for x, z, y in route:
            point = [round(x, 2), round(z, 2), y]
            if not result or math.dist(point[:2], result[-1][:2]) > 0.3:
                result.append(point)
        return result if len(result) >= 2 and sum(math.dist(a[:2], b[:2]) for a, b in zip(result, result[1:])) > math.dist(start, end) * 0.52 else None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pbf")
    args = parser.parse_args()
    source = (ROOT / "client/src/world2/data/shenzhenWide.ts").read_text()
    stations = json.JSONDecoder().raw_decode(source.split("export const METRO_STOPS = ", 1)[1])[0]
    names = {}
    for s in stations:
        name = s["name"]
        if name not in names:
            names[name] = {**s, "lines": set()}
        for line in s["lines"]:
            names[name]["lines"].update(lines_for(line))
    # The catalog used the metro lines at the transfer stations but omitted
    # some of their other services. Keep the route identity on both ends.
    for name, line in (("新澜", "有轨电车"), ("福海西", "穗深城际")):
        if name in names:
            names[name]["lines"].add(line)
    routes = Routes()
    routes.apply_file(args.pbf)
    features = Features(routes.ways)
    features.apply_file(args.pbf, locations=True, idx="flex_mem")
    tracks = {line: Tracks(edges) for line, edges in features.lines.items() if edges}
    output = {}
    line_points = {}
    for name, s in names.items():
        point = (s["x"], s["z"])
        levels = {}
        for line in sorted(s["lines"]):
            alternatives = features.surface_stops.get((name.removesuffix("站"), line), [])
            if line == "云巴" and name == "坪山站":
                alternatives = features.surface_stops.get(("坪山高铁", line), []) + alternatives
            if line == "穗深城际" and name in {"机场", "机场北"}:
                alternatives = features.surface_stops.get((f"深圳{name}", line), []) + alternatives
            choices = [row for row in alternatives if math.dist(point, row[1:]) < 420]
            anchor = min(choices, key=lambda row: (row[0], math.dist(point, row[1:])))[1:] if choices else point
            line_points[(name, line)] = anchor
            track = tracks.get(line)
            options = track.nearest(anchor) if track else None
            if options:
                i, _ = options[0]
                a, b, y = track.edges[i]
                levels[line] = [y, round(math.atan2(b[0] - a[0], b[1] - a[1]), 3)]
            elif line in {"云巴", "有轨电车"}:
                # The official project descriptions classify Pingshan SkyRail
                # as elevated and the Longhua tram station platforms at grade.
                levels[line] = [8.2 if line == "云巴" else 0.35, 0]
        # The official 3号线四期 engineering description identifies 梨园 as
        # its only elevated station. Preserve this even if its OSM route is sparse.
        if name == "梨园" and "3" in s["lines"] and levels.get("3", [0])[0] <= 0:
            levels["3"] = [8.2, levels.get("3", [0, 1.57])[1]]
        access = {line: line_points[(name, line)] for line in levels if line in {"云巴", "有轨电车", "穗深城际"}}
        output[name] = {"x": point[0], "z": point[1], "levels": levels, "entrances": []}
        if access:
            output[name]["linePoints"] = access
    for osm_id, x, z, ref, label in features.entries:
        possible = [(math.hypot(x - stop["x"], z - stop["z"]), name) for name, stop in output.items()
                    if abs(x - stop["x"]) < 370 and abs(z - stop["z"]) < 370]
        if not possible:
            continue
        distance, name = min(possible, key=lambda item: (0 if item[1] + "站" in label else 1, item[0]))
        if distance <= 345:
            output[name]["entrances"].append([osm_id, x, z, ref])
    for stop in output.values():
        stop["entrances"].sort(key=lambda entry: (math.hypot(entry[1] - stop["x"], entry[2] - stop["z"]), entry[0]))
    connections = {}
    for name, station in names.items():
        for neighbor in station.get("next", []):
            other_name = neighbor["name"]
            if other_name not in names or other_name == name:
                continue
            a, b = sorted((name, other_name))
            key = f"{a}|{b}"
            if key in connections:
                continue
            first, last = names[a], names[b]
            for line in sorted(first["lines"] & last["lines"]):
                start, end = line_points[(a, line)], line_points[(b, line)]
                if line not in tracks:
                    continue
                path = tracks[line].section(start, end)
                if path:
                    connections[key] = [line, path]
                    break
    path = ROOT / "client/public/world2/cities/shenzhen-metro-access.json.gz"
    with gzip.GzipFile(path, "wb", mtime=0) as file:
        file.write(json.dumps({"source": "© OpenStreetMap contributors (ODbL)", "stations": output, "connections": connections},
                              ensure_ascii=False, separators=(",", ":")).encode())
    print(f"{len(output)} stations, {sum(bool(s['levels']) for s in output.values())} classified, "
          f"{sum(len(s['entrances']) for s in output.values())} entrances, {len(connections)} traced adjacent links")
    for name in ("高新园", "深大", "木棉湾", "梨园", "新生", "机场", "机场北"):
        s = output.get(name, {})
        print(name, s.get("levels"), s.get("entrances", [])[:2])


if __name__ == "__main__":
    main()
