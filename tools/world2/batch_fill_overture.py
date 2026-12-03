"""Reusable batch CLI: fetch Overture Maps footprints, merge into World2 tiles, and re-bake Blender Draco GLBs.

Usage:
  # Fill specific tiles by tx_tz id:
  uv run --with overturemaps --with pyarrow --with shapely tools/world2/batch_fill_overture.py --tiles 23_-31 -45_-2

  # Or fill the N sparsest tiles in a city (e.g. Huizhou or Jiangmen) with >= 30 roads:
  uv run --with overturemaps --with pyarrow --with shapely tools/world2/batch_fill_overture.py --city hz --limit 10
"""
import argparse
import gzip
import json
import math
import subprocess
import sys
import tempfile
from pathlib import Path
import pyarrow as pa
import pyarrow.parquet as pq
from overturemaps import core

REPO_ROOT = Path(__file__).resolve().parents[2]
TILES_DIR = REPO_ROOT / "client/public/world2/cities/full/tiles"
MERGE_SCRIPT = REPO_ROOT / "tools/world2/merge_observed_buildings.py"
BAKE_SCRIPT = REPO_ROOT / "scripts/blender/bake_gba_pro_blocks.py"
BLENDER = "/Applications/Blender.app/Contents/MacOS/Blender"

ORIGIN_LAT, ORIGIN_LON = 22.54875, 113.9515
X_SCALE = 111320.0 * math.cos(math.radians(ORIGIN_LAT))


def tile_bbox(tile_id: str):
    tx, tz = map(int, tile_id.split("_"))
    min_lon = ORIGIN_LON + (tx * 2000) / X_SCALE
    max_lon = ORIGIN_LON + ((tx + 1) * 2000) / X_SCALE
    max_lat = ORIGIN_LAT - (tz * 2000) / 111320.0
    min_lat = ORIGIN_LAT - ((tz + 1) * 2000) / 111320.0
    return (min_lon, min_lat, max_lon, max_lat)


def pick_sparse_tiles(region: str, limit: int, min_roads: int = 30):
    manifest = json.loads((REPO_ROOT / "client/public/models/world/pro-blocks/manifest.json").read_text())
    candidates = []
    for blk in manifest["blocks"]:
        if blk["region"] != region:
            continue
        tpath = TILES_DIR / f"{blk['id']}.json.gz"
        if not tpath.exists():
            continue
        data = json.loads(gzip.open(tpath, "rt").read())
        roads = len(data.get("roads", []))
        blds = len(data.get("buildings", []))
        if roads >= min_roads and blds < 200:
            candidates.append((blds / max(1, roads), roads, blds, blk["id"]))
    candidates.sort(key=lambda x: (x[0], -x[1]))
    return [c[3] for c in candidates[:limit]]


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--tiles", default="", help="Comma-separated tile IDs like 1_0,-5_-2")
    ap.add_argument("--city", help="Region code (sz/hk/gz/mo/zh/fs/dg/zs/hz/jm/zq)")
    ap.add_argument("--limit", type=int, default=6, help="Max sparse tiles when using --city")
    ap.add_argument("--skip-bake", action="store_true", help="Only fetch & merge without running Blender")
    args = ap.parse_args()

    tile_ids = [t.strip() for t in args.tiles.split(",") if t.strip()]
    if args.city:
        tile_ids.extend(pick_sparse_tiles(args.city, args.limit))
    tile_ids = list(dict.fromkeys(tile_ids))
    if not tile_ids:
        ap.error("Specify --tiles or --city")

    print(f"[batch] Target tiles ({len(tile_ids)}): {tile_ids}", flush=True)
    bboxes = {tid: tile_bbox(tid) for tid in tile_ids}
    union_bbox = (
        min(b[0] for b in bboxes.values()),
        min(b[1] for b in bboxes.values()),
        max(b[2] for b in bboxes.values()),
        max(b[3] for b in bboxes.values()),
    )
    release = core.get_latest_release()
    res = core._prepare_query("building", bbox=union_bbox, release=release, connect_timeout=15, request_timeout=60, stac=True)
    if res is None:
        print("[batch] No intersecting Overture files", flush=True)
        return
    dataset, _ = res
    fs_obj = dataset.filesystem
    file_to_tiles = {f: list(tile_ids) for f in dataset.files}
    print(f"[plan] release={release}, {len(file_to_tiles)} S3 file(s)", flush=True)

    cols = ["id", "geometry", "height", "num_floors", "subtype", "names", "sources", "is_underground", "bbox"]
    tile_tables = {tid: [] for tid in tile_ids}
    for s3_file, tids in file_to_tiles.items():
        with fs_obj.open_input_file(s3_file) as f:
            pf = pq.ParquetFile(f)
            md = pf.metadata
            rg_cols = {
                md.row_group(0).column(ci).path_in_schema: ci
                for ci in range(md.num_columns)
                if md.row_group(0).column(ci).path_in_schema in ("bbox.xmin", "bbox.xmax", "bbox.ymin", "bbox.ymax")
            }
            matching_rgs = []
            for rg in range(pf.num_row_groups):
                if len(rg_cols) == 4:
                    r_xmin = md.row_group(rg).column(rg_cols["bbox.xmin"]).statistics.min
                    r_xmax = md.row_group(rg).column(rg_cols["bbox.xmax"]).statistics.max
                    r_ymin = md.row_group(rg).column(rg_cols["bbox.ymin"]).statistics.min
                    r_ymax = md.row_group(rg).column(rg_cols["bbox.ymax"]).statistics.max
                    if any(r_xmin < bboxes[t][2] and r_xmax > bboxes[t][0] and r_ymin < bboxes[t][3] and r_ymax > bboxes[t][1] for t in tids):
                        matching_rgs.append(rg)
                else:
                    matching_rgs.append(rg)
            print(f"[s3] {s3_file.rsplit('/',1)[-1]}: reading {len(matching_rgs)}/{pf.num_row_groups} row groups", flush=True)
            for idx_rg, rg in enumerate(matching_rgs, 1):
                tbl = pf.read_row_group(rg, columns=cols)
                print(f"  [{idx_rg}/{len(matching_rgs)}] rg {rg}: {tbl.num_rows} rows", flush=True)
                bc = tbl["bbox"].combine_chunks()
                xmins, xmaxs = bc.field("xmin").to_pylist(), bc.field("xmax").to_pylist()
                ymins, ymaxs = bc.field("ymin").to_pylist(), bc.field("ymax").to_pylist()
                for tid in tids:
                    xmin, ymin, xmax, ymax = bboxes[tid]
                    mask = [a < xmax and b > xmin and c < ymax and d > ymin for a, b, c, d in zip(xmins, xmaxs, ymins, ymaxs)]
                    sub = tbl.filter(pa.array(mask))
                    if sub.num_rows > 0:
                        tile_tables[tid].append(sub.drop(["bbox"]))

    with tempfile.TemporaryDirectory(prefix="overture_batch_") as tmp:
        for tid in tile_ids:
            if not tile_tables[tid]:
                print(f"[skip] {tid}: 0 Overture buildings", flush=True)
                continue
            pq_path = Path(tmp) / f"{tid}.parquet"
            pq.write_table(pa.concat_tables(tile_tables[tid]), pq_path)
            subprocess.run([sys.executable, str(MERGE_SCRIPT), str(TILES_DIR / f"{tid}.json.gz"), str(pq_path)], check=True)
            if not args.skip_bake:
                subprocess.run([BLENDER, "--background", "--python", str(BAKE_SCRIPT), "--", f"--tile={tid}"], check=True)


if __name__ == "__main__":
    main()
