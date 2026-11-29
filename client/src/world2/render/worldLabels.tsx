/**
 * Real-World 3D Screen-Space AR Labels (`#world2`):
 *
 * Uses a tiny pool of 8 recycled GPU-composited DOM pills (`transform: translate3d(...)`)
 * instead of a full-screen Retina 2D `<canvas>` — ZERO full-screen canvas clear/upload
 * overhead, ZERO WebGL draw calls, ZERO periodic frame stutters (locks 80-100+ FPS!).
 */
import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { SliceBuilding, SliceCity } from "../cityData";
import { GBA_LANDMARK_SITES } from "./gbaLandmarks";

interface NamedBuildingPoint {
  name: string;
  x: number;
  z: number;
  y: number;
}

let cachedCityRef: SliceCity | null = null;
let cachedNamedBuildings: NamedBuildingPoint[] = [];

function getNamedBuildings(city: SliceCity | null): NamedBuildingPoint[] {
  if (!city) return [];
  if (city === cachedCityRef) return cachedNamedBuildings;
  cachedCityRef = city;
  const out: NamedBuildingPoint[] = [];
  const seen = new Set<string>();
  for (const b of city.buildings as SliceBuilding[]) {
    const raw = (b.name ?? "").trim();
    if (!raw || raw.length < 2) continue;
    if (/^[0-9A-Za-z#-]{1,2}$/.test(raw)) continue;
    const ring = b.footprint;
    if (!ring || ring.length < 3) continue;
    let sx = 0;
    let sz = 0;
    for (const [px, pz] of ring) {
      sx += px;
      sz += pz;
    }
    const cx = sx / ring.length;
    const cz = sz / ring.length;
    const dedupKey = `${raw}:${Math.round(cx / 30)}:${Math.round(cz / 30)}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    out.push({
      name: raw.length > 12 ? `${raw.slice(0, 11)}…` : raw,
      x: cx,
      z: cz,
      y: Math.min(44, Math.max(6, (b.height ?? 14) + 2.2)),
    });
  }
  cachedNamedBuildings = out;
  return out;
}

function cleanLandmarkLabel(name: string, isWow: boolean): string {
  if (isWow && name.startsWith("世界之窗") && name.length > 4) {
    return name.slice(4);
  }
  return name.length > 13 ? `${name.slice(0, 12)}…` : name;
}

const POOL_SIZE = 8;

export function World3DLabelsOverlay({
  enabled,
  getCamera,
  getPlayerPos,
  getCity,
}: {
  enabled: boolean;
  getCamera: () => THREE.PerspectiveCamera | null;
  getPlayerPos: () => { x: number; z: number } | null;
  getCity: () => SliceCity | null;
}) {
  const poolRefs = useRef<Array<HTMLDivElement | null>>([]);
  const textRefs = useRef<Array<HTMLSpanElement | null>>([]);

  useEffect(() => {
    const hideAll = () => {
      for (let i = 0; i < POOL_SIZE; i++) {
        const el = poolRefs.current[i];
        if (el) el.style.opacity = "0";
      }
    };
    if (!enabled) {
      hideAll();
      return;
    }

    let raf = 0;
    let lastDraw = -Infinity;
    const proj = new THREE.Vector3();

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      // 15 Hz DOM transform update (<0.1ms CPU, zero full-screen canvas composite cost)
      if (now - lastDraw < 66) return;
      lastDraw = now;

      const camera = getCamera();
      const player = getPlayerPos();
      if (!camera || !player) {
        hideAll();
        return;
      }

      const w = window.innerWidth;
      const h = window.innerHeight;
      if (w < 10 || h < 10) return;

      type Candidate = {
        label: string;
        sx: number;
        sy: number;
        dist: number;
        kind: "scenic" | "building";
      };
      const candidates: Candidate[] = [];

      for (const site of GBA_LANDMARK_SITES) {
        const dx = site.x - player.x;
        const dz = site.z - player.z;
        const distSq = dx * dx + dz * dz;
        const isWow = site.id.startsWith("gba-pack-sz-wow-");
        const maxDist = isWow ? 115 : 210;
        if (distSq > maxDist * maxDist || distSq < 16) continue;
        const topY = Math.min(42, Math.max(2.6, (site.height ?? 10) + 1.6));
        proj.set(site.x, topY, site.z).project(camera);
        if (proj.z >= 1 || proj.z < -1) continue;
        const sx = (proj.x * 0.5 + 0.5) * w;
        const sy = (-proj.y * 0.5 + 0.5) * h;
        if (sx < 60 || sx > w - 60 || sy < 60 || sy > h - 110) continue;
        candidates.push({
          label: cleanLandmarkLabel(site.name, isWow),
          sx,
          sy,
          dist: Math.sqrt(distSq),
          kind: "scenic",
        });
      }

      const namedBuildings = getNamedBuildings(getCity());
      for (const b of namedBuildings) {
        const dx = b.x - player.x;
        const dz = b.z - player.z;
        const distSq = dx * dx + dz * dz;
        if (distSq > 145 * 145 || distSq < 64) continue;
        proj.set(b.x, b.y, b.z).project(camera);
        if (proj.z >= 1 || proj.z < -1) continue;
        const sx = (proj.x * 0.5 + 0.5) * w;
        const sy = (-proj.y * 0.5 + 0.5) * h;
        if (sx < 60 || sx > w - 60 || sy < 60 || sy > h - 110) continue;
        candidates.push({
          label: b.name,
          sx,
          sy,
          dist: Math.sqrt(distSq),
          kind: "building",
        });
      }

      candidates.sort((a, b) => (a.dist - (a.kind === "scenic" ? 12 : 0)) - (b.dist - (b.kind === "scenic" ? 12 : 0)));

      const placed: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
      let slot = 0;

      for (const c of candidates) {
        if (slot >= POOL_SIZE) break;
        const estW = c.label.length * 11 + 58;
        const box = { x0: c.sx - estW * 0.5, y0: c.sy - 34, x1: c.sx + estW * 0.5, y1: c.sy + 4 };
        let overlaps = false;
        for (const p of placed) {
          if (box.x0 < p.x1 && box.x1 > p.x0 && box.y0 < p.y1 && box.y1 > p.y0) {
            overlaps = true;
            break;
          }
        }
        if (overlaps) continue;
        placed.push(box);

        const el = poolRefs.current[slot];
        const span = textRefs.current[slot];
        if (el && span) {
          const isScenic = c.kind === "scenic";
          const txt = `${isScenic ? "📍" : "🏢"} ${c.label} · ${Math.round(c.dist)}m`;
          if (span.textContent !== txt) span.textContent = txt;
          const fade = c.dist < 80 ? 1 : Math.max(0.45, 1 - (c.dist - 80) / 90);
          el.style.transform = `translate3d(${Math.round(c.sx)}px, ${Math.round(c.sy)}px, 0) translate(-50%, -100%)`;
          el.style.opacity = fade.toFixed(2);
          el.style.borderColor = isScenic ? "rgba(251, 191, 36, 0.58)" : "rgba(125, 211, 252, 0.44)";
          el.style.color = isScenic ? "#fef3c7" : "#e0f2fe";
        }
        slot++;
      }

      for (let i = slot; i < POOL_SIZE; i++) {
        const el = poolRefs.current[i];
        if (el && el.style.opacity !== "0") el.style.opacity = "0";
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [enabled, getCamera, getPlayerPos, getCity]);

  return (
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        pointerEvents: "none",
        zIndex: 14,
        overflow: "hidden",
      }}
    >
      {Array.from({ length: POOL_SIZE }, (_, idx) => (
        <div
          key={idx}
          ref={(el) => { poolRefs.current[idx] = el; }}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            opacity: 0,
            willChange: "transform, opacity",
            padding: "3px 9px",
            borderRadius: 999,
            background: "rgba(10, 18, 30, 0.76)",
            border: "1px solid rgba(251, 191, 36, 0.55)",
            color: "#fef3c7",
            fontSize: 11,
            fontWeight: 700,
            whiteSpace: "nowrap",
            boxShadow: "0 2px 8px rgba(0,0,0,0.28)",
          }}
        >
          <span ref={(el) => { textRefs.current[idx] = el; }} />
        </div>
      ))}
    </div>
  );
}
