"""Build 5 Photorealistic GBA Ground-Floor Storefront Modules with Doors, Awnings & Neon Signs.

Outputs under client/public/models/world/storefronts/:
  1. gba-shop-cantonese.glb   (粤式茶楼/烧腊/糖水: 双开玻璃门 + 红金门头 + 港式悬挑霓虹竖牌 + 灯笼)
  2. gba-shop-neon-bar.glb    (港式霓虹/大排档/潮玩: 钢框门 + 条纹雨棚 + 双层霓虹灯管 + 悬挑竖牌 + 灯串)
  3. gba-shop-cafe.glb        (精品咖啡/烘焙: 原木玻璃门 + 帆布遮阳棚 + 发光圆牌 + 暖光橱窗)
  4. gba-shop-convenience.glb (24H 便利店/奶茶/药房: 自动感应双开玻璃门 + 通长发光灯箱 + 霓虹灯带)
  5. gba-shop-arcade.glb      (广府骑楼/澳葡拱门商铺: 石框拱门 + 复古木门 + 铁艺悬挑霓虹牌 + 壁灯)

Coordinate convention:
  - Origin at ground center flush with host building facade (Blender Y=0 -> glTF Z=0).
  - Storefront projects outward toward Blender -Y -> glTF +Z (into sidewalk by ~0.45..1.6m).
  - Dedicated named materials:
      * `Mat_SignFace`    (horizontal main signboard UV-mapped for runtime CanvasTexture shop names!)
      * `Mat_BladeSign`   (projecting vertical neon blade sign UV-mapped for runtime vertical shop text!)
      * `Mat_NeonPrimary` (emissive neon tube frame, tintable per shop & boosted at night!)
      * `Mat_NeonAccent`  (secondary neon tube accent!)
      * `Mat_WarmInterior`(warm lit shop window interior glow!)
"""

from __future__ import annotations

import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix


def parse_args():
    argv = sys.argv
    extra = argv[argv.index("--") + 1:] if "--" in argv else []
    out_path = None
    kind = "cantonese"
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
        out_path = f"client/public/models/world/storefronts/gba-shop-{kind}.glb"
    return out_path, kind


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, metallic=0.0, roughness=0.45, coat=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = coat
        if emission is not None and "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = emission
            bsdf.inputs["Emission Strength"].default_value = emission_strength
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


def add_uv_panel(bm, uv_layer, center, width, height, facing="front", mat_idx=0):
    """Add a clean UV-mapped quad (0..1) for horizontal or vertical glowing shop signboards."""
    cx, cy, cz = center
    hw, hh = width * 0.5, height * 0.5
    if facing == "front":
        # Facing -Y in Blender (exports to +Z in glTF!)
        coords = [
            (cx - hw, cy, cz - hh),
            (cx + hw, cy, cz - hh),
            (cx + hw, cy, cz + hh),
            (cx - hw, cy, cz + hh),
        ]
    elif facing == "left":
        # Facing -X in Blender (side of projecting blade sign)
        coords = [
            (cx, cy + hw, cz - hh),
            (cx, cy - hw, cz - hh),
            (cx, cy - hw, cz + hh),
            (cx, cy + hw, cz + hh),
        ]
    else:  # right (+X)
        coords = [
            (cx, cy - hw, cz - hh),
            (cx, cy + hw, cz - hh),
            (cx, cy + hw, cz + hh),
            (cx, cy - hw, cz + hh),
        ]
    vs = [bm.verts.new(c) for c in coords]
    f = bm.faces.new(vs)
    f.material_index = mat_idx
    f.smooth = False
    uvs = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]
    for loop, uv in zip(f.loops, uvs):
        loop[uv_layer].uv = uv


def add_cyl(bm, center, r, length, axis="Z", segs=12, mat_idx=0):
    ret = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r, radius2=r, depth=length)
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


def add_neon_rect(bm, cx, cy, cz, w, h, tube_r, mat_idx):
    """Crisp glowing tubular neon rectangle frame around a signboard."""
    add_cyl(bm, (cx, cy, cz + h * 0.5), tube_r, w, "X", 8, mat_idx)
    add_cyl(bm, (cx, cy, cz - h * 0.5), tube_r, w, "X", 8, mat_idx)
    add_cyl(bm, (cx - w * 0.5, cy, cz), tube_r, h, "Z", 8, mat_idx)
    add_cyl(bm, (cx + w * 0.5, cy, cz), tube_r, h, "Z", 8, mat_idx)


def add_door_and_window(bm, frame_mat, glass_mat, interior_mat, handle_mat, style="modern"):
    """Detailed ground-floor storefront facade (5.4m wide × 3.2m tall) with double entrance door + display window."""
    # Back illuminated shop interior plane (flush at Y=-0.04)
    add_box(bm, (0.0, -0.06, 1.60), (5.20, 0.08, 3.10), interior_mat)
    # Recessed tinted reflective shopfront glass (Y=-0.16)
    add_box(bm, (0.0, -0.15, 1.55), (5.00, 0.04, 2.86), glass_mat)
    # Outer architectural surround pilasters & kickplate
    for sx in (-2.58, 2.58):
        add_box(bm, (sx, -0.22, 1.65), (0.28, 0.44, 3.30), frame_mat, bevel=0.015)
    add_box(bm, (0.0, -0.20, 0.14), (5.36, 0.36, 0.28), frame_mat, bevel=0.01)
    add_box(bm, (0.0, -0.22, 3.16), (5.44, 0.44, 0.24), frame_mat, bevel=0.015)

    # Double entrance door on left side (X = -1.35, width 1.72m, height 2.38m)
    door_x = -1.35
    add_box(bm, (door_x, -0.22, 2.42), (1.84, 0.18, 0.12), frame_mat)
    for dx in (-0.88, 0.0, 0.88):
        add_box(bm, (door_x + dx, -0.21, 1.24), (0.08, 0.14, 2.38), frame_mat)
    # Brass / steel vertical push-pull door handles
    for hx in (-0.14, 0.14):
        add_cyl(bm, (door_x + hx, -0.32, 1.12), 0.022, 0.62, "Z", 10, handle_mat)

    # Wide panoramic shop display window on right side (X = +1.05, width 2.75m)
    add_box(bm, (1.05, -0.22, 0.58), (2.82, 0.26, 0.72), frame_mat, bevel=0.012)
    add_box(bm, (1.05, -0.21, 2.42), (2.82, 0.14, 0.10), frame_mat)
    add_box(bm, (1.05, -0.21, 1.50), (0.07, 0.12, 1.84), frame_mat)


def add_projecting_neon_blade(bm, uv_layer, side_x, z_center, blade_h, blade_depth, steel_mat, blade_mat, neon_mat):
    """Iconic Hong Kong / GBA projecting vertical neon blade sign mounted on steel brackets!"""
    cy = -0.35 - blade_depth * 0.5
    # Twin cantilevered steel mounting brackets anchored to facade
    for bz in (z_center - blade_h * 0.34, z_center + blade_h * 0.34):
        add_box(bm, (side_x, cy * 0.55, bz), (0.07, blade_depth + 0.45, 0.07), steel_mat)
    # Thin metal sign housing
    add_box(bm, (side_x, cy, z_center), (0.14, blade_depth, blade_h), steel_mat, bevel=0.012)
    # Left & right UV-mapped vertical glowing sign faces
    add_uv_panel(bm, uv_layer, (side_x - 0.078, cy, z_center), blade_depth - 0.10, blade_h - 0.12, "left", blade_mat)
    add_uv_panel(bm, uv_layer, (side_x + 0.078, cy, z_center), blade_depth - 0.10, blade_h - 0.12, "right", blade_mat)
    # Glowing neon border tubes on both outer faces of the projecting blade!
    for ox in (-0.088, 0.088):
        add_cyl(bm, (side_x + ox, cy, z_center + blade_h * 0.47), 0.024, blade_depth, "Y", 8, neon_mat)
        add_cyl(bm, (side_x + ox, cy, z_center - blade_h * 0.47), 0.024, blade_depth, "Y", 8, neon_mat)
        add_cyl(bm, (side_x + ox, cy - blade_depth * 0.47, z_center), 0.024, blade_h, "Z", 8, neon_mat)
        add_cyl(bm, (side_x + ox, cy + blade_depth * 0.47, z_center), 0.024, blade_h, "Z", 8, neon_mat)


def build_storefront(kind: str):
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    # Shared material slots (consistent names so runtime JS can swap shop names & boost night neon!)
    # 0: Frame, 1: Glass, 2: WarmInterior, 3: SignFace (UV), 4: BladeSign (UV),
    # 5: NeonPrimary, 6: NeonAccent, 7: Metal/Brass, 8: Awning/Lantern
    if kind == "cantonese":
        mats = [
            make_mat("Mat_Frame", (0.28, 0.09, 0.07, 1.0), roughness=0.45, coat=0.3),
            make_mat("Mat_Glass", (0.08, 0.12, 0.15, 1.0), metallic=0.15, roughness=0.06, coat=1.0),
            make_mat("Mat_WarmInterior", (0.98, 0.84, 0.58, 1.0), roughness=0.3, emission=(1.0, 0.82, 0.48, 1.0), emission_strength=1.4),
            make_mat("Mat_SignFace", (0.95, 0.95, 0.95, 1.0), roughness=0.25, emission=(1.0, 0.96, 0.88, 1.0), emission_strength=0.9),
            make_mat("Mat_BladeSign", (0.95, 0.95, 0.95, 1.0), roughness=0.22, emission=(1.0, 0.92, 0.82, 1.0), emission_strength=1.1),
            make_mat("Mat_NeonPrimary", (1.0, 0.22, 0.16, 1.0), roughness=0.12, emission=(1.0, 0.18, 0.12, 1.0), emission_strength=5.5),
            make_mat("Mat_NeonAccent", (1.0, 0.78, 0.18, 1.0), roughness=0.12, emission=(1.0, 0.76, 0.14, 1.0), emission_strength=4.8),
            make_mat("Mat_Brass", (0.82, 0.65, 0.24, 1.0), metallic=0.88, roughness=0.22),
            make_mat("Mat_Lantern", (0.92, 0.16, 0.10, 1.0), roughness=0.35, emission=(1.0, 0.34, 0.10, 1.0), emission_strength=2.8),
        ]
        add_door_and_window(bm, 0, 1, 2, 7, "cantonese")
        # Horizontal signboard housing + UV fascia + glowing neon frame
        add_box(bm, (0.0, -0.34, 3.82), (5.36, 0.36, 1.12), 0, bevel=0.025)
        add_uv_panel(bm, uv_layer, (0.0, -0.53, 3.82), 5.08, 0.92, "front", 3)
        add_neon_rect(bm, 0.0, -0.54, 3.82, 5.18, 1.00, 0.028, 6)
        # Iconic projecting vertical Cantonese neon blade sign on right edge
        add_projecting_neon_blade(bm, uv_layer, 2.58, 3.95, 2.45, 0.92, 7, 4, 5)
        # Two warm glowing red Cantonese lanterns flanking the entrance
        for lx in (-2.25, 2.05):
            add_cyl(bm, (lx, -0.58, 2.88), 0.22, 0.42, "Z", 12, 8)
            add_cyl(bm, (lx, -0.58, 3.16), 0.02, 0.24, "Z", 6, 7)

    elif kind == "neon-bar":
        mats = [
            make_mat("Mat_Frame", (0.10, 0.12, 0.15, 1.0), metallic=0.55, roughness=0.38),
            make_mat("Mat_Glass", (0.05, 0.08, 0.14, 1.0), metallic=0.2, roughness=0.05, coat=1.0),
            make_mat("Mat_WarmInterior", (0.96, 0.72, 0.45, 1.0), roughness=0.3, emission=(0.98, 0.65, 0.32, 1.0), emission_strength=1.5),
            make_mat("Mat_SignFace", (0.95, 0.95, 0.95, 1.0), roughness=0.22, emission=(0.92, 0.98, 1.0, 1.0), emission_strength=1.1),
            make_mat("Mat_BladeSign", (0.95, 0.95, 0.95, 1.0), roughness=0.20, emission=(1.0, 0.92, 0.98, 1.0), emission_strength=1.3),
            make_mat("Mat_NeonPrimary", (0.08, 0.92, 0.98, 1.0), roughness=0.10, emission=(0.06, 0.90, 1.0, 1.0), emission_strength=6.5),
            make_mat("Mat_NeonAccent", (0.98, 0.18, 0.68, 1.0), roughness=0.10, emission=(1.0, 0.16, 0.66, 1.0), emission_strength=6.0),
            make_mat("Mat_Steel", (0.62, 0.65, 0.70, 1.0), metallic=0.88, roughness=0.24),
            make_mat("Mat_Awning", (0.12, 0.24, 0.46, 1.0), roughness=0.72),
        ]
        add_door_and_window(bm, 0, 1, 2, 7, "neon")
        # Angled retractable street awning over the window & door
        add_box(bm, (0.0, -0.78, 2.98), (5.30, 1.25, 0.08), 8, (0.34, 0, 0), bevel=0.01)
        add_box(bm, (0.0, -1.36, 2.70), (5.30, 0.06, 0.26), 8)
        # Glowing cyan & magenta double-tier neon signboard
        add_box(bm, (0.0, -0.34, 3.88), (5.34, 0.34, 1.10), 0, bevel=0.02)
        add_uv_panel(bm, uv_layer, (0.0, -0.52, 3.88), 5.06, 0.90, "front", 3)
        add_neon_rect(bm, 0.0, -0.54, 3.88, 5.18, 0.98, 0.030, 5)
        add_neon_rect(bm, 0.0, -0.54, 3.88, 5.32, 1.12, 0.020, 6)
        # Tall iconic Hong Kong projecting neon blade sign!
        add_projecting_neon_blade(bm, uv_layer, -2.58, 4.10, 2.75, 1.02, 7, 4, 6)

    elif kind == "cafe":
        mats = [
            make_mat("Mat_Frame", (0.34, 0.22, 0.13, 1.0), roughness=0.52),
            make_mat("Mat_Glass", (0.07, 0.10, 0.12, 1.0), metallic=0.15, roughness=0.05, coat=1.0),
            make_mat("Mat_WarmInterior", (1.0, 0.88, 0.68, 1.0), roughness=0.3, emission=(1.0, 0.86, 0.60, 1.0), emission_strength=1.5),
            make_mat("Mat_SignFace", (0.96, 0.95, 0.92, 1.0), roughness=0.25, emission=(1.0, 0.97, 0.90, 1.0), emission_strength=0.85),
            make_mat("Mat_BladeSign", (0.96, 0.95, 0.92, 1.0), roughness=0.25, emission=(1.0, 0.96, 0.88, 1.0), emission_strength=1.0),
            make_mat("Mat_NeonPrimary", (1.0, 0.82, 0.42, 1.0), roughness=0.15, emission=(1.0, 0.80, 0.36, 1.0), emission_strength=4.5),
            make_mat("Mat_NeonAccent", (0.28, 0.86, 0.62, 1.0), roughness=0.15, emission=(0.24, 0.84, 0.58, 1.0), emission_strength=4.0),
            make_mat("Mat_Steel", (0.18, 0.19, 0.21, 1.0), metallic=0.75, roughness=0.32),
            make_mat("Mat_Awning", (0.14, 0.34, 0.24, 1.0), roughness=0.78),
        ]
        add_door_and_window(bm, 0, 1, 2, 7, "cafe")
        add_box(bm, (0.0, -0.74, 2.96), (5.26, 1.15, 0.08), 8, (0.30, 0, 0), bevel=0.01)
        add_box(bm, (0.0, -0.32, 3.76), (5.30, 0.30, 0.96), 0, bevel=0.02)
        add_uv_panel(bm, uv_layer, (0.0, -0.48, 3.76), 5.02, 0.78, "front", 3)
        add_neon_rect(bm, 0.0, -0.50, 3.76, 5.12, 0.86, 0.022, 5)
        add_projecting_neon_blade(bm, uv_layer, 2.55, 3.55, 1.45, 0.82, 7, 4, 6)

    elif kind == "convenience":
        mats = [
            make_mat("Mat_Frame", (0.86, 0.88, 0.90, 1.0), metallic=0.35, roughness=0.28),
            make_mat("Mat_Glass", (0.10, 0.16, 0.20, 1.0), metallic=0.12, roughness=0.04, coat=1.0),
            make_mat("Mat_WarmInterior", (0.96, 0.98, 1.0, 1.0), roughness=0.25, emission=(0.94, 0.97, 1.0, 1.0), emission_strength=1.8),
            make_mat("Mat_SignFace", (0.98, 0.98, 0.98, 1.0), roughness=0.20, emission=(0.98, 0.98, 1.0, 1.0), emission_strength=1.2),
            make_mat("Mat_BladeSign", (0.98, 0.98, 0.98, 1.0), roughness=0.20, emission=(0.98, 0.98, 1.0, 1.0), emission_strength=1.2),
            make_mat("Mat_NeonPrimary", (0.08, 0.78, 0.42, 1.0), roughness=0.12, emission=(0.06, 0.80, 0.40, 1.0), emission_strength=5.2),
            make_mat("Mat_NeonAccent", (1.0, 0.42, 0.08, 1.0), roughness=0.12, emission=(1.0, 0.40, 0.06, 1.0), emission_strength=5.0),
            make_mat("Mat_Steel", (0.65, 0.68, 0.72, 1.0), metallic=0.85, roughness=0.22),
            make_mat("Mat_Awning", (0.16, 0.18, 0.22, 1.0), roughness=0.5),
        ]
        add_door_and_window(bm, 0, 1, 2, 7, "convenience")
        # Full-width bright backlit convenience-store fascia + dual color neon trim bars
        add_box(bm, (0.0, -0.36, 3.78), (5.44, 0.42, 1.12), 8, bevel=0.02)
        add_uv_panel(bm, uv_layer, (0.0, -0.58, 3.78), 5.20, 0.94, "front", 3)
        add_cyl(bm, (0.0, -0.60, 4.30), 0.032, 5.36, "X", 8, 5)
        add_cyl(bm, (0.0, -0.60, 3.26), 0.032, 5.36, "X", 8, 6)
        add_projecting_neon_blade(bm, uv_layer, 2.62, 3.85, 1.85, 0.86, 7, 4, 5)

    else:  # arcade (广府骑楼 / 澳葡商铺)
        mats = [
            make_mat("Mat_Frame", (0.80, 0.75, 0.65, 1.0), roughness=0.72),
            make_mat("Mat_Glass", (0.08, 0.11, 0.14, 1.0), metallic=0.15, roughness=0.06, coat=1.0),
            make_mat("Mat_WarmInterior", (1.0, 0.86, 0.60, 1.0), roughness=0.3, emission=(1.0, 0.82, 0.50, 1.0), emission_strength=1.4),
            make_mat("Mat_SignFace", (0.96, 0.94, 0.88, 1.0), roughness=0.25, emission=(1.0, 0.95, 0.84, 1.0), emission_strength=0.95),
            make_mat("Mat_BladeSign", (0.96, 0.94, 0.88, 1.0), roughness=0.25, emission=(1.0, 0.94, 0.82, 1.0), emission_strength=1.1),
            make_mat("Mat_NeonPrimary", (1.0, 0.72, 0.18, 1.0), roughness=0.12, emission=(1.0, 0.70, 0.14, 1.0), emission_strength=5.0),
            make_mat("Mat_NeonAccent", (0.14, 0.76, 0.68, 1.0), roughness=0.12, emission=(0.12, 0.78, 0.68, 1.0), emission_strength=4.5),
            make_mat("Mat_Iron", (0.14, 0.16, 0.18, 1.0), metallic=0.80, roughness=0.36),
            make_mat("Mat_TileTrim", (0.12, 0.36, 0.30, 1.0), roughness=0.28, coat=0.7),
        ]
        add_door_and_window(bm, 0, 1, 2, 7, "arcade")
        # Moulded cornice + Lingnan glazed tile eaves + vintage neon plaque
        add_box(bm, (0.0, -0.44, 3.22), (5.52, 0.58, 0.20), 8, bevel=0.02)
        add_box(bm, (0.0, -0.34, 3.84), (5.32, 0.34, 1.02), 0, bevel=0.025)
        add_uv_panel(bm, uv_layer, (0.0, -0.52, 3.84), 5.00, 0.84, "front", 3)
        add_neon_rect(bm, 0.0, -0.54, 3.84, 5.10, 0.92, 0.026, 5)
        add_projecting_neon_blade(bm, uv_layer, -2.56, 3.92, 2.25, 0.90, 7, 4, 6)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"GBA_Shop_{kind}")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(f"GBA_Shop_{kind}", mesh)
    for m in mats:
        obj.data.materials.append(m)
    bpy.context.collection.objects.link(obj)
    obj["preserveFacade"] = True
    return obj


def main():
    out_path, kind = parse_args()
    reset_scene()
    build_storefront(kind)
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
    print(f"[build_gba_storefronts] Exported {kind} -> {out_path}")


if __name__ == "__main__":
    main()
