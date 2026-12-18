/**
 * Bay Area Life 2.0 — High-Resolution Parametric 3D Asset Factory
 *
 * Inspired by Polyfork's "Models-as-Code" & Cohesive Parametric Kit architecture
 * (typed parameter knobs, zero-latency ES module factories returning `THREE.Group`),
 * but strictly engineered for HIGH-DETAIL, HIGH-SUBDIVISION, SMOOTH-CURVED PBR REALISM
 * (NO low-poly blocky primitives!).
 *
 * Architectural principles:
 *   1. High-Subdivision Smooth Geometry:
 *      - Radial segments 32–48, tubular segments 48–72
 *      - `THREE.LatheGeometry` for upturned Cantonese eaves, aerodynamic LiDAR domes,
 *        porcelain finials, and palace lanterns
 *      - `THREE.ExtrudeGeometry` with smooth multi-segment bevels for structural ribs & hulls
 *      - `THREE.TubeGeometry` along `CatmullRomCurve3` splines for fluid kinetic sculptures,
 *        curved architectural roof ridges, and continuous neon light strips
 *   2. High-Resolution Procedural PBR Materials (512x512 Canvas Albedo + Roughness/Metalness/Clearcoat):
 *      - Glazed Lingnan ceramic roof tiles with specular clearcoat
 *      - Brushed anodized aluminum & carbon-fiber architectural ribs
 *      - Warm cedar/teak timber slats with fine wood grain
 *      - High-resolution LED transit matrix boards & glowing autonomous vehicle telemetry rings
 *   3. Real-Time Tunable Parameter Knobs (`ParametricKitConfig`):
 *      - Exposed to the in-game "参数化高精资产与 3D 沙盘工坊" customizer so players can adjust
 *        eave curvature, architectural tier count, neon color temperature, autonomous shuttle
 *        accent hue, and kinetic sculpture speed in real time.
 */

import * as THREE from "three";

export interface ParametricKitConfig {
  /** Lingnan pavilion roof tiers (1 to 3) */
  pavilionTiers: number;
  /** Upturned eave curvature multiplier (0.5 to 1.6) */
  eaveCurvature: number;
  /** Glazed tile color preset: "emerald" | "imperialGold" | "cobaltBlue" | "cinnabar" */
  tilePalette: "emerald" | "imperialGold" | "cobaltBlue" | "cinnabar";
  /** Cyber transit shelter & RoboTaxi neon accent color hex */
  neonAccentHex: string;
  /** Neon & emissive glow multiplier (0.4 to 2.5) */
  neonIntensity: number;
  /** Kinetic sculpture & LiDAR rotation speed multiplier (0.2 to 2.5) */
  kineticSpeed: number;
  /** Scale multiplier for street-placed parametric architecture (0.75 to 1.45) */
  kitScale: number;
}

export const DEFAULT_PARAMETRIC_KIT_CONFIG: ParametricKitConfig = {
  pavilionTiers: 2,
  eaveCurvature: 1.15,
  tilePalette: "imperialGold",
  neonAccentHex: "#00f0ff",
  neonIntensity: 1.35,
  kineticSpeed: 1.0,
  kitScale: 1.0,
};

const TILE_PALETTE_COLORS: Record<ParametricKitConfig["tilePalette"], { main: number; ridge: number; hex: string }> = {
  imperialGold: { main: 0xd99b26, ridge: 0xf7c948, hex: "#d99b26" },
  emerald: { main: 0x167c5c, ridge: 0x34b38a, hex: "#167c5c" },
  cobaltBlue: { main: 0x1d4e9e, ridge: 0x4b83db, hex: "#1d4e9e" },
  cinnabar: { main: 0xa82820, ridge: 0xd94b3d, hex: "#a82820" },
};

const textureCache = new Map<string, THREE.Texture>();

function makeGlazedTileTexture(palette: ParametricKitConfig["tilePalette"]): THREE.Texture | null {
  if (typeof document === "undefined") return null;
  const key = `glazed-tile:${palette}`;
  if (textureCache.has(key)) return textureCache.get(key)!;

  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const baseHex = TILE_PALETTE_COLORS[palette].hex;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  // High-res cylindrical glazed barrel tile ribs (筒瓦纹理)
  const cols = 16;
  const colW = 512 / cols;
  for (let c = 0; c < cols; c++) {
    const x = c * colW;
    const grad = ctx.createLinearGradient(x, 0, x + colW, 0);
    grad.addColorStop(0, "rgba(0,0,0,0.34)");
    grad.addColorStop(0.28, "rgba(255,255,255,0.26)");
    grad.addColorStop(0.52, "rgba(255,255,255,0.06)");
    grad.addColorStop(0.85, "rgba(0,0,0,0.18)");
    grad.addColorStop(1, "rgba(0,0,0,0.36)");
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, colW, 512);
  }
  // Horizontal overlapping tile drip edges
  const rows = 12;
  const rowH = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    ctx.strokeStyle = "rgba(15, 20, 25, 0.35)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let c = 0; c < cols; c++) {
      ctx.arc(c * colW + colW * 0.5, y, colW * 0.48, 0.1 * Math.PI, 0.9 * Math.PI);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  textureCache.set(key, tex);
  return tex;
}

function makeTimberGrainTexture(): THREE.Texture | null {
  if (typeof document === "undefined") return null;
  const key = "highres-timber-grain";
  if (textureCache.has(key)) return textureCache.get(key)!;

  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, "#7c4728");
  grad.addColorStop(0.5, "#8f5330");
  grad.addColorStop(1, "#6b3c20");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  for (let i = 0; i < 90; i++) {
    const y = (i / 90) * 256;
    ctx.strokeStyle = i % 2 === 0 ? "rgba(38,18,8,0.18)" : "rgba(255,215,175,0.09)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) {
      ctx.lineTo(x, y + Math.sin(x * 0.025 + i * 0.5) * 2.8);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  textureCache.set(key, tex);
  return tex;
}

function makeTransitScreenTexture(cityTitle: string, accentHex: string): THREE.Texture | null {
  if (typeof document === "undefined") return null;
  const key = `transit-screen:${cityTitle}:${accentHex}`;
  if (textureCache.has(key)) return textureCache.get(key)!;

  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#07111e";
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 496, 240);

  ctx.fillStyle = accentHex;
  ctx.font = "900 26px system-ui, -apple-system, sans-serif";
  ctx.fillText(`🚄 ${cityTitle} · 智慧无人接驳站`, 24, 48);

  ctx.fillStyle = "#e6f4ff";
  ctx.font = "700 20px system-ui, -apple-system, sans-serif";
  ctx.fillText("🤖 R1 湾区科创环线      即将进站 · 1 min", 26, 98);
  ctx.fillText("🚌 B8 滨海文旅观光线    下一班 · 3 min", 26, 138);
  ctx.fillText("⛴  W2 跨湾游船码头专线  准点运行 · 5 min", 26, 178);

  ctx.fillStyle = "rgba(0, 240, 255, 0.16)";
  ctx.fillRect(24, 200, 464, 30);
  ctx.fillStyle = "#98f5ff";
  ctx.font = "700 15px system-ui, -apple-system, sans-serif";
  ctx.fillText("5G-A 车路协同 · 实时海雾能见度优良 · 全城零碳微循环", 34, 221);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(key, tex);
  return tex;
}

/**
 * 1. High-Resolution Lingnan Glazed Pavilion (`cantonese-pavilion` · 岭南飞檐琉璃亭阁)
 * Uses smooth `LatheGeometry` curved roofs with upturned flying eaves (飞檐翘角),
 * glazed ceramic tile PBR clearcoat, carved stone plinths, and glowing palace lanterns.
 */
export function buildHighResCantonesePavilion(config: ParametricKitConfig = DEFAULT_PARAMETRIC_KIT_CONFIG): THREE.Group {
  const group = new THREE.Group();
  group.name = "Parametric_CantonesePavilion";

  const tiers = THREE.MathUtils.clamp(Math.round(config.pavilionTiers), 1, 3);
  const curveBoost = THREE.MathUtils.clamp(config.eaveCurvature, 0.5, 1.6);
  const palette = TILE_PALETTE_COLORS[config.tilePalette] ?? TILE_PALETTE_COLORS.imperialGold;
  const tileTex = makeGlazedTileTexture(config.tilePalette);
  const timberTex = makeTimberGrainTexture();

  // Multi-stepped granite podium with smooth chamfered moulding
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xd8d3c8,
    roughness: 0.72,
    metalness: 0.08,
  });
  const basePodium = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.75, 0.42, 32), stoneMat);
  basePodium.position.y = 0.21;
  basePodium.receiveShadow = true;
  basePodium.castShadow = true;
  group.add(basePodium);

  const upperDeck = new THREE.Mesh(new THREE.CylinderGeometry(3.85, 4.1, 0.24, 32), stoneMat);
  upperDeck.position.y = 0.54;
  upperDeck.receiveShadow = true;
  group.add(upperDeck);

  // 8 vermilion lacquered columns with carved granite drum plinths (柱础)
  const lacquerMat = new THREE.MeshPhysicalMaterial({
    color: 0x9e1f18,
    map: timberTex,
    roughness: 0.28,
    metalness: 0.06,
    clearcoat: 0.85,
    clearcoatRoughness: 0.18,
  });
  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: 0xf4c44e,
    roughness: 0.25,
    metalness: 0.86,
  });

  const colRadius = 3.15;
  const colHeight = 3.1;
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const cx = Math.cos(angle) * colRadius;
    const cz = Math.sin(angle) * colRadius;

    // Carved drum plinth (抱鼓石柱础) via high-segment LatheGeometry
    const plinthPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.28, 0),
      new THREE.Vector2(0.32, 0.12),
      new THREE.Vector2(0.27, 0.26),
      new THREE.Vector2(0.21, 0.34),
    ];
    const plinth = new THREE.Mesh(new THREE.LatheGeometry(plinthPts, 28), stoneMat);
    plinth.position.set(cx, 0.66, cz);
    group.add(plinth);

    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, colHeight, 28), lacquerMat);
    col.position.set(cx, 0.66 + 0.34 + colHeight * 0.5, cz);
    col.castShadow = true;
    group.add(col);

    // Golden capital ring (斗拱金箍)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.035, 16, 32), goldTrimMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(cx, 0.66 + 0.34 + colHeight - 0.12, cz);
    group.add(ring);
  }

  // Glazed ceramic roof material with Physical clearcoat specular shine
  const roofMat = new THREE.MeshPhysicalMaterial({
    color: palette.main,
    map: tileTex,
    roughness: 0.24,
    metalness: 0.12,
    clearcoat: 0.92,
    clearcoatRoughness: 0.14,
    side: THREE.DoubleSide,
  });
  const ridgeMat = new THREE.MeshStandardMaterial({
    color: palette.ridge,
    roughness: 0.3,
    metalness: 0.45,
  });

  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffd27d,
    emissive: new THREE.Color(0xff5e1a),
    emissiveIntensity: 1.4 * config.neonIntensity,
    roughness: 0.25,
  });

  // Parametric multi-tier curved roofs with upturned flying eaves
  let tierBaseY = 0.66 + 0.34 + colHeight - 0.1;
  for (let t = 0; t < tiers; t++) {
    const scale = Math.pow(0.76, t);
    const outerR = 4.65 * scale;
    const tierH = 1.65 * scale;

    // Smooth concave catenary profile with upturned flying eave lip
    const profilePoints: THREE.Vector2[] = [];
    const steps = 22;
    for (let s = 0; s <= steps; s++) {
      const u = s / steps; // 0 at apex, 1 at eave tip
      const r = u * outerR;
      const sag = Math.pow(u, 1.55) * tierH;
      const upturn = Math.pow(Math.max(0, u - 0.72) / 0.28, 2.2) * (0.34 * curveBoost * scale);
      const y = tierH - sag + upturn;
      profilePoints.push(new THREE.Vector2(Math.max(0.02, r), y));
    }

    // 16-sided smooth radial lathe with soft ridge curvature
    const roofGeo = new THREE.LatheGeometry(profilePoints, 32);
    roofGeo.computeVertexNormals();
    const roofMesh = new THREE.Mesh(roofGeo, roofMat);
    roofMesh.position.y = tierBaseY;
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    group.add(roofMesh);

    // 8 curved flying eave ribs (戗脊) with upturned dragon-tail finials
    for (let r = 0; r < 8; r++) {
      const angle = (r / 8) * Math.PI * 2;
      const ribPts: THREE.Vector3[] = [];
      for (let k = 0; k <= 10; k++) {
        const u = k / 10;
        const rad = u * (outerR + 0.18 * scale);
        const sag = Math.pow(u, 1.55) * tierH;
        const upturn = Math.pow(Math.max(0, u - 0.68) / 0.32, 2.1) * (0.48 * curveBoost * scale);
        const y = tierBaseY + tierH - sag + upturn + 0.04;
        ribPts.push(new THREE.Vector3(Math.cos(angle) * rad, y, Math.sin(angle) * rad));
      }
      const curve = new THREE.CatmullRomCurve3(ribPts);
      const ribGeo = new THREE.TubeGeometry(curve, 24, 0.045 * scale, 12, false);
      const ribMesh = new THREE.Mesh(ribGeo, ridgeMat);
      group.add(ribMesh);

      // Hanging palace lantern under each eave tip on bottom tier
      if (t === 0) {
        const tip = ribPts[ribPts.length - 1]!;
        const lanternPts = [
          new THREE.Vector2(0.01, 0),
          new THREE.Vector2(0.16, 0.08),
          new THREE.Vector2(0.22, 0.22),
          new THREE.Vector2(0.16, 0.36),
          new THREE.Vector2(0.01, 0.42),
        ];
        const lantern = new THREE.Mesh(new THREE.LatheGeometry(lanternPts, 24), lanternGlowMat);
        lantern.position.set(tip.x * 0.94, tip.y - 0.45, tip.z * 0.94);
        group.add(lantern);
      }
    }

    // Neck cylinder between tiers
    if (t < tiers - 1) {
      const neck = new THREE.Mesh(
        new THREE.CylinderGeometry(outerR * 0.42, outerR * 0.46, 0.65 * scale, 24),
        lacquerMat,
      );
      neck.position.y = tierBaseY + tierH * 0.72;
      group.add(neck);
    }

    tierBaseY += tierH * 0.86;
  }

  // Porcelain gourd finial (宝顶葫芦刹) on the top apex
  const finialPts = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(0.26, 0.14),
    new THREE.Vector2(0.14, 0.34),
    new THREE.Vector2(0.2, 0.52),
    new THREE.Vector2(0.06, 0.76),
    new THREE.Vector2(0.01, 0.98),
  ];
  const finial = new THREE.Mesh(new THREE.LatheGeometry(finialPts, 28), goldTrimMat);
  finial.position.y = tierBaseY + 0.08;
  group.add(finial);

  group.scale.setScalar(config.kitScale);
  return group;
}

/**
 * 2. High-Resolution Cyber Transit Cantilever Shelter (`cyber-tram-shelter` · 湾区智能悬挑公交/有轨电车站台)
 * Smooth extruded brushed-aluminum cantilever arches, double-curved laminated glass roof,
 * high-res LED transit matrix board, and ergonomic curved teak bench.
 */
export function buildHighResCyberShelter(
  cityTitle = "深圳湾",
  config: ParametricKitConfig = DEFAULT_PARAMETRIC_KIT_CONFIG,
): THREE.Group {
  const group = new THREE.Group();
  group.name = "Parametric_CyberTransitShelter";

  const accentColor = new THREE.Color(config.neonAccentHex);
  const aluminumMat = new THREE.MeshPhysicalMaterial({
    color: 0xd5dde6,
    roughness: 0.24,
    metalness: 0.88,
    clearcoat: 0.55,
  });
  const darkAlloyMat = new THREE.MeshStandardMaterial({
    color: 0x1d2633,
    roughness: 0.35,
    metalness: 0.78,
  });
  const glassCanopyMat = new THREE.MeshPhysicalMaterial({
    color: 0x8ad8ff,
    roughness: 0.08,
    metalness: 0.05,
    // Thin tinted glazing preserves reflections without a second street pass.
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    clearcoat: 1.0,
  });
  const neonEdgeMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 1.5 * config.neonIntensity,
    roughness: 0.2,
  });

  // Curved cantilevered structural C-ribs using CatmullRom TubeGeometry
  for (const xOff of [-2.4, 0, 2.4]) {
    const ribCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(xOff, 0.05, -0.85),
      new THREE.Vector3(xOff, 1.5, -0.92),
      new THREE.Vector3(xOff, 2.85, -0.7),
      new THREE.Vector3(xOff, 3.25, 0.35),
      new THREE.Vector3(xOff, 3.18, 1.35),
    ]);
    const ribMesh = new THREE.Mesh(new THREE.TubeGeometry(ribCurve, 36, 0.09, 18, false), aluminumMat);
    ribMesh.castShadow = true;
    group.add(ribMesh);
  }

  // Curved glass canopy deck spanning across the 3 cantilevered ribs
  const canopyCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.75, 3.12, -0.65),
    new THREE.Vector3(0, 3.28, 0.35),
    new THREE.Vector3(2.75, 3.12, -0.65),
  ]);
  void canopyCurve;
  const canopyGeo = new THREE.CylinderGeometry(3.2, 3.2, 5.6, 36, 1, true, -0.34, 0.68);
  const canopy = new THREE.Mesh(canopyGeo, glassCanopyMat);
  canopy.rotation.z = Math.PI / 2;
  canopy.position.set(0, 0.12, 0.35);
  group.add(canopy);

  // Glowing LED edge halo around canopy perimeter
  const haloBar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 5.56, 20), neonEdgeMat);
  haloBar.rotation.z = Math.PI / 2;
  haloBar.position.set(0, 3.18, 1.35);
  group.add(haloBar);

  // Smart Transit E-Ink / OLED Matrix Screen Totem
  const screenTex = makeTransitScreenTexture(cityTitle, config.neonAccentHex);
  const totemFrame = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 2.6, 24), darkAlloyMat);
  totemFrame.position.set(1.55, 1.3, -0.55);
  group.add(totemFrame);

  const screenMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: screenTex,
    emissive: new THREE.Color(0x88e5ff),
    emissiveMap: screenTex,
    emissiveIntensity: 0.72 * config.neonIntensity,
    roughness: 0.18,
  });
  const screenPanel = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 0.88), screenMat);
  screenPanel.position.set(1.55, 1.72, -0.37);
  group.add(screenPanel);

  // Ergonomic wave-contoured teak bench
  const timberTex = makeTimberGrainTexture();
  const teakMat = new THREE.MeshPhysicalMaterial({
    color: 0x9c5d34,
    map: timberTex,
    roughness: 0.42,
    clearcoat: 0.5,
  });
  const benchCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.85, 0.52, -0.45),
    new THREE.Vector3(-0.6, 0.56, -0.38),
    new THREE.Vector3(0.55, 0.52, -0.45),
  ]);
  const benchSeat = new THREE.Mesh(new THREE.TubeGeometry(benchCurve, 32, 0.18, 18, false), teakMat);
  benchSeat.scale.set(1, 0.42, 1.35);
  benchSeat.position.y = 0.28;
  group.add(benchSeat);

  group.scale.setScalar(config.kitScale);
  return group;
}

/**
 * 3. High-Resolution Autonomous RoboTaxi / Cyber Shuttle (`autonomous-shuttle` · 湾区流线型无人驾驶巡航舱)
 * High-subdivision aerodynamic capsule hull, panoramic tinted glass dome,
 * rotating solid-state LiDAR array with pulsing cyan sensor ring, and smooth alloy wheels.
 */
export function buildHighResAutonomousShuttle(
  config: ParametricKitConfig = DEFAULT_PARAMETRIC_KIT_CONFIG,
): THREE.Group {
  const group = new THREE.Group();
  group.name = "Parametric_AutonomousShuttle";

  const accentColor = new THREE.Color(config.neonAccentHex);

  const pearlBodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4f7fb,
    roughness: 0.16,
    metalness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const glassDomeMat = new THREE.MeshPhysicalMaterial({
    color: 0x0d1b2a,
    roughness: 0.06,
    metalness: 0.12,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.88,
  });
  const lidarGlowMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 1.8 * config.neonIntensity,
    roughness: 0.15,
  });
  const tailGlowMat = new THREE.MeshStandardMaterial({
    color: 0xff2a4b,
    emissive: new THREE.Color(0xff1e38),
    emissiveIntensity: 1.6 * config.neonIntensity,
    roughness: 0.2,
  });

  // Aerodynamic lower body shell using smooth high-segment CapsuleGeometry
  const lowerHull = new THREE.Mesh(new THREE.CapsuleGeometry(0.95, 2.35, 24, 36), pearlBodyMat);
  lowerHull.rotation.x = Math.PI / 2;
  lowerHull.scale.set(1.08, 1.0, 0.58);
  lowerHull.position.y = 0.72;
  lowerHull.castShadow = true;
  group.add(lowerHull);

  // Wrap-around panoramic glass canopy cabin
  const cabinDome = new THREE.Mesh(new THREE.CapsuleGeometry(0.84, 1.75, 24, 36), glassDomeMat);
  cabinDome.rotation.x = Math.PI / 2;
  cabinDome.scale.set(1.04, 1.0, 0.66);
  cabinDome.position.set(0, 1.24, 0.05);
  group.add(cabinDome);

  // Continuous wrap-around autonomous LED light belt
  const beltCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-0.98, 0.74, 1.85),
      new THREE.Vector3(0, 0.76, 2.22),
      new THREE.Vector3(0.98, 0.74, 1.85),
      new THREE.Vector3(1.05, 0.74, 0),
      new THREE.Vector3(0.96, 0.78, -1.85),
      new THREE.Vector3(0, 0.8, -2.18),
      new THREE.Vector3(-0.96, 0.78, -1.85),
      new THREE.Vector3(-1.05, 0.74, 0),
    ],
    true,
  );
  const beltMesh = new THREE.Mesh(new THREE.TubeGeometry(beltCurve, 64, 0.036, 14, true), lidarGlowMat);
  group.add(beltMesh);

  // Rear red matrix brake light ribbon
  const rearBar = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 1.56, 20), tailGlowMat);
  rearBar.rotation.z = Math.PI / 2;
  rearBar.position.set(0, 0.96, -2.08);
  group.add(rearBar);

  // Roof LiDAR turret dome (rotates in animation loop)
  const turretGroup = new THREE.Group();
  turretGroup.name = "Shuttle_LiDAR_Turret";
  turretGroup.position.set(0, 1.84, 0.35);

  const turretPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.32, 0),
    new THREE.Vector2(0.28, 0.14),
    new THREE.Vector2(0.22, 0.24),
    new THREE.Vector2(0, 0.28),
  ];
  const turretBase = new THREE.Mesh(new THREE.LatheGeometry(turretPts, 28), pearlBodyMat);
  turretGroup.add(turretBase);

  const lidarRing = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.032, 16, 36), lidarGlowMat);
  lidarRing.rotation.x = Math.PI / 2;
  lidarRing.position.y = 0.14;
  turretGroup.add(lidarRing);
  group.add(turretGroup);

  // Ground holographic radar projection ring
  const groundHalo = new THREE.Mesh(
    new THREE.RingGeometry(2.25, 2.45, 48),
    new THREE.MeshBasicMaterial({
      color: accentColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.42,
    }),
  );
  groundHalo.name = "Shuttle_Ground_Halo";
  groundHalo.rotation.x = -Math.PI / 2;
  groundHalo.position.y = 0.04;
  group.add(groundHalo);

  // 4 aero-disc wheels
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.75, metalness: 0.15 });
  for (const [wx, wz] of [
    [-0.98, 1.28],
    [0.98, 1.28],
    [-0.98, -1.28],
    [0.98, -1.28],
  ] as const) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.26, 28), tireMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(wx, 0.38, wz);
    group.add(wheel);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.025, 12, 28), lidarGlowMat);
    rim.rotation.y = Math.PI / 2;
    rim.position.set(wx > 0 ? wx + 0.13 : wx - 0.13, 0.38, wz);
    group.add(rim);
  }

  return group;
}

/**
 * 4. High-Resolution Pearl River / Victoria Harbour Panoramic Cruiser (`pearl-river-cruiser` · 珠江/维港全景玻璃游船)
 * Smooth spline hull, wrap-around upper sky-deck, neon waterline trim, radar mast, and animated foam wake.
 */
export function buildHighResPearlRiverCruiser(
  config: ParametricKitConfig = DEFAULT_PARAMETRIC_KIT_CONFIG,
): THREE.Group {
  const group = new THREE.Group();
  group.name = "Parametric_PearlRiverCruiser";

  const accentColor = new THREE.Color(config.neonAccentHex);
  const hullMat = new THREE.MeshPhysicalMaterial({
    color: 0xf6f8fc,
    roughness: 0.18,
    metalness: 0.15,
    clearcoat: 0.95,
  });
  const deckGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x16324f,
    roughness: 0.08,
    metalness: 0.2,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.85,
  });
  const warmCabinGlow = new THREE.MeshStandardMaterial({
    color: 0xffe4a8,
    emissive: new THREE.Color(0xffae42),
    emissiveIntensity: 1.15 * config.neonIntensity,
    roughness: 0.25,
  });
  const neonTrimMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 1.65 * config.neonIntensity,
    roughness: 0.2,
  });

  // Streamlined yacht/cruiser hull built from extruded smooth Bezier shape
  const hullShape = new THREE.Shape();
  hullShape.moveTo(0, 6.2); // Sharp bow tip
  hullShape.bezierCurveTo(1.85, 4.4, 2.35, 1.8, 2.25, -4.6);
  hullShape.quadraticCurveTo(2.1, -5.8, 0, -5.9);
  hullShape.quadraticCurveTo(-2.1, -5.8, -2.25, -4.6);
  hullShape.bezierCurveTo(-2.35, 1.8, -1.85, 4.4, 0, 6.2);

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 1.25,
    bevelEnabled: true,
    bevelSegments: 8,
    steps: 2,
    bevelSize: 0.32,
    bevelThickness: 0.35,
  });
  hullGeo.rotateX(Math.PI / 2);
  const hullMesh = new THREE.Mesh(hullGeo, hullMat);
  hullMesh.position.y = 1.15;
  hullMesh.castShadow = true;
  group.add(hullMesh);

  // Panoramic main saloon glass deck
  const saloon = new THREE.Mesh(new THREE.CapsuleGeometry(1.48, 5.2, 20, 32), deckGlassMat);
  saloon.rotation.x = Math.PI / 2;
  saloon.scale.set(1.12, 1.0, 0.56);
  saloon.position.set(0, 1.75, -0.35);
  group.add(saloon);

  // Warm illuminated interior saloon core
  const innerCore = new THREE.Mesh(new THREE.CapsuleGeometry(1.18, 4.4, 16, 24), warmCabinGlow);
  innerCore.rotation.x = Math.PI / 2;
  innerCore.scale.set(1.05, 1.0, 0.45);
  innerCore.position.set(0, 1.68, -0.35);
  group.add(innerCore);

  // Neon waterline ribbon along both starboard & port sides
  const neonCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(0, 1.22, 6.35),
      new THREE.Vector3(2.15, 1.18, 2.2),
      new THREE.Vector3(2.32, 1.15, -4.5),
      new THREE.Vector3(0, 1.15, -5.95),
      new THREE.Vector3(-2.32, 1.15, -4.5),
      new THREE.Vector3(-2.15, 1.18, 2.2),
    ],
    true,
  );
  const neonBelt = new THREE.Mesh(new THREE.TubeGeometry(neonCurve, 64, 0.055, 14, true), neonTrimMat);
  group.add(neonBelt);

  // Swept-back radar arch on upper sky deck
  const archCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.35, 2.1, -1.8),
    new THREE.Vector3(-0.95, 3.35, -2.35),
    new THREE.Vector3(0, 3.55, -2.5),
    new THREE.Vector3(0.95, 3.35, -2.35),
    new THREE.Vector3(1.35, 2.1, -1.8),
  ]);
  const radarArch = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 32, 0.08, 16, false), hullMat);
  group.add(radarArch);

  // V-shaped foamy wake ribbon trailing behind the cruiser
  const wakeMat = new THREE.MeshBasicMaterial({
    color: 0xdff8ff,
    transparent: true,
    opacity: 0.48,
    side: THREE.DoubleSide,
  });
  for (const side of [-1, 1]) {
    const wakeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.8, 0.08, -5.8),
      new THREE.Vector3(side * 2.4, 0.06, -11.5),
      new THREE.Vector3(side * 4.2, 0.04, -18.0),
    ]);
    const wakeRibbon = new THREE.Mesh(new THREE.TubeGeometry(wakeCurve, 24, 0.28, 10, false), wakeMat);
    wakeRibbon.scale.set(1.8, 0.15, 1);
    group.add(wakeRibbon);
  }

  return group;
}

/**
 * 5. High-Resolution Kinetic Skyline Ribbon Sculpture (`kinetic-skyline-sculpture` · 城市广场流光莫比乌斯雕塑)
 * Smooth intertwined 72-segment 3D Mobius/trefoil metallic ribbons with clearcoat and neon core.
 */
export function buildHighResKineticSculpture(
  config: ParametricKitConfig = DEFAULT_PARAMETRIC_KIT_CONFIG,
): THREE.Group {
  const group = new THREE.Group();
  group.name = "Parametric_KineticSculpture";

  const accentColor = new THREE.Color(config.neonAccentHex);
  const podiumMat = new THREE.MeshStandardMaterial({
    color: 0x1e2530,
    roughness: 0.35,
    metalness: 0.65,
  });
  const podium = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.55, 0.55, 36), podiumMat);
  podium.position.y = 0.275;
  group.add(podium);

  // Trefoil / Mobius knot spline with 96 smooth sample points
  const knotPts: THREE.Vector3[] = [];
  const innerPts: THREE.Vector3[] = [];
  const samples = 96;
  for (let i = 0; i < samples; i++) {
    const t = (i / samples) * Math.PI * 2;
    const x = (Math.sin(t) + 1.8 * Math.sin(2 * t)) * 0.72;
    const y = (Math.cos(t) - 1.8 * Math.cos(2 * t)) * 0.72 + 2.95;
    const z = -Math.sin(3 * t) * 0.85;
    knotPts.push(new THREE.Vector3(x, y, z));
    innerPts.push(new THREE.Vector3(x * 0.88, y, z * 0.88));
  }

  const outerCurve = new THREE.CatmullRomCurve3(knotPts, true);
  const innerCurve = new THREE.CatmullRomCurve3(innerPts, true);

  const chromeMat = new THREE.MeshPhysicalMaterial({
    color: 0xf5d076,
    roughness: 0.14,
    metalness: 0.92,
    clearcoat: 1.0,
  });
  const neonMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 1.75 * config.neonIntensity,
    roughness: 0.15,
  });

  const rotorGroup = new THREE.Group();
  rotorGroup.name = "Kinetic_Rotor";
  const outerRibbon = new THREE.Mesh(new THREE.TubeGeometry(outerCurve, 96, 0.16, 20, true), chromeMat);
  outerRibbon.castShadow = true;
  rotorGroup.add(outerRibbon);

  const innerRibbon = new THREE.Mesh(new THREE.TubeGeometry(innerCurve, 96, 0.065, 16, true), neonMat);
  rotorGroup.add(innerRibbon);

  group.add(rotorGroup);
  group.scale.setScalar(config.kitScale);
  return group;
}
