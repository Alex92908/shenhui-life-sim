"""Wave 3 GBA 11-City Blender PBR Builder: Foshan, Dongguan, Huizhou, Zhongshan.

Rebuilds 4 authentic 1:1 city flagship landmarks in metres with packed PBR finishes,
strict matte roughness on masonry/stone, preserveFacade=True, and Draco compression:
  1. Foshan Century Lotus Stadium (佛山世纪莲体育中心) -> landmark-foshan-lotus.glb
  2. Dongguan Minying IFC (东莞民盈国贸中心 423m) -> landmark-dongguan-ifc.glb
  3. Huizhou West Lake Sizhou Pagoda (惠州西湖泗洲塔) -> landmark-huizhou-sizhou.glb
  4. Zhongshan Xingzhong Ferris Wheel (中山兴中广场摩天轮 108m) -> landmark-zhongshan-wheel.glb
"""

from math import cos, pi, sin
from pathlib import Path
import random

import bmesh
import bpy
from mathutils import Vector

OUT = Path(__file__).resolve().parents[2] / 'client/public/models/world/landmarks'


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_packed_image(name, width, height, pixels_rgba, is_data=False):
    img = bpy.data.images.new(name=name, width=width, height=height, alpha=True)
    img.pixels.foreach_set(pixels_rgba)
    if is_data:
        img.colorspace_settings.name = 'Non-Color'
    img.pack()
    return img


def make_mat(name, color, roughness, metallic=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    if 'Specular IOR Level' in bsdf.inputs and metallic < 0.1:
        bsdf.inputs['Specular IOR Level'].default_value = 0.22
    if emission is not None and 'Emission Color' in bsdf.inputs:
        bsdf.inputs['Emission Color'].default_value = (*emission, 1)
        bsdf.inputs['Emission Strength'].default_value = emission_strength
    return mat


def build_curtain_wall_pbr(name, seed, tint=(0.14, 0.28, 0.34), size=512):
    rng = random.Random(seed)
    albedo = [0.0] * (size * size * 4)
    normal = [0.0] * (size * size * 4)
    floors, cols = 10, 14
    fh, cw = size // floors, size // cols
    hmap = [0.5] * (size * size)
    pvar = {(r, c): rng.uniform(-0.04, 0.05) for r in range(floors) for c in range(cols)}
    lit = {(r, c): (rng.random() < 0.18) for r in range(floors) for c in range(cols)}
    for y in range(size):
        r = min(floors - 1, y // fh)
        ly = y % fh
        sp = ly < int(fh * 0.26)
        hm = ly == 0 or ly == int(fh * 0.26)
        for x in range(size):
            c = min(cols - 1, x // cw)
            lx = x % cw
            vm = lx < 2
            idx = (y * size + x) * 4
            if vm or hm:
                albedo[idx], albedo[idx + 1], albedo[idx + 2], albedo[idx + 3] = 0.78, 0.82, 0.85, 1.0
                hmap[y * size + x] = 0.92
            elif sp:
                albedo[idx], albedo[idx + 1], albedo[idx + 2], albedo[idx + 3] = tint[0] * 0.55, tint[1] * 0.58, tint[2] * 0.62, 1.0
                hmap[y * size + x] = 0.40
            else:
                v = pvar[(r, c)]
                g = (ly / float(fh)) * 0.08
                w = 0.07 if lit[(r, c)] else 0.0
                albedo[idx] = max(0.06, min(0.92, tint[0] + v + g + w * 1.2))
                albedo[idx + 1] = max(0.08, min(0.94, tint[1] + v + g + w * 0.95))
                albedo[idx + 2] = max(0.10, min(0.96, tint[2] + v + g * 1.2 + w * 0.35))
                albedo[idx + 3] = 1.0
    for y in range(size):
        ym, yp = (y - 1) % size, (y + 1) % size
        for x in range(size):
            xm, xp = (x - 1) % size, (x + 1) % size
            dx = (hmap[y * size + xp] - hmap[y * size + xm]) * 1.6
            dy = (hmap[yp * size + x] - hmap[ym * size + x]) * 1.6
            vec = Vector((-dx, -dy, 1.0)).normalized()
            idx = (y * size + x) * 4
            normal[idx], normal[idx + 1], normal[idx + 2], normal[idx + 3] = vec.x * 0.5 + 0.5, vec.y * 0.5 + 0.5, vec.z * 0.5 + 0.5, 1.0
    alb_img = make_packed_image(f'{name}_alb', size, size, albedo, False)
    nrm_img = make_packed_image(f'{name}_nrm', size, size, normal, True)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = 0.11
    bsdf.inputs['Metallic'].default_value = 0.34
    ta = nt.nodes.new('ShaderNodeTexImage')
    ta.image = alb_img
    nt.links.new(ta.outputs['Color'], bsdf.inputs['Base Color'])
    tn = nt.nodes.new('ShaderNodeTexImage')
    tn.image = nrm_img
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nm.inputs['Strength'].default_value = 0.7
    nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def apply_world_box_uv(obj, tile_m=28.0):
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    wm = obj.matrix_world
    for face in bm.faces:
        n = (wm.to_3x3() @ face.normal).normalized()
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            p = wm @ loop.vert.co
            if az >= ax and az >= ay:
                u, v = p.x / tile_m, p.y / tile_m
            elif ax >= ay:
                u, v = p.y / tile_m, p.z / tile_m
            else:
                u, v = p.x / tile_m, p.z / tile_m
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(mesh)
    bm.free()


def batch_and_export(filename, mats, uv_mats=()):
    for mat in mats:
        members = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0] == mat]
        if not members:
            continue
        bpy.ops.object.select_all(action='DESELECT')
        for o in members:
            o.select_set(True)
        bpy.context.view_layer.objects.active = members[0]
        bpy.ops.object.convert(target='MESH')
        bpy.ops.object.join()
        joined = bpy.context.object
        joined.name = mat.name
        if mat in uv_mats:
            apply_world_box_uv(joined, tile_m=28.0)
        joined["preserveFacade"] = True
    out_path = OUT / filename
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format='GLB',
        export_extras=True,
        export_image_format='AUTO',
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(f"BUILT {filename}: {out_path.stat().st_size // 1024} KB")


def add_tube(name, p0, p1, radius, mat, verts=6):
    dv = p1 - p0
    length = dv.length
    if length < 0.05:
        return None
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=length, location=(p0 + p1) * 0.5)
    obj = bpy.context.object
    obj.name = name
    obj.rotation_euler = dv.normalized().to_track_quat('Z', 'Y').to_euler()
    obj.data.materials.append(mat)
    return obj


# ── 1. FOSHAN: Century Lotus Stadium (佛山世纪莲体育中心) ────────────────────
def build_foshan_lotus():
    reset_scene()
    ptfe = make_mat('Lotus PTFE white membrane', (0.92, 0.93, 0.94), 0.48, 0.04)
    steel = make_mat('Lotus tension steel mast', (0.76, 0.80, 0.84), 0.28, 0.78)
    concrete = make_mat('Lotus concrete bowl', (0.64, 0.65, 0.66), 0.84, 0.0)
    turf = make_mat('Lotus stadium turf', (0.14, 0.42, 0.16), 0.90, 0.0)
    glow = make_mat('Lotus inner ring glow', (0.98, 0.90, 0.72), 0.22, 0.0, emission=(1.0, 0.86, 0.58), emission_strength=1.1)

    # Concrete stepped plinth & inner bowl
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=136.0, depth=6.0, location=(0, 0, 3.0))
    bpy.context.object.data.materials.append(concrete)
    bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=108.0, depth=18.0, location=(0, 0, 14.0))
    bpy.context.object.data.materials.append(concrete)
    # Recessed green pitch visible from above
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=68.0, depth=1.0, location=(0, 0, 23.2))
    bpy.context.object.data.materials.append(turf)

    # 40 Sculpted Overlapping White Lotus Membrane Petals around the 280m perimeter!
    N_PETALS = 40
    for k in range(N_PETALS):
        ang = (k / float(N_PETALS)) * 2 * pi
        ca, sa = cos(ang), sin(ang)
        # Outer tilted white PTFE petal canopy
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(ca * 116.0, sa * 116.0, 26.0))
        p = bpy.context.object
        p.dimensions = (34.0, 17.5, 2.2)
        p.rotation_euler = (0.0, -0.36 if k % 2 == 0 else -0.26, ang)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        p.data.materials.append(ptfe)
        # Radial steel tension strut
        add_tube(f'Strut_{k}', Vector((ca * 98.0, sa * 98.0, 18.0)), Vector((ca * 134.0, sa * 134.0, 35.0)), 0.55, steel, 6)

    # Inner illuminated compression ring
    bpy.ops.mesh.primitive_torus_add(major_radius=82.0, minor_radius=1.6, major_segments=48, minor_segments=8, location=(0, 0, 29.0))
    bpy.context.object.data.materials.append(glow)

    batch_and_export('landmark-foshan-lotus.glb', [ptfe, steel, concrete, turf, glow])


# ── 2. DONGGUAN: Minying IFC (东莞民盈国贸中心 423m) ─────────────────────────
def build_dongguan_ifc():
    reset_scene()
    glass = build_curtain_wall_pbr('Dongguan IFC emerald-silver glass', 4230, tint=(0.13, 0.28, 0.34))
    fin = make_mat('Dongguan IFC silver fins', (0.82, 0.86, 0.89), 0.26, 0.74)
    podium = make_mat('Dongguan IFC granite podium', (0.62, 0.63, 0.64), 0.82, 0.02)
    crown = make_mat('Dongguan IFC crown glow', (0.90, 0.96, 1.0), 0.20, 0.10, emission=(0.76, 0.92, 1.0), emission_strength=1.15)

    # Grand commercial podium
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 11.0))
    pod = bpy.context.object
    pod.dimensions = (68.0, 56.0, 22.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    pod.data.materials.append(podium)

    # 5 tapering supertall tiers up to 423m with diagonal crown cut
    tiers = [
        (22.0, 115.0, 50.0, 46.0),
        (115.0, 210.0, 46.0, 42.0),
        (210.0, 300.0, 41.0, 37.5),
        (300.0, 375.0, 35.5, 32.0),
        (375.0, 412.0, 29.0, 26.0),
    ]
    for z0, z1, sx, sy in tiers:
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, (z0 + z1) * 0.5))
        t = bpy.context.object
        t.dimensions = (sx, sy, z1 - z0)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        t.data.materials.append(glass)
        # Perimeter corner vertical silver fins
        for ix in (-1, 1):
            for iy in (-1, 1):
                bpy.ops.mesh.primitive_cube_add(size=1.0, location=(ix * (sx * 0.5 + 0.5), iy * (sy * 0.5 + 0.5), (z0 + z1) * 0.5))
                f = bpy.context.object
                f.dimensions = (1.6, 1.6, z1 - z0)
                bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
                f.data.materials.append(fin)

    # Sculpted 423m open glass crown lantern
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 417.5))
    cr = bpy.context.object
    cr.dimensions = (25.0, 22.0, 11.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    cr.data.materials.append(crown)

    batch_and_export('landmark-dongguan-ifc.glb', [glass, fin, podium, crown], uv_mats=(glass,))


# ── 3. HUIZHOU: West Lake Sizhou Pagoda (惠州西湖泗洲塔) ─────────────────────
def build_huizhou_sizhou():
    reset_scene()
    brick = make_mat('Sizhou Ming ochre-brick', (0.56, 0.36, 0.24), 0.88, 0.0)
    tile = make_mat('Sizhou grey-green glazed tile', (0.20, 0.26, 0.24), 0.62, 0.08)
    stone = make_mat('Sizhou granite base', (0.60, 0.58, 0.54), 0.86, 0.0)
    gold = make_mat('Sizhou bronze finial', (0.72, 0.56, 0.24), 0.32, 0.80)
    wood = make_mat('Sizhou dark timber door', (0.22, 0.12, 0.08), 0.78, 0.0)

    # Octagonal stepped stone platform
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=11.5, depth=1.6, location=(0, 0, 0.8))
    bpy.context.object.data.materials.append(stone)
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=9.2, depth=1.2, location=(0, 0, 2.2))
    bpy.context.object.data.materials.append(stone)

    # 7-story authentic Ming-dynasty octagonal brick pagoda (37.7m tall)
    z = 2.8
    for story in range(7):
        r = 6.2 * (1.0 - story * 0.075)
        h = 4.4 * (1.0 - story * 0.04)
        # Octagonal masonry shaft
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=r, depth=h, location=(0, 0, z + h * 0.5))
        bpy.context.object.data.materials.append(brick)
        # 4 cardinal arched door/window recesses
        for k in range(4):
            a = k * pi / 2
            bpy.ops.mesh.primitive_cube_add(size=1.0, location=(cos(a) * (r - 0.15), sin(a) * (r - 0.15), z + h * 0.42))
            d = bpy.context.object
            d.dimensions = (0.45, 1.35 * (1.0 - story * 0.06), h * 0.56)
            d.rotation_euler.z = a
            bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
            d.data.materials.append(wood)
        # Broad upturned octagonal eave roof
        eave_r = r + 2.05 * (1.0 - story * 0.05)
        bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=eave_r, radius2=r * 0.94, depth=1.35, location=(0, 0, z + h + 0.45))
        bpy.context.object.data.materials.append(tile)
        z += h + 0.65

    # Spire roof cap & bronze gourd finial (reaching ~38m)
    bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=3.2, radius2=0.35, depth=3.2, location=(0, 0, z + 1.6))
    bpy.context.object.data.materials.append(tile)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.18, depth=4.2, location=(0, 0, z + 4.8))
    bpy.context.object.data.materials.append(gold)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.55, location=(0, 0, z + 3.8))
    bpy.context.object.data.materials.append(gold)

    batch_and_export('landmark-huizhou-sizhou.glb', [brick, tile, stone, gold, wood])


# ── 4. ZHONGSHAN: Xingzhong Ferris Wheel (中山兴中广场幻彩摩天轮 108m) ───────
def build_zhongshan_wheel():
    reset_scene()
    steel = make_mat('Wheel white structural steel', (0.88, 0.90, 0.92), 0.30, 0.68)
    hub_mat = make_mat('Wheel crimson accent', (0.76, 0.16, 0.18), 0.36, 0.35)
    cabin_glass = make_mat('Wheel capsule glass', (0.18, 0.34, 0.46), 0.08, 0.30)
    led_rim = make_mat('Wheel LED ring', (0.96, 0.84, 0.48), 0.22, 0.10, emission=(1.0, 0.78, 0.36), emission_strength=1.2)
    base_stone = make_mat('Wheel riverside deck', (0.64, 0.64, 0.62), 0.82, 0.0)

    # Riverside commercial deck base
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 5.0))
    base = bpy.context.object
    base.dimensions = (52.0, 32.0, 10.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    base.data.materials.append(base_stone)

    HUB_Z = 60.0
    WHEEL_R = 46.0
    # Twin A-frame support legs on both sides (Y = +-10m)
    for sy in (-1, 1):
        for sx in (-1, 1):
            add_tube(f'Leg_{sx}_{sy}', Vector((sx * 20.0, sy * 12.0, 10.0)), Vector((0.0, sy * 4.5, HUB_Z)), 1.25, steel, 8)
    # Central axle hub
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=3.6, depth=12.0, location=(0, 0, HUB_Z), rotation=(pi / 2, 0, 0))
    bpy.context.object.data.materials.append(hub_mat)

    # Twin outer steel rims + glowing LED rim
    for sy in (-3.2, 3.2):
        bpy.ops.mesh.primitive_torus_add(major_radius=WHEEL_R, minor_radius=0.85, major_segments=48, minor_segments=8, location=(0, sy, HUB_Z), rotation=(pi / 2, 0, 0))
        bpy.context.object.data.materials.append(steel)
    bpy.ops.mesh.primitive_torus_add(major_radius=WHEEL_R - 2.6, minor_radius=0.45, major_segments=48, minor_segments=6, location=(0, 0, HUB_Z), rotation=(pi / 2, 0, 0))
    bpy.context.object.data.materials.append(led_rim)

    # 24 Radial Spokes + 24 Panoramic Glass Passenger Capsules
    N_CAB = 24
    for k in range(N_CAB):
        ang = (k / float(N_CAB)) * 2 * pi
        cx = WHEEL_R * cos(ang)
        cz = HUB_Z + WHEEL_R * sin(ang)
        for sy in (-3.2, 3.2):
            add_tube(f'Spoke_{k}_{sy}', Vector((0, sy * 0.8, HUB_Z)), Vector((cx, sy, cz)), 0.24, steel, 5)
        # Horizontal cabin hanger bar + glass capsule
        add_tube(f'Hanger_{k}', Vector((cx, -3.2, cz)), Vector((cx, 3.2, cz)), 0.22, steel, 5)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=2.1, location=(cx, 0, cz - 1.5))
        cab = bpy.context.object
        cab.scale = (1.0, 1.35, 1.15)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        cab.data.materials.append(cabin_glass)

    batch_and_export('landmark-zhongshan-wheel.glb', [steel, hub_mat, cabin_glass, led_rim, base_stone])


if __name__ == '__main__':
    build_foshan_lotus()
    build_dongguan_ifc()
    build_huizhou_sizhou()
    build_zhongshan_wheel()
