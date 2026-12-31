"""Read the JSON output of check_gba_meshes.mjs on stdin, classify by bake rule."""
import gzip
import json
import sys
from collections import Counter
from pathlib import Path

from bake_gba_pro_blocks import TILES_DIR, exclusion_reason


def classify(report):
    for region, row in report.items():
        for tile, ids in row["gaps"]:
            with gzip.open(Path(TILES_DIR) / (tile + ".json.gz")) as source:
                buildings = {b["id"]: b for b in json.load(source)["buildings"]}
            for key in ids:
                b = buildings[key]
                yield dict(region=region, tile=tile, id=key, name=b.get("name"),
                           reason=exclusion_reason(b) or "unresolved")


if __name__ == "__main__":
    records = list(classify(json.load(sys.stdin)))
    json.dump(dict(counts=Counter(r["reason"] for r in records), records=records),
              sys.stdout, ensure_ascii=False, indent=2)
