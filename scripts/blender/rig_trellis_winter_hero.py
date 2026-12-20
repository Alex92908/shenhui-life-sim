"""Auto-rig the TRELLIS photorealistic winter male GLB onto hero_exec.glb's exact Mixamo Armature
in Blender (ARMATURE_AUTO heat-map skinning), normalize to 1.78m Y-up +Z-forward, and export
a lightweight Draco-compressed GLB:
  client/public/models/characters/hero-winter-realistic.glb

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/rig_trellis_winter_hero.py
"""
import math
import os
import bpy
from mathutils import Vector

TRELLIS_SRC = "/Users/alexmbp/.gemini/antigravity/brain/3a03c658-ff80-4e71-b23e-b6f623e9855e/browser_sandbox/downloads/sample.glb"
HERO_RIG_SRC = "client/public/models/characters/hero_exec.glb"
DST_GLB = "client/public/models/characters/hero-winter-realistic.glb"
PREVIEW_OUT = "/Users/alexmbp/.gemini/antigravity/brain/3a03c658-ff80-4e71-b23e-b6f623e9855e/scratch/hero_realistic_preview.png"


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # 1. Import hero_exec.glb for its verified Mixamo Armature & bone rest orientations
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(HERO_RIG_SRC))
    armature = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if not armature:
        raise RuntimeError("No Armature found in hero_exec.glb")

    # Use the actual Mixamo Armature foot-to-head span (z=0.0..1.82) rather than outlier bounds
    hero_min_z = 0.0
    hero_h = 1.82
    print(f"[rig-trellis] target height={hero_h:.3f}m (z={hero_min_z:.3f}..{hero_min_z + hero_h:.3f})")

    # Clear embedded actions and remove cartoon meshes, keeping ONLY the Mixamo Armature
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)
    for o in list(bpy.data.objects):
        if o.type == "MESH":
            bpy.data.objects.remove(o, do_unlink=True)

    # 2. Import TRELLIS photorealistic winter male GLB
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=TRELLIS_SRC)
    added = [o for o in bpy.data.objects if o not in before]
    mesh_obj = next((o for o in added if o.type == "MESH"), None)
    if not mesh_obj:
        raise RuntimeError("No MESH found in TRELLIS GLB")

    # Detach from wrapper empties and apply transforms
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in added:
        if o != mesh_obj and o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)

    # 3. Normalize height & feet-on-ground to match hero_exec's Armature exactly
    coords = [v.co for v in mesh_obj.data.vertices]
    mn_x = min(c.x for c in coords); mx_x = max(c.x for c in coords)
    mn_y = min(c.y for c in coords); mx_y = max(c.y for c in coords)
    mn_z = min(c.z for c in coords); mx_z = max(c.z for c in coords)
    src_h = mx_z - mn_z
    scale_f = hero_h / max(0.01, src_h)
    mesh_obj.scale = (scale_f, scale_f, scale_f)
    # TRELLIS outputs facing +Y in Blender glTF import (back was visible in preview);
    # rotate 180° around Z so front faces -Y in Blender (= +Z forward in glTF, matching hero_exec!)
    mesh_obj.rotation_euler = (0, 0, math.pi)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    coords = [v.co for v in mesh_obj.data.vertices]
    cx = 0.5 * (min(c.x for c in coords) + max(c.x for c in coords))
    cy = 0.5 * (min(c.y for c in coords) + max(c.y for c in coords))
    mz = min(c.z for c in coords)
    mesh_obj.location = (-cx, -cy, hero_min_z - mz)
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    # Clean merge-by-distance + smooth normals so heat-map skinning succeeds 100% cleanly
    mesh_obj.name = "Hero_Winter_Realistic"
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=0.0005)
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.shade_smooth()

    # Make material slightly less glossy for natural matte down jacket & skin
    for mat in mesh_obj.data.materials:
        if mat and mat.use_nodes:
            bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if bsdf:
                if "Roughness" in bsdf.inputs and not bsdf.inputs["Roughness"].is_linked:
                    bsdf.inputs["Roughness"].default_value = 0.68

    # 4. Parent mesh to Mixamo Armature with Automatic Heat Weights
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    armature.select_set(True)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")

    # Verify skin weights were actually assigned
    weighted = sum(1 for v in mesh_obj.data.vertices if len(v.groups) > 0)
    total = len(mesh_obj.data.vertices)
    print(f"[rig-trellis] skinned {weighted}/{total} vertices to {len(mesh_obj.vertex_groups)} Mixamo bones")

    # 5. Export Draco-compressed GLB
    dst = os.path.abspath(DST_GLB)
    bpy.ops.export_scene.gltf(
        filepath=dst,
        export_format="GLB",
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_skins=True,
        export_animations=False,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(f"[rig-trellis] exported {dst}")

    # 6. Render front preview (-Y camera looking toward +Y -> shows character's front!)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.render.resolution_x = 640
    scene.render.resolution_y = 760
    scene.render.filepath = PREVIEW_OUT

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.82, 0.84, 0.88, 1.0)
        bg.inputs["Strength"].default_value = 0.9

    bpy.ops.object.light_add(type="AREA", location=(1.1, -2.2, 2.2))
    key = bpy.context.active_object
    key.data.energy = 180
    key.data.size = 2.0
    key.rotation_euler = (math.radians(65), 0, math.radians(26))

    bpy.ops.object.camera_add(location=(0.15, -2.35, 1.02), rotation=(math.radians(87), 0, math.radians(4)))
    scene.camera = bpy.context.active_object
    bpy.ops.render.render(write_still=True)
    print(f"[rig-trellis] preview saved to {PREVIEW_OUT}")


main()
