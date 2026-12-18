"""Layer 1 (Part B) — Rebuild the Final 9 Core GBA Landmarks in metres with true PBR finishes.

Completes 35/35 Core Landmarks in LANDMARK_GLB_PATHS (all Draco compressed, preserveFacade=True):
  1. landmark-mo-tower.glb           (澳门旅游塔 · 338m)
  2. landmark-zh-hengqin-ifc.glb     (珠海横琴 IFC · 337m)
  3. landmark-fs-qiandenghu-twin.glb (佛山千灯湖双子塔 · 220m)
  4. landmark-bay-wheel.glb          (欢乐港湾「湾区之光」摩天轮 · 128m)
  5. landmark-stadium-shell.glb      (深圳湾体育中心「春茧」)
  6. landmark-cocoon.glb             (湾区现代会展穹顶)
  7. landmark-ancient-gate.glb       (南头古城/岭南城门楼)
  8. landmark-pagoda.glb             (岭南七层八角古塔)
  9. landmark-supertall-spire.glb    (湾区标准超高层玻璃尖塔)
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


def build_curtain_wall_pbr(name, seed, tint=(0.16, 0.28, 0.40), mullion=(0.82, 0.85, 0.88), size=512):
    rng = random.Random(seed)
    albedo = [0.0] * (size * size * 4)
    normal = [0.0] * (size * size * 4)
    floors, cols = 10, 14
    fh, cw = size // floors, size // cols
    hmap = [0.5] * (size * size)
    pvar = {(r, c): rng.uniform(-0.04, 0.05) for r in range(floors) for c in range(cols)}
    lit = {(r, c): (rng.random() < 0.19) for r in range(floors) for c in range(cols)}
    for y in range(size):
        r = min(floors - 1, y // fh)
        ly = y % fh
        sp = ly < int(fh * 0.25)
        hm = ly == 0 or ly == int(fh * 0.25)
        for x in range(size):
            c = min(cols - 1, x // cw)
            lx = x % cw
            vm = lx < 3
            idx = (y * size + x) * 4
            if vm or hm:
                albedo[idx], albedo[idx + 1], albedo[idx + 2], albedo[idx + 3] = mullion[0], mullion[1], mullion[2], 1.0
                hmap[y * size + x] = 0.92
            elif sp:
                albedo[idx], albedo[idx + 1], albedo[idx + 2], albedo[idx + 3] = tint[0] * 0.56, tint[1] * 0.60, tint[2] * 0.64, 1.0
                hmap[y * size + x] = 0.40
            else:
                v = pvar[(r, c)]
                g = (ly / float(fh)) * 0.08
                w = 0.07 if lit[(r, c)] else 0.0
                albedo[idx] = max(0.06, min(0.95, tint[0] + v + g + w * 1.2))
                albedo[idx + 1] = max(0.08, min(0.96, tint[1] + v + g + w * 0.95))
                albedo[idx + 2] = max(0.10, min(0.98, tint[2] + v + g * 1.2 + w * 0.35))
                albedo[idx + 3] = 1.0
    for y in range(size):
        ym, yp = (y - 1) % size, (y + 1) % size
        for x in range(size):
            xm, xp = (x - 1) % size, (x + 1) % size
            dx = (hmap[y * size + xp] - hmap[y * size + xm]) * 1.65
            dy = (hmap[yp * size + x] - hmap[ym * size + x]) * 1.65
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
    nm.inputs['Strength'].default_value = 0.72
    nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def apply_world_box_uv(obj, tile_m=30.0):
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
            apply_world_box_uv(joined, tile_m=30.0)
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


def box(name, center, size, mat, rot_z=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=center)
    o = bpy.context.object
    o.name = name
    o.dimensions = size
    o.rotation_euler.z = rot_z
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(mat)
    return o


def tube(name, p0, p1, radius, mat, verts=6):
    dv = p1 - p0
    if dv.length < 0.05:
        return None
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=dv.length, location=(p0 + p1) * 0.5)
    o = bpy.context.object
    o.name = name
    o.rotation_euler = dv.normalized().to_track_quat('Z', 'Y').to_euler()
    o.data.materials.append(mat)
    return o


# ── 1. Macau Tower (澳门旅游塔 · 338m) ────────────────────────────────────────
def build_mo_tower():
    reset_scene()
    conc = make_mat('MacauTower architectural concrete', (0.76, 0.76, 0.74), 0.80, 0.02)
    glass = make_mat('MacauTower skydeck glass', (0.16, 0.30, 0.42), 0.10, 0.36)
    steel = make_mat('MacauTower bungee steel mast', (0.82, 0.85, 0.88), 0.26, 0.80)
    glow = make_mat('MacauTower observation glow', (1.0, 0.90, 0.68), 0.20, 0.08, emission=(1.0, 0.84, 0.48), emission_strength=1.15)

    bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=32.0, depth=14.0, location=(0, 0, 7.0))
    bpy.context.object.data.materials.append(conc)
    # Fluted concrete shaft (14..216m)
    bpy.ops.mesh.primitive_cone_add(vertices=16, radius1=10.5, radius2=6.4, depth=202.0, location=(0, 0, 14.0 + 101.0))
    bpy.context.object.data.materials.append(conc)
    # Iconic 4-story cantilevered circular Skywalk & Observation Pod (216..244m)
    bpy.ops.mesh.primitive_cone_add(vertices=28, radius1=8.0, radius2=20.0, depth=10.0, location=(0, 0, 218.0))
    bpy.context.object.data.materials.append(conc)
    bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=20.5, depth=14.0, location=(0, 0, 230.0))
    bpy.context.object.data.materials.append(glass)
    bpy.ops.mesh.primitive_torus_add(major_radius=20.8, minor_radius=1.1, major_segments=28, minor_segments=8, location=(0, 0, 237.5))
    bpy.context.object.data.materials.append(glow)
    bpy.ops.mesh.primitive_cone_add(vertices=28, radius1=20.0, radius2=6.0, depth=9.0, location=(0, 0, 241.5))
    bpy.context.object.data.materials.append(conc)
    # 92m Stainless Steel Broadcast & Bungee Mast reaching 338m
    bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=4.2, radius2=0.35, depth=92.0, location=(0, 0, 246.0 + 46.0))
    bpy.context.object.data.materials.append(steel)
    batch_and_export('landmark-mo-tower.glb', [conc, glass, steel, glow])


# ── 2. Zhuhai Hengqin IFC (珠海横琴 IFC · 337m) ──────────────────────────────
def build_zh_hengqin_ifc():
    reset_scene()
    glass = build_curtain_wall_pbr('HengqinIFC crystal glass', 3370, tint=(0.18, 0.32, 0.44))
    fin = make_mat('HengqinIFC silver fins', (0.84, 0.87, 0.90), 0.25, 0.78)
    podium = make_mat('HengqinIFC granite podium', (0.66, 0.66, 0.64), 0.82, 0.02)

    box('HQ_Podium', (0, 0, 10.0), (62.0, 52.0, 20.0), podium)
    # Sculptural twisting helical crystal prism (20..337m)
    segs = 10
    for i in range(segs):
        t = i / float(segs)
        zm = 20.0 + 317.0 * ((i + 0.5) / float(segs))
        sh = 317.0 / float(segs) + 0.6
        w = 42.0 * (1.0 - t * 0.32)
        d = 32.0 * (1.0 - t * 0.28)
        rot = t * (pi * 0.26)
        box(f'HQ_Tier_{i}', (0, 0, zm), (w, d, sh), glass, rot_z=rot)
        box(f'HQ_Ring_{i}', (0, 0, zm + sh * 0.48), (w + 0.9, d + 0.9, 1.4), fin, rot_z=rot)
    batch_and_export('landmark-zh-hengqin-ifc.glb', [glass, fin, podium], uv_mats=(glass,))


# ── 3. Foshan Qiandenghu Twin Towers (佛山千灯湖双子塔 · 220m) ────────────────
def build_fs_qiandenghu_twin():
    reset_scene()
    glass = build_curtain_wall_pbr('Qiandenghu silver-blue glass', 2200, tint=(0.16, 0.29, 0.41))
    fin = make_mat('Qiandenghu aluminum ribs', (0.82, 0.85, 0.89), 0.26, 0.76)
    podium = make_mat('Qiandenghu granite podium', (0.64, 0.64, 0.62), 0.82, 0.02)
    glow = make_mat('Qiandenghu crown glow', (0.98, 0.92, 0.74), 0.20, 0.08, emission=(1.0, 0.86, 0.52), emission_strength=1.1)

    box('FS_Podium', (0, 0, 9.0), (96.0, 48.0, 18.0), podium)
    for sx in (-24.0, 24.0):
        box(f'FS_Tower_{sx}', (sx, 0, 18.0 + 96.0), (34.0, 32.0, 192.0), glass)
        box(f'FS_Crown_{sx}', (sx, 0, 215.0), (35.0, 33.0, 10.0), glow)
        for ix in (-1, 1):
            for iy in (-1, 1):
                box(f'FS_Fin_{sx}_{ix}_{iy}', (sx + ix * 17.5, iy * 16.5, 118.0), (1.8, 1.8, 200.0), fin)
    box('FS_Skybridge', (0, 0, 128.0), (18.0, 16.0, 12.0), glass)
    batch_and_export('landmark-fs-qiandenghu-twin.glb', [glass, fin, podium, glow], uv_mats=(glass,))


# ── 4. OH Bay Ferris Wheel (欢乐港湾「湾区之光」摩天轮 · 128m) ─────────────────
def build_bay_wheel():
    reset_scene()
    steel = make_mat('BayWheel white steel', (0.90, 0.91, 0.93), 0.28, 0.72)
    glass = make_mat('BayWheel capsule glass', (0.18, 0.34, 0.48), 0.08, 0.34)
    led = make_mat('BayWheel coastal LED rim', (0.86, 0.94, 1.0), 0.20, 0.12, emission=(0.64, 0.88, 1.0), emission_strength=1.25)
    base = make_mat('BayWheel coastal plaza', (0.64, 0.64, 0.62), 0.82, 0.0)

    box('BW_Base', (0, 0, 4.0), (58.0, 34.0, 8.0), base)
    HUB_Z, R = 70.0, 56.0
    for sy in (-1, 1):
        for sx in (-1, 1):
            tube(f'BW_Leg_{sx}_{sy}', Vector((sx * 24.0, sy * 13.0, 8.0)), Vector((0.0, sy * 5.0, HUB_Z)), 1.45, steel, 8)
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=4.2, depth=13.0, location=(0, 0, HUB_Z), rotation=(pi / 2, 0, 0))
    bpy.context.object.data.materials.append(steel)
    for sy in (-3.6, 3.6):
        bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=1.0, major_segments=48, minor_segments=8, location=(0, sy, HUB_Z), rotation=(pi / 2, 0, 0))
        bpy.context.object.data.materials.append(steel)
    bpy.ops.mesh.primitive_torus_add(major_radius=R - 3.0, minor_radius=0.55, major_segments=48, minor_segments=6, location=(0, 0, HUB_Z), rotation=(pi / 2, 0, 0))
    bpy.context.object.data.materials.append(led)
    for k in range(28):
        ang = (k / 28.0) * 2 * pi
        cx, cz = R * cos(ang), HUB_Z + R * sin(ang)
        for sy in (-3.6, 3.6):
            tube(f'BW_Spoke_{k}_{sy}', Vector((0, sy * 0.8, HUB_Z)), Vector((cx, sy, cz)), 0.26, steel, 5)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=2.4, location=(cx, 0, cz - 1.6))
        c = bpy.context.object
        c.scale = (1.15, 1.4, 1.1)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        c.data.materials.append(glass)
    batch_and_export('landmark-bay-wheel.glb', [steel, glass, led, base])


# ── 5 & 6. Shenzhen Bay Stadium "Spring Cocoon" & Modern Expo Cocoon ────────
def build_cocoon_shell(filename, scale_x=1.0):
    reset_scene()
    steel = make_mat('Cocoon woven silver steel', (0.82, 0.85, 0.88), 0.30, 0.74)
    glass = make_mat('Cocoon skylight glass', (0.20, 0.32, 0.42), 0.12, 0.34)
    plinth = make_mat('Cocoon granite deck', (0.64, 0.64, 0.62), 0.82, 0.0)
    glow = make_mat('Cocoon interior glow', (0.98, 0.92, 0.76), 0.22, 0.0, emission=(1.0, 0.86, 0.58), emission_strength=0.95)

    bpy.ops.mesh.primitive_cylinder_add(vertices=36, radius=95.0, depth=6.0, location=(0, 0, 3.0))
    p = bpy.context.object
    p.scale = (1.35 * scale_x, 0.82, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    p.data.materials.append(plinth)

    # Sweeping ellipsoidal cocoon shell dome
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=82.0, location=(0, 0, 6.0))
    sh = bpy.context.object
    sh.scale = (1.32 * scale_x, 0.78, 0.38)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    # Flatten bottom below z=6m cleanly
    bm = bmesh.new()
    bm.from_mesh(sh.data)
    for v in bm.verts:
        if v.co.z < 6.0:
            v.co.z = 6.0
    bm.to_mesh(sh.data)
    bm.free()
    sh.data.materials.append(steel)

    # Recessed glass concourse band & glowing inner core
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=74.0, depth=12.0, location=(0, 0, 12.0))
    gl = bpy.context.object
    gl.scale = (1.28 * scale_x, 0.74, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    gl.data.materials.append(glass)

    bpy.ops.mesh.primitive_torus_add(major_radius=58.0, minor_radius=1.8, major_segments=32, minor_segments=8, location=(0, 0, 34.0))
    ring = bpy.context.object
    ring.scale = (1.25 * scale_x, 0.72, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    ring.data.materials.append(glow)

    batch_and_export(filename, [steel, glass, plinth, glow])


# ── 7. Lingnan Ancient City Gate (南头古城门楼) ──────────────────────────────
def build_ancient_gate():
    reset_scene()
    grey_brick = make_mat('AncientGate Lingnan grey brick', (0.48, 0.49, 0.50), 0.88, 0.0)
    crimson = make_mat('AncientGate crimson timber', (0.58, 0.12, 0.10), 0.62, 0.04)
    tile = make_mat('AncientGate dark clay tile', (0.20, 0.22, 0.23), 0.68, 0.06)
    gold = make_mat('AncientGate gold plaque', (0.86, 0.68, 0.24), 0.30, 0.78)
    dark_arch = make_mat('AncientGate arch shadow', (0.12, 0.12, 0.13), 0.92, 0.0)

    # Massive battered grey-brick city wall base flanking a walkable 5.4m arch passage
    for sx in (-8.2, 8.2):
        box(f'WallPier_{sx}', (sx, 0, 4.2), (10.8, 9.6, 8.4), grey_brick)
    box('WallBridge', (0, 0, 7.2), (6.0, 9.6, 2.4), grey_brick)
    box('ArchRecess', (0, 0, 3.0), (5.2, 9.2, 6.0), dark_arch)
    # Battlement crenels along the rampart
    for cx in range(-12, 13, 3):
        box(f'CrenelF_{cx}', (cx, -4.5, 9.0), (1.8, 0.65, 1.3), grey_brick)
        box(f'CrenelB_{cx}', (cx, 4.5, 9.0), (1.8, 0.65, 1.3), grey_brick)
    # Double-eave crimson timber gatehouse pavilion (8.4..17.5m)
    box('Gatehouse_Hall', (0, 0, 10.6), (14.5, 6.8, 4.2), crimson)
    box('Gatehouse_Plaque', (0, -3.55, 11.8), (3.4, 0.22, 1.35), gold)
    # Lower & upper sweeping hip roofs
    for idx, (rz, rw, rd, rh) in enumerate([(12.6, 17.8, 9.4, 2.1), (14.8, 14.2, 7.2, 2.6)]):
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=1.0, radius2=0.35, depth=rh, location=(0, 0, rz + rh * 0.5), rotation=(0, 0, pi / 4))
        rf = bpy.context.object
        rf.scale = (rw * 0.72, rd * 0.72, 1.0)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        rf.data.materials.append(tile)
    box('Roof_Ridge', (0, 0, 17.55), (8.2, 0.42, 0.45), gold)
    batch_and_export('landmark-ancient-gate.glb', [grey_brick, crimson, tile, gold, dark_arch])


# ── 8. Lingnan 7-Tier Octagonal Pagoda (岭南古塔) ────────────────────────────
def build_pagoda():
    reset_scene()
    brick = make_mat('Pagoda Lingnan red brick', (0.58, 0.22, 0.16), 0.88, 0.0)
    tile = make_mat('Pagoda emerald glazed tile', (0.10, 0.34, 0.22), 0.42, 0.10)
    stone = make_mat('Pagoda granite base', (0.64, 0.62, 0.58), 0.86, 0.0)
    gold = make_mat('Pagoda bronze spire', (0.80, 0.64, 0.24), 0.30, 0.82)

    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=11.0, depth=2.0, location=(0, 0, 1.0))
    bpy.context.object.data.materials.append(stone)
    z = 2.0
    for s in range(7):
        r = 6.4 * (1.0 - s * 0.075)
        h = 4.6 * (1.0 - s * 0.04)
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=r, depth=h, location=(0, 0, z + h * 0.5))
        bpy.context.object.data.materials.append(brick)
        bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=r + 2.2 * (1.0 - s * 0.05), radius2=r * 0.94, depth=1.4, location=(0, 0, z + h + 0.45))
        bpy.context.object.data.materials.append(tile)
        z += h + 0.65
    bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=3.2, radius2=0.35, depth=3.4, location=(0, 0, z + 1.7))
    bpy.context.object.data.materials.append(tile)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.22, depth=5.2, location=(0, 0, z + 5.2))
    bpy.context.object.data.materials.append(gold)
    batch_and_export('landmark-pagoda.glb', [brick, tile, stone, gold])


# ── 9. Standard GBA Supertall Glass Spire (湾区标准超高层尖塔) ───────────────
def build_supertall_spire():
    reset_scene()
    glass = build_curtain_wall_pbr('Supertall silver-blue glass', 3200, tint=(0.16, 0.29, 0.42))
    fin = make_mat('Supertall brushed aluminum', (0.82, 0.86, 0.90), 0.26, 0.78)
    podium = make_mat('Supertall granite base', (0.62, 0.63, 0.64), 0.82, 0.02)
    crown = make_mat('Supertall illuminated spire', (0.90, 0.96, 1.0), 0.18, 0.14, emission=(0.76, 0.90, 1.0), emission_strength=1.1)

    box('ST_Podium', (0, 0, 10.0), (52.0, 52.0, 20.0), podium)
    for idx, (z0, z1, w) in enumerate([(20, 110, 40), (110, 195, 35), (195, 265, 29), (265, 305, 22)]):
        box(f'ST_T_{idx}', (0, 0, (z0 + z1) * 0.5), (w, w, z1 - z0), glass)
        for sx in (-1, 1):
            for sy in (-1, 1):
                box(f'ST_F_{idx}_{sx}_{sy}', (sx * (w * 0.5 + 0.4), sy * (w * 0.5 + 0.4), (z0 + z1) * 0.5), (1.4, 1.4, z1 - z0), fin)
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=14.0, radius2=0.5, depth=35.0, location=(0, 0, 322.5), rotation=(0, 0, pi / 4))
    bpy.context.object.data.materials.append(crown)
    batch_and_export('landmark-supertall-spire.glb', [glass, fin, podium, crown], uv_mats=(glass,))


if __name__ == '__main__':
    build_mo_tower()
    build_zh_hengqin_ifc()
    build_fs_qiandenghu_twin()
    build_bay_wheel()
    build_cocoon_shell('landmark-stadium-shell.glb', 1.0)
    build_cocoon_shell('landmark-cocoon.glb', 0.85)
    build_ancient_gate()
    build_pagoda()
    build_supertall_spire()
