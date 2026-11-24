#!/usr/bin/env python3
"""Place every 1.0 Shenzhen landmark and metro station on the world2 ENU frame.

Positions come from OpenStreetMap lat/lon (places and route stations). A
station that is only in the 1.0 fare table falls back to that table's km
frame. Output is client/src/world2/data/shenzhenWide.ts.

Data (c) OpenStreetMap contributors, ODbL.
"""

from __future__ import annotations

import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ORIGIN = {"lat": 22.54875, "lon": 113.9515}
M_PER_DEG = 111320.0

# Documented roof / structural heights, metres. Everything else stays a low massing block.
KNOWN_HEIGHT = {
    "京基100": (442, 48),
    "地王大厦": (384, 42),
    "平安金融中心": (599, 56),
}
LOC_MASS = {
    "co-tencent": (194, 80),
    "co-penguin": (40, 170),
    "co-bytedance": (150, 48),
    "co-baidu": (128, 70),
    "co-dji": (155, 70),
    "co-zte": (100, 42),
    "co-cmb": (174, 46),
    "co-huawei": (18, 180),
    "co-byd": (24, 140),
    "co-vanke": (35, 150),
    "north": (24, 200),
    "chunjian": (40, 160),
    "bank": (599, 56),
    "window": (18, 140),
    "happyvalley": (22, 150),
    "jinxiu": (16, 140),
    "octharbour": (18, 140),
    "octeast": (22, 160),
    "universiade": (28, 180),
    "port": (18, 160),
    "mall": (32, 140),
    "szmuseum": (24, 80),
    "swcac": (22, 90),
    "safari": (16, 150),
    "missionhills": (16, 180),
    "lianhua": (0, 90),
    "wutongshan": (0, 80),
    "qiniangshan": (0, 70),
}

KIND_MASS = {
    "park": (0, 70),
    "nature": (0, 80),
    "beach": (0, 100),
    "peak": (0, 36),
    "mall": (48, 56),
    "hospital": (54, 48),
    "university": (22, 90),
    "library": (24, 40),
    "museum": (22, 40),
    "theatre": (18, 36),
    "stadium": (28, 110),
    "themepark": (16, 130),
    "attraction": (20, 28),
    "historic": (8, 16),
    "police": (16, 20),
    "pharmacy": (8, 12),
    "info": (6, 12),
}

# Same actions as 1.0 PLACE_KINDS: what you do, what it costs, the mood it gives.
KIND_COPY = {
    "park": ("逛公园", 0, 14, 16, "深圳的公园免费开放，走一圈就松下来。"),
    "nature": ("看红树林和候鸟", 0, 18, 16, "湿地和保护区，慢慢走。"),
    "beach": ("去海边玩水", 30, 24, 18, "踩沙、吹海风。"),
    "peak": ("登顶看全城", 0, 22, 14, "沿登山道往上。"),
    "mall": ("进去逛逛", 0, 8, 12, "商场。"),
    "hospital": ("在医院看看", 0, 4, 12, "医院。"),
    "university": ("在校园里走走", 0, 8, 14, "大学校园。"),
    "library": ("进去坐一会", 0, 8, 12, "图书馆。"),
    "museum": ("看一场展览", 0, 14, 12, "公立馆大多免费。"),
    "theatre": ("看一场演出", 180, 26, 12, "话剧或音乐会。"),
    "stadium": ("在场馆看看", 0, 8, 14, "体育场馆。"),
    "themepark": ("玩一整天", 150, 30, 16, "主题乐园。"),
    "attraction": ("慢慢逛一圈", 0, 16, 12, "景点。"),
    "historic": ("看看历史遗迹", 0, 12, 10, "古迹。"),
    "police": ("从门口经过", 0, 2, 10, "派出所。"),
    "pharmacy": ("看看药店", 0, 2, 8, "药店。"),
    "info": ("看看介绍", 0, 4, 8, "服务中心。"),
    "area": ("逛这条街", 0, 8, 18, "街道和村子的名字，按真实位置标着。"),
}
PLACE_FUN = {
    "欢乐港湾": ("坐「湾区之光」摩天轮", 100, 26, "透明轿厢升到海湾上空。"),
    "小梅沙海洋世界": ("逛海洋世界", 150, 28, "走海底隧道。"),
}
# One day at that company. Pay is the slice office day (¥480) times the 1.0 pay multiplier.
WORK = {
    "work": (480, 28, "科技园创业公司"),
    "co-tencent": (768, 30, "腾讯"),
    "co-penguin": (768, 30, "腾讯"),
    "co-bytedance": (864, 34, "字节跳动"),
    "co-huawei": (816, 34, "华为"),
    "co-dji": (792, 32, "大疆"),
    "co-baidu": (696, 29, "百度"),
    "co-zte": (624, 28, "中兴通讯"),
    "co-cmb": (696, 26, "招商银行"),
    "bank": (672, 28, "平安集团"),
    "co-vanke": (648, 26, "万科"),
    "co-byd": (576, 30, "比亚迪"),
}
SHAPE = {
    "bank": "spire", "京基100": "crown", "地王大厦": "mast",
    "co-tencent": "twin", "co-baidu": "twin", "co-dji": "twin", "co-bytedance": "crown",
    "chunjian": "shell", "window": "needle", "世界之窗": "needle", "co-huawei": "campus", "co-byd": "campus",
    "co-penguin": "campus", "co-vanke": "bar", "co-zte": "mast", "co-cmb": "crown",
    "airport": "terminal", "north": "terminal", "port": "terminal", "library": "civic",
    "happyvalley": "campus", "jinxiu": "campus", "octharbour": "campus", "octeast": "campus",
    "universiade": "campus", "mall": "campus", "safari": "campus", "missionhills": "campus",
    "szmuseum": "civic", "swcac": "civic",
}


def enu(lat: float, lon: float) -> tuple[float, float]:
    x = (lon - ORIGIN["lon"]) * M_PER_DEG * math.cos(math.radians(ORIGIN["lat"]))
    z = (ORIGIN["lat"] - lat) * M_PER_DEG
    return (round(x, 1), round(z, 1))


def load_places() -> list[dict]:
    src = (ROOT / "client/src/places-sz.ts").read_text()
    listed = re.findall(r'P\("([^"]+)","([^"]+)","(\w+)"', src)
    osm = {
        row["id"]: row
        for row in json.loads((ROOT / "tools/metro/sz-osm-places.json").read_text())["places"]
    }

    def resolve(pid: str) -> dict | None:
        if pid in osm:
            return osm[pid]
        rest = pid[1:] if pid.startswith("x") else pid
        for key in (rest, "w" + rest, "n" + rest, "r" + rest):
            if key in osm:
                return osm[key]
        return None

    out = []
    for pid, name, kind in listed:
        row = resolve(pid)
        if not row or "lat" not in row:
            continue
        tags = row.get("tags") or {}
        addr = "".join(
            tags.get(key, "")
            for key in ("addr:district", "addr:street", "addr:housenumber")
        ) or tags.get("addr:full") or ""
        out.append({
            "id": pid,
            "name": name,
            "kind": kind,
            "lat": float(row["lat"]),
            "lon": float(row["lon"]),
            "addr": addr,
        })
    return out


def load_locs() -> list[dict]:
    fits = (ROOT / "tools/terrain/fits.py").read_text()
    ll = {
        key: (float(lat), float(lon))
        for key, lat, lon in re.findall(r'"([^"]+)": \(([-0-9.]+), ([-0-9.]+)\)', fits)
    }
    data = (ROOT / "client/src/data.ts").read_text()
    blk = data[data.index("const SZ_LOCS"): data.index("const HZ_LOCS")]
    locs = []
    for line in blk.splitlines():
        found = re.search(r'id: "([^"]+)".*?name: "([^"]+)".*?desc: "([^"]*)"', line)
        if not found or found.group(1) == "home":
            continue
        cost = re.search(r"funCost: (\d+)", line)
        mood = re.search(r"funMood: (\d+)", line)
        action = re.search(r'funName: "([^"]*)"', line)
        gig = re.search(r'gigName: "([^"]*)"', line)
        xz = re.search(r"\bx: (-?[\d.]+), z: (-?[\d.]+)", line)
        latlon = ll.get(found.group(1))
        locs.append({
            "id": found.group(1),
            "name": found.group(2),
            "desc": found.group(3),
            "lat": latlon[0] if latlon else None,
            "lon": latlon[1] if latlon else None,
            "mx": float(xz.group(1)) if xz else 0.0,
            "mz": float(xz.group(2)) if xz else 0.0,
            "cost": int(cost.group(1)) if cost else None,
            "mood": int(mood.group(1)) if mood else None,
            "action": action.group(1) if action else None,
            "gig": gig.group(1) if gig else "",
            "type": re.search(r'type: "([^"]+)"', line).group(1),
        })
    return locs


def loc_kind(loc: dict) -> str:
    name = loc["name"]
    kind = loc["type"]
    if kind == "mountain" or "山" in name:
        return "peak"
    if kind in ("fun", "scenic") and ("海滩" in name or "沙滩" in name or "海滨" in name):
        return "beach"
    if kind in ("fun", "scenic") and "公园" in name:
        return "park"
    if kind == "mall":
        return "mall"
    if kind in ("gym",):
        return "stadium"
    if kind in ("museum", "learn"):
        return "museum"
    if kind in ("port", "transit"):
        return "attraction"
    return "attraction"


def real_km_origin() -> tuple[float, float]:
    """East/south kilometre origin fitted so metro stations land on their OSM coordinates."""
    routes = json.loads((ROOT / "tools/metro/sz-osm-routes.json").read_text())["routes"]
    osm_ll: dict[str, tuple[float, float]] = {}
    counts: dict[str, int] = {}
    for stops in routes.values():
        for stop in stops:
            name = stop["name"]
            lat, lon = float(stop["lat"]), float(stop["lon"])
            prev = osm_ll.get(name)
            n = counts.get(name, 0)
            osm_ll[name] = (lat, lon) if prev is None else ((prev[0] * n + lat) / (n + 1), (prev[1] * n + lon) / (n + 1))
            counts[name] = n + 1
    metro_src = (ROOT / "client/src/metro-sz.ts").read_text()
    km_blk = metro_src.split("export const SZ_REAL_KM")[1].split("};")[0]
    km = {
        name: (float(x), float(y))
        for name, x, y in re.findall(r'"([^"]+)":\[(-?[\d.]+),(-?[\d.]+)\]', km_blk)
    }
    shared = [name for name in km if name in osm_ll]
    lat0 = 22.55
    lon0 = 114.0
    for _ in range(8):
        scale = 111.32 * math.cos(math.radians(lat0))
        lat0 = sum(osm_ll[name][0] + km[name][1] / 110.57 for name in shared) / len(shared)
        lon0 = sum(osm_ll[name][1] - km[name][0] / scale for name in shared) / len(shared)
    return lat0, lon0


def ll_from_km(east: float, south: float, lat0: float, lon0: float) -> tuple[float, float]:
    scale = 111.32 * math.cos(math.radians(lat0))
    return (lat0 - south / 110.57, lon0 + east / scale)


def load_metro() -> tuple[list[dict], list[dict]]:
    routes = json.loads((ROOT / "tools/metro/sz-osm-routes.json").read_text())["routes"]
    by_name: dict[str, list[tuple[float, float]]] = {}
    for stops in routes.values():
        for stop in stops:
            by_name.setdefault(stop["name"], []).append((float(stop["lat"]), float(stop["lon"])))
    osm_ll = {
        name: (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))
        for name, pts in by_name.items()
    }

    metro_src = (ROOT / "client/src/metro-sz.ts").read_text()
    km_blk = metro_src.split("export const SZ_REAL_KM")[1].split("};")[0]
    km = {
        name: (float(x), float(y))
        for name, x, y in re.findall(r'"([^"]+)":\[(-?[\d.]+),(-?[\d.]+)\]', km_blk)
    }
    lat0, lon0 = real_km_origin()

    def station_ll(name: str) -> tuple[float, float] | None:
        if name in osm_ll:
            return osm_ll[name]
        if name not in km:
            return None
        east, south = km[name]
        return ll_from_km(east, south, lat0, lon0)

    line_re = re.compile(
        r'\{ id: "([^"]+)", name: "([^"]+)", short: "([^"]+)", color: (0x[0-9a-fA-F]+),.*?stations: \[(.*?)\] \}',
        re.S,
    )
    body = metro_src.split("export const SZ_METRO_LINES")[1].split("export const SZ_STATION_EN")[0]
    stops: dict[str, dict] = {}
    ribbons = []
    for line_id, _name, short, color, station_blob in line_re.findall(body):
        if line_id == "hqline":
            continue
        names = re.findall(r'S\("([^"]+)"', station_blob)
        points = []
        ordered = []
        for name in names:
            if name == "东莞·广州方向":
                continue
            ll = station_ll(name)
            if ll is None:
                continue
            x, z = enu(*ll)
            ordered.append((name, x, z))
            points.append([x, z])
            stop = stops.setdefault(name, {"name": name, "x": x, "z": z, "lines": [], "next": []})
            # Prefer the OSM coordinate when a later fictional average would drift.
            if name in osm_ll:
                stop["x"], stop["z"] = x, z
            if short not in stop["lines"]:
                stop["lines"].append(short)
        for index, (name, x, z) in enumerate(ordered):
            neighbors = []
            if index > 0:
                neighbors.append(ordered[index - 1])
            if index + 1 < len(ordered):
                neighbors.append(ordered[index + 1])
            have = {item["name"] for item in stops[name]["next"]}
            for nname, nx, nz in neighbors:
                if nname in have or nname == name:
                    continue
                stops[name]["next"].append({"name": nname, "x": nx, "z": nz})
                have.add(nname)
        if len(points) >= 2:
            ribbons.append({"color": int(color, 16), "points": points})
    return list(stops.values()), ribbons


def solve3(rows: list[tuple[float, float, float, float]]) -> tuple[float, float, float]:
    """Least squares a + b x + c z = y. rows are (x, z, y)."""
    s = [0.0] * 9
    t = [0.0, 0.0, 0.0]
    for x, z, y in rows:
        basis = (1.0, x, z)
        for i in range(3):
            t[i] += basis[i] * y
            for j in range(3):
                s[i * 3 + j] += basis[i] * basis[j]
    # Gaussian elimination
    m = [s[0:3] + [t[0]], s[3:6] + [t[1]], s[6:9] + [t[2]]]
    for col in range(3):
        pivot = max(range(col, 3), key=lambda r: abs(m[r][col]))
        m[col], m[pivot] = m[pivot], m[col]
        div = m[col][col] or 1.0
        for j in range(col, 4):
            m[col][j] /= div
        for r in range(3):
            if r == col:
                continue
            factor = m[r][col]
            for j in range(col, 4):
                m[r][j] -= factor * m[col][j]
    return (m[0][3], m[1][3], m[2][3])


def map_frame():
    """1.0 miniature map (x east, z south) -> WGS84, fitted on metro stations."""
    routes = json.loads((ROOT / "tools/metro/sz-osm-routes.json").read_text())["routes"]
    ll = {}
    for stops in routes.values():
        for stop in stops:
            ll.setdefault(stop["name"], []).append((float(stop["lat"]), float(stop["lon"])))
    metro = (ROOT / "client/src/metro-sz.ts").read_text().split("export const SZ_STATION_EN")[0]
    seen = {}
    for name, x, z in re.findall(r'S\("([^"]+)",(-?[\d.]+),(-?[\d.]+)', metro):
        seen.setdefault(name, (float(x), float(z)))
    rows_lat = []
    rows_lon = []
    for name, (x, z) in seen.items():
        if name not in ll:
            continue
        lat = sum(p[0] for p in ll[name]) / len(ll[name])
        lon = sum(p[1] for p in ll[name]) / len(ll[name])
        rows_lat.append((x, z, lat))
        rows_lon.append((x, z, lon))
    lat_fit = solve3(rows_lat)
    lon_fit = solve3(rows_lon)

    def to_ll(x: float, z: float) -> tuple[float, float]:
        return (
            lat_fit[0] + lat_fit[1] * x + lat_fit[2] * z,
            lon_fit[0] + lon_fit[1] * x + lon_fit[2] * z,
        )

    fit = {
        "lat": [round(v, 12) for v in lat_fit],
        "lon": [round(v, 12) for v in lon_fit],
    }
    return to_ll, fit


def decimate(points: list[tuple[float, float]], limit: int) -> list[tuple[float, float]]:
    if len(points) <= limit:
        return points
    step = max(1, len(points) // limit)
    out = points[::step]
    if points[-1] != out[-1]:
        out.append(points[-1])
    return out


def ring_enu(poly) -> list[list[float]]:
    ring: list[list[float]] = []
    for lon, lat in poly.exterior.coords:
        x, z = enu(lat, lon)
        if ring and abs(ring[-1][0] - x) < 2 and abs(ring[-1][1] - z) < 2:
            continue
        ring.append([x, z])
    if len(ring) >= 4 and ring[0] != ring[-1]:
        ring.append(ring[0])
    return ring


def real_coast() -> tuple[list[list[float]], list[list[list[float]]]]:
    """Municipal shoreline in ENU, from the cached OSM coastline.

    The 1.0 miniature land is a different projection. Warping it with the
    metro affine drops Luohu into the bay, so the outline uses lat/lon.
    Islands stay separate so the mainland ring still contains 京基.
    """
    terrain = str(ROOT / "tools" / "terrain")
    if terrain not in sys.path:
        sys.path.insert(0, terrain)
    from landpoly import land_ll

    own, _across = land_ll("sz")
    raw_parts = list(own.geoms) if own.geom_type == "MultiPolygon" else [own]
    mainland_raw = max(raw_parts, key=lambda poly: poly.area)
    mainland = mainland_raw.simplify(0.0035, preserve_topology=True)
    if mainland.geom_type == "MultiPolygon":
        mainland = max(mainland.geoms, key=lambda poly: poly.area)
    islands = []
    for poly in raw_parts:
        if poly is mainland_raw:
            continue
        simple = poly.simplify(0.0008, preserve_topology=True)
        pieces = list(simple.geoms) if simple.geom_type == "MultiPolygon" else [simple]
        for piece in pieces:
            min_lon, min_lat, max_lon, max_lat = piece.bounds
            width = (max_lon - min_lon) * M_PER_DEG * math.cos(math.radians(ORIGIN["lat"]))
            depth = (max_lat - min_lat) * M_PER_DEG
            # Specks and the fragments south of 内伶仃 are not Shenzhen islands.
            if max(width, depth) < 450 or piece.centroid.y < 22.38:
                continue
            ring = ring_enu(piece)
            if len(ring) >= 4:
                islands.append(ring)
    return ring_enu(mainland), islands


def coastline() -> tuple[list[list[float]], list[list[list[float]]]]:
    return real_coast()


def load_summits() -> list[dict]:
    """High summits from OSM lat/lon. The 1.0 miniature warp put 七娘山 in the bay."""
    terrain = str(ROOT / "tools" / "terrain")
    if terrain not in sys.path:
        sys.path.insert(0, terrain)
    from landpoly import land_ll
    from shapely.geometry import Point

    own, _across = land_ll("sz")
    shore = own.buffer(0.004)
    raw = json.loads((ROOT / "tools/metro/sz-osm-places.json").read_text())["places"]
    best: dict[str, dict] = {}
    for row in raw:
        tags = row.get("tags") or {}
        if tags.get("natural") != "peak":
            continue
        name = (tags.get("name:zh") or tags.get("name") or "").split(" ")[0].strip().translate(TRAD)
        ele = tags.get("ele")
        if not name or not ele or "惠东" in name:
            continue
        try:
            metres = float(str(ele).split(";")[0])
        except ValueError:
            continue
        if metres < 640:
            continue
        lat, lon = float(row["lat"]), float(row["lon"])
        if not shore.covers(Point(lon, lat)):
            continue
        x, z = enu(lat, lon)
        previous = best.get(name)
        if previous is not None and previous["ele"] >= metres:
            continue
        best[name] = {"name": name, "x": x, "z": z, "ele": int(round(metres)), "lat": lat, "lon": lon}
    return list(best.values())


# Hong Kong crossings that sit in the same OSM cache. They are not Shenzhen.
HK_SPAN = ("港珠澳", "昂船洲", "汀九", "青馬", "青马", "汲水門", "汲水门")
HK_WATER = ("薄扶林", "大潭", "九龙", "九龍", "愉景", "香港仔", "下城门", "下城門", "城門", "船湾", "船灣", "万宜", "萬宜")
# OSM river names to keep. 梧桐河 is the Hong Kong Ng Tung River, not 梧桐山河.
KEEP_RIVER = {"梧桐山河", "大沙河", "龙岗河", "茅洲河", "深圳河"}
TRAD = str.maketrans({
    "灣": "湾", "橋": "桥", "徑": "径", "觀": "观", "瀾": "澜", "長": "长",
    "嶺": "岭", "鐵": "铁", "閘": "闸", "東": "东", "門": "门", "廣": "广",
    "龍": "龙", "崗": "岗", "華": "华", "後": "后", "車": "车", "馬": "马",
    "銅": "铜", "鑼": "锣", "庫": "库",
})


def osm_label(tags: dict) -> str:
    raw = (tags.get("name:zh") or tags.get("name") or "").split(" ")[0].strip()
    return raw.translate(TRAD)


def step_heading(a: tuple[float, float], b: tuple[float, float]) -> float:
    return math.atan2(b[0] - a[0], b[1] - a[1])


def headings_continue(left: float, right: float) -> bool:
    turn = abs(left - right)
    turn = min(turn, 2 * math.pi - turn)
    return turn < math.radians(55)


def stitch_spans(ways: list[list[tuple[float, float]]]) -> list[list[tuple[float, float]]]:
    """Join bridge ways that meet end to end and keep going straight."""
    chains = [list(way) for way in ways if len(way) >= 2]
    changed = True
    while changed:
        changed = False
        for i in range(len(chains)):
            for j in range(i + 1, len(chains)):
                joined = join_straight(chains[i], chains[j])
                if joined is None:
                    continue
                chains[i] = joined
                chains.pop(j)
                changed = True
                break
            if changed:
                break
    def path_length(coords: list[tuple[float, float]]) -> float:
        return sum(
            math.hypot(coords[i][0] - coords[i - 1][0], coords[i][1] - coords[i - 1][1])
            for i in range(1, len(coords))
        )

    chains.sort(key=path_length, reverse=True)
    if not chains:
        return []
    longest = path_length(chains[0])
    return [chain for chain in chains if path_length(chain) >= longest * 0.55]


def join_straight(
    left: list[tuple[float, float]],
    right: list[tuple[float, float]],
) -> list[tuple[float, float]] | None:
    tol = 0.0002

    def near(a: tuple[float, float], b: tuple[float, float]) -> bool:
        return abs(a[0] - b[0]) < tol and abs(a[1] - b[1]) < tol

    end_left = step_heading(left[-2], left[-1])
    start_left = step_heading(left[0], left[1])
    end_right = step_heading(right[-2], right[-1])
    start_right = step_heading(right[0], right[1])
    if near(left[-1], right[0]) and headings_continue(end_left, start_right):
        return left + right[1:]
    if near(left[-1], right[-1]) and headings_continue(end_left, end_right + math.pi):
        return left + list(reversed(right[:-1]))
    if near(left[0], right[-1]) and headings_continue(end_right, start_left):
        return right + left[1:]
    if near(left[0], right[0]) and headings_continue(start_right + math.pi, start_left):
        return list(reversed(right)) + left[1:]
    return None


def line_enu(coords: list[tuple[float, float]], limit: int) -> list[list[float]]:
    points = decimate(coords, limit)
    line: list[list[float]] = []
    for lon, lat in points:
        x, z = enu(lat, lon)
        if line and abs(line[-1][0] - x) < 3 and abs(line[-1][1] - z) < 3:
            continue
        line.append([x, z])
    return line


def polygon_parts(geom) -> list:
    if geom.is_empty:
        return []
    if geom.geom_type == "Polygon":
        return [geom]
    if geom.geom_type == "MultiPolygon":
        return list(geom.geoms)
    if geom.geom_type == "GeometryCollection":
        parts = []
        for child in geom.geoms:
            parts.extend(polygon_parts(child))
        return parts
    return []


def load_hydro() -> tuple[list[dict], list[dict], list[dict]]:
    """Rivers, bridges and reservoirs from the OSM terrain cache, in ENU.

    The miniature river ribbons were warped by the same affine that put
    Luohu in the sea. These ways use lat/lon. Hong Kong spans stay out.
    """
    terrain = str(ROOT / "tools" / "terrain")
    if terrain not in sys.path:
        sys.path.insert(0, terrain)
    from landpoly import land_ll
    from shapely.geometry import LineString, Polygon, box as shapely_box

    own, _across = land_ll("sz")
    # Bay bridges leave the shore. A short buffer keeps 深圳湾公路大桥.
    shore = own.buffer(0.012)
    raw = json.loads((ROOT / "tools/terrain/sz-osm-terrain.json").read_text())
    tile = shapely_box(113.9445, 22.5425, 113.9585, 22.5550)

    def coords_of(element: dict) -> list[tuple[float, float]]:
        return [(point["lon"], point["lat"]) for point in element.get("geometry") or []]

    bridges: list[dict] = []
    grouped: dict[str, list[tuple[list[tuple[float, float]], bool]]] = {}
    for element in raw.get("bridges") or []:
        coords = coords_of(element)
        if len(coords) < 2:
            continue
        name = osm_label(element.get("tags") or {})
        if not name or any(token in name for token in HK_SPAN):
            continue
        line = LineString(coords)
        if line.length < 0.00025:
            continue
        grouped.setdefault(name, []).append((coords, shore.intersects(line)))
    for name, ways in grouped.items():
        if not any(touches for _coords, touches in ways):
            continue
        spans = stitch_spans([coords for coords, _touches in ways])
        # One span per carriageway. Collinear pieces are joined; ramps are not,
        # so the two decks of 深圳湾公路大桥 stay apart instead of zigzagging.
        for chain in spans[:2]:
            points = line_enu(chain, 72)
            if len(points) < 2:
                continue
            span = math.hypot(points[-1][0] - points[0][0], points[-1][1] - points[0][1])
            if span < 40:
                continue
            bridges.append({"name": name, "width": 48 if span > 1500 else 28, "points": points})

    rivers: list[dict] = []
    for element in raw.get("rivers") or []:
        coords = coords_of(element)
        name = osm_label(element.get("tags") or {})
        if name not in KEEP_RIVER or len(coords) < 2:
            continue
        if not own.intersects(LineString(coords)):
            continue
        points = line_enu(coords, 42)
        if len(points) >= 2:
            rivers.append({"name": name, "points": points})

    waters: list[dict] = []
    for element in raw.get("water") or []:
        coords = coords_of(element)
        name = osm_label(element.get("tags") or {})
        if len(coords) < 4 or not name or any(token in name for token in HK_WATER):
            continue
        try:
            poly = Polygon(coords)
        except Exception:
            continue
        if not poly.is_valid:
            poly = poly.buffer(0)
        if poly.is_empty or not own.intersects(poly):
            continue
        kept = own.intersection(poly).difference(tile)
        for part in polygon_parts(kept):
            if part.area < 1.2e-5:
                continue
            simple = part.simplify(0.0009, preserve_topology=True)
            ring = line_enu(list(simple.exterior.coords), 48)
            if len(ring) >= 4 and ring[0] != ring[-1]:
                ring.append(ring[0])
            if len(ring) >= 4:
                waters.append({"name": name, "ring": ring})
    return rivers, bridges, waters


def play_of(loc: dict) -> dict:
    work = WORK.get(loc["id"])
    eat = 36 if loc["type"] == "food" else 0
    return {
        "gig": loc.get("gig") or "",
        "workPay": work[0] if work else 0,
        "workEnergy": work[1] if work else 0,
        "workName": work[2] if work else "",
        "eat": eat,
        "shape": SHAPE.get(loc["id"]) or SHAPE.get(loc["name"]) or "",
    }


def load_arteries() -> list[dict]:
    """Main roads from the real lat/lon waypoints in tools/terrain/gen_roads.py."""
    src = (ROOT / "tools/terrain/gen_roads.py").read_text()
    block = src.split('"sz": [', 1)[1].split('"hk":', 1)[0]
    roads = []
    for name, width, body in re.findall(r'\("([^"]+)", ([\d.]+), \[(.*?)\]\)', block, re.S):
        points = []
        for lat, lon in re.findall(r"\(([\d.]+),\s*([\d.]+)\)", body):
            x, z = enu(float(lat), float(lon))
            points.append([x, z])
        if len(points) < 2:
            continue
        metres = 72 if float(width) >= 2.6 else 56 if float(width) >= 2.1 else 44
        roads.append({"name": name, "width": metres, "points": points})
    return roads


def slice_box() -> dict[str, float]:
    corners = [enu(lat, lon) for lat in (22.5435, 22.5540) for lon in (113.9455, 113.9575)]
    return {
        "minX": round(min(point[0] for point in corners), 1),
        "maxX": round(max(point[0] for point in corners), 1),
        "minZ": round(min(point[1] for point in corners), 1),
        "maxZ": round(max(point[1] for point in corners), 1),
    }


def load_areas(lat0: float, lon0: float, built: list[dict]) -> int:
    """Street and village names from 1.0, on the same kilometre frame as the metro."""
    raw = (ROOT / "client/src/areas.ts").read_text()
    labels = json.loads(raw[raw.index("= [") + 2: raw.rindex("]") + 1])
    corners = [enu(lat, lon) for lat in (22.5435, 22.5540) for lon in (113.9455, 113.9575)]
    min_x = min(point[0] for point in corners) - 80
    max_x = max(point[0] for point in corners) + 80
    min_z = min(point[1] for point in corners) - 80
    max_z = max(point[1] for point in corners) + 80
    added = 0
    for index, label in enumerate(labels):
        if label.get("c") != "sz":
            continue
        lat, lon = ll_from_km(float(label["kx"]), float(label["ky"]), lat0, lon0)
        x, z = enu(lat, lon)
        if min_x <= x <= max_x and min_z <= z <= max_z:
            continue
        name = label["n"]
        if any(
            math.hypot(place["x"] - x, place["z"] - z) < 400 and (
                place["name"] == name
                or (
                    min(len(place["name"]), len(name)) >= 4
                    and (place["name"] in name or name in place["name"])
                )
            )
            for place in built
        ):
            continue
        big = label.get("k") == "big"
        span = 80 if big else 40
        built.append({
            "id": f"area-{index}",
            "name": name,
            "kind": "area",
            "x": x,
            "z": z,
            "blurb": f"{name}。地名按真实位置标着。",
            "action": "逛这条街",
            "cost": 0,
            "mood": 8,
            "radius": 36 if big else 24,
            "height": 0,
            "span": span,
            "gig": "",
            "workPay": 0,
            "workEnergy": 0,
            "workName": "",
            "eat": 0,
            "shape": "",
        })
        added += 1
    return added


def compact_name(name: str) -> str:
    return re.sub(r"[\s·・.]", "", name)


def names_match(a: str, b: str) -> bool:
    left, right = compact_name(a), compact_name(b)
    if left == right:
        return True
    shorter = left if len(left) <= len(right) else right
    longer = right if shorter is left else left
    if shorter == "华强北" and shorter in longer:
        return True
    return len(shorter) >= 4 and shorter in longer


def blank_play(name: str) -> dict:
    fun = PLACE_FUN.get(name)
    return {
        "gig": "",
        "workPay": 0,
        "workEnergy": 0,
        "workName": "",
        "eat": 0,
        "shape": SHAPE.get(name, ""),
        "fun": fun,
    }


def main() -> None:
    to_ll, mini_fit = map_frame()
    summits = load_summits()
    summit_at = {peak["name"]: peak for peak in summits}
    places = load_places()
    locs = load_locs()
    used_locs = set()
    built = []

    def pack(pid, name, kind, x, z, blurb, action, cost, mood, radius, height, span, play):
        built.append({
            "id": pid, "name": name, "kind": kind, "x": x, "z": z, "blurb": blurb,
            "action": action, "cost": cost, "mood": mood, "radius": radius,
            "height": height, "span": span,
            "gig": play["gig"], "workPay": play["workPay"], "workEnergy": play["workEnergy"],
            "workName": play["workName"], "eat": play["eat"], "shape": play["shape"],
        })

    for place in places:
        height, span = KNOWN_HEIGHT.get(place["name"], KIND_MASS.get(place["kind"], (16, 24)))
        action, cost, mood, radius, note = KIND_COPY.get(place["kind"], ("到跟前看看", 0, 6, 10, ""))
        fun = PLACE_FUN.get(place["name"])
        if fun:
            action, cost, mood, note = fun
        blurb = f"{place['name']}。{place['addr']}" if place["addr"] else f"{place['name']}。{note}"
        play = blank_play(place["name"])
        for loc in locs:
            if loc["lat"] is None:
                continue
            dist = math.hypot(
                (loc["lat"] - place["lat"]) * M_PER_DEG,
                (loc["lon"] - place["lon"]) * M_PER_DEG * math.cos(math.radians(ORIGIN["lat"])),
            )
            same = names_match(loc["name"], place["name"])
            if dist < 800 and same:
                blurb = loc["desc"]
                if loc["action"]:
                    action = loc["action"]
                if loc["cost"] is not None:
                    cost = loc["cost"]
                if loc["mood"] is not None:
                    mood = loc["mood"]
                if loc["id"] in LOC_MASS:
                    height, span = LOC_MASS[loc["id"]]
                play = play_of(loc)
                if not play["shape"]:
                    play["shape"] = SHAPE.get(place["name"], "")
                used_locs.add(loc["id"])
                break
        x, z = enu(place["lat"], place["lon"])
        pack(place["id"], place["name"], place["kind"], x, z, blurb, action, cost, mood, radius, height, span, play)

    for loc in locs:
        if loc["id"] in used_locs:
            continue
        kind = "attraction" if loc["type"] == "food" else loc_kind(loc)
        height, span = LOC_MASS.get(loc["id"], KIND_MASS.get(kind, (20, 30)))
        action, cost, mood, radius, _note = KIND_COPY.get(kind, ("到跟前看看", 0, 6, 10, ""))
        if loc["type"] == "food" and not loc["action"]:
            action, cost, mood = "吃一顿", 28, 8
        if loc["action"]:
            action = loc["action"]
        if loc["cost"] is not None:
            cost = loc["cost"]
        if loc["mood"] is not None:
            mood = loc["mood"]
        summit = summit_at.get(loc["name"])
        if summit:
            lat, lon = summit["lat"], summit["lon"]
        elif loc["lat"] is None:
            lat, lon = to_ll(loc["mx"], loc["mz"])
        else:
            lat, lon = loc["lat"], loc["lon"]
        x, z = enu(lat, lon)
        # A loc that only has the miniature affine can sit a couple of kilometres
        # off the real OSM place. Hang its 1.0 actions on that place.
        if loc["lat"] is None and summit is None:
            near = None
            near_d = 3000.0
            for place in built:
                if not names_match(loc["name"], place["name"]):
                    continue
                dist = math.hypot(place["x"] - x, place["z"] - z)
                if dist < near_d:
                    near, near_d = place, dist
            if near is not None:
                near["blurb"] = loc["desc"]
                if action:
                    near["action"] = action
                if loc["cost"] is not None:
                    near["cost"] = cost
                if loc["mood"] is not None:
                    near["mood"] = mood
                if loc["id"] in LOC_MASS:
                    near["height"], near["span"] = LOC_MASS[loc["id"]]
                play = play_of(loc)
                if play["gig"]:
                    near["gig"] = play["gig"]
                if play["workPay"]:
                    near["workPay"] = play["workPay"]
                    near["workEnergy"] = play["workEnergy"]
                    near["workName"] = play["workName"]
                if play["eat"]:
                    near["eat"] = play["eat"]
                if play["shape"]:
                    near["shape"] = play["shape"]
                continue
        pack("loc-" + loc["id"], loc["name"], kind, x, z, loc["desc"], action, cost, mood, radius, height, span, play_of(loc))

    lat0, lon0 = real_km_origin()
    area_count = load_areas(lat0, lon0, built)
    arteries = load_arteries()
    box = slice_box()
    for road in arteries:
        mid = road["points"][len(road["points"]) // 2]
        x, z = mid
        if box["minX"] - 80 <= x <= box["maxX"] + 80 and box["minZ"] - 80 <= z <= box["maxZ"] + 80:
            continue
        if any(place["name"] == road["name"] and math.hypot(place["x"] - x, place["z"] - z) < 400 for place in built):
            continue
        built.append({
            "id": "road-" + road["name"],
            "name": road["name"],
            "kind": "road",
            "x": x,
            "z": z,
            "blurb": f"{road['name']}。主干道按真实走向铺着。",
            "action": "沿着路走一段",
            "cost": 0,
            "mood": 6,
            "radius": 28,
            "height": 0,
            "span": 24,
            "gig": "",
            "workPay": 0,
            "workEnergy": 0,
            "workName": "",
            "eat": 0,
            "shape": "",
        })
    stops, ribbons = load_metro()
    coast, islands = coastline()
    peaks = [{"name": peak["name"], "x": peak["x"], "z": peak["z"], "ele": peak["ele"]} for peak in summits]
    rivers, bridges, waters = load_hydro()
    bay = next((p for p in built if p["name"] == "深圳湾公园"), None)
    # One outlier peak past the municipal shore (石人山) must not pull the
    # overhead camera off the city and clip 内伶仃 off the left edge.
    pad = 6000
    shore_min_x = min(point[0] for point in coast) - pad
    shore_max_x = max(point[0] for point in coast) + pad
    shore_min_z = min(point[1] for point in coast) - pad
    shore_max_z = max(point[1] for point in coast) + pad

    def on_shore(x: float, z: float) -> bool:
        return shore_min_x <= x <= shore_max_x and shore_min_z <= z <= shore_max_z

    xs = [point[0] for point in coast] + [point[0] for ring in islands for point in ring]
    zs = [point[1] for point in coast] + [point[1] for ring in islands for point in ring]
    xs += [place["x"] for place in built if on_shore(place["x"], place["z"])]
    zs += [place["z"] for place in built if on_shore(place["x"], place["z"])]
    xs += [stop["x"] for stop in stops if on_shore(stop["x"], stop["z"])]
    zs += [stop["z"] for stop in stops if on_shore(stop["x"], stop["z"])]
    reach = max(max(abs(v) for v in xs), max(abs(v) for v in zs)) + 2000
    frame = {
        "minX": round(min(xs), 1), "maxX": round(max(xs), 1),
        "minZ": round(min(zs), 1), "maxZ": round(max(zs), 1),
    }
    ground_m = int(math.ceil(reach * 2 / 1000) * 1000)
    out = ROOT / "client/src/world2/data/shenzhenWide.ts"
    out.write_text(
        "// GENERATED by tools/world2/gen_shenzhen_wide.py — do not edit by hand.\n"
        "// Shenzhen places, metro, coastline and peaks in world2 ENU metres\n"
        "// (origin 22.54875 N, 113.9515 E, +x east, +z south).\n"
        "// Coastline, rivers, bridges and reservoirs are OSM lat/lon, not the 1.0 miniature warp.\n"
        "// Data (c) OpenStreetMap contributors, ODbL.\n\n"
        "export interface WidePlace {\n"
        "  id: string; name: string; kind: string; x: number; z: number;\n"
        "  blurb: string; action: string; cost: number; mood: number;\n"
        "  radius: number; height: number; span: number;\n"
        "  gig: string; workPay: number; workEnergy: number; workName: string;\n"
        "  eat: number; shape: string;\n"
        "}\n"
        "export interface MetroHop { name: string; x: number; z: number }\n"
        "export interface MetroStop { name: string; x: number; z: number; lines: string[]; next: MetroHop[] }\n"
        "export interface MetroRibbon { color: number; points: [number, number][] }\n"
        "export interface RiverLine { name: string; points: [number, number][] }\n"
        "export interface BridgeSpan { name: string; width: number; points: [number, number][] }\n"
        "export interface WaterRing { name: string; ring: [number, number][] }\n"
        "export interface PeakMark { name: string; x: number; z: number; ele: number }\n"
        "export interface Artery { name: string; width: number; points: [number, number][] }\n\n"
        f"export const SHENZHEN_PLACES = {json.dumps(built, ensure_ascii=False)} as WidePlace[];\n\n"
        f"export const METRO_STOPS = {json.dumps(stops, ensure_ascii=False)} as MetroStop[];\n\n"
        f"export const METRO_RIBBONS = {json.dumps(ribbons, ensure_ascii=False)} as MetroRibbon[];\n\n"
        f"export const COAST = {json.dumps(coast, ensure_ascii=False)} as [number, number][];\n\n"
        f"export const ISLANDS = {json.dumps(islands, ensure_ascii=False)} as [number, number][][];\n\n"
        f"export const RIVERS = {json.dumps(rivers, ensure_ascii=False)} as RiverLine[];\n\n"
        f"export const BRIDGES = {json.dumps(bridges, ensure_ascii=False)} as BridgeSpan[];\n\n"
        f"export const WATERS = {json.dumps(waters, ensure_ascii=False)} as WaterRing[];\n\n"
        f"export const PEAKS = {json.dumps(peaks, ensure_ascii=False)} as PeakMark[];\n\n"
        f"export const ARTERIES = {json.dumps(arteries, ensure_ascii=False)} as Artery[];\n\n"
        f"export const SLICE_BOX = {json.dumps(box)} as {{ minX: number; maxX: number; minZ: number; maxZ: number }};\n\n"
        f"export const SHENZHEN_BAY = {json.dumps({'x': bay['x'], 'z': bay['z']} if bay else {'x': -2000, 'z': 2500}, ensure_ascii=False)} as {{ x: number; z: number }};\n\n"
        f"export const CITY_FRAME = {json.dumps(frame)} as {{ minX: number; maxX: number; minZ: number; maxZ: number }};\n\n"
        f"export const CITY_GROUND_M = {ground_m};\n\n"
        "// 1.0 miniature (x east, z south) -> WGS84, least squares on metro stations.\n"
        "// Invert this to drop the world2 player onto that overhead map.\n"
        f"export const MINI_FIT = {json.dumps(mini_fit)} as {{ lat: [number, number, number]; lon: [number, number, number] }};\n",
        encoding="utf-8",
    )
    print(
        f"places {len(built)} areas {area_count} arteries {len(arteries)} stops {len(stops)} "
        f"coast {len(coast)} islands {len(islands)} rivers {len(rivers)} bridges {len(bridges)} waters {len(waters)} peaks {len(peaks)} ground {ground_m}"
    )
    bay = [span for span in bridges if span["name"] == "深圳湾公路大桥"]
    for span in bay:
        south = max(point[1] for point in span["points"])
        north = min(point[1] for point in span["points"])
        print(" bay bridge", span["points"][0], "south", round(south, 1), "north", round(north, 1), "w", span["width"])
    for name in ("京基100", "世界之窗", "腾讯滨海大厦", "科苑公园", "平安金融中心", "字节跳动 · 后海中心"):
        hit = next((p for p in built if p["name"] == name), None)
        print(name, None if not hit else (hit["x"], hit["z"], hit["shape"], hit["workPay"], hit["gig"][:8]))


if __name__ == "__main__":
    main()
