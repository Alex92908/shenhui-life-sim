import { entranceLocal, flightStyle, streetFlight, type StreetFlight } from "./stationStairs";
import type { PhysicsWorld } from "../physics";
import * as THREE from "three";
import { loadRailAsset, instantiateRailAsset } from "./railAssets";
import { getRailLineStyle } from "../data/gbaTransitLivery";
import type { SliceCity, SliceUndergroundFeature } from "../cityData";
import type { CityMapLabel } from "../citySceneSnapshot";
import { elevatedStationBuilding, EMPTY_METRO_ACCESS, metroStationLabel, stationAccess, stationName, type MetroAccessData, type StationAccess } from "../data/metroAccess";
import { footprintBBox } from "./buildings";
import { createCurbPlacement } from "./curbPlacement";
import { isElevatedRoad, roadWidth } from "./roads";
import { ringContains, ringDistance } from "./shoreGeometry";

type Entrance = StationAccess & { name: string; flight?: StreetFlight };
const MAPPED_SEARCH_RADIUS = 24;
const MAPPED_OBSTRUCTED_FALLBACK_RADIUS = 56;
const SIMULATED_SEARCH_RADIUS = 144;
const entranceLabel = (entry: StationAccess & { flight?: StreetFlight }): Entrance => {
  const service = entry.line && !/^\d/.test(entry.line) ? ` · ${entry.line}` : "";
  const door = entry.ref ? ` · ${entry.ref}口` : entry.mapped ? "" : " · 模拟入口";
  return { ...entry, name: `${metroStationLabel(entry.station)}${service}${door}` };
};

export function locateMetroEntrance(city: SliceCity, curb: ReturnType<typeof createCurbPlacement>, entry: StationAccess,
  atSea: (x: number, z: number) => boolean = () => false) {
  const maxRadius = entry.mapped ? MAPPED_OBSTRUCTED_FALLBACK_RADIUS : SIMULATED_SEARCH_RADIUS;
  const margin = maxRadius + 14;
  const nearby = (footprint: [number, number][]) => {
    const b = footprintBBox(footprint);
    return b.minX <= entry.x + margin && b.maxX >= entry.x - margin && b.minZ <= entry.z + margin && b.maxZ >= entry.z - margin;
  };
  const solids = city.buildings.map((b) => b.footprint).filter(nearby);
  const water = (city.greenAreas ?? []).filter((a) => /water|wetland|aquaculture/.test(a.kind) && nearby(a.footprint));
  const barriers = (city.streetLines ?? []).flatMap((line) => line.runs ?? [line.points]).filter(nearby);
  // Keep 3.05m x 2.15m x 2.9m metro entrance pavilions strictly clear of overpass staircases,
  // elevated viaduct/footbridge decks, and footpath centerlines (zero stair-soffit clipping!).
  const overheadOrSteps: { points: [number, number][]; clearance: number }[] = [];
  const groundFootways: { points: [number, number][]; clearance: number }[] = [];
  const nearbyGroundRoads: { points: [number, number][] }[] = [];
  for (const road of city.roads ?? []) {
    if (!road.points || road.points.length < 2 || !nearby(road.points)) continue;
    const isOverhead = road.kind === "steps" || Boolean(road.bridge) || isElevatedRoad(road) || (road.layer ?? 0) !== 0;
    if (isOverhead) {
      const halfW = roadWidth(road.kind, road.widthM) * 0.5;
      overheadOrSteps.push({ points: road.points, clearance: halfW + 3.05 });
    } else if (/^(footway|pedestrian|path|cycleway)$/i.test(road.kind)) {
      groundFootways.push({ points: road.points, clearance: 1.85 });
    } else if (!/^(bridleway|construction)$/i.test(road.kind)) {
      nearbyGroundRoads.push({ points: road.points });
    }
  }
  const alignYawToCurb = (x: number, z: number, fallbackYaw: number): number => {
    let bestD2 = 34 * 34;
    let bestYaw = fallbackYaw;
    for (const r of nearbyGroundRoads) {
      for (let i = 0; i + 1 < r.points.length; i++) {
        const ax = r.points[i]![0], az = r.points[i]![1];
        const bx = r.points[i + 1]![0], bz = r.points[i + 1]![1];
        const vx = bx - ax, vz = bz - az;
        const len2 = vx * vx + vz * vz;
        if (len2 < 0.25) continue;
        const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / len2));
        const px = ax + vx * t, pz = az + vz * t;
        const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
        if (d2 < bestD2) {
          bestD2 = d2;
          // Entrance front faces +Z in local coordinates; orient parallel to the sidewalk curb
          bestYaw = Math.atan2(vx, vz);
        }
      }
    }
    return bestYaw;
  };
  const style = flightStyle(entry);
  const radii = [0, 2, 4, 6, 8, 12, 16, 20, MAPPED_SEARCH_RADIUS];
  if (entry.mapped) radii.push(30, 38, 46, MAPPED_OBSTRUCTED_FALLBACK_RADIUS);
  else radii.push(32, 42, 56, 72, 90, 116, SIMULATED_SEARCH_RADIUS);
  for (const radius of radii) {
    const samples = radius ? Math.max(12, Math.ceil(radius * 0.75)) : 1;
    for (let i = 0; i < samples; i++) {
      const angle = i * 2 * Math.PI / samples;
      const x = entry.x + Math.cos(angle) * radius, z = entry.z + Math.sin(angle) * radius;
      if (!curb.roadClear(x, z, 2.35) || (!entry.mapped && !curb.walkAccess(x, z)) || atSea(x, z) ||
        overheadOrSteps.some((seg) => ringDistance(seg.points, x, z, false) < seg.clearance) ||
        (radius > 0 && groundFootways.some((seg) => ringDistance(seg.points, x, z, false) < seg.clearance)) ||
        solids.some((ring) => ringContains(ring, x, z) || ringDistance(ring, x, z) < 2.85) ||
        water.some((area) => ringDistance(area.footprint, x, z) < 2.4 ||
          (ringContains(area.footprint, x, z) && !area.holes?.some((ring) => ringContains(ring, x, z) && ringDistance(ring, x, z) > 2.4))) ||
        barriers.some((line) => ringDistance(line, x, z, false) < 2.15)) continue;
      const yaw = radius > 0 ? alignYawToCurb(x, z, entry.yaw) : entry.yaw;
      // Keep the mapped threshold. Only use a full flight if the entire
      // stairwell fits on land without covering traffic or an adjacent facade.
      if (style) {
        const yaw0 = style === "plaza" ? -0.595 : yaw;
        const half = style === "plaza" ? 5.3 : 3.3;
        for (const heading of [yaw0, yaw0 + Math.PI, yaw0 - Math.PI/2, yaw0 + Math.PI/2]) {
          const sin = Math.sin(heading), cos = Math.cos(heading);
          const fits = [0, 2.5, 5, 7.5, 9.5].every(depth => {
            const cx = x - depth*sin, cz = z - depth*cos;
            if (!curb.roadClear(cx,cz,half) ||
              solids.some(r => ringContains(r,cx,cz) || ringDistance(r,cx,cz)<half) ||
              barriers.some(r => ringDistance(r,cx,cz,false)<half) ||
              overheadOrSteps.some(r => ringDistance(r.points,cx,cz,false)<r.clearance+half-3)) return false;
            return [-half,0,half].every(offset => !atSea(cx+cos*offset,cz-sin*offset) &&
              !water.some(a=>ringContains(a.footprint,cx+cos*offset,cz-sin*offset)));
          });
          if (fits) return { ...entry, x, z, yaw: heading, flight: style };
        }
      }
      return { ...entry, x, z, yaw, flight: undefined };
    }
  }
  return null;
}

export function createMetroEntrances(
  scene: THREE.Scene, stations: ReadonlyMap<string, CityMapLabel>, accessData: MetroAccessData | null,
  groundHeight: (x: number, z: number) => number,
  atSea?: (x: number, z: number) => boolean, physics?: PhysicsWorld,
) {
  const root = new THREE.Group();
  root.name = "world2-metro-entrances";
  scene.add(root);
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const canopy = new THREE.MeshStandardMaterial({ color: 0xd6e0df, roughness: 0.48, metalness: 0.23 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x157557, roughness: 0.52 });
  const glass = new THREE.MeshStandardMaterial({ color: 0xadcfda, opacity: 0.46, transparent: true, depthWrite: false });
  const base = new THREE.MeshStandardMaterial({ color: 0x5f6873, roughness: 0.84 });
  const signs = new Map<string, THREE.MeshBasicMaterial>();
  const entranceAssets = new Map<THREE.Group, ReturnType<typeof instantiateRailAsset>>();
  const guards = new Map<THREE.Group, ReturnType<PhysicsWorld["world"]["createCollider"]>[]>();
  function removeGuards(group: THREE.Group) {
    for (const collider of guards.get(group) ?? []) physics?.world.removeCollider(collider,true);
    guards.delete(group);
  }
  let destroyed = false;
  const entranceMeshes = new Map<string, THREE.Group>();
  const mapped = accessData ? [...stations].flatMap(([name, station]) => {
    const key = stationName(name, accessData);
    return accessData.stations[key] ? stationAccess(accessData, key, station).map(entranceLabel) : [];
  }) : [];
  let entries: Entrance[] = mapped;
  let visibleEntries: Entrance[] = [];
  let curb: ReturnType<typeof createCurbPlacement> | null = null;
  let activeCity: SliceCity | null = null;
  const positioned = new Map<string, Entrance | null>();
  const stationMeshes = new Map<string, THREE.Group>();
  const preparedCities = new WeakMap<SliceCity, { city: SliceCity; sites: StationSite[] }>();
  let stationSites: StationSite[] = [];
  let lastX = Infinity;
  let lastZ = Infinity;

  function stationFor(feature: SliceUndergroundFeature, x: number, z: number) {
    let nearest: string | null = null;
    let distance = 290;
    for (const [name, station] of stations) {
      if (feature.name?.includes(name)) return name;
      const d = Math.hypot(station.x - x, station.z - z);
      if (d < distance) { distance = d; nearest = name; }
    }
    return nearest;
  }
  function aSign(entry: Entrance) {
    const key = entry.id;
    const known = signs.get(key);
    if (known) return known;
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 96;
    const ctx = canvas.getContext("2d")!;
    const lineStyle = getRailLineStyle(accessData && entry.line ? (entry.line.includes("港鐵") ? "hk" : "sz") : "sz", entry.line ?? "");
    ctx.fillStyle = "#10252b";
    ctx.fillRect(0, 0, 512, 96);
    ctx.fillStyle = lineStyle.color;
    ctx.fillRect(0, 0, 12, 96);
    ctx.fillStyle = "#f5fff8";
    ctx.font = "750 40px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const symbol = entry.grade === "underground" ? "↓" : entry.grade === "elevated" ? "↑" : "→";
    ctx.fillText(`${symbol} ${entry.name}`, 262, 51, 460);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({ map, fog: false, toneMapped: false, side: THREE.DoubleSide });
    signs.set(key, material);
    return material;
  }
  function box(group: THREE.Group, material: THREE.Material, y: number, x: number, z: number, w: number, h: number, d: number) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    group.add(mesh);
  }
  function createEntrance(entry: Entrance): THREE.Group {
    const group = new THREE.Group();
    group.position.set(entry.x, groundHeight(entry.x, entry.z), entry.z);
    group.rotation.y = entry.yaw;
    group.name = entry.name;
    // The sign and canopy can sit directly between a street landing
    // and the third-person camera. They should not block pedestrians.
    if (physics) {
      const half = entry.flight === "plaza" ? 2.7 : entry.flight ? 2.35 : 1.6;
      const canopy = physics.world.createCollider(physics.rapier.ColliderDesc
        .cuboid(half, .38, entry.flight ? .5 : 1.1)
        .setTranslation(group.position.x, group.position.y + 2.81, group.position.z)
        .setRotation(group.quaternion).setSensor(true));
      physics.markCameraOccluder(canopy);
      guards.set(group, [canopy]);
    }
    if (entry.flight) {
      const plaza = entry.flight === "plaza";
      const label = new THREE.Mesh(new THREE.PlaneGeometry(plaza ? 5.12 : 4.38, plaza ? .61 : .49),aSign(entry));
      label.name = "metro-entrance-label";
      label.position.set(0,plaza ? 2.95 : 2.73,plaza ? .039 : .36);
      group.add(label);
      const color = getRailLineStyle(entry.line && /荃灣|港島|觀塘|東涌|東鐵/.test(entry.line) ? "hk" : "sz",entry.line ?? "").color;
      void streetFlight(entry.flight,group,color).then(asset=>{
        if (!asset) return;
        if (destroyed || !group.parent) { asset.dispose(); return; }
        entranceAssets.set(group,asset);
        if (!physics) return;
        const half = plaza ? 5 : 3;
        const guard = (x:number,z:number,w:number,d:number)=>{
          const p = new THREE.Vector3(x,.64,z).applyQuaternion(group.quaternion).add(group.position);
          const collider = physics.world.createCollider(physics.rapier.ColliderDesc.cuboid(w/2,.64,d/2)
            .setTranslation(p.x,p.y,p.z).setRotation(group.quaternion));
          physics.markBuildingCollider(collider);
          return collider;
        };
        // Walkers change scenes at the lip. Vehicles stay on the street.
        guards.get(group)?.push(
          guard(-half, -4.75, .2, 9.5), guard(half, -4.75, .2, 9.5),
          guard(0, -.85, half * 2, .18), guard(0, -9.5, half * 2, .2),
        );
      });
      return group;
    }
    for (const x of [-1.33, 1.33]) {
      for (const z of [-0.86, 0.86]) box(group, canopy, 1.42, x, z, 0.14, 2.84, 0.14);
      box(group, trim, 0.46, x, 0, 0.12, 0.92, 1.9);
      box(group, glass, 1.83, x, 0, 0.055, 1.78, 1.64);
    }
    box(group, base, 0.035, 0, 0, 2.62, 0.075, 1.8);
    if (entry.grade === "elevated") {
      for (let i = 0; i < 3; i++) box(group, base, 0.08 * (i + 1), 0, 0.73 - i * 0.38, 2.58, 0.16 * (i + 1), 0.38);
    }
    box(group, canopy, 2.9, 0, 0, 3.05, 0.17, 2.15);
    box(group, trim, 2.8, 0, 0.99, 3.05, 0.24, 0.12);
    const fallback = [...group.children];
    const label = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 0.42), aSign(entry));
    label.position.set(0, 2.80, 1.065);
    group.add(label);
    void loadRailAsset("entrance").then((template) => {
      if (!template || destroyed || !group.parent) return;
      const style = getRailLineStyle(entry.line && /荃灣|港島|觀塘|將軍澳|東涌|東鐵|屯馬/.test(entry.line) ? "hk" : "sz", entry.line ?? "");
      const asset = instantiateRailAsset(template, style.color);
      fallback.forEach((part) => { part.visible = false; });
      group.add(asset.object);
      entranceAssets.set(group, asset);
    });
    label.name = "metro-entrance-label";
    return group;
  }
  type StationSite = NonNullable<ReturnType<typeof elevatedStationBuilding>>;
  function createStation(site: StationSite) {
    const group = new THREE.Group();
    group.name = `高架车站·${site.name}`;
    group.position.set(site.x, site.height, site.z);
    group.rotation.y = site.yaw;
    const width = site.right - site.left, middle = (site.left + site.right) / 2;
    box(group, base, -0.57, middle, 0, width, 0.87, site.length);
    box(group, canopy, 4.55, middle, 0, width + 0.45, 0.22, site.length + 1);
    for (const side of [site.left, site.right]) {
      box(group, trim, 4.27, side, 0, 0.18, 0.34, site.length);
      box(group, glass, 2.01, side, 0, 0.13, 4.22, site.length);
      box(group, base, 0.51, side, 0, 0.22, 1.1, site.length);
      for (let z = -site.length / 2 + 4; z < site.length / 2; z += 12) {
        box(group, canopy, 2.18, side, z, 0.27, 4.36, 0.27);
        const x = site.x + side * Math.cos(site.yaw) + z * Math.sin(site.yaw);
        const groundZ = site.z - side * Math.sin(site.yaw) + z * Math.cos(site.yaw);
        if (curb?.roadClear(x, groundZ, 1.15)) box(group, base, -site.height / 2, side, z, 0.75, site.height, 0.75);
      }
    }
    return group;
  }
  function position(entry: Entrance) {
    if (positioned.has(entry.id)) return positioned.get(entry.id) ?? null;
    if (!activeCity) return null;
    if (!curb) {
      curb = createCurbPlacement();
      for (const road of activeCity.roads) curb.addRoad(road);
    }
    const selected = locateMetroEntrance(activeCity, curb, entry, atSea);
    const safe = selected && { ...entry, ...selected };
    positioned.set(entry.id, safe);
    return safe;
  }
  function nearest(entries: readonly Entrance[], x: number, z: number, limit: number) {
    let best: Entrance | null = null;
    for (const candidate of entries) {
      if (Math.hypot(candidate.x - x, candidate.z - z) > limit + (candidate.mapped ? MAPPED_OBSTRUCTED_FALLBACK_RADIUS : SIMULATED_SEARCH_RADIUS)) continue;
      const entry = position(candidate);
      if (!entry) continue;
      const distance = Math.hypot(entry.x - x, entry.z - z);
      if (distance > limit) continue;
      best = entry;
      limit = distance;
    }
    return best;
  }
  let approach: {id:string;front:number} | null = null;
  return {
    parkingExclusion(x: number, z: number) {
      // Initial parking may run before the streamed entrance has a mesh.
      const nearby = entries.filter(e => e.mapped && Math.hypot(x-e.x, z-e.z) < 48);
      return (px: number, pz: number, radius: number) => {
        for (const e of nearby) {
          const entry = positioned.get(e.id);
          if (entry?.flight) {
            const { across, front } = entranceLocal(entry, px, pz);
            const width = entry.flight === "plaza" ? 5.3 : 3.3;
            if (Math.abs(across) < width + radius && front > -9.6 - radius && front < 4 + radius) return true;
          } else if (Math.hypot(px - (entry ?? e).x, pz - (entry ?? e).z) < radius + (entry ? 2.5 : 11)) return true;
        }
        return false;
      };
    },
    crossing({ x, y, z }: { x: number; y: number; z: number }) {
      for (const entry of visibleEntries) {
        if (!entry.flight || Math.abs(x-entry.x)>7 || Math.abs(z-entry.z)>7) continue;
        const mesh = entranceMeshes.get(entry.id);
        if (!mesh || !entranceAssets.has(mesh) || Math.abs(y - .9 - mesh.position.y) > .45) continue;
        const {across,front}=entranceLocal(entry,x,z);
        if (Math.abs(across)>(entry.flight==="plaza"?4.6:2.6) || front>2 || front< -1) continue;
        const crossed=approach?.id===entry.id && approach.front>0 && front<=0;
        approach={id:entry.id,front};
        if (crossed) approach=null;
        return crossed;
      }
      approach=null;
      return false;
    },
    prepareCity(city: SliceCity) {
      const cached = preparedCities.get(city);
      if (cached) return cached;
      const sites: StationSite[] = [];
      const buildings = city.buildings.filter((building) => {
        const site = elevatedStationBuilding(accessData ?? EMPTY_METRO_ACCESS, building);
        if (!site) return true;
        sites.push(site);
        return false;
      });
      const result = { city: sites.length ? { ...city, buildings } : city, sites };
      preparedCities.set(city, result);
      return result;
    },
    setCity(city: SliceCity, sites: StationSite[] = []) {
      activeCity = city;
      stationSites = sites;
      curb = null;
      positioned.clear();
      entries = accessData ? mapped : (city.underground ?? []).flatMap((feature) => {
        if (feature.kind !== "subway_entrance" || !feature.position) return [];
        const [x, z] = feature.position;
        const station = stationFor(feature, x, z);
        if (!station) return [];
        const ref = (feature.name?.trim() ?? "").match(/^([A-Z]\d?)(?:出口|口)?$/i)?.[1] ?? "";
        return [entranceLabel({ id: feature.id, x, z, ref, station, grade: "underground", height: -13.8, yaw: 0, mapped: true })];
      });
      lastX = lastZ = Infinity;
    },
    update(x: number, z: number, visible: boolean, preload = false) {
      root.visible = visible;
      if ((!visible && !preload) || Math.hypot(x - lastX, z - lastZ) < 20) return;
      lastX = x; lastZ = z;
      const nearby = entries.filter((s) => Math.hypot(s.x - x, s.z - z) < 179)
        .flatMap((s) => position(s) ?? [])
        .sort((a, b) => Number(b.mapped) - Number(a.mapped) || Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
      visibleEntries = [];
      for (const entry of nearby) {
        if (visibleEntries.length >= 16) break;
        if (!visibleEntries.some((shown) => Math.hypot(shown.x - entry.x, shown.z - entry.z) < 3.15)) visibleEntries.push(entry);
      }
      const wanted = new Set(visibleEntries.map((s) => s.id));
      for (const [id, group] of entranceMeshes) {
        const next = visibleEntries.find(e=>e.id===id);
        if (wanted.has(id) && next && next.flight===group.userData.flight && next.yaw===group.rotation.y &&
          next.x===group.position.x && next.z===group.position.z) continue;
        removeGuards(group);
        entranceAssets.get(group)?.dispose();
        entranceAssets.delete(group);
        const label = group.getObjectByName("metro-entrance-label") as THREE.Mesh | undefined;
        label?.geometry.dispose();
        group.removeFromParent();
        entranceMeshes.delete(id);
      }
      for (const entry of visibleEntries) {
        const existing = entranceMeshes.get(entry.id);
        if (existing) {
          existing.position.set(entry.x, groundHeight(entry.x, entry.z), entry.z);
          continue;
        }
        const group = createEntrance(entry);
        group.userData.flight=entry.flight;
        entranceMeshes.set(entry.id, group);
        root.add(group);
      }
      const usedSigns = new Set(visibleEntries.map((entry) => entry.id));
      for (const [key, material] of signs) {
        if (usedSigns.has(key)) continue;
        material.map?.dispose();
        material.dispose();
        signs.delete(key);
      }
      const wantedStations = new Set(stationSites.filter((s) => Math.hypot(s.x - x, s.z - z) < 295).map((s) => s.id));
      for (const [id, group] of stationMeshes) {
        if (wantedStations.has(id)) continue;
        group.removeFromParent();
        stationMeshes.delete(id);
      }
      for (const site of stationSites) {
        if (!wantedStations.has(site.id) || stationMeshes.has(site.id)) continue;
        const group = createStation(site);
        stationMeshes.set(site.id, group);
        root.add(group);
      }
    },
    // Route planning uses a single destination tile. The final street
    // uses filtered geometry and the primary line's entrance orientation.
    streetExit(station: string, id: string, x: number, z: number) {
      const choices = entries.filter(e => e.station === station);
      const same = choices.find(e => e.id === id);
      return (same && position(same)) ?? nearest(choices, x, z, 180);
    },
    clearLanding(x: number, z: number) {
      return curb?.roadClear(x, z, .55) ?? true;
    },
    nearest(x: number, z: number) {
      return nearest(visibleEntries, x, z, 6);
    },
    forStation(station: string, x: number, z: number, line?: string, destinationCity?: SliceCity) {
      station = stationName(station, accessData);
      const fallback = stations.get(station);
      if (!fallback || (accessData && !accessData.stations[station])) return null;
      const choices = accessData
        ? stationAccess(accessData, station, fallback, line).map(entranceLabel)
        : entries.filter((entry) => entry.station === station);
      let near: Entrance | null;
      if (destinationCity) {
        const placement = createCurbPlacement();
        for (const road of destinationCity.roads) placement.addRoad(road);
        near = choices.map((entry) => locateMetroEntrance(destinationCity, placement, entry, atSea))
          .filter((entry) => entry !== null)
          .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))
          .map(entranceLabel)[0] ?? null;
      } else near = nearest(choices, x, z, Infinity);
      return near;
    },
    dispose() {
      destroyed = true;
      for (const group of guards.keys()) removeGuards(group);
      entranceAssets.forEach((asset) => asset.dispose());
      entranceAssets.clear();
      for (const group of entranceMeshes.values()) (group.getObjectByName("metro-entrance-label") as THREE.Mesh | undefined)?.geometry.dispose();
      root.removeFromParent();
      geometry.dispose();
      canopy.dispose();
      trim.dispose();
      glass.dispose();
      base.dispose();
      for (const sign of signs.values()) {
        sign.map?.dispose();
        sign.dispose();
      }
    },
  };
}
