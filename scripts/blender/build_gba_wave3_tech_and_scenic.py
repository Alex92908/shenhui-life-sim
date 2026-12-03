"""
Build 8 iconic Wave-3 GBA 1:1 Blender Draco GLBs (Tech HQs + Meituan/Ctrip Blockbuster Scenic):
  1. sz-tencent-penguin-island.glb  — 腾讯全球总部「企鹅岛」(大铲湾未来科技城云楼集群)
  2. sz-dji-sky-city.glb            — 大疆「天空之城」全球总部 (双塔悬挑玻璃方盒+高空拉索连桥)
  3. sz-huawei-bantian.glb          — 华为坂田全球总部基地 (湖畔白塔与科研连廊)
  4. sz-fairy-lake-temple.glb       — 深圳仙湖植物园 · 弘法寺大雄宝殿
  5. sz-splendid-china.glb          — 深圳锦绣中华民俗村 · 仿古长城楼与风雨桥
  6. gz-sunac-snow-world.glb        — 广州热雪奇迹 (融创雪世界 · 巨型流线滑雪穹顶)
  7. gz-yuexiu-five-rams.glb        — 广州越秀公园 · 镇海楼与五羊雕像
  8. mo-fisherman-wharf.glb         — 澳门渔人码头 · 古罗马斗兽场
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


def build_tencent_penguin_island():
    clear_scene()
    m_white = make_mat("TechCloudWhite", (0.94, 0.96, 0.99), metallic=0.35, roughness=0.22)
    m_glass = make_mat("TencentBlueGlass", (0.10, 0.44, 0.78), metallic=0.82, roughness=0.12)
    m_green = make_mat("EcoParkGreen", (0.20, 0.56, 0.28), roughness=0.78)
    m_cyan = make_mat("TechCyanLED", (0.12, 0.82, 0.98), emission=(0.12, 0.80, 0.98), emission_strength=2.2)

    # Central Eco-Island Terraced Podium
    add_cyl("IslandBase", (0, 0, 1.5), 58.0, 3.0, m_green, verts=36)
    # Central Cloud HQ Ring ("企鹅岛云楼")
    add_cyl("CloudCore", (0, 0, 16.0), 22.0, 28.0, m_glass, verts=32)
    add_cyl("CloudCrown1", (0, 0, 31.0), 26.0, 3.2, m_white, verts=32)
    add_cyl("CloudCrownLED", (0, 0, 32.8), 26.5, 0.8, m_cyan, verts=32)
    # 4 Futuristic Streamlined Wing Pods radiating from the central hub
    for i in range(4):
        a = (i / 4) * math.pi * 2 + math.pi / 4
        wx, wy = math.cos(a) * 34.0, math.sin(a) * 34.0
        add_box(f"WingPod_{i}", (wx, wy, 12.0), (26.0, 14.0, 20.0), m_glass, rot=(0, 0, a))
        add_box(f"WingRoof_{i}", (wx, wy, 22.8), (28.0, 15.5, 1.8), m_white, rot=(0, 0, a))
        add_box(f"SkyBridge_{i}", (wx * 0.55, wy * 0.55, 16.5), (18.0, 4.5, 3.8), m_white, rot=(0, 0, a))
    export_draco("sz-tencent-penguin-island.glb")


def build_dji_sky_city():
    clear_scene()
    m_steel = make_mat("DjiDarkSteel", (0.16, 0.19, 0.24), metallic=0.82, roughness=0.25)
    m_glass = make_mat("DjiCrystalGlass", (0.58, 0.78, 0.90), metallic=0.75, roughness=0.08)
    m_glow = make_mat("DjiBridgeLED", (0.95, 0.97, 1.0), emission=(0.9, 0.95, 1.0), emission_strength=1.8)

    # Twin Asymmetric Core Shafts (West ~168m, East ~192m)
    add_box("WestCore", (-22.0, 0, 82.0), (12.0, 12.0, 164.0), m_steel)
    add_box("EastCore", (22.0, 0, 94.0), (12.0, 12.0, 188.0), m_steel)
    # Iconic Cantilevered Floating Glass Volumes hung off the steel cores
    for idx, (cx, cy, cz, sx, sy, sz) in enumerate([
        (-16.0, 6.0, 34.0, 22.0, 20.0, 22.0),
        (-28.0, -5.0, 72.0, 24.0, 22.0, 24.0),
        (-15.0, 4.0, 118.0, 22.0, 20.0, 26.0),
        (16.0, -6.0, 44.0, 24.0, 22.0, 24.0),
        (28.0, 5.0, 92.0, 24.0, 22.0, 26.0),
        (18.0, -4.0, 146.0, 24.0, 20.0, 28.0),
    ]):
        add_box(f"FloatingBox_{idx}", (cx, cy, cz), (sx, sy, sz), m_glass)
        add_box(f"BoxFrame_{idx}", (cx, cy, cz + sz * 0.5), (sx + 0.6, sy + 0.6, 1.1), m_steel)
    # 90m High Suspension Skybridge connecting East & West towers
    add_box("SkyBridgeDeck", (0, 0, 96.0), (38.0, 4.8, 3.6), m_glow)
    add_box("BridgeArch", (0, 0, 102.0), (36.0, 0.8, 1.2), m_steel)
    export_draco("sz-dji-sky-city.glb")


def build_huawei_bantian():
    clear_scene()
    m_cream = make_mat("HuaweiLimestone", (0.92, 0.89, 0.83), roughness=0.58)
    m_glass = make_mat("CampusGlass", (0.14, 0.36, 0.56), metallic=0.72, roughness=0.16)
    m_roof = make_mat("CampusCopperRoof", (0.28, 0.42, 0.38), metallic=0.45, roughness=0.38)
    m_red = make_mat("HuaweiAccent", (0.82, 0.12, 0.16), emission=(0.82, 0.12, 0.16), emission_strength=1.5)

    add_box("MainHQHall", (0, 0, 14.0), (64.0, 26.0, 28.0), m_cream)
    add_box("HQGlassFront", (0, 13.2, 14.0), (48.0, 0.6, 22.0), m_glass)
    add_box("HQRoof", (0, 0, 29.5), (68.0, 28.0, 3.0), m_roof)
    # Landmark White Campus Clock Tower
    add_cyl("CampusTower", (0, -4.0, 42.0), 6.2, 26.0, m_cream, verts=16)
    bpy.ops.mesh.primitive_cone_add(vertices=16, radius1=7.2, radius2=0.4, depth=12.0, location=(0, -4.0, 61.0))
    cap = bpy.context.active_object
    cap.name = "TowerSpire"
    cap.data.materials.append(m_roof)
    add_box("LogoBand", (0, 13.6, 26.5), (14.0, 0.4, 1.8), m_red)
    export_draco("sz-huawei-bantian.glb")


def build_fairy_lake_temple():
    clear_scene()
    m_wall = make_mat("TempleCrimson", (0.68, 0.14, 0.12), roughness=0.55)
    m_gold = make_mat("ImperialGoldTile", (0.92, 0.72, 0.18), metallic=0.55, roughness=0.28)
    m_stone = make_mat("MarbleTerrace", (0.90, 0.89, 0.86), roughness=0.62)

    add_box("MarbleBase", (0, 0, 2.2), (38.0, 26.0, 4.4), m_stone)
    add_box("MainHall", (0, 0, 9.0), (28.0, 18.0, 9.6), m_wall)
    # Double-Eave Imperial Golden Tile Roof
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=22.0, radius2=12.0, depth=4.5, location=(0, 0, 15.8), rotation=(0, 0, math.pi / 4))
    r1 = bpy.context.active_object
    r1.name = "LowerRoof"
    r1.data.materials.append(m_gold)
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=14.5, radius2=2.0, depth=5.2, location=(0, 0, 20.5), rotation=(0, 0, math.pi / 4))
    r2 = bpy.context.active_object
    r2.name = "UpperRoof"
    r2.data.materials.append(m_gold)
    export_draco("sz-fairy-lake-temple.glb")


def build_splendid_china():
    clear_scene()
    m_brick = make_mat("GreatWallBrick", (0.52, 0.49, 0.44), roughness=0.82)
    m_red = make_mat("FolkRed", (0.76, 0.16, 0.14), roughness=0.52)
    m_tile = make_mat("DarkTile", (0.22, 0.24, 0.28), roughness=0.65)

    # Miniature Great Wall Gate Tower + Wind-and-Rain Bridge
    add_box("WallBase", (0, 0, 5.5), (36.0, 12.0, 11.0), m_brick)
    add_box("GatePavilion", (0, 0, 14.5), (18.0, 10.0, 7.2), m_red)
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=14.5, radius2=3.0, depth=4.8, location=(0, 0, 20.5), rotation=(0, 0, math.pi / 4))
    roof = bpy.context.active_object
    roof.name = "GateRoof"
    roof.data.materials.append(m_tile)
    export_draco("sz-splendid-china.glb")


def build_gz_sunac_snow():
    clear_scene()
    m_ice = make_mat("GlacierWhite", (0.92, 0.96, 1.0), metallic=0.25, roughness=0.22)
    m_blue = make_mat("SkiCyan", (0.14, 0.68, 0.94), emission=(0.12, 0.62, 0.92), emission_strength=1.4)
    m_steel = make_mat("SkiRibSteel", (0.76, 0.82, 0.88), metallic=0.65, roughness=0.28)

    # Giant Sloped Indoor Ski-Slope Glacier Dome (~110m long, ~46m high)
    add_box("SkiSlopeBody", (0, 0, 18.0), (54.0, 96.0, 32.0), m_ice, rot=(-0.22, 0, 0))
    add_sphere("GlacierDomeCap", (0, -24.0, 30.0), 28.0, m_ice, scale=(1.1, 1.5, 0.72), segs=24, rings=14)
    add_box("EntranceGlow", (0, 46.0, 9.0), (42.0, 2.0, 10.0), m_blue)
    for i in range(6):
        add_box(f"RoofRib_{i}", (0, -35.0 + i * 14.0, 32.0 - i * 2.5), (56.0, 1.6, 2.2), m_steel)
    export_draco("gz-sunac-snow-world.glb")


def build_gz_yuexiu_five_rams():
    clear_scene()
    m_red = make_mat("ZhenhaiRed", (0.72, 0.14, 0.14), roughness=0.52)
    m_green = make_mat("LingnanGreenTile", (0.12, 0.48, 0.32), metallic=0.35, roughness=0.32)
    m_stone = make_mat("FiveRamGranite", (0.80, 0.78, 0.74), roughness=0.72)

    # 5-Story Zhenhai Tower (镇海楼)
    for tier in range(5):
        z = 3.0 + tier * 5.2
        w = 24.0 - tier * 1.8
        d = 15.0 - tier * 1.1
        add_box(f"ZhenhaiFloor_{tier}", (0, 0, z), (w, d, 4.4), m_red)
        add_box(f"ZhenhaiEave_{tier}", (0, 0, z + 2.5), (w + 3.2, d + 2.8, 1.1), m_green)
    # Five Rams Monumental Granite Sculpture in front plaza
    add_box("RamPedestal", (0, 16.0, 2.0), (10.0, 7.0, 4.0), m_stone)
    add_sphere("FiveRamsSculpture", (0, 16.0, 7.2), 4.2, m_stone, scale=(1.1, 0.85, 1.2), segs=18, rings=12)
    export_draco("gz-yuexiu-five-rams.glb")


def build_mo_fisherman_wharf():
    clear_scene()
    m_trav = make_mat("RomanTravertine", (0.86, 0.79, 0.66), roughness=0.72)
    m_arch = make_mat("RomanShadow", (0.48, 0.42, 0.35), roughness=0.82)

    # Iconic Semi-Circular 3-Tier Roman Amphitheatre Colosseum Facade
    for i in range(13):
        a = -math.pi * 0.48 + (i / 12.0) * math.pi * 0.96
        rx, ry = math.sin(a) * 28.0, -math.cos(a) * 28.0
        add_box(f"ColPillar_{i}", (rx, ry, 10.5), (2.4, 3.2, 21.0), m_trav, rot=(0, 0, -a))
        for tier in (4.5, 11.0, 17.5):
            add_box(f"ColBeam_{i}_{tier}", (rx, ry, tier), (5.2, 2.6, 1.6), m_arch, rot=(0, 0, -a))
    add_cyl("ArenaFloor", (0, 0, 0.6), 27.5, 1.2, m_trav, verts=32)
    export_draco("mo-fisherman-wharf.glb")


if __name__ == "__main__":
    build_tencent_penguin_island()
    build_dji_sky_city()
    build_huawei_bantian()
    build_fairy_lake_temple()
    build_splendid_china()
    build_gz_sunac_snow()
    build_gz_yuexiu_five_rams()
    build_mo_fisherman_wharf()
