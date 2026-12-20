"""Make a smooth sleeveless safety vest in Spine2-relative metres."""
from math import cos, pi, sin
from pathlib import Path

import bpy

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "client/public/models/accessories/vest-hivis-tailored.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, color, roughness, metallic=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    return mat


fabric = material("VestFabric", (0.74, 0.91, 0.055), 0.79)
reflector = material("VestReflective", (0.66, 0.73, 0.76), 0.29, 0.58)
trim = material("VestTrim", (0.074, 0.087, 0.092), 0.73)

segments = 64
# Shared seam rings keep the reflective strips flush with the fabric. The
# final rings bend down under each arm and cut a V into the front neckline.
rings = [
    (-0.236, 0.186, 0.126), (-0.224, 0.187, 0.127),
    (-0.167, 0.192, 0.131), (-0.121, 0.195, 0.136),
    (-0.062, 0.198, 0.147), (-0.016, 0.200, 0.153),
    (0.035, 0.204, 0.151), (0.055, 0.202, 0.147),
    (0.073, 0.186, 0.118), (0.086, 0.177, 0.111),
]
vertices = []
faces = []
for ring, (height, width, depth) in enumerate(rings):
    t = max(0, (ring - 6) / 3)
    for step in range(segments):
        angle = 2 * pi * step / segments
        side, fore = cos(angle), sin(angle)
        strap = sin(2 * angle) ** 2
        neckline = 0.035 * (1 - abs(side)) ** 6 * max(0, -fore)
        top = (0.167 * strap - 0.038 * abs(side) ** 12 + neckline)
        fold = 1 + 0.012 * sin(9 * angle + 12 * height)
        # Blender -Y is the front (+Z after glTF export).
        vertices.append((side * width * fold, -fore * depth * fold, height + t * top))
for ring in range(len(rings) - 1):
    for i in range(segments):
        j = (i + 1) % segments
        faces.append((ring * segments + j, ring * segments + i,
                      (ring + 1) * segments + i, (ring + 1) * segments + j))

# The webbing crosses the shoulder from front to back and meets the panel
# at its upper edge. Its middle follows the slope of the shoulder.
for side in (-1, 1):
    base = len(vertices)
    for step in range(9):
        t = step / 8
        for width in (-0.026, 0.026):
            vertices.append((side * 0.127 + width, 0.099 * (2 * t - 1),
                             0.224 + 0.035 * sin(pi * t)))
    for i in range(8):
        first = base + i * 2
        faces.append((first, first + 1, first + 3, first + 2))

mesh = bpy.data.meshes.new("ContinuousVestPanels")
mesh.from_pydata(vertices, [], faces)
vest = bpy.data.objects.new("TailoredSafetyVest", mesh)
bpy.context.collection.objects.link(vest)
for mat in (fabric, reflector, trim):
    mesh.materials.append(mat)
for poly in mesh.polygons:
    ring, column = divmod(poly.index, segments)
    poly.use_smooth = True
    if poly.index >= (len(rings) - 1) * segments or ring in (2, 4):
        poly.material_index = 1
    elif ring in (0, len(rings) - 2) or column in (15, 16):
        poly.material_index = 2

solid = vest.modifiers.new("FabricThickness", "SOLIDIFY")
solid.thickness = 0.003
solid.offset = 0
bpy.ops.export_scene.gltf(filepath=str(OUT), export_format="GLB", export_apply=True,
                          export_draco_mesh_compression_enable=True)
