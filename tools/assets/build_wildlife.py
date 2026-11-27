"""Bake rigged/textured CC0 wildlife GLBs (Koi, Crab, Monkey, Snake) in Blender."""

import math
from pathlib import Path
import bpy

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "client/public/models/world/animals"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def linear(channel):
    return channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4


def hex_rgba(hex_str):
    srgb = [int(hex_str[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return (*map(linear, srgb), 1.0)


def make_mat(name, hex_str, roughness=0.55, metallic=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = hex_rgba(hex_str)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return mat


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block in list(bpy.data.meshes):
        bpy.data.meshes.remove(block)
    for block in list(bpy.data.materials):
        bpy.data.materials.remove(block)
    for block in list(bpy.data.armatures):
        bpy.data.armatures.remove(block)
    for block in list(bpy.data.actions):
        bpy.data.actions.remove(block)


def add_part(name, kind, loc, scale, rot=(0.0, 0.0, 0.0), mat=None, subdiv=1):
    if kind == "sphere":
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.5, location=loc, rotation=rot)
    elif kind == "cylinder":
        bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.5, depth=1.0, location=loc, rotation=rot)
    elif kind == "cone":
        bpy.ops.mesh.primitive_cone_add(vertices=14, radius1=0.5, radius2=0.08, depth=1.0, location=loc, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if subdiv > 0 and kind == "cube":
        mod = obj.modifiers.new("Subdiv", "SUBSURF")
        mod.levels = subdiv
        bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.object.shade_smooth()
    if mat:
        obj.data.materials.append(mat)
    return obj


def export_glb(filename):
    path = OUT_DIR / filename
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        export_animations=True,
        export_yup=True,
    )
    print(f"WILDLIFE {filename} bytes={path.stat().st_size}")
    clear_scene()


def build_koi():
    clear_scene()
    mat_orange = make_mat("KoiOrange", "e85b26", roughness=0.28)
    mat_white = make_mat("KoiWhite", "f6f1e6", roughness=0.30)
    mat_fin = make_mat("KoiFin", "f59d56", roughness=0.35)
    mat_eye = make_mat("KoiEye", "16181c", roughness=0.15)

    # Streamlined fish body along +Y (which exports to +Z in Three.js)
    add_part("BodyFront", "sphere", (0, -0.06, 0.12), (0.20, 0.42, 0.24), mat=mat_orange)
    add_part("BodyBackPatch", "sphere", (0.01, 0.04, 0.16), (0.17, 0.28, 0.18), mat=mat_white)
    add_part("BodyMid", "sphere", (0, 0.14, 0.12), (0.15, 0.34, 0.20), mat=mat_white)
    add_part("BodyTail", "sphere", (0, 0.30, 0.12), (0.09, 0.26, 0.14), mat=mat_orange)
    add_part("DorsalFin", "cube", (0, 0.04, 0.25), (0.02, 0.26, 0.12), rot=(-0.25, 0, 0), mat=mat_fin, subdiv=1)
    add_part("TailUpper", "cube", (0, 0.46, 0.17), (0.018, 0.22, 0.14), rot=(0.45, 0, 0), mat=mat_fin, subdiv=1)
    add_part("TailLower", "cube", (0, 0.46, 0.07), (0.018, 0.20, 0.12), rot=(-0.45, 0, 0), mat=mat_fin, subdiv=1)
    for side in (-1, 1):
        add_part(f"Pectoral_{side}", "cube", (side * 0.11, -0.06, 0.07), (0.14, 0.10, 0.02), rot=(0.1, side * 0.3, side * 0.4), mat=mat_fin, subdiv=1)
        add_part(f"Eye_{side}", "sphere", (side * 0.085, -0.20, 0.145), (0.035, 0.035, 0.035), mat=mat_eye)

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.join()
    mesh_obj = bpy.context.object
    mesh_obj.name = "KoiMesh"
    mesh_obj.data.validate(verbose=False)

    # Armature for swimming wiggle
    bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
    arm_obj = bpy.context.object
    arm_obj.name = "KoiRig"
    arm = arm_obj.data
    b0 = arm.edit_bones[0]
    b0.name = "Head"
    b0.head = (0, -0.28, 0.12)
    b0.tail = (0, 0.02, 0.12)
    b1 = arm.edit_bones.new("Mid")
    b1.head = b0.tail
    b1.tail = (0, 0.25, 0.12)
    b1.parent = b0
    b2 = arm.edit_bones.new("Tail")
    b2.head = b1.tail
    b2.tail = (0, 0.54, 0.12)
    b2.parent = b1
    bpy.ops.object.mode_set(mode="OBJECT")

    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    scene = bpy.context.scene
    scene.frame_start = 1
    scene.frame_end = 25
    pb_head = arm_obj.pose.bones["Head"]
    pb_mid = arm_obj.pose.bones["Mid"]
    pb_tail = arm_obj.pose.bones["Tail"]
    for pb in (pb_head, pb_mid, pb_tail):
        pb.rotation_mode = "XYZ"

    frames = [
        (1, 0.08, -0.22, -0.38),
        (7, -0.08, 0.22, 0.38),
        (13, 0.08, -0.22, -0.38),
        (19, -0.08, 0.22, 0.38),
        (25, 0.08, -0.22, -0.38),
    ]
    for f, r0, r1, r2 in frames:
        scene.frame_set(f)
        pb_head.rotation_euler = (0, 0, r0)
        pb_mid.rotation_euler = (0, 0, r1)
        pb_tail.rotation_euler = (0, 0, r2)
        pb_head.keyframe_insert(data_path="rotation_euler", frame=f)
        pb_mid.keyframe_insert(data_path="rotation_euler", frame=f)
        pb_tail.keyframe_insert(data_path="rotation_euler", frame=f)

    if arm_obj.animation_data and arm_obj.animation_data.action:
        arm_obj.animation_data.action.name = "Swim"
    bpy.ops.object.mode_set(mode="OBJECT")
    export_glb("Koi.glb")


def build_crab():
    clear_scene()
    mat_shell = make_mat("CrabShell", "b84a27", roughness=0.45)
    mat_claw = make_mat("CrabClaw", "d96032", roughness=0.40)
    mat_eye = make_mat("CrabEye", "15171a", roughness=0.15)

    add_part("Carapace", "sphere", (0, 0, 0.10), (0.34, 0.24, 0.13), mat=mat_shell)
    for side in (-1, 1):
        add_part(f"EyeStalk_{side}", "cylinder", (side * 0.07, -0.11, 0.15), (0.02, 0.02, 0.06), mat=mat_shell)
        add_part(f"Eye_{side}", "sphere", (side * 0.07, -0.12, 0.185), (0.032, 0.032, 0.032), mat=mat_eye)
        add_part(f"Arm_{side}", "cylinder", (side * 0.18, -0.11, 0.09), (0.045, 0.045, 0.16), rot=(0.5, side * 0.7, 0), mat=mat_claw)
        add_part(f"Claw_{side}", "sphere", (side * 0.23, -0.20, 0.09), (0.09, 0.14, 0.07), rot=(0, 0, side * 0.35), mat=mat_claw)
        for leg in range(4):
            y_off = -0.05 + leg * 0.045
            add_part(f"LegU_{side}_{leg}", "cylinder", (side * 0.19, y_off, 0.08), (0.026, 0.026, 0.14), rot=(0, side * 1.05, 0), mat=mat_shell)
            add_part(f"LegL_{side}_{leg}", "cylinder", (side * 0.26, y_off, 0.04), (0.020, 0.020, 0.10), rot=(0, side * 0.35, 0), mat=mat_shell)

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.join()
    mesh_obj = bpy.context.object
    mesh_obj.name = "CrabMesh"
    mesh_obj.data.validate(verbose=False)

    bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
    arm_obj = bpy.context.object
    arm_obj.name = "CrabRig"
    arm = arm_obj.data
    b0 = arm.edit_bones[0]
    b0.name = "Body"
    b0.head = (0, 0, 0.02)
    b0.tail = (0, 0, 0.18)
    bpy.ops.object.mode_set(mode="OBJECT")

    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    scene = bpy.context.scene
    scene.frame_start = 1
    scene.frame_end = 21
    pb = arm_obj.pose.bones["Body"]
    pb.rotation_mode = "XYZ"
    for f, rx, ry, z_shift in [(1, 0.06, -0.08, 0.0), (6, -0.05, 0.08, 0.015), (11, 0.06, 0.08, 0.0), (16, -0.05, -0.08, 0.015), (21, 0.06, -0.08, 0.0)]:
        scene.frame_set(f)
        pb.rotation_euler = (rx, ry, 0)
        pb.location = (0, 0, z_shift)
        pb.keyframe_insert(data_path="rotation_euler", frame=f)
        pb.keyframe_insert(data_path="location", frame=f)

    if arm_obj.animation_data and arm_obj.animation_data.action:
        arm_obj.animation_data.action.name = "Walk"
    bpy.ops.object.mode_set(mode="OBJECT")
    export_glb("Crab.glb")


def build_monkey():
    clear_scene()
    mat_fur = make_mat("MonkeyFur", "7d5436", roughness=0.78)
    mat_face = make_mat("MonkeyFace", "cfa37e", roughness=0.65)
    mat_eye = make_mat("MonkeyEye", "181512", roughness=0.18)

    # Macaque posture
    add_part("Torso", "sphere", (0, 0.0, 0.34), (0.22, 0.32, 0.24), rot=(0.35, 0, 0), mat=mat_fur)
    add_part("Pelvis", "sphere", (0, 0.14, 0.28), (0.19, 0.18, 0.18), mat=mat_fur)
    add_part("Head", "sphere", (0, -0.18, 0.48), (0.18, 0.20, 0.19), mat=mat_fur)
    add_part("Muzzle", "sphere", (0, -0.26, 0.45), (0.12, 0.10, 0.11), mat=mat_face)
    for side in (-1, 1):
        add_part(f"Ear_{side}", "sphere", (side * 0.10, -0.16, 0.49), (0.04, 0.03, 0.06), mat=mat_face)
        add_part(f"Eye_{side}", "sphere", (side * 0.042, -0.27, 0.49), (0.025, 0.025, 0.025), mat=mat_eye)
        # Front limbs
        add_part(f"UpperArm_{side}", "cylinder", (side * 0.10, -0.12, 0.24), (0.055, 0.055, 0.22), rot=(0.15, 0, 0), mat=mat_fur)
        add_part(f"ForeArm_{side}", "cylinder", (side * 0.10, -0.14, 0.09), (0.046, 0.046, 0.18), mat=mat_fur)
        add_part(f"Hand_{side}", "sphere", (side * 0.10, -0.16, 0.02), (0.055, 0.075, 0.035), mat=mat_face)
        # Hind limbs
        add_part(f"Thigh_{side}", "cylinder", (side * 0.095, 0.14, 0.21), (0.068, 0.068, 0.22), rot=(-0.2, 0, 0), mat=mat_fur)
        add_part(f"Calf_{side}", "cylinder", (side * 0.095, 0.16, 0.08), (0.052, 0.052, 0.16), mat=mat_fur)
        add_part(f"Foot_{side}", "sphere", (side * 0.095, 0.14, 0.02), (0.058, 0.09, 0.035), mat=mat_face)
    add_part("Tail1", "cylinder", (0, 0.26, 0.36), (0.038, 0.038, 0.24), rot=(-0.75, 0, 0), mat=mat_fur)
    add_part("Tail2", "cylinder", (0, 0.37, 0.48), (0.032, 0.032, 0.22), rot=(-0.25, 0, 0), mat=mat_fur)

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.join()
    mesh_obj = bpy.context.object
    mesh_obj.name = "MonkeyMesh"
    mesh_obj.data.validate(verbose=False)

    bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
    arm_obj = bpy.context.object
    arm_obj.name = "MonkeyRig"
    arm = arm_obj.data
    b_root = arm.edit_bones[0]
    b_root.name = "Spine"
    b_root.head = (0, 0.14, 0.28)
    b_root.tail = (0, -0.12, 0.40)
    b_head = arm.edit_bones.new("Head")
    b_head.head = b_root.tail
    b_head.tail = (0, -0.26, 0.54)
    b_head.parent = b_root
    b_tail = arm.edit_bones.new("Tail")
    b_tail.head = (0, 0.20, 0.30)
    b_tail.tail = (0, 0.42, 0.55)
    b_tail.parent = b_root
    b_fl = arm.edit_bones.new("FrontL")
    b_fl.head = (-0.10, -0.12, 0.30)
    b_fl.tail = (-0.10, -0.15, 0.01)
    b_fl.parent = b_root
    b_fr = arm.edit_bones.new("FrontR")
    b_fr.head = (0.10, -0.12, 0.30)
    b_fr.tail = (0.10, -0.15, 0.01)
    b_fr.parent = b_root
    b_bl = arm.edit_bones.new("BackL")
    b_bl.head = (-0.095, 0.14, 0.28)
    b_bl.tail = (-0.095, 0.15, 0.01)
    b_bl.parent = b_root
    b_br = arm.edit_bones.new("BackR")
    b_br.head = (0.095, 0.14, 0.28)
    b_br.tail = (0.095, 0.15, 0.01)
    b_br.parent = b_root
    bpy.ops.object.mode_set(mode="OBJECT")

    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    scene = bpy.context.scene
    scene.frame_start = 1
    scene.frame_end = 25
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"

    for f, swing, bob in [(1, 0.42, 0.0), (7, 0.0, 0.025), (13, -0.42, 0.0), (19, 0.0, 0.025), (25, 0.42, 0.0)]:
        scene.frame_set(f)
        arm_obj.pose.bones["Spine"].location = (0, 0, bob)
        arm_obj.pose.bones["FrontL"].rotation_euler = (swing, 0, 0)
        arm_obj.pose.bones["FrontR"].rotation_euler = (-swing, 0, 0)
        arm_obj.pose.bones["BackL"].rotation_euler = (-swing, 0, 0)
        arm_obj.pose.bones["BackR"].rotation_euler = (swing, 0, 0)
        arm_obj.pose.bones["Tail"].rotation_euler = (bob * 3, 0, swing * 0.4)
        arm_obj.pose.bones["Head"].rotation_euler = (bob * 2, 0, -swing * 0.2)
        for name in ("Spine", "FrontL", "FrontR", "BackL", "BackR", "Tail", "Head"):
            arm_obj.pose.bones[name].keyframe_insert(data_path="rotation_euler", frame=f)
        arm_obj.pose.bones["Spine"].keyframe_insert(data_path="location", frame=f)

    if arm_obj.animation_data and arm_obj.animation_data.action:
        arm_obj.animation_data.action.name = "Walk"
    bpy.ops.object.mode_set(mode="OBJECT")
    export_glb("Monkey.glb")


def build_snake():
    clear_scene()
    mat_green = make_mat("SnakeGreen", "3b6e38", roughness=0.42)
    mat_belly = make_mat("SnakeBelly", "9cb36b", roughness=0.50)
    mat_eye = make_mat("SnakeEye", "161616", roughness=0.15)

    add_part("Head", "sphere", (0, -0.42, 0.045), (0.075, 0.12, 0.055), mat=mat_green)
    for side in (-1, 1):
        add_part(f"Eye_{side}", "sphere", (side * 0.028, -0.44, 0.058), (0.016, 0.016, 0.016), mat=mat_eye)
    for seg in range(7):
        y = -0.30 + seg * 0.13
        r = 0.058 * (1.0 - seg * 0.09)
        add_part(f"Seg_{seg}", "sphere", (0, y, r * 0.65), (r, 0.16, r * 0.85), mat=mat_green if seg % 2 == 0 else mat_belly)

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.join()
    mesh_obj = bpy.context.object
    mesh_obj.name = "SnakeMesh"
    mesh_obj.data.validate(verbose=False)

    bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
    arm_obj = bpy.context.object
    arm_obj.name = "SnakeRig"
    arm = arm_obj.data
    b0 = arm.edit_bones[0]
    b0.name = "S0"
    b0.head = (0, -0.46, 0.04)
    b0.tail = (0, -0.22, 0.04)
    prev = b0
    for idx, y_end in enumerate([0.02, 0.26, 0.54], start=1):
        b = arm.edit_bones.new(f"S{idx}")
        b.head = prev.tail
        b.tail = (0, y_end, 0.03)
        b.parent = prev
        prev = b
    bpy.ops.object.mode_set(mode="OBJECT")

    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    scene = bpy.context.scene
    scene.frame_start = 1
    scene.frame_end = 25
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"

    for f, phase in [(1, 0.0), (7, math.pi / 2), (13, math.pi), (19, 1.5 * math.pi), (25, 2.0 * math.pi)]:
        scene.frame_set(f)
        for i in range(4):
            pb = arm_obj.pose.bones[f"S{i}"]
            pb.rotation_euler = (0, 0, math.sin(phase - i * 1.1) * 0.34)
            pb.keyframe_insert(data_path="rotation_euler", frame=f)

    if arm_obj.animation_data and arm_obj.animation_data.action:
        arm_obj.animation_data.action.name = "Walk"
    bpy.ops.object.mode_set(mode="OBJECT")
    export_glb("Snake.glb")


build_koi()
build_crab()
build_monkey()
build_snake()
