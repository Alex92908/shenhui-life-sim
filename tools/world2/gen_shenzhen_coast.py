"""Bake the OSM Shenzhen coast into streamable sea and shallow-water polygons."""

import gzip
import json
import math
from pathlib import Path
import sys

from shapely import box, unary_union
from shapely.ops import transform

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools/terrain"))
from landpoly import BBOX, pieces

CELL = 2000
LAT, LON = 22.54875, 113.9515
METRES_X = 111320 * math.cos(math.radians(LAT))


def project(x, y, z=None):
    return (x - LON) * METRES_X, (LAT - y) * 111320


def polygon_rows(shape):
    if shape.geom_type == "Polygon":
        if shape.area >= 2:
            yield [[[round(x, 2), round(z, 2)] for x, z in ring.coords]
                   for ring in [shape.exterior, *shape.interiors]]
    elif hasattr(shape, "geoms"):
        for part in shape.geoms:
            yield from polygon_rows(part)


def main():
    polygons, land_flags = pieces("sz")
    land = transform(project, unary_union([polygon for polygon, flag in zip(polygons, land_flags) if flag]))
    left, bottom, right, top = BBOX["sz"]
    frame = transform(project, box(left + 0.0001, bottom + 0.0001, right - 0.0001, top - 0.0001))
    ocean = frame.difference(land).simplify(0.7, preserve_topology=True)
    shoals = ocean.intersection(land.buffer(19, quad_segs=3)).simplify(0.55, preserve_topology=True)
    west, north, east, south = frame.bounds
    cells = {}
    for x in range(math.floor(west / CELL), math.ceil(east / CELL)):
        for z in range(math.floor(north / CELL), math.ceil(south / CELL)):
            tile = box(x * CELL, z * CELL, (x + 1) * CELL, (z + 1) * CELL)
            sea = list(polygon_rows(ocean.intersection(tile)))
            if not sea:
                continue
            shallow = list(polygon_rows(shoals.intersection(tile)))
            cells[f"{x},{z}"] = [sea, shallow]
    path = ROOT / "client/public/world2/cities/shenzhen-coast.json.gz"
    with gzip.GzipFile(path, "wb", mtime=0) as file:
        file.write(json.dumps({"source": "OpenStreetMap contributors (ODbL)", "cellSize": CELL, "bounds": frame.bounds,
                               "cells": cells}, separators=(",", ":")).encode())
    print(f"{len(cells)} coastal water cells, {path.stat().st_size:,} compressed bytes")


if __name__ == "__main__":
    main()
