"""
Build a realistic, high-craft 32m Modern GBA Luxury Bay Cruise Ship (湾区之星 / 维港星光豪华游轮)
with smooth bmesh-lofted hydrodynamic hull, raked panoramic glass bridge, twin SATCOM radomes,
aerodynamic finned funnel, teak sun deck with loungers, cocktail bar, glass balustrades & life rings.

Coordinate convention (matching scenicAttractions.ts `cruiseGroup`):
  - Blender +Y = Ship Bow (forward -> Three.js -Z? Wait: GLTF export_yup=True maps:
    Blender X -> Three X, Blender Y -> Three -Z, Blender Z -> Three Y!)
  - In scenicAttractions.ts, `hullBow` was at Three.js `+Z` (`z = +12.6`), so Three.js `+Z` is FORWARD!
  - Therefore in Blender, Ship Bow (forward) = `-Y` (`y = -16m`), Stern = `+Y` (`y = +14m`), Up = `+Z`.
  - Upper Observation Sun Deck floor = `z = 4.95m` (Three.js `y = 4.95m`), matching `cruiseSeatSocket` at `y = 5.05m`!

Output: client/public/models/world/vehicles/gba-luxury-cruise-ship.glb
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector

OUT_PATH = os.path.abspath("client/public/models/world/vehicles/gba-luxury-cruise-ship.glb")
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, metallic=0.0, roughness=0.4, emission=None, emission_strength=0.0, alpha=1.0):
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
        if alpha < 1.0:
            bsdf.inputs["Alpha"].default_value = alpha
            mat.blend_method = "BLEND"
    return mat


def set_smooth(obj):
    if obj.type != "MESH":
        return
    for poly in obj.data.polygons:
        poly.use_smooth = True


def add_lofted_mesh(name, rings, mat, cap_ends=True):
    """Create a smooth lofted 3D mesh from a list of cross-section point loops."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bm_rings = []
    for ring in rings:
        bm_rings.append([bm.verts.new(Vector(p)) for p in ring])
    n_seg = len(bm_rings[0])
    for r in range(len(bm_rings) - 1):
        r0 = bm_rings[r]
        r1 = bm_rings[r + 1]
        for i in range(n_seg):
            j = (i + 1) % n_seg
            try:
                bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
            except ValueError:
                pass
    if cap_ends and len(bm_rings) >= 2:
        try:
            bm.faces.new(list(reversed(bm_rings[0])))
        except ValueError:
            pass
        try:
            bm.faces.new(bm_rings[-1])
        except ValueError:
            pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def add_box(name, loc, size, mat, rot=(0, 0, 0), bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if bevel > 0:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.data.materials.append(mat)
    if bevel > 0:
        set_smooth(obj)
    return obj


def add_cyl(name, loc, radius, depth, mat, verts=20, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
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


def add_torus(name, loc, maj_r, min_r, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(
        major_segments=20, minor_segments=10,
        major_radius=maj_r, minor_radius=min_r,
        location=loc, rotation=rot,
    )
    obj = bpy.context.active_object
    obj.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def build_cruise_ship():
    clear_scene()

    # Crisp Marine PBR Materials
    m_hull_white = make_mat("HullGlossWhite", (0.96, 0.97, 0.98), metallic=0.14, roughness=0.18)
    m_hull_navy = make_mat("HullNavy", (0.04, 0.11, 0.22), metallic=0.28, roughness=0.24)
    m_gold = make_mat("ChampagneGold", (0.86, 0.68, 0.30), metallic=0.78, roughness=0.22)
    m_chrome = make_mat("MarineChrome", (0.84, 0.87, 0.91), metallic=0.88, roughness=0.16)
    m_teak = make_mat("TeakWood", (0.58, 0.36, 0.19), metallic=0.04, roughness=0.58)
    m_teak_dark = make_mat("TeakTrim", (0.36, 0.21, 0.10), metallic=0.05, roughness=0.52)
    m_glass = make_mat("OceanTintGlass", (0.06, 0.22, 0.34), metallic=0.55, roughness=0.08, alpha=0.34)
    m_rail_glass = make_mat("BalustradeGlass", (0.45, 0.78, 0.95), metallic=0.25, roughness=0.08, alpha=0.42)
    m_sail = make_mat("TensileSailWhite", (0.97, 0.97, 0.96), metallic=0.05, roughness=0.52)
    m_flag = make_mat("NauticalCrimson", (0.86, 0.14, 0.16), roughness=0.55)
    m_cushion = make_mat("CreamCushion", (0.94, 0.91, 0.85), roughness=0.68)
    m_orange = make_mat("LifeRingOrange", (0.92, 0.26, 0.08), roughness=0.40)
    m_warm_led = make_mat("WarmDeckLED", (1.0, 0.88, 0.56), emission=(1.0, 0.84, 0.45), emission_strength=2.6)
    m_nav_red = make_mat("PortNavRed", (1.0, 0.12, 0.12), emission=(1.0, 0.12, 0.12), emission_strength=3.2)
    m_nav_green = make_mat("StarboardNavGreen", (0.12, 1.0, 0.35), emission=(0.12, 1.0, 0.35), emission_strength=3.2)

    # ------------------------------------------------------------------
    # 1. Smooth Sculpted Hydrodynamic Hull (y = -17.5m bow to +13.0m stern)
    # ------------------------------------------------------------------
    # Stations: (y, half_beam_keel, half_beam_chine, half_beam_gunwale, z_keel, z_chine, z_gunwale)
    stations = [
        (-17.4, 0.04, 0.08, 0.12, 0.20, 1.35, 3.05),  # Sharp flared bow stem
        (-15.0, 0.35, 1.15, 1.65, -0.35, 1.15, 2.88),
        (-11.5, 1.15, 2.55, 3.05, -0.55, 1.00, 2.70),
        (-6.5,  2.15, 3.45, 3.78, -0.60, 0.95, 2.55),
        (0.0,   2.55, 3.72, 3.92, -0.60, 0.95, 2.48),
        (6.5,   2.45, 3.65, 3.84, -0.55, 0.95, 2.45),
        (11.8,  2.20, 3.42, 3.58, -0.35, 0.98, 2.42),
        (13.2,  2.05, 3.25, 3.40,  0.05, 1.05, 2.38),  # Transom stern
    ]

    hull_rings = []
    waterline_rings = []
    for y, bk, bc, bg, zk, zc, zg in stations:
        # 10-point symmetric smooth hull cross-section
        hull_rings.append([
            (0.0, y, zk),
            (bk, y, zk + 0.32),
            (bc, y, zc),
            (bg, y, zg),
            (bg * 0.96, y, zg + 0.08),
            (-bg * 0.96, y, zg + 0.08),
            (-bg, y, zg),
            (-bc, y, zc),
            (-bk, y, zk + 0.32),
        ])
        # Navy lower hull boot-top stripe
        waterline_rings.append([
            (0.0, y, zk - 0.02),
            (bk + 0.04, y, zk + 0.30),
            (bc + 0.05, y, zc + 0.18),
            (-bc - 0.05, y, zc + 0.18),
            (-bk - 0.04, y, zk + 0.30),
        ])

    add_lofted_mesh("HullWhiteBody", hull_rings, m_hull_white)
    add_lofted_mesh("HullNavyBoot", waterline_rings, m_hull_navy)

    # Champagne-gold sheer accent ribbon & brass hull portholes
    for side in (-1, 1):
        for py in (-7.5, -4.5, -1.5, 1.5, 4.5, 7.5):
            add_cyl(f"PortholeRim_{side}_{py}", (side * 3.74, py, 1.72), 0.34, 0.16, m_gold, verts=16, rot=(0, math.pi / 2, 0))
            add_cyl(f"PortholeGlass_{side}_{py}", (side * 3.78, py, 1.72), 0.26, 0.12, m_glass, verts=16, rot=(0, math.pi / 2, 0))
        # Swept gold hull trim strip
        add_box(f"GoldHullTrim_{side}", (side * 3.84, 1.2, 2.24), (0.10, 21.5, 0.16), m_gold)

    # Bow anchor hawsepipe + forward bow deck teak sun-pad
    add_box("BowTeakDeck", (0, -9.8, 2.66), (4.6, 8.8, 0.16), m_teak, bevel=0.06)
    add_box("BowSunPad", (0, -10.8, 2.86), (2.6, 3.4, 0.24), m_cushion, bevel=0.08)
    for side in (-1, 1):
        add_cyl(f"AnchorPocket_{side}", (side * 1.4, -14.2, 1.95), 0.26, 0.22, m_chrome, verts=12, rot=(0, math.pi / 2, 0))

    # Aft swim platform & stern boarding steps
    add_box("SwimPlatform", (0, 14.3, 0.55), (6.0, 2.2, 0.28), m_teak, bevel=0.06)
    add_box("SternTransomTrim", (0, 13.25, 1.5), (6.5, 0.22, 1.7), m_hull_navy, bevel=0.05)

    # ------------------------------------------------------------------
    # 2. Main Deck Panoramic Glass Lounge Superstructure (z = 2.48 -> 4.92)
    # ------------------------------------------------------------------
    add_box("MainTeakDeck", (0, 1.2, 2.52), (7.3, 22.8, 0.16), m_teak, bevel=0.05)
    # Tapered sleek lounge cabin loft (forward raked bow window!)
    lounge_rings = [
        # Forward raked glass bow at y = -7.6 -> -6.0
        [(-2.4, -7.6, 2.58), (2.4, -7.6, 2.58), (2.1, -6.1, 4.92), (-2.1, -6.1, 4.92)],
        [(-3.0, -3.5, 2.58), (3.0, -3.5, 2.58), (2.8, -3.5, 4.92), (-2.8, -3.5, 4.92)],
        [(-3.0,  5.5, 2.58), (3.0,  5.5, 2.58), (2.8,  5.5, 4.92), (-2.8,  5.5, 4.92)],
        [(-2.7,  9.4, 2.58), (2.7,  9.4, 2.58), (2.5,  8.6, 4.92), (-2.5,  8.6, 4.92)],
    ]
    add_lofted_mesh("MainLoungeCabin", lounge_rings, m_hull_white)
    # Recessed continuous dark panoramic lounge windows + mullions
    add_box("LoungeSideGlass", (0, 1.2, 3.78), (6.08, 13.8, 1.48), m_glass, bevel=0.04)
    add_box("LoungeFrontGlass", (0, -6.92, 3.78), (4.4, 0.9, 1.52), m_glass, rot=(0.52, 0, 0), bevel=0.04)
    for my in (-4.8, -2.0, 0.8, 3.6, 6.4):
        add_box(f"Mullion_{my}", (0, my, 3.78), (6.16, 0.14, 1.56), m_hull_white)
    # Glowing interior warm ceiling cove visible behind glass
    add_box("LoungeWarmGlow", (0, 1.2, 4.52), (5.2, 12.6, 0.12), m_warm_led)

    # ------------------------------------------------------------------
    # 3. Upper Observation Sky Deck (z = 4.95m — Player stands at y = -1.2!)
    # ------------------------------------------------------------------
    # Rounded teak observation deck slab + overhanging aerodynamic coaming lip
    add_box("UpperDeckCoaming", (0, 1.2, 4.86), (6.5, 19.2, 0.24), m_hull_white, bevel=0.09)
    add_box("UpperTeakFloor", (0, 1.2, 4.95), (6.1, 18.6, 0.10), m_teak, bevel=0.04)
    # Subtle teak center plank runner accent
    add_box("TeakCenterStrip", (0, 1.6, 5.01), (0.28, 17.6, 0.02), m_teak_dark)

    # Streamlined Forward-Raked Panoramic Bridge / Wheelhouse (located forward at y = -7.2 .. -3.8
    # so the player at Three.js z=+1.2 (Blender y=-1.2) has an unobstructed vista & sleek yacht profile!)
    bridge_rings = [
        [(-2.15, -7.2, 4.96), (2.15, -7.2, 4.96), (1.85, -6.1, 6.72), (-1.85, -6.1, 6.72)],
        [(-2.35, -4.0, 4.96), (2.35, -4.0, 4.96), (2.05, -4.2, 6.72), (-2.05, -4.2, 6.72)],
    ]
    add_lofted_mesh("WheelhouseBody", bridge_rings, m_hull_white)
    # Sleek wraparound dark bridge windshield + gold eyebrow trim
    add_box("BridgeWindshield", (0, -6.68, 5.88), (4.05, 0.82, 0.98), m_glass, rot=(0.48, 0, 0), bevel=0.04)
    add_box("BridgeSideGlass", (0, -5.25, 5.88), (4.58, 2.35, 0.92), m_glass, bevel=0.03)
    add_box("BridgeVisor", (0, -5.3, 6.76), (4.55, 3.1, 0.18), m_hull_white, bevel=0.07)
    add_box("BridgeGoldAccent", (0, -6.82, 6.76), (4.2, 0.14, 0.12), m_gold)

    # Side Bridge Wings with Port (Red) & Starboard (Green) Marine Navigation Lights
    for side, nmat in ((-1, m_nav_red), (1, m_nav_green)):
        add_box(f"BridgeWing_{side}", (side * 2.55, -5.8, 5.85), (0.75, 0.95, 0.45), m_hull_white, bevel=0.06)
        add_sphere(f"NavLight_{side}", (side * 2.95, -5.9, 5.92), 0.12, nmat)

    # Swept Aerodynamic Radar Arch + Twin White SATCOM Radomes + Marine Radar Scanner (NO T-cross!)
    for side in (-1, 1):
        add_box(f"RadarStrut_{side}", (side * 1.95, -4.7, 7.65), (0.34, 0.72, 1.95), m_hull_white, rot=(-0.22, side * 0.18, 0), bevel=0.06)
    add_box("RadarArchTop", (0, -4.45, 8.52), (4.1, 0.85, 0.24), m_hull_white, bevel=0.08)
    # Twin spherical white SATCOM domes flanking the rotating radar bar
    add_sphere("SatcomDomeL", (-1.18, -4.45, 8.95), 0.44, m_hull_white, scale=(1.0, 1.0, 0.88))
    add_sphere("SatcomDomeR", (1.18, -4.45, 8.95), 0.44, m_hull_white, scale=(1.0, 1.0, 0.88))
    add_cyl("RadarPedestal", (0, -4.45, 8.85), 0.18, 0.45, m_chrome, verts=14)
    add_box("RadarScanner", (0, -4.45, 9.12), (1.45, 0.16, 0.14), m_gold, bevel=0.03)
    # Twin slender VHF whip antennas
    for side in (-1, 1):
        add_cyl(f"VHF_{side}", (side * 1.82, -4.35, 9.65), 0.025, 2.1, m_chrome, verts=8, rot=(-0.14, 0, 0))

    # Realistic Marine Tapered Signal Mast + Yardarms + Stainless Stays (斜拉钢索) + Billowing Pennant Flag
    mast_rings = [
        [(0.11 * math.cos(a), -4.15 + 0.11 * math.sin(a), 8.60) for a in [i * math.pi / 5 for i in range(10)]],
        [(0.045 * math.cos(a), -3.72 + 0.045 * math.sin(a), 12.10) for a in [i * math.pi / 5 for i in range(10)]],
    ]
    add_lofted_mesh("MarineSignalMast", mast_rings, m_hull_white)
    # Swept yardarm cross-tree & masthead steaming beacon
    add_cyl("MastYardarm", (0, -3.88, 10.65), 0.032, 2.45, m_chrome, verts=10, rot=(0, math.pi / 2, 0))
    add_sphere("MastheadLight", (0, -3.70, 12.18), 0.085, m_warm_led)
    # Stainless steel shrouds / stays bracing mast to radar arch shoulders
    for side in (-1, 1):
        add_cyl(f"MastShroud_{side}", (side * 0.92, -4.15, 9.85), 0.014, 3.15, m_chrome, verts=6, rot=(0.06, -side * 0.44, 0))
    # Gently billowing crimson-gold nautical pennant streaming aft from the masthead
    flag_rings = [
        [(0.0, -3.72, 11.72), (0.0, -3.72, 11.34)],
        [(0.08, -3.10, 11.68), (0.08, -3.10, 11.38)],
        [(-0.06, -2.45, 11.62), (-0.06, -2.45, 11.42)],
        [(0.04, -1.85, 11.54), (0.04, -1.85, 11.48)],
    ]
    add_lofted_mesh("NauticalPennant", flag_rings, m_flag, cap_ends=False)

    # Sculpted Doubly-Curved Architectural Tensile Sun-Sail Canopy over Aft Lounge & Cocktail Bar
    for side in (-1, 1):
        add_cyl(f"SailSparFwd_{side}", (side * 2.82, 3.8, 6.25), 0.055, 2.65, m_chrome, verts=10, rot=(0.12, -side * 0.08, 0))
        add_cyl(f"SailSparAft_{side}", (side * 2.82, 9.6, 6.15), 0.055, 2.45, m_chrome, verts=10, rot=(-0.14, -side * 0.08, 0))
    sail_rings = []
    for iy in range(7):
        t = iy / 6.0
        sy = 3.65 + t * 6.05
        # Graceful hyperbolic-paraboloid arch across the aft sun deck
        edge_z = 7.45 - 0.12 * t - 0.28 * math.sin(t * math.pi)
        crown_z = 7.82 - 0.10 * t + 0.18 * math.sin(t * math.pi)
        half_w = 2.88 - 0.35 * math.sin(t * math.pi)
        sail_rings.append([
            (-half_w, sy, edge_z),
            (-half_w * 0.5, sy, (edge_z + crown_z) * 0.52),
            (0.0, sy, crown_z),
            (half_w * 0.5, sy, (edge_z + crown_z) * 0.52),
            (half_w, sy, edge_z),
            (half_w, sy, edge_z - 0.05),
            (0.0, sy, crown_z - 0.05),
            (-half_w, sy, edge_z - 0.05),
        ])
    add_lofted_mesh("AftTensileSailCanopy", sail_rings, m_sail)

    # ------------------------------------------------------------------
    # 4. Swept Aerodynamic Cruise Ship Funnel (Aft at y = +5.6m — replaces clunky cylinders)
    # ------------------------------------------------------------------
    funnel_rings = [
        [(-1.25, 4.2, 4.96), (1.25, 4.2, 4.96), (0.95, 7.2, 4.96), (-0.95, 7.2, 4.96)],
        [(-0.98, 5.1, 7.45), (0.98, 5.1, 7.45), (0.72, 7.8, 7.45), (-0.72, 7.8, 7.45)],
    ]
    add_lofted_mesh("AeroFunnelBody", funnel_rings, m_hull_navy)
    add_box("FunnelGoldBand", (0, 6.25, 6.75), (2.22, 2.75, 0.34), m_gold, rot=(-0.28, 0, 0), bevel=0.05)
    # Sleek swept funnel wing fins (signature modern luxury cruise look)
    add_box("FunnelWing", (0, 6.45, 7.35), (3.55, 1.25, 0.22), m_hull_white, rot=(-0.12, 0, 0), bevel=0.06)
    for sx in (-0.36, 0.36):
        add_cyl(f"ExhaustPipe_{sx}", (sx, 6.55, 7.62), 0.22, 0.65, m_chrome, verts=14)

    # ------------------------------------------------------------------
    # 5. Upper Deck Resort Amenities (Cocktail Bar, Sun Loungers, Glass Railings & Life Rings)
    # ------------------------------------------------------------------
    # Aft Teak Cocktail Bar Counter with glowing warm strip (y = +8.5m)
    add_box("BarCounter", (0, 8.6, 5.48), (3.4, 0.95, 1.02), m_teak_dark, bevel=0.05)
    add_box("BarTopMarble", (0, 8.6, 6.02), (3.6, 1.12, 0.10), m_hull_white, bevel=0.03)
    add_box("BarWarmLED", (0, 8.08, 5.88), (3.2, 0.08, 0.08), m_warm_led)
    # 4 Sun Loungers along port & starboard mid-deck (keeping center walkway clear for player!)
    for side in (-1, 1):
        for ly in (1.2, 3.2):
            add_box(f"LoungerBase_{side}_{ly}", (side * 2.15, ly, 5.20), (0.85, 1.75, 0.28), m_teak_dark, bevel=0.04)
            add_box(f"LoungerPad_{side}_{ly}", (side * 2.15, ly, 5.38), (0.78, 1.65, 0.12), m_cushion, bevel=0.04)
            add_box(f"LoungerBack_{side}_{ly}", (side * 2.15, ly + 0.68, 5.66), (0.78, 0.55, 0.12), m_cushion, rot=(-0.65, 0, 0), bevel=0.04)

    # Glass Balustrade Railings + Chrome Handrails + Stanchion Posts + Orange Life Rings
    for side in (-1, 1):
        add_box(f"UpperGlassRail_{side}", (side * 2.98, 1.4, 5.48), (0.06, 17.8, 0.96), m_rail_glass)
        add_box(f"UpperChromeCap_{side}", (side * 2.98, 1.4, 5.99), (0.10, 17.9, 0.07), m_chrome, bevel=0.02)
        for py in (-7.2, -4.4, -1.6, 1.2, 4.0, 6.8, 9.6):
            add_cyl(f"Post_{side}_{py}", (side * 2.98, py, 5.48), 0.035, 1.0, m_chrome, verts=8)
            add_sphere(f"DeckLED_{side}_{py}", (side * 2.94, py, 5.92), 0.065, m_warm_led)
        # Mounted orange rescue life-rings on exterior railings
        for ry in (-2.6, 5.2):
            add_torus(f"LifeRing_{side}_{ry}", (side * 3.10, ry, 5.45), 0.34, 0.085, m_orange, rot=(0, math.pi / 2, 0))

    # Stern glass balustrade railing
    add_box("SternGlassRail", (0, 10.32, 5.48), (5.95, 0.06, 0.96), m_rail_glass)
    add_box("SternChromeCap", (0, 10.32, 5.99), (6.02, 0.10, 0.07), m_chrome, bevel=0.02)

    # Export Draco-compressed GLB
    bpy.ops.export_scene.gltf(
        filepath=OUT_PATH,
        export_format="GLB",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_materials="EXPORT",
        export_yup=True,
    )
    print(f"[OK] Built realistic luxury cruise ship: {OUT_PATH} ({os.path.getsize(OUT_PATH)/1024:.1f} KB)")


if __name__ == "__main__":
    build_cruise_ship()
