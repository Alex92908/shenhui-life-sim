#!/usr/bin/env python3
"""Mid-rise fabric the 8-floor export left out, with the real OSM footprint.

Shenzhen and urban Huizhou come from guangdong-261113.osm.pbf.
Hong Kong comes from hong-kong-261113.osm.pbf.
A building is kept when it is tagged 5–7 floors, or 15–24 m, and it does
not sit on a tower or a named place that already has a mesh.
Motorway, trunk and primary roads are kept for Huizhou and Hong Kong.
 Writes gzip-compressed JSON at client/public/world2/region-fabric.json.gz.

Data (c) OpenStreetMap contributors, ODbL.
"""

from __future__ import annotations

import json
import gzip
import math
import re
from collections import defaultdict
from pathlib import Path

import osmium

ROOT = Path(__file__).resolve().parents[2]
GD = ROOT / "guangdong-261113.osm.pbf"
HK = ROOT / "hong-kong-261113.osm.pbf"
ORIGIN = {"lat": 22.54875, "lon": 113.9515}
M = 111320.0
COS = math.cos(math.radians(ORIGIN["lat"]))
SLICE = (-640.9, 640.9, -608.4, 608.4)
SKIP_KIND = {"roof", "garage", "garages", "shed", "kiosk", "toilets", "hut", "cabin", "greenhouse", "ruins", "service", "transformer"}
ROAD_W = {"motorway": 28, "trunk": 22, "primary": 16, "motorway_link": 12, "trunk_link": 12}


def enu(lat: float, lon: float) -> tuple[float, float]:
    return ((lon - ORIGIN["lon"]) * M * COS, (ORIGIN["lat"] - lat) * M)


def in_slice(x: float, z: float) -> bool:
    return SLICE[0] <= x <= SLICE[1] and SLICE[2] <= z <= SLICE[3]


def in_shenzhen(lat: float, lon: float) -> bool:
    return 22.40 <= lat <= 22.86 and 113.75 <= lon <= 114.63


def in_huicheng(lat: float, lon: float) -> bool:
    return 23.02 <= lat <= 23.16 and 114.32 <= lon <= 114.48


def in_hongkong(lat: float, lon: float) -> bool:
    if 22.43 <= lat <= 22.86 and 113.75 <= lon <= 114.63:
        return False
    return 22.13 <= lat <= 22.56 and 113.82 <= lon <= 114.50


def near_place(lat: float, lon: float, places: list[tuple[float, float]], dlat: float, dlon: float) -> bool:
    for plat, plon in places:
        if abs(lat - plat) <= dlat and abs(lon - plon) <= dlon:
            return True
    return False


def load_centers(path: Path, marker: str) -> list[tuple[float, float]]:
    text = path.read_text()
    i = text.index(marker)
    i = text.index("= [", i)
    j = text.index("];", i)
    return [(row[0], row[1]) for row in json.loads(text[i + 2 : j + 1])]


def load_named(path: Path) -> list[tuple[float, float]]:
    sites = []
    for blob in re.findall(r"\{[^{}]+\}", path.read_text()):
        xm = re.search(r'"x":\s*(-?[\d.]+)', blob)
        zm = re.search(r'"z":\s*(-?[\d.]+)', blob)
        hm = re.search(r'"height":\s*(-?[\d.]+)', blob)
        if xm and zm and hm and float(hm.group(1)) >= 12:
            sites.append((float(xm.group(1)), float(zm.group(1))))
    return sites


def load_place_ll(path: Path) -> list[tuple[float, float]]:
    """Inverse of ENU, only used as a proximity gate for Huizhou towns."""
    out = []
    for blob in re.findall(r"\{[^{}]+\}", path.read_text()):
        xm = re.search(r'"x":\s*(-?[\d.]+)', blob)
        zm = re.search(r'"z":\s*(-?[\d.]+)', blob)
        if not xm or not zm:
            continue
        x, z = float(xm.group(1)), float(zm.group(1))
        lon = ORIGIN["lon"] + x / (M * COS)
        lat = ORIGIN["lat"] - z / M
        out.append((lat, lon))
    return out


class Grid:
    def __init__(self, cell: float):
        self.cell = cell
        self.bins: dict[tuple[int, int], list[tuple[float, float]]] = {}

    def add(self, x: float, z: float) -> None:
        key = (math.floor(x / self.cell), math.floor(z / self.cell))
        self.bins.setdefault(key, []).append((x, z))

    def near(self, x: float, z: float, dist: float) -> bool:
        cx, cz = math.floor(x / self.cell), math.floor(z / self.cell)
        span = int(math.ceil(dist / self.cell))
        limit = dist * dist
        for ix in range(cx - span, cx + span + 1):
            for iz in range(cz - span, cz + span + 1):
                for sx, sz in self.bins.get((ix, iz), ()):
                    if (x - sx) ** 2 + (z - sz) ** 2 < limit:
                        return True
        return False


def perp(p: tuple[float, float], a: tuple[float, float], b: tuple[float, float]) -> float:
    dx, dz = b[0] - a[0], b[1] - a[1]
    length = math.hypot(dx, dz) or 1.0
    return abs((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / length


def simplify(pts: list[tuple[float, float]], eps: float) -> list[tuple[float, float]]:
    if len(pts) < 3:
        return pts
    worst = 0.0
    index = 0
    for i in range(1, len(pts) - 1):
        dist = perp(pts[i], pts[0], pts[-1])
        if dist > worst:
            worst = dist
            index = i
    if worst > eps and index:
        left = simplify(pts[: index + 1], eps)
        right = simplify(pts[index:], eps)
        return left[:-1] + right
    return [pts[0], pts[-1]]


def ring_area(pts: list[tuple[float, float]]) -> float:
    total = 0.0
    for i, (x1, z1) in enumerate(pts):
        x2, z2 = pts[(i + 1) % len(pts)]
        total += x1 * z2 - x2 * z1
    return abs(total) * 0.5


def clean_ring(raw: list[tuple[float, float]], span: float = 160, max_area: float = 12000) -> list[tuple[float, float]] | None:
    pts: list[tuple[float, float]] = []
    for x, z in raw:
        if pts and math.hypot(x - pts[-1][0], z - pts[-1][1]) < 0.8:
            continue
        pts.append((x, z))
    if len(pts) >= 2 and math.hypot(pts[0][0] - pts[-1][0], pts[0][1] - pts[-1][1]) < 0.8:
        pts.pop()
    if len(pts) < 3:
        return None
    # The ring is open here. Closing it first makes the baseline a point,
    # and every footprint collapses.
    if len(pts) <= 10:
        simple = pts
    else:
        far = max(range(1, len(pts)), key=lambda i: (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2)
        left = simplify(pts[: far + 1], 1.2)
        right = simplify(pts[far:] + [pts[0]], 1.2)
        simple = left[:-1] + right[:-1]
    if len(simple) > 14:
        step = math.ceil(len(simple) / 14)
        simple = simple[::step]
    if len(simple) < 3:
        return None
    xs = [p[0] for p in simple]
    zs = [p[1] for p in simple]
    if max(xs) - min(xs) > span or max(zs) - min(zs) > span:
        return None
    area = ring_area(simple)
    if area < 40 or area > max_area:
        return None
    return [(round(x, 1), round(z, 1)) for x, z in simple]


class Scan(osmium.SimpleHandler):
    def __init__(self, mode: str, towers: Grid, named: Grid, towns: list[tuple[float, float]]):
        super().__init__()
        self.mode = mode
        self.towers = towers
        self.named = named
        self.towns = towns
        self.placed = Grid(16)
        self.fabric: list[tuple[float, float, list[tuple[float, float]]]] = []
        self.roads: list[list[float]] = []

    def _keep_building(self, lat: float, lon: float) -> bool:
        if self.mode == "gd":
            return in_shenzhen(lat, lon) or in_huicheng(lat, lon) or near_place(lat, lon, self.towns, 0.012, 0.014)
        return in_hongkong(lat, lon)

    def _keep_road(self, lat: float, lon: float) -> bool:
        if self.mode == "gd":
            return in_huicheng(lat, lon) or near_place(lat, lon, self.towns, 0.02, 0.022)
        return in_hongkong(lat, lon)

    def way(self, w):
        highway = w.tags.get("highway")
        if highway in ROAD_W and self._road_ok(w, highway):
            return
        kind = w.tags.get("building")
        if not kind or kind in SKIP_KIND:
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
        mid = (5 <= levels < 8) or (15 <= tagged < 24 and levels < 8)
        if not mid:
            return
        gate_lat = gate_lon = None
        nodes: list[tuple[float, float]] = []
        for node in w.nodes:
            if not node.location.valid():
                continue
            if gate_lat is None:
                gate_lat, gate_lon = node.location.lat, node.location.lon
                if not self._keep_building(gate_lat, gate_lon):
                    return
            nodes.append(enu(node.location.lat, node.location.lon))
        if gate_lat is None or len(nodes) < 4:
            return
        ring = clean_ring(nodes)
        if not ring:
            return
        cx = sum(p[0] for p in ring) / len(ring)
        cz = sum(p[1] for p in ring) / len(ring)
        if in_slice(cx, cz) or self.towers.near(cx, cz, 28) or self.named.near(cx, cz, 70) or self.placed.near(cx, cz, 8):
            return
        height = tagged if 12 <= tagged <= 40 else levels * 3.2
        if height < 14 or height > 40:
            height = max(14.0, min(32.0, levels * 3.2 if levels else 18.0))
        self.placed.add(cx, cz)
        self.fabric.append((levels or tagged / 3.2, round(height, 1), ring))

    def _road_ok(self, w, highway: str) -> bool:
        run: list[tuple[float, float]] = []
        runs: list[list[tuple[float, float]]] = []
        last: tuple[float, float] | None = None

        def flush() -> None:
            nonlocal run, last
            if last and run and math.hypot(last[0] - run[-1][0], last[1] - run[-1][1]) >= 12:
                run.append(last)
            if len(run) >= 2:
                runs.append(run)
            run = []
            last = None

        for node in w.nodes:
            if not node.location.valid():
                flush()
                continue
            lat, lon = node.location.lat, node.location.lon
            if not self._keep_road(lat, lon):
                flush()
                continue
            point = enu(lat, lon)
            last = point
            if not run or math.hypot(point[0] - run[-1][0], point[1] - run[-1][1]) >= 70:
                run.append(point)
        flush()
        width = ROAD_W[highway]
        for part in runs:
            if len(part) < 2:
                continue
            flat = [width]
            for x, z in part:
                flat.extend((round(x, 1), round(z, 1)))
            self.roads.append(flat)
        return True


def main() -> None:
    towers = Grid(48)
    for path, marker in (
        (ROOT / "client/src/world2/data/shenzhenBlocks.ts", "SHENZHEN_BLOCKS"),
        (ROOT / "client/src/world2/data/hongkongWide.ts", "HONGKONG_BLOCKS"),
    ):
        for x, z in load_centers(path, marker):
            towers.add(x, z)
    named = Grid(80)
    for path in (
        ROOT / "client/src/world2/data/shenzhenWide.ts",
        ROOT / "client/src/world2/data/huizhouWide.ts",
        ROOT / "client/src/world2/data/hongkongWide.ts",
    ):
        for x, z in load_named(path):
            named.add(x, z)
    towns = load_place_ll(ROOT / "client/src/world2/data/huizhouWide.ts")

    gd = Scan("gd", towers, named, towns)
    hk = Scan("hk", towers, named, towns)
    if GD.exists():
        gd.apply_file(str(GD), locations=True)
    if HK.exists():
        hk.apply_file(str(HK), locations=True)

    fabric = gd.fabric + hk.fabric
    if len(fabric) > 70000:
        fabric = [row for row in fabric if row[0] >= 6]
    roads = gd.roads + hk.roads
    rows = [[height, *[coord for point in ring for coord in point]] for _levels, height, ring in fabric]
    out = ROOT / "client/public/world2/region-fabric"
    out.mkdir(parents=True, exist_ok=True)
    tiles: dict[str, dict[str, list[list[float]]]] = defaultdict(lambda: {"buildings": [], "roads": []})
    cell_m = 8_000

    def key(x: float, z: float) -> str:
        return f"{math.floor(x / cell_m)},{math.floor(z / cell_m)}"

    for row in rows:
        points = list(zip(row[1::2], row[2::2]))
        if points:
            x = sum(p[0] for p in points) / len(points)
            z = sum(p[1] for p in points) / len(points)
            tiles[key(x, z)]["buildings"].append(row)
    for row in roads:
        width = row[0]
        for i in range(1, len(row) - 2, 2):
            ax, az, bx, bz = row[i:i + 4]
            tiles[key((ax + bx) / 2, (az + bz) / 2)]["roads"].append([width, ax, az, bx, bz])

    cell_keys = sorted(tiles, key=lambda item: tuple(map(int, item.split(","))))
    for cell_key in cell_keys:
        filename = cell_key.replace(",", "_") + ".json.gz"
        payload = json.dumps(tiles[cell_key], separators=(",", ":")).encode()
        (out / filename).write_bytes(gzip.compress(payload, compresslevel=9, mtime=0))
    for stale in out.glob("*.json.gz"):
        if stale.stem.removesuffix(".json") not in {k.replace(",", "_") for k in cell_keys}:
            stale.unlink()
    index = {"version": 1, "cellSizeM": cell_m, "cells": cell_keys}
    index_path = out / "index.json"
    index_path.write_text(json.dumps(index, separators=(",", ":")) + "\n")
    print("fabric", len(rows), "roads", len(roads), "cells", len(cell_keys), "index bytes", index_path.stat().st_size)


if __name__ == "__main__":
    main()
