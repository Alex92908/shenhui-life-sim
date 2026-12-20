"""
Build a photorealistic contemporary architectural luxury villa envelope
(Shenzhen Bay / Hong Kong Peak style: board-formed architectural concrete,
honed warm-grey limestone courses, dark-anodized gunmetal curtain-wall mullions,
recessed smoked architectural glazing, deep walnut timber louvers, flat roof
parapet coping with rooftop HVAC/solar detail, and muted dark-slate reflecting
water court) as a packed-PBR Draco GLB that blends seamlessly with real GBA
city buildings (zero cartoon bright colors).

Unit footprint is centered at (0, 0) covering [-7.9..+7.9] x [-5.8..+5.8] m
(15.8m wide x 11.6m deep x 6.75m tall, 2 stories) with the interior volume
completely hollow so it wraps cleanly around the walkable showcase.
"""
import math
import os
import bpy
import bmesh

OUT_PATH = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "../../client/public/models/world/villa-luxury-envelope.glb")
)
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def hash2(x, y):
    n = math.sin(x * 127.1 + y * 311.7) * 43758.5453
    return n - math.floor(n)


def make_pbr_image(name, size, fn):
    img = bpy.data.images.new(name, width=size, height=size, alpha=False)
    buf = [0.0] * (size * size * 4)
    for y in range(size):
        v = y / size
        for x in range(size):
            u = x / size
            r, g, b = fn(u, v, x, y)
            idx = (y * size + x) * 4
            buf[idx] = max(0.0, min(1.0, r))
            buf[idx + 1] = max(0.0, min(1.0, g))
            buf[idx + 2] = max(0.0, min(1.0, b))
            buf[idx + 3] = 1.0
    img.pixels.foreach_set(buf)
    img.pack()
    return img


def make_mat(name, base_img=None, color=(0.5, 0.5, 0.5), roughness=0.55, metallic=0.0, alpha=1.0, emission=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND"
    if base_img is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = base_img
        tex.extension = "REPEAT"
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = 1.6
    mat.use_backface_culling = True
    return mat


# Realistic desaturated architectural PBR textures (matching real GBA city tones)
limestone_img = make_pbr_image("ArchLimestone", 256, lambda u, v, x, y: (
    (0.62 + 0.025 * math.sin(v * 48.0 + u * 6.0) + (hash2(x // 4, y // 4) - 0.5) * 0.03)
    - (0.09 if (y % 64 == 0 or (x + (y // 64) * 64) % 128 == 0) else 0.0),
    (0.61 + 0.024 * math.sin(v * 48.0 + u * 6.0) + (hash2(x // 4, y // 4) - 0.5) * 0.03)
    - (0.09 if (y % 64 == 0 or (x + (y // 64) * 64) % 128 == 0) else 0.0),
    (0.58 + 0.022 * math.sin(v * 48.0 + u * 6.0) + (hash2(x // 4, y // 4) - 0.5) * 0.03)
    - (0.09 if (y % 64 == 0 or (x + (y // 64) * 64) % 128 == 0) else 0.0),
))

concrete_img = make_pbr_image("ArchConcrete", 256, lambda u, v, x, y: (
    0.44 + (hash2(x // 3, y // 3) - 0.5) * 0.045 - (0.06 if y % 42 == 0 else 0.0),
    0.45 + (hash2(x // 3, y // 3) - 0.5) * 0.045 - (0.06 if y % 42 == 0 else 0.0),
    0.46 + (hash2(x // 3, y // 3) - 0.5) * 0.045 - (0.06 if y % 42 == 0 else 0.0),
))

walnut_img = make_pbr_image("ArchWalnut", 256, lambda u, v, x, y: (
    0.26 + 0.035 * math.sin(u * 85.0 + math.sin(v * 14.0)) - (0.07 if x % 28 == 0 else 0.0),
    0.17 + 0.025 * math.sin(u * 85.0 + math.sin(v * 14.0)) - (0.05 if x % 28 == 0 else 0.0),
    0.12 + 0.015 * math.sin(u * 85.0 + math.sin(v * 14.0)) - (0.03 if x % 28 == 0 else 0.0),
))

slate_img = make_pbr_image("ArchSlate", 256, lambda u, v, x, y: (
    0.16 + (hash2(x // 4, y // 4) - 0.5) * 0.03 - (0.04 if (x % 64 == 0 or y % 64 == 0) else 0.0),
    0.17 + (hash2(x // 4, y // 4) - 0.5) * 0.03 - (0.04 if (x % 64 == 0 or y % 64 == 0) else 0.0),
    0.19 + (hash2(x // 4, y // 4) - 0.5) * 0.03 - (0.04 if (x % 64 == 0 or y % 64 == 0) else 0.0),
))

mat_limestone = make_mat("Villa_HonedLimestone", limestone_img, roughness=0.72, metallic=0.02)     # 0
mat_concrete = make_mat("Villa_BoardConcrete", concrete_img, roughness=0.80, metallic=0.03)        # 1
mat_walnut = make_mat("Villa_DarkWalnut", walnut_img, roughness=0.58, metallic=0.03)               # 2
mat_gunmetal = make_mat("Villa_GunmetalAlum", color=(0.11, 0.12, 0.14), roughness=0.32, metallic=0.82) # 3
mat_slate = make_mat("Villa_DarkSlate", slate_img, roughness=0.76, metallic=0.04)                  # 4
mat_glass = make_mat("Villa_SmokedGlass", color=(0.14, 0.21, 0.27), roughness=0.06, metallic=0.22, alpha=0.44) # 5
mat_water = make_mat("Villa_ReflectWater", color=(0.08, 0.15, 0.20), roughness=0.05, metallic=0.25, alpha=0.86) # 6
mat_led = make_mat("Villa_RecessedLED", color=(1.0, 0.90, 0.72), roughness=0.25, emission=(1.0, 0.86, 0.62)) # 7

ALL_MATS = [mat_limestone, mat_concrete, mat_walnut, mat_gunmetal, mat_slate, mat_glass, mat_water, mat_led]


def add_box(bm, uv_layer, center, size, mat_idx, uv_scale=0.32):
    cx, cy, cz = center
    sx, sy, sz = size
    m = bmesh.ops.create_cube(bm, size=1.0)
    verts = m["verts"]
    for v in verts:
        v.co.x = cx + v.co.x * sx
        v.co.y = cy + v.co.y * sy
        v.co.z = cz + v.co.z * sz
    for f in {f for v in verts for f in v.link_faces}:
        f.material_index = mat_idx
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (co.x * uv_scale, co.y * uv_scale)
            elif ax >= ay:
                loop[uv_layer].uv = (co.y * uv_scale, co.z * uv_scale)
            else:
                loop[uv_layer].uv = (co.x * uv_scale, co.z * uv_scale)


bm = bmesh.new()
uv = bm.loops.layers.uv.new("UVMap")

W = 15.8
D = 11.6
H1 = 3.25
H2 = 6.55

def add_perimeter_band(outer_w, outer_d, z, height, mat_idx):
    """Keep the building core hollow. In-game floors own the stair opening."""
    bx = (outer_w - W) / 2
    by = (outer_d - D) / 2
    for side in (-1, 1):
        add_box(bm, uv, (0, side * (D + by) / 2, z), (outer_w, by, height), mat_idx)
        add_box(bm, uv, (side * (W + bx) / 2, 0, z), (bx, D, height), mat_idx)


# The playable floor is at the origin; the plinth does not rise into rooms.
add_perimeter_band(W + 1.2, D + 1.2, -0.14, 0.28, 4)

# 2. Ground-Floor Architectural Concrete Structural Piers & Corner Pilasters (hollow interior!)
for sx in (-1, 1):
    for sy in (-1, 1):
        add_box(bm, uv, (sx * (W * 0.5 + 0.18), sy * (D * 0.5 + 0.18), H1 * 0.5), (0.62, 0.62, H1), 1)
    # Mid-span structural blade columns on side elevations
    add_box(bm, uv, (sx * (W * 0.5 + 0.16), 0.0, H1 * 0.5), (0.48, 0.72, H1), 1)

# 3. Sleek Cantilevered 2nd-Floor Slab Band + Dark Anodized Gunmetal Drip Fascia + Walnut Soffit
add_perimeter_band(W + 1.85, D + 1.85, H1 + 0.14, 0.28, 0)
add_perimeter_band(W + 1.92, D + 1.92, H1 + 0.29, 0.07, 3)
# Recessed warm linear LED cove along front/rear cantilevered eave
for sy in (-1, 1):
    add_box(bm, uv, (0.0, sy * (D * 0.5 + 0.72), H1 - 0.01), (W * 0.78, 0.06, 0.03), 7)

# 4. Upper-Floor Honed Limestone Architectural Frame & Curtain-Wall Mullion System
for sx in (-1, 1):
    for sy in (-1, 1):
        add_box(bm, uv, (sx * (W * 0.5 + 0.18), sy * (D * 0.5 + 0.18), (H1 + H2) * 0.5), (0.58, 0.58, H2 - H1), 0)
# Crisp gunmetal vertical curtain-wall mullions on front & back upper elevations
for mx in (-5.4, -2.7, 0.0, 2.7, 5.4):
    for sy in (-1, 1):
        add_box(bm, uv, (mx, sy * (D * 0.5 + 0.10), (H1 + H2) * 0.5), (0.09, 0.16, H2 - H1 - 0.18), 3)

# 5. Deep Dark-Walnut Architectural Privacy Louver Screens on Left & Right Wings
for sx in (-1, 1):
    for i in range(9):
        ly = -4.2 + i * 1.05
        add_box(bm, uv, (sx * (W * 0.5 + 0.36), ly, (H1 + H2) * 0.5), (0.14, 0.08, H2 - H1 - 0.22), 2)

# 6. 2nd-Floor Smoked Glass Balcony Balustrades + Gunmetal Handrails
for sy in (-1, 1):
    add_box(bm, uv, (0.0, sy * (D * 0.5 + 0.84), H1 + 0.78), (W + 1.4, 0.04, 1.02), 5)
    add_box(bm, uv, (0.0, sy * (D * 0.5 + 0.84), H1 + 1.31), (W + 1.46, 0.07, 0.05), 3)

# 7. Flat Parapet Roof Coping + Architectural Pergola Beams + Realistic Rooftop HVAC / Solar Array
add_perimeter_band(W + 1.65, D + 1.65, H2 + 0.16, 0.32, 0)
add_perimeter_band(W + 1.72, D + 1.72, H2 + 0.34, 0.08, 3)
# Parapet walls around roof edge
for sy in (-1, 1):
    add_box(bm, uv, (0.0, sy * (D * 0.5 + 0.65), H2 + 0.68), (W + 1.4, 0.22, 0.62), 1)
for sx in (-1, 1):
    add_box(bm, uv, (sx * (W * 0.5 + 0.65), 0.0, H2 + 0.68), (0.22, D + 1.2, 0.62), 1)
# Modern gunmetal rooftop solar / skylight louvers (clean, realistic urban architecture)
for i in range(6):
    rx = -5.0 + i * 2.0
    add_box(bm, uv, (rx, -1.6, H2 + 0.52), (1.55, 2.2, 0.07), 3)
# Subtle architectural HVAC chiller enclosure on back roof corner
add_box(bm, uv, (5.2, 3.2, H2 + 0.78), (1.9, 1.3, 0.85), 3)

# 8. Minimalist Front Entry Canopy & Dark-Slate Reflecting Water Court (right wing)
add_box(bm, uv, (-2.6, -D * 0.5 - 1.35, H1 - 0.12), (4.6, 2.2, 0.16), 3)
add_box(bm, uv, (-2.6, -D * 0.5 - 1.35, H1 - 0.21), (4.3, 1.9, 0.05), 2)  # walnut soffit
add_box(bm, uv, (-4.75, -D * 0.5 - 2.30, (H1 - 0.16) * 0.5), (0.22, 0.22, H1 - 0.16), 3)
# Dark slate reflecting pool basin (replaces cartoon cyan pool)
add_box(bm, uv, (4.4, -D * 0.5 - 1.75, 0.12), (5.2, 2.5, 0.24), 4)
add_box(bm, uv, (4.4, -D * 0.5 - 1.75, 0.22), (4.7, 2.0, 0.05), 6)

mesh = bpy.data.meshes.new("PhotorealLuxuryVilla")
bm.to_mesh(mesh)
bm.free()
for m in ALL_MATS:
    mesh.materials.append(m)

obj = bpy.data.objects.new("PhotorealLuxuryVilla", mesh)
scene.collection.objects.link(obj)

bpy.ops.export_scene.gltf(
    filepath=OUT_PATH,
    export_format="GLB",
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=6,
    export_materials="EXPORT",
    export_normals=True,
)
print(f"Exported {OUT_PATH} ({os.path.getsize(OUT_PATH) / 1024:.1f} KB)")
