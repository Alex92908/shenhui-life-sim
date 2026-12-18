#!/usr/bin/env python3
"""Build shared-coordinate 1-arc-second SRTM height rasters for the three cities.

The input tiles are public SRTM HGT files from the AWS elevation-tiles mirror.
Outputs are small deterministic gzip-compressed, big-endian int16 rasters plus
JSON metadata under client/public/terrain/dem/. No contour interpolation is
used: each output sample is an observed SRTM elevation sample.

Usage:
    python3 tools/terrain/build_dem_tiles.py
    python3 tools/terrain/build_dem_tiles.py --city sz
"""

from __future__ import annotations

import argparse
from array import array
import gzip
import json
import math
import os
from pathlib import Path
import ssl
import sys
import urllib.request

ROOT = Path(__file__).resolve().parents[2]
CACHE = Path("/tmp/shenhui-srtm-hgt")
OUT = ROOT / "client/public/terrain/dem"
TILE = 3601
SAMPLES_PER_DEGREE = 3600
NODATA = -32768
BBOXES = {
    # Broad 9+2 Greater Bay Area envelope. At 6 arc-seconds (~185 m), this is
    # a backdrop raster, while SZ/HK/HZ retain higher-resolution local DEMs.
    "gba": {"minLat": 21.40, "maxLat": 24.70, "minLon": 111.20, "maxLon": 115.70},
    "west": {"minLat": 21.74, "maxLat": 22.78, "minLon": 112.68, "maxLon": 113.98},
    "central": {"minLat": 22.65, "maxLat": 23.58, "minLon": 112.34, "maxLon": 114.35},
    "sz": {"minLat": 22.15, "maxLat": 22.90, "minLon": 113.70, "maxLon": 114.66},
    "hk": {"minLat": 22.13, "maxLat": 22.58, "minLon": 113.80, "maxLon": 114.46},
    "hz": {"minLat": 22.45, "maxLat": 23.85, "minLon": 113.30, "maxLon": 115.45},
}
OUTPUT_SPACING_ARCSEC = {"gba": 6, "sz": 1, "hk": 1, "hz": 3, "west": 3, "central": 3}


def request_context() -> ssl.SSLContext:
    ca_file = os.environ.get("SSL_CERT_FILE")
    if not ca_file:
        ca_file = next((path for path in (
            "/opt/homebrew/etc/openssl@3/cert.pem",
            "/etc/ssl/cert.pem",
            "/Library/Frameworks/Python.framework/Versions/3.12/etc/openssl/cert.pem",
        ) if Path(path).is_file()), None)
    return ssl.create_default_context(cafile=ca_file) if ca_file else ssl.create_default_context()


def tile_name(lat: int, lon: int) -> str:
    return f"{'N' if lat >= 0 else 'S'}{abs(lat):02d}{'E' if lon >= 0 else 'W'}{abs(lon):03d}"


def load_hgt(lat: int, lon: int, cache: dict[tuple[int, int], array]) -> array:
    key = (lat, lon)
    if key in cache:
        return cache[key]
    name = tile_name(lat, lon)
    gz_path = CACHE / f"{name}.hgt.gz"
    if not gz_path.is_file():
        CACHE.mkdir(parents=True, exist_ok=True)
        url = f"https://elevation-tiles-prod.s3.amazonaws.com/skadi/{name[:3]}/{name}.hgt.gz"
        print(f"download {name}", file=sys.stderr)
        request = urllib.request.Request(url, headers={"User-Agent": "shenhui-life-sim-dem/1.0"})
        with urllib.request.urlopen(request, timeout=180, context=request_context()) as response, gz_path.open("wb") as target:
            target.write(response.read())
    with gzip.open(gz_path, "rb") as source:
        raw = source.read()
    expected = TILE * TILE * 2
    if len(raw) != expected:
        raise ValueError(f"{name}: expected {expected} HGT bytes, got {len(raw)}")
    samples = array("h")
    samples.frombytes(raw)
    if sys.byteorder == "little":
        samples.byteswap()
    cache[key] = samples
    return samples


def build(city: str, spacing_arcsec: int | None = None) -> None:
    bbox = BBOXES[city]
    spacing = spacing_arcsec or OUTPUT_SPACING_ARCSEC[city]
    if spacing not in (1, 3, 6):
        raise ValueError("DEM output spacing must be 1, 3, or 6 arc-seconds")
    # Keep near-city Shenzhen/HK at native spacing; the broader Huizhou
    # regional backdrop is sampled every three arc-seconds (about 90 m).
    samples_per_degree = SAMPLES_PER_DEGREE / spacing
    width = math.ceil((bbox["maxLon"] - bbox["minLon"]) * samples_per_degree) + 1
    height = math.ceil((bbox["maxLat"] - bbox["minLat"]) * samples_per_degree) + 1
    west = bbox["minLon"]
    north = bbox["maxLat"]
    cache: dict[tuple[int, int], array] = {}
    out = array("h")
    for row in range(height):
        lat = north - row * spacing / SAMPLES_PER_DEGREE
        tile_lat = math.floor(lat)
        source_row = max(0, min(TILE - 1, round((tile_lat + 1 - lat) * SAMPLES_PER_DEGREE)))
        previous_tile: tuple[int, int] | None = None
        tile_data: array | None = None
        for col in range(width):
            lon = west + col * spacing / SAMPLES_PER_DEGREE
            tile_lon = math.floor(lon)
            key = (tile_lat, tile_lon)
            if key != previous_tile:
                tile_data = load_hgt(tile_lat, tile_lon, cache)
                previous_tile = key
            source_col = max(0, min(TILE - 1, round((lon - tile_lon) * SAMPLES_PER_DEGREE)))
            assert tile_data is not None
            out.append(tile_data[source_row * TILE + source_col])
    if sys.byteorder == "little":
        out.byteswap()
    payload = gzip.compress(out.tobytes(), compresslevel=9, mtime=0)
    if sys.byteorder == "little":
        out.byteswap()
    OUT.mkdir(parents=True, exist_ok=True)
    data_path = OUT / f"{city}.srtm{spacing}.dem.gz"
    data_path.write_bytes(payload)
    meta = {
        "version": 1,
        "city": city,
        "source": "NASA SRTM 1 arc-second Global (AWS elevation-tiles mirror)",
        "license": "Public domain (US Government work)",
        "bbox": bbox,
        "origin": {"lat": 22.54875, "lon": 113.9515},
        "width": width,
        "height": height,
        "sampleSpacingArcsec": spacing,
        "sampleEncoding": "signed int16 big-endian meters; -32768 = void",
        "compressedBytes": len(payload),
    }
    meta_path = OUT / f"{city}.srtm{spacing}.dem.json"
    meta_path.write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n")
    valid_count = 0
    min_elevation = 32767
    max_elevation = -32768
    for value in out:
        if value == NODATA:
            continue
        valid_count += 1
        min_elevation = min(min_elevation, value)
        max_elevation = max(max_elevation, value)
    print(json.dumps({
        "city": city, "width": width, "height": height,
        "samples": len(out), "validSamples": valid_count,
        "elevationRangeM": [min_elevation, max_elevation] if valid_count else None,
        "compressedBytes": len(payload), "output": str(data_path),
    }, ensure_ascii=False))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--city", choices=(*BBOXES, "all"), default="all")
    parser.add_argument("--spacing-arcsec", type=int, choices=(1, 3, 6), help="override the per-city output resolution")
    args = parser.parse_args()
    cities = list(BBOXES) if args.city == "all" else [args.city]
    for city in cities:
        build(city, args.spacing_arcsec)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
