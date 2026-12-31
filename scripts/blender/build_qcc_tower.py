"""Build 188m 40-story 宏发QCC前城中心 (QCC Qiancheng Center) at exact OSM coordinates (-8711.9, -2640.5)
in Shenzhen Bao'an (Bao'an Blvd × Haicheng Rd, right next to 宝安大仟里购物中心).
"""
import os
import sys
import bpy
import bmesh

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
sys.path.insert(0, os.path.join(REPO_ROOT, "scripts/blender"))

from build_baoan_daqianli_and_caifugang import (
    OUT_DIR,
    FONT_PATH,
    build_shared_materials,
    add_uv_box,
    add_uv_quad,
    add_botanical_banyan_tree,
    add_3d_sign,
    finalize_and_export,
)


def build_qcc_tower():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = build_shared_materials("office")
    font_obj = bpy.data.fonts.load(FONT_PATH) if os.path.exists(FONT_PATH) else None
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    # 1. Granite podium plaza (64m x 60m) + 18m tall triple-height luxury office lobby podium
    add_uv_box(bm, uv, -32, 32, -30, 30, 0.0, 0.22, 3, uv_scale=0.18)
    add_uv_box(bm, uv, -26, 26, -24, 24, 0.22, 18.0, 0, uv_scale=0.10)
    add_uv_box(bm, uv, -25.4, 25.4, -24.3, 24.3, 0.6, 17.4, 2, uv_scale=0.075)
    add_uv_box(bm, uv, -26.8, 26.8, -24.8, 24.8, 17.5, 18.5, 1, uv_scale=0.16)
    # 1F flagship retail/lobby frontage
    add_uv_quad(bm, uv, (-22.0, -24.38, 0.35), (22.0, -24.38, 0.35), (22.0, -24.38, 5.2), (-22.0, -24.38, 5.2), 4)
    # Drop-off architectural canopy
    add_uv_box(bm, uv, -12, 12, -29.5, -24.2, 5.4, 6.1, 1, uv_scale=0.2)

    # 2. Main 188m 40-story Super Grade-A Office Tower (sleek rectangular chamfered shaft with champagne-gold corner piers)
    add_uv_box(bm, uv, -19, 19, -18, 18, 18.0, 180.0, 2, uv_scale=0.065)
    for cx in (-19.2, 19.2):
        for cy in (-18.2, 18.2):
            add_uv_box(bm, uv, cx - 1.1, cx + 1.1, cy - 1.1, cy + 1.1, 18.0, 185.0, 1, uv_scale=0.18)
    # Horizontal refuge / mechanical sky-lobby bands every 28m
    for bz in (46.0, 76.0, 106.0, 136.0, 166.0):
        add_uv_box(bm, uv, -19.8, 19.8, -18.8, 18.8, bz, bz + 2.2, 1, uv_scale=0.18)
        add_uv_box(bm, uv, -19.5, 19.5, -18.5, 18.5, bz - 0.3, bz, 8, uv_scale=0.22)
    # Illuminated 188m Penthouse Crown Frame
    add_uv_box(bm, uv, -16.5, 16.5, -15.5, 15.5, 180.0, 187.2, 2, uv_scale=0.08)
    add_uv_box(bm, uv, -17.2, 17.2, -16.2, 16.2, 187.2, 188.0, 1, uv_scale=0.18)

    # 3. Botanical Banyan Trees around podium perimeter
    for tx, ty in ((-28, -26), (28, -26), (-28, 26), (28, 26)):
        add_botanical_banyan_tree(bm, uv, tx, ty, 0.22, height=6.4, radius=2.5)

    # 4. Outward 3D Chinese Signage
    add_3d_sign(bm, uv, "前城中心 QCC", 0.0, -18.8, 181.5, 0.0, -1.0, 3.4, font_obj)
    add_3d_sign(bm, uv, "前城中心 QCC", 0.0, 18.8, 181.5, 0.0, 1.0, 3.4, font_obj)
    add_3d_sign(bm, uv, "宏发 QCC 前城中心", 0.0, -29.65, 5.5, 0.0, -1.0, 1.25, font_obj)

    finalize_and_export("sz-qcc-tower", bm, mats)


if __name__ == "__main__":
    build_qcc_tower()
