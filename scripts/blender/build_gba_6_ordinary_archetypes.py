"""Plan B (Full PBR Upgrade) — Rebuild the 6 Highest-Frequency GBA Ordinary Residential & Commercial Archetypes.

Every archetype is built in normalized 1x1x1 unit space (X in [-0.5, 0.5], Y in [-0.5, 0.5], Z in [0, 1.0])
with packed 256x256 PBR Albedo + Normal maps and normalized box UVs so gbaBuildingKit.ts InstancedMesh
renders crisp real masonry, ceramic tiles, and curtain-wall glass with ZERO flat-color blocks:
  1. gba-hk-screen-tower.glb    (港式高密度住宅 / 唐楼)
  2. gba-res-modern-tower.glb   (深广现代立体阳台高层住宅)
  3. gba-qilou-shophouse.glb    (岭南骑楼老街商铺)
  4. gba-office-glass.glb       (甲级玻璃幕墙写字楼)
  5. gba-commercial-mall.glb    (社区商业 Mall 裙楼)
  6. gba-urban-village.glb      (珠三角城中村精品公寓)
"""

from math import pi, sin
from pathlib import Path
import random

import bmesh
import bpy
from mathutils import Vector

OUT = Path(__file__).resolve().parents[2] / 'client/public/models/world/buildings'


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_packed_image(name, size, pixels_rgba, is_data=False):
    img = bpy.data.images.new(name=name, width=size, height=size, alpha=True)
    img.pixels.foreach_set(pixels_rgba)
    if is_data:
        img.colorspace_settings.name = 'Non-Color'
    img.pack()
    return img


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


def build_curtain_tex(name, base_rgb, mullion_rgb, spandrel_rgb, seed=101, size=256, floors=8, cols=10, lit_prob=0.26):
    rng = random.Random(seed)
    albedo = [0.0] * (size * size * 4)
    hmap = [0.5] * (size * size)
    fh, cw = size // floors, size // cols
    pvar = {(r, c): rng.uniform(-0.045, 0.05) for r in range(floors) for c in range(cols)}
    lit = {(r, c): (rng.random() < lit_prob) for r in range(floors) for c in range(cols)}
    for y in range(size):
        r = min(floors - 1, y // fh)
        ly = y % fh
        is_spandrel = ly < int(fh * 0.27)
        is_hband = ly == 0 or ly == int(fh * 0.27)
        for x in range(size):
            c = min(cols - 1, x // cw)
            lx = x % cw
            idx = (y * size + x) * 4
            if lx < 2 or is_hband:
                albedo[idx], albedo[idx + 1], albedo[idx + 2], albedo[idx + 3] = (*mullion_rgb, 1.0)
                hmap[y * size + x] = 0.92
            elif is_spandrel:
                albedo[idx], albedo[idx + 1], albedo[idx + 2], albedo[idx + 3] = (*spandrel_rgb, 1.0)
                hmap[y * size + x] = 0.42
            else:
                v = pvar[(r, c)]
                grad = (ly / float(fh)) * 0.08
                warm = 0.14 if lit[(r, c)] else 0.0
                albedo[idx] = max(0.06, min(0.96, base_rgb[0] + v + grad + warm * 1.3))
                albedo[idx + 1] = max(0.08, min(0.95, base_rgb[1] + v + grad + warm * 1.0))
                albedo[idx + 2] = max(0.10, min(0.96, base_rgb[2] + v + grad * 1.2 + warm * 0.4))
                albedo[idx + 3] = 1.0
                hmap[y * size + x] = 0.50
    return (
        make_packed_image(f'{name}_a', size, albedo, False),
        make_packed_image(f'{name}_n', size, height_to_normal(hmap, size, 1.7), True),
    )


def build_ashlar_tex(name, base_rgb, mortar_rgb, seed=202, size=256, rows=16, cols=8):
    rng = random.Random(seed)
    albedo = [0.0] * (size * size * 4)
    hmap = [0.5] * (size * size)
    rh, cw = size // rows, size // cols
    bvar = {(r, c): rng.uniform(-0.045, 0.045) for r in range(rows) for c in range(cols + 1)}
    for y in range(size):
        r = min(rows - 1, y // rh)
        ly = y % rh
        shift = (cw // 2) if (r % 2 == 1) else 0
        for x in range(size):
            sx = (x + shift) % size
            c = min(cols - 1, sx // cw)
            lx = sx % cw
            idx = (y * size + x) * 4
            if ly < 2 or lx < 2:
                albedo[idx], albedo[idx + 1], albedo[idx + 2], albedo[idx + 3] = (*mortar_rgb, 1.0)
                hmap[y * size + x] = 0.18
            else:
                v = bvar[(r, c)] + rng.uniform(-0.018, 0.018)
                albedo[idx] = max(0.06, min(0.96, base_rgb[0] + v))
                albedo[idx + 1] = max(0.06, min(0.96, base_rgb[1] + v))
                albedo[idx + 2] = max(0.06, min(0.96, base_rgb[2] + v))
                albedo[idx + 3] = 1.0
                hmap[y * size + x] = 0.65 + rng.uniform(-0.04, 0.04)
    return (
        make_packed_image(f'{name}_a', size, albedo, False),
        make_packed_image(f'{name}_n', size, height_to_normal(hmap, size, 1.6), True),
    )


def build_tile_tex(name, tile_rgb, groove_rgb, seed=303, size=128, cols=16, rows=12):
    rng = random.Random(seed)
    albedo = [0.0] * (size * size * 4)
    hmap = [0.5] * (size * size)
    cw, rh = size // cols, size // rows
    for y in range(size):
        ly = y % rh
        for x in range(size):
            lx = x % cw
            ridge = sin((lx / float(cw)) * pi)
            t = 0.25 if ly < 2 else (0.35 + 0.65 * ridge)
            n = rng.uniform(-0.02, 0.02)
            idx = (y * size + x) * 4
            albedo[idx] = max(0.04, min(0.95, groove_rgb[0] * (1 - t) + tile_rgb[0] * t + n))
            albedo[idx + 1] = max(0.04, min(0.95, groove_rgb[1] * (1 - t) + tile_rgb[1] * t + n))
            albedo[idx + 2] = max(0.04, min(0.95, groove_rgb[2] * (1 - t) + tile_rgb[2] * t + n))
            albedo[idx + 3] = 1.0
            hmap[y * size + x] = 0.22 if ly < 2 else (0.35 + 0.55 * ridge)
    return (
        make_packed_image(f'{name}_a', size, albedo, False),
        make_packed_image(f'{name}_n', size, height_to_normal(hmap, size, 1.9), True),
    )


def make_mat(name, color, roughness, metallic=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    if 'Specular IOR Level' in bsdf.inputs and metallic < 0.1 and roughness > 0.65:
        bsdf.inputs['Specular IOR Level'].default_value = 0.22
    if emission is not None and 'Emission Color' in bsdf.inputs:
        bsdf.inputs['Emission Color'].default_value = (*emission, 1)
        bsdf.inputs['Emission Strength'].default_value = emission_strength
    return mat


def make_tex_mat(name, alb_nrm, roughness, metallic=0.0, normal_strength=0.85):
    alb_img, nrm_img = alb_nrm
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    if 'Specular IOR Level' in bsdf.inputs and metallic < 0.1 and roughness > 0.65:
        bsdf.inputs['Specular IOR Level'].default_value = 0.24
    t_alb = nt.nodes.new('ShaderNodeTexImage')
    t_alb.image = alb_img
    nt.links.new(t_alb.outputs['Color'], bsdf.inputs['Base Color'])
    t_nrm = nt.nodes.new('ShaderNodeTexImage')
    t_nrm.image = nrm_img
    nmap = nt.nodes.new('ShaderNodeNormalMap')
    nmap.inputs['Strength'].default_value = normal_strength
    nt.links.new(t_nrm.outputs['Color'], nmap.inputs['Color'])
    nt.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def apply_unit_box_uv(obj, repeat=2.5):
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    mw = obj.matrix_world
    for face in bm.faces:
        n = (mw.to_3x3() @ face.normal).normalized()
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            p = mw @ loop.vert.co
            if az >= ax and az >= ay:
                u, v = (p.x + 0.5) * repeat, (p.y + 0.5) * repeat
            elif ax >= ay:
                u, v = (p.y + 0.5) * repeat, p.z * repeat
            else:
                u, v = (p.x + 0.5) * repeat, p.z * repeat
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(mesh)
    bm.free()


def box(name, center, size, mat):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=center)
    o = bpy.context.object
    o.name = name
    o.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(mat)
    return o


def cyl(name, center, radius, depth, mat, verts=12):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=center)
    o = bpy.context.object
    o.name = name
    o.data.materials.append(mat)
    return o


def batch_and_export(filename, mat_rep_pairs):
    for mat, rep in mat_rep_pairs:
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
        apply_unit_box_uv(joined, repeat=rep)
        joined["preserveFacade"] = True
    out_path = OUT / filename
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format='GLB',
        export_extras=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(f"BUILT {filename}: {out_path.stat().st_size // 1024} KB")


# ── 1. Hong Kong High-Density Residential / Tong Lau (港式高密住宅/唐楼) ──────
def build_hk_screen_tower():
    reset_scene()
    tile = make_tex_mat('HK mosaic ceramic tile', build_ashlar_tex('hk_tile', (0.82, 0.78, 0.72), (0.60, 0.56, 0.50), seed=1, rows=20, cols=12), 0.84, 0.0, 0.85)
    podium = make_tex_mat('HK granite shop podium', build_ashlar_tex('hk_pod', (0.52, 0.51, 0.49), (0.36, 0.35, 0.34), seed=2, rows=12, cols=8), 0.84, 0.0, 0.78)
    win = make_tex_mat('HK recessed window glass', build_curtain_tex('hk_win', (0.14, 0.22, 0.30), (0.68, 0.70, 0.74), (0.20, 0.26, 0.32), seed=3, floors=4, cols=6), 0.12, 0.40, 0.80)
    alum = make_mat('HK aluminum AC louver', (0.68, 0.71, 0.74), 0.34, 0.68)
    shop = make_mat('HK warm shopfront glass', (0.92, 0.84, 0.64), 0.18, 0.12, emission=(0.95, 0.82, 0.56), emission_strength=0.45)

    box('Podium_Core', (0, 0, 0.065), (0.96, 0.96, 0.13), podium)
    box('Shop_Glass_F', (0, 0.485, 0.055), (0.86, 0.02, 0.09), shop)
    box('Shop_Glass_B', (0, -0.485, 0.055), (0.86, 0.02, 0.09), shop)
    box('Awning', (0, 0, 0.132), (1.02, 1.02, 0.016), alum)
    box('Shaft', (0, 0, 0.54), (0.92, 0.90, 0.82), tile)
    for fl in range(8):
        z = 0.18 + fl * 0.095
        for bx in (-0.30, -0.10, 0.10, 0.30):
            for sy in (-1, 1):
                box(f'Bay_{fl}_{bx}_{sy}', (bx, sy * 0.465, z), (0.14, 0.04, 0.055), win)
                box(f'Sill_{fl}_{bx}_{sy}', (bx, sy * 0.472, z - 0.032), (0.16, 0.05, 0.012), tile)
                box(f'AC_{fl}_{bx}_{sy}', (bx + 0.06, sy * 0.468, z - 0.015), (0.045, 0.035, 0.03), alum)
        for by in (-0.25, 0.0, 0.25):
            for sx in (-1, 1):
                box(f'SideBay_{fl}_{by}_{sx}', (sx * 0.47, by, z), (0.035, 0.15, 0.055), win)
    box('Parapet', (0, 0, 0.96), (0.94, 0.92, 0.025), podium)
    box('Penthouse', (-0.12, 0.05, 0.98), (0.34, 0.30, 0.04), tile)
    box('WaterTank', (0.20, -0.10, 0.978), (0.22, 0.22, 0.036), alum)
    batch_and_export('gba-hk-screen-tower.glb', [(tile, 3.0), (podium, 2.5), (win, 4.0), (alum, 2.0), (shop, 2.0)])


# ── 2. SZ/GZ Modern Balcony High-Rise Residential (深广现代立体阳台高层住宅) ──
def build_res_modern_tower():
    reset_scene()
    stucco = make_tex_mat('Modern warm-grey stone stucco', build_ashlar_tex('res_stucco', (0.86, 0.85, 0.82), (0.66, 0.65, 0.62), seed=11, rows=16, cols=8), 0.84, 0.0, 0.78)
    podium = make_tex_mat('Modern dark granite lobby', build_ashlar_tex('res_pod', (0.40, 0.42, 0.44), (0.26, 0.28, 0.30), seed=12, rows=12, cols=6), 0.82, 0.02, 0.80)
    glass = make_tex_mat('Modern balcony glass', build_curtain_tex('res_glass', (0.16, 0.28, 0.38), (0.76, 0.80, 0.84), (0.24, 0.32, 0.40), seed=13, floors=6, cols=8), 0.11, 0.40, 0.82)
    alum = make_mat('Modern dark aluminum frame', (0.22, 0.25, 0.28), 0.36, 0.72)

    box('Lobby_Base', (0, 0, 0.055), (0.96, 0.96, 0.11), podium)
    box('Lobby_Glass', (0, 0, 0.055), (0.97, 0.80, 0.085), glass)
    box('Core', (0, 0, 0.53), (0.86, 0.84, 0.84), stucco)
    for px in (-0.42, -0.14, 0.14, 0.42):
        box(f'PierF_{px}', (px, 0.44, 0.53), (0.06, 0.06, 0.84), stucco)
        box(f'PierB_{px}', (px, -0.44, 0.53), (0.06, 0.06, 0.84), stucco)
    for fl in range(9):
        z = 0.15 + fl * 0.088
        for sy in (-1, 1):
            box(f'BalcSlab_{fl}_{sy}', (0, sy * 0.465, z), (0.90, 0.09, 0.014), stucco)
            box(f'BalcRail_{fl}_{sy}', (0, sy * 0.502, z + 0.022), (0.88, 0.012, 0.032), glass)
            box(f'BalcCap_{fl}_{sy}', (0, sy * 0.502, z + 0.038), (0.89, 0.016, 0.008), alum)
            box(f'WinBand_{fl}_{sy}', (0, sy * 0.425, z + 0.042), (0.80, 0.015, 0.062), glass)
        for sx in (-1, 1):
            box(f'SideSlab_{fl}_{sx}', (sx * 0.455, 0, z), (0.07, 0.74, 0.014), stucco)
            box(f'SideWin_{fl}_{sx}', (sx * 0.435, 0, z + 0.042), (0.015, 0.68, 0.058), glass)
    box('Crown_Ring', (0, 0, 0.965), (0.94, 0.92, 0.03), stucco)
    box('Roof_Core', (0, 0, 0.985), (0.48, 0.42, 0.03), alum)
    batch_and_export('gba-res-modern-tower.glb', [(stucco, 2.5), (podium, 2.5), (glass, 3.0), (alum, 2.0)])


# ── 3. Lingnan Qilou Heritage Shophouse (岭南骑楼老街商铺) ────────────────────
def build_qilou_shophouse():
    reset_scene()
    ochre = make_tex_mat('Qilou warm ochre plaster', build_ashlar_tex('ql_ochre', (0.84, 0.75, 0.58), (0.64, 0.56, 0.42), seed=21, rows=12, cols=6), 0.86, 0.0, 0.82)
    cream = make_tex_mat('Qilou cream cornice trim', build_ashlar_tex('ql_cream', (0.91, 0.88, 0.80), (0.72, 0.69, 0.62), seed=22, rows=12, cols=6), 0.84, 0.0, 0.72)
    shutter = make_mat('Qilou Manchurian green shutter', (0.14, 0.36, 0.24), 0.62, 0.06)
    glass = make_mat('Qilou warm shopfront glass', (0.94, 0.84, 0.60), 0.16, 0.14, emission=(0.95, 0.80, 0.50), emission_strength=0.42)
    tile = make_tex_mat('Qilou grey-green tile roof', build_tile_tex('ql_tile', (0.24, 0.30, 0.28), (0.12, 0.15, 0.14), seed=23), 0.76, 0.04, 0.95)

    box('GF_ShopCore', (0, -0.08, 0.17), (0.96, 0.78, 0.34), ochre)
    box('GF_ShopWindow', (0, 0.315, 0.15), (0.82, 0.02, 0.24), glass)
    for px in (-0.42, -0.14, 0.14, 0.42):
        box(f'ColBase_{px}', (px, 0.45, 0.05), (0.11, 0.11, 0.10), cream)
        box(f'ColShaft_{px}', (px, 0.45, 0.19), (0.085, 0.085, 0.26), cream)
    box('Arcade_Beam', (0, 0.45, 0.335), (0.98, 0.12, 0.05), cream)
    box('Upper_Body', (0, 0, 0.625), (0.98, 0.96, 0.55), ochre)
    for fl in range(2):
        z = 0.48 + fl * 0.24
        box(f'Cornice_{fl}', (0, 0, z - 0.11), (1.01, 0.99, 0.025), cream)
        for wx in (-0.30, 0.0, 0.30):
            box(f'WinF_{fl}_{wx}', (wx, 0.485, z), (0.17, 0.03, 0.14), shutter)
            box(f'LintelF_{fl}_{wx}', (wx, 0.492, z + 0.08), (0.21, 0.04, 0.025), cream)
            box(f'WinB_{fl}_{wx}', (wx, -0.485, z), (0.17, 0.03, 0.14), shutter)
    box('Parapet_Low', (0, 0.46, 0.92), (0.98, 0.08, 0.05), cream)
    box('Parapet_Mid', (0, 0.46, 0.955), (0.62, 0.08, 0.04), cream)
    box('Parapet_Top', (0, 0.46, 0.985), (0.28, 0.08, 0.03), cream)
    box('Roof_Deck', (0, -0.02, 0.91), (0.94, 0.88, 0.03), tile)
    batch_and_export('gba-qilou-shophouse.glb', [(ochre, 2.5), (cream, 2.5), (shutter, 2.0), (glass, 2.0), (tile, 3.0)])


# ── 4. Grade-A Glass Curtain-Wall Office Tower (甲级玻璃幕墙写字楼) ───────────
def build_office_glass():
    reset_scene()
    glass = make_tex_mat('Office silver-blue glass', build_curtain_tex('off_glass', (0.16, 0.29, 0.41), (0.78, 0.82, 0.86), (0.22, 0.32, 0.42), seed=31, floors=10, cols=10), 0.10, 0.42, 0.88)
    alum = make_mat('Office anodized aluminum fins', (0.78, 0.82, 0.86), 0.26, 0.78)
    louver = make_mat('Office mechanical louver', (0.30, 0.35, 0.40), 0.52, 0.45)
    lobby = make_mat('Office transparent lobby glass', (0.88, 0.92, 0.96), 0.12, 0.25, emission=(0.86, 0.92, 0.98), emission_strength=0.35)

    box('Lobby_Core', (0, 0, 0.06), (0.88, 0.88, 0.12), lobby)
    box('Canopy', (0, 0.48, 0.10), (0.58, 0.12, 0.015), alum)
    box('Tower_Glass', (0, 0, 0.535), (0.94, 0.92, 0.83), glass)
    for fx in (-0.44, -0.29, -0.15, 0.0, 0.15, 0.29, 0.44):
        box(f'FinF_{fx}', (fx, 0.468, 0.545), (0.018, 0.024, 0.86), alum)
        box(f'FinB_{fx}', (fx, -0.468, 0.545), (0.018, 0.024, 0.86), alum)
    for fy in (-0.42, -0.21, 0.0, 0.21, 0.42):
        box(f'FinL_{fy}', (-0.478, fy, 0.545), (0.024, 0.018, 0.86), alum)
        box(f'FinR_{fy}', (0.478, fy, 0.545), (0.024, 0.018, 0.86), alum)
    for z in (0.24, 0.36, 0.48, 0.62, 0.74, 0.86):
        box(f'Spandrel_{z}', (0, 0, z), (0.955, 0.935, 0.012), alum)
    box('Mech_Band', (0, 0, 0.55), (0.952, 0.932, 0.045), louver)
    box('Crown_Frame', (0, 0, 0.975), (0.96, 0.94, 0.045), alum)
    box('Roof_Core', (0, 0, 0.965), (0.58, 0.54, 0.04), louver)
    batch_and_export('gba-office-glass.glb', [(glass, 2.5), (alum, 2.0), (louver, 2.0), (lobby, 2.0)])


# ── 5. Community Commercial Mall Podium (社区商业 Mall 裙楼) ──────────────────
def build_commercial_mall():
    reset_scene()
    stone = make_tex_mat('Mall champagne limestone', build_ashlar_tex('cm_stone', (0.86, 0.82, 0.75), (0.64, 0.60, 0.54), seed=41, rows=12, cols=8), 0.82, 0.0, 0.80)
    gold = make_mat('Mall champagne gold louver', (0.78, 0.66, 0.40), 0.28, 0.78)
    glass = make_tex_mat('Mall atrium curtain glass', build_curtain_tex('cm_glass', (0.16, 0.28, 0.38), (0.78, 0.68, 0.44), (0.24, 0.30, 0.38), seed=42, floors=6, cols=8), 0.10, 0.40, 0.85)
    retail = make_mat('Mall backlit retail bay', (0.96, 0.88, 0.68), 0.16, 0.12, emission=(1.0, 0.86, 0.58), emission_strength=0.52)

    box('Mall_Main', (0, -0.04, 0.44), (0.96, 0.88, 0.88), stone)
    box('Atrium_Glass', (0, 0.43, 0.48), (0.52, 0.08, 0.86), glass)
    box('Canopy_Gold', (0, 0.49, 0.26), (0.62, 0.12, 0.025), gold)
    for sx in (-0.36, 0.36):
        box(f'ShopBay_{sx}', (sx, 0.41, 0.14), (0.22, 0.04, 0.22), retail)
    for gx in (-0.44, -0.38, -0.32, 0.32, 0.38, 0.44):
        box(f'GoldFin_{gx}', (gx, 0.425, 0.58), (0.018, 0.04, 0.58), gold)
    box('Parapet', (0, -0.02, 0.90), (0.98, 0.90, 0.05), stone)
    box('Skylight', (0, 0.0, 0.955), (0.46, 0.42, 0.08), glass)
    box('Skylight_Trim', (0, 0.0, 0.995), (0.48, 0.44, 0.015), gold)
    batch_and_export('gba-commercial-mall.glb', [(stone, 2.5), (gold, 2.0), (glass, 2.5), (retail, 2.0)])


# ── 6. PRD Urban Village Boutique Apartment (珠三角城中村精品公寓) ────────────
def build_urban_village():
    reset_scene()
    tile_w = make_tex_mat('Village white ceramic tile', build_ashlar_tex('uv_white', (0.85, 0.84, 0.80), (0.64, 0.63, 0.60), seed=51, rows=20, cols=12), 0.84, 0.0, 0.85)
    tile_o = make_tex_mat('Village ochre mosaic band', build_ashlar_tex('uv_ochre', (0.74, 0.58, 0.42), (0.54, 0.42, 0.30), seed=52, rows=16, cols=10), 0.84, 0.0, 0.82)
    steel = make_mat('Village stainless grille', (0.76, 0.80, 0.84), 0.28, 0.80)
    win = make_tex_mat('Village dark window glass', build_curtain_tex('uv_win', (0.14, 0.20, 0.26), (0.72, 0.76, 0.80), (0.20, 0.24, 0.28), seed=53, floors=4, cols=6), 0.14, 0.36, 0.80)
    shop = make_mat('Village convenience shop', (0.94, 0.88, 0.68), 0.18, 0.10, emission=(0.98, 0.88, 0.62), emission_strength=0.48)

    box('GF_Base', (0, 0, 0.09), (0.96, 0.96, 0.18), tile_o)
    box('GF_Shop', (0, 0.485, 0.075), (0.82, 0.02, 0.13), shop)
    box('GF_Awning', (0, 0.50, 0.165), (0.94, 0.08, 0.02), tile_o)
    box('Shaft', (0, 0, 0.55), (0.94, 0.92, 0.74), tile_w)
    for fl in range(5):
        z = 0.24 + fl * 0.135
        box(f'Band_{fl}', (0, 0, z - 0.055), (0.955, 0.935, 0.022), tile_o)
        for wx in (-0.28, 0.0, 0.28):
            for sy in (-1, 1):
                box(f'Win_{fl}_{wx}_{sy}', (wx, sy * 0.465, z), (0.18, 0.03, 0.075), win)
                box(f'Cage_{fl}_{wx}_{sy}', (wx, sy * 0.485, z), (0.19, 0.025, 0.08), steel)
    box('Parapet', (0, 0, 0.94), (0.96, 0.94, 0.045), tile_o)
    cyl('WaterTank', (0.22, -0.15, 0.965), 0.10, 0.07, steel, 12)
    box('StairRoom', (-0.18, 0.12, 0.965), (0.28, 0.24, 0.065), tile_w)
    batch_and_export('gba-urban-village.glb', [(tile_w, 3.0), (tile_o, 2.5), (steel, 2.0), (win, 3.5), (shop, 2.0)])


if __name__ == '__main__':
    build_hk_screen_tower()
    build_res_modern_tower()
    build_qilou_shophouse()
    build_office_glass()
    build_commercial_mall()
    build_urban_village()
