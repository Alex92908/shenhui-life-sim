"""Blender batch recipe: 7 Public Civic Institution UV-Textured Draco GLBs for Bay Area Life 2.0 (#world2).

Generates:
  1. gba-police-station.glb   — 公安局接警指挥大厅 + 刑侦工位 + 讯问/拘留区
  2. gba-courthouse.glb       — 湾区高等法院庄严审判庭
  3. gba-university-hall.glb  — 高校阶梯讲堂与教学楼
  4. gba-civic-hall.glb       — 政务服务中心 & 银行办事大厅
  5. gba-fire-station.glb     — 119 消防特勤站车库与接警调度室
  6. gba-library-museum.glb   — 湾区现代图书馆 & 非遗博物馆展厅
  7. gba-border-port.glb      — 深港/珠澳口岸出入境通关大厅

Run via:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_gba_civic_interiors.py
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


def make_mat(name, base_color, roughness=0.55, metallic=0.0, emission=None, emission_strength=0.0, alpha=1.0, image=None):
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


def apply_box_uvs(bm, scale=0.35):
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


def add_cyl(bm, center, radius, depth, segs=16, rot_x=0.0, rot_y=0.0, rot_z=0.0, r2=None):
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


def add_sphere(bm, center, scale, segs=16, rings=10):
    mat = Matrix.Translation(center) @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0, matrix=mat)


def bake_fast_height_ao(bm, floor_z=0.0, ceil_z=5.0):
    color_layer = bm.loops.layers.color.new("AO_Color")
    span = max(0.5, ceil_z - floor_z)
    for face in bm.faces:
        nz = face.normal.z
        for loop in face.loops:
            z = loop.vert.co.z
            h_t = max(0.0, min(1.0, (z - floor_z) / span))
            ao = 0.78 + 0.22 * math.sin(h_t * math.pi * 0.72)
            if nz < -0.4:
                ao *= 0.76
            elif nz > 0.6:
                ao = min(1.0, ao * 1.06)
            loop[color_layer] = (ao, ao, ao, 1.0)


class BatchBuilder:
    def __init__(self, ceil_z=5.0):
        self.ceil_z = ceil_z
        self.mats = {}
        self.bms = {}

    def mat(self, key, *args, **kwargs):
        if key not in self.mats:
            self.mats[key] = make_mat(key, *args, **kwargs)
            self.bms[key] = bmesh.new()
        return self.bms[key]

    def build_shell(self, w, d, h, floor_mat="floor", wall_mat="wall", ceil_mat="ceil", open_front=True):
        # Floor
        add_box(self.bms[floor_mat], (0, 0, -0.06), (w, d, 0.12))
        # Rear wall (Blender +Y -> glTF -Z = north/rear)
        add_box(self.bms[wall_mat], (0, d * 0.5, h * 0.5), (w, 0.18, h))
        # Left & Right walls
        add_box(self.bms[wall_mat], (-w * 0.5, 0, h * 0.5), (0.18, d, h))
        add_box(self.bms[wall_mat], (w * 0.5, 0, h * 0.5), (0.18, d, h))
        # Front wall with generous central doorway (or open for wide view)
        if not open_front:
            door_w = 4.2
            side_w = max(1.0, (w - door_w) * 0.5)
            add_box(self.bms[wall_mat], (-w * 0.5 + side_w * 0.5, -d * 0.5, h * 0.5), (side_w, 0.18, h))
            add_box(self.bms[wall_mat], (w * 0.5 - side_w * 0.5, -d * 0.5, h * 0.5), (side_w, 0.18, h))
            add_box(self.bms[wall_mat], (0, -d * 0.5, h - 0.55), (door_w, 0.18, 1.1))
        # Ceiling
        add_box(self.bms[ceil_mat], (0, 0, h + 0.06), (w, d, 0.12))

    def finalize_and_export(self, filename):
        for key, bm in self.bms.items():
            if len(bm.verts) == 0:
                bm.free()
                continue
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            apply_box_uvs(bm, scale=0.35)
            bake_fast_height_ao(bm, floor_z=0.0, ceil_z=self.ceil_z)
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


def make_tile_img(name, c1, c2, grout, cells=4):
    def px(u, v, x, y):
        gu = (u * cells) % 1.0
        gv = (v * cells) % 1.0
        if gu < 0.035 or gv < 0.035:
            return grout
        chk = (int(u * cells) + int(v * cells)) % 2
        c = c1 if chk == 0 else c2
        n = ((x * 37 + y * 17) % 11 - 5) * 0.004
        return (max(0.0, min(1.0, c[0] + n)), max(0.0, min(1.0, c[1] + n)), max(0.0, min(1.0, c[2] + n)))
    return make_procedural_image(name, 128, 128, px)


def make_wood_img(name, base, grain):
    def px(u, v, x, y):
        plank = int(v * 6) % 2
        seam = (v * 6) % 1.0 < 0.04 or ((u * 2 + plank * 0.5) % 1.0) < 0.02
        if seam:
            return (base[0] * 0.55, base[1] * 0.55, base[2] * 0.55)
        w = 0.5 + 0.5 * math.sin(u * 28.0 + math.sin(v * 14.0) * 1.4)
        return (
            base[0] * (1 - 0.18 * w) + grain[0] * 0.18 * w,
            base[1] * (1 - 0.18 * w) + grain[1] * 0.18 * w,
            base[2] * (1 - 0.18 * w) + grain[2] * 0.18 * w,
        )
    return make_procedural_image(name, 128, 128, px)


def make_books_img(name):
    palette = [
        (0.62, 0.16, 0.14), (0.14, 0.28, 0.52), (0.18, 0.45, 0.28),
        (0.75, 0.56, 0.18), (0.42, 0.24, 0.16), (0.85, 0.82, 0.74),
    ]
    def px(u, v, x, y):
        shelf_v = (v * 4) % 1.0
        if shelf_v < 0.12:
            return (0.28, 0.17, 0.10)
        idx = int(u * 16 + int(v * 4) * 3) % len(palette)
        c = palette[idx]
        if (u * 16) % 1.0 < 0.08:
            return (c[0] * 0.5, c[1] * 0.5, c[2] * 0.5)
        return c
    return make_procedural_image(name, 128, 128, px)


# 1. Police Station (公安局接警指挥大厅 + 刑侦工位 + 拘留室)
def build_police_station():
    clear_scene()
    b = BatchBuilder(ceil_z=4.6)
    floor_img = make_tile_img("pol_floor", (0.76, 0.79, 0.83), (0.72, 0.75, 0.80), (0.48, 0.52, 0.58))
    b.mat("floor", (0.75, 0.78, 0.82), roughness=0.32, image=floor_img)
    b.mat("wall", (0.88, 0.90, 0.94), roughness=0.65)
    b.mat("ceil", (0.92, 0.94, 0.96), roughness=0.75)
    navy = b.mat("navy", (0.07, 0.18, 0.38), roughness=0.38, metallic=0.15)
    steel = b.mat("steel", (0.72, 0.76, 0.80), roughness=0.28, metallic=0.82)
    dark = b.mat("dark", (0.12, 0.15, 0.20), roughness=0.42, metallic=0.35)
    screen = b.mat("screen", (0.10, 0.45, 0.85), roughness=0.18, emission=(0.15, 0.58, 0.98), emission_strength=1.4)
    gold = b.mat("gold", (0.88, 0.72, 0.22), roughness=0.26, metallic=0.85)
    led = b.mat("led", (0.94, 0.98, 1.0), roughness=0.2, emission=(0.94, 0.98, 1.0), emission_strength=1.8)
    wood = b.mat("wood", (0.45, 0.30, 0.18), roughness=0.55)

    b.build_shell(18.0, 14.0, 4.6)
    # Navy lower wall dado trim + rear 110 command banner
    add_box(navy, (0, 6.86, 0.55), (17.8, 0.08, 1.1))
    add_box(navy, (-8.86, 0, 0.55), (0.08, 13.8, 1.1))
    add_box(navy, (0, 6.82, 3.65), (9.0, 0.12, 0.72))
    # Gold shield emblem centered above dispatch screen
    add_cyl(gold, (0, 6.72, 3.65), 0.34, 0.08, segs=20, rot_x=math.pi / 2)
    # Large 110 CCTV/Dispatch Command Wall Screen
    add_box(dark, (0, 6.80, 2.15), (6.4, 0.10, 2.05))
    add_box(screen, (0, 6.73, 2.15), (6.1, 0.04, 1.85))
    # Main Front 110 Reception Desk (offset left-center, leaves wide walkway)
    add_box(navy, (-1.8, 3.8, 0.52), (5.8, 0.85, 1.04), bevel=0.03)
    add_box(steel, (-1.8, 3.8, 1.06), (5.9, 0.92, 0.06))
    for mx in (-3.4, -1.8, -0.2):
        add_box(dark, (mx, 3.75, 1.32), (0.58, 0.06, 0.36))
        add_box(screen, (mx, 3.71, 1.32), (0.52, 0.02, 0.30))
    # 4 Detective Desks on West Wing
    for r in range(2):
        for c in range(2):
            dx = -6.6 + c * 2.5
            dy = -0.8 + r * 2.5
            add_box(wood, (dx, dy, 0.38), (1.65, 0.85, 0.76))
            add_box(dark, (dx, dy + 0.22, 0.98), (0.62, 0.05, 0.38))
            add_box(screen, (dx, dy + 0.18, 0.98), (0.56, 0.02, 0.32))
            add_box(dark, (dx, dy - 0.58, 0.45), (0.52, 0.50, 0.90))
    # East Wing: Holding / Detention Cell with vertical steel bars
    add_box(dark, (6.2, 2.6, 1.8), (5.2, 0.14, 3.6))
    add_box(steel, (3.65, 2.6, 3.35), (0.14, 5.2, 0.45))
    for i in range(13):
        add_cyl(steel, (3.65, 0.2 + i * 0.40, 1.65), 0.03, 3.3, segs=10)
    # Detention stainless bench & bunk
    add_box(steel, (7.4, 4.2, 0.45), (1.9, 0.75, 0.10))
    add_box(steel, (7.4, 1.4, 0.52), (2.1, 0.85, 0.12))
    # Waiting benches near south-west entrance
    for by in (-4.4, -3.0):
        add_box(steel, (-5.5, by, 0.42), (3.2, 0.55, 0.08))
        add_box(navy, (-5.5, by + 0.22, 0.72), (3.1, 0.08, 0.48))
    # Ceiling LED strips
    for lx in (-4.5, 0.0, 4.5):
        for ly in (-2.8, 2.6):
            add_box(led, (lx, ly, 4.52), (2.4, 0.55, 0.05))
    b.finalize_and_export("gba-police-station.glb")


# 2. Courthouse (湾区高等法院庄严审判庭)
def build_courthouse():
    clear_scene()
    b = BatchBuilder(ceil_z=5.8)
    marble = make_tile_img("crt_marble", (0.86, 0.84, 0.80), (0.81, 0.79, 0.75), (0.64, 0.61, 0.57))
    walnut_img = make_wood_img("crt_walnut", (0.34, 0.19, 0.11), (0.20, 0.10, 0.06))
    b.mat("floor", (0.84, 0.82, 0.78), roughness=0.25, image=marble)
    b.mat("wall", (0.88, 0.85, 0.80), roughness=0.62)
    b.mat("ceil", (0.92, 0.90, 0.86), roughness=0.72)
    walnut = b.mat("walnut", (0.36, 0.20, 0.11), roughness=0.42, image=walnut_img)
    crimson = b.mat("crimson", (0.58, 0.10, 0.10), roughness=0.68)
    gold = b.mat("gold", (0.90, 0.72, 0.22), roughness=0.25, metallic=0.88)
    leather = b.mat("leather", (0.14, 0.12, 0.11), roughness=0.45)
    led = b.mat("led", (1.0, 0.96, 0.88), roughness=0.2, emission=(1.0, 0.95, 0.84), emission_strength=1.6)

    b.build_shell(20.0, 16.0, 5.8)
    # Walnut wall wainscoting + rear solemn feature wall
    add_box(walnut, (0, 7.82, 2.7), (14.0, 0.16, 5.2))
    add_box(walnut, (-9.86, 0, 1.3), (0.12, 15.6, 2.6))
    add_box(walnut, (9.86, 0, 1.3), (0.12, 15.6, 2.6))
    # National Emblem Medallion (crimson + gold)
    add_cyl(crimson, (0, 7.66, 4.15), 0.72, 0.10, segs=28, rot_x=math.pi / 2)
    add_cyl(gold, (0, 7.60, 4.15), 0.56, 0.08, segs=28, rot_x=math.pi / 2)
    # Central crimson carpet runner
    add_box(crimson, (0, -0.5, 0.02), (2.4, 13.5, 0.03))
    # Elevated Judge Dais + 3-Seat Judicial Bench
    add_box(walnut, (0, 5.6, 0.22), (8.6, 2.6, 0.44))
    add_box(walnut, (0, 4.55, 1.02), (6.8, 0.85, 1.18), bevel=0.03)
    add_box(gold, (0, 4.10, 1.15), (6.4, 0.04, 0.06))
    for jx in (-1.9, 0.0, 1.9):
        add_box(leather, (jx, 5.75, 1.15), (0.72, 0.68, 1.35))
    # Clerk Desk + Witness Stand
    add_box(walnut, (0, 2.7, 0.45), (2.6, 0.85, 0.90))
    add_box(walnut, (-4.8, 3.1, 0.58), (1.3, 1.2, 1.16))
    # Plaintiff & Defense Counsel Tables (left & right)
    for sx in (-4.4, 4.4):
        add_box(walnut, (sx, 0.4, 0.42), (3.4, 1.15, 0.84))
        for cx in (sx - 0.9, sx + 0.9):
            add_box(leather, (cx, -0.45, 0.52), (0.58, 0.56, 1.04))
    # Bar Railing separating court well from public gallery
    add_box(walnut, (-5.5, -1.6, 0.52), (8.2, 0.14, 1.04))
    add_box(walnut, (5.5, -1.6, 0.52), (8.2, 0.14, 1.04))
    # 4 Rows of Public Gallery Benches (left & right, clear central aisle)
    for r in range(4):
        by = -2.8 - r * 1.25
        for sx in (-5.2, 5.2):
            add_box(walnut, (sx, by, 0.44), (6.4, 0.52, 0.10))
            add_box(walnut, (sx, by - 0.22, 0.78), (6.4, 0.10, 0.58))
            add_box(crimson, (sx, by + 0.02, 0.51), (6.2, 0.44, 0.06))
    # Coffered ceiling warm lights
    for lx in (-5.5, 0.0, 5.5):
        for ly in (-3.8, 1.2, 5.2):
            add_box(led, (lx, ly, 5.72), (2.2, 0.7, 0.06))
    b.finalize_and_export("gba-courthouse.glb")


# 3. University Lecture Hall (湾区大学阶梯讲堂)
def build_university_hall():
    clear_scene()
    b = BatchBuilder(ceil_z=5.4)
    oak_img = make_wood_img("uni_oak", (0.64, 0.48, 0.30), (0.48, 0.33, 0.18))
    b.mat("floor", (0.65, 0.50, 0.32), roughness=0.45, image=oak_img)
    b.mat("wall", (0.91, 0.90, 0.87), roughness=0.68)
    b.mat("ceil", (0.94, 0.94, 0.94), roughness=0.75)
    oak = b.mat("oak", (0.62, 0.45, 0.27), roughness=0.42, image=oak_img)
    board = b.mat("board", (0.09, 0.28, 0.18), roughness=0.62)
    screen = b.mat("screen", (0.94, 0.97, 1.0), roughness=0.22, emission=(0.75, 0.88, 1.0), emission_strength=0.9)
    navy = b.mat("navy", (0.12, 0.26, 0.52), roughness=0.58)
    metal = b.mat("metal", (0.22, 0.24, 0.28), roughness=0.38, metallic=0.75)
    led = b.mat("led", (1.0, 0.98, 0.92), roughness=0.2, emission=(1.0, 0.98, 0.92), emission_strength=1.7)

    b.build_shell(20.0, 16.0, 5.4)
    # Front Raised Stage + Lectern Podium + Chalkboard + Projection Screen
    add_box(oak, (0, 6.2, 0.16), (17.5, 2.8, 0.32))
    add_box(oak, (-2.8, 5.4, 0.72), (1.3, 0.75, 1.12), bevel=0.02)
    add_box(board, (-3.6, 7.82, 2.35), (6.6, 0.08, 1.65))
    add_box(metal, (3.8, 7.82, 2.45), (5.8, 0.08, 2.55))
    add_box(screen, (3.8, 7.75, 2.45), (5.5, 0.03, 2.35))
    # 5 Stepped Amphitheater Tiers (split left/right by 2.4m central aisle)
    for r in range(5):
        tier_h = 0.22 * (r + 1)
        ty = 2.6 - r * 1.95
        add_box(oak, (-5.5, ty, tier_h * 0.5), (7.6, 1.85, tier_h))
        add_box(oak, (5.5, ty, tier_h * 0.5), (7.6, 1.85, tier_h))
        # Continuous lecture desk + 6 navy seats per wing
        for sx in (-5.5, 5.5):
            add_box(oak, (sx, ty + 0.52, tier_h + 0.74), (7.2, 0.48, 0.06))
            add_box(metal, (sx, ty + 0.52, tier_h + 0.37), (7.0, 0.08, 0.74))
            for k in range(6):
                cx = sx - 2.95 + k * 1.18
                add_box(navy, (cx, ty - 0.18, tier_h + 0.44), (0.50, 0.46, 0.08))
                add_box(navy, (cx, ty - 0.38, tier_h + 0.74), (0.50, 0.08, 0.52))
    # Ceiling linear lights
    for lx in (-5.5, 0.0, 5.5):
        for ly in (-4.0, 0.5, 5.0):
            add_box(led, (lx, ly, 5.32), (3.4, 0.42, 0.05))
    b.finalize_and_export("gba-university-hall.glb")


# 4. Civic Service & Bank Hall (政务服务中心 & 银行大厅)
def build_civic_hall():
    clear_scene()
    b = BatchBuilder(ceil_z=4.8)
    marble = make_tile_img("civ_marble", (0.88, 0.89, 0.91), (0.83, 0.85, 0.88), (0.66, 0.69, 0.73))
    b.mat("floor", (0.86, 0.88, 0.90), roughness=0.22, image=marble)
    b.mat("wall", (0.93, 0.94, 0.96), roughness=0.62)
    b.mat("ceil", (0.95, 0.96, 0.98), roughness=0.72)
    blue = b.mat("blue", (0.08, 0.34, 0.68), roughness=0.35, metallic=0.15)
    white = b.mat("white", (0.95, 0.96, 0.98), roughness=0.32)
    glass = b.mat("glass", (0.72, 0.88, 0.96), roughness=0.08, metallic=0.1, alpha=0.35)
    steel = b.mat("steel", (0.74, 0.78, 0.82), roughness=0.26, metallic=0.82)
    screen = b.mat("screen", (0.08, 0.55, 0.88), roughness=0.18, emission=(0.12, 0.65, 0.98), emission_strength=1.4)
    green = b.mat("green", (0.16, 0.52, 0.24), roughness=0.65)
    led = b.mat("led", (0.96, 0.99, 1.0), roughness=0.2, emission=(0.96, 0.99, 1.0), emission_strength=1.8)

    b.build_shell(20.0, 14.0, 4.8)
    # 6 Service Windows along Rear Wall
    add_box(white, (0, 4.6, 0.52), (16.4, 0.95, 1.04), bevel=0.03)
    add_box(blue, (0, 4.10, 0.52), (16.4, 0.06, 0.42))
    add_box(blue, (0, 4.6, 3.25), (16.6, 0.24, 0.62))
    for i in range(7):
        gx = -7.8 + i * 2.6
        add_box(steel, (gx, 4.6, 1.95), (0.08, 0.08, 1.9))
        if i < 6:
            add_box(glass, (gx + 1.3, 4.6, 1.95), (2.48, 0.04, 1.75))
            add_box(screen, (gx + 1.3, 4.46, 3.25), (0.72, 0.04, 0.34))
    # Queue Display Screen on East Wall
    add_box(blue, (9.82, 1.2, 2.6), (0.12, 4.2, 1.65))
    add_box(screen, (9.74, 1.2, 2.6), (0.04, 3.9, 1.45))
    # 3 Self-Service E-Gov / ATM Kiosks on West Wall
    for ky in (-2.2, 0.2, 2.6):
        add_box(blue, (-9.2, ky, 1.05), (0.78, 0.95, 2.1))
        add_box(screen, (-8.78, ky, 1.35), (0.04, 0.56, 0.44))
    # 3 Rows of Stainless Waiting Benches (clear central aisle)
    for by in (-2.6, -0.6, 1.4):
        for sx in (-4.4, 4.4):
            add_box(steel, (sx, by, 0.44), (4.6, 0.55, 0.08))
            add_box(blue, (sx, by - 0.24, 0.74), (4.5, 0.08, 0.48))
    # Potted decorative indoor trees
    for px, py in ((-7.2, 4.4), (7.2, 4.4), (-7.2, -4.8), (7.2, -4.8)):
        add_cyl(white, (px, py, 0.35), 0.34, 0.70, segs=16)
        add_sphere(green, (px, py, 1.35), (0.58, 0.58, 0.78))
    for lx in (-5.5, 0.0, 5.5):
        for ly in (-3.0, 2.0):
            add_box(led, (lx, ly, 4.72), (3.0, 0.55, 0.05))
    b.finalize_and_export("gba-civic-hall.glb")


# 5. 119 Fire Station (119 消防特勤站车库与接警室)
def build_fire_station():
    clear_scene()
    b = BatchBuilder(ceil_z=5.6)
    epoxy = make_tile_img("fire_floor", (0.36, 0.39, 0.43), (0.33, 0.36, 0.40), (0.26, 0.28, 0.31), cells=6)
    b.mat("floor", (0.35, 0.38, 0.42), roughness=0.35, image=epoxy)
    b.mat("wall", (0.86, 0.87, 0.89), roughness=0.65)
    b.mat("ceil", (0.80, 0.82, 0.85), roughness=0.72)
    fire_red = b.mat("fire_red", (0.78, 0.08, 0.08), roughness=0.25, metallic=0.25)
    yellow = b.mat("yellow", (0.94, 0.76, 0.12), roughness=0.45)
    steel = b.mat("steel", (0.74, 0.78, 0.82), roughness=0.25, metallic=0.86)
    brass = b.mat("brass", (0.88, 0.68, 0.20), roughness=0.20, metallic=0.92)
    dark = b.mat("dark", (0.10, 0.11, 0.13), roughness=0.65)
    glass = b.mat("glass", (0.22, 0.34, 0.46), roughness=0.12, metallic=0.35)
    beacon = b.mat("beacon", (0.98, 0.18, 0.12), roughness=0.15, emission=(1.0, 0.20, 0.12), emission_strength=2.0)
    screen = b.mat("screen", (0.12, 0.55, 0.92), roughness=0.18, emission=(0.15, 0.65, 1.0), emission_strength=1.5)
    led = b.mat("led", (0.98, 0.99, 1.0), roughness=0.2, emission=(0.98, 0.99, 1.0), emission_strength=1.8)

    b.build_shell(22.0, 16.0, 5.6)
    # Red 119 header wall stripe + yellow safety bay markings
    add_box(fire_red, (0, 7.86, 4.4), (21.6, 0.10, 0.75))
    for bx in (-5.2, 2.2):
        add_box(yellow, (bx - 2.1, 1.0, 0.02), (0.14, 9.6, 0.02))
        add_box(yellow, (bx + 2.1, 1.0, 0.02), (0.14, 9.6, 0.02))
        # Detailed 3D 119 Fire Truck in each bay
        add_box(fire_red, (bx, 1.5, 1.55), (2.45, 7.8, 2.15), bevel=0.06)
        add_box(steel, (bx, 2.4, 1.45), (2.52, 4.6, 1.35))  # side roller shutters
        add_box(glass, (bx, -2.42, 1.85), (2.22, 0.10, 0.85))  # cab windshield
        add_box(steel, (bx, -2.45, 0.95), (1.85, 0.12, 0.48))  # chrome grille
        add_box(beacon, (bx, -1.6, 2.75), (1.45, 0.26, 0.22))  # roof emergency lightbar
        # Extendable aluminum aerial ladder on roof
        add_box(steel, (bx - 0.36, 2.0, 2.85), (0.10, 6.4, 0.26))
        add_box(steel, (bx + 0.36, 2.0, 2.85), (0.10, 6.4, 0.26))
        for rung in range(12):
            add_box(steel, (bx, -0.8 + rung * 0.52, 2.85), (0.72, 0.06, 0.06))
        # 6 Tires
        for wy in (-1.5, 2.2, 3.6):
            for wx in (-1.22, 1.22):
                add_cyl(dark, (bx + wx, wy, 0.54), 0.54, 0.34, segs=18, rot_y=math.pi / 2)
    # East Wing: 119 Dispatch Office + Turnout Gear Lockers + Brass Fireman Pole
    add_box(steel, (8.4, 2.5, 0.52), (3.4, 1.2, 1.04))
    add_box(screen, (8.4, 7.75, 2.4), (3.6, 0.06, 1.7))
    add_cyl(brass, (7.6, -3.5, 2.8), 0.075, 5.5, segs=16)
    for ly in (-1.5, 0.0, 1.5, 3.0):
        add_box(fire_red, (10.55, ly, 1.1), (0.72, 1.15, 2.2))
        add_box(yellow, (10.16, ly, 1.25), (0.04, 0.85, 0.18))
    for lx in (-6.0, 0.0, 6.0):
        for ly in (-3.5, 2.5):
            add_box(led, (lx, ly, 5.52), (3.6, 0.5, 0.06))
    b.finalize_and_export("gba-fire-station.glb")


# 6. Library & Museum (湾区现代图书馆 & 非遗博物馆展厅)
def build_library_museum():
    clear_scene()
    b = BatchBuilder(ceil_z=5.6)
    oak_img = make_wood_img("lib_oak", (0.58, 0.42, 0.26), (0.42, 0.28, 0.16))
    books_img = make_books_img("lib_books")
    b.mat("floor", (0.58, 0.42, 0.26), roughness=0.40, image=oak_img)
    b.mat("wall", (0.92, 0.90, 0.86), roughness=0.65)
    b.mat("ceil", (0.94, 0.93, 0.90), roughness=0.72)
    mahog = b.mat("mahog", (0.30, 0.17, 0.10), roughness=0.42)
    books = b.mat("books", (0.70, 0.55, 0.42), roughness=0.75, image=books_img)
    glass = b.mat("glass", (0.82, 0.92, 0.98), roughness=0.06, metallic=0.1, alpha=0.32)
    gold = b.mat("gold", (0.88, 0.70, 0.24), roughness=0.24, metallic=0.88)
    porcelain = b.mat("porcelain", (0.92, 0.95, 0.98), roughness=0.18, metallic=0.05)
    emerald = b.mat("emerald", (0.10, 0.48, 0.34), roughness=0.35)
    led = b.mat("led", (1.0, 0.96, 0.86), roughness=0.2, emission=(1.0, 0.95, 0.84), emission_strength=1.6)

    b.build_shell(20.0, 15.0, 5.6)
    # Towering Full-Wall Bookshelves on West, East & Rear Walls
    for sx in (-9.55, 9.55):
        add_box(mahog, (sx, 0.5, 2.1), (0.65, 12.6, 4.2))
        add_box(books, (sx + (0.34 if sx < 0 else -0.34), 0.5, 2.1), (0.06, 12.1, 3.8))
    add_box(mahog, (0, 7.15, 2.1), (13.6, 0.65, 4.2))
    add_box(books, (0, 6.80, 2.1), (13.0, 0.06, 3.8))
    # 4 Illuminated Museum Display Cases (Lingnan Heritage Porcelain & Gold Relics)
    for mx, my in ((-3.6, 3.6), (3.6, 3.6), (-3.6, -1.2), (3.6, -1.2)):
        add_box(mahog, (mx, my, 0.52), (1.35, 1.35, 1.04))
        add_box(glass, (mx, my, 1.56), (1.28, 1.28, 1.04))
        add_box(led, (mx, my, 2.06), (1.05, 1.05, 0.04))
        if mx < 0:
            add_cyl(porcelain, (mx, my, 1.38), 0.22, 0.62, segs=20, r2=0.12)
        else:
            add_sphere(gold, (mx, my, 1.42), (0.28, 0.28, 0.34))
    # 2 Reading Tables with Green Banker Lamps
    for ty in (1.2, -3.6):
        add_box(mahog, (0, ty, 0.40), (3.2, 1.25, 0.80))
        add_box(emerald, (-0.8, ty, 0.96), (0.34, 0.22, 0.16))
        add_box(emerald, (0.8, ty, 0.96), (0.34, 0.22, 0.16))
    for lx in (-5.5, 0.0, 5.5):
        for ly in (-3.5, 2.5):
            add_box(led, (lx, ly, 5.52), (2.8, 0.55, 0.05))
    b.finalize_and_export("gba-library-museum.glb")


# 7. Border Port Immigration & Customs Hall (深港/珠澳口岸通关大厅)
def build_border_port():
    clear_scene()
    b = BatchBuilder(ceil_z=5.0)
    stone = make_tile_img("prt_stone", (0.84, 0.86, 0.88), (0.79, 0.81, 0.84), (0.60, 0.63, 0.67))
    b.mat("floor", (0.82, 0.84, 0.86), roughness=0.25, image=stone)
    b.mat("wall", (0.90, 0.92, 0.95), roughness=0.60)
    b.mat("ceil", (0.93, 0.95, 0.97), roughness=0.70)
    steel = b.mat("steel", (0.74, 0.78, 0.82), roughness=0.24, metallic=0.86)
    navy = b.mat("navy", (0.06, 0.22, 0.44), roughness=0.35, metallic=0.2)
    glass = b.mat("glass", (0.74, 0.88, 0.96), roughness=0.08, metallic=0.1, alpha=0.36)
    green_led = b.mat("green_led", (0.14, 0.92, 0.45), roughness=0.15, emission=(0.14, 0.95, 0.45), emission_strength=2.0)
    sign_blue = b.mat("sign_blue", (0.08, 0.42, 0.82), roughness=0.20, emission=(0.12, 0.52, 0.95), emission_strength=1.4)
    dark = b.mat("dark", (0.14, 0.16, 0.19), roughness=0.55)
    led = b.mat("led", (0.95, 0.98, 1.0), roughness=0.2, emission=(0.95, 0.98, 1.0), emission_strength=1.8)

    b.build_shell(22.0, 14.0, 5.0)
    # Suspended Directional Signboard ("深港/珠澳口岸出入境通关 · e-道")
    add_box(navy, (0, 2.2, 4.05), (14.5, 0.22, 0.72))
    add_box(sign_blue, (0, 2.06, 4.05), (13.8, 0.04, 0.56))
    # 6 Automated e-Channel Biometric Gates across center concourse
    for i in range(7):
        gx = -6.0 + i * 2.0
        add_box(steel, (gx, 1.6, 0.55), (0.34, 2.2, 1.10), bevel=0.02)
        add_box(green_led, (gx, 0.48, 0.95), (0.24, 0.04, 0.16))
        if i < 6:
            add_box(glass, (gx + 1.0, 1.6, 0.65), (1.52, 0.05, 0.78))
    # 2 Glass-Fronted Immigration Officer Inspection Booths (West & East Wings)
    for bx in (-8.8, 8.8):
        add_box(navy, (bx, 2.0, 0.55), (2.4, 2.2, 1.10))
        add_box(glass, (bx, 2.0, 1.85), (2.3, 2.1, 1.50))
        add_box(steel, (bx, 2.0, 2.66), (2.45, 2.25, 0.12))
    # Customs X-Ray Luggage Scanner Conveyor on Rear-Right
    add_box(dark, (5.5, 5.0, 0.48), (4.6, 1.1, 0.16))
    add_box(steel, (5.5, 5.0, 0.95), (1.8, 1.25, 1.15))
    add_box(navy, (-5.5, 5.0, 0.48), (4.4, 1.15, 0.96))  # Customs inspection table
    for lx in (-6.5, 0.0, 6.5):
        for ly in (-3.2, 2.6):
            add_box(led, (lx, ly, 4.92), (3.4, 0.5, 0.05))
    b.finalize_and_export("gba-border-port.glb")


if __name__ == "__main__":
    build_police_station()
    build_courthouse()
    build_university_hall()
    build_civic_hall()
    build_fire_station()
    build_library_museum()
    build_border_port()
    print("ALL 7 GBA CIVIC INTERIOR GLBS BUILT SUCCESSFULLY!")
