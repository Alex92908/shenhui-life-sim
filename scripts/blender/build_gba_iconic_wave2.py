"""
Build 6 iconic GBA 1:1 Blender Draco GLB landmarks (Wave 2):
  1. zh-riyuebei-opera.glb      — 珠海大剧院「日月贝」(90m Great Sun Shell + 60m Moon Shell)
  2. hz-tanyue-howard.glb       — 惠州双月湾 · 檀悦豪生温泉度假酒店 (Waterdrop Sky-Pool Tower)
  3. sz-north-hsr-station.glb   — 深圳北站宏伟高铁枢纽外观 (Vaulted Wing Steel Roof + Glass Concourse)
  4. sz-oct-east.glb            — 深圳东部华侨城 · 茵特拉根瑞士小镇钟楼与城堡
  5. sz-gankeng-town.glb        — 深圳甘坑古镇 · 客家排屋与凤凰谷红灯笼塔楼
  6. hk-avenue-stars.glb        — 香港尖沙咀星光大道 · 金像奖女神雕塑与维港长廊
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


def add_sphere(name, loc, radius, mat, scale=(1, 1, 1), segs=24, rings=14):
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


def build_zh_riyuebei():
    clear_scene()
    m_pearl = make_mat("PearlShell", (0.96, 0.97, 0.99), metallic=0.25, roughness=0.18)
    m_inner = make_mat("WarmAmberGlow", (0.98, 0.78, 0.36), emission=(0.98, 0.74, 0.32), emission_strength=1.9)
    m_plaza = make_mat("SeasideGranite", (0.82, 0.82, 0.80), roughness=0.65)
    m_water = make_mat("ReflectPool", (0.06, 0.45, 0.68), metallic=0.5, roughness=0.12)

    add_cyl("IslandPodium", (0, 0, 1.5), 44.0, 3.0, m_plaza, verts=36)
    add_cyl("ReflectPool", (0, 0, 3.1), 40.5, 0.3, m_water, verts=36)
    # Great Sun Shell (大贝壳 — ~68m tall iconic split bivalve shell)
    add_sphere("SunShellL", (-11.0, -2.5, 31.0), 26.0, m_pearl, scale=(0.36, 0.95, 1.32), segs=28, rings=18)
    add_sphere("SunShellR", (-3.5, 2.5, 31.0), 25.0, m_pearl, scale=(0.34, 0.92, 1.28), segs=28, rings=18)
    add_sphere("SunInnerCore", (-7.2, 0, 26.0), 17.0, m_inner, scale=(0.28, 0.75, 1.15), segs=20, rings=12)
    # Moon Shell (小贝壳 — ~45m tall companion shell)
    add_sphere("MoonShellL", (17.5, -1.8, 21.0), 17.5, m_pearl, scale=(0.35, 0.92, 1.26), segs=24, rings=14)
    add_sphere("MoonShellR", (22.8, 1.8, 21.0), 16.5, m_pearl, scale=(0.32, 0.88, 1.22), segs=24, rings=14)
    add_sphere("MoonInnerCore", (20.2, 0, 18.0), 11.5, m_inner, scale=(0.25, 0.72, 1.08), segs=18, rings=10)
    export_draco("zh-riyuebei-opera.glb")


def build_hz_tanyue_howard():
    clear_scene()
    m_white = make_mat("WaveBalcony", (0.95, 0.96, 0.98), metallic=0.15, roughness=0.28)
    m_glass = make_mat("OceanCurtain", (0.10, 0.48, 0.72), metallic=0.78, roughness=0.12)
    m_pool = make_mat("SkyInfinityPool", (0.12, 0.84, 0.96), emission=(0.10, 0.78, 0.94), emission_strength=1.8)
    m_gold = make_mat("ResortGold", (0.90, 0.72, 0.28), metallic=0.75, roughness=0.25)

    # Grand seaside resort podium + hot spring terrace
    add_box("ResortPodium", (0, 0, 4.5), (54.0, 26.0, 9.0), m_white)
    add_box("PodiumPool", (0, 11.0, 9.2), (38.0, 8.0, 0.6), m_pool)
    # Iconic Waterdrop / Wave-Curved 30-Story Resort Tower (~96m tall)
    for i in range(18):
        z = 11.0 + i * 4.6
        t = i / 17.0
        w = 34.0 * (0.72 + 0.35 * math.sin(t * math.pi))
        d = 15.0 * (0.82 + 0.22 * math.sin(t * math.pi))
        add_box(f"GlassFloor_{i}", (0, 0, z), (w * 0.92, d * 0.86, 3.8), m_glass)
        add_box(f"WaveSlab_{i}", (0, math.sin(t * math.pi * 2) * 1.4, z + 2.0), (w, d, 0.72), m_white)
    # Rooftop Cantilevered Sky Infinity Pool + Crown Halo
    add_box("SkyPoolDeck", (0, 3.0, 94.5), (30.0, 16.0, 2.2), m_white)
    add_box("SkyPoolWater", (0, 5.5, 95.8), (24.0, 9.5, 0.55), m_pool)
    add_cyl("CrownRing", (0, 0, 98.0), 12.0, 0.9, m_gold, verts=28)
    export_draco("hz-tanyue-howard.glb")


def build_sz_north_hsr():
    clear_scene()
    m_steel = make_mat("HsrWhiteSteel", (0.93, 0.95, 0.97), metallic=0.48, roughness=0.24)
    m_glass = make_mat("HsrBlueGlass", (0.12, 0.38, 0.62), metallic=0.82, roughness=0.12)
    m_stone = make_mat("PlazaGranite", (0.78, 0.79, 0.81), roughness=0.68)
    m_led = make_mat("HsrSignBlue", (0.18, 0.76, 0.98), emission=(0.16, 0.72, 0.98), emission_strength=2.4)

    # Elevated East/West Plaza Deck & Drop-off Viaduct
    add_box("PlazaDeck", (0, 0, 3.5), (120.0, 68.0, 7.0), m_stone)
    # Grand Glass Concourse Box
    add_box("MainConcourse", (0, 0, 17.0), (96.0, 52.0, 20.0), m_glass)
    # Monumental Winged Folded-Steel Roof Canopy (~126m span!)
    add_box("MainRoofCenter", (0, 0, 29.5), (124.0, 62.0, 3.2), m_steel)
    add_box("RoofWingL", (-48.0, 0, 32.5), (34.0, 64.0, 2.2), m_steel, rot=(0, -0.18, 0))
    add_box("RoofWingR", (48.0, 0, 32.5), (34.0, 64.0, 2.2), m_steel, rot=(0, 0.18, 0))
    # 9 Exposed Structural Steel Rib Trusses + Glowing Sign Band
    for i in range(9):
        rx = -48.0 + i * 12.0
        add_box(f"SteelRib_{i}", (rx, 0, 31.8), (1.4, 65.0, 2.6), m_steel)
    add_box("StationSignBand", (0, 26.8, 25.5), (42.0, 0.6, 2.4), m_led)
    export_draco("sz-north-hsr-station.glb")


def build_sz_oct_east():
    clear_scene()
    m_cream = make_mat("SwissStucco", (0.95, 0.90, 0.80), roughness=0.62)
    m_roof = make_mat("AlpineTerracotta", (0.72, 0.24, 0.16), roughness=0.52)
    m_timber = make_mat("DarkTimber", (0.32, 0.20, 0.12), roughness=0.72)
    m_clock = make_mat("ClockGold", (0.98, 0.86, 0.42), emission=(0.98, 0.84, 0.36), emission_strength=1.8)

    # Interlaken Swiss Town Hall + Steep Alpine Gable Roofs
    add_box("TownBase", (0, 0, 6.5), (36.0, 18.0, 13.0), m_cream)
    add_box("TimberTrim", (0, 9.2, 6.5), (36.4, 0.4, 1.1), m_timber)
    add_box("TownRoof", (0, 0, 16.5), (38.0, 14.0, 7.5), m_roof, rot=(0.45, 0, 0))
    # Iconic Gothic Alpine Clock Tower (~38m)
    add_box("ClockShaft", (0, 0, 16.0), (8.2, 8.2, 26.0), m_cream)
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=6.8, radius2=0.3, depth=13.5, location=(0, 0, 35.5), rotation=(0, 0, math.pi / 4))
    spire = bpy.context.active_object
    spire.name = "ClockSpire"
    spire.data.materials.append(m_roof)
    add_cyl("ClockFace", (0, 4.3, 24.5), 2.2, 0.35, m_clock, verts=20, rot=(math.pi / 2, 0, 0))
    export_draco("sz-oct-east.glb")


def build_sz_gankeng_town():
    clear_scene()
    m_wall = make_mat("HakkaWhiteWall", (0.92, 0.90, 0.85), roughness=0.72)
    m_tile = make_mat("GreyRoofTile", (0.24, 0.27, 0.31), roughness=0.65)
    m_wood = make_mat("HakkaTimber", (0.44, 0.24, 0.14), roughness=0.7)
    m_lantern = make_mat("FestivalRed", (0.94, 0.18, 0.14), emission=(0.94, 0.16, 0.12), emission_strength=2.2)

    # Hakka Courtyard & Multi-Tier Phoenix Valley Tower
    add_box("HakkaHallL", (-14.0, 0, 4.5), (14.0, 16.0, 9.0), m_wall)
    add_box("HakkaHallR", (14.0, 0, 4.5), (14.0, 16.0, 9.0), m_wall)
    add_box("HakkaRoofL", (-14.0, 0, 10.2), (16.5, 18.0, 2.6), m_tile)
    add_box("HakkaRoofR", (14.0, 0, 10.2), (16.5, 18.0, 2.6), m_tile)
    # 3-Tier Octagonal Hakka Watchtower (状元府 / 凤凰谷塔楼)
    for tier in range(3):
        z = 4.5 + tier * 6.5
        r = 7.2 - tier * 1.4
        add_cyl(f"TowerBody_{tier}", (0, -2.0, z), r, 5.5, m_wood if tier > 0 else m_wall, verts=8)
        bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=r + 2.4, radius2=r * 0.5, depth=2.6, location=(0, -2.0, z + 3.8))
        eave = bpy.context.active_object
        eave.name = f"TowerEave_{tier}"
        eave.data.materials.append(m_tile)
    # Festive glowing red Hakka lanterns across the courtyard
    for lx in (-10.0, -5.0, 0.0, 5.0, 10.0):
        add_sphere(f"Lantern_{lx}", (lx, 8.2, 6.2), 0.72, m_lantern, segs=10, rings=8)
    export_draco("sz-gankeng-town.glb")


def build_hk_avenue_stars():
    clear_scene()
    m_wood = make_mat("HarbourTeak", (0.54, 0.36, 0.20), roughness=0.68)
    m_gold = make_mat("FilmAwardGold", (0.96, 0.78, 0.24), metallic=0.88, roughness=0.18, emission=(0.85, 0.65, 0.15), emission_strength=0.6)
    m_stone = make_mat("StarPedestal", (0.18, 0.20, 0.24), metallic=0.35, roughness=0.42)
    m_glow = make_mat("StarGlow", (1.0, 0.88, 0.42), emission=(1.0, 0.85, 0.38), emission_strength=2.2)

    # Tsim Sha Tsui Victoria Harbour Promenade Deck
    add_box("PromenadeDeck", (0, 0, 0.6), (38.0, 12.0, 1.2), m_wood)
    # Sculpted Hong Kong Film Awards Goddess Statue on Tiered Pedestal (~14m)
    add_cyl("AwardBase1", (0, 0, 2.2), 4.2, 2.0, m_stone, verts=24)
    add_cyl("AwardBase2", (0, 0, 3.8), 2.8, 1.4, m_stone, verts=24)
    add_cyl("StatueBody", (0, 0, 7.6), 0.95, 6.2, m_gold, verts=16)
    add_sphere("StatueGlobe", (0, 0, 12.4), 1.65, m_glow, segs=18, rings=12)
    # Glowing Star Handprint Plaques along the handrail
    for sx in (-14.0, -8.5, 8.5, 14.0):
        add_box(f"StarPlaque_{sx}", (sx, 4.5, 1.5), (1.8, 0.6, 0.55), m_glow)
    export_draco("hk-avenue-stars.glb")


if __name__ == "__main__":
    build_zh_riyuebei()
    build_hz_tanyue_howard()
    build_sz_north_hsr()
    build_sz_oct_east()
    build_sz_gankeng_town()
    build_hk_avenue_stars()
