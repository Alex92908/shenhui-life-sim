"""Optimize Mixamo-rigged character GLBs into lightweight street-crowd GLBs (~20k verts)
while preserving all Mixamo bones, vertex groups (skin weights), UVs, and PBR materials.

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/optimize_street_npcs.py
"""
import os
import bpy

JOBS = [
    (
        "client/public/models/characters/band_man.glb",
        "client/public/models/characters/band-man-street.glb",
        22000,
    ),
    (
        "client/public/models/characters/band_asian_girl.glb",
        "client/public/models/characters/asian-girl-street.glb",
        24000,
    ),
]


def optimize_one(src: str, dst: str, target_verts: int) -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(src))

    # Strip embedded stage/dance animations — street NPCs use the shared Mixamo core clips.
    for action in list(bpy.data.actions):
        bpy.data.actions.remove(action)

    meshes = [obj for obj in bpy.data.objects if obj.type == "MESH"]
    total_verts = sum(len(obj.data.vertices) for obj in meshes)
    ratio = min(1.0, max(0.15, target_verts / max(1, total_verts)))
    print(f"[optimize] {src}: total_verts={total_verts}, ratio={ratio:.3f}")

    if ratio < 0.98:
        for obj in meshes:
            if len(obj.data.vertices) < 400:
                continue
            bpy.context.view_layer.objects.active = obj
            mod = obj.modifiers.new(name="StreetDecimate", type="DECIMATE")
            mod.decimate_type = "COLLAPSE"
            mod.ratio = ratio
            mod.use_collapse_triangulate = True
            bpy.ops.object.modifier_apply(modifier=mod.name)

    after_verts = sum(len(obj.data.vertices) for obj in meshes)
    print(f"[optimize] -> {dst}: after_verts={after_verts}")

    bpy.ops.export_scene.gltf(
        filepath=os.path.abspath(dst),
        export_format="GLB",
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_skins=True,
        export_animations=False,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )


for src, dst, target in JOBS:
    optimize_one(src, dst, target)
print("[optimize] all done")
