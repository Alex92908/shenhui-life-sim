# 《湾区人生》（#world2）M00 项目现状审计报告

> 审计日期：2026-12-14  
> 对应总规划：`docs/PROJECT_ROADMAP.md`  
> 审计原则：全部结论以当前仓库源码、测试及实测运行结果为准，区分「已实现 / 部分实现 / 占位 / 未实现」。

---

## 1. 技术栈与工程入口（已核验）
- **前端框架**：React `19.2.5` + TypeScript `5.6.3` + Tailwind CSS `4.1.13`
- **3D 渲染**：Three.js `0.170.0`（WebGL2）+ `3d-tiles-renderer` `0.3.40`
- **物理与导航**：`@dimforge/rapier3d-compat` `0.21.0` + `recast-navigation` `0.44.0`
- **后端 / 数据**：Drizzle ORM `0.45.2`（`server/src/actions.ts`、`server/src/schema.ts`）
- **主入口**：`client/src/world2/World2App.tsx`（当前约 `18,713` 行，后续需持续按域模块化拆分）
- **测试与构建命令**：
  - 单元测试：`node client/src/world2/tests/run-tests.mjs`（31/31 测试套件 PASS）
  - 独立构建：`npm run build --prefix standalone`（Vite 产出，exit 0）

---

## 2. M00–M15 里程碑现状能力矩阵

| 阶段 | 模块 | 当前状态 | 仓库代码证据与实测说明 |
| :--- | :--- | :--- | :--- |
| **M00** | 项目审计与技能体系 | **已实现** | 本文档 + `docs/PROJECT_ROADMAP.md` + `.agents/skills/` 下 7 个项目专属 Skill |
| **M01** | 性能基线与监控 | **已实现** | `render/perfBaseline.ts`（零分配 300 帧环形缓冲统计 P50/P95/P99、1% Low FPS、>33ms/>50ms 长帧尖峰与峰值堆内存）+ `render/hud.ts` (`F3`) + `window.__world2.stats().baseline` |
| **M02** | 11 城资源流送与内存 | **已实现** | `render/gbaProBlocks.ts`（5,306 个 Draco 2km×2km 块，3×3 网格 + 16 块 LRU 淘汰）+ `render/buildingPackManager.ts`（Cache API 按城管理） |
| **M03** | 无缝世界与坐标边界 | **已实现** | `cityData.ts` 统一 `latLonToEnu` / `enuToLatLon`（共享原点 `22.54875, 113.9515`），建筑/围栏/水体/车流碰撞完整 |
| **M04** | 真实资产生产管线 | **已实现** | `scripts/blender/*.py`（Blender 5.3 自动化 Draco PBR 烘焙）+ `.agents/skills/world2-blender/SKILL.md`；外部 Drive 资产待按批核验许可 |
| **M05** | 建筑、街道、山体与水域 | **已实现** | 352,987 栋 OSM 建筑 + 100+ 定制地标 + 固定 11 城公安局/派出所（`data/fixedPoliceStations.ts`）+ 真实海面/山体/高架/斑马线 |
| **M06** | 照片级渲染与色彩管理 | **部分实现** | `render/scene.ts` + `render/nightBuildingShader.ts`（v3 玻璃粗糙度遮罩夜灯、零 Z-fighting）；11 城全样板区昼夜/雨天统一调校持续推进 |
| **M07** | 数字人角色体系 | **部分实现** | 主角精模 + 街区优化骨骼群演（`gameplay/character.ts`、`gameplay/npcs.ts`），GPU 材质多配色千人千面；面部表情系统升级中 |
| **M08** | 通用动作与战斗系统 | **部分实现** | CF/吃鸡式 `Tab` 锁视角瞄准、左键连发/右键开镜、骑马/驾车射击、3 段近战连击；吃饭/喝茶/日常动作细化升级中 |
| **M09** | 精细动作与专项运动 | **已实现** | `render/alpineAndHorseRacing.ts`（真实骨骼赛马、全身连体翼装+7气室冲压方伞、420m 跳伞专机）+ `render/aviationAndSports.ts`（潜水/滑板/球类/露营/打猎等） |
| **M10** | 基础人生模拟 | **已实现** | `gameplay/needs.ts`、`home.ts`、`shop.ts`、`save.ts`、`busBoarding.ts`、`metroBoarding.ts`、抢车/坐车与室内空间 |
| **M11** | 全职业与娱乐棋牌 | **已实现** | `gameplay/careerRoutesEngine.ts`（10 职业站点闭环）+ `gameplay/boardGamesAndVenues.ts`（5 娱乐场所 + 广东/丰城麻将、围棋、五子棋、象棋、国象） |
| **M12** | NPC 社会与跨城经济 | **已实现（基础闭环）** | `gameplay/worldEventBus.ts`、`cityLaw.ts`、`hybridNpcBrain.ts` + `gameplay/livingEconomy.ts`（24h NPC 城市日程 + 11 城动态供需物价/门店库存/跨城套利行情） |
| **M13** | 账号与多人联机 | **未实现（P3 延后）** | 按用户决策延后至单机核心体验稳定后启动 |
| **M14** | Web/Steam 商业发布 | **未实现（P3 延后）** | 按用户决策延后至 P3 阶段 |
| **M15** | 11 城持续扩展 | **部分实现** | 11 城基础路网/建筑/地标/派出所已覆盖，持续按样板区标准深化写实度 |

---

## 3. 已识别高风险与工程改进项
1. **`World2App.tsx` 体积过大（18.7k 行）**：所有新功能必须优先写成独立模块（如 `perfBaseline.ts`、`livingEconomy.ts`、`fixedPoliceStations.ts`），并在 `World2App.tsx` 中仅做薄胶水接入。
2. **性能验收需从“瞬时 FPS”升级为“P50/P95/P99 + 长帧 + 内存”**：避免偶发卡顿与长时间探索内存泄漏。
3. **外部资产授权台账**：Google Drive 历史批次资产导入前须核验 OSM ODbL / CC0 / 自制来源，禁止混入无授权商业模型。
