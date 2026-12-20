"""Convert Sketchfab photorealistic East Asian characters into native Mixamo-axis GLBs.

1. Lixizhi (Avaturn photorealistic Chinese male, hoodie + jacket): clean stray Icosphere,
   normalize to 1.77 m grounded at Z=0, add mixamorig: prefix, export Draco GLB.
2. Lady in Coat (CC4 East Asian woman, beige trench coat + jeans) &
   Women in Jeans (CC4 East Asian woman, turtleneck sweater + jeans):
   - Strip baked idle animation, rotate -90° Z to face -Y (glTF +Z)
   - Normalize to real height grounded at Z=0
   - Remap all CC_Base_* vertex groups to mixamorig:*
   - Bind to A-pose Mixamo armature at exact CC4 joints
   - Smoothly raise LeftArm / RightArm +30° into horizontal T-pose, bake mesh + rest pose,
     re-align bone rolls to match remy.glb 100%, and export Draco GLB!

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python \
    scripts/blender/convert_asian_characters.py
"""

import math
import os
import re
import bpy
from mathutils import Euler, Matrix, Vector

LIXIZHI_GLB = "/Users/alexmbp/.gemini/antigravity/brain/3a03c658-ff80-4e71-b23e-b6f623e9855e/scratch/sketchfab_asian/lixizhi/source/lixizhi.glb"
LADY_COAT_GLB = "/Users/alexmbp/.gemini/antigravity/brain/3a03c658-ff80-4e71-b23e-b6f623e9855e/browser_sandbox/downloads/lady_in_coat.glb"
WOMEN_JEANS_GLB = "/Users/alexmbp/.gemini/antigravity/brain/3a03c658-ff80-4e71-b23e-b6f623e9855e/browser_sandbox/downloads/women_in_jeans.glb"

OUT_DIR = "client/public/models/characters"
PREVIEW_DIR = "/Users/alexmbp/.gemini/antigravity/brain/3a03c658-ff80-4e71-b23e-b6f623e9855e/scratch/sketchfab_asian/previews"


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def downscale_packed_images(max_size=1024):
    for img in bpy.data.images:
        if img.size[0] > max_size or img.size[1] > max_size:
            img.scale(min(img.size[0], max_size), min(img.size[1], max_size))


def convert_lixizhi(out_glb):
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=LIXIZHI_GLB)

    # Remove stray unrigged Icosphere
    for o in list(bpy.data.objects):
        if o.type == 'MESH' and "icosphere" in o.name.lower():
            bpy.data.objects.remove(o, do_unlink=True)

    arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']

    # Measure height
    zs = [(o.matrix_world @ v.co).z for o in meshes for v in o.data.vertices]
    min_z, max_z = min(zs), max(zs)
    cur_h = max_z - min_z
    scale_f = 1.77 / cur_h
    print(f"[lixizhi] raw z=[{min_z:.3f}, {max_z:.3f}] h={cur_h:.3f}m -> scale={scale_f:.4f}")

    # Scale & ground armature cleanly (all meshes are parented to arm)
    arm.scale = (arm.scale.x * scale_f, arm.scale.y * scale_f, arm.scale.z * scale_f)
    arm.location.z -= min_z * scale_f
    bpy.context.view_layer.update()

    # Apply armature transform so scale is (1,1,1) and feet sit at Z=0
    bpy.ops.object.select_all(action='DESELECT')
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Rename bones + vertex groups to mixamorig:* prefix (matching remy.glb & anims/*.glb)
    for b in arm.data.bones:
        if not b.name.startswith("mixamorig:"):
            old = b.name
            new = f"mixamorig:{old}"
            b.name = new
            for m in meshes:
                vg = m.vertex_groups.get(old)
                if vg:
                    vg.name = new

    # Cap textures at 1024px for snappy WebGL loading while keeping crisp face detail
    downscale_packed_images(1024)

    os.makedirs(os.path.dirname(out_glb), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format='GLB',
        export_yup=True,
        export_skins=True,
        export_all_influences=False,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_image_format='JPEG',
        export_image_quality=88,
        export_materials='EXPORT',
    )
    sz = os.path.getsize(out_glb) / (1024 * 1024)
    print(f"[lixizhi] Exported {out_glb} ({sz:.2f} MB)")


def cc4_bone_to_mixamo(name):
    """Map CC4 Sketchfab bone name (with optional numeric suffix _012) to mixamorig:*."""
    base = re.sub(r"_\d+$", "", name)
    if base in ("_rootJoint", "CC_Base_BoneRoot", "CC_Base_Hip", "CC_Base_Pelvis"):
        return "mixamorig:Hips"
    if base == "CC_Base_Waist":
        return "mixamorig:Spine"
    if base == "CC_Base_Spine01":
        return "mixamorig:Spine1"
    if base in ("CC_Base_Spine02", "CC_Base_L_RibsTwist", "CC_Base_R_RibsTwist", "CC_Base_L_Breast", "CC_Base_R_Breast"):
        return "mixamorig:Spine2"
    if base in ("CC_Base_NeckTwist01", "CC_Base_NeckTwist02"):
        return "mixamorig:Neck"
    if any(k in base for k in ("Head", "FacialBone", "Jaw", "Tongue", "Teeth", "Eye", "Hair", "Glasses")):
        return "mixamorig:Head"

    for cc_s, mx_s in [("L", "Left"), ("R", "Right")]:
        p = f"CC_Base_{cc_s}_"
        if not base.startswith(p):
            continue
        rest = base[len(p):]
        if rest == "Clavicle":
            return f"mixamorig:{mx_s}Shoulder"
        if rest.startswith("Upperarm"):
            return f"mixamorig:{mx_s}Arm"
        if rest.startswith("Forearm") or rest.startswith("Elbow"):
            return f"mixamorig:{mx_s}ForeArm"
        if rest == "Hand":
            return f"mixamorig:{mx_s}Hand"
        if rest.startswith("Thigh"):
            return f"mixamorig:{mx_s}UpLeg"
        if rest.startswith("Calf") or rest.startswith("Knee"):
            return f"mixamorig:{mx_s}Leg"
        if rest == "Foot":
            return f"mixamorig:{mx_s}Foot"
        if "Toe" in rest:
            return f"mixamorig:{mx_s}ToeBase"
        for f_cc, f_mx in [("Thumb", "Thumb"), ("Index", "Index"), ("Mid", "Middle"), ("Ring", "Ring"), ("Pinky", "Pinky")]:
            m = re.match(rf"^{f_cc}(\d)$", rest)
            if m:
                return f"mixamorig:{mx_s}Hand{f_mx}{m.group(1)}"
    return None


def remap_mesh_vgroups(mesh_obj):
    accum = {}
    for vg in mesh_obj.vertex_groups:
        target = cc4_bone_to_mixamo(vg.name)
        if not target:
            continue
        dst = accum.setdefault(target, {})
        idx = vg.index
        for v in mesh_obj.data.vertices:
            for g in v.groups:
                if g.group == idx and g.weight > 1e-6:
                    dst[v.index] = dst.get(v.index, 0.0) + g.weight
    mesh_obj.vertex_groups.clear()
    for target, weights in accum.items():
        nvg = mesh_obj.vertex_groups.new(name=target)
        for vi, w in weights.items():
            nvg.add([vi], min(w, 1.0), 'REPLACE')
    for v in mesh_obj.data.vertices:
        total = sum(g.weight for g in v.groups)
        if total > 1e-6:
            for g in v.groups:
                g.weight /= total


def convert_cc4_character(in_glb, out_glb, label, target_height=1.68, tex_size=1024):
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=in_glb)

    # Clear all animations so we work on the clean bind A-pose
    for o in bpy.data.objects:
        if o.animation_data:
            o.animation_data_clear()
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)

    src_arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    bpy.context.view_layer.update()

    # Determine facing direction from eyes vs head (CC4 Sketchfab exports face +X -> rotate -90° Z to face -Y)
    def find_bone_world(prefix):
        for b in src_arm.data.bones:
            if re.sub(r"_\d+$", "", b.name) == prefix:
                p = src_arm.matrix_world @ b.head_local
                if p.length > 1e-4:
                    return p
        return None

    eye_l = find_bone_world("CC_Base_L_Eye")
    eye_r = find_bone_world("CC_Base_R_Eye")
    head_p = find_bone_world("CC_Base_Head")
    rot_z = 0.0
    if eye_l and eye_r and head_p:
        eye_mid = (eye_l + eye_r) * 0.5
        fwd = Vector((eye_mid.x - head_p.x, eye_mid.y - head_p.y, 0.0))
        if fwd.length > 1e-4:
            fwd.normalize()
            # We want forward = (0, -1, 0)
            cur_ang = math.atan2(fwd.y, fwd.x)
            target_ang = -math.pi / 2.0
            rot_z = target_ang - cur_ang
    rot_mat = Matrix.Rotation(rot_z, 4, 'Z')

    # Measure height after rotation
    all_z = [(rot_mat @ (m.matrix_world @ v.co)).z for m in meshes for v in m.data.vertices]
    min_z, max_z = min(all_z), max(all_z)
    cur_h = max_z - min_z
    scale_f = target_height / cur_h
    z_off = -min_z * scale_f
    xform_global = Matrix.Translation((0.0, 0.0, z_off)) @ Matrix.Scale(scale_f, 4) @ rot_mat
    print(f"[{label}] raw h={cur_h:.3f}m rot_z={math.degrees(rot_z):.1f}° -> scale={scale_f:.4f}")

    def jpos(prefix, fallback=None):
        p = find_bone_world(prefix)
        if p is None:
            return fallback
        return xform_global @ p

    # Extract exact A-pose joint positions in normalized Blender Z-up (-Y forward) space
    p_hip = jpos("CC_Base_Pelvis")
    p_sp = jpos("CC_Base_Waist")
    p_sp1 = jpos("CC_Base_Spine01")
    p_sp2 = jpos("CC_Base_Spine02")
    p_neck = jpos("CC_Base_NeckTwist01")
    p_head = jpos("CC_Base_Head")
    p_head_end = p_head + Vector((0, 0, 0.19))

    # Build A-pose Mixamo armature first
    arm_data = bpy.data.armatures.new("Armature")
    new_arm = bpy.data.objects.new("Armature", arm_data)
    bpy.context.collection.objects.link(new_arm)
    bpy.context.view_layer.objects.active = new_arm
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm_data.edit_bones

    FWD = Vector((0.0, -1.0, 0.0))
    DOWN = Vector((0.0, 0.0, -1.0))
    UP = Vector((0.0, 0.0, 1.0))
    FOOT_Z = Vector((0.0, -0.66, 0.75)).normalized()

    def add_b(name, parent, head, tail, z_axis):
        b = eb.new(name)
        b.head = head
        b.tail = tail if (tail - head).length > 1e-4 else head + Vector((0, 0, 0.05))
        b.align_roll(z_axis)
        if parent:
            b.parent = eb[parent]
            b.use_connect = False
        return b

    add_b("mixamorig:Hips", None, p_hip, p_sp, FWD)
    add_b("mixamorig:Spine", "mixamorig:Hips", p_sp, p_sp1, FWD)
    add_b("mixamorig:Spine1", "mixamorig:Spine", p_sp1, p_sp2, FWD)
    add_b("mixamorig:Spine2", "mixamorig:Spine1", p_sp2, p_neck, FWD)
    add_b("mixamorig:Neck", "mixamorig:Spine2", p_neck, p_head, FWD)
    add_b("mixamorig:Head", "mixamorig:Neck", p_head, p_head_end, FWD)
    add_b("mixamorig:HeadTop_End", "mixamorig:Head", p_head_end, p_head_end + Vector((0, 0, 0.05)), FWD)

    arm_raise_angles = {}
    for cc_s, mx_s, sx in [("L", "Left", 1.0), ("R", "Right", -1.0)]:
        p_sh = jpos(f"CC_Base_{cc_s}_Clavicle")
        p_ua = jpos(f"CC_Base_{cc_s}_UpperarmTwist01")
        p_fa = jpos(f"CC_Base_{cc_s}_ForearmTwist01")
        p_ha = jpos(f"CC_Base_{cc_s}_Hand")
        p_m1 = jpos(f"CC_Base_{cc_s}_Mid1", p_ha + Vector((sx * 0.08, 0, -0.04)))

        # Compute exact downward A-pose angle of upperarm so we raise it cleanly to 0° horizontal T-pose
        v_arm = (p_fa - p_ua).normalized()
        down_angle = math.atan2(-v_arm.z, abs(v_arm.x))  # positive radians if arm slopes down
        arm_raise_angles[mx_s] = down_angle

        add_b(f"mixamorig:{mx_s}Shoulder", "mixamorig:Spine2", p_sh, p_ua, DOWN)
        add_b(f"mixamorig:{mx_s}Arm", f"mixamorig:{mx_s}Shoulder", p_ua, p_fa, DOWN)
        add_b(f"mixamorig:{mx_s}ForeArm", f"mixamorig:{mx_s}Arm", p_fa, p_ha, DOWN)
        add_b(f"mixamorig:{mx_s}Hand", f"mixamorig:{mx_s}ForeArm", p_ha, p_m1, DOWN)

        for f_cc, f_mx in [("Thumb", "Thumb"), ("Index", "Index"), ("Mid", "Middle"), ("Ring", "Ring"), ("Pinky", "Pinky")]:
            f1 = jpos(f"CC_Base_{cc_s}_{f_cc}1")
            f2 = jpos(f"CC_Base_{cc_s}_{f_cc}2")
            f3 = jpos(f"CC_Base_{cc_s}_{f_cc}3")
            if f1 and f2 and f3:
                fe = f3 + (f3 - f2) * 0.75
                zf = FWD if f_cc == "Thumb" else DOWN
                add_b(f"mixamorig:{mx_s}Hand{f_mx}1", f"mixamorig:{mx_s}Hand", f1, f2, zf)
                add_b(f"mixamorig:{mx_s}Hand{f_mx}2", f"mixamorig:{mx_s}Hand{f_mx}1", f2, f3, zf)
                add_b(f"mixamorig:{mx_s}Hand{f_mx}3", f"mixamorig:{mx_s}Hand{f_mx}2", f3, fe, zf)

        p_ul = jpos(f"CC_Base_{cc_s}_ThighTwist01")
        p_ll = jpos(f"CC_Base_{cc_s}_CalfTwist01")
        p_ft = jpos(f"CC_Base_{cc_s}_Foot")
        p_tb = jpos(f"CC_Base_{cc_s}_ToeBase") or jpos(f"CC_Base_{cc_s}_MidToe1") or (p_ft + Vector((0, -0.10, -0.05)))
        p_te = p_tb + Vector((0, -0.05, 0))
        add_b(f"mixamorig:{mx_s}UpLeg", "mixamorig:Hips", p_ul, p_ll, FWD)
        add_b(f"mixamorig:{mx_s}Leg", f"mixamorig:{mx_s}UpLeg", p_ll, p_ft, FWD)
        add_b(f"mixamorig:{mx_s}Foot", f"mixamorig:{mx_s}Leg", p_ft, p_tb, FOOT_Z)
        add_b(f"mixamorig:{mx_s}ToeBase", f"mixamorig:{mx_s}Foot", p_tb, p_te, UP)
        add_b(f"mixamorig:{mx_s}Toe_End", f"mixamorig:{mx_s}ToeBase", p_te, p_te + Vector((0, -0.04, 0)), UP)

    bpy.ops.object.mode_set(mode='OBJECT')

    # Bake mesh transforms into normalized Z-up world space, remap vertex groups, bind to new_arm
    for m in meshes:
        m.modifiers.clear()
        m.parent = None
        m.data.transform(xform_global @ m.matrix_world)
        m.matrix_world = Matrix.Identity(4)
        remap_mesh_vgroups(m)
        m.parent = new_arm
        mod = m.modifiers.new(name="Armature", type='ARMATURE')
        mod.object = new_arm

    # Delete old CC4 armature and leftover empty roots
    for o in list(bpy.data.objects):
        if o != new_arm and o not in meshes:
            bpy.data.objects.remove(o, do_unlink=True)

    # Step 2: Smoothly raise LeftArm & RightArm into horizontal T-pose via Pose Mode!
    bpy.context.view_layer.objects.active = new_arm
    bpy.ops.object.mode_set(mode='POSE')
    for mx_s, sx in [("Left", 1.0), ("Right", -1.0)]:
        ang = arm_raise_angles[mx_s]
        pb = new_arm.pose.bones[f"mixamorig:{mx_s}Arm"]
        # Rotate around world Y (forward/back) to lift arm horizontally to T-pose:
        # LeftArm (+X) lifts toward +Z by rotating -ang around world Y; RightArm (-X) by +ang around world Y.
        pb.rotation_mode = 'XYZ'
        # Local bone X points +Y (back) for LeftArm and -Y (forward) for RightArm when Z=DOWN!
        # Let's compute exact local delta from world rotation around Y axis!
        world_rot = Matrix.Rotation(-sx * ang, 3, 'Y')
        b_mat = new_arm.data.bones[f"mixamorig:{mx_s}Arm"].matrix_local.to_3x3()
        local_delta = b_mat.inverted() @ world_rot @ b_mat
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = local_delta.to_quaternion()
    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.context.view_layer.update()

    # Step 3: Apply the T-pose Armature modifier to all meshes, then bake T-pose as Rest Pose!
    for m in meshes:
        if m.data.shape_keys:
            m.shape_key_clear()
        bpy.ops.object.select_all(action='DESELECT')
        m.select_set(True)
        bpy.context.view_layer.objects.active = m
        bpy.ops.object.modifier_apply(modifier="Armature")

    bpy.ops.object.select_all(action='DESELECT')
    new_arm.select_set(True)
    bpy.context.view_layer.objects.active = new_arm
    bpy.ops.object.mode_set(mode='POSE')
    bpy.ops.pose.armature_apply(selected=False)

    # Re-align arm/hand bone rolls to exact DOWN (0,0,-1) matching remy.glb!
    bpy.ops.object.mode_set(mode='EDIT')
    for mx_s in ("Left", "Right"):
        for part in ("Shoulder", "Arm", "ForeArm", "Hand"):
            b = arm_data.edit_bones.get(f"mixamorig:{mx_s}{part}")
            if b:
                b.align_roll(DOWN)
    bpy.ops.object.mode_set(mode='OBJECT')

    # Re-attach Armature modifier to all meshes
    for m in meshes:
        mod = m.modifiers.new(name="Armature", type='ARMATURE')
        mod.object = new_arm

    downscale_packed_images(tex_size)

    os.makedirs(os.path.dirname(out_glb), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format='GLB',
        export_yup=True,
        export_skins=True,
        export_all_influences=False,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_image_format='JPEG',
        export_image_quality=85,
        export_materials='EXPORT',
    )
    sz = os.path.getsize(out_glb) / (1024 * 1024)
    print(f"[{label}] Exported {out_glb} ({sz:.2f} MB)")


def render_preview(glb_path, out_png, face=False):
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=glb_path)
    world = bpy.data.worlds.new("World")
    bpy.context.scene.world = world
    bg = world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (0.72, 0.76, 0.82, 1.0)
    bg.inputs[1].default_value = 0.9
    sun_d = bpy.data.lights.new("Sun", type='SUN')
    sun_d.energy = 3.2
    sun = bpy.data.objects.new("Sun", sun_d)
    sun.rotation_euler = (math.radians(55), 0, math.radians(-35))
    bpy.context.collection.objects.link(sun)
    cam_d = bpy.data.cameras.new("Cam")
    cam_d.lens = 50
    cam = bpy.data.objects.new("Cam", cam_d)
    bpy.context.collection.objects.link(cam)
    bpy.context.scene.camera = cam
    if face:
        cam.location = (0.15, -0.75, 1.56)
        target = Vector((0, 0, 1.50))
    else:
        cam.location = (1.1, -2.5, 1.05)
        target = Vector((0, 0, 0.88))
    cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.render.engine = 'CYCLES'
    bpy.context.scene.cycles.device = 'CPU'
    bpy.context.scene.cycles.samples = 16
    bpy.context.scene.render.resolution_x = 640
    bpy.context.scene.render.resolution_y = 800
    bpy.context.scene.render.filepath = out_png
    bpy.ops.render.render(write_still=True)


def main():
    os.makedirs(PREVIEW_DIR, exist_ok=True)
    p_male = f"{OUT_DIR}/hero-asian-male.glb"
    p_coat = f"{OUT_DIR}/hero-asian-female-coat.glb"
    p_sweater = f"{OUT_DIR}/npc-asian-female-sweater.glb"

    convert_lixizhi(p_male)
    convert_cc4_character(LADY_COAT_GLB, p_coat, "lady_coat", target_height=1.68, tex_size=768)
    convert_cc4_character(WOMEN_JEANS_GLB, p_sweater, "women_jeans", target_height=1.67, tex_size=768)

    render_preview(p_coat, f"{PREVIEW_DIR}/coat_full.png", face=False)
    render_preview(p_coat, f"{PREVIEW_DIR}/coat_face.png", face=True)
    render_preview(p_sweater, f"{PREVIEW_DIR}/sweater_full.png", face=False)
    print("ALL ASIAN CHARACTERS CONVERTED & RENDERED!")


if __name__ == "__main__":
    main()
