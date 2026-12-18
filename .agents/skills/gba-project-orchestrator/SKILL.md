---
name: gba-project-orchestrator
description: 湾区人生（#world2）项目总控、跨模块编排与 M00 只读审计规范。用于跨模块开发、架构调整、里程碑评审或现状审计。
---

# 湾区人生 · 项目总控与只读审计

适用：跨模块开发、架构调整、里程碑推进、项目审计或代码审查。

## 一、核心工程红线
1. **先读规范再动手**：优先遵循根目录 `AGENTS.md`；如存在 `docs/CURRENT_STATE.md` / `ARCHITECTURE.md` / `ROADMAP.md` 则同步核对。
2. **代码与实测为唯一真相**：聊天里的规划不等于已实现；区分并明确标注「已实现 / 部分实现 / 占位 / 未实现 / 未验证」。
3. **禁止破坏性重写**：保留现有 11 城、已实现玩法、Blender 资产与技术栈，无实测证据不得推倒重写或擅自删除未知文件。
4. **禁止越权操作**：不得手改 `.space-build/` 或 `app.db`，不得擅自 git push / 发布部署，不得将低模占位资源冒充正式写实功能。

## 二、M00 只读审计检查项（审计模式默认只读）
- **工程与构建**：目录结构、入口（`client/src/world2/World2App.tsx`）、依赖、测试（`node client/src/world2/tests/run-tests.mjs`）与构建（`npm run build --prefix standalone`）。
- **11 城地理与资产**：`cityData.ts` 坐标、Pro-Blocks、100 地标、室内外入口及 Google Drive / OSM 来源与授权标记。
- **核心子系统**：渲染、Rapier 物理、Recast 导航、流送、角色/NPC、动作/载具、职业/经济、法治（`cityLaw.ts`）。

## 三、交付与验收要求
- 每次实质改动后必须运行：`node client/src/world2/tests/run-tests.mjs && npm run build --prefix standalone`。
- 涉及视觉、动作、物理、UI 改动时，必须通过真实浏览器打开 `http://localhost:5173/#world2` 截图核验（记录 FPS、控制台报错与实景表现）。
- 汇报包含：实际修改文件、测试与构建结果、未解决问题及下一步建议。
