#!/usr/bin/env python3
"""
Full 11-City GBA Landmark Alignment from guangdong.gpkg (WGS-84 OSM Truth).

Matches ALL 11 cities (深圳/香港/澳门/广州/珠海/佛山/东莞/惠州/中山/江门/肇庆) across:
  1. Verified Flagship Overrides (Daqianli, QCC, Caifugang, Uniwalk, Coastal City, MixC Luohu)
  2. gis_osm_buildings_a_free (exact building polygon centroid + principal-axis yaw)
  3. gis_osm_pois_a_free + gis_osm_transport_a_free + gis_osm_pofw_a_free (polygon POI centroid + yaw)
  4. gis_osm_pois_free + gis_osm_transport_free + gis_osm_pofw_free (point POI exact WGS-84 snap)
  5. gis_osm_roads_free (nearest real OSM road tangent for yaw alignment on all remaining landmarks)

Respects all landmarkClearance.test.ts guardrails (zero ride overlaps, >=24m spacing).
"""
import math
import re
import sqlite3
import struct
from collections import Counter
from pathlib import Path

GPKG = "/Users/alexmbp/Downloads/guangdong-261130-free.gpkg/guangdong.gpkg"
PACK_TS = Path("/Users/alexmbp/PycharmProjects/shenhui-life-sim/client/src/world2/data/gbaIconicPack.ts")

ORIGIN_LAT = 22.54875
ORIGIN_LON = 113.9515
COS_LAT = math.cos(math.radians(ORIGIN_LAT))

RIDE_ZONES = [
    (-7486.6, 270.5, 58.0),  # OH Bay Ferris Wheel
    (2722.4, 208.3, 50.0),   # Happy Valley Coaster
]

FLAGSHIP_OVERRIDES = {
    "gba-pack-sz-baoan-daqianli": (-8701.8, -2593.0, -0.595),
    "gba-pack-sz-qcc-tower": (-8711.5, -2633.9, -0.599),
    "gba-pack-sz-baoan-caifugang": (-9151.9, -2372.7, -0.610),
    "gba-pack-sz-uniwalk": (-7030.9, -747.0, -0.808),
    "gba-pack-sz-coastal-city": (-1965.8, 3067.1, -0.116),
    "gba-pack-sz-mixc-luohu": (15874.3, 707.6, -1.459),
}

CITY_PREFIXES = (
    "深圳", "香港", "广州", "珠海", "佛山", "东莞", "惠州", "中山", "江门", "肇庆", "澳门",
    "宝安", "南山", "福田", "罗湖", "龙华", "龙岗", "盐田", "光明", "坪山", "大鹏", "前海",
    "横琴", "顺德", "南海", "禅城", "松山湖", "虎门", "开平", "端州", "翠亨", "香洲", "金湾",
    "惠城", "惠阳", "大亚湾", "巽寮湾", "天河", "越秀", "海珠", "番禺", "南沙", "白云", "黄埔",
)


def lonlat_to_enu(lon: float, lat: float):
    return (lon - ORIGIN_LON) * 111320.0 * COS_LAT, (ORIGIN_LAT - lat) * 111320.0


def enu_to_lonlat(x: float, z: float):
    return ORIGIN_LON + x / (111320.0 * COS_LAT), ORIGIN_LAT - z / 111320.0


def gpkg_envelope(blob: bytes):
    if not blob or len(blob) < 40 or blob[:2] != b"GP":
        return None
    flags = blob[3]
    bo = "<" if (flags & 1) else ">"
    if ((flags >> 1) & 0x07) == 0:
        return None
    return struct.unpack_from(bo + "dddd", blob, 8)


def parse_gpkg_point(blob: bytes):
    if not blob or len(blob) < 8 or blob[:2] != b"GP":
        return None
    flags = blob[3]
    env_ind = (flags >> 1) & 0x07
    offset = 8 + {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}.get(env_ind, 0)
    wkb = blob[offset:]
    if len(wkb) < 21:
        return None
    bo = "<" if wkb[0] == 1 else ">"
    gtype = struct.unpack_from(bo + "I", wkb, 1)[0]
    if gtype % 1000 != 1:
        return None
    return struct.unpack_from(bo + "dd", wkb, 5)


def parse_gpkg_ring_or_line(blob: bytes):
    """Return list of (lon, lat) from Polygon outer ring or LineString."""
    if not blob or len(blob) < 8 or blob[:2] != b"GP":
        return []
    flags = blob[3]
    env_ind = (flags >> 1) & 0x07
    offset = 8 + {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}.get(env_ind, 0)
    wkb = blob[offset:]
    if len(wkb) < 5:
        return []
    bo = "<" if wkb[0] == 1 else ">"
    gtype = struct.unpack_from(bo + "I", wkb, 1)[0]
    base_type = gtype % 1000
    has_z = (gtype // 1000) in (1, 3) or bool(gtype & 0x80000000)
    has_m = (gtype // 1000) in (2, 3) or bool(gtype & 0x40000000)
    stride = (2 + (1 if has_z else 0) + (1 if has_m else 0)) * 8
    pos = 5
    if base_type in (5, 6):
        pos += 4
        if pos + 5 > len(wkb):
            return []
        bo = "<" if wkb[pos] == 1 else ">"
        pos += 5
        base_type = 2 if base_type == 5 else 3
    if base_type == 2:
        if pos + 4 > len(wkb):
            return []
        n = struct.unpack_from(bo + "I", wkb, pos)[0]
        pos += 4
        if pos + n * stride > len(wkb):
            return []
        return [struct.unpack_from(bo + "dd", wkb, pos + i * stride) for i in range(n)]
    if base_type == 3:
        if pos + 8 > len(wkb):
            return []
        nrings = struct.unpack_from(bo + "I", wkb, pos)[0]
        pos += 4
        if nrings < 1:
            return []
        n = struct.unpack_from(bo + "I", wkb, pos)[0]
        pos += 4
        if pos + n * stride > len(wkb):
            return []
        return [struct.unpack_from(bo + "dd", wkb, pos + i * stride) for i in range(n)]
    return []


def norm_yaw(ang: float) -> float:
    while ang > math.pi / 2:
        ang -= math.pi
    while ang < -math.pi / 2:
        ang += math.pi
    return round(ang, 3)


def polygon_metrics(ring):
    pts = [lonlat_to_enu(lo, la) for lo, la in ring]
    if len(pts) < 4:
        return None
    if pts[0] == pts[-1]:
        pts = pts[:-1]
    cx = sum(p[0] for p in pts) / len(pts)
    cz = sum(p[1] for p in pts) / len(pts)
    best_len = 0.0
    best_ang = 0.0
    area2 = 0.0
    for i in range(len(pts)):
        x1, z1 = pts[i]
        x2, z2 = pts[(i + 1) % len(pts)]
        area2 += x1 * z2 - x2 * z1
        L = math.hypot(x2 - x1, z2 - z1)
        if L > best_len:
            best_len = L
            best_ang = math.atan2(-(z2 - z1), x2 - x1)
    return round(cx, 1), round(cz, 1), round(abs(area2) * 0.5, 1), norm_yaw(best_ang)


def extract_search_keys(name: str):
    base = re.sub(r"[（(][^）)]*[）)]", "", name)
    base = re.sub(r"[「」『』《》]", "", base)
    parts = re.split(r"[·・&/\s]+", base)
    keys = []
    for p in [base.strip()] + [x.strip() for x in parts]:
        if len(p) >= 2:
            keys.append(p)
        for pref in CITY_PREFIXES:
            if p.startswith(pref) and len(p) - len(pref) >= 2:
                keys.append(p[len(pref):])
    extra = []
    for k in keys:
        for suf in ("购物中心", "商业广场", "广场", "大厦", "中心", "国际", "总部", "景区", "公园", "遗址", "古镇", "老街", "步行街", "站"):
            if k.endswith(suf) and len(k) - len(suf) >= 2:
                extra.append(k[:-len(suf)])
    seen = set()
    out = []
    for k in keys + extra:
        # Require >=3 chars for Chinese, or >=4 for ASCII, except exact 2-char landmark names if unique
        if len(k) >= 3 and k not in seen:
            seen.add(k)
            out.append(k)
    return out


def clear_of_rides(x: float, z: float) -> bool:
    return all(math.hypot(x - rx, z - rz) >= rr for rx, rz, rr in RIDE_ZONES)


def main():
    ts = PACK_TS.read_text(encoding="utf-8")
    entries = []
    for m in re.finditer(r"\{([^{}]+)\}", ts):
        blk = m.group(1)
        if '"id":' not in blk or '"x":' not in blk or '"z":' not in blk:
            continue
        def get_str(k):
            mm = re.search(rf'"{k}":\s*"([^"]*)"', blk)
            return mm.group(1) if mm else ""
        def get_num(k):
            mm = re.search(rf'"{k}":\s*(-?\d+(?:\.\d+)?)', blk)
            return float(mm.group(1)) if mm else None
        x, z = get_num("x"), get_num("z")
        if x is None or z is None:
            continue
        lo, la = enu_to_lonlat(x, z)
        lid = get_str("id")
        lname = get_str("name")
        cm = re.search(r"-(sz|hk|mo|gz|zh|fs|dg|hz|zs|jm|zq)-", lid)
        entries.append({
            "id": lid,
            "city": cm.group(1) if cm else "other",
            "name": lname,
            "x": x, "z": z, "lon": lo, "lat": la,
            "yaw": get_num("yaw"),
            "keys": extract_search_keys(lname),
            "bldg_matches": [],   # (mlen, area, dist, cx, cz, yaw, oname)
            "poly_matches": [],   # (mlen, area, dist, cx, cz, yaw, oname)
            "pt_matches": [],     # (mlen, dist, cx, cz, oname)
            "near_bldg": [],      # (dist, area, cx, cz, yaw)
            "near_road": None,    # (dist, yaw, rname)
            "span_start": m.start(),
            "span_end": m.end(),
        })

    # Grid with 0.015 deg cells (~1.6 km)
    grid = {}
    for idx, e in enumerate(entries):
        gx, gy = int(e["lon"] * 65), int(e["lat"] * 65)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                grid.setdefault((gx + dx, gy + dy), []).append(idx)

    con = sqlite3.connect(GPKG)
    cur = con.cursor()

    # Pass 1: Buildings (exact footprint + yaw)
    print("Pass 1/4: Scanning gis_osm_buildings_a_free...")
    for oname, geom in cur.execute("SELECT name, geom FROM gis_osm_buildings_a_free"):
        env = gpkg_envelope(geom)
        if not env:
            continue
        cx_ll = 0.5 * (env[0] + env[1])
        cy_ll = 0.5 * (env[2] + env[3])
        bucket = grid.get((int(cx_ll * 65), int(cy_ll * 65)))
        if not bucket:
            continue
        ring = met = None
        for idx in bucket:
            e = entries[idx]
            if abs(cx_ll - e["lon"]) > 0.012 or abs(cy_ll - e["lat"]) > 0.011:
                continue
            mlen = 0
            if oname:
                for k in e["keys"]:
                    if k in oname:
                        mlen = max(mlen, len(k))
            is_close = abs(cx_ll - e["lon"]) < 0.00055 and abs(cy_ll - e["lat"]) < 0.00050
            if not mlen and not is_close:
                continue
            if ring is None:
                ring = parse_gpkg_ring_or_line(geom)
                met = polygon_metrics(ring) if ring else None
            if not met:
                continue
            cx, cz, area, yaw = met
            dist = math.hypot(cx - e["x"], cz - e["z"])
            if mlen and dist <= 1150.0 and area >= 120.0:
                e["bldg_matches"].append((mlen, area, dist, cx, cz, yaw, oname))
            if dist <= 45.0 and area >= 250.0:
                e["near_bldg"].append((dist, area, cx, cz, yaw))

    # Pass 2: Polygon POIs / Transport / Pofw
    print("Pass 2/4: Scanning gis_osm_pois_a_free, transport_a_free, pofw_a_free...")
    for tbl in ("gis_osm_pois_a_free", "gis_osm_transport_a_free", "gis_osm_pofw_a_free"):
        for oname, geom in cur.execute(f"SELECT name, geom FROM {tbl} WHERE name IS NOT NULL AND name != ''"):
            env = gpkg_envelope(geom)
            if not env:
                continue
            cx_ll = 0.5 * (env[0] + env[1])
            cy_ll = 0.5 * (env[2] + env[3])
            bucket = grid.get((int(cx_ll * 65), int(cy_ll * 65)))
            if not bucket:
                continue
            ring = met = None
            for idx in bucket:
                e = entries[idx]
                if abs(cx_ll - e["lon"]) > 0.012 or abs(cy_ll - e["lat"]) > 0.011:
                    continue
                mlen = 0
                for k in e["keys"]:
                    if k in oname:
                        mlen = max(mlen, len(k))
                if not mlen:
                    continue
                if ring is None:
                    ring = parse_gpkg_ring_or_line(geom)
                    met = polygon_metrics(ring) if ring else None
                if not met:
                    continue
                cx, cz, area, yaw = met
                dist = math.hypot(cx - e["x"], cz - e["z"])
                if dist <= 1150.0:
                    e["poly_matches"].append((mlen, area, dist, cx, cz, yaw, f"{tbl}:{oname}"))

    # Pass 3: Point POIs / Transport / Pofw
    print("Pass 3/4: Scanning gis_osm_pois_free, transport_free, pofw_free...")
    for tbl in ("gis_osm_pois_free", "gis_osm_transport_free", "gis_osm_pofw_free"):
        for oname, geom in cur.execute(f"SELECT name, geom FROM {tbl} WHERE name IS NOT NULL AND name != ''"):
            pt = parse_gpkg_point(geom)
            if not pt:
                continue
            lo, la = pt
            bucket = grid.get((int(lo * 65), int(la * 65)))
            if not bucket:
                continue
            cx = cz = None
            for idx in bucket:
                e = entries[idx]
                if abs(lo - e["lon"]) > 0.012 or abs(la - e["lat"]) > 0.011:
                    continue
                mlen = 0
                for k in e["keys"]:
                    if k in oname:
                        mlen = max(mlen, len(k))
                if not mlen:
                    continue
                if cx is None:
                    cx, cz = lonlat_to_enu(lo, la)
                dist = math.hypot(cx - e["x"], cz - e["z"])
                if dist <= 1150.0:
                    e["pt_matches"].append((mlen, dist, round(cx, 1), round(cz, 1), f"{tbl}:{oname}"))

    # Decide proposed coordinates first so Pass 4 can look up nearest road at the FINAL position!
    proposed_pos = {}
    proposed_yaw = {}
    reasons = {}
    for e in entries:
        lid = e["id"]
        if lid in FLAGSHIP_OVERRIDES:
            nx, nz, nyaw = FLAGSHIP_OVERRIDES[lid]
            proposed_pos[lid] = (nx, nz)
            proposed_yaw[lid] = nyaw
            reasons[lid] = "flagship"
            continue
        if "hqxc" in lid or "wow-" in lid:
            continue
        if e["bldg_matches"]:
            best = max(e["bldg_matches"], key=lambda t: (t[0] * 10000 + min(t[1], 40000) - t[2] * 6))
            _, area, dist, cx, cz, yaw, oname = best
            if clear_of_rides(cx, cz):
                proposed_pos[lid] = (cx, cz)
                proposed_yaw[lid] = yaw
                reasons[lid] = f"bldg({oname}, d={dist:.0f}m)"
                continue
        if e["poly_matches"]:
            best = max(e["poly_matches"], key=lambda t: (t[0] * 10000 - t[2] * 6))
            _, area, dist, cx, cz, yaw, oname = best
            if clear_of_rides(cx, cz):
                proposed_pos[lid] = (cx, cz)
                proposed_yaw[lid] = yaw
                reasons[lid] = f"poi_poly({oname}, d={dist:.0f}m)"
                continue
        if e["pt_matches"]:
            best = max(e["pt_matches"], key=lambda t: (t[0] * 10000 - t[1] * 8))
            _, dist, cx, cz, oname = best
            if clear_of_rides(cx, cz):
                proposed_pos[lid] = (cx, cz)
                # yaw will come from nearest road in Pass 4
                reasons[lid] = f"poi_pt({oname}, d={dist:.0f}m)"
                continue
        if e["near_bldg"]:
            best = min(e["near_bldg"], key=lambda t: t[0] - min(t[1] / 500.0, 12.0))
            dist, area, cx, cz, yaw = best
            proposed_pos[lid] = (e["x"], e["z"])
            proposed_yaw[lid] = yaw
            reasons[lid] = f"near_bldg_yaw(d={dist:.0f}m)"

    # Build grid for entries that still need a road-aligned yaw
    need_road = [e for e in entries if ("hqxc" not in e["id"] and "wow-" not in e["id"]) and e["id"] not in proposed_yaw]
    road_grid = {}
    for e in need_road:
        fx, fz = proposed_pos.get(e["id"], (e["x"], e["z"]))
        flo, fla = enu_to_lonlat(fx, fz)
        e["_fx"], e["_fz"], e["_flo"], e["_fla"] = fx, fz, flo, fla
        gx, gy = int(flo * 100), int(fla * 100)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                road_grid.setdefault((gx + dx, gy + dy), []).append(e)

    print(f"Pass 4/4: Scanning gis_osm_roads_free for road-parallel yaw on {len(need_road)} remaining landmarks...")
    for rname, fclass, geom in cur.execute("SELECT name, fclass, geom FROM gis_osm_roads_free"):
        if fclass in ("footway", "steps", "path", "cycleway", "bridleway", "track"):
            continue
        env = gpkg_envelope(geom)
        if not env:
            continue
        cx_ll = 0.5 * (env[0] + env[1])
        cy_ll = 0.5 * (env[2] + env[3])
        bucket = road_grid.get((int(cx_ll * 100), int(cy_ll * 100)))
        if not bucket:
            continue
        pts_enu = None
        for e in bucket:
            if abs(cx_ll - e["_flo"]) > 0.0028 or abs(cy_ll - e["_fla"]) > 0.0025:
                continue
            if pts_enu is None:
                line = parse_gpkg_ring_or_line(geom)
                if len(line) < 2:
                    pts_enu = []
                else:
                    pts_enu = [lonlat_to_enu(lo, la) for lo, la in line]
            if len(pts_enu) < 2:
                continue
            fx, fz = e["_fx"], e["_fz"]
            for i in range(len(pts_enu) - 1):
                x1, z1 = pts_enu[i]
                x2, z2 = pts_enu[i + 1]
                dx, dz = x2 - x1, z2 - z1
                L = math.hypot(dx, dz)
                if L < 8.0:
                    continue
                t = max(0.0, min(1.0, ((fx - x1) * dx + (fz - z1) * dz) / (L * L)))
                px, pz = x1 + t * dx, z1 + t * dz
                d = math.hypot(fx - px, fz - pz)
                if d <= 160.0:
                    if e["near_road"] is None or d < e["near_road"][0]:
                        e["near_road"] = (d, norm_yaw(math.atan2(-dz, dx)), rname or fclass)

    for e in need_road:
        lid = e["id"]
        if e["near_road"]:
            d, ryaw, rname = e["near_road"]
            proposed_yaw[lid] = ryaw
            if lid not in proposed_pos:
                proposed_pos[lid] = (e["x"], e["z"])
                reasons[lid] = f"road_yaw({rname}, d={d:.0f}m)"
            else:
                reasons[lid] += f"+road_yaw({rname})"

    # Enforce clearance guardrails
    final_coords = {e["id"]: (e["x"], e["z"]) for e in entries}
    accepted = {}
    skipped = 0
    def prio(lid):
        r = reasons.get(lid, "")
        if r == "flagship": return 0
        if r.startswith("bldg"): return 1
        if r.startswith("poi_poly"): return 2
        if r.startswith("poi_pt"): return 3
        return 4

    for lid in sorted(proposed_yaw.keys(), key=prio):
        nx, nz = proposed_pos.get(lid, final_coords[lid])
        nyaw = proposed_yaw[lid]
        if not clear_of_rides(nx, nz):
            # Fall back to keeping original (x,z) and applying yaw only
            ox, oz = final_coords[lid]
            if clear_of_rides(ox, oz):
                accepted[lid] = (ox, oz, nyaw, reasons[lid] + "[yaw-only-ride]")
            else:
                skipped += 1
            continue
        collides = False
        for oid, (ox, oz) in final_coords.items():
            if oid == lid:
                continue
            if ("hqxc" in lid and "hqxc" in oid) or ("wow-" in lid and "wow-" in oid):
                continue
            if math.hypot(nx - ox, nz - oz) < 24.0:
                collides = True
                break
        if collides:
            # Keep original (x,z) and still apply real road/building yaw!
            ox, oz = final_coords[lid]
            accepted[lid] = (ox, oz, nyaw, reasons[lid] + "[yaw-only-clr]")
            skipped += 1
            continue
        final_coords[lid] = (nx, nz)
        accepted[lid] = (nx, nz, nyaw, reasons[lid])

    # Rewrite gbaIconicPack.ts
    new_ts = ts
    city_done = Counter()
    city_total = Counter()
    reason_buckets = Counter()
    for e in reversed(entries):
        lid = e["id"]
        city_total[e["city"]] += 1
        if lid not in accepted:
            continue
        nx, nz, nyaw, reason = accepted[lid]
        city_done[e["city"]] += 1
        reason_buckets[reason.split("(")[0].split("+")[0]] += 1
        blk = new_ts[e["span_start"]:e["span_end"]]
        blk = re.sub(r'("x":\s*)-?\d+(?:\.\d+)?', rf'\g<1>{nx:.1f}', blk, count=1)
        blk = re.sub(r'("z":\s*)-?\d+(?:\.\d+)?', rf'\g<1>{nz:.1f}', blk, count=1)
        if re.search(r'"yaw":\s*-?\d+(?:\.\d+)?', blk):
            blk = re.sub(r'("yaw":\s*)-?\d+(?:\.\d+)?', rf'\g<1>{nyaw:.3f}', blk, count=1)
        else:
            blk = re.sub(r'("z":\s*-?\d+(?:\.\d+)?)', rf'\g<1>, "yaw": {nyaw:.3f}', blk, count=1)
        new_ts = new_ts[:e["span_start"]] + blk + new_ts[e["span_end"]:]

    PACK_TS.write_text(new_ts, encoding="utf-8")
    names = {'sz':'深圳','hk':'香港','mo':'澳门','gz':'广州','zh':'珠海','fs':'佛山','dg':'东莞','hz':'惠州','zs':'中山','jm':'江门','zq':'肇庆'}
    print(f"\n=== 11-CITY FULL ALIGNMENT COMPLETE: {len(accepted)}/{len(entries)} landmarks aligned ===")
    print("Breakdown by match tier:", dict(reason_buckets))
    print(f"Clearance-guarded to yaw-only: {skipped}\n")
    print("City      | Total | Aligned | Coverage (excl. 96 pre-surveyed hqxc in SZ)")
    for c in ['sz','hk','mo','gz','zh','fs','dg','hz','zs','jm','zq']:
        tot = city_total[c]
        done = city_done[c]
        note = " (+96 hqxc pre-aligned)" if c == "sz" else ""
        print(f"  {c} ({names[c]}) | {tot:5d} | {done:7d} | {done}/{tot}{note}")


if __name__ == "__main__":
    main()
