#!/usr/bin/env python3
"""Export ordered OSM bus-route stops that fall inside the playable city cells.

Stop order is the relation member order. Platform nodes are used when a route
lists them; otherwise the stop nodes are used. A missing city cell breaks the
sequence, so a later stop is not offered as the next hop.
OSM data is © OpenStreetMap contributors, ODbL.
"""

from collections import defaultdict
import gzip
import json
import math

import osmium

from gen_exploration_atlas import OUT, write
from gen_full_city_tiles import GD_PBF, HK_PBF
from gen_shenzhen_metro import world

ROOT = OUT.parent
REGIONS = json.load(gzip.open(ROOT / "exploration" / "regions.json.gz", "rt"))
CELL_REGION = {cell: region for region, value in REGIONS.items() for cell in value["cells"]}
PLATFORM = {"platform", "platform_entry_only", "platform_exit_only"}
STOP = {"stop", "stop_entry_only", "stop_exit_only"}
PBF = [GD_PBF, HK_PBF]


def members(relation, roles):
    return [member.ref for member in relation.members if member.type == "n" and member.role in roles]


class Routes(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.routes = []
        self.stop_ids = set()

    def relation(self, relation):
        tags = relation.tags
        if tags.get("type") != "route" or tags.get("route") != "bus":
            return
        if any(tags.get(key) not in {None, "no"} for key in ("disused", "abandoned", "was:route")):
            return
        stops = members(relation, PLATFORM)
        if len(stops) < 2:
            stops = members(relation, STOP)
        if len(stops) < 2:
            return
        name = (tags.get("name:zh") or tags.get("name:zh-Hans") or tags.get("name") or "").strip()
        ref = (tags.get("ref") or "").strip()
        if not name and not ref:
            return
        self.routes.append((ref[:24], name[:80], stops))
        self.stop_ids.update(stops)


class Stops(osmium.SimpleHandler):
    def __init__(self, wanted):
        super().__init__()
        self.wanted = wanted
        self.stops = {}

    def node(self, node):
        if node.id not in self.wanted or not node.location.valid():
            return
        name = (node.tags.get("name:zh") or node.tags.get("name:zh-Hans") or node.tags.get("name") or "").strip()
        if len(name) < 2:
            return
        x, z = world(node.location)
        cell = f"{math.floor(x / 2000)},{math.floor(z / 2000)}"
        if cell not in CELL_REGION:
            return
        self.stops[node.id] = (name, round(x, 2), round(z, 2), CELL_REGION[cell])


def sequences(route, located):
    run = []
    region = None
    for stop_id in route:
        stop = located.get(stop_id)
        if not stop or (region and stop[3] != region):
            if len(run) >= 2:
                yield region, run
            run = [stop] if stop else []
            region = stop[3] if stop else None
            continue
        region = stop[3]
        if not run or run[-1][0] != stop[0]:
            run.append(stop)
    if len(run) >= 2 and region:
        yield region, run


def main():
    routes = Routes()
    for path in PBF:
        if path.exists():
            routes.apply_file(path)
    located = Stops(routes.stop_ids)
    for path in PBF:
        if path.exists():
            located.apply_file(path, locations=True, idx="flex_mem")
    packs = defaultdict(list)
    seen = set()
    for ref, name, stops in routes.routes:
        for region, run in sequences(stops, located.stops):
            compact = [[stop[0], stop[1], stop[2]] for stop in run]
            key = (region, ref, name, tuple(stop[0] for stop in compact))
            if key in seen:
                continue
            seen.add(key)
            packs[region].append({"ref": ref, "name": name, "stops": compact})
    output = ROOT / "transit" / "bus-routes.json.gz"
    payload = {
        "source": "OpenStreetMap route=bus stop order, © OpenStreetMap contributors, ODbL",
        "routes": [route for region in sorted(packs) for route in packs[region]],
    }
    write(output, payload)
    print({region: len(rows) for region, rows in sorted(packs.items())}, "total", len(payload["routes"]), flush=True)


if __name__ == "__main__":
    main()
