"""
Bake 8 bespoke 1:1 Blender Draco GLB urban, island & bridge landmarks across GBA (Batch 5 — crosses 300+ pack100 GLBs!):
  1. Hong Kong: Ocean Park Summit Maritime Train Station (hk-ocean-park-train.glb)
  2. Shenzhen: Shenzhen Bay Bridge Tilted Cable-Stayed Pylon (sz-bay-bridge-pylon.glb)
  3. Guangzhou: Haixin Curved Pedestrian Bridge at Canton Tower (gz-haixin-bridge.glb)
  4. Macau: Grand Lisboa Golden Lotus Skyscraper (mo-grand-lisboa.glb)
  5. Zhuhai: Dong'ao Island Honeymoon Pavilion & Lighthouse (zh-dongao-lighthouse.glb)
  6. Jiangmen: Shangchuan / Xiachuan Island Wave Archway (jm-chuandao-gate.glb)
  7. Foshan: Qiandenghu Kuixingge 7-Story Illuminated Pagoda (fs-qiandenghu-pavilion.glb)
  8. Dongguan: Humen Pearl River Suspension Bridge Tower (dg-humen-bridge-tower.glb)

Run headless inside sandbox:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_8_gba_scenic_batch5.py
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


# 1. Hong Kong — Ocean Park Maritime Summit Train Station
def build_hk_ocean_park_train():
    clear_scene()
    brass = make_mat("SubBrass", (0.78, 0.58, 0.24), 0.78, 0.28)
    navy = make_mat("OceanNavy", (0.08, 0.24, 0.44), 0.3, 0.35)
    glass = make_mat("CyanPort", (0.16, 0.80, 0.96), 0.2, 0.14, (0.12, 0.75, 0.95), 1.6)
    cream = make_mat("StationCream", (0.94, 0.92, 0.86), 0.08, 0.48)

    add_box("Hall", (0, 4.8, 0), (24.0, 9.6, 14.0), cream)
    add_cyl("ArchedRoof", (0, 9.6, 0), 7.4, 24.4, navy, verts=24, rot=(0, 0, math.pi / 2))
    add_sphere("BrassDome", (0, 14.5, 0), 4.2, brass, segs=18, rings=12)
    for px in (-7.5, -2.5, 2.5, 7.5):
        add_cyl(f"Porthole_{px}", (px, 5.2, 7.1), 1.35, 0.25, glass, verts=18, rot=(math.pi / 2, 0, 0))
    add_cn_sign("香港海洋公园", (0, 11.4, 7.4), 1.5, glass)
    export_draco("hk-ocean-park-train.glb")


# 2. Shenzhen — Shenzhen Bay Bridge Tilted Cable-Stayed Pylon
def build_sz_bay_bridge_pylon():
    clear_scene()
    white = make_mat("PylonWhite", (0.94, 0.96, 0.98), 0.22, 0.38)
    deck = make_mat("DeckSteel", (0.28, 0.32, 0.38), 0.4, 0.5)
    glow = make_mat("BayCyan", (0.18, 0.86, 1.0), 0.2, 0.18, (0.15, 0.82, 1.0), 2.2)

    # Iconic single tilted concrete tower leaning gracefully toward the bay
    add_box("TiltedTower", (0, 38.0, 4.0), (4.6, 78.0, 6.2), white, rot=(0.14, 0, 0))
    add_box("BridgeDeck", (0, 14.0, 0), (18.0, 2.4, 62.0), deck)
    for cz in (-26, -18, -10, 12, 20, 28):
        len_c = math.hypot(cz - 6.0, 52.0)
        ang = math.atan2(cz - 6.0, 52.0)
        add_cyl(f"Stay_{cz}", (0, 42.0, (cz + 6.0) * 0.5), 0.2, len_c, glow, verts=8, rot=(ang, 0, 0))
    add_cn_sign("深圳湾大桥", (0, 22.0, 8.5), 1.8, glow)
    export_draco("sz-bay-bridge-pylon.glb")


# 3. Guangzhou — Haixin Curved Pedestrian Bridge at Canton Tower
def build_gz_haixin_bridge():
    clear_scene()
    white = make_mat("HaixinWhite", (0.96, 0.97, 0.99), 0.35, 0.28)
    warm_deck = make_mat("TimberDeck", (0.68, 0.48, 0.30), 0.08, 0.6)
    neon = make_mat("HaixinGold", (1.0, 0.86, 0.42), 0.2, 0.18, (1.0, 0.82, 0.32), 2.2)

    # Sweeping curved pedestrian bridge deck + inclined harp arch spanning 52m
    for i in range(13):
        t = (i - 6) / 6.0
        z = t * 26.0
        x = (1 - t * t) * 5.2
        y = 4.2 + (1 - t * t) * 4.5
        add_box(f"Deck_{i}", (x, y, z), (7.6, 0.75, 4.6), warm_deck)
        ay = y + (1 - t * t) * 14.5 + 1.8
        add_box(f"ArchRib_{i}", (x + 3.4, ay, z), (1.1, 1.4, 4.8), white)
        add_cyl(f"Hanger_{i}", (x + 3.4, 0.5 * (y + ay), z), 0.1, max(1.0, ay - y), neon, verts=6)
    add_cn_sign("海心桥", (8.8, 12.0, 0), 1.6, neon, rot=(math.pi / 2, 0, -math.pi / 2))
    export_draco("gz-haixin-bridge.glb")


# 4. Macau — Grand Lisboa Golden Lotus Skyscraper
def build_mo_grand_lisboa():
    clear_scene()
    gold_glass = make_mat("LisboaGold", (0.96, 0.76, 0.20), 0.86, 0.16, (0.95, 0.72, 0.15), 0.65)
    egg_glow = make_mat("LisboaEgg", (1.0, 0.88, 0.45), 0.3, 0.18, (1.0, 0.80, 0.25), 2.2)
    steel = make_mat("LisboaFrame", (0.85, 0.72, 0.32), 0.82, 0.24)

    # Iconic illuminated LED orb podium ("The Egg")
    add_sphere("LedEggPodium", (0, 14.0, 0), 15.5, egg_glow, segs=24, rings=16, scale=(1.05, 0.92, 1.05))
    # Sculpted golden lotus-petal tower rising to 108m
    add_cone("LotusLower", (0, 44.0, 0), 7.5, 16.5, 36.0, gold_glass, verts=12)
    add_cone("LotusUpper", (0, 78.0, 0), 16.5, 4.2, 34.0, gold_glass, verts=12)
    # 8 blooming golden lotus fins flaring outward
    for i in range(8):
        ang = (i / 8.0) * math.pi * 2.0
        add_box(f"Petal_{i}", (math.cos(ang) * 12.5, 62.0, math.sin(ang) * 12.5), (1.2, 42.0, 6.2), steel, rot=(0, -ang, 0.18))
    add_cyl("CrownSpire", (0, 102.0, 0), 0.45, 16.0, egg_glow, verts=10)
    add_cn_sign("澳门新葡京", (0, 18.0, 16.4), 1.8, egg_glow)
    export_draco("mo-grand-lisboa.glb")


# 5. Zhuhai — Dong'ao Island Honeymoon Pavilion & Coastal Lighthouse
def build_zh_dongao_lighthouse():
    clear_scene()
    white = make_mat("IslandWhite", (0.96, 0.96, 0.94), 0.08, 0.42)
    terracotta = make_mat("IslandTerra", (0.80, 0.32, 0.22), 0.12, 0.48)
    beacon = make_mat("IslandGlow", (1.0, 0.94, 0.68), 0.1, 0.15, (1.0, 0.90, 0.52), 3.0)

    add_cyl("BaseTerrace", (0, 1.2, 0), 8.2, 2.4, white, verts=16)
    add_cyl("Tower1", (0, 6.5, 0), 5.2, 8.2, white, verts=12)
    add_cone("Roof1", (0, 11.4, 0), 6.8, 4.4, 2.2, terracotta, verts=12)
    add_cyl("Tower2", (0, 15.6, 0), 3.6, 6.4, white, verts=12)
    add_cyl("Lantern", (0, 20.2, 0), 2.4, 2.8, beacon, verts=16)
    add_cone("Roof2", (0, 23.2, 0), 3.6, 0.2, 3.4, terracotta, verts=12)
    add_cn_sign("东澳岛蜜月阁", (0, 4.8, 5.5), 1.3, beacon)
    export_draco("zh-dongao-lighthouse.glb")


# 6. Jiangmen — Shangchuan / Xiachuan Island Wave Archway
def build_jm_chuandao_gate():
    clear_scene()
    white = make_mat("WaveWhite", (0.95, 0.97, 0.99), 0.15, 0.35)
    ocean = make_mat("OceanBlue", (0.06, 0.54, 0.84), 0.25, 0.28)
    glow = make_mat("ResortGlow", (0.28, 0.92, 1.0), 0.1, 0.2, (0.22, 0.88, 1.0), 2.4)

    for side in (-1, 1):
        add_box(f"WavePillar_{side}", (side * 8.5, 5.5, 0), (2.4, 11.0, 3.2), ocean, rot=(0, 0, -side * 0.18))
    add_box("WaveBeam", (0, 11.2, 0), (20.5, 2.2, 3.4), white)
    add_sphere("WaveCrestL", (-7.5, 13.0, 0), 2.8, ocean, segs=14, rings=10, scale=(1.6, 0.6, 0.8))
    add_sphere("WaveCrestR", (7.5, 13.0, 0), 2.8, ocean, segs=14, rings=10, scale=(1.6, 0.6, 0.8))
    add_cn_sign("上下川岛", (0, 11.4, 1.9), 1.55, glow)
    export_draco("jm-chuandao-gate.glb")


# 7. Foshan — Qiandenghu Kuixingge 7-Story Illuminated Pagoda
def build_fs_qiandenghu_pavilion():
    clear_scene()
    crimson = make_mat("KuixingRed", (0.74, 0.14, 0.14), 0.15, 0.40)
    gold_light = make_mat("KuixingGold", (1.0, 0.84, 0.28), 0.45, 0.22, (1.0, 0.80, 0.22), 2.2)
    tile = make_mat("KuixingTile", (0.18, 0.24, 0.30), 0.24, 0.36)

    y = 0.0
    for s in range(7):
        r = 6.4 - s * 0.55
        h = 4.6 - s * 0.22
        add_cyl(f"Floor_{s}", (0, y + h * 0.5, 0), r, h, crimson, verts=8)
        add_cone(f"Eave_{s}", (0, y + h + 0.55, 0), r + 1.8, r - 0.2, 1.3, tile, verts=8)
        add_cyl(f"GlowBand_{s}", (0, y + h, 0), r + 1.5, 0.22, gold_light, verts=8)
        y += h + 0.5
    add_cone("TopSpire", (0, y + 3.2, 0), 2.6, 0.18, 5.8, gold_light, verts=8)
    add_cn_sign("千灯湖魁星阁", (0, 4.2, 6.7), 1.3, gold_light)
    export_draco("fs-qiandenghu-pavilion.glb")


# 8. Dongguan — Humen Pearl River Suspension Bridge Tower
def build_dg_humen_bridge_tower():
    clear_scene()
    concrete = make_mat("HumenConcrete", (0.90, 0.92, 0.94), 0.18, 0.42)
    deck = make_mat("HumenDeck", (0.28, 0.32, 0.38), 0.35, 0.5)
    cable_gold = make_mat("HumenCable", (0.98, 0.82, 0.30), 0.5, 0.24, (0.98, 0.78, 0.24), 2.0)

    for sx in (-12.0, 12.0):
        add_box(f"Leg_{sx}", (sx, 36.0, 0), (4.0, 72.0, 5.2), concrete)
    for by in (16.0, 44.0, 68.0):
        add_box(f"Cross_{by}", (0, by, 0), (26.0, 3.0, 4.4), concrete)
    add_box("RoadDeck", (0, 18.0, 0), (22.0, 2.2, 56.0), deck)
    # Parabolic glowing golden main suspension cables sweeping down both sides
    for side in (-12.0, 12.0):
        for seg in (-2, -1, 1, 2):
            z0 = seg * 12.0
            y0 = 71.0 - (seg * seg) * 8.5
            add_cyl(f"MainCable_{side}_{seg}", (side, y0, z0), 0.45, 14.5, cable_gold, verts=10, rot=(math.pi / 2 + (0.45 if seg > 0 else -0.45), 0, 0))
    add_cn_sign("虎门大桥", (0, 24.0, 6.2), 2.0, cable_gold)
    export_draco("dg-humen-bridge-tower.glb")


if __name__ == "__main__":
    build_hk_ocean_park_train()
    build_sz_bay_bridge_pylon()
    build_gz_haixin_bridge()
    build_mo_grand_lisboa()
    build_zh_dongao_lighthouse()
    build_jm_chuandao_gate()
    build_fs_qiandenghu_pavilion()
    build_dg_humen_bridge_tower()
    print("=== ALL 8 GBA BATCH-5 GLBs BAKED ===")
