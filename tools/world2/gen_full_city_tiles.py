#!/usr/bin/env python3
"""Bake streamed, detailed OSM street tiles for all three playable cities.

Reads the checked-in Guangdong and Hong Kong PBF extracts, assigns geometry
to shared 2 km ENU cells, then reuses fetch_slice.convert() for the runtime
SliceCity schema. Runtime requests only the cells near the player.

Run with: uv run --python 3.12 --with osmium --no-project python tools/world2/gen_full_city_tiles.py
OSM data is © OpenStreetMap contributors, ODbL.
"""

from __future__ import annotations

import gzip
import importlib.util
import json
import math
import os
import re
import shutil
import sys
from collections import OrderedDict, defaultdict
from pathlib import Path
from typing import Any

import osmium

ROOT = Path(__file__).resolve().parents[2]
GD_PBF = ROOT / "guangdong-261113.osm.pbf"
HK_PBF = ROOT / "hong-kong-261113.osm.pbf"
OUT = ROOT / "client/public/world2/cities/full"
SCRATCH = Path("/tmp/gba-full-city-raw-tiles")
CELL_M = 2_000
ORIGIN = {"lat": 22.54875, "lon": 113.9515}
M_PER_DEG = 111_320.0
COS_ORIGIN = math.cos(math.radians(ORIGIN["lat"]))
MIN_BUILDING_AREA_M2 = 80.0
MAX_OPEN_FILES = 1_024

# Broad administrative extents. Roads may cross a box, so line ways are kept
# when their geometry bounds touch an extent. Buildings use their centroid.
GD_EXTENTS = [
    ("sz", 22.40, 113.75, 22.87, 114.66),
    ("hz", 22.55, 113.75, 24.52, 115.62),
    ("dongguan", 22.55, 113.50, 23.25, 114.30),
    ("guangzhou", 22.55, 112.90, 23.95, 114.10),
    ("foshan", 22.60, 112.35, 23.60, 113.35),
    # Zhaoqing is the westernmost GBA mainland city. Keep its full municipal
    # extent in the shared ENU grid so the destination at Duanzhou is not the
    # only walkable/driveable pocket there.
    ("zhaoqing", 22.35, 111.30, 24.25, 113.05),
    ("zhongshan", 22.15, 113.20, 22.90, 113.80),
    ("zhuhai", 21.80, 112.10, 22.55, 114.00),
    ("jiangmen", 21.50, 111.90, 23.00, 113.50),
]
HK_EXTENTS = [("hk", 22.13, 113.82, 22.58, 114.52)]

sys.path.insert(0, str(ROOT / "tools"))
spec = importlib.util.spec_from_file_location("fetch_slice", ROOT / "tools/fetch_slice.py")
if spec is None or spec.loader is None:
    raise RuntimeError("could not import tools/fetch_slice.py")
fetch_slice = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = fetch_slice
spec.loader.exec_module(fetch_slice)


def indexed_road_distance(footprint, roads_pts):
    """Road proximity ranking with a 100 m spatial hash instead of O(B*R)."""
    cache = getattr(indexed_road_distance, "cache", None)
    if cache is None or cache[0] is not roads_pts:
        grid: defaultdict[tuple[int, int], list[tuple[tuple[float, float], tuple[float, float]]]] = defaultdict(list)
        for points in roads_pts:
            for a, b in zip(points, points[1:]):
                x0, x1 = math.floor((min(a[0], b[0]) - 50) / 100), math.floor((max(a[0], b[0]) + 50) / 100)
                z0, z1 = math.floor((min(a[1], b[1]) - 50) / 100), math.floor((max(a[1], b[1]) + 50) / 100)
                for gx in range(x0, x1 + 1):
                    for gz in range(z0, z1 + 1):
                        grid[(gx, gz)].append((a, b))
        cache = (roads_pts, grid)
        indexed_road_distance.cache = cache
    grid = cache[1]
    best = float("inf")
    checked: set[tuple[tuple[float, float], tuple[float, float]]] = set()
    for a, b in zip(footprint, footprint[1:]):
        x0, x1 = math.floor((min(a[0], b[0]) - 50) / 100), math.floor((max(a[0], b[0]) + 50) / 100)
        z0, z1 = math.floor((min(a[1], b[1]) - 50) / 100), math.floor((max(a[1], b[1]) + 50) / 100)
        for gx in range(x0, x1 + 1):
            for gz in range(z0, z1 + 1):
                for c, d in grid.get((gx, gz), ()):
                    segment = (c, d)
                    if segment in checked:
                        continue
                    checked.add(segment)
                    if max(min(a[0], b[0]) - max(c[0], d[0]), min(c[0], d[0]) - max(a[0], b[0]), 0) > min(best, 50):
                        continue
                    if max(min(a[1], b[1]) - max(c[1], d[1]), min(c[1], d[1]) - max(a[1], b[1]), 0) > min(best, 50):
                        continue
                    best = min(best, fetch_slice._seg_seg_dist(a, b, c, d))
    return best


fetch_slice.footprint_road_distance_m = indexed_road_distance


def enu(lat: float, lon: float) -> tuple[float, float]:
    return ((lon - ORIGIN["lon"]) * M_PER_DEG * COS_ORIGIN,
            (ORIGIN["lat"] - lat) * M_PER_DEG)


def tile_key(x: float, z: float) -> str:
    return f"{math.floor(x / CELL_M)},{math.floor(z / CELL_M)}"


def tile_keys_for_points(points: list[tuple[float, float]]) -> set[str]:
    if not points:
        return set()
    keys: set[str] = set()
    for a, b in zip(points, points[1:]):
        cx0, cx1 = sorted((math.floor(a[0] / CELL_M), math.floor(b[0] / CELL_M)))
        cz0, cz1 = sorted((math.floor(a[1] / CELL_M), math.floor(b[1] / CELL_M)))
        for cx in range(cx0, cx1 + 1):
            for cz in range(cz0, cz1 + 1):
                keys.add(f"{cx},{cz}")
    if not keys:
        keys.add(tile_key(*points[0]))
    return keys


def clip_ll_segment(a: dict[str, float], b: dict[str, float], extent: tuple[str, float, float, float, float]):
    """Liang–Barsky clip of a WGS84 way segment to one city extent."""
    _name, south, west, north, east = extent
    x0, y0 = a["lon"], a["lat"]
    dx, dy = b["lon"] - x0, b["lat"] - y0
    lo, hi = 0.0, 1.0
    for p, q in ((-dx, x0 - west), (dx, east - x0), (-dy, y0 - south), (dy, north - y0)):
        if abs(p) < 1e-15:
            if q < 0:
                return None
            continue
        t = q / p
        if p < 0:
            lo = max(lo, t)
        else:
            hi = min(hi, t)
        if lo > hi:
            return None
    return ((y0 + lo * dy, x0 + lo * dx), (y0 + hi * dy, x0 + hi * dx))


def extent_hits(lat_min: float, lon_min: float, lat_max: float, lon_max: float, extents: list[tuple[str, float, float, float, float]]) -> bool:
    return any(lat_min <= north and lat_max >= south and lon_min <= east and lon_max >= west
               for _name, south, west, north, east in extents)


def centroid_in_extent(lat: float, lon: float, extents: list[tuple[str, float, float, float, float]]) -> bool:
    return any(south <= lat <= north and west <= lon <= east
               for _name, south, west, north, east in extents)


def relevant_way(tags: dict[str, str]) -> bool:
    return bool(
        tags.get("building")
        or tags.get("highway")
        or tags.get("waterway") in {"riverbank", "river", "stream", "canal", "tidal_channel", "drain", "ditch"}
        or tags.get("leisure") in {"plaza", "park", "garden", "playground", "pitch", "flowerbed", "common", "nature_reserve", "golf_course", "dog_park", "fitness_station"}
        or tags.get("landuse") in {"grass", "meadow", "forest", "recreation_ground", "village_green", "flowerbed", "shrubbery", "orchard", "allotments", "cemetery", "farmland", "farmyard", "greenfield"}
        or tags.get("natural") in {"wood", "grassland", "scrub", "heath", "sand", "beach", "water", "wetland", "bare_rock", "scree", "mud"}
        or tags.get("railway") in {"subway", "light_rail", "tram", "platform", "station"}
        or tags.get("contour") == "elevation"
        or tags.get("power") in {"line", "minor_line"}
        or tags.get("barrier") in {"guard_rail", "wall", "fence", "hedge"}
        or tags.get("amenity") == "parking"
        or tags.get("parking") == "underground"
        or (tags.get("building") in {"parking", "train_station"})
    )


def relevant_node(tags: dict[str, str]) -> bool:
    return bool(
        tags.get("highway") in {"traffic_signals", "crossing", "street_lamp", "bus_stop", "stop", "give_way"}
        or tags.get("railway") in {"subway_entrance", "station", "halt"}
        or tags.get("public_transport") in {"platform", "stop_position"}
        or tags.get("natural") in {"tree", "peak"}
        or tags.get("amenity") in {"parking", "parking_entrance", "bench", "waste_basket", "fountain", "drinking_water", "fire_hydrant", "recycling"}
        or tags.get("power") in {"pole", "tower"}
        or tags.get("barrier")
        or tags.get("traffic_calming")
        or tags.get("traffic_sign")
        or tags.get("emergency") == "fire_hydrant"
        or tags.get("man_made") == "street_lamp"
    )


class TileSpool:
    def __init__(self, source: str):
        self.source = source
        self.root = SCRATCH / source
        self.root.mkdir(parents=True, exist_ok=True)
        self.handles: OrderedDict[str, Any] = OrderedDict()
        self.counts: defaultdict[str, int] = defaultdict(int)
        self.seen: defaultdict[str, set[tuple[str, int]]] = defaultdict(set)

    def add(self, key: str, element: dict[str, Any]) -> None:
        identity = (element["type"], element["id"])
        if identity in self.seen[key]:
            return
        self.seen[key].add(identity)
        handle = self.handles.pop(key, None)
        if handle is None:
            path = self.root / (key.replace(",", "_") + ".jsonl")
            handle = path.open("a", encoding="utf-8")
        self.handles[key] = handle
        handle.write(json.dumps(element, separators=(",", ":"), ensure_ascii=False) + "\n")
        self.counts[key] += 1
        if len(self.handles) > MAX_OPEN_FILES:
            _old_key, old = self.handles.popitem(last=False)
            old.close()

    def close(self) -> None:
        for handle in self.handles.values():
            handle.close()
        self.handles.clear()


class Extract(osmium.SimpleHandler):
    def __init__(self, source: str, extents: list[tuple[str, float, float, float, float]]):
        super().__init__()
        self.extents = extents
        self.spool = TileSpool(source)
        self.ways = 0
        self.nodes = 0

    def way(self, way) -> None:
        tags = way.tags
        if not relevant_way(tags):
            return
        tags = dict(tags)
        points: list[tuple[float, float]] = []
        geom: list[dict[str, float]] = []
        for node in way.nodes:
            if not node.location.valid():
                continue
            lat, lon = node.location.lat, node.location.lon
            points.append(enu(lat, lon))
            geom.append({"lat": lat, "lon": lon})
        if len(points) < (1 if tags.get("building") else 2):
            return
        latitudes = [p["lat"] for p in geom]
        longitudes = [p["lon"] for p in geom]
        lat_min, lat_max = min(latitudes), max(latitudes)
        lon_min, lon_max = min(longitudes), max(longitudes)
        if tags.get("building"):
            lat = sum(latitudes) / len(latitudes)
            lon = sum(longitudes) / len(longitudes)
            if not centroid_in_extent(lat, lon, self.extents):
                return
            keys = {tile_key(*enu(lat, lon))}
        else:
            if not extent_hits(lat_min, lon_min, lat_max, lon_max, self.extents):
                return
            if tags.get("highway"):
                keys: set[str] = set()
                for a, b in zip(geom, geom[1:]):
                    for extent in self.extents:
                        clipped = clip_ll_segment(a, b, extent)
                        if clipped:
                            keys.update(tile_keys_for_points([enu(*clipped[0]), enu(*clipped[1])]))
            else:
                lat = sum(latitudes) / len(latitudes)
                lon = sum(longitudes) / len(longitudes)
                keys = {tile_key(*enu(lat, lon))} if centroid_in_extent(lat, lon, self.extents) else set()
            if not keys:
                return
        element = {"type": "way", "id": int(way.id), "tags": tags, "geometry": geom}
        for key in keys:
            self.spool.add(key, element)
        self.ways += 1
        if self.ways % 100_000 == 0:
            print(f"{self.spool.source}: scanned {self.ways:,} relevant ways; cells={len(self.spool.counts)}", flush=True)

    def node(self, node) -> None:
        tags = node.tags
        if not relevant_node(tags) or not node.location.valid():
            return
        tags = dict(tags)
        lat, lon = node.location.lat, node.location.lon
        if not centroid_in_extent(lat, lon, self.extents):
            return
        x, z = enu(lat, lon)
        self.spool.add(tile_key(x, z), {"type": "node", "id": int(node.id), "lat": lat, "lon": lon, "tags": tags})
        self.nodes += 1


def tile_bbox(cx: int, cz: int) -> dict[str, float]:
    min_x, max_x = cx * CELL_M, (cx + 1) * CELL_M
    min_z, max_z = cz * CELL_M, (cz + 1) * CELL_M
    lon = lambda x: ORIGIN["lon"] + x / (M_PER_DEG * COS_ORIGIN)
    lat = lambda z: ORIGIN["lat"] - z / M_PER_DEG
    return {"minLat": lat(max_z), "maxLat": lat(min_z), "minLon": lon(min_x), "maxLon": lon(max_x)}


def height_library_city(bbox: dict[str, float]) -> str:
    """Choose the measured-height sample set that covers the largest part of a tile.

    Guangdong PBF cells can come from Shenzhen or Huizhou. Passing one fixed
    city key for the entire extract silently left Shenzhen cells without their
    Shenzhen height samples (and vice versa near the municipal boundary).
    """
    library_extents = {
        "sz": (22.42984, 113.76507, 22.82769, 114.54408),
        "hz": (22.69981, 114.30677, 23.19545, 114.74989),
    }
    best_city = "sz"
    best_overlap = 0.0
    for city, (south, west, north, east) in library_extents.items():
        overlap_lat = max(0.0, min(bbox["maxLat"], north) - max(bbox["minLat"], south))
        overlap_lon = max(0.0, min(bbox["maxLon"], east) - max(bbox["minLon"], west))
        overlap = overlap_lat * overlap_lon
        if overlap > best_overlap:
            best_city = city
            best_overlap = overlap
    return best_city


def normalize_kowloon_pier(city: dict) -> None:
    """The public landing is an open promenade, not a four-storey block."""
    for b in city["buildings"][:]:
        if b["id"] != "b184574181":
            continue
        city["buildings"].remove(b)
        areas = city["greenAreas"]
        areas[:] = [a for a in areas if a["id"] != "g184574181"]
        areas.append(dict(id="g184574181", osmId=b["osmId"], name=b["name"],
                          kind="pedestrian_area", surface="paving_stones",
                          footprint=b["footprint"], holes=b.get("holes", [])))


def convert_spools(source: str) -> dict[str, int]:
    root = SCRATCH / source
    out = OUT / "tiles"
    out.mkdir(parents=True, exist_ok=True)
    converter = fetch_slice.convert
    result: dict[str, int] = {}
    for spool_path in sorted(root.glob("*.jsonl")):
        key = spool_path.stem.replace("_", ",")
        cx, cz = map(int, key.split(","))
        bbox = tile_bbox(cx, cz)
        with spool_path.open(encoding="utf-8") as handle:
            elements = [json.loads(line) for line in handle]
        raw = {"osm3s": {"timestamp_osm_base": "2026-11-13T00:00:00Z"}, "elements": elements}
        height_city = "hk" if source == "hongkong" else height_library_city(bbox)
        city, stats = converter(
            raw,
            fallback_bbox=bbox,
            bbox_override=bbox,
            origin_override=ORIGIN,
            city_key=height_city,
            min_building_area_m2=MIN_BUILDING_AREA_M2,
            include_enterables=False,
            include_walkable=False,
        )
        target = out / (spool_path.stem + ".json.gz")
        if target.exists():
            with gzip.open(target, "rt", encoding="utf-8") as handle:
                previous = json.load(handle)
            for field in ("buildings", "roads", "fixtures", "greenAreas", "waterways", "peaks", "contours", "utilityLines", "streetLines", "underground"):
                by_id = {row["id"]: row for row in previous.get(field, [])}
                by_id.update({row["id"]: row for row in city.get(field, [])})
                city[field] = list(by_id.values())
            city["walkable"] = previous.get("walkable", []) + city.get("walkable", [])
            for edge in ("minLat", "minLon"):
                city["bbox"][edge] = min(city["bbox"][edge], previous["bbox"][edge])
            for edge in ("maxLat", "maxLon"):
                city["bbox"][edge] = max(city["bbox"][edge], previous["bbox"][edge])
            # Older baked tiles accidentally classified every amenity=parking
            # polygon as underground. When the same OSM object is now found
            # as a surface lot, remove its stale X-ray record as well.
            surface_parking_ids = {
                str(area.get("osmId")) for area in city.get("greenAreas", [])
                if area.get("kind") == "parking" and area.get("osmId") is not None
            }
            if surface_parking_ids:
                city["underground"] = [
                    item for item in city.get("underground", [])
                    if not (item.get("kind") == "underground_parking" and str(item.get("osmId")) in surface_parking_ids)
                ]
        normalize_kowloon_pier(city)
        payload = json.dumps(city, separators=(",", ":"), ensure_ascii=False).encode()
        target.write_bytes(gzip.compress(payload, compresslevel=9, mtime=0))
        result[key] = result.get(key, 0) + 1
        print(f"{source} {key}: b={len(city['buildings'])} r={len(city['roads'])} w={len(city['walkable'])} -> {target.stat().st_size:,} B", flush=True)
        spool_path.unlink()
    return result


def main() -> None:
    if not GD_PBF.exists() or not HK_PBF.exists():
        raise SystemExit(f"PBF inputs required: {GD_PBF} and {HK_PBF}")
    OUT.mkdir(parents=True, exist_ok=True)
    # Preserve existing tile files. A newly added or expanded extent can then
    # be regenerated incrementally and each converted tile merges OSM IDs with
    # its previous Guangdong/Hong Kong contributions.
    SCRATCH.mkdir(parents=True, exist_ok=True)
    combined: set[str] = set()
    index_path = OUT / "index.json"
    if index_path.exists():
        try:
            previous_index = json.loads(index_path.read_text(encoding="utf-8"))
            combined.update(previous_index.get("cells", []))
        except (OSError, json.JSONDecodeError):
            pass
    for name, path, extents in (
        ("guangdong", GD_PBF, GD_EXTENTS),
        ("hongkong", HK_PBF, HK_EXTENTS),
    ):
        raw_root = SCRATCH / name
        existing_spools = list(raw_root.glob("*.jsonl")) if raw_root.exists() else []
        if existing_spools:
            print(f"{name}: resuming conversion from {len(existing_spools)} completed tile spools", flush=True)
        else:
            scan = Extract(name, extents)
            print(f"scanning {path.name}", flush=True)
            scan.apply_file(str(path), locations=True)
            scan.spool.close()
            (raw_root / ".scan_complete").touch()
            print(f"{name}: ways={scan.ways:,} nodes={scan.nodes:,} cells={len(scan.spool.counts)}", flush=True)
        combined.update(convert_spools(name).keys())
    tile_dir = OUT / "tiles"
    index = {
        "version": 2,
        "cellSizeM": CELL_M,
        "origin": ORIGIN,
        "minBuildingAreaM2": MIN_BUILDING_AREA_M2,
        "cells": sorted(combined, key=lambda key: tuple(map(int, key.split(",")))),
        "source": "OpenStreetMap contributors; Guangdong and Hong Kong Geofabrik PBF snapshots 2026-11-13",
    }
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "index.json").write_text(json.dumps(index, separators=(",", ":"), ensure_ascii=False) + "\n")
    total = sum(path.stat().st_size for path in tile_dir.glob("*.json.gz"))
    print(f"done: {len(combined)} cells, {total:,} compressed bytes", flush=True)


if __name__ == "__main__":
    main()
