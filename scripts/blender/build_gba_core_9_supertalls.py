"""Layer 1 (Part A) — Rebuild 9 Tier-1 GBA Supertall Skyscrapers in metres with true PBR curtain walls.

Rebuilds and Draco-exports with preserveFacade=True:
  1. landmark-sz-kk100.glb        (深圳京基 100 · 441.8m)
  2. landmark-sz-diwang.glb       (深圳地王大厦 · 384m)
  3. landmark-sz-onebay.glb       (深圳湾一号 T7 · 341m)
  4. landmark-tencent-binhai.glb  (深圳腾讯滨海大厦 · 246m)
  5. landmark-dji-skycity.glb     (深圳大疆天空之城 · 213m)
  6. landmark-hanking-center.glb  (深圳汉京中心 · 359m)
  7. landmark-gz-ifc.glb          (广州西塔 IFC · 438.6m)
  8. landmark-gz-citic.glb        (广州中信广场 · 390.2m)
  9. landmark-hk-central-plaza.glb(香港中环广场 · 374m)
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


# ── 1. Shenzhen KK100 (京基 100 · 441.8m) ────────────────────────────────────
def build_sz_kk100():
    reset_scene()
    glass = build_curtain_wall_pbr('KK100 crystal blue-silver glass', 4418, tint=(0.17, 0.30, 0.43))
    rib = make_mat('KK100 stainless arch rib', (0.84, 0.87, 0.91), 0.24, 0.80)
    podium = make_mat('KK100 granite podium', (0.64, 0.64, 0.62), 0.82, 0.02)
    crown = make_mat('KK100 sky garden glow', (0.94, 0.97, 1.0), 0.18, 0.12, emission=(0.82, 0.92, 1.0), emission_strength=1.1)

    box('KK_Podium', (0, 0, 11.0), (62.0, 48.0, 22.0), podium)
    # Iconic graceful parabolic arch profile tapering smoothly up to 441.8m
    segs = 12
    for i in range(segs):
        t0 = i / float(segs)
        t1 = (i + 1) / float(segs)
        zm = 22.0 + 419.8 * ((t0 + t1) * 0.5)
        sh = 419.8 / float(segs) + 0.6
        # Elliptical arch silhouette in X, gentle taper in Y
        wx = 56.0 * max(0.18, (1.0 - (t0 ** 1.9) * 0.82))
        wy = 34.0 * (1.0 - t0 * 0.42)
        box(f'KK_Seg_{i}', (0, 0, zm), (wx, wy, sh), glass if i < segs - 1 else crown)
        for sx in (-1, 1):
            box(f'KK_Rib_{i}_{sx}', (sx * (wx * 0.5 + 0.45), 0, zm), (1.8, wy * 0.92, sh), rib)
    batch_and_export('landmark-sz-kk100.glb', [glass, rib, podium, crown], uv_mats=(glass,))


# ── 2. Shenzhen Diwang Tower (地王大厦 · 384m) ───────────────────────────────
def build_sz_diwang():
    reset_scene()
    glass = build_curtain_wall_pbr('Diwang emerald-green glass', 3840, tint=(0.10, 0.34, 0.30), mullion=(0.76, 0.84, 0.82))
    steel = make_mat('Diwang silver spires', (0.84, 0.87, 0.90), 0.24, 0.82)
    podium = make_mat('Diwang granite base', (0.60, 0.62, 0.60), 0.82, 0.02)
    beacon = make_mat('Diwang beacon', (1.0, 0.22, 0.16), 0.2, 0.0, emission=(1.0, 0.18, 0.12), emission_strength=2.2)

    box('DW_Podium', (0, 0, 12.0), (66.0, 44.0, 24.0), podium)
    # Main wide emerald shaft + twin stepped wing shoulders (24..325m)
    box('DW_Core', (0, 0, 174.5), (34.0, 30.0, 301.0), glass)
    for sx in (-1, 1):
        box(f'DW_Wing_{sx}', (sx * 22.0, 0, 146.0), (14.0, 22.0, 244.0), glass)
        # Sloped crown shoulder + 59m twin antenna spires reaching 384m!
        bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=1.2, radius2=0.16, depth=59.0, location=(sx * 10.5, 0, 325.0 + 29.5))
        bpy.context.object.data.materials.append(steel)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=0.55, location=(sx * 10.5, 0, 384.0))
        bpy.context.object.data.materials.append(beacon)
    batch_and_export('landmark-sz-diwang.glb', [glass, steel, podium, beacon], uv_mats=(glass,))


# ── 3. Shenzhen Bay One T7 (深圳湾一号 · 341m) ───────────────────────────────
def build_sz_onebay():
    reset_scene()
    glass = build_curtain_wall_pbr('OneBay coastal silver-blue glass', 3410, tint=(0.18, 0.32, 0.44))
    champagne = make_mat('OneBay champagne diagrid', (0.84, 0.78, 0.68), 0.28, 0.72)
    podium = make_mat('OneBay marble podium', (0.76, 0.75, 0.72), 0.78, 0.04)
    crown = make_mat('OneBay helipad crown glow', (0.96, 0.94, 0.86), 0.20, 0.10, emission=(1.0, 0.90, 0.68), emission_strength=1.1)

    box('OB_Podium', (0, 0, 10.0), (54.0, 44.0, 20.0), podium)
    for idx, (z0, z1, sx, sy) in enumerate([(20, 120, 44, 34), (120, 225, 40, 31), (225, 315, 35, 27), (315, 341, 29, 23)]):
        box(f'OB_T_{idx}', (0, 0, (z0 + z1) * 0.5), (sx, sy, z1 - z0), glass)
        box(f'OB_Belt_{idx}', (0, 0, z1 - 1.2), (sx + 0.8, sy + 0.8, 2.2), champagne)
    box('OB_Crown', (0, 0, 339.5), (30.0, 24.0, 3.0), crown)
    batch_and_export('landmark-sz-onebay.glb', [glass, champagne, podium, crown], uv_mats=(glass,))


# ── 4. Tencent Binhai Mansion (腾讯滨海大厦 · 246m) ──────────────────────────
def build_tencent_binhai():
    reset_scene()
    glass = build_curtain_wall_pbr('Tencent Binhai tech-blue glass', 2460, tint=(0.15, 0.28, 0.42))
    frame = make_mat('Tencent aluminum skybridge', (0.80, 0.84, 0.88), 0.28, 0.74)
    podium = make_mat('Tencent plaza granite', (0.64, 0.65, 0.66), 0.82, 0.02)
    glow = make_mat('Tencent skybridge glow', (0.86, 0.94, 1.0), 0.18, 0.15, emission=(0.68, 0.88, 1.0), emission_strength=1.0)

    box('TB_Podium', (0, 0, 8.0), (110.0, 56.0, 16.0), podium)
    # South Tower (246m) & North Tower (194m)
    box('TB_SouthTower', (-28.0, 0, 16.0 + 115.0), (36.0, 34.0, 230.0), glass)
    box('TB_NorthTower', (28.0, 0, 16.0 + 89.0), (34.0, 32.0, 178.0), glass)
    # 3 Iconic Multi-Story Skybridges (Cultural, Health, Knowledge Links!)
    for idx, (bz, bh) in enumerate([(34.0, 14.0), (108.0, 16.0), (168.0, 14.0)]):
        box(f'TB_Bridge_{idx}', (0, 0, bz), (26.0, 22.0, bh), glass)
        box(f'TB_BridgeFrame_{idx}', (0, 0, bz + bh * 0.5), (27.0, 23.0, 1.6), frame)
        box(f'TB_BridgeGlow_{idx}', (0, 0, bz - bh * 0.5), (27.0, 23.0, 1.4), glow)
    batch_and_export('landmark-tencent-binhai.glb', [glass, frame, podium, glow], uv_mats=(glass,))


# ── 5. DJI Sky City (大疆天空之城 · 213m) ────────────────────────────────────
def build_dji_skycity():
    reset_scene()
    glass = build_curtain_wall_pbr('DJI ultra-clear glass', 2130, tint=(0.18, 0.30, 0.40))
    steel = make_mat('DJI dark structural steel', (0.20, 0.23, 0.27), 0.36, 0.78)
    podium = make_mat('DJI concrete plinth', (0.62, 0.63, 0.64), 0.82, 0.02)
    glow = make_mat('DJI bridge glow', (0.94, 0.97, 1.0), 0.20, 0.12, emission=(0.82, 0.92, 1.0), emission_strength=1.0)

    box('DJI_Podium', (0, 0, 6.0), (112.0, 48.0, 12.0), podium)
    # Twin structural cores (East 213m, West 195m)
    box('DJI_CoreE', (-28.0, 0, 106.5), (16.0, 16.0, 213.0), steel)
    box('DJI_CoreW', (28.0, 0, 97.5), (16.0, 16.0, 195.0), steel)
    # 6 Cantilevered Floating Glass Volumes suspended from the twin cores!
    cubes = [
        (-28.0, 12.0, 48.0, 32.0, 24.0, 28.0),
        (-28.0, -12.0, 108.0, 34.0, 24.0, 32.0),
        (-28.0, 10.0, 172.0, 32.0, 22.0, 30.0),
        (28.0, -12.0, 56.0, 32.0, 24.0, 28.0),
        (28.0, 12.0, 118.0, 34.0, 24.0, 32.0),
        (28.0, -10.0, 168.0, 30.0, 22.0, 26.0),
    ]
    for i, (cx, cy, cz, sx, sy, sz) in enumerate(cubes):
        box(f'DJI_Cube_{i}', (cx, cy, cz), (sx, sy, sz), glass)
        box(f'DJI_TrussTop_{i}', (cx, cy, cz + sz * 0.5 + 0.8), (sx + 1.2, sy + 1.2, 1.6), steel)
    # Iconic 96m-high 90m-span Suspension Skybridge
    box('DJI_Skybridge', (0, 0, 96.0), (44.0, 10.0, 8.5), glow)
    for sy in (-5.2, 5.2):
        tube(f'DJI_CableL_{sy}', Vector((-20.0, sy, 140.0)), Vector((0.0, sy, 100.0)), 0.45, steel, 6)
        tube(f'DJI_CableR_{sy}', Vector((20.0, sy, 140.0)), Vector((0.0, sy, 100.0)), 0.45, steel, 6)
    batch_and_export('landmark-dji-skycity.glb', [glass, steel, podium, glow], uv_mats=(glass,))


# ── 6. Hanking Center (汉京中心 · 359m) ──────────────────────────────────────
def build_hanking_center():
    reset_scene()
    glass = build_curtain_wall_pbr('Hanking crisp silver glass', 3590, tint=(0.20, 0.30, 0.38))
    white_steel = make_mat('Hanking white steel exoskeleton', (0.90, 0.91, 0.92), 0.32, 0.62)
    core_mat = make_mat('Hanking detached core', (0.48, 0.50, 0.53), 0.72, 0.15)
    podium = make_mat('Hanking granite plinth', (0.62, 0.62, 0.60), 0.82, 0.02)

    box('HKC_Podium', (0, 0, 10.0), (58.0, 48.0, 20.0), podium)
    # Main tower + iconic detached structural elevator core linked by sky-bridges
    box('HKC_Main', (-8.0, 0, 189.5), (34.0, 32.0, 339.0), glass)
    box('HKC_Core', (18.0, 0, 189.5), (14.0, 18.0, 339.0), core_mat)
    for bz in (75.0, 155.0, 235.0, 315.0):
        box(f'HKC_Link_{int(bz)}', (10.0, 0, bz), (8.0, 12.0, 10.0), white_steel)
    # Dramatic diagonal white steel exoskeleton bracing
    for z in range(20, 320, 60):
        tube(f'HKC_DiagF_{z}', Vector((-25.5, -16.5, z)), Vector((9.5, -16.5, z + 60)), 1.05, white_steel, 6)
        tube(f'HKC_DiagB_{z}', Vector((9.5, 16.5, z)), Vector((-25.5, 16.5, z + 60)), 1.05, white_steel, 6)
    batch_and_export('landmark-hanking-center.glb', [glass, white_steel, core_mat, podium], uv_mats=(glass,))


# ── 7. Guangzhou IFC West Tower (广州西塔 · 438.6m) ──────────────────────────
def build_gz_ifc():
    reset_scene()
    glass = build_curtain_wall_pbr('GZ_IFC crystal diagrid glass', 4386, tint=(0.16, 0.30, 0.44))
    diagrid = make_mat('GZ_IFC silver diagrid', (0.82, 0.86, 0.90), 0.26, 0.78)
    podium = make_mat('GZ_IFC stone plinth', (0.64, 0.64, 0.62), 0.82, 0.02)

    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=36.0, depth=18.0, location=(0, 0, 9.0))
    bpy.context.object.data.materials.append(podium)
    # Smoothly bulging & tapering rounded-triangular crystal obelisk (18..438.6m)
    segs = 14
    for i in range(segs):
        t = i / float(segs)
        z0 = 18.0 + 420.6 * t
        z1 = 18.0 + 420.6 * ((i + 1) / float(segs))
        r0 = 26.0 * (1.0 + 0.16 * sin(t * pi)) * (1.0 - t * 0.38)
        r1 = 26.0 * (1.0 + 0.16 * sin(((i + 1) / float(segs)) * pi)) * (1.0 - ((i + 1) / float(segs)) * 0.38)
        bpy.ops.mesh.primitive_cone_add(vertices=18, radius1=r0, radius2=r1, depth=(z1 - z0) + 0.4, location=(0, 0, (z0 + z1) * 0.5))
        bpy.context.object.data.materials.append(glass)
        if i % 2 == 1:
            bpy.ops.mesh.primitive_torus_add(major_radius=r1 + 0.35, minor_radius=0.55, major_segments=18, minor_segments=6, location=(0, 0, z1))
            bpy.context.object.data.materials.append(diagrid)
    batch_and_export('landmark-gz-ifc.glb', [glass, diagrid, podium], uv_mats=(glass,))


# ── 8. Guangzhou CITIC Plaza (广州中信广场 · 390.2m) ─────────────────────────
def build_gz_citic():
    reset_scene()
    glass = build_curtain_wall_pbr('CITIC champagne-silver glass', 3902, tint=(0.28, 0.32, 0.34), mullion=(0.86, 0.84, 0.78))
    metal = make_mat('CITIC champagne spires', (0.84, 0.82, 0.76), 0.28, 0.74)
    podium = make_mat('CITIC granite base', (0.68, 0.66, 0.62), 0.82, 0.02)

    box('CITIC_Podium', (0, 0, 12.0), (64.0, 54.0, 24.0), podium)
    box('CITIC_Main', (0, 0, 173.0), (46.0, 44.0, 298.0), glass)
    box('CITIC_Crown', (0, 0, 326.0), (36.0, 34.0, 14.0), metal)
    for sx in (-10.0, 10.0):
        bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=1.4, radius2=0.18, depth=57.2, location=(sx, 0, 333.0 + 28.6))
        bpy.context.object.data.materials.append(metal)
    batch_and_export('landmark-gz-citic.glb', [glass, metal, podium], uv_mats=(glass,))


# ── 9. Hong Kong Central Plaza (香港中环广场 · 374m) ─────────────────────────
def build_hk_central_plaza():
    reset_scene()
    glass = build_curtain_wall_pbr('CentralPlaza gold-silver glass', 3740, tint=(0.44, 0.38, 0.22), mullion=(0.90, 0.84, 0.64))
    gold = make_mat('CentralPlaza gold pyramid crown', (0.86, 0.74, 0.38), 0.26, 0.80)
    podium = make_mat('CentralPlaza Wanchai granite', (0.66, 0.64, 0.60), 0.82, 0.02)
    clock_glow = make_mat('CentralPlaza time beacon', (1.0, 0.90, 0.60), 0.20, 0.1, emission=(1.0, 0.84, 0.44), emission_strength=1.4)

    # Iconic 3-sided chamfered triangular gold-and-silver skyscraper (0..309m) + pyramid crown + mast (374m)
    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=34.0, depth=22.0, location=(0, 0, 11.0))
    bpy.context.object.data.materials.append(podium)
    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=27.0, depth=287.0, location=(0, 0, 22.0 + 143.5))
    bpy.context.object.data.materials.append(glass)
    # Stepped golden triangular pyramid crown (309..338m)
    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=24.0, radius2=3.5, depth=29.0, location=(0, 0, 309.0 + 14.5))
    bpy.context.object.data.materials.append(gold)
    # Illuminated 36m time-keeping needle spire reaching 374m
    bpy.ops.mesh.primitive_cone_add(vertices=10, radius1=1.8, radius2=0.22, depth=36.0, location=(0, 0, 338.0 + 18.0))
    bpy.context.object.data.materials.append(clock_glow)
    batch_and_export('landmark-hk-central-plaza.glb', [glass, gold, podium, clock_glow], uv_mats=(glass,))


if __name__ == '__main__':
    build_sz_kk100()
    build_sz_diwang()
    build_sz_onebay()
    build_tencent_binhai()
    build_dji_skycity()
    build_hanking_center()
    build_gz_ifc()
    build_gz_citic()
    build_hk_central_plaza()
