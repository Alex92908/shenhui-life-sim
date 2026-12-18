"""Build Hong Kong Tsim Sha Tsui Star Ferry Pier (尖沙咀天星码头) in metres.

Reference: Tsim Sha Tsui Ferry Pier (1957), Salisbury Road, Kowloon, Hong Kong.
Features the iconic Star Ferry emerald-green & crisp white cantilevered canopy,
twin boarding concourse arches, cream terrazzo & granite concourse pillars,
warm glowing heritage signage band, and Victoria Harbour brushed-steel waterfront
balustrade railing with timber promenade benches.
"""

from pathlib import Path

import bpy

OUT = Path(__file__).resolve().parents[2] / 'client/public/models/world/landmarks/pack100'
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, roughness, metallic=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    if 'Specular IOR Level' in bsdf.inputs and metallic < 0.1:
        bsdf.inputs['Specular IOR Level'].default_value = 0.22
    if emission is not None and 'Emission Color' in bsdf.inputs:
        bsdf.inputs['Emission Color'].default_value = (*emission, 1)
        bsdf.inputs['Emission Strength'].default_value = emission_strength
    return mat


star_green = make_mat('Star Ferry emerald green', (0.045, 0.29, 0.17), 0.56, 0.08)
white_stucco = make_mat('Pier white concrete', (0.86, 0.85, 0.81), 0.84, 0.0)
terrazzo = make_mat('Pier granite deck', (0.62, 0.61, 0.58), 0.82, 0.0)
steel = make_mat('Harbour stainless railing', (0.76, 0.80, 0.84), 0.26, 0.82)
dark_iron = make_mat('Pier dark cast iron', (0.08, 0.09, 0.10), 0.45, 0.65)
timber = make_mat('Promenade teak bench', (0.38, 0.22, 0.11), 0.72, 0.0)
sign_glow = make_mat('Star Ferry lightbox', (0.98, 0.96, 0.84), 0.22, 0.0, emission=(1.0, 0.94, 0.72), emission_strength=1.15)


def box(name, center, size, mat, bevel=0.025):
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


# ── 1. Raised Granite Pier Deck & Seawall Apron (36m x 16m) ─────────────────
box('Pier granite deck', (0, 0, 0.18), (36.0, 16.0, 0.36), terrazzo, 0.03)
box('Seawall coping south', (0, -8.05, 0.32), (38.0, 0.45, 0.56), terrazzo, 0.02)

# ── 2. Iconic Star Ferry Two-Tier Cantilevered Roof Canopy (34m x 13m) ──────
# Main lower cantilevered concourse slab (z = 4.9m)
box('Canopy lower white fascia', (0, 0, 4.95), (34.0, 13.0, 0.52), white_stucco, 0.04)
box('Canopy green lower trim', (0, 0, 5.26), (34.3, 13.3, 0.22), star_green, 0.02)
# Upper clerestory monitor roof with iconic Star Ferry green roof cap (z = 7.4m)
box('Clerestory white core', (0, 0.4, 6.25), (24.0, 8.2, 1.85), white_stucco, 0.04)
box('Clerestory upper canopy', (0, 0.4, 7.38), (26.4, 10.2, 0.45), white_stucco, 0.04)
box('Clerestory green crown', (0, 0.4, 7.72), (26.8, 10.6, 0.32), star_green, 0.03)

# Glowing heritage fascia sign bands facing both North (plaza) and South (Victoria Harbour)
box('Sign band north', (0, 6.55, 5.0), (14.5, 0.16, 0.44), sign_glow, 0.01)
box('Sign band south', (0, -6.55, 5.0), (14.5, 0.16, 0.44), sign_glow, 0.01)
box('Sign frame north', (0, 6.52, 5.0), (14.9, 0.14, 0.56), star_green, 0.01)
box('Sign frame south', (0, -6.52, 5.0), (14.9, 0.14, 0.56), star_green, 0.01)

# ── 3. Colonade Pillars, Ticket Kiosk & Twin Boarding Concourse Piers ───────
for px in (-15.0, -9.0, -3.0, 3.0, 9.0, 15.0):
    for py in (-5.2, 5.2):
        # Classic green-base white-shaft Hong Kong ferry pier column
        box(f'ColBase_{px}_{py}', (px, py, 0.95), (0.66, 0.66, 1.54), star_green, 0.02)
        box(f'ColShaft_{px}_{py}', (px, py, 3.22), (0.52, 0.52, 3.02), white_stucco, 0.02)

# Central heritage ticket booth / turnstile kiosk (leaves wide open 6m passages on both sides!)
box('Ticket kiosk base', (0, 0.8, 0.85), (6.4, 3.2, 1.35), star_green, 0.03)
box('Ticket kiosk upper', (0, 0.8, 2.75), (6.2, 3.0, 2.45), white_stucco, 0.03)
box('Ticket kiosk roof trim', (0, 0.8, 4.10), (6.6, 3.4, 0.28), star_green, 0.02)

# ── 4. Victoria Harbour Brushed Stainless-Steel Waterfront Balustrade ───────
# Extends cleanly along the southern harbour edge (y = -8.0m) from x = -19m to +19m
for rx in range(-18, 20, 2):
    cyl(f'RailPost_{rx}', (rx, -8.0, 0.92), 0.035, 1.08, steel, 10)
box('Top handrail', (0, -8.0, 1.44), (38.0, 0.08, 0.06), steel, 0.01)
box('Mid rail 1', (0, -8.0, 1.12), (38.0, 0.04, 0.04), steel, 0.005)
box('Mid rail 2', (0, -8.0, 0.82), (38.0, 0.04, 0.04), steel, 0.005)

# 4 Waterfront Teak Promenade Benches + 4 Heritage Green Lamp Posts
for bx in (-13.0, -6.0, 6.0, 13.0):
    box(f'BenchSeat_{bx}', (bx, -6.8, 0.62), (2.2, 0.52, 0.08), timber, 0.01)
    box(f'BenchBack_{bx}', (bx, -6.54, 0.96), (2.2, 0.07, 0.42), timber, 0.01)
    for leg in (-0.85, 0.85):
        box(f'BenchLeg_{bx}_{leg}', (bx + leg, -6.78, 0.46), (0.08, 0.48, 0.42), dark_iron, 0.005)

for lx in (-17.5, -6.5, 6.5, 17.5):
    cyl(f'PierLampPole_{lx}', (lx, 6.8, 2.1), 0.065, 3.8, dark_iron, 10)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.22, location=(lx, 6.8, 4.12))
    gl = bpy.context.object
    gl.name = f'PierLampGlobe_{lx}'
    gl.data.materials.append(sign_glow)

# Batch by material into 7 crisp Draco primitives
for mat in (star_green, white_stucco, terrazzo, steel, dark_iron, timber, sign_glow):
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
    filepath=str(OUT / 'hk-star-ferry-pier.glb'),
    export_format='GLB',
    export_extras=True,
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=6,
)
