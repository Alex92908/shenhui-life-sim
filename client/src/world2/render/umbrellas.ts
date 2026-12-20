/**
 * Realistic Multi-Style, Multi-Color 3D Umbrella Builder for Bay Area Life 2.0 (#world2).
 *
 * 5 authentic GBA real-world umbrella silhouettes (zero boxy placeholders):
 * 1. `transparent_dome` — Clear PVC vinyl windproof birdcage dome umbrella (HK/Canton rainy staple)
 * 2. `classic_long`     — 12-rib arched long umbrella with curved walnut J-hook handle
 * 3. `compact_fold`     — Sleek modern 8-rib folding commuter umbrella in muted urban colors
 * 4. `golf_double`      — Wide two-tone double-tier windproof typhoon golf umbrella
 * 5. `oilpaper_canton`  — 16-rib flat-conical Lingnan bamboo-frame oil-paper umbrella
 */

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createGLTFLoader } from "../gameplay/modelLoader";

export type UmbrellaStyle =
  | "transparent_dome"
  | "classic_long"
  | "compact_fold"
  | "golf_double"
  | "oilpaper_canton";

export interface UmbrellaSpec {
  id: string;
  label: string;
  style: UmbrellaStyle;
  primaryColor: number;
  accentColor: number;
  transparent?: boolean;
}

export const UMBRELLA_CATALOG: ReadonlyArray<UmbrellaSpec> = [
  { id: "clear_white", label: "透明防风鸟笼伞", style: "transparent_dome", primaryColor: 0xeef6ff, accentColor: 0x1e293b, transparent: true },
  { id: "navy_long", label: "藏青木柄长柄伞", style: "classic_long", primaryColor: 0x1d2d44, accentColor: 0x5c3a21 },
  { id: "burgundy_long", label: "酒红英伦长柄伞", style: "classic_long", primaryColor: 0x6e1f2d, accentColor: 0x4a2c18 },
  { id: "forest_long", label: "墨绿复古长柄伞", style: "classic_long", primaryColor: 0x1d4234, accentColor: 0x5c3a21 },
  { id: "charcoal_long", label: "炭黑商务长柄伞", style: "classic_long", primaryColor: 0x1f242b, accentColor: 0x3b2a1e },
  { id: "slate_fold", label: "雾霾蓝折叠伞", style: "compact_fold", primaryColor: 0x4b6584, accentColor: 0x1e242b },
  { id: "oat_fold", label: "燕麦米晴雨伞", style: "compact_fold", primaryColor: 0xc9bfa8, accentColor: 0x3f362c },
  { id: "rose_fold", label: "柔雾粉折叠伞", style: "compact_fold", primaryColor: 0xa66b74, accentColor: 0x2c2529 },
  { id: "olive_fold", label: "橄榄绿户外折伞", style: "compact_fold", primaryColor: 0x4b5c43, accentColor: 0x1e241c },
  { id: "ochre_fold", label: "姜黄法式晴雨伞", style: "compact_fold", primaryColor: 0xc49539, accentColor: 0x3d2e18 },
  { id: "golf_typhoon", label: "双层抗台风高尔夫伞", style: "golf_double", primaryColor: 0x1b263b, accentColor: 0xdbe4ee },
  { id: "oilpaper_red", label: "岭南朱红油纸伞", style: "oilpaper_canton", primaryColor: 0x9b2c2c, accentColor: 0xc69c6d },
];

/** Deterministically pick a unique umbrella style/color for each NPC name. */
export function pickNpcUmbrellaSpec(name: string): UmbrellaSpec {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  return UMBRELLA_CATALOG[Math.abs(h) % UMBRELLA_CATALOG.length]!;
}

export interface RaincoatSpec {
  id: string;
  label: string;
  color: number;
  trimColor: number;
  translucent?: boolean;
  /** Opacity of colored vinyl on the long coat. */
  shellOpacity?: number;
  longCut?: true;
}

export const NPC_RAINCOAT_CATALOG: ReadonlyArray<RaincoatSpec> = [
  { id: "coat_clear", label: "磨砂透明连帽雨衣", color: 0xe6f2ff, trimColor: 0x1e293b, translucent: true },
  { id: "coat_yellow", label: "明黄反光防风雨衣", color: 0xeab308, trimColor: 0x1e293b },
  { id: "coat_navy", label: "藏青长款冲锋雨衣", color: 0x1e3a5f, trimColor: 0x94a3b8 },
  { id: "coat_olive", label: "军绿机能防水雨披", color: 0x3f523a, trimColor: 0x1c1f1a },
  { id: "coat_blue", label: "晴空蓝骑行雨披", color: 0x0284c7, trimColor: 0xe2e8f0 },
  { id: "coat_burgundy", label: "绯红亮面长款连帽雨衣", color: 0xd60927, trimColor: 0x8b0b1a, longCut: true },
];

export const RAINCOAT_CATALOG: ReadonlyArray<RaincoatSpec> = [
  ...NPC_RAINCOAT_CATALOG,
  { id: "long_sunflower", label: "向日葵黄长款雨衣", color: 0xf5bf29, trimColor: 0x896022, longCut: true },
  { id: "long_ink", label: "墨黑长款雨衣", color: 0x252932, trimColor: 0x3f4854, longCut: true },
  { id: "long_navy", label: "海军蓝长款雨衣", color: 0x243d78, trimColor: 0x142749, longCut: true },
  { id: "long_pine", label: "松柏绿长款雨衣", color: 0x207253, trimColor: 0x174836, longCut: true },
  { id: "long_ivory", label: "象牙白长款雨衣", color: 0xf1e8d7, trimColor: 0xb6a999, longCut: true },
  { id: "long_pink", label: "珊瑚粉长款雨衣", color: 0xe6819f, trimColor: 0xab4b68, longCut: true },
  { id: "long_orange", label: "橘橙长款雨衣", color: 0xf47721, trimColor: 0x9b3c16, longCut: true },
  { id: "long_clear", label: "无色透明长款雨衣", color: 0xf3f8ff, trimColor: 0xcdd8e2, translucent: true, shellOpacity: 0.24, longCut: true },
  { id: "long_clear_blue", label: "冰蓝透明长款雨衣", color: 0x92caff, trimColor: 0x4990c8, translucent: true, shellOpacity: 0.38, longCut: true },
  { id: "long_clear_amber", label: "琥珀黄透明长款雨衣", color: 0xffd47b, trimColor: 0xbe761f, translucent: true, shellOpacity: 0.38, longCut: true },
  { id: "long_clear_rose", label: "玫瑰粉透明长款雨衣", color: 0xff9db7, trimColor: 0xc55680, translucent: true, shellOpacity: 0.38, longCut: true },
  { id: "long_clear_mint", label: "薄荷绿透明长款雨衣", color: 0x8ddfc2, trimColor: 0x3a9a78, translucent: true, shellOpacity: 0.34, longCut: true },
];

const longCoatMaterials = new Map<string, Map<THREE.Material, THREE.Material>>();


let _worldRaining = false;
export function setWorldRainState(active: boolean): void {
  _worldRaining = active;
}
export function isWorldRaining(): boolean {
  return _worldRaining;
}

const _initMonth = new Date().getMonth() + 1;
let _worldTempC = _initMonth === 12 || _initMonth <= 2 ? 15 : _initMonth === 3 || _initMonth === 11 ? 20 : 26;
export function setWorldTemperatureC(tempC: number): void {
  if (Number.isFinite(tempC)) _worldTempC = tempC;
}
export function getWorldTemperatureC(): number {
  return _worldTempC;
}

const _raincoatCache = new Map<string, THREE.Group>();
const raincoatModels = new Map<string, Promise<THREE.Group>>();

function upgradeRaincoatToBlender(target: THREE.Group, spec: RaincoatSpec, onFit?: (visual: THREE.Group) => void): void {
  const asset = spec.longCut ? "raincoat-scarlet-long.glb?v=scarlet-fit-3" : "raincoat-commuter.glb?v=coat-motion-4";
  let loading = raincoatModels.get(asset);
  if (!loading) {
    loading = createGLTFLoader().loadAsync(`./models/world/wardrobe/${asset}`).then(({ scene }) => scene);
    raincoatModels.set(asset, loading);
  }
  void loading.then((source) => {
    if (!target.parent) return;
    const visual = source.clone(true);
    let materials = spec.longCut ? longCoatMaterials.get(spec.id) : undefined;
    if (!materials) {
      materials = new Map<THREE.Material, THREE.Material>();
      if (spec.longCut) longCoatMaterials.set(spec.id, materials);
    }
    visual.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      const tint = (input: THREE.Material): THREE.Material => {
        let out = materials.get(input);
        if (!out) {
          out = input.clone();
          if (out instanceof THREE.MeshStandardMaterial) {
            const shell = /waterproof shell/i.test(out.name);
            if (shell) {
              out.color.setHex(spec.color);
              out.side = THREE.DoubleSide;
            } else if (spec.longCut) {
              out.color.setHex(spec.trimColor);
            }
            if (spec.translucent && (shell || (spec.longCut && !/snaps/i.test(out.name)))) {
              out.transparent = true;
              out.side = THREE.DoubleSide;
              out.opacity = shell ? (spec.shellOpacity ?? 0.64) : Math.min(0.68, (spec.shellOpacity ?? 0.38) + 0.15);
              if (spec.longCut) {
                // Thin tinted vinyl retains specular response in the normal
                // transparent pass, without a separate refraction render.
                out.depthWrite = false;
                out.forceSinglePass = true;
              }
            }
          }
          materials.set(input, out);
        }
        return out;
      };
      node.material = Array.isArray(node.material) ? node.material.map(tint) : tint(node.material);
      node.castShadow = false;
      node.receiveShadow = true;
    });
    target.clear();
    visual.name = "raincoat-blender-fit";
    target.add(visual);
    onFit?.(visual);
  }).catch(() => {
    if (raincoatModels.get(asset) === loading) raincoatModels.delete(asset);
  });
}

/**
 * Build a sculpted 3D waterproof hooded raincoat / poncho shell (shared GPU geometry & materials).
 * Local origin `(0, 0, 0)` is the character's feet; shell drapes cleanly over shoulders, torso & head hood.
 */
export function buildRaincoatMesh(spec: RaincoatSpec, onFit?: (visual: THREE.Group) => void): THREE.Group {
  const cached = _raincoatCache.get(spec.id);
  if (cached) {
    const instance = cached.clone(true);
    upgradeRaincoatToBlender(instance, spec, onFit);
    return instance;
  }

  const g = new THREE.Group();
  g.name = `raincoat-${spec.id}`;

  const mat = spec.translucent
    ? new THREE.MeshPhysicalMaterial({
        color: spec.color,
        roughness: 0.16,
        metalness: 0.04,
        clearcoat: 0.85,
        clearcoatRoughness: 0.18,
        transparent: true,
        opacity: spec.shellOpacity ?? 0.39,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    : new THREE.MeshStandardMaterial({
        color: spec.color,
        roughness: 0.26,
        metalness: 0.08,
        side: THREE.DoubleSide,
      });
  const trimMat = new THREE.MeshStandardMaterial({ color: spec.trimColor, roughness: 0.42, metalness: 0.15 });

  // Tapered waterproof poncho / trench cloak draping from collar (y=1.42) down to knees (y=0.62)
  const cloakPts = [
    new THREE.Vector2(0.13, 1.44),
    new THREE.Vector2(0.28, 1.36),
    new THREE.Vector2(0.30, 1.08),
    new THREE.Vector2(0.34, 0.72),
    new THREE.Vector2(0.36, 0.62),
  ];
  const cloak = new THREE.Mesh(new THREE.LatheGeometry(cloakPts, 16), mat);
  cloak.scale.set(1.0, 1.0, 0.72); // Elliptical human torso depth
  g.add(cloak);

  // Sculpted waterproof hood over back & top of head (open face in front +Z)
  const hood = new THREE.Mesh(
    new THREE.SphereGeometry(0.165, 14, 12, Math.PI * 0.18, Math.PI * 1.64, 0, Math.PI * 0.72),
    mat,
  );
  hood.position.set(0, 1.59, -0.01);
  hood.rotation.y = Math.PI;
  g.add(hood);

  // Subtle reflective safety trim band across chest/hem
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.011, 6, 16), trimMat);
  band.rotation.x = Math.PI / 2;
  band.scale.set(1.0, 0.72, 1.0);
  band.position.y = 0.88;
  g.add(band);

  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = false;
      o.receiveShadow = true;
    }
  });

  _raincoatCache.set(spec.id, g);
  const instance = g.clone(true);
  upgradeRaincoatToBlender(instance, spec, onFit);
  return instance;
}

const _templateCache = new Map<string, THREE.Group>();

/**
 * Build a sculpted 3D umbrella mesh group (clones lightweight Mesh wrappers while
 * sharing underlying BufferGeometry & Material per style/color so 20+ rainy NPCs
 * add ZERO duplicate GPU geometry/material allocations!).
 * Local origin `(0, 0, 0)` is the hand grip point; canopy sits cleanly overhead at `y ~ 0.68..0.85m`.
 */
export function buildUmbrellaMesh(spec: UmbrellaSpec): THREE.Group {
  const cached = _templateCache.get(spec.id);
  if (cached) return cached.clone(true);

  const g = new THREE.Group();
  g.name = `umbrella-${spec.id}`;
  const canopyAssembly = new THREE.Group();
  canopyAssembly.name = "umbrella-canopy-assembly";
  g.add(canopyAssembly);

  const shaftLen = spec.style === "compact_fold" ? 0.68 : spec.style === "golf_double" ? 0.90 : 0.80;
  const radius =
    spec.style === "golf_double"
      ? 0.68
      : spec.style === "transparent_dome"
        ? 0.50
        : spec.style === "compact_fold"
          ? 0.52
          : spec.style === "oilpaper_canton"
            ? 0.56
            : 0.58;
  const ribs =
    spec.style === "oilpaper_canton"
      ? 16
      : spec.style === "classic_long" || spec.style === "golf_double"
        ? 12
        : 8;

  // 1. Shaft & handle. The local origin is the actual palm grip centre:
  // the shaft starts just above the palm and the hook stays below it.
  const shaftMat = new THREE.MeshStandardMaterial({
    color: spec.style === "oilpaper_canton" ? 0xb58952 : 0x2a2f36,
    roughness: spec.style === "oilpaper_canton" ? 0.68 : 0.30,
    metalness: spec.style === "oilpaper_canton" ? 0.05 : 0.78,
  });
  const shaftStartY = 0.075;
  // Shaft and ferrule share one material and stay stationary when the canopy folds.
  const shaft = new THREE.CylinderGeometry(0.008, 0.009, shaftLen - shaftStartY, 8)
    .translate(0, (shaftLen + shaftStartY) * 0.5, 0);
  const ferrule = new THREE.ConeGeometry(0.012, 0.06, 8).translate(0, shaftLen + 0.04, 0);
  const metalwork = mergeGeometries([shaft, ferrule], false)!;
  shaft.dispose();
  ferrule.dispose();
  g.add(new THREE.Mesh(metalwork, shaftMat));

  const handleMat = new THREE.MeshStandardMaterial({
    color: spec.accentColor,
    roughness: 0.48,
    metalness: 0.12,
  });
  if (spec.style === "classic_long" || spec.style === "transparent_dome") {
    // Continuous straight grip section that fills the fist (origin) and joins
    // the shaft above to the J-hook below — no floating gap inside the hand.
    const gripLen = shaftStartY + 0.085 + 0.004;
    const gripBar = new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0145, gripLen, 10), handleMat);
    gripBar.position.y = (shaftStartY - 0.085) * 0.5;
    g.add(gripBar);
    // Classic J-hook curved handle below grip
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.013, 8, 12, Math.PI), handleMat);
    hook.rotation.z = Math.PI;
    hook.position.set(0.042, -0.085, 0);
    g.add(hook);
  } else {
    // Ergonomic straight matte grip
    // Spans the whole fist and overlaps the shaft base so nothing floats.
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.015, 0.14, 10), handleMat);
    grip.position.y = shaftStartY - 0.062;
    g.add(grip);
  }

  // 2. Sculpted Radial Canopy (Lathe profile gives authentic curved dome / arch / conical pagoda shape!)
  const pts: THREE.Vector2[] = [];
  if (spec.style === "transparent_dome") {
    // Deep birdcage dome profile
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const r = Math.sin(t * Math.PI * 0.54) * radius;
      const y = shaftLen + 0.02 - (1 - Math.cos(t * Math.PI * 0.54)) * 0.34;
      pts.push(new THREE.Vector2(Math.max(0.004, r), y));
    }
  } else if (spec.style === "oilpaper_canton") {
    // Crisp flat-conical Lingnan oil-paper profile
    pts.push(new THREE.Vector2(0.006, shaftLen + 0.03));
    pts.push(new THREE.Vector2(radius * 0.5, shaftLen - 0.05));
    pts.push(new THREE.Vector2(radius, shaftLen - 0.14));
  } else {
    // Graceful arched classic / folding / golf canopy
    const drop = spec.style === "compact_fold" ? 0.15 : 0.21;
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const r = t * radius;
      const y = shaftLen + 0.02 - Math.pow(t, 1.85) * drop;
      pts.push(new THREE.Vector2(Math.max(0.005, r), y));
    }
  }

  const canopyGeo = new THREE.LatheGeometry(pts, ribs);
  const canopyMat = spec.transparent
    ? new THREE.MeshPhysicalMaterial({
        color: spec.primaryColor,
        roughness: 0.08,
        metalness: 0.05,
        // Thin plastic needs a see-through tint and a specular highlight.
        // Screen-space transmission would redraw every opaque street mesh.
        clearcoat: 1,
        clearcoatRoughness: 0.12,
        transparent: true,
        opacity: 0.29,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    : new THREE.MeshStandardMaterial({
        color: spec.primaryColor,
        roughness: spec.style === "oilpaper_canton" ? 0.56 : 0.44,
        metalness: 0.04,
        side: THREE.DoubleSide,
      });
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopyAssembly.add(canopy);

  // Trim rim ring for transparent birdcage & oilpaper umbrellas
  if (spec.style === "transparent_dome" || spec.style === "oilpaper_canton") {
    const lastPt = pts[pts.length - 1]!;
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(lastPt.x, 0.009, 6, ribs),
      new THREE.MeshStandardMaterial({ color: spec.accentColor, roughness: 0.45 }),
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = lastPt.y;
    canopyAssembly.add(rim);
  }

  // Second vented upper tier for windproof double-layer golf umbrella
  if (spec.style === "golf_double") {
    const topPts = pts.slice(0, 4).map((p) => new THREE.Vector2(p.x * 1.15, p.y + 0.045));
    const topTier = new THREE.Mesh(
      new THREE.LatheGeometry(topPts, ribs),
      new THREE.MeshStandardMaterial({ color: spec.accentColor, roughness: 0.40, side: THREE.DoubleSide }),
    );
    canopyAssembly.add(topTier);
  }

  // Disable shadow casting on lightweight umbrellas so rainy crowds stay 60+ FPS
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = false;
      o.receiveShadow = true;
    }
  });

  _templateCache.set(spec.id, g);
  return g.clone(true);
}
