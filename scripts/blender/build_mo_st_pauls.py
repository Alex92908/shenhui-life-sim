"""Rebuild Macau Ruins of St. Paul's (澳门大三巴牌坊) in metres with true weathered granite PBR.

Reference: UNESCO World Heritage Site, Macau (1602–1640).
Granite facade: 23 m wide x 25.5 m tall (rising above 68 grand stone approach steps).
Features packed 512x512 weathered granite ashlar PBR albedo & normal maps (strictly matte),
5 Baroque tiers with Corinthian/Ionic pilasters, 3 ground arched doorways, recessed niches
with dark bronze statues, triangular Baroque pediment, and bronze summit cross.
"""

from math import cos, pi, sin
from pathlib import Path
import random

import bmesh
import bpy
from mathutils import Vector

OUT = Path(__file__).resolve().parents[2] / 'client/public/models/world/landmarks'
bpy.ops.wm.read_factory_settings(use_empty=True)


def make_packed_image(name, width, height, pixels_rgba, is_data=False):
    img = bpy.data.images.new(name=name, width=width, height=height, alpha=True)
    img.pixels.foreach_set(pixels_rgba)
    if is_data:
        img.colorspace_settings.name = 'Non-Color'
    img.pack()
    return img


def build_weathered_granite_textures(size=512):
    rng = random.Random(1640)
    albedo = [0.0] * (size * size * 4)
    normal = [0.0] * (size * size * 4)

    rows = 10
    cols = 5
    rh = size // rows
    cw = size // cols
    block_var = {(r, c): rng.uniform(-0.045, 0.04) for r in range(rows) for c in range(cols + 1)}
    height_map = [0.7] * (size * size)

    for y in range(size):
        r = min(rows - 1, y // rh)
        ly = y % rh
        off = (cw // 2) if (r % 2 == 1) else 0
        for x in range(size):
            sx = (x + off) % size
            c = min(cols - 1, sx // cw)
            lx = sx % cw
            idx = (y * size + x) * 4

            h1 = ((x * 73856093 ^ y * 19349663) & 255) / 255.0
            h2 = (((x // 3) * 15485863 ^ (y // 3) * 32452843) & 255) / 255.0
            speck = (h1 - 0.5) * 0.12 + (h2 - 0.5) * 0.08
            # Authentic tropical dark lichen/weathering patina streaks on St. Paul's granite
            patina = -0.09 if h2 < 0.22 else 0.0
            if ly < 3 or lx < 3:
                v = 0.34 + speck * 0.3
                albedo[idx] = v * 0.96
                albedo[idx + 1] = v * 0.93
                albedo[idx + 2] = v * 0.87
                albedo[idx + 3] = 1.0
                height_map[y * size + x] = 0.18
            else:
                bv = block_var[(r, c)]
                albedo[idx] = max(0.18, min(0.85, 0.58 + bv + speck + patina))
                albedo[idx + 1] = max(0.18, min(0.83, 0.55 + bv + speck + patina))
                albedo[idx + 2] = max(0.16, min(0.79, 0.49 + bv + speck + patina))
                albedo[idx + 3] = 1.0
                height_map[y * size + x] = 0.78 + speck * 0.5

    strength = 2.1
    for y in range(size):
        ym = (y - 1) % size
        yp = (y + 1) % size
        for x in range(size):
            xm = (x - 1) % size
            xp = (x + 1) % size
            dx = (height_map[y * size + xp] - height_map[y * size + xm]) * strength
            dy = (height_map[yp * size + x] - height_map[ym * size + x]) * strength
            v = Vector((-dx, -dy, 1.0)).normalized()
            idx = (y * size + x) * 4
            normal[idx] = v.x * 0.5 + 0.5
            normal[idx + 1] = v.y * 0.5 + 0.5
            normal[idx + 2] = v.z * 0.5 + 0.5
            normal[idx + 3] = 1.0

    return (
        make_packed_image('stpauls_granite_albedo', size, size, albedo, is_data=False),
        make_packed_image('stpauls_granite_normal', size, size, normal, is_data=True),
    )


def make_granite_mat(name, alb_img, nrm_img):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Metallic'].default_value = 0.0
    bsdf.inputs['Roughness'].default_value = 0.88
    if 'Specular IOR Level' in bsdf.inputs:
        bsdf.inputs['Specular IOR Level'].default_value = 0.20
    ta = nt.nodes.new('ShaderNodeTexImage')
    ta.image = alb_img
    nt.links.new(ta.outputs['Color'], bsdf.inputs['Base Color'])
    tn = nt.nodes.new('ShaderNodeTexImage')
    tn.image = nrm_img
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nm.inputs['Strength'].default_value = 1.05
    nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def make_mat(name, color, roughness, metallic=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    return mat


g_alb, g_nrm = build_weathered_granite_textures(512)
granite = make_granite_mat('St Pauls weathered granite', g_alb, g_nrm)
dark_recess = make_mat('St Pauls stone recess', (0.14, 0.13, 0.12), 0.92, 0.0)
bronze = make_mat('St Pauls baroque bronze', (0.20, 0.24, 0.18), 0.44, 0.68)


def box(name, center, size, mat, bevel=0.03):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=center)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        m = obj.modifiers.new('Bevel', 'BEVEL')
        m.width = bevel
        m.segments = 2
    obj.data.materials.append(mat)
    return obj


def cyl(name, center, radius, depth, mat, verts=16):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=center)
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(mat)
    return obj


def apply_world_box_uv(obj, tile_m=3.2):
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    wm = obj.matrix_world
    for face in bm.faces:
        n = (wm.to_3x3() @ face.normal).normalized()
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            p = wm @ loop.vert.co
            if az >= ax and az >= ay:
                u, v = p.x / tile_m, p.y / tile_m
            elif ax >= ay:
                u, v = p.y / tile_m, p.z / tile_m
            else:
                u, v = p.x / tile_m, p.z / tile_m
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(mesh)
    bm.free()


# ── 1. Grand Approach Stone Steps (Rising 5.4m in front of the facade) ──────
Z_PLAZA = 5.4
for si in range(18):
    t = si / 18.0
    step_z = (si + 0.5) * (Z_PLAZA / 18.0)
    step_y = -15.5 + si * 0.72
    box(f'Step_{si}', (0, step_y, step_z * 0.5), (26.0, 0.85, step_z), granite, 0.015)

# Top granite terrace platform beneath the facade
box('Terrace_Platform', (0, 0.0, Z_PLAZA * 0.5), (27.0, 7.5, Z_PLAZA), granite, 0.03)

# ── 2. Tier 1 (Ground Level: 3 Arched Doorways + 10 Ionic Columns) ──────────
Z1 = Z_PLAZA
H1 = 6.2
# Four solid piers framing 3 authentic open/recessed portals
for px, pw in ((-9.2, 4.6), (-3.8, 3.0), (3.8, 3.0), (9.2, 4.6)):
    box(f'T1_Pier_{px}', (px, 0, Z1 + H1 * 0.5), (pw, 2.2, H1), granite, 0.04)
# Lintels above the 3 doorways
box('T1_Lintel_Center', (0, 0, Z1 + H1 - 0.8), (4.8, 2.2, 1.6), granite, 0.03)
for sx in (-6.5, 6.5):
    box(f'T1_Lintel_Side_{sx}', (sx, 0, Z1 + H1 - 1.0), (2.8, 2.2, 2.0), granite, 0.03)
    box(f'T1_Recess_{sx}', (sx, 0.1, Z1 + 2.1), (2.2, 1.4, 4.2), dark_recess, 0.01)
box('T1_Recess_Center', (0, 0.1, Z1 + 2.3), (4.0, 1.4, 4.6), dark_recess, 0.01)
# Cornice 1
box('Cornice_1', (0, -0.15, Z1 + H1 + 0.45), (24.4, 2.9, 0.9), granite, 0.04)
for cx in (-10.8, -8.0, -4.8, -2.6, 2.6, 4.8, 8.0, 10.8):
    cyl(f'T1_Col_{cx}', (cx, -1.25, Z1 + H1 * 0.5), 0.34, H1, granite, 14)

# ── 3. Tier 2 (5 Bays, 10 Corinthian Columns & 4 Bronze Jesuit Statues) ─────
Z2 = Z1 + H1 + 0.9
H2 = 5.4
box('T2_Wall', (0, 0.1, Z2 + H2 * 0.5), (22.6, 1.9, H2), granite, 0.04)
box('Cornice_2', (0, -0.15, Z2 + H2 + 0.45), (23.8, 2.8, 0.9), granite, 0.04)
for cx in (-10.4, -7.8, -4.6, -2.2, 2.2, 4.6, 7.8, 10.4):
    cyl(f'T2_Col_{cx}', (cx, -1.05, Z2 + H2 * 0.5), 0.30, H2, granite, 14)
# Central window + 4 recessed bronze statue niches
box('T2_CenterWin', (0, -0.82, Z2 + 2.7), (2.2, 0.35, 3.0), dark_recess, 0.01)
for nx in (-6.2, -3.4, 3.4, 6.2):
    box(f'T2_Niche_{nx}', (nx, -0.82, Z2 + 2.6), (1.35, 0.32, 2.6), dark_recess, 0.01)
    cyl(f'T2_Statue_{nx}', (nx, -0.88, Z2 + 2.35), 0.28, 1.85, bronze, 12)

# ── 4. Tier 3 (Narrower 3-Bay Baroque Section with Side Scroll Volutes) ─────
Z3 = Z2 + H2 + 0.9
H3 = 5.0
box('T3_Wall', (0, 0.15, Z3 + H3 * 0.5), (14.4, 1.7, H3), granite, 0.04)
box('Cornice_3', (0, -0.10, Z3 + H3 + 0.40), (15.6, 2.5, 0.8), granite, 0.04)
for cx in (-6.4, -3.2, -1.8, 1.8, 3.2, 6.4):
    cyl(f'T3_Col_{cx}', (cx, -0.90, Z3 + H3 * 0.5), 0.27, H3, granite, 14)
# Baroque side scroll buttresses flanking Tier 3
for sx in (-1, 1):
    box(f'T3_ScrollA_{sx}', (sx * 8.6, 0.15, Z3 + 1.6), (3.0, 1.5, 3.2), granite, 0.28)
    box(f'T3_ScrollB_{sx}', (sx * 10.4, 0.15, Z3 + 0.8), (1.8, 1.4, 1.6), granite, 0.22)
    cyl(f'T3_Obelisk_{sx}', (sx * 10.6, 0.15, Z3 + 2.7), 0.26, 2.2, granite, 8)
# Central Virgin Mary bronze statue niche
box('T3_CenterNiche', (0, -0.70, Z3 + 2.5), (2.2, 0.36, 3.1), dark_recess, 0.01)
cyl('T3_Statue_Mary', (0, -0.78, Z3 + 2.25), 0.36, 2.15, bronze, 12)

# ── 5. Tier 4 + Triangular Baroque Pediment & Bronze Summit Cross ───────────
Z4 = Z3 + H3 + 0.8
H4 = 4.0
box('T4_Wall', (0, 0.2, Z4 + H4 * 0.5), (8.2, 1.5, H4), granite, 0.04)
box('Cornice_4', (0, 0.0, Z4 + H4 + 0.35), (9.2, 2.1, 0.7), granite, 0.04)
for cx in (-3.4, -1.7, 1.7, 3.4):
    cyl(f'T4_Col_{cx}', (cx, -0.68, Z4 + H4 * 0.5), 0.22, H4, granite, 12)
box('T4_Niche', (0, -0.56, Z4 + 2.0), (1.7, 0.30, 2.4), dark_recess, 0.01)
cyl('T4_Statue', (0, -0.62, Z4 + 1.85), 0.28, 1.7, bronze, 12)
for sx in (-1, 1):
    box(f'T4_Scroll_{sx}', (sx * 5.2, 0.2, Z4 + 1.4), (2.2, 1.3, 2.6), granite, 0.25)

# Triangular Baroque Pediment (Z5..Z5+3.8m)
Z5 = Z4 + H4 + 0.7
bpy.ops.mesh.primitive_cone_add(vertices=3, radius1=4.8, radius2=0.1, depth=3.8, location=(0, 0.2, Z5 + 1.9))
ped = bpy.context.object
ped.name = 'Baroque_Pediment'
ped.scale = (1.15, 0.22, 1.0)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
ped.data.materials.append(granite)

# Bronze summit cross
box('Cross_V', (0, 0.2, Z5 + 4.9), (0.24, 0.24, 2.4), bronze, 0.01)
box('Cross_H', (0, 0.2, Z5 + 5.4), (1.35, 0.24, 0.24), bronze, 0.01)

# Batch by material with world-scale box UV on granite
for mat in (granite, dark_recess, bronze):
    members = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0] == mat]
    if not members:
        continue
    bpy.ops.object.select_all(action='DESELECT')
    for o in members:
        o.select_set(True)
    bpy.context.view_layer.objects.active = members[0]
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.join()
    joined = bpy.context.object
    joined.name = mat.name
    if mat == granite:
        apply_world_box_uv(joined, tile_m=3.2)
    joined["preserveFacade"] = True

bpy.ops.export_scene.gltf(
    filepath=str(OUT / 'landmark-st-pauls.glb'),
    export_format='GLB',
    export_extras=True,
    export_image_format='AUTO',
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=6,
)
