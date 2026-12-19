# Building this web artifact

This directory is a web artifact — a TypeScript space: a React client in
`client/`, server actions in `server/src/actions.ts`, the schema in
`server/src/schema.ts`, and Drizzle SQL migrations in `drizzle/` (see
`space.json` for its runtime and slug).

Work directly in this repository using local development tools to edit,
audit, test, and build the project. The main assistant may perform this work;
web-artifact tools and a builder subagent are not required.

Do not hand-edit the generated bundle under
`~/workspace/ts-spaces/<slug>/.space-build/`. A local build does not by itself
publish the artifact.

## This artifact's data

This artifact's data lives in `~/workspace/ts-spaces/<slug>/app.db`, managed by
the app. If you are the main agent, follow your own Artifacts instructions for
reading and changing a web artifact's records. Do not run sqlite or scripts
against `~/workspace/ts-spaces/<slug>/app.db`.

## 3D Asset Quality & Performance Rules (`#world2`)

### 载客动作与座驾绑定

所有可载客座驾（含汽车、公交、轨道车辆、船和飞机）的乘客流程都要用同一套空间关系验收。靠门、上下车、就座、乘坐、离座与落地必须衔接成完整动作。门、踏板、通道、座位和扶手用座驾局部坐标，乘客骨盆、双脚和需要接触的手与对应接触点对齐。座驾行驶、转弯或俯仰时，乘客全身跟随座驾，镜头独立可控。下车时恢复角色碰撞、可见性、姿态和原有随身装备。乘客入口与驾驶座入口独立。公交按线路站序停靠，只在车停稳且有安全落脚点时响应玩家主动下车。用实际模型从第三人称和车内检查穿模、悬空、手脚错位和重复扣费。

For realistic 3D model creation or replacement, follow [.agents/skills/world2-blender/SKILL.md](.agents/skills/world2-blender/SKILL.md). Run the asset-specific Blender recipe, integrate its output, and verify the result in the playable scene.

1. **Hero-First Fidelity vs. Clean-Optimized NPCs/Traffic ("除了自己别人全是 NPC，别人的资源都可以精简，但是别 low")**:
   - Reserve ultra-high-detail hero rigs (e.g., 280k-vert Ara 3D Gen multi-channel PBR models) exclusively for the player protagonist (`World2App.tsx` hero selector), never for street NPC crowds or encounter spawns.
   - Crowd NPCs, pedestrians, and street encounters must use clean, sharp, multi-material optimized rigs (such as `remy.glb`, ~20k verts, 15 PBR materials) with GPU material tinting/scale variations (skin, hair, outfit, build, height) instead of CPU per-pixel canvas atlas recoloring.
   - Traffic and ambient vehicles must use street-optimized PBR GLBs (`*-street.glb`, e.g., `graphite-sedan-street.glb`, `sport-touring-motorcycle-street.glb`, `vino-scooter-street.glb`) rather than 130k+ raw studio meshes or blurry low-poly placeholders.
2. **Zero Blurry or Low-Poly Models**:
   - Do not introduce or re-add low-poly block placeholders or blurry single-atlas models (such as the removed `michelle.glb`, `palm_tree.glb`, `models/car/*`, or untextured `trimesh` vehicles).
   - Parametric code-generated 3D assets (`parametricHighResKit.ts`, `commercialInteriors.ts`) must use smooth high-subdivision curves and PBR materials (clearcoat, normal/roughness variation).
3. **Frame-Budget & Distance Culling Hygiene**:
   - Never run full `scene.traverse()` on periodic timers (e.g., time-of-day updates); cache material sets instead.
   - Distance-cull non-essential street landmarks/diorama actors (>185 m) and gate heavy transparent layers (such as 420×420 m coastal sea-fog planes) to diorama/rain/dawn modes so street gameplay stays above 60–85+ FPS.
   - Keep `pushWallShell` depth at `0.32` in `client/src/world2/render/buildings.ts` (enforced by `buildingMesh.test.ts`).
4. **GBA 11-City Building, Landmark & Custom GLB Rules**:
   - **Three-Tier Building Stack** (default `full` mode, user-toggleable via top-bar `🏛️ 全量 | 按城 / 部分 ▾` manager):
     - **Pro 3D-Tiles Blocks** (`client/public/models/world/pro-blocks/`, `gbaProBlocks.ts`): 5,306 Draco-compressed 2 km × 2 km tiles covering 352,987 exact-footprint 1:1 OSM buildings (113.8 MB total), streamed via `O(1)` 3×3 spatial grid + LRU eviction (max 16 cached blocks in VRAM).
     - **100 Bespoke 1:1 Iconic Landmarks** (`gbaLandmarks.ts` + `client/src/world2/data/gbaIconicPack.ts` + `client/public/models/world/landmarks/pack100/`): lazy-loaded within 3.2 km, per-city downloadable via Cache API (`buildingPackManager.ts`).
     - **16 Modular Skyworth-Grade Archetypes + Rooftop Glowing White Signs** (`gbaBuildingKit.ts`): crisp 1px mullions, subtle operable vents, zero muddy noise; modular bodies auto-suppress inside loaded Pro Blocks to prevent z-fighting while preserving rooftop glowing white signs.
   - **Clean Real-World Street Standard**: Never place oversized roadside tourist billboards (`createLandmarkPlaque` was intentionally removed) or unofficial building nicknames (use official names such as `创维半导体设计大厦`). Always register bespoke 1:1 landmark parcels in `isBespokeLandmarkOccupied` (`gbaBuildingKit.ts`) and `BESPOKE_EXCLUSIONS` (`bake_gba_pro_blocks.py`) so generic OSM boxes never clip through hero landmarks.
   - **Adding Custom 1:1 GLBs**: See workspace skill `.agents/skills/gba-3d-buildings/SKILL.md` for live UI import, permanent `pack100` registration, and Blender Draco baking commands.
5. **World Simulation Charter & Systemic Reaction Rules (`#world2` — GTA 6 / RDR2 / BotW Philosophy)**:
   - **Everything Is an Event (`client/src/world2/gameplay/worldEventBus.ts`)**: Never hardcode isolated silent actions. Every player or world stimulus (`aim_threat`, `gunshot`, `melee_hit`, `vehicle_damage`, `explosion`, `police_resist`, `vehicle_honk`) emits a typed spatial event (`{ type, pos, radius, severity }`) on the World Event Bus so NPCs, Police (`cityLaw.ts`), Vehicles (`vehicleDamage.ts`), and Emergency Services react coherently.
   - **Zero Dead/Silent Objects (Physical & Material Matrix)**: Anything visible in the street must react physically — bullets on metal vehicles stamp 3D bullet holes + sparks + HP loss (`<48 HP` hood smoke/fire → `0 HP` fireball explosion + chain-reaction blast + 119 Firetruck); vehicles respect building & fence (`streetLines`) collisions and park cleanly so officers exit on foot when blocked by a park fence.
   - **Three-Tier NPC Reactivity & Bidirectional Player Freedom**:
     - *Civilians*: panic & flee immediately when threatened at gunpoint (`aim_threat`) or near combat/explosions; witnesses report prolonged gun threats to 110.
     - *Tough / Guard / Martial NPCs*: fight back with counter-strikes when provoked or struck (`melee_hit`).
     - *Law Enforcement*: approach smoothly on roads, step out face-to-face to handcuff, and NEVER forcibly disarm the player until handcuffs physically snap shut (`cuffsLocked`) — players can always choose to comply OR resist/shoot back to escalate up to 5★ Military APC.
   - **Three-Stage Feedback Loop**: Every interaction must deliver immediate micro-feedback (0–100 ms: decals, sparks, hitstop, SFX, spring recoil), mid-term state change (0.5–3 s: smoke, panic, retaliation, sirens), and macro world consequence (3–30 s: explosions, 119/110/120 dispatch, wanted escalation).
