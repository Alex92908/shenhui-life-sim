"""Bake the game station canopy for Happy Valley's Bullet Coaster."""
from pathlib import Path

import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, color, metallic, roughness):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Roughness"].default_value = roughness
    return mat


def beam(name, x, y, z, width, height, depth, finish):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, -z, y))
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = (width, depth, height)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bevel = obj.modifiers.new("Rolled edges", "BEVEL")
    bevel.width = min(0.045, width / 6, height / 6, depth / 6)
    bevel.segments = 3
    obj.data.materials.append(finish)


steel = material("Red powder-coated steel", (0.49, 0.045, 0.025), 0.65, 0.31)
roof = material("Graphite standing seam", (0.065, 0.089, 0.115), 0.65, 0.28)
trim = material("Warm metallic station trim", (0.71, 0.35, 0.075), 0.55, 0.34)

beam("Roof", 0, 5.4, 23.5, 8.2, 0.32, 11, roof)
for x in [-3.55, 3.55]:
    for z in [19, 28]:
        beam("Steel column", x, 3.575, z, 0.25, 3.35, 0.25, steel)
        beam("Column base", x, 1.98, z, 0.47, 0.16, 0.47, trim)
    beam("Longitudinal girder", x, 5.13, 23.5, 0.26, 0.30, 10.7, steel)
for z in [18.2, 20.3, 22.4, 24.6, 26.7, 28.8]:
    beam("Cross girder", 0, 5.18, z, 8.0, 0.21, 0.18, steel)
for i in range(19):
    beam("Roof seam", (i - 9) * 0.43, 5.58, 23.5, 0.042, 0.057, 10.95, roof)
for z in [18.04, 28.96]:
    beam("Station fascia", 0, 5.33, z, 8.15, 0.27, 0.08, trim)

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.join()
bpy.ops.export_scene.gltf(
    filepath=str(Path(__file__).resolve().parents[2] / "client/public/models/world/landmarks/sz-bullet-coaster-station.glb"),
    export_format="GLB",
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=6,
)
