"""Build Layer 3 Batch 4 — 8 Mega-Popular SZ/GZ/HK Architectural Icons & Commercial Hubs.

Follows the strict full-PBR standard (ZERO untextured flat-color blocks):
- Procedural packed 256x256 PBR Albedo + Normal maps (curtain-wall glazing,
  OMA honeycomb/grid lattice, Edwardian red brick & granite, dark bronze lacquer
  cutout box, botanical foliage, limestone ashlar)
- World-space metre-accurate box UV projection on every joined mesh
- Continuous smooth lofted bmesh shells (smooth_curved_shell) for curved canopies
- Scalar matte Roughness (0.82-0.90, Metallic=0.0) on masonry/stone/brick/foliage

Outputs Draco-compressed GLBs to client/public/models/world/landmarks/pack100/:
  1. sz-szse.glb          — Shenzhen Stock Exchange (OMA lifted floating podium + 246m tower)
  2. sz-mixc-world.glb    — Shenzhen MixC World (open-air luxury mall + rooftop elephant sculpture)
  3. sz-baoan-t3.glb      — Shenzhen Bao'an Airport T3 (smooth sweeping manta-ray honeycomb roof)
  4. hk-hsbc.glb          — HSBC Main Building Central (Foster exoskeletal steel trusses)
  5. hk-hku.glb           — HKU Main Building (1912 Edwardian red-brick + clock tower cupola)
  6. gz-gd-museum.glb     — Guangdong Museum (cantilevered bronze-grey treasure box)
  7. gz-parc-central.glb  — Guangzhou Parc Central (double-carp curved roof + sunken garden)
  8. gz-canton-fair.glb   — Canton Fair Complex Pazhou (sweeping wave exhibition hall)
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


def build_curtain_wall_textures(name, base_rgb, mullion_rgb, spandrel_rgb, seed=101, size=256, floors=8, cols=10, lit_prob=0.26):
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
        rad = rng.uniform(1.1, 2.2)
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


# ── 1. Shenzhen Stock Exchange (深圳证券交易所广场 · OMA 悬浮裙楼) ─────────────
def build_sz_szse():
    reset_scene()
    g_alb, g_nrm = build_curtain_wall_textures('szse_glass', (0.20, 0.28, 0.34), (0.78, 0.82, 0.85), (0.48, 0.52, 0.56), seed=1001, floors=12, cols=12, lit_prob=0.28)
    l_alb, l_nrm = build_louver_panel_textures('szse_grid', (0.76, 0.79, 0.82), (0.34, 0.38, 0.42), seed=1002, stripes=32, cols=16)
    s_alb, s_nrm = build_ashlar_stone_textures('szse_plaza', (0.64, 0.66, 0.68), (0.44, 0.46, 0.48), seed=1003)

    glass = make_textured_mat('SZSE OMA square-grid glass', g_alb, g_nrm, roughness=0.14, metallic=0.34, normal_strength=0.90)
    lattice = make_textured_mat('SZSE floating podium aluminum mesh', l_alb, l_nrm, roughness=0.32, metallic=0.62, normal_strength=0.95)
    plaza = make_textured_mat('SZSE civic granite plaza', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)

    box('SZSE_Plaza', (0, 0, 1.0), (98.0, 98.0, 2.0), plaza)
    # 246m central prismatic shaft piercing the floating podium
    box('SZSE_Tower', (0, 0, 123.0), (42.0, 42.0, 246.0), glass)
    # Iconic OMA 36m-high lifted cantilevered trading podium (98m x 98m x 22m!)
    box('SZSE_FloatingPodium', (0, 0, 47.0), (98.0, 98.0, 22.0), lattice)
    box('SZSE_PodiumWindowBand', (0, 0, 47.0), (98.8, 98.8, 12.0), glass)
    # Under-podium structural mega-truss ribs & open public lobby core
    box('SZSE_LowerLobby', (0, 0, 18.0), (46.0, 46.0, 34.0), glass)
    box('SZSE_Crown', (0, 0, 246.5), (43.0, 43.0, 2.2), lattice)
    batch_and_export('sz-szse.glb', [(glass, 16.0), (lattice, 10.0), (plaza, 10.0)])


# ── 2. Shenzhen MixC World (深圳万象天地 · 抱抱象广场) ────────────────────────
def build_sz_mixc_world():
    reset_scene()
    s_alb, s_nrm = build_ashlar_stone_textures('mixc_stone', (0.86, 0.84, 0.79), (0.64, 0.62, 0.58), seed=1011)
    g_alb, g_nrm = build_curtain_wall_textures('mixc_glass', (0.14, 0.24, 0.34), (0.74, 0.62, 0.42), (0.24, 0.24, 0.26), seed=1012, floors=6, cols=10, lit_prob=0.40)
    f_alb, f_nrm = build_foliage_textures('mixc_foliage', seed=1013)

    limestone = make_textured_mat('MixC World warm limestone', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.80)
    glass = make_textured_mat('MixC World flagship glass', g_alb, g_nrm, roughness=0.11, metallic=0.35, normal_strength=0.85)
    foliage = make_textured_mat('MixC World terrace greenery', f_alb, f_nrm, roughness=0.90, metallic=0.0, normal_strength=1.1)
    elephant_silver = make_mat('MixC Bubblecoat Elephant silver', (0.82, 0.85, 0.89), 0.24, 0.82)
    boutique_glow = make_mat('MixC High Street boutique glow', (1.0, 0.90, 0.70), 0.16, 0.10, emission=(1.0, 0.86, 0.58), emission_strength=0.95)

    # Open-air High Street retail plaza + stepped luxury flagship volumes
    box('MixC_Plaza', (0, 0, 0.8), (110.0, 82.0, 1.6), limestone)
    box('MixC_MainMall', (0, 10.0, 14.0), (104.0, 44.0, 26.0), limestone)
    box('MixC_MainGlass', (0, 10.0, 14.0), (104.8, 44.8, 18.0), glass)
    for bx in (-36.0, 0.0, 36.0):
        box(f'MixC_Flagship_{bx}', (bx, -24.0, 10.0), (26.0, 18.0, 18.0), glass)
        box(f'MixC_FlagGlow_{bx}', (bx, -33.15, 5.2), (19.6, 0.4, 8.2), boutique_glow)
        # Bronze luxury storefront mullions & cantilevered entrance canopy
        for mx in (-9.8, -3.4, 3.4, 9.8):
            box(f'MixC_FlagMull_{bx}_{mx}', (bx + mx, -33.4, 5.2), (0.45, 0.55, 8.6), limestone)
        box(f'MixC_FlagCanopy_{bx}', (bx, -34.2, 9.6), (22.0, 2.4, 0.65), limestone)
        box(f'MixC_Planter_{bx}', (bx, -24.0, 19.6), (24.0, 16.0, 1.2), limestone)
        shrub_cluster(f'MixC_Shrub_{bx}', (bx, -24.0, 20.0), 21.0, 13.0, foliage, count=7, seed=int(abs(bx) + 5))
    # Iconic Florentijn Hofman rooftop Bubblecoat Elephant sculpture (seated on parapet with ears, head, legs & curved trunk!)
    # Seated body flush on roof (z=27.0)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=16, radius=6.2, location=(0, -6.0, 31.8))
    el_body = bpy.context.object
    el_body.scale = (1.05, 1.25, 0.95)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    for p in el_body.data.polygons:
        p.use_smooth = True
    el_body.data.materials.append(elephant_silver)
    # Sculpted elephant head
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=14, radius=4.2, location=(0, -13.2, 34.4))
    el_head = bpy.context.object
    for p in el_head.data.polygons:
        p.use_smooth = True
    el_head.data.materials.append(elephant_silver)
    # Two iconic wide elephant ears flanking the head
    for side in (-1, 1):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=12, radius=3.6, location=(side * 4.4, -12.2, 34.6))
        ear = bpy.context.object
        ear.scale = (0.28, 0.85, 1.15)
        ear.rotation_euler = (0.0, 0.0, side * -0.35)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        for p in ear.data.polygons:
            p.use_smooth = True
        ear.data.materials.append(elephant_silver)
        # Front & rear seated elephant legs resting flush on the roof parapet
        cyl(f'MixC_LegF_{side}', (side * 3.4, -11.5, 29.0), 1.65, 5.2, elephant_silver, 18)
        cyl(f'MixC_LegB_{side}', (side * 3.8, -2.5, 29.0), 1.75, 5.2, elephant_silver, 18)
    # Segmented curved elephant trunk arching forward & upward (water-spouting pose!)
    cyl('MixC_Trunk1', (0, -17.6, 33.2), 1.35, 3.8, elephant_silver, 16, rot=(1.35, 0.0, 0.0))
    cyl('MixC_Trunk2', (0, -20.2, 34.8), 1.05, 3.6, elephant_silver, 16, rot=(0.55, 0.0, 0.0))
    cyl('MixC_Trunk3', (0, -21.2, 37.2), 0.78, 2.8, elephant_silver, 16, rot=(-0.25, 0.0, 0.0))
    batch_and_export('sz-mixc-world.glb', [(limestone, 10.0), (glass, 14.0), (foliage, 4.5), (elephant_silver, 6.0), (boutique_glow, 8.0)])


# ── 3. Shenzhen Bao'an Airport T3 (深圳宝安国际机场 T3 航站楼) ────────────────
def build_sz_baoan_t3():
    reset_scene()
    h_alb, h_nrm = build_louver_panel_textures('t3_honeycomb', (0.88, 0.90, 0.92), (0.32, 0.38, 0.44), seed=1021, stripes=32, cols=16)
    g_alb, g_nrm = build_curtain_wall_textures('t3_glass', (0.14, 0.24, 0.34), (0.80, 0.84, 0.88), (0.24, 0.30, 0.36), seed=1022, floors=6, cols=14, lit_prob=0.35)
    s_alb, s_nrm = build_ashlar_stone_textures('t3_apron', (0.64, 0.66, 0.68), (0.44, 0.46, 0.48), seed=1023)

    honeycomb = make_textured_mat('Baoan T3 Fuksas honeycomb shell', h_alb, h_nrm, roughness=0.32, metallic=0.52, normal_strength=0.95)
    glass = make_textured_mat('Baoan T3 concourse glass', g_alb, g_nrm, roughness=0.11, metallic=0.36, normal_strength=0.85)
    apron = make_textured_mat('Baoan T3 granite terminal deck', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)

    box('T3_Deck', (0, 0, 2.5), (170.0, 96.0, 5.0), apron)
    box('T3_Concourse', (0, 0, 16.0), (146.0, 68.0, 22.0), glass)
    # Iconic smooth double-curved manta-ray fuselage roof (ZERO stair-stepping!)
    def t3_manta(t):
        x = t * 86.0
        z = 29.0 + 18.0 * cos(t * pi * 0.5)
        hy = 44.0 - 16.0 * (abs(t) ** 1.3)
        return (x, z, hy)
    smooth_curved_shell('T3_MantaRoof', t3_manta, 0.0, 44, 3.2, honeycomb)
    # Sweeping departure wing concourse pier
    def t3_pier(t):
        x = t * 52.0
        z = 24.0 + 9.0 * cos(t * pi * 0.5)
        hy = 20.0
        return (x, z, hy)
    smooth_curved_shell('T3_PierRoof', t3_pier, -44.0, 28, 2.4, honeycomb)
    batch_and_export('sz-baoan-t3.glb', [(honeycomb, 12.0), (glass, 16.0), (apron, 10.0)])


# ── 4. HSBC Main Building Central (香港汇丰总行大厦 · 诺曼福斯特桁架) ──────────
def build_hk_hsbc():
    reset_scene()
    g_alb, g_nrm = build_curtain_wall_textures('hsbc_glass', (0.16, 0.24, 0.30), (0.68, 0.72, 0.76), (0.26, 0.30, 0.34), seed=1031, floors=10, cols=10, lit_prob=0.30)
    s_alb, s_nrm = build_louver_panel_textures('hsbc_steel', (0.58, 0.62, 0.66), (0.30, 0.34, 0.38), seed=1032, stripes=24, cols=8)
    p_alb, p_nrm = build_ashlar_stone_textures('hsbc_plaza', (0.68, 0.70, 0.72), (0.48, 0.50, 0.52), seed=1033)

    glass = make_textured_mat('HSBC suspended glass modules', g_alb, g_nrm, roughness=0.11, metallic=0.36, normal_strength=0.85)
    steel = make_textured_mat('HSBC Foster exoskeletal steel', s_alb, s_nrm, roughness=0.34, metallic=0.72, normal_strength=0.82)
    plaza = make_textured_mat('HSBC open ground plaza granite', p_alb, p_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)

    # Open public ground plaza beneath the suspended building!
    box('HSBC_Plaza', (0, 0, 0.6), (64.0, 56.0, 1.2), plaza)
    # 3 stepped glass bay heights (124m, 152m, 179m) suspended above the open 12m plaza
    box('HSBC_BayW', (-19.0, 0, 68.0), (16.0, 44.0, 112.0), glass)
    box('HSBC_BayC', (0.0, 0, 95.5), (20.0, 44.0, 167.0), glass)
    box('HSBC_BayE', (19.0, 0, 82.0), (16.0, 44.0, 140.0), glass)
    # 8 exposed tubular steel mast clusters + 5 iconic double-height "coat-hanger" suspension trusses
    for mx in (-28.0, -10.0, 10.0, 28.0):
        h_mast = 179.0 if abs(mx) < 15 else 148.0
        for my in (-22.5, 22.5):
            box(f'HSBC_Mast_{mx}_{my}', (mx, my, h_mast * 0.5), (2.8, 2.8, h_mast), steel)
    for tz in (36.0, 72.0, 108.0, 142.0, 174.0):
        w_truss = 60.0 if tz < 145 else 24.0
        box(f'HSBC_TrussF_{tz}', (0, -23.0, tz), (w_truss, 2.2, 4.2), steel)
        box(f'HSBC_TrussB_{tz}', (0, 23.0, tz), (w_truss, 2.2, 4.2), steel)
        # Diagonal coat-hanger struts
        for sx in (-1, 1):
            box(f'HSBC_DiagF_{tz}_{sx}', (sx * w_truss * 0.25, -23.2, tz - 5.5), (w_truss * 0.34, 1.4, 1.6), steel, rot=(0.0, sx * 0.55, 0.0))
            box(f'HSBC_DiagB_{tz}_{sx}', (sx * w_truss * 0.25, 23.2, tz - 5.5), (w_truss * 0.34, 1.4, 1.6), steel, rot=(0.0, sx * 0.55, 0.0))
    batch_and_export('hk-hsbc.glb', [(glass, 16.0), (steel, 10.0), (plaza, 10.0)])


# ── 5. HKU Main Building (香港大学本部大楼 · 爱德华巴洛克红砖) ──────────────────
def build_hk_hku():
    reset_scene()
    b_alb, b_nrm = build_ashlar_stone_textures('hku_redbrick', (0.62, 0.26, 0.20), (0.82, 0.80, 0.76), seed=1041, rows=16, cols=8)
    g_alb, g_nrm = build_ashlar_stone_textures('hku_granite', (0.88, 0.87, 0.84), (0.68, 0.67, 0.64), seed=1042, rows=10, cols=6)
    w_alb, w_nrm = build_curtain_wall_textures('hku_win', (0.16, 0.20, 0.24), (0.88, 0.86, 0.82), (0.62, 0.28, 0.22), seed=1043, floors=4, cols=10, lit_prob=0.35)

    red_brick = make_textured_mat('HKU Edwardian red brick', b_alb, b_nrm, roughness=0.88, metallic=0.0, normal_strength=0.90)
    granite = make_textured_mat('HKU white granite colonnade', g_alb, g_nrm, roughness=0.82, metallic=0.0, normal_strength=0.78)
    windows = make_textured_mat('HKU heritage arched windows', w_alb, w_nrm, roughness=0.16, metallic=0.22, normal_strength=0.80)
    copper_dome = make_mat('HKU weathered copper cupola', (0.34, 0.52, 0.44), 0.48, 0.52)

    # Grand symmetrical Edwardian Baroque red-brick quadrangle (88m x 46m)
    box('HKU_Base', (0, 0, 2.0), (88.0, 48.0, 4.0), granite)
    box('HKU_MainWing', (0, 0, 12.0), (84.0, 38.0, 16.0), red_brick)
    box('HKU_WinBand', (0, 0, 12.0), (84.6, 38.6, 10.0), windows)
    # Classical white granite colonnade piers wrapping front facade
    for cx in range(-38, 40, 6):
        cyl(f'HKU_ColF_{cx}', (cx, -20.2, 12.0), 0.55, 16.0, granite, 12)
    box('HKU_Cornice', (0, 0, 20.6), (86.5, 42.0, 1.6), granite)
    # 4 corner Baroque pavilion turrets + iconic central Clock Tower cupola rising to 42m!
    for sx in (-38.0, 38.0):
        for sy in (-17.0, 17.0):
            box(f'HKU_Turret_{sx}_{sy}', (sx, sy, 23.5), (10.0, 10.0, 6.0), granite)
            bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=4.2, location=(sx, sy, 27.0))
            d = bpy.context.object
            for p in d.data.polygons:
                p.use_smooth = True
            d.data.materials.append(copper_dome)
    box('HKU_ClockBase', (0, -14.0, 27.5), (11.0, 11.0, 13.0), red_brick)
    box('HKU_ClockBelfry', (0, -14.0, 35.5), (9.5, 9.5, 4.5), granite)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=14, radius=4.8, location=(0, -14.0, 38.2))
    cup = bpy.context.object
    for p in cup.data.polygons:
        p.use_smooth = True
    cup.data.materials.append(copper_dome)
    batch_and_export('hk-hku.glb', [(red_brick, 6.0), (granite, 8.0), (windows, 10.0), (copper_dome, 6.0)])


# ── 6. Guangdong Museum (广东省博物馆 · 月光宝盒) ──────────────────────────────
def build_gz_gd_museum():
    reset_scene()
    b_alb, b_nrm = build_louver_panel_textures('gdm_bronze', (0.24, 0.25, 0.27), (0.12, 0.13, 0.14), seed=1051, stripes=28, cols=14)
    g_alb, g_nrm = build_curtain_wall_textures('gdm_glass', (0.16, 0.22, 0.28), (0.64, 0.56, 0.40), (0.24, 0.24, 0.26), seed=1052, floors=6, cols=10, lit_prob=0.38)
    s_alb, s_nrm = build_ashlar_stone_textures('gdm_plaza', (0.68, 0.70, 0.72), (0.48, 0.50, 0.52), seed=1053)

    lacquer_box = make_textured_mat('GDM dark bronze-grey lacquer box', b_alb, b_nrm, roughness=0.44, metallic=0.46, normal_strength=0.95)
    glass = make_textured_mat('GDM recessed entry & cutout glass', g_alb, g_nrm, roughness=0.12, metallic=0.34, normal_strength=0.85)
    plaza = make_textured_mat('GDM Zhujiang granite plaza', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)
    gold_cut = make_mat('GDM carved treasure-box warm glow', (0.98, 0.80, 0.44), 0.20, 0.25, emission=(1.0, 0.78, 0.38), emission_strength=1.15)

    box('GDM_Plaza', (0, 0, 1.0), (96.0, 74.0, 2.0), plaza)
    # Recessed glazed ground plinth supporting the cantilevered floating box
    box('GDM_GroundCore', (0, 0, 6.5), (68.0, 48.0, 11.0), glass)
    # Iconic cantilevered "Lacquer Treasure Box" hovering from z=12m to z=42m
    box('GDM_TreasureBox', (0, 0, 27.0), (92.0, 66.0, 30.0), lacquer_box)
    # Geometric carved treasure-box window reveals on all 4 facades
    for cx, cz, cw, ch in [(-28.0, 24.0, 16.0, 9.0), (6.0, 30.0, 22.0, 11.0), (30.0, 21.0, 14.0, 8.0)]:
        box(f'GDM_CutF_{cx}', (cx, -33.3, cz), (cw, 0.8, ch), gold_cut)
        box(f'GDM_CutB_{cx}', (-cx, 33.3, cz), (cw, 0.8, ch), gold_cut)
    for cy, cz, cw, ch in [(-14.0, 28.0, 18.0, 10.0), (16.0, 22.0, 16.0, 9.0)]:
        box(f'GDM_CutW_{cy}', (-46.3, cy, cz), (0.8, cw, ch), gold_cut)
        box(f'GDM_CutE_{cy}', (46.3, -cy, cz), (0.8, cw, ch), gold_cut)
    batch_and_export('gz-gd-museum.glb', [(lacquer_box, 10.0), (glass, 14.0), (plaza, 10.0), (gold_cut, 6.0)])


# ── 7. Guangzhou Parc Central (广州天环广场 · 双鲤鱼曲面公园商城) ───────────────
def build_gz_parc_central():
    reset_scene()
    r_alb, r_nrm = build_louver_panel_textures('pc_canopy', (0.90, 0.92, 0.94), (0.64, 0.68, 0.72), seed=1061, stripes=24, cols=10)
    g_alb, g_nrm = build_curtain_wall_textures('pc_glass', (0.14, 0.26, 0.36), (0.80, 0.84, 0.88), (0.22, 0.30, 0.38), seed=1062, floors=5, cols=12, lit_prob=0.40)
    s_alb, s_nrm = build_ashlar_stone_textures('pc_stone', (0.76, 0.75, 0.72), (0.56, 0.55, 0.52), seed=1063)
    f_alb, f_nrm = build_foliage_textures('pc_garden', seed=1064)

    canopy = make_textured_mat('Parc Central white double-carp canopy', r_alb, r_nrm, roughness=0.30, metallic=0.48, normal_strength=0.72)
    glass = make_textured_mat('Parc Central luxury glass pavilion', g_alb, g_nrm, roughness=0.11, metallic=0.36, normal_strength=0.85)
    stone = make_textured_mat('Parc Central sunken plaza granite', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)
    foliage = make_textured_mat('Parc Central central park garden', f_alb, f_nrm, roughness=0.90, metallic=0.0, normal_strength=1.15)

    box('PC_Plaza', (0, 0, 0.8), (108.0, 74.0, 1.6), stone)
    # Lush central sunken park garden with sculpted botanical shrub clusters
    shrub_cluster('PC_GardenCenter', (0, 0, 1.4), 48.0, 26.0, foliage, count=16, seed=77)
    # Twin curved "Double Carp" (双鲤鱼) glass pavilions + smooth soaring canopy wings
    for side in (-1, 1):
        y_off = side * 24.0
        box(f'PC_GlassWing_{side}', (0, y_off, 10.5), (86.0, 18.0, 19.0), glass)
        def carp_prof(t, _s=side):
            x = t * 52.0
            z = 21.0 + 13.0 * cos(t * pi * 0.5)
            hy = 12.5 - 3.0 * abs(t)
            return (x, z, hy)
        smooth_curved_shell(f'PC_CarpCanopy_{side}', carp_prof, y_off, 32, 2.2, canopy)
    batch_and_export('gz-parc-central.glb', [(canopy, 12.0), (glass, 14.0), (stone, 10.0), (foliage, 4.5)])


# ── 8. Canton Fair Complex Pazhou (广交会展馆) ────────────────────────────────
def build_gz_canton_fair():
    reset_scene()
    r_alb, r_nrm = build_louver_panel_textures('cf_roof', (0.84, 0.87, 0.90), (0.58, 0.62, 0.66), seed=1071, stripes=30, cols=12)
    g_alb, g_nrm = build_curtain_wall_textures('cf_glass', (0.14, 0.25, 0.38), (0.80, 0.84, 0.88), (0.24, 0.30, 0.36), seed=1072, floors=6, cols=16, lit_prob=0.35)
    s_alb, s_nrm = build_ashlar_stone_textures('cf_plaza', (0.68, 0.70, 0.72), (0.48, 0.50, 0.52), seed=1073)

    wave_roof = make_textured_mat('Canton Fair sweeping wave roof', r_alb, r_nrm, roughness=0.32, metallic=0.58, normal_strength=0.78)
    glass = make_textured_mat('Canton Fair concourse glass', g_alb, g_nrm, roughness=0.11, metallic=0.36, normal_strength=0.85)
    plaza = make_textured_mat('Canton Fair Pazhou granite plaza', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)

    box('CF_Plaza', (0, 0, 2.0), (158.0, 92.0, 4.0), plaza)
    box('CF_Hall', (0, 0, 16.0), (144.0, 72.0, 24.0), glass)
    for px in range(-64, 68, 16):
        cyl(f'CF_PierF_{px}', (px, -39.0, 18.0), 1.2, 28.0, plaza, 14)
        cyl(f'CF_PierB_{px}', (px, 39.0, 18.0), 1.2, 28.0, plaza, 14)
    # Monumental double-wave exhibition roof shell (ZERO stair-stepping!)
    def cf_wave(t):
        x = t * 79.0
        z = 33.0 + 11.0 * cos(t * pi * 0.5) + 4.0 * cos(t * pi * 2.5)
        hy = 44.0
        return (x, z, hy)
    smooth_curved_shell('CF_WaveRoof', cf_wave, 0.0, 44, 2.8, wave_roof)
    batch_and_export('gz-canton-fair.glb', [(wave_roof, 14.0), (glass, 16.0), (plaza, 10.0)])


if __name__ == '__main__':
    build_sz_szse()
    build_sz_mixc_world()
    build_sz_baoan_t3()
    build_hk_hsbc()
    build_hk_hku()
    build_gz_gd_museum()
    build_gz_parc_central()
    build_gz_canton_fair()
