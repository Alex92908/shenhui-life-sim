"""
Bake 8 bespoke 1:1 Blender Draco GLB mountain-summit & iconic bridge landmarks across GBA (Batch 4):
  1. Hong Kong: Repulse Bay Coastal Ornate Pavilion (hk-repulse-bay-pavilion.glb)
  2. Shenzhen: Wutong Mountain 'Pengcheng First Peak' Summit Monolith & Deck (sz-wutong-summit-stone.glb)
  3. Guangzhou: Pearl River Liede Bridge Seashell Pylon (gz-liede-bridge-pylon.glb)
  4. Zhuhai: HK-Zhuhai-Macau Bridge Chinese-Knot Tower (zh-hongkong-bridge-tower.glb)
  5. Dongguan: Yinping Mountain 898m Summit Pavilion (dg-yinping-summit-tower.glb)
  6. Zhongshan: Wugui Mountain Ridge Viewing Pavilion (zs-wugui-summit-pavilion.glb)
  7. Jiangmen: Guifeng Mountain Yutai Temple Mountain Gate (jm-guifeng-yutai-temple.glb)
  8. Huizhou: Luofu Mountain 1296m Feiyun Peak Sunrise Pavilion (hz-luofu-feiyun-pavilion.glb)

Run headless inside sandbox:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_8_gba_scenic_batch4.py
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


# 1. Hong Kong — Repulse Bay Coastal Ornate Pavilion
def build_hk_repulse_bay_pavilion():
    clear_scene()
    vermilion = make_mat("PavilionRed", (0.82, 0.16, 0.14), 0.12, 0.4)
    turquoise = make_mat("GlazeTeal", (0.08, 0.56, 0.54), 0.28, 0.28)
    marble = make_mat("CoastMarble", (0.94, 0.91, 0.85), 0.08, 0.45)
    gold = make_mat("CoastGold", (0.96, 0.80, 0.24), 0.78, 0.22, (0.98, 0.84, 0.30), 2.0)

    add_cyl("DeckBase", (0, 0.9, 0), 9.5, 1.8, marble, verts=8)
    for i in range(8):
        ang = (i / 8.0) * math.pi * 2.0
        add_cyl(f"Col_{i}", (math.cos(ang) * 6.8, 4.8, math.sin(ang) * 6.8), 0.36, 6.2, vermilion, verts=12)
    add_cone("LowerRoof", (0, 9.2, 0), 9.6, 5.2, 2.8, turquoise, verts=8)
    add_cone("UpperRoof", (0, 12.6, 0), 6.2, 0.4, 4.2, turquoise, verts=8)
    add_sphere("GoldFinial", (0, 15.2, 0), 0.65, gold, segs=14, rings=10)
    add_cn_sign("浅水湾镇海楼", (0, 7.6, 7.3), 1.25, gold)
    export_draco("hk-repulse-bay-pavilion.glb")


# 2. Shenzhen — Wutong Mountain 'Pengcheng First Peak' Summit Monolith & Deck
def build_sz_wutong_summit_stone():
    clear_scene()
    granite = make_mat("WutongGranite", (0.62, 0.60, 0.56), 0.05, 0.84)
    timber = make_mat("SunriseTimber", (0.56, 0.36, 0.20), 0.08, 0.65)
    gold = make_mat("PeakGold", (0.98, 0.80, 0.22), 0.72, 0.24, (1.0, 0.84, 0.28), 2.2)

    add_box("ViewingDeck", (0, 0.7, 3.0), (18.0, 1.4, 14.0), timber)
    add_sphere("SummitBoulder", (0, 5.2, -1.5), 5.6, granite, segs=14, rings=10, scale=(1.45, 1.25, 0.82))
    add_sphere("SubRockL", (-6.2, 2.4, -0.5), 2.8, granite, segs=10, rings=8, scale=(1.2, 0.85, 1.0))
    add_sphere("SubRockR", (6.0, 2.2, -0.8), 2.6, granite, segs=10, rings=8, scale=(1.1, 0.8, 1.0))
    add_cn_sign("鹏城第一峰", (0, 5.6, 3.3), 1.6, gold)
    export_draco("sz-wutong-summit-stone.glb")


# 3. Guangzhou — Pearl River Liede Bridge Seashell Pylon
def build_gz_liede_bridge_pylon():
    clear_scene()
    white_steel = make_mat("BridgeWhite", (0.95, 0.96, 0.98), 0.45, 0.30)
    cable_glow = make_mat("PearlNeon", (0.20, 0.84, 1.0), 0.2, 0.2, (0.18, 0.78, 1.0), 2.4)
    deck_grey = make_mat("DeckGrey", (0.28, 0.32, 0.38), 0.35, 0.55)

    # Sculptural twin-arch white seashell tower (height 68m) + illuminated stay cables
    for side in (-1, 1):
        for seg in range(10):
            t = seg / 9.0
            y = 4.0 + t * 62.0
            x = side * (16.0 * math.sin(t * math.pi) + 2.5 * (1 - t))
            add_box(f"ShellRib_{side}_{seg}", (x, y, 0), (2.8, 7.2, 4.4), white_steel, rot=(0, 0, -side * math.cos(t * math.pi) * 0.45))
    add_box("CrossBeam", (0, 14.0, 0), (36.0, 2.4, 14.0), deck_grey)
    # Glowing harp-like suspension cables fanning out along +/- Z
    for cz in (-28, -20, -12, 12, 20, 28):
        len_c = math.hypot(cz, 48.0)
        ang = math.atan2(cz, 48.0)
        add_cyl(f"Cable_{cz}", (0, 38.0, cz * 0.5), 0.22, len_c, cable_glow, verts=8, rot=(ang, 0, 0))
    add_cn_sign("猎德大桥", (0, 20.0, 7.6), 2.0, cable_glow)
    export_draco("gz-liede-bridge-pylon.glb")


# 4. Zhuhai — HK-Zhuhai-Macau Bridge Chinese-Knot Tower
def build_zh_hzmb_tower():
    clear_scene()
    concrete = make_mat("BridgeConcrete", (0.92, 0.93, 0.95), 0.15, 0.44)
    knot_red = make_mat("ChinaKnotRed", (0.90, 0.16, 0.18), 0.25, 0.26, (0.95, 0.18, 0.20), 2.2)
    deck = make_mat("SeaDeck", (0.26, 0.30, 0.36), 0.3, 0.52)

    for sx in (-11.0, 11.0):
        add_box(f"PylonLeg_{sx}", (sx, 36.0, 0), (3.8, 72.0, 4.8), concrete)
    add_box("DeckBeam", (0, 16.0, 0), (30.0, 2.6, 16.0), deck)
    add_box("TopBeam", (0, 70.0, 0), (26.0, 3.2, 4.6), concrete)
    # Iconic giant Chinese Knot diamond emblem centered in the upper portal
    add_box("KnotOuter", (0, 56.0, 0), (12.0, 12.0, 2.6), knot_red, rot=(0, 0, math.pi / 4))
    add_box("KnotInner", (0, 56.0, 0), (6.5, 6.5, 3.1), concrete, rot=(0, 0, math.pi / 4))
    add_cn_sign("港珠澳大桥", (0, 22.0, 8.4), 2.1, knot_red)
    export_draco("zh-hongkong-bridge-tower.glb")


# 5. Dongguan — Yinping Mountain 898m Summit Pavilion
def build_dg_yinping_tower():
    clear_scene()
    stone = make_mat("PeakStone", (0.84, 0.82, 0.78), 0.08, 0.58)
    crimson = make_mat("PeakRed", (0.76, 0.16, 0.16), 0.14, 0.42)
    tile = make_mat("PeakTile", (0.18, 0.38, 0.32), 0.24, 0.36)
    gold = make_mat("PeakGold", (0.96, 0.80, 0.26), 0.75, 0.24, (0.98, 0.82, 0.28), 1.9)

    add_cyl("Base", (0, 1.0, 0), 8.2, 2.0, stone, verts=6)
    for tier in range(3):
        r = 6.2 - tier * 1.1
        y = 4.2 + tier * 4.4
        add_cyl(f"Body_{tier}", (0, y, 0), r, 3.6, crimson, verts=6)
        add_cone(f"Roof_{tier}", (0, y + 2.3, 0), r + 1.8, r - 0.3, 1.6, tile, verts=6)
    add_cone("TopSpire", (0, 17.5, 0), 3.6, 0.2, 3.6, tile, verts=6)
    add_cn_sign("东莞第一峰", (0, 5.2, 6.4), 1.25, gold)
    export_draco("dg-yinping-summit-tower.glb")


# 6. Zhongshan — Wugui Mountain Ridge Viewing Pavilion
def build_zs_wugui_pavilion():
    clear_scene()
    granite = make_mat("WuguiGranite", (0.85, 0.83, 0.78), 0.06, 0.6)
    timber = make_mat("WuguiTimber", (0.58, 0.24, 0.14), 0.1, 0.48)
    jade = make_mat("WuguiJade", (0.14, 0.46, 0.34), 0.25, 0.34)
    gold = make_mat("WuguiGold", (0.96, 0.80, 0.24), 0.72, 0.24, (0.98, 0.84, 0.30), 1.8)

    add_box("Terrace", (0, 0.8, 0), (14.0, 1.6, 14.0), granite)
    for sx in (-4.8, 4.8):
        for sz in (-4.8, 4.8):
            add_cyl(f"Col_{sx}_{sz}", (sx, 4.4, sz), 0.38, 5.8, timber, verts=12)
    add_cone("Eave1", (0, 8.2, 0), 8.6, 4.6, 2.2, jade, verts=4, rot=(0, math.pi / 4, 0))
    add_cone("Eave2", (0, 11.4, 0), 5.6, 0.3, 3.6, jade, verts=4, rot=(0, math.pi / 4, 0))
    add_cn_sign("五桂山主峰", (0, 7.0, 5.5), 1.2, gold)
    export_draco("zs-wugui-summit-pavilion.glb")


# 7. Jiangmen — Guifeng Mountain Yutai Temple Mountain Gate
def build_jm_guifeng_temple():
    clear_scene()
    ochre = make_mat("TempleOchre", (0.88, 0.66, 0.28), 0.1, 0.48)
    crimson = make_mat("TempleCrimson", (0.74, 0.16, 0.14), 0.12, 0.44)
    gold_tile = make_mat("ImperialTile", (0.88, 0.68, 0.18), 0.38, 0.30)
    gold_glow = make_mat("PlaqueGold", (1.0, 0.88, 0.36), 0.6, 0.22, (1.0, 0.85, 0.30), 2.0)

    add_box("GateWallL", (-6.2, 3.8, 0), (6.4, 7.6, 4.2), ochre)
    add_box("GateWallR", (6.2, 3.8, 0), (6.4, 7.6, 4.2), ochre)
    add_box("GateArchTop", (0, 6.0, 0), (6.2, 3.2, 4.2), crimson)
    add_box("MainRoof", (0, 8.8, 0), (21.5, 2.2, 7.4), gold_tile)
    add_box("UpperRoof", (0, 11.4, 0), (14.5, 2.2, 5.2), gold_tile)
    add_cn_sign("圭峰山玉台寺", (0, 6.2, 2.3), 1.35, gold_glow)
    export_draco("jm-guifeng-yutai-temple.glb")


# 8. Huizhou — Luofu Mountain 1296m Feiyun Peak Sunrise Pavilion
def build_hz_luofu_feiyun_pavilion():
    clear_scene()
    granite = make_mat("CloudGranite", (0.80, 0.80, 0.82), 0.08, 0.62)
    crimson = make_mat("TaoistRed", (0.76, 0.18, 0.16), 0.14, 0.42)
    blue_tile = make_mat("TaoistBlue", (0.12, 0.34, 0.58), 0.26, 0.32)
    bronze = make_mat("PrayerBell", (0.72, 0.56, 0.24), 0.82, 0.26, (0.95, 0.78, 0.30), 1.6)

    add_cyl("CloudBase", (0, 1.1, 0), 9.2, 2.2, granite, verts=8)
    for i in range(8):
        ang = (i / 8.0) * math.pi * 2.0
        add_cyl(f"Col_{i}", (math.cos(ang) * 6.5, 5.0, math.sin(ang) * 6.5), 0.38, 6.0, crimson, verts=12)
    # Hanging bronze sunrise prayer bell in the center of the pavilion
    add_cone("BronzeBell", (0, 4.8, 0), 1.25, 0.75, 2.1, bronze, verts=18)
    add_cone("LowerRoof", (0, 9.2, 0), 9.5, 5.0, 2.6, blue_tile, verts=8)
    add_cone("UpperRoof", (0, 12.6, 0), 6.0, 0.3, 4.0, blue_tile, verts=8)
    add_cn_sign("罗浮山飞云顶", (0, 7.6, 7.0), 1.3, bronze)
    export_draco("hz-luofu-feiyun-pavilion.glb")


if __name__ == "__main__":
    build_hk_repulse_bay_pavilion()
    build_sz_wutong_summit_stone()
    build_gz_liede_bridge_pylon()
    build_zh_hzmb_tower()
    build_dg_yinping_tower()
    build_zs_wugui_pavilion()
    build_jm_guifeng_temple()
    build_hz_luofu_feiyun_pavilion()
    print("=== ALL 8 GBA SUMMIT & BRIDGE BATCH-4 GLBs BAKED ===")
