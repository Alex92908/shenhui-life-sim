import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { configureGLTFRenderer, createGLTFLoader } from "../gameplay/modelLoader";
import { simplifyVehicleGlass } from "../gameplay/vehicleRig";
import { DETAILED_SEDAN_URL } from "../gameplay/sedanFinish";
import {
  computeHomeFurnitureScale,
  getEffectiveFloorData,
  getHomeArchitectureSpec,
  HOME_FURNITURE_CATALOG,
  HOME_STYLE_PRESETS,
  type HomeBlueprint,
} from "../data/homeDesignerBlueprint";
import { cmToWorldXZ, getZhuyahomeShowcase, ZHUYAHOME_FLOOR_H } from "../data/zhuyahomeShowcases";
import { buildZhuyahomeShowcaseScene } from "../render/zhuyahomeBuilder";

export type Studio3DViewMode = "room" | "full3d" | "yard" | "exterior";

export interface HomeStudio3DViewerProps {
  blueprint: HomeBlueprint;
  mode: Studio3DViewMode;
  /** Optional single-room ID to isolate & zoom into when mode === "room" (zhuyahome single-room decor view). */
  focusRoomId?: string | null;
}

export const HomeStudio3DViewer: React.FC<HomeStudio3DViewerProps> = ({ blueprint, mode, focusRoomId }) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const roomLightRef = useRef<THREE.WebGLRenderTarget | null>(null);
  const [controlMode, setControlMode] = useState<"orbit" | "pan">("orbit");
  const [cutaway, setCutaway] = useState(true);
  const controlModeRef = useRef<"orbit" | "pan">("orbit");
  const resetViewRef = useRef<(() => void) | null>(null);
  const orbitRef = useRef({
    yaw: mode === "yard" ? -0.58 : mode === "exterior" ? 0.55 : 0.0,
    pitch: mode === "full3d" ? 0.88 : mode === "yard" ? 0.56 : 0.34,
    dist: mode === "full3d" ? 24 : mode === "yard" ? 34 : 30,
    dragging: false,
    lastX: 0,
    lastY: 0,
    pan: new THREE.Vector3(),
    gesture: "orbit" as "orbit" | "pan",
    pointerId: -1,
  });

  // Dispose the single WebGL context cleanly ONLY when the viewer unmounts (prevents Chrome 16-context loss!)
  useEffect(() => {
    return () => {
      if (rendererRef.current) {
        roomLightRef.current?.dispose();
        roomLightRef.current = null;
        rendererRef.current.dispose();
        rendererRef.current.forceContextLoss();
        rendererRef.current = null;
      }
    };
  }, []);

  // Reset ideal camera preset when switching between 单间装修 / 全屋3D / 院子景观 / 整体外观
  useEffect(() => {
    orbitRef.current.yaw = mode === "room" ? 0.58 : mode === "yard" ? -0.52 : mode === "exterior" ? 0.62 : 0.05;
    orbitRef.current.pitch = mode === "room" ? 0.62 : mode === "full3d" ? (cutaway ? 1.05 : 0.65) : mode === "yard" ? 0.54 : 0.32;
    orbitRef.current.dist = mode === "room" ? 8.2 : mode === "full3d" ? 23 : mode === "yard" ? 34 : 30;
    orbitRef.current.pan.set(0, 0, 0);
  }, [mode, blueprint.floor, focusRoomId, cutaway]);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const width = Math.max(320, el.clientWidth || 720);
    const height = Math.max(280, el.clientHeight || 420);

    let renderer = rendererRef.current;
    if (!renderer) {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
      configureGLTFRenderer(renderer);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      rendererRef.current = renderer;
    }
    renderer.setSize(width, height, false);
    renderer.domElement.style.cssText = "display:block;width:100%;height:100%;touch-action:none";
    if (renderer.domElement.parentElement !== el) {
      el.innerHTML = "";
      el.appendChild(renderer.domElement);
    }

    const scene = new THREE.Scene();
    const isCinema = blueprint.lightingMood === "cinema";
    if (!roomLightRef.current) {
      const room = new RoomEnvironment();
      const pmrem = new THREE.PMREMGenerator(renderer);
      roomLightRef.current = pmrem.fromScene(room, 0.06);
      pmrem.dispose();
      room.dispose();
    }
    scene.background = new THREE.Color(mode === "full3d" || mode === "room" ? 0xe5e7eb : isCinema ? 0x0f172a : 0xdbeafe);
    if (mode !== "full3d" && mode !== "room") {
      scene.fog = new THREE.FogExp2(isCinema ? 0x0f172a : 0xdbeafe, 0.0085);
    }

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.2, 220);

    // Studio & Sunlight Rig
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0xb9a995, isCinema ? 0.44 : 0.76);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(isCinema ? 0xb0c8ec : 0xfff5e8, isCinema ? 0.9 : 1.55);
    sun.position.set(18, 28, 16);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -28;
    sun.shadow.camera.right = 28;
    sun.shadow.camera.top = 28;
    sun.shadow.camera.bottom = -28;
    scene.add(sun);
    const root = new THREE.Group();
    scene.add(root);

    const dom = renderer.domElement;
    let disposed = false;
    let raf = 0;
    let draw: (() => void) | null = null;
    const invalidate = (refreshShadows = false) => {
      if (disposed) return;
      if (refreshShadows) renderer.shadowMap.needsUpdate = true;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        draw?.();
      });
    };
    const view = (target: THREE.Vector3, minDist: number, maxDist: number) => {
      draw = () => {
        const { yaw, pitch, dist } = orbitRef.current;
        const lookAt = target.clone().add(orbitRef.current.pan);
        camera.position.set(
          lookAt.x + Math.sin(yaw) * Math.cos(pitch) * dist,
          lookAt.y + Math.sin(pitch) * dist,
          lookAt.z + Math.cos(yaw) * Math.cos(pitch) * dist,
        );
        camera.lookAt(lookAt);
        renderer.render(scene, camera);
      };
      const initial = { yaw: orbitRef.current.yaw, pitch: orbitRef.current.pitch, dist: orbitRef.current.dist };
      resetViewRef.current = () => {
        Object.assign(orbitRef.current, initial);
        orbitRef.current.pan.set(0, 0, 0);
        invalidate();
      };
      const onDown = (event: PointerEvent) => {
        if (orbitRef.current.dragging || (event.button !== 0 && event.button !== 1 && event.button !== 2)) return;
        const orbit = orbitRef.current;
        orbit.dragging = true;
        orbit.pointerId = event.pointerId;
        orbit.gesture = event.button !== 0 || event.shiftKey || controlModeRef.current === "pan" ? "pan" : "orbit";
        orbit.lastX = event.clientX;
        orbit.lastY = event.clientY;
        if (event.isTrusted) dom.setPointerCapture(event.pointerId);
      };
      const onMove = (event: PointerEvent) => {
        const orbit = orbitRef.current;
        if (!orbit.dragging || event.pointerId !== orbit.pointerId) return;
        const dx = event.clientX - orbit.lastX;
        const dy = event.clientY - orbit.lastY;
        if (orbit.gesture === "pan") {
          const scale = 2 * orbit.dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.max(1, el.clientHeight);
          const right = new THREE.Vector3(Math.cos(orbit.yaw), 0, -Math.sin(orbit.yaw));
          const up = new THREE.Vector3(-Math.sin(orbit.yaw) * Math.sin(orbit.pitch), Math.cos(orbit.pitch), -Math.cos(orbit.yaw) * Math.sin(orbit.pitch));
          orbit.pan.addScaledVector(right, -dx * scale).addScaledVector(up, dy * scale);
        } else {
          orbit.yaw -= dx * 0.007;
          orbit.pitch = THREE.MathUtils.clamp(orbit.pitch + dy * 0.006, 0.14, 1.42);
        }
        orbit.lastX = event.clientX;
        orbit.lastY = event.clientY;
        invalidate();
      };
      const onUp = (event: PointerEvent) => {
        if (event.pointerId !== orbitRef.current.pointerId) return;
        orbitRef.current.dragging = false;
        orbitRef.current.pointerId = -1;
        if (dom.hasPointerCapture(event.pointerId)) dom.releasePointerCapture(event.pointerId);
      };
      const onContextMenu = (event: MouseEvent) => event.preventDefault();
      const onWheel = (event: WheelEvent) => {
        event.preventDefault();
        orbitRef.current.dist = THREE.MathUtils.clamp(orbitRef.current.dist + event.deltaY * 0.028, minDist, maxDist);
        invalidate();
      };
      const resize = new ResizeObserver(() => {
        const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight);
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        invalidate();
      });
      resize.observe(el);
      dom.addEventListener("pointerdown", onDown);
      dom.addEventListener("pointermove", onMove);
      dom.addEventListener("pointerup", onUp);
      dom.addEventListener("pointercancel", onUp);
      dom.addEventListener("wheel", onWheel, { passive: false });
      dom.addEventListener("contextmenu", onContextMenu);
      invalidate(true);
      return () => {
        disposed = true;
        cancelAnimationFrame(raf);
        resize.disconnect();
        orbitRef.current.dragging = false;
        dom.removeEventListener("pointerdown", onDown);
        dom.removeEventListener("pointermove", onMove);
        dom.removeEventListener("pointerup", onUp);
        dom.removeEventListener("pointercancel", onUp);
        dom.removeEventListener("wheel", onWheel);
        dom.removeEventListener("contextmenu", onContextMenu);
        resetViewRef.current = null;
        sun.shadow.map?.dispose();
      };
    };

    // Use the same layout and furniture as the walkable interior.
    const zhShowcaseRaw = getZhuyahomeShowcase(blueprint.floorplanId, blueprint);
    if (zhShowcaseRaw) {
      scene.environment = roomLightRef.current.texture;
      scene.environmentIntensity = isCinema ? 0.22 : 0.5;
      const showcase = (blueprint.floorplanId === "villa_pbr" || blueprint.floorplanId === "villa_glass") && blueprint.facadeStyle
        ? { ...zhShowcaseRaw, exterior: { ...zhShowcaseRaw.exterior, facadeSystem: blueprint.facadeStyle === "glass" ? "curtain-wall" as const : "punched-window" as const } }
        : zhShowcaseRaw;
      const floorIdx = blueprint.floor === "2F" ? 1 : blueprint.floor === "rooftop" ? 2 : 0;
      const floor = Math.min(floorIdx, Math.max(0, showcase.floors.length - 1));
      const built = buildZhuyahomeShowcaseScene({
        showcase,
        onlyFloor: mode === "room" || (mode === "full3d" && cutaway) ? floor : undefined,
        onlyRoomId: mode === "room" ? focusRoomId ?? undefined : undefined,
        includeRoof: mode === "exterior" || mode === "yard",
        includeGround: mode === "exterior" || mode === "yard",
        includeFurniture: mode === "room" || mode === "full3d" || (mode === "exterior" && Boolean(blueprint.residenceVersion)),
        studioReflectionMap: roomLightRef.current.texture,
        yard: blueprint.yard,
        onAssetLoaded: () => invalidate(),
      });
      root.add(built.group);
      const room = mode === "room" ? showcase.floors[floor]?.find((r) => r.id === focusRoomId) : undefined;
      const [x, z] = room ? cmToWorldXZ(room.x + room.w / 2, room.y + room.d / 2, built.bounds) : [0, 0];
      const target = new THREE.Vector3(x, floor * ZHUYAHOME_FLOOR_H + 1.1, z);
      if (room) {
        orbitRef.current.dist = Math.max(4.5, Math.max(room.w, room.d) / 100 * 1.65);
        orbitRef.current.pitch = 0.85;
      }
      const stopView = view(target, 2.5, 80);
      return () => {
        disposed = true;
        stopView();
        root.remove(built.group);
        built.dispose();
      };
    }

    const style = HOME_STYLE_PRESETS[blueprint.styleId] ?? HOME_STYLE_PRESETS.nordic;
    scene.environment = roomLightRef.current.texture;
    scene.environmentIntensity = isCinema ? 0.22 : 0.5;
    const floorData = getEffectiveFloorData(blueprint);
    const arch = getHomeArchitectureSpec(blueprint);
    const yard = blueprint.yard ?? { pool: true, garage: true, pergola: true, gardenTrees: true };
    const isGlassFacade = blueprint.facadeStyle === "glass" || blueprint.floorplanId === "villa_glass" || blueprint.floorplanId === "set_cafe";
    const isVilla = blueprint.floorplanId === "villa_pbr" || blueprint.floorplanId === "villa_glass";
    const isRestaurant = blueprint.floorplanId === "set_restaurant";
    const isOffice = blueprint.floorplanId === "set_office";

    const w = arch.w;
    const d = arch.d;
    const wallH = mode === "full3d" ? 2.15 : 3.4;

    const wallMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(style.wallHex), roughness: 0.58 });
    const accentMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(style.accentHex), roughness: 0.55 });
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

    const loader = createGLTFLoader();
    const loadPreviewGlb = (url: string, x: number, y: number, z: number, tw: number, td: number, th: number, yawDeg = 0) => {
      loader.load(
        url,
        (gltf) => {
          if (disposed) return;
          const obj = gltf.scene;
          if (url === DETAILED_SEDAN_URL) simplifyVehicleGlass(obj);
          obj.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(obj);
          const sz = box.getSize(new THREE.Vector3());
          const ctr = box.getCenter(new THREE.Vector3());
          const factor = computeHomeFurnitureScale(sz, tw, td, th);
          const wrap = new THREE.Group();
          obj.scale.setScalar(factor);
          obj.position.set(-ctr.x * factor, -box.min.y * factor, -ctr.z * factor);
          wrap.add(obj);
          wrap.position.set(x, y, z);
          wrap.rotation.y = (yawDeg * Math.PI) / 180;
          root.add(wrap);
          invalidate(true);
        },
        undefined,
        () => {},
      );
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
      // Infinity Swimming Pool (恒温无边泳池 — synced with in-game north garden coordinates!)
      if (yard.pool) {
        const pool = arch.yard.pool;
        addMesh(new THREE.BoxGeometry(pool.deckW, 0.14, pool.deckD), new THREE.MeshStandardMaterial({ color: 0xa47551, roughness: 0.55 }), pool.x, 0.0, pool.z, false);
        const water = addMesh(
          new THREE.PlaneGeometry(pool.waterW, pool.waterD),
          new THREE.MeshPhysicalMaterial({ color: 0x06b6d4, roughness: 0.08, clearcoat: 1.0, transparent: true, opacity: 0.88 }),
          pool.x,
          0.08,
          pool.z,
          false,
        );
        water.rotation.x = -Math.PI / 2;
        // 2 Poolside Sun Loungers
        for (const lx of [pool.x - 2.2, pool.x + 0.4]) {
          addMesh(new THREE.BoxGeometry(0.75, 0.28, 1.85), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 }), lx, 0.22, pool.z - pool.deckD / 2 - 1.15);
        }
      }
      // Garden Pergola Pavilion (庭院胡桃木凉亭 — synced with in-game east garden coordinates!)
      if (yard.pergola) {
        const pg = arch.yard.pergola;
        const half = pg.size / 2 - 0.3;
        addMesh(new THREE.BoxGeometry(pg.size, 0.14, pg.size), walnutMat, pg.x, 0.02, pg.z, false);
        for (const [cx, cz] of [[-half, -half], [half, -half], [-half, half], [half, half]] as const) {
          addMesh(new THREE.BoxGeometry(0.16, 2.8, 0.16), walnutMat, pg.x + cx, 1.4, pg.z + cz);
        }
        for (let s = -half; s <= half; s += 0.6) {
          addMesh(new THREE.BoxGeometry(pg.size, 0.09, 0.12), walnutMat, pg.x, 2.85, pg.z + s);
        }
      }
      // Sculpted PBR GLB Garden Trees (real old_olive_tree.glb & gba-banyan.glb — zero low-poly lollipop spheres!)
      if (yard.gardenTrees) {
        arch.yard.trees.forEach(([tx, tz, sc], idx) => {
          loadPreviewGlb(
            idx % 2 === 0 ? "./models/world/vegetation/old_olive_tree.glb" : "./models/world/vegetation/gba-banyan.glb",
            tx,
            -0.04,
            tz,
            3.4 * sc,
            3.4 * sc,
            4.2 * sc,
            idx * 65,
          );
        });
      }
    } else {
      // Clean studio floor grid for 全屋3D
      const grid = new THREE.GridHelper(54, 54, 0xcbd5e1, 0xe2e8f0);
      grid.position.y = -0.04;
      root.add(grid);
    }

    // 2. Detached Double Garage (独立车库 — visible in 全屋3D, 院子景观 & 整体外观)
    if (isVilla && yard.garage) {
      const gar = arch.yard.garage;
      const gx = gar.x;
      const gz = gar.z;
      const gH = mode === "full3d" ? 2.1 : 3.2;
      addMesh(new THREE.BoxGeometry(gar.w, 0.10, gar.d), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.72 }), gx, 0.05, gz, false);
      addMesh(new THREE.BoxGeometry(gar.w, gH, 0.20), wallMat, gx, gH / 2, gz - gar.d / 2 + 0.1);
      addMesh(new THREE.BoxGeometry(0.20, gH, gar.d), wallMat, gx - gar.w / 2 + 0.1, gH / 2, gz);
      addMesh(new THREE.BoxGeometry(0.20, gH, gar.d), wallMat, gx + gar.w / 2 - 0.1, gH / 2, gz);
      addMesh(new THREE.BoxGeometry(5.6, mode === "full3d" ? 0.55 : 2.35, 0.12), new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.36, metalness: 0.45 }), gx, mode === "full3d" ? gH - 0.3 : 1.25, gz + gar.d / 2 - 0.08);
      if (mode !== "full3d") {
        addMesh(new THREE.BoxGeometry(gar.w + 0.3, 0.18, gar.d + 0.3), wallMat, gx, gH + 0.09, gz);
      }
      // Park real Blue Sedan + Red Cruiser Motorcycle inside Garage (exact shared coordinates!)
      loadPreviewGlb("./models/vehicles/graphite-sedan-street.glb", gar.carX, 0.10, gz, 2.0, 4.4, 1.45, 0);
      loadPreviewGlb("./models/vehicles/sport-touring-motorcycle-street.glb", gar.motoX, 0.10, gz, 0.95, 2.3, 1.22, 0);
    }

    // 3. Villa Building Core: Cutaway (全屋3D) vs Full Multi-Story Architectural Exterior (院子景观 / 整体外观)
    if (mode === "full3d") {
      // Procedural PBR Styled Floor matching interiors.ts 1:1 (oak / marble / tatami / walnut / cement)
      let floorTex: THREE.CanvasTexture | null = null;
      const fc = document.createElement("canvas");
      fc.width = 256;
      fc.height = 256;
      const fctx = fc.getContext("2d");
      if (fctx) {
        fctx.fillStyle = style.floorHex;
        fctx.fillRect(0, 0, 256, 256);
        fctx.strokeStyle = style.floorGrainHex;
        fctx.lineWidth = style.floorPattern === "marble" ? 2 : 1.5;
        if (style.floorPattern === "marble") {
          for (let i = 0; i < 256; i += 64) {
            fctx.beginPath(); fctx.moveTo(i, 0); fctx.lineTo(i, 256); fctx.stroke();
            fctx.beginPath(); fctx.moveTo(0, i); fctx.lineTo(256, i); fctx.stroke();
          }
        } else {
          for (let y = 0; y < 256; y += 32) {
            fctx.beginPath(); fctx.moveTo(0, y); fctx.lineTo(256, y); fctx.stroke();
            const xOff = (y / 32) % 2 === 0 ? 128 : 64;
            fctx.beginPath(); fctx.moveTo(xOff, y); fctx.lineTo(xOff, y + 32); fctx.stroke();
          }
        }
        floorTex = new THREE.CanvasTexture(fc);
        floorTex.colorSpace = THREE.SRGBColorSpace;
        floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
        floorTex.repeat.set(Math.max(2, Math.round(w / 2.2)), Math.max(2, Math.round(d / 2.2)));
      }
      addMesh(
        new THREE.BoxGeometry(w, 0.12, d),
        new THREE.MeshStandardMaterial({
          color: floorTex ? 0xffffff : new THREE.Color(style.floorHex),
          map: floorTex,
          roughness: style.floorPattern === "marble" ? 0.22 : style.floorPattern === "cement" ? 0.72 : 0.44,
        }),
        0,
        0.06,
        0,
        false,
      );
      if (isVilla && floorData.floor === "1F") {
        // Warm wood corridor runner + Living Room Rug (matching interiors.ts!)
        addMesh(new THREE.BoxGeometry(w - 0.24, 0.02, 2.35), new THREE.MeshStandardMaterial({ color: 0xdec49e, roughness: 0.45 }), 0, 0.13, -1.05, false);
        if (arch.livingRug) {
          addMesh(new THREE.BoxGeometry(arch.livingRug.w, 0.025, arch.livingRug.d), new THREE.MeshStandardMaterial({ color: new THREE.Color(style.rugHex), roughness: 0.92 }), arch.livingRug.x, 0.135, arch.livingRug.z, false);
        }
      }
      // Outer Cutaway Walls + West Accent Wall + North Window Highlight + South Entry Door Frame
      const isRooftop = isVilla && floorData.floor === "rooftop";
      const outerH = isRooftop ? 1.15 : wallH;
      addMesh(new THREE.BoxGeometry(w, outerH, 0.18), isRooftop ? glassMat : wallMat, 0, outerH / 2 + 0.12, -d / 2, !isRooftop);
      addMesh(new THREE.BoxGeometry(w, outerH, 0.18), isRooftop ? glassMat : wallMat, 0, outerH / 2 + 0.12, d / 2, !isRooftop);
      addMesh(new THREE.BoxGeometry(0.18, outerH, d), isRooftop ? glassMat : wallMat, -w / 2, outerH / 2 + 0.12, 0, !isRooftop);
      addMesh(new THREE.BoxGeometry(0.18, outerH, d), isRooftop ? glassMat : wallMat, w / 2, outerH / 2 + 0.12, 0, !isRooftop);
      if (!isRooftop) {
        // West styled accent wall (matches interiors.ts!)
        addMesh(new THREE.BoxGeometry(0.06, wallH - 0.08, d - 0.36), accentMat, -w / 2 + 0.14, wallH / 2 + 0.12, 0, false);
        // North casement window frame indicator (matches exact 3D cutout!)
        addMesh(new THREE.BoxGeometry(arch.windowW, 1.35, 0.24), glassMat, arch.windowCenterX, 1.35, -d / 2, false);
        addMesh(new THREE.BoxGeometry(arch.windowW + 0.12, 0.08, 0.26), trimMat, arch.windowCenterX, 0.68, -d / 2, false);
        // South entry door marker (1F only — matches arch-door.glb & exit trigger!)
        if (floorData.floor === "1F") {
          loadPreviewGlb("./models/world/interiors/blender-designed/door.glb", arch.entryDoorX, 0.12, arch.entryDoorZ - 0.08, 1.45, 0.42, Math.min(2.05, wallH), 180);
        }
      } else {
        // Rooftop walnut pergola (matches interiors.ts rooftop!)
        for (const [px, pz] of [[2.8, -2.0], [8.0, -2.0], [2.8, 5.2], [8.0, 5.2]] as const) {
          addMesh(new THREE.BoxGeometry(0.18, 2.5, 0.18), walnutMat, px, 1.37, pz);
        }
        for (let bz = -2.0; bz <= 5.2; bz += 0.65) {
          addMesh(new THREE.BoxGeometry(5.5, 0.10, 0.12), walnutMat, 5.4, 2.64, bz);
        }
      }

      // Partition Walls
      for (const p of floorData.partitions) {
        if (!p.enabled) continue;
        addMesh(new THREE.BoxGeometry(p.w, wallH - 0.08, p.d), wallMat, p.x, (wallH - 0.08) / 2 + 0.12, p.z);
      }

      // L-Shaped Staircase & Interior Hinged Doors for 1F Villa (exact shared coordinates!)
      if (isVilla && floorData.floor === "1F") {
        const stairMat = new THREE.MeshStandardMaterial({ color: 0xd9cbb8, roughness: 0.5 });
        for (let st = 0; st < 11; st++) {
          addMesh(new THREE.BoxGeometry(1.5, 0.22, 0.28), stairMat, 7.45, 0.22 + st * 0.22, -2.55 - st * 0.28);
          addMesh(new THREE.CylinderGeometry(0.018, 0.018, 0.85, 6), steelMat, 6.72, 0.62 + st * 0.22, -2.55 - st * 0.28);
        }
        addMesh(new THREE.BoxGeometry(3.4, 0.16, 1.4), stairMat, 6.9, 2.55, -5.65);
        // White hinged interior doors matching interiors.ts doorSpecs
        const doorMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
        for (const [hx, dz, restYaw] of arch.interiorDoors) {
          const piv = new THREE.Group();
          piv.position.set(hx + 0.05, 0.12, dz);
          piv.rotation.y = restYaw;
          const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.85, 0.05), doorMat);
          leaf.position.set(0.475, 0.925, 0);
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
          // Deep cantilevered roof overhang for 咖啡馆片场 / 餐厅片场 (骑楼露天) & ribbon parapet for 办公室片场
          const eavePad = isRestaurant ? 3.2 : blueprint.floorplanId === "set_cafe" ? 2.2 : 1.6;
          addMesh(new THREE.BoxGeometry(w + eavePad, 0.22, d + eavePad), isOffice ? steelMat : walnutMat, 0, fy + floorH, 0);
          if (isRestaurant && f === 0) {
            // Slender perimeter arcade columns forming covered 骑楼露天 patio
            for (const cx of [-w / 2 - 1.1, -w / 4, 0, w / 4, w / 2 + 1.1]) {
              addMesh(new THREE.BoxGeometry(0.14, floorH, 0.14), steelMat, cx, floorH / 2, d / 2 + 1.1);
            }
          }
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
          // Real 3D front entry door on 1F south facade (aligned with stepping stones!)
          if (f === 0) {
            loadPreviewGlb("./models/world/interiors/blender-designed/door.glb", arch.entryDoorX, 0.12, arch.entryDoorZ + 0.04, 1.55, 0.44, 2.45, 0);
          }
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
    const target = new THREE.Vector3(isVilla && yard.garage && mode === "full3d" ? -2.2 : 0, mode === "exterior" ? 3.2 : 0.8, 0);
    const stopView = view(target, 12, 56);
    return () => {
      stopView();
      const materials = new Set<THREE.Material>();
      root.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
      });
      for (const material of materials) material.dispose();
    };
  }, [blueprint, mode, focusRoomId, cutaway]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%", minHeight: 390, borderRadius: 14, overflow: "hidden", border: "1px solid rgba(148,163,184,0.22)" }}>
      <div ref={hostRef} style={{ width: "100%", height: "100%", minHeight: 390, cursor: "grab" }} />
      <div style={{ position: "absolute", top: 10, left: 10, display: "flex", gap: 6, flexWrap: "wrap" }}>
        {(["orbit", "pan"] as const).map((value) => (
          <button key={value} type="button" aria-pressed={controlMode === value} onClick={() => {
            controlModeRef.current = value;
            setControlMode(value);
          }} style={{ background: controlMode === value ? "#2563eb" : "#1e293b", color: "#fff", border: "1px solid #64748b", borderRadius: 8, padding: "6px 12px", cursor: "pointer" }}>
            {value === "orbit" ? "旋转" : "平移"}
          </button>
        ))}
        <button type="button" onClick={() => resetViewRef.current?.()} style={{ background: "#1e293b", color: "#fff", border: "1px solid #64748b", borderRadius: 8, padding: "6px 12px", cursor: "pointer" }}>重置镜头</button>
        {mode === "full3d" && <button type="button" aria-pressed={cutaway} onClick={() => setCutaway(!cutaway)}
          style={{ background: cutaway ? "#2563eb" : "#1e293b", color: "#fff", border: "1px solid #64748b", borderRadius: 8, padding: "6px 12px", cursor: "pointer" }}>
          {cutaway ? "当前楼层剖视" : "完整建筑"}
        </button>}
      </div>
      <div style={{ position: "absolute", bottom: 10, left: 10, right: 10, pointerEvents: "none", color: "#f8fafc", background: "rgba(15,23,42,0.8)", borderRadius: 8, padding: "5px 10px", fontSize: 12 }}>
        拖动{controlMode === "orbit" ? "旋转" : "平移"} · 右键或 Shift 拖动平移 · 滚轮缩放
      </div>
    </div>
  );
};
