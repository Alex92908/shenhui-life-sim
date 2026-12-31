"""Restore a GeoPackage bridge gap only between matching, existing elevated road ends.
Run after audit_gba_coverage.py --spatial. Dry run unless --apply is passed.
"""
import argparse
import gzip
import json
import math
import sqlite3
from pathlib import Path

import shapely

from audit_gba_coverage import FULL, lonlat_to_enu


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("report", type=Path)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    source = args.source / "guangdong.gpkg" if args.source.is_dir() else args.source
    size = json.loads((FULL / "index.json").read_text())["cellSizeM"]
    db = sqlite3.connect(source.resolve().as_uri() + "?mode=ro", uri=True)
    candidates = {r["id"] for r in json.loads(args.report.read_text())["bridgeReview"]
                  if r["name"] and (r["bridgeGap"] or 0) > 10 and (r["roadGap"] or 0) > 5}
    query = "SELECT osm_id,geom,name,fclass,layer,oneway FROM gis_osm_roads_free WHERE bridge='T'"
    for oid, blob, name, kind, layer, direction in db.execute(query):
        if oid not in candidates or layer <= 0 or direction not in ("F", "B", "T"):
            continue
        offset = 8 + [0, 32, 48, 48, 64][(blob[3] >> 1) & 7]
        parts = shapely.get_parts(shapely.from_wkb(blob[offset:]))
        if len(parts) != 1:
            continue
        points = [[round(v, 2) for v in lonlat_to_enu(*p[:2])] for p in parts[0].coords]
        if direction == "T":
            points.reverse()
        xs, zs = zip(*points)
        files = [FULL / "tiles" / f"{i}_{j}.json.gz"
                 for i in range(math.floor(min(xs)/size), math.floor(max(xs)/size)+1)
                 for j in range(math.floor(min(zs)/size), math.floor(max(zs)/size)+1)]
        if not all(f.exists() for f in files):
            continue
        tiles = {f: json.loads(gzip.decompress(f.read_bytes())) for f in files}
        roads = [r for data in tiles.values() for r in data["roads"]]
        if any(str(r.get("osmId")) == oid for r in roads):
            continue
        peers = [r for r in roads if r.get("bridge") and r.get("layer") == layer
                 and r.get("name") == name and r["kind"] == kind and r["points"]]
        if not all(any(math.dist(points[end], r["points"][-1-end]) < .03 for r in peers)
                   for end in (0, -1)):
            continue
        print(oid, name, layer, [f.name for f in files])
        if args.apply:
            road = dict(id="r"+oid, osmId=int(oid), name=name, kind=kind,
                        oneway=int(direction != "B"), bridge="yes", layer=layer,
                        surface=None, widthM=None, lanes=None, incline=None, points=points)
            for f, data in tiles.items():
                data["roads"].append(road)
                raw = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()
                f.write_bytes(gzip.compress(raw, compresslevel=5, mtime=0))
    db.close()


if __name__ == "__main__":
    main()
