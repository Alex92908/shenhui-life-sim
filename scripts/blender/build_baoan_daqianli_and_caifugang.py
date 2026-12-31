"""Build photorealistic UV-mapped multi-channel PBR Draco GLB landmarks for Shenzhen Bao'an:
  1. sz-baoan-daqianli.glb  — 宝安大仟里购物中心（真实多通道 PBR 幕墙/石材 + AAA 裸眼3D巨幕LED + 真实1F旗舰店橱窗 + 实拍榕树透明叶簇行道树）
  2. sz-baoan-caifugang.glb — 宝安财富港国际中心 & 财富港大酒店（99m + 72m 真实4通道写字楼玻璃幕墙 PBR + 裙楼LED + 实拍榕树绿植）

High-FPS PBR Architecture (7-8 Draw Calls, Draco compression level 6, ZERO low-poly origami trees!):
  - Real Polyhaven / AmbientCG multi-channel PBR textures (Albedo + Normal + Roughness + Metallic)
  - Real Nano Banana AAA LED billboard & studio botanical RGBA banyan leaf-card foliage (alpha cutout)
  - Real 2048x512 illuminated luxury retail storefront elevation atlas
  - Outward non-mirrored 3D Chinese signage merged directly into the chunk mesh

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_baoan_daqianli_and_caifugang.py
"""
import math
import os
import bpy
import bmesh

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
OUT_DIR = os.path.join(REPO_ROOT, "client/public/models/world/landmarks/pack100")
TEX_DAQ = os.path.join(REPO_ROOT, "scripts/blender/textures/daqianli")
TEX_AMB = os.path.join(REPO_ROOT, "client/public/textures/ambientcg")
TEX_PH = os.path.join(REPO_ROOT, "client/public/textures/polyhaven")
TEX_RES = os.path.join(REPO_ROOT, "client/public/textures/residence")
FONT_PATH = "/System/Library/Fonts/STHeiti Medium.ttc"
os.makedirs(OUT_DIR, exist_ok=True)


def load_img(path: str, colorspace="sRGB"):
    img = bpy.data.images.load(path, check_existing=True)
    try:
        img.colorspace_settings.name = colorspace
    except Exception:
        pass
    try:
        img.pack()
    except Exception:
        pass
    return img


def make_pbr_mat(
    name: str,
    diff_path=None,
    nor_path=None,
    rough_path=None,
    metal_path=None,
    tint=(1.0, 1.0, 1.0),
    metallic=0.05,
    roughness=0.5,
    emission_from_diff=0.0,
    emission_rgb=None,
    emission_strength=0.0,
    alpha_clip=False,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness

    if diff_path and os.path.exists(diff_path):
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = load_img(diff_path, "sRGB")
        if tint != (1.0, 1.0, 1.0):
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = 1.0
            mix.inputs[7].default_value = (*tint, 1.0)
            nt.links.new(tex.outputs["Color"], mix.inputs[6])
            nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
        else:
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if emission_from_diff > 0:
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = emission_from_diff
        if alpha_clip:
            nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
            mat.blend_method = "CLIP"
            mat.alpha_threshold = 0.42
            mat.use_backface_culling = False
    else:
        bsdf.inputs["Base Color"].default_value = (*tint, 1.0)
        if emission_rgb and emission_strength > 0:
            bsdf.inputs["Emission Color"].default_value = (*emission_rgb, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission_strength

    if rough_path and os.path.exists(rough_path):
        rtex = nt.nodes.new("ShaderNodeTexImage")
        rtex.image = load_img(rough_path, "Non-Color")
        nt.links.new(rtex.outputs["Color"], bsdf.inputs["Roughness"])

    if metal_path and os.path.exists(metal_path):
        mtex = nt.nodes.new("ShaderNodeTexImage")
        mtex.image = load_img(metal_path, "Non-Color")
        nt.links.new(mtex.outputs["Color"], bsdf.inputs["Metallic"])

    if nor_path and os.path.exists(nor_path):
        ntex = nt.nodes.new("ShaderNodeTexImage")
        ntex.image = load_img(nor_path, "Non-Color")
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = 0.65
        nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def add_uv_box(bm, uv_layer, x0, x1, y0, y1, z0, z1, mat_idx, uv_scale=0.12, exact_uv=False):
    """Create a watertight 6-face solid box with clean world-space box-projected UVs."""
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
    w = abs(x1 - x0)
    d = abs(y1 - y0)
    h = abs(z1 - z0)
    faces_spec = [
        ((bv[0], bv[1], tv[1], tv[0]), w, h),  # South (-Y)
        ((bv[1], bv[2], tv[2], tv[1]), d, h),  # East (+X)
        ((bv[2], bv[3], tv[3], tv[2]), w, h),  # North (+Y)
        ((bv[3], bv[0], tv[0], tv[3]), d, h),  # West (-X)
        ((tv[0], tv[1], tv[2], tv[3]), w, d),  # Top (+Z)
        ((bv[3], bv[2], bv[1], bv[0]), w, d),  # Bottom (-Z)
    ]
    for verts, fw, fh in faces_spec:
        try:
            f = bm.faces.new(verts)
            f.material_index = mat_idx
            u1 = 1.0 if exact_uv else max(0.25, fw * uv_scale)
            v1 = 1.0 if exact_uv else max(0.25, fh * uv_scale)
            uvs = ((0.0, 0.0), (u1, 0.0), (u1, v1), (0.0, v1))
            for loop, uv in zip(f.loops, uvs):
                loop[uv_layer].uv = uv
        except ValueError:
            pass


def add_uv_quad(bm, uv_layer, p0, p1, p2, p3, mat_idx, u0=0.0, v0=0.0, u1=1.0, v1=1.0):
    """Add a single double-precision UV-mapped quad (for LED screens, storefronts & botanical foliage cards)."""
    try:
        vs = [bm.verts.new(p0), bm.verts.new(p1), bm.verts.new(p2), bm.verts.new(p3)]
        f = bm.faces.new(vs)
        f.material_index = mat_idx
        for loop, uv in zip(f.loops, ((u0, v0), (u1, v0), (u1, v1), (u0, v1))):
            loop[uv_layer].uv = uv
    except ValueError:
        pass


def add_botanical_banyan_tree(bm, uv_layer, cx, cy, z0, height=6.8, radius=2.7, mat_planter=3, mat_bark=8, mat_foliage=6):
    """Build a realistic subtropical Shenzhen banyan tree using botanical alpha-cutout leaf-spray cards (ZERO origami spheres!)."""
    # 1. Granite planter curb + recessed dark soil bed
    add_uv_box(bm, uv_layer, cx - 1.4, cx + 1.4, cy - 1.4, cy + 1.4, z0, z0 + 0.46, mat_planter, uv_scale=0.5)
    add_uv_box(bm, uv_layer, cx - 1.18, cx + 1.18, cy - 1.18, cy + 1.18, z0 + 0.44, z0 + 0.52, mat_bark, uv_scale=0.8)

    # 2. Tapered multi-segment trunk + 3 natural upward boughs (octagonal cylinders, smooth look)
    trunk_h = height * 0.48
    segs = 8
    r_bot, r_top = 0.24, 0.14
    bot_ring, top_ring = [], []
    for k in range(segs):
        a = 2.0 * math.pi * k / segs
        bot_ring.append(bm.verts.new((cx + math.cos(a) * r_bot, cy + math.sin(a) * r_bot, z0 + 0.45)))
        top_ring.append(bm.verts.new((cx + math.cos(a) * r_top, cy + math.sin(a) * r_top, z0 + trunk_h)))
    for k in range(segs):
        kn = (k + 1) % segs
        try:
            f = bm.faces.new((bot_ring[k], bot_ring[kn], top_ring[kn], top_ring[k]))
            f.material_index = mat_bark
            f.smooth = True
            for loop, uv in zip(f.loops, ((k / segs, 0.0), ((k + 1) / segs, 0.0), ((k + 1) / segs, 2.0), (k / segs, 2.0))):
                loop[uv_layer].uv = uv
        except ValueError:
            pass
    # 3 splayed sub-branches
    for b_idx in range(3):
        ang = b_idx * 2.094 + 0.4
        bx = cx + math.cos(ang) * 0.72
        by = cy + math.sin(ang) * 0.72
        add_uv_box(bm, uv_layer, min(cx, bx) - 0.08, max(cx, bx) + 0.08, min(cy, by) - 0.08, max(cy, by) + 0.08, z0 + trunk_h * 0.76, z0 + trunk_h + 0.85, mat_bark, uv_scale=0.8)

    # 3. 18 criss-crossing organic botanical leaf-cluster cards (alpha-cutout photographic banyan sprays!)
    canopy_z = z0 + trunk_h + 0.55
    card_specs = [
        # Outer lush ring (8 angled outward sprays)
        *[(math.cos(i * math.pi / 4) * radius * 0.52, math.sin(i * math.pi / 4) * radius * 0.52,
           0.25 + (i % 2) * 0.35, i * math.pi / 4 + 0.3, 0.38, radius * 1.12) for i in range(8)],
        # Mid-upper full crown ring (6 angled sprays)
        *[(math.cos(i * math.pi / 3 + 0.25) * radius * 0.30, math.sin(i * math.pi / 3 + 0.25) * radius * 0.30,
           1.05 + (i % 2) * 0.28, i * math.pi / 3 + 0.7, 0.52, radius * 1.05) for i in range(6)],
        # Top sunlit dome sprays (4 crossing cards)
        *[(math.cos(i * math.pi / 2) * radius * 0.14, math.sin(i * math.pi / 2) * radius * 0.14,
           1.75, i * math.pi / 2 + 0.4, 0.72, radius * 0.92) for i in range(4)],
    ]
    for ox, oy, oz, yaw, tilt, sz in card_specs:
        hw = sz * 0.52
        hh = sz * 0.52
        cy_z = canopy_z + oz
        # Local X (horizontal along card) & local Y (tilted up-and-out)
        ux, uy = math.cos(yaw), math.sin(yaw)
        vx, vy, vz = -math.sin(yaw) * math.sin(tilt), math.cos(yaw) * math.sin(tilt), math.cos(tilt)
        px, py = cx + ox, cy + oy
        p0 = (px - ux * hw - vx * hh * 0.35, py - uy * hw - vy * hh * 0.35, cy_z - vz * hh * 0.35)
        p1 = (px + ux * hw - vx * hh * 0.35, py + uy * hw - vy * hh * 0.35, cy_z - vz * hh * 0.35)
        p2 = (px + ux * hw + vx * hh * 0.85, py + uy * hw + vy * hh * 0.85, cy_z + vz * hh * 0.85)
        p3 = (px - ux * hw + vx * hh * 0.85, py - uy * hw + vy * hh * 0.85, cy_z + vz * hh * 0.85)
        add_uv_quad(bm, uv_layer, p0, p1, p2, p3, mat_foliage)


def add_street_lamp(bm, uv_layer, x, y, z0, mat_dark=8, mat_glow=7):
    add_uv_box(bm, uv_layer, x - 0.11, x + 0.11, y - 0.11, y + 0.11, z0, z0 + 0.45, mat_dark, uv_scale=0.5)
    add_uv_box(bm, uv_layer, x - 0.055, x + 0.055, y - 0.055, y + 0.055, z0 + 0.45, z0 + 5.8, mat_dark, uv_scale=0.5)
    add_uv_box(bm, uv_layer, x - 0.85, x + 0.85, y - 0.07, y + 0.07, z0 + 5.7, z0 + 5.86, mat_dark, uv_scale=0.5)
    add_uv_box(bm, uv_layer, x - 0.80, x - 0.30, y - 0.13, y + 0.13, z0 + 5.58, z0 + 5.70, mat_glow, exact_uv=True)
    add_uv_box(bm, uv_layer, x + 0.30, x + 0.80, y - 0.13, y + 0.13, z0 + 5.58, z0 + 5.70, mat_glow, exact_uv=True)


def add_3d_sign(bm, uv_layer, text: str, x: float, y: float, z: float, fx: float, fy: float, size: float, font_obj, mat_idx=7):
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
    vmap = {v.index: bm.verts.new(mw @ v.co) for v in tmp_bm.verts}
    for f in tmp_bm.faces:
        try:
            nf = bm.faces.new([vmap[v.index] for v in f.verts])
            nf.material_index = mat_idx
            for loop in nf.loops:
                loop[uv_layer].uv = (0.5, 0.5)
        except ValueError:
            pass
    tmp_bm.free()
    mdata = mesh_obj.data
    bpy.data.objects.remove(mesh_obj, do_unlink=True)
    bpy.data.meshes.remove(mdata)


def build_shared_materials(glass_kind="commercial"):
    """Build 9 lean photorealistic multi-channel PBR materials (7-9 Draw Calls total!)."""
    if glass_kind == "mall_wide":
        g_col = os.path.join(TEX_DAQ, "daqianli_curtain_glass.jpg")
        g_nor = None
        g_rgh = None
        g_met = None
    else:
        g_col = os.path.join(TEX_AMB, f"{glass_kind}_color.jpg")
        g_nor = os.path.join(TEX_AMB, f"{glass_kind}_normal.jpg")
        g_rgh = os.path.join(TEX_AMB, f"{glass_kind}_rough.jpg")
        g_met = os.path.join(TEX_AMB, f"{glass_kind}_metal.jpg")
    return [
        # 0: Warm Ivory Honed Travertine / Limestone Cladding (3-ch PBR)
        make_pbr_mat(
            "Mat_StoneCladding",
            diff_path=os.path.join(TEX_RES, "marble_01_diff.jpg"),
            nor_path=os.path.join(TEX_RES, "marble_01_nor.jpg"),
            rough_path=os.path.join(TEX_RES, "marble_01_rough.jpg"),
            tint=(0.95, 0.91, 0.84),
            metallic=0.06,
            roughness=0.45,
        ),
        # 1: Brushed Champagne-Gold Architectural Aluminum Fins
        make_pbr_mat(
            "Mat_ChampagneGold",
            nor_path=os.path.join(TEX_RES, "marble_01_nor.jpg"),
            tint=(0.82, 0.70, 0.50),
            metallic=0.76,
            roughness=0.22,
        ),
        # 2: Real 4-Channel Reflective Commercial / Office Glass Curtain Wall
        make_pbr_mat(
            "Mat_CurtainGlass",
            diff_path=g_col,
            nor_path=g_nor,
            rough_path=g_rgh,
            metal_path=g_met,
            tint=(0.84, 0.92, 1.0),
            metallic=0.65,
            roughness=0.14,
        ),
        # 3: Real 3-Channel Polyhaven Granite Plaza Pavers
        make_pbr_mat(
            "Mat_PlazaGranite",
            diff_path=os.path.join(TEX_PH, "pavers_diff.jpg"),
            nor_path=os.path.join(TEX_PH, "pavers_nor.jpg"),
            rough_path=os.path.join(TEX_PH, "pavers_rough.jpg"),
            tint=(0.86, 0.85, 0.83),
            metallic=0.04,
            roughness=0.62,
        ),
        # 4: Photorealistic Illuminated Luxury Retail Storefronts (2048x512 Atlas)
        make_pbr_mat(
            "Mat_Shopfronts",
            diff_path=os.path.join(TEX_DAQ, "daqianli_shopfronts.jpg"),
            metallic=0.12,
            roughness=0.18,
            emission_from_diff=0.58,
        ),
        # 5: AAA Nano Banana Naked-Eye 3D LED Commercial Billboard
        make_pbr_mat(
            "Mat_LedBillboard",
            diff_path=os.path.join(TEX_DAQ, "daqianli_led_screen_opt.jpg"),
            metallic=0.05,
            roughness=0.14,
            emission_from_diff=1.32,
        ),
        # 6: Real Studio Botanical Alpha-Cutout Subtropical Banyan Foliage
        make_pbr_mat(
            "Mat_BanyanFoliage",
            diff_path=os.path.join(TEX_DAQ, "banyan_foliage_cluster.png"),
            metallic=0.0,
            roughness=0.58,
            alpha_clip=True,
        ),
        # 7: Glowing Extruded 3D Brushed Gold Signage
        make_pbr_mat(
            "Mat_SignGold",
            tint=(1.0, 0.96, 0.84),
            metallic=0.35,
            roughness=0.16,
            emission_rgb=(1.0, 0.95, 0.80),
            emission_strength=1.05,
        ),
        # 8: Dark Architectural Bronze Frame / Tree Bark / Rooftop Mechanical
        make_pbr_mat(
            "Mat_DarkBronze",
            tint=(0.20, 0.19, 0.18),
            metallic=0.32,
            roughness=0.58,
        ),
    ]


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
        export_image_format="AUTO",
        export_jpeg_quality=84,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(
        f"BUILT PHOTOREAL PBR {slug}.glb: {len(mesh.polygons)} polys, "
        f"{os.path.getsize(out_path)/1024:.1f} KB | height={max(zs)-min_z:.1f}m, span={max(max(xs)-min(xs), max(ys)-min(ys)):.1f}m",
        flush=True,
    )


def build_baoan_daqianli():
    """Build true-to-life asymmetric terraced 'Urban Oasis' 宝安大仟里购物中心 + 坪洲A口连廊雨棚 + 宏发QCC错落双塔."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = build_shared_materials("mall_wide")
    font_obj = bpy.data.fonts.load(FONT_PATH) if os.path.exists(FONT_PATH) else None
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    # 1. Granite Commercial Plaza Deck + Sunken Metro Exit A Step-Terrace on SW corner
    add_uv_box(bm, uv_layer, -62, 62, -39, 39, 0.0, 0.22, 3, uv_scale=0.18)
    # Broad stepped granite amphitheater approach on SW plaza leading from Pingzhou Exit A
    for st in range(4):
        z_st = 0.22 + st * 0.22
        add_uv_box(bm, uv_layer, -48 + st * 0.8, -14, -37.5 + st * 1.1, -28.0, 0.22, z_st + 0.22, 3, uv_scale=0.22)
    # Sleek cantilevered Pingzhou Metro Exit A glass-and-champagne walkway canopy (SW plaza)
    add_uv_box(bm, uv_layer, -54, -22, -37.2, -31.8, 4.4, 4.75, 1, uv_scale=0.18)
    add_uv_box(bm, uv_layer, -53.2, -22.8, -36.6, -32.4, 4.75, 4.95, 2, uv_scale=0.12)
    for cx in (-51, -38, -25):
        add_uv_box(bm, uv_layer, cx - 0.28, cx + 0.28, -34.8, -34.2, 0.22, 4.45, 8, uv_scale=0.3)

    # 2. ASYMMETRIC Terraced "Urban Oasis" Mall Massing (NO symmetrical box!)
    # Base L1-L2 podium footprint spanning full width (-52..+50, -26..+28)
    add_uv_box(bm, uv_layer, -52.6, 50.6, -26.6, 28.6, 0.22, 0.42, 8, uv_scale=0.25)
    add_uv_box(bm, uv_layer, -52, 50, -26, 28, 0.42, 9.8, 0, uv_scale=0.10)
    add_uv_box(bm, uv_layer, -51.4, 49.4, -26.25, 28.25, 5.1, 9.6, 2, uv_scale=0.075)
    # Asymmetric stepping upper tiers: West side steps BACK dramatically to create lush green oasis terraces!
    tiers = [
        # (x0, x1, y0, y1, z0, z1)
        (-42, 50, -22.5, 28, 9.8, 14.4),   # L3 steps back 3.5m on South & 10m on West
        (-30, 50, -18.5, 28, 14.4, 19.0),  # L4 steps back another 4m on South & 12m on West
        (-16, 48, -14.5, 26, 19.0, 24.0),  # L5 crowning pavilion + skylight atrium on East-Center
    ]
    for x0, x1, y0, y1, z0, z1 in tiers:
        add_uv_box(bm, uv_layer, x0, x1, y0, y1, z0, z1, 0, uv_scale=0.10)
        add_uv_box(bm, uv_layer, x0 + 0.5, x1 - 0.5, y0 - 0.25, y1 + 0.25, z0 + 0.4, z1 - 0.3, 2, uv_scale=0.075)
        # Sweeping champagne-gold cantilevered terrace fascia + dark shadow soffit
        add_uv_box(bm, uv_layer, x0 - 1.2, x1 + 1.2, y0 - 1.3, y1 + 1.0, z0 - 0.16, z0, 8, uv_scale=0.2)
        add_uv_box(bm, uv_layer, x0 - 1.3, x1 + 1.3, y0 - 1.4, y1 + 1.1, z0, z0 + 0.72, 1, uv_scale=0.16)
    # Top L5 crown fascia + central glass skylight dome
    add_uv_box(bm, uv_layer, -17.4, 49.4, -15.8, 27.2, 24.0, 24.8, 1, uv_scale=0.16)
    add_uv_box(bm, uv_layer, -6, 28, -8, 12, 24.8, 28.4, 2, uv_scale=0.08)
    add_uv_box(bm, uv_layer, -6.8, 28.8, -8.8, 12.8, 28.4, 29.1, 1, uv_scale=0.18)

    # Lush "Urban Oasis" Terrace Botanical Trees planted right on the stepped L3 & L4 balconies!
    for tx, ty, tz in ((-46, -20, 9.8), (-46, -6, 9.8), (-36, -19, 14.4), (-23, -15, 19.0), (10, -16, 19.0)):
        add_botanical_banyan_tree(bm, uv_layer, tx, ty, tz, height=4.8, radius=1.95)

    # 2B. Asymmetric Hongfa QCC Skyline Towers behind Daqianli (NE 68m flagship tower + NW 50m stepped tower)
    for tx, ty0, ty1, tw, th in ((30.0, 8.0, 26.0, 11.5, 68.0), (-32.0, 12.0, 27.0, 10.0, 50.0)):
        add_uv_box(bm, uv_layer, tx - tw, tx + tw, ty0, ty1, 24.0, th, 0, uv_scale=0.10)
        add_uv_box(bm, uv_layer, tx - tw + 0.5, tx + tw - 0.5, ty0 - 0.3, ty1 + 0.3, 24.4, th - 1.2, 2, uv_scale=0.075)
        bz = 28.4
        while bz < th - 1.5:
            add_uv_box(bm, uv_layer, tx - tw - 0.8, tx + tw + 0.8, ty0 - 1.0, ty1 + 0.8, bz - 0.14, bz, 8, uv_scale=0.22)
            add_uv_box(bm, uv_layer, tx - tw - 0.9, tx + tw + 0.9, ty0 - 1.1, ty1 + 0.9, bz, bz + 0.46, 1, uv_scale=0.18)
            bz += 3.8
        add_uv_box(bm, uv_layer, tx - tw * 0.75, tx + tw * 0.75, ty0 + 2.0, ty1 - 2.0, th, th + 2.8, 8, uv_scale=0.2)

    # 3. Single Hero Corner L-Shaped Naked-Eye 3D LED Billboard wrapping the SE street corner (NOT duplicate twin symmetry!)
    add_uv_box(bm, uv_layer, 22.0, 50.8, -23.6, -22.5, 10.0, 23.2, 8, uv_scale=0.2)
    add_uv_quad(bm, uv_layer, (22.4, -23.66, 10.3), (50.4, -23.66, 10.3), (50.4, -23.66, 22.9), (22.4, -23.66, 22.9), 5)
    add_uv_box(bm, uv_layer, 50.2, 51.2, -23.2, -2.0, 10.0, 23.2, 8, uv_scale=0.2)
    add_uv_quad(bm, uv_layer, (51.26, -22.8, 10.3), (51.26, -2.4, 10.3), (51.26, -2.4, 22.9), (51.26, -22.8, 22.9), 5)

    # 4. Asymmetric Grand Recessed Glass Atrium Entrance (shifted slightly West-Center to align with Pingzhou A-Exit steps!)
    add_uv_box(bm, uv_layer, -14.0, 12.0, -26.7, -25.4, 0.42, 13.8, 2, uv_scale=0.08)
    for mx in (-9.0, -4.0, 1.0, 6.0):
        add_uv_box(bm, uv_layer, mx - 0.16, mx + 0.16, -26.9, -25.8, 0.42, 13.8, 8, uv_scale=0.3)
    # Dramatic cantilevered asymmetric entrance wing canopy
    add_uv_box(bm, uv_layer, -16.5, 15.5, -31.8, -25.2, 13.8, 15.2, 1, uv_scale=0.18)
    add_uv_box(bm, uv_layer, -16.0, 15.0, -31.4, -25.4, 13.55, 13.8, 8, uv_scale=0.22)
    add_uv_box(bm, uv_layer, -15.5, -13.6, -30.5, -25.5, 0.22, 14.0, 1, uv_scale=0.18)
    add_uv_box(bm, uv_layer, 11.8, 13.8, -30.5, -25.5, 0.22, 14.0, 1, uv_scale=0.18)

    # 5. Ground-Floor Illuminated Flagship Retail Storefronts (South, West & East)
    add_uv_quad(bm, uv_layer, (-50.5, -26.32, 0.35), (-16.0, -26.32, 0.35), (-16.0, -26.32, 4.88), (-50.5, -26.32, 4.88), 4)
    add_uv_quad(bm, uv_layer, (14.2, -26.32, 0.35), (49.0, -26.32, 0.35), (49.0, -26.32, 4.88), (14.2, -26.32, 4.88), 4)
    add_uv_box(bm, uv_layer, -51.0, -15.8, -29.2, -26.2, 4.65, 4.92, 8, uv_scale=0.25)
    add_uv_box(bm, uv_layer, 14.0, 49.5, -29.2, -26.2, 4.65, 4.92, 8, uv_scale=0.25)
    add_uv_quad(bm, uv_layer, (-52.32, 24.0, 0.35), (-52.32, -24.0, 0.35), (-52.32, -24.0, 4.88), (-52.32, 24.0, 4.88), 4)
    add_uv_quad(bm, uv_layer, (50.32, -24.0, 0.35), (50.32, 24.0, 0.35), (50.32, 24.0, 4.88), (50.32, -24.0, 4.88), 4)

    # 6. Street-level Botanical Banyan Trees & Boulevard Lamps
    for tx, ty in ((-56, -34), (-19, -35), (18, -35), (36, -35), (55, -34), (-57, -14), (-57, 12), (55, -14), (55, 12)):
        add_botanical_banyan_tree(bm, uv_layer, tx, ty, 0.22, height=6.8, radius=2.70)
    for lx, ly in ((-46, -36), (-14, -36), (14, -36), (46, -36), (-57, 0), (55, 0)):
        add_street_lamp(bm, uv_layer, lx, ly, 0.22)

    # 7. Outward 3D Chinese Signage
    add_3d_sign(bm, uv_layer, "宝安大仟里", 12.0, -15.9, 25.0, 0.0, -1.0, 3.3, font_obj)
    add_3d_sign(bm, uv_layer, "大仟里购物中心", -1.0, -32.0, 14.0, 0.0, -1.0, 1.45, font_obj)
    add_3d_sign(bm, uv_layer, "坪洲地铁 A口", -38.0, -37.35, 4.45, 0.0, -1.0, 0.95, font_obj)
    add_3d_sign(bm, uv_layer, "盒马鲜生 · 上河坊", 51.4, 8.0, 19.6, 1.0, 0.0, 1.6, font_obj)

    finalize_and_export("sz-baoan-daqianli", bm, mats)


def build_baoan_caifugang():
    """Build photorealistic UV-mapped PBR 宝安财富港国际中心 & 财富港大酒店."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = build_shared_materials("office")
    font_obj = bpy.data.fonts.load(FONT_PATH) if os.path.exists(FONT_PATH) else None
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    # 1. Polyhaven Granite Plaza + 4-story Commercial Podium (96m x 64m)
    add_uv_box(bm, uv_layer, -48, 48, -32, 32, 0.0, 0.22, 3, uv_scale=0.18)
    add_uv_box(bm, uv_layer, -42, 42, -22, 22, 0.22, 16.0, 0, uv_scale=0.12)
    add_uv_box(bm, uv_layer, -42.6, 42.6, -22.6, 22.6, 15.8, 16.6, 1, uv_scale=0.16)
    add_uv_quad(bm, uv_layer, (-40.0, -22.26, 0.30), (-14.0, -22.26, 0.30), (-14.0, -22.26, 4.8), (-40.0, -22.26, 4.8), 4)
    add_uv_quad(bm, uv_layer, (14.0, -22.26, 0.30), (40.0, -22.26, 0.30), (40.0, -22.26, 4.8), (14.0, -22.26, 4.8), 4)
    add_uv_box(bm, uv_layer, -12, 12, -27.5, -21.8, 5.2, 6.0, 1, uv_scale=0.2)
    # Podium LED Billboard
    add_uv_box(bm, uv_layer, -41.5, -23.0, -22.8, -22.1, 6.4, 15.2, 8, uv_scale=0.2)
    add_uv_quad(bm, uv_layer, (-41.2, -22.86, 6.6), (-23.3, -22.86, 6.6), (-23.3, -22.86, 15.0), (-41.2, -22.86, 15.0), 5)

    # 2. Main 99m Grade-A Office Tower (财富港国际中心 D座) with real 4-ch office curtain glass
    add_uv_box(bm, uv_layer, -34, -4, -14, 16, 16.0, 94.0, 2, uv_scale=0.11)
    for cx0, cx1 in ((-34.5, -31.5), (-6.5, -3.5)):
        for cy0, cy1 in ((-14.5, -11.5), (13.5, 16.5)):
            add_uv_box(bm, uv_layer, cx0, cx1, cy0, cy1, 16.0, 97.5, 0, uv_scale=0.14)
    for z_band in (36.0, 58.0, 78.0, 94.0):
        add_uv_box(bm, uv_layer, -34.6, -3.4, -14.6, 16.6, z_band, z_band + 1.4, 1, uv_scale=0.16)
    add_uv_box(bm, uv_layer, -32, -6, -12, 14, 95.4, 99.0, 8, uv_scale=0.18)

    # 3. Sister 72m Tower (财富港大酒店 / B座)
    add_uv_box(bm, uv_layer, 8, 36, -13, 15, 16.0, 68.5, 2, uv_scale=0.11)
    for cx0, cx1 in ((7.5, 10.5), (33.5, 36.5)):
        for cy0, cy1 in ((-13.5, -10.5), (12.5, 15.5)):
            add_uv_box(bm, uv_layer, cx0, cx1, cy0, cy1, 16.0, 71.0, 1, uv_scale=0.14)
    for z_band in (34.0, 52.0, 68.5):
        add_uv_box(bm, uv_layer, 7.4, 36.6, -13.6, 15.6, z_band, z_band + 1.3, 1, uv_scale=0.16)
    add_uv_box(bm, uv_layer, 10, 34, -11, 13, 69.8, 72.4, 8, uv_scale=0.18)

    # 4. Botanical Banyan Street Trees & Lamps
    for tx, ty in ((-43, -28), (-22, -29), (22, -29), (43, -28), (-44, 0), (44, 0)):
        add_botanical_banyan_tree(bm, uv_layer, tx, ty, 0.22, height=6.4, radius=2.5)
    for lx, ly in ((-33, -29), (33, -29), (-44, -14), (44, -14)):
        add_street_lamp(bm, uv_layer, lx, ly, 0.22)

    # 5. Outward 3D Chinese Signage
    add_3d_sign(bm, uv_layer, "财富港国际中心", -19.0, -14.8, 95.8, 0.0, -1.0, 2.8, font_obj)
    add_3d_sign(bm, uv_layer, "财富港国际中心", -19.0, 16.8, 95.8, 0.0, 1.0, 2.8, font_obj)
    add_3d_sign(bm, uv_layer, "财富港大酒店", 22.0, -13.8, 70.0, 0.0, -1.0, 2.4, font_obj)
    add_3d_sign(bm, uv_layer, "财富港国际中心", 0.0, -27.65, 5.4, 0.0, -1.0, 1.25, font_obj)

    finalize_and_export("sz-baoan-caifugang", bm, mats)


if __name__ == "__main__":
    build_baoan_daqianli()
    build_baoan_caifugang()
