#!/usr/bin/env python3
"""
Merge newer/missing real WGS-84 OSM buildings from guangdong.gpkg into
client/public/world2/cities/full/tiles/<tx>_<tz>.json.gz across all 11 GBA cities.

Only touches existing GBA tiles; skips duplicates by osmId; infers realistic kind/levels/height.
"""
import argparse
import gzip
import json
import math
import os
import sqlite3
import struct
from collections import defaultdict
from pathlib import Path

GPKG = "/Users/alexmbp/Downloads/guangdong-261130-free.gpkg/guangdong.gpkg"
TILES_DIR = Path("/Users/alexmbp/PycharmProjects/shenhui-life-sim/client/public/world2/cities/full/tiles")

ORIGIN_LAT = 22.54875
ORIGIN_LON = 113.9515
COS_LAT = math.cos(math.radians(ORIGIN_LAT))
CELL_SIZE_M = 2000.0


def lonlat_to_enu(lon: float, lat: float):
    return (lon - ORIGIN_LON) * 111320.0 * COS_LAT, (ORIGIN_LAT - lat) * 111320.0


def gpkg_envelope(blob: bytes):
    if not blob or len(blob) < 40 or blob[:2] != b"GP":
        return None
    flags = blob[3]
    bo = "<" if (flags & 1) else ">"
    if ((flags >> 1) & 0x07) == 0:
        return None
    return struct.unpack_from(bo + "dddd", blob, 8)


def parse_gpkg_outer_ring(blob: bytes):
    if not blob or len(blob) < 8 or blob[:2] != b"GP":
        return []
    flags = blob[3]
    env_ind = (flags >> 1) & 0x07
    offset = 8 + {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}.get(env_ind, 0)
    wkb = blob[offset:]
    if len(wkb) < 5:
        return []
    bo = "<" if wkb[0] == 1 else ">"
    gtype = struct.unpack_from(bo + "I", wkb, 1)[0]
    base_type = gtype % 1000
    has_z = (gtype // 1000) in (1, 3) or bool(gtype & 0x80000000)
    has_m = (gtype // 1000) in (2, 3) or bool(gtype & 0x40000000)
    stride = (2 + (1 if has_z else 0) + (1 if has_m else 0)) * 8
    pos = 5
    if base_type == 6:
        pos += 4
        if pos + 5 > len(wkb):
            return []
        bo = "<" if wkb[pos] == 1 else ">"
        pos += 5
        base_type = 3
    if base_type != 3 or pos + 8 > len(wkb):
        return []
    nrings = struct.unpack_from(bo + "I", wkb, pos)[0]
    pos += 4
    if nrings < 1:
        return []
    n = struct.unpack_from(bo + "I", wkb, pos)[0]
    pos += 4
    if pos + n * stride > len(wkb):
        return []
    return [struct.unpack_from(bo + "dd", wkb, pos + i * stride) for i in range(n)]


def classify_kind_and_height(osm_type: str, name: str, area: float, osm_id: int):
    t = (osm_type or "").lower()
    n = name or ""
    h_seed = (osm_id * 2654435761) & 0xFFFF
    if t in ("office",) or any(k in n for k in ("大厦", "中心", "总部", "金融", "写字楼", "Tower", "Centre")):
        kind = "office"
        levels = 16 + (h_seed % 18) if area >= 600 else 10 + (h_seed % 10)
    elif t in ("commercial", "retail", "supermarket", "mall", "hotel") or any(k in n for k in ("广场", "商场", "购物", "酒店", "城", "Mall", "Hotel")):
        kind = "commercial"
        levels = 6 + (h_seed % 8) if area >= 1500 else 4 + (h_seed % 6)
    elif t in ("school", "university", "hospital", "public", "civic", "train_station", "transportation", "stadium", "museum"):
        kind = "public"
        levels = 5 + (h_seed % 5)
    elif t in ("industrial", "warehouse", "factory"):
        kind = "industrial"
        levels = 3 + (h_seed % 4)
    elif t in ("apartments", "dormitory", "residential"):
        kind = "residential"
        levels = 14 + (h_seed % 16) if area >= 450 else 6 + (h_seed % 8)
    elif t in ("house", "detached", "terrace", "shed", "garage", "roof"):
        kind = "residential"
        levels = 2 + (h_seed % 3)
    else:
        kind = "residential"
        if area >= 2200:
            levels = 8 + (h_seed % 10)
        elif area >= 700:
            levels = 10 + (h_seed % 14)
        elif area >= 250:
            levels = 5 + (h_seed % 7)
        else:
            levels = 3 + (h_seed % 4)
    if area < 25 and not osm_type:
        levels = min(levels, 2)
    height = round(levels * 3.4, 1)
    return kind, levels, height


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--only-osm-id", type=int, action="append", default=[])
    selected = set(parser.parse_args().only_osm_id)
    existing_tiles = set()
    for fn in os.listdir(TILES_DIR):
        if fn.endswith(".json.gz"):
            parts = fn[:-8].split("_")
            if len(parts) == 2:
                existing_tiles.add((int(parts[0]), int(parts[1])))
    print(f"Found {len(existing_tiles)} existing GBA tiles.")

    # Compute ENU bounds of existing tiles to fast-skip buildings outside GBA
    min_tx = min(t[0] for t in existing_tiles)
    max_tx = max(t[0] for t in existing_tiles)
    min_tz = min(t[1] for t in existing_tiles)
    max_tz = max(t[1] for t in existing_tiles)

    by_tile = defaultdict(list)
    con = sqlite3.connect(Path(GPKG).as_uri() + "?mode=ro", uri=True)
    cur = con.cursor()
    scanned = 0
    in_gba = 0
    for osm_id, name, btype, geom in cur.execute("SELECT osm_id, name, type, geom FROM gis_osm_buildings_a_free"):
        scanned += 1
        if selected and int(osm_id) not in selected:
            continue
        env = gpkg_envelope(geom)
        if not env:
            continue
        cx_ll = 0.5 * (env[0] + env[1])
        cy_ll = 0.5 * (env[2] + env[3])
        cx, cz = lonlat_to_enu(cx_ll, cy_ll)
        tx = math.floor(cx / CELL_SIZE_M)
        tz = math.floor(cz / CELL_SIZE_M)
        if tx < min_tx or tx > max_tx or tz < min_tz or tz > max_tz:
            continue
        if (tx, tz) not in existing_tiles:
            continue
        ring = parse_gpkg_outer_ring(geom)
        if len(ring) < 4:
            continue
        pts = [lonlat_to_enu(lo, la) for lo, la in ring]
        # Compute area
        area2 = 0.0
        for i in range(len(pts) - 1):
            area2 += pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1]
        area = abs(area2) * 0.5
        if area < 24.0:
            continue
        try:
            oid_int = int(osm_id)
        except (TypeError, ValueError):
            continue
        pts = [[round(x, 2), round(z, 2)] for x, z in pts]
        by_tile[(tx, tz)].append((oid_int, name or None, btype or "", pts, area))
        in_gba += 1

    print(f"Scanned {scanned:,} buildings in guangdong.gpkg; {in_gba:,} fall inside existing GBA tiles.")

    tiles_updated = 0
    buildings_added = 0
    names_enriched = 0
    for (tx, tz), items in by_tile.items():
        tp = TILES_DIR / f"{tx}_{tz}.json.gz"
        with gzip.open(tp, "rb") as f:
            data = json.loads(f.read())
        bldgs = data.get("buildings") or []
        by_oid = {}
        for b in bldgs:
            oid = b.get("osmId")
            if oid is not None:
                by_oid[int(oid)] = b
        changed = False
        for oid_int, name, btype, pts, area in items:
            if oid_int in by_oid:
                ex = by_oid[oid_int]
                if not ex.get("name") and name:
                    ex["name"] = name
                    names_enriched += 1
                    changed = True
                continue
            # Standalone roofs and the bespoke Star Ferry Pier have no generic walls.
            if btype == "roof" or oid_int == 14941145:
                continue
            kind, levels, height = classify_kind_and_height(btype, name or "", area, oid_int)
            bldgs.append({
                "id": f"b{oid_int}",
                "osmId": oid_int,
                "name": name,
                "kind": kind,
                "footprint": pts,
                "height": height,
                "levels": levels,
                "enterable": None,
            })
            by_oid[oid_int] = bldgs[-1]
            buildings_added += 1
            changed = True
        if changed:
            data["buildings"] = bldgs
            with gzip.open(tp, "wb", compresslevel=5) as f:
                f.write(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
            tiles_updated += 1

    print(f"MERGE COMPLETE: updated {tiles_updated:,} tiles | +{buildings_added:,} new real OSM buildings | +{names_enriched:,} building names enriched.")


if __name__ == "__main__":
    main()
