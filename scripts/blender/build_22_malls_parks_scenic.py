"""Bake 22 bespoke 1:1 Draco GLBs for GBA shopping malls, fresh markets, parks, and scenic gates.

Outputs into client/public/models/world/landmarks/pack100/*.glb and prints
the TypeScript entries for gbaIconicPack.ts.
Runs headless on macOS with zero EEVEE dependency.
"""
import math
import os
import sys
import bpy
import bmesh

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT_DIR = os.path.join(REPO_ROOT, "client/public/models/world/landmarks/pack100")
os.makedirs(OUT_DIR, exist_ok=True)
FONT_PATH = "/System/Library/Fonts/STHeiti Medium.ttc"


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, metallic=0.0, roughness=0.5, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission is not None and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def add_box(name, loc, dim, mat, bevel=0.06, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = dim
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = min(bevel, min(dim) * 0.18)
        mod.segments = 2
    obj.data.materials.append(mat)
    return obj


def add_cyl(name, loc, radius, depth, mat, verts=28, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(mat)
    return obj


def add_cone(name, loc, r1, r2, depth, mat, verts=8):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc)
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(mat)
    return obj


def add_sign_text(text, loc, size, mat, rot_x=math.pi / 2, rot_z=0.0):
    if not text or not os.path.exists(FONT_PATH):
        return None
    bpy.ops.object.text_add(location=loc, rotation=(rot_x, 0.0, rot_z))
    obj = bpy.context.object
    obj.data.body = text
    obj.data.size = size
    obj.data.extrude = size * 0.14
    obj.data.align_x = "CENTER"
    obj.data.align_y = "CENTER"
    obj.data.font = bpy.data.fonts.load(FONT_PATH, check_existing=True)
    bpy.ops.object.convert(target="MESH")
    obj = bpy.context.object
    obj.data.materials.append(mat)
    return obj


def export_glb(slug):
    bpy.ops.object.select_all(action="SELECT")
    for obj in list(bpy.context.scene.objects):
        if obj.type == "MESH":
            bpy.context.view_layer.objects.active = obj
            for mod in list(obj.modifiers):
                try:
                    bpy.ops.object.modifier_apply(modifier=mod.name)
                except Exception:
                    pass
    out_path = os.path.join(OUT_DIR, f"{slug}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    return os.path.getsize(out_path)


# ---------------------------------------------------------------------------
# Architectural Builders (PBR, bottom at z=0 in Blender -> y=0 in glTF)
# ---------------------------------------------------------------------------

def build_terraced_mall(sign_text, w=68, d=42, h=24, accent=(0.82, 0.66, 0.34), stone=(0.84, 0.80, 0.72), glass=(0.18, 0.34, 0.46)):
    """Curved/stepped flagship shopping mall (Uniwalk, Wanda, Guomao, Huamao, Huiyue, Daxin)."""
    m_stone = make_mat("Travertine", stone, 0.05, 0.42)
    m_glass = make_mat("CurtainGlass", glass, 0.78, 0.14)
    m_accent = make_mat("ChampagneGold", accent, 0.72, 0.26)
    m_dark = make_mat("MullionDark", (0.12, 0.14, 0.17), 0.65, 0.35)
    m_glow = make_mat("SignGlow", (1.0, 0.98, 0.92), 0.1, 0.2, (1.0, 0.96, 0.88), 2.4)

    # 3 stepped commercial podium tiers
    tiers = [(w, d, h * 0.44, 0), (w * 0.92, d * 0.88, h * 0.32, h * 0.44), (w * 0.78, d * 0.72, h * 0.24, h * 0.76)]
    for i, (tw, td, th, z0) in enumerate(tiers):
        add_box(f"Tier_{i}", (0, 0, z0 + th / 2), (tw, td, th), m_stone if i % 2 == 0 else m_glass, bevel=0.28)
        # Champagne gold cornice band
        add_box(f"Band_{i}", (0, 0, z0 + th - 0.35), (tw + 0.9, td + 0.9, 0.72), m_accent, bevel=0.08)

    # Grand curved glass atrium entrance on south face (-Y in Blender)
    add_cyl("AtriumGlass", (0, -d * 0.46, h * 0.42), w * 0.17, h * 0.84, m_glass, verts=32)
    add_cyl("AtriumRoof", (0, -d * 0.46, h * 0.85), w * 0.19, 0.7, m_accent, verts=32)
    # Entrance cantilever canopy
    add_box("Canopy", (0, -d * 0.56, 5.4), (w * 0.38, 7.5, 0.55), m_dark, bevel=0.06)
    add_box("CanopyTrim", (0, -d * 0.56 - 3.65, 5.4), (w * 0.38, 0.25, 0.65), m_accent, bevel=0.04)

    # Vertical architectural fins along front facade
    fin_count = 12
    for k in range(fin_count):
        fx = -w * 0.44 + k * (w * 0.88 / (fin_count - 1))
        if abs(fx) < w * 0.19:
            continue
        add_box(f"Fin_{k}", (fx, -d * 0.505, h * 0.38), (0.45, 0.9, h * 0.74), m_accent, bevel=0.04)

    # Rooftop skylight & glowing Chinese signage
    add_box("Skylight", (0, 0, h + 1.4), (w * 0.42, d * 0.32, 2.8), m_glass, bevel=0.12)
    add_sign_text(sign_text, (0, -d * 0.52, h * 0.88), max(2.2, w * 0.052), m_glow, rot_x=math.pi / 2, rot_z=0.0)


def build_sams_club(sign_text="山姆会员商店"):
    """Sam's Club Qianhai flagship warehouse club: crisp white panels + royal blue fascia band + glass entry."""
    w, d, h = 76, 52, 16.5
    m_white = make_mat("InsulatedPanel", (0.91, 0.92, 0.94), 0.12, 0.48)
    m_blue = make_mat("SamsBlue", (0.04, 0.34, 0.68), 0.25, 0.34)
    m_green = make_mat("SamsGreen", (0.36, 0.68, 0.22), 0.15, 0.4)
    m_glass = make_mat("EntryGlass", (0.16, 0.28, 0.38), 0.8, 0.12)
    m_steel = make_mat("SteelDark", (0.16, 0.18, 0.21), 0.7, 0.32)
    m_glow = make_mat("WhiteSign", (1.0, 1.0, 1.0), 0.1, 0.2, (0.95, 0.98, 1.0), 2.5)

    add_box("MainHall", (0, 0, h / 2), (w, d, h), m_white, bevel=0.15)
    add_box("BlueFascia", (0, 0, h - 1.9), (w + 0.6, d + 0.6, 3.4), m_blue, bevel=0.08)
    add_box("GreenAccent", (0, -d / 2 - 0.38, h - 3.75), (w + 0.7, 0.28, 0.55), m_green, bevel=0.04)
    # Grand entry vestibule + steel canopy
    add_box("EntryGlassBox", (0, -d / 2 - 2.4, 4.2), (24, 4.8, 8.4), m_glass, bevel=0.06)
    add_box("EntryCanopy", (0, -d / 2 - 5.2, 8.6), (32, 8.5, 0.75), m_blue, bevel=0.08)
    for x in (-14, -5, 5, 14):
        add_cyl(f"Col_{x}", (x, -d / 2 - 8.2, 4.2), 0.32, 8.4, m_steel, verts=16)
    # Rooftop HVAC penthouses
    for x in (-20, 0, 20):
        add_box(f"HVAC_{x}", (x, 4, h + 1.2), (10, 7, 2.4), m_steel, bevel=0.06)
    add_sign_text(sign_text, (0, -d / 2 - 0.6, h - 1.8), 3.1, m_glow)


def build_fresh_market(sign_text="西乡农贸市场"):
    """Lingnan covered fresh market hall with pitched clerestory roof & terracotta awnings."""
    w, d, h = 44, 28, 10.5
    m_wall = make_mat("WarmStucco", (0.88, 0.84, 0.76), 0.04, 0.65)
    m_roof = make_mat("ZincRoof", (0.28, 0.33, 0.38), 0.65, 0.35)
    m_awning = make_mat("MarketAwning", (0.76, 0.24, 0.16), 0.08, 0.55)
    m_glass = make_mat("Clerestory", (0.22, 0.36, 0.44), 0.7, 0.18)
    m_glow = make_mat("MarketSign", (1.0, 0.96, 0.85), 0.1, 0.2, (1.0, 0.94, 0.8), 2.2)

    add_box("BaseHall", (0, 0, h * 0.38), (w, d, h * 0.76), m_wall, bevel=0.1)
    add_box("ClerestoryBand", (0, 0, h * 0.84), (w * 0.86, d * 0.62, h * 0.18), m_glass, bevel=0.05)
    add_box("LowerRoof", (0, 0, h * 0.77), (w + 2.2, d + 2.2, 0.55), m_roof, bevel=0.06)
    add_box("UpperRoof", (0, 0, h * 0.96), (w * 0.92, d * 0.68, 0.6), m_roof, bevel=0.08)
    # Street-facing terracotta awnings & market stalls
    add_box("FrontAwning", (0, -d / 2 - 1.6, 3.8), (w - 2, 3.2, 0.35), m_awning, bevel=0.04, rot=(0.2, 0, 0))
    add_box("SignBoard", (0, -d / 2 - 0.5, 6.2), (18, 0.5, 2.6), m_awning, bevel=0.05)
    add_sign_text(sign_text, (0, -d / 2 - 0.85, 6.2), 1.65, m_glow)


def build_huafa_wave_mall(sign_text="华发商都"):
    """Zhuhai Huafa Mall: sweeping twin commercial blocks bridged by an iconic curved sky-canopy."""
    m_stone = make_mat("PearlWhite", (0.90, 0.90, 0.88), 0.08, 0.36)
    m_glass = make_mat("SkyGlass", (0.20, 0.42, 0.58), 0.82, 0.12)
    m_canopy = make_mat("WaveCanopy", (0.76, 0.86, 0.96), 0.35, 0.22, (0.45, 0.68, 0.95), 0.55)
    m_gold = make_mat("TrimGold", (0.80, 0.64, 0.32), 0.72, 0.25)
    m_glow = make_mat("GlowWhite", (1, 1, 1), 0.1, 0.2, (1, 0.98, 0.92), 2.4)

    add_box("WestWing", (-26, 0, 9.5), (34, 34, 19), m_stone, bevel=0.22)
    add_box("EastWing", (26, 0, 9.5), (34, 34, 19), m_stone, bevel=0.22)
    add_box("CenterGallery", (0, 2, 7.5), (22, 26, 15), m_glass, bevel=0.14)
    # Iconic undulating sky canopy spanning 88m across the plaza
    for i in range(9):
        x = -40 + i * 10
        z = 21.2 + math.sin(i * 0.75) * 1.4
        add_box(f"WaveRib_{i}", (x, -4, z), (9.8, 22, 0.75), m_canopy, bevel=0.08)
    add_box("GoldFascia", (0, -17.2, 18.2), (86, 0.6, 1.1), m_gold, bevel=0.06)
    add_sign_text(sign_text, (0, -17.8, 18.4), 3.4, m_glow)


def build_teemall_twin(sign_text="天河城"):
    """Guangzhou Teemall: grand commercial podium + twin glass office/hotel towers."""
    m_stone = make_mat("GraniteWarm", (0.82, 0.77, 0.70), 0.08, 0.42)
    m_glass = make_mat("TealCurtain", (0.14, 0.36, 0.42), 0.82, 0.14)
    m_gold = make_mat("GoldBand", (0.82, 0.64, 0.28), 0.75, 0.25)
    m_glow = make_mat("SignGlow", (1, 0.98, 0.92), 0.1, 0.2, (1, 0.96, 0.86), 2.4)

    add_box("Podium", (0, 0, 14), (78, 50, 28), m_stone, bevel=0.25)
    add_box("PodiumBand", (0, 0, 27.6), (79, 51, 1.2), m_gold, bevel=0.08)
    add_cyl("AtriumEntry", (0, -24, 13.5), 14, 27, m_glass, verts=32)
    # Twin towers rising from podium
    add_box("WestTower", (-20, 4, 58), (22, 22, 60), m_glass, bevel=0.18)
    add_box("EastTower", (20, 4, 54), (22, 22, 52), m_glass, bevel=0.18)
    add_sign_text(sign_text, (0, -25.6, 25.0), 3.6, m_glow)


def build_happy_valley_gate(sign_text="深圳欢乐谷"):
    """Happy Valley Shenzhen main entrance arch with colorful twin Mediterranean turrets & colonnade."""
    m_cream = make_mat("StuccoCream", (0.94, 0.88, 0.76), 0.05, 0.55)
    m_red = make_mat("ThemeRed", (0.82, 0.18, 0.14), 0.15, 0.38)
    m_blue = make_mat("ThemeBlue", (0.14, 0.42, 0.78), 0.20, 0.34)
    m_gold = make_mat("ThemeGold", (0.92, 0.72, 0.22), 0.65, 0.28)
    m_glow = make_mat("ThemeGlow", (1.0, 0.95, 0.75), 0.1, 0.2, (1.0, 0.92, 0.65), 2.6)

    # Twin castle turrets flanking wide open gateway
    for sx in (-12, 12):
        add_cyl(f"TurretBase_{sx}", (sx, 0, 7.5), 3.4, 15, m_cream, verts=20)
        add_cone(f"TurretSpire_{sx}", (sx, 0, 18.2), 4.0, 0.15, 6.8, m_blue if sx < 0 else m_red, verts=20)
        add_cyl(f"Ring_{sx}", (sx, 0, 14.8), 3.7, 0.7, m_gold, verts=20)
    # Central festive arch bridge (open below for walking through!)
    add_box("ArchBeam", (0, 0, 11.2), (22, 3.6, 3.4), m_red, bevel=0.12)
    add_box("ArchCrown", (0, 0, 13.6), (14, 3.8, 1.8), m_gold, bevel=0.10)
    # Side ticket colonnades
    for sx in (-21, 21):
        add_box(f"WingRoof_{sx}", (sx, 0, 5.8), (11, 5.2, 0.9), m_blue, bevel=0.06)
        for cx in (-4, 0, 4):
            add_cyl(f"Col_{sx}_{cx}", (sx + cx, -1.8, 2.7), 0.35, 5.4, m_cream, verts=14)
    add_sign_text(sign_text, (0, -2.1, 11.4), 2.2, m_glow)


def build_lingnan_gate(sign_text, tile_color=(0.14, 0.46, 0.34), pillar_color=(0.86, 0.84, 0.78)):
    """Classic 4-pillar Lingnan stone & glazed-tile scenic park archway (Baiyun Mtn / Huizhou West Lake)."""
    m_stone = make_mat("GraniteGate", pillar_color, 0.05, 0.55)
    m_tile = make_mat("GlazedTile", tile_color, 0.25, 0.26)
    m_gold = make_mat("PlaqueGold", (0.86, 0.68, 0.22), 0.70, 0.28)
    m_red = make_mat("BeamRed", (0.62, 0.14, 0.12), 0.12, 0.42)
    m_glow = make_mat("PlaqueText", (1.0, 0.95, 0.75), 0.1, 0.2, (1.0, 0.92, 0.68), 2.2)

    # 4 granite columns with carved drum bases
    for px, ph in ((-8.2, 7.6), (-3.4, 10.2), (3.4, 10.2), (8.2, 7.6)):
        add_box(f"Base_{px}", (px, 0, 0.7), (1.35, 1.8, 1.4), m_stone, bevel=0.06)
        add_cyl(f"Pillar_{px}", (px, 0, ph / 2 + 0.4), 0.42, ph, m_stone, verts=16)
    # Crossbeams & tiered glazed eaves (center bay completely open to walk through!)
    add_box("CenterBeam", (0, 0, 7.8), (7.6, 1.1, 1.4), m_red, bevel=0.05)
    add_box("CenterRoof", (0, 0, 10.8), (9.4, 3.6, 1.1), m_tile, bevel=0.14)
    add_box("CenterRidge", (0, 0, 11.6), (8.6, 0.6, 0.65), m_gold, bevel=0.05)
    for sx in (-5.8, 5.8):
        add_box(f"SideBeam_{sx}", (sx, 0, 6.2), (4.8, 0.9, 1.1), m_red, bevel=0.05)
        add_box(f"SideRoof_{sx}", (sx, 0, 8.2), (6.0, 3.0, 0.95), m_tile, bevel=0.12)
    add_sign_text(sign_text, (0, -0.7, 7.85), 1.35, m_glow)


def build_lianhuashan_plaza():
    """Lianhuashan Summit Plaza: grand stepped granite terrace, bronze statue pedestal & balustrade."""
    m_granite = make_mat("SummitGranite", (0.76, 0.74, 0.70), 0.06, 0.58)
    m_dark = make_mat("PolishedPlinth", (0.24, 0.23, 0.22), 0.22, 0.32)
    m_bronze = make_mat("PatinaBronze", (0.34, 0.26, 0.18), 0.82, 0.34)

    add_box("Step1", (0, 0, 0.4), (24, 18, 0.8), m_granite, bevel=0.06)
    add_box("Step2", (0, 0, 1.1), (18, 13, 0.7), m_granite, bevel=0.06)
    add_box("PedestalBase", (0, 1.5, 3.2), (6.2, 4.2, 3.6), m_dark, bevel=0.08)
    add_box("PedestalCap", (0, 1.5, 5.2), (5.0, 3.4, 0.5), m_granite, bevel=0.05)
    # Sculpted stride statue silhouette in bronze
    add_cyl("StatueTorso", (0, 1.5, 8.1), 0.95, 4.8, m_bronze, verts=16)
    add_cyl("StatueHead", (0, 1.5, 11.1), 0.52, 1.0, m_bronze, verts=16)
    # Perimeter stone balustrade
    for sx in (-11.6, 11.6):
        add_box(f"Rail_{sx}", (sx, 0, 1.3), (0.45, 17.5, 1.0), m_granite, bevel=0.04)


def build_coastal_pavilion(sign_text="", style="wave"):
    """Modern coastal / waterside park pavilion (SZ Bay Sunrise, Talent Park Qiuxian, Zhuhai Yeli)."""
    m_white = make_mat("ArchWhite", (0.93, 0.93, 0.91), 0.12, 0.34)
    m_timber = make_mat("WarmCedar", (0.58, 0.38, 0.22), 0.06, 0.52)
    m_glass = make_mat("PavilionGlass", (0.22, 0.42, 0.52), 0.78, 0.12)
    m_stone = make_mat("DeckStone", (0.72, 0.71, 0.68), 0.05, 0.6)
    m_glow = make_mat("SignGlow", (1, 0.98, 0.92), 0.1, 0.2, (1, 0.96, 0.88), 2.0)

    add_box("Deck", (0, 0, 0.35), (26, 16, 0.7), m_stone, bevel=0.06)
    if style == "wave":
        # Sweeping timber-and-white cantilevered coastal roof
        add_box("Canopy1", (0, 0, 5.6), (24, 12, 0.65), m_white, bevel=0.14, rot=(0.08, 0, 0))
        add_box("TimberSoffit", (0, 0, 5.15), (22.5, 10.8, 0.3), m_timber, bevel=0.04, rot=(0.08, 0, 0))
        for x in (-9, -3, 3, 9):
            add_cyl(f"Col_{x}", (x, 2.5, 2.8), 0.28, 5.0, m_white, verts=16)
    else:
        # Two-story modern Lingnan waterside pavilion (Qiuxian / Songshanhu)
        add_box("GlassCore", (0, 0, 3.8), (16, 10, 6.2), m_glass, bevel=0.08)
        add_box("Eave1", (0, 0, 4.4), (24, 15, 0.55), m_white, bevel=0.08)
        add_box("UpperBox", (0, 0, 8.4), (12, 8, 3.6), m_timber, bevel=0.08)
        add_box("Eave2", (0, 0, 10.6), (19, 13, 0.65), m_white, bevel=0.10)
    if sign_text:
        add_sign_text(sign_text, (0, -6.4, 5.9 if style == "wave" else 10.6), 1.35, m_glow)


def build_hex_pavilion(tiers=1, roof_color=(0.14, 0.44, 0.32)):
    """Traditional Lingnan hexagonal lakeside pavilion (Zhaoqing Qixing Crags / Yuexiu / Songshanhu)."""
    m_stone = make_mat("CarvedStone", (0.82, 0.80, 0.76), 0.05, 0.58)
    m_red = make_mat("VermilionCol", (0.68, 0.14, 0.12), 0.12, 0.38)
    m_roof = make_mat("GlazedRoof", roof_color, 0.28, 0.25)
    m_gold = make_mat("FinialGold", (0.88, 0.70, 0.22), 0.78, 0.24)

    add_cyl("Platform", (0, 0, 0.45), 6.2, 0.9, m_stone, verts=6)
    for k in range(6):
        ang = k * math.pi / 3
        add_cyl(f"Col_{k}", (math.cos(ang) * 4.4, math.sin(ang) * 4.4, 3.4), 0.28, 5.4, m_red, verts=12)
    add_cone("Roof1", (0, 0, 7.6), 7.2, 1.2, 3.0, m_roof, verts=6)
    top_z = 9.1
    if tiers >= 2:
        add_cyl("UpperCore", (0, 0, 10.4), 3.2, 3.4, m_red, verts=6)
        add_cone("Roof2", (0, 0, 13.4), 5.6, 0.4, 2.8, m_roof, verts=6)
        top_z = 14.8
    add_cyl("Finial", (0, 0, top_z + 0.7), 0.22, 1.4, m_gold, verts=12)


SPECS = [
    # --- Track 1: 12 Large Shopping Malls & Fresh Markets ---
    ("sz-uniwalk", "sz", "深圳 · 宝安中心", "宝安壹方城购物中心", "mall", 22.5535, 113.8878, 26, 76, lambda: build_terraced_mall("壹方城", 74, 46, 26, (0.85, 0.68, 0.34))),
    ("sz-sams-qianhai", "sz", "深圳 · 前海", "前海山姆会员商店", "mall", 22.5178, 113.9022, 17, 78, lambda: build_sams_club("山姆会员商店")),
    ("sz-wanda-longgang", "sz", "深圳 · 龙岗平湖", "龙岗万达广场", "mall", 22.7195, 114.2345, 25, 72, lambda: build_terraced_mall("万达广场", 70, 44, 25, (0.86, 0.66, 0.28))),
    ("sz-xixiang-market", "sz", "深圳 · 宝安西乡", "西乡农贸市场", "market", 22.5762, 113.8685, 11, 46, lambda: build_fresh_market("西乡农贸市场")),
    ("gz-teemall", "gz", "广州 · 天河商圈", "广州天河城", "mall", 23.1318, 113.3212, 88, 80, lambda: build_teemall_twin("天河城")),
    ("gz-wanda-panyu", "gz", "广州 · 番禺万博", "番禺万达广场", "mall", 23.0085, 113.3468, 24, 68, lambda: build_terraced_mall("万达广场", 66, 42, 24, (0.84, 0.64, 0.28))),
    ("dg-minying-guomao", "dg", "东莞 · 南城CBD", "民盈·国贸城", "mall", 23.0148, 113.7575, 28, 76, lambda: build_terraced_mall("国贸城", 74, 46, 28, (0.82, 0.68, 0.38), (0.86, 0.84, 0.80))),
    ("fs-wanda-nanhai", "fs", "佛山 · 千灯湖", "南海万达广场", "mall", 23.0635, 113.1525, 24, 68, lambda: build_terraced_mall("万达广场", 68, 42, 24, (0.85, 0.65, 0.30))),
    ("zh-huafa-mall", "zh", "珠海 · 南屏", "珠海华发商都", "mall", 22.2286, 113.5162, 23, 88, lambda: build_huafa_wave_mall("华发商都")),
    ("zs-daxin-mall", "zs", "中山 · 石岐", "大信·新都汇", "mall", 22.5365, 113.3832, 24, 66, lambda: build_terraced_mall("大信新都汇", 64, 40, 24, (0.80, 0.56, 0.28))),
    ("hz-huamao-mall", "hz", "惠州 · 江北CBD", "惠州华贸天地", "mall", 23.1095, 114.4165, 26, 72, lambda: build_terraced_mall("华贸天地", 70, 44, 26, (0.78, 0.66, 0.40))),
    ("jm-huiyue-mall", "jm", "江门 · 蓬江", "江门汇悦·大融城", "mall", 22.6078, 113.0812, 24, 66, lambda: build_terraced_mall("大融城", 64, 40, 24, (0.82, 0.60, 0.30))),

    # --- Track 2: 10 Key Parks & Scenic Spot Entrances/Pavilions ---
    ("sz-happy-valley-gate", "sz", "深圳 · 华侨城", "深圳欢乐谷正门牌楼", "attraction", 22.5418, 113.9792, 22, 54, lambda: build_happy_valley_gate("深圳欢乐谷")),
    ("sz-lianhuashan-plaza", "sz", "深圳 · 莲花山公园", "莲花山山顶广场", "park", 22.5531, 114.0585, 12, 26, build_lianhuashan_plaza),
    ("sz-bay-sunrise-pavilion", "sz", "深圳 · 深圳湾公园", "深圳湾日出剧场观海亭", "park", 22.5175, 113.9565, 7, 28, lambda: build_coastal_pavilion("深圳湾公园", "wave")),
    ("sz-talent-qiuxian", "sz", "深圳 · 人才公园", "人才公园求贤阁", "park", 22.5168, 113.9498, 12, 26, lambda: build_coastal_pavilion("求贤阁", "two-tier")),
    ("gz-baiyun-south-gate", "gz", "广州 · 白云山", "白云山南门牌坊", "attraction", 23.1645, 113.2965, 12, 24, lambda: build_lingnan_gate("白云山", (0.14, 0.46, 0.34))),
    ("gz-yuexiu-five-rams", "gz", "广州 · 越秀公园", "越秀公园五羊亭台", "park", 23.1408, 113.2625, 11, 16, lambda: build_hex_pavilion(1, (0.16, 0.48, 0.36))),
    ("hz-westlake-gate", "hz", "惠州 · 西湖景区", "惠州西湖平湖门", "attraction", 23.0935, 114.4005, 12, 24, lambda: build_lingnan_gate("惠州西湖", (0.18, 0.42, 0.56))),
    ("zq-qixing-pavilion", "zq", "肇庆 · 七星岩", "七星岩湖畔观景亭", "attraction", 23.0815, 112.4735, 15, 16, lambda: build_hex_pavilion(2, (0.72, 0.54, 0.16))),
    ("dg-songshanhu-pavilion", "dg", "东莞 · 松山湖", "松湖烟雨观景楼", "park", 22.9278, 113.8892, 12, 26, lambda: build_coastal_pavilion("松湖烟雨", "two-tier")),
    ("zh-yeli-promenade", "zh", "珠海 · 野狸岛公园", "野狸岛观海长廊", "park", 22.2882, 113.5888, 7, 28, lambda: build_coastal_pavilion("野狸岛", "wave")),
]


def main():
    total_bytes = 0
    for slug, region, city_label, name, kind, lat, lon, h, span, builder in SPECS:
        reset_scene()
        builder()
        sz = export_glb(slug)
        total_bytes += sz
        print(f"[baked] {slug}.glb ({sz / 1024:.1f} KB) — {name}", flush=True)
    print(f"DONE: baked {len(SPECS)} bespoke mall/park/scenic GLBs ({total_bytes / 1024:.1f} KB total)", flush=True)


if __name__ == "__main__":
    main()
