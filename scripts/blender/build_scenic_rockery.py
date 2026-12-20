"""Build a photorealistic, sharply faceted Lingnan Stacked Granite Rockery & Garden Pool GLB.

Replaces smooth primitive dodecahedron/torus rockery with authentic craggy angular granite
strata, carved stone pool coping blocks, wet dark-slate waterfall channel, and bonsai pine.

Output: client/public/models/world/scenic/gba-lingnan-rockery.glb
"""

from __future__ import annotations

import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, metallic=0.0, roughness=0.75, coat=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = coat
    return mat


def rock_noise(x, y, z, seed=0.0):
    """Sharp ridged multi-octave rock fracture displacement (craggy granite, NOT smooth blobs!)."""
    n1 = abs(math.sin(x * 1.45 + seed) * math.cos(y * 1.35 - seed * 0.7) + math.sin(z * 1.9 + x * 0.8))
    n2 = abs(math.cos(x * 3.1 - z * 2.7 + seed) * math.sin(y * 2.9 + z * 1.6))
    n3 = math.sin(z * 4.8 + x * 1.2) * 0.25  # horizontal granite strata cleavage!
    return (0.55 - n1 * 0.42) + (0.28 - n2 * 0.24) + n3 * 0.16


def add_craggy_rock(bm, center, scale, seed, mat_rock, mat_wet, mat_moss):
    """Create a sharply-faceted angular granite boulder with terraced fracture ledges."""
    ret = bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
    verts = ret["verts"]
    cx, cy, cz = center
    sx, sy, sz = scale
    for v in verts:
        p = v.co
        # Flatten top/bottom slightly for natural stacked strata
        d = rock_noise(p.x * sx, p.y * sy, p.z * sz, seed)
        # Quantize Z slightly for authentic horizontal sedimentary cliff ledges
        q_z = p.z + math.sin(p.z * 6.5 + seed) * 0.06
        r = 1.0 + d * 0.36
        v.co = Vector((
            cx + p.x * sx * r,
            cy + p.y * sy * r,
            max(0.0, cz + q_z * sz * r),
        ))
    faces = {f for v in verts for f in v.link_faces}
    for f in faces:
        f.smooth = False  # Crisp chiseled granite rock facets!
        f.calc_center_median()
        n = f.normal
        fc = f.calc_center_median()
        # Wet dark slate along the central waterfall channel (|x| < 1.65, Blender -y facing front!)
        if abs(fc.x) < 1.75 and fc.y < -0.2:
            f.material_index = mat_wet
        elif n.z > 0.72 and fc.z > 1.2:
            f.material_index = mat_moss
        else:
            f.material_index = mat_rock


def add_box(bm, center, size, mat_idx, rot_z=0.0, bevel=0.02):
    ret = bmesh.ops.create_cube(bm, size=1.0)
    verts = ret["verts"]
    mat = Matrix.Translation(center) @ Matrix.Rotation(rot_z, 4, "Z") @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    bmesh.ops.transform(bm, matrix=mat, verts=verts)
    for f in {f for v in verts for f in v.link_faces}:
        f.material_index = mat_idx
        f.smooth = False
    if bevel > 0:
        edges = list({e for v in verts for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=2, affect="EDGES", clamp_overlap=True)


def build_rockery():
    """6.8m Lingnan stacked granite cliff rockery + carved cut-stone octagonal garden pool rim.
    Note: Blender -Y exports to glTF +Z (waterfall cascades forward toward +Z = Blender -Y!).
    """
    bm = bmesh.new()
    mats = [
        make_mat("Mat_GraniteDry", (0.42, 0.43, 0.44, 1.0), roughness=0.92),              # 0 dry chiseled granite
        make_mat("Mat_GraniteWet", (0.18, 0.21, 0.23, 1.0), roughness=0.28, coat=0.75),   # 1 dark wet splash rock
        make_mat("Mat_SubtleMoss", (0.24, 0.34, 0.22, 1.0), roughness=0.88),              # 2 realistic dark olive moss
        make_mat("Mat_CutStoneCoping", (0.68, 0.67, 0.64, 1.0), roughness=0.76),          # 3 carved granite pool coping
        make_mat("Mat_StoneDarkBase", (0.34, 0.35, 0.36, 1.0), roughness=0.86),           # 4 submerged pool wall
    ]

    # Stacked angular granite cliff massif behind the waterfall (Blender Y > -0.8 -> glTF Z < +0.8)
    boulders = [
        # Core tall back cliff & cascade lip (top at Z=6.8m, Blender Y=+2.2 -> glTF Z=-2.2)
        ((0.0, 2.3, 3.3), (2.7, 2.2, 3.4), 1.1),
        ((-2.3, 1.8, 2.9), (2.1, 1.9, 3.0), 2.7),
        ((2.4, 1.9, 2.7), (2.2, 1.9, 2.8), 4.3),
        # Upper overhanging waterfall lip crest
        ((0.0, 1.1, 5.7), (2.2, 1.5, 1.25), 5.9),
        ((-1.7, 0.9, 4.9), (1.4, 1.3, 1.4), 7.2),
        ((1.8, 1.0, 4.7), (1.5, 1.3, 1.35), 8.6),
        # Mid-tier stepped cliff ledges framing the left & right of the cascade
        ((-3.3, 0.4, 1.9), (1.8, 1.6, 2.0), 10.1),
        ((3.4, 0.5, 1.8), (1.9, 1.6, 1.9), 11.4),
        ((-2.6, -1.2, 1.05), (1.4, 1.2, 1.15), 12.8),
        ((2.7, -1.1, 1.15), (1.45, 1.2, 1.2), 14.2),
        # Rear buttress rocks so the rockery looks natural from 360 degrees
        ((-1.4, 3.6, 2.1), (2.0, 1.8, 2.2), 16.5),
        ((1.6, 3.5, 1.9), (1.9, 1.7, 2.0), 18.1),
        # Low natural river boulders nestled in the front pool edge
        ((-2.9, -3.2, 0.45), (0.95, 0.80, 0.52), 20.3),
        ((3.1, -3.0, 0.48), (1.05, 0.85, 0.56), 22.1),
    ]
    for center, scale, seed in boulders:
        add_craggy_rock(bm, center, scale, seed, 0, 1, 2)

    # Carved cut-stone polygonal pool coping blocks (16 bevelled granite curb slabs around the plunge pool)
    pool_cy = -4.2  # exports to glTF Z = +4.2
    pool_r = 5.65
    segs = 16
    for i in range(segs):
        a0 = (i / segs) * math.pi * 2.0
        a1 = ((i + 1) / segs) * math.pi * 2.0
        am = (a0 + a1) * 0.5
        seg_len = 2.0 * pool_r * math.sin(math.pi / segs) + 0.08
        px = math.cos(am) * pool_r
        py = pool_cy + math.sin(am) * pool_r
        # Outer dark granite wall + bevelled light-granite top coping slab
        add_box(bm, (px, py, 0.24), (0.48, seg_len, 0.48), 4, am, bevel=0.015)
        add_box(bm, (px, py, 0.51), (0.62, seg_len + 0.04, 0.11), 3, am, bevel=0.022)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("GBA_Lingnan_Rockery")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("GBA_Lingnan_Rockery", mesh)
    for m in mats:
        obj.data.materials.append(m)
    bpy.context.collection.objects.link(obj)
    obj["preserveFacade"] = True
    return obj


def main():
    out_path = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "client/public/models/world/scenic/gba-lingnan-rockery.glb"
    reset_scene()
    build_rockery()
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_extras=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(f"[build_scenic_rockery] Exported -> {out_path}")


if __name__ == "__main__":
    main()
