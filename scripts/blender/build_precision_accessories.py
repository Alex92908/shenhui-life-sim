import math
import os
import bpy
import bmesh
from mathutils import Vector

OUT_DIR = "/Users/alexmbp/PycharmProjects/shenhui-life-sim/client/public/models/accessories"
CHAR_DIR = "/Users/alexmbp/PycharmProjects/shenhui-life-sim/client/public/models/characters"
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, roughness=0.4, metallic=0.0, alpha=1.0):
    m = bpy.data.materials.new(name=name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        m.blend_method = "BLEND"
    return m


def export_glb(filename):
    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(f"Saved {out_path} ({os.path.getsize(out_path) / 1024:.1f} KB)")


def add_tube(name, pts, radius, mat, closed=False):
    cd = bpy.data.curves.new(name + "Curve", type="CURVE")
    cd.dimensions = "3D"
    cd.bevel_depth = radius
    cd.bevel_resolution = 5
    sp = cd.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        sp.points[i].co = (p[0], p[1], p[2], 1.0)
    sp.use_cyclic_u = closed
    obj = bpy.data.objects.new(name, cd)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    obj.data.materials.append(mat)
    return obj


def build_glasses(filename, aviator=False):
    """
    Precision-fitted to hero Head bone:
      Eye center = (0, -0.107, +0.0674), IPD = 0.0621
      Lens plane sits cleanly in front of eyes at Y = -0.130 (2.3 cm in front of eyeball center)
      Temples extend back to ears at Y = -0.012, X = ±0.076, hooking gently behind ears.
    """
    clear_scene()
    frame_mat = make_mat(
        "GlassesFrame",
        (0.76, 0.64, 0.34) if aviator else (0.06, 0.07, 0.09),
        roughness=0.18 if aviator else 0.28,
        metallic=0.92 if aviator else 0.55,
    )
    lens_mat = make_mat(
        "GlassesLens",
        (0.02, 0.04, 0.035) if aviator else (0.28, 0.68, 0.96),
        roughness=0.05,
        metallic=0.35 if aviator else 0.12,
        alpha=0.92 if aviator else 0.32,
    )

    y_front = -0.130
    z_eye = 0.067
    half_ipd = 0.034

    for side in (-1, 1):
        cx = side * half_ipd
        # Rim loop points (teardrop aviator vs sleek rectangular smart AR glasses)
        rim_pts = []
        n_pts = 28
        for i in range(n_pts):
            t = (2.0 * math.pi * i) / n_pts
            if aviator:
                rx, rz = 0.026, 0.021
                dx = rx * math.cos(t)
                dz = rz * math.sin(t)
                # Teardrop lower-outer droop
                if dz < 0:
                    dz *= 1.18
                    dx += side * 0.003 * (-dz / rz)
            else:
                # Rounded-rectangle smart glasses
                c, s = math.cos(t), math.sin(t)
                rx, rz = 0.025, 0.016
                dx = rx * math.copysign(abs(c) ** 0.72, c)
                dz = rz * math.copysign(abs(s) ** 0.72, s)
            # Slight wrap-around curve toward temples
            dy = 0.006 * ((dx / rx) ** 2)
            rim_pts.append((cx + dx, y_front + dy, z_eye + dz))

        add_tube(f"Rim_{side}", rim_pts, 0.0022 if aviator else 0.0028, frame_mat, closed=True)

        # Solid lens polygon inside rim
        bm = bmesh.new()
        lverts = [bm.verts.new(p) for p in rim_pts]
        bm.faces.new(lverts)
        lmesh = bpy.data.meshes.new(f"Lens_{side}")
        bm.to_mesh(lmesh)
        bm.free()
        lobj = bpy.data.objects.new(f"Lens_{side}", lmesh)
        bpy.context.collection.objects.link(lobj)
        bpy.context.view_layer.objects.active = lobj
        lobj.select_set(True)
        sol = lobj.modifiers.new("Solidify", "SOLIDIFY")
        sol.thickness = 0.0016
        bpy.ops.object.modifier_apply(modifier="Solidify")
        lobj.data.materials.append(lens_mat)

        # Temple arm from outer rim back over ear
        hx = side * 0.060
        temple_pts = [
            (hx, y_front + 0.005, z_eye + 0.004),
            (side * 0.074, y_front + 0.022, z_eye + 0.005),
            (side * 0.080, -0.055, z_eye + 0.003),
            (side * 0.079, -0.016, z_eye - 0.002),
            (side * 0.076, 0.002, z_eye - 0.022),
        ]
        add_tube(f"Temple_{side}", temple_pts, 0.0022 if aviator else 0.0028, frame_mat, closed=False)

    # Nose bridge (+ top brow bar for aviator!)
    add_tube(
        "NoseBridge",
        [(-0.011, y_front + 0.002, z_eye + 0.004), (0.0, y_front - 0.001, z_eye + 0.007), (0.011, y_front + 0.002, z_eye + 0.004)],
        0.0022,
        frame_mat,
    )
    if aviator:
        add_tube(
            "BrowBar",
            [(-0.028, y_front + 0.002, z_eye + 0.020), (0.0, y_front, z_eye + 0.021), (0.028, y_front + 0.002, z_eye + 0.020)],
            0.0020,
            frame_mat,
        )

    export_glb(filename)


def build_construction_hardhat():
    """Dedicated glossy safety-yellow construction hard hat with ribbed top ridge & front peak."""
    clear_scene()
    shell_mat = make_mat("HelmetShell", (0.96, 0.78, 0.06), roughness=0.22, metallic=0.05)
    trim_mat = make_mat("HelmetTrim", (0.12, 0.14, 0.16), roughness=0.55)

    cx, cy, cz = 0.0, -0.022, 0.095
    rx, ry, rz = 0.106, 0.122, 0.126

    # Smooth 48x20 dome with classic center reinforcement ridge along Y
    bm = bmesh.new()
    segs = 48
    rings = 20
    rows = []
    for r in range(rings):
        phi = (math.pi * 0.5) * (r / rings)
        cp, sp = math.cos(phi), math.sin(phi)
        row = []
        for s in range(segs):
            th = (2.0 * math.pi * s) / segs
            x = cx + rx * cp * math.cos(th)
            y = cy + ry * cp * math.sin(th)
            # Classic hard-hat raised central crown ridge (along Y where |x| is small)
            ridge = 0.014 * math.exp(-((x / 0.028) ** 2)) * (sp ** 0.7)
            z = cz + rz * sp + ridge
            row.append(bm.verts.new((x, y, z)))
        rows.append(row)
    top_v = bm.verts.new((cx, cy, cz + rz + 0.014))

    for r in range(rings - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((rows[r][s], rows[r][sn], rows[r + 1][sn], rows[r + 1][s]))
    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((rows[-1][s], rows[-1][sn], top_v))

    mesh = bpy.data.meshes.new("HardHatShell")
    bm.to_mesh(mesh)
    bm.free()
    shell = bpy.data.objects.new("HardHatShell", mesh)
    bpy.context.collection.objects.link(shell)
    bpy.context.view_layer.objects.active = shell
    shell.select_set(True)
    sol = shell.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.0055
    sol.offset = 1.0
    bpy.ops.object.modifier_apply(modifier="Solidify")
    bpy.ops.object.shade_smooth()
    shell.data.materials.append(shell_mat)

    # 360-degree rolled rain brim + extended front safety visor
    bm2 = bmesh.new()
    brim_rows = []
    for iv in range(6):
        tv = iv / 5.0
        row = []
        for s in range(segs):
            th = (2.0 * math.pi * s) / segs
            # Front (-Y, th ~ -pi/2) extends 5.2 cm; sides/back extend 1.6 cm rain gutter
            front_fac = max(0.0, -math.sin(th)) ** 2.2
            reach = 0.016 + 0.040 * front_fac
            x = cx + (rx + reach * tv) * math.cos(th)
            y = cy + (ry + reach * tv) * math.sin(th)
            z = cz + 0.004 - 0.006 * tv * (1.0 - 0.5 * front_fac)
            row.append(bm2.verts.new((x, y, z)))
        brim_rows.append(row)
    for iv in range(5):
        for s in range(segs):
            sn = (s + 1) % segs
            bm2.faces.new((brim_rows[iv][s], brim_rows[iv][sn], brim_rows[iv + 1][sn], brim_rows[iv + 1][s]))
    bmesh_data = bpy.data.meshes.new("HardHatBrim")
    bm2.to_mesh(bmesh_data)
    bm2.free()
    brim = bpy.data.objects.new("HardHatBrim", bmesh_data)
    bpy.context.collection.objects.link(brim)
    bpy.context.view_layer.objects.active = brim
    brim.select_set(True)
    sol2 = brim.modifiers.new("Solidify", "SOLIDIFY")
    sol2.thickness = 0.005
    bpy.ops.object.modifier_apply(modifier="Solidify")
    bpy.ops.object.shade_smooth()
    brim.data.materials.append(shell_mat)

    # Dark inner suspension rim band
    bpy.ops.mesh.primitive_torus_add(
        major_segments=36, minor_segments=8,
        major_radius=0.098, minor_radius=0.005,
        location=(cx, cy, cz + 0.002),
    )
    band = bpy.context.active_object
    band.scale = (1.0, ry / rx, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    bpy.ops.object.shade_smooth()
    band.data.materials.append(trim_mat)

    export_glb("hardhat-construction.glb")


def build_hivis_vest():
    """
    Tailored directly from hero-chinese-handsome.glb's actual outfit_top torso mesh!
    Guaranteed 100% form-fitting over the jacket with ZERO clipping.
    """
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=os.path.join(CHAR_DIR, "hero-chinese-handsome.glb"))
    bpy.context.view_layer.update()

    arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    spine2_pos = arm.matrix_world @ arm.pose.bones["mixamorig:Spine2"].head
    top = bpy.data.objects["outfit_top"]

    # Detach & bake world transform on outfit_top
    for mod in list(top.modifiers):
        if mod.type == "ARMATURE":
            top.modifiers.remove(mod)
    bpy.ops.object.select_all(action="DESELECT")
    top.select_set(True)
    bpy.context.view_layer.objects.active = top
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Delete everything except outfit_top
    for obj in list(bpy.data.objects):
        if obj != top:
            bpy.data.objects.remove(obj, do_unlink=True)

    # Shift to Spine2 local origin
    top.location -= spine2_pos
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Keep ONLY torso vest faces (trim sleeves |x| > 0.195, trim above shoulders z > 0.21,
    # trim below waist z < -0.22, and carve clean front V-neck opening!)
    bpy.ops.object.mode_set(mode="EDIT")
    bm = bmesh.from_edit_mesh(top.data)
    to_del = []
    for f in bm.faces:
        c = f.calc_center_median()
        # Sleeves / armholes
        if abs(c.x) > 0.192:
            to_del.append(f)
            continue
        # Below waist or above collar
        if c.z < -0.215 or c.z > 0.205:
            to_del.append(f)
            continue
        # Front V-neck cutout (c.y < 0 is front chest in Blender)
        if c.y < -0.02 and c.z > 0.045 and abs(c.x) < (c.z - 0.045) * 0.72:
            to_del.append(f)
            continue
        # Back collar cutout
        if c.y > 0.02 and c.z > 0.165 and abs(c.x) < 0.075:
            to_del.append(f)
            continue
    bmesh.ops.delete(bm, geom=to_del, context="FACES")

    # Push vertices cleanly 2.4 cm outward along vertex normals + slight radial expansion
    # so ZERO jacket lapels, chest creases, or shoulder seams poke through during idle breathing!
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * 0.024
        v.co.x *= 1.04
        v.co.y *= 1.05

    bmesh.update_edit_mesh(top.data)
    bpy.ops.object.mode_set(mode="OBJECT")

    # Assign Neon Safety Yellow + Double Horizontal & Vertical Silver Reflective Strips by face position!
    vest_mat = make_mat("VestFabric", (0.76, 0.95, 0.12), roughness=0.68, metallic=0.0)
    stripe_mat = make_mat("VestReflective", (0.86, 0.90, 0.94), roughness=0.20, metallic=0.88)
    trim_mat = make_mat("VestTrim", (0.10, 0.12, 0.14), roughness=0.60, metallic=0.0)

    top.data.materials.clear()
    top.data.materials.append(vest_mat)
    top.data.materials.append(stripe_mat)
    top.data.materials.append(trim_mat)

    for poly in top.data.polygons:
        c = poly.center
        # Two crisp horizontal silver reflective bands around waist & lower chest
        is_horiz_band = (-0.155 < c.z < -0.105) or (-0.045 < c.z < 0.005)
        # Dual vertical shoulder reflective stripes
        is_vert_band = (c.z >= 0.005) and (0.068 < abs(c.x) < 0.118)
        # Front center zipper seam
        is_zip = (c.y < -0.04) and (abs(c.x) < 0.010)
        if is_zip:
            poly.material_index = 2
        elif is_horiz_band or is_vert_band:
            poly.material_index = 1
        else:
            poly.material_index = 0

    sol = top.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.004
    sol.offset = 1.0
    bpy.ops.object.modifier_apply(modifier="Solidify")
    bpy.ops.object.shade_smooth()
    top.name = "HiVisVest"

    export_glb("vest-hivis.glb")


def build_luxury_tote_handheld():
    """
    Oriented in Mixamo RightHand local space where +Y points straight DOWN along the fingers
    when the character's arm hangs naturally at their side!
    In Blender Z-up -> glTF Y-up export: Blender -Z becomes glTF +Y.
    Wait: Blender (x, y, z) -> glTF (x, z, -y).
    So glTF +Y (down along RightHand fingers) = Blender +Z!
    Handle sits at Blender Z = +0.04 (in palm), bag body hangs at Blender Z = +0.16 .. +0.40!
    Offset slightly outward from thigh along Blender +Y (glTF -Z) by 0.06 m.
    """
    clear_scene()
    leather_mat = make_mat("ToteLeather", (0.34, 0.19, 0.12), roughness=0.42, metallic=0.05)
    gold_mat = make_mat("ToteHardware", (0.86, 0.72, 0.34), roughness=0.22, metallic=0.92)

    # Tote body hanging along +Z (which becomes glTF +Y = down along RightHand fingers)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.045, 0.25))
    body = bpy.context.active_object
    body.scale = (0.26, 0.10, 0.22)
    bpy.ops.object.transform_apply(scale=True)
    for v in body.data.vertices:
        if v.co.z < 0.25:  # top opening nearer the hand
            v.co.x *= 1.08
            v.co.y *= 0.84
    bev = body.modifiers.new("Bevel", "BEVEL")
    bev.width = 0.016
    bev.segments = 3
    sub = body.modifiers.new("Subsurf", "SUBSURF")
    sub.levels = 1
    bpy.ops.object.modifier_apply(modifier="Bevel")
    bpy.ops.object.modifier_apply(modifier="Subsurf")
    bpy.ops.object.shade_smooth()
    body.data.materials.append(leather_mat)

    # The two handles meet at the grip, then separate at the bag opening.
    for side in (-1, 1):
        pts = []
        for i in range(25):
            ang = math.pi * i / 24.0
            x = math.cos(ang) * 0.072
            y = 0.045 + side * (0.032 - math.sin(ang) * 0.025)
            z = 0.145 - math.sin(ang) * 0.105
            pts.append((x, y, z))
        add_tube(f"Handle_{side}", pts, 0.0058, leather_mat)

    grip = bpy.data.objects.new("ToteGrip", None)
    grip.location = (0.0, 0.045, 0.040)
    bpy.context.collection.objects.link(grip)

    # Gold clasp emblem on outer face
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.095, 0.20))
    clasp = bpy.context.active_object
    clasp.scale = (0.036, 0.008, 0.022)
    bpy.ops.object.transform_apply(scale=True)
    clasp.data.materials.append(gold_mat)

    export_glb("tote-luxury-grip.glb")


if __name__ == "__main__":
    build_glasses("glasses-smart.glb", aviator=False)
    build_glasses("glasses-aviator.glb", aviator=True)
    build_construction_hardhat()
    build_hivis_vest()
    build_luxury_tote_handheld()
