"""Build a photorealistic, Nano Banana PBR-textured, 100% Mixamo-skinned winter down puffer jacket
directly onto hero_exec.glb in Blender:
  - Texture: Nano Banana seamless quilted ripstop nylon puffer fabric (diffuse + bump)
  - Torso:   Wolf3D_Outfit_Top sculpted with 3D horizontal puffer baffles + clean cylindrical UV
  - Sleeves: Wolf3D_Body skinned arm/forearm mesh inflated + 3D arm baffles + clean arm-axis UV
  - Export:  client/public/models/characters/hero-exec-winter.glb (Draco compressed)
  - Preview: Renders a quick front/back check image so quality is verified before shipping.

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_hero_winter.py
"""
import math
import os
import bpy
import bmesh

PUFFER_TEX = "/Users/alexmbp/.gemini/antigravity/brain/3a03c658-ff80-4e71-b23e-b6f623e9855e/puffer_fabric_diffuse_1797737823937.jpg"
PREVIEW_OUT = "/Users/alexmbp/.gemini/antigravity/brain/3a03c658-ff80-4e71-b23e-b6f623e9855e/scratch/hero_winter_preview.png"


def make_puffer_material():
    mat = bpy.data.materials.new(name="Wolf3D_Outfit_Top")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.58
    bsdf.inputs["Metallic"].default_value = 0.04
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.14
        bsdf.inputs["Coat Roughness"].default_value = 0.45

    tex = nt.nodes.new("ShaderNodeTexImage")
    img = bpy.data.images.load(PUFFER_TEX)
    img.pack()
    tex.image = img
    tex.extension = "REPEAT"

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.35
    bump.inputs["Distance"].default_value = 0.008

    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(tex.outputs["Color"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def build_hero_winter():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    src = os.path.abspath("client/public/models/characters/hero_exec.glb")
    bpy.ops.import_scene.gltf(filepath=src)

    body = bpy.data.objects.get("Wolf3D_Body")
    top = bpy.data.objects.get("Wolf3D_Outfit_Top")
    if not body or not top:
        raise RuntimeError("Missing Wolf3D_Body or Wolf3D_Outfit_Top in hero_exec.glb")

    puffer_mat = make_puffer_material()

    # 1. Sculpt Wolf3D_Outfit_Top into a real 3D quilted puffer jacket torso + clean horizontal cylindrical UV
    me_top = top.data
    bm = bmesh.new()
    bm.from_mesh(me_top)
    bm.normal_update()
    uv_layer = bm.loops.layers.uv.verify()

    # Find torso Z span
    zs = [v.co.z for v in bm.verts]
    z_min, z_max = min(zs), max(zs)
    baffle_pitch = 0.082  # ~8.2 cm per horizontal down baffle (matches real puffer jacket!)

    for v in bm.verts:
        # Keep collar snug at neck, inflate chest/waist/shoulders into soft down puffer volume;
        # slightly taper the old short-sleeve bottom hem inward so the long sleeve flows out smoothly.
        neck_fade = max(0.0, min(1.0, (z_max - v.co.z) / 0.10))
        hem_fade = max(0.0, min(1.0, (v.co.z - z_min) / 0.04))
        baffle = abs(math.sin(((v.co.z - z_min) / baffle_pitch) * math.pi))
        in_short_sleeve = abs(v.co.x) > 0.21
        inflate = (0.004 if in_short_sleeve else 0.012 + 0.0055 * baffle) * neck_fade * (0.55 + 0.45 * hem_fade)
        v.co += v.normal * inflate

    # Clean cylindrical UV so horizontal baffle stitches wrap seamlessly around torso!
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            ang = math.atan2(co.x, -co.y)
            u = (ang / (2.0 * math.pi) + 0.5) * 1.35
            v_uv = (co.z - z_min) / (baffle_pitch * 9.0)
            loop[uv_layer].uv = (u, v_uv)

    bm.normal_update()
    bm.to_mesh(me_top)
    bm.free()
    me_top.update()
    top.data.materials.clear()
    top.data.materials.append(puffer_mat)
    bpy.context.view_layer.objects.active = top
    bpy.ops.object.shade_smooth()

    # 2. Build skinned long puffer sleeves from Wolf3D_Body (inheriting 100% exact Mixamo arm weights!)
    sleeves = body.copy()
    sleeves.data = body.data.copy()
    sleeves.name = "Wolf3D_Winter_Sleeves"
    bpy.context.collection.objects.link(sleeves)
    sleeves.parent = body.parent
    sleeves.matrix_local = body.matrix_local.copy()

    arm_vgs = set()
    hand_vgs = set()
    for vg in sleeves.vertex_groups:
        n = vg.name.lower()
        if any(k in n for k in ("leftarm", "rightarm", "leftforearm", "rightforearm", "leftshoulder", "rightshoulder")):
            arm_vgs.add(vg.index)
        if any(k in n for k in ("hand", "thumb", "index", "middle", "ring", "pinky", "neck", "head")):
            hand_vgs.add(vg.index)

    me_sl = sleeves.data
    keep_vert = [False] * len(me_sl.vertices)
    for v in me_sl.vertices:
        arm_w = sum(g.weight for g in v.groups if g.group in arm_vgs)
        hand_w = sum(g.weight for g in v.groups if g.group in hand_vgs)
        if arm_w >= 0.40 and hand_w < 0.25:
            keep_vert[v.index] = True

    bm = bmesh.new()
    bm.from_mesh(me_sl)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    uv_sl = bm.loops.layers.uv.verify()

    del_faces = [f for f in bm.faces if not all(keep_vert[v.index] for v in f.verts)]
    bmesh.ops.delete(bm, geom=del_faces, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")

    bm.normal_update()
    # Inflate sleeves with matching 3D down baffle rings perpendicular to arm length
    for v in bm.verts:
        arm_len = abs(v.co.x)  # in T/A-pose, |x| increases along the arm from shoulder to wrist
        baffle = abs(math.sin((arm_len / baffle_pitch) * math.pi))
        v.co += v.normal * (0.0145 + 0.0045 * baffle)

    # Clean cylindrical UV along the arm axis so quilted stitches wrap neatly around each sleeve!
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            arm_len = abs(co.x)
            ang = math.atan2(co.z - 1.42, -co.y)
            u = (ang / (2.0 * math.pi) + 0.5) * 0.55
            v_uv = arm_len / (baffle_pitch * 9.0)
            loop[uv_sl].uv = (u, v_uv)

    bm.normal_update()
    bm.to_mesh(me_sl)
    bm.free()
    me_sl.update()

    sleeves.data.materials.clear()
    sleeves.data.materials.append(puffer_mat)
    bpy.context.view_layer.objects.active = sleeves
    bpy.ops.object.shade_smooth()

    sol = sleeves.modifiers.new("CuffThickness", "SOLIDIFY")
    sol.thickness = 0.003
    sol.offset = 1.0
    bpy.ops.object.modifier_move_to_index(modifier=sol.name, index=0)
    bpy.ops.object.modifier_apply(modifier=sol.name)

    # Export Draco-compressed GLB
    dst = os.path.abspath("client/public/models/characters/hero-exec-winter.glb")
    bpy.ops.export_scene.gltf(
        filepath=dst,
        export_format="GLB",
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_skins=True,
        export_animations=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(f"[hero-winter] built {dst} (sleeve_verts={len(sleeves.data.vertices)})")

    # Quick Cycles CPU preview render so we visually verify BEFORE shipping!
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.render.resolution_x = 640
    scene.render.resolution_y = 760
    scene.render.filepath = PREVIEW_OUT

    # Hide built-in sunglasses in preview for clean look
    gl = bpy.data.objects.get("Wolf3D_Glasses")
    if gl:
        gl.hide_render = True

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.78, 0.80, 0.84, 1.0)
        bg.inputs["Strength"].default_value = 0.9

    bpy.ops.object.light_add(type="AREA", location=(1.2, -2.0, 2.2))
    key = bpy.context.active_object
    key.data.energy = 160
    key.data.size = 1.8
    key.rotation_euler = (math.radians(65), 0, math.radians(30))

    bpy.ops.object.camera_add(location=(0.25, -2.35, 1.08), rotation=(math.radians(86), 0, math.radians(6)))
    scene.camera = bpy.context.active_object
    bpy.ops.render.render(write_still=True)
    print(f"[hero-winter] preview saved to {PREVIEW_OUT}")


build_hero_winter()
