"""
Build 2 crisp, sculpted PBR Draco GLBs for Hong Kong Disneyland Scenic Attraction:
  1. client/public/models/world/vehicles/gba-royal-carousel-horse.glb
     (Sculpted prancing white carousel steed with arched neck, head, ears, flowing gold mane & tail,
      4 prancing legs with gold hooves, and ornate crimson-and-gold royal saddle)
  2. client/public/models/world/vehicles/gba-parade-float.glb
     (Royal fairy-tale golden parade float with beveled chassis, gilded carriage wheels,
      fairytale spire turret, glowing starlight arch & festive LED trim)
"""
import math
import os
import bpy

OUT_DIR = os.path.abspath("client/public/models/world/vehicles")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, metallic=0.0, roughness=0.4, emission=None, emission_strength=0.0):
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


def add_sphere(name, loc, radius, mat, scale=(1, 1, 1), rot=(0, 0, 0), segs=18, rings=12):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=radius, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def add_cyl(name, loc, radius, depth, mat, verts=16, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def add_cone(name, loc, r1, r2, depth, mat, verts=16, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def add_box(name, loc, size, mat, rot=(0, 0, 0), bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if bevel > 0:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.data.materials.append(mat)
    if bevel > 0:
        set_smooth(obj)
    return obj


def add_torus(name, loc, maj_r, min_r, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(
        major_segments=24, minor_segments=10,
        major_radius=maj_r, minor_radius=min_r,
        location=loc, rotation=rot,
    )
    obj = bpy.context.active_object
    obj.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def export_glb(filename):
    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_materials="EXPORT",
        export_yup=True,
    )
    print(f"[OK] {filename} ({os.path.getsize(out_path)/1024:.1f} KB)")


def build_royal_carousel_horse():
    """Facing Three.js +Z (Blender -Y), centered around torso origin (0, 0, 0)."""
    clear_scene()
    m_ivory = make_mat("HorseIvory", (0.98, 0.96, 0.92), metallic=0.14, roughness=0.22)
    m_gold = make_mat("RoyalGold", (0.92, 0.72, 0.24), metallic=0.82, roughness=0.20)
    m_crimson = make_mat("RoyalCrimson", (0.82, 0.14, 0.32), metallic=0.18, roughness=0.36)
    m_bridle = make_mat("GoldBridle", (0.95, 0.80, 0.30), metallic=0.75, roughness=0.25)

    # Sculpted barrel torso + chest + croup
    add_sphere("Torso", (0, 0, 0), 0.32, m_ivory, scale=(0.76, 1.95, 0.88))
    add_sphere("Chest", (0, -0.44, 0.06), 0.27, m_ivory, scale=(0.82, 1.05, 0.96))
    add_sphere("Croup", (0, 0.48, 0.04), 0.28, m_ivory, scale=(0.82, 1.12, 0.94))

    # Arched neck + sculpted head + muzzle + twin ears + golden bridle
    add_cone("Neck", (0, -0.58, 0.38), 0.20, 0.12, 0.64, m_ivory, rot=(-0.38, 0, 0))
    add_sphere("HeadCranium", (0, -0.72, 0.68), 0.15, m_ivory, scale=(0.82, 1.15, 0.95))
    add_cone("Muzzle", (0, -0.90, 0.60), 0.11, 0.068, 0.34, m_ivory, rot=(1.18, 0, 0))
    for side in (-1, 1):
        add_cone(f"Ear_{side}", (side * 0.08, -0.68, 0.84), 0.038, 0.008, 0.14, m_ivory, rot=(-0.15, side * 0.15, 0))
    add_torus("BridleRing", (0, -0.84, 0.62), 0.11, 0.016, m_bridle, rot=(0.45, 0, 0))

    # Flowing golden mane & swept tail
    for i in range(4):
        add_sphere(f"Mane_{i}", (0, -0.46 - i * 0.06, 0.24 + i * 0.15), 0.095, m_gold, scale=(0.55, 1.15, 1.0))
    add_cone("TailUpper", (0, 0.78, -0.04), 0.09, 0.14, 0.45, m_gold, rot=(-0.62, 0, 0))
    add_cone("TailLower", (0, 0.92, -0.34), 0.13, 0.03, 0.48, m_gold, rot=(-0.22, 0, 0))

    # 4 Articulated Prancing Legs + Gilded Hooves
    # Front legs raised in prancing pose
    for side, lift in ((-1, 0.58), (1, 0.28)):
        add_cyl(f"FLegUp_{side}", (side * 0.16, -0.50, -0.26), 0.068, 0.42, m_ivory, verts=12, rot=(-lift, 0, 0))
        add_cyl(f"FLegLow_{side}", (side * 0.16, -0.62 - lift * 0.14, -0.56 + lift * 0.12), 0.048, 0.38, m_ivory, verts=12, rot=(0.35, 0, 0))
        add_cyl(f"FHoof_{side}", (side * 0.16, -0.68 - lift * 0.14, -0.74 + lift * 0.12), 0.056, 0.09, m_gold, verts=12)
    # Hind legs braced
    for side, kick in ((-1, 0.24), (1, -0.10)):
        add_cyl(f"HLegUp_{side}", (side * 0.17, 0.50, -0.28), 0.078, 0.46, m_ivory, verts=12, rot=(kick, 0, 0))
        add_cyl(f"HLegLow_{side}", (side * 0.17, 0.56 + kick * 0.12, -0.62), 0.050, 0.42, m_ivory, verts=12, rot=(-0.18, 0, 0))
        add_cyl(f"HHoof_{side}", (side * 0.17, 0.58 + kick * 0.12, -0.82), 0.058, 0.09, m_gold, verts=12)

    # Ornate Royal Crimson Saddle + Gold Trim Blanket
    add_sphere("SaddleBlanket", (0, 0.02, 0.16), 0.30, m_crimson, scale=(0.90, 1.15, 0.52))
    add_box("SaddleSeat", (0, 0.02, 0.27), (0.36, 0.44, 0.10), m_gold, bevel=0.04)

    export_glb("gba-royal-carousel-horse.glb")


def build_parade_float():
    """Sculpted Fairy-Tale Golden Castle Parade Float."""
    clear_scene()
    m_pink = make_mat("FloatRose", (0.94, 0.42, 0.66), metallic=0.22, roughness=0.30)
    m_gold = make_mat("FloatGold", (0.94, 0.74, 0.24), metallic=0.80, roughness=0.20)
    m_ivory = make_mat("CastleIvory", (0.97, 0.95, 0.91), roughness=0.38)
    m_blue = make_mat("SpireRoyalBlue", (0.16, 0.38, 0.84), metallic=0.35, roughness=0.24)
    m_glow = make_mat("StarlightGlow", (1.0, 0.92, 0.56), emission=(1.0, 0.88, 0.45), emission_strength=2.8)

    # Tiered beveled royal parade chassis + 4 gilded carriage wheels
    add_box("BaseDeck", (0, 0, 0.92), (3.85, 7.8, 1.05), m_pink, bevel=0.14)
    add_box("GoldTrim", (0, 0, 1.52), (4.05, 8.0, 0.22), m_gold, bevel=0.05)
    add_box("UpperStage", (0, 0.4, 1.88), (3.1, 5.2, 0.52), m_ivory, bevel=0.10)
    for sx in (-1.92, 1.92):
        for sy in (-2.4, 2.4):
            add_cyl(f"Wheel_{sx}_{sy}", (sx, sy, 0.55), 0.55, 0.24, m_gold, verts=20, rot=(0, math.pi / 2, 0))
            add_cyl(f"WheelHub_{sx}_{sy}", (sx * 1.04, sy, 0.55), 0.22, 0.26, m_glow, verts=12, rot=(0, math.pi / 2, 0))

    # Fairytale Castle Turret + Twin Side Turrets + Glowing Starlight Arch
    add_cyl("MainTurret", (0, 0.8, 3.6), 1.15, 3.2, m_ivory, verts=20)
    add_cone("MainSpire", (0, 0.8, 6.45), 1.35, 0.08, 2.7, m_blue, verts=20)
    add_sphere("SpireFinial", (0, 0.8, 7.9), 0.22, m_gold)
    for side in (-1, 1):
        add_cyl(f"SideTurret_{side}", (side * 1.35, 1.6, 3.0), 0.52, 2.2, m_ivory, verts=14)
        add_cone(f"SideSpire_{side}", (side * 1.35, 1.6, 4.8), 0.64, 0.05, 1.5, m_blue, verts=14)
    # Glowing Golden Fairy Archway at the bow of the float
    add_torus("StarArch", (0, -2.0, 2.85), 1.55, 0.14, m_glow, rot=(math.pi / 2, 0, 0))
    add_sphere("BowCrownStar", (0, -2.0, 4.48), 0.28, m_glow)

    export_glb("gba-parade-float.glb")


def main():
    build_royal_carousel_horse()
    build_parade_float()
    print("Built sculpted Disneyland carousel horse & parade float GLBs.")


if __name__ == "__main__":
    main()
