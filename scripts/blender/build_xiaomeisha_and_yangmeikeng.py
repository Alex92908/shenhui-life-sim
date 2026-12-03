"""
Build final 2 bespoke 1:1 Blender Draco GLBs to reach 59/59 (100%) GBA scenic landmark coverage:
  1. client/public/models/world/landmarks/pack100/sz-xiaomeisha-seaworld.glb
     (New Xiaomeisha Sea World — sculpted nautilus-shell pavilion + turquoise marine glass dome)
  2. client/public/models/world/landmarks/pack100/sz-yangmeikeng-mermaid-cliff.glb
     (Yangmeikeng Luzui Cliff & Mermaid Sea-Arch Cave + coastal viewing pavilion)
"""
import math
import os
import bpy

OUT_DIR = os.path.abspath("client/public/models/world/landmarks/pack100")
os.makedirs(OUT_DIR, exist_ok=True)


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


def add_cyl(name, loc, radius, depth, mat, verts=24, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def add_sphere(name, loc, radius, mat, scale=(1, 1, 1), segs=24, rings=14):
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


def export_draco(filename):
    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_apply=True,
    )
    print(f"[OK] Built {out_path} ({os.path.getsize(out_path) / 1024:.1f} KB)")


def build_xiaomeisha_seaworld():
    clear_scene()
    m_shell = make_mat("NautilusPearl", (0.94, 0.96, 0.98), metallic=0.35, roughness=0.22)
    m_glass = make_mat("OceanGlass", (0.08, 0.42, 0.68), metallic=0.72, roughness=0.14)
    m_cyan = make_mat("CyanLED", (0.20, 0.85, 0.98), emission=(0.18, 0.82, 0.98), emission_strength=2.2)
    m_plaza = make_mat("SeasideStone", (0.85, 0.83, 0.79), roughness=0.68)

    # Grand seaside terrace podium
    add_cyl("PodiumBase", (0, 0, 1.4), 26.0, 2.8, m_plaza, verts=32)
    # Main sculpted nautilus-shell dome
    add_sphere("MainNautilusDome", (0, 0, 7.5), 18.0, m_glass, scale=(1.25, 0.92, 0.62), segs=28, rings=16)
    # 7 Flowing pearl-white architectural shell ribs arcing over the dome
    for i in range(7):
        t = (i - 3) * 0.28
        ang = t * 0.55
        rx = math.sin(ang) * 7.5
        ry = (i - 3) * 3.8
        add_sphere(
            f"ShellRib_{i}",
            (rx, ry, 8.8 - abs(i - 3) * 0.65),
            16.5 - abs(i - 3) * 1.1,
            m_shell,
            scale=(1.18, 0.14, 0.62),
            segs=24,
            rings=12,
        )
    # Spiral nautilus entrance wing + glowing cyan ocean ring
    add_sphere("EntranceWing", (13.5, -8.5, 5.2), 9.5, m_shell, scale=(1.1, 0.85, 0.58), segs=20, rings=12)
    add_cyl("MarineGlowRing", (0, 0, 3.0), 22.8, 0.45, m_cyan, verts=36)
    export_draco("sz-xiaomeisha-seaworld.glb")


def build_yangmeikeng_mermaid_cliff():
    clear_scene()
    m_rock = make_mat("CoastalGranite", (0.34, 0.32, 0.29), roughness=0.88)
    m_moss = make_mat("CliffGreenery", (0.16, 0.36, 0.18), roughness=0.82)
    m_wood = make_mat("CliffBoardwalk", (0.52, 0.34, 0.18), roughness=0.72)
    m_roof = make_mat("PavilionCrimson", (0.68, 0.14, 0.12), roughness=0.48)
    m_gold = make_mat("PavilionGold", (0.92, 0.74, 0.26), metallic=0.65, roughness=0.3)

    # Left & Right sea-eroded granite cliff piers framing the iconic Mermaid Sea-Arch Cave!
    add_sphere("CliffLeft", (-11.5, 0, 7.5), 9.5, m_rock, scale=(0.95, 1.15, 1.05), segs=18, rings=12)
    add_sphere("CliffRight", (11.5, 0, 8.5), 10.5, m_rock, scale=(1.05, 1.2, 1.15), segs=18, rings=12)
    # Natural granite arch bridge spanning over the Mermaid Cave opening
    add_sphere("MermaidArchBridge", (0, 0, 14.5), 11.5, m_rock, scale=(1.35, 0.72, 0.46), segs=20, rings=12)
    # Lush coastal cliff-top greenery cap
    add_sphere("CliffCapL", (-10.0, 0.5, 15.8), 7.8, m_moss, scale=(1.1, 0.9, 0.45), segs=16, rings=10)
    add_sphere("CliffCapR", (10.5, -0.5, 17.5), 8.6, m_moss, scale=(1.15, 0.95, 0.48), segs=16, rings=10)
    # Cantilevered cliffside wooden boardwalk + viewing deck
    add_box("CliffBoardwalkDeck", (0, 9.5, 5.2), (22.0, 3.6, 0.55), m_wood)
    for px in (-9.0, -3.0, 3.0, 9.0):
        add_cyl(f"DeckPiling_{px}", (px, 10.5, 2.6), 0.32, 5.2, m_wood, verts=10)
    # Coastal Lingnan hex viewing pavilion atop the cliff
    add_cyl("PavBase", (10.5, -0.5, 20.6), 4.6, 0.8, m_wood, verts=6)
    for i in range(6):
        a = (i / 6) * math.pi * 2
        add_cyl(f"PavPillar_{i}", (10.5 + math.cos(a) * 3.4, -0.5 + math.sin(a) * 3.4, 22.8), 0.22, 3.8, m_roof, verts=8)
    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=5.4, radius2=0.25, depth=2.8, location=(10.5, -0.5, 25.8))
    roof = bpy.context.active_object
    roof.name = "PavilionRoof"
    roof.data.materials.append(m_roof)
    add_sphere("PavFinial", (10.5, -0.5, 27.4), 0.52, m_gold, segs=12, rings=8)

    export_draco("sz-yangmeikeng-mermaid-cliff.glb")


if __name__ == "__main__":
    build_xiaomeisha_seaworld()
    build_yangmeikeng_mermaid_cliff()
