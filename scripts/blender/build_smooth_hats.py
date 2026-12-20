import math
import os
import bpy
import bmesh
from mathutils import Vector

OUT_DIR = "/Users/alexmbp/PycharmProjects/shenhui-life-sim/client/public/models/accessories"
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, roughness=0.76, metallic=0.0):
    m = bpy.data.materials.new(name=name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return m


def export_glb(filename):
    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(f"Saved {out_path} ({os.path.getsize(out_path) / 1024:.1f} KB)")


def build_baseball_cap():
    clear_scene()
    fabric = make_mat("CapFabric", (0.14, 0.22, 0.34), roughness=0.78)
    trim = make_mat("CapTrim", (0.08, 0.11, 0.16), roughness=0.65)

    # 1. Smooth 48x20 full-depth crown dome centered on skull (0, -0.022, 0.090)
    # Head crown bounds: X=[-0.088, 0.090], Y=[-0.118, 0.079], Z=[0.085, 0.190]
    # Cap dome covers X=±0.098, Y=[-0.134, 0.090], Z=[0.090, 0.208] -> 100% zero hair clipping!
    cx, cy, cz = 0.0, -0.022, 0.090
    rx, ry, rz = 0.099, 0.114, 0.118

    bm = bmesh.new()
    segs = 48
    rings = 18
    ring_verts = []
    for r in range(rings):
        phi = (math.pi * 0.5) * (r / rings)  # 0 (rim) .. < pi/2
        cp, sp = math.cos(phi), math.sin(phi)
        # Slightly fuller baseball-cap profile (fuller front-upper crown)
        fullness = 1.0 + 0.06 * math.sin(phi * 2.0)
        row = []
        for s in range(segs):
            th = (2.0 * math.pi * s) / segs
            x = cx + rx * fullness * cp * math.cos(th)
            y = cy + ry * fullness * cp * math.sin(th)
            z = cz + rz * sp
            row.append(bm.verts.new((x, y, z)))
        ring_verts.append(row)
    top_v = bm.verts.new((cx, cy, cz + rz))

    for r in range(rings - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((ring_verts[r][s], ring_verts[r][sn], ring_verts[r + 1][sn], ring_verts[r + 1][s]))
    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((ring_verts[-1][s], ring_verts[-1][sn], top_v))

    mesh = bpy.data.meshes.new("CapCrown")
    bm.to_mesh(mesh)
    bm.free()
    crown = bpy.data.objects.new("CapCrown", mesh)
    bpy.context.collection.objects.link(crown)
    bpy.context.view_layer.objects.active = crown
    crown.select_set(True)
    sol = crown.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.0055
    sol.offset = 1.0
    bpy.ops.object.modifier_apply(modifier="Solidify")
    bpy.ops.object.shade_smooth()
    crown.data.materials.append(fabric)

    # 2. Top squatchee button
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=0.009, location=(cx, cy, cz + rz + 0.004))
    btn = bpy.context.active_object
    btn.scale = (1.0, 1.0, 0.45)
    bpy.ops.object.transform_apply(scale=True)
    bpy.ops.object.shade_smooth()
    btn.data.materials.append(trim)

    # 3. Smoothly curved baseball visor extending forward (-Y in Blender = +Z in glTF)
    bm2 = bmesh.new()
    u_steps = 28  # across forehead arc
    v_steps = 10  # radial outward
    grid = []
    for iv in range(v_steps + 1):
        tv = iv / v_steps  # 0 at crown rim .. 1 at visor tip
        row = []
        for iu in range(u_steps + 1):
            tu = (iu / u_steps) * 2.0 - 1.0  # -1 (left temple) .. +1 (right temple)
            ang = -math.pi * 0.5 + tu * (math.pi * 0.37)  # centered on -Y (front)
            # Base rim point
            bx = cx + rx * 1.01 * math.cos(ang)
            by = cy + ry * 1.01 * math.sin(ang)
            # Outward visor reach tapers smoothly to 0 at temples
            reach = 0.088 * math.pow(max(0.0, math.cos(tu * math.pi * 0.5)), 0.85)
            x = bx + math.cos(ang) * reach * tv * 0.32
            y = by - reach * tv
            # Classic curved baseball cap arch: level at center, curves gently down at sides
            arch_drop = 0.015 * (tu * tu) * tv
            front_slope = -0.006 * tv
            z = cz + 0.005 + front_slope - arch_drop
            row.append(bm2.verts.new((x, y, z)))
        grid.append(row)
    for iv in range(v_steps):
        for iu in range(u_steps):
            bm2.faces.new((grid[iv][iu], grid[iv][iu + 1], grid[iv + 1][iu + 1], grid[iv + 1][iu]))

    vmesh = bpy.data.meshes.new("CapVisor")
    bm2.to_mesh(vmesh)
    bm2.free()
    visor = bpy.data.objects.new("CapVisor", vmesh)
    bpy.context.collection.objects.link(visor)
    bpy.context.view_layer.objects.active = visor
    visor.select_set(True)
    sol2 = visor.modifiers.new("Solidify", "SOLIDIFY")
    sol2.thickness = 0.005
    sol2.offset = 0.0
    bpy.ops.object.modifier_apply(modifier="Solidify")
    bpy.ops.object.shade_smooth()
    visor.data.materials.append(fabric)

    export_glb("cap-baseball.glb")


def build_bucket_hat():
    clear_scene()
    fabric = make_mat("CapFabric", (0.83, 0.78, 0.70), roughness=0.82)
    band = make_mat("CapTrim", (0.28, 0.24, 0.20), roughness=0.72)

    cx, cy, cz = 0.0, -0.022, 0.092
    rx, ry = 0.100, 0.115
    h = 0.112

    bm = bmesh.new()
    segs = 48
    # Profile from outer brim tip -> brim base -> tapered crown -> rounded flat top
    profile = [
        (1.48, -0.028),  # outer brim edge
        (1.26, -0.012),  # mid brim
        (1.03, 0.000),   # brim-to-crown seam
        (1.00, 0.032),   # lower crown
        (0.95, 0.072),   # mid crown
        (0.87, 0.102),   # upper bevel
        (0.76, h),       # flat top outer
        (0.40, h + 0.002),
    ]
    rows = []
    for scale_r, dz in profile:
        row = []
        for s in range(segs):
            th = (2.0 * math.pi * s) / segs
            x = cx + rx * scale_r * math.cos(th)
            y = cy + ry * scale_r * math.sin(th)
            z = cz + dz
            row.append(bm.verts.new((x, y, z)))
        rows.append(row)
    top_v = bm.verts.new((cx, cy, cz + h + 0.003))

    for r in range(len(rows) - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((rows[r][s], rows[r][sn], rows[r + 1][sn], rows[r + 1][s]))
    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((rows[-1][s], rows[-1][sn], top_v))

    mesh = bpy.data.meshes.new("BucketHat")
    bm.to_mesh(mesh)
    bm.free()
    hat = bpy.data.objects.new("BucketHat", mesh)
    bpy.context.collection.objects.link(hat)
    bpy.context.view_layer.objects.active = hat
    hat.select_set(True)
    sol = hat.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.0045
    sol.offset = 1.0
    bpy.ops.object.modifier_apply(modifier="Solidify")
    bpy.ops.object.shade_smooth()
    hat.data.materials.append(fabric)

    # Decorative stitched ribbon band around base of crown
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=1.0, depth=0.018, location=(cx, cy, cz + 0.012))
    rib = bpy.context.active_object
    rib.scale = (rx * 1.045, ry * 1.045, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    bpy.ops.object.shade_smooth()
    rib.data.materials.append(band)

    export_glb("hat-bucket.glb")


build_baseball_cap()
build_bucket_hat()
