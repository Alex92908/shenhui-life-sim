"""Build photorealistic 11-City GBA Scenic Mountain, Lingnan Pavilion & Cableway Portal Pylon GLBs.

Outputs:
  - client/public/models/world/scenic/gba-lingnan-mountain.glb
  - client/public/models/world/scenic/gba-lingnan-pavilion.glb
  - client/public/models/world/scenic/gba-cable-pylon.glb
"""

from __future__ import annotations

import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector


def parse_args():
    argv = sys.argv
    extra = argv[argv.index("--") + 1:] if "--" in argv else []
    out_path = None
    kind = "mountain"
    i = 0
    while i < len(extra):
        if extra[i] == "--kind" and i + 1 < len(extra):
            kind = extra[i + 1].lower()
            i += 2
        elif not extra[i].startswith("-") and out_path is None:
            out_path = extra[i]
            i += 1
        else:
            i += 1
    if out_path is None:
        out_path = os.environ.get("OUT_GLB", f"client/public/models/world/scenic/gba-lingnan-{kind}.glb")
    return out_path, kind


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, metallic=0.0, roughness=0.5, coat=0.0):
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


def add_box(bm, center, size, mat_idx=0, rot_euler=None, bevel=0.0):
    ret = bmesh.ops.create_cube(bm, size=1.0)
    verts = ret["verts"]
    mat = Matrix.Translation(center)
    if rot_euler:
        mat = mat @ Matrix.Rotation(rot_euler[2], 4, "Z") @ Matrix.Rotation(rot_euler[1], 4, "Y") @ Matrix.Rotation(rot_euler[0], 4, "X")
    mat = mat @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    bmesh.ops.transform(bm, matrix=mat, verts=verts)
    for f in {f for v in verts for f in v.link_faces}:
        f.material_index = mat_idx
        f.smooth = False
    if bevel > 0:
        edges = list({e for v in verts for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=2, affect="EDGES", clamp_overlap=True)


def add_cyl(bm, center, r1, r2, depth, axis="Z", segs=12, mat_idx=0):
    ret = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth)
    verts = ret["verts"]
    rot = Matrix.Identity(4)
    if axis == "X":
        rot = Matrix.Rotation(math.pi / 2, 4, "Y")
    elif axis == "Y":
        rot = Matrix.Rotation(math.pi / 2, 4, "X")
    bmesh.ops.transform(bm, matrix=Matrix.Translation(center) @ rot, verts=verts)
    for f in {f for v in verts for f in v.link_faces}:
        f.material_index = mat_idx
        f.smooth = True


def fbm2(x, y):
    """Deterministic multi-octave trig noise for natural granite ridges & valleys."""
    v = (
        math.sin(x * 0.085 + 0.7) * math.cos(y * 0.095 - 0.4) * 0.50
        + math.sin((x * 0.17 - y * 0.13) + 1.3) * 0.28
        + math.cos((x * 0.31 + y * 0.29) - 0.9) * 0.14
        + math.sin(x * 0.62 - y * 0.55) * 0.08
    )
    return v


def build_lingnan_mountain():
    """Sculpted Lingnan granite-and-emerald mountain massif (R=54m, summit plateau y=34m).
    Note: Blender -Y exports to glTF +Z (cableway approaches from +Z = Blender -Y!).
    Carves a clear cableway valley along X=0, Y<0 and a waterfall cliff gorge at X=+16, Y=-22.
    """
    bm = bmesh.new()
    mats = [
        make_mat("Mat_EmeraldSlope", (0.16, 0.38, 0.20, 1.0), roughness=0.88),   # 0 lush emerald slope
        make_mat("Mat_GraniteCliff", (0.34, 0.37, 0.40, 1.0), roughness=0.92),   # 1 Lingnan granite rock
        make_mat("Mat_MossRock", (0.24, 0.35, 0.23, 1.0), roughness=0.86),       # 2 mossy transition
        make_mat("Mat_CanopyDark", (0.10, 0.28, 0.13, 1.0), roughness=0.85),     # 3 tree foliage dark
        make_mat("Mat_CanopyBright", (0.20, 0.44, 0.18, 1.0), roughness=0.82),   # 4 tree foliage sunlit
        make_mat("Mat_Trunk", (0.26, 0.18, 0.12, 1.0), roughness=0.90),          # 5 pine bark
    ]

    rings = 26
    segs = 48
    max_r = 54.0
    vert_grid = []

    for ri in range(rings + 1):
        u = ri / rings  # 0 at summit center, 1 at base skirt
        r = u * max_r
        ring_verts = []
        for si in range(segs):
            ang = (si / segs) * math.pi * 2.0
            x = math.cos(ang) * r
            y = math.sin(ang) * r  # Blender -Y = glTF +Z (cableway approach)

            # Base sculpted mountain profile: flat summit plateau (r < 11m), natural concave slope
            if r <= 11.0:
                h = 34.0
            else:
                t = (r - 11.0) / (max_r - 11.0)
                base_h = 34.0 * ((1.0 - t) ** 1.38)
                # Multi-ridge organic relief
                ridge = fbm2(x, y) * 6.8 * math.sin(t * math.pi)
                h = max(0.0, base_h + ridge)

            # Carve a clear aerial cableway valley along glTF +Z (Blender Y < -10, |X| < 11)
            # so cable cars ALWAYS have >= 7m vertical clearance above the slope!
            if y < -10.0 and abs(x) < 12.0:
                valley_x = math.cos((abs(x) / 12.0) * math.pi * 0.5)
                valley_y = min(1.0, (-y - 10.0) / 10.0)
                h *= 1.0 - 0.42 * valley_x * valley_y

            # Carve dramatic cliff terrace for the waterfall gorge on glTF (+X=15..22, +Z=18..28 => Blender Y=-28..-18)
            dist_gorge = math.hypot(x - 16.5, y + 22.0)
            if dist_gorge < 9.5:
                gorge_w = math.cos((dist_gorge / 9.5) * math.pi * 0.5)
                h = max(1.2, h - 5.5 * gorge_w)

            # Skirt seamlessly meets y=0 ground
            if ri == rings:
                h = -0.35

            ring_verts.append(bm.verts.new((x, y, h)))
        vert_grid.append(ring_verts)

    for ri in range(rings):
        for si in range(segs):
            sn = (si + 1) % segs
            v0 = vert_grid[ri][si]
            v1 = vert_grid[ri][sn]
            v2 = vert_grid[ri + 1][sn]
            v3 = vert_grid[ri + 1][si]
            try:
                f = bm.faces.new((v0, v3, v2, v1))
                f.smooth = True
                # Assign granite cliff material on steep faces or waterfall gorge, moss on mid-slopes, emerald on gentle slopes
                n = f.normal
                cx = (v0.co.x + v2.co.x) * 0.5
                cy = (v0.co.y + v2.co.y) * 0.5
                in_gorge = math.hypot(cx - 16.5, cy + 22.0) < 9.0
                if in_gorge or n.z < 0.66:
                    f.material_index = 1
                elif n.z < 0.78:
                    f.material_index = 2
                else:
                    f.material_index = 0
            except ValueError:
                pass

    # Add sculpted multi-lobe Lingnan mountain pines & broadleaf canopy clusters around the flanks (avoiding cableway corridor!)
    for i in range(42):
        ang = i * 2.39996  # golden angle
        rad = 13.5 + (i % 7) * 5.2
        tx = math.cos(ang) * rad
        ty = math.sin(ang) * rad
        if ty < -8.0 and abs(tx) < 10.5:
            continue  # Keep cableway corridor 100% clear!
        if math.hypot(tx - 16.5, ty + 22.0) < 7.0:
            continue  # Keep waterfall cliff face visible!
        t = max(0.0, min(1.0, (rad - 11.0) / (max_r - 11.0)))
        tz = max(0.8, 34.0 * ((1.0 - t) ** 1.38) + fbm2(tx, ty) * 5.2 * math.sin(t * math.pi))
        # Trunk
        add_cyl(bm, (tx, ty, tz + 1.1), 0.22, 0.12, 2.4, "Z", 7, 5)
        # Organic 3-lobe rounded canopy (icospheres, NOT sharp low-poly cones!)
        for li, (ox, oy, oz, sr) in enumerate([(0.0, 0.0, 2.7, 2.1), (1.1, 0.6, 2.1, 1.55), (-1.0, -0.5, 2.3, 1.6)]):
            ret = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=sr)
            verts = ret["verts"]
            bmesh.ops.transform(bm, matrix=Matrix.Translation((tx + ox, ty + oy, tz + oz)) @ Matrix.Diagonal((1.0, 1.0, 0.72, 1.0)), verts=verts)
            m_idx = 4 if (i + li) % 2 == 0 else 3
            for f in {f for v in verts for f in v.link_faces}:
                f.material_index = m_idx
                f.smooth = True

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("GBA_Lingnan_Mountain")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("GBA_Lingnan_Mountain", mesh)
    for m in mats:
        obj.data.materials.append(m)
    bpy.context.collection.objects.link(obj)
    obj["preserveFacade"] = True
    return obj


def build_lingnan_pavilion():
    """Authentic double-eave hexagonal Lingnan viewing pavilion (重檐六角观景亭)."""
    bm = bmesh.new()
    mats = [
        make_mat("Mat_StonePlinth", (0.76, 0.75, 0.72, 1.0), roughness=0.78),      # 0 carved granite base
        make_mat("Mat_CinnabarWood", (0.48, 0.11, 0.08, 1.0), roughness=0.42, coat=0.35), # 1 lacquer pillars
        make_mat("Mat_GlazedRoof", (0.12, 0.34, 0.28, 1.0), metallic=0.18, roughness=0.22, coat=0.85), # 2 Lingnan emerald glazed tiles
        make_mat("Mat_GoldFinial", (0.86, 0.68, 0.24, 1.0), metallic=0.85, roughness=0.20), # 3 gilded finial & trim
        make_mat("Mat_TimberBeam", (0.28, 0.14, 0.08, 1.0), roughness=0.55),       # 4 brackets & railing
    ]

    # Two-tier hexagonal granite terrace
    add_cyl(bm, (0, 0, 0.22), 3.65, 3.55, 0.44, "Z", 6, 0)
    add_cyl(bm, (0, 0, 0.56), 3.15, 3.10, 0.24, "Z", 6, 0)

    # 6 cinnabar columns + carved stone drum bases + wooden railings (leaving front entrance open)
    col_r = 2.45
    for i in range(6):
        a = (i / 6) * math.pi * 2.0
        cx, cy = math.cos(a) * col_r, math.sin(a) * col_r
        add_cyl(bm, (cx, cy, 0.78), 0.22, 0.18, 0.24, "Z", 10, 0)
        add_cyl(bm, (cx, cy, 2.35), 0.13, 0.12, 3.10, "Z", 12, 1)
        # Perimeter seat-rail between adjacent columns except front entry
        if i != 4:
            a2 = ((i + 1) / 6) * math.pi * 2.0
            mx = (cx + math.cos(a2) * col_r) * 0.5
            my = (cy + math.sin(a2) * col_r) * 0.5
            edge_ang = math.atan2(math.sin(a2) - math.sin(a), math.cos(a2) - math.cos(a))
            add_box(bm, (mx, my, 1.18), (2.35, 0.32, 0.09), 4, (0, 0, edge_ang), bevel=0.015)
            add_box(bm, (mx, my, 1.62), (2.35, 0.08, 0.07), 1, (0, 0, edge_ang), bevel=0.01)

    # Upper eaves tie-beams
    add_cyl(bm, (0, 0, 3.78), 2.65, 2.65, 0.26, "Z", 6, 1)

    # Sweeping lower & upper hexagonal pagoda roofs with upturned flying eaves (飞檐)
    def add_pagoda_tier(z_base, r_outer, r_inner, h_tier):
        rings_t = [
            (r_outer * 1.10, z_base + 0.18),  # upturned eave tip!
            (r_outer * 0.96, z_base + 0.04),
            (r_outer * 0.68, z_base + h_tier * 0.42),
            (r_inner, z_base + h_tier),
        ]
        grid = []
        for rad, zz in rings_t:
            row = []
            for i in range(6):
                a = (i / 6) * math.pi * 2.0
                row.append(bm.verts.new((math.cos(a) * rad, math.sin(a) * rad, zz)))
            grid.append(row)
        for ri in range(len(grid) - 1):
            for i in range(6):
                j = (i + 1) % 6
                f = bm.faces.new((grid[ri][i], grid[ri][j], grid[ri + 1][j], grid[ri + 1][i]))
                f.material_index = 2
                f.smooth = False
        # Decorative gold ridge ribs along all 6 corners
        for i in range(6):
            a = (i / 6) * math.pi * 2.0
            rx = math.cos(a) * (r_outer * 0.62)
            ry = math.sin(a) * (r_outer * 0.62)
            add_box(bm, (rx, ry, z_base + h_tier * 0.48), (r_outer * 0.9, 0.08, 0.09), 3, (0, -0.45, a))

    add_pagoda_tier(3.88, 3.75, 1.75, 1.25)
    add_cyl(bm, (0, 0, 5.25), 1.65, 1.65, 0.55, "Z", 6, 1)
    add_pagoda_tier(5.48, 2.45, 0.12, 1.35)
    # Gilded lotus finial (宝顶)
    add_cyl(bm, (0, 0, 7.05), 0.22, 0.04, 0.65, "Z", 12, 3)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("GBA_Lingnan_Pavilion")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("GBA_Lingnan_Pavilion", mesh)
    for m in mats:
        obj.data.materials.append(m)
    bpy.context.collection.objects.link(obj)
    obj["preserveFacade"] = True
    return obj


def build_cable_pylon():
    """Wide-portal steel cableway support tower (outer legs at X=±4.2m -> 100% clear center for cable car!).
    Height 24m (origin at base ground Y=0, crossarm sheaves at Z=22.5m).
    """
    bm = bmesh.new()
    mats = [
        make_mat("Mat_GalvSteel", (0.48, 0.53, 0.59, 1.0), metallic=0.78, roughness=0.32),   # 0 galvanized steel
        make_mat("Mat_SafetyRed", (0.82, 0.16, 0.14, 1.0), metallic=0.25, roughness=0.38),   # 1 aviation warning red
        make_mat("Mat_PulleyDark", (0.12, 0.14, 0.17, 1.0), metallic=0.65, roughness=0.35),  # 2 steel sheave wheels
        make_mat("Mat_ConcretePad", (0.64, 0.66, 0.68, 1.0), roughness=0.88),                # 3 concrete footings
    ]

    # Two wide straddling A-frame legs at X = ±4.2 m (inner clearance 7.2 m — zero cabin collision!)
    for sx in (-1.0, 1.0):
        # Concrete footing
        add_box(bm, (sx * 4.4, 0.0, 0.6), (1.4, 2.6, 1.2), 3, bevel=0.05)
        # Front & rear battered steel legs tapering inward slightly toward top
        for sy in (-0.95, 0.95):
            add_box(bm, (sx * 4.25, sy * 0.72, 11.4), (0.34, 0.34, 22.0), 0, (sy * 0.035, sx * 0.015, 0), bevel=0.02)
        # Horizontal & diagonal cross-braces on each outer leg
        for hz in (4.5, 9.0, 13.5, 18.0):
            add_box(bm, (sx * 4.25, 0.0, hz), (0.22, 1.65, 0.22), 0)
            add_box(bm, (sx * 4.25, 0.0, hz + 2.2), (0.16, 2.35, 0.16), 1 if hz > 12 else 0, (0.78, 0, 0))

    # Overhead portal truss crossarm spanning X = -5.2..+5.2 at Z = 22.6 m
    add_box(bm, (0.0, 0.0, 22.6), (10.6, 0.65, 0.72), 0, bevel=0.04)
    add_box(bm, (0.0, 0.0, 23.3), (10.2, 0.42, 0.22), 1, bevel=0.02)
    # Maintenance catwalk railing on top
    add_box(bm, (0.0, 0.62, 23.6), (9.8, 0.06, 0.85), 0)

    # Twin cableway sheave roller batteries at X = ±2.6 m (ascent & descent cable lanes!) and X = 0 (center express)
    for px in (-2.6, 0.0, 2.6):
        add_box(bm, (px, 0.0, 22.0), (0.32, 2.8, 0.26), 2, bevel=0.02)
        for wy in (-1.05, -0.35, 0.35, 1.05):
            add_cyl(bm, (px, wy, 21.82), 0.28, 0.28, 0.14, "X", 14, 2)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("GBA_Cable_Pylon")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("GBA_Cable_Pylon", mesh)
    for m in mats:
        obj.data.materials.append(m)
    bpy.context.collection.objects.link(obj)
    obj["preserveFacade"] = True
    return obj


def main():
    out_path, kind = parse_args()
    reset_scene()
    if kind == "pavilion":
        build_lingnan_pavilion()
    elif kind == "pylon":
        build_cable_pylon()
    else:
        build_lingnan_mountain()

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
    print(f"[build_scenic_mountain_kit] Exported {kind} -> {out_path}")


if __name__ == "__main__":
    main()
