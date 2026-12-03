"""
Build bespoke 1:1 Blender Draco GLB for Hong Kong Lantau Island:
  - client/public/models/world/landmarks/pack100/hk-big-buddha.glb
    (34m Bronze Tian Tan Big Buddha seated on a 3-tier lotus stone altar & grand granite stairway)
"""
import math
import os
import bpy

OUT_PATH = os.path.abspath("client/public/models/world/landmarks/pack100/hk-big-buddha.glb")
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, metallic=0.0, roughness=0.45, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
        if emission is not None and emission_strength > 0:
            bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def set_smooth(obj):
    if obj.type == "MESH":
        for p in obj.data.polygons:
            p.use_smooth = True


def add_cyl(name, loc, radius, depth, mat, verts=24):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def add_sphere(name, loc, radius, mat, scale=(1, 1, 1), segs=22, rings=14):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=radius, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def add_box(name, loc, size, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.data.materials.append(mat)
    return obj


def build_big_buddha():
    clear_scene()
    m_stone = make_mat("GraniteAltar", (0.82, 0.80, 0.76), roughness=0.68)
    m_bronze = make_mat("PatinaBronze", (0.24, 0.28, 0.25), metallic=0.72, roughness=0.38)
    m_gold = make_mat("LotusGold", (0.88, 0.70, 0.28), metallic=0.78, roughness=0.26)
    m_glow = make_mat("AltarHalo", (1.0, 0.86, 0.45), emission=(1.0, 0.82, 0.38), emission_strength=2.2)

    # 3-Tier Octagonal Granite Altar Base + Grand Stairway
    add_cyl("AltarTier1", (0, 0, 2.0), 16.0, 4.0, m_stone, verts=8)
    add_cyl("AltarTier2", (0, 0, 5.2), 12.5, 2.8, m_stone, verts=8)
    add_cyl("AltarTier3", (0, 0, 7.8), 9.6, 2.4, m_stone, verts=8)
    add_box("GrandStairs", (0, 14.5, 3.2), (6.4, 14.0, 1.2), m_stone, rot=(0.42, 0, 0))

    # Sculpted Bronze Lotus Throne (12 petals ring)
    add_cyl("LotusPedestal", (0, 0, 10.2), 7.4, 2.6, m_bronze, verts=24)
    for i in range(12):
        a = (i / 12) * math.pi * 2
        add_sphere(f"Petal_{i}", (math.cos(a) * 6.8, math.sin(a) * 6.8, 11.4), 1.8, m_gold, scale=(0.8, 1.3, 1.1), segs=12, rings=8)

    # Monumental Seated Bronze Buddha Silhouette (total height ~34m)
    add_sphere("SeatedLegs", (0, 0, 13.8), 6.2, m_bronze, scale=(1.15, 0.82, 0.52))
    add_sphere("TorsoRobe", (0, -0.4, 19.8), 5.0, m_bronze, scale=(1.05, 0.78, 1.35))
    add_sphere("Shoulders", (0, -0.4, 24.4), 4.8, m_bronze, scale=(1.18, 0.65, 0.58))
    add_sphere("Head", (0, -0.2, 29.2), 2.75, m_bronze, scale=(0.95, 1.0, 1.15))
    add_sphere("Ushnisha", (0, -0.2, 32.5), 1.25, m_bronze, scale=(1.0, 1.0, 0.82))
    # Subtle golden halo behind head
    add_cyl("SacredHalo", (0, -2.6, 29.5), 4.6, 0.18, m_glow, verts=28)

    bpy.ops.export_scene.gltf(
        filepath=OUT_PATH,
        export_format="GLB",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_materials="EXPORT",
        export_yup=True,
    )
    print(f"[OK] Built hk-big-buddha.glb ({os.path.getsize(OUT_PATH)/1024:.1f} KB)")


if __name__ == "__main__":
    build_big_buddha()
