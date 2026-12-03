"""Build bespoke 1:1 Blender Draco GLB civic landmarks for Shenzhen Bao'an Huaqiao New Village (华侨新村):
  1. sz-hqxc-kindergarten.glb   — 华侨新村幼儿园 (3-story colorful kindergarten + courtyard perimeter wall + playground)
  2. sz-xixiang-pump-station.glb — 西乡河排涝水泵站 (white/blue municipal pump house + sluice crane + intake pipes + wall)
  3. sz-hqxc-guardhouse.glb     — 华侨新村入口保安室与围墙 (village entrance security booth + boom gate + perimeter wall)

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_hqxc_civic_landmarks.py
"""
import math
import os
import bpy
import bmesh

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
OUT_DIR = os.path.join(REPO_ROOT, "client/public/models/world/landmarks/pack100")
os.makedirs(OUT_DIR, exist_ok=True)
FONT_PATH = "/System/Library/Fonts/STHeiti Medium.ttc"


def make_mat(name, color, metallic=0.0, roughness=0.5, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def add_box(bm, x0, x1, y0, y1, z0, z1, mat_idx):
    verts = [
        bm.verts.new((x0, y0, z0)), bm.verts.new((x1, y0, z0)),
        bm.verts.new((x1, y1, z0)), bm.verts.new((x0, y1, z0)),
        bm.verts.new((x0, y0, z1)), bm.verts.new((x1, y0, z1)),
        bm.verts.new((x1, y1, z1)), bm.verts.new((x0, y1, z1)),
    ]
    for fidx in ((0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7), (3, 2, 1, 0)):
        try:
            f = bm.faces.new([verts[i] for i in fidx])
            f.material_index = mat_idx
        except ValueError:
            pass


def add_cyl(bm, cx, cy, z0, z1, r, mat_idx, segs=12):
    bv = [bm.verts.new((cx + math.cos(i / segs * math.pi * 2) * r, cy + math.sin(i / segs * math.pi * 2) * r, z0)) for i in range(segs)]
    tv = [bm.verts.new((cx + math.cos(i / segs * math.pi * 2) * r, cy + math.sin(i / segs * math.pi * 2) * r, z1)) for i in range(segs)]
    for i in range(segs):
        j = (i + 1) % segs
        try:
            f = bm.faces.new((bv[i], bv[j], tv[j], tv[i]))
            f.material_index = mat_idx
        except ValueError:
            pass
    try:
        top = bm.faces.new(tv)
        top.material_index = mat_idx
    except ValueError:
        pass


def add_sign_text(text, x, y, z, size, rot_z, mat):
    bpy.ops.object.text_add(location=(x, y, z))
    t = bpy.context.active_object
    t.data.body = text
    t.data.size = size
    t.data.extrude = 0.08
    t.data.align_x = "CENTER"
    if os.path.exists(FONT_PATH):
        t.data.font = bpy.data.fonts.load(FONT_PATH)
    t.rotation_euler = (math.pi * 0.5, 0.0, rot_z)
    bpy.ops.object.convert(target="MESH")
    t.data.materials.append(mat)
    return t


def export_glb(slug, objs):
    # Normalize bottom to Z=0 and center XY
    bpy.context.view_layer.update()
    xs, ys, zs = [], [], []
    for o in objs:
        for v in o.data.vertices:
            w = o.matrix_world @ v.co
            xs.append(w.x); ys.append(w.y); zs.append(w.z)
    cx, cy, min_z = 0.5 * (min(xs) + max(xs)), 0.5 * (min(ys) + max(ys)), min(zs)
    for o in objs:
        o.location.x -= cx
        o.location.y -= cy
        o.location.z -= min_z
    out_path = os.path.join(OUT_DIR, f"{slug}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    size_kb = os.path.getsize(out_path) / 1024.0
    span = max(max(xs) - min(xs), max(ys) - min(ys))
    height = max(zs) - min(zs)
    print(f"BUILT {slug}.glb: {size_kb:.1f} KB | height={height:.2f}, span={span:.2f}", flush=True)


def build_kindergarten():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = [
        make_mat("KG_CreamWall", (0.96, 0.93, 0.85), roughness=0.50),
        make_mat("KG_Orange", (0.94, 0.48, 0.14), roughness=0.42),
        make_mat("KG_SkyBlue", (0.20, 0.62, 0.88), roughness=0.42),
        make_mat("KG_LeafGreen", (0.26, 0.72, 0.34), roughness=0.68),
        make_mat("KG_Yellow", (0.96, 0.80, 0.18), roughness=0.42),
        make_mat("KG_Glass", (0.18, 0.30, 0.42), metallic=0.55, roughness=0.14),
        make_mat("KG_TrackRed", (0.76, 0.28, 0.24), roughness=0.80),
        make_mat("KG_WhiteSign", (0.98, 0.98, 0.98), roughness=0.25, emission=(1.0, 0.98, 0.90), emission_strength=0.6),
    ]
    bm = bmesh.new()
    # 3-story U-shaped colorful kindergarten teaching building (18m x 10m x 10.5m)
    add_box(bm, -9.0, 9.0, 2.0, 10.0, 0.0, 10.2, 0)
    # Colorful horizontal floor ribbons & sunshades
    add_box(bm, -9.2, 9.2, 1.8, 10.2, 3.2, 3.6, 1)
    add_box(bm, -9.2, 9.2, 1.8, 10.2, 6.6, 7.0, 2)
    add_box(bm, -9.2, 9.2, 1.8, 10.2, 10.0, 10.6, 4)
    # Bright classroom windows across all 3 floors
    for fl in range(3):
        z0 = 0.9 + fl * 3.3
        for wx in (-6.5, -2.5, 1.5, 5.5):
            add_box(bm, wx - 1.3, wx + 1.3, 1.92, 2.1, z0, z0 + 1.8, 5)
    # Rubber playground court in front (y in [-8.5, 1.8])
    add_box(bm, -10.0, 10.0, -8.5, 1.8, 0.0, 0.08, 6)
    add_box(bm, -6.5, 6.5, -6.5, -0.5, 0.08, 0.12, 3)
    # Mini colorful slide & play castle in courtyard
    add_box(bm, -2.0, 1.0, -5.0, -2.5, 0.12, 2.4, 4)
    add_box(bm, 1.0, 3.8, -4.4, -3.1, 0.12, 1.3, 1)
    # Perimeter courtyard wall (围墙) + front entrance gate posts!
    add_box(bm, -10.5, -10.1, -9.0, 10.4, 0.0, 2.1, 0)
    add_box(bm, 10.1, 10.5, -9.0, 10.4, 0.0, 2.1, 0)
    add_box(bm, -10.5, 10.5, 10.1, 10.5, 0.0, 2.1, 0)
    add_box(bm, -10.5, -2.8, -9.0, -8.6, 0.0, 2.1, 0)
    add_box(bm, 2.8, 10.5, -9.0, -8.6, 0.0, 2.1, 0)
    # Gate pillars + colorful arch beam
    add_box(bm, -3.1, -2.5, -9.2, -8.4, 0.0, 3.4, 1)
    add_box(bm, 2.5, 3.1, -9.2, -8.4, 0.0, 3.4, 2)
    add_box(bm, -3.2, 3.2, -9.2, -8.4, 3.2, 4.1, 4)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("sz-hqxc-kindergarten")
    bm.to_mesh(mesh); bm.free()
    obj = bpy.data.objects.new("sz-hqxc-kindergarten", mesh)
    for m in mats: obj.data.materials.append(m)
    bpy.context.collection.objects.link(obj)
    sign = add_sign_text("华侨新村幼儿园", 0.0, -9.28, 3.42, 0.62, 0.0, mats[7])
    export_glb("sz-hqxc-kindergarten", [obj, sign])


def build_pump_station():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = [
        make_mat("PS_WhiteWall", (0.90, 0.92, 0.94), roughness=0.52),
        make_mat("PS_WaterBlue", (0.08, 0.36, 0.68), roughness=0.38),
        make_mat("PS_Concrete", (0.58, 0.60, 0.62), roughness=0.78),
        make_mat("PS_Steel", (0.48, 0.52, 0.56), metallic=0.78, roughness=0.32),
        make_mat("PS_YellowCrane", (0.92, 0.72, 0.10), metallic=0.25, roughness=0.38),
        make_mat("PS_Glass", (0.15, 0.26, 0.36), metallic=0.60, roughness=0.14),
        make_mat("PS_Sign", (0.98, 0.99, 1.0), roughness=0.22, emission=(0.95, 0.98, 1.0), emission_strength=0.65),
    ]
    bm = bmesh.new()
    # Concrete plinth pad
    add_box(bm, -8.5, 8.5, -6.5, 6.5, 0.0, 0.45, 2)
    # Municipal Pump House main hall (12m x 7.5m x 7.2m)
    add_box(bm, -6.0, 6.0, -2.5, 5.0, 0.45, 7.4, 0)
    # Signature municipal water-utility blue band + roof coping
    add_box(bm, -6.15, 6.15, -2.65, 5.15, 5.6, 6.8, 1)
    add_box(bm, -6.2, 6.2, -2.7, 5.2, 7.3, 7.65, 2)
    # Industrial blue roller door + upper ventilation louvers / windows
    add_box(bm, -2.2, 2.2, -2.56, -2.42, 0.45, 4.2, 1)
    for wx in (-4.2, 4.2):
        add_box(bm, wx - 1.0, wx + 1.0, -2.56, -2.42, 2.2, 4.6, 5)
    # 3 heavy drainage intake pipes & valves on riverside (-Y)
    for px in (-3.2, 0.0, 3.2):
        add_cyl(bm, px, -4.4, 0.45, 2.4, 0.52, 3, segs=10)
    # Overhead sluice gantry crane frame (黄色龙门起闭机架)
    add_box(bm, -4.6, -4.1, -5.2, -3.6, 0.45, 5.6, 4)
    add_box(bm, 4.1, 4.6, -5.2, -3.6, 0.45, 5.6, 4)
    add_box(bm, -4.8, 4.8, -4.8, -4.0, 5.2, 5.8, 4)
    # Perimeter compound wall (围墙)
    add_box(bm, -8.5, -8.1, -6.5, 6.5, 0.0, 2.2, 0)
    add_box(bm, 8.1, 8.5, -6.5, 6.5, 0.0, 2.2, 0)
    add_box(bm, -8.5, 8.5, 6.1, 6.5, 0.0, 2.2, 0)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("sz-xixiang-pump-station")
    bm.to_mesh(mesh); bm.free()
    obj = bpy.data.objects.new("sz-xixiang-pump-station", mesh)
    for m in mats: obj.data.materials.append(m)
    bpy.context.collection.objects.link(obj)
    sign = add_sign_text("西乡河排涝水泵站", 0.0, -2.72, 5.95, 0.65, 0.0, mats[6])
    export_glb("sz-xixiang-pump-station", [obj, sign])


def build_guardhouse():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = [
        make_mat("GH_DarkBlue", (0.10, 0.24, 0.46), metallic=0.25, roughness=0.36),
        make_mat("GH_White", (0.92, 0.93, 0.95), roughness=0.45),
        make_mat("GH_Glass", (0.14, 0.24, 0.34), metallic=0.65, roughness=0.10),
        make_mat("GH_RedBar", (0.85, 0.16, 0.14), roughness=0.35),
        make_mat("GH_WallStone", (0.80, 0.78, 0.74), roughness=0.68),
        make_mat("GH_Sign", (1.0, 0.96, 0.82), roughness=0.20, emission=(1.0, 0.94, 0.76), emission_strength=0.7),
    ]
    bm = bmesh.new()
    # Security guard booth (保安室岗亭 2.8m x 2.2m x 2.9m) on the left of the lane entrance
    add_box(bm, -5.2, -2.4, -1.1, 1.1, 0.0, 1.05, 0)
    add_box(bm, -5.1, -2.5, -1.0, 1.0, 1.05, 2.45, 2)
    add_box(bm, -5.5, -2.1, -1.4, 1.4, 2.45, 2.95, 0)
    # Boom gate pedestal + raised open yellow/red barrier arm (不挡车, 抬起状态方便进出!)
    add_box(bm, -2.2, -1.7, -0.35, 0.35, 0.0, 1.15, 3)
    add_box(bm, -1.95, -1.80, -0.08, 0.08, 1.05, 4.4, 3)
    # Village entrance flanking perimeter wall (华侨新村入口围墙 + 门柱)
    add_box(bm, -11.5, -5.4, -0.3, 0.3, 0.0, 2.1, 4)
    add_box(bm, -11.6, -5.3, -0.38, 0.38, 2.05, 2.25, 1)
    add_box(bm, 3.6, 10.0, -0.3, 0.3, 0.0, 2.1, 4)
    add_box(bm, 3.5, 10.1, -0.38, 0.38, 2.05, 2.25, 1)
    # Entrance gate archway pillars + top beam spanning cleanly 4.6m high above the 6m road!
    add_box(bm, -5.6, -4.9, -0.5, 0.5, 0.0, 4.8, 1)
    add_box(bm, 3.3, 4.0, -0.5, 0.5, 0.0, 4.8, 1)
    add_box(bm, -5.8, 4.2, -0.55, 0.55, 4.6, 5.5, 0)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("sz-hqxc-guardhouse")
    bm.to_mesh(mesh); bm.free()
    obj = bpy.data.objects.new("sz-hqxc-guardhouse", mesh)
    for m in mats: obj.data.materials.append(m)
    bpy.context.collection.objects.link(obj)
    sign = add_sign_text("华侨新村", -0.8, -0.60, 4.80, 0.68, 0.0, mats[5])
    export_glb("sz-hqxc-guardhouse", [obj, sign])


def main():
    build_kindergarten()
    build_pump_station()
    build_guardhouse()


if __name__ == "__main__":
    main()
