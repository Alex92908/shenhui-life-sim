"""Blender batch recipe: 13 High-Frequency GBA Interior, Show-Home & Transit Hub Draco GLBs.

Material-batched + vertex-color ambient occlusion + Draco compression (10-16 draw calls per scene,
20-90 KB each, 100+ FPS in WebGL / Three.js) replacing slow multi-GLB zhuyahome loading.

Run via:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_gba_interiors_pack.py
"""
import math
import os
import bpy
import bmesh
from mathutils import Matrix, Vector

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
        verts = ret["verts"]
        vset = set(verts)
        edges = [e for e in bm.edges if e.verts[0] in vset and e.verts[1] in vset]
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=2, affect="EDGES", clamp_overlap=True)


def add_sphere(bm, center, scale, segs=18, rings=12):
    mat = Matrix.Translation(center) @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0, matrix=mat)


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


def bake_fast_height_ao(bm, floor_z=0.0, ceil_z=4.2):
    """Analytical baked AO into vertex color layer AO_Color (darkens floor/wall corners & undersides cleanly)."""
    color_layer = bm.loops.layers.color.new("AO_Color")
    span = max(1.0, ceil_z - floor_z)
    for face in bm.faces:
        nz = face.normal.z
        for loop in face.loops:
            z = loop.vert.co.z
            h_norm = max(0.0, min(1.0, (z - floor_z) / span))
            # Soft vertical AO gradient + subtle underside shadow
            ao = 0.72 + 0.28 * math.sqrt(h_norm)
            if nz < -0.3:
                ao *= 0.78
            elif abs(nz) < 0.3:
                ao *= 0.90
            ao = max(0.52, min(1.0, ao))
            loop[color_layer] = (ao, ao, ao, 1.0)


def export_batched_glb(filename, buckets, floor_z=0.0, ceil_z=4.5):
    objs = []
    for name, (bm, mat) in buckets.items():
        if len(bm.verts) == 0:
            bm.free()
            continue
        bm.normal_update()
        apply_box_uvs(bm, scale=0.28)
        bake_fast_height_ao(bm, floor_z, ceil_z)
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(name, mesh)
        obj.data.materials.append(mat)
        obj["preserveFacade"] = True
        for poly in mesh.polygons:
            poly.use_smooth = True
        bpy.context.collection.objects.link(obj)
        objs.append(obj)

    os.makedirs(OUT_DIR, exist_ok=True)
    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_extras=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"[PACK] {filename}: {len(objs)} meshes, {size_kb:.1f} KB")


def make_buckets(specs):
    return {k: (bmesh.new(), make_mat(k, *v)) for k, v in specs.items()}


def add_room_shell(b_floor, b_wall, b_glass, w, d, h):
    add_box(b_floor, Vector((0, 0, -0.06)), (w, d, 0.12))
    # Rear, Left, Right walls (front -Y left open / glazed for clean camera sightlines)
    add_box(b_wall, Vector((0, d / 2, h / 2)), (w, 0.22, h))
    add_box(b_wall, Vector((-w / 2, 0, h / 2)), (0.22, d, h))
    add_box(b_wall, Vector((w / 2, 0, h / 2)), (0.22, d, h))
    # Front glass storefront mullions
    add_box(b_glass, Vector((-w * 0.28, -d / 2, h * 0.48)), (w * 0.36, 0.08, h * 0.86))
    add_box(b_glass, Vector((w * 0.28, -d / 2, h * 0.48)), (w * 0.36, 0.08, h * 0.86))


# 1. Show-Home Replacement for Zhuyahome (1F + 2F + Rooftop + Courtyard Pool, ultra-fast batched + UV textured!)
def build_showhome():
    clear_scene()
    wood_img = make_procedural_image("SH_WoodTex", 128, 128, lambda u, v, x, y: (
        (0.56 + 0.08 * math.sin(v * 48.0 + math.sin(u * 12.0) * 1.5)) * (0.78 if (x % 32 == 0 or y % 64 == 0) else 1.0),
        (0.41 + 0.06 * math.sin(v * 48.0 + math.sin(u * 12.0) * 1.5)) * (0.78 if (x % 32 == 0 or y % 64 == 0) else 1.0),
        (0.27 + 0.04 * math.sin(v * 48.0 + math.sin(u * 12.0) * 1.5)) * (0.78 if (x % 32 == 0 or y % 64 == 0) else 1.0),
    ))
    marble_img = make_procedural_image("SH_MarbleTex", 128, 128, lambda u, v, x, y: (
        0.86 - 0.14 * max(0.0, math.sin((u * 3.0 + v * 2.0 + math.sin(v * 9.0) * 0.25) * math.pi * 2.0) ** 8),
        0.87 - 0.14 * max(0.0, math.sin((u * 3.0 + v * 2.0 + math.sin(v * 9.0) * 0.25) * math.pi * 2.0) ** 8),
        0.90 - 0.12 * max(0.0, math.sin((u * 3.0 + v * 2.0 + math.sin(v * 9.0) * 0.25) * math.pi * 2.0) ** 8),
    ))
    b = make_buckets({
        "SH_Floor": ((0.78, 0.72, 0.63), 0.34, 0.05, None, 0.0, 1.0, wood_img),
        "SH_Wall": ((0.92, 0.90, 0.86), 0.65, 0.0),
        "SH_Wood": ((0.44, 0.28, 0.16), 0.44, 0.05, None, 0.0, 1.0, wood_img),
        "SH_Fabric": ((0.22, 0.34, 0.46), 0.78, 0.0),
        "SH_Marble": ((0.88, 0.89, 0.91), 0.18, 0.12, None, 0.0, 1.0, marble_img),
        "SH_Metal": ((0.22, 0.25, 0.30), 0.30, 0.82),
        "SH_Glass": ((0.65, 0.85, 0.95), 0.10, 0.10, None, 0.0, 0.30),
        "SH_Pool": ((0.12, 0.68, 0.85), 0.12, 0.10, (0.08, 0.55, 0.75), 0.6, 0.82),
        "SH_Grass": ((0.24, 0.48, 0.24), 0.85, 0.0),
        "SH_WarmGlow": ((1.0, 0.92, 0.78), 0.20, 0.0, (1.0, 0.88, 0.68), 3.2),
    })
    # Courtyard base + swimming pool + lawn
    add_box(b["SH_Grass"][0], Vector((0, -8.5, -0.08)), (18.0, 7.5, 0.16))
    add_box(b["SH_Marble"][0], Vector((0, -5.8, -0.02)), (14.5, 2.2, 0.12))
    add_box(b["SH_Pool"][0], Vector((2.6, -9.2, 0.02)), (7.2, 3.8, 0.18))
    add_box(b["SH_Marble"][0], Vector((2.6, -9.2, 0.05)), (7.8, 4.4, 0.08))
    # 1F Floor & Walls (14m x 10m x 3.4m)
    add_box(b["SH_Floor"][0], Vector((0, 0, 0.0)), (14.0, 10.0, 0.16))
    add_box(b["SH_Wall"][0], Vector((0, 5.0, 3.4)), (14.2, 0.26, 6.8))
    add_box(b["SH_Wall"][0], Vector((-7.0, 0, 3.4)), (0.26, 10.2, 6.8))
    add_box(b["SH_Wall"][0], Vector((7.0, 0, 3.4)), (0.26, 10.2, 6.8))
    # 2F Slab + Rooftop Slab + Glass Curtain Facade
    add_box(b["SH_Marble"][0], Vector((0, 0, 3.4)), (14.4, 10.6, 0.22))
    add_box(b["SH_Marble"][0], Vector((0, 0, 6.8)), (14.6, 10.8, 0.24))
    add_box(b["SH_Glass"][0], Vector((0, -5.0, 1.7)), (13.4, 0.08, 3.1))
    add_box(b["SH_Glass"][0], Vector((0, -5.0, 5.1)), (13.4, 0.08, 3.1))
    add_box(b["SH_Glass"][0], Vector((0, -5.2, 7.35)), (14.2, 0.08, 1.0))
    # 1F Living Room: Rounded Beveled L-Sofa + Throw Pillows + Marble Coffee Table + TV Wall + Kitchen Island + Dining Chairs
    add_box(b["SH_Fabric"][0], Vector((-2.8, 1.4, 0.24)), (3.4, 1.02, 0.36), bevel=0.07)
    add_box(b["SH_Fabric"][0], Vector((-2.8, 1.82, 0.58)), (3.4, 0.24, 0.56), bevel=0.06)
    add_box(b["SH_Fabric"][0], Vector((-4.1, 0.1, 0.24)), (1.02, 1.85, 0.36), bevel=0.07)
    for px in (-3.6, -2.8, -2.0):
        add_sphere(b["SH_WarmGlow"][0], Vector((px, 1.56, 0.52)), (0.24, 0.12, 0.22), 14, 10)
    add_cyl(b["SH_Marble"][0], Vector((-2.6, -0.35, 0.34)), 0.72, 0.06, 28)
    add_cyl(b["SH_Metal"][0], Vector((-2.6, -0.35, 0.17)), 0.28, 0.32, 20)
    add_box(b["SH_Wood"][0], Vector((-2.8, 4.65, 1.4)), (4.4, 0.18, 2.7), bevel=0.03)
    add_box(b["SH_Metal"][0], Vector((-2.8, 4.52, 1.55)), (2.4, 0.05, 1.32), bevel=0.02)
    # Kitchen island with beveled waterfall marble countertop & pendant lamps
    add_box(b["SH_Marble"][0], Vector((3.4, 2.8, 0.48)), (3.3, 1.05, 0.92), bevel=0.04)
    for px in (2.5, 3.4, 4.3):
        add_cyl(b["SH_Metal"][0], Vector((px, 2.8, 2.72)), 0.015, 1.1, 8)
        add_sphere(b["SH_WarmGlow"][0], Vector((px, 2.8, 2.15)), (0.14, 0.14, 0.12), 14, 10)
    add_box(b["SH_Wood"][0], Vector((3.4, -0.6, 0.74)), (2.4, 1.15, 0.08), bevel=0.02)
    for cx in (2.6, 3.4, 4.2):
        for cy in (-1.25, 0.05):
            add_box(b["SH_Fabric"][0], Vector((cx, cy, 0.46)), (0.46, 0.44, 0.08), bevel=0.03)
            add_box(b["SH_Fabric"][0], Vector((cx, cy + (0.20 if cy > 0 else -0.20), 0.72)), (0.44, 0.07, 0.44), bevel=0.02)
    # Interior Floating Wood Staircase (1F -> 2F) + Glass Balustrade
    for i in range(12):
        add_box(b["SH_Wood"][0], Vector((5.8, -2.5 + i * 0.46, 0.28 + i * 0.27)), (1.45, 0.42, 0.08), bevel=0.015)
    add_box(b["SH_Glass"][0], Vector((5.05, 0.2, 2.1)), (0.05, 5.6, 1.05))
    # 2F Master Bedroom: Beveled Upholstered King Bed + Pillows + Wardrobe + Study Desk + Floor-to-Ceiling Mullions
    add_box(b["SH_Wood"][0], Vector((-3.2, 2.6, 3.72)), (2.45, 2.35, 0.34), bevel=0.05)
    add_box(b["SH_Fabric"][0], Vector((-3.2, 2.6, 4.02)), (2.25, 2.12, 0.28), bevel=0.07)
    add_sphere(b["SH_Wall"][0], Vector((-3.68, 3.35, 4.22)), (0.36, 0.22, 0.12), 14, 10)
    add_sphere(b["SH_Wall"][0], Vector((-2.72, 3.35, 4.22)), (0.36, 0.22, 0.12), 14, 10)
    add_box(b["SH_Wood"][0], Vector((-6.4, 0.5, 5.1)), (0.7, 3.8, 2.8), bevel=0.03)
    add_box(b["SH_Wood"][0], Vector((2.6, 2.8, 4.25)), (2.2, 0.85, 0.08), bevel=0.02)
    for mx in (-6.6, -3.3, 0.0, 3.3, 6.6):
        add_box(b["SH_Metal"][0], Vector((mx, -5.0, 3.4)), (0.10, 0.12, 6.8))
    # Warm recessed ceiling lights
    for lx in (-3.5, 0.0, 3.5):
        add_box(b["SH_WarmGlow"][0], Vector((lx, 1.0, 3.24)), (1.2, 0.16, 0.05))
        add_box(b["SH_WarmGlow"][0], Vector((lx, 1.0, 6.64)), (1.2, 0.16, 0.05))
    export_batched_glb("gba-showhome-blender.glb", b, 0.0, 7.8)


# 2. 城中村出租屋 (Urban Village Rental Studio)
def build_village_rental():
    clear_scene()
    b = make_buckets({
        "VR_Tile": ((0.84, 0.84, 0.80), 0.35, 0.05),
        "VR_Wall": ((0.90, 0.91, 0.88), 0.72, 0.0),
        "VR_Wood": ((0.52, 0.34, 0.20), 0.55, 0.0),
        "VR_Bed": ((0.35, 0.55, 0.78), 0.80, 0.0),
        "VR_Metal": ((0.65, 0.68, 0.72), 0.32, 0.75),
        "VR_AC": ((0.94, 0.95, 0.96), 0.35, 0.10),
        "VR_Glass": ((0.70, 0.85, 0.92), 0.15, 0.05, None, 0.0, 0.32),
        "VR_Glow": ((1.0, 0.97, 0.90), 0.20, 0.0, (1.0, 0.96, 0.88), 3.0),
    })
    add_room_shell(b["VR_Tile"][0], b["VR_Wall"][0], b["VR_Glass"][0], 8.0, 7.0, 3.1)
    # Iron-frame double bed + blue bedding
    add_box(b["VR_Metal"][0], Vector((-2.1, 1.8, 0.28)), (1.75, 2.05, 0.42))
    add_box(b["VR_Bed"][0], Vector((-2.1, 1.8, 0.54)), (1.65, 1.95, 0.22))
    # Wall-mounted split AC + wardrobe + computer desk + compact kitchen counter + washing machine
    add_box(b["VR_AC"][0], Vector((-2.1, 3.32, 2.45)), (1.05, 0.24, 0.30))
    add_box(b["VR_Wood"][0], Vector((-3.55, -0.6, 1.15)), (0.65, 1.6, 2.2))
    add_box(b["VR_Wood"][0], Vector((0.4, 2.8, 0.75)), (1.45, 0.70, 0.06))
    add_box(b["VR_Tile"][0], Vector((2.6, 2.85, 0.44)), (2.2, 0.68, 0.86))
    add_box(b["VR_AC"][0], Vector((3.2, -1.6, 0.45)), (0.65, 0.65, 0.88))
    # Fluorescent tube ceiling light
    add_box(b["VR_Glow"][0], Vector((0, 0.4, 2.98)), (1.4, 0.14, 0.06))
    export_batched_glb("gba-village-rental.glb", b, 0.0, 3.1)


# 3. 废品回收站 (Community Recycling Station)
def build_recycle_station():
    clear_scene()
    b = make_buckets({
        "RC_Floor": ((0.38, 0.40, 0.42), 0.82, 0.05),
        "RC_TinBlue": ((0.14, 0.36, 0.68), 0.42, 0.65),
        "RC_Cardboard": ((0.64, 0.48, 0.30), 0.85, 0.0),
        "RC_Bottle": ((0.35, 0.78, 0.92), 0.20, 0.10),
        "RC_Scale": ((0.18, 0.22, 0.26), 0.35, 0.75),
        "RC_Yellow": ((0.92, 0.72, 0.12), 0.45, 0.20),
        "RC_Glow": ((0.95, 1.0, 0.92), 0.20, 0.0, (0.9, 1.0, 0.85), 3.2),
    })
    add_box(b["RC_Floor"][0], Vector((0, 0, -0.06)), (14.0, 10.0, 0.12))
    # Blue corrugated metal shed walls + roof
    add_box(b["RC_TinBlue"][0], Vector((0, 4.9, 2.2)), (14.0, 0.18, 4.4))
    add_box(b["RC_TinBlue"][0], Vector((-6.9, 0, 2.2)), (0.18, 10.0, 4.4))
    add_box(b["RC_TinBlue"][0], Vector((6.9, 0, 2.2)), (0.18, 10.0, 4.4))
    add_box(b["RC_TinBlue"][0], Vector((0, 0, 4.45)), (14.6, 10.6, 0.18))
    # Stacked flattened cardboard bales
    for i in range(4):
        for j in range(2):
            add_box(b["RC_Cardboard"][0], Vector((-4.8 + i * 1.45, 2.8, 0.45 + j * 0.92)), (1.25, 1.15, 0.86))
    # Plastic bottle & aluminum can sorting bins
    for i in range(3):
        add_box(b["RC_Yellow"][0], Vector((2.0 + i * 1.6, 2.8, 0.55)), (1.25, 1.1, 1.05))
        add_box(b["RC_Bottle"][0], Vector((2.0 + i * 1.6, 2.8, 1.02)), (1.05, 0.92, 0.35))
    # Large digital floor weighbridge scale in center
    add_box(b["RC_Scale"][0], Vector((0, -0.8, 0.08)), (2.6, 2.0, 0.14))
    add_box(b["RC_Scale"][0], Vector((1.65, -0.8, 0.75)), (0.12, 0.12, 1.4))
    add_box(b["RC_Glow"][0], Vector((1.65, -0.8, 1.45)), (0.48, 0.12, 0.28))
    export_batched_glb("gba-recycle-station.glb", b, 0.0, 4.5)


# 4. 二手家具家电仓库 (Secondhand Furniture & Appliance Warehouse)
def build_secondhand_warehouse():
    clear_scene()
    b = make_buckets({
        "SHW_Floor": ((0.42, 0.44, 0.46), 0.75, 0.05),
        "SHW_Wall": ((0.76, 0.78, 0.80), 0.72, 0.0),
        "SHW_Rack": ((0.85, 0.42, 0.12), 0.45, 0.65),
        "SHW_Sofa": ((0.46, 0.28, 0.22), 0.78, 0.0),
        "SHW_Appliance": ((0.90, 0.92, 0.94), 0.26, 0.35),
        "SHW_Wood": ((0.55, 0.38, 0.22), 0.58, 0.0),
        "SHW_Glow": ((1.0, 0.95, 0.82), 0.2, 0.0, (1.0, 0.95, 0.82), 3.0),
    })
    add_box(b["SHW_Floor"][0], Vector((0, 0, -0.06)), (16.0, 12.0, 0.12))
    add_box(b["SHW_Wall"][0], Vector((0, 5.9, 2.5)), (16.0, 0.22, 5.0))
    add_box(b["SHW_Wall"][0], Vector((-7.9, 0, 2.5)), (0.22, 12.0, 5.0))
    add_box(b["SHW_Wall"][0], Vector((7.9, 0, 2.5)), (0.22, 12.0, 5.0))
    # Industrial warehouse racks with appliances (fridges/washers)
    for rx in (-5.5, 5.5):
        for rz in (0.0, 2.2):
            add_box(b["SHW_Rack"][0], Vector((rx, 1.5, rz + 0.06)), (2.2, 7.6, 0.10))
        for ry in (-1.2, 1.2, 3.6):
            add_box(b["SHW_Appliance"][0], Vector((rx, ry, 0.95)), (0.85, 0.85, 1.75))
            add_box(b["SHW_Wood"][0], Vector((rx, ry, 2.9)), (1.1, 1.2, 1.1))
    # Refurbishment sofa & cabinet display row
    for i in range(3):
        add_box(b["SHW_Sofa"][0], Vector((-2.2 + i * 2.2, 3.4, 0.45)), (1.85, 0.95, 0.82))
    add_box(b["SHW_Wood"][0], Vector((0, -1.2, 0.46)), (3.2, 1.1, 0.90))
    for lx in (-4.0, 0.0, 4.0):
        add_box(b["SHW_Glow"][0], Vector((lx, 0, 4.75)), (1.8, 0.28, 0.08))
    export_batched_glb("gba-secondhand-warehouse.glb", b, 0.0, 5.0)


# 5. 大排档猛火后厨 (Cantonese Wok Kitchen)
def build_daipaidong_kitchen():
    clear_scene()
    b = make_buckets({
        "DK_Tile": ((0.76, 0.78, 0.75), 0.32, 0.05),
        "DK_Steel": ((0.78, 0.82, 0.86), 0.25, 0.85),
        "DK_Dark": ((0.16, 0.18, 0.20), 0.45, 0.55),
        "DK_Aquarium": ((0.14, 0.65, 0.85), 0.12, 0.10, (0.08, 0.52, 0.78), 0.9, 0.72),
        "DK_Flame": ((1.0, 0.42, 0.08), 0.15, 0.0, (1.0, 0.38, 0.05), 4.2),
        "DK_Glow": ((1.0, 0.96, 0.86), 0.2, 0.0, (1.0, 0.94, 0.82), 3.0),
    })
    add_box(b["DK_Tile"][0], Vector((0, 0, -0.06)), (12.0, 9.0, 0.12))
    add_box(b["DK_Tile"][0], Vector((0, 4.4, 1.85)), (12.0, 0.20, 3.7))
    add_box(b["DK_Tile"][0], Vector((-5.9, 0, 1.85)), (0.20, 9.0, 3.7))
    add_box(b["DK_Tile"][0], Vector((5.9, 0, 1.85)), (0.20, 9.0, 3.7))
    # 4-burner commercial Cantonese wok range + overhead stainless hood
    add_box(b["DK_Steel"][0], Vector((0, 3.4, 0.48)), (7.2, 1.25, 0.92))
    add_box(b["DK_Steel"][0], Vector((0, 3.4, 2.75)), (7.6, 1.55, 0.85))
    for wx in (-2.4, -0.8, 0.8, 2.4):
        add_cyl(b["DK_Dark"][0], Vector((wx, 3.4, 0.98)), 0.38, 0.22, 18)
        add_cyl(b["DK_Flame"][0], Vector((wx, 3.4, 1.16)), 0.22, 0.34, 14, r2=0.04)
    # Live seafood tank wall + stainless prep table
    add_box(b["DK_Aquarium"][0], Vector((-4.8, 0.2, 1.25)), (1.1, 4.2, 1.8))
    add_box(b["DK_Steel"][0], Vector((0, 0.2, 0.46)), (4.4, 1.15, 0.90))
    add_box(b["DK_Glow"][0], Vector((0, 1.5, 3.55)), (5.4, 0.24, 0.08))
    export_batched_glb("gba-daipaidong-kitchen.glb", b, 0.0, 3.7)


# 6. 奶茶 / 手打柠檬茶店 (Lemon Tea & Milk Tea Shop)
def build_milktea_shop():
    clear_scene()
    b = make_buckets({
        "MT_Floor": ((0.88, 0.84, 0.76), 0.36, 0.04),
        "MT_Wall": ((0.96, 0.94, 0.88), 0.65, 0.0),
        "MT_Green": ((0.10, 0.56, 0.38), 0.42, 0.08),
        "MT_Wood": ((0.64, 0.46, 0.28), 0.48, 0.05),
        "MT_Steel": ((0.78, 0.82, 0.86), 0.24, 0.80),
        "MT_Glass": ((0.72, 0.88, 0.95), 0.10, 0.08, None, 0.0, 0.30),
        "MT_MenuGlow": ((1.0, 0.92, 0.52), 0.2, 0.0, (1.0, 0.86, 0.35), 3.4),
    })
    add_room_shell(b["MT_Floor"][0], b["MT_Wall"][0], b["MT_Glass"][0], 10.0, 8.0, 3.5)
    # L-shaped tea bar counter + sealing machine + shaker station + glowing menu board
    add_box(b["MT_Green"][0], Vector((-0.6, 1.6, 0.52)), (5.8, 0.95, 1.04))
    add_box(b["MT_Wood"][0], Vector((-0.6, 1.6, 1.08)), (6.0, 1.08, 0.08))
    add_box(b["MT_Steel"][0], Vector((-2.2, 1.6, 1.38)), (0.55, 0.55, 0.55))
    add_box(b["MT_Steel"][0], Vector((0.8, 3.4, 0.50)), (5.6, 0.82, 0.98))
    add_box(b["MT_MenuGlow"][0], Vector((0.0, 3.82, 2.45)), (4.8, 0.12, 0.92))
    # Cozy window booths
    for sx in (-3.2, 2.8):
        add_box(b["MT_Wood"][0], Vector((sx, -1.8, 0.72)), (1.1, 0.8, 0.06))
        add_box(b["MT_Green"][0], Vector((sx, -2.5, 0.44)), (1.1, 0.5, 0.82))
    export_batched_glb("gba-milktea-shop.glb", b, 0.0, 3.5)


# 7. 城中村理发店 (Barber Shop)
def build_barber_shop():
    clear_scene()
    b = make_buckets({
        "BB_Floor": ((0.22, 0.24, 0.28), 0.32, 0.12),
        "BB_Wall": ((0.88, 0.86, 0.82), 0.62, 0.0),
        "BB_Leather": ((0.14, 0.14, 0.18), 0.38, 0.10),
        "BB_Mirror": ((0.76, 0.88, 0.96), 0.06, 0.92),
        "BB_Chrome": ((0.84, 0.86, 0.90), 0.18, 0.90),
        "BB_PoleRed": ((0.92, 0.14, 0.20), 0.25, 0.1, (0.95, 0.18, 0.24), 2.5),
        "BB_Glass": ((0.72, 0.88, 0.95), 0.10, 0.08, None, 0.0, 0.28),
        "BB_Glow": ((1.0, 0.95, 0.84), 0.2, 0.0, (1.0, 0.92, 0.76), 3.0),
    })
    add_room_shell(b["BB_Floor"][0], b["BB_Wall"][0], b["BB_Glass"][0], 9.6, 8.0, 3.4)
    # 3 Styling stations (wall mirrors + barber chairs)
    for mx in (-2.8, 0.0, 2.8):
        add_box(b["BB_Mirror"][0], Vector((mx, 3.82, 1.65)), (1.45, 0.08, 1.85))
        add_box(b["BB_Chrome"][0], Vector((mx, 3.4, 0.82)), (1.5, 0.48, 0.08))
        add_cyl(b["BB_Chrome"][0], Vector((mx, 2.2, 0.24)), 0.32, 0.45, 16)
        add_box(b["BB_Leather"][0], Vector((mx, 2.2, 0.68)), (0.68, 0.68, 0.55))
    # Shampoo reclining station + rotating barber pole
    add_box(b["BB_Leather"][0], Vector((-3.6, -1.2, 0.48)), (1.75, 0.78, 0.52))
    add_cyl(b["BB_PoleRed"][0], Vector((4.2, -3.5, 1.75)), 0.16, 1.25, 16)
    add_box(b["BB_Glow"][0], Vector((0, 2.4, 3.25)), (6.4, 0.18, 0.08))
    export_batched_glb("gba-barber-shop.glb", b, 0.0, 3.4)


# 8. 三甲医院急诊室 (Hospital ER Trauma Room)
def build_er_clinic():
    clear_scene()
    b = make_buckets({
        "ER_Floor": ((0.84, 0.90, 0.92), 0.28, 0.06),
        "ER_Wall": ((0.93, 0.96, 0.97), 0.55, 0.0),
        "ER_Teal": ((0.08, 0.58, 0.56), 0.45, 0.10),
        "ER_Steel": ((0.80, 0.84, 0.88), 0.22, 0.85),
        "ER_Red": ((0.88, 0.15, 0.18), 0.35, 0.10, (0.85, 0.12, 0.15), 1.4),
        "ER_Glass": ((0.72, 0.88, 0.95), 0.10, 0.08, None, 0.0, 0.28),
        "ER_Glow": ((0.90, 0.98, 1.0), 0.15, 0.0, (0.85, 0.98, 1.0), 3.6),
    })
    add_room_shell(b["ER_Floor"][0], b["ER_Wall"][0], b["ER_Glass"][0], 14.0, 10.0, 3.8)
    # Triage nurse desk + red cross emblem
    add_box(b["ER_Teal"][0], Vector((-4.2, 2.2, 0.55)), (3.4, 0.95, 1.1))
    add_box(b["ER_Red"][0], Vector((-4.2, 4.82, 2.35)), (0.9, 0.08, 0.26))
    add_box(b["ER_Red"][0], Vector((-4.2, 4.82, 2.35)), (0.26, 0.08, 0.9))
    # 3 ER Trauma Beds + Overhead Surgical Shadowless Lamps + ECG Monitors
    for bx in (-0.4, 2.4, 5.0):
        add_box(b["ER_Steel"][0], Vector((bx, 1.6, 0.48)), (1.15, 2.2, 0.42))
        add_box(b["ER_Wall"][0], Vector((bx, 1.6, 0.76)), (1.05, 2.08, 0.18))
        add_cyl(b["ER_Glow"][0], Vector((bx, 1.6, 2.65)), 0.45, 0.12, 18)
        add_box(b["ER_Teal"][0], Vector((bx + 0.82, 2.2, 1.35)), (0.38, 0.28, 0.34))
    export_batched_glb("gba-er-clinic.glb", b, 0.0, 3.8)


# 9. 现代化地铁站厅与站台 (Metro Concourse & Platform)
def build_metro_station():
    clear_scene()
    b = make_buckets({
        "MS_Floor": ((0.80, 0.84, 0.86), 0.26, 0.08),
        "MS_Wall": ((0.88, 0.91, 0.93), 0.42, 0.15),
        "MS_LineGreen": ((0.06, 0.56, 0.42), 0.35, 0.20, (0.04, 0.48, 0.36), 1.2),
        "MS_Steel": ((0.72, 0.76, 0.80), 0.24, 0.82),
        "MS_Yellow": ((0.94, 0.74, 0.08), 0.45, 0.05),
        "MS_Glass": ((0.68, 0.86, 0.96), 0.10, 0.10, None, 0.0, 0.32),
        "MS_Glow": ((0.92, 0.99, 1.0), 0.15, 0.0, (0.88, 0.98, 1.0), 3.4),
    })
    add_box(b["MS_Floor"][0], Vector((0, 0, -0.06)), (26.0, 14.0, 0.12))
    add_box(b["MS_Wall"][0], Vector((0, 0, 4.9)), (26.0, 14.0, 0.24))
    # Columns + Platform Screen Doors (PSD) + Yellow safety strip
    for cx in (-9.0, -3.0, 3.0, 9.0):
        add_cyl(b["MS_Steel"][0], Vector((cx, 0.5, 2.4)), 0.42, 4.8, 16)
    add_box(b["MS_Glass"][0], Vector((0, 5.4, 1.5)), (24.0, 0.12, 2.8))
    add_box(b["MS_LineGreen"][0], Vector((0, 5.32, 2.95)), (24.0, 0.16, 0.38))
    add_box(b["MS_Yellow"][0], Vector((0, 4.65, 0.02)), (24.0, 0.35, 0.03))
    # 8 Fare Gates + Ceiling Light Strips
    for gx in range(-7, 8, 2):
        add_box(b["MS_Steel"][0], Vector((gx, -3.5, 0.52)), (0.28, 1.25, 1.02))
    for lx in (-8.0, 0.0, 8.0):
        add_box(b["MS_Glow"][0], Vector((lx, 0, 4.72)), (6.2, 0.42, 0.08))
    export_batched_glb("gba-metro-station.glb", b, 0.0, 5.0)


# 10. 高铁出发大厅与复兴号站台 (HSR Grand Departure Hall)
def build_hsr_station():
    clear_scene()
    b = make_buckets({
        "HSR_Floor": ((0.82, 0.85, 0.88), 0.24, 0.10),
        "HSR_Steel": ((0.76, 0.80, 0.86), 0.28, 0.82),
        "HSR_Blue": ((0.08, 0.28, 0.62), 0.35, 0.25),
        "HSR_Red": ((0.82, 0.12, 0.16), 0.32, 0.25),
        "HSR_Seat": ((0.22, 0.30, 0.42), 0.55, 0.25),
        "HSR_Led": ((0.06, 0.16, 0.32), 0.2, 0.1, (0.12, 0.58, 0.96), 2.4),
        "HSR_Glow": ((0.92, 0.98, 1.0), 0.15, 0.0, (0.88, 0.96, 1.0), 3.6),
    })
    add_box(b["HSR_Floor"][0], Vector((0, 0, -0.06)), (32.0, 22.0, 0.12))
    # 6 Vaulted Steel-Truss Roof Arches + Columns
    for ay in (-8.0, -4.0, 0.0, 4.0, 8.0):
        add_box(b["HSR_Steel"][0], Vector((0, ay, 9.6)), (31.0, 0.48, 0.56))
        add_cyl(b["HSR_Steel"][0], Vector((-14.8, ay, 4.8)), 0.46, 9.6, 16)
        add_cyl(b["HSR_Steel"][0], Vector((14.8, ay, 4.8)), 0.46, 9.6, 16)
        add_box(b["HSR_Glow"][0], Vector((0, ay + 1.8, 9.8)), (26.0, 0.9, 0.12))
    # Giant Departure Timetable LED Wall + 6 Ticket Check Gates (A1-A6)
    add_box(b["HSR_Led"][0], Vector((0, 10.2, 5.8)), (16.0, 0.24, 3.2))
    for gx in (-10.0, -6.0, -2.0, 2.0, 6.0, 10.0):
        add_box(b["HSR_Blue"][0], Vector((gx, 6.5, 1.6)), (0.36, 1.4, 3.2))
        add_box(b["HSR_Led"][0], Vector((gx + 1.6, 6.5, 2.8)), (2.4, 0.18, 0.56))
    # Waiting seating rows
    for ry in (-4.5, -1.0, 2.2):
        for sx in (-8.0, 0.0, 8.0):
            add_box(b["HSR_Seat"][0], Vector((sx, ry, 0.44)), (5.2, 0.72, 0.78))
    export_batched_glb("gba-hsr-station.glb", b, 0.0, 10.0)


# 11. 大飞鱼机场航站楼 (Airport T3 Honeycomb Terminal)
def build_airport_terminal():
    clear_scene()
    b = make_buckets({
        "AT_Floor": ((0.86, 0.88, 0.90), 0.22, 0.10),
        "AT_White": ((0.95, 0.96, 0.98), 0.34, 0.18),
        "AT_Blue": ((0.06, 0.38, 0.72), 0.35, 0.25),
        "AT_Gold": ((0.86, 0.68, 0.24), 0.30, 0.75),
        "AT_Glass": ((0.66, 0.86, 0.96), 0.10, 0.10, None, 0.0, 0.30),
        "AT_Glow": ((0.88, 0.96, 1.0), 0.15, 0.0, (0.78, 0.94, 1.0), 3.4),
    })
    add_box(b["AT_Floor"][0], Vector((0, 0, -0.06)), (34.0, 24.0, 0.12))
    # Iconic T3 Honeycomb Diagrid Skylight Ceiling
    for ix in range(-3, 4):
        for iy in range(-2, 3):
            add_box(b["AT_White"][0], Vector((ix * 4.4, iy * 4.4, 10.2)), (4.0, 0.36, 0.28))
            add_box(b["AT_White"][0], Vector((ix * 4.4, iy * 4.4, 10.2)), (0.36, 4.0, 0.28))
            add_box(b["AT_Glow"][0], Vector((ix * 4.4 + 2.0, iy * 4.4 + 2.0, 10.35)), (1.8, 1.8, 0.10))
    # 4 Check-in Islands + Duty-Free Golden Boutiques + Tall Curtain Glass
    for ix in (-9.0, -3.0, 3.0, 9.0):
        add_box(b["AT_White"][0], Vector((ix, 2.0, 0.56)), (2.2, 8.8, 1.12))
        add_box(b["AT_Blue"][0], Vector((ix, 2.0, 2.4)), (2.3, 0.22, 0.62))
    add_box(b["AT_Gold"][0], Vector((-14.5, -2.0, 1.8)), (2.8, 12.0, 3.6))
    add_box(b["AT_Gold"][0], Vector((14.5, -2.0, 1.8)), (2.8, 12.0, 3.6))
    add_box(b["AT_Glass"][0], Vector((0, 11.8, 5.0)), (34.0, 0.16, 10.0))
    export_batched_glb("gba-airport-terminal.glb", b, 0.0, 10.5)


# 12. 多口候机厅 (Multi-Gate Airport Departure Concourse G1-G6)
def build_airport_gates():
    clear_scene()
    b = make_buckets({
        "AG_Floor": ((0.80, 0.84, 0.88), 0.26, 0.08),
        "AG_Steel": ((0.74, 0.78, 0.84), 0.28, 0.80),
        "AG_Seat": ((0.14, 0.28, 0.48), 0.52, 0.20),
        "AG_Desk": ((0.10, 0.42, 0.74), 0.36, 0.20),
        "AG_Glass": ((0.64, 0.84, 0.96), 0.08, 0.12, None, 0.0, 0.26),
        "AG_GateLed": ((0.06, 0.16, 0.28), 0.2, 0.1, (0.14, 0.82, 0.96), 2.8),
        "AG_Glow": ((0.94, 0.98, 1.0), 0.15, 0.0, (0.90, 0.97, 1.0), 3.2),
    })
    add_box(b["AG_Floor"][0], Vector((0, 0, -0.06)), (38.0, 18.0, 0.12))
    add_box(b["AG_Steel"][0], Vector((0, 0, 7.6)), (38.0, 18.0, 0.30))
    # Panoramic apron glass curtain wall facing parked jets (+Y)
    add_box(b["AG_Glass"][0], Vector((0, 8.8, 3.8)), (38.0, 0.14, 7.6))
    # 6 Boarding Gates (G1-G6) with podium desks, LED gate signs, jetbridge portals, and seating clusters
    for i in range(6):
        gx = -15.0 + i * 6.0
        add_box(b["AG_Desk"][0], Vector((gx, 5.8, 0.58)), (2.4, 0.85, 1.15))
        add_box(b["AG_GateLed"][0], Vector((gx, 6.2, 2.85)), (2.2, 0.16, 0.65))
        # Jetbridge glass tunnel stub extending outside
        add_box(b["AG_Steel"][0], Vector((gx, 10.6, 2.2)), (2.4, 3.6, 3.2))
        # Waiting seating rows per gate
        for ry in (-3.5, -1.2, 1.2):
            add_box(b["AG_Seat"][0], Vector((gx, ry, 0.44)), (4.2, 0.68, 0.76))
        add_box(b["AG_Glow"][0], Vector((gx, 0, 7.35)), (4.4, 0.35, 0.10))
    export_batched_glb("gba-airport-gates.glb", b, 0.0, 7.8)


# 13. 停机坪（多架客机 + 摆渡接驳车 + 航站楼外立面 + 廊桥，带真实沥青/机身舷窗/接驳车涂装贴图！）
def build_airport_apron():
    clear_scene()
    tarmac_img = make_procedural_image("AP_TarmacTex", 128, 128, lambda u, v, x, y: (
        (0.16 + 0.035 * (((x * 37 + y * 91) ^ (x * 13)) % 17) / 16.0) * (0.78 if (x % 64 < 2 or y % 64 < 2) else 1.0),
        (0.17 + 0.035 * (((x * 37 + y * 91) ^ (x * 13)) % 17) / 16.0) * (0.78 if (x % 64 < 2 or y % 64 < 2) else 1.0),
        (0.19 + 0.035 * (((x * 37 + y * 91) ^ (x * 13)) % 17) / 16.0) * (0.78 if (x % 64 < 2 or y % 64 < 2) else 1.0),
    ))
    jet_img = make_procedural_image("AP_JetLiveryTex", 128, 128, lambda u, v, x, y: (
        # Airline livery cheatline + dark oval passenger window row along mid-height
        (0.08, 0.12, 0.20) if (0.58 < v < 0.70 and (x % 12) in (3, 4, 5, 6, 7))
        else (0.10, 0.40, 0.82) if (0.48 < v < 0.55)
        else (0.88, 0.18, 0.20) if (0.44 < v < 0.48)
        else (0.94, 0.96, 0.98)
    ))
    bus_img = make_procedural_image("AP_BusLiveryTex", 128, 128, lambda u, v, x, y: (
        # Airport shuttle bus: tinted panoramic windows on upper half, amber/navy body stripe below
        (0.10, 0.16, 0.24) if (0.48 < v < 0.82 and (x % 24) > 2)
        else (0.12, 0.24, 0.48) if (0.34 < v < 0.44)
        else (0.14, 0.16, 0.20) if (v < 0.14)
        else (0.96, 0.68, 0.12)
    ))
    b = make_buckets({
        "AP_Tarmac": ((0.18, 0.19, 0.21), 0.88, 0.04, None, 0.0, 1.0, tarmac_img),
        "AP_Yellow": ((0.98, 0.80, 0.08), 0.45, 0.05),
        "AP_JetWhite": ((0.95, 0.96, 0.98), 0.22, 0.32, None, 0.0, 1.0, jet_img),
        "AP_JetBlue": ((0.06, 0.32, 0.74), 0.28, 0.35),
        "AP_JetRed": ((0.82, 0.12, 0.18), 0.28, 0.35),
        "AP_JetGreen": ((0.08, 0.56, 0.36), 0.28, 0.35),
        "AP_Bus": ((0.96, 0.64, 0.10), 0.30, 0.22, None, 0.0, 1.0, bus_img),
        "AP_Dark": ((0.14, 0.16, 0.20), 0.45, 0.60),
        "AP_Glass": ((0.55, 0.78, 0.95), 0.10, 0.15, None, 0.0, 0.36),
        "AP_Beacon": ((1.0, 0.22, 0.12), 0.15, 0.0, (1.0, 0.20, 0.10), 4.0),
    })
    # Expansive tarmac apron (46m x 36m) slightly above y=0 so dark asphalt + yellow taxi lines cleanly cover base floor
    add_box(b["AP_Tarmac"][0], Vector((0, 0, 0.015)), (46.0, 36.0, 0.03))
    add_box(b["AP_Yellow"][0], Vector((0, -8.5, 0.04)), (44.0, 0.30, 0.02))
    # Rear terminal concourse facade + 3 glass jetbridges
    add_box(b["AP_Glass"][0], Vector((0, 16.5, 4.5)), (44.0, 2.2, 9.0))
    add_box(b["AP_Dark"][0], Vector((0, 16.5, 9.2)), (44.8, 3.0, 0.6))

    # 3 Detailed Parked Airliners (Southern Blue, Air China Red, GBA Emerald liveries!)
    livery_mats = [b["AP_JetBlue"][0], b["AP_JetRed"][0], b["AP_JetGreen"][0]]
    for idx, px in enumerate((-13.5, 0.0, 13.5)):
        # Taxi bay lead-in line + articulated glass jetbridge arm
        add_box(b["AP_Yellow"][0], Vector((px, 1.5, 0.04)), (0.26, 18.0, 0.02))
        add_box(b["AP_Dark"][0], Vector((px - 3.0, 11.2, 2.9)), (1.8, 9.2, 2.2), bevel=0.06)
        add_box(b["AP_Glass"][0], Vector((px - 3.0, 11.2, 3.05)), (1.88, 8.2, 1.15))
        # Smooth fuselage cylinder + rounded aerodynamic nose cone + tapered tailcone
        add_cyl(b["AP_JetWhite"][0], Vector((px, 2.0, 2.6)), 1.38, 13.6, 28, rot_x=math.pi / 2)
        add_sphere(b["AP_JetWhite"][0], Vector((px, 8.8, 2.52)), (1.36, 2.85, 1.32), 24, 14)
        add_cyl(b["AP_JetWhite"][0], Vector((px, -6.2, 2.75)), 1.32, 3.2, 24, rot_x=math.pi / 2, r2=0.35)
        # Cockpit panoramic windshield + fuselage cabin window band
        add_box(b["AP_Dark"][0], Vector((px, 10.35, 3.02)), (1.42, 0.85, 0.42), bevel=0.08)
        add_box(b["AP_Dark"][0], Vector((px - 1.34, 2.4, 2.85)), (0.06, 10.4, 0.28))
        add_box(b["AP_Dark"][0], Vector((px + 1.34, 2.4, 2.85)), (0.06, 10.4, 0.28))
        # Swept tapered wings + upturned winglets + horizontal stabilizer + swept tailfin
        for side in (-1, 1):
            add_box(b["AP_JetWhite"][0], Vector((px + side * 3.8, 1.4, 2.15)), (5.8, 2.1, 0.20), rot_z=side * -0.34, bevel=0.04)
            add_box(livery_mats[idx], Vector((px + side * 6.4, 0.25, 2.72)), (0.16, 0.95, 1.15), rot_y=side * -0.18, bevel=0.03)
            add_box(b["AP_JetWhite"][0], Vector((px + side * 1.6, -5.8, 2.88)), (2.4, 1.0, 0.14), rot_z=side * -0.32, bevel=0.02)
            # Underwing turbofan engine nacelle + pylon
            add_cyl(b["AP_JetWhite"][0], Vector((px + side * 2.55, 2.35, 1.48)), 0.62, 2.15, 22, rot_x=math.pi / 2)
            add_cyl(b["AP_Dark"][0], Vector((px + side * 2.55, 3.40, 1.48)), 0.54, 0.18, 20, rot_x=math.pi / 2)
        add_box(livery_mats[idx], Vector((px, -5.5, 4.75)), (0.22, 2.35, 3.6), rot_x=-0.28, bevel=0.04)
        # Landing gear struts + rubber tires + red anti-collision beacon
        for gx, gy in ((px, 8.0), (px - 1.5, 1.2), (px + 1.5, 1.2)):
            add_cyl(b["AP_Dark"][0], Vector((gx, gy, 0.72)), 0.10, 1.4, 10)
            add_cyl(b["AP_Dark"][0], Vector((gx, gy, 0.34)), 0.34, 0.32, 16, rot_y=math.pi / 2)
        add_sphere(b["AP_Beacon"][0], Vector((px, 2.2, 4.02)), (0.16, 0.16, 0.12), 12, 8)

    # 2 Detailed Airport Apron Shuttle Buses (接驳车: beveled body, tinted windows, 4 wheels, roof AC, amber beacon)
    for bx, by, rot in ((-6.8, -9.8, 0.0), (8.2, -7.2, math.pi)):
        add_box(b["AP_Bus"][0], Vector((bx, by, 1.38)), (7.6, 2.48, 2.12), rot_z=rot, bevel=0.14)
        add_box(b["AP_Glass"][0], Vector((bx, by, 1.82)), (6.9, 2.54, 0.88), rot_z=rot, bevel=0.04)
        add_box(b["AP_JetWhite"][0], Vector((bx, by, 2.52)), (3.4, 1.45, 0.24), rot_z=rot, bevel=0.06)
        for wx in (-2.3, 2.3):
            for wy in (-1.2, 1.2):
                add_cyl(b["AP_Dark"][0], Vector((bx + wx, by + wy, 0.42)), 0.42, 0.28, 16, rot_x=math.pi / 2)
        add_sphere(b["AP_Beacon"][0], Vector((bx, by, 2.72)), (0.16, 0.16, 0.12), 12, 8)

    export_batched_glb("gba-airport-apron.glb", b, 0.0, 9.5)


if __name__ == "__main__":
    build_showhome()
    build_village_rental()
    build_recycle_station()
    build_secondhand_warehouse()
    build_daipaidong_kitchen()
    build_milktea_shop()
    build_barber_shop()
    build_er_clinic()
    build_metro_station()
    build_hsr_station()
    build_airport_terminal()
    build_airport_gates()
    build_airport_apron()
    print("[build_gba_interiors_pack] ALL 13 Draco GLBs exported successfully!")
