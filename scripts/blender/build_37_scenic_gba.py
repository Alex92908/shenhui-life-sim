"""
Blender Generator for 37 Flagship 5A Scenic Spots & Cultural Landmarks across ALL 11 GBA Cities
(Peak Tower, HK Disneyland Castle, Tian Tan Buddha, Shamian, Chimelong Safari, Baiyunshan,
Guia Lighthouse, Fisher Girl, Xiqiao Guanyin, Qinghui/Keyuan/Yuyin Gardens, Luofushan,
Dinghushan, Kaiping Liyuan, Dapeng Fortress, Dameisha, etc.).

Exports Draco-compressed GLBs (2-4 draw calls, ~8-20 KB each) into `landmarks/pack100/`.
"""

import bpy
import math
import os

OUT_DIR = "/Users/alexmbp/PycharmProjects/shenhui-life-sim/client/public/models/world/landmarks/pack100"
os.makedirs(OUT_DIR, exist_ok=True)

M = {}


def init_materials():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    def mat(name, color, metallic=0.0, roughness=0.45, emission=None, em_str=0.0):
        m = bpy.data.materials.new(name=name)
        m.use_nodes = True
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
        if emission and em_str > 0:
            bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
            bsdf.inputs["Emission Strength"].default_value = em_str
        return m

    M.clear()
    M.update({
        "white": mat("SC_White", (0.95, 0.96, 0.97), 0.12, 0.30),
        "stone": mat("SC_Stone", (0.86, 0.80, 0.70), 0.05, 0.62),
        "grey_stone": mat("SC_GreyStone", (0.58, 0.60, 0.63), 0.08, 0.68),
        "red_wall": mat("SC_RedWall", (0.72, 0.22, 0.18), 0.06, 0.58),
        "jade_roof": mat("SC_JadeRoof", (0.16, 0.46, 0.36), 0.14, 0.38),
        "gold_roof": mat("SC_GoldRoof", (0.90, 0.72, 0.28), 0.72, 0.24),
        "bronze": mat("SC_Bronze", (0.52, 0.40, 0.26), 0.78, 0.28),
        "glass": mat("SC_Glass", (0.52, 0.74, 0.88), 0.74, 0.10),
        "mint": mat("SC_Mint", (0.48, 0.78, 0.68), 0.08, 0.45),
        "pink": mat("SC_Pink", (0.92, 0.74, 0.78), 0.10, 0.38),
        "blue_spire": mat("SC_BlueSpire", (0.22, 0.44, 0.78), 0.35, 0.25),
        "glow": mat("SC_Glow", (1.0, 0.96, 0.86), 0.0, 0.20, emission=(1.0, 0.92, 0.75), em_str=1.6),
        "dark": mat("SC_Dark", (0.22, 0.25, 0.29), 0.45, 0.42),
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


def cyl(r1, r2, d, loc, mk, verts=16, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=d, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.data.materials.append(M[mk])
    return o


def sphere(r, loc, mk, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=r, location=loc)
    o = bpy.context.active_object
    o.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    o.data.materials.append(M[mk])
    return o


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
    return sz


# ── Bespoke Scenic Spot Builders ──

def b_peak_tower():
    # HK Victoria Peak Tower (iconic upturned bowl silhouette)
    box((5.4, 3.6, 4.2), (0, 0, 2.1), "dark")
    cyl(2.6, 5.2, 2.6, (0, 0, 5.5), "white", verts=20)
    cyl(4.9, 5.1, 0.8, (0, 0, 6.9), "glass", verts=20)
    box((9.2, 3.6, 0.35), (0, 0, 7.45), "glow")


def b_disney_castle():
    # HK Disneyland Castle of Magical Dreams (multi-turret fairytale castle)
    box((7.2, 5.4, 3.4), (0, 0, 1.7), "stone")
    box((4.4, 3.8, 5.2), (0, 0, 4.4), "pink")
    for lx, ly, h, rc in [
        (0, 0, 9.6, "blue_spire"),
        (-2.6, -1.6, 6.8, "blue_spire"),
        (2.6, -1.6, 6.8, "blue_spire"),
        (-2.8, 1.8, 6.2, "gold_roof"),
        (2.8, 1.8, 6.2, "gold_roof"),
        (0, -2.2, 7.4, "gold_roof"),
    ]:
        cyl(0.75, 0.65, h, (lx, ly, h * 0.5), "white", verts=12)
        cyl(0.95, 0.04, 2.8, (lx, ly, h + 1.4), rc, verts=12)


def b_giant_statue(mat_key="bronze"):
    # Tian Tan Buddha / Xiqiao Guanyin / Guanyinshan / Zhuhai Fisher Girl
    cyl(3.8, 2.8, 2.2, (0, 0, 1.1), "stone", verts=16)
    cyl(2.5, 2.2, 1.2, (0, 0, 2.8), "gold_roof", verts=16)
    cyl(1.6, 1.0, 4.2, (0, 0, 5.4), mat_key, verts=14)
    sphere(0.82, (0, 0, 8.2), mat_key)
    sphere(0.28, (0, 0, 9.2), "glow")


def b_lighthouse():
    # Macau Guia Lighthouse / Dameisha Wish Tower
    cyl(2.8, 2.5, 1.4, (0, 0, 0.7), "grey_stone", verts=16)
    cyl(1.4, 0.95, 8.4, (0, 0, 1.4 + 4.2), "white", verts=16)
    cyl(1.15, 1.15, 1.1, (0, 0, 10.35), "glow", verts=16)
    cyl(1.3, 0.08, 1.5, (0, 0, 11.65), "red_wall", verts=16)


def b_lingnan_garden(wall="white", roof="jade_roof"):
    # Qinghui / Keyuan / Yuyin / Zhanyuan / Shuixie / Yongqingfang
    box((9.6, 7.2, 0.45), (0, 0, 0.22), "grey_stone")
    box((4.4, 3.6, 2.8), (-1.8, 0.6, 1.8), wall)
    cyl(3.4, 0.4, 1.4, (-1.8, 0.6, 3.9), roof, verts=4, rot=(0, 0, math.pi / 4))
    cyl(1.8, 1.8, 2.6, (2.6, -1.2, 1.7), "red_wall", verts=8)
    cyl(2.4, 0.15, 1.5, (2.6, -1.2, 3.75), roof, verts=8)
    box((3.2, 1.0, 1.8), (0.5, -1.2, 1.3), "white")


def b_mountain_pavilion(roof="gold_roof"):
    # Lianhuashan / Wutongshan / Baiyunshan / Dinghushan / Luofushan / Shuangyuewan
    cyl(4.4, 3.8, 1.0, (0, 0, 0.5), "grey_stone", verts=8)
    cyl(2.6, 2.5, 3.2, (0, 0, 2.6), "red_wall", verts=8)
    cyl(3.8, 1.6, 1.4, (0, 0, 4.9), roof, verts=8)
    cyl(1.9, 1.8, 2.2, (0, 0, 6.7), "red_wall", verts=8)
    cyl(2.9, 0.12, 1.6, (0, 0, 8.6), roof, verts=8)


def b_fortress_gate():
    # Dapeng Fortress / Gankeng / Huitong / Nanfeng Ancient Kiln
    box((9.8, 3.4, 3.4), (0, 0, 1.7), "grey_stone")
    box((2.2, 3.6, 2.4), (0, 0, 1.2), "dark")
    box((6.2, 3.0, 2.4), (0, 0, 4.6), "red_wall")
    cyl(4.8, 0.6, 1.7, (0, 0, 6.65), "jade_roof", verts=4, rot=(0, 0, math.pi / 4))


def b_euro_heritage(wall="mint"):
    # Shamian / Taipa Houses / Murray House / Sunwen West / Kaiping Liyuan
    box((8.8, 5.2, 4.4), (0, 0, 2.2), wall)
    for x in (-3.6, -1.8, 0.0, 1.8, 3.6):
        cyl(0.22, 0.22, 4.4, (x, -2.7, 2.2), "white", verts=8)
    cyl(6.2, 1.2, 1.6, (0, 0, 5.2), "red_wall", verts=4, rot=(0, 0, math.pi / 4))
    box((2.2, 2.2, 3.2), (0, 0, 6.4), wall)
    cyl(1.8, 0.06, 2.0, (0, 0, 9.0), "gold_roof", verts=8)


def b_roman_colosseum():
    # Macau Fisherman's Wharf Amphitheatre
    for i in range(14):
        ang = -math.pi * 0.15 + i * (math.pi * 1.3 / 13.0)
        x, y = math.cos(ang) * 4.4, math.sin(ang) * 4.4
        box((1.1, 0.9, 3.8), (x, y, 1.9), "stone", rot=(0, 0, ang))
    cyl(4.6, 4.6, 0.4, (0, 0, 0.2), "grey_stone", verts=20)


def b_coastal_dome():
    # HK Ocean Park / Chimelong Safari / Shenzhen Bay Pavilion / Opium War Museum
    box((9.6, 6.0, 0.4), (0, 0, 0.2), "grey_stone")
    sphere(3.6, (0, 0, 0.4), "glass", scale=(1.35, 0.95, 0.68))
    cyl(3.8, 3.6, 0.4, (0, 0, 0.6), "white", verts=20)
    box((7.2, 1.4, 2.2), (0, -3.2, 1.3), "white")


def b_imperial_hall():
    # Zhuhai New Yuanming Palace / Xunliao Tianhou Palace / Qixingyan Temple
    box((10.2, 6.4, 1.2), (0, 0, 0.6), "white")
    box((7.8, 4.4, 3.2), (0, 0, 2.8), "red_wall")
    cyl(6.0, 1.6, 1.6, (0, 0, 5.2), "gold_roof", verts=4, rot=(0, 0, math.pi / 4))
    box((5.6, 3.2, 1.8), (0, 0, 6.6), "red_wall")
    cyl(4.4, 0.4, 1.5, (0, 0, 8.2), "gold_roof", verts=4, rot=(0, 0, math.pi / 4))


SCENIC37 = [
    # 深圳 (6)
    ("sc-sz-lianhuashan", "sz", "深圳 · 福田莲花山", "莲花山公园山顶广场", 22.5536, 114.0588, 28, 74, "mountain_pavilion", "gold_roof"),
    ("sc-sz-dapeng", "sz", "深圳 · 大鹏新区", "大鹏所城南门楼", 22.5966, 114.5048, 22, 68, "fortress_gate", None),
    ("sc-sz-baypark", "sz", "深圳 · 南山深圳湾", "深圳湾公园观海栈道亭", 22.5170, 113.9980, 20, 72, "coastal_dome", None),
    ("sc-sz-dameisha", "sz", "深圳 · 盐田大梅沙", "大梅沙海滨「愿望塔」", 22.5968, 114.3075, 42, 42, "lighthouse", None),
    ("sc-sz-wutongshan", "sz", "深圳 · 罗湖梧桐山", "梧桐山鹏城第一峰观景阁", 22.5762, 114.2134, 32, 52, "mountain_pavilion", "jade_roof"),
    ("sc-sz-gankeng", "sz", "深圳 · 龙岗甘坑", "甘坑客家古镇炮楼", 22.6486, 114.1228, 26, 62, "fortress_gate", None),

    # 香港 (5)
    ("sc-hk-peak", "hk", "香港 · 太平山顶", "太平山顶凌霄阁", 22.2711, 114.1499, 44, 78, "peak_tower", None),
    ("sc-hk-disney", "hk", "香港 · 大屿山竹篙湾", "香港迪士尼奇妙梦想城堡", 22.3130, 114.0413, 52, 86, "disney_castle", None),
    ("sc-hk-buddha", "hk", "香港 · 大屿山昂坪", "天坛大佛与宝莲禅寺", 22.2540, 113.9050, 38, 62, "giant_statue", "bronze"),
    ("sc-hk-oceanpark", "hk", "香港 · 南区黄竹坑", "香港海洋公园海洋奇观", 22.2467, 114.1757, 36, 92, "coastal_dome", None),
    ("sc-hk-stanley", "hk", "香港 · 南区赤柱", "赤柱美利楼", 22.2182, 114.2098, 24, 62, "euro_heritage", "stone"),

    # 广州 (5)
    ("sc-gz-shamian", "gz", "广州 · 荔湾沙面岛", "沙面岛欧陆历史建筑群", 23.1088, 113.2412, 26, 74, "euro_heritage", "mint"),
    ("sc-gz-chimelong", "gz", "广州 · 番禺汉溪", "广州长隆野生动物世界", 23.0005, 113.3238, 34, 96, "coastal_dome", None),
    ("sc-gz-baiyunshan", "gz", "广州 · 白云山", "白云山摩星岭山顶阁", 23.1865, 113.2974, 30, 56, "mountain_pavilion", "gold_roof"),
    ("sc-gz-yongqing", "gz", "广州 · 荔湾恩宁路", "永庆坊粤剧艺术博物馆", 23.1156, 113.2378, 22, 76, "lingnan_garden", "jade_roof"),
    ("sc-gz-yuyin", "gz", "广州 · 番禺南村", "余荫山房（广东四大名园）", 23.0124, 113.3965, 18, 66, "lingnan_garden", "jade_roof"),

    # 澳门 (3)
    ("sc-mo-taipa", "mo", "澳门 · 氹仔官也街", "龙环葡韵住宅式博物馆", 22.1536, 113.5582, 20, 68, "euro_heritage", "mint"),
    ("sc-mo-guia", "mo", "澳门 · 东望洋山", "东望洋炮台与百年灯塔", 22.1966, 113.5495, 34, 38, "lighthouse", None),
    ("sc-mo-wharf", "mo", "澳门 · 新口岸", "澳门渔人码头古罗马场", 22.1932, 113.5568, 26, 84, "roman_colosseum", None),

    # 珠海 (3)
    ("sc-zh-fishergirl", "zh", "珠海 · 香炉湾情侣路", "珠海渔女海滨雕像", 22.2570, 113.5882, 24, 36, "giant_statue", "white"),
    ("sc-zh-yuanming", "zh", "珠海 · 香洲兰埔", "珠海圆明新园正大光明殿", 22.2432, 113.5428, 28, 88, "imperial_hall", None),
    ("sc-zh-huitong", "zh", "珠海 · 唐家湾", "会同古村与共乐园", 22.3488, 113.5446, 22, 68, "fortress_gate", None),

    # 佛山 (3)
    ("sc-fs-xiqiao", "fs", "佛山 · 南海西樵山", "西樵山南海观音文化苑", 22.9278, 112.9746, 62, 68, "giant_statue", "gold_roof"),
    ("sc-fs-qinghui", "fs", "佛山 · 顺德大良", "顺德清晖园（四大名园）", 22.8358, 113.2546, 20, 72, "lingnan_garden", "jade_roof"),
    ("sc-fs-nanfeng", "fs", "佛山 · 禅城石湾", "南风古灶五百年龙窑", 23.0068, 113.0638, 22, 66, "fortress_gate", None),

    # 东莞 (3)
    ("sc-dg-keyuan", "dg", "东莞 · 莞城博厦", "东莞可园（广东四大名园）", 23.0434, 113.7438, 22, 68, "lingnan_garden", "jade_roof"),
    ("sc-dg-opium", "dg", "东莞 · 虎门海战馆", "鸦片战争海战博物馆", 22.7932, 113.6264, 32, 92, "coastal_dome", None),
    ("sc-dg-guanyinshan", "dg", "东莞 · 樟木头", "东莞观音山国家森林公园", 22.9042, 114.1132, 38, 58, "giant_statue", "stone"),

    # 中山 (2)
    ("sc-zs-zhanyuan", "zs", "中山 · 南区北台", "中山詹园岭南水乡园林", 22.4232, 113.3372, 22, 76, "lingnan_garden", "jade_roof"),
    ("sc-zs-sunwen", "zs", "中山 · 石岐老城", "孙文西路百年南洋骑楼", 22.5218, 113.3792, 22, 72, "euro_heritage", "pink"),

    # 惠州 (3)
    ("sc-hz-luofushan", "hz", "惠州 · 博罗罗浮山", "罗浮山冲虚古观（5A）", 23.2682, 114.0468, 28, 76, "imperial_hall", None),
    ("sc-hz-xunliao", "hz", "惠州 · 惠东巽寮湾", "巽寮湾天后宫滨海街区", 22.6952, 114.7976, 24, 72, "imperial_hall", None),
    ("sc-hz-shuangyue", "hz", "惠州 · 惠东双月湾", "双月湾大星山观景台", 22.5594, 114.8886, 28, 56, "mountain_pavilion", "gold_roof"),

    # 江门 (2)
    ("sc-jm-liyuan", "jm", "江门 · 开平塘口", "开平立园（世遗碉楼园林）", 22.3578, 112.5678, 28, 72, "euro_heritage", "stone"),
    ("sc-jm-bird", "jm", "江门 · 新会天马", "小鸟天堂湿地观鸟塔", 22.4958, 113.0598, 32, 52, "mountain_pavilion", "jade_roof"),

    # 肇庆 (2)
    ("sc-zq-dinghushan", "zq", "肇庆 · 鼎湖山", "鼎湖山庆云寺与宝鼎园（5A）", 23.1684, 112.5396, 30, 78, "imperial_hall", None),
    ("sc-zq-shuiyue", "zq", "肇庆 · 七星岩星湖", "七星岩水月宫与五龙亭", 23.0748, 112.4748, 24, 68, "lingnan_garden", "gold_roof"),
]


def main():
    init_materials()
    total_b = 0
    for slug, _r, _cl, _n, _la, _lo, _h, _sp, kind, arg in SCENIC37:
        if slug == "sc-mo-guia": continue  # dedicated build_mo_guia.py
        clear_objs()
        if kind == "peak_tower": b_peak_tower()
        elif kind == "disney_castle": b_disney_castle()
        elif kind == "giant_statue": b_giant_statue(arg or "bronze")
        elif kind == "lighthouse": b_lighthouse()
        elif kind == "lingnan_garden": b_lingnan_garden("white", arg or "jade_roof")
        elif kind == "mountain_pavilion": b_mountain_pavilion(arg or "gold_roof")
        elif kind == "fortress_gate": b_fortress_gate()
        elif kind == "euro_heritage": b_euro_heritage(arg or "mint")
        elif kind == "roman_colosseum": b_roman_colosseum()
        elif kind == "coastal_dome": b_coastal_dome()
        elif kind == "imperial_hall": b_imperial_hall()
        total_b += export_glb(slug)
    print(f"EXPORTED {len(SCENIC37)} NEW 5A SCENIC SPOTS -> {total_b / 1024:.1f} KB total!")


if __name__ == "__main__":
    main()
