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
import sys

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TILES_DIR = os.path.join(REPO_ROOT, "client/public/world2/cities/full/tiles")
OUT_DIR = os.path.join(REPO_ROOT, "client/public/models/world/pro-blocks")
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
    (-8845.0, -2425.0, 82.0, 58.0),           # 宝安大仟里购物中心
    (-9155.1, -2378.8, 54.0, 38.0),           # 宝安财富港国际中心
]


def is_excluded_building(b):
    if b.get("enterable"):
        return True
    name = b.get("name") or ""
    if any(k in name for k in ("创维半导体设计大厦", "腾讯滨海", "大疆天空之城", "汉京中心", "祠", "宗祠")):
        return True
    fp = b.get("footprint") or []
    if len(fp) < 3:
        return True
    cx = sum(p[0] for p in fp) / len(fp)
    cz = sum(p[1] for p in fp) / len(fp)
    for ex, ez, rx, rz in BESPOKE_EXCLUSIONS:
        if abs(cx - ex) < rx and abs(cz - ez) < rz:
            return True
    # Exclude generic Pro Block boxes across ALL 4 rows of 华侨新村 (西堤一至三巷 + 1栋~13栋 up to 码头路!)
    ds = (cx - (-8313.83)) * (-0.58034) + (cz - (-2750.73)) * 0.81437
    dt = (cx - (-8313.83)) * (-0.81437) + (cz - (-2750.73)) * (-0.58034)
    if -118.0 <= ds <= 440.0 and 3.0 <= dt <= 118.0:
        return True
    return False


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

    # Build the 5 Skyworth-grade shared materials ONCE per worker process!
    blue_tex = make_curtain_tex("ProBlueTex", tint=(0.22, 0.36, 0.49))
    em_tex = make_curtain_tex("ProEmeraldTex", tint=(0.20, 0.38, 0.42))
    stone_warm_tex = make_stone_tex("ProWarmStoneTex", (0.86, 0.81, 0.72))
    stone_cool_tex = make_stone_tex("ProCoolStoneTex", (0.85, 0.87, 0.90))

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

    def add_extruded_building(bm, uv_layer, ring, height, mat_wall_idx, mat_roof_idx):
        n = len(ring)
        bot_verts = [bm.verts.new((x, y, 0.0)) for (x, y) in ring]
        top_verts = [bm.verts.new((x, y, height)) for (x, y) in ring]
        u_acc = 0.0
        for i in range(n):
            j = (i + 1) % n
            seg_len = math.hypot(ring[j][0] - ring[i][0], ring[j][1] - ring[i][1])
            u0 = u_acc / 16.0
            u1 = (u_acc + seg_len) / 16.0
            v1 = height / 20.0
            try:
                f = bm.faces.new((bot_verts[i], bot_verts[j], top_verts[j], top_verts[i]))
                f.material_index = mat_wall_idx
                f.loops[0][uv_layer].uv = (u0, 0.0)
                f.loops[1][uv_layer].uv = (u1, 0.0)
                f.loops[2][uv_layer].uv = (u1, v1)
                f.loops[3][uv_layer].uv = (u0, v1)
            except ValueError:
                pass
            u_acc += seg_len
        try:
            rf = bm.faces.new(top_verts)
            rf.material_index = mat_roof_idx
            for loop in rf.loops:
                loop[uv_layer].uv = (loop.vert.co.x / 20.0, loop.vert.co.y / 20.0)
            if len(top_verts) > 4:
                bmesh.ops.triangulate(bm, faces=[rf], quad_method="BEAUTY", ngon_method="EAR_CLIP")
        except ValueError:
            pass
        if height >= 22.0:
            xs = [p[0] for p in ring]
            ys = [p[1] for p in ring]
            cx = (min(xs) + max(xs)) * 0.5
            cy = (min(ys) + max(ys)) * 0.5
            pw = min(14.0, (max(xs) - min(xs)) * 0.34)
            pd = min(12.0, (max(ys) - min(ys)) * 0.34)
            ph = min(4.2, max(2.0, height * 0.045))
            if pw >= 2.5 and pd >= 2.5:
                hx, hy = pw * 0.5, pd * 0.5
                pb = [
                    bm.verts.new((cx - hx, cy - hy, height)),
                    bm.verts.new((cx + hx, cy - hy, height)),
                    bm.verts.new((cx + hx, cy + hy, height)),
                    bm.verts.new((cx - hx, cy + hy, height)),
                ]
                pt = [
                    bm.verts.new((cx - hx, cy - hy, height + ph)),
                    bm.verts.new((cx + hx, cy - hy, height + ph)),
                    bm.verts.new((cx + hx, cy + hy, height + ph)),
                    bm.verts.new((cx - hx, cy + hy, height + ph)),
                ]
                for i in range(4):
                    j = (i + 1) % 4
                    try:
                        pf = bm.faces.new((pb[i], pb[j], pt[j], pt[i]))
                        pf.material_index = mat_roof_idx
                    except ValueError:
                        pass
                try:
                    prf = bm.faces.new(pt)
                    prf.material_index = mat_roof_idx
                except ValueError:
                    pass

    all_files = sorted(f for f in os.listdir(TILES_DIR) if f.endswith(".json.gz"))
    if tile_id:
        filename = f"{tile_id}.json.gz"
        if filename not in all_files:
            raise ValueError(f"Unknown tile: {tile_id}")
        my_files = [filename]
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

        region, city_name = nearest_city(tx, tz)
        origin_x = (tx + 0.5) * CELL_SIZE_M
        origin_z = (tz + 0.5) * CELL_SIZE_M

        bm = bmesh.new()
        uv_layer = bm.loops.layers.uv.new("UVMap")
        baked_count = 0
        seen_ids = set()

        for b in buildings:
            bid = b.get("id")
            if bid in seen_ids:
                continue
            seen_ids.add(bid)
            if is_excluded_building(b):
                continue
            fp = b.get("footprint") or ()
            local_fp = [(p[0] - origin_x, p[1] - origin_z) for p in fp]
            ring = clean_ring(local_fp)
            if not ring:
                continue
            height = max(5.0, min(320.0, float(b.get("height") or 12.0)))
            kind = (b.get("kind") or "").lower()
            h_hash = abs(hash(str(bid))) % 100
            if kind in ("office", "public", "commercial"):
                mat_idx = (0 if h_hash < 62 else 1) if height >= 28.0 else (1 if h_hash < 45 else 3)
            else:
                mat_idx = (0 if h_hash < 35 else (2 if h_hash < 72 else 3)) if height >= 45.0 else (2 if h_hash < 58 else 3)
            add_extruded_building(bm, uv_layer, ring, height, mat_idx, 4)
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
        )
        size_bytes = os.path.getsize(out_path)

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
                "url": f"./models/world/pro-blocks/{filename}",
            }
        )
        processed += 1
        if processed % 150 == 0:
            print(f"[shard {shard_idx}/{num_shards}] baked {processed} blocks...", flush=True)

    if tile_id:
        if len(results) != 1:
            raise ValueError(f"Tile {tile_id} has no buildings to bake")
        result = results[0]
        asset_path = os.path.join(OUT_DIR, result["url"].rsplit("/", 1)[-1])
        with open(asset_path, "rb") as asset:
            revision = hashlib.sha256(asset.read()).hexdigest()[:12]
        result["url"] += f"?v={revision}"
        with open(MANIFEST_PATH, encoding="utf-8") as manifest:
            blocks = json.load(manifest)["blocks"]
        write_manifest([block for block in blocks if block["id"] != tile_id] + results)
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
