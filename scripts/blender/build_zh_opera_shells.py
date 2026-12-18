"""Rebuild Zhuhai Grand Theatre「日月贝」(Sun & Moon Shells) in metres with true PBR finishes.

Reference: Chen Keshi / Beijing Institute of Architectural Design, 2016, Yeli Island, Zhuhai.
Sun Shell (Grand Opera House): 90 m tall; Moon Shell (Concert Hall): 60 m tall.
Features twin sculpted white perforated crescent shells with radial architectural ribbing,
recessed reflective coastal foyer glazing, warm glowing interior atrium, and granite island plinth.
"""

from math import cos, pi, sin
from pathlib import Path

import bmesh
import bpy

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


shell_white = make_mat('Zhuhai pearl-white shell', (0.91, 0.92, 0.93), 0.42, 0.12)
shell_rib = make_mat('Zhuhai aluminum shell ribs', (0.78, 0.81, 0.85), 0.32, 0.65)
foyer_glass = make_mat('Zhuhai coastal glass foyer', (0.14, 0.25, 0.36), 0.08, 0.30)
warm_atrium = make_mat('Zhuhai warm theatre glow', (1.0, 0.88, 0.66), 0.30, 0.0, emission=(1.0, 0.82, 0.52), emission_strength=1.2)
plinth_stone = make_mat('Yeli Island granite plaza', (0.64, 0.63, 0.60), 0.84, 0.0)


def build_scallop_shell(name, cx, cy, base_z, height, width, depth, yaw_rad):
    """Build a dramatic twin-valved sculptural scallop shell with radial ribs & recessed glowing foyer."""
    # Outer sculpted white shell (flattened dome/oval with scalloped radial flutes)
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(shell_white)

    bm = bmesh.new()
    u_steps = 28
    v_steps = 16
    grid = []
    for vi in range(v_steps + 1):
        v = vi / float(v_steps)  # 0 at base, 1 at crest
        ring = []
        for ui in range(u_steps):
            ang = (ui / float(u_steps)) * 2 * pi
            # Scallop shell profile: wide fan in X, sleek thin lens in Y, rising smoothly to height
            flute = 1.0 + 0.038 * cos(ang * 14.0) * sin(v * pi)
            lat = v * (pi * 0.5)
            r_lat = cos(lat)
            x = (width * 0.5) * r_lat * cos(ang) * flute
            # Slight asymmetrical tilt like a real scallop shell opening to the sea
            y = (depth * 0.5) * r_lat * sin(ang) * (0.75 + 0.25 * v) + sin(v * pi) * (depth * 0.08)
            z = base_z + height * sin(lat)
            ring.append(bm.verts.new((x, y, z)))
        grid.append(ring)

    for vi in range(v_steps):
        for ui in range(u_steps):
            un = (ui + 1) % u_steps
            bm.faces.new((grid[vi][ui], grid[vi][un], grid[vi + 1][un], grid[vi + 1][ui]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj.location = (cx, cy, 0.0)
    obj.rotation_euler.z = yaw_rad

    # Inner recessed reflective glass foyer + warm glowing opera atrium band at base
    bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=1.0, depth=height * 0.28, location=(cx, cy, base_z + height * 0.14))
    fg = bpy.context.object
    fg.name = f'{name}_GlassFoyer'
    fg.scale = (width * 0.44, depth * 0.54, 1.0)
    fg.rotation_euler.z = yaw_rad
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    fg.data.materials.append(foyer_glass)

    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=1.0, depth=height * 0.18, location=(cx, cy, base_z + height * 0.10))
    at = bpy.context.object
    at.name = f'{name}_WarmAtrium'
    at.scale = (width * 0.36, depth * 0.46, 1.0)
    at.rotation_euler.z = yaw_rad
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    at.data.materials.append(warm_atrium)

    # Outer architectural silver rib crest along the shell rim
    bpy.ops.mesh.primitive_torus_add(
        major_radius=width * 0.502,
        minor_radius=0.65,
        major_segments=32,
        minor_segments=8,
        location=(cx, cy, base_z),
    )
    rim = bpy.context.object
    rim.name = f'{name}_Rim'
    rim.scale = (1.0, depth / width, height / (width * 0.5))
    rim.rotation_euler = (pi * 0.5, 0.0, yaw_rad)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    rim.data.materials.append(shell_rib)


# ── 1. Coastal Granite Island Plinth (130m x 72m x 4.5m) ────────────────────
bpy.ops.mesh.primitive_cylinder_add(vertices=36, radius=65.0, depth=4.5, location=(0, 0, 2.25))
plinth = bpy.context.object
plinth.name = 'Yeli_Plinth'
plinth.scale = (1.0, 0.58, 1.0)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
plinth.data.materials.append(plinth_stone)

# ── 2. Sun Shell (大贝壳, 90m tall) & Moon Shell (小贝壳, 60m tall) ─────────
build_scallop_shell('Sun_Shell', -20.0, 4.0, 4.2, height=86.0, width=74.0, depth=30.0, yaw_rad=0.18)
build_scallop_shell('Moon_Shell', 32.0, -8.0, 4.2, height=56.0, width=48.0, depth=22.0, yaw_rad=-0.26)

# Batch by material
for mat in (shell_white, shell_rib, foyer_glass, warm_atrium, plinth_stone):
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
    filepath=str(OUT / 'landmark-zhuhai-opera.glb'),
    export_format='GLB',
    export_extras=True,
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=6,
)
