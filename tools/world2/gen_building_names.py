#!/usr/bin/env python3
"""Build display-name overlays from mapped building identities and compatible public places."""

import argparse
from collections import Counter, defaultdict
import gzip
from itertools import product
import json
import math
from pathlib import Path
import re
import unicodedata

import osmium
from opencc import OpenCC
from shapely import Point, Polygon, STRtree
from shapely.affinity import affine_transform
from shapely.geometry import shape

from gen_exploration_atlas import Boundaries, GD_PBF, HK_PBF, OUT, REGIONS, write
from gen_full_city_tiles import CELL_M, enu as world

NUMBER = re.compile(
    r"^(?:(?:第)?[A-Z]?[0-9一二三四五六七八九十百零〇]*[A-Z]?(?:[号號])?(?:栋|棟|幢|座|楼|樓|单元|單元|屋|洋房|期|号房|號房)*"
    r"|(?:tower|block|building|unit)(?:no\.)?[#-]?[A-Z]?\d+[A-Z]?|[#-]?\d+[A-Z]?)$",
    re.I,
)
GENERIC = {"building", "hotel", "museum", "mall", "library", "theater", "building entrance",
           "大厦", "酒店", "商场", "博物馆", "图书馆", "大楼", "办公楼", "剧院", "宿舍", "住宅"}
# Require a whole-property category, with compatible footprint use and scale.
PURPOSES = {
    "hotel": ({"commercial", "other"}, 140),
    "shopping_mall": ({"commercial", "other"}, 500),
    "office_building": ({"office", "commercial", "other"}, 135),
    "corporate_or_business_office": ({"office", "commercial", "other"}, 135),
    "museum": ({"public", "other"}, 125),
    "theater": ({"public", "commercial", "other"}, 175),
    "convention_center": ({"public", "commercial", "other"}, 450),
    "religious_building": ({"public", "other"}, 60),
}
OFFICE_NAME = re.compile(r"大[厦廈]|写字[楼樓]|辦公大[樓楼]|office building|\btower\b", re.I)
PLACE_NAME = {
    "hotel": re.compile(r"酒店|飯店|饭店|賓館|宾馆|旅館|旅馆|\b(?:hotel|resort|inn|hilton|hyatt|sheraton|marriott|mercure|intercontinental|crowne plaza|aloft|le méridien)\b", re.I),
    "shopping_mall": re.compile(r"商[場场]|[廣广][場场]|[購购]物中[心]?|[萬万]象(?:天地|城|[匯汇])|卓[悅悦][匯汇]|\b(?:mall|shopping|plaza|galleria|shoppes)\b", re.I),
    "office_building": OFFICE_NAME,
    "corporate_or_business_office": OFFICE_NAME,
}
BLOCK = re.compile(r"(?:第)?[A-Z0-9一二三四五六七八九十百零〇]+(?:[号號])?(?:栋|棟|幢|座|楼|樓|单元|單元|屋|洋房|号房|號房)|(?:tower|block|building|unit)[#-]?[A-Z0-9]+", re.I)


def valid_name(raw):
    name = (raw or "").strip()
    compact = re.sub(r"\s+", "", unicodedata.normalize("NFKC", name))
    return name if 2 <= len(name) <= 85 and name.casefold() not in GENERIC and not NUMBER.fullmatch(compact) and not compact.startswith(("地图编号", "未命名建筑")) else None


def mapped_name(tags):
    name_fields = ("building:name", "official_name:zh", "name:zh-Hans", "name:zh", "name", "official_name")
    for field in name_fields:
        if name := valid_name(tags.get(field)):
            return name
    estate = valid_name(tags.get("addr:housename:zh") or tags.get("addr:housename"))
    for field in name_fields:
        block = (tags.get(field) or "").strip()
        if estate and BLOCK.fullmatch(re.sub(r"\s+", "", unicodedata.normalize("NFKC", block))):
            return f"{estate} {block}"
    return None


class Identities(Boundaries):
    def __init__(self):
        super().__init__()
        self.ways = {}
        self.relations = {}

    def node(self, node):
        pass

    def area(self, area):
        if not area.from_way() and area.orig_id() in REGIONS:
            super().area(area)

    def way(self, way):
        if way.tags.get("building", "no") == "no":
            return
        if name := mapped_name(way.tags):
            self.ways[f"b{way.id}"] = name

    def relation(self, relation):
        tags = relation.tags
        if tags.get("type") != "multipolygon" or tags.get("building", "no") == "no":
            return
        if not (name := mapped_name(tags)):
            return
        outers = [member.ref for member in relation.members if member.type == "w" and member.role in {"", "outer"}]
        if len(outers) == 1:
            self.relations.setdefault(f"b{outers[0]}", set()).add(name)


def load_places(path):
    places = defaultdict(list)
    if not path:
        return places
    with path.open() as src:
        for line in src:
            row = json.loads(line.lstrip("\x1e"))
            if row.get("type") == "Feature":
                geometry = row.get("geometry") or {}
                if geometry.get("type") != "Point":
                    continue
                lon, lat = geometry["coordinates"][:2]
                row = {**row["properties"], "id": row.get("id") or row["properties"].get("id"),
                       "bbox": {"xmin": lon, "ymin": lat}}
            purpose = row.get("basic_category")
            if purpose not in PURPOSES or (row.get("confidence") or 0) < 0.82 or row.get("operating_status") == "permanently_closed":
                continue
            names = row.get("names") or {}
            common = names.get("common") or {}
            name = next((n for key in ("zh-Hans", "zh", "zh-CN", "zh-Hant", "zh-TW", "")
                         if (n := valid_name(common.get(key) if key else names.get("primary")))), None)
            if not name:
                continue
            if re.search(r"地[鐵铁]|步行街|[車车]站|\b(?:metro|station)\b|(?:站|[車车]站)(?:\s|$)", name, re.I):
                continue
            if purpose in PLACE_NAME and not PLACE_NAME[purpose].search(name):
                continue
            bounds = row["bbox"]
            x, z = world(bounds["ymin"], bounds["xmin"])
            places[(math.floor(x / CELL_M), math.floor(z / CELL_M))].append((Point(x, z), name, purpose, row["id"]))
    return places


def load_tile(key):
    path = OUT / "tiles" / f"{key[0]}_{key[1]}.json.gz"
    if not path.exists():
        return []
    with gzip.open(path, "rt") as src:
        return json.load(src)["buildings"]


def read_regions():
    return json.load(gzip.open(OUT.parent / "exploration" / "regions.json.gz", "rt"))


def footprint_matches(mapped, official):
    """Yield mutual, unambiguous matches between two footprint collections."""
    index = STRtree(official)
    by_mapped, by_official = defaultdict(list), defaultdict(list)
    for i, polygon in enumerate(mapped):
        for j in index.query(polygon, predicate="intersects"):
            other = official[j]
            overlap = polygon.intersection(other).area
            if overlap < 0.72 * max(polygon.area, other.area):
                continue
            score = overlap / (polygon.area + other.area - overlap)
            if score >= 0.65:
                by_mapped[i].append((score, j))
                by_official[j].append((score, i))

    for i, candidates in by_mapped.items():
        candidates.sort(reverse=True)
        score, j = candidates[0]
        reverse = sorted(by_official[j], reverse=True)
        if reverse[0][1] != i:
            continue
        if (len(candidates) > 1 and score - candidates[1][0] < 0.12 or
                len(reverse) > 1 and score - reverse[1][0] < 0.12):
            continue
        yield i, j


def add_landsd_names(path, region, names, simplify):
    import ijson

    origin_x, origin_z = world(0, 0)
    scale_x, scale_z = world(1, 1)
    scale_x -= origin_x
    scale_z -= origin_z

    official, properties = [], []
    shared_names = defaultdict(list)
    with path.open("rb") as src:
        for feature in ijson.items(src, "features.item", use_float=True):
            props = feature["properties"]
            geo = feature["geometry"]
            if props["Status"] != "Active" or not props["BuildingCSUID"] or not geo or geo["type"] not in ("Polygon", "MultiPolygon"):
                continue
            polygon = affine_transform(shape(geo), [scale_x, 0, 0, scale_z, origin_x, origin_z]).buffer(0)
            if polygon.area < 20:
                continue
            official.append(polygon)
            name = None
            if props["BuildingBlockType"] in {"Tower", "Podium"}:
                name = valid_name(props["BuildingNameTC"]) or valid_name(props["BuildingNameEN"])
            if name:
                shared_names[simplify(name).casefold()].append(len(official) - 1)
            properties.append((props["BuildingCSUID"], name))
    if not official:
        raise ValueError("No current Lands Department building footprints in the input")

    mapped, records = [], []
    for cell in region["cells"]:
        for building in load_tile(tuple(map(int, cell.split(",")))):
            if len(building["footprint"]) < 4:
                continue
            polygon = Polygon(building["footprint"]).buffer(0)
            if polygon.area >= 20:
                mapped.append(polygon)
                records.append(building)

    added = 0
    for i, j in footprint_matches(mapped, official):
        source_id, name = properties[j]
        if not name:
            continue
        if any(other != j and official[other].distance(official[j]) < 180
               for other in shared_names[simplify(name).casefold()]):
            continue
        building = records[i]
        id_ = building["id"]
        existing = names.get(id_)
        if valid_name(building["name"]) or (existing and existing[3] == "osm"):
            continue
        point = mapped[i].representative_point()
        names[id_] = [name, round(point.x, 2), round(point.y, 2), "landsd-hk", source_id, simplify(name)]
        added += 1
    print(f"LandsD: matched {added} building names from {len(official)} footprints", flush=True)


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--places", type=Path, help="Overture Places GeoJSON sequence or JSONL records")
    args.add_argument("--landsd-hk", type=Path, help="Hong Kong CSDI Building layer in WGS84 GeoJSON")
    options = args.parse_args()

    mapped = Identities()
    mapped.apply_file(GD_PBF, locations=True, idx="flex_mem")
    mapped.apply_file(HK_PBF, locations=True, idx="flex_mem")
    places = load_places(options.places)
    regions = read_regions()
    coverage = defaultdict(list)
    for region, value in regions.items():
        for cell in value["cells"]:
            coverage[tuple(map(int, cell.split(",")))].append(region)

    packs = {region: {} for region in regions}
    region_ids = sorted(mapped.regions)
    boundaries = STRtree([mapped.regions[region] for region in region_ids])
    simplify = OpenCC("t2s").convert
    # A point can lie in a building whose centroid is assigned to the adjacent cell.
    footprint_tiles = set(coverage)
    for x, z in set(places).intersection(coverage):
        footprint_tiles.update((x + dx, z + dz) for dx, dz in product((-1, 0, 1), repeat=2))

    local_candidates = {}
    assignments = Counter()
    for key in sorted(footprint_tiles):
        buildings = load_tile(key)
        nearby_places = [row for dx, dz in product((-1, 0, 1), repeat=2)
                         for row in places.get((key[0] + dx, key[1] + dz), ())]
        matcher = STRtree([row[0] for row in nearby_places])
        for building in buildings:
            if len(building["footprint"]) < 4:
                continue
            id_ = building["id"]
            reported = valid_name(building["name"])
            relation_names = mapped.relations.get(id_, set())
            direct = mapped.ways.get(id_) or (next(iter(relation_names)) if len(relation_names) == 1 else None)
            polygon = Polygon(building["footprint"]).buffer(0) if nearby_places or (direct and direct != reported) else None
            matches = matcher.query(polygon, predicate="contains") if polygon is not None and nearby_places else []
            assignments.update(nearby_places[j][3] for j in matches)
            if direct:
                if direct != reported and polygon is not None and not polygon.is_empty:
                    point = polygon.representative_point()
                    local_candidates[id_] = (key, direct, point, "osm", id_)
                continue
            if reported or polygon is None or building["kind"] == "residential":
                continue
            labels = {}
            for j in matches:
                point, name, purpose, source_id = nearby_places[j]
                kinds, minimum_area = PURPOSES[purpose]
                if building["kind"] in kinds and polygon.area >= minimum_area and polygon.boundary.distance(point) >= 1.25:
                    labels.setdefault(simplify(name).casefold(), (name, point, source_id))
            if len(labels) == 1:
                name, point, source_id = next(iter(labels.values()))
                local_candidates[id_] = (key, name, point, "overture", source_id)

    # A point inside overlapping podium and tower outlines has no unique building match.
    for id_, (key, name, point, source, source_id) in local_candidates.items():
        if source == "overture" and assignments[source_id] != 1:
            continue
        for i in boundaries.query(point, predicate="covered_by"):
            region = region_ids[i]
            if region in coverage.get(key, ()):
                packs[region][id_] = [name, round(point.x, 2), round(point.y, 2), source, source_id, simplify(name)]

    if options.landsd_hk:
        add_landsd_names(options.landsd_hk, regions["hk"], packs["hk"], simplify)

    output = OUT.parent / "building-names"
    output.mkdir(exist_ok=True)
    for city, rows in packs.items():
        write(output / f"{city}.json.gz", rows)
        print(city, len(rows), dict(Counter(row[3] for row in rows.values())), flush=True)


if __name__ == "__main__":
    main()
