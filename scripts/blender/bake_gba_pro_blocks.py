"""
High-Speed Parallel Blender 3D-Tiles Pro Block Baker for ALL 11 GBA Cities (353,198 buildings).

Reads real OSM tiles from `client/public/world2/cities/full/tiles/<tx>_<tz>.json.gz`,
reuses shared Skyworth-grade PBR materials once per worker (10x speedup), and bakes
EVERY building's exact 1:1 OSM footprint polygon into Draco-compressed GLBs
(5 GPU draw calls per 2km x 2km tile).

Usage:
  Blender --background --python scripts/blender/bake_gba_pro_blocks.py -- --all --shard 0/6
  python3 scripts/blender/bake_gba_pro_blocks.py --merge-shards 6
"""

import argparse
import gzip
import hashlib
import json
import math
import os
import re
import sys

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TILES_DIR = os.path.join(REPO_ROOT, "client/public/world2/cities/full/tiles")
OUT_DIR = os.environ.get("GBA_BAKE_DIR") or os.path.join(REPO_ROOT, "client/public/models/world/pro-blocks")
MANIFEST_PATH = os.path.join(OUT_DIR, "manifest.json")
CELL_SIZE_M = 2000.0
GBA_ORIGIN = (22.54875, 113.9515)

os.makedirs(OUT_DIR, exist_ok=True)


def enu(lat, lon):
    return (
        (lon - GBA_ORIGIN[1]) * 111320.0 * math.cos(math.radians(GBA_ORIGIN[0])),
        (GBA_ORIGIN[0] - lat) * 111320.0,
    )


CITIES = [
    ("sz", "深圳", *enu(22.543, 114.057)),
    ("hk", "香港", *enu(22.302, 114.177)),
    ("gz", "广州", *enu(23.129, 113.264)),
    ("mo", "澳门", *enu(22.198, 113.543)),
    ("zh", "珠海", *enu(22.271, 113.576)),
    ("fs", "佛山", *enu(23.021, 113.121)),
    ("dg", "东莞", *enu(23.020, 113.751)),
    ("zs", "中山", *enu(22.517, 113.392)),
    ("hz", "惠州", *enu(23.111, 114.416)),
    ("jm", "江门", *enu(22.578, 113.081)),
    ("zq", "肇庆", *enu(23.047, 112.465)),
]


def nearest_city(tx, tz):
    cx = (tx + 0.5) * CELL_SIZE_M
    cz = (tz + 0.5) * CELL_SIZE_M
    best = min(CITIES, key=lambda c: (c[2] - cx) ** 2 + (c[3] - cz) ** 2)
    return best[0], best[1]


# Bespoke 1:1 landmark parcels to leave clear so hero GLBs never overlap baked blocks
BESPOKE_EXCLUSIONS = [
    (-1938, 28518, 5, 5),  # Scenic Hill twin portal b548648190
    (-41308.43, 39219.82, 3.54, 3.54),  # Guia lighthouse
    (-151517.6, -55487.7, 8.5, 8.5),  # Chongxi pagoda
    (*enu(22.293588, 114.169533), 4.5, 4.5),  # Tsim Sha Tsui Clock Tower
    (-121.66, 7401.67, 56.0, 56.0),  # 深圳湾公路大桥北航道桥主塔
    (-356.2, 949.4, 76.0, 58.0),    # Skyworth
    (-1747.8, 2888.8, 68.0, 58.0),  # Tencent Binhai
    (-1305.5, -3211.6, 70.0, 60.0), # DJI Sky City
    (-1737.5, 617.8, 52.0, 48.0),   # Hanking Center
    (1880.9, 1349.0, 330.0, 335.0),  # Window of the World replicas
    (*enu(22.58122, 113.08915), 24.0, 24.0),  # Jiangmen Changdi Historic Arch (长堤历史街区古门楼)
    # 22 bespoke malls, fresh markets, parks & scenic entrances
    (*enu(22.5535, 113.8878), 64.0, 48.0),    # 宝安壹方城
    (*enu(22.5178, 113.9022), 44.0, 32.0),    # 前海山姆会员商店
    (*enu(22.7195, 114.2345), 42.0, 28.0),    # 龙岗万达广场
    (*enu(22.5762, 113.8685), 28.0, 20.0),    # 西乡农贸市场
    (*enu(23.1318, 113.3212), 45.0, 32.0),    # 广州天河城
    (*enu(23.0085, 113.3468), 40.0, 28.0),    # 番禺万达广场
    (*enu(23.0148, 113.7575), 44.0, 30.0),    # 民盈·国贸城
    (*enu(23.0635, 113.1525), 40.0, 28.0),    # 南海万达广场
    (*enu(22.2286, 113.5162), 50.0, 28.0),    # 珠海华发商都
    (*enu(22.5365, 113.3832), 38.0, 26.0),    # 中山大信·新都汇
    (*enu(23.1095, 114.4165), 42.0, 28.0),    # 惠州华贸天地
    (*enu(22.6078, 113.0812), 38.0, 26.0),    # 江门汇悦·大融城
    (*enu(22.5418, 113.9792), 32.0, 16.0),    # 深圳欢乐谷正门牌楼
    (*enu(22.546871, 113.977943), 72.0, 72.0), # 深圳欢乐谷雪域雄鹰过山车轨道 + 站台 + 售票厅
    (2645.0, 275.0, 26.0, 26.0),              # 深圳欢乐谷玛雅水公园金字塔
    (2815.0, 255.0, 20.0, 20.0),              # 深圳欢乐谷太空梭发射塔
    (*enu(22.5531, 114.0585), 18.0, 14.0),    # 莲花山山顶广场
    (*enu(22.5175, 113.9565), 18.0, 12.0),    # 深圳湾日出剧场观海亭
    (*enu(22.5168, 113.9498), 18.0, 12.0),    # 人才公园求贤阁
    (*enu(23.1645, 113.2965), 16.0, 10.0),    # 白云山南门牌坊
    (*enu(23.1408, 113.2625), 12.0, 12.0),    # 越秀公园五羊亭台
    (*enu(23.0935, 114.4005), 16.0, 10.0),    # 惠州西湖平湖门
    (*enu(23.0815, 112.4735), 12.0, 12.0),    # 七星岩湖畔观景亭
    (*enu(22.9278, 113.8892), 18.0, 12.0),    # 松湖烟雨观景楼
    (*enu(22.2882, 113.5888), 18.0, 12.0),    # 野狸岛观海长廊
    # Dense urban Wave 2/3/4 bespoke 1:1 landmarks (zero OSM clipping)
    (-40609.9, 39379.4, 48.0, 48.0),          # 澳门渔人码头古罗马斗兽场
    (-37042.4, 29872.7, 56.0, 56.0),          # 珠海大剧院「日月贝」
    (8008.9, -6796.1, 76.0, 62.0),            # 深圳北站高铁枢纽
    (-9252.9, -495.4, 72.0, 72.0),            # 腾讯企鹅岛未来科技城
    (-1017.8, -3322.9, 54.0, 54.0),           # 大疆「天空之城」
    (11463.3, -11939.1, 52.0, 52.0),          # 华为坂田全球总部
    (3701.2, 1842.3, 34.0, 34.0),             # 锦绣中华民俗村
    (17580.5, -11404.7, 36.0, 36.0),          # 甘坑客家古镇
    (-70558.5, -65907.0, 34.0, 34.0),         # 广州越秀公园镇海楼与五羊
    (-21353.6, -55298.2, 32.0, 32.0),         # 东莞可园邀山阁
    (-152950.4, -55665.6, 44.0, 44.0),        # 肇庆宋城墙与披云楼
    (-137220.5, 26188.0, 42.0, 42.0),         # 江门赤坎华侨古镇
    (-14185.0, -13965.0, 52.0, 42.0),         # 宝安区福永人民医院（德丰路81号）
    (-13945.0, -14255.0, 54.0, 46.0),         # 福永柏林公寓所在小区（政丰北路73号）
    (-8701.8, -2593.0, 82.0, 68.0),           # 宝安大仟里购物中心 (real WGS-84)
    (-8711.5, -2633.9, 38.0, 38.0),           # 宏发QCC前城中心 (real WGS-84)
    (-9151.9, -2372.7, 54.0, 38.0),           # 宝安财富港国际中心 (real WGS-84)
    (-7030.9, -747.0, 120.0, 95.0),           # 前海壹方城 Uniwalk (real WGS-84)
    (-1965.8, 3067.1, 92.0, 72.0),            # 南山海岸城购物中心 (real WGS-84)
    (15874.3, 707.6, 110.0, 80.0),            # 深圳万象城罗湖 (real WGS-84)
]


def _load_pack_exclusions():
    """Auto-sync all aligned 11-city bespoke landmark parcels from gbaIconicPack.ts."""
    pack_path = os.path.join(REPO_ROOT, "client/src/world2/data/gbaIconicPack.ts")
    if not os.path.exists(pack_path):
        return []
    with open(pack_path, "r", encoding="utf-8") as f:
        text = f.read()
    extra = []
    for m in re.finditer(r"\{([^{}]+)\}", text):
        blk = m.group(1)
        if '"id":' not in blk or '"x":' not in blk or '"z":' not in blk:
            continue
        id_m = re.search(r'"id":\s*"([^"]+)"', blk)
        x_m = re.search(r'"x":\s*(-?\d+(?:\.\d+)?)', blk)
        z_m = re.search(r'"z":\s*(-?\d+(?:\.\d+)?)', blk)
        sp_m = re.search(r'"span":\s*(-?\d+(?:\.\d+)?)', blk)
        if not id_m or not x_m or not z_m:
            continue
        lid = id_m.group(1)
        if "hqxc" in lid or "wow-" in lid:
            continue
        span = float(sp_m.group(1)) if sp_m else 40.0
        if span < 18.0:
            continue
        rad = min(max(span * 0.48, 22.0), 84.0)
        extra.append((float(x_m.group(1)), float(z_m.group(1)), rad, rad))
    return extra


BESPOKE_EXCLUSIONS.extend(_load_pack_exclusions())


PODIUM_PASSAGE_IDS = {"b25608839", "b1415166820", "b114437465"}
# Only specific West Kowloon sky-podium residential towers perched above the Elements podium
# (whose lower 0-11.5m sits directly over Austin Road West / Jordan Road viaduct ramps) should
# start at 11.5m; ground-level commercial buildings like Stage IGC (b20461211) must sit at y=0.
SKY_PODIUM_TOWER_IDS = {
    "b294457120", "b200720170", "b200726103", "b25590249",
}
MOTOR_ROAD_KINDS = {
    "motorway", "trunk", "primary", "secondary", "tertiary", "unclassified",
    "residential", "service", "motorway_link", "trunk_link", "primary_link",
    "secondary_link", "tertiary_link",
}


def exclusion_reason(b):
    if b.get("enterable"):
        return "enterable"
    if b.get("id") in PODIUM_PASSAGE_IDS:
        return "podium"
    name = b.get("name") or ""
    if any(k in name for k in ("创维半导体设计大厦", "腾讯滨海", "大疆天空之城", "汉京中心", "祠", "宗祠")):
        return "named"
    fp = b.get("footprint") or []
    if len(fp) < 3:
        return "invalid"
    cx = sum(p[0] for p in fp) / len(fp)
    cz = sum(p[1] for p in fp) / len(fp)
    for ex, ez, rx, rz in BESPOKE_EXCLUSIONS:
        if abs(cx - ex) < rx and abs(cz - ez) < rz:
            return "landmark"
    # Exclude generic Pro Block boxes across ALL 4 rows of 华侨新村 (西堤一至三巷 + 1栋~13栋 up to 码头路!)
    ds = (cx - (-8313.83)) * (-0.58034) + (cz - (-2750.73)) * 0.81437
    dt = (cx - (-8313.83)) * (-0.81437) + (cz - (-2750.73)) * (-0.58034)
    if -118.0 <= ds <= 440.0 and 3.0 <= dt <= 118.0:
        return "huaqiao"
    return None


def merge_shards(num_shards):
    blocks = []
    for i in range(num_shards):
        sp = os.path.join(OUT_DIR, f"_shard_{i}.json")
        if os.path.exists(sp):
            with open(sp, "r", encoding="utf-8") as f:
                blocks.extend(json.load(f))
            os.remove(sp)
    write_manifest(blocks)


def write_manifest(blocks):
    blocks.sort(key=lambda b: (b["region"], b["tx"], b["tz"]))
    by_region = {}
    for b in blocks:
        r = b["region"]
        entry = by_region.setdefault(r, {"blocks": 0, "buildings": 0, "bytes": 0})
        entry["blocks"] += 1
        entry["buildings"] += b["buildingCount"]
        entry["bytes"] += b["sizeBytes"]
    manifest = {
        "version": 2,
        "cellSizeM": CELL_SIZE_M,
        "totalBlocks": len(blocks),
        "totalBuildings": sum(b["buildingCount"] for b in blocks),
        "totalBytes": sum(b["sizeBytes"] for b in blocks),
        "byRegion": by_region,
        "blocks": blocks,
    }
    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, separators=(",", ":"))
    print(
        f"MERGED {len(blocks)} Pro Blocks: {manifest['totalBuildings']:,} exact 1:1 buildings, "
        f"{manifest['totalBytes'] / 1024 / 1024:.2f} MB total."
    )
    for r, st in sorted(by_region.items()):
        print(f"  {r}: {st['buildings']:,} buildings ({st['blocks']} blocks, {st['bytes'] / 1024 / 1024:.2f} MB)")


def run_blender_bake(shard_idx, num_shards, tile_id=None):
    import bpy
    import bmesh

    bpy.ops.wm.read_factory_settings(use_empty=True)

    def make_curtain_tex(name, tint=(0.22, 0.36, 0.49), mullion=(0.24, 0.30, 0.36), spandrel=(0.15, 0.24, 0.33), size=128):
        img = bpy.data.images.new(name, width=size, height=size, alpha=False)
        px = [0.0] * (size * size * 4)
        for y in range(size):
            cell_y = (y % 16) / 16.0
            for x in range(size):
                idx = (y * size + x) * 4
                is_m = (x % 12 == 0) or (y % 16 == 0)
                if is_m:
                    r, g, b = mullion
                elif cell_y < 0.18:
                    r, g, b = spandrel
                else:
                    seed = (((y // 16) * 31 + (x // 12) * 19) % 11) / 11.0
                    is_vent = ((y // 16) * 7 + (x // 12) * 13) % 29 == 0 and cell_y > 0.45
                    if is_vent:
                        r, g, b = 0.08, 0.11, 0.15
                    else:
                        grad = 0.08 * (1.0 - cell_y)
                        r = tint[0] + seed * 0.045 + grad * 0.6
                        g = tint[1] + seed * 0.055 + grad * 0.9
                        b = tint[2] + seed * 0.065 + grad * 1.1
                px[idx], px[idx + 1], px[idx + 2], px[idx + 3] = min(1.0, r), min(1.0, g), min(1.0, b), 1.0
        img.pixels.foreach_set(px)
        img.pack()
        return img

    def make_stone_tex(name, base_rgb=(0.86, 0.82, 0.74), size=128):
        img = bpy.data.images.new(name, width=size, height=size, alpha=False)
        px = [0.0] * (size * size * 4)
        for y in range(size):
            for x in range(size):
                idx = (y * size + x) * 4
                seam = (x % 16 == 0) or (y % 16 == 0)
                is_win = (3 <= (x % 16) <= 12) and (3 <= (y % 16) <= 11)
                if seam:
                    r, g, b = base_rgb[0] * 0.76, base_rgb[1] * 0.76, base_rgb[2] * 0.76
                elif is_win:
                    seed = (((y // 16) * 17 + (x // 16) * 13) % 7) / 7.0
                    r = 0.19 + seed * 0.05
                    g = 0.28 + seed * 0.06
                    b = 0.37 + seed * 0.07
                else:
                    r, g, b = base_rgb
                px[idx], px[idx + 1], px[idx + 2], px[idx + 3] = r, g, b, 1.0
        img.pixels.foreach_set(px)
        img.pack()
        return img

    def make_mat(name, color, metallic=0.0, roughness=0.35, tex=None):
        mat = bpy.data.materials.new(name=name)
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
        if tex:
            tn = nt.nodes.new("ShaderNodeTexImage")
            tn.image = tex
            tn.extension = "REPEAT"
            coord = nt.nodes.new("ShaderNodeTexCoord")
            nt.links.new(coord.outputs["UV"], tn.inputs["Vector"])
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = 1.0
            mix.inputs["B"].default_value = (*color, 1.0)
            nt.links.new(tn.outputs["Color"], mix.inputs["A"])
            nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
        return mat

    # Build the 5 Skyworth-grade shared materials ONCE per worker process (256px crisp PBR)!
    blue_tex = make_curtain_tex("ProBlueTex", tint=(0.22, 0.36, 0.49), size=256)
    em_tex = make_curtain_tex("ProEmeraldTex", tint=(0.20, 0.38, 0.42), size=256)
    stone_warm_tex = make_stone_tex("ProWarmStoneTex", (0.86, 0.81, 0.72), size=256)
    stone_cool_tex = make_stone_tex("ProCoolStoneTex", (0.85, 0.87, 0.90), size=256)

    shared_mats = (
        make_mat("Pro_BlueGlass", (0.76, 0.86, 0.95), metallic=0.70, roughness=0.11, tex=blue_tex),
        make_mat("Pro_EmeraldGlass", (0.76, 0.88, 0.88), metallic=0.66, roughness=0.13, tex=em_tex),
        make_mat("Pro_WarmStone", (0.94, 0.91, 0.86), metallic=0.08, roughness=0.58, tex=stone_warm_tex),
        make_mat("Pro_CoolStone", (0.92, 0.94, 0.96), metallic=0.14, roughness=0.52, tex=stone_cool_tex),
        make_mat("Pro_DarkRoof", (0.30, 0.33, 0.37), metallic=0.28, roughness=0.55),
    )

    def clean_ring(footprint):
        pts = []
        for p in footprint:
            x, z = float(p[0]), float(p[1])
            if not pts or math.hypot(x - pts[-1][0], z - pts[-1][1]) > 0.25:
                pts.append((x, z))
        if len(pts) > 2 and math.hypot(pts[0][0] - pts[-1][0], pts[0][1] - pts[-1][1]) < 0.25:
            pts.pop()
        if len(pts) < 3:
            return None
        bpts = [(x, -z) for (x, z) in pts]
        area2 = 0.0
        for i in range(len(bpts)):
            x1, y1 = bpts[i]
            x2, y2 = bpts[(i + 1) % len(bpts)]
            area2 += x1 * y2 - x2 * y1
        if abs(area2) < 8.0:
            return None
        if area2 < 0:
            bpts.reverse()
        return bpts

    def fits_roof(ring, cx, cy, half_x, half_y):
        # Reject any roof edge crossing the padded equipment rectangle, including
        # a re-entrant notch missed by checking just the centre or four corners.
        inside = False
        a, b = ring[-1]
        for c, d in ring:
            if (b > cy) != (d > cy) and cx < a + (cy-b)*(c-a)/(d-b):
                inside = not inside
            if (max(a,c) >= cx-half_x and min(a,c) <= cx+half_x and
                    max(b,d) >= cy-half_y and min(b,d) <= cy+half_y and
                    abs((cx-a)*(d-b)-(cy-b)*(c-a)) <= half_x*abs(d-b)+half_y*abs(c-a)):
                return False
            a, b = c, d
        return inside

    def exposed_spans(a, b, length, base):
        # Tallest first. Subtract only the coincident span of an outward
        # facade with the same facing. Opposing party walls stay independent.
        x, y = a
        u, v = (b[0]-x)/length, (b[1]-y)/length
        spans = [(0.0, length)]
        candidates = set()
        for i in range(math.floor((min(x,b[0])-.02)/32), math.floor((max(x,b[0])+.02)/32)+1):
            for j in range(math.floor((min(y,b[1])-.02)/32), math.floor((max(y,b[1])+.02)/32)+1):
                bucket = wall_grid.setdefault((i,j,base), [])
                candidates.update(bucket)
                bucket.append((a,b))
        for c,d in candidates:
            if abs((c[0]-x)*v-(c[1]-y)*u) > .015 or abs((d[0]-x)*v-(d[1]-y)*u) > .015:
                continue
            lo = (c[0]-x)*u+(c[1]-y)*v
            hi = (d[0]-x)*u+(d[1]-y)*v
            if hi <= lo or lo >= length or hi <= 0:
                continue
            spans = [(l,r) for start,end in spans for l,r in
                     ((start,min(end,lo)),(max(start,hi),end)) if r-l > .015]
        return spans

    def add_extruded_building(bm, uv_layer, ring, height, mat_wall_idx, mat_roof_idx, base_z_start=0.0, road_pts=None):
        n = len(ring)
        bot_verts = [bm.verts.new((x, y, base_z_start)) for (x, y) in ring]
        top_verts = [bm.verts.new((x, y, height)) for (x, y) in ring]
        # Match ambientcg repeat factors in gbaProBlocks.ts. The glTF
        # exporter flips V, then Three applies repeat before sampling.
        repeat, rows = ((1.15, 5), (1.35, 4), (1.28, 5), (1.56, 4))[mat_wall_idx]
        floors = max(1, round((height-base_z_start) * repeat * rows / 20))
        v0 = 1 - math.ceil(repeat) / repeat
        v1 = v0 + floors / (rows * repeat)
        u_acc = 0.0
        for i in range(n):
            j = (i + 1) % n
            seg_len = math.hypot(ring[j][0] - ring[i][0], ring[j][1] - ring[i][1])
            if seg_len < 0.001:
                continue
            def column(at):
                if at == 0:
                    return bot_verts[i], top_verts[i]
                if at == seg_len:
                    return bot_verts[j], top_verts[j]
                t = at / seg_len
                x, y = (a + (b-a)*t for a,b in zip(ring[i],ring[j]))
                return bm.verts.new((x,y,base_z_start)), bm.verts.new((x,y,height))
            for lo,hi in exposed_spans(ring[i],ring[j],seg_len,base_z_start):
                left, left_top = column(lo)
                right, right_top = column(hi)
                f = parcel_face((left,right,right_top,left_top))
                f.material_index = mat_wall_idx
                u0, u1 = (u_acc + lo)/16, (u_acc + hi)/16
                for loop,uv in zip(f.loops, ((u0,v0),(u1,v0),(u1,v1),(u0,v1))):
                    loop[uv_layer].uv = uv
            u_acc += seg_len
        # Solid downward-facing underbelly soffit (using mat_wall_idx so it stays welded to the tower shell
        # and is never pruned as a detached roof cap) + corner piers when lifted above a viaduct
        if base_z_start > 0.5:
            try:
                sf = parcel_face(list(reversed(bot_verts)))
                sf.material_index = mat_wall_idx
                for loop in sf.loops:
                    loop[uv_layer].uv = (loop.vert.co.x / 20.0, loop.vert.co.y / 20.0)
                if len(bot_verts) > 4:
                    sf.normal_update()
                    bmesh.ops.triangulate(bm, faces=[sf], quad_method="BEAUTY", ngon_method="EAR_CLIP")
            except ValueError:
                pass
            # Place sturdy 2.2m reinforced-concrete support piers from ground to soffit (clear of roads)
            rcx = sum(p[0] for p in ring) / n
            rcy = sum(p[1] for p in ring) / n
            placed_piers = []
            for px, py in ring:
                dx, dy = rcx - px, rcy - py
                dlen = math.hypot(dx, dy) or 1.0
                ix = px + (dx / dlen) * min(1.8, dlen * 0.25)
                iy = py + (dy / dlen) * min(1.8, dlen * 0.25)
                if any(math.hypot(ix - ox, iy - oy) < 22.0 for ox, oy in placed_piers):
                    continue
                if road_pts and any(math.hypot(ix - rx, iy - ry) < 10.5 for rx, ry in road_pts):
                    continue
                placed_piers.append((ix, iy))
                hw = 1.15
                pb = [
                    bm.verts.new((ix - hw, iy - hw, 0.0)),
                    bm.verts.new((ix + hw, iy - hw, 0.0)),
                    bm.verts.new((ix + hw, iy + hw, 0.0)),
                    bm.verts.new((ix - hw, iy + hw, 0.0)),
                ]
                pt = [
                    bm.verts.new((ix - hw, iy - hw, base_z_start + 0.15)),
                    bm.verts.new((ix + hw, iy - hw, base_z_start + 0.15)),
                    bm.verts.new((ix + hw, iy + hw, base_z_start + 0.15)),
                    bm.verts.new((ix - hw, iy + hw, base_z_start + 0.15)),
                ]
                for k in range(4):
                    kn = (k + 1) % 4
                    try:
                        pf = parcel_face((pb[k], pb[kn], pt[kn], pt[k]))
                        pf.material_index = mat_roof_idx
                    except ValueError:
                        pass
        # Rooftop parapet coping rim (0.85m dark band) on buildings >= 14m for crisp skyline silhouettes
        roof_verts = top_verts
        if height >= 5.0:
            parapet_h = 0.85 if height >= 14.0 else 0.42
            par_verts = [bm.verts.new((x, y, height + parapet_h)) for (x, y) in ring]
            for i in range(n):
                j = (i + 1) % n
                try:
                    pf = parcel_face((top_verts[i], top_verts[j], par_verts[j], par_verts[i]))
                    pf.material_index = mat_roof_idx
                except ValueError:
                    pass
            roof_verts = par_verts
        try:
            rf = parcel_face(roof_verts)
            rf.material_index = mat_roof_idx
            for loop in rf.loops:
                loop[uv_layer].uv = (loop.vert.co.x / 20.0, loop.vert.co.y / 20.0)
            # A new BMesh n-gon has no computed normal yet. Ear clipping
            # needs its projection plane before it can distinguish concave
            # courtyards from exterior corners.
            rf.normal_update()
            if len(roof_verts) >= 4:
                result = bmesh.ops.triangulate(bm, faces=[rf], quad_method="BEAUTY", ngon_method="EAR_CLIP")
                # Self-intersecting survey rings can still produce overlapping ears.
                # Split crossings, then keep only triangles inside the odd-even fill.
                triangles = set(result["faces"]) | {rf}
                def reversed_face(face):
                    a, b, c = (v.co for v in face.verts)
                    return (b.x-a.x)*(c.y-a.y) < (c.x-a.x)*(b.y-a.y)
                if any(reversed_face(face) for face in triangles):
                    from mathutils import Vector, geometry
                    points, _, faces, *_ = geometry.delaunay_2d_cdt(
                        [Vector(p) for p in ring], [(k-1 if k else len(ring)-1, k) for k in range(len(ring))],
                        [], 0, 1e-5)
                    interior = []
                    for indices in faces:
                        a, b, c = (points[i] for i in indices)
                        center = (a+b+c)/3
                        if fits_roof(ring, center.x, center.y, 0, 0):
                            interior.append(indices)
                    if interior:
                        level = roof_verts[0].co.z
                        for face in triangles:
                            bm.faces.remove(face)
                        verts = {(v.co.x, v.co.y): v for v in roof_verts}
                        for indices in interior:
                            corners = []
                            for i in indices:
                                key = tuple(points[i])
                                if key not in verts:
                                    verts[key] = bm.verts.new((*key, level))
                                corners.append(verts[key])
                            face = parcel_face(corners)
                            face.material_index = mat_roof_idx
                            for loop in face.loops:
                                loop[uv_layer].uv = (loop.vert.co.x/20, loop.vert.co.y/20)
        except ValueError:
            pass
        if height >= 22.0:
            xs = [p[0] for p in ring]
            ys = [p[1] for p in ring]
            cx = (min(xs) + max(xs)) * 0.5
            cy = (min(ys) + max(ys)) * 0.5
            span_x = max(xs) - min(xs)
            span_y = max(ys) - min(ys)
            base_z = height + (0.85 if height >= 14.0 else 0.0)
            pw = min(14.0, span_x * 0.34)
            pd = min(12.0, span_y * 0.34)
            ph = min(4.8, max(2.2, height * 0.045))
            if pw >= 2.5 and pd >= 2.5:
                def _add_roof_box(bx, by, bw, bd, z0, bh, m_idx):
                    hx, hy = bw * 0.5, bd * 0.5
                    if not fits_roof(ring, bx, by, hx + 0.45, hy + 0.45):
                        return
                    pb = [
                        bm.verts.new((bx - hx, by - hy, z0)),
                        bm.verts.new((bx + hx, by - hy, z0)),
                        bm.verts.new((bx + hx, by + hy, z0)),
                        bm.verts.new((bx - hx, by + hy, z0)),
                    ]
                    pt = [
                        bm.verts.new((bx - hx, by - hy, z0 + bh)),
                        bm.verts.new((bx + hx, by - hy, z0 + bh)),
                        bm.verts.new((bx + hx, by + hy, z0 + bh)),
                        bm.verts.new((bx - hx, by + hy, z0 + bh)),
                    ]
                    for k in range(4):
                        kn = (k + 1) % 4
                        try:
                            f_side = parcel_face((pb[k], pb[kn], pt[kn], pt[k]))
                            f_side.material_index = m_idx
                        except ValueError:
                            pass
                    try:
                        f_top = parcel_face(pt)
                        f_top.material_index = mat_roof_idx
                    except ValueError:
                        pass

                # One volume per roof. Never intersect two boxes at the same elevation.
                if height >= 85.0 and span_x >= 16.0 and span_y >= 16.0:
                    pw, pd = min(22.0, span_x * 0.56), min(20.0, span_y * 0.56)
                    ph = min(9.5, height * 0.075)
                _add_roof_box(cx, cy, pw, pd, base_z, ph, mat_roof_idx)

    all_files = sorted(f for f in os.listdir(TILES_DIR) if f.endswith(".json.gz"))
    if tile_id:
        selected = set(tile_id.split(","))
        my_files = sorted(f"{key}.json.gz" for key in selected)
        if not set(my_files).issubset(all_files):
            raise ValueError(f"Unknown tiles: {set(my_files) - set(all_files)}")
    else:
        my_files = all_files[shard_idx::num_shards]
    results = []
    processed = 0

    for fn in my_files:
        tx_s, tz_s = fn[:-8].split("_")
        tx, tz = int(tx_s), int(tz_s)
        tile_path = os.path.join(TILES_DIR, fn)
        with gzip.open(tile_path, "rb") as f:
            data = json.loads(f.read())
        buildings = data.get("buildings") or ()
        if not buildings:
            continue
        # Collect elevated motor road segments in this tile so viaducts never clip through solid Pro-Blocks
        elev_motor_segs = []
        for r in data.get("roads") or ():
            if not (r.get("bridge") or (r.get("layer") or 0) > 0):
                continue
            if (r.get("kind") or "") not in MOTOR_ROAD_KINDS:
                continue
            rpts = r.get("points") or ()
            for ri in range(len(rpts) - 1):
                p1, p2 = rpts[ri], rpts[ri + 1]
                elev_motor_segs.append((
                    min(p1[0], p2[0]), max(p1[0], p2[0]),
                    min(p1[1], p2[1]), max(p1[1], p2[1]),
                    p1[0], p1[1], p2[0], p2[1],
                ))

        def pierced_by_elev_motor(fp_world):
            if not elev_motor_segs or len(fp_world) < 3:
                return False
            xs = [p[0] for p in fp_world]
            zs = [p[1] for p in fp_world]
            bx0, bx1, bz0, bz1 = min(xs), max(xs), min(zs), max(zs)
            n_fp = len(fp_world)
            for sx0, sx1, sz0, sz1, x1, z1, x2, z2 in elev_motor_segs:
                if sx1 < bx0 or sx0 > bx1 or sz1 < bz0 or sz0 > bz1:
                    continue
                for k in range(5):
                    t = k * 0.25
                    px = x1 + (x2 - x1) * t
                    pz = z1 + (z2 - z1) * t
                    inside = False
                    j = n_fp - 1
                    for i in range(n_fp):
                        xi, zi = fp_world[i][0], fp_world[i][1]
                        xj, zj = fp_world[j][0], fp_world[j][1]
                        if ((zi > pz) != (zj > pz)) and (px < (xj - xi) * (pz - zi) / ((zj - zi) or 1e-12) + xi):
                            inside = not inside
                        j = i
                    if inside:
                        return True
            return False

        region, city_name = nearest_city(tx, tz)
        origin_x = (tx + 0.5) * CELL_SIZE_M
        origin_z = (tz + 0.5) * CELL_SIZE_M

        bm = bmesh.new()
        uv_layer = bm.loops.layers.uv.new("UVMap")
        # Adjacent properties often share survey vertices. Preserve the parcel
        # across materials and Draco reordering in a second UV channel. Two
        # bytes stay distinct even with quantized texture coordinates.
        parcel_uv = bm.loops.layers.uv.new("Parcel")
        def parcel_face(vertices):
            face = bm.faces.new(vertices)
            for loop in face.loops:
                loop[parcel_uv].uv = parcel_code
            return face

        baked_count = 0
        seen_ids = set()

        local_road_pts = [
            (p[0] - origin_x, -(p[1] - origin_z))
            for r in data.get("roads", [])
            if (r.get("kind") or "") in MOTOR_ROAD_KINDS
            for p in (r.get("points") or ())
        ]

        wall_grid = {}
        for b in sorted(buildings, key=lambda item: -float(item.get("height") or 12)):
            bid = b.get("id")
            if bid in seen_ids:
                continue
            seen_ids.add(bid)
            if exclusion_reason(b):
                continue
            fp = b.get("footprint") or ()
            local_fp = [(p[0] - origin_x, p[1] - origin_z) for p in fp]
            ring = clean_ring(local_fp)
            if not ring:
                continue
            height = max(5.0, min(320.0, float(b.get("height") or 12.0)))
            base_z_start = 11.5 if (bid in SKY_PODIUM_TOWER_IDS and height >= 20.0) else 0.0
            kind = (b.get("kind") or "").lower()
            h_hash = abs(hash(str(bid))) % 100
            if kind in ("office", "public", "commercial"):
                mat_idx = (0 if h_hash < 62 else 1) if height >= 28.0 else (1 if h_hash < 45 else 3)
            else:
                mat_idx = (0 if h_hash < 35 else (2 if h_hash < 72 else 3)) if height >= 45.0 else (2 if h_hash < 58 else 3)
            if baked_count >= 65535:
                raise ValueError("Parcel index exceeds two bytes")
            parcel_code = ((baked_count+1) % 256, 1 - (baked_count+1)//256)
            add_extruded_building(bm, uv_layer, ring, height, mat_idx, 4, base_z_start, local_road_pts if base_z_start > 0.5 else None)
            baked_count += 1

        if baked_count == 0:
            bm.free()
            continue

        bmesh.ops.triangulate(bm, faces=bm.faces)
        mesh = bpy.data.meshes.new(f"PB_{tx}_{tz}")
        bm.to_mesh(mesh)
        bm.free()

        obj = bpy.data.objects.new(f"PB_{tx}_{tz}", mesh)
        bpy.context.collection.objects.link(obj)
        for m in shared_mats:
            obj.data.materials.append(m)

        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj

        filename = f"pro_{region}_{tx}_{tz}.glb"
        out_path = os.path.join(OUT_DIR, filename)
        bpy.ops.export_scene.gltf(
            filepath=out_path,
            export_format="GLB",
            use_selection=True,
            export_materials="EXPORT",
            export_texcoords=True,
            export_normals=True,
            export_draco_mesh_compression_enable=True,
            export_draco_mesh_compression_level=6,
            export_draco_position_quantization=18,
        )
        size_bytes = os.path.getsize(out_path)
        with open(out_path, "rb") as asset:
            revision = hashlib.sha256(asset.read()).hexdigest()[:12]

        bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.meshes.remove(mesh)

        results.append(
            {
                "id": f"{tx}_{tz}",
                "region": region,
                "tx": tx,
                "tz": tz,
                "originX": origin_x,
                "originZ": origin_z,
                "buildingCount": baked_count,
                "sizeBytes": size_bytes,
                "url": f"./models/world/pro-blocks/{filename}?v={revision}",
            }
        )
        processed += 1
        if processed % 150 == 0:
            print(f"[shard {shard_idx}/{num_shards}] baked {processed} blocks...", flush=True)

    if tile_id:
        if len(results) != len(selected):
            raise ValueError(f"Tile {tile_id} has no buildings to bake")
        with open(MANIFEST_PATH, encoding="utf-8") as manifest:
            blocks = json.load(manifest)["blocks"]
        write_manifest([block for block in blocks if block["id"] not in selected] + results)
        return

    shard_out = os.path.join(OUT_DIR, f"_shard_{shard_idx}.json")
    with open(shard_out, "w", encoding="utf-8") as f:
        json.dump(results, f, ensure_ascii=False)
    print(f"[shard {shard_idx}/{num_shards}] DONE: {len(results)} blocks", flush=True)


def main():
    argv = sys.argv
    extra = argv[argv.index("--") + 1 :] if "--" in argv else argv[1:]
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--merge-shards", type=int)
    mode.add_argument("--tile")
    mode.add_argument("--shard", default="0/1")
    parser.add_argument("--all", action="store_true", help="Bake all tiles, optionally using a shard")
    args = parser.parse_args(extra)
    if args.merge_shards is not None:
        merge_shards(args.merge_shards)
        return

    shard_idx, num_shards = map(int, args.shard.split("/"))
    run_blender_bake(shard_idx, num_shards, args.tile)


if __name__ == "__main__":
    main()
