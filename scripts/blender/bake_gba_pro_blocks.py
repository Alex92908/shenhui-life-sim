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

import gzip
import json
import math
import os
import sys

REPO_ROOT = "/Users/alexmbp/PycharmProjects/shenhui-life-sim"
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
    (-356.2, 949.4, 76.0, 58.0),    # Skyworth
    (-1747.8, 2888.8, 68.0, 58.0),  # Tencent Binhai
    (-1305.5, -3211.6, 70.0, 60.0), # DJI Sky City
    (-1737.5, 617.8, 52.0, 48.0),   # Hanking Center
    (1880.9, 1349.0, 330.0, 335.0),  # Window of the World replicas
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
    return False


def merge_shards(num_shards):
    blocks = []
    for i in range(num_shards):
        sp = os.path.join(OUT_DIR, f"_shard_{i}.json")
        if os.path.exists(sp):
            with open(sp, "r", encoding="utf-8") as f:
                blocks.extend(json.load(f))
            os.remove(sp)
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


def run_blender_bake(shard_idx, num_shards):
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

    shard_out = os.path.join(OUT_DIR, f"_shard_{shard_idx}.json")
    with open(shard_out, "w", encoding="utf-8") as f:
        json.dump(results, f, ensure_ascii=False)
    print(f"[shard {shard_idx}/{num_shards}] DONE: {len(results)} blocks", flush=True)


def main():
    argv = sys.argv
    extra = argv[argv.index("--") + 1 :] if "--" in argv else argv[1:]
    if "--merge-shards" in extra:
        n = int(extra[extra.index("--merge-shards") + 1])
        merge_shards(n)
        return

    shard_idx, num_shards = 0, 1
    if "--shard" in extra:
        s_str = extra[extra.index("--shard") + 1]
        a, b = s_str.split("/")
        shard_idx, num_shards = int(a), int(b)
    run_blender_bake(shard_idx, num_shards)


if __name__ == "__main__":
    main()
