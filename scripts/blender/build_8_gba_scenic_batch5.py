"""
Bake 8 bespoke 1:1 Blender Draco GLB urban, island & bridge landmarks across GBA (Batch 5 — crosses 300+ pack100 GLBs!):
  1. Hong Kong: Ocean Park Summit Maritime Train Station (hk-ocean-park-train.glb)
  2. Shenzhen: Shenzhen Bay Bridge Tilted Cable-Stayed Pylon (sz-bay-bridge-pylon.glb)
  3. Guangzhou: Haixin Curved Pedestrian Bridge at Canton Tower (gz-haixin-bridge.glb)
  4. Macau: Grand Lisboa Golden Lotus Skyscraper (mo-grand-lisboa.glb)
  5. Zhuhai: Dong'ao Island Honeymoon Pavilion & Lighthouse (zh-dongao-lighthouse.glb)
  6. Jiangmen: Shangchuan / Xiachuan Island Wave Archway (jm-chuandao-gate.glb)
  7. Foshan: Qiandenghu Kuixingge 7-Story Illuminated Pagoda (fs-qiandenghu-pavilion.glb)
  8. Dongguan: Humen Pearl River Suspension Bridge Tower (dg-humen-bridge-tower.glb)

Run headless inside sandbox:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_8_gba_scenic_batch5.py
"""
import math
import os
import sys
import bpy

OUT_DIR = "/Users/alexmbp/PycharmProjects/shenhui-life-sim/client/public/models/world/landmarks/pack100"
FONT_PATH = "/System/Library/Fonts/STHeiti Medium.ttc"
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, metallic=0.1, roughness=0.45, emission=None, emission_strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return m


def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.data.materials.append(mat)
    return obj


def add_cyl(name, loc, radius, depth, mat, verts=24, rot=(0.0, 0.0, 0.0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    return obj


def add_cone(name, loc, r1, r2, depth, mat, verts=24, rot=(0.0, 0.0, 0.0)):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    return obj


def add_sphere(name, loc, radius, mat, segs=18, rings=12, scale=(1.0, 1.0, 1.0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=radius, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.data.materials.append(mat)
    return obj


def add_cn_sign(text, loc, size, mat, rot=(math.pi / 2, 0.0, 0.0)):
    bpy.ops.object.text_add(location=loc, rotation=rot)
    t = bpy.context.active_object
    t.data.body = text
    t.data.size = size
    t.data.extrude = 0.12
    t.data.align_x = "CENTER"
    t.data.align_y = "CENTER"
    if os.path.exists(FONT_PATH):
        t.data.font = bpy.data.fonts.load(FONT_PATH, check_existing=True)
    t.data.materials.append(mat)
    bpy.ops.object.convert(target="MESH")
    return bpy.context.active_object


def export_draco(filename):
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_materials="EXPORT",
        export_yup=True,
    )
    kb = os.path.getsize(path) / 1024.0
    print(f"[OK] {filename} ({kb:.1f} KB)")


# 1. Hong Kong — Ocean Park Maritime Summit Train Station
def build_hk_ocean_park_train():
    clear_scene()
    brass = make_mat("SubBrass", (0.78, 0.58, 0.24), 0.78, 0.28)
    navy = make_mat("OceanNavy", (0.08, 0.24, 0.44), 0.3, 0.35)
    glass = make_mat("CyanPort", (0.16, 0.80, 0.96), 0.2, 0.14, (0.12, 0.75, 0.95), 1.6)
    cream = make_mat("StationCream", (0.94, 0.92, 0.86), 0.08, 0.48)

    add_box("Hall", (0, 4.8, 0), (24.0, 9.6, 14.0), cream)
    add_cyl("ArchedRoof", (0, 9.6, 0), 7.4, 24.4, navy, verts=24, rot=(0, 0, math.pi / 2))
    add_sphere("BrassDome", (0, 14.5, 0), 4.2, brass, segs=18, rings=12)
    for px in (-7.5, -2.5, 2.5, 7.5):
        add_cyl(f"Porthole_{px}", (px, 5.2, 7.1), 1.35, 0.25, glass, verts=18, rot=(math.pi / 2, 0, 0))
    add_cn_sign("香港海洋公园", (0, 11.4, 7.4), 1.5, glass)
    export_draco("hk-ocean-park-train.glb")


# 2. Shenzhen — Shenzhen Bay Bridge Tilted Cable-Stayed Pylon
def build_sz_bay_bridge_pylon(*, overlay=False):
    """Shenzhen north navigation span, in metres and Blender Z-up.

    Geometry references: Shenzhen Wanghai Road marine-use report (figures
    180+90+75, width 38.6, girder depth 4.12, tower 139.053), Tongji's
    我国独塔斜拉桥 (1:5 rake) and the fabrication paper (24 stays).
    Tower cross-sections and individual socket stations are reconstructed.
    The top of the girder sits below World2's layer-2 road surface (10.10 m).
    """
    import bmesh
    from mathutils import Vector

    clear_scene()
    concrete = make_mat("Pale structural concrete", (0.62, 0.63, 0.60), 0.0, 0.61)
    steel = make_mat("Painted steel box girder", (0.47, 0.51, 0.53), 0.22, 0.41)
    road = make_mat("Deck wearing course", (0.11, 0.12, 0.12), 0.0, 0.89)
    stay = make_mat("Stay cable sheathing", (0.76, 0.78, 0.77), 0.12, 0.36)
    socket = make_mat("Galvanized anchors and rails", (0.43, 0.45, 0.46), 0.60, 0.34)
    deck_top = 9.98
    tower_height = 139.053
    width = 38.6
    depth = 4.12
    # Center tangent from the two mapped carriageways. Positive station
    # points toward Hong Kong. glTF converts Blender +Y to world -Z.
    heading = Vector((0.535, -0.845)).normalized()

    def section(station, cross, height):
        # Approximate the broad plan curve of the north navigation span.
        offset = cross + station * station / 8000
        return Vector((heading.x * station - heading.y * offset,
                       heading.y * station + heading.x * offset, height))

    def loft(name, rings, material, bevel=0.0):
        sides = len(rings[0])
        faces = [tuple(reversed(range(sides)))]
        for row in range(len(rings) - 1):
            for v in range(sides):
                a = row * sides + v
                b = row * sides + (v + 1) % sides
                faces.append((a, b, b + sides, a + sides))
        faces.append(tuple(range((len(rings) - 1) * sides, len(rings) * sides)))
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([p for ring in rings for p in ring], [], faces)
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.data.materials.append(material)
        if bevel:
            edge = obj.modifiers.new("Rounded structural edges", "BEVEL")
            edge.width = bevel
            edge.segments = 3
            obj.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
        return obj

    def rod(name, a, b, radius, material):
        axis = b - a
        obj = add_cyl(name, (a + b) / 2, radius, axis.length, material, verts=12)
        obj.rotation_mode = "QUATERNION"
        obj.rotation_quaternion = axis.to_track_quat("Z", "Y")
        actual = obj.rotation_quaternion @ Vector((0, 0, axis.length / 2))
        assert (obj.location - actual - a).length < 1e-4
        assert (obj.location + actual - b).length < 1e-4
        for face in obj.data.polygons:
            face.use_smooth = len(face.vertices) == 4
        return obj

    def pylon_center(height):
        return max(0.0, height - deck_top) / 5

    # Tapered rectangular concrete tower with a broader pier below the girder.
    tower_sections = [(0, 13.6, 15.0), (deck_top, 10.8, 11.0),
                      (35, 8.9, 9.1), (105, 6.0, 6.6), (tower_height, 4.1, 5.0)]
    loft("Inclined concrete pylon", [
        [section(pylon_center(h) + along * length / 2, cross * (min(4.4, breadth) if overlay else breadth) / 2, h)
         for along, cross in [(-1, -1), (1, -1), (1, 1), (-1, 1)]]
        for h, length, breadth in tower_sections
    ], concrete, 0.22)

    if not overlay:
        stations = sorted({-180 + i * 5 for i in range(70)} | {0, 90, 165})
        profile = [(-width/2, deck_top), (width/2, deck_top),
                   (width/2, deck_top - 0.62), (12.1, deck_top - depth),
                   (-12.1, deck_top - depth), (-width/2, deck_top - 0.62)]
        loft("345 m streamlined steel box girder",
             [[section(s, t, h) for t, h in profile] for s in stations], steel, 0.07)
        loft("Roadway wearing surface",
             [[section(s, t, h) for t, h in [(-18.55, 9.99), (18.55, 9.99),
                                             (18.55, 9.96), (-18.55, 9.96)]] for s in stations], road)

        for station in (-180, 90, 165):
            loft(f"Pier {station:+}", [
                [section(station + a * length, t * breadth, h)
                 for a, t in [(-1, -1), (1, -1), (1, 1), (-1, 1)]]
                for h, length, breadth in [(0, 2.7, 5.0), (3.8, 2.8, 5.3),
                                           (deck_top - depth, 3.6, 8.0)]
            ], concrete, 0.23)

    if overlay:
        # Connect the sockets between the two separately streamed carriageways.
        loft("Median anchorage spine", [
            [section(s, t, h) for t, h in [(-1, 10.22), (1, 10.22), (1, 8.2), (-1, 8.2)]]
            for s in range(-165, 96, 5)
        ], socket, .08)
        for s in range(-160, 96, 10):
            rod("Cross bearer", section(s, -11, 8.3), section(s, 11, 8.3), .62, socket)

    # One cable plane in the median, with asymmetric anchorage spacing.
    for i in range(12):
        height = 72 + 5.55 * i
        for prefix, deck_station, face in [
            ("Main", -30 - 12 * i, -1), ("Back", 24 + 5.65 * i, 1),
        ]:
            tower_anchor = section(pylon_center(height) + face * (3.9 - 0.13 * i), 0, height)
            deck_anchor = section(deck_station, 0, deck_top + 0.16)
            direction = (tower_anchor - deck_anchor).normalized()
            rod(f"{prefix} stay {i+1:02}", deck_anchor, tower_anchor, 0.115 + i * 0.004, stay)
            rod(f"{prefix} deck socket {i+1:02}", deck_anchor - direction * 0.18,
                deck_anchor + direction * 1.45, 0.23, socket)
            rod(f"{prefix} tower socket {i+1:02}", tower_anchor - direction * 0.8,
                tower_anchor + direction * 0.18, 0.21, socket)

    if not overlay:
        for side in (-1, 1):
            cross = side * 18.85
            for h, label in [(deck_top + 0.38, "outer barrier"), (deck_top + 0.92, "rail")]:
                loft(f"{side:+} {label}", [
                    [section(s, cross + dt, h + dh)
                     for dt, dh in [(-0.13, 0.14), (0.13, 0.14), (0.13, -0.14), (-0.13, -0.14)]]
                    for s in stations
                ], socket)

    # Apply geometry modifiers and batch by material for predictable draw calls.
    for material in ((concrete, stay, socket) if overlay else (concrete, steel, road, stay, socket)):
        objects = [obj for obj in bpy.context.scene.objects if obj.active_material == material]
        bpy.ops.object.select_all(action="DESELECT")
        for obj in objects:
            bpy.context.view_layer.objects.active = obj
            for modifier in list(obj.modifiers):
                bpy.ops.object.modifier_apply(modifier=modifier.name)
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objects[0]
        bpy.ops.object.join()
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        objects[0].name = material.name

    bpy.context.view_layer.update()
    corners = [obj.matrix_world @ vertex.co
               for obj in bpy.context.scene.objects for vertex in obj.data.vertices]
    lo = [min(p[i] for p in corners) for i in range(3)]
    hi = [max(p[i] for p in corners) for i in range(3)]
    print("Bridge bounds (ENU X, Z, elevation):", lo[0], -hi[1], lo[2], hi[0], -lo[1], hi[2])
    export_draco("sz-bay-bridge-pylon.glb")


# 3. Guangzhou — Haixin Curved Pedestrian Bridge at Canton Tower
def build_gz_haixin_bridge():
    clear_scene()
    white = make_mat("HaixinWhite", (0.96, 0.97, 0.99), 0.35, 0.28)
    warm_deck = make_mat("TimberDeck", (0.68, 0.48, 0.30), 0.08, 0.6)
    neon = make_mat("HaixinGold", (1.0, 0.86, 0.42), 0.2, 0.18, (1.0, 0.82, 0.32), 2.2)

    # Sweeping curved pedestrian bridge deck + inclined harp arch spanning 52m
    for i in range(13):
        t = (i - 6) / 6.0
        z = t * 26.0
        x = (1 - t * t) * 5.2
        y = 4.2 + (1 - t * t) * 4.5
        add_box(f"Deck_{i}", (x, y, z), (7.6, 0.75, 4.6), warm_deck)
        ay = y + (1 - t * t) * 14.5 + 1.8
        add_box(f"ArchRib_{i}", (x + 3.4, ay, z), (1.1, 1.4, 4.8), white)
        add_cyl(f"Hanger_{i}", (x + 3.4, 0.5 * (y + ay), z), 0.1, max(1.0, ay - y), neon, verts=6)
    add_cn_sign("海心桥", (8.8, 12.0, 0), 1.6, neon, rot=(math.pi / 2, 0, -math.pi / 2))
    export_draco("gz-haixin-bridge.glb")


# 4. Macau — Grand Lisboa Golden Lotus Skyscraper
def build_mo_grand_lisboa():
    clear_scene()
    gold_glass = make_mat("LisboaGold", (0.96, 0.76, 0.20), 0.86, 0.16, (0.95, 0.72, 0.15), 0.65)
    egg_glow = make_mat("LisboaEgg", (1.0, 0.88, 0.45), 0.3, 0.18, (1.0, 0.80, 0.25), 2.2)
    steel = make_mat("LisboaFrame", (0.85, 0.72, 0.32), 0.82, 0.24)

    # Iconic illuminated LED orb podium ("The Egg")
    add_sphere("LedEggPodium", (0, 14.0, 0), 15.5, egg_glow, segs=24, rings=16, scale=(1.05, 0.92, 1.05))
    # Sculpted golden lotus-petal tower rising to 108m
    add_cone("LotusLower", (0, 44.0, 0), 7.5, 16.5, 36.0, gold_glass, verts=12)
    add_cone("LotusUpper", (0, 78.0, 0), 16.5, 4.2, 34.0, gold_glass, verts=12)
    # 8 blooming golden lotus fins flaring outward
    for i in range(8):
        ang = (i / 8.0) * math.pi * 2.0
        add_box(f"Petal_{i}", (math.cos(ang) * 12.5, 62.0, math.sin(ang) * 12.5), (1.2, 42.0, 6.2), steel, rot=(0, -ang, 0.18))
    add_cyl("CrownSpire", (0, 102.0, 0), 0.45, 16.0, egg_glow, verts=10)
    add_cn_sign("澳门新葡京", (0, 18.0, 16.4), 1.8, egg_glow)
    export_draco("mo-grand-lisboa.glb")


# 5. Zhuhai — Dong'ao Island Honeymoon Pavilion & Coastal Lighthouse
def build_zh_dongao_lighthouse():
    clear_scene()
    white = make_mat("IslandWhite", (0.96, 0.96, 0.94), 0.08, 0.42)
    terracotta = make_mat("IslandTerra", (0.80, 0.32, 0.22), 0.12, 0.48)
    beacon = make_mat("IslandGlow", (1.0, 0.94, 0.68), 0.1, 0.15, (1.0, 0.90, 0.52), 3.0)

    add_cyl("BaseTerrace", (0, 1.2, 0), 8.2, 2.4, white, verts=16)
    add_cyl("Tower1", (0, 6.5, 0), 5.2, 8.2, white, verts=12)
    add_cone("Roof1", (0, 11.4, 0), 6.8, 4.4, 2.2, terracotta, verts=12)
    add_cyl("Tower2", (0, 15.6, 0), 3.6, 6.4, white, verts=12)
    add_cyl("Lantern", (0, 20.2, 0), 2.4, 2.8, beacon, verts=16)
    add_cone("Roof2", (0, 23.2, 0), 3.6, 0.2, 3.4, terracotta, verts=12)
    add_cn_sign("东澳岛蜜月阁", (0, 4.8, 5.5), 1.3, beacon)
    export_draco("zh-dongao-lighthouse.glb")


# 6. Jiangmen — Shangchuan / Xiachuan Island Wave Archway
def build_jm_chuandao_gate():
    clear_scene()
    white = make_mat("WaveWhite", (0.95, 0.97, 0.99), 0.15, 0.35)
    ocean = make_mat("OceanBlue", (0.06, 0.54, 0.84), 0.25, 0.28)
    glow = make_mat("ResortGlow", (0.28, 0.92, 1.0), 0.1, 0.2, (0.22, 0.88, 1.0), 2.4)

    for side in (-1, 1):
        add_box(f"WavePillar_{side}", (side * 8.5, 5.5, 0), (2.4, 11.0, 3.2), ocean, rot=(0, 0, -side * 0.18))
    add_box("WaveBeam", (0, 11.2, 0), (20.5, 2.2, 3.4), white)
    add_sphere("WaveCrestL", (-7.5, 13.0, 0), 2.8, ocean, segs=14, rings=10, scale=(1.6, 0.6, 0.8))
    add_sphere("WaveCrestR", (7.5, 13.0, 0), 2.8, ocean, segs=14, rings=10, scale=(1.6, 0.6, 0.8))
    add_cn_sign("上下川岛", (0, 11.4, 1.9), 1.55, glow)
    export_draco("jm-chuandao-gate.glb")


# 7. Foshan — Qiandenghu Kuixingge 7-Story Illuminated Pagoda
def build_fs_qiandenghu_pavilion():
    clear_scene()
    crimson = make_mat("KuixingRed", (0.74, 0.14, 0.14), 0.15, 0.40)
    gold_light = make_mat("KuixingGold", (1.0, 0.84, 0.28), 0.45, 0.22, (1.0, 0.80, 0.22), 2.2)
    tile = make_mat("KuixingTile", (0.18, 0.24, 0.30), 0.24, 0.36)

    y = 0.0
    for s in range(7):
        r = 6.4 - s * 0.55
        h = 4.6 - s * 0.22
        add_cyl(f"Floor_{s}", (0, y + h * 0.5, 0), r, h, crimson, verts=8)
        add_cone(f"Eave_{s}", (0, y + h + 0.55, 0), r + 1.8, r - 0.2, 1.3, tile, verts=8)
        add_cyl(f"GlowBand_{s}", (0, y + h, 0), r + 1.5, 0.22, gold_light, verts=8)
        y += h + 0.5
    add_cone("TopSpire", (0, y + 3.2, 0), 2.6, 0.18, 5.8, gold_light, verts=8)
    add_cn_sign("千灯湖魁星阁", (0, 4.2, 6.7), 1.3, gold_light)
    export_draco("fs-qiandenghu-pavilion.glb")


# 8. Dongguan — Humen Pearl River Suspension Bridge Tower
def build_dg_humen_bridge_tower():
    clear_scene()
    concrete = make_mat("HumenConcrete", (0.90, 0.92, 0.94), 0.18, 0.42)
    deck = make_mat("HumenDeck", (0.28, 0.32, 0.38), 0.35, 0.5)
    cable_gold = make_mat("HumenCable", (0.98, 0.82, 0.30), 0.5, 0.24, (0.98, 0.78, 0.24), 2.0)

    for sx in (-12.0, 12.0):
        add_box(f"Leg_{sx}", (sx, 36.0, 0), (4.0, 72.0, 5.2), concrete)
    for by in (16.0, 44.0, 68.0):
        add_box(f"Cross_{by}", (0, by, 0), (26.0, 3.0, 4.4), concrete)
    add_box("RoadDeck", (0, 18.0, 0), (22.0, 2.2, 56.0), deck)
    # Parabolic glowing golden main suspension cables sweeping down both sides
    for side in (-12.0, 12.0):
        for seg in (-2, -1, 1, 2):
            z0 = seg * 12.0
            y0 = 71.0 - (seg * seg) * 8.5
            add_cyl(f"MainCable_{side}_{seg}", (side, y0, z0), 0.45, 14.5, cable_gold, verts=10, rot=(math.pi / 2 + (0.45 if seg > 0 else -0.45), 0, 0))
    add_cn_sign("虎门大桥", (0, 24.0, 6.2), 2.0, cable_gold)
    export_draco("dg-humen-bridge-tower.glb")


if __name__ == "__main__" and "--sz-bay-bridge" in sys.argv:
    build_sz_bay_bridge_pylon()
elif __name__ == "__main__":
    build_hk_ocean_park_train()
    build_sz_bay_bridge_pylon()
    build_gz_haixin_bridge()
    build_mo_grand_lisboa()
    build_zh_dongao_lighthouse()
    build_jm_chuandao_gate()
    build_fs_qiandenghu_pavilion()
    build_dg_humen_bridge_tower()
    print("=== ALL 8 GBA BATCH-5 GLBs BAKED ===")
