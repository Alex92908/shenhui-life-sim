import { useEffect, useRef, useState } from "react";
import type { WorldRegionId } from "../cityData";
import { loadAtlasRegions, REGION_NAMES } from "../data/explorationAtlas";

type Destination = { id: WorldRegionId; x: number; z: number; name: string; fare: number };

export function BayOverview({ region, cities, onTravel }: {
  region: WorldRegionId;
  cities: readonly Destination[];
  onTravel: (region: WorldRegionId) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [data, setData] = useState<Awaited<ReturnType<typeof loadAtlasRegions>>>();
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState(region);

  useEffect(() => {
    let active = true;
    loadAtlasRegions().then((result) => { if (active) setData(result); })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const node = canvas.current, ctx = node?.getContext("2d");
    if (!node || !ctx || !data) return;
    const areas = Object.values(data);
    const west = Math.min(...areas.map((area) => area.bounds[0])), east = Math.max(...areas.map((area) => area.bounds[2]));
    const north = Math.min(...areas.map((area) => area.bounds[1])), south = Math.max(...areas.map((area) => area.bounds[3]));
    const paint = () => {
      const width = node.clientWidth, height = node.clientHeight, ratio = Math.min(devicePixelRatio, 2);
      const scale = Math.min(width / (east - west), height / (south - north)) * 0.89;
      const x = (value: number) => width / 2 + (value - (west + east) / 2) * scale;
      const y = (value: number) => height / 2 + (value - (north + south) / 2) * scale;
      node.width = Math.max(1, Math.round(width * ratio));
      node.height = Math.max(1, Math.round(height * ratio));
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.fillStyle = "#172b39";
      ctx.fillRect(0, 0, width, height);
      for (const city of cities) {
        ctx.fillStyle = city.id === selected ? "#62826e" : "#344e49";
        ctx.strokeStyle = city.id === selected ? "#a8d0a8" : "#647f79";
        ctx.lineWidth = city.id === selected ? 1.7 : 0.7;
        for (const outline of data[city.id].outline) {
          ctx.beginPath();
          outline.forEach(([px, pz], i) => i ? ctx.lineTo(x(px), y(pz)) : ctx.moveTo(x(px), y(pz)));
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }
      ctx.font = "600 13px system-ui";
      ctx.textAlign = "center";
      for (const city of cities) {
        const px = x(city.x), pz = y(city.z);
        ctx.fillStyle = city.id === region ? "#ffe08a" : "#a7dde0";
        ctx.beginPath();
        ctx.arc(px, pz, 3.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#172b39";
        ctx.lineWidth = 3;
        ctx.strokeText(REGION_NAMES[city.id], px, pz - 8);
        ctx.fillText(REGION_NAMES[city.id], px, pz - 8);
      }
    };
    const observer = new ResizeObserver(paint);
    observer.observe(node);
    paint();
    return () => observer.disconnect();
  }, [cities, data, region, selected]);

  const destination = cities.find((city) => city.id === selected);
  return <div className="world2-bay-atlas">
    <canvas ref={canvas} aria-label="粤港澳大湾区城市轮廓" />
    <div className="world2-bay-atlas-choices" aria-label="选择城市">
      {cities.map((city) => <button type="button" key={city.id} aria-pressed={selected === city.id} onClick={() => setSelected(city.id)}>
        {REGION_NAMES[city.id]}
      </button>)}
      {destination && <button type="button" disabled={destination.id === region} onClick={() => onTravel(destination.id)}>
        {destination.id === region ? "当前城市" : `前往${REGION_NAMES[destination.id]} · ¥${destination.fare}`}
      </button>}
    </div>
    <small>{error ? "城市轮廓暂不可用" : "© OpenStreetMap"}</small>
  </div>;
}
