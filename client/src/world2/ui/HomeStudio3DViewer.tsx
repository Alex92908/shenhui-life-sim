import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { createGLTFLoader } from "../gameplay/modelLoader";
import {
  getEffectiveFloorData,
  HOME_FLOORPLANS,
  HOME_FURNITURE_CATALOG,
  HOME_STYLE_PRESETS,
  type HomeBlueprint,
} from "../data/homeDesignerBlueprint";

export type Studio3DViewMode = "full3d" | "yard" | "exterior";

export interface HomeStudio3DViewerProps {
  blueprint: HomeBlueprint;
  mode: Studio3DViewMode;
}

export const HomeStudio3DViewer: React.FC<HomeStudio3DViewerProps> = ({ blueprint, mode }) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const orbitRef = useRef({
    yaw: mode === "yard" ? -0.58 : mode === "exterior" ? 0.55 : 0.0,
    pitch: mode === "full3d" ? 0.88 : mode === "yard" ? 0.56 : 0.34,
    dist: mode === "full3d" ? 24 : mode === "yard" ? 34 : 30,
    dragging: false,
    lastX: 0,
    lastY: 0,
  });

  // Reset ideal camera preset when switching between 全屋3D / 院子景观 / 整体外观
  useEffect(() => {
    orbitRef.current.yaw = mode === "yard" ? -0.52 : mode === "exterior" ? 0.62 : 0.05;
    orbitRef.current.pitch = mode === "full3d" ? 0.86 : mode === "yard" ? 0.54 : 0.32;
    orbitRef.current.dist = mode === "full3d" ? 23 : mode === "yard" ? 34 : 30;
  }, [mode, blueprint.floor]);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const width = Math.max(320, el.clientWidth || 720);
    const height = Math.max(280, el.clientHeight || 420);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    el.innerHTML = "";
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const isCinema = blueprint.lightingMood === "cinema";
    scene.background = new THREE.Color(mode === "full3d" ? 0xe5e7eb : isCinema ? 0x0f172a : 0xdbeafe);
    if (mode !== "full3d") {
      scene.fog = new THREE.FogExp2(isCinema ? 0x0f172a : 0xdbeafe, 0.0085);
    }

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.2, 220);

    // Studio & Sunlight Rig
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x94a3b8, isCinema ? 0.65 : 1.15);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(isCinema ? 0x93c5fd : 0xfff8eb, isCinema ? 0.95 : 1.65);
    sun.position.set(18, 28, 16);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -28;
    sun.shadow.camera.right = 28;
    sun.shadow.camera.top = 28;
    sun.shadow.camera.bottom = -28;
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0xe0f2fe, 0.45);
    fill.position.set(-16, 14, -12);
    scene.add(fill);

    const root = new THREE.Group();
    scene.add(root);

    const tpl = HOME_FLOORPLANS[blueprint.floorplanId] ?? HOME_FLOORPLANS.villa_pbr;
    const style = HOME_STYLE_PRESETS[blueprint.styleId] ?? HOME_STYLE_PRESETS.nordic;
    const floorData = getEffectiveFloorData(blueprint);
    const yard = blueprint.yard ?? { pool: true, garage: true, pergola: true, gardenTrees: true };
    const isGlassFacade = blueprint.facadeStyle === "glass";
    const isVilla = blueprint.floorplanId === "villa_pbr";

    const w = tpl.w;
    const d = tpl.d;
    const wallH = mode === "full3d" ? 2.15 : 3.4;

    const wallMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(style.wallHex), roughness: 0.58 });
    const trimMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(style.trimHex), roughness: 0.36, metalness: 0.2 });
    const walnutMat = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.44, metalness: 0.06 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.28, metalness: 0.78 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: 0.32,
      clearcoat: 1.0,
    });
    const addMesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, cast = true) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = cast;
      m.receiveShadow = true;
      root.add(m);
      return m;
    };

    // 1. Ground & Courtyard Landscape (院子景观 — always shown in Yard & Exterior, plus subtle studio base in Full3D)
    if (mode === "yard" || mode === "exterior") {
      addMesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshStandardMaterial({ color: 0x5c8d4f, roughness: 0.92 }), -2, -0.08, 0, false).rotation.x = -Math.PI / 2;
      // Stone Villa Plinth & Courtyard Walkway
      addMesh(new THREE.BoxGeometry(w + 5.0, 0.14, d + 5.0), new THREE.MeshStandardMaterial({ color: 0xded8ce, roughness: 0.65 }), 0, -0.02, 0, false);
      // Driveway to West Garage
      if (yard.garage && isVilla) {
        addMesh(new THREE.BoxGeometry(8.5, 0.08, 12.0), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.78 }), -w / 2 - 6.8, -0.04, 3.8, false);
      }
      // Stepping stones across front lawn
      for (let i = 0; i < 6; i++) {
        addMesh(new THREE.BoxGeometry(1.4, 0.06, 0.75), new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.72 }), -4.5, -0.04, d / 2 + 3.4 + i * 1.35, false);
      }
      // Perimeter Courtyard Low Wall + Glowing Pillar Lanterns
      const fenceMat = new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.65 });
      const glowMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xf59e0b, emissiveIntensity: 1.5 });
      addMesh(new THREE.BoxGeometry(44, 1.35, 0.35), fenceMat, -2.5, 0.68, -d / 2 - 11.5);
      addMesh(new THREE.BoxGeometry(0.35, 1.35, 32), fenceMat, 19.5, 0.68, -1.5);
      addMesh(new THREE.BoxGeometry(0.35, 1.35, 32), fenceMat, -24.5, 0.68, -1.5);
      for (const lx of [-18, -8, 2, 12, 19.5]) {
        addMesh(new THREE.BoxGeometry(0.55, 1.65, 0.55), fenceMat, lx, 0.82, -d / 2 - 11.5);
        addMesh(new THREE.BoxGeometry(0.32, 0.28, 0.32), glowMat, lx, 1.78, -d / 2 - 11.5, false);
      }
      // Infinity Swimming Pool (恒温无边泳池) + Teak Sun Deck + Loungers
      if (yard.pool) {
        const px = 4.2;
        const pz = d / 2 + 6.4;
        addMesh(new THREE.BoxGeometry(11.6, 0.14, 6.2), new THREE.MeshStandardMaterial({ color: 0xa47551, roughness: 0.55 }), px, 0.0, pz, false);
        const water = addMesh(
          new THREE.PlaneGeometry(9.8, 4.4),
          new THREE.MeshPhysicalMaterial({ color: 0x06b6d4, roughness: 0.08, clearcoat: 1.0, transparent: true, opacity: 0.88 }),
          px,
          0.08,
          pz,
          false,
        );
        water.rotation.x = -Math.PI / 2;
        // 2 Poolside Sun Loungers
        for (const lx of [px - 2.4, px + 0.2]) {
          addMesh(new THREE.BoxGeometry(0.75, 0.28, 1.85), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 }), lx, 0.22, pz + 3.9);
        }
      }
      // Garden Pergola Pavilion (庭院胡桃木凉亭)
      if (yard.pergola) {
        const gx = 13.8;
        const gz = -2.2;
        addMesh(new THREE.BoxGeometry(4.8, 0.14, 4.8), walnutMat, gx, 0.02, gz, false);
        for (const [cx, cz] of [[-2.1, -2.1], [2.1, -2.1], [-2.1, 2.1], [2.1, 2.1]] as const) {
          addMesh(new THREE.BoxGeometry(0.16, 2.8, 0.16), walnutMat, gx + cx, 1.4, gz + cz);
        }
        for (let s = -2.1; s <= 2.1; s += 0.6) {
          addMesh(new THREE.BoxGeometry(4.8, 0.09, 0.12), walnutMat, gx, 2.85, gz + s);
        }
      }
      // Sculpted Garden Trees & Shrubs (景观树)
      if (yard.gardenTrees) {
        const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3d2e, roughness: 0.85 });
        const leaf1 = new THREE.MeshStandardMaterial({ color: 0x2f6f3e, roughness: 0.78 });
        const leaf2 = new THREE.MeshStandardMaterial({ color: 0x3f8f4e, roughness: 0.76 });
        const treeCoords: [number, number, number][] = [
          [-14, -12, 1.25], [-5, -13, 1.1], [5, -12.5, 1.2], [15, -11, 1.3],
          [15.5, 5.5, 1.15], [-19.5, 4.5, 1.2], [-11, 10.5, 1.05], [14.5, 11, 1.1],
        ];
        for (const [tx, tz, sc] of treeCoords) {
          addMesh(new THREE.CylinderGeometry(0.16 * sc, 0.24 * sc, 2.1 * sc, 8), trunkMat, tx, 1.05 * sc, tz);
          addMesh(new THREE.SphereGeometry(1.25 * sc, 12, 10), leaf1, tx, 2.55 * sc, tz);
          addMesh(new THREE.SphereGeometry(0.9 * sc, 10, 8), leaf2, tx + 0.55 * sc, 3.1 * sc, tz - 0.3 * sc);
        }
      }
    } else {
      // Clean studio floor grid for 全屋3D
      const grid = new THREE.GridHelper(54, 54, 0xcbd5e1, 0xe2e8f0);
      grid.position.y = -0.04;
      root.add(grid);
    }

    // 2. Detached Double Garage (独立车库 — visible in 全屋3D, 院子景观 & 整体外观 just like Image 2!)
    const loader = createGLTFLoader();
    let disposed = false;
    const loadPreviewGlb = (url: string, x: number, y: number, z: number, tw: number, td: number, th: number, yawDeg = 0) => {
      loader.load(
        url,
        (gltf) => {
          if (disposed) return;
          const obj = gltf.scene;
          obj.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(obj);
          const sz = box.getSize(new THREE.Vector3());
          const ctr = box.getCenter(new THREE.Vector3());
          const factor = Math.min(tw / Math.max(sz.x, 0.01), td / Math.max(sz.z, 0.01), th / Math.max(sz.y, 0.01));
          const wrap = new THREE.Group();
          obj.scale.setScalar(factor);
          obj.position.set(-ctr.x * factor, -box.min.y * factor, -ctr.z * factor);
          wrap.add(obj);
          wrap.position.set(x, y, z);
          wrap.rotation.y = (yawDeg * Math.PI) / 180;
          root.add(wrap);
        },
        undefined,
        () => {},
      );
    };

    if (isVilla && yard.garage) {
      const gx = -w / 2 - 6.8;
      const gz = -2.2;
      const gH = mode === "full3d" ? 2.1 : 3.2;
      addMesh(new THREE.BoxGeometry(7.2, 0.10, 6.2), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.72 }), gx, 0.05, gz, false);
      addMesh(new THREE.BoxGeometry(7.2, gH, 0.20), wallMat, gx, gH / 2, gz - 3.0);
      addMesh(new THREE.BoxGeometry(0.20, gH, 6.2), wallMat, gx - 3.5, gH / 2, gz);
      addMesh(new THREE.BoxGeometry(0.20, gH, 6.2), wallMat, gx + 3.5, gH / 2, gz);
      addMesh(new THREE.BoxGeometry(5.6, mode === "full3d" ? 0.55 : 2.35, 0.12), new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.36, metalness: 0.45 }), gx, mode === "full3d" ? gH - 0.3 : 1.25, gz + 3.02);
      if (mode !== "full3d") {
        addMesh(new THREE.BoxGeometry(7.5, 0.18, 6.5), wallMat, gx, gH + 0.09, gz);
      }
      // Park real Blue Sedan + Red Cruiser Motorcycle inside Garage!
      loadPreviewGlb("./models/vehicles/graphite-sedan-street.glb", gx + 1.45, 0.10, gz, 2.0, 4.4, 1.45, 0);
      loadPreviewGlb("./models/vehicles/sport-touring-motorcycle-street.glb", gx - 1.55, 0.10, gz, 0.95, 2.3, 1.22, 0);
    }

    // 3. Villa Building Core: Cutaway (全屋3D) vs Full Multi-Story Architectural Exterior (院子景观 / 整体外观)
    if (mode === "full3d") {
      // Main Floor Slab + Distinct 1F Zone Floors (matching Image 1!)
      addMesh(new THREE.BoxGeometry(w, 0.12, d), new THREE.MeshStandardMaterial({ color: 0xeaf4fa, roughness: 0.42 }), 0, 0.06, 0, false);
      if (isVilla && floorData.floor === "1F") {
        // Warm wood corridor + dining + walk-in closet floor tones
        addMesh(new THREE.BoxGeometry(w - 0.2, 0.02, 2.3), new THREE.MeshStandardMaterial({ color: 0xdec49e, roughness: 0.45 }), 0, 0.13, -1.05, false);
        addMesh(new THREE.BoxGeometry(5.1, 0.02, 4.1), new THREE.MeshStandardMaterial({ color: 0xe8d7bc, roughness: 0.48 }), 2.3, 0.13, -4.35, false);
        addMesh(new THREE.BoxGeometry(4.0, 0.02, 6.2), new THREE.MeshStandardMaterial({ color: 0xe5d1b0, roughness: 0.48 }), 6.9, 0.13, 3.25, false);
        // Living Room Rug
        addMesh(new THREE.BoxGeometry(3.4, 0.025, 4.2), new THREE.MeshStandardMaterial({ color: 0xe3cba8, roughness: 0.92 }), -4.0, 0.135, 2.8, false);
      }
      // Outer Cutaway Walls
      addMesh(new THREE.BoxGeometry(w, wallH, 0.18), wallMat, 0, wallH / 2 + 0.12, -d / 2);
      addMesh(new THREE.BoxGeometry(w, wallH, 0.18), wallMat, 0, wallH / 2 + 0.12, d / 2);
      addMesh(new THREE.BoxGeometry(0.18, wallH, d), wallMat, -w / 2, wallH / 2 + 0.12, 0);
      addMesh(new THREE.BoxGeometry(0.18, wallH, d), wallMat, w / 2, wallH / 2 + 0.12, 0);

      // Partition Walls
      for (const p of floorData.partitions) {
        if (!p.enabled) continue;
        addMesh(new THREE.BoxGeometry(p.w, wallH - 0.08, p.d), wallMat, p.x, (wallH - 0.08) / 2 + 0.12, p.z);
      }

      // L-Shaped Staircase & Interior Hinged Doors for 1F Villa
      if (isVilla && floorData.floor === "1F") {
        const stairMat = new THREE.MeshStandardMaterial({ color: 0xd9cbb8, roughness: 0.5 });
        for (let st = 0; st < 11; st++) {
          addMesh(new THREE.BoxGeometry(1.5, 0.22, 0.28), stairMat, 7.45, 0.22 + st * 0.22, -2.55 - st * 0.28);
          addMesh(new THREE.CylinderGeometry(0.018, 0.018, 0.85, 6), steelMat, 6.72, 0.62 + st * 0.22, -2.55 - st * 0.28);
        }
        addMesh(new THREE.BoxGeometry(3.4, 0.16, 1.4), stairMat, 6.9, 2.55, -5.65);
        // White hinged interior doors
        const doorMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
        for (const [dx, dz, ry] of [[-7.65, -2.2, -0.6], [-3.05, -2.2, -0.6], [0.65, -2.2, -0.6], [0.65, 0.15, 0.55], [5.55, 0.15, 0.55]] as const) {
          const piv = new THREE.Group();
          piv.position.set(dx, 0.12, dz);
          piv.rotation.y = ry;
          const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.85, 0.05), doorMat);
          leaf.position.set(0.46, 0.925, 0);
          piv.add(leaf);
          root.add(piv);
        }
      }

      // Load ALL real PBR GLB furniture items on the active floor!
      const catMap = new Map(HOME_FURNITURE_CATALOG.map((c) => [c.id, c]));
      for (const it of floorData.items) {
        const meta = catMap.get(it.itemId);
        if (!meta) continue;
        // Skip ceiling lights in top-down cutaway so they don't obstruct the view
        if (it.itemId === "chandelier" || it.itemId === "pendantLight" || it.itemId === "ceilingLed") continue;
        loadPreviewGlb(meta.glbUrl, it.x, 0.12 + (meta.y ?? 0), it.z, meta.w, meta.d, meta.h, it.yawDeg);
      }
    } else {
      // Full 2-Story + Rooftop Architectural Exterior (整体外观 / 院子景观)!
      const floorH = 3.4;
      const stories = isVilla ? 2 : 1;
      for (let f = 0; f < stories; f++) {
        const fy = f * floorH;
        // Slab
        addMesh(new THREE.BoxGeometry(w + 0.4, 0.26, d + 0.4), isGlassFacade ? walnutMat : trimMat, 0, fy + 0.13, 0);
        if (isGlassFacade) {
          // Full Glass Curtain-Wall Villa (通透玻璃幕墙 + 胡桃木挑檐)
          addMesh(new THREE.BoxGeometry(w - 0.1, floorH - 0.26, d - 0.1), glassMat, 0, fy + floorH / 2, 0, false);
          for (let mx = -w / 2; mx <= w / 2; mx += 2.25) {
            addMesh(new THREE.BoxGeometry(0.09, floorH, 0.12), steelMat, mx, fy + floorH / 2, d / 2);
            addMesh(new THREE.BoxGeometry(0.09, floorH, 0.12), steelMat, mx, fy + floorH / 2, -d / 2);
          }
          for (let mz = -d / 2; mz <= d / 2; mz += 2.16) {
            addMesh(new THREE.BoxGeometry(0.12, floorH, 0.09), steelMat, -w / 2, fy + floorH / 2, mz);
            addMesh(new THREE.BoxGeometry(0.12, floorH, 0.09), steelMat, w / 2, fy + floorH / 2, mz);
          }
          // Cantilevered Walnut Eaves
          addMesh(new THREE.BoxGeometry(w + 1.6, 0.22, d + 1.6), walnutMat, 0, fy + floorH, 0);
        } else {
          // Classic Stucco Resort Villa (实墙开窗立面)
          addMesh(new THREE.BoxGeometry(w, floorH - 0.24, d), wallMat, 0, fy + floorH / 2, 0);
          // Warm Architectural Windows on South & North Facades
          for (const wx of [-5.8, -1.8, 2.2, 6.2]) {
            addMesh(new THREE.BoxGeometry(2.3, 1.75, 0.14), steelMat, wx, fy + 1.85, d / 2 + 0.03);
            addMesh(new THREE.BoxGeometry(2.1, 1.55, 0.16), glassMat, wx, fy + 1.85, d / 2 + 0.04, false);
            addMesh(new THREE.BoxGeometry(2.3, 1.75, 0.14), steelMat, wx, fy + 1.85, -d / 2 - 0.03);
            addMesh(new THREE.BoxGeometry(2.1, 1.55, 0.16), glassMat, wx, fy + 1.85, -d / 2 - 0.04, false);
          }
          // Walnut horizontal belt course between 1F and 2F
          addMesh(new THREE.BoxGeometry(w + 0.7, 0.18, d + 0.7), walnutMat, 0, fy + floorH, 0);
        }
      }
      // Rooftop Terrace Parapet + Walnut Pergola + Glass Railing
      const roofY = stories * floorH + 0.16;
      addMesh(new THREE.BoxGeometry(w + 0.5, 0.24, d + 0.5), new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.72 }), 0, roofY, 0);
      addMesh(new THREE.BoxGeometry(w, 0.95, 0.06), glassMat, 0, roofY + 0.55, d / 2, false);
      addMesh(new THREE.BoxGeometry(w, 0.95, 0.06), glassMat, 0, roofY + 0.55, -d / 2, false);
      // Rooftop Pergola & Parasol Lounge
      for (const [px, pz] of [[2.2, -2.5], [7.2, -2.5], [2.2, 3.5], [7.2, 3.5]] as const) {
        addMesh(new THREE.BoxGeometry(0.16, 2.6, 0.16), walnutMat, px, roofY + 1.3, pz);
      }
      for (let pz = -2.5; pz <= 3.5; pz += 0.65) {
        addMesh(new THREE.BoxGeometry(5.4, 0.09, 0.12), walnutMat, 4.7, roofY + 2.62, pz);
      }
    }

    // Orbit Pointer Controls
    const dom = renderer.domElement;
    const onDown = (e: PointerEvent) => {
      orbitRef.current.dragging = true;
      orbitRef.current.lastX = e.clientX;
      orbitRef.current.lastY = e.clientY;
      dom.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!orbitRef.current.dragging) return;
      const dx = e.clientX - orbitRef.current.lastX;
      const dy = e.clientY - orbitRef.current.lastY;
      orbitRef.current.lastX = e.clientX;
      orbitRef.current.lastY = e.clientY;
      orbitRef.current.yaw -= dx * 0.007;
      orbitRef.current.pitch = Math.max(0.16, Math.min(1.42, orbitRef.current.pitch + dy * 0.006));
    };
    const onUp = (e: PointerEvent) => {
      orbitRef.current.dragging = false;
      try { dom.releasePointerCapture(e.pointerId); } catch {}
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      orbitRef.current.dist = Math.max(12, Math.min(56, orbitRef.current.dist + e.deltaY * 0.025));
    };
    dom.addEventListener("pointerdown", onDown);
    dom.addEventListener("pointermove", onMove);
    dom.addEventListener("pointerup", onUp);
    dom.addEventListener("wheel", onWheel, { passive: false });

    let raf = 0;
    const target = new THREE.Vector3(isVilla && yard.garage && mode === "full3d" ? -2.2 : 0, mode === "exterior" ? 3.2 : 0.8, 0);
    const animate = () => {
      if (disposed) return;
      raf = requestAnimationFrame(animate);
      const { yaw, pitch, dist } = orbitRef.current;
      camera.position.set(
        target.x + Math.sin(yaw) * Math.cos(pitch) * dist,
        target.y + Math.sin(pitch) * dist,
        target.z + Math.cos(yaw) * Math.cos(pitch) * dist,
      );
      camera.lookAt(target);
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      dom.removeEventListener("pointerdown", onDown);
      dom.removeEventListener("pointermove", onMove);
      dom.removeEventListener("pointerup", onUp);
      dom.removeEventListener("wheel", onWheel);
      renderer.dispose();
    };
  }, [blueprint, mode]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%", minHeight: 390, borderRadius: 14, overflow: "hidden", border: "1px solid rgba(148,163,184,0.22)" }}>
      <div ref={hostRef} style={{ width: "100%", height: "100%", minHeight: 390, cursor: "grab" }} />
      <div
        style={{
          position: "absolute",
          top: 10,
          left: "50%",
          transform: "translateX(-50%)",
          background: "rgba(15,23,42,0.78)",
          backdropFilter: "blur(6px)",
          color: "#f8fafc",
          padding: "5px 14px",
          borderRadius: 999,
          fontSize: 12,
          fontWeight: 700,
          pointerEvents: "none",
          border: "1px solid rgba(255,255,255,0.16)",
        }}
      >
        {mode === "full3d"
          ? `🏠 全屋 3D (${blueprint.floor ?? "1F"}) · 鼠标左键拖拽旋转 · 滚轮缩放`
          : mode === "yard"
            ? "🌳 院子景观 3D · 泳池 / 独立双车库 / 凉亭 / 景观树 · 拖拽旋转"
            : `🏛️ 整体外观 3D (${blueprint.facadeStyle === "glass" ? "通透玻璃幕墙" : "实墙开窗立面"}) · 拖拽环视`}
      </div>
    </div>
  );
};
