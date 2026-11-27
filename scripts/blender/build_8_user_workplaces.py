"""
Blender Generator for the User's 8 Personal Workplaces across Shenzhen & Huizhou:
  1. TCL 惠州园区 (hz)
  2. 金蝶软件园 (sz)
  3. 百度国际大厦 (sz — upgraded 1:1 with real 3D 百度/Baidu rooftop letters!)
  4. 皇庭中心 (sz)
  5. 天珑大厦 (sz)
  6. 南山智园崇文园 (sz)
  7. 本元大厦 (sz)
  8. 万科滨海置地大厦 (sz)

All 8 use Skyworth-grade crisp 1px-mullion curtain wall PBR + real 3D extruded
glowing white rooftop signage (/System/Library/Fonts/STHeiti Medium.ttc) + Draco compression.
"""

import bpy
import math
import os

OUT_DIR = "/Users/alexmbp/PycharmProjects/shenhui-life-sim/client/public/models/world/landmarks/pack100"
FONT_PATH = "/System/Library/Fonts/STHeiti Medium.ttc"
os.makedirs(OUT_DIR, exist_ok=True)

M = {}


def init_materials():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    def make_curtain_tex(name, tint, mullion=(0.24, 0.30, 0.36), spandrel=(0.15, 0.24, 0.33), size=256):
        img = bpy.data.images.new(name, width=size, height=size, alpha=False)
        px = [0.0] * (size * size * 4)
        for y in range(size):
            cy = (y % 24) / 24.0
            for x in range(size):
                idx = (y * size + x) * 4
                if x % 16 == 0 or y % 24 == 0:
                    r, g, b = mullion
                elif cy < 0.16:
                    r, g, b = spandrel
                else:
                    seed = (((y // 24) * 31 + (x // 16) * 19) % 11) / 11.0
                    is_vent = ((y // 24) * 7 + (x // 16) * 13) % 29 == 0 and cy > 0.45
                    if is_vent:
                        r, g, b = 0.08, 0.11, 0.15
                    else:
                        grad = 0.08 * (1.0 - cy)
                        r = tint[0] + seed * 0.045 + grad * 0.6
                        g = tint[1] + seed * 0.055 + grad * 0.9
                        b = tint[2] + seed * 0.065 + grad * 1.1
                px[idx], px[idx + 1], px[idx + 2], px[idx + 3] = min(1.0, r), min(1.0, g), min(1.0, b), 1.0
        img.pixels.foreach_set(px)
        img.pack()
        return img

    def make_mat(name, color, metallic=0.0, roughness=0.35, tex=None, uv_scale=(3.0, 6.0), emission=None, em_str=0.0):
        mat = bpy.data.materials.new(name=name)
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
        if tex:
            tn = nt.nodes.new("ShaderNodeTexImage")
            tn.image = tex
            tn.extension = "REPEAT"
            coord = nt.nodes.new("ShaderNodeTexCoord")
            mp = nt.nodes.new("ShaderNodeMapping")
            mp.inputs["Scale"].default_value = (uv_scale[0], uv_scale[1], 1.0)
            nt.links.new(coord.outputs["UV"], mp.inputs["Vector"])
            nt.links.new(mp.outputs["Vector"], tn.inputs["Vector"])
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = 1.0
            mix.inputs["B"].default_value = (*color, 1.0)
            nt.links.new(tn.outputs["Color"], mix.inputs["A"])
            nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
        if emission and em_str > 0:
            bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
            bsdf.inputs["Emission Strength"].default_value = em_str
        return mat

    t_blue = make_curtain_tex("WP_BlueTex", (0.21, 0.36, 0.50))
    t_em = make_curtain_tex("WP_EmTex", (0.20, 0.39, 0.43))

    M.clear()
    M.update({
        "glass_blue": make_mat("WP_GlassBlue", (0.76, 0.86, 0.95), 0.72, 0.10, t_blue, (3.2, 6.5)),
        "glass_em": make_mat("WP_GlassEm", (0.76, 0.89, 0.89), 0.68, 0.12, t_em, (3.2, 6.0)),
        "silver": make_mat("WP_Silver", (0.82, 0.85, 0.89), 0.76, 0.22),
        "champagne": make_mat("WP_Champagne", (0.86, 0.79, 0.66), 0.68, 0.26),
        "dark": make_mat("WP_DarkFrame", (0.22, 0.26, 0.32), 0.62, 0.32),
        "white": make_mat("WP_WhitePanel", (0.94, 0.95, 0.97), 0.20, 0.30),
        "stone": make_mat("WP_WarmStone", (0.88, 0.82, 0.73), 0.08, 0.52),
        "logo_white": make_mat("WP_LogoWhite", (0.99, 0.99, 1.0), 0.05, 0.18, emission=(1.0, 1.0, 1.0), em_str=2.2),
        "logo_red": make_mat("WP_LogoRed", (0.96, 0.16, 0.16), 0.10, 0.22, emission=(1.0, 0.22, 0.22), em_str=1.8),
    })


def clear_objs():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for me in list(bpy.data.meshes):
        if me.users == 0:
            bpy.data.meshes.remove(me)


def box(sz, loc, mk, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = sz
    bpy.ops.object.transform_apply(scale=True)
    o.data.materials.append(M[mk])
    return o


def add_roof_text(body, size, loc, mk="logo_white"):
    bpy.ops.object.text_add(location=loc, rotation=(math.pi / 2, 0, 0))
    txt = bpy.context.active_object
    txt.data.body = body
    txt.data.size = size
    txt.data.extrude = 0.05
    txt.data.align_x = "CENTER"
    txt.data.align_y = "BOTTOM"
    txt.data.resolution_u = 3
    if os.path.exists(FONT_PATH):
        txt.data.font = bpy.data.fonts.load(FONT_PATH)
    bpy.ops.object.select_all(action="DESELECT")
    txt.select_set(True)
    bpy.context.view_layer.objects.active = txt
    bpy.ops.object.convert(target="MESH")
    mo = bpy.context.active_object
    mo.data.materials.append(M[mk])
    return mo


def export_glb(slug):
    objs = list(bpy.data.objects)
    bpy.ops.object.select_all(action="SELECT")
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    path = os.path.join(OUT_DIR, f"{slug}.glb")
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_materials="EXPORT",
        export_texcoords=True,
        export_normals=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    sz = os.path.getsize(path)
    clear_objs()
    print(f"Exported {slug}.glb: {sz / 1024:.1f} KB")
    return sz


# 1. TCL 惠州园区
def build_tcl_huizhou():
    box((12.4, 6.2, 0.3), (0, 0, 0.15), "dark")
    # Main R&D headquarters glass tower
    box((4.4, 2.8, 7.6), (-2.8, 0.2, 0.3 + 3.8), "glass_blue")
    box((4.5, 2.9, 0.18), (-2.8, 0.2, 7.98), "white")
    # Modern cleanroom & tech innovation wing
    box((6.2, 4.4, 3.6), (2.4, 0.0, 0.3 + 1.8), "white")
    box((5.8, 4.5, 1.4), (2.4, 0.0, 2.2), "glass_blue")
    box((2.4, 1.8, 1.0), (0.0, 0.1, 3.2), "glass_em")
    add_roof_text("TCL", 1.05, (-2.8, -1.22, 8.10), "logo_red")
    add_roof_text("TCL 惠州园区", 0.56, (2.4, -2.24, 3.95), "logo_white")
    export_glb("wp-hz-tcl-campus")


# 2. 金蝶软件园
def build_kingdee():
    box((10.6, 5.8, 0.3), (0, 0, 0.15), "dark")
    box((4.6, 2.6, 8.8), (-2.2, 0.2, 0.3 + 4.4), "glass_blue")
    box((4.68, 2.68, 0.18), (-2.2, 0.2, 9.18), "silver")
    # East wing + sky-lobby bridge
    box((3.8, 2.8, 5.4), (2.6, 0.0, 0.3 + 2.7), "glass_em")
    box((3.88, 2.88, 0.16), (2.6, 0.0, 5.78), "silver")
    box((2.4, 1.6, 1.4), (0.3, 0.1, 4.2), "glass_blue")
    add_roof_text("金蝶", 0.86, (-2.2, -1.12, 9.28), "logo_white")
    add_roof_text("Kingdee", 0.54, (2.6, -1.42, 5.88), "logo_white")
    export_glb("wp-sz-kingdee")


# 3. 百度国际大厦 (Upgraded 1:1 twin towers + sky-bridges + 3D 百度/Baidu letters)
def build_baidu():
    box((10.8, 5.4, 0.3), (0, 0, 0.15), "dark")
    # West Tower (taller) & East Tower
    box((3.4, 2.4, 12.2), (-2.6, 0.0, 0.3 + 6.1), "glass_blue")
    box((3.48, 2.48, 0.18), (-2.6, 0.0, 12.58), "silver")
    box((3.4, 2.4, 10.6), (2.6, 0.1, 0.3 + 5.3), "glass_blue")
    box((3.48, 2.48, 0.18), (2.6, 0.1, 10.98), "silver")
    # Iconic connecting sky-bridges
    box((2.4, 1.5, 1.2), (0.0, 0.05, 4.2), "glass_em")
    box((2.4, 1.5, 1.2), (0.0, 0.05, 8.2), "glass_em")
    add_roof_text("百度", 0.82, (-2.6, -1.22, 12.68), "logo_white")
    add_roof_text("Baidu", 0.64, (2.6, -1.12, 11.08), "logo_white")
    export_glb("sz-baidu")


# 4. 皇庭中心 (249m Futian CBD skyscraper)
def build_huangting():
    box((6.8, 5.4, 1.2), (0, 0, 0.6), "stone")
    box((4.2, 3.0, 14.4), (0, 0, 1.2 + 7.2), "glass_blue")
    # Vertical architectural silver fins
    for x in (-2.12, -1.05, 0.0, 1.05, 2.12):
        box((0.14, 3.16, 14.6), (x, 0, 1.2 + 7.3), "silver")
    box((4.3, 3.1, 0.24), (0, 0, 15.72), "silver")
    add_roof_text("皇庭中心", 0.62, (0, -1.56, 15.86), "logo_white")
    export_glb("wp-sz-huangting")


# 5. 天珑大厦 (Liuxiandong modern stepped headquarters)
def build_tinno():
    box((8.2, 5.4, 1.0), (0, 0, 0.5), "dark")
    box((4.6, 3.0, 9.6), (-0.8, 0.0, 1.0 + 4.8), "glass_blue")
    box((3.4, 2.6, 12.2), (1.0, 0.1, 1.0 + 6.1), "glass_em")
    box((4.7, 3.1, 0.18), (-0.8, 0.0, 10.68), "silver")
    box((3.5, 2.7, 0.20), (1.0, 0.1, 13.30), "silver")
    add_roof_text("天珑大厦", 0.62, (1.0, -1.26, 13.42), "logo_white")
    export_glb("wp-sz-tinno")


# 6. 南山智园崇文园 (Xili twin glass & champagne-aluminum tech park towers)
def build_chongwen():
    box((11.6, 5.8, 1.1), (0, 0, 0.55), "stone")
    box((3.6, 2.6, 10.8), (-3.0, 0.0, 1.1 + 5.4), "glass_blue")
    box((3.6, 2.6, 10.2), (3.0, 0.0, 1.1 + 5.1), "glass_blue")
    # Champagne vertical accent frames
    for bx in (-3.0, 3.0):
        box((0.20, 2.74, 10.8), (bx - 1.82, 0, 1.1 + 5.4), "champagne")
        box((0.20, 2.74, 10.8), (bx + 1.82, 0, 1.1 + 5.4), "champagne")
    box((3.7, 2.7, 0.20), (-3.0, 0, 12.0), "champagne")
    box((3.7, 2.7, 0.20), (3.0, 0, 11.4), "champagne")
    add_roof_text("南山智园", 0.58, (-3.0, -1.32, 12.12), "logo_white")
    add_roof_text("崇文园", 0.62, (3.0, -1.32, 11.52), "logo_white")
    export_glb("wp-sz-chongwen")


# 7. 本元大厦 (Futian Chegongmiao crisp office tower)
def build_benyuan():
    box((6.4, 5.0, 1.0), (0, 0, 0.5), "stone")
    box((4.0, 2.8, 9.8), (0, 0, 1.0 + 4.9), "glass_blue")
    box((0.55, 2.9, 9.8), (-2.05, 0, 1.0 + 4.9), "stone")
    box((0.55, 2.9, 9.8), (2.05, 0, 1.0 + 4.9), "stone")
    box((4.7, 2.95, 0.22), (0, 0, 10.92), "silver")
    add_roof_text("本元大厦", 0.64, (0, -1.46, 11.05), "logo_white")
    export_glb("wp-sz-benyuan")


# 8. 万科滨海置地大厦 (Futian Binhe Blvd Vanke coastal skyscraper)
def build_vanke_binhai():
    box((7.4, 5.4, 1.2), (0, 0, 0.6), "dark")
    box((4.4, 3.0, 12.8), (0, 0, 1.2 + 6.4), "glass_blue")
    # Signature Vanke champagne-gold corner & crown frame
    for sx in (-2.22, 2.22):
        box((0.22, 3.14, 13.0), (sx, 0, 1.2 + 6.5), "champagne")
    box((4.66, 3.16, 0.28), (0, 0, 14.14), "champagne")
    add_roof_text("万科滨海置地大厦", 0.44, (0, -1.56, 14.30), "logo_white")
    export_glb("wp-sz-vanke-binhai")


def main():
    init_materials()
    build_tcl_huizhou()
    build_kingdee()
    build_baidu()
    build_huangting()
    build_tinno()
    build_chongwen()
    build_benyuan()
    build_vanke_binhai()
    print("ALL 8 USER WORKPLACE 1:1 BUILDINGS EXPORTED!")


if __name__ == "__main__":
    main()
