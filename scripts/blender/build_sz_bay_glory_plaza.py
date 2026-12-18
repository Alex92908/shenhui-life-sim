"""Build the promenade canopy, walkable limestone terrace, and planting beds."""
import math
import random
from pathlib import Path
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_gba_all_remaining_189_pbr import (
    P_LIMESTONE, P_METAL, apply_world_box_uv, box, cyl, export_glb, pack_mat, smooth_curved_shell, solid_mat,
)

WIDTH, DEPTH = 68.0, 51.7363
RAMP_RUN, RIM_HEIGHT, DECK_HEIGHT = 5.0, 0.035, 0.55

bpy.ops.wm.read_factory_settings(use_empty=True)
stone = pack_mat('ParkDeck', P_LIMESTONE, 0.84, 0.0, 0.78)
planter = pack_mat('ParkPlanters', P_LIMESTONE, 0.88, 0.0, 0.55)
canopy = pack_mat('ParkCanopy', P_METAL, 0.34, 0.48, 0.75)

# Continuous paving from every edge. Shared vertices keep the deck and its
# perimeter ramps on the same surface without a seam or a vertical curb.
def rectangle(inset, height):
    x, y = WIDTH / 2 - inset, DEPTH / 2 - inset
    return [(-x, -y, height), (x, -y, height), (x, y, height), (-x, y, height)]


vertices = rectangle(0, RIM_HEIGHT) + rectangle(RAMP_RUN, DECK_HEIGHT)
faces = [(4, 5, 6, 7)] + [(i, (i + 1) % 4, (i + 1) % 4 + 4, i + 4) for i in range(4)]
mesh = bpy.data.meshes.new('Walkable terrace')
mesh.from_pydata(vertices, [], faces)
mesh.update()
deck = bpy.data.objects.new('ParkDeck', mesh)
deck.data.materials.append(stone)
deck['walkableLandmarkFloor'] = True
bpy.context.collection.objects.link(deck)

# Preserve the existing wave silhouette and its supporting columns.
def arch(t):
    return (t * WIDTH * 0.36, 8.0 + 4.5 * math.cos(t * math.pi * 0.5), DEPTH * 0.18)


smooth_curved_shell(arch, 0.0, 22, 1.2, canopy)
for x in (-WIDTH * 0.28, WIDTH * 0.28):
    cyl((x, 0, 4.5), 0.55, 8.0, canopy, 12)

# Build planting beds with individually curved waxy leaves, joined into one
# mesh. Variation in branch direction, blade length and leaf color breaks up
# the silhouettes along the public promenade.
leaf_materials = [
    solid_mat(f'ParkMyrtle_{i}', rgb, 0.52, 0.0)
    for i, rgb in enumerate(((0.048, 0.138, 0.044), (0.08, 0.20, 0.055), (0.14, 0.27, 0.072)))
]
for material in leaf_materials:
    material.use_backface_culling = False

rng = random.Random(4882)
leaf_vertices, leaf_faces, leaf_slots = [], [], []
up = Vector((0, 0, 1))
for i, (cx, cy) in enumerate(((-21.0, -13.0), (21.0, 13.0))):
    bed = box((cx, cy, DECK_HEIGHT + 0.16), (7.7, 2.4, 0.32), planter)
    bed.name = f'ParkPlanter_{i + 1}'
    bed['blocksLandmarkPedestrians'] = True
    bed['preserveFacade'] = True
    apply_world_box_uv(bed, tile_m=4.0)
    for shrub in range(6):
        base = Vector((cx + (shrub - 2.5) * 1.14, cy + rng.uniform(-0.14, 0.14), DECK_HEIGHT + 0.31))
        size = rng.uniform(0.82, 1.14)
        for shoot in range(37):
            angle = shoot * 2.399963 + rng.uniform(-0.4, 0.4)
            spread = rng.uniform(0.30, 0.72)
            azimuth = Vector((math.cos(angle), math.sin(angle), 0))
            tip = base + size * (azimuth * spread + up * rng.uniform(0.48, 1.00))
            for pair in range(3):
                joint = base.lerp(tip, 0.52 + pair * 0.21)
                for side in (-1, 1):
                    az = angle + side * rng.uniform(0.6, 1.6) + pair * 0.55
                    along = Vector((math.cos(az), math.sin(az), rng.uniform(-0.5, 0.8))).normalized()
                    across = along.cross(up).normalized()
                    length = size * rng.uniform(0.14, 0.27)
                    width = length * rng.uniform(0.19, 0.28)
                    mid = joint + along * (length * 0.47)
                    index = len(leaf_vertices)
                    leaf_vertices.extend((joint, mid + across * width, joint + along * length,
                                          mid - across * width, mid + up * (length * 0.085)))
                    leaf_faces.extend(tuple(index + j for j in (i, (i + 1) % 4, 4)) for i in range(4))
                    leaf_slots.extend([rng.choices((0, 1, 2), (4, 5, 2))[0]] * 4)
leaf_mesh = bpy.data.meshes.new('Curved myrtle leaves')
leaf_mesh.from_pydata(leaf_vertices, [], leaf_faces)
leaf_mesh.update()
leaves = bpy.data.objects.new('ParkShrubLeaves', leaf_mesh)
bpy.context.collection.objects.link(leaves)
for material in leaf_materials:
    leaf_mesh.materials.append(material)
for face, slot in zip(leaf_mesh.polygons, leaf_slots):
    face.material_index = slot
    face.use_smooth = True
leaves['preserveFacade'] = True
leaves['noLandmarkCollision'] = True
export_glb('sz-bay-glory-plaza.glb', [(stone, 8.0), (canopy, 8.0)])
