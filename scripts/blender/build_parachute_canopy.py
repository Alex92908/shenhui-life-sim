"""
Sculpt a realistic 7-Cell Inflated Ram-Air Rectangular BASE / Skydiving Parachute
Canopy (arched 3D airfoil cells with pressurized cell puffing, open leading-edge
ram-air intakes, end-cell stabilizer fins, braided suspension cascade lines &
riser straps converging to the pilot harness) as a packed-PBR Draco GLB for
#world2 Wingsuit parachute deployment & landing.
"""
import math
import os
import bpy
import bmesh
from mathutils import Matrix, Vector

OUT_PATH = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "../../client/public/models/world/parachute-canopy-pro.glb")
)
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def make_mat(name, color, roughness=0.42, metallic=0.05):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    mat.use_backface_culling = False
    return mat


mat_red = make_mat("Chute_Crimson", (0.88, 0.14, 0.16), roughness=0.40)     # 0
mat_white = make_mat("Chute_White", (0.94, 0.96, 0.98), roughness=0.42)     # 1
mat_dark = make_mat("Chute_Carbon", (0.09, 0.11, 0.15), roughness=0.48)     # 2
mat_cyan = make_mat("Chute_Cyan", (0.05, 0.65, 0.92), roughness=0.38)       # 3
mat_line = make_mat("Chute_DyneemaLine", (0.86, 0.89, 0.92), roughness=0.5) # 4
mat_riser = make_mat("Chute_RiserStrap", (0.95, 0.72, 0.10), roughness=0.55)# 5

MATS = [mat_red, mat_white, mat_dark, mat_cyan, mat_line, mat_riser]

bm = bmesh.new()

# Blender coords: +Y = forward flight direction, +X = span (left/right), +Z = up
# Pilot harness attachment sits at (0, 0, 0); canopy hovers overhead at Z ~ 4.4m..5.0m.

NUM_CELLS = 7
SUB_PER_CELL = 4
TOTAL_STATIONS = NUM_CELLS * SUB_PER_CELL + 1
HALF_SPAN = 3.55
CHORD = 2.35
ARCH_R = 7.6
CANOPY_Z = 4.85
N_PROF = 14

rings = []
station_meta = []  # (x, z_base, cell_idx)

for i in range(TOTAL_STATIONS):
    u = i / (TOTAL_STATIONS - 1)  # 0..1 across span
    s = (u - 0.5) * 2.0           # -1..1
    x = s * HALF_SPAN
    # Gentle elliptical anhedral arch
    arch_drop = ARCH_R - math.sqrt(max(0.1, ARCH_R * ARCH_R - x * x))
    z_base = CANOPY_Z - arch_drop

    # Cell puffing (0 at stitched ribs, 1 at cell center)
    cell_f = (u * NUM_CELLS) % 1.0
    if i == TOTAL_STATIONS - 1:
        cell_f = 0.0
    cell_puff = math.sin(cell_f * math.pi)
    cell_idx = min(NUM_CELLS - 1, int(u * NUM_CELLS))

    # Slight elliptical chord taper at tips
    tip_taper = 1.0 - 0.16 * (s * s)
    local_chord = CHORD * tip_taper
    local_thick = (0.36 + 0.11 * cell_puff) * tip_taper

    ring = []
    for k in range(N_PROF):
        ang = (k / N_PROF) * math.pi * 2.0
        t = 0.5 * (1.0 + math.cos(ang))  # 1 = leading edge (+Y), 0 = trailing edge (-Y)
        y = (t - 0.45) * local_chord
        camber = 0.12 * math.sin(t * math.pi)
        # Ram-air Clark-Y-like airfoil thickness
        z = z_base + camber + 0.5 * local_thick * math.sin(ang) * (0.35 + 0.65 * math.sqrt(max(0.0, t)))
        ring.append(bm.verts.new((x, y, z)))
    rings.append(ring)
    station_meta.append((x, z_base, cell_idx))

# Loft 7-cell canopy skin with alternating racing colors (Red / White / Cyan / Carbon)
cell_colors = [2, 0, 1, 3, 1, 0, 2]
for i in range(TOTAL_STATIONS - 1):
    r0 = rings[i]
    r1 = rings[i + 1]
    c_idx = station_meta[i][2]
    mat_idx = cell_colors[c_idx]
    for k in range(N_PROF):
        k2 = (k + 1) % N_PROF
        try:
            f = bm.faces.new((r0[k], r1[k], r1[k2], r0[k2]))
            f.material_index = mat_idx
            f.smooth = True
        except ValueError:
            pass

# End-cell stabilizer fins (vertical fabric panels on left & right tips)
for side, r_end in [(-1, rings[0]), (1, rings[-1])]:
    try:
        cap = bm.faces.new(r_end if side > 0 else list(reversed(r_end)))
        cap.material_index = 2
        cap.smooth = False
    except ValueError:
        pass
    x_tip = side * HALF_SPAN
    z_tip = CANOPY_Z - (ARCH_R - math.sqrt(max(0.1, ARCH_R * ARCH_R - x_tip * x_tip)))
    v0 = bm.verts.new((x_tip, 0.85, z_tip + 0.05))
    v1 = bm.verts.new((x_tip, -0.95, z_tip - 0.02))
    v2 = bm.verts.new((x_tip * 0.96, -0.65, z_tip - 0.72))
    v3 = bm.verts.new((x_tip * 0.96, 0.55, z_tip - 0.62))
    try:
        fin = bm.faces.new((v0, v1, v2, v3) if side > 0 else (v0, v3, v2, v1))
        fin.material_index = 0
    except ValueError:
        pass


def add_line(p0, p1, radius, mat_idx, segs=6):
    v0 = Vector(p0)
    v1 = Vector(p1)
    d = v1 - v0
    length = d.length
    if length < 1e-4:
        return
    res = bmesh.ops.create_cone(
        bm, cap_ends=False, cap_tris=False, segments=segs, radius1=radius, radius2=radius, depth=length
    )
    rot = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4()
    mid = (v0 + v1) * 0.5
    xf = Matrix.Translation(mid) @ rot
    for v in res["verts"]:
        v.co = xf @ v.co
    for f in {f for v in res["verts"] for f in v.link_faces}:
        f.material_index = mat_idx


# Suspension lines from all 8 cell ribs (A/B/C/D cascades) down to left/right risers
for side in (-1, 1):
    # Main yellow riser strap from pilot shoulder up to slider ring
    shoulder = (side * 0.22, 0.0, 0.25)
    slider = (side * 0.48, 0.0, 1.35)
    add_line(shoulder, slider, 0.022, mat_idx=5, segs=6)
    # Steering toggle handle on rear riser
    add_line((side * 0.34, -0.08, 0.72), (side * 0.44, -0.10, 0.72), 0.024, mat_idx=0, segs=6)

for rib in range(NUM_CELLS + 1):
    idx = rib * SUB_PER_CELL
    x_rib, z_rib, _ = station_meta[idx]
    side = -1 if rib < (NUM_CELLS + 1) // 2 else 1
    slider = (side * 0.48, 0.0, 1.35)
    for y_attach in (0.65, 0.10, -0.55):
        add_line(slider, (x_rib, y_attach, z_rib - 0.10), 0.009, mat_idx=4, segs=5)

mesh = bpy.data.meshes.new("ParachuteCanopyPro")
bm.to_mesh(mesh)
bm.free()
for m in MATS:
    mesh.materials.append(m)

obj = bpy.data.objects.new("ParachuteCanopyPro", mesh)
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
