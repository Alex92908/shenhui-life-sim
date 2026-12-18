"""
Sculpt a realistic Twin-Turboprop Skydiving Dropzone Jump Plane (Twin Otter /
DHC-6 style high-wing jump aircraft with white/blue/crimson skydiving livery,
tinted cockpit windshield, twin wing-mounted turboprop engine nacelles +
3-blade propellers, fixed tricycle landing gear, swept vertical tailfin, and
an open side jump-door step) as a packed-PBR Draco GLB for #world2 Skydiving.
"""
import math
import os
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

OUT_PATH = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "../../client/public/models/world/skydive-plane.glb")
)
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def make_mat(name, color, roughness=0.35, metallic=0.15, alpha=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND"
    mat.use_backface_culling = False
    return mat


mat_white = make_mat("Plane_HullWhite", (0.94, 0.96, 0.98), roughness=0.28, metallic=0.18)    # 0
mat_blue = make_mat("Plane_SkyBlue", (0.06, 0.42, 0.86), roughness=0.32, metallic=0.20)       # 1
mat_crimson = make_mat("Plane_CrimsonStripe", (0.86, 0.14, 0.16), roughness=0.32, metallic=0.18) # 2
mat_glass = make_mat("Plane_CockpitGlass", (0.08, 0.14, 0.22), roughness=0.06, metallic=0.88) # 3
mat_dark = make_mat("Plane_EngineDark", (0.14, 0.16, 0.20), roughness=0.45, metallic=0.55)    # 4
mat_prop = make_mat("Plane_PropDisc", (0.20, 0.22, 0.26), roughness=0.30, metallic=0.30, alpha=0.45) # 5
mat_cabin = make_mat("Plane_CabinDark", (0.06, 0.07, 0.09), roughness=0.75, metallic=0.05)    # 6

MATS = [mat_white, mat_blue, mat_crimson, mat_glass, mat_dark, mat_prop, mat_cabin]

bm = bmesh.new()


def add_box(center, size, mat_idx, rot_euler=(0.0, 0.0, 0.0)):
    res = bmesh.ops.create_cube(bm, size=1.0)
    sx, sy, sz = size
    rot = Euler(rot_euler, "XYZ").to_matrix().to_4x4()
    xf = Matrix.Translation(Vector(center)) @ rot @ Matrix.Diagonal((sx, sy, sz, 1.0))
    for v in res["verts"]:
        v.co = xf @ v.co
    for f in {f for v in res["verts"] for f in v.link_faces}:
        f.material_index = mat_idx


def add_tube(p0, p1, r0, r1, mat_idx, segs=14):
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


# Blender coords: +Y = nose/forward, +X = right wing, +Z = up
# Fuselage ~ 13.5m long, wingspan ~ 17.5m

# 1. Fuselage loft (nose cone -> cockpit -> main jump cabin -> tapered tailboom)
stations = [
    # (y, rx, rz, z_center, mat_idx)
    (6.8,  0.14, 0.14, -0.22, 4),  # radar nose cap
    (6.1,  0.55, 0.45, -0.18, 0),
    (5.0,  0.92, 0.78, -0.05, 0),
    (3.8,  1.05, 1.05,  0.10, 0),  # cockpit bulkhead
    (1.8,  1.08, 1.12,  0.12, 0),  # main cabin
    (-1.4, 1.06, 1.10,  0.12, 0),  # jump door section
    (-3.2, 0.85, 0.90,  0.22, 1),  # rear cabin taper
    (-6.2, 0.36, 0.48,  0.48, 1),  # tailboom
    (-7.1, 0.16, 0.24,  0.56, 2),  # tail cone
]
n_ring = 16
rings = []
for y, rx, rz, zc, _ in stations:
    ring = []
    for k in range(n_ring):
        ang = (k / n_ring) * math.pi * 2.0
        # Slight squircle fuselage cross-section
        ca, sa = math.cos(ang), math.sin(ang)
        x = math.copysign(abs(ca) ** 0.82, ca) * rx
        z = zc + math.copysign(abs(sa) ** 0.82, sa) * rz
        ring.append(bm.verts.new((x, y, z)))
    rings.append(ring)

for s in range(len(rings) - 1):
    r0, r1 = rings[s], rings[s + 1]
    base_mat = stations[s + 1][4]
    for k in range(n_ring):
        k2 = (k + 1) % n_ring
        try:
            f = bm.faces.new((r0[k], r1[k], r1[k2], r0[k2]))
            c = f.calc_center_median()
            # Racing stripe along fuselage sides
            if abs(c.z - 0.05) < 0.22 and -3.5 < c.y < 5.4:
                f.material_index = 2 if c.z > 0.05 else 1
            else:
                f.material_index = base_mat
            f.smooth = True
        except ValueError:
            pass

# Cockpit wrap-around tinted windshield
add_box((0.0, 4.35, 0.72), (1.76, 1.25, 0.62), mat_idx=3, rot_euler=(-0.38, 0.0, 0.0))

# Open Side Jump Door recess (on right side +X = 1.06, y = -1.1) + metal jump step bar
add_box((1.03, -1.10, 0.05), (0.14, 1.35, 1.48), mat_idx=6)
add_box((1.22, -1.10, -0.78), (0.34, 1.35, 0.06), mat_idx=4)  # external jump step

# Cabin side windows
for wy in (2.3, 1.2, 0.1):
    for sx in (-1, 1):
        add_box((sx * 1.07, wy, 0.35), (0.06, 0.62, 0.44), mat_idx=3)

# 2. High-Mounted Main Wing (17.6m wingspan) + struts
add_box((0.0, 1.25, 1.26), (17.6, 2.15, 0.24), mat_idx=0)
# Crimson wingtip fairings
for sx in (-1, 1):
    add_box((sx * 8.85, 1.20, 1.26), (0.45, 2.05, 0.26), mat_idx=2)
    # Wing support strut from lower fuselage to mid-wing
    add_tube((sx * 0.95, 1.15, -0.78), (sx * 4.4, 1.20, 1.18), 0.065, 0.055, mat_idx=1, segs=8)

# 3. Twin Turboprop Engine Nacelles + Spinning Prop Discs
for sx in (-1, 1):
    add_tube((sx * 3.15, 0.55, 0.92), (sx * 3.15, 3.05, 0.98), 0.38, 0.32, mat_idx=0, segs=12)
    add_tube((sx * 3.15, 3.05, 0.98), (sx * 3.15, 3.55, 0.98), 0.26, 0.04, mat_idx=2, segs=10)  # spinner
    # Blurred spinning prop disc
    add_tube((sx * 3.15, 3.22, 0.98), (sx * 3.15, 3.28, 0.98), 1.35, 1.35, mat_idx=5, segs=18)

# 4. Vertical Tailfin + Horizontal Stabilizers
add_box((0.0, -5.95, 2.05), (0.18, 2.25, 2.85), mat_idx=1, rot_euler=(-0.34, 0.0, 0.0))
add_box((0.0, -6.15, 3.25), (0.20, 1.45, 0.45), mat_idx=2)
add_box((0.0, -6.25, 0.85), (6.2, 1.25, 0.14), mat_idx=0)
for sx in (-1, 1):
    add_box((sx * 3.12, -6.25, 0.85), (0.24, 1.22, 0.16), mat_idx=2)

# 5. Fixed Tricycle Landing Gear (classic Twin Otter rugged gear)
add_tube((0.0, 4.45, -0.78), (0.0, 4.45, -1.65), 0.07, 0.06, mat_idx=4, segs=8)
add_tube((-0.14, 4.45, -1.72), (0.14, 4.45, -1.72), 0.28, 0.28, mat_idx=4, segs=12)
for sx in (-1, 1):
    add_tube((sx * 0.95, 0.55, -0.78), (sx * 1.85, 0.55, -1.62), 0.075, 0.065, mat_idx=4, segs=8)
    add_tube((sx * 1.70, 0.55, -1.68), (sx * 2.02, 0.55, -1.68), 0.34, 0.34, mat_idx=4, segs=12)

mesh = bpy.data.meshes.new("SkydivePlane")
bm.to_mesh(mesh)
bm.free()
for m in MATS:
    mesh.materials.append(m)

obj = bpy.data.objects.new("SkydivePlane", mesh)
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
