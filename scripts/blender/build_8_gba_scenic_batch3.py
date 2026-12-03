"""
Bake 8 bespoke 1:1 Blender Draco GLB cultural & coastal landmarks across GBA (Batch 3):
  1. Hong Kong: Tsim Sha Tsui Heritage Clock Tower (hk-victoria-clock-tower.glb)
  2. Macau: Ruins of St. Paul's Baroque Facade & Grand Steps (mo-ruins-st-paul.glb)
  3. Guangzhou: Chen Clan Ancestral Hall Lingnan Roof Pavilion (gz-chen-clan-hall.glb)
  4. Shenzhen: Dapeng Ming-Dynasty Coastal Fortress Gate (sz-dapeng-fortress.glb)
  5. Zhuhai: Zhuhai Fisher Girl Coastal Pearl Sculpture (zh-fisher-girl.glb)
  6. Foshan: Shunde Huagai Culinary Heritage Archway (fs-shunde-food-street.glb)
  7. Huizhou: Xunliao / Double Moon Bay Coastal Lighthouse (hz-double-moon-tower.glb)
  8. Zhaoqing: Dinghu Mountain Bronze Nine-Dragon Tripod (zq-dinghu-baoding.glb)

Run headless inside sandbox:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_8_gba_scenic_batch3.py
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


# 1. Hong Kong — Tsim Sha Tsui 44m Red-Brick Heritage Clock Tower
def build_hk_clock_tower():
    clear_scene()
    red_brick = make_mat("EdwardianBrick", (0.66, 0.23, 0.18), 0.06, 0.62)
    granite = make_mat("GraniteTrim", (0.88, 0.85, 0.79), 0.08, 0.54)
    copper = make_mat("AgedCopper", (0.28, 0.56, 0.48), 0.65, 0.32)
    clock_glow = make_mat("ClockFaceGlow", (1.0, 0.94, 0.76), 0.1, 0.18, (1.0, 0.90, 0.62), 2.4)

    add_box("GraniteBase", (0, 3.5, 0), (8.6, 7.0, 8.6), granite)
    add_box("BrickShaft", (0, 17.5, 0), (7.4, 21.0, 7.4), red_brick)
    add_box("ClockChamber", (0, 30.8, 0), (8.2, 6.0, 8.2), granite)
    # 4 illuminated clock faces
    for rx, rz, ry in ((0, 4.2, 0), (0, -4.2, math.pi), (4.2, 0, math.pi / 2), (-4.2, 0, -math.pi / 2)):
        add_cyl(f"Clock_{rx}_{rz}", (rx, 30.8, rz), 1.9, 0.22, clock_glow, verts=24, rot=(math.pi / 2, 0, ry))
    add_cyl("BelfryCupola", (0, 36.2, 0), 3.1, 4.8, granite, verts=8)
    add_sphere("CopperDome", (0, 39.2, 0), 3.2, copper, segs=16, rings=10)
    add_cyl("LightningSpire", (0, 43.4, 0), 0.16, 4.8, copper, verts=10)
    add_cn_sign("尖沙咀钟楼", (0, 7.6, 4.45), 1.15, clock_glow)
    export_draco("hk-victoria-clock-tower.glb")


# 2. Macau — Ruins of St. Paul's Baroque Granite Facade & Grand Steps
def build_mo_ruins_st_paul():
    clear_scene()
    granite = make_mat("BaroqueGranite", (0.82, 0.78, 0.70), 0.06, 0.68)
    trim = make_mat("CarvedLimestone", (0.90, 0.86, 0.78), 0.08, 0.58)
    bronze = make_mat("BronzeStatue", (0.36, 0.28, 0.18), 0.75, 0.34)
    warm_uplight = make_mat("HeritageLight", (1.0, 0.90, 0.64), 0.1, 0.2, (1.0, 0.86, 0.48), 2.2)

    # Grand ceremonial staircase leading up to the facade (+Z)
    for s in range(6):
        add_box(f"Step_{s}", (0, 0.4 + s * 0.65, 11.5 - s * 1.6), (22.0, 0.65, 2.2), granite)
    # 5-tier baroque facade (23m wide x 27m tall)
    add_box("Tier1", (0, 7.2, 0), (23.0, 7.4, 2.4), granite)
    add_box("Tier2", (0, 14.0, 0), (21.4, 6.2, 2.2), granite)
    add_box("Tier3", (0, 19.6, 0), (15.6, 5.2, 2.0), granite)
    add_cone("TriangularPediment", (0, 24.4, 0), 8.2, 0.6, 4.6, trim, verts=4, rot=(0, math.pi / 4, 0))
    # Classical Corinthian pilasters across the front
    for px in (-9.6, -4.8, 0.0, 4.8, 9.6):
        add_cyl(f"Pilaster1_{px}", (px, 7.2, 1.35), 0.45, 7.0, trim, verts=12)
        if abs(px) < 8.5:
            add_cyl(f"Pilaster2_{px}", (px, 14.0, 1.25), 0.42, 5.8, trim, verts=12)
    # Central bronze cross & niche sculptures
    add_box("TopCrossV", (0, 28.0, 0), (0.32, 2.4, 0.32), bronze)
    add_box("TopCrossH", (0, 28.4, 0), (1.35, 0.32, 0.32), bronze)
    add_cn_sign("大三巴牌坊", (0, 11.1, 1.55), 1.4, warm_uplight)
    export_draco("mo-ruins-st-paul.glb")


# 3. Guangzhou — Chen Clan Ancestral Hall (Lingnan Glazed-Roof Pavilion)
def build_gz_chen_clan_hall():
    clear_scene()
    grey_brick = make_mat("LingnanGreyBrick", (0.46, 0.48, 0.50), 0.08, 0.66)
    crimson = make_mat("HallCrimson", (0.72, 0.14, 0.14), 0.12, 0.44)
    emerald_tile = make_mat("EmeraldGlaze", (0.10, 0.48, 0.34), 0.32, 0.28)
    gold = make_mat("PlaqueGold", (0.95, 0.78, 0.24), 0.75, 0.24, (0.98, 0.82, 0.28), 1.8)

    add_box("StonePlatform", (0, 0.9, 0), (28.0, 1.8, 16.0), grey_brick)
    add_box("MainHall", (0, 5.5, -1.0), (24.0, 7.6, 12.0), grey_brick)
    for x in (-9.6, -4.8, 0.0, 4.8, 9.6):
        add_cyl(f"Col_{x}", (x, 5.2, 5.6), 0.42, 7.2, crimson, verts=14)
    # Double-tier Lingnan sweeping pitched roof + ornate ridge sculpture
    add_box("LowerRoof", (0, 10.2, 0), (27.6, 1.4, 15.8), emerald_tile)
    add_box("UpperRoof", (0, 12.8, -0.4), (22.0, 2.8, 10.6), emerald_tile)
    add_box("RoofRidge", (0, 14.8, -0.4), (22.8, 1.2, 1.1), gold)
    add_cn_sign("陈家祠", (0, 8.6, 6.1), 1.65, gold)
    export_draco("gz-chen-clan-hall.glb")


# 4. Shenzhen — Dapeng Ming-Dynasty Coastal Fortress Gate
def build_sz_dapeng_fortress():
    clear_scene()
    stone = make_mat("FortressStone", (0.54, 0.52, 0.48), 0.06, 0.78)
    crimson = make_mat("GateCrimson", (0.68, 0.15, 0.14), 0.12, 0.48)
    roof_dark = make_mat("MingTile", (0.20, 0.22, 0.26), 0.2, 0.45)
    gold = make_mat("MingGold", (0.95, 0.78, 0.26), 0.7, 0.25, (0.96, 0.80, 0.30), 1.8)

    # Thick stone fortress rampart flanking a central arched gate opening
    add_box("WallLeft", (-9.0, 4.2, 0), (11.0, 8.4, 7.2), stone)
    add_box("WallRight", (9.0, 4.2, 0), (11.0, 8.4, 7.2), stone)
    add_box("GateLintel", (0, 6.8, 0), (7.6, 3.2, 7.2), stone)
    # Crenellated battlements
    for bx in range(-13, 14, 3):
        add_box(f"Merlon_{bx}", (bx, 9.0, 3.3), (1.6, 1.2, 0.7), stone)
    # Two-story Ming watchtower atop the gate
    add_box("TowerPavilion", (0, 11.4, 0), (14.5, 4.8, 6.2), crimson)
    add_box("TowerRoof1", (0, 14.4, 0), (17.2, 1.4, 8.6), roof_dark)
    add_box("TowerRoof2", (0, 16.4, 0), (12.8, 1.8, 6.2), roof_dark)
    add_cn_sign("大鹏所城", (0, 7.2, 3.85), 1.45, gold)
    export_draco("sz-dapeng-fortress.glb")


# 5. Zhuhai — Zhuhai Fisher Girl Coastal Pearl Sculpture
def build_zh_fisher_girl():
    clear_scene()
    sea_rock = make_mat("SeaBoulder", (0.46, 0.44, 0.40), 0.05, 0.85)
    granite_statue = make_mat("StatueGranite", (0.86, 0.84, 0.79), 0.1, 0.42)
    pearl_glow = make_mat("PearlGlow", (1.0, 0.98, 0.90), 0.2, 0.1, (1.0, 0.94, 0.72), 3.2)

    # Sculpted coastal sea boulders base
    add_sphere("RockMain", (0, 2.2, 0), 5.2, sea_rock, segs=12, rings=8, scale=(1.3, 0.65, 1.1))
    add_sphere("RockSub", (3.6, 1.4, 1.8), 3.1, sea_rock, segs=10, rings=6, scale=(1.1, 0.6, 1.0))
    # Graceful 9m granite statue silhouette raising a glowing pearl aloft
    add_cone("DraperySkirt", (0, 6.2, 0), 2.1, 1.0, 5.2, granite_statue, verts=16)
    add_cyl("Torso", (0, 10.0, 0), 0.85, 2.8, granite_statue, verts=16)
    add_sphere("Head", (0, 12.1, 0), 0.78, granite_statue, segs=16, rings=12)
    add_cyl("ArmL", (-1.1, 12.8, 0), 0.26, 3.4, granite_statue, verts=10, rot=(0, 0, -0.45))
    add_cyl("ArmR", (1.1, 12.8, 0), 0.26, 3.4, granite_statue, verts=10, rot=(0, 0, 0.45))
    add_sphere("GlowingPearl", (0, 14.8, 0), 0.95, pearl_glow, segs=20, rings=14)
    add_cn_sign("珠海渔女", (0, 3.4, 5.6), 1.35, pearl_glow)
    export_draco("zh-fisher-girl.glb")


# 6. Foshan — Shunde Huagai Culinary Heritage Archway
def build_fs_shunde_food_street():
    clear_scene()
    cream = make_mat("ShundeCream", (0.94, 0.88, 0.76), 0.06, 0.52)
    crimson = make_mat("LanternRed", (0.82, 0.14, 0.16), 0.15, 0.35, (0.90, 0.18, 0.15), 1.4)
    jade = make_mat("ShundeJade", (0.12, 0.50, 0.42), 0.22, 0.36)
    gold = make_mat("FoodGold", (0.98, 0.82, 0.28), 0.7, 0.24, (1.0, 0.84, 0.30), 2.2)

    for x in (-7.2, 7.2):
        add_box(f"Pier_{x}", (x, 4.6, 0), (2.2, 9.2, 2.2), cream)
    add_box("ArchLintel", (0, 9.2, 0), (18.0, 2.2, 2.4), cream)
    add_box("RoofCap", (0, 11.1, 0), (19.6, 1.4, 3.6), jade)
    # Hanging glowing red lanterns across the food street archway
    for lx in (-4.8, -2.4, 0.0, 2.4, 4.8):
        add_sphere(f"Lantern_{lx}", (lx, 7.4, 0), 0.58, crimson, segs=12, rings=8)
    add_cn_sign("顺德美食街", (0, 9.3, 1.35), 1.5, gold)
    export_draco("fs-shunde-food-street.glb")


# 7. Huizhou — Xunliao / Double Moon Bay Coastal Lighthouse
def build_hz_double_moon_tower():
    clear_scene()
    white = make_mat("LighthouseWhite", (0.96, 0.97, 0.99), 0.1, 0.38)
    cobalt = make_mat("CoastalCobalt", (0.08, 0.36, 0.78), 0.2, 0.34)
    beacon = make_mat("BeaconGlow", (1.0, 0.96, 0.72), 0.1, 0.15, (1.0, 0.92, 0.55), 3.6)

    add_cyl("BasePlinth", (0, 2.0, 0), 5.6, 4.0, cobalt, verts=20)
    add_cone("LowerShaft", (0, 12.0, 0), 4.4, 3.1, 16.0, white, verts=24)
    add_cyl("CobaltBand", (0, 14.0, 0), 3.9, 3.2, cobalt, verts=24)
    add_cyl("GalleryDeck", (0, 20.6, 0), 4.2, 0.9, cobalt, verts=24)
    add_cyl("LanternGlass", (0, 23.0, 0), 2.5, 3.8, beacon, verts=20)
    add_cone("LanternDome", (0, 26.6, 0), 2.9, 0.15, 3.6, cobalt, verts=20)
    add_cn_sign("巽寮湾灯塔", (0, 4.8, 4.8), 1.3, beacon)
    export_draco("hz-double-moon-tower.glb")


# 8. Zhaoqing — Dinghu Mountain Bronze Nine-Dragon Tripod (Baoding)
def build_zq_dinghu_baoding():
    clear_scene()
    granite = make_mat("AltarGranite", (0.82, 0.80, 0.76), 0.06, 0.62)
    bronze = make_mat("ImperialBronze", (0.32, 0.42, 0.34), 0.78, 0.32)
    gold = make_mat("BronzeGold", (0.94, 0.78, 0.28), 0.82, 0.24, (0.96, 0.80, 0.32), 1.8)

    # 3-tier circular stepped granite altar
    add_cyl("Altar1", (0, 0.8, 0), 11.5, 1.6, granite, verts=24)
    add_cyl("Altar2", (0, 2.2, 0), 9.0, 1.4, granite, verts=24)
    add_cyl("Altar3", (0, 3.4, 0), 6.5, 1.2, granite, verts=24)
    # Massive ceremonial bronze cauldron on 3 tripod legs + twin handles
    for i in range(3):
        ang = (i / 3.0) * math.pi * 2.0
        add_cyl(f"Leg_{i}", (math.cos(ang) * 2.4, 6.2, math.sin(ang) * 2.4), 0.72, 4.6, bronze, verts=14)
    add_sphere("CauldronBowl", (0, 9.6, 0), 3.8, bronze, segs=24, rings=14, scale=(1.0, 0.78, 1.0))
    add_cyl("CauldronRim", (0, 11.8, 0), 4.0, 0.9, gold, verts=24)
    for sx in (-3.8, 3.8):
        add_box(f"EarHandle_{sx}", (sx, 13.4, 0), (0.65, 2.8, 1.6), bronze)
    add_cn_sign("鼎湖山宝鼎", (0, 2.6, 9.2), 1.4, gold)
    export_draco("zq-dinghu-baoding.glb")


if __name__ == "__main__":
    build_hk_clock_tower()
    build_mo_ruins_st_paul()
    build_gz_chen_clan_hall()
    build_sz_dapeng_fortress()
    build_zh_fisher_girl()
    build_fs_shunde_food_street()
    build_hz_double_moon_tower()
    build_zq_dinghu_baoding()
    print("=== ALL 8 GBA CULTURAL & COASTAL BATCH-3 GLBs BAKED ===")
