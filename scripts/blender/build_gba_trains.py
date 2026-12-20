"""Build photorealistic GBA Metro Type-A EMU & CR400AF Fuxing HSR GLBs in Blender.

Run via:
  python3 .agents/skills/world2-blender/scripts/build.py scripts/blender/build_gba_trains.py client/public/models/train/gba-metro-car.glb -- --kind metro
  python3 .agents/skills/world2-blender/scripts/build.py scripts/blender/build_gba_trains.py client/public/models/train/gba-hsr-cr400af.glb -- --kind hsr

Coordinate convention (+Z forward, +Y up in glTF / +Z up in Blender -> glTF Y-up export):
  - Origin at ground/rail-top center (Y=0 at wheel tread contact).
  - Nose faces +Z in glTF (-Y in Blender before Y-up export, or +Y in Blender -> -Z in glTF;
    we build nose along -Y in Blender so glTF export (+Y up) puts nose at +Z!).
  - Dedicated `Mat_LineStripe` material allows runtime per-line official 11-city livery tinting.
"""

from __future__ import annotations

import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector


def parse_args():
    argv = sys.argv
    if "--" in argv:
        extra = argv[argv.index("--") + 1:]
    else:
        extra = []
    out_path = None
    kind = "metro"
    i = 0
    while i < len(extra):
        if extra[i] == "--kind" and i + 1 < len(extra):
            kind = extra[i + 1].lower()
            i += 2
        elif not extra[i].startswith("-") and out_path is None:
            out_path = extra[i]
            i += 1
        else:
            i += 1
    if out_path is None:
        out_path = os.environ.get(
            "OUT_GLB",
            "client/public/models/train/gba-metro-car.glb"
            if kind == "metro"
            else "client/public/models/train/gba-hsr-cr400af.glb",
        )
    return out_path, kind


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(
    name: str,
    color: tuple[float, float, float, float],
    metallic: float = 0.0,
    roughness: float = 0.4,
    coat: float = 0.0,
    emission: tuple[float, float, float, float] | None = None,
    emission_strength: float = 0.0,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = coat
            bsdf.inputs["Coat Roughness"].default_value = 0.08
        if emission is not None and "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = emission
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def add_box(bm: bmesh.types.BMesh, center, size, mat_idx: int = 0, bevel: float = 0.0):
    cx, cy, cz = center
    sx, sy, sz = size
    ret = bmesh.ops.create_cube(bm, size=1.0)
    verts = ret["verts"]
    mat = Matrix.Translation((cx, cy, cz)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
    bmesh.ops.transform(bm, matrix=mat, verts=verts)
    faces = list({f for v in verts for f in v.link_faces})
    for f in faces:
        f.material_index = mat_idx
        f.smooth = False
    if bevel > 0.0:
        edges = list({e for v in verts for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=2, affect="EDGES", clamp_overlap=True)


def add_cyl(bm: bmesh.types.BMesh, center, radius: float, length: float, axis: str, segs: int, mat_idx: int):
    ret = bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=radius,
        radius2=radius,
        depth=length,
    )
    verts = ret["verts"]
    rot = Matrix.Identity(4)
    if axis == "X":
        rot = Matrix.Rotation(math.pi / 2, 4, "Y")
    elif axis == "Y":
        rot = Matrix.Rotation(math.pi / 2, 4, "X")
    mat = Matrix.Translation(center) @ rot
    bmesh.ops.transform(bm, matrix=mat, verts=verts)
    for f in {f for v in verts for f in v.link_faces}:
        f.material_index = mat_idx
        f.smooth = True


def create_extruded_shell(
    name: str,
    profile_xz: list[tuple[float, float]],
    y_stations: list[tuple[float, float, float, float]],
    mat_idx: int,
    bm: bmesh.types.BMesh,
):
    """Loft a cross-section (x, z) along Y stations: (y, scale_x, scale_z, z_offset)."""
    rings = []
    for y, sx, sz, z_off in y_stations:
        ring = []
        for px, pz in profile_xz:
            v = bm.verts.new((px * sx, y, pz * sz + z_off))
            ring.append(v)
        rings.append(ring)

    n = len(profile_xz)
    for r in range(len(rings) - 1):
        a = rings[r]
        b = rings[r + 1]
        for i in range(n):
            j = (i + 1) % n
            try:
                f = bm.faces.new((a[i], a[j], b[j], b[i]))
                f.material_index = mat_idx
                f.smooth = True
            except ValueError:
                pass

    # Cap front & back
    for ring, rev in ((rings[0], True), (rings[-1], False)):
        try:
            f = bm.faces.new(list(reversed(ring)) if rev else ring)
            f.material_index = mat_idx
            f.smooth = False
        except ValueError:
            pass


def add_bogies(bm: bmesh.types.BMesh, y_positions: list[float], mat_dark: int, mat_steel: int):
    """Add realistic dual-axle rail bogies with steel flanged wheels & secondary suspension."""
    track_half = 0.72  # Standard 1435 mm gauge
    wheel_r = 0.42
    for by in y_positions:
        # Bogie side frames & bolster
        add_box(bm, (-0.82, by, 0.50), (0.14, 2.35, 0.24), mat_dark, bevel=0.02)
        add_box(bm, (0.82, by, 0.50), (0.14, 2.35, 0.24), mat_dark, bevel=0.02)
        add_box(bm, (0.0, by, 0.56), (1.72, 0.55, 0.22), mat_dark, bevel=0.02)
        for dy in (-0.85, 0.85):
            ay = by + dy
            # Steel axle
            add_cyl(bm, (0.0, ay, wheel_r), 0.08, 1.56, "X", 10, mat_dark)
            # Left & right flanged steel wheels
            for sx in (-1.0, 1.0):
                add_cyl(bm, (sx * track_half, ay, wheel_r), wheel_r, 0.13, "X", 18, mat_steel)
                add_cyl(bm, (sx * (track_half - 0.06), ay, wheel_r), wheel_r + 0.03, 0.025, "X", 18, mat_steel)


def add_pantograph(bm: bmesh.types.BMesh, cy: float, roof_z: float, mat_dark: int, mat_steel: int):
    """Compact roof-mounted diamond/Z pantograph assembly."""
    add_box(bm, (0.0, cy, roof_z + 0.07), (0.95, 1.15, 0.12), mat_dark, bevel=0.015)
    # Ceramic insulators
    for sx in (-0.38, 0.38):
        for sy in (-0.42, 0.42):
            add_cyl(bm, (sx, cy + sy, roof_z + 0.17), 0.055, 0.14, "Z", 8, mat_steel)
    # Lower & upper arms (tilted struts)
    for sx in (-0.28, 0.28):
        add_box(bm, (sx, cy - 0.22, roof_z + 0.36), (0.05, 0.95, 0.05), mat_steel)
        add_box(bm, (sx, cy + 0.15, roof_z + 0.58), (0.05, 0.85, 0.05), mat_steel)
    # Carbon collector head
    add_box(bm, (0.0, cy + 0.42, roof_z + 0.70), (1.42, 0.16, 0.05), mat_dark, bevel=0.01)


def build_metro_car():
    """Modern GBA Type-A Metro EMU Car (14.6 m long, 3.0 m wide, 3.75 m tall)."""
    bm = bmesh.new()

    mats = [
        make_mat("Mat_MetroBody", (0.86, 0.88, 0.91, 1.0), metallic=0.45, roughness=0.22, coat=0.75),  # 0 brushed aluminum
        make_mat("Mat_LineStripe", (0.00, 0.67, 0.22, 1.0), metallic=0.22, roughness=0.26, coat=0.6),  # 1 dynamic line livery
        make_mat("Mat_WindowGlass", (0.03, 0.06, 0.10, 1.0), metallic=0.15, roughness=0.05, coat=1.0), # 2 smoked glass
        make_mat("Mat_DarkTrim", (0.07, 0.08, 0.10, 1.0), metallic=0.25, roughness=0.48),              # 3 skirt/bogie/frame
        make_mat("Mat_Steel", (0.58, 0.61, 0.65, 1.0), metallic=0.88, roughness=0.24),                 # 4 wheels/pantograph
        make_mat("Mat_Headlight", (1.0, 0.96, 0.86, 1.0), roughness=0.1, emission=(1.0, 0.96, 0.84, 1.0), emission_strength=6.5),  # 5
        make_mat("Mat_Taillight", (0.95, 0.08, 0.08, 1.0), roughness=0.15, emission=(1.0, 0.08, 0.08, 1.0), emission_strength=4.5), # 6
        make_mat("Mat_LEDDisplay", (0.04, 0.05, 0.07, 1.0), roughness=0.18, emission=(0.98, 0.58, 0.06, 1.0), emission_strength=1.4), # 7
        make_mat("Mat_RoofHVAC", (0.72, 0.75, 0.79, 1.0), metallic=0.35, roughness=0.36),              # 8 roof equipment
    ]

    # Rounded modern metro body cross-section (14 points, width 2.98m, height 0.92..3.66m)
    profile = [
        (-1.38, 0.95), (-1.49, 1.28), (-1.49, 2.85), (-1.36, 3.42), (-1.02, 3.64),
        (0.0, 3.68),
        (1.02, 3.64), (1.36, 3.42), (1.49, 2.85), (1.49, 1.28), (1.38, 0.95),
        (1.18, 0.82), (-1.18, 0.82),
    ]
    # Nose faces -Y in Blender (which exports to +Z forward in glTF!)
    stations = [
        (-7.35, 0.62, 0.42, 0.88),
        (-7.05, 0.88, 0.78, 0.36),
        (-6.50, 0.98, 0.97, 0.05),
        (-5.80, 1.00, 1.00, 0.00),
        (5.80, 1.00, 1.00, 0.00),
        (6.50, 0.98, 0.97, 0.05),
        (7.05, 0.88, 0.78, 0.36),
        (7.35, 0.62, 0.42, 0.88),
    ]
    create_extruded_shell("MetroBody", profile, stations, 0, bm)

    # Bold continuous official-color line livery stripe along both sides & front brow
    for sx in (-1.505, 1.505):
        add_box(bm, (sx, 0.0, 1.62), (0.035, 12.6, 0.28), 1, bevel=0.005)
        add_box(bm, (sx, 0.0, 3.12), (0.030, 12.2, 0.11), 1, bevel=0.004)
    # Dark underbody equipment skirt & coupler boxes
    add_box(bm, (0.0, 0.0, 0.68), (2.48, 8.2, 0.44), 3, bevel=0.03)
    for end_y in (-7.42, 7.42):
        add_box(bm, (0.0, end_y, 0.84), (0.55, 0.42, 0.28), 3, bevel=0.02)

    # Flush panoramic smoked window band + 3 double sliding passenger doors per side
    for sx in (-1.502, 1.502):
        # Continuous black glass ribbon between doors
        add_box(bm, (sx, 0.0, 2.38), (0.028, 12.3, 0.92), 2)
        # 3 double doors per side with silver framing & dark center seal
        for dy in (-3.6, 0.0, 3.6):
            add_box(bm, (sx * 1.004, dy, 1.98), (0.026, 1.38, 1.88), 0, bevel=0.006)
            add_box(bm, (sx * 1.010, dy, 2.38), (0.020, 1.12, 0.86), 2)
            add_box(bm, (sx * 1.014, dy, 1.98), (0.018, 0.04, 1.88), 3)

    # Front & rear panoramic cab windshields + LED headsign bezels + twin LED headlights/taillights
    for end_sign in (-1.0, 1.0):
        fy = end_sign * 7.06
        # Black cab mask & windshield
        add_box(bm, (0.0, fy, 2.52), (2.26, 0.26, 1.12), 2, bevel=0.04)
        # Upper destination LED bezel
        add_box(bm, (0.0, end_sign * 6.96, 3.18), (1.38, 0.16, 0.24), 7, bevel=0.015)
        # Line-color nose accent chevron
        add_box(bm, (0.0, end_sign * 7.22, 1.72), (2.15, 0.16, 0.20), 1, bevel=0.02)
        # Headlights (front -Y -> +Z in glTF) & taillights (rear +Y -> -Z in glTF)
        light_mat = 5 if end_sign < 0 else 6
        for lx in (-0.82, 0.82):
            add_box(bm, (lx, end_sign * 7.28, 1.36), (0.36, 0.14, 0.16), light_mat, bevel=0.02)

    # Roof HVAC pods & pantograph
    for hy in (-3.4, 3.4):
        add_box(bm, (0.0, hy, 3.78), (1.88, 2.85, 0.26), 8, bevel=0.05)
    add_pantograph(bm, 0.0, 3.66, 3, 4)

    # Dual rail bogies at realistic wheelbase
    add_bogies(bm, [-4.55, 4.55], 3, 4)

    mesh = bpy.data.meshes.new("GBA_Metro_TypeA")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("GBA_Metro_TypeA", mesh)
    for m in mats:
        obj.data.materials.append(m)
    bpy.context.collection.objects.link(obj)
    obj["preserveFacade"] = True
    return obj


def build_hsr_cr400af():
    """Chinese CR400AF Fuxing High-Speed Train Lead Car (16.8 m long, 3.32 m wide, 4.0 m tall)."""
    bm = bmesh.new()

    mats = [
        make_mat("Mat_HsrBody", (0.93, 0.94, 0.96, 1.0), metallic=0.22, roughness=0.14, coat=0.95),  # 0 pearl white
        make_mat("Mat_LineStripe", (0.78, 0.06, 0.15, 1.0), metallic=0.28, roughness=0.20, coat=0.85), # 1 Fuxing crimson red
        make_mat("Mat_WindowGlass", (0.02, 0.04, 0.08, 1.0), metallic=0.20, roughness=0.04, coat=1.0), # 2 deep tinted glass
        make_mat("Mat_DarkTrim", (0.09, 0.10, 0.12, 1.0), metallic=0.30, roughness=0.42),              # 3 bogie skirts
        make_mat("Mat_Steel", (0.62, 0.65, 0.70, 1.0), metallic=0.90, roughness=0.22),                 # 4 wheels/pantograph
        make_mat("Mat_Headlight", (1.0, 0.97, 0.90, 1.0), roughness=0.08, emission=(1.0, 0.97, 0.90, 1.0), emission_strength=8.0), # 5
        make_mat("Mat_Taillight", (0.95, 0.07, 0.09, 1.0), roughness=0.12, emission=(1.0, 0.07, 0.09, 1.0), emission_strength=5.0), # 6
        make_mat("Mat_GoldAccent", (0.85, 0.68, 0.25, 1.0), metallic=0.75, roughness=0.22),            # 7 CR400AF gold trim
        make_mat("Mat_RoofFairing", (0.82, 0.84, 0.87, 1.0), metallic=0.30, roughness=0.26),           # 8 streamlined roof shroud
    ]

    # Sleek wide-body bullet cross-section (width 3.30m, height 0.72..3.92m)
    profile = [
        (-1.42, 0.74), (-1.65, 1.25), (-1.65, 2.45), (-1.52, 3.25), (-1.12, 3.78),
        (0.0, 3.92),
        (1.12, 3.78), (1.52, 3.25), (1.65, 2.45), (1.65, 1.25), (1.42, 0.74),
        (1.20, 0.62), (-1.20, 0.62),
    ]
    # Long sculpted aerodynamic dolphin nose at -Y (exports to +Z forward!)
    stations = [
        (-8.60, 0.18, 0.16, 0.92),
        (-8.30, 0.44, 0.34, 0.78),
        (-7.75, 0.68, 0.54, 0.58),
        (-6.95, 0.84, 0.74, 0.34),
        (-5.85, 0.94, 0.89, 0.15),
        (-4.50, 0.99, 0.98, 0.03),
        (-3.20, 1.00, 1.00, 0.00),
        (7.40, 1.00, 1.00, 0.00),
        (8.10, 0.97, 0.97, 0.03),
        (8.35, 0.92, 0.92, 0.08),
    ]
    create_extruded_shell("HsrBody", profile, stations, 0, bm)

    # Signature CR400AF crimson-red sweeping waist stripe + gold pinstripe
    for sx in (-1.662, 1.662):
        add_box(bm, (sx, 1.9, 1.72), (0.035, 11.4, 0.34), 1, bevel=0.006)
        add_box(bm, (sx * 1.004, 1.9, 1.52), (0.025, 11.4, 0.055), 7)
        # Continuous dark passenger window ribbon
        add_box(bm, (sx, 2.2, 2.48), (0.030, 10.6, 0.72), 2)
        # Flush aerodynamic bogie skirts
        add_box(bm, (sx * 0.94, 0.8, 0.66), (0.08, 12.6, 0.46), 3, bevel=0.02)

    # Nose crimson mask & wrap-around sleek cockpit canopy
    add_box(bm, (0.0, -6.55, 2.35), (2.42, 2.15, 0.68), 2, bevel=0.14)
    add_box(bm, (0.0, -7.55, 1.52), (1.92, 1.85, 0.24), 1, bevel=0.05)
    # Swept LED headlights on nose cheeks
    for lx in (-0.84, 0.84):
        add_box(bm, (lx, -7.75, 1.55), (0.42, 0.48, 0.14), 5, bevel=0.03)
    # Rear gangway diaphragm & taillights
    add_box(bm, (0.0, 8.38, 2.15), (2.25, 0.26, 2.55), 3, bevel=0.03)
    for lx in (-1.15, 1.15):
        add_box(bm, (lx, 8.36, 1.55), (0.28, 0.10, 0.14), 6, bevel=0.015)

    # Streamlined roof fairing & recessed high-speed pantograph
    add_box(bm, (0.0, 2.6, 3.96), (2.05, 8.8, 0.22), 8, bevel=0.07)
    add_pantograph(bm, 4.8, 3.92, 3, 4)

    # Dual high-speed bogies
    add_bogies(bm, [-4.2, 4.8], 3, 4)

    mesh = bpy.data.meshes.new("GBA_HSR_CR400AF")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("GBA_HSR_CR400AF", mesh)
    for m in mats:
        obj.data.materials.append(m)
    bpy.context.collection.objects.link(obj)
    obj["preserveFacade"] = True
    return obj


def build_metro_mid():
    """Modern GBA Type-A Metro Middle Passenger Car (14.4 m long, flat ends + gangway bellows)."""
    bm = bmesh.new()

    mats = [
        make_mat("Mat_MetroBody", (0.86, 0.88, 0.91, 1.0), metallic=0.45, roughness=0.22, coat=0.75),
        make_mat("Mat_LineStripe", (0.00, 0.67, 0.22, 1.0), metallic=0.22, roughness=0.26, coat=0.6),
        make_mat("Mat_WindowGlass", (0.03, 0.06, 0.10, 1.0), metallic=0.15, roughness=0.05, coat=1.0),
        make_mat("Mat_DarkTrim", (0.07, 0.08, 0.10, 1.0), metallic=0.25, roughness=0.48),
        make_mat("Mat_Steel", (0.58, 0.61, 0.65, 1.0), metallic=0.88, roughness=0.24),
        make_mat("Mat_RoofHVAC", (0.72, 0.75, 0.79, 1.0), metallic=0.35, roughness=0.36),
    ]

    profile = [
        (-1.38, 0.95), (-1.49, 1.28), (-1.49, 2.85), (-1.36, 3.42), (-1.02, 3.64),
        (0.0, 3.68),
        (1.02, 3.64), (1.36, 3.42), (1.49, 2.85), (1.49, 1.28), (1.38, 0.95),
        (1.18, 0.82), (-1.18, 0.82),
    ]
    stations = [
        (-7.15, 0.99, 0.99, 0.01),
        (-6.90, 1.00, 1.00, 0.00),
        (6.90, 1.00, 1.00, 0.00),
        (7.15, 0.99, 0.99, 0.01),
    ]
    create_extruded_shell("MetroMidBody", profile, stations, 0, bm)

    for sx in (-1.505, 1.505):
        add_box(bm, (sx, 0.0, 1.62), (0.035, 14.0, 0.28), 1, bevel=0.005)
        add_box(bm, (sx, 0.0, 3.12), (0.030, 13.8, 0.11), 1, bevel=0.004)
        add_box(bm, (sx, 0.0, 2.38), (0.028, 13.6, 0.92), 2)
        for dy in (-4.4, 0.0, 4.4):
            add_box(bm, (sx * 1.004, dy, 1.98), (0.026, 1.38, 1.88), 0, bevel=0.006)
            add_box(bm, (sx * 1.010, dy, 2.38), (0.020, 1.12, 0.86), 2)
            add_box(bm, (sx * 1.014, dy, 1.98), (0.018, 0.04, 1.88), 3)

    # Inter-car accordion gangway diaphragms at both ends
    for end_y in (-7.30, 7.30):
        add_box(bm, (0.0, end_y, 2.08), (1.96, 0.42, 2.36), 3, bevel=0.03)
    add_box(bm, (0.0, 0.0, 0.68), (2.48, 8.8, 0.44), 3, bevel=0.03)
    for hy in (-3.6, 3.6):
        add_box(bm, (0.0, hy, 3.78), (1.88, 2.85, 0.26), 5, bevel=0.05)
    add_bogies(bm, [-4.75, 4.75], 3, 4)

    mesh = bpy.data.meshes.new("GBA_Metro_Mid")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("GBA_Metro_Mid", mesh)
    for m in mats:
        obj.data.materials.append(m)
    bpy.context.collection.objects.link(obj)
    obj["preserveFacade"] = True
    return obj


def build_hsr_mid():
    """CR400AF Fuxing High-Speed Middle Passenger Coach (16.0 m long, flat ends + gangway bellows)."""
    bm = bmesh.new()

    mats = [
        make_mat("Mat_HsrBody", (0.93, 0.94, 0.96, 1.0), metallic=0.22, roughness=0.14, coat=0.95),
        make_mat("Mat_LineStripe", (0.78, 0.06, 0.15, 1.0), metallic=0.28, roughness=0.20, coat=0.85),
        make_mat("Mat_WindowGlass", (0.02, 0.04, 0.08, 1.0), metallic=0.20, roughness=0.04, coat=1.0),
        make_mat("Mat_DarkTrim", (0.09, 0.10, 0.12, 1.0), metallic=0.30, roughness=0.42),
        make_mat("Mat_Steel", (0.62, 0.65, 0.70, 1.0), metallic=0.90, roughness=0.22),
        make_mat("Mat_GoldAccent", (0.85, 0.68, 0.25, 1.0), metallic=0.75, roughness=0.22),
        make_mat("Mat_RoofFairing", (0.82, 0.84, 0.87, 1.0), metallic=0.30, roughness=0.26),
    ]

    profile = [
        (-1.42, 0.74), (-1.65, 1.25), (-1.65, 2.45), (-1.52, 3.25), (-1.12, 3.78),
        (0.0, 3.92),
        (1.12, 3.78), (1.52, 3.25), (1.65, 2.45), (1.65, 1.25), (1.42, 0.74),
        (1.20, 0.62), (-1.20, 0.62),
    ]
    stations = [
        (-7.95, 0.99, 0.99, 0.01),
        (-7.65, 1.00, 1.00, 0.00),
        (7.65, 1.00, 1.00, 0.00),
        (7.95, 0.99, 0.99, 0.01),
    ]
    create_extruded_shell("HsrMidBody", profile, stations, 0, bm)

    for sx in (-1.662, 1.662):
        add_box(bm, (sx, 0.0, 1.72), (0.035, 15.6, 0.34), 1, bevel=0.006)
        add_box(bm, (sx * 1.004, 0.0, 1.52), (0.025, 15.6, 0.055), 5)
        add_box(bm, (sx, 0.0, 2.48), (0.030, 14.4, 0.72), 2)
        add_box(bm, (sx * 0.94, 0.0, 0.66), (0.08, 14.8, 0.46), 3, bevel=0.02)

    for end_y in (-8.12, 8.12):
        add_box(bm, (0.0, end_y, 2.15), (2.25, 0.44, 2.55), 3, bevel=0.03)
    add_box(bm, (0.0, 0.0, 3.96), (2.05, 13.8, 0.22), 6, bevel=0.07)
    add_bogies(bm, [-5.2, 5.2], 3, 4)

    mesh = bpy.data.meshes.new("GBA_HSR_Mid")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("GBA_HSR_Mid", mesh)
    for m in mats:
        obj.data.materials.append(m)
    bpy.context.collection.objects.link(obj)
    obj["preserveFacade"] = True
    return obj


def main():
    out_path, kind = parse_args()
    reset_scene()
    if kind == "hsr":
        build_hsr_cr400af()
    elif kind == "hsr_mid":
        build_hsr_mid()
    elif kind == "metro_mid":
        build_metro_mid()
    else:
        build_metro_car()

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_extras=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(f"[build_gba_trains] Exported {kind} -> {out_path}")


if __name__ == "__main__":
    main()
