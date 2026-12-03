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

To re-bake a single Pro Block tile (note the `=` syntax so negative tile IDs like `-5_-2` parse cleanly):

```bash
/Applications/Blender.app/Contents/MacOS/Blender --background \
  --python scripts/blender/bake_gba_pro_blocks.py -- --tile="-5_-2"
```

---

## 5. High-FPS (60–120 FPS) Blender Neighborhood Template & Side-Effect Guardrails

Reference implementation: `scripts/blender/build_huaqiao_xincun_xidi2.py` (96 buildings + 44 merged 3D signs across 3 chunks = **12 draw calls total**, `84–93 FPS` live verified). Follow these rules whenever modeling multi-building residential/commercial districts across the GBA map:

### Geometry & Draw-Call Budget (4 Draw Calls per ~200m × 200m Chunk)
1. **Strict 4-Material Vertex-Color (`COLOR_0`) Batching**:
   - `Mat_Opaque_VC`: All matte exterior tiles, concrete trims, roofs, perimeter walls, lawns, AND saturated red/green/amber shopfront signboards (1 draw call).
   - `Mat_Reflective_VC`: All dark window glass, balcony railings, AC units, shop awnings, and rooftop stainless water tanks (1 draw call).
   - `Mat_ShopGlow`: Warm emissive ground-floor shopfront windows (1 draw call).
   - `Mat_SignGold`: All 3D Chinese rooftop/gate building nameplates merged into the chunk mesh (1 draw call).
2. **Lightweight Merged 3D Chinese Signage**:
   - Generate text with `resolution_u = 1` + `bmesh.ops.dissolve_limit(angle_limit=0.09)` and merge directly into the chunk `bmesh` (`Mat_SignGold`). Never export 10–40 unmerged `Text.*` objects (causes 20–40 wasted draw calls and ~8x triangle bloat).
3. **Watertight Solid Geometry & Draco Level 6 (ZERO Paper-Thin Walls)**:
   - **NEVER** omit bottom faces (`z0 = 0`) on grounded boxes before calling `bmesh.ops.recalc_face_normals`: open non-manifold boxes cause Blender to flip wall normals inward, turning buildings into inside-out see-through paper shells! Every building and perimeter wall must be a closed 6-face solid volume (minimum wall thickness `>= 0.45m`) with outward normals, Draco Level 6 compressed (~300–400 KB per 200m chunk).

### Mandatory Side-Effect Guardrails
1. **glTF 2.0 Vertex-Color vs. Emissive Pitfall**:
   - glTF 2.0 multiplies `COLOR_0` into `baseColorFactor`, **never** into `emissiveFactor`. Linking `ShaderNodeVertexColor` to `Emission Color` in Blender exports pure-white `[1, 1, 1]` emission and washes out colorful signs. Keep saturated colored signboards in `Mat_Opaque_VC`, and use dedicated constant-color emissive buckets (`Mat_ShopGlow`, `Mat_SignGold`) for glowing elements.
2. **Static Matrix Freezing (`matrixAutoUpdate = false`)**:
   - `gbaLandmarks.ts` and `gbaProBlocks.ts` freeze `matrixAutoUpdate = false` on static child meshes while keeping the outer `holder` at `matrixAutoUpdate = true` (so DEM terrain `holder.position.y` updates and `punchRoadCorridors` keep working). **Never** freeze `matrixAutoUpdate` on animated/rotating sub-parts (e.g., Ferris wheels, spinning beacons, fountains).
3. **Three-Way Exclusion & Collider Sync (Zero Clipping / Zero Wall-Walk)**:
   - Every bespoke Blender district must update all 3 places together:
     1. `isBespokeLandmarkOccupied` in `client/src/world2/render/gbaBuildingKit.ts`
     2. `BESPOKE_EXCLUSIONS` / `is_excluded_building` in `scripts/blender/bake_gba_pro_blocks.py` + single-tile `--tile="<tx>_<tz>"` re-bake
     3. Sync exact 1:1 named footprints & road alleys into `client/public/world2/cities/full/tiles/<tx>_<tz>.json.gz` so player, traffic, and NPC collisions match the Blender geometry 1:1.
4. **VRAM & Quality Balance at Map Scale**:
   - Rely on distance lazy-loading + LRU `dispose()` eviction when expanding to dozens of districts so VRAM stays bounded.
   - Reserve tiled curtain-wall PBR textures (Skyworth standard) for hero skyscrapers/malls; use the 4-draw-call vertex-color template for dense residential/village blocks.

---

## 6. Verification Checklist

After any code or asset-registry edit:
1. `npm run typecheck --prefix standalone` → must pass with 0 errors.
2. `node client/src/world2/tests/run-tests.mjs` → must pass 31/31 test files (including `landmarkClearance.test.ts` enforcing 0 duplicate IDs, 0 ride overlaps, and 0 landmark-to-landmark overlaps).
