// North-up bird's eye of the 1.0 Shenzhen map. The window stays on the
// player, so walking slides the coast, the roads and the metro.

import { useEffect, useRef } from "react";
import { ROADS } from "../../roads";
import { ACROSS, LAND } from "../../terrain-sz";
import { metroLinesForCity } from "../../data";
import { SHENZHEN_PLACES } from "../data/shenzhenWide";
import { enuToMini, livePose } from "../gameplay/miniFrame";

const BOUNDS = { xMin: -40, xMax: 40, zMin: -25, zMax: 19 };
const CACHE_W = 960;
const CACHE_H = 528;
const VIEW_W = 2.4;

function paintCache(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = CACHE_W;
  canvas.height = CACHE_H;
  const g = canvas.getContext("2d");
  if (!g) return canvas;
  const spanX = BOUNDS.xMax - BOUNDS.xMin;
  const spanZ = BOUNDS.zMax - BOUNDS.zMin;
  const px = (x: number) => ((x - BOUNDS.xMin) / spanX) * CACHE_W;
  const py = (z: number) => ((z - BOUNDS.zMin) / spanZ) * CACHE_H;
  const sea = g.createLinearGradient(0, 0, 0, CACHE_H);
  sea.addColorStop(0, "#8ec8ea");
  sea.addColorStop(1, "#5aa6d6");
  g.fillStyle = sea;
  g.fillRect(0, 0, CACHE_W, CACHE_H);
  g.fillStyle = "#e7ebda";
  g.strokeStyle = "#7fa6bc";
  g.lineWidth = 2;
  for (const poly of LAND) {
    g.beginPath();
    for (const ring of poly) {
      ring.forEach(([x, z], index) => (index ? g.lineTo(px(x), py(z)) : g.moveTo(px(x), py(z))));
    }
    g.fill("evenodd");
    g.stroke();
  }
  g.fillStyle = "#c5cbc0";
  for (const poly of ACROSS) {
    g.beginPath();
    for (const ring of poly) {
      ring.forEach(([x, z], index) => (index ? g.lineTo(px(x), py(z)) : g.moveTo(px(x), py(z))));
    }
    g.fill("evenodd");
  }
  g.strokeStyle = "rgba(255,255,255,0.92)";
  g.lineCap = "round";
  const sx = CACHE_W / spanX;
  for (const road of ROADS.sz) {
    g.lineWidth = Math.max(1.6, Math.min(4.5, road.w * sx * 0.35));
    g.beginPath();
    g.moveTo(px(road.x1), py(road.z1));
    g.lineTo(px(road.x2), py(road.z2));
    g.stroke();
  }
  g.lineJoin = "round";
  for (const line of metroLinesForCity("sz")) {
    if (line.id.startsWith("bus-") || line.stations.length < 2) continue;
    g.strokeStyle = line.colorCss;
    g.lineWidth = 2.5;
    g.beginPath();
    line.stations.forEach((stop, index) => (index ? g.lineTo(px(stop.x), py(stop.z)) : g.moveTo(px(stop.x), py(stop.z))));
    g.stroke();
  }
  g.fillStyle = "#c8962e";
  for (const place of SHENZHEN_PLACES) {
    if (!place.shape) continue;
    const spot = enuToMini(place.x, place.z);
    g.beginPath();
    g.arc(px(spot.x), py(spot.z), 4.5, 0, Math.PI * 2);
    g.fill();
  }
  return canvas;
}

export function Birdseye() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cache = paintCache();
    let frame = 0;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const canvas = canvasRef.current;
      const g = canvas?.getContext("2d");
      if (!canvas || !g) return;
      const width = canvas.width;
      const height = canvas.height;
      const spanX = BOUNDS.xMax - BOUNDS.xMin;
      const spanZ = BOUNDS.zMax - BOUNDS.zMin;
      const viewH = VIEW_W * (height / width);
      const mini = enuToMini(livePose.x, livePose.z);
      const x0 = Math.min(BOUNDS.xMax - VIEW_W, Math.max(BOUNDS.xMin, mini.x - VIEW_W / 2));
      const z0 = Math.min(BOUNDS.zMax - viewH, Math.max(BOUNDS.zMin, mini.z - viewH / 2));
      const sx = ((x0 - BOUNDS.xMin) / spanX) * cache.width;
      const sy = ((z0 - BOUNDS.zMin) / spanZ) * cache.height;
      const sw = (VIEW_W / spanX) * cache.width;
      const sh = (viewH / spanZ) * cache.height;
      g.drawImage(cache, sx, sy, sw, sh, 0, 0, width, height);
      const dotX = ((mini.x - x0) / VIEW_W) * width;
      const dotY = ((mini.z - z0) / viewH) * height;
      const heading = Math.atan2(-Math.sin(livePose.yaw), -Math.cos(livePose.yaw));
      g.strokeStyle = "#ffffff";
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(dotX, dotY);
      g.lineTo(dotX + Math.sin(heading) * 14, dotY + Math.cos(heading) * 14);
      g.stroke();
      g.fillStyle = "#e63a1f";
      g.strokeStyle = "#ffffff";
      g.lineWidth = 2;
      g.beginPath();
      g.arc(dotX, dotY, 6, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div
      style={{
        position: "absolute",
        right: 12,
        bottom: 12,
        zIndex: 28,
        width: 228,
        pointerEvents: "none",
        borderRadius: 12,
        overflow: "hidden",
        border: "1px solid rgba(0,0,0,0.45)",
        background: "rgba(11,22,34,0.9)",
        boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
      }}
    >
      <div style={{ padding: "3px 8px 2px", fontSize: 11, fontWeight: 800 }}>深圳鸟瞰 · 1.0</div>
      <canvas ref={canvasRef} width={456} height={240} aria-label="深圳鸟瞰，红点是你，跟着走" style={{ display: "block", width: 228, height: 120 }} />
    </div>
  );
}
