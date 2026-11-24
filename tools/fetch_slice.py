#!/usr/bin/env python3
"""Fetch and convert one real-coordinate OSM city tile.

Default mode preserves the Stage 1 Nanshan gameplay slice. `--bbox` mode
exports a separate map tile; supply the same `--origin` for every tile in a
world so all footprints, roads and terrain remain in one ENU coordinate system.

Usage:
    python3 tools/fetch_slice.py            # full pull from Overpass, then convert
    python3 tools/fetch_slice.py --infile /tmp/slice-raw.json
                                            # convert a cached raw Overpass response
    python3 tools/fetch_slice.py --bbox 22.554,113.9455,22.5645,113.9575 \
        --origin 22.54875,113.9515 --no-enterables --out /tmp/nanshan-north.json
                                            # export an adjacent tile in the same world coords
    python3 tools/fetch_slice.py --bbox 22.30,114.15,22.34,114.19 \
        --origin 22.319,114.17 --no-enterables \
        --out client/public/world2/cities/hk-mong-kok.json.gz
                                            # gzip city data for runtime fetch
    python3 tools/fetch_slice.py --fallback ~/workspace/hk-action-m0/public/sz-block.json
                                            # LAST RESORT only: Huaqiangbei M0 block
                                            # (different bbox; slice is defined on bbox B)

Determinism: the same OSM base timestamp in produces a byte-identical
slice-city.json out (sorted keys, arrays sorted by id, rounded coordinates).

Data (c) OpenStreetMap contributors, ODbL.
"""

from __future__ import annotations

import json
import gzip
import math
import os
import ssl
import sys
import time
import argparse
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent

# --- slice definition -------------------------------------------------------
BBOX = {"minLat": 22.5435, "maxLat": 22.5540, "minLon": 113.9455, "maxLon": 113.9575}
ORIGIN = {"lat": 22.54875, "lon": 113.9515}  # bbox centre
M_PER_DEG = 111320.0
UA = "bay-area-life-2.0-slice/0.1 (contact: zhuwen160@gmail.com)"

ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]
# Backoff (seconds) between attempts on 502/504/429.
BACKOFFS = [5, 15, 45, 120]
MAX_ATTEMPTS = 6

QUERY_TEMPLATE = """[out:json][timeout:180];
(
  way["building"]({s},{w},{n},{e});
  way["highway"]({s},{w},{n},{e});
  way["leisure"~"^(plaza|park|garden|playground|pitch|flowerbed|common|nature_reserve|golf_course|dog_park|fitness_station)$"]({s},{w},{n},{e});
  way["landuse"~"^(grass|meadow|forest|recreation_ground|village_green|flowerbed|shrubbery|orchard|allotments|cemetery|farmland|farmyard|greenfield)$"]({s},{w},{n},{e});
  way["natural"~"^(wood|grassland|scrub|heath|sand|beach|water|wetland|bare_rock|scree|mud)$"]({s},{w},{n},{e});
  way["waterway"~"^(river|stream|canal|tidal_channel|drain|ditch|riverbank)$"]({s},{w},{n},{e});
  way["contour"="elevation"]({s},{w},{n},{e});
  way["railway"~"^(subway|light_rail|tram|platform|station)$"]({s},{w},{n},{e});
  way["parking"~"^(underground|multi-storey)$"]({s},{w},{n},{e});
  way["amenity"="parking"]({s},{w},{n},{e});
  way["building"~"^(parking|train_station)$"]({s},{w},{n},{e});
  relation["natural"~"^(water|wetland|wood|grassland|scrub|heath|sand|beach|bare_rock|scree|mud)$"]({s},{w},{n},{e});
  relation["water"~"^(lake|pond|reservoir|lagoon)$"]({s},{w},{n},{e});
  relation["leisure"~"^(plaza|park|garden|playground|pitch|flowerbed|common|nature_reserve|golf_course|dog_park|fitness_station)$"]({s},{w},{n},{e});
  relation["landuse"~"^(grass|meadow|forest|recreation_ground|village_green|flowerbed|shrubbery|orchard|allotments|cemetery|farmland|farmyard|greenfield)$"]({s},{w},{n},{e});
  relation["waterway"="riverbank"]({s},{w},{n},{e});
  relation["railway"~"^(station|subway)$"]({s},{w},{n},{e});
  relation["public_transport"="stop_area"]({s},{w},{n},{e});
  relation["amenity"="parking"]({s},{w},{n},{e});
  way["power"~"^(line|minor_line)$"]({s},{w},{n},{e});
  way["barrier"~"^(guard_rail|wall|fence|hedge)$"]({s},{w},{n},{e});
  node["highway"~"^(traffic_signals|crossing|street_lamp|bus_stop|stop|give_way)$"]({s},{w},{n},{e});
  node["barrier"]({s},{w},{n},{e});
  node["power"~"^(pole|tower)$"]({s},{w},{n},{e});
  node["natural"="tree"]({s},{w},{n},{e});
  node["natural"="peak"]({s},{w},{n},{e});
  node["man_made"="street_lamp"]({s},{w},{n},{e});
  node["public_transport"~"^(platform|stop_position)$"]({s},{w},{n},{e});
  node["railway"~"^(subway_entrance|station|halt)$"]({s},{w},{n},{e});
  node["amenity"~"^(parking|parking_entrance)$"]({s},{w},{n},{e});
  node["amenity"~"^(bench|waste_basket|fountain|drinking_water|fire_hydrant|recycling)$"]({s},{w},{n},{e});
  node["emergency"="fire_hydrant"]({s},{w},{n},{e});
  node["traffic_calming"]({s},{w},{n},{e});
  node["traffic_sign"]({s},{w},{n},{e});
);
out geom tags;"""

COUNT_QUERY_TEMPLATE = """[out:json][timeout:60];
(
  way["building"]({s},{w},{n},{e});
  way["highway"]({s},{w},{n},{e});
);
out count;"""


def queries_for_bbox(bbox: dict) -> tuple[str, str]:
    values = {"s": bbox["minLat"], "w": bbox["minLon"], "n": bbox["maxLat"], "e": bbox["maxLon"]}
    return QUERY_TEMPLATE.format(**values), COUNT_QUERY_TEMPLATE.format(**values)


QUERY, COUNT_QUERY = queries_for_bbox(BBOX)

HEIGHT_LIB = REPO / "tools" / "buildings" / "buildings-osm.json"
OUT_JSON = REPO / "client" / "src" / "world2" / "data" / "slice-city.json"
RAW_CACHE = Path("/tmp/slice-raw.json")

# --- Overpass ---------------------------------------------------------------


def _post(url: str, query: str, timeout: int = 240) -> dict:
    req = urllib.request.Request(
        url,
        data=urllib.parse.urlencode({"data": query}).encode(),
        headers={"User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded"},
    )
    # The framework Python on macOS may not include its certificate bundle.
    # Prefer a system/Homebrew CA file when present, while retaining normal
    # TLS verification for every Overpass request.
    ca_file = os.environ.get("SSL_CERT_FILE")
    if not ca_file:
        ca_file = next((p for p in (
            "/opt/homebrew/etc/openssl@3/cert.pem",
            "/etc/ssl/cert.pem",
            "/Library/Frameworks/Python.framework/Versions/3.12/etc/openssl/cert.pem",
        ) if Path(p).is_file()), None)
    context = ssl.create_default_context(cafile=ca_file) if ca_file else ssl.create_default_context()
    with urllib.request.urlopen(req, timeout=timeout, context=context) as resp:
        return json.load(resp)


def fetch_overpass(query: str = QUERY, count_query: str = COUNT_QUERY) -> tuple[dict, str]:
    """Try endpoints in order with exponential backoff. Returns (data, endpoint)."""
    attempts = 0
    for url in ENDPOINTS:
        for backoff in BACKOFFS:
            attempts += 1
            if attempts > MAX_ATTEMPTS:
                break
            try:
                # Light probe first: if the server is at capacity, fail cheap.
                try:
                    probe = _post(url, count_query, timeout=90)
                    print(f"  probe {url}: {probe}", file=sys.stderr)
                except Exception as ex:
                    print(f"  probe {url} failed ({ex}); trying full query anyway",
                          file=sys.stderr)
                data = _post(url, query, timeout=240)
                return data, url
            except urllib.error.HTTPError as ex:
                print(f"  attempt {attempts} {url}: HTTP {ex.code}", file=sys.stderr)
                if ex.code not in (429, 502, 503, 504):
                    raise
                if attempts >= MAX_ATTEMPTS:
                    break
                print(f"  retry in {backoff}s", file=sys.stderr)
                time.sleep(backoff)
            except Exception as ex:  # network error / timeout
                print(f"  attempt {attempts} {url}: {ex}", file=sys.stderr)
                if attempts >= MAX_ATTEMPTS:
                    break
                print(f"  retry in {backoff}s", file=sys.stderr)
                time.sleep(backoff)
    raise RuntimeError(f"Overpass failed on all endpoints after {attempts} attempts")


# --- ENU conversion ---------------------------------------------------------


def latlon_to_enu(lat: float, lon: float) -> tuple[float, float]:
    """ENU metres, origin = bbox centre. +x east, +z south (game convention)."""
    x = (lon - ORIGIN["lon"]) * M_PER_DEG * math.cos(math.radians(ORIGIN["lat"]))
    z = (ORIGIN["lat"] - lat) * M_PER_DEG
    return round(x, 2), round(z, 2)


def polygon_area_m2(poly: list[tuple[float, float]]) -> float:
    """Shoelace area of an ENU polygon (metres)."""
    a = 0.0
    for (x1, z1), (x2, z2) in zip(poly, poly[1:]):
        a += x1 * z2 - x2 * z1
    return abs(a) / 2.0


def close_polygon(poly: list[tuple[float, float]]) -> list[tuple[float, float]]:
    if poly and poly[0] != poly[-1]:
        poly = poly + [poly[0]]
    return poly


def stitch_member_rings(members: list[dict], role: str) -> list[list[tuple[float, float]]]:
    """Join OSM multipolygon member ways into closed lat/lon rings."""
    remaining = [
        [(point["lat"], point["lon"]) for point in member.get("geometry", [])]
        for member in members if member.get("role") == role and len(member.get("geometry", [])) >= 2
    ]
    rings: list[list[tuple[float, float]]] = []
    while remaining:
        ring = remaining.pop(0)
        while len(ring) >= 3 and ring[0] != ring[-1]:
            end = ring[-1]
            match = next((i for i, segment in enumerate(remaining)
                          if segment[0] == end or segment[-1] == end), None)
            if match is None:
                break
            segment = remaining.pop(match)
            if segment[0] == end:
                ring.extend(segment[1:])
            else:
                ring.extend(reversed(segment[:-1]))
        if len(ring) >= 4 and ring[0] == ring[-1]:
            rings.append(ring)
    return rings


def point_in_ring(point: tuple[float, float], ring: list[tuple[float, float]]) -> bool:
    """Ray-cast containment for an OSM inner ring's first point."""
    x, y = point
    inside = False
    for i, (ax, ay) in enumerate(ring):
        bx, by = ring[(i + 1) % len(ring)]
        if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax:
            inside = not inside
    return inside


def _pt_seg_dist(p, a, b):
    ax, az = a; bx, bz = b; px, pz = p
    dx, dz = bx - ax, bz - az
    L2 = dx * dx + dz * dz
    t = 0.0 if L2 == 0 else max(0.0, min(1.0, ((px - ax) * dx + (pz - az) * dz) / L2))
    return math.hypot(px - (ax + t * dx), pz - (az + t * dz))


def _seg_seg_dist(a, b, c, d):
    """Min distance between segments ab and cd (0 if they intersect)."""
    def orient(p, q, r):
        return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
    def on_seg(p, q, r):  # q on pr (collinear case)
        return (min(p[0], r[0]) <= q[0] <= max(p[0], r[0])
                and min(p[1], r[1]) <= q[1] <= max(p[1], r[1]))
    o1, o2, o3, o4 = orient(a, b, c), orient(a, b, d), orient(c, d, a), orient(c, d, b)
    if ((o1 > 0) != (o2 > 0) and (o3 > 0) != (o4 > 0)):
        return 0.0
    if o1 == 0 and on_seg(a, c, b):
        return 0.0
    if o2 == 0 and on_seg(a, d, b):
        return 0.0
    if o3 == 0 and on_seg(c, a, d):
        return 0.0
    if o4 == 0 and on_seg(c, b, d):
        return 0.0
    return min(_pt_seg_dist(a, c, d), _pt_seg_dist(b, c, d),
               _pt_seg_dist(c, a, b), _pt_seg_dist(d, a, b))


def footprint_road_distance_m(footprint, roads_pts):
    """Min distance (m) from any footprint edge to any road segment.

    Edge distance, not centroid: a tower's wall can front a street even when
    its centre is deep inside a compound.
    """
    best = float("inf")
    for i in range(len(footprint) - 1):
        a, b = footprint[i], footprint[i + 1]
        aminx, amaxx = min(a[0], b[0]), max(a[0], b[0])
        aminz, amaxz = min(a[1], b[1]), max(a[1], b[1])
        for pts in roads_pts:
            for j in range(len(pts) - 1):
                c, dpt = pts[j], pts[j + 1]
                # Cheap broad-phase rejection avoids exact segment math for
                # citywide roads that cannot be near this building edge.
                if max(aminx - max(c[0], dpt[0]), min(c[0], dpt[0]) - amaxx, 0) > min(best, 50):
                    continue
                if max(aminz - max(c[1], dpt[1]), min(c[1], dpt[1]) - amaxz, 0) > min(best, 50):
                    continue
                d = _seg_seg_dist(a, b, c, dpt)
                if d < best:
                    best = d
    return best


# --- heights ----------------------------------------------------------------


def parse_height_m(tags: dict) -> float | None:
    raw = (tags.get("height") or "").replace("m", "").strip()
    try:
        h = float(raw)
        return h if h > 0 else None
    except ValueError:
        return None


def parse_depth_m(tags: dict) -> float | None:
    raw = str(tags.get("depth") or "").lower().replace("meters", "").replace("meter", "").replace("m", "").strip()
    try:
        depth = abs(float(raw))
        return depth if 0 < depth <= 200 else None
    except ValueError:
        return None


def parse_levels(tags: dict) -> int | None:
    try:
        lv = int(float(tags.get("building:levels", "")))
        return lv if lv > 0 else None
    except (TypeError, ValueError):
        return None


def parse_ele_m(tags: dict) -> float | None:
    raw = str(tags.get("ele") or "").strip().lower()
    if not raw:
        return None
    try:
        if raw.endswith("ft"):
            return round(float(raw[:-2].strip()) * 0.3048, 1)
        return round(float(raw.removesuffix("meters").removesuffix("meter").removesuffix("m").strip()), 1)
    except ValueError:
        return None


def parse_width_m(tags: dict) -> float | None:
    raw = str(tags.get("width") or tags.get("width:waterway") or "").strip().lower()
    try:
        value = float(raw.removesuffix("meters").removesuffix("meter").removesuffix("m").strip())
        return value if 0.1 <= value <= 1000 else None
    except ValueError:
        return None


def load_height_library(bbox: dict = BBOX, city: str = "sz") -> list[dict]:
    """Vendored citywide OSM height samples, filtered to one requested tile."""
    data = json.loads(HEIGHT_LIB.read_text())
    return [
        r for r in data.get(city, [])
        if bbox["minLat"] <= r["lat"] <= bbox["maxLat"]
        and bbox["minLon"] <= r["lon"] <= bbox["maxLon"]
    ]


def nearest_height_lib(lib: list[dict], lat: float, lon: float,
                       max_dist_m: float = 50.0) -> float | None:
    """Nearest height-library entry within ~50 m of the building centroid."""
    best, best_d = None, max_dist_m
    for r in lib:
        dlat = (r["lat"] - lat) * M_PER_DEG
        dlon = (r["lon"] - lon) * M_PER_DEG * math.cos(math.radians(lat))
        d = math.hypot(dlat, dlon)
        if d < best_d:
            best, best_d = r["h"], d
    return best


# --- classification ---------------------------------------------------------


def classify_building(tags: dict) -> str:
    b = (tags.get("building") or "").lower()
    amenity = (tags.get("amenity") or "").lower()
    office = (tags.get("office") or "").lower()
    shop = (tags.get("shop") or "").lower()
    if b in ("office", "commercial") or office or b == "retail":
        return "office" if office or b == "office" else "commercial"
    if shop or b in ("supermarket", "mall"):
        return "commercial"
    if b in ("apartments", "residential", "house", "dormitory", "hotel"):
        return "residential"
    if b in ("school", "hospital", "civic", "public", "government", "university",
             "kindergarten", "museum", "library", "train_station") or amenity in (
             "school", "hospital", "library", "community_centre", "public_building"):
        return "public"
    if b in ("industrial", "warehouse", "factory"):
        return "other"
    return "other"


# --- walkable derivation ----------------------------------------------------
#
# Derivation rule (documented for the navmesh agent), v1.1:
#   * footway / path / pedestrian / steps / cycleway centreline -> buffer to a
#     2 m half-width corridor (4 m wide walkable strip), built as a rectangle
#     per segment (perpendicular offset), unioned only by emitting the
#     rectangles (overlaps are harmless for navmesh input).
#   * residential / service / unclassified / living_street roads -> a 3 m
#     sidewalk strip along BOTH sides of the centreline (offset +/-3 m from
#     the centreline, strip width 3 m), i.e. walkable band from 3 m to 6 m
#     either side.
#   * plaza / park / garden area ways -> the whole area polygon is walkable.
#   * v1.1 CHANGE (integration, 2026-11-13): the carriageway surface of
#     EVERY road is walkable too (centred strip, half-width by kind — the
#     same widths render/roads.ts draws). Reason, measured on the v1.0
#     snapshot: sidewalks-only produced 156 disconnected fragments
#     (largest 30 polys); the shop door sat 12.47 m from the nearest
#     walkable polygon (outside the navmesh snap box), and no route
#     existed across the block at all, so the delivery task
#     (shop -> office, 318 m) and NPC commuting were unroutable. The
#     Stage 0 audit (§5.3) said carriageways are vehicles-only, but that
#     assumed connected sidewalks — the real OSM data defeats it. Stage 1
#     has no vehicle-traffic AI (only the player's car), so pedestrians
#     on the carriageway is the only way the slice's task and NPCs work.
#     Stage 2 re-splits this with crosswalks + traffic when it arrives.
#   * v1.2 CHANGE: sidewalk bands moved to 2–5.5 m from the centreline
#     (was 3–6 m — the old band left a 0.5 m gap to service carriageways
#     and stranded sidewalk fragments as isolated navmesh islands), and
#     each enterable building gets a 3 m wide entrance apron from its
#     door to the nearest road (the doors sit 12–20 m from the road
#     across unmapped forecourt ground).
# ----------------------------------------------------------------------------


def _offset_point(p: tuple[float, float], q: tuple[float, float],
                  dist: float) -> tuple[float, float]:
    dx, dz = q[0] - p[0], q[1] - p[1]
    length = math.hypot(dx, dz) or 1.0
    return (round(p[0] - dz / length * dist, 2), round(p[1] + dx / length * dist, 2))


def _strip(points: list[tuple[float, float]], half_width: float,
           side_offset: float = 0.0) -> list[list[tuple[float, float]]]:
    """Per-segment rectangle strip(s) along a polyline.

    side_offset == 0: centred strip of +/- half_width.
    side_offset != 0: strip on ONE side, from side_offset-half_width to
    side_offset+half_width (call twice with +/- for both sides).
    """
    out: list[list[tuple[float, float]]] = []
    for a, b in zip(points, points[1:]):
        dx, dz = b[0] - a[0], b[1] - a[1]
        length = math.hypot(dx, dz)
        if length < 0.5:
            continue
        nx, nz = -dz / length, dx / length  # unit normal
        if side_offset == 0.0:
            o1, o2 = half_width, -half_width
        else:
            o1 = side_offset + half_width
            o2 = side_offset - half_width
        p1 = (round(a[0] + nx * o1, 2), round(a[1] + nz * o1, 2))
        p2 = (round(b[0] + nx * o1, 2), round(b[1] + nz * o1, 2))
        p3 = (round(b[0] + nx * o2, 2), round(b[1] + nz * o2, 2))
        p4 = (round(a[0] + nx * o2, 2), round(a[1] + nz * o2, 2))
        out.append([p1, p2, p3, p4, p1])
    return out


FOOTWAY_KINDS = {"footway", "path", "pedestrian", "steps", "cycleway", "corridor"}
SIDEWALK_KINDS = {"residential", "service", "unclassified", "living_street", "tertiary"}
# Carriageway half-widths by highway kind — MUST match render/roads.ts
# (full widths there: primary 14, tertiary 12, secondary 10,
# secondary_link 8, residential 7, unclassified 6, service 5, footway 2.5).
ROAD_HALF_WIDTH = {
    "primary": 7.0, "trunk": 7.0, "tertiary": 6.0, "secondary": 5.0,
    "secondary_link": 4.0, "primary_link": 4.0, "tertiary_link": 4.0,
    "residential": 3.5, "unclassified": 3.0, "living_street": 3.0,
    "service": 2.5,
}
DEFAULT_ROAD_HALF_WIDTH = 3.0


def derive_walkable(roads: list[dict], areas: list[list[tuple[float, float]]],
                    ) -> list[list[tuple[float, float]]]:
    walkable: list[list[tuple[float, float]]] = []
    for r in roads:
        pts = [tuple(p) for p in r["points"]]
        if len(pts) < 2:
            continue
        if r["kind"] in FOOTWAY_KINDS:
            walkable.extend(_strip(pts, half_width=2.0))
        else:
            # v1.1: the carriageway surface itself is walkable (see the
            # derivation-rule comment above). Sidewalk bands are added
            # on top for the kinds that have them; overlaps are harmless.
            hw = ROAD_HALF_WIDTH.get(r["kind"], DEFAULT_ROAD_HALF_WIDTH)
            walkable.extend(_strip(pts, half_width=hw))
            if r["kind"] in SIDEWALK_KINDS:
                # 3.5 m sidewalk strips on both sides: band 2–5.5 m from
                # the centreline (v1.2: was 3–6 m, which left a 0.5 m gap
                # to service carriageways at 2.5 m half-width and stranded
                # sidewalk fragments as isolated navmesh islands).
                walkable.extend(_strip(pts, half_width=1.75, side_offset=3.75))
                walkable.extend(_strip(pts, half_width=1.75, side_offset=-3.75))
    for area in areas:
        walkable.append(close_polygon(area))
    return walkable


def _centroid(poly: list[tuple[float, float]]) -> tuple[float, float]:
    xs = [p[0] for p in poly]
    zs = [p[1] for p in poly]
    return sum(xs) / len(xs), sum(zs) / len(zs)


def door_position(footprint: list[tuple[float, float]]
                  ) -> tuple[tuple[float, float], tuple[float, float]]:
    """Port of render/buildings.ts doorPositionFor + the gameplay march.

    Longest footprint edge, midpoint, outward normal (away from the
    centroid), marched out past the footprint AABB in 0.25 m steps plus
    0.5 m. Returns (door point, outward normal)."""
    cx, cz = _centroid(footprint)
    best_len, best_a, best_b = 0.0, footprint[0], footprint[1]
    for i in range(len(footprint)):
        a = footprint[i]
        b = footprint[(i + 1) % len(footprint)]
        ln = math.hypot(b[0] - a[0], b[1] - a[1])
        if ln > best_len:
            best_len, best_a, best_b = ln, a, b
    mx, mz = (best_a[0] + best_b[0]) / 2, (best_a[1] + best_b[1]) / 2
    dx, dz = best_b[0] - best_a[0], best_b[1] - best_a[1]
    ln = math.hypot(dx, dz) or 1.0
    nx, nz = dz / ln, -dx / ln
    if (mx - cx) * nx + (mz - cz) * nz < 0:
        nx, nz = -nx, -nz
    xs = [p[0] for p in footprint]
    zs = [p[1] for p in footprint]
    min_x, max_x, min_z, max_z = min(xs), max(xs), min(zs), max(zs)
    t = 0.0
    while (min_x <= mx + nx * t <= max_x
           and min_z <= mz + nz * t <= max_z):
        t += 0.25
    t += 0.5
    return (round(mx + nx * t, 2), round(mz + nz * t, 2)), (nx, nz)


def _closest_pt_on_seg(p, a, b):
    ax, az = a; bx, bz = b; px, pz = p
    dx, dz = bx - ax, bz - az
    L2 = dx * dx + dz * dz
    t = 0.0 if L2 == 0 else max(0.0, min(1.0, ((px - ax) * dx + (pz - az) * dz) / L2))
    return (ax + t * dx, az + t * dz)


def derive_door_aprons(buildings: list[dict], roads: list[dict],
                       ) -> list[list[tuple[float, float]]]:
    """v1.2: walkable entrance paths for the 3 enterable buildings.

    The doors sit 12–20 m from the nearest road (open forecourt /
    compound ground that OSM maps as nothing), so without an apron the
    door is off-mesh: the navmesh snap box (10 m) cannot reach it and
    NPCs cannot walk up to their own door. Each apron is a 3 m wide
    rectangle from the (marched-out) door point to the nearest point on
    the nearest road centreline. Only the enterable buildings get one —
    nobody routes to the other doors.
    """
    aprons: list[list[tuple[float, float]]] = []
    roads_pts = [[tuple(p) for p in r["points"]] for r in roads]
    for b in buildings:
        if not b["enterable"]:
            continue
        fp = [tuple(p) for p in b["footprint"]]
        door, _n = door_position(fp)
        best_d, best_r = float("inf"), None
        for pts in roads_pts:
            for a, c in zip(pts, pts[1:]):
                r = _closest_pt_on_seg(door, a, c)
                d = math.hypot(door[0] - r[0], door[1] - r[1])
                if d < best_d:
                    best_d, best_r = d, r
        if best_r is None or best_d < 1.0:
            continue
        dx, dz = best_r[0] - door[0], best_r[1] - door[1]
        ln = math.hypot(dx, dz) or 1.0
        nx, nz = -dz / ln * 1.5, dx / ln * 1.5
        p1 = (round(door[0] + nx, 2), round(door[1] + nz, 2))
        p2 = (round(best_r[0] + nx, 2), round(best_r[1] + nz, 2))
        p3 = (round(best_r[0] - nx, 2), round(best_r[1] - nz, 2))
        p4 = (round(door[0] - nx, 2), round(door[1] - nz, 2))
        aprons.append([p1, p2, p3, p4, p1])
    return aprons


# --- conversion -------------------------------------------------------------


def convert(
    raw: dict,
    fallback_bbox: dict | None = None,
    *,
    bbox_override: dict | None = None,
    origin_override: dict | None = None,
    city_key: str = "sz",
    min_building_area_m2: float = 200.0,
    include_enterables: bool = True,
    include_walkable: bool = True,
) -> tuple[dict, dict]:
    """Convert a raw Overpass response to (slice_city, stats)."""
    bbox = fallback_bbox or bbox_override or BBOX
    origin = origin_override or ORIGIN
    if origin_override is None and (fallback_bbox is not None or bbox_override is not None):
        # A non-default tile uses its own centre unless the caller supplies
        # a shared city origin for seamless multi-tile world coordinates.
        origin = {
            "lat": round((bbox["minLat"] + bbox["maxLat"]) / 2, 5),
            "lon": round((bbox["minLon"] + bbox["maxLon"]) / 2, 5),
        }
    timestamp = raw.get("osm3s", {}).get("timestamp_osm_base", "unknown")

    def enu(lat: float, lon: float) -> tuple[float, float]:
        x = (lon - origin["lon"]) * M_PER_DEG * math.cos(math.radians(origin["lat"]))
        z = (origin["lat"] - lat) * M_PER_DEG
        return round(x, 2), round(z, 2)

    elements = raw.get("elements", [])
    lib = load_height_library(bbox, city_key) if fallback_bbox is None else []

    buildings_raw, roads_raw, areas, fixtures, utility_lines, street_lines = [], [], [], [], [], []
    waterways, peaks, contours, underground = [], [], [], []
    for el in elements:
        tags = el.get("tags", {})
        if el.get("type") == "relation":
            underground_kind = None
            if tags.get("location") == "underground" and tags.get("railway") in ("station", "subway"):
                underground_kind = "metro_station"
            elif (tags.get("location") == "underground" and tags.get("amenity") == "parking") or tags.get("parking") == "underground" or (tags.get("building") == "parking" and tags.get("location") == "underground"):
                underground_kind = "underground_parking"
            if underground_kind:
                for index, outer in enumerate(stitch_member_rings(el.get("members", []), "outer")):
                    underground.append({
                        "id": f"ug{el['id']}-o{index}", "osmId": el["id"], "kind": underground_kind,
                        "name": tags.get("name") or tags.get("name:zh") or None,
                        "footprint": [[x, z] for x, z in (enu(lat, lon) for lat, lon in close_polygon(outer))],
                        "layer": int(tags.get("layer", "-1")) if str(tags.get("layer", "-1")).lstrip("-").isdigit() else -1,
                        "depthM": parse_depth_m(tags),
                    })
                continue
            leisure = tags.get("leisure")
            natural = tags.get("natural")
            landuse = tags.get("landuse")
            if tags.get("waterway") == "riverbank" or natural in ("water", "wetland") or tags.get("water") in ("lake", "pond", "reservoir", "lagoon"):
                area_kind = "water" if tags.get("waterway") == "riverbank" or natural == "water" or tags.get("water") else "wetland"
            elif tags.get("amenity") == "parking":
                area_kind = "parking"
            elif leisure in ("plaza", "park", "garden", "playground", "pitch", "flowerbed", "common", "nature_reserve", "golf_course", "dog_park", "fitness_station"):
                area_kind = leisure
            elif landuse in ("grass", "meadow", "forest", "recreation_ground", "village_green", "flowerbed", "shrubbery", "orchard", "allotments", "cemetery", "farmland", "farmyard", "greenfield") or natural in ("wood", "grassland", "scrub", "heath", "sand", "beach", "bare_rock", "scree", "mud"):
                area_kind = landuse or natural
            else:
                area_kind = None
            if area_kind:
                outers = stitch_member_rings(el.get("members", []), "outer")
                inners = stitch_member_rings(el.get("members", []), "inner")
                for index, outer in enumerate(outers):
                    related_holes = [ring for ring in inners if point_in_ring(ring[0], outer)]
                    areas.append({
                        "id": f"g{el['id']}-o{index}", "osmId": el["id"], "kind": area_kind,
                        "name": tags.get("name") or tags.get("name:zh") or None,
                        "sport": tags.get("sport") or None,
                        "surface": tags.get("surface") or None,
                        "footprint": [[x, z] for x, z in (enu(lat, lon) for lat, lon in close_polygon(outer))],
                        "holes": [
                            [[x, z] for x, z in (enu(lat, lon) for lat, lon in close_polygon(ring))]
                            for ring in related_holes
                        ],
                    })
            continue
        if el.get("type") == "node":
            lat, lon = el.get("lat"), el.get("lon")
            if lat is None or lon is None:
                continue
            if tags.get("railway") == "subway_entrance":
                underground.append({"id": f"ug{el['id']}", "osmId": el["id"], "kind": "subway_entrance",
                                    "name": tags.get("name") or tags.get("name:zh") or None,
                                    "position": list(enu(lat, lon)), "layer": -1})
                continue
            if tags.get("amenity") == "parking_entrance" or tags.get("parking") == "entrance":
                underground.append({"id": f"ug{el['id']}", "osmId": el["id"], "kind": "parking_entrance",
                                    "name": tags.get("name") or None, "position": list(enu(lat, lon)), "layer": -1})
                continue
            if tags.get("natural") == "peak":
                peaks.append({
                    "id": f"p{el['id']}", "osmId": el["id"],
                    "name": tags.get("name") or tags.get("name:zh") or None,
                    "position": list(enu(lat, lon)), "elevationM": parse_ele_m(tags),
                })
                continue
            if tags.get("highway") == "traffic_signals": kind = "traffic_signal"
            elif tags.get("highway") == "crossing": kind = "crossing"
            elif tags.get("highway") == "street_lamp" or tags.get("man_made") == "street_lamp": kind = "street_lamp"
            elif tags.get("highway") == "bus_stop" or tags.get("public_transport") in ("platform", "stop_position"): kind = "bus_stop"
            elif tags.get("highway") == "stop": kind = "stop_sign"
            elif tags.get("power") in ("pole", "tower"): kind = "power_pole"
            elif tags.get("natural") == "tree": kind = "tree"
            elif tags.get("emergency") == "fire_hydrant": kind = "fire_hydrant"
            elif tags.get("barrier"): kind = "barrier"
            elif tags.get("highway") == "give_way": kind = "give_way"
            elif tags.get("traffic_calming"): kind = "traffic_calming"
            elif tags.get("traffic_sign"): kind = "traffic_sign"
            elif tags.get("amenity") == "bench": kind = "bench"
            elif tags.get("amenity") == "waste_basket": kind = "waste_basket"
            elif tags.get("amenity") == "fountain": kind = "fountain"
            elif tags.get("amenity") == "drinking_water": kind = "drinking_water"
            elif tags.get("amenity") == "fire_hydrant": kind = "fire_hydrant"
            elif tags.get("amenity") == "recycling": kind = "recycling"
            else: continue
            fixtures.append({"id": f"f{el['id']}", "osmId": el["id"], "kind": kind,
                             "subkind": tags.get("barrier") or tags.get("amenity") or tags.get("power") or None,
                             "name": tags.get("name") or None, "position": list(enu(lat, lon))})
            continue
        if el.get("type") != "way":
            continue
        geom = el.get("geometry") or []
        if not geom:
            continue
        pts = [enu(g["lat"], g["lon"]) for g in geom]
        layer = int(tags.get("layer", "0")) if str(tags.get("layer", "0")).lstrip("-").isdigit() else 0
        name = tags.get("name") or tags.get("name:zh") or None
        if tags.get("location") == "underground" and tags.get("building") == "train_station":
            underground.append({"id": f"ug{el['id']}", "osmId": el["id"], "kind": "metro_station",
                                "name": name, "footprint": [[x, z] for x, z in close_polygon(pts)],
                                "layer": layer, "depthM": parse_depth_m(tags)})
            continue
        if (tags.get("location") == "underground" and tags.get("amenity") == "parking") or tags.get("parking") == "underground" or (
            tags.get("building") == "parking" and tags.get("location") == "underground"
        ):
            underground.append({"id": f"ug{el['id']}", "osmId": el["id"], "kind": "underground_parking",
                                "name": name, "footprint": [[x, z] for x, z in close_polygon(pts)],
                                "layer": layer, "depthM": parse_depth_m(tags)})
            continue
        if tags.get("railway") in ("subway", "light_rail", "tram") and len(pts) >= 2:
            underground.append({"id": f"ug{el['id']}", "osmId": el["id"], "kind": "metro_tunnel",
                                "name": name, "points": [[x, z] for x, z in pts], "layer": layer,
                                "depthM": parse_depth_m(tags)})
            continue
        if tags.get("tunnel") and tags.get("highway") and len(pts) >= 2:
            kind = "pedestrian_tunnel" if tags.get("highway") in ("footway", "path", "steps", "cycleway", "pedestrian") else "road_tunnel"
            underground.append({"id": f"ug{el['id']}", "osmId": el["id"], "kind": kind,
                                "name": name, "points": [[x, z] for x, z in pts], "layer": layer,
                                "depthM": parse_depth_m(tags)})
            continue
        if "building" in tags:
            buildings_raw.append((el, tags, pts, geom))
        elif tags.get("highway") == "pedestrian" and (tags.get("area") == "yes" or (len(pts) >= 4 and pts[0] == pts[-1])):
            areas.append({"id": f"g{el['id']}", "osmId": el["id"], "kind": "pedestrian_area",
                          "name": name, "surface": tags.get("surface") or None,
                          "footprint": [[x, z] for x, z in close_polygon(pts)]})
        elif "highway" in tags:
            roads_raw.append((el, tags, pts))
        elif tags.get("waterway") in ("riverbank",):
            if len(pts) >= 4 and pts[0] == pts[-1]:
                areas.append({"id": f"g{el['id']}", "osmId": el["id"], "kind": "water",
                              "name": tags.get("name") or None, "footprint": [[x, z] for x, z in pts]})
            elif len(pts) >= 2:
                waterways.append({"id": f"w{el['id']}", "osmId": el["id"],
                                  "name": tags.get("name") or None, "kind": "river",
                                  "points": [[x, z] for x, z in pts],
                                  "widthM": parse_width_m(tags)})
        elif tags.get("waterway") in ("river", "stream", "canal", "tidal_channel", "drain", "ditch"):
            waterways.append({"id": f"w{el['id']}", "osmId": el["id"],
                              "name": tags.get("name") or None, "kind": tags["waterway"],
                              "points": [[x, z] for x, z in pts], "widthM": parse_width_m(tags)})
        elif tags.get("contour") == "elevation":
            elevation = parse_ele_m(tags)
            if elevation is not None and len(pts) >= 2:
                contours.append({"id": f"c{el['id']}", "osmId": el["id"],
                                 "elevationM": elevation, "points": [[x, z] for x, z in pts]})
        elif tags.get("power") in ("line", "minor_line"):
            utility_lines.append({"id": f"u{el['id']}", "osmId": el["id"], "kind": "power_line",
                                  "points": [[x, z] for x, z in pts]})
        elif tags.get("barrier") in ("guard_rail", "wall", "fence", "hedge"):
            street_lines.append({"id": f"s{el['id']}", "osmId": el["id"], "kind": tags["barrier"],
                                 "points": [[x, z] for x, z in pts]})
        elif tags.get("amenity") == "parking":
            areas.append({"id": f"g{el['id']}", "osmId": el["id"], "kind": "parking",
                          "name": name, "surface": tags.get("surface") or None,
                          "footprint": [[x, z] for x, z in close_polygon(pts)]})
        elif tags.get("leisure") in ("plaza", "park", "garden", "playground", "pitch", "flowerbed", "common", "nature_reserve", "golf_course", "dog_park", "fitness_station"):
            areas.append({"id": f"g{el['id']}", "osmId": el["id"], "kind": tags.get("leisure"),
                          "name": tags.get("name") or None, "sport": tags.get("sport") or None,
                          "surface": tags.get("surface") or None,
                          "footprint": [[x, z] for x, z in close_polygon(pts)]})
        elif tags.get("landuse") in ("grass", "meadow", "forest", "recreation_ground", "village_green", "flowerbed", "shrubbery", "orchard", "allotments", "cemetery", "farmland", "farmyard", "greenfield") or tags.get("natural") in ("wood", "grassland", "scrub", "heath", "sand", "beach", "water", "wetland", "bare_rock", "scree", "mud"):
            areas.append({"id": f"g{el['id']}", "osmId": el["id"],
                          "kind": tags.get("landuse") or tags.get("natural"),
                          "name": tags.get("name") or None, "sport": tags.get("sport") or None, "surface": tags.get("surface") or None,
                          "footprint": [[x, z] for x, z in close_polygon(pts)]})

    # --- roads (built first: building/road distance needs them) -------------
    roads = []
    for el, tags, pts in sorted(roads_raw, key=lambda t: t[0]["id"]):
        roads.append({
            "id": f"r{el['id']}",
            "osmId": el["id"],
            "name": tags.get("name") or None,
            "kind": tags.get("highway", "other"),
            # Keep the legal OSM travel direction for the traffic sim.
            # -1 means the way's digitised point order is opposite travel.
            "oneway": -1 if tags.get("oneway") == "-1" else (
                1 if tags.get("oneway") in ("yes", "1", "true") else 0
            ),
            "bridge": tags.get("bridge") or None,
            "layer": int(tags.get("layer", "0")) if str(tags.get("layer", "0")).lstrip("-").isdigit() else 0,
            "surface": tags.get("surface") or None,
            "widthM": parse_width_m(tags),
            "lanes": int(tags["lanes"]) if str(tags.get("lanes", "")).isdigit() else None,
            "incline": tags.get("incline") or None,
            "points": [[x, z] for x, z in pts],
        })
    roads_pts = [[tuple(p) for p in r["points"]] for r in roads]

    # --- buildings: filter, heights, selection ------------------------------
    # Include every building way. Retain the large unnamed OSM podium as a
    # low base and keep compound towers even when OSM has no mapped path to them.
    PODIUM_SLAB_OSM_ID = 533679865
    candidates = []
    lib_matches = 0
    for el, tags, pts, geom in buildings_raw:
        poly = close_polygon(pts)
        area = polygon_area_m2(poly)
        if area <= min_building_area_m2:
            continue
        clat = sum(g["lat"] for g in geom) / len(geom)
        clon = sum(g["lon"] for g in geom) / len(geom)
        lib_h = nearest_height_lib(lib, clat, clon) if lib else None
        if lib_h is not None:
            lib_matches += 1
        tag_h = parse_height_m(tags)
        levels = parse_levels(tags)
        if tag_h is not None:
            height = tag_h
            src = "tag:height"
        elif levels is not None:
            height = round(levels * 3.0, 1)
            src = "tag:levels*3"
        elif lib_h is not None:
            height = float(lib_h)
            src = "height-library"
        else:
            height = 12.0
            src = "fallback:12m"
        if el["id"] == PODIUM_SLAB_OSM_ID:
            height, levels, src = 12.0, 4, "podium:estimated-12m"
        if levels is None:
            levels = max(1, round(height / 3.0))
        candidates.append({
            "osmId": el["id"],
            "name": tags.get("name") or None,
            "kind": classify_building(tags),
            # Keep the mapped surface and roof descriptors instead of forcing
            # every OSM building through the same synthetic facade palette.
            "material": tags.get("building:material") or tags.get("material"),
            "roofShape": tags.get("roof:shape"),
            "roofColor": tags.get("roof:colour") or tags.get("roof:color"),
            "footprint": [[x, z] for x, z in poly],
            "height": round(height, 1),
            "levels": levels,
            "area": round(area, 1),
            "_lib": lib_h is not None,
            "_src": src,
            "_road_m": footprint_road_distance_m(poly, roads_pts),
        })

    # Keep every actual building footprint in the selected bbox. Earlier
    # snapshots capped this at 30, silently dropping 20 mapped buildings
    # from the playable city. Rank deterministically so must-include anchors
    # remain first during selection, then sort by OSM ID for serialization.
    MUST_INCLUDE = {533679872, 1269262174}
    rank = lambda c: (c["name"] is None, not c["_lib"], c["_road_m"] > 50,
                      -c["area"], c["osmId"])
    near = sorted([c for c in candidates if c["_road_m"] <= 50], key=rank)
    far = sorted([c for c in candidates if c["_road_m"] > 50], key=rank)
    selected = []
    for c in near + far:
        if c["osmId"] in MUST_INCLUDE and c not in selected:
            selected.append(c)
    for c in near + far:
        if c not in selected:
            selected.append(c)
    # Final order in the file: by osmId (deterministic).
    selected.sort(key=lambda c: c["osmId"])

    # --- enterable: 3 buildings ---------------------------------------------
    # Box B reality (2026-11-13 pull): 41 residential, 8 public (7 school +
    # 1 kindergarten, all unnamed), 1 commercial, 0 office-tagged. So:
    #   (a) office role -> 尚美科技大厦, the only commercial building, a tech
    #       office tower in reality (name says 科技大厦); no office-tagged
    #       building exists in the box.
    #   (b) shop role -> largest named residential tower (ground-floor podium
    #       retail is the standard Shenzhen mixed-use form); the only
    #       commercial building is already the office pick.
    #   (c) lobby role -> the kindergarten (public, 1,658 m2): lobby + 1 room.
    def pick_enterable(kind_want: set[str], role: str, note: str,
                       used: set[int]) -> dict | None:
        pool = [c for c in selected
                if c["kind"] in kind_want and c["osmId"] not in used]
        if not pool:
            pool = [c for c in selected if c["osmId"] not in used]
        if not pool:
            return None
        pool.sort(key=lambda c: (c["name"] is None, c["area"] < 1000,
                                 -c["area"], c["osmId"]))
        chosen = pool[0]
        used.add(chosen["osmId"])
        chosen["enterable"] = {"role": role, "note": note}
        return chosen

    if include_enterables:
        used: set[int] = set()
        pick_enterable({"office", "commercial"}, "office",
                       "Office: ground-floor lobby + 1 office room (尚美科技大厦, the box's only commercial/office tower)", used)
        pick_enterable({"public"}, "lobby",
                       "Public: lobby + 1 room (kindergarten)", used)
        pick_enterable({"commercial", "residential"}, "shop",
                       "Commercial: ground-floor shop (residential tower podium retail)", used)

    buildings = []
    for c in selected:
        buildings.append({
            "id": f"b{c['osmId']}",
            "osmId": c["osmId"],
            "name": c["name"],
            "kind": c["kind"],
            "footprint": [[x, z] for x, z in c["footprint"]],
            "height": c["height"],
            "levels": c["levels"],
            **({"material": c["material"]} if c["material"] else {}),
            **({"roofShape": c["roofShape"]} if c["roofShape"] else {}),
            **({"roofColor": c["roofColor"]} if c["roofColor"] else {}),
            "enterable": c.get("enterable"),
        })

    walkable = derive_walkable(roads, [a["footprint"] for a in areas if a["kind"] in ("plaza", "park", "garden", "playground", "pitch")]) if include_walkable else []
    # v1.2: entrance paths from the 3 enterable doors to the road.
    if include_walkable:
        walkable.extend(derive_door_aprons(buildings, roads))
    # Deterministic order: sort walkable polygons by first point then length.
    walkable = sorted(walkable, key=lambda p: (p[0][0], p[0][1], len(p)))

    slice_city = {
        "version": "1.3",
        "timestamp_osm_base": timestamp,
        "bbox": bbox,
        "origin": origin,
        "source": "OpenStreetMap contributors, ODbL",
        "buildings": buildings,
        "roads": roads,
        "greenAreas": areas,
        "waterways": sorted(waterways, key=lambda feature: feature["osmId"]),
        "peaks": sorted(peaks, key=lambda feature: feature["osmId"]),
        "contours": sorted(contours, key=lambda feature: (feature["elevationM"], feature["osmId"])),
        "fixtures": sorted(fixtures, key=lambda f: f["osmId"]),
        "utilityLines": sorted(utility_lines, key=lambda f: f["osmId"]),
        "streetLines": sorted(street_lines, key=lambda f: f["osmId"]),
        "underground": sorted(underground, key=lambda feature: (feature["kind"], feature["osmId"])),
        "walkable": [[[x, z] for x, z in poly] for poly in walkable],
    }

    stats = {
        "building_ways_raw": len(buildings_raw),
        "building_candidates_area_gt_threshold": len(candidates),
        "candidates_far_from_road_gt_50m": sum(1 for c in candidates
                                               if c["_road_m"] > 50),
        "buildings_selected": len(buildings),
        "buildings_far_from_road_gt_50m": sum(1 for c in selected if c["_road_m"] > 50),
        "enterable": sum(1 for b in buildings if b["enterable"]),
        "height_lib_matches_selected": sum(1 for c in selected if c["_lib"]),
        "height_sources": {s: sum(1 for c in selected if c["_src"] == s)
                           for s in ("tag:height", "tag:levels*3",
                                     "height-library", "fallback:12m", "podium:estimated-12m")},
        "roads": len(roads),
        "fixtures": len(fixtures),
        "green_areas": len(areas),
        "waterways": len(waterways),
        "peaks": len(peaks),
        "contours": len(contours),
        "utility_lines": len(utility_lines),
        "street_lines": len(street_lines),
        "underground_features": len(underground),
        "road_kinds": {},
        "walkable_polygons": len(walkable),
        "plaza_park_areas": len(areas),
        "timestamp_osm_base": timestamp,
    }
    for r in roads:
        stats["road_kinds"][r["kind"]] = stats["road_kinds"].get(r["kind"], 0) + 1
    return slice_city, stats


# --- verification -----------------------------------------------------------


def verify(
    slice_city: dict,
    require_stage_one: bool = True,
    min_building_area_m2: float = 200.0,
) -> list[str]:
    """Return a list of problems (empty = pass)."""
    problems: list[str] = []
    buildings = slice_city["buildings"]
    roads = slice_city["roads"]
    if require_stage_one and len(buildings) < 20:
        problems.append(f"building count {len(buildings)} is unexpectedly low (<20)")
    if require_stage_one and sum(1 for b in buildings if b["enterable"]) != 3:
        problems.append("enterable count != 3")
    for b in buildings:
        fp = b["footprint"]
        if fp[0] != fp[-1]:
            problems.append(f"{b['id']}: footprint not closed")
        area = polygon_area_m2([tuple(p) for p in fp])
        if area <= min_building_area_m2:
            problems.append(f"{b['id']}: area {area:.1f} m2 <= {min_building_area_m2:g}")
        if b["height"] <= 0:
            problems.append(f"{b['id']}: bad height {b['height']}")
    # Preserve every mapped building, including towers inside gated compounds
    # with no mapped internal footways. Their distance is reported in stats;
    # it is not a data-integrity failure and must not make us drop real OSM
    # footprints from the rendered city.
    return problems


# --- main -------------------------------------------------------------------


def _parse_bbox(value: str) -> dict:
    try:
        south, west, north, east = (float(part) for part in value.split(","))
    except (TypeError, ValueError) as exc:
        raise argparse.ArgumentTypeError("bbox must be south,west,north,east") from exc
    if not (south < north and west < east):
        raise argparse.ArgumentTypeError("bbox bounds must increase: south< north and west< east")
    return {"minLat": south, "minLon": west, "maxLat": north, "maxLon": east}


def _parse_origin(value: str) -> dict:
    try:
        lat, lon = (float(part) for part in value.split(","))
    except (TypeError, ValueError) as exc:
        raise argparse.ArgumentTypeError("origin must be latitude,longitude") from exc
    return {"lat": lat, "lon": lon}


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description="Fetch and convert one real-coordinate OSM city tile.")
    parser.add_argument("--infile", type=Path, help="convert a cached raw Overpass response")
    parser.add_argument("--fallback", type=Path, help="convert the legacy M0 fallback response")
    parser.add_argument("--bbox", type=_parse_bbox, help="tile bounds: south,west,north,east")
    parser.add_argument("--origin", type=_parse_origin, help="shared world origin: latitude,longitude")
    parser.add_argument("--city", choices=("sz", "hk", "hz"), default="sz", help="height-sample city")
    parser.add_argument("--min-building-area", type=float, default=200.0, help="keep footprints above this area (m²)")
    parser.add_argument("--no-enterables", action="store_true", help="do not invent gameplay doors in a data tile")
    parser.add_argument("--out", type=Path, help="output converted SliceCity JSON")
    parser.add_argument("--raw-cache", type=Path, help="save fetched Overpass response here")
    args = parser.parse_args(argv)
    if args.min_building_area < 0:
        parser.error("--min-building-area cannot be negative")

    bbox = args.bbox
    include_enterables = not args.no_enterables
    if bbox is not None and not args.no_enterables:
        parser.error("--bbox tiles require --no-enterables; gameplay entrances belong to named world anchors")
    if bbox is not None and args.origin is None:
        parser.error("--bbox tiles require --origin; every tile in a world must share one ENU origin")
    if bbox is not None and args.out is None:
        parser.error("--bbox tiles require --out so a data export cannot overwrite the Stage 1 slice")
    out_path = args.out or OUT_JSON

    if args.fallback is not None:
        print("!!! FALLBACK: using M0 Huaqiangbei block, NOT bbox B !!!", file=sys.stderr)
        raw = json.loads(args.fallback.read_text())
        # M0 block bbox (from its elements' bounds): lat 22.5399–22.5456,
        # lon 114.0818–114.0885 (M0 README / sz-block.json elements).
        lats = [g["lat"] for e in raw["elements"] for g in e.get("geometry", [])]
        lons = [g["lon"] for e in raw["elements"] for g in e.get("geometry", [])]
        fb_bbox = {"minLat": round(min(lats), 4), "maxLat": round(max(lats), 4),
                   "minLon": round(min(lons), 4), "maxLon": round(max(lons), 4)}
        slice_city, stats = convert(raw, fallback_bbox=fb_bbox)
        endpoint = "FALLBACK: " + str(args.fallback)
    elif args.infile is not None:
        raw = json.loads(args.infile.read_text())
        slice_city, stats = convert(
            raw,
            bbox_override=bbox,
            origin_override=args.origin,
            city_key=args.city,
            min_building_area_m2=args.min_building_area,
            include_enterables=include_enterables,
        )
        endpoint = "cached file: " + str(args.infile)
    else:
        query, count_query = queries_for_bbox(bbox or BBOX)
        raw, endpoint = fetch_overpass(query, count_query)
        raw_cache = args.raw_cache or (RAW_CACHE if bbox is None else Path(
            f"/tmp/shenhui-osm-{bbox['minLat']}_{bbox['minLon']}_{bbox['maxLat']}_{bbox['maxLon']}.json"
        ))
        raw_cache.parent.mkdir(parents=True, exist_ok=True)
        raw_cache.write_text(json.dumps(raw))
        print(f"raw Overpass response cached at {raw_cache}", file=sys.stderr)
        slice_city, stats = convert(
            raw,
            bbox_override=bbox,
            origin_override=args.origin,
            city_key=args.city,
            min_building_area_m2=args.min_building_area,
            include_enterables=include_enterables,
        )

    out_path.parent.mkdir(parents=True, exist_ok=True)
    serialized = json.dumps(slice_city, indent=2, sort_keys=True, ensure_ascii=False) + "\n"
    if out_path.suffix == ".gz":
        out_path.write_bytes(gzip.compress(serialized.encode(), compresslevel=9, mtime=0))
    else:
        out_path.write_text(serialized)

    problems = verify(
        slice_city,
        require_stage_one=bbox is None and args.fallback is None,
        min_building_area_m2=args.min_building_area,
    )
    print(json.dumps({"endpoint": endpoint, "stats": stats,
                      "problems": problems}, indent=2, ensure_ascii=False))
    if problems:
        print("VERIFICATION PROBLEMS:", file=sys.stderr)
        for p in problems:
            print(" -", p, file=sys.stderr)
        return 1
    print("OK: city tile written to", out_path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
