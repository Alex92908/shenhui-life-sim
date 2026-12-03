"""
Build 4 additional flagship GBA supermarkets/malls & scenic landmarks:
  - sz-costco-longhua.glb (深圳龙华开市客 Costco 旗舰仓储会员店)
  - gz-sams-panyu.glb (广州番禺山姆会员商店)
  - hk-harbour-city.glb (香港尖沙咀海港城 · City'super 旗舰商超)
  - zq-starlake-pier.glb (肇庆七星岩星湖游船古韵码头)
"""
import os
import bpy

OUT_DIR = os.path.abspath("client/public/models/world/landmarks/pack100")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, metallic=0.0, roughness=0.5, emission=None, emission_strength=0.0):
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


def add_box(name, loc, size, mat):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    return obj


def add_cyl(name, loc, radius, depth, mat, verts=20):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    return obj


def add_cone(name, loc, r1, r2, depth, mat, verts=8):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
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


def build_warehouse_club(filename, w, d, h, wall_c, stripe_c, glow_c):
    clear_scene()
    m_wall = make_mat("Wall", wall_c, metallic=0.1, roughness=0.48)
    m_stripe = make_mat("Stripe", stripe_c, metallic=0.35, roughness=0.32)
    m_glass = make_mat("Glass", (0.14, 0.42, 0.64), metallic=0.6, roughness=0.14)
    m_glow = make_mat("Glow", glow_c, emission=glow_c, emission_strength=2.6)
    m_roof = make_mat("Roof", (0.20, 0.22, 0.25), roughness=0.72)

    add_box("Body", (0, 0, h * 0.5), (w, d, h), m_wall)
    add_box("Roof", (0, 0, h + 0.2), (w * 0.96, d * 0.96, 0.4), m_roof)
    add_box("BrandBand", (0, d * 0.5 + 0.25, h - 2.0), (w * 0.95, 0.4, 2.6), m_stripe)
    add_box("LogoGlow", (0, d * 0.5 + 0.55, h - 2.0), (w * 0.34, 0.25, 1.4), m_glow)
    add_box("FrontGlass", (0, d * 0.5 + 0.12, 3.8), (w * 0.56, 0.25, 6.8), m_glass)
    add_box("Canopy", (0, d * 0.5 + 3.4, 5.2), (w * 0.52, 6.5, 0.55), m_stripe)
    for sx in (-w * 0.22, 0, w * 0.22):
        add_cyl(f"Col_{sx:.1f}", (sx, d * 0.5 + 6.0, 2.6), 0.32, 5.2, m_wall, verts=12)
    export_glb(filename)


def build_hk_harbour_city():
    clear_scene()
    m_stone = make_mat("HarbourStone", (0.92, 0.90, 0.86), metallic=0.12, roughness=0.38)
    m_glass = make_mat("VictoriaGlass", (0.12, 0.46, 0.68), metallic=0.68, roughness=0.12)
    m_gold = make_mat("LuxuryGold", (0.86, 0.68, 0.28), metallic=0.72, roughness=0.22)
    m_glow = make_mat("HarbourLED", (1.0, 0.92, 0.62), emission=(1.0, 0.90, 0.55), emission_strength=2.8)

    # Long waterfront ocean-terminal luxury mall wing
    add_box("MainWing", (0, 0, 12.0), (96, 42, 24), m_stone)
    add_box("WaterfrontGlass", (0, 21.15, 11.5), (86, 0.35, 18.5), m_glass)
    add_box("GoldRibbon", (0, 21.35, 21.8), (88, 0.45, 1.4), m_gold)
    add_box("SignGlow", (0, 21.65, 22.0), (32, 0.28, 1.0), m_glow)
    # 2 Flagship commercial office towers above Harbour City
    for side in (-1, 1):
        add_box(f"Tower_{side}", (side * 24, -4, 48), (22, 22, 52), m_glass)
        add_box(f"Crown_{side}", (side * 24, -4, 74.8), (23, 23, 1.8), m_gold)
    export_glb("hk-harbour-city.glb")


def build_zq_starlake_pier():
    clear_scene()
    m_wood = make_mat("PierWood", (0.46, 0.28, 0.16), roughness=0.70)
    m_crimson = make_mat("LingnanRed", (0.64, 0.12, 0.12), roughness=0.45)
    m_tile = make_mat("JadeTile", (0.14, 0.42, 0.34), metallic=0.18, roughness=0.38)
    m_stone = make_mat("MarbleDeck", (0.86, 0.85, 0.82), roughness=0.58)
    m_glow = make_mat("LanternGlow", (1.0, 0.82, 0.36), emission=(1.0, 0.78, 0.30), emission_strength=2.6)

    # Lakeside stone terrace + wooden cruise boat jetty
    add_box("StoneTerrace", (0, -3, 0.35), (28, 14, 0.7), m_stone)
    add_box("BoatJetty", (0, 10, 0.3), (10, 16, 0.45), m_wood)
    # Double-eave Lingnan lakeside embarkation pavilion
    for dx in (-4.5, 4.5):
        for dy in (-4.5, 4.5):
            add_cyl(f"P_{dx}_{dy}", (dx, -3 + dy, 3.0), 0.28, 5.4, m_crimson, verts=12)
    add_cone("RoofLower", (0, -3, 6.4), 8.2, 3.2, 2.0, m_tile, verts=8)
    add_cone("RoofUpper", (0, -3, 8.2), 4.6, 0.3, 1.8, m_tile, verts=8)
    # 4 Warm lantern posts along the cruise jetty
    for sx in (-4.2, 4.2):
        for sy in (5.0, 14.5):
            add_cyl(f"LP_{sx}_{sy}", (sx, sy, 1.8), 0.12, 3.2, m_crimson, verts=10)
            add_box(f"LG_{sx}_{sy}", (sx, sy, 3.6), (0.55, 0.55, 0.7), m_glow)
    export_glb("zq-starlake-pier.glb")


def main():
    build_warehouse_club("sz-costco-longhua.glb", 82, 58, 18, (0.90, 0.91, 0.93), (0.82, 0.12, 0.18), (1.0, 0.35, 0.35))
    build_warehouse_club("gz-sams-panyu.glb", 80, 56, 18, (0.89, 0.91, 0.94), (0.06, 0.44, 0.78), (0.38, 0.86, 1.0))
    build_hk_harbour_city()
    build_zq_starlake_pier()
    print("4 extra flagship mall & scenic GLBs built successfully.")


if __name__ == "__main__":
    main()
