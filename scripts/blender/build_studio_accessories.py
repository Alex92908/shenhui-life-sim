import math
import os
import bpy
from mathutils import Vector

OUT_DIR = "/Users/alexmbp/PycharmProjects/shenhui-life-sim/client/public/models/accessories"
CHAR_DIR = "/Users/alexmbp/PycharmProjects/shenhui-life-sim/client/public/models/characters"
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def find_head_world_pos():
    for obj in bpy.data.objects:
        if obj.type == "ARMATURE":
            bpy.context.view_layer.update()
            for name in ("mixamorig:Head", "Head", "head"):
                pb = obj.pose.bones.get(name)
                if pb is not None:
                    return obj.matrix_world @ pb.head
    return Vector((0.0, 0.0, 1.56))


def make_pbr_mat(name, base_color, roughness=0.4, metallic=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND"
    return mat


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


def extract_glasses(out_name, aviator=False):
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=os.path.join(CHAR_DIR, "hero-asian-male.glb"))
    bpy.context.view_layer.update()
    head_pos = find_head_world_pos()

    kept = []
    for obj in list(bpy.data.objects):
        if obj.type == "MESH" and "glasses" in obj.name.lower():
            for mod in list(obj.modifiers):
                if mod.type == "ARMATURE":
                    obj.modifiers.remove(mod)
            bpy.ops.object.select_all(action="DESELECT")
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
            kept.append(obj)

    for obj in list(bpy.data.objects):
        if obj not in kept:
            bpy.data.objects.remove(obj, do_unlink=True)

    frame_mat = make_pbr_mat(
        "GlassesFrame",
        (0.18, 0.20, 0.24) if aviator else (0.06, 0.07, 0.09),
        roughness=0.22 if aviator else 0.32,
        metallic=0.88 if aviator else 0.45,
    )
    lens_mat = make_pbr_mat(
        "GlassesLens",
        (0.03, 0.05, 0.06) if aviator else (0.55, 0.80, 0.98),
        roughness=0.06,
        metallic=0.25 if aviator else 0.1,
        alpha=0.88 if aviator else 0.24,
    )

    for obj in kept:
        obj.location -= head_pos
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        obj.data.materials.clear()
        # avaturn_glasses_1 is the lenses (50 verts), avaturn_glasses_0 is the frame (1039 verts)
        if len(obj.data.vertices) < 200:
            obj.data.materials.append(lens_mat)
        else:
            obj.data.materials.append(frame_mat)

    export_glb(out_name)


def build_headphones():
    clear_scene()
    band_mat = make_pbr_mat("HeadphoneBand", (0.08, 0.09, 0.11), roughness=0.45, metallic=0.15)
    metal_mat = make_pbr_mat("HeadphoneMetal", (0.72, 0.75, 0.80), roughness=0.22, metallic=0.92)
    cushion_mat = make_pbr_mat("HeadphoneCushion", (0.05, 0.05, 0.06), roughness=0.62, metallic=0.0)

    # Headband arch (over top of skull, Z from +0.065 to +0.205, X from -0.092 to +0.092)
    curve_data = bpy.data.curves.new("HeadbandCurve", type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.bevel_depth = 0.011
    curve_data.bevel_resolution = 6
    spline = curve_data.splines.new("POLY")
    pts = 21
    spline.points.add(pts - 1)
    for i in range(pts):
        t = i / (pts - 1)
        ang = math.pi * t  # 0 (right) -> pi (left)
        x = math.cos(ang) * 0.096
        z = 0.072 + math.sin(ang) * 0.132
        y = 0.008  # slightly behind head center in Blender (+Y is back, -Y is front)
        spline.points[i].co = (x, y, z, 1.0)
    band_obj = bpy.data.objects.new("Headband", curve_data)
    bpy.context.collection.objects.link(band_obj)
    bpy.context.view_layer.objects.active = band_obj
    band_obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    band_obj.data.materials.append(band_mat)

    # Left & Right earcups + cushions + metallic accent rings
    for side in (-1, 1):
        # Outer cup shell
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=14, radius=1.0, location=(side * 0.096, 0.008, 0.062))
        cup = bpy.context.active_object
        cup.scale = (0.022, 0.040, 0.048)
        bpy.ops.object.shade_smooth()
        cup.data.materials.append(band_mat)

        # Metallic trim plate
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.032, depth=0.006, location=(side * 0.114, 0.008, 0.062), rotation=(0, math.pi / 2, 0))
        trim = bpy.context.active_object
        trim.scale = (1.0, 0.85, 1.05)
        bpy.ops.object.shade_smooth()
        trim.data.materials.append(metal_mat)

        # Soft leather ear cushion torus
        bpy.ops.mesh.primitive_torus_add(
            major_segments=24, minor_segments=12,
            major_radius=0.034, minor_radius=0.012,
            location=(side * 0.084, 0.008, 0.062),
            rotation=(0, math.pi / 2, 0),
        )
        pad = bpy.context.active_object
        pad.scale = (1.0, 0.88, 1.12)
        bpy.ops.object.shade_smooth()
        pad.data.materials.append(cushion_mat)

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    export_glb("headphones-overear.glb")


def build_luxury_tote():
    clear_scene()
    leather_mat = make_pbr_mat("ToteLeather", (0.36, 0.22, 0.14), roughness=0.42, metallic=0.05)
    gold_mat = make_pbr_mat("ToteHardware", (0.86, 0.72, 0.34), roughness=0.22, metallic=0.92)

    # Tapered soft leather tote body (centered at handle grip = (0,0,0), bag hangs below Z = -0.08 .. -0.34)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, -0.22))
    body = bpy.context.active_object
    body.scale = (0.11, 0.28, 0.24)
    bpy.ops.object.transform_apply(scale=True)
    # Taper top slightly narrower & add bevel + subsurf for smooth luxury leather look
    for v in body.data.vertices:
        if v.co.z > -0.22:
            v.co.x *= 0.82
            v.co.y *= 1.08
    mod_bev = body.modifiers.new("Bevel", "BEVEL")
    mod_bev.width = 0.018
    mod_bev.segments = 3
    mod_sub = body.modifiers.new("Subsurf", "SUBSURF")
    mod_sub.levels = 1
    bpy.ops.object.modifier_apply(modifier="Bevel")
    bpy.ops.object.modifier_apply(modifier="Subsurf")
    bpy.ops.object.shade_smooth()
    body.data.materials.append(leather_mat)

    # Dual arched leather handles
    for sx in (-0.036, 0.036):
        cd = bpy.data.curves.new("HandleCurve", type="CURVE")
        cd.dimensions = "3D"
        cd.bevel_depth = 0.007
        cd.bevel_resolution = 5
        sp = cd.splines.new("POLY")
        pts = 15
        sp.points.add(pts - 1)
        for i in range(pts):
            t = i / (pts - 1)
            ang = math.pi * t
            y = math.cos(ang) * 0.075
            z = -0.105 + math.sin(ang) * 0.108
            sp.points[i].co = (sx, y, z, 1.0)
        h_obj = bpy.data.objects.new("Handle", cd)
        bpy.context.collection.objects.link(h_obj)
        bpy.context.view_layer.objects.active = h_obj
        h_obj.select_set(True)
        bpy.ops.object.convert(target="MESH")
        h_obj.data.materials.append(leather_mat)

    # Gold clasp emblem on outer face
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.052, 0.0, -0.155))
    clasp = bpy.context.active_object
    clasp.scale = (0.008, 0.036, 0.022)
    bpy.ops.object.transform_apply(scale=True)
    clasp.data.materials.append(gold_mat)

    export_glb("tote-luxury.glb")


extract_glasses("glasses-smart.glb", aviator=False)
extract_glasses("glasses-aviator.glb", aviator=True)
build_headphones()
build_luxury_tote()
