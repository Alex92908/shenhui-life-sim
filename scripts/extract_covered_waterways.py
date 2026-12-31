"""Restore missing OSM tunnel tags for the legacy city tiles. Pass the source .osm.pbf."""
import json
from pathlib import Path
import sys
import osmium

ways = osmium.FileProcessor(sys.argv[1], osmium.osm.WAY).with_filter(
    osmium.filter.KeyFilter("waterway"))
ids = sorted(w.id for w in ways if w.tags["waterway"] in
             {"river", "stream", "canal", "tidal_channel", "drain", "ditch"}
             and w.tags.get("tunnel") in {"yes", "culvert", "flooded", "building_passage"})
print(len(ids))
out = Path(__file__).resolve().parents[1] / "client/src/world2/data/coveredWaterways.json"
out.write_text(json.dumps(ids) + "\n")
