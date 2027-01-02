# 地铁、车库与机动车通道浏览器复测

## 扶梯和出站

- 坪洲 A 口依据[深圳交通百科的改建记录](https://sztrans.huijiwiki.com/wiki/%E5%9D%AA%E6%B4%B2%E7%AB%99)表现大仟里南侧下沉广场、B1 站厅和 B2 站台。入口净宽按游戏通行需要定为 10 米。沿站厅右侧通道到尽头按 E 进 B1，在连通处再按 E 可返回未付费区。回到地铁时闸机关闭。[旧入口](access/old.jpg) · [新入口](access/pingzhou-front.jpg) · [下行](access/pingzhou-stairs.jpg) · [商场入口](access/mall-door.jpg) · [B1](access/mall.jpg) · [返回站厅](access/mall-return.jpg) · [回到街面](access/mall-out.jpg)
- [塘尾站](https://zh.wikipedia.org/wiki/%E5%A1%98%E5%B0%BE%E7%AB%99)按地面进站、上行至站厅、再上行至站台的层次处理。镜头碰到斜顶或灯带前缩短距离，顺着扶梯直走时轻微对齐踏板，防止卡在第一根立柱。[旧画面](access/old-camera.jpg) · [上行](access/tangwei-stairs.jpg) · [返回](access/tangwei-return.jpg) · [出站](access/tangwei-exit.jpg)
- [坪洲 2,291 帧](access/pingzhou.csv)和[塘尾 1,849 帧](access/tangwei.csv)记录从街面进站再返回的连续坐标。坪洲[上行扶梯](access/belt.jpg)松开方向键 3.5 秒，角色升高约 1.25 米。两处出站首帧角色根节点均在街面。记录中的 2048 米是独立室内场景的坐标原点。坡度、净宽、室内标高和商场布局均为游戏建模值。街面与室内仍需切换场景。
- 改为在出口平台全宽触发返回，保留尽头阻挡。在地面可承托且落脚空间足够后切换，首帧同步角色和镜头。跨站时提前准备目的站地面、远景地形和门廊碰撞。金钟站曾被[旧远景](access/stale-horizon.jpg)遮挡，复测见下表。

## 11 城到站抽测

运行本地开发服后，在仓库根目录运行 `node scripts/browser_station_exits.mjs`。可用 `ONLY=hk,mo` 复测部分区域。独立 Chrome 配置，1200 × 780，至臻，开发入口发起免费测试乘车并跳过行程中段。到站后按住 W，从站台经站厅走上或走下楼梯回街面。检查站名、距入口 7 米内、出站首帧脚底、落差、相机与角色的高度差、俯仰以及浏览器错误。每城测一个方向，含城际铁路。未覆盖全部出入口、完整购票流程或长时性能。

| 区域 | 路线 | 游戏内最近入口 | 距离 | 验收资料 |
| --- | --- | --- | ---: | --- |
| 香港 | 海洋公園 → 金鐘 | 金鐘站 · 荃灣綫 · D口 | 3.91 m | [站台](access/routes/hk-platform.jpg) · [街面](access/routes/hk-street.jpg) · [记录](access/routes/hk.json) |
| 澳门 | 蓮花 → 橫琴 | 橫琴站 · 橫琴線 · 模拟入口 | 3.90 m | [站台](access/routes/mo-platform.jpg) · [街面](access/routes/mo-street.jpg) · [记录](access/routes/mo.json) |
| 深圳 | 国贸 → 罗湖 | 罗湖站 · D口 | 3.92 m | [站台](access/routes/sz-platform.jpg) · [街面](access/routes/sz-street.jpg) · [记录](access/routes/sz.json) |
| 广州 | 五山 → 天河客运站 | 天河客运站 · 广州地铁3号线 | 3.92 m | [站台](access/routes/gz-platform.jpg) · [街面](access/routes/gz-street.jpg) · [记录](access/routes/gz.json) |
| 东莞 | 东莞火车站 → 茶山 | 茶山站 · 东莞轨道交通2号线 · B口 | 3.90 m | [站台](access/routes/dg-platform.jpg) · [街面](access/routes/dg-street.jpg) · [记录](access/routes/dg.json) |
| 佛山 | 千灯湖 → 金融高新区 | 金融高新区站 · 广州地铁GF号线 · A口 | 3.90 m | [站台](access/routes/fs-platform.jpg) · [街面](access/routes/fs-street.jpg) · [记录](access/routes/fs.json) |
| 惠州 | 云山 → 西湖东 | 西湖东站 · 广惠城际 · A口 | 3.90 m | [站台](access/routes/hz-platform.jpg) · [街面](access/routes/hz-street.jpg) · [记录](access/routes/hz.json) |
| 江门 | 新会 → 江门东 | 江门东站 · 广珠城际 · 模拟入口 | 3.90 m | [站台](access/routes/jm-platform.jpg) · [街面](access/routes/jm-street.jpg) · [记录](access/routes/jm.json) |
| 珠海 | 前山 → 珠海 | 珠海站 · 广珠城际 · 模拟入口 | 3.91 m | [站台](access/routes/zh-platform.jpg) · [街面](access/routes/zh-street.jpg) · [记录](access/routes/zh.json) |
| 中山 | 中山 → 南朗 | 南朗站 · 广珠城际 · 模拟入口 | 3.91 m | [站台](access/routes/zs-platform.jpg) · [街面](access/routes/zs-street.jpg) · [记录](access/routes/zs.json) |
| 肇庆 | 四会 → 大旺 | 大旺站 · 广州东环-广佛南环-广肇城际 · 模拟入口 | 3.91 m | [站台](access/routes/zq-platform.jpg) · [街面](access/routes/zq-street.jpg) · [记录](access/routes/zq.json) |

11 条样本通过。横琴、江门东、珠海、南朗、大旺缺少入口点，仍标为模拟。其余出口也可能因地面净空而移位。未取得实测的入口尺寸和高程。部分出入口空间不足，仍用小型门廊。

## 地下停车场

从本地 OSM 原始标签和图块筛出 335 个地下停车入口点，要求与双向服务路端点相接，排除明确的单向出入口和指定限制标签。入口点不能等同于独立车库数量，也不能保证均可对公众开放。用 Blender 制作的车道和 16 车位空间为共享模型，坡长 20 米，下降 3.35 米。

[香港城市花园商场附近的入口点](https://www.openstreetmap.org/node/4265737624)在 Chrome 中实车测试，放车到引道，按 E 上车，前进到地下再倒回街面。车辆中心高度约 0.72 → −2.63 → 0.72 米。[引道](access/approach.jpg) · [下坡](access/ramp.jpg) · [库内](access/garage.jpg) · [返回](access/street.jpg) · [记录](access/garage.csv)。目前只验证进出，尚未支持库内下车、存车及商场电梯衔接。大仟里车库缺少可靠接路资料，未把附近点指定为商场车库。

## 轨道区间依据

[逐段审计](rail-cover.csv)覆盖 1,396 个站间区间，含地铁、轻轨和城际。以本地 guangdong-261202.osm.pbf 轨道标签为准，叠加[地形数据](https://registry.opendata.aws/terrain-tiles/)与岸线水域。960 个包含地下段，91 个同时包含地下和桥段。477 个仍有未识别部分，保留模拟处理。U、B、S 和问号分别表示地下、桥梁、地面和待核。轨道标签未提供可直接采用的工程埋深。

[香港路政署南港岛线资料](https://www.hyd.gov.hk/tc/our_projects/railway_projects/sil_e/index.html)用于核对金钟附近隧道与海洋公园高架转换。[澳门公共建设局横琴线资料](https://www.dsop.gov.mo/news/news/3217/)列出隧道长度 906 米，游戏地图中地下标记约 1,280 米。两者起止口径有待核实，未当作同一工程长度。[港澳乘车采样](live-rail.csv)

## 机动车隧道

[本轮洞口视线、港澳日夜驾驶与 11 城 NPC 通行复测](traffic/README.md)

[逐条 Chrome 记录](chrome.csv)中的 1,892 条游戏通道合计约 1,101 公里，1,891 条通过。广州 [1360934375](1360934375.jpg) 是三个节点构成的急弯车道，约 35 米处受阻，缺少内部转弯空间资料。128 条缺少充分的上覆物证据。原始线段缺口、重复区域和统计范围见[地形复核](terrain-review.md)。

- [专项测试包](chrome.zip)含 109,636 个轨迹样本和每条通道的三联图。使用游戏的车辆物理、隧道渲染和洞口附近静态碰撞，60 Hz 固定物理步，抽帧渲染 39,202 帧。未加载完整城市、实时车流和 NPC。未逐图人工审查，也未全部反向行驶。
- [完整游戏驾驶采样](live-cities.csv)另测 11 城各一条，按 E 上车并定位到引道后，由脚本控制 W、A、D。全部进入指定通道后驶出。[截图和原始记录](live.zip)含本组及港澳乘车截图。驾驶采样最低读数 103 FPS，香港 119、澳门 118。短时 HUD 读数不代表持续帧率，尚未验证稳定 120 FPS。
