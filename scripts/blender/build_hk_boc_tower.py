"""Rebuild Hong Kong Bank of China Tower (中银大厦) in metres with true PBR curtain wall.

Reference: I.M. Pei (1990), 1 Garden Road, Central, Hong Kong.
Roof height: 305 m; twin antenna spires reach 367.4 m; base footprint: 52 m x 52 m.
Features the iconic 4 rising triangular glass prisms with 45-deg sloped roofs,
white-silver diagonal space-frame exoskeleton, matte granite podium base,
and packed 512x512 reflective blue-silver architectural curtain-wall PBR texture.
"""

from math import sqrt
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


def build_curtain_wall_textures(size=512, tint=(0.14, 0.25, 0.36)):
    rng = random.Random(1990)
    albedo = [0.0] * (size * size * 4)
    normal = [0.0] * (size * size * 4)

    floors = 8
    cols = 12
    fh = size // floors
    cw = size // cols
    height_map = [0.5] * (size * size)

    # Subtle per-pane interior reflection/blind variation
    pane_var = {(r, c): rng.uniform(-0.045, 0.055) for r in range(floors) for c in range(cols)}
    lit_office = {(r, c): (rng.random() < 0.16) for r in range(floors) for c in range(cols)}

    for y in range(size):
        r = min(floors - 1, y // fh)
        ly = y % fh
        is_spandrel = ly < int(fh * 0.24)
        is_mullion_h = ly == 0 or ly == int(fh * 0.24)
        for x in range(size):
            c = min(cols - 1, x // cw)
            lx = x % cw
            is_mullion_v = lx < 2
            idx = (y * size + x) * 4

            if is_mullion_v or is_mullion_h:
                # Brushed anodized silver-white mullion
                albedo[idx] = 0.78
                albedo[idx + 1] = 0.81
                albedo[idx + 2] = 0.85
                albedo[idx + 3] = 1.0
                height_map[y * size + x] = 0.92
            elif is_spandrel:
                # Darker structural spandrel band
                albedo[idx] = tint[0] * 0.55
                albedo[idx + 1] = tint[1] * 0.58
                albedo[idx + 2] = tint[2] * 0.65
                albedo[idx + 3] = 1.0
                height_map[y * size + x] = 0.42
            else:
                v = pane_var[(r, c)]
                sky_grad = (ly / float(fh)) * 0.08
                warm = 0.07 if lit_office[(r, c)] else 0.0
                albedo[idx] = max(0.05, min(0.9, tint[0] + v + sky_grad + warm * 1.1))
                albedo[idx + 1] = max(0.08, min(0.92, tint[1] + v + sky_grad + warm * 0.9))
                albedo[idx + 2] = max(0.12, min(0.96, tint[2] + v + sky_grad * 1.3 + warm * 0.35))
                albedo[idx + 3] = 1.0
                height_map[y * size + x] = 0.50

    strength = 1.6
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

    return (
        make_packed_image('boc_glass_albedo', size, size, albedo, is_data=False),
        make_packed_image('boc_glass_normal', size, size, normal, is_data=True),
    )


def make_mat(name, color, roughness, metallic=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    if emission is not None and 'Emission Color' in bsdf.inputs:
        bsdf.inputs['Emission Color'].default_value = (*emission, 1)
        bsdf.inputs['Emission Strength'].default_value = emission_strength
    return mat


def make_glass_mat(name, alb_img, nrm_img):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = 0.10
    bsdf.inputs['Metallic'].default_value = 0.32
    t_alb = nt.nodes.new('ShaderNodeTexImage')
    t_alb.image = alb_img
    nt.links.new(t_alb.outputs['Color'], bsdf.inputs['Base Color'])
    t_nrm = nt.nodes.new('ShaderNodeTexImage')
    t_nrm.image = nrm_img
    nrm = nt.nodes.new('ShaderNodeNormalMap')
    nrm.inputs['Strength'].default_value = 0.65
    nt.links.new(t_nrm.outputs['Color'], nrm.inputs['Color'])
    nt.links.new(nrm.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


g_alb, g_nrm = build_curtain_wall_textures(512, tint=(0.14, 0.25, 0.37))
glass_mat = make_glass_mat('BOC reflective curtain wall', g_alb, g_nrm)
truss_mat = make_mat('BOC anodized aluminum truss', (0.86, 0.89, 0.93), 0.28, 0.65)
granite_mat = make_mat('BOC grey granite podium', (0.48, 0.49, 0.51), 0.84, 0.0)
spire_mat = make_mat('BOC stainless spire', (0.82, 0.85, 0.90), 0.22, 0.85)
beacon_mat = make_mat('BOC aviation beacon', (1.0, 0.22, 0.16), 0.2, 0.0, emission=(1.0, 0.18, 0.12), emission_strength=2.5)


def add_prism(name, pts_2d, z_base, z_top_fn, mat):
    """Build a vertical triangular prism with a sloped top face z = z_top_fn(x, y)."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)

    bm = bmesh.new()
    bot_verts = [bm.verts.new((x, y, z_base)) for (x, y) in pts_2d]
    top_verts = [bm.verts.new((x, y, z_top_fn(x, y))) for (x, y) in pts_2d]
    bm.faces.new(list(reversed(bot_verts)))
    bm.faces.new(top_verts)
    n = len(pts_2d)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((bot_verts[i], bot_verts[j], top_verts[j], top_verts[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    return obj


def add_beam(name, p0, p1, thickness, mat):
    v0 = Vector(p0)
    v1 = Vector(p1)
    dv = v1 - v0
    length = dv.length
    if length < 0.05:
        return None
    mid = (v0 + v1) * 0.5
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=mid)
    obj = bpy.context.object
    obj.name = name
    obj.scale = (thickness, thickness, length)
    obj.rotation_euler = dv.normalized().to_track_quat('Z', 'Y').to_euler()
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    return obj


def apply_world_box_uv(obj, tile_m=28.0):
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


# ── 1. Matte Hong Kong Grey Granite Podium (54m x 54m x 14m) ────────────────
bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 7.0))
pod = bpy.context.object
pod.name = 'Granite podium'
pod.dimensions = (54.0, 54.0, 14.0)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
pod.data.materials.append(granite_mat)

# ── 2. Four Rising Triangular Glass Prisms (24m half-span = 48m x 48m shaft) ─
H = 24.0
Z0 = 14.0
# 4 triangular quadrants meeting at (0,0), rising in authentic Pei sequence:
# Q1 (SW): 118m, Q2 (SE): 182m, Q3 (NW): 244m, Q4 (NE): 305m
quads = [
    ('Prism_Q1_SW', [(-H, -H), (0.0, -H), (-H, 0.0)], 118.0, lambda x, y: 118.0 + (x + y + H) * 0.55),
    ('Prism_Q1b',   [(0.0, 0.0), (0.0, -H), (-H, 0.0)], 118.0, lambda x, y: 118.0 + (x + y + H) * 0.55),
    ('Prism_Q2_SE', [(0.0, -H), (H, -H), (H, 0.0)], 182.0, lambda x, y: 182.0 + (-x + y + H) * 0.55),
    ('Prism_Q2b',   [(0.0, 0.0), (0.0, -H), (H, 0.0)], 182.0, lambda x, y: 182.0 + (-x + y + H) * 0.55),
    ('Prism_Q3_NW', [(-H, 0.0), (0.0, H), (-H, H)], 244.0, lambda x, y: 244.0 + (x - y + H) * 0.55),
    ('Prism_Q3b',   [(0.0, 0.0), (0.0, H), (-H, 0.0)], 244.0, lambda x, y: 244.0 + (x - y + H) * 0.55),
    ('Prism_Q4_NE', [(0.0, 0.0), (H, 0.0), (H, H)], 305.0, lambda x, y: 305.0 - ((H - x) + (H - y)) * 0.48),
    ('Prism_Q4b',   [(0.0, 0.0), (H, H), (0.0, H)], 305.0, lambda x, y: 305.0 - ((H - x) + (H - y)) * 0.48),
]
for qname, pts, _, zfn in quads:
    add_prism(qname, pts, Z0, zfn, glass_mat)

# ── 3. Iconic White-Silver Diagonal Space-Frame Exoskeleton ─────────────────
# Horizontal & X-braced mega-frames along all 4 outer facades up to each quadrant's height
T_COL = 1.55
T_DIAG = 1.15
bay_h = 46.0
# Outer corner & mid columns
outer_cols = [
    ((-H, -H), 118.0), ((0.0, -H), 182.0), ((H, -H), 182.0),
    ((H, 0.0), 305.0), ((H, H), 305.0), ((0.0, H), 305.0),
    ((-H, H), 244.0), ((-H, 0.0), 244.0),
]
for idx, ((cx, cy), top_z) in enumerate(outer_cols):
    add_beam(f'CornerCol_{idx}', (cx, cy, Z0), (cx, cy, top_z), T_COL, truss_mat)

# Facade mega-trusses (X-braces + horizontal ties) on all 4 sides
sides = [
    ((-H, -H), (H, -H), 118.0, 182.0),   # South
    ((H, -H), (H, H), 182.0, 305.0),     # East
    ((H, H), (-H, H), 305.0, 244.0),     # North
    ((-H, H), (-H, -H), 244.0, 118.0),   # West
]
for si, ((x0, y0), (x1, y1), h0, h1) in enumerate(sides):
    mx, my = (x0 + x1) * 0.5, (y0 + y1) * 0.5
    max_h = max(h0, h1)
    # Slight outward push so exoskeleton stands proud of the curtain wall
    nx = (y1 - y0) / (2 * H) * 0.45
    ny = -(x1 - x0) / (2 * H) * 0.45
    z = Z0
    level = 0
    while z + bay_h <= max_h + 6.0:
        z_next = min(z + bay_h, max_h)
        # Left half bay
        if z < h0 - 4.0:
            zt0 = min(z_next, h0)
            add_beam(f'H_{si}_{level}_L', (x0 + nx, y0 + ny, z), (mx + nx, my + ny, z), T_DIAG, truss_mat)
            add_beam(f'D1_{si}_{level}_L', (x0 + nx, y0 + ny, z), (mx + nx, my + ny, zt0), T_DIAG, truss_mat)
            add_beam(f'D2_{si}_{level}_L', (mx + nx, my + ny, z), (x0 + nx, y0 + ny, zt0), T_DIAG, truss_mat)
        # Right half bay
        if z < h1 - 4.0:
            zt1 = min(z_next, h1)
            add_beam(f'H_{si}_{level}_R', (mx + nx, my + ny, z), (x1 + nx, y1 + ny, z), T_DIAG, truss_mat)
            add_beam(f'D1_{si}_{level}_R', (mx + nx, my + ny, z), (x1 + nx, y1 + ny, zt1), T_DIAG, truss_mat)
            add_beam(f'D2_{si}_{level}_R', (x1 + nx, y1 + ny, z), (mx + nx, my + ny, zt1), T_DIAG, truss_mat)
        z += bay_h
        level += 1

# Sloped roof ridge frames on all 4 triangular crowns
add_beam('Crown_NE_1', (0.0, 0.0, 305.0 - 2 * H * 0.48), (H, H, 305.0), 1.4, truss_mat)
add_beam('Crown_NE_2', (H, 0.0, 305.0 - H * 0.48), (H, H, 305.0), 1.4, truss_mat)
add_beam('Crown_NE_3', (0.0, H, 305.0 - H * 0.48), (H, H, 305.0), 1.4, truss_mat)

# ── 4. Twin 62m Stainless-Steel Antenna Spires (Reaching 367.4m) ────────────
for idx, (sx, sy) in enumerate([(H - 4.5, H - 10.5), (H - 10.5, H - 4.5)]):
    bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=0.95, radius2=0.14, depth=62.4, location=(sx, sy, 305.0 + 31.2))
    sp = bpy.context.object
    sp.name = f'BOC_Spire_{idx}'
    sp.data.materials.append(spire_mat)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=0.45, location=(sx, sy, 367.4))
    bc = bpy.context.object
    bc.name = f'BOC_Beacon_{idx}'
    bc.data.materials.append(beacon_mat)

# Batch by material with clean world-scale box UVs on glass
for mat in (glass_mat, truss_mat, granite_mat, spire_mat, beacon_mat):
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
    if mat == glass_mat:
        apply_world_box_uv(joined, tile_m=28.0)
    joined["preserveFacade"] = True

bpy.ops.export_scene.gltf(
    filepath=str(OUT / 'landmark-boc-tower.glb'),
    export_format='GLB',
    export_extras=True,
    export_image_format='AUTO',
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=6,
)
