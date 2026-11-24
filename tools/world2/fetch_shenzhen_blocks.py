#!/usr/bin/env python3
"""Fill in Shenzhen towers the single Overpass call did not finish.

Tiles the city, keeps every way already salvaged, and rewrites
tools/buildings/sz-overpass.json as valid JSON. Then regenerates
client/src/world2/data/shenzhenBlocks.ts.

Data (c) OpenStreetMap contributors, ODbL.
"""

from __future__ import annotations

import json
import subprocess
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "tools/buildings/sz-overpass.json"
SOUTH, WEST, NORTH, EAST = 22.43, 113.75, 22.86, 114.63
MIRRORS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
)


# Boxes that returned a timeout on the last pass. Each is quartered before
# the first request; a quarter that still times out is quartered again.
FAILED = (
    (22.43, 114.08, 22.48375, 114.135),
    (22.48375, 113.97, 22.5375, 114.025),
    (22.48375, 114.135, 22.5375, 114.19),
    (22.5375, 113.97, 22.59125, 114.025),
    (22.5375, 114.08, 22.59125, 114.135),
    (22.59125, 114.025, 22.645, 114.08),
    (22.59125, 114.08, 22.645, 114.135),
    (22.59125, 114.135, 22.645, 114.19),
    (22.43, 114.26333, 22.50167, 114.33667),
    (22.50167, 114.26333, 22.57333, 114.33667),
    (22.7525, 114.41, 22.86, 114.52),
)


def split4(box: tuple[float, float, float, float]) -> list[tuple[float, float, float, float]]:
    south, west, north, east = box
    mid_lat = (south + north) / 2
    mid_lon = (west + east) / 2
    return [
        (round(south, 5), round(west, 5), round(mid_lat, 5), round(mid_lon, 5)),
        (round(south, 5), round(mid_lon, 5), round(mid_lat, 5), round(east, 5)),
        (round(mid_lat, 5), round(west, 5), round(north, 5), round(mid_lon, 5)),
        (round(mid_lat, 5), round(mid_lon, 5), round(north, 5), round(east, 5)),
    ]


def load_existing() -> dict[int, dict]:
    if not OUT.exists():
        return {}
    raw = OUT.read_text()
    try:
        elements = json.loads(raw).get("elements", [])
    except json.JSONDecodeError:
        from gen_shenzhen_blocks import salvage
        elements = salvage(raw)
    return {int(el["id"]): el for el in elements if el.get("id") is not None}


def query(south: float, west: float, north: float, east: float) -> list[dict]:
    statement = (
        f"[out:json][timeout:40];("
        f'way["building"]["building:levels"~"^([8-9]|[1-9][0-9])$"]({south},{west},{north},{east});'
        f'way["building"]["height"~"^([3-9][0-9]|[1-9][0-9][0-9]+)"]({south},{west},{north},{east});'
        f");out center tags;"
    )
    last_error = "no mirror"
    for mirror in MIRRORS:
        try:
            raw = subprocess.check_output(
                ["curl", "-sS", "-m", "48", "-A", "shenhui-life-sim/world2", "--data-urlencode", f"data={statement}", mirror],
                text=True,
            )
            return json.loads(raw).get("elements", [])
        except (subprocess.CalledProcessError, json.JSONDecodeError) as error:
            last_error = str(error)
            time.sleep(3)
    raise RuntimeError(last_error)


def save(elements: dict[int, dict]) -> None:
    OUT.write_text(json.dumps({"elements": list(elements.values())}, ensure_ascii=False))


def main() -> None:
    import sys
    sys.path.insert(0, str(ROOT / "tools/world2"))
    elements = load_existing()
    print("kept", len(elements), flush=True)
    queue = [piece for box in FAILED for piece in split4(box)]
    done = 0
    gave_up = 0
    while queue:
        box = queue.pop(0)
        south, west, north, east = box
        try:
            found = query(south, west, north, east)
        except Exception as error:  # noqa: BLE001 — split and keep going
            span = max(north - south, east - west)
            if span > 0.012:
                queue.extend(split4(box))
                print("split", box, "left", len(queue), flush=True)
            else:
                gave_up += 1
                print("gave up", box, error, flush=True)
            time.sleep(4)
            continue
        for element in found:
            if element.get("id") is not None:
                elements[int(element["id"])] = element
        save(elements)
        done += 1
        print("ok", done, "added", len(found), "total", len(elements), "left", len(queue), flush=True)
        time.sleep(3)
    print("finished", "ok", done, "gave_up", gave_up, "total", len(elements), flush=True)
    subprocess.check_call(["python3", str(ROOT / "tools/world2/gen_shenzhen_blocks.py")])


if __name__ == "__main__":
    main()
