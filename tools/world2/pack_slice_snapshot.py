#!/usr/bin/env python3
"""Compress the checked-in Nanshan OSM snapshot for runtime streaming."""

from __future__ import annotations

import gzip
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "client/src/world2/data/slice-city.json"
DESTINATION = ROOT / "client/public/world2/cities/sz-nanshan.json.gz"


def main() -> None:
    payload = SOURCE.read_bytes()
    DESTINATION.parent.mkdir(parents=True, exist_ok=True)
    DESTINATION.write_bytes(gzip.compress(payload, compresslevel=9, mtime=0))
    print(f"Packed {SOURCE.relative_to(ROOT)} ({len(payload):,} bytes) -> "
          f"{DESTINATION.relative_to(ROOT)} ({DESTINATION.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
