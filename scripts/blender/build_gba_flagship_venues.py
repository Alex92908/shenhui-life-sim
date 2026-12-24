"""Flagship Blender Draco GLB hero assets for Grand Villa, Starbucks Reserve Cafe,
Peace Hotel Art Deco Restaurant, Grand Whisky/Jazz Bar & Tech HQ Office.

Run from the repository root in Blender:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_gba_flagship_venues.py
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


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kit["setup"]()
    M = kit["setup"].__globals__["M"]
    M["copper"] = kit["material"]("Burnished copper", (0.76, 0.38, 0.20), 0.24, 0.88)
    M["sbux_green"] = kit["material"]("Reserve deep green", (0.04, 0.26, 0.16), 0.48)
    M["felt_green"] = kit["material"]("Tournament emerald felt", (0.05, 0.34, 0.20), 0.85)
    M["warm_glow"] = kit["material"]("Warm alabaster glow", (1.0, 0.86, 0.62), 0.28, emission=1.8)
    M["amber_onyx"] = kit["material"]("Backlit amber onyx", (0.92, 0.56, 0.18), 0.30, emission=1.15)
    M["screen_4k"] = kit["material"]("4K display glass", (0.08, 0.18, 0.30), 0.14, emission=0.85)
    M["chrome"] = kit["material"]("Polished chrome", (0.86, 0.88, 0.90), 0.14, 0.95)
    M["glass_clear"] = kit["material"]("Clear display glass", (0.82, 0.92, 0.96), 0.08, 0.05)


def move_objects(before, offset):
    bpy.context.view_layer.update()
    t = Matrix.Translation(Vector(offset))
    for obj in set(bpy.context.scene.objects) - before:
        obj.matrix_world = t @ obj.matrix_world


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


# 1. Starbucks Reserve Flagship Coffee Bar (4.8m x 1.35m x 1.25m)
reset()
box((0, 0, 0.48), (4.65, 1.05, 0.96), "walnut", 0.03)
box((0, -0.53, 0.12), (4.55, 0.04, 0.06), "warm_glow", 0.01)
box((0, 0, 0.99), (4.80, 1.24, 0.08), "stone", 0.02)
# Fluted vertical walnut slats along front apron
for i in range(36):
    x = -2.22 + i * 4.44 / 35
    box((x, -0.535, 0.54), (0.045, 0.03, 0.78), "oak", 0.008)
# Reserve deep-green & brass medallion plaque centered on front
box((0, -0.56, 0.56), (0.68, 0.025, 0.34), "sbux_green", 0.01)
oval((0, -0.58, 0.56), (0.12, 0.015, 0.12), "brass")
# Dual commercial chrome espresso machines
for ex in (-1.35, -0.15):
    box((ex, 0.10, 1.25), (0.76, 0.48, 0.44), "chrome", 0.025)
    box((ex, -0.15, 1.18), (0.66, 0.08, 0.12), "dark", 0.01)
    for gx in (-0.22, 0.0, 0.22):
        rod((ex + gx, -0.16, 1.16), (ex + gx, -0.16, 1.07), 0.032, "chrome")
# Copper pour-over siphon bar on center-right
box((0.92, 0.05, 1.06), (0.85, 0.32, 0.05), "copper", 0.01)
for sx in (0.62, 0.92, 1.22):
    rod((sx, 0.05, 1.08), (sx, 0.05, 1.38), 0.012, "brass")
    oval((sx, 0.05, 1.20), (0.055, 0.055, 0.07), "glass_clear")
    oval((sx, 0.05, 1.34), (0.048, 0.048, 0.06), "copper")
# Illuminated glass pastry showcase on far right
box((1.85, -0.02, 1.24), (0.95, 0.58, 0.44), "glass_clear", 0.015)
box((1.85, -0.02, 1.05), (0.88, 0.50, 0.04), "warm_glow", 0.008)
for px in (1.56, 1.85, 2.14):
    oval((px, -0.02, 1.14), (0.09, 0.07, 0.05), "oak")
    oval((px, 0.08, 1.31), (0.08, 0.08, 0.055), "wine")
export("flagship_starbucks_bar")


# 2. Starbucks Reserve Copper Coffee Roaster Centerpiece (1.8m x 1.8m x 2.35m)
reset()
box((0, 0, 0.06), (1.72, 1.72, 0.12), "dark", 0.02)
box((0, 0, 0.13), (1.66, 1.66, 0.025), "brass", 0.006)
# Main matte-black & copper drum housing
box((0, 0.18, 0.66), (0.92, 1.05, 0.98), "dark", 0.04)
rod((0, -0.34, 0.78), (0, 0.68, 0.78), 0.38, "copper")
rod((0, -0.38, 0.78), (0, -0.32, 0.78), 0.34, "brass")
# Front circular cooling tray with roasted beans
rod((0, -0.58, 0.42), (0, -0.58, 0.62), 0.46, "copper")
rod((0, -0.58, 0.60), (0, -0.58, 0.63), 0.42, "walnut")
# Tall copper bean hopper & exhaust flue rising to ceiling
before = set(bpy.context.scene.objects)
turned([(0.01, 0), (0.11, 0.0), (0.28, 0.34), (0.26, 0.38)], "copper", 24)
move_objects(before, (0, -0.15, 1.15))
rod((0, 0.38, 1.12), (0, 0.38, 2.35), 0.14, "copper")
rod((0, 0.38, 1.65), (0, 0.38, 1.72), 0.165, "brass")
# Burlap coffee bean sacks beside roaster
for sx, sy in ((-0.62, -0.45), (0.62, -0.42)):
    oval((sx, sy, 0.32), (0.22, 0.24, 0.28), "fabric")
export("flagship_coffee_roaster")


# 3. Shanghai Peace Hotel 3-Tier Art Deco Sunburst Chandelier (2.6m x 2.6m x 1.05m)
reset()
# Ceiling canopy & central brass downrod
rod((0, 0, 0.98), (0, 0, 1.05), 0.28, "brass")
rod((0, 0, 0.18), (0, 0, 0.99), 0.045, "brass")
# 3 tiered glowing alabaster & fluted brass rings
for r_out, z_mid, h_ring, n_fins in ((1.22, 0.66, 0.22, 32), (0.86, 0.44, 0.20, 24), (0.48, 0.24, 0.18, 16)):
    for i in range(n_fins):
        a = math.tau * i / n_fins
        x = r_out * math.cos(a)
        y = r_out * math.sin(a)
        rod((x, y, z_mid - h_ring * 0.5), (x, y, z_mid + h_ring * 0.5), 0.032, "warm_glow")
        if i % 2 == 0:
            x2 = (r_out + 0.05) * math.cos(a)
            y2 = (r_out + 0.05) * math.sin(a)
            rod((x2, y2, z_mid - h_ring * 0.56), (x2, y2, z_mid + h_ring * 0.56), 0.014, "brass")
    # Horizontal brass collector ring
    for i in range(n_fins):
        a1 = math.tau * i / n_fins
        a2 = math.tau * (i + 1) / n_fins
        rod((r_out * math.cos(a1), r_out * math.sin(a1), z_mid),
            (r_out * math.cos(a2), r_out * math.sin(a2), z_mid), 0.018, "brass")
oval((0, 0, 0.12), (0.20, 0.20, 0.14), "warm_glow")
export("flagship_peace_chandelier")


# 4. Peace Hotel / Grand Bar Live Jazz Stage (4.2m x 2.6m x 2.15m)
reset()
# Stepped walnut & brass stage riser
box((0, 0, 0.16), (4.20, 2.55, 0.32), "walnut", 0.03)
box((0, -1.29, 0.08), (4.22, 0.04, 0.06), "warm_glow", 0.01)
box((0, -1.29, 0.30), (4.22, 0.03, 0.04), "brass", 0.008)
# Art Deco sunburst brass backdrop arch along rear of stage
box((0, 1.16, 1.18), (3.85, 0.12, 1.78), "wine", 0.025)
for i in range(13):
    x = -1.72 + i * 3.44 / 12
    rod((x, 1.09, 0.34), (x, 1.09, 2.02), 0.018, "brass")
box((0, 1.08, 2.04), (3.92, 0.16, 0.08), "brass", 0.012)
# Vintage brass standing vocal microphone (center-front)
rod((0, -0.78, 0.32), (0, -0.78, 0.36), 0.16, "dark")
rod((0, -0.78, 0.36), (0, -0.78, 1.56), 0.014, "brass")
oval((0, -0.78, 1.62), (0.045, 0.055, 0.065), "chrome")
# Jazz Drum Kit (stage right)
rod((1.15, 0.15, 0.62), (1.15, -0.25, 0.62), 0.28, "wine")
rod((1.15, -0.26, 0.62), (1.15, -0.24, 0.62), 0.27, "paper")
rod((0.72, -0.05, 0.32), (0.72, -0.05, 0.88), 0.012, "chrome")
rod((0.72, -0.05, 0.88), (0.72, -0.05, 0.96), 0.17, "chrome")
rod((1.58, -0.10, 0.32), (1.58, -0.10, 1.38), 0.012, "chrome")
rod((1.58, -0.10, 1.38), (1.58, -0.10, 1.40), 0.24, "brass")
# Upright Double Bass on stand (stage left)
oval((-1.22, 0.05, 0.88), (0.26, 0.14, 0.42), "oak")
oval((-1.22, 0.05, 1.25), (0.20, 0.13, 0.26), "oak")
rod((-1.22, 0.05, 0.32), (-1.22, 0.05, 1.88), 0.025, "dark")
export("flagship_jazz_stage")


# 5. Grand Flagship 360-degree Illuminated Onyx & Brass Island Bar (5.2m x 2.4m x 2.45m)
reset()
# Main island counter apron with backlit amber onyx front/rear panels
box((0, 0, 0.52), (5.05, 2.15, 1.04), "walnut", 0.04)
box((0, -1.09, 0.52), (4.65, 0.04, 0.72), "amber_onyx", 0.015)
box((0, 1.09, 0.52), (4.65, 0.04, 0.72), "amber_onyx", 0.015)
box((0, 0, 1.08), (5.20, 2.38, 0.09), "stone", 0.025)
# Brass footrail wrapping front & back
rod((-2.45, -1.24, 0.18), (2.45, -1.24, 0.18), 0.022, "brass")
rod((-2.45, 1.24, 0.18), (2.45, 1.24, 0.18), 0.022, "brass")
# Central 3-tier backlit whisky & liquor bottle display tower
for tier, (tw, td, tz) in enumerate(((3.4, 0.78, 1.24), (2.9, 0.54, 1.48), (2.3, 0.34, 1.72))):
    box((0, 0, tz), (tw, td, 0.22), "walnut", 0.015)
    box((0, 0, tz + 0.115), (tw - 0.08, td - 0.08, 0.02), "warm_glow", 0.005)
    count = 14 - tier * 3
    for i in range(count):
        bx = -(tw * 0.42) + i * (tw * 0.84) / max(1, count - 1)
        by = (0.16 if i % 2 == 0 else -0.16) * (1.0 - tier * 0.28)
        before = set(bpy.context.scene.objects)
        turned([(0.001, 0), (0.044, 0), (0.044, 0.16), (0.020, 0.22), (0.018, 0.28)],
               ("amber_onyx", "teal", "wine")[i % 3], 18)
        move_objects(before, (bx, by, tz + 0.12))
# Overhead brass glass-hanger gantry supported by 4 fluted brass columns
for cx in (-1.85, 1.85):
    for cy in (-0.55, 0.55):
        rod((cx, cy, 1.12), (cx, cy, 2.42), 0.036, "brass")
box((0, 0, 2.42), (4.15, 1.38, 0.12), "walnut", 0.02)
box((0, 0, 2.34), (3.95, 1.22, 0.04), "warm_glow", 0.01)
export("flagship_grand_bar_island")


# 6. Tech HQ Executive Flagship Boardroom Table (5.4m x 1.95m x 0.78m)
reset()
# Sculptural twin obsidian & brass architectural pedestals
for px in (-1.65, 1.65):
    box((px, 0, 0.36), (0.72, 1.10, 0.72), "dark", 0.04)
    box((px, 0, 0.04), (0.95, 1.32, 0.08), "brass", 0.015)
# Grand chamfered walnut tabletop with recessed obsidian power spine
box((0, 0, 0.745), (5.40, 1.95, 0.075), "walnut", 0.028)
box((0, 0, 0.786), (3.85, 0.34, 0.012), "dark", 0.005)
for hx in (-1.35, 0.0, 1.35):
    box((hx, 0, 0.793), (0.34, 0.18, 0.008), "brass", 0.003)
    # Sleek conference speakerphone / tablet pods
    box((hx + 0.55, 0, 0.798), (0.24, 0.16, 0.014), "screen_4k", 0.004)
export("flagship_exec_boardroom_table")


# 7. Billionaire Villa Tournament Billiards / Pool Table (2.65m x 1.48m x 0.84m)
reset()
# 4 carved walnut legs with brass leveler feet
for lx in (-1.02, 1.02):
    for ly in (-0.52, 0.52):
        rod((lx, ly, 0.04), (lx, ly, 0.68), 0.075, "walnut", 0.095)
        rod((lx, ly, 0.0), (lx, ly, 0.06), 0.082, "brass")
# Apron cabinet & emerald slate playfield
box((0, 0, 0.70), (2.52, 1.36, 0.20), "walnut", 0.03)
box((0, 0, 0.81), (2.36, 1.20, 0.03), "felt_green", 0.005)
# Raised walnut cushion rails + brass corner pocket trim
for sy in (-0.67, 0.67):
    box((0, sy, 0.835), (2.58, 0.12, 0.065), "walnut", 0.018)
for sx in (-1.26, 1.26):
    box((sx, 0, 0.835), (0.12, 1.44, 0.065), "walnut", 0.018)
for px in (-1.22, 0.0, 1.22):
    for py in (-0.63, 0.63):
        oval((px, py, 0.85), (0.068, 0.068, 0.025), "dark")
# Cue ball + racked colorful pool balls + resting cue stick
oval((-0.65, 0.0, 0.855), (0.030, 0.030, 0.030), "white")
colors = ("wine", "teal", "brass", "amber_onyx", "dark", "sbux_green")
bi = 0
for row in range(4):
    for col in range(row + 1):
        bx = 0.52 + row * 0.056
        by = (col - row * 0.5) * 0.062
        oval((bx, by, 0.855), (0.029, 0.029, 0.029), colors[bi % len(colors)])
        bi += 1
rod((-1.05, 0.54, 0.875), (0.35, 0.66, 0.875), 0.011, "oak")
export("flagship_villa_bar_billiards")


# 8. Billionaire Villa / CEO 120" Private Cinema & Hi-Fi Wall (3.6m x 0.55m x 2.45m)
reset()
# Full walnut acoustic slat backdrop wall
box((0, 0.22, 1.22), (3.60, 0.08, 2.44), "walnut", 0.015)
for i in range(28):
    x = -1.72 + i * 3.44 / 27
    box((x, 0.16, 1.22), (0.04, 0.04, 2.38), "oak", 0.006)
# Recessed 120" Micro-LED Cinema Screen with warm halo backlight
box((0, 0.14, 1.48), (2.56, 0.05, 1.42), "warm_glow", 0.01)
box((0, 0.10, 1.48), (2.48, 0.05, 1.36), "dark", 0.015)
box((0, 0.07, 1.48), (2.38, 0.02, 1.26), "screen_4k", 0.005)
# Floating marble & walnut media credenza below
box((0, -0.02, 0.36), (2.75, 0.44, 0.42), "walnut", 0.025)
box((0, -0.02, 0.585), (2.80, 0.46, 0.04), "stone", 0.012)
# Twin audiophile floorstanding Hi-Fi tower speakers with brass cones
for sx in (-1.58, 1.58):
    box((sx, -0.02, 0.62), (0.34, 0.42, 1.22), "dark", 0.025)
    for wz in (0.42, 0.72, 0.98):
        oval((sx, -0.23, wz), (0.09, 0.025, 0.09), "brass")
export("flagship_villa_cinema_wall")

print("ALL 8 FLAGSHIP VENUE HERO GLBS EXPORTED SUCCESSFULLY!")
