import { useEffect, useRef, useState } from "react";
import type { WorldRegionId } from "../cityData";
import { loadAtlasRegions, REGION_NAMES } from "../data/explorationAtlas";
import { GBA_LANDMARK_SITES } from "./gbaLandmarks";

type Destination = { id: WorldRegionId; x: number; z: number; name: string; fare: number; mode?: string };

export function BayOverview({
  region,
  cities,
  onTravel,
}: {
  region: WorldRegionId;
  cities: readonly Destination[];
  onTravel: (region: WorldRegionId) => void;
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

  const destination = cities.find((city) => city.id === selected);
  const selectedLandmarks = GBA_LANDMARK_SITES.filter((s) => s.region === selected);

  return (
    <div className="world2-bay-atlas" style={{ position: "relative" }}>
      <canvas
        ref={canvas}
        aria-label="粤港澳大湾区城市轮廓"
        style={{ touchAction: "none", cursor: "grab" }}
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
      <div className="world2-detail-map-tools" style={{ bottom: 56 }}>
        <button type="button" aria-label="放大湾区地图" onClick={() => setZoomFactor((z) => Math.min(8, z * 1.4))}>＋</button>
        <button type="button" aria-label="缩小湾区地图" onClick={() => setZoomFactor((z) => Math.max(0.85, z / 1.4))}>－</button>
        <button type="button" onClick={() => { setZoomFactor(1); setPan({ x: 0, y: 0 }); }}>重置</button>
      </div>
      <div className="world2-bay-atlas-choices" aria-label="选择城市">
        {cities.map((city) => (
          <button
            type="button"
            key={city.id}
            aria-pressed={selected === city.id}
            onClick={() => setSelected(city.id)}
          >
            {REGION_NAMES[city.id]}
          </button>
        ))}
        {destination && (
          <button
            type="button"
            disabled={destination.id === region}
            onClick={() => onTravel(destination.id)}
            style={
              destination.id !== region
                ? { background: "#d9a441", color: "#141d29", fontWeight: 900 }
                : undefined
            }
          >
            {destination.id === region
              ? `当前在${REGION_NAMES[destination.id]}`
              : `🚄 前往${REGION_NAMES[destination.id]} · ¥${destination.fare}`}
          </button>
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
