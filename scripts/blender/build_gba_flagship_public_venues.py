"""Blender batch recipe: 8 Grand Flagship Public & Commercial Venue Draco GLBs for Bay Area Life 2.0 (#world2).

Upgrades & adds (all UV-textured, height-AO baked, material-batched, Draco-compressed for 100+ FPS):
  1. gba-flagship-mall.glb     — 深圳万象城 / 香港 K11 MUSEA 级双层挑空玻璃穹顶商场
  2. gba-imax-cinema.glb       — 万达 IMAX 激光巨幕旗舰影厅（弧形巨幕 + 7 排阶梯红皮电动座）
  3. gba-macau-casino.glb      — 澳门威尼斯人 / 永利皇宫级鎏金娱乐场大厅
  4. gba-er-clinic.glb         — 港大深圳医院旗舰门诊与急诊抢救大厅
  5. gba-university-hall.glb   — 港大/清华研究生院级木格栅阶梯大礼堂
  6. gba-metro-station.glb     — 深圳岗厦北“深圳之眼”超级地铁枢纽
  7. gba-hsr-station.glb       — 深圳北站 / 香港西九龙高铁出发大厅与复兴号站台
  8. gba-airport-terminal.glb  — 深圳宝安 T3“大飞鱼”蜂窝穹顶国际航站楼

Run via:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_gba_flagship_public_venues.py
"""
import math
import os
import bpy
import bmesh
from mathutils import Matrix

OUT_DIR = os.path.abspath("client/public/models/world/interiors")


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_procedural_image(name, w, h, pixel_fn):
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=False)
    buf = [0.0] * (w * h * 4)
    idx = 0
    for y in range(h):
        v = y / float(h)
        for x in range(w):
            u = x / float(w)
            r, g, b = pixel_fn(u, v, x, y)
            buf[idx] = r
            buf[idx + 1] = g
            buf[idx + 2] = b
            buf[idx + 3] = 1.0
            idx += 4
    img.pixels.foreach_set(buf)
    img.pack()
    return img


def make_mat(name, base_color, roughness=0.50, metallic=0.0, emission=None, emission_strength=0.0, alpha=1.0, image=None):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if image is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = image
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if alpha < 0.999:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND"
    return mat


def apply_box_uvs(bm, scale=0.30):
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (co.x * scale, co.y * scale)
            elif ax >= ay:
                loop[uv_layer].uv = (co.y * scale, co.z * scale)
            else:
                loop[uv_layer].uv = (co.x * scale, co.z * scale)


def add_box(bm, center, size, rot_z=0.0, rot_x=0.0, rot_y=0.0, bevel=0.0):
    mat = (
        Matrix.Translation(center)
        @ Matrix.Rotation(rot_z, 4, "Z")
        @ Matrix.Rotation(rot_y, 4, "Y")
        @ Matrix.Rotation(rot_x, 4, "X")
        @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    )
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    if bevel > 0.0:
        vset = set(ret["verts"])
        edges = [e for e in bm.edges if e.verts[0] in vset and e.verts[1] in vset]
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=2, affect="EDGES", clamp_overlap=True)


def add_cyl(bm, center, radius, depth, segs=18, rot_x=0.0, rot_y=0.0, rot_z=0.0, r2=None):
    mat = (
        Matrix.Translation(center)
        @ Matrix.Rotation(rot_z, 4, "Z")
        @ Matrix.Rotation(rot_y, 4, "Y")
        @ Matrix.Rotation(rot_x, 4, "X")
    )
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=radius,
        radius2=radius if r2 is None else r2,
        depth=depth,
        matrix=mat,
    )


def add_sphere(bm, center, scale, segs=18, rings=12):
    mat = Matrix.Translation(center) @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0, matrix=mat)


def bake_height_ao(bm, floor_z=0.0, ceil_z=8.0):
    color_layer = bm.loops.layers.color.new("AO_Color")
    span = max(0.5, ceil_z - floor_z)
    for face in bm.faces:
        nz = face.normal.z
        for loop in face.loops:
            z = loop.vert.co.z
            h_t = max(0.0, min(1.0, (z - floor_z) / span))
            ao = 0.78 + 0.22 * math.sin(h_t * math.pi * 0.72)
            if nz < -0.4:
                ao *= 0.78
            elif nz > 0.6:
                ao = min(1.0, ao * 1.05)
            loop[color_layer] = (ao, ao, ao, 1.0)


def make_tile_img(name, c1, c2, grout, cells=4):
    def px(u, v, x, y):
        gu = (u * cells) % 1.0
        gv = (v * cells) % 1.0
        if gu < 0.032 or gv < 0.032:
            return grout
        chk = (int(u * cells) + int(v * cells)) % 2
        c = c1 if chk == 0 else c2
        n = ((x * 29 + y * 13) % 9 - 4) * 0.004
        return (max(0.0, min(1.0, c[0] + n)), max(0.0, min(1.0, c[1] + n)), max(0.0, min(1.0, c[2] + n)))
    return make_procedural_image(name, 128, 128, px)


def make_wood_img(name, base, grain):
    def px(u, v, x, y):
        plank = int(v * 6) % 2
        seam = (v * 6) % 1.0 < 0.035 or ((u * 2 + plank * 0.5) % 1.0) < 0.02
        if seam:
            return (base[0] * 0.55, base[1] * 0.55, base[2] * 0.55)
        w = 0.5 + 0.5 * math.sin(u * 26.0 + math.sin(v * 12.0) * 1.4)
        return (
            base[0] * (1 - 0.16 * w) + grain[0] * 0.16 * w,
            base[1] * (1 - 0.16 * w) + grain[1] * 0.16 * w,
            base[2] * (1 - 0.16 * w) + grain[2] * 0.16 * w,
        )
    return make_procedural_image(name, 128, 128, px)


def make_carpet_img(name, c1, c2, accent):
    def px(u, v, x, y):
        d = abs((u * 4 % 1.0) - 0.5) + abs((v * 4 % 1.0) - 0.5)
        if 0.36 < d < 0.42:
            return accent
        return c1 if d < 0.36 else c2
    return make_procedural_image(name, 128, 128, px)


class BatchBuilder:
    def __init__(self, ceil_z=8.0):
        self.ceil_z = ceil_z
        self.mats = {}
        self.bms = {}

    def mat(self, key, *args, **kwargs):
        if key not in self.mats:
            self.mats[key] = make_mat(key, *args, **kwargs)
            self.bms[key] = bmesh.new()
        return self.bms[key]

    def build_shell(self, w, d, h, floor_mat="floor", wall_mat="wall", ceil_mat="ceil"):
        add_box(self.bms[floor_mat], (0, 0, -0.06), (w, d, 0.12))
        add_box(self.bms[wall_mat], (0, d * 0.5, h * 0.5), (w, 0.22, h))
        add_box(self.bms[wall_mat], (-w * 0.5, 0, h * 0.5), (0.22, d, h))
        add_box(self.bms[wall_mat], (w * 0.5, 0, h * 0.5), (0.22, d, h))
        add_box(self.bms[ceil_mat], (0, 0, h + 0.08), (w, d, 0.16))

    def finalize_and_export(self, filename):
        for key, bm in self.bms.items():
            if len(bm.verts) == 0:
                bm.free()
                continue
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            apply_box_uvs(bm, scale=0.28)
            bake_height_ao(bm, floor_z=0.0, ceil_z=self.ceil_z)
            mesh = bpy.data.meshes.new(key)
            bm.to_mesh(mesh)
            bm.free()
            obj = bpy.data.objects.new(key, mesh)
            obj.data.materials.append(self.mats[key])
            bpy.context.collection.objects.link(obj)
        os.makedirs(OUT_DIR, exist_ok=True)
        out_path = os.path.join(OUT_DIR, filename)
        bpy.ops.export_scene.gltf(
            filepath=out_path,
            export_format="GLB",
            export_apply=True,
            export_yup=True,
            export_texcoords=True,
            export_normals=True,
            export_materials="EXPORT",
            export_image_format="AUTO",
            export_draco_mesh_compression_enable=True,
            export_draco_mesh_compression_level=6,
            export_draco_position_quantization=14,
            export_draco_normal_quantization=10,
            export_draco_texcoord_quantization=12,
        )
        kb = os.path.getsize(out_path) / 1024.0
        print(f"Exported {filename} ({kb:.1f} KB)")


# 1. Flagship Luxury Mall Atrium (深圳万象城 / 香港 K11 MUSEA, 34m x 24m x 10.5m)
def build_flagship_mall():
    clear_scene()
    b = BatchBuilder(ceil_z=10.5)
    marble = make_tile_img("mall_marble", (0.91, 0.89, 0.85), (0.86, 0.84, 0.80), (0.70, 0.66, 0.58))
    b.mat("floor", (0.90, 0.88, 0.84), roughness=0.18, image=marble)
    b.mat("wall", (0.92, 0.90, 0.86), roughness=0.52)
    b.mat("ceil", (0.88, 0.90, 0.94), roughness=0.65)
    gold = b.mat("gold", (0.84, 0.68, 0.30), roughness=0.22, metallic=0.88)
    glass = b.mat("glass", (0.76, 0.90, 0.97), roughness=0.06, metallic=0.10, alpha=0.34)
    steel = b.mat("steel", (0.74, 0.78, 0.82), roughness=0.24, metallic=0.85)
    dark = b.mat("dark", (0.14, 0.15, 0.17), roughness=0.45)
    water = b.mat("water", (0.18, 0.58, 0.78), roughness=0.08, metallic=0.15, alpha=0.72)
    green = b.mat("green", (0.16, 0.52, 0.24), roughness=0.62)
    warm_led = b.mat("warm_led", (1.0, 0.93, 0.78), roughness=0.2, emission=(1.0, 0.92, 0.75), emission_strength=1.9)
    brand_glow = b.mat("brand_glow", (0.98, 0.82, 0.42), roughness=0.2, emission=(0.98, 0.80, 0.38), emission_strength=1.5)

    b.build_shell(34.0, 24.0, 10.5)
    # 2F Mezzanine Balcony Decks (West, East & Rear wings with glowing champagne-gold fascia & glass balustrades)
    for sx in (-12.5, 12.5):
        add_box(b.bms["wall"], (sx, 0, 4.8), (8.8, 23.6, 0.36))
        inner_x = -8.1 if sx < 0 else 8.1
        add_box(gold, (inner_x, 0, 4.85), (0.18, 23.4, 0.46))
        add_box(warm_led, (inner_x, 0, 4.58), (0.10, 23.2, 0.08))
        add_box(glass, (inner_x, 0, 5.55), (0.06, 23.2, 1.15))
        add_box(gold, (inner_x, 0, 6.14), (0.10, 23.2, 0.06))
        # Boutique luxury glass storefronts on 1F & 2F
        for sy in (-7.5, -2.5, 2.5, 7.5):
            shop_x = -16.2 if sx < 0 else 16.2
            for fz in (0.0, 5.0):
                add_box(dark, (shop_x, sy, fz + 2.0), (0.35, 4.2, 4.0))
                add_box(glass, (shop_x + (0.22 if sx < 0 else -0.22), sy, fz + 1.8), (0.06, 3.8, 3.4))
                add_box(brand_glow, (shop_x + (0.26 if sx < 0 else -0.26), sy, fz + 3.72), (0.08, 2.6, 0.36))
    # Rear 2F bridge gallery
    add_box(b.bms["wall"], (0, 8.8, 4.8), (16.4, 6.2, 0.36))
    add_box(gold, (0, 5.7, 4.85), (16.4, 0.18, 0.46))
    add_box(glass, (0, 5.7, 5.55), (16.2, 0.06, 1.15))
    # Twin Crossing Glass Escalators (1F -> 2F)
    for sign in (-1, 1):
        ex = sign * 3.8
        add_box(steel, (ex, 1.8, 2.45), (1.35, 8.6, 0.42), rot_x=0.52 * sign)
        add_box(glass, (ex - 0.64, 1.8, 2.95), (0.06, 8.6, 0.95), rot_x=0.52 * sign)
        add_box(glass, (ex + 0.64, 1.8, 2.95), (0.06, 8.6, 0.95), rot_x=0.52 * sign)
        add_box(dark, (ex - 0.64, 1.8, 3.45), (0.10, 8.6, 0.08), rot_x=0.52 * sign)
        add_box(dark, (ex + 0.64, 1.8, 3.45), (0.10, 8.6, 0.08), rot_x=0.52 * sign)
    # Central Atrium K11-Style Golden Sculpture Fountain & Circular Marble Lounge Bench
    add_cyl(b.bms["floor"], (0, -3.2, 0.28), 3.1, 0.56, segs=32)
    add_cyl(water, (0, -3.2, 0.52), 2.75, 0.12, segs=32)
    add_cyl(gold, (0, -3.2, 2.4), 0.38, 3.8, segs=24, r2=0.14)
    add_sphere(gold, (0, -3.2, 4.6), (0.78, 0.78, 0.78))
    add_cyl(warm_led, (0, -3.2, 0.58), 2.82, 0.06, segs=32)
    # Indoor luxury palm planters & seating pods
    for px, py in ((-5.5, -7.2), (5.5, -7.2), (-5.5, 4.2), (5.5, 4.2)):
        add_cyl(b.bms["wall"], (px, py, 0.42), 0.52, 0.84, segs=18)
        add_sphere(green, (px, py, 1.65), (0.85, 0.85, 1.1))
    # Vaulted Skylight Ribbed Glass Roof with Warm LED Halo
    for ry in (-7.5, -2.5, 2.5, 7.5):
        add_box(steel, (0, ry, 10.2), (17.0, 0.28, 0.45))
        add_box(warm_led, (0, ry, 9.92), (16.4, 0.14, 0.08))
    b.finalize_and_export("gba-flagship-mall.glb")


# 2. Wanda IMAX Laser Flagship Cinema (万达 IMAX 激光巨幕影厅, 24m x 22m x 9.2m)
def build_imax_cinema():
    clear_scene()
    b = BatchBuilder(ceil_z=9.2)
    carpet = make_carpet_img("cin_carpet", (0.14, 0.05, 0.06), (0.11, 0.04, 0.05), (0.45, 0.12, 0.12))
    b.mat("floor", (0.12, 0.04, 0.05), roughness=0.88, image=carpet)
    b.mat("wall", (0.09, 0.10, 0.12), roughness=0.82)
    b.mat("ceil", (0.06, 0.07, 0.09), roughness=0.85)
    velvet = b.mat("velvet", (0.58, 0.07, 0.09), roughness=0.68)
    dark = b.mat("dark", (0.10, 0.11, 0.13), roughness=0.55)
    screen = b.mat("screen", (0.88, 0.93, 1.0), roughness=0.18, emission=(0.55, 0.72, 0.96), emission_strength=1.35)
    gold_led = b.mat("gold_led", (1.0, 0.78, 0.28), roughness=0.2, emission=(1.0, 0.76, 0.26), emission_strength=2.2)
    blue_led = b.mat("blue_led", (0.15, 0.62, 1.0), roughness=0.2, emission=(0.15, 0.62, 1.0), emission_strength=1.9)

    b.build_shell(24.0, 22.0, 9.2)
    # Massive Curved IMAX Laser Screen along Rear (+Y) Wall
    segs = 11
    for i in range(segs):
        t = (i + 0.5) / segs - 0.5
        ang = t * 0.28
        sx = math.sin(ang) * 32.0
        sy = 9.8 - (1.0 - math.cos(ang)) * 18.0
        add_box(screen, (sx, sy, 4.6), (1.72, 0.08, 6.8), rot_z=-ang)
    # Stage apron + blue IMAX brand glow bar below screen
    add_box(dark, (0, 9.1, 0.45), (19.6, 1.8, 0.90))
    add_box(blue_led, (0, 8.18, 0.88), (18.8, 0.06, 0.08))
    # 7 Stepped Stadium Tiers of Oxblood Plush Leather Recliners (clear center aisle 2.6m)
    for r in range(7):
        tier_h = 0.42 * (r + 1)
        ty = 4.2 - r * 1.95
        for side in (-1, 1):
            wx = side * 6.4
            add_box(b.bms["floor"], (wx, ty, tier_h * 0.5), (9.6, 1.90, tier_h))
            add_box(gold_led, (wx, ty + 0.95, tier_h - 0.04), (9.4, 0.05, 0.05))
            # 8 plush velvet IMAX seats per wing
            for k in range(8):
                cx = side * (2.2 + k * 1.12)
                add_box(velvet, (cx, ty - 0.10, tier_h + 0.44), (0.76, 0.66, 0.18), bevel=0.03)
                add_box(velvet, (cx, ty - 0.36, tier_h + 0.86), (0.74, 0.18, 0.82), bevel=0.03)
                add_box(dark, (cx - 0.42, ty - 0.06, tier_h + 0.56), (0.10, 0.58, 0.14))
                add_box(dark, (cx + 0.42, ty - 0.06, tier_h + 0.56), (0.10, 0.58, 0.14))
    # Dolby Atmos Acoustic Ribbed Wall Panels & Warm Sconce Strips on West & East Walls
    for sx in (-11.78, 11.78):
        for py in range(-8, 9, 2):
            add_box(dark, (sx, py, 4.5), (0.18, 1.25, 7.6))
            if py % 4 == 0:
                add_box(gold_led, (sx + (0.12 if sx < 0 else -0.12), py, 4.4), (0.04, 0.14, 2.8))
    # Rear Projection Booth Glass Window
    add_box(blue_led, (0, -10.82, 6.4), (2.4, 0.08, 0.72))
    b.finalize_and_export("gba-imax-cinema.glb")


# 3. Macau Venetian / Wynn Palace Grand Casino Hall (澳门威尼斯人 / 永利皇宫娱乐场, 32m x 24m x 9.0m)
def build_macau_casino():
    clear_scene()
    b = BatchBuilder(ceil_z=9.0)
    carpet = make_carpet_img("cas_carpet", (0.48, 0.07, 0.08), (0.38, 0.05, 0.06), (0.85, 0.68, 0.24))
    b.mat("floor", (0.44, 0.06, 0.07), roughness=0.72, image=carpet)
    b.mat("wall", (0.88, 0.82, 0.70), roughness=0.45)
    b.mat("ceil", (0.90, 0.85, 0.74), roughness=0.55)
    gold = b.mat("gold", (0.90, 0.72, 0.24), roughness=0.18, metallic=0.92)
    felt = b.mat("felt", (0.04, 0.36, 0.20), roughness=0.82)
    mahog = b.mat("mahog", (0.28, 0.13, 0.07), roughness=0.35)
    marble = b.mat("marble", (0.92, 0.90, 0.84), roughness=0.20)
    crystal = b.mat("crystal", (1.0, 0.94, 0.78), roughness=0.12, emission=(1.0, 0.90, 0.68), emission_strength=2.2)
    slot_led = b.mat("slot_led", (0.98, 0.28, 0.55), roughness=0.18, emission=(0.98, 0.30, 0.58), emission_strength=1.8)
    crimson = b.mat("crimson", (0.65, 0.08, 0.10), roughness=0.55)

    b.build_shell(32.0, 24.0, 9.0)
    # Ornate Fluted Marble & Gold Corinthian Columns
    for cx in (-11.0, -5.5, 5.5, 11.0):
        for cy in (-6.5, 6.5):
            add_cyl(marble, (cx, cy, 4.5), 0.52, 8.8, segs=20)
            add_cyl(gold, (cx, cy, 0.35), 0.64, 0.70, segs=20)
            add_cyl(gold, (cx, cy, 8.55), 0.68, 0.75, segs=20)
    # 3 Grand Crystal Palace Chandeliers
    for lx in (-8.2, 0.0, 8.2):
        add_cyl(gold, (lx, 0, 8.2), 0.12, 1.5, segs=12)
        for r, z in ((1.85, 7.25), (1.30, 6.75), (0.75, 6.30)):
            for k in range(18):
                a = math.tau * k / 18
                add_cyl(crystal, (lx + r * math.cos(a), r * math.sin(a), z), 0.06, 0.42, segs=8)
    # Central Wynn-Style Golden Floral Fountain Rotunda
    add_cyl(marble, (0, 0, 0.45), 2.8, 0.90, segs=28)
    add_cyl(gold, (0, 0, 0.94), 2.86, 0.12, segs=28)
    add_sphere(crimson, (0, 0, 1.85), (1.65, 1.65, 1.15))
    add_sphere(gold, (0, 0, 2.75), (0.75, 0.75, 0.75))
    # 8 Baccarat / Roulette / Poker Gaming Tables (4 West + 4 East)
    for sx in (-1, 1):
        for r in range(2):
            for c in range(2):
                tx = sx * (5.8 + c * 4.4)
                ty = -3.4 + r * 6.8
                add_box(mahog, (tx, ty, 0.42), (2.4, 1.25, 0.84), bevel=0.04)
                add_box(felt, (tx, ty, 0.86), (2.2, 1.05, 0.05))
                add_box(gold, (tx, ty, 0.87), (2.46, 1.32, 0.04))
                # Chip rack + card shoe + 4 velvet stools
                add_box(gold, (tx, ty + 0.34, 0.94), (0.65, 0.16, 0.12))
                for k in range(4):
                    add_cyl(crimson, (tx - 0.9 + k * 0.6, ty - 0.95, 0.36), 0.22, 0.72, segs=14)
    # Twin Banks of Illuminated Golden Slot Machines along North Wall
    for i in range(10):
        sx = -11.2 + i * 2.5
        add_box(mahog, (sx, 10.6, 1.05), (0.85, 0.75, 2.1), bevel=0.03)
        add_box(slot_led, (sx, 10.18, 1.32), (0.68, 0.06, 0.72))
        add_box(gold, (sx, 10.18, 1.86), (0.72, 0.08, 0.28))
    b.finalize_and_export("gba-macau-casino.glb")


# 4. Flagship Hospital Outpatient & ER Atrium (港大深圳医院旗舰门诊+急诊, 24m x 16m x 5.6m)
def build_flagship_hospital():
    clear_scene()
    b = BatchBuilder(ceil_z=5.6)
    tile = make_tile_img("hosp_tile", (0.92, 0.94, 0.96), (0.88, 0.91, 0.94), (0.72, 0.77, 0.82))
    b.mat("floor", (0.90, 0.93, 0.95), roughness=0.22, image=tile)
    b.mat("wall", (0.95, 0.97, 0.98), roughness=0.58)
    b.mat("ceil", (0.96, 0.98, 1.0), roughness=0.70)
    teal = b.mat("teal", (0.06, 0.46, 0.56), roughness=0.35)
    red_cross = b.mat("red_cross", (0.84, 0.10, 0.12), roughness=0.30, emission=(0.85, 0.12, 0.12), emission_strength=0.9)
    steel = b.mat("steel", (0.78, 0.82, 0.86), roughness=0.24, metallic=0.84)
    bed_blue = b.mat("bed_blue", (0.74, 0.88, 0.96), roughness=0.65)
    screen = b.mat("screen", (0.10, 0.62, 0.88), roughness=0.18, emission=(0.14, 0.68, 0.96), emission_strength=1.5)
    glass = b.mat("glass", (0.78, 0.92, 0.97), roughness=0.08, alpha=0.34)
    led = b.mat("led", (0.96, 0.99, 1.0), roughness=0.2, emission=(0.96, 0.99, 1.0), emission_strength=1.9)

    b.build_shell(24.0, 16.0, 5.6)
    # Sunlit Triage & Nurse Reception Counter (center-north)
    add_box(b.bms["wall"], (0, 4.4, 0.54), (7.6, 1.25, 1.08), bevel=0.04)
    add_box(teal, (0, 3.74, 0.54), (7.5, 0.08, 0.52))
    add_box(red_cross, (0, 7.82, 3.8), (0.92, 0.08, 0.28))
    add_box(red_cross, (0, 7.82, 3.8), (0.28, 0.08, 0.92))
    # Giant Smart Triage Queue Display Board
    add_box(teal, (0, 7.82, 2.25), (6.6, 0.12, 1.65))
    add_box(screen, (0, 7.73, 2.25), (6.2, 0.04, 1.45))
    # 4 Self-Service Registration & Payment Kiosks (West Wing)
    for ky in (-3.2, -1.2, 0.8, 2.8):
        add_box(teal, (-11.1, ky, 1.05), (0.72, 0.82, 2.1))
        add_box(screen, (-10.72, ky, 1.38), (0.04, 0.52, 0.42))
    # 3 ER Resuscitation Bays with Hospital Beds, Surgical Lamps, ECG Monitors & Glass Partitions (East Wing)
    for i in range(3):
        by = -2.2 + i * 3.4
        add_box(steel, (8.6, by, 0.48), (2.25, 1.02, 0.18))
        add_box(bed_blue, (8.6, by, 0.64), (2.15, 0.96, 0.20), bevel=0.03)
        add_box(screen, (10.3, by + 0.72, 1.48), (0.45, 0.08, 0.36))
        add_cyl(led, (8.6, by, 2.65), 0.36, 0.10, segs=18)
        add_cyl(steel, (8.6, by, 3.95), 0.04, 2.6, segs=10)
        if i < 2:
            add_box(glass, (8.6, by + 1.7, 1.4), (3.4, 0.05, 2.4))
    # Waiting Benches (South-West & Center-South, wide open central corridor)
    for wy in (-3.6, -1.2):
        add_box(steel, (-5.2, wy, 0.44), (4.6, 0.58, 0.08))
        add_box(teal, (-5.2, wy - 0.24, 0.74), (4.5, 0.08, 0.48))
    for lx in (-7.0, 0.0, 7.0):
        for ly in (-4.0, 2.5):
            add_box(led, (lx, ly, 5.50), (3.6, 0.62, 0.06))
    b.finalize_and_export("gba-er-clinic.glb")


# 5. Flagship University Grand Auditorium (港大/清华研究生院级阶梯大礼堂, 24m x 18m x 6.4m)
def build_flagship_university():
    clear_scene()
    b = BatchBuilder(ceil_z=6.4)
    oak_img = make_wood_img("u_oak", (0.62, 0.45, 0.28), (0.46, 0.31, 0.16))
    b.mat("floor", (0.60, 0.44, 0.27), roughness=0.40, image=oak_img)
    b.mat("wall", (0.90, 0.88, 0.84), roughness=0.62)
    b.mat("ceil", (0.92, 0.92, 0.90), roughness=0.70)
    oak = b.mat("oak", (0.58, 0.41, 0.24), roughness=0.38, image=oak_img)
    navy = b.mat("navy", (0.10, 0.24, 0.50), roughness=0.58)
    board = b.mat("board", (0.08, 0.27, 0.17), roughness=0.60)
    screen = b.mat("screen", (0.94, 0.97, 1.0), roughness=0.20, emission=(0.76, 0.88, 1.0), emission_strength=1.1)
    brass = b.mat("brass", (0.86, 0.70, 0.28), roughness=0.24, metallic=0.86)
    led = b.mat("led", (1.0, 0.97, 0.90), roughness=0.2, emission=(1.0, 0.97, 0.90), emission_strength=1.8)

    b.build_shell(24.0, 18.0, 6.4)
    # Acoustic Vertical Wood Slats on Side Walls
    for sx in (-11.82, 11.82):
        for py in range(-7, 8):
            add_box(oak, (sx, py * 1.1, 3.1), (0.12, 0.48, 5.6))
    # Grand Raised Lecture Stage + Lab Demo Desk + Lectern + Dual Projection Screens + Chalkboard
    add_box(oak, (0, 6.8, 0.22), (21.5, 3.6, 0.44))
    add_box(oak, (-3.4, 5.8, 0.92), (1.5, 0.82, 1.16), bevel=0.03)
    add_box(oak, (2.2, 5.8, 0.86), (3.8, 0.92, 0.92))
    add_box(board, (0, 8.82, 2.65), (7.6, 0.08, 1.85))
    for sx in (-6.8, 6.8):
        add_box(screen, (sx, 8.76, 3.15), (4.8, 0.05, 2.75))
        add_box(brass, (sx, 8.78, 4.56), (4.9, 0.08, 0.08))
    # 6 Stepped Amphitheater Tiers (split left/right with 2.6m central aisle)
    for r in range(6):
        tier_h = 0.26 * (r + 1)
        ty = 3.1 - r * 1.92
        for side in (-1, 1):
            wx = side * 6.4
            add_box(oak, (wx, ty, tier_h * 0.5), (9.6, 1.85, tier_h))
            add_box(oak, (wx, ty + 0.54, tier_h + 0.74), (9.2, 0.50, 0.06))
            for k in range(7):
                cx = side * (2.1 + k * 1.24)
                add_box(navy, (cx, ty - 0.16, tier_h + 0.44), (0.54, 0.48, 0.08))
                add_box(navy, (cx, ty - 0.38, tier_h + 0.76), (0.54, 0.08, 0.56))
    for lx in (-6.5, 0.0, 6.5):
        for ly in (-4.5, 0.5, 5.5):
            add_box(led, (lx, ly, 6.32), (3.8, 0.48, 0.06))
    b.finalize_and_export("gba-university-hall.glb")


# 6. Flagship Metro Super Hub ("深圳之眼" 岗厦北超级地铁枢纽, 30m x 18m x 7.2m)
def build_flagship_metro():
    clear_scene()
    b = BatchBuilder(ceil_z=7.2)
    granite = make_tile_img("met_floor", (0.82, 0.85, 0.88), (0.78, 0.81, 0.84), (0.58, 0.62, 0.67))
    b.mat("floor", (0.80, 0.83, 0.86), roughness=0.26, image=granite)
    b.mat("wall", (0.90, 0.92, 0.95), roughness=0.55)
    b.mat("ceil", (0.88, 0.91, 0.95), roughness=0.60)
    steel = b.mat("steel", (0.74, 0.79, 0.84), roughness=0.22, metallic=0.88)
    glass = b.mat("glass", (0.74, 0.88, 0.96), roughness=0.06, alpha=0.35)
    line_blue = b.mat("line_blue", (0.04, 0.46, 0.88), roughness=0.25, emission=(0.06, 0.52, 0.95), emission_strength=1.3)
    green_led = b.mat("green_led", (0.12, 0.92, 0.44), roughness=0.18, emission=(0.12, 0.92, 0.44), emission_strength=2.0)
    yellow = b.mat("yellow", (0.96, 0.78, 0.12), roughness=0.45)
    train_white = b.mat("train_white", (0.94, 0.95, 0.97), roughness=0.24, metallic=0.25)
    train_red = b.mat("train_red", (0.84, 0.12, 0.14), roughness=0.26, metallic=0.20)
    led = b.mat("led", (0.95, 0.98, 1.0), roughness=0.2, emission=(0.95, 0.98, 1.0), emission_strength=1.9)

    b.build_shell(30.0, 18.0, 7.2)
    # "Eye of Shenzhen" Spiral Oculus Skylight Ring overhead
    for k in range(24):
        a = math.tau * k / 24
        add_box(led, (5.2 * math.cos(a), 3.4 * math.sin(a), 7.05), (1.35, 0.38, 0.10), rot_z=a + math.pi / 2)
    # Full-Height Platform Screen Doors (PSD) along North Edge + Metro Train beyond glass
    add_box(yellow, (0, 5.4, 0.02), (28.0, 0.36, 0.02))
    add_box(line_blue, (0, 6.2, 3.15), (28.4, 0.24, 0.42))
    for i in range(11):
        px = -12.5 + i * 2.5
        add_box(steel, (px, 6.2, 1.55), (0.14, 0.14, 3.1))
        if i < 10:
            add_box(glass, (px + 1.25, 6.2, 1.55), (2.36, 0.06, 2.8))
    # Sleek 6-Car Metro Train parked cleanly behind PSDs
    add_box(train_white, (0, 7.7, 1.85), (26.5, 2.4, 3.1), bevel=0.14)
    add_box(train_red, (0, 6.48, 1.45), (26.4, 0.05, 0.28))
    # Twin Banks of Automatic Fare Gates (10 Turnstiles)
    for i in range(11):
        gx = -8.0 + i * 1.6
        add_box(steel, (gx, -1.5, 0.54), (0.28, 1.65, 1.08), bevel=0.02)
        add_box(green_led, (gx, -2.34, 0.92), (0.20, 0.04, 0.16))
        if i < 10:
            add_box(glass, (gx + 0.8, -1.5, 0.62), (1.22, 0.05, 0.72))
    # Circular Glass Customer Service & Ticket Center (West)
    add_cyl(steel, (-11.2, -1.5, 0.55), 1.65, 1.10, segs=22)
    add_cyl(glass, (-11.2, -1.5, 1.85), 1.58, 1.50, segs=22)
    add_cyl(line_blue, (-11.2, -1.5, 2.75), 1.75, 0.32, segs=22)
    # Suspended Illuminated Route Lightboxes
    for sx in (-6.5, 6.5):
        add_box(line_blue, (sx, 2.2, 4.65), (4.6, 0.22, 0.76))
    b.finalize_and_export("gba-metro-station.glb")


# 7. Flagship High-Speed Rail Departure Concourse (深圳北站 / 香港西九龙高铁站, 36m x 24m x 11.5m)
def build_flagship_hsr():
    clear_scene()
    b = BatchBuilder(ceil_z=11.5)
    granite = make_tile_img("hsr_floor", (0.85, 0.87, 0.90), (0.80, 0.83, 0.86), (0.62, 0.65, 0.70))
    b.mat("floor", (0.83, 0.86, 0.89), roughness=0.22, image=granite)
    b.mat("wall", (0.90, 0.92, 0.95), roughness=0.58)
    b.mat("ceil", (0.86, 0.89, 0.93), roughness=0.62)
    steel = b.mat("steel", (0.72, 0.76, 0.82), roughness=0.24, metallic=0.86)
    navy = b.mat("navy", (0.06, 0.24, 0.50), roughness=0.35)
    fids = b.mat("fids", (0.08, 0.52, 0.94), roughness=0.18, emission=(0.12, 0.60, 1.0), emission_strength=1.7)
    gold_stripe = b.mat("gold_stripe", (0.92, 0.68, 0.16), roughness=0.24, metallic=0.85)
    train_silver = b.mat("train_silver", (0.92, 0.94, 0.96), roughness=0.20, metallic=0.35)
    glass = b.mat("glass", (0.75, 0.89, 0.96), roughness=0.06, alpha=0.34)
    led = b.mat("led", (0.96, 0.99, 1.0), roughness=0.2, emission=(0.96, 0.99, 1.0), emission_strength=1.9)

    b.build_shell(36.0, 24.0, 11.5)
    # Soaring Arched Steel Space-Frame Roof Trusses
    for tx in (-12.0, -6.0, 0.0, 6.0, 12.0):
        add_box(steel, (tx, 0, 10.6), (0.42, 23.6, 0.85))
        add_box(led, (tx, 0, 10.1), (0.18, 22.8, 0.12))
    # Giant Central Train Schedule FIDS LED Board
    add_box(navy, (0, 8.8, 6.2), (14.6, 0.28, 3.2))
    add_box(fids, (0, 8.62, 6.2), (13.8, 0.06, 2.75))
    # 2 Ticket Gate Clusters (A1-A8 West, B1-B8 East) with clear 6m central boulevard
    for side in (-1, 1):
        add_box(navy, (side * 9.5, 7.2, 3.6), (9.2, 0.24, 0.72))
        add_box(fids, (side * 9.5, 7.06, 3.6), (8.6, 0.04, 0.52))
        for k in range(6):
            gx = side * (5.6 + k * 1.55)
            add_box(steel, (gx, 6.6, 0.55), (0.28, 1.65, 1.10))
    # Multi-Row Stainless Waiting Benches (West & East Concourse)
    for side in (-1, 1):
        for r in range(3):
            by = -5.5 + r * 3.4
            add_box(steel, (side * 9.8, by, 0.45), (8.6, 0.62, 0.08))
            add_box(navy, (side * 9.8, by - 0.26, 0.78), (8.4, 0.08, 0.52))
    # Fuxing Bullet Train Nose & Coach visible through panoramic North concourse glass
    add_box(glass, (0, 9.6, 4.4), (35.4, 0.08, 8.6))
    add_box(train_silver, (0, 11.1, 1.95), (30.0, 2.6, 3.3), bevel=0.22)
    add_box(gold_stripe, (0, 9.78, 1.65), (29.8, 0.06, 0.34))
    b.finalize_and_export("gba-hsr-station.glb")


# 8. Flagship Airport Terminal T3 ("大飞鱼" 深圳宝安国际机场航站楼, 38m x 26m x 12.0m)
def build_flagship_airport():
    clear_scene()
    b = BatchBuilder(ceil_z=12.0)
    terrazzo = make_tile_img("air_floor", (0.87, 0.89, 0.92), (0.83, 0.86, 0.89), (0.68, 0.72, 0.77))
    b.mat("floor", (0.85, 0.88, 0.91), roughness=0.20, image=terrazzo)
    b.mat("wall", (0.93, 0.95, 0.97), roughness=0.52)
    b.mat("ceil", (0.91, 0.93, 0.96), roughness=0.58)
    steel = b.mat("steel", (0.76, 0.80, 0.85), roughness=0.22, metallic=0.86)
    sky_blue = b.mat("sky_blue", (0.08, 0.44, 0.82), roughness=0.28)
    fids = b.mat("fids", (0.06, 0.58, 0.96), roughness=0.16, emission=(0.10, 0.66, 1.0), emission_strength=1.8)
    gold = b.mat("gold", (0.88, 0.72, 0.28), roughness=0.24, metallic=0.88)
    dark = b.mat("dark", (0.14, 0.16, 0.19), roughness=0.55)
    glass = b.mat("glass", (0.74, 0.89, 0.97), roughness=0.06, alpha=0.32)
    led = b.mat("led", (0.97, 0.99, 1.0), roughness=0.2, emission=(0.97, 0.99, 1.0), emission_strength=2.0)

    b.build_shell(38.0, 26.0, 12.0)
    # Iconic Bao'an T3 Hexagonal Honeycomb Skylight Grid Overhead
    for ix in range(-3, 4):
        for iy in range(-2, 3):
            hx = ix * 4.8 + (2.4 if iy % 2 else 0.0)
            hy = iy * 4.4
            add_cyl(led, (hx, hy, 11.82), 1.65, 0.14, segs=6)
    # Twin Check-In Islands (Island A West, Island B East) with Baggage Belts & Flight Screens
    for side in (-1, 1):
        ix = side * 9.5
        add_box(b.bms["wall"], (ix, 1.5, 0.54), (3.4, 12.6, 1.08), bevel=0.04)
        add_box(sky_blue, (ix, 1.5, 4.2), (3.6, 12.8, 0.65))
        add_box(fids, (ix - side * 1.82, 1.5, 4.2), (0.06, 11.6, 0.44))
        for ky in (-3.6, -1.2, 1.2, 3.6, 6.0):
            add_box(dark, (ix - side * 2.0, ky, 0.28), (0.85, 1.35, 0.14))  # luggage scale/belt
            add_box(fids, (ix - side * 1.4, ky, 1.85), (0.06, 0.92, 0.48))
    # Giant International Departures FIDS Board at Center-North
    add_box(sky_blue, (0, 10.6, 6.0), (14.2, 0.30, 3.4))
    add_box(fids, (0, 10.42, 6.0), (13.4, 0.06, 2.95))
    # Luxury Duty-Free Boutique Pavilions flanking Security Entry
    for sx in (-15.5, 15.5):
        add_box(gold, (sx, -6.5, 2.1), (4.6, 6.8, 4.2))
        add_box(glass, (sx - (2.35 if sx > 0 else -2.35), -6.5, 1.9), (0.06, 6.2, 3.6))
        add_box(led, (sx - (2.38 if sx > 0 else -2.38), -6.5, 3.85), (0.08, 4.8, 0.34))
    # Panoramic Airside Curtain Wall looking out to Tarmac
    for mx in range(-16, 17, 4):
        add_box(steel, (mx, 12.8, 6.0), (0.22, 0.32, 11.8))
    add_box(glass, (0, 12.85, 6.0), (37.6, 0.08, 11.6))
    b.finalize_and_export("gba-airport-terminal.glb")


if __name__ == "__main__":
    build_flagship_mall()
    build_imax_cinema()
    build_macau_casino()
    build_flagship_hospital()
    build_flagship_university()
    build_flagship_metro()
    build_flagship_hsr()
    build_flagship_airport()
    print("ALL 8 GRAND FLAGSHIP PUBLIC & COMMERCIAL VENUE GLBS BUILT SUCCESSFULLY!")
