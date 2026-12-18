"""Rebuild the 5 active GBA street-level storefront & entrance portal GLBs in client/public/models/world/streetscape/.

Exact runtime contract (client/src/world2/render/buildings.ts -> loadStorefrontGeometry):
  - Single joined mesh per GLB
  - Must have vertex color attribute ('Color'), normals, and UVs
  - Local axes (Blender Z-up -> glTF Y-up):
      X in [-1.62, 1.62] (width ~3.0-3.28 m)
      Y in [-1.10, 0.10] (protrudes outward toward -Y in Blender = +Z in Three.js)
      Z in [0.00, 3.55]  (ground-floor portal height ~3.2-3.57 m)
"""

from math import cos, pi, sin
from pathlib import Path

import bmesh
import bpy

OUT = Path(__file__).resolve().parents[2] / 'client/public/models/world/streetscape'


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def add_colored_box(parts, center, size, rgb_srgb, bevel=0.012):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=center)
    o = bpy.context.object
    o.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        m = o.modifiers.new('Bevel', 'BEVEL')
        m.width = bevel
        m.segments = 1
        bpy.ops.object.convert(target='MESH')
    parts.append((o, rgb_srgb))
    return o


def add_colored_cyl(parts, center, radius, depth, rgb_srgb, verts=14, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=center, rotation=rot)
    o = bpy.context.object
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    parts.append((o, rgb_srgb))
    return o


def paint_and_export(filename, parts):
    """Paint linear vertex colors + box UVs onto every part, join into ONE single mesh, and export Draco GLB."""
    mat = bpy.data.materials.new('StorefrontVertexColor')
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = 0.65
    bsdf.inputs['Metallic'].default_value = 0.08
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Color'
    nt.links.new(vc.outputs['Color'], bsdf.inputs['Base Color'])

    for o, rgb in parts:
        mesh = o.data
        bm = bmesh.new()
        bm.from_mesh(mesh)
        uv_layer = bm.loops.layers.uv.verify()
        col_layer = bm.loops.layers.color.get('Color') or bm.loops.layers.color.new('Color')
        lin = (srgb_to_linear(rgb[0]), srgb_to_linear(rgb[1]), srgb_to_linear(rgb[2]), 1.0)
        wm = o.matrix_world
        for face in bm.faces:
            n = (wm.to_3x3() @ face.normal).normalized()
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for loop in face.loops:
                p = wm @ loop.vert.co
                if az >= ax and az >= ay:
                    u, v = p.x * 0.5, p.y * 0.5
                elif ax >= ay:
                    u, v = p.y * 0.5, p.z * 0.5
                else:
                    u, v = p.x * 0.5, p.z * 0.5
                loop[uv_layer].uv = (u, v)
                loop[col_layer] = lin
        bm.to_mesh(mesh)
        bm.free()
        o.data.materials.clear()
        o.data.materials.append(mat)

    bpy.ops.object.select_all(action='DESELECT')
    for o, _ in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0][0]
    bpy.ops.object.join()
    joined = bpy.context.object
    joined.name = filename.replace('.glb', '')

    out_path = OUT / filename
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format='GLB',
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(f"BUILT streetscape/{filename}: {out_path.stat().st_size // 1024} KB (verts={len(joined.data.vertices)})")


# ── 1. Lingnan Qilou Arcade Portal (gba-qilou.glb) ──────────────────────────
def build_gba_qilou():
    reset_scene()
    parts = []
    ochre = (0.83, 0.74, 0.56)
    cream = (0.91, 0.88, 0.80)
    granite = (0.56, 0.55, 0.52)
    green = (0.14, 0.36, 0.24)
    glass_warm = (0.88, 0.78, 0.54)
    brass = (0.76, 0.60, 0.28)

    # Recessed rear wall & warm-lit shop double doors
    add_colored_box(parts, (0, 0.02, 1.70), (3.16, 0.14, 3.40), ochre, 0.01)
    add_colored_box(parts, (0, -0.04, 1.15), (1.80, 0.08, 2.25), glass_warm, 0.008)
    add_colored_box(parts, (0, -0.07, 1.15), (0.06, 0.06, 2.25), green, 0.004)
    for sx in (-0.12, 0.12):
        add_colored_box(parts, (sx, -0.10, 1.05), (0.04, 0.05, 0.36), brass, 0.004)
    # Manchurian-green louvered transom above doorway
    add_colored_box(parts, (0, -0.06, 2.58), (1.84, 0.10, 0.52), green, 0.006)
    # Twin protruding Lingnan Qilou arcade columns (protruding to Y = -0.88)
    for sx in (-1.34, 1.34):
        add_colored_box(parts, (sx, -0.72, 0.32), (0.52, 0.44, 0.64), granite, 0.015)
        add_colored_box(parts, (sx, -0.72, 1.68), (0.42, 0.36, 2.12), cream, 0.015)
        add_colored_box(parts, (sx, -0.72, 2.82), (0.52, 0.44, 0.20), cream, 0.012)
        # Side arcade depth piers tying back to wall
        add_colored_box(parts, (sx, -0.32, 1.70), (0.36, 0.58, 3.40), ochre, 0.012)
    # Moulded Lingnan arch beam & decorative cornice crown (Z = 2.9..3.42)
    add_colored_box(parts, (0, -0.72, 3.12), (3.20, 0.42, 0.44), ochre, 0.015)
    add_colored_box(parts, (0, -0.76, 3.36), (3.24, 0.48, 0.12), cream, 0.012)
    add_colored_box(parts, (0, -0.88, 3.06), (0.28, 0.12, 0.34), cream, 0.01)  # Keystone
    paint_and_export('gba-qilou.glb', parts)


# ── 2. Hong Kong Street Shopfront (gba-hk-shop.glb) ─────────────────────────
def build_gba_hk_shop():
    reset_scene()
    parts = []
    hk_green = (0.08, 0.34, 0.22)
    cream = (0.88, 0.85, 0.78)
    steel = (0.74, 0.78, 0.82)
    glass_warm = (0.92, 0.82, 0.56)
    sign_glow = (0.98, 0.94, 0.76)

    # Ceramic mosaic side piers & back frame
    add_colored_box(parts, (0, 0.02, 1.75), (2.90, 0.14, 3.50), cream, 0.01)
    for sx in (-1.30, 1.30):
        add_colored_box(parts, (sx, -0.10, 1.35), (0.30, 0.24, 2.70), hk_green, 0.01)
    # Brushed steel shopfront frame & warm backlit window + entry door
    add_colored_box(parts, (0, -0.08, 1.25), (2.28, 0.08, 2.45), glass_warm, 0.008)
    for mx in (-1.12, -0.35, 0.35, 1.12):
        add_colored_box(parts, (mx, -0.12, 1.25), (0.06, 0.08, 2.48), steel, 0.005)
    add_colored_box(parts, (0, -0.12, 2.46), (2.34, 0.09, 0.08), steel, 0.005)
    # Classic HK illuminated fascia signboard & cantilevered metal rain canopy
    add_colored_box(parts, (0, -0.22, 3.04), (2.92, 0.36, 0.76), hk_green, 0.015)
    add_colored_box(parts, (0, -0.41, 3.04), (2.56, 0.06, 0.52), sign_glow, 0.008)
    add_colored_box(parts, (0, -0.26, 2.60), (2.92, 0.42, 0.10), steel, 0.008)
    paint_and_export('gba-hk-shop.glb', parts)


# ── 3. Modern GBA Residential Lobby Canopy (gba-residential.glb) ────────────
def build_gba_residential():
    reset_scene()
    parts = []
    granite = (0.44, 0.46, 0.49)
    limestone = (0.78, 0.76, 0.72)
    alum = (0.24, 0.27, 0.30)
    glass_cool = (0.38, 0.54, 0.66)
    downlight = (1.0, 0.92, 0.72)
    foliage = (0.20, 0.44, 0.22)

    # Limestone lobby wall & tall glass security double doors
    add_colored_box(parts, (0, 0.02, 1.56), (2.92, 0.14, 3.12), limestone, 0.01)
    add_colored_box(parts, (0, -0.05, 1.22), (1.92, 0.08, 2.40), glass_cool, 0.008)
    for mx in (-0.96, 0.0, 0.96):
        add_colored_box(parts, (mx, -0.08, 1.22), (0.06, 0.08, 2.42), alum, 0.005)
    # Sculpted cantilevered granite & dark-aluminum entrance canopy (protruding to Y = -1.06)
    add_colored_box(parts, (0, -0.54, 2.86), (2.96, 1.06, 0.30), granite, 0.015)
    add_colored_box(parts, (0, -0.54, 3.04), (2.92, 1.02, 0.08), alum, 0.008)
    # Warm soffit downlights under the canopy
    for lx in (-0.85, 0.0, 0.85):
        add_colored_box(parts, (lx, -0.62, 2.70), (0.20, 0.20, 0.03), downlight, 0.004)
    # Twin granite planters with boxwood hedges flanking the lobby doors
    for sx in (-1.22, 1.22):
        add_colored_box(parts, (sx, -0.34, 0.30), (0.46, 0.44, 0.60), granite, 0.012)
        add_colored_box(parts, (sx, -0.34, 0.74), (0.38, 0.36, 0.34), foliage, 0.02)
    paint_and_export('gba-residential.glb', parts)


# ── 4. Civic / Institutional Granite Portico (gba-civic.glb) ────────────────
def build_gba_civic():
    reset_scene()
    parts = []
    granite = (0.76, 0.75, 0.72)
    dark_stone = (0.48, 0.49, 0.52)
    bronze = (0.34, 0.28, 0.18)
    glass_cool = (0.28, 0.42, 0.54)

    # Stepped civic entrance landing & rear stone surround
    add_colored_box(parts, (0, -0.45, 0.09), (3.26, 1.04, 0.18), dark_stone, 0.01)
    add_colored_box(parts, (0, 0.02, 1.72), (3.18, 0.14, 3.44), granite, 0.012)
    # Bronze-framed tall civic glass double doors
    add_colored_box(parts, (0, -0.05, 1.44), (1.96, 0.08, 2.52), glass_cool, 0.008)
    for mx in (-0.98, 0.0, 0.98):
        add_colored_box(parts, (mx, -0.08, 1.44), (0.07, 0.08, 2.54), bronze, 0.005)
    # Twin classical granite portico columns + beveled entablature pediment
    for sx in (-1.30, 1.30):
        add_colored_box(parts, (sx, -0.78, 0.34), (0.46, 0.46, 0.34), dark_stone, 0.01)
        add_colored_cyl(parts, (sx, -0.78, 1.66), 0.18, 2.32, granite, 16)
        add_colored_box(parts, (sx, -0.78, 2.88), (0.46, 0.46, 0.18), granite, 0.01)
    add_colored_box(parts, (0, -0.52, 3.22), (3.28, 0.98, 0.48), granite, 0.015)
    add_colored_box(parts, (0, -0.54, 3.46), (3.32, 1.02, 0.10), dark_stone, 0.01)
    paint_and_export('gba-civic.glb', parts)


# ── 5. 24h GBA Convenience Storefront (gba-convenience.glb) ─────────────────
def build_gba_convenience():
    reset_scene()
    parts = []
    white = (0.94, 0.94, 0.92)
    green = (0.06, 0.56, 0.28)
    orange = (0.94, 0.44, 0.12)
    steel = (0.76, 0.80, 0.84)
    bright_glass = (0.92, 0.95, 0.98)

    # Bright white interior/glass storefront box
    add_colored_box(parts, (0, 0.02, 1.68), (2.94, 0.14, 3.36), white, 0.01)
    add_colored_box(parts, (0, -0.06, 1.24), (2.64, 0.08, 2.42), bright_glass, 0.008)
    for mx in (-1.32, -0.44, 0.44, 1.32):
        add_colored_box(parts, (mx, -0.10, 1.24), (0.06, 0.08, 2.44), steel, 0.004)
    # Iconic 3-stripe illuminated convenience-store fascia (Green / White / Orange)
    add_colored_box(parts, (0, -0.24, 2.98), (2.96, 0.40, 0.72), white, 0.012)
    add_colored_box(parts, (0, -0.45, 3.20), (2.94, 0.05, 0.18), green, 0.005)
    add_colored_box(parts, (0, -0.45, 2.98), (2.94, 0.05, 0.18), white, 0.005)
    add_colored_box(parts, (0, -0.45, 2.76), (2.94, 0.05, 0.18), orange, 0.005)
    add_colored_box(parts, (0, -0.26, 2.54), (2.96, 0.44, 0.08), steel, 0.006)
    paint_and_export('gba-convenience.glb', parts)


if __name__ == '__main__':
    build_gba_qilou()
    build_gba_hk_shop()
    build_gba_residential()
    build_gba_civic()
    build_gba_convenience()
