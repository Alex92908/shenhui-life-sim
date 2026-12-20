"""Convert Renderpeople rigged FBX characters (Y-up T-pose) into native Mixamo-axis GLBs.

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python \
    scripts/blender/convert_renderpeople_to_mixamo.py
"""

import math
import os
import bpy
from mathutils import Matrix, Vector

SCRATCH_ROOT = "/Users/alexmbp/.gemini/antigravity/brain/3a03c658-ff80-4e71-b23e-b6f623e9855e/scratch/renderpeople"
OUT_DIR = "client/public/models/characters"
PREVIEW_DIR = "/Users/alexmbp/.gemini/antigravity/brain/3a03c658-ff80-4e71-b23e-b6f623e9855e/scratch/renderpeople_previews"
WALK_ANIM_GLB = "client/public/models/characters/anims/Walking.glb"

TARGETS = [
    {
        "id": "rp_eric_rigged_001",
        "fbx": f"{SCRATCH_ROOT}/rp_eric_rigged_001_FBX/rp_eric_rigged_001_yup_t.fbx",
        "tex_dir": f"{SCRATCH_ROOT}/rp_eric_rigged_001_FBX/tex",
        "out_glb": f"{OUT_DIR}/hero-eric-realistic.glb",
        "target_height": 1.78,
        "tex_size": 2048,
    },
    {
        "id": "rp_carla_rigged_001",
        "fbx": f"{SCRATCH_ROOT}/rp_carla_rigged_001_FBX/rp_carla_rigged_001_yup_t.fbx",
        "tex_dir": f"{SCRATCH_ROOT}/rp_carla_rigged_001_FBX/tex",
        "out_glb": f"{OUT_DIR}/npc-carla-realistic.glb",
        "target_height": 1.69,
        "tex_size": 2048,
    },
    {
        "id": "rp_claudia_rigged_002",
        "fbx": f"{SCRATCH_ROOT}/rp_claudia_rigged_002_FBX/rp_claudia_rigged_002_yup_t.fbx",
        "tex_dir": f"{SCRATCH_ROOT}/rp_claudia_rigged_002_FBX/tex",
        "out_glb": f"{OUT_DIR}/npc-claudia-realistic.glb",
        "target_height": 1.70,
        "tex_size": 2048,
    },
]

# Renderpeople bone -> Mixamo bone (many-to-one merges twist & facial bones cleanly)
VG_MAP = {
    "root": "mixamorig:Hips",
    "hip": "mixamorig:Hips",
    "spine_01": "mixamorig:Spine",
    "spine_02": "mixamorig:Spine1",
    "spine_03": "mixamorig:Spine2",
    "neck": "mixamorig:Neck",
    "head": "mixamorig:Head",
    "head_end": "mixamorig:Head",
    "jaw": "mixamorig:Head",
    "jaw_end": "mixamorig:Head",
    "eye_l": "mixamorig:Head",
    "eye_end_l": "mixamorig:Head",
    "eye_r": "mixamorig:Head",
    "eye_end_r": "mixamorig:Head",
    "mouth_l": "mixamorig:Head",
    "mouth_r": "mixamorig:Head",
    "eyelid_l": "mixamorig:Head",
    "eyelid_end_l": "mixamorig:Head",
    "eyelid_r": "mixamorig:Head",
    "eyelid_end_r": "mixamorig:Head",
    "eyebrow_l": "mixamorig:Head",
    "eyebrow_r": "mixamorig:Head",
}

for side, pfx in [("l", "Left"), ("r", "Right")]:
    VG_MAP.update({
        f"shoulder_{side}": f"mixamorig:{pfx}Shoulder",
        f"upperarm_{side}": f"mixamorig:{pfx}Arm",
        f"upperarm_twist_{side}": f"mixamorig:{pfx}Arm",
        f"lowerarm_{side}": f"mixamorig:{pfx}ForeArm",
        f"lowerarm_twist_{side}": f"mixamorig:{pfx}ForeArm",
        f"hand_{side}": f"mixamorig:{pfx}Hand",
        f"upperleg_{side}": f"mixamorig:{pfx}UpLeg",
        f"upperleg_twist_{side}": f"mixamorig:{pfx}UpLeg",
        f"lowerleg_{side}": f"mixamorig:{pfx}Leg",
        f"lowerleg_twist_{side}": f"mixamorig:{pfx}Leg",
        f"foot_{side}": f"mixamorig:{pfx}Foot",
        f"ball_{side}": f"mixamorig:{pfx}ToeBase",
        f"foot_end_{side}": f"mixamorig:{pfx}ToeBase",
    })
    for f_rp, f_mx in [
        ("thumb", "Thumb"),
        ("index", "Index"),
        ("middle", "Middle"),
        ("ring", "Ring"),
        ("pinky", "Pinky"),
    ]:
        VG_MAP[f"{f_rp}_01_{side}"] = f"mixamorig:{pfx}Hand{f_mx}1"
        VG_MAP[f"{f_rp}_02_{side}"] = f"mixamorig:{pfx}Hand{f_mx}2"
        VG_MAP[f"{f_rp}_03_{side}"] = f"mixamorig:{pfx}Hand{f_mx}3"
        VG_MAP[f"{f_rp}_end_{side}"] = f"mixamorig:{pfx}Hand{f_mx}3"


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def merge_vertex_groups(mesh_obj):
    """Remap Renderpeople vertex groups to Mixamo bone names, summing merged weights."""
    vcount = len(mesh_obj.data.vertices)
    accum = {}  # target_name -> {vert_idx: weight}
    for vg in mesh_obj.vertex_groups:
        target = VG_MAP.get(vg.name)
        if not target:
            continue
        dst = accum.setdefault(target, {})
        idx = vg.index
        for v in mesh_obj.data.vertices:
            for g in v.groups:
                if g.group == idx and g.weight > 1e-6:
                    dst[v.index] = dst.get(v.index, 0.0) + g.weight

    # Clear old groups and create clean Mixamo groups
    mesh_obj.vertex_groups.clear()
    for target, weights in accum.items():
        nvg = mesh_obj.vertex_groups.new(name=target)
        for vi, w in weights.items():
            nvg.add([vi], min(w, 1.0), 'REPLACE')

    # Normalize all weights so every vertex sums cleanly to 1.0
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.mode_set(mode='OBJECT')
    for v in mesh_obj.data.vertices:
        total = sum(g.weight for g in v.groups)
        if total > 1e-6:
            for g in v.groups:
                g.weight /= total


def build_pbr_material(mesh_obj, char_id, tex_dir, tex_size):
    """Wire diffuse, normal, and inverted gloss->roughness into a clean Principled BSDF."""
    mat = bpy.data.materials.new(name=f"{char_id}_mat")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = 0.72
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.35
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    dif_path = os.path.join(tex_dir, f"{char_id}_dif.jpg")
    norm_path = os.path.join(tex_dir, f"{char_id}_norm.jpg")
    gloss_path = os.path.join(tex_dir, f"{char_id}_gloss.jpg")

    if os.path.exists(dif_path):
        img = bpy.data.images.load(dif_path)
        if img.size[0] > tex_size or img.size[1] > tex_size:
            img.scale(tex_size, tex_size)
        img.pack()
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        tex.image.colorspace_settings.name = 'sRGB'
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

    if os.path.exists(norm_path):
        img_n = bpy.data.images.load(norm_path)
        if img_n.size[0] > tex_size or img_n.size[1] > tex_size:
            img_n.scale(tex_size, tex_size)
        img_n.pack()
        tex_n = nt.nodes.new("ShaderNodeTexImage")
        tex_n.image = img_n
        tex_n.image.colorspace_settings.name = 'Non-Color'
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = 0.75
        nt.links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    if os.path.exists(gloss_path):
        # Convert glossiness map -> roughness map in memory so glTF exports a real roughness texture
        img_g = bpy.data.images.load(gloss_path)
        r_size = min(tex_size, 1024)
        if img_g.size[0] > r_size or img_g.size[1] > r_size:
            img_g.scale(r_size, r_size)
        w, h = img_g.size
        src_px = list(img_g.pixels)
        rough_img = bpy.data.images.new(f"{char_id}_rough", width=w, height=h, alpha=False)
        dst_px = [0.0] * len(src_px)
        for i in range(0, len(src_px), 4):
            g_val = src_px[i]
            # Invert gloss -> roughness, clamp to realistic [0.42, 0.92] so skin/fabric isn't glossy plastic
            r_val = max(0.42, min(0.92, 1.0 - g_val * 0.85))
            dst_px[i] = r_val
            dst_px[i + 1] = r_val
            dst_px[i + 2] = r_val
            dst_px[i + 3] = 1.0
        rough_img.pixels[:] = dst_px
        rough_img.pack()
        bpy.data.images.remove(img_g)
        tex_r = nt.nodes.new("ShaderNodeTexImage")
        tex_r.image = rough_img
        tex_r.image.colorspace_settings.name = 'Non-Color'
        nt.links.new(tex_r.outputs["Color"], bsdf.inputs["Roughness"])

    mesh_obj.data.materials.clear()
    mesh_obj.data.materials.append(mat)


def create_mixamo_armature(src_arm, scale_factor, z_offset):
    """Create a native Mixamo-axis armature using Renderpeople joint positions."""
    wm = src_arm.matrix_world

    def jpos(name, fallback=None):
        b = src_arm.data.bones.get(name)
        if b is None:
            return fallback
        p = wm @ b.head_local
        return Vector((p.x * scale_factor, p.y * scale_factor, p.z * scale_factor + z_offset))

    arm_data = bpy.data.armatures.new("Armature")
    arm_obj = bpy.data.objects.new("Armature", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='EDIT')
    ebones = arm_data.edit_bones

    def add_bone(name, parent_name, head, tail, z_axis_target):
        b = ebones.new(name)
        b.head = head
        if (tail - head).length < 1e-4:
            tail = head + Vector((0, 0, 0.05))
        b.tail = tail
        b.align_roll(z_axis_target)
        if parent_name:
            b.parent = ebones[parent_name]
            b.use_connect = False
        return b

    # Core spine chain: local Z points forward (-Y in Blender Z-up)
    FWD = Vector((0.0, -1.0, 0.0))
    DOWN = Vector((0.0, 0.0, -1.0))
    UP = Vector((0.0, 0.0, 1.0))
    FOOT_Z = Vector((0.0, -0.66, 0.75)).normalized()

    p_hip = jpos("hip")
    p_sp1 = jpos("spine_01")
    p_sp2 = jpos("spine_02")
    p_sp3 = jpos("spine_03")
    p_neck = jpos("neck")
    p_head = jpos("head")
    p_head_end = jpos("head_end", p_head + Vector((0, 0, 0.20)))

    add_bone("mixamorig:Hips", None, p_hip, p_sp1, FWD)
    add_bone("mixamorig:Spine", "mixamorig:Hips", p_sp1, p_sp2, FWD)
    add_bone("mixamorig:Spine1", "mixamorig:Spine", p_sp2, p_sp3, FWD)
    add_bone("mixamorig:Spine2", "mixamorig:Spine1", p_sp3, p_neck, FWD)
    add_bone("mixamorig:Neck", "mixamorig:Spine2", p_neck, p_head, FWD)
    add_bone("mixamorig:Head", "mixamorig:Neck", p_head, p_head_end, FWD)
    add_bone("mixamorig:HeadTop_End", "mixamorig:Head", p_head_end, p_head_end + Vector((0, 0, 0.06)), FWD)

    # Arms & hands: local Z points DOWN (0, 0, -1), matching remy.glb T-pose!
    for side, pfx in [("l", "Left"), ("r", "Right")]:
        sx = 1.0 if side == "l" else -1.0
        p_sh = jpos(f"shoulder_{side}")
        p_ua = jpos(f"upperarm_{side}")
        p_la = jpos(f"lowerarm_{side}")
        p_ha = jpos(f"hand_{side}")
        p_mid1 = jpos(f"middle_01_{side}", p_ha + Vector((sx * 0.09, 0, 0)))

        add_bone(f"mixamorig:{pfx}Shoulder", "mixamorig:Spine2", p_sh, p_ua, DOWN)
        add_bone(f"mixamorig:{pfx}Arm", f"mixamorig:{pfx}Shoulder", p_ua, p_la, DOWN)
        add_bone(f"mixamorig:{pfx}ForeArm", f"mixamorig:{pfx}Arm", p_la, p_ha, DOWN)
        add_bone(f"mixamorig:{pfx}Hand", f"mixamorig:{pfx}ForeArm", p_ha, p_mid1, DOWN)

        for f_rp, f_mx in [
            ("thumb", "Thumb"),
            ("index", "Index"),
            ("middle", "Middle"),
            ("ring", "Ring"),
            ("pinky", "Pinky"),
        ]:
            p1 = jpos(f"{f_rp}_01_{side}")
            p2 = jpos(f"{f_rp}_02_{side}")
            p3 = jpos(f"{f_rp}_03_{side}")
            pe = jpos(f"{f_rp}_end_{side}")
            if p1 and p2 and p3 and pe:
                z_f = FWD if f_rp == "thumb" else DOWN
                add_bone(f"mixamorig:{pfx}Hand{f_mx}1", f"mixamorig:{pfx}Hand", p1, p2, z_f)
                add_bone(f"mixamorig:{pfx}Hand{f_mx}2", f"mixamorig:{pfx}Hand{f_mx}1", p2, p3, z_f)
                add_bone(f"mixamorig:{pfx}Hand{f_mx}3", f"mixamorig:{pfx}Hand{f_mx}2", p3, pe, z_f)

    # Legs & feet: UpLeg/Leg local Z points FWD (-Y), Foot points FOOT_Z, ToeBase points UP (+Z)
    for side, pfx in [("l", "Left"), ("r", "Right")]:
        p_ul = jpos(f"upperleg_{side}")
        p_ll = jpos(f"lowerleg_{side}")
        p_ft = jpos(f"foot_{side}")
        p_bl = jpos(f"ball_{side}")
        p_fe = jpos(f"foot_end_{side}", p_bl + Vector((0, -0.06, 0)))

        add_bone(f"mixamorig:{pfx}UpLeg", "mixamorig:Hips", p_ul, p_ll, FWD)
        add_bone(f"mixamorig:{pfx}Leg", f"mixamorig:{pfx}UpLeg", p_ll, p_ft, FWD)
        add_bone(f"mixamorig:{pfx}Foot", f"mixamorig:{pfx}Leg", p_ft, p_bl, FOOT_Z)
        add_bone(f"mixamorig:{pfx}ToeBase", f"mixamorig:{pfx}Foot", p_bl, p_fe, UP)
        add_bone(f"mixamorig:{pfx}Toe_End", f"mixamorig:{pfx}ToeBase", p_fe, p_fe + Vector((0, -0.04, 0)), UP)

    bpy.ops.object.mode_set(mode='OBJECT')
    return arm_obj


def convert_character(cfg):
    clear_scene()
    bpy.ops.import_scene.fbx(filepath=cfg["fbx"])

    src_arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    assert len(meshes) == 1, f"Expected 1 mesh, got {len(meshes)}"
    mesh_obj = meshes[0]

    # Measure world-space bounding box to normalize height and seat feet at Z=0
    deps = bpy.context.evaluated_depsgraph_get()
    eval_mesh = mesh_obj.evaluated_get(deps)
    world_verts = [mesh_obj.matrix_world @ v.co for v in eval_mesh.data.vertices]
    min_z = min(v.z for v in world_verts)
    max_z = max(v.z for v in world_verts)
    cur_h = max_z - min_z
    scale_factor = cfg["target_height"] / cur_h
    z_offset = -min_z * scale_factor
    print(f"[{cfg['id']}] raw height={cur_h:.3f}m -> scale={scale_factor:.4f} target={cfg['target_height']}m")

    # Build clean native Mixamo armature
    new_arm = create_mixamo_armature(src_arm, scale_factor, z_offset)

    # Bake mesh transform into world space at normalized scale & grounded Z=0
    mesh_obj.modifiers.clear()
    mesh_obj.parent = None
    # Transform mesh vertices directly into normalized Z-up world space
    xform = Matrix.Translation((0.0, 0.0, z_offset)) @ Matrix.Scale(scale_factor, 4) @ mesh_obj.matrix_world
    mesh_obj.data.transform(xform)
    mesh_obj.matrix_world = Matrix.Identity(4)
    mesh_obj.name = f"{cfg['id']}_mesh"

    # Smooth shading
    mesh_obj.data.polygons.foreach_set("use_smooth", [True] * len(mesh_obj.data.polygons))
    mesh_obj.data.update()

    # Remap vertex groups to Mixamo bone names
    merge_vertex_groups(mesh_obj)

    # Wire PBR textures
    build_pbr_material(mesh_obj, cfg["id"], cfg["tex_dir"], cfg["tex_size"])

    # Remove old Renderpeople armature
    bpy.data.objects.remove(src_arm, do_unlink=True)

    # Bind mesh to new Mixamo armature
    mesh_obj.parent = new_arm
    mod = mesh_obj.modifiers.new(name="Armature", type='ARMATURE')
    mod.object = new_arm

    # Export Draco-compressed GLB
    os.makedirs(os.path.dirname(cfg["out_glb"]), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=cfg["out_glb"],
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
    sz_mb = os.path.getsize(cfg["out_glb"]) / (1024 * 1024)
    print(f"[{cfg['id']}] Exported {cfg['out_glb']} ({sz_mb:.2f} MB)")


def render_walk_verification(glb_path, out_png, cam_mode="walk"):
    """Load exported GLB, apply Walking.glb clip, and render Cycles preview to prove rig axes."""
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=glb_path)
    char_arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]

    if cam_mode == "walk":
        bpy.ops.import_scene.gltf(filepath=WALK_ANIM_GLB)
        anim_arms = [o for o in bpy.data.objects if o.type == 'ARMATURE' and o != char_arm]
        if anim_arms and anim_arms[0].animation_data and anim_arms[0].animation_data.action:
            act = anim_arms[0].animation_data.action
            char_arm.animation_data_create()
            char_arm.animation_data.action = act
            # Match slot in Blender 5.x if present
            if hasattr(anim_arms[0].animation_data, "action_slot") and anim_arms[0].animation_data.action_slot:
                char_arm.animation_data.action_slot = anim_arms[0].animation_data.action_slot
            bpy.data.objects.remove(anim_arms[0], do_unlink=True)
            bpy.context.scene.frame_set(12)
            bpy.context.view_layer.update()

    # Lighting + camera
    world = bpy.data.worlds.new("World")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.72, 0.76, 0.82, 1.0)
        bg.inputs[1].default_value = 0.9

    sun_data = bpy.data.lights.new("Sun", type='SUN')
    sun_data.energy = 3.2
    sun = bpy.data.objects.new("Sun", sun_data)
    sun.rotation_euler = (math.radians(55), 0, math.radians(-35))
    bpy.context.collection.objects.link(sun)

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.lens = 50
    cam = bpy.data.objects.new("Cam", cam_data)
    bpy.context.collection.objects.link(cam)
    if cam_mode == "walk":
        cam.location = (1.35, -2.65, 1.12)
        target = Vector((0.0, 0.0, 0.92))
    else:
        cam.location = (0.18, -0.78, 1.62)
        target = Vector((0.0, 0.0, 1.56))
    cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.camera = cam

    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 20
    scene.render.resolution_x = 640
    scene.render.resolution_y = 800
    scene.render.filepath = out_png
    bpy.ops.render.render(write_still=True)


def main():
    os.makedirs(PREVIEW_DIR, exist_ok=True)
    for cfg in TARGETS:
        convert_character(cfg)
    # Render Eric walking + Eric face closeup, plus Carla & Claudia walking
    render_walk_verification(TARGETS[0]["out_glb"], f"{PREVIEW_DIR}/eric_walk.png", "walk")
    render_walk_verification(TARGETS[0]["out_glb"], f"{PREVIEW_DIR}/eric_face.png", "face")
    render_walk_verification(TARGETS[1]["out_glb"], f"{PREVIEW_DIR}/carla_walk.png", "walk")
    render_walk_verification(TARGETS[2]["out_glb"], f"{PREVIEW_DIR}/claudia_walk.png", "walk")
    print("ALL DONE!")


if __name__ == "__main__":
    main()
