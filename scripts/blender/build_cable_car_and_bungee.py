"""
Build 2 crisp, sculpted PBR Draco GLBs for GBA Scenic Attractions:
  1. client/public/models/world/vehicles/gba-panoramic-cable-car.glb
     (360° panoramic mountain gondola with beveled crimson-gold cabin, translucent glass,
      interior timber benches, curved steel hanger arm & twin-wheel cable pulley bogie)
  2. client/public/models/world/vehicles/gba-skyjump-tower-deck.glb
     (62m high-altitude observation skywalk drum + cantilevered steel-truss bungee jump
      catwalk with safety rails & glowing countdown beacon lights)
"""
import math
import os
import bpy

OUT_DIR = os.path.abspath("client/public/models/world/vehicles")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, metallic=0.0, roughness=0.4, emission=None, emission_strength=0.0, alpha=1.0):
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
        if alpha < 1.0:
            bsdf.inputs["Alpha"].default_value = alpha
            mat.blend_method = "BLEND"
    return mat


def set_smooth(obj):
    if obj.type == "MESH":
        for p in obj.data.polygons:
            p.use_smooth = True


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


def add_cyl(name, loc, radius, depth, mat, verts=20, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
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


def build_panoramic_cable_car():
    """Centered around local (0,0,0), hanger rises to z=+2.55m, seat at z=-0.82m."""
    clear_scene()
    m_crimson = make_mat("TramCrimson", (0.68, 0.09, 0.12), metallic=0.35, roughness=0.24)
    m_gold = make_mat("TramGold", (0.86, 0.68, 0.28), metallic=0.72, roughness=0.22)
    m_steel = make_mat("CableSteel", (0.32, 0.36, 0.42), metallic=0.82, roughness=0.26)
    m_chrome = make_mat("Chrome", (0.84, 0.87, 0.90), metallic=0.88, roughness=0.18)
    m_wood = make_mat("BenchWood", (0.52, 0.32, 0.16), roughness=0.58)
    m_glass = make_mat("CrystalGlass", (0.72, 0.90, 0.98), metallic=0.2, roughness=0.06, alpha=0.28)
    m_led = make_mat("CabinWarmLED", (1.0, 0.90, 0.62), emission=(1.0, 0.88, 0.55), emission_strength=2.2)

    # Lower rounded skirt body + crystal floor deck
    add_box("LowerSkirt", (0, 0, -0.78), (2.28, 3.25, 0.64), m_crimson, bevel=0.14)
    add_box("GoldBelt", (0, 0, -0.44), (2.32, 3.30, 0.08), m_gold, bevel=0.02)
    # 4 Corner curved mullions + 360° panoramic crystal glass shell
    for sx in (-1.04, 1.04):
        for sy in (-1.48, 1.48):
            add_cyl(f"CornerPillar_{sx}_{sy}", (sx, sy, 0.22), 0.055, 1.38, m_steel, verts=12)
    add_box("PanoramicGlass", (0, 0, 0.22), (2.18, 3.06, 1.24), m_glass, bevel=0.08)
    # Sculpted curved aerodynamic roof cap + interior warm dome LED
    add_box("RoofCap", (0, 0, 0.96), (2.26, 3.22, 0.28), m_crimson, bevel=0.12)
    add_box("RoofLED", (0, 0, 0.80), (0.95, 1.65, 0.05), m_led)
    # Interior twin wooden benches (clear center aisle)
    for sy in (-1.05, 1.05):
        add_box(f"Bench_{sy}", (0, sy, -0.58), (1.75, 0.46, 0.10), m_wood, bevel=0.03)
    # Overhead curved tubular hanger yoke + dual-sheave cable pulley bogie
    add_cyl("HangerStem", (0, 0, 1.72), 0.075, 1.48, m_steel, verts=14)
    add_box("PulleyBeam", (0, 0, 2.48), (0.30, 1.65, 0.22), m_steel, bevel=0.04)
    for py in (-0.58, 0.58):
        add_cyl(f"SheaveWheel_{py}", (0, py, 2.52), 0.24, 0.12, m_chrome, verts=18, rot=(0, math.pi / 2, 0))
    export_glb("gba-panoramic-cable-car.glb")


def build_skyjump_tower_deck():
    """62m High-Altitude Skywalk Observation Drum + Cantilevered Bungee Jump Catwalk."""
    clear_scene()
    m_concrete = make_mat("TowerCore", (0.86, 0.88, 0.91), metallic=0.15, roughness=0.42)
    m_steel = make_mat("TrussSteel", (0.20, 0.25, 0.32), metallic=0.80, roughness=0.26)
    m_glass = make_mat("SkyDrumGlass", (0.14, 0.44, 0.68), metallic=0.55, roughness=0.12, alpha=0.55)
    m_orange = make_mat("JumpOrange", (0.94, 0.32, 0.08), metallic=0.25, roughness=0.32)
    m_cyan = make_mat("SkyLED", (0.25, 0.86, 1.0), emission=(0.22, 0.84, 1.0), emission_strength=2.6)
    m_gold = make_mat("WarnGlow", (1.0, 0.78, 0.22), emission=(1.0, 0.75, 0.18), emission_strength=2.8)

    # Tapered ribbed architectural tower shaft (z = 0 -> 62m)
    add_cyl("CoreShaft", (0, 0, 31.0), 1.45, 62.0, m_concrete, verts=18)
    for i in range(6):
        a = i * math.pi / 3
        add_box(f"ShaftRib_{i}", (math.cos(a) * 1.52, math.sin(a) * 1.52, 31.0), (0.28, 0.28, 61.5), m_steel, rot=(0, 0, a))

    # Multi-tier 62m Skywalk Observation Pod (drum + overhanging glass crown + glowing halo rings)
    add_cyl("PodUnderbelly", (0, 0, 58.6), 5.6, 1.6, m_steel, verts=28)
    add_cyl("PodGlassDrum", (0, 0, 60.6), 5.8, 2.6, m_glass, verts=28)
    add_cyl("PodSkyDeck", (0, 0, 62.0), 6.2, 0.55, m_concrete, verts=28)
    add_cyl("PodHaloBot", (0, 0, 59.3), 5.95, 0.24, m_cyan, verts=28)
    add_cyl("PodHaloTop", (0, 0, 62.3), 6.32, 0.22, m_cyan, verts=28)
    # Outer glass safety guardrail around the 62m skywalk
    add_cyl("SkywalkRail", (0, 0, 62.85), 6.08, 1.05, m_glass, verts=28)

    # Cantilevered Bungee Jump Catwalk projecting to Three.js +Z (Blender -Y = -7.4m!)
    add_box("JumpDeck", (0, -5.2, 62.15), (1.85, 5.2, 0.26), m_orange, bevel=0.04)
    for side in (-0.88, 0.88):
        add_box(f"JumpRail_{side}", (side, -5.2, 62.85), (0.08, 5.1, 0.95), m_steel)
        add_box(f"JumpLED_{side}", (side, -5.2, 62.32), (0.06, 5.0, 0.08), m_gold)
    # Overhead steel bungee gantry arch at the jump ledge tip (Blender y = -7.2 -> Three.js z = +7.2)
    for side in (-0.95, 0.95):
        add_cyl(f"GantryPost_{side}", (side, -7.2, 63.4), 0.10, 2.5, m_steel, verts=12)
    add_box("GantryCross", (0, -7.2, 64.65), (2.2, 0.28, 0.26), m_orange, bevel=0.04)
    add_box("CountdownBeacon", (0, -7.35, 64.65), (1.4, 0.12, 0.18), m_gold)

    export_glb("gba-skyjump-tower-deck.glb")


def main():
    build_panoramic_cable_car()
    build_skyjump_tower_deck()
    print("Built panoramic cable car & skyjump tower deck GLBs.")


if __name__ == "__main__":
    main()
