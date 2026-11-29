"""Named Window of the World replicas across the eight zones — real-photo-audited
architectural silhouettes for all 74 landmarks in this module.
Helpers (`box`, `cyl`, `uv_sphere`, `math`) are injected by `build_wow_miniatures.py`.
"""

EXTRA_NOTES = {
    "sz-wow-katsura": "桂离宫书院按 1:8。",
    "sz-wow-horyuji": "法隆寺五重塔按 1:5。",
    "sz-wow-ordinary": "普通门城楼。",
    "sz-wow-emerald": "玉佛寺金塔按寺院主塔 1:8。",
    "sz-wow-sanchi": "桑奇大塔按 1:5。",
    "sz-wow-kandariya": "湿婆神庙塔按 1:4。",
    "sz-wow-bodhi": "摩诃菩提寺按 1:5。",
    "sz-wow-suntemple": "太阳神庙柱厅按 1:6。",
    "sz-wow-karla": "卡拉石窟立面按 1:4。",
    "sz-wow-bhaja": "巴贾石窟立面按 1:4。",
    "sz-wow-onepillar": "一柱寺按原建筑约 4 米。",
    "sz-wow-xieng": "香通寺按 1:5。",
    "sz-wow-swayambhu": "斯瓦扬布纳特塔身。",
    "sz-wow-keklok": "极乐寺塔按 1:3。",
    "sz-wow-kuwait": "科威特塔按 1:15。",
    "sz-wow-samarra": "萨迈拉螺旋塔按 1:5。",
    "sz-wow-ishtar": "伊什塔尔门按 1:2。",
    "sz-wow-sophia": "圣索菲亚按 1:8。",
    "sz-wow-gyeongbok": "景福宫勤政殿按 1:3。",
    "sz-wow-ruwan": "白佛塔按 1:7。",
    "sz-wow-isfahan": "伊斯法罕清真寺门廊按 1:10。",
    "sz-wow-coffeepot": "园内咖啡壶雕塑。",
    "sz-wow-village": "东南亚水乡一组。",
    "sz-wow-stepwell": "圣井台阶。",
    "sz-wow-gard": "加尔桥按 1:15，长 18 米、高 3.3 米。",
    "sz-wow-stmark": "圣马可教堂按 1:8。",
    "sz-wow-alhambra": "狮子庭院按 1:8。",
    "sz-wow-guell": "奎尔公园入口亭按 1:3。",
    "sz-wow-parliament": "国会大厦河岸一段按 1:15，钟塔另有伊丽莎白塔。",
    "sz-wow-uffington": "白马山形按 1:8，贴地。",
    "sz-wow-maze": "树篱迷津，篱高 1.2 米。",
    "sz-wow-kizhi": "木教堂按 1:4。",
    "sz-wow-aurora": "阿芙乐尔号按 1:10。",
    "sz-wow-fourfountain": "四大洲喷泉。",
    "sz-wow-steps": "西班牙大台阶按 1:8。",
    "sz-wow-trajan": "图拉真柱按 1:5。",
    "sz-wow-signoria": "市政厅塔楼按 1:8。",
    "sz-wow-mermaid": "美人鱼连礁石，雕像本身约 1.25 米。",
    "sz-wow-swan": "新天鹅堡城楼按 1:8，下面是一小段岩座。",
    "sz-wow-liongate": "迈锡尼狮子门按城门原大。",
    "sz-wow-redsquare": "红场一段。",
    "sz-wow-karnak": "卡纳克神庙塔门按 1:8。",
    "sz-wow-ivory": "蒙巴萨象牙门。",
    "sz-wow-mara": "马赛马拉观景岩。保护区不是一座房子，这里是一块 6 米高的岩岗。",
    "sz-wow-bridal": "新娘面纱瀑布，景区落差 8 米、宽 10 米。",
    "sz-wow-pentagon": "五角大楼按 1:20。",
    "sz-wow-jefferson": "杰斐逊纪念堂按 1:5。",
    "sz-wow-manhattan": "曼哈顿天际线最高 18 米，约 1:30。",
    "sz-wow-totem": "图腾柱按 1:2。",
    "sz-wow-nazca": "纳斯卡观景地画，长 18 米。原线以公里计，这里是可走进的地面图形。",
    "sz-wow-capitol": "国会大厦按 1:14。",
    "sz-wow-washington": "华盛顿纪念碑按 1:15。",
    "sz-wow-hawaii": "夏威夷火山是景区火山，高 12 米。",
    "sz-wow-brasilia": "巴西利亚议会大厦按 1:10。",
    "sz-wow-olmec": "巨石头像按最大原件约 3 米。",
    "sz-wow-pueblo": "印第安民居按 1:3。",
    "sz-wow-lacastle": "洛杉矶乐园城堡按约 23 米城楼的一半。",
    "sz-wow-warriors": "凝神武士一列。",
    "sz-wow-uluru": "乌卢鲁是景区岩体。岩高约按 1:22，数公里的底盘没有铺开。",
    "sz-wow-maori": "毛利会堂按 1:2。",
    "sz-wow-relief": "世界文化浮雕墙其中一段，长 36 米、高 6 米。",
    "sz-wow-mapfountain": "世界地图喷泉，池径 14 米。",
    "sz-wow-islamst": "伊斯兰风街一栋。",
    "sz-wow-asiast": "亚风街一栋。",
    "sz-wow-eurochurch": "欧风街教堂。",
    "sz-wow-glassarch": "国际街玻璃凯旋门。",
    "sz-wow-thinker": "雕塑园思想者，按原作约 1.8 米略高。",
    "sz-wow-david": "雕塑园大卫，佛罗伦萨原像 5.17 米，这里按 1:2。",
    "sz-wow-venus": "雕塑园维纳斯。",
    "sz-wow-slave": "雕塑园被缚的奴隶。",
    "sz-wow-tulip": "郁金香田一块，贴地。",
    "sz-wow-colonnade": "世界广场 108 根廊柱，绕在环球舞台外，柱高 8.2 米，环径 82 米。",
    "sz-wow-alcazar": "塞哥维亚城堡按 1:8，连岩座。",
    "sz-wow-strauss": "施特劳斯音乐亭，亭宽 8 米、高约 5 米。",
}


# ── ASIA (24) ───────────────────────────────────────────────────────────────

def _katsura():
    # Katsura Imperial Villa (Kyoto): staggered shoin wings raised on timber stilts,
    # wrap-around engawa veranda, white shoji walls & hipped dark-shingle roofs.
    wings = [(-4.2, -1.0, 5.6, 3.8), (0.6, 0.2, 5.4, 4.0), (5.0, 1.2, 4.4, 3.4)]
    for wx, wy, w, d in wings:
        # Timber stilts & engawa deck
        for sx in (-w * 0.42, 0.0, w * 0.42):
            for sy in (-d * 0.42, d * 0.42):
                box((0.18, 0.18, 0.72), (wx + sx, wy + sy, 0.36), "dark")
        box((w + 0.8, d + 0.8, 0.14), (wx, wy, 0.76), "sand")
        # White shoji wall volume & dark timber framing
        box((w, d, 1.55), (wx, wy, 1.60), "white")
        # Hipped dark-shingle roof
        cyl(max(w, d) * 0.72, max(w, d) * 0.22, 0.95, (wx, wy, 2.82), "dark", verts=4, rot=(0, 0, math.pi / 4))


def _horyuji():
    # Horyu-ji Five-Story Pagoda (Nara): double stone dais + 5 diminishing white/vermilion
    # stories with wide sweeping dark tiled eaves + tall bronze sorin finial.
    box((5.2, 5.2, 0.42), (0, 0, 0.21), "stone")
    for i, half in enumerate((1.95, 1.68, 1.42, 1.18, 0.96)):
        z0 = 0.42 + i * 0.92
        box((half * 2, half * 2, 0.70), (0, 0, z0 + 0.35), "white")
        # Vermilion corner columns
        for sx in (-half * 0.94, half * 0.94):
            for sy in (-half * 0.94, half * 0.94):
                cyl(0.07, 0.07, 0.72, (sx, sy, z0 + 0.35), "red", verts=8)
        # Wide flaring hipped roof eave
        cyl((half + 0.62) * 1.41, (half + 0.08) * 1.41, 0.28, (0, 0, z0 + 0.82), "dark", verts=4, rot=(0, 0, math.pi / 4))
    # Tall bronze sorin spire with 9 sacred rings
    cyl(0.09, 0.03, 1.38, (0, 0, 5.72), "gold", verts=8)


def _ordinary():
    # Potong Gate (Pyongyang): battered granite fortress wall + central arched portal
    # + 2-tier Korean vermilion-columned gatehouse with curved dark tiled hip-gable roof.
    for sx in (-3.6, 3.6):
        box((3.2, 3.0, 3.6), (sx, 0, 1.8), "stone")
    box((4.2, 3.0, 1.25), (0, 0, 3.0), "stone")
    # Parapet crenellations
    for mx in range(-4, 5):
        box((0.72, 0.24, 0.45), (mx * 1.12, 1.38, 3.82), "stone")
    # 2-tier Korean wooden gate pavilion
    box((7.4, 2.6, 1.65), (0, 0, 4.45), "red")
    cyl(5.4, 4.2, 0.48, (0, 0, 5.52), "dark", verts=4, rot=(0, 0, math.pi / 4))
    box((5.2, 2.0, 1.25), (0, 0, 6.25), "red")
    cyl(4.2, 2.2, 0.75, (0, 0, 7.25), "dark", verts=4, rot=(0, 0, math.pi / 4))
    box((3.0, 0.26, 0.26), (0, 0, 7.68), "gold")


def _emerald():
    # Wat Phra Kaew (Bangkok): gilded terraced base + iconic bell-shaped golden Phra Si
    # Rattana Chedi + flanking multi-tiered Thai prasat spire!
    box((8.0, 8.0, 0.75), (0, 0, 0.38), "white")
    box((6.4, 6.4, 0.75), (0, 0, 1.12), "gold")
    # Octagonal indented Thai lotus base
    cyl(2.6, 2.2, 1.25, (0, 0, 2.12), "gold", verts=12)
    # Iconic golden bell dome (anda)
    uv_sphere(1.85, (0, 0, 3.55), "gold", scale=(1.0, 1.0, 0.95), segments=20)
    # Square harmika & slender ringed Thai spire tapering to needle
    box((1.3, 1.3, 0.55), (0, 0, 4.78), "gold")
    cyl(0.68, 0.04, 4.2, (0, 0, 7.15), "gold", verts=14)
    # 4 corner guardian chedis
    for cx in (-2.9, 2.9):
        for cy in (-2.9, 2.9):
            cyl(0.42, 0.06, 2.2, (cx, cy, 2.0), "gold", verts=10)


def _sanchi():
    # Great Stupa at Sanchi (India): circular sandstone drum + perfect hemispherical dome
    # + square harmika railing + triple umbrella (chhatra) + 4 iconic carved Torana gateways!
    cyl(3.6, 3.6, 0.55, (0, 0, 0.28), "sand", verts=28)
    # Hemispherical stupa dome (anda)
    uv_sphere(3.05, (0, 0, 0.55), "sand", scale=(1.0, 1.0, 0.92), segments=24)
    # Square harmika railing & triple-tier stone umbrella (chhatra)
    box((1.25, 1.25, 0.55), (0, 0, 3.52), "sand")
    cyl(0.08, 0.08, 0.95, (0, 0, 4.18), "stone", verts=8)
    for k, r in enumerate((0.55, 0.44, 0.34)):
        cyl(r, r, 0.08, (0, 0, 4.12 + k * 0.22), "stone", verts=14)
    # 4 cardinal carved Torana gateways with triple curved architraves
    for ang in (0, math.pi / 2, math.pi, 3 * math.pi / 2):
        ca, sa = math.cos(ang), math.sin(ang)
        px, py = -sa, ca
        for side in (-0.65, 0.65):
            box((0.18, 0.18, 2.35), (ca * 3.85 + px * side, sa * 3.85 + py * side, 1.18), "sand", rot=(0, 0, ang))
        for tz in (1.72, 2.04, 2.36):
            box((0.20, 1.95, 0.14), (ca * 3.85, sa * 3.85, tz), "sand", rot=(0, 0, ang))


def _kandariya():
    # Kandariya Mahadeva Temple (Khajuraho): high stone platform + mountain-like cluster
    # of curving stacked sandstone shikhara spires rising toward Mount Kailash peak!
    box((6.6, 8.2, 1.25), (0, 0, 0.62), "sand")
    # Front mandapa stepped pyramidal halls
    for y, h, w in ((2.6, 2.2, 2.8), (1.1, 3.4, 3.4)):
        box((w, 1.8, h * 0.5), (0, y, 1.25 + h * 0.25), "sand")
        cyl(w * 0.62, 0.18, h * 0.65, (0, y, 1.25 + h * 0.78), "sand", verts=8)
    # Main soaring curvilinear shikhara tower + clustered urushringa sub-spires
    cyl(2.15, 0.55, 5.4, (0, -1.2, 3.95), "sand", verts=12)
    for k in range(8):
        a = k * math.tau / 8.0
        cyl(0.68, 0.16, 3.4, (math.cos(a) * 1.45, -1.2 + math.sin(a) * 1.45, 2.95), "sand", verts=8)
    # Ribbed circular amalaka stone disk & kalasha finial
    cyl(0.75, 0.75, 0.28, (0, -1.2, 6.82), "stone", verts=16)
    cyl(0.18, 0.04, 0.65, (0, -1.2, 7.28), "gold", verts=8)


def _bodhi():
    # Mahabodhi Temple (Bodh Gaya): high square terrace + tall straight-edged pyramidal
    # brick shikhara flanked by 4 smaller identical corner shikharas!
    box((6.2, 6.2, 1.65), (0, 0, 0.82), "brick")
    # 7 stepped horizontal moldings on main slender pyramidal tower
    for i in range(7):
        w = 3.2 - i * 0.30
        z = 1.65 + i * 1.15
        box((w, w, 1.05), (0, 0, z + 0.52), "brick")
        box((w + 0.16, w + 0.16, 0.14), (0, 0, z + 1.08), "sand")
    cyl(0.72, 0.18, 1.15, (0, 0, 10.35), "gold", verts=12)
    # 4 iconic smaller corner pyramidal shikharas
    for cx in (-2.25, 2.25):
        for cy in (-2.25, 2.25):
            cyl(0.82, 0.22, 3.4, (cx, cy, 3.35), "brick", verts=4, rot=(0, 0, math.pi / 4))
            cyl(0.24, 0.05, 0.55, (cx, cy, 5.32), "gold", verts=8)


def _suntemple():
    # Konark Sun Temple (India): monumental carved stone chariot platform with iconic
    # giant stone chariot wheels + tiered pyramidal jagamohana roof!
    box((10.0, 7.2, 1.35), (0, 0, 0.68), "sand")
    # Giant carved stone chariot wheels along both sides
    for sx in (-5.05, 5.05):
        for wy in (-2.4, -0.8, 0.8, 2.4):
            cyl(0.68, 0.68, 0.18, (sx, wy, 0.72), "stone", verts=16, rot=(0, math.pi / 2, 0))
    # Tiered pyramidal jagamohana hall
    for i, w in enumerate((7.2, 5.8, 4.4, 3.0)):
        box((w, w * 0.82, 0.65), (0, 0, 1.68 + i * 0.68), "sand")
    cyl(1.15, 0.25, 0.75, (0, 0, 4.42), "stone", verts=14)


def _karla():
    # Karla Caves (India): rock-cut Deccan basalt cliff facade with iconic horseshoe
    # Chaitya arch window + Ashokan lion pillar in front!
    box((9.2, 3.2, 6.0), (0, -0.8, 3.0), "rock")
    # Recessed dark Chaitya hall entrance & horseshoe arch opening
    box((3.2, 0.9, 2.2), (0, 0.65, 1.1), "dark")
    uv_sphere(1.45, (0, 0.68, 3.55), "dark", scale=(1.0, 0.35, 1.12), segments=16)
    # Carved rock balustrade & flanked colonnade
    for sx in (-3.2, -2.2, 2.2, 3.2):
        cyl(0.22, 0.22, 3.4, (sx, 0.85, 1.7), "sand", verts=10)
    # Iconic front Ashokan lion pillar
    cyl(0.26, 0.22, 4.2, (-3.6, 2.1, 2.1), "sand", verts=12)
    uv_sphere(0.36, (-3.6, 2.1, 4.35), "gold", segments=10)


def _bhaja():
    # Bhaja Caves (India): dramatic cliff-cut open horseshoe Chaitya vault + flanking stupa niches
    box((8.8, 3.0, 5.4), (0, -0.7, 2.7), "rock")
    uv_sphere(1.85, (0, 0.65, 2.65), "dark", scale=(1.0, 0.42, 1.32), segments=18)
    for sx in (-3.0, 3.0):
        box((1.35, 0.65, 2.2), (sx, 0.72, 1.1), "dark")
        uv_sphere(0.55, (sx, 1.15, 0.75), "sand", segments=10)


def _onepillar():
    # One Pillar Pagoda (Hanoi): square lotus pond + single stout stone pillar +
    # cantilevered wooden struts supporting a curved-roof lotus pavilion!
    box((4.4, 4.4, 0.22), (0, 0, 0.11), "water")
    box((4.8, 4.8, 0.32), (0, 0, 0.16), "stone")
    box((4.2, 4.2, 0.34), (0, 0, 0.18), "water")
    # Iconic single central stone pillar rising from water
    cyl(0.34, 0.38, 1.85, (0, 0, 1.12), "stone", verts=14)
    # Cantilevered diagonal wooden brackets
    for ang in (0.78, 2.35, 3.92, 5.50):
        box((0.14, 1.15, 0.14), (math.cos(ang) * 0.52, math.sin(ang) * 0.52, 1.92), "red", rot=(0.55, 0, ang))
    # Wooden sanctuary & sweeping curved Vietnamese tiled roof
    box((2.15, 2.15, 1.15), (0, 0, 2.65), "red")
    cyl(2.15, 0.32, 0.85, (0, 0, 3.62), "brick", verts=4, rot=(0, 0, math.pi / 4))
    box((1.15, 0.16, 0.18), (0, 0, 4.08), "gold")


def _xieng():
    # Wat Xieng Thong (Luang Prabang, Laos): unmistakable low-sweeping 3-tiered cascading
    # gilded red-brown Lao temple roofs sweeping nearly to the ground!
    box((10.4, 5.4, 0.55), (0, 0, 0.28), "white")
    box((8.6, 3.6, 2.0), (0, 0, 1.55), "red")
    # Three dramatically sweeping cascading Lao roof tiers
    for i, (w, d, z) in enumerate(((10.8, 5.6, 1.85), (9.4, 4.4, 2.85), (7.8, 3.2, 3.75))):
        cyl(d * 0.68, 0.18, w, (0, 0, z), "brick", verts=3, rot=(0, math.pi / 2, 0))
    # Central Dok So Fa golden finial spire on roof ridge
    cyl(0.14, 0.03, 1.25, (0, 0, 4.95), "gold", verts=8)


def _swayambhu():
    # Swayambhunath Monkey Temple (Kathmandu): whitewashed hemispherical dome + gilded
    # square harmika (with dark Buddha Wisdom Eyes) + 13-tiered tapered golden spire!
    cyl(3.2, 3.4, 0.45, (0, 0, 0.22), "stone", verts=24)
    uv_sphere(2.75, (0, 0, 0.55), "white", scale=(1.0, 1.0, 0.92), segments=22)
    # Gilded square harmika box with dark eyes band
    box((1.35, 1.35, 0.95), (0, 0, 3.45), "gold")
    box((1.40, 1.40, 0.28), (0, 0, 3.48), "dark")
    # 13-tier tapered golden conical spire + umbrella finial
    cyl(0.68, 0.12, 2.85, (0, 0, 5.32), "gold", verts=14)
    cyl(0.45, 0.05, 0.35, (0, 0, 6.88), "gold", verts=12)


def _keklok():
    # Kek Lok Si Pagoda (Penang): iconic 7-tier hybrid — Chinese octagonal stone base,
    # white Thai middle stories, Burmese golden bell-shaped crown!
    cyl(2.6, 2.8, 0.65, (0, 0, 0.32), "stone", verts=8)
    for i, r in enumerate((2.15, 1.92, 1.68, 1.45, 1.24, 1.05)):
        z0 = 0.65 + i * 1.12
        mat = "stone" if i < 2 else "white"
        cyl(r, r * 0.96, 0.88, (0, 0, z0 + 0.44), mat, verts=8)
        cyl(r + 0.42, r + 0.05, 0.26, (0, 0, z0 + 0.98), "green" if i < 2 else "gold", verts=8)
    # Burmese golden bell crown & spire
    uv_sphere(0.92, (0, 0, 7.65), "gold", scale=(1.0, 1.0, 1.15), segments=14)
    cyl(0.22, 0.03, 1.45, (0, 0, 9.15), "gold", verts=8)


def _kuwait():
    # Kuwait Towers: iconic cluster of 3 slender white concrete needles —
    # Main tower (12.5m) with 2 turquoise mosaic spheres, 2nd tower with 1 sphere, 3rd bare needle!
    # Main viewing tower (2 spheres)
    cyl(0.42, 0.14, 11.8, (0, 0, 5.9), "white", verts=16)
    uv_sphere(1.22, (0, 0, 5.6), "water", scale=(1.05, 1.05, 0.96), segments=20)
    uv_sphere(0.76, (0, 0, 8.6), "water", scale=(1.05, 1.05, 0.96), segments=18)
    cyl(0.10, 0.02, 1.2, (0, 0, 12.1), "white", verts=8)
    # Second water tower (1 sphere)
    cyl(0.36, 0.12, 9.6, (2.4, -0.8, 4.8), "white", verts=14)
    uv_sphere(1.05, (2.4, -0.8, 5.2), "water", scale=(1.05, 1.05, 0.96), segments=18)
    # Third slender lighting needle tower (no sphere)
    cyl(0.28, 0.06, 7.8, (-2.2, -1.2, 3.9), "white", verts=12)


def _samarra():
    # Great Mosque of Samarra Malwiya Minaret: square brick plinth + true helical
    # ascending spiral ramp winding 5 counter-clockwise turns up a tapering brick cone!
    box((6.4, 6.4, 0.85), (0, 0, 0.42), "sand")
    cyl(2.85, 0.95, 8.6, (0, 0, 5.15), "sand", verts=24)
    # True ascending helical spiral ramp (45 stepped segments around cone)
    turns = 5.0
    steps = 50
    for k in range(steps):
        t = k / float(steps)
        ang = t * turns * math.tau
        rad = 2.85 * (1.0 - t) + 0.98 * t + 0.22
        z = 0.95 + t * 8.3
        box((0.55, 0.72, 0.24), (math.cos(ang) * rad, math.sin(ang) * rad, z), "stone", rot=(0, 0, ang))
    # Top cylindrical pavilion
    cyl(0.88, 0.82, 0.95, (0, 0, 9.85), "sand", verts=14)


def _ishtar():
    # Ishtar Gate of Babylon: cobalt-blue glazed brick twin crenellated fortress towers
    # framing a deep arched gateway with golden relief frieze bands!
    for sx in (-3.8, 3.8):
        box((4.4, 3.2, 6.8), (sx, 0, 3.4), "water")
        # Stepped Babylonian crenellations along parapet
        for mx in (-1.6, -0.55, 0.55, 1.6):
            box((0.68, 3.3, 0.52), (sx + mx, 0, 7.05), "water")
        # Golden relief frieze bands (dragons & bulls)
        for gz in (1.8, 3.4, 5.0, 6.2):
            box((4.48, 3.28, 0.20), (sx, 0, gz), "gold")
    # Central arched gateway bridge
    box((3.6, 3.0, 2.4), (0, 0, 5.2), "water")
    box((3.68, 3.08, 0.22), (0, 0, 6.1), "gold")
    for mx in (-1.1, 0.0, 1.1):
        box((0.62, 3.08, 0.46), (mx, 0, 6.62), "water")


def _sophia():
    # Hagia Sophia (Istanbul): massive central pendentive dome + east/west cascading
    # semi-domes + warm ochre-pink Byzantine walls + 4 soaring Ottoman minarets!
    box((9.2, 8.2, 3.6), (0, 0, 1.8), "sand")
    # Massive central Byzantine dome + drum ring of windows
    cyl(3.05, 3.05, 0.95, (0, 0, 4.05), "stone", verts=24)
    uv_sphere(3.05, (0, 0, 4.55), "stone", scale=(1.0, 1.0, 0.68), segments=24)
    # Cascading east & west semi-domes
    for sx in (-3.1, 3.1):
        uv_sphere(2.1, (sx, 0, 3.75), "stone", scale=(0.85, 1.05, 0.62), segments=16)
    # 4 slender pencil-tipped Ottoman minarets at corners
    for cx in (-4.8, 4.8):
        for cy in (-4.3, 4.3):
            cyl(0.32, 0.24, 6.8, (cx, cy, 3.4), "white", verts=12)
            cyl(0.42, 0.42, 0.22, (cx, cy, 5.6), "sand", verts=12)
            cyl(0.24, 0.03, 1.75, (cx, cy, 7.65), "dark", verts=10)


def _gyeongbok():
    # Gyeongbokgung Geunjeongjeon Throne Hall (Seoul): 2-tier carved white granite woldae
    # terrace with central royal stairs + vermilion colonnade + grand double-tier curved roof!
    box((13.0, 9.2, 0.72), (0, 0, 0.36), "white")
    box((11.2, 7.6, 0.65), (0, 0, 1.02), "white")
    box((2.4, 2.2, 1.15), (0, 4.6, 0.58), "white")
    # Vermilion wooden throne hall & columns
    box((8.8, 5.4, 1.65), (0, 0, 2.18), "red")
    cyl(6.4, 4.8, 0.52, (0, 0, 3.25), "dark", verts=4, rot=(0, 0, math.pi / 4))
    box((6.2, 3.8, 1.05), (0, 0, 3.88), "red")
    cyl(4.8, 2.0, 0.85, (0, 0, 4.72), "dark", verts=4, rot=(0, 0, math.pi / 4))
    box((3.2, 0.26, 0.26), (0, 0, 5.18), "white")


def _ruwan():
    # Ruwanwelisaya White Stupa (Sri Lanka): stepped square terrace + massive pure-white
    # bubble dome + square devata kotuwa & tall golden spire!
    box((8.2, 8.2, 0.75), (0, 0, 0.38), "white")
    cyl(3.45, 3.55, 0.65, (0, 0, 1.08), "white", verts=24)
    uv_sphere(3.25, (0, 0, 1.45), "white", scale=(1.0, 1.0, 1.05), segments=24)
    box((1.15, 1.15, 0.65), (0, 0, 5.05), "gold")
    cyl(0.45, 0.05, 2.35, (0, 0, 6.55), "gold", verts=12)


def _isfahan():
    # Shah Mosque (Isfahan): monumental turquoise-tiled Persian iwan portal arch
    # flanked by twin slender tiled minarets + bulbous turquoise dome behind!
    box((12.4, 3.2, 5.8), (0, 0, 2.9), "water")
    box((3.6, 3.32, 4.2), (0, 0, 2.1), "dark")
    # Twin flanking Persian minarets
    for sx in (-4.4, 4.4):
        cyl(0.58, 0.48, 8.6, (sx, 0.6, 4.3), "water", verts=14)
        cyl(0.72, 0.72, 0.42, (sx, 0.6, 7.6), "gold", verts=14)
        uv_sphere(0.48, (sx, 0.6, 8.85), "gold", segments=12)
    # Turquoise Persian dome behind portal
    uv_sphere(2.45, (0, -3.2, 4.6), "water", scale=(1.0, 1.0, 1.15), segments=20)
    cyl(0.14, 0.03, 1.15, (0, -3.2, 7.85), "gold", verts=8)


def _coffeepot():
    # Ornate Arabian Dallah coffee pot sculpture: flared pedestal, curved belly,
    # slender neck, conical lid finial, sweeping curved spout & arched handle!
    cyl(0.95, 0.62, 0.55, (0, 0, 0.28), "gold", verts=18)
    uv_sphere(1.05, (0, 0, 1.35), "gold", scale=(1.0, 1.0, 1.18), segments=18)
    cyl(0.48, 0.68, 0.95, (0, 0, 2.55), "gold", verts=16)
    cyl(0.72, 0.06, 1.05, (0, 0, 3.55), "gold", verts=16)
    # Sweeping curved spout & arched handle
    cyl(0.22, 0.08, 1.65, (1.12, 0, 2.25), "gold", verts=10, rot=(0, math.radians(48), 0))
    box((0.22, 0.18, 1.65), (-1.15, 0, 1.95), "gold", rot=(0, -0.22, 0))
    box((0.85, 0.18, 0.20), (-0.75, 0, 2.75), "gold")
    box((0.75, 0.18, 0.20), (-0.78, 0, 1.15), "gold")


def _village():
    # Southeast Asian Water Village: turquoise canal + wooden stilt houses with steep pitched thatch roofs
    box((11.2, 6.2, 0.18), (0, 0, 0.09), "water")
    for hx, hy in ((-3.4, 0.4), (0.0, -0.5), (3.4, 0.5)):
        for sx in (-1.1, 1.1):
            for sy in (-0.9, 0.9):
                cyl(0.08, 0.08, 1.05, (hx + sx, hy + sy, 0.52), "dark", verts=6)
        box((2.6, 2.1, 1.05), (hx, hy, 1.52), "sand")
        cyl(1.65, 0.15, 2.9, (hx, hy, 2.55), "brick", verts=3, rot=(0, math.pi / 2, 0))
    # Connecting timber boardwalk
    box((9.6, 0.85, 0.12), (0, 1.85, 0.95), "sand")


def _stepwell():
    # Chand Baori Indian Stepwell: concentric square descending sandstone terraces
    # framing geometric crisscrossed stairs down to an emerald pool!
    box((8.6, 8.6, 0.35), (0, 0, 0.18), "water")
    for i, (outer, h) in enumerate(((8.4, 1.95), (6.6, 1.45), (4.8, 0.95), (3.2, 0.50))):
        t = 0.65
        for sy in (-outer / 2 + t / 2, outer / 2 - t / 2):
            box((outer, t, h), (0, sy, h / 2), "sand")
        for sx in (-outer / 2 + t / 2, outer / 2 - t / 2):
            box((t, outer - t * 2, h), (sx, 0, h / 2), "sand")


# ── EUROPE (17) ─────────────────────────────────────────────────────────────

def _gard():
    # Pont du Gard (France): iconic 3-tier Roman limestone aqueduct bridge
    # (6 wide bottom arches -> 10 mid arches -> 24 small top arcade arches + water channel)!
    # Tier 1 (bottom wide piers & spandrel deck)
    for x in (-7.5, -4.5, -1.5, 1.5, 4.5, 7.5):
        box((0.65, 1.25, 1.25), (x, 0, 0.62), "sand")
    box((18.0, 1.15, 0.32), (0, 0, 1.32), "sand")
    # Tier 2 (middle arcade)
    for i in range(11):
        x = -8.2 + i * 1.64
        box((0.44, 0.96, 1.05), (x, 0, 1.98), "sand")
    box((18.0, 0.92, 0.26), (0, 0, 2.58), "sand")
    # Tier 3 (top fine Roman arcade + aqueduct channel)
    for i in range(21):
        x = -8.5 + i * 0.85
        box((0.24, 0.68, 0.42), (x, 0, 2.90), "sand")
    box((18.0, 0.78, 0.22), (0, 0, 3.18), "sand")


def _stmark():
    # St. Mark's Basilica & Campanile (Venice): 5 gilded Venetian arched portals with paired
    # marble columns, Gothic ogee pinnacles, 5 ribbed Byzantine copper-patina domes on drums
    # with golden lantern crosses, plus detailed St. Mark's Campanile with marble belfry!
    box((10.4, 6.6, 0.28), (-1.2, 0, 0.14), "stone")
    box((9.8, 5.8, 2.35), (-1.2, 0, 1.45), "marble")
    # 5 deep Venetian arched portals + paired columns + golden mosaic lunettes + Gothic pinnacles
    for idx, px in enumerate((-4.4, -2.8, -1.2, 0.4, 2.0)):
        is_center = idx == 2
        pw = 1.28 if is_center else 0.96
        ph = 1.75 if is_center else 1.45
        box((pw, 0.45, ph), (px, 2.86, 0.28 + ph / 2), "dark")
        # Golden mosaic tympanum arch above each portal
        uv_sphere(pw * 0.56, (px, 2.90, 0.28 + ph), "gold", scale=(1.0, 0.25, 0.78), segments=14)
        # Paired white marble columns flanking each portal
        for sx in (-pw * 0.62, pw * 0.62):
            cyl(0.08, 0.09, ph + 0.15, (px + sx, 3.06, 0.28 + ph / 2), "white", verts=10)
        # Gothic pinnacle gable & gilded finial above cornice
        cyl(0.28, 0.03, 0.95 if is_center else 0.72, (px, 2.95, 3.10 if is_center else 2.98), "marble", verts=4, rot=(0, 0, math.pi / 4))
        cyl(0.04, 0.015, 0.35, (px, 2.95, 3.65 if is_center else 3.42), "gold", verts=6)
    # Upper cornice balustrade & 4 gilded Horses of St. Mark above central portal
    box((10.1, 6.1, 0.22), (-1.2, 0, 2.70), "stone")
    for hx in (-1.65, -1.35, -1.05, -0.75):
        box((0.14, 0.34, 0.26), (hx, 3.02, 2.94), "gold")
    # 5 Byzantine domes on windowed stone drums with copper-patina ribbed shells & golden lanterns
    for dx, dy, r in ((-1.2, 0, 1.32), (-3.55, 0, 0.96), (1.15, 0, 0.96), (-1.2, 1.82, 0.90), (-1.2, -1.82, 0.90)):
        cyl(r * 0.94, r * 0.96, 0.68, (dx, dy, 3.04), "stone", verts=18)
        uv_sphere(r, (dx, dy, 3.42), "copper", scale=(1.0, 1.0, 1.14), segments=18)
        cyl(r * 0.22, r * 0.20, 0.42, (dx, dy, 3.42 + r * 1.12), "marble", verts=10)
        uv_sphere(r * 0.16, (dx, dy, 3.66 + r * 1.12), "gold", segments=10)
        cyl(0.04, 0.02, 0.52, (dx, dy, 3.92 + r * 1.12), "gold", verts=6)
    # Iconic St. Mark's Campanile: fluted brick shaft + marble loggia belfry + pyramid spire + golden angel
    box((1.95, 1.95, 0.45), (5.3, 1.2, 0.22), "stone")
    box((1.50, 1.50, 5.25), (5.3, 1.2, 3.05), "brick")
    for sx in (-0.76, 0.76):
        for sy in (-0.42, 0.0, 0.42):
            box((0.08, 0.12, 5.1), (5.3 + sx, 1.2 + sy, 3.05), "brick")
    # White marble belfry with dark open arches & corner columns
    box((1.62, 1.62, 0.18), (5.3, 1.2, 5.72), "marble")
    box((1.32, 1.32, 1.05), (5.3, 1.2, 6.30), "dark")
    for cx in (-0.64, 0.0, 0.64):
        for cy in (-0.64, 0.64):
            cyl(0.08, 0.08, 1.08, (5.3 + cx, 1.2 + cy, 6.30), "marble", verts=8)
    box((1.66, 1.66, 0.36), (5.3, 1.2, 6.98), "marble")
    cyl(1.12, 0.05, 2.35, (5.3, 1.2, 8.32), "brick", verts=4, rot=(0, 0, math.pi / 4))
    cyl(0.08, 0.02, 0.62, (5.3, 1.2, 9.75), "gold", verts=8)


def _alhambra():
    # Court of the Lions (Alhambra, Granada): rectangular Moorish white arcade colonnade
    # + pitched terracotta roofs + central alabaster Fountain of the Lions!
    box((14.0, 9.0, 0.16), (0, 0, 0.08), "stone")
    # Perimeter slender Moorish arcade columns & tiled gallery roofs
    for i in range(-6, 7):
        for sy in (-3.9, 3.9):
            cyl(0.09, 0.09, 2.1, (i * 1.05, sy, 1.12), "white", verts=8)
    for sy in (-4.1, 4.1):
        box((13.6, 1.2, 0.45), (0, sy, 2.42), "brick")
    for sx in (-6.6, 6.6):
        box((1.4, 8.8, 2.2), (sx, 0, 1.18), "sand")
        box((1.7, 9.1, 0.55), (sx, 0, 2.52), "brick")
    # Central Fountain of the Lions
    cyl(1.35, 1.15, 0.55, (0, 0, 0.45), "white", verts=16)
    cyl(0.95, 0.45, 0.48, (0, 0, 0.92), "white", verts=14)
    cyl(0.14, 0.06, 0.65, (0, 0, 1.38), "water", verts=8)


def _guell():
    # Park Guell Entrance Pavilions (Barcelona, Antoni Gaudi): twin fairy-tale gingerbread
    # pavilions with undulating tiled roofs & tall checkered Gaudi cross spire!
    for sx, h in ((-2.4, 2.6), (2.4, 2.9)):
        box((2.8, 2.6, h), (sx, 0, h / 2), "sand")
        uv_sphere(1.85, (sx, 0, h + 0.45), "brick", scale=(1.05, 1.0, 0.62), segments=16)
    # Iconic tall blue-and-white mosaic spire tower with Gaudi 4-arm cross
    cyl(0.75, 0.22, 4.8, (2.4, 0, 3.4), "white", verts=14)
    cyl(0.42, 0.12, 1.25, (2.4, 0, 5.2), "water", verts=12)
    box((0.55, 0.14, 0.14), (2.4, 0, 5.88), "gold")
    box((0.14, 0.14, 0.65), (2.4, 0, 5.88), "gold")


def _parliament():
    # Palace of Westminster (London): long Perpendicular Gothic Thames facade with vertical
    # buttress piers, golden spirelets, central octagonal spire & square Victoria Tower!
    box((18.4, 4.2, 2.45), (0, 0, 1.22), "sand")
    box((18.6, 4.4, 0.42), (0, 0, 2.62), "dark")
    # Perpendicular Gothic rhythmic facade piers & gilded pinnacles
    for i in range(-8, 9):
        box((0.28, 4.45, 2.65), (i * 1.05, 0, 1.32), "sand")
        if i % 2 == 0:
            cyl(0.10, 0.02, 0.72, (i * 1.05, 2.15, 2.95), "gold", verts=6)
    # Central slender octagonal lantern spire
    cyl(0.55, 0.08, 2.65, (0, 0, 3.95), "sand", verts=8)
    # Square Victoria Tower at west end with 4 corner turrets
    box((2.8, 2.8, 4.8), (-7.8, 0, 2.4), "sand")
    for cx in (-1.2, 1.2):
        for cy in (-1.2, 1.2):
            cyl(0.18, 0.04, 1.15, (-7.8 + cx, cy, 5.25), "gold", verts=6)


def _uffington():
    # Uffington White Horse (England): terraced green chalk hillside + carved white chalk
    # leaping horse relief + rustic timber viewing rail along the overlook edge.
    uv_sphere(7.6, (0, 0, -0.45), "green", scale=(1.06, 0.72, 0.14), segments=24)
    uv_sphere(6.1, (0.3, 0.2, -0.18), "green", scale=(1.0, 0.65, 0.13), segments=20)
    # Flowing sculpted chalk horse torso, arched neck, head, tail & galloping legs
    for px, py, sx, sy, rotz in (
        (0.0, 0.25, 3.8, 0.58, 0.04),
        (2.4, 0.68, 1.9, 0.46, 0.42),
        (3.55, 1.18, 1.15, 0.36, -0.25),
        (-2.6, 0.08, 2.4, 0.34, -0.18),
        (-4.2, -0.28, 1.4, 0.24, -0.42),
        (-1.4, -0.88, 0.36, 1.85, 0.46),
        (-0.5, -0.95, 0.32, 1.65, 0.18),
        (1.6, -0.82, 0.36, 1.85, -0.42),
        (2.3, -0.70, 0.32, 1.65, -0.68),
    ):
        box((sx, sy, 0.14), (px, py, 0.46), "white", rot=(0, 0, rotz))
    # Rustic wooden viewing posts along front edge
    for fx in (-4.8, -2.4, 0.0, 2.4, 4.8):
        cyl(0.07, 0.07, 0.85, (fx, -4.6, 0.42), "dark", verts=8)
    box((9.8, 0.08, 0.08), (0, -4.6, 0.78), "dark")


def _maze():
    # Hampton Court Royal Hedge Maze: stone-curbed gravel paths, layered manicured boxwood
    # hedges with carved corner urns & central 4-column classical marble gazebo!
    box((14.6, 14.6, 0.12), (0, 0, 0.06), "stone")
    box((13.8, 13.8, 0.14), (0, 0, 0.07), "sand")
    for ring, gap_side in ((6.5, 1), (4.7, -1), (2.9, 1)):
        for sx, sy, w, d in (
            (0, -ring, ring * 2, 0.62),
            (0, ring, ring * 2, 0.62),
            (-ring, gap_side * 0.72, 0.62, ring * 2 - 1.5),
            (ring, -gap_side * 0.72, 0.62, ring * 2 - 1.5),
        ):
            box((w, d, 1.18), (sx, sy, 0.66), "green")
            box((w * 0.92, d * 0.92, 0.18), (sx, sy, 1.30), "green")
    # Ornamental corner stone plinths + sculpted topiary spheres
    for cx in (-6.5, 6.5):
        for cy in (-6.5, 6.5):
            box((0.92, 0.92, 1.35), (cx, cy, 0.72), "stone")
            uv_sphere(0.42, (cx, cy, 1.65), "green", segments=12)
    # Central classical 4-column marble gazebo with copper dome
    cyl(1.35, 1.48, 0.28, (0, 0, 0.22), "marble", verts=16)
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4
        cyl(0.09, 0.10, 1.85, (math.cos(a) * 0.92, math.sin(a) * 0.92, 1.22), "marble", verts=10)
    cyl(1.18, 1.18, 0.18, (0, 0, 2.22), "marble", verts=16)
    uv_sphere(1.08, (0, 0, 2.38), "copper", scale=(1.0, 1.0, 0.72), segments=16)
    cyl(0.05, 0.02, 0.45, (0, 0, 3.22), "gold", verts=6)


def _kizhi():
    # Kizhi Pogost Church of the Transfiguration (Russia): interlocking octagonal pine log
    # pyramid crowned by cascading tiers of 17 silver-shingled onion domes!
    cyl(3.2, 2.9, 2.2, (0, 0, 1.1), "sand", verts=8)
    cyl(2.4, 2.1, 2.0, (0, 0, 3.2), "sand", verts=8)
    cyl(1.6, 1.3, 1.8, (0, 0, 5.1), "sand", verts=8)
    cyl(0.95, 0.75, 1.4, (0, 0, 6.7), "sand", verts=8)
    # Cascading rings of silver-gray onion domes
    for rad, z, n, dr in ((2.8, 2.8, 8, 0.44), (2.0, 4.7, 4, 0.48), (1.25, 6.5, 4, 0.42)):
        for k in range(n):
            a = k * math.tau / n
            dx, dy = math.cos(a) * rad, math.sin(a) * rad
            uv_sphere(dr, (dx, dy, z), "stone", scale=(1.0, 1.0, 1.22), segments=12)
            cyl(0.05, 0.02, 0.55, (dx, dy, z + dr * 1.4), "gold", verts=6)
    # Grand crowning central onion dome
    uv_sphere(0.75, (0, 0, 8.15), "stone", scale=(1.0, 1.0, 1.28), segments=14)
    cyl(0.07, 0.02, 0.95, (0, 0, 9.25), "gold", verts=6)


def _aurora():
    # Russian Cruiser Aurora (St. Petersburg): warship hull + pointed bow + 3 iconic tall
    # yellow/black smokestacks + twin masts + fore/aft gun turrets!
    box((12.4, 2.4, 0.18), (0, 0, 0.09), "water")
    box((9.6, 2.0, 1.25), (0, 0, 0.78), "stone")
    # Pointed cruiser ram bow & tapered stern
    cyl(1.15, 0.12, 2.4, (5.8, 0, 0.82), "stone", verts=4, rot=(0, math.pi / 2, 0))
    cyl(1.10, 0.25, 1.8, (-5.6, 0, 0.80), "stone", verts=4, rot=(0, -math.pi / 2, 0))
    # Bridge superstructure & 3 iconic tall yellow smokestacks with black caps
    box((6.2, 1.45, 0.75), (0, 0, 1.78), "white")
    for fx in (-1.8, 0.0, 1.8):
        cyl(0.32, 0.28, 2.25, (fx, 0, 3.05), "gold", verts=12)
        cyl(0.30, 0.30, 0.42, (fx, 0, 4.18), "dark", verts=12)
    # Fore & aft masts
    for mx in (-3.6, 3.6):
        cyl(0.08, 0.04, 3.2, (mx, 0, 3.35), "white", verts=8)
        box((0.08, 1.15, 0.08), (mx, 0, 4.25), "white")


def _fourfountain():
    # Bernini's Fountain of the Four Rivers (Piazza Navona, Rome): elliptical water basin,
    # sculpted travertine rock grotto + 4 river-god figures + soaring Egyptian obelisk!
    cyl(4.0, 4.1, 0.45, (0, 0, 0.22), "stone", verts=24)
    cyl(3.6, 3.6, 0.48, (0, 0, 0.26), "water", verts=24)
    # Sculpted travertine grotto rocks & 4 seated river-god figures
    uv_sphere(1.55, (0, 0, 1.05), "rock", scale=(1.15, 0.95, 0.85), segments=14)
    for ang in (0.78, 2.35, 3.92, 5.50):
        cyl(0.24, 0.28, 0.95, (math.cos(ang) * 1.45, math.sin(ang) * 1.45, 1.12), "white", verts=10)
    # Soaring tapered Egyptian obelisk & dove finial
    cyl(0.36, 0.16, 3.4, (0, 0, 3.25), "sand", verts=4, rot=(0, 0, math.pi / 4))
    cyl(0.16, 0.02, 0.42, (0, 0, 5.15), "gold", verts=4, rot=(0, 0, math.pi / 4))


def _steps():
    # Spanish Steps (Rome): sweeping butterfly-plan travertine stairs ascending to
    # twin-towered Trinita dei Monti church facade!
    for i in range(6):
        w = 11.8 - abs(i - 2.5) * 0.8
        box((w, 1.45, 0.42), (0, 3.6 - i * 1.35, 0.21 + i * 0.40), "sand")
    # Upper terrace & twin-towered Trinita dei Monti church backdrop
    box((9.2, 2.4, 2.45), (0, -4.4, 2.65), "sand")
    for sx in (-3.2, 3.2):
        box((1.55, 1.55, 2.25), (sx, -4.4, 4.65), "sand")
        uv_sphere(0.68, (sx, -4.4, 5.95), "brick", segments=12)


def _trajan():
    # Trajan's Column (Rome): molded square marble pedestal + tall fluted Doric column
    # with spiral relief bands + Doric capital & golden statue at summit!
    box((2.2, 2.2, 1.65), (0, 0, 0.82), "white")
    box((2.45, 2.45, 0.22), (0, 0, 1.72), "white")
    cyl(0.58, 0.50, 5.2, (0, 0, 4.42), "white", verts=20)
    # Viewing balcony capital & golden statue
    box((1.45, 1.45, 0.36), (0, 0, 7.18), "white")
    cyl(0.18, 0.12, 0.78, (0, 0, 7.75), "gold", verts=10)


def _signoria():
    # Palazzo Vecchio (Florence): rusticated medieval stone fortress palace with corbelled
    # crenellated gallery + iconic off-center 94m Arnolfo bell tower!
    box((8.2, 6.2, 4.6), (0, 0, 2.3), "sand")
    # Corbelled overhanging battlement gallery
    box((8.65, 6.65, 0.72), (0, 0, 4.95), "sand")
    # Iconic off-center soaring Arnolfo Tower with overhanging belfry & spire
    box((1.95, 1.95, 4.2), (1.8, 2.2, 7.2), "sand")
    box((2.35, 2.35, 0.65), (1.8, 2.2, 9.55), "sand")
    for cx in (-0.85, 0.85):
        for cy in (-0.85, 0.85):
            cyl(0.14, 0.14, 1.15, (1.8 + cx, 2.2 + cy, 10.42), "sand", verts=8)
    cyl(1.15, 0.08, 0.85, (1.8, 2.2, 11.35), "brick", verts=4, rot=(0, 0, math.pi / 4))


def _limb(p0, p1, r0, r1, mat, verts=12):
    """Smooth tapered anatomical limb segment connecting 3D points p0 -> p1 with rounded joint caps."""
    dx, dy, dz = p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]
    length = math.sqrt(dx * dx + dy * dy + dz * dz)
    if length < 1e-4:
        return
    mx, my, mz = (p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5, (p0[2] + p1[2]) * 0.5
    # Euler rotation mapping +Z to (dx, dy, dz)
    horiz = math.hypot(dx, dy)
    tilt = math.atan2(horiz, dz)
    azim = math.atan2(dy, dx)
    cyl(r0, r1, length, (mx, my, mz), mat, verts=verts, rot=(0.0, tilt, azim))
    uv_sphere(r0 * 0.98, p0, mat, segments=10)
    uv_sphere(r1 * 0.98, p1, mat, segments=10)


def _sculpted_head(pos, radius, mat, yaw=0.0, pitch=0.0, bun=False, curls=False):
    x, y, z = pos
    # Cranium + tapered jaw
    uv_sphere(radius, (x, y, z), mat, scale=(0.86, 0.95, 1.12), segments=14)
    uv_sphere(radius * 0.72, (x + math.sin(yaw) * radius * 0.25, y + math.cos(yaw) * radius * 0.28, z - radius * 0.36), mat, scale=(0.82, 0.88, 0.82), segments=12)
    # Nose bridge
    box((radius * 0.24, radius * 0.34, radius * 0.44), (x + math.sin(yaw) * radius * 0.85, y + math.cos(yaw) * radius * 0.85, z - radius * 0.04), mat, rot=(pitch, 0, -yaw))
    if bun:
        uv_sphere(radius * 0.58, (x - math.sin(yaw) * radius * 0.75, y - math.cos(yaw) * radius * 0.75, z + radius * 0.22), mat, segments=10)
    if curls:
        for k in range(7):
            a = k * math.tau / 7.0
            uv_sphere(radius * 0.36, (x + math.cos(a) * radius * 0.68, y + math.sin(a) * radius * 0.68, z + radius * 0.62), mat, segments=8)


def _mermaid():
    # The Little Mermaid (Copenhagen): layered dark coastal granite boulders + graceful
    # anatomical bronze mermaid seated with curved twin-fluke fish tail, arched torso,
    # hand resting on rock & tilted head with hair bun looking out to harbour!
    uv_sphere(0.84, (0.0, 0.0, 0.34), "rock", scale=(1.28, 1.08, 0.54), segments=16)
    uv_sphere(0.55, (0.58, -0.24, 0.24), "rock", scale=(1.12, 0.92, 0.52), segments=12)
    uv_sphere(0.46, (-0.56, 0.28, 0.22), "rock", scale=(1.05, 0.95, 0.48), segments=12)
    # Curved scaly fish tail draping over boulder
    _limb((0.02, -0.02, 0.72), (-0.18, 0.24, 0.64), 0.14, 0.11, "iron")
    _limb((-0.18, 0.24, 0.64), (-0.42, 0.38, 0.44), 0.11, 0.06, "iron")
    # Dual splayed mermaid tail flukes
    box((0.26, 0.18, 0.04), (-0.52, 0.48, 0.38), "iron", rot=(0.35, 0.25, 0.55))
    box((0.24, 0.18, 0.04), (-0.44, 0.54, 0.34), "iron", rot=(0.45, -0.20, 0.15))
    # Graceful arched waist, ribcage & shoulders
    _limb((0.02, -0.02, 0.72), (0.06, 0.05, 1.06), 0.12, 0.13, "iron")
    box((0.28, 0.14, 0.12), (0.06, 0.06, 1.06), "iron", rot=(0, 0, -0.18))
    # Right arm leaning down onto granite boulder, left arm resting on thigh
    _limb((0.18, 0.04, 1.05), (0.28, -0.06, 0.84), 0.048, 0.040, "iron")
    _limb((0.28, -0.06, 0.84), (0.34, -0.10, 0.62), 0.038, 0.032, "iron")
    _limb((-0.07, 0.08, 1.04), (-0.14, 0.16, 0.86), 0.048, 0.038, "iron")
    _limb((-0.14, 0.16, 0.86), (-0.08, 0.22, 0.70), 0.036, 0.030, "iron")
    # Neck & tilted head with chignon bun
    _limb((0.06, 0.06, 1.10), (0.07, 0.10, 1.22), 0.048, 0.045, "iron")
    _sculpted_head((0.08, 0.12, 1.31), 0.105, "iron", yaw=0.22, pitch=0.12, bun=True)


def _swan():
    # Neuschwanstein Castle (Bavaria): steep alpine rock crag + red-brick gatehouse +
    # white limestone Romanesque palas + soaring cylindrical towers with conical slate roofs!
    cyl(5.2, 3.6, 2.8, (0, 0, 1.4), "rock", verts=10)
    # Main white limestone palas & steep pitched roof
    box((8.6, 4.2, 3.8), (0, 0, 4.5), "white")
    cyl(2.6, 0.15, 8.8, (0, 0, 7.25), "dark", verts=3, rot=(0, math.pi / 2, 0))
    # Red-brick entrance gatehouse wing
    box((3.2, 2.6, 2.8), (4.6, 1.2, 3.8), "brick")
    # Iconic soaring fairy-tale cylindrical towers with sharp blue-gray conical roofs
    towers = [(-3.8, -1.6, 6.2, 0.92, 2.6), (-3.8, 1.8, 7.6, 0.78, 2.4), (3.4, -1.6, 8.6, 0.85, 2.8), (0.6, 2.1, 6.8, 0.62, 2.1)]
    for tx, ty, th, tr, ch in towers:
        cyl(tr, tr * 0.92, th, (tx, ty, 2.6 + th / 2), "white", verts=14)
        cyl(tr * 1.18, 0.04, ch, (tx, ty, 2.6 + th + ch / 2), "dark", verts=14)


def _liongate():
    # Lion Gate of Mycenae (Greece): cyclopean megalithic stone walls, massive lintel
    # + iconic triangular relieving sculpture with twin facing lions & central column!
    for sx in (-1.45, 1.45):
        box((1.25, 1.45, 2.55), (sx, 0, 1.28), "stone")
    # Massive cyclopean lintel stone
    box((4.2, 1.55, 0.62), (0, 0, 2.82), "stone")
    # Triangular relieving gable slab
    cyl(1.45, 0.08, 0.72, (0, 0, 3.62), "sand", verts=3, rot=(math.pi / 2, 0, 0))
    # Central Minoan column + twin flanking lion reliefs
    cyl(0.11, 0.14, 0.85, (0, 0.40, 3.55), "gold", verts=10)
    for sx in (-0.42, 0.42):
        box((0.35, 0.16, 0.62), (sx, 0.40, 3.45), "gold", rot=(0, sx * 0.25, 0))


def _redsquare():
    # Red Square (Moscow): dark cobblestone plaza + stepped red/black granite Lenin Mausoleum
    # + ornate GUM arcade backdrop!
    box((16.0, 10.0, 0.12), (0, 0, 0.06), "stone")
    # Stepped red-and-black granite Mausoleum
    for i, (w, d, h, m) in enumerate(((4.8, 3.6, 0.45, "brick"), (3.8, 2.8, 0.42, "dark"), (2.8, 2.0, 0.36, "brick"))):
        box((w, d, h), (0, -2.2, 0.12 + h / 2 + i * 0.40), m)


# ── AFRICA (4) ──────────────────────────────────────────────────────────────

def _karnak():
    # Karnak Temple (Luxor, Egypt): monumental battered twin sandstone Pylon gateways
    # + Great Hypostyle Hall rows of massive papyrus columns!
    for sx in (-3.6, 3.6):
        # Battered trapezoidal pylon towers
        cyl(2.65, 2.15, 5.8, (sx, 2.6, 2.9), "sand", verts=4, rot=(0, 0, math.pi / 4))
    box((3.2, 1.8, 1.45), (0, 2.6, 4.4), "sand")
    # Great Hypostyle Hall massive papyrus columns behind pylon
    for x in (-4.4, -2.2, 0.0, 2.2, 4.4):
        for y in (-0.6, -2.6, -4.6):
            cyl(0.42, 0.38, 4.2, (x, y, 2.1), "sand", verts=12)
            cyl(0.62, 0.42, 0.38, (x, y, 4.35), "sand", verts=12)


def _ivory():
    # Mombasa Tusks (Kenya): iconic crossing pairs of giant curved white elephant tusks
    # forming dramatic Gothic-like arches over Moi Avenue!
    for sy in (-1.35, 1.35):
        for sx in (-1, 1):
            for k in range(9):
                t = k / 8.0
                x = sx * (3.9 - t * 3.85)
                z = 0.25 + math.sin(t * math.pi * 0.52) * 6.75
                rad = 0.42 * (1.0 - t * 0.72)
                uv_sphere(rad, (x, sy, z), "white", scale=(1.0, 0.85, 1.35), segments=10)


def _mara():
    # Maasai Mara Kopje & Savanna Acacias: layered East African granite outcrop + flat-topped umbrella acacias
    cyl(6.8, 4.6, 3.2, (0, 0, 1.6), "rock", verts=10)
    cyl(4.4, 2.2, 2.8, (-1.2, 0.6, 4.4), "rock", verts=9)
    # 2 iconic flat-topped African umbrella acacia trees
    for ax, ay, ah in ((4.8, 1.2, 3.4), (-4.6, -1.8, 2.9)):
        cyl(0.16, 0.12, ah, (ax, ay, ah / 2), "dark", verts=8)
        cyl(2.2, 2.4, 0.45, (ax, ay, ah + 0.18), "green", verts=14)


def _bridal():
    # Bridal Veil Falls (Africa/Yosemite): sheer layered rock cliff + cascading multi-ribbon
    # white-blue waterfall curtain + misty plunge pool!
    box((10.2, 3.8, 8.0), (0, -1.6, 4.0), "rock")
    cyl(5.2, 5.4, 0.22, (0, 2.4, 0.11), "water", verts=20)
    # Multi-ribbon cascading water curtain
    for sx in (-2.2, -1.1, 0.0, 1.1, 2.2):
        box((0.92, 0.42, 7.6), (sx, 0.55, 3.95), "water", rot=(0.12, 0, 0))
    # Frothy white mist spray at plunge base
    for sx in (-2.2, -0.7, 0.8, 2.2):
        uv_sphere(0.85, (sx, 1.15, 0.55), "white", scale=(1.2, 0.9, 0.65), segments=10)


# ── AMERICAS & OCEANIA (16) ─────────────────────────────────────────────────

def _pentagon():
    # The Pentagon (Washington D.C.): true 5-sided concentric pentagonal rings around
    # an open central 5-sided courtyard!
    for ring_r, thick, h in ((6.4, 1.25, 1.45), (3.8, 0.95, 1.35)):
        for k in range(5):
            a1 = k * math.tau / 5.0
            a2 = (k + 1) * math.tau / 5.0
            mx = (math.cos(a1) + math.cos(a2)) * 0.5 * ring_r
            my = (math.sin(a1) + math.sin(a2)) * 0.5 * ring_r
            side_len = 2.0 * ring_r * math.sin(math.pi / 5.0)
            yaw = math.atan2(math.sin(a2) - math.sin(a1), math.cos(a2) - math.cos(a1))
            box((side_len, thick, h), (mx, my, h / 2), "sand", rot=(0, 0, yaw))
            box((side_len, thick + 0.12, 0.14), (mx, my, h + 0.06), "stone", rot=(0, 0, yaw))


def _jefferson():
    # Jefferson Memorial (Washington D.C.): circular stepped marble podium, perimeter ring
    # of 20 Ionic columns, triangular front portico pediment & classical Pantheon dome!
    cyl(3.8, 4.1, 0.75, (0, 0, 0.38), "white", verts=28)
    # 20 perimeter marble Ionic columns
    for k in range(20):
        a = k * math.tau / 20.0
        cyl(0.14, 0.12, 3.15, (math.cos(a) * 3.15, math.sin(a) * 3.15, 2.32), "white", verts=10)
    # Circular entablature & Pantheon dome
    cyl(3.35, 3.35, 0.55, (0, 0, 4.15), "white", verts=28)
    uv_sphere(2.85, (0, 0, 4.42), "white", scale=(1.0, 1.0, 0.78), segments=24)
    # Front triangular neoclassical portico
    box((3.2, 1.45, 0.55), (0, 3.45, 4.15), "white")
    cyl(1.85, 0.12, 0.75, (0, 3.45, 4.82), "white", verts=3, rot=(math.pi / 2, 0, 0))


def _manhattan():
    # Manhattan Skyline: Empire State Building (stepped Art Deco + tall spire), Chrysler
    # Building (terraced sunburst crown), One WTC (chamfered spire) & Midtown towers!
    box((13.0, 9.0, 0.25), (0, 0, 0.12), "stone")
    # Empire State Building (tallest 18.0 m)
    box((3.0, 2.4, 3.2), (0, 0, 1.85), "stone")
    box((2.1, 1.7, 9.2), (0, 0, 8.0), "stone")
    box((1.35, 1.15, 2.4), (0, 0, 13.8), "white")
    cyl(0.28, 0.03, 3.1, (0, 0, 16.45), "white", verts=10)
    # Chrysler Building (Art Deco terraced silver crown)
    box((2.0, 2.0, 9.6), (-3.8, 0.8, 5.0), "white")
    cyl(0.95, 0.12, 3.2, (-3.8, 0.8, 11.4), "stone", verts=8)
    # One World Trade Center (chamfered glass monolith + spire)
    cyl(1.45, 1.15, 12.2, (3.8, -0.6, 6.3), "glass", verts=8)
    cyl(0.16, 0.02, 2.8, (3.8, -0.6, 13.8), "white", verts=8)
    # Surrounding Midtown glass skyscrapers
    for bx, by, bh, m in ((-1.8, -2.5, 8.2, "glass"), (2.0, 2.4, 7.6, "glass"), (-4.4, -2.2, 6.4, "stone"), (4.6, 2.2, 6.8, "stone")):
        box((1.7, 1.7, bh), (bx, by, bh / 2 + 0.2), m)


def _totem():
    # Pacific Northwest Totem Poles: 3 carved cedar poles with stacked animal crests
    # & dramatic wide outstretched Thunderbird wings at top!
    for x, h in ((-1.8, 5.8), (0.0, 8.0), (1.8, 6.2)):
        cyl(0.38, 0.30, h, (x, 0, h / 2), "brick", verts=12)
        # Stacked carved spirit rings/beaks
        for z in (1.6, 3.2, 4.8):
            if z < h - 0.8:
                box((0.88, 0.52, 0.55), (x, 0.18, z), "gold" if int(z) % 2 else "dark")
    # Iconic outstretched Thunderbird wings on central pole
    box((5.2, 0.24, 0.88), (0, 0, 7.25), "red")
    box((4.4, 0.28, 0.35), (0, 0.05, 7.52), "white")


def _nazca():
    # Nazca Lines (Peru): sun-baked desert plateau incised with crisp white Hummingbird geoglyph!
    box((18.0, 12.0, 0.18), (0, 0, 0.09), "sand")
    # Stylized Nazca Hummingbird geoglyph lines
    box((7.2, 0.32, 0.14), (2.2, 0, 0.24), "white")  # Long beak & body
    uv_sphere(1.2, (-1.2, 0, 0.24), "white", scale=(1.4, 0.85, 0.12), segments=14)
    for sy in (-1, 1):
        box((2.4, 4.6, 0.14), (-1.4, sy * 2.8, 0.24), "white", rot=(0, 0, sy * 0.35))
        box((3.2, 0.32, 0.14), (-4.2, sy * 1.1, 0.24), "white", rot=(0, 0, sy * 0.28))


def _capitol():
    # U.S. Capitol (Washington D.C.): symmetrical white neoclassical Senate & House wings
    # + grand peristyle drum & iconic ribbed white cast-iron dome + cupola!
    box((16.0, 4.8, 2.15), (0, 0, 1.08), "white")
    for sx in (-6.2, 6.2):
        box((3.8, 6.0, 2.35), (sx, 0, 1.18), "white")
    # Central pedimented portico
    box((4.2, 5.8, 2.35), (0, 0.4, 1.18), "white")
    cyl(2.2, 0.15, 0.72, (0, 3.25, 2.72), "white", verts=3, rot=(math.pi / 2, 0, 0))
    # Tiered colonnaded rotunda drum + ribbed white dome + lantern cupola
    cyl(2.05, 2.05, 1.35, (0, 0, 2.95), "white", verts=20)
    uv_sphere(1.88, (0, 0, 3.72), "white", scale=(1.0, 1.0, 1.18), segments=22)
    cyl(0.45, 0.38, 0.95, (0, 0, 6.05), "white", verts=12)
    cyl(0.14, 0.04, 0.55, (0, 0, 6.72), "gold", verts=8)


def _washington():
    # Washington Monument (Washington D.C.): true tapered marble obelisk with 55-deg
    # pyramidion cap & encircling ring of flags!
    box((3.0, 3.0, 0.35), (0, 0, 0.18), "stone")
    cyl(1.12, 0.72, 9.8, (0, 0, 5.25), "white", verts=4, rot=(0, 0, math.pi / 4))
    cyl(0.72, 0.02, 1.35, (0, 0, 10.82), "white", verts=4, rot=(0, 0, math.pi / 4))


def _hawaii():
    # Hawaii Kilauea Volcano: dark basalt volcanic caldera cone with glowing molten-red
    # lava crater & fiery lava rivers down the flanks!
    cyl(6.2, 2.1, 11.6, (0, 0, 5.8), "rock", verts=14)
    cyl(1.85, 1.65, 0.45, (0, 0, 11.65), "red", verts=14)
    # Molten lava rivers streaming down slopes
    for ang in (0.4, 2.2, 4.5):
        box((0.45, 5.2, 0.32), (math.cos(ang) * 3.4, math.sin(ang) * 3.4, 6.2), "red", rot=(1.15, 0, ang - math.pi / 2))


def _brasilia():
    # National Congress of Brazil (Oscar Niemeyer): sweeping marble esplanade with dark-glass
    # podium colonnade + ribbed convex Senate dome + hollow concave Deputies bowl + twin H-towers!
    box((11.4, 7.0, 0.22), (0, 0, 0.11), "stone")
    box((10.4, 6.0, 1.15), (0, 0, 0.78), "glass")
    box((10.8, 6.4, 0.24), (0, 0, 1.42), "marble")
    # Modernist exterior pilotis columns along the esplanade
    for px in (-4.8, -3.2, -1.6, 0.0, 1.6, 3.2, 4.8):
        box((0.18, 0.22, 1.18), (px, 3.08, 0.78), "white")
    # Sweeping ceremonial entrance ramp
    box((2.4, 2.2, 0.18), (0, 4.1, 0.72), "marble", rot=(0.45, 0, 0))
    # Convex Federal Senate dome (smooth white marble shell)
    uv_sphere(1.75, (-2.65, 0.55, 1.54), "marble", scale=(1.0, 1.0, 0.66), segments=24)
    # Concave Chamber of Deputies bowl (inverted chalice with recessed interior)
    cyl(1.18, 2.25, 1.22, (2.65, 0.55, 2.15), "marble", verts=24)
    cyl(1.95, 1.95, 0.08, (2.65, 0.55, 2.74), "glass", verts=24)
    # Twin slender H-shaped modernist skyscraper towers with horizontal floor louvers & skybridge
    for sx in (-1.22, 1.22):
        box((1.42, 0.72, 10.2), (sx, -1.85, 5.4), "glass")
        for fl in range(1, 11):
            box((1.48, 0.78, 0.12), (sx, -1.85, 1.2 + fl * 0.92), "white")
        for ex in (-0.68, 0.68):
            box((0.14, 0.78, 10.2), (sx + ex, -1.85, 5.4), "marble")
    box((1.35, 0.52, 0.75), (0, -1.85, 5.95), "glass")
    box((1.40, 0.58, 0.14), (0, -1.85, 6.34), "marble")


def _olmec():
    # Olmec Colossal Basalt Head (Mexico): sculpted basalt monolith on stone plinth with
    # helmet band, earspools, heavy brow ridge, almond eyes, broad nose & carved thick lips!
    box((2.4, 2.4, 0.28), (0, 0, 0.14), "stone")
    uv_sphere(1.30, (0, 0, 1.56), "rock", scale=(0.96, 0.94, 1.14), segments=20)
    uv_sphere(1.34, (0, -0.04, 2.02), "stone", scale=(1.03, 0.98, 0.66), segments=18)
    cyl(1.32, 1.32, 0.24, (0, -0.02, 1.98), "stone", verts=20)
    for sx in (-1.18, 1.18):
        cyl(0.24, 0.24, 0.32, (sx, 0.15, 1.35), "stone", verts=12, rot=(0, math.pi / 2, 0))
    box((1.18, 0.26, 0.20), (0, 1.06, 1.80), "rock")
    for sx in (-0.38, 0.38):
        uv_sphere(0.18, (sx, 1.10, 1.62), "stone", scale=(1.35, 0.65, 0.72), segments=10)
    box((0.54, 0.34, 0.38), (0, 1.18, 1.44), "rock")
    box((0.82, 0.28, 0.28), (0, 1.14, 1.02), "rock")


def _pueblo():
    # Taos Pueblo (New Mexico): multi-tiered warm adobe terraces with protruding cedar viga
    # beams, recessed blue-framed doors/windows, horno bread oven & real multi-rung ladders!
    box((6.8, 5.4, 0.16), (0, 0, 0.08), "stone")
    tiers = [
        ((6.2, 5.0, 1.55), (0.0, 0.0, 0.85)),
        ((4.4, 3.6, 1.38), (-0.45, -0.42, 2.30)),
        ((2.6, 2.4, 1.22), (-0.72, -0.68, 3.58)),
    ]
    for (w, d, h), (tx, ty, tz) in tiers:
        box((w, d, h), (tx, ty, tz), "sand")
        # Raised adobe parapet rim
        box((w + 0.08, d + 0.08, 0.16), (tx, ty, tz + h / 2 + 0.06), "sand")
        # Protruding dark cedar viga roof beams along front facade
        nv = max(3, int(w))
        for k in range(nv):
            vx = tx - w * 0.40 + k * (w * 0.80 / max(1, nv - 1))
            cyl(0.055, 0.055, 0.55, (vx, ty + d / 2 + 0.12, tz + h * 0.36), "dark", verts=8, rot=(math.pi / 2, 0, 0))
        # Recessed turquoise-blue painted adobe door & window
        box((0.68, 0.12, 1.02), (tx - 0.35, ty + d / 2 + 0.02, tz - h / 2 + 0.52), "blue")
        box((0.52, 0.14, 0.88), (tx - 0.35, ty + d / 2 + 0.03, tz - h / 2 + 0.48), "dark")
        box((0.46, 0.12, 0.42), (tx + w * 0.24, ty + d / 2 + 0.02, tz + 0.08), "blue")
    # Traditional domed adobe horno bread oven in courtyard
    uv_sphere(0.62, (2.3, 2.2, 0.52), "sand", scale=(1.0, 1.0, 1.15), segments=14)
    box((0.28, 0.22, 0.32), (2.3, 2.75, 0.32), "dark")
    # Real 2-rail multi-rung wooden ladders leaning between terraces
    for lx, ly, lz, lh in ((1.35, 2.68, 1.02, 1.95), (0.65, 1.55, 2.42, 1.72)):
        for rx in (-0.22, 0.22):
            cyl(0.035, 0.035, lh, (lx + rx, ly, lz), "dark", verts=6, rot=(-0.28, 0, 0))
        for r in range(6):
            rz = lz - lh * 0.38 + r * (lh * 0.15)
            ry = ly + (rz - lz) * 0.28
            cyl(0.025, 0.025, 0.48, (lx, ry, rz), "dark", verts=6, rot=(0, math.pi / 2, 0))


def _lacastle():
    # Sleeping Beauty Castle (Disneyland LA): stone moat bridge + pink/cream medieval
    # walls + clustered fairy-tale blue-coned turrets with golden spire finials!
    box((8.2, 5.4, 0.35), (0, 0, 0.18), "water")
    box((7.2, 4.4, 3.4), (0, -0.2, 1.9), "sand")
    box((1.8, 3.2, 1.9), (0, 1.4, 1.15), "dark")
    # Clustered fairy-tale turrets with bright blue conical roofs & gold finials
    turrets = [(-3.0, 1.4, 5.6, 0.78, 2.4), (3.0, 1.4, 5.6, 0.78, 2.4),
               (-1.8, -1.2, 6.8, 0.85, 2.8), (1.8, -1.2, 6.8, 0.85, 2.8),
               (0.0, -0.4, 8.2, 1.05, 3.4)]
    for tx, ty, th, tr, ch in turrets:
        cyl(tr, tr * 0.92, th, (tx, ty, th / 2 + 0.2), "white", verts=14)
        cyl(tr * 1.18, 0.04, ch, (tx, ty, th + ch / 2 + 0.2), "water", verts=14)
        cyl(0.08, 0.02, 0.65, (tx, ty, th + ch + 0.45), "gold", verts=6)


def _warriors():
    # Tula Atlantean Toltec Warriors (Mexico): stepped pyramid platform + row of 4 solemn
    # carved basalt Toltec warrior pillars with feathered headdresses & chest plates!
    box((7.2, 3.4, 0.65), (0, 0, 0.32), "stone")
    for x in (-2.25, -0.75, 0.75, 2.25):
        box((0.68, 0.58, 1.45), (x, 0, 1.38), "rock")
        box((0.72, 0.62, 0.58), (x, 0, 2.38), "stone")
        box((0.82, 0.68, 0.36), (x, 0, 2.82), "sand")


def _uluru():
    # Uluru / Ayers Rock (Australia): unmistakable colossal red-ochre sandstone monolith
    # with steep fluted vertical ribs & flat wind-sculpted plateau summit!
    cyl(15.6, 11.2, 12.6, (0, 0, 6.3), "brick", verts=18)
    # Sculpted vertical rib buttresses around perimeter
    for k in range(10):
        a = k * math.tau / 10.0
        cyl(2.6, 1.8, 11.8, (math.cos(a) * 11.8, math.sin(a) * 9.2, 5.9), "brick", verts=8)


def _maori():
    # Maori Wharenui Meeting House (New Zealand): raised carved porch, patterned timber wall,
    # steep red-ochre carved bargeboards (maihi), poupou posts & golden tekoteko apex figure!
    box((9.2, 6.2, 0.28), (0, -0.1, 0.14), "stone")
    box((8.4, 4.6, 1.95), (0, -0.55, 1.25), "brick")
    # Recessed porch facade with carved doorway & window
    box((1.15, 0.18, 1.55), (-1.2, 1.78, 1.05), "dark")
    box((1.35, 0.18, 0.95), (1.35, 1.78, 1.15), "dark")
    # Carved porch columns (amo) & central ridge post (pou tokomanawa)
    for px in (-4.1, -2.1, 0.0, 2.1, 4.1):
        box((0.26, 0.26, 2.15 if px != 0 else 3.55), (px, 2.52, 1.35 if px != 0 else 2.05), "red")
    # Pitched dark timber roof + ornate red-and-gold carved bargeboards (maihi)
    cyl(3.35, 0.15, 9.0, (0, -0.1, 2.85), "dark", verts=3, rot=(0, math.pi / 2, 0))
    box((4.8, 0.24, 0.34), (-2.15, 2.62, 2.95), "red", rot=(0, -0.58, 0))
    box((4.8, 0.24, 0.34), (2.15, 2.62, 2.95), "red", rot=(0, 0.58, 0))
    uv_sphere(0.34, (0, 2.65, 4.05), "gold", scale=(0.85, 0.85, 1.25), segments=12)


# ── WORLD PLAZA, INTERNATIONAL STREET & SCULPTURE GARDEN (13) ───────────────

def _relief():
    # World Culture Bas-Relief Wall (36m): monumental segmented classical stone wall
    # with pilasters, carved relief panels & molded cornice!
    box((36.0, 1.35, 5.6), (0, 0, 2.8), "sand")
    box((36.4, 1.65, 0.45), (0, 0, 5.82), "stone")
    for x in range(-16, 17, 4):
        box((0.55, 1.65, 5.8), (x, 0, 2.9), "stone")
        if x < 16:
            uv_sphere(0.95, (x + 2.0, 0.72, 3.0), "gold", scale=(1.1, 0.18, 1.1), segments=12)


def _mapfountain():
    # World Map Fountain: stepped granite basin rim + turquoise water + sculpted golden
    # continent reliefs + 3-tier marble & bronze central splashing fountain!
    cyl(7.3, 7.5, 0.28, (0, 0, 0.14), "stone", verts=36)
    cyl(6.95, 7.1, 0.42, (0, 0, 0.44), "marble", verts=36)
    cyl(6.45, 6.45, 0.56, (0, 0, 0.36), "water", verts=36)
    # Perimeter ornamental bronze fountain nozzles
    for k in range(12):
        a = k * math.tau / 12.0
        cyl(0.08, 0.04, 0.55, (math.cos(a) * 5.8, math.sin(a) * 5.8, 0.85), "water", verts=8, rot=(math.sin(a) * 0.45, -math.cos(a) * 0.45, 0))
    # Sculpted golden stylized world continents
    for cx, cy, sx, sy in (
        (-3.2, 1.5, 2.1, 1.4), (-2.1, -1.7, 1.3, 2.1),
        (0.4, 1.8, 1.5, 1.1), (2.4, 1.4, 2.8, 1.6),
        (1.1, -1.1, 1.7, 2.0), (4.3, -2.1, 1.5, 1.1),
    ):
        box((sx, sy, 0.18), (cx, cy, 0.70), "gold")
    # 3-tier classical central water fountain column & cascading bowls
    cyl(1.15, 0.85, 0.85, (0, 0, 0.95), "marble", verts=18)
    cyl(1.45, 0.65, 0.26, (0, 0, 1.45), "marble", verts=20)
    cyl(0.55, 0.42, 0.72, (0, 0, 1.90), "marble", verts=16)
    cyl(0.95, 0.42, 0.22, (0, 0, 2.32), "marble", verts=18)
    cyl(0.24, 0.06, 1.45, (0, 0, 3.05), "water", verts=12)


def _islamst():
    # Islamic Street Pavilion: stepped terrace, 5 Moorish pointed-arch colonnades, twin
    # slender minarets with balconies, crenellated parapet & ribbed turquoise onion dome!
    box((15.2, 6.4, 0.32), (0, 0, 0.16), "stone")
    box((14.0, 5.2, 4.15), (0, 0, 2.38), "sand")
    # 5 recessed Moorish portals with slender marble columns & golden arch caps
    for ax in (-5.0, -2.5, 0.0, 2.5, 5.0):
        box((1.55, 0.42, 2.55), (ax, 2.52, 1.60), "dark")
        uv_sphere(0.82, (ax, 2.58, 2.85), "blue", scale=(1.0, 0.22, 0.85), segments=12)
        for sx in (-0.92, 0.92):
            cyl(0.10, 0.11, 2.85, (ax + sx, 2.75, 1.72), "marble", verts=10)
    # Ornamental stepped crenellated parapet along roof edge
    for cx in (-6.4, -4.8, -3.2, -1.6, 0.0, 1.6, 3.2, 4.8, 6.4):
        box((0.72, 0.32, 0.45), (cx, 2.55, 4.68), "sand")
    # Octagonal windowed drum + ribbed turquoise onion dome + golden crescent spire
    cyl(2.15, 2.15, 1.05, (0, 0, 4.98), "marble", verts=8)
    uv_sphere(2.22, (0, 0, 5.85), "water", scale=(1.0, 1.0, 1.18), segments=20)
    cyl(0.10, 0.03, 1.15, (0, 0, 8.45), "gold", verts=8)
    # Twin slender corner minarets with balconies & turquoise caps
    for mx in (-6.5, 6.5):
        cyl(0.58, 0.44, 7.6, (mx, 1.8, 4.12), "sand", verts=14)
        cyl(0.76, 0.72, 0.24, (mx, 1.8, 6.85), "marble", verts=14)
        uv_sphere(0.50, (mx, 1.8, 8.15), "water", scale=(1.0, 1.0, 1.25), segments=12)
        cyl(0.06, 0.02, 0.65, (mx, 1.8, 8.95), "gold", verts=6)


def _asiast():
    # Asian Street Pavilion: raised stone terrace, vermilion colonnade, latticed upper
    # gallery, double sweeping dark-tiled Lingnan/Tang eaves & glowing red lanterns!
    box((13.6, 6.4, 0.36), (0, 0, 0.18), "stone")
    box((11.8, 4.8, 2.75), (0, 0, 1.72), "white")
    # Vermilion ground colonnade pillars & recessed wooden storefront portals
    for px in (-5.6, -2.8, 0.0, 2.8, 5.6):
        cyl(0.16, 0.18, 2.85, (px, 2.65, 1.78), "red", verts=12)
        cyl(0.24, 0.26, 0.24, (px, 2.65, 0.44), "stone", verts=12)
    for dx in (-4.2, -1.4, 1.4, 4.2):
        box((1.55, 0.25, 2.05), (dx, 2.42, 1.38), "dark")
    # Lower sweeping tiled roof + red upper gallery with timber balustrade
    cyl(7.6, 5.6, 0.68, (0, 0, 3.42), "dark", verts=4, rot=(0, 0, math.pi / 4))
    box((8.8, 4.0, 1.55), (0, 0, 4.45), "red")
    for wx in (-3.0, -1.0, 1.0, 3.0):
        box((0.92, 0.20, 0.85), (wx, 2.02, 4.55), "gold")
    # Upper sweeping hip-and-gable roof + golden ridge beam + hanging red lanterns
    cyl(5.6, 2.2, 0.88, (0, 0, 5.58), "dark", verts=4, rot=(0, 0, math.pi / 4))
    box((5.2, 0.26, 0.28), (0, 0, 6.08), "gold")
    for lx in (-4.2, -1.4, 1.4, 4.2):
        uv_sphere(0.24, (lx, 2.68, 2.75), "red", scale=(1.0, 1.0, 1.25), segments=10)


def _eurochurch():
    # European Gothic Chapel: buttressed stone nave, recessed stained-glass lancets, ornate
    # circular rose window, steeply pitched terracotta roof & tall Gothic bell-tower spire!
    box((8.2, 5.8, 0.28), (0, 0, 0.14), "stone")
    box((7.4, 4.8, 3.95), (0, 0, 2.25), "sand")
    # Rhythm of Gothic exterior wall buttresses & stained-glass lancet windows
    for bx in (-2.8, -1.4, 0.0, 1.4, 2.8):
        for sy in (-2.52, 2.52):
            box((0.36, 0.42, 3.85), (bx, sy, 2.20), "stone")
        if bx > -2.5:
            for sy in (-2.42, 2.42):
                box((0.55, 0.12, 1.85), (bx - 0.7, sy, 2.45), "blue")
    # Steep pitched terracotta nave roof
    cyl(2.95, 0.15, 7.6, (0, 0, 4.95), "brick", verts=3, rot=(0, math.pi / 2, 0))
    # Front arched portal & ornate circular stained-glass rose window
    box((1.45, 0.35, 2.15), (3.72, 0, 1.35), "dark")
    uv_sphere(0.76, (3.76, 0, 3.25), "gold", scale=(0.14, 1.0, 1.0), segments=18)
    uv_sphere(0.58, (3.79, 0, 3.25), "blue", scale=(0.14, 1.0, 1.0), segments=16)
    # Tall Gothic stone bell tower + open belfry arches + copper spire + golden cross
    box((2.25, 2.25, 6.4), (-2.6, 0, 3.45), "sand")
    box((2.42, 2.42, 0.24), (-2.6, 0, 6.72), "stone")
    for sy in (-1.14, 1.14):
        box((0.85, 0.16, 1.35), (-2.6, sy, 5.75), "dark")
    uv_sphere(0.42, (-1.45, 0, 5.75), "gold", scale=(0.12, 1.0, 1.0), segments=14)
    cyl(1.38, 0.04, 3.4, (-2.6, 0, 8.52), "copper", verts=8)
    cyl(0.05, 0.02, 0.75, (-2.6, 0, 10.55), "gold", verts=6)


def _glassarch():
    # International Street Glass Triumphal Arch: steel-truss glass piers with horizontal
    # structural mullions, vaulted arch portal, glass attic & glowing LED cornice!
    box((10.4, 4.0, 0.24), (0, 0, 0.12), "stone")
    for sx in (-3.1, 3.1):
        box((2.35, 2.45, 7.5), (sx, 0, 3.95), "glass")
        for mz in (1.4, 2.8, 4.2, 5.6, 7.0, 7.72):
            box((2.48, 2.58, 0.18), (sx, 0, mz), "iron")
        for cx in (-1.18, 1.18):
            for cy in (-1.22, 1.22):
                box((0.18, 0.18, 7.6), (sx + cx, cy, 3.95), "iron")
    # Sculpted curved steel-and-glass arch ribs spanning the 3.9m portal
    for k in range(9):
        a = k * math.pi / 8.0
        box((0.45, 2.42, 0.24), (math.cos(a) * 1.95, 0, 5.45 + math.sin(a) * 1.95), "iron", rot=(0, -a + math.pi / 2, 0))
    box((8.8, 2.55, 1.75), (0, 0, 8.65), "glass")
    box((9.1, 2.75, 0.26), (0, 0, 9.60), "iron")
    box((8.6, 2.68, 0.18), (0, 0, 7.78), "led")


def _thinker():
    # Rodin's The Thinker: stepped stone pedestal + rock seat + anatomical seated bronze
    # figure leaning forward, right elbow on left knee, hand cupping chin, bowed head!
    box((1.06, 1.06, 0.54), (0, 0, 0.27), "stone")
    box((0.92, 0.92, 0.10), (0, 0, 0.59), "stone")
    # Sculpted bronze rock boulder seat
    uv_sphere(0.36, (0.0, -0.08, 0.84), "iron", scale=(1.12, 1.05, 0.88), segments=14)
    # Seated pelvis & hunched muscular back/torso
    _limb((0.0, -0.08, 1.02), (0.0, 0.12, 1.38), 0.18, 0.19, "iron")
    uv_sphere(0.19, (0.0, 0.14, 1.40), "iron", scale=(1.28, 0.88, 0.82), segments=12)
    # Both muscular bent legs (thighs forward -> knees -> shins down -> feet on rock)
    for sx in (-0.15, 0.15):
        _limb((sx, -0.02, 1.02), (sx * 1.15, 0.34, 1.06), 0.105, 0.085, "iron")
        _limb((sx * 1.15, 0.34, 1.06), (sx * 0.95, 0.26, 0.66), 0.080, 0.058, "iron")
        box((0.10, 0.20, 0.07), (sx * 0.95, 0.34, 0.66), "iron")
    # Iconic right arm: elbow braced on knee, forearm rising to cup chin!
    _limb((0.20, 0.14, 1.40), (0.06, 0.32, 1.14), 0.065, 0.055, "iron")
    _limb((0.06, 0.32, 1.14), (0.02, 0.26, 1.42), 0.052, 0.042, "iron")
    # Left arm resting across left thigh
    _limb((-0.20, 0.14, 1.40), (-0.24, 0.22, 1.16), 0.065, 0.054, "iron")
    _limb((-0.24, 0.22, 1.16), (-0.18, 0.38, 1.08), 0.050, 0.040, "iron")
    # Bowed brooding head resting chin on right hand
    _sculpted_head((0.0, 0.24, 1.54), 0.135, "iron", yaw=0.0, pitch=0.38)


def _david():
    # Michelangelo's David: molded marble pedestal + contrapposto white Carrara marble
    # male sculpture (weight on right leg, relaxed bent left leg, left hand raised to
    # shoulder with sling, right arm hanging relaxed, curly classical hair)!
    box((0.88, 0.88, 0.62), (0, 0, 0.31), "stone")
    box((0.96, 0.96, 0.10), (0, 0, 0.67), "white")
    # Weight-bearing right leg + relaxed contrapposto left leg
    _limb((0.10, 0.0, 1.46), (0.11, 0.0, 1.08), 0.105, 0.078, "white")
    _limb((0.11, 0.0, 1.08), (0.11, -0.02, 0.74), 0.074, 0.052, "white")
    _limb((-0.11, 0.0, 1.44), (-0.16, 0.08, 1.08), 0.102, 0.076, "white")
    _limb((-0.16, 0.08, 1.08), (-0.18, 0.02, 0.74), 0.072, 0.052, "white")
    # Sculpted marble tree-stump support behind right calf (just like real David!)
    cyl(0.06, 0.08, 0.42, (0.18, -0.08, 0.92), "white", verts=8)
    # Contrapposto pelvis, sculpted ribcage & broad shoulders
    _limb((0.0, 0.0, 1.45), (0.02, 0.02, 1.98), 0.155, 0.175, "white")
    uv_sphere(0.18, (0.02, 0.02, 1.98), "white", scale=(1.32, 0.78, 0.72), segments=12)
    # Right arm relaxed down at side; left arm bent upward to shoulder holding sling
    _limb((0.22, 0.01, 1.98), (0.26, 0.0, 1.66), 0.058, 0.048, "white")
    _limb((0.26, 0.0, 1.66), (0.24, 0.06, 1.38), 0.046, 0.038, "white")
    _limb((-0.20, 0.02, 1.98), (-0.26, 0.04, 1.72), 0.058, 0.048, "white")
    _limb((-0.26, 0.04, 1.72), (-0.16, 0.12, 1.98), 0.046, 0.040, "white")
    # Proud neck & slightly turned classical curly-haired head
    _limb((0.02, 0.02, 2.04), (0.02, 0.02, 2.18), 0.060, 0.056, "white")
    _sculpted_head((0.02, 0.03, 2.32), 0.135, "white", yaw=-0.42, curls=True)


def _venus():
    # Venus de Milo: marble pedestal + pleated classical drapery lower skirt wrapping hips
    # + S-curve contrapposto nude upper torso + iconic asymmetric broken arm stumps + hair bun!
    box((0.64, 0.64, 0.36), (0, 0, 0.18), "stone")
    box((0.70, 0.70, 0.06), (0, 0, 0.39), "white")
    # Pleated classical marble drapery skirt (with vertical fluted folds)
    cyl(0.22, 0.17, 0.56, (0.0, 0.0, 0.70), "white", verts=16)
    for k in range(8):
        a = k * math.tau / 8.0
        cyl(0.035, 0.028, 0.54, (math.cos(a) * 0.18, math.sin(a) * 0.18, 0.70), "white", verts=6)
    # Draped hip roll + graceful S-curve upper torso
    uv_sphere(0.18, (0.01, 0.02, 0.96), "white", scale=(1.08, 0.88, 0.55), segments=12)
    _limb((0.01, 0.01, 0.98), (-0.02, 0.02, 1.26), 0.115, 0.128, "white")
    uv_sphere(0.125, (-0.02, 0.02, 1.26), "white", scale=(1.28, 0.76, 0.68), segments=12)
    # Iconic asymmetric broken upper-arm stumps (left shorter, right slightly lower)
    _limb((0.14, 0.02, 1.26), (0.18, 0.04, 1.12), 0.042, 0.036, "white")
    _limb((-0.16, 0.02, 1.26), (-0.21, 0.02, 1.20), 0.040, 0.034, "white")
    # Graceful neck & classical Greek head with chignon bun
    _limb((-0.02, 0.02, 1.30), (-0.02, 0.02, 1.39), 0.042, 0.038, "white")
    _sculpted_head((-0.02, 0.03, 1.48), 0.092, "white", yaw=0.18, bun=True)


def _slave():
    # Michelangelo's Dying Slave: rough-hewn marble base + serpentine twisting figure,
    # left arm raised bent behind tilted head, right hand resting on chest!
    box((0.74, 0.74, 0.48), (0, 0, 0.24), "stone")
    box((0.80, 0.80, 0.08), (0, 0, 0.52), "white")
    # Twisting contrapposto legs
    _limb((-0.08, 0.0, 1.22), (-0.11, 0.06, 0.90), 0.095, 0.072, "white")
    _limb((-0.11, 0.06, 0.90), (-0.08, 0.02, 0.58), 0.068, 0.048, "white")
    _limb((0.09, 0.0, 1.20), (0.14, -0.02, 0.88), 0.092, 0.070, "white")
    _limb((0.14, -0.02, 0.88), (0.12, -0.06, 0.58), 0.066, 0.048, "white")
    # Arching serpentine torso + marble chest binding strap
    _limb((0.0, 0.0, 1.22), (0.04, -0.03, 1.68), 0.14, 0.16, "white")
    box((0.30, 0.24, 0.06), (0.03, -0.01, 1.54), "stone", rot=(0, 0.22, 0))
    # Left arm raised behind head; right arm folded across chest
    _limb((-0.16, -0.02, 1.68), (-0.22, -0.02, 1.94), 0.050, 0.042, "white")
    _limb((-0.22, -0.02, 1.94), (-0.04, -0.04, 2.04), 0.040, 0.034, "white")
    _limb((0.18, -0.02, 1.66), (0.20, 0.06, 1.46), 0.050, 0.042, "white")
    _limb((0.20, 0.06, 1.46), (0.06, 0.14, 1.54), 0.040, 0.034, "white")
    # Tilted languid head in repose
    _limb((0.04, -0.03, 1.73), (0.06, -0.04, 1.84), 0.052, 0.048, "white")
    _sculpted_head((0.08, -0.04, 1.94), 0.118, "white", yaw=0.25, pitch=-0.28, curls=True)


def _colonnade():
    # World Plaza 108-column circular colonnade surrounding the Global Stage
    radius = 41.0
    for i in range(108):
        ang = i / 108 * math.pi * 2
        x, y = math.cos(ang) * radius, math.sin(ang) * radius
        cyl(0.28, 0.24, 7.6, (x, y, 3.8), "white", verts=8)
    for i in range(36):
        a1 = i / 36 * math.pi * 2
        a2 = (i + 1) / 36 * math.pi * 2
        mx = (math.cos(a1) + math.cos(a2)) * 0.5 * radius
        my = (math.sin(a1) + math.sin(a2)) * 0.5 * radius
        yaw = math.atan2(math.sin(a2) - math.sin(a1), math.cos(a2) - math.cos(a1))
        seg = 2 * radius * math.sin(math.pi / 36)
        box((seg, 1.1, 0.85), (mx, my, 8.05), "white", rot=(0, 0, yaw))


def _alcazar():
    # Alcazar of Segovia (Spain): dramatic ship-prow stone fortress perched on rocky crag,
    # rectangular Tower of John II + signature clustered blue-gray conical slate spires!
    cyl(5.2, 3.6, 2.8, (0, 0, 1.4), "rock", verts=10)
    # Ship-prow medieval castle hull
    box((9.2, 4.6, 3.8), (0, 0, 4.5), "sand")
    cyl(2.6, 0.4, 3.6, (5.4, 0, 4.5), "sand", verts=4, rot=(0, math.pi / 2, 0))
    # Rectangular Tower of John II + clustered conical slate spires (sombreros de pizarra)
    box((2.6, 2.6, 6.2), (-3.2, 0, 5.8), "sand")
    for tx, ty, th, tr, ch in (
        (-3.2, 0, 8.6, 0.95, 2.6),
        (-4.3, 1.1, 7.2, 0.45, 1.8),
        (-4.3, -1.1, 7.2, 0.45, 1.8),
        (4.8, 0, 7.2, 0.88, 2.8),
        (1.2, 2.2, 6.4, 0.58, 2.1),
        (1.2, -2.2, 6.4, 0.58, 2.1),
    ):
        cyl(tr, tr * 0.92, th, (tx, ty, th / 2), "sand", verts=12)
        cyl(tr * 1.18, 0.04, ch, (tx, ty, th + ch / 2), "dark", verts=12)


def _strauss():
    # Johann Strauss Memorial Pavilion (Vienna Stadtpark): curved white neoclassical marble
    # relief arch framing the iconic golden violin-playing Strauss statue!
    cyl(4.0, 4.2, 0.45, (0, 0, 0.22), "stone", verts=20)
    # Semicircular marble colonnade arch behind statue
    for i in range(7):
        ang = math.radians(-60 + i * 20)
        cyl(0.18, 0.18, 3.4, (math.sin(ang) * 3.1, -math.cos(ang) * 3.1, 2.15), "white", verts=10)
    # Curved white marble arch cornice
    for i in range(6):
        a1 = math.radians(-60 + i * 20)
        a2 = math.radians(-60 + (i + 1) * 20)
        mx = (math.sin(a1) + math.sin(a2)) * 1.55
        my = -(math.cos(a1) + math.cos(a2)) * 1.55
        box((1.25, 0.65, 0.55), (mx, my, 4.05), "white", rot=(0, 0, (a1 + a2) * 0.5))
    # Central marble plinth & golden Johann Strauss violin-playing statue
    box((0.95, 0.95, 1.45), (0, 0.3, 1.15), "white")
    # Golden standing coat-tail figure + legs
    _limb((-0.11, 0.3, 2.42), (-0.12, 0.3, 1.92), 0.085, 0.060, "gold")
    _limb((0.11, 0.3, 2.42), (0.13, 0.34, 1.92), 0.085, 0.060, "gold")
    cyl(0.24, 0.16, 0.55, (0, 0.28, 2.38), "gold", verts=14)
    _limb((0, 0.3, 2.48), (0, 0.3, 3.05), 0.16, 0.18, "gold")
    # Left arm holding golden violin at chin; right arm drawing golden bow!
    _limb((-0.20, 0.3, 3.04), (-0.26, 0.48, 2.98), 0.052, 0.042, "gold")
    _limb((-0.26, 0.48, 2.98), (-0.16, 0.66, 3.12), 0.042, 0.036, "gold")
    uv_sphere(0.12, (-0.14, 0.56, 3.12), "gold", scale=(0.65, 1.65, 0.38), segments=10)  # Violin body
    _limb((0.20, 0.3, 3.04), (0.34, 0.44, 2.90), 0.052, 0.042, "gold")
    _limb((0.34, 0.44, 2.90), (0.10, 0.62, 3.06), 0.042, 0.036, "gold")
    box((0.68, 0.025, 0.025), (0.04, 0.64, 3.10), "gold", rot=(0, 0.18, 0.25))  # Violin bow
    _sculpted_head((0, 0.32, 3.28), 0.135, "gold", yaw=-0.18, curls=True)


def _tulip():
    # Dutch Tulip Fields (Keukenhof style): manicured garden walkway + 6 timber-bordered
    # raised garden beds filled with 144 real 3D blooming tulips (stems, angled leaves &
    # cupped red/gold/white/blue-violet blossoms) + charming white Dutch wooden garden fence!
    box((16.8, 9.2, 0.10), (0, 0, 0.05), "sand")
    # Charming white Dutch wooden fence posts & rails along front and back
    for fx in (-8.0, -5.3, -2.6, 0.0, 2.6, 5.3, 8.0):
        for fy in (-4.4, 4.4):
            box((0.14, 0.14, 0.72), (fx, fy, 0.40), "white")
    for fy in (-4.4, 4.4):
        box((16.2, 0.08, 0.09), (0, fy, 0.62), "white")
        box((16.2, 0.08, 0.09), (0, fy, 0.34), "white")

    colors = ("red", "gold", "white", "red", "gold", "red")
    for idx, bx in enumerate((-6.2, -3.7, -1.2, 1.2, 3.7, 6.2)):
        # Timber-bordered raised planter bed + lush green foliage base
        box((2.05, 7.2, 0.22), (bx, 0, 0.16), "dark")
        box((1.88, 7.0, 0.24), (bx, 0, 0.19), "green")
        col_mat = colors[idx]
        # 24 sculpted 3D tulips per bed (3 columns x 8 rows = 144 3D blooming tulips!)
        for r in range(8):
            ty = -3.15 + r * 0.90
            for c in range(3):
                tx = bx - 0.56 + c * 0.56 + ((r % 2) - 0.5) * 0.12
                # Slender green stem + angled green leaf + crisp 6-petal cupped 3D tulip blossom
                cyl(0.030, 0.022, 0.50, (tx, ty, 0.52), "green", verts=5)
                box((0.08, 0.24, 0.035), (tx + 0.08, ty, 0.44), "green", rot=(0.45, 0.35, 0.3))
                cyl(0.055, 0.145, 0.25, (tx, ty, 0.84), col_mat, verts=6)


EXTRA_SITES = [
    ("sz-wow-katsura", "桂离宫", 284.0, 46.0, _katsura),
    ("sz-wow-horyuji", "法隆寺", 236.0, 18.0, _horyuji),
    ("sz-wow-ordinary", "普通门", 312.0, 66.0, _ordinary),
    ("sz-wow-emerald", "玉佛寺", 248.0, 26.0, _emerald),
    ("sz-wow-sanchi", "桑奇大塔", 240.0, 62.0, _sanchi),
    ("sz-wow-kandariya", "湿婆神庙", 236.0, 38.0, _kandariya),
    ("sz-wow-bodhi", "摩诃菩提寺", 268.0, 94.0, _bodhi),
    ("sz-wow-suntemple", "太阳神庙", 284.0, 18.0, _suntemple),
    ("sz-wow-karla", "卡拉石窟", 280.0, 82.0, _karla),
    ("sz-wow-bhaja", "巴贾石窟", 320.0, 82.0, _bhaja),
    ("sz-wow-onepillar", "一柱寺", 268.0, 46.0, _onepillar),
    ("sz-wow-xieng", "香通寺", 268.0, 10.0, _xieng),
    ("sz-wow-swayambhu", "斯瓦扬布纳特", 252.0, 10.0, _swayambhu),
    ("sz-wow-keklok", "极乐寺", 228.0, 50.0, _keklok),
    ("sz-wow-kuwait", "科威特塔", 304.0, 82.0, _kuwait),
    ("sz-wow-samarra", "螺旋塔", 276.0, -6.0, _samarra),
    ("sz-wow-ishtar", "伊什塔尔门", 268.0, 30.0, _ishtar),
    ("sz-wow-sophia", "圣索菲亚", 252.0, 46.0, _sophia),
    ("sz-wow-gyeongbok", "景福宫", 292.0, 66.0, _gyeongbok),
    ("sz-wow-ruwan", "白佛塔", 292.0, 2.0, _ruwan),
    ("sz-wow-isfahan", "伊斯法罕清真寺", 268.0, 62.0, _isfahan),
    ("sz-wow-coffeepot", "咖啡壶", 304.0, -6.0, _coffeepot),
    ("sz-wow-village", "东南亚水乡", 308.0, 46.0, _village),
    ("sz-wow-stepwell", "圣井", 328.0, 42.0, _stepwell),
    ("sz-wow-gard", "加尔桥", -54.0, -32.0, _gard),
    ("sz-wow-stmark", "圣马可广场", -74.0, -64.0, _stmark),
    ("sz-wow-alhambra", "狮子庭院", -30.0, -36.0, _alhambra),
    ("sz-wow-guell", "奎尔公园", -14.0, -48.0, _guell),
    ("sz-wow-parliament", "英国国会大厦", -66.0, -8.0, _parliament),
    ("sz-wow-uffington", "白马山", -54.0, -56.0, _uffington),
    ("sz-wow-maze", "迷津", -90.0, -20.0, _maze),
    ("sz-wow-kizhi", "木教堂", -90.0, -56.0, _kizhi),
    ("sz-wow-aurora", "阿芙乐尔号", -30.0, -60.0, _aurora),
    ("sz-wow-fourfountain", "四大洲喷泉", -34.0, 8.0, _fourfountain),
    ("sz-wow-steps", "西班牙大台阶", -54.0, 12.0, _steps),
    ("sz-wow-trajan", "图拉真柱", -22.0, -20.0, _trajan),
    ("sz-wow-signoria", "佛罗伦萨市政厅", -98.0, -40.0, _signoria),
    ("sz-wow-mermaid", "美人鱼", -54.0, -72.0, _mermaid),
    ("sz-wow-swan", "新天鹅堡", -86.0, 4.0, _swan),
    ("sz-wow-liongate", "狮子门", -14.0, -28.0, _liongate),
    ("sz-wow-redsquare", "红场", -38.0, -12.0, _redsquare),
    ("sz-wow-karnak", "卡纳克神庙", -206.0, 280.0, _karnak),
    ("sz-wow-ivory", "象牙门", -226.0, 276.0, _ivory),
    ("sz-wow-mara", "马赛马拉", -182.0, 264.0, _mara),
    ("sz-wow-bridal", "新娘面纱瀑布", -182.0, 240.0, _bridal),
    ("sz-wow-pentagon", "五角大楼", 52.0, 264.0, _pentagon),
    ("sz-wow-jefferson", "杰斐逊纪念堂", 48.0, 228.0, _jefferson),
    ("sz-wow-manhattan", "曼哈顿", 36.0, 244.0, _manhattan),
    ("sz-wow-totem", "图腾柱", 64.0, 280.0, _totem),
    ("sz-wow-nazca", "纳斯卡线条", 28.0, 268.0, _nazca),
    ("sz-wow-capitol", "国会大厦", 0.0, 272.0, _capitol),
    ("sz-wow-washington", "华盛顿纪念碑", -16.0, 264.0, _washington),
    ("sz-wow-hawaii", "夏威夷火山", 12.0, 236.0, _hawaii),
    ("sz-wow-brasilia", "巴西利亚议会", -4.0, 248.0, _brasilia),
    ("sz-wow-olmec", "巨石头像", -8.0, 288.0, _olmec),
    ("sz-wow-pueblo", "印第安民居", 60.0, 244.0, _pueblo),
    ("sz-wow-lacastle", "洛杉矶乐园城堡", 48.0, 284.0, _lacastle),
    ("sz-wow-warriors", "凝神武士", 28.0, 224.0, _warriors),
    ("sz-wow-uluru", "乌卢鲁", 226.0, 246.0, _uluru),
    ("sz-wow-maori", "毛利民居", 206.0, 226.0, _maori),
    ("sz-wow-relief", "世界文化浮雕墙", 44.0, -190.0, _relief),
    ("sz-wow-mapfountain", "世界地图喷泉", 68.0, -214.0, _mapfountain),
    ("sz-wow-islamst", "伊斯兰风街", 76.0, -178.0, _islamst),
    ("sz-wow-asiast", "亚风街", 60.0, -162.0, _asiast),
    ("sz-wow-eurochurch", "欧风街教堂", 32.0, -162.0, _eurochurch),
    ("sz-wow-glassarch", "玻璃凯旋门", 24.0, -214.0, _glassarch),
    ("sz-wow-thinker", "思想者", 168.0, 20.0, _thinker),
    ("sz-wow-david", "大卫", 176.0, 12.0, _david),
    ("sz-wow-venus", "维纳斯", 176.0, 28.0, _venus),
    ("sz-wow-slave", "被缚的奴隶", 160.0, 12.0, _slave),
    ("sz-wow-tulip", "郁金香田", -78.0, -40.0, _tulip),
    ("sz-wow-colonnade", "世界广场廊柱", 30.0, -70.0, _colonnade),
    ("sz-wow-alcazar", "阿卡萨堡", -150.0, -120.0, _alcazar),
    ("sz-wow-strauss", "施特劳斯音乐广场", 140.0, -40.0, _strauss),
]
