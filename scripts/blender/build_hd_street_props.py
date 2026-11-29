"""Bake high-detail PBR Draco GLB streetscape props in Blender 5.3.0:
  1. hd-granite-planter.glb  — Beveled granite planter trough + multi-frond subtropical foliage & bougainvillea
  2. hd-safety-bollard.glb   — Brushed-steel architectural bollard with reflective bands & LED dome
  3. hd-fire-hydrant.glb     — Municipal cast-iron red fire hydrant with side nozzles & brass caps

Run:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_hd_street_props.py
"""
import math
import os
import random
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

OUT_DIR = os.path.abspath("client/public/models/world/streetscape")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, roughness=0.5, metallic=0.0, coat=0.0, emission=None, emission_strength=0.0):
    m = bpy.data.materials.new(name=name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if emission is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return m


def add_mesh(name, bm, mat):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def export_glb(filename):
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(f"[hd-props] Exported {path} ({os.path.getsize(path):,} bytes)")


def build_granite_planter():
    clear_scene()
    granite = make_mat("GraniteBody", (0.78, 0.76, 0.72), roughness=0.68, metallic=0.05)
    trim = make_mat("GraniteTrim", (0.56, 0.54, 0.50), roughness=0.52, metallic=0.10)
    bronze = make_mat("BronzePlinth", (0.22, 0.20, 0.18), roughness=0.38, metallic=0.72)
    soil = make_mat("MulchSoil", (0.14, 0.11, 0.08), roughness=0.96)
    pebble = make_mat("RiverPebble", (0.48, 0.46, 0.43), roughness=0.62, metallic=0.04)
    stem_mat = make_mat("WoodyStem", (0.26, 0.19, 0.13), roughness=0.86)
    leaf_dark = make_mat("FoliageDark", (0.08, 0.25, 0.10), roughness=0.42, coat=0.28)
    leaf_mid = make_mat("FoliageMid", (0.14, 0.36, 0.14), roughness=0.38, coat=0.32)
    leaf_bright = make_mat("FoliageBright", (0.22, 0.48, 0.18), roughness=0.36, coat=0.35)
    liriope = make_mat("LiriopeGrass", (0.18, 0.42, 0.15), roughness=0.48, coat=0.15)
    blossom_mag = make_mat("BougainvilleaMagenta", (0.84, 0.12, 0.42), roughness=0.42, coat=0.12)
    blossom_pink = make_mat("BougainvilleaPink", (0.94, 0.32, 0.56), roughness=0.44, coat=0.12)

    # 1. Architectural recessed dark-bronze plinth + chamfered granite trough (1.56m x 0.70m x 0.52m)
    bm_plinth = bmesh.new()
    bmesh.ops.create_cube(bm_plinth, size=1.0, matrix=Matrix.Translation((0, 0, 0.04)) @ Matrix.Diagonal((1.40, 0.56, 0.08, 1)))
    bmesh.ops.bevel(bm_plinth, geom=list(bm_plinth.edges), offset=0.008, segments=1, affect="EDGES")
    add_mesh("PlanterPlinth", bm_plinth, bronze)

    bm_body = bmesh.new()
    bmesh.ops.create_cube(bm_body, size=1.0, matrix=Matrix.Translation((0, 0, 0.265)) @ Matrix.Diagonal((1.52, 0.66, 0.37, 1)))
    bmesh.ops.bevel(bm_body, geom=list(bm_body.edges), offset=0.022, segments=2, affect="EDGES")
    add_mesh("PlanterGranite", bm_body, granite)

    # Mitered overhanging granite coping rim + recessed architectural shadow flutes
    bm_trim = bmesh.new()
    for sy in (-0.315, 0.315):
        bmesh.ops.create_cube(bm_trim, size=1.0, matrix=Matrix.Translation((0, sy, 0.47)) @ Matrix.Diagonal((1.60, 0.095, 0.07, 1)))
    for sx in (-0.755, 0.755):
        bmesh.ops.create_cube(bm_trim, size=1.0, matrix=Matrix.Translation((sx, 0, 0.47)) @ Matrix.Diagonal((0.095, 0.54, 0.07, 1)))
    for fx in (-0.56, -0.36, -0.18, 0.0, 0.18, 0.36, 0.56):
        for sy in (-0.335, 0.335):
            bmesh.ops.create_cube(bm_trim, size=1.0, matrix=Matrix.Translation((fx, sy, 0.265)) @ Matrix.Diagonal((0.028, 0.016, 0.27, 1)))
    bmesh.ops.bevel(bm_trim, geom=list(bm_trim.edges), offset=0.008, segments=1, affect="EDGES")
    add_mesh("PlanterTrim", bm_trim, trim)

    # Dark organic soil bed + decorative river pebbles
    bm_soil = bmesh.new()
    bmesh.ops.create_cube(bm_soil, size=1.0, matrix=Matrix.Translation((0, 0, 0.435)) @ Matrix.Diagonal((1.40, 0.52, 0.05, 1)))
    add_mesh("PlanterSoil", bm_soil, soil)

    rng = random.Random(42)
    bm_peb = bmesh.new()
    for _ in range(18):
        px = rng.uniform(-0.62, 0.62)
        py = rng.uniform(-0.20, 0.20)
        bmesh.ops.create_icosphere(
            bm_peb, subdivisions=1, radius=rng.uniform(0.022, 0.036),
            matrix=Matrix.Translation((px, py, 0.462)) @ Matrix.Diagonal((1.2, 0.9, 0.45, 1))
        )
    add_mesh("PlanterPebbles", bm_peb, pebble)

    # Helper: 6-segment arched botanical leaf with V-shaped central midrib fold (crisp specular catch!)
    def add_folded_leaf(bm, origin, yaw, pitch, length, width, arch=0.22):
        rot = Euler((pitch, 0.0, yaw), "XYZ").to_matrix().to_4x4()
        mat = Matrix.Translation(origin) @ rot
        # Spine + left/right margins at 3 stations along the blade
        v_base = bm.verts.new(mat @ Vector((0.0, 0.0, 0.0)))
        w1, w2 = width * 0.50, width * 0.38
        z1, z2, z3 = length * arch, length * arch * 0.78, -length * arch * 0.25
        v_l1 = bm.verts.new(mat @ Vector((-w1, length * 0.34, z1 + width * 0.12)))
        v_m1 = bm.verts.new(mat @ Vector((0.0, length * 0.34, z1)))
        v_r1 = bm.verts.new(mat @ Vector((w1, length * 0.34, z1 + width * 0.12)))
        v_l2 = bm.verts.new(mat @ Vector((-w2, length * 0.70, z2 + width * 0.09)))
        v_m2 = bm.verts.new(mat @ Vector((0.0, length * 0.70, z2)))
        v_r2 = bm.verts.new(mat @ Vector((w2, length * 0.70, z2 + width * 0.09)))
        v_tip = bm.verts.new(mat @ Vector((0.0, length, z3)))
        bm.faces.new((v_base, v_m1, v_l1))
        bm.faces.new((v_base, v_r1, v_m1))
        bm.faces.new((v_l1, v_m1, v_m2, v_l2))
        bm.faces.new((v_m1, v_r1, v_r2, v_m2))
        bm.faces.new((v_l2, v_m2, v_tip))
        bm.faces.new((v_m2, v_r2, v_tip))

    # Helper: 3-petal bougainvillea cluster
    def add_flower_cluster(bm, origin, scale=1.0):
        for p in range(3):
            ang = p * (math.tau / 3.0) + rng.uniform(-0.2, 0.2)
            add_folded_leaf(bm, origin, ang, rng.uniform(0.15, 0.45), 0.075 * scale, 0.055 * scale, arch=0.14)

    bm_stem = bmesh.new()
    bm_dark = bmesh.new()
    bm_mid = bmesh.new()
    bm_bright = bmesh.new()
    bm_grass = bmesh.new()
    bm_mag = bmesh.new()
    bm_pink = bmesh.new()

    # 5 lush woody shrub clusters with layered broad-leaf canopies + bougainvillea
    centers = [(-0.52, -0.03), (-0.26, 0.05), (0.0, -0.02), (0.26, 0.05), (0.52, -0.03)]
    for idx, (cx, cy) in enumerate(centers):
        # Woody stems rising from soil
        for s in range(3):
            sa = s * 2.1 + idx
            sh = rng.uniform(0.22, 0.36)
            lean = Euler((rng.uniform(-0.22, 0.22), rng.uniform(-0.22, 0.22), sa), "XYZ").to_matrix().to_4x4()
            bmesh.ops.create_cone(
                bm_stem, cap_ends=True, cap_tris=False, segments=6, radius1=0.018, radius2=0.008, depth=sh,
                matrix=Matrix.Translation((cx + math.cos(sa) * 0.04, cy + math.sin(sa) * 0.03, 0.45 + sh * 0.45)) @ lean
            )
        # Lower broad dark evergreen canopy
        for k in range(11):
            ang = (k / 11.0) * math.tau + rng.uniform(-0.22, 0.22)
            ox = cx + math.cos(ang) * rng.uniform(0.03, 0.11)
            oy = cy + math.sin(ang) * rng.uniform(0.02, 0.09)
            oz = 0.50 + rng.uniform(0.0, 0.15)
            add_folded_leaf(bm_dark, Vector((ox, oy, oz)), ang, rng.uniform(0.12, 0.48), rng.uniform(0.24, 0.34), rng.uniform(0.12, 0.16))
        # Mid-canopy lush foliage
        for k in range(10):
            ang = (k / 10.0) * math.tau + rng.uniform(-0.24, 0.24)
            ox = cx + math.cos(ang) * rng.uniform(0.02, 0.09)
            oy = cy + math.sin(ang) * rng.uniform(0.02, 0.07)
            oz = 0.62 + rng.uniform(0.0, 0.16)
            add_folded_leaf(bm_mid, Vector((ox, oy, oz)), ang, rng.uniform(0.28, 0.72), rng.uniform(0.21, 0.30), rng.uniform(0.10, 0.14))
        # Sunlit top shoots
        for k in range(7):
            ang = (k / 7.0) * math.tau + rng.uniform(-0.28, 0.28)
            ox = cx + math.cos(ang) * rng.uniform(0.01, 0.07)
            oy = cy + math.sin(ang) * rng.uniform(0.01, 0.05)
            oz = 0.74 + rng.uniform(0.0, 0.14)
            add_folded_leaf(bm_bright, Vector((ox, oy, oz)), ang, rng.uniform(0.42, 0.88), rng.uniform(0.16, 0.23), rng.uniform(0.08, 0.11))
        # Multi-petal bougainvillea flower clusters
        for k in range(4):
            ang = rng.uniform(0, math.tau)
            origin = Vector((cx + math.cos(ang) * rng.uniform(0.04, 0.17), cy + math.sin(ang) * rng.uniform(0.03, 0.13), 0.74 + rng.uniform(0.02, 0.18)))
            add_flower_cluster(bm_mag if (k + idx) % 2 == 0 else bm_pink, origin, rng.uniform(0.95, 1.3))

    # Ornamental liriope grass tufts bordering the front/back edges of the planter
    for gx in (-0.60, -0.35, -0.10, 0.15, 0.40, 0.60):
        for gy in (-0.19, 0.19):
            for b in range(5):
                ang = (math.pi * 0.5 if gy > 0 else -math.pi * 0.5) + rng.uniform(-0.85, 0.85)
                add_folded_leaf(bm_grass, Vector((gx, gy, 0.46)), ang, rng.uniform(0.18, 0.58), rng.uniform(0.20, 0.28), 0.042, arch=0.34)

    add_mesh("WoodyStems", bm_stem, stem_mat)
    add_mesh("FoliageDark", bm_dark, leaf_dark)
    add_mesh("FoliageMid", bm_mid, leaf_mid)
    add_mesh("FoliageBright", bm_bright, leaf_bright)
    add_mesh("LiriopeGrass", bm_grass, liriope)
    add_mesh("BougainvilleaMagenta", bm_mag, blossom_mag)
    add_mesh("BougainvilleaPink", bm_pink, blossom_pink)
    export_glb("hd-granite-planter.glb")


def build_hedge_bed_segment():
    """2.20m x 1.24m modular Shenzhen roadside granite planting bed with lush curved botanical foliage (ZERO spheres/icosahedrons!)."""
    clear_scene()
    granite = make_mat("CurbGranite", (0.76, 0.75, 0.71), roughness=0.72, metallic=0.04)
    soil = make_mat("BedMulch", (0.14, 0.11, 0.08), roughness=0.96)
    leaf_dark = make_mat("HedgeDark", (0.08, 0.24, 0.10), roughness=0.45, coat=0.22)
    leaf_mid = make_mat("HedgeMid", (0.15, 0.37, 0.14), roughness=0.40, coat=0.26)
    leaf_bright = make_mat("HedgeBright", (0.24, 0.49, 0.19), roughness=0.38, coat=0.28)
    liriope = make_mat("BorderGrass", (0.19, 0.43, 0.16), roughness=0.48)
    blossom = make_mat("BedBougainvillea", (0.88, 0.18, 0.46), roughness=0.42, coat=0.12)

    # 1. Chamfered granite roadside curb border (width X=1.24m, length Y=2.20m, height Z=0.17m)
    bm_curb = bmesh.new()
    for sx in (-0.56, 0.56):
        bmesh.ops.create_cube(bm_curb, size=1.0, matrix=Matrix.Translation((sx, 0, 0.085)) @ Matrix.Diagonal((0.12, 2.20, 0.17, 1)))
    for sy in (-1.04, 1.04):
        bmesh.ops.create_cube(bm_curb, size=1.0, matrix=Matrix.Translation((0, sy, 0.085)) @ Matrix.Diagonal((1.00, 0.12, 0.17, 1)))
    bmesh.ops.bevel(bm_curb, geom=list(bm_curb.edges), offset=0.015, segments=2, affect="EDGES")
    add_mesh("BedCurb", bm_curb, granite)

    bm_soil = bmesh.new()
    bmesh.ops.create_cube(bm_soil, size=1.0, matrix=Matrix.Translation((0, 0, 0.065)) @ Matrix.Diagonal((1.04, 2.02, 0.11, 1)))
    add_mesh("BedSoil", bm_soil, soil)

    rng = random.Random(108)

    def add_folded_leaf(bm, origin, yaw, pitch, length, width, arch=0.20):
        rot = Euler((pitch, 0.0, yaw), "XYZ").to_matrix().to_4x4()
        mat = Matrix.Translation(origin) @ rot
        v0 = bm.verts.new(mat @ Vector((0.0, 0.0, 0.0)))
        w1, w2 = width * 0.50, width * 0.36
        z1, z2, z3 = length * arch, length * arch * 0.72, -length * arch * 0.22
        vl1 = bm.verts.new(mat @ Vector((-w1, length * 0.35, z1 + width * 0.11)))
        vm1 = bm.verts.new(mat @ Vector((0.0, length * 0.35, z1)))
        vr1 = bm.verts.new(mat @ Vector((w1, length * 0.35, z1 + width * 0.11)))
        vl2 = bm.verts.new(mat @ Vector((-w2, length * 0.72, z2 + width * 0.08)))
        vm2 = bm.verts.new(mat @ Vector((0.0, length * 0.72, z2)))
        vr2 = bm.verts.new(mat @ Vector((w2, length * 0.72, z2 + width * 0.08)))
        vt = bm.verts.new(mat @ Vector((0.0, length, z3)))
        bm.faces.new((v0, vm1, vl1))
        bm.faces.new((v0, vr1, vm1))
        bm.faces.new((vl1, vm1, vm2, vl2))
        bm.faces.new((vm1, vr1, vr2, vm2))
        bm.faces.new((vl2, vm2, vt))
        bm.faces.new((vm2, vr2, vt))

    bm_dark = bmesh.new()
    bm_mid = bmesh.new()
    bm_bright = bmesh.new()
    bm_grass = bmesh.new()
    bm_bloom = bmesh.new()

    # 6 dense shrub clusters along the 2.2m bed (rich layered botanical leaves, ZERO balls!)
    for idx, cy in enumerate((-0.82, -0.49, -0.16, 0.16, 0.49, 0.82)):
        cx = -0.06 if idx % 2 == 0 else 0.06
        for k in range(10):
            ang = (k / 10.0) * math.tau + rng.uniform(-0.25, 0.25)
            ox = cx + math.cos(ang) * rng.uniform(0.04, 0.22)
            oy = cy + math.sin(ang) * rng.uniform(0.04, 0.16)
            oz = 0.16 + rng.uniform(0.0, 0.20)
            add_folded_leaf(bm_dark, Vector((ox, oy, oz)), ang, rng.uniform(0.08, 0.44), rng.uniform(0.28, 0.40), rng.uniform(0.14, 0.19))
        for k in range(9):
            ang = (k / 9.0) * math.tau + rng.uniform(-0.25, 0.25)
            ox = cx + math.cos(ang) * rng.uniform(0.02, 0.16)
            oy = cy + math.sin(ang) * rng.uniform(0.02, 0.12)
            oz = 0.34 + rng.uniform(0.0, 0.18)
            add_folded_leaf(bm_mid, Vector((ox, oy, oz)), ang, rng.uniform(0.22, 0.65), rng.uniform(0.24, 0.34), rng.uniform(0.12, 0.16))
        for k in range(6):
            ang = (k / 6.0) * math.tau + rng.uniform(-0.28, 0.28)
            ox = cx + math.cos(ang) * rng.uniform(0.01, 0.11)
            oy = cy + math.sin(ang) * rng.uniform(0.01, 0.09)
            oz = 0.48 + rng.uniform(0.0, 0.16)
            add_folded_leaf(bm_bright, Vector((ox, oy, oz)), ang, rng.uniform(0.38, 0.82), rng.uniform(0.18, 0.26), rng.uniform(0.09, 0.13))
        if idx % 2 == 0:
            for k in range(3):
                ang = rng.uniform(0, math.tau)
                origin = Vector((cx + math.cos(ang) * 0.16, cy + math.sin(ang) * 0.12, 0.52 + rng.uniform(0.0, 0.14)))
                for p in range(3):
                    add_folded_leaf(bm_bloom, origin, ang + p * 2.1, rng.uniform(0.18, 0.45), 0.09, 0.065, arch=0.14)

    # Lush border liriope grass along both curbs
    for gy in (-0.88, -0.52, -0.18, 0.18, 0.52, 0.88):
        for gx in (-0.40, 0.40):
            for b in range(5):
                ang = (0.0 if gx > 0 else math.pi) + rng.uniform(-0.9, 0.9)
                add_folded_leaf(bm_grass, Vector((gx, gy, 0.13)), ang, rng.uniform(0.15, 0.52), rng.uniform(0.22, 0.32), 0.048, arch=0.35)

    add_mesh("HedgeDark", bm_dark, leaf_dark)
    add_mesh("HedgeMid", bm_mid, leaf_mid)
    add_mesh("HedgeBright", bm_bright, leaf_bright)
    add_mesh("BorderGrass", bm_grass, liriope)
    add_mesh("BedBougainvillea", bm_bloom, blossom)
    export_glb("hd-hedge-bed-segment.glb")


def build_safety_bollard():
    clear_scene()
    steel = make_mat("BrushedSteel", (0.72, 0.76, 0.80), roughness=0.28, metallic=0.86)
    dark_base = make_mat("AnodizedBase", (0.20, 0.22, 0.25), roughness=0.45, metallic=0.65)
    reflect = make_mat("ReflectiveBand", (0.98, 0.76, 0.18), roughness=0.22, metallic=0.1, emission=(0.98, 0.72, 0.15), emission_strength=0.45)

    # Flanged base collar
    bm_base = bmesh.new()
    bmesh.ops.create_cone(bm_base, cap_ends=True, cap_tris=False, segments=20, radius1=0.115, radius2=0.105, depth=0.045, matrix=Matrix.Translation((0, 0, 0.0225)))
    bmesh.ops.create_cone(bm_base, cap_ends=True, cap_tris=False, segments=20, radius1=0.088, radius2=0.076, depth=0.06, matrix=Matrix.Translation((0, 0, 0.075)))
    add_mesh("BollardBase", bm_base, dark_base)

    # Main stainless-steel shaft + domed cap
    bm_shaft = bmesh.new()
    bmesh.ops.create_cone(bm_shaft, cap_ends=True, cap_tris=False, segments=20, radius1=0.072, radius2=0.068, depth=0.68, matrix=Matrix.Translation((0, 0, 0.44)))
    bmesh.ops.create_uvsphere(bm_shaft, u_segments=20, v_segments=10, radius=0.068, matrix=Matrix.Translation((0, 0, 0.78)) @ Matrix.Diagonal((1, 1, 0.55, 1)))
    add_mesh("BollardSteel", bm_shaft, steel)

    # Dual reflective safety collars
    bm_band = bmesh.new()
    for z in (0.60, 0.70):
        bmesh.ops.create_cone(bm_band, cap_ends=True, cap_tris=False, segments=20, radius1=0.0715, radius2=0.0715, depth=0.036, matrix=Matrix.Translation((0, 0, z)))
    add_mesh("BollardReflect", bm_band, reflect)
    export_glb("hd-safety-bollard.glb")


def build_fire_hydrant():
    clear_scene()
    red_iron = make_mat("HydrantRed", (0.76, 0.11, 0.11), roughness=0.36, metallic=0.32, coat=0.25)
    brass = make_mat("HydrantBrass", (0.82, 0.65, 0.24), roughness=0.28, metallic=0.88)

    bm_red = bmesh.new()
    # Ground flange
    bmesh.ops.create_cone(bm_red, cap_ends=True, cap_tris=False, segments=16, radius1=0.17, radius2=0.16, depth=0.06, matrix=Matrix.Translation((0, 0, 0.03)))
    # Lower barrel
    bmesh.ops.create_cone(bm_red, cap_ends=True, cap_tris=False, segments=16, radius1=0.125, radius2=0.115, depth=0.46, matrix=Matrix.Translation((0, 0, 0.29)))
    # Mid collar flange
    bmesh.ops.create_cone(bm_red, cap_ends=True, cap_tris=False, segments=16, radius1=0.145, radius2=0.145, depth=0.055, matrix=Matrix.Translation((0, 0, 0.54)))
    # Upper head & domed bonnet
    bmesh.ops.create_cone(bm_red, cap_ends=True, cap_tris=False, segments=16, radius1=0.118, radius2=0.105, depth=0.16, matrix=Matrix.Translation((0, 0, 0.64)))
    bmesh.ops.create_uvsphere(bm_red, u_segments=16, v_segments=8, radius=0.105, matrix=Matrix.Translation((0, 0, 0.72)) @ Matrix.Diagonal((1, 1, 0.65, 1)))
    add_mesh("HydrantBody", bm_red, red_iron)

    bm_brass = bmesh.new()
    # Left & right hose nozzles
    for sx in (-1, 1):
        rot = Euler((0, sx * math.pi / 2, 0), "XYZ").to_matrix().to_4x4()
        bmesh.ops.create_cone(bm_brass, cap_ends=True, cap_tris=False, segments=14, radius1=0.052, radius2=0.048, depth=0.12, matrix=Matrix.Translation((sx * 0.14, 0, 0.44)) @ rot)
        bmesh.ops.create_cone(bm_brass, cap_ends=True, cap_tris=False, segments=6, radius1=0.034, radius2=0.034, depth=0.035, matrix=Matrix.Translation((sx * 0.20, 0, 0.44)) @ rot)
    # Front main steamer nozzle
    rot_f = Euler((math.pi / 2, 0, 0), "XYZ").to_matrix().to_4x4()
    bmesh.ops.create_cone(bm_brass, cap_ends=True, cap_tris=False, segments=14, radius1=0.068, radius2=0.064, depth=0.10, matrix=Matrix.Translation((0, -0.14, 0.38)) @ rot_f)
    # Top pentagonal operating nut
    bmesh.ops.create_cone(bm_brass, cap_ends=True, cap_tris=False, segments=5, radius1=0.036, radius2=0.034, depth=0.065, matrix=Matrix.Translation((0, 0, 0.81)))
    add_mesh("HydrantBrass", bm_brass, brass)
    export_glb("hd-fire-hydrant.glb")


if __name__ == "__main__":
    build_granite_planter()
    build_hedge_bed_segment()
    build_safety_bollard()
    build_fire_hydrant()
