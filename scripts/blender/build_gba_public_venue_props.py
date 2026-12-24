"""26 bespoke Blender Draco GLB props for the 8 flagship multi-floor public & commercial venues:
  - Mall & Luxury Retail (vitrine, fashion rack, cosmetics island, cashier, bookstore wall, directory totem)
  - Airport / HSR / Metro Hubs (check-in island, security lane, transit fare gates, FIDS LED board,
    4-seat airport beam bench, duty-free liquor/perfume gondola, luggage trolley)
  - Hospital & ER (electric ICU bed + IV + monitor, CT scanner, triage nurse desk, pharmacy wall)
  - University / School (lecture blackboard + podium, 3-seat desk row, science lab bench)
  - IMAX Cinema (4-seat velvet recliner row, popcorn & soda concession counter)
  - Macau Grand Casino (Baccarat table, European Roulette table, 3-unit neon slot bank)
  - Architectural Ceiling Light Grid (recessed LED linear coffer canopy)

Run from repository root:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_gba_public_venue_props.py
"""
import bpy
import math
import os
import runpy
from mathutils import Matrix, Vector

os.environ["GBA_INTERIOR_FAMILY"] = "_none"
kit = runpy.run_path("scripts/blender/build_gba_designed_interiors.py")
out = "client/public/models/world/interiors/blender-designed/"
os.makedirs(out, exist_ok=True)

box = kit["box"]
rod = kit["rod"]
oval = kit["sphere"]


def turned(profile, mat, segs=20):
    verts, faces = [], []
    n = len(profile)
    for r, z in profile:
        for i in range(segs):
            a = math.tau * i / segs
            verts.append((r * math.cos(a), r * math.sin(a), z))
    for j in range(n - 1):
        for i in range(segs):
            a = j * segs + i
            b = j * segs + (i + 1) % segs
            faces.append((a, b, b + segs, a + segs))
    mesh = bpy.data.meshes.new("Turned")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("Turned", mesh)
    bpy.context.collection.objects.link(obj)
    for p in mesh.polygons:
        p.use_smooth = True
    kit["assign"](obj, mat)
    return obj


def move_objects(before, offset):
    bpy.context.view_layer.update()
    t = Matrix.Translation(Vector(offset))
    for obj in set(bpy.context.scene.objects) - before:
        obj.matrix_world = t @ obj.matrix_world


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kit["setup"]()
    M = kit["setup"].__globals__["M"]
    M["chrome"] = kit["material"]("Polished chrome", (0.86, 0.88, 0.90), 0.14, 0.96, texture="brushed")
    M["aluminum"] = kit["material"]("Brushed aluminum", (0.76, 0.78, 0.81), 0.26, 0.88, texture="brushed")
    M["glass_clear"] = kit["material"]("Clear vitrine glass", (0.84, 0.94, 0.98), 0.05, 0.04, alpha=0.24, clearcoat=0.95)
    M["marble_white"] = kit["material"]("Calacatta white marble", (0.93, 0.92, 0.89), 0.14, 0.02, texture="marble", clearcoat=0.85)
    M["marble_black"] = kit["material"]("Nero Marquina marble", (0.11, 0.12, 0.14), 0.15, 0.04, texture="marble", clearcoat=0.85)
    M["warm_glow"] = kit["material"]("Warm LED glow", (1.0, 0.90, 0.72), 0.22, emission=2.1)
    M["cool_glow"] = kit["material"]("Cool daylight LED", (0.86, 0.94, 1.0), 0.18, emission=2.2)
    M["cyan_glow"] = kit["material"]("Cyan transit LED", (0.14, 0.82, 0.98), 0.16, emission=2.0)
    M["amber_glow"] = kit["material"]("Amber FIDS LED", (1.0, 0.72, 0.16), 0.18, emission=2.0)
    M["green_glow"] = kit["material"]("Green status LED", (0.12, 0.88, 0.36), 0.20, emission=1.8)
    M["red_glow"] = kit["material"]("Neon crimson LED", (0.98, 0.18, 0.24), 0.18, emission=2.0)
    M["screen_dark"] = kit["material"]("4K display panel", (0.04, 0.09, 0.17), 0.10, 0.12, emission=0.45, clearcoat=0.8)
    M["corian"] = kit["material"]("White Corian", (0.93, 0.94, 0.95), 0.22, clearcoat=0.45)
    M["med_blue"] = kit["material"]("Medical sky blue", (0.28, 0.58, 0.82), 0.36)
    M["crimson"] = kit["material"]("Cinema crimson velvet", (0.56, 0.07, 0.11), 0.80, texture="fabric")
    M["felt_green"] = kit["material"]("Casino emerald felt", (0.04, 0.36, 0.20), 0.86, texture="fabric")
    M["slate_green"] = kit["material"]("Chalkboard slate", (0.08, 0.24, 0.16), 0.72)
    M["navy"] = kit["material"]("Deep navy", (0.10, 0.18, 0.34), 0.48, texture="fabric")
    M["gold_bright"] = kit["material"]("Champagne gold", (0.88, 0.72, 0.32), 0.18, 0.94, texture="brushed")
    M["cognac"] = kit["material"]("Cognac leather", (0.48, 0.24, 0.11), 0.40, texture="leather")
    M["beige"] = kit["material"]("Warm suede", (0.82, 0.76, 0.66), 0.74, texture="fabric")
    M["charcoal"] = kit["material"]("Charcoal upholstery", (0.16, 0.17, 0.19), 0.68, texture="fabric")
    M["copper"] = kit["material"]("Burnished copper", (0.76, 0.38, 0.20), 0.22, 0.90, texture="brushed")
    M["popcorn"] = kit["material"]("Golden popcorn", (0.96, 0.82, 0.32), 0.62)


def export(name):
    bpy.ops.object.select_all(action="DESELECT")
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.join()
    bpy.context.object.name = name
    filepath = out + name + ".glb"
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        use_selection=True,
        export_animations=False,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(f"Exported {name}.glb ({os.path.getsize(filepath)/1024:.1f} KB)")


# ==============================================================================
# SCULPTED LUXURY MERCHANDISE HELPERS (Handbags, Watches, Perfumes, Wine, Lipsticks, Jewelry)
# ==============================================================================

def add_handbag(cx, cy, cz, body_mat="cognac", rot_z=0.0):
    """Structured Birkin/Kelly-style luxury leather tote with arched dual handles & brass turn-lock."""
    # Main leather body + subtle tapered upper flap + base feet
    box((cx, cy, cz + 0.065), (0.20, 0.088, 0.13), body_mat, 0.016)
    box((cx, cy - 0.044, cz + 0.095), (0.19, 0.014, 0.068), body_mat, 0.008)
    # Champagne-gold horizontal strap + turn-lock clasp + padlock charm
    box((cx, cy - 0.052, cz + 0.082), (0.18, 0.008, 0.014), "gold_bright", 0.002)
    box((cx, cy - 0.056, cz + 0.082), (0.024, 0.012, 0.022), "gold_bright", 0.003)
    # Dual arched leather top handles
    for hy in (-0.024, 0.024):
        rod((cx - 0.048, cy + hy, cz + 0.125), (cx - 0.042, cy + hy, cz + 0.175), 0.008, body_mat)
        rod((cx + 0.048, cy + hy, cz + 0.125), (cx + 0.042, cy + hy, cz + 0.175), 0.008, body_mat)
        rod((cx - 0.042, cy + hy, cz + 0.175), (cx + 0.042, cy + hy, cz + 0.175), 0.008, body_mat)


def add_watch_stand(cx, cy, cz, metal_mat="gold_bright", dial_mat="navy"):
    """Luxury mechanical watch mounted on a velvet C-stand with round bezel, sapphire dial & bracelet."""
    box((cx, cy, cz + 0.012), (0.09, 0.09, 0.024), "charcoal", 0.005)
    rod((cx, cy, cz + 0.024), (cx, cy, cz + 0.095), 0.012, "gold_bright")
    # Cushioned leather watch pillow + metal bracelet loop
    box((cx, cy, cz + 0.115), (0.055, 0.068, 0.055), "charcoal", 0.012)
    box((cx, cy, cz + 0.115), (0.026, 0.074, 0.062), metal_mat, 0.006)
    # Round watch case bezel facing front (-Y) + dark sapphire dial + gold hands
    rod((cx, cy - 0.036, cz + 0.122), (cx, cy - 0.048, cz + 0.122), 0.028, metal_mat)
    rod((cx, cy - 0.047, cz + 0.122), (cx, cy - 0.052, cz + 0.122), 0.022, dial_mat)
    box((cx + 0.004, cy - 0.054, cz + 0.125), (0.014, 0.004, 0.004), "amber_glow", 0.001)


def add_jewelry_bust(cx, cy, cz):
    """Sculpted velvet jewelry neck bust with champagne-gold chain & diamond pendant."""
    before = set(bpy.context.scene.objects)
    turned([(0.075, 0.0), (0.068, 0.04), (0.088, 0.10), (0.042, 0.16), (0.032, 0.23), (0.024, 0.25)], "charcoal", 14)
    move_objects(before, (cx, cy, cz))
    # Gold collar necklace + glowing diamond pendant
    rod((cx - 0.036, cy - 0.028, cz + 0.17), (cx, cy - 0.052, cz + 0.12), 0.005, "gold_bright")
    rod((cx + 0.036, cy - 0.028, cz + 0.17), (cx, cy - 0.052, cz + 0.12), 0.005, "gold_bright")
    oval((cx, cy - 0.056, cz + 0.11), (0.015, 0.010, 0.018), "cool_glow")


def add_perfume_flacon(cx, cy, cz, liquid_mat="amber_glow", scale=1.0):
    """Faceted crystal perfume bottle with inner colored liquid core, cream label & gold atomizer cap."""
    s = scale
    box((cx, cy, cz + 0.055 * s), (0.085 * s, 0.048 * s, 0.11 * s), "glass_clear", 0.008 * s)
    box((cx, cy, cz + 0.050 * s), (0.064 * s, 0.032 * s, 0.082 * s), liquid_mat, 0.005 * s)
    # Crisp cream parchment front label plaque
    box((cx, cy - 0.025 * s, cz + 0.056 * s), (0.050 * s, 0.004 * s, 0.042 * s), "corian", 0.001)
    # Brushed gold spray collar + sculpted cap
    rod((cx, cy, cz + 0.11 * s), (cx, cy, cz + 0.132 * s), 0.014 * s, "gold_bright")
    box((cx, cy, cz + 0.148 * s), (0.036 * s, 0.036 * s, 0.034 * s), "dark", 0.005 * s)


def add_wine_bottle(cx, cy, cz, glass_mat="slate_green", label_mat="beige", cap_mat="gold_bright", h_scale=1.0):
    """Lathed Bordeaux/Cognac bottle silhouette with curved shoulder, slim neck, foil capsule & front label."""
    before = set(bpy.context.scene.objects)
    hs = h_scale
    turned([
        (0.038, 0.0), (0.040, 0.15 * hs), (0.038, 0.19 * hs),
        (0.022, 0.23 * hs), (0.015, 0.25 * hs), (0.015, 0.31 * hs), (0.017, 0.32 * hs),
    ], glass_mat, 14)
    move_objects(before, (cx, cy, cz))
    # Front cream parchment label band + gold foil neck capsule
    rod((cx, cy, cz + 0.065 * hs), (cx, cy, cz + 0.145 * hs), 0.0415, label_mat)
    rod((cx, cy, cz + 0.265 * hs), (cx, cy, cz + 0.322 * hs), 0.0165, cap_mat)


def add_lipstick_tray(cx, cy, cz):
    """Tiered Nero Marquina acrylic makeup tray holding 5 sleek gold/black lipsticks with crimson bullets."""
    box((cx, cy, cz + 0.012), (0.28, 0.12, 0.024), "marble_black", 0.004)
    for li in range(5):
        lx = cx - 0.10 + li * 0.05
        rod((lx, cy, cz + 0.024), (lx, cy, cz + 0.072), 0.010, "dark")
        rod((lx, cy, cz + 0.072), (lx, cy, cz + 0.090), 0.009, "gold_bright")
        rod((lx, cy, cz + 0.090), (lx, cy, cz + 0.114), 0.0075, "crimson" if li % 2 == 0 else "red_glow")


# ==============================================================================
# A. MALL & LUXURY RETAIL (6 props)
# ==============================================================================

# 1. Luxury Glass Jewelry / Watch / Handbag Vitrine (1.6m x 0.85m x 1.15m)
reset()
box((0, 0, 0.04), (1.56, 0.80, 0.08), "gold_bright", 0.01)
box((0, 0, 0.38), (1.50, 0.74, 0.62), "marble_black", 0.02)
box((0, -0.375, 0.38), (1.42, 0.015, 0.52), "beige", 0.008)
box((0, 0, 0.71), (1.56, 0.82, 0.05), "marble_white", 0.01)
# Suede interior display deck + recessed warm LED rail
box((0, 0, 0.75), (1.44, 0.70, 0.03), "beige", 0.006)
box((0, -0.34, 0.76), (1.38, 0.018, 0.014), "warm_glow", 0.004)
# Sculpted luxury merchandise on tiered marble/velvet risers (handbags, mechanical watches, diamond bust!)
box((-0.48, 0.02, 0.81), (0.28, 0.24, 0.10), "marble_white", 0.008)
add_handbag(-0.48, 0.02, 0.86, "cognac")
box((-0.14, 0.04, 0.83), (0.22, 0.22, 0.14), "charcoal", 0.008)
add_watch_stand(-0.14, 0.04, 0.90, "gold_bright", "navy")
add_jewelry_bust(0.16, 0.02, 0.765)
box((0.48, 0.02, 0.81), (0.28, 0.24, 0.10), "marble_white", 0.008)
add_handbag(0.48, 0.02, 0.86, "crimson")
# Small gold price tent cards in front
for px in (-0.48, -0.14, 0.16, 0.48):
    box((px, -0.22, 0.78), (0.07, 0.025, 0.035), "corian", 0.003)
# Brass corner posts & 4-sided crystal clear glass vitrine
for gx in (-0.75, 0.75):
    for gy in (-0.38, 0.38):
        rod((gx, gy, 0.73), (gx, gy, 1.13), 0.014, "gold_bright")
box((0, 0, 1.13), (1.54, 0.79, 0.025), "gold_bright", 0.006)
box((0, -0.38, 0.93), (1.50, 0.012, 0.38), "glass_clear", 0.002)
box((0, 0.38, 0.93), (1.50, 0.012, 0.38), "glass_clear", 0.002)
box((-0.75, 0, 0.93), (0.012, 0.74, 0.38), "glass_clear", 0.002)
box((0.75, 0, 0.93), (0.012, 0.74, 0.38), "glass_clear", 0.002)
box((0, 0, 1.11), (1.40, 0.022, 0.016), "warm_glow", 0.004)
export("pub_luxury_vitrine")

# 2. Boutique Double-Tier Fashion Garment Rack (2.2m x 0.72m x 1.75m)
reset()
box((0, 0, 0.04), (2.15, 0.68, 0.08), "marble_white", 0.015)
box((0, 0, 0.09), (2.18, 0.70, 0.025), "gold_bright", 0.006)
# Upright brushed frame & champagne-brass hanging rail
for fx in (-1.02, 1.02):
    rod((fx, 0, 0.09), (fx, 0, 1.70), 0.022, "marble_black")
    rod((fx, -0.26, 0.09), (fx, 0.26, 0.09), 0.018, "marble_black")
rod((-1.02, 0, 1.48), (1.02, 0, 1.48), 0.018, "gold_bright")
# Top oak shelf with folded knitwear stacks & 2 sculpted leather handbags
box((0, 0, 1.70), (2.12, 0.44, 0.04), "oak", 0.01)
for bx, col in [(-0.72, "beige"), (-0.30, "navy"), (0.30, "crimson")]:
    box((bx, 0, 1.77), (0.28, 0.30, 0.09), col, 0.015)
    box((bx, 0, 1.85), (0.24, 0.26, 0.07), "corian", 0.012)
add_handbag(0.74, 0.0, 1.72, "cognac")
# 8 sculpted hanging tailored coats & dresses (angled hangers + shoulder yoke + draped flared body + waist belt!)
garment_mats = ["navy", "beige", "charcoal", "crimson", "corian", "cognac", "navy", "beige"]
for i, gm in enumerate(garment_mats):
    gx = -0.80 + i * 0.228
    # Angled brass coat hanger
    rod((gx, 0, 1.43), (gx, 0, 1.48), 0.006, "gold_bright")
    rod((gx, -0.19, 1.37), (gx, 0, 1.43), 0.007, "gold_bright")
    rod((gx, 0.19, 1.37), (gx, 0, 1.43), 0.007, "gold_bright")
    # Tailored upper bodice/shoulders + cinched waist belt + flared lower coat skirt
    box((gx, 0, 1.24), (0.085, 0.38, 0.26), gm, 0.022)
    box((gx, 0, 1.07), (0.095, 0.34, 0.045), "gold_bright" if i % 2 == 0 else "dark", 0.008)
    box((gx, 0, 0.80), (0.105, 0.44, 0.50), gm, 0.025)
export("pub_fashion_rack")

# 3. Luxury Cosmetics & Perfume Island (2.6m x 1.35m x 1.42m)
reset()
box((0, 0, 0.44), (2.52, 1.24, 0.88), "marble_black", 0.025)
box((0, 0, 0.06), (2.56, 1.28, 0.08), "gold_bright", 0.01)
box((0, -0.625, 0.14), (2.44, 0.02, 0.035), "warm_glow", 0.005)
box((0, 0.625, 0.14), (2.44, 0.02, 0.035), "warm_glow", 0.005)
box((0, 0, 0.91), (2.60, 1.34, 0.06), "marble_white", 0.015)
# Center marble riser & twin champagne-gold vanity mirrors with dark reflective glass + thin halo LED rim
box((0, 0, 1.02), (2.15, 0.38, 0.16), "marble_white", 0.015)
for mx in (-0.58, 0.58):
    box((mx, 0, 1.30), (0.48, 0.036, 0.44), "gold_bright", 0.012)
    box((mx, -0.022, 1.30), (0.42, 0.008, 0.38), "screen_dark", 0.004)
    box((mx, 0.022, 1.30), (0.42, 0.008, 0.38), "screen_dark", 0.004)
    box((mx, -0.024, 1.50), (0.40, 0.01, 0.018), "warm_glow", 0.003)
    box((mx, 0.024, 1.50), (0.40, 0.01, 0.018), "warm_glow", 0.003)
# Curated crystal perfume flacons, lipstick trays & frosted cream jars on both sides!
for side in (-0.42, 0.42):
    add_perfume_flacon(-0.96, side, 0.94, "amber_glow", 1.05)
    add_perfume_flacon(-0.78, side, 0.94, "crimson", 0.88)
    add_lipstick_tray(-0.34, side, 0.94)
    # Frosted skincare cream jars & serum bottles
    for jx, jmat in [(0.16, "corian"), (0.34, "gold_bright")]:
        rod((jx, side, 0.94), (jx, side, 1.01), 0.042, jmat)
        rod((jx, side, 1.01), (jx, side, 1.03), 0.044, "gold_bright")
    add_perfume_flacon(0.66, side, 0.94, "cyan_glow", 0.95)
    add_perfume_flacon(0.92, side, 0.94, "amber_glow", 1.10)
export("pub_cosmetics_island")

# 4. Boutique Marble Cashier & POS Counter (2.4m x 0.88m x 1.18m)
reset()
box((0, 0, 0.48), (2.34, 0.78, 0.96), "marble_black", 0.02)
for i in range(20):
    x = -1.10 + i * 2.20 / 19
    box((x, -0.395, 0.50), (0.045, 0.025, 0.76), "gold_bright", 0.006)
box((0, -0.405, 0.10), (2.28, 0.025, 0.04), "warm_glow", 0.006)
box((0, 0, 0.99), (2.40, 0.88, 0.06), "marble_white", 0.015)
# Dual POS touchscreen monitors + barcode scanner + card reader + luxury shopping bags
for px in (-0.52, 0.48):
    rod((px, 0.06, 1.02), (px, 0.06, 1.18), 0.025, "chrome")
    box((px, 0.04, 1.24), (0.36, 0.04, 0.24), "dark", 0.01)
    box((px, 0.015, 1.24), (0.32, 0.01, 0.20), "cyan_glow", 0.004)
box((0.0, -0.18, 1.06), (0.14, 0.20, 0.07), "charcoal", 0.01)
box((0.0, -0.18, 1.098), (0.08, 0.06, 0.008), "red_glow", 0.002)
for bx, col in [(-0.96, "beige"), (0.96, "crimson")]:
    box((bx, -0.10, 1.14), (0.24, 0.12, 0.24), col, 0.01)
    rod((bx - 0.05, -0.10, 1.26), (bx + 0.05, -0.10, 1.26), 0.008, "gold_bright")
export("pub_cashier_counter")

# 5. Architectural Full-Height Bookstore / Library Wall (3.2m x 0.48m x 2.55m)
reset()
box((0, 0.20, 1.27), (3.18, 0.06, 2.54), "walnut", 0.01)
# 5 vertical dividers + 6 shelves + LED strips
for vx in (-1.56, -0.78, 0.0, 0.78, 1.56):
    box((vx, 0.0, 1.27), (0.05, 0.46, 2.54), "walnut", 0.008)
book_cols = ["navy", "crimson", "beige", "med_blue", "oak", "cognac", "corian", "charcoal"]
for si, sz in enumerate([0.12, 0.56, 1.00, 1.44, 1.88, 2.32]):
    box((0, 0.0, sz), (3.18, 0.46, 0.04), "oak", 0.006)
    if si < 5:
        box((0, -0.18, sz + 0.40), (3.04, 0.02, 0.015), "warm_glow", 0.004)
        for bay in (-1.17, -0.39, 0.39, 1.17):
            for bi in range(9):
                bx = bay - 0.30 + bi * 0.074
                bh = 0.24 + ((si * 7 + bi * 3) % 4) * 0.03
                box((bx, -0.02, sz + 0.02 + bh / 2), (0.055, 0.22, bh), book_cols[(si + bi) % len(book_cols)], 0.006)
box((0, 0.0, 2.52), (3.22, 0.48, 0.05), "walnut", 0.008)
rod((-1.54, -0.24, 2.28), (1.54, -0.24, 2.28), 0.014, "gold_bright")
export("pub_bookstore_wall")

# 6. Standing Mall Interactive Digital Directory Totem (0.95m x 0.45m x 2.35m)
reset()
box((0, 0, 0.08), (0.94, 0.44, 0.16), "stone", 0.02)
box((0, 0, 1.22), (0.84, 0.18, 2.16), "gold_bright", 0.025)
box((0, -0.095, 1.24), (0.74, 0.015, 1.86), "screen_dark", 0.008)
box((0, 0.095, 1.24), (0.74, 0.015, 1.86), "screen_dark", 0.008)
# Glowing floor map blocks on both faces
for side in (-0.105, 0.105):
    box((0, side, 1.98), (0.64, 0.01, 0.14), "amber_glow", 0.004)
    for row, col in [(1.68, "cyan_glow"), (1.36, "warm_glow"), (1.04, "green_glow"), (0.72, "cyan_glow")]:
        box((-0.14, side, row), (0.34, 0.01, 0.16), col, 0.004)
        box((0.20, side, row), (0.22, 0.01, 0.16), "corian", 0.004)
export("pub_mall_kiosk_sign")


# ==============================================================================
# B. AIRPORT T3 / HSR / METRO TRANSIT HUBS (7 props)
# ==============================================================================

# 7. Dual Airport / HSR Check-In & Boarding Island (4.2m x 1.55m x 2.35m)
reset()
box((0, 0, 0.48), (4.10, 1.10, 0.96), "corian", 0.025)
box((0, -0.56, 0.10), (4.02, 0.025, 0.05), "cyan_glow", 0.006)
box((0, -0.56, 0.56), (3.80, 0.02, 0.34), "navy", 0.01)
box((0, 0, 0.98), (4.18, 1.22, 0.06), "aluminum", 0.015)
# Baggage scale conveyor belt on left & right bays
for bx in (-1.68, 1.68):
    box((bx, -0.24, 0.22), (0.76, 0.92, 0.44), "charcoal", 0.015)
    box((bx, -0.24, 0.45), (0.68, 0.86, 0.03), "dark", 0.006)
    # Suitcase on belt
    box((bx, -0.20, 0.68), (0.42, 0.26, 0.44), "med_blue" if bx < 0 else "crimson", 0.025)
    rod((bx - 0.06, -0.20, 0.90), (bx + 0.06, -0.20, 0.90), 0.012, "chrome")
# Two agent dual-monitor workstations
for ax in (-0.72, 0.72):
    box((ax, 0.05, 1.20), (0.48, 0.05, 0.32), "dark", 0.01)
    box((ax, 0.02, 1.20), (0.42, 0.01, 0.26), "cyan_glow", 0.004)
    rod((ax, 0.05, 1.01), (ax, 0.05, 1.08), 0.025, "aluminum")
# Overhead suspended gate/check-in LED fascia sign supported by aluminum columns
for px in (-1.35, 1.35):
    rod((px, 0.35, 0.98), (px, 0.35, 2.22), 0.045, "aluminum")
box((0, 0.35, 2.18), (3.60, 0.22, 0.42), "navy", 0.02)
box((0, 0.23, 2.18), (3.36, 0.02, 0.28), "amber_glow", 0.006)
export("pub_checkin_island")

# 8. Airport / HSR Security Checkpoint Lane (Metal Detector + X-Ray Belt) (3.2m x 1.65m x 2.25m)
reset()
# Walk-through metal detector archway (left side, x = -0.95)
for sx in (-1.38, -0.52):
    box((sx, 0, 1.08), (0.14, 0.62, 2.16), "aluminum", 0.02)
    box((sx, -0.315, 1.15), (0.04, 0.015, 1.65), "green_glow", 0.005)
box((-0.95, 0, 2.18), (1.02, 0.64, 0.18), "navy", 0.02)
box((-0.95, -0.325, 2.18), (0.72, 0.015, 0.09), "cyan_glow", 0.005)
# X-Ray Baggage Scanner Tunnel & Roller Conveyors (right side, x = +0.55)
box((0.55, 0, 0.72), (1.28, 1.38, 1.28), "corian", 0.03)
box((0.55, 0, 0.72), (0.86, 1.42, 0.68), "charcoal", 0.015)
box((0.55, 0, 1.40), (1.18, 0.26, 0.08), "med_blue", 0.015)
# Entrance & exit roller conveyors + trays
for cy in (-1.05, 1.05):
    box((0.55, cy, 0.56), (0.78, 0.78, 0.10), "aluminum", 0.012)
    for lx in (0.22, 0.88):
        rod((lx, cy, 0.0), (lx, cy, 0.54), 0.024, "aluminum")
    box((0.55, cy, 0.66), (0.52, 0.38, 0.09), "med_blue", 0.012)
# Security operator monitor pedestal
rod((1.38, 0.0, 0.0), (1.38, 0.0, 1.18), 0.04, "aluminum")
box((1.38, 0.0, 1.28), (0.48, 0.06, 0.34), "dark", 0.01)
box((1.38, -0.035, 1.28), (0.42, 0.01, 0.28), "amber_glow", 0.004)
export("pub_security_lane")

# 9. 4-Lane Metro / HSR Automatic Ticket Fare Gates (3.6m x 1.45m x 1.18m)
reset()
for i in range(5):
    gx = -1.68 + i * 0.84
    box((gx, 0, 0.52), (0.22, 1.38, 1.04), "aluminum", 0.025)
    box((gx, 0, 1.06), (0.24, 1.40, 0.04), "dark", 0.01)
    # Card/QR tap reader pad + green arrow LED
    box((gx, -0.52, 1.08), (0.14, 0.16, 0.02), "cyan_glow", 0.005)
    box((gx, -0.695, 0.82), (0.14, 0.015, 0.14), "green_glow", 0.005)
    # Translucent acrylic barrier wings between pedestals
    if i < 4:
        for wx in (gx + 0.26, gx + 0.58):
            box((wx, 0, 0.62), (0.24, 0.025, 0.68), "red_glow", 0.006)
export("pub_transit_gates")

# 10. Wide Hanging / Wall FIDS Flight & Train LED Schedule Board (3.8m x 0.28m x 1.55m)
reset()
box((0, 0, 0.78), (3.76, 0.20, 1.48), "dark", 0.025)
box((0, -0.105, 0.78), (3.58, 0.02, 1.32), "screen_dark", 0.008)
# Header bar + 6 crisp glowing flight/train schedule rows
box((0, -0.12, 1.32), (3.46, 0.012, 0.16), "cyan_glow", 0.004)
for ri in range(6):
    rz = 1.10 - ri * 0.18
    box((-1.25, -0.12, rz), (0.72, 0.012, 0.09), "amber_glow", 0.003)
    box((-0.10, -0.12, rz), (1.35, 0.012, 0.09), "corian", 0.003)
    box((1.22, -0.12, rz), (0.86, 0.012, 0.09), "green_glow" if ri % 3 != 2 else "amber_glow", 0.003)
export("pub_fids_board")

# 11. 4-Seat Airport / HSR Stainless-Steel & Leather Beam Bench (2.8m x 0.72m x 0.86m)
reset()
# Horizontal structural beam & 3 legs
box((0, 0.02, 0.34), (2.68, 0.10, 0.08), "aluminum", 0.012)
for lx in (-1.18, 0.0, 1.18):
    box((lx, 0.0, 0.17), (0.07, 0.62, 0.34), "chrome", 0.015)
# 4 ergonomic seats + armrests
for i in range(4):
    sx = -1.02 + i * 0.68
    box((sx, -0.02, 0.44), (0.56, 0.50, 0.08), "charcoal", 0.02)
    box((sx, 0.24, 0.68), (0.56, 0.09, 0.44), "charcoal", 0.02)
for ax in (-1.35, -0.68, 0.0, 0.68, 1.35):
    box((ax, -0.02, 0.58), (0.045, 0.46, 0.04), "chrome", 0.01)
    rod((ax, 0.06, 0.36), (ax, 0.06, 0.58), 0.016, "chrome")
export("pub_airport_bench")

# 12. Boutique Architectural Recessed Display Wall (Walnut + Brass Alcoves + Sculpted Luxury Goods) (2.8m x 0.65m x 2.35m)
reset()
# Rich walnut architectural back panel + Nero Marquina marble base cabinet + brass toe-kick (ZERO blinding white slab!)
box((0, 0.22, 1.18), (2.78, 0.06, 2.36), "walnut", 0.012)
box((0, 0.0, 0.04), (2.72, 0.58, 0.08), "gold_bright", 0.008)
box((0, 0.0, 0.34), (2.76, 0.60, 0.52), "marble_black", 0.015)
box((0, 0.0, 0.61), (2.78, 0.62, 0.03), "marble_white", 0.008)
# 4 vertical walnut + brass architectural bay dividers creating genuine recessed 3D cubbies
for vx in (-1.36, -0.68, 0.0, 0.68, 1.36):
    box((vx, 0.0, 1.46), (0.055, 0.52, 1.72), "walnut", 0.008)
    box((vx, -0.26, 1.46), (0.016, 0.016, 1.70), "gold_bright", 0.003)
# Sculpted crown cornice with subtle warm architectural cove strip
box((0, 0.0, 2.28), (2.82, 0.64, 0.14), "walnut", 0.015)
box((0, -0.322, 2.28), (2.74, 0.016, 0.04), "gold_bright", 0.004)
# 3 recessed walnut & glass shelves with subtle rear warm LED strips tucked underneath
for sz in (1.04, 1.46, 1.88):
    box((0, 0.02, sz), (2.68, 0.46, 0.028), "oak", 0.005)
    box((0, 0.17, sz - 0.02), (2.60, 0.016, 0.012), "warm_glow", 0.003)
# Bay 1 (leftmost, x=-1.02): Sculpted Bordeaux wine & Cognac decanters + wooden gift boxes
for z_sh in (0.63, 1.06, 1.48):
    add_wine_bottle(-1.18, -0.02, z_sh, "slate_green", "beige", "gold_bright", 1.02)
    add_wine_bottle(-1.02, 0.02, z_sh, "cognac", "corian", "copper", 0.94)
    add_wine_bottle(-0.86, -0.02, z_sh, "navy", "beige", "gold_bright", 1.06)
box((-1.02, 0.0, 1.98), (0.44, 0.24, 0.18), "cognac", 0.012)
# Bay 2 (center-left, x=-0.34): Crystal perfume flacons on marble risers
for z_sh in (0.63, 1.06, 1.48):
    add_perfume_flacon(-0.50, -0.02, z_sh, "amber_glow", 1.15)
    add_perfume_flacon(-0.34, 0.02, z_sh, "crimson", 0.95)
    add_perfume_flacon(-0.18, -0.02, z_sh, "cyan_glow", 1.08)
add_perfume_flacon(-0.34, 0.0, 1.90, "amber_glow", 1.25)
# Bay 3 (center-right, x=+0.34): Luxury skincare jars, lipstick trays & gift boxes
add_lipstick_tray(0.34, -0.02, 0.63)
add_lipstick_tray(0.34, -0.02, 1.06)
for jx, jmat in [(0.18, "corian"), (0.34, "gold_bright"), (0.50, "beige")]:
    rod((jx, 0.0, 1.48), (jx, 0.0, 1.58), 0.048, jmat)
    rod((jx, 0.0, 1.58), (jx, 0.0, 1.61), 0.050, "gold_bright")
box((0.34, 0.0, 1.98), (0.42, 0.24, 0.16), "crimson", 0.01)
box((0.34, -0.122, 1.98), (0.04, 0.008, 0.16), "gold_bright", 0.002)
# Bay 4 (rightmost, x=+1.02): Structured leather handbags & watch stands
add_handbag(1.02, 0.0, 0.63, "cognac")
add_handbag(1.02, 0.0, 1.06, "crimson")
add_watch_stand(0.88, 0.0, 1.48, "gold_bright", "navy")
add_watch_stand(1.16, 0.0, 1.48, "chrome", "charcoal")
add_handbag(1.02, 0.0, 1.90, "navy")
export("pub_dutyfree_shelf")

# 13. Airport Chrome Luggage Trolley with Suitcases (1.15m x 0.65m x 1.12m)
reset()
box((0, 0, 0.16), (0.98, 0.56, 0.05), "chrome", 0.01)
for wx, wy in [(-0.42, -0.24), (0.42, -0.24), (-0.42, 0.24), (0.42, 0.24)]:
    oval((wx, wy, 0.07), (0.07, 0.04, 0.07), "dark")
for hy in (-0.26, 0.26):
    rod((0.46, hy, 0.18), (0.54, hy, 1.06), 0.018, "chrome")
rod((0.54, -0.26, 1.06), (0.54, 0.26, 1.06), 0.022, "dark")
box((-0.14, 0.0, 0.44), (0.64, 0.44, 0.48), "navy", 0.03)
box((-0.14, 0.0, 0.80), (0.48, 0.34, 0.28), "beige", 0.025)
export("pub_luggage_trolley")


# ==============================================================================
# C. HOSPITAL & ER (4 props)
# ==============================================================================

# 14. Modern Electric ICU / VIP Hospital Bed + IV Stand + Vital Monitor (2.25m x 1.25m x 1.88m)
reset()
# Wheeled base & electric lift column
box((0, 0, 0.16), (1.76, 0.82, 0.10), "aluminum", 0.015)
for wx, wy in [(-0.82, -0.36), (0.82, -0.36), (-0.82, 0.36), (0.82, 0.36)]:
    oval((wx, wy, 0.06), (0.06, 0.04, 0.06), "dark")
box((0, 0, 0.50), (2.06, 0.98, 0.12), "corian", 0.02)
# Mattress, crisp white sheets, medical-blue blanket, pillow
box((0, 0, 0.64), (1.98, 0.92, 0.18), "corian", 0.03)
box((-0.26, 0, 0.68), (1.28, 0.94, 0.14), "med_blue", 0.03)
box((0.72, 0, 0.78), (0.36, 0.66, 0.14), "corian", 0.04)
# Headboard & footboard + side safety rails
box((1.04, 0, 0.82), (0.07, 1.02, 0.78), "corian", 0.02)
box((-1.04, 0, 0.72), (0.07, 1.00, 0.56), "corian", 0.02)
for sy in (-0.50, 0.50):
    box((0.18, sy, 0.80), (1.24, 0.04, 0.24), "med_blue", 0.012)
# Rolling IV drip pole + saline bag (head-left)
rod((0.92, -0.62, 0.06), (0.92, -0.62, 1.86), 0.016, "chrome")
rod((0.80, -0.62, 1.84), (1.04, -0.62, 1.84), 0.01, "chrome")
box((0.84, -0.62, 1.66), (0.08, 0.04, 0.18), "glass_clear", 0.01)
# Bedside ECG vital-signs monitor on stand (head-right)
rod((0.92, 0.64, 0.06), (0.92, 0.64, 1.38), 0.026, "aluminum")
box((0.92, 0.64, 1.48), (0.34, 0.12, 0.26), "corian", 0.015)
box((0.92, 0.575, 1.48), (0.28, 0.015, 0.20), "screen_dark", 0.005)
box((0.92, 0.565, 1.50), (0.24, 0.01, 0.03), "green_glow", 0.003)
export("pub_hospital_bed")

# 15. Medical CT / MRI Scanner Gantry & Motorized Patient Table (2.6m x 2.15m x 2.15m)
reset()
# Main gantry housing (built from sculpted arch pillars + top cap + glowing bore ring)
box((0, 0.52, 0.10), (2.10, 0.96, 0.20), "aluminum", 0.02)
box((-0.78, 0.52, 1.08), (0.54, 0.88, 1.88), "corian", 0.04)
box((0.78, 0.52, 1.08), (0.54, 0.88, 1.88), "corian", 0.04)
box((0, 0.52, 1.84), (2.10, 0.88, 0.44), "corian", 0.04)
box((0, 0.52, 0.34), (1.16, 0.88, 0.36), "corian", 0.03)
# Cyan alignment bore accent ring
for a_deg in range(0, 360, 15):
    a = math.radians(a_deg)
    rx = 0.52 * math.cos(a)
    rz = 1.08 + 0.52 * math.sin(a)
    box((rx, 0.07, rz), (0.12, 0.04, 0.12), "cyan_glow", 0.01)
# Motorized patient couch extending forward
box((0, -0.58, 0.42), (0.68, 1.45, 0.68), "corian", 0.03)
box((0, -0.35, 0.84), (0.64, 2.05, 0.12), "med_blue", 0.025)
export("pub_ct_scanner")

# 16. Hospital Nurse Triage & Registration Desk (3.6m x 1.15m x 1.24m)
reset()
box((0, 0, 0.52), (3.52, 0.96, 1.04), "corian", 0.025)
box((0, -0.49, 0.12), (3.44, 0.025, 0.05), "cyan_glow", 0.006)
box((0, -0.49, 0.64), (3.30, 0.02, 0.36), "oak", 0.01)
# Glowing medical cross emblem centered on front
box((0, -0.51, 0.64), (0.24, 0.02, 0.08), "med_blue", 0.006)
box((0, -0.51, 0.64), (0.08, 0.02, 0.24), "med_blue", 0.006)
box((0, 0, 1.06), (3.60, 1.12, 0.06), "marble_white", 0.015)
# Triple workstation monitors
for mx in (-1.05, 0.0, 1.05):
    box((mx, 0.08, 1.26), (0.44, 0.04, 0.28), "dark", 0.01)
    box((mx, 0.055, 1.26), (0.38, 0.01, 0.22), "cool_glow", 0.004)
export("pub_triage_desk")

# 17. Hospital Pharmacy Illuminated Dispensing Wall (3.0m x 0.55m x 2.45m)
reset()
box((0, 0.20, 1.22), (2.96, 0.08, 2.44), "corian", 0.012)
box((0, 0.0, 0.44), (2.96, 0.54, 0.88), "corian", 0.015)
box((0, 0.0, 0.90), (3.00, 0.56, 0.05), "med_blue", 0.01)
box((0, 0.0, 2.38), (3.00, 0.54, 0.14), "med_blue", 0.012)
box((0, -0.275, 2.38), (2.76, 0.015, 0.08), "cool_glow", 0.004)
med_cols = ["corian", "med_blue", "green_glow", "amber_glow"]
for si, sz in enumerate([1.14, 1.50, 1.86, 2.18]):
    box((0, 0.02, sz), (2.88, 0.42, 0.03), "aluminum", 0.005)
    if si < 3:
        for bi in range(12):
            bx = -1.28 + bi * 0.23
            box((bx, 0.0, sz + 0.12), (0.15, 0.18, 0.18), med_cols[(si + bi) % len(med_cols)], 0.008)
export("pub_pharmacy_wall")


# ==============================================================================
# D. UNIVERSITY / SCHOOL (3 props)
# ==============================================================================

# 18. University Lecture Blackboard + Smart Screen + Podium (4.4m x 1.15m x 2.40m)
reset()
# Wide green chalkboard + smart-board frame
box((0, 0.42, 1.56), (4.32, 0.10, 1.48), "oak", 0.015)
box((-0.78, 0.36, 1.56), (2.48, 0.025, 1.32), "slate_green", 0.006)
box((1.30, 0.36, 1.56), (1.42, 0.025, 1.32), "screen_dark", 0.006)
box((1.30, 0.34, 1.62), (1.24, 0.01, 0.86), "cool_glow", 0.004)
box((0, 0.32, 0.82), (4.32, 0.14, 0.05), "oak", 0.008)
# Multimedia lectern podium in front
box((-1.35, -0.25, 0.56), (1.18, 0.68, 1.12), "walnut", 0.02)
box((-1.35, -0.25, 1.15), (1.26, 0.76, 0.05), "oak", 0.012)
box((-1.35, -0.20, 1.24), (0.38, 0.26, 0.03), "dark", 0.006)
box((-1.35, -0.20, 1.34), (0.36, 0.025, 0.22), "cyan_glow", 0.004)
export("pub_lecture_podium")

# 19. 3-Seat University / Classroom Oak Desk & Chair Row (2.4m x 1.15m x 0.82m)
reset()
# Continuous 3-student desk with modesty panel & legs
box((0, -0.22, 0.74), (2.36, 0.58, 0.045), "oak", 0.01)
box((0, -0.49, 0.44), (2.30, 0.03, 0.54), "oak", 0.008)
for lx in (-1.12, 0.0, 1.12):
    rod((lx, -0.46, 0.0), (lx, -0.46, 0.72), 0.022, "dark")
    rod((lx, 0.02, 0.0), (lx, 0.02, 0.72), 0.022, "dark")
# 3 chairs + open laptops/notebooks on desk
for cx in (-0.76, 0.0, 0.76):
    box((cx, 0.26, 0.44), (0.44, 0.42, 0.05), "navy", 0.012)
    box((cx, 0.46, 0.68), (0.44, 0.05, 0.36), "navy", 0.012)
    for clx in (cx - 0.18, cx + 0.18):
        rod((clx, 0.08, 0.0), (clx, 0.08, 0.44), 0.014, "chrome")
        rod((clx, 0.44, 0.0), (clx, 0.44, 0.44), 0.014, "chrome")
    box((cx, -0.22, 0.78), (0.32, 0.24, 0.025), "corian" if cx == 0 else "aluminum", 0.005)
export("pub_school_desk_row")

# 20. Science & Maker Lab Island Bench (2.8m x 1.25m x 1.55m)
reset()
box((0, 0, 0.42), (2.70, 1.14, 0.84), "corian", 0.02)
box((0, 0, 0.86), (2.80, 1.24, 0.06), "charcoal", 0.015)
# Overhead reagent shelf & glowing lab glassware/microscopes
for px in (-1.18, 0.0, 1.18):
    rod((px, 0.0, 0.88), (px, 0.0, 1.52), 0.024, "aluminum")
box((0, 0, 1.48), (2.60, 0.34, 0.04), "aluminum", 0.008)
for fi, fx in enumerate([-0.96, -0.58, -0.20, 0.20, 0.58, 0.96]):
    col = ["cyan_glow", "green_glow", "amber_glow", "med_blue"][fi % 4]
    rod((fx, 0.0, 1.50), (fx, 0.0, 1.68), 0.045, col)
# Dual microscopes on benchtop
for mx in (-0.65, 0.65):
    box((mx, -0.32, 0.92), (0.20, 0.26, 0.06), "corian", 0.01)
    rod((mx, -0.38, 0.94), (mx, -0.32, 1.26), 0.024, "dark")
    rod((mx, -0.32, 1.22), (mx, -0.24, 1.32), 0.02, "chrome")
export("pub_lab_bench")


# ==============================================================================
# E. IMAX CINEMA (2 props)
# ==============================================================================

# 21. 4-Seat Luxury Crimson Velvet IMAX Cinema Row (3.2m x 0.98m x 1.08m)
reset()
box((0, 0, 0.08), (3.16, 0.94, 0.16), "dark", 0.015)
box((0, -0.475, 0.06), (3.10, 0.015, 0.03), "amber_glow", 0.004)
for i in range(4):
    sx = -1.14 + i * 0.76
    box((sx, -0.06, 0.38), (0.64, 0.64, 0.24), "crimson", 0.04)
    box((sx, 0.28, 0.76), (0.64, 0.20, 0.66), "crimson", 0.04)
    box((sx, 0.22, 0.98), (0.56, 0.12, 0.16), "cognac", 0.03)
for ax in (-1.52, -0.76, 0.0, 0.76, 1.52):
    box((ax, -0.02, 0.56), (0.10, 0.68, 0.26), "charcoal", 0.02)
    rod((ax, -0.26, 0.69), (ax, -0.26, 0.71), 0.038, "gold_bright")
export("pub_cinema_seats")

# 22. IMAX Popcorn & Soda Concession Counter (3.6m x 1.05m x 1.62m)
reset()
box((0, 0, 0.48), (3.52, 0.94, 0.96), "crimson", 0.02)
box((0, -0.48, 0.12), (3.44, 0.02, 0.05), "amber_glow", 0.006)
box((0, -0.48, 0.58), (3.32, 0.02, 0.36), "dark", 0.01)
box((0, 0, 0.99), (3.60, 1.04, 0.06), "marble_black", 0.015)
# Twin glowing glass popcorn poppers
for px in (-1.05, -0.25):
    box((px, 0.0, 1.32), (0.58, 0.52, 0.62), "glass_clear", 0.01)
    box((px, 0.0, 1.16), (0.50, 0.44, 0.28), "popcorn", 0.03)
    box((px, 0.0, 1.62), (0.62, 0.56, 0.08), "gold_bright", 0.015)
    box((px, -0.285, 1.62), (0.48, 0.015, 0.05), "red_glow", 0.004)
# Soda fountain dispenser + backlit combo display
box((0.78, 0.05, 1.34), (0.76, 0.48, 0.64), "chrome", 0.02)
box((0.78, -0.20, 1.44), (0.64, 0.02, 0.28), "cyan_glow", 0.005)
for tx in (0.56, 0.70, 0.84, 0.98):
    rod((tx, -0.22, 1.18), (tx, -0.22, 1.28), 0.018, "dark")
box((1.48, 0.0, 1.24), (0.36, 0.05, 0.28), "dark", 0.01)
box((1.48, -0.03, 1.24), (0.32, 0.01, 0.22), "amber_glow", 0.004)
export("pub_popcorn_counter")


# ==============================================================================
# F. MACAU GRAND CASINO (3 props)
# ==============================================================================

# 23. Macau VIP Baccarat / Blackjack Gaming Table (2.8m x 1.55m x 0.86m)
reset()
# Twin carved mahogany & brass pedestals
for px in (-0.82, 0.82):
    box((px, 0, 0.06), (0.62, 0.78, 0.12), "gold_bright", 0.02)
    box((px, 0, 0.40), (0.46, 0.58, 0.64), "walnut", 0.03)
# Padded cognac leather rail + emerald tournament felt top
box((0, 0, 0.78), (2.78, 1.52, 0.12), "cognac", 0.045)
box((0, 0, 0.82), (2.46, 1.20, 0.06), "felt_green", 0.02)
# Gold betting zone trims + dealer chip tray + colorful chip stacks + shoe
box((0, -0.24, 0.855), (2.10, 0.025, 0.008), "gold_bright", 0.002)
box((0, 0.34, 0.87), (0.62, 0.24, 0.06), "gold_bright", 0.01)
for ci, col in enumerate(["crimson", "med_blue", "amber_glow", "corian", "dark"]):
    rod((-0.20 + ci * 0.10, 0.34, 0.86), (-0.20 + ci * 0.10, 0.34, 0.94), 0.032, col)
box((0.68, 0.28, 0.90), (0.28, 0.14, 0.12), "walnut", 0.01)
export("pub_baccarat_table")

# 24. Luxury European Roulette Table with Brass Wheel (2.7m x 1.45m x 0.94m)
reset()
for px in (-0.82, 0.82):
    box((px, 0, 0.06), (0.58, 0.74, 0.12), "gold_bright", 0.02)
    box((px, 0, 0.40), (0.44, 0.56, 0.64), "walnut", 0.03)
box((0, 0, 0.78), (2.68, 1.42, 0.12), "walnut", 0.04)
box((0.26, 0, 0.82), (1.72, 1.12, 0.06), "felt_green", 0.02)
box((0.26, 0, 0.855), (1.54, 0.82, 0.006), "gold_bright", 0.002)
# Sculpted roulette wheel bowl & brass turret (left end, x = -0.82)
rod((-0.82, 0, 0.80), (-0.82, 0, 0.92), 0.44, "walnut")
rod((-0.82, 0, 0.84), (-0.82, 0, 0.93), 0.34, "crimson")
rod((-0.82, 0, 0.86), (-0.82, 0, 0.96), 0.12, "gold_bright")
rod((-0.82, 0, 0.96), (-0.82, 0, 1.04), 0.035, "gold_bright")
export("pub_roulette_table")

# 25. 3-Unit Macau Neon Slot Machine Bank (2.8m x 0.85m x 2.15m)
reset()
box((0, 0.10, 0.38), (2.76, 0.68, 0.76), "dark", 0.02)
for i in range(3):
    sx = -0.90 + i * 0.90
    box((sx, 0.12, 1.24), (0.82, 0.58, 1.12), "gold_bright", 0.03)
    box((sx, -0.18, 1.26), (0.70, 0.025, 0.82), "screen_dark", 0.008)
    # 3 glowing slot reels + jackpot topper
    for rx, col in [(-0.18, "amber_glow"), (0.0, "red_glow"), (0.18, "cyan_glow")]:
        box((sx + rx, -0.20, 1.26), (0.15, 0.015, 0.46), col, 0.004)
    box((sx, 0.02, 0.78), (0.76, 0.24, 0.12), "crimson", 0.02)
    box((sx, 0.10, 1.96), (0.74, 0.18, 0.30), "red_glow" if i == 1 else "amber_glow", 0.02)
    # Velvet casino stool in front
    rod((sx, -0.58, 0.0), (sx, -0.58, 0.52), 0.035, "gold_bright")
    rod((sx, -0.58, 0.0), (sx, -0.58, 0.04), 0.20, "gold_bright")
    box((sx, -0.58, 0.56), (0.38, 0.38, 0.10), "crimson", 0.03)
    box((sx, -0.74, 0.74), (0.38, 0.08, 0.28), "crimson", 0.025)
export("pub_slot_bank")


# ==============================================================================
# G. ARCHITECTURAL CEILING LIGHTING GRID (1 prop)
# ==============================================================================

# 26. Architectural Recessed LED Linear Coffer Light Grid (4.2m x 2.4m x 0.14m)
reset()
box((0, 0, 0.08), (4.18, 2.38, 0.06), "dark", 0.01)
for ly in (-0.98, 0.0, 0.98):
    box((0, ly, 0.03), (4.06, 0.16, 0.04), "warm_glow", 0.006)
for lx in (-1.96, 0.0, 1.96):
    box((lx, 0, 0.03), (0.14, 2.12, 0.04), "warm_glow", 0.006)
export("pub_ceiling_light_grid")


# ==============================================================================
# H. MEGA-MALL VERTICAL CIRCULATION: TWIN GLASS ESCALATORS & PANORAMIC ELEVATOR (2 props)
# ==============================================================================

# 27. Twin Parallel Shopping Mall Stainless & Glass Escalators (Up + Down) (2.6m x 6.2m x 3.1m)
reset()
# Twin stainless steel structural trusses (left = UP lane, right = DOWN lane)
for lx in (-0.64, 0.64):
    # Bottom & top stainless landing plates
    box((lx, -2.72, 0.04), (1.08, 0.76, 0.08), "aluminum", 0.01)
    box((lx, -2.35, 0.085), (1.02, 0.08, 0.015), "amber_glow", 0.003)  # Yellow comb safety line
    box((lx, 2.72, 2.96), (1.08, 0.76, 0.08), "aluminum", 0.01)
    box((lx, 2.35, 3.005), (1.02, 0.08, 0.015), "amber_glow", 0.003)
    # 15 stepped aluminum treads rising smoothly from y=-2.25..+2.25, z=0.14..2.92
    for si in range(15):
        frac = si / 14.0
        sy = -2.18 + frac * 4.36
        sz = 0.14 + frac * 2.74
        box((lx, sy, sz), (0.94, 0.34, 0.14), "charcoal", 0.008)
        box((lx, sy - 0.16, sz + 0.068), (0.90, 0.03, 0.012), "amber_glow", 0.003)
    # Brushed stainless side truss skirts + LED under-rail accent strips
    for side in (-0.54, 0.54):
        rod((lx + side, -2.65, 0.18), (lx + side, 2.65, 2.96), 0.055, "chrome")
        rod((lx + side, -2.55, 0.36), (lx + side, 2.55, 3.14), 0.016, "cyan_glow" if lx < 0 else "warm_glow")
        # Sleek black rubber moving handrail rising smoothly with newel posts
        rod((lx + side, -2.95, 0.94), (lx + side, -2.42, 0.94), 0.036, "dark")
        rod((lx + side, -2.42, 0.94), (lx + side, 2.42, 3.74), 0.036, "dark")
        rod((lx + side, 2.42, 3.74), (lx + side, 2.95, 3.74), 0.036, "dark")
        # Clear tempered glass balustrade panels along the incline
        for gi in range(6):
            gf = (gi + 0.5) / 6.0
            gy = -2.35 + gf * 4.70
            gz = 0.56 + gf * 2.72
            box((lx + side, gy, gz), (0.018, 0.78, 0.74), "glass_clear", 0.003)
export("pub_mall_escalator")

# 28. Luxury MixC / K11 Panoramic Glass & Champagne-Brass Sightseeing Elevator (3.2m x 2.6m x 3.1m)
reset()
# Calacatta marble surround portal + champagne-brass architrave
box((0, -1.12, 1.54), (3.16, 0.34, 3.08), "marble_white", 0.02)
# Carve visual door recess with brushed champagne-gold jambs & split stainless elevator doors
box((0, -1.27, 1.18), (1.54, 0.06, 2.34), "gold_bright", 0.01)
box((-0.36, -1.29, 1.16), (0.68, 0.04, 2.26), "chrome", 0.008)
box((0.36, -1.29, 1.16), (0.68, 0.04, 2.26), "chrome", 0.008)
box((0.0, -1.305, 1.16), (0.018, 0.02, 2.24), "dark", 0.002)
# Illuminated digital floor header (1F / 2F / 3F) + glowing stainless call button panel
box((0, -1.30, 2.62), (1.16, 0.04, 0.24), "screen_dark", 0.008)
box((0, -1.325, 2.62), (0.76, 0.012, 0.12), "amber_glow", 0.004)
box((1.06, -1.30, 1.24), (0.22, 0.04, 0.42), "chrome", 0.008)
oval((1.06, -1.325, 1.32), (0.032, 0.012, 0.032), "cyan_glow")
oval((1.06, -1.325, 1.18), (0.032, 0.012, 0.032), "warm_glow")
# Crystal-clear panoramic glass elevator shaft & glowing glass cab visible behind portal
for gx in (-1.42, 1.42):
    for gy in (-0.92, 1.22):
        rod((gx, gy, 0.0), (gx, gy, 3.08), 0.055, "gold_bright")
box((0, 1.22, 1.54), (2.84, 0.022, 3.04), "glass_clear", 0.004)
box((-1.42, 0.15, 1.54), (0.022, 2.14, 3.04), "glass_clear", 0.004)
box((1.42, 0.15, 1.54), (0.022, 2.14, 3.04), "glass_clear", 0.004)
# Illuminated elevator cabin inside the glass shaft (marble floor + warm ceiling canopy + brass handrails)
box((0, 0.12, 0.10), (2.28, 1.78, 0.12), "marble_black", 0.015)
box((0, 0.12, 2.48), (2.28, 1.78, 0.10), "gold_bright", 0.015)
box((0, 0.12, 2.41), (1.92, 1.42, 0.03), "warm_glow", 0.006)
rod((-1.02, 0.92, 1.02), (1.02, 0.92, 1.02), 0.022, "gold_bright")
export("pub_mall_elevator")

print("ALL 28 PUBLIC VENUE PROPS BAKED SUCCESSFULLY!")
