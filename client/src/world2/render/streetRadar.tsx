// Circular heading-up radar for the street + full-city interactive StreetDetailMap.
// Upgraded with GTA 6 / Watch Dogs tactical atlas styling:
// - Background neighboring GBA city outlines so no city ever floats in an empty dark void
// - Coordinate grid & dynamic scale bar (100 m / 500 m / 2 km / 10 km)
// - GBA 3D Cultural & Skyline Landmark pins, metro station badges, and quick teleport / route drawer
// - Smooth auto-fit on city switch and instant click-to-mark / double-click-to-teleport

import { useEffect, useMemo, useRef, useState } from "react";
import { ROADS } from "../../roads";
import type { SliceBuilding, SliceCity, SliceRoad, WorldRegionId } from "../cityData";
import {
  loadAtlasRegions,
  loadMapTile,
  loadOverviewRoads,
  mapCellKeys,
  REGION_NAMES,
  type AtlasRegion,
  type MapPoint,
} from "../data/explorationAtlas";
import { COAST, METRO_STOPS, SHENZHEN_PLACES } from "../data/shenzhenWide";
import { livePose, miniToEnu, radarOffset } from "../gameplay/miniFrame";
import { GBA_LANDMARK_SITES, type GbaLandmarkSite } from "./gbaLandmarks";

const RANGE_M = 185;
const SIZE = 256;
const REDRAW_INTERVAL_MS = 1000 / 15;
const MARKS = SHENZHEN_PLACES.filter((place) => place.shape);

const FOOT_KIND = new Set(["footway", "pedestrian", "path", "steps", "corridor", "cycleway"]);
const radarFallbackTiles = new Map<string, SliceCity | null>();
const radarLoadingTiles = new Set<string>();

let legacyRoads: [number, number, number, number][] | null = null;
type Bounds = { minX: number; maxX: number; minZ: number; maxZ: number };
function bounds(points: [number, number][]): Bounds {
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (const [x, z] of points) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  return { minX, maxX, minZ, maxZ };
}
const buildingBounds = new WeakMap<SliceBuilding, Bounds>();
const roadBounds = new WeakMap<SliceRoad, Bounds>();
const RADAR_BUCKET_M = 256;
type RadarSpatialGrid = {
  roads: Map<string, SliceRoad[]>;
  buildings: Map<string, SliceBuilding[]>;
};
const citySpatialCache = new WeakMap<SliceCity, RadarSpatialGrid>();
function getCitySpatialGrid(city: SliceCity): RadarSpatialGrid {
  const existing = citySpatialCache.get(city);
  if (existing) return existing;
  const roadsMap = new Map<string, SliceRoad[]>();
  const bldMap = new Map<string, SliceBuilding[]>();
  for (const road of city.roads) {
    if (!road.points.length) continue;
    const b = roadBounds.get(road) ?? bounds(road.points);
    roadBounds.set(road, b);
    const x0 = Math.floor(b.minX / RADAR_BUCKET_M), x1 = Math.floor(b.maxX / RADAR_BUCKET_M);
    const z0 = Math.floor(b.minZ / RADAR_BUCKET_M), z1 = Math.floor(b.maxZ / RADAR_BUCKET_M);
    for (let gx = x0; gx <= x1; gx++) {
      for (let gz = z0; gz <= z1; gz++) {
        const k = `${gx},${gz}`;
        const list = roadsMap.get(k);
        if (list) list.push(road); else roadsMap.set(k, [road]);
      }
    }
  }
  for (const building of city.buildings) {
    if (building.footprint.length < 3) continue;
    const b = buildingBounds.get(building) ?? bounds(building.footprint);
    buildingBounds.set(building, b);
    const x0 = Math.floor(b.minX / RADAR_BUCKET_M), x1 = Math.floor(b.maxX / RADAR_BUCKET_M);
    const z0 = Math.floor(b.minZ / RADAR_BUCKET_M), z1 = Math.floor(b.maxZ / RADAR_BUCKET_M);
    for (let gx = x0; gx <= x1; gx++) {
      for (let gz = z0; gz <= z1; gz++) {
        const k = `${gx},${gz}`;
        const list = bldMap.get(k);
        if (list) list.push(building); else bldMap.set(k, [building]);
      }
    }
  }
  const built = { roads: roadsMap, buildings: bldMap };
  citySpatialCache.set(city, built);
  return built;
}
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

export function StreetRadar({
  expanded,
  onToggle,
  waypoint,
  route,
}: {
  waypoint: { x: number; z: number } | null;
  route: MapPoint[];
  expanded: boolean;
  onToggle: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let frame = 0;
    let lastDrawAt = -Infinity;
    let cell = "";
    let lastRoads: SliceRoad[] | undefined, lastBuildings: SliceBuilding[] | undefined;
    let lastFallbackCount = -1;
    // Store local metre coordinates, not screen pixels. Moving or turning only
    // changes the canvas transform, preserving all footprint and road vertices.
    let footprints = new Path2D();
    const streets = new Map<number, Path2D>();
    let originX = 0, originZ = 0;
    let roads: SliceRoad[] = [],
      buildings: SliceBuilding[] = [];
    let lastDrawnX = Infinity,
      lastDrawnZ = Infinity,
      lastDrawnYaw = Infinity;
    let lastDrawnWaypoint: { x: number; z: number } | null | undefined;
    let lastDrawnRouteLen = -1;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - lastDrawAt < REDRAW_INTERVAL_MS) return;
      lastDrawAt = now;
      const canvas = canvasRef.current;
      const g = canvas?.getContext("2d");
      const here = livePose;
      if (!canvas || !g) return;
      const gx = Math.floor(here.x / 64),
        gz = Math.floor(here.z / 64);
      const key = gx + "," + gz;
      const dataChanged =
        key !== cell ||
        lastRoads !== streamedCity?.roads ||
        lastBuildings !== streamedCity?.buildings ||
        lastFallbackCount !== radarFallbackTiles.size;
      if (
        !dataChanged &&
        Math.hypot(here.x - lastDrawnX, here.z - lastDrawnZ) < 0.25 &&
        Math.abs(here.yaw - lastDrawnYaw) < 0.006 &&
        waypoint === lastDrawnWaypoint &&
        route.length === lastDrawnRouteLen
      ) {
        return;
      }
      lastDrawnX = here.x;
      lastDrawnZ = here.z;
      lastDrawnYaw = here.yaw;
      lastDrawnWaypoint = waypoint;
      lastDrawnRouteLen = route.length;
      if (dataChanged) {
        cell = key;
        lastRoads = streamedCity?.roads;
        lastBuildings = streamedCity?.buildings;
        lastFallbackCount = radarFallbackTiles.size;
        const pad = RANGE_M * 1.6;
        const minX = gx * 64 - pad, maxX = (gx + 1) * 64 + pad;
        const minZ = gz * 64 - pad, maxZ = (gz + 1) * 64 + pad;
        const overlaps = (b: Bounds) =>
          b.maxX >= minX && b.minX <= maxX && b.maxZ >= minZ && b.minZ <= maxZ;
        const roadSet = new Set<SliceRoad>();
        const buildingSet = new Set<SliceBuilding>();
        const collectFromGrid = (grid: RadarSpatialGrid) => {
          const bx0 = Math.floor(minX / RADAR_BUCKET_M), bx1 = Math.floor(maxX / RADAR_BUCKET_M);
          const bz0 = Math.floor(minZ / RADAR_BUCKET_M), bz1 = Math.floor(maxZ / RADAR_BUCKET_M);
          for (let bx = bx0; bx <= bx1; bx++) {
            for (let bz = bz0; bz <= bz1; bz++) {
              const bk = `${bx},${bz}`;
              for (const r of grid.roads.get(bk) ?? []) {
                const b = roadBounds.get(r);
                if (b && overlaps(b)) roadSet.add(r);
              }
              for (const bld of grid.buildings.get(bk) ?? []) {
                const b = buildingBounds.get(bld);
                if (b && overlaps(b)) buildingSet.add(bld);
              }
            }
          }
        };
        if (streamedCity) collectFromGrid(getCitySpatialGrid(streamedCity));
        // Pull nearby explorationAtlas 2km map tiles as fallback so minimap ALWAYS has roads & buildings
        // in all 11 GBA cities even immediately after teleporting before full-detail tiles finish!
        const tx0 = Math.floor((here.x - pad) / 2000), tx1 = Math.floor((here.x + pad) / 2000);
        const tz0 = Math.floor((here.z - pad) / 2000), tz1 = Math.floor((here.z + pad) / 2000);
        for (let tx = tx0; tx <= tx1; tx++) {
          for (let tz = tz0; tz <= tz1; tz++) {
            const tk = `${tx},${tz}`;
            const cached = radarFallbackTiles.get(tk);
            if (cached) {
              if (roadSet.size === 0 || buildingSet.size === 0) collectFromGrid(getCitySpatialGrid(cached));
            } else if (cached === undefined && !radarLoadingTiles.has(tk)) {
              radarLoadingTiles.add(tk);
              void loadMapTile(tk).then((tile) => {
                radarLoadingTiles.delete(tk);
                radarFallbackTiles.set(tk, tile);
              }).catch(() => {
                radarLoadingTiles.delete(tk);
                radarFallbackTiles.set(tk, null);
              });
            }
          }
        }
        roads = [...roadSet];
        buildings = [...buildingSet];
        originX = gx * 64;
        originZ = gz * 64;
        footprints = new Path2D();
        streets.clear();
        const append = (path: Path2D, points: readonly [number, number][]) => {
          for (let i = 0; i < points.length; i++) {
            const [x, z] = points[i]!;
            if (i) path.lineTo(x - originX, z - originZ);
            else path.moveTo(x - originX, z - originZ);
          }
        };
        for (const building of buildings) {
          append(footprints, building.footprint);
          footprints.closePath();
        }
        for (const road of roads) {
          const wide = road.kind === "primary" || road.kind === "trunk" || road.kind === "motorway";
          const tier = FOOT_KIND.has(road.kind) ? 1.6 : wide ? 4.8 :
            road.kind === "residential" || road.kind === "service" ? 2.2 : 3.4;
          let path = streets.get(tier);
          if (!path) streets.set(tier, path = new Path2D());
          append(path, road.points);
        }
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
      g.fillStyle = "#1f2e38";
      g.fillRect(0, 0, SIZE, SIZE);

      g.lineCap = "round";
      g.save();
      g.translate(cx, cy);
      g.rotate(here.yaw);
      g.scale(scale, scale);
      g.translate(originX - here.x, originZ - here.z);
      g.fillStyle = "#485d68";
      g.fill(footprints);
      for (const tier of [1.6, 2.2, 3.4, 4.8]) {
        const path = streets.get(tier);
        if (!path) continue;
        g.strokeStyle = tier === 1.6 ? "rgba(168, 192, 208, 0.45)" : "rgba(225, 236, 242, 0.94)";
        g.lineWidth = tier / scale;
        g.stroke(path);
      }
      g.restore();
      if (!roads.length) {
        g.strokeStyle = "rgba(225, 236, 242, 0.92)";
        g.lineWidth = 3;
        g.beginPath();
        for (const [x1, z1, x2, z2] of cityRoads()) {
          if (!near(x1, z1, 40) && !near(x2, z2, 40)) continue;
          const a = project(x1, z1);
          const b = project(x2, z2);
          g.moveTo(a.x, a.y);
          g.lineTo(b.x, b.y);
        }
        g.stroke();
      }

      g.strokeStyle = "#3d9be9";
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

      // Draw crisp pins + smart non-overlapping labels on minimap for scenic spots & named outside buildings
      const miniPlaced: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
      const tryDrawMiniLabel = (text: string, px: number, py: number, color: string) => {
        if (px < 26 || px > SIZE - 26 || py < 24 || py > SIZE - 20) return;
        const short = text.length > 7 ? `${text.slice(0, 6)}…` : text;
        g.font = "700 13px 'PingFang SC', system-ui, sans-serif";
        g.textAlign = "center";
        g.textBaseline = "bottom";
        const tw = g.measureText(short).width;
        const box = { x0: px - tw * 0.5 - 3, y0: py - 18, x1: px + tw * 0.5 + 3, y1: py - 3 };
        for (const b of miniPlaced) {
          if (box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0) return;
        }
        miniPlaced.push(box);
        g.strokeStyle = "rgba(10, 18, 26, 0.92)";
        g.lineWidth = 3.2;
        g.strokeText(short, px, py - 6);
        g.fillStyle = color;
        g.fillText(short, px, py - 6);
      };

      const nearPlaces = [...MARKS, ...GBA_LANDMARK_SITES]
        .filter((place) => near(place.x, place.z))
        .sort((a, b) => Math.hypot(a.x - here.x, a.z - here.z) - Math.hypot(b.x - here.x, b.z - here.z));
      for (const place of nearPlaces) {
        const p = project(place.x, place.z);
        g.fillStyle = "#f0c14a";
        g.beginPath();
        g.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
        g.fill();
        const shortName = place.name.startsWith("世界之窗") && place.name.length > 4 ? place.name.slice(4) : place.name;
        tryDrawMiniLabel(shortName, p.x, p.y, "#fde68a");
      }

      // Named outside buildings on minimap
      for (const building of buildings) {
        const raw = (building.name ?? "").trim();
        if (!raw || raw.length < 2 || /^[0-9A-Za-z#-]{1,2}$/.test(raw)) continue;
        const b = buildingBounds.get(building);
        if (!b) continue;
        const bx = (b.minX + b.maxX) * 0.5;
        const bz = (b.minZ + b.maxZ) * 0.5;
        if (!near(bx, bz, -8)) continue;
        const p = project(bx, bz);
        tryDrawMiniLabel(raw, p.x, p.y + 4, "#bae6fd");
      }

      if (route.length > 1) {
        g.beginPath();
        route.forEach(([x, z], i) => {
          const p = project(x, z);
          if (i) g.lineTo(p.x, p.y);
          else g.moveTo(p.x, p.y);
        });
        g.lineJoin = "round";
        g.lineWidth = 8.5;
        g.strokeStyle = "rgba(8, 47, 73, 0.85)";
        g.stroke();
        g.lineWidth = 5;
        g.strokeStyle = "#38bdf8";
        g.stroke();
      } else if (waypoint) {
        // Fallback bearing line while road route is still computing or target is off-road
        const wp = project(waypoint.x, waypoint.z);
        g.save();
        g.setLineDash([6, 6]);
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(wp.x, wp.y);
        g.lineWidth = 3.2;
        g.strokeStyle = "rgba(56, 189, 248, 0.78)";
        g.stroke();
        g.restore();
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
      g.strokeStyle = "rgba(255,255,255,0.45)";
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
    <button
      type="button"
      className="world2-radar"
      aria-label={expanded ? "小地图：返回街景" : "小地图：打开地图"}
      aria-expanded={expanded}
      onClick={onToggle}
    >
      <canvas ref={canvasRef} width={SIZE} height={SIZE} aria-hidden="true" />
      <span>{expanded ? "返回街景" : "打开地图"}</span>
    </button>
  );
}

function chooseNiceScaleMeters(targetMeters: number): { meters: number; label: string } {
  const steps = [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
  let chosen = steps[0]!;
  for (const s of steps) {
    if (s <= targetMeters) chosen = s;
  }
  return {
    meters: chosen,
    label: chosen >= 1000 ? `${chosen / 1000} km` : `${chosen} m`,
  };
}

export function StreetDetailMap({
  region,
  player,
  waypoint,
  route,
  onMark,
  onTeleport,
}: {
  region: WorldRegionId;
  player: { x: number; z: number };
  waypoint: { x: number; z: number } | null;
  route: MapPoint[];
  onMark: (position: { x: number; z: number; name: string }) => void;
  onTeleport?: (position: { x: number; z: number; name: string }) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [center, setCenter] = useState(() => ({ x: player.x, z: player.z }));
  const [scale, setScale] = useState(0.55);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [allRegions, setAllRegions] = useState<Record<WorldRegionId, AtlasRegion>>();
  const [district, setDistrict] = useState<AtlasRegion>();
  const [overview, setOverview] = useState<Awaited<ReturnType<typeof loadOverviewRoads>>>([]);
  const [tiles, setTiles] = useState<SliceCity[]>([]);
  const [error, setError] = useState(false);
  const [hoveredLandmark, setHoveredLandmark] = useState<GbaLandmarkSite | null>(null);
  const [landmarksOpen, setLandmarksOpen] = useState(false);
  const drag = useRef<{ x: number; y: number; startX: number; startY: number; moved: boolean } | null>(null);

  const cityCells = useMemo(() => new Set(district?.cells), [district]);
  const regionLandmarks = useMemo(
    () => GBA_LANDMARK_SITES.filter((site) => site.region === region),
    [region],
  );

  const overviewLines = useMemo(() => {
    const motorway: { line: MapPoint[]; extent: Bounds }[] = [];
    const arterial: typeof motorway = [];
    const local: typeof motorway = [];
    for (const [kind, ...line] of overview) {
      if (kind === "motorway" || kind === "trunk") motorway.push({ line, extent: bounds(line) });
      else if (kind === "primary" || kind === "secondary") arterial.push({ line, extent: bounds(line) });
      else local.push({ line, extent: bounds(line) });
    }
    return [
      { runs: local, width: 1.0, color: "#5c7682" },
      { runs: arterial, width: 1.65, color: "#90b0bd" },
      { runs: motorway, width: 2.35, color: "#e0b354" },
    ];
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
    Promise.all([loadAtlasRegions(), loadOverviewRoads(region)])
      .then(([data, roads]) => {
        if (!active) return;
        setAllRegions(data);
        const reg = data[region];
        setDistrict(reg);
        setOverview(roads);
        // If player is currently outside the district outline or at a far zoom, keep player centered at a readable neighborhood scale
        setCenter({ x: player.x, z: player.z });
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [region]);

  const spanX = size.width / (2 * scale),
    spanZ = size.height / (2 * scale);
  // Lower threshold from 0.16 to 0.045 and allow up to 36 cells so detailed streets and buildings appear even at medium district zoom!
  const keySignature =
    district && size.width > 0 && scale >= 0.045
      ? mapCellKeys([center.x - spanX, center.z - spanZ, center.x + spanX, center.z + spanZ], cityCells, 36)?.join("|") ?? ""
      : "";

  useEffect(() => {
    if (!keySignature) {
      setTiles([]);
      return;
    }
    let active = true;
    const wait = window.setTimeout(() => {
      void Promise.allSettled(keySignature.split("|").map(loadMapTile)).then((results) => {
        if (active) setTiles(results.flatMap((item) => (item.status === "fulfilled" ? [item.value] : [])));
      });
    }, 90);
    return () => {
      active = false;
      window.clearTimeout(wait);
    };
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
        ring.forEach(([x, z], i) => (i ? g.lineTo(xAt(x), yAt(z)) : g.moveTo(xAt(x), yAt(z))));
      };
      const path = (ring: MapPoint[]) => {
        g.beginPath();
        appendLine(ring);
      };

      // 1. Deep Ocean / Pearl River Estuary Backdrop + Tactical Grid
      g.fillStyle = "#111d27";
      g.fillRect(0, 0, width, height);

      const gridStepM = scale > 0.4 ? 250 : scale > 0.08 ? 1000 : scale > 0.015 ? 5000 : 20000;
      const firstGridX = Math.floor((center.x - width / (2 * scale)) / gridStepM) * gridStepM;
      const lastGridX = center.x + width / (2 * scale);
      const firstGridZ = Math.floor((center.z - height / (2 * scale)) / gridStepM) * gridStepM;
      const lastGridZ = center.z + height / (2 * scale);

      g.strokeStyle = "rgba(120, 168, 196, 0.08)";
      g.lineWidth = 1;
      g.beginPath();
      for (let gx = firstGridX; gx <= lastGridX; gx += gridStepM) {
        const px = xAt(gx);
        g.moveTo(px, 0);
        g.lineTo(px, height);
      }
      for (let gz = firstGridZ; gz <= lastGridZ; gz += gridStepM) {
        const pz = yAt(gz);
        g.moveTo(0, pz);
        g.lineTo(width, pz);
      }
      g.stroke();

      // 2. Neighboring GBA city landmasses (so the active city is surrounded by real bay geography, never floating in a void)
      if (allRegions) {
        for (const [regId, regData] of Object.entries(allRegions) as [WorldRegionId, AtlasRegion][]) {
          if (regId === region) continue;
          g.fillStyle = "#192832";
          g.strokeStyle = "rgba(110, 145, 160, 0.25)";
          g.lineWidth = 1;
          for (const ring of regData.outline) {
            path(ring);
            g.closePath();
            g.fill();
            g.stroke();
          }
          const [w0, n0, e0, s0] = regData.bounds;
          const cx = xAt((w0 + e0) / 2);
          const cz = yAt((n0 + s0) / 2);
          if (cx >= -60 && cx <= width + 60 && cz >= -30 && cz <= height + 30) {
            g.fillStyle = "rgba(162, 196, 210, 0.38)";
            g.font = "700 13px system-ui, sans-serif";
            g.textAlign = "center";
            g.fillText(REGION_NAMES[regId], cx, cz);
          }
        }
      }

      // 3. Active city landmass outline with illuminated border
      g.fillStyle = "#23363d";
      g.strokeStyle = "rgba(114, 214, 202, 0.55)";
      g.lineWidth = 1.8;
      for (const ring of district?.outline ?? []) {
        path(ring);
        g.closePath();
        g.fill();
        g.stroke();
      }

      // 4. Citywide arterial & overview road network
      for (const { runs, width: lw, color } of overviewLines) {
        g.strokeStyle = color;
        g.lineWidth = lw;
        g.beginPath();
        for (const { line, extent } of runs) if (viewport(extent)) appendLine(line);
        g.stroke();
      }

      // 5. Streamed high-detail green areas, water bodies, buildings & local roads
      const detail = tiles.length ? tiles : streamedCity ? [streamedCity] : [];
      for (const area of detail.flatMap((tile) => tile.greenAreas ?? [])) {
        if (!viewport(bounds(area.footprint))) continue;
        const isWater = /water|river|aquaculture|reservoir|basin/i.test(area.kind);
        const isBeach = /beach|sand/i.test(area.kind);
        g.fillStyle = isWater ? "#194866" : isBeach ? "#a39168" : "#2b4b41";
        path(area.footprint);
        g.fill();
      }

      const visibleNamedBuildings: Array<{ name: string; x: number; z: number; priority: number }> = [];
      const seenBuildingNames = new Set<string>();
      if (scale >= 0.08) {
        for (const building of detail.flatMap((tile) => tile.buildings)) {
          const b = buildingBounds.get(building) ?? bounds(building.footprint);
          buildingBounds.set(building, b);
          if (!viewport(b)) continue;
          g.fillStyle =
            building.kind === "commercial"
              ? "#5e5044"
              : building.kind === "office"
                ? "#465c6b"
                : "#3e4e57";
          path(building.footprint);
          g.fill();
          if (scale >= 0.16 && building.name) {
            const label = building.name.trim();
            if (label && !seenBuildingNames.has(label)) {
              seenBuildingNames.add(label);
              const bw = b.maxX - b.minX;
              const bd = b.maxZ - b.minZ;
              visibleNamedBuildings.push({
                name: label,
                x: (b.minX + b.maxX) * 0.5,
                z: (b.minZ + b.maxZ) * 0.5,
                priority: (building.height ?? 15) * 2 + bw * bd * 0.02,
              });
            }
          }
        }
      }

      g.lineCap = "round";
      g.lineJoin = "round";
      const roads: SliceRoad[] = [];
      const drawnRoads = new Set<string>();
      for (const road of detail.flatMap((tile) => tile.roads)) {
        if ((scale < 0.32 && FOOT_KIND.has(road.kind)) || (road.layer ?? 0) < 0) continue;
        if (drawnRoads.has(road.id)) continue;
        const b = roadBounds.get(road) ?? bounds(road.points);
        roadBounds.set(road, b);
        if (!viewport(b)) continue;
        drawnRoads.add(road.id);
        roads.push(road);
        const motorway = /motorway|trunk/.test(road.kind);
        const arterial = /primary|secondary/.test(road.kind);
        g.strokeStyle = motorway ? "#ebba59" : arterial ? "#d8e4e8" : "#7e959e";
        g.lineWidth = Math.max(1.1, (road.widthM ?? (motorway ? 12 : arterial ? 9 : 4.5)) * scale * 0.58);
        path(road.points);
        g.stroke();
      }

      // 6. Road name labels
      const drawn = new Set<string>();
      g.font = "700 12px system-ui, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      for (const road of roads) {
        if (!road.name || drawn.has(road.name) || (scale < 0.25 && !/primary|secondary|trunk|motorway/.test(road.kind)))
          continue;
        const a = road.points[0],
          b = road.points.at(-1);
        if (!a || !b || Math.hypot(a[0] - b[0], a[1] - b[1]) * scale < 42) continue;
        const x = xAt((a[0] + b[0]) / 2),
          y = yAt((a[1] + b[1]) / 2);
        if (x < 44 || x > width - 44 || y < 16 || y > height - 16) continue;
        drawn.add(road.name);
        g.strokeStyle = "#111d27";
        g.lineWidth = 3.5;
        g.strokeText(road.name, x, y);
        g.fillStyle = "#f0f6f8";
        g.fillText(road.name, x, y);
      }

      // 6b. Named Building Labels (smart screen-space collision avoidance so every building name renders cleanly!)
      if (visibleNamedBuildings.length > 0) {
        visibleNamedBuildings.sort((a, b) => b.priority - a.priority);
        const placedBoxes: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
        g.font = scale >= 0.45 ? "700 11px system-ui, sans-serif" : "600 10px system-ui, sans-serif";
        g.textAlign = "center";
        g.textBaseline = "middle";
        const padX = scale >= 0.65 ? 3 : 6;
        const padY = scale >= 0.65 ? 2 : 4;
        for (const item of visibleNamedBuildings) {
          const sx = xAt(item.x);
          const sy = yAt(item.z);
          if (sx < 36 || sx > width - 36 || sy < 18 || sy > height - 18) continue;
          const label = item.name.length > 14 ? `${item.name.slice(0, 13)}…` : item.name;
          const tw = g.measureText(label).width;
          const box = { x0: sx - tw * 0.5 - padX, y0: sy - 7 - padY, x1: sx + tw * 0.5 + padX, y1: sy + 7 + padY };
          let overlaps = false;
          for (const p of placedBoxes) {
            if (box.x0 < p.x1 && box.x1 > p.x0 && box.y0 < p.y1 && box.y1 > p.y0) {
              overlaps = true;
              break;
            }
          }
          if (overlaps) continue;
          placedBoxes.push(box);
          g.strokeStyle = "rgba(10, 18, 26, 0.92)";
          g.lineWidth = 3;
          g.strokeText(label, sx, sy);
          g.fillStyle = "#dbeafe";
          g.fillText(label, sx, sy);
        }
      }

      // 7. GBA Cultural & Skyline Landmarks (smart zoom-aware anti-overlap so every scenic spot is readable!)
      const placedLandmarkBoxes: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
      const sortedLandmarks = [...GBA_LANDMARK_SITES].sort((a, b) => {
        const aWow = a.id.startsWith("gba-pack-sz-wow-") ? 1 : 0;
        const bWow = b.id.startsWith("gba-pack-sz-wow-") ? 1 : 0;
        if (aWow !== bWow) return aWow - bWow;
        return (b.height ?? 0) - (a.height ?? 0);
      });
      for (const site of sortedLandmarks) {
        const lx = xAt(site.x);
        const lz = yAt(site.z);
        if (lx < -40 || lx > width + 40 || lz < -40 || lz > height + 40) continue;
        const isCurrentRegion = site.region === region;
        const isWow = site.id.startsWith("gba-pack-sz-wow-");
        g.fillStyle = isCurrentRegion ? "#f6c945" : "rgba(246, 201, 69, 0.45)";
        g.strokeStyle = "#111d27";
        g.lineWidth = 2;
        g.beginPath();
        g.arc(lx, lz, isWow ? (scale >= 0.45 ? 4.5 : 3.0) : (isCurrentRegion ? 5.5 : 3.8), 0, Math.PI * 2);
        g.fill();
        g.stroke();

        if (isCurrentRegion || scale >= 0.012) {
          const shortName = isWow && site.name.startsWith("世界之窗") && site.name.length > 4
            ? site.name.slice(4)
            : site.name;
          const label = `★ ${shortName}`;
          g.font = isWow
            ? (scale >= 0.55 ? "700 11px system-ui, sans-serif" : "600 10px system-ui, sans-serif")
            : (isCurrentRegion ? "800 12px system-ui, sans-serif" : "600 11px system-ui, sans-serif");
          g.textAlign = "center";
          const tw = g.measureText(label).width;
          const box = { x0: lx - tw * 0.5 - 3, y0: lz - 22, x1: lx + tw * 0.5 + 3, y1: lz - 6 };
          let overlaps = false;
          for (const p of placedLandmarkBoxes) {
            if (box.x0 < p.x1 && box.x1 > p.x0 && box.y0 < p.y1 && box.y1 > p.y0) {
              overlaps = true;
              break;
            }
          }
          if (!overlaps) {
            placedLandmarkBoxes.push(box);
            g.strokeStyle = "#0e1720";
            g.lineWidth = 3.2;
            g.strokeText(label, lx, lz - 10);
            g.fillStyle = isCurrentRegion ? "#ffe484" : "rgba(255, 228, 132, 0.72)";
            g.fillText(label, lx, lz - 10);
          }
        }
      }

      // 8. Active navigation route
      if (route.length > 1) {
        path(route);
        g.strokeStyle = "rgba(14, 23, 32, 0.85)";
        g.lineWidth = 7;
        g.stroke();
        path(route);
        g.strokeStyle = "#48cae4";
        g.lineWidth = 4;
        g.stroke();
      }

      // 9. Waypoint & Player location markers with pulsing radar halo
      if (waypoint) {
        const wx = xAt(waypoint.x),
          wz = yAt(waypoint.z);
        g.beginPath();
        g.arc(wx, wz, 13, 0, Math.PI * 2);
        g.fillStyle = "rgba(255, 149, 91, 0.24)";
        g.fill();
        g.beginPath();
        g.arc(wx, wz, 6.5, 0, Math.PI * 2);
        g.fillStyle = "#ff955b";
        g.fill();
        g.strokeStyle = "#111d27";
        g.lineWidth = 2.2;
        g.stroke();
      }

      const px = xAt(player.x),
        pz = yAt(player.z);
      g.beginPath();
      g.arc(px, pz, 14, 0, Math.PI * 2);
      g.fillStyle = "rgba(102, 219, 247, 0.24)";
      g.fill();
      g.beginPath();
      g.arc(px, pz, 6, 0, Math.PI * 2);
      g.fillStyle = "#66dbf7";
      g.fill();
      g.strokeStyle = "#111d27";
      g.lineWidth = 2.2;
      g.stroke();
      g.font = "800 11px system-ui, sans-serif";
      g.fillStyle = "#9ef0ff";
      g.strokeStyle = "#111d27";
      g.lineWidth = 3;
      g.strokeText("你在这里", px, pz + 16);
      g.fillText("你在这里", px, pz + 16);
    };
    const observer = new ResizeObserver(paint);
    observer.observe(node);
    paint();
    return () => observer.disconnect();
  }, [allRegions, center, district, keySignature, overviewLines, player.x, player.z, region, route, scale, tiles, waypoint]);

  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const centerRef = useRef(center);
  centerRef.current = center;

  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const onNativeWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = node.getBoundingClientRect();
      const curScale = scaleRef.current;
      const curCenter = centerRef.current;
      const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1;
      const sensitivity = event.ctrlKey ? 0.012 : 0.0024;
      const factor = Math.exp(-event.deltaY * units * sensitivity);
      const nextScale = Math.min(3.5, Math.max(0.002, curScale * factor));
      if (Math.abs(nextScale - curScale) < 1e-6) return;
      // Zoom smoothly around cursor position (like Google Maps / Amap)
      const ox = event.clientX - rect.left - rect.width / 2;
      const oy = event.clientY - rect.top - rect.height / 2;
      const worldX = curCenter.x + ox / curScale;
      const worldZ = curCenter.z + oy / curScale;
      setScale(nextScale);
      setCenter({ x: worldX - ox / nextScale, z: worldZ - oy / nextScale });
    };
    node.addEventListener("wheel", onNativeWheel, { passive: false });
    return () => node.removeEventListener("wheel", onNativeWheel);
  }, []);

  const zoom = (factor: number) => setScale((value) => Math.min(3.5, Math.max(0.002, value * factor)));
  const fitCity = () => {
    if (!district) return;
    const [west, north, east, south] = district.bounds;
    setCenter({ x: (west + east) / 2, z: (north + south) / 2 });
    setScale(Math.min(size.width / (east - west), size.height / (south - north)) * 0.86);
  };

  const scaleBar = chooseNiceScaleMeters(110 / Math.max(0.002, scale));
  const scaleBarPx = Math.round(scaleBar.meters * scale);

  return (
    <div className="world2-detail-map" style={{ position: "relative", width: "100%", height: "100%" }}>
      <canvas
        ref={canvas}
        aria-label={`${REGION_NAMES[region]}街道地图`}
        style={{ touchAction: "none" }}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = {
            x: event.clientX,
            y: event.clientY,
            startX: event.clientX,
            startY: event.clientY,
            moved: false,
          };
        }}
        onPointerMove={(event) => {
          const pointer = drag.current;
          if (!pointer || (!pointer.moved && Math.hypot(event.clientX - pointer.startX, event.clientY - pointer.startY) < 5))
            return;
          const dx = event.clientX - pointer.x,
            dy = event.clientY - pointer.y;
          setCenter((value) => ({ x: value.x - dx / scale, z: value.z - dy / scale }));
          pointer.x = event.clientX;
          pointer.y = event.clientY;
          pointer.moved = true;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onPointerUp={(event) => {
          const pointer = drag.current;
          drag.current = null;
          if (!pointer || pointer.moved) return;
          const rect = event.currentTarget.getBoundingClientRect();
          const worldX = center.x + (event.clientX - rect.left - rect.width / 2) / scale;
          const worldZ = center.z + (event.clientY - rect.top - rect.height / 2) / scale;
          // Check if user clicked on a GBA landmark pin
          const hitLandmark = GBA_LANDMARK_SITES.find(
            (s) => Math.hypot((s.x - worldX) * scale, (s.z - worldZ) * scale) < 18,
          );
          if (hitLandmark) {
            setHoveredLandmark(hitLandmark);
            onMark({ name: hitLandmark.name, x: hitLandmark.x, z: hitLandmark.z });
          } else {
            onMark({ name: "地图标记", x: worldX, z: worldZ });
          }
        }}
      />

      {/* Right-side Quick Landmark & District Chips (collapsible) */}
      <aside
        aria-label="本城热门文旅地标直达"
        style={{
          position: "absolute",
          top: 12,
          right: 12,
          zIndex: 12,
          display: "flex",
          flexDirection: "column",
          gap: 6,
          maxWidth: landmarksOpen ? 236 : "auto",
          maxHeight: landmarksOpen ? "min(70vh, 520px)" : "auto",
          padding: landmarksOpen ? "8px 10px" : "6px 10px",
          borderRadius: 14,
          background: "rgba(13, 23, 33, 0.88)",
          border: "1px solid rgba(255,255,255,0.16)",
          color: "#ecf3f8",
        }}
      >
        <button
          type="button"
          aria-expanded={landmarksOpen}
          onClick={() => setLandmarksOpen((v) => !v)}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            border: 0,
            background: "transparent",
            color: "#f6c945",
            fontSize: 12,
            fontWeight: 800,
            cursor: "pointer",
            padding: 0,
            whiteSpace: "nowrap",
          }}
        >
          <span>★ {REGION_NAMES[region]}代表地标 ({regionLandmarks.length})</span>
          <span style={{ color: "#cbd5e1", fontSize: 11 }}>{landmarksOpen ? "收起 ▴" : "展开 ▾"}</span>
        </button>
        {landmarksOpen && (
          <div style={{ display: "flex", flexDirection: "column", gap: 5, overflowY: "auto", paddingRight: 2 }}>
            {regionLandmarks.map((site) => (
              <div
                key={site.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 6,
                  padding: "4px 6px",
                  borderRadius: 8,
                  background: hoveredLandmark?.id === site.id ? "rgba(246, 201, 69, 0.22)" : "rgba(255,255,255,0.06)",
                  fontSize: 12,
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setHoveredLandmark(site);
                    setCenter({ x: site.x, z: site.z });
                    setScale(0.58);
                    onMark({ name: site.name, x: site.x, z: site.z });
                  }}
                  style={{
                    border: 0,
                    background: "transparent",
                    color: "#f2f7fb",
                    fontWeight: 700,
                    textAlign: "left",
                    cursor: "pointer",
                    padding: 0,
                    flex: 1,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  📍 {site.name}
                </button>
                {onTeleport && (
                  <button
                    type="button"
                    title={`瞬移前往 ${site.name}`}
                    onClick={() => onTeleport({ name: site.name, x: site.x, z: site.z + site.span * 0.6 + 6 })}
                    style={{
                      border: "1px solid rgba(246,201,69,0.5)",
                      background: "rgba(246,201,69,0.18)",
                      color: "#ffe184",
                      borderRadius: 6,
                      padding: "2px 6px",
                      fontSize: 11,
                      fontWeight: 800,
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                  >
                    直达
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </aside>

      {/* Dynamic Scale Bar & Zoom Controls */}
      <div className="world2-detail-map-tools">
        <div
          aria-label={`比例尺 ${scaleBar.label}`}
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            padding: "4px 8px",
            borderRadius: 8,
            background: "rgba(13, 23, 33, 0.85)",
            color: "#d4e4ef",
            fontSize: 11,
            fontWeight: 700,
          }}
        >
          <span>{scaleBar.label}</span>
          <span
            style={{
              width: Math.max(32, Math.min(140, scaleBarPx)),
              height: 4,
              borderLeft: "2px solid #66dbf7",
              borderRight: "2px solid #66dbf7",
              borderBottom: "2px solid #66dbf7",
              marginTop: 2,
            }}
          />
        </div>
        <button type="button" aria-label="放大街道地图" onClick={() => zoom(1.45)}>
          ＋
        </button>
        <button type="button" aria-label="缩小街道地图" onClick={() => zoom(1 / 1.45)}>
          －
        </button>
        {waypoint && (
          <button
            type="button"
            onClick={() => {
              setCenter({ ...waypoint });
              setScale(0.66);
            }}
          >
            看目的地
          </button>
        )}
        {waypoint && onTeleport && (
          <button
            type="button"
            onClick={() => onTeleport({ name: "标记点", x: waypoint.x, z: waypoint.z })}
            style={{ background: "#d9a441", color: "#141e2b", fontWeight: 800 }}
          >
            ⚡ 传送到标记
          </button>
        )}
        {district && (
          <button type="button" onClick={fitCity}>
            查看全城
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setCenter({ ...player });
            setScale(0.66);
          }}
        >
          回到位置
        </button>
      </div>
      <div className="world2-detail-map-key">
        {error ? "全城底图暂不可用" : "↑ 北 · 单击地图设导航标记 · 右侧地标可一键直达"} · © OpenStreetMap
        {region === "hk" && (
          <>
            {" "}
            ·{" "}
            <a
              style={{ pointerEvents: "auto", textDecoration: "underline" }}
              href="https://portal.csdi.gov.hk/csdi-webpage/dataset/landsd_rcd_1637211194312_35158"
              target="_blank"
              rel="noreferrer"
            >
              楼名 © 香港特区政府地政总署 · CSDI
            </a>
          </>
        )}
      </div>
    </div>
  );
}
