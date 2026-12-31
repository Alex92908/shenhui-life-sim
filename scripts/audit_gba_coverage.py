"""Read-only Guangdong GeoPackage -> game index -> Pro GLB inventory.
Run from repo root with the path of the GPKG or its enclosing directory.
City grouping follows bake_gba_pro_blocks (nearest centre, not administrative borders).
"""
import gzip
import json
import math
import sqlite3
import struct
import sys
from collections import Counter, defaultdict
from pathlib import Path

from merge_gpkg_buildings_into_tiles import lonlat_to_enu, gpkg_envelope, parse_gpkg_outer_ring

ROOT = Path(__file__).resolve().parents[1] / "client/public"
FULL = ROOT / "world2/cities/full"
PRO = ROOT / "models/world/pro-blocks"
CENTRES = {
    "sz": (22.543,114.057), "hk": (22.302,114.177), "gz": (23.129,113.264),
    "mo": (22.198,113.543), "zh": (22.271,113.576), "fs": (23.021,113.121),
    "dg": (23.020,113.751), "zs": (22.517,113.392), "hz": (23.111,114.416),
    "jm": (22.578,113.081), "zq": (23.047,112.465),
}


def check_glb(block):
    path = ROOT / block["url"].split("?", 1)[0]
    try:
        with path.open("rb") as f:
            magic, version, size, length, kind = struct.unpack("<4sIII4s", f.read(20))
            if (magic, version, kind) != (b"glTF", 2, b"JSON") or size != path.stat().st_size or size != block["sizeBytes"]:
                return False
            doc = json.loads(f.read(length))
            return any(doc["accessors"][p["attributes"]["POSITION"]]["count"] >= 3
                       for mesh in doc["meshes"] for p in mesh["primitives"])
    except (OSError, ValueError, KeyError, IndexError, struct.error):
        return False


def check_bridge(region, oid, name, kind, blob, size):
    """Sample five points along a source line against adjacent game tiles (optional Shapely 2)."""
    import shapely
    from shapely.geometry import LineString
    offset = 8 + [0,32,48,48,64][(blob[3] >> 1) & 7]
    source = shapely.from_wkb(blob[offset:])
    lines = [LineString([lonlat_to_enu(*p[:2]) for p in line.coords])
             for line in shapely.get_parts(source)]
    line = max(lines, key=lambda l: l.length)
    probes = [line.interpolate(t, normalized=True) for t in (.1,.3,.5,.7,.9)]
    cells = {(int(point.x//size)+i,int(point.y//size)+j) for point in probes
             for i in range(-1,2) for j in range(-1,2)}
    near, decks = [], []
    for i,j in cells:
        tile = FULL / "tiles" / f"{i}_{j}.json.gz"
        if not tile.exists():
            continue
        with gzip.open(tile) as f:
            for road in json.load(f).get("roads", []):
                if len(road["points"]) < 2:
                    continue
                candidate = LineString(road["points"])
                near.append(candidate)
                if road.get("bridge"):
                    decks.append(candidate)
    def gap(paths):
        if not paths:
            return None
        tree = shapely.STRtree(paths)
        return round(max(p.distance(paths[idx]) for p,idx in zip(probes,tree.nearest(probes))),2)
    return dict(region=region, id=oid, name=name, kind=kind, length=round(line.length,2),
                x=round(probes[2].x,2), z=round(probes[2].y,2), roadGap=gap(near), bridgeGap=gap(decks))


def audit(source):
    if source.is_dir():
        source = source / "guangdong.gpkg"
    index = json.loads((FULL / "index.json").read_text())
    size = index["cellSizeM"]
    centres = {k: lonlat_to_enu(lon, lat) for k, (lat, lon) in CENTRES.items()}
    groups = {}
    reports = {c: Counter() for c in CENTRES}
    seen = {"building": set(), "road": set()}
    blocks = {(b["tx"], b["tz"]): b for b in json.loads((PRO / "manifest.json").read_text())["blocks"]}
    issues, missing = [], defaultdict(Counter)
    bridge_review = []
    review = []
    road_classes, bridge_classes = Counter(), Counter()
    for key in index["cells"]:
        cell = tx, tz = tuple(map(int, key.split(",")))
        pos = ((tx + .5)*size, (tz + .5)*size)
        region = groups[cell] = min(centres, key=lambda c: math.dist(centres[c], pos))
        row = reports[region]
        row["tiles"] += 1
        try:
            with gzip.open(FULL / "tiles" / f"{tx}_{tz}.json.gz") as f:
                data = json.load(f)
        except (OSError, ValueError, EOFError):
            issues.append([key, "tile"])
            continue
        for name in seen:
            for item in data.get(name + "s", []):
                if item.get("osmId") is not None:
                    seen[name].add(str(item["osmId"]))
        buildings = data.get("buildings", [])
        row["tileBuildings"] += len(buildings)
        if cell in blocks:
            block = blocks[cell]
            row["blocks"] += 1
            row["baked"] += block["buildingCount"]
            if not check_glb(block):
                issues.append([key, "glb"])
        elif buildings:
            row["buildingsWithoutBlock"] += len(buildings)
    for cell in blocks.keys() - groups.keys():
        issues.append([cell, "unindexedBlock"])

    db = sqlite3.connect(source.resolve().as_uri()+"?mode=ro", uri=True)
    for name, table, extra in [("building", "gis_osm_buildings_a_free", "NULL"),
                               ("road", "gis_osm_roads_free", "bridge")]:
        category = "fclass" if name == "road" else "type"
        for oid, blob, bridge, label, kind in db.execute(f"select osm_id, geom, {extra}, name, {category} from {table}"):
            env = gpkg_envelope(blob)
            if not env:
                continue
            x, z = lonlat_to_enu((env[0]+env[1])/2, (env[2]+env[3])/2)
            cell = (math.floor(x/size), math.floor(z/size))
            if cell not in groups:
                continue
            region = groups[cell]
            row = reports[region]
            row[name] += 1
            if bridge == "T":
                row["bridge"] += 1
            if oid in seen[name]:
                row[name+"Match"] += 1
                if bridge == "T":
                    row["bridgeMatch"] += 1
                continue
            if name == "road":
                road_classes[kind] += 1
                if bridge == "T":
                    bridge_classes[kind] += 1
                    if "--spatial" in sys.argv:
                        bridge_review.append(check_bridge(region, oid, label, kind, blob, size))
            if name == "building":
                ring = [lonlat_to_enu(*p) for p in parse_gpkg_outer_ring(blob)]
                area = abs(sum(a*d-b*c for (a,b),(c,d) in zip(ring,ring[1:]))) / 2
                if area >= 24:
                    row["unmatched24"] += 1
                    missing[region][str(cell)] += 1
                    review.append([region, oid, label, round(x,2), round(z,2), round(area,3), kind])
    db.close()
    print(json.dumps(dict(bridgeReview=bridge_review, unmatchedRoads=road_classes, unmatchedBridges=bridge_classes, regions=reports, issues=issues, review=review, topUnmatched={k:v.most_common(5) for k,v in missing.items()}), indent=2))


if __name__ == "__main__":
    audit(Path(sys.argv[1]))
