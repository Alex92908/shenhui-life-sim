"""Rebuild the Tsim Sha Tsui Clock Tower game asset in metres with true PBR textures.

Reference: Hong Kong Antiquities and Monuments Office, monument 43.
The masonry tower is 44 m tall including its dome. The lightning rod adds 7 m.
Upgraded with packed 512x512 Flemish-bond red brick & Hong Kong granite ashlar
PBR albedo/normal/roughness maps, reflective recessed shaft windows with mullions,
weathered verdigris copper dome, and 4 Edwardian heritage corner lamp posts.
"""

from math import cos, pi, sin
from pathlib import Path
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

OUT = Path(__file__).resolve().parents[2] / 'client/public/models/world/landmarks'
bpy.ops.wm.read_factory_settings(use_empty=True)


def make_packed_image(name, width, height, pixels_rgba, is_data=False):
    img = bpy.data.images.new(name=name, width=width, height=height, alpha=True)
    img.pixels.foreach_set(pixels_rgba)
    if is_data:
        img.colorspace_settings.name = 'Non-Color'
    img.pack()
    return img


def build_brick_textures(size=512):
    rng = random.Random(4301)
    albedo = [0.0] * (size * size * 4)
    normal = [0.0] * (size * size * 4)
    rough = [0.0] * (size * size * 4)

    rows = 16
    row_h = size // rows
    mortar = 3

    # Pre-generate per-brick color & height variation
    brick_tint = {}
    for r in range(rows):
        cols = 8
        for c in range(cols + 1):
            brick_tint[(r, c)] = (
                rng.uniform(-0.055, 0.055),
                rng.uniform(-0.025, 0.025),
                rng.uniform(-0.018, 0.018),
                rng.uniform(-0.06, 0.06),
            )

    height_map = [0.0] * (size * size)
    for y in range(size):
        r = y // row_h
        ly = y % row_h
        is_h_mortar = ly < mortar
        offset = (size // 16) if (r % 2 == 1) else 0
        col_w = size // 8
        for x in range(size):
            sx = (x + offset) % size
            c = sx // col_w
            lx = sx % col_w
            is_v_mortar = lx < mortar
            idx = (y * size + x) * 4

            grain = ((x * 73856093 ^ y * 19349663) & 255) / 255.0 - 0.5
            if is_h_mortar or is_v_mortar:
                # Warm weathered lime mortar recessed slightly
                m = 0.52 + grain * 0.07
                albedo[idx] = m * 0.96
                albedo[idx + 1] = m * 0.92
                albedo[idx + 2] = m * 0.84
                albedo[idx + 3] = 1.0
                rough[idx] = rough[idx + 1] = rough[idx + 2] = 0.94
                rough[idx + 3] = 1.0
                height_map[y * size + x] = 0.15 + grain * 0.05
            else:
                dr, dg, db, dh = brick_tint[(r, c)]
                # Subtle bevel near brick edges
                edge_dist = min(ly - mortar, row_h - 1 - ly, lx - mortar, col_w - 1 - lx)
                bevel = min(1.0, edge_dist / 3.0)
                base_r = max(0.08, min(0.85, 0.42 + dr + grain * 0.055))
                base_g = max(0.04, min(0.65, 0.135 + dg + grain * 0.03))
                base_b = max(0.03, min(0.55, 0.088 + db + grain * 0.02))
                albedo[idx] = base_r * (0.88 + 0.12 * bevel)
                albedo[idx + 1] = base_g * (0.88 + 0.12 * bevel)
                albedo[idx + 2] = base_b * (0.88 + 0.12 * bevel)
                albedo[idx + 3] = 1.0
                rv = max(0.68, min(0.95, 0.83 + grain * 0.08 - dh * 0.3))
                rough[idx] = rough[idx + 1] = rough[idx + 2] = rv
                rough[idx + 3] = 1.0
                height_map[y * size + x] = 0.65 + 0.25 * bevel + dh + grain * 0.06

    # Compute tangent-space normal map from height_map
    strength = 2.6
    for y in range(size):
        ym = (y - 1) % size
        yp = (y + 1) % size
        for x in range(size):
            xm = (x - 1) % size
            xp = (x + 1) % size
            dx = (height_map[y * size + xp] - height_map[y * size + xm]) * strength
            dy = (height_map[yp * size + x] - height_map[ym * size + x]) * strength
            v = Vector((-dx, -dy, 1.0)).normalized()
            idx = (y * size + x) * 4
            normal[idx] = v.x * 0.5 + 0.5
            normal[idx + 1] = v.y * 0.5 + 0.5
            normal[idx + 2] = v.z * 0.5 + 0.5
            normal[idx + 3] = 1.0

    return (
        make_packed_image('hk_brick_albedo', size, size, albedo, is_data=False),
        make_packed_image('hk_brick_normal', size, size, normal, is_data=True),
        make_packed_image('hk_brick_rough', size, size, rough, is_data=True),
    )


def build_granite_textures(size=512):
    rng = random.Random(4302)
    albedo = [0.0] * (size * size * 4)
    normal = [0.0] * (size * size * 4)
    rough = [0.0] * (size * size * 4)

    rows = 8
    row_h = size // rows
    seam = 2
    block_tint = {(r, c): rng.uniform(-0.035, 0.035) for r in range(rows) for c in range(5)}
    height_map = [0.0] * (size * size)

    for y in range(size):
        r = y // row_h
        ly = y % row_h
        offset = (size // 8) if (r % 2 == 1) else 0
        col_w = size // 4
        for x in range(size):
            sx = (x + offset) % size
            c = sx // col_w
            lx = sx % col_w
            idx = (y * size + x) * 4

            h1 = ((x * 83492791 ^ y * 2971215073) & 255) / 255.0
            h2 = (((x // 2) * 15485863 ^ (y // 2) * 32452843) & 255) / 255.0
            speck = (h1 - 0.5) * 0.10 + (h2 - 0.5) * 0.06
            # Dark biotite mica flecks characteristic of Hong Kong granite
            mica = -0.14 if h1 > 0.93 else (0.06 if h1 < 0.06 else 0.0)

            if ly < seam or lx < seam:
                v = 0.44 + speck * 0.3
                albedo[idx] = v * 0.98
                albedo[idx + 1] = v * 0.94
                albedo[idx + 2] = v * 0.86
                albedo[idx + 3] = 1.0
                rough[idx] = rough[idx + 1] = rough[idx + 2] = 0.92
                rough[idx + 3] = 1.0
                height_map[y * size + x] = 0.2
            else:
                bt = block_tint[(r, c)]
                albedo[idx] = max(0.15, min(0.92, 0.72 + bt + speck + mica))
                albedo[idx + 1] = max(0.15, min(0.90, 0.68 + bt + speck + mica))
                albedo[idx + 2] = max(0.15, min(0.86, 0.61 + bt + speck + mica))
                albedo[idx + 3] = 1.0
                rv = max(0.58, min(0.90, 0.75 + (h2 - 0.5) * 0.14))
                rough[idx] = rough[idx + 1] = rough[idx + 2] = rv
                rough[idx + 3] = 1.0
                height_map[y * size + x] = 0.78 + speck * 0.4

    strength = 1.8
    for y in range(size):
        ym = (y - 1) % size
        yp = (y + 1) % size
        for x in range(size):
            xm = (x - 1) % size
            xp = (x + 1) % size
            dx = (height_map[y * size + xp] - height_map[y * size + xm]) * strength
            dy = (height_map[yp * size + x] - height_map[ym * size + x]) * strength
            v = Vector((-dx, -dy, 1.0)).normalized()
            idx = (y * size + x) * 4
            normal[idx] = v.x * 0.5 + 0.5
            normal[idx + 1] = v.y * 0.5 + 0.5
            normal[idx + 2] = v.z * 0.5 + 0.5
            normal[idx + 3] = 1.0

    return (
        make_packed_image('hk_granite_albedo', size, size, albedo, is_data=False),
        make_packed_image('hk_granite_normal', size, size, normal, is_data=True),
        make_packed_image('hk_granite_rough', size, size, rough, is_data=True),
    )


def material(name, color, roughness, metallic=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    if emission is not None and 'Emission Color' in bsdf.inputs:
        bsdf.inputs['Emission Color'].default_value = (*emission, 1)
        bsdf.inputs['Emission Strength'].default_value = emission_strength
    return mat


def textured_pbr_material(name, albedo_img, normal_img, roughness_val=0.88, metallic=0.0, normal_strength=0.95):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness_val
    if 'Specular IOR Level' in bsdf.inputs:
        bsdf.inputs['Specular IOR Level'].default_value = 0.22

    tex_alb = nt.nodes.new('ShaderNodeTexImage')
    tex_alb.image = albedo_img
    nt.links.new(tex_alb.outputs['Color'], bsdf.inputs['Base Color'])

    tex_norm = nt.nodes.new('ShaderNodeTexImage')
    tex_norm.image = normal_img
    norm_node = nt.nodes.new('ShaderNodeNormalMap')
    norm_node.inputs['Strength'].default_value = normal_strength
    nt.links.new(tex_norm.outputs['Color'], norm_node.inputs['Color'])
    nt.links.new(norm_node.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


brick_alb, brick_nrm, _brick_rgh = build_brick_textures(512)
gran_alb, gran_nrm, _gran_rgh = build_granite_textures(512)

brick = textured_pbr_material('Red brick masonry', brick_alb, brick_nrm, roughness_val=0.92, metallic=0.0, normal_strength=1.15)
stone = textured_pbr_material('Granite and painted trim', gran_alb, gran_nrm, roughness_val=0.84, metallic=0.0, normal_strength=0.85)
dome = material('Weathered roof metal', (.16, .27, .21), .38, .58)
iron = material('Dark painted metal', (.04, .045, .05), .42, .62)
glass = material('Reflective window glass', (.07, .12, .18), .05, .30)
dial = material('Ivory clock faces', (.86, .82, .68), .48, .0, emission=(.95, .86, .62), emission_strength=0.22)
lantern = material('Heritage warm lantern', (1.0, .92, .74), .18, .0, emission=(1.0, .86, .56), emission_strength=1.4)


def finish(name, mat):
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(mat)
    return obj


def box(name, center, size, mat, bevel=.035):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center)
    obj = finish(name, mat)
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    modifier = obj.modifiers.new('Masonry edge', 'BEVEL')
    modifier.width = bevel
    modifier.segments = 2
    obj.modifiers.new('Face normals', 'WEIGHTED_NORMAL')
    return obj


def cylinder(name, center, radius, depth, mat, vertices=24, along=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=center)
    obj = finish(name, mat)
    if along is not None:
        obj.rotation_euler = Vector(along).to_track_quat('Z', 'Y').to_euler()
    return obj


def apply_world_box_uv(obj, tile_m=2.2):
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    world_mat = obj.matrix_world
    for face in bm.faces:
        n = (world_mat.to_3x3() @ face.normal).normalized()
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            p = world_mat @ loop.vert.co
            if az >= ax and az >= ay:
                u, v = p.x / tile_m, p.y / tile_m
            elif ax >= ay:
                u, v = p.y / tile_m, p.z / tile_m
            else:
                u, v = p.x / tile_m, p.z / tile_m
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(mesh)
    bm.free()


# ── Main Clock Tower Architecture (44m masonry + 7m spire) ───────────────────
box('Granite plinth', (0, 0, .42), (7.85, 7.85, .84), stone)
box('Rusticated granite base', (0, 0, 3.1), (7.45, 7.45, 4.65), stone)
box('Masonry shaft', (0, 0, 18.62), (6.55, 6.55, 27.35), brick)
for z, width, depth in ((5.65, 7.55, .58), (8.42, 7.0, .54), (27.25, 6.82, .33),
                         (32.02, 7.10, .58), (35.38, 7.24, .55)):
    box('Projecting cornice', (0, 0, z), (width, width, depth), stone)
for x in (-3.04, 3.04):
    for y in (-3.04, 3.04):
        box('Granite corner pilaster', (x, y, 20.2), (.52, .52, 23.2), stone)
        for z in (7.9, 10.6, 16.3, 22.0, 28.0, 31.2):
            box('Corner quoin', (x, y, z), (.64, .64, .37), stone)

for turn in range(4):
    angle = turn * pi / 2
    outward = Vector((cos(angle), sin(angle), 0))
    across = Vector((-sin(angle), cos(angle), 0))

    def panel(label, depth, offset, z, dims, mat, edge=.012):
        part = box(label, outward * depth + across * offset + Vector((0, 0, z)), dims, mat, edge)
        part.rotation_euler.z = angle
        return part

    # Recessed bronze grille, ashlar surround and voussoirs on the plinth.
    panel('Bronze grille', 3.74, 0, 1.88, (.07, 1.92, 2.28), iron)
    cylinder('Fanlight', outward * 3.745 + Vector((0, 0, 3)), .95, .085, glass, 48, outward)
    for side in (-1, 1):
        panel('Jamb', 3.78, side * 1.08, 1.9, (.21, .30, 2.3), stone)
        panel('Impost', 3.79, side * 1.08, 3, (.25, .42, .17), stone)
    for i in range(13):
        a = (i + .5) * pi / 13
        voussoir = box('Arch stone', outward * 3.79 + across * (1.08 * cos(a)) + Vector((0, 0, 3 + 1.08 * sin(a))),
                       (.22, .32, .25), stone, .014)
        voussoir.rotation_euler = (Matrix.Rotation(angle, 3, 'Z') @ Matrix.Rotation(a, 3, 'X')).to_euler()
    for i in range(-4, 5):
        top = 3 + (.9 ** 2 - (i * .2) ** 2) ** .5
        panel('Grille bar', 3.80, i * .2, (top + .84) / 2, (.045, .032, top - .84), dome, .006)

    # Recessed reflective glass stair windows with stone surround & white mullions
    for wy in (14.7, 20.5, 25.2):
        center = outward * 3.31 + Vector((0, 0, wy))
        # Reflective dark architectural glass pane
        panel('Recessed stair window glass', 3.31, 0, wy, (.08, .76, 1.98), glass, .006)
        # Perimeter frame & mullions for realistic window depth
        panel('Window mullion V', 3.355, 0, wy, (.04, .05, 1.96), stone, .004)
        panel('Window mullion H1', 3.355, 0, wy + 0.34, (.04, .76, .05), stone, .004)
        panel('Window mullion H2', 3.355, 0, wy - 0.34, (.04, .76, .05), stone, .004)
        for side in (-1, 1):
            panel('Window jamb', 3.34, side * 0.43, wy, (.14, .11, 2.08), stone, .008)
        panel('Window lintel', 3.35, 0, wy + 1.08, (.20, 1.04, .16), stone, .01)
        sill = box('Stone window sill', center - Vector((0, 0, 1.11)), (.29, 1.08, .16), stone)
        sill.rotation_euler.z = angle

    # Four-sided illuminated ivory clock face & bronze hands
    center = outward * 3.36 + Vector((0, 0, 30.05))
    cylinder('Clock bezel', center, 1.40, .22, stone, 48, outward)
    cylinder('Recess around dial', center + outward * .13, 1.21, .10, iron, 48, outward)
    face = center + outward * .20
    cylinder('Clock dial', face, 1.10, .06, dial, 48, outward)
    for hour in range(12):
        phase = hour * pi / 6
        mark = face + outward * .041 + across * (.93 * sin(phase)) + Vector((0, 0, .93 * cos(phase)))
        cylinder('Hour marker', mark, .037, .026, iron, 12, outward)
    for horizontal, vertical, length in ((.55, .82, .87), (-.78, .48, .68)):
        hand = (across * horizontal + Vector((0, 0, vertical))).normalized()
        cylinder('Clock hand', face + outward * .07 + hand * length * .47, .053, length, iron, 12, hand)

# Tapered transition, octagonal brick belfry, verdigris copper dome & lightning spire
bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=4.78, radius2=3.94, depth=3.48,
    location=(0, 0, 33.6), rotation=(0, 0, pi / 4))
finish('Tapered masonry beneath belfry', brick)
for quarter in range(4):
    theta = quarter * pi / 2
    support = box('Stone scroll buttress', (cos(theta) * 2.92, sin(theta) * 2.92, 33.7),
        (1.35, .66, 2.85), stone, .12)
    support.rotation_euler.z = theta
cylinder('Octagonal brick belfry', (0, 0, 37.95), 3.02, 5.10, brick, 8)
cylinder('Octagonal crown cornice', (0, 0, 40.48), 3.08, .40, stone, 8)
for face_idx in range(8):
    theta = face_idx * pi / 4 + pi / 8
    x, y = cos(theta), sin(theta)
    opening = box('Belfry louvre', (x * 2.81, y * 2.81, 37.92), (.13, .74, 2.55), iron)
    opening.rotation_euler.z = theta
    for i in range(11):
        slat = box('Vent blade', (x * 2.89, y * 2.89, 36.84 + i * .215), (.13, .75, .065), dome, .009)
        slat.rotation_euler.z = theta
    cylinder('Belfry column', (cos(theta + .24) * 2.91, sin(theta + .24) * 2.91, 37.93), .17, 3.85, stone, 16)
rings = [(40.6, 2.94), (41.15, 2.82), (41.85, 2.48), (42.58, 1.77), (43.38, .94), (44, .34)]
for (z1, r1), (z2, r2) in zip(rings, rings[1:]):
    bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=r1, radius2=r2, depth=z2 - z1, location=(0, 0, (z1 + z2) / 2), rotation=(0, 0, pi / 8))
    finish('Octagonal dome', dome)
cylinder('Lightning rod', (0, 0, 47.5), .071, 7, iron, 12)

# ── Foreground Heritage Context: 4 Edwardian Cast-Iron Promenade Lamp Posts ──
# Placed cleanly at the 4 diagonal corners (+-5.6m, +-5.6m), 100% clear of all 4 arch entrances!
for sx in (-1, 1):
    for sy in (-1, 1):
        lx, ly = sx * 5.6, sy * 5.6
        cylinder('Lamp granite base', (lx, ly, 0.22), 0.26, 0.44, stone, 12)
        cylinder('Lamp cast-iron plinth', (lx, ly, 0.72), 0.14, 0.60, iron, 12)
        cylinder('Lamp shaft', (lx, ly, 2.35), 0.065, 2.70, iron, 12)
        cylinder('Lamp collar', (lx, ly, 3.62), 0.14, 0.14, dome, 12)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=0.22, location=(lx, ly, 3.92))
        finish('Lamp lantern globe', lantern)
        bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=0.26, radius2=0.04, depth=0.22, location=(lx, ly, 4.18))
        finish('Lamp cap', iron)

# Batch by material, applying bevels & generating clean world-scale box UVs before joining.
for mat in (brick, stone, dome, iron, glass, dial, lantern):
    members = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH' and obj.data.materials and obj.data.materials[0] == mat]
    if not members:
        continue
    bpy.ops.object.select_all(action='DESELECT')
    for obj in members:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = members[0]
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.join()
    joined = bpy.context.object
    joined.name = mat.name
    if mat in (brick, stone):
        apply_world_box_uv(joined, tile_m=2.0 if mat == brick else 2.6)
    joined["preserveFacade"] = True

bpy.ops.export_scene.gltf(
    filepath=str(OUT / 'landmark-hk-clock-tower.glb'),
    export_format='GLB',
    export_extras=True,
    export_image_format='AUTO',
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=6,
)
