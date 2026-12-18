"""Rebuild Hong Kong Two IFC (国际金融中心二期) in metres with true PBR curtain wall.

Reference: Cesar Pelli (2003), 8 Finance Street, Central, Hong Kong.
Total height: 415 m; base footprint: 58 m x 58 m chamfered obelisk.
Features 6 tapered setbacks, sculptural brushed-aluminum vertical architectural fins
forming the iconic IFC 2 crown, horizontal mechanical sky-louver bands, and a
packed 512x512 reflective silver-cyan architectural curtain-wall PBR texture.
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


def build_ifc_curtain_textures(size=512):
    rng = random.Random(2003)
    albedo = [0.0] * (size * size * 4)
    normal = [0.0] * (size * size * 4)

    floors = 10
    cols = 16
    fh = size // floors
    cw = size // cols
    height_map = [0.5] * (size * size)
    pane_var = {(r, c): rng.uniform(-0.04, 0.05) for r in range(floors) for c in range(cols)}
    lit_office = {(r, c): (rng.random() < 0.18) for r in range(floors) for c in range(cols)}

    for y in range(size):
        r = min(floors - 1, y // fh)
        ly = y % fh
        is_spandrel = ly < int(fh * 0.28)
        is_band = ly == 0 or ly == int(fh * 0.28)
        for x in range(size):
            c = min(cols - 1, x // cw)
            lx = x % cw
            is_fin = lx < 3
            idx = (y * size + x) * 4

            if is_fin or is_band:
                # Crisp silver-champagne anodized aluminum mullion
                albedo[idx] = 0.76
                albedo[idx + 1] = 0.80
                albedo[idx + 2] = 0.84
                albedo[idx + 3] = 1.0
                height_map[y * size + x] = 0.92
            elif is_spandrel:
                albedo[idx] = 0.28
                albedo[idx + 1] = 0.36
                albedo[idx + 2] = 0.43
                albedo[idx + 3] = 1.0
                height_map[y * size + x] = 0.42
            else:
                v = pane_var[(r, c)]
                grad = (ly / float(fh)) * 0.09
                warm = 0.065 if lit_office[(r, c)] else 0.0
                albedo[idx] = max(0.10, min(0.92, 0.24 + v + grad + warm * 1.2))
                albedo[idx + 1] = max(0.14, min(0.94, 0.36 + v + grad + warm * 0.95))
                albedo[idx + 2] = max(0.20, min(0.98, 0.46 + v + grad * 1.25 + warm * 0.35))
                albedo[idx + 3] = 1.0
                height_map[y * size + x] = 0.50

    strength = 1.8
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
        make_packed_image('ifc2_glass_albedo', size, size, albedo, is_data=False),
        make_packed_image('ifc2_glass_normal', size, size, normal, is_data=True),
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
    bsdf.inputs['Roughness'].default_value = 0.11
    bsdf.inputs['Metallic'].default_value = 0.34
    t_alb = nt.nodes.new('ShaderNodeTexImage')
    t_alb.image = alb_img
    nt.links.new(t_alb.outputs['Color'], bsdf.inputs['Base Color'])
    t_nrm = nt.nodes.new('ShaderNodeTexImage')
    t_nrm.image = nrm_img
    nrm = nt.nodes.new('ShaderNodeNormalMap')
    nrm.inputs['Strength'].default_value = 0.72
    nt.links.new(t_nrm.outputs['Color'], nrm.inputs['Color'])
    nt.links.new(nrm.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


g_alb, g_nrm = build_ifc_curtain_textures(512)
glass_mat = make_glass_mat('IFC2 silver-cyan glass', g_alb, g_nrm)
fin_mat = make_mat('IFC2 brushed aluminum fins', (0.82, 0.85, 0.89), 0.26, 0.72)
louver_mat = make_mat('IFC2 mechanical sky-louver', (0.32, 0.37, 0.42), 0.52, 0.45)
podium_mat = make_mat('IFC2 limestone podium', (0.68, 0.67, 0.64), 0.78, 0.04)
crown_glow = make_mat('IFC2 crown accent', (0.94, 0.96, 1.0), 0.25, 0.1, emission=(0.86, 0.92, 1.0), emission_strength=0.9)


def chamfered_box(name, z0, z1, half_w, chamfer, mat):
    """Create a chamfered square tower tier from z0 to z1."""
    h = half_w
    c = chamfer
    pts = [
        (-h + c, -h), (h - c, -h),
        (h, -h + c), (h, h - c),
        (h - c, h), (-h + c, h),
        (-h, h - c), (-h, -h + c),
    ]
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)

    bm = bmesh.new()
    bot = [bm.verts.new((x, y, z0)) for (x, y) in pts]
    top = [bm.verts.new((x, y, z1)) for (x, y) in pts]
    bm.faces.new(list(reversed(bot)))
    bm.faces.new(top)
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((bot[i], bot[j], top[j], top[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    return obj


def add_fin(name, x, y, z0, z1, sx, sy, rot_z, mat):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(x, y, (z0 + z1) * 0.5))
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = (sx, sy, z1 - z0)
    obj.rotation_euler.z = rot_z
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    return obj


def apply_world_box_uv(obj, tile_m=32.0):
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


# ── 1. Limestone & Glass Podium Base (0..18m) ───────────────────────────────
chamfered_box('IFC2_Podium', 0.0, 18.0, 31.0, 6.5, podium_mat)

# ── 2. Six Tapering Chamfered Glass Tiers (18m..392m) ───────────────────────
tiers = [
    (18.0, 92.0,  28.5, 6.5),
    (92.0, 168.0, 26.8, 6.2),
    (168.0, 240.0, 25.0, 5.8),
    (240.0, 306.0, 23.0, 5.4),
    (306.0, 360.0, 20.8, 5.0),
    (360.0, 392.0, 18.4, 4.5),
]
for idx, (z0, z1, hw, ch) in enumerate(tiers):
    chamfered_box(f'IFC2_Tier_{idx}', z0, z1, hw, ch, glass_mat)
    # Recessed mechanical louver sky-band at each setback
    if idx < len(tiers) - 1:
        chamfered_box(f'IFC2_Louver_{idx}', z1 - 3.6, z1 + 0.4, hw + 0.25, ch, louver_mat)

# ── 3. Signature Sculptural Vertical Aluminum Fins & Iconic 415m Crown ──────
# 8 major corner chamfer blades + 4 pairs of central facade ribs rising up into the sculpted crown!
for k in range(4):
    ang = k * pi / 2
    ca, sa = cos(ang), sin(ang)
    # Central pair of vertical silver ribs on each cardinal face
    for side in (-6.5, 6.5):
        # Stepped fin segments tracking the obelisk taper
        for z0, z1, hw in ((18.0, 168.0, 28.4), (168.0, 306.0, 25.0), (306.0, 392.0, 20.8)):
            px = ca * (hw + 0.55) - sa * side
            py = sa * (hw + 0.55) + ca * side
            add_fin(f'Fin_C_{k}_{side}_{int(z0)}', px, py, z0, z1, 1.4, 0.9, ang, fin_mat)
        # Crown vertical spire-fins shooting up from 360m to 415m!
        px = ca * 18.8 - sa * (side * 0.72)
        py = sa * 18.8 + ca * (side * 0.72)
        add_fin(f'Crown_Fin_C_{k}_{side}', px, py, 360.0, 415.0, 1.8, 0.95, ang, fin_mat)
    # Center tallest crown blade on each face (415m)
    px = ca * 19.0
    py = sa * 19.0
    add_fin(f'Crown_CenterBlade_{k}', px, py, 355.0, 415.0, 2.2, 1.15, ang, fin_mat)
    # Subtle vertical light strip on inner crown face
    add_fin(f'Crown_Glow_{k}', ca * 18.1, sa * 18.1, 386.0, 412.0, 0.35, 0.75, ang, crown_glow)

    # Diagonal corner chamfer crown fins (408m)
    ang_d = ang + pi / 4
    cd, sd = cos(ang_d), sin(ang_d)
    add_fin(f'Crown_DiagBlade_{k}', cd * 21.8, sd * 21.8, 345.0, 408.0, 1.8, 1.1, ang_d, fin_mat)

# Recessed rooftop mechanical core beneath the crown
chamfered_box('IFC2_CrownCore', 392.0, 405.0, 14.5, 3.6, louver_mat)

# Batch by material with clean world-scale box UVs on glass
for mat in (glass_mat, fin_mat, louver_mat, podium_mat, crown_glow):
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
        apply_world_box_uv(joined, tile_m=32.0)
    joined["preserveFacade"] = True

bpy.ops.export_scene.gltf(
    filepath=str(OUT / 'landmark-hk-ifc2.glb'),
    export_format='GLB',
    export_extras=True,
    export_image_format='AUTO',
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=6,
)
