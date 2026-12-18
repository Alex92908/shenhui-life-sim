---
name: world2-blender
description: 在湾区人生 #world2 中用 Blender 制作或替换写实 3D 模型，包括地标、建筑、街景、植物、车辆、动物。用户说换真实模型、去掉白模、用 Blender 重建或指定模型穿模需要重新建模时使用。单纯水面光照、操控、碰撞逻辑或帧率排查先定位运行时代码。
---

# 湾区写实模型工作流

从仓库根目录工作，读取 AGENTS.md。用户已要求更换模型时直接执行建模、接入和浏览器复测。按目标单独编写或调整 Blender 配方。入口脚本负责运行与验收文件，无法单靠模型名称推断外形。

## 先确认替换对象

- 从用户截图、地点、模型 URL 和运行时代码追踪到实际加载的资产、距离层级、材质覆盖和碰撞来源。在游戏中记下坐标、视角、画质和移动路径，留下可复现的基准。
- 优先使用有授权、坐标和比例可核对的实景资料。记下来源与许可，区分测量尺寸和照片估算。核对原始 tileset 变换，避免将包围盒中心当成放置矩阵。模型缺失或不合适时根据参考重建。不要用任意白模填数。
- 对地物检查分类。九龙公众码头曾被当成四层楼，先核对投影、原始轮廓和高度，统一修正生成器及活动瓦片，避免把错误楼体精建一遍。

## 在 Blender 中生成

将可重跑的 bpy 配方放在 scripts/blender/。参考 scripts/blender/build_hk_clock_tower.py 的米制尺寸、局部原点、分材质合批、倒角、法线、Draco 导出。每次输出到明确的 GLB 路径，保留替换前的源资料。使用有质感的粗糙度、法线和比例正确的纹理，避免纹理拉伸。静态建筑按材质合批，活动件保持独立。无界面渲染预览用 Cycles CPU。

在项目根目录运行下列已实测的钟楼示例。换资产时替换两个路径，脚本寻找 BLENDER_BIN、PATH 或 macOS 默认安装。

```sh
python3 .agents/skills/world2-blender/scripts/build.py scripts/blender/build_hk_clock_tower.py client/public/models/world/landmarks/landmark-hk-clock-tower.glb
```

检查输出字节、顶点、材质、动画、压缩与保留原材质的节点数。可重复传入 `--node Driver_Hip --node Driver_Footwell` 之类的真实节点名。脚本校验新生成的文件结构，解码、尺寸、外观与绑定还要在游戏中核对。

## 按类型接入

- 地标按项目内 gba-3d-buildings 的注册和排重规则处理。检查 gbaLandmarks.ts 的异步及预加载路径。保留原生建筑材质时在最终合批对象设置 `obj["preserveFacade"] = True`，导出 `export_extras=True`，避免商业裙楼贴图和夜窗着色器覆盖。更新资产 URL 版本。轮廓变化时同步建筑排除区、活动碰撞和受影响的 Pro Block，检查 manifest 无重复。仅改材质无需重烘全城。
- 载具按目标模型的本地轴、轮胎半径、各车轴、座椅、方向盘和手脚锚点校准。实测 NPC、玩家接管、退出、转弯和倒车，验证港澳右舵与内地左舵。切换清除旧车灯光及模型残留。
- 动物保留骨架和动作片段，验证克隆独立播放、速度匹配与脚底接地。植物检查叶片透明裁剪、根部高度、实例化和建筑避让。批量场景检查距离裁剪及资源释放。
- 海面波纹、反射、远山和地面拼缝由渲染层控制时改共享材质或地形数据，保留真实岸线与通行关系。

## 在实际游戏验收

运行 standalone 开发服务。开发模式可用 `http://localhost:5173/?pier=22416#world2?region=hk&city=hk&debugX=22416&debugZ=28436` 复现钟楼南侧，换点后重载。检查标准画质近景、远景、转身和跨区回程。确认无旧模型叠加、悬空、遮路、错材质或着色器报错。发现问题修复后跑同一路线。不要把单模型预览当成实景验收。

运行 `node client/src/world2/tests/run-tests.mjs`、`npm run typecheck --prefix standalone` 和 `npm run build --prefix standalone`。报告实际验证范围、现存失败和估算项。保留可用的本地预览，不自动发布。
