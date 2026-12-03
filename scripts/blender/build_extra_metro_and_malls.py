"""
Build 3 bespoke 1:1 Draco GLBs:
  1. sz-pingzhou-metro.glb   (深圳地铁1号线坪洲站 A口雨棚与天桥广场 — 紧邻华侨新村 & 宝安大仟里)
  2. zq-starlake-plaza.glb   (肇庆星湖一方广场·卜蜂莲花超市)
  3. mo-cunha-street.glb     (澳门氹仔官也街葡式手信商街·钜记饼家)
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


def add_cyl(name, loc, radius, depth, mat, verts=16):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc)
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


def build_sz_pingzhou_metro():
    """深圳地铁1号线坪洲站 A口标志性深铁绿白弧形玻璃雨棚 + 便民广场"""
    clear_scene()
    m_steel = make_mat("MetroSteel", (0.86, 0.88, 0.90), metallic=0.65, roughness=0.28)
    m_glass = make_mat("MetroGlass", (0.20, 0.56, 0.72), metallic=0.45, roughness=0.14)
    m_green = make_mat("Line1Green", (0.04, 0.58, 0.34), roughness=0.35)
    m_glow = make_mat("MetroGlow", (0.15, 0.92, 0.52), emission=(0.12, 0.90, 0.48), emission_strength=2.8)
    m_stone = make_mat("PlazaStone", (0.76, 0.77, 0.78), roughness=0.65)

    # Sidewalk plaza slab
    add_box("Plaza", (0, 0, 0.14), (24, 14, 0.28), m_stone)
    # Escalator glass enclosure walls
    add_box("LeftGlass", (-4.8, 0, 2.1), (0.24, 9.6, 3.8), m_glass)
    add_box("RightGlass", (4.8, 0, 2.1), (0.24, 9.6, 3.8), m_glass)
    add_box("RearWall", (0, -4.8, 2.1), (9.8, 0.3, 3.8), m_steel)
    # Iconic cantilevered SZ Metro steel roof canopy + Line 1 green fascia
    add_box("CanopyRoof", (0, 0.6, 4.35), (12.4, 12.6, 0.55), m_steel)
    add_box("Line1Stripe", (0, 6.85, 4.35), (12.6, 0.32, 0.72), m_green)
    add_box("SignTotem", (7.4, 5.2, 2.8), (0.85, 0.45, 5.2), m_green)
    add_box("SignGlow", (7.4, 5.5, 4.6), (0.72, 0.18, 0.85), m_glow)
    # Bicycle parking rail canopy on west side
    add_box("BikeShade", (-8.8, 1.5, 2.5), (4.6, 8.2, 0.22), m_steel)
    for dy in (-3.2, 3.2):
        add_cyl(f"BikePost_{dy}", (-8.8, 1.5 + dy, 1.25), 0.12, 2.5, m_steel, verts=12)
    export_glb("sz-pingzhou-metro.glb")


def build_zq_starlake_plaza():
    """肇庆星湖一方广场 · 卜蜂莲花旗舰商超"""
    clear_scene()
    m_stone = make_mat("WarmLimestone", (0.91, 0.88, 0.82), roughness=0.45)
    m_glass = make_mat("LakeGlass", (0.14, 0.44, 0.62), metallic=0.62, roughness=0.14)
    m_teal = make_mat("LotusGreen", (0.08, 0.54, 0.38), metallic=0.32, roughness=0.30)
    m_glow = make_mat("PlazaGlow", (0.55, 0.96, 0.72), emission=(0.45, 0.95, 0.68), emission_strength=2.6)

    add_box("Podium", (0, 0, 11.5), (70, 48, 23), m_stone)
    add_box("FrontGlass", (0, 24.15, 11.0), (58, 0.35, 17.5), m_glass)
    add_box("BrandFascia", (0, 24.45, 20.6), (62, 0.45, 2.4), m_teal)
    add_box("SignGlow", (0, 24.75, 20.6), (26, 0.25, 1.25), m_glow)
    add_box("EntryCanopy", (0, 27.2, 5.0), (28, 6.2, 0.5), m_teal)
    add_box("LakesideTower", (-18, -6, 44), (22, 20, 42), m_glass)
    add_box("TowerCrown", (-18, -6, 65.8), (23, 21, 1.8), m_teal)
    export_glb("zq-starlake-plaza.glb")


def build_mo_cunha_street():
    """澳门氹仔官也街 · 葡式彩色手信商街与钜记饼家"""
    clear_scene()
    m_pave = make_mat("Calcada", (0.82, 0.80, 0.76), roughness=0.62)
    m_colors = [
        make_mat("MacauMint", (0.56, 0.82, 0.68), roughness=0.48),
        make_mat("MacauYellow", (0.94, 0.78, 0.36), roughness=0.48),
        make_mat("MacauCoral", (0.90, 0.52, 0.46), roughness=0.48),
    ]
    m_white = make_mat("TrimWhite", (0.96, 0.95, 0.92), roughness=0.42)
    m_tile = make_mat("RoofTile", (0.68, 0.28, 0.18), roughness=0.58)
    m_glow = make_mat("BakeryGlow", (1.0, 0.84, 0.38), emission=(1.0, 0.80, 0.32), emission_strength=2.6)

    add_box("StreetPave", (0, 0, 0.14), (42, 22, 0.28), m_pave)
    # 3 colorful Macanese shophouse bays forming Cunha Street facade
    for i, x in enumerate((-12.5, 0.0, 12.5)):
        add_box(f"Shop_{i}", (x, -3.5, 5.2), (11.8, 9.5, 10.2), m_colors[i])
        add_box(f"Cornice_{i}", (x, -3.5, 10.5), (12.2, 10.0, 0.5), m_white)
        add_box(f"Roof_{i}", (x, -3.5, 11.4), (11.6, 9.2, 1.4), m_tile)
        add_box(f"Sign_{i}", (x, 1.55, 4.4), (8.2, 0.35, 1.15), m_glow)
        # Ground-floor arcade awning
        add_box(f"Awning_{i}", (x, 2.6, 3.6), (10.8, 2.6, 0.24), m_white)
    export_glb("mo-cunha-street.glb")


def main():
    build_sz_pingzhou_metro()
    build_zq_starlake_plaza()
    build_mo_cunha_street()
    print("3 extra metro & ZQ/MO flagship GLBs built successfully.")


if __name__ == "__main__":
    main()
