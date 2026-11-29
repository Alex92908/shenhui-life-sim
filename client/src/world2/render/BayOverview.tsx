import { useEffect, useRef, useState } from "react";
import type { WorldRegionId } from "../cityData";
import { loadAtlasRegions, REGION_NAMES } from "../data/explorationAtlas";
import { GBA_LANDMARK_SITES } from "./gbaLandmarks";

type Destination = { id: WorldRegionId; x: number; z: number; name: string; fare: number; mode?: string };

export type BayTravelModeOption = {
  id: "hsr" | "bus" | "metro" | "ferry" | "taxi" | "carpool" | "planner";
  icon: string;
  label: string;
  fare: number;
  etaMin: number;
  accent: string;
};

const COASTAL_FERRY_REGIONS = new Set<WorldRegionId>(["sz", "hk", "mo", "zh", "gz", "zs", "dg"]);

function buildIntercityModes(from: Destination | undefined, to: Destination): BayTravelModeOption[] {
  const distKm = from ? Math.max(12, Math.hypot(to.x - from.x, to.z - from.z) / 1000) : 65;
  const hsrFare = Math.max(18, Math.round(to.fare || distKm * 0.72));
  const hsrMin = Math.max(14, Math.round((distKm / 210) * 60 + 8));
  const busFare = Math.max(15, Math.round(distKm * 0.42));
  const busMin = Math.max(28, Math.round((distKm / 78) * 60 + 10));
  const metroFare = Math.max(6, Math.min(36, Math.round(distKm * 0.28)));
  const metroMin = Math.max(25, Math.round((distKm / 52) * 60 + 12));
  const ferryFare = Math.max(68, Math.round(distKm * 1.45));
  const ferryMin = Math.max(30, Math.round((distKm / 55) * 60 + 12));
  const taxiFare = Math.max(48, Math.round(distKm * 3.1));
  const taxiMin = Math.max(22, Math.round((distKm / 85) * 60 + 6));
  const carpoolFare = Math.max(24, Math.round(distKm * 1.05));
  const carpoolMin = Math.max(26, Math.round((distKm / 80) * 60 + 10));

  const modes: BayTravelModeOption[] = [
    { id: "hsr", icon: "🚄", label: "高铁/城际", fare: hsrFare, etaMin: hsrMin, accent: "linear-gradient(135deg, #d9a441, #b7791f)" },
    { id: "bus", icon: "🚌", label: "城际大巴", fare: busFare, etaMin: busMin, accent: "linear-gradient(135deg, #0ea5e9, #0284c7)" },
    { id: "metro", icon: "🚇", label: "地铁接驳", fare: metroFare, etaMin: metroMin, accent: "linear-gradient(135deg, #2563eb, #1d4ed8)" },
  ];
  if (!from || COASTAL_FERRY_REGIONS.has(from.id) || COASTAL_FERRY_REGIONS.has(to.id)) {
    modes.push({ id: "ferry", icon: "⛴️", label: "船运/轮渡", fare: ferryFare, etaMin: ferryMin, accent: "linear-gradient(135deg, #06b6d4, #0891b2)" });
  }
  modes.push(
    { id: "taxi", icon: "🚕", label: "跨城打车", fare: taxiFare, etaMin: taxiMin, accent: "linear-gradient(135deg, #f59e0b, #ea580c)" },
    { id: "carpool", icon: "🚗", label: "顺风车", fare: carpoolFare, etaMin: carpoolMin, accent: "linear-gradient(135deg, #10b981, #059669)" },
    { id: "planner", icon: "🚆", label: "8合1全方案", fare: 0, etaMin: 0, accent: "linear-gradient(135deg, #6366f1, #4f46e5)" },
  );
  return modes;
}

export function BayOverview({
  region,
  cities,
  onTravel,
}: {
  region: WorldRegionId;
  cities: readonly Destination[];
  onTravel: (region: WorldRegionId, mode?: BayTravelModeOption) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [data, setData] = useState<Awaited<ReturnType<typeof loadAtlasRegions>>>();
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState(region);
  const [zoomFactor, setZoomFactor] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number; startX: number; startY: number; moved: boolean } | null>(null);
  const zoomRef = useRef(zoomFactor);
  zoomRef.current = zoomFactor;

  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const onNativeWheel = (event: WheelEvent) => {
      event.preventDefault();
      const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? node.clientHeight : 1;
      const sensitivity = event.ctrlKey ? 0.012 : 0.0024;
      const factor = Math.exp(-event.deltaY * units * sensitivity);
      setZoomFactor((z) => Math.min(8, Math.max(0.85, z * factor)));
    };
    node.addEventListener("wheel", onNativeWheel, { passive: false });
    return () => node.removeEventListener("wheel", onNativeWheel);
  }, []);

  useEffect(() => {
    let active = true;
    loadAtlasRegions()
      .then((result) => {
        if (active) setData(result);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const node = canvas.current,
      ctx = node?.getContext("2d");
    if (!node || !ctx || !data) return;
    const areas = Object.values(data);
    const west = Math.min(...areas.map((area) => area.bounds[0])),
      east = Math.max(...areas.map((area) => area.bounds[2]));
    const north = Math.min(...areas.map((area) => area.bounds[1])),
      south = Math.max(...areas.map((area) => area.bounds[3]));
    const paint = () => {
      const width = node.clientWidth,
        height = node.clientHeight,
        ratio = Math.min(devicePixelRatio, 2);
      const scale = Math.min(width / (east - west), height / (south - north)) * 0.89 * zoomFactor;
      const x = (value: number) => width / 2 + pan.x + (value - (west + east) / 2) * scale;
      const y = (value: number) => height / 2 + pan.y + (value - (north + south) / 2) * scale;
      node.width = Math.max(1, Math.round(width * ratio));
      node.height = Math.max(1, Math.round(height * ratio));
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

      // Deep ocean gradient
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, "#10212e");
      grad.addColorStop(1, "#183244");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Draw city outlines
      for (const city of cities) {
        const isCurrent = city.id === region;
        const isSel = city.id === selected;
        ctx.fillStyle = isSel ? "#4a7862" : isCurrent ? "#385e54" : "#27413d";
        ctx.strokeStyle = isSel ? "#f6c945" : isCurrent ? "#72efdd" : "#587872";
        ctx.lineWidth = isSel ? 2.2 : isCurrent ? 1.6 : 0.8;
        for (const outline of data[city.id].outline) {
          ctx.beginPath();
          outline.forEach(([px, pz], i) => (i ? ctx.lineTo(x(px), y(pz)) : ctx.moveTo(x(px), y(pz))));
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }

      // Draw intercity high-speed rail & bridge corridors connecting the 11 cities
      const byId = new Map(cities.map((c) => [c.id, c]));
      const corridors: [WorldRegionId, WorldRegionId][] = [
        ["gz", "fs"],
        ["gz", "dg"],
        ["dg", "sz"],
        ["sz", "hk"],
        ["sz", "hz"],
        ["gz", "zs"],
        ["zs", "zh"],
        ["zh", "mo"],
        ["sz", "zh"], // Shenzhong Link / Cross-bay
        ["hk", "zh"], // HZMB Bridge
        ["fs", "jm"],
        ["fs", "zq"],
      ];
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = "rgba(246, 201, 69, 0.42)";
      ctx.lineWidth = 1.6;
      for (const [aId, bId] of corridors) {
        const a = byId.get(aId),
          b = byId.get(bId);
        if (!a || !b) continue;
        ctx.beginPath();
        ctx.moveTo(x(a.x), y(a.z));
        ctx.lineTo(x(b.x), y(b.z));
        ctx.stroke();
      }
      ctx.restore();

      // Draw landmark stars across the 11 cities
      for (const lm of GBA_LANDMARK_SITES) {
        const lx = x(lm.x),
          lz = y(lm.z);
        ctx.fillStyle = lm.region === selected ? "#ffd166" : "rgba(255, 209, 102, 0.55)";
        ctx.beginPath();
        ctx.arc(lx, lz, lm.region === selected ? 3.2 : 2.0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw city hubs & names
      ctx.font = "800 13px system-ui, sans-serif";
      ctx.textAlign = "center";
      for (const city of cities) {
        const px = x(city.x),
          pz = y(city.z);
        ctx.fillStyle = city.id === region ? "#66dbf7" : city.id === selected ? "#f6c945" : "#a7dde0";
        ctx.beginPath();
        ctx.arc(px, pz, city.id === selected || city.id === region ? 5.2 : 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#10212e";
        ctx.lineWidth = 3.5;
        ctx.strokeText(REGION_NAMES[city.id], px, pz - 10);
        ctx.fillText(REGION_NAMES[city.id], px, pz - 10);
      }
    };
    const observer = new ResizeObserver(paint);
    observer.observe(node);
    paint();
    return () => observer.disconnect();
  }, [cities, data, pan.x, pan.y, region, selected, zoomFactor]);

  const originCity = cities.find((city) => city.id === region);
  const destination = cities.find((city) => city.id === selected);
  const selectedLandmarks = GBA_LANDMARK_SITES.filter((s) => s.region === selected);
  const travelModes = destination && destination.id !== region ? buildIntercityModes(originCity, destination) : [];

  return (
    <div className="world2-bay-atlas" style={{ position: "absolute", inset: 0 }}>
      <canvas
        ref={canvas}
        aria-label="粤港澳大湾区城市轮廓"
        style={{ width: "100%", height: "100%", display: "block", touchAction: "none", cursor: "grab" }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          dragRef.current = { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, moved: false };
        }}
        onPointerMove={(e) => {
          const d = dragRef.current;
          if (!d) return;
          if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 5) return;
          const dx = e.clientX - d.x;
          const dy = e.clientY - d.y;
          d.x = e.clientX;
          d.y = e.clientY;
          d.moved = true;
          setPan((p) => ({ x: p.x + dx, y: p.y + dy }));
        }}
        onPointerCancel={() => { dragRef.current = null; }}
        onPointerUp={(e) => {
          const d = dragRef.current;
          dragRef.current = null;
          if (d?.moved) return;
          const node = canvas.current;
          if (!node || !data) return;
          const rect = node.getBoundingClientRect();
          const areas = Object.values(data);
          const west = Math.min(...areas.map((a) => a.bounds[0])),
            east = Math.max(...areas.map((a) => a.bounds[2]));
          const north = Math.min(...areas.map((a) => a.bounds[1])),
            south = Math.max(...areas.map((a) => a.bounds[3]));
          const scale = Math.min(rect.width / (east - west), rect.height / (south - north)) * 0.89 * zoomFactor;
          const worldX = (west + east) / 2 + (e.clientX - rect.left - rect.width / 2 - pan.x) / scale;
          const worldZ = (north + south) / 2 + (e.clientY - rect.top - rect.height / 2 - pan.y) / scale;
          let bestCity = selected;
          let bestDist = Infinity;
          for (const c of cities) {
            const dist = Math.hypot(c.x - worldX, c.z - worldZ);
            if (dist < bestDist) {
              bestDist = dist;
              bestCity = c.id;
            }
          }
          setSelected(bestCity);
        }}
      />
      <div className="world2-detail-map-tools" style={{ bottom: destination && destination.id !== region ? 108 : 62 }}>
        <button type="button" aria-label="放大湾区地图" onClick={() => setZoomFactor((z) => Math.min(8, z * 1.4))}>＋</button>
        <button type="button" aria-label="缩小湾区地图" onClick={() => setZoomFactor((z) => Math.max(0.85, z / 1.4))}>－</button>
        <button type="button" onClick={() => { setZoomFactor(1); setPan({ x: 0, y: 0 }); }}>重置</button>
      </div>
      <div
        className="world2-bay-atlas-choices"
        aria-label="选择城市与城际出行方式"
        style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, padding: "10px 14px 14px" }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 6 }}>
          {cities.map((city) => (
            <button
              type="button"
              key={city.id}
              aria-pressed={selected === city.id}
              onClick={() => setSelected(city.id)}
            >
              {city.id === region ? `📍 ${REGION_NAMES[city.id]}` : REGION_NAMES[city.id]}
            </button>
          ))}
        </div>
        {destination && (
          destination.id === region ? (
            <div style={{ fontSize: 12, color: "#94a3b8", fontWeight: 600 }}>
              当前在 <strong style={{ color: "#7dd3fc" }}>{REGION_NAMES[destination.id]}</strong> · 点击地图或上方城市即可选择高铁 / 大巴 / 地铁 / 船运 / 打车 / 顺风车跨城出行
            </div>
          ) : (
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: 12, color: "#e2e8f0", fontWeight: 700, marginRight: 2 }}>
                前往 {REGION_NAMES[destination.id]}：
              </span>
              {travelModes.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onTravel(destination.id, m)}
                  style={{
                    background: m.accent,
                    color: "#fff",
                    border: "1px solid rgba(255,255,255,0.22)",
                    fontWeight: 800,
                    padding: "5px 10px",
                    borderRadius: 999,
                    cursor: "pointer",
                  }}
                >
                  {m.id === "planner"
                    ? `${m.icon} ${m.label}`
                    : `${m.icon} ${m.label} · ¥${m.fare} · ${m.etaMin}分`}
                </button>
              ))}
            </div>
          )
        )}
      </div>
      {selectedLandmarks.length > 0 && (
        <div
          style={{
            position: "absolute",
            top: 12,
            right: 12,
            padding: "8px 12px",
            borderRadius: 12,
            background: "rgba(13, 24, 36, 0.88)",
            border: "1px solid rgba(246, 201, 69, 0.35)",
            color: "#f2f7fc",
            fontSize: 12,
            maxWidth: 240,
          }}
        >
          <div style={{ fontWeight: 800, color: "#f6c945", marginBottom: 4 }}>
            {REGION_NAMES[selected]} 3D 文旅地标
          </div>
          {selectedLandmarks.map((s) => (
            <div key={s.id} style={{ fontSize: 11, color: "#cce0f0", lineHeight: 1.5 }}>
              ★ {s.name}
            </div>
          ))}
        </div>
      )}
      <small>{error ? "城市轮廓暂不可用" : "点击任意城市可预览地标并跨城出行 · © OpenStreetMap"}</small>
    </div>
  );
}
