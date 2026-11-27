---
name: gba-3d-buildings
description: >-
  Runbook and workflows for building, baking, importing, and managing Greater Bay Area (11-city)
  3D buildings in Bay Area Life 2.0 (#world2): 352,987-building Draco 3D-Tiles Pro Blocks,
  100 bespoke 1:1 iconic landmarks (pack100), 16 Skyworth-grade modular archetypes,
  rooftop glowing white signage, 11-city Cache API pack manager, and custom .glb model imports.
---

# GBA 11-City 3D Buildings & Custom GLB Import Runbook

Use this skill whenever adding or updating 1:1 iconic GBA buildings, re-baking the 11-city 3D-Tiles Pro Blocks, adjusting Skyworth-grade PBR building materials, or importing custom `.glb` models into `#world2`.

---

## 1. Architecture Overview (Three-Tier Stack)

| Layer | Files | Coverage & Budget |
| :--- | :--- | :--- |
| **Pro 3D-Tiles Blocks (1:1 Exact Footprints)** | `client/src/world2/render/gbaProBlocks.ts`, `client/public/models/world/pro-blocks/manifest.json`, `scripts/blender/bake_gba_pro_blocks.py` | 5,306 Draco-compressed 2 km × 2 km tiles = **352,987** exact-footprint OSM buildings (113.8 MB total, ~5 draw calls/block). Streamed via `O(1)` 3×3 grid + LRU VRAM eviction (max 16 blocks). |
| **100 Bespoke 1:1 Iconic Landmarks** | `client/src/world2/render/gbaLandmarks.ts`, `client/src/world2/data/gbaIconicPack.ts`, `client/public/models/world/landmarks/`, `scripts/blender/build_70_iconic_gba.py` | 30 core landmarks + 70 `pack100` buildings across all 11 cities. Lazy-loaded on demand within 3.2 km; zero upfront preload. |
| **16 Skyworth-Grade Modular Archetypes + Rooftop Signs** | `client/src/world2/render/gbaBuildingKit.ts`, `client/public/models/world/buildings/` | Clean 1px-mullion glass & stone PBR archetypes + 1-draw-call transparent-background glowing white rooftop lettering (`nameInstanced`). Modular bodies auto-suppress when a Pro Block covers the player's cell. |
| **11-City Offline Pack Manager & UI** | `client/src/world2/render/buildingPackManager.ts`, `client/src/world2/World2App.tsx` | Top-bar `🏛️ 全量 \| 按城 / 部分 ▾` switcher, Cache API (`world2-gba-building-packs-v1`) 12-concurrency batch download per city or full 11 cities, cache inspection & cleanup, plus live local `.glb` import. |

---

## 2. How to Import Custom 1:1 `.glb` Building Models

### Option A: Live Preview Inside the Browser (Zero Code)
1. Click **`按城 / 部分 ▾`** in the `#world2` top toolbar.
2. Scroll to **`📥 导入自定义 1:1 建筑模型（.glb）`**.
3. Set the desired real-world building height in meters (e.g. `65 m`) and click **`选择本地 .glb 放到眼前`**.
4. Pick any `.glb` / `.gltf` file — it auto-normalizes bottom to `y = 0`, scales to the target height, and spawns 38 m directly in front of the camera (`gbaLandmarks.placeCustomGlb`).

### Option B: Permanently Add a 1:1 Building to the Map
1. Export your Blender model as Draco-compressed GLB (2–5 materials/draw calls, embedded PBR textures, `y`-up via glTF exporter, bottom near `z = 0` in Blender) into:
   - `client/public/models/world/landmarks/pack100/<slug>.glb`
2. Add one entry to `GBA_ICONIC_PACK70_SITES` in `client/src/world2/data/gbaIconicPack.ts` with:
   - `region`: `"sz" | "hk" | "gz" | "mo" | "zh" | "fs" | "dg" | "zs" | "hz" | "jm" | "zq"`
   - `x`, `z`: ENU meters from `GBA_ORIGIN = (22.54875, 113.9515)`
   - `height`, `span`: real meters
   - `customGlbUrl: "./models/world/landmarks/pack100/<slug>.glb"`
3. If generic OSM buildings exist on that parcel, add the parcel bounding box to:
   - `isBespokeLandmarkOccupied` in `client/src/world2/render/gbaBuildingKit.ts`
   - `BESPOKE_EXCLUSIONS` in `scripts/blender/bake_gba_pro_blocks.py` (and re-bake that single tile if needed).

---

## 3. Blender Headless Rules (macOS Sandbox)

- **Never use `BLENDER_EEVEE`** headless inside the macOS sandbox (Metal init segfaults). Always use **`CYCLES` on `CPU`** if rendering previews.
- **Chinese 3D Rooftop Letters**: Use macOS system font `/System/Library/Fonts/STHeiti Medium.ttc` with `bpy.ops.object.text_add` + `extrude` + `convert(target="MESH")`.
- **Draco Compression**: Always enable `export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6` — `client/src/world2/gameplay/modelLoader.ts` already configures `DRACOLoader` (`./draco/`).
- **Skyworth-Grade Clean PBR Standard**:
  - Curtain walls: sharp 1px mullions, dark architectural spandrel band, subtle room-to-room tint variation + occasional dark operable vent windows, zero muddy value-noise blotches.
  - No oversized plaza tourist billboards (`createLandmarkPlaque` was removed) and no unofficial nicknames for real buildings.

---

## 4. Re-Baking the 11-City 3D-Tiles Pro Blocks (352,987 Buildings)

Run 6 parallel Blender shards (~25 seconds total on Apple Silicon) and merge into `manifest.json`:

```bash
for i in 0 1 2 3 4 5; do
  /Applications/Blender.app/Contents/MacOS/Blender --background \
    --python scripts/blender/bake_gba_pro_blocks.py -- --shard ${i}/6 &
done
wait
python3 scripts/blender/bake_gba_pro_blocks.py --merge-shards 6
```

To re-bake the 70 `pack100` iconic buildings (~4 seconds):

```bash
/Applications/Blender.app/Contents/MacOS/Blender --background \
  --python scripts/blender/build_70_iconic_gba.py
```

---

## 5. Verification Checklist

After any code or asset-registry edit:
1. `npm run typecheck --prefix standalone` → must pass with 0 errors.
2. `node client/src/world2/tests/run-tests.mjs` → must pass 26/26 test files.
