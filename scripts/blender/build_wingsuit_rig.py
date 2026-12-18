"""
Sculpt a realistic, full-body one-piece Squirrel-style BASE-jumping Wingsuit Pilot
(complete aerodynamic nylon jumpsuit covering torso, arms, legs & boots, inflated
ram-air arm-wings with stitched cell ribs, inflated leg tail-wing, 3D chest/shoulder
harness webbing + metallic buckles, contoured BASE parachute container rig with
pilot-chute pouch, full-face carbon aero helmet + iridium visor, and twin wingtip
vapor trails) as a packed-PBR Draco GLB for #world2 Wingsuit mode.
"""
import math
import os
import bpy
import bmesh
from mathutils import Matrix, Vector

OUT_PATH = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "../../client/public/models/world/wingsuit-pro.glb")
)
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def make_mat(name, color, roughness=0.45, metallic=0.08, alpha=1.0, emission=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND"
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = 1.5
    mat.use_backface_culling = False
    return mat


mat_nylon = make_mat("WS_RipstopCarbon", (0.07, 0.09, 0.13), roughness=0.52, metallic=0.08)   # 0
mat_crimson = make_mat("WS_RacingCrimson", (0.86, 0.12, 0.15), roughness=0.42, metallic=0.12) # 1
mat_cyan = make_mat("WS_AeroCyan", (0.05, 0.66, 0.92), roughness=0.38, metallic=0.16)         # 2
mat_pack = make_mat("WS_BasePack", (0.13, 0.15, 0.19), roughness=0.38, metallic=0.28)         # 3
mat_visor = make_mat("WS_GoldVisor", (0.94, 0.66, 0.14), roughness=0.07, metallic=0.94)       # 4
mat_trail = make_mat("WS_VaporTrail", (0.90, 0.97, 1.0), roughness=0.2, alpha=0.28, emission=(0.72, 0.92, 1.0)) # 5
mat_harness = make_mat("WS_HarnessStrap", (0.95, 0.72, 0.10), roughness=0.55, metallic=0.05)  # 6
mat_metal = make_mat("WS_BuckleSteel", (0.78, 0.80, 0.84), roughness=0.22, metallic=0.90)     # 7
mat_glove = make_mat("WS_GloveBoot", (0.05, 0.05, 0.06), roughness=0.62, metallic=0.04)       # 8

MATS = [mat_nylon, mat_crimson, mat_cyan, mat_pack, mat_visor, mat_trail, mat_harness, mat_metal, mat_glove]

bm = bmesh.new()


def add_tube(p0, p1, r0, r1, mat_idx, segs=12):
    v0 = Vector(p0)
    v1 = Vector(p1)
    d = v1 - v0
    length = d.length
    if length < 1e-4:
        return
    res = bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r0, radius2=r1, depth=length
    )
    rot = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4()
    mid = (v0 + v1) * 0.5
    xf = Matrix.Translation(mid) @ rot
    for v in res["verts"]:
        v.co = xf @ v.co
    for f in {f for v in res["verts"] for f in v.link_faces}:
        f.material_index = mat_idx
        f.smooth = True


def add_ellipsoid(center, radii, mat_idx, subdiv=2):
    res = bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    cx, cy, cz = center
    rx, ry, rz = radii
    for v in res["verts"]:
        v.co.x = cx + v.co.x * rx
        v.co.y = cy + v.co.y * ry
        v.co.z = cz + v.co.z * rz
    for f in {f for v in res["verts"] for f in v.link_faces}:
        f.material_index = mat_idx
        f.smooth = True
    return res["verts"]


# Blender local coords: +Y = forward (head/flight dir), +X = right wing, +Z = up (pilot's back)

# 1. Full-body aerodynamic wingsuit torso (chest, shoulders, waist, hips)
add_ellipsoid((0.0, 0.22, 0.02), (0.24, 0.36, 0.145), mat_idx=0, subdiv=3)  # upper chest/back suit
add_ellipsoid((0.0, -0.18, 0.01), (0.21, 0.26, 0.13), mat_idx=1, subdiv=2)  # lower torso/pelvis crimson panel
add_tube((0.0, 0.46, 0.04), (0.0, 0.62, 0.05), 0.11, 0.09, mat_idx=0, segs=12)  # aero neck collar

# 2. Arms inside swept wingsuit sleeves + gloves holding wingtip grippers
for sx in (-1, 1):
    # Shoulder cap
    add_ellipsoid((sx * 0.24, 0.40, 0.03), (0.105, 0.11, 0.095), mat_idx=1, subdiv=2)
    # Upper arm & forearm swept back along wing leading edge
    add_tube((sx * 0.24, 0.40, 0.03), (sx * 0.62, 0.26, 0.05), 0.088, 0.072, mat_idx=0, segs=12)
    add_tube((sx * 0.62, 0.26, 0.05), (sx * 0.98, 0.04, 0.05), 0.072, 0.056, mat_idx=2, segs=12)
    # Aero skydiving glove gripping wingtip spar
    add_ellipsoid((sx * 1.04, -0.02, 0.045), (0.065, 0.075, 0.042), mat_idx=8, subdiv=2)

# 3. Legs inside fitted wingsuit leg-sleeves + high-top BASE jumping boots
for sx in (-1, 1):
    add_tube((sx * 0.14, -0.26, 0.00), (sx * 0.22, -0.68, -0.01), 0.108, 0.084, mat_idx=0, segs=12)
    add_tube((sx * 0.22, -0.68, -0.01), (sx * 0.28, -1.04, -0.02), 0.084, 0.064, mat_idx=1, segs=12)
    # Bootie / aero shoe
    add_ellipsoid((sx * 0.29, -1.12, -0.05), (0.062, 0.115, 0.068), mat_idx=8, subdiv=2)

# 4. Inflated 3D Ram-Air Arm-Wings with stitched airfoil cells (seamlessly connecting sleeves to hips)
def add_lofted_airfoil_wing(side: int):
    stations = [
        # (x, y_lead, y_trail, z_mid, thickness)
        (0.18, 0.44, -0.58, 0.02, 0.145),
        (0.42, 0.36, -0.64, 0.04, 0.155),
        (0.68, 0.24, -0.68, 0.06, 0.145),
        (0.94, 0.08, -0.70, 0.065, 0.125),
        (1.18, -0.10, -0.68, 0.055, 0.092),
        (1.38, -0.28, -0.64, 0.035, 0.062),
        (1.52, -0.45, -0.58, 0.01, 0.032),
    ]
    rings = []
    n_prof = 12
    for idx, (x, yl, yt, zm, thick) in enumerate(stations):
        ring = []
        chord = max(0.08, yl - yt)
        # Subtle cell puff between ribs
        puff = 1.0 + (0.08 if idx % 2 == 1 else -0.04)
        for k in range(n_prof):
            ang = (k / n_prof) * math.pi * 2.0
            t = 0.5 * (1.0 + math.cos(ang))
            y = yt + chord * t
            camber = 0.058 * math.sin(t * math.pi)
            z = zm + camber + 0.5 * thick * puff * math.sin(ang) * (0.4 + 0.6 * math.sqrt(max(0.0, t)))
            ring.append(bm.verts.new((side * x, y, z)))
        rings.append(ring)

    for s in range(len(rings) - 1):
        r0 = rings[s]
        r1 = rings[s + 1]
        mat_idx = 1 if s in (0, 4, 5) else (2 if s == 2 else 0)
        for k in range(n_prof):
            k2 = (k + 1) % n_prof
            quad = (r0[k], r1[k], r1[k2], r0[k2]) if side > 0 else (r0[k], r0[k2], r1[k2], r1[k])
            try:
                f = bm.faces.new(quad)
                f.material_index = mat_idx
                f.smooth = True
            except ValueError:
                pass
    try:
        tip_f = bm.faces.new(rings[-1] if side > 0 else list(reversed(rings[-1])))
        tip_f.material_index = 1
        tip_f.smooth = True
    except ValueError:
        pass


add_lofted_airfoil_wing(1)
add_lofted_airfoil_wing(-1)

# 5. Inflated 3D Leg Tail-Wing stretched cleanly between left & right leg sleeves
tail_stations = [
    (-0.27, -0.34, -1.02, -0.01, 0.085),
    (-0.14, -0.32, -1.06, 0.015, 0.105),
    (0.0,   -0.30, -1.08, 0.025, 0.115),
    (0.14,  -0.32, -1.06, 0.015, 0.105),
    (0.27,  -0.34, -1.02, -0.01, 0.085),
]
t_rings = []
for x, yl, yt, zm, thick in tail_stations:
    ring = []
    chord = yl - yt
    for k in range(10):
        ang = (k / 10.0) * math.pi * 2.0
        t = 0.5 * (1.0 + math.cos(ang))
        y = yt + chord * t
        z = zm + 0.5 * thick * math.sin(ang)
        ring.append(bm.verts.new((x, y, z)))
    t_rings.append(ring)
for s in range(len(t_rings) - 1):
    for k in range(10):
        k2 = (k + 1) % 10
        try:
            f = bm.faces.new((t_rings[s][k], t_rings[s + 1][k], t_rings[s + 1][k2], t_rings[s][k2]))
            f.material_index = 2 if s in (1, 2) else 1
            f.smooth = True
        except ValueError:
            pass

# 6. Contoured BASE-Jumping Parachute Container Pack on pilot's back (+Z) + BOC pilot-chute handle
add_ellipsoid((0.0, 0.06, 0.195), (0.21, 0.34, 0.105), mat_idx=3, subdiv=3)
# Reserve flap & crimson accent stripe on container
add_ellipsoid((0.0, 0.22, 0.255), (0.14, 0.14, 0.048), mat_idx=1, subdiv=2)
# Bottom-of-container (BOC) yellow pilot-chute throw handle
add_ellipsoid((0.15, -0.22, 0.16), (0.045, 0.055, 0.038), mat_idx=6, subdiv=2)

# 7. Harness shoulder & chest straps + steel quick-release rings
for sx in (-1, 1):
    add_tube((sx * 0.15, 0.36, 0.15), (sx * 0.15, 0.38, -0.10), 0.022, 0.022, mat_idx=6, segs=8)
    add_tube((sx * 0.15, 0.36, -0.11), (sx * 0.15, -0.10, -0.12), 0.022, 0.022, mat_idx=6, segs=8)
    add_ellipsoid((sx * 0.15, 0.36, 0.08), (0.032, 0.032, 0.018), mat_idx=7, subdiv=1)  # 3-ring release hardware
# Chest strap across sternum
add_tube((-0.15, 0.22, -0.125), (0.15, 0.22, -0.125), 0.02, 0.02, mat_idx=6, segs=8)

# 8. Full-Face Carbon Skydiving Helmet + Reflective Gold Iridium Visor + GoPro mount
helm_verts = add_ellipsoid((0.0, 0.74, 0.06), (0.135, 0.165, 0.135), mat_idx=3, subdiv=3)
for f in {f for v in helm_verts for f in v.link_faces}:
    c = f.calc_center_median()
    if c.y > 0.79 and c.z < 0.11:
        f.material_index = 4  # Gold reflective visor
# Action camera on top of helmet
add_ellipsoid((0.0, 0.72, 0.205), (0.032, 0.028, 0.024), mat_idx=7, subdiv=1)

# Note: Wingtip contrails are managed dynamically in Three.js so they automatically
# disappear the moment the parachute canopy opens (no stray vertical cones under canopy!).

mesh = bpy.data.meshes.new("WingsuitPro")
bm.to_mesh(mesh)
bm.free()
for m in MATS:
    mesh.materials.append(m)

obj = bpy.data.objects.new("WingsuitPro", mesh)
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
