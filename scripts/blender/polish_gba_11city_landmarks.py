"""Batch-polish all 148 non-WOW Greater Bay Area (11-city) bespoke landmark GLBs
in Blender 5.3.0:
  - Angle-preserving smooth shading (smooths curved domes, shells, cylinders, towers
    while keeping 90-degree architectural corners razor-sharp via 35-deg edge split!)
  - Refined Skyworth-grade architectural PBR materials (crisp clearcoat glass,
    luminous champagne gold/bronze, sunlit limestone/marble, slate roofs)
  - Draco compression (level 6)

Run:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/polish_gba_11city_landmarks.py
"""
import math
import os
from pathlib import Path
import bpy

ROOT = Path(__file__).resolve().parents[2]
LANDMARKS_DIR = ROOT / "client/public/models/world/landmarks"
PACK100_DIR = LANDMARKS_DIR / "pack100"


def polish_material(mat):
    if not mat or not mat.use_nodes:
        return
    bsdf = None
    for node in mat.node_tree.nodes:
        if node.type == "BSDF_PRINCIPLED":
            bsdf = node
            break
    if bsdf is None:
        return

    name = (mat.name or "").lower()
    col_inp = bsdf.inputs.get("Base Color")
    r, g, b = (0.7, 0.7, 0.7)
    if col_inp is not None and not col_inp.is_linked:
        c = col_inp.default_value
        r, g, b = float(c[0]), float(c[1]), float(c[2])

    rough_inp = bsdf.inputs.get("Roughness")
    metal_inp = bsdf.inputs.get("Metallic")
    coat_inp = bsdf.inputs.get("Coat Weight")

    is_glass = any(k in name for k in ("glass", "window", "curtain", "glaze", "water", "pool"))
    is_gold = any(k in name for k in ("gold", "brass", "gilt", "copper", "bronze"))
    is_dark_roof = any(k in name for k in ("roof", "slate", "tile", "dark", "steel", "iron", "frame"))
    is_marble = any(k in name for k in ("marble", "white", "plaster", "ivory", "shell", "opera"))
    is_stone = any(k in name for k in ("stone", "sand", "brick", "granite", "concrete", "wall", "limestone"))

    if is_glass:
        if metal_inp and not metal_inp.is_linked:
            metal_inp.default_value = max(float(metal_inp.default_value), 0.34)
        if rough_inp and not rough_inp.is_linked:
            rough_inp.default_value = min(float(rough_inp.default_value), 0.11)
        if coat_inp and not coat_inp.is_linked:
            coat_inp.default_value = 0.75
        if col_inp and not col_inp.is_linked and (r + g + b) < 1.2:
            # Lift overly muddy dark glass toward crisp architectural sky-blue tint
            col_inp.default_value = (min(1.0, r * 0.85 + 0.10), min(1.0, g * 0.92 + 0.16), min(1.0, b * 1.05 + 0.24), col_inp.default_value[3])
    elif is_gold:
        if metal_inp and not metal_inp.is_linked:
            metal_inp.default_value = max(float(metal_inp.default_value), 0.84)
        if rough_inp and not rough_inp.is_linked:
            rough_inp.default_value = min(float(rough_inp.default_value), 0.22)
        if coat_inp and not coat_inp.is_linked:
            coat_inp.default_value = 0.35
    elif is_marble:
        if rough_inp and not rough_inp.is_linked:
            rough_inp.default_value = min(max(float(rough_inp.default_value), 0.20), 0.42)
        if coat_inp and not coat_inp.is_linked:
            coat_inp.default_value = 0.22
    elif is_dark_roof:
        if rough_inp and not rough_inp.is_linked:
            rough_inp.default_value = min(max(float(rough_inp.default_value), 0.28), 0.48)
        if metal_inp and not metal_inp.is_linked:
            metal_inp.default_value = max(float(metal_inp.default_value), 0.22)
    elif is_stone:
        if rough_inp and not rough_inp.is_linked:
            rough_inp.default_value = min(float(rough_inp.default_value), 0.76)
        if col_inp and not col_inp.is_linked:
            # Slightly brighten dull muddy stone/concrete without washing out
            lum = 0.3 * r + 0.59 * g + 0.11 * b
            if 0.18 < lum < 0.65:
                col_inp.default_value = (min(1.0, r * 1.08 + 0.02), min(1.0, g * 1.07 + 0.02), min(1.0, b * 1.05 + 0.015), col_inp.default_value[3])


def polish_glb(path: Path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))

    mesh_objs = [o for o in bpy.data.objects if o.type == "MESH" and o.data and len(o.data.polygons) > 0]
    if not mesh_objs:
        return False

    for obj in mesh_objs:
        mesh = obj.data
        # Smooth shade curved surfaces while keeping >35-deg architectural corners crisp!
        for poly in mesh.polygons:
            poly.use_smooth = True
        mod = obj.modifiers.new(name="ArchEdgeSplit", type="EDGE_SPLIT")
        mod.split_angle = math.radians(35.0)
        mod.use_edge_angle = True
        mod.use_edge_sharp = True

    for mat in bpy.data.materials:
        polish_material(mat)

    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    return True


def main():
    targets = sorted(LANDMARKS_DIR.glob("*.glb")) + sorted(
        p for p in PACK100_DIR.glob("*.glb") if not p.name.startswith("sz-wow-")
    )
    print(f"[polish-11city] Polishing {len(targets)} GBA 11-city landmark GLBs...")
    done = 0
    for idx, path in enumerate(targets, 1):
        try:
            if polish_glb(path):
                done += 1
            if idx % 20 == 0 or idx == len(targets):
                print(f"[polish-11city] {idx}/{len(targets)} done (latest: {path.name}, {path.stat().st_size // 1024} KB)")
        except Exception as exc:
            print(f"[polish-11city] WARN skipped {path.name}: {exc}")
    print(f"[polish-11city] COMPLETED {done}/{len(targets)} GLBs")


if __name__ == "__main__":
    main()
