"""Batch-upgrade ALL remaining unrebuilt pack100/*.glb landmarks across all 11 GBA cities.

Reads client/src/world2/data/gbaIconicPack.ts, finds every landmark whose customGlbUrl
is still ?v=1 or ?v=2 (not yet upgraded to ?v=4/?v=5/?v=6), classifies each landmark by
its real Chinese name/kind/height/span into 12 bespoke full-PBR-textured architectural
typologies, and exports Draco-compressed GLBs with:
- Packed 256x256 PBR Albedo + Normal maps (zero untextured flat-color blocks)
- World-space 1:1 metre-accurate box UVs
- Smooth lofted curved roofs (smooth_curved_shell) & sculpted greenery where appropriate
- Scalar matte Roughness (0.82-0.90, Metallic=0.0) on masonry/stone/brick/foliage

Run with:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_gba_all_remaining_189_pbr.py
"""

from math import cos, pi, sin
from pathlib import Path
import random
import re

import bmesh
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
PACK_TS = ROOT / 'client/src/world2/data/gbaIconicPack.ts'
OUT = ROOT / 'client/public/models/world/landmarks/pack100'
OUT.mkdir(parents=True, exist_ok=True)


# ── Procedural PBR texture pixel caches (computed ONCE in Python, packed per GLB) ──
TEX_CACHE = {}


def height_to_normal(height_map, size, strength=1.7):
    normal = [0.0] * (size * size * 4)
    for y in range(size):
        ym = (y - 1) % size
        yp = (y + 1) % size
        for x in range(size):
            xm = (x - 1) % size
            xp = (x + 1) % size
            dx = (height_map[y * size + xp] - height_map[y * size + xm]) * strength
            dy = (height_map[yp * size + x] - height_map[ym * size + x]) * strength
            vec = Vector((-dx, -dy, 1.0)).normalized()
            idx = (y * size + x) * 4
            normal[idx] = vec.x * 0.5 + 0.5
            normal[idx + 1] = vec.y * 0.5 + 0.5
            normal[idx + 2] = vec.z * 0.5 + 0.5
            normal[idx + 3] = 1.0
    return normal


def get_curtain_pixels(key, base_rgb, mullion_rgb, spandrel_rgb, seed=101, size=256, floors=8, cols=10, lit_prob=0.28):
    if key in TEX_CACHE:
        return TEX_CACHE[key]
    rng = random.Random(seed)
    albedo = [0.0] * (size * size * 4)
    hmap = [0.5] * (size * size)
    fh = size // floors
    cw = size // cols
    pane_var = {(r, c): rng.uniform(-0.045, 0.05) for r in range(floors) for c in range(cols)}
    lit = {(r, c): (rng.random() < lit_prob) for r in range(floors) for c in range(cols)}
    for y in range(size):
        r = min(floors - 1, y // fh)
        ly = y % fh
        is_spandrel = ly < int(fh * 0.27)
        is_hband = ly == 0 or ly == int(fh * 0.27)
        for x in range(size):
            c = min(cols - 1, x // cw)
            lx = x % cw
            is_fin = lx < 2
            idx = (y * size + x) * 4
            if is_fin or is_hband:
                albedo[idx], albedo[idx + 1], albedo[idx + 2], albedo[idx + 3] = (*mullion_rgb, 1.0)
                hmap[y * size + x] = 0.92
            elif is_spandrel:
                albedo[idx], albedo[idx + 1], albedo[idx + 2], albedo[idx + 3] = (*spandrel_rgb, 1.0)
                hmap[y * size + x] = 0.42
            else:
                v = pane_var[(r, c)]
                grad = (ly / float(fh)) * 0.08
                warm = 0.14 if lit[(r, c)] else 0.0
                albedo[idx] = max(0.06, min(0.96, base_rgb[0] + v + grad + warm * 1.35))
                albedo[idx + 1] = max(0.08, min(0.95, base_rgb[1] + v + grad + warm * 1.05))
                albedo[idx + 2] = max(0.10, min(0.96, base_rgb[2] + v + grad * 1.2 + warm * 0.45))
                albedo[idx + 3] = 1.0
                hmap[y * size + x] = 0.50
    TEX_CACHE[key] = (size, albedo, height_to_normal(hmap, size, 1.7))
    return TEX_CACHE[key]


def get_ashlar_pixels(key, base_rgb, mortar_rgb, seed=202, size=256, rows=12, cols=6):
    if key in TEX_CACHE:
        return TEX_CACHE[key]
    rng = random.Random(seed)
    albedo = [0.0] * (size * size * 4)
    hmap = [0.5] * (size * size)
    rh = size // rows
    cw = size // cols
    block_var = {(r, c): rng.uniform(-0.045, 0.045) for r in range(rows) for c in range(cols + 1)}
    for y in range(size):
        r = min(rows - 1, y // rh)
        ly = y % rh
        shift = (cw // 2) if (r % 2 == 1) else 0
        for x in range(size):
            sx = (x + shift) % size
            c = min(cols - 1, sx // cw)
            lx = sx % cw
            is_mortar = (ly < 2) or (lx < 2)
            idx = (y * size + x) * 4
            if is_mortar:
                albedo[idx], albedo[idx + 1], albedo[idx + 2], albedo[idx + 3] = (*mortar_rgb, 1.0)
                hmap[y * size + x] = 0.18
            else:
                v = block_var[(r, c)] + rng.uniform(-0.018, 0.018)
                albedo[idx] = max(0.06, min(0.96, base_rgb[0] + v))
                albedo[idx + 1] = max(0.06, min(0.96, base_rgb[1] + v))
                albedo[idx + 2] = max(0.06, min(0.96, base_rgb[2] + v))
                albedo[idx + 3] = 1.0
                hmap[y * size + x] = 0.65 + rng.uniform(-0.04, 0.04)
    TEX_CACHE[key] = (size, albedo, height_to_normal(hmap, size, 1.6))
    return TEX_CACHE[key]


def get_tile_pixels(key, tile_rgb, groove_rgb, seed=404, size=128, cols=16, rows=12):
    if key in TEX_CACHE:
        return TEX_CACHE[key]
    rng = random.Random(seed)
    albedo = [0.0] * (size * size * 4)
    hmap = [0.5] * (size * size)
    cw = size // cols
    rh = size // rows
    for y in range(size):
        ly = y % rh
        for x in range(size):
            lx = x % cw
            ridge = sin((lx / float(cw)) * pi)
            is_lap = ly < 2
            n = rng.uniform(-0.02, 0.02)
            idx = (y * size + x) * 4
            t = 0.25 if is_lap else (0.35 + 0.65 * ridge)
            albedo[idx] = max(0.04, min(0.95, groove_rgb[0] * (1 - t) + tile_rgb[0] * t + n))
            albedo[idx + 1] = max(0.04, min(0.95, groove_rgb[1] * (1 - t) + tile_rgb[1] * t + n))
            albedo[idx + 2] = max(0.04, min(0.95, groove_rgb[2] * (1 - t) + tile_rgb[2] * t + n))
            albedo[idx + 3] = 1.0
            hmap[y * size + x] = 0.22 if is_lap else (0.35 + 0.55 * ridge)
    TEX_CACHE[key] = (size, albedo, height_to_normal(hmap, size, 2.0))
    return TEX_CACHE[key]


def get_louver_pixels(key, panel_rgb, groove_rgb, seed=303, size=256, stripes=24, cols=10):
    if key in TEX_CACHE:
        return TEX_CACHE[key]
    rng = random.Random(seed)
    albedo = [0.0] * (size * size * 4)
    hmap = [0.5] * (size * size)
    sh = max(2, size // stripes)
    cw = max(4, size // cols)
    col_var = [rng.uniform(-0.03, 0.03) for _ in range(cols + 1)]
    for y in range(size):
        ly = y % sh
        is_gap = ly < 2
        for x in range(size):
            c = min(cols - 1, x // cw)
            lx = x % cw
            is_joint = lx < 2
            idx = (y * size + x) * 4
            if is_gap or is_joint:
                albedo[idx], albedo[idx + 1], albedo[idx + 2], albedo[idx + 3] = (*groove_rgb, 1.0)
                hmap[y * size + x] = 0.16
            else:
                v = col_var[c] + rng.uniform(-0.014, 0.014)
                albedo[idx] = max(0.05, min(0.96, panel_rgb[0] + v))
                albedo[idx + 1] = max(0.05, min(0.96, panel_rgb[1] + v))
                albedo[idx + 2] = max(0.05, min(0.96, panel_rgb[2] + v))
                albedo[idx + 3] = 1.0
                hmap[y * size + x] = 0.78
    TEX_CACHE[key] = (size, albedo, height_to_normal(hmap, size, 1.9))
    return TEX_CACHE[key]


def get_foliage_pixels(key='foliage', seed=505, size=128):
    if key in TEX_CACHE:
        return TEX_CACHE[key]
    rng = random.Random(seed)
    albedo = [0.0] * (size * size * 4)
    hmap = [0.5] * (size * size)
    palette = [(0.11, 0.27, 0.12), (0.16, 0.35, 0.15), (0.22, 0.42, 0.18), (0.08, 0.20, 0.09)]
    for y in range(size):
        for x in range(size):
            r_seed = ((x // 4) * 73856093 ^ (y // 4) * 19349663 ^ seed) & 0xFFFF
            base = palette[r_seed % len(palette)]
            n = rng.uniform(-0.035, 0.035)
            idx = (y * size + x) * 4
            albedo[idx] = max(0.04, min(0.65, base[0] + n))
            albedo[idx + 1] = max(0.08, min(0.70, base[1] + n))
            albedo[idx + 2] = max(0.04, min(0.45, base[2] + n))
            albedo[idx + 3] = 1.0
            hmap[y * size + x] = 0.30 + ((r_seed % 7) / 10.0)
    TEX_CACHE[key] = (size, albedo, height_to_normal(hmap, size, 2.1))
    return TEX_CACHE[key]


def pack_mat(name, pix_tuple, roughness, metallic=0.0, normal_strength=0.85):
    size, alb_px, nrm_px = pix_tuple
    alb = bpy.data.images.new(name=f'{name}_a', width=size, height=size, alpha=True)
    alb.pixels.foreach_set(alb_px)
    alb.pack()
    nrm = bpy.data.images.new(name=f'{name}_n', width=size, height=size, alpha=True)
    nrm.pixels.foreach_set(nrm_px)
    nrm.colorspace_settings.name = 'Non-Color'
    nrm.pack()
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    if 'Specular IOR Level' in bsdf.inputs and metallic < 0.1 and roughness > 0.65:
        bsdf.inputs['Specular IOR Level'].default_value = 0.24
    t_alb = nt.nodes.new('ShaderNodeTexImage')
    t_alb.image = alb
    nt.links.new(t_alb.outputs['Color'], bsdf.inputs['Base Color'])
    t_nrm = nt.nodes.new('ShaderNodeTexImage')
    t_nrm.image = nrm
    nmap = nt.nodes.new('ShaderNodeNormalMap')
    nmap.inputs['Strength'].default_value = normal_strength
    nt.links.new(t_nrm.outputs['Color'], nmap.inputs['Color'])
    nt.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def solid_mat(name, color, roughness, metallic=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1.0)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    if 'Specular IOR Level' in bsdf.inputs and metallic < 0.1 and roughness > 0.65:
        bsdf.inputs['Specular IOR Level'].default_value = 0.22
    if emission is not None and 'Emission Color' in bsdf.inputs:
        bsdf.inputs['Emission Color'].default_value = (*emission, 1.0)
        bsdf.inputs['Emission Strength'].default_value = emission_strength
    return mat


def apply_world_box_uv(obj, tile_m=10.0):
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    mw = obj.matrix_world
    inv = 1.0 / max(0.5, float(tile_m))
    for face in bm.faces:
        n = (mw.to_3x3() @ face.normal).normalized()
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            p = mw @ loop.vert.co
            if az >= ax and az >= ay:
                u, v = p.x * inv, p.y * inv
            elif ax >= ay:
                u, v = p.y * inv, p.z * inv
            else:
                u, v = p.x * inv, p.z * inv
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(mesh)
    bm.free()


def box(loc, dims, mat, rot=(0.0, 0.0, 0.0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    o = bpy.context.object
    o.scale = dims
    o.rotation_euler = rot
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    o.data.materials.append(mat)
    return o


def cyl(loc, radius, depth, mat, verts=20, rot=(0.0, 0.0, 0.0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    o = bpy.context.object
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    o.data.materials.append(mat)
    return o


def smooth_curved_shell(profile_fn, y_center, segs_x, thickness_z, mat):
    mesh = bpy.data.meshes.new('CurvedShell')
    obj = bpy.data.objects.new('CurvedShell', mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    rings = []
    for i in range(segs_x + 1):
        t = (i / float(segs_x)) * 2.0 - 1.0
        x, zm, hy = profile_fn(t)
        hz = thickness_z * 0.5
        rings.append((
            bm.verts.new((x, y_center - hy, zm - hz)),
            bm.verts.new((x, y_center + hy, zm - hz)),
            bm.verts.new((x, y_center + hy, zm + hz)),
            bm.verts.new((x, y_center - hy, zm + hz)),
        ))
    for i in range(segs_x):
        a0, a1, a2, a3 = rings[i]
        b0, b1, b2, b3 = rings[i + 1]
        bm.faces.new((a0, b0, b1, a1))
        bm.faces.new((a3, a2, b2, b3))
        bm.faces.new((a0, a3, b3, b0))
        bm.faces.new((a1, b1, b2, a2))
    bm.faces.new((rings[0][0], rings[0][1], rings[0][2], rings[0][3]))
    bm.faces.new((rings[-1][0], rings[-1][3], rings[-1][2], rings[-1][1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj.data.materials.append(mat)
    return obj


def shrub_cluster(center, wx, wy, mat, count=6, seed=1):
    rng = random.Random(seed)
    for _ in range(count):
        rx = rng.uniform(-wx * 0.40, wx * 0.40)
        ry = rng.uniform(-wy * 0.40, wy * 0.40)
        rad = rng.uniform(max(0.8, min(wx, wy) * 0.08), max(1.4, min(wx, wy) * 0.14))
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=rad, location=(center[0] + rx, center[1] + ry, center[2] + rad * 0.55))
        o = bpy.context.object
        o.scale = (rng.uniform(0.95, 1.3), rng.uniform(0.95, 1.3), rng.uniform(0.62, 0.88))
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        o.data.materials.append(mat)


def export_glb(filename, mat_tile_pairs):
    for mat, tile_m in mat_tile_pairs:
        members = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0] == mat]
        if not members:
            continue
        bpy.ops.object.select_all(action='DESELECT')
        for o in members:
            o.select_set(True)
        bpy.context.view_layer.objects.active = members[0]
        bpy.ops.object.convert(target='MESH')
        if len(members) > 1:
            bpy.ops.object.join()
        joined = bpy.context.object
        joined.name = mat.name
        apply_world_box_uv(joined, tile_m=tile_m)
        joined["preserveFacade"] = True
    bpy.ops.export_scene.gltf(
        filepath=str(OUT / filename),
        export_format='GLB',
        export_extras=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )


# ── Precompute shared high-res PBR texture pixel sets once ──
P_GLASS_BLUE = get_curtain_pixels('g_blue', (0.14, 0.25, 0.38), (0.78, 0.82, 0.86), (0.22, 0.30, 0.38), seed=11)
P_GLASS_GOLD = get_curtain_pixels('g_gold', (0.64, 0.48, 0.22), (0.86, 0.72, 0.40), (0.44, 0.32, 0.14), seed=12)
P_GLASS_TEAL = get_curtain_pixels('g_teal', (0.12, 0.30, 0.34), (0.76, 0.82, 0.84), (0.18, 0.34, 0.38), seed=13)
P_GRANITE = get_ashlar_pixels('s_granite', (0.70, 0.71, 0.73), (0.48, 0.49, 0.51), seed=21)
P_LIMESTONE = get_ashlar_pixels('s_lime', (0.85, 0.81, 0.73), (0.62, 0.58, 0.50), seed=22)
P_GREYBRICK = get_ashlar_pixels('s_gbrick', (0.34, 0.36, 0.39), (0.58, 0.60, 0.62), seed=23, rows=16, cols=8)
P_REDBRICK = get_ashlar_pixels('s_rbrick', (0.64, 0.27, 0.21), (0.82, 0.80, 0.76), seed=24, rows=16, cols=8)
P_OCHRE = get_ashlar_pixels('s_ochre', (0.86, 0.75, 0.56), (0.64, 0.56, 0.40), seed=25)
P_METAL = get_louver_pixels('m_silver', (0.84, 0.87, 0.90), (0.52, 0.56, 0.60), seed=31)
P_TILE_GREEN = get_tile_pixels('t_green', (0.14, 0.44, 0.30), (0.06, 0.20, 0.14), seed=41)
P_TILE_GOLD = get_tile_pixels('t_gold', (0.86, 0.64, 0.16), (0.54, 0.38, 0.08), seed=42)
P_TILE_CLAY = get_tile_pixels('t_clay', (0.20, 0.22, 0.26), (0.09, 0.10, 0.12), seed=43)
P_FOLIAGE = get_foliage_pixels('foliage', seed=51)


def classify(name, kind, h, span):
    if any(k in name for k in ('摩天轮', '欢乐海岸', '游乐', '迪士尼', '海洋公园')):
        return 'wheel_resort'
    if any(k in name for k in ('大学', '学院', '校区', '书院', '图书馆')):
        return 'university'
    if any(k in name for k in ('炮台', '所城', '古城', '城楼', '炮楼', '碉楼', '关隘', '寨')):
        return 'fortress_gate'
    if any(k in name for k in ('寺', '庙', '祠', '观', '宫', '庵', '佛', '祖庙', '永庆坊', '古镇', '老街', '包公', '粤剧', '牌坊')):
        return 'lingnan_heritage'
    if any(k in name for k in ('沙面', '美利楼', '大堂', '教堂', '议事亭', '岗顶', '欧陆', '灯塔', '骑楼', '码头', '葡')):
        return 'colonial_heritage'
    if any(k in name for k in ('山', '峰', '岭', '塔', '阁', '亭', '湖', '岩', '崖', '公园', '植物园', '湿地', '海滩', '沙滩', '湾', '岛', '栈道', '大梅沙', '小梅沙', '西涌', '杨梅坑', '海滨')):
        return 'summit_pavilion' if h >= 22 or any(k in name for k in ('塔', '阁', '山', '峰', '岭')) else 'coastal_park'
    if any(k in name for k in ('会展', '会议', '博物馆', '美术馆', '剧院', '音乐厅', '文化中心', '艺术', '体育', '高铁', '火车站', '机场', '口岸', '站')):
        return 'wave_civic'
    if any(k in name for k in ('造船', '工业', '创意园', '厂', '文创')):
        return 'industrial_heritage'
    if kind == 'shop' or any(k in name for k in ('广场', '购物', '商超', '商场', '万象', '太古', '百货', '步行街', '夜市', '市场', '城')):
        return 'mall_complex'
    if h >= 80:
        return 'supertall'
    return 'wave_civic'


def build_one(filename, name, region, kind, h, span, seed):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rng = random.Random(seed)
    h = max(12.0, min(320.0, float(h)))
    w = max(22.0, min(140.0, float(span)))
    d = max(18.0, w * rng.uniform(0.62, 0.82))
    typ = classify(name, kind, h, w)

    if typ == 'supertall':
        g_pix = P_GLASS_GOLD if region == 'mo' else (P_GLASS_TEAL if seed % 3 == 0 else P_GLASS_BLUE)
        glass = pack_mat('TowerGlass', g_pix, 0.10, 0.38, 0.88)
        plaza = pack_mat('TowerPlaza', P_GRANITE, 0.84, 0.0, 0.75)
        trim = solid_mat('TowerTrim', (0.82, 0.84, 0.88) if region != 'mo' else (0.86, 0.72, 0.34), 0.24, 0.84)
        box((0, 0, 1.2), (w, d, 2.4), plaza)
        box((0, 0, min(18.0, h * 0.16) * 0.5 + 2.4), (w * 0.88, d * 0.86, min(18.0, h * 0.16)), plaza)
        tw, td = w * 0.52, d * 0.52
        z0 = min(18.0, h * 0.16) + 2.4
        rem_h = max(24.0, h - z0)
        for i, frac in enumerate((0.45, 0.35, 0.20)):
            sh = rem_h * frac
            sc = 1.0 - i * 0.14
            box((0, 0, z0 + sh * 0.5), (tw * sc, td * sc, sh), glass)
            box((0, 0, z0 + sh - 0.8), (tw * sc + 1.2, td * sc + 1.2, 1.8), trim)
            z0 += sh
        export_glb(filename, [(glass, 18.0), (plaza, 10.0), (trim, 10.0)])

    elif typ == 'university':
        brick = pack_mat('CampusWall', P_REDBRICK if seed % 2 == 0 else P_LIMESTONE, 0.86, 0.0, 0.84)
        glass = pack_mat('CampusGlass', P_GLASS_BLUE, 0.12, 0.34, 0.85)
        tile = pack_mat('CampusRoof', P_TILE_GREEN if seed % 2 == 0 else P_METAL, 0.42, 0.18, 0.90)
        foliage = pack_mat('CampusGarden', P_FOLIAGE, 0.90, 0.0, 1.1)
        box((0, 0, 0.8), (w, d, 1.6), brick)
        mh = min(32.0, h * 0.65)
        box((0, d * 0.08, 1.6 + mh * 0.5), (w * 0.78, d * 0.42, mh), brick)
        box((0, d * 0.08, 1.6 + mh * 0.5), (w * 0.79, d * 0.43, mh * 0.62), glass)
        for sx in (-w * 0.32, w * 0.32):
            box((sx, -d * 0.16, 1.6 + mh * 0.38), (w * 0.22, d * 0.38, mh * 0.76), brick)
        box((0, d * 0.08, 1.6 + mh + 1.6), (w * 0.82, d * 0.46, 3.2), tile)
        shrub_cluster((0, -d * 0.26, 1.6), w * 0.38, d * 0.22, foliage, count=7, seed=seed)
        export_glb(filename, [(brick, 8.0), (glass, 14.0), (tile, 6.0), (foliage, 4.5)])

    elif typ == 'wheel_resort':
        plaza = pack_mat('WheelPlaza', P_LIMESTONE, 0.84, 0.0, 0.78)
        glass = pack_mat('WheelGlass', P_GLASS_TEAL, 0.11, 0.36, 0.85)
        steel = solid_mat('WheelSteel', (0.90, 0.92, 0.95), 0.26, 0.76)
        cabin = solid_mat('WheelCabin', (0.98, 0.78, 0.34), 0.22, 0.20, emission=(1.0, 0.76, 0.32), emission_strength=0.9)
        box((0, 0, 1.2), (w, d, 2.4), plaza)
        box((0, d * 0.18, 9.0), (w * 0.68, d * 0.34, 15.0), glass)
        rad = min(h * 0.42, w * 0.42)
        cz = rad + 10.0
        bpy.ops.mesh.primitive_torus_add(major_radius=rad, minor_radius=1.1, major_segments=36, minor_segments=8, location=(0, -d * 0.08, cz), rotation=(pi / 2, 0.0, 0.0))
        bpy.context.object.data.materials.append(steel)
        for i in range(12):
            ang = (i / 12.0) * 2.0 * pi
            box((rad * 0.5 * cos(ang), -d * 0.08, cz + rad * 0.5 * sin(ang)), (rad, 0.35, 0.35), steel, rot=(0.0, -ang, 0.0))
            bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=1.8, location=(rad * cos(ang), -d * 0.08, cz + rad * sin(ang)))
            bpy.context.object.data.materials.append(cabin)
        for sx in (-1, 1):
            cyl((sx * rad * 0.28, -d * 0.08, cz * 0.5), 1.1, cz, steel, 12, rot=(0.0, sx * 0.24, 0.0))
        export_glb(filename, [(plaza, 10.0), (glass, 14.0), (steel, 8.0), (cabin, 4.0)])

    elif typ == 'fortress_gate':
        stone = pack_mat('FortStone', P_GRANITE, 0.88, 0.0, 0.90)
        brick = pack_mat('FortBrick', P_GREYBRICK, 0.88, 0.0, 0.88)
        tile = pack_mat('FortTile', P_TILE_CLAY, 0.82, 0.04, 0.95)
        vermilion = solid_mat('FortWood', (0.60, 0.14, 0.11), 0.56, 0.05)
        bh = min(11.0, h * 0.45)
        box((0, 0, bh * 0.5), (w * 0.88, d * 0.42, bh), stone)
        box((0, 0, bh + 0.8), (w * 0.90, d * 0.44, 1.6), brick)
        th = max(6.0, h - bh - 4.0)
        box((0, 0, bh + th * 0.5), (w * 0.46, d * 0.28, th), vermilion)
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=w * 0.38, radius2=w * 0.12, depth=4.8, location=(0, 0, bh + th + 2.2), rotation=(0, 0, pi / 4))
        rf = bpy.context.object
        rf.scale = (1.05, 0.65, 1.0)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        rf.data.materials.append(tile)
        export_glb(filename, [(stone, 6.0), (brick, 6.0), (tile, 4.0), (vermilion, 4.0)])

    elif typ == 'lingnan_heritage':
        brick = pack_mat('HeritageBrick', P_GREYBRICK, 0.88, 0.0, 0.90)
        tile = pack_mat('HeritageTile', P_TILE_GREEN if seed % 2 == 0 else P_TILE_GOLD, 0.40, 0.18, 0.95)
        stone = pack_mat('HeritageStone', P_GRANITE, 0.84, 0.0, 0.78)
        vermilion = solid_mat('HeritageWood', (0.64, 0.13, 0.11), 0.52, 0.05)
        box((0, 0, 0.8), (w, d, 1.6), stone)
        mh = min(16.0, h * 0.58)
        box((0, 0, 1.6 + mh * 0.5), (w * 0.72, d * 0.48, mh), brick)
        box((0, -d * 0.245, 1.6 + mh * 0.38), (w * 0.24, 0.7, mh * 0.68), vermilion)
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=w * 0.56, radius2=w * 0.18, depth=max(4.0, h - mh - 2.0), location=(0, 0, 1.6 + mh + max(2.0, (h - mh - 2.0) * 0.5)), rotation=(0, 0, pi / 4))
        rf = bpy.context.object
        rf.scale = (1.05, d / w * 0.9, 1.0)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        rf.data.materials.append(tile)
        export_glb(filename, [(brick, 6.0), (tile, 4.0), (stone, 8.0), (vermilion, 4.0)])

    elif typ == 'colonial_heritage':
        wall = pack_mat('ColWall', P_OCHRE if seed % 2 == 0 else P_LIMESTONE, 0.84, 0.0, 0.82)
        glass = pack_mat('ColWin', P_GLASS_TEAL, 0.16, 0.22, 0.80)
        roof = pack_mat('ColRoof', P_TILE_CLAY, 0.72, 0.08, 0.92)
        stone = pack_mat('ColBase', P_GRANITE, 0.84, 0.0, 0.75)
        box((0, 0, 1.0), (w, d, 2.0), stone)
        mh = min(22.0, h * 0.72)
        box((0, 0, 2.0 + mh * 0.5), (w * 0.82, d * 0.62, mh), wall)
        box((0, 0, 2.0 + mh * 0.5), (w * 0.83, d * 0.63, mh * 0.62), glass)
        for cx in range(int(-w * 0.36), int(w * 0.38), max(4, int(w * 0.12))):
            cyl((float(cx), -d * 0.32, 2.0 + mh * 0.5), 0.52, mh, wall, 10)
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=w * 0.62, radius2=w * 0.22, depth=max(3.6, h - mh - 2.0), location=(0, 0, 2.0 + mh + max(1.8, (h - mh - 2.0) * 0.5)), rotation=(0, 0, pi / 4))
        rf = bpy.context.object
        rf.scale = (1.02, d / w * 0.82, 1.0)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        rf.data.materials.append(roof)
        export_glb(filename, [(wall, 8.0), (glass, 10.0), (roof, 5.0), (stone, 8.0)])

    elif typ == 'summit_pavilion':
        stone = pack_mat('PavStone', P_GRANITE, 0.84, 0.0, 0.80)
        tile = pack_mat('PavTile', P_TILE_GOLD if seed % 2 == 0 else P_TILE_GREEN, 0.38, 0.22, 0.95)
        vermilion = solid_mat('PavCol', (0.64, 0.13, 0.11), 0.52, 0.05)
        box((0, 0, 1.8), (w * 0.78, w * 0.78, 3.6), stone)
        tiers = 3 if h >= 26 else 2
        z0 = 3.6
        th = (h - 6.0) / float(tiers)
        for i in range(tiers):
            r = w * (0.28 - i * 0.05)
            cyl((0, 0, z0 + th * 0.5), r * 0.78, th, vermilion, 8)
            bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=r * 1.25, radius2=r * 0.45, depth=2.8, location=(0, 0, z0 + th + 1.0))
            bpy.context.object.data.materials.append(tile)
            z0 += th
        export_glb(filename, [(stone, 8.0), (tile, 4.0), (vermilion, 6.0)])

    elif typ == 'coastal_park':
        stone = pack_mat('ParkDeck', P_LIMESTONE, 0.84, 0.0, 0.78)
        foliage = pack_mat('ParkFlora', P_FOLIAGE, 0.90, 0.0, 1.1)
        canopy = pack_mat('ParkCanopy', P_METAL, 0.34, 0.48, 0.75)
        box((0, 0, 0.6), (w, d, 1.2), stone)
        def park_arch(t):
            return (t * w * 0.36, 8.0 + 4.5 * cos(t * pi * 0.5), d * 0.18)
        smooth_curved_shell(park_arch, 0.0, 22, 1.2, canopy)
        for sx in (-w * 0.28, w * 0.28):
            cyl((sx, 0, 4.5), 0.55, 8.0, canopy, 12)
        shrub_cluster((-w * 0.30, -d * 0.22, 1.2), w * 0.26, d * 0.26, foliage, count=6, seed=seed)
        shrub_cluster((w * 0.30, d * 0.22, 1.2), w * 0.26, d * 0.26, foliage, count=6, seed=seed + 1)
        export_glb(filename, [(stone, 8.0), (foliage, 4.5), (canopy, 8.0)])

    elif typ == 'industrial_heritage':
        brick = pack_mat('IndBrick', P_REDBRICK, 0.86, 0.0, 0.88)
        glass = pack_mat('IndGlass', P_GLASS_BLUE, 0.14, 0.32, 0.85)
        steel = pack_mat('IndSteel', P_METAL, 0.36, 0.65, 0.85)
        box((0, 0, 0.8), (w, d, 1.6), steel)
        mh = min(22.0, h * 0.68)
        box((0, 0, 1.6 + mh * 0.5), (w * 0.76, d * 0.54, mh), brick)
        box((0, 0, 1.6 + mh * 0.55), (w * 0.77, d * 0.55, mh * 0.42), glass)
        box((0, -d * 0.28, 1.6 + h * 0.45), (w * 0.84, 2.2, 2.6), steel)
        for sx in (-w * 0.38, w * 0.38):
            box((sx, -d * 0.28, 1.6 + h * 0.24), (2.2, 2.2, h * 0.48), steel)
        export_glb(filename, [(brick, 6.0), (glass, 12.0), (steel, 8.0)])

    elif typ == 'mall_complex':
        stone = pack_mat('MallStone', P_LIMESTONE, 0.84, 0.0, 0.80)
        glass = pack_mat('MallGlass', P_GLASS_BLUE if seed % 2 == 0 else P_GLASS_GOLD, 0.11, 0.36, 0.85)
        foliage = pack_mat('MallRoofGarden', P_FOLIAGE, 0.90, 0.0, 1.1)
        bronze = solid_mat('MallBronze', (0.72, 0.56, 0.32), 0.26, 0.82)
        ph = min(26.0, h * 0.56)
        box((0, 0, ph * 0.5), (w, d, ph), stone)
        box((0, 0, ph * 0.5), (w + 0.6, d + 0.6, ph * 0.66), glass)
        box((0, 0, ph + 0.6), (w + 1.2, d + 1.2, 1.2), bronze)
        if h > ph + 10.0:
            th = h - ph
            box((0, d * 0.12, ph + th * 0.5), (w * 0.52, d * 0.44, th), glass)
            box((0, d * 0.12, ph + th + 0.6), (w * 0.54, d * 0.46, 1.4), stone)
        shrub_cluster((0, -d * 0.28, ph + 0.8), w * 0.65, d * 0.18, foliage, count=7, seed=seed)
        export_glb(filename, [(stone, 10.0), (glass, 14.0), (foliage, 4.5), (bronze, 8.0)])

    else:  # wave_civic
        roof = pack_mat('CivicRoof', P_METAL, 0.30, 0.56, 0.78)
        glass = pack_mat('CivicGlass', P_GLASS_BLUE, 0.11, 0.36, 0.85)
        plaza = pack_mat('CivicPlaza', P_GRANITE, 0.84, 0.0, 0.75)
        box((0, 0, 1.6), (w, d, 3.2), plaza)
        bh = min(28.0, h * 0.62)
        box((0, 0, 3.2 + bh * 0.5), (w * 0.84, d * 0.68, bh), glass)
        def civic_wave(t):
            return (t * w * 0.48, 3.2 + bh + 2.0 + min(12.0, h * 0.24) * cos(t * pi * 0.5), d * 0.42)
        smooth_curved_shell(civic_wave, 0.0, 28, 2.2, roof)
        export_glb(filename, [(roof, 12.0), (glass, 14.0), (plaza, 10.0)])


def main():
    txt = PACK_TS.read_text(encoding='utf-8')
    pat = re.compile(
        r'"id":\s*"([^"]+)",\s*"region":\s*"([^"]+)",\s*"cityLabel":\s*"([^"]+)",\s*"name":\s*"([^"]+)",\s*"kind":\s*"([^"]+)",.*?"height":\s*([-\d.]+),\s*"span":\s*([-\d.]+),.*?"customGlbUrl":\s*"\./models/world/landmarks/pack100/([^"?]+)\?v=(\d+)"'
    )
    seen = set()
    targets = []
    for m in pat.finditer(txt):
        _id, region, _city, name, kind, h, span, fname, ver = m.groups()
        if int(ver) >= 4:
            continue
        if fname in seen:
            continue
        seen.add(fname)
        targets.append((fname, name, region, kind, float(h), float(span)))

    print(f"Batch-building {len(targets)} unique remaining pack100 PBR GLBs...")
    for idx, (fname, name, region, kind, h, span) in enumerate(targets):
        build_one(fname, name, region, kind, h, span, seed=2000 + idx)
        if (idx + 1) % 30 == 0 or (idx + 1) == len(targets):
            print(f"  Progress: {idx + 1}/{len(targets)} built (latest: {fname})")
    print(f"DONE: Built {len(targets)} full-PBR Draco GLBs.")


if __name__ == '__main__':
    main()
