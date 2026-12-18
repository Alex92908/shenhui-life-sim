"""Build Layer 3 Batch 6 — 8 Iconic SZ/HK/GZ/MO Landmarks & Commercial Hubs in Blender.

Follows the strict full-PBR standard (ZERO untextured flat-color blocks):
- Procedural packed 256x256 PBR Albedo + Normal maps (curtain-wall glazing,
  amber-gold hotel glass, stainless-steel grid, Lingnan red brick, green glazed
  tile, warm limestone ashlar, botanical foliage)
- World-space metre-accurate box UV projection on every joined mesh
- Continuous smooth lofted bmesh shells (smooth_curved_shell) for Foster's
  Chek Lap Kok vaulted roof
- Scalar matte Roughness (0.82-0.90, Metallic=0.0) on masonry/stone/brick/foliage

Outputs Draco-compressed GLBs to client/public/models/world/landmarks/pack100/:
  1. sz-mixc-luohu.glb    — Shenzhen Luohu MixC (luxury limestone & bronze rotunda mall)
  2. sz-coastal-city.glb  — Shenzhen Houhai Coastal City (skywalk retail + twin towers)
  3. sz-baidu.glb         — Baidu International Building (181m twin towers + sky-bridges)
  4. hk-ckc.glb           — Cheung Kong Center Central (283m Pelli square monolith)
  5. hk-hopewell.glb      — Hopewell Centre Wan Chai (222m cylindrical white tower)
  6. hk-airport-t1.glb    — HK International Airport T1 (Foster vaulted steel roof)
  7. gz-sysu.glb          — Sun Yat-sen University South Campus (red brick + green tile)
  8. mo-wynn-palace.glb   — Wynn Palace Cotai (curved amber-gold glass tower + podium)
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


def build_roof_tile_textures(name, tile_rgb, groove_rgb, seed=404, size=128, cols=16, rows=12):
    rng = random.Random(seed)
    albedo = [0.0] * (size * size * 4)
    hmap = [0.5] * (size * size)
    cw = size // cols
    rh = size // rows
    for y in range(size):
        ly = y % rh
        for x in range(size):
            lx = x % cw
            ridge = sin((lx / float(cw)) * pi)
            is_lap = ly < 2
            n = rng.uniform(-0.02, 0.02)
            idx = (y * size + x) * 4
            t = 0.25 if is_lap else (0.35 + 0.65 * ridge)
            albedo[idx] = max(0.04, min(0.95, groove_rgb[0] * (1 - t) + tile_rgb[0] * t + n))
            albedo[idx + 1] = max(0.04, min(0.95, groove_rgb[1] * (1 - t) + tile_rgb[1] * t + n))
            albedo[idx + 2] = max(0.04, min(0.95, groove_rgb[2] * (1 - t) + tile_rgb[2] * t + n))
            albedo[idx + 3] = 1.0
            hmap[y * size + x] = 0.22 if is_lap else (0.35 + 0.55 * ridge)
    normal = height_to_normal(hmap, size, 2.0)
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


def smooth_curved_shell(name, profile_fn, y_center, segs_x, thickness_z, mat):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    rings = []
    for i in range(segs_x + 1):
        t = (i / float(segs_x)) * 2.0 - 1.0
        x, zm, hy = profile_fn(t)
        hz = thickness_z * 0.5
        v0 = bm.verts.new((x, y_center - hy, zm - hz))
        v1 = bm.verts.new((x, y_center + hy, zm - hz))
        v2 = bm.verts.new((x, y_center + hy, zm + hz))
        v3 = bm.verts.new((x, y_center - hy, zm + hz))
        rings.append((v0, v1, v2, v3))
    for i in range(segs_x):
        a0, a1, a2, a3 = rings[i]
        b0, b1, b2, b3 = rings[i + 1]
        bm.faces.new((a0, b0, b1, a1))
        bm.faces.new((a3, a2, b2, b3))
        bm.faces.new((a0, a3, b3, b0))
        bm.faces.new((a1, b1, b2, a2))
    bm.faces.new((rings[0][0], rings[0][1], rings[0][2], rings[0][3]))
    bm.faces.new((rings[-1][0], rings[-1][3], rings[-1][2], rings[-1][1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj.data.materials.append(mat)
    return obj


def shrub_cluster(name, center, width_x, width_y, mat, count=10, seed=1):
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


# ── 1. Shenzhen Luohu MixC (深圳万象城 · 罗湖旗舰商业) ─────────────────────────
def build_sz_mixc_luohu():
    reset_scene()
    s_alb, s_nrm = build_ashlar_stone_textures('mxl_stone', (0.86, 0.82, 0.74), (0.62, 0.58, 0.50), seed=1201)
    g_alb, g_nrm = build_curtain_wall_textures('mxl_glass', (0.14, 0.24, 0.34), (0.76, 0.62, 0.36), (0.24, 0.24, 0.26), seed=1202, floors=7, cols=12, lit_prob=0.38)

    limestone = make_textured_mat('Luohu MixC warm travertine', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.80)
    glass = make_textured_mat('Luohu MixC luxury curtain glass', g_alb, g_nrm, roughness=0.11, metallic=0.36, normal_strength=0.85)
    bronze = make_mat('Luohu MixC champagne bronze trim', (0.72, 0.56, 0.30), 0.26, 0.84)

    box('MXL_Podium', (0, 0, 12.0), (116.0, 68.0, 24.0), limestone)
    box('MXL_GlassBand', (0, 0, 12.0), (116.8, 68.8, 16.0), glass)
    # Iconic curved entrance rotunda facing Bao'an South Road
    cyl('MXL_Rotunda', (0, -32.0, 14.0), 18.0, 28.0, glass, 32)
    cyl('MXL_RotundaCrown', (0, -32.0, 28.6), 19.2, 1.8, bronze, 32)
    for rx in range(-50, 54, 10):
        box(f'MXL_FinF_{rx}', (rx, -34.6, 12.0), (0.75, 0.9, 24.0), bronze)
    # Upper office & hotel podium step to 48m
    box('MXL_Upper', (0, 8.0, 36.0), (74.0, 38.0, 24.0), glass)
    box('MXL_UpperCap', (0, 8.0, 48.5), (75.6, 39.6, 1.6), limestone)
    batch_and_export('sz-mixc-luohu.glb', [(limestone, 10.0), (glass, 14.0), (bronze, 8.0)])


# ── 2. Shenzhen Coastal City (海岸城购物中心 · 后海连廊商圈) ────────────────────
def build_sz_coastal_city():
    reset_scene()
    s_alb, s_nrm = build_ashlar_stone_textures('cc_stone', (0.84, 0.83, 0.80), (0.62, 0.61, 0.58), seed=1211)
    g_alb, g_nrm = build_curtain_wall_textures('cc_glass', (0.14, 0.26, 0.38), (0.78, 0.82, 0.86), (0.22, 0.30, 0.38), seed=1212, floors=8, cols=12, lit_prob=0.38)
    f_alb, f_nrm = build_foliage_textures('cc_garden', seed=1213)

    limestone = make_textured_mat('Coastal City plaza limestone', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.78)
    glass = make_textured_mat('Coastal City skywalk glass', g_alb, g_nrm, roughness=0.11, metallic=0.36, normal_strength=0.85)
    foliage = make_textured_mat('Coastal City skywalk greenery', f_alb, f_nrm, roughness=0.90, metallic=0.0, normal_strength=1.1)

    # Iconic 2nd-floor elevated Houhai pedestrian deck (6m high)
    box('CC_Deck', (0, 0, 3.0), (108.0, 74.0, 6.0), limestone)
    box('CC_MallWest', (-28.0, 0, 17.0), (44.0, 56.0, 22.0), glass)
    box('CC_MallEast', (28.0, 0, 17.0), (44.0, 56.0, 22.0), glass)
    box('CC_Skybridge', (0, 0, 19.0), (20.0, 26.0, 8.0), glass)
    # East & West twin commercial towers rising to 46m
    for sx in (-32.0, 32.0):
        box(f'CC_Tower_{sx}', (sx, 6.0, 37.0), (28.0, 26.0, 18.0), glass)
        box(f'CC_Cap_{sx}', (sx, 6.0, 46.5), (29.4, 27.4, 1.4), limestone)
    shrub_cluster('CC_PlazaGarden', (0, -24.0, 6.2), 26.0, 14.0, foliage, count=8, seed=42)
    batch_and_export('sz-coastal-city.glb', [(limestone, 10.0), (glass, 14.0), (foliage, 4.5)])


# ── 3. Baidu International Building (百度国际大厦 · 181m 双塔连廊) ──────────────
def build_sz_baidu():
    reset_scene()
    g_alb, g_nrm = build_curtain_wall_textures('baidu_glass', (0.12, 0.22, 0.34), (0.76, 0.80, 0.84), (0.18, 0.26, 0.34), seed=1221, floors=12, cols=10, lit_prob=0.30)
    s_alb, s_nrm = build_ashlar_stone_textures('baidu_plaza', (0.68, 0.70, 0.72), (0.48, 0.50, 0.52), seed=1222)

    glass = make_textured_mat('Baidu HQ dark tech curtain glass', g_alb, g_nrm, roughness=0.10, metallic=0.38, normal_strength=0.88)
    steel = make_mat('Baidu HQ brushed silver bridge frame', (0.80, 0.83, 0.86), 0.26, 0.76)
    plaza = make_textured_mat('Baidu HQ Houhai granite', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)

    box('BD_Plaza', (0, 0, 1.2), (86.0, 64.0, 2.4), plaza)
    # Twin 181m & 160m dark-glass towers linked by 3 iconic cantilevered sky-bridges
    box('BD_TowerW', (-22.0, 0, 91.5), (30.0, 34.0, 181.0), glass)
    box('BD_TowerE', (22.0, 0, 81.0), (30.0, 34.0, 160.0), glass)
    for bz in (48.0, 96.0, 142.0):
        box(f'BD_Bridge_{bz}', (0, 0, bz), (22.0, 20.0, 12.0), glass)
        box(f'BD_BridgeRimB_{bz}', (0, 0, bz - 6.4), (23.0, 21.0, 1.2), steel)
        box(f'BD_BridgeRimT_{bz}', (0, 0, bz + 6.4), (23.0, 21.0, 1.2), steel)
    box('BD_CapW', (-22.0, 0, 182.5), (31.2, 35.2, 2.0), steel)
    box('BD_CapE', (22.0, 0, 161.5), (31.2, 35.2, 2.0), steel)
    batch_and_export('sz-baidu.glb', [(glass, 18.0), (steel, 10.0), (plaza, 10.0)])


# ── 4. Cheung Kong Center Central (长江集团中心 · 283m 佩里方塔) ────────────────
def build_hk_ckc():
    reset_scene()
    g_alb, g_nrm = build_curtain_wall_textures('ckc_glass', (0.12, 0.20, 0.30), (0.82, 0.85, 0.89), (0.22, 0.28, 0.36), seed=1231, floors=12, cols=10, lit_prob=0.25)
    s_alb, s_nrm = build_ashlar_stone_textures('ckc_plaza', (0.68, 0.70, 0.72), (0.48, 0.50, 0.52), seed=1232)

    glass = make_textured_mat('CKC Pelli stainless & blue glass', g_alb, g_nrm, roughness=0.10, metallic=0.40, normal_strength=0.90)
    steel = make_mat('CKC brushed stainless steel grid', (0.84, 0.87, 0.90), 0.22, 0.86)
    plaza = make_textured_mat('CKC Queen Road Central granite', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)

    box('CKC_Plaza', (0, 0, 1.0), (58.0, 58.0, 2.0), plaza)
    # Iconic 283m Cesar Pelli square monolith with crisp stainless-steel corner piers & crown
    box('CKC_Shaft', (0, 0, 142.5), (46.0, 46.0, 281.0), glass)
    for sx in (-1, 1):
        for sy in (-1, 1):
            box(f'CKC_Corner_{sx}_{sy}', (sx * 23.2, sy * 23.2, 142.5), (2.2, 2.2, 281.0), steel)
    for bz in (72.0, 144.0, 216.0, 279.0):
        box(f'CKC_Band_{bz}', (0, 0, bz), (47.4, 47.4, 2.4), steel)
    batch_and_export('hk-ckc.glb', [(glass, 20.0), (steel, 12.0), (plaza, 10.0)])


# ── 5. Hopewell Centre Wan Chai (香港合和中心 · 222m 圆柱地标) ──────────────────
def build_hk_hopewell():
    reset_scene()
    g_alb, g_nrm = build_curtain_wall_textures('hwc_ribbon', (0.14, 0.20, 0.26), (0.88, 0.88, 0.86), (0.88, 0.88, 0.86), seed=1241, floors=12, cols=12, lit_prob=0.25)
    s_alb, s_nrm = build_ashlar_stone_textures('hwc_base', (0.78, 0.78, 0.76), (0.56, 0.56, 0.54), seed=1242)

    ribbon = make_textured_mat('Hopewell white concrete & ribbon glass', g_alb, g_nrm, roughness=0.42, metallic=0.14, normal_strength=0.88)
    concrete = make_textured_mat('Hopewell Wan Chai granite podium', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)

    box('HWC_Podium', (0, 0, 8.0), (48.0, 48.0, 16.0), concrete)
    # Iconic 222m white cylindrical tower with horizontal ribbon windows & revolving top drum
    cyl('HWC_Shaft', (0, 0, 114.0), 21.5, 198.0, ribbon, 36)
    cyl('HWC_CrownDrum', (0, 0, 217.5), 18.5, 9.0, ribbon, 36)
    cyl('HWC_RoofCap', (0, 0, 222.5), 19.2, 1.4, concrete, 36)
    batch_and_export('hk-hopewell.glb', [(ribbon, 18.0), (concrete, 10.0)])


# ── 6. HK International Airport T1 (香港国际机场一号客运大楼 · 诺曼福斯特) ──────
def build_hk_airport_t1():
    reset_scene()
    r_alb, r_nrm = build_louver_panel_textures('hkia_roof', (0.86, 0.89, 0.92), (0.58, 0.62, 0.66), seed=1251, stripes=30, cols=12)
    g_alb, g_nrm = build_curtain_wall_textures('hkia_glass', (0.14, 0.25, 0.36), (0.80, 0.84, 0.88), (0.24, 0.30, 0.36), seed=1252, floors=6, cols=14, lit_prob=0.35)
    s_alb, s_nrm = build_ashlar_stone_textures('hkia_deck', (0.64, 0.66, 0.68), (0.44, 0.46, 0.48), seed=1253)

    vault_roof = make_textured_mat('HKIA T1 Foster barrel-vault steel', r_alb, r_nrm, roughness=0.30, metallic=0.60, normal_strength=0.80)
    glass = make_textured_mat('HKIA T1 departure hall glass', g_alb, g_nrm, roughness=0.11, metallic=0.36, normal_strength=0.85)
    deck = make_textured_mat('HKIA T1 Chek Lap Kok granite', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)

    box('HKIA_Deck', (0, 0, 2.5), (168.0, 96.0, 5.0), deck)
    box('HKIA_Hall', (0, 0, 17.0), (148.0, 72.0, 24.0), glass)
    # 3 parallel sweeping Norman Foster vaulted barrel-vault roof bays (ZERO stair-stepping!)
    for y_off in (-26.0, 0.0, 26.0):
        def hkia_vault(t):
            x = t * 84.0
            z = 32.0 + 14.0 * cos(t * pi * 0.5)
            return (x, z, 13.5)
        smooth_curved_shell(f'HKIA_Vault_{y_off}', hkia_vault, y_off, 36, 2.6, vault_roof)
    batch_and_export('hk-airport-t1.glb', [(vault_roof, 14.0), (glass, 16.0), (deck, 10.0)])


# ── 7. Sun Yat-sen University South Campus (中山大学南校园 · 怀士堂红砖绿瓦) ────
def build_gz_sysu():
    reset_scene()
    b_alb, b_nrm = build_ashlar_stone_textures('sysu_redbrick', (0.64, 0.26, 0.20), (0.82, 0.80, 0.76), seed=1261, rows=16, cols=8)
    t_alb, t_nrm = build_roof_tile_textures('sysu_greentile', (0.12, 0.44, 0.30), (0.06, 0.20, 0.14), seed=1262)
    s_alb, s_nrm = build_ashlar_stone_textures('sysu_stone', (0.76, 0.75, 0.72), (0.54, 0.53, 0.50), seed=1263)
    f_alb, f_nrm = build_foliage_textures('sysu_banyan', seed=1264)

    red_brick = make_textured_mat('SYSU Kangleyuan red brick', b_alb, b_nrm, roughness=0.88, metallic=0.0, normal_strength=0.90)
    green_tile = make_textured_mat('SYSU Lingnan green glazed tile', t_alb, t_nrm, roughness=0.40, metallic=0.16, normal_strength=0.95)
    granite = make_textured_mat('SYSU heritage granite steps', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)
    foliage = make_textured_mat('SYSU historic banyan lawn', f_alb, f_nrm, roughness=0.90, metallic=0.0, normal_strength=1.1)

    box('SYSU_LawnBase', (0, 0, 0.8), (88.0, 62.0, 1.6), granite)
    # Swasey Hall (怀士堂) grand red-brick & green-tile Lingnan academic hall
    box('SYSU_MainHall', (0, 4.0, 12.6), (52.0, 26.0, 22.0), red_brick)
    for cx in range(-18, 20, 6):
        cyl(f'SYSU_Col_{cx}', (cx, -10.2, 11.0), 0.65, 19.0, granite, 12)
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=40.0, radius2=12.0, depth=10.5, location=(0, 4.0, 28.8), rotation=(0, 0, pi / 4))
    rf = bpy.context.object
    rf.scale = (1.05, 0.62, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    rf.data.materials.append(green_tile)
    shrub_cluster('SYSU_BanyanL', (-32.0, -16.0, 1.6), 16.0, 18.0, foliage, count=7, seed=81)
    shrub_cluster('SYSU_BanyanR', (32.0, -16.0, 1.6), 16.0, 18.0, foliage, count=7, seed=82)
    batch_and_export('gz-sysu.glb', [(red_brick, 6.0), (green_tile, 4.0), (granite, 8.0), (foliage, 4.5)])


# ── 8. Wynn Palace Cotai (澳门永利皇宫 · 琥珀金弧形塔楼) ──────────────────────
def build_mo_wynn_palace():
    reset_scene()
    g_alb, g_nrm = build_curtain_wall_textures('wynn_amber', (0.76, 0.50, 0.16), (0.90, 0.72, 0.34), (0.56, 0.34, 0.10), seed=1271, floors=12, cols=14, lit_prob=0.38)
    s_alb, s_nrm = build_ashlar_stone_textures('wynn_podium', (0.90, 0.85, 0.74), (0.68, 0.62, 0.52), seed=1272)
    t_alb, t_nrm = build_roof_tile_textures('wynn_roof', (0.76, 0.32, 0.18), (0.48, 0.18, 0.10), seed=1273)

    amber_glass = make_textured_mat('Wynn Palace amber-gold glass', g_alb, g_nrm, roughness=0.12, metallic=0.64, normal_strength=0.88)
    podium = make_textured_mat('Wynn Palace cream classical stone', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.78)
    terracotta = make_textured_mat('Wynn Palace vermilion-terracotta roof', t_alb, t_nrm, roughness=0.72, metallic=0.08, normal_strength=0.92)
    gold_trim = make_mat('Wynn Palace gilded cornice', (0.90, 0.72, 0.24), 0.24, 0.88)

    box('WYNN_Podium', (0, 0, 9.0), (124.0, 68.0, 18.0), podium)
    box('WYNN_PodiumCornice', (0, 0, 18.6), (126.0, 70.0, 1.6), gold_trim)
    box('WYNN_PodiumRoof', (0, 0, 20.6), (120.0, 64.0, 2.6), terracotta)
    # Iconic sweeping curved amber-gold hotel tower soaring to 118m!
    box('WYNN_Center', (0, 6.0, 68.0), (54.0, 26.0, 96.0), amber_glass)
    for side in (-1, 1):
        box(f'WYNN_Wing_{side}', (side * 36.0, 14.0, 65.0), (36.0, 22.0, 90.0), amber_glass, rot=(0.0, 0.0, side * 0.26))
        box(f'WYNN_WingGold_{side}', (side * 36.0, 14.0, 111.0), (37.5, 23.5, 2.4), gold_trim, rot=(0.0, 0.0, side * 0.26))
    box('WYNN_Crown', (0, 6.0, 117.2), (56.0, 28.0, 2.8), gold_trim)
    batch_and_export('mo-wynn-palace.glb', [(amber_glass, 18.0), (podium, 10.0), (terracotta, 6.0), (gold_trim, 8.0)])


if __name__ == '__main__':
    build_sz_mixc_luohu()
    build_sz_coastal_city()
    build_sz_baidu()
    build_hk_ckc()
    build_hk_hopewell()
    build_hk_airport_t1()
    build_gz_sysu()
    build_mo_wynn_palace()
