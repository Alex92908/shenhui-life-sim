"""30 bespoke Blender Draco GLB props for Batches 1, 2 & 3:
  - Batch 1 (Everyday street food, markets & parking): diner table, wok stove, dimsum cart,
    seafood tank, produce island, drink fridge, oden counter, tea round table, barber station,
    EV supercharger, parking barrier & gatehouse, parking pillar, car wash bay, 4S car podium
  - Batch 2 (Outdoor parks & residential compounds): park pavilion, fitness equipment,
    kids playground, Fengchao parcel locker, basketball hoop, pingpong table
  - Batch 3 (Leisure & multi-floor civic): esports RGB pod, Wing Chun wooden dummy,
    treadmill row, squat rack, KTV booth, judge bench, police 110 console, bank counter,
    5-star hotel desk, fire station gear locker

Run from repo root:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_gba_everyday_life_props.py
"""
import bpy
import math
import os
import runpy

os.environ["GBA_INTERIOR_FAMILY"] = "_none"
kit = runpy.run_path("scripts/blender/build_gba_designed_interiors.py")
out = "client/public/models/world/interiors/blender-designed/"
os.makedirs(out, exist_ok=True)

box = kit["box"]
rod = kit["rod"]
oval = kit["sphere"]


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kit["setup"]()
    M = kit["setup"].__globals__["M"]
    M["chrome"] = kit["material"]("Polished chrome", (0.86, 0.88, 0.90), 0.14, 0.95)
    M["aluminum"] = kit["material"]("Brushed aluminum", (0.76, 0.78, 0.81), 0.28, 0.85)
    M["glass_clear"] = kit["material"]("Clear display glass", (0.82, 0.94, 0.98), 0.05, 0.04, alpha=0.24, clearcoat=0.95)
    M["marble_white"] = kit["material"]("Calacatta white marble", (0.93, 0.92, 0.89), 0.14, 0.02, texture="marble", clearcoat=0.85)
    M["chrome"] = kit["material"]("Brushed chrome", (0.86, 0.88, 0.90), 0.14, 0.96, texture="brushed")
    M["aluminum"] = kit["material"]("Brushed aluminum", (0.76, 0.78, 0.81), 0.26, 0.88, texture="brushed")
    M["warm_glow"] = kit["material"]("Warm LED glow", (1.0, 0.88, 0.68), 0.22, emission=2.0)
    M["cool_glow"] = kit["material"]("Cool daylight LED", (0.88, 0.95, 1.0), 0.18, emission=2.1)
    M["cyan_glow"] = kit["material"]("Cyan LED", (0.12, 0.84, 0.98), 0.16, emission=2.1)
    M["amber_glow"] = kit["material"]("Amber neon", (1.0, 0.72, 0.14), 0.18, emission=2.1)
    M["green_glow"] = kit["material"]("EV green LED", (0.12, 0.90, 0.38), 0.18, emission=2.0)
    M["red_glow"] = kit["material"]("Neon red", (0.98, 0.16, 0.20), 0.18, emission=2.1)
    M["purple_glow"] = kit["material"]("Cyber purple LED", (0.72, 0.22, 0.98), 0.18, emission=2.1)
    M["screen_dark"] = kit["material"]("Display panel", (0.04, 0.08, 0.16), 0.14, emission=0.45)
    M["corian"] = kit["material"]("White Corian", (0.93, 0.94, 0.95), 0.26)
    M["plastic_red"] = kit["material"]("Cantonese red plastic", (0.76, 0.10, 0.12), 0.36)
    M["safety_yellow"] = kit["material"]("Safety yellow", (0.95, 0.76, 0.08), 0.34)
    M["park_blue"] = kit["material"]("Park equipment blue", (0.14, 0.44, 0.78), 0.36)
    M["leaf_green"] = kit["material"]("Fresh green", (0.16, 0.56, 0.22), 0.55)
    M["orange"] = kit["material"]("Bright orange", (0.92, 0.40, 0.08), 0.42)
    M["gold_bright"] = kit["material"]("Champagne gold", (0.88, 0.72, 0.32), 0.20, 0.92)
    M["crimson"] = kit["material"]("Velvet crimson", (0.56, 0.07, 0.11), 0.80)
    M["navy"] = kit["material"]("Deep navy", (0.10, 0.18, 0.34), 0.50)
    M["charcoal"] = kit["material"]("Charcoal matte", (0.16, 0.17, 0.19), 0.68)
    M["mahogany"] = kit["material"]("Lingnan mahogany", (0.34, 0.12, 0.08), 0.34)
    M["bamboo"] = kit["material"]("Steamer bamboo", (0.78, 0.64, 0.40), 0.64)
    M["roof_tile"] = kit["material"]("Grey roof tile", (0.28, 0.30, 0.34), 0.62)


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
# BATCH 1: EVERYDAY STREET FOOD, MARKETS & PARKING (14 props)
# ==============================================================================

# 1. Cantonese Street Diner Folding Table + 4 Red Plastic Stools + Dishes (1.65m x 1.65m x 0.92m)
reset()
rod((0, 0, 0.74), (0, 0, 0.78), 0.54, "chrome")
for a in (0, 90, 180, 270):
    rad = math.radians(a)
    rod((0.36 * math.cos(rad), 0.36 * math.sin(rad), 0.0), (0.22 * math.cos(rad), 0.22 * math.sin(rad), 0.74), 0.018, "chrome")
# Dishes, tea pot & green beer bottles on table
for dx, dy, col in [(-0.18, 0.14, "orange"), (0.18, 0.12, "leaf_green"), (0.0, -0.18, "crimson")]:
    rod((dx, dy, 0.78), (dx, dy, 0.81), 0.12, "corian")
    oval((dx, dy, 0.82), (0.09, 0.09, 0.03), col)
for bx in (-0.30, -0.22):
    rod((bx, -0.10, 0.78), (bx, -0.10, 0.94), 0.028, "leaf_green")
    rod((bx, -0.10, 0.94), (bx, -0.10, 1.00), 0.012, "leaf_green")
# 4 iconic Cantonese red plastic stools
for a in (45, 135, 225, 315):
    rad = math.radians(a)
    sx, sy = 0.68 * math.cos(rad), 0.68 * math.sin(rad)
    box((sx, sy, 0.46), (0.30, 0.30, 0.05), "plastic_red", 0.015)
    for lx in (-0.12, 0.12):
        for ly in (-0.12, 0.12):
            rod((sx + lx * 1.15, sy + ly * 1.15, 0.0), (sx + lx, sy + ly, 0.45), 0.016, "plastic_red")
export("life_diner_table")

# 2. Open-Kitchen 4-Burner Wok Stove + Exhaust Hood + Neon Sign (3.2m x 0.95m x 2.25m)
reset()
box((0, 0, 0.44), (3.12, 0.86, 0.88), "aluminum", 0.02)
box((0, 0, 0.90), (3.18, 0.92, 0.05), "chrome", 0.01)
box((0, 0.42, 1.15), (3.16, 0.08, 0.50), "aluminum", 0.01)
# 4 wok burners with glowing flame rings & iron woks
for wx in (-1.12, -0.38, 0.38, 1.12):
    rod((wx, -0.05, 0.92), (wx, -0.05, 0.98), 0.22, "dark")
    rod((wx, -0.05, 0.97), (wx, -0.05, 1.01), 0.15, "amber_glow")
    oval((wx, -0.05, 1.04), (0.24, 0.24, 0.07), "charcoal")
# Overhead stainless exhaust hood + glowing neon signboard
box((0, 0.05, 1.98), (3.18, 0.92, 0.34), "aluminum", 0.02)
box((0, -0.42, 1.98), (2.90, 0.025, 0.22), "red_glow", 0.008)
box((0, -0.435, 1.98), (2.40, 0.015, 0.10), "amber_glow", 0.004)
for lx in (-1.35, 1.35):
    oval((lx, -0.46, 1.66), (0.14, 0.14, 0.18), "red_glow")
export("life_wok_stove")

# 3. Cantonese Dim Sum Trolley with Stacked Bamboo Steamers (1.35m x 0.78m x 1.18m)
reset()
box((0, 0, 0.48), (1.18, 0.68, 0.68), "chrome", 0.02)
box((0, -0.345, 0.48), (1.06, 0.02, 0.48), "crimson", 0.01)
box((0, -0.36, 0.48), (0.86, 0.015, 0.18), "gold_bright", 0.006)
for wx, wy in [(-0.48, -0.26), (0.48, -0.26), (-0.48, 0.26), (0.48, 0.26)]:
    oval((wx, wy, 0.07), (0.07, 0.04, 0.07), "dark")
rod((0.64, -0.28, 0.82), (0.64, 0.28, 0.82), 0.02, "chrome")
# 6 stacks of bamboo dim sum steamers
for sx in (-0.36, 0.0, 0.36):
    for sy in (-0.15, 0.15):
        for tier in range(3):
            rod((sx, sy, 0.82 + tier * 0.085), (sx, sy, 0.90 + tier * 0.085), 0.125, "bamboo")
export("life_dimsum_cart")

# 4. Hema / Fresh Market Dual-Tier Illuminated Seafood Tank (2.8m x 1.15m x 1.95m)
reset()
box((0, 0, 0.38), (2.74, 1.06, 0.76), "navy", 0.02)
box((0, 0, 0.78), (2.78, 1.10, 0.06), "aluminum", 0.01)
# Lower & upper glowing cyan glass aquarium tanks
for tz, th in [(1.04, 0.46), (1.56, 0.38)]:
    box((0, 0, tz), (2.68, 0.96, th), "glass_clear", 0.01)
    box((0, 0, tz - th * 0.32), (2.56, 0.86, 0.05), "cyan_glow", 0.006)
    for fx in (-0.9, -0.3, 0.3, 0.9):
        oval((fx, 0.0, tz), (0.14, 0.06, 0.06), "orange" if fx < 0 else "crimson")
box((0, 0, 1.86), (2.80, 1.08, 0.16), "navy", 0.015)
box((0, -0.55, 1.86), (2.52, 0.02, 0.09), "cool_glow", 0.004)
export("life_seafood_tank")

# 5. Fresh Market Produce & Fruit Wooden Island (2.6m x 1.35m x 1.48m)
reset()
box((0, 0, 0.40), (2.52, 1.24, 0.80), "oak", 0.02)
box((0, 0, 0.84), (2.58, 1.30, 0.10), "walnut", 0.015)
# 8 colorful fruit/veggie crates + overhead price canopy
produce_cols = ["plastic_red", "leaf_green", "orange", "safety_yellow"]
for ci, cx in enumerate([-0.92, -0.31, 0.31, 0.92]):
    for side, cy in enumerate([-0.32, 0.32]):
        box((cx, cy, 0.94), (0.52, 0.52, 0.12), "walnut", 0.01)
        col = produce_cols[(ci + side) % 4]
        for ix in (-0.12, 0.0, 0.12):
            for iy in (-0.12, 0.12):
                oval((cx + ix, cy + iy, 1.04), (0.07, 0.07, 0.07), col)
for px in (-1.12, 1.12):
    rod((px, 0, 0.86), (px, 0, 1.44), 0.024, "dark")
box((0, 0, 1.44), (2.42, 0.24, 0.14), "leaf_green", 0.012)
box((0, -0.125, 1.44), (2.20, 0.015, 0.08), "warm_glow", 0.004)
export("life_produce_island")

# 6. 24H Convenience Store 4-Door Illuminated Beverage Fridge (2.6m x 0.78m x 2.15m)
reset()
# Hollow C-shaped cabinet shell so all 4 illuminated drink shelves are clearly visible through the glass doors!
box((0, 0.34, 1.07), (2.58, 0.08, 2.14), "charcoal", 0.015)   # Back wall
box((0, 0.02, 0.14), (2.58, 0.72, 0.28), "charcoal", 0.015)   # Bottom compressor plinth
box((0, 0.02, 2.04), (2.58, 0.72, 0.20), "charcoal", 0.015)   # Top light canopy
box((-1.26, 0.02, 1.07), (0.06, 0.72, 2.14), "charcoal", 0.01)  # Left side panel
box((1.26, 0.02, 1.07), (0.06, 0.72, 2.14), "charcoal", 0.01)   # Right side panel
box((0, 0.29, 1.08), (2.42, 0.02, 1.66), "cool_glow", 0.004)  # Backlit cold LED interior wall
box((0, -0.35, 2.04), (2.46, 0.02, 0.14), "green_glow", 0.006)
# 4 shelves stocked with colorful drinks visible through crystal-clear chilled glass doors
drink_cols = ["plastic_red", "park_blue", "leaf_green", "orange", "safety_yellow", "corian"]
for si, sz in enumerate([0.42, 0.82, 1.22, 1.62]):
    box((0, 0.02, sz), (2.44, 0.54, 0.03), "aluminum", 0.005)
    for bi in range(12):
        bx = -1.10 + bi * 0.20
        rod((bx, -0.10, sz + 0.02), (bx, -0.10, sz + 0.24), 0.04, drink_cols[(si + bi) % len(drink_cols)])
        rod((bx, -0.10, sz + 0.24), (bx, -0.10, sz + 0.28), 0.018, "corian")
# 4 transparent glass doors + chrome mullions & vertical handles
box((0, -0.34, 1.08), (2.46, 0.014, 1.68), "glass_clear", 0.003)
for dx in (-1.24, -0.62, 0.0, 0.62, 1.24):
    box((dx, -0.35, 1.08), (0.036, 0.036, 1.72), "chrome", 0.006)
for hx in (-0.72, -0.10, 0.52, 1.14):
    rod((hx, -0.385, 0.86), (hx, -0.385, 1.28), 0.011, "chrome")
export("life_drink_fridge")

# 7. Convenience Store Oden / Hot Food & Checkout Counter (2.4m x 0.88m x 1.28m)
reset()
box((0, 0, 0.48), (2.34, 0.80, 0.96), "corian", 0.02)
box((0, -0.41, 0.52), (2.26, 0.02, 0.22), "orange", 0.008)
box((0, -0.41, 0.26), (2.26, 0.02, 0.16), "leaf_green", 0.008)
box((0, 0, 0.99), (2.40, 0.88, 0.06), "marble_white", 0.012)
# Oden stainless steamer pot with skewers (left) + clear glass bun/sausage warmer (center) + POS (right)
box((-0.78, 0.0, 1.08), (0.64, 0.48, 0.16), "chrome", 0.01)
box((-0.78, 0.0, 1.16), (0.56, 0.40, 0.02), "amber_glow", 0.004)
for ox in (-0.94, -0.78, -0.62):
    oval((ox, -0.06, 1.19), (0.045, 0.045, 0.035), "corian")
    rod((ox, -0.06, 1.19), (ox + 0.03, -0.06, 1.32), 0.005, "bamboo")
box((0.0, 0.0, 1.24), (0.62, 0.46, 0.44), "glass_clear", 0.01)
box((0.0, 0.0, 1.06), (0.56, 0.40, 0.04), "warm_glow", 0.005)
for sx in (-0.16, 0.0, 0.16):
    oval((sx, 0.0, 1.15), (0.06, 0.06, 0.04), "corian")
box((0.78, 0.04, 1.22), (0.40, 0.05, 0.28), "dark", 0.01)
box((0.78, 0.01, 1.22), (0.34, 0.01, 0.22), "cyan_glow", 0.004)
box((0.46, -0.18, 1.045), (0.12, 0.16, 0.045), "charcoal", 0.008)
box((0.46, -0.18, 1.072), (0.06, 0.04, 0.006), "red_glow", 0.002)
export("life_oden_counter")

# 8. Lingnan Mahogany Dim Sum Round Table + Lazy Susan + 6 Chairs (2.15m x 2.15m x 0.92m)
reset()
rod((0, 0, 0.0), (0, 0, 0.74), 0.26, "mahogany")
rod((0, 0, 0.74), (0, 0, 0.80), 0.76, "mahogany")
rod((0, 0, 0.80), (0, 0, 0.83), 0.44, "glass_clear")
for a in (0, 120, 240):
    rad = math.radians(a)
    rod((0.24 * math.cos(rad), 0.24 * math.sin(rad), 0.83), (0.24 * math.cos(rad), 0.24 * math.sin(rad), 0.92), 0.10, "bamboo")
for i in range(6):
    a = math.radians(i * 60)
    cx, cy = 0.92 * math.cos(a), 0.92 * math.sin(a)
    box((cx, cy, 0.46), (0.44, 0.44, 0.06), "mahogany", 0.015)
    box((cx, cy, 0.50), (0.38, 0.38, 0.04), "crimson", 0.012)
    box((cx + 0.19 * math.cos(a), cy + 0.19 * math.sin(a), 0.74), (0.42 if abs(math.sin(a)) > 0.5 else 0.06, 0.06 if abs(math.sin(a)) > 0.5 else 0.42, 0.48), "mahogany", 0.015)
    rod((cx, cy, 0.0), (cx, cy, 0.46), 0.05, "mahogany")
export("life_tea_round_table")

# 9. Trendy Hair Salon Dual Ring-Light Mirror Station + 2 Hydraulic Chairs (2.6m x 1.25m x 2.15m)
reset()
box((0, 0.44, 1.07), (2.56, 0.10, 2.14), "walnut", 0.015)
box((0, 0.24, 0.78), (2.48, 0.36, 0.06), "stone", 0.012)
for sx in (-0.68, 0.68):
    box((sx, 0.38, 1.46), (0.82, 0.04, 1.06), "gold_bright", 0.015)
    box((sx, 0.355, 1.46), (0.74, 0.015, 0.98), "cool_glow", 0.005)
    # Hydraulic barber chair
    rod((sx, -0.34, 0.0), (sx, -0.34, 0.05), 0.28, "chrome")
    rod((sx, -0.34, 0.05), (sx, -0.34, 0.48), 0.05, "chrome")
    box((sx, -0.34, 0.52), (0.54, 0.52, 0.12), "charcoal", 0.03)
    box((sx, -0.58, 0.80), (0.54, 0.12, 0.48), "charcoal", 0.03)
export("life_barber_station")

# 10. Liquid-Cooled Dual-Gun EV Supercharger Station (1.45m x 0.68m x 1.98m)
reset()
box((0, 0, 0.08), (1.38, 0.64, 0.16), "charcoal", 0.02)
box((0, 0, 1.04), (0.86, 0.44, 1.78), "corian", 0.035)
box((0, -0.225, 1.04), (0.76, 0.02, 1.66), "dark", 0.015)
box((0, -0.24, 1.48), (0.52, 0.015, 0.38), "cyan_glow", 0.005)
box((0, -0.24, 1.84), (0.68, 0.02, 0.08), "green_glow", 0.005)
# Yellow protective bollards on both sides
for bx in (-0.62, 0.62):
    rod((bx, -0.18, 0.0), (bx, -0.18, 0.72), 0.055, "safety_yellow")
    rod((bx, -0.18, 0.56), (bx, -0.18, 0.66), 0.058, "charcoal")
export("life_ev_charger")

# 11. Smart Parking Gatehouse + Auto Boom Barrier + LPR Camera Pole (3.8m x 1.65m x 2.48m)
reset()
# Guard booth on left (x = -1.15)
box((-1.15, 0, 1.18), (1.42, 1.42, 2.36), "park_blue", 0.03)
box((-1.15, 0, 1.56), (1.46, 1.46, 0.92), "glass_clear", 0.015)
box((-1.15, 0, 2.40), (1.66, 1.66, 0.14), "corian", 0.02)
box((-1.15, -0.84, 2.40), (1.26, 0.02, 0.08), "cyan_glow", 0.005)
# Boom barrier pedestal + red/white striped barrier arm (x = +0.15 .. +1.85)
box((0.05, 0, 0.54), (0.36, 0.36, 1.08), "safety_yellow", 0.02)
box((0.05, -0.19, 0.88), (0.28, 0.02, 0.18), "green_glow", 0.005)
for si in range(6):
    bx = 0.35 + si * 0.28
    box((bx, 0, 0.92), (0.28, 0.05, 0.09), "plastic_red" if si % 2 == 0 else "corian", 0.006)
# License-plate recognition camera pole
rod((-0.26, -0.58, 0.0), (-0.26, -0.58, 1.42), 0.045, "aluminum")
box((-0.26, -0.58, 1.48), (0.22, 0.32, 0.18), "charcoal", 0.015)
box((-0.26, -0.75, 1.48), (0.14, 0.02, 0.10), "cool_glow", 0.004)
export("life_parking_barrier")

# 12. Underground Garage Yellow/Black Reflective Structural Pillar + Fire Box (0.95m x 0.95m x 2.80m)
reset()
box((0, 0, 1.40), (0.86, 0.86, 2.80), "corian", 0.02)
for sz in (0.18, 0.42, 0.66, 0.90):
    box((0, 0, sz), (0.90, 0.90, 0.12), "safety_yellow" if int(sz * 10) % 2 == 1 else "charcoal", 0.01)
box((0, -0.45, 1.92), (0.72, 0.04, 0.34), "park_blue", 0.01)
box((0, -0.475, 1.92), (0.58, 0.015, 0.22), "cool_glow", 0.004)
box((0.46, 0, 1.32), (0.12, 0.54, 0.72), "plastic_red", 0.015)
export("life_parking_pillar")

# 13. Underground Car Detailing & Wash Gantry with Honeycomb LED Canopy (4.2m x 2.6m x 2.48m)
reset()
for gx in (-2.02, 2.02):
    for gy in (-1.18, 1.18):
        rod((gx, gy, 0.0), (gx, gy, 2.40), 0.06, "charcoal")
box((0, 0, 2.40), (4.18, 2.52, 0.12), "charcoal", 0.015)
for lx in (-1.35, 0.0, 1.35):
    box((lx, 0, 2.33), (0.14, 2.24, 0.04), "cool_glow", 0.005)
for ly in (-0.98, 0.0, 0.98):
    box((0, ly, 2.33), (3.86, 0.14, 0.04), "cyan_glow", 0.005)
box((-1.86, 0, 0.68), (0.34, 0.86, 1.36), "park_blue", 0.02)
export("life_car_wash_bay")

# 14. EV 4S Flagship Showroom Illuminated Turntable Podium + Concept Coupe (4.6m x 2.4m x 1.55m)
reset()
rod((0, 0, 0.0), (0, 0, 0.14), 2.15, "marble_white")
rod((0, 0, 0.13), (0, 0, 0.16), 2.22, "cyan_glow")
# Sleek metallic-silver & obsidian concept EV coupe sculpture
box((0, 0, 0.56), (3.82, 1.72, 0.54), "chrome", 0.08)
box((-0.18, 0, 0.96), (2.15, 1.48, 0.44), "glass_clear", 0.08)
box((1.90, 0, 0.62), (0.04, 1.48, 0.08), "cool_glow", 0.01)
box((-1.90, 0, 0.64), (0.04, 1.52, 0.08), "red_glow", 0.01)
for wx in (-1.18, 1.18):
    for wy in (-0.82, 0.82):
        oval((wx, wy, 0.42), (0.32, 0.14, 0.32), "charcoal")
        oval((wx, wy * 1.04, 0.42), (0.20, 0.12, 0.20), "chrome")
export("life_car_podium")


# ==============================================================================
# BATCH 2: OUTDOOR COMMUNITY PARKS & RESIDENTIAL COMPOUNDS (6 props)
# ==============================================================================

# 15. Community Park Lingnan Four-Pillar Pavilion + Stone Table (4.2m x 4.2m x 3.45m)
reset()
box((0, 0, 0.10), (4.10, 4.10, 0.20), "stone", 0.02)
for px in (-1.65, 1.65):
    for py in (-1.65, 1.65):
        rod((px, py, 0.20), (px, py, 2.52), 0.11, "mahogany")
        rod((px, py, 0.20), (px, py, 0.34), 0.16, "stone")
# Two-tier pitched Lingnan grey-tile roof + warm central lantern
box((0, 0, 2.66), (4.25, 4.25, 0.22), "roof_tile", 0.04)
box((0, 0, 2.94), (3.15, 3.15, 0.28), "roof_tile", 0.04)
box((0, 0, 3.22), (1.85, 1.85, 0.26), "roof_tile", 0.04)
oval((0, 0, 3.42), (0.16, 0.16, 0.20), "gold_bright")
oval((0, 0, 2.38), (0.18, 0.18, 0.22), "warm_glow")
# Stone table & 4 stools inside
rod((0, 0, 0.20), (0, 0, 0.88), 0.48, "stone")
for a in (0, 90, 180, 270):
    rad = math.radians(a)
    rod((0.92 * math.cos(rad), 0.92 * math.sin(rad), 0.20), (0.92 * math.cos(rad), 0.92 * math.sin(rad), 0.62), 0.20, "stone")
export("life_park_pavilion")

# 16. Community Outdoor Fitness Equipment Trio (Space Walker + Twister + Parallel Bars) (3.2m x 1.8m x 1.85m)
reset()
box((0, 0, 0.03), (3.15, 1.75, 0.06), "leaf_green", 0.015)
# Space walker (left): front blue post at x=-1.42 (completely clear of rider's legs!),
# top pivot yoke extending back to (-1.05, ±0.22, 1.44), and front yellow grip bar at x=-1.39, z=1.30.
# The 2 swinging pedal arms + inward-offset charcoal footplates are mounted dynamically in Three.js!
rod((-1.42, 0, 0.06), (-1.42, 0, 1.44), 0.055, "park_blue")
rod((-1.42, -0.22, 1.44), (-1.42, 0.22, 1.44), 0.028, "park_blue")
for hy in (-0.22, 0.22):
    rod((-1.42, hy, 1.44), (-1.05, hy, 1.44), 0.026, "park_blue")
    rod((-1.05, hy - 0.03, 1.44), (-1.05, hy + 0.03, 1.44), 0.036, "safety_yellow")
rod((-1.42, 0, 1.30), (-1.39, 0, 1.30), 0.028, "park_blue")
rod((-1.39, -0.26, 1.30), (-1.39, 0.26, 1.30), 0.026, "safety_yellow")
# Waist twister (center)
rod((0.0, 0, 0.06), (0.0, 0, 1.32), 0.06, "park_blue")
rod((0.0, 0, 1.24), (0.0, 0, 1.28), 0.36, "safety_yellow")
for ty in (-0.36, 0.36):
    rod((0.0, ty, 0.06), (0.0, ty, 0.18), 0.24, "safety_yellow")
# Parallel bars (right)
for py in (-0.32, 0.32):
    rod((0.68, py, 0.06), (0.68, py, 1.34), 0.04, "park_blue")
    rod((1.42, py, 0.06), (1.42, py, 1.34), 0.04, "park_blue")
    rod((0.62, py, 1.34), (1.48, py, 1.34), 0.032, "safety_yellow")
export("life_park_fitness")

# 17. Community Kids Slide & Double Swing Playground (3.6m x 2.6m x 2.38m)
reset()
box((0, 0, 0.03), (3.55, 2.55, 0.06), "orange", 0.02)
# Slide tower (left)
for px in (-1.35, -0.45):
    for py in (-0.45, 0.45):
        rod((px, py, 0.06), (px, py, 2.15), 0.05, "park_blue")
box((-0.90, 0, 1.18), (0.98, 0.98, 0.08), "safety_yellow", 0.015)
box((-0.90, 0, 2.22), (1.16, 1.16, 0.26), "plastic_red", 0.04)
# Slide chute sloping down
for i in range(6):
    box((-0.90, -0.58 - i * 0.14, 1.14 - i * 0.17), (0.48, 0.22, 0.06), "safety_yellow", 0.015)
# Double swing A-frame (right): left swing (0.62) is mounted dynamically in Three.js so chains + seat + rider pivot together!
rod((0.18, 0, 2.18), (1.58, 0, 2.18), 0.045, "park_blue")
for sx in (0.18, 1.58):
    rod((sx, -0.78, 0.06), (sx, 0, 2.18), 0.04, "park_blue")
    rod((sx, 0.78, 0.06), (sx, 0, 2.18), 0.04, "park_blue")
for seat_x in (1.14,):
    for dx in (-0.16, 0.16):
        rod((seat_x + dx, 0, 2.18), (seat_x + dx, 0, 0.56), 0.01, "chrome")
    box((seat_x, 0, 0.54), (0.40, 0.20, 0.05), "plastic_red", 0.012)
export("life_kids_playground")

# 18. Residential Fengchao Smart Parcel Locker Bank (2.8m x 0.65m x 2.12m)
reset()
box((0, 0, 1.02), (2.74, 0.58, 2.04), "charcoal", 0.02)
box((0, 0, 2.08), (2.82, 0.68, 0.08), "safety_yellow", 0.015)
# Locker grid doors + center touchscreen console
for ci, cx in enumerate([-1.06, -0.53, 0.0, 0.53, 1.06]):
    if ci == 2:
        box((cx, -0.30, 1.28), (0.44, 0.02, 0.62), "cyan_glow", 0.008)
        box((cx, -0.30, 1.84), (0.46, 0.02, 0.22), "safety_yellow", 0.006)
    else:
        for ri in range(5):
            rz = 0.28 + ri * 0.38
            box((cx, -0.30, rz), (0.46, 0.02, 0.33), "safety_yellow" if (ci + ri) % 3 == 0 else "corian", 0.006)
export("life_parcel_locker")

# 19. Outdoor Standard Tempered-Glass Basketball Hoop with TRUE HOLLOW TORUS RIM & OPEN NET (1.8m x 2.2m x 3.28m)
reset()
box((0, 0.65, 0.28), (0.95, 1.15, 0.56), "park_blue", 0.03)
rod((0, 0.45, 0.56), (0, 0.45, 2.75), 0.09, "charcoal")
rod((0, 0.45, 2.68), (0, -0.45, 2.68), 0.07, "charcoal")
# Tempered-glass backboard + crisp red shooter's square
box((0, -0.48, 2.86), (1.76, 0.05, 1.05), "glass_clear", 0.012)
box((0, -0.51, 2.54), (0.58, 0.015, 0.03), "plastic_red", 0.004)
box((0, -0.51, 2.98), (0.58, 0.015, 0.03), "plastic_red", 0.004)
box((-0.28, -0.51, 2.76), (0.03, 0.015, 0.44), "plastic_red", 0.004)
box((0.28, -0.51, 2.76), (0.03, 0.015, 0.44), "plastic_red", 0.004)
# Rim mounting bracket
box((0, -0.55, 2.52), (0.14, 0.14, 0.08), "orange", 0.008)
# TRUE HOLLOW ORANGE TORUS RIM (ball passes cleanly through the center!)
bpy.ops.mesh.primitive_torus_add(
    major_segments=32, minor_segments=12,
    major_radius=0.23, minor_radius=0.016,
    location=(0, -0.78, 2.52),
)
rim_obj = bpy.context.active_object
for p in rim_obj.data.polygons:
    p.use_smooth = True
kit["assign"](rim_obj, "orange")
# 12 open woven net strands forming a hollow tapering basket net
for i in range(12):
    a1 = math.tau * i / 12
    a2 = math.tau * ((i + 1) % 12) / 12
    r_top, r_bot = 0.225, 0.135
    z_top, z_bot = 2.51, 2.10
    p_top = (r_top * math.cos(a1), -0.78 + r_top * math.sin(a1), z_top)
    p_bot = (r_bot * math.cos(a2), -0.78 + r_bot * math.sin(a2), z_bot)
    p_bot2 = (r_bot * math.cos(a1), -0.78 + r_bot * math.sin(a1), z_bot)
    rod(p_top, p_bot, 0.005, "corian")
    rod(p_top, p_bot2, 0.005, "corian")
export("life_basketball_hoop")

# 20. Community Outdoor Blue Ping-Pong Table (2.74m x 1.52m x 0.92m)
reset()
box((0, 0, 0.74), (2.74, 1.52, 0.06), "park_blue", 0.012)
box((0, 0, 0.775), (2.68, 0.03, 0.008), "corian", 0.002)
box((0, 0, 0.85), (0.04, 1.58, 0.16), "charcoal", 0.006)
for lx in (-0.98, 0.98):
    for ly in (-0.54, 0.54):
        rod((lx, ly, 0.0), (lx, ly, 0.72), 0.032, "aluminum")
export("life_pingpong_table")


# ==============================================================================
# BATCH 3: LEISURE, SPORTS & MULTI-FLOOR CIVIC VENUES (10 props)
# ==============================================================================

# 21. Cyber Esports 3-Seat RGB Battle Pod (3.2m x 1.25m x 1.55m)
reset()
box((0, -0.18, 0.74), (3.15, 0.78, 0.06), "charcoal", 0.015)
box((0, -0.58, 0.74), (3.10, 0.02, 0.05), "purple_glow", 0.006)
for lx in (-1.45, 0.0, 1.45):
    box((lx, -0.18, 0.37), (0.08, 0.68, 0.74), "dark", 0.01)
for ex in (-1.02, 0.0, 1.02):
    # Curved RGB gaming monitor + PC tower
    box((ex, -0.34, 1.12), (0.76, 0.05, 0.44), "dark", 0.012)
    box((ex, -0.31, 1.12), (0.70, 0.015, 0.38), "cyan_glow" if ex == 0 else "purple_glow", 0.005)
    # Racing gaming chair
    rod((ex, 0.42, 0.0), (ex, 0.42, 0.44), 0.04, "chrome")
    box((ex, 0.42, 0.48), (0.52, 0.50, 0.10), "charcoal", 0.025)
    box((ex, 0.66, 0.88), (0.50, 0.12, 0.74), "plastic_red", 0.03)
export("life_esports_pod")

# 22. Lingnan Wing Chun Wooden Dummy + Traditional Weapon Rack (1.8m x 1.15m x 1.88m)
reset()
# Wooden Dummy (left, x = -0.45)
box((-0.45, 0, 0.04), (0.78, 0.78, 0.08), "mahogany", 0.015)
rod((-0.45, 0, 0.08), (-0.45, 0, 1.66), 0.12, "oak")
rod((-0.45, -0.02, 1.24), (-0.45, -0.40, 1.24), 0.032, "oak")
rod((-0.45, -0.02, 1.12), (-0.45, -0.38, 1.12), 0.032, "oak")
rod((-0.45, -0.02, 0.74), (-0.45, -0.42, 0.56), 0.038, "oak")
# Weapon rack with staffs & Lion Dance head (right, x = +0.52)
for rx in (0.12, 0.92):
    box((rx, 0.12, 0.88), (0.08, 0.32, 1.76), "mahogany", 0.012)
for rz in (0.45, 1.05, 1.55):
    rod((0.12, 0.12, rz), (0.92, 0.12, rz), 0.025, "gold_bright")
oval((0.52, 0.12, 1.76), (0.24, 0.24, 0.22), "plastic_red")
export("life_wooden_dummy")

# 23. 24H Gym 3-Unit Commercial Treadmill Matrix (3.2m x 1.85m x 1.52m)
reset()
for tx in (-1.05, 0.0, 1.05):
    box((tx, 0.15, 0.14), (0.82, 1.72, 0.16), "charcoal", 0.02)
    box((tx, 0.15, 0.23), (0.64, 1.56, 0.02), "dark", 0.005)
    for hx in (tx - 0.36, tx + 0.36):
        rod((hx, -0.58, 0.18), (hx, -0.52, 1.24), 0.04, "aluminum")
    box((tx, -0.52, 1.32), (0.78, 0.24, 0.36), "charcoal", 0.02)
    box((tx, -0.39, 1.34), (0.52, 0.02, 0.24), "cyan_glow", 0.005)
export("life_treadmill_row")

# 24. Gym Power Squat Rack + Olympic Barbell + Dumbbell Rack (2.4m x 1.65m x 2.25m)
reset()
for px in (-0.65, 0.65):
    for py in (-0.55, 0.55):
        box((px, py, 1.10), (0.09, 0.09, 2.20), "charcoal", 0.01)
box((0, 0, 2.18), (1.38, 1.18, 0.08), "plastic_red", 0.01)
# Olympic barbell with weight plates
rod((-1.08, -0.45, 1.36), (1.08, -0.45, 1.36), 0.022, "chrome")
for wx in (-0.88, -0.80, 0.80, 0.88):
    rod((wx, -0.45, 1.36), (wx + 0.04, -0.45, 1.36), 0.22, "charcoal")
# Side bench
box((0, 0.15, 0.44), (0.36, 1.18, 0.10), "plastic_red", 0.02)
export("life_squat_rack")

# 25. Luxury KTV U-Shaped Velvet Booth + Glowing Table + Standing Mic (3.6m x 2.4m x 1.65m)
reset()
box((0, 0.88, 0.44), (3.48, 0.72, 0.76), "crimson", 0.05)
box((-1.42, -0.15, 0.44), (0.68, 1.56, 0.76), "crimson", 0.05)
box((1.42, -0.15, 0.44), (0.68, 1.56, 0.76), "crimson", 0.05)
# Glowing neon cocktail table
box((0, -0.18, 0.34), (1.76, 0.96, 0.56), "dark", 0.03)
box((0, -0.18, 0.64), (1.80, 1.00, 0.04), "purple_glow", 0.01)
# Standing karaoke mic + touch song-selection kiosk
rod((0, -1.05, 0.0), (0, -1.05, 1.48), 0.022, "gold_bright")
oval((0, -1.05, 1.54), (0.045, 0.045, 0.06), "chrome")
box((-0.92, -0.98, 1.12), (0.52, 0.12, 0.36), "cyan_glow", 0.01)
rod((-0.92, -0.98, 0.0), (-0.92, -0.98, 0.96), 0.04, "chrome")
export("life_ktv_booth")

# 26. Solemn Courthouse Judge Bench + National Emblem Wall (4.4m x 1.65m x 2.35m)
reset()
box((0, 0.56, 1.18), (4.32, 0.14, 2.36), "walnut", 0.02)
oval((0, 0.48, 1.88), (0.38, 0.06, 0.38), "gold_bright")
oval((0, 0.45, 1.88), (0.28, 0.04, 0.28), "plastic_red")
box((0, -0.18, 0.58), (4.10, 1.05, 1.16), "walnut", 0.025)
box((0, -0.71, 0.62), (3.80, 0.02, 0.82), "mahogany", 0.01)
box((0, -0.18, 1.18), (4.18, 1.12, 0.06), "oak", 0.012)
for jx in (-1.15, 0.0, 1.15):
    box((jx, 0.22, 0.96), (0.58, 0.52, 0.96), "charcoal", 0.03)
export("life_judge_bench")

# 27. 110 Police Command Console + Triple Intel Screens (3.8m x 1.25m x 2.25m)
reset()
box((0, 0.42, 1.38), (3.72, 0.12, 1.56), "navy", 0.02)
for sx in (-1.18, 0.0, 1.18):
    box((sx, 0.34, 1.46), (1.06, 0.03, 0.96), "screen_dark", 0.01)
    box((sx, 0.32, 1.52), (0.94, 0.015, 0.68), "cyan_glow" if sx == 0 else "park_blue", 0.005)
box((0, -0.25, 0.48), (3.62, 0.88, 0.96), "navy", 0.02)
box((0, -0.70, 0.82), (3.40, 0.02, 0.08), "red_glow", 0.005)
box((0, -0.70, 0.70), (3.40, 0.02, 0.08), "cyan_glow", 0.005)
export("life_police_console")

# 28. Private Bank Bulletproof Glass Marble Counter + ATM (3.8m x 1.15m x 2.20m)
reset()
box((0, 0, 0.52), (3.72, 0.98, 1.04), "marble_white", 0.02)
box((0, -0.50, 0.52), (3.50, 0.02, 0.10), "gold_bright", 0.005)
box((0, -0.35, 1.58), (3.64, 0.04, 1.08), "glass_clear", 0.008)
box((0, -0.35, 2.12), (3.72, 0.14, 0.12), "navy", 0.012)
for bx in (-1.15, 0.0, 1.15):
    box((bx, -0.36, 2.12), (0.48, 0.02, 0.08), "amber_glow", 0.004)
    box((bx, 0.12, 1.24), (0.42, 0.05, 0.28), "dark", 0.01)
export("life_bank_counter")

# 29. 5-Star Hotel Marble Concierge Desk + Gold Feature Wall (4.4m x 1.25m x 2.38m)
reset()
box((0, 0.48, 1.18), (4.32, 0.12, 2.36), "walnut", 0.02)
for i in range(9):
    bx = -1.80 + i * 0.45
    box((bx, 0.41, 1.24), (0.06, 0.03, 2.05), "gold_bright", 0.006)
box((0, -0.22, 0.54), (4.10, 0.92, 1.08), "marble_white", 0.025)
box((0, -0.69, 0.12), (3.96, 0.02, 0.06), "warm_glow", 0.006)
box((0, -0.22, 1.10), (4.18, 1.02, 0.06), "gold_bright", 0.012)
export("life_hotel_desk")

# 30. Fire Station Turnout Gear Locker Bank (3.2m x 0.72m x 2.25m)
reset()
box((0, 0.08, 1.12), (3.16, 0.64, 2.24), "plastic_red", 0.02)
for lx in (-1.16, -0.39, 0.39, 1.16):
    box((lx, 0.0, 0.96), (0.64, 0.46, 1.12), "orange", 0.025)
    box((lx, -0.24, 0.96), (0.62, 0.02, 0.12), "safety_yellow", 0.005)
    oval((lx, 0.0, 1.88), (0.16, 0.18, 0.14), "safety_yellow")
export("life_fire_locker")

# 31. Supermarket Chrome Wire Shopping Cart Corral (1.25m x 0.95m x 1.02m)
reset()
for dy in (-0.22, 0.22):
    # Tubular chassis & 4 swivel casters
    for wx, wy in [(-0.34, -0.22), (0.36, -0.22), (-0.34, 0.22), (0.36, 0.22)]:
        oval((wx, dy + wy * 0.85, 0.06), (0.055, 0.028, 0.055), "charcoal")
        rod((wx, dy + wy * 0.85, 0.06), (wx, dy + wy * 0.85, 0.16), 0.012, "chrome")
    box((0.0, dy, 0.17), (0.76, 0.42, 0.03), "chrome", 0.006)
    # Upright rear posts & red ergonomic push handle
    for side in (-0.20, 0.20):
        rod((-0.36, dy + side, 0.17), (-0.42, dy + side, 0.98), 0.015, "chrome")
        rod((0.34, dy + side, 0.17), (0.38, dy + side, 0.56), 0.014, "chrome")
    rod((-0.42, dy - 0.22, 0.98), (-0.42, dy + 0.22, 0.98), 0.020, "plastic_red")
    # Wire basket rails (top rim, mid rim, bottom grid)
    for bz in (0.54, 0.72, 0.90):
        rod((-0.38, dy - 0.21, bz), (0.40, dy - 0.19, bz), 0.008, "chrome")
        rod((-0.38, dy + 0.21, bz), (0.40, dy + 0.19, bz), 0.008, "chrome")
        rod((0.40, dy - 0.19, bz), (0.40, dy + 0.19, bz), 0.008, "chrome")
        rod((-0.38, dy - 0.21, bz), (-0.38, dy + 0.21, bz), 0.008, "chrome")
    box((0.01, dy, 0.52), (0.76, 0.40, 0.02), "chrome", 0.004)
    # Red child seat flap & grocery goods preview inside front cart
    box((-0.24, dy, 0.74), (0.20, 0.36, 0.025), "plastic_red", 0.006)
export("life_shopping_cart")

# 32. Double-Sided Supermarket Snack & Daily-Goods Gondola Aisle (2.6m x 0.95m x 1.78m)
reset()
box((0, 0, 0.08), (2.56, 0.92, 0.16), "charcoal", 0.015)
box((0, 0, 0.90), (2.52, 0.06, 1.56), "corian", 0.008)
# 4 double-sided shelves with yellow price strips & colorful packaged products
pkg_cols = ["plastic_red", "park_blue", "safety_yellow", "orange", "leaf_green", "corian", "navy"]
for si, sz in enumerate([0.22, 0.60, 0.98, 1.36]):
    box((0, 0, sz), (2.54, 0.88, 0.035), "aluminum", 0.006)
    box((0, -0.445, sz), (2.52, 0.012, 0.032), "safety_yellow", 0.003)
    box((0, 0.445, sz), (2.52, 0.012, 0.032), "safety_yellow", 0.003)
    for side in (-0.24, 0.24):
        for pi in range(10):
            px = -1.08 + pi * 0.24
            ph = 0.20 + ((si * 3 + pi * 5) % 3) * 0.04
            col = pkg_cols[(si * 4 + pi + (0 if side < 0 else 2)) % len(pkg_cols)]
            box((px, side, sz + 0.02 + ph / 2), (0.16, 0.22, ph), col, 0.01)
# Overhead illuminated aisle category header
box((0, 0, 1.72), (2.56, 0.18, 0.14), "navy", 0.012)
box((0, -0.095, 1.72), (2.20, 0.012, 0.08), "warm_glow", 0.004)
box((0, 0.095, 1.72), (2.20, 0.012, 0.08), "warm_glow", 0.004)
export("life_grocery_gondola")

print("ALL 32 BATCH 1-3 EVERYDAY LIFE & SUPERMARKET PROPS BAKED SUCCESSFULLY!")
