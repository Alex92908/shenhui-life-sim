"""Build same-face wardrobe variants for our handsome Chinese protagonist (hero-chinese-handsome.glb).

Grafts the exact handsome Chinese hero head (AvatarHead + eyes + eyelashes + teeth + all 52 ARKit
blendshapes) cleanly into the collars of:
  1. Business Suit + Vest + Tie (from hero-eric-realistic.glb)  -> hero-chinese-suit.glb
  2. Hoodie + Denim Jacket + Sneakers (from hero-asian-male.glb) -> hero-chinese-hoodie.glb

Both outfits share the EXACT same 100% canonical Mixamo 55-bone T-pose armature (matching remy.glb
on every spine, arm, hand, thumb, leg, and foot bone) and hide the neck seam cleanly inside the collar.

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python \
    scripts/blender/build_chinese_hero_wardrobe.py
"""

import math
import os
import bpy
import bmesh
from mathutils import Matrix, Vector

HERO_BASE = "client/public/models/characters/hero-chinese-handsome.glb"
ERIC_BODY = "client/public/models/characters/hero-eric-realistic.glb"
HOODIE_BODY = "client/public/models/characters/hero-asian-male.glb"

OUT_SUIT = "client/public/models/characters/hero-chinese-suit.glb"
OUT_HOODIE = "client/public/models/characters/hero-chinese-hoodie.glb"
PREVIEW_DIR = "/Users/alexmbp/.gemini/antigravity/brain/3a03c658-ff80-4e71-b23e-b6f623e9855e/scratch/wardrobe_previews"

HEAD_MESH_NAMES = {
    "AvatarHead",
    "AvatarEyelashes",
    "AvatarLeftCornea",
    "AvatarLeftEyeball",
    "AvatarRightCornea",
    "AvatarRightEyeball",
    "AvatarTeethLower",
    "AvatarTeethUpper",
}


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def bone_world_head(arm, name):
    b = arm.data.bones.get(name)
    return (arm.matrix_world @ b.head_local) if b else Vector((0, 0, 0))


def delete_head_vertices_by_z(mesh_obj, z_cut, arm_obj=None, head_bone_name="mixamorig:Head", use_weight=True):
    """Remove vertices belonging to the source model's head above z_cut (keeping collar intact)."""
    vg_head = mesh_obj.vertex_groups.get(head_bone_name)
    head_idx = vg_head.index if vg_head else -1

    # Identify vertices to remove in object space
    to_del = set()
    for v in mesh_obj.data.vertices:
        wz = (mesh_obj.matrix_world @ v.co).z
        hw = 0.0
        if use_weight and head_idx >= 0:
            for g in v.groups:
                if g.group == head_idx:
                    hw = g.weight
                    break
        if wz > z_cut or (use_weight and wz > z_cut - 0.05 and hw > 0.65):
            to_del.add(v.index)

    bm = bmesh.new()
    bm.from_mesh(mesh_obj.data)
    bm.verts.ensure_lookup_table()
    verts_del = [bm.verts[i] for i in to_del if i < len(bm.verts)]
    if verts_del:
        bmesh.ops.delete(bm, geom=verts_del, context='VERTS')
    bm.to_mesh(mesh_obj.data)
    bm.free()
    mesh_obj.data.update()


def shift_mesh_preserving_shapekeys(mesh_obj, delta_vec):
    """Translate mesh vertices & all ARKit shape keys cleanly by delta_vec in world/local space."""
    if mesh_obj.data.shape_keys:
        for kb in mesh_obj.data.shape_keys.key_blocks:
            for i in range(len(kb.data)):
                kb.data[i].co = kb.data[i].co + delta_vec
    for v in mesh_obj.data.vertices:
        v.co = v.co + delta_vec
    mesh_obj.data.update()


def build_grafted_outfit(body_glb, out_glb, mode):
    clear_scene()

    # 1. Import body GLB first (its canonical Mixamo armature becomes the base skeleton)
    bpy.ops.import_scene.gltf(filepath=body_glb)
    body_arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
    body_meshes = [o for o in bpy.data.objects if o.type == 'MESH']

    # Remove stray Icospheres and (for hoodie) source hair/glasses
    kept_body_meshes = []
    for m in body_meshes:
        low = m.name.lower()
        if "icosphere" in low:
            bpy.data.objects.remove(m, do_unlink=True)
            continue
        if mode == "hoodie" and ("hair" in low or "glasses" in low):
            bpy.data.objects.remove(m, do_unlink=True)
            continue
        kept_body_meshes.append(m)

    # Trim source head cleanly inside the collar
    if mode == "suit":
        # Keep 100% of Eric's crisp white shirt collar & tie knot intact while trimming Eric's chin cleanly!
        for m in kept_body_meshes:
            delete_head_vertices_by_z(m, z_cut=1.546, arm_obj=body_arm, use_weight=False)
    elif mode == "hoodie":
        # Lixizhi's hoodie collar sits around z = 1.45 - 1.54m; trim avaturn_body above 1.44m (keeps hands & ankles!)
        for m in kept_body_meshes:
            if "avaturn_body" in m.name.lower():
                delete_head_vertices_by_z(m, z_cut=1.44, arm_obj=body_arm)

    # 2. Import our handsome Chinese hero GLB to grab his exact head meshes + ARKit morphs
    pre_objs = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=HERO_BASE)
    new_objs = [o for o in bpy.data.objects if o not in pre_objs]
    hero_arm = [o for o in new_objs if o.type == 'ARMATURE'][0]
    hero_head_meshes = []
    for o in new_objs:
        if o.type == 'MESH':
            base_name = o.name.split(".")[0]
            if base_name in HEAD_MESH_NAMES:
                hero_head_meshes.append(o)
            else:
                bpy.data.objects.remove(o, do_unlink=True)

    # Compute exact neck-to-neck alignment delta so the Chinese hero's head & neck seat
    # right inside the outfit's collar with zero gap!
    body_neck = bone_world_head(body_arm, "mixamorig:Neck")
    hero_neck = bone_world_head(hero_arm, "mixamorig:Neck")
    delta = body_neck - hero_neck
    if mode == "suit":
        # Seat chin cleanly above Eric's intact white shirt collar & tie knot
        delta.z += 0.014
        delta.y += 0.002
    elif mode == "hoodie":
        # Seat neck cleanly inside Lixizhi's beige hoodie collar
        delta.z += 0.008
        delta.y += 0.005

    print(f"[{mode}] neck delta=({delta.x:.3f}, {delta.y:.3f}, {delta.z:.3f})")

    # Move head meshes into alignment and re-parent to body_arm
    for hm in hero_head_meshes:
        hm.modifiers.clear()
        hm.parent = None
        shift_mesh_preserving_shapekeys(hm, delta)
        # For suit mode, tuck AvatarHead's flared lower-clavicle neck skirt slightly inward so it
        # sits cleanly INSIDE the closed white dress-shirt collar with zero skin poking outside!
        if mode == "suit" and hm.name.split(".")[0] == "AvatarHead":
            neck_cx = body_neck.x
            neck_cy = body_neck.y
            def tuck(co):
                if co.z < 1.548:
                    t = min(1.0, (1.548 - co.z) / 0.055)
                    shrink = 1.0 - 0.48 * t
                    return Vector((neck_cx + (co.x - neck_cx) * shrink, neck_cy + (co.y - neck_cy) * shrink, co.z))
                return co
            if hm.data.shape_keys:
                for kb in hm.data.shape_keys.key_blocks:
                    for i in range(len(kb.data)):
                        kb.data[i].co = tuck(kb.data[i].co)
            for v in hm.data.vertices:
                v.co = tuck(v.co)
            hm.data.update()
        hm.matrix_world = Matrix.Identity(4)
        hm.parent = body_arm
        mod = hm.modifiers.new(name="Armature", type='ARMATURE')
        mod.object = body_arm

    # Delete temporary hero_arm
    bpy.data.objects.remove(hero_arm, do_unlink=True)

    # Ensure body_arm's thumb axes match exact remy.glb standard so thumbs never fold inward!
    bpy.context.view_layer.objects.active = body_arm
    bpy.ops.object.mode_set(mode='EDIT')
    eb = body_arm.data.edit_bones
    for side, sx in [('Left', 1.0), ('Right', -1.0)]:
        t_dir = Vector((0.775 * sx, -0.447, -0.447)).normalized()
        t_z = Vector((-0.5 * sx, 0.0, -0.866)).normalized()
        for j in [1, 2, 3]:
            b = eb.get(f'mixamorig:{side}HandThumb{j}')
            if b:
                b.use_connect = False
                b.tail = b.head + t_dir * max(b.length, 0.025)
                b.align_roll(t_z)
    bpy.ops.object.mode_set(mode='OBJECT')

    os.makedirs(os.path.dirname(out_glb), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format='GLB',
        export_yup=True,
        export_skins=True,
        export_morph=True,
        export_all_influences=False,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_image_format='JPEG',
        export_image_quality=88,
        export_materials='EXPORT',
    )
    sz = os.path.getsize(out_glb) / (1024 * 1024)
    print(f"[{mode}] Exported {out_glb} ({sz:.2f} MB)")


def render_preview(glb_path, out_png, closeup=False):
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=glb_path)
    world = bpy.data.worlds.new("World")
    bpy.context.scene.world = world
    bg = world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (0.74, 0.78, 0.84, 1.0)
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
    if closeup:
        cam.location = (0.18, -0.78, 1.56)
        target = Vector((0, 0, 1.52))
    else:
        cam.location = (1.05, -2.55, 1.05)
        target = Vector((0, 0, 0.90))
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
    build_grafted_outfit(ERIC_BODY, OUT_SUIT, "suit")
    build_grafted_outfit(HOODIE_BODY, OUT_HOODIE, "hoodie")
    render_preview(OUT_SUIT, f"{PREVIEW_DIR}/suit_full.png", closeup=False)
    render_preview(OUT_SUIT, f"{PREVIEW_DIR}/suit_closeup.png", closeup=True)
    render_preview(OUT_HOODIE, f"{PREVIEW_DIR}/hoodie_full.png", closeup=False)
    render_preview(OUT_HOODIE, f"{PREVIEW_DIR}/hoodie_closeup.png", closeup=True)
    print("ALL WARDROBE OUTFITS BUILT & RENDERED!")


if __name__ == "__main__":
    main()
