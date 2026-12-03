"""
Build 4 bespoke 1:1 Blender Draco GLBs completing the full Zhuhai Chimelong International Ocean Resort:
  1. zh-chimelong-spaceship.glb         (珠海长隆飞船乐园 / 宇宙飞船 — 全球最大室内主题乐园)
  2. zh-chimelong-walrus-rapids.glb     (海象山 · 超级激流勇进)
  3. zh-chimelong-iceberg-coaster.glb   (极地探险 · 冰山过山车雪峰)
  4. zh-chimelong-hengqin-bay-hotel.glb (横琴湾酒店 · 海豚湾城堡与富祥河码头)
"""
import math
import os
import bpy

OUT_DIR = os.path.abspath("client/public/models/world/landmarks/pack100")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, metallic=0.0, roughness=0.45, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
        if emission is not None and emission_strength > 0:
            bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def set_smooth(obj):
    if obj.type == "MESH":
        for p in obj.data.polygons:
            p.use_smooth = True


def add_box(name, loc, size, mat, rot=(0, 0, 0), bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if bevel > 0:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.data.materials.append(mat)
    if bevel > 0:
        set_smooth(obj)
    return obj


def add_cyl(name, loc, radius, depth, mat, verts=20, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def add_cone(name, loc, r1, r2, depth, mat, verts=16, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def add_sphere(name, loc, radius, mat, scale=(1, 1, 1), segs=24, rings=14):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=radius, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def add_torus(name, loc, maj_r, min_r, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(
        major_segments=28, minor_segments=10,
        major_radius=maj_r, minor_radius=min_r,
        location=loc, rotation=rot,
    )
    obj = bpy.context.active_object
    obj.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def export_glb(filename):
    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_materials="EXPORT",
        export_yup=True,
    )
    print(f"[OK] {filename} ({os.path.getsize(out_path)/1024:.1f} KB)")


def build_chimelong_spaceship():
    """珠海长隆飞船乐园（宇宙飞船）—— 未来感流线型银蓝太空飞船巨构"""
    clear_scene()
    m_hull = make_mat("ShipSilver", (0.86, 0.90, 0.95), metallic=0.62, roughness=0.22)
    m_navy = make_mat("ShipNavy", (0.08, 0.16, 0.30), metallic=0.55, roughness=0.26)
    m_glass = make_mat("ShipGlass", (0.14, 0.56, 0.82), metallic=0.65, roughness=0.10)
    m_cyan = make_mat("ThrusterCyan", (0.20, 0.88, 1.0), emission=(0.18, 0.86, 1.0), emission_strength=3.0)
    m_gold = make_mat("ShipGold", (0.94, 0.76, 0.28), metallic=0.75, roughness=0.22)

    # Massive sleek futuristic spaceship fuselage (118m long x 46m wide)
    add_sphere("MainFuselage", (0, 0, 14.0), 22.0, m_hull, scale=(2.65, 1.05, 0.72), segs=32, rings=18)
    add_sphere("UpperBridgeDome", (-12, 0, 24.5), 14.0, m_glass, scale=(1.55, 0.82, 0.55), segs=24, rings=14)
    # Forward tapered cosmic nose cone + glowing cyan navigation ring
    add_cone("NoseCone", (-54, 0, 13.5), 13.5, 1.5, 24.0, m_navy, verts=24, rot=(0, -math.pi / 2, 0))
    add_torus("NoseHalo", (-42, 0, 13.5), 13.8, 0.65, m_cyan, rot=(0, math.pi / 2, 0))
    # Twin swept side stabilizer wings + glowing cyan plasma thruster rings at stern
    for side in (-1, 1):
        add_box(f"Wing_{side}", (14, side * 26, 12.0), (42, 16, 2.4), m_navy, rot=(side * 0.08, 0, side * 0.28), bevel=0.35)
        add_torus(f"Thruster_{side}", (52, side * 12, 13.0), 6.2, 0.85, m_cyan, rot=(0, math.pi / 2, 0))
        add_cyl(f"EnginePod_{side}", (44, side * 12, 13.0), 5.8, 16.0, m_navy, verts=20, rot=(0, math.pi / 2, 0))
    # Arrival entrance portal + glowing gold/cyan fascia
    add_box("ArrivalPlaza", (-10, 24, 0.35), (46, 16, 0.7), m_navy)
    add_box("EntryCanopy", (-10, 22, 7.5), (28, 7.5, 0.85), m_gold, bevel=0.15)
    add_box("EntryLED", (-10, 25.8, 7.5), (24, 0.35, 1.1), m_cyan)
    export_glb("zh-chimelong-spaceship.glb")


def build_walrus_rapids():
    """海象山 · 超级激流勇进（双轨俯冲水道 + 飞溅水幕池）"""
    clear_scene()
    m_rock = make_mat("CoastalRock", (0.56, 0.46, 0.38), roughness=0.82)
    m_water = make_mat("RapidsWater", (0.10, 0.64, 0.88), metallic=0.15, roughness=0.08)
    m_steel = make_mat("FlumeSteel", (0.76, 0.78, 0.82), metallic=0.68, roughness=0.28)
    m_foam = make_mat("SplashFoam", (0.90, 0.97, 1.0), emission=(0.75, 0.94, 1.0), emission_strength=1.4)

    # Sculpted Walrus Mountain rocky crags
    add_cone("RockPeakMain", (0, -8, 14.0), 22.0, 5.0, 28.0, m_rock, verts=10)
    add_cone("RockPeakLeft", (-16, -4, 9.5), 14.0, 3.0, 19.0, m_rock, verts=9)
    add_cone("RockPeakRight", (16, -2, 10.5), 15.0, 3.5, 21.0, m_rock, verts=9)
    # Steep flume drop chute + splashdown lagoon
    add_box("DropChute", (0, 6.5, 10.5), (5.2, 26.0, 1.2), m_steel, rot=(0.56, 0, 0))
    add_box("ChuteWater", (0, 6.6, 11.15), (4.2, 25.6, 0.35), m_water, rot=(0.56, 0, 0))
    add_box("SplashLagoon", (0, 22.0, 0.35), (26.0, 14.0, 0.7), m_water)
    add_sphere("SplashPlumeL", (-3.8, 19.5, 3.2), 2.8, m_foam, scale=(1.1, 1.4, 1.6))
    add_sphere("SplashPlumeR", (3.8, 19.5, 3.2), 2.8, m_foam, scale=(1.1, 1.4, 1.6))
    export_glb("zh-chimelong-walrus-rapids.glb")


def build_iceberg_coaster():
    """极地探险 · 冰山过山车雪峰"""
    clear_scene()
    m_ice = make_mat("GlacierIce", (0.78, 0.92, 0.98), metallic=0.18, roughness=0.18)
    m_snow = make_mat("PolarSnow", (0.95, 0.98, 1.0), roughness=0.52)
    m_track = make_mat("IceCoasterTrack", (0.12, 0.54, 0.86), metallic=0.72, roughness=0.24)
    m_aurora = make_mat("AuroraCyan", (0.28, 0.95, 0.85), emission=(0.25, 0.92, 0.82), emission_strength=2.2)

    add_cone("IcePeakCenter", (0, 0, 16.5), 18.0, 1.8, 33.0, m_snow, verts=7)
    add_cone("IcePeakEast", (13, 5, 11.5), 12.0, 1.2, 23.0, m_ice, verts=6)
    add_cone("IcePeakWest", (-14, -4, 12.5), 13.0, 1.4, 25.0, m_ice, verts=6)
    # Coaster track arch emerging from glacier tunnel
    add_torus("GlacierTrackArch", (0, 12.0, 6.5), 11.5, 0.55, m_track, rot=(math.pi / 2, 0, 0))
    add_torus("AuroraRing", (0, 0, 26.5), 9.5, 0.35, m_aurora, rot=(0.25, 0.15, 0))
    export_glb("zh-chimelong-iceberg-coaster.glb")


def build_hengqin_bay_hotel():
    """横琴湾酒店 · 地中海海豚湾双塔城堡与富祥河游船码头"""
    clear_scene()
    m_coral = make_mat("HotelCoral", (0.93, 0.78, 0.62), roughness=0.45)
    m_roof = make_mat("OceanBlueRoof", (0.14, 0.44, 0.72), metallic=0.28, roughness=0.30)
    m_gold = make_mat("CastleGold", (0.92, 0.72, 0.28), metallic=0.72, roughness=0.22)
    m_glass = make_mat("HotelGlass", (0.18, 0.48, 0.68), metallic=0.55, roughness=0.14)
    m_glow = make_mat("WarmCrown", (1.0, 0.88, 0.52), emission=(1.0, 0.84, 0.42), emission_strength=2.4)

    # Grand Mediterranean resort podium + twin curved hotel wings
    add_box("ResortCenter", (0, 0, 14.0), (46, 26, 28), m_coral, bevel=0.3)
    add_box("CenterGlass", (0, 13.15, 13.5), (32, 0.35, 22), m_glass)
    for side in (-1, 1):
        add_box(f"Wing_{side}", (side * 34, 6, 11.5), (26, 20, 23), m_coral, rot=(0, 0, -side * 0.22), bevel=0.25)
        add_cyl(f"Turret_{side}", (side * 22, 12, 18.0), 5.2, 36.0, m_coral, verts=16)
        add_cone(f"TurretRoof_{side}", (side * 22, 12, 39.5), 5.8, 0.3, 7.5, m_roof, verts=16)
        add_sphere(f"Finial_{side}", (side * 22, 12, 43.5), 0.75, m_gold)
    # Central Dolphin Dome + glowing crown + Fuxiang River boat jetty
    add_sphere("DolphinDome", (0, 0, 28.5), 11.5, m_roof, scale=(1.1, 1.0, 0.78))
    add_torus("DomeGlow", (0, 0, 28.5), 11.8, 0.45, m_glow)
    add_box("RiverJetty", (0, 22.0, 0.35), (16, 14, 0.7), m_coral)
    export_glb("zh-chimelong-hengqin-bay-hotel.glb")


def main():
    build_chimelong_spaceship()
    build_walrus_rapids()
    build_iceberg_coaster()
    build_hengqin_bay_hotel()
    print("All 4 Zhuhai Chimelong flagship GLBs built successfully.")


if __name__ == "__main__":
    main()
