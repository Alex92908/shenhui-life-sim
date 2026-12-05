"""Build 1:1 Blender Draco GLB neighborhoods for Shenzhen Bao'an Fuyong (福永):
  1. sz-fuyong-hospital.glb   — 深圳市宝安区福永人民医院（德丰路81号）：10F门诊综合楼 + 7F急诊住院双翼 + 玻璃连廊 + 急诊雨棚 + 医疗红十字 + 院区围墙与花园
  2. sz-fuyong-berlin-apt.glb — 福永柏林公寓所在小区（政丰北路73号 · 白石厦社区）：柏林公寓主楼及周边估算街区模型

Follows the 4-Draw-Call 60-120 FPS Watertight Solid Neighborhood Template (SKILL.md §5):
  - Exact 4 materials per GLB (Mat_Opaque_VC, Mat_Reflective_VC, Mat_ShopGlow, Mat_SignGold)
  - 100% closed 6-face watertight solid boxes (ZERO paper-thin walls!)
  - Outward non-mirrored 3D Chinese signs (yaw = atan2(fx, -fy)) merged directly into the chunk mesh
  - Draco compression level 6

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_fuyong_hospital_and_berlin.py
"""
import math
import os
import bpy
import bmesh

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
OUT_DIR = os.path.join(REPO_ROOT, "client/public/models/world/landmarks/pack100")
FONT_PATH = "/System/Library/Fonts/STHeiti Medium.ttc"
os.makedirs(OUT_DIR, exist_ok=True)

# 4-Draw-Call Vertex-Color Palette
PALETTE = {
    0:  (0, (0.91, 0.92, 0.94)),  # Hospital_IvoryWhite
    1:  (0, (0.86, 0.81, 0.72)),  # Apt_WarmCream
    2:  (0, (0.78, 0.66, 0.56)),  # Apt_Terracotta
    3:  (0, (0.64, 0.67, 0.71)),  # Concrete_Trim
    4:  (0, (0.32, 0.35, 0.39)),  # Roof_Dark
    5:  (1, (0.14, 0.25, 0.36)),  # Window_Glass
    6:  (2, (0.96, 0.86, 0.66)),  # Shop_WarmGlow
    7:  (1, (0.82, 0.85, 0.88)),  # Stainless_Steel
    8:  (0, (0.09, 0.48, 0.27)),  # Sign_Green
    9:  (0, (0.78, 0.14, 0.14)),  # Medical_Red / Sign_Red
    10: (0, (0.88, 0.58, 0.12)),  # Sign_Amber
    11: (0, (0.12, 0.48, 0.78)),  # Medical_Blue
    12: (0, (0.24, 0.66, 0.32)),  # Courtyard_Lawn
    13: (3, (1.00, 0.96, 0.84)),  # Sign_GoldText (3D signage)
}


def make_vc_mat(name: str, metallic=0.0, roughness=0.56, emission_rgb=None, emission_strength=0.0):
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
    """Add a 100% closed 6-face watertight solid box (never paper-thin!)."""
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
    """Build lightweight outward non-mirrored 3D Chinese lettering and merge into chunk bmesh."""
    bpy.ops.object.text_add(location=(x, y, z))
    txt_obj = bpy.context.active_object
    txt_obj.data.body = text
    if font_obj is not None:
        txt_obj.data.font = font_obj
    txt_obj.data.size = size
    txt_obj.data.extrude = 0.06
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


def build_fuyong_hospital():
    """Build 深圳市宝安区福永人民医院（德丰路81号）1:1 multi-wing campus."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = [
        make_vc_mat("Mat_Opaque_VC", metallic=0.0, roughness=0.54),
        make_vc_mat("Mat_Reflective_VC", metallic=0.66, roughness=0.18),
        make_vc_mat("Mat_ShopGlow", metallic=0.08, roughness=0.22, emission_rgb=(0.98, 0.92, 0.78), emission_strength=0.52),
        make_vc_mat("Mat_SignGold", metallic=0.22, roughness=0.20, emission_rgb=(1.0, 0.96, 0.84), emission_strength=0.90),
    ]
    font_obj = bpy.data.fonts.load(FONT_PATH) if os.path.exists(FONT_PATH) else None
    bm = bmesh.new()
    col = bm.loops.layers.color.new("Col")

    # 1. Campus plaza base & central healing courtyard lawn
    add_solid_box(bm, col, -44, 44, -34, 34, 0.0, 0.18, 3)
    add_solid_box(bm, col, -20, 20, -24, -10, 0.18, 0.28, 12)

    # 2. Main 10-Story Outpatient & Inpatient Complex (门诊综合大楼, 36m tall)
    add_solid_box(bm, col, -26, 26, 0, 18, 0.18, 34.5, 0)
    add_solid_box(bm, col, -26.5, 26.5, -0.4, 18.4, 34.5, 36.0, 11)  # Medical blue crown band
    add_solid_box(bm, col, -25.2, 25.2, 0.8, 17.2, 35.8, 36.1, 4)    # Dark roof slab
    # Horizontal floor bands & curtain windows (10 floors)
    for fl in range(1, 10):
        z0 = 4.6 + (fl - 1) * 3.3
        add_solid_box(bm, col, -26.3, 26.3, -0.25, 18.25, z0 - 0.15, z0 + 0.18, 3)
        for wx in range(-22, 23, 6):
            add_solid_box(bm, col, wx - 2.1, wx + 2.1, -0.18, 0.12, z0 + 0.65, z0 + 2.45, 5)
            add_solid_box(bm, col, wx - 2.1, wx + 2.1, 17.88, 18.18, z0 + 0.65, z0 + 2.45, 5)
    # Grand ground-floor ambulance canopy & glowing lobby
    add_solid_box(bm, col, -12, 12, -5.8, 0.2, 4.2, 5.1, 11)
    add_solid_box(bm, col, -11, -10.2, -5.4, -4.6, 0.18, 4.2, 7)
    add_solid_box(bm, col, 10.2, 11, -5.4, -4.6, 0.18, 4.2, 7)
    add_solid_box(bm, col, -9.5, 9.5, -0.2, 0.4, 0.25, 4.0, 6)
    # Bold 3D Red Medical Cross on south facade (facing 德丰路 -Y)
    add_solid_box(bm, col, -0.75, 0.75, -0.45, -0.02, 29.0, 33.4, 9)
    add_solid_box(bm, col, -2.2, 2.2, -0.45, -0.02, 30.45, 31.95, 9)

    # 3. West Emergency Wing (急诊科大楼, 7F, 24m) + East Inpatient Wing (住院部, 7F, 24m)
    for sx, wing_label in ((-34, "急诊科"), (34, "住院部")):
        add_solid_box(bm, col, sx - 8.5, sx + 8.5, -14, 14, 0.18, 23.5, 0)
        add_solid_box(bm, col, sx - 8.8, sx + 8.8, -14.3, 14.3, 23.5, 24.6, 11)
        for fl in range(1, 7):
            z0 = 4.2 + (fl - 1) * 3.2
            add_solid_box(bm, col, sx - 8.7, sx + 8.7, -14.15, 14.15, z0 - 0.12, z0 + 0.14, 3)
            for wy in (-9, -3, 3, 9):
                add_solid_box(bm, col, sx - 8.65, sx - 8.35, wy - 1.8, wy + 1.8, z0 + 0.6, z0 + 2.3, 5)
                add_solid_box(bm, col, sx + 8.35, sx + 8.65, wy - 1.8, wy + 1.8, z0 + 0.6, z0 + 2.3, 5)
        add_solid_box(bm, col, sx - 5.5, sx + 5.5, -14.15, -13.7, 0.25, 3.8, 6)
        add_3d_sign(bm, col, wing_label, sx, -14.42, 24.8, 0.0, -1.0, 1.8, font_obj)

    # 4. Elevated 2F/3F glass skybridges linking Main Building <-> West/East Wings
    for bx0, bx1 in ((-25.8, -25.2), (25.2, 25.8)):
        add_solid_box(bm, col, bx0 - 0.4, bx1 + 0.4, 3.0, 9.0, 7.2, 11.4, 5)
        add_solid_box(bm, col, bx0 - 0.4, bx1 + 0.4, 2.8, 9.2, 7.0, 7.35, 3)
        add_solid_box(bm, col, bx0 - 0.4, bx1 + 0.4, 2.8, 9.2, 11.35, 11.7, 11)

    # 5. Solid Perimeter Wall (0.56m thick) + Main Gate Archway along 德丰路 (-Y)
    add_solid_box(bm, col, -44, -8.5, -34, -33.4, 0.0, 2.2, 0)
    add_solid_box(bm, col, 8.5, 44, -34, -33.4, 0.0, 2.2, 0)
    add_solid_box(bm, col, -44, -43.4, -34, 34, 0.0, 2.2, 0)
    add_solid_box(bm, col, 43.4, 44, -34, 34, 0.0, 2.2, 0)
    add_solid_box(bm, col, -44, 44, 33.4, 34, 0.0, 2.2, 0)
    # Main entrance arch
    add_solid_box(bm, col, -9.2, -8.0, -34.4, -33.0, 0.0, 5.4, 0)
    add_solid_box(bm, col, 8.0, 9.2, -34.4, -33.0, 0.0, 5.4, 0)
    add_solid_box(bm, col, -9.6, 9.6, -34.6, -32.8, 5.0, 6.4, 11)

    # 6. Crisp outward non-mirrored 3D Chinese Signage
    add_3d_sign(bm, col, "宝安区福永人民医院", 0.0, -0.55, 36.2, 0.0, -1.0, 2.4, font_obj)
    add_3d_sign(bm, col, "门诊综合大楼", 0.0, -5.92, 4.35, 0.0, -1.0, 1.05, font_obj)
    add_3d_sign(bm, col, "福永人民医院", 0.0, -34.72, 5.25, 0.0, -1.0, 1.15, font_obj)

    finalize_and_export("sz-fuyong-hospital", bm, mats)


def build_fuyong_berlin_apt():
    """Build 福永柏林公寓所在小区（政丰北路73号 · 白石厦社区）street scene with approximate surrounding buildings."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = [
        make_vc_mat("Mat_Opaque_VC", metallic=0.0, roughness=0.56),
        make_vc_mat("Mat_Reflective_VC", metallic=0.66, roughness=0.18),
        make_vc_mat("Mat_ShopGlow", metallic=0.08, roughness=0.22, emission_rgb=(0.98, 0.84, 0.56), emission_strength=0.48),
        make_vc_mat("Mat_SignGold", metallic=0.22, roughness=0.20, emission_rgb=(1.0, 0.95, 0.80), emission_strength=0.88),
    ]
    font_obj = bpy.data.fonts.load(FONT_PATH) if os.path.exists(FONT_PATH) else None
    bm = bmesh.new()
    col = bm.loops.layers.color.new("Col")

    # 1. Estate courtyard base & central pocket garden
    add_solid_box(bm, col, -46, 46, -38, 38, 0.0, 0.14, 3)
    add_solid_box(bm, col, -16, 16, -12, 12, 0.14, 0.26, 12)
    # Paved courtyard paths connect the open gate to both residential rows.
    add_solid_box(bm, col, -3.2, 3.2, -38, 18.0, 0.14, 0.275, 3)
    add_solid_box(bm, col, -25.8, 25.8, -2.2, 2.2, 0.14, 0.275, 3)
    for side in (-1, 1):
        for offset in (-8.0, 7.0):
            left, right = sorted((side * 11.0, side * 15.2))
            add_solid_box(bm, col, left, right, offset - 1.2, offset + 1.2, 0.26, 0.48, 3)
            add_solid_box(bm, col, left + 0.16, right - 0.16, offset - 1.04, offset + 1.04, 0.48, 0.51, 12)

    # 2. 6 Watertight Solid Residential Buildings in courtyard layout:
    #    - 柏林公寓主楼 (south-west frontage facing 政丰北路, 8F)
    #    - Unlabelled surrounding housing (approximate layouts)
    buildings = [
        ("柏林公寓",     -28, -4, -33, -17, 8, 1, 9),
        (None,   6, 30, -33, -17, 7, 2, 8),
        (None, -42, -26, -10, 14, 7, 1, 10),
        (None,  26, 42, -10, 14, 7, 1, 8),
        (None, -30, -4,  18, 33, 8, 2, 10),
        (None,   6, 32,  18, 33, 6, 1, 9),
    ]

    for bname, x0, x1, y0, y1, levels, wall_pal, sign_pal in buildings:
        gf_h = 4.0 if bname == "柏林公寓" else 3.8
        fl_h = 3.0
        tot_h = gf_h + (levels - 1) * fl_h
        mx, my = 0.5 * (x0 + x1), 0.5 * (y0 + y1)

        # Ground floor shopfront core & glowing windows
        add_solid_box(bm, col, x0, x1, y0, y1, 0.14, gf_h, 3)
        add_solid_box(bm, col, x0 + 1.2, x1 - 1.2, y0 - 0.12, y0 + 0.15, 0.35, gf_h - 0.9, 6)
        add_solid_box(bm, col, x0 + 1.2, x1 - 1.2, y1 - 0.15, y1 + 0.12, 0.35, gf_h - 0.9, 6)
        # Vibrant saturated shopfront fascia signboards
        add_solid_box(bm, col, x0 + 0.4, x1 - 0.4, y0 - 0.38, y0 + 0.08, gf_h - 0.85, gf_h + 0.08, sign_pal)
        add_solid_box(bm, col, x0 + 0.4, x1 - 0.4, y1 - 0.08, y1 + 0.38, gf_h - 0.85, gf_h + 0.08, 8 if sign_pal != 8 else 10)

        # Main solid upper tower body
        add_solid_box(bm, col, x0, x1, y0, y1, gf_h, tot_h, wall_pal)

        # Floor ledges, recessed balconies, glass windows & stainless railings
        for fl in range(1, levels):
            fz0 = gf_h + (fl - 1) * fl_h
            add_solid_box(bm, col, x0 - 0.14, x1 + 0.14, y0 - 0.14, y1 + 0.14, fz0 - 0.07, fz0 + 0.08, 3)
            span_x = x1 - x0
            if span_x >= 18:
                for bx in (x0 + 4.5, mx, x1 - 4.5):
                    add_solid_box(bm, col, bx - 2.0, bx + 2.0, y0 - 0.55, y0 + 0.05, fz0 + 0.05, fz0 + 1.0, wall_pal)
                    add_solid_box(bm, col, bx - 2.0, bx + 2.0, y0 - 0.56, y0 - 0.44, fz0 + 1.0, fz0 + 1.15, 7)
                    add_solid_box(bm, col, bx - 1.6, bx + 1.6, y0 - 0.08, y0 + 0.10, fz0 + 0.95, fz0 + 2.55, 5)
                    add_solid_box(bm, col, bx - 1.6, bx + 1.6, y1 - 0.10, y1 + 0.08, fz0 + 0.95, fz0 + 2.55, 5)
            else:
                for by in (y0 + 5.0, my, y1 - 5.0):
                    add_solid_box(bm, col, x0 - 0.10, x0 + 0.08, by - 1.8, by + 1.8, fz0 + 0.95, fz0 + 2.55, 5)
                    add_solid_box(bm, col, x1 - 0.08, x1 + 0.10, by - 1.8, by + 1.8, fz0 + 0.95, fz0 + 2.55, 5)

        # Rooftop parapet + stairwell penthouse
        add_solid_box(bm, col, x0 + 0.3, x1 - 0.3, y0 + 0.3, y1 - 0.3, tot_h - 0.05, tot_h + 0.12, 4)
        add_solid_box(bm, col, x0, x1, y0, y0 + 0.32, tot_h, tot_h + 1.1, wall_pal)
        add_solid_box(bm, col, x0, x1, y1 - 0.32, y1, tot_h, tot_h + 1.1, wall_pal)
        add_solid_box(bm, col, x0, x0 + 0.32, y0 + 0.32, y1 - 0.32, tot_h, tot_h + 1.1, wall_pal)
        add_solid_box(bm, col, x1 - 0.32, x1, y0 + 0.32, y1 - 0.32, tot_h, tot_h + 1.1, wall_pal)
        add_solid_box(bm, col, mx - 2.0, mx + 2.0, my - 2.0, my + 2.0, tot_h, tot_h + 2.6, wall_pal)

        # Outward non-mirrored 3D rooftop & entrance signage
        if bname == "柏林公寓":
            add_3d_sign(bm, col, "柏林公寓", mx, y0 - 0.25, tot_h + 1.2, 0.0, -1.0, 2.0, font_obj)
            add_3d_sign(bm, col, "柏林公寓", mx, y0 - 0.46, gf_h - 0.65, 0.0, -1.0, 0.92, font_obj)

    # 3. Solid Estate Perimeter Wall (0.56m thick) + Main Gate & Guardhouse facing 政丰北路 (-Y)
    add_solid_box(bm, col, -46, -5.5, -38, -37.44, 0.0, 2.0, 1)
    add_solid_box(bm, col, 5.5, 46, -38, -37.44, 0.0, 2.0, 1)
    add_solid_box(bm, col, -46, -45.44, -38, 38, 0.0, 2.0, 1)
    add_solid_box(bm, col, 45.44, 46, -38, 38, 0.0, 2.0, 1)
    add_solid_box(bm, col, -46, 46, 37.44, 38, 0.0, 2.0, 1)
    # Main entrance archway & guardhouse
    add_solid_box(bm, col, -6.2, -5.2, -38.3, -37.1, 0.0, 4.9, 0)
    add_solid_box(bm, col, 5.2, 6.2, -38.3, -37.1, 0.0, 4.9, 0)
    add_solid_box(bm, col, -6.5, 6.5, -38.5, -36.9, 4.6, 5.8, 9)
    add_solid_box(bm, col, 6.4, 9.2, -37.2, -34.6, 0.0, 2.8, 11)

    finalize_and_export("sz-fuyong-berlin-apt", bm, mats)


if __name__ == "__main__":
    build_fuyong_hospital()
    build_fuyong_berlin_apt()
