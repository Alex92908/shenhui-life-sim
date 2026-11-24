#!/usr/bin/env python3
"""1.0 map pins, place names and rail lines for Huizhou and Hong Kong.

The kilometre frames are the ones already on the 1.0 map:
Huizhou is east/south of 惠州西湖, Hong Kong is east/south of 尖沙咀.
Both are converted onto the Shenzhen ENU origin. Miniature x/z are ignored.
Writes client/src/world2/data/cityPins.ts.

Data (c) OpenStreetMap contributors, ODbL.
"""

from __future__ import annotations

import json
import math
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ORIGIN = {"lat": 22.54875, "lon": 113.9515}
M = 111320.0
COS = math.cos(math.radians(ORIGIN["lat"]))
SLICE = (-640.9, 640.9, -608.4, 608.4)

# kind -> height, span, shape, action, cost, mood
KIND = {
    "park": (0, 48, "", "逛公园", 0, 14),
    "beach": (0, 50, "", "去海边", 30, 24),
    "nature": (0, 40, "", "走走看看", 0, 18),
    "peak": (0, 60, "", "登上去看看", 0, 22),
    "mall": (24, 40, "campus", "进去逛逛", 0, 8),
    "hospital": (28, 36, "civic", "在医院看看", 0, 4),
    "university": (22, 48, "campus", "进去坐一会", 0, 8),
    "library": (18, 28, "civic", "进去坐一会", 0, 8),
    "museum": (16, 28, "civic", "看一场展览", 0, 14),
    "historic": (12, 22, "", "慢慢逛一圈", 0, 16),
    "attraction": (12, 20, "", "慢慢逛一圈", 0, 16),
    "theatre": (16, 30, "bar", "看看场馆", 0, 10),
    "stadium": (16, 40, "bar", "看看场馆", 0, 8),
    "themepark": (16, 48, "campus", "进去逛逛", 0, 12),
    "police": (14, 18, "civic", "看看", 0, 2),
    "pharmacy": (10, 16, "bar", "看看", 0, 2),
    "info": (8, 14, "", "看看", 0, 4),
}

FRAMES = {
    "hz": (23.0870, 114.3970),
    "hk": (22.2935, 114.1700),
}


def enu_of(lat: float, lon: float) -> tuple[float, float]:
    x = (lon - ORIGIN["lon"]) * M * COS
    z = (ORIGIN["lat"] - lat) * M
    return (round(x, 1), round(z, 1))


def km_to_ll(east: float, south: float, lat0: float, lon0: float) -> tuple[float, float]:
    scale = 111.32 * math.cos(math.radians(lat0))
    return (lat0 - south / 110.57, lon0 + east / scale)


def in_slice(x: float, z: float) -> bool:
    return SLICE[0] <= x <= SLICE[1] and SLICE[2] <= z <= SLICE[3]


def load_existing(path: Path, marker: str) -> list[dict]:
    text = path.read_text()
    i = text.index(marker)
    i = text.index("= [", i) + 2
    return json.JSONDecoder().raw_decode(text[i:])[0]


def parse_pins(path: Path) -> list[tuple[str, str, str, float, float]]:
    text = path.read_text()
    rows = []
    for pid, name, kind, kx, ky in re.findall(
        r'P\("([^"]+)","([^"]+)","(\w+)",[^,]+,[^,]+,(-?[\d.]+),(-?[\d.]+)',
        text,
    ):
        rows.append((pid, name, kind, float(kx), float(ky)))
    return rows


def parse_km(path: Path, marker: str) -> dict[str, tuple[float, float]]:
    text = path.read_text()
    i = text.index(marker)
    j = text.index("};", i)
    body = text[i:j]
    return {
        name: (float(east), float(south))
        for name, east, south in re.findall(r'"([^"]+)":\s*\[(-?[\d.]+),\s*(-?[\d.]+)\]', body)
    }


def near(existing: list[dict], x: float, z: float, name: str, dist: float) -> bool:
    for place in existing:
        if math.hypot(place["x"] - x, place["z"] - z) > dist:
            continue
        if place["name"] == name:
            return True
        if dist >= 80 and math.hypot(place["x"] - x, place["z"] - z) < 45:
            return True
        short = min(len(place["name"]), len(name))
        if short >= 4 and (place["name"] in name or name in place["name"]):
            return True
    return False


def place_row(pid: str, name: str, kind: str, x: float, z: float) -> dict:
    height, span, shape, action, cost, mood = KIND.get(kind, (12, 20, "", "慢慢逛一圈", 0, 12))
    return {
        "id": pid,
        "name": name,
        "kind": kind if kind in KIND else "attraction",
        "x": x,
        "z": z,
        "blurb": name,
        "action": action,
        "cost": cost,
        "mood": mood,
        "radius": 28 if kind in ("park", "beach", "nature", "peak", "area") else 16,
        "height": height,
        "span": span,
        "gig": "",
        "workPay": 0,
        "workEnergy": 0,
        "workName": "",
        "eat": 0,
        "shape": shape,
    }


def area_row(index: int, city: str, name: str, big: bool, x: float, z: float) -> dict:
    return place_row(f"area-{city}-{index}", name, "area", x, z) | {
        "kind": "area",
        "action": "看看这一带",
        "cost": 0,
        "mood": 6,
        "radius": 40 if big else 24,
        "height": 0,
        "span": 70 if big else 36,
        "shape": "",
        "blurb": name,
    }


def rails(data: str, km: dict[str, dict[str, tuple[float, float]]]) -> list[dict]:
    lines = []
    for line in data.splitlines():
        if "stations:" not in line or 'city: "' not in line:
            continue
        city = re.search(r'city: "(hz|hk)"', line)
        if not city:
            continue
        name = re.search(r'name: "([^"]+)"', line)
        color = re.search(r"color: (0x[0-9a-fA-F]+)", line)
        if not name or not color:
            continue
        points = []
        frame = km[city.group(1)]
        for station in re.findall(r'S\("([^"]+)"', line):
            pair = frame.get(station)
            if not pair:
                continue
            lat, lon = km_to_ll(pair[0], pair[1], *FRAMES[city.group(1)])
            points.append(list(enu_of(lat, lon)))
        if len(points) >= 2:
            lines.append({"name": name.group(1), "color": int(color.group(1), 16), "points": points})
    return lines


def main() -> None:
    hz_have = load_existing(ROOT / "client/src/world2/data/huizhouWide.ts", "HUIZHOU_PLACES")
    hk_have = load_existing(ROOT / "client/src/world2/data/hongkongWide.ts", "HONGKONG_PLACES")
    pins = {"hz": [], "hk": []}
    for city, path, have in (
        ("hz", ROOT / "client/src/places-hz.ts", hz_have),
        ("hk", ROOT / "client/src/places-hk.ts", hk_have),
    ):
        lat0, lon0 = FRAMES[city]
        for pid, name, kind, kx, ky in parse_pins(path):
            lat, lon = km_to_ll(kx, ky, lat0, lon0)
            x, z = enu_of(lat, lon)
            if in_slice(x, z) or near(have, x, z, name, 80):
                continue
            pins[city].append(place_row(pid, name, kind, x, z))
            have.append(pins[city][-1])

    areas = {"hz": [], "hk": []}
    raw = (ROOT / "client/src/areas.ts").read_text()
    labels = json.loads(raw[raw.index("= [") + 2 : raw.rindex("]") + 1])
    for index, label in enumerate(labels):
        city = label.get("c")
        if city not in FRAMES:
            continue
        lat, lon = km_to_ll(float(label["kx"]), float(label["ky"]), *FRAMES[city])
        x, z = enu_of(lat, lon)
        have = hz_have if city == "hz" else hk_have
        if in_slice(x, z) or near(have, x, z, label["n"], 400):
            continue
        row = area_row(index, city, label["n"], label.get("k") == "big", x, z)
        areas[city].append(row)
        have.append(row)

    data = (ROOT / "client/src/data.ts").read_text()
    km = {
        "hz": parse_km(ROOT / "client/src/places-hz.ts", "HZ_REAL_KM"),
        "hk": parse_km(ROOT / "client/src/places-hk.ts", "HK_REAL_KM"),
    }
    # Game locations that are also stations (西湖, 中环) live in LOC_KM.
    km["hz"].update(parse_km(ROOT / "client/src/places-hz.ts", "HZ_LOC_KM"))
    # Station names, not loc ids, are the rail keys. LOC_KM is keyed by loc id,
    # so only copy entries whose key is already a station-style name.
    for name, pair in parse_km(ROOT / "client/src/places-hk.ts", "HK_LOC_KM").items():
        if name in km["hk"]:
            continue
    lines = rails(data, km)

    out = ROOT / "client/src/world2/data/cityPins.ts"
    out.write_text(
        "// GENERATED by tools/world2/gen_city_pins.py — do not edit.\n"
        "// 1.0 Huizhou and Hong Kong map pins, place names and rail lines,\n"
        "// on the Shenzhen ENU frame. Miniature map x/z are not used.\n"
        "// Data © OpenStreetMap contributors, ODbL.\n"
        'import type { WidePlace } from "./shenzhenWide";\n\n'
        f"export const HUIZHOU_PINS: WidePlace[] = {json.dumps(pins['hz'], ensure_ascii=False)};\n\n"
        f"export const HONGKONG_PINS: WidePlace[] = {json.dumps(pins['hk'], ensure_ascii=False)};\n\n"
        f"export const HUIZHOU_AREAS: WidePlace[] = {json.dumps(areas['hz'], ensure_ascii=False)};\n\n"
        f"export const HONGKONG_AREAS: WidePlace[] = {json.dumps(areas['hk'], ensure_ascii=False)};\n\n"
        f"export const CITY_RAILS: {{ name: string; color: number; points: [number, number][] }}[] = {json.dumps(lines, ensure_ascii=False)};\n"
    )
    print(
        "hz pins", len(pins["hz"]),
        "hk pins", len(pins["hk"]),
        "hz areas", len(areas["hz"]),
        "hk areas", len(areas["hk"]),
        "rails", len(lines),
        "bytes", out.stat().st_size,
    )


if __name__ == "__main__":
    main()
