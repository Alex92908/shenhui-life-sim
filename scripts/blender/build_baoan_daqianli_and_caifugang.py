"""Build 1:1 Blender Draco GLB landmarks for Shenzhen Bao'an Xixiang/Pingzhou:
  1. sz-baoan-daqianli.glb  — 宝安大仟里购物中心（宏发QCC前城 16万㎡ 旗舰Mall：5层退台香槟金流线立面 + 挑高玻璃中庭入口 + 空中花园天台 + 3D楼名）
  2. sz-baoan-caifugang.glb — 宝安财富港国际中心（海城路×宝源路 99m 实测高度甲级双塔写字楼 + 财富港大酒店 + 4层滨海商业裙楼 + 3D冠顶标牌）

Follows the 4-Draw-Call 60-120 FPS Watertight Solid Neighborhood Template (SKILL.md §5):
  - Exact 4 materials per GLB (Mat_Opaque_VC, Mat_Reflective_VC, Mat_ShopGlow, Mat_SignGold)
  - 100% closed 6-face watertight solid boxes (ZERO paper-thin walls!)
  - Outward non-mirrored 3D Chinese signs (yaw = atan2(fx, -fy)) merged directly into the chunk mesh
  - Draco compression level 6

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_baoan_daqianli_and_caifugang.py
"""
import math
import os
import bpy
import bmesh

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
OUT_DIR = os.path.join(REPO_ROOT, "client/public/models/world/landmarks/pack100")
FONT_PATH = "/System/Library/Fonts/STHeiti Medium.ttc"
os.makedirs(OUT_DIR, exist_ok=True)

PALETTE = {
    0:  (0, (0.90, 0.87, 0.81)),  # Ivory_Limestone
    1:  (0, (0.82, 0.72, 0.56)),  # Champagne_Gold_Fin
    2:  (0, (0.28, 0.32, 0.38)),  # Dark_Architectural_Trim
    3:  (0, (0.68, 0.70, 0.73)),  # Plaza_Granite
    4:  (0, (0.30, 0.33, 0.37)),  # Roof_Dark
    5:  (1, (0.13, 0.25, 0.38)),  # Curtain_Glass_Blue
    6:  (2, (0.98, 0.88, 0.66)),  # Atrium_WarmGlow
    7:  (1, (0.80, 0.84, 0.88)),  # Brushed_Steel
    8:  (0, (0.10, 0.50, 0.30)),  # Accent_Green
    9:  (0, (0.76, 0.16, 0.16)),  # Accent_Red
    10: (0, (0.88, 0.60, 0.14)),  # Accent_Amber
    11: (0, (0.14, 0.48, 0.76)),  # Accent_OceanBlue
    12: (0, (0.24, 0.66, 0.32)),  # SkyGarden_Lawn
    13: (3, (1.00, 0.96, 0.84)),  # Sign_GoldText (3D signage)
}


def make_vc_mat(name: str, metallic=0.0, roughness=0.52, emission_rgb=None, emission_strength=0.0):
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


def paint_face(f, col_layer, rgba):
    for loop in f.loops:
        loop[col_layer] = rgba


def add_solid_box(bm, col_layer, x0, x1, y0, y1, z0, z1, pal_idx):
    mat_idx, rgb = PALETTE[pal_idx]
    rgba = (rgb[0], rgb[1], rgb[2], 1.0)
    bv = [
        bm.verts.new((x0, y0, z0)),
        bm.verts.new((x1, y0, z0)),
        bm.verts.new((x1, y1, z0)),
        bm.verts.new((x0, y1, z0)),
    ]
    tv = [
        bm.verts.new((x0, y0, z1)),
        bm.verts.new((x1, y0, z1)),
        bm.verts.new((x1, y1, z1)),
        bm.verts.new((x0, y1, z1)),
    ]
    for verts in (
        (bv[0], bv[1], tv[1], tv[0]),
        (bv[1], bv[2], tv[2], tv[1]),
        (bv[2], bv[3], tv[3], tv[2]),
        (bv[3], bv[0], tv[0], tv[3]),
        (tv[0], tv[1], tv[2], tv[3]),
        (bv[3], bv[2], bv[1], bv[0]),
    ):
        try:
            f = bm.faces.new(verts)
            f.material_index = mat_idx
            paint_face(f, col_layer, rgba)
        except ValueError:
            pass


def add_3d_sign(bm, col_layer, text: str, x: float, y: float, z: float, fx: float, fy: float, size: float, font_obj):
    bpy.ops.object.text_add(location=(x, y, z))
    txt_obj = bpy.context.active_object
    txt_obj.data.body = text
    if font_obj is not None:
        txt_obj.data.font = font_obj
    txt_obj.data.size = size
    txt_obj.data.extrude = 0.08
    txt_obj.data.align_x = "CENTER"
    txt_obj.data.align_y = "BOTTOM"
    txt_obj.data.resolution_u = 1
    yaw = math.atan2(fx, -fy)
    txt_obj.rotation_euler = (math.pi * 0.5, 0.0, yaw)
    bpy.context.view_layer.objects.active = txt_obj
    bpy.ops.object.convert(target="MESH")
    mesh_obj = bpy.context.active_object

    tmp_bm = bmesh.new()
    tmp_bm.from_mesh(mesh_obj.data)
    bmesh.ops.dissolve_limit(tmp_bm, angle_limit=0.09, verts=tmp_bm.verts[:], edges=tmp_bm.edges[:])
    bmesh.ops.triangulate(tmp_bm, faces=tmp_bm.faces[:])

    mw = mesh_obj.matrix_world
    mat_idx, rgb = PALETTE[13]
    rgba = (rgb[0], rgb[1], rgb[2], 1.0)
    vmap = {v.index: bm.verts.new(mw @ v.co) for v in tmp_bm.verts}
    for f in tmp_bm.faces:
        try:
            nf = bm.faces.new([vmap[v.index] for v in f.verts])
            nf.material_index = mat_idx
            paint_face(nf, col_layer, rgba)
        except ValueError:
            pass
    tmp_bm.free()
    mdata = mesh_obj.data
    bpy.data.objects.remove(mesh_obj, do_unlink=True)
    bpy.data.meshes.remove(mdata)


def finalize_and_export(slug: str, bm, mats):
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
    cx, cy, min_z = 0.5 * (min(xs) + max(xs)), 0.5 * (min(ys) + max(ys)), min(zs)
    for v in mesh.vertices:
        v.co.x -= cx
        v.co.y -= cy
        v.co.z -= min_z
    mesh.update()

    out_path = os.path.join(OUT_DIR, f"{slug}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(
        f"BUILT {slug}.glb (4 DRAW CALLS): {len(mesh.polygons)} polys, "
        f"{os.path.getsize(out_path)/1024:.1f} KB | height={max(zs)-min_z:.1f}m, span={max(max(xs)-min(xs), max(ys)-min(ys)):.1f}m",
        flush=True,
    )


def build_baoan_daqianli():
    """Build 宝安大仟里购物中心 (16万㎡ terraced champagne-gold flagship mall)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = [
        make_vc_mat("Mat_Opaque_VC", metallic=0.05, roughness=0.48),
        make_vc_mat("Mat_Reflective_VC", metallic=0.72, roughness=0.14),
        make_vc_mat("Mat_ShopGlow", metallic=0.08, roughness=0.20, emission_rgb=(0.98, 0.86, 0.62), emission_strength=0.55),
        make_vc_mat("Mat_SignGold", metallic=0.25, roughness=0.18, emission_rgb=(1.0, 0.95, 0.80), emission_strength=0.92),
    ]
    font_obj = bpy.data.fonts.load(FONT_PATH) if os.path.exists(FONT_PATH) else None
    bm = bmesh.new()
    col = bm.loops.layers.color.new("Col")

    # 1. Granite sunken/entry plaza deck (116m x 72m)
    add_solid_box(bm, col, -58, 58, -36, 36, 0.0, 0.22, 3)

    # 2. Main 5-story terraced flagship mall body (25m tall)
    add_solid_box(bm, col, -52, 52, -26, 28, 0.22, 23.5, 0)
    # Terraced upper setback wing + rooftop sky garden
    add_solid_box(bm, col, -46, 46, -20, 24, 23.5, 25.4, 4)
    add_solid_box(bm, col, -38, 38, -14, 18, 25.4, 25.8, 12)  # Rooftop sky-garden lawn
    # Central skylight glass atrium pavilion on roof
    add_solid_box(bm, col, -16, 16, -8, 10, 25.4, 28.6, 5)
    add_solid_box(bm, col, -16.6, 16.6, -8.6, 10.6, 28.6, 29.2, 1)

    # 3. Signature champagne-gold horizontal cantilevered ribbon fins (5 tiers)
    for fl in range(5):
        z0 = 4.8 + fl * 4.5
        out = 1.15 if fl % 2 == 0 else 0.70
        add_solid_box(bm, col, -52 - out, 52 + out, -26 - out, 28 + out, z0, z0 + 0.68, 1)
        # Continuous dark architectural curtain-glass bands between fins
        if fl < 4:
            for seg_x in range(-44, 45, 16):
                if abs(seg_x) < 12 and fl < 3:
                    continue  # Leave space for grand main atrium
                add_solid_box(bm, col, seg_x - 6.2, seg_x + 6.2, -26.2, -25.6, z0 + 0.9, z0 + 4.1, 5)
                add_solid_box(bm, col, seg_x - 6.2, seg_x + 6.2, 27.6, 28.2, z0 + 0.9, z0 + 4.1, 5)

    # 4. Grand 3-story recessed glass atrium entrance facing South (-Y) & East (+X)
    add_solid_box(bm, col, -14, 14, -26.8, -25.4, 0.22, 14.2, 6)
    add_solid_box(bm, col, -15.5, -13.5, -29.5, -25.5, 0.22, 15.0, 1)
    add_solid_box(bm, col, 13.5, 15.5, -29.5, -25.5, 0.22, 15.0, 1)
    add_solid_box(bm, col, -16.2, 16.2, -30.2, -25.2, 14.2, 15.8, 1)
    # Ground floor flagship retail storefronts (warm glowing windows + colorful tenant signs)
    for sx, spal in ((-38, 11), (-24, 9), (24, 8), (38, 10)):
        add_solid_box(bm, col, sx - 5.5, sx + 5.5, -26.25, -25.6, 0.35, 4.1, 6)
        add_solid_box(bm, col, sx - 5.8, sx + 5.8, -26.6, -25.8, 4.1, 4.85, spal)

    # 5. Outward non-mirrored 3D Chinese Signage
    add_3d_sign(bm, col, "宝安大仟里", 0.0, -26.8, 24.4, 0.0, -1.0, 3.2, font_obj)
    add_3d_sign(bm, col, "大仟里购物中心", 0.0, -30.35, 14.55, 0.0, -1.0, 1.35, font_obj)
    add_3d_sign(bm, col, "宝安大仟里", 0.0, 28.9, 24.4, 0.0, 1.0, 2.8, font_obj)
    add_3d_sign(bm, col, "盒马鲜生 · 寻夜巷", 53.3, 0.0, 19.2, 1.0, 0.0, 1.8, font_obj)

    finalize_and_export("sz-baoan-daqianli", bm, mats)


def build_baoan_caifugang():
    """Build 宝安财富港国际中心 (99m iconic Grade-A twin-tower complex + 财富港大酒店)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = [
        make_vc_mat("Mat_Opaque_VC", metallic=0.06, roughness=0.46),
        make_vc_mat("Mat_Reflective_VC", metallic=0.76, roughness=0.12),
        make_vc_mat("Mat_ShopGlow", metallic=0.08, roughness=0.20, emission_rgb=(0.98, 0.88, 0.68), emission_strength=0.52),
        make_vc_mat("Mat_SignGold", metallic=0.25, roughness=0.18, emission_rgb=(1.0, 0.96, 0.84), emission_strength=0.92),
    ]
    font_obj = bpy.data.fonts.load(FONT_PATH) if os.path.exists(FONT_PATH) else None
    bm = bmesh.new()
    col = bm.loops.layers.color.new("Col")

    # 1. Waterfront granite plaza + 4-story commercial podium (96m x 64m, 16m tall)
    add_solid_box(bm, col, -48, 48, -32, 32, 0.0, 0.22, 3)
    add_solid_box(bm, col, -42, 42, -22, 22, 0.22, 16.0, 0)
    add_solid_box(bm, col, -42.6, 42.6, -22.6, 22.6, 15.8, 16.6, 1)
    # Podium glowing retail colonnade & drop-off canopy
    for sx in range(-32, 33, 16):
        add_solid_box(bm, col, sx - 6.0, sx + 6.0, -22.2, -21.6, 0.4, 5.0, 6)
        add_solid_box(bm, col, sx - 6.0, sx + 6.0, -22.2, -21.6, 6.2, 14.4, 5)
    add_solid_box(bm, col, -12, 12, -27.5, -21.8, 5.2, 6.0, 7)

    # 2. Main 99m Grade-A Office Tower (财富港国际中心 D座, x ∈ [-34, -4], y ∈ [-14, 16])
    add_solid_box(bm, col, -34, -4, -14, 16, 16.0, 94.0, 5)
    # Crisp architectural stone corner piers & horizontal mechanical bands
    for cx0, cx1 in ((-34.5, -31.5), (-6.5, -3.5)):
        for cy0, cy1 in ((-14.5, -11.5), (13.5, 16.5)):
            add_solid_box(bm, col, cx0, cx1, cy0, cy1, 16.0, 97.5, 0)
    for z_band in (36.0, 58.0, 78.0, 94.0):
        add_solid_box(bm, col, -34.6, -3.4, -14.6, 16.6, z_band, z_band + 1.4, 7)
    # Crowned illuminated penthouse frame reaching exact 99.0m
    add_solid_box(bm, col, -32, -6, -12, 14, 95.4, 99.0, 2)
    add_solid_box(bm, col, -30, -8, -10, 12, 98.6, 99.1, 4)

    # 3. Sister 72m Tower (财富港大酒店 / B座, x ∈ [8, 36], y ∈ [-13, 15])
    add_solid_box(bm, col, 8, 36, -13, 15, 16.0, 68.5, 5)
    for cx0, cx1 in ((7.5, 10.5), (33.5, 36.5)):
        for cy0, cy1 in ((-13.5, -10.5), (12.5, 15.5)):
            add_solid_box(bm, col, cx0, cx1, cy0, cy1, 16.0, 71.0, 1)
    for z_band in (34.0, 52.0, 68.5):
        add_solid_box(bm, col, 7.4, 36.6, -13.6, 15.6, z_band, z_band + 1.3, 1)
    add_solid_box(bm, col, 10, 34, -11, 13, 69.8, 72.4, 2)

    # 4. Outward non-mirrored 3D Chinese Signage on crowns & podium
    add_3d_sign(bm, col, "财富港国际中心", -19.0, -14.8, 95.8, 0.0, -1.0, 2.8, font_obj)
    add_3d_sign(bm, col, "财富港国际中心", -19.0, 16.8, 95.8, 0.0, 1.0, 2.8, font_obj)
    add_3d_sign(bm, col, "财富港大酒店", 22.0, -13.8, 70.0, 0.0, -1.0, 2.4, font_obj)
    add_3d_sign(bm, col, "财富港国际中心", 0.0, -27.65, 5.4, 0.0, -1.0, 1.25, font_obj)

    finalize_and_export("sz-baoan-caifugang", bm, mats)


if __name__ == "__main__":
    build_baoan_daqianli()
    build_baoan_caifugang()
