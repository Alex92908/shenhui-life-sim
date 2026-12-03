"""
Bake 8 bespoke 1:1 Blender Draco GLB landmarks across 8 GBA cities (Batch 2):
  1. Guangzhou: Canton Tower 460m Bubble Tram Crown (gz-canton-bubble-tram.glb)
  2. Macau: Venetian Grand Canal Arched Bridge & Facade (mo-venetian-canal.glb)
  3. Foshan: Xiqiao Mountain Ceremonial Archway & Pavilion (fs-xiqiao-guanyin.glb)
  4. Dongguan: Songshan Lake European Red-Brick Castle (dg-songshan-europe-castle.glb)
  5. Zhongshan: Sunwen West Road Heritage Nanyang Arcade (zs-sunwen-arcade.glb)
  6. Huizhou: West Lake 7-Story Sizhou Pagoda (hz-westlake-sizhou-pagoda.glb)
  7. Jiangmen: Kaiping Diaolou Watchtower - Mingshi Lou (jm-kaiping-diaolou.glb)
  8. Zhaoqing: Seven Star Crags Karst Water-Cave Arch (zq-qixing-karst-arch.glb)

Run headless inside sandbox:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_8_gba_scenic_batch2.py
"""
import math
import os
import bpy

OUT_DIR = "/Users/alexmbp/PycharmProjects/shenhui-life-sim/client/public/models/world/landmarks/pack100"
FONT_PATH = "/System/Library/Fonts/STHeiti Medium.ttc"
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, metallic=0.1, roughness=0.45, emission=None, emission_strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return m


def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.data.materials.append(mat)
    return obj


def add_cyl(name, loc, radius, depth, mat, verts=24, rot=(0.0, 0.0, 0.0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    return obj


def add_cone(name, loc, r1, r2, depth, mat, verts=24, rot=(0.0, 0.0, 0.0)):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    return obj


def add_sphere(name, loc, radius, mat, segs=18, rings=12, scale=(1.0, 1.0, 1.0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=radius, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.data.materials.append(mat)
    return obj


def add_cn_sign(text, loc, size, mat, rot=(math.pi / 2, 0.0, 0.0)):
    bpy.ops.object.text_add(location=loc, rotation=rot)
    t = bpy.context.active_object
    t.data.body = text
    t.data.size = size
    t.data.extrude = 0.12
    t.data.align_x = "CENTER"
    t.data.align_y = "CENTER"
    if os.path.exists(FONT_PATH):
        t.data.font = bpy.data.fonts.load(FONT_PATH, check_existing=True)
    t.data.materials.append(mat)
    bpy.ops.object.convert(target="MESH")
    return bpy.context.active_object


def export_draco(filename):
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_materials="EXPORT",
        export_yup=True,
    )
    kb = os.path.getsize(path) / 1024.0
    print(f"[OK] {filename} ({kb:.1f} KB)")


# 1. Guangzhou — Canton Tower 460m Bubble Tram Observation Pavilion
def build_gz_canton_bubble_tram():
    clear_scene()
    steel = make_mat("TowerSteel", (0.76, 0.80, 0.86), 0.82, 0.24)
    neon_pink = make_mat("CantonPink", (0.95, 0.28, 0.62), 0.2, 0.2, (0.95, 0.22, 0.58), 2.5)
    bubble_glass = make_mat("BubbleGlass", (0.55, 0.88, 1.0), 0.15, 0.1, (0.35, 0.82, 1.0), 1.2)
    white_glow = make_mat("WhiteGlow", (1.0, 1.0, 1.0), 0.1, 0.2, (1.0, 0.96, 0.92), 2.6)

    # Tilted elliptical observation ring deck + 16 glowing crystal bubble trams
    add_cyl("DeckCore", (0, 2.2, 0), 14.5, 4.4, steel, verts=32)
    add_cyl("NeonRing", (0, 4.8, 0), 18.2, 0.75, neon_pink, verts=32)
    for i in range(16):
        ang = (i / 16.0) * math.pi * 2.0
        bx = math.cos(ang) * 18.2
        bz = math.sin(ang) * 18.2
        by = 6.2 + math.sin(ang) * 1.4
        add_sphere(f"Bubble_{i}", (bx, by, bz), 1.45, bubble_glass, segs=16, rings=10)
    add_cn_sign("广州塔泡泡舱", (0, 7.2, 19.6), 1.6, white_glow)
    export_draco("gz-canton-bubble-tram.glb")


# 2. Macau — Venetian Grand Canal Arched Bridge & Renaissance Facade
def build_mo_venetian_canal():
    clear_scene()
    marble = make_mat("VeniceMarble", (0.95, 0.92, 0.85), 0.08, 0.35)
    ochre = make_mat("VeniceOchre", (0.89, 0.73, 0.44), 0.05, 0.52)
    terracotta = make_mat("Terracotta", (0.76, 0.34, 0.24), 0.08, 0.58)
    canal_blue = make_mat("CanalWater", (0.06, 0.62, 0.78), 0.15, 0.12, (0.04, 0.52, 0.72), 0.7)
    gold = make_mat("VeniceGold", (0.94, 0.76, 0.25), 0.78, 0.24, (0.96, 0.78, 0.28), 1.2)

    # Turquoise canal basin + stepped Venetian stone bridge arching over it
    add_box("CanalWater", (0, 0.15, 0), (14.0, 0.3, 36.0), canal_blue)
    for i in range(9):
        t = (i - 4) / 4.0
        bx = t * 9.5
        by = 3.6 - (t * t) * 2.4
        add_box(f"BridgeSeg_{i}", (bx, by, 0), (2.6, 0.7, 5.2), marble)
        add_box(f"RailL_{i}", (bx, by + 0.75, 2.35), (2.6, 0.9, 0.28), marble)
        add_box(f"RailR_{i}", (bx, by + 0.75, -2.35), (2.6, 0.9, 0.28), marble)
    # Flanking Renaissance palazzo facades
    for side in (-1, 1):
        add_box(f"Palazzo_{side}", (side * 12.5, 7.0, 0), (9.0, 14.0, 32.0), ochre)
        add_box(f"Roof_{side}", (side * 12.5, 14.8, 0), (9.6, 1.8, 32.6), terracotta)
    # Gondola boat floating on the canal
    add_box("Gondola", (0, 0.65, 9.5), (1.4, 0.6, 6.8), terracotta)
    add_cn_sign("威尼斯人大运河", (0, 6.2, 2.9), 1.35, gold)
    export_draco("mo-venetian-canal.glb")


# 3. Foshan — Xiqiao Mountain Ceremonial Archway & Pavilion
def build_fs_xiqiao_guanyin():
    clear_scene()
    granite = make_mat("Granite", (0.86, 0.84, 0.79), 0.06, 0.62)
    crimson = make_mat("LingnanRed", (0.72, 0.14, 0.14), 0.12, 0.42)
    jade_tile = make_mat("JadeTile", (0.12, 0.48, 0.36), 0.25, 0.35)
    gold = make_mat("TempleGold", (0.94, 0.76, 0.22), 0.75, 0.24, (0.95, 0.78, 0.26), 1.6)

    # 4-pillar grand Lingnan Paifang archway (span 22m, height 15m)
    for x in (-9.0, -3.5, 3.5, 9.0):
        add_cyl(f"Col_{x}", (x, 5.5, 0), 0.65, 11.0, crimson, verts=16)
        add_box(f"Plinth_{x}", (x, 0.7, 0), (1.8, 1.4, 1.8), granite)
    add_box("MainBeam", (0, 10.6, 0), (20.5, 1.6, 1.8), granite)
    add_box("CenterRoof", (0, 13.4, 0), (10.5, 1.4, 3.6), jade_tile)
    add_box("LeftRoof", (-6.8, 11.8, 0), (6.5, 1.1, 3.0), jade_tile)
    add_box("RightRoof", (6.8, 11.8, 0), (6.5, 1.1, 3.0), jade_tile)
    add_cn_sign("西樵山天湖", (0, 11.6, 1.1), 1.45, gold)
    export_draco("fs-xiqiao-guanyin.glb")


# 4. Dongguan — Songshan Lake European Red-Brick Castle
def build_dg_songshan_castle():
    clear_scene()
    red_brick = make_mat("RedBrick", (0.64, 0.24, 0.19), 0.08, 0.64)
    stone_trim = make_mat("StoneTrim", (0.90, 0.87, 0.80), 0.06, 0.55)
    slate = make_mat("SlateBlue", (0.20, 0.28, 0.38), 0.22, 0.38)
    warm_win = make_mat("CastleGlow", (1.0, 0.88, 0.55), 0.1, 0.2, (1.0, 0.84, 0.45), 1.6)

    # European castle main hall + central clocktower + twin corner turrets
    add_box("MainHall", (0, 6.5, 0), (26.0, 13.0, 14.0), red_brick)
    add_box("HallRoof", (0, 14.5, 0), (27.0, 3.4, 14.8), slate)
    add_box("ClockTower", (0, 14.0, 2.0), (6.5, 28.0, 6.5), stone_trim)
    add_cone("ClockSpire", (0, 32.5, 2.0), 4.6, 0.2, 9.5, slate, verts=8)
    for sx in (-12.5, 12.5):
        add_cyl(f"Turret_{sx}", (sx, 10.0, 6.5), 3.2, 20.0, red_brick, verts=16)
        add_cone(f"TurretRoof_{sx}", (sx, 23.5, 6.5), 3.6, 0.18, 7.2, slate, verts=16)
    add_box("ArchDoor", (0, 3.0, 7.1), (4.6, 6.0, 0.5), warm_win)
    add_cn_sign("松山湖欧洲小镇", (0, 9.8, 7.2), 1.45, warm_win)
    export_draco("dg-songshan-europe-castle.glb")


# 5. Zhongshan — Sunwen West Road Heritage Nanyang Arcade
def build_zs_sunwen_arcade():
    clear_scene()
    pastel_ochre = make_mat("NanyangOchre", (0.92, 0.80, 0.58), 0.06, 0.54)
    mint_trim = make_mat("NanyangMint", (0.48, 0.72, 0.66), 0.08, 0.48)
    wood_shutter = make_mat("WoodShutter", (0.42, 0.24, 0.14), 0.1, 0.6)
    sign_gold = make_mat("ArcadeGold", (1.0, 0.90, 0.52), 0.4, 0.22, (1.0, 0.85, 0.35), 2.0)

    # 3-story Qilou (arcade) facade with recessed pedestrian colonnade
    add_box("UpperBlock", (0, 7.5, -1.5), (28.0, 8.2, 9.0), pastel_ochre)
    add_box("RearWall", (0, 2.1, -3.6), (27.6, 4.2, 4.8), pastel_ochre)
    for i in range(7):
        px = -12.0 + i * 4.0
        add_box(f"ArcadePier_{i}", (px, 2.1, 2.4), (0.85, 4.2, 0.85), mint_trim)
        if i < 6:
            add_box(f"Win_{i}", (px + 2.0, 7.5, 3.05), (2.0, 2.8, 0.25), wood_shutter)
    # Ornate baroque pediment crown
    add_box("Pediment", (0, 12.6, 2.6), (10.5, 2.4, 0.8), mint_trim)
    add_cn_sign("孙文西路步行街", (0, 12.6, 3.15), 1.35, sign_gold)
    export_draco("zs-sunwen-arcade.glb")


# 6. Huizhou — West Lake 7-Story Octagonal Sizhou Pagoda
def build_hz_sizhou_pagoda():
    clear_scene()
    brick = make_mat("PagodaBrick", (0.84, 0.78, 0.68), 0.06, 0.64)
    tile = make_mat("PagodaTile", (0.22, 0.25, 0.29), 0.2, 0.42)
    gold_spire = make_mat("PagodaGold", (0.95, 0.78, 0.24), 0.8, 0.22, (0.98, 0.82, 0.3), 1.8)

    # 7 tapering octagonal stories rising 34m
    y = 0.0
    for story in range(7):
        r = 5.4 - story * 0.48
        h = 4.2 - story * 0.18
        add_cyl(f"Body_{story}", (0, y + h * 0.5, 0), r, h, brick, verts=8)
        add_cone(f"Eave_{story}", (0, y + h + 0.55, 0), r + 1.45, r - 0.15, 1.15, tile, verts=8)
        y += h + 0.45
    add_cone("TopRoof", (0, y + 2.2, 0), 2.4, 0.15, 4.2, tile, verts=8)
    add_cyl("GoldFinial", (0, y + 5.8, 0), 0.18, 3.6, gold_spire, verts=12)
    add_cn_sign("泗洲塔", (0, 3.6, 5.65), 1.2, gold_spire)
    export_draco("hz-westlake-sizhou-pagoda.glb")


# 7. Jiangmen — Kaiping Diaolou Watchtower (Mingshi Lou)
def build_jm_kaiping_diaolou():
    clear_scene()
    concrete = make_mat("DiaolouStone", (0.78, 0.75, 0.68), 0.08, 0.68)
    ochre_top = make_mat("DiaolouTop", (0.88, 0.76, 0.52), 0.1, 0.52)
    iron_dark = make_mat("IronDark", (0.18, 0.20, 0.24), 0.7, 0.38)
    gold = make_mat("HeritageGold", (0.96, 0.84, 0.38), 0.5, 0.25, (0.96, 0.82, 0.32), 1.8)

    # 5-story fortified concrete watchtower (11m x 9m x 22m)
    add_box("TowerBody", (0, 10.5, 0), (11.0, 21.0, 9.0), concrete)
    # Cantilevered 6th-floor defensive gallery ("Yanziwo" turrets at 4 corners)
    add_box("GalleryFloor", (0, 21.6, 0), (13.4, 1.4, 11.4), ochre_top)
    for sx in (-6.4, 6.4):
        for sz in (-5.4, 5.4):
            add_cyl(f"CornerTurret_{sx}_{sz}", (sx, 23.8, sz), 1.25, 3.6, ochre_top, verts=12)
            add_cone(f"TurretCap_{sx}_{sz}", (sx, 26.2, sz), 1.45, 0.1, 1.6, iron_dark, verts=12)
    # Roman-style rooftop pavilion dome
    add_cyl("RoofPavilion", (0, 24.4, 0), 3.4, 4.4, ochre_top, verts=12)
    add_sphere("RoofDome", (0, 26.8, 0), 3.4, iron_dark, segs=16, rings=10, scale=(1.0, 0.72, 1.0))
    # Armored narrow windows
    for fl in range(1, 5):
        for wx in (-3.2, 0.0, 3.2):
            add_box(f"Win_{fl}_{wx}", (wx, fl * 4.0, 4.58), (1.1, 1.6, 0.2), iron_dark)
    add_cn_sign("开平碉楼", (0, 22.0, 5.85), 1.4, gold)
    export_draco("jm-kaiping-diaolou.glb")


# 8. Zhaoqing — Seven Star Crags Karst Water-Cave Arch
def build_zq_qixing_karst_arch():
    clear_scene()
    karst = make_mat("KarstLimestone", (0.44, 0.47, 0.45), 0.05, 0.82)
    moss = make_mat("KarstMoss", (0.20, 0.42, 0.24), 0.04, 0.86)
    cave_glow = make_mat("CaveEmerald", (0.14, 0.86, 0.68), 0.1, 0.2, (0.10, 0.82, 0.62), 2.2)

    # Twin sculpted karst limestone cliffs arching over a 14m wide navigable boat channel
    add_cone("LeftCliff", (-12.5, 12.0, 0), 10.5, 4.2, 24.0, karst, verts=9)
    add_cone("RightCliff", (12.5, 13.5, 0), 11.0, 4.8, 27.0, karst, verts=9)
    add_box("ArchBridgeRock", (0, 17.5, 0), (22.0, 7.2, 12.0), karst)
    # Green subtropical vegetation crowns atop the karst peaks
    add_sphere("LeftMoss", (-12.5, 24.0, 0), 5.2, moss, segs=12, rings=8, scale=(1.2, 0.65, 1.1))
    add_sphere("RightMoss", (12.5, 26.8, 0), 5.6, moss, segs=12, rings=8, scale=(1.2, 0.68, 1.1))
    add_sphere("TopMoss", (0, 21.5, 0), 6.4, moss, segs=12, rings=8, scale=(1.8, 0.48, 1.1))
    # Glowing stalactite ribs inside the cavern arch
    for sx in (-6.0, -3.0, 0.0, 3.0, 6.0):
        add_cone(f"Stalactite_{sx}", (sx, 12.6, 0), 0.55, 0.08, 3.2, cave_glow, verts=8, rot=(math.pi, 0, 0))
    add_cn_sign("七星岩溶洞", (0, 17.5, 6.25), 1.65, cave_glow)
    export_draco("zq-qixing-karst-arch.glb")


if __name__ == "__main__":
    build_gz_canton_bubble_tram()
    build_mo_venetian_canal()
    build_fs_xiqiao_guanyin()
    build_dg_songshan_castle()
    build_zs_sunwen_arcade()
    build_hz_sizhou_pagoda()
    build_jm_kaiping_diaolou()
    build_zq_qixing_karst_arch()
    print("=== ALL 8 GBA CITY SCENIC BATCH-2 GLBs BAKED ===")
