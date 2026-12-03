# 湾区人生 2.0（Bay Area Life 2.0 / `#world2`）全景技术与上线手册

> **版本基线**：`feature/2.0-slice`（v2.0 候选发布版）  
> **定位**：粤港澳大湾区 11 城 1:1 实景 3D 开放世界人生模拟（PC 浏览器高配版）  
> **质量状态**：`tsc --noEmit` **0 错误** ｜ 自动化单测 **`31 / 31` PASS** ｜ 实机帧率 **晴/雨天 `80–120 FPS`** ｜ 控制台 **`0` 报错**

---

## 一、核心能力与内容规模总览

| 维度 | 规模与标准 | 核心文件 |
| --- | --- | --- |
| **大湾区 11 城全图** | 深圳、广州、香港、澳门、珠海、佛山、东莞、中山、惠州、江门、肇庆 1:1 真实 WGS-84 → ENU 坐标系（原点 `22.54875°N, 113.9515°E`） | `client/public/world2/cities/full/tiles/` |
| **三层 3D 建筑栈** | **352,987 栋** OSM 精确轮廓 Draco Pro Blocks（5,306 块 2km×2km 瓦片）+ **355 座** 1:1 精模地标（`pack100`）+ 16 套 Skyworth 级模块化建筑 | `gbaProBlocks.ts`、`gbaLandmarks.ts`、`gbaIconicPack.ts`、`gbaBuildingKit.ts` |
| **1:1 精修重点片区** | 华侨新村全小区（4 排 96 栋 + 44 块 3D 楼名）、宝安大仟里购物中心、宝安财富港国际中心（99m 双塔）、宝安区福永人民医院、福永柏林公寓小区、腾讯企鹅岛、大疆天空之城、华为坂田、珠海日月贝、惠州檀悦豪生、深中通道、港珠澳大桥等 | `scripts/blender/build_*.py` |
| **湾区 11 城景区** | **95 / 95** 专属 1:1 地标 + 独立三步互动玩法 + 印章收集（含澳门水舞间、佛山高桩醒狮、广州长隆野生动物世界与大马戏、大梅沙/双月湾游泳与躺椅晒太阳） | `gba11ScenicCatalog.ts`、`scenicUniquePlay.ts`、`scenicPhysicalWorld.ts` |
| **「🚁 飞行·运动」系统** | **23 项**全 3D 互动模式（6 项航空低空、6 项滑行/水上/高山滑雪、4 项 AI 球类对抗赛、7 项露营/野钓/爬山/远行/狩猎/潜水/沙滩篝火音乐节），全部刚性 `seatSocket` 零抖动绑定 | `aviationAndSports.ts`、`AviationSportsModal.tsx` |
| **宏伟公共枢纽室内** | 深圳北站（28m×22m 钢桁架候车大厅）、宝安机场 T3（30m×22m 大飞鱼蜂巢天窗，安检 `[E]` 一键无缝起飞）、三线换乘地铁大厅、汽车总站、三甲医院、名校礼堂 | `commercialInteriors.ts`、`interiors.ts` |
| **主角全生命周期闭环** | 首次创角向导 → 个人档案随时编辑（姓名/年龄/常驻城/签名，NPC 实时改口）→ 3D 实时捏脸与体型 → 职业身份工装/日常便装解耦融合；默认高清短发男主 `hero_exec.glb` | `characterStudio.ts`、`CharacterStudioModal.tsx`、`heroIdentityLooks.ts` |
| **活态城市与 NPC 生态** | 「千人千面」多骨模程序化路人 + 礼让行人/防追尾交通 AI + 地面高度防浮空/防高架桥穿墙 + 跨午夜天数自动推进（`gameDay` 持久化）+ World Event Bus 110/119/120 联动 | `npcs.ts`、`remoteCrowd.ts`、`traffic.ts`、`cityLaw.ts`、`worldEventBus.ts` |
| **音频与天气系统** | 48 个 BGM / 场景音效 / 粤语国语 K 歌音频 100% 齐全；单层轻量雨天水面与 420 粒子雨滴，实机雨天稳跑 **103–118 FPS** | `client/src/sound.ts`、`client/src/world2/render/scene.ts` |

---

## 二、技术架构与核心目录结构

- **前端运行时**：React 19 + TypeScript + Vite + Three.js (`0.170`) + Rapier3D (`@dimforge/rapier3d-compat`) + Yuka AI + `three-mesh-bvh` + Recast Navigation + Draco 压缩解码（`./draco/`）
- **后端与存档**：Node/TS (`tsx`) + Drizzle ORM + SQLite / LibSQL（`server/src/actions.ts`、`server/src/schema.ts`）；前端本地持久化覆盖角色档案（`world2_player_profile_v1`）、3D 造型（`world2_character_studio_v3`）、游戏存档（`gameDay`、`timeOfDay`、资产与印章）
- **核心代码入口**：
  - 主世界入口与循环：`client/src/world2/World2App.tsx`
  - 渲染与光照/天气/自适应分辨率：`client/src/world2/render/scene.ts`
  - 11 城建筑流式加载与缓存管理：`client/src/world2/render/gbaProBlocks.ts`、`gbaLandmarks.ts`、`buildingPackManager.ts`
  - 自动化测试套件（31 个测试文件）：`client/src/world2/tests/run-tests.mjs`
  - Blender 1:1 建模与烘焙脚本：`scripts/blender/`
  - 建筑工程规范技能文档：`.agents/skills/gba-3d-buildings/SKILL.md`

---

## 三、Blender 全图精模与高帧率（60–120 FPS）工程规范

后续继续扩展任何大湾区片区，统一遵循已沉淀在 `.agents/skills/gba-3d-buildings/SKILL.md` 的 **4 Draw Call 全封闭实体墙模板**（参考 `build_huaqiao_xincun_xidi2.py`、`build_fuyong_hospital_and_berlin.py`、`build_baoan_daqianli_and_caifugang.py`）：

1. **严格 4 材质合批（Vertex Color `COLOR_0` 驱动）**：
   - `Mat_Opaque_VC`：外墙瓷砖、石材、屋顶、围墙、绿化及红/绿/黄高饱和底商招牌（1 Draw Call）。
   - `Mat_Reflective_VC`：幕墙玻璃、窗户、不锈钢雨棚/护栏/空调架（1 Draw Call）。
   - `Mat_ShopGlow`：底层暖光橱窗（1 Draw Call）。
   - `Mat_SignGold`：所有合并后的 3D 中文楼名/栋号发光标牌（1 Draw Call）。
2. **绝不产生纸面墙**：所有实体盒必须保留完整 6 面封闭几何体（严禁在 `recalc_face_normals` 前剔除底面导致法线朝内翻转透视）；围墙厚度 `≥ 0.48m`。
3. **3D 中文标牌正向无镜像**：使用 `/System/Library/Fonts/STHeiti Medium.ttc`，`resolution_u = 1` + `dissolve_limit` 融边后合并入主网格；朝向角严格按外法线公式 `yaw = math.atan2(fx, -fy)` 计算。
4. **防坐标偏移与防穿模三处联动**：
   - 坐标统一从真实经纬度 `enu(lat, lon)` 或 OSM 瓦片建筑中心获取；
   - 同步更新 `gbaIconicPack.ts`、`gbaBuildingKit.ts` (`isBespokeLandmarkOccupied`)、`bake_gba_pro_blocks.py` (`BESPOKE_EXCLUSIONS`) 并局部重烘对应 Pro Block 单瓦片；
   - 运行 `landmarkClearance.test.ts` 验证 **0 重复 ID、0 游乐设施入侵、0 地标互撞**。

---

## 四、常用研发、测试与烘焙命令

### 1. 本地开发与质量验收
```bash
# 启动本地开发服务（默认 http://localhost:5173/#world2）
npm run dev --prefix standalone

# TypeScript 严格类型检查（要求 0 错误）
npm run typecheck --prefix standalone

# 运行全部 31 项自动化测试（含景区全覆盖、355 地标防重叠、飞行运动、物理与多人负载）
node client/src/world2/tests/run-tests.mjs

# 生产环境打包构建（产物输出至 client/dist/index.html）
npm run build --prefix standalone
```

### 2. Blender 1:1 建筑与单瓦片重烘
```bash
# 重烘单个 2km × 2km Pro Block 瓦片（注意使用 = 号兼容负坐标瓦片 ID）
/Applications/Blender.app/Contents/MacOS/Blender --background \
  --python scripts/blender/bake_gba_pro_blocks.py -- --tile="-5_-2"

# 重建示例片区（华侨新村 / 福永医院与柏林公寓 / 宝安大仟里与财富港）
/Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_huaqiao_xincun_xidi2.py
/Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_fuyong_hospital_and_berlin.py
/Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_baoan_daqianli_and_caifugang.py
```

---

## 五、上线部署与运维 Checklist

### 1. 静态资源体积与按需加载策略
当前 `client/public/` 总计 **587 MB**，客户端采用**按需流式加载**（首屏仅下载数 MB）：

| 目录 | 体积 | 加载策略 |
| --- | --- | --- |
| `client/public/world2/cities/full/tiles/` | 232 MB | 按玩家所在 3×3 空间网格动态拉取 `.json.gz` |
| `client/public/models/world/pro-blocks/` | 132 MB | 3×3 空间流式加载 + LRU 显存回收（上限 16 块） |
| `client/public/music/` | 62 MB | 主轨按场景播放，备用轨 `preload="none"` 零冗余请求 |
| `client/public/models/world/landmarks/pack100/` | 16 MB | 3.2 km 距离懒加载 + 支持按城 Cache API 离线缓存 |

### 2. 部署建议
- **自有云服务器 / Docker + Nginx**：
  - 将 `client/dist/` 作为静态站点根目录，后端运行 `npm run start --prefix standalone` 代理 `/api`。
  - 对 `/models/`、`/world2/cities/`、`/draco/`、`/music/` 开启 `Cache-Control: public, max-age=31536000, immutable` 与 HTTP/2。
- **静态托管平台（Cloudflare Pages / Vercel / Netlify）**：
  - 若受单站仓库体积限制，可将 `models/` 与 `world2/cities/full/tiles/` 托管至 **Cloudflare R2 / 阿里云 OSS + CDN**，并在构建环境变量中指向静态资源域。

### 3. 正式发版前 4 步核对
- [ ] 执行 `npm run typecheck --prefix standalone`（0 错误）与 `node client/src/world2/tests/run-tests.mjs`（**31/31 PASS**）。
- [ ] 执行 `npm run build --prefix standalone` 并在生产预览中抽查：首屏创角/个人档案、华侨新村、大仟里、财富港、福永医院、欢乐港湾摩天轮、宝安机场 T3 起飞、雨天帧率（均需 `>= 60 FPS`、`0` 控制台报错、`0` 404）。
- [ ] （可选）如需跨设备同步档案，将 `world2_player_profile_v1`、`world2_character_studio_v3`、`gameDay` 写入 `server/src/actions.ts`。
- [ ] 整理 `feature/2.0-slice` 改动并按模块提交 `git commit`，合入主分支后打 `v2.0.0` 发布标签。
