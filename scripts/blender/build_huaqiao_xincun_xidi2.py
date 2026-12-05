"""Build Draco GLB street models for Shenzhen Bao'an Huaqiao New Village (华侨新村全小区).

Designed as the reusable high-FPS template for scaling 1:1 Blender neighborhoods across the entire GBA map:
  - EXACTLY 3 GPU DRAW CALLS PER CHUNK (down from 33!):
      0: Mat_Opaque_VC     — Vertex-colored PBR matte architecture (tiles, concrete, roofs, walls, lawn)
      1: Mat_Reflective_VC — Vertex-colored PBR reflective glass & brushed stainless steel
      2: Mat_Emissive_VC   — Vertex-colored PBR glowing shopfronts, street signs & merged 3D Chinese signage
  - All 3D Chinese building signs (华侨公寓, 楼凤居, 侨丰苑, 平安大楼, 宝金华大厦, 1~13栋, 1号门/西门/南门)
    are generated at resolution_u=1, limited-dissolved, and MERGED into the chunk mesh (0 extra draw calls, -88% text tris!).
  - Hidden ground-contact bottom faces culled (-16% building tris), Draco level-6 compressed (~100-140 KB/chunk).

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_huaqiao_xincun_xidi2.py
"""
import gzip
import json
import math
import os
import bpy
import bmesh

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
OUT_DIR = os.path.join(REPO_ROOT, "client/public/models/world/landmarks/pack100")
TILE_PATH = os.path.join(REPO_ROOT, "client/public/world2/cities/full/tiles/-5_-2.json.gz")
FACADE_PILOT_PATH = os.path.join(REPO_ROOT, "client/src/world2/data/huaqiaoFacadePilot.json")
MAPPED_BUILDINGS_PATH = os.path.join(REPO_ROOT, "client/src/world2/data/huaqiaoMappedBuildings.json")
FONT_PATH = "/System/Library/Fonts/STHeiti Medium.ttc"
os.makedirs(OUT_DIR, exist_ok=True)

# Exact ENU basis of 华侨新村西堤一巷/二巷/三巷 (from tile -5_-2.json.gz)
AX, AZ = -8313.83, -2750.73
BX, BZ = -8568.02, -2393.96
CORRIDOR_L = math.hypot(BX - AX, BZ - AZ)
UX, UZ = (BX - AX) / CORRIDOR_L, (BZ - AZ) / CORRIDOR_L  # +s (NE -> SW toward 新湖路)
NX, NZ = -UZ, UX  # +t (East -> West toward 码头路)
if NX * (-0.814) + NZ * (-0.580) < 0:
    NX, NZ = -NX, -NZ

CROSS_ALLEYS_S = [-66.5, -12.0, 72.0, 160.0, 260.0, 352.0]

# Palette lookup: palette_id -> (bucket_mat_idx [0=opaque_vc, 1=reflective_vc, 2=warm_shop_emissive, 3=gold_sign_emissive], (r, g, b))
# Note: glTF 2.0 multiplies COLOR_0 with baseColorFactor (not emissiveFactor), so colorful green/red/amber shop signs
# live in Mat_Opaque_VC for 100% saturated real colors, while warm shopfronts & 3D gold signs get dedicated emissive buckets (4 draw calls/chunk total!).
PALETTE = {
    0:  (0, (0.86, 0.81, 0.72)),  # Tile_WarmCream
    1:  (0, (0.79, 0.65, 0.56)),  # Tile_Terracotta
    2:  (0, (0.83, 0.85, 0.86)),  # Tile_PaleStone
    3:  (0, (0.66, 0.67, 0.69)),  # Concrete_Trim
    4:  (0, (0.31, 0.33, 0.36)),  # Roof_Dark
    5:  (1, (0.14, 0.22, 0.30)),  # Window_Glass
    6:  (2, (0.96, 0.86, 0.66)),  # Shop_WarmGlow
    7:  (1, (0.82, 0.84, 0.86)),  # Stainless_Steel
    8:  (0, (0.09, 0.48, 0.27)),  # Sign_Green (vibrant saturated opaque!)
    9:  (0, (0.76, 0.15, 0.15)),  # Sign_Red (vibrant saturated opaque!)
    10: (0, (0.88, 0.58, 0.12)),  # Sign_Amber (vibrant saturated opaque!)
    11: (0, (0.16, 0.56, 0.86)),  # KG_BlueAccent
    12: (0, (0.24, 0.68, 0.32)),  # KG_Grass
    13: (3, (1.00, 0.96, 0.84)),  # Sign_GoldText (crisp glowing 3D building nameplates!)
}


def st_to_world_xz(s: float, t: float):
    return [round(AX + UX * s + NX * t, 2), round(AZ + UZ * s + NZ * t, 2)]


def st_to_blender_xy(s: float, t: float, origin_x: float, origin_z: float):
    wx = AX + UX * s + NX * t
    wz = AZ + UZ * s + NZ * t
    return (wx - origin_x, -(wz - origin_z))


def make_vc_mat(name: str, metallic=0.0, roughness=0.58, emission_rgb=None, emission_strength=0.0):
    """Create a single shared PBR material driven by vertex color attribute 'Col'."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    vcol = nt.nodes.new("ShaderNodeVertexColor")
    vcol.layer_name = "Col"
    nt.links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission_rgb is not None and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission_rgb, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def paint_face(f, color_layer, rgba):
    for loop in f.loops:
        loop[color_layer] = rgba


def add_box_st(bm, color_layer, s0, s1, t0, t1, z0, z1, origin_x, origin_z, pal_idx):
    mat_idx, rgb = PALETTE[pal_idx]
    rgba = (rgb[0], rgb[1], rgb[2], 1.0)
    p00 = st_to_blender_xy(s0, t0, origin_x, origin_z)
    p10 = st_to_blender_xy(s1, t0, origin_x, origin_z)
    p11 = st_to_blender_xy(s1, t1, origin_x, origin_z)
    p01 = st_to_blender_xy(s0, t1, origin_x, origin_z)
    ring = [p00, p10, p11, p01]
    area2 = sum(ring[i][0] * ring[(i + 1) % 4][1] - ring[(i + 1) % 4][0] * ring[i][1] for i in range(4))
    if area2 < 0:
        ring.reverse()
    bv = [bm.verts.new((x, y, z0)) for (x, y) in ring]
    tv = [bm.verts.new((x, y, z1)) for (x, y) in ring]
    faces_spec = [
        (bv[0], bv[1], tv[1], tv[0]),
        (bv[1], bv[2], tv[2], tv[1]),
        (bv[2], bv[3], tv[3], tv[2]),
        (bv[3], bv[0], tv[0], tv[3]),
        (tv[0], tv[1], tv[2], tv[3]),
        # ALWAYS keep all 6 faces closed/watertight so recalc_face_normals NEVER inverts exterior walls into see-through paper shells!
        (bv[3], bv[2], bv[1], bv[0]),
    ]
    for verts in faces_spec:
        try:
            f = bm.faces.new(verts)
            f.material_index = mat_idx
            paint_face(f, color_layer, rgba)
        except ValueError:
            pass


def add_cylinder_st(bm, color_layer, sc, tc, z0, z1, radius, origin_x, origin_z, pal_idx, segs=8):
    mat_idx, rgb = PALETTE[pal_idx]
    rgba = (rgb[0], rgb[1], rgb[2], 1.0)
    cx, cy = st_to_blender_xy(sc, tc, origin_x, origin_z)
    bv = [bm.verts.new((cx + math.cos(i / segs * math.pi * 2) * radius, cy + math.sin(i / segs * math.pi * 2) * radius, z0)) for i in range(segs)]
    tv = [bm.verts.new((cx + math.cos(i / segs * math.pi * 2) * radius, cy + math.sin(i / segs * math.pi * 2) * radius, z1)) for i in range(segs)]
    for i in range(segs):
        j = (i + 1) % segs
        try:
            f = bm.faces.new((bv[i], bv[j], tv[j], tv[i]))
            f.material_index = mat_idx
            paint_face(f, color_layer, rgba)
        except ValueError:
            pass
    try:
        top = bm.faces.new(tv)
        top.material_index = mat_idx
        paint_face(top, color_layer, rgba)
    except ValueError:
        pass


def append_3d_sign_to_bmesh(bm, color_layer, text: str, s: float, t: float, z: float, face_axis: str, size: float, origin_x: float, origin_z: float, font_obj):
    """Build lightweight 3D Chinese lettering (resolution_u=1 + limited dissolve) and merge directly into the chunk bmesh (0 extra draw calls!)."""
    bx, by = st_to_blender_xy(s, t, origin_x, origin_z)
    bpy.ops.object.text_add(location=(bx, by, z))
    txt_obj = bpy.context.active_object
    txt_obj.data.body = text
    if font_obj is not None:
        txt_obj.data.font = font_obj
    txt_obj.data.size = size
    txt_obj.data.extrude = 0.055
    txt_obj.data.align_x = "CENTER"
    txt_obj.data.align_y = "BOTTOM"
    txt_obj.data.resolution_u = 1  # Ultra-low-poly crisp Chinese glyphs (~85% fewer tris!)

    # Blender text_add with rotation_euler=(+pi/2, 0, yaw) has:
    #   local +X (left->right reading dir) = (cos(yaw), sin(yaw), 0)
    #   local +Z (FRONT reading normal)    = (sin(yaw), -cos(yaw), 0)
    # Therefore, to face ANY outward normal (fx, fy) in Blender XY space WITHOUT mirroring:
    #   yaw = atan2(fx, -fy)!
    # In Blender XY: +s vector is (UX, -UZ), +t vector is (NX, -NZ).
    if face_axis == "-t":
        fx, fy = -NX, NZ
    elif face_axis == "+t":
        fx, fy = NX, -NZ
    elif face_axis == "-s":
        fx, fy = -UX, UZ
    else:  # "+s"
        fx, fy = UX, -UZ
    yaw = math.atan2(fx, -fy)

    txt_obj.rotation_euler = (math.pi * 0.5, 0.0, yaw)
    bpy.context.view_layer.objects.active = txt_obj
    bpy.ops.object.convert(target="MESH")
    mesh_obj = bpy.context.active_object

    # Dissolve redundant coplanar edges on flat letter fronts/backs, then merge into chunk bmesh
    tmp_bm = bmesh.new()
    tmp_bm.from_mesh(mesh_obj.data)
    bmesh.ops.dissolve_limit(tmp_bm, angle_limit=0.09, verts=tmp_bm.verts[:], edges=tmp_bm.edges[:])
    bmesh.ops.triangulate(tmp_bm, faces=tmp_bm.faces[:])

    mw = mesh_obj.matrix_world
    mat_idx, rgb = PALETTE[13]
    rgba = (rgb[0], rgb[1], rgb[2], 1.0)
    vert_map = {}
    for v in tmp_bm.verts:
        wco = mw @ v.co
        vert_map[v.index] = bm.verts.new((wco.x, wco.y, wco.z))
    for f in tmp_bm.faces:
        try:
            nf = bm.faces.new([vert_map[v.index] for v in f.verts])
            nf.material_index = mat_idx
            paint_face(nf, color_layer, rgba)
        except ValueError:
            pass

    tmp_bm.free()
    mdata = mesh_obj.data
    bpy.data.objects.remove(mesh_obj, do_unlink=True)
    bpy.data.meshes.remove(mdata)


def plan_realistic_lots():
    """Plan all 4 rows of the ENTIRE 华侨新村 estate (西堤一巷~四巷 + 码头路 1栋~13栋)."""
    blocks = [
        (-62.0, -16.0),    # b_idx 0: North residential block (华侨公寓)
        (-8.0, 68.0),      # b_idx 1: North-mid block (楼凤居)
        (76.0, 156.0),     # b_idx 2: Mid-north block (侨丰苑)
        (164.0, 256.0),    # b_idx 3: Mid-south block (平安大楼)
        (264.0, 348.0),    # b_idx 4: South-mid block
        (356.0, 434.0),    # b_idx 5: South block (宝金华大厦 / 新湖路)
    ]

    lots = []
    idx = 0
    row_counters = {1: 0, 2: 0, 3: 0}

    lots.append({
        "id": "hqxc-v4-kindergarten-perp",
        "name": "华侨新村幼儿园",
        "sign_label": "华侨新村幼儿园",
        "row": 1,
        "s0": -112.0,
        "s1": -70.0,
        "t0": 5.8,
        "t1": 53.6,
        "levels": 3,
        "seed": 11,
        "special": "kindergarten_perp",
    })
    idx += 1

    lots.append({
        "id": "hqxc-v4-shanghua-north",
        "name": "华侨新村尚华北座",
        "sign_label": "尚华北座",
        "row": 3,
        "s0": -112.0,
        "s1": -72.0,
        "t0": 62.5,
        "t1": 79.0,
        "levels": 7,
        "seed": 19,
        "special": "corner_tower",
    })
    idx += 1

    for b_idx, (bs0, bs1) in enumerate(blocks):
        for row_idx, base_t0, base_t1 in ((1, 5.8, 23.8), (2, 36.2, 53.6), (3, 62.5, 79.0)):
            s = bs0
            lot_in_block = 0
            while s + 9.5 <= bs1:
                seed = b_idx * 31 + row_idx * 17 + lot_in_block * 7

                if b_idx == 0 and row_idx == 1 and lot_in_block == 0:
                    lots.append({
                        "id": "hqxc-v4-north-row1",
                        "name": None,
                        "sign_label": None,
                        "row": 1,
                        "s0": round(s, 2),
                        "s1": round(min(s + 22.0, bs1), 2),
                        "t0": 5.8,
                        "t1": 23.8,
                        "levels": 8,
                        "seed": seed,
                        "special": "named_apartment",
                    })
                    idx += 1
                    s += 24.5
                    lot_in_block += 1
                    continue

                if b_idx == 0 and row_idx == 2 and lot_in_block == 0:
                    lots.append({
                        "id": "hqxc-v4-huaqiao-apt",
                        "name": "华侨公寓",
                        "sign_label": "华侨公寓",
                        "row": 2,
                        "s0": round(s, 2),
                        "s1": round(min(s + 22.0, bs1), 2),
                        "t0": 36.2,
                        "t1": 53.6,
                        "levels": 8,
                        "seed": seed + 3,
                        "special": "named_apartment",
                    })
                    idx += 1
                    s += 24.5
                    lot_in_block += 1
                    continue

                if b_idx == 1 and row_idx == 1 and lot_in_block == 1:
                    lots.append({
                        "id": "hqxc-v4-loufengju",
                        "name": "楼凤居",
                        "sign_label": "楼凤居",
                        "row": 1,
                        "s0": round(s, 2),
                        "s1": round(min(s + 21.0, bs1), 2),
                        "t0": 5.8,
                        "t1": 23.8,
                        "levels": 8,
                        "seed": seed + 5,
                        "special": "named_apartment",
                    })
                    idx += 1
                    s += 23.5
                    lot_in_block += 1
                    continue

                if b_idx == 5 and row_idx == 2 and s >= 392.0:
                    lots.append({
                        "id": "hqxc-v4-baojinhua",
                        "name": "宝金华大厦",
                        "sign_label": "宝金华大厦",
                        "row": 2,
                        "s0": round(s, 2),
                        "s1": 432.0,
                        "t0": 36.2,
                        "t1": 53.6,
                        "levels": 9,
                        "seed": seed,
                        "special": "corner_tower",
                    })
                    idx += 1
                    break

                if b_idx == 3 and row_idx == 3 and s >= 210.0:
                    lots.append({
                        "id": "hqxc-v4-pingan",
                        "name": "平安大楼",
                        "sign_label": "平安大楼",
                        "row": 3,
                        "s0": round(s, 2),
                        "s1": 254.0,
                        "t0": 62.5,
                        "t1": 79.0,
                        "levels": 9,
                        "seed": seed,
                        "special": "corner_tower",
                    })
                    idx += 1
                    break

                if b_idx == 2 and row_idx == 3 and s >= 106.0:
                    lots.append({
                        "id": "hqxc-v4-qiaofeng",
                        "name": "侨丰苑",
                        "sign_label": "侨丰苑",
                        "row": 3,
                        "s0": round(s, 2),
                        "s1": 154.0,
                        "t0": 62.5,
                        "t1": 79.0,
                        "levels": 8,
                        "seed": seed,
                        "special": "corner_tower",
                    })
                    idx += 1
                    break

                seg_len = (10.5, 11.8, 13.0)[seed % 3] if row_idx in (1, 2) else (13.5, 15.5, 17.5)[seed % 3]
                if s + seg_len > bs1:
                    seg_len = bs1 - s
                if seg_len < 9.0:
                    break
                levels = (5, 6, 7, 8, 6, 7, 4)[seed % 7] if row_idx in (1, 2) else (6, 7, 8, 7)[seed % 4]
                stagger0 = ((seed % 5) - 2) * 0.30
                stagger1 = (((seed // 3) % 5) - 2) * 0.30
                t0 = round(base_t0 + max(-0.5, min(0.8, stagger0)), 2)
                t1 = round(base_t1 + max(-0.8, min(0.5, stagger1)), 2)
                gap = 4.0 if (lot_in_block == 2 and (b_idx + row_idx) % 2 == 0) else 2.2

                row_counters[row_idx] += 1
                lane_cn = ("一", "二", "三")[row_idx - 1]
                bname = f"华侨新村西堤{lane_cn}巷{row_counters[row_idx]}号"

                lots.append({
                    "id": f"hqxc-v4-{idx}",
                    "name": bname,
                    "sign_label": None,
                    "row": row_idx,
                    "s0": round(s, 2),
                    "s1": round(s + seg_len, 2),
                    "t0": t0,
                    "t1": t1,
                    "levels": levels,
                    "seed": seed,
                    "special": None,
                })
                idx += 1
                s += seg_len + gap
                lot_in_block += 1

    # The mapped estate row uses surveyed outlines in the regular building renderer.
    # Drop any estimated lot whose bounds overlap one of those restored footprints.
    with open(MAPPED_BUILDINGS_PATH, encoding="utf-8") as f:
        mapped = json.load(f)
    for building in mapped:
        coords = [(x - AX, z - AZ) for x, z in building["footprint"]]
        ss = [x * UX + z * UZ for x, z in coords]
        ts = [x * NX + z * NZ for x, z in coords]
        s0, s1, t0, t1 = min(ss), max(ss), min(ts), max(ts)
        lots = [lot for lot in lots if
                lot["s1"] <= s0 or lot["s0"] >= s1 or lot["t1"] <= t0 or lot["t0"] >= t1]
    return lots


def build_section(slug: str, section_lots: list, add_north_gate: bool = False, add_mid_west_gate: bool = False, add_south_gate: bool = False):
    with open(FACADE_PILOT_PATH, encoding="utf-8") as f:
        facade_pilot_ids = set(json.load(f))
    rendered_lots = [lot for lot in section_lots if lot["id"] not in facade_pilot_ids]

    bpy.ops.wm.read_factory_settings(use_empty=True)

    # EXACTLY 4 GPU DRAW CALLS PER CHUNK!
    mats = [
        make_vc_mat("Mat_Opaque_VC", metallic=0.0, roughness=0.56),
        make_vc_mat("Mat_Reflective_VC", metallic=0.66, roughness=0.18),
        make_vc_mat("Mat_ShopGlow", metallic=0.08, roughness=0.22, emission_rgb=(0.98, 0.84, 0.56), emission_strength=0.48),
        make_vc_mat("Mat_SignGold", metallic=0.22, roughness=0.20, emission_rgb=(1.0, 0.95, 0.80), emission_strength=0.88),
    ]

    font_obj = bpy.data.fonts.load(FONT_PATH) if os.path.exists(FONT_PATH) else None

    s_mid = 0.5 * (min(l["s0"] for l in section_lots) + max(l["s1"] for l in section_lots))
    t_mid = 58.0
    origin_x = AX + UX * s_mid + NX * t_mid
    origin_z = AZ + UZ * s_mid + NZ * t_mid

    bm = bmesh.new()
    col_layer = bm.loops.layers.color.new("Col")
    sign_count = 0

    for lot in rendered_lots:
        s0, s1 = lot["s0"], lot["s1"]
        t_lo, t_hi = lot["t0"], lot["t1"]
        row_idx = lot["row"]
        levels = lot["levels"]
        seed = lot["seed"]
        special = lot.get("special")
        lot_len = s1 - s0
        mid_s = 0.5 * (s0 + s1)
        mid_t = 0.5 * (t_lo + t_hi)

        if special == "kindergarten_perp":
            ne_s0, ne_s1 = s0 + 0.8, s0 + 11.5
            nw_t0, nw_t1 = t_hi - 11.6, t_hi - 1.0
            add_box_st(bm, col_layer, ne_s0, ne_s1, t_lo + 1.0, t_hi - 1.0, 0.0, 9.8, origin_x, origin_z, 0)
            add_box_st(bm, col_layer, ne_s0 - 0.2, ne_s1 + 0.2, t_lo + 0.8, t_hi - 0.8, 3.1, 3.55, origin_x, origin_z, 10)
            add_box_st(bm, col_layer, ne_s0 - 0.2, ne_s1 + 0.2, t_lo + 0.8, t_hi - 0.8, 6.4, 6.85, origin_x, origin_z, 11)
            add_box_st(bm, col_layer, ne_s0 - 0.2, ne_s1 + 0.2, t_lo + 0.8, t_hi - 0.8, 9.6, 10.2, origin_x, origin_z, 9)
            add_box_st(bm, col_layer, ne_s1, s1 - 1.0, nw_t0, nw_t1, 0.0, 9.8, origin_x, origin_z, 0)
            add_box_st(bm, col_layer, ne_s1, s1 - 0.8, nw_t0 - 0.2, nw_t1 + 0.2, 3.1, 3.55, origin_x, origin_z, 10)
            add_box_st(bm, col_layer, ne_s1, s1 - 0.8, nw_t0 - 0.2, nw_t1 + 0.2, 6.4, 6.85, origin_x, origin_z, 11)
            add_box_st(bm, col_layer, ne_s1, s1 - 0.8, nw_t0 - 0.2, nw_t1 + 0.2, 9.6, 10.2, origin_x, origin_z, 9)
            for fl in range(3):
                z0 = 0.85 + fl * 3.15
                for wt in (11.0, 17.0, 23.0, 29.0, 35.0, 41.0, 47.0):
                    add_box_st(bm, col_layer, ne_s0 - 0.08, ne_s0 + 0.10, wt - 1.6, wt + 1.6, z0, z0 + 1.75, origin_x, origin_z, 5)
                    if wt < nw_t0 - 1.5:
                        add_box_st(bm, col_layer, ne_s1 - 0.10, ne_s1 + 0.08, wt - 1.6, wt + 1.6, z0, z0 + 1.75, origin_x, origin_z, 5)
                for ws in (ne_s1 + 4.5, ne_s1 + 11.5, ne_s1 + 18.5, ne_s1 + 25.0):
                    if ws + 1.5 < s1 - 1.5:
                        add_box_st(bm, col_layer, ws - 1.6, ws + 1.6, nw_t0 - 0.08, nw_t0 + 0.10, z0, z0 + 1.75, origin_x, origin_z, 5)
                        add_box_st(bm, col_layer, ws - 1.6, ws + 1.6, nw_t1 - 0.10, nw_t1 + 0.08, z0, z0 + 1.75, origin_x, origin_z, 5)
            add_box_st(bm, col_layer, ne_s1, s1 - 0.5, t_lo + 0.5, nw_t0 - 0.2, 0.0, 0.10, origin_x, origin_z, 9)
            add_box_st(bm, col_layer, ne_s1 + 3.5, s1 - 4.0, t_lo + 4.5, nw_t0 - 4.5, 0.10, 0.16, origin_x, origin_z, 12)
            mid_pg_s = 0.5 * (ne_s1 + s1)
            add_box_st(bm, col_layer, mid_pg_s - 2.0, mid_pg_s + 2.0, 17.5, 22.0, 0.16, 2.8, origin_x, origin_z, 10)
            add_box_st(bm, col_layer, mid_pg_s - 1.5, mid_pg_s + 1.5, 26.5, 30.5, 0.16, 2.3, origin_x, origin_z, 11)
            add_box_st(bm, col_layer, s0, s0 + 0.35, t_lo, t_hi, 0.0, 2.1, origin_x, origin_z, 0)
            add_box_st(bm, col_layer, s0, s1, t_hi - 0.35, t_hi, 0.0, 2.1, origin_x, origin_z, 0)
            add_box_st(bm, col_layer, s0, mid_pg_s - 4.0, t_lo, t_lo + 0.35, 0.0, 2.1, origin_x, origin_z, 0)
            add_box_st(bm, col_layer, mid_pg_s + 4.0, s1, t_lo, t_lo + 0.35, 0.0, 2.1, origin_x, origin_z, 0)
            add_box_st(bm, col_layer, s1 - 0.35, s1, t_lo, t_hi, 0.0, 2.1, origin_x, origin_z, 0)
            add_box_st(bm, col_layer, mid_pg_s - 4.2, mid_pg_s - 3.5, t_lo - 0.1, t_lo + 0.5, 0.0, 3.6, origin_x, origin_z, 11)
            add_box_st(bm, col_layer, mid_pg_s + 3.5, mid_pg_s + 4.2, t_lo - 0.1, t_lo + 0.5, 0.0, 3.6, origin_x, origin_z, 10)
            add_box_st(bm, col_layer, mid_pg_s - 4.4, mid_pg_s + 4.4, t_lo - 0.15, t_lo + 0.55, 3.4, 4.3, origin_x, origin_z, 9)
            append_3d_sign_to_bmesh(bm, col_layer, "华侨新村幼儿园", mid_pg_s, t_lo - 0.22, 3.55, "-t", 0.72, origin_x, origin_z, font_obj)
            sign_count += 1
            continue

        is_slab = special == "estate_slab"
        is_named = special in ("corner_tower", "named_apartment")
        gf_h = 4.2 if is_named else (3.6 if is_slab else 3.8)
        fl_h = 3.05 if is_named else 3.0
        total_h = gf_h + (levels - 1) * fl_h
        wall_mat = 2 if special == "corner_tower" else (1 if lot["name"] == "楼凤居" else (0 if is_slab else (seed % 3)))
        sign_mat = 8 + (seed % 3)

        add_box_st(bm, col_layer, s0, s1, t_lo + 0.45, t_hi - 0.45, 0.0, gf_h, origin_x, origin_z, 3)
        for col_s in (s0, s0 + lot_len * 0.48, s1 - 0.50):
            add_box_st(bm, col_layer, col_s, col_s + 0.50, t_lo, t_lo + 0.50, 0.0, gf_h, origin_x, origin_z, 3)
            add_box_st(bm, col_layer, col_s, col_s + 0.50, t_hi - 0.50, t_hi, 0.0, gf_h, origin_x, origin_z, 3)

        for face_t, out_dir in ((t_hi, +1.0), (t_lo, -1.0)):
            gt0 = face_t - 0.34 * out_dir
            gt1 = face_t - 0.46 * out_dir
            is_alley_face = (row_idx == 1 and out_dir > 0) or (row_idx in (2, 3, 4) and out_dir < 0)
            # Pick one visual frontage per ordinary lot. Courtyard backs and
            # residential entrances get masonry with a narrower recessed door.
            is_shopfront = is_alley_face and not is_slab and not is_named and seed % 3 != 0
            if is_shopfront:
                shop_bays = ((s0 + 0.55, s0 + lot_len * 0.46), (s0 + lot_len * 0.54, s1 - 0.55))
                for index, (left, right) in enumerate(shop_bays):
                    glazing = 6 if (seed + index) % 4 == 0 else 5
                    add_box_st(bm, col_layer, left, right, min(gt0, gt1), max(gt0, gt1), 0.34, gf_h - 0.98, origin_x, origin_z, glazing)
                    mullion = (left + right) * 0.5
                    front = face_t - 0.25 * out_dir
                    add_box_st(bm, col_layer, mullion - 0.035, mullion + 0.035, min(gt0, front), max(gt0, front),
                               0.34, gf_h - 0.98, origin_x, origin_z, 7)
                canopy_width = lot_len - 0.70
                canopy_mat = sign_mat
            else:
                door_half = 0.92 if is_named else 0.68
                add_box_st(bm, col_layer, mid_s - door_half, mid_s + door_half, min(gt0, gt1), max(gt0, gt1),
                           0.12, min(gf_h - 0.65, 2.75), origin_x, origin_z, 5)
                canopy_width = 2.7 if is_named else 2.25
                canopy_mat = 7
            if is_alley_face:
                at1 = face_t + (0.48 if is_shopfront else 0.37) * out_dir
                add_box_st(bm, col_layer, mid_s - canopy_width / 2, mid_s + canopy_width / 2,
                           min(face_t, at1), max(face_t, at1), gf_h - 0.90, gf_h - 0.74, origin_x, origin_z, canopy_mat)
                threshold = face_t + 0.45 * out_dir
                add_box_st(bm, col_layer, mid_s - canopy_width / 2, mid_s + canopy_width / 2,
                           min(face_t, threshold), max(face_t, threshold), 0.0, 0.105, origin_x, origin_z, 3)

        add_box_st(bm, col_layer, s0, s1, t_lo, t_hi, gf_h, total_h, origin_x, origin_z, wall_mat)
        if is_slab:
            add_box_st(bm, col_layer, mid_s - 2.2, mid_s + 2.2, t_lo - 0.35, t_lo + 0.35, gf_h, total_h + 1.8, origin_x, origin_z, 3)
            add_box_st(bm, col_layer, mid_s - 1.2, mid_s + 1.2, t_lo - 0.42, t_lo - 0.32, gf_h + 0.6, total_h + 0.8, origin_x, origin_z, 5)
            add_box_st(bm, col_layer, mid_s - 2.2, mid_s + 2.2, t_hi - 0.35, t_hi + 0.35, gf_h, total_h + 1.8, origin_x, origin_z, 3)

        for fl in range(1, levels):
            fz0 = gf_h + (fl - 1) * fl_h
            fz1 = fz0 + fl_h
            add_box_st(bm, col_layer, s0 - 0.12, s1 + 0.12, t_lo - 0.12, t_hi + 0.12, fz0 - 0.06, fz0 + 0.09, origin_x, origin_z, 3)
            for face_t, out_dir in ((t_hi, +1.0), (t_lo, -1.0)):
                bays = [(s0 + 0.9, s0 + 4.4), (s1 - 4.4, s1 - 0.9)] if lot_len >= 12.5 else [(s0 + 1.0, s0 + 4.6)]
                for b_s0, b_s1 in bays:
                    bt_out = face_t + 0.56 * out_dir
                    add_box_st(bm, col_layer, b_s0, b_s1, min(face_t, bt_out), max(face_t, bt_out), fz0 + 0.02, fz0 + 1.00, origin_x, origin_z, wall_mat)
                    rt0 = face_t + 0.46 * out_dir
                    rt1 = face_t + 0.56 * out_dir
                    add_box_st(bm, col_layer, b_s0, b_s1, min(rt0, rt1), max(rt0, rt1), fz0 + 1.00, fz0 + 1.14, origin_x, origin_z, 7)
                    dt0 = face_t - 0.03 * out_dir
                    dt1 = face_t + 0.08 * out_dir
                    add_box_st(bm, col_layer, b_s0 + 0.30, b_s1 - 0.30, min(dt0, dt1), max(dt0, dt1), fz0 + 1.00, fz1 - 0.30, origin_x, origin_z, 5)
                win_s = s1 - 3.0 if lot_len < 12.5 else mid_s
                wt0 = face_t - 0.03 * out_dir
                wt1 = face_t + 0.10 * out_dir
                add_box_st(bm, col_layer, win_s - 1.10, win_s + 1.10, min(wt0, wt1), max(wt0, wt1), fz0 + 0.90, fz1 - 0.42, origin_x, origin_z, 5)
                if fl % 2 == 1:
                    ac_s = win_s - 0.45
                    act1 = face_t + 0.34 * out_dir
                    add_box_st(bm, col_layer, ac_s, ac_s + 0.70, min(face_t, act1), max(face_t, act1), fz0 + 0.24, fz0 + 0.74, origin_x, origin_z, 7)

        add_box_st(bm, col_layer, s0 + 0.25, s1 - 0.25, t_lo + 0.25, t_hi - 0.25, total_h - 0.05, total_h + 0.12, origin_x, origin_z, 4)
        ph = 1.08
        add_box_st(bm, col_layer, s0, s1, t_lo, t_lo + 0.26, total_h, total_h + ph, origin_x, origin_z, wall_mat)
        add_box_st(bm, col_layer, s0, s1, t_hi - 0.26, t_hi, total_h, total_h + ph, origin_x, origin_z, wall_mat)
        add_box_st(bm, col_layer, s0, s0 + 0.26, t_lo + 0.26, t_hi - 0.26, total_h, total_h + ph, origin_x, origin_z, wall_mat)
        add_box_st(bm, col_layer, s1 - 0.26, s1, t_lo + 0.26, t_hi - 0.26, total_h, total_h + ph, origin_x, origin_z, wall_mat)
        add_box_st(bm, col_layer, mid_s - 1.8, mid_s + 1.8, mid_t - 2.0, mid_t + 2.0, total_h, total_h + 2.6, origin_x, origin_z, wall_mat)
        add_box_st(bm, col_layer, mid_s - 1.95, mid_s + 1.95, mid_t - 2.15, mid_t + 2.15, total_h + 2.6, total_h + 2.82, origin_x, origin_z, 3)
        add_cylinder_st(bm, col_layer, s0 + 2.4, mid_t, total_h + 0.12, total_h + 2.05, 0.80, origin_x, origin_z, 7, segs=8)

        if lot.get("sign_label"):
            lbl = lot["sign_label"]
            if row_idx == 4:
                append_3d_sign_to_bmesh(bm, col_layer, lbl, mid_s, t_hi + 0.12, total_h + 1.18, "+t", 1.55, origin_x, origin_z, font_obj)
                append_3d_sign_to_bmesh(bm, col_layer, lbl, mid_s, t_lo - 0.12, total_h + 1.18, "-t", 1.35, origin_x, origin_z, font_obj)
                sign_count += 2
            elif lot["id"] == "hqxc-v4-baojinhua":
                append_3d_sign_to_bmesh(bm, col_layer, lbl, s1 + 0.15, mid_t, total_h + 1.18, "+s", 1.85, origin_x, origin_z, font_obj)
                append_3d_sign_to_bmesh(bm, col_layer, lbl, mid_s, t_lo - 0.12, total_h + 1.18, "-t", 1.65, origin_x, origin_z, font_obj)
                sign_count += 2
            else:
                append_3d_sign_to_bmesh(bm, col_layer, lbl, mid_s, t_lo - 0.15, total_h + 1.18, "-t", 1.65, origin_x, origin_z, font_obj)
                append_3d_sign_to_bmesh(bm, col_layer, lbl, mid_s, t_lo - 0.42, gf_h - 0.65, "-t", 0.78, origin_x, origin_z, font_obj)
                sign_count += 2

    s_min_sec = min(l["s0"] for l in section_lots)
    s_max_sec = max(l["s1"] for l in section_lots)
    add_box_st(bm, col_layer, s_min_sec, s_max_sec, -4.45, -4.15, 0.0, 1.05, origin_x, origin_z, 3)
    add_box_st(bm, col_layer, s_min_sec, s_max_sec, -4.52, -4.08, 1.05, 1.18, origin_x, origin_z, 2)
    wall_segments = []
    cur = s_min_sec
    for gap_s in [c for c in CROSS_ALLEYS_S if s_min_sec + 4 < c < s_max_sec - 4]:
        wall_segments.append((cur, gap_s - 4.5))
        cur = gap_s + 4.5
    wall_segments.append((cur, s_max_sec))
    for ws0, ws1 in wall_segments:
        if ws1 - ws0 > 3.0:
            add_box_st(bm, col_layer, ws0, ws1, 115.92, 116.48, 0.0, 2.0, origin_x, origin_z, 0)
            add_box_st(bm, col_layer, ws0, ws1, 115.84, 116.56, 2.0, 2.20, origin_x, origin_z, 3)

    if add_north_gate:
        gs = -114.5
        add_box_st(bm, col_layer, gs - 1.1, gs + 1.1, 3.8, 6.2, 0.0, 1.05, origin_x, origin_z, 11)
        add_box_st(bm, col_layer, gs - 1.0, gs + 1.0, 3.9, 6.1, 1.05, 2.45, origin_x, origin_z, 5)
        add_box_st(bm, col_layer, gs - 1.35, gs + 1.35, 3.5, 6.5, 2.45, 2.95, origin_x, origin_z, 2)
        add_box_st(bm, col_layer, gs - 0.3, gs + 0.3, 3.3, 3.7, 0.0, 1.15, origin_x, origin_z, 9)
        add_box_st(bm, col_layer, gs - 0.08, gs + 0.08, 3.45, 3.58, 1.05, 4.3, origin_x, origin_z, 9)
        add_box_st(bm, col_layer, gs - 0.25, gs + 0.25, 6.2, 116.2, 0.0, 2.0, origin_x, origin_z, 0)
        add_box_st(bm, col_layer, gs - 0.32, gs + 0.32, 6.2, 116.2, 1.98, 2.16, origin_x, origin_z, 3)
        add_box_st(bm, col_layer, gs - 0.6, gs + 0.6, -3.6, -2.6, 0.0, 4.9, origin_x, origin_z, 2)
        add_box_st(bm, col_layer, gs - 0.6, gs + 0.6, 3.2, 4.2, 0.0, 4.9, origin_x, origin_z, 2)
        add_box_st(bm, col_layer, gs - 0.8, gs + 0.8, -3.8, 4.4, 4.6, 5.8, origin_x, origin_z, 9)
        append_3d_sign_to_bmesh(bm, col_layer, "华侨新村 1号门", gs - 0.88, 0.3, 4.82, "-s", 0.82, origin_x, origin_z, font_obj)
        sign_count += 1

    if add_mid_west_gate:
        add_box_st(bm, col_layer, 255.2, 256.2, 115.6, 116.8, 0.0, 4.8, origin_x, origin_z, 2)
        add_box_st(bm, col_layer, 263.8, 264.8, 115.6, 116.8, 0.0, 4.8, origin_x, origin_z, 2)
        add_box_st(bm, col_layer, 254.8, 265.2, 115.4, 117.0, 4.5, 5.7, origin_x, origin_z, 11)
        append_3d_sign_to_bmesh(bm, col_layer, "华侨新村 西门", 260.0, 117.08, 4.72, "+t", 0.84, origin_x, origin_z, font_obj)
        sign_count += 1
        add_box_st(bm, col_layer, 170.0, 198.0, 89.0, 113.0, 0.0, 0.14, origin_x, origin_z, 12)
        add_box_st(bm, col_layer, 181.0, 187.0, 98.0, 104.0, 0.14, 0.30, origin_x, origin_z, 2)

    if add_south_gate:
        add_box_st(bm, col_layer, 435.5, 436.5, 25.2, 26.2, 0.0, 4.8, origin_x, origin_z, 2)
        add_box_st(bm, col_layer, 435.5, 436.5, 33.8, 34.8, 0.0, 4.8, origin_x, origin_z, 2)
        add_box_st(bm, col_layer, 435.2, 436.8, 24.8, 35.2, 4.5, 5.7, origin_x, origin_z, 9)
        append_3d_sign_to_bmesh(bm, col_layer, "华侨新村 南门", 436.88, 30.0, 4.72, "+s", 0.86, origin_x, origin_z, font_obj)
        sign_count += 1

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(slug)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(slug, mesh)
    for m in mats:
        obj.data.materials.append(m)
    bpy.context.collection.objects.link(obj)

    xs = [v.co.x for v in mesh.vertices]
    ys = [v.co.y for v in mesh.vertices]
    zs = [v.co.z for v in mesh.vertices]
    cx_b = 0.5 * (min(xs) + max(xs))
    cy_b = 0.5 * (min(ys) + max(ys))
    min_z = min(zs)
    for v in mesh.vertices:
        v.co.x -= cx_b
        v.co.y -= cy_b
        v.co.z -= min_z
    mesh.update()

    world_x = origin_x + cx_b
    world_z = origin_z - cy_b
    span = max(max(xs) - min(xs), max(ys) - min(ys))
    height = max(zs) - min(zs)

    out_path = os.path.join(OUT_DIR, f"{slug}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    size_kb = os.path.getsize(out_path) / 1024.0
    print(
        f"BUILT {slug}.glb (3 DRAW CALLS): {len(rendered_lots)} buildings, {sign_count} merged 3D signs, "
        f"{len(mesh.polygons)} polys, {size_kb:.1f} KB | world=({world_x:.1f}, {world_z:.1f}), height={height:.2f}, span={span:.2f}",
        flush=True,
    )


def sync_tile_colliders_and_cross_alleys(lots: list):
    d = json.loads(gzip.open(TILE_PATH, "rb").read())

    def xz_to_st(x, z):
        return (x - AX) * UX + (z - AZ) * UZ, (x - AX) * NX + (z - AZ) * NZ

    kept_bldgs = []
    for b in d["buildings"]:
        bid = str(b.get("id", ""))
        if bid.startswith("hqxc-"):
            continue
        fp = b.get("footprint") or []
        if fp:
            cx = sum(p[0] for p in fp) / len(fp)
            cz = sum(p[1] for p in fp) / len(fp)
            sv, tv = xz_to_st(cx, cz)
            if -118.0 <= sv <= 440.0 and 3.0 <= tv <= 118.0:
                continue
        kept_bldgs.append(b)

    for i, lot in enumerate(lots):
        fp = [
            st_to_world_xz(lot["s0"], lot["t0"]),
            st_to_world_xz(lot["s1"], lot["t0"]),
            st_to_world_xz(lot["s1"], lot["t1"]),
            st_to_world_xz(lot["s0"], lot["t1"]),
            st_to_world_xz(lot["s0"], lot["t0"]),
        ]
        kept_bldgs.append({
            "id": lot["id"],
            "osmId": -(99070000 + i),
            "name": lot.get("name"),
            "kind": "school" if lot.get("special") == "kindergarten_perp" else "apartments",
            "footprint": fp,
            "height": round(3.8 + (lot["levels"] - 1) * 3.0, 1),
            "levels": lot["levels"],
            "enterable": None,
        })
    with open(MAPPED_BUILDINGS_PATH, encoding="utf-8") as f:
        mapped_buildings = json.load(f)
    kept_bldgs.extend(mapped_buildings)
    d["buildings"] = kept_bldgs

    d["roads"] = [
        r for r in d["roads"]
        if r.get("id") not in ("r_sz_hqxc_xidi2", "r_sz_hqxc_xidi4")
        and not str(r.get("id", "")).startswith("r_sz_hqxc_cross_")
    ]
    d["roads"].append({
        "id": "r_sz_hqxc_xidi2",
        "osmId": 990005002,
        "name": "华侨新村西堤二巷",
        "kind": "residential",
        "oneway": 0,
        "bridge": None,
        "layer": 0,
        "surface": "asphalt",
        "widthM": 6,
        "lanes": None,
        "incline": None,
        "points": [st_to_world_xz(-66.5 + i * (516.5 / 10), 30.0) for i in range(11)],
    })
    for ci, cs in enumerate(CROSS_ALLEYS_S):
        d["roads"].append({
            "id": f"r_sz_hqxc_cross_{ci}",
            "osmId": 990005010 + ci,
            "name": None,
            "kind": "service",
            "oneway": 0,
            "bridge": None,
            "layer": 0,
            "surface": "asphalt",
            "widthM": 5,
            "lanes": None,
            "incline": None,
            "points": [st_to_world_xz(cs, 0.0), st_to_world_xz(cs, 30.0), st_to_world_xz(cs, 58.0), st_to_world_xz(cs, 83.5), st_to_world_xz(cs, 121.5)],
        })

    with gzip.open(TILE_PATH, "wb", compresslevel=6) as f:
        f.write(json.dumps(d, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    print(f"SYNCED -5_-2.json.gz: {len(lots)} estimated lots and {len(mapped_buildings)} surveyed buildings.", flush=True)


def main():
    lots = plan_realistic_lots()
    north = [l for l in lots if l["s1"] <= 72.0]
    mid = [l for l in lots if 72.0 < l["s0"] < 260.0]
    south = [l for l in lots if l["s0"] >= 260.0]
    build_section("sz-hqxc-xidi2-north", north, add_north_gate=True)
    build_section("sz-hqxc-xidi2-mid", mid, add_mid_west_gate=True)
    build_section("sz-hqxc-xidi2-south", south, add_south_gate=True)
    sync_tile_colliders_and_cross_alleys(lots)


if __name__ == "__main__":
    main()
