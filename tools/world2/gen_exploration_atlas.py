#!/usr/bin/env python3
"""Build searchable names and overview roads from the same OSM sources as World2.

uv run --no-project --with osmium --with shapely --with opencc-python-reimplemented python tools/world2/gen_exploration_atlas.py
"""

import gzip
import json
import math
from collections import defaultdict
from pathlib import Path

import osmium
from opencc import OpenCC
from shapely import Point, Polygon, STRtree, box, make_valid, unary_union

from gen_full_city_tiles import GD_PBF, HK_PBF, OUT, CELL_M, enu

REGIONS = {3464353: "sz", 913110: "hk", 3209912: "hz", 3287346: "gz", 3464319: "dg",
           3464719: "fs", 3464829: "zh", 3464878: "zs", 3463901: "jm", 3205802: "zq", 1867188: "mo"}
ARTERIALS = {"motorway", "trunk", "primary", "secondary"}
AMENITIES = {"hospital", "clinic", "school", "university", "library", "bank", "marketplace", "townhall",
             "bus_station", "ferry_terminal", "theatre", "cinema", "arts_centre", "police"}
TOURISM = {"attraction", "museum", "gallery", "theme_park", "zoo", "viewpoint", "hotel"}


def named_destination(tags):
    if tags.get("railway") in {"station", "halt"}:
        return "station"
    if (tags.get("amenity") in AMENITIES or tags.get("tourism") in TOURISM or tags.get("aeroway") == "terminal"
            or tags.get("shop") in {"mall", "department_store", "supermarket"} or tags.get("leisure") in {"stadium", "sports_centre"}):
        return "place"
    return None


class Boundaries(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.regions = {}
        self.destinations = []

    def node(self, node):
        name = node.tags.get("name")
        if name and node.location.valid() and (kind := named_destination(node.tags)):
            self.destinations.append((name, enu(node.location.lat, node.location.lon), kind))

    def area(self, area):
        region = REGIONS.get(area.orig_id()) if not area.from_way() else None
        name = area.tags.get("name")
        kind = named_destination(area.tags) if name and not region else None
        if not region and not kind:
            return
        def ring(nodes):
            return [enu(n.lat, n.lon) for n in nodes]
        polygons = [make_valid(Polygon(ring(outer), [ring(h) for h in area.inner_rings(outer)])) for outer in area.outer_rings()]
        if not polygons:
            return
        if region:
            self.regions.setdefault(region, unary_union(polygons))
        else:
            point = max(polygons, key=lambda shape: shape.area).representative_point()
            self.destinations.append((name, (point.x, point.y), kind))


def write(path, payload):
    data = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode()
    pending = path.with_suffix(".tmp")
    pending.write_bytes(gzip.compress(data, mtime=0))
    pending.replace(path)


def position(points):
    return (sum(p[0] for p in points) / len(points), sum(p[1] for p in points) / len(points))


def points_of(line):
    if line.geom_type == "LineString":
        yield line.coords
    elif hasattr(line, "geoms"):
        for part in line.geoms:
            yield from points_of(part)


def main():
    from shapely import LineString

    boundaries = Boundaries()
    boundaries.apply_file(GD_PBF, locations=True, idx="flex_mem")
    if set(boundaries.regions) != set(REGIONS.values()):
        boundaries.apply_file(HK_PBF, locations=True, idx="flex_mem")
    if set(boundaries.regions) != set(REGIONS.values()):
        raise ValueError(f"Missing boundaries: {set(REGIONS.values()) - set(boundaries.regions)}")
    ids = sorted(boundaries.regions)
    shapes = [boundaries.regions[city] for city in ids]
    index = STRtree(shapes)
    places = defaultdict(dict)
    streets = defaultdict(dict)
    mapped_cells = defaultdict(set)
    def label(name, point, kind):
        if not name:
            return
        x, z = point
        for i in index.query(Point(x, z), predicate="covered_by"):
            city = ids[i]
            # Retain separate locations that share a name while collapsing
            # adjacent OSM fragments and copies of the same way in tiles.
            key = (kind, name, math.floor(x / 420), math.floor(z / 420))
            places[city].setdefault(key, [name, round(x, 1), round(z, 1), kind])

    for key in json.loads((OUT / "index.json").read_text())["cells"]:
        cx, cz = map(int, key.split(","))
        cell = box(cx * CELL_M, cz * CELL_M, (cx + 1) * CELL_M, (cz + 1) * CELL_M)
        candidates = index.query(cell, predicate="intersects")
        if not len(candidates):
            continue
        tile = json.loads(gzip.decompress((OUT / "tiles" / f"{cx}_{cz}.json.gz").read_bytes()))
        for i in candidates:
            mapped_cells[ids[i]].add(key)

        for row in tile.get("roads", []):
            points = row["points"]
            if len(points) < 2 or row["kind"] in {"construction", "proposed"}:
                continue
            a, b = max(zip(points, points[1:]), key=lambda pair: math.dist(*pair))
            label(row["name"], position([a, b]), "road")
            if row["kind"] not in ARTERIALS or (row.get("layer") or 0) < 0:
                continue
            line = LineString(points)
            for i in index.query(line, predicate="intersects"):
                rows = streets[ids[i]]
                if row["id"] in rows:
                    continue
                clipped = line.intersection(shapes[i]).simplify(28)
                rows[row["id"]] = [[row["kind"], *[[round(x), round(z)] for x, z in run]]
                                  for run in points_of(clipped) if len(run) > 1]
        for row in tile.get("buildings", []):
            if row.get("name") and len(row["footprint"]) >= 4:
                center = Polygon(row["footprint"]).representative_point()
                label(row["name"], (center.x, center.y), "building")
        for row in tile.get("greenAreas", []):
            if row.get("name") and len(row["footprint"]) >= 4:
                center = Polygon(row["footprint"], row.get("holes")).representative_point()
                label(row["name"], (center.x, center.y), "place")
        for row in tile.get("underground", []):
            if row["kind"] == "metro_station" and row.get("position"):
                label(row["name"], row["position"], "station")
        for row in tile.get("fixtures", []):
            if row["kind"] == "bus_stop":
                label(row["name"], row["position"], "place")

    known_cells = set().union(*mapped_cells.values())
    for name, (x, z), kind in boundaries.destinations:
        if f"{math.floor(x / CELL_M)},{math.floor(z / CELL_M)}" in known_cells:
            label(name, (x, z), kind)

    output = OUT.parent / "exploration"
    output.mkdir(exist_ok=True)
    registry = {}
    simplify_name = OpenCC("t2s").convert
    for i, city in enumerate(ids):
        outline = shapes[i].simplify(180, preserve_topology=True)
        polygons = [outline] if outline.geom_type == "Polygon" else outline.geoms
        rings = [[[round(x), round(z)] for x, z in part.exterior.coords] for part in polygons if part.geom_type == "Polygon" and part.area >= 90_000]
        registry[city] = {"bounds": [round(value) for value in shapes[i].bounds], "outline": rings, "cells": sorted(mapped_cells[city])}
        names = sorted(places[city].values())
        for row in names:
            simplified = simplify_name(row[0])
            if simplified != row[0]:
                row.append(simplified)
        write(output / f"{city}-names.json.gz", names)
        write(output / f"{city}-roads.json.gz", [run for runs in streets[city].values() for run in runs])
        print(city, len(places[city]), len(streets[city]), len(mapped_cells[city]), flush=True)
    write(output / "regions.json.gz", registry)


if __name__ == "__main__":
    main()
