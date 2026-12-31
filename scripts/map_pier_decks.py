"""Extract surveyed Central Pier outlines from a local OSM PBF (© OpenStreetMap contributors, ODbL)."""
import argparse
import json
from pathlib import Path

import osmium
from merge_gpkg_buildings_into_tiles import lonlat_to_enu

WAYS = {389896948, 389896949, 1240365457, 1482898518, *range(1483823676, 1483823682)}
OUTPUT = Path(__file__).resolve().parents[1] / "client/src/world2/data/centralPiers.json"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pbf")
    args = parser.parse_args()
    piers = {}
    source = osmium.FileProcessor(args.pbf).with_locations().with_filter(
        osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.TagFilter(("man_made", "pier")))
    for way in source:
        if way.id not in WAYS or not way.is_closed():
            continue
        ring = [[round(v, 2) for v in lonlat_to_enu(n.lon, n.lat)] for n in way.nodes]
        if any(x // 2000 != 10 or z // 2000 != 14 for x, z in ring):
            raise ValueError(f"Pier {way.id} crosses tile boundary")
        piers[way.id] = dict(osmId=way.id, name=way.tags.get("name"), footprint=ring)
    if WAYS != piers.keys():
        raise ValueError(f"Review changed pier outlines {WAYS - piers.keys()}")
    OUTPUT.write_text(json.dumps(list(piers.values()), ensure_ascii=False) + "\n", encoding="utf8")


if __name__ == "__main__":
    main()
