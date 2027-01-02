"""Keep only source-confirmed underground parking access on a two-way service stub.
Usage: python3 scripts/audit_parking_access.py /path/to/guangdong-261202.osm.pbf
"""
import gzip
import json
import math
from pathlib import Path
import sys
import osmium


def collect(tags):
    entries = {}
    for tile in sorted(Path("client/public/world2/cities/full/tiles").glob("*.json.gz")):
        raw = gzip.open(tile).read()
        if b"parking_entrance" not in raw:
            continue
        city = json.loads(raw)
        for u in city.get("underground", []):
            if u["kind"] != "parking_entrance" or not u.get("position"):
                continue
            k = u["id"]
            t = tags.get(k, {})
            if (t.get("parking") != "underground" or t.get("access") in ("private","no","residents","permit")
                    or t.get("entrance") in ("no","exit","emergency") or t.get("exit")=="no"
                    or any(w in (u.get("name") or "").lower() for w in ("出口","入口專用","exit only","entrance only"))):
                continue
            p = u["position"]
            roads = [r for r in city["roads"] if any(math.dist(p,pt)<.1 for pt in r["points"])]
            if len(roads)!=1:
                continue
            r = roads[0]
            if r["kind"] != "service" or r.get("oneway") or r.get("layer") or r.get("bridge"):
                continue
            pts = r["points"]
            if math.dist(p,pts[-1])<.1:
                pts = pts[::-1]
            if len(pts)<2 or math.dist(p,pts[0])>.1 or math.dist(p,pts[1])<1:
                continue
            # Local +Z points out of the driveway toward the last mapped approach.
            q = pts[1]
            entries[str(u["osmId"])] = [r["osmId"],round(math.atan2(q[0]-p[0],q[1]-p[1]),6)]
    dst = Path("client/src/world2/data/parkingApproaches.json")
    dst.write_text(json.dumps(entries,sort_keys=True,indent=1)+"\n")
    print(len(entries),"underground parking approaches")


if __name__ == "__main__":
    nodes = osmium.FileProcessor(sys.argv[1]).with_filter(osmium.filter.EntityFilter(osmium.osm.NODE))
    nodes = nodes.with_filter(osmium.filter.TagFilter(("amenity","parking_entrance")))
    collect({"ug"+str(n.id):dict(n.tags) for n in nodes})
