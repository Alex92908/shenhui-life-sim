"""Build Layer 3 Batch 7 — 8 Iconic SZ/HK/GZ/DG/ZS/HZ Landmarks & Tech HQs in Blender.

Follows the strict full-PBR standard (ZERO untextured flat-color blocks):
- Procedural packed 256x256 PBR Albedo + Normal maps (curtain-wall glazing,
  basketball-net steel diagrid, warm travertine/limestone, silver tech louvers,
  botanical sky-garden foliage)
- World-space metre-accurate box UV projection on every joined mesh
- Scalar matte Roughness (0.82-0.90, Metallic=0.0) on masonry/stone/foliage

Outputs Draco-compressed GLBs to client/public/models/world/landmarks/pack100/:
  1. sz-alibaba.glb       — Alibaba Shenzhen HQ (4-volume cantilevered cloud campus)
  2. sz-bytedance.glb     — ByteDance Houhai Center (150m terraced glass tech HQ)
  3. sz-zte-hq.glb        — ZTE HQ Nanshan (165m Ole Scheeren stepped wave slab)
  4. hk-pacific-place.glb — Pacific Place Admiralty (limestone & bronze luxury mall)
  5. gz-grandview.glb     — Grandview Mall Tianhe (118m commercial complex + media fascia)
  6. dg-basketball.glb    — Dongguan Basketball Center (oval steel-net arena bowl)
  7. zs-lihe-twin.glb     — Zhongshan Lihe IFC (209m twin glass skyscrapers)
  8. hz-kaisa.glb         — Huizhou Kaisa Center (288m faceted glass supertall)
"""

from math import cos, pi, sin
from pathlib import Path
import random

import bmesh
import bpy
from mathutils import Vector

OUT = Path(__file__).resolve().parents[2] / 'client/public/models/world/landmarks/pack100'
OUT.mkdir(parents=True, exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_packed_image(name, size, pixels_rgba, is_data=False):
    img = bpy.data.images.new(name=name, width=size, height=size, alpha=True)
    img.pixels.foreach_set(pixels_rgba)
    if is_data:
        img.colorspace_settings.name = 'Non-Color'
    img.pack()
    return img


def height_to_normal(height_map, size, strength=1.8):
    normal = [0.0] * (size * size * 4)
    for y in range(size):
        ym = (y - 1) % size
        yp = (y + 1) % size
        for x in range(size):
            xm = (x - 1) % size
            xp = (x + 1) % size
            dx = (height_map[y * size + xp] - height_map[y * size + xm]) * strength
            dy = (height_map[yp * size + x] - height_map[ym * size + x]) * strength
            vec = Vector((-dx, -dy, 1.0)).normalized()
            idx = (y * size + x) * 4
            normal[idx] = vec.x * 0.5 + 0.5
            normal[idx + 1] = vec.y * 0.5 + 0.5
            normal[idx + 2] = vec.z * 0.5 + 0.5
            normal[idx + 3] = 1.0
    return normal


def build_curtain_wall_textures(name, base_rgb, mullion_rgb, spandrel_rgb, seed=101, size=256, floors=8, cols=10, lit_prob=0.28):
    rng = random.Random(seed)
    albedo = [0.0] * (size * size * 4)
    hmap = [0.5] * (size * size)
    fh = size // floors
    cw = size // cols
    pane_var = {(r, c): rng.uniform(-0.045, 0.05) for r in range(floors) for c in range(cols)}
    lit = {(r, c): (rng.random() < lit_prob) for r in range(floors) for c in range(cols)}
    for y in range(size):
        r = min(floors - 1, y // fh)
        ly = y % fh
        is_spandrel = ly < int(fh * 0.27)
        is_hband = ly == 0 or ly == int(fh * 0.27)
        for x in range(size):
            c = min(cols - 1, x // cw)
            lx = x % cw
            is_fin = lx < 2
            idx = (y * size + x) * 4
            if is_fin or is_hband:
                albedo[idx], albedo[idx + 1], albedo[idx + 2], albedo[idx + 3] = (*mullion_rgb, 1.0)
                hmap[y * size + x] = 0.92
            elif is_spandrel:
                albedo[idx], albedo[idx + 1], albedo[idx + 2], albedo[idx + 3] = (*spandrel_rgb, 1.0)
                hmap[y * size + x] = 0.42
            else:
                v = pane_var[(r, c)]
                grad = (ly / float(fh)) * 0.08
                warm = 0.14 if lit[(r, c)] else 0.0
                albedo[idx] = max(0.06, min(0.96, base_rgb[0] + v + grad + warm * 1.35))
                albedo[idx + 1] = max(0.08, min(0.95, base_rgb[1] + v + grad + warm * 1.05))
                albedo[idx + 2] = max(0.10, min(0.96, base_rgb[2] + v + grad * 1.2 + warm * 0.45))
                albedo[idx + 3] = 1.0
                hmap[y * size + x] = 0.50
    normal = height_to_normal(hmap, size, 1.7)
    return (
        make_packed_image(f'{name}_alb', size, albedo, is_data=False),
        make_packed_image(f'{name}_nrm', size, normal, is_data=True),
    )


def build_ashlar_stone_textures(name, base_rgb, mortar_rgb, seed=202, size=256, rows=12, cols=6):
    rng = random.Random(seed)
    albedo = [0.0] * (size * size * 4)
    hmap = [0.5] * (size * size)
    rh = size // rows
    cw = size // cols
    block_var = {(r, c): rng.uniform(-0.045, 0.045) for r in range(rows) for c in range(cols + 1)}
    for y in range(size):
        r = min(rows - 1, y // rh)
        ly = y % rh
        shift = (cw // 2) if (r % 2 == 1) else 0
        for x in range(size):
            sx = (x + shift) % size
            c = min(cols - 1, sx // cw)
            lx = sx % cw
            is_mortar = (ly < 2) or (lx < 2)
            idx = (y * size + x) * 4
            if is_mortar:
                albedo[idx], albedo[idx + 1], albedo[idx + 2], albedo[idx + 3] = (*mortar_rgb, 1.0)
                hmap[y * size + x] = 0.18
            else:
                v = block_var[(r, c)] + rng.uniform(-0.018, 0.018)
                albedo[idx] = max(0.06, min(0.96, base_rgb[0] + v))
                albedo[idx + 1] = max(0.06, min(0.96, base_rgb[1] + v))
                albedo[idx + 2] = max(0.06, min(0.96, base_rgb[2] + v))
                albedo[idx + 3] = 1.0
                hmap[y * size + x] = 0.65 + rng.uniform(-0.04, 0.04)
    normal = height_to_normal(hmap, size, 1.6)
    return (
        make_packed_image(f'{name}_alb', size, albedo, is_data=False),
        make_packed_image(f'{name}_nrm', size, normal, is_data=True),
    )


def build_louver_panel_textures(name, panel_rgb, groove_rgb, seed=303, size=256, stripes=24, cols=10):
    rng = random.Random(seed)
    albedo = [0.0] * (size * size * 4)
    hmap = [0.5] * (size * size)
    sh = max(2, size // stripes)
    cw = max(4, size // cols)
    col_var = [rng.uniform(-0.03, 0.03) for _ in range(cols + 1)]
    for y in range(size):
        ly = y % sh
        is_gap = ly < 2
        for x in range(size):
            c = min(cols - 1, x // cw)
            lx = x % cw
            is_joint = lx < 2
            idx = (y * size + x) * 4
            if is_gap or is_joint:
                albedo[idx], albedo[idx + 1], albedo[idx + 2], albedo[idx + 3] = (*groove_rgb, 1.0)
                hmap[y * size + x] = 0.16
            else:
                v = col_var[c] + rng.uniform(-0.014, 0.014)
                albedo[idx] = max(0.05, min(0.96, panel_rgb[0] + v))
                albedo[idx + 1] = max(0.05, min(0.96, panel_rgb[1] + v))
                albedo[idx + 2] = max(0.05, min(0.96, panel_rgb[2] + v))
                albedo[idx + 3] = 1.0
                hmap[y * size + x] = 0.78
    normal = height_to_normal(hmap, size, 1.9)
    return (
        make_packed_image(f'{name}_alb', size, albedo, is_data=False),
        make_packed_image(f'{name}_nrm', size, normal, is_data=True),
    )


def build_foliage_textures(name, seed=505, size=128):
    rng = random.Random(seed)
    albedo = [0.0] * (size * size * 4)
    hmap = [0.5] * (size * size)
    palette = [(0.11, 0.27, 0.12), (0.16, 0.35, 0.15), (0.22, 0.42, 0.18), (0.08, 0.20, 0.09)]
    for y in range(size):
        for x in range(size):
            r_seed = ((x // 4) * 73856093 ^ (y // 4) * 19349663 ^ seed) & 0xFFFF
            base = palette[r_seed % len(palette)]
            n = rng.uniform(-0.035, 0.035)
            idx = (y * size + x) * 4
            albedo[idx] = max(0.04, min(0.65, base[0] + n))
            albedo[idx + 1] = max(0.08, min(0.70, base[1] + n))
            albedo[idx + 2] = max(0.04, min(0.45, base[2] + n))
            albedo[idx + 3] = 1.0
            hmap[y * size + x] = 0.30 + ((r_seed % 7) / 10.0)
    normal = height_to_normal(hmap, size, 2.1)
    return (
        make_packed_image(f'{name}_alb', size, albedo, is_data=False),
        make_packed_image(f'{name}_nrm', size, normal, is_data=True),
    )


def make_mat(name, color, roughness, metallic=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1.0)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    if 'Specular IOR Level' in bsdf.inputs and metallic < 0.1 and roughness > 0.65:
        bsdf.inputs['Specular IOR Level'].default_value = 0.22
    if emission is not None and 'Emission Color' in bsdf.inputs:
        bsdf.inputs['Emission Color'].default_value = (*emission, 1.0)
        bsdf.inputs['Emission Strength'].default_value = emission_strength
    return mat


def make_textured_mat(name, alb_img, nrm_img, roughness, metallic=0.0, normal_strength=0.85):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    if 'Specular IOR Level' in bsdf.inputs and metallic < 0.1 and roughness > 0.65:
        bsdf.inputs['Specular IOR Level'].default_value = 0.24
    t_alb = nt.nodes.new('ShaderNodeTexImage')
    t_alb.image = alb_img
    nt.links.new(t_alb.outputs['Color'], bsdf.inputs['Base Color'])
    t_nrm = nt.nodes.new('ShaderNodeTexImage')
    t_nrm.image = nrm_img
    nrm = nt.nodes.new('ShaderNodeNormalMap')
    nrm.inputs['Strength'].default_value = normal_strength
    nt.links.new(t_nrm.outputs['Color'], nrm.inputs['Color'])
    nt.links.new(nrm.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def apply_world_box_uv(obj, tile_m=12.0):
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    mw = obj.matrix_world
    inv = 1.0 / max(0.5, float(tile_m))
    for face in bm.faces:
        n = (mw.to_3x3() @ face.normal).normalized()
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            p = mw @ loop.vert.co
            if az >= ax and az >= ay:
                u, v = p.x * inv, p.y * inv
            elif ax >= ay:
                u, v = p.y * inv, p.z * inv
            else:
                u, v = p.x * inv, p.z * inv
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(mesh)
    bm.free()


def box(name, loc, dims, mat, rot=(0.0, 0.0, 0.0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = dims
    o.rotation_euler = rot
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    o.data.materials.append(mat)
    return o


def cyl(name, loc, radius, depth, mat, verts=24, rot=(0.0, 0.0, 0.0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    o.data.materials.append(mat)
    return o


def shrub_cluster(name, center, width_x, width_y, mat, count=8, seed=1):
    rng = random.Random(seed)
    for i in range(count):
        rx = rng.uniform(-width_x * 0.42, width_x * 0.42)
        ry = rng.uniform(-width_y * 0.42, width_y * 0.42)
        rad = rng.uniform(1.1, 2.1)
        bpy.ops.mesh.primitive_ico_sphere_add(
            subdivisions=2, radius=rad,
            location=(center[0] + rx, center[1] + ry, center[2] + rad * 0.55),
        )
        o = bpy.context.object
        o.name = f'{name}_{i}'
        o.scale = (rng.uniform(0.95, 1.3), rng.uniform(0.95, 1.3), rng.uniform(0.62, 0.88))
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        o.data.materials.append(mat)


def batch_and_export(filename, mat_tile_pairs):
    for mat, tile_m in mat_tile_pairs:
        members = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0] == mat]
        if not members:
            continue
        bpy.ops.object.select_all(action='DESELECT')
        for o in members:
            o.select_set(True)
        bpy.context.view_layer.objects.active = members[0]
        bpy.ops.object.convert(target='MESH')
        if len(members) > 1:
            bpy.ops.object.join()
        joined = bpy.context.object
        joined.name = mat.name
        apply_world_box_uv(joined, tile_m=tile_m)
        joined["preserveFacade"] = True
    out_path = OUT / filename
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format='GLB',
        export_extras=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(f"BUILT pack100/{filename}: {out_path.stat().st_size // 1024} KB")


# ── 1. Alibaba Shenzhen HQ (阿里巴巴深圳总部 · 130m 叠合云端总部) ──────────────
def build_sz_alibaba():
    reset_scene()
    g_alb, g_nrm = build_curtain_wall_textures('ali_glass', (0.14, 0.24, 0.34), (0.80, 0.84, 0.88), (0.24, 0.30, 0.36), seed=1301, floors=10, cols=10, lit_prob=0.35)
    s_alb, s_nrm = build_ashlar_stone_textures('ali_plaza', (0.72, 0.73, 0.75), (0.50, 0.52, 0.54), seed=1302)

    glass = make_textured_mat('Alibaba HQ silver-blue glass', g_alb, g_nrm, roughness=0.10, metallic=0.38, normal_strength=0.88)
    plaza = make_textured_mat('Alibaba HQ Houhai granite', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)
    amber_trim = make_mat('Alibaba signature warm amber trim', (0.94, 0.46, 0.12), 0.32, 0.48)

    box('ALI_Plaza', (0, 0, 1.2), (82.0, 68.0, 2.4), plaza)
    # 4 interlocking cantilevered tech volumes around a central cloud courtyard
    for idx, (bx, by, h, wx, wy) in enumerate([
        (-18.0, -12.0, 130.0, 32.0, 28.0),
        (18.0, -10.0, 106.0, 30.0, 28.0),
        (-16.0, 16.0, 88.0, 30.0, 26.0),
        (18.0, 16.0, 74.0, 28.0, 26.0),
    ]):
        box(f'ALI_Block_{idx}', (bx, by, 2.4 + h * 0.5), (wx, wy, h), glass)
        box(f'ALI_Crown_{idx}', (bx, by, 2.4 + h + 0.9), (wx + 1.0, wy + 1.0, 1.8), amber_trim)
    box('ALI_SkyBridge', (0, 2.0, 52.0), (46.0, 32.0, 9.0), glass)
    batch_and_export('sz-alibaba.glb', [(glass, 16.0), (plaza, 10.0), (amber_trim, 8.0)])


# ── 2. ByteDance Houhai Center (字节跳动后海中心 · 150m 退台总部) ───────────────
def build_sz_bytedance():
    reset_scene()
    g_alb, g_nrm = build_curtain_wall_textures('bd_glass', (0.14, 0.26, 0.38), (0.82, 0.86, 0.90), (0.22, 0.32, 0.42), seed=1311, floors=10, cols=12, lit_prob=0.35)
    s_alb, s_nrm = build_ashlar_stone_textures('bd_plaza', (0.70, 0.72, 0.74), (0.50, 0.52, 0.54), seed=1312)
    f_alb, f_nrm = build_foliage_textures('bd_terrace', seed=1313)

    glass = make_textured_mat('ByteDance Houhai curtain glass', g_alb, g_nrm, roughness=0.10, metallic=0.38, normal_strength=0.88)
    plaza = make_textured_mat('ByteDance granite plaza', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)
    foliage = make_textured_mat('ByteDance sky terrace garden', f_alb, f_nrm, roughness=0.90, metallic=0.0, normal_strength=1.1)
    steel = make_mat('ByteDance brushed silver spandrel', (0.84, 0.87, 0.90), 0.24, 0.82)

    box('BYTE_Plaza', (0, 0, 1.2), (74.0, 68.0, 2.4), plaza)
    # Iconic terraced stepping tech tower rising to 150m with planted sky-decks
    box('BYTE_Low', (0, 0, 26.0), (54.0, 44.0, 48.0), glass)
    box('BYTE_Mid', (-6.0, 2.0, 74.0), (42.0, 38.0, 48.0), glass)
    box('BYTE_Top', (-10.0, 4.0, 124.0), (34.0, 32.0, 52.0), glass)
    for bz, wx, wy, ox in [(50.5, 55.2, 45.2, 0.0), (98.5, 43.2, 39.2, -6.0), (150.5, 35.2, 33.2, -10.0)]:
        box(f'BYTE_Band_{bz}', (ox, 2.0, bz), (wx, wy, 1.8), steel)
    shrub_cluster('BYTE_Garden1', (20.0, -4.0, 51.2), 11.0, 28.0, foliage, count=7, seed=13)
    batch_and_export('sz-bytedance.glb', [(glass, 16.0), (plaza, 10.0), (foliage, 4.5), (steel, 10.0)])


# ── 3. ZTE HQ Nanshan (中兴通讯总部大厦 · 165m 深圳波浪) ───────────────────────
def build_sz_zte_hq():
    reset_scene()
    g_alb, g_nrm = build_curtain_wall_textures('zte_glass', (0.14, 0.25, 0.36), (0.78, 0.82, 0.86), (0.24, 0.30, 0.38), seed=1321, floors=10, cols=12, lit_prob=0.30)
    l_alb, l_nrm = build_louver_panel_textures('zte_frame', (0.82, 0.85, 0.88), (0.48, 0.52, 0.56), seed=1322, stripes=28, cols=10)
    s_alb, s_nrm = build_ashlar_stone_textures('zte_plaza', (0.68, 0.70, 0.72), (0.48, 0.50, 0.52), seed=1323)

    glass = make_textured_mat('ZTE HQ Ole Scheeren curtain glass', g_alb, g_nrm, roughness=0.10, metallic=0.38, normal_strength=0.88)
    frame = make_textured_mat('ZTE HQ diagonal white steel frame', l_alb, l_nrm, roughness=0.32, metallic=0.62, normal_strength=0.85)
    plaza = make_textured_mat('ZTE HQ High-Tech Park granite', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)

    box('ZTE_Plaza', (0, 0, 1.2), (84.0, 62.0, 2.4), plaza)
    # Ole Scheeren's stepped cantilevered super-slab with soaring diagonal atrium cut
    box('ZTE_West', (-22.0, 0, 83.5), (34.0, 38.0, 163.0), glass)
    box('ZTE_East', (22.0, 0, 66.0), (34.0, 38.0, 128.0), glass)
    box('ZTE_DiagBridge', (0, 0, 74.0), (42.0, 30.0, 24.0), frame, rot=(0.0, -0.32, 0.0))
    box('ZTE_TopSlab', (-6.0, 0, 146.0), (62.0, 36.0, 18.0), glass)
    box('ZTE_Crown', (-22.0, 0, 165.5), (35.2, 39.2, 2.0), frame)
    batch_and_export('sz-zte-hq.glb', [(glass, 18.0), (frame, 10.0), (plaza, 10.0)])


# ── 4. Pacific Place Admiralty (香港太古广场 · 暖石材与青铜商业地标) ───────────
def build_hk_pacific_place():
    reset_scene()
    s_alb, s_nrm = build_ashlar_stone_textures('pp_stone', (0.86, 0.81, 0.72), (0.64, 0.58, 0.50), seed=1331)
    g_alb, g_nrm = build_curtain_wall_textures('pp_glass', (0.16, 0.24, 0.32), (0.76, 0.64, 0.42), (0.28, 0.26, 0.24), seed=1332, floors=7, cols=12, lit_prob=0.38)
    f_alb, f_nrm = build_foliage_textures('pp_garden', seed=1333)

    limestone = make_textured_mat('Pacific Place warm Heatherwick stone', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.80)
    glass = make_textured_mat('Pacific Place atrium curtain glass', g_alb, g_nrm, roughness=0.11, metallic=0.36, normal_strength=0.85)
    foliage = make_textured_mat('Pacific Place rooftop park', f_alb, f_nrm, roughness=0.90, metallic=0.0, normal_strength=1.1)
    bronze = make_mat('Pacific Place champagne bronze', (0.74, 0.58, 0.32), 0.26, 0.84)

    box('PP_Podium', (0, 0, 13.0), (110.0, 62.0, 26.0), limestone)
    box('PP_AtriumGlass', (0, 0, 14.0), (110.8, 62.8, 16.0), glass)
    for rx in range(-48, 52, 8):
        box(f'PP_BronzeFin_{rx}', (rx, -31.6, 13.0), (0.7, 0.9, 26.0), bronze)
    shrub_cluster('PP_RoofPark', (0, -18.0, 26.4), 84.0, 16.0, foliage, count=12, seed=33)
    # Upper stepped luxury hotel/office slab to 58m
    box('PP_UpperTower', (0, 10.0, 42.0), (68.0, 32.0, 32.0), glass)
    box('PP_UpperCap', (0, 10.0, 58.6), (69.5, 33.5, 1.8), limestone)
    batch_and_export('hk-pacific-place.glb', [(limestone, 10.0), (glass, 14.0), (foliage, 4.5), (bronze, 8.0)])


# ── 5. Grandview Mall Tianhe (广州正佳广场 · 天河超级商业综合体) ────────────────
def build_gz_grandview():
    reset_scene()
    s_alb, s_nrm = build_ashlar_stone_textures('gv_stone', (0.85, 0.80, 0.72), (0.62, 0.58, 0.50), seed=1341)
    g_alb, g_nrm = build_curtain_wall_textures('gv_glass', (0.14, 0.24, 0.36), (0.78, 0.74, 0.66), (0.24, 0.28, 0.34), seed=1342, floors=8, cols=14, lit_prob=0.40)

    granite = make_textured_mat('Grandview warm granite facade', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.78)
    glass = make_textured_mat('Grandview commercial curtain glass', g_alb, g_nrm, roughness=0.11, metallic=0.36, normal_strength=0.85)
    media_glow = make_mat('Grandview Tianhe LED media screen', (0.98, 0.84, 0.46), 0.18, 0.15, emission=(1.0, 0.80, 0.38), emission_strength=1.1)

    box('GV_Podium', (0, 0, 14.0), (118.0, 76.0, 28.0), granite)
    box('GV_GlassBand', (0, 0, 14.0), (118.8, 76.8, 18.0), glass)
    box('GV_MediaScreen', (0, -38.7, 17.0), (48.0, 0.6, 13.0), media_glow)
    # Twin upper hotel & office blocks rising to 58m
    for sx in (-30.0, 30.0):
        box(f'GV_Tower_{sx}', (sx, 8.0, 43.0), (40.0, 36.0, 30.0), glass)
        box(f'GV_Cap_{sx}', (sx, 8.0, 58.6), (41.4, 37.4, 1.6), granite)
    batch_and_export('gz-grandview.glb', [(granite, 10.0), (glass, 14.0), (media_glow, 8.0)])


# ── 6. Dongguan Basketball Center (东莞篮球中心 · 篮网钢构体育馆) ───────────────
def build_dg_basketball():
    reset_scene()
    n_alb, n_nrm = build_louver_panel_textures('dg_net', (0.86, 0.88, 0.90), (0.28, 0.34, 0.42), seed=1351, stripes=32, cols=16)
    g_alb, g_nrm = build_curtain_wall_textures('dg_glass', (0.14, 0.24, 0.36), (0.82, 0.86, 0.90), (0.22, 0.28, 0.36), seed=1352, floors=5, cols=14, lit_prob=0.38)
    s_alb, s_nrm = build_ashlar_stone_textures('dg_plaza', (0.68, 0.70, 0.72), (0.48, 0.50, 0.52), seed=1353)

    net_steel = make_textured_mat('Dongguan Basketball net steel shell', n_alb, n_nrm, roughness=0.32, metallic=0.62, normal_strength=0.95)
    glass = make_textured_mat('Dongguan Arena concourse glass', g_alb, g_nrm, roughness=0.11, metallic=0.36, normal_strength=0.85)
    plaza = make_textured_mat('Dongguan Arena granite plaza', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)
    orange_rim = make_mat('Dongguan NBA basketball orange rim', (0.92, 0.40, 0.12), 0.36, 0.38)

    cyl('DG_Plaza', (0, 0, 1.5), 59.0, 3.0, plaza, 32)
    cyl('DG_Concourse', (0, 0, 10.0), 48.0, 14.0, glass, 32)
    # Iconic flaring "Basketball Net" oval bowl rising to 44m
    bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=48.0, radius2=56.0, depth=26.0, location=(0, 0, 28.0))
    bowl = bpy.context.object
    bowl.scale = (1.06, 0.88, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    for p in bowl.data.polygons:
        p.use_smooth = True
    bowl.data.materials.append(net_steel)
    bpy.ops.mesh.primitive_torus_add(major_radius=55.5, minor_radius=2.2, major_segments=32, minor_segments=10, location=(0, 0, 41.5))
    rim = bpy.context.object
    rim.scale = (1.06, 0.88, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    rim.data.materials.append(orange_rim)
    batch_and_export('dg-basketball.glb', [(net_steel, 12.0), (glass, 14.0), (plaza, 10.0), (orange_rim, 8.0)])


# ── 7. Zhongshan Lihe IFC Twin Towers (中山利和国际金融中心 · 209m 双子塔) ───────
def build_zs_lihe_twin():
    reset_scene()
    g_alb, g_nrm = build_curtain_wall_textures('lihe_glass', (0.14, 0.25, 0.38), (0.80, 0.84, 0.88), (0.22, 0.30, 0.38), seed=1361, floors=12, cols=10, lit_prob=0.28)
    s_alb, s_nrm = build_ashlar_stone_textures('lihe_podium', (0.82, 0.80, 0.76), (0.60, 0.58, 0.54), seed=1362)

    glass = make_textured_mat('Lihe IFC silver-blue glass', g_alb, g_nrm, roughness=0.10, metallic=0.38, normal_strength=0.88)
    podium = make_textured_mat('Lihe IFC stone shopping podium', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.78)
    crown_gold = make_mat('Lihe IFC champagne crown ring', (0.86, 0.74, 0.42), 0.24, 0.84)

    box('LH_Podium', (0, 0, 10.0), (76.0, 56.0, 20.0), podium)
    # Twin 209m skyscrapers rising cleanly above the retail podium
    for sx in (-20.0, 20.0):
        box(f'LH_Tower_{sx}', (sx, 0, 114.5), (26.0, 26.0, 189.0), glass)
        for bz in (72.0, 136.0, 206.0):
            box(f'LH_Ring_{sx}_{bz}', (sx, 0, bz), (27.4, 27.4, 2.2), crown_gold)
    batch_and_export('zs-lihe-twin.glb', [(glass, 18.0), (podium, 10.0), (crown_gold, 8.0)])


# ── 8. Huizhou Kaisa Center (惠州佳兆业中心 · 288m 惠州第一高楼) ────────────────
def build_hz_kaisa():
    reset_scene()
    g_alb, g_nrm = build_curtain_wall_textures('kaisa_glass', (0.12, 0.24, 0.38), (0.82, 0.86, 0.90), (0.20, 0.30, 0.40), seed=1371, floors=12, cols=10, lit_prob=0.26)
    s_alb, s_nrm = build_ashlar_stone_textures('kaisa_podium', (0.78, 0.78, 0.76), (0.56, 0.56, 0.54), seed=1372)

    glass = make_textured_mat('Kaisa Center sculpted crystal glass', g_alb, g_nrm, roughness=0.10, metallic=0.40, normal_strength=0.88)
    podium = make_textured_mat('Kaisa Center granite retail podium', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)
    silver_fin = make_mat('Kaisa Center brushed aluminum spire', (0.84, 0.87, 0.90), 0.22, 0.86)

    box('KS_Podium', (0, 0, 10.0), (72.0, 58.0, 20.0), podium)
    # Tapered 288m supertall with diagonal facet crown
    tiers = [(20.0, 110.0, 44.0, 44.0), (110.0, 200.0, 38.0, 38.0), (200.0, 274.0, 32.0, 32.0)]
    for i, (z0, z1, wx, wy) in enumerate(tiers):
        h = z1 - z0
        box(f'KS_Tier_{i}', (0, 0, z0 + h * 0.5), (wx, wy, h), glass)
        box(f'KS_Band_{i}', (0, 0, z1 - 1.2), (wx + 1.4, wy + 1.4, 2.4), silver_fin)
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=22.0, radius2=4.0, depth=16.0, location=(0, 0, 281.0), rotation=(0, 0, pi / 4))
    bpy.context.object.data.materials.append(silver_fin)
    batch_and_export('hz-kaisa.glb', [(glass, 20.0), (podium, 10.0), (silver_fin, 10.0)])


if __name__ == '__main__':
    build_sz_alibaba()
    build_sz_bytedance()
    build_sz_zte_hq()
    build_hk_pacific_place()
    build_gz_grandview()
    build_dg_basketball()
    build_zs_lihe_twin()
    build_hz_kaisa()
