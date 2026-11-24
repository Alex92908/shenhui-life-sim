"""Bake mapped and designed street details across Shenzhen. Requires osmium and Shapely 2."""

import argparse
import gzip
import json
import math
from collections import Counter, defaultdict
from functools import lru_cache
from pathlib import Path

import osmium
from shapely import Point, Polygon, box, make_valid, prepare, unary_union

from district_layout import CELL, add_layout, cell_at

ORIGIN_LAT, ORIGIN_LON = 22.54875, 113.9515
SHENZHEN_BOUNDARY_RELATION = 3464353
CITY_LIMITS = (113.65, 22.37, 114.70, 22.95)
COS_ORIGIN = math.cos(math.radians(ORIGIN_LAT))


def empty():
    return {"buildings": [], "lowRiseHeights": {}, "greenAreas": [], "fixtures": [],
            "roads": [], "streetLines": [], "removeBuildings": []}


def project(nodes):
    if any(not node.location.valid() for node in nodes):
        return []
    west, south, east, north = CITY_LIMITS
    if not any(west <= n.lon <= east and south <= n.lat <= north for n in nodes):
        return []
    return [(round((node.lon - ORIGIN_LON) * 111320 * COS_ORIGIN, 2),
             round((ORIGIN_LAT - node.lat) * 111320, 2)) for node in nodes]


KINDS = {"residential", "apartments", "house", "detached", "terrace", "semidetached_house", "bungalow",
         "cabin", "retail", "commercial", "shed", "garages", "garage", "service", "guardhouse",
         "pavilion", "public", "yes", "toilets", "kiosk", "hut"}
LOW_RISE = {"bungalow", "cabin", "shed", "garages", "garage", "service", "guardhouse", "pavilion", "toilets", "kiosk", "hut"}


class Buildings(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.cells = defaultdict(empty)
        self.boundary = None

    def area(self, area):
        if area.from_way() or area.orig_id() != SHENZHEN_BOUNDARY_RELATION and area.tags.get("landuse") != "residential":
            return
        boundary = area.orig_id() == SHENZHEN_BOUNDARY_RELATION
        shapes = []
        for index, outer in enumerate(area.outer_rings()):
            points = project(outer)
            if len(points) < 4:
                continue
            holes = [ring for inner in area.inner_rings(outer) if len(ring := project(inner)) >= 4]
            if boundary:
                shapes.append(make_valid(Polygon(points, holes)))
            else:
                self.compound(f"residentialr{area.orig_id()}-{index}", area.orig_id(), area.tags, points, holes)
        if boundary and shapes:
            self.boundary = unary_union(shapes)

    def compound(self, key, osm_id, tags, points, holes=()):
        polygon = Polygon(points, holes)
        if not 180 <= polygon.area <= 230_000:
            return
        if len(points) > 120:
            simplified = polygon.simplify(0.45, preserve_topology=True)
            points = [(round(x, 2), round(z, 2)) for x, z in simplified.exterior.coords]
        west, south, east, north = polygon.bounds
        entry = {"id": key, "osmId": osm_id, "kind": "residential_court",
                 "name": tags.get("name") or tags.get("name:zh"), "footprint": points, "surface": tags.get("surface")}
        if holes:
            entry["holes"] = holes
        for cx in range(math.floor(west / CELL), math.floor(east / CELL) + 1):
            for cz in range(math.floor(south / CELL), math.floor(north / CELL) + 1):
                self.cells[(cx, cz)]["greenAreas"].append(entry)

    def way(self, way):
        classifier = way.tags.get("building")
        residential_ground = way.tags.get("landuse") == "residential" and not classifier
        if (classifier not in KINDS and not residential_ground) or not way.is_closed() or not 4 <= len(way.nodes) <= 260:
            return
        if way.tags.get("location") == "underground" or way.tags.get("building:part") or way.tags.get("layer") in {"-1", "-2"}:
            return
        points = project(way.nodes)
        if not points:
            return
        x = sum(point[0] for point in points[:-1]) / (len(points) - 1)
        z = sum(point[1] for point in points[:-1]) / (len(points) - 1)
        if residential_ground:
            self.compound(f"residential{way.id}", way.id, way.tags, points)
            return
        area = abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(points, points[1:]))) / 2
        name = way.tags.get("name") or way.tags.get("name:zh")
        if not 8 <= area < 180:
            return
        try:
            levels = max(1, int(float(way.tags.get("building:levels", "2" if classifier in {"house", "residential", "apartments"} else "1"))))
        except (ValueError, OverflowError):
            levels = 1
        try:
            height = max(3.0, min(15, float(way.tags.get("height", str(levels * 3.2)).removesuffix("m").strip())))
        except (ValueError, OverflowError):
            height = levels * 3.2
        kind = ("commercial" if classifier in {"retail", "commercial"} else "public" if classifier in {"public", "toilets"}
                else "residential" if classifier in {"residential", "apartments", "house", "detached", "terrace", "semidetached_house", "bungalow"}
                else "other")
        if levels > 4 or height >= 15:
            return
        cell = self.cells[cell_at(x, z)]
        building_id = f"b{way.id}"
        if classifier in LOW_RISE or way.tags.get("height") or way.tags.get("building:levels"):
            cell["lowRiseHeights"][building_id] = {"height": height, "levels": levels}
        cell["buildings"].append({
            "id": building_id, "osmId": way.id, "name": name,
            "kind": kind, "footprint": points, "height": height, "levels": levels,
            "material": way.tags.get("building:material"), "roofShape": way.tags.get("roof:shape"),
            "roofColor": way.tags.get("roof:colour"), "enterable": None,
        })


def bake(source, collected, focus_cells):
    @lru_cache(maxsize=140)
    def load(key):
        path = source / f"{key[0]}_{key[1]}.json.gz"
        if not path.exists():
            return None
        with gzip.open(path, "rt") as file:
            return json.load(file)

    boundary = collected.boundary
    if boundary is None or boundary.is_empty:
        raise ValueError("Shenzhen administrative boundary is missing from the source PBF")
    prepare(boundary)
    known = {tuple(map(int, key.split(","))) for key in json.loads((source.parent / "index.json").read_text())["cells"]}
    cells = {key for key in known if boundary.intersects(box(key[0] * CELL, key[1] * CELL, (key[0] + 1) * CELL, (key[1] + 1) * CELL))}
    if focus_cells:
        cells &= focus_cells
    groups = defaultdict(set)
    for x, z in sorted(cells):
        groups[(x // 5, z // 5)].add((x, z))
    allowed = defaultdict(empty)
    for cell, supplement in collected.cells.items():
        if cell not in cells and not any((cell[0] + dx, cell[1] + dz) in cells for dx in (-1, 0, 1) for dz in (-1, 0, 1)):
            continue
        supplement["buildings"] = [b for b in supplement["buildings"] if boundary.covers(Polygon(b["footprint"]).representative_point())]
        located = []
        for parcel in supplement["greenAreas"]:
            if boundary.intersects(Polygon(parcel["footprint"], parcel.get("holes") or None)):
                located.append(parcel)
        supplement["greenAreas"] = located
        allowed[cell] = supplement

    for number, ((gx, gz), owned) in enumerate(sorted(groups.items()), 1):
        nearby = [(x, z) for x in range(gx * 5 - 1, gx * 5 + 6) for z in range(gz * 5 - 1, gz * 5 + 6) if (x, z) in known]
        output = {key: empty() for key in owned}
        context = [(key, tile, allowed[key]) for key in nearby if (tile := load(key)) is not None]
        for key, tile, supplement in context:
            if key not in owned:
                continue
            existing = {b["id"] for b in tile["buildings"]}
            output[key]["lowRiseHeights"].update((key, height) for key, height in supplement["lowRiseHeights"].items() if key in existing)
            output[key]["greenAreas"].extend(supplement["greenAreas"])
        add_layout(output, owned, context, boundary)
        print(f"Sector {number}/{len(groups)} ({gx},{gz}): {len(owned)} tiles", flush=True)
        yield output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pbf")
    parser.add_argument("--cells", nargs="+", help="Bake a small set of tile keys for local QA")
    parser.add_argument("--output", type=Path, help="Output folder, useful for local QA")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[2] / "client/public/world2/cities"
    output_root = args.output or root / "neighborhood-buildings"
    output_root.mkdir(parents=True, exist_ok=True)
    collected = Buildings()
    collected.apply_file(args.pbf, locations=True, idx="flex_mem")
    print("Collected OSM parcels and low-rise buildings", flush=True)
    totals = Counter()
    populated = []
    scanned = []
    clear_roads = set()
    for group in bake(root / "full/tiles", collected, {tuple(map(int, key.split(","))) for key in args.cells} if args.cells else None):
        for (x, z), value in group.items():
            scanned.append(f"{x},{z}")
            if not any(value.values()):
                continue
            populated.append(f"{x},{z}")
            value["removeBuildings"] = sorted(set(value["removeBuildings"]))
            clear_roads.update(value["removeBuildings"])
            for key, entries in value.items():
                totals[key] += len(entries)
            totals["mappedBuildings"] += sum(not entry.get("layout") for entry in value["buildings"])
            totals["gatehouses"] += sum(bool(entry.get("layout")) for entry in value["buildings"])
            totals["residentialGrounds"] += sum(entry["kind"] == "residential_court" for entry in value["greenAreas"])
            totals["courtyardSeats"] += sum(entry["kind"] == "garden_seating" for entry in value["greenAreas"])
            totals["streetSeats"] += sum(entry["kind"] == "street_seating" for entry in value["greenAreas"])
            totals["roadsidePlanting"] += sum(entry["kind"] == "street_planting" for entry in value["greenAreas"])
            totals["gates"] += sum(entry["kind"] == "barrier" for entry in value["fixtures"])
            with gzip.GzipFile(output_root / f"{x}_{z}.json.gz", "wb", mtime=0) as file:
                file.write(json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode())
    index = {"source": "© OpenStreetMap contributors (ODbL); designed scenery includes layout=true",
             "encoding": "gzip", "boundaryRelation": SHENZHEN_BOUNDARY_RELATION,
             "coveredTileCount": len(scanned), "cells": sorted(populated), "counts": dict(totals), "clearRoads": sorted(clear_roads)}
    pending = output_root / "index.tmp"
    pending.write_text(json.dumps(index, ensure_ascii=False, separators=(",", ":")) + "\n")
    pending.replace(output_root / "index.json")
    print(json.dumps({"covered": len(scanned), "populated": len(populated), **totals}, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
