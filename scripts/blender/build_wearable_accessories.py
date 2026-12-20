"""Build 3 realistic, multi-material PBR wearable accessory GLBs in Blender:
  1. client/public/models/accessories/helmet-courier-street.glb   — Authentic 3/4 scooter/delivery helmet
     (sculpted shell, rubber edge trim, curved clear visor + side pivot buttons, top vents, chin strap)
  2. client/public/models/accessories/cap-baseball.glb     — Authentic 6-panel curved-brim baseball cap
     (contoured crown, curved visor, top button, rear strap, matte cotton twill PBR)
  3. client/public/models/accessories/backpack-commuter.glb — Authentic Shenzhen commuter laptop backpack
     (rounded body, front zip pocket, top grab handle, side pockets, padded shoulder straps)

Local origin for head wearables: Head bone center (approx ear-line, +Z forward, +Y up in glTF).
Local origin for backpack: Spine2 bone center (+Z forward, +Y up in glTF; pack sits cleanly at -Z).

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_wearable_accessories.py
"""
import math
import os
import bpy
import bmesh


def make_mat(name, color, roughness=0.45, metallic=0.0, coat=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (color[0], color[1], color[2], 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if alpha < 0.99:
        bsdf.inputs["Alpha"].default_value = alpha
        # Wind visor: let the face show through with reflected PBR highlights.
        # Transmission would require a second render of the entire street.
        mat.use_backface_culling = True
        mat.blend_method = "BLEND"
    return mat


def set_smooth(obj):
    if obj.type == "MESH":
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.shade_smooth()


def export_glb(dst):
    os.makedirs(os.path.dirname(os.path.abspath(dst)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.abspath(dst),
        export_format="GLB",
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )


def build_courier_helmet():
    """Realistic 3/4 scooter/delivery helmet (Blender Z-up, -Y forward -> glTF Y-up, +Z forward)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)

    shell_mat = make_mat("HelmetShell", (0.95, 0.76, 0.08), roughness=0.22, metallic=0.06, coat=0.85)
    trim_mat = make_mat("HelmetTrim", (0.07, 0.08, 0.09), roughness=0.72, metallic=0.05)
    liner_mat = make_mat("HelmetLiner", (0.14, 0.15, 0.17), roughness=0.90)
    visor_mat = make_mat("HelmetVisor", (0.43, 0.60, 0.73), roughness=0.14, metallic=0.14, coat=0.8, alpha=0.22)
    metal_mat = make_mat("HelmetHardware", (0.22, 0.24, 0.27), roughness=0.28, metallic=0.82)

    # 1. Outer sculpted 3/4 helmet shell (open face in front -Y, cheek guards on sides, lower back)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=20, radius=0.128)
    to_del = []
    for v in bm.verts:
        # Elongate front-to-back slightly like a real human cranium + helmet foam
        v.co.y *= 1.12
        v.co.x *= 1.01
        v.co.z *= 1.04
        # Cut open the front face (-Y) below brow line and bottom neck opening
        in_face_window = (v.co.y < -0.055) and (v.co.z < 0.055) and (abs(v.co.x) < 0.098)
        below_neck = v.co.z < (-0.072 if v.co.y > 0.0 else -0.052)
        if in_face_window or below_neck:
            to_del.append(v)
    bmesh.ops.delete(bm, geom=to_del, context="VERTS")
    me = bpy.data.meshes.new("HelmetShellMesh")
    bm.to_mesh(me)
    bm.free()
    shell = bpy.data.objects.new("HelmetShell", me)
    shell.location = (0, 0.008, 0.095)
    shell.data.materials.append(shell_mat)
    bpy.context.collection.objects.link(shell)

    # Add real wall thickness (solidify) + smooth bevel feel
    sol = shell.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.014
    sol.offset = -1.0
    bpy.context.view_layer.objects.active = shell
    bpy.ops.object.modifier_apply(modifier=sol.name)
    set_smooth(shell)

    # 2. Inner dark foam crown liner
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=0.112, location=(0, 0.010, 0.105))
    liner = bpy.context.active_object
    liner.name = "HelmetLiner"
    liner.scale = (0.98, 1.08, 0.85)
    bpy.ops.object.transform_apply(scale=True)
    liner.data.materials.append(liner_mat)
    set_smooth(liner)

    # 3. Curved transparent flip-down wind visor (covers face window cleanly)
    bm = bmesh.new()
    rows, cols = 10, 22
    grid = []
    for r in range(rows + 1):
        v_frac = r / rows
        z = 0.052 - v_frac * 0.115
        row_verts = []
        for c in range(cols + 1):
            u_frac = c / cols
            ang = math.radians(-82 + u_frac * 164)
            rad = 0.136 + math.sin(v_frac * math.pi) * 0.006
            x = math.sin(ang) * rad * 0.99
            y = -math.cos(ang) * rad * 1.10
            row_verts.append(bm.verts.new((x, y, z)))
        grid.append(row_verts)
    for r in range(rows):
        for c in range(cols):
            bm.faces.new((grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]))
    vme = bpy.data.meshes.new("HelmetVisorMesh")
    bm.to_mesh(vme)
    bm.free()
    visor = bpy.data.objects.new("HelmetVisor", vme)
    visor.location = (0, 0.006, 0.095)
    visor.data.materials.append(visor_mat)
    bpy.context.collection.objects.link(visor)
    vsol = visor.modifiers.new("Solidify", "SOLIDIFY")
    vsol.thickness = 0.003
    bpy.context.view_layer.objects.active = visor
    bpy.ops.object.modifier_apply(modifier=vsol.name)
    set_smooth(visor)

    # 4. Side visor pivot knobs + top dual air-vent scoops + rear exhaust spoiler
    for sx in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.018, depth=0.010, location=(sx * 0.130, -0.012, 0.118), rotation=(0, math.pi / 2, 0))
        knob = bpy.context.active_object
        knob.name = f"VisorPivot_{'L' if sx < 0 else 'R'}"
        knob.data.materials.append(metal_mat)
        set_smooth(knob)

        # Top intake vent
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(sx * 0.036, -0.042, 0.218))
        vent = bpy.context.active_object
        vent.scale = (0.022, 0.052, 0.010)
        vent.rotation_euler = (math.radians(-16), sx * math.radians(10), 0)
        bpy.ops.object.transform_apply(scale=True)
        bev = vent.modifiers.new("Bevel", "BEVEL")
        bev.width = 0.003
        bev.segments = 2
        bpy.ops.object.modifier_apply(modifier=bev.name)
        vent.data.materials.append(trim_mat)
        set_smooth(vent)

    # Rear aerodynamic lip/trim
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0.138, 0.125))
    spoiler = bpy.context.active_object
    spoiler.scale = (0.115, 0.016, 0.018)
    spoiler.rotation_euler = (math.radians(22), 0, 0)
    bpy.ops.object.transform_apply(scale=True)
    bev = spoiler.modifiers.new("Bevel", "BEVEL")
    bev.width = 0.004
    bev.segments = 2
    bpy.ops.object.modifier_apply(modifier=bev.name)
    spoiler.data.materials.append(trim_mat)
    set_smooth(spoiler)

    # 5. Chin strap under jaw
    bpy.ops.mesh.primitive_torus_add(
        major_segments=20, minor_segments=8,
        major_radius=0.095, minor_radius=0.006,
        location=(0, -0.015, 0.015),
        rotation=(math.radians(78), 0, 0),
    )
    strap = bpy.context.active_object
    strap.name = "ChinStrap"
    strap.scale = (1.02, 0.92, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    strap.data.materials.append(trim_mat)
    set_smooth(strap)

    dst = "client/public/models/accessories/helmet-courier-street.glb"
    export_glb(dst)
    print(f"[accessories] built {dst}")


def build_baseball_cap():
    """Authentic 6-panel curved-brim baseball cap (matte cotton twill, realistic contour)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)

    fabric_mat = make_mat("CapFabric", (0.14, 0.18, 0.26), roughness=0.88, metallic=0.0)
    trim_mat = make_mat("CapTrim", (0.09, 0.11, 0.15), roughness=0.82, metallic=0.05)

    # 1. Contoured dome crown (slightly oval front-to-back, gentle snug fit)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=16, radius=0.106)
    to_del = []
    for v in bm.verts:
        v.co.y *= 1.12
        v.co.z *= 0.88
        if v.co.z < -0.008:
            to_del.append(v)
    bmesh.ops.delete(bm, geom=to_del, context="VERTS")
    me = bpy.data.meshes.new("CapCrownMesh")
    bm.to_mesh(me)
    bm.free()
    crown = bpy.data.objects.new("CapCrown", me)
    crown.location = (0, 0.008, 0.122)
    crown.data.materials.append(fabric_mat)
    bpy.context.collection.objects.link(crown)
    sol = crown.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.005
    bpy.context.view_layer.objects.active = crown
    bpy.ops.object.modifier_apply(modifier=sol.name)
    set_smooth(crown)

    # Top squatchee button
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.009, location=(0, 0.008, 0.214))
    btn = bpy.context.active_object
    btn.scale = (1.0, 1.0, 0.45)
    bpy.ops.object.transform_apply(scale=True)
    btn.data.materials.append(trim_mat)
    set_smooth(btn)

    # 2. Authentically curved visor brim (arched across X, gently pitched down toward -Y front)
    bm = bmesh.new()
    rows, cols = 8, 18
    grid = []
    for r in range(rows + 1):
        vf = r / rows  # 0 = forehead attach, 1 = front tip
        row_verts = []
        for c in range(cols + 1):
            uf = (c / cols) * 2.0 - 1.0  # -1..+1 left to right
            half_w = 0.088 * math.sqrt(max(0.05, 1.0 - (vf * 0.58) ** 2))
            x = uf * half_w
            # Follow forehead curve at r=0 and project smoothly forward
            base_y = -math.sqrt(max(0.0, 0.106 ** 2 - min(x, 0.104) ** 2)) * 1.12
            y = base_y - vf * (0.072 * (1.0 - 0.32 * uf * uf))
            # Natural baseball-cap downward arch on outer edges + gentle forward slope
            z = -vf * 0.016 - (uf * uf) * 0.022 * (0.35 + 0.65 * vf)
            row_verts.append(bm.verts.new((x, y, z)))
        grid.append(row_verts)
    for r in range(rows):
        for c in range(cols):
            bm.faces.new((grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]))
    bme = bpy.data.meshes.new("CapBrimMesh")
    bm.to_mesh(bme)
    bm.free()
    brim = bpy.data.objects.new("CapBrim", bme)
    brim.location = (0, 0.008, 0.122)
    brim.data.materials.append(fabric_mat)
    bpy.context.collection.objects.link(brim)
    bsol = brim.modifiers.new("Solidify", "SOLIDIFY")
    bsol.thickness = 0.0055
    bpy.context.view_layer.objects.active = brim
    bpy.ops.object.modifier_apply(modifier=bsol.name)
    set_smooth(brim)

    dst = "client/public/models/accessories/cap-baseball.glb"
    export_glb(dst)
    print(f"[accessories] built {dst}")


def build_commuter_backpack():
    """Sleek urban laptop commuter backpack (sits cleanly behind Spine2 at +Y in Blender -> -Z in glTF)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)

    body_mat = make_mat("PackFabric", (0.14, 0.16, 0.20), roughness=0.82, metallic=0.04)
    accent_mat = make_mat("PackAccent", (0.07, 0.08, 0.10), roughness=0.72, metallic=0.10)
    zip_mat = make_mat("PackZipper", (0.62, 0.65, 0.69), roughness=0.28, metallic=0.85)

    # Main rounded pack shell (+Y is behind character's back in Blender glTF import)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0.195, -0.02))
    body = bpy.context.active_object
    body.name = "PackBody"
    body.scale = (0.28, 0.135, 0.39)
    bpy.ops.object.transform_apply(scale=True)
    bev = body.modifiers.new("Bevel", "BEVEL")
    bev.width = 0.036
    bev.segments = 4
    bpy.ops.object.modifier_apply(modifier=bev.name)
    body.data.materials.append(body_mat)
    set_smooth(body)

    # Lower front organizer pocket
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0.268, -0.105))
    pocket = bpy.context.active_object
    pocket.name = "PackPocket"
    pocket.scale = (0.23, 0.042, 0.175)
    bpy.ops.object.transform_apply(scale=True)
    bev = pocket.modifiers.new("Bevel", "BEVEL")
    bev.width = 0.016
    bev.segments = 3
    bpy.ops.object.modifier_apply(modifier=bev.name)
    pocket.data.materials.append(accent_mat)
    set_smooth(pocket)

    # Metallic zipper bar across pocket
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0.291, -0.035))
    zipbar = bpy.context.active_object
    zipbar.scale = (0.20, 0.008, 0.009)
    bpy.ops.object.transform_apply(scale=True)
    zipbar.data.materials.append(zip_mat)

    # Top carry handle loop
    bpy.ops.mesh.primitive_torus_add(
        major_segments=16, minor_segments=8,
        major_radius=0.042, minor_radius=0.009,
        location=(0, 0.185, 0.182),
        rotation=(math.pi / 2, 0, 0),
    )
    handle = bpy.context.active_object
    handle.data.materials.append(accent_mat)
    set_smooth(handle)

    # Contoured shoulder straps wrapping forward around shoulders
    for sx in (-1, 1):
        bpy.ops.mesh.primitive_torus_add(
            major_segments=24, minor_segments=8,
            major_radius=0.145, minor_radius=0.014,
            location=(sx * 0.112, 0.068, -0.01),
            rotation=(0, math.pi / 2, 0),
        )
        strap = bpy.context.active_object
        strap.name = f"Strap_{'L' if sx < 0 else 'R'}"
        strap.scale = (0.42, 0.72, 1.28)
        bpy.ops.object.transform_apply(scale=True)
        strap.data.materials.append(accent_mat)
        set_smooth(strap)

    dst = "client/public/models/accessories/backpack-commuter.glb"
    export_glb(dst)
    print(f"[accessories] built {dst}")


if __name__ == "__main__":
    import sys

    build_courier_helmet()
    if "--helmet-only" not in sys.argv:
        build_baseball_cap()
        build_commuter_backpack()
