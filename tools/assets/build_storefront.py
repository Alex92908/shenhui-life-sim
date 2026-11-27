"""Bake street-level entrances. Run with Blender --background --python."""

import math
from pathlib import Path

import bpy

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "client/public/models/world/streetscape"

# Blender Y is the opposite of the model's +Z street-facing axis after export.
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)


def linear(channel):
    return channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4


def block(name, x, y, outside, width, height, depth, color, bevel=0.014, tilt=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, -outside, y))
    obj = bpy.context.object
    obj.name = name
    obj.scale = (width, depth, height)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.rotation_euler.x = tilt
    if bevel:
        modifier = obj.modifiers.new("Edge bevel", "BEVEL")
        modifier.width = min(bevel, min(width, height, depth) * 0.24)
        modifier.segments = 1
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    srgb = [int(color[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    tint = (*map(linear, srgb), 1.0)
    attribute = obj.data.color_attributes.new(name="Tint", type="FLOAT_COLOR", domain="CORNER")
    attribute.data.foreach_set("color", tint * len(attribute.data))


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)


def export(name, filename):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = name
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    path = OUT_DIR / filename
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_vertex_color="ACTIVE")
    mesh = obj.data
    print(f"STOREFRONT {filename} triangles={len(mesh.polygons)} bytes={path.stat().st_size}")
    clear_scene()


def masonry():
    # Stone slabs and glazing sit flush against the surveyed front wall.
    for side in [-1, 1]:
        for row in range(6):
            colors = ["a09a8b", "b1a995", "b8af9a"]
            block("Stone jamb", side * 1.28, 0.255 + row * 0.505, 0.034, 0.30, 0.497, 0.22, colors[row % 3])
        block("Bronze door leaf", side * 0.536, 1.49, -0.10, 1.05, 2.94, 0.075, "343d39")
        block("Glazing", side * 0.535, 1.57, -0.052, 0.89, 2.56, 0.030, "3b6774")
        block("Spandrel", side * 0.535, 0.37, -0.030, 0.89, 0.43, 0.018, "314b50")
        block("Door safety stripe", side * 0.535, 1.35, -0.032, 0.89, 0.085, 0.016, "e2d6b8", 0)
        block("Pull handle", side * 0.16, 1.09, 0.015, 0.034, 0.30, 0.083, "b2a78f")
        for y in [0.97, 1.21]:
            block("Handle mount", side * 0.16, y, -0.016, 0.032, 0.030, 0.094, "9b907a")
        block("Stainless kick plate", side * 0.535, 0.13, -0.046, 0.96, 0.16, 0.028, "89928d")
        block("Canopy bracket", side * 1.17, 3.03, 0.44, 0.047, 0.12, 0.89, "48514b", tilt=math.radians(-6))
    block("Header", 0, 3.08, 0.07, 2.91, 0.23, 0.33, "5c5c4f")
    block("Canopy", 0, 3.22, 0.55, 3.22, 0.17, 1.32, "335450", 0.035)
    block("Canopy fascia", 0, 3.20, 1.215, 3.16, 0.13, 0.04, "647f75")
    block("Drip edge", 0, 3.135, 1.237, 3.10, 0.022, 0.055, "293e39")
    for x in [-0.95, 0, 0.95]:
        block("Canopy light", x, 3.125, 0.63, 0.31, 0.026, 0.12, "e8c98f")
    block("Granite threshold", 0, 0.025, 0.22, 2.78, 0.05, 0.65, "7e796c")
    for i in range(5):
        block("Threshold drainage slot", 0, 0.052, 0.36 + i * 0.023, 2.58, 0.005, 0.009, "40413b", 0)


def awning():
    # Timber shopfront with a canvas awning. Same door width as the masonry pilot.
    for side in [-1, 1]:
        block("Timber jamb", side * 1.22, 1.55, 0.02, 0.22, 3.05, 0.28, "8a5a3a")
        block("Shop door", side * 0.52, 1.42, -0.08, 0.92, 2.78, 0.06, "f4efe4")
        block("Shop glass", side * 0.52, 1.62, -0.04, 0.72, 1.85, 0.02, "6f8f98")
        block("Shop rail", side * 0.52, 0.55, -0.03, 0.72, 0.42, 0.018, "c4553a")
        block("Shop handle", side * 0.18, 1.05, 0.02, 0.03, 0.42, 0.06, "d7d2c8")
    block("Awning", 0, 3.05, 0.72, 3.15, 0.08, 1.55, "c4553a", 0.02, tilt=math.radians(-8))
    block("Awning stripe", 0, 3.02, 0.78, 3.05, 0.025, 1.35, "f3efe6", 0, tilt=math.radians(-8))
    block("Awning valance", 0, 2.78, 1.42, 3.12, 0.16, 0.04, "8d3328")
    for x in [-1.05, 0, 1.05]:
        block("Awning arm", x, 2.72, 0.55, 0.04, 0.04, 1.15, "5c4034", tilt=math.radians(-8))
    block("Timber sill", 0, 0.06, 0.16, 2.7, 0.08, 0.42, "6e4b34")
    block("Shop sign band", 0, 3.28, 0.08, 2.9, 0.22, 0.12, "f4efe4")


def lobby():
    # Glass office lobby: metal mullions and a thin transom, without a shop awning.
    for side in [-1, 1]:
        block("Lobby mullion", side * 1.35, 1.7, 0.01, 0.08, 3.35, 0.16, "8e979c")
        block("Lobby stile", side * 0.08, 1.55, -0.02, 0.06, 3.05, 0.08, "c5ccd0")
    for x in [-0.9, 0.9]:
        block("Lobby glass", x, 1.7, -0.03, 0.78, 2.85, 0.02, "7ea3b0")
        block("Lobby rail", x, 0.95, -0.015, 0.78, 0.04, 0.025, "d5dde0", 0)
    block("Lobby head", 0, 3.22, 0.02, 2.85, 0.16, 0.18, "5e6a70")
    block("Transom glass", 0, 3.42, -0.01, 2.55, 0.22, 0.02, "b7d0d8")
    block("Lobby plinth", 0, 0.08, 0.12, 2.9, 0.16, 0.36, "6d7370")
    block("Lobby threshold", 0, 0.02, 0.28, 2.4, 0.04, 0.55, "b7b1a6")
    for x in [-1.2, 1.2]:
        block("Lobby downlight", x, 3.12, 0.22, 0.18, 0.03, 0.1, "f0e2c0", 0)


def lingnan_qilou():
    # Cantonese Qilou (骑楼) arcade entrance: carved stone piers, traditional cornice & wooden lattice transom.
    for side in [-1, 1]:
        block("Qilou column plinth", side * 1.30, 0.25, 0.08, 0.36, 0.50, 0.34, "8f8779")
        block("Qilou column shaft", side * 1.30, 1.72, 0.08, 0.28, 2.44, 0.28, "dfd6c3")
        block("Qilou capital", side * 1.30, 3.02, 0.10, 0.36, 0.18, 0.34, "bfb49f")
        block("Teak door frame", side * 0.52, 1.38, -0.06, 0.94, 2.72, 0.065, "633d28")
        block("Pane glass", side * 0.52, 1.56, -0.03, 0.74, 1.82, 0.02, "5a7d84")
        block("Carved waist rail", side * 0.52, 0.52, -0.02, 0.76, 0.36, 0.025, "7a4b31")
        block("Brass pull", side * 0.16, 1.05, 0.025, 0.032, 0.28, 0.06, "d1ad58")
    # Manchurian window (满洲窗) colorful transom lattice
    block("Transom frame", 0, 2.94, -0.02, 2.18, 0.34, 0.05, "593622")
    for idx, col in enumerate(["b83b2b", "2d6e5e", "d9a441", "2d6e5e", "b83b2b"]):
        block("Manchurian glass", -0.80 + idx * 0.40, 2.94, -0.01, 0.34, 0.24, 0.02, col, 0)
    block("Arcade beam", 0, 3.18, 0.36, 3.08, 0.24, 0.72, "d6cbb5")
    block("Qilou cornice", 0, 3.36, 0.48, 3.24, 0.12, 0.88, "9c8f7a", 0.025)
    block("Plaque board", 0, 3.22, 0.74, 1.95, 0.32, 0.06, "241c18")
    block("Plaque trim", 0, 3.22, 0.77, 1.85, 0.24, 0.02, "cfa455", 0)
    block("Stone threshold", 0, 0.03, 0.22, 2.86, 0.06, 0.58, "878176")


def hk_neon_shop():
    # Hong Kong / Macau street shopfront: tiled pilasters, stainless shutter box, projecting neon sign box.
    for side in [-1, 1]:
        for row in range(8):
            tile_col = "275c54" if row % 2 == 0 else "317067"
            block("Mosaic pilaster", side * 1.26, 0.20 + row * 0.38, 0.03, 0.26, 0.36, 0.22, tile_col, 0.008)
        block("Aluminum door leaf", side * 0.52, 1.44, -0.07, 0.94, 2.82, 0.055, "c5ccd0")
        block("Shop glazing", side * 0.52, 1.54, -0.035, 0.78, 2.34, 0.02, "4a6e78")
        block("Push bar", side * 0.52, 1.02, 0.015, 0.76, 0.045, 0.05, "d8dfe3", 0)
    block("Roller shutter box", 0, 3.04, 0.14, 2.76, 0.28, 0.32, "9aa3a8")
    block("Signboard cabinet", 0, 3.36, 0.22, 2.92, 0.42, 0.24, "1d242b")
    block("Signboard face", 0, 3.36, 0.35, 2.80, 0.34, 0.03, "f7e3b5", 0)
    block("Neon accent top", 0, 3.53, 0.37, 2.82, 0.035, 0.035, "e84a5f", 0)
    block("Neon accent bottom", 0, 3.19, 0.37, 2.82, 0.035, 0.035, "3fc1c9", 0)
    block("Terrazzo step", 0, 0.025, 0.20, 2.72, 0.05, 0.52, "9e9b93")


def residential_entry():
    # Pearl River Delta residential building entry: security gate, intercom pillar, warm canopy.
    for side in [-1, 1]:
        block("Tile jamb", side * 1.24, 1.52, 0.03, 0.28, 3.02, 0.24, "c9bba3")
        block("Steel gate leaf", side * 0.52, 1.44, -0.07, 0.94, 2.84, 0.06, "3c4245")
        block("Gate window", side * 0.52, 1.62, -0.035, 0.68, 2.12, 0.02, "627d87")
        for bar in range(3):
            block("Security grille", side * 0.52, 0.85 + bar * 0.55, -0.015, 0.70, 0.025, 0.025, "555d61", 0)
        block("Gate handle", side * 0.16, 1.06, 0.02, 0.03, 0.26, 0.06, "c4b9a5")
    # Access control intercom on right jamb
    block("Intercom panel", 1.24, 1.28, 0.16, 0.11, 0.22, 0.03, "262b2e", 0)
    block("Intercom screen", 1.24, 1.31, 0.18, 0.07, 0.08, 0.01, "7ad0e6", 0)
    block("Entry canopy", 0, 3.10, 0.52, 2.96, 0.14, 1.18, "8c7b65", 0.025)
    block("Canopy soffit light", 0, 3.02, 0.48, 0.52, 0.025, 0.18, "ffe6b3", 0)
    block("Entry step", 0, 0.03, 0.24, 2.76, 0.06, 0.62, "999286")


def civic_portal():
    # Public / institutional portal (schools, clinics, civic halls): colonnade piers & warm stone cornice.
    for side in [-1, 1]:
        block("Civic pier base", side * 1.32, 0.28, 0.08, 0.38, 0.56, 0.36, "949189")
        block("Civic pier", side * 1.32, 1.78, 0.06, 0.32, 2.48, 0.30, "d6d3cb")
        block("Civic door frame", side * 0.53, 1.46, -0.07, 0.96, 2.88, 0.07, "4c5861")
        block("Civic glass", side * 0.53, 1.56, -0.03, 0.78, 2.38, 0.025, "7da1b0")
        block("Horizontal push bar", side * 0.53, 1.04, 0.02, 0.76, 0.04, 0.05, "d7dce0", 0)
    block("Civic architrave", 0, 3.12, 0.14, 3.12, 0.24, 0.42, "c2beb4")
    block("Civic canopy", 0, 3.30, 0.46, 3.28, 0.14, 1.05, "78858f", 0.02)
    block("Red emblem bar", 0, 3.44, 0.20, 1.60, 0.14, 0.08, "9e2b25")
    block("Granite ramp", 0, 0.03, 0.28, 2.95, 0.06, 0.72, "8c8a84")


def arcade_convenience():
    # Modern 24h convenience / chain store entrance: bright fascia band, glass sliding doors.
    for side in [-1, 1]:
        block("Store frame", side * 1.25, 1.52, 0.02, 0.22, 3.04, 0.22, "e6e4de")
        block("Sliding glass door", side * 0.52, 1.44, -0.05, 0.96, 2.84, 0.04, "8ab4c4")
        block("Door safety band", side * 0.52, 1.25, -0.025, 0.94, 0.10, 0.015, "2b8a78", 0)
    block("Lightbox fascia", 0, 3.18, 0.24, 2.96, 0.44, 0.38, "f5f2eb")
    block("Fascia stripe top", 0, 3.34, 0.44, 2.94, 0.08, 0.02, "e06d3b", 0)
    block("Fascia stripe mid", 0, 3.24, 0.44, 2.94, 0.08, 0.02, "2b8a78", 0)
    block("Fascia stripe low", 0, 3.14, 0.44, 2.94, 0.08, 0.02, "e8b84b", 0)
    block("Welcome mat", 0, 0.02, 0.22, 2.40, 0.04, 0.52, "3b444b")


masonry()
export("Nanshan storefront", "nanshan-storefront.glb")
awning()
export("Nanshan awning", "nanshan-awning.glb")
lobby()
export("Nanshan lobby", "nanshan-lobby.glb")
lingnan_qilou()
export("GBA Lingnan Qilou", "gba-qilou.glb")
hk_neon_shop()
export("GBA HK Neon Shop", "gba-hk-shop.glb")
residential_entry()
export("GBA Residential Entry", "gba-residential.glb")
civic_portal()
export("GBA Civic Portal", "gba-civic.glb")
arcade_convenience()
export("GBA Convenience Store", "gba-convenience.glb")
