"""Rebuild Guangzhou Canton Tower (广州塔「小蛮腰」) in metres with true PBR steel diagrid.

Reference: Mark Hemel & Barbara Kuit (IBA), 2010, Haizhu District, Guangzhou.
Main hyperboloid tower: 454 m; broadcast mast spire reaches 600 m.
Features 24 twisting outer steel lattice columns, diagonal cross-bracing rings,
elliptical concrete/glass inner core, 450m sloped observation deck, and 146m spire.
"""

from math import cos, pi, sin
from pathlib import Path

import bpy
from mathutils import Vector

OUT = Path(__file__).resolve().parents[2] / 'client/public/models/world/landmarks'
bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, roughness, metallic=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    if 'Specular IOR Level' in bsdf.inputs and metallic < 0.1:
        bsdf.inputs['Specular IOR Level'].default_value = 0.24
    if emission is not None and 'Emission Color' in bsdf.inputs:
        bsdf.inputs['Emission Color'].default_value = (*emission, 1)
        bsdf.inputs['Emission Strength'].default_value = emission_strength
    return mat


steel_mat = make_mat('Canton Tower structural steel', (0.78, 0.81, 0.85), 0.30, 0.78)
core_glass = make_mat('Canton Tower core glass', (0.14, 0.24, 0.36), 0.10, 0.32)
deck_mat = make_mat('Canton Tower observation concrete', (0.72, 0.73, 0.75), 0.78, 0.05)
led_ring = make_mat('Canton Tower LED accent', (0.95, 0.72, 0.88), 0.20, 0.10, emission=(0.95, 0.45, 0.78), emission_strength=1.15)
beacon_mat = make_mat('Canton Tower spire beacon', (1.0, 0.22, 0.16), 0.20, 0.0, emission=(1.0, 0.18, 0.12), emission_strength=2.4)


def ellip_point(z, angle_rad):
    """Parametric hyperboloid cross-section (narrowest 'slim waist' at z=290m)."""
    t = z / 454.0
    # Waist pinch around t = 0.64 (z ~ 290m)
    w = (t - 0.64) / 0.64
    rx = 11.2 + 23.8 * (w * w)
    ry = 8.4 + 17.6 * (w * w)
    # 45-degree twist from base to top
    twist = t * (pi * 0.28)
    a = angle_rad + twist
    return Vector((rx * cos(a), ry * sin(a), z))


def add_tube(name, p0, p1, radius, mat, verts=6):
    dv = p1 - p0
    length = dv.length
    if length < 0.1:
        return None
    mid = (p0 + p1) * 0.5
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=length, location=mid)
    obj = bpy.context.object
    obj.name = name
    obj.rotation_euler = dv.normalized().to_track_quat('Z', 'Y').to_euler()
    obj.data.materials.append(mat)
    return obj


# ── 1. Granite Podium Base (0..12m) ─────────────────────────────────────────
bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=42.0, depth=12.0, location=(0, 0, 6.0))
pod = bpy.context.object
pod.name = 'Canton_Podium'
pod.scale = (1.0, 0.78, 1.0)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
pod.data.materials.append(deck_mat)

# ── 2. Inner Elliptical Core & Glass Sky Pods (12..454m) ────────────────────
levels = 18
z_steps = [12.0 + i * (442.0 / levels) for i in range(levels + 1)]
for i in range(levels):
    z0, z1 = z_steps[i], z_steps[i + 1]
    zm = (z0 + z1) * 0.5
    t = zm / 454.0
    w = (t - 0.64) / 0.64
    r_core = 6.2 + 4.8 * (w * w)
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=r_core, depth=(z1 - z0) + 0.4, location=(0, 0, zm))
    c = bpy.context.object
    c.name = f'Core_{i}'
    c.scale = (1.0, 0.75, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    c.data.materials.append(core_glass)

# ── 3. 24 Twisting Hyperboloid Steel Columns + Horizontal & Diagonal Rings ──
N_COLS = 24
for i in range(levels):
    z0, z1 = z_steps[i], z_steps[i + 1]
    ring_mat = led_ring if (i % 4 == 2) else steel_mat
    for k in range(N_COLS):
        a0 = (k / N_COLS) * 2 * pi
        a1 = ((k + 1) / N_COLS) * 2 * pi
        p00 = ellip_point(z0, a0)
        p10 = ellip_point(z1, a0)
        p01 = ellip_point(z0, a1)
        p11 = ellip_point(z1, a1)
        # Main twisting vertical steel column
        add_tube(f'Col_{i}_{k}', p00, p10, 0.72, steel_mat, verts=6)
        # Horizontal elliptical ring beam
        add_tube(f'Ring_{i}_{k}', p10, p11, 0.55 if ring_mat == steel_mat else 0.62, ring_mat, verts=6)
        # Diagonal lattice brace (every other bay for authentic open diagrid)
        if (i + k) % 2 == 0:
            add_tube(f'Diag_{i}_{k}', p00, p11, 0.42, steel_mat, verts=5)

# ── 4. 450m Sloped Observation Deck & 146m Broadcast Spire (to 600m) ────────
bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=18.5, depth=8.0, location=(0, 0, 454.0))
deck = bpy.context.object
deck.name = 'Top_Deck'
deck.scale = (1.0, 0.78, 1.0)
deck.rotation_euler = (0.14, 0.0, 0.4)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
deck.data.materials.append(deck_mat)

# Tapered broadcast mast (454m..600m) with observation rings
bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=5.2, radius2=0.45, depth=146.0, location=(0, 0, 454.0 + 73.0))
spire = bpy.context.object
spire.name = 'Broadcast_Spire'
spire.data.materials.append(steel_mat)

for sz, sr in ((488.0, 4.8), (528.0, 3.4), (566.0, 2.2)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=sr, depth=1.8, location=(0, 0, sz))
    sr_obj = bpy.context.object
    sr_obj.name = f'SpireRing_{int(sz)}'
    sr_obj.data.materials.append(led_ring)

bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=1.1, location=(0, 0, 600.0))
b = bpy.context.object
b.name = 'Spire_Beacon'
b.data.materials.append(beacon_mat)

# Batch by material
for mat in (steel_mat, core_glass, deck_mat, led_ring, beacon_mat):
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
    filepath=str(OUT / 'landmark-canton-tower.glb'),
    export_format='GLB',
    export_extras=True,
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=6,
)
