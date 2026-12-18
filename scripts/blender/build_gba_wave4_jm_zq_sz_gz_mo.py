"""Wave 4 GBA 11-City Blender PBR Builder: Jiangmen, Zhaoqing, Shenzhen Ping An, Guangzhou CTF, Macau Grand Lisboa.

Completes 11/11 Greater Bay Area cities with authentic 1:1 PBR Draco GLBs (preserveFacade=True):
  1. Jiangmen Kaiping Diaolou Ruishi Tower (开平碉楼「瑞石楼」) -> landmark-jiangmen-diaolou.glb
  2. Zhaoqing Seven Star Crags Archway (肇庆七星岩牌坊) -> landmark-zhaoqing-qixing.glb
  3. Shenzhen Ping An Finance Centre (深圳平安金融中心 599m) -> landmark-pingan.glb
  4. Guangzhou CTF Finance Centre (广州周大福金融中心东塔 530m) -> landmark-gz-ctf.glb
  5. Macau Grand Lisboa (澳门新葡京酒店 261m) -> landmark-mo-grand-lisboa.glb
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
            dx = (hmap[y * size + xp] - hmap[y * size + xm]) * 1.7
            dy = (hmap[yp * size + x] - hmap[ym * size + x]) * 1.7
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


def box(name, center, size, mat):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=center)
    o = bpy.context.object
    o.name = name
    o.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(mat)
    return o


# ── 1. JIANGMEN: Kaiping Diaolou Ruishi Tower (开平碉楼「瑞石楼」28m) ─────────
def build_jiangmen_diaolou():
    reset_scene()
    stucco = make_mat('Diaolou weathered ochre stucco', (0.64, 0.56, 0.44), 0.88, 0.0)
    trim = make_mat('Diaolou baroque cream trim', (0.80, 0.75, 0.65), 0.84, 0.0)
    iron = make_mat('Diaolou iron shutters', (0.12, 0.13, 0.14), 0.52, 0.65)
    dome = make_mat('Diaolou green-grey dome', (0.34, 0.40, 0.36), 0.68, 0.12)

    # Fortified 6-story main rectangular masonry shaft (10.5m x 9.2m x 19m)
    box('Diaolou_Plinth', (0, 0, 0.6), (11.6, 10.2, 1.2), trim)
    box('Diaolou_Shaft', (0, 0, 10.2), (10.4, 9.0, 18.0), stucco)
    # Horizontal floor stringcourses & armored iron shuttered windows
    for fl in range(6):
        fz = 1.6 + fl * 2.95
        box(f'Course_{fl}', (0, 0, fz + 2.7), (10.75, 9.35, 0.28), trim)
        for wx in (-3.2, 0.0, 3.2):
            box(f'WinF_{fl}_{wx}', (wx, -4.55, fz + 1.4), (1.15, 0.22, 1.65), iron)
            box(f'WinB_{fl}_{wx}', (wx, 4.55, fz + 1.4), (1.15, 0.22, 1.65), iron)
            box(f'WinLintelF_{fl}_{wx}', (wx, -4.62, fz + 2.35), (1.45, 0.30, 0.22), trim)
        for wy in (-2.4, 2.4):
            box(f'WinL_{fl}_{wy}', (-5.25, wy, fz + 1.4), (0.22, 1.15, 1.65), iron)
            box(f'WinR_{fl}_{wy}', (5.25, wy, fz + 1.4), (0.22, 1.15, 1.65), iron)

    # 7th-floor cantilevered Roman colonnade gallery + 4 corner fortified turrets!
    box('Gallery_Slab', (0, 0, 19.6), (12.2, 10.8, 0.65), trim)
    box('Gallery_Core', (0, 0, 21.4), (8.4, 7.2, 3.2), stucco)
    box('Gallery_Roof', (0, 0, 23.2), (12.4, 11.0, 0.6), trim)
    for sx in (-1, 1):
        for sy in (-1, 1):
            bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=1.05, depth=3.6, location=(sx * 5.6, sy * 4.9, 21.6))
            bpy.context.object.data.materials.append(stucco)
            bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=1.22, radius2=0.1, depth=1.5, location=(sx * 5.6, sy * 4.9, 24.1))
            bpy.context.object.data.materials.append(dome)
    for cx in (-3.4, -1.1, 1.1, 3.4):
        for sy in (-5.0, 5.0):
            bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.22, depth=3.0, location=(cx, sy, 21.4))
            bpy.context.object.data.materials.append(trim)

    # 8th-9th floor Byzantine octagonal pavilion & dome (reaching 28.5m)
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=3.4, depth=2.8, location=(0, 0, 24.9))
    bpy.context.object.data.materials.append(trim)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=2.7, location=(0, 0, 26.5))
    bpy.context.object.data.materials.append(dome)

    batch_and_export('landmark-jiangmen-diaolou.glb', [stucco, trim, iron, dome])


# ── 2. ZHAOQING: Seven Star Crags Archway (肇庆七星岩牌坊) ────────────────────
def build_zhaoqing_qixing():
    reset_scene()
    vermilion = make_mat('Qixing vermilion pillar', (0.64, 0.12, 0.10), 0.56, 0.04)
    emerald_tile = make_mat('Qixing green glazed tile', (0.06, 0.34, 0.20), 0.36, 0.10)
    granite = make_mat('Qixing white granite', (0.82, 0.80, 0.76), 0.84, 0.0)
    gold_plaque = make_mat('Qixing gold inscription', (0.86, 0.68, 0.24), 0.30, 0.76)

    # Broad stepped granite ceremonial platform (22m x 7m)
    box('Platform_Lower', (0, 0, 0.35), (22.0, 7.2, 0.7), granite)
    box('Platform_Upper', (0, 0, 0.90), (20.2, 5.8, 0.45), granite)

    # 4 Main Vermilion Pillars with Carved Granite Drum Bases (3 bays)
    pillar_xs = (-7.6, -2.8, 2.8, 7.6)
    for i, px in enumerate(pillar_xs):
        h = 10.6 if abs(px) < 4.0 else 8.4
        box(f'DrumBase_{i}', (px, 0, 1.8), (1.35, 1.35, 1.45), granite)
        bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.46, depth=h, location=(px, 0, 1.1 + h * 0.5))
        bpy.context.object.data.materials.append(vermilion)

    # Ornate horizontal lintels & gilded central "七星岩" plaque
    box('Lintel_Center_Low', (0, 0, 8.6), (6.4, 0.95, 0.85), vermilion)
    box('Lintel_Center_High', (0, 0, 10.2), (6.6, 1.05, 0.95), vermilion)
    box('Gold_Plaque', (0, -0.56, 9.45), (3.4, 0.16, 1.25), gold_plaque)
    box('Gold_Plaque_Back', (0, 0.56, 9.45), (3.4, 0.16, 1.25), gold_plaque)
    for sx in (-5.2, 5.2):
        box(f'Lintel_Side_{sx}', (sx, 0, 7.2), (5.2, 0.85, 0.8), vermilion)

    # Authentic Triple-Tiered Green-Glazed Lingnan Hip Roofs with Upturned Ridges
    def roof_tier(name, cx, z, w, d, h):
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=1.0, radius2=0.35, depth=h, location=(cx, 0, z + h * 0.5), rotation=(0, 0, pi / 4))
        rf = bpy.context.object
        rf.name = name
        rf.scale = (w * 0.72, d * 0.72, 1.0)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        rf.data.materials.append(emerald_tile)
        box(f'{name}_Ridge', (cx, 0, z + h + 0.18), (w * 0.56, 0.34, 0.36), gold_plaque)

    roof_tier('Roof_Center_Top', 0.0, 10.9, 8.2, 3.6, 2.2)
    roof_tier('Roof_Side_L', -5.2, 7.8, 6.4, 3.0, 1.8)
    roof_tier('Roof_Side_R', 5.2, 7.8, 6.4, 3.0, 1.8)

    batch_and_export('landmark-zhaoqing-qixing.glb', [vermilion, emerald_tile, granite, gold_plaque])


# ── 3. SHENZHEN: Ping An Finance Centre (深圳平安金融中心 599m) ────────────────
def build_sz_pingan():
    reset_scene()
    glass = build_curtain_wall_pbr('PingAn blue-silver glass', 5990, tint=(0.15, 0.27, 0.40), mullion=(0.82, 0.86, 0.90))
    steel = make_mat('PingAn stainless mega-chevron', (0.84, 0.87, 0.91), 0.24, 0.82)
    podium = make_mat('PingAn limestone podium', (0.66, 0.66, 0.64), 0.80, 0.04)
    crown = make_mat('PingAn faceted sky crown', (0.90, 0.96, 1.0), 0.18, 0.18, emission=(0.76, 0.90, 1.0), emission_strength=1.05)

    # Grand Futian podium (0..26m)
    box('PingAn_Podium', (0, 0, 13.0), (66.0, 66.0, 26.0), podium)

    # 8 tapering faceted stone-and-glass tiers rising to 555m + 44m diamond pyramid crown (599m)
    tiers = [
        (26.0, 130.0, 52.0),
        (130.0, 240.0, 48.0),
        (240.0, 345.0, 43.5),
        (345.0, 440.0, 38.5),
        (440.0, 520.0, 33.0),
        (520.0, 560.0, 27.5),
    ]
    for idx, (z0, z1, w) in enumerate(tiers):
        box(f'PA_Tier_{idx}', (0, 0, (z0 + z1) * 0.5), (w, w, z1 - z0), glass)
        # Signature 8 massive tapering stainless-steel corner mega-columns (2 per corner)
        h = w * 0.5
        for sx in (-1, 1):
            for sy in (-1, 1):
                box(f'PA_ColA_{idx}_{sx}_{sy}', (sx * (h + 0.6), sy * (h - 4.2), (z0 + z1) * 0.5), (2.2, 3.0, z1 - z0), steel)
                box(f'PA_ColB_{idx}_{sx}_{sy}', (sx * (h - 4.2), sy * (h + 0.6), (z0 + z1) * 0.5), (3.0, 2.2, z1 - z0), steel)

    # Faceted 4-sided diamond crown tapering cleanly from 560m to 599m!
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=19.8, radius2=0.8, depth=39.0, location=(0, 0, 579.5), rotation=(0, 0, pi / 4))
    bpy.context.object.data.materials.append(crown)
    # 4 corner stainless-steel crown ribs meeting at 599m apex
    for k in range(4):
        ang = k * pi / 2 + pi / 4
        ca, sa = cos(ang), sin(ang)
        p0 = Vector((ca * 19.6, sa * 19.6, 560.0))
        p1 = Vector((0.0, 0.0, 599.0))
        dv = p1 - p0
        bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=1.1, depth=dv.length, location=(p0 + p1) * 0.5)
        r = bpy.context.object
        r.rotation_euler = dv.normalized().to_track_quat('Z', 'Y').to_euler()
        r.data.materials.append(steel)

    batch_and_export('landmark-pingan.glb', [glass, steel, podium, crown], uv_mats=(glass,))


# ── 4. GUANGZHOU: CTF Finance Centre East Tower (广州周大福金融中心东塔 530m) ─
def build_gz_ctf():
    reset_scene()
    glass = build_curtain_wall_pbr('GZ_CTF warm-ivory terracotta glass', 5300, tint=(0.18, 0.29, 0.39), mullion=(0.90, 0.87, 0.81))
    terracotta = make_mat('GZ_CTF ivory terracotta mullions', (0.88, 0.85, 0.79), 0.72, 0.05)
    podium = make_mat('GZ_CTF granite base', (0.64, 0.63, 0.60), 0.82, 0.02)
    crown = make_mat('GZ_CTF sky terrace glow', (1.0, 0.94, 0.80), 0.22, 0.05, emission=(1.0, 0.90, 0.68), emission_strength=1.0)

    box('CTF_Podium', (0, 0, 12.0), (66.0, 62.0, 24.0), podium)

    # Iconic KPF 4-stage asymmetrical stepped setbacks up to 530m!
    # Full footprint rises to 310m, then steps back asymmetrically at 310m, 405m, 480m, 530m
    setbacks = [
        (24.0, 310.0, 0.0, 0.0, 52.0, 52.0),
        (310.0, 405.0, -3.5, 3.5, 45.0, 45.0),
        (405.0, 480.0, -7.0, 7.0, 38.0, 38.0),
        (480.0, 530.0, -10.5, 10.5, 30.0, 30.0),
    ]
    for idx, (z0, z1, cx, cy, sx, sy) in enumerate(setbacks):
        box(f'CTF_Tier_{idx}', (cx, cy, (z0 + z1) * 0.5), (sx, sy, z1 - z0), glass)
        # Warm glowing sky-garden terrace rim at each setback
        box(f'CTF_Glow_{idx}', (cx, cy, z1 - 1.5), (sx + 0.6, sy + 0.6, 2.4), crown)
        # Crisp ivory terracotta corner ribs
        for ix in (-1, 1):
            for iy in (-1, 1):
                box(f'CTF_Rib_{idx}_{ix}_{iy}', (cx + ix * (sx * 0.5 + 0.4), cy + iy * (sy * 0.5 + 0.4), (z0 + z1) * 0.5), (1.8, 1.8, z1 - z0), terracotta)

    batch_and_export('landmark-gz-ctf.glb', [glass, terracotta, podium, crown], uv_mats=(glass,))


# ── 5. MACAU: Grand Lisboa (澳门新葡京酒店 261m) ──────────────────────────────
def build_mo_grand_lisboa():
    reset_scene()
    gold_glass = build_curtain_wall_pbr('GrandLisboa gold lotus glass', 2610, tint=(0.56, 0.43, 0.14), mullion=(0.94, 0.80, 0.34))
    gold_rib = make_mat('GrandLisboa brushed gold ribs', (0.88, 0.72, 0.24), 0.24, 0.86)
    egg_glow = make_mat('GrandLisboa LED lotus dome', (0.98, 0.78, 0.26), 0.18, 0.35, emission=(1.0, 0.72, 0.18), emission_strength=1.15)
    podium = make_mat('GrandLisboa granite base', (0.58, 0.55, 0.50), 0.80, 0.05)

    # Base podium + Iconic 48m Faceted Golden LED Egg Dome
    bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=38.0, depth=10.0, location=(0, 0, 5.0))
    bpy.context.object.data.materials.append(podium)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=14, radius=28.0, location=(0, 0, 30.0))
    egg = bpy.context.object
    egg.scale = (1.15, 1.0, 0.92)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    egg.data.materials.append(egg_glow)

    # Iconic 261m Sculpted Golden Lotus-Petal Skyscraper rising behind/through the dome!
    # 3 interlocking curved golden lotus blades fanning outward & tapering to 261m
    petal_specs = [
        (0.0, 0.0, 42.0, 232.0, 44.0, 14.0, 0.0),
        (-12.0, -4.0, 42.0, 205.0, 32.0, 11.0, 0.32),
        (12.0, -4.0, 42.0, 205.0, 32.0, 11.0, -0.32),
    ]
    for idx, (px, py, z0, z1, w, d, rot_z) in enumerate(petal_specs):
        # Tapered lotus blade (wider in middle, narrow at crown)
        segs = 6
        for s in range(segs):
            t0 = s / float(segs)
            t1 = (s + 1) / float(segs)
            zm = z0 + (z1 - z0) * ((t0 + t1) * 0.5)
            sh = (z1 - z0) / float(segs) + 0.5
            bulge = 0.72 + 0.38 * sin(t0 * pi)
            tw = w * bulge * (1.0 - t0 * 0.45)
            td = d * (1.0 - t0 * 0.35)
            p = box(f'LotusBlade_{idx}_{s}', (px, py, zm), (tw, td, sh), gold_glass)
            p.rotation_euler.z = rot_z
            bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    # Golden lotus crown finial & spire (reaching 261m)
    bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=9.5, radius2=0.5, depth=29.0, location=(0, 0, 246.5))
    bpy.context.object.data.materials.append(gold_rib)

    batch_and_export('landmark-mo-grand-lisboa.glb', [gold_glass, gold_rib, egg_glow, podium], uv_mats=(gold_glass,))


if __name__ == '__main__':
    build_jiangmen_diaolou()
    build_zhaoqing_qixing()
    build_sz_pingan()
    build_gz_ctf()
    build_mo_grand_lisboa()
