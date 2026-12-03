"""Bake 8 flagship scenic venue 1:1 Draco GLBs across the GBA (Whale Shark Hall, Disney Castle, Peak Tower, etc.)."""
import math
import os
import bpy

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT_DIR = os.path.join(REPO_ROOT, "client/public/models/world/landmarks/pack100")
os.makedirs(OUT_DIR, exist_ok=True)
FONT_PATH = "/System/Library/Fonts/STHeiti Medium.ttc"


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, color, metallic=0.0, roughness=0.45, emission=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission is not None and strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = strength
    return m


def box(name, loc, dim, m, rot=(0, 0, 0), bevel=0.08):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    o.dimensions = dim
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        mod = o.modifiers.new("Bevel", "BEVEL")
        mod.width = min(bevel, min(dim) * 0.16)
        mod.segments = 2
    o.data.materials.append(m)
    return o


def cyl(name, loc, r, h, m, verts=24, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    o.data.materials.append(m)
    return o


def cone(name, loc, r1, r2, h, m, verts=24):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=h, location=loc)
    o = bpy.context.object
    o.name = name
    o.data.materials.append(m)
    return o


def sphere(name, loc, r, scale, m):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=16, radius=r, location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(m)
    return o


def sign(text, loc, size, m):
    if not text or not os.path.exists(FONT_PATH):
        return
    bpy.ops.object.text_add(location=loc, rotation=(math.pi / 2, 0, 0))
    o = bpy.context.object
    o.data.body = text
    o.data.size = size
    o.data.extrude = size * 0.14
    o.data.align_x = "CENTER"
    o.data.align_y = "CENTER"
    o.data.font = bpy.data.fonts.load(FONT_PATH, check_existing=True)
    bpy.ops.object.convert(target="MESH")
    bpy.context.object.data.materials.append(m)


def export_glb(slug):
    bpy.ops.object.select_all(action="SELECT")
    for o in list(bpy.context.scene.objects):
        if o.type == "MESH":
            bpy.context.view_layer.objects.active = o
            for mod in list(o.modifiers):
                try:
                    bpy.ops.object.modifier_apply(modifier=mod.name)
                except Exception:
                    pass
    path = os.path.join(OUT_DIR, f"{slug}.glb")
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    return os.path.getsize(path)


def build_whale_shark_hall():
    """Zhuhai Chimelong Whale Shark Aquarium: giant sculptural blue whale shark dome + glowing plaza."""
    m_blue = mat("OceanBlue", (0.06, 0.36, 0.68), 0.35, 0.28)
    m_teal = mat("AquaDome", (0.10, 0.56, 0.78), 0.45, 0.22)
    m_white = mat("BellyWhite", (0.90, 0.94, 0.98), 0.12, 0.38)
    m_glass = mat("AquariumGlass", (0.14, 0.42, 0.62), 0.80, 0.12)
    m_glow = mat("SignGlow", (1, 1, 1), 0.1, 0.2, (0.85, 0.96, 1.0), 2.5)

    box("BaseHall", (0, 0, 9), (64, 48, 18), m_white, bevel=0.3)
    box("GlassFront", (0, -24.2, 7), (36, 2.2, 13), m_glass, bevel=0.1)
    # Sculptural 52m whale shark body arching above the hall
    sphere("SharkBody", (0, 2, 26), 1.0, (24, 14, 11), m_blue)
    sphere("SharkHead", (0, -18, 22), 1.0, (13, 10, 8), m_teal)
    box("DorsalFin", (0, 6, 39), (2.4, 12, 11), m_blue, rot=(-0.28, 0, 0), bevel=0.3)
    box("TailFin", (0, 26, 36), (2.2, 10, 20), m_blue, rot=(0.35, 0, 0), bevel=0.3)
    for sx in (-1, 1):
        box(f"PecFin_{sx}", (sx * 24, -6, 21), (16, 8, 1.8), m_teal, rot=(0, sx * 0.22, sx * 0.28), bevel=0.2)
    sign("长隆鲸鲨馆", (0, -25.8, 15.6), 3.2, m_glow)


def build_disney_castle():
    """Hong Kong Disneyland Castle of Magical Dreams: multi-spire fairytale pink/gold/royal-blue castle."""
    m_pink = mat("CastlePink", (0.93, 0.84, 0.86), 0.08, 0.44)
    m_stone = mat("CastleStone", (0.88, 0.85, 0.80), 0.06, 0.50)
    m_blue = mat("RoyalBlueRoof", (0.14, 0.30, 0.68), 0.32, 0.26)
    m_gold = mat("FairyGold", (0.92, 0.74, 0.26), 0.82, 0.22)
    m_purple = mat("SpireViolet", (0.46, 0.24, 0.62), 0.28, 0.30)

    box("KeepBase", (0, 0, 8), (38, 30, 16), m_stone, bevel=0.2)
    box("UpperKeep", (0, 1, 20), (24, 20, 14), m_pink, bevel=0.18)
    # Central tall dream spire
    cyl("MainTower", (0, 0, 32), 4.2, 20, m_pink, verts=20)
    cone("MainSpire", (0, 0, 48.5), 4.8, 0.15, 13.5, m_blue, verts=20)
    cyl("GoldFinial", (0, 0, 56), 0.28, 3.0, m_gold, verts=12)
    # 6 surrounding fairytale turrets
    turrets = [(-14, -10, 22, 9, m_blue), (14, -10, 22, 9, m_blue), (-11, 8, 28, 11, m_purple),
               (11, 8, 28, 11, m_purple), (-6, -11, 26, 10, m_gold), (6, -11, 26, 10, m_gold)]
    for i, (tx, ty, th, sh, rm) in enumerate(turrets):
        cyl(f"Turret_{i}", (tx, ty, th / 2), 2.5, th, m_pink, verts=18)
        cone(f"Spire_{i}", (tx, ty, th + sh / 2), 3.0, 0.12, sh, rm, verts=18)


def build_gz_chimelong_gate():
    """Guangzhou Chimelong Paradise festive grand rainbow entrance arch."""
    m_red = mat("FestiveRed", (0.86, 0.18, 0.16), 0.18, 0.34)
    m_yellow = mat("SunnyYellow", (0.95, 0.74, 0.14), 0.22, 0.32)
    m_blue = mat("SkyBlue", (0.12, 0.48, 0.84), 0.20, 0.32)
    m_white = mat("WhiteArch", (0.94, 0.94, 0.92), 0.10, 0.42)
    m_glow = mat("SignGlow", (1, 0.98, 0.86), 0.1, 0.2, (1, 0.95, 0.78), 2.5)

    for sx in (-13, 13):
        cyl(f"Tower_{sx}", (sx, 0, 8), 3.2, 16, m_white, verts=20)
        cone(f"Cap_{sx}", (sx, 0, 19.5), 3.9, 0.2, 7.2, m_red if sx < 0 else m_blue, verts=20)
    box("MainSpan", (0, 0, 11.5), (24, 3.8, 3.6), m_yellow, bevel=0.14)
    box("TopRibbon", (0, 0, 14.2), (18, 4.0, 1.8), m_red, bevel=0.10)
    sign("长隆欢乐世界", (0, -2.2, 11.6), 2.1, m_glow)


def build_dameisha_tower():
    """Dameisha Wishing Tower: iconic coastal white lighthouse observation tower + beach deck."""
    m_white = mat("MarineWhite", (0.94, 0.95, 0.96), 0.18, 0.32)
    m_blue = mat("CoastalBlue", (0.14, 0.48, 0.76), 0.45, 0.22)
    m_glass = mat("ObsGlass", (0.18, 0.46, 0.64), 0.82, 0.12)
    m_wood = mat("Boardwalk", (0.62, 0.44, 0.26), 0.05, 0.58)

    box("Deck", (0, 0, 0.4), (24, 24, 0.8), m_wood, bevel=0.06)
    cyl("Shaft", (0, 0, 14), 3.6, 28, m_white, verts=28)
    cyl("ObsDeck", (0, 0, 29.5), 7.8, 4.2, m_glass, verts=28)
    cyl("RoofDisc", (0, 0, 32.2), 8.6, 1.2, m_blue, verts=28)
    cone("Spire", (0, 0, 37), 2.2, 0.15, 8.5, m_white, verts=20)


def build_peak_tower():
    """Hong Kong Peak Tower (凌霄阁): iconic inverted-wok cantilevered observation building."""
    m_white = mat("PeakWhite", (0.90, 0.90, 0.88), 0.15, 0.36)
    m_glass = mat("PeakGlass", (0.16, 0.32, 0.44), 0.82, 0.14)
    m_bronze = mat("PeakBronze", (0.56, 0.42, 0.28), 0.65, 0.30)
    m_glow = mat("SignGlow", (1, 0.98, 0.9), 0.1, 0.2, (1, 0.94, 0.8), 2.2)

    box("LowerCore", (0, 0, 9), (34, 24, 18), m_glass, bevel=0.14)
    # Iconic upward-flaring wok bowl roof (Sky Terrace 428)
    box("BowlMid", (0, 0, 20.5), (48, 28, 4.5), m_white, bevel=0.22)
    box("BowlTop", (0, 0, 24.8), (60, 32, 4.2), m_bronze, bevel=0.28)
    box("SkyTerrace", (0, 0, 27.4), (56, 28, 1.0), m_white, bevel=0.08)
    sign("凌霄阁", (0, -16.4, 24.8), 2.8, m_glow)


def build_luofu_cable_station():
    """Luofu Mountain Alpine Cableway lower station with Lingnan upturned eaves."""
    m_wall = mat("LingnanWall", (0.90, 0.88, 0.82), 0.05, 0.55)
    m_tile = mat("EmeraldTile", (0.12, 0.42, 0.30), 0.28, 0.26)
    m_red = mat("TimberRed", (0.64, 0.14, 0.12), 0.12, 0.42)
    m_glass = mat("StationGlass", (0.18, 0.34, 0.42), 0.78, 0.15)
    m_glow = mat("SignGlow", (1, 0.96, 0.82), 0.1, 0.2, (1, 0.94, 0.76), 2.2)

    box("StationBody", (0, 0, 5), (28, 18, 10), m_wall, bevel=0.12)
    box("GlassBay", (0, -9.2, 4.5), (16, 1.0, 7.5), m_glass, bevel=0.06)
    box("LowerEave", (0, 0, 10.4), (32, 22, 1.2), m_tile, bevel=0.14)
    box("UpperHall", (0, 0, 13), (20, 12, 4.2), m_red, bevel=0.1)
    box("UpperRoof", (0, 0, 15.6), (24, 15, 1.4), m_tile, bevel=0.16)
    sign("罗浮山索道", (0, -11.2, 10.6), 1.8, m_glow)


def build_house_of_water():
    """Macau City of Dreams House of Dancing Water sculptural golden-wave theater."""
    m_gold = mat("MacauGold", (0.86, 0.68, 0.28), 0.78, 0.22)
    m_dark = mat("ObsidianGlass", (0.10, 0.14, 0.22), 0.85, 0.12)
    m_glow = mat("SignGlow", (1, 0.96, 0.84), 0.1, 0.2, (1, 0.92, 0.72), 2.4)

    cyl("TheaterDrum", (0, 0, 13), 26, 26, m_dark, verts=36)
    for k in range(3):
        cyl(f"GoldRing_{k}", (0, 0, 6 + k * 8.5), 27.2 - k * 0.5, 1.4, m_gold, verts=36)
    cyl("CrownRoof", (0, 0, 26.8), 24, 2.0, m_gold, verts=36)
    sign("水舞间剧院", (0, -27.6, 14.5), 2.8, m_glow)


def build_zumiao_stage():
    """Foshan Zumiao Wanfu Opera Stage (万福台) + lion dance pavilion."""
    m_brick = mat("BlueBrick", (0.44, 0.47, 0.50), 0.06, 0.62)
    m_red = mat("StageRed", (0.70, 0.14, 0.12), 0.15, 0.36)
    m_gold = mat("CarvedGold", (0.88, 0.68, 0.20), 0.76, 0.26)
    m_tile = mat("GreyTile", (0.24, 0.27, 0.30), 0.20, 0.42)
    m_glow = mat("SignGlow", (1, 0.95, 0.74), 0.1, 0.2, (1, 0.92, 0.68), 2.2)

    box("StagePlinth", (0, 0, 1.0), (20, 14, 2.0), m_brick, bevel=0.06)
    box("BackScreen", (0, 5.2, 5.8), (16, 1.2, 7.6), m_gold, bevel=0.08)
    for sx in (-7.5, -2.5, 2.5, 7.5):
        cyl(f"Col_{sx}", (sx, -5.2, 5.8), 0.34, 7.6, m_red, verts=14)
    box("MainRoof", (0, 0, 10.6), (23, 17, 1.8), m_tile, bevel=0.16)
    box("Ridge", (0, 0, 12.0), (21, 0.9, 1.1), m_gold, bevel=0.08)
    sign("万福台", (0, -5.9, 9.2), 1.5, m_glow)


SPECS = [
    ("zh-chimelong-whale-shark", build_whale_shark_hall, "珠海长隆鲸鲨馆"),
    ("hk-disney-castle", build_disney_castle, "香港迪士尼奇妙梦想城堡"),
    ("gz-chimelong-gate", build_gz_chimelong_gate, "广州长隆欢乐世界正门"),
    ("sz-dameisha-tower", build_dameisha_tower, "大梅沙海滨愿望塔"),
    ("hk-peak-tower", build_peak_tower, "太平山顶凌霄阁"),
    ("hz-luofu-cable-station", build_luofu_cable_station, "罗浮山高山索道站"),
    ("mo-house-of-water", build_house_of_water, "新濠天地水舞间剧院"),
    ("fs-zumiao-stage", build_zumiao_stage, "佛山祖庙万福台"),
]


def main():
    total = 0
    for slug, fn, label in SPECS:
        reset()
        fn()
        sz = export_glb(slug)
        total += sz
        print(f"[baked] {slug}.glb ({sz / 1024:.1f} KB) — {label}", flush=True)
    print(f"DONE: baked {len(SPECS)} flagship scenic GLBs ({total / 1024:.1f} KB total)", flush=True)


if __name__ == "__main__":
    main()
