#!/usr/bin/env python3
"""Real footprints for the towers already on the map, and Shenzhen's own arteries.

The 8-floor export only stored a center and a height, so those masses were
drawn as estimated rectangles. This reads the same OSM ways and keeps the
ring when it lands on one of those centers. Shenzhen motorway, trunk,
primary and secondary roads are added beside the existing named avenues:
a segment that already lies on one of those avenues is left out.

Writes gzip-compressed JSON at client/public/world2/cities/shenzhen-detail.json.gz.
Data (c) OpenStreetMap contributors, ODbL.
"""

from __future__ import annotations

import json
import gzip
import math
import sys
from pathlib import Path

import osmium

sys.path.insert(0, str(Path(__file__).resolve().parent))
from gen_region_fabric import (  # noqa: E402
    GD,
    HK,
    ROOT,
    Grid,
    clean_ring,
    enu,
    in_shenzhen,
    in_slice,
)

ROADS = {
    "motorway": 28,
    "trunk": 22,
    "primary": 16,
    "secondary": 12,
    "motorway_link": 12,
    "trunk_link": 12,
}
KEEP_ROAD = {"motorway", "trunk", "primary", "secondary", "motorway_link", "trunk_link"}


def load_blocks(path: Path, marker: str) -> list[tuple[float, float]]:
    text = path.read_text()
    i = text.index(marker)
    i = text.index("= [", i)
    j = text.index("];", i)
    return [(row[0], row[1]) for row in json.loads(text[i + 2 : j + 1])]


def load_arteries() -> list[tuple[float, float, float, float]]:
    text = (ROOT / "client/src/world2/data/shenzhenWide.ts").read_text()
    i = text.index("export const ARTERIES = ") + len("export const ARTERIES = ")
    roads, _end = json.JSONDecoder().raw_decode(text[i:])
    segments = []
    for road in roads:
        points = road["points"]
        for a, b in zip(points, points[1:]):
            segments.append((a[0], a[1], b[0], b[1]))
    return segments


def point_segment(px: float, pz: float, ax: float, az: float, bx: float, bz: float) -> float:
    dx, dz = bx - ax, bz - az
    length = dx * dx + dz * dz
    if length < 1:
        return math.hypot(px - ax, pz - az)
    t = max(0.0, min(1.0, ((px - ax) * dx + (pz - az) * dz) / length))
    return math.hypot(px - (ax + t * dx), pz - (az + t * dz))


def nearest(grid: Grid, x: float, z: float, dist: float) -> tuple[float, float] | None:
    cx, cz = math.floor(x / grid.cell), math.floor(z / grid.cell)
    span = int(math.ceil(dist / grid.cell))
    best = dist * dist
    hit = None
    for ix in range(cx - span, cx + span + 1):
        for iz in range(cz - span, cz + span + 1):
            for sx, sz in grid.bins.get((ix, iz), ()):
                d2 = (x - sx) ** 2 + (z - sz) ** 2
                if d2 < best:
                    best = d2
                    hit = (sx, sz)
    return hit


class Detail(osmium.SimpleHandler):
    def __init__(self, blocks: Grid, arteries: list[tuple[float, float, float, float]], roads: bool):
        super().__init__()
        self.blocks = blocks
        self.arteries = arteries
        self.want_roads = roads
        self.best: dict[tuple[float, float], tuple[float, list[tuple[float, float]]]] = {}
        self.roads: list[tuple[str, list[float]]] = []

    def _on_artery(self, x: float, z: float) -> bool:
        return any(point_segment(x, z, *seg) < 90 for seg in self.arteries)

    def way(self, w):
        highway = w.tags.get("highway")
        if self.want_roads and highway in KEEP_ROAD:
            self._road(w, highway)
        if not w.tags.get("building"):
            return
        try:
            levels = float(w.tags.get("building:levels", "0"))
        except ValueError:
            levels = 0.0
        raw = str(w.tags.get("height", "")).replace("m", "").strip()
        try:
            tagged = float(raw)
        except ValueError:
            tagged = 0.0
        if levels < 8 and tagged < 24:
            return
        nodes: list[tuple[float, float]] = []
        gate = None
        for node in w.nodes:
            if not node.location.valid():
                continue
            if gate is None:
                gate = (node.location.lat, node.location.lon)
            nodes.append(enu(node.location.lat, node.location.lon))
        if gate is None or len(nodes) < 4:
            return
        # Cheap reject before the ring cleanup: the way's first node has to
        # sit somewhere a tower center could match.
        gx, gz = enu(*gate)
        if nearest(self.blocks, gx, gz, 400) is None:
            return
        ring = clean_ring(nodes, span=200, max_area=20000)
        if not ring:
            return
        cx = sum(p[0] for p in ring) / len(ring)
        cz = sum(p[1] for p in ring) / len(ring)
        if in_slice(cx, cz):
            return
        hit = nearest(self.blocks, cx, cz, 22)
        if hit is None:
            return
        dist = math.hypot(cx - hit[0], cz - hit[1])
        prev = self.best.get(hit)
        if prev is None or dist < prev[0]:
            self.best[hit] = (dist, ring)

    def _road(self, w, highway: str) -> None:
        run: list[tuple[float, float]] = []
        runs: list[list[tuple[float, float]]] = []
        last: tuple[float, float] | None = None

        def flush() -> None:
            nonlocal run, last
            if last and run and math.hypot(last[0] - run[-1][0], last[1] - run[-1][1]) >= 12:
                run.append(last)
            kept: list[tuple[float, float]] = []
            for point in run:
                if self._on_artery(point[0], point[1]):
                    if len(kept) >= 2:
                        runs.append(kept)
                    kept = []
                    continue
                kept.append(point)
            if len(kept) >= 2:
                runs.append(kept)
            run = []
            last = None

        for node in w.nodes:
            if not node.location.valid():
                flush()
                continue
            lat, lon = node.location.lat, node.location.lon
            if not in_shenzhen(lat, lon):
                flush()
                continue
            point = enu(lat, lon)
            last = point
            if not run or math.hypot(point[0] - run[-1][0], point[1] - run[-1][1]) >= 70:
                run.append(point)
        flush()
        width = ROADS[highway]
        for part in runs:
            flat = [width]
            for x, z in part:
                flat.extend((round(x, 1), round(z, 1)))
            self.roads.append((highway, flat))


def main() -> None:
    blocks = Grid(48)
    for path, marker in (
        (ROOT / "client/src/world2/data/shenzhenBlocks.ts", "SHENZHEN_BLOCKS"),
        (ROOT / "client/src/world2/data/hongkongWide.ts", "HONGKONG_BLOCKS"),
    ):
        for x, z in load_blocks(path, marker):
            blocks.add(x, z)
    arteries = load_arteries()
    gd = Detail(blocks, arteries, roads=True)
    hk = Detail(blocks, arteries, roads=False)
    if GD.exists():
        gd.apply_file(str(GD), locations=True)
    if HK.exists():
        hk.apply_file(str(HK), locations=True)
    best = dict(gd.best)
    for key, item in hk.best.items():
        prev = best.get(key)
        if prev is None or item[0] < prev[0]:
            best[key] = item
    rings = []
    for (x, z), (_dist, ring) in best.items():
        row = [x, z]
        for px, pz in ring:
            row.extend((px, pz))
        rings.append(row)
    roads = [flat for _kind, flat in gd.roads]
    if len(roads) > 20000:
        roads = [flat for kind, flat in gd.roads if kind != "secondary"]
    out = ROOT / "client/public/world2/cities/shenzhen-detail.json.gz"
    out.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps({"towerRings": rings, "roads": roads}, separators=(",", ":")).encode()
    out.write_bytes(gzip.compress(payload, compresslevel=9, mtime=0))
    print("rings", len(rings), "of", sum(len(b) for b in blocks.bins.values()), "roads", len(roads), "compressed bytes", out.stat().st_size)


if __name__ == "__main__":
    main()
