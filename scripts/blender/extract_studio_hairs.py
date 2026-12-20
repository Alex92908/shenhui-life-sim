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
    return Vector((0.0, 0.0, 1.55))


def export_hair_from_glb(src_file, out_file, match_fn, separate_by_mat=None):
    clear_scene()
    src_path = os.path.join(CHAR_DIR, src_file)
    bpy.ops.import_scene.gltf(filepath=src_path)
    bpy.context.view_layer.update()

    head_pos = find_head_world_pos()
    print(f"[{out_file}] source={src_file} head_pos={tuple(round(v, 4) for v in head_pos)}")

    kept = []
    if separate_by_mat:
        for obj in list(bpy.data.objects):
            if obj.type != "MESH":
                continue
            mat_indices = [
                i for i, m in enumerate(obj.data.materials)
                if m and separate_by_mat(m.name)
            ]
            if not mat_indices:
                continue
            bpy.ops.object.select_all(action="DESELECT")
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            # Bake world transform & remove armature modifier
            for mod in list(obj.modifiers):
                if mod.type == "ARMATURE":
                    obj.modifiers.remove(mod)
            bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
            # Delete non-hair polygons
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.select_all(action="DESELECT")
            bpy.ops.object.mode_set(mode="OBJECT")
            for p in obj.data.polygons:
                p.select = (p.material_index not in mat_indices)
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.delete(type="FACE")
            bpy.ops.object.mode_set(mode="OBJECT")
            # Remove unused materials
            kept.append(obj)
    else:
        for obj in list(bpy.data.objects):
            if obj.type != "MESH":
                continue
            mat_names = [m.name for m in obj.data.materials if m]
            if match_fn(obj.name, mat_names):
                for mod in list(obj.modifiers):
                    if mod.type == "ARMATURE":
                        obj.modifiers.remove(mod)
                bpy.ops.object.select_all(action="DESELECT")
                obj.select_set(True)
                bpy.context.view_layer.objects.active = obj
                bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
                bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
                kept.append(obj)

    if not kept:
        print(f"ERROR: No hair meshes matched for {out_file}")
        return

    # Delete everything else
    for obj in list(bpy.data.objects):
        if obj not in kept:
            bpy.data.objects.remove(obj, do_unlink=True)

    # Shift vertices so Head bone world pos is at local origin (0,0,0)
    for obj in kept:
        obj.location -= head_pos
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        # Ensure clean hair roughness (no metallic glare)
        for m in obj.data.materials:
            if m and m.use_nodes:
                for node in m.node_tree.nodes:
                    if node.type == "BSDF_PRINCIPLED":
                        node.inputs["Metallic"].default_value = 0.0
                        if not node.inputs["Roughness"].is_linked:
                            node.inputs["Roughness"].default_value = max(0.68, node.inputs["Roughness"].default_value)

    # Compute bounding box for logging
    xs, ys, zs = [], [], []
    for obj in kept:
        for v in obj.data.vertices:
            xs.append(v.co.x)
            ys.append(v.co.y)
            zs.append(v.co.z)
    print(
        f"  exported {len(kept)} mesh(es), verts={len(xs)}, "
        f"bbox X=[{min(xs):.3f},{max(xs):.3f}] Y=[{min(ys):.3f},{max(ys):.3f}] Z=[{min(zs):.3f},{max(zs):.3f}]"
    )

    out_path = os.path.join(OUT_DIR, out_file)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(f"  saved -> {out_path} ({os.path.getsize(out_path) / 1024:.1f} KB)")


# 1. Textured modern short Asian male hair (from hero-asian-male.glb)
export_hair_from_glb(
    "hero-asian-male.glb",
    "hair-short-textured.glb",
    lambda name, mats: "hair" in name.lower() or any("hair" in m.lower() for m in mats),
)

# 2. Layered medium female hair (from npc-asian-female-sweater.glb)
export_hair_from_glb(
    "npc-asian-female-sweater.glb",
    "hair-medium-layered.glb",
    lambda name, mats: any(k in m.lower() for m in mats for k in ("hair_transparency", "scalp_transparency", "front_transparency")),
)

# 3. Elegant bun updo hair (from hero-asian-female-coat.glb)
export_hair_from_glb(
    "hero-asian-female-coat.glb",
    "hair-bun-updo.glb",
    lambda name, mats: any(k in m.lower() for m in mats for k in ("hair_tex", "boudin_tex", "front_tex", "red_transparency")),
)

# 4. Long straight hair (from athletic_man.glb)
export_hair_from_glb(
    "athletic_man.glb",
    "hair-long-straight.glb",
    match_fn=lambda n, m: False,
    separate_by_mat=lambda mname: mname.lower() == "hair",
)
