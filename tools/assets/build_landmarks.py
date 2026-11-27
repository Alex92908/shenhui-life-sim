"""Bake Greater Bay Area cultural and skyline landmark GLBs in Blender."""

import math
from pathlib import Path
import bpy

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "client/public/models/world/landmarks"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def linear(channel):
    return channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4


def hex_rgba(hex_str):
    srgb = [int(hex_str[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return (*map(linear, srgb), 1.0)


def make_mat(name, hex_str, roughness=0.45, metallic=0.0, emissive=None, emissive_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = hex_rgba(hex_str)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if emissive and "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = hex_rgba(emissive)
            bsdf.inputs["Emission Strength"].default_value = emissive_strength
    return mat


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block in list(bpy.data.meshes):
        bpy.data.meshes.remove(block)
    for block in list(bpy.data.materials):
        bpy.data.materials.remove(block)


def add_part(name, kind, loc, scale, rot=(0.0, 0.0, 0.0), mat=None, vertices=16, bevel=0.0):
    if kind == "cylinder":
        bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=0.5, depth=1.0, location=loc, rotation=rot)
    elif kind == "cone":
        bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=0.5, radius2=0.05, depth=1.0, location=loc, rotation=rot)
    elif kind == "torus":
        bpy.ops.mesh.primitive_torus_add(major_radius=0.5, minor_radius=0.04, major_segments=28, minor_segments=10, location=loc, rotation=rot)
    elif kind == "sphere":
        bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=14, radius=0.5, location=loc, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if bevel > 0:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 1
        bpy.ops.object.modifier_apply(modifier=mod.name)
    if mat:
        obj.data.materials.append(mat)
    return obj


def export_glb(filename):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = filename.replace(".glb", "")
    obj.data.validate(verbose=False)
    path = OUT_DIR / filename
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_yup=True)
    print(f"LANDMARK {filename} polygons={len(obj.data.polygons)} bytes={path.stat().st_size}")
    clear_scene()


def build_ancient_gate():
    # Nantou Ancient City Gate / Dapeng Fortress / Zhongshan Sunwen Gate / Zhaoqing Song Wall
    clear_scene()
    mat_brick = make_mat("GateBrick", "6e6963", roughness=0.88)
    mat_red = make_mat("GateRed", "8f2d24", roughness=0.65)
    mat_roof = make_mat("GateTile", "2d3033", roughness=0.72)
    mat_gold = make_mat("GateGold", "d6a84b", roughness=0.35, metallic=0.55, emissive="ffe09e", emissive_strength=0.35)

    # Massive stone fortress wall base with central arched tunnel
    add_part("WallLeft", "cube", (-6.2, 0, 3.2), (7.6, 6.2, 6.4), mat=mat_brick, bevel=0.08)
    add_part("WallRight", "cube", (6.2, 0, 3.2), (7.6, 6.2, 6.4), mat=mat_brick, bevel=0.08)
    add_part("WallBridge", "cube", (0, 0, 5.0), (4.8, 6.2, 2.8), mat=mat_brick, bevel=0.06)
    # Battlements (crenellations)
    for x in range(-9, 10, 2):
        add_part(f"MerlonF_{x}", "cube", (x, -2.85, 6.75), (1.1, 0.5, 0.7), mat=mat_brick)
        add_part(f"MerlonB_{x}", "cube", (x, 2.85, 6.75), (1.1, 0.5, 0.7), mat=mat_brick)
    # Upper Lingnan watchtower pavilion
    add_part("PavilionCore", "cube", (0, 0, 8.2), (9.8, 4.4, 3.6), mat=mat_red)
    for x in (-4.4, -1.5, 1.5, 4.4):
        for y in (-2.0, 2.0):
            add_part(f"Pillar_{x}_{y}", "cylinder", (x, y, 8.2), (0.34, 0.34, 3.6), mat=mat_red, vertices=12)
    # Double-tier sweeping eaves
    add_part("EaveLower", "cube", (0, 0, 10.1), (12.4, 6.4, 0.45), mat=mat_roof, bevel=0.08)
    add_part("PavilionUpper", "cube", (0, 0, 11.2), (7.4, 3.4, 1.8), mat=mat_red)
    add_part("EaveUpper", "cone", (0, 0, 12.6), (10.2, 5.4, 1.5), rot=(0, 0, math.pi / 4), mat=mat_roof, vertices=4)
    add_part("RoofRidge", "cube", (0, 0, 13.35), (5.8, 0.45, 0.45), mat=mat_gold)
    add_part("Plaque", "cube", (0, -2.35, 9.6), (2.8, 0.18, 0.85), mat=mat_gold)
    export_glb("landmark-ancient-gate.glb")


def build_pagoda():
    # Huizhou West Lake Sizhou Pagoda / Foshan Zumiao / Macau Ruins & Historic Towers / Wong Tai Sin
    clear_scene()
    mat_stone = make_mat("PagodaStone", "bfb6a4", roughness=0.82)
    mat_wall = make_mat("PagodaWall", "e8dcc8", roughness=0.72)
    mat_crimson = make_mat("PagodaCrimson", "942c22", roughness=0.58)
    mat_tile = make_mat("PagodaTile", "2c3438", roughness=0.62)
    mat_spire = make_mat("PagodaSpire", "d9ad4a", roughness=0.28, metallic=0.65, emissive="ffdf94", emissive_strength=0.4)

    add_part("BasePlatform", "cylinder", (0, 0, 0.9), (11.5, 11.5, 1.8), mat=mat_stone, vertices=8)
    z = 1.8
    for tier in range(7):
        scale = 1.0 - tier * 0.095
        h = 3.2 * (1.0 - tier * 0.05)
        r = 7.4 * scale
        add_part(f"Body_{tier}", "cylinder", (0, 0, z + h / 2), (r, r, h), mat=mat_wall if tier % 2 == 0 else mat_crimson, vertices=8)
        add_part(f"Eave_{tier}", "cone", (0, 0, z + h + 0.38), (r * 1.48, r * 1.48, 0.88), mat=mat_tile, vertices=8)
        add_part(f"Balcony_{tier}", "cylinder", (0, 0, z + 0.22), (r * 1.15, r * 1.15, 0.35), mat=mat_crimson, vertices=8)
        z += h + 0.42
    add_part("TopFinial", "cone", (0, 0, z + 2.2), (1.4, 1.4, 4.4), mat=mat_spire, vertices=12)
    export_glb("landmark-pagoda.glb")


def build_supertall_spire():
    # Ping An Finance Center / Canton Tower / KK100 / IFC / Shun Hing Square / Macau Tower
    clear_scene()
    mat_podium = make_mat("SpirePodium", "7a8288", roughness=0.52, metallic=0.25)
    mat_glass = make_mat("SpireGlass", "6e9ab2", roughness=0.18, metallic=0.62, emissive="8ec5e6", emissive_strength=0.18)
    mat_chevron = make_mat("SpireSteel", "cfd7dc", roughness=0.28, metallic=0.78)
    mat_beacon = make_mat("SpireBeacon", "ffdf8e", roughness=0.2, metallic=0.3, emissive="ffe49e", emissive_strength=1.4)

    add_part("Podium", "cube", (0, 0, 6.0), (26.0, 22.0, 12.0), mat=mat_podium, bevel=0.2)
    # Tapered 8-sided glass megatower with exterior steel diagrid fins
    tiers = [
        (12.0, 44.0, 18.0, 14.5),
        (56.0, 42.0, 14.5, 11.2),
        (98.0, 36.0, 11.2, 7.6),
        (134.0, 22.0, 7.6, 3.2),
    ]
    for idx, (z0, h, w0, w1) in enumerate(tiers):
        mid = (w0 + w1) * 0.5
        add_part(f"TowerTier_{idx}", "cylinder", (0, 0, z0 + h / 2), (mid, mid, h), mat=mat_glass, vertices=8)
        add_part(f"Belt_{idx}", "cylinder", (0, 0, z0 + h), (w1 * 1.06, w1 * 1.06, 1.4), mat=mat_chevron, vertices=8)
    for corner in range(4):
        ang = corner * math.pi / 2 + math.pi / 4
        cx = math.cos(ang) * 6.2
        cy = math.sin(ang) * 6.2
        add_part(f"CornerFin_{corner}", "cube", (cx, cy, 74.0), (0.95, 0.95, 124.0), rot=(0, 0, ang), mat=mat_chevron)
    add_part("Antenna", "cylinder", (0, 0, 165.0), (0.75, 0.75, 18.0), mat=mat_chevron, vertices=10)
    add_part("Beacon", "sphere", (0, 0, 174.5), (1.6, 1.6, 1.6), mat=mat_beacon)
    export_glb("landmark-supertall-spire.glb")


def build_bay_wheel():
    # Bay Glory Ferris Wheel (欢乐港湾摩天轮) / Hong Kong Observation Wheel / Zhuhai & Foshan wheels
    clear_scene()
    mat_steel = make_mat("WheelSteel", "e6ecf0", roughness=0.28, metallic=0.72)
    mat_rim = make_mat("WheelRim", "9ad8eb", roughness=0.22, metallic=0.45, emissive="72c6e8", emissive_strength=0.55)
    mat_cabin = make_mat("WheelCabin", "d9edf5", roughness=0.16, metallic=0.35, emissive="fff0c4", emissive_strength=0.45)
    mat_base = make_mat("WheelBase", "5a656e", roughness=0.65)

    add_part("Plinth", "cube", (0, 0, 2.0), (24.0, 14.0, 4.0), mat=mat_base, bevel=0.15)
    hub_z = 36.0
    R = 28.0
    # Dual A-frame legs
    for side in (-1, 1):
        for front in (-1, 1):
            add_part(f"Leg_{side}_{front}", "cylinder", (side * 6.5, front * 3.8, hub_z / 2 + 1.5), (0.85, 0.85, hub_z + 2.0),
                     rot=(front * 0.11, -side * 0.18, 0), mat=mat_steel, vertices=10)
    add_part("Hub", "cylinder", (0, 0, hub_z), (3.4, 3.4, 4.2), rot=(math.pi / 2, 0, 0), mat=mat_steel, vertices=16)
    add_part("OuterRim", "torus", (0, 0, hub_z), (R * 2, R * 2, 1.4), rot=(math.pi / 2, 0, 0), mat=mat_rim)
    add_part("InnerRim", "torus", (0, 0, hub_z), (R * 1.72, R * 1.72, 0.9), rot=(math.pi / 2, 0, 0), mat=mat_steel)
    # 16 ovoid passenger capsules + spokes
    for i in range(16):
        ang = (i / 16) * math.pi * 2
        cx = math.cos(ang) * R
        cz = hub_z + math.sin(ang) * R
        add_part(f"Spoke_{i}", "cylinder", (cx * 0.5, 0, hub_z + (cz - hub_z) * 0.5), (0.18, 0.18, R),
                 rot=(0, math.pi / 2 - ang, 0), mat=mat_steel, vertices=8)
        add_part(f"Capsule_{i}", "sphere", (cx, 0, cz), (2.8, 2.2, 2.1), mat=mat_cabin)
    export_glb("landmark-bay-wheel.glb")


def build_stadium_shell():
    # Spring Cocoon (春茧) / Zhuhai Sun & Moon Shell (日月贝) / HK Cultural Centre / Stadium domes
    clear_scene()
    mat_plaza = make_mat("ShellPlaza", "b5afa4", roughness=0.82)
    mat_lattice = make_mat("ShellLattice", "dce3e8", roughness=0.30, metallic=0.65)
    mat_glass = make_mat("ShellGlass", "52839c", roughness=0.20, metallic=0.45, emissive="ffdca8", emissive_strength=0.35)

    add_part("Podium", "cylinder", (0, 0, 2.2), (38.0, 28.0, 4.4), mat=mat_plaza, vertices=24)
    add_part("InnerDome", "sphere", (0, 0, 4.0), (31.0, 21.0, 18.0), mat=mat_glass)
    add_part("OuterShell", "sphere", (0, 0, 4.0), (33.5, 22.8, 19.5), mat=mat_lattice)
    for rib in range(8):
        ang = (rib / 8) * math.pi
        add_part(f"ArchRib_{rib}", "torus", (0, 0, 4.2), (33.8, 23.0, 0.7), rot=(math.pi / 2, 0, ang), mat=mat_lattice)
    export_glb("landmark-stadium-shell.glb")


build_ancient_gate()
build_pagoda()
build_supertall_spire()
build_bay_wheel()
build_stadium_shell()
