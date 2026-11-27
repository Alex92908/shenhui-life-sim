"""
Blender 5.3.0 Procedural Architectural Builder:
Nantou Ancient City Gate (南头古城城楼 · 明代重檐歇山顶岭南城门)
Exports a clean, UV-mapped, PBR-textured GLB directly to:
  client/public/models/world/landmarks/landmark-ancient-gate.glb
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix

OUT_PATH = os.path.abspath("client/public/models/world/landmarks/landmark-ancient-gate.glb")

# ── 1. Reset scene ──────────────────────────────────────────────────────────
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ── 2. Procedural PBR Materials (glTF-compatible Principled BSDF) ───────────
def make_mat(name, base_color, roughness=0.75, metallic=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat

def make_brick_image(name, w=512, h=512, c1=(0.45, 0.38, 0.33), c2=(0.35, 0.29, 0.25), mortar=(0.24, 0.21, 0.19), rows=16, cols=8):
    img = bpy.data.images.new(name, width=w, height=h, alpha=False)
    pixels = [0.0] * (w * h * 4)
    row_h = h / rows
    col_w = w / cols
    for y in range(h):
        r = int(y / row_h)
        ry = (y % row_h) / row_h
        offset = 0.5 if (r % 2 == 1) else 0.0
        for x in range(w):
            fx = (x / col_w + offset) % cols
            c = int(fx)
            rx = fx - c
            is_mortar = ry < 0.08 or rx < 0.05
            # Deterministic hash per brick for authentic masonry color variation
            hval = ((r * 73856093) ^ (c * 19349663)) & 0xFF
            t = hval / 255.0
            noise = (((x * 374761393) ^ (y * 668265263)) & 0x1F) / 31.0 * 0.06 - 0.03
            if is_mortar:
                col = mortar
            else:
                col = (
                    max(0.0, min(1.0, c1[0] * (1 - t) + c2[0] * t + noise)),
                    max(0.0, min(1.0, c1[1] * (1 - t) + c2[1] * t + noise)),
                    max(0.0, min(1.0, c1[2] * (1 - t) + c2[2] * t + noise)),
                )
            idx = (y * w + x) * 4
            pixels[idx] = col[0]
            pixels[idx + 1] = col[1]
            pixels[idx + 2] = col[2]
            pixels[idx + 3] = 1.0
    img.pixels.foreach_set(pixels)
    img.pack()
    return img

def make_textured_mat(name, img, roughness=0.82, metallic=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat

# Ming Lingnan red-sandstone & Qing grey-brick masonry texture
stone_img = make_brick_image("NantouStoneTex", 512, 512, c1=(0.50, 0.43, 0.37), c2=(0.36, 0.31, 0.27), mortar=(0.24, 0.21, 0.19), rows=18, cols=9)
tile_img = make_brick_image("LingnanTileTex", 512, 512, c1=(0.15, 0.17, 0.20), c2=(0.10, 0.12, 0.15), mortar=(0.06, 0.07, 0.09), rows=24, cols=24)

mat_stone = make_textured_mat("NantouMasonry", stone_img, roughness=0.86)
mat_granite = make_mat("CarvedGranite", (0.58, 0.55, 0.50), roughness=0.72)
mat_red_wall = make_mat("VermilionWall", (0.52, 0.10, 0.08), roughness=0.62)
mat_red_pillar = make_mat("LacquerPillar", (0.58, 0.09, 0.07), roughness=0.32, metallic=0.05)
mat_dark_wood = make_mat("AgedTimber", (0.20, 0.11, 0.07), roughness=0.58)
mat_gold = make_mat("ImperialGold", (0.85, 0.64, 0.20), roughness=0.28, metallic=0.78)
mat_roof_tile = make_textured_mat("GlazedTile", tile_img, roughness=0.38, metallic=0.12)
mat_ridge = make_mat("RoofRidgeGrey", (0.34, 0.36, 0.39), roughness=0.52, metallic=0.1)
mat_lantern = make_mat("RedLanternGlow", (0.95, 0.14, 0.06), roughness=0.35, emission=(1.0, 0.32, 0.08), emission_strength=2.2)

def add_box(name, size, loc, mat, bevel=0.04):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1, affect='EDGES')
    bm.to_mesh(mesh)
    bm.free()
    obj.location = loc
    obj.data.materials.append(mat)
    # Box-project UVs cleanly
    uv_layer = mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        n = poly.normal
        for loop_idx in poly.loop_indices:
            v = mesh.vertices[mesh.loops[loop_idx].vertex_index].co
            if abs(n.z) > 0.7:
                uv_layer.data[loop_idx].uv = (v.x * 0.22, v.y * 0.22)
            elif abs(n.x) > 0.7:
                uv_layer.data[loop_idx].uv = (v.y * 0.22, v.z * 0.22)
            else:
                uv_layer.data[loop_idx].uv = (v.x * 0.22, v.z * 0.22)
    return obj

def add_cyl(name, radius, depth, loc, mat, segs=16, rot=(0, 0, 0)):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=radius, radius2=radius * 0.96, depth=depth)
    bm.to_mesh(mesh)
    bm.free()
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    return obj

# ── 3. Ming City Wall Base with True Arched Stone Portal ────────────────────
WALL_W, WALL_D, WALL_H = 30.0, 11.0, 8.2
ARCH_W, ARCH_H = 6.2, 5.5

# Battered fortress base (trapezoidal frustum)
wall_mesh = bpy.data.meshes.new("CityWallBase")
wall_obj = bpy.data.objects.new("CityWallBase", wall_mesh)
scene.collection.objects.link(wall_obj)
bm = bmesh.new()
bmesh.ops.create_cube(bm, size=1.0)
for v in bm.verts:
    taper = 0.92 if v.co.z > 0 else 1.0
    v.co.x *= WALL_W * taper
    v.co.y *= WALL_D * taper
    v.co.z = (v.co.z + 0.5) * WALL_H
bm.to_mesh(wall_mesh)
bm.free()
wall_obj.data.materials.append(mat_stone)

# Archway cutter (rectangular piers + semi-circular vault)
cut_mesh = bpy.data.meshes.new("ArchCutter")
cut_obj = bpy.data.objects.new("ArchCutter", cut_mesh)
scene.collection.objects.link(cut_obj)
bm = bmesh.new()
arch_r = ARCH_W / 2.0
spring_z = ARCH_H - arch_r
# Build 2D profile in XZ, extrude along Y
profile_pts = [(-arch_r, -0.2), (-arch_r, spring_z)]
for s in range(1, 20):
    ang = math.pi * (1.0 - s / 20.0)
    profile_pts.append((math.cos(ang) * arch_r, spring_z + math.sin(ang) * arch_r))
profile_pts.extend([(arch_r, spring_z), (arch_r, -0.2)])
verts_front = [bm.verts.new((px, -WALL_D * 0.7, pz)) for (px, pz) in profile_pts]
verts_back = [bm.verts.new((px, WALL_D * 0.7, pz)) for (px, pz) in profile_pts]
bm.faces.new(verts_front)
bm.faces.new(list(reversed(verts_back)))
n_pts = len(profile_pts)
for i in range(n_pts):
    j = (i + 1) % n_pts
    bm.faces.new((verts_front[i], verts_front[j], verts_back[j], verts_back[i]))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(cut_mesh)
bm.free()

# Boolean cut the real vaulted archway through the battered city wall
bool_mod = wall_obj.modifiers.new(name="ArchCut", type='BOOLEAN')
bool_mod.operation = 'DIFFERENCE'
bool_mod.object = cut_obj
bpy.context.view_layer.objects.active = wall_obj
bpy.ops.object.modifier_apply(modifier="ArchCut")
bpy.data.objects.remove(cut_obj, do_unlink=True)

# Box-project UVs on the cut wall
uv_w = wall_obj.data.uv_layers.new(name="UVMap")
for poly in wall_obj.data.polygons:
    n = poly.normal
    for loop_idx in poly.loop_indices:
        v = wall_obj.data.vertices[wall_obj.data.loops[loop_idx].vertex_index].co
        if abs(n.z) > 0.7:
            uv_w.data[loop_idx].uv = (v.x * 0.16, v.y * 0.16)
        elif abs(n.x) > 0.7:
            uv_w.data[loop_idx].uv = (v.y * 0.16, v.z * 0.16)
        else:
            uv_w.data[loop_idx].uv = (v.x * 0.16, v.z * 0.16)

# Stone voussoir arch rings on both front and back faces
for side_y in (-WALL_D * 0.485, WALL_D * 0.485):
    for s in range(13):
        ang = math.pi * (s + 0.5) / 13.0
        r_mid = arch_r + 0.34
        vx = math.cos(ang) * r_mid
        vz = spring_z + math.sin(ang) * r_mid
        vo = add_box(f"Voussoir_{side_y:.1f}_{s}", (0.62, 0.48, 0.72), (vx, side_y, vz), mat_granite, bevel=0.03)
        vo.rotation_euler = (0, -(ang - math.pi / 2), 0)

# Granite plinth base & top cornice ledge
add_box("BasePlinthL", (11.6, WALL_D + 0.5, 0.75), (-9.2, 0, 0.375), mat_granite, bevel=0.05)
add_box("BasePlinthR", (11.6, WALL_D + 0.5, 0.75), (9.2, 0, 0.375), mat_granite, bevel=0.05)
add_box("WallCornice", (WALL_W * 0.94 + 0.6, WALL_D * 0.94 + 0.6, 0.38), (0, 0, WALL_H + 0.14), mat_granite, bevel=0.04)

# Open studded red wooden city gates recessed inside archway
for side_x in (-1, 1):
    gate = add_box(f"CityGateDoor_{side_x}", (2.4, 0.24, 4.4), (side_x * 2.75, -1.8, 2.2), mat_red_pillar, bevel=0.02)
    gate.rotation_euler = (0, 0, side_x * 1.15)

# Crenellations / Battlements (垛口) around rampart perimeter
top_z = WALL_H + 0.33
for side_y in (-WALL_D * 0.45, WALL_D * 0.45):
    add_box(f"ParapetBase_{side_y:.1f}", (WALL_W * 0.92, 0.55, 0.68), (0, side_y, top_z + 0.34), mat_stone, bevel=0.03)
    for mx in range(-12, 13, 2):
        add_box(f"Merlon_{side_y:.1f}_{mx}", (1.18, 0.58, 0.92), (mx * 1.08, side_y, top_z + 1.08), mat_stone, bevel=0.03)
        add_box(f"MerlonCap_{side_y:.1f}_{mx}", (1.28, 0.68, 0.14), (mx * 1.08, side_y, top_z + 1.58), mat_granite, bevel=0.02)
for side_x in (-WALL_W * 0.45, WALL_W * 0.45):
    add_box(f"SideParapet_{side_x:.1f}", (0.55, WALL_D * 0.88, 1.15), (side_x, 0, top_z + 0.58), mat_stone, bevel=0.03)

# ── 4. Ming/Lingnan Double-Eave Pavilion (重檐歇山顶城楼) ────────────────────
PAV_Z = top_z + 0.05
# Raised granite terrace platform for pavilion
add_box("PavilionTerrace", (20.2, 8.2, 0.65), (0, 0, PAV_Z + 0.325), mat_granite, bevel=0.05)
FLOOR1_Z = PAV_Z + 0.65

# First-story vermilion hall core + timber window frames
HALL1_W, HALL1_D, HALL1_H = 16.4, 5.4, 4.4
add_box("Hall1Core", (HALL1_W, HALL1_D, HALL1_H), (0, 0, FLOOR1_Z + HALL1_H / 2), mat_red_wall, bevel=0.04)

# 14 Vermilion cylindrical veranda columns with granite drum plinths
col_xs = [-9.0, -6.0, -3.0, 0.0, 3.0, 6.0, 9.0]
for sy in (-3.45, 3.45):
    for cx in col_xs:
        add_cyl(f"Plinth_{cx}_{sy}", 0.34, 0.28, (cx, sy, FLOOR1_Z + 0.14), mat_granite, segs=12)
        add_cyl(f"Col1_{cx}_{sy}", 0.22, HALL1_H, (cx, sy, FLOOR1_Z + HALL1_H / 2), mat_red_pillar, segs=14)
        # Carved dougong eave bracket cluster at top of each column
        add_box(f"Dougong1_{cx}_{sy}", (0.72, 0.76, 0.38), (cx, sy, FLOOR1_Z + HALL1_H - 0.12), mat_dark_wood, bevel=0.02)
        add_box(f"Dougong1Cap_{cx}_{sy}", (0.95, 0.96, 0.22), (cx, sy, FLOOR1_Z + HALL1_H + 0.14), mat_gold, bevel=0.02)

# Wooden veranda balustrade around 1st floor
for sy in (-3.45, 3.45):
    add_box(f"Rail1Top_{sy}", (18.4, 0.16, 0.12), (0, sy, FLOOR1_Z + 0.95), mat_red_pillar, bevel=0.02)
    add_box(f"Rail1Mid_{sy}", (18.4, 0.12, 0.42), (0, sy, FLOOR1_Z + 0.56), mat_dark_wood, bevel=0.02)

# Swept Curved Flying-Eave Roof Generator (hyperbolic curve + upturned corners!)
def build_curved_roof(name, inner_w, inner_d, outer_w, outer_d, base_z, ridge_h, mat_roof, mat_trim, add_ridges=True):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    bm = bmesh.new()
    steps = 10
    rings = []
    for i in range(steps + 1):
        t = i / steps  # 0 = top/inner, 1 = outer eave tip
        # Catenary droop + upward flying eave kick at the outer 25%
        z = base_z + ridge_h * ((1.0 - t) ** 1.55)
        w = inner_w + (outer_w - inner_w) * t
        d = inner_d + (outer_d - inner_d) * t
        corner_lift = (t ** 2.6) * 0.85  # Authentic Lingnan upturned flying eaves (飞檐翘角)!
        # 8-point ring (corners lifted, midpoints gently lower)
        pts = [
            (-w / 2, -d / 2, z + corner_lift),
            (0.0, -d / 2, z + corner_lift * 0.12),
            (w / 2, -d / 2, z + corner_lift),
            (w / 2, 0.0, z + corner_lift * 0.12),
            (w / 2, d / 2, z + corner_lift),
            (0.0, d / 2, z + corner_lift * 0.12),
            (-w / 2, d / 2, z + corner_lift),
            (-w / 2, 0.0, z + corner_lift * 0.12),
        ]
        rings.append([bm.verts.new(p) for p in pts])
    for i in range(steps):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(8):
            kn = (k + 1) % 8
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    # Cap top if inner_d is narrow (upper main roof)
    if inner_d < 1.2:
        top_r = rings[0]
        bm.faces.new(top_r)
    # Give roof real thickness via solidify
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    # UV map
    uv = mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            v = mesh.vertices[mesh.loops[li].vertex_index].co
            uv.data[li].uv = (v.x * 0.45, v.y * 0.45)
    obj.data.materials.append(mat_roof)
    sol = obj.modifiers.new(name="RoofThick", type='SOLIDIFY')
    sol.thickness = 0.28
    sol.offset = -1.0
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier="RoofThick")

    if add_ridges:
        # Main ridge (正脊) + upturned dragon-tail finials (鸱吻)
        ridge_z = base_z + ridge_h + 0.22
        add_box(f"{name}_MainRidge", (inner_w + 0.6, 0.42, 0.52), (0, 0, ridge_z), mat_trim, bevel=0.04)
        for sx in (-1, 1):
            fin = add_box(f"{name}_Chiwen_{sx}", (0.55, 0.46, 1.05), (sx * (inner_w / 2 + 0.15), 0, ridge_z + 0.45), mat_gold, bevel=0.05)
            fin.rotation_euler = (0, sx * 0.22, 0)
        # 4 diagonal hip ridges (垂脊)
        for sx in (-1, 1):
            for sy in (-1, 1):
                p0 = Vector((sx * inner_w / 2, sy * inner_d / 2, base_z + ridge_h + 0.08))
                p1 = Vector((sx * outer_w / 2, sy * outer_d / 2, base_z + 0.85))
                mid = (p0 + p1) * 0.5
                dv = p1 - p0
                hr = add_box(f"{name}_Hip_{sx}_{sy}", (dv.length, 0.24, 0.26), mid, mat_trim, bevel=0.03)
                hr.rotation_euler = (0, -math.atan2(dv.z, math.hypot(dv.x, dv.y)), math.atan2(dv.y, dv.x))
    return obj

# Lower flying-eave skirt roof (下檐)
LOWER_ROOF_Z = FLOOR1_Z + HALL1_H + 0.05
build_curved_roof("LowerEaveRoof", 14.8, 5.2, 23.6, 11.4, LOWER_ROOF_Z, 2.2, mat_roof_tile, mat_ridge, add_ridges=False)

# Second-story pavilion hall (二层城楼)
FLOOR2_Z = LOWER_ROOF_Z + 1.85
HALL2_W, HALL2_D, HALL2_H = 14.2, 4.8, 3.6
add_box("Hall2Core", (HALL2_W, HALL2_D, HALL2_H), (0, 0, FLOOR2_Z + HALL2_H / 2), mat_red_wall, bevel=0.04)
for sy in (-2.55, 2.55):
    for cx in (-6.6, -4.4, -2.2, 0.0, 2.2, 4.4, 6.6):
        add_cyl(f"Col2_{cx}_{sy}", 0.18, HALL2_H, (cx, sy, FLOOR2_Z + HALL2_H / 2), mat_red_pillar, segs=12)
        add_box(f"Dougong2_{cx}_{sy}", (0.62, 0.64, 0.34), (cx, sy, FLOOR2_Z + HALL2_H - 0.1), mat_dark_wood, bevel=0.02)

# Upper main double-eave roof (上檐歇山顶)
UPPER_ROOF_Z = FLOOR2_Z + HALL2_H + 0.02
build_curved_roof("UpperMainRoof", 10.6, 0.6, 20.6, 9.8, UPPER_ROOF_Z, 3.7, mat_roof_tile, mat_ridge, add_ridges=True)

# Imperial Gold-Framed Plaque (南头古城 / 岭南重镇) on front & back upper facade
for sy in (-2.75, 2.75):
    add_box(f"PlaqueFrame_{sy}", (4.6, 0.24, 1.35), (0, sy, FLOOR2_Z + HALL2_H - 0.85), mat_gold, bevel=0.04)
    add_box(f"PlaqueBoard_{sy}", (4.1, 0.28, 0.98), (0, sy, FLOOR2_Z + HALL2_H - 0.85), mat_dark_wood, bevel=0.02)
    # 4 embossed golden calligraphy glyphs on plaque
    for gx in (-1.2, -0.4, 0.4, 1.2):
        add_box(f"Glyph_{sy}_{gx}", (0.48, 0.34, 0.56), (gx, sy, FLOOR2_Z + HALL2_H - 0.85), mat_gold, bevel=0.02)

# Hanging glowing red palace lanterns (大红宫灯) under front & back eaves
for sy in (-3.65, 3.65):
    for lx in (-7.5, -4.5, -1.5, 1.5, 4.5, 7.5):
        lz = FLOOR1_Z + HALL1_H - 0.95
        add_cyl(f"LanternCapT_{lx}_{sy}", 0.22, 0.12, (lx, sy, lz + 0.42), mat_gold, segs=10)
        add_cyl(f"LanternBody_{lx}_{sy}", 0.34, 0.72, (lx, sy, lz), mat_lantern, segs=12)
        add_cyl(f"LanternCapB_{lx}_{sy}", 0.20, 0.12, (lx, sy, lz - 0.42), mat_gold, segs=10)

# ── 5. Export GLB (Y-up for Three.js, Draco compressed) ─────────────────────
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=OUT_PATH,
    export_format='GLB',
    export_yup=True,
    export_materials='EXPORT',
    export_texcoords=True,
    export_normals=True,
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=6,
)
print(f"SUCCESS: Exported real Blender Nantou Ancient City Gate -> {OUT_PATH}")
