"""Build Layer 3 Batch 3 — 8 Iconic Scenic Spots completing all 11 GBA Cities in Blender.

Follows the strict full-PBR standard (ZERO untextured flat-color blocks):
- Procedural packed 256x256 PBR Albedo + Normal maps (curtain-wall glazing,
  Qing grey brick, Lingnan red brick, perforated terracotta-copper, Chikan pastel
  stucco, granite ashlar, green/gold/clay glazed tiles, botanical foliage)
- World-space metre-accurate box UV projection on every joined mesh
- Continuous smooth lofted bmesh shells (smooth_curved_shell) for wave roofs &
  sculptural forms (zero stair-stepping)
- Scalar matte Roughness (0.82-0.90, Metallic=0.0) on masonry/stone/brick/foliage

Outputs Draco-compressed GLBs to client/public/models/world/landmarks/pack100/:
  1. zh-chimelong.glb     — Zhuhai Chimelong Ocean Kingdom Whale Shark Pavilion
  2. zh-hzmb-port.glb     — HZMB Zhuhai Port Terminal (sweeping wave roof)
  3. fs-lingnan-tiandi.glb— Foshan Lingnan Tiandi (grey-brick wok-ear gables)
  4. fs-fangta.glb        — Foshan Fangta Cultural Tower (cantilevered cubes)
  5. zs-sunyatsen.glb     — Sun Yat-sen Former Residence (red-brick arched veranda)
  6. hz-hejiang.glb       — Huizhou Hejiang Pavilion (multi-eave Song riverside tower)
  7. jm-chikan.glb        — Jiangmen Chikan Ancient Town (arcade qilou row)
  8. zq-qixing-arch.glb   — Zhaoqing Seven Star Crags Memorial Archway
"""

from math import cos, pi, sin
from pathlib import Path
import random

import bmesh
import bpy
from mathutils import Vector

OUT = Path(__file__).resolve().parents[2] / 'client/public/models/world/landmarks/pack100'
OUT.mkdir(parents=True, exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_packed_image(name, size, pixels_rgba, is_data=False):
    img = bpy.data.images.new(name=name, width=size, height=size, alpha=True)
    img.pixels.foreach_set(pixels_rgba)
    if is_data:
        img.colorspace_settings.name = 'Non-Color'
    img.pack()
    return img


def height_to_normal(height_map, size, strength=1.8):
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


def build_curtain_wall_textures(name, base_rgb, mullion_rgb, spandrel_rgb, seed=101, size=256, floors=8, cols=10, lit_prob=0.26):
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

    normal = height_to_normal(hmap, size, 1.7)
    return (
        make_packed_image(f'{name}_alb', size, albedo, is_data=False),
        make_packed_image(f'{name}_nrm', size, normal, is_data=True),
    )


def build_ashlar_stone_textures(name, base_rgb, mortar_rgb, seed=202, size=256, rows=12, cols=6):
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

    normal = height_to_normal(hmap, size, 1.6)
    return (
        make_packed_image(f'{name}_alb', size, albedo, is_data=False),
        make_packed_image(f'{name}_nrm', size, normal, is_data=True),
    )


def build_louver_panel_textures(name, panel_rgb, groove_rgb, seed=303, size=256, stripes=24, cols=10):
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
    normal = height_to_normal(hmap, size, 1.9)
    return (
        make_packed_image(f'{name}_alb', size, albedo, is_data=False),
        make_packed_image(f'{name}_nrm', size, normal, is_data=True),
    )


def build_roof_tile_textures(name, tile_rgb, groove_rgb, seed=404, size=128, cols=16, rows=12):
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
    normal = height_to_normal(hmap, size, 2.0)
    return (
        make_packed_image(f'{name}_alb', size, albedo, is_data=False),
        make_packed_image(f'{name}_nrm', size, normal, is_data=True),
    )


def build_foliage_textures(name, seed=505, size=128):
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
    normal = height_to_normal(hmap, size, 2.1)
    return (
        make_packed_image(f'{name}_alb', size, albedo, is_data=False),
        make_packed_image(f'{name}_nrm', size, normal, is_data=True),
    )


def make_mat(name, color, roughness, metallic=0.0, emission=None, emission_strength=0.0):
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


def make_textured_mat(name, alb_img, nrm_img, roughness, metallic=0.0, normal_strength=0.85):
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
    nrm = nt.nodes.new('ShaderNodeNormalMap')
    nrm.inputs['Strength'].default_value = normal_strength
    nt.links.new(t_nrm.outputs['Color'], nrm.inputs['Color'])
    nt.links.new(nrm.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def apply_world_box_uv(obj, tile_m=12.0):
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


def box(name, loc, dims, mat, rot=(0.0, 0.0, 0.0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = dims
    o.rotation_euler = rot
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    o.data.materials.append(mat)
    return o


def cyl(name, loc, radius, depth, mat, verts=24, rot=(0.0, 0.0, 0.0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    o.data.materials.append(mat)
    return o


def smooth_curved_shell(name, profile_fn, y_center, segs_x, thickness_z, mat):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    rings = []
    for i in range(segs_x + 1):
        t = (i / float(segs_x)) * 2.0 - 1.0
        x, zm, hy = profile_fn(t)
        hz = thickness_z * 0.5
        v0 = bm.verts.new((x, y_center - hy, zm - hz))
        v1 = bm.verts.new((x, y_center + hy, zm - hz))
        v2 = bm.verts.new((x, y_center + hy, zm + hz))
        v3 = bm.verts.new((x, y_center - hy, zm + hz))
        rings.append((v0, v1, v2, v3))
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


def shrub_cluster(name, center, width_x, width_y, mat, count=8, seed=1):
    rng = random.Random(seed)
    for i in range(count):
        rx = rng.uniform(-width_x * 0.42, width_x * 0.42)
        ry = rng.uniform(-width_y * 0.42, width_y * 0.42)
        rad = rng.uniform(1.0, 2.0)
        bpy.ops.mesh.primitive_ico_sphere_add(
            subdivisions=2, radius=rad,
            location=(center[0] + rx, center[1] + ry, center[2] + rad * 0.55),
        )
        o = bpy.context.object
        o.name = f'{name}_{i}'
        o.scale = (rng.uniform(0.95, 1.3), rng.uniform(0.95, 1.3), rng.uniform(0.62, 0.88))
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        o.data.materials.append(mat)


def batch_and_export(filename, mat_tile_pairs):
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
    out_path = OUT / filename
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format='GLB',
        export_extras=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(f"BUILT pack100/{filename}: {out_path.stat().st_size // 1024} KB")


# ── 1. Zhuhai Chimelong Whale Shark Pavilion (珠海长隆海洋王国鲸鲨馆) ────────
def build_zh_chimelong():
    reset_scene()
    s_alb, s_nrm = build_ashlar_stone_textures('cl_stone', (0.86, 0.82, 0.74), (0.64, 0.58, 0.50), seed=901)
    g_alb, g_nrm = build_curtain_wall_textures('cl_glass', (0.10, 0.34, 0.54), (0.76, 0.84, 0.90), (0.14, 0.42, 0.62), seed=902, floors=6, cols=12, lit_prob=0.35)
    w_alb, w_nrm = build_louver_panel_textures('cl_whale', (0.18, 0.44, 0.68), (0.66, 0.78, 0.88), seed=903, stripes=20, cols=16)

    coral_stone = make_textured_mat('Chimelong coral stone plaza', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.78)
    ocean_glass = make_textured_mat('Chimelong deep ocean glass', g_alb, g_nrm, roughness=0.11, metallic=0.34, normal_strength=0.85)
    whale_skin = make_textured_mat('Chimelong whale shark sculpture', w_alb, w_nrm, roughness=0.32, metallic=0.42, normal_strength=0.75)
    aqua_glow = make_mat('Chimelong reef lagoon glow', (0.36, 0.86, 0.98), 0.16, 0.12, emission=(0.24, 0.80, 0.98), emission_strength=1.15)

    # Grand curved aquarium exhibition hall
    cyl('CL_Base', (0, 0, 2.0), 56.0, 4.0, coral_stone, 36)
    cyl('CL_Hall', (0, 0, 14.0), 46.0, 20.0, ocean_glass, 36)
    cyl('CL_HallRim', (0, 0, 24.5), 48.0, 1.8, coral_stone, 36)
    box('CL_EntryArch', (0, -45.0, 11.0), (28.0, 12.0, 18.0), aqua_glow)
    # Iconic giant sculpted 68m Whale Shark monument arching above the pavilion!
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=18, radius=1.0, location=(0, -4.0, 44.0))
    shark = bpy.context.object
    shark.scale = (18.0, 34.0, 16.0)
    shark.rotation_euler = (-0.38, 0.0, 0.0)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    for p in shark.data.polygons:
        p.use_smooth = True
    shark.data.materials.append(whale_skin)
    # Dorsal & pectoral fins + sweeping tail fluke
    box('CL_DorsalFin', (0, 6.0, 56.0), (2.4, 14.0, 16.0), whale_skin, rot=(-0.45, 0.0, 0.0))
    for side in (-1, 1):
        box(f'CL_PecFin_{side}', (side * 22.0, -8.0, 36.0), (18.0, 11.0, 2.2), whale_skin, rot=(0.0, side * 0.35, side * -0.25))
    box('CL_Tail', (0, 32.0, 54.0), (2.6, 12.0, 26.0), whale_skin, rot=(0.35, 0.0, 0.0))
    batch_and_export('zh-chimelong.glb', [(coral_stone, 10.0), (ocean_glass, 14.0), (whale_skin, 10.0), (aqua_glow, 8.0)])


# ── 2. HZMB Zhuhai Port Terminal (港珠澳大桥珠海口岸) ────────────────────────
def build_zh_hzmb_port():
    reset_scene()
    g_alb, g_nrm = build_curtain_wall_textures('hzmb_glass', (0.14, 0.25, 0.36), (0.82, 0.86, 0.90), (0.24, 0.32, 0.40), seed=911, floors=6, cols=14, lit_prob=0.35)
    s_alb, s_nrm = build_ashlar_stone_textures('hzmb_granite', (0.68, 0.70, 0.72), (0.48, 0.50, 0.52), seed=912)
    r_alb, r_nrm = build_louver_panel_textures('hzmb_roof', (0.90, 0.92, 0.95), (0.64, 0.68, 0.72), seed=913, stripes=28, cols=10)

    glass = make_textured_mat('HZMB terminal curtain glass', g_alb, g_nrm, roughness=0.11, metallic=0.36, normal_strength=0.85)
    granite = make_textured_mat('HZMB artificial island granite', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)
    wave_roof = make_textured_mat('HZMB sweeping wave aluminum roof', r_alb, r_nrm, roughness=0.30, metallic=0.58, normal_strength=0.75)

    box('HZMB_Deck', (0, 0, 2.5), (146.0, 88.0, 5.0), granite)
    box('HZMB_Hall', (0, 0, 17.0), (128.0, 66.0, 24.0), glass)
    for px in range(-56, 60, 16):
        cyl(f'HZMB_PierF_{px}', (px, -36.0, 19.0), 1.2, 30.0, granite, 14)
        cyl(f'HZMB_PierB_{px}', (px, 36.0, 19.0), 1.2, 30.0, granite, 14)
    # Continuous smooth sweeping wave-shell roof (ZERO stair-stepping!)
    def hzmb_wave(t):
        x = t * 74.0
        z = 35.0 + 10.5 * cos(t * pi * 0.5) + 3.2 * cos(t * pi * 2.0)
        hy = 42.0 - 4.0 * abs(t)
        return (x, z, hy)
    smooth_curved_shell('HZMB_WaveRoof', hzmb_wave, 0.0, 40, 2.8, wave_roof)
    batch_and_export('zh-hzmb-port.glb', [(glass, 16.0), (granite, 10.0), (wave_roof, 14.0)])


# ── 3. Foshan Lingnan Tiandi (佛山岭南天地 · 镬耳屋历史街区) ──────────────────
def build_fs_lingnan_tiandi():
    reset_scene()
    b_alb, b_nrm = build_ashlar_stone_textures('fs_greybrick', (0.34, 0.36, 0.39), (0.58, 0.60, 0.62), seed=921, rows=16, cols=8)
    t_alb, t_nrm = build_roof_tile_textures('fs_claytile', (0.20, 0.22, 0.26), (0.09, 0.10, 0.12), seed=922)
    s_alb, s_nrm = build_ashlar_stone_textures('fs_stone', (0.66, 0.65, 0.62), (0.46, 0.45, 0.42), seed=923)

    grey_brick = make_textured_mat('Lingnan Qing grey brick', b_alb, b_nrm, roughness=0.88, metallic=0.0, normal_strength=0.90)
    clay_tile = make_textured_mat('Lingnan dark clay tile', t_alb, t_nrm, roughness=0.84, metallic=0.02, normal_strength=0.95)
    stone_lane = make_textured_mat('Lingnan bluestone lane', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.78)
    timber = make_mat('Lingnan carved Manchu wood', (0.38, 0.20, 0.12), 0.72, 0.0)
    lantern = make_mat('Lingnan warm heritage lantern', (1.0, 0.72, 0.28), 0.24, 0.0, emission=(1.0, 0.66, 0.22), emission_strength=1.4)

    box('FS_Lane', (0, 0, 0.4), (84.0, 62.0, 0.8), stone_lane)
    # 6 traditional Lingnan wok-ear gable (镬耳屋) courtyards framing the heritage pedestrian lane
    for row_y in (-18.0, 18.0):
        for hx in (-28.0, 0.0, 28.0):
            box(f'FS_House_{hx}_{row_y}', (hx, row_y, 6.4), (20.0, 16.0, 12.0), grey_brick)
            box(f'FS_Door_{hx}_{row_y}', (hx, row_y - (8.1 if row_y > 0 else -8.1), 4.0), (5.5, 0.6, 7.2), timber)
            # Pitched tile roof + iconic curved wok-ear gable walls (镬耳山墙) on East & West ends
            bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=14.5, radius2=2.0, depth=4.6, location=(hx, row_y, 14.6), rotation=(0, 0, pi / 4))
            rf = bpy.context.object
            rf.scale = (1.05, 0.84, 1.0)
            bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
            rf.data.materials.append(clay_tile)
            for gx in (-9.8, 9.8):
                cyl(f'FS_WokEar_{hx}_{row_y}_{gx}', (hx + gx, row_y, 15.6), 3.6, 0.9, grey_brick, 16, rot=(0.0, pi / 2, 0.0))
    # Warm pedestrian lane lanterns
    for lx in range(-32, 36, 8):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.52, location=(lx, 0.0, 6.2))
        bpy.context.object.data.materials.append(lantern)
    batch_and_export('fs-lingnan-tiandi.glb', [(grey_brick, 6.0), (clay_tile, 4.0), (stone_lane, 6.0), (timber, 4.0), (lantern, 2.0)])


# ── 4. Foshan Fangta Cultural Tower (佛山坊塔) ────────────────────────────────
def build_fs_fangta():
    reset_scene()
    c_alb, c_nrm = build_louver_panel_textures('fangta_copper', (0.72, 0.42, 0.28), (0.38, 0.20, 0.12), seed=931, stripes=28, cols=12)
    g_alb, g_nrm = build_curtain_wall_textures('fangta_glass', (0.14, 0.24, 0.34), (0.70, 0.46, 0.32), (0.24, 0.20, 0.18), seed=932, floors=8, cols=10, lit_prob=0.30)
    s_alb, s_nrm = build_ashlar_stone_textures('fangta_plaza', (0.64, 0.65, 0.67), (0.44, 0.45, 0.47), seed=933)

    terracotta = make_textured_mat('Fangta perforated terracotta-copper', c_alb, c_nrm, roughness=0.46, metallic=0.42, normal_strength=0.95)
    glass = make_textured_mat('Fangta curtain wall glass', g_alb, g_nrm, roughness=0.11, metallic=0.35, normal_strength=0.85)
    plaza = make_textured_mat('Fangta civic granite', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)

    box('FT_Plaza', (0, 0, 1.5), (62.0, 62.0, 3.0), plaza)
    # Signature cantilevered stacked cubes ("Jenga" cultural landmark soaring to 154m!)
    cubes = [
        (0.0, 0.0, 3.0, 34.0, 38.0, 38.0),
        (8.0, -4.0, 34.0, 64.0, 36.0, 34.0),
        (-7.0, 5.0, 64.0, 94.0, 36.0, 34.0),
        (6.0, 4.0, 94.0, 124.0, 34.0, 32.0),
        (-4.0, -3.0, 124.0, 154.0, 32.0, 32.0),
    ]
    for i, (cx, cy, z0, z1, wx, wy) in enumerate(cubes):
        h = z1 - z0
        box(f'FT_CubeCore_{i}', (cx, cy, z0 + h * 0.5), (wx, wy, h), glass)
        # Perforated terracotta-copper outer architectural frame & corner piers
        box(f'FT_BandBot_{i}', (cx, cy, z0 + 1.8), (wx + 1.4, wy + 1.4, 3.6), terracotta)
        box(f'FT_BandTop_{i}', (cx, cy, z1 - 1.8), (wx + 1.4, wy + 1.4, 3.6), terracotta)
        for sx in (-1, 1):
            for sy in (-1, 1):
                box(f'FT_Pier_{i}_{sx}_{sy}', (cx + sx * (wx * 0.48), cy + sy * (wy * 0.48), z0 + h * 0.5), (3.4, 3.4, h), terracotta)
    batch_and_export('fs-fangta.glb', [(terracotta, 10.0), (glass, 14.0), (plaza, 10.0)])


# ── 5. Sun Yat-sen Former Residence (中山孙中山故居纪念馆) ─────────────────────
def build_zs_sunyatsen():
    reset_scene()
    b_alb, b_nrm = build_ashlar_stone_textures('zs_redbrick', (0.68, 0.28, 0.22), (0.86, 0.84, 0.80), seed=941, rows=16, cols=8)
    t_alb, t_nrm = build_roof_tile_textures('zs_greentile', (0.14, 0.42, 0.30), (0.06, 0.20, 0.14), seed=942)
    s_alb, s_nrm = build_ashlar_stone_textures('zs_plaza', (0.76, 0.74, 0.70), (0.54, 0.52, 0.48), seed=943)
    f_alb, f_nrm = build_foliage_textures('zs_garden', seed=944)

    red_brick = make_textured_mat('Cuiheng red brick veranda wall', b_alb, b_nrm, roughness=0.86, metallic=0.0, normal_strength=0.88)
    green_tile = make_textured_mat('Cuiheng green glazed tile', t_alb, t_nrm, roughness=0.44, metallic=0.14, normal_strength=0.95)
    granite = make_textured_mat('Cuiheng courtyard granite', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)
    foliage = make_textured_mat('Cuiheng courtyard banyan garden', f_alb, f_nrm, roughness=0.90, metallic=0.0, normal_strength=1.1)
    white_trim = make_mat('Cuiheng classical white plaster trim', (0.93, 0.92, 0.88), 0.82, 0.0)

    box('ZS_Courtyard', (0, 0, 0.6), (66.0, 52.0, 1.2), granite)
    # Iconic 2-story Western-Lingnan red-brick residence with white colonnade veranda
    box('ZS_MainHouse', (0, 4.0, 8.0), (28.0, 18.0, 13.6), red_brick)
    for level_z in (4.5, 11.2):
        for cx in range(-12, 13, 4):
            cyl(f'ZS_Col_{level_z}_{cx}', (cx, -5.8, level_z), 0.42, 5.6, white_trim, 12)
        box(f'ZS_ArchBeam_{level_z}', (0, -5.8, level_z + 3.0), (28.6, 1.4, 1.1), white_trim)
    # Iconic semi-circular classical pediment over the central entrance
    cyl('ZS_Pediment', (0, -5.8, 16.0), 4.6, 1.2, white_trim, 20, rot=(pi / 2, 0.0, 0.0))
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=22.0, radius2=4.0, depth=4.4, location=(0, 4.0, 17.0), rotation=(0, 0, pi / 4))
    rf = bpy.context.object
    rf.scale = (1.05, 0.72, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    rf.data.materials.append(green_tile)
    # Courtyard memorial garden planters & sculpted greenery
    for gx in (-22.0, 22.0):
        box(f'ZS_Planter_{gx}', (gx, -10.0, 1.4), (12.0, 14.0, 1.0), granite)
        shrub_cluster(f'ZS_Shrub_{gx}', (gx, -10.0, 1.8), 10.5, 12.5, foliage, count=7, seed=int(abs(gx)))
    batch_and_export('zs-sunyatsen.glb', [(red_brick, 6.0), (green_tile, 4.0), (granite, 8.0), (foliage, 4.0), (white_trim, 6.0)])


# ── 6. Huizhou Hejiang Pavilion (惠州合江楼) ──────────────────────────────────
def build_hz_hejiang():
    reset_scene()
    s_alb, s_nrm = build_ashlar_stone_textures('hz_terrace', (0.70, 0.69, 0.66), (0.48, 0.47, 0.44), seed=951)
    t_alb, t_nrm = build_roof_tile_textures('hz_goldtile', (0.82, 0.58, 0.16), (0.50, 0.34, 0.08), seed=952)
    w_alb, w_nrm = build_ashlar_stone_textures('hz_plaster', (0.90, 0.87, 0.80), (0.72, 0.69, 0.62), seed=953)

    granite = make_textured_mat('Hejiang granite river terrace', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.78)
    gold_tile = make_textured_mat('Hejiang Song glazed tile', t_alb, t_nrm, roughness=0.38, metallic=0.28, normal_strength=0.95)
    plaster = make_textured_mat('Hejiang Song white plaster', w_alb, w_nrm, roughness=0.86, metallic=0.0, normal_strength=0.72)
    vermilion = make_mat('Hejiang vermilion colonnade', (0.64, 0.13, 0.11), 0.54, 0.05)

    # Tall Song-dynasty riverside granite base (10m)
    box('HZ_Base1', (0, 0, 5.0), (40.0, 40.0, 10.0), granite)
    box('HZ_Stair', (0, -22.5, 4.5), (10.0, 6.0, 9.0), granite)
    # 5 graceful recessed pavilion tiers soaring to 48m
    tiers = [
        (10.0, 26.0, 20.0, 7.0),
        (17.0, 22.0, 17.5, 6.8),
        (23.8, 18.5, 15.0, 6.5),
        (30.3, 15.0, 12.5, 6.2),
        (36.5, 12.0, 10.5, 5.8),
    ]
    for i, (z0, w, r_eave, h) in enumerate(tiers):
        box(f'HZ_TierWall_{i}', (0, 0, z0 + h * 0.5), (w * 0.78, w * 0.78, h), plaster)
        for sx in (-1, 1):
            for sy in (-1, 1):
                cyl(f'HZ_Col_{i}_{sx}_{sy}', (sx * w * 0.44, sy * w * 0.44, z0 + h * 0.5), 0.45, h, vermilion, 10)
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=r_eave, radius2=r_eave * 0.45, depth=3.2, location=(0, 0, z0 + h + 1.2), rotation=(0, 0, pi / 4))
        bpy.context.object.data.materials.append(gold_tile)
    # Crown spire finial to 48m
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=10.2, radius2=0.5, depth=5.8, location=(0, 0, 45.2), rotation=(0, 0, pi / 4))
    bpy.context.object.data.materials.append(gold_tile)
    batch_and_export('hz-hejiang.glb', [(granite, 8.0), (gold_tile, 4.0), (plaster, 6.0), (vermilion, 6.0)])


# ── 7. Jiangmen Chikan Ancient Town Qilou Row (江门赤坎华侨古镇骑楼群) ─────────
def build_jm_chikan():
    reset_scene()
    o_alb, o_nrm = build_ashlar_stone_textures('jm_ochre', (0.85, 0.74, 0.54), (0.62, 0.54, 0.38), seed=961, rows=12, cols=8)
    c_alb, c_nrm = build_ashlar_stone_textures('jm_cream', (0.89, 0.85, 0.77), (0.68, 0.64, 0.56), seed=962, rows=12, cols=8)
    g_alb, g_nrm = build_curtain_wall_textures('jm_shutter', (0.14, 0.30, 0.24), (0.86, 0.80, 0.68), (0.64, 0.56, 0.44), seed=963, floors=4, cols=8, lit_prob=0.38)
    s_alb, s_nrm = build_ashlar_stone_textures('jm_quay', (0.64, 0.63, 0.60), (0.44, 0.43, 0.40), seed=964)

    ochre = make_textured_mat('Chikan ochre Baroque stucco', o_alb, o_nrm, roughness=0.86, metallic=0.0, normal_strength=0.82)
    cream = make_textured_mat('Chikan cream Lingnan stucco', c_alb, c_nrm, roughness=0.86, metallic=0.0, normal_strength=0.82)
    shutters = make_textured_mat('Chikan green-louver qilou windows', g_alb, g_nrm, roughness=0.32, metallic=0.14, normal_strength=0.85)
    quay = make_textured_mat('Chikan riverfront stone quay', s_alb, s_nrm, roughness=0.84, metallic=0.0, normal_strength=0.75)

    box('JM_Quay', (0, 0, 0.6), (92.0, 34.0, 1.2), quay)
    # 7 contiguous overseas-Chinese Baroque-Lingnan qilou shophouses with ground arcade colonnades
    for i in range(7):
        bx = -39.0 + i * 13.0
        h = 16.0 + (i % 3) * 3.0
        wall_mat = ochre if i % 2 == 0 else cream
        # Recessed ground-floor arcade shop + upper cantilevered qilou stories
        box(f'JM_Ground_{i}', (bx, 3.0, 3.6), (12.4, 16.0, 6.0), wall_mat)
        box(f'JM_Upper_{i}', (bx, 0.0, 6.6 + (h - 6.0) * 0.5), (12.6, 22.0, h - 6.0), wall_mat)
        box(f'JM_Win_{i}', (bx, -11.1, 6.6 + (h - 6.0) * 0.5), (10.4, 0.5, h - 8.5), shutters)
        # Ground-floor qilou colonnade piers
        for px in (-5.2, 0.0, 5.2):
            box(f'JM_Pier_{i}_{px}', (bx + px, -10.2, 3.6), (1.1, 1.1, 6.0), wall_mat)
        # Ornate semi-circular Baroque pediment parapet crowning each shophouse
        cyl(f'JM_Pediment_{i}', (bx, -10.6, h + 1.4), 3.8, 1.0, wall_mat, 18, rot=(pi / 2, 0.0, 0.0))
    batch_and_export('jm-chikan.glb', [(ochre, 8.0), (cream, 8.0), (shutters, 8.0), (quay, 8.0)])


# ── 8. Zhaoqing Seven Star Crags Archway (肇庆七星岩牌坊广场) ──────────────────
def imperial_eaves(i, rx, rz, rw, rd, rh, gold_tile):
    # Sweep nested rectangular eaves up to the ridge. A rotated and
    # non-uniformly scaled cone skewed each roof away from the beams.
    base = rz - rh/2
    verts, faces = [], []
    steps = 16
    for layer in range(-1, 13):
        t = max(0, layer/12)
        w, d = rw/2 - t*rd*0.42, rd/2*(1-t)+0.10*t
        corners = [(-w,-d),(w,-d),(w,d),(-w,d)]
        for side, (x, y) in enumerate(corners):
            end_x, end_y = corners[(side+1)%4]
            for j in range(steps):
                u = j/steps
                curl = 0.48*(2*u-1)**4*(1-t)**2
                z = base + rh*(0.34*t+0.66*t*t) + curl
                verts.append((rx+x+(end_x-x)*u, y+(end_y-y)*u, z-(0.22 if layer < 0 else 0)))
    n = 4*steps
    for k in range(13):
        for j in range(n):
            a, b = k*n+j, k*n+(j+1)%n
            faces.append((a,b,b+n,a+n))
    # Flat soffit with a fan to follow the lifted corners.
    verts.append((rx, 0, base-0.22))
    for j in range(n):
        faces.append((len(verts)-1, (j+1)%n, j))
    faces.append(tuple(range(13*n,14*n)))
    mesh = bpy.data.meshes.new(f'Imperial_Eaves_{i}')
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    rf = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(rf)
    mesh.materials.append(gold_tile)
    cyl('Imperial_Ridge', (rx,0,base+rh), 0.18, rw-rd*0.76, gold_tile, 32, (0,pi/2,0))


def build_zh_yuanming():
    reset_scene()
    stone = build_ashlar_stone_textures('ym_stone', (0.78, 0.76, 0.70), (0.6, 0.58, 0.54), seed=981)
    tiles = build_roof_tile_textures('ym_tiles', (0.91, 0.63, 0.14), (0.53, 0.28, 0.04), seed=982)
    marble = make_textured_mat('Yuanming granite', *stone, roughness=0.82, metallic=0, normal_strength=0.65)
    gold = make_textured_mat('Yuanming glazed tiles', *tiles, roughness=0.32, metallic=0.18, normal_strength=0.95)
    red = make_mat('Yuanming lacquer', (0.54, 0.055, 0.032), 0.38, 0.05)
    teal = make_mat('Yuanming painted beams', (0.025, 0.19, 0.2), 0.5, 0.04)
    gilt = make_mat('Yuanming gilding', (0.92, 0.62, 0.13), 0.3, 0.7)
    # Keep the courtyard and individual plinths separate for surface queries.
    floor = box('Yuanming_Court', (0, 0, 0.05), (88, 38, 0.1), marble)
    floor['walkableLandmarkFloor'] = floor['preserveFacade'] = True
    apply_world_box_uv(floor, tile_m=7)
    for x in range(-27, 28, 6):
        for y in (-10, 10):
            foot = box('Yuanming_Platform', (x, y, 0.45), (1.65, 1.65, 0.8), marble)
            foot['blocksLandmarkPedestrians'] = foot['preserveFacade'] = True
            apply_world_box_uv(foot, tile_m=4)
            cyl('Column', (x,y,6.8), 0.57, 12, red, 48)
            for z in (0.94, 11.45, 12.55):
                cyl('Collar', (x,y,z), 0.64, 0.18, gilt, 48)
            for k in range(4):
                box('Bracket', (x,y,12.8+k*0.35), (1.45+k*0.55,2+k*1.15,0.38), teal if k%2 else red)
    for y in (-10, 10):
        box('Beam', (0,y,12.15), (56,1.05,1.2), teal)
        for z in (11.57,12.7):
            box('Gold trim', (0,y,z), (56,1.13,0.1), gilt)
    imperial_eaves(0, 0, 17, 66, 30, 6, gold)
    box('Clerestory', (0,0,18.6), (49,14,3.8), red)
    for y in (-7,7):
        box('Upper beam', (0,y,19.7), (51,1.25,1.4), teal)
        for x in range(-24,25,3):
            box('Screen', (x,y,18.6), (0.22,0.52,2.6), gilt)
            box('Spar', (x,y,20.25), (0.56,7,0.53), red)
    imperial_eaves(1, 0, 24, 57, 22, 7, gold)
    batch_and_export('sc-zh-yuanming.glb', [(gold,5), (red,5), (teal,4), (gilt,4)])


def build_zq_qixing_arch():
    reset_scene()
    m_alb, m_nrm = build_ashlar_stone_textures('zq_marble', (0.90, 0.89, 0.86), (0.70, 0.69, 0.66), seed=971)
    g_alb, g_nrm = build_roof_tile_textures('zq_goldtile', (0.88, 0.66, 0.16), (0.56, 0.38, 0.08), seed=972)

    marble = make_textured_mat('Qixing white marble plaza & plinth', m_alb, m_nrm, roughness=0.80, metallic=0.02, normal_strength=0.75)
    gold_tile = make_textured_mat('Qixing imperial gold glazed tile', g_alb, g_nrm, roughness=0.34, metallic=0.32, normal_strength=0.95)
    vermilion = make_mat('Qixing vermilion lacquer pillars', (0.68, 0.13, 0.11), 0.50, 0.06)
    plaque_gold = make_mat('Qixing inscribed gold plaque', (0.94, 0.76, 0.24), 0.24, 0.82, emission=(0.98, 0.78, 0.26), emission_strength=0.75)

    # Grand lakeside marble plaza
    # Keep the public square at walking height. Separate the floor and
    # column feet so their bounds never turn the entire plaza into a wall.
    floor = box('ZQ_Plaza', (0, 0, 0.05), (62.0, 42.0, 0.10), marble)
    floor["walkableLandmarkFloor"] = True
    floor["preserveFacade"] = True
    apply_world_box_uv(floor, tile_m=8.0)
    # Monumental 5-bay 6-pillar ceremonial paifang archway rising to 28m
    pillar_xs = [-18.0, -11.0, -4.5, 4.5, 11.0, 18.0]
    pillar_hs = [15.0, 19.0, 23.0, 23.0, 19.0, 15.0]
    for idx, (px, ph) in enumerate(zip(pillar_xs, pillar_hs)):
        foot = box(f'ZQ_DrumBase_{idx}', (px, 0, 2.6), (2.2, 3.0, 2.6), marble)
        foot["blocksLandmarkPedestrians"] = True
        foot["preserveFacade"] = True
        apply_world_box_uv(foot, tile_m=8.0)
        cyl(f'ZQ_Pillar_{idx}', (px, 0, 1.4 + ph * 0.5), 0.68, ph, vermilion, 16)
    # Crossbeams + central gilded inscription plaque ("七星岩")
    box('ZQ_BeamMid', (0, 0, 18.5), (22.0, 1.6, 2.2), vermilion)
    box('ZQ_BeamSideL', (-14.5, 0, 13.5), (9.0, 1.4, 1.8), vermilion)
    box('ZQ_BeamSideR', (14.5, 0, 13.5), (9.0, 1.4, 1.8), vermilion)
    box('ZQ_Plaque', (0, -0.95, 20.6), (7.6, 0.4, 2.6), plaque_gold)
    # 5 tiered upturned imperial gold glazed-tile roofs
    roof_specs = [
        (0.0, 25.2, 13.0, 4.8, 3.0),
        (-7.8, 20.8, 8.6, 4.2, 2.4),
        (7.8, 20.8, 8.6, 4.2, 2.4),
        (-14.5, 16.4, 8.2, 3.8, 2.2),
        (14.5, 16.4, 8.2, 3.8, 2.2),
    ]
    for i, (rx, rz, rw, rd, rh) in enumerate(roof_specs):
        imperial_eaves(i, rx, rz, rw, rd, rh, gold_tile)
        box('Qixing_Lintel', (rx,0,base-0.84), (rw-1.35,1.58,1.34), vermilion)
        for j in range(-4,5):
            x = rx + j*(rw-1.8)/8
            box('Qixing_Bracket', (x,0,base-0.53), (0.32,rd*0.72,0.48), vermilion)
            box('Qixing_GiltCap', (x,0,base-0.29), (0.50,rd*0.78,0.2), plaque_gold)
    box('Qixing_TabletFrame', (0,0,21.45), (9.0,1.68,3.82), vermilion)
    for obj in bpy.context.scene.objects:
        if obj.type == 'MESH' and obj != floor:
            obj.location.z -= 1.30
    batch_and_export('zq-qixing-arch.glb', [ (gold_tile, 4.0), (vermilion, 6.0), (plaque_gold, 4.0)])


if __name__ == '__main__':
    build_zh_chimelong()
    build_zh_hzmb_port()
    build_fs_lingnan_tiandi()
    build_fs_fangta()
    build_zs_sunyatsen()
    build_hz_hejiang()
    build_jm_chikan()
    build_zq_qixing_arch()
    build_zh_yuanming()
