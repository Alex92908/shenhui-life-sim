#!/usr/bin/env python3
"""Bake regional sea and shoals from OSM's directed coastline ways."""

import math

import osmium
from shapely import LineString, STRtree, box, polygonize, unary_union

from gen_exploration_atlas import GD_PBF, OUT, write
from gen_shenzhen_metro import world

CELL = 2000
FRAME = (-188000, -90000, 139000, 84000)


class Coasts(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.lines = []

    def way(self, way):
        if way.tags.get("natural") != "coastline":
            return
        points = [world(node.location) for node in way.nodes if node.location.valid()]
        if len(points) >= 2:
            self.lines.append(LineString(points))


def rows(shape):
    if shape.geom_type == "Polygon":
        if shape.area > 5:
            yield [[[round(x, 2), round(z, 2)] for x, z in ring.coords]
                   for ring in (shape.exterior, *shape.interiors)]
    elif hasattr(shape, "geoms"):
        for part in shape.geoms:
            yield from rows(part)


def main():
    handler = Coasts()
    handler.apply_file(GD_PBF, locations=True, idx="flex_mem")
    frame = box(*FRAME)
    clipped = [line.intersection(frame) for line in handler.lines if line.intersects(frame)]
    parts = polygonize(list(unary_union([*clipped, frame.boundary]).geoms))
    segments = [(a, b) for line in handler.lines if line.intersects(frame)
                for a, b in zip(line.coords, list(line.coords)[1:]) if a != b]
    index = STRtree([LineString(segment) for segment in segments])
    land = []
    for shape in parts.geoms:
        if shape.area <= 5:
            continue
        sample = shape.representative_point()
        (x, z), (bx, bz) = segments[index.nearest(sample)]
        # OSM land is left of the directed shoreline. ENU z increases south.
        if (bx - x) * (sample.y - z) - (bz - z) * (sample.x - x) < 0:
            land.append(shape)
    coastline = unary_union(land).simplify(1.3, preserve_topology=True)
    sea = frame.difference(coastline)
    shallow = sea.intersection(coastline.buffer(16, quad_segs=3))
    tiles = {}
    left, top, right, bottom = FRAME
    for x in range(math.floor(left / CELL), math.ceil(right / CELL)):
        for z in range(math.floor(top / CELL), math.ceil(bottom / CELL)):
            tile = box(x * CELL, z * CELL, (x + 1) * CELL, (z + 1) * CELL)
            water = list(rows(sea.intersection(tile)))
            if water:
                tiles[f"{x},{z}"] = [water, list(rows(shallow.intersection(tile)))]
    path = OUT.parent / "bay-coast.json.gz"
    write(path, {"source": "OpenStreetMap contributors (ODbL)", "bounds": FRAME, "cellSize": CELL, "cells": tiles})
    print(path, len(tiles), path.stat().st_size, flush=True)


if __name__ == "__main__":
    main()
