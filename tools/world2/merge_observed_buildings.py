"""Merge observed building footprints into a World2 tile before a Blender bake.

Requires pyarrow and Shapely 2. Input is an Overture building Parquet extract
with id, geometry, height, num_floors, subtype and sources columns.
"""
import argparse
import gzip
import hashlib
import json
import math
from pathlib import Path

import pyarrow.parquet as parquet
from shapely import LineString, Polygon, STRtree, box, from_wkb, make_valid
from shapely.ops import transform


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("tile", type=Path)
    parser.add_argument("inputs", type=Path, nargs="+")
    parser.add_argument("--near-road", help="OSM road name for a focused neighborhood update")
    parser.add_argument("--radius", type=float, default=150)
    args = parser.parse_args()

    with gzip.open(args.tile, "rt", encoding="utf-8") as stream:
        city = json.load(stream)

    lat0, lon0 = city["origin"]["lat"], city["origin"]["lon"]
    x_scale = 111320 * math.cos(math.radians(lat0))

    def project(lon, lat, altitude=None):
        return (lon - lon0) * x_scale, (lat0 - lat) * 111320

    tx, tz = map(int, args.tile.name.removesuffix(".json.gz").split("_"))
    coverage = box(tx * 2000, tz * 2000, (tx + 1) * 2000, (tz + 1) * 2000)
    if args.near_road:
        road = next((road for road in city["roads"] if road.get("name") == args.near_road), None)
        if not road:
            parser.error(f"Unknown road: {args.near_road}")
        coverage = coverage.intersection(LineString(road["points"]).buffer(args.radius))

    occupied = [make_valid(Polygon(building["footprint"])) for building in city["buildings"]]
    water = [make_valid(Polygon(area["footprint"], area.get("holes", [])))
             for area in city.get("greenAreas", []) if area["kind"] in {"water", "aquaculture"}]
    roads = [
        LineString(road["points"]).buffer((road.get("widthM") or
            (2 if road["kind"] in {"path", "footway", "steps", "cycleway"} else 4)) / 2)
        for road in city["roads"] if len(road["points"]) >= 2 and not road.get("bridge")
        and not road.get("tunnel") and not road.get("layer")
    ]
    overlaps = STRtree(occupied + water + roads)
    overlap_shapes = occupied + water + roads
    existing_ids = {building["id"] for building in city["buildings"]}
    added = []
    seen_shapes = []
    for input_path in args.inputs:
        for row in parquet.read_table(input_path).to_pylist():
            if row.get("is_underground") or not row.get("geometry"):
                continue
            polygon = transform(project, from_wkb(row["geometry"]))
            if not isinstance(polygon, Polygon) or not polygon.is_valid or polygon.interiors or polygon.area < 20:
                continue
            if not coverage.covers(polygon.centroid):
                continue
            if any(polygon.intersection(overlap_shapes[index]).area > min(2, polygon.area * 0.08)
                   for index in overlaps.query(polygon)) or any(polygon.intersects(shape) for shape in seen_shapes):
                continue

            digest = hashlib.sha256(row["id"].encode()).hexdigest()
            building_id = f"observed-{row['id']}"
            if building_id in existing_ids:
                continue
            levels = row.get("num_floors")
            height = row.get("height")
            if not height or not math.isfinite(height) or height <= 0:
                height = 3 * levels if levels and levels > 0 else 9
                estimated = True
            else:
                estimated = False
            sources = row.get("sources") or []
            added.append({
                "id": building_id, "osmId": -int(digest[:12], 16),
                "name": (row.get("names") or {}).get("primary"),
                "kind": row.get("subtype") or "building",
                "footprint": [[round(x, 2), round(z, 2)] for x, z in polygon.exterior.coords],
                "height": round(height, 2), "levels": levels or max(1, round(height / 3)), "enterable": None,
                "heightEstimated": estimated,
                "footprintSource": [{"dataset": source["dataset"], "license": source["license"]}
                                    for source in sources],
            })
            seen_shapes.append(polygon)
            existing_ids.add(building_id)

    if added:
        city["buildings"].extend(added)
        city["source"] += "; building supplements: Overture Maps Foundation and upstream contributors"
        encoded = json.dumps(city, ensure_ascii=False, separators=(",", ":")).encode()
        temporary = args.tile.with_suffix(".tmp")
        temporary.write_bytes(gzip.compress(encoded, mtime=0))
        temporary.replace(args.tile)
    print(f"{args.tile.name}: added {len(added)} observed footprints")


if __name__ == "__main__":
    main()
