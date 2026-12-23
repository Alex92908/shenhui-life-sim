"""Blender recipe: GBA Indoor Concert Arena & Stadium (深圳大运中心 / 红馆级室内演唱会体育馆).

Outputs a Draco-compressed PBR GLB sized 36m × 30m × 14m (origin at floor center y=0)
with tiered seating bowl, steel truss ceiling, main stage + T-catwalk, giant LED wall,
hanging line-array speakers, and stage spotlights.
"""
import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector

OUT_PATH = sys.argv[-1] if len(sys.argv) > 1 and sys.argv[-1].endswith(".glb") else "client/public/models/world/interiors/gba-concert-arena.glb"


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, base_color, roughness=0.5, metallic=0.0, emission=None, emission_strength=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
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


def add_box(bm, center, size, rot_z=0.0, rot_x=0.0):
    mat = Matrix.Translation(center) @ Matrix.Rotation(rot_z, 4, "Z") @ Matrix.Rotation(rot_x, 4, "X") @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    bmesh.ops.create_cube(bm, size=1.0, matrix=mat)


def add_cyl(bm, center, radius, depth, segs=16, rot_x=0.0, rot_z=0.0):
    mat = Matrix.Translation(center) @ Matrix.Rotation(rot_z, 4, "Z") @ Matrix.Rotation(rot_x, 4, "X")
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=radius, radius2=radius, depth=depth, matrix=mat)


def finalize_mesh(name, bm, mat):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    for poly in mesh.polygons:
        poly.use_smooth = False
    return obj


def build():
    clear_scene()

    # Materials (batched by material for ultra-low draw calls in Three.js!)
    m_floor = make_mat("Arena_Floor", (0.07, 0.08, 0.11), roughness=0.28, metallic=0.18)
    m_stage = make_mat("Arena_Stage", (0.05, 0.055, 0.075), roughness=0.22, metallic=0.35)
    m_steel = make_mat("Arena_Steel", (0.28, 0.32, 0.38), roughness=0.32, metallic=0.82)
    m_concrete = make_mat("Arena_Concrete", (0.16, 0.18, 0.22), roughness=0.72, metallic=0.05)
    m_seat_blue = make_mat("Arena_SeatBlue", (0.09, 0.24, 0.56), roughness=0.58, metallic=0.05)
    m_seat_vip = make_mat("Arena_SeatVIP", (0.58, 0.10, 0.18), roughness=0.48, metallic=0.08)
    m_led_screen = make_mat("Arena_LEDScreen", (0.06, 0.12, 0.28), roughness=0.18, metallic=0.1, emission=(0.18, 0.45, 0.95), emission_strength=2.2)
    m_neon_cyan = make_mat("Arena_NeonCyan", (0.1, 0.85, 1.0), roughness=0.2, emission=(0.08, 0.85, 1.0), emission_strength=4.0)
    m_neon_pink = make_mat("Arena_NeonPink", (1.0, 0.2, 0.65), roughness=0.2, emission=(1.0, 0.18, 0.62), emission_strength=3.8)
    m_spot_amber = make_mat("Arena_SpotAmber", (1.0, 0.88, 0.65), roughness=0.15, emission=(1.0, 0.84, 0.52), emission_strength=4.5)
    m_glass = make_mat("Arena_Glass", (0.55, 0.78, 0.95), roughness=0.12, metallic=0.1, alpha=0.32)

    bm_floor = bmesh.new()
    bm_stage = bmesh.new()
    bm_steel = bmesh.new()
    bm_concrete = bmesh.new()
    bm_seat_blue = bmesh.new()
    bm_seat_vip = bmesh.new()
    bm_led = bmesh.new()
    bm_cyan = bmesh.new()
    bm_pink = bmesh.new()
    bm_amber = bmesh.new()
    bm_glass = bmesh.new()

    # Note: Blender Z is up; glTF exporter maps Blender (X, Y, Z) -> Three.js (X, Z, -Y)
    # So in Blender: X = left/right, Y = depth (+Y is rear stage, -Y is audience), Z = height!

    # 1. Arena main floor & outer enclosure walls
    add_box(bm_floor, Vector((0, 0, -0.15)), (38.0, 32.0, 0.30))
    # Outer arena concrete ring walls (leave south -Y entrance portal open so spawn camera is never blocked!)
    add_box(bm_concrete, Vector((-18.5, 0, 7.0)), (0.8, 32.0, 14.0))
    add_box(bm_concrete, Vector((18.5, 0, 7.0)), (0.8, 32.0, 14.0))
    add_box(bm_concrete, Vector((0, 15.6, 7.0)), (38.0, 0.8, 14.0))

    # 2. Main Concert Stage (+Y rear) + T-Shaped Catwalk Runway
    add_box(bm_stage, Vector((0, 9.6, 0.68)), (15.6, 7.2, 1.36))
    # Stage side wings
    add_box(bm_stage, Vector((-10.4, 10.6, 0.60)), (5.2, 5.0, 1.20))
    add_box(bm_stage, Vector((10.4, 10.6, 0.60)), (5.2, 5.0, 1.20))
    # Catwalk runway extending into floor pit
    add_box(bm_stage, Vector((0, 2.2, 0.64)), (2.6, 8.2, 1.28))
    add_box(bm_stage, Vector((0, -2.4, 0.64)), (4.8, 3.2, 1.28))
    # Glowing stage trim strips
    add_box(bm_cyan, Vector((0, 5.96, 1.32)), (15.7, 0.12, 0.10))
    add_box(bm_pink, Vector((0, -4.04, 1.24)), (4.9, 0.12, 0.10))
    add_box(bm_cyan, Vector((-1.32, 2.2, 1.24)), (0.10, 8.2, 0.08))
    add_box(bm_cyan, Vector((1.32, 2.2, 1.24)), (0.10, 8.2, 0.08))
    # Stage access stairs (left/right)
    for side in (-1, 1):
        for s in range(5):
            add_box(bm_stage, Vector((side * 8.4, 6.4 + s * 0.42, 0.14 + s * 0.26)), (1.5, 0.44, 0.26))

    # 3. Giant Panoramic Concert LED Backdrop Wall + Side IMAG Screens
    add_box(bm_steel, Vector((0, 13.0, 4.7)), (14.6, 0.45, 6.2))
    add_box(bm_led, Vector((0, 12.72, 4.7)), (13.8, 0.12, 5.6))
    add_box(bm_pink, Vector((0, 12.66, 7.56)), (14.2, 0.16, 0.14))
    add_box(bm_cyan, Vector((0, 12.66, 1.84)), (14.2, 0.16, 0.14))
    # Left/Right IMAG side screens
    for side in (-1, 1):
        add_box(bm_steel, Vector((side * 10.6, 11.4, 4.8)), (4.4, 0.35, 3.4), rot_z=-side * 0.32)
        add_box(bm_led, Vector((side * 10.45, 11.2, 4.8)), (4.0, 0.10, 3.0), rot_z=-side * 0.32)

    # 4. Overhead Steel Concert Lighting Truss, Moving Heads & Line-Array Speakers
    for y_truss in (11.2, 7.0, 2.5, -3.0, -8.5):
        add_box(bm_steel, Vector((0, y_truss, 11.4)), (34.0, 0.48, 0.56))
    for x_truss in (-14.0, -7.0, 0.0, 7.0, 14.0):
        add_box(bm_steel, Vector((x_truss, 0.5, 11.8)), (0.42, 29.0, 0.48))
    # Stage spotlight trusses & amber cans
    for sx in (-6.2, -4.4, -2.6, -0.8, 0.8, 2.6, 4.4, 6.2):
        add_cyl(bm_steel, Vector((sx, 7.0, 10.6)), 0.22, 0.55, segs=12, rot_x=0.35)
        add_cyl(bm_amber, Vector((sx, 6.82, 10.38)), 0.18, 0.12, segs=12, rot_x=0.35)
    # Dual hanging Line-Array PA speaker clusters
    for side in (-1, 1):
        for k in range(6):
            add_box(bm_steel, Vector((side * 7.8, 8.2 + k * 0.06, 9.8 - k * 0.44)), (1.15, 0.65, 0.36), rot_x=0.08 * k)

    # 5. Multi-Tiered Stadium Seating Bowl (Left, Right, and Rear Audience Stands)
    # Left & Right grandstands (6 stepped tiers)
    for side in (-1, 1):
        for t in range(6):
            x_tier = side * (11.2 + t * 1.15)
            z_tier = 0.75 + t * 0.72
            add_concrete_h = z_tier
            add_box(bm_concrete, Vector((x_tier, -1.8, add_concrete_h * 0.5)), (1.18, 22.0, add_concrete_h))
            # Continuous cushioned stadium seat rows
            seat_bm = bm_seat_vip if t < 2 else bm_seat_blue
            for sy in range(-11, 9, 2):
                add_box(seat_bm, Vector((x_tier - side * 0.15, sy + 0.2, z_tier + 0.32)), (0.55, 1.72, 0.48))
            # Glowing aisle step LED strip
            add_box(bm_amber, Vector((x_tier - side * 0.56, -1.8, z_tier + 0.04)), (0.06, 21.8, 0.06))
        # Glass safety balustrade at front of grandstand
        add_box(bm_glass, Vector((side * 10.55, -1.8, 1.35)), (0.08, 22.0, 1.05))

    # Rear audience grandstand (-Y side, split into Left/Right wings with a 7m central entrance aisle so spawn camera is never blocked!)
    for t in range(7):
        y_tier = -8.4 - t * 1.05
        z_tier = 0.75 + t * 0.72
        for wing_side in (-1, 1):
            add_box(bm_concrete, Vector((wing_side * 7.4, y_tier, z_tier * 0.5)), (7.2, 1.08, z_tier))
        seat_bm = bm_seat_vip if t < 2 else bm_seat_blue
        for sx in (-9, -7, -5, 5, 7, 9):
            add_box(seat_bm, Vector((sx, y_tier + 0.15, z_tier + 0.32)), (1.72, 0.55, 0.48))
        for wing_side in (-1, 1):
            add_box(bm_cyan, Vector((wing_side * 7.4, y_tier + 0.52, z_tier + 0.04)), (7.0, 0.06, 0.06))
    for wing_side in (-1, 1):
        add_box(bm_glass, Vector((wing_side * 7.4, -7.82, 1.35)), (7.2, 0.08, 1.05))

    # VIP floor safety barrier around catwalk
    add_box(bm_steel, Vector((-3.6, 2.2, 0.55)), (0.12, 8.6, 1.1))
    add_box(bm_steel, Vector((3.6, 2.2, 0.55)), (0.12, 8.6, 1.1))
    add_box(bm_steel, Vector((0, -5.2, 0.55)), (7.4, 0.12, 1.1))

    # 6. Ceiling Ribbon Halo Lights
    add_box(bm_pink, Vector((-17.9, 0, 10.2)), (0.18, 28.0, 0.22))
    add_box(bm_pink, Vector((17.9, 0, 10.2)), (0.18, 28.0, 0.22))
    add_box(bm_cyan, Vector((0, -15.0, 10.2)), (34.0, 0.18, 0.22))

    # Finalize batched mesh objects
    objs = [
        finalize_mesh("Arena_Floor_Mesh", bm_floor, m_floor),
        finalize_mesh("Arena_Stage_Mesh", bm_stage, m_stage),
        finalize_mesh("Arena_Steel_Mesh", bm_steel, m_steel),
        finalize_mesh("Arena_Concrete_Mesh", bm_concrete, m_concrete),
        finalize_mesh("Arena_SeatBlue_Mesh", bm_seat_blue, m_seat_blue),
        finalize_mesh("Arena_SeatVIP_Mesh", bm_seat_vip, m_seat_vip),
        finalize_mesh("Arena_LEDScreen_Mesh", bm_led, m_led_screen),
        finalize_mesh("Arena_NeonCyan_Mesh", bm_cyan, m_neon_cyan),
        finalize_mesh("Arena_NeonPink_Mesh", bm_pink, m_neon_pink),
        finalize_mesh("Arena_SpotAmber_Mesh", bm_amber, m_spot_amber),
        finalize_mesh("Arena_Glass_Mesh", bm_glass, m_glass),
    ]
    for o in objs:
        o["preserveFacade"] = True

    os.makedirs(os.path.dirname(os.path.abspath(OUT_PATH)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=OUT_PATH,
        export_format="GLB",
        export_extras=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(f"[build_gba_arena_venue] Exported -> {OUT_PATH}")


if __name__ == "__main__":
    build()
