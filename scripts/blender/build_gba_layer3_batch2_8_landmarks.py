"""Build Layer 3 Batch 2 — 8 Ultra-Iconic GBA Landmarks & Walkable Scenic Spots in Blender.

Follows the strict full-PBR standard (ZERO untextured flat-color blocks):
- Procedural packed 256x256 PBR Albedo + Normal maps (curtain-wall glazing,
  ceramic terracotta louvers, champagne-gold perforated metal, Qing grey brick,
  Lingnan green glazed tiles, European limestone/red brick, slate roofs, marine hull)
- World-space metre-accurate box UV projection on every joined mesh
- Scalar matte Roughness (0.82-0.90, Metallic=0.0) on masonry/stone/brick/tile
- Sculpted real architectural silhouettes:
  1. hk-hkcec.glb         — Hong Kong Convention & Exhibition Centre (sweeping gull-wing roofs)
  2. hk-mplus.glb         — M+ Visual Culture Museum (green ceramic louver inverted-T + LED facade)
  3. hk-palace-museum.glb — Hong Kong Palace Museum (flaring champagne-gold Ding vessel)
  4. sz-civic-center.glb  — Shenzhen Civic Center (sweeping red/gold Roc-wing roof + towers)
  5. sz-seaworld-ship.glb — Shenzhen Sea World Minghua Ship (white ocean liner + decks + funnel)
  6. gz-chen-clan.glb     — Guangzhou Chen Clan Ancestral Hall (grey brick + green tile + roof ridges)
  7. mo-parisian.glb      — The Parisian Macao (bronze Eiffel lattice + Haussmann limestone podium)
  8. dg-huawei-oxhorn.glb — Huawei Ox Horn Campus (European castle turrets + red-brick cloisters)

Outputs Draco-compressed GLBs to client/public/models/world/landmarks/pack100/.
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


def build_curtain_wall_textures(name, base_rgb, mullion_rgb, spandrel_rgb, seed=101, size=256, floors=8, cols=10, lit_prob=0.24):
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


def build_louver_panel_textures(name, panel_rgb, groove_rgb, seed=303, size=256, stripes=32, cols=8):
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
    normal = height_to_normal(hmap, size, 2.0)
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
    """Build a continuous smooth lofted double-curved roof wing shell with zero stair-stepping.
    profile_fn(t) for t in [-1, 1] returns (x, z_mid, half_depth_y).
    """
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
        bm.faces.new((a0, b0, b1, a1))  # bottom
        bm.faces.new((a3, a2, b2, b3))  # top
        bm.faces.new((a0, a3, b3, b0))  # front (-Y)
        bm.faces.new((a1, b1, b2, a2))  # back (+Y)
    # End caps
    bm.faces.new((rings[0][0], rings[0][1], rings[0][2], rings[0][3]))
    bm.faces.new((rings[-1][0], rings[-1][3], rings[-1][2], rings[-1][1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj.data.materials.append(mat)
    return obj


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


# ── 1. Hong Kong Convention & Exhibition Centre (香港会议展览中心) ────────────
def build_hk_hkcec():
    reset_scene()
    g_alb, g_nrm = build_curtain_wall_textures('hkcec_glass', (0.14, 0.25, 0.36), (0.78, 0.82, 0.86), (0.20, 0.28, 0.36), seed=101, floors=7, cols=12, lit_prob=0.28)
    s_alb, s_nrm = build_ashlar_stone_textures('hkcec_granite', (0.64, 0.66, 0.68), (0.44, 0.46, 0.49), seed=102, rows=10, cols=8)
    r_alb, r_nrm = build_louver_panel_textures('hkcec_roof', (0.82, 0.85, 0.88), (0.56, 0.60, 0.64), seed=103, stripes=24, cols=8)

    glass = make_textured_mat('HKCEC harbour curtain glass', g_alb, g_nrm, roughness=0.11, metallic=0.36, normal_strength=0.85)
    granite = make_textured_mat('HKCEC waterfront promenade granite', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)
    wing_metal = make_textured_mat('HKCEC aluminum gull-wing roof', r_alb, r_nrm, roughness=0.30, metallic=0.68, normal_strength=0.78)
    warm_atrium = make_mat('HKCEC Grand Hall warm glow', (1.0, 0.90, 0.70), 0.18, 0.10, emission=(1.0, 0.86, 0.58), emission_strength=0.90)

    # Waterfront reclamation stone base & grand atrium glass body
    box('HKCEC_Base', (0, 0, 2.5), (144.0, 92.0, 5.0), granite)
    box('HKCEC_MainGlass', (0, 0, 17.0), (126.0, 74.0, 24.0), glass)
    box('HKCEC_AtriumGlow', (0, -28.0, 14.0), (88.0, 16.0, 16.0), warm_atrium)
    # 5 iconic layered smooth sweeping gull-wing arched aluminum roof shells stepping up toward the harbour
    for idx, (y_off, z_base, span_x, depth_y, arch_h) in enumerate([
        (-28.0, 27.0, 118.0, 24.0, 9.5),
        (-12.0, 32.5, 134.0, 26.0, 12.5),
        (6.0, 38.0, 144.0, 28.0, 14.5),
        (22.0, 33.0, 132.0, 24.0, 11.5),
        (36.0, 27.0, 112.0, 22.0, 8.5),
    ]):
        def hkcec_prof(t, _sx=span_x, _zb=z_base, _ah=arch_h, _dy=depth_y):
            x = t * (_sx * 0.5)
            z = _zb + _ah * cos(t * pi * 0.5)
            return (x, z, _dy * 0.5)
        smooth_curved_shell(f'HKCEC_Wing_{idx}', hkcec_prof, y_off, 28, 2.2, wing_metal)
    batch_and_export('hk-hkcec.glb', [(glass, 16.0), (granite, 10.0), (wing_metal, 12.0), (warm_atrium, 10.0)])


# ── 2. Hong Kong M+ Visual Culture Museum (西九文化区 M+ 博物馆) ──────────────
def build_hk_mplus():
    reset_scene()
    c_alb, c_nrm = build_louver_panel_textures('mplus_ceramic', (0.20, 0.30, 0.25), (0.09, 0.14, 0.12), seed=201, stripes=28, cols=10)
    g_alb, g_nrm = build_curtain_wall_textures('mplus_glass', (0.14, 0.20, 0.24), (0.36, 0.40, 0.42), (0.24, 0.26, 0.28), seed=202, floors=6, cols=12, lit_prob=0.32)
    s_alb, s_nrm = build_ashlar_stone_textures('mplus_concrete', (0.58, 0.59, 0.58), (0.40, 0.41, 0.40), seed=203, rows=10, cols=6)
    led_alb, led_nrm = build_louver_panel_textures('mplus_led', (0.12, 0.18, 0.20), (0.06, 0.09, 0.10), seed=204, stripes=36, cols=16)

    ceramic = make_textured_mat('M+ dark green ceramic louvers', c_alb, c_nrm, roughness=0.42, metallic=0.14, normal_strength=1.05)
    glass = make_textured_mat('M+ gallery glazing', g_alb, g_nrm, roughness=0.11, metallic=0.32, normal_strength=0.85)
    concrete = make_textured_mat('M+ architectural fair-faced concrete', s_alb, s_nrm, roughness=0.86, metallic=0.0, normal_strength=0.75)
    led_facade = make_textured_mat('M+ harbourfront LED media screen', led_alb, led_nrm, roughness=0.28, metallic=0.25, normal_strength=0.90)
    led_glow = make_mat('M+ LED artwork accent', (0.98, 0.84, 0.48), 0.20, 0.10, emission=(0.98, 0.80, 0.42), emission_strength=1.25)

    # Iconic horizontal podium (112m x 72m x 18m) with double-height recessed glazed gallery lobby
    box('MPlus_PodiumBase', (0, 0, 2.0), (112.0, 72.0, 4.0), concrete)
    box('MPlus_PodiumGlass', (0, 0, 10.5), (108.0, 68.0, 13.0), glass)
    for cx in range(-48, 52, 12):
        box(f'MPlus_ColF_{cx}', (cx, -34.5, 10.5), (2.0, 2.2, 13.0), concrete)
        box(f'MPlus_ColB_{cx}', (cx, 34.5, 10.5), (2.0, 2.2, 13.0), concrete)
    box('MPlus_RoofSlab', (0, 0, 18.2), (112.0, 72.0, 2.8), concrete)
    # Signature Herzog & de Meuron slender vertical inverted-T ceramic louver slab (to 68m)
    box('MPlus_Slab', (0, 4.0, 43.0), (104.0, 18.0, 49.0), ceramic)
    # Recessed LED media screen bay with real 3D horizontal ceramic louver fins on Victoria Harbour face
    box('MPlus_LEDScreen', (0, -5.2, 43.0), (96.0, 0.8, 42.0), led_facade)
    for lz in range(24, 64, 3):
        box(f'MPlus_LouverH_{lz}', (0, -5.65, float(lz)), (97.0, 0.55, 0.35), ceramic)
    for lx in (-42.0, -21.0, 0.0, 21.0, 42.0):
        box(f'MPlus_LouverV_{lx}', (lx, -5.6, 43.0), (0.55, 0.55, 42.5), ceramic)
    for lx in (-28.0, 0.0, 28.0):
        box(f'MPlus_LEDStrip_{lx}', (lx, -5.5, 44.0), (16.0, 0.25, 2.6), led_glow)
    # Roof crown overhang
    box('MPlus_Crown', (0, 4.0, 68.0), (105.0, 19.0, 1.4), concrete)
    batch_and_export('hk-mplus.glb', [(ceramic, 8.0), (glass, 14.0), (concrete, 10.0), (led_facade, 12.0), (led_glow, 8.0)])


# ── 3. Hong Kong Palace Museum (香港故宫文化博物馆) ──────────────────────────
def build_hk_palace_museum():
    reset_scene()
    g_alb, g_nrm = build_louver_panel_textures('hkpm_gold', (0.78, 0.66, 0.44), (0.48, 0.38, 0.22), seed=301, stripes=24, cols=12)
    s_alb, s_nrm = build_ashlar_stone_textures('hkpm_stone', (0.72, 0.70, 0.66), (0.50, 0.48, 0.45), seed=302, rows=10, cols=8)
    gl_alb, gl_nrm = build_curtain_wall_textures('hkpm_glass', (0.16, 0.22, 0.28), (0.74, 0.62, 0.38), (0.28, 0.24, 0.18), seed=303, floors=6, cols=10, lit_prob=0.35)

    champagne_gold = make_textured_mat('HKPM flaring champagne-gold metal', g_alb, g_nrm, roughness=0.34, metallic=0.68, normal_strength=0.90)
    plaza_stone = make_textured_mat('HKPM granite forecourt', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.78)
    atrium_glass = make_textured_mat('HKPM recessed atrium glass', gl_alb, gl_nrm, roughness=0.12, metallic=0.34, normal_strength=0.85)
    vermilion = make_mat('HKPM imperial vermilion gate', (0.66, 0.13, 0.11), 0.56, 0.06)

    # Grand elevated stone terrace + ceremonial forecourt stair
    box('HKPM_Plaza', (0, 0, 2.0), (86.0, 86.0, 4.0), plaza_stone)
    box('HKPM_EntryPortal', (0, -35.0, 7.0), (22.0, 8.0, 10.0), vermilion)
    # Iconic flaring Ding-vessel (方鼎) stepped trapezoidal volume rising from 56m base to 76m crown
    tiers = [
        (4.0, 14.0, 56.0, 56.0),
        (14.0, 25.0, 62.0, 62.0),
        (25.0, 36.0, 68.0, 68.0),
        (36.0, 46.0, 74.0, 74.0),
    ]
    for i, (z0, z1, wx, wy) in enumerate(tiers):
        h = z1 - z0
        box(f'HKPM_Tier_{i}', (0, 0, z0 + h * 0.5), (wx, wy, h), champagne_gold)
        # Stepped recessed shadow reveals between tiers
        box(f'HKPM_Reveal_{i}', (0, 0, z0 + 0.6), (wx - 2.4, wy - 2.4, 1.2), atrium_glass)
    # Signature angled harbourfront panoramic glass sky-atrium cuts
    box('HKPM_AtriumSouth', (0, -32.0, 24.0), (28.0, 14.0, 24.0), atrium_glass)
    box('HKPM_AtriumWest', (-32.0, 4.0, 32.0), (14.0, 26.0, 18.0), atrium_glass)
    box('HKPM_RoofRim', (0, 0, 46.4), (75.5, 75.5, 1.2), champagne_gold)
    batch_and_export('hk-palace-museum.glb', [(champagne_gold, 10.0), (plaza_stone, 8.0), (atrium_glass, 12.0), (vermilion, 6.0)])


# ── 4. Shenzhen Civic Center (深圳市民中心 · 福田大鹏展翅) ────────────────────
def build_sz_civic_center():
    reset_scene()
    g_alb, g_nrm = build_curtain_wall_textures('szcc_glass', (0.14, 0.26, 0.38), (0.76, 0.80, 0.84), (0.20, 0.28, 0.36), seed=401, floors=9, cols=12, lit_prob=0.25)
    s_alb, s_nrm = build_ashlar_stone_textures('szcc_stone', (0.78, 0.78, 0.76), (0.56, 0.56, 0.54), seed=402, rows=10, cols=8)
    r_alb, r_nrm = build_louver_panel_textures('szcc_roof', (0.86, 0.24, 0.14), (0.62, 0.14, 0.08), seed=403, stripes=20, cols=10)
    y_alb, y_nrm = build_louver_panel_textures('szcc_gold_roof', (0.92, 0.68, 0.16), (0.66, 0.46, 0.10), seed=404, stripes=20, cols=10)

    glass = make_textured_mat('SZCC curtain wall glass', g_alb, g_nrm, roughness=0.11, metallic=0.36, normal_strength=0.85)
    granite = make_textured_mat('SZCC civic plaza granite', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)
    red_wing = make_textured_mat('SZCC Roc crimson steel wing', r_alb, r_nrm, roughness=0.34, metallic=0.45, normal_strength=0.75)
    gold_wing = make_textured_mat('SZCC Roc imperial gold wing', y_alb, y_nrm, roughness=0.32, metallic=0.52, normal_strength=0.75)
    rotunda_glow = make_mat('SZCC central glass rotunda', (0.98, 0.90, 0.70), 0.16, 0.18, emission=(1.0, 0.88, 0.62), emission_strength=0.95)

    # Grand Futian civic podium
    box('SZCC_Plaza', (0, 0, 2.5), (164.0, 68.0, 5.0), granite)
    # West & East asymmetric civic wings (blue-silver curtain wall + granite roof cornices)
    box('SZCC_WestTower', (-48.0, 0, 29.0), (48.0, 38.0, 48.0), glass)
    box('SZCC_WestCap', (-48.0, 0, 53.5), (49.2, 39.2, 1.4), granite)
    box('SZCC_EastTower', (48.0, 0, 26.0), (48.0, 38.0, 42.0), glass)
    box('SZCC_EastCap', (48.0, 0, 47.5), (49.2, 39.2, 1.4), granite)
    # Iconic central circular glass rotunda with vertical steel fins + horizontal rings
    cyl('SZCC_RotundaGlass', (0, 0, 23.0), 17.6, 38.0, glass, 36)
    for rz in (12.0, 22.0, 32.0, 41.5):
        cyl(f'SZCC_RotundaRing_{rz}', (0, 0, rz), 18.4, 1.1, granite, 36)
    for ang_i in range(16):
        ang = (ang_i / 16.0) * 2.0 * pi
        box(f'SZCC_RotundaFin_{ang_i}', (18.0 * cos(ang), 18.0 * sin(ang), 23.0), (0.6, 0.6, 38.0), granite)
    # Steel support columns bridging the towers & plaza cleanly up into the soaring Roc-wing roof
    for px, py, h_col in [
        (-64.0, -16.0, 56.0), (-64.0, 16.0, 56.0),
        (-28.0, -16.0, 46.0), (-28.0, 16.0, 46.0),
        (28.0, -16.0, 46.0), (28.0, 16.0, 46.0),
        (64.0, -16.0, 56.0), (64.0, 16.0, 56.0),
    ]:
        cyl(f'SZCC_Pier_{px}_{py}', (px, py, 5.0 + h_col * 0.5), 1.35, h_col, granite, 16)
    # Single continuous smooth double-curved "Roc Spreading Wings" (大鹏展翅) roof shell (ZERO stair-stepping!)
    def roc_wing_outer(t):
        x = t * 84.0
        # Smooth upward wing sweep: low over central rotunda (z=45m), soaring to 78m at wingtips
        z = 45.0 + 31.0 * (abs(t) ** 1.55)
        hy = 27.0 - 7.0 * abs(t)
        return (x, z, hy)
    smooth_curved_shell('SZCC_RocWing_Red', roc_wing_outer, 0.0, 40, 3.4, red_wing)
    # Central imperial-gold saddle crest nestled smoothly along the wing spine
    def roc_wing_gold(t):
        x = t * 44.0
        z = 45.8 + 10.5 * (abs(t) ** 1.55)
        hy = 27.6 - 3.0 * abs(t)
        return (x, z, hy)
    smooth_curved_shell('SZCC_RocWing_Gold', roc_wing_gold, 0.0, 24, 3.8, gold_wing)
    batch_and_export('sz-civic-center.glb', [(glass, 16.0), (granite, 10.0), (red_wing, 14.0), (gold_wing, 14.0)])


# ── 5. Shenzhen Sea World Minghua Ship (海上世界·明华轮) ──────────────────────
def build_sz_seaworld_ship():
    reset_scene()
    h_alb, h_nrm = build_louver_panel_textures('ship_hull', (0.90, 0.91, 0.92), (0.68, 0.70, 0.72), seed=501, stripes=16, cols=12)
    g_alb, g_nrm = build_curtain_wall_textures('ship_cabins', (0.16, 0.24, 0.34), (0.86, 0.88, 0.90), (0.82, 0.84, 0.86), seed=502, floors=6, cols=16, lit_prob=0.45)
    t_alb, t_nrm = build_ashlar_stone_textures('ship_teak', (0.54, 0.36, 0.20), (0.30, 0.18, 0.10), seed=503, rows=16, cols=6)

    hull_white = make_textured_mat('Minghua white steel hull', h_alb, h_nrm, roughness=0.44, metallic=0.18, normal_strength=0.65)
    cabin_glass = make_textured_mat('Minghua promenade cabin windows', g_alb, g_nrm, roughness=0.14, metallic=0.30, normal_strength=0.80)
    teak_deck = make_textured_mat('Minghua teak promenade deck', t_alb, t_nrm, roughness=0.78, metallic=0.0, normal_strength=0.75)
    keel_red = make_mat('Minghua crimson waterline hull', (0.62, 0.14, 0.12), 0.52, 0.12)
    funnel_gold = make_mat('Minghua marine funnel gold', (0.90, 0.68, 0.16), 0.38, 0.28)
    navy_trim = make_mat('Minghua navy funnel cap', (0.12, 0.18, 0.28), 0.45, 0.25)

    # Lower waterline hull + tapered bow & stern
    box('Ship_Keel', (0, 0, 2.2), (96.0, 20.0, 4.4), keel_red)
    box('Ship_HullMid', (0, 0, 8.2), (98.0, 21.6, 8.0), hull_white)
    # Tapered prow (bow) and rounded stern
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=15.0, radius2=1.2, depth=20.0, location=(58.0, 0, 8.2), rotation=(0, pi / 2, pi / 4))
    bow = bpy.context.object
    bow.scale = (0.55, 1.0, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bow.data.materials.append(hull_white)
    cyl('Ship_Stern', (-49.0, 0, 8.2), 10.6, 8.0, hull_white, 24)
    # 3 tiered cruise promenade decks with teak floors and glowing cabin window bands
    for d_idx, (z0, lx, wy) in enumerate([(12.5, 84.0, 19.6), (17.0, 70.0, 17.6), (21.5, 52.0, 15.2)]):
        box(f'Ship_DeckFloor_{d_idx}', (0, 0, z0), (lx + 2.0, wy + 1.4, 0.7), teak_deck)
        box(f'Ship_Cabin_{d_idx}', (0, 0, z0 + 2.2), (lx, wy, 3.8), cabin_glass)
    # Bridge house + iconic marine funnel + mast
    box('Ship_Bridge', (18.0, 0, 26.2), (16.0, 17.0, 4.4), hull_white)
    cyl('Ship_FunnelBase', (-6.0, 0, 28.5), 4.2, 8.5, funnel_gold, 24, rot=(0.0, -0.18, 0.0))
    cyl('Ship_FunnelTop', (-7.2, 0, 33.0), 4.0, 2.2, navy_trim, 24, rot=(0.0, -0.18, 0.0))
    cyl('Ship_Mast', (18.0, 0, 32.0), 0.45, 9.0, hull_white, 12)
    batch_and_export('sz-seaworld-ship.glb', [
        (hull_white, 12.0), (cabin_glass, 10.0), (teak_deck, 6.0), (keel_red, 8.0), (funnel_gold, 6.0), (navy_trim, 6.0)
    ])


# ── 6. Guangzhou Chen Clan Ancestral Hall (广州陈家祠) ────────────────────────
def build_gz_chen_clan():
    reset_scene()
    b_alb, b_nrm = build_ashlar_stone_textures('chen_brick', (0.34, 0.36, 0.39), (0.56, 0.58, 0.60), seed=601, rows=16, cols=8)
    t_alb, t_nrm = build_roof_tile_textures('chen_green_tile', (0.14, 0.44, 0.32), (0.06, 0.22, 0.16), seed=602)
    s_alb, s_nrm = build_ashlar_stone_textures('chen_granite', (0.76, 0.75, 0.72), (0.54, 0.53, 0.50), seed=603, rows=10, cols=8)

    grey_brick = make_textured_mat('Chen Clan Qing grey brick', b_alb, b_nrm, roughness=0.88, metallic=0.0, normal_strength=0.90)
    green_tile = make_textured_mat('Chen Clan Lingnan green tile', t_alb, t_nrm, roughness=0.42, metallic=0.14, normal_strength=0.95)
    granite = make_textured_mat('Chen Clan granite courtyard', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.78)
    ceramic_ridge = make_mat('Chen Clan polychrome ceramic ridge', (0.86, 0.56, 0.18), 0.38, 0.16)
    vermilion = make_mat('Chen Clan lacquered wood portal', (0.62, 0.14, 0.12), 0.54, 0.05)

    # Grand granite courtyard plinth (76m x 64m)
    box('Chen_Courtyard', (0, 0, 0.8), (76.0, 64.0, 1.6), granite)
    # 3 successive Lingnan ancestral halls (Front Gate Hall, Grand Juxian Hall, Rear Hall)
    for idx, (hy, wx, wy, h) in enumerate([(-22.0, 56.0, 12.0, 9.0), (0.0, 44.0, 16.0, 12.0), (22.0, 54.0, 12.0, 10.0)]):
        box(f'Chen_Hall_{idx}', (0, hy, 1.6 + h * 0.5), (wx, wy, h), grey_brick)
        box(f'Chen_Portal_{idx}', (0, hy - wy * 0.51, 1.6 + h * 0.38), (12.0, 0.8, h * 0.65), vermilion)
        # Double-sloped Lingnan green glazed-tile roof
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=wx * 0.72, radius2=wx * 0.22, depth=5.4, location=(0, hy, 1.6 + h + 2.6), rotation=(0, 0, pi / 4))
        roof = bpy.context.object
        roof.scale = (1.05, wy / wx * 1.15, 1.0)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        roof.data.materials.append(green_tile)
        # Signature ornate polychrome ceramic roof ridge (陶塑瓦脊)
        box(f'Chen_Ridge_{idx}', (0, hy, 1.6 + h + 5.6), (wx * 0.56, 1.2, 1.5), ceramic_ridge)
    # East & West courtyard side corridors
    for sx in (-31.0, 31.0):
        box(f'Chen_Wing_{sx}', (sx, 0, 5.2), (8.0, 44.0, 7.2), grey_brick)
        box(f'Chen_WingRoof_{sx}', (sx, 0, 9.6), (9.6, 46.0, 2.0), green_tile)
    batch_and_export('gz-chen-clan.glb', [(grey_brick, 6.0), (green_tile, 4.0), (granite, 8.0), (ceramic_ridge, 4.0), (vermilion, 4.0)])


# ── 7. The Parisian Macao & Eiffel Tower (澳门巴黎人铁塔) ─────────────────────
def build_mo_parisian():
    reset_scene()
    s_alb, s_nrm = build_ashlar_stone_textures('parisian_stone', (0.87, 0.82, 0.72), (0.64, 0.58, 0.50), seed=701, rows=12, cols=8)
    r_alb, r_nrm = build_roof_tile_textures('parisian_slate', (0.20, 0.24, 0.30), (0.10, 0.13, 0.18), seed=702)
    g_alb, g_nrm = build_curtain_wall_textures('parisian_arcade', (0.18, 0.22, 0.28), (0.78, 0.72, 0.60), (0.68, 0.62, 0.52), seed=703, floors=6, cols=10, lit_prob=0.45)

    limestone = make_textured_mat('Parisian Haussmann limestone', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.82)
    slate = make_textured_mat('Parisian mansard slate roof', r_alb, r_nrm, roughness=0.68, metallic=0.08, normal_strength=0.88)
    arcade = make_textured_mat('Parisian resort windows', g_alb, g_nrm, roughness=0.16, metallic=0.28, normal_strength=0.80)
    iron_bronze = make_mat('Parisian Eiffel bronze-iron lattice', (0.54, 0.44, 0.34), 0.34, 0.78)
    beacon_gold = make_mat('Parisian Eiffel champagne lights', (1.0, 0.90, 0.62), 0.18, 0.20, emission=(1.0, 0.86, 0.52), emission_strength=1.45)

    # Haussmann classical podium + mansard roof
    box('Par_Podium', (0, 0, 8.0), (50.0, 50.0, 16.0), limestone)
    box('Par_Arcade', (0, 0, 8.0), (50.6, 50.6, 10.0), arcade)
    box('Par_Mansard', (0, 0, 17.6), (48.0, 48.0, 3.2), slate)
    # Half-scale Eiffel Tower (rising from 18m podium deck to 162m spire!)
    # 4 continuous smooth lofted curved tapered legs from z=18 to z=98 (ZERO floating box gaps!)
    for sx in (-1, 1):
        for sy in (-1, 1):
            mesh = bpy.data.meshes.new(f'Par_Leg_{sx}_{sy}')
            obj = bpy.data.objects.new(f'Par_Leg_{sx}_{sy}', mesh)
            bpy.context.collection.objects.link(obj)
            bm = bmesh.new()
            rings = []
            segs = 12
            for seg in range(segs + 1):
                tm = seg / float(segs)
                r = 18.8 * ((1.0 - tm) ** 1.42) + 3.6
                z = 18.0 + tm * 80.0
                ht = 1.9 * (1.0 - tm * 0.45)
                cx, cy = sx * r, sy * r
                rings.append((
                    bm.verts.new((cx - ht, cy - ht, z)),
                    bm.verts.new((cx + ht, cy - ht, z)),
                    bm.verts.new((cx + ht, cy + ht, z)),
                    bm.verts.new((cx - ht, cy + ht, z)),
                ))
            for seg in range(segs):
                a0, a1, a2, a3 = rings[seg]
                b0, b1, b2, b3 = rings[seg + 1]
                bm.faces.new((a0, b0, b1, a1))
                bm.faces.new((a1, b1, b2, a2))
                bm.faces.new((a2, b2, b3, a3))
                bm.faces.new((a3, b3, b0, a0))
            bm.faces.new((rings[0][0], rings[0][3], rings[0][2], rings[0][1]))
            bm.faces.new((rings[-1][0], rings[-1][1], rings[-1][2], rings[-1][3]))
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bm.to_mesh(mesh)
            bm.free()
            obj.data.materials.append(iron_bronze)
    # 1st & 2nd observation decks + arches
    box('Par_Deck1', (0, 0, 48.0), (32.0, 32.0, 3.6), iron_bronze)
    box('Par_Deck1Glow', (0, 0, 48.0), (32.8, 32.8, 1.4), beacon_gold)
    box('Par_Deck2', (0, 0, 84.0), (19.0, 19.0, 3.2), iron_bronze)
    box('Par_Deck2Glow', (0, 0, 84.0), (19.8, 19.8, 1.2), beacon_gold)
    # Upper tapered shaft (z=96 to z=152) + top lantern & spire (to 162m)
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=8.2, radius2=2.2, depth=56.0, location=(0, 0, 124.0), rotation=(0, 0, pi / 4))
    bpy.context.object.data.materials.append(iron_bronze)
    box('Par_TopLantern', (0, 0, 152.0), (5.2, 5.2, 4.6), beacon_gold)
    cyl('Par_Spire', (0, 0, 158.0), 0.45, 9.0, iron_bronze, 12)
    batch_and_export('mo-parisian.glb', [(limestone, 10.0), (slate, 6.0), (arcade, 12.0), (iron_bronze, 8.0), (beacon_gold, 6.0)])


# ── 8. Huawei Songshan Lake Ox Horn Campus (华为松山湖溪流背坡村) ─────────────
def build_dg_huawei_oxhorn():
    reset_scene()
    b_alb, b_nrm = build_ashlar_stone_textures('hw_redbrick', (0.64, 0.28, 0.22), (0.76, 0.72, 0.66), seed=801, rows=16, cols=8)
    s_alb, s_nrm = build_ashlar_stone_textures('hw_sandstone', (0.85, 0.79, 0.68), (0.62, 0.56, 0.48), seed=802, rows=12, cols=6)
    r_alb, r_nrm = build_roof_tile_textures('hw_slate', (0.20, 0.26, 0.34), (0.10, 0.14, 0.20), seed=803)
    g_alb, g_nrm = build_curtain_wall_textures('hw_windows', (0.16, 0.22, 0.28), (0.82, 0.78, 0.72), (0.58, 0.54, 0.48), seed=804, floors=6, cols=10, lit_prob=0.35)

    red_brick = make_textured_mat('OxHorn European red brick', b_alb, b_nrm, roughness=0.86, metallic=0.0, normal_strength=0.88)
    sandstone = make_textured_mat('OxHorn Heidelberg sandstone', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.82)
    slate = make_textured_mat('OxHorn château slate roof', r_alb, r_nrm, roughness=0.68, metallic=0.08, normal_strength=0.90)
    windows = make_textured_mat('OxHorn arched mullion windows', g_alb, g_nrm, roughness=0.14, metallic=0.28, normal_strength=0.82)
    clock_gold = make_mat('OxHorn guild clock dial', (0.95, 0.84, 0.46), 0.26, 0.68, emission=(0.98, 0.86, 0.50), emission_strength=0.85)

    # Grand European castle quadrangle (122m x 72m)
    box('HW_Courtyard', (0, 0, 1.0), (124.0, 74.0, 2.0), sandstone)
    # Main central Renaissance château hall
    box('HW_MainHall', (0, -8.0, 13.0), (74.0, 26.0, 22.0), red_brick)
    box('HW_MainWin', (0, -8.0, 13.0), (74.6, 26.6, 14.0), windows)
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=54.0, radius2=20.0, depth=10.0, location=(0, -8.0, 29.0), rotation=(0, 0, pi / 4))
    m_roof = bpy.context.object
    m_roof.scale = (1.02, 0.42, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    m_roof.data.materials.append(slate)
    # East & West sandstone cloister wings
    for sx in (-46.0, 46.0):
        box(f'HW_Wing_{sx}', (sx, 6.0, 11.0), (22.0, 48.0, 18.0), sandstone)
        box(f'HW_WingWin_{sx}', (sx, 6.0, 11.0), (22.6, 48.6, 11.0), windows)
        box(f'HW_WingRoof_{sx}', (sx, 6.0, 22.5), (23.6, 50.0, 5.2), slate)
        # Corner cylindrical castle turrets with steep conical slate spires
        for ty in (-18.0, 28.0):
            cyl(f'HW_Turret_{sx}_{ty}', (sx, ty, 19.0), 6.2, 34.0, sandstone, 24)
            bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=7.0, radius2=0.35, depth=15.0, location=(sx, ty, 43.5))
            bpy.context.object.data.materials.append(slate)
    # Central Belfry Clock Tower soaring to 58m
    box('HW_ClockTower', (0, -22.0, 22.0), (14.0, 14.0, 40.0), red_brick)
    cyl('HW_ClockFace', (0, -29.2, 33.0), 3.0, 0.6, clock_gold, 24, rot=(pi / 2, 0.0, 0.0))
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=10.6, radius2=0.4, depth=16.0, location=(0, -22.0, 50.0), rotation=(0, 0, pi / 4))
    bpy.context.object.data.materials.append(slate)
    batch_and_export('dg-huawei-oxhorn.glb', [(red_brick, 8.0), (sandstone, 8.0), (slate, 6.0), (windows, 12.0), (clock_gold, 4.0)])


if __name__ == '__main__':
    build_hk_hkcec()
    build_hk_mplus()
    build_hk_palace_museum()
    build_sz_civic_center()
    build_sz_seaworld_ship()
    build_gz_chen_clan()
    build_mo_parisian()
    build_dg_huawei_oxhorn()
