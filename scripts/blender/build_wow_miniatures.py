"""
Shenzhen Window of the World replicas, same pack100 rules:
headless Blender, Skyworth-grade PBR, one Draco GLB per landmark, bottom on Z=0.

Sizes are the REPLICA sizes, not the original monuments.
- Eiffel: published 1:3, 108 m tall, 42 m base (satellite base ~40 m).
- Khufu / Khafre / Menkaure / Sphinx: satellite base widths, real slope.
- Taj: satellite outer span ~26 m; height follows the real dome-to-plinth ratio.
- Arc de Triomphe: 1:3 (same French set as the tower; a 1:1 arch is 45 m wide and is not on the satellite).
- Pisa, St Basil, Elizabeth Tower, Liberty, Christ: park's 1:5 class.
- Colosseum, Sydney Opera: park's 1:15 class (a 1:5 Colosseum would be ~38 m long; the garden does not show that).
- Golden bull: sculpture at the tower plaza, about 4 m long.

The registry height/span must match this mesh bbox. gbaLandmarks.fitTemplateClone
scales height and width independently, so a mismatch stretches the model.
"""

import bmesh
import bpy
import json
import math
import os
from mathutils import Vector
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "client/public/models/world/landmarks/pack100"
META_PATH = ROOT / "scripts/blender/wow_miniature_sites.json"
os.makedirs(OUT_DIR, exist_ok=True)

SHARED_MATS = {}


def init_materials():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    def hash2(x, y):
        n = (x * 374761393 + y * 668265263) & 0xFFFFFFFF
        n = (n ^ (n >> 13)) * 1274126177 & 0xFFFFFFFF
        return ((n ^ (n >> 16)) & 255) / 255.0

    def paint(name, fn, size=64):
        img = bpy.data.images.new(name, width=size, height=size, alpha=False)
        img.colorspace_settings.name = "sRGB"
        px = [0.0] * (size * size * 4)
        for y in range(size):
            for x in range(size):
                r, g, b = fn(x, y, size)
                i = (y * size + x) * 4
                px[i], px[i + 1], px[i + 2], px[i + 3] = r, g, b, 1.0
        img.pixels.foreach_set(px)
        img.pack()
        return img

    def stone_px(x, y, size):
        mortar = (x % 16 == 0) or (y % 16 == 0)
        n = hash2(x // 2, y // 2)
        if mortar:
            return (0.68, 0.65, 0.59)
        shade = 0.94 + (n - 0.5) * 0.10
        return (min(1.0, 0.86 * shade), min(1.0, 0.83 * shade), min(1.0, 0.77 * shade))

    def sand_px(x, y, _size):
        # Warm sunlit Giza travertine / limestone with subtle horizontal ashlar courses
        course = (y % 12 == 0)
        n = hash2(x // 2, y // 2)
        if course:
            return (0.72, 0.63, 0.48)
        return (min(1.0, 0.84 + n * 0.08), min(1.0, 0.75 + n * 0.07), min(1.0, 0.56 + n * 0.06))

    def marble_px(x, y, _size):
        vein = abs(((x * 3 + y) % 19) - 9) < 1.0 or abs(((x + y * 2) % 23) - 4) < 0.85
        if vein:
            return (0.78, 0.80, 0.83)
        n = hash2(x // 3, y // 3)
        return (min(1.0, 0.94 + n * 0.04), min(1.0, 0.93 + n * 0.04), min(1.0, 0.90 + n * 0.04))

    def metal_px(x, y, _size, base):
        streak = 0.92 + 0.12 * hash2(x, y // 4)
        return tuple(min(1.0, c * streak) for c in base)

    def white_px(x, y, _size):
        joint = (y % 24 == 0)
        dirt = hash2(x // 2, y // 2)
        if joint:
            return (0.87, 0.87, 0.85)
        v = 0.94 + dirt * 0.04
        return (min(1.0, v), min(1.0, v), min(1.0, v * 0.985))

    def brick_px(x, y, _size):
        row = y // 8
        col = (x + (8 if row % 2 else 0)) // 16
        mortar = (y % 8 == 0) or ((x + (8 if row % 2 else 0)) % 16 == 0)
        if mortar:
            return (0.78, 0.73, 0.66)
        n = hash2(col, row)
        return (min(1.0, 0.66 + n * 0.12), min(1.0, 0.31 + n * 0.07), min(1.0, 0.21 + n * 0.05))

    def rock_px(x, y, _size):
        # Cool volcanic blue-slate alpine granite (authentic for Mt Fuji, Matterhorn & basalt cliffs)
        n = hash2(x // 2, y // 2)
        crack = (x + y * 2) % 23 == 0
        if crack:
            return (0.22, 0.25, 0.30)
        return (0.31 + n * 0.10, 0.35 + n * 0.10, 0.41 + n * 0.11)

    def flat_px(base):
        def fn(x, y, _size, base=base):
            n = hash2(x // 2, y // 2)
            return tuple(min(1.0, c * (0.93 + n * 0.12)) for c in base)
        return fn

    textures = {
        "stone": paint("WowStoneTex", stone_px),
        "sand": paint("WowSandTex", sand_px),
        "marble": paint("WowMarbleTex", marble_px),
        "gold": paint("WowGoldTex", lambda x, y, s: metal_px(x, y, s, (0.94, 0.76, 0.32))),
        "iron": paint("WowIronTex", lambda x, y, s: metal_px(x, y, s, (0.40, 0.31, 0.24))),
        "copper": paint("WowCopperTex", lambda x, y, s: metal_px(x, y, s, (0.36, 0.62, 0.52))),
        "white": paint("WowWhiteTex", white_px),
        "brick": paint("WowBrickTex", brick_px),
        "dark": paint("WowDarkTex", flat_px((0.20, 0.24, 0.30))),
        "red": paint("WowRedTex", flat_px((0.76, 0.20, 0.16))),
        "green": paint("WowGreenTex", flat_px((0.24, 0.56, 0.46))),
        "blue": paint("WowBlueTex", flat_px((0.18, 0.38, 0.68))),
        "rock": paint("WowRockTex", rock_px),
        "water": paint("WowWaterTex", flat_px((0.18, 0.56, 0.72))),
    }

    def make_mat(name, color, metallic=0.0, roughness=0.35, coat=0.0, emission=None, emission_strength=0.0, tex=None):
        mat = bpy.data.materials.new(name=name)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
        if coat > 0 and "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = coat
        if emission and emission_strength > 0:
            bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission_strength
        if tex is not None:
            node = mat.node_tree.nodes.new("ShaderNodeTexImage")
            node.image = tex
            node.interpolation = "Linear"
            mat.node_tree.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
        return mat

    SHARED_MATS.clear()
    SHARED_MATS.update({
        "stone": make_mat("WowStone", (0.85, 0.82, 0.76), roughness=0.64, tex=textures["stone"]),
        "sand": make_mat("WowSand", (0.86, 0.77, 0.58), roughness=0.76, tex=textures["sand"]),
        "marble": make_mat("WowMarble", (0.95, 0.94, 0.91), roughness=0.24, metallic=0.04, coat=0.25, tex=textures["marble"]),
        "gold": make_mat("WowGold", (0.94, 0.76, 0.32), metallic=0.88, roughness=0.20, coat=0.35, tex=textures["gold"]),
        "iron": make_mat("WowIron", (0.40, 0.31, 0.24), metallic=0.74, roughness=0.32, tex=textures["iron"]),
        "copper": make_mat("WowCopper", (0.36, 0.62, 0.52), metallic=0.52, roughness=0.30, tex=textures["copper"]),
        "white": make_mat("WowWhite", (0.96, 0.96, 0.94), roughness=0.38, metallic=0.02, tex=textures["white"]),
        "brick": make_mat("WowBrick", (0.68, 0.31, 0.21), roughness=0.68, tex=textures["brick"]),
        "dark": make_mat("WowDark", (0.20, 0.24, 0.30), metallic=0.22, roughness=0.42, tex=textures["dark"]),
        "led": make_mat("WowLed", (0.95, 0.97, 1.0), roughness=0.2, emission=(0.85, 0.92, 1.0), emission_strength=1.2),
        "red": make_mat("WowRed", (0.76, 0.20, 0.16), roughness=0.38, coat=0.15, tex=textures["red"]),
        "green": make_mat("WowGreen", (0.24, 0.56, 0.46), roughness=0.42, tex=textures["green"]),
        "blue": make_mat("WowBlue", (0.18, 0.38, 0.68), roughness=0.36, coat=0.2, tex=textures["blue"]),
        "water": make_mat("WowWater", (0.18, 0.56, 0.72), metallic=0.12, roughness=0.12, coat=0.6, tex=textures["water"]),
        "glass": make_mat("WowGlass", (0.48, 0.74, 0.88), metallic=0.38, roughness=0.08, coat=0.7, tex=textures["water"]),
        "rock": make_mat("WowRock", (0.33, 0.37, 0.43), roughness=0.82, tex=textures["rock"]),
    })


def clear_objects():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for mesh in list(bpy.data.meshes):
        if mesh.users == 0:
            bpy.data.meshes.remove(mesh)


def box(size, loc, mat_key, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.scale = size
    bpy.ops.object.transform_apply(scale=True)
    obj.data.materials.append(SHARED_MATS[mat_key])
    return obj


def cyl(r1, r2, depth, loc, mat_key, verts=16, rot=(0, 0, 0)):
    # Upgrade curved cylinders/cones (>= 10 sides) to smooth-shaded higher-res geometry
    # while keeping intentional prisms/pyramids/octagons (verts <= 8) crisp & sharp-edged!
    actual_verts = max(verts, 20) if verts >= 10 else verts
    bpy.ops.mesh.primitive_cone_add(vertices=actual_verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.data.materials.append(SHARED_MATS[mat_key])
    if actual_verts >= 10:
        for p in obj.data.polygons:
            if len(p.vertices) == 4:
                p.use_smooth = True
    return obj


def uv_sphere(radius, loc, mat_key, scale=(1, 1, 1), segments=24):
    actual_segs = max(segments, 20)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=actual_segs, ring_count=16, radius=radius, location=loc)
    obj = bpy.context.active_object
    obj.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    obj.data.materials.append(SHARED_MATS[mat_key])
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def measure():
    """Vertex bounds in metres. bound_box lies about rotated cones, and the loader uses real vertices."""
    bpy.context.view_layer.update()
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        for vert in obj.data.vertices:
            world = obj.matrix_world @ vert.co
            mins = Vector((min(mins[i], world[i]) for i in range(3)))
            maxs = Vector((max(maxs[i], world[i]) for i in range(3)))
    size = maxs - mins
    return float(size.z), float(max(size.x, size.y)), float(size.x), float(size.y)


def export_current(slug):
    objs = [obj for obj in bpy.data.objects if obj.type == "MESH"]
    if not objs:
        return 0
    bpy.ops.object.select_all(action="SELECT")
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    # Bake rotation into the vertices. A leftover horn rotation inflates the box and the loader then squashes height.
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # Millimetre-scale edge highlights help the stone and painted forms read at street distance.
    for obj in [obj for obj in bpy.context.selected_objects if obj.type == "MESH"]:
        if len(obj.data.polygons) > 2500:
            continue
        bevel = obj.modifiers.new("Machined and masonry edges", "BEVEL")
        bevel.width = 0.018
        bevel.segments = 2
        bevel.limit_method = "ANGLE"
        bevel.angle_limit = math.radians(35)
    # World-metre UVs so the facade tile repeats instead of stretching into one flat colour.
    tile = 1.6
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        mesh = obj.data
        layer = mesh.uv_layers.active
        if layer is None:
            layer = mesh.uv_layers.new(name="UVMap")
        for poly in mesh.polygons:
            normal = poly.normal
            ax, ay, az = abs(normal.x), abs(normal.y), abs(normal.z)
            for li in poly.loop_indices:
                co = mesh.vertices[mesh.loops[li].vertex_index].co
                if az >= ax and az >= ay:
                    layer.data[li].uv = (co.x / tile, co.y / tile)
                elif ax >= ay:
                    layer.data[li].uv = (co.y / tile, co.z / tile)
                else:
                    layer.data[li].uv = (co.x / tile, co.z / tile)
    out_path = os.path.join(OUT_DIR, f"{slug}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_materials="EXPORT",
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    size = os.path.getsize(out_path)
    clear_objects()
    return size


def fit_span(target):
    """Scale X/Y only, so a too-wide footprint matches the satellite base without changing height."""
    _height, span, _sx, _sy = measure()
    if span <= 0.01:
        return
    factor = target / span
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        obj.scale.x *= factor
        obj.scale.y *= factor
        obj.location.x *= factor
        obj.location.y *= factor
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.transform_apply(scale=True, location=True)


def fit_uniform_height(target):
    height, _span, _sx, _sy = measure()
    if height <= 0.01:
        return
    factor = target / height
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        obj.scale = (obj.scale.x * factor, obj.scale.y * factor, obj.scale.z * factor)
        obj.location = (obj.location.x * factor, obj.location.y * factor, obj.location.z * factor)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.transform_apply(scale=True, location=True)


def beam(start, end, width, material):
    start, end = Vector(start), Vector(end)
    axis = end - start
    box((width, width, axis.length), (start + end) / 2, material,
        axis.to_track_quat("Z", "Y").to_euler())


def build_eiffel():
    # Tapered lattice with open bays, three observation decks and a broadcast mast.
    stations = [(0, 20.4), (6, 18.0), (13, 15.6), (19, 13.2),
                (26, 10.4), (33, 8.2), (38.5, 6.8), (47, 5.6),
                (56, 4.7), (65, 3.9), (74, 3.1), (83, 2.4), (92, 1.8)]
    corners = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    rings = [[(sx * half, sy * half, z) for sx, sy in corners] for z, half in stations]
    for lower, upper in zip(rings, rings[1:]):
        for i in range(4):
            j = (i + 1) % 4
            beam(lower[i], upper[i], 0.64, "iron")
            if lower[0][2] >= 19:
                beam(lower[i], upper[j], 0.23, "iron")
                beam(lower[j], upper[i], 0.23, "iron")
                beam(upper[i], upper[j], 0.27, "iron")
            else:
                for offset in (0, 1):
                    inset = 0.9 if offset else -0.9
                    x, y, z = lower[i]
                    tx, ty, tz = upper[i]
                    beam((x + inset, y - inset, z), (tx - inset, ty + inset, tz), 0.32, "iron")
    for sx, sy in corners:
        # Solid granite footings centered squarely under the 4 flared tower legs
        box((5.2, 5.2, 1.8), (sx * 20.2, sy * 20.2, 0.9), "stone")
    # 4 iconic semicircular decorative arches springing DIRECTLY from the 4 legs at z=6.0 (half=18.0)
    # up to the underside of the 1st observation deck (z=18.4) — ZERO dangling ends in mid-air!
    for side in range(4):
        angle = side * math.pi / 2
        ca, sa = math.cos(angle), math.sin(angle)
        arch_outer = []
        arch_inner = []
        for i in range(21):
            t = -1.0 + 2.0 * (i / 20.0)  # -1..1 between adjacent legs
            u = t * 18.0
            z_out = 6.0 + 12.6 * (1.0 - t * t)
            z_in = 6.0 + 11.2 * (1.0 - t * t)
            # Match the leg taper at height z so the arch lies flush in the outer tower face!
            leg_half = 20.4 - (z_out / 19.0) * (20.4 - 13.2)
            leg_half_in = 20.4 - (z_in / 19.0) * (20.4 - 13.2)
            p_out = (u * ca - leg_half * sa, u * sa + leg_half * ca, z_out)
            p_in = (u * 0.95 * ca - leg_half_in * sa, u * 0.95 * sa + leg_half_in * ca, z_in)
            arch_outer.append(p_out)
            arch_inner.append(p_in)
            if i % 2 == 0 and 1 <= i <= 19:
                beam(p_in, p_out, 0.24, "iron")
                # Vertical tie strut up to 1st deck underside
                if z_out < 18.2:
                    beam(p_out, (p_out[0] * 0.96, p_out[1] * 0.96, 18.8), 0.20, "iron")
        for start, end in zip(arch_outer, arch_outer[1:]):
            beam(start, end, 0.48, "iron")
        for start, end in zip(arch_inner, arch_inner[1:]):
            beam(start, end, 0.34, "iron")
    for z, width in ((19, 28), (38.5, 15), (92, 5.2)):
        box((width, width, 0.75), (0, 0, z), "iron")
        box((width * 0.88, width * 0.88, 1.4), (0, 0, z + 1), "dark")
        box((width * 0.96, width * 0.96, 0.24), (0, 0, z + 1.8), "iron")
    cyl(1.7, 0.45, 6, (0, 0, 96), "iron", verts=24)
    cyl(0.24, 0.06, 9, (0, 0, 103.5), "iron", verts=20)
    fit_uniform_height(108.0)
    fit_span(42.0)


def build_arch():
    width, height, depth = 15.0, 16.5, 7.3
    opening, spring, ceiling = 3.58, 7.05, 12.8
    pier = width / 2 - opening
    for side in (-1, 1):
        x = side * (opening + pier / 2)
        box((pier, depth - 0.25, spring), (x, 0, spring / 2), "stone")
        box((pier + 0.05, depth, 0.53), (x, 0, 0.265), "sand")
        for front in (-1, 1):
            for z, h in ((3.7, 3.2), (10.65, 1.15)):
                y = front * (depth / 2 - 0.04)
                box((1.85, 0.19, h), (x, y, z), "sand")
                for i in range(5):
                    column = x + (i - 2) * 0.29
                    box((0.07, 0.1, h * 0.74), (column, y + front * 0.12, z), "stone")
    # Each arch stone has thickness. Above it, solid spandrels reach the cornice.
    count = 32
    mesh = bpy.data.meshes.new("Arch barrel and voussoirs")
    vertices, faces, materials = [], [], []
    def wedge(profile, half_depth, material):
        start = len(vertices)
        vertices.extend((x, y, z) for y in (-half_depth, half_depth) for x, z in profile)
        faces.extend(tuple(start + i for i in face) for face in
                     ((0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1),
                      (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)))
        materials.extend([material] * 6)
    for i in range(count):
        a, b = i * math.pi / count, (i + 1) * math.pi / count
        def point(angle, radius):
            return radius * math.cos(angle), spring + radius * math.sin(angle)
        inner = [point(a, opening), point(b, opening)]
        outer = [point(a, opening + 0.48), point(b, opening + 0.48)]
        wedge([inner[0], inner[1], outer[1], outer[0]], depth / 2, 1 if i % 3 else 0)
        wedge([outer[0], outer[1], (outer[1][0], ceiling), (outer[0][0], ceiling)], depth / 2 - 0.125, 0)
    mesh.from_pydata(vertices, [], faces)
    obj = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(obj)
    for material in ("stone", "sand"):
        mesh.materials.append(SHARED_MATS[material])
    for polygon, index in zip(mesh.polygons, materials):
        polygon.material_index = index
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    for side in (-1, 1):
        # Fill the shoulders beside the curved top without closing the passage.
        shoulder = (width / 2 - opening - 0.48) / 2
        box((shoulder * 2, depth - 0.25, ceiling - spring),
            (side * (width / 2 - shoulder), 0, (ceiling + spring) / 2), "stone")
    for z, w, d, h, material in ((13.02, 15, 7.3, 0.44, "stone"),
                                  (13.54, 14.8, 7.12, 0.6, "sand"),
                                  (14.02, 15, 7.3, 0.36, "stone"),
                                  (15.19, 14.35, 6.78, 1.98, "stone"),
                                  (16.35, 14.8, 7.15, 0.3, "sand")):
        box((w, d, h), (0, 0, z), material)
    fit_span(width)


def build_pyramid(base, height):
    # Explicit square so the footprint is the satellite base, not a cone radius.
    mesh = bpy.data.meshes.new("pyramid")
    half = base / 2.0
    verts = [(-half, -half, 0), (half, -half, 0), (half, half, 0), (-half, half, 0), (0, 0, height)]
    faces = [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (3, 2, 1, 0)]
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new("pyramid", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(SHARED_MATS["sand"])
    cyl(0.35, 0.02, 0.5, (0, 0, height + 0.2), "gold", verts=4)


def build_sphinx():
    # Great Sphinx of Giza: recumbent lion body, long outstretched front paws,
    # striped Nemes pharaoh headdress, sculpted face & uraeus cobra on sandstone plinth.
    box((3.2, 7.6, 0.28), (0, 0.3, 0.14), "sand")
    # Recumbent lion torso & hindquarters
    box((1.95, 4.1, 1.05), (0, -0.8, 0.78), "sand")
    uv_sphere(0.95, (0, -2.55, 0.86), "sand", scale=(1.05, 1.15, 0.85), segments=14)
    # Folded rear haunches
    for sx in (-1.05, 1.05):
        uv_sphere(0.65, (sx, -1.9, 0.62), "sand", scale=(0.65, 1.6, 0.72), segments=12)
    # Two long outstretched front lion paws
    for sx in (-0.72, 0.72):
        box((0.54, 3.2, 0.44), (sx, 2.3, 0.48), "sand")
        uv_sphere(0.32, (sx, 3.85, 0.42), "sand", scale=(0.95, 1.15, 0.75), segments=10)
    # Dream Stele between front paws
    box((0.55, 0.18, 0.85), (0, 1.55, 0.68), "stone")
    # Broad chest & neck
    cyl(0.88, 0.72, 1.05, (0, 0.95, 1.32), "sand", verts=14)
    # Sculpted pharaoh head + brow + nose + chin
    uv_sphere(0.56, (0, 1.15, 1.98), "sand", scale=(0.88, 0.96, 1.08), segments=16)
    box((0.18, 0.24, 0.28), (0, 1.68, 1.98), "sand")
    box((0.52, 0.16, 0.14), (0, 1.58, 2.18), "sand")
    # Iconic Nemes headdress flared side lappets & crown
    box((1.55, 0.72, 0.95), (0, 0.95, 1.95), "gold", rot=(0.12, 0, 0))
    for sx in (-0.68, 0.68):
        box((0.36, 0.34, 0.92), (sx, 1.28, 1.55), "gold", rot=(-0.18, sx * 0.14, 0))
    # Uraeus royal cobra on forehead
    cyl(0.08, 0.04, 0.26, (0, 1.62, 2.36), "gold", verts=8)
    fit_uniform_height(2.2)


def dome_profile(cx, cy, base, radius, height, material):
    # Lathe a bulb with a narrow neck, overhang and taper to the finial.
    silhouette = [(0, .75), (.10, .92), (.23, 1), (.38, .94), (.55, .76),
                  (.72, .52), (.86, .29), (.95, .12), (1, .035)]
    segments = 64
    vertices = [(cx + radius * r * math.cos(i * math.tau / segments),
                 cy + radius * r * math.sin(i * math.tau / segments), base + height * z)
                for z, r in silhouette for i in range(segments)]
    faces = [(row * segments + i, row * segments + (i + 1) % segments,
              (row + 1) * segments + (i + 1) % segments, (row + 1) * segments + i)
             for row in range(len(silhouette) - 1) for i in range(segments)]
    faces.extend([tuple(reversed(range(segments))), tuple(range(len(vertices) - segments, len(vertices)))])
    mesh = bpy.data.meshes.new("Bulb dome")
    mesh.from_pydata(vertices, [], faces)
    obj = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(SHARED_MATS[material])
    for face in mesh.polygons:
        face.use_smooth = len(face.vertices) == 4


def build_taj():
    box((26, 26, 0.72), (0, 0, 0.36), "marble")
    box((24.8, 24.8, 0.16), (0, 0, 0.80), "stone")
    # Chamfered octagonal plan. Main recessed portals are deeper than the side niches.
    outline = [(-5.1, -7.5), (5.1, -7.5), (7.5, -5.1), (7.5, 5.1),
               (5.1, 7.5), (-5.1, 7.5), (-7.5, 5.1), (-7.5, -5.1)]
    mesh = bpy.data.meshes.new("Octagonal mausoleum core")
    mesh.from_pydata([(x * .93, y * .93, z) for z in (.88, 8.75) for x, y in outline], [],
                     [tuple(reversed(range(8))), tuple(range(8, 16))] +
                     [(i, (i+1)%8, (i+1)%8+8, i+8) for i in range(8)])
    core = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(core)
    mesh.materials.append(SHARED_MATS["marble"])
    for side in range(4):
        angle = side * math.pi / 2
        def trim(x, y, z, width, depth, height, material):
            box((width, depth, height), (x * math.cos(angle) - y * math.sin(angle),
                 x * math.sin(angle) + y * math.cos(angle), z), material, rot=(0, 0, angle))
        trim(0, -7.46, 4.84, 4.8, .5, 7.9, "stone")
        trim(0, -7.73, 3.35, 3.35, .06, 4.32, "dark")
        for i in range(14):
            x = (i + .5) / 14 * 3.35 - 1.675
            rise = 1.34 * (1 - (abs(x) / 1.675) ** 1.65)
            trim(x, -7.73, 5.51 + rise / 2, 3.35 / 14, .06, rise, "dark")
        for x in (-2.04, 2.04):
            trim(x, -7.80, 4.40, .30, .32, 7.05, "marble")
        trim(0, -7.79, 8.20, 4.55, .28, .24, "marble")
        for x in (-3.9, 3.9):
            for z in (2.8, 6.12):
                trim(x, -7.05, z, 1.21, .25, 1.84, "stone")
                trim(x, -7.21, z, .82, .08, 1.37, "dark")
    cyl(3.55, 3.52, 1.50, (0, 0, 9.48), "marble", verts=64)
    dome_profile(0, 0, 10.23, 4.14, 8.67, "marble")
    cyl(.19, .035, 1.26, (0, 0, 19.35), "gold", verts=24)
    for sx in (-1, 1):
        for sy in (-1, 1):
            x, y = sx * 5.1, sy * 5.1
            pavilion = arcade_ring(1.04, 1.04, 8.75, 1.38, 8, .18, "marble")
            pavilion.location = (x, y, 0)
            dome_profile(x, y, 10.13, 1.18, 1.74, "marble")
            x, y = sx * 11.0, sy * 11.0
            cyl(.61, .56, .44, (x, y, 1.10), "marble", verts=40)
            cyl(.46, .32, 9.64, (x, y, 6.07), "marble", verts=40)
            for z in (4.1, 7.3, 10.68):
                cyl(.59, .57, .19, (x, y, z), "stone", verts=40)
            for i in range(8):
                angle = i * math.tau / 8
                cyl(.052, .05, .91, (x + .39 * math.cos(angle), y + .39 * math.sin(angle), 11.18),
                    "marble", verts=12)
            dome_profile(x, y, 11.62, .54, .87, "marble")
    fit_uniform_height(19.98)
    fit_span(26.0)


def arcade_ring(rx, ry, z, height, bays, depth, material, occupied=None):
    """Continuous curved masonry above each portal, with radial jambs."""
    vertices, faces = [], []
    def section(a, b, sill_a, sill_b, crown):
        i = len(vertices)
        vertices.extend((math.cos(t) * x, math.sin(t) * y, level)
                        for x, y in ((rx, ry), (rx - depth, ry - depth))
                        for t, sill in ((a, sill_a), (b, sill_b))
                        for level in (sill, crown))
        faces.extend(tuple(i + j for j in face) for face in
                     ((0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3),
                      (0, 4, 6, 2), (1, 3, 7, 5)))
    for bay in range(bays):
        if occupied is not None and not occupied(bay):
            continue
        start = bay * math.tau / bays
        pitch = math.tau / bays
        opening_a, opening_b = start + pitch * 0.18, start + pitch * 0.82
        section(start, opening_a, z, z, z + height)
        section(opening_b, start + pitch, z, z, z + height)
        for slice_i in range(8):
            t0, t1 = slice_i * math.pi / 8, (slice_i + 1) * math.pi / 8
            lo = opening_a + (opening_b - opening_a) * (1 - math.cos(t0)) / 2
            hi = opening_a + (opening_b - opening_a) * (1 - math.cos(t1)) / 2
            section(lo, hi, z + height * (0.46 + 0.29 * math.sin(t0)),
                    z + height * (0.46 + 0.29 * math.sin(t1)), z + height)
    mesh = bpy.data.meshes.new("Radial masonry arches")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(SHARED_MATS[material])
    return obj


def build_pisa():
    cyl(1.56, 1.57, 0.34, (0, 0, 0.17), "marble", verts=96)
    cyl(1.05, 1.01, 9.7, (0, 0, 5.03), "marble", verts=64)
    for floor in range(7):
        z = 0.34 + floor * 1.34
        arcade_ring(1.49, 1.49, z, 1.2, 16 if floor else 12, 0.18, "marble")
        cyl(1.53, 1.53, 0.13, (0, 0, z + 1.23), "stone", verts=96)
    arcade_ring(1.12, 1.12, 9.73, 1.42, 8, 0.21, "marble")
    cyl(1.19, 1.19, 0.22, (0, 0, 11.17), "marble", verts=64)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.join()
    bpy.context.active_object.rotation_euler[0] = math.radians(3.97)
    bpy.ops.object.transform_apply(rotation=True)
    fit_uniform_height(11.36)
    fit_span(3.40)


def build_colosseum():
    # Three rows of open arcades and a partial attic wall around the exposed arena.
    for floor in range(4):
        z = 0.12 + floor * 0.76
        arcade_ring(6.265, 5.2, z, 0.76, 40, 0.35, "sand",
                    lambda bay: floor == 0 or bay < (35, 28, 24, 20)[floor])
    for floor in range(2):
        arcade_ring(5.56, 4.52, 0.1 + floor * 0.55, 0.55, 36, 0.31, "stone")
    for i in range(8):
        rx, ry = 5.05 - i * 0.22, 4.16 - i * 0.18
        arcade_ring(rx, ry, (7 - i) * 0.1, 0.12, 48, 0.21, "sand")
    bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=1, depth=0.12, location=(0, 0, 0.06))
    floor = bpy.context.active_object
    floor.scale = (6.265, 5.2, 1)
    floor.data.materials.append(SHARED_MATS["sand"])
    fit_uniform_height(3.23)
    fit_span(12.53)


def build_basil():
    box((7.2, 6.2, .7), (0, 0, .35), "stone")
    for x, y, radius, drum, dome, color in [
        (0, 0, 1.25, 6.4, 2.65, "gold"),
        (-2.22, -1.45, .86, 4.0, 1.85, "green"),
        (2.22, -1.45, .86, 4.3, 1.76, "red"),
        (-2.22, 1.45, .87, 4.28, 1.61, "blue"),
        (2.22, 1.45, .87, 3.91, 1.77, "white"),
        (0, -2.25, .68, 3.4, 1.39, "red"),
        (0, 2.25, .68, 3.68, 1.43, "green"),
        (-2.7, 0, .53, 3.03, 1.26, "white"),
        (2.7, 0, .53, 3.36, 1.20, "blue"),
    ]:
        cyl(radius, radius * .89, drum - .7, (x, y, (drum + .7)/2), "brick", verts=16)
        for z in (1.18, drum * .75, drum - .18):
            cyl(radius * 1.045, radius * 1.045, .13, (x, y, z), "white", verts=32)
        for i in range(8):
            angle = i * math.tau/8
            for z in (drum * .47, drum * .81):
                dx, dy = math.cos(angle), math.sin(angle)
                box((.18, .11, .51), (x + radius*.94*dx, y + radius*.94*dy, z), "stone",
                    rot=(0, 0, angle + math.pi/2))
        dome_profile(x, y, drum, radius * 1.12, dome, color)
        tip = drum + dome
        cyl(.048, .035, .48, (x, y, tip + .20), "gold", verts=16)
        box((.29, .056, .059), (x, y, tip + .30), "gold")
    fit_uniform_height(10.2)
    fit_span(7.2)


def build_opera():
    # Two halls over stepped sandstone platforms. Shells taper to a common ridge.
    box((12.2, 5.4, .20), (0, 0, .10), "sand")
    for step in range(6):
        width = 5.25 - step * .14
        box((11.9 - step * .26, width, .074), (.08 * step, 0, .235 + step * .073), "stone")
    def sail(x, y, length, breadth, height, direction):
        rows, ribs = 22, 24
        vertices, faces = [], []
        for i in range(rows + 1):
            u = i / rows
            profile = math.sin(u * math.pi / 2)
            for j in range(ribs + 1):
                v = (2 * j / ribs) - 1
                vertices.append((x + direction * length * (u - .48 + .15 * v*v*u),
                                 y + breadth * v * max(.025, 1 - u**1.8),
                                 .64 + height * profile * (1 - .49*v*v)))
        for i in range(rows):
            for j in range(ribs):
                k = i * (ribs+1) + j
                face = (k, k+1, k+ribs+2, k+ribs+1)
                faces.append(face if direction < 0 else tuple(reversed(face)))
        mesh = bpy.data.meshes.new("Ribbed ceramic shell")
        mesh.from_pydata(vertices, [], faces)
        obj = bpy.data.objects.new(mesh.name, mesh)
        bpy.context.collection.objects.link(obj)
        mesh.materials.append(SHARED_MATS["white"])
        for face in mesh.polygons:
            face.use_smooth = True
        shell = obj.modifiers.new("Ceramic shell thickness", "SOLIDIFY")
        shell.thickness = .065
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=shell.name)
    for hall, y in enumerate((-.94, 1.03)):
        box((8.2, 1.62, .89), (.22, y, 1.02), "dark")
        for i, (x, length, width, height, direction) in enumerate([
            (-3.65, 2.3, .94, 2.26, -1), (-1.82, 2.65, .99, 3.47, 1),
            (.17, 2.78, 1.0, 4.04, 1), (2.37, 2.86, 1.03, 3.55, -1),
            (4.02, 1.88, .91, 2.15, -1),
        ]):
            sail(x + hall * .48, y, length, width, height * (1 - hall * .12), direction)
    fit_uniform_height(4.64)
    fit_span(12.2)


def draped_body(rings, material, segments=72):
    """Closed, lobed cloth surface with folds tapering towards the shoulders."""
    vertices = []
    for row, (z, cx, cy, rx, ry, pleat) in enumerate(rings):
        for i in range(segments):
            t = i * math.tau / segments
            fold = 1 + pleat * (math.cos(9*t + row*.42) + .35*math.cos(17*t - row*.51))
            vertices.append((cx + rx * fold * math.cos(t), cy + ry * fold * math.sin(t), z))
    faces = [(row*segments+i, row*segments+(i+1)%segments,
              (row+1)*segments+(i+1)%segments, (row+1)*segments+i)
             for row in range(len(rings)-1) for i in range(segments)]
    faces.extend([tuple(reversed(range(segments))), tuple(range(len(vertices)-segments,len(vertices)))])
    mesh = bpy.data.meshes.new("Pleated robe")
    mesh.from_pydata(vertices, [], faces)
    obj = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(SHARED_MATS[material])
    for face in mesh.polygons:
        face.use_smooth = len(face.vertices) == 4


def build_liberty():
    for base, top, width, material in ((0, .46, 4.71, "stone"), (.46, 1.08, 4.28, "sand"),
                                        (1.08, 2.25, 3.92, "stone"), (2.25, 8.98, 3.45, "sand"),
                                        (8.98, 9.36, 3.84, "stone"), (9.36, 9.65, 3.49, "sand")):
        box((width,width,top-base), (0,0,(base+top)/2), material)
    for x in (-1.40, 1.40):
        for y in (-1.40, 1.40):
            box((.28,.28,6.38),(x,y,5.66),"stone")
    draped_body([(9.65,0,0,1.18,.76,.11),(10.14,.05,0,1.12,.73,.12),
                 (11.15,-.18,0,.93,.68,.14),(12.48,-.07,0,.72,.60,.11),
                 (13.45,.05,0,.69,.57,.11),(14.32,.09,0,.82,.59,.09),
                 (14.94,.20,0,.96,.52,.06),(15.26,.20,0,.38,.36,.02)], "copper")
    uv_sphere(.43, (.16,0,15.30), "copper", scale=(.83,.84,1.24), segments=40)
    uv_sphere(.55, (.16,-.03,15.93), "copper", scale=(.84,.90,1.14), segments=48)
    uv_sphere(.13, (.16,-.50,15.94), "copper", scale=(.65,1.25,1.05), segments=24)
    for i in range(7):
        t = math.pi*(.13 + i*.125)
        start = (.16+.44*math.cos(t), -.035, 15.97+.44*math.sin(t))
        end = (.16+.96*math.cos(t), .035, 15.97+.96*math.sin(t))
        beam(start, end, .068, "copper")
    beam((.85,.04,14.76),(1.36,.05,16.40),.46,"copper")
    beam((1.36,.05,16.40),(1.56,.04,17.72),.30,"copper")
    cyl(.25,.18,.26,(1.56,.04,17.84),"copper",verts=32)
    dome_profile(1.56,.04,17.96,.22,.58,"gold")
    beam((-.61,0,14.60),(-.91,-.59,12.99),.44,"copper")
    beam((-.91,-.59,12.99),(-.92,-.75,13.81),.32,"copper")
    box((.82,.19,1.34),(-1.04,-.82,13.99),"copper",rot=(0,.22,-.11))
    fit_uniform_height(18.51)
    fit_span(4.71)


def build_elizabeth():
    box((2.62, 2.62, .55), (0, 0, .275), "stone")
    box((2.26, 2.26, 12.7), (0, 0, 6.62), "sand")
    for x in (-1.07, 1.07):
        for y in (-1.07, 1.07):
            box((.27, .27, 15.55), (x, y, 7.95), "stone")
            cyl(.16, .03, .65, (x, y, 16.0), "sand", verts=16)
    for z, width, h in ((2, 2.47, .16), (7.12, 2.43, .19), (11.5, 2.48, .17),
                        (13.13, 2.78, .25), (15.69, 3.0, .27), (16.4, 2.54, .24)):
        box((width, width, h), (0, 0, z), "stone")
    box((2.56, 2.56, 2.32), (0, 0, 14.36), "sand")
    box((2.08, 2.08, .73), (0, 0, 16.08), "dark")
    cyl(1.65, .43, 1.75, (0, 0, 17.34), "dark", verts=4, rot=(0, 0, math.pi/4))
    cyl(.44, .035, .99, (0, 0, 18.65), "dark", verts=4, rot=(0, 0, math.pi/4))
    cyl(.036, .015, .16, (0, 0, 19.12), "gold", verts=12)
    for side in range(4):
        angle = side * math.pi/2
        along = Vector((math.cos(angle), math.sin(angle), 0))
        outward = Vector((math.sin(angle), -math.cos(angle), 0))
        for z in (3.4, 5.44, 8.6, 10.35, 12.2):
            for x in (-.47, .47):
                loc = along*x + outward*1.136 + Vector((0, 0, z))
                box((.23, .04, .92), loc, "dark", rot=(0, 0, angle))
                box((.36, .077, .1), loc + Vector((0, 0, -.5)), "stone", rot=(0, 0, angle))
        face = outward*1.32 + Vector((0, 0, 14.54))
        rx = math.pi/2
        cyl(.84, .84, .078, face, "gold", verts=64, rot=(rx, 0, angle))
        cyl(.75, .75, .04, face + outward*.045, "white", verts=64, rot=(rx, 0, angle))
        for i in range(12):
            t = i * math.tau/12
            loc = face + outward*.074 + along*(.65*math.sin(t)) + Vector((0,0,.65*math.cos(t)))
            box((.035,.028,.085), loc, "dark", rot=(0,t,angle))
        hub = face + outward*.083
        beam(hub, hub + along*.26 + Vector((0,0,.46)), .038, "dark")
        beam(hub, hub - along*.36 + Vector((0,0,.054)), .036, "dark")
    fit_uniform_height(19.2)
    fit_span(3.0)


def build_christ():
    # 1:5 Art-Deco Christ the Redeemer (7.6 m tall, 5.6 m arm span)
    # Stepped granite pedestal & base chapel
    box((2.8, 2.8, 0.55), (0, 0, 0.275), "stone")
    box((2.2, 2.2, 0.85), (0, 0, 0.95), "stone")
    box((1.7, 1.7, 0.45), (0, 0, 1.58), "sand")
    # Draped Art-Deco robe torso with vertical sculpted pleats
    cyl(0.68, 0.50, 3.3, (0, 0, 3.45), "white", verts=20)
    for ang_deg in range(0, 360, 45):
        a = math.radians(ang_deg)
        cyl(0.11, 0.08, 3.15, (math.cos(a) * 0.54, math.sin(a) * 0.48, 3.42), "white", verts=8)
    # Broad shoulders, sloped cloak & outstretched arms with flared sleeves & palms
    box((1.45, 0.62, 0.72), (0, 0, 5.15), "white")
    for sx in (-1, 1):
        cyl(0.24, 0.14, 2.55, (sx * 1.55, 0, 5.20), "white", verts=12, rot=(0, math.pi / 2, 0))
        # Hanging sleeve drape below each arm
        box((1.55, 0.26, 0.42), (sx * 1.12, 0, 4.86), "white", rot=(0, sx * 0.14, 0))
        # Sculpted open hand
        box((0.32, 0.18, 0.12), (sx * 2.86, 0, 5.20), "white")
    # Slightly bowed sculpted head & neck
    cyl(0.22, 0.20, 0.36, (0, 0.04, 5.65), "white", verts=12)
    uv_sphere(0.36, (0, 0.09, 6.08), "white", scale=(0.88, 0.96, 1.15), segments=16)
    fit_uniform_height(7.6)


def build_niagara():
    # 82 m wide Horseshoe Niagara Falls replica with terraced basalt cliff, layered water curtains & mist foam
    segs = 22
    for i in range(segs):
        t0 = (i / segs) * 2.0 - 1.0  # -1..1
        x = t0 * 40.0
        # Horseshoe curve receding in the center
        curve_y = -6.5 * (1.0 - t0 * t0)
        h_var = 11.4 + 0.8 * math.sin(i * 1.7)
        # Terraced rocky cliff ledge
        box((4.4, 7.5, h_var), (x, curve_y - 3.2, h_var / 2), "rock", rot=(0, 0, t0 * 0.24))
        # Upper river lip spilling over
        box((4.2, 4.2, 0.7), (x, curve_y - 1.5, h_var + 0.1), "water", rot=(0, 0, t0 * 0.24))
        # Layered cascading waterfall curtain
        box((4.1, 1.1, h_var - 0.3), (x, curve_y + 0.85, (h_var - 0.3) / 2), "water", rot=(-0.12, 0, t0 * 0.24))
        # White frothy mist & plunge foam at base
        uv_sphere(1.9 + 0.35 * (i % 3), (x, curve_y + 2.4, 1.0), "white", scale=(1.35, 0.85, 0.65), segments=10)
    # Turquoise plunge lagoon pool
    box((82.0, 18.0, 0.55), (0, 6.5, 0.275), "water")


def build_angkor():
    # Angkor Wat (1:5): 3 concentric terraced Khmer stone galleries + 5 lotus-bud corbeled prang towers
    for tier, (half, z0, h) in enumerate(((8.0, 0.0, 1.35), (6.2, 1.35, 1.25), (4.4, 2.60, 1.20))):
        box((half * 2, half * 2, h), (0, 0, z0 + h / 2), "sand")
        # Outer gallery colonnade pillars
        for side in (-1, 1):
            for k in range(-3, 4):
                pos = k * (half * 0.27)
                cyl(0.14, 0.14, h * 0.9, (pos, side * (half - 0.22), z0 + h / 2), "stone", verts=8)
                cyl(0.14, 0.14, h * 0.9, (side * (half - 0.22), pos, z0 + h / 2), "stone", verts=8)
        # Front entrance gopura steps
        box((2.4 - tier * 0.3, 1.2, h), (0, half + 0.45, z0 + h / 2), "stone")
    # 5 sculpted Khmer lotus-bud prang towers (corbeled diminishing tiers)
    prangs = [
        (0.0, 0.0, 3.80, 9.0, 2.1),
        (-4.0, -4.0, 2.60, 5.6, 1.35),
        (4.0, -4.0, 2.60, 5.6, 1.35),
        (-4.0, 4.0, 2.60, 5.6, 1.35),
        (4.0, 4.0, 2.60, 5.6, 1.35),
    ]
    for px, py, base_z, ph, r0 in prangs:
        tiers = 7
        for j in range(tiers):
            f = j / tiers
            # Parabolic lotus-bud taper
            rad = r0 * (1.0 - (f ** 1.45) * 0.88)
            tz = base_z + f * ph
            th = ph / tiers * 1.12
            cyl(rad, rad * 0.86, th, (px, py, tz + th / 2), "sand", verts=8)
            # Corner antefix ornaments on each tier
            if j < tiers - 1:
                for cx in (-1, 1):
                    for cy in (-1, 1):
                        box((rad * 0.34, rad * 0.34, th * 0.72), (px + cx * rad * 0.65, py + cy * rad * 0.65, tz + th * 0.45), "stone")
        cyl(0.16, 0.03, 0.9, (px, py, base_z + ph + 0.35), "gold", verts=8)


def build_fuji():
    # Sculpted Mount Fuji (20 m tall): concave volcanic basalt cone + jagged snowcap + summit caldera
    rings = 14
    segs = 32
    base_r = 23.0
    top_r = 2.6
    h_max = 20.0
    # Lower volcanic basalt slopes (0..62% height)
    verts_b, faces_b = [], []
    verts_s, faces_s = [], []
    snow_start = 8
    for r_idx in range(rings + 1):
        t = r_idx / rings
        # Concave Fuji stratovolcano curve
        rad = base_r * ((1.0 - t) ** 1.38) + top_r * t
        z = h_max * t
        for s in range(segs):
            ang = (s / segs) * math.pi * 2
            ridge = 1.0 + 0.045 * math.sin(ang * 7.0 + t * 2.0) * (1.0 - t * 0.4)
            snow_dip = 0.06 * math.sin(ang * 9.0) if r_idx == snow_start else 0.0
            vx = math.cos(ang) * rad * ridge
            vy = math.sin(ang) * rad * ridge
            vz = max(0.0, z + snow_dip * h_max)
            if r_idx <= snow_start:
                verts_b.append((vx, vy, vz))
            if r_idx >= snow_start:
                verts_s.append((vx, vy, vz))
    # Crater depression at summit
    verts_s.append((0.0, 0.0, h_max - 1.15))
    crater_center = len(verts_s) - 1

    for r_idx in range(snow_start):
        for s in range(segs):
            sn = (s + 1) % segs
            a, b = r_idx * segs + s, r_idx * segs + sn
            c, d = (r_idx + 1) * segs + sn, (r_idx + 1) * segs + s
            faces_b.append((a, b, c, d))
    snow_rings = rings - snow_start
    for r_idx in range(snow_rings):
        for s in range(segs):
            sn = (s + 1) % segs
            a, b = r_idx * segs + s, r_idx * segs + sn
            c, d = (r_idx + 1) * segs + sn, (r_idx + 1) * segs + s
            faces_s.append((a, b, c, d))
    top_ring_off = snow_rings * segs
    for s in range(segs):
        sn = (s + 1) % segs
        faces_s.append((top_ring_off + s, top_ring_off + sn, crater_center))

    for name, vs, fs, mat_key in (("fuji-base", verts_b, faces_b, "rock"), ("fuji-snow", verts_s, faces_s, "white")):
        m = bpy.data.meshes.new(name)
        m.from_pydata(vs, [], fs)
        for p in m.polygons:
            p.use_smooth = True
        o = bpy.data.objects.new(name, m)
        bpy.context.collection.objects.link(o)
        o.data.materials.append(SHARED_MATS[mat_key])


def build_shwedagon():
    # Shwedagon Pagoda (1:5, 22.4 m tall): octagonal terraced base, inverted lotus bell dome, ringed spire, hti crown & 8 mini stupas
    cyl(5.4, 5.1, 1.6, (0, 0, 0.8), "stone", verts=8)
    cyl(4.6, 4.2, 1.4, (0, 0, 2.3), "gold", verts=8)
    cyl(3.8, 3.3, 1.2, (0, 0, 3.6), "gold", verts=8)
    # Inverted lotus bell dome (anda)
    cyl(3.2, 2.6, 2.8, (0, 0, 5.6), "gold", verts=24)
    cyl(2.6, 1.7, 3.2, (0, 0, 8.6), "gold", verts=24)
    # Ringed conical spire (chattravali)
    for k in range(7):
        z = 10.4 + k * 1.15
        r = 1.65 * (1.0 - k * 0.11)
        cyl(r, r * 0.85, 1.1, (0, 0, z + 0.55), "gold", verts=18)
    # Slender hti umbrella crown & diamond orb
    cyl(0.55, 0.14, 3.2, (0, 0, 19.9), "gold", verts=14)
    uv_sphere(0.28, (0, 0, 21.8), "white", segments=12)
    # 8 surrounding miniature golden stupas around the terrace
    for i in range(8):
        a = (i / 8) * math.pi * 2
        sx, sy = math.cos(a) * 4.5, math.sin(a) * 4.5
        cyl(0.55, 0.35, 1.4, (sx, sy, 2.3), "gold", verts=10)
        cyl(0.32, 0.04, 1.6, (sx, sy, 3.8), "gold", verts=10)
    fit_uniform_height(22.4)


def build_borobudur():
    # Borobudur (Java): 6 square stepped volcanic-basalt galleries + 4 cardinal stairs
    # + 3 circular terraces ringed by bell-shaped stupas + grand crowning central stupa.
    sq_tiers = [
        (12.2, 0.0, 0.82),
        (10.6, 0.82, 0.78),
        (9.1, 1.60, 0.74),
        (7.7, 2.34, 0.70),
        (6.4, 3.04, 0.64),
    ]
    for half, z0, h in sq_tiers:
        box((half * 2, half * 2, h), (0, 0, z0 + h / 2), "rock")
        # Perimeter balustrade cornice
        box((half * 2 + 0.24, half * 2 + 0.24, 0.14), (0, 0, z0 + h), "stone")
    # 4 cardinal staircases with arched Makara gateways
    for ang in (0, math.pi / 2, math.pi, 3 * math.pi / 2):
        ca, sa = math.cos(ang), math.sin(ang)
        for step in range(5):
            r = 11.4 - step * 1.45
            z = 0.42 + step * 0.74
            box((1.5, 1.8, 0.72), (ca * r, sa * r, z), "stone", rot=(0, 0, ang))
    # 3 circular upper terraces (Arupadhatu)
    circ_tiers = [(5.4, 3.68, 0.46, 16), (4.1, 4.14, 0.44, 12), (2.9, 4.58, 0.42, 8)]
    for rad, z0, h, n_stupas in circ_tiers:
        cyl(rad, rad * 0.98, h, (0, 0, z0 + h / 2), "stone", verts=28)
        sr = rad - 0.48
        for k in range(n_stupas):
            a = k * math.tau / n_stupas
            sx, sy = math.cos(a) * sr, math.sin(a) * sr
            cyl(0.28, 0.24, 0.36, (sx, sy, z0 + h + 0.18), "rock", verts=10)
            uv_sphere(0.24, (sx, sy, z0 + h + 0.40), "rock", scale=(1, 1, 1.1), segments=10)
            cyl(0.06, 0.02, 0.26, (sx, sy, z0 + h + 0.68), "rock", verts=6)
    # Grand central crowning bell stupa
    cyl(1.65, 1.45, 0.55, (0, 0, 5.26), "stone", verts=24)
    uv_sphere(1.32, (0, 0, 5.88), "rock", scale=(1.0, 1.0, 0.92), segments=20)
    cyl(0.32, 0.10, 1.15, (0, 0, 6.85), "stone", verts=10)


def build_harbour():
    # 1:15 of the 503 m span and 134 m crown: deck 33.5 m, crown 8.9 m above the ground.
    # The rise above the deck is only ~5.7 m, so this is a shallow arch, not a semicircle.
    span = 33.5
    spring = 3.27
    tube = 0.32
    rise = 8.93 - spring - tube
    box((span, 2.4, 0.4), (0, 0, spring - 0.15), "iron")
    box((2.0, 2.8, spring), (-span / 2 + 1.0, 0, spring / 2), "iron")
    box((2.0, 2.8, spring), (span / 2 - 1.0, 0, spring / 2), "iron")
    segs, rings = 28, 8
    verts, faces = [], []
    for i in range(segs + 1):
        x = (i / segs - 0.5) * span
        z = spring + rise * (1 - (x / (span / 2)) ** 2)
        for j in range(rings):
            ang = j / rings * math.pi * 2
            verts.append((x, math.cos(ang) * tube, z + math.sin(ang) * tube))
    for i in range(segs):
        for j in range(rings):
            a = i * rings + j
            b = i * rings + (j + 1) % rings
            c = (i + 1) * rings + (j + 1) % rings
            d = (i + 1) * rings + j
            faces.append((a, d, c, b))
    mesh = bpy.data.meshes.new("harbour-arch")
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new("harbour-arch", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(SHARED_MATS["iron"])


def build_moai():
    # Ahu Tongariki ceremonial stone platform + 5 authentic Easter Island Moai monoliths
    # with heavy overhanging brow ridge, long triangular nose, deep eye sockets & pukao topknots.
    box((9.6, 2.8, 0.62), (0, -0.1, 0.31), "stone")
    box((9.2, 2.3, 0.24), (0, -0.1, 0.72), "rock")
    specs = [(-3.5, 3.1, False), (-1.75, 3.55, True), (0.0, 4.05, True), (1.75, 3.4, False), (3.5, 2.95, False)]
    for x, h, has_pukao in specs:
        w = h * 0.32
        # Broad sloping torso & folded arms
        box((w * 1.18, w * 0.72, h * 0.44), (x, 0, 0.84 + h * 0.22), "rock")
        # Elongated chiseled rectangular-tapered Moai head
        head_z = 0.84 + h * 0.44 + h * 0.24
        box((w * 0.82, w * 0.68, h * 0.46), (x, 0.06, head_z), "rock", rot=(-0.06, 0, 0))
        # Heavy overhanging brow ridge
        box((w * 0.88, w * 0.24, h * 0.08), (x, 0.06 + w * 0.36, head_z + h * 0.12), "rock")
        # Iconic long flared triangular nose bridge
        box((w * 0.22, w * 0.30, h * 0.24), (x, 0.06 + w * 0.42, head_z - h * 0.01), "rock", rot=(-0.18, 0, 0))
        # Jutting chin & thin pursed lip ridge
        box((w * 0.62, w * 0.22, h * 0.07), (x, 0.06 + w * 0.36, head_z - h * 0.16), "rock")
        # Elongated carved ears on sides
        for sx in (-1, 1):
            box((w * 0.10, w * 0.18, h * 0.20), (x + sx * w * 0.44, 0.02, head_z - h * 0.02), "rock")
        if has_pukao:
            # Red scoria cylindrical pukao topknot
            cyl(w * 0.46, w * 0.42, h * 0.15, (x, 0.04, 0.84 + h * 0.94), "brick", verts=14)
            cyl(w * 0.22, w * 0.20, h * 0.06, (x, 0.04, 0.84 + h * 1.03), "brick", verts=12)


def build_stonehenge():
    # About 1:2. The real circle is ~33 m across and the trilithons are ~7 m.
    radius = 8.0
    for i in range(12):
        ang = i / 12 * math.pi * 2
        x, y = math.cos(ang) * radius, math.sin(ang) * radius
        box((0.7, 0.45, 3.6), (x, y, 1.8), "stone", rot=(0, 0, ang))
        if i % 2 == 0:
            ang2 = (i + 1) / 12 * math.pi * 2
            x2, y2 = math.cos(ang2) * radius, math.sin(ang2) * radius
            box((2.4, 0.45, 0.4), ((x + x2) / 2, (y + y2) / 2, 3.7), "stone", rot=(0, 0, ang))


def build_rushmore():
    # Mount Rushmore: layered rugged Black Hills granite cliff + talus scree slope
    # with 4 distinct presidential busts (Washington, Jefferson, Roosevelt, Lincoln).
    # Rugged granite mountain massif & talus base
    cyl(7.6, 5.2, 3.4, (0, -1.6, 1.7), "rock", verts=9)
    cyl(6.2, 4.4, 5.2, (-1.2, -1.8, 5.2), "rock", verts=8)
    cyl(5.8, 3.8, 4.8, (2.1, -1.7, 4.8), "rock", verts=8)
    box((12.4, 3.6, 5.6), (0, -0.7, 5.1), "rock")
    # 4 sculpted presidential relief busts (heights & angles staggered like real monument)
    presidents = [
        (-4.1, 1.25, 6.25, 0.08, True),   # Washington (proud collar, slightly higher)
        (-1.4, 1.32, 6.05, 0.16, False),  # Jefferson (angled left)
        (1.3, 1.15, 5.75, -0.05, False),  # Roosevelt (slightly recessed)
        (3.9, 1.28, 5.95, -0.14, True),   # Lincoln (tall jaw/beard)
    ]
    for px, py, pz, yaw, has_collar in presidents:
        # Head volume
        uv_sphere(1.02, (px, py, pz), "sand", scale=(0.86, 0.76, 1.18), segments=16)
        # Brow ridge
        box((1.15, 0.32, 0.24), (px, py + 0.62, pz + 0.32), "sand", rot=(0, 0, yaw))
        # Nose bridge
        box((0.26, 0.42, 0.52), (px, py + 0.74, pz + 0.04), "sand", rot=(-0.12, 0, yaw))
        # Jaw / chin
        box((0.82, 0.44, 0.42), (px, py + 0.50, pz - 0.68), "sand", rot=(0, 0, yaw))
        # Hairline / forehead crown
        uv_sphere(0.95, (px, py - 0.05, pz + 0.56), "stone", scale=(0.92, 0.78, 0.58), segments=12)
        if has_collar:
            box((1.75, 0.75, 0.95), (px, py - 0.12, pz - 1.45), "sand", rot=(0, 0, yaw))


def build_golden_gate():
    # 1:15 Golden Gate Bridge (85.3 m span, 15.1 m Art-Deco International Orange towers + catenary cables)
    span = 85.3
    tower_x = 24.0
    deck_z = 4.2
    tower_h = 15.1
    # Roadway deck + steel stiffening truss
    box((span, 2.8, 0.48), (0, 0, deck_z), "red")
    box((span, 2.4, 0.12), (0, 0, deck_z + 0.28), "dark")
    # Art-Deco twin-legged cross-braced towers
    for tx in (-tower_x, tower_x):
        box((2.4, 4.4, 1.6), (tx, 0, 0.8), "stone")  # concrete pier
        for sy in (-1.55, 1.55):
            box((1.05, 0.85, tower_h), (tx, sy, tower_h / 2), "red")
            box((0.75, 0.60, tower_h * 0.65), (tx, sy, tower_h * 0.68), "red")
        for sz in (6.5, 9.2, 11.8, 14.2):
            box((0.92, 3.2, 0.65), (tx, 0, sz), "red")
    # Parabolic catenary main suspension cables & vertical suspender ropes on both sides
    for sy in (-1.55, 1.55):
        segs = 28
        pts = []
        for i in range(segs + 1):
            x = -span / 2 + (i / segs) * span
            if abs(x) <= tower_x:
                u = x / tower_x
                z = deck_z + 0.9 + (tower_h - deck_z - 1.1) * (u * u)
            else:
                u = (abs(x) - tower_x) / (span / 2 - tower_x)
                z = (tower_h - 0.2) * (1.0 - u) + deck_z * u - 1.2 * u * (1.0 - u)
            pts.append((x, sy, z))
            # Vertical suspender cables
            if i % 2 == 1 and z > deck_z + 0.6:
                sh = z - deck_z
                cyl(0.045, 0.045, sh, (x, sy, deck_z + sh / 2), "red", verts=6)
        for i in range(segs):
            p0, p1 = Vector(pts[i]), Vector(pts[i + 1])
            dv = p1 - p0
            mid = (p0 + p1) * 0.5
            box((dv.length + 0.08, 0.18, 0.18), mid, "red", rot=(0, -math.atan2(dv.z, dv.x), 0))


def build_white_house():
    # 1:5 White House North Facade (10.2 m wide, 4.9 m tall): 6-column Ionic portico, pediment, window bays & balustrade
    box((10.2, 4.6, 3.7), (0, 0, 1.85), "white")
    box((10.5, 4.9, 0.24), (0, 0, 3.76), "white")  # cornice
    box((10.3, 4.7, 0.35), (0, 0, 4.02), "white")  # roof parapet balustrade
    # Projecting North Portico + 6 Ionic columns + triangular pediment
    box((3.8, 1.6, 0.35), (0, 2.9, 0.175), "stone")
    for cx in (-1.55, -0.93, -0.31, 0.31, 0.93, 1.55):
        cyl(0.11, 0.10, 3.2, (cx, 3.45, 1.95), "white", verts=12)
    box((3.9, 1.65, 0.28), (0, 2.9, 3.66), "white")
    # Triangular pediment roof over portico
    for k in range(5):
        w = 3.8 - k * 0.72
        box((w, 1.6, 0.22), (0, 2.9, 3.88 + k * 0.20), "white")
    # Recessed dark window bays across both floors
    for wy in (1.25, 2.65):
        for wx in (-4.1, -3.1, -2.1, 2.1, 3.1, 4.1):
            box((0.46, 0.10, 0.78), (wx, 2.31, wy), "dark")
            box((0.46, 0.10, 0.78), (wx, -2.31, wy), "dark")


def build_tower_bridge():
    # 1:5 London Tower Bridge (48 m long, 13 m Victorian Gothic twin towers + upper walkways + suspension chains)
    box((48.0, 3.4, 0.65), (0, 0, 3.2), "stone")
    box((48.0, 2.8, 0.12), (0, 0, 3.56), "dark")
    # Twin upper steel walkways
    for sy in (-1.1, 1.1):
        box((28.0, 0.55, 0.55), (0, sy, 10.6), "iron")
    # Twin Victorian Gothic towers with 4 corner turrets & steep slate pyramid roofs
    for tx in (-13.5, 13.5):
        box((4.4, 4.6, 3.2), (tx, 0, 1.6), "stone")  # river pier
        box((3.4, 3.6, 8.6), (tx, 0, 7.5), "sand")
        # Steep Gothic slate roof
        cyl(2.4, 0.15, 2.2, (tx, 0, 12.6), "dark", verts=4, rot=(0, 0, math.pi / 4))
        # 4 pointed corner turrets
        for cx in (-1.55, 1.55):
            for cy in (-1.65, 1.65):
                cyl(0.42, 0.40, 8.8, (tx + cx, cy, 7.6), "sand", verts=10)
                cyl(0.46, 0.05, 1.4, (tx + cx, cy, 12.6), "dark", verts=10)
        # Suspension chain arcs on outer approaches
        for sy in (-1.45, 1.45):
            outer_x = tx + (10.5 if tx > 0 else -10.5)
            segs = 8
            for i in range(segs):
                u0, u1 = i / segs, (i + 1) / segs
                x0 = tx + (outer_x - tx) * u0
                x1 = tx + (outer_x - tx) * u1
                z0 = 10.2 * (1.0 - u0) ** 1.35 + 3.5
                z1 = 10.2 * (1.0 - u1) ** 1.35 + 3.5
                p0, p1 = Vector((x0, sy, z0)), Vector((x1, sy, z1))
                dv = p1 - p0
                box((dv.length + 0.06, 0.16, 0.16), (p0 + p1) * 0.5, "iron", rot=(0, -math.atan2(dv.z, dv.x), 0))


def build_notre_dame():
    # 1:5 Notre-Dame de Paris (25.6 m nave, 13.8 m twin Gothic bell towers, Rose Window, flying buttresses & flèche spire)
    # Nave & pitched roof
    box((18.0, 8.2, 6.2), (2.2, 0, 3.1), "sand")
    cyl(5.6, 5.6, 17.6, (2.2, 0, 6.2), "dark", verts=3, rot=(0, math.pi / 2, 0))
    # Flying buttresses along both flanks
    for bx in (-4.5, -1.5, 1.5, 4.5, 7.5):
        for sy in (-4.8, 4.8):
            box((0.55, 1.6, 5.4), (bx, sy, 2.7), "sand")
            box((0.35, 1.8, 0.45), (bx, sy * 0.86, 5.1), "sand", rot=(sy * 0.08, 0, 0))
    # West facade & twin square bell towers
    box((3.8, 9.2, 8.4), (-8.4, 0, 4.2), "sand")
    for sy in (-3.0, 3.0):
        box((3.4, 3.1, 13.8), (-8.4, sy, 6.9), "sand")
        # Belfry louvred arch openings
        box((0.25, 1.3, 3.2), (-10.15, sy, 10.6), "dark")
    # 3 recessed Gothic portals on west facade
    for sy in (-2.9, 0.0, 2.9):
        box((0.35, 1.6, 2.8), (-10.28, sy, 1.4), "dark")
    # Iconic circular Rose Window
    cyl(1.45, 1.45, 0.35, (-10.22, 0, 6.2), "dark", verts=20, rot=(0, math.pi / 2, 0))
    cyl(1.15, 1.15, 0.38, (-10.24, 0, 6.2), "water", verts=16, rot=(0, math.pi / 2, 0))
    # Slender central flèche spire
    cyl(0.52, 0.06, 7.4, (2.0, 0, 11.4), "dark", verts=8)


def build_matterhorn():
    # Iconic Matterhorn alpine horn: twisted 4-ridge pyramidal granite peak
    # with concave rock faces, curved summit hook & draped glacier snowfields.
    bm_rock = bmesh.new()
    bm_snow = bmesh.new()
    rings = [
        (0.0, 11.8, 0.0, 0.0, 0.0),
        (3.5, 9.6, 0.2, 0.1, 0.08),
        (7.5, 7.2, 0.5, 0.2, 0.15),
        (12.0, 5.0, 0.9, 0.1, 0.22),
        (16.5, 3.1, 1.3, -0.1, 0.28),
        (20.5, 1.5, 1.7, -0.2, 0.34),
        (24.0, 0.18, 2.2, -0.25, 0.38),
    ]
    n_seg = 16
    prev_ring = None
    for z, rad, ox, oy, twist in rings:
        ring = []
        for i in range(n_seg):
            ang = i * math.tau / n_seg + twist
            # 4 sharp alpine arete ridges (every 90 deg) with concave gullies between
            ridge = 1.0 + 0.24 * math.cos(4 * (ang - twist))
            r = rad * ridge
            v = bm_rock.verts.new((ox + math.cos(ang) * r, oy + math.sin(ang) * r, z))
            ring.append(v)
        if prev_ring is not None:
            for i in range(n_seg):
                ni = (i + 1) % n_seg
                bm_rock.faces.new((prev_ring[i], prev_ring[ni], ring[ni], ring[i]))
        prev_ring = ring
    bm_rock.faces.new(prev_ring)
    mesh_r = bpy.data.meshes.new("MatterhornRock")
    bm_rock.normal_update()
    bm_rock.to_mesh(mesh_r)
    bm_rock.free()
    mesh_r.materials.append(SHARED_MATS["rock"])
    obj_r = bpy.data.objects.new("MatterhornRock", mesh_r)
    bpy.context.collection.objects.link(obj_r)

    # Draped snowfields on upper horn & lower glacier aprons
    prev_s = None
    for z, rad, ox, oy, twist in rings[2:]:
        ring = []
        for i in range(n_seg):
            ang = i * math.tau / n_seg + twist
            # Snow fills gullies & clings slightly outside rock on sunlit faces
            gully = 1.03 + 0.18 * math.cos(4 * (ang - twist)) + (0.06 if math.sin(ang) > -0.2 else -0.04)
            r = rad * gully
            v = bm_snow.verts.new((ox + math.cos(ang) * r, oy + math.sin(ang) * r, z + 0.12))
            ring.append(v)
        if prev_s is not None:
            for i in range(n_seg):
                ni = (i + 1) % n_seg
                bm_snow.faces.new((prev_s[i], prev_s[ni], ring[ni], ring[i]))
        prev_s = ring
    bm_snow.faces.new(prev_s)
    mesh_s = bpy.data.meshes.new("MatterhornSnow")
    bm_snow.normal_update()
    bm_snow.to_mesh(mesh_s)
    bm_snow.free()
    mesh_s.materials.append(SHARED_MATS["white"])
    obj_s = bpy.data.objects.new("MatterhornSnow", mesh_s)
    bpy.context.collection.objects.link(obj_s)
    fit_uniform_height(24.0)


def build_abu():
    # Great Temple of Abu Simbel: sloped rock-cut Nubian sandstone cliff facade,
    # cavetto cornice + frieze, dark central doorway & 4 colossal seated Ramesses II statues.
    # Sloped rock-cut cliff backing
    box((7.2, 2.8, 5.8), (0, -0.9, 2.9), "sand", rot=(-0.10, 0, 0))
    # Cavetto cornice & top baboon frieze bar
    box((7.0, 0.9, 0.42), (0, 0.45, 5.65), "sand")
    box((6.8, 0.5, 0.36), (0, 0.55, 5.95), "gold")
    # Dark recessed central sanctuary portal + statue of Ra-Horakhty above door
    box((1.25, 0.7, 2.2), (0, 0.52, 1.1), "dark")
    box((0.55, 0.35, 1.05), (0, 0.72, 3.05), "gold")
    # 4 colossal seated Ramesses II statues (2 left, 2 right)
    for x in (-2.55, -1.05, 1.05, 2.55):
        # Throne seat & legs/feet
        box((1.18, 1.35, 1.55), (x, 1.05, 0.78), "sand")
        for dx in (-0.28, 0.28):
            box((0.34, 0.65, 1.15), (x + dx, 1.62, 0.65), "sand")
        # Torso & broad shoulders
        box((1.08, 0.78, 1.55), (x, 0.88, 2.30), "sand")
        # Pharaoh head + Nemes headdress + tall Double Crown of Upper & Lower Egypt
        uv_sphere(0.42, (x, 1.02, 3.42), "sand", scale=(0.88, 0.92, 1.05), segments=14)
        box((0.96, 0.58, 0.72), (x, 0.92, 3.42), "gold")
        cyl(0.28, 0.16, 0.78, (x, 0.96, 4.18), "sand", verts=12)


def build_louvre():
    # Iconic Shenzhen Window of the World Metro Entrance Glass Pyramid (14 m base, 9 m tall):
    # Granite reflecting pool surround + stainless-steel diamond spaceframe mullions + reflective glass facets!
    half = 7.0
    h = 9.0
    # Surrounding stone plaza curb & shallow reflecting pool
    box((16.8, 16.8, 0.28), (0, 0, 0.14), "stone")
    box((15.6, 15.6, 0.32), (0, 0, 0.18), "water")
    # Glass pyramid core
    mesh = bpy.data.meshes.new("louvre-glass")
    verts = [(-half, -half, 0.25), (half, -half, 0.25), (half, half, 0.25), (-half, half, 0.25), (0, 0, h)]
    faces = [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)]
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new("louvre-glass", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(SHARED_MATS["water"])
    # Crisp steel diamond spaceframe ribs along all 4 sloped faces & 4 corner arrises
    corners = [Vector((-half, -half, 0.25)), Vector((half, -half, 0.25)), Vector((half, half, 0.25)), Vector((-half, half, 0.25))]
    apex = Vector((0, 0, h))
    def add_strut(p0, p1, thick=0.11):
        dv = p1 - p0
        mid = (p0 + p1) * 0.5
        cyl(thick, thick, dv.length, mid, "iron", verts=6,
            rot=dv.to_track_quat('Z', 'Y').to_euler())
    for c in corners:
        add_strut(c, apex, 0.16)
    # Horizontal & diagonal diamond steel mullions on every face
    n_div = 6
    for side in range(4):
        c0, c1 = corners[side], corners[(side + 1) % 4]
        for k in range(1, n_div):
            t = k / n_div
            add_strut(c0.lerp(apex, t), c1.lerp(apex, t), 0.08)
            add_strut(c0.lerp(c1, t), c0.lerp(apex, 1.0 - t), 0.065)
            add_strut(c0.lerp(c1, t), c1.lerp(apex, t), 0.065)
    # Recessed metro entrance portal on front face
    box((3.2, 0.5, 2.4), (0, -half + 0.4, 1.45), "dark")


def build_stage():
    # World Plaza Global Stage (72 m amphitheater bowl): tiered seating steps, circular stage, gilded proscenium arch & globe!
    # Stepped amphitheater tiers
    for k in range(5):
        r_out = 36.0 - k * 1.8
        z_h = 1.4 + k * 1.15
        cyl(r_out, r_out - 0.4, 1.2, (0, 0, z_h), "stone", verts=40)
    # Central sunken performance plaza & raised circular main stage
    cyl(25.5, 25.5, 0.45, (0, 0, 0.225), "sand", verts=40)
    cyl(14.5, 15.2, 1.2, (0, 0, 0.85), "stone", verts=32)
    # Grand gilded proscenium arch canopy behind stage
    for sx in (-1, 1):
        box((2.2, 2.6, 10.5), (sx * 13.5, -12.0, 5.25), "white")
    segs = 16
    for i in range(segs):
        a0 = math.pi * (i / segs)
        a1 = math.pi * ((i + 1) / segs)
        p0 = Vector((math.cos(a0) * 13.5, -12.0, 9.5 + math.sin(a0) * 6.5))
        p1 = Vector((math.cos(a1) * 13.5, -12.0, 9.5 + math.sin(a1) * 6.5))
        dv = p1 - p0
        box((dv.length + 0.15, 2.2, 0.9), (p0 + p1) * 0.5, "gold", rot=(0, -math.atan2(dv.z, dv.x), 0))
    # Iconic World Globe sculpture crowning the stage backdrop
    uv_sphere(2.8, (0, -12.0, 18.2), "gold", segments=18)


def build_tokyo():
    # 1:15 Tokyo Tower (22.2 m tall, red-and-white lattice steel tower + Main Deck + Top Deck + broadcast antenna)
    # 4 flared curved legs tapering upward
    for sx in (-1, 1):
        for sy in (-1, 1):
            p0 = Vector((sx * 3.1, sy * 3.1, 0.0))
            p1 = Vector((sx * 1.4, sy * 1.4, 9.2))
            p2 = Vector((sx * 0.65, sy * 0.65, 16.0))
            for a, b, mat in ((p0, p1, "red"), (p1, p2, "white")):
                dv = b - a
                cyl(0.24, 0.18, dv.length, (a + b) * 0.5, mat, verts=8,
                    rot=dv.to_track_quat('Z', 'Y').to_euler())
    # Alternating red & white lattice rings + Main Deck & Top Deck observatories
    for z, w, mat in ((2.6, 5.2, "white"), (5.6, 4.1, "red"), (12.2, 2.2, "red"), (15.2, 1.5, "white")):
        box((w, w, 0.28), (0, 0, z), mat)
    box((3.8, 3.8, 1.45), (0, 0, 9.2), "white")  # Main Deck observatory
    box((3.9, 3.9, 0.55), (0, 0, 9.2), "dark")   # Observatory glass band
    box((1.9, 1.9, 0.95), (0, 0, 15.8), "red")   # Top Deck pod
    cyl(0.32, 0.05, 6.2, (0, 0, 19.1), "white", verts=10)


def build_imperial():
    # Tokyo Imperial Palace: iconic Nijubashi double-arched stone bridge over moat
    # + battered Edo castle stone wall + white plastered Fushimi Yagura watchtower.
    # Moat water basin
    box((16.0, 9.0, 0.18), (0, 0.5, 0.09), "water")
    # Iconic Nijubashi double-arched stone bridge in foreground
    box((12.4, 2.0, 0.35), (0, 2.8, 1.55), "stone")
    for sx in (-4.8, 0.0, 4.8):
        box((1.35, 2.2, 1.55), (sx, 2.8, 0.78), "stone")
    # Curved stone arch soffits
    for ax in (-2.4, 2.4):
        for k in range(-4, 5):
            ang = k / 4.0 * 1.1
            box((0.65, 2.05, 0.25), (ax + math.sin(ang) * 1.65, 2.8, 0.85 + math.cos(ang) * 0.65), "stone")
    # Ornate bronze bridge railings & lamp posts
    for sx in (-4.8, 0.0, 4.8):
        cyl(0.08, 0.06, 0.95, (sx, 3.7, 2.15), "dark", verts=8)
        uv_sphere(0.14, (sx, 3.7, 2.68), "gold", segments=8)
    # Battered Edo castle stone wall behind moat
    box((15.4, 4.6, 2.25), (0, -1.5, 1.12), "stone")
    # Main white-plastered Chowa-den / Fushimi Yagura watchtower with double-tier curved dark eaves
    box((11.0, 3.8, 1.55), (0, -1.6, 3.0), "white")
    cyl(7.6, 6.2, 0.42, (0, -1.6, 3.92), "dark", verts=4, rot=(0, 0, math.pi / 4))
    box((5.6, 3.0, 1.15), (0, -1.6, 4.65), "white")
    cyl(4.4, 3.2, 0.40, (0, -1.6, 5.38), "dark", verts=4, rot=(0, 0, math.pi / 4))
    box((2.4, 0.32, 0.32), (0, -1.6, 5.65), "gold")


def build_torii():
    # 1:2 Itsukushima Ryobu-Torii (8.3 m tall, 12.1 m curved kasagi lintel + 4 flanking support legs!)
    for sx in (-1, 1):
        # Main vermilion pillar + stone water plinth
        cyl(0.55, 0.50, 0.9, (sx * 4.6, 0, 0.45), "dark", verts=14)
        cyl(0.42, 0.36, 7.3, (sx * 4.6, 0, 4.1), "red", verts=14)
        # Distinctive Ryobu-Torii flanking legs (front & back of each main pillar)
        for sy in (-1.35, 1.35):
            cyl(0.24, 0.22, 4.2, (sx * 4.6, sy, 2.1), "red", verts=10)
            box((0.28, 1.5, 0.32), (sx * 4.6, sy * 0.5, 3.9), "red")
            box((0.7, 0.7, 0.24), (sx * 4.6, sy, 4.28), "dark")
    # Lower nuki tie-beam + central name tablet (gakuzuka)
    box((11.0, 0.42, 0.48), (0, 0, 6.55), "red")
    box((0.95, 0.52, 1.25), (0, 0, 7.25), "dark")
    # Curved upward-sweeping kasagi top beam with dark roof cap
    for k in range(-5, 6):
        x = k * 1.12
        lift = (abs(k) / 5.0) ** 2.2 * 0.55
        tilt = (k / 5.0) * 0.16
        box((1.22, 0.78, 0.52), (x, 0, 7.75 + lift), "red", rot=(0, -tilt, 0))
        box((1.26, 0.92, 0.22), (x, 0, 8.08 + lift), "dark", rot=(0, -tilt, 0))


def build_himeji():
    # 1:5 Himeji Castle Main Keep (9.3 m): sloped battered stone fortress base + 5-tiered white keep + curved dark eaves & gables
    # Battered ishigaki stone foundation
    cyl(5.6, 4.6, 2.3, (0, 0, 1.15), "stone", verts=4, rot=(0, 0, math.pi / 4))
    tiers = [
        (6.4, 2.3, 1.65, 7.9),
        (5.2, 4.1, 1.50, 6.5),
        (4.0, 5.7, 1.35, 5.2),
        (2.8, 7.1, 1.25, 3.9),
    ]
    for w, z0, h, rw in tiers:
        box((w, w * 0.85, h), (0, 0, z0 + h / 2), "white")
        # Curved flared dark-tiled eave skirt
        cyl(rw * 0.74, w * 0.62, 0.42, (0, 0, z0 + h + 0.12), "dark", verts=4, rot=(0, 0, math.pi / 4))
        # Iconic white triangular chidori-hafu gable on front face
        box((w * 0.48, 0.35, 0.58), (0, w * 0.44, z0 + h + 0.22), "white")
    # Top ridge & twin golden shachihoko finials
    box((2.6, 0.45, 0.45), (0, 0, 8.85), "dark")
    for sx in (-1.1, 1.1):
        cyl(0.14, 0.04, 0.55, (sx, 0, 9.22), "gold", verts=8)


def build_merlion():
    # Singapore Merlion (8.6 m): wave-crested concrete pedestal, S-curved scaly fish body,
    # sculpted roaring lion head with radiating mane + graceful parabolic water spray arc!
    # Circular waterfront splash basin & tiered wave pedestal
    cyl(2.6, 2.8, 0.36, (0, 1.0, 0.18), "water", verts=24)
    cyl(1.9, 2.2, 1.05, (0, -0.35, 0.52), "stone", verts=18)
    # S-curved fish tail & arched scaly torso rising from waves
    spine = [
        (0, -1.35, 1.15, 0.82),
        (0, -0.85, 1.75, 0.96),
        (0, -0.35, 2.55, 1.08),
        (0, -0.05, 3.55, 1.05),
        (0, 0.22, 4.65, 0.98),
        (0, 0.42, 5.75, 0.92),
    ]
    for x, y, z, r in spine:
        uv_sphere(r, (x, y, z), "white", scale=(0.88, 1.05, 1.15), segments=14)
    # Flared mermaid tail fin curling up at back
    box((1.55, 0.32, 1.05), (0, -1.75, 1.45), "white", rot=(0.45, 0, 0))
    # Sculpted roaring lion head & radiating layered mane
    uv_sphere(1.08, (0, 0.35, 6.65), "white", scale=(1.12, 0.95, 1.18), segments=16)
    uv_sphere(0.76, (0, 1.02, 6.72), "white", scale=(0.86, 0.98, 0.85), segments=14)
    # Upper snout & lower open jaw
    box((0.68, 0.72, 0.34), (0, 1.48, 6.86), "white")
    box((0.58, 0.62, 0.24), (0, 1.42, 6.38), "white", rot=(0.24, 0, 0))
    # Graceful parabolic water jet arcing forward into splash basin
    for k in range(14):
        t = k / 13.0
        wy = 1.72 + t * 2.45
        wz = 6.62 + 0.55 * t - 6.6 * (t ** 2)
        r = 0.14 + 0.08 * t
        uv_sphere(r, (0, wy, max(0.35, wz)), "water", scale=(0.85, 1.35, 0.85), segments=8)
    fit_uniform_height(8.6)


def build_peter():
    # 1:10 St. Peter's Basilica (11.5 m wide facade, 13.7 m Michelangelo ribbed dome + colonnaded drum + lantern)
    # Travertine facade + Corinthian pilasters + central triangular pediment
    box((11.5, 5.4, 4.7), (0, -0.4, 2.35), "sand")
    box((11.8, 5.7, 0.28), (0, -0.4, 4.82), "white")
    for px in (-4.8, -3.4, -2.0, -0.7, 0.7, 2.0, 3.4, 4.8):
        cyl(0.20, 0.19, 4.5, (px, 2.38, 2.25), "white", verts=10)
    for k in range(5):
        box((4.4 - k * 0.85, 0.5, 0.26), (0, 2.32, 4.96 + k * 0.24), "white")
    # Colonnaded cylindrical drum supporting Michelangelo's grand dome
    cyl(2.85, 2.85, 2.4, (0, -0.2, 6.0), "sand", verts=24)
    for i in range(16):
        a = (i / 16) * math.pi * 2
        cyl(0.14, 0.14, 2.2, (math.cos(a) * 2.95, -0.2 + math.sin(a) * 2.95, 6.0), "white", verts=8)
    # Ribbed grand dome
    uv_sphere(2.75, (0, -0.2, 7.4), "sand", scale=(1.0, 1.0, 1.05), segments=24)
    for i in range(12):
        a = (i / 12) * math.pi * 2
        cyl(0.09, 0.06, 2.9, (math.cos(a) * 1.85, -0.2 + math.sin(a) * 1.85, 8.7), "white", verts=6,
            rot=(math.sin(a) * 0.52, -math.cos(a) * 0.52, 0))
    # Lantern cupola & golden cross spire
    cyl(0.58, 0.52, 2.1, (0, -0.2, 11.2), "white", verts=12)
    cyl(0.55, 0.08, 0.9, (0, -0.2, 12.6), "sand", verts=12)
    cyl(0.08, 0.03, 1.1, (0, -0.2, 13.45), "gold", verts=6)


def build_cologne():
    # Cologne Cathedral (1:10): Gothic Latin-cross nave, steep gabled roof, flying buttresses,
    # 3 deep pointed portals & twin soaring 15.7m openwork Gothic tracery spires!
    # Main nave + transept cross
    box((11.8, 4.8, 4.6), (0, -1.2, 2.3), "stone")
    box((4.6, 8.2, 4.4), (-1.2, -1.2, 2.2), "stone")
    # Steep pitched Gothic roof over nave & transept
    cyl(3.2, 0.2, 11.6, (0, -1.2, 5.45), "dark", verts=3, rot=(0, math.pi / 2, 0))
    # Flying buttresses along both sides of nave
    for bx in (-4.4, -2.6, -0.8, 1.0, 2.8):
        for sy in (-1, 1):
            box((0.36, 0.72, 4.2), (bx, -1.2 + sy * 2.95, 2.1), "stone")
            box((0.26, 0.95, 0.28), (bx, -1.2 + sy * 2.45, 3.8), "stone", rot=(sy * 0.45, 0, 0))
            cyl(0.18, 0.03, 0.95, (bx, -1.2 + sy * 2.95, 4.65), "stone", verts=6)
    # West facade with 3 pointed Gothic portals & rose gable
    box((7.4, 1.8, 5.6), (0, 3.6, 2.8), "stone")
    for px in (-2.0, 0.0, 2.0):
        box((1.15, 0.42, 2.4), (px, 4.55, 1.2), "dark")
    # Twin iconic soaring Gothic openwork spires (15.7 m!)
    for sx in (-2.25, 2.25):
        box((2.4, 2.4, 6.4), (sx, 3.5, 3.2), "stone")
        box((2.05, 2.05, 3.8), (sx, 3.5, 8.2), "stone")
        # 4 corner Gothic pinnacles at spire transition
        for cx in (-0.88, 0.88):
            for cy in (-0.88, 0.88):
                cyl(0.22, 0.03, 2.1, (sx + cx, 3.5 + cy, 10.9), "stone", verts=6)
        # Tall slender octagonal openwork spire + finial cross
        cyl(0.96, 0.06, 5.4, (sx, 3.5, 12.8), "dark", verts=8)
        cyl(0.10, 0.03, 0.75, (sx, 3.5, 15.65), "gold", verts=6)


def build_kremlin():
    # Moscow Kremlin Spasskaya Tower (71m at 1:5 = 14.2m): red brick crenellated wall,
    # square brick clock tower with white Gothic arches, black/gold clock dials,
    # octagonal green tent-roof spire & glowing ruby-red Kremlin star!
    # Red brick Kremlin curtain wall with swallowtail battlements (merlons)
    box((16.0, 1.4, 3.2), (0, -0.3, 1.6), "brick")
    for mx in range(-7, 8):
        box((0.55, 1.48, 0.62), (mx * 1.05, -0.3, 3.5), "brick")
    for x in (-7.4, 7.4):
        box((1.9, 2.0, 4.6), (x, -0.2, 2.3), "brick")
        cyl(1.15, 0.12, 2.2, (x, -0.2, 5.7), "green", verts=8)
    # Main Spasskaya square red-brick lower shaft + arched gate
    box((3.6, 3.6, 6.2), (0, 0.3, 3.1), "brick")
    box((1.35, 3.72, 2.4), (0, 0.3, 1.2), "dark")
    # White stone Gothic decorative fretwork collar & corner turrets
    box((3.85, 3.85, 0.55), (0, 0.3, 6.35), "white")
    for cx in (-1.55, 1.55):
        for cy in (-1.55, 1.55):
            cyl(0.28, 0.06, 1.6, (cx, 0.3 + cy, 7.2), "white", verts=6)
    # Clock tier (Kuranty) with 4 iconic black & gold circular dials
    box((2.75, 2.75, 2.25), (0, 0.3, 7.6), "brick")
    for ang in (0, math.pi / 2, math.pi, 3 * math.pi / 2):
        ca, sa = math.cos(ang), math.sin(ang)
        cyl(0.82, 0.82, 0.12, (ca * 1.40, 0.3 + sa * 1.40, 7.65), "dark", verts=16, rot=(math.pi / 2, 0, ang - math.pi / 2))
        cyl(0.68, 0.68, 0.14, (ca * 1.42, 0.3 + sa * 1.42, 7.65), "gold", verts=16, rot=(math.pi / 2, 0, ang - math.pi / 2))
    # Octagonal belfry lantern & green tiled tent-roof spire
    cyl(1.38, 1.28, 1.25, (0, 0.3, 9.35), "white", verts=8)
    cyl(1.22, 0.16, 3.15, (0, 0.3, 11.55), "green", verts=8)
    # Glowing ruby-red 5-pointed Kremlin star at summit
    cyl(0.12, 0.08, 0.55, (0, 0.3, 13.3), "gold", verts=6)
    for k in range(5):
        a = k * math.tau / 5.0
        box((0.28, 0.14, 0.72), (math.sin(a) * 0.24, 0.3, 13.82 + math.cos(a) * 0.24), "red", rot=(0, a, 0))


def build_winter():
    # St. Petersburg Winter Palace (Hermitage): Baroque turquoise-green & white facade,
    # 2-tier white Corinthian colonnade, central arched pediment & rooftop urns/statues.
    box((26.4, 4.6, 2.55), (0, 0, 1.28), "green")
    # Crisp white horizontal entablature cornices (2 stories)
    box((26.8, 4.85, 0.22), (0, 0, 1.28), "white")
    box((27.0, 4.95, 0.28), (0, 0, 2.66), "white")
    # Central projecting Baroque pavilion + side pavilions
    for px, pw in ((-11.2, 4.4), (0.0, 5.2), (11.2, 4.4)):
        box((pw, 5.15, 2.85), (px, 0.1, 1.42), "green")
        box((pw + 0.3, 5.3, 0.24), (px, 0.1, 2.92), "white")
    # Central curved Baroque pediment & triple triumphal archway
    uv_sphere(1.6, (0, 2.55, 3.0), "white", scale=(1.35, 0.22, 0.45), segments=14)
    for ax in (-1.2, 0.0, 1.2):
        box((0.72, 0.35, 1.35), (ax, 2.55, 0.68), "dark")
    # Rhythm of white Baroque pilasters/columns & rooftop urns across entire facade
    for i in range(-12, 13):
        x = i * 1.05
        cyl(0.11, 0.11, 2.45, (x, 2.42, 1.25), "white", verts=8)
        if i % 2 == 0:
            cyl(0.12, 0.08, 0.42, (x, 2.42, 3.02), "white", verts=8)


def build_versailles():
    # Palace of Versailles: U-shaped Cour d'Honneur golden courtyard, classical limestone wings,
    # dark mansard roofs, gilded central clock pediment & Royal Gate.
    # Marble forecourt & golden Royal Gate
    box((32.4, 10.2, 0.16), (0, 1.8, 0.08), "stone")
    box((16.0, 0.16, 0.85), (0, 6.6, 0.48), "gold")
    # Central Corps de Logis + left & right projecting U-wings
    box((32.0, 4.4, 2.15), (0, -1.2, 1.08), "sand")
    box((32.6, 4.8, 0.35), (0, -1.2, 2.32), "dark")
    for sx in (-12.5, 12.5):
        box((6.8, 6.2, 2.05), (sx, 2.8, 1.02), "sand")
        box((7.2, 6.6, 0.32), (sx, 2.8, 2.20), "dark")
    # Central Marble Court pavilion with gilded mansard dome & clock pediment
    box((7.4, 5.2, 2.55), (0, -0.6, 1.28), "sand")
    box((7.8, 5.5, 0.55), (0, -0.6, 2.80), "dark")
    box((4.4, 3.6, 0.36), (0, -0.6, 3.16), "gold")
    # Classical colonnade rhythm along garden/court facade
    for i in range(-14, 15, 2):
        cyl(0.11, 0.11, 1.95, (i * 1.05, 1.05, 1.05), "white", verts=8)


def build_buckingham():
    # Buckingham Palace East Front: neoclassical limestone facade, 3 projecting colonnaded
    # portico bays with pediments, central royal balcony & forecourt wrought-iron fence.
    box((18.2, 4.8, 3.35), (0, -0.4, 1.68), "stone")
    # Top balustraded cornice & mansard attic
    box((18.6, 5.1, 0.38), (0, -0.4, 3.52), "stone")
    box((17.4, 4.0, 0.45), (0, -0.4, 3.90), "dark")
    # 3 projecting neoclassical bays (left, center with pediment & royal balcony, right)
    for bx, bw, bh in ((-7.2, 3.4, 3.65), (0.0, 4.2, 3.85), (7.2, 3.4, 3.65)):
        box((bw, 1.35, bh), (bx, 2.35, bh / 2), "stone")
        for c in (-1.1, -0.36, 0.36, 1.1):
            cyl(0.12, 0.12, 2.8, (bx + c, 3.05, 1.65), "white", verts=8)
    # Central triangular pediment & royal flagstaff
    cyl(1.85, 0.15, 0.72, (0, 2.55, 4.05), "stone", verts=3, rot=(math.pi / 2, 0, 0))
    cyl(0.05, 0.04, 1.25, (0, 2.4, 4.65), "gold", verts=6)
    # Forecourt iron fence + golden gates
    box((18.4, 0.12, 0.72), (0, 4.6, 0.36), "dark")
    box((3.2, 0.18, 0.92), (0, 4.6, 0.46), "gold")


def build_michel():
    # Mont-Saint-Michel: rocky granite tidal mount + encircling medieval fortified ramparts
    # + tiered village & La Merveille buttressed abbey + crowning Gothic spire & golden St Michael.
    # Granite tidal rock massif
    cyl(6.4, 4.2, 4.2, (0, 0, 2.1), "rock", verts=12)
    cyl(4.5, 2.5, 4.6, (0, 0, 6.2), "rock", verts=10)
    # Encircling fortified medieval stone ramparts & round corner bastions at base
    cyl(6.1, 6.3, 1.85, (0, 0, 0.92), "stone", verts=14)
    for k in range(6):
        a = k * math.tau / 6.0
        cyl(0.75, 0.78, 2.25, (math.cos(a) * 6.0, math.sin(a) * 6.0, 1.12), "stone", verts=10)
    # Tiered Normandy village roofs & La Merveille abbey retaining wall
    for k in range(10):
        a = k * math.tau / 10.0
        r = 4.2 + (k % 2) * 0.65
        box((1.35, 1.15, 1.45), (math.cos(a) * r, math.sin(a) * r, 3.1 + (k % 3) * 0.65), "sand", rot=(0, 0, a))
        box((1.45, 1.25, 0.45), (math.cos(a) * r, math.sin(a) * r, 4.0 + (k % 3) * 0.65), "dark", rot=(0, 0, a))
    # La Merveille vertical Gothic abbey halls & crowning Abbey Church
    box((4.4, 3.2, 3.4), (0, 0, 8.6), "sand")
    box((3.6, 1.8, 2.2), (0, 0, 10.6), "sand")
    cyl(1.4, 0.2, 3.8, (0, 0, 11.8), "dark", verts=3, rot=(0, math.pi / 2, 0))
    # Soaring neo-Gothic needle fleche spire + golden Archangel Michael statue
    cyl(0.58, 0.04, 3.8, (0, 0, 13.4), "stone", verts=8)
    cyl(0.10, 0.04, 0.75, (0, 0, 15.55), "gold", verts=8)


def build_windmill():
    # Authentic Dutch octagonal smock windmill (Kinderdijk/Zaanse Schans):
    # brick base + wooden gallery walkway (stelling) + tapered dark-green octagonal tower
    # + domed rotatable cap + 4 angled wooden lattice sails!
    # Octagonal brick lower base
    cyl(1.85, 1.65, 2.2, (0, 0, 1.1), "brick", verts=8)
    # Wooden gallery walkway stage (stelling) with posts
    cyl(2.65, 2.65, 0.16, (0, 0, 2.25), "sand", verts=12)
    for k in range(12):
        a = k * math.tau / 12.0
        cyl(0.05, 0.05, 0.62, (math.cos(a) * 2.52, math.sin(a) * 2.52, 2.62), "white", verts=6)
    # Tapered octagonal timber/thatched upper tower
    cyl(1.52, 1.12, 3.25, (0, 0, 3.88), "green", verts=8)
    # Boat-shaped rotatable dark cap (kap) + rear tailpole
    uv_sphere(1.22, (0, -0.08, 5.65), "dark", scale=(0.95, 1.25, 0.78), segments=14)
    box((0.18, 2.6, 0.18), (0, -1.85, 3.6), "white", rot=(0.68, 0, 0))
    # Windshaft hub + 4 classic Dutch lattice sails tilted at 45 degrees
    cyl(0.24, 0.24, 0.95, (0, 1.15, 5.45), "dark", verts=10, rot=(math.pi / 2, 0, 0))
    for k in range(4):
        ang = math.radians(45) + k * math.pi / 2
        # Main sail stock spar
        dx, dz = math.cos(ang) * 1.85, math.sin(ang) * 1.85
        box((3.7, 0.12, 0.14), (dx, 1.48, 5.45 + dz), "white", rot=(0, -ang, 0))
        # Lattice sail cloth offset to trailing edge
        lx, lz = math.cos(ang) * 2.05 - math.sin(ang) * 0.28, math.sin(ang) * 2.05 + math.cos(ang) * 0.28
        box((2.9, 0.06, 0.58), (lx, 1.52, 5.45 + lz), "sand", rot=(0, -ang, 0))


def build_pharos():
    # Lighthouse of Alexandria (1:8 = 13.75m): authentic 3-tier Hellenistic architecture:
    # 1) Massive tapered square base + grand ramp, 2) Octagonal middle tower,
    # 3) Open 8-column circular lantern cupola + conical dome + golden beacon fire!
    # Stepped seawall plinth & entry ramp
    box((5.2, 5.2, 0.65), (0, 0, 0.32), "stone")
    box((1.4, 2.4, 0.95), (0, 2.8, 0.48), "sand", rot=(0.28, 0, 0))
    # Tier 1: Slightly tapered square limestone base + corner parapet statues
    cyl(2.85, 2.55, 5.8, (0, 0, 3.55), "sand", verts=4, rot=(0, 0, math.pi / 4))
    box((4.1, 4.1, 0.38), (0, 0, 6.55), "white")
    for cx in (-1.75, 1.75):
        for cy in (-1.75, 1.75):
            cyl(0.18, 0.10, 0.72, (cx, cy, 7.05), "gold", verts=8)
    # Tier 2: Slender octagonal middle shaft + balcony cornice
    cyl(1.58, 1.42, 3.4, (0, 0, 8.35), "sand", verts=8)
    cyl(1.62, 1.62, 0.26, (0, 0, 10.12), "white", verts=12)
    # Tier 3: Open circular 8-column lantern cupola + glowing golden beacon fire
    for k in range(8):
        a = k * math.tau / 8.0
        cyl(0.11, 0.11, 1.95, (math.cos(a) * 1.05, math.sin(a) * 1.05, 11.2), "white", verts=8)
    uv_sphere(0.46, (0, 0, 11.1), "gold", scale=(0.95, 0.95, 1.45), segments=12)
    # Conical cupola dome & crowning bronze Poseidon/Zeus statue
    cyl(1.22, 0.16, 1.15, (0, 0, 12.75), "sand", verts=14)
    cyl(0.14, 0.08, 0.72, (0, 0, 13.55), "gold", verts=8)


def build_lincoln():
    # Lincoln Memorial (Washington D.C.): wide stepped marble plinth, grand front steps,
    # 36 fluted Greek Doric perimeter columns, classical entablature & stepped attic roof.
    # Multi-tiered marble podium & grand front stairway
    box((12.4, 7.6, 0.65), (0, 0, 0.32), "white")
    box((11.6, 6.9, 0.55), (0, 0, 0.92), "white")
    box((4.2, 2.2, 0.95), (0, 3.9, 0.48), "white")
    # Inner sanctuary cella walls + seated Lincoln statue visible inside
    box((8.8, 4.4, 3.35), (0, -0.1, 2.85), "sand")
    box((1.35, 1.25, 1.75), (0, 1.45, 2.08), "white")
    # 36 perimeter fluted Doric columns (10 front/back + 6 sides)
    for i in range(10):
        x = -5.1 + i * (10.2 / 9.0)
        for sy in (-3.05, 3.05):
            cyl(0.20, 0.17, 3.45, (x, sy, 2.92), "white", verts=10)
    for j in range(1, 5):
        y = -3.05 + j * (6.1 / 5.0)
        for sx in (-5.1, 5.1):
            cyl(0.20, 0.17, 3.45, (sx, y, 2.92), "white", verts=10)
    # Classical entablature, frieze & stepped attic roof
    box((11.2, 6.8, 0.65), (0, 0, 4.95), "white")
    box((9.6, 5.4, 0.62), (0, 0, 5.58), "white")


def build_chichen():
    # Chichen Itza El Castillo (Temple of Kukulcan): 9 crisp stepped Maya limestone terraces,
    # 4 steep central staircases with balustrades & serpent heads + crowning square temple.
    for i in range(9):
        half = 5.53 - i * 0.44
        z0 = i * 0.56
        box((half * 2, half * 2, 0.54), (0, 0, z0 + 0.27), "sand")
        # Subtle Maya corbelled cornice lip on each terrace
        box((half * 2 + 0.10, half * 2 + 0.10, 0.08), (0, 0, z0 + 0.54), "stone")
    # 4 steep axial staircases climbing all 9 terraces with side balustrades
    for ang in (0, math.pi / 2, math.pi, 3 * math.pi / 2):
        ca, sa = math.cos(ang), math.sin(ang)
        for s in range(9):
            r = 5.45 - s * 0.43
            z = 0.28 + s * 0.56
            box((0.92, 1.72, 0.54), (ca * r, sa * r, z), "stone", rot=(0, 0, ang))
    # Twin carved Kukulcan serpent heads at north stair base
    for sx in (-0.95, 0.95):
        box((0.38, 0.62, 0.48), (sx, 5.82, 0.24), "stone")
    # Crowning square Temple of Kukulcan with dark triple portal
    box((2.8, 2.8, 1.05), (0, 0, 5.52), "sand")
    box((3.0, 3.0, 0.18), (0, 0, 6.08), "stone")
    box((1.35, 2.88, 0.65), (0, 0, 5.35), "dark")


def build_bull():
    # Iconic Bronze Charging Bull on stepped granite plinth: muscular arched body,
    # massive shoulder hump, lowered head with curved horns, 4 bent legs & whip tail!
    # Stepped granite plaza plinth
    box((2.4, 4.6, 0.24), (0, 0.1, 0.12), "stone")
    # Muscular hindquarters & barrel torso
    uv_sphere(0.68, (0, -0.95, 1.24), "gold", scale=(0.88, 1.25, 0.92), segments=16)
    uv_sphere(0.76, (0, 0.05, 1.32), "gold", scale=(0.95, 1.30, 1.02), segments=16)
    # Massive raised bull shoulder hump & thick arched charging neck
    uv_sphere(0.82, (0, 0.88, 1.48), "gold", scale=(0.96, 1.05, 1.12), segments=16)
    cyl(0.62, 0.46, 0.85, (0, 1.48, 1.36), "gold", verts=14, rot=(math.radians(108), 0, 0))
    # Lowered fierce bull head + broad muzzle (tilted dynamically to side)
    uv_sphere(0.42, (0.08, 1.88, 1.14), "gold", scale=(0.92, 1.15, 0.86), segments=14)
    box((0.46, 0.54, 0.34), (0.12, 2.24, 0.98), "gold", rot=(0.32, 0, -0.14))
    # Twin long curved forward-sweeping bull horns (segmented curve!)
    for sx in (-1, 1):
        cyl(0.095, 0.065, 0.42, (0.08 + sx * 0.44, 1.92, 1.32), "gold", verts=10, rot=(0.25, sx * 1.18, 0))
        cyl(0.065, 0.020, 0.46, (0.10 + sx * 0.68, 2.18, 1.44), "gold", verts=10, rot=(math.radians(62), sx * 0.45, 0))
    # 4 muscular bent legs in charging stance (front right pawing, rear driving forward)
    legs = [
        (-0.46, 0.95, 0.72, 0.14, 0.06),   # Front-left planted
        (0.46, 1.22, 0.76, -0.35, -0.06),  # Front-right lunging forward
        (-0.44, -1.05, 0.74, -0.22, 0.05), # Rear-left driving
        (0.44, -1.28, 0.72, 0.25, -0.05),  # Rear-right pushing back
    ]
    for lx, ly, lz, pitch, roll in legs:
        cyl(0.24, 0.16, 0.68, (lx, ly, lz + 0.18), "gold", verts=10, rot=(pitch, roll, 0))
        cyl(0.15, 0.11, 0.62, (lx, ly - math.sin(pitch) * 0.22, lz - 0.32), "gold", verts=10, rot=(-pitch * 0.5, 0, 0))
        cyl(0.14, 0.15, 0.14, (lx, ly - math.sin(pitch) * 0.24, 0.28), "dark", verts=10)
    # Sweeping curled whip tail over back
    for k in range(6):
        t = k / 5.0
        ty = -1.62 - math.sin(t * math.pi) * 0.35
        tz = 1.45 + t * 0.55
        tx = math.sin(t * math.pi * 1.2) * 0.28
        uv_sphere(0.08 - t * 0.03, (tx, ty, tz), "gold", segments=8)


SITES = [
    ("sz-wow-eiffel", "世界之窗埃菲尔铁塔", 0.0, 0.0, build_eiffel),
    ("sz-wow-arch", "巴黎凯旋门", 18.0, 48.0, build_arch),
    ("sz-wow-khufu", "胡夫金字塔", -230.0, 75.0, lambda: build_pyramid(25.0, 25.0 * 146.6 / 230.4)),
    ("sz-wow-khafre", "卡夫拉金字塔", -255.0, 100.0, lambda: build_pyramid(18.0, 18.0 * 136.4 / 215.3)),
    ("sz-wow-menkaure", "孟卡拉金字塔", -205.0, 62.0, lambda: build_pyramid(12.0, 12.0 * 65.5 / 103.4)),
    ("sz-wow-sphinx", "狮身人面像", -228.0, 97.0, build_sphinx),
    ("sz-wow-taj", "泰姬陵", 312.0, 18.0, build_taj),
    ("sz-wow-pisa", "比萨斜塔", 46.0, 78.0, build_pisa),
    ("sz-wow-colosseum", "罗马斗兽场", -36.0, 118.0, build_colosseum),
    ("sz-wow-basil", "圣瓦西里主教座堂", 58.0, 42.0, build_basil),
    ("sz-wow-opera", "悉尼歌剧院", 180.0, 175.0, build_opera),
    ("sz-wow-liberty", "自由女神像", 40.0, 215.0, build_liberty),
    ("sz-wow-elizabeth", "伊丽莎白塔", -48.0, 62.0, build_elizabeth),
    ("sz-wow-christ", "里约基督像", 12.0, 255.0, build_christ),
    ("sz-wow-bull", "世界广场金牛", -18.0, 8.0, build_bull),
    ("sz-wow-stage", "世界广场环球舞台", 30.0, -70.0, build_stage),
    ("sz-wow-louvre", "卢浮宫玻璃金字塔", 100.0, -270.0, build_louvre),
    ("sz-wow-fuji", "富士山", 210.0, -70.0, build_fuji),
    ("sz-wow-shwedagon", "仰光大金塔", 270.0, -30.0, build_shwedagon),
    ("sz-wow-angkor", "吴哥窟", 250.0, 80.0, build_angkor),
    ("sz-wow-borobudur", "婆罗浮屠", 290.0, 110.0, build_borobudur),
    ("sz-wow-harbour", "悉尼海港大桥", 230.0, 200.0, build_harbour),
    ("sz-wow-moai", "复活节岛石像", 145.0, 300.0, build_moai),
    ("sz-wow-niagara", "尼亚加拉瀑布", 20.0, 330.0, build_niagara),
    ("sz-wow-whitehouse", "白宫", -70.0, 230.0, build_white_house),
    ("sz-wow-rushmore", "总统山", -30.0, 290.0, build_rushmore),
    ("sz-wow-goldengate", "金门大桥", -90.0, 360.0, build_golden_gate),
    ("sz-wow-notre-dame", "巴黎圣母院", -80.0, 150.0, build_notre_dame),
    ("sz-wow-tower-bridge", "伦敦塔桥", 100.0, 130.0, build_tower_bridge),
    ("sz-wow-stonehenge", "巨石阵", -90.0, 30.0, build_stonehenge),
    ("sz-wow-matterhorn", "马特洪峰", -20.0, 180.0, build_matterhorn),
    ("sz-wow-abu", "阿布辛贝勒神庙", -170.0, 150.0, build_abu),
    ("sz-wow-tokyo", "东京铁塔", 350.0, -120.0, build_tokyo),
    ("sz-wow-imperial", "皇居", 340.0, 60.0, build_imperial),
    ("sz-wow-torii", "严岛神社", 300.0, -180.0, build_torii),
    ("sz-wow-himeji", "姬路城", 350.0, 160.0, build_himeji),
    ("sz-wow-merlion", "鱼尾狮", 175.0, 250.0, build_merlion),
    ("sz-wow-peter", "圣彼得大教堂", -20.0, -200.0, build_peter),
    ("sz-wow-cologne", "科隆大教堂", 80.0, -150.0, build_cologne),
    ("sz-wow-kremlin", "克里姆林宫", -200.0, -180.0, build_kremlin),
    ("sz-wow-winter", "冬宫", -240.0, -40.0, build_winter),
    ("sz-wow-versailles", "凡尔赛宫", -210.0, 250.0, build_versailles),
    ("sz-wow-buckingham", "白金汉宫", -140.0, 250.0, build_buckingham),
    ("sz-wow-michel", "圣米歇尔山", -200.0, 320.0, build_michel),
    ("sz-wow-windmill", "风车", -70.0, -210.0, build_windmill),
    ("sz-wow-pharos", "亚历山大灯塔", -260.0, 20.0, build_pharos),
    ("sz-wow-lincoln", "林肯纪念堂", 100.0, 310.0, build_lincoln),
    ("sz-wow-chichen", "奇琴伊察", 320.0, 260.0, build_chichen),
]

exec(compile(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "wow_miniature_rest.py"), encoding="utf-8").read(), "wow_miniature_rest.py", "exec"), globals())
SITES.extend(EXTRA_SITES)


def main():
    init_materials()
    selected = set(sys.argv[sys.argv.index("--") + 1:]) if "--" in sys.argv else set()
    if selected - {site[0] for site in SITES}:
        raise ValueError(f"Unknown miniature slug: {selected}")
    meta = json.loads(META_PATH.read_text()) if selected else []
    updates = []
    total = 0
    for slug, name, east, south, builder in SITES:
        if selected and slug not in selected:
            continue
        clear_objects()
        builder()
        height, span, size_x, size_y = measure()
        nbytes = export_current(slug)
        total += nbytes
        updates.append({
            "slug": slug,
            "name": name,
            "east": east,
            "south": south,
            "height": round(height, 2),
            "span": round(span, 2),
            "sizeX": round(size_x, 2),
            "sizeY": round(size_y, 2),
            "bytes": nbytes,
        })
        print(f"{slug}  h={height:.2f}  span={span:.2f}  ({size_x:.2f} x {size_y:.2f})  {nbytes/1024:.1f} KB")
    by_slug = {site["slug"]: site for site in updates}
    meta = [by_slug.get(site["slug"], site) for site in meta] if selected else updates
    with open(META_PATH, "w", encoding="utf-8") as handle:
        json.dump(meta, handle, ensure_ascii=False, indent=2)
    print(f"EXPORTED {len(updates)} WOW REPLICAS -> {total/1024:.1f} KB")


if __name__ == "__main__":
    main()
