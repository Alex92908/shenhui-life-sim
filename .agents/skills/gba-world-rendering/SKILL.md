---
name: gba-world-rendering
description: 湾区人生（#world2）M04 真实资产管线、M05 建筑街道山体水域、M06 照片级渲染与色彩管理。用于画质升级、材质色彩排错、环境水体天气与 11 城资产接入。
---

# 资产管线 · 世界环境 · 真实渲染（M04 + M05 + M06）

> 具体 Blender 建模流程请联动 [.agents/skills/world2-blender/SKILL.md](../world2-blender/SKILL.md)，11 城 Pro-Blocks 与地标接入请联动 [.agents/skills/gba-3d-buildings/SKILL.md](../gba-3d-buildings/SKILL.md)。

## Three.js 专项排查

- GLB 丢失、解码错误、骨骼共用或动画失效时，参考[模型加载](../threejs-gltf-loading/SKILL.md)，先检查浏览器请求和本地解码器。
- 同一材质昼夜差异异常、HDR 反射或曝光异常时，参考[材质灯光](../threejs-materials-lighting/SKILL.md)，保留同一位置、时段、天气和画质的对照图。
- 上游示例使用 r188。以 standalone 锁定的版本为准，保留本项目场景、缓存和帧循环。详见[来源与适用范围](../../third-party/awesome-gamedev-agent-skills/README.md)。

## 一、照片级渲染与色彩诊断顺序（M06）
排查画面发灰、发泥、过曝或廉价感时，严格按以下顺序定位：
1. 纹理色彩空间（BaseColor 用 sRGB；Normal / Roughness / Metalness 等数据贴图用 Linear，避免重复 Gamma）。
2. 曝光、Tone Mapping 与输出色彩空间（`client/src/world2/render/scene.ts`）。
3. PBR 参数（BaseColor 不重复烘焙假阴影；杜绝塑料感高光与泥巴色漫反射）。
4. 光源、阴影、IBL 环境贴图、昼夜着色器（`nightBuildingShader.ts` 夜间窗灯须严格按玻璃 `roughnessFactor` 遮罩，禁止在墙面涂抹假门框）。
5. 雾效、大气散射、雨天路面湿润与水面 Fresnel / 反射。
6. 最后才做艺术微调；不得靠过饱和或强滤镜掩盖低质量模型。

## 二、世界环境与防穿模规范（M05）
- **建筑**：强制 `THREE.FrontSide` 与共面微偏防 Z-fighting；`pushWallShell` 保持 `0.32`（`buildingMesh.test.ts` 校验）；定制 1:1 地标必须登记到 `isBespokeLandmarkOccupied` 与 `BESPOKE_EXCLUSIONS`。
- **道路/围栏/水体**：道路拓扑同时服务路面网格、交通车流（`traffic.ts`）、警车寻路（`cityLaw.ts`）与碰撞；固定设施（如公安局/派出所）使用真实固定坐标（`fixedPoliceStations.ts`）。
- **零低模占位**：禁止引入或回退到低模方块/胶囊体占位模型。

## 三、真实资产来源与授权台账（M04）
- 接入 Google Drive / OSM / 第三方外部资产前，必须核验坐标系、比例、法线、UV、Draco 体积与许可来源；不得把程序生成标注为真实测绘扫描，不得抓取受限商业街景数据。
- 验收需在固定机位下对比晴天、黄昏、夜晚与雨天实景及 GPU 帧率开销。
