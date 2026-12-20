"""
Exact world-space motion-delta retargeting of athletic_man.glb's native Idle / Walk / Run
onto canonical Mixamo T-pose (hero-chinese-handsome.glb):
  - For torso/spine/head/legs/feet: both rigs stand upright in bind pose ->
    Q_desired_world = (Q_src_anim @ Q_src_rest^-1) @ Q_tgt_rest
  - For arms (LeftArm/RightArm): athletic_man bind pose is A-pose (~47° down),
    while target bind pose is T-pose (0° horizontal) -> align target rest arm
    to athletic_man's exact bind arm vector before applying Q_src_motion!
"""
import os
import math
import bpy
from mathutils import Vector

CHAR_DIR = "/Users/alexmbp/PycharmProjects/shenhui-life-sim/client/public/models/characters"
ANIM_DIR = os.path.join(CHAR_DIR, "anims")
os.makedirs(ANIM_DIR, exist_ok=True)


def retarget_action(action_name: str, out_filename: str):
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # 1. Import source (athletic_man.glb)
    bpy.ops.import_scene.gltf(filepath=os.path.join(CHAR_DIR, "athletic_man.glb"))
    src_arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    src_arm.name = "SrcArmature"

    src_act = bpy.data.actions.get(action_name)
    if not src_act:
        raise RuntimeError(f"Action {action_name} not found")

    if not src_arm.animation_data:
        src_arm.animation_data_create()
    src_arm.animation_data.action = src_act
    if hasattr(src_act, "slots") and len(src_act.slots) > 0:
        src_arm.animation_data.action_slot = src_act.slots[0]

    # 2. Import target canonical Mixamo T-pose skeleton (hero-chinese-handsome.glb)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(CHAR_DIR, "hero-chinese-handsome.glb"))
    new_objs = [o for o in bpy.data.objects if o not in before]
    tgt_arm = [o for o in new_objs if o.type == "ARMATURE"][0]
    tgt_arm.name = "Armature"

    for o in list(bpy.data.objects):
        if o.type == "MESH":
            bpy.data.objects.remove(o, do_unlink=True)

    bpy.context.view_layer.update()

    src_arm_q = src_arm.matrix_world.to_quaternion()
    tgt_arm_q = tgt_arm.matrix_world.to_quaternion()

    src_hip_rest_z = (src_arm.matrix_world @ src_arm.data.bones["Hips"].head_local).z
    tgt_hip_rest_z = (tgt_arm.matrix_world @ tgt_arm.data.bones["mixamorig:Hips"].head_local).z
    hip_scale = tgt_hip_rest_z / max(0.1, src_hip_rest_z)

    # Precompute each bone's source rest world rotation & target aligned rest world rotation
    bone_pairs = []
    def collect_bones(b):
        short = b.name.replace("mixamorig:", "")
        if short in src_arm.pose.bones:
            bone_pairs.append((short, b.name))
        for ch in b.children:
            collect_bones(ch)
    for rb in tgt_arm.data.bones:
        if rb.parent is None:
            collect_bones(rb)

    src_rest_world_q = {}
    tgt_aligned_rest_q = {}
    for short, tgt_name in bone_pairs:
        sb = src_arm.data.bones[short]
        tb = tgt_arm.data.bones[tgt_name]
        sq = (src_arm_q @ sb.matrix_local.to_quaternion()).normalized()
        tq = (tgt_arm_q @ tb.matrix_local.to_quaternion()).normalized()
        src_rest_world_q[short] = sq

        # Align target T-pose arm/forearm/hand bind orientation to match athletic_man's A-pose bind direction
        if short in ("LeftArm", "RightArm", "LeftForeArm", "RightForeArm", "LeftHand", "RightHand"):
            s_dir = (src_arm_q @ (sb.tail_local - sb.head_local)).normalized()
            t_dir = (tgt_arm_q @ (tb.tail_local - tb.head_local)).normalized()
            align_q = t_dir.rotation_difference(s_dir)
            tgt_aligned_rest_q[short] = (align_q @ tq).normalized()
        else:
            tgt_aligned_rest_q[short] = tq

    tgt_act = bpy.data.actions.new(name="mixamo.com")
    if not tgt_arm.animation_data:
        tgt_arm.animation_data_create()
    tgt_arm.animation_data.action = tgt_act

    f_start = int(round(src_act.frame_range[0]))
    f_end = int(round(src_act.frame_range[1]))
    bpy.context.scene.frame_start = f_start
    bpy.context.scene.frame_end = f_end
    bpy.context.scene.render.fps = 30

    for pb in tgt_arm.pose.bones:
        pb.rotation_mode = "QUATERNION"

    for frame in range(f_start, f_end + 1):
        bpy.context.scene.frame_set(frame)
        bpy.context.view_layer.update()

        for short, tgt_name in bone_pairs:
            spb = src_arm.pose.bones[short]
            tpb = tgt_arm.pose.bones[tgt_name]

            # Exact world-space animated motion delta from source bind pose!
            src_anim_world_q = (src_arm.matrix_world @ spb.matrix).to_quaternion().normalized()
            motion_world_q = (src_anim_world_q @ src_rest_world_q[short].inverted()).normalized()
            desired_world_q = (motion_world_q @ tgt_aligned_rest_q[short]).normalized()

            if tpb.parent:
                parent_world_q = (tgt_arm.matrix_world @ tpb.parent.matrix).to_quaternion().normalized()
                rest_rel_q = (tpb.parent.bone.matrix_local.to_quaternion().inverted() @ tpb.bone.matrix_local.to_quaternion()).normalized()
                local_q = (rest_rel_q.inverted() @ parent_world_q.inverted() @ desired_world_q).normalized()
            else:
                rest_q = tpb.bone.matrix_local.to_quaternion().normalized()
                local_q = (rest_q.inverted() @ tgt_arm_q.inverted() @ desired_world_q).normalized()

            tpb.rotation_quaternion = local_q
            tpb.keyframe_insert(data_path="rotation_quaternion", frame=frame)

            if short == "Hips":
                src_hip_cur_z = (src_arm.matrix_world @ spb.matrix).translation.z
                dz = (src_hip_cur_z - src_hip_rest_z) * hip_scale
                tpb.location = Vector((0.0, dz, 0.0))
                tpb.keyframe_insert(data_path="location", frame=frame)

            bpy.context.view_layer.update()

        if frame == f_start:
            # Log frame-0 sanity check for Hips, Spine, LeftArm, LeftUpLeg
            e_hips = [round(math.degrees(a), 1) for a in tgt_arm.pose.bones["mixamorig:Hips"].rotation_quaternion.to_euler()]
            e_spine = [round(math.degrees(a), 1) for a in tgt_arm.pose.bones["mixamorig:Spine"].rotation_quaternion.to_euler()]
            e_larm = [round(math.degrees(a), 1) for a in tgt_arm.pose.bones["mixamorig:LeftArm"].rotation_quaternion.to_euler()]
            e_lleg = [round(math.degrees(a), 1) for a in tgt_arm.pose.bones["mixamorig:LeftUpLeg"].rotation_quaternion.to_euler()]
            print(f"  [{action_name} f0] Hips={e_hips} Spine={e_spine} LeftArm={e_larm} LeftUpLeg={e_lleg}")

    bpy.data.objects.remove(src_arm, do_unlink=True)
    for act in list(bpy.data.actions):
        if act != tgt_act:
            bpy.data.actions.remove(act, do_unlink=True)

    out_path = os.path.join(ANIM_DIR, out_filename)
    bpy.ops.object.select_all(action="DESELECT")
    tgt_arm.select_set(True)
    bpy.context.view_layer.objects.active = tgt_arm
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_animations=True,
        export_animation_mode="ACTIONS",
        export_force_sampling=True,
    )
    print(f"Exported {action_name} ({f_start}..{f_end}) -> {out_path} ({os.path.getsize(out_path)/1024:.1f} KB)")


retarget_action("Idle", "Hero_Idle.glb")
retarget_action("Walk", "Hero_Walk.glb")
retarget_action("Run", "Hero_Run.glb")
