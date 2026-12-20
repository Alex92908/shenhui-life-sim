"""Build 3 distinct, Mixamo-rigged GBA street NPC variants in Blender:
  1. asian-commuter-street.glb  — Asian male commuter (no sunglasses, reshaped jaw/hair, commuter shirt/trousers)
  2. senior-uncle-street.glb    — GBA senior uncle (mature torso/jaw, silver-grey hair, reading glasses, classic slacks)
  3. senior-auntie-street.glb   — GBA senior auntie (mature proportions, silver-brown hair, modest cardigan palette)

All 3 preserve 100% of original skin weights, UVs, PBR textures, and Mixamo skeletons so they share
the unified locomotion & emote clip library with zero clipping.

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_gba_npc_variants.py
"""
import math
import os
import bpy


def tint_material_base(mat, rgb, mix_factor=0.65, roughness=None):
    if not mat or not mat.use_nodes:
        return
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if not bsdf:
        return
    base_in = bsdf.inputs.get("Base Color")
    if base_in and base_in.is_linked:
        src_socket = base_in.links[0].from_socket
        nt.links.remove(base_in.links[0])
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MIX"
        mix.inputs["Factor"].default_value = mix_factor
        mix.inputs[7].default_value = (rgb[0], rgb[1], rgb[2], 1.0)
        nt.links.new(src_socket, mix.inputs[6])
        nt.links.new(mix.outputs[2], base_in)
    elif base_in:
        base_in.default_value = (rgb[0], rgb[1], rgb[2], 1.0)
    if roughness is not None:
        r_in = bsdf.inputs.get("Roughness")
        if r_in and not r_in.is_linked:
            r_in.default_value = roughness


def smooth_deform_mesh(obj, fn):
    if not obj or obj.type != "MESH":
        return
    me = obj.data
    for v in me.vertices:
        v.co = fn(v.co.copy())
    me.update()


def export_street_glb(dst: str, keep_anims: bool = False):
    if not keep_anims:
        for action in list(bpy.data.actions):
            bpy.data.actions.remove(action)
    bpy.ops.export_scene.gltf(
        filepath=os.path.abspath(dst),
        export_format="GLB",
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_skins=True,
        export_animations=keep_anims,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )


def build_asian_commuter():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath("client/public/models/characters/hero_exec.glb"))

    # Remove sunglasses so face is clearly bare & distinct from the player protagonist
    glasses = bpy.data.objects.get("Wolf3D_Glasses")
    if glasses:
        bpy.data.objects.remove(glasses, do_unlink=True)

    # Subtle anatomical face reshape (slightly broader jaw/cheeks, leaner chin)
    head = bpy.data.objects.get("Wolf3D_Head")
    if head:
        def reshape_head(co):
            # In Blender Z-up after glTF import, head center is around z ~ 1.62
            if 1.48 < co.z < 1.62:
                w = math.sin(((co.z - 1.48) / 0.14) * math.pi)
                co.x *= 1.0 + 0.055 * w
                if co.y < 0:  # front face (-Y in Blender glTF import)
                    co.y *= 1.0 + 0.02 * w
            return co
        smooth_deform_mesh(head, reshape_head)

    # Keep full, lush commuter hairstyle strictly OUTSIDE the skull (never shrink Z into the head!)
    hair = bpy.data.objects.get("Wolf3D_Hair")
    if hair:
        def reshape_hair(co):
            co.x *= 1.025
            co.y *= 1.02
            if co.z > 1.70:
                co.z += 0.004
            return co
        smooth_deform_mesh(hair, reshape_hair)

    tint_material_base(bpy.data.materials.get("Wolf3D_Hair"), (0.04, 0.035, 0.032), 0.78, 0.72)
    tint_material_base(bpy.data.materials.get("Wolf3D_Outfit_Top"), (0.82, 0.86, 0.90), 0.72, 0.80)
    tint_material_base(bpy.data.materials.get("Wolf3D_Outfit_Bottom"), (0.14, 0.16, 0.19), 0.72, 0.84)
    tint_material_base(bpy.data.materials.get("Wolf3D_Outfit_Footwear"), (0.12, 0.11, 0.11), 0.75, 0.65)

    out = "client/public/models/characters/asian-commuter-street.glb"
    export_street_glb(out, keep_anims=False)
    print(f"[npc-variants] built {out}")


def build_senior_uncle():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath("client/public/models/characters/hero_exec.glb"))

    # Keep glasses as subtle silver-framed reading glasses
    tint_material_base(bpy.data.materials.get("Wolf3D_Glasses"), (0.42, 0.44, 0.48), 0.65, 0.25)

    # Mature facial structure (slightly fuller lower cheeks & jaw)
    head = bpy.data.objects.get("Wolf3D_Head")
    if head:
        def reshape_uncle_head(co):
            if 1.46 < co.z < 1.61:
                w = math.sin(((co.z - 1.46) / 0.15) * math.pi)
                co.x *= 1.0 + 0.085 * w
                if co.y < 0:
                    co.y -= 0.008 * w
            return co
        smooth_deform_mesh(head, reshape_uncle_head)

    # Keep full silver-grey hair cleanly outside the skull (zero bald clipping!)
    hair = bpy.data.objects.get("Wolf3D_Hair")
    if hair:
        def reshape_uncle_hair(co):
            co.x *= 1.02
            co.y *= 1.015
            if co.z > 1.70:
                co.z += 0.003
            return co
        smooth_deform_mesh(hair, reshape_uncle_hair)

    # Mature broader waist / gentle dad-bod torso (smooth cosine falloff, zero clipping)
    for name in ("Wolf3D_Outfit_Top", "Wolf3D_Outfit_Bottom", "Wolf3D_Body"):
        obj = bpy.data.objects.get(name)
        if not obj:
            continue
        def mature_torso(co):
            if 0.92 < co.z < 1.38:
                w = math.sin(((co.z - 0.92) / 0.46) * math.pi)
                co.x *= 1.0 + 0.09 * w
                if co.y < 0:
                    co.y -= 0.032 * w  # gentle belly curve forward (-Y)
                else:
                    co.y *= 1.0 + 0.04 * w
            return co
        smooth_deform_mesh(obj, mature_torso)

    tint_material_base(bpy.data.materials.get("Wolf3D_Hair"), (0.56, 0.57, 0.59), 0.82, 0.78)
    tint_material_base(bpy.data.materials.get("Wolf3D_Outfit_Top"), (0.76, 0.74, 0.66), 0.74, 0.85)
    tint_material_base(bpy.data.materials.get("Wolf3D_Outfit_Bottom"), (0.34, 0.30, 0.25), 0.74, 0.86)
    tint_material_base(bpy.data.materials.get("Wolf3D_Outfit_Footwear"), (0.20, 0.14, 0.10), 0.78, 0.60)

    out = "client/public/models/characters/senior-uncle-street.glb"
    export_street_glb(out, keep_anims=False)
    print(f"[npc-variants] built {out}")


def build_senior_auntie():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath("client/public/models/characters/athletic-woman-street.glb"))

    # Soft, mature proportions on the street female rig while preserving its 3 embedded clips
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        def mature_auntie(co):
            # In Blender Z-up, waist/hips sit around z ~ 0.85..1.32
            if 0.82 < co.z < 1.32:
                w = math.sin(((co.z - 0.82) / 0.50) * math.pi)
                co.x *= 1.0 + 0.085 * w
                co.y *= 1.0 + 0.095 * w
            return co
        smooth_deform_mesh(obj, mature_auntie)

    tint_material_base(bpy.data.materials.get("Hair"), (0.34, 0.32, 0.31), 0.78, 0.76)
    tint_material_base(bpy.data.materials.get("Outfit"), (0.44, 0.22, 0.28), 0.68, 0.84)
    tint_material_base(bpy.data.materials.get("Shoes"), (0.18, 0.16, 0.16), 0.72, 0.68)

    out = "client/public/models/characters/senior-auntie-street.glb"
    export_street_glb(out, keep_anims=True)
    print(f"[npc-variants] built {out}")


build_asian_commuter()
build_senior_uncle()
build_senior_auntie()
print("[npc-variants] all 3 built")
