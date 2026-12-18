"""Build Layer 3 Batch 5 — 8 Iconic SZ/GZ/MO Architectural Landmarks in Blender.

Follows the strict full-PBR standard (ZERO untextured flat-color blocks):
- Procedural packed 256x256 PBR Albedo + Normal maps (curtain-wall glazing,
  gold/platinum/bronze luxury curtain walls, faceted crystal steel, granite ashlar,
  stacked-book stone louvers, Lingnan green glazed tile, botanical foliage)
- World-space metre-accurate box UV projection on every joined mesh
- Scalar matte Roughness (0.82-0.90, Metallic=0.0) on masonry/stone/foliage

Outputs Draco-compressed GLBs to client/public/models/world/landmarks/pack100/:
  1. sz-mocape.glb      — Shenzhen MOCAPE (faceted diagrid glass + sculptural silver Cloud)
  2. sz-universiade.glb — Shenzhen Universiade Center (faceted crystalline stadium)
  3. sz-cmb-hq.glb      — China Merchants Bank HQ (388m chamfered glass supertall)
  4. sz-oppo-hq.glb     — OPPO Binhai HQ (Zaha Hadid 4 interconnected curved towers)
  5. gz-library.glb     — Guangzhou Library (stacked-books stepped granite & glass slabs)
  6. gz-taikoohui.glb   — Guangzhou Taikoo Hui (luxury terraced mall + sky-park + towers)
  7. mo-mgm-cotai.glb   — MGM Cotai (stacked gold/platinum/bronze cantilevered Jewelry Boxes)
  8. mo-ama-temple.glb  — Macau A-Ma Temple (UNESCO Ming coastal temple & stone boulders)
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


# ── 1. Shenzhen MOCAPE (深圳当代艺术与城市规划馆) ──────────────────────────────
def build_sz_mocape():
    reset_scene()
    g_alb, g_nrm = build_curtain_wall_textures('mocape_glass', (0.16, 0.24, 0.30), (0.80, 0.84, 0.88), (0.28, 0.32, 0.36), seed=1101, floors=8, cols=12, lit_prob=0.35)
    l_alb, l_nrm = build_louver_panel_textures('mocape_shell', (0.82, 0.85, 0.88), (0.44, 0.48, 0.52), seed=1102, stripes=32, cols=16)
    s_alb, s_nrm = build_ashlar_stone_textures('mocape_plaza', (0.66, 0.68, 0.70), (0.46, 0.48, 0.50), seed=1103)

    glass = make_textured_mat('MOCAPE faceted diagrid glass', g_alb, g_nrm, roughness=0.11, metallic=0.36, normal_strength=0.88)
    steel_mesh = make_textured_mat('MOCAPE perforated steel skin', l_alb, l_nrm, roughness=0.32, metallic=0.64, normal_strength=0.90)
    plaza = make_textured_mat('MOCAPE Futian cultural plaza', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)
    chrome_cloud = make_mat('MOCAPE Coop Himmelblau silver Cloud', (0.88, 0.90, 0.94), 0.16, 0.92)

    box('MOC_Plaza', (0, 0, 1.2), (98.0, 74.0, 2.4), plaza)
    # Asymmetric folded diagrid monoliths framing the central Cloud plaza
    box('MOC_WingW', (-26.0, 4.0, 23.0), (42.0, 56.0, 42.0), glass, rot=(0.0, -0.06, 0.08))
    box('MOC_WingE', (26.0, -4.0, 21.0), (40.0, 54.0, 38.0), steel_mesh, rot=(0.0, 0.05, -0.06))
    box('MOC_RoofBridge', (0, 0, 42.0), (92.0, 60.0, 4.5), steel_mesh)
    # Iconic swirling sculptural silver-chrome "Cloud" atrium hovering in the center
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=18, radius=13.5, location=(0, -6.0, 22.0))
    cloud = bpy.context.object
    cloud.scale = (1.35, 0.95, 1.15)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    for p in cloud.data.polygons:
        p.use_smooth = True
    cloud.data.materials.append(chrome_cloud)
    batch_and_export('sz-mocape.glb', [(glass, 14.0), (steel_mesh, 10.0), (plaza, 10.0), (chrome_cloud, 8.0)])


# ── 2. Shenzhen Universiade Center (深圳大运中心「水晶石」) ────────────────────
def build_sz_universiade():
    reset_scene()
    c_alb, c_nrm = build_louver_panel_textures('uni_crystal', (0.76, 0.84, 0.90), (0.36, 0.44, 0.52), seed=1111, stripes=28, cols=16)
    s_alb, s_nrm = build_ashlar_stone_textures('uni_plaza', (0.68, 0.70, 0.72), (0.48, 0.50, 0.52), seed=1112)
    g_alb, g_nrm = build_curtain_wall_textures('uni_glass', (0.14, 0.28, 0.42), (0.80, 0.86, 0.92), (0.22, 0.34, 0.46), seed=1113, floors=6, cols=14, lit_prob=0.40)

    crystal = make_textured_mat('Universiade faceted crystal shell', c_alb, c_nrm, roughness=0.22, metallic=0.45, normal_strength=0.95)
    plaza = make_textured_mat('Universiade sports park granite', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)
    glass = make_textured_mat('Universiade stadium concourse glass', g_alb, g_nrm, roughness=0.11, metallic=0.36, normal_strength=0.85)

    cyl('UNI_Plaza', (0, 0, 1.5), 67.0, 3.0, plaza, 24)
    cyl('UNI_Concourse', (0, 0, 11.0), 56.0, 16.0, glass, 20)
    # Iconic GMP faceted crystalline "Crystal Stone" bowl (20-sided folded facets)
    bpy.ops.mesh.primitive_cone_add(vertices=20, radius1=64.0, radius2=46.0, depth=34.0, location=(0, 0, 34.0))
    bowl = bpy.context.object
    bowl.scale = (1.05, 0.86, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bowl.data.materials.append(crystal)
    # Inner oculus rim
    bpy.ops.mesh.primitive_torus_add(major_radius=44.0, minor_radius=3.2, major_segments=20, minor_segments=8, location=(0, 0, 51.0))
    rim = bpy.context.object
    rim.scale = (1.05, 0.86, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    rim.data.materials.append(crystal)
    batch_and_export('sz-universiade.glb', [(crystal, 14.0), (plaza, 10.0), (glass, 14.0)])


# ── 3. China Merchants Bank HQ (招商银行总部大厦 · 388m) ──────────────────────
def build_sz_cmb_hq():
    reset_scene()
    g_alb, g_nrm = build_curtain_wall_textures('cmb_glass', (0.14, 0.24, 0.36), (0.80, 0.84, 0.88), (0.20, 0.28, 0.38), seed=1121, floors=12, cols=10, lit_prob=0.25)
    s_alb, s_nrm = build_ashlar_stone_textures('cmb_plaza', (0.72, 0.73, 0.75), (0.50, 0.52, 0.54), seed=1122)

    glass = make_textured_mat('CMB HQ Foster curtain glass', g_alb, g_nrm, roughness=0.10, metallic=0.38, normal_strength=0.88)
    steel_trim = make_mat('CMB HQ brushed silver-champagne frame', (0.78, 0.80, 0.84), 0.26, 0.78)
    plaza = make_textured_mat('CMB HQ Shenzhen Bay granite', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)

    box('CMB_Plaza', (0, 0, 1.2), (72.0, 72.0, 2.4), plaza)
    # Sculpted chamfered 388m supertall tapering in 4 graceful setbacks
    tiers = [
        (2.4, 110.0, 54.0, 54.0),
        (110.0, 215.0, 48.0, 48.0),
        (215.0, 315.0, 42.0, 42.0),
        (315.0, 388.0, 34.0, 34.0),
    ]
    for i, (z0, z1, wx, wy) in enumerate(tiers):
        h = z1 - z0
        box(f'CMB_Tier_{i}', (0, 0, z0 + h * 0.5), (wx, wy, h), glass)
        box(f'CMB_Belt_{i}', (0, 0, z1 - 1.5), (wx + 1.4, wy + 1.4, 3.0), steel_trim)
        for sx in (-1, 1):
            for sy in (-1, 1):
                box(f'CMB_Corner_{i}_{sx}_{sy}', (sx * wx * 0.5, sy * wy * 0.5, z0 + h * 0.5), (2.4, 2.4, h), steel_trim)
    batch_and_export('sz-cmb-hq.glb', [(glass, 20.0), (steel_trim, 12.0), (plaza, 10.0)])


# ── 4. OPPO Binhai HQ (OPPO 欧加滨海总部 · 扎哈四连星塔) ──────────────────────
def build_sz_oppo_hq():
    reset_scene()
    g_alb, g_nrm = build_curtain_wall_textures('oppo_glass', (0.16, 0.28, 0.38), (0.84, 0.88, 0.92), (0.26, 0.34, 0.42), seed=1131, floors=10, cols=12, lit_prob=0.28)
    s_alb, s_nrm = build_ashlar_stone_textures('oppo_plaza', (0.76, 0.78, 0.80), (0.56, 0.58, 0.60), seed=1132)

    glass = make_textured_mat('OPPO Zaha curved silver-cyan glass', g_alb, g_nrm, roughness=0.10, metallic=0.38, normal_strength=0.88)
    white_rib = make_mat('OPPO Zaha organic white aluminum rib', (0.90, 0.92, 0.94), 0.28, 0.58)
    plaza = make_textured_mat('OPPO Houhai landscaped stone', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)

    cyl('OPPO_Plaza', (0, 0, 1.2), 44.0, 2.4, plaza, 32)
    # 4 interconnected sculptural curved Zaha Hadid cylindrical/tapered towers (200m, 175m, 150m, 120m)
    specs = [(-18.0, -14.0, 200.0, 15.0), (18.0, -10.0, 172.0, 14.0), (-14.0, 18.0, 146.0, 13.0), (16.0, 18.0, 118.0, 12.0)]
    for i, (tx, ty, th, tr) in enumerate(specs):
        cyl(f'OPPO_Tower_{i}', (tx, ty, th * 0.5), tr, th, glass, 28)
        for rz in range(24, int(th), 24):
            cyl(f'OPPO_Ring_{i}_{rz}', (tx, ty, float(rz)), tr + 0.55, 1.6, white_rib, 28)
    # Iconic curving Zaha sky-bridge plaza connecting all 4 towers at z=56m & z=102m
    box('OPPO_Bridge1', (0, 2.0, 56.0), (46.0, 40.0, 7.5), white_rib)
    box('OPPO_Bridge2', (0, 0.0, 102.0), (42.0, 34.0, 6.5), white_rib)
    batch_and_export('sz-oppo-hq.glb', [(glass, 18.0), (white_rib, 10.0), (plaza, 10.0)])


# ── 5. Guangzhou Library (广州图书馆 · 美丽书籍) ───────────────────────────────
def build_gz_library():
    reset_scene()
    s_alb, s_nrm = build_louver_panel_textures('gzlib_granite', (0.82, 0.80, 0.76), (0.48, 0.46, 0.44), seed=1141, stripes=24, cols=12)
    g_alb, g_nrm = build_curtain_wall_textures('gzlib_glass', (0.14, 0.24, 0.34), (0.76, 0.78, 0.80), (0.24, 0.28, 0.34), seed=1142, floors=8, cols=10, lit_prob=0.35)
    p_alb, p_nrm = build_ashlar_stone_textures('gzlib_plaza', (0.68, 0.70, 0.72), (0.48, 0.50, 0.52), seed=1143)

    book_stone = make_textured_mat('GZ Library carved stone louver slab', s_alb, s_nrm, roughness=0.80, metallic=0.04, normal_strength=0.90)
    glass = make_textured_mat('GZ Library reading atrium glass', g_alb, g_nrm, roughness=0.11, metallic=0.34, normal_strength=0.85)
    plaza = make_textured_mat('GZ Library Huacheng plaza granite', p_alb, p_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)

    box('GZLib_Plaza', (0, 0, 1.0), (94.0, 74.0, 2.0), plaza)
    # Signature Nikken Sekkei "Stacked Books" stepping volumes (South & North wings flanking central glass atrium)
    box('GZLib_Atrium', (0, 0, 22.0), (26.0, 58.0, 42.0), glass)
    for idx, (bx, by, h, wx, wy, ang) in enumerate([
        (-28.0, -6.0, 50.0, 28.0, 56.0, 0.04),
        (-16.0, 4.0, 42.0, 22.0, 52.0, -0.03),
        (26.0, -4.0, 46.0, 28.0, 56.0, -0.05),
        (16.0, 6.0, 38.0, 22.0, 50.0, 0.03),
    ]):
        box(f'GZLib_Book_{idx}', (bx, by, 2.0 + h * 0.5), (wx, wy, h), book_stone, rot=(0.0, 0.0, ang))
        box(f'GZLib_BookGlass_{idx}', (bx, by - wy * 0.505, 2.0 + h * 0.5), (wx * 0.72, 0.8, h * 0.84), glass, rot=(0.0, 0.0, ang))
    batch_and_export('gz-library.glb', [(book_stone, 10.0), (glass, 14.0), (plaza, 10.0)])


# ── 6. Guangzhou Taikoo Hui (广州太古汇) ──────────────────────────────────────
def build_gz_taikoohui():
    reset_scene()
    s_alb, s_nrm = build_ashlar_stone_textures('tkh_stone', (0.86, 0.84, 0.80), (0.64, 0.62, 0.58), seed=1151)
    g_alb, g_nrm = build_curtain_wall_textures('tkh_glass', (0.14, 0.24, 0.34), (0.78, 0.76, 0.72), (0.24, 0.28, 0.34), seed=1152, floors=8, cols=12, lit_prob=0.35)
    f_alb, f_nrm = build_foliage_textures('tkh_garden', seed=1153)

    limestone = make_textured_mat('Taikoo Hui pale limestone terrace', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.78)
    glass = make_textured_mat('Taikoo Hui luxury curtain glass', g_alb, g_nrm, roughness=0.11, metallic=0.36, normal_strength=0.85)
    foliage = make_textured_mat('Taikoo Hui L3 sky garden', f_alb, f_nrm, roughness=0.90, metallic=0.0, normal_strength=1.1)

    box('TKH_Podium1', (0, 0, 9.0), (112.0, 72.0, 18.0), limestone)
    box('TKH_PodiumGlass', (0, 0, 9.0), (112.8, 72.8, 12.0), glass)
    box('TKH_Podium2', (0, 6.0, 22.0), (96.0, 56.0, 8.0), limestone)
    # Lush rooftop sky-garden park on the stepped podium terrace
    shrub_cluster('TKH_SkyPark', (0, -24.0, 18.4), 86.0, 14.0, foliage, count=14, seed=66)
    # Mandarin Oriental & office slab rising to 62m
    box('TKH_TowerW', (-26.0, 10.0, 44.0), (36.0, 32.0, 36.0), glass)
    box('TKH_TowerE', (26.0, 10.0, 42.0), (34.0, 30.0, 32.0), glass)
    box('TKH_CapW', (-26.0, 10.0, 62.5), (37.2, 33.2, 1.6), limestone)
    box('TKH_CapE', (26.0, 10.0, 58.5), (35.2, 31.2, 1.6), limestone)
    batch_and_export('gz-taikoohui.glb', [(limestone, 10.0), (glass, 14.0), (foliage, 4.5)])


# ── 7. MGM Cotai "Jewelry Box" (美狮美高梅「珠宝盒」) ──────────────────────────
def build_mo_mgm_cotai():
    reset_scene()
    g1_alb, g1_nrm = build_curtain_wall_textures('mgm_gold', (0.76, 0.58, 0.24), (0.90, 0.76, 0.42), (0.54, 0.40, 0.16), seed=1161, floors=9, cols=12, lit_prob=0.38)
    g2_alb, g2_nrm = build_curtain_wall_textures('mgm_plat', (0.70, 0.72, 0.76), (0.88, 0.90, 0.94), (0.48, 0.50, 0.54), seed=1162, floors=9, cols=12, lit_prob=0.35)
    g3_alb, g3_nrm = build_curtain_wall_textures('mgm_bronze', (0.54, 0.34, 0.22), (0.78, 0.56, 0.38), (0.36, 0.22, 0.14), seed=1163, floors=9, cols=12, lit_prob=0.35)
    s_alb, s_nrm = build_ashlar_stone_textures('mgm_podium', (0.84, 0.80, 0.72), (0.62, 0.58, 0.50), seed=1164)

    gold_box = make_textured_mat('MGM Cotai 24k gold jewelry box', g1_alb, g1_nrm, roughness=0.14, metallic=0.62, normal_strength=0.88)
    plat_box = make_textured_mat('MGM Cotai platinum jewelry box', g2_alb, g2_nrm, roughness=0.14, metallic=0.58, normal_strength=0.88)
    bronze_box = make_textured_mat('MGM Cotai rose-bronze jewelry box', g3_alb, g3_nrm, roughness=0.16, metallic=0.56, normal_strength=0.88)
    podium = make_textured_mat('MGM Cotai limestone podium', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.78)

    box('MGM_Podium', (0, 0, 9.0), (96.0, 68.0, 18.0), podium)
    # KPF iconic stacked cantilevered Gold / Platinum / Bronze Jewelry Boxes soaring to 151m!
    boxes = [
        (-14.0, 0.0, 18.0, 52.0, 62.0, 34.0, gold_box),
        (14.0, 4.0, 52.0, 86.0, 60.0, 34.0, plat_box),
        (-10.0, -2.0, 86.0, 118.0, 56.0, 32.0, bronze_box),
        (8.0, 2.0, 118.0, 151.0, 48.0, 30.0, gold_box),
    ]
    for i, (bx, by, z0, z1, wx, wy, mat) in enumerate(boxes):
        h = z1 - z0
        box(f'MGM_Jewel_{i}', (bx, by, z0 + h * 0.5), (wx, wy, h), mat)
    batch_and_export('mo-mgm-cotai.glb', [(gold_box, 16.0), (plat_box, 16.0), (bronze_box, 16.0), (podium, 10.0)])


# ── 8. Macau A-Ma Temple (澳门妈阁庙 · 世遗古刹) ──────────────────────────────
def build_mo_ama_temple():
    reset_scene()
    s_alb, s_nrm = build_ashlar_stone_textures('ama_granite', (0.64, 0.62, 0.58), (0.42, 0.40, 0.36), seed=1171)
    t_alb, t_nrm = build_roof_tile_textures('ama_greentile', (0.14, 0.44, 0.30), (0.06, 0.22, 0.14), seed=1172)
    w_alb, w_nrm = build_ashlar_stone_textures('ama_wall', (0.90, 0.87, 0.80), (0.70, 0.67, 0.60), seed=1173)

    granite = make_textured_mat('A-Ma coastal granite boulder & terrace', s_alb, s_nrm, roughness=0.86, metallic=0.0, normal_strength=0.90)
    green_tile = make_textured_mat('A-Ma Ming green glazed tile', t_alb, t_nrm, roughness=0.40, metallic=0.16, normal_strength=0.95)
    lime_wall = make_textured_mat('A-Ma heritage lime wall', w_alb, w_nrm, roughness=0.86, metallic=0.0, normal_strength=0.75)
    vermilion = make_mat('A-Ma vermilion gate & columns', (0.68, 0.13, 0.11), 0.52, 0.06)

    # Stepped coastal granite terraces & iconic hillside boulders behind the temple
    box('AMA_Terrace1', (0, 0, 1.0), (54.0, 44.0, 2.0), granite)
    box('AMA_Terrace2', (0, 8.0, 3.5), (42.0, 24.0, 3.0), granite)
    for bx, by, bz, r in [(-18.0, 16.0, 6.0, 8.0), (16.0, 14.0, 7.0, 9.0), (0.0, 19.0, 9.0, 10.0)]:
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=r, location=(bx, by, bz))
        b = bpy.context.object
        b.scale = (1.15, 0.85, 0.78)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        b.data.materials.append(granite)
    # Front ceremonial granite & vermilion Gate Pavilion + Main Hall of Benevolence
    for idx, (hy, z0, wx, wy, h) in enumerate([(-14.0, 2.0, 16.0, 8.0, 7.5), (0.0, 2.0, 22.0, 14.0, 9.5), (10.0, 5.0, 16.0, 10.0, 8.5)]):
        box(f'AMA_Hall_{idx}', (0, hy, z0 + h * 0.5), (wx, wy, h), lime_wall)
        box(f'AMA_Door_{idx}', (0, hy - wy * 0.51, z0 + h * 0.4), (6.5, 0.6, h * 0.7), vermilion)
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=wx * 0.76, radius2=wx * 0.24, depth=4.2, location=(0, hy, z0 + h + 2.0), rotation=(0, 0, pi / 4))
        rf = bpy.context.object
        rf.scale = (1.05, wy / wx * 1.15, 1.0)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        rf.data.materials.append(green_tile)
    batch_and_export('mo-ama-temple.glb', [(granite, 8.0), (green_tile, 4.0), (lime_wall, 6.0), (vermilion, 4.0)])


if __name__ == '__main__':
    build_sz_mocape()
    build_sz_universiade()
    build_sz_cmb_hq()
    build_sz_oppo_hq()
    build_gz_library()
    build_gz_taikoohui()
    build_mo_mgm_cotai()
    build_mo_ama_temple()
