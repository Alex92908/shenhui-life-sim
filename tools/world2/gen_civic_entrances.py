#!/usr/bin/env python3
"""Associate surveyed entrances and civic facilities with World2 footprints."""

from collections import defaultdict
import gzip
import json
import math

import osmium
from shapely import Point, Polygon, STRtree

from gen_exploration_atlas import GD_PBF, OUT, write
from gen_shenzhen_metro import world

VENUES = {
    "school": "classroom", "university": "classroom", "kindergarten": "classroom",
    "hospital": "clinic", "clinic": "clinic", "library": "library",
    "cafe": "cafe", "supermarket": "market", "convenience": "market",
    "mall": "mall", "department_store": "mall",
}


class PublicPlaces(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.cells = defaultdict(list)

    def add(self, x, z, record):
        self.cells[f"{math.floor(x / 2000)},{math.floor(z / 2000)}"].append(record)

    def node(self, node):
        tags = node.tags
        entrance = tags.get("entrance") in {"main", "yes", "entrance"} and tags.get("access") not in {"private", "no"}
        kind = VENUES.get(tags.get("amenity")) or VENUES.get(tags.get("shop"))
        name = tags.get("name:zh") or tags.get("name")
        if not (entrance or (kind and name)) or not node.location.valid():
            return
        x, z = world(node.location)
        if entrance:
            self.add(x, z, ("entrance", x, z, tags.get("entrance") == "main", node.id))
        if kind and name:
            self.add(x, z, ("venue", x, z, kind, name))


def main():
    data = PublicPlaces()
    data.apply_file(GD_PBF, locations=True, idx="flex_mem")
    tiles = set(json.loads((OUT / "index.json").read_text())["cells"])
    regions = json.load(gzip.open(OUT.parent / "exploration/regions.json.gz"))
    coverage = defaultdict(list)
    for region, layout in regions.items():
        for cell in layout["cells"]:
            coverage[cell].append(region)
    packs = defaultdict(dict)
    for key, records in data.cells.items():
        if key not in tiles or key not in coverage:
            continue
        tile = json.load(gzip.open(OUT / "tiles" / f"{key.replace(',', '_')}.json.gz"))
        buildings, shapes = [], []
        for building in tile["buildings"]:
            if len(building["footprint"]) < 4:
                continue
            shape = Polygon(building["footprint"]).buffer(0)
            if not shape.is_empty:
                buildings.append(building)
                shapes.append(shape)
        index = STRtree(shapes)
        entries, venues = {}, {}
        for category, x, z, info, identifier in records:
            point = Point(x, z)
            nearby = index.query(point, predicate="dwithin", distance=1.65 if category == "entrance" else 16)
            if category == "entrance":
                for i in nearby:
                    distance = shapes[i].boundary.distance(point)
                    if distance > 1.65:
                        continue
                    building = buildings[i]["id"]
                    priority = (not info, distance, identifier)
                    if building not in entries or priority < entries[building][0]:
                        entries[building] = (priority, [x, z])
            elif len(nearby):
                i = min(nearby, key=lambda j: (round(shapes[j].distance(point), 2), buildings[j]["kind"] == "residential", shapes[j].area))
                building = buildings[i]
                if shapes[i].area >= 18 and (building["kind"] != "residential" or shapes[i].covers(point)):
                    venues.setdefault(building["id"], [identifier, info])
        result = {id_: {"entrance": entries[id_][1] if id_ in entries else None, "venue": venues.get(id_)}
                  for id_ in entries.keys() | venues.keys()}
        for region in coverage[key]:
            packs[region].update(result)
    output = OUT.parent / "civic"
    output.mkdir(exist_ok=True)
    for region in regions:
        write(output / f"{region}.json.gz", packs[region])
        print(region, len(packs[region]), flush=True)


if __name__ == "__main__":
    main()
