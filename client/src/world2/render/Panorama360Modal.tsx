/**
 * 360° 实景三维文旅全景导览 (Muse + Blender 3D Cultural Tourism Panoramic Guide)
 *
 * Embedded inside the placeSpot / citySpot check-in panels across all 11
 * Greater Bay Area cities. Renders an interactive 3D spherical panoramic scene
 * with the matching Blender-authored landmark GLB centerpiece, surrounding
 * GBA architectural skyline, water reflection, dynamic time-of-day sky
 * (daylight, golden sunset, or starry night), compass HUD, drag-to-look +
 * auto-orbit controls, and Mandarin voice tour guide narration.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import {
  instantiateLandmarkModel,
  loadLandmarkTemplates,
  lookupGbaLandmarkMeta,
  type LandmarkArchetype,
} from "./gbaLandmarks";
import { createGLTFLoader } from "../gameplay/modelLoader";
import type { WorldRegionId } from "../cityData";

export interface Panorama360SpotInput {
  id?: string;
  name: string;
  blurb?: string;
  kind?: string;
  shape?: string;
  height?: number;
  span?: number;
  marker?: string;
  region?: WorldRegionId;
}

type TimeMood = "live" | "day" | "sunset" | "night";

function resolveEffectiveHour(mode: TimeMood, liveHour: number): number {
  if (mode === "day") return 14.0;
  if (mode === "sunset") return 18.0;
  if (mode === "night") return 21.5;
  return liveHour;
}

function compassLabel(yawRad: number): string {
  const deg = (((yawRad * 180) / Math.PI) % 360 + 360) % 360;
  const dirs = ["北 N", "东北 NE", "东 E", "东南 SE", "南 S", "西南 SW", "西 W", "西北 NW"];
  const idx = Math.round(deg / 45) % 8;
  return `${dirs[idx]} · ${Math.round(deg)}°`;
}

export function Panorama360View({
  spot,
  liveHour = 16.5,
}: {
  spot: Panorama360SpotInput;
  liveHour?: number;
}) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [timeMood, setTimeMood] = useState<TimeMood>("live");
  const [autoOrbit, setAutoOrbit] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [headingText, setHeadingText] = useState("北 N · 0°");

  const meta = useMemo(() => lookupGbaLandmarkMeta(spot), [spot]);
  const effectiveHour = resolveEffectiveHour(timeMood, liveHour);
  const hourRef = useRef(effectiveHour);
  hourRef.current = effectiveHour;
  const autoOrbitRef = useRef(autoOrbit);
  autoOrbitRef.current = autoOrbit;

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [spot.name]);

  const toggleNarration = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(`${spot.name}。${meta.narration}`);
    utter.lang = "zh-CN";
    utter.rate = 1.02;
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(260, container.clientWidth || 340);
    const height = Math.max(180, container.clientHeight || 220);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(62, width / height, 0.5, 900);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const disposables: Array<{ dispose(): void }> = [];
    const track = <T extends { dispose(): void }>(item: T): T => {
      disposables.push(item);
      return item;
    };

    // Sky dome with vertex colors driven by time-of-day
    const skyGeo = track(new THREE.SphereGeometry(420, 32, 20));
    const skyPos = skyGeo.attributes.position!;
    const skyColors = new Float32Array(skyPos.count * 3);
    skyGeo.setAttribute("color", new THREE.BufferAttribute(skyColors, 3));
    const skyMat = track(
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    );
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    scene.add(skyDome);

    // Star field for night panorama
    const starCount = 260;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.44;
      const r = 380;
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.cos(phi) + 18;
      starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = track(new THREE.BufferGeometry());
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    const starMat = track(
      new THREE.PointsMaterial({
        color: 0xfff6d8,
        size: 2.2,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // Sun / Moon disc in panorama sky
    const orbGeo = track(new THREE.CircleGeometry(14, 24));
    const orbMat = track(new THREE.MeshBasicMaterial({ color: 0xffd27d, side: THREE.DoubleSide }));
    const skyOrb = new THREE.Mesh(orbGeo, orbMat);
    scene.add(skyOrb);

    // Lighting
    const hemi = new THREE.HemisphereLight(0xddeeff, 0x3b4856, 1.15);
    scene.add(hemi);
    const dirLight = new THREE.DirectionalLight(0xfff1d6, 1.8);
    dirLight.position.set(60, 95, 45);
    scene.add(dirLight);
    const warmPoint = new THREE.PointLight(0xffaa44, 1.4, 95);
    warmPoint.position.set(0, 14, 18);
    scene.add(warmPoint);

    // Ground plaza & waterfront ring
    const groundGeo = track(new THREE.CircleGeometry(65, 48));
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x3e4752,
        roughness: 0.78,
        metalness: 0.08,
      }),
    );
    const ground = new THREE.Mesh(groundGeo, groundMat);
    scene.add(ground);

    // Decorative stone plaza ring
    const ringGeo = track(new THREE.RingGeometry(14, 26, 48));
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x8b7e6a,
        roughness: 0.65,
        metalness: 0.12,
      }),
    );
    const plazaRing = new THREE.Mesh(ringGeo, ringMat);
    plazaRing.position.y = 0.06;
    scene.add(plazaRing);

    // Surrounding bay water plane outside plaza
    const waterGeo = track(new THREE.RingGeometry(64, 410, 48));
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x1c4e72,
        roughness: 0.22,
        metalness: 0.55,
      }),
    );
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.y = -0.15;
    scene.add(water);

    // Surrounding 360° city skyline silhouettes + glowing windows
    const skylineGroup = new THREE.Group();
    scene.add(skylineGroup);
    const towerGeo = track(new THREE.BoxGeometry(1, 1, 1));
    const towerMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x4b5d73,
        roughness: 0.35,
        metalness: 0.45,
        emissive: new THREE.Color(0xffb85c),
        emissiveIntensity: 0.15,
      }),
    );
    for (let i = 0; i < 34; i++) {
      const angle = (i / 34) * Math.PI * 2 + (i % 3) * 0.04;
      const dist = 78 + (i % 5) * 16;
      const h = 16 + ((i * 19) % 52);
      const w = 8 + (i % 4) * 3.5;
      const mesh = new THREE.Mesh(towerGeo, towerMat);
      mesh.scale.set(w, h, w * 0.82);
      mesh.position.set(Math.cos(angle) * dist, h / 2 - 0.2, Math.sin(angle) * dist);
      mesh.rotation.y = -angle;
      skylineGroup.add(mesh);
    }

    // Promenade trees & glowing cultural lanterns around the plaza
    const trunkGeo = track(new THREE.CylinderGeometry(0.22, 0.32, 3.2, 8));
    const trunkMat = track(new THREE.MeshLambertMaterial({ color: 0x5c422c }));
    const crownGeo = track(new THREE.SphereGeometry(2.1, 10, 8));
    const crownMat = track(new THREE.MeshLambertMaterial({ color: 0x3b6e3e }));
    const lanternGeo = track(new THREE.SphereGeometry(0.42, 10, 8));
    const lanternMat = track(new THREE.MeshBasicMaterial({ color: 0xffb347 }));

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r = 27;
      const tx = Math.cos(a) * r;
      const tz = Math.sin(a) * r;
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.set(tx, 1.6, tz);
      scene.add(trunk);
      const crown = new THREE.Mesh(crownGeo, crownMat);
      crown.position.set(tx, 3.8, tz);
      scene.add(crown);

      const lx = Math.cos(a + 0.13) * 19.5;
      const lz = Math.sin(a + 0.13) * 19.5;
      const post = new THREE.Mesh(trunkGeo, trunkMat);
      post.scale.set(0.5, 1.05, 0.5);
      post.position.set(lx, 1.65, lz);
      scene.add(post);
      const bulb = new THREE.Mesh(lanternGeo, lanternMat);
      bulb.position.set(lx, 3.45, lz);
      scene.add(bulb);
    }

    // Centerpiece Blender 3D landmark model
    const centerpieceHolder = new THREE.Group();
    scene.add(centerpieceHolder);

    const buildFallbackCenterpiece = (archetype: LandmarkArchetype) => {
      const mat = track(
        new THREE.MeshStandardMaterial({
          color: archetype === "ancient-gate" || archetype === "pagoda" ? 0xa3392b : 0x7cb9e8,
          roughness: 0.4,
          metalness: 0.3,
        }),
      );
      const box = new THREE.Mesh(track(new THREE.BoxGeometry(14, 22, 14)), mat);
      box.position.y = 11;
      centerpieceHolder.add(box);
    };

    let unmounted = false;
    const loadArchetypeFallback = () => {
      void loadLandmarkTemplates().then((templates) => {
        if (unmounted) return;
        if (!templates) {
          buildFallbackCenterpiece(meta.archetype);
          return;
        }
        const targetH =
          meta.archetype === "supertall-spire"
            ? 42
            : meta.archetype === "bay-wheel"
              ? 34
              : meta.archetype === "pagoda"
                ? 30
                : 22;
        const targetSpan =
          meta.archetype === "stadium-shell" ? 30 : meta.archetype === "bay-wheel" ? 26 : 22;
        const model = instantiateLandmarkModel(templates, meta.archetype, targetH, targetSpan);
        if (model) {
          centerpieceHolder.add(model);
        } else {
          buildFallbackCenterpiece(meta.archetype);
        }
      });
    };

    if (meta.customGlbUrl) {
      // Load the exact bespoke 1:1 pack100 GLB (e.g. Eiffel Tower, Taj Mahal, Civic Center)
      // with uniform proportional scaling so the 360° preview matches the real monument!
      const gltfLoader = createGLTFLoader();
      void gltfLoader.loadAsync(meta.customGlbUrl).then((gltf) => {
        if (unmounted) return;
        const model = gltf.scene;
        model.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        const maxDim = Math.max(0.5, size.x, size.y, size.z);
        const targetMax = size.y > Math.max(size.x, size.z) * 1.6 ? 34 : 26;
        const scale = targetMax / maxDim;
        model.scale.setScalar(scale);
        model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
        centerpieceHolder.add(model);
      }).catch(() => {
        if (!unmounted) loadArchetypeFallback();
      });
    } else {
      loadArchetypeFallback();
    }

    // Interactive spherical camera state (360° yaw & pitch + zoom distance)
    let yaw = 0.35;
    let pitch = 0.16;
    let distance = 36;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      setAutoOrbit(false);
      container.setPointerCapture?.(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      yaw -= dx * 0.0075;
      pitch = Math.max(-0.22, Math.min(0.78, pitch + dy * 0.0055));
    };
    const onPointerUp = (e: PointerEvent) => {
      dragging = false;
      container.releasePointerCapture?.(e.pointerId);
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      distance = Math.max(18, Math.min(62, distance + e.deltaY * 0.03));
    };

    const dom = renderer.domElement;
    dom.style.cursor = "grab";
    dom.style.touchAction = "none";
    dom.addEventListener("pointerdown", onPointerDown);
    dom.addEventListener("pointermove", onPointerMove);
    dom.addEventListener("pointerup", onPointerUp);
    dom.addEventListener("pointercancel", onPointerUp);
    dom.addEventListener("wheel", onWheel, { passive: false });

    const topC = new THREE.Color();
    const midC = new THREE.Color();
    const botC = new THREE.Color();
    const tmpC = new THREE.Color();

    const applySkyMood = (h: number) => {
      const isNight = h >= 19.2 || h < 5.5;
      const isSunset = (h >= 16.8 && h < 19.2) || (h >= 5.5 && h < 7.0);
      if (isNight) {
        topC.setHex(0x060d1a);
        midC.setHex(0x102038);
        botC.setHex(0x1d2b44);
        hemi.intensity = 0.45;
        dirLight.intensity = 0.55;
        dirLight.color.setHex(0x9ec5ff);
        warmPoint.intensity = 2.6;
        towerMat.emissiveIntensity = 0.72;
        starMat.opacity = 0.92;
        orbMat.color.setHex(0xf4f6ff);
        skyOrb.position.set(-140, 145, -210);
      } else if (isSunset) {
        topC.setHex(0x283e66);
        midC.setHex(0xc9644a);
        botC.setHex(0xffb15e);
        hemi.intensity = 0.88;
        dirLight.intensity = 1.55;
        dirLight.color.setHex(0xffa95e);
        warmPoint.intensity = 1.85;
        towerMat.emissiveIntensity = 0.38;
        starMat.opacity = 0.22;
        orbMat.color.setHex(0xff7b39);
        skyOrb.position.set(-190, 58, -190);
      } else {
        topC.setHex(0x2f6cb8);
        midC.setHex(0x6eaee6);
        botC.setHex(0xc8e3f8);
        hemi.intensity = 1.25;
        dirLight.intensity = 1.95;
        dirLight.color.setHex(0xfff6e5);
        warmPoint.intensity = 0.6;
        towerMat.emissiveIntensity = 0.06;
        starMat.opacity = 0;
        orbMat.color.setHex(0xfff1b8);
        skyOrb.position.set(140, 175, -180);
      }
      skyOrb.lookAt(0, 12, 0);

      const colAttr = skyGeo.attributes.color as THREE.BufferAttribute;
      for (let i = 0; i < skyPos.count; i++) {
        const y = skyPos.getY(i);
        const t = Math.max(0, Math.min(1, (y + 40) / 420));
        if (t < 0.42) {
          tmpC.lerpColors(botC, midC, t / 0.42);
        } else {
          tmpC.lerpColors(midC, topC, (t - 0.42) / 0.58);
        }
        colAttr.setXYZ(i, tmpC.r, tmpC.g, tmpC.b);
      }
      colAttr.needsUpdate = true;
    };

    let raf = 0;
    let lastTime = performance.now();
    let headingTick = 0;

    const animate = (now: number) => {
      if (unmounted) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (autoOrbitRef.current && !dragging) {
        yaw += dt * 0.28;
      }

      applySkyMood(hourRef.current);

      const lookY = meta.archetype === "supertall-spire" ? 16 : 11;
      const camX = Math.sin(yaw) * Math.cos(pitch) * distance;
      const camY = Math.max(2.2, lookY + Math.sin(pitch) * distance * 0.85);
      const camZ = Math.cos(yaw) * Math.cos(pitch) * distance;
      camera.position.set(camX, camY, camZ);
      camera.lookAt(0, lookY, 0);

      headingTick += dt;
      if (headingTick >= 0.15) {
        headingTick = 0;
        setHeadingText(compassLabel(yaw));
      }

      renderer.render(scene, camera);
      raf = requestAnimationFrame(animate);
    };
    raf = requestAnimationFrame(animate);

    const onResize = () => {
      if (!container) return;
      const w = Math.max(260, container.clientWidth || 340);
      const h = Math.max(180, container.clientHeight || 220);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    return () => {
      unmounted = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      dom.removeEventListener("pointerdown", onPointerDown);
      dom.removeEventListener("pointermove", onPointerMove);
      dom.removeEventListener("pointerup", onPointerUp);
      dom.removeEventListener("pointercancel", onPointerUp);
      dom.removeEventListener("wheel", onWheel);
      for (const d of disposables) d.dispose();
      renderer.dispose();
    };
  }, [spot.name, meta.archetype, expanded]);

  return (
    <div
      style={{
        marginBottom: 12,
        borderRadius: 12,
        border: "1.5px solid var(--border)",
        background: "rgba(15, 23, 36, 0.92)",
        color: "#f3f7fc",
        overflow: "hidden",
      }}
    >
      {/* Top header bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          padding: "7px 10px",
          background: "linear-gradient(90deg, #162436 0%, #1f334d 100%)",
          borderBottom: "1px solid rgba(255,255,255,0.12)",
          fontSize: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 800 }}>
          <span
            style={{
              display: "inline-block",
              padding: "2px 6px",
              borderRadius: 6,
              background: "#d9a441",
              color: "#141d29",
              fontSize: 11,
              fontWeight: 900,
            }}
          >
            360° 实景文旅
          </span>
          <span>{meta.cityLabel}</span>
        </div>
        <div style={{ fontSize: 11, color: "#9ad1f5", fontFamily: "monospace", fontWeight: 700 }}>
          🧭 {headingText}
        </div>
      </div>

      {/* 360° Interactive WebGL Viewport */}
      <div style={{ position: "relative" }}>
        <div
          ref={mountRef}
          aria-label={`${spot.name} 360度实景三维导览`}
          style={{
            width: "100%",
            height: expanded ? 330 : 210,
            position: "relative",
            userSelect: "none",
          }}
        />

        {/* Overlay gesture hint */}
        <div
          style={{
            position: "absolute",
            left: 8,
            bottom: 8,
            padding: "3px 8px",
            borderRadius: 999,
            background: "rgba(10, 16, 26, 0.72)",
            color: "#d7e6f7",
            fontSize: 11,
            pointerEvents: "none",
          }}
        >
          拖拽环视 360° · 滚轮缩放
        </div>

        {/* Floating controls */}
        <div
          style={{
            position: "absolute",
            right: 8,
            bottom: 8,
            display: "flex",
            gap: 5,
            flexWrap: "wrap",
          }}
        >
          {(
            [
              ["live", "实时"],
              ["day", "晴昼"],
              ["sunset", "晚霞"],
              ["night", "夜景"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTimeMood(id)}
              style={{
                padding: "3px 7px",
                borderRadius: 6,
                border: "1px solid rgba(255,255,255,0.24)",
                background: timeMood === id ? "#d9a441" : "rgba(12, 20, 32, 0.78)",
                color: timeMood === id ? "#121a24" : "#eef4fb",
                fontSize: 11,
                fontWeight: 800,
                cursor: "pointer",
              }}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setAutoOrbit((v) => !v)}
            style={{
              padding: "3px 7px",
              borderRadius: 6,
              border: "1px solid rgba(255,255,255,0.24)",
              background: autoOrbit ? "rgba(46, 125, 180, 0.9)" : "rgba(12, 20, 32, 0.78)",
              color: "#ffffff",
              fontSize: 11,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            {autoOrbit ? "⏸ 环绕" : "▶ 环绕"}
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            style={{
              padding: "3px 7px",
              borderRadius: 6,
              border: "1px solid rgba(255,255,255,0.24)",
              background: "rgba(12, 20, 32, 0.78)",
              color: "#ffffff",
              fontSize: 11,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            {expanded ? "收起" : "放大"}
          </button>
        </div>
      </div>

      {/* Cultural highlights & AI audio guide bar */}
      <div style={{ padding: "9px 10px", background: "rgba(19, 30, 46, 0.96)" }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginBottom: 7 }}>
          {meta.highlights.map((tag) => (
            <span
              key={tag}
              style={{
                padding: "2px 7px",
                borderRadius: 999,
                background: "rgba(154, 209, 245, 0.14)",
                border: "1px solid rgba(154, 209, 245, 0.3)",
                color: "#b7def8",
                fontSize: 11,
                fontWeight: 700,
              }}
            >
              ✦ {tag}
            </span>
          ))}
        </div>
        <div
          style={{
            fontSize: 12,
            lineHeight: 1.55,
            color: "#dce7f5",
            marginBottom: 8,
          }}
        >
          {meta.narration}
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <button
            type="button"
            onClick={toggleNarration}
            style={{
              padding: "5px 10px",
              borderRadius: 8,
              border: "1px solid #d9a441",
              background: speaking ? "#d9a441" : "rgba(217, 164, 65, 0.16)",
              color: speaking ? "#151f2c" : "#f5cf7b",
              fontSize: 12,
              fontWeight: 800,
              cursor: "pointer",
            }}
          >
            {speaking ? "🔊 停止语音导览" : "🎧 播放文旅语音讲解"}
          </button>
          <span style={{ fontSize: 11, color: "#8aa4c0" }}>
            Muse + Blender 湾区三维资产库
          </span>
        </div>
      </div>
    </div>
  );
}
