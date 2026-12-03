"""
Build 9 Wave-4 GBA 1:1 Blender Draco GLBs (Jiangmen, Zhaoqing, Dongguan, Zhongshan + 2 Super Mega-Bridges):
  1. jm-chikan-town.glb       — 江门 · 赤坎华侨古镇 (百年骑楼长廊与钟楼)
  2. jm-gudou-hotspring.glb   — 江门 · 古兜温泉小镇 (唐宫温泉主楼)
  3. zq-song-wall-piyun.glb   — 肇庆 · 宋城墙 & 披云楼
  4. zq-ziyungu.glb           — 肇庆 · 紫云谷端砚牌坊与观瀑亭
  5. dg-keyuan-garden.glb     — 东莞 · 可园邀山阁 (广东四大名园)
  6. dg-guanyin-mt.glb        — 东莞 · 观音山莲花宝座雕像
  7. zs-zhanyuan-garden.glb   — 中山 · 詹园岭南古典园林主殿
  8. zs-shenzhong-island.glb  — 深中通道 · 伶仃洋悬索大桥 & 西人工岛
  9. hzmb-blue-dolphin.glb    — 港珠澳大桥 · 蓝海豚岛 & 风帆双索塔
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


def add_cyl(name, loc, radius, depth, mat, verts=20, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def add_sphere(name, loc, radius, mat, scale=(1, 1, 1), segs=20, rings=12):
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


def build_jm_chikan():
    clear_scene()
    m_ochre = make_mat("ChikanOchre", (0.86, 0.74, 0.56), roughness=0.68)
    m_cream = make_mat("ChikanCream", (0.94, 0.90, 0.82), roughness=0.64)
    m_roof = make_mat("ChikanTile", (0.58, 0.24, 0.18), roughness=0.58)
    m_gold = make_mat("ClockGold", (0.96, 0.82, 0.32), emission=(0.95, 0.8, 0.3), emission_strength=1.6)

    # Century-old Lingnan Qilou Arcade Row
    for i in range(5):
        x = (i - 2) * 10.5
        add_box(f"Arcade_{i}", (x, 0, 6.2), (9.8, 12.0, 12.4), m_ochre if i % 2 == 0 else m_cream)
        add_box(f"Parapet_{i}", (x, 6.2, 13.0), (9.6, 0.5, 2.2), m_roof)
    # Iconic Chikan Clock Tower
    add_box("ClockTower", (0, -2.0, 14.0), (7.5, 7.5, 28.0), m_cream)
    add_cyl("ClockDome", (0, -2.0, 29.5), 4.2, 3.2, m_roof, verts=16)
    add_cyl("ClockFace", (0, 2.0, 22.0), 2.0, 0.3, m_gold, verts=18, rot=(math.pi / 2, 0, 0))
    export_draco("jm-chikan-town.glb")


def build_jm_gudou():
    clear_scene()
    m_red = make_mat("TangCrimson", (0.72, 0.16, 0.14), roughness=0.52)
    m_tile = make_mat("TangRoof", (0.24, 0.28, 0.34), roughness=0.55)
    m_pool = make_mat("HotSpringAqua", (0.14, 0.80, 0.92), emission=(0.12, 0.72, 0.88), emission_strength=1.4)
    m_stone = make_mat("SpaStone", (0.84, 0.82, 0.78), roughness=0.65)

    add_box("SpaTerrace", (0, 0, 1.4), (42.0, 28.0, 2.8), m_stone)
    add_cyl("HotSpringPool", (0, 8.0, 2.9), 9.5, 0.4, m_pool, verts=28)
    add_box("TangPalace", (0, -4.0, 8.5), (32.0, 14.0, 11.5), m_red)
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=24.0, radius2=6.0, depth=6.2, location=(0, -4.0, 17.2), rotation=(0, 0, math.pi / 4))
    r = bpy.context.active_object
    r.name = "TangPalaceRoof"
    r.data.materials.append(m_tile)
    export_draco("jm-gudou-hotspring.glb")


def build_zq_song_wall():
    clear_scene()
    m_brick = make_mat("SongGreyBrick", (0.42, 0.44, 0.46), roughness=0.85)
    m_red = make_mat("PiyunCrimson", (0.74, 0.15, 0.14), roughness=0.52)
    m_green = make_mat("PiyunRoof", (0.16, 0.44, 0.30), roughness=0.45)

    # Millennia-old Song Dynasty City Wall
    add_box("CityWall", (0, 0, 4.5), (56.0, 12.0, 9.0), m_brick)
    # 3-Story Piyun Tower (披云楼) atop the wall
    for tier in range(3):
        z = 11.5 + tier * 4.8
        w = 20.0 - tier * 2.5
        d = 12.0 - tier * 1.4
        add_box(f"PiyunFloor_{tier}", (0, 0, z), (w, d, 4.0), m_red)
        add_box(f"PiyunEave_{tier}", (0, 0, z + 2.3), (w + 3.2, d + 2.6, 1.0), m_green)
    export_draco("zq-song-wall-piyun.glb")


def build_zq_ziyungu():
    clear_scene()
    m_ink = make_mat("DuanInkstone", (0.28, 0.22, 0.28), roughness=0.68)
    m_water = make_mat("ValleyFall", (0.24, 0.78, 0.96), emission=(0.18, 0.68, 0.92), emission_strength=1.2)
    m_roof = make_mat("ValleyRoof", (0.68, 0.18, 0.14), roughness=0.5)

    # Duan Inkstone Valley Archway + Waterfall Cliff Pavilion
    add_box("ArchL", (-6.0, 0, 5.5), (1.8, 1.8, 11.0), m_ink)
    add_box("ArchR", (6.0, 0, 5.5), (1.8, 1.8, 11.0), m_ink)
    add_box("ArchBeam", (0, 0, 10.2), (16.5, 2.2, 2.2), m_ink)
    add_box("WaterfallStrip", (0, -10.0, 8.0), (5.5, 1.2, 16.0), m_water)
    add_cyl("PavilionCap", (8.5, -8.0, 12.5), 4.2, 2.4, m_roof, verts=6)
    export_draco("zq-ziyungu.glb")


def build_dg_keyuan():
    clear_scene()
    m_brick = make_mat("KeyuanBlueBrick", (0.38, 0.42, 0.46), roughness=0.72)
    m_tile = make_mat("KeyuanTile", (0.14, 0.42, 0.34), roughness=0.45)
    m_wood = make_mat("KeyuanTimber", (0.50, 0.26, 0.14), roughness=0.62)

    # Iconic 4-Story Yaoshan Pavilion (邀山阁)
    for tier in range(4):
        z = 2.6 + tier * 4.4
        s = 12.0 - tier * 1.4
        add_box(f"Yaoshan_{tier}", (0, 0, z), (s, s, 3.8), m_brick if tier == 0 else m_wood)
        add_box(f"YaoshanEave_{tier}", (0, 0, z + 2.1), (s + 2.6, s + 2.6, 0.8), m_tile)
    add_box("GardenCorridor", (-14.0, 4.0, 2.6), (18.0, 4.0, 5.2), m_brick)
    export_draco("dg-keyuan-garden.glb")


def build_dg_guanyin_mt():
    clear_scene()
    m_granite = make_mat("GuanyinGranite", (0.86, 0.84, 0.80), roughness=0.65)
    m_gold = make_mat("GuanyinHalo", (0.98, 0.82, 0.34), emission=(0.98, 0.80, 0.32), emission_strength=2.0)

    # 33m Granite Guanyin Statue on Lotus Pedestal
    add_cyl("LotusBase", (0, 0, 2.5), 11.0, 5.0, m_granite, verts=24)
    add_sphere("LotusSeat", (0, 0, 7.2), 7.8, m_granite, scale=(1.1, 1.0, 0.65))
    add_cyl("RobeBody", (0, 0, 15.5), 4.6, 13.0, m_granite, verts=20)
    add_sphere("HeadCrown", (0, 0, 24.5), 2.8, m_granite, scale=(0.95, 0.95, 1.25))
    add_cyl("SacredHalo", (0, -2.5, 25.0), 4.5, 0.2, m_gold, verts=28)
    export_draco("dg-guanyin-mt.glb")


def build_zs_zhanyuan():
    clear_scene()
    m_wall = make_mat("ZhanWhiteWall", (0.92, 0.90, 0.85), roughness=0.68)
    m_red = make_mat("ZhanRed", (0.72, 0.16, 0.14), roughness=0.52)
    m_tile = make_mat("ZhanTile", (0.22, 0.25, 0.29), roughness=0.62)

    add_box("MainCourtyardHall", (0, -4.0, 5.5), (28.0, 14.0, 11.0), m_wall)
    add_box("HallRoof", (0, -4.0, 12.2), (31.0, 16.5, 2.6), m_tile)
    add_box("WingL", (-16.0, 5.0, 4.0), (8.0, 16.0, 8.0), m_wall)
    add_box("WingR", (16.0, 5.0, 4.0), (8.0, 16.0, 8.0), m_wall)
    add_cyl("LakePavilion", (0, 10.0, 4.2), 4.6, 5.5, m_red, verts=8)
    export_draco("zs-zhanyuan-garden.glb")


def build_shenzhong_link():
    clear_scene()
    m_steel = make_mat("BridgeWhiteSteel", (0.94, 0.96, 0.98), metallic=0.55, roughness=0.22)
    m_deck = make_mat("AsphaltDeck", (0.20, 0.22, 0.26), roughness=0.82)
    m_cyan = make_mat("BridgeLED", (0.16, 0.82, 0.98), emission=(0.14, 0.78, 0.98), emission_strength=2.2)
    m_island = make_mat("KiteIsland", (0.85, 0.84, 0.80), roughness=0.65)

    # Iconic West Artificial Island (鲲鹏造型西人工岛) + 180m Long Suspension Bridge Deck
    add_cyl("WestIslandBase", (0, 0, 2.0), 34.0, 4.0, m_island, verts=28)
    add_box("BridgeDeck", (0, 0, 14.0), (180.0, 24.0, 2.2), m_deck)
    add_box("DeckGlowL", (0, 12.2, 14.6), (180.0, 0.4, 0.6), m_cyan)
    add_box("DeckGlowR", (0, -12.2, 14.6), (180.0, 0.4, 0.6), m_cyan)
    # Twin 92m Suspension Pylons
    for tx in (-48.0, 48.0):
        for ty in (-11.0, 11.0):
            add_box(f"Pylon_{tx}_{ty}", (tx, ty, 46.0), (3.6, 3.6, 92.0), m_steel)
        add_box(f"CrossBeam1_{tx}", (tx, 0, 48.0), (3.2, 23.0, 3.4), m_steel)
        add_box(f"CrossBeam2_{tx}", (tx, 0, 84.0), (3.2, 23.0, 3.4), m_steel)
    export_draco("zs-shenzhong-island.glb")


def build_hzmb_bridge():
    clear_scene()
    m_steel = make_mat("HzmbWhite", (0.95, 0.97, 0.99), metallic=0.52, roughness=0.22)
    m_deck = make_mat("HzmbDeck", (0.22, 0.24, 0.28), roughness=0.8)
    m_gold = make_mat("HzmbGoldLED", (0.98, 0.82, 0.32), emission=(0.96, 0.78, 0.28), emission_strength=2.2)
    m_island = make_mat("DolphinIsland", (0.86, 0.86, 0.84), roughness=0.62)

    # Blue Dolphin Artificial Island + Iconic Sail-Shaped Cable-Stayed Twin Towers
    add_cyl("DolphinIsland", (0, 0, 2.0), 36.0, 4.0, m_island, verts=32)
    add_box("HzmbRoadDeck", (0, 0, 14.0), (190.0, 24.0, 2.2), m_deck)
    add_box("HzmbLED", (0, 12.2, 14.6), (190.0, 0.4, 0.6), m_gold)
    # 3 Iconic Curved Sail/Dolphin-Fin Towers (青州航道桥/九洲航道桥风帆塔)
    for tx in (-56.0, 0.0, 56.0):
        add_sphere(f"SailTower_{tx}", (tx, 0, 48.0), 14.0, m_steel, scale=(0.35, 0.85, 3.4), segs=20, rings=12)
    export_draco("hzmb-blue-dolphin.glb")


if __name__ == "__main__":
    build_jm_chikan()
    build_jm_gudou()
    build_zq_song_wall()
    build_zq_ziyungu()
    build_dg_keyuan()
    build_dg_guanyin_mt()
    build_zs_zhanyuan()
    build_shenzhong_link()
    build_hzmb_bridge()
