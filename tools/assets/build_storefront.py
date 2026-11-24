"""Bake a street-level entrance. Run with Blender --background --python."""

import math
from pathlib import Path

import bpy

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "client/public/models/world/streetscape/nanshan-storefront.glb"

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

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.join()
bpy.context.object.name = "Nanshan storefront"
bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
OUT.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(OUT), export_format="GLB", export_vertex_color="ACTIVE")
