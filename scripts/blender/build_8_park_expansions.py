"""
Bake 8 bespoke 1:1 Blender Draco GLB expansion buildings for the 4 flagship GBA theme parks:
  - Hong Kong Disneyland: Main Street USA Colonnade + Tomorrowland Space Mountain Dome
  - Zhuhai Chimelong Ocean Kingdom: Beluga Theater + Polar Penguin Pavilion
  - Guangzhou Chimelong Paradise: Grand International Circus Big-Top + U-Halfpipe Landmark
  - Shenzhen Happy Valley: Mayan Water Park Pyramid + 60m Space Shot Launch Tower

Run headless inside sandbox:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_8_park_expansions.py
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector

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


def add_uv_sphere(name, loc, radius, mat, segs=24, rings=14, scale=(1.0, 1.0, 1.0)):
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


# 1. HK Disneyland — Main Street USA Victorian Colonnade & Clock Archway
def build_hk_disney_main_street():
    clear_scene()
    cream = make_mat("CreamStucco", (0.96, 0.91, 0.82), 0.05, 0.55)
    pastel_pink = make_mat("PastelPink", (0.93, 0.72, 0.76), 0.05, 0.52)
    pastel_mint = make_mat("PastelMint", (0.68, 0.87, 0.84), 0.05, 0.52)
    slate_roof = make_mat("SlateRoof", (0.18, 0.24, 0.34), 0.2, 0.4)
    gold = make_mat("GoldTrim", (0.92, 0.74, 0.25), 0.75, 0.25)
    warm_glass = make_mat("WarmWindow", (1.0, 0.88, 0.58), 0.1, 0.15, (1.0, 0.82, 0.45), 1.4)
    sign_glow = make_mat("SignGlow", (1.0, 0.98, 0.92), 0.1, 0.2, (1.0, 0.95, 0.8), 2.4)

    # Twin Victorian shop blocks flanking a 12m central promenade
    for side in (-1, 1):
        cx = side * 12.5
        for idx, z_off in enumerate((-12.0, 0.0, 12.0)):
            wall_mat = pastel_pink if idx % 2 == 0 else pastel_mint
            add_box(f"Shop_{side}_{idx}", (cx, 5.5, z_off), (10.0, 11.0, 11.2), wall_mat)
            add_box(f"Roof_{side}_{idx}", (cx, 12.2, z_off), (10.8, 2.4, 11.6), slate_roof)
            add_box(f"Cornice_{side}_{idx}", (cx, 11.0, z_off), (10.6, 0.45, 11.6), cream)
            # Warm glowing shopfront windows facing the central street
            wx = cx - side * 5.05
            add_box(f"ShopWin_{side}_{idx}", (wx, 2.6, z_off), (0.18, 3.6, 8.2), warm_glass)
            add_box(f"UpWin_{side}_{idx}", (wx, 7.6, z_off), (0.18, 2.2, 7.4), warm_glass)
            # Awning canopy
            add_box(f"Awning_{side}_{idx}", (wx - side * 1.1, 4.7, z_off), (2.4, 0.28, 9.6), gold)

    # Iconic Central Victorian Entrance Archway & Clock Tower at Z = +17m
    add_box("ArchLeft", (-7.8, 6.2, 17.5), (3.6, 12.4, 4.2), cream)
    add_box("ArchRight", (7.8, 6.2, 17.5), (3.6, 12.4, 4.2), cream)
    add_box("ArchBridge", (0.0, 11.6, 17.5), (19.2, 3.2, 4.4), cream)
    add_cone("ClockTower", (0.0, 16.4, 17.5), 3.2, 0.3, 6.8, slate_roof, verts=8)
    add_cyl("ClockFace", (0.0, 13.8, 19.8), 1.35, 0.2, warm_glass, verts=24, rot=(math.pi / 2, 0, 0))
    add_cyl("SpireFinial", (0.0, 20.6, 17.5), 0.16, 2.2, gold, verts=12)
    add_cn_sign("美国小镇大街", (0.0, 11.5, 19.9), 1.35, sign_glow)

    export_draco("hk-disney-main-street.glb")


# 2. HK Disneyland — Tomorrowland Space Mountain Futurist Dome
def build_hk_disney_space_mountain():
    clear_scene()
    white = make_mat("SpaceWhite", (0.94, 0.96, 0.99), 0.25, 0.32)
    silver = make_mat("SpaceSilver", (0.72, 0.78, 0.86), 0.78, 0.24)
    neon_cyan = make_mat("NeonCyan", (0.2, 0.88, 1.0), 0.1, 0.2, (0.15, 0.85, 1.0), 2.8)
    dark_glass = make_mat("DarkGlass", (0.08, 0.14, 0.24), 0.6, 0.15)

    # Iconic fluted conical white Space Mountain shell (radius 22m, height 28m)
    add_cyl("BaseDrum", (0, 3.5, 0), 22.5, 7.0, white, verts=32)
    add_cone("LowerCone", (0, 14.0, 0), 22.0, 10.5, 14.0, white, verts=32)
    add_cone("UpperCone", (0, 24.5, 0), 10.5, 1.8, 7.5, white, verts=32)
    add_cyl("CrownRing", (0, 21.0, 0), 11.2, 0.7, neon_cyan, verts=32)
    add_cyl("BaseRing", (0, 7.1, 0), 22.8, 0.55, neon_cyan, verts=32)

    # 16 radial steel buttress ribs rising up the dome
    for i in range(16):
        ang = (i / 16.0) * math.pi * 2.0
        rx = math.cos(ang) * 16.8
        rz = math.sin(ang) * 16.8
        add_box(f"Rib_{i}", (rx, 13.5, rz), (0.65, 22.0, 2.2), silver, rot=(0.0, -ang, 0.42))

    # Futuristic entrance canopy facing +Z
    add_box("EntryCanopy", (0, 5.2, 23.5), (14.0, 0.65, 7.5), silver)
    add_box("EntryGlass", (0, 2.6, 21.6), (11.0, 5.0, 1.4), dark_glass)
    add_cn_sign("星战极速穿梭", (0, 6.2, 27.3), 1.4, neon_cyan)

    export_draco("hk-disney-space-mountain.glb")


# 3. Zhuhai Chimelong — Beluga Theater Wave Shell Dome
def build_zh_chimelong_beluga():
    clear_scene()
    shell_white = make_mat("ShellWhite", (0.95, 0.97, 0.99), 0.15, 0.35)
    ocean_teal = make_mat("OceanTeal", (0.06, 0.56, 0.76), 0.35, 0.28)
    glass_blue = make_mat("GlassBlue", (0.14, 0.48, 0.74), 0.4, 0.16, (0.1, 0.55, 0.85), 0.6)
    sign_white = make_mat("SignWhite", (1.0, 1.0, 1.0), 0.1, 0.2, (0.85, 0.97, 1.0), 2.5)

    add_cyl("TheaterBase", (0, 5.0, 0), 24.0, 10.0, glass_blue, verts=32)
    add_uv_sphere("WaveDome", (0, 10.0, 0), 24.5, shell_white, segs=32, rings=16, scale=(1.05, 0.52, 0.92))
    # Twin sculptural ocean-wave crest arches over the dome
    for i, z_off in enumerate((-7.5, 0.0, 7.5)):
        add_cyl(f"WaveArch_{i}", (0, 14.2, z_off), 23.0 - abs(z_off) * 0.4, 1.1, ocean_teal, verts=28, rot=(math.pi / 2, 0, 0))
    # Front grand portico
    add_box("Portico", (0, 4.2, 24.5), (18.0, 8.4, 5.5), ocean_teal)
    add_box("PorticoGlass", (0, 3.6, 27.3), (14.0, 6.2, 0.4), glass_blue)
    add_cn_sign("长隆白鲸剧场", (0, 9.6, 27.4), 1.8, sign_white)

    export_draco("zh-chimelong-beluga-theater.glb")


# 4. Zhuhai Chimelong — Polar Penguin Iceberg Pavilion
def build_zh_chimelong_penguin():
    clear_scene()
    ice_white = make_mat("IceWhite", (0.90, 0.96, 1.0), 0.12, 0.26)
    glacier_blue = make_mat("GlacierBlue", (0.38, 0.78, 0.96), 0.25, 0.18, (0.25, 0.72, 0.98), 0.8)
    navy_trim = make_mat("NavyTrim", (0.09, 0.19, 0.34), 0.45, 0.35)
    sign_glow = make_mat("IceSign", (0.95, 0.99, 1.0), 0.1, 0.2, (0.6, 0.92, 1.0), 2.5)

    # Faceted crystalline iceberg main hall + 4 angular glacier spires
    add_cyl("MainHall", (0, 5.5, 0), 19.0, 11.0, ice_white, verts=8)
    add_cone("IcePeakCenter", (0, 17.5, 0), 16.5, 1.5, 13.0, glacier_blue, verts=6)
    for ang_deg, dist, h in ((30, 12.0, 14.0), (140, 13.0, 12.0), (225, 12.5, 15.0), (315, 11.5, 11.0)):
        ang = math.radians(ang_deg)
        add_cone(f"Spire_{ang_deg}", (math.cos(ang) * dist, h * 0.5 + 3.0, math.sin(ang) * dist), 6.2, 0.6, h, ice_white, verts=5)
    add_box("EntryArch", (0, 4.2, 18.8), (13.5, 8.4, 3.8), navy_trim)
    add_box("EntryGlass", (0, 3.6, 20.8), (9.8, 6.2, 0.35), glacier_blue)
    add_cn_sign("极地企鹅馆", (0, 9.4, 20.9), 1.65, sign_glow)

    export_draco("zh-chimelong-penguin-pavilion.glb")


# 5. Guangzhou Chimelong — Grand International Circus Big-Top Dome
def build_gz_chimelong_circus():
    clear_scene()
    crimson = make_mat("CircusRed", (0.78, 0.12, 0.18), 0.15, 0.42)
    gold = make_mat("CircusGold", (0.94, 0.74, 0.22), 0.65, 0.26, (0.95, 0.72, 0.18), 0.45)
    ivory = make_mat("CircusIvory", (0.97, 0.94, 0.86), 0.08, 0.48)
    crown_glow = make_mat("CrownGlow", (1.0, 0.92, 0.65), 0.2, 0.2, (1.0, 0.82, 0.32), 2.8)

    # Grand circular circus arena drum (radius 26m) + dramatic big-top tent cone
    add_cyl("ArenaDrum", (0, 6.5, 0), 26.0, 13.0, ivory, verts=32)
    add_cyl("GoldBelt", (0, 13.0, 0), 26.6, 1.4, gold, verts=32)
    add_cone("BigTopRoof", (0, 22.5, 0), 26.5, 3.5, 18.0, crimson, verts=16)
    # 8 golden tent ribs radiating down from the crown
    for i in range(8):
        ang = (i / 8.0) * math.pi * 2.0
        add_box(f"TentRib_{i}", (math.cos(ang) * 14.5, 22.0, math.sin(ang) * 14.5), (0.85, 23.0, 1.2), gold, rot=(0.0, -ang, 0.85))
    add_cyl("CrownRing", (0, 31.8, 0), 4.6, 1.8, crown_glow, verts=24)
    add_cone("CrownSpire", (0, 36.2, 0), 1.4, 0.12, 7.2, gold, verts=12)

    # Grand Circus Entrance Marquee
    add_box("Marquee", (0, 5.2, 26.5), (18.0, 10.4, 5.2), crimson)
    add_box("MarqueeTrim", (0, 10.5, 26.8), (18.8, 1.1, 5.6), gold)
    add_cn_sign("长隆国际大马戏", (0, 12.2, 29.5), 1.8, crown_glow)

    export_draco("gz-chimelong-circus.glb")


# 6. Guangzhou Chimelong — U-Halfpipe Coaster Giant Arch Landmark
def build_gz_chimelong_u_coaster():
    clear_scene()
    orange = make_mat("TrackOrange", (0.95, 0.42, 0.12), 0.55, 0.28)
    blue = make_mat("TowerBlue", (0.08, 0.36, 0.72), 0.6, 0.3)
    steel = make_mat("Steel", (0.78, 0.82, 0.88), 0.82, 0.24)
    glow = make_mat("GlowSign", (1.0, 0.96, 0.85), 0.1, 0.2, (1.0, 0.85, 0.35), 2.4)

    # Giant parabolic U-shaped halfpipe twin towers (span 44m, peak height 32m)
    steps = 18
    for i in range(steps):
        t0 = -1.0 + (2.0 * i) / steps
        t1 = -1.0 + (2.0 * (i + 1)) / steps
        tm = 0.5 * (t0 + t1)
        x0, y0 = t0 * 22.0, 3.0 + (t0 * t0) * 29.0
        x1, y1 = t1 * 22.0, 3.0 + (t1 * t1) * 29.0
        xm, ym = 0.5 * (x0 + x1), 0.5 * (y0 + y1)
        seg_len = math.hypot(x1 - x0, y1 - y0)
        ang = math.atan2(y1 - y0, x1 - x0)
        add_box(f"UTrack_{i}", (xm, ym, 0.0), (seg_len + 0.3, 1.25, 3.6), orange, rot=(0.0, 0.0, ang))
        if i % 3 == 0:
            add_cyl(f"UPillar_{i}", (xm, ym * 0.5, 0.0), 0.65, ym, blue, verts=12)

    # Boarding station deck at bottom of U
    add_box("StationDeck", (0, 1.5, 0), (14.0, 3.0, 9.0), steel)
    add_box("SkateCar", (0, 4.1, 0), (5.2, 1.4, 3.8), glow)
    add_cn_sign("U型滑板", (0, 8.2, 4.8), 1.6, glow)

    export_draco("gz-chimelong-u-coaster.glb")


# 7. Shenzhen Happy Valley — Mayan Water Park Stepped Pyramid
def build_sz_happy_valley_maya():
    clear_scene()
    sandstone = make_mat("MayaStone", (0.76, 0.64, 0.46), 0.05, 0.72)
    dark_stone = make_mat("MayaTrim", (0.52, 0.42, 0.30), 0.08, 0.78)
    water_cyan = make_mat("MayaWater", (0.08, 0.72, 0.88), 0.15, 0.12, (0.05, 0.65, 0.85), 0.85)
    gold = make_mat("MayaGold", (0.92, 0.74, 0.22), 0.7, 0.28)
    sign_glow = make_mat("MayaSign", (1.0, 0.96, 0.82), 0.1, 0.2, (1.0, 0.88, 0.45), 2.4)

    # 5-tier stepped Mayan pyramid (base 32m x 32m, height 22m)
    for tier in range(5):
        w = 32.0 - tier * 5.0
        y = 2.0 + tier * 3.8
        add_box(f"MayaTier_{tier}", (0, y, 0), (w, 3.8, w), sandstone if tier % 2 == 0 else dark_stone)
    # Summit temple sanctuary
    add_box("SummitTemple", (0, 21.8, 0), (9.0, 5.2, 9.0), sandstone)
    add_box("SummitCrest", (0, 25.0, 0), (9.8, 1.2, 9.8), gold)
    # Cascading turquoise water chute down the front staircase (+Z)
    add_box("WaterfallChute", (0, 10.5, 11.2), (6.4, 22.0, 1.2), water_cyan, rot=(0.56, 0, 0))
    # Splash pool apron at base
    add_box("SplashPool", (0, 0.35, 18.5), (22.0, 0.7, 8.5), water_cyan)
    add_cn_sign("玛雅水公园", (0, 22.8, 4.7), 1.45, sign_glow)

    export_draco("sz-happy-valley-maya.glb")


# 8. Shenzhen Happy Valley — 60m Space Shot Rocket Drop Tower
def build_sz_happy_valley_space_shot():
    clear_scene()
    truss_white = make_mat("TrussWhite", (0.88, 0.91, 0.95), 0.65, 0.3)
    red_accent = make_mat("RocketRed", (0.86, 0.16, 0.18), 0.5, 0.28)
    cyan_glow = make_mat("LaunchCyan", (0.12, 0.88, 1.0), 0.2, 0.18, (0.1, 0.85, 1.0), 2.8)
    dark_base = make_mat("PadDark", (0.18, 0.22, 0.28), 0.4, 0.5)

    # Launch pad base + 4 vertical corner columns rising 54m
    add_cyl("LaunchPad", (0, 1.4, 0), 9.5, 2.8, dark_base, verts=16)
    for sx in (-2.2, 2.2):
        for sz in (-2.2, 2.2):
            add_cyl(f"Col_{sx}_{sz}", (sx, 28.0, sz), 0.38, 54.0, truss_white, verts=10)
    # Horizontal bracing rings every 6m
    for h in range(6, 55, 6):
        add_box(f"BraceA_{h}", (0, h, 0), (4.8, 0.35, 4.8), red_accent if h % 12 == 0 else truss_white)
    # Rider gondola ring clamped mid-tower
    add_cyl("RiderRing", (0, 24.0, 0), 4.6, 1.8, cyan_glow, verts=20)
    # Rocket crown + glowing spire reaching 62m
    add_cone("TowerCrown", (0, 58.0, 0), 3.6, 0.25, 8.0, red_accent, verts=16)
    add_cyl("CrownBeacon", (0, 54.8, 0), 3.8, 0.9, cyan_glow, verts=20)
    add_cn_sign("太空梭", (0, 4.5, 9.6), 1.6, cyan_glow)

    export_draco("sz-happy-valley-space-shot.glb")


if __name__ == "__main__":
    build_hk_disney_main_street()
    build_hk_disney_space_mountain()
    build_zh_chimelong_beluga()
    build_zh_chimelong_penguin()
    build_gz_chimelong_circus()
    build_gz_chimelong_u_coaster()
    build_sz_happy_valley_maya()
    build_sz_happy_valley_space_shot()
    print("=== ALL 8 FLAGSHIP THEME PARK EXPANSION GLBs BAKED ===")
