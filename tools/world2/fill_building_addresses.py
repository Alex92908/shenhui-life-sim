#!/usr/bin/env python3
"""Add street addresses that are tagged on the building itself.

A residential footprint with no surveyed name stays unnamed. An addr:street and
addr:housenumber on that same way or multipolygon becomes its label. Nearby
shop names are not copied onto the building.
"""

from collections import defaultdict
import gzip
import json
from pathlib import Path

import osmium

from gen_building_names import valid_name
from gen_exploration_atlas import OUT, write
from gen_full_city_tiles import GD_PBF, HK_PBF

ROOT = OUT.parent
NAMES = ROOT / "building-names"
REGIONS = json.load(gzip.open(ROOT / "exploration" / "regions.json.gz", "rt"))
CELL_REGION = {cell: region for region, value in REGIONS.items() for cell in value["cells"]}


def address_label(tags):
    street = (tags.get("addr:street") or "").strip()
    number = (tags.get("addr:housenumber") or "").strip()
    if not street or not number:
        return None
    if "号" not in number and "號" not in number:
        number = f"{number}号"
    label = number if number.startswith(street) else f"{street}{number}"
    return valid_name(label)


class Addresses(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.labels = {}

    def way(self, way):
        if way.tags.get("building", "no") == "no":
            return
        if label := address_label(way.tags):
            self.labels[f"b{way.id}"] = label

    def relation(self, relation):
        tags = relation.tags
        if tags.get("type") != "multipolygon" or tags.get("building", "no") == "no":
            return
        if not (label := address_label(tags)):
            return
        outers = [member.ref for member in relation.members if member.type == "w" and member.role in {"", "outer"}]
        if len(outers) == 1:
            self.labels.setdefault(f"b{outers[0]}", label)


def main():
    found = Addresses()
    for path in (GD_PBF, HK_PBF):
        if path.exists():
            found.apply_file(path)
    print(f"address tags {len(found.labels)}", flush=True)
    packs = {}
    for region in REGIONS:
        path = NAMES / f"{region}.json.gz"
        packs[region] = json.load(gzip.open(path, "rt")) if path.exists() else {}
    added = defaultdict(int)
    for path in sorted((OUT / "tiles").glob("*.json.gz")):
        region = CELL_REGION.get(path.name.split(".")[0].replace("_", ",", 1))
        if not region:
            continue
        pack = packs[region]
        with gzip.open(path, "rt") as src:
            buildings = json.load(src)["buildings"]
        for building in buildings:
            id_ = building["id"]
            if id_ in pack or valid_name(building.get("name")) or id_ not in found.labels:
                continue
            ring = building.get("footprint") or []
            if len(ring) < 3:
                continue
            x = round(sum(point[0] for point in ring) / len(ring), 2)
            z = round(sum(point[1] for point in ring) / len(ring), 2)
            label = found.labels[id_]
            pack[id_] = [label, x, z, "osm-address", id_, label]
            added[region] += 1
    for region, pack in packs.items():
        write(NAMES / f"{region}.json.gz", pack)
    print(dict(added), flush=True)


if __name__ == "__main__":
    main()
