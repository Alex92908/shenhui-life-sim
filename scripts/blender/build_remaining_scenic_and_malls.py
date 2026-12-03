"""
Build remaining GBA 11-city bespoke 1:1 Scenic Landmarks (5) + Flagship Malls & Supermarkets (9)
as lightweight, crisp PBR Draco-compressed GLBs in `client/public/models/world/landmarks/pack100/`.

Run:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_remaining_scenic_and_malls.py
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector

OUT_DIR = os.path.abspath("client/public/models/world/landmarks/pack100")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, metallic=0.0, roughness=0.5, emission=None, emission_strength=0.0, alpha=1.0):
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


def add_box(name, loc, size, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.data.materials.append(mat)
    return obj


def add_cyl(name, loc, radius, depth, mat, verts=24, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.data.materials.append(mat)
    return obj


def add_cone(name, loc, r1, r2, depth, mat, verts=24):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    return obj


def add_sphere(name, loc, radius, mat, scale=(1, 1, 1), segs=20, rings=12):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=radius, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    return obj


def export_draco_glb(filename):
    out_path = os.path.join(OUT_DIR, filename)
    # Join nothing destructively, just export all mesh objects with Draco level 6
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_materials="EXPORT",
        export_yup=True,
    )
    kb = os.path.getsize(out_path) / 1024.0
    print(f"[OK] {filename} ({kb:.1f} KB)")


def add_mall_facade_fins(width, depth, height, mat_fin, mat_glow, z_front, count=9):
    """Crisp vertical architectural louver fins + illuminated entrance portal canopy."""
    step = width / (count + 1)
    for i in range(1, count + 1):
        x = -width / 2 + i * step
        add_box(f"Fin_{i}", (x, z_front, height * 0.52), (0.36, 0.72, height * 0.88), mat_fin)
    # Entrance glass canopy + glowing header fascia
    add_box("Canopy", (0, z_front + 2.6, 5.2), (width * 0.36, 5.2, 0.42), mat_fin)
    add_box("SignGlow", (0, z_front + 0.55, height - 2.2), (width * 0.44, 0.35, 1.55), mat_glow)


# ==============================================================================
# A. 5 REMAINING SCENIC LANDMARKS (Closing 100% of GBA 46 Scenic Spots)
# ==============================================================================

def build_mo_hac_sa_beach():
    """澳门黑沙海滩：葡式黄白海滨拱廊 + 彩色度假拱门 + 木栈道 + 海滨烧烤亭"""
    clear_scene()
    m_sand = make_mat("BlackSand", (0.14, 0.14, 0.15), roughness=0.92)
    m_wood = make_mat("Boardwalk", (0.48, 0.31, 0.18), roughness=0.72)
    m_ochre = make_mat("MacauOchre", (0.86, 0.68, 0.32), roughness=0.55)
    m_white = make_mat("MacauWhite", (0.94, 0.93, 0.90), roughness=0.45)
    m_tile = make_mat("Terracotta", (0.68, 0.28, 0.18), roughness=0.62)
    m_teal = make_mat("PortugueseTeal", (0.11, 0.48, 0.52), roughness=0.42)
    m_glow = make_mat("WarmLantern", (1.0, 0.86, 0.52), emission=(1.0, 0.82, 0.45), emission_strength=2.2)

    # Dark volcanic sand terrace & raised timber boardwalk
    add_box("SandBase", (0, 0, 0.12), (42, 26, 0.24), m_sand)
    add_box("TimberDeck", (0, 2.5, 0.32), (38, 11, 0.24), m_wood)

    # Portuguese colonial beachfront pavilion (5-bay colonnade)
    add_box("PavilionRear", (0, -4.5, 3.2), (24, 5.2, 6.0), m_ochre)
    add_box("PavilionTrim", (0, -4.5, 6.35), (24.6, 5.8, 0.45), m_white)
    # Pitched terracotta roof
    add_cone("PavilionRoof", (0, -4.5, 7.8), 14.5, 4.0, 2.5, m_tile, verts=4)
    # Colonnade arches in front
    for ix in range(-2, 3):
        x = ix * 4.6
        add_cyl(f"Col_{ix}", (x, -1.2, 2.6), 0.36, 4.8, m_white, verts=16)
        add_box(f"Shutter_{ix}", (x, -1.85, 3.0), (1.4, 0.15, 2.2), m_teal)
    add_box("ColBeam", (0, -1.2, 5.15), (20.4, 0.95, 0.65), m_white)
    add_box("BeachSign", (0, -0.7, 5.8), (8.6, 0.25, 0.85), m_glow)

    # Seaside BBQ gazebos on east & west flanks
    for side in (-1, 1):
        gx = side * 14.5
        add_box(f"GazeboDeck_{side}", (gx, 3.0, 0.45), (6.2, 6.2, 0.3), m_wood)
        for dx in (-2.5, 2.5):
            for dy in (-2.5, 2.5):
                add_cyl(f"GP_{side}_{dx}_{dy}", (gx + dx, 3.0 + dy, 2.0), 0.16, 3.1, m_white, verts=12)
        add_cone(f"GRoof_{side}", (gx, 3.0, 4.35), 4.8, 0.4, 1.8, m_tile, verts=4)
        add_cyl(f"BBQ_{side}", (gx, 3.0, 1.05), 0.72, 1.0, m_sand, verts=16)
        add_sphere(f"Ember_{side}", (gx, 3.0, 1.55), 0.38, m_glow, scale=(1, 1, 0.35))

    export_draco_glb("mo-hac-sa-beach.glb")


def build_sz_bay_glory_plaza():
    """深圳欢乐港湾·滨海演艺中心（湾区之声）与前海海滨水幕商业广场"""
    clear_scene()
    m_shell = make_mat("PearlShell", (0.92, 0.94, 0.97), metallic=0.22, roughness=0.24)
    m_glass = make_mat("SeaGlass", (0.14, 0.46, 0.66), metallic=0.55, roughness=0.14)
    m_stone = make_mat("GranitePlaza", (0.72, 0.74, 0.76), roughness=0.62)
    m_water = make_mat("FountainPool", (0.08, 0.56, 0.78), metallic=0.15, roughness=0.08)
    m_glow = make_mat("CyanLED", (0.35, 0.85, 1.0), emission=(0.25, 0.82, 1.0), emission_strength=2.6)

    # Grand seaside podium + reflecting water pool
    add_box("PlazaDeck", (0, 0, 0.25), (68, 44, 0.5), m_stone)
    add_box("WaterMirror", (0, 13.5, 0.56), (44, 12, 0.14), m_water)

    # Sculptural "Bay Opera / 湾区之声" twin flowing wave shells
    add_sphere("ShellMain", (-6, -4, 1.5), 18.0, m_shell, scale=(1.55, 0.88, 0.78), segs=28, rings=16)
    add_sphere("ShellSecondary", (16, -2, 1.2), 13.0, m_shell, scale=(1.25, 0.78, 0.65), segs=24, rings=14)
    # Recessed curtain-wall atrium face
    add_box("AtriumGlass", (2, 5.2, 6.2), (38, 4.2, 11.4), m_glass)
    # Glowing wave contour ribs
    for i in range(-3, 4):
        add_box(f"WaveRib_{i}", (i * 5.2, 7.5, 6.4), (0.35, 0.65, 11.8), m_shell)
    add_box("HeaderRibbon", (2, 7.8, 12.2), (32, 0.45, 0.85), m_glow)
    # Fountain light columns
    for fx in (-14, -7, 0, 7, 14):
        add_cyl(f"Jet_{fx}", (fx, 13.5, 3.2), 0.22, 5.4, m_glow, verts=12)

    export_draco_glb("sz-bay-glory-plaza.glb")


def build_mo_tower_plaza():
    """澳门旅游塔海滨蹦极广场与玻璃观海栈道"""
    clear_scene()
    m_stone = make_mat("MacauCalçada", (0.82, 0.80, 0.76), roughness=0.58)
    m_steel = make_mat("TowerSteel", (0.76, 0.79, 0.84), metallic=0.72, roughness=0.28)
    m_glass = make_mat("SkyGlass", (0.28, 0.68, 0.92), metallic=0.35, roughness=0.12)
    m_red = make_mat("BungeeRed", (0.84, 0.18, 0.20), roughness=0.38)
    m_glow = make_mat("GoldGlow", (1.0, 0.84, 0.36), emission=(1.0, 0.80, 0.28), emission_strength=2.5)

    # Circular waterfront plaza + arrival pavilion
    add_cyl("PlazaDisc", (0, 0, 0.25), 24.0, 0.5, m_stone, verts=32)
    add_box("ArrivalHall", (0, -10.5, 4.2), (28, 10, 7.8), m_glass)
    add_box("ArrivalRoof", (0, -10.5, 8.4), (31, 12.5, 0.75), m_steel)
    # Skyjump landing pad target rings
    add_cyl("LandingPadOuter", (0, 9.5, 0.56), 6.2, 0.16, m_red, verts=28)
    add_cyl("LandingPadInner", (0, 9.5, 0.64), 3.4, 0.12, m_glow, verts=24)
    # Panoramic glass viewing pier ribs
    for sx in (-12, -6, 0, 6, 12):
        add_box(f"ArchRib_{sx}", (sx, -4.5, 4.4), (0.45, 2.2, 8.4), m_steel)
    add_box("BungeeSign", (0, -5.2, 8.9), (14, 0.35, 1.0), m_glow)

    export_draco_glb("mo-tower-plaza.glb")


def build_zh_lovers_pavilion():
    """珠海情侣路·海滨观景长廊与浪漫灯塔亭"""
    clear_scene()
    m_white = make_mat("CoastalWhite", (0.95, 0.96, 0.98), roughness=0.38)
    m_wood = make_mat("PierWood", (0.55, 0.38, 0.24), roughness=0.68)
    m_blue = make_mat("OceanBlue", (0.12, 0.45, 0.72), metallic=0.25, roughness=0.22)
    m_glow = make_mat("LighthouseGlow", (1.0, 0.92, 0.62), emission=(1.0, 0.88, 0.52), emission_strength=3.0)

    add_box("PromenadeDeck", (0, 0, 0.28), (36, 14, 0.56), m_wood)
    # Curved white coastal sail pergola
    for i in range(-3, 4):
        x = i * 4.5
        add_cyl(f"SailPost_{i}", (x, -2.5, 2.8), 0.22, 5.2, m_white, verts=12)
    add_box("PergolaBeam", (0, -2.5, 5.4), (29, 3.2, 0.35), m_white)
    # Iconic romantic coastal lighthouse tower on east end
    add_cyl("LighthouseBase", (13.5, 1.5, 2.2), 3.2, 4.0, m_white, verts=20)
    add_cone("LighthouseShaft", (13.5, 1.5, 9.2), 2.5, 1.5, 10.5, m_white, verts=20)
    add_cyl("LighthouseBand", (13.5, 1.5, 9.5), 2.15, 1.8, m_blue, verts=20)
    add_cyl("LanternRoom", (13.5, 1.5, 15.6), 1.45, 2.2, m_glow, verts=16)
    add_cone("LanternCap", (13.5, 1.5, 17.6), 1.9, 0.15, 2.0, m_blue, verts=16)

    export_draco_glb("zh-lovers-pavilion.glb")


def build_sz_dameisha_wish_tower():
    """深圳大梅沙愿望塔与海滨天使翼观景台"""
    clear_scene()
    m_white = make_mat("TowerWhite", (0.94, 0.95, 0.97), metallic=0.18, roughness=0.30)
    m_glass = make_mat("SeaGlass", (0.16, 0.54, 0.78), metallic=0.5, roughness=0.14)
    m_gold = make_mat("SunGold", (0.92, 0.72, 0.28), metallic=0.72, roughness=0.25)
    m_glow = make_mat("CyanHalo", (0.38, 0.88, 1.0), emission=(0.35, 0.88, 1.0), emission_strength=2.4)

    # Beachfront stepped platform
    add_cyl("BasePlaza", (0, 0, 0.35), 14.0, 0.7, m_white, verts=28)
    # Slender Wish Tower shaft + observation pod
    add_cyl("TowerShaft", (0, 0, 14.5), 2.8, 28.0, m_white, verts=20)
    add_cyl("TowerGlassStrip", (0, 2.5, 14.5), 0.75, 26.0, m_glass, verts=12)
    add_cyl("ObsPod", (0, 0, 27.5), 6.2, 4.2, m_glass, verts=24)
    add_cyl("ObsRingTop", (0, 0, 29.8), 6.6, 0.65, m_white, verts=24)
    add_cyl("ObsRingBot", (0, 0, 25.2), 6.6, 0.65, m_glow, verts=24)
    add_cone("TowerSpire", (0, 0, 35.5), 1.4, 0.12, 11.0, m_gold, verts=16)
    # Twin sculptural coastal wings flanking the base
    for side in (-1, 1):
        add_box(f"Wing_{side}", (side * 8.5, 0, 4.2), (7.5, 1.2, 6.2), m_white, rot=(0, side * 0.28, side * 0.22))

    export_draco_glb("sz-dameisha-wish-tower.glb")


# ==============================================================================
# B. 9 FLAGSHIP 11-CITY MALLS & SUPERMARKETS (商超补全)
# ==============================================================================

def build_flagship_mall(filename, width, depth, height, wall_col, glass_col, accent_col, glow_col,
                        has_tower=False, tower_h=56.0, supermarket_style=False):
    """High-craft 1:1 commercial shopping center / flagship supermarket GLB."""
    clear_scene()
    m_wall = make_mat("FacadeStone", wall_col, metallic=0.12, roughness=0.42)
    m_glass = make_mat("CurtainGlass", glass_col, metallic=0.62, roughness=0.12)
    m_accent = make_mat("AccentTrim", accent_col, metallic=0.45, roughness=0.28)
    m_glow = make_mat("SignGlow", glow_col, emission=glow_col, emission_strength=2.6)
    m_dark = make_mat("DarkRoof", (0.18, 0.20, 0.24), roughness=0.72)

    # Podium base
    add_box("PodiumBody", (0, 0, height * 0.5), (width, depth, height), m_wall)
    # Recessed curtain-wall glass bands on front & sides
    add_box("FrontGlass", (0, depth * 0.5 + 0.08, height * 0.48), (width * 0.84, 0.32, height * 0.76), m_glass)
    add_box("LeftGlass", (-width * 0.5 - 0.08, 0, height * 0.48), (0.32, depth * 0.72, height * 0.68), m_glass)
    add_box("RightGlass", (width * 0.5 + 0.08, 0, height * 0.48), (0.32, depth * 0.72, height * 0.68), m_glass)

    # Roof parapet + skylight atrium dome
    add_box("RoofDeck", (0, 0, height + 0.22), (width * 0.96, depth * 0.96, 0.45), m_dark)
    add_box("SkylightAtrium", (0, 0, height + 1.35), (width * 0.44, depth * 0.40, 1.9), m_glass)

    if supermarket_style:
        # Warehouse-club / flagship supermarket horizontal brand fascia ribbon + loading/entry bay
        add_box("BrandRibbon", (0, depth * 0.5 + 0.35, height - 1.8), (width * 0.94, 0.45, 2.4), m_accent)
        add_box("LogoGlow", (0, depth * 0.5 + 0.65, height - 1.8), (width * 0.36, 0.25, 1.35), m_glow)
        add_box("EntryCanopy", (0, depth * 0.5 + 3.4, 4.8), (width * 0.48, 6.4, 0.55), m_accent)
        for sx in (-width * 0.2, 0, width * 0.2):
            add_cyl(f"CanopyCol_{sx:.1f}", (sx, depth * 0.5 + 5.8, 2.4), 0.32, 4.8, m_wall, verts=12)
    else:
        add_mall_facade_fins(width, depth, height, m_accent, m_glow, depth * 0.5 + 0.25, count=11)

    if has_tower:
        # Integrated commercial office/hotel tower rising from the rear podium corner
        tw, td = width * 0.34, depth * 0.36
        add_box("CrownTower", (width * 0.24, -depth * 0.16, height + tower_h * 0.5), (tw, td, tower_h), m_glass)
        add_box("TowerCrown", (width * 0.24, -depth * 0.16, height + tower_h + 1.1), (tw * 1.04, td * 1.04, 2.2), m_accent)
        add_box("TowerGlow", (width * 0.24, -depth * 0.16 + td * 0.52, height + tower_h - 1.2), (tw * 0.72, 0.28, 1.2), m_glow)

    export_draco_glb(filename)


def main():
    # 5 Remaining Scenic Spots
    build_mo_hac_sa_beach()
    build_sz_bay_glory_plaza()
    build_mo_tower_plaza()
    build_zh_lovers_pavilion()
    build_sz_dameisha_wish_tower()

    # 9 Flagship 11-City Malls & Supermarkets (商超)
    # 1. 肇庆敏捷广场 & 华润万家旗舰超市
    build_flagship_mall("zq-minjie-plaza.glb", 74, 52, 24,
                        (0.90, 0.87, 0.82), (0.16, 0.42, 0.62), (0.82, 0.64, 0.32), (1.0, 0.86, 0.45),
                        has_tower=True, tower_h=54)
    # 2. 珠海富华里 & 山姆会员商店
    build_flagship_mall("zh-fuhuali-sams.glb", 78, 56, 19,
                        (0.88, 0.90, 0.93), (0.12, 0.38, 0.64), (0.08, 0.42, 0.76), (0.35, 0.82, 1.0),
                        supermarket_style=True)
    # 3. 江门万达广场 & 永辉旗舰超市
    build_flagship_mall("jm-wanda-plaza.glb", 72, 50, 24,
                        (0.86, 0.82, 0.76), (0.14, 0.38, 0.58), (0.78, 0.54, 0.22), (1.0, 0.82, 0.38),
                        has_tower=True, tower_h=48)
    # 4. 澳门新八佰伴百货 & 超级市场
    build_flagship_mall("mo-new-yaohan.glb", 58, 44, 30,
                        (0.92, 0.90, 0.86), (0.18, 0.36, 0.54), (0.76, 0.16, 0.22), (1.0, 0.88, 0.55))
    # 5. 东莞汇一城 & 山姆会员商店
    build_flagship_mall("dg-sams-huiyicheng.glb", 80, 56, 22,
                        (0.89, 0.91, 0.94), (0.14, 0.44, 0.68), (0.06, 0.44, 0.78), (0.42, 0.88, 1.0),
                        supermarket_style=True)
    # 6. 中山石岐万象汇 & 盒马鲜生商超
    build_flagship_mall("zs-mixc-mall.glb", 74, 52, 25,
                        (0.93, 0.91, 0.87), (0.16, 0.44, 0.62), (0.78, 0.62, 0.36), (1.0, 0.90, 0.58),
                        has_tower=True, tower_h=50)
    # 7. 惠州港惠新天地 & 大型生活超市
    build_flagship_mall("hz-ganghui-mall.glb", 72, 48, 24,
                        (0.90, 0.88, 0.84), (0.15, 0.42, 0.60), (0.18, 0.56, 0.46), (0.55, 0.95, 0.75),
                        has_tower=True, tower_h=46)
    # 8. 佛山岭南站 NOVA & 永旺超市
    build_flagship_mall("fs-lingnan-nova.glb", 68, 48, 26,
                        (0.88, 0.84, 0.78), (0.16, 0.40, 0.58), (0.76, 0.22, 0.38), (1.0, 0.78, 0.62))
    # 9. 深圳宝安大仟里 & 盒马鲜生旗舰店
    build_flagship_mall("sz-hema-baoan.glb", 76, 52, 23,
                        (0.91, 0.93, 0.96), (0.12, 0.48, 0.72), (0.06, 0.56, 0.84), (0.35, 0.92, 1.0),
                        supermarket_style=True)

    print("All 14 scenic & 11-city mall/supermarket GLBs built successfully.")


if __name__ == "__main__":
    main()
