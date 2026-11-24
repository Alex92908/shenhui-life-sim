// Circular heading-up radar for the street. The player arrow stays
// pointing up; streets, blocks and the shore rotate around it.
// Inside the Nanshan tile the lines are the real OSM streets. Elsewhere
// they are the 1.0 road corridors, in the same metres.

import { useEffect, useMemo, useRef, useState } from "react";
import { ROADS } from "../../roads";
import type { SliceBuilding, SliceCity, SliceRoad, WorldRegionId } from "../cityData";
import { loadAtlasRegions, loadMapTile, loadOverviewRoads, mapCellKeys, REGION_NAMES, type AtlasRegion, type MapPoint } from "../data/explorationAtlas";
import { COAST, METRO_STOPS, SHENZHEN_PLACES } from "../data/shenzhenWide";
import { livePose, miniToEnu, radarOffset } from "../gameplay/miniFrame";

const RANGE_M = 118;
const SIZE = 256;
const REDRAW_INTERVAL_MS = 1000 / 15;
const MARKS = SHENZHEN_PLACES.filter((place) => place.shape);

const SKIP_KIND = new Set(["footway", "path", "steps", "corridor", "cycleway"]);

let legacyRoads: [number, number, number, number][] | null = null;
type Bounds = { minX: number; maxX: number; minZ: number; maxZ: number };
function bounds(points: [number, number][]): Bounds {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of points) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  return { minX, maxX, minZ, maxZ };
}
const buildingBounds = new WeakMap<SliceBuilding, Bounds>();
const roadBounds = new WeakMap<SliceRoad, Bounds>();
let streamedCity: SliceCity | null = null;
export function setStreetRadarCity(city: SliceCity): void {
  streamedCity = city;
}

function cityRoads(): [number, number, number, number][] {
  if (!legacyRoads) {
    legacyRoads = ROADS.sz.map((road) => {
      const a = miniToEnu(road.x1, road.z1);
      const b = miniToEnu(road.x2, road.z2);
      return [a.x, a.z, b.x, b.z];
    });
  }
  return legacyRoads;
}

export function StreetRadar({ expanded, onToggle, waypoint, route }: { waypoint: { x: number; z: number } | null; route: MapPoint[]; expanded: boolean; onToggle: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let frame = 0;
    let lastDrawAt = -Infinity;
    let cell = "";
    let lastRoads: SliceRoad[] | undefined, lastBuildings: SliceBuilding[] | undefined;
    let roads: SliceRoad[] = [], buildings: SliceBuilding[] = [];
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      // The radar is a small secondary map. Its OSM polygon projection and
      // canvas strokes do not need to run at the 3D scene's 60–120 Hz.
      if (now - lastDrawAt < REDRAW_INTERVAL_MS) return;
      lastDrawAt = now;
      const canvas = canvasRef.current;
      const g = canvas?.getContext("2d");
      const here = livePose;
      if (!canvas || !g) return;
      const gx = Math.floor(here.x / 64), gz = Math.floor(here.z / 64);
      const key = gx + "," + gz;
      if (key !== cell || lastRoads !== streamedCity?.roads || lastBuildings !== streamedCity?.buildings) {
        cell = key;
        lastRoads = streamedCity?.roads;
        lastBuildings = streamedCity?.buildings;
        const pad = RANGE_M * 1.6;
        const overlaps = (b: Bounds) => b.maxX >= gx * 64 - pad && b.minX <= (gx + 1) * 64 + pad
          && b.maxZ >= gz * 64 - pad && b.minZ <= (gz + 1) * 64 + pad;
        roads = (lastRoads ?? []).filter(road => {
          if (SKIP_KIND.has(road.kind)) return false;
          const b = roadBounds.get(road) ?? bounds(road.points);
          roadBounds.set(road, b);
          return overlaps(b);
        });
        buildings = (lastBuildings ?? []).filter(building => {
          const b = buildingBounds.get(building) ?? bounds(building.footprint);
          buildingBounds.set(building, b);
          return overlaps(b);
        });
      }
      const cx = SIZE / 2;
      const cy = SIZE / 2;
      const radius = SIZE / 2 - 6;
      const scale = (radius - 8) / RANGE_M;
      const project = (x: number, z: number) => {
        const offset = radarOffset(x - here.x, z - here.z, here.yaw);
        return { x: cx + offset.right * scale, y: cy - offset.forward * scale, offset };
      };
      const near = (x: number, z: number, pad = 0) => Math.hypot(x - here.x, z - here.z) <= RANGE_M + pad;

      g.clearRect(0, 0, SIZE, SIZE);
      g.save();
      g.beginPath();
      g.rect(4, 4, SIZE - 8, SIZE - 8);
      g.clip();
      g.fillStyle = "#33433e";
      g.fillRect(0, 0, SIZE, SIZE);

      g.fillStyle = "#65756b";
      for (const building of buildings) {
        const ring = building.footprint;
        if (ring.length < 3) continue;
        g.beginPath();
        ring.forEach(([x, z], index) => {
          const p = project(x, z);
          if (index) g.lineTo(p.x, p.y);
          else g.moveTo(p.x, p.y);
        });
        g.closePath();
        g.fill();
      }

      g.lineCap = "round";
      g.strokeStyle = "rgba(214, 224, 214, 0.88)";
      const inTile = roads.length > 0;
      if (inTile) {
        for (const road of roads) {
          const wide = road.kind === "primary" || road.kind === "trunk" || road.kind === "motorway";
          g.lineWidth = wide ? 5 : road.kind === "residential" || road.kind === "service" ? 2.2 : 3.4;
          g.beginPath();
          road.points.forEach(([x, z], index) => {
            const p = project(x, z);
            if (index) g.lineTo(p.x, p.y);
            else g.moveTo(p.x, p.y);
          });
          g.stroke();
        }
      } else {
        g.lineWidth = 3;
        for (const [x1, z1, x2, z2] of cityRoads()) {
          if (!near(x1, z1, 40) && !near(x2, z2, 40)) continue;
          const a = project(x1, z1);
          const b = project(x2, z2);
          g.beginPath();
          g.moveTo(a.x, a.y);
          g.lineTo(b.x, b.y);
          g.stroke();
        }
      }

      g.strokeStyle = "#3d7ea3";
      g.lineWidth = 3;
      g.beginPath();
      let pen = false;
      for (let i = 0; i < COAST.length - 1; i++) {
        const a = COAST[i]!;
        const b = COAST[i + 1]!;
        if (!near(a[0], a[1], 30) && !near(b[0], b[1], 30)) {
          pen = false;
          continue;
        }
        const pa = project(a[0], a[1]);
        const pb = project(b[0], b[1]);
        if (!pen) g.moveTo(pa.x, pa.y);
        g.lineTo(pb.x, pb.y);
        pen = true;
      }
      g.stroke();

      for (const stop of METRO_STOPS) {
        if (!near(stop.x, stop.z)) continue;
        const p = project(stop.x, stop.z);
        g.fillStyle = "#3ddc97";
        g.fillRect(p.x - 3.5, p.y - 3.5, 7, 7);
      }
      for (const place of MARKS) {
        if (!near(place.x, place.z)) continue;
        const p = project(place.x, place.z);
        g.fillStyle = "#f0c14a";
        g.beginPath();
        g.arc(p.x, p.y, 5, 0, Math.PI * 2);
        g.fill();
      }

      if (route.length > 1) {
        g.beginPath();
        route.forEach(([x, z], i) => {
          const p = project(x, z);
          if (i) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y);
        });
        g.lineJoin = "round";
        g.lineWidth = 6;
        g.strokeStyle = "#85dfe9";
        g.stroke();
      }
      if (waypoint) {
        const point = project(waypoint.x, waypoint.z);
        const dx = point.x - cx;
        const dy = point.y - cy;
        const shrink = Math.min(1, (radius - 21) / Math.max(1, Math.abs(dx), Math.abs(dy)));
        g.beginPath();
        g.arc(cx + dx * shrink, cy + dy * shrink, 6, 0, Math.PI * 2);
        g.fillStyle = "#fb804e";
        g.fill();
      }
      g.restore();

      g.beginPath();
      g.rect(4, 4, SIZE - 8, SIZE - 8);
      g.strokeStyle = "rgba(255,255,255,0.42)";
      g.lineWidth = 6;
      g.stroke();

      const north = radarOffset(0, -1, here.yaw);
      const northLen = Math.hypot(north.right, north.forward) || 1;
      g.fillStyle = "#f4f7f2";
      g.font = "700 22px sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("N", cx + (north.right / northLen) * (radius - 16), cy - (north.forward / northLen) * (radius - 16));

      g.fillStyle = "#ffd365";
      g.beginPath();
      g.moveTo(cx, cy - 12);
      g.lineTo(cx - 7, cy + 8);
      g.lineTo(cx, cy + 3);
      g.lineTo(cx + 7, cy + 8);
      g.closePath();
      g.fill();
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [waypoint, route]);

  return (
    <button type="button" className="world2-radar" aria-label={expanded ? "小地图：返回街景" : "小地图：打开地图"} aria-expanded={expanded} onClick={onToggle}>
      <canvas ref={canvasRef} width={SIZE} height={SIZE} aria-hidden="true" />
      <span>{expanded ? "返回街景" : "打开地图"}</span>
    </button>
  );
}

export function StreetDetailMap({ region, player, waypoint, route, onMark }: {
  region: WorldRegionId;
  player: { x: number; z: number };
  waypoint: { x: number; z: number } | null;
  route: MapPoint[];
  onMark: (position: { x: number; z: number; name: string }) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [center, setCenter] = useState(() => ({ x: player.x, z: player.z }));
  const [scale, setScale] = useState(0.66);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [district, setDistrict] = useState<AtlasRegion>();
  const [overview, setOverview] = useState<Awaited<ReturnType<typeof loadOverviewRoads>>>([]);
  const [tiles, setTiles] = useState<SliceCity[]>([]);
  const [error, setError] = useState(false);
  const drag = useRef<{ x: number; y: number; startX: number; startY: number; moved: boolean } | null>(null);
  const cityCells = useMemo(() => new Set(district?.cells), [district]);
  const overviewLines = useMemo(() => {
    const arterial: { line: MapPoint[]; extent: Bounds }[] = [];
    const other: typeof arterial = [];
    for (const [kind, ...line] of overview) {
      const group = kind === "motorway" || kind === "trunk" ? arterial : other;
      group.push({ line, extent: bounds(line) });
    }
    return [{ runs: other, width: 0.85 }, { runs: arterial, width: 1.4 }];
  }, [overview]);

  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setSize({ width: node.clientWidth, height: node.clientHeight }));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([loadAtlasRegions(), loadOverviewRoads(region)]).then(([data, roads]) => {
      if (active) { setDistrict(data[region]); setOverview(roads); }
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [region]);

  const spanX = size.width / (2 * scale), spanZ = size.height / (2 * scale);
  const keySignature = district && size.width > 0 && scale >= 0.16
    ? mapCellKeys([center.x - spanX, center.z - spanZ, center.x + spanX, center.z + spanZ], cityCells, 16)?.join("|") ?? ""
    : "";
  useEffect(() => {
    if (!keySignature) { setTiles([]); return; }
    let active = true;
    const wait = window.setTimeout(() => {
      void Promise.allSettled(keySignature.split("|").map(loadMapTile)).then((results) => {
        if (active) setTiles(results.flatMap((item) => item.status === "fulfilled" ? [item.value] : []));
      });
    }, 130);
    return () => { active = false; window.clearTimeout(wait); };
  }, [keySignature]);

  useEffect(() => {
    const node = canvas.current;
    const g = node?.getContext("2d");
    if (!node || !g) return;
    const paint = () => {
      const { width, height } = node.getBoundingClientRect();
      const ratio = Math.min(devicePixelRatio, 2);
      node.width = Math.max(1, Math.round(width * ratio));
      node.height = Math.max(1, Math.round(height * ratio));
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      const xAt = (x: number) => width / 2 + (x - center.x) * scale;
      const yAt = (z: number) => height / 2 + (z - center.z) * scale;
      const viewport = (b: Bounds) => xAt(b.maxX) >= 0 && xAt(b.minX) <= width && yAt(b.maxZ) >= 0 && yAt(b.minZ) <= height;
      const appendLine = (ring: MapPoint[]) => {
        ring.forEach(([x, z], i) => i ? g.lineTo(xAt(x), yAt(z)) : g.moveTo(xAt(x), yAt(z)));
      };
      const path = (ring: MapPoint[]) => {
        g.beginPath();
        appendLine(ring);
      };
      g.fillStyle = "#1c2931";
      g.fillRect(0, 0, width, height);
      g.fillStyle = "#2a3a3e";
      for (const ring of district?.outline ?? []) {
        path(ring);
        g.fill();
      }
      g.strokeStyle = "#82999c";
      for (const { runs, width } of overviewLines) {
        g.lineWidth = width;
        g.beginPath();
        for (const { line, extent } of runs) if (viewport(extent)) appendLine(line);
        g.stroke();
      }
      const detail = tiles.length ? tiles : keySignature && streamedCity ? [streamedCity] : [];
      g.fillStyle = "#304642";
      for (const green of detail.flatMap((tile) => tile.greenAreas ?? [])) {
        if (!viewport(bounds(green.footprint))) continue;
        path(green.footprint);
        g.fill();
      }
      g.fillStyle = "#39474e";
      for (const building of detail.flatMap((tile) => tile.buildings)) {
        const b = buildingBounds.get(building) ?? bounds(building.footprint);
        buildingBounds.set(building, b);
        if (!viewport(b)) continue;
        path(building.footprint);
        g.fill();
      }
      g.lineCap = "round";
      g.lineJoin = "round";
      const roads = [];
      const drawnRoads = new Set<string>();
      for (const road of detail.flatMap((tile) => tile.roads)) {
        if ((scale < 0.38 && SKIP_KIND.has(road.kind)) || (road.layer ?? 0) < 0) continue;
        if (drawnRoads.has(road.id)) continue;
        const b = roadBounds.get(road) ?? bounds(road.points);
        roadBounds.set(road, b);
        if (!viewport(b)) continue;
        drawnRoads.add(road.id);
        roads.push(road);
        const arterial = /motorway|trunk|primary|secondary/.test(road.kind);
        g.strokeStyle = arterial ? "#ccd7d4" : "#7b8d93";
        g.lineWidth = Math.max(1, (road.widthM ?? (arterial ? 9 : 4)) * scale * 0.58);
        path(road.points);
        g.stroke();
      }
      const drawn = new Set<string>();
      g.font = "600 12px system-ui, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      for (const road of roads) {
        if (!road.name || drawn.has(road.name) || (scale < 0.5 && !/primary|secondary|trunk/.test(road.kind))) continue;
        const a = road.points[0], b = road.points.at(-1);
        if (!a || !b || Math.hypot(a[0] - b[0], a[1] - b[1]) * scale < 45) continue;
        const x = xAt((a[0] + b[0]) / 2), y = yAt((a[1] + b[1]) / 2);
        if (x < 44 || x > width - 44 || y < 16 || y > height - 16) continue;
        drawn.add(road.name);
        g.strokeStyle = "#1c2931";
        g.lineWidth = 3.5;
        g.strokeText(road.name, x, y);
        g.fillStyle = "#ecf0ec";
        g.fillText(road.name, x, y);
      }
      if (route.length > 1) {
        path(route);
        g.strokeStyle = "#85dfe9";
        g.lineWidth = 3.5;
        g.stroke();
      }
      for (const [point, color, radius] of [[waypoint, "#ff955b", 7], [player, "#66dbf7", 5]] as const) {
        if (!point) continue;
        g.beginPath();
        g.arc(xAt(point.x), yAt(point.z), radius, 0, Math.PI * 2);
        g.fillStyle = color;
        g.fill();
        g.strokeStyle = "#162129";
        g.lineWidth = 2;
        g.stroke();
      }
    };
    const observer = new ResizeObserver(paint);
    observer.observe(node);
    paint();
    return () => observer.disconnect();
  }, [center, district, keySignature, overviewLines, player.x, player.z, route, scale, tiles, waypoint]);

  const zoom = (factor: number) => setScale((value) => Math.min(2.3, Math.max(0.002, value * factor)));
  const fitCity = () => {
    if (!district) return;
    const [west, north, east, south] = district.bounds;
    setCenter({ x: (west + east) / 2, z: (north + south) / 2 });
    setScale(Math.min(size.width / (east - west), size.height / (south - north)) * 0.86);
  };
  return (
    <div className="world2-detail-map">
      <canvas ref={canvas} aria-label={`${REGION_NAMES[region]}街道地图`} onWheel={(event) => zoom(event.deltaY < 0 ? 1.19 : 1 / 1.19)}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, moved: false };
        }}
        onPointerMove={(event) => {
          const pointer = drag.current;
          if (!pointer || (!pointer.moved && Math.hypot(event.clientX - pointer.startX, event.clientY - pointer.startY) < 5)) return;
          const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
          setCenter((value) => ({ x: value.x - dx / scale, z: value.z - dy / scale }));
          pointer.x = event.clientX;
          pointer.y = event.clientY;
          pointer.moved = true;
        }}
        onPointerCancel={() => { drag.current = null; }}
        onPointerUp={(event) => {
          const pointer = drag.current;
          drag.current = null;
          if (!pointer || pointer.moved) return;
          const rect = event.currentTarget.getBoundingClientRect();
          onMark({ name: "地图标记", x: center.x + (event.clientX - rect.left - rect.width / 2) / scale,
            z: center.z + (event.clientY - rect.top - rect.height / 2) / scale });
        }}
      />
      <div className="world2-detail-map-tools">
        <button type="button" aria-label="放大街道地图" onClick={() => zoom(1.4)}>＋</button>
        <button type="button" aria-label="缩小街道地图" onClick={() => zoom(1 / 1.4)}>－</button>
        {waypoint && <button type="button" onClick={() => { setCenter({ ...waypoint }); setScale(0.66); }}>看目的地</button>}
        {district && <button type="button" onClick={fitCity}>查看全城</button>}
        <button type="button" onClick={() => { setCenter({ ...player }); setScale(0.66); }}>回到位置</button>
      </div>
      <div className="world2-detail-map-key">
        {error ? "全城底图暂不可用" : "↑ 北 · 点地图标记"} · © OpenStreetMap
        {region === "hk" && <> · <a style={{ pointerEvents: "auto", textDecoration: "underline" }}
          href="https://portal.csdi.gov.hk/csdi-webpage/dataset/landsd_rcd_1637211194312_35158"
          target="_blank" rel="noreferrer">楼名 © 香港特区政府地政总署 · CSDI</a></>}
      </div>
    </div>
  );
}
