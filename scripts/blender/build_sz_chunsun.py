"""Rebuild Shenzhen China Resources Tower「春笋」(392.5 m) in metres with true PBR curtain wall.

Reference: Kohn Pedersen Fox (KPF), 2018, Houhai, Nanshan, Shenzhen.
Total height: 392.5 m; circular tapered bamboo-shoot profile (base radius 34 m -> pointed crown).
Features 28 vertical/tapered brushed-titanium structural ribs, concentric steel diagrid rings,
packed 512x512 reflective silver-blue curtain-wall PBR albedo & normal maps, and luminous glass spire.
"""

from math import cos, pi, sin, sqrt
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


def build_chunsun_glass_textures(size=512):
    rng = random.Random(2018)
    albedo = [0.0] * (size * size * 4)
    normal = [0.0] * (size * size * 4)

    floors = 12
    cols = 16
    fh = size // floors
    cw = size // cols
    height_map = [0.5] * (size * size)
    pane_var = {(r, c): rng.uniform(-0.04, 0.05) for r in range(floors) for c in range(cols)}
    lit = {(r, c): (rng.random() < 0.20) for r in range(floors) for c in range(cols)}

    for y in range(size):
        r = min(floors - 1, y // fh)
        ly = y % fh
        is_spandrel = ly < int(fh * 0.26)
        is_h = ly == 0
        for x in range(size):
            c = min(cols - 1, x // cw)
            lx = x % cw
            is_v = lx < 2
            idx = (y * size + x) * 4

            if is_v or is_h:
                albedo[idx], albedo[idx + 1], albedo[idx + 2], albedo[idx + 3] = 0.78, 0.82, 0.86, 1.0
                height_map[y * size + x] = 0.90
            elif is_spandrel:
                albedo[idx], albedo[idx + 1], albedo[idx + 2], albedo[idx + 3] = 0.22, 0.30, 0.38, 1.0
                height_map[y * size + x] = 0.42
            else:
                v = pane_var[(r, c)]
                g = (ly / float(fh)) * 0.08
                w = 0.07 if lit[(r, c)] else 0.0
                albedo[idx] = max(0.08, min(0.92, 0.20 + v + g + w * 1.2))
                albedo[idx + 1] = max(0.12, min(0.95, 0.33 + v + g + w * 0.95))
                albedo[idx + 2] = max(0.18, min(0.98, 0.45 + v + g * 1.2 + w * 0.35))
                albedo[idx + 3] = 1.0
                height_map[y * size + x] = 0.50

    strength = 1.7
    for y in range(size):
        ym, yp = (y - 1) % size, (y + 1) % size
        for x in range(size):
            xm, xp = (x - 1) % size, (x + 1) % size
            dx = (height_map[y * size + xp] - height_map[y * size + xm]) * strength
            dy = (height_map[yp * size + x] - height_map[ym * size + x]) * strength
            vec = Vector((-dx, -dy, 1.0)).normalized()
            idx = (y * size + x) * 4
            normal[idx], normal[idx + 1], normal[idx + 2], normal[idx + 3] = vec.x * 0.5 + 0.5, vec.y * 0.5 + 0.5, vec.z * 0.5 + 0.5, 1.0

    return (
        make_packed_image('chunsun_glass_albedo', size, size, albedo, is_data=False),
        make_packed_image('chunsun_glass_normal', size, size, normal, is_data=True),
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


def make_glass_mat(name, alb, nrm):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = 0.10
    bsdf.inputs['Metallic'].default_value = 0.34
    ta = nt.nodes.new('ShaderNodeTexImage')
    ta.image = alb
    nt.links.new(ta.outputs['Color'], bsdf.inputs['Base Color'])
    tn = nt.nodes.new('ShaderNodeTexImage')
    tn.image = nrm
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nm.inputs['Strength'].default_value = 0.70
    nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


g_alb, g_nrm = build_chunsun_glass_textures(512)
glass_mat = make_glass_mat('Chunsun silver-blue glass', g_alb, g_nrm)
rib_mat = make_mat('Chunsun titanium ribs', (0.82, 0.85, 0.89), 0.28, 0.78)
crown_glow = make_mat('Chunsun luminous crown', (0.94, 0.96, 1.0), 0.16, 0.12, emission=(0.82, 0.92, 1.0), emission_strength=1.1)
podium_mat = make_mat('Chunsun granite plinth', (0.58, 0.60, 0.62), 0.82, 0.02)


def chunsun_radius(z):
    """Authentic KPF bamboo-shoot / bullet profile (r=33.5m at base, swells slightly at z=75m, tapers smoothly to point at 392.5m)."""
    t = max(0.0, min(1.0, z / 392.5))
    if t < 0.20:
        return 32.5 + sin((t / 0.20) * (pi * 0.5)) * 2.5
    u = (t - 0.20) / 0.80
    # Smooth ogive bullet curve
    return max(0.4, 35.0 * pow(max(0.0, 1.0 - pow(u, 1.65)), 0.72))


def add_tube(name, p0, p1, radius, mat, verts=6):
    dv = p1 - p0
    length = dv.length
    if length < 0.1:
        return None
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=length, location=(p0 + p1) * 0.5)
    obj = bpy.context.object
    obj.name = name
    obj.rotation_euler = dv.normalized().to_track_quat('Z', 'Y').to_euler()
    obj.data.materials.append(mat)
    return obj


# ── 1. Circular Granite Plaza Plinth (0..10m) ───────────────────────────────
bpy.ops.mesh.primitive_cylinder_add(vertices=36, radius=36.0, depth=10.0, location=(0, 0, 5.0))
pod = bpy.context.object
pod.name = 'Chunsun_Plinth'
pod.data.materials.append(podium_mat)

# ── 2. Smooth Ogive Glass Curtain-Wall Tower Body (10m..392.5m) ─────────────
mesh = bpy.data.meshes.new('Chunsun_Body')
body_obj = bpy.data.objects.new('Chunsun_Body', mesh)
bpy.context.collection.objects.link(body_obj)
body_obj.data.materials.append(glass_mat)

bm = bmesh.new()
uv_layer = bm.loops.layers.uv.verify()
N_SEGS = 36
Z_LEVELS = 24
rings = []
for li in range(Z_LEVELS + 1):
    z = 10.0 + (345.0 - 10.0) * (li / float(Z_LEVELS))
    r = chunsun_radius(z)
    ring = [bm.verts.new((r * cos(k * 2 * pi / N_SEGS), r * sin(k * 2 * pi / N_SEGS), z)) for k in range(N_SEGS)]
    rings.append((z, ring))
for li in range(Z_LEVELS):
    z0, r0 = rings[li]
    z1, r1 = rings[li + 1]
    for k in range(N_SEGS):
        kn = (k + 1) % N_SEGS
        f = bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
        u0, u1 = (k / float(N_SEGS)) * 10.0, ((k + 1) / float(N_SEGS)) * 10.0
        v0, v1 = z0 / 32.0, z1 / 32.0
        uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
        for loop, uv in zip(f.loops, uvs):
            loop[uv_layer].uv = uv
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(mesh)
bm.free()

# Luminous pointed glass crown (345m..392.5m)
crown_levels = [(345.0, chunsun_radius(345.0)), (362.0, chunsun_radius(362.0)), (378.0, chunsun_radius(378.0)), (392.5, 0.35)]
for i in range(len(crown_levels) - 1):
    z0, r0 = crown_levels[i]
    z1, r1 = crown_levels[i + 1]
    bpy.ops.mesh.primitive_cone_add(vertices=28, radius1=r0, radius2=r1, depth=(z1 - z0), location=(0, 0, (z0 + z1) * 0.5))
    cr = bpy.context.object
    cr.name = f'Crown_{i}'
    cr.data.materials.append(crown_glow)

# ── 3. 28 Dense Vertical/Tapering Titanium Structural Ribs & Diagrid Rings ──
N_RIBS = 28
rib_zs = [10.0 + i * (382.5 / 14.0) for i in range(15)]
for i in range(len(rib_zs) - 1):
    z0, z1 = rib_zs[i], rib_zs[i + 1]
    r0, r1 = chunsun_radius(z0) + 0.45, chunsun_radius(z1) + 0.45
    for k in range(N_RIBS):
        ang = (k / float(N_RIBS)) * 2 * pi
        p0 = Vector((r0 * cos(ang), r0 * sin(ang), z0))
        p1 = Vector((r1 * cos(ang), r1 * sin(ang), z1))
        add_tube(f'Rib_{i}_{k}', p0, p1, 0.48 if i < 11 else 0.34, rib_mat, verts=5)
        if i % 2 == 1:
            ang2 = ((k + 1) / float(N_RIBS)) * 2 * pi
            p1b = Vector((r1 * cos(ang2), r1 * sin(ang2), z1))
            add_tube(f'Ring_{i}_{k}', p1, p1b, 0.36, rib_mat, verts=5)

# Batch by material
for mat in (glass_mat, rib_mat, crown_glow, podium_mat):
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
    joined["preserveFacade"] = True

bpy.ops.export_scene.gltf(
    filepath=str(OUT / 'landmark-chunsun.glb'),
    export_format='GLB',
    export_extras=True,
    export_image_format='AUTO',
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=6,
)
