# M00 基线审计与 GBA110 真实资产接入规范

> 更新时间：2026-12-13  
> 目标范围：Bay Area Life 2.0 (`#world2`) — 11 城 110 景、1:1 PBR 室内与街面融合、60+ FPS 性能基线及 Google Drive (`GBA110-湾区人生-11城110景`) 资产接入规范。

---

## 1. 当前版本基线审计（实测数据）

| 模块 | 当前实现 | 实测状态 | 缺口 / 下一阶段动作 |
| :--- | :--- | :--- | :--- |
| **3D 城市建筑三层栈** | 5,306 块 Draco Pro-Blocks (352,987 栋 OSM) + 100 座 `pack100` 1:1 地标 + 16 套模块化楼宇 | 户外街景 **68–95 FPS**，11 城无缝跨城切换已浏览器实测通过 | 待接入 Drive `GBA110` 中 V44–V74 生成的新版高精度地标与纹理 |
| **1:1 室内样板间 & 街面落地** | 18 套 `zhuyahome` 1:1 PBR 室内（251 个 GLB），4 套主力建筑（度假别墅、咖啡馆、餐厅、办公室）落地真实街面 (`y=0`, `1.28×` 人物等比) | ✅ 草地零穿模、曲面电视完整露出、门洞 1.15m 清障 + 1.55m 防卡门、咖啡厅与别墅间距 ≥ 75m | 持续压低复杂室内局部转向帧耗时至全程 60+ FPS |
| **M06 照片级室内/建筑渲染** | `AgXToneMapping` + Poly Haven 1K PMREM HDRI + 木地板/瓷砖程序化法线/凹凸与光泽贴图 + 灰泥墙微凹凸 + `MeshPhysicalMaterial` 清晰反射玻璃 + 室内 `environmentIntensity >= 0.62` | 已上线代码，待本轮浏览器实测验收 | 后续可按需接入 Drive KTX2 真实建筑立面纹理与烘焙贴图 |
| **M01 性能监控与 60 FPS 稳帧** | 静态结构 `mergeGeometries` 合批（~400 → ~8 draw calls）、室内视距裁剪 `165m`、室内阴影 `650ms` 节流、`SUPREME_PR_LADDER` 快速自适应稳帧、左下角 FPS 徽章一键/F3 展开实时性能 HUD | 待本轮浏览器实测验收 | 持续跟踪 P95/P99 帧时间与 Draw Calls 预算 |
| **11 城核心玩法系统** | `gbaLifeEngine.ts` + `GbaLifeSystemModal.tsx`（3 模式、11 城经济、12 职业、6 核心循环、3 条 4 阶段跨城供应链、5 门可经营产业、6 动态事件、6 人脉） | 17/17 单元测试通过，浏览器端跨城切城与实景进出已验证 | 逐步把更多产业与 11 城地标实景一对一挂载 |
| **动作与表情系统** | 真实 3D 手持吃牛排/喝啤酒 IK、眨眼/咀嚼/微笑/皱眉 Blendshape、呼吸起伏与自然站姿 | 浏览器实机验证通过 | 扩充社交对话与工作工位专属动作 |

---

## 2. Google Drive (`GBA110-湾区人生-11城110景`) 接入状态与规范

- **主目录 ID**：`1LY3h_qFSKSf2yEmx4ievwmuawbvUl8tG`
- **当前连接状态**：Google Drive 插件已安装并授权 (`zhuwen160@gmail.com`)，但当前网络出口访问 `www.googleapis.com:443` 隧道超时（HTTP 502 `i/o timeout`）。
- **接入准入标准（避免低模与崩溃）**：
  1. **只接审核通过的运行时资产**：`.glb`（Draco/Meshopt 压缩、Y-up、原点落地、无破面/无模糊单图集）与 `.ktx2` / `.json`（Manifest 坐标索引）。
  2. **不直接接入**：`.ipynb`、`.py`、`.log`、未转换的 `.obj` / `.tif` / `.geojson`。
  3. **坐标与排重注册**：每座 1:1 真实地标接入 `client/public/models/world/landmarks/pack100/` 后，必须同步登记到 `client/src/world2/data/gbaIconicPack.ts`、`gbaBuildingKit.ts` (`isBespokeLandmarkOccupied`) 与 `bake_gba_pro_blocks.py` (`BESPOKE_EXCLUSIONS`)，防止通用 OSM 方盒穿模。
  4. **三份 Drive 核心文档生成方案**（待网络畅通或本地同步文件夹就绪后自动扫描生成）：
     - `00-全部文件目录索引.md`（路径、大小、类型、状态）
     - `01-Colab完整运行手册.md`（V44–V74 版本依赖与执行顺序）
     - `02-Codex游戏资产接入手册.md`（11 城可复用 GLB/KTX2 清单与坐标挂载表）
