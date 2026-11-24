// Bay Area Life 2.0 — Stage 1 city slice + Stage 2 life-loop prototype.
//
// Opens ONLY via the #world2 hash (main.tsx). The legacy start screen
// is untouched. Full-window canvas + HUD (objective, timer, money,
// till, NPC talk panel, shop panel, controls help, F3 perf HUD from
// render/hud.ts).
//
// Real wiring (Stage 1, no stubs left in the boot path):
//   city    — ../cityData loadSliceCity() (expanded Nanshan bbox,
//             OSM base 2026-11-14T00:43:41Z; 174 buildings, 314 surface roads,
//             3911 walkable polygons, 14 mapped underground features; the
//             only commercial building is 尚美科技大厦, so
//             the office role is the commercial tower 尚美科技大厦).
//   physics — ../physics createPhysicsWorld + ground + footprint-mesh
//             building colliders + capsule + arcade vehicle.
//   nav     — ../nav buildNavMesh(city.walkable, city.buildings) +
//             createCrowd (Recast + Detour).
//   render  — ../render/scene.ts (createWorld2Scene: renderer, camera,
//             lights, fog, ground, sky) + ../render/buildings
//             (buildBuildings + doorPositionFor), ../render/roads
//             (buildRoads), ../render/streaming (createChunkStreamer),
//             ../render/hud (createPerfHud). Map mode uses one merged
//             buildBuildings(city) group instead of the per-chunk
//             streamer (streaming.ts header note).
//
// Known seams (documented, not hidden):
// - Rapier PlayerBody has no teleport/setTranslation in the Stage-1
//   contract, so interior entry/exit and vehicle exit move the player
//   by RESPAWNING the capsule (respawnPlayer below: dispose the
//   controller, create a fresh capsule at the target, re-create the
//   controller around the same actor). If physics.ts later gains a
//   teleport, replace respawnPlayer — one call site.
// - Building colliders use closed trimeshes from mapped footprints. Door
//   interaction points still use separate clearance because OSM entrances
//   are often missing or mapped away from the facade.

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, MutableRefObject, ReactNode } from "react";
import * as THREE from "three";
import { api, type ApiResponse } from "../api";
import { findStationRoute, getLocations, metroLinesForCity, realKmOf, resolveLoc, stationLocId } from "../data";
import { MetroMapModal } from "../MetroMap";
import { MusicMenu } from "../MusicMenu";
import { LivehouseModal } from "../Livehouse";
import { PlacesMapModal } from "../PlacesMap";
import { loadMeta, saveMeta, bump, rollWeek, touchStreak, streakReward, dateKey, checkAchievements, ACHIEVEMENTS, WEEKLY_GOALS } from "../meta";
import { deviceId } from "../analytics";
import { defaultLifestyleState, sanitizeLifestyleState, JOB_LADDER, COURSES, COUNSELOR_ROUTES, INTERVIEW_QUESTIONS } from "../round2/lifestyles";
import type { LifestyleState } from "../round2/lifestyles";
import { AccountModal, accountToken } from "../Account";
import { localLegacyBalance, localPlayerIdentity } from "../playerIdentity";
import { buildingAreaM2, buildingDisplayName, createEmptySliceCity, latLonToEnu, loadWorldCity, loadShenzhenCityDetail, loadRegionWorldIndex, loadRegionWorldCell, loadFullCityTileIndex, loadFullCityTile, loadShenzhenNavMeshBytes, toSharedWorldCity, WORLD_CITY_NAMES, type WorldCityId, type WorldRegionId, type FullCityTileIndex } from "./cityData";
import type { SliceBuilding, SliceCity, SliceRoad, SliceStreetLine } from "./cityData";
import {
  addBuildingColliders,
  createGroundTileGrid,
  addStreetLineColliders,
  addTerrainCollider,
  isPlayerExitClear,
  isVehicleParkingClear,
  createPhysicsWorld,
  createPlayerCapsule,
  createVehicle,
  PLAYER_HEIGHT,
} from "./physics";
import type { PhysicsWorld, PlayerBody, VehicleSpec } from "./physics";
import { buildNavMesh, createCrowd, loadNavMesh } from "./nav";
import type { NavMesh } from "./nav";
import {
  buildBuildings,
  createBuildingMaterials,
  disposeBuildingMaterials,
  doorPositionFor,
  loadStorefrontPilot,
} from "./render/buildings";
import { buildRoads, clipPolylineToRect, findIntersections, isElevatedRoad, roadWidth } from "./render/roads";
import { createStreetscape, createStreamedStreetBarriers } from "./render/streetscape";
import { createStreamedGroundCover } from "./render/streamedGroundCover";
import type { StreamedGroundCover } from "./render/streamedGroundCover";
import {
  chunkKeyOf,
  chunkRectOf,
  createChunkStreamer,
  roadKeysForCity,
  cityRoadsForChunk,
} from "./render/streaming";
import type { ChunkStreamer } from "./render/streaming";
import { FullCityTileStreamer } from "./fullCityTiles";
import { cityMapLabels, createCitySceneSnapshot, nearbyStreetName, type CityMapLabel } from "./citySceneSnapshot";
import { createPerfHud } from "./render/hud";
import type { PerfHud } from "./render/hud";
import { createWorld2Scene } from "./render/scene";
import type { World2Scene } from "./render/scene";
import { ringContains, ringDistance } from "./render/shoreGeometry";
import { createUndergroundLayer } from "./render/underground";
import {
  CHARACTER_VARIANT,
  loadCharacterRig,
  createCharacterController,
} from "./gameplay/character";
import type { CharacterActor, CharacterController, Vec3Like } from "./gameplay/character";
import { createRemoteRideVisual, createVehicleController } from "./gameplay/vehicle";
import type { VehicleController } from "./gameplay/vehicle";
import { createTraffic } from "./gameplay/traffic";
import { createAerialTraffic } from "./gameplay/aerial";
import { createPassengerTrip, preparePassengerModel, taxiPath, TRIP_LABELS, type TripKind, type TripStop } from "./gameplay/passengerTrips";
import { BAOAN_SIGHTSEEING_FLIGHT, BAOAN_TERMINAL, regionalSightseeingFlight, type AirportSite } from "./data/baoanAirport";
import { createBaoanAirport } from "./render/baoanAirport";
import { AIRPORT_SERVICES, SIGHTSEEING_GATE, type AirportBoardingStatus, type AirportService } from "./gameplay/terminalServices";
import { createWorldProps } from "./gameplay/worldProps";
import { configureGLTFRenderer } from "./gameplay/modelLoader";
import { createPets } from "./gameplay/pets";
import type { Pets } from "./gameplay/pets";
import { createStreetBirds } from "./gameplay/birds";
import { createWaterfowl } from "./gameplay/waterfowl";
import { createParkInsects } from "./gameplay/insects";
import { createZoo } from "./gameplay/zooAnimals";
import { buildSliceCast, createNpcGroup } from "./gameplay/npcs";
import type { NpcActorState, NpcGroup } from "./gameplay/npcs";
import { RoadNavGraph } from "./gameplay/roadNav";
import { createDeliveryTask, createSliceLedger } from "./gameplay/task";
import type { DeliveryTask, SliceLedger } from "./gameplay/task";
import { createShop } from "./gameplay/shop";
import type { Shop } from "./gameplay/shop";
import { hasWorld2Save, loadWorld2Save, saveWorld2Save } from "./gameplay/save";
import type { DailyMissionId, DailyMissionSave } from "./gameplay/save";
import { createOfficeJob, OFFICE_SHIFT_HOURS, OFFICE_SHIFT_PAY } from "./gameplay/job";
import type { OfficeJob } from "./gameplay/job";
import { createNeeds } from "./gameplay/needs";
import type { Needs } from "./gameplay/needs";
import { createInteriors } from "./gameplay/interiors";
import { createMappedStreetSigns } from "./render/mappedSigns";
import { createStreetAmenities, type BusStop } from "./render/streetAmenities";
import { createBusBoarding } from "./gameplay/busBoarding";
import { makeCoastalFerry } from "./gameplay/ferryVisual";
import { createElevatedRoads } from "./render/elevatedRoads";
import type { EnterableDef, Interiors } from "./gameplay/interiors";
import { createHome, FURNITURE, HOME_RENT } from "./gameplay/home";
import type { HomeState } from "./gameplay/home";
import { payForStall } from "./gameplay/stalls";
import { correctMappedCity, nearestRealPlace, resolveRealPlaces, visitPlace, visitReward } from "./gameplay/realPlaces";
import type { RealPlace } from "./gameplay/realPlaces";
import { METRO_STOPS, type MetroHop, type WidePlace } from "./data/shenzhenWide";
import { GIG_PAY, MEAL_COST, METRO_HOP_FARE, playGig, playMeal, playShift, playVisit } from "./gameplay/cityPlay";
import { metroForPlace, nearestCityVisit, resolveCityVisits } from "./gameplay/shenzhenWide";
import { StreetDetailMap, StreetRadar, setStreetRadarCity } from "./render/streetRadar";
import { BayOverview } from "./render/BayOverview";
import { REGION_NAMES as GBA_REGION_NAMES, loadAtlasRegions, loadCityNames, loadMapTile, mapCellKeys, rankAtlasSearch, type MapPoint } from "./data/explorationAtlas";
import { ROUTE_ACCESS_METERS, routeProgress, type RouteMode } from "./gameplay/explorationRoute";
import { atlasKmToWorld, livePose, setLivePose, worldToAtlas } from "./gameplay/miniFrame";
import { createPlaceSigns } from "./render/placeSigns";
import { createMetroEntrances } from "./render/metroEntrances";
import { isCoastalWater, loadBayCoast, loadShenzhenCoast, nearestCoastalLand } from "./render/mappedCoast";
import { ferryPathFrom, loadRegionalHubs, nearestFerryDock, SHENZHEN_FERRY, type FerryService } from "./data/regionalHubs";
import { applyCivicEntrances, loadCivicEntrances } from "./data/civicEntrances";
import { applyBuildingNames, loadBuildingNames } from "./data/buildingNames";
import { loadBusRoutes } from "./data/busRoutes";
import { loadRegionalRail, loadShenzhenMetroAccess, metroEntryAction, metroGrade, metroStationLabel, metroTrackPlan, railService, railServiceCopy, regionalRailDestinations, stationName, type MetroAccessData, type MetroGrade } from "./data/metroAccess";
import { METRO_LIFT_LABELS, METRO_STAFF, type MetroLiftFloor, type MetroStationZone } from "./gameplay/metroStationInterior";
import { outsideBuildingCandidates, shouldRecoverFromShell, vehicleCoversDoor } from "./gameplay/shellClearance";
import type { MetroBoardingStatus } from "./gameplay/metroBoarding";
import type { PlaceSigns } from "./render/placeSigns";
import { createNightMarket } from "./render/nightMarket";
import type { NightMarket } from "./render/nightMarket";
import { createDistantCity } from "./render/skyline";
import type { ChatAction } from "../npc";
import { MUSIC_PICKS, isBackgroundMuted, musicPick, playPlayerFootstep, setBackgroundMuted, setMusicPick, setSound, setWorld as setSoundWorld, sfx, soundOn, soundWanted, wakeSound } from "../sound";

// ---------------------------------------------------------------------------
// Real slice anchors — derived from slice-city.json, not invented.
// ---------------------------------------------------------------------------

const DYNAMIC_BUILDING_COLLISION_RADIUS_M = 180;
// Refresh before leaving the current coverage radius, leaving overlap while
// walking or driving across full-city tile boundaries.
const DYNAMIC_BUILDING_COLLISION_REFRESH_M = 100;

interface XYBounds { minX: number; maxX: number; minZ: number; maxZ: number }
const footprintBoundsCache = new WeakMap<object, XYBounds>();
const streetLineBoundsCache = new WeakMap<object, XYBounds>();

function boundsForPoints(points: readonly (readonly [number, number])[]): XYBounds {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const point of points) {
    const x = point[0], z = point[1];
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  return { minX, maxX, minZ, maxZ };
}

function boundsDistance(bounds: XYBounds, x: number, z: number): number {
  const dx = Math.max(bounds.minX - x, 0, x - bounds.maxX);
  const dz = Math.max(bounds.minZ - z, 0, z - bounds.maxZ);
  return Number.isFinite(dx + dz) ? Math.hypot(dx, dz) : Infinity;
}

function centroidOf(footprint: [number, number][]): { x: number; z: number } {
  let x = 0;
  let z = 0;
  for (const [px, pz] of footprint) {
    x += px;
    z += pz;
  }
  const n = Math.max(1, footprint.length);
  return { x: x / n, z: z / n };
}

/** Conservative footprint-to-player distance for streamed wall colliders. */
function footprintBoundsDistance(footprint: [number, number][], x: number, z: number): number {
  let bounds = footprintBoundsCache.get(footprint);
  if (!bounds) {
    bounds = boundsForPoints(footprint);
    footprintBoundsCache.set(footprint, bounds);
  }
  return boundsDistance(bounds, x, z);
}

function buildingAt(buildings: SliceBuilding[], { x, y, z }: Vec3Like, clearance = 0): SliceBuilding | undefined {
  return buildings.find(({ footprint, height }) =>
    y >= -0.1 && y < height && footprintBoundsDistance(footprint, x, z) <= clearance &&
    (ringContains(footprint, x, z) || (clearance > 0 && ringDistance(footprint, x, z) < clearance)));
}

function streetLineBoundsDistance(line: SliceStreetLine, x: number, z: number): number {
  let bounds = streetLineBoundsCache.get(line);
  if (!bounds) {
    bounds = boundsForPoints(line.points);
    streetLineBoundsCache.set(line, bounds);
  }
  return boundsDistance(bounds, x, z);
}

/** Entrance approach follows the physical facade, with capsule clearance. */
function doorTriggerFor(b: SliceBuilding): { door: Vec3Like; normal: { x: number; z: number } } {
  const d = doorPositionFor(b);
  return {
    door: { x: d.x + d.nx * 0.9, y: 0, z: d.z + d.nz * 0.9 },
    normal: { x: d.nx, z: d.nz },
  };
}

function commercialEntrances(city: SliceCity, focus: { x: number; z: number }): EnterableDef[] {
  return city.buildings.flatMap((building): EnterableDef[] => {
    const name = building.venue?.name ?? building.name;
    if (building.enterable || building.id === "b1415166820" || !name || building.footprint.length < 4 || building.height < 2.8) return [];
    const market = /超市|便利店|超級市場|supermarket|mercearia/i.test(name);
    const cafe = /咖啡|coffee|caf[eé]/i.test(name);
    const clinic = /医院|醫院|社区健康服务中心|医疗中心|門診|门诊|hospital/i.test(name);
    const classroom = /学[校院]|學[校院]|小學|小学|中學|中学|幼儿园|幼稚園|school|escola/i.test(name);
    const mall = /购物中心|購物中心|商場|商场|万象天地|商业广场|shopping mall|^[圓圆]方(?: elements)?$/i.test(name);
    const library = /图书馆|圖書館|城市书房|library|biblioteca/i.test(name);
    const office = building.kind === "office" || /写字楼|辦公樓|办公楼|办公大楼|office tower/i.test(name);
    const layout = building.venue?.layout ?? (market ? "market" : cafe ? "cafe" : clinic ? "clinic" : library ? "library"
      : classroom ? "classroom" : mall ? "mall" : office ? "officeLobby" : null);
    if (!layout) return [];
    const entrance = doorTriggerFor(building);
    if (Math.hypot(entrance.door.x - focus.x, entrance.door.z - focus.z) > 620) return [];
    const size = layout === "mall" ? { w: 21, d: 16, h: 5.3 } : layout === "clinic" || layout === "library" || layout === "officeLobby" ? { w: 16, d: 12, h: 3.8 }
      : layout === "market" ? { w: 14, d: 11, h: 3.65 } : { w: 12, d: 9, h: 3.4 };
    return [{ ...entrance, id: `commercial:${building.id}`, name, role: layout === "cafe" || layout === "market" ? "shop" : "lobby", layout, size }];
  });
}

type GbaRegionId = WorldRegionId;
const GBA_ORIGIN = { lat: 22.54875, lon: 113.9515 };
const gbaPosition = (lat: number, lon: number) => ({
  x: (lon - GBA_ORIGIN.lon) * 111320 * Math.cos(GBA_ORIGIN.lat * Math.PI / 180),
  z: (GBA_ORIGIN.lat - lat) * 111320,
});

const INTERCITY_DESTINATIONS = [
  { id: "sz", saveCity: "sz", name: "深圳 · 南山科技园", ...gbaPosition(22.54875, 113.9515), fare: 32, mode: "广深城际 / 地铁接驳" },
  { id: "hk", saveCity: "hk", name: "香港 · 西九龙站", ...gbaPosition(22.30621173, 114.16414102), fare: 48, mode: "广深港高铁" },
  { id: "hz", saveCity: "hz", name: "惠州 · 惠城", ...gbaPosition(23.0891, 114.4158), fare: 36, mode: "莞惠城际 / 城际巴士" },
  { id: "gz", saveCity: "sz", name: "广州 · 越秀", ...gbaPosition(23.1291, 113.2644), fare: 48, mode: "广深城际 / 地铁接驳" },
  { id: "dg", saveCity: "sz", name: "东莞 · 城区", ...gbaPosition(23.0207, 113.7518), fare: 32, mode: "广深城际 / 地铁接驳" },
  { id: "fs", saveCity: "sz", name: "佛山 · 禅城", ...gbaPosition(23.0216, 113.121), fare: 58, mode: "广佛地铁 / 城际接驳" },
  { id: "zh", saveCity: "sz", name: "珠海 · 香洲", ...gbaPosition(22.271, 113.5767), fare: 72, mode: "广珠城际 / 城际巴士" },
  { id: "zs", saveCity: "sz", name: "中山 · 石岐", ...gbaPosition(22.517, 113.3926), fare: 58, mode: "广珠城际 / 城际接驳" },
  { id: "jm", saveCity: "sz", name: "江门 · 蓬江", ...gbaPosition(22.5787, 113.0815), fare: 82, mode: "江门站 / 城际巴士" },
  { id: "zq", saveCity: "sz", name: "肇庆 · 端州", ...gbaPosition(23.047, 112.4651), fare: 98, mode: "肇庆东站 / 城际接驳" },
  { id: "mo", saveCity: "sz", name: "澳门 · 半岛", ...gbaPosition(22.193, 113.539), fare: 68, mode: "珠海口岸 / 跨境接驳" },
] as const;

const CITY_WORKPLACE_LABEL: Record<WorldCityId, string> = {
  sz: "南山科技园行政专员",
  hk: "旺角商务楼行政职员",
  hz: "惠城商务楼行政职员",
};
const CITY_OFFICE_LABEL: Record<WorldCityId, string> = {
  sz: "尚美科技大厦办公区",
  hk: "旺角商务楼办公区",
  hz: "惠城商务楼办公区",
};
const CITY_DELIVERY_LABELS: Record<WorldCityId, { pickup: string; dropoff: string }> = {
  sz: { pickup: "湾区小文的糖水铺", dropoff: "尚美科技大厦大堂" },
  hk: { pickup: "旺角华哥茶餐厅", dropoff: "旺角商务楼大堂" },
  hz: { pickup: "惠城郭叔小食铺", dropoff: "惠城商务楼大堂" },
};
const CITY_DISTRICT_COPY: Record<WorldCityId, string> = {
  sz: `这片是大冲和华润城：祠堂、华润城剧场、科苑公园、大沙河绿道、高新园站、篮球场和足球场。南沿是深南大道。出了这片，海岸线、地铁和 1.0 的景点还在原来的位置，地铁一站 ¥${METRO_HOP_FARE}。`,
  hk: "这片是旺角街区：密集的临街商铺、住宅楼和街巷围绕弥敦道展开。当前生活玩法在本城独立存档；跨城交通仍是站点切换原型。",
  hz: "这片是惠城街区：围绕西湖和惠州城区道路展开。当前生活玩法在本城独立存档；跨城交通仍是站点切换原型。",
};

const INTERIOR_SIZE: Record<string, { w: number; d: number; h: number }> = {
  office: { w: 14, d: 10, h: 3.6 },
  shop: { w: 12, d: 9, h: 3.4 },
  lobby: { w: 12, d: 9, h: 3.4 },
  home: { w: 16, d: 11, h: 3.1 },
};

/** The named road whose centreline passes nearest a point. */
function nearestRoadTo(roads: SliceRoad[], name: string, p: Vec3Like): SliceRoad | undefined {
  let best: SliceRoad | undefined;
  let bestD = Infinity;
  for (const r of roads) {
    if (r.name !== name) continue;
    for (const q of r.points) {
      const d = Math.hypot(q[0] - p.x, q[1] - p.z);
      if (d < bestD) {
        bestD = d;
        best = r;
      }
    }
  }
  return best;
}

/** Closest drivable road segment and a clear curb-side parking position. */
function vehicleSpawnNear(roads: SliceRoad[], origin: Vec3Like, vehicleWidth: number): { x: number; z: number; heading: number } | null {
  let best: { x: number; z: number; heading: number; distance: number } | null = null;
  for (const road of roads) {
    if (road.bridge || (road.layer ?? 0) !== 0 || /footway|pedestrian|path|steps|cycleway|bridleway/i.test(road.kind)) continue;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1]!;
      const b = road.points[i]!;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const length2 = dx * dx + dz * dz;
      if (length2 < 0.01) continue;
      const t = THREE.MathUtils.clamp(((origin.x - a[0]) * dx + (origin.z - a[1]) * dz) / length2, 0, 1);
      const centerX = a[0] + dx * t;
      const centerZ = a[1] + dz * t;
      const heading = Math.atan2(dz, dx) + (road.oneway === -1 ? Math.PI : 0);
      const offset = vehicleWidth / 2 + 0.9;
      const sideX = -Math.sin(heading) * offset;
      const sideZ = Math.cos(heading) * offset;
      const plus = { x: centerX + sideX, z: centerZ + sideZ };
      const minus = { x: centerX - sideX, z: centerZ - sideZ };
      const plusDistance = Math.hypot(plus.x - origin.x, plus.z - origin.z);
      const minusDistance = Math.hypot(minus.x - origin.x, minus.z - origin.z);
      const chosen = plusDistance <= minusDistance ? plus : minus;
      const distance = Math.min(plusDistance, minusDistance);
      if (!best || distance < best.distance) best = { ...chosen, heading, distance };
    }
  }
  return best && best.distance <= 3.8 ? { x: best.x, z: best.z, heading: best.heading } : null;
}

interface SliceAnchors {
  office: Vec3Like;
  shop: Vec3Like;
  lobby: Vec3Like;
  plaza: Vec3Like;
  residential: Vec3Like;
  home: Vec3Like;
  street: Vec3Like[];
  playerSpawn: Vec3Like;
  carSpawn: { x: number; z: number; heading: number };
}

// Shenzhen North west concourse entrance B, OSM node 8662543625.
const [shenzhenNorthX, shenzhenNorthZ] = latLonToEnu(22.6110746, 114.0227711, { lat: 22.54875, lon: 113.9515 });
const SHENZHEN_TRANSIT_HALLS: EnterableDef[] = [
  { id: "baoan-t3-hall", name: "宝安机场 T3 候机厅", role: "lobby", transit: "airport",
    door: { ...BAOAN_TERMINAL, y: 0 }, normal: { x: 0, z: 1 }, size: { w: 24, d: 21, h: 5.8 } },
  { id: "shenzhen-north-hall", name: "深圳北站候车厅", role: "lobby", transit: "rail",
    door: { x: shenzhenNorthX - 1.8, y: 0, z: shenzhenNorthZ }, normal: { x: -1, z: 0 }, size: { w: 22, d: 23, h: 5.2 } },
];
// Jordan Road frontage from OSM way 1415166820. Indoors uses the published
// GF–L3 directory and five zones, at game scale rather than the official drawing.
const HONG_KONG_ELEMENTS: EnterableDef = {
  id: "b1415166820", name: "圓方 Elements", role: "lobby", layout: "mall",
  door: { x: 21795.064, y: 0, z: 26967.485 }, normal: { x: 0.34325, z: -0.93925 },
  size: { w: 21, d: 16, h: 12.8 },
};

function airportEntry(site: AirportSite): EnterableDef {
  const [x, z, nx, nz] = site.door;
  return { id: "regional-airport-hall", name: site.name, role: "lobby", transit: "airport",
    door: { x, y: 0, z }, normal: { x: nx, z: nz }, size: { w: 24, d: 21, h: 5.8 } };
}

function deriveAnchors(city: SliceCity): { enterables: EnterableDef[]; anchors: SliceAnchors } {
  const enterableBuildings = city.buildings.filter((b) => b.enterable !== null);
  const byRole = (role: string): SliceBuilding => {
    const b = enterableBuildings.find((x) => x.enterable?.role === role);
    if (!b) throw new Error(`[world2] slice-city.json has no enterable building with role ${role}`);
    return b;
  };
  const officeB = byRole("office"); // 尚美科技大厦 (commercial tag, office role)
  const shopB = byRole("shop"); // 8号楼 (residential tower, podium retail)
  const lobbyB = byRole("lobby"); // kindergarten, unnamed in OSM
  const displayName = (b: SliceBuilding): string =>
    buildingDisplayName(b) ?? b.venue?.name ??
    (b.enterable?.role === "shop" ? "商铺" : b.enterable?.role === "office" ? "写字楼" : "大堂");
  const toEnterable = (b: SliceBuilding): EnterableDef => {
    const dt = doorTriggerFor(b);
    return {
      id: b.id,
      name: displayName(b),
      role: b.enterable!.role,
      layout: b.venue?.layout ?? (b.enterable?.role === "shop" ? "cafe" : b === lobbyB ? "classroom" : undefined),
      door: dt.door,
      normal: dt.normal,
      size: INTERIOR_SIZE[b.enterable!.role] ?? { w: 12, d: 9, h: 3.4 },
    };
  };
  const primaryBuildings = [officeB, shopB, lobbyB];
  const enterables = [
    ...primaryBuildings,
    ...enterableBuildings.filter((b) => !primaryBuildings.includes(b)),
  ].map(toEnterable);
  const homeB = pickHomeBuilding(city, new Set([officeB.id, shopB.id, lobbyB.id]), {
    x: (enterables[1]!.door.x + enterables[0]!.door.x) / 2,
    y: 0,
    z: (enterables[1]!.door.z + enterables[0]!.door.z) / 2,
  });
  if (homeB) {
    const dt = doorTriggerFor(homeB);
    enterables.push({
      id: homeB.id,
      name: buildingDisplayName(homeB) ?? "住宅",
      role: "home",
      door: dt.door,
      normal: dt.normal,
      size: INTERIOR_SIZE.home ?? { w: 16, d: 11, h: 3.2 },
    });
  }
  const officeDoor = enterables[0]!.door;
  const shopDoor = enterables[1]!.door;
  const lobbyDoor = enterables[2]!.door;

  // Plaza: midpoint between the shop door and the office door.
  const plaza: Vec3Like = {
    x: (shopDoor.x + officeDoor.x) / 2,
    y: 0,
    z: (shopDoor.z + officeDoor.z) / 2,
  };
  // Residential anchor: centroid of the residential building nearest the plaza.
  let residential = { x: 0, y: 0, z: 0 };
  let bestD = Infinity;
  for (const b of city.buildings) {
    if (b.kind !== "residential") continue;
    const c = centroidOf(b.footprint);
    const d = Math.hypot(c.x - plaza.x, c.z - plaza.z);
    if (d < bestD) {
      bestD = d;
      residential = { x: c.x, y: 0, z: c.z };
    }
  }
  // Street points + car spawn: the 大冲六路 way that passes NEAREST
  // the shop door (not the longest one — the longest 大冲六路 way runs
  // x 165–323, ~220 m east of the shop; the near one passes right by it).
  const dachong = nearestRoadTo(city.roads, "大冲六路", shopDoor);
  let street: Vec3Like[] = [];
  if (dachong && dachong.points.length >= 4) {
    const pts = dachong.points;
    const pick = (f: number): Vec3Like => {
      const p = pts[Math.min(pts.length - 1, Math.floor(f * (pts.length - 1)))]!;
      return { x: p[0], y: 0, z: p[1] };
    };
    street = [pick(0.05), pick(0.35), pick(0.65), pick(0.95)];
  } else {
    street = [
      { x: plaza.x - 40, y: 0, z: plaza.z },
      { x: plaza.x + 40, y: 0, z: plaza.z },
      { x: plaza.x, y: 0, z: plaza.z - 40 },
      { x: plaza.x, y: 0, z: plaza.z + 40 },
    ];
  }
  // Player spawn: between the shop and the office, closer to the office.
  const playerSpawn: Vec3Like = {
    x: shopDoor.x + (officeDoor.x - shopDoor.x) * 0.6,
    y: 0,
    z: shopDoor.z + (officeDoor.z - shopDoor.z) * 0.6,
  };
  // Car spawn: the 大冲六路 centreline point nearest the shop door,
  // heading along the road.
  let carSpawn = { x: shopDoor.x + 10, z: shopDoor.z, heading: 0 };
  if (dachong) {
    let best: [number, number] | null = null;
    let bestI = 0;
    let bd = Infinity;
    dachong.points.forEach((p, i) => {
      const d = Math.hypot(p[0] - shopDoor.x, p[1] - shopDoor.z);
      if (d < bd) {
        bd = d;
        best = p;
        bestI = i;
      }
    });
    if (best) {
      const next = dachong.points[Math.min(dachong.points.length - 1, bestI + 1)]!;
      const prev = dachong.points[Math.max(0, bestI - 1)]!;
      const dx = next[0] - prev[0];
      const dz = next[1] - prev[1];
      carSpawn = {
        x: best[0],
        z: best[1],
        heading: Math.atan2(dz, dx), // physics: forward = (cos h, sin h)
      };
    }
  }
  const homeDoor = enterables.find((entry) => entry.role === "home")?.door ?? residential;
  return {
    enterables,
    anchors: { office: officeDoor, shop: shopDoor, lobby: lobbyDoor, plaza, residential, home: homeDoor, street, playerSpawn, carSpawn },
  };
}

function assignRegionalEntrances(city: SliceCity, regionId: GbaRegionId, focus: { x: number; z: number }): SliceCity {
  const candidates = city.buildings.filter((building) => building.height >= 6 && building.footprint.length >= 4)
    .sort((a, b) => {
      const ac = centroidOf(a.footprint), bc = centroidOf(b.footprint);
      return Math.hypot(ac.x - focus.x, ac.z - focus.z) - Math.hypot(bc.x - focus.x, bc.z - focus.z);
    });
  const used = new Set<string>();
  const roles = ["office", "shop", "lobby"] as const;
  const chosen = roles.map((role) => {
    const preferred = role === "office"
      ? candidates.find((b) => !used.has(b.id) && (b.kind === "office" || b.kind === "commercial"))
      : role === "shop"
        ? candidates.find((b) => !used.has(b.id) && (b.kind === "commercial" || b.kind === "public"))
        : candidates.find((b) => !used.has(b.id) && b.kind === "public");
    const building = preferred ?? candidates.find((b) => !used.has(b.id));
    if (building) used.add(building.id);
    return { id: building?.id, role };
  }).filter((entry): entry is { id: string; role: (typeof roles)[number] } => Boolean(entry.id));
  const assignments = new Map(chosen.map((entry) => [entry.id, entry.role]));
  return {
    ...city,
    buildings: city.buildings.map((building) => {
      const role = assignments.get(building.id);
      return role ? { ...building, enterable: { role, note: `${GBA_REGION_NAMES[regionId]}动态场景入口` } } : building;
    }),
  };
}

function pickHomeBuilding(city: SliceCity, avoid: Set<string>, plaza: Vec3Like): SliceBuilding | null {
  const ranked: { building: SliceBuilding; distance: number }[] = [];
  for (const building of city.buildings) {
    if (avoid.has(building.id) || building.enterable) continue;
    const area = buildingAreaM2(building);
    if (area < 50 || area > 5000) continue;
    const center = centroidOf(building.footprint);
    const distance = Math.hypot(center.x - plaza.x, center.z - plaza.z);
    if (distance < 18 || distance > 240) continue;
    ranked.push({ building, distance });
  }
  ranked.sort((a, b) => {
    const aHome = a.building.kind === "residential" ? 0 : 1;
    const bHome = b.building.kind === "residential" ? 0 : 1;
    if (aHome !== bHome) return aHome - bHome;
    return a.distance - b.distance;
  });
  return ranked[0]?.building ?? null;
}

// ---------------------------------------------------------------------------
// Touch joystick — larger thumb target with a short dead zone and a clear
// outer sprint band, tuned for one-thumb mobile movement.
// ---------------------------------------------------------------------------

function World2Stick({ stick, continuous, onToggle }: {
  stick: MutableRefObject<{ x: number; y: number }>;
  continuous: boolean;
  onToggle: () => void;
}) {
  const [k, setK] = useState({ x: 0, y: 0 });
  const R = 24;
  const update = (e: React.PointerEvent<HTMLDivElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    const cx = b.left + b.width / 2;
    const cy = b.top + b.height / 2;
    let x = e.clientX - cx;
    let y = e.clientY - cy;
    const m = Math.hypot(x, y);
    if (m > R) {
      x = (x / m) * R;
      y = (y / m) * R;
    }
    const rawMagnitude = Math.min(1, Math.hypot(x, y) / R);
    const magnitude = rawMagnitude <= 0.08 ? 0 : (rawMagnitude - 0.08) / 0.92;
    const directionLength = Math.hypot(x, y);
    const outputScale = directionLength > 0 ? magnitude / directionLength : 0;
    setK({ x, y });
    stick.current.x = x * outputScale;
    stick.current.y = -y * outputScale;
  };
  const release = () => {
    setK({ x: 0, y: 0 });
    stick.current.x = 0;
    stick.current.y = 0;
  };
  return (
    <>
      <button type="button" aria-pressed={continuous} aria-label={continuous ? "停止连续前进" : "连续前进"}
        className={`absolute bottom-[252px] left-[98px] z-20 grid h-11 w-11 touch-manipulation place-items-center rounded-full border font-bold text-white shadow-md ${continuous ? "border-emerald-200 bg-emerald-700" : "border-white/55 bg-slate-900/75"}`}
        title={continuous ? "停止连续前进" : "连续前进"}
        onClick={(event) => { onToggle(); if (event.detail) event.currentTarget.blur(); }}>
        {continuous ? "⏸" : "↑↑"}
      </button>
    <div
      role="application"
      aria-label="方向摇杆：轻推慢走，推到外圈奔跑"
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        update(e);
      }}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        update(e);
      }}
      onPointerUp={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
        release();
      }}
      onPointerCancel={release}
      className="pointer-events-auto absolute bottom-[154px] left-[76px] z-20 h-[88px] w-[88px] touch-none select-none"
    >
      <div className="pointer-events-none absolute inset-0 rounded-full border border-white/55 bg-slate-950/35 shadow-[inset_0_0_0_15px_rgba(255,255,255,0.07),0_5px_22px_rgba(0,0,0,0.24)] backdrop-blur-[3px]" />
      <div className="pointer-events-none absolute inset-[12px] rounded-full border border-dashed border-white/15" />
      <div
        className="pointer-events-none absolute h-[38px] w-[38px] rounded-full border-2 border-white/90 bg-white/90 shadow-[0_4px_12px_rgba(0,0,0,0.35)]"
        style={{ left: `calc(50% + ${k.x}px)`, top: `calc(50% + ${k.y}px)`, transform: "translate(-50%, -50%)" }}
      />
    </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// HUD types + game ref (module scope so the loop and the E handler share it)
// ---------------------------------------------------------------------------

interface GameRef {
  scene?: World2Scene;
  ledger: SliceLedger;
  job: OfficeJob;
  needs: Needs;
  task: DeliveryTask;
  shop: Shop;
  home: HomeState;
  market: NightMarket | null;
  npcs: NpcGroup | null;
  pets: Pets | null;
  interiors: Interiors | null;
  vehicle: VehicleController | null;
  character: CharacterController | null;
  rigKind: string;
  startPassenger?(kind: TripKind, stops: TripStop[], fare: number, arrive?: () => void): Promise<boolean>;
  skipPassenger?(): void;
  nearbyBusStop?(): BusStop | null;
  busDestinations?(stop: BusStop): (BusStop & { route?: string })[];
  queueBus?(from: BusStop, to: BusStop): boolean;
  boardBus?(player: Vec3Like): boolean;
  busWaiting?(): boolean;
  enterMetroStation?(): boolean;
  regionalStationLines?(): string[];
  switchRegionalMetroLine?(line: string): boolean;
  metroEntranceFor?(station: string, x: number, z: number): CityMapLabel | null;
}

interface HudAction {
  id: "interact" | "visit-real" | "visit" | "gig" | "shift" | "meal" | "hop" | "detail";
  label: string;
  primary?: boolean;
  x?: number;
  z?: number;
  name?: string;
}

interface HudCard {
  emoji: string;
  title: string;
  sub: string;
  actions: HudAction[];
  real: RealPlace | null;
  city: WidePlace | null;
}

interface HudState {
  money: number;
  till: number;
  objective: string;
  timeLeftMs: number;
  taskState: string;
  prompt: string | null;
  card: HudCard | null;
  driving: boolean;
  speedKmh: number;
  inside: string | null;
  rigKind: string;
  meshKind: string;
  vehicleName: string;
  toast: string | null;
  insideRole: string | null;
  airportSpot: AirportService | null;
  airportBoarding: AirportBoardingStatus | null;
  metroHall: string | null;
  metroZone: MetroStationZone | null;
  metroGateOpen: boolean;
  metroBoarding: MetroBoardingStatus | null;
  metroLift: MetroLiftFloor | null;
  busWaiting: { destination: string; seconds: number; queued: number; open: boolean; canBoard: boolean } | null;
  jobWorking: boolean;
  jobProgressHours: number;
  jobShifts: number;
  hunger: number;
  energy: number;
  mood: number;
  nearbyPlayers: number;
  streetName: string | null;
  metroEntry: { name: string; station: string; grade: MetroGrade } | null;
}

interface RemoteAvatar {
  actor: CharacterActor;
  x: number;
  z: number;
  targetX: number;
  targetZ: number;
  yaw: number;
  walkingUntil: number;
  state: "idle" | "walk" | "sit";
  vehicleName: string | null;
  vehicleModel: THREE.Group | null;
  vehicleToken: number;
}

interface TalkLine {
  who: string;
  text: string;
}

interface TalkState {
  npc: NpcActorState;
  lines: TalkLine[];
}

const CHAT_ACTIONS: { id: ChatAction; label: string; playerLine: string }[] = [
  { id: "greet", label: "👋 打招呼", playerLine: "嗨，最近怎么样？" },
  { id: "weather", label: "🌤️ 聊天气", playerLine: "今天这天儿，你觉得怎么样？" },
  { id: "work", label: "💼 聊工作", playerLine: "最近活儿忙不忙？" },
  { id: "joke", label: "😂 讲笑话", playerLine: "为什么程序员分不清万圣节和圣诞节？因为 Oct 31 == Dec 25。" },
];

function nearPoint(p: Vec3Like, q: Vec3Like, r: number): boolean {
  return Math.hypot(p.x - q.x, p.z - q.z) <= r;
}

/** Use the browser's installed Mandarin voice when available; captions remain the reliable fallback. */
function speakNpcLine(npcs: NpcGroup, id: string, line: string): void {
  if (!line || !soundOn() || typeof window.speechSynthesis === "undefined") return;
  const utterance = new SpeechSynthesisUtterance(line);
  utterance.lang = "zh-CN";
  utterance.rate = 0.96;
  utterance.pitch = 1.02;
  const chineseVoice = window.speechSynthesis.getVoices().find((voice) => voice.lang.toLowerCase().startsWith("zh"));
  if (chineseVoice) utterance.voice = chineseVoice;
  window.speechSynthesis.cancel();
  const duration = Math.max(1.4, Math.min(10, line.length / 4.2));
  npcs.speak(id, duration);
  window.speechSynthesis.speak(utterance);
}

// ---------------------------------------------------------------------------
// World2App
// ---------------------------------------------------------------------------

export function World2App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stickRef = useRef({ x: 0, y: 0 });
  const gameRef = useRef<GameRef | null>(null);
  const talkOpenRef = useRef(false);
  const shopOpenRef = useRef(false);
  const homeOpenRef = useRef(false);
  const placeOpenRef = useRef(false);
  const hourRef = useRef(16.5);
  const travelRef = useRef<((x: number, z: number) => void) | null>(null);
  const interactRef = useRef<() => void>(() => {});
  const cleanupRef = useRef(() => {});
  const world2MoneySyncRef = useRef<((force?: boolean) => Promise<void>) | null>(null);
  const jobStartInFlightRef = useRef(false);
  const undergroundToggleRef = useRef(() => {});
  const mapToggleRef = useRef(() => {});
  const perfToggleRef = useRef(() => {});
  const returnToPlayerRef = useRef(() => {});
  const dayToggleRef = useRef(() => {});
  const weatherToggleRef = useRef(() => {});
  const timePresetRef = useRef((hour: number) => { void hour; });
  const realTimeRef = useRef(() => {});
  const timeLapseRef = useRef(() => {});
  const placeDensityRef = useRef((density: "few" | "normal" | "all") => { void density; });
  const atlasFpsRef = useRef<HTMLOutputElement>(null);
  const streetFpsRef = useRef<HTMLOutputElement>(null);
  const atlasRef = useRef<HTMLDialogElement>(null);
  const atlasVisible = useRef(false);
  const regionalCanvasHost = useRef<HTMLDivElement>(null);
  const [atlasOpen, setAtlasOpen] = useState(false);
  const [atlasView, setAtlasView] = useState<"streets" | "aerial" | "bay">("streets");
  const closeAtlas = () => {
    if (atlasVisible.current) returnToPlayerRef.current();
    atlasVisible.current = false;
    setAtlasOpen(false);
  };
  const openAtlas = (detail = true) => {
    setAtlasView(detail ? "streets" : "aerial");
    stickRef.current.x = 0;
    stickRef.current.y = 0;
    changeContinuousForward(false);
    atlasVisible.current = true;
    setAtlasOpen(true);
  };
  useEffect(() => {
    if (!atlasOpen) return;
    if (!atlasRef.current?.open) atlasRef.current?.showModal();
    const host = regionalCanvasHost.current;
    const canvas = gameRef.current?.scene?.renderer.domElement;
    const original = canvas?.parentElement;
    if (atlasView !== "aerial") {
      returnToPlayerRef.current();
    } else if (host && canvas && original) {
      if (!mapView) mapToggleRef.current();
      host.appendChild(canvas);
      return () => { if (canvas.parentElement === host) original.appendChild(canvas); };
    }
  }, [atlasOpen, atlasView]);
  const [mapView, setMapView] = useState(false);
  const mapZoomRef = useRef(1);
  const [nightView, setNightView] = useState(false);
  const [rainView, setRainView] = useState(false);
  const [undergroundVisible, setUndergroundVisible] = useState(false);
  const [timeLapseView, setTimeLapseView] = useState(false);
  const [cinematicView, setCinematicView] = useState(false);
  const [labelDensity, setLabelDensity] = useState<"few" | "normal" | "all">("all");
  const labelDensityRef = useRef(labelDensity);
  labelDensityRef.current = labelDensity;
  const [hud, setHud] = useState<HudState>({
    money: 500,
    till: 0,
    objective: "加载中…",
    timeLeftMs: 0,
    taskState: "idle",
    prompt: null,
    card: null,
    driving: false,
    speedKmh: 0,
    inside: null,
    rigKind: "…",
    meshKind: "…",
    vehicleName: "轿车",
    toast: null,
    insideRole: null,
    airportSpot: null,
    airportBoarding: null,
    metroHall: null,
    metroZone: null,
    metroGateOpen: false,
    metroBoarding: null,
    metroLift: null,
    busWaiting: null,
    jobWorking: false,
    jobProgressHours: 0,
    jobShifts: 0,
    hunger: 76,
    energy: 82,
    mood: 72,
    nearbyPlayers: 0,
    streetName: null,
    metroEntry: null,
  });
  const [talk, setTalk] = useState<TalkState | null>(null);
  const [shopOpen, setShopOpen] = useState(false);
  const [homeOpen, setHomeOpen] = useState(false);
  const [placeSpot, setPlaceSpot] = useState<RealPlace | null>(null);
  const [citySpot, setCitySpot] = useState<WidePlace | null>(null);
  const [vehicleMenuOpen, setVehicleMenuOpen] = useState(false);
  const [cityTransitOpen, setCityTransitOpen] = useState(false);
  const [cityTransitError, setCityTransitError] = useState<string | null>(null);
  const [navOpen, setNavOpen] = useState(false);
  const [navMode, setNavMode] = useState<"walk" | "run">("walk");
  const navSpeedRef = useRef(1);
  const [searchQuery, setSearchQuery] = useState("");
  type MapDestination = CityMapLabel;
  const [metroMapOpen, setMetroMapOpen] = useState(false);
  const [metroDestination, setMetroDestination] = useState<string | null>(null);
  const [regionalRail, setRegionalRail] = useState<MetroAccessData | null>(null);
  const [railSearch, setRailSearch] = useState("");
  const [placesMapOpen, setPlacesMapOpen] = useState(false);
  const [searchFocus, setSearchFocus] = useState(false);
  const [mapPlaces, setMapPlaces] = useState<MapDestination[]>([]);
  const [regionalMarks, setRegionalMarks] = useState<MapDestination[]>([]);
  const [waypoint, setWaypoint] = useState<MapDestination | null>(null);
  const [cityNames, setCityNames] = useState<{ region: WorldRegionId; places: MapDestination[]; cells: ReadonlySet<string> }>();
  const [cityNamesFailed, setCityNamesFailed] = useState(false);
  const [guideMode, setGuideMode] = useState<RouteMode>("drive");
  const [guideVersion, setGuideVersion] = useState(0);
  const [guide, setGuide] = useState<{ path: MapPoint[]; status: string }>({ path: [], status: "" });
  const [remaining, setRemaining] = useState("");

  const [clockPulse, setClockPulse] = useState(0);
  const [driveBoost, setDriveBoost] = useState(false);
  const driveBoostRef = useRef(false);
  const changeDriveBoost = (active: boolean) => {
    driveBoostRef.current = active;
    setDriveBoost(active);
  };
  const [continuousForward, setContinuousForward] = useState(false);
  const continuousForwardRef = useRef(false);
  const changeContinuousForward = (active: boolean) => {
    continuousForwardRef.current = active;
    setContinuousForward(active);
  };
  const [fullscreen, setFullscreen] = useState(Boolean(document.fullscreenElement));
  const [controlsOpen, setControlsOpen] = useState(false);
  const [legacyPanel, setLegacyPanel] = useState<"tasks" | "phone" | "menu" | "feed" | "locals" | "chat" | "ranks" | "parties" | "gigs" | "career" | "stamps" | "store" | "guide" | null>(null);
  const [careerLife, setCareerLife] = useState<LifestyleState>(() => defaultLifestyleState());
  const [careerBoard, setCareerBoard] = useState<ApiResponse<typeof api, "listJobBoard">["listings"]>([]);
  const [careerAnswers, setCareerAnswers] = useState<number[]>([0, 0, 0]);
  const [careerBusy, setCareerBusy] = useState<string | null>(null);
  const [legacyWorld, setLegacyWorld] = useState<ApiResponse<typeof api, "getWorld">["world"] | null>(null);
  const [legacyGiftInbox, setLegacyGiftInbox] = useState<ApiResponse<typeof api, "getGiftInbox">["inbox"]>([]);
  const [claimingLegacyGift, setClaimingLegacyGift] = useState<number | null>(null);
  const [legacySigninBusy, setLegacySigninBusy] = useState(false);
  const [dailyMissions, setDailyMissions] = useState<DailyMissionSave>(() => loadDailyMissionState());
  const [dailyClaimBusy, setDailyClaimBusy] = useState<DailyMissionId | null>(null);
  const [legacyMe, setLegacyMe] = useState<string | null>(null);
  const [legacyParties, setLegacyParties] = useState<ApiResponse<typeof api, "getParties">["parties"]>([]);
  const [legacyGigs, setLegacyGigs] = useState<ApiResponse<typeof api, "getGigs"> | null>(null);
  const [legacyGigTitle, setLegacyGigTitle] = useState("");
  const [legacyGigPay, setLegacyGigPay] = useState(100);
  const [legacyGigBusy, setLegacyGigBusy] = useState(false);
  const [legacyGiftBusy, setLegacyGiftBusy] = useState(false);
  const [legacyPanelError, setLegacyPanelError] = useState<string | null>(null);
  const [legacyChatDraft, setLegacyChatDraft] = useState("");
  const [legacyChatSending, setLegacyChatSending] = useState(false);
  const [legacyStore, setLegacyStore] = useState<ApiResponse<typeof api, "storeState"> | null>(null);
  const [legacyStoreRefresh, setLegacyStoreRefresh] = useState(0);
  const [streakRewardBusy, setStreakRewardBusy] = useState(false);
  const [storeAccountOpen, setStoreAccountOpen] = useState(false);
  const [cityTransit, setCityTransit] = useState<string | null>(null);
  const [passengerPicker, setPassengerPicker] = useState<"taxi" | "helicopter" | null>(null);
  const [airportService, setAirportService] = useState<AirportService | null>(null);
  const [airportSite, setAirportSite] = useState<AirportSite | null>(null);
  const [localFerry, setLocalFerry] = useState<FerryService | null>(null);
  const airportServiceOpenRef = useRef(false);
  airportServiceOpenRef.current = airportService !== null;
  const [passengerStatus, setPassengerStatus] = useState<{ kind: TripKind; destination: string; progress: number } | null>(null);
  const [metroQueueDestination, setMetroQueueDestination] = useState<string | null>(null);
  const [busPicker, setBusPicker] = useState<BusStop | null>(null);
  const [ferryPicker, setFerryPicker] = useState<0 | 1 | null>(null);
  const [ferryQueue, setFerryQueue] = useState<{ from: 0 | 1; ready: boolean } | null>(null);
  const ferryQueueRef = useRef(ferryQueue);
  ferryQueueRef.current = ferryQueue;
  useEffect(() => {
    if (!ferryQueue || ferryQueue.ready) return;
    const timer = window.setTimeout(() => setFerryQueue((queue) => queue ? { ...queue, ready: true } : null), 4400);
    return () => window.clearTimeout(timer);
  }, [ferryQueue]);
  const [metroLiftPicker, setMetroLiftPicker] = useState<MetroLiftFloor | null>(null);
  const [metroLiftTravel, setMetroLiftTravel] = useState<MetroLiftFloor | null>(null);
  const transitPopupRef = useRef(false);
  transitPopupRef.current = busPicker !== null || metroLiftPicker !== null;
  const busDestinations = useMemo(() => busPicker ? gameRef.current?.busDestinations?.(busPicker) ?? [] : [], [busPicker]);
  const metroLiftBusy = useRef(false);
  const metroLiftRun = useRef<(floor: MetroLiftFloor) => void>(() => {});
  const passengerActive = useRef(false);
  const cityTransitionRef = useRef(false);
  const [cityId] = useState<WorldCityId>(() => {
    const requested = new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("city");
    return requested === "sz" || requested === "hk" || requested === "hz" ? requested : loadWorld2Save().city ?? "sz";
  });
  const metroStations = useMemo(() => {
    const stations = new Map<string, MapDestination>();
    for (const line of metroLinesForCity(cityId)) for (const station of line.stations) {
      if (station.name.endsWith("方向") || stations.has(station.name)) continue;
      const exact = cityId === "sz" ? METRO_STOPS.find((stop) => stop.name === station.name) : undefined;
      const km = realKmOf(cityId, stationLocId(station.name));
      const position = exact ?? (km && atlasKmToWorld(cityId, ...km));
      if (position) stations.set(station.name, { name: metroStationLabel(station.name), x: position.x, z: position.z, kind: "station" });
    }
    return stations;
  }, [cityId]);
  const metroStartingName = useMemo(() => {
    if (!metroMapOpen) return null;
    if (hud.metroHall) return hud.metroHall;
    if (hud.metroEntry?.station) return hud.metroEntry.station;
    let nearest: string | null = null;
    let distance = Infinity;
    for (const [name, station] of metroStations) {
      const square = (station.x - livePose.x) ** 2 + (station.z - livePose.z) ** 2;
      if (square < distance) { nearest = name; distance = square; }
    }
    return nearest;
  }, [metroMapOpen, hud.metroEntry?.station, metroStations, hud.metroHall]);
  const [regionId] = useState<GbaRegionId>(() => {
    const requested = new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("region");
    if (INTERCITY_DESTINATIONS.some((destination) => destination.id === requested)) return requested as GbaRegionId;
    const saved = loadWorld2Save();
    if (saved.region) return saved.region;
    if (Number.isFinite(saved.x) && Number.isFinite(saved.z)) {
      return INTERCITY_DESTINATIONS.reduce((best, destination) =>
        (destination.x - saved.x!) ** 2 + (destination.z - saved.z!) ** 2 <
          (best.x - saved.x!) ** 2 + (best.z - saved.z!) ** 2 ? destination : best,
      INTERCITY_DESTINATIONS[0]!).id;
    }
    return cityId;
  });
  const hasSearch = searchQuery.trim().length > 0;
  useEffect(() => {
    if (!hasSearch || cityNames?.region === regionId) return;
    let active = true;
    setCityNamesFailed(false);
    Promise.all([loadCityNames(regionId), loadAtlasRegions()]).then(([places, registry]) => {
      if (active) setCityNames({ region: regionId, places, cells: new Set(registry[regionId].cells) });
    }).catch(() => { if (active) setCityNamesFailed(true); });
    return () => { active = false; };
  }, [hasSearch, regionId, cityNames?.region]);
  const mapMatches = useMemo(() => {
    if (!hasSearch) return [];
    const names = cityNames?.region === regionId ? cityNames : undefined;
    const local = names ? mapPlaces.filter((place) => names.cells.has(`${Math.floor(place.x / 2000)},${Math.floor(place.z / 2000)}`))
      : mapPlaces.filter((place) => Math.hypot(place.x - livePose.x, place.z - livePose.z) < 6_000);
    return rankAtlasSearch([...regionalMarks, ...local, ...(names?.places ?? [])], searchQuery, livePose);
  }, [cityNames, hasSearch, mapPlaces, regionalMarks, regionId, searchQuery]);

  useEffect(() => {
    if (!waypoint) { setGuide({ path: [], status: "" }); return; }
    let active = true;
    let routeWorker: Worker | undefined;
    setRemaining("");
    setGuide({ path: [], status: "正在规划路线…" });
    const from = { x: livePose.x, z: livePose.z };
    loadAtlasRegions().then((registry) => {
      if (!active) return;
      const [left, right] = [Math.min(from.x, waypoint.x), Math.max(from.x, waypoint.x)];
      const [top, bottom] = [Math.min(from.z, waypoint.z), Math.max(from.z, waypoint.z)];
      if (Math.hypot(right - left, bottom - top) < 15) {
        setGuide({ path: [], status: "已到目的地附近" });
        return;
      }
      const known = new Set(registry[regionId].cells);
      const keys = mapCellKeys([left - 1050, top - 1050, right + 1050, bottom + 1050], known, 48);
      if (!keys?.length) {
        setGuide({ path: [], status: keys ? "附近暂无路网" : "目的地较远 · 可分段导航" });
        return;
      }
      routeWorker = new Worker(new URL("./gameplay/explorationRoute.worker.ts", import.meta.url), { type: "module" });
      routeWorker.onmessage = ({ data }: MessageEvent<{ path?: MapPoint[]; error?: string }>) => {
        routeWorker?.terminate();
        if (!active) return;
        const path = data.path ?? [];
        setGuide({ path: path.length > 1 ? path : [], status: data.error ? "部分路网暂不可用" : path.length > 1 ? "" : "未找到连通路线" });
      };
      routeWorker.onerror = () => {
        routeWorker?.terminate();
        if (active) setGuide({ path: [], status: "路线暂无法加载" });
      };
      routeWorker.postMessage({ baseUrl: new URL(import.meta.env.BASE_URL, document.baseURI).href, keys, from, to: waypoint, mode: guideMode });
    }).catch(() => { if (active) setGuide({ path: [], status: "路线暂无法加载" }); });
    return () => { active = false; routeWorker?.terminate(); };
  }, [guideMode, guideVersion, regionId, waypoint]);

  useEffect(() => {
    if (guide.path.length < 2) return;
    const update = () => {
      const progress = routeProgress(guide.path, livePose);
      setRemaining(progress.offset > ROUTE_ACCESS_METERS + 2 ? "已偏离路线" : progress.remaining < 16 && progress.offset < 16 ? "已到路线终点"
        : progress.offset > 35 ? `距路线 ${Math.round(progress.offset)} 米`
        : `剩余 ${progress.remaining < 1000 ? `${Math.round(progress.remaining)} 米` : `${(progress.remaining / 1000).toFixed(1)} 公里`}`);
    };
    update();
    const interval = window.setInterval(update, 520);
    return () => window.clearInterval(interval);
  }, [guide]);
  const activeOfficeLabel = regionId === cityId ? CITY_OFFICE_LABEL[cityId] : `${GBA_REGION_NAMES[regionId]}商务楼办公区`;
  const activeWorkplaceLabel = regionId === cityId ? CITY_WORKPLACE_LABEL[cityId] : `${GBA_REGION_NAMES[regionId]}行政职员`;
  const activeShopLabel = regionId === cityId
    ? cityId === "hk" ? "旺角华哥茶餐厅" : cityId === "hz" ? "惠城郭叔小食铺" : "湾区小文的糖水铺"
    : `${GBA_REGION_NAMES[regionId]}社区餐饮店`;
  const activeDeliveryLabels = regionId === cityId ? CITY_DELIVERY_LABELS[cityId] : {
    pickup: `${GBA_REGION_NAMES[regionId]}社区餐饮店`,
    dropoff: `${GBA_REGION_NAMES[regionId]}商务楼大堂`,
  };
  useEffect(() => {
    const meta = loadMeta();
    if (touchStreak(meta)) {
      saveMeta(meta);
      setLegacyStoreRefresh((value) => value + 1);
    }
  }, []);
  useEffect(() => {
    if (legacyPanel !== "store") return;
    const token = accountToken();
    if (!token) { setLegacyStore(null); return; }
    let alive = true;
    void api.storeState({ token, playerId: localPlayerIdentity().playerId }).then((state) => { if (alive) setLegacyStore(state); }).catch((error: unknown) => { if (alive) setLegacyPanelError(error instanceof Error ? error.message : "商店暂时不可用"); });
    return () => { alive = false; };
  }, [legacyPanel, legacyStoreRefresh]);
  useEffect(() => {
    if (legacyPanel !== "career") return;
    let alive = true;
    const identity = localPlayerIdentity();
    void Promise.all([
      api.listJobBoard({ city: cityId, playerId: identity.playerId }),
      api.getLifestyle({ playerId: identity.playerId }),
    ]).then(([board, lifestyle]) => {
      if (!alive) return;
      if (!board.ok) throw new Error(board.error ?? "职位列表暂不可用");
      setCareerBoard(board.listings);
      setCareerLife(sanitizeLifestyleState(lifestyle.life ?? defaultLifestyleState()));
      setLegacyPanelError(null);
    }).catch((error: unknown) => {
      if (alive) setLegacyPanelError(error instanceof Error ? error.message : "求职服务暂不可用");
    });
    return () => { alive = false; };
  }, [legacyPanel, cityId]);
  useEffect(() => {
    if (!legacyPanel || legacyPanel === "store" || legacyPanel === "stamps" || legacyPanel === "guide") return;
    let alive = true;
    let busy = false;
    const refresh = async () => {
      if (busy) return;
      busy = true;
      try {
        const identity = localPlayerIdentity();
        const [snapshot, parties, gigs, gifts] = await Promise.all([
          api.getWorld({ cityKey: cityId }),
          legacyPanel === "parties" ? api.getParties({ cityKey: cityId, playerId: identity.playerId }) : Promise.resolve(null),
          legacyPanel === "gigs" ? api.getGigs({ city: cityId, playerId: identity.playerId }) : Promise.resolve(null),
          legacyPanel === "locals" || legacyPanel === "chat" ? api.getGiftInbox({ playerId: identity.playerId }) : Promise.resolve(null),
        ]);
        const myPublicId = await publicPlayerId(identity.playerId);
        if (!alive) return;
        setLegacyWorld(snapshot.world);
        setLegacyMe(myPublicId);
        if (parties) setLegacyParties(parties.parties);
        if (gigs) setLegacyGigs(gigs);
        if (gifts) setLegacyGiftInbox(gifts.inbox);
        setLegacyPanelError(null);
      } catch (error) {
        if (alive) setLegacyPanelError(error instanceof Error ? error.message : "社区数据暂时不可用");
      } finally { busy = false; }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 8_000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [legacyPanel, cityId]);
  const [shopTick, setShopTick] = useState(0);
  const [audioEnabled, setAudioEnabled] = useState(soundWanted);
  const [musicSelection, setMusicSelection] = useState(musicPick());
  const [backgroundMuted, setBackgroundMutedUi] = useState(isBackgroundMuted);
  const [musicOpen, setMusicOpen] = useState(false);
  const [liveMusicOpen, setLiveMusicOpen] = useState(false);
  talkOpenRef.current = talk !== null;
  shopOpenRef.current = shopOpen;
  homeOpenRef.current = homeOpen;
  placeOpenRef.current = placeSpot !== null || citySpot !== null;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    let raf = 0;
    let activeScene: World2Scene | null = null;
    const initialSave = loadWorld2Save();
    const hasSavedWorld2 = hasWorld2Save();
    const initialLegacyRegion: WorldRegionId = initialSave.region ?? initialSave.city ?? "sz";
    const playerIdentity = localPlayerIdentity();
    const savedBalance = hasSavedWorld2 ? initialSave.money : localLegacyBalance(playerIdentity.playerId);
    let multiplayerReady = false;
    let authoritativeHome: { rented: boolean; furniture: string[] } | null = null;
    const world2JoinPromise = Promise.race([
      api.world2Join({
      playerId: playerIdentity.playerId,
      name: playerIdentity.name,
      emoji: "🧑",
      color: 0x4a7fb5,
      region: regionId,
      ...(savedBalance !== undefined ? { initialBalance: savedBalance } : {}),
      }).catch((error: unknown) => { console.warn("[world2] 多人服务暂不可用", error); return null; }),
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 5_000)),
    ]);
    let moneySyncInFlight = false;
    let moneySyncPromise: Promise<void> | null = null;
    let world2PurchaseInFlight = false;
    let serverBalanceAck: number | null = null;
    let homeRentRequestId: string | null = null;
    const homeFurnitureRequestIds = new Map<string, string>();
    let lastMoneySyncAt = 0;
    const syncWorld2Money = (force = false) => {
      const current = gameRef.current;
      const now = Date.now();
      if (!multiplayerReady || !current || world2PurchaseInFlight || moneySyncInFlight || (!force && now - lastMoneySyncAt < 5_000)) return moneySyncPromise ?? Promise.resolve();
      moneySyncInFlight = true;
      lastMoneySyncAt = now;
      const proposed = current.ledger.money;
      moneySyncPromise = api.world2SyncMoney({ playerId: playerIdentity.playerId, proposed, acknowledgedBalance: serverBalanceAck ?? undefined }).then((result) => {
        if (!result.ok || !Number.isFinite(result.balance)) return;
        if (result.serverAdjusted) serverBalanceAck = result.balance!;
        else if (serverBalanceAck !== null) serverBalanceAck = null;
        if (current.ledger.money === proposed && current.ledger.money !== result.balance) {
          current.ledger.setMoney?.(result.balance!);
          setHud((h) => ({ ...h, money: result.balance!, toast: result.corrected ? "服务端已校正钱包余额" : h.toast }));
        }
      }).catch((error: unknown) => console.warn("[world2] 服务端钱包暂不可用", error)).finally(() => {
        moneySyncInFlight = false;
        moneySyncPromise = null;
      });
      return moneySyncPromise;
    };
    world2MoneySyncRef.current = syncWorld2Money;
    let lastCloudPushAt = 0;
    const syncWorld2Cloud = (force = false) => {
      const now = Date.now();
      if (!force && now - lastCloudPushAt < 30_000) return;
      try {
        const legacyRaw = localStorage.getItem("shhr-pc-save-v1");
        const code = localStorage.getItem("shhr-cloud-code") ?? "";
        if (!legacyRaw || !/^[A-Z2-9]{10}$/.test(code)) return;
        const legacy: unknown = JSON.parse(legacyRaw);
        if (!legacy || typeof legacy !== "object" || Array.isArray(legacy)) return;
        const profile = (legacy as Record<string, unknown>).profile;
        if (!profile || typeof profile !== "object" || Array.isArray(profile)) return;
        const playerId = (profile as Record<string, unknown>).playerId;
        if (typeof playerId !== "string" || playerId.length < 4 || playerId.length > 64) return;
        lastCloudPushAt = now;
        void api.cloudSave({
          playerId,
          secret: code,
          save: legacyRaw,
          meta: localStorage.getItem("shhr-meta-v1") ?? "{}",
        }).then((result) => {
          if (!result.ok) console.warn("[world2] 云存档同步未完成", result.error ?? "未知原因");
        }).catch((error: unknown) => console.warn("[world2] 云存档暂不可用", error));
      } catch (error) {
        console.warn("[world2] 无法读取云存档身份", error);
      }
    };
    const persist = (forceCloudSync = false) => {
      const current = gameRef.current;
      if (!current || cityTransitionRef.current) return;
      const position = current.interiors?.streetExit() ?? current.character?.position();
      const latest = loadWorld2Save();
      const homeState = { rented: current.home.rented, furniture: [...current.home.owned] };
      const shopState = { till: current.shop.till, sales: current.shop.sales };
      const jobState = { progressHours: current.job.progressHours, completedShifts: current.job.completedShifts };
      const npcMemory = current.npcs?.memories() ?? latest.npcMemoriesByRegion?.[regionId] ?? latest.npcMemories ?? {};
      saveWorld2Save({
        city: cityId,
        region: regionId,
        money: current.ledger.money,
        jobProgressHours: current.job.progressHours,
        completedJobShifts: current.job.completedShifts,
        jobsByRegion: { ...latest.jobsByRegion, [regionId]: jobState },
        ...current.needs.snapshot(),
        referrals: latest.referrals ?? [],
        dailyMissions: latest.dailyMissions,
        shopTill: regionId === "sz" ? current.shop.till : latest.shopTill,
        shopSales: regionId === "sz" ? current.shop.sales : latest.shopSales,
        petBonds: current.pets?.bonds() ?? initialSave.petBonds ?? {},
        npcMemories: npcMemory,
        npcMemoriesByRegion: { ...latest.npcMemoriesByRegion, [regionId]: npcMemory },
        homeRented: regionId === "sz" ? current.home.rented : latest.homeRented,
        furniture: regionId === "sz" ? [...current.home.owned] : latest.furniture,
        homesByCity: regionId === cityId ? { ...latest.homesByCity, [cityId]: homeState } : latest.homesByCity,
        shopsByCity: regionId === cityId ? { ...latest.shopsByCity, [cityId]: shopState } : latest.shopsByCity,
        homesByRegion: { ...latest.homesByRegion, [regionId]: homeState },
        shopsByRegion: { ...latest.shopsByRegion, [regionId]: shopState },
        ...(position ? { x: position.x, z: position.z } : {}),
        ...(activeScene ? { timeOfDay: activeScene.getTimeOfDay() } : {}),
      });
      syncWorld2Money(forceCloudSync);
      syncWorld2Cloud(forceCloudSync);
    };
    const saveTimer = window.setInterval(persist, 5000);
    const onPageHide = () => persist(true);
    window.addEventListener("pagehide", onPageHide);

    let city: SliceCity = createEmptySliceCity();
    let renderCity: SliceCity = city;
    let fullCityTiles: FullCityTileStreamer | null = null;
    let fullCityTileIndex: FullCityTileIndex | null = null;
    let seededRegionalTile: { key: string; city: SliceCity } | null = null;
    let regionalAnchorCell = "";
    let regionalInteriors: Interiors | null = null;
    let realPlaces: RealPlace[] = [];
    let cityVisits: WidePlace[] = [];
    let enterables: EnterableDef[] = [];
    let anchors: ReturnType<typeof deriveAnchors>["anchors"];
    let officeDoor: Vec3Like;
    let shopDoor: Vec3Like;
    let ledger: SliceLedger;
    let job: OfficeJob;
    let needs: Needs;
    let task: DeliveryTask;
    let shop: Shop;
    let home: HomeState;
    let g: GameRef;
    let materials: ReturnType<typeof createBuildingMaterials>;
    let shenzhen: {
      update(focus: Vec3Like, isMap: boolean, regionalStreet: boolean): void;
      setDetailedAreas(areas: Array<{ minX: number; minZ: number; maxX: number; maxZ: number }>): void;
      dispose(): void;
    } | null = null;
    let presenceTimer = 0;
    const remoteAvatars = new Map<string, RemoteAvatar>();

    let outdoorCameraYaw: number | undefined;
    let findOutdoorExit: ((position: { x: number; z: number }, door: EnterableDef) => Vec3Like | null) | undefined;
    // E / interact priority: vehicle exit > interior exit > shop panel >
    // vehicle enter > NPC talk > task pickup/dropoff > building door.
    // Body moves (enter/exit interior, step out of the car) go through
    // respawnPlayer — the physics contract has no teleport.
    const moveIntoInterior = (spawn: Vec3Like) => {
      outdoorCameraYaw = w2scene?.getCameraYaw();
      w2scene?.setYaw(0, true);
      actor?.setFacing(Math.PI);
      respawnPlayer(spawn.x, spawn.z, spawn.y);
    };
    const enterBuilding = (game: GameRef, door: EnterableDef) => {
      const finish = (toast: string) => {
        const spawn = game.interiors?.enter(door.id);
        if (!spawn) return;
        moveIntoInterior(spawn);
        setHud((h) => ({ ...h, toast }));
      };
      if (door.role === "home" && !game.home.rented) {
        void game.home.rentOnline().then((rented) => {
          if (!rented.ok) {
            setHud((h) => ({ ...h, toast: rented.error ?? "租不下" }));
            return;
          }
          if (Number.isFinite(rented.balance)) game.ledger.setMoney?.(rented.balance!);
          game.interiors?.setHomeSign(true);
          finish(`租下${door.name} · 首月 ¥${HOME_RENT}`);
        });
        return;
      }
      finish(door.role === "home" ? `回到${door.name}` : `进入${door.name}`);
    };
    const doInteract = () => {
      if (passengerActive.current || metroLiftBusy.current) return;
      const game = gameRef.current;
      if (!game?.character || !game.interiors || !game.vehicle || !game.npcs) return;
      const playerPos = game.character.position();
      if (game.vehicle.driving) {
        if (game.vehicle.exit()) {
          const out = game.vehicle.getExitPosition();
          respawnPlayer(out.x, out.z, out.y);
          gameRef.current?.character?.setActorVisible(true);
          setHud((h) => ({ ...h, toast: "下了车" }));
        } else setHud((h) => ({ ...h, toast: "车旁空间不足，停到开阔处再下车" }));
        return;
      }
      if (game.interiors.inside) {
        if (game.interiors.nearExit(playerPos)) {
          const position = game.interiors.streetExit();
          const door = game.interiors.current;
          const out = position && door ? findOutdoorExit?.(position, door) : null;
          if (!out) {
            setHud((h) => ({ ...h, toast: "门外暂时被挡住了，稍等再出门" }));
            return;
          }
          game.interiors.exit();
          w2scene?.setYaw(outdoorCameraYaw ?? 0, true);
          respawnPlayer(out.x, out.z, out.y);
          setHud((h) => ({ ...h, toast: "已回到街面" }));
          return;
        }
        if (game.interiors.current?.transit === "airport") {
          const spot = game.interiors.nearbyAirportService(playerPos);
          if (spot) setAirportService(spot);
          return;
        }
        if (game.interiors.current?.transit === "metro") {
          const lift = game.interiors.metroLiftAt(playerPos);
          if (lift) { setMetroLiftPicker(lift); return; }
          const staff = game.interiors.metroStaffAt(playerPos);
          if (staff) {
            const person = METRO_STAFF[staff];
            const line = staff === "security" ? railServiceCopy(game.interiors.current?.railService ?? "metro").security : person.line;
            setHud((h) => ({ ...h, toast: `${person.name} · ${line}` }));
            return;
          }
          if (game.interiors.metroBoardingStatus()) return;
          const zone = game.interiors.metroZone(playerPos);
          const railCopy = railServiceCopy(game.interiors.current?.railService ?? "metro");
          if (zone === "gate" && game.interiors.openMetroGate()) {
            setHud((h) => ({ ...h, toast: railCopy.passed }));
          } else if (!zone || (zone === "platform" && game.interiors.metroGateOpen) ||
            (zone === "hall" && (game.regionalStationLines?.().length ?? 0) > 1)) {
            setMetroDestination(null);
            setMetroMapOpen(true);
          } else {
            setHud((h) => ({ ...h, toast: game.interiors?.metroGateOpen ? "沿通道前往站台" : railCopy.toGate }));
          }
          return;
        }
        if (game.interiors.current?.role === "shop") {
          setShopOpen(true);
          return;
        }
        if (game.interiors.current?.role === "home") {
          const fixture = game.interiors.nearFixture(playerPos);
          if (fixture?.id === "kitchen") {
            const cooked = game.home.cook(game.ledger);
            if (cooked.ok) {
              game.needs.eat();
              setHud((h) => ({ ...h, hunger: game.needs.hunger, mood: game.needs.mood, toast: "在自家厨房做了碗面 · 饱腹恢复" }));
            } else {
              setHud((h) => ({ ...h, toast: cooked.error ?? "做不了饭" }));
            }
          } else if (fixture?.id === "sofa" && game.home.owns("sofa")) {
            game.needs.rest();
            setHud((h) => ({ ...h, energy: game.needs.energy, mood: game.needs.mood, toast: "在沙发上坐了一会" }));
          } else if (fixture?.id === "bed" && game.home.owns("bed")) {
            game.needs.rest();
            game.needs.rest();
            setHud((h) => ({ ...h, energy: game.needs.energy, mood: game.needs.mood, toast: "在床上睡了一觉" }));
          } else if (fixture) {
            setHomeOpen(true);
          }
          return;
        }
        return;
      }
      const nearbyDoor = game.interiors.nearDoor(playerPos);
      if (nearbyDoor?.transit || nearbyDoor?.role === "home" || nearbyDoor?.layout) {
        enterBuilding(game, nearbyDoor);
        return;
      }
      if (game.vehicle.tryEnter()) {
        body?.setMounted?.(true);
        setHud((h) => ({ ...h, toast: "已上车 · WASD 驾驶，Shift 加速，空格手刹" }));
        return;
      }
      if (game.enterMetroStation?.()) return;
      if (game.boardBus?.(playerPos)) return;
      const busStop = game.nearbyBusStop?.();
      if (busStop?.pullIn && !game.busWaiting?.() && Math.hypot(busStop.x - playerPos.x, busStop.z - playerPos.z) <= 7) {
        setBusPicker(busStop);
        return;
      }
      const pet = game.pets?.nearest(playerPos, 2.1);
      if (pet) {
        const response = game.pets?.pet(pet.id);
        if (response) {
          setHud((h) => ({ ...h, toast: response.text }));
        }
        return;
      }
      const stall = game.market?.nearest(playerPos, 2.6);
      if (stall) {
        const paid = payForStall(game.ledger, stall.id);
        if (paid.ok && paid.stall) {
          game.needs.enjoy(paid.stall.hunger, paid.stall.mood);
          setHud((h) => ({
            ...h,
            hunger: game.needs.hunger,
            mood: game.needs.mood,
            toast: `在${paid.stall!.name}买了${paid.stall!.item} · ¥${paid.stall!.price}`,
          }));
        } else {
          setHud((h) => ({ ...h, toast: paid.error ?? "买不成" }));
        }
        return;
      }
      const near = game.npcs.nearest(playerPos, 2.5);
      if (near) {
        const greet = game.npcs.greet(near.id);
        if (greet) speakNpcLine(game.npcs, near.id, greet);
        setTalk({
          npc: near,
          lines: greet ? [{ who: near.name, text: greet }] : [],
        });
        return;
      }
      if (game.task.state === "accepted" && nearPoint(playerPos, shopDoor, 3.5)) {
        const r = game.task.markPickedUp();
        setHud((h) => ({ ...h, toast: r.ok ? "取到件了，送往写字楼" : (r.error ?? "") }));
        return;
      }
      if (game.task.state === "pickedUp" && nearPoint(playerPos, officeDoor, 3.5)) {
        const r = game.task.markDelivered();
        setHud((h) => ({ ...h, toast: r.ok ? "送达！点「结算」领报酬" : (r.error ?? "") }));
        return;
      }
      const spot = nearestRealPlace(realPlaces, playerPos);
      if (spot) {
        setPlaceSpot(spot);
        return;
      }
      const wide = nearestCityVisit(cityVisits, playerPos);
      if (wide) {
        setCitySpot(wide);
        return;
      }
      if (nearbyDoor) enterBuilding(game, nearbyDoor);
    };
    interactRef.current = doInteract;

    // Mutable player body + controller: respawnPlayer swaps both when
    // the player must move somewhere the capsule cannot walk to (an
    // interior pocket, or the car's side). The actor group is reused.
    let body: PlayerBody | null = null;
    let character: CharacterController | null = null;
    let actor: CharacterActor | null = null;
    let physicsWorld: PhysicsWorld | null = null;
    const dynamicBuildingColliders = new Map<string, ReturnType<typeof addBuildingColliders>>();
    const dynamicStreetLineColliders = new Map<string, ReturnType<typeof addStreetLineColliders>>();
    let loadedFullTileData: SliceCity[] = [];
    let citySceneRevision = 0;
    let lastFullTileApplyProfile: { totalMs: number; phases: Record<string, number> } | null = null;
    let fullDetailFocus = { x: 0, y: 0, z: 0 };
    let streamedNpcGroup: NpcGroup | null = null;
    let streamedGroundCover: StreamedGroundCover | null = null;
    let streamedStreetBarriers: ReturnType<typeof createStreamedStreetBarriers> | null = null;
    let streamedWorldProps: ReturnType<typeof createWorldProps> | null = null;
    let streamedPropsSource: SliceCity | null = null;
    let streamedPropsFocus = { x: Infinity, z: Infinity };
    let roadNav: RoadNavGraph | null = null;
    let fullTileApplyGeneration = 0;
    let fullTileApplyRaf = 0;
    let lastRoadNavFocus = { x: Number.NaN, z: Number.NaN };
    let lastNpcRoadFocus = { x: Number.NaN, z: Number.NaN };
    let lastDynamicColliderFocus = { x: Number.NaN, z: Number.NaN };
    // Camera yaw comes from the scene (render/scene.ts owns the camera).
    let w2scene: World2Scene | null = null;
    let coastData: Awaited<ReturnType<typeof loadShenzhenCoast>> = null;
    const makeCharacter = (b: PlayerBody): CharacterController => {
      if (!actor) throw new Error("[world2] makeCharacter before rig loaded");
      return createCharacterController({
        body: b,
        actor,
        getCameraYaw: () => w2scene?.getCameraYaw() ?? Math.PI,
        stick: stickRef.current,
        autoForward: () => continuousForwardRef.current,
        groundMotion: (position) => gameRef.current?.interiors?.metroGroundMotion(position) ?? 0,
        onStopAutoForward: () => changeContinuousForward(false),
        playFootstep: playPlayerFootstep,
        onInteract: doInteract,
        enabled: () => !passengerActive.current && !metroLiftBusy.current && !transitPopupRef.current && !atlasVisible.current &&
          !talkOpenRef.current && !shopOpenRef.current && !homeOpenRef.current && !airportServiceOpenRef.current && !placeOpenRef.current,
      });
    };
    const respawnPlayer = (x: number, z: number, groundY?: number) => {
      if (!physicsWorld || !actor) return;
      changeContinuousForward(false);
      character?.dispose();
      body?.dispose?.();
      body = createPlayerCapsule(physicsWorld, x, z, groundY ?? w2scene?.groundHeightAt(x, z) ?? 0);
      character = makeCharacter(body);
      if (gameRef.current) gameRef.current.character = character;
    };
    travelRef.current = (x, z) => {
      if (passengerActive.current) return;
      if (gameRef.current?.interiors?.exit()) w2scene?.setYaw(outdoorCameraYaw ?? 0, true);
      const land = nearestCoastalLand(coastData, x, z);
      if (land) respawnPlayer(land.x, land.z);
    };

    // Shared building materials (one set for the streamer chunks AND
    // the merged map-mode group — never disposed per chunk).

    // Street mode streams clipped building and road chunks. Map mode
    // disposes those chunks, shows one merged building group, and creates
    // a merged road layer on demand; returning to street disposes that
    // layer and rebuilds only the chunks around the player.
    let cameraMode: "street" | "map" = "street";
    let onAerialViewChange = (_enabled: boolean) => {};
    let streamer: ChunkStreamer | null = null;
    const createStreamer = (focus: { x: number; z: number }): ChunkStreamer => {
      if (!w2scene) throw new Error("[world2] createStreamer before scene");
      const s = createChunkStreamer(
        w2scene.scene,
        renderCity,
        (key, content, buildCity) => {
          const rect = chunkRectOf(key);
          const chunk = new THREE.Group();
          chunk.add(buildBuildings({ ...buildCity, buildings: content.buildings.map(({ building }) => building) }, materials, { clipRect: rect, propRect: rect }));
          chunk.add(buildRoads(cityRoadsForChunk(buildCity, key), { clipRect: rect }));
          return chunk;
        },
        {
          buildChunkSteps: (key, content, buildCity) => {
            const rect = chunkRectOf(key);
            const roadCity = cityRoadsForChunk(buildCity, key);
            const localCity = { ...buildCity, buildings: content.buildings.map(({ building }) => building) };
            // Roads are the most expensive single chunk operation: a dense
            // tile can contain hundreds of OSM ways. Build four overlapping
            // clip regions over separate frames, then clip each result back
            // to its quadrant. The 12 m road-generation margin preserves
            // ribbons and sidewalks at quadrant seams.
            const mx = (rect.minX + rect.maxX) / 2;
            const mz = (rect.minZ + rect.maxZ) / 2;
            const quadrants = [
              { minX: rect.minX, maxX: mx, minZ: rect.minZ, maxZ: mz },
              { minX: mx, maxX: rect.maxX, minZ: rect.minZ, maxZ: mz },
              { minX: rect.minX, maxX: mx, minZ: mz, maxZ: rect.maxZ },
              { minX: mx, maxX: rect.maxX, minZ: mz, maxZ: rect.maxZ },
            ];
            return [
              ...quadrants.map((roadRect) => () => buildRoads(roadCity, { clipRect: roadRect })),
              () => buildBuildings(localCity, materials, { clipRect: rect, propRect: rect }),
            ];
          },
          buildSimpleChunk: (key, buildCity) => buildRoads(cityRoadsForChunk(buildCity, key), { clipRect: chunkRectOf(key), detail: "simple" }),
          buildSimpleBuildings: (key, content, buildCity) => {
            const group = buildBuildings({ ...buildCity, buildings: content.buildings.map(({ building }) => building) },
              materials, { clipRect: chunkRectOf(key), detail: "overview" });
            group.traverse((node) => { node.castShadow = false; });
            return group;
          },
          additionalContentKeysForCity: roadKeysForCity,
        },
      );
      s.buildNow(chunkKeyOf(focus.x, focus.z));
      w2scene.attachChunkStreamer(s);
      return s;
    };
    const setCameraMode = (m: "street" | "map") => {
      if (m === cameraMode || !w2scene) return;
      changeContinuousForward(false);
      stickRef.current.x = 0;
      stickRef.current.y = 0;
      cameraMode = m;
      setMapView(m === "map");
      w2scene.setMode(m);
      onAerialViewChange(m === "map");
    };
    returnToPlayerRef.current = () => setCameraMode("street");

    const boot = async () => {
      const pendingBuildingDetails = Promise.all([loadCivicEntrances(regionId), loadBuildingNames(regionId)]);
      const joined = await world2JoinPromise;
      if (joined?.ok) {
        multiplayerReady = true;
        if (Number.isFinite(joined.balance)) initialSave.money = Math.max(0, Math.floor(joined.balance!));
        const fallbackHome = initialSave.homesByRegion?.[regionId] ??
          (regionId === cityId ? initialSave.homesByCity?.[cityId] : undefined) ??
          (initialLegacyRegion === regionId ? { rented: initialSave.homeRented === true, furniture: initialSave.furniture ?? [] } : { rented: false, furniture: [] });
        try {
          const allowedFurniture = ["sofa", "tv", "plant", "dining", "bed"] as const;
          const result = await api.world2HomeGet({
            playerId: playerIdentity.playerId,
            region: regionId,
            fallback: {
              rented: fallbackHome?.rented === true,
              furniture: (fallbackHome?.furniture ?? []).filter((id): id is typeof allowedFurniture[number] => allowedFurniture.includes(id as typeof allowedFurniture[number])).slice(0, 5),
            },
          });
          if (result.ok) authoritativeHome = { rented: result.rented, furniture: result.furniture };
        } catch (error) {
          console.warn("[world2] 住房存档读取失败", error);
        }
      } else if (joined && !joined.ok) {
        console.warn("[world2] 玩家身份未能接入多人世界", joined.error ?? "未知原因");
      }
      const [civic, names] = await pendingBuildingDetails;
      const addMappedDetails = (tile: SliceCity) => applyBuildingNames(applyCivicEntrances(tile, civic), names);
      if (cancelled) return;
      if (regionId === cityId) {
        city = toSharedWorldCity(correctMappedCity(await loadWorldCity(cityId)));
        city = addMappedDetails(city);
      } else {
        fullCityTileIndex = await loadFullCityTileIndex();
        const destination = INTERCITY_DESTINATIONS.find((item) => item.id === regionId)!;
        const key = `${Math.floor(destination.x / fullCityTileIndex.cellSizeM)},${Math.floor(destination.z / fullCityTileIndex.cellSizeM)}`;
        if (!fullCityTileIndex.cells.includes(key)) throw new Error(`湾区数据暂未覆盖${GBA_REGION_NAMES[regionId]}中心区`);
        const regionalCity = addMappedDetails(await loadFullCityTile(key));
        seededRegionalTile = { key, city: regionalCity };
        regionalAnchorCell = key;
        city = assignRegionalEntrances(regionalCity, regionId, destination);
      }
      renderCity = city;
      setStreetRadarCity(renderCity);
      setRegionalMarks(cityMapLabels(renderCity));
      if (cityId !== "sz") {
        let entryIndex = 0;
        city = { ...city, buildings: city.buildings.map((b) => {
          if (entryIndex >= 3 || b.height < 6) return b;
          const roles = ["office", "shop", "lobby"] as const;
          const role = roles[entryIndex++]!;
          return { ...b, enterable: { role, note: "临时游戏入口" } };
        }) };
      }
      realPlaces = resolveRealPlaces(city);
      cityVisits = resolveCityVisits(city, realPlaces);
      ({ enterables, anchors } = deriveAnchors(city));
      if (regionId === "sz") enterables.push(...SHENZHEN_TRANSIT_HALLS);
      if (regionId === "hk") enterables.push(HONG_KONG_ELEMENTS);
      if (Number.isFinite(initialSave.x) && Number.isFinite(initialSave.z)) {
        anchors.playerSpawn.x = initialSave.x!;
        anchors.playerSpawn.z = initialSave.z!;
      } else if (regionId === cityId) {
        const destination = INTERCITY_DESTINATIONS.find((item) => item.id === regionId);
        if (destination) {
          anchors.playerSpawn.x = destination.x;
          anchors.playerSpawn.z = destination.z;
          anchors.carSpawn = { x: destination.x, z: destination.z, heading: 0 };
        }
      }
      // Local performance QA can place the player at a streamed-cell edge
      // without changing the saved position. Never read these parameters in
      // production builds.
      if (import.meta.env.DEV) {
        const debugParams = new URLSearchParams(window.location.hash.split("?")[1] ?? "");
        const debugX = Number(debugParams.get("debugX"));
        const debugZ = Number(debugParams.get("debugZ"));
        if (debugParams.get("debugX")?.trim() && debugParams.get("debugZ")?.trim() && Number.isFinite(debugX) && Number.isFinite(debugZ)) {
          anchors.playerSpawn.x = debugX;
          anchors.playerSpawn.z = debugZ;
        }
      }
      if (regionId !== cityId) anchors.carSpawn = { x: anchors.playerSpawn.x, z: anchors.playerSpawn.z, heading: 0 };
      officeDoor = anchors.office;
      shopDoor = anchors.shop;

      ledger = createSliceLedger(initialSave.money, () => syncWorld2Money());
      const regionJob = initialSave.jobsByRegion?.[regionId] ?? (initialLegacyRegion === regionId ? {
        progressHours: initialSave.jobProgressHours ?? 0,
        completedShifts: initialSave.completedJobShifts ?? 0,
      } : undefined);
      let shiftRequestId: string | null = null;
      job = createOfficeJob(ledger, {
        progressHours: regionJob?.progressHours,
        completedShifts: regionJob?.completedShifts,
        onShiftComplete: async () => {
          if (!multiplayerReady) return { ok: false, error: "多人服务尚未连接，工资暂不能结算" };
          shiftRequestId ??= crypto.randomUUID();
          try {
            const result = await api.world2ClaimOfficeShift({ playerId: playerIdentity.playerId, region: regionId, requestId: shiftRequestId });
            if (result.ok && Number.isFinite(result.balance)) {
              shiftRequestId = null;
              const meta = loadMeta();
              bump(meta, "work", 1);
              saveMeta(meta);
              setDailyMissions(markDailyMission("work"));
              setHud((h) => ({ ...h, money: result.balance!, jobShifts: result.completedShifts ?? h.jobShifts, jobProgressHours: 0, toast: `下班了 · 工资 +¥${result.price ?? OFFICE_SHIFT_PAY}` }));
              return { ok: true, balance: result.balance, completedShifts: result.completedShifts };
            }
            setHud((h) => ({ ...h, toast: result.error ?? "工资结算未成功，可点击重试" }));
            return { ok: false, error: result.error };
          } catch (error) {
            console.warn("[world2] 工资结算请求失败", error);
            setHud((h) => ({ ...h, toast: "工资结算请求失败，可点击重试" }));
            return { ok: false, error: "工资结算请求失败" };
          }
        },
      });
      needs = createNeeds(initialSave);
      task = createDeliveryTask({
        pickupLabel: activeDeliveryLabels.pickup,
        dropoffLabel: activeDeliveryLabels.dropoff,
        ledger,
        onEvent: (event) => {
          if (event === "accepted") gameRef.current?.npcs?.sendCourierTo(shopDoor);
          if (event === "pickedUp") gameRef.current?.npcs?.sendCourierTo(officeDoor);
        },
      });
      const regionShop = initialSave.shopsByRegion?.[regionId] ??
        (regionId === cityId ? initialSave.shopsByCity?.[cityId] : undefined) ??
        (initialLegacyRegion === regionId ? { till: initialSave.shopTill, sales: initialSave.shopSales } : undefined);
      const purchaseRequestIds = new Map<string, string>();
      shop = createShop({
        ledger, name: activeShopLabel, kind: "tangshui", initialTill: regionShop?.till ?? 0, initialSales: regionShop?.sales ?? 0,
        buyAuthoritative: async (itemId) => {
          if (!multiplayerReady) return { ok: false, error: "多人服务尚未连接，购买暂不可用" };
          world2PurchaseInFlight = true;
          let purchaseSettled = false;
          try {
            if (moneySyncPromise) await moneySyncPromise;
            const requestId = purchaseRequestIds.get(itemId) ?? crypto.randomUUID();
            purchaseRequestIds.set(itemId, requestId);
            const result = await api.world2BuyFood({ playerId: playerIdentity.playerId, region: regionId, itemId, requestId });
            purchaseRequestIds.delete(itemId);
            if (!result.ok) return { ok: false, error: result.error ?? "购买失败" };
            if (!Number.isFinite(result.balance)) return { ok: false, error: "服务端没有返回钱包余额" };
            ledger.setMoney?.(result.balance!);
            setHud((h) => ({ ...h, money: result.balance! }));
            purchaseSettled = true;
            return { ok: true, price: result.price, balance: result.balance };
          } catch (error) {
            // Keep the request id so a retry after a lost response cannot charge twice.
            console.warn("[world2] 商店购买请求失败", error);
            return { ok: false, error: "购买请求失败，请重试" };
          } finally {
            world2PurchaseInFlight = false;
            if (purchaseSettled) syncWorld2Money(true);
          }
        },
      });
      const regionHome = authoritativeHome ?? initialSave.homesByRegion?.[regionId] ??
        (regionId === cityId ? initialSave.homesByCity?.[cityId] : undefined);
      home = createHome({
        rented: regionHome?.rented ?? (initialLegacyRegion === regionId && initialSave.homeRented === true),
        furniture: regionHome?.furniture ?? (initialLegacyRegion === regionId ? initialSave.furniture ?? [] : []),
      }, multiplayerReady ? {
        rent: async () => {
          world2PurchaseInFlight = true;
          try {
            if (moneySyncPromise) await moneySyncPromise;
            const requestId = homeRentRequestId ??= crypto.randomUUID();
            const result = await api.world2HomeRent({ playerId: playerIdentity.playerId, region: regionId, requestId });
            if (result.ok) homeRentRequestId = null;
            if (Number.isFinite(result.balance)) {
              ledger.setMoney?.(result.balance!);
              setHud((h) => ({ ...h, money: result.balance! }));
            }
            if (result.ok) syncWorld2Money(true);
            return result;
          } catch (error) {
            console.warn("[world2] 租房请求失败", error);
            return { ok: false, error: "租房请求失败，请重试" };
          } finally { world2PurchaseInFlight = false; }
        },
        buy: async (itemId) => {
          world2PurchaseInFlight = true;
          try {
            if (moneySyncPromise) await moneySyncPromise;
            const requestId = homeFurnitureRequestIds.get(itemId) ?? crypto.randomUUID();
            homeFurnitureRequestIds.set(itemId, requestId);
            const result = await api.world2HomeBuyFurniture({ playerId: playerIdentity.playerId, region: regionId, itemId: itemId as "sofa" | "tv" | "plant" | "dining" | "bed", requestId });
            if (result.ok) homeFurnitureRequestIds.delete(itemId);
            if (Number.isFinite(result.balance)) {
              ledger.setMoney?.(result.balance!);
              setHud((h) => ({ ...h, money: result.balance! }));
            }
            if (result.ok) syncWorld2Money(true);
            return result;
          } catch (error) {
            console.warn("[world2] 家具购买请求失败", error);
            return { ok: false, error: "家具购买请求失败，请重试" };
          } finally { world2PurchaseInFlight = false; }
        },
      } : undefined);
      g = {
        ledger,
        job,
        needs,
        task,
        shop,
        home,
        market: null,
        npcs: null,
        pets: null,
        interiors: null,
        vehicle: null,
        character: null,
        rigKind: "…",
      };
      gameRef.current = g;
      if (cancelled) return;
      const shore = regionId === "sz" ? loadShenzhenCoast() : loadBayCoast();
      const [regionWorldModule, regionWorldIndex, shenzhenCityModule, shenzhenDetail, fullCityIndex, metroAccess, mappedCoast, hubs, storefronts] = await Promise.all([
        import("./render/regionWorld"),
        loadRegionWorldIndex(),
        regionId === "sz" ? import("./render/shenzhenCity") : Promise.resolve(null),
        regionId === "sz" ? loadShenzhenCityDetail() : Promise.resolve(null),
        fullCityTileIndex ? Promise.resolve(fullCityTileIndex) : loadFullCityTileIndex().catch((error: unknown) => { console.warn("[world2] 全域细节区块索引暂不可用", error); return null; }),
        regionId === "sz" ? loadShenzhenMetroAccess() : loadRegionalRail(regionId),
        shore,
        shore.then((data) => loadRegionalHubs(regionId, data)),
        regionId === "sz" ? loadStorefrontPilot() : undefined,
      ]);
      if (cancelled) {
        storefronts?.forEach((geometry) => geometry.dispose());
        return;
      }
      const regionalAirport = hubs.airport ? airportEntry(hubs.airport) : null;
      const flightHome = regionalAirport ? { ...regionalAirport.door, name: regionalAirport.name } : regionId === "sz" ? BAOAN_TERMINAL : null;
      const flightPath = hubs.airport ? regionalSightseeingFlight(hubs.airport) : BAOAN_SIGHTSEEING_FLIGHT;
      if (regionalAirport) enterables.push(regionalAirport);
      setAirportSite(hubs.airport);
      setLocalFerry(hubs.ferry);
      const railStations = regionId === "sz" ? metroStations : new Map(Object.entries(metroAccess?.stations ?? {})
        .map(([name, { x, z }]): [string, MapDestination] => [name, { name: metroStationLabel(name), x, z, kind: "station" }]));
      if (regionId !== "sz") setRegionalRail(metroAccess);
      setMapPlaces([...realPlaces, ...cityVisits].map(({ name, x, z }) => ({ name, x, z }))
        .concat([...railStations.values()], hubs.ferry ? [...hubs.ferry.stops] : [], flightHome ? [flightHome] : []));
      coastData = mappedCoast;
      const playerLand = nearestCoastalLand(coastData, anchors.playerSpawn.x, anchors.playerSpawn.z);
      const parkedLand = nearestCoastalLand(coastData, anchors.carSpawn.x, anchors.carSpawn.z);
      if (playerLand) Object.assign(anchors.playerSpawn, playerLand);
      else Object.assign(anchors.playerSpawn, { x: 0, z: 0 });
      if (parkedLand) Object.assign(anchors.carSpawn, parkedLand);
      else Object.assign(anchors.carSpawn, anchors.playerSpawn);
      fullCityTileIndex = fullCityIndex;
      let initialParkingCity = seededRegionalTile?.city ?? null;
      if (fullCityIndex && !initialParkingCity) {
        const key = `${Math.floor(anchors.playerSpawn.x / fullCityIndex.cellSizeM)},${Math.floor(anchors.playerSpawn.z / fullCityIndex.cellSizeM)}`;
        if (fullCityIndex.cells.includes(key)) {
          initialParkingCity = await loadFullCityTile(key).then(addMappedDetails).catch(() => null);
          if (initialParkingCity) seededRegionalTile = { key, city: initialParkingCity };
        }
      }
      if (cancelled) {
        storefronts?.forEach((geometry) => geometry.dispose());
        return;
      }
      materials = createBuildingMaterials(city.buildings, { variantCount: 2 });
      materials.storefronts = storefronts;
      // Physics first (Rapier WASM init), then nav: the pre-baked
      // navmesh (data/navmesh.b64.ts, baked by standalone/bake_navmesh.mts
      // from the same slice-city.json) loads instantly; if it is missing
      // or stale it falls back to a runtime Recast build (~1 s on a quiet
      // machine — the 19–26 s seen during integration was measured while
      // five agents shared 1.5 CPUs; do not trust it as the true cost).
      const w = await createPhysicsWorld();
      if (cancelled) {
        disposeBuildingMaterials(materials);
        w.dispose();
        return;
      }
      physicsWorld = w;
      const groundTiles = createGroundTileGrid(w);
      groundTiles.update(anchors.playerSpawn, anchors.carSpawn);
      if (regionId === cityId) {
        addBuildingColliders(w, city.buildings);
        addStreetLineColliders(w, city.streetLines ?? []);
      }
      // The baked Shenzhen slice uses Detour. Other regions already use the
      // streamed sidewalk graph for pedestrians. Rasterizing their complete
      // OSM walkable polygons as a single Recast tile can prevent boot.
      let nav: NavMesh | null = null;
      if (regionId === "sz") {
        try {
          nav = await loadNavMesh(await loadShenzhenNavMeshBytes(city.timestamp_osm_base));
        } catch (e) {
          console.warn("[world2] Shenzhen baked navmesh unavailable, building at runtime:", e);
          nav = await buildNavMesh(city.walkable, []);
        }
      }
      if (cancelled) {
        disposeBuildingMaterials(materials);
        w.dispose();
        return;
      }
      const crowd = nav ? createCrowd(nav, 16) : null;

      // Scene owns renderer, camera, lights, fog, ground and sky. Street
      // geometry is owned by the streamer and added per nearby chunk.
      const scene2 = createWorld2Scene(container, city, shore);
      scene2.setBuildingRaycast((origin, direction, maxDistance) => w.castBuildingRay(origin, direction, maxDistance));
      let terrainCollider: ReturnType<typeof addTerrainCollider> = null;
      scene2.setTerrainColliderSink((positions, indices) => {
        if (terrainCollider) w.world.removeCollider(terrainCollider, true);
        terrainCollider = addTerrainCollider(w, positions, indices);
      });
      if (g) g.scene = scene2;
      const greaterBayWorld = regionWorldModule.buildGreaterBayWorld(regionWorldIndex, loadRegionWorldCell, materials.office.map ?? undefined);
      let aerialBackdrop: ReturnType<typeof regionWorldModule.buildMappedAerialBackdrop> | null = null;
      onAerialViewChange = (enabled) => {
        if (enabled && fullCityIndex) {
          aerialBackdrop = regionWorldModule.buildMappedAerialBackdrop(fullCityIndex, regionWorldIndex, loadMapTile, materials.office.map ?? undefined);
          scene2.scene.add(aerialBackdrop.group);
          aerialBackdrop.update(fullDetailFocus);
        } else if (aerialBackdrop) {
          scene2.scene.remove(aerialBackdrop.group);
          aerialBackdrop.dispose();
          aerialBackdrop = null;
        }
      };
      const detailAreasFor = (slices: SliceCity[]) => slices.map((slice) => {
        const a = latLonToEnu(slice.bbox.maxLat, slice.bbox.minLon, city.origin);
        const b = latLonToEnu(slice.bbox.minLat, slice.bbox.maxLon, city.origin);
        return { minX: Math.min(a[0], b[0]), minZ: Math.min(a[1], b[1]), maxX: Math.max(a[0], b[0]), maxZ: Math.max(a[1], b[1]) };
      });
      // The 8 km regional backdrop and the detailed city tiles share OSM
      // footprints. Mask its fragments where exact street/building meshes
      // are active to prevent coplanar faces from z-fighting.
      greaterBayWorld.setDetailedAreas(detailAreasFor([city]));
      scene2.scene.add(greaterBayWorld.group);
      greaterBayWorld.update(anchors.playerSpawn);
      configureGLTFRenderer(scene2.renderer);
      scene2.setTimeOfDay(initialSave.timeOfDay ?? 16.5);
      scene2.setTimeScale(1);
      setTimeLapseView(false);
      const initialHour = initialSave.timeOfDay ?? 16.5;
      setSoundWorld({ playerFootsteps: true, scene: initialHour >= 19.5 || initialHour < 5 ? "night" : "day", minute: Math.round(initialHour * 60), day: 1, month: 11, place: "street", travel: "still", storm: false, karaoke: false });
      activeScene = scene2;
      w2scene = scene2;
      const scene = scene2.scene;
      let airport: ReturnType<typeof createBaoanAirport> | null = null;
      const metroEntrances = createMetroEntrances(scene, railStations, metroAccess, scene2.groundHeightAt,
        (x, z) => isCoastalWater(coastData, x, z));
      const baseMetroCity = metroEntrances.prepareCity(city);
      city = renderCity = baseMetroCity.city;
      metroEntrances.setCity(city, baseMetroCity.sites);
      const baseBuildingIds = new Set(city.buildings.map((building) => building.id));
      const baseStreetLineIds = new Set((city.streetLines ?? []).map((line) => line.id));
      const baseAreaIds = new Set((city.greenAreas ?? []).map((area) => area.id));
      const baseWaterwayIds = new Set((city.waterways ?? []).map((waterway) => waterway.id));
      const baseFixtureIds = new Set((city.fixtures ?? []).map((fixture) => fixture.id));
      const refreshFullDetailColliders = (focus: { x: number; z: number }) => {
        const nearby = new Map<string, SliceBuilding>();
        const nearbyStreetLines = new Map<string, SliceStreetLine>();
        for (const tile of loadedFullTileData) for (const building of tile.buildings) {
          if (regionId === cityId && baseBuildingIds.has(building.id)) continue;
          if (footprintBoundsDistance(building.footprint, focus.x, focus.z) <= DYNAMIC_BUILDING_COLLISION_RADIUS_M) {
            nearby.set(building.id, building);
          }
        }
        for (const tile of loadedFullTileData) for (const line of tile.streetLines ?? []) {
          if (regionId === cityId && baseStreetLineIds.has(line.id)) continue;
          if (streetLineBoundsDistance(line, focus.x, focus.z) <= DYNAMIC_BUILDING_COLLISION_RADIUS_M) nearbyStreetLines.set(line.id, line);
        }
        // Keep colliders for buildings/lines that remain in range. Rebuilding
        // every visible trimesh on a 100 m step caused periodic frame spikes.
        for (const [id, colliders] of dynamicBuildingColliders) {
          if (nearby.has(id)) continue;
          for (const collider of colliders) w.world.removeCollider(collider, true);
          dynamicBuildingColliders.delete(id);
        }
        for (const [id, colliders] of dynamicStreetLineColliders) {
          if (nearbyStreetLines.has(id)) continue;
          for (const collider of colliders) w.world.removeCollider(collider, true);
          dynamicStreetLineColliders.delete(id);
        }
        for (const [id, building] of nearby) {
          if (!dynamicBuildingColliders.has(id)) dynamicBuildingColliders.set(id, addBuildingColliders(w, [building]));
        }
        for (const [id, line] of nearbyStreetLines) {
          if (!dynamicStreetLineColliders.has(id)) dynamicStreetLineColliders.set(id, addStreetLineColliders(w, [line]));
        }
        lastDynamicColliderFocus = focus;
      };
      const undergroundLayer = createUndergroundLayer(scene, city);
      let undergroundOpen = false;
      const toggleUnderground = () => {
        undergroundOpen = !undergroundOpen;
        undergroundLayer.setVisible(undergroundOpen);
        setUndergroundVisible(undergroundOpen);
        setHud((h) => ({ ...h, toast: undergroundOpen
          ? `地下透视：${undergroundLayer.count} 处 OSM 地铁站、隧道与地下设施`
          : "已关闭地下透视" }));
      };
      undergroundToggleRef.current = toggleUnderground;
      // Face the nearest real building on spawn; the office tower is
      // across the slice from this midpoint and left the first view empty.
      const firstLandmark = city.buildings.reduce<{ center: { x: number; z: number }; distance: number }>((best, building) => {
        const center = centroidOf(building.footprint);
        const distance = Math.hypot(center.x - anchors.playerSpawn.x, center.z - anchors.playerSpawn.z);
        return distance < best.distance ? { center, distance } : best;
      }, { center: { x: anchors.office.x, z: anchors.office.z }, distance: Infinity }).center;
      scene2.setYaw(
        Math.atan2(
          -(firstLandmark.x - anchors.playerSpawn.x),
          -(firstLandmark.z - anchors.playerSpawn.z),
        ),
      );
      const streetscape = createStreetscape(scene, city, scene2.warmObject);
      const mappedSigns = createMappedStreetSigns(scene, w, city, materials.nameLabels);
      const amenities = createStreetAmenities(scene, city, scene2.groundHeightAt, w);
      g.nearbyBusStop = () => {
        const position = body?.position();
        return position ? amenities.nearestStop(position.x, position.z) : null;
      };
      g.busDestinations = amenities.busDestinations;
      void loadBusRoutes().then((routes) => amenities.setBusRoutes(routes));
      const elevatedRoads = createElevatedRoads(scene, w, city.roads);
      const traffic = createTraffic(scene, city.roads, streetscape.signals, {
        warmObject: scene2.warmObject,
        physics: w,
      });
      roadNav = new RoadNavGraph();
      roadNav.setRoads(city.roads, anchors.playerSpawn, city.buildings, city.fixtures);
      lastRoadNavFocus = { x: anchors.playerSpawn.x, z: anchors.playerSpawn.z };
      const aerial = createAerialTraffic(scene, anchors.plaza, scene2.warmObject);
      const shopEntrance = enterables.find((entry) => entry.role === "shop");
      const worldProps = createWorldProps(scene, city, [
        { x: anchors.playerSpawn.x, z: anchors.playerSpawn.z, radius: 9 },
        { x: anchors.carSpawn.x, z: anchors.carSpawn.z, radius: 6 },
        { x: anchors.plaza.x, z: anchors.plaza.z, radius: 6 },
      ], regionId === "sz" && shopEntrance ? {
        x: shopEntrance.door.x, z: shopEntrance.door.z,
        normalX: shopEntrance.normal?.x ?? 1, normalZ: shopEntrance.normal?.z ?? 0,
      } : undefined, true, scene2.warmObject, w, scene2.groundHeightAt);
      streamer = createStreamer(anchors.playerSpawn);
      if (fullCityTileIndex) {
        fullDetailFocus = anchors.playerSpawn;
        fullCityTiles = new FullCityTileStreamer(fullCityTileIndex, (key) => {
          if (seededRegionalTile?.key === key) {
            const seeded = seededRegionalTile.city;
            seededRegionalTile = null;
            return Promise.resolve(seeded);
          }
          return loadFullCityTile(key).then(addMappedDetails);
        }, (_center, tiles) => {
          const generation = ++fullTileApplyGeneration;
          const focus = { ...fullDetailFocus };
          const applyPhases: Record<string, number> = {};
          const prepared = tiles.map((tile) => metroEntrances.prepareCity(tile));
          const detailTiles = prepared.map(({ city }) => city);
          const metroSites = new Map([...baseMetroCity.sites, ...prepared.flatMap(({ sites }) => sites)].map((site) => [site.id, site]));
          const snapshot = createCitySceneSnapshot(cityId === regionId ? city : createEmptySliceCity(), detailTiles, ++citySceneRevision, _center);
          // From this point on, all tile-driven systems read this exact city
          // snapshot. No subsystem independently merges the detail cells.
          renderCity = snapshot.city;
          loadedFullTileData = detailTiles;
          if (tiles.length) initialParkingCity = null;
          const steps: Array<[string, () => void]> = [
            ["streetRadar", () => {
              setStreetRadarCity(snapshot.city);
              setRegionalMarks(cityMapLabels(snapshot.city));
              metroEntrances.setCity(snapshot.city, [...metroSites.values()]);
              mappedSigns.setCity(snapshot.city);
              amenities.setCity(snapshot.city);
              elevatedRoads.setRoads(snapshot.city.roads);
            }],
            ["chunkIndex", () => streamer?.setCityData(snapshot.city)],
          ];
          const tileInteriors = regionalInteriors;
          if (tiles.length && regionId !== cityId && _center !== regionalAnchorCell && tileInteriors && !tileInteriors.inside) {
            steps.push(["regionalInteriors", () => {
              const regionalCity = assignRegionalEntrances(snapshot.detailCity, regionId, focus);
              const regional = deriveAnchors(regionalCity);
              if (regional.enterables.length < 3) return;
              if (regionId === "sz") regional.enterables.push(...SHENZHEN_TRANSIT_HALLS);
              if (regionalAirport) regional.enterables.push(regionalAirport);
              tileInteriors.setBuildings(regional.enterables, true);
              tileInteriors.setHomeSign(home.rented);
              enterables = regional.enterables;
              officeDoor = regional.anchors.office;
              shopDoor = regional.anchors.shop;
              anchors = { ...regional.anchors, playerSpawn: anchors.playerSpawn, carSpawn: anchors.carSpawn };
              regionalAnchorCell = _center;
            }]);
          }
          steps.push(
            ["trafficRoutes", () => traffic.setRoads(snapshot.city.roads, focus, snapshot.city.fixtures)],
            ["commercialDoors", () => regionalInteriors?.setCommercialBuildings(commercialEntrances(snapshot.city, focus))],
            ["roadNav", () => roadNav?.setRoadsProgressive(snapshot.city.roads, { ...focus, y: 0 }, snapshot.city.buildings, snapshot.city.fixtures)],
            ["npcRoads", () => streamedNpcGroup?.setLocalRoads(snapshot.city.roads, { ...focus, y: 0 }, snapshot.city.fixtures)],
            ["colliders", () => refreshFullDetailColliders(focus)],
            ["groundCover", () => {
              streamedGroundCover?.dispose();
              streamedGroundCover = tiles.length ? createStreamedGroundCover(scene, snapshot.city, baseAreaIds, baseWaterwayIds, true) : null;
            }],
            ["barriers", () => {
              streamedStreetBarriers?.dispose();
              streamedStreetBarriers = tiles.length ? createStreamedStreetBarriers(scene, snapshot.city.streetLines ?? [], baseStreetLineIds, true) : null;
            }],
            ["worldProps", () => {
              streamedWorldProps?.dispose();
              streamedPropsSource = tiles.length ? { ...snapshot.detailCity,
                fixtures: (snapshot.detailCity.fixtures ?? []).filter((fixture) => !baseFixtureIds.has(fixture.id)),
                greenAreas: (snapshot.detailCity.greenAreas ?? []).filter((area) => !baseAreaIds.has(area.id)),
              } : null;
              streamedPropsFocus = focus;
              streamedWorldProps = streamedPropsSource ? createWorldProps(scene, streamedPropsSource, [], undefined, true, scene2.warmObject, w, scene2.groundHeightAt, focus) : null;
            }],
            // Keep the coarse regional geometry visible until every detailed
            // layer has switched to this snapshot; applying this mask first
            // produced a visible empty city while chunks were still queued.
            ["ownershipMask", () => {
              const areas = detailAreasFor([city, ...tiles]);
              greaterBayWorld.setDetailedAreas(areas);
              shenzhen?.setDetailedAreas(areas);
            }],
          );
          let stepIndex = 0;
          const applyNext = () => {
            fullTileApplyRaf = 0;
            if (generation !== fullTileApplyGeneration || cancelled) return;
            const [name, run] = steps[stepIndex++]!;
            const started = performance.now();
            try { run(); }
            catch (error) { console.error(`[world2] full tile update failed at ${name}`, error); }
            applyPhases[name] = performance.now() - started;
            if (stepIndex < steps.length) {
              fullTileApplyRaf = requestAnimationFrame(applyNext);
            } else {
              lastRoadNavFocus = { ...focus };
              lastNpcRoadFocus = { ...focus };
              lastFullTileApplyProfile = {
                totalMs: Object.values(applyPhases).reduce((sum, ms) => sum + ms, 0),
                phases: applyPhases,
              };
            }
          };
          fullTileApplyRaf = requestAnimationFrame(applyNext);
        });
        fullCityTiles.update(anchors.playerSpawn);
      }

      // Perf HUD (render/hud.ts — owns its own F3 toggle + 5 s sampling).
      const perfHud: PerfHud = createPerfHud();
      perfToggleRef.current = () => { perfHud.toggleVisible(); };

      // Player rig (CHARACTER_VARIANT, default Michelle) + the other
      // Mixamo variant so the NPC cast isn't 8 clones of one model.
      // Both loads run in parallel and share the anim-clip cache; a
      // missing Mixamo file falls back to Quaternius per variant, so
      // this never throws.
      const [rig, altRig] = await Promise.all([
        loadCharacterRig(),
        loadCharacterRig(CHARACTER_VARIANT === "michelle" ? "remy" : "michelle"),
      ]);
      if (cancelled) {
        perfHud.dispose();
        perfToggleRef.current = () => {};
        traffic.dispose();
        aerial.dispose();
        streetscape.dispose();
        mappedSigns.dispose();
        amenities.dispose();
        elevatedRoads.dispose();
        streamedStreetBarriers?.dispose();
        worldProps.dispose();
        fullCityTiles?.dispose();
        streamer?.dispose();
        disposeBuildingMaterials(materials);
        scene2.dispose();
        greaterBayWorld.dispose();
        w.dispose();
        return;
      }
      g.rigKind = rig.kind;
      traffic.setRiderRig(rig.variant === "remy" ? rig : altRig);
      actor = rig.createActor({
        faceSeed: "slice-player",
        gender: CHARACTER_VARIANT === "remy" ? "male" : "female",
        hairStyle: CHARACTER_VARIANT === "remy" ? "cropped" : "ponytail",
        shirt: 0x4a7fb5,
        pants: 0x3a3f4a,
      });
      actor.group.position.set(anchors.playerSpawn.x, 0, anchors.playerSpawn.z);
      scene.add(actor.group);
      scene2.updateStreetGround(anchors.playerSpawn, renderCity);
      body = createPlayerCapsule(w, anchors.playerSpawn.x, anchors.playerSpawn.z, scene2.groundHeightAt(anchors.playerSpawn.x, anchors.playerSpawn.z));
      character = makeCharacter(body);
      g.character = character;

      // NPC anchors snapped onto the navmesh (doors can sit off-mesh).
      const snap = (p: Vec3Like): Vec3Like => {
        const q = nav?.randomPointNear(p.x, p.z, 8);
        return q ? { x: q[0], y: 0, z: q[1] } : { ...p };
      };
      const npcAnchors = {
        office: snap(officeDoor),
        shop: snap(shopDoor),
        plaza: snap(anchors.plaza),
        residential: snap(anchors.residential),
        street: anchors.street.map(snap),
      };
      const npcs = createNpcGroup({
        scene,
        physics: w,
        groundHeight: scene2.groundHeightAt,
        rig,
        rigs: [rig, altRig],
        crowd,
        nav,
        isRoadBlocked: (a, b) => roadNav?.blocksSegment(a, b) ?? false,
        isPedestrianCrossingOpen: (point, heading) => traffic.isPedestrianCrossingOpen(point, heading),
        cast: buildSliceCast(npcAnchors, cityId),
        playerName: "小文",
        memories: initialSave.npcMemoriesByRegion?.[regionId] ??
          (initialLegacyRegion === regionId ? initialSave.npcMemories : undefined),
      });
      streamedNpcGroup = npcs;
      if (fullCityTileIndex || !nav) {
        const initialPedestrianCity = initialParkingCity ?? renderCity;
        npcs.setLocalRoads(initialPedestrianCity.roads, anchors.playerSpawn, initialPedestrianCity.fixtures);
        lastNpcRoadFocus = { x: anchors.playerSpawn.x, z: anchors.playerSpawn.z };
      }
      g.npcs = npcs;
      const interiors = createInteriors({ scene, physics: w, buildings: enterables, warmObject: scene2.warmObject, peopleRig: altRig });
      interiors.setCommercialBuildings(commercialEntrances(renderCity, anchors.playerSpawn));
      regionalInteriors = interiors;
      interiors.setFurnished(home.owned);
      interiors.setHomeSign(home.rented);
      g.interiors = interiors;
      let liftTimer: number | undefined;
      metroLiftRun.current = (floor) => {
        if (!body || metroLiftBusy.current || !interiors.metroLiftAt(body.position()) ||
          (floor === "platform" && !interiors.metroGateOpen)) return;
        const cabin = interiors.metroLiftCabin(), destination = interiors.metroLiftExit(floor);
        if (!cabin || !destination) return;
        metroLiftBusy.current = true;
        setMetroLiftPicker(null);
        setMetroLiftTravel(floor);
        scene2.setYaw(0, true);
        respawnPlayer(cabin.x, cabin.z, cabin.y);
        scene2.setPassengerCamera({
          view: new THREE.Vector3(cabin.x + 0.68, cabin.y + 1.66, cabin.z + 0.68),
          target: new THREE.Vector3(cabin.x, cabin.y + 1.35, cabin.z - 0.86),
        });
        liftTimer = window.setTimeout(() => {
          scene2.setPassengerCamera(null);
          if (!cancelled && interiors.current?.station) respawnPlayer(destination.x, destination.z, destination.y);
          metroLiftBusy.current = false;
          setMetroLiftTravel(null);
        }, 2100);
      };
      const market = createNightMarket(scene, city.roads, anchors.shop);
      g.market = market;
      const metroDefinition = (entrance: NonNullable<ReturnType<typeof metroEntrances.nearest>>): EnterableDef => ({
        id: "active-metro-station", name: metroStationLabel(entrance.station),
        role: "lobby", transit: "metro", station: entrance.station, metroGrade: metroAccess ? entrance.grade : undefined, metroLine: entrance.line,
        railService: railService(regionId),
        door: { x: entrance.x, y: 0, z: entrance.z },
        normal: { x: Math.sin(entrance.yaw), z: Math.cos(entrance.yaw) },
        size: { w: 16, d: 15, h: 4.8 },
      });
      g.metroEntranceFor = (name, x, z) => metroEntrances.forStation(name, x, z);
      g.regionalStationLines = () => {
        const name = interiors.current?.station;
        return regionId !== "sz" && name ? Object.keys(metroAccess?.stations[name]?.levels ?? {}) : [];
      };
      g.switchRegionalMetroLine = (line) => {
        const current = interiors.current;
        if (regionId === "sz" || !current?.station || current.metroLine === line || !body ||
          passengerActive.current || metroLiftBusy.current || interiors.metroBoardingStatus() ||
          interiors.metroZone(body.position()) !== "hall") return false;
        const level = metroAccess?.stations[current.station]?.levels[line];
        if (!level) return false;
        interiors.exit();
        const next = interiors.enterDefinition({ ...current, metroLine: line, metroGrade: metroGrade(level[0]), railService: railService(regionId) });
        if (!next) return false;
        scene2.setYaw(0, true);
        respawnPlayer(next.x, next.z, next.y);
        setHud((h) => ({ ...h, toast: `前往${line} · 沿指引走到站台` }));
        return true;
      };
      g.enterMetroStation = () => {
        if (g.vehicle?.driving || interiors.inside || passengerActive.current || !body) return false;
        const player = body.position();
        const entrance = metroEntrances.nearest(player.x, player.z);
        if (!entrance?.station) return false;
        const spawn = interiors.enterDefinition(metroDefinition(entrance));
        if (!spawn) return false;
        setWaypoint(null);
        moveIntoInterior(spawn);
        setHud((h) => ({ ...h, toast: `${entrance.name} · ${metroEntryAction(entrance.grade)}` }));
        return true;
      };
      const placeSigns: PlaceSigns = createPlaceSigns(scene, realPlaces);
      placeSigns.setDensity(labelDensityRef.current);
      placeDensityRef.current = (density) => placeSigns.setDensity(density);
      const distant = createDistantCity(scene);
      distant.setTime(initialSave.timeOfDay ?? 16.5);
      if (shenzhenCityModule && shenzhenDetail) {
        shenzhen = shenzhenCityModule.createShenzhenCity(scene, shenzhenDetail, scene2.warmTextures);
        shenzhen.setDetailedAreas(detailAreasFor([city]));
      }
      const pets = createPets(scene, roadNav ?? nav, anchors.plaza, initialSave.petBonds);
      g.pets = pets;
      const birds = createStreetBirds(scene, roadNav ?? nav, anchors.plaza);
      const waterfowl = createWaterfowl(scene, city.greenAreas ?? []);
      const insects = createParkInsects(scene, city.greenAreas ?? []);
      const zoo = createZoo(scene, scene2.groundHeightAt);
      const streetBuildings = () => initialParkingCity?.buildings ?? renderCity.buildings;
      const outdoorExitFloor = (x: number, z: number, floorY: number) => {
        const terrain = scene2.groundHeightAt(x, z);
        if (isCoastalWater(coastData, x, z) && Math.max(terrain, floorY) < 0.45) return null;
        const floor = Math.max(terrain, floorY);
        if (buildingAt(streetBuildings(), { x, y: floor + 0.07, z }, 0.4) ||
          !isPlayerExitClear(w, x, z, floor)) return null;
        return floor;
      };
      findOutdoorExit = (position, door) => {
        const { x: nx, z: nz } = door.normal ?? { x: 0, z: 1 };
        for (const forward of [0, 1.2, 2.4, 4.5]) for (const across of [0, 0.95, -0.95]) {
          const x = position.x + nx * forward + nz * across;
          const z = position.z + nz * forward - nx * across;
          const y = outdoorExitFloor(x, z, 0);
          if (y !== null) return { x, y, z };
        }
        return null;
      };
      const vehicle = createVehicleController({
        scene,
        createVehicle: (x, z, h, spec: VehicleSpec) => createVehicle(w, x, z, h, spec),
        warmObject: (object, ready) => scene2.warmObject(object, ready, true),
        spawn: anchors.carSpawn,
        getPlayerPos: () => body?.position() ?? { x: 0, y: 0, z: 0 },
        groundHeightAt: scene2.groundHeightAt,
        resolveSpawn: (position, spec) => {
          const parkingCity = initialParkingCity ?? renderCity;
          const entrances = (parkingCity.fixtures ?? []).filter((fixture) => fixture.kind === "barrier"
            && (fixture.subkind === "gate" || fixture.subkind === "lift_gate")
            && Math.hypot(fixture.position[0] - position.x, fixture.position[1] - position.z) < 12);
          const range = { minX: position.x - 22, minZ: position.z - 22, maxX: position.x + 22, maxZ: position.z + 22 };
          const approaches = parkingCity.roads.flatMap((road) => {
            if ((road.layer ?? 0) !== 0 || isElevatedRoad(road) || !/^(primary|secondary|tertiary|residential|unclassified)$/.test(road.kind)) return [];
            return clipPolylineToRect(road.points, range).map((points) => ({ ...road, points }));
          });
          const approachWidths = new Map(approaches.map((road) => [road.id, roadWidth(road.kind, road.widthM)]));
          const junctions = findIntersections(approaches).filter((junction) => junction.roadIds.some((id) => (approachWidths.get(id) ?? 0) >= 8))
            .map((junction) => ({ ...junction, clearance: Math.max(...junction.roadIds.map((id) => approachWidths.get(id) ?? 0)) / 2 + 5.5 }));
          const doors = parkingCity.buildings.flatMap((building) => {
            if (building.height < 2.8 || footprintBoundsDistance(building.footprint, position.x, position.z) > 26) return [];
            const door = doorPositionFor(building);
            return Math.hypot(door.x - position.x, door.z - position.z) < 20 ? [door] : [];
          });
          const parkingSpot = (candidate: { x: number; z: number; heading: number }) => {
            if (isCoastalWater(coastData, candidate.x, candidate.z)) return null;
            const dx = position.x - candidate.x, dz = position.z - candidate.z;
            const cos = Math.cos(candidate.heading), sin = Math.sin(candidate.heading);
            const intersectsPlayer = Math.abs(dx * cos + dz * sin) < spec.length / 2 + 0.49
              && Math.abs(-dx * sin + dz * cos) < spec.width / 2 + 0.49;
            const blocksEntrance = entrances.some(({ position: [x, z] }) =>
              Math.hypot(candidate.x - x, candidate.z - z) < spec.length / 2 + 2.0);
            const blocksDoor = doors.some((door) => vehicleCoversDoor(candidate, spec, door));
            const blocksJunction = junctions.some(({ x, z, clearance }) =>
              Math.hypot(candidate.x - x, candidate.z - z) < clearance);
            const site = { ...candidate, floorY: scene2.groundHeightAt(candidate.x, candidate.z) };
            const reachesBuilding = buildingAt(streetBuildings(), { ...site, y: site.floorY + 0.07 },
              Math.max(spec.width * 0.5, 0.45));
            return !intersectsPlayer && !blocksEntrance && !blocksDoor && !blocksJunction && !reachesBuilding && isVehicleParkingClear(w, site, spec) ? site : null;
          };
          const curb = vehicleSpawnNear(parkingCity.roads, position, spec.width);
          const curbSpot = curb && parkingSpot(curb);
          if (curbSpot) return curbSpot;
          const yaw = scene2.getCameraYaw();
          const distance = Math.max(2.7, Math.min(4.0, spec.length / 2 + 1.1));
          for (const angle of [0, Math.PI / 3, -Math.PI / 3, 2 * Math.PI / 3, -2 * Math.PI / 3, Math.PI]) {
            const direction = yaw + angle;
            const candidate = {
              x: position.x - Math.sin(direction) * distance,
              z: position.z - Math.cos(direction) * distance,
              heading: Math.atan2(-Math.cos(direction), -Math.sin(direction)),
            };
            const site = parkingSpot(candidate);
            if (site) return site;
          }
          // A player standing in the opening may need to take a few steps
          // to the parked vehicle. Preserve the full passage in that case.
          if (entrances.length || doors.length) {
            for (const angle of [Math.PI, Math.PI / 2, -Math.PI / 2, 0]) {
              const direction = yaw + angle;
              const site = parkingSpot({ x: position.x - Math.sin(direction) * 6.3, z: position.z - Math.cos(direction) * 6.3, heading: direction });
              if (site) return site;
            }
          }
          if (junctions.length) {
            for (const radius of [10, 14, 18]) for (const angle of [0, Math.PI / 3, -Math.PI / 3, Math.PI, 2 * Math.PI / 3, -2 * Math.PI / 3]) {
              const direction = yaw + angle;
              const origin = { x: position.x - Math.sin(direction) * radius, y: position.y, z: position.z - Math.cos(direction) * radius };
              const side = vehicleSpawnNear(approaches, origin, spec.width);
              const site = side && parkingSpot(side);
              if (site) return site;
            }
          }
          return null;
        },
        exitFloor: outdoorExitFloor,
        recoverEmbedded: (p, heading, spec) => {
          if (interiors.inside) return null;
          const buildings = streetBuildings();
          const noseOffset = spec.length * 0.36;
          const xOffset = Math.cos(heading) * noseOffset;
          const zOffset = Math.sin(heading) * noseOffset;
          const y = p.y - spec.height / 2 + 0.08;
          const blocked = buildingAt(buildings, { ...p, y }) ??
            buildingAt(buildings, { x: p.x + xOffset, y, z: p.z + zOffset }) ??
            buildingAt(buildings, { x: p.x - xOffset, y, z: p.z - zOffset });
          if (!blocked) return null;
          const clearance = spec.width / 2 + 0.5;
          const doors = buildings.flatMap((building) => {
            if (building.height < 2.8 || footprintBoundsDistance(building.footprint, p.x, p.z) > 30) return [];
            const door = doorPositionFor(building);
            return Math.hypot(door.x - p.x, door.z - p.z) < 24 ? [door] : [];
          });
          for (const candidate of outsideBuildingCandidates(blocked, p, [clearance, clearance + 2, clearance + 6])) {
            if (isCoastalWater(coastData, candidate.x, candidate.z)) continue;
            if (doors.some((door) => vehicleCoversDoor(candidate, spec, door))) continue;
            const floorY = scene2.groundHeightAt(candidate.x, candidate.z);
            if (buildingAt(buildings, { ...candidate, y: floorY + 0.07 }, clearance) ||
              !isVehicleParkingClear(w, { ...candidate, floorY }, spec)) continue;
            return { ...candidate, floorY };
          }
          return null;
        },
        onRecover: () => setHud((h) => ({ ...h, toast: "已将卡住的车辆移到楼外" })),
        boost: () => driveBoostRef.current,
        rider: actor?.group,
        stick: stickRef,
        autoForward: () => continuousForwardRef.current,
        onStopAutoForward: () => changeContinuousForward(false),
        onEnter: (riderMounted) => {
          changeContinuousForward(false);
          if (!riderMounted) character?.setActorVisible(false);
          else actor?.setState("sit");
        },
        onExit: () => {
          changeDriveBoost(false);
          actor?.setState("idle");
          character?.setActorVisible(true);
        },
      });
      g.vehicle = vehicle;
      const findPassengerLanding = (stop: TripStop, tile: SliceCity, checkColliders: boolean) => {
        const { x, z } = stop;
        const nearWater = (tile.greenAreas ?? []).filter((area) =>
          /^(water|aquaculture)$/.test(area.kind) && footprintBoundsDistance(area.footprint, x, z) < 45);
        const building = buildingAt(tile.buildings, { x, y: 0.1, z });
        const perimeter = building ? outsideBuildingCandidates(building, { x, z }, [1.2, 3.5]) : [];
        const candidates = [{ x, z }, ...perimeter];
        for (const radius of [3, 6, 10, 17, 27, 40]) {
          for (let i = 0; i < 12; i++) {
            const angle = i * Math.PI / 6;
            candidates.push({ x: x + Math.cos(angle) * radius, z: z + Math.sin(angle) * radius });
          }
        }
        return candidates.find((point) => !isCoastalWater(coastData, point.x, point.z) &&
          !nearWater.some((area) => ringContains(area.footprint, point.x, point.z) &&
            !area.holes?.some((hole) => ringContains(hole, point.x, point.z))) &&
          !buildingAt(tile.buildings, { ...point, y: 0.1 }, 0.55) &&
          (!checkColliders || outdoorExitFloor(point.x, point.z, 0) !== null));
      };
      let passenger: { ride: ReturnType<typeof createPassengerTrip>; destination: TripStop; kind: TripKind;
        metroArrival: ReturnType<typeof metroEntrances.forStation>;
        landing?: { x: number; z: number }; arrive?: () => void } | null = null;
      let pendingMetro: { stops: TripStop[]; fare: number; arrive?: () => void } | null = null;
      let pendingBus: { from: BusStop; to: BusStop; path: [number, number][]; boarding: ReturnType<typeof createBusBoarding> } | null = null;
      g.busWaiting = () => pendingBus !== null;
      let previousMetroStage: MetroBoardingStatus["stage"] | undefined;
      let booking = false;
      let passengerProgress = -1;
      const finishPassenger = () => {
        if (!passenger) return;
        const { ride, destination, kind, metroArrival, landing, arrive } = passenger;
        passenger = null;
        passengerActive.current = false;
        ride.dispose();
        scene2.setPassengerCamera(null);
        setPassengerStatus(null);
        setWaypoint(null);
        if (metroArrival) {
          const spawn = interiors.enterDefinition(metroDefinition(metroArrival), true);
          if (spawn) {
            moveIntoInterior(spawn);
            character?.setActorVisible(true);
            arrive?.();
            const instruction = metroArrival.grade === "surface" ? "从站厅出口离站" : "可走楼梯或乘扶梯、直梯出站";
            setHud((h) => ({ ...h, toast: `到达${destination.name} · ${instruction}` }));
            return;
          }
        }
        const place = { ...destination, ...(landing ?? metroArrival ?? {}) };
        const exit = findPassengerLanding(place, renderCity, true) ?? place;
        respawnPlayer(exit.x, exit.z);
        character?.setActorVisible(true);
        fullCityTiles?.update(exit);
        setHud((h) => ({ ...h, toast: `${TRIP_LABELS[kind]}到达 · ${destination.name}` }));
        arrive?.();
      };
      const departPassenger = async (kind: TripKind, stops: TripStop[], fare: number, arrive?: () => void, busPath?: [number, number][]) => {
        const fromAirportHall = kind === "plane" && interiors.airportBoardingStatus()?.stage === "aboard";
        const fromMetroHall = kind === "metro" && interiors.current?.transit === "metro";
        if (booking || passenger || vehicle.driving || (kind === "plane" && !fromAirportHall) ||
          (interiors.inside && !fromAirportHall && !fromMetroHall) || stops.length < 2) return false;
        const needsPlatform = kind === "metro" && metroAccess !== null;
        const atFerryDock = () => {
          const p = body?.position();
          return hubs.ferry && p && Math.hypot(p.x - stops[0]!.x, p.z - stops[0]!.z) < 25;
        };
        if (kind === "ferry" && !atFerryDock()) return false;
        const onDeparturePlatform = () => body && interiors.current?.station === stationName(stops[0]!.name, metroAccess) &&
          interiors.metroGateOpen && interiors.metroZone(body.position()) === "platform";
        if (needsPlatform && !onDeparturePlatform()) return false;
        const destination = kind === "plane" && flightHome ? flightHome : stops.at(-1)!;
        const preferredLine = regionId !== "sz" && kind === "metro" ? interiors.current?.metroLine : undefined;
        const railPlan = kind === "metro" && metroAccess ? metroTrackPlan(metroAccess, stops, preferredLine) : null;
        if (preferredLine && !railPlan?.matchedLine) return false;
        const ferryPath = kind === "ferry" && hubs.ferry ? ferryPathFrom(hubs.ferry, nearestFerryDock(hubs.ferry, stops[0]!.x, stops[0]!.z)) : null;
        const path = busPath ?? railPlan?.path ?? ferryPath ?? (kind === "taxi" ? taxiPath(renderCity.roads, stops[0]!, destination) : stops.map(({ x, z }): [number, number] => [x, z]));
        if (path.length < 2) {
          setHud((h) => ({ ...h, toast: "附近没有到该地点的连通车道" }));
          return false;
        }
        if (ledger.money < fare) {
          setHud((h) => ({ ...h, toast: `行程费用 ¥${fare}，余额不足` }));
          return false;
        }
        booking = true;
        try {
          let metroArrival: ReturnType<typeof metroEntrances.forStation> = null;
          let landing: { x: number; z: number } | undefined;
          const cellSize = fullCityTileIndex?.cellSizeM ?? 2000;
          const key = `${Math.floor(destination.x / cellSize)},${Math.floor(destination.z / cellSize)}`;
          const destinationCity = fullCityTileIndex?.cells.includes(key) ? await loadFullCityTile(key).catch(() => null) : null;
          if (kind === "metro" && metroAccess) {
            const name = stationName(destination.name, metroAccess);
            metroArrival = metroEntrances.forStation(name, destination.x, destination.z, railPlan?.toLine, destinationCity ?? undefined);
            if (!metroArrival) {
              setHud((h) => ({ ...h, toast: `${destination.name}的出站位置暂不可用，请重试或选择邻站` }));
              return false;
            }
          } else {
            landing = findPassengerLanding(destination, destinationCity ?? renderCity, false);
            if (!landing) {
              setHud((h) => ({ ...h, toast: `${destination.name}附近暂时找不到可步行的下客点` }));
              return false;
            }
          }
          const model = await preparePassengerModel(kind);
          const stillAtGate = interiors.airportBoardingStatus()?.stage === "aboard";
          const stillInMetro = interiors.current?.transit === "metro";
          if (!model || cancelled || vehicle.driving || (kind === "plane" && !stillAtGate) ||
            (needsPlatform && !onDeparturePlatform()) ||
            (kind === "ferry" && !atFerryDock()) ||
            (interiors.inside && !(kind === "plane" && stillAtGate) && !(kind === "metro" && stillInMetro)) ||
            !ledger.debit(fare)) return false;
          if (interiors.inside) {
            const exit = interiors.exit();
            if (exit) respawnPlayer(exit.x, exit.z);
            if (kind === "plane") interiors.resetAirport();
          }
          const altitudes = railPlan?.altitudes ?? (kind === "plane" ? stops.map((stop) => stop.altitude ?? 0) : undefined);
          const stationNames = kind === "metro" ? [stops[0]!.name, destination.name] as const : undefined;
          const ride = createPassengerTrip({ kind, scene, path, model, altitudes, stationNames, startAboard: needsPlatform, peopleRig: altRig });
          passenger = { ride, destination, kind, metroArrival, landing, arrive };
          passengerProgress = -1;
          passengerActive.current = true;
          changeContinuousForward(false);
          body?.setMounted?.(true);
          character?.setActorVisible(false);
          wakeSound();
          setPassengerStatus({ kind, destination: destination.name, progress: 0 });
          setHud((h) => ({ ...h, money: ledger.money, toast: `已乘${TRIP_LABELS[kind]} · ¥${fare}` }));
          return true;
        } catch (error) {
          console.warn("[world2] 乘车资源加载失败", error);
          setHud((h) => ({ ...h, toast: "乘车资源暂未加载，请重试" }));
          return false;
        } finally { booking = false; }
      };
      g.queueBus = (from, to) => {
        if (!from.pullIn || !to.pullIn || !body || pendingBus || booking || passenger || interiors.inside || vehicle.driving ||
          Math.hypot(body.position().x - from.x, body.position().z - from.z) > 13) return false;
        const path = taxiPath(renderCity.roads, { ...from.pullIn, name: from.name }, { ...to.pullIn, name: to.name });
        if (path.length < 2) {
          setHud((h) => ({ ...h, toast: "这一站暂无可用的接驳路线" }));
          return false;
        }
        if (ledger.money < 2) {
          setHud((h) => ({ ...h, toast: "公交 ¥2，余额不足" }));
          return false;
        }
        setWaypoint(null);
        pendingBus = { from, to, path, boarding: createBusBoarding(scene, from, altRig, scene2.groundHeightAt) };
        return true;
      };
      g.boardBus = (player) => {
        if (!pendingBus?.boarding.canBoard(player) || booking || passenger || vehicle.driving || interiors.inside) return false;
        const trip = pendingBus;
        void departPassenger("bus", [trip.from, trip.to], 2, undefined, trip.path).then((started) => {
          if (!started || pendingBus !== trip) return;
          trip.boarding.dispose();
          pendingBus = null;
        });
        return true;
      };
      g.startPassenger = async (kind, stops, fare, arrive) => {
        if (kind !== "metro" || !metroAccess) return departPassenger(kind, stops, fare, arrive);
        if (pendingMetro || booking || passenger || vehicle.driving || stops.length < 2 ||
          !body || interiors.current?.station !== stationName(stops[0]!.name, metroAccess) || !interiors.metroGateOpen ||
          interiors.metroZone(body.position()) !== "platform") return false;
        if (stops.some((stop) => !metroAccess.stations[stationName(stop.name, metroAccess)])) {
          setHud((h) => ({ ...h, toast: "这段线路需要额外接驳，请先选择本地轨道站点" }));
          return false;
        }
        const current = interiors.current.metroLine;
        const plan = metroTrackPlan(metroAccess, stops, regionId !== "sz" ? current : undefined);
        const rail = plan.fromLine;
        if (regionId !== "sz" && !plan.matchedLine) {
          setHud((h) => ({ ...h, toast: "这段行程需在站厅换乘对应线路" }));
          return false;
        }
        if (rail && current && rail !== current && (rail === "有轨电车" || current === "有轨电车" || rail === "云巴" || current === "云巴")) {
          setHud((h) => ({ ...h, toast: "请出站后前往对应线路的站台，再购票乘车" }));
          return false;
        }
        if (ledger.money < fare) {
          setHud((h) => ({ ...h, toast: `行程费用 ¥${fare}，余额不足` }));
          return false;
        }
        if (!interiors.beginMetroBoarding()) return false;
        pendingMetro = { stops, fare, arrive };
        setMetroQueueDestination(stops.at(-1)!.name);
        return true;
      };
      g.skipPassenger = finishPassenger;
      let shorelineCheckAt = 0;
      let lastShorePosition: { x: number; z: number } | null = null;
      let waitingFerry: THREE.Group | null = null;
      const releaseWaitingFerry = () => {
        if (!waitingFerry) return;
        waitingFerry.removeFromParent();
        const geometries = new Set<THREE.BufferGeometry>();
        const materials = new Set<THREE.Material>();
        waitingFerry.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) return;
          geometries.add(object.geometry);
          for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
        });
        geometries.forEach((geometry) => geometry.dispose());
        materials.forEach((material) => material.dispose());
        waitingFerry = null;
      };
      let presenceInFlight = false;
      const setRemoteRide = (id: string, remote: RemoteAvatar, vehicleName: string | null) => {
        if (remote.vehicleName === vehicleName) return;
        remote.vehicleName = vehicleName;
        const token = ++remote.vehicleToken;
        if (remote.vehicleModel) {
          remote.vehicleModel.remove(remote.actor.group);
          scene.remove(remote.vehicleModel);
          remote.vehicleModel = null;
        }
        remote.actor.group.position.set(remote.x, 0, remote.z);
        remote.actor.group.rotation.y = remote.yaw;
        scene.add(remote.actor.group);
        if (!vehicleName) return;
        void createRemoteRideVisual(vehicleName).then((model) => {
          if (!model || !remoteAvatars.has(id) || remote.vehicleToken !== token || remote.vehicleName !== vehicleName) return;
          scene.remove(remote.actor.group);
          remote.vehicleModel = model;
          model.position.set(remote.x, 0, remote.z);
          model.rotation.y = -remote.yaw;
          model.add(remote.actor.group);
          remote.actor.group.position.set(0, 0.45, 0);
          remote.actor.group.rotation.y = Math.PI / 2;
          remote.actor.setState("sit");
          scene.add(model);
        });
      };
      const heartbeatPresence = async () => {
        if (!multiplayerReady || presenceInFlight || cancelled || !body) return;
        presenceInFlight = true;
        const pose = interiors.streetExit() ?? (vehicle.driving ? vehicle.body.position() : body.position());
        try {
          const result = await api.world2Heartbeat({
            playerId: playerIdentity.playerId,
            region: regionId,
            x: pose.x,
            z: pose.z,
            yaw: vehicle.driving ? vehicle.body.heading() : actor?.group.rotation.y ?? scene2.getCameraYaw(),
            vehicle: vehicle.driving ? vehicle.vehicleName : null,
          });
          if (!result.ok) return;
          const seen = new Set<string>();
          const now = performance.now();
          for (const peer of result.players) {
            seen.add(peer.id);
            let remote = remoteAvatars.get(peer.id);
            if (!remote) {
              const remoteActor = rig.createActor({ faceSeed: peer.id, shirt: peer.color, pants: 0x3a3f4a });
              remoteActor.group.position.set(peer.x, 0, peer.z);
              scene.add(remoteActor.group);
              remote = {
                actor: remoteActor, x: peer.x, z: peer.z, targetX: peer.x, targetZ: peer.z,
                yaw: peer.yaw, walkingUntil: now, state: "idle", vehicleName: null, vehicleModel: null, vehicleToken: 0,
              };
              remoteAvatars.set(peer.id, remote);
            } else {
              if (Math.hypot(peer.x - remote.targetX, peer.z - remote.targetZ) > 0.45) remote.walkingUntil = now + 3_200;
              remote.targetX = peer.x;
              remote.targetZ = peer.z;
              remote.yaw = peer.yaw;
            }
            setRemoteRide(peer.id, remote, peer.vehicle);
          }
          for (const [id, remote] of remoteAvatars) {
            if (seen.has(id)) continue;
            remote.vehicleModel?.remove(remote.actor.group);
            if (remote.vehicleModel) scene.remove(remote.vehicleModel);
            scene.remove(remote.actor.group);
            remote.actor.dispose();
            remoteAvatars.delete(id);
          }
          setHud((h) => h.nearbyPlayers === seen.size ? h : { ...h, nearbyPlayers: seen.size });
        } catch (error) {
          console.warn("[world2] 玩家位置同步失败", error);
        } finally {
          presenceInFlight = false;
        }
      };
      presenceTimer = window.setInterval(() => { void heartbeatPresence(); }, 2_500);
      void heartbeatPresence();

      let sceneHour = initialSave.timeOfDay ?? 16.5;
      let rainActive = false;
      let timeLapseEnabled = false;
      const toggleMap = () => {
        if (!interiors.inside) setCameraMode(cameraMode === "street" ? "map" : "street");
      };
      const setSceneHour = (hour: number) => {
        sceneHour = ((hour % 24) + 24) % 24;
        scene2.setTimeOfDay(sceneHour);
        setNightView(sceneHour >= 18 || sceneHour < 6);
        setSoundWorld({ playerFootsteps: true, scene: sceneHour >= 18 || sceneHour < 6 ? "night" : "day", minute: Math.round(sceneHour * 60), day: legacyDayNumber(), month: 11, place: "street", travel: "still", storm: rainActive, karaoke: false });
        setHud((h) => ({ ...h, toast: sceneHour >= 18 || sceneHour < 6 ? "夜幕降临 · 商铺灯光亮起" : "白昼 · 城市恢复日光" }));
      };
      const toggleDay = () => setSceneHour(sceneHour < 18 ? 21 : 12);
      timePresetRef.current = setSceneHour;
      realTimeRef.current = () => {
        const now = new Date();
        const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
        const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 12);
        const minute = Number(parts.find((part) => part.type === "minute")?.value ?? 0);
        setSceneHour(hour + minute / 60);
        setHud((h) => ({ ...h, toast: "天色已同步到北京时间" }));
      };
      timeLapseRef.current = () => {
        timeLapseEnabled = !timeLapseEnabled;
        scene2.setTimeScale(timeLapseEnabled ? 144 : 1);
        setTimeLapseView(timeLapseEnabled);
        setHud((h) => ({ ...h, toast: timeLapseEnabled ? "延时摄影开启 · 一昼夜约 30 秒" : "延时摄影关闭 · 恢复正常昼夜速度" }));
      };
      const toggleWeather = () => {
        rainActive = !rainActive;
        scene2.setRain(rainActive);
        market?.setRain(rainActive);
        setRainView(rainActive);
        setSoundWorld({ playerFootsteps: true, scene: rainActive ? "rain" : sceneHour >= 18 ? "night" : "day", minute: Math.round(sceneHour * 60), day: 1, month: 11, place: "street", travel: "still", storm: rainActive, karaoke: false });
        setHud((h) => ({ ...h, toast: rainActive ? "天气变化 · 开始下雨" : "雨停了" }));
      };
      mapToggleRef.current = toggleMap;
      dayToggleRef.current = toggleDay;
      weatherToggleRef.current = toggleWeather;
      setNightView(sceneHour >= 18);
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.isTrusted && !e.repeat) wakeSound();
        if (atlasVisible.current || (e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [contenteditable=true]"))) return;
        if (e.key.toLowerCase() === "f") document.querySelector<HTMLInputElement>(`input[aria-label="${railServiceCopy(railService(regionId)).search}"]`)?.focus();
        if (e.key.toLowerCase() === "u") undergroundToggleRef.current();
        if (e.key.toLowerCase() === "v") openAtlas();
        if (e.key.toLowerCase() === "n") toggleDay();
        if (e.key.toLowerCase() === "r") toggleWeather();
      };
      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("pointerdown", wakeSound);

      let last = performance.now();
      let outdoorX = 0;
      let outdoorZ = 0;
      let hudAcc = 1;
      let perfAcc = 0;
      let audioMinute = Math.floor(scene2.getTimeOfDay() * 60);
      let audioTravel: "still" | "walk" = "still";
      let audioPlace: "street" | "indoor" = "street";
      let audioProbe = { x: anchors.playerSpawn.x, z: anchors.playerSpawn.z };
      let audioProbeAcc = 0;
      let lastPhaseMs: Record<string, number> = {};
      const phaseMaxMs: Record<string, number> = {};
      let nextShellCheck = 0;
      const recoverTrappedPlayer = (position: Vec3Like) => {
        const foot = position.y - PLAYER_HEIGHT / 2;
        const building = buildingAt(streetBuildings(), { ...position, y: foot + 0.12 });
        if (!building || !shouldRecoverFromShell(building, position.x, position.z)) return false;
        for (const point of outsideBuildingCandidates(building, position, [0.8, 1.8, 4, 8])) {
          const floor = outdoorExitFloor(point.x, point.z, 0);
          if (floor === null) continue;
          respawnPlayer(point.x, point.z, floor);
          setHud((h) => ({ ...h, toast: "已回到楼外，可从正门进入" }));
          return true;
        }
        return false;
      };
      const frame = (nowMs: number) => {
        const frameBody = body;
        const frameCharacter = character;
        if (cancelled || !frameBody || !frameCharacter) return;
        if (document.hidden) return;
        if (atlasVisible.current && cameraMode !== "map") {
          last = nowMs;
          raf = requestAnimationFrame(frame);
          return;
        }
        const frameIntervalMs = nowMs - last;
        const dt = Math.min(0.05, Math.max(0.001, frameIntervalMs / 1000));
        last = nowMs;
        const phaseMs: Record<string, number> = {};
        const timed = <T,>(name: string, run: () => T): T => {
          const start = performance.now();
          const result = run();
          const elapsed = performance.now() - start;
          phaseMs[name] = Math.max(phaseMs[name] ?? 0, elapsed);
          phaseMaxMs[name] = Math.max(phaseMaxMs[name] ?? 0, elapsed);
          if (elapsed >= 25) {
            const debugWindow = window as Window & { __world2SlowPhases?: Array<{ name: string; elapsedMs: number; at: number }> };
            const rows = debugWindow.__world2SlowPhases ??= [];
            rows.push({ name, elapsedMs: elapsed, at: performance.now() });
            if (rows.length > 40) rows.splice(0, rows.length - 40);
          }
          return result;
        };
        timed("phys", () => {
          if (!interiors.inside && !passenger) {
            const p = frameBody.position();
            scene2.updateStreetGround(vehicle.driving ? vehicle.body.position() : p, renderCity);
            const streetFocus = vehicle.driving ? vehicle.body.position() : p;
            elevatedRoads.update(streetFocus.x, streetFocus.z, true);
            if (!vehicle.driving) frameBody.clearTerrain(scene2.groundHeightAt(p.x, p.z));
          }
          groundTiles.update(interiors.inside ? fullDetailFocus : frameBody.position(), vehicle.body.position());
          w.step(dt);
        });
        const driving = vehicle.driving;
        if (!driving && !passenger && !interiors.inside && nowMs >= nextShellCheck) {
          nextShellCheck = nowMs + 180;
          if (recoverTrappedPlayer(frameBody.position())) {
            raf = requestAnimationFrame(frame);
            return;
          }
        }
        timed("player", () => {
          if (driving) {
            vehicle.update(dt);
            // Keep the character's seated riding clip advancing while the
            // vehicle owns movement; CharacterController.update() would
            // overwrite the mounted local pose with the world-space player
            // position, so update the actor mixer directly here.
            const contacts = vehicle.riderContactPoints();
            actor?.setBikePedaling(
              contacts ? 1 : 0,
              vehicle.vehicleName,
              contacts,
            );
            actor?.update(dt, vehicle.alignRiderToSeat);
          }
          else {
            actor?.setBikePedaling(0);
            frameCharacter.update(dt, needs.speedMultiplier * navSpeedRef.current);
            vehicle.update(dt); // parked car: mesh sync only
          }
        });
        // Drive the rendered camera from the same fixed-step interpolation as
        // the player/vehicle mesh. Using raw Rapier positions here made the
        // camera advance in 60 Hz jumps while the renderer ran at a different
        // cadence, which reads as severe whole-screen shake during movement.
        // Gameplay, collision and authoritative positions still use position().
        const rider = passenger?.ride.update(dt);
        if (rider && passenger) {
          scene2.setPassengerCamera(rider);
          const progress = Math.floor(rider.progress * 20);
          if (progress !== passengerProgress) {
            passengerProgress = progress;
            setPassengerStatus({ kind: passenger.kind, destination: passenger.destination.name, progress: progress * 5 });
          }
          if (rider.done) {
            // Arrival replaces the mounted capsule. Finish this frame before
            // shoreline, collision and camera code can read the freed body.
            finishPassenger();
            raf = requestAnimationFrame(frame);
            return;
          }
        }
        const focus = rider?.position ?? (driving
          ? (vehicle.body.renderPosition?.() ?? vehicle.body.position())
          : (frameBody.renderPosition?.() ?? frameBody.position()));
        const aerialView = Boolean(passenger && (passenger.kind === "plane" || passenger.kind === "helicopter") && focus.y > 70);
        const tunnelView = rider?.tunnel === true;
        const ferryWaiting = ferryQueueRef.current;
        const dock = ferryWaiting && hubs.ferry?.stops[ferryWaiting.from];
        if (dock && ferryWaiting.ready && !interiors.inside && !passenger && Math.hypot(focus.x - dock.x, focus.z - dock.z) < 160) {
          if (!waitingFerry) {
            waitingFerry = makeCoastalFerry();
            waitingFerry.name = "已靠泊客船";
            const wake = waitingFerry.getObjectByName("客船尾流");
            if (wake) wake.visible = false;
            scene.add(waitingFerry);
          }
          const [x, z] = dock.berth;
          const [nextX, nextZ] = ferryPathFrom(hubs.ferry!, ferryWaiting.from)[1]!;
          waitingFerry.position.set(x, 0.028 + Math.sin(performance.now() / 900) * 0.08, z);
          waitingFerry.rotation.y = Math.atan2(nextX - x, nextZ - z);
        } else releaseWaitingFerry();
        if (coastData && !passenger && !interiors.inside && !driving && performance.now() >= shorelineCheckAt) {
          shorelineCheckAt = performance.now() + 210;
          const position = frameBody.position();
          if (!isCoastalWater(coastData, position.x, position.z)) lastShorePosition = position;
          else if (position.y < 1.30) {
            const previous = lastShorePosition && Math.hypot(lastShorePosition.x - position.x, lastShorePosition.z - position.z) < 18
              ? lastShorePosition : nearestCoastalLand(coastData, position.x, position.z);
            if (previous) {
              respawnPlayer(previous.x, previous.z);
              setHud((h) => ({ ...h, toast: "已回到岸边 · 海上出行请到客运码头" }));
            }
          }
        }
        if (!interiors.inside) fullDetailFocus = focus;
        if (!passenger && !interiors.inside && Math.hypot(focus.x - lastDynamicColliderFocus.x, focus.z - lastDynamicColliderFocus.z) > DYNAMIC_BUILDING_COLLISION_REFRESH_M) {
          timed("colliders", () => refreshFullDetailColliders(fullDetailFocus));
        }
        if (!passenger && !interiors.inside && fullCityTileIndex && Math.hypot(focus.x - lastRoadNavFocus.x, focus.z - lastRoadNavFocus.z) > 520) {
          timed("nav", () => roadNav?.setRoadsProgressive(renderCity.roads, { ...fullDetailFocus, y: 0 }, renderCity.buildings, renderCity.fixtures));
          lastRoadNavFocus = { x: focus.x, z: focus.z };
        }
        if (!passenger && !interiors.inside && fullCityTileIndex && Math.hypot(focus.x - lastNpcRoadFocus.x, focus.z - lastNpcRoadFocus.z) > 520) {
          timed("npcNav", () => npcs.setLocalRoads(renderCity.roads, { ...fullDetailFocus, y: 0 }, renderCity.fixtures));
          lastNpcRoadFocus = { x: focus.x, z: focus.z };
        }
        if (!interiors.inside) {
          outdoorX = focus.x;
          outdoorZ = focus.z;
        }
        setLivePose(outdoorX, outdoorZ, scene2.getCameraYaw());
        for (const remote of remoteAvatars.values()) {
          const blend = 1 - Math.exp(-dt * 5.5);
          remote.x += (remote.targetX - remote.x) * blend;
          remote.z += (remote.targetZ - remote.z) * blend;
          if (remote.vehicleModel) {
            remote.vehicleModel.position.set(remote.x, 0, remote.z);
            remote.vehicleModel.rotation.y = -remote.yaw;
          } else {
            remote.actor.group.position.set(remote.x, 0, remote.z);
            remote.actor.setFacing(remote.yaw);
          }
          const nextState = remote.vehicleModel ? "sit" : performance.now() < remote.walkingUntil ? "walk" : "idle";
          if (remote.state !== nextState) {
            remote.state = nextState;
            remote.actor.setState(nextState);
          }
          remote.actor.update(dt);
        }
        timed("npcs", () => { if (interiors.inside) interiors.update(dt, body?.position()); else npcs.update(dt); });
        const airportBoarding = interiors.airportBoardingStatus();
        if (pendingBus) {
          if (interiors.inside || Math.hypot(focus.x - pendingBus.from.x, focus.z - pendingBus.from.z) > 85) {
            pendingBus.boarding.dispose();
            pendingBus = null;
          } else pendingBus.boarding.update(dt);
        }
        if (flightHome && airportBoarding?.stage === "aboard" && !booking) {
          void departPassenger("plane", flightPath, 180).then((started) => {
            if (started || cancelled) return;
            const gate = interiors.resetAirportBoarding();
            if (gate) respawnPlayer(gate.x, gate.z, gate.y);
          });
        }
        const metroBoarding = interiors.metroBoardingStatus();
        if (metroBoarding?.stage !== previousMetroStage) {
          if (metroBoarding?.stage === "boarding") sfx("chime");
          previousMetroStage = metroBoarding?.stage;
        }
        if (pendingMetro && !metroBoarding) {
          pendingMetro = null;
          setMetroQueueDestination(null);
        } else if (pendingMetro && metroBoarding?.stage === "departed") {
          const trip = pendingMetro;
          pendingMetro = null;
          void departPassenger("metro", trip.stops, trip.fare, trip.arrive).then((started) => {
            setMetroQueueDestination(null);
            if (started || cancelled) return;
            const platform = interiors.resetMetroBoarding();
            if (platform) respawnPlayer(platform.x, platform.z, platform.y);
          });
        }
        timed("traffic", () => traffic.update(
          dt,
          focus,
          !interiors.inside && cameraMode !== "map" && !tunnelView && !aerialView,
          npcs.pedestrianPositions(),
        ));
        timed("street.total", () => {
          const hour = scene2.getTimeOfDay();
          timed("streetscape", () => streetscape.update(dt, hour, focus, cameraMode === "map", !interiors.inside));
          timed("mappedSigns", () => mappedSigns.update(focus.x, focus.z, !interiors.inside && cameraMode === "street", dt));
          amenities.update(focus.x, focus.z, hour, !interiors.inside && cameraMode === "street");
          streamedStreetBarriers?.update(focus.x, focus.z, !interiors.inside && cameraMode === "street");
          if (!airport && flightHome && !interiors.inside && Math.hypot(focus.x - flightHome.x, focus.z - flightHome.z) < 8_000) {
            airport = createBaoanAirport(scene, flightHome, hubs.airport ? [hubs.airport.runway] : undefined);
          }
          airport?.update(focus.x, focus.z, !interiors.inside && !tunnelView);
          timed("marketClock", () => market?.setTime(hour));
          timed("distantClock", () => distant.setTime(hour));
          timed("regionBackdrop", () => {
            greaterBayWorld.update(fullDetailFocus);
            aerialBackdrop?.update(fullDetailFocus);
          });
          if (!interiors.inside && !tunnelView && !aerialView) timed("cityTiles", () => fullCityTiles?.update(focus));
          timed("groundCover", () => streamedGroundCover?.update(!interiors.inside, cameraMode === "map", focus));
          timed("shenzhenBackdrop", () => shenzhen?.update(fullDetailFocus, cameraMode === "map" && scene2.getMapZoom() < 0.03, cameraMode === "street"));
        });
        timed("life", () => task.tick());
        if (job.working && interiors.current?.role !== "office") job.pause();
        timed("wildlife", () => {
          pets.update(dt, interiors.inside ? undefined : focus);
          needs.tick(dt / 180, (driving || frameCharacter.speed > 0.3), Boolean(interiors.inside));
          birds.update(dt, focus);
          waterfowl.update(dt, focus);
          insects.update(dt, focus);
          zoo.update(dt, focus);
          aerial.update(dt, focus);
          if (!interiors.inside && !aerialView && !tunnelView && streamedPropsSource &&
            Math.hypot(focus.x - streamedPropsFocus.x, focus.z - streamedPropsFocus.z) > 260) {
            streamedPropsFocus = { x: focus.x, z: focus.z };
            streamedWorldProps?.dispose();
            streamedWorldProps = createWorldProps(scene, streamedPropsSource, [], undefined, true, scene2.warmObject, w, scene2.groundHeightAt, streamedPropsFocus);
          }
          worldProps.update({ x: focus.x, z: focus.z });
          streamedWorldProps?.update({ x: focus.x, z: focus.z });
        });
        audioProbeAcc += dt;
        if (audioProbeAcc >= 0.45) {
          const moved = Math.hypot(focus.x - audioProbe.x, focus.z - audioProbe.z) > 0.28;
          const nextTravel = moved && !driving && !interiors.inside ? "walk" : "still";
          const nextPlace = interiors.inside ? "indoor" : "street";
          const nextMinute = Math.floor(scene2.getTimeOfDay() * 60);
          if (nextTravel !== audioTravel || nextPlace !== audioPlace || nextMinute !== audioMinute) {
            audioTravel = nextTravel;
            audioPlace = nextPlace;
            audioMinute = nextMinute;
            setSoundWorld({
              playerFootsteps: true,
              scene: rainActive ? "rain" : scene2.getTimeOfDay() >= 19.5 || scene2.getTimeOfDay() < 5 ? "night" : "day",
              minute: nextMinute,
              day: 1,
              month: 11,
              place: nextPlace,
              travel: nextTravel,
              storm: rainActive && !interiors.inside,
              karaoke: false,
            });
          }
          audioProbe = { x: focus.x, z: focus.z };
          audioProbeAcc = 0;
        }
        // While inside, the street streamer is skipped (interiors.ts):
        // the pocket is not street content, and re-sync on exit rebuilds
        // the street around the door.
        timed("chunks", () => {
          if (!interiors.inside && streamer && !tunnelView && !aerialView) streamer.update({ x: focus.x, z: focus.z });
          if (passenger) scene2.updateStreetGround(focus, renderCity);
          greaterBayWorld.setStreetCoverage(focus, !interiors.inside ? streamer : null);
          aerialBackdrop?.setStreetCoverage(focus, streamer);
          metroEntrances.update(focus.x, focus.z, cameraMode === "street" && !interiors.inside);
        });
        // One game hour takes three real minutes. Keep the sun, ambient
        // audio and office shift on the same clock so work can progress
        // while the player remains inside the office.
        timed("render", () => scene2.update(dt, focus, frameIntervalMs, interiors.inside, driving || !!passenger || frameCharacter.moving));
        sceneHour = scene2.getTimeOfDay();
        hourRef.current = sceneHour;
        const shiftResult = job.update(dt, interiors.current?.role === "office");
        hudAcc += dt;
        if (hudAcc >= 0.15) {
          hudAcc = 0;
          mapZoomRef.current = scene2.getMapZoom();
          const streetName = interiors.inside ? null : nearbyStreetName(renderCity.roads, focus.x, focus.z);
          setHud((h) => ({
            ...h,
            money: ledger.money,
            streetName,
            metroEntry: !interiors.inside && !driving && !passenger ? metroEntrances.nearest(focus.x, focus.z) : null,
            till: shop.till,
            objective: task.objective(),
            timeLeftMs: task.timeLeftMs(),
            taskState: task.state,
            prompt: computePrompt(g, body!.position(), shopDoor, officeDoor, realPlaces, cityVisits),
            card: computeCard(g, body!.position(), shopDoor, officeDoor, realPlaces, cityVisits),
            driving,
            speedKmh: driving ? vehicle.body.speedKmh() : 0,
            inside: interiors.current?.name ?? null,
            rigKind: rig.kind,
            meshKind: vehicle.meshKind,
            vehicleName: vehicle.vehicleName,
            insideRole: interiors.current?.role ?? null,
            airportSpot: interiors.nearbyAirportService(body!.position()),
            airportBoarding,
            metroHall: interiors.current?.station ?? null,
            metroZone: interiors.metroZone(body!.position()),
            metroGateOpen: interiors.metroGateOpen,
            metroBoarding,
            metroLift: !metroLiftBusy.current ? interiors.metroLiftAt(body!.position()) : null,
            busWaiting: pendingBus ? { ...pendingBus.boarding.status(), destination: pendingBus.to.name,
              canBoard: pendingBus.boarding.canBoard(body!.position()) } : null,
            jobWorking: job.working,
            jobProgressHours: job.progressHours,
            jobShifts: job.completedShifts,
            hunger: needs.hunger,
            energy: needs.energy,
            mood: needs.mood,
            ...(shiftResult.completed ? { toast: shiftResult.pay ? `下班了 · 工资 +¥${shiftResult.pay}` : "班次完成 · 正在结算工资" } : {}),
          }));
        }
        perfAcc += dt;
        if (perfAcc >= 0.25) {
          perfAcc = 0;
          lastPhaseMs = { ...phaseMaxMs };
          for (const key of Object.keys(phaseMaxMs)) delete phaseMaxMs[key];
          const chunkStats = streamer?.stats();
          const frameStats = scene2.stats();
          if (streetFpsRef.current) streetFpsRef.current.value = Math.round(frameStats.fps) + " FPS";
          if (atlasFpsRef.current) atlasFpsRef.current.value = Math.round(frameStats.fps) + " FPS";
          perfHud.sample({
            ...frameStats, phaseMs: lastPhaseMs,
            ...(import.meta.env.DEV ? {
              debugPosition: body?.position() ?? null,
              streamQueued: chunkStats?.queued ?? 0,
              streamTotal: chunkStats?.total ?? 0,
            } : {}),
            maxChunkStepMs: chunkStats?.maxChunkStepMs ?? 0,
            maxChunkStepIndex: chunkStats?.maxChunkStepIndex ?? -1,
          });
        }
        raf = requestAnimationFrame(frame);
      };
      const onVisibilityChange = () => {
        cancelAnimationFrame(raf);
        if (!document.hidden && !cancelled) {
          // Resume with a fresh clock; time spent in another tab is not a
          // simulation step or a rendering-performance sample.
          last = performance.now();
          raf = requestAnimationFrame(frame);
        }
      };
      document.addEventListener("visibilitychange", onVisibilityChange);
      if (!document.hidden) raf = requestAnimationFrame(frame);

      // Dev handle, same spirit as 1.0's window.__chunks.
      (window as unknown as { __world2?: unknown }).__world2 = {
        ...(import.meta.env.DEV ? { debugScene: scene, cameraYaw: scene2.getCameraYaw, doors: () => enterables.map((def) => ({ id: def.id, name: def.name, role: def.role, door: def.door, normal: def.normal })) } : {}),
        stats: () => ({
          ...scene2.stats(),
          phaseMs: lastPhaseMs,
          fullTileApply: lastFullTileApplyProfile,
          chunkStream: streamer?.stats() ?? null,
          roadNavBuildMaxBatchMs: roadNav?.maxRebuildBatchMs ?? 0,
          worldPropsBuildMaxBatchMs: worldProps.buildMaxBatchMs + (streamedWorldProps?.buildMaxBatchMs ?? 0),
          groundCoverBuildMaxBatchMs: streamedGroundCover?.buildMaxBatchMs ?? 0,
          indoorAssets: interiors.assetStats,
          money: ledger.money,
          till: shop.till,
          task: task.state,
          transport: {
            driving: vehicle.driving,
            vehicle: vehicle.vehicleName,
            vehiclePosition: vehicle.body.position(),
            playerPosition: body?.position() ?? null,
            distanceToVehicle: body ? vehicle.nearestDistance(body.position()) : null,
          },
          mapContent: {
            regionWorld: greaterBayWorld.stats(),
            aerialBackdrop: aerialBackdrop?.stats() ?? null,
            buildings: city.buildings.length,
            roads: city.roads.length,
            mappedFixtures: city.fixtures?.length ?? 0,
            greenAreas: city.greenAreas?.length ?? 0,
            foliageActors: worldProps.count + (streamedWorldProps?.count ?? 0),
            streetscape: streetscape.stats,
            amenities: amenities.count,
            elevatedRoads: elevatedRoads.count,
            undergroundFeatures: undergroundLayer.count,
            traffic: traffic.stats,
            aircraft: aerial.count,
            waterfowl: waterfowl.count,
            butterflies: insects.count,
          },
        }),
      };

      cleanupRef.current = () => {
        passenger?.ride.dispose();
        releaseWaitingFerry();
        pendingBus?.boarding.dispose();
        window.clearTimeout(liftTimer);
        metroLiftBusy.current = false;
        passengerActive.current = false;
        persist();
        window.clearInterval(saveTimer);
        window.clearInterval(presenceTimer);
        window.removeEventListener("pagehide", onPageHide);
        window.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("pointerdown", wakeSound);
        document.removeEventListener("visibilitychange", onVisibilityChange);
        undergroundToggleRef.current = () => {};
        cancelAnimationFrame(raf);
        fullTileApplyGeneration++;
        if (fullTileApplyRaf) cancelAnimationFrame(fullTileApplyRaf);
        character?.dispose();
        vehicle.dispose();
        traffic.dispose();
        roadNav?.dispose();
        aerial.dispose();
        waterfowl.dispose();
        insects.dispose();
        zoo.dispose();
        streetscape.dispose();
        mappedSigns.dispose();
        amenities.dispose();
        airport?.dispose();
        elevatedRoads.dispose();
        streamedGroundCover?.dispose();
        streamedStreetBarriers?.dispose();
        worldProps.dispose();
        streamedWorldProps?.dispose();
        npcs.dispose();
        pets.dispose();
        birds.dispose();
        interiors.dispose();
        market?.dispose();
        metroEntrances.dispose();
        placeSigns.dispose();
        distant.dispose();
        shenzhen?.dispose();
        fullCityTiles?.dispose();
        undergroundLayer.dispose();
        actor?.dispose();
        for (const remote of remoteAvatars.values()) {
          remote.vehicleModel?.remove(remote.actor.group);
          if (remote.vehicleModel) scene.remove(remote.vehicleModel);
          scene.remove(remote.actor.group);
          remote.actor.dispose();
        }
        remoteAvatars.clear();
        perfHud.dispose();
        perfToggleRef.current = () => {};
        streamer?.dispose();
        onAerialViewChange(false);
        disposeBuildingMaterials(materials);
        scene2.dispose();
        greaterBayWorld.dispose();
        w.dispose();
      };
    };
    void boot().catch((error: unknown) => {
      console.error("[world2] boot failed", error);
      if (cancelled) return;
      const message = error instanceof Error ? error.message : String(error);
      setHud((h) => ({
        ...h,
        objective: "场景启动失败",
        toast: message.slice(0, 180),
      }));
    });

    return () => {
      cancelled = true;
      persist();
      window.clearInterval(saveTimer);
      window.removeEventListener("pagehide", onPageHide);
      cancelAnimationFrame(raf);
      cleanupRef.current();
      gameRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onTalkAction = (action: ChatAction) => {
    const game = gameRef.current;
    if (!game?.npcs || !talk) return;
    const res = game.npcs.talk(talk.npc.id, action);
    if (!res) return;
    speakNpcLine(game.npcs, talk.npc.id, res.reply);
    const def = CHAT_ACTIONS.find((a) => a.id === action);
    setTalk((t) =>
      t
        ? {
            ...t,
            lines: [
              ...t.lines,
              { who: "你", text: def?.playerLine ?? "" },
              { who: t.npc.name, text: res.reply },
            ],
          }
        : t,
    );
  };

  const onBuy = (itemId: string) => {
    const game = gameRef.current;
    if (!game) return;
    void game.shop.buyOnline(itemId).then((r) => {
      if (r.ok) { game.needs.eat(); setDailyMissions(markDailyMission("meal")); }
      setHud((h) => ({ ...h, money: game.ledger.money, hunger: game.needs.hunger, energy: game.needs.energy, mood: game.needs.mood, toast: r.ok ? `吃了店里的甜品，花了 ¥${r.price} · 饱腹 +34` : (r.error ?? "买失败") }));
      setShopTick((t) => t + 1);
    }).catch((error: unknown) => {
      console.warn("[world2] 商店购买处理失败", error);
      setHud((h) => ({ ...h, toast: "购买处理失败，请重试" }));
    });
  };

  const recordLegacyAtlasVisit = async (placeName: string): Promise<{ atlasNew: boolean; verifiedPlace: string; alreadyVisited: boolean } | null> => {
    try {
      const receipt = await api.world2VisitPlace({ playerId: localPlayerIdentity().playerId, region: regionId });
      if (!receipt.ok) {
        setHud((h) => ({ ...h, toast: receipt.error ?? "到访核验失败，请走近景点后再试" }));
        return null;
      }
      setDailyMissions(markDailyMission("scenic"));
      const verifiedPlace = receipt.placeName ?? "已核验景点";
      const alreadyVisited = receipt.alreadyVisited === true;
      const atlasNew = false;
      if (regionId !== cityId) return { atlasNew, verifiedPlace, alreadyVisited };
      const normalize = (value: string) => value.replace(/[\s·市区县]/g, "").replace(/^(深圳|惠州|香港)/, "");
      const target = normalize(placeName);
      const verifiedTarget = normalize(verifiedPlace);
      const location = getLocations(cityId).find((item) =>
        (normalize(item.name) === target || normalize(item.short) === target) &&
        (normalize(item.name) === verifiedTarget || normalize(item.short) === verifiedTarget || target === verifiedTarget),
      );
      if (!location) return { atlasNew, verifiedPlace, alreadyVisited };
      const meta = loadMeta();
      const key = `${cityId}:${location.id}`;
      if (meta.atlas.includes(key)) return { atlasNew, verifiedPlace, alreadyVisited };
      meta.atlas = [...meta.atlas, key];
      bump(meta, "places", 1);
      checkAchievements(meta, { totalStations: new Set(metroLinesForCity(cityId).flatMap((line) => line.stations.map((station) => station.name).filter((name) => !name.endsWith("方向")))).size, totalPlaces: getLocations(cityId).length });
      saveMeta(meta);
      setLegacyStoreRefresh((value) => value + 1);
      return { atlasNew: true, verifiedPlace, alreadyVisited };
    } catch (error) {
      setHud((h) => ({ ...h, toast: error instanceof Error ? `到访核验失败：${error.message}` : "服务端暂时无法核验到访" }));
      return null;
    }
  };

  const onVisitPlace = async (spot: RealPlace) => {
    const game = gameRef.current;
    if (!game) return;
    if (spot.cost > 0 && game.ledger.money < spot.cost) {
      setHud((h) => ({ ...h, toast: "钱不够" }));
      return;
    }
    const visitReceipt = await recordLegacyAtlasVisit(spot.name);
    if (visitReceipt === null) return;
    const paid = visitPlace(game.ledger, spot);
    if (!paid.ok) {
      setHud((h) => ({ ...h, toast: paid.error ?? "去不成" }));
      return;
    }
    const reward = visitReward(spot, hourRef.current);
    game.needs.enjoy(0, reward.mood);
    const done = spot.cost > 0 ? `${spot.action} · ¥${spot.cost}` : spot.action;
    const visitNote = visitReceipt.alreadyVisited ? "今日景点已打卡" : `服务端已核验：${visitReceipt.verifiedPlace}`;
    setHud((h) => ({
      ...h,
      money: game.ledger.money,
      mood: game.needs.mood,
      toast: `${reward.note ? `${done}。${reward.note}` : done} · ${visitNote}${visitReceipt.atlasNew ? " · 图鉴已记录" : ""}`,
    }));
    setPlaceSpot(null);
  };

  const syncNeeds = (toast: string) => {
    const game = gameRef.current;
    if (!game) return;
    setHud((h) => ({
      ...h,
      money: game.ledger.money,
      hunger: game.needs.hunger,
      energy: game.needs.energy,
      mood: game.needs.mood,
      toast,
    }));
  };

  const onIntercityTravel = (destination: (typeof INTERCITY_DESTINATIONS)[number]) => {
    const game = gameRef.current;
    if (cityTransitionRef.current) return;
    const showError = (message: string) => {
      setCityTransitError(message);
      setCityTransitOpen(true);
    };
    if (!game?.character) {
      showError("街景仍在加载，加载完成后可购票");
      return;
    }
    setCityTransitError(null);
    if (destination.id === regionId) {
      setCityTransitOpen(false);
      locateMapPlace({ name: destination.name, x: destination.x, z: destination.z });
      return;
    }
    if (game.vehicle?.driving) {
      showError("请关闭此窗口，按 E 下车后再购票");
      return;
    }
    if (passengerActive.current) {
      showError("请等当前行程结束后再购票");
      return;
    }
    if (game.ledger.money < destination.fare) {
      showError(`车票 ¥${destination.fare}，余额不足`);
      return;
    }
    setCityTransitOpen(false);
    setCityTransit(destination.name);
    cityTransitionRef.current = true;
    setHud((h) => ({ ...h, toast: `正在向服务端核验车票 · ${destination.name}` }));
    const requestId = crypto.randomUUID();
    void api.world2IntercityTravel({ playerId: localPlayerIdentity().playerId, from: regionId, to: destination.id, requestId }).then((ticket) => {
      if (!ticket.ok || !Number.isFinite(ticket.balance) || !Number.isFinite(ticket.x) || !Number.isFinite(ticket.z)) {
        cityTransitionRef.current = false;
        setCityTransit(null);
        showError(ticket.error ?? "城际行程核验失败，请重试");
        return;
      }
      game.ledger.setMoney?.(ticket.balance!);
      setHud((h) => ({ ...h, money: game.ledger.money, toast: `${destination.mode}出发 · 前往${destination.name}` }));
      const latest = loadWorld2Save();
      const homeState = { rented: game.home.rented, furniture: [...game.home.owned] };
      const shopState = { till: game.shop.till, sales: game.shop.sales };
      const jobState = { progressHours: game.job.progressHours, completedShifts: game.job.completedShifts };
      const npcMemory = game.npcs?.memories() ?? {};
      saveWorld2Save({
        city: destination.saveCity,
        region: destination.id,
        money: ticket.balance!,
        shopTill: regionId === "sz" ? game.shop.till : latest.shopTill,
        shopSales: regionId === "sz" ? game.shop.sales : latest.shopSales,
        jobProgressHours: game.job.progressHours,
        completedJobShifts: game.job.completedShifts,
        jobsByRegion: { ...latest.jobsByRegion, [regionId]: jobState },
        ...game.needs.snapshot(),
        referrals: latest.referrals ?? [],
        dailyMissions: latest.dailyMissions,
        petBonds: game.pets?.bonds() ?? {},
        npcMemories: npcMemory,
        npcMemoriesByRegion: { ...latest.npcMemoriesByRegion, [regionId]: npcMemory },
        homeRented: regionId === "sz" ? game.home.rented : latest.homeRented,
        furniture: regionId === "sz" ? [...game.home.owned] : latest.furniture,
        homesByCity: regionId === cityId ? { ...latest.homesByCity, [cityId]: homeState } : latest.homesByCity,
        shopsByCity: regionId === cityId ? { ...latest.shopsByCity, [cityId]: shopState } : latest.shopsByCity,
        homesByRegion: { ...latest.homesByRegion, [regionId]: homeState },
        shopsByRegion: { ...latest.shopsByRegion, [regionId]: shopState },
        x: ticket.x!,
        z: ticket.z!,
        timeOfDay: hourRef.current,
      });
      window.setTimeout(() => {
        window.location.hash = destination.id === "sz" ? "world2" : `world2?city=${destination.saveCity}&region=${destination.id}`;
        window.location.reload();
      }, 1300);
    }).catch((error: unknown) => {
      cityTransitionRef.current = false;
      setCityTransit(null);
      console.warn("[world2] 城际购票失败", error);
      showError("购票服务暂时无法连接，请稍后重试");
    });
  };

  const onCityAction = async (spot: WidePlace, kind: "visit" | "gig" | "shift" | "meal") => {
    const game = gameRef.current;
    if (!game) return;
    if (kind === "visit" && spot.cost > 0 && game.ledger.money < spot.cost) {
      setHud((h) => ({ ...h, toast: "钱不够" }));
      return;
    }
    const visitReceipt = kind === "visit" ? await recordLegacyAtlasVisit(spot.name) : null;
    if (kind === "visit" && visitReceipt === null) return;
    const paid = kind === "visit"
      ? playVisit(game.ledger, game.needs, spot.cost, spot.mood)
      : kind === "gig"
        ? playGig(game.ledger, game.needs)
        : kind === "shift"
          ? playShift(game.ledger, game.needs, spot.workPay, spot.workEnergy)
          : playMeal(game.ledger, game.needs, spot.eat);
    if (!paid.ok) {
      setHud((h) => ({ ...h, toast: paid.error ?? "做不成" }));
      return;
    }
    const toast = kind === "visit"
      ? (spot.cost > 0 ? `${spot.action} · ¥${spot.cost}` : spot.action)
      : kind === "gig"
        ? `${spot.gig} · ¥${GIG_PAY}`
        : kind === "shift"
          ? `${spot.workName}上一班 · ¥${spot.workPay}`
          : `吃了一顿 · ¥${MEAL_COST}`;
    syncNeeds(kind === "visit" && visitReceipt
      ? `${toast} · ${visitReceipt.alreadyVisited ? "今日景点已打卡" : `服务端已核验：${visitReceipt.verifiedPlace}`}${visitReceipt.atlasNew ? " · 图鉴已记录" : ""}`
      : toast);
    setCitySpot(null);
  };

  const locateMapPlace = (place: MapDestination) => {
    setWaypoint(place);
    setPlacesMapOpen(false);
    setSearchQuery("");
    setSearchFocus(false);
    setHud((h) => ({ ...h, toast: `已标记「${place.name}」` }));
  };

  const selectSearchResult = (place: MapDestination) => {
    locateMapPlace(place);
  };

  const onMetroHop = (hop: MetroHop) => {
    const game = gameRef.current;
    if (!game) return;
    if (game.vehicle?.driving) {
      setHud((h) => ({ ...h, toast: "先下车" }));
      return;
    }
    setMetroDestination(hop.name);
    setRailSearch("");
    setMetroMapOpen(true);
  };

  const onPassengerDestination = (kind: "taxi" | "helicopter", destination: MapDestination) => {
    const origin = { x: livePose.x, z: livePose.z, name: "上车点" };
    const km = Math.hypot(destination.x - origin.x, destination.z - origin.z) / 1000;
    const fare = kind === "taxi" ? 12 + Math.ceil(km * 2.6) : 90 + Math.ceil(km * 14);
    void gameRef.current?.startPassenger?.(kind, [origin, destination], fare).then((started) => {
      if (started) setPassengerPicker(null);
    });
  };

  const regionalRailLine = regionId !== "sz" ? gameRef.current?.interiors?.current?.metroLine : undefined;
  const regionalStationLines = gameRef.current?.regionalStationLines?.() ?? [];
  const regionalRailTrips = regionalRail && hud.metroHall && regionalRailLine
    ? regionalRailDestinations(regionalRail, hud.metroHall, regionalRailLine) : null;
  const buyRegionalRailTicket = (names: string[]) => {
    if (!regionalRail || !hud.metroHall) return;
    if (hud.metroZone !== "platform" || !hud.metroGateOpen) {
      setMetroMapOpen(false);
      setHud((h) => ({ ...h, toast: "请先过闸，再到站台购票候车" }));
      return;
    }
    const stops = names.map((name) => ({ ...regionalRail.stations[name]!, name }));
    const fare = 2 + Math.floor((stops.length - 1) / 3);
    void gameRef.current?.startPassenger?.("metro", stops, fare).then((started) => {
      if (started) setMetroMapOpen(false);
    });
  };
  const airportTerminal = airportSite
    ? { name: airportSite.name, x: airportSite.door[0], z: airportSite.door[1] }
    : regionId === "sz" ? BAOAN_TERMINAL : null;
  const nearAirportTerminal = airportTerminal && !hud.inside &&
    Math.hypot(livePose.x - airportTerminal.x, livePose.z - airportTerminal.z) < 8;
  const railCopy = railServiceCopy(railService(regionId));
  const ferryService = regionId === "sz" ? SHENZHEN_FERRY : localFerry;
  const ferryDock = ferryService ? nearestFerryDock(ferryService, livePose.x, livePose.z) : 0;
  const activeDock = ferryService?.stops[ferryDock];
  const nearbyFerryDock = activeDock && !hud.inside && !hud.driving && !passengerStatus &&
    Math.hypot(livePose.x - activeDock.x, livePose.z - activeDock.z) <= 25;
  const onFerry = () => {
    if (!activeDock) return;
    setNavOpen(false);
    if (nearbyFerryDock) setFerryPicker(ferryDock);
    else {
      setWaypoint(activeDock);
      setHud((h) => ({ ...h, toast: `已标记${activeDock.name} · 到码头可购票候船` }));
    }
  };
  const onSightseeingFlight = () => {
    if (!airportTerminal) return;
    setNavOpen(false);
    if (gameRef.current?.interiors?.current?.transit === "airport") {
      if (hud.airportSpot) setAirportService(hud.airportSpot);
      else setHud((h) => ({ ...h, toast: "请步行前往购票机、值机柜台或登机口" }));
      return;
    }
    const game = gameRef.current;
    if (!hud.driving && game?.character && game.interiors?.nearDoor(game.character.position())?.transit === "airport") {
      interactRef.current();
      return;
    }
    setWaypoint(airportTerminal);
    setHud((h) => ({ ...h, toast: `已标记${airportTerminal.name} · 到入口按 E 进入` }));
  };

  const useAirportService = (service: AirportService) => {
    const game = gameRef.current;
    const player = game?.character?.position();
    const interior = game?.interiors;
    if (!game || !player || interior?.nearbyAirportService(player) !== service) return;
    let message: string;
    if (service === "ticket") {
      if (game.ledger.money < 180) message = "观光机票 ¥180，余额不足";
      else message = interior.advanceAirport("ticket") ? "已预订观光机票，请前往值机柜台" : "已经预订过机票";
    } else if (service === "checkIn") {
      message = interior.advanceAirport("checkIn") ? "已签发登机牌 · 303 登机口，请前往安检" : "请先到购票机预订机票";
    } else if (service === "security") {
      message = interior.advanceAirport("security") ? "安检通过 · 请前往 303 登机口候机" : "请先值机领取登机牌";
    } else if (service === "gate303" || service === "gate304") {
      if (interior.airportStage !== "boarding") {
        syncNeeds("请完成购票、值机和安检后再登机");
        return;
      }
      if (service !== SIGHTSEEING_GATE) message = "观光航班在 303 登机口，请按登机牌指引前往";
      else if (game.ledger.money < 180) message = "观光机票 ¥180，余额不足";
      else message = interior.beginAirportBoarding() ? "登机牌核验通过 · 请排队等候廊桥开放" : "已核验登机牌，请在本登机口候机";
    } else if (service === "seat") {
      game.needs.rest();
      message = "在候机区休息，恢复了精力";
    } else {
      const [item, price, hunger, mood] = service === "cafe" ? ["拿铁", 28, 6, 5] as const
        : service === "snacks" ? ["机场三明治", 16, 22, 2] as const : ["免税店旅行礼盒", 58, 0, 9] as const;
      if (!game.ledger.debit(price)) {
        syncNeeds("余额不足");
        return;
      }
      game.needs.enjoy(hunger, mood);
      message = `已购买${item} · ¥${price}`;
    }
    setAirportService(null);
    syncNeeds(message);
  };

  const onCardAction = (action: HudAction) => {
    const card = hud.card;
    if (!card) return;
    if (action.id === "interact") {
      interactRef.current();
      return;
    }
    if (action.id === "detail") {
      if (card.real) setPlaceSpot(card.real);
      else if (card.city) setCitySpot(card.city);
      return;
    }
    if (action.id === "visit-real" && card.real) {
      onVisitPlace(card.real);
      return;
    }
    if (action.id === "hop" && action.name) {
      onMetroHop({ name: action.name, x: action.x ?? 0, z: action.z ?? 0 });
      return;
    }
    if (card.city && (action.id === "visit" || action.id === "gig" || action.id === "shift" || action.id === "meal")) {
      onCityAction(card.city, action.id);
    }
  };

  const onBuyFurniture = (itemId: string) => {
    const game = gameRef.current;
    if (!game) return;
    void game.home.buyOnline(itemId).then((bought) => {
      if (bought.ok) {
        if (Number.isFinite(bought.balance)) {
          game.ledger.setMoney?.(bought.balance!);
          setHud((h) => ({ ...h, money: bought.balance! }));
        }
        game.interiors?.setFurnished(game.home.owned);
      }
      setHud((h) => ({ ...h, toast: bought.ok ? `房间里多了${bought.offer?.name ?? "一件家具"}` : (bought.error ?? "买不了") }));
      setShopTick((t) => t + 1);
    }).catch((error: unknown) => {
      console.warn("[world2] 家具购买处理失败", error);
      setHud((h) => ({ ...h, toast: "家具购买处理失败，请重试" }));
    });
  };

  const onRest = () => {
    const game = gameRef.current;
    if (!game?.interiors?.inside) return;
    game.needs.rest();
    setHud((h) => ({ ...h, energy: game.needs.energy, mood: game.needs.mood, toast: "在室内坐下歇了一会 · 精力 +18" }));
  };

  const onCollect = () => {
    const game = gameRef.current;
    if (!game) return;
    const r = game.shop.collect();
    setHud((h) => ({
      ...h,
      toast: r.amount > 0 ? `收钱 ¥${r.playerShare}（合伙人分成 ¥${r.partnerShare}）` : "till 是空的",
    }));
    setShopTick((t) => t + 1);
  };

  const onAcceptTask = () => {
    const game = gameRef.current;
    if (!game) return;
    const r = game.task.accept();
    setHud((h) => ({ ...h, toast: r.ok ? "接单了，去糖水铺取件" : (r.error ?? "") }));
  };

  const onSettleTask = () => {
    const game = gameRef.current;
    if (!game) return;
    const r = game.task.settle();
    setHud((h) => ({ ...h, toast: r.ok ? `结算 +¥${game.task.reward}` : (r.error ?? "") }));
  };

  const onToggleJob = () => {
    const game = gameRef.current;
    if (!game) return;
    if (game.job.working) {
      game.job.pause();
      setHud((h) => ({ ...h, jobWorking: false, toast: "已暂停当前班次" }));
      return;
    }
    if (game.job.progressHours >= OFFICE_SHIFT_HOURS) {
      game.job.toggle();
      return;
    }
    if (game.interiors?.current?.role !== "office") {
      setHud((h) => ({ ...h, toast: `请先进入${activeOfficeLabel}` }));
      return;
    }
    if (jobStartInFlightRef.current) return;
    jobStartInFlightRef.current = true;
    const player = localPlayerIdentity();
    void api.world2StartOfficeShift({ playerId: player.playerId, region: regionId }).then((result) => {
      if (!result.ok) {
        setHud((h) => ({ ...h, toast: result.error ?? "无法开始上班" }));
        return;
      }
      game.job.toggle();
      setHud((h) => ({ ...h, jobWorking: true, toast: "开始上班 · 离开办公区会自动暂停" }));
    }).catch((error: unknown) => {
      console.warn("[world2] 开班请求失败", error);
      setHud((h) => ({ ...h, toast: "连接服务端后才能开始上班" }));
    }).finally(() => { jobStartInFlightRef.current = false; });
  };

  const onSelectVehicle = (name: string) => {
    const game = gameRef.current;
    if (!game?.vehicle) return;
    if (game.interiors?.inside) {
      setHud((h) => ({ ...h, toast: "请先走出建筑，再选择交通工具" }));
      return;
    }
    const selected = game.vehicle.selectType(name);
    if (!selected) {
      setHud((h) => ({ ...h, toast: game.vehicle?.driving ? "先下车再更换交通工具" : "附近没有足够空间停车，走到开阔处再试" }));
      return;
    }
    setHud((h) => ({ ...h, vehicleName: selected, meshKind: "loading", toast: `已将${selected}停在你附近 · 按 E 上车` }));
    setVehicleMenuOpen(false);
  };

  const onChooseRide = (match: (name: string) => boolean, label: string) => {
    const game = gameRef.current;
    const ride = game?.vehicle?.availableTypes().find(match);
    if (!ride) {
      setHud((h) => ({ ...h, toast: `当前车辆库没有${label}` }));
      return;
    }
    setNavOpen(false);
    onSelectVehicle(ride);
  };

  const goBackTo10 = () => {
    window.location.hash = "legacy";
    window.location.reload();
  };
  const openLegacyPanel = (panel: NonNullable<typeof legacyPanel>) => {
    setLegacyPanelError(null);
    setLegacyPanel(panel);
    if (panel === "store" && !accountToken()) setStoreAccountOpen(true);
  };

  // Every world2 dialog uses the same dismiss behavior. Escape closes the
  // active dialog layer(s), including scene-triggered shop/home/place panels,
  // so keyboard users are not trapped in a popup that only has a mouse close.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (!(
        storeAccountOpen || legacyPanel || navOpen || controlsOpen || vehicleMenuOpen ||
        cityTransitOpen || metroMapOpen || placesMapOpen || musicOpen || liveMusicOpen || placeSpot || citySpot || homeOpen || shopOpen || talk ||
        airportService || busPicker || ferryPicker !== null || metroLiftPicker
      )) return;

      event.preventDefault();
      event.stopPropagation();
      if (storeAccountOpen) {
        setStoreAccountOpen(false);
        return;
      }
      setLegacyPanel(null);
      setNavOpen(false);
      setControlsOpen(false);
      setVehicleMenuOpen(false);
      setCityTransitOpen(false);
      setMetroMapOpen(false);
      setPlacesMapOpen(false);
      setMusicOpen(false);
      setLiveMusicOpen(false);
      setPlaceSpot(null);
      setCitySpot(null);
      setHomeOpen(false);
      setAirportService(null);
      setBusPicker(null);
      setFerryPicker(null);
      setMetroLiftPicker(null);
      setShopOpen(false);
      setTalk(null);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [storeAccountOpen, legacyPanel, navOpen, controlsOpen, vehicleMenuOpen, cityTransitOpen, metroMapOpen, placesMapOpen, musicOpen, liveMusicOpen, placeSpot, citySpot, homeOpen, shopOpen, talk, airportService, busPicker, ferryPicker, metroLiftPicker]);
  const sendLegacyChat = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = legacyChatDraft.trim();
    if (!body || legacyChatSending) return;
    setLegacyChatSending(true);
    try {
      const result = await api.postChat({ playerId: localPlayerIdentity().playerId, body });
      if (!result.ok) { setLegacyPanelError(result.error ?? "消息没发出去"); return; }
      setLegacyChatDraft("");
      const snapshot = await api.getWorld({ cityKey: cityId });
      setLegacyWorld(snapshot.world);
      setLegacyMe(await publicPlayerId(localPlayerIdentity().playerId));
      setDailyMissions(markDailyMission("chat"));
      setLegacyPanelError(null);
    } catch (error) {
      setLegacyPanelError(error instanceof Error ? error.message : "消息没发出去");
    } finally { setLegacyChatSending(false); }
  };
  const sendLegacyGift = async (toId: string, toName: string, kind: "tea" | "breakfast" | "hongbao" | "referral") => {
    const game = gameRef.current;
    if (!game || legacyGiftBusy) return;
    const gifts = {
      tea: { label: "奶茶", emoji: "🧋", cost: 18 },
      breakfast: { label: "早餐", emoji: "🥟", cost: 12 },
      hongbao: { label: "红包", emoji: "🧧", cost: 88 },
      referral: { label: "内推", emoji: "🤝", cost: 0 },
    } as const;
    const gift = gifts[kind];
    const recipient = legacyWorld?.online.find((person) => person.id === toId);
    if (kind === "referral" && (legacyEmployerId() === "startup" || !recipient || legacyEmployerId() === recipient.employer)) {
      setHud((h) => ({ ...h, toast: "加入其他公司后，才能给不同公司的街坊内推" }));
      return;
    }
    if (game.ledger.money < gift.cost) {
      setHud((h) => ({ ...h, toast: `送${gift.label}需要 ¥${gift.cost}，余额不够` }));
      return;
    }
    setLegacyGiftBusy(true);
    try {
      const result = await api.sendGift({ playerId: localPlayerIdentity().playerId, toId, kind });
      if (!result.ok) {
        setLegacyPanelError(result.error ?? "礼物没有送出去");
        return;
      }
      if (gift.cost > 0) game.ledger.debit(gift.cost);
      const meta = loadMeta();
      meta.giftsSent += 1;
      bump(meta, "social", 1);
      saveMeta(meta);
      setHud((h) => ({ ...h, money: game.ledger.money, toast: `${gift.emoji} 已给${toName}送出${gift.label}` }));
      setLegacyPanelError(null);
      const snapshot = await api.getWorld({ cityKey: cityId });
      setLegacyWorld(snapshot.world);
      setLegacyMe(await publicPlayerId(localPlayerIdentity().playerId));
    } catch (error) {
      setLegacyPanelError(error instanceof Error ? error.message : "网络错误，礼物没有送出去");
    } finally {
      setLegacyGiftBusy(false);
    }
  };
  const claimLegacyGift = async (giftId: number) => {
    const game = gameRef.current;
    if (!game || claimingLegacyGift !== null) return;
    setClaimingLegacyGift(giftId);
    try {
      const result = await api.claimGift({ playerId: localPlayerIdentity().playerId, giftId });
      if (!result.ok || !result.gift) {
        setLegacyPanelError("这份礼物已领取或已经失效");
        return;
      }
      const gift = result.gift;
      if (gift.kind === "tea") game.needs.adjust(0, 5, 8);
      else if (gift.kind === "breakfast") game.needs.adjust(22, 15, 0);
      else if (gift.kind === "hongbao") game.ledger.credit(88);
      else if (gift.kind === "share" && gift.amount > 0) game.ledger.setMoney?.(game.ledger.money + gift.amount);
      else if (gift.kind === "referral" && gift.company) {
        const current = loadWorld2Save();
        const { version: _version, savedAt: _savedAt, ...save } = current;
        saveWorld2Save({ ...save, referrals: [...new Set([...(current.referrals ?? []), gift.company])] });
      }
      const meta = loadMeta();
      bump(meta, "social", 1);
      saveMeta(meta);
      setLegacyGiftInbox((inbox) => inbox.filter((item) => item.id !== gift.id));
      const label = ({ tea: "奶茶", breakfast: "早餐", hongbao: "红包", referral: "内推", share: "店铺分成", invite: "邀请奖励" } as Record<string, string>)[gift.kind] ?? "礼物";
      setHud((h) => ({ ...h, money: game.ledger.money, hunger: game.needs.hunger, energy: game.needs.energy, mood: game.needs.mood, toast: `收到${gift.fromName}送来的${label}` }));
      setLegacyPanelError(null);
    } catch (error) {
      setLegacyPanelError(error instanceof Error ? error.message : "领取失败，请稍后重试");
    } finally {
      setClaimingLegacyGift(null);
    }
  };
  const claimLegacySignin = async () => {
    const game = gameRef.current;
    if (!game || legacySigninBusy || legacySignedInToday()) return;
    setLegacySigninBusy(true);
    try {
      const result = await api.claimReward({ playerId: localPlayerIdentity().playerId, kind: "signin", device: deviceId() || undefined });
      if (!result.ok) {
        if (result.error === "今天已经领过了") markLegacySignedInToday();
        setHud((h) => ({ ...h, toast: result.error ?? "签到失败" }));
        setLegacyStoreRefresh((value) => value + 1);
        return;
      }
      markLegacySignedInToday();
      game.ledger.credit(result.money);
      game.needs.adjust(0, result.energy, 0);
      setHud((h) => ({ ...h, money: game.ledger.money, energy: game.needs.energy, toast: `签到成功 · +¥${result.money} · 精力 +${result.energy}` }));
      setLegacyStoreRefresh((value) => value + 1);
    } catch (error) {
      setHud((h) => ({ ...h, toast: error instanceof Error ? `签到失败：${error.message}` : "网络错误，签到没成功" }));
    } finally {
      setLegacySigninBusy(false);
    }
  };
  const claimLegacyDailyMission = async (mission: DailyMissionId) => {
    if (dailyClaimBusy || !dailyMissionsForToday(dailyMissions).done.includes(mission) || dailyMissionsForToday(dailyMissions).claimed.includes(mission)) return;
    setDailyClaimBusy(mission);
    try {
      const kind = ({ work: "daily-work", meal: "daily-meal", scenic: "daily-scenic", chat: "daily-chat" } as const)[mission];
      const result = await api.claimReward({ playerId: localPlayerIdentity().playerId, kind, device: deviceId() || undefined });
      if (!result.ok) {
        if (result.error === "今天已经领过了") setDailyMissions(claimDailyMission(mission));
        setHud((h) => ({ ...h, toast: result.error ?? "任务奖励领取失败" }));
        return;
      }
      const game = gameRef.current;
      if (game) game.ledger.credit(result.money);
      setDailyMissions(claimDailyMission(mission));
      setHud((h) => ({ ...h, money: game?.ledger.money ?? h.money, toast: `每日任务奖励到账 · +¥${result.money}` }));
    } catch (error) {
      setHud((h) => ({ ...h, toast: error instanceof Error ? `领取失败：${error.message}` : "网络错误，任务奖励未领取" }));
    } finally { setDailyClaimBusy(null); }
  };
  const careerAction = async (action: "apply" | "interview" | "trial-start" | "trial-day" | "trial-finish" | "course-enroll" | "course-day" | "guidance" | "work-shift", listingId = "") => {
    if (careerBusy) return;
    setCareerBusy(`${action}:${listingId}`);
    const identity = localPlayerIdentity();
    const day = legacyDayNumber();
    const refreshServerCareer = async () => {
      const lifestyle = await api.getLifestyle({ playerId: identity.playerId });
      if (!lifestyle.ok) throw new Error(lifestyle.error ?? "职业状态读取失败");
      const state = sanitizeLifestyleState(lifestyle.life ?? defaultLifestyleState());
      setCareerLife(state);
      return state;
    };
    try {
      if (action === "apply") {
        const response = await api.applyJob({ playerId: identity.playerId, listingId, day });
        if (!response.ok) throw new Error(response.error ?? "投递失败");
        await refreshServerCareer();
        setHud((h) => ({ ...h, toast: `简历已送达 · ${JOB_LADDER.find((job) => job.id === listingId)?.title[0] ?? "岗位"}` }));
      } else if (action === "interview") {
        const picks = careerAnswers.slice(0, 3);
        const response = await api.mockInterview({ playerId: identity.playerId, picks, day });
        if (!response.ok) throw new Error(response.error ?? "模拟面试失败");
        const state = await refreshServerCareer();
        const interviewReady = response.interviewReady ?? state.flat.interviewReady;
        setHud((h) => ({ ...h, toast: `模拟面试完成 · 服务端熟练度 ${interviewReady}` }));
      } else if (action === "trial-start") {
        const response = await api.startTrial({ playerId: identity.playerId, listingId, day });
        if (!response.ok) throw new Error(response.error ?? "试工暂未开始");
        await refreshServerCareer();
        setHud((h) => ({ ...h, toast: "服务端已登记试工 · 连续完成 3 天后出结果" }));
      } else if (action === "trial-day") {
        const response = await api.trialDay({ playerId: identity.playerId, listingId, day });
        if (!response.ok) throw new Error(response.error ?? "试工记录失败");
        await refreshServerCareer();
        const game = gameRef.current;
        if (game && typeof response.balance === "number") game.ledger.setMoney?.(response.balance);
        setHud((h) => ({ ...h, money: game?.ledger.money ?? h.money, toast: `服务端确认第 ${response.daysWorked ?? 1} 天试工 · +¥${response.pay ?? 0}` }));
      } else if (action === "course-enroll") {
        const response = await api.enrollCourse({ playerId: identity.playerId, courseId: listingId, day });
        if (!response.ok) throw new Error(response.error ?? "报名失败");
        await refreshServerCareer();
        setHud((h) => ({ ...h, toast: `已报名「${COURSES.find((course) => course.id === listingId)?.name[0] ?? listingId}」· 每日补贴由服务端结算` }));
      } else if (action === "course-day") {
        const response = await api.courseDay({ playerId: identity.playerId, courseId: listingId, day });
        if (!response.ok) throw new Error(response.error ?? "课程签到失败");
        await refreshServerCareer();
        const game = gameRef.current;
        if (game && typeof response.balance === "number") game.ledger.setMoney?.(response.balance);
        const finished = response.done ? `结业，职业技能 +${response.skillGain ?? 0}` : "课程进度已保存";
        setHud((h) => ({ ...h, money: game?.ledger.money ?? h.money, toast: `服务端确认培训日 · 补贴 +¥${response.allowance ?? 0} · ${finished}` }));
      } else if (action === "guidance") {
        const response = await api.bookGuidance({ playerId: identity.playerId, routeId: listingId });
        if (!response.ok) throw new Error(response.error ?? "就业指导预约失败");
        const state = await refreshServerCareer();
        setCareerLife({ ...state, flat: { ...state.flat, routeId: response.route?.id ?? listingId } });
        setHud((h) => ({ ...h, toast: `就业指导已记录 · ${response.route?.title[0] ?? "路线建议"}` }));
      } else if (action === "work-shift") {
        const response = await api.workJobShift({ playerId: identity.playerId, listingId });
        if (!response.ok) throw new Error(response.error ?? "上班结算失败");
        await refreshServerCareer();
        const game = gameRef.current;
        if (game && typeof response.balance === "number") game.ledger.setMoney?.(response.balance);
        setHud((h) => ({ ...h, money: game?.ledger.money ?? h.money, toast: `服务端确认完成班次 · 工资 +¥${response.pay ?? 0}` }));
      } else {
        const response = await api.resolveTrial({ playerId: identity.playerId, listingId });
        if (!response.ok) throw new Error(response.error ?? "试工结算失败");
        await refreshServerCareer();
        setHud((h) => ({ ...h, toast: response.hired ? "服务端结算：试工通过，已录用" : "服务端结算：本次试工未通过，可以继续找工作" }));
      }
      setLegacyPanelError(null);
    } catch (error) {
      setLegacyPanelError(error instanceof Error ? error.message : "求职操作暂不可用");
    } finally { setCareerBusy(null); }
  };
  const createLegacyParty = async () => {
    const identity = localPlayerIdentity();
    try {
      const result = await api.createParty({ playerId: identity.playerId, cityKey: cityId, locId: `world2:${regionId}`, locName: `${GBA_REGION_NAMES[regionId]} 3D 街区`, activityId: "street-walk", title: "3D 街区同行" });
      if (!result.ok) { setLegacyPanelError(result.error ?? "发起组局失败"); return; }
      const parties = await api.getParties({ cityKey: cityId, playerId: identity.playerId });
      setLegacyParties(parties.parties);
      setLegacyPanelError(null);
    } catch (error) { setLegacyPanelError(error instanceof Error ? error.message : "发起组局失败"); }
  };
  const joinLegacyParty = async (partyId: number) => {
    try {
      const result = await api.joinParty({ playerId: localPlayerIdentity().playerId, partyId });
      if (!result.ok) { setLegacyPanelError(result.error ?? "加入组局失败"); return; }
      const parties = await api.getParties({ cityKey: cityId, playerId: localPlayerIdentity().playerId });
      setLegacyParties(parties.parties);
      setLegacyPanelError(null);
    } catch (error) { setLegacyPanelError(error instanceof Error ? error.message : "加入组局失败"); }
  };
  const refreshLegacyGigs = async () => {
    const identity = localPlayerIdentity();
    const gigs = await api.getGigs({ city: cityId, playerId: identity.playerId });
    setLegacyGigs(gigs);
  };
  const actOnLegacyGig = async (gigId: number, act: "take" | "deliver" | "confirm" | "dispute" | "cancel") => {
    if (legacyGigBusy) return;
    setLegacyGigBusy(true);
    try {
      const result = await api.gigAction({ playerId: localPlayerIdentity().playerId, gigId, act });
      if (!result.ok) { setLegacyPanelError(result.error ?? "操作没有完成"); return; }
      await refreshLegacyGigs();
      setLegacyPanelError(null);
    } catch (error) { setLegacyPanelError(error instanceof Error ? error.message : "零工服务暂时不可用"); }
    finally { setLegacyGigBusy(false); }
  };
  const postLegacyGig = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = legacyGigTitle.trim();
    if (title.length < 2 || legacyGigBusy) return;
    setLegacyGigBusy(true);
    try {
      const result = await api.postGig({ playerId: localPlayerIdentity().playerId, city: cityId, title, pay: legacyGigPay });
      if (!result.ok) { setLegacyPanelError(result.error ?? "发布零工失败"); return; }
      setLegacyGigTitle("");
      await refreshLegacyGigs();
      void world2MoneySyncRef.current?.(true);
      setLegacyPanelError(null);
    } catch (error) { setLegacyPanelError(error instanceof Error ? error.message : "发布零工失败"); }
    finally { setLegacyGigBusy(false); }
  };
  const voteLegacyGig = async (gigId: number, side: "worker" | "employer") => {
    if (legacyGigBusy) return;
    setLegacyGigBusy(true);
    try {
      const result = await api.juryVote({ playerId: localPlayerIdentity().playerId, gigId, side });
      if (!result.ok) { setLegacyPanelError(result.error ?? "投票失败"); return; }
      await refreshLegacyGigs();
      setLegacyPanelError(null);
    } catch (error) { setLegacyPanelError(error instanceof Error ? error.message : "陪审服务暂时不可用"); }
    finally { setLegacyGigBusy(false); }
  };
  const claimLegacyGigPay = async () => {
    if (legacyGigBusy) return;
    setLegacyGigBusy(true);
    try {
      const result = await api.claimGigMoney({ playerId: localPlayerIdentity().playerId });
      if (!result.ok) { setLegacyPanelError("工钱暂时没有结算"); return; }
      await world2MoneySyncRef.current?.(true);
      await refreshLegacyGigs();
      setLegacyPanelError(result.lines.length ? result.lines.join("；") : "目前没有待领取的工钱或退款");
    } catch (error) { setLegacyPanelError(error instanceof Error ? error.message : "工钱结算失败"); }
    finally { setLegacyGigBusy(false); }
  };
  const refreshLegacyStore = async () => {
    const token = accountToken();
    if (!token) return;
    const state = await api.storeState({ token, playerId: localPlayerIdentity().playerId });
    setLegacyStore(state);
  };
  const buyLegacyLook = async (item: string) => {
    const token = accountToken();
    if (!token) { setStoreAccountOpen(true); return; }
    try {
      const result = await api.buyLook({ token, item: item as "name-gold" | "name-jade" | "name-rose" | "title-veteran" | "title-harbour" });
      if (!result.ok) { setLegacyPanelError(result.error ?? "购买失败"); return; }
      await refreshLegacyStore();
      setLegacyPanelError(null);
    } catch (error) { setLegacyPanelError(error instanceof Error ? error.message : "购买失败"); }
  };
  const equipLegacyLook = async (item: string | null) => {
    const token = accountToken();
    if (!token) { setStoreAccountOpen(true); return; }
    try {
      const result = await api.equipLook({ token, item });
      if (!result.ok) { setLegacyPanelError(result.error ?? "装备失败"); return; }
      await refreshLegacyStore();
      setLegacyPanelError(null);
    } catch (error) { setLegacyPanelError(error instanceof Error ? error.message : "装备失败"); }
  };
  const mobileUi = window.innerWidth < 640;
  useEffect(() => {
    const timer = window.setInterval(() => setClockPulse((value) => value + 1), 1000);
    const stopForward = () => {
      if (continuousForwardRef.current) changeContinuousForward(false);
    };
    window.addEventListener("blur", stopForward);
    document.addEventListener("visibilitychange", stopForward);
    const onFullscreen = () => {
      const active = Boolean(document.fullscreenElement);
      setFullscreen(active);
    };
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("blur", stopForward);
      document.removeEventListener("visibilitychange", stopForward);
      document.removeEventListener("fullscreenchange", onFullscreen);
    };
  }, []);
  void clockPulse;
  const mapScene = gameRef.current?.scene;
  const waypointScreen = mapView && waypoint && mapScene
    ? new THREE.Vector3(waypoint.x, 1, waypoint.z).project(mapScene.camera) : null;

  const toggleBackgroundSound = () => {
    const muted = !isBackgroundMuted();
    if (muted) { setSound(true); setAudioEnabled(true); }
    setBackgroundMuted(muted);
    setBackgroundMutedUi(muted);
  };

  const fullscreenButton = (
    <button type="button" aria-label={fullscreen ? "退出地图全屏" : "地图全屏"} aria-pressed={fullscreen}
      onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen?.(); }}
      className="tipbtn tip-b tip-r grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#14202b] text-white shadow"
      style={fullscreen ? { position: "absolute", top: "max(12px, env(safe-area-inset-top))", right: "max(12px, env(safe-area-inset-right))", zIndex: 100 } : undefined}>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
        <path d={fullscreen ? "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" : "M4 9V4h5M15 4h5v5M4 15v5h5M15 20h5v-5"} />
      </svg>
    </button>
  );

  return (
    <div style={{ position: "fixed", inset: 0, background: "#0b0f14", color: "var(--text)", fontFamily: "system-ui, sans-serif", overflow: "hidden" }}>
      <div ref={containerRef} style={{ position: "absolute", inset: 0 }} />
      {fullscreen && fullscreenButton}
      {!mapView && <World2Stick stick={stickRef} continuous={continuousForward} onToggle={() => changeContinuousForward(!continuousForwardRef.current)} />}
      <StreetRadar route={guide.path} waypoint={waypoint} expanded={atlasOpen || mapView} onToggle={() => openAtlas(true)} />
      {waypoint && !atlasOpen && !mapView && !passengerStatus && <section className="world2-route-guide" aria-label="到目的地的路线">
        <div><strong>{waypoint.name}</strong><span>{guide.status || remaining || "沿地图路线前往"}</span></div>
        <div className="world2-route-actions">
          <button type="button" aria-pressed={guideMode === "walk"} onClick={() => setGuideMode("walk")}>步行</button>
          <button type="button" aria-pressed={guideMode === "drive"} onClick={() => setGuideMode("drive")}>驾车</button>
          {(remaining === "已偏离路线" || guide.status === "未找到连通路线" || guide.status === "部分路网暂不可用") &&
            <button type="button" onClick={() => setGuideVersion((value) => value + 1)}>重算</button>}
          <button type="button" aria-label="清除导航标记" onClick={() => setWaypoint(null)}>×</button>
        </div>
      </section>}
      {mapView && <span className="world2-map-position" aria-label="你的位置">◎</span>}
      {waypoint && waypointScreen && Math.abs(waypointScreen.x) < 1 && Math.abs(waypointScreen.y) < 1 && Math.abs(waypointScreen.z) < 1 &&
        <button className="world2-waypoint" style={{ left: ((1 + waypointScreen.x) * 50) + "%", top: ((1 - waypointScreen.y) * 50) + "%" }}
          onClick={() => setWaypoint(null)} aria-label={`清除标记：${waypoint.name}`}>📍 {waypoint.name} ×</button>}
      <output className="world2-fps" ref={streetFpsRef} aria-label="街景帧率" aria-live="off">— FPS</output>
      {atlasOpen && <dialog ref={atlasRef} className="world2-atlas-dialog" aria-labelledby="world2-atlas-title" onCancel={closeAtlas}>
        <header><strong id="world2-atlas-title">{GBA_REGION_NAMES[regionId]}地图</strong>
          <div className="world2-atlas-tabs" role="group" aria-label="地图范围">
            <button type="button" aria-pressed={atlasView === "streets"} onClick={() => setAtlasView("streets")}>街道地图</button>
            <button type="button" aria-pressed={atlasView === "aerial"} disabled={Boolean(hud.inside)} onClick={() => setAtlasView("aerial")}>3D 俯瞰</button>
            <button type="button" aria-pressed={atlasView === "bay"} onClick={() => setAtlasView("bay")}>大湾区</button>
          </div>
          <output ref={atlasFpsRef} aria-label="地图帧率" aria-live="off" hidden={atlasView !== "aerial"}>— FPS</output>
          <button type="button" autoFocus onClick={closeAtlas}>返回街景 ×</button></header>
        {atlasView === "streets" ? <div className="world2-atlas-body">
          <StreetDetailMap region={regionId} player={livePose} waypoint={waypoint} route={guide.path} onMark={setWaypoint} />
          <form className="world2-atlas-search" onSubmit={(event) => {
            event.preventDefault();
            if (mapMatches[0]) { locateMapPlace(mapMatches[0]); closeAtlas(); }
          }}>
            <input aria-label="在街道地图搜索" placeholder={`搜索${GBA_REGION_NAMES[regionId]}道路或地点`} value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)} />
            {hasSearch && <div className="world2-atlas-matches">
              {mapMatches.slice(0, 8).map((place) => <button type="button" key={`${place.name}:${place.x}:${place.z}`} onClick={() => {
                locateMapPlace(place); closeAtlas();
              }}>{place.name}<small>{Math.round(Math.hypot(place.x - livePose.x, place.z - livePose.z))} 米</small></button>)}
              {!mapMatches.length && <span>{cityNamesFailed ? "全城地名暂不可用" : cityNames ? "未找到此地点" : "正在加载地名…"}</span>}
            </div>}
          </form>
        </div> : atlasView === "bay" ? <div className="world2-atlas-body">
          <BayOverview region={regionId} cities={INTERCITY_DESTINATIONS} onTravel={(id) => {
            const destination = INTERCITY_DESTINATIONS.find((item) => item.id === id);
            if (destination) { closeAtlas(); onIntercityTravel(destination); }
          }} />
        </div> : <div className="world2-atlas-body">
          <div ref={regionalCanvasHost} className="world2-atlas-canvas" />
          <div className="world2-detail-map-tools">
            <button type="button" aria-label="放大俯瞰地图" onClick={() => {
              const scene = gameRef.current?.scene;
              if (scene) scene.setMapZoom(scene.getMapZoom() * 1.4);
            }}>＋</button>
            <button type="button" aria-label="缩小俯瞰地图" onClick={() => {
              const scene = gameRef.current?.scene;
              if (scene) scene.setMapZoom(scene.getMapZoom() / 1.4);
            }}>－</button>
          </div>
          <div className="world2-detail-map-key">拖动浏览 · 滚轮缩放</div>
          {mapScene && [waypoint, ...regionalMarks.slice(0, 10)].map((place, index) => {
            if (!place || (index && place === waypoint)) return null;
            const screen = new THREE.Vector3(place.x, 1, place.z).project(mapScene.camera);
            if (Math.abs(screen.x) > .94 || Math.abs(screen.y) > .94 || Math.abs(screen.z) > 1) return null;
            return <button type="button" key={index} className="world2-waypoint" style={{ left: (1 + screen.x) * 50 + "%", top: (1 - screen.y) * 50 + "%" }}
              onClick={() => { if (index) { locateMapPlace(place); closeAtlas(); } else setWaypoint(null); }}>
              📍 {place.name}{index === 0 && " ×"}
            </button>;
          })}
        </div>}
      </dialog>}
      {cinematicView && <div aria-hidden="true" style={{ position: "absolute", inset: 0, zIndex: 5, pointerEvents: "none", background: "radial-gradient(ellipse 115% 95% at 50% 45%, transparent 58%, rgba(3,8,15,.30) 100%), linear-gradient(180deg, rgba(5,10,18,.10), transparent 16%, transparent 84%, rgba(5,10,18,.14))" }} />}

      {/* 1.0 navigation rails: keep the familiar entry points visible in 3D. */}
      <nav aria-label="1.0 功能入口" className="world2-feature-rail" style={{ position: "absolute", left: 8, top: mobileUi ? 190 : "clamp(150px, 20vh, 210px)", zIndex: 29, display: "grid", gap: 5, pointerEvents: "auto" }}>
        {([
          ["🧭", "做什么", () => openLegacyPanel("tasks")],
          ["🚶", "出行", () => setNavOpen((open) => !open)],
          ["💼", "零工", () => openLegacyPanel("gigs")],
          ["🎉", "组局", () => openLegacyPanel("parties")],
          ["🎫", "集章", () => openLegacyPanel("stamps")],
          ["✨", "商店", () => openLegacyPanel("store")],
        ] as const).map(([icon, label, onClick]) => <button key={label} type="button" aria-label={label} onClick={onClick} style={worldRailButton}><span>{icon}</span><small>{label}</small></button>)}
      </nav>
      <nav aria-label="1.0 社区入口" className="world2-feature-rail" style={{ position: "absolute", right: 8, top: mobileUi ? 190 : "clamp(150px, 20vh, 210px)", zIndex: 29, display: "grid", gap: 5, pointerEvents: "auto" }}>
        {([
          ["📍", "地点", () => { if (hud.card?.real) setPlaceSpot(hud.card.real); else if (hud.card?.city) setCitySpot(hud.card.city); else setCityTransitOpen(true); }],
          ["🏘️", "动态", () => openLegacyPanel("feed")],
          ["🧑‍🤝‍🧑", "街坊", () => openLegacyPanel("locals")],
          ["💬", "聊天", () => openLegacyPanel("chat")],
          ["🏆", "排行", () => openLegacyPanel("ranks")],
          ["📖", "图鉴", () => openLegacyPanel("guide")],
        ] as const).map(([icon, label, onClick]) => <button key={label} type="button" aria-label={label} onClick={onClick} style={worldRailButton}><span>{icon}</span><small>{label}</small></button>)}
      </nav>

      {/* 1.0-compatible status header + search/map row */}
      <div hidden={fullscreen} style={{ position: "absolute", inset: "0 0 auto", zIndex: 30, pointerEvents: "none", color: "#211e1a" }}>
        <div style={{ minHeight: 56, padding: "6px 12px", display: "flex", alignItems: "center", gap: 8, background: "rgba(250,247,240,.97)", borderBottom: "1px solid #ded3c1", pointerEvents: "auto", flexWrap: "wrap" }}>
          <button type="button" aria-label="玩家状态" onClick={() => openLegacyPanel("tasks")} style={{ ...topActionStyle, flexDirection: "row", gap: 8, border: 0, background: "transparent", color: "inherit", fontWeight: 900 }}><span style={{ fontSize: 24 }}>🧑</span><span style={{ textAlign: "left" }}>第 {Math.max(1, legacyDayNumber())} 天<small style={{ display: "block", color: "#75695a", fontSize: 11 }}>{String(Math.floor(hourRef.current)).padStart(2,"0")}:{String(Math.floor((hourRef.current % 1) * 60)).padStart(2,"0")} · {GBA_REGION_NAMES[regionId]}</small></span></button>
          <button type="button" className="res-pill" title="外观与装扮" aria-label="外观与装扮" onClick={() => openLegacyPanel("store")} style={{ ...topActionStyle, border: "1px solid #e2d7c5", background: "#fffdf8", color: "inherit" }}>🎨</button>
          <span className="res-pill" title="钱包"><b>💰 ¥{hud.money.toLocaleString()}</b></span>
          <span className="res-pill" title="精力">⚡ {Math.round(hud.energy)}</span>
          <span className="res-pill" title="心情">😊 {Math.round(hud.mood)}</span>
          {!mobileUi && <span className="res-pill" title="饱腹 / 街区在线">🍚 {Math.round(hud.hunger)}　👥 {hud.nearbyPlayers} 在线</span>}
          <span style={{ flex: 1 }} />
          <button type="button" className="res-pill" title="切换实时天气" onClick={() => weatherToggleRef.current()} style={{ border: "1px solid #e2d7c5", background: "#f3ecdc", color: "inherit", cursor: "pointer", font: "inherit", fontWeight: 800 }}>{rainView ? "🌧️" : "☀️"} {GBA_REGION_NAMES[regionId]}实况 {rainView ? "小雨" : "晴"}</button>
          <button type="button" className="res-pill" aria-label="任务" onClick={() => openLegacyPanel("tasks")} style={topActionStyle}>📋<small>任务</small></button>
          <button type="button" className="res-pill" aria-label="手机" onClick={() => openLegacyPanel("phone")} style={topActionStyle}>📱<small>手机</small></button>
          <button type="button" className="res-pill" aria-label="菜单" onClick={() => openLegacyPanel("menu")} style={topActionStyle}>☰<small>菜单</small></button>
        </div>
        <div className="relative px-3 py-1.5" style={{ background: "rgba(250,247,240,.96)", pointerEvents: "auto" }}>
          <div className="flex gap-2">
            <input aria-label={railCopy.search} value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => setSearchFocus(true)} onBlur={() => setSearchFocus(false)}
              onKeyDown={(e) => {
                if (e.key === "Escape") { setSearchFocus(false); return; }
                if (e.key === "Enter" && mapMatches[0]) selectSearchResult(mapMatches[0]);
              }}
              placeholder={`搜索${GBA_REGION_NAMES[regionId]}街道、建筑或站点`}
              className="min-w-0 flex-1 rounded-full border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2 text-sm outline-none focus:border-[var(--border)]" />
            <button type="button" aria-label="打开景点分布图" data-tip="景点分布图" onClick={() => setPlacesMapOpen(true)}
              className="tipbtn tip-b grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--green)] text-[17px] text-white shadow">🗺️</button>
            <button type="button" aria-label={railCopy.mapButton} data-tip="线路图" onClick={() => { setMetroDestination(null); setMetroMapOpen(true); }}
              className="tipbtn tip-b grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--accent2)] text-[17px] text-white shadow">🚇</button>
            {!fullscreen && fullscreenButton}
          </div>
          {searchFocus && searchQuery.trim() && <div className="absolute inset-x-3 top-full z-30 max-h-72 overflow-y-auto rounded-[14px] border-2 border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-xl">
            {mapMatches.length === 0 && <p className="px-2 py-1.5 text-xs text-[var(--dim)]">
              {cityNamesFailed ? "全城地名索引暂不可用" : cityNames ? `没找到「${searchQuery.trim()}」` : `正在查询${GBA_REGION_NAMES[regionId]}地名…`}
            </p>}
            {mapMatches.slice(0, 12).map((place, i) => <button type="button" key={`${place.kind}:${place.name}:${i}`}
              onPointerDown={(e) => e.preventDefault()} onClick={() => selectSearchResult(place)}
              className="flex w-full items-center gap-2 rounded-[10px] px-2 py-1.5 text-left hover:bg-[var(--surface2)]">
              <span>{place.kind === "station" ? "🚇" : place.kind === "road" ? "🛣️" : place.kind === "building" ? "🏢" : "📍"}</span>
              <b className="min-w-0 flex-1 truncate text-sm">{place.name}</b>
              <span className="shrink-0 text-[11px] font-black text-[var(--accent2)]">{place.kind === "station" ? "在线网图规划 →" : "定位"}</span>
            </button>)}
          </div>}
        </div>
        {!mapView && !passengerStatus && (hud.airportSpot || (nearAirportTerminal && !hud.inside)) && <button type="button" className="world2-current-street"
          style={{ display: "block", pointerEvents: "auto", cursor: "pointer" }}
          onClick={onSightseeingFlight}>✈ {hud.airportSpot ? AIRPORT_SERVICES[hud.airportSpot].name : airportTerminal?.name}</button>}
        {!mapView && nearbyFerryDock && !ferryQueue && <button type="button" className="world2-current-street"
          style={{ display: "block", pointerEvents: "auto" }} onClick={onFerry}>⛴ {activeDock?.name}</button>}
        {!mapView && hud.metroLift && !metroLiftTravel && <button type="button" className="world2-current-street"
          style={{ display: "block", pointerEvents: "auto" }} onClick={() => setMetroLiftPicker(hud.metroLift)}>直梯 ↕</button>}
        {!mapView && hud.metroHall && !metroQueueDestination && !metroLiftTravel && !hud.metroLift && (hud.metroZone === "gate" && !hud.metroGateOpen
          ? <button type="button" className="world2-current-street" style={{ display: "block", pointerEvents: "auto" }}
              onClick={() => interactRef.current?.()}>{railCopy.mark} {hud.metroHall}站 · {railCopy.gateVerb}</button>
          : hud.metroZone === "hall" && regionalStationLines.length > 1
            ? <button type="button" className="world2-current-street" style={{ display: "block", pointerEvents: "auto" }}
                onClick={() => setMetroMapOpen(true)}>{railCopy.mark} {metroStationLabel(hud.metroHall)} · 选择换乘线路</button>
          : !hud.metroZone || (hud.metroZone === "platform" && hud.metroGateOpen)
            ? <button type="button" className="world2-current-street" style={{ display: "block", pointerEvents: "auto" }}
                onClick={() => { setMetroDestination(null); setMetroMapOpen(true); }}>{railCopy.mark} {metroStationLabel(hud.metroHall)} · 购票乘车</button>
            : <div className="world2-current-street">{railCopy.mark} {hud.metroHall}站 · {hud.metroGateOpen ? "沿通道前往站台或出站" : railCopy.hallPending}</div>)}
        {!mapView && !nearAirportTerminal && hud.metroEntry ? <button type="button" className="world2-current-street"
          style={{ display: "block", pointerEvents: "auto", cursor: "pointer" }}
          onClick={() => {
            if (gameRef.current?.enterMetroStation?.()) return;
            setMetroDestination(null);
            setMetroMapOpen(true);
          }}>{railCopy.mark} {hud.metroEntry.name} · {metroEntryAction(hud.metroEntry.grade)}</button>
          : !mapView && !nearAirportTerminal && hud.streetName && <div className="world2-current-street" aria-label="当前道路">{hud.streetName}</div>}
      </div>

      <div className="world2-control-dock" aria-label="世界快捷操作" style={{ position: "absolute", left: "50%", bottom: "max(12px, env(safe-area-inset-bottom))", transform: "translateX(-50%)", zIndex: 34, display: "flex", alignItems: "center", gap: 6, maxWidth: "calc(100vw - 150px)", overflowX: "auto", padding: "6px 8px", borderRadius: 24, background: "rgba(8,13,20,.88)", border: "1px solid rgba(255,255,255,.18)", boxShadow: "0 4px 18px rgba(0,0,0,.28)", backdropFilter: "blur(10px)" }}>
        <button type="button" className="icon-pill" aria-label={audioEnabled ? "关闭声音" : "开启声音"} aria-pressed={audioEnabled} onClick={() => { const next = !audioEnabled; setAudioEnabled(next); setSound(next); }} style={dockButtonStyle}>{audioEnabled ? "🔊" : "🔇"}</button>
        {hud.driving && <button type="button" className="icon-pill" aria-label={driveBoost ? "关闭加速" : "座驾加速"}
          aria-pressed={driveBoost} title="座驾加速（Shift）"
          onClick={(event) => {
            changeDriveBoost(!driveBoostRef.current);
            if (event.detail) event.currentTarget.blur();
          }} style={driveBoost ? { ...dockButtonStyle, background: "#146b4e", color: "white" } : dockButtonStyle}>⚡</button>}
        {hud.driving && <button type="button" className="icon-pill" aria-label="按喇叭" title="喇叭（H）"
          onClick={(event) => { wakeSound(); sfx("horn"); if (event.detail) event.currentTarget.blur(); }} style={dockButtonStyle}>📣</button>}
        <button type="button" className="icon-pill" aria-label="换背景音乐" aria-expanded={musicOpen}
          onClick={() => setMusicOpen((open) => !open)} style={dockButtonStyle}>🎵</button>
        <button type="button" className="icon-pill" aria-label="跳到白天" aria-pressed={!nightView} onClick={() => timePresetRef.current(12)} style={dockButtonStyle}>☀️</button>
        <button type="button" className="icon-pill" aria-label="跳到黄昏" onClick={() => timePresetRef.current(18.5)} style={dockButtonStyle}>🌇</button>
        <button type="button" className="icon-pill" aria-label="跳到夜晚" aria-pressed={nightView} onClick={() => timePresetRef.current(21)} style={dockButtonStyle}>🌙</button>
        <button type="button" className="icon-pill" aria-label="同步北京时间" onClick={() => realTimeRef.current()} style={dockButtonStyle}>🕐</button>
        <button type="button" className="icon-pill" aria-label={timeLapseView ? "停止延时摄影" : "开启延时摄影"} aria-pressed={timeLapseView} onClick={() => timeLapseRef.current()} style={timeLapseView ? { ...dockButtonStyle, borderColor: "#eb3d25", boxShadow: "0 0 0 2px #eb3d25" } : dockButtonStyle}>🎥</button>
        <button type="button" className="icon-pill" aria-label="天气" onClick={() => weatherToggleRef.current()} style={dockButtonStyle}>🌦️</button>
        <button type="button" className="icon-pill" aria-label={mapView ? "回到街景" : "切换到地图"} aria-pressed={atlasOpen || mapView} onClick={() => openAtlas()} style={dockButtonStyle}>{mapView ? "🗺️ 地图" : "🚶 街景"}</button>
        <button type="button" className="icon-pill" aria-label="选择车辆" aria-expanded={vehicleMenuOpen} onClick={() => setVehicleMenuOpen((open) => !open)} style={dockButtonStyle}>🚘</button>
        <button type="button" className="icon-pill" aria-label="画面设置" aria-expanded={controlsOpen} onClick={() => setControlsOpen((open) => !open)} style={dockButtonStyle}>📹</button>
        <button type="button" className="icon-pill" aria-label="显示或隐藏帧率与性能" title="FPS、帧时间、卡顿阶段（F3）" onClick={() => perfToggleRef.current()} style={dockButtonStyle}>📊</button>
        <button type="button" className="icon-pill" aria-label={cinematicView ? "关闭电影镜头" : "开启电影镜头"} aria-pressed={cinematicView} onClick={() => setCinematicView((enabled) => !enabled)} style={cinematicView ? { ...dockButtonStyle, borderColor: "#eb3d25", boxShadow: "0 0 0 2px #eb3d25" } : dockButtonStyle}>🎬</button>
        <button type="button" className="icon-pill" aria-label="地图缩放比例" onClick={() => setHud((h) => ({ ...h, toast: `地图缩放 ${Number((mapZoomRef.current * 100).toFixed(1))}%` }))} style={{ ...dockButtonStyle, width: 66, fontSize: 13, fontWeight: 900 }}>{Number((mapZoomRef.current * 100).toFixed(1))}%</button>
        <button type="button" className="icon-pill" aria-label="放大地图" onClick={() => { mapZoomRef.current = Math.min(4, mapZoomRef.current * 1.15); gameRef.current?.scene?.setMapZoom(mapZoomRef.current); }} style={dockButtonStyle}>＋</button>
        <button type="button" className="icon-pill" aria-label="缩小地图" onClick={() => { mapZoomRef.current = Math.max(.001, mapZoomRef.current / 1.15); gameRef.current?.scene?.setMapZoom(mapZoomRef.current); }} style={dockButtonStyle}>－</button>
        <button type="button" className="icon-pill" aria-label={`地点标签密度：${labelDensity === "few" ? "精简" : labelDensity === "normal" ? "标准" : "全部"}`} onClick={() => setLabelDensity((density) => {
          const next = density === "few" ? "normal" : density === "normal" ? "all" : "few";
          placeDensityRef.current(next);
          return next;
        })} style={dockButtonStyle}>🏷️{labelDensity === "few" ? "简" : labelDensity === "normal" ? "标" : "全"}</button>
        <button type="button" className="icon-pill" aria-label="回到角色" onClick={() => returnToPlayerRef.current()} style={dockButtonStyle}>🎯</button>
        {hud.insideRole === "home" && <button type="button" className="icon-pill" aria-label="打开住宅装修" onClick={() => setHomeOpen(true)} style={dockButtonStyle}>🛋</button>}
        <button type="button" className="icon-pill" aria-label="回到 1.0" onClick={goBackTo10} style={dockButtonStyle}>⌂</button>
      </div>

      {navOpen && <World2Popup title="🧭 出行导航" onClose={() => setNavOpen(false)} mobileUi={mobileUi} width={520}>
        <div style={{ color: "var(--dim)", fontSize: 12, marginBottom: 9 }}>当前：{GBA_REGION_NAMES[regionId]} · 选步行方式立即生效；选车辆会把载具放到附近道路，按 E 上车</div>
        <section aria-label="步行方式" style={{ marginBottom: 12 }}>
          <strong style={{ display: "block", margin: "2px 0 7px", fontSize: 13 }}>步行</strong>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
            <button type="button" aria-pressed={navMode === "walk"} onClick={() => { setNavMode("walk"); navSpeedRef.current = 1; }} style={navModeButtonStyle(navMode === "walk")}>🚶 步行</button>
            <button type="button" aria-pressed={navMode === "run"} onClick={() => { setNavMode("run"); navSpeedRef.current = 1.5; }} style={navModeButtonStyle(navMode === "run")}>🏃 跑步</button>
          </div>
        </section>
        <section aria-label="驾驶车辆" style={{ marginBottom: 12 }}>
          <strong style={{ display: "block", margin: "2px 0 7px", fontSize: 13 }}>驾驶 · 选择后载具会停在附近道路</strong>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
            <button type="button" onClick={() => onChooseRide((name) => name === "自行车", "自行车")} style={navModeButtonStyle(false)}>🚲 自行车</button>
            <button type="button" onClick={() => onChooseRide((name) => name === "电动车", "电动车")} style={navModeButtonStyle(false)}>🛵 电动车</button>
            <button type="button" onClick={() => onChooseRide((name) => name === "摩托车", "摩托车")} style={navModeButtonStyle(false)}>🏍️ 摩托车</button>
            <button type="button" onClick={() => { setNavOpen(false); setVehicleMenuOpen(true); }} style={navModeButtonStyle(false)}>🚘 汽车 / 其他车辆</button>
          </div>
        </section>
        <section aria-label="公共交通" style={{ marginBottom: 8 }}>
          <strong style={{ display: "block", margin: "2px 0 7px", fontSize: 13 }}>公共交通</strong>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
            <button type="button" onClick={() => { setNavOpen(false); setMetroDestination(null); setRailSearch(""); setMetroMapOpen(true); }} style={navModeButtonStyle(false)}>{railCopy.mark} {railService(regionId) === "intercity" ? railCopy.ride : regionId === "sz" ? "乘坐地铁" : "轨道交通"}</button>
            <button type="button" aria-pressed={undergroundVisible} onClick={() => { undergroundToggleRef.current(); setNavOpen(false); }} style={navModeButtonStyle(undergroundVisible)}>查看地下设施</button>
            <button type="button" onClick={() => { setNavOpen(false); setPassengerPicker("taxi"); }} style={navModeButtonStyle(false)}>🚕 打车</button>
            <button type="button" onClick={() => { setNavOpen(false); setPassengerPicker("helicopter"); }} style={navModeButtonStyle(false)}>🚁 直升机打车</button>
            <button type="button" style={navModeButtonStyle(false)} onClick={() => {
              const stop = gameRef.current?.nearbyBusStop?.();
              if (!stop) {
                setHud((h) => ({ ...h, toast: "附近没有已加载的公交站" }));
                return;
              }
              setNavOpen(false);
              if (Math.hypot(livePose.x - stop.x, livePose.z - stop.z) <= 13) setBusPicker(stop);
              else {
                setWaypoint(stop);
                setHud((h) => ({ ...h, toast: `已标记${stop.name} · 到站牌旁可选择接驳目的地` }));
              }
            }}>🚏 乘坐公交</button>
            {regionId === "sz" && <button type="button" style={navModeButtonStyle(false)} onClick={() => {
              const hall = SHENZHEN_TRANSIT_HALLS[1]!;
              setWaypoint({ name: hall.name, x: hall.door.x, z: hall.door.z });
              setNavOpen(false);
              setHud((h) => ({ ...h, toast: "已标记深圳北站 B 入口，到门口可进候车厅" }));
            }}>🚉 深圳北站</button>}
            {airportTerminal && <button type="button" onClick={onSightseeingFlight} style={navModeButtonStyle(false)}>✈️ 机场 · 观光航班</button>}
            {ferryService && <button type="button" onClick={onFerry} style={navModeButtonStyle(false)}>⛴ {ferryService.name}</button>}
            <button type="button" onClick={() => { setNavOpen(false); setCityTransitOpen(true); }} style={navModeButtonStyle(false)}>🚄 湾区城际 / 城市切换</button>
          </div>
        </section>
        <p style={{ color: "var(--dim)", fontSize: 12, lineHeight: 1.5, margin: "10px 0 0" }}>键盘 WASD / 方向键移动，Shift 跑步，空格跳跃，E 互动或上下车；手机使用左侧摇杆。点地图上的道路地点卡片可直接交互或前往。</p>
      </World2Popup>}

      {airportService && <World2Popup title={AIRPORT_SERVICES[airportService].name} onClose={() => setAirportService(null)} mobileUi={mobileUi} width={410}>
        <div style={{ display: "grid", gap: 10 }}>
          <span>{airportService === "ticket" ? "模拟观光航班 · ¥180，登机时扣款"
            : airportService === "checkIn" ? "请出示已预订的观光航班机票。"
            : airportService === "security" ? "出示登机牌后开启安检闸机。"
            : airportService === "gate303" || airportService === "gate304" ? "出示登机牌，开放后沿廊桥步行登机。"
            : airportService === "seat" ? "在候机座椅旁休息，恢复精力。" : "选择商品并结账。"}</span>
          <button type="button" style={navModeButtonStyle(true)} onClick={() => useAirportService(airportService)}>
            {airportService === "ticket" ? "预订观光机票"
              : airportService === "checkIn" ? "领取登机牌"
              : airportService === "security" ? "通过安检"
              : airportService === "gate303" || airportService === "gate304" ? "核验登机牌"
              : airportService === "seat" ? "休息片刻"
              : airportService === "cafe" ? "买拿铁 · ¥28"
              : airportService === "dutyFree" ? "买旅行礼盒 · ¥58" : "买三明治 · ¥16"}
          </button>
        </div>
      </World2Popup>}

      {passengerPicker && <World2Popup title={passengerPicker === "taxi" ? "打车到附近地点" : "直升机打车"} onClose={() => setPassengerPicker(null)} mobileUi={mobileUi} width={430}>
        <div style={{ display: "grid", gap: 7 }}>
          {mapPlaces.map((place) => ({ place, distance: Math.hypot(place.x - livePose.x, place.z - livePose.z) }))
            .filter(({ distance }) => distance >= 120 && distance < (passengerPicker === "taxi" ? 1_950 : 20_000))
            .sort((a, b) => a.distance - b.distance).slice(0, 14).map(({ place, distance }) => (
              <button key={`${place.name}:${place.x}:${place.z}`} type="button" style={legacyCardStyle} onClick={() => onPassengerDestination(passengerPicker, place)}>
                {place.name} · {(distance / 1000).toFixed(1)} km
              </button>
            ))}
        </div>
      </World2Popup>}
      {busPicker && <World2Popup title={`${busPicker.name} · ${busDestinations.some((stop) => stop.route) ? "线路站序" : "附近接驳"}`} onClose={() => setBusPicker(null)} mobileUi={mobileUi} width={410}>
        <div style={{ display: "grid", gap: 7 }}>
          {busDestinations.some((stop) => stop.route)
            ? <span>按已映射的公交线路站序前往下一站。</span>
            : <span>附近站牌可以接驳。这里还没有核对到同一条线路的站序。</span>}
          {busDestinations.map((stop) =>
            <button key={`${stop.route ?? "shuttle"}:${stop.id}`} type="button" style={legacyCardStyle}
              onClick={() => { if (gameRef.current?.queueBus?.(busPicker, stop)) setBusPicker(null); }}>
              {stop.route ? `${stop.route} · ${stop.name}` : stop.name} · ¥2
            </button>)}
          {!busDestinations.length && <span>附近暂无可接驳站点</span>}
        </div>
      </World2Popup>}
      {ferryService && ferryPicker !== null && <World2Popup title={ferryService.stops[ferryPicker].name}
        onClose={() => setFerryPicker(null)} mobileUi={mobileUi} width={390}>
        <div style={{ display: "grid", gap: 9 }}>
          <span>{ferryService.name} · 往{ferryService.stops[1 - ferryPicker]!.name}</span>
          <button type="button" style={navModeButtonStyle(true)} onClick={() => {
            setFerryQueue({ from: ferryPicker, ready: false });
            setFerryPicker(null);
          }}>候船 · 游戏票价 ¥{ferryService.fare}</button>
        </div>
      </World2Popup>}
      {ferryService && ferryQueue && nearbyFerryDock && ferryDock === ferryQueue.from && !mapView && <section className="world2-metro-boarding"
        aria-label="码头候船" role="status">
        <strong>往{ferryService.stops[1 - ferryQueue.from]!.name}</strong>
        <span>{ferryQueue.ready ? "船已靠泊，可以登船" : "请在码头候船 · 客船即将靠泊"}</span>
        {ferryQueue.ready && <button type="button" className="pc-btn" style={{ pointerEvents: "auto" }} onClick={() => {
          const from = ferryService.stops[ferryQueue.from];
          const to = ferryService.stops[1 - ferryQueue.from]!;
          void gameRef.current?.startPassenger?.("ferry", [from, to], ferryService.fare).then((started) => {
            if (started) setFerryQueue(null);
          });
        }}>登船 · ¥{ferryService.fare}</button>}
        <button type="button" className="pc-btn" style={{ pointerEvents: "auto" }} onClick={() => setFerryQueue(null)}>取消候船</button>
      </section>}
      {metroLiftPicker && <World2Popup title={railCopy.liftTitle} onClose={() => setMetroLiftPicker(null)} mobileUi={mobileUi} width={350}>
        <div style={{ display: "grid", gap: 8 }}>
          {(Object.entries(METRO_LIFT_LABELS) as [MetroLiftFloor, string][]).map(([floor, name]) =>
            <button key={floor} type="button" style={legacyCardStyle}
              disabled={floor === metroLiftPicker || (floor === "platform" && !hud.metroGateOpen)}
              onClick={() => metroLiftRun.current(floor)}>
              {name}{floor === metroLiftPicker ? " · 当前楼层" : floor === "platform" && !hud.metroGateOpen ? (railService(regionId) === "intercity" ? " · 请先检票" : " · 请先过闸") : ""}
            </button>)}
        </div>
      </World2Popup>}

      {passengerStatus && <div className="world2-current-street" role="status" style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <span>{TRIP_LABELS[passengerStatus.kind]} · {passengerStatus.destination} · {passengerStatus.progress}%</span>
        <button type="button" className="pc-btn" onClick={() => gameRef.current?.skipPassenger?.()}>跳过行程</button>
      </div>}
      {metroQueueDestination && hud.metroBoarding && !mapView && <section className="world2-metro-boarding"
        aria-label={railCopy.boarding} role="status">
        <strong>{hud.metroHall} · 往{metroQueueDestination}</strong>
        {hud.metroBoarding.stage === "waiting"
          ? <span>{hud.metroBoarding.queued} 人排队 · 列车约 {hud.metroBoarding.seconds} 秒进站</span>
          : hud.metroBoarding.stage === "boarding"
            ? <span>列车到站 · 门打开后从中间走进车厢</span>
            : <span>车门正在关闭 · 即将发车</span>}
      </section>}
      {hud.airportBoarding && !passengerStatus && !mapView && <section className="world2-metro-boarding"
        aria-label="航班登机" role="status">
        <strong>303 登机口 · 模拟观光航班</strong>
        <span>{hud.airportBoarding.stage === "waiting" ? `已核验登机牌 · 廊桥约 ${hud.airportBoarding.seconds} 秒后开放`
          : hud.airportBoarding.stage === "walk" ? "开始登机 · 跟随队伍沿廊桥走进客舱" : "已进入客舱 · 准备起飞"}</span>
      </section>}
      {hud.busWaiting && !passengerStatus && !mapView && <section className="world2-metro-boarding" aria-label="公交候车" role="status">
        <strong>公交接驳 · 往{hud.busWaiting.destination}</strong>
        <span>{hud.busWaiting.open ? "车门已打开 · 到前门上车" : `${hud.busWaiting.queued} 人排队 · 约 ${Math.max(1, hud.busWaiting.seconds)} 秒到站`}</span>
        {hud.busWaiting.canBoard && <button type="button" className="pc-btn" style={{ pointerEvents: "auto" }}
          onClick={() => { const game = gameRef.current; if (game?.character) game.boardBus?.(game.character.position()); }}>上车 · ¥2</button>}
      </section>}
      {metroLiftTravel && <section className="world2-metro-boarding" aria-label="乘坐直梯" role="status">
        <strong>直梯运行中</strong><span>前往{METRO_LIFT_LABELS[metroLiftTravel]}</span>
      </section>}

      {controlsOpen && <World2Popup title="🎮 操作与画面设置" onClose={() => setControlsOpen(false)} mobileUi={mobileUi} width={460}>
          <label style={{ display: "grid", gridColumn: "1 / -1", gridTemplateColumns: "1fr auto", gap: "5px 10px", alignItems: "center", padding: "9px 10px", marginBottom: 8, borderRadius: 12, background: "var(--surface2)", color: "var(--text)", fontSize: 13, fontWeight: 750 }}>
            <span>第三人称镜头距离 <small style={{ display: "block", color: "var(--dim)", fontWeight: 500 }}>滚轮或双指捏合也可调节；拖动旋转视角</small></span>
            <output style={{ fontVariantNumeric: "tabular-nums" }}>{(gameRef.current?.scene?.getStreetCameraDistance() ?? 6.2).toFixed(1)} m</output>
            <input aria-label="第三人称镜头距离" type="range" min="2.4" max="16" step="0.2" defaultValue={gameRef.current?.scene?.getStreetCameraDistance() ?? 6.2}
              onInput={(event) => {
                const distance = Number(event.currentTarget.value);
                gameRef.current?.scene?.setStreetCameraDistance(distance);
                const output = event.currentTarget.parentElement?.querySelector("output");
                if (output) output.value = `${distance.toFixed(1)} m`;
              }}
              style={{ gridColumn: "1 / -1", width: "100%", accentColor: "#e94228" }} />
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
            <button type="button" className="menu-item" aria-pressed={atlasOpen || mapView} onClick={() => { setControlsOpen(false); openAtlas(); }} style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--line)" }}>{mapView ? "↩ 街道" : "🗺 整片地图"}</button>
            <button type="button" className="menu-item" onClick={() => timePresetRef.current(12)} style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--line)" }}>☀️ 白天</button>
            <button type="button" className="menu-item" onClick={() => timePresetRef.current(18.5)} style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--line)" }}>🌇 黄昏</button>
            <button type="button" className="menu-item" onClick={() => timePresetRef.current(21)} style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--line)" }}>🌙 夜晚</button>
            <button type="button" className="menu-item" onClick={() => realTimeRef.current()} style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--line)" }}>🕐 北京时间</button>
            <button type="button" className="menu-item" aria-pressed={timeLapseView} onClick={() => timeLapseRef.current()} style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--line)" }}>{timeLapseView ? "⏸ 停止延时摄影" : "🎥 延时摄影"}</button>
            <button type="button" className="menu-item" aria-pressed={rainView} onClick={() => weatherToggleRef.current()} style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--line)" }}>{rainView ? "🌧 雨天" : "🌤 晴天"}</button>
            <button type="button" className="menu-item" aria-pressed={undergroundVisible} onClick={() => undergroundToggleRef.current()} style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--line)" }}>{undergroundVisible ? "🚇 隐藏地下" : "🚇 地下透视"}</button>
            <button type="button" className="menu-item" onClick={() => { const next = !audioEnabled; setAudioEnabled(next); setSound(next); }} style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--line)" }}>{audioEnabled ? "🔊 声音开" : "🔇 声音关"}</button>
            <button type="button" className="menu-item" onClick={() => { setControlsOpen(false); setCityTransitOpen(true); }} style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--line)" }}>🚄 湾区城际</button>
          </div>
      </World2Popup>}

      {legacyPanel && <World2Popup title={({ tasks: "🧭 做什么", phone: "📱 湾区生活手机", menu: "☰ 菜单与设置", feed: "🏘️ 城市动态", locals: "🧑‍🤝‍🧑 街坊在线", chat: "💬 城市聊天", ranks: "🏆 城市排行", parties: "🎉 街区组局", gigs: "💼 同城零工", career: "🧭 求职与职业", stamps: "🎫 城市集章", store: "✨ 外观商店", guide: "📖 湾区图鉴与操作" } as const)[legacyPanel]} onClose={() => setLegacyPanel(null)} mobileUi={mobileUi} width={580}>
        <div style={{ display: "flex", flexDirection: "column", minHeight: 80 }}>

        {legacyPanelError && <div role="alert" style={{ marginTop: 9, padding: 8, borderRadius: 10, background: "#ffe8df", color: "#91361f", fontSize: 12 }}>{legacyPanelError}</div>}
        <div style={{ overflowY: "auto", minHeight: 80, padding: "10px 2px 2px" }}>
          {legacyPanel === "tasks" && <div style={{ display: "grid", gap: 8 }}>
            <article style={legacyCardStyle}><b>🧧 每日签到</b><p style={{ margin: "5px 0", ...legacyDimStyle }}>按 1.0 规则领取每日奖励：¥30 与精力 +10。</p><button type="button" disabled={legacySignedInToday() || legacySigninBusy} onClick={() => void claimLegacySignin()} style={{ ...btnStyle, background: legacySignedInToday() ? "#e8e1d7" : "#e94228", color: legacySignedInToday() ? "#786f63" : "white", opacity: legacySigninBusy ? 0.65 : 1 }}>{legacySignedInToday() ? "✅ 今日已签到（明天再来）" : legacySigninBusy ? "签到中…" : "🧧 每日签到 · 领 ¥30 + 精力 10"}</button></article>
            <article style={legacyCardStyle}><b>📋 每日任务 · {dailyMissionsForToday(dailyMissions).done.length}/4 完成</b><div style={{ display: "grid", gap: 6, marginTop: 7 }}>{([ ["work", "💼 上班打卡一次", 20], ["meal", "🍜 好好吃一顿饭", 15], ["scenic", "📸 风景打卡一处", 25], ["chat", "💬 和一位街坊聊聊", 15] ] as const).map(([id, label, reward]) => {
              const state = dailyMissionsForToday(dailyMissions);
              const done = state.done.includes(id);
              const claimed = state.claimed.includes(id);
              return <div key={id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 8px", borderRadius: 9, background: "rgba(245,239,228,.8)" }}><span style={{ flex: 1 }}>{label} <small style={legacyDimStyle}>{claimed ? "· 已领奖" : done ? "· 已完成" : "· 未完成"}</small></span>{claimed ? <span>✅</span> : done ? <button type="button" disabled={dailyClaimBusy !== null} onClick={() => void claimLegacyDailyMission(id)} style={{ ...btnStyle, padding: "5px 9px", background: "#e6b93f", color: "#3e2d00" }}>{dailyClaimBusy === id ? "领取中…" : `领 ¥${reward}`}</button> : <small style={legacyDimStyle}>¥{reward}</small>}</div>;
            })}</div><small style={{ display: "block", marginTop: 6, ...legacyDimStyle }}>工作、购买食物、首次地点打卡和聊天会自动记进度。</small></article>
            <article style={legacyCardStyle}><b>📦 {hud.taskState === "idle" || hud.taskState === "expired" ? "附近配送" : hud.taskState === "delivered" ? "配送已送达" : "正在配送"}</b><p style={{ margin: "5px 0", lineHeight: 1.5 }}>{hud.objective}</p>{(hud.taskState === "idle" || hud.taskState === "expired") && <button type="button" onClick={onAcceptTask} style={{ ...btnStyle, background: "#e94228", color: "white" }}>接配送单</button>}{hud.taskState === "delivered" && <button type="button" onClick={onSettleTask} style={btnStyle}>结算配送工资</button>}</article>
            <article style={legacyCardStyle}><b>🏢 {activeWorkplaceLabel}</b><p style={{ margin: "5px 0", ...legacyDimStyle }}>地点：{activeOfficeLabel} · 进度 {hud.jobProgressHours.toFixed(1)} / {OFFICE_SHIFT_HOURS} 小时 · 已完成 {hud.jobShifts} 班 · 每班 ¥{OFFICE_SHIFT_PAY}</p><button type="button" onClick={onToggleJob} style={btnStyle}>{hud.jobWorking ? "暂停上班" : hud.jobProgressHours >= OFFICE_SHIFT_HOURS ? "领取工资" : "开始上班"}</button></article>
            <article style={legacyCardStyle}><b>今日状态</b><p style={{ margin: "5px 0 0", ...legacyDimStyle }}>饱腹 {Math.round(hud.hunger)} · 精力 {Math.round(hud.energy)} · 心情 {Math.round(hud.mood)}</p></article>
          </div>}
          {legacyPanel === "phone" && <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>{([["🏘️", "城市动态", "feed"], ["🧑‍🤝‍🧑", "街坊", "locals"], ["💬", "城市聊天", "chat"], ["💼", "找工作", "career"], ["🧰", "同城零工", "gigs"], ["🎉", "街区组局", "parties"], ["🏆", "城市排行", "ranks"], ["🚄", "湾区出行", "transit"], ["✨", "外观商店", "store"]] as const).map(([icon, label, panel]) => <button key={label} type="button" onClick={() => { if (panel === "transit") { setLegacyPanel(null); setCityTransitOpen(true); } else openLegacyPanel(panel); }} style={{ ...legacyCardStyle, textAlign: "left", cursor: "pointer" }}>{icon}　<b>{label}</b></button>)}</div>}
          {legacyPanel === "menu" && <div style={{ display: "grid", gap: 8 }}><button type="button" onClick={() => { const next = !audioEnabled; setAudioEnabled(next); setSound(next); }} style={legacyCardStyle}>{audioEnabled ? "🔊 关闭声音" : "🔇 开启声音"}</button><button type="button" onClick={() => { setLegacyPanel(null); setControlsOpen(true); }} style={legacyCardStyle}>🎮 操作说明与画面设置</button><button type="button" onClick={goBackTo10} style={legacyCardStyle}>🌆 返回 1.0 湾区俯瞰地图</button></div>}
          {legacyPanel === "feed" && <div style={{ display: "grid", gap: 8 }}>{legacyWorld?.feed.length ? legacyWorld.feed.map((item) => <article key={item.id} style={legacyCardStyle}><b>{item.playerName}</b><div style={{ marginTop: 3, lineHeight: 1.5 }}>{item.text}</div><small style={legacyDimStyle}>{new Date(item.createdAt).toLocaleString()}</small></article>) : <div style={legacyDimStyle}>{legacyWorld ? "这座城市暂时还没有新动态。" : "正在载入城市动态…"}</div>}</div>}
          {legacyPanel === "locals" && <div style={{ display: "grid", gap: 7 }}>
            {legacyGiftInbox.length > 0 && <article style={{ ...legacyCardStyle, borderColor: "#e3b943" }}><b>🎁 收到的礼物 · {legacyGiftInbox.length}</b><div style={{ display: "grid", gap: 6, marginTop: 7 }}>{legacyGiftInbox.map((gift) => {
              const labels: Record<string, string> = { tea: "🧋 奶茶", breakfast: "🥟 早餐", hongbao: "🧧 红包", referral: "🤝 公司内推", share: `💴 店铺分成 ¥${gift.amount}`, invite: "🎉 邀请奖励" };
              return <div key={gift.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 8px", borderRadius: 9, background: "#fff9e8" }}><span style={{ flex: 1, fontSize: 12 }}><b>{gift.fromName}</b> 送来{labels[gift.kind] ?? "🎁 礼物"}</span><button type="button" disabled={claimingLegacyGift !== null} onClick={() => void claimLegacyGift(gift.id)} style={{ ...btnStyle, padding: "5px 8px" }}>{claimingLegacyGift === gift.id ? "领取中…" : "领取"}</button></div>;
            })}</div></article>}
            {(loadWorld2Save().referrals?.length ?? 0) > 0 && <article style={legacyCardStyle}><b>🤝 收到的公司内推</b><p style={{ margin: "5px 0 0", ...legacyDimStyle }}>{loadWorld2Save().referrals!.join("、")} · 已保存在 3D 存档；当前可使用求职面板投递，内推加成尚未接入录用计算。</p></article>}
            {legacyWorld?.online.filter((person) => person.cityKey === cityId && person.id !== legacyMe && person.name !== localPlayerIdentity().name).map((person) => <article key={person.id} style={legacyCardStyle}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><span>{person.emoji} <b>{person.name}</b>{person.title ? ` · ${person.title}` : ""}</span><span style={legacyDimStyle}>第 {person.gameDay} 天 · {person.status === "playing" ? "在线" : "刚刚在线"}</span></div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 7 }}>
                <button type="button" disabled={legacyGiftBusy || hud.money < 18} onClick={() => void sendLegacyGift(person.id, person.name, "tea")} style={btnStyle}>🧋 奶茶 ¥18</button>
                <button type="button" disabled={legacyGiftBusy || hud.money < 12} onClick={() => void sendLegacyGift(person.id, person.name, "breakfast")} style={btnStyle}>🥟 早餐 ¥12</button>
                <button type="button" disabled={legacyGiftBusy || hud.money < 88} onClick={() => void sendLegacyGift(person.id, person.name, "hongbao")} style={btnStyle}>🧧 红包 ¥88</button>
                {legacyEmployerId() !== "startup" && legacyEmployerId() !== person.employer && <button type="button" disabled={legacyGiftBusy} onClick={() => void sendLegacyGift(person.id, person.name, "referral")} style={btnStyle}>🤝 内推</button>}
              </div>
            </article>)}
            {legacyWorld && legacyWorld.online.filter((person) => person.cityKey === cityId && person.id !== legacyMe && person.name !== localPlayerIdentity().name).length === 0 && <div style={legacyDimStyle}>当前城市还没有其他在线玩家；礼物会在对方下次上线时送达。</div>}
            {!legacyWorld && <div style={legacyDimStyle}>正在载入街坊列表…</div>}
          </div>}
          {legacyPanel === "chat" && <><div style={{ display: "grid", gap: 7, maxHeight: 330, overflowY: "auto" }}>{legacyWorld?.chat.map((line) => <div key={line.id} style={legacyCardStyle}><b>{line.playerName}</b><span style={legacyDimStyle}> · {new Date(line.createdAt).toLocaleTimeString()}</span><div style={{ marginTop: 3, lineHeight: 1.5 }}>{line.body}</div></div>)}{!legacyWorld && <div style={legacyDimStyle}>正在载入聊天…</div>}</div><form onSubmit={(event) => void sendLegacyChat(event)} style={{ display: "flex", gap: 7, marginTop: 10 }}><input value={legacyChatDraft} onChange={(event) => setLegacyChatDraft(event.target.value)} maxLength={120} placeholder="说点什么…" style={{ flex: 1, minWidth: 0, border: "1px solid #c9bba8", borderRadius: 12, padding: "9px 11px", background: "white", color: "#1b1a18" }} /><button type="submit" disabled={legacyChatSending || !legacyChatDraft.trim()} style={{ ...btnStyle, background: "#e94228", color: "white", opacity: legacyChatSending ? 0.6 : 1 }}>{legacyChatSending ? "发送中…" : "发送"}</button></form></>}
          {legacyPanel === "ranks" && <div style={{ display: "grid", gap: 7 }}>{legacyWorld?.leaderboard.map((person, index) => <div key={person.id} style={{ ...legacyCardStyle, display: "flex", justifyContent: "space-between", gap: 10 }}><span><b>#{index + 1}</b>　{person.emoji} {person.name}</span><b>¥{person.money.toLocaleString()}</b></div>)}{legacyWorld && !legacyWorld.leaderboard.length && <div style={legacyDimStyle}>排行数据暂时为空。</div>}</div>}
          {legacyPanel === "parties" && <><button type="button" onClick={() => void createLegacyParty()} style={{ ...btnStyle, width: "100%", background: "#e94228", color: "white", marginBottom: 9 }}>＋ 发起 3D 街区同行</button><div style={{ display: "grid", gap: 8 }}>{legacyParties.map((party) => <article key={party.id} style={legacyCardStyle}><div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><b>{party.hostName} · {party.locName}</b><span>{party.status === "open" ? "招募中" : party.status === "playing" ? "进行中" : "刚结束"}</span></div><div style={{ margin: "5px 0", ...legacyDimStyle }}>{party.members.map((member) => `${member.emoji} ${member.name}`).join("　·　")}</div>{party.status === "open" && <button type="button" onClick={() => void joinLegacyParty(party.id)} style={btnStyle}>加入</button>}</article>)}{!legacyParties.length && <div style={legacyDimStyle}>附近还没有组局，发起一局邀请街坊同行。</div>}</div></>}
          {legacyPanel === "career" && <div style={{ display: "grid", gap: 9 }}>
            <article style={legacyCardStyle}><div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}><b>🧭 就业服务中心</b><span>技能 {careerLife.flat.skill} · 面试 {careerLife.flat.interviewReady}/100</span></div><p style={{ margin: "5px 0", ...legacyDimStyle }}>{careerLife.flat.employedListingId ? `当前职业：${careerBoard.find((job) => job.id === careerLife.flat.employedListingId)?.title[0] ?? careerLife.flat.employedListingId} · 服务端已录用` : "当前未录用岗位"}；投递、面试、试工、培训和补贴由服务端保存。</p>
              {INTERVIEW_QUESTIONS.slice(0, 3).map((question, questionIndex) => <div key={questionIndex} style={{ marginTop: 8 }}><b>{question.q[0]}</b><div style={{ display: "grid", gap: 4, marginTop: 4 }}>{question.opts.map((option, optionIndex) => <button key={optionIndex} type="button" onClick={() => setCareerAnswers((current) => current.map((pick, i) => i === questionIndex ? optionIndex : pick))} style={{ ...legacyCardStyle, textAlign: "left", cursor: "pointer", borderColor: careerAnswers[questionIndex] === optionIndex ? "#e94228" : "#ded4c6", background: careerAnswers[questionIndex] === optionIndex ? "#fff0e9" : "rgba(255,255,255,.72)" }}>{option.t[0]}</button>)}</div></div>)}
              <button type="button" disabled={careerBusy !== null} onClick={() => void careerAction("interview")} style={{ ...btnStyle, marginTop: 8, background: "#e94228", color: "white" }}>{careerBusy?.startsWith("interview") ? "面试记录中…" : "完成模拟面试"}</button>
            </article>
            <article style={legacyCardStyle}><b>🧑‍🏫 就业指导 · 给自己选一条路线</b><p style={{ margin: "4px 0 8px", ...legacyDimStyle }}>接受后写入 3D 角色的服务端生活档案；建议不锁定行动，可随时选择其他路线。</p>
              {(() => { const selected = COUNSELOR_ROUTES.find((route) => route.id === careerLife.flat.routeId); return selected ? <div style={{ ...legacyCardStyle, marginBottom: 8, padding: 9, borderColor: "#e5a91b" }}><b>{selected.emoji} 当前建议：{selected.title[0]}</b><div style={{ marginTop: 4, ...legacyDimStyle }}>{selected.basedOn[0]}</div>{selected.steps.map((step, index) => <div key={index} style={{ marginTop: 4, ...legacyDimStyle }}>{index + 1}. {step[0]}</div>)}</div> : null; })()}
              <div style={{ display: "grid", gap: 6 }}>{COUNSELOR_ROUTES.map((route) => <button key={route.id} type="button" disabled={careerBusy !== null} onClick={() => void careerAction("guidance", route.id)} style={{ ...btnStyle, textAlign: "left" }}>{route.emoji} {route.title[0]}{careerLife.flat.routeId === route.id ? " · 已选" : " · 约免费指导"}</button>)}</div>
            </article>
            <article style={legacyCardStyle}><b>🎓 职业技能培训 · 每日补贴 ¥30</b><p style={{ margin: "4px 0 7px", ...legacyDimStyle }}>课程报名、每日签到、补贴和结业技能由服务端记账；同一课程每天只能签到一次。</p><div style={{ display: "grid", gap: 7 }}>{COURSES.map((course) => {
              const progress = careerLife.flat.courses.find((entry) => entry.id === course.id);
              const activeCourse = careerLife.flat.courses.find((entry) => !entry.done);
              return <div key={course.id} style={{ ...legacyCardStyle, padding: 9 }}><div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><b>{course.emoji} {course.name[0]}</b><span style={legacyDimStyle}>{course.days} 天 · 技能 +{course.skillGain}</span></div><div style={{ margin: "3px 0 6px", ...legacyDimStyle }}>{course.desc[0]}</div>{progress?.done ? <b style={{ color: "#168557" }}>✓ 已结业</b> : progress ? <><div style={legacyDimStyle}>服务端进度 {progress.allowancePaid}/{course.days} 天</div><button type="button" disabled={careerBusy !== null} onClick={() => void careerAction("course-day", course.id)} style={{ ...btnStyle, marginTop: 6 }}>{careerBusy === `course-day:${course.id}` ? "签到中…" : "记录今天培训"}</button></> : !activeCourse ? <button type="button" disabled={careerBusy !== null} onClick={() => void careerAction("course-enroll", course.id)} style={btnStyle}>{careerBusy === `course-enroll:${course.id}` ? "报名中…" : "免费报名"}</button> : <span style={legacyDimStyle}>完成当前课程后可报名</span>}</div>;
            })}</div></article>
            {careerLife.flat.trial && <article style={{ ...legacyCardStyle, borderColor: "#e5a91b" }}><b>🧰 试工进行中 · {careerBoard.find((job) => job.id === careerLife.flat.trial?.listingId)?.title[0] ?? careerLife.flat.trial.listingId}</b><div style={{ margin: "5px 0", ...legacyDimStyle }}>服务端已记 {careerLife.flat.trial.daysWorked}/3 天；同一游戏日不能重复记工。</div><div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}><button type="button" disabled={careerBusy !== null} onClick={() => void careerAction("trial-day", careerLife.flat.trial!.listingId)} style={btnStyle}>记录今天试工</button>{careerLife.flat.trial.daysWorked >= 3 && <button type="button" disabled={careerBusy !== null} onClick={() => void careerAction("trial-finish", careerLife.flat.trial!.listingId)} style={{ ...btnStyle, background: "#e94228", color: "white" }}>服务端结算录用结果</button>}</div></article>}
            {careerBoard.map((job) => {
              const application = careerLife.flat.applications.find((item) => item.listingId === job.id);
              const pay = Math.round(job.payDay * (job.cityMul?.[cityId] ?? 1));
              return <article key={job.id} style={legacyCardStyle}><div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><b>{job.emoji} {job.title[0]}</b><b>¥{pay}/天</b></div><div style={{ margin: "4px 0", ...legacyDimStyle }}>{job.desc[0]}</div><div style={{ margin: "4px 0 7px", ...legacyDimStyle }}>{application ? `申请状态：${({ applied: "已投递", trial: "试工中", hired: "已录用", left: "已结束" } as Record<string, string>)[application.status] ?? application.status}` : job.path[0]}</div>{!application && <button type="button" disabled={careerBusy !== null} onClick={() => void careerAction("apply", job.id)} style={btnStyle}>投递简历</button>}{application?.status === "applied" && !careerLife.flat.trial && <button type="button" disabled={careerBusy !== null} onClick={() => void careerAction("trial-start", job.id)} style={btnStyle}>开始试工</button>}{application?.status === "hired" && <button type="button" disabled={careerBusy !== null} onClick={() => void careerAction("work-shift", job.id)} style={{ ...btnStyle, marginTop: 6, background: "#168557", color: "white" }}>{careerBusy === `work-shift:${job.id}` ? "服务端结算中…" : `上班打卡 · 领取今日工资 ¥${pay}`}</button>}</article>;
            })}
            {!careerBoard.length && <div style={legacyDimStyle}>正在读取服务端职位板…</div>}
          </div>}
          {legacyPanel === "gigs" && <div style={{ display: "grid", gap: 10 }}>
            <div style={{ ...legacyCardStyle, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}><span>同城托管工钱 · 可领取 <b>¥{legacyGigs?.unclaimed ?? 0}</b></span><button type="button" onClick={() => void claimLegacyGigPay()} disabled={legacyGigBusy || !legacyGigs?.unclaimed} style={{ ...btnStyle, opacity: legacyGigBusy || !legacyGigs?.unclaimed ? 0.55 : 1 }}>领取工钱</button></div>
            <form onSubmit={(event) => void postLegacyGig(event)} style={{ ...legacyCardStyle, display: "grid", gridTemplateColumns: "1fr 90px auto", gap: 7, alignItems: "center" }}><input value={legacyGigTitle} onChange={(event) => setLegacyGigTitle(event.target.value)} minLength={2} maxLength={30} placeholder="发布一份同城零工" style={legacyInputStyle} /><input type="number" min={30} max={500} step={10} value={legacyGigPay} onChange={(event) => setLegacyGigPay(Math.max(30, Math.min(500, Number(event.target.value) || 30)))} aria-label="工钱" style={legacyInputStyle} /><button type="submit" disabled={legacyGigBusy || legacyGigTitle.trim().length < 2} style={{ ...btnStyle, background: "#e94228", color: "white" }}>发布</button><small style={{ ...legacyDimStyle, gridColumn: "1 / -1" }}>¥30–¥500；发布后工钱由服务端托管。接单与发布需要绑定账号。</small></form>
            <section><b>附近可接</b><div style={{ display: "grid", gap: 7, marginTop: 6 }}>{legacyGigs?.open.map((gig) => <article key={gig.id} style={legacyCardStyle}><div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><b>{gig.title}</b><b>¥{gig.pay}</b></div><div style={{ ...legacyDimStyle, margin: "4px 0 7px" }}>{gig.employer.emoji} {gig.employer.name} · {WORLD_CITY_NAMES[cityId]}</div><button type="button" disabled={legacyGigBusy} onClick={() => void actOnLegacyGig(gig.id, "take")} style={btnStyle}>接下这份活</button></article>)}{legacyGigs && !legacyGigs.open.length && <div style={legacyDimStyle}>当前城市没有待接的零工。</div>}{!legacyGigs && <div style={legacyDimStyle}>正在载入零工…</div>}</div></section>
            <section><b>我的零工</b><div style={{ display: "grid", gap: 7, marginTop: 6 }}>{legacyGigs?.mine.map((gig) => {
              const status = ({ open: "招募中", taken: "工作中", delivered: "等待雇主确认", paid: "已结算", disputed: "陪审处理中", refunded: "已退款" } as Record<string, string>)[gig.status] ?? gig.status;
              const action = gig.status === "open" && gig.role === "employer" ? "cancel" : gig.status === "taken" && gig.role === "worker" ? "deliver" : gig.status === "delivered" && gig.role === "employer" ? "confirm" : null;
              const label = action === "cancel" ? "撤销并退款" : action === "deliver" ? "提交交付" : action === "confirm" ? "确认并付款" : "";
              return <article key={gig.id} style={legacyCardStyle}><div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><b>{gig.title}</b><b>¥{gig.pay}</b></div><div style={{ ...legacyDimStyle, margin: "4px 0" }}>{status} · {gig.role === "employer" ? `雇主：${gig.worker ? `${gig.worker.emoji} ${gig.worker.name}` : "你"}` : gig.role === "worker" ? `雇主：${gig.employer.emoji} ${gig.employer.name}` : "同城订单"}</div>{gig.status === "taken" && gig.role === "worker" && gig.canDeliverAt && <small style={legacyDimStyle}>预计可交付：{new Date(gig.canDeliverAt).toLocaleTimeString()}</small>}{action && <div style={{ display: "flex", gap: 6, marginTop: 7 }}><button type="button" disabled={legacyGigBusy || (action === "deliver" && !!gig.canDeliverAt && Date.now() < Date.parse(gig.canDeliverAt))} onClick={() => void actOnLegacyGig(gig.id, action)} style={btnStyle}>{label}</button>{gig.status === "delivered" && gig.role === "employer" && <button type="button" disabled={legacyGigBusy} onClick={() => void actOnLegacyGig(gig.id, "dispute")} style={btnStyle}>发起纠纷</button>}</div>}</article>;
            })}{legacyGigs && !legacyGigs.mine.length && <div style={legacyDimStyle}>还没有你参与的零工。</div>}</div></section>
            <section><b>同城陪审</b><div style={{ display: "grid", gap: 7, marginTop: 6 }}>{legacyGigs?.jury.map((gig) => <article key={gig.id} style={legacyCardStyle}><b>{gig.title} · ¥{gig.pay}</b><div style={{ ...legacyDimStyle, margin: "4px 0 7px" }}>纠纷：{gig.reason ?? "双方对交付有分歧"} · 你的票：{gig.myVote === "worker" ? "支持接活方" : gig.myVote === "employer" ? "支持雇主" : "未投"}</div><div style={{ display: "flex", gap: 6 }}><button type="button" disabled={legacyGigBusy} onClick={() => void voteLegacyGig(gig.id, "worker")} style={btnStyle}>支持接活方</button><button type="button" disabled={legacyGigBusy} onClick={() => void voteLegacyGig(gig.id, "employer")} style={btnStyle}>支持雇主</button></div></article>)}{legacyGigs && !legacyGigs.jury.length && <div style={legacyDimStyle}>目前没有需要你裁定的同城纠纷。</div>}</div></section>
          </div>}
          {legacyPanel === "stamps" && (() => {
            const meta = loadMeta();
            const previousWeek = meta.week.key;
            rollWeek(meta);
            if (meta.week.key !== previousWeek) saveMeta(meta);
            const lines = metroLinesForCity(cityId).filter((line, index, all) => all.findIndex((item) => item.id === line.id) === index);
            const stationNames = [...new Set(lines.flatMap((line) => line.stations.map((station) => station.name).filter((name) => !name.endsWith("方向"))))];
            const collected = stationNames.filter((name) => meta.stamps.includes(name)).length;
            const cityLocations = getLocations(cityId).filter((location) => location.id !== "home");
            const visitedLocations = cityLocations.filter((location) => meta.atlas.includes(`${cityId}:${location.id}`)).length;
            const equippedTitle = meta.title;
            const unlockedAchievements = ACHIEVEMENTS.filter((achievement) => meta.achievements.includes(achievement.id));
            const today = dateKey();
            const loginReward = streakReward(meta.streak.count);
            const streakClaimed = meta.streak.claimed === today;
            return <div style={{ display: "grid", gap: 10 }}>
              <article style={legacyCardStyle}>
                <b>🔥 连续上线第 {meta.streak.count} 天</b>
                <p style={{ margin: "5px 0 8px", ...legacyDimStyle }}>最长连续 {meta.streak.best} 天 · 按真实日历计算</p>
                <button type="button" disabled={streakClaimed || streakRewardBusy} onClick={() => {
                  if (streakRewardBusy) return;
                  setStreakRewardBusy(true);
                  void api.claimReward({ playerId: localPlayerIdentity().playerId, kind: "streak", device: deviceId() || undefined }).then((result) => {
                    if (!result.ok) {
                      setHud((h) => ({ ...h, toast: result.error ?? "连续上线奖励领取失败" }));
                      return;
                    }
                    const next = loadMeta();
                    next.streak.claimed = today;
                    next.streak.count = Math.max(next.streak.count, result.n);
                    next.streak.best = Math.max(next.streak.best, result.n);
                    saveMeta(next);
                    const game = gameRef.current;
                    if (game) {
                      game.ledger.credit(result.money);
                      game.needs.adjust(0, result.energy, 0);
                      setHud((h) => ({ ...h, money: game.ledger.money, energy: game.needs.energy, toast: `连续上线奖励到账 · +¥${result.money}${result.energy ? ` · 精力 +${result.energy}` : ""}` }));
                    }
                    setLegacyStoreRefresh((value) => value + 1);
                  }).catch(() => setHud((h) => ({ ...h, toast: "网络错误，奖励未领取，请重试" }))).finally(() => setStreakRewardBusy(false));
                }} style={{ ...btnStyle, background: streakClaimed ? "#e8e1d7" : "#e94228", color: streakClaimed ? "#786f63" : "white", opacity: streakRewardBusy ? 0.7 : 1 }}>{streakClaimed ? "✅ 今日连续上线奖励已领取" : streakRewardBusy ? "领取中…" : `领取连续上线奖励 · ¥${loginReward.money}${loginReward.energy ? ` + 精力 ${loginReward.energy}` : ""}`}</button>
              </article>
              <article style={legacyCardStyle}>
                <b>🎫 地铁集章 · {GBA_REGION_NAMES[cityId]} {collected}/{stationNames.length} 站</b>
                <div style={{ height: 7, marginTop: 8, overflow: "hidden", borderRadius: 8, background: "#e8e1d7" }}><div style={{ width: `${stationNames.length ? Math.round(collected / stationNames.length * 100) : 0}%`, height: "100%", background: "#e94228" }} /></div>
                <p style={{ margin: "7px 0 0", ...legacyDimStyle }}>乘坐地铁到站后自动盖章；进度与 1.0 共用本机存档。已完成线路 {meta.linesDone.length} 条。</p>
              </article>
              <article style={legacyCardStyle}>
                <b>🎯 本周目标 · 周一重置</b>
                <div style={{ display: "grid", gap: 6, marginTop: 8 }}>{WEEKLY_GOALS.map((goal) => {
                  const progress = Math.min(meta.week.prog[goal.id] ?? 0, goal.target);
                  const claimed = meta.week.claimed.includes(goal.id);
                  const ready = progress >= goal.target;
                  return <div key={goal.id} style={{ display: "flex", alignItems: "center", gap: 7, padding: "6px 7px", borderRadius: 9, background: "#f5f1eb" }}>
                    <span>{goal.emoji}</span><span style={{ flex: 1, fontSize: 11, fontWeight: 700 }}>{goal.name} · {progress}/{goal.target}</span>
                    <button type="button" disabled={!ready || claimed} onClick={() => {
                      const game = gameRef.current;
                      if (!game) return;
                      const next = loadMeta();
                      rollWeek(next);
                      const currentProgress = next.week.prog[goal.id] ?? 0;
                      if (currentProgress < goal.target || next.week.claimed.includes(goal.id)) return;
                      next.week.claimed = [...next.week.claimed, goal.id];
                      saveMeta(next);
                      game.ledger.credit(goal.reward);
                      setHud((h) => ({ ...h, money: game.ledger.money, toast: `周目标完成 · 奖励 ¥${goal.reward}` }));
                      setLegacyStoreRefresh((value) => value + 1);
                    }} style={{ ...btnStyle, padding: "5px 8px", opacity: !ready || claimed ? 0.55 : 1 }}>{claimed ? "已领取" : `领 ¥${goal.reward}`}</button>
                  </div>;
                })}</div>
              </article>
              <div style={{ display: "grid", gap: 6 }}>{lines.map((line) => {
                const names = [...new Set(line.stations.map((station) => station.name).filter((name) => !name.endsWith("方向")))];
                const got = names.filter((name) => meta.stamps.includes(name)).length;
                const done = meta.linesDone.includes(line.id);
                return <details key={`${line.city}-${line.id}-${line.short}`} style={{ ...legacyCardStyle, padding: "8px 10px" }}>
                  <summary style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontWeight: 800 }}><span style={{ width: 10, height: 10, flex: "0 0 auto", borderRadius: "50%", background: line.colorCss }} /><span style={{ flex: 1 }}>{line.short}</span><span style={legacyDimStyle}>{got}/{names.length}</span>{done && <span>🏁</span>}</summary>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 8 }}>{names.map((name) => {
                    const hasStamp = meta.stamps.includes(name);
                    return <span key={name} style={{ padding: "3px 7px", borderRadius: 99, fontSize: 11, fontWeight: 700, color: hasStamp ? "white" : "#786f63", background: hasStamp ? line.colorCss : "transparent", border: hasStamp ? "1px solid transparent" : "1px solid #ded4c6" }}>{name}</span>;
                  })}</div>
                </details>;
              })}</div>
              <details style={legacyCardStyle}>
                <summary style={{ cursor: "pointer", fontWeight: 800 }}>📖 {GBA_REGION_NAMES[cityId]}地点图鉴 · {visitedLocations}/{cityLocations.length}</summary>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 5, marginTop: 8 }}>
                  {cityLocations.map((location) => {
                    const visited = meta.atlas.includes(`${cityId}:${location.id}`);
                    return <span key={location.id} style={{ overflow: "hidden", padding: "5px 7px", borderRadius: 8, textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 11, color: visited ? "#276749" : "#786f63", background: visited ? "#e5f4e8" : "#f5f1eb" }}>{visited ? "✓" : "○"} {location.name}</span>;
                  })}
                </div>
                <p style={{ margin: "7px 0 0", ...legacyDimStyle }}>靠近并互动后记录；该进度与 1.0 的城市地点图鉴共用。</p>
              </details>
              <article style={legacyCardStyle}>
                <b>🏅 已解锁成就与称号</b>
                <p style={{ margin: "5px 0 8px", ...legacyDimStyle }}>{equippedTitle ? `当前佩戴：${equippedTitle}` : "尚未佩戴称号"} · 点击已解锁成就即可佩戴或摘下。</p>
                {unlockedAchievements.length ? <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{unlockedAchievements.map((achievement) => <button key={achievement.id} type="button" aria-pressed={equippedTitle === achievement.title} onClick={() => { const next = loadMeta(); next.title = next.title === achievement.title ? null : achievement.title; saveMeta(next); setLegacyStoreRefresh((value) => value + 1); }} style={{ ...btnStyle, borderColor: equippedTitle === achievement.title ? "#dba900" : undefined }}>{achievement.emoji} {achievement.title}{equippedTitle === achievement.title ? " ✓" : ""}</button>)}</div> : <span style={legacyDimStyle}>继续乘坐地铁、探索地点并完成生活目标来解锁。</span>}
              </article>
            </div>;
          })()}
          {legacyPanel === "store" && <div style={{ display: "grid", gap: 8 }}>
            <div style={{ ...legacyCardStyle, display: "flex", justifyContent: "space-between", alignItems: "center" }}><b>✨ {legacyStore?.stars ?? 0} 星光</b><button type="button" onClick={() => setStoreAccountOpen(true)} style={btnStyle}>账号</button></div>
            {legacyStore?.ok ? legacyStore.shop.map((item) => {
              const owned = legacyStore.owned.includes(item.id);
              return <div key={item.id} style={{ ...legacyCardStyle, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}><span><b>{item.label}</b><small style={{ display: "block", ...legacyDimStyle }}>{item.stars} ✨</small></span>{owned ? <button type="button" onClick={() => void equipLegacyLook(legacyStore.equipped === item.id ? null : item.id)} style={btnStyle}>{legacyStore.equipped === item.id ? "已装备" : "装备"}</button> : <button type="button" onClick={() => void buyLegacyLook(item.id)} disabled={legacyStore.stars < item.stars} style={{ ...btnStyle, opacity: legacyStore.stars < item.stars ? 0.5 : 1 }}>购买</button>}</div>;
            }) : <div style={legacyCardStyle}>{accountToken() ? "正在载入账号商店…" : "登录后可购买并装备昵称颜色与称号外观。"}</div>}
          </div>}
          {legacyPanel === "guide" && <div style={{ display: "grid", gap: 8 }}><div style={legacyCardStyle}><b>{GBA_REGION_NAMES[regionId]}街区</b><p style={{ margin: "5px 0 0", lineHeight: 1.6 }}>{regionId === cityId ? CITY_DISTRICT_COPY[cityId] : `${GBA_REGION_NAMES[regionId]}区域当前加载 OSM 道路与建筑数据；生活地点和室内内容仍在建设中。`}</p></div><div style={legacyCardStyle}><b>移动与驾驶</b><p style={{ margin: "5px 0 0", lineHeight: 1.6 }}>WASD / 方向键移动，Shift 奔跑，空格跳跃；E 互动，上下车。手机用左摇杆移动，拖动屏幕转动镜头。</p></div><div style={legacyCardStyle}><b>湾区生活</b><p style={{ margin: "5px 0 0", lineHeight: 1.6 }}>到办公室上班、到店消费、接配送单；走到住宅门口租房，再用家具面板装修。地图、昼夜、天气和地下层按钮在底部工具栏。</p></div><button type="button" onClick={goBackTo10} style={btnStyle}>查看 1.0 完整图鉴</button></div>}
        </div>
        </div>
      </World2Popup>}

      {talk && <World2Popup title={`${talk.npc.emoji} ${talk.npc.name}`} onClose={() => setTalk(null)} mobileUi={mobileUi} width={480}>
        <div style={{ display: "grid", gap: 8 }}>
          <div aria-live="polite" style={{ display: "grid", gap: 7, maxHeight: 300, overflowY: "auto" }}>
            {talk.lines.map((line, index) => <article key={`${index}-${line.who}`} style={legacyCardStyle}>
              <b>{line.who}</b><div style={{ marginTop: 4, lineHeight: 1.55 }}>{line.text}</div>
            </article>)}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
            {CHAT_ACTIONS.map((action) => <button key={action.id} type="button" onClick={() => onTalkAction(action.id)} style={navModeButtonStyle(false)}>{action.label}</button>)}
          </div>
        </div>
      </World2Popup>}

      {shopOpen && gameRef.current?.interiors?.current?.layout === "market" &&
        <World2Popup title={gameRef.current.interiors.current.name} onClose={() => setShopOpen(false)} mobileUi={mobileUi} width={400}>
          <div style={{ display: "grid", gap: 7 }}>
            {[["矿泉水", 3, 3], ["饼干", 9, 11], ["三明治", 16, 22]].map(([name, price, hunger]) =>
              <button key={name} type="button" style={legacyCardStyle} onClick={() => {
                const game = gameRef.current;
                if (!game) return;
                if (!game.ledger.debit(Number(price))) { syncNeeds("余额不足"); return; }
                game.needs.enjoy(Number(hunger), 2);
                syncNeeds(`已购买${name} · ¥${price}`);
              }}>{name} · ¥{price}</button>)}
          </div>
        </World2Popup>}
      {shopOpen && gameRef.current && gameRef.current.interiors?.current?.layout !== "market" && <World2Popup title={`🧋 ${gameRef.current.interiors?.current?.id.startsWith("commercial:") ? gameRef.current.interiors.current.name : gameRef.current.shop.name}`} onClose={() => setShopOpen(false)} mobileUi={mobileUi} width={480}>
        <div style={{ display: "grid", gap: 8 }}>
          <div style={{ ...legacyCardStyle, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span>今日售出 {gameRef.current.shop.sales} 份 · 收银台 <b>¥{gameRef.current.shop.till}</b></span>
            <button type="button" onClick={onCollect} disabled={gameRef.current.shop.till <= 0} style={{ ...btnStyle, opacity: gameRef.current.shop.till <= 0 ? .55 : 1 }}>收钱</button>
          </div>
          <div style={{ display: "grid", gap: 7 }}>
            {gameRef.current.shop.menu.map((item) => <article key={item.id} style={{ ...legacyCardStyle, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <span><b>{item.name}</b><small style={{ display: "block", ...legacyDimStyle }}>恢复饱腹与心情</small></span>
              <button type="button" onClick={() => onBuy(item.id)} disabled={hud.money < item.price} style={{ ...btnStyle, opacity: hud.money < item.price ? .55 : 1 }}>购买 · ¥{item.price}</button>
            </article>)}
          </div>
        </div>
      </World2Popup>}
      {storeAccountOpen && legacyPanel === "store" && <AccountModal en={false} playerId={localPlayerIdentity().playerId} saveKey="shhr-pc-save-v1" onClose={() => setStoreAccountOpen(false)} toast={(message) => setLegacyPanelError(message)} onChange={(loggedIn) => { setLegacyStoreRefresh((value) => value + 1); if (loggedIn) setStoreAccountOpen(false); }} />}

      {musicOpen && <MusicMenu en={false} musicSel={musicSelection} background={{ muted: backgroundMuted, toggle: toggleBackgroundSound }} onClose={() => setMusicOpen(false)}
        onLivehouse={() => { setMusicOpen(false); setLiveMusicOpen(true); }}
        showToast={(toast) => setHud((h) => ({ ...h, toast }))}
        onSelect={(pick) => {
          setMusicSelection(pick);
          setBackgroundMuted(false);
          setBackgroundMutedUi(false);
          setMusicPick(pick);
          setAudioEnabled(true);
          setSound(true);
          setMusicOpen(false);
          const track = MUSIC_PICKS.find((entry) => entry.id === pick);
          if (track) setHud((h) => ({ ...h, toast: `🎵 背景音乐：${track.zh}` }));
        }} />}
      {liveMusicOpen && <LivehouseModal en={false} token={accountToken()} playerId={localPlayerIdentity().playerId}
        venue={GBA_REGION_NAMES[regionId]} soundIsOn={audioEnabled}
        enableSound={() => { setAudioEnabled(true); setSound(true); }}
        onClose={() => setLiveMusicOpen(false)}
        toast={(toast) => setHud((h) => ({ ...h, toast }))}
        openAccount={() => { setLiveMusicOpen(false); setLegacyPanel("store"); setStoreAccountOpen(true); }}
        openStore={() => { setLiveMusicOpen(false); openLegacyPanel("store"); }} />}
      {placesMapOpen && <PlacesMapModal cityKey={cityId} fromLocId="" onClose={() => setPlacesMapOpen(false)}
        onGo={(id) => {
          const destination = resolveLoc(cityId, id);
          const km = realKmOf(cityId, id);
          if (destination && km) locateMapPlace({ name: destination.name, ...atlasKmToWorld(cityId, ...km) });
        }}
        onLocate={(_x, _z, name, id) => {
          const place = mapPlaces.find((entry) => entry.name === name);
          const km = realKmOf(cityId, id);
          if (place) locateMapPlace(place);
          else if (km) locateMapPlace({ name, ...atlasKmToWorld(cityId, ...km) });
        }} />}
      {metroMapOpen && regionId !== "sz" && <World2Popup
        title={regionalRailLine ?? `${GBA_REGION_NAMES[regionId]}${railCopy.network}`}
        width={430} mobileUi={mobileUi} onClose={() => { setMetroMapOpen(false); setRailSearch(""); }}>
        {regionalRailTrips && hud.metroZone === "hall" ? <div style={{ display: "grid", gap: 7 }}>
          <strong>{metroStationLabel(hud.metroHall!)} · 换乘线路</strong>
          {regionalStationLines.map((line) =>
            <button key={line} type="button" className="menu-item" disabled={line === regionalRailLine}
              onClick={() => { if (gameRef.current?.switchRegionalMetroLine?.(line)) setMetroMapOpen(false); }}>
              {line}{line === regionalRailLine ? " · 当前线路" : ""}
            </button>)}
        </div> : regionalRailTrips ? <div style={{ display: "grid", gap: 7 }}>
          <strong>{metroStationLabel(hud.metroHall!)} · 直达车票</strong>
          {[...regionalRailTrips].map(([name, stops]) =>
            <button key={name} type="button" className="menu-item" onClick={() => buyRegionalRailTicket(stops)}>
              {metroStationLabel(name)} · 模拟票价 ¥{2 + Math.floor((stops.length - 1) / 3)}
            </button>)}
          {!regionalRailTrips.size && <span>本站台暂无直达车票。</span>}
        </div> : <div style={{ display: "grid", gap: 8 }}>
          <input className="pc-input" aria-label="搜索轨道车站" placeholder="搜索车站" value={railSearch}
            onChange={(event) => setRailSearch(event.target.value)} />
          {Object.entries(regionalRail?.stations ?? {})
            .filter(([name]) => !railSearch.trim() || name.includes(railSearch.trim()))
            .sort(([, a], [, b]) => Math.hypot(a.x - livePose.x, a.z - livePose.z) - Math.hypot(b.x - livePose.x, b.z - livePose.z))
            .slice(0, 16).map(([name, station]) => <button type="button" key={name} className="menu-item" onClick={() => {
              const mapped = gameRef.current?.metroEntranceFor?.(name, station.x, station.z);
              locateMapPlace(mapped ?? { name: metroStationLabel(name), x: station.x, z: station.z });
              setMetroMapOpen(false);
              setRailSearch("");
            }}>{metroStationLabel(name)} · {Object.keys(station.levels).join("、")}</button>)}
          {!Object.keys(regionalRail?.stations ?? {}).length && <span>本区暂无已接入的轨道客运站，地图可查找公交站。</span>}
        </div>}
      </World2Popup>}
      {metroMapOpen && regionId === "sz" && <MetroMapModal initialDest={metroDestination} cityKey="sz" fromLocId={metroStartingName ? stationLocId(metroStartingName) : ""}
        fromPosition={worldToAtlas(cityId, livePose.x, livePose.z)}
        onClose={() => setMetroMapOpen(false)}
        onLocate={(_x, _z, name) => {
          const station = metroStations.get(name);
          if (!station) return;
          setWaypoint(gameRef.current?.metroEntranceFor?.(name, livePose.x, livePose.z) ?? station);
          setMetroMapOpen(false);
          setHud((h) => ({ ...h, toast: `已标记「${station.name}」` }));
        }}
        onRide={(fromName, toName) => {
          const game = gameRef.current;
          const from = metroStations.get(fromName);
          const destination = metroStations.get(toName);
          const route = findStationRoute(cityId, fromName, toName);
          if (!game || !from || !destination || !route || !travelRef.current) return;
          const metroHall = game.interiors?.current?.station;
          const shenzhen = cityId === "sz" && regionId === "sz";
          if (game.vehicle?.driving || (game.interiors?.inside && metroHall !== fromName)) {
            setHud((h) => ({ ...h, toast: "请先下车并回到街面" }));
            return;
          }
          // An arbitrary start station can be planned on the map. Board only
          // once the player has reached the selected station.
          if (metroHall !== fromName && (shenzhen || Math.hypot(from.x - livePose.x, from.z - livePose.z) > 120)) {
            const entrance = game.metroEntranceFor?.(fromName, livePose.x, livePose.z) ?? from;
            setWaypoint(entrance);
            setMetroMapOpen(false);
            setHud((h) => ({ ...h, toast: `已标记「${entrance.name}」，进站后到站台乘车` }));
            return;
          }
          if (shenzhen && game.character && (game.interiors?.metroZone(game.character.position()) !== "platform" || !game.interiors.metroGateOpen)) {
            setMetroMapOpen(false);
            setHud((h) => ({ ...h, toast: "请先过闸并沿楼梯走到站台" }));
            return;
          }
          const stops = route.stations.flatMap((station) => metroStations.get(station.name) ?? []);
          void game.startPassenger?.("metro", stops, route.fare, () => {
            const meta = loadMeta();
            bump(meta, "rides", 1);
            if (!meta.stamps.includes(toName)) {
              meta.stamps.push(toName);
              bump(meta, "stamps", 1);
            }
            saveMeta(meta);
            syncNeeds(`到达${destination.name} · ${route.summary} · ¥${route.fare}`);
          }).then((started) => { if (started) setMetroMapOpen(false); });
        }} />}

      {cityTransitOpen && <World2Popup title={searchQuery.trim() ? `🔎 搜索「${searchQuery.trim()}」` : "🚄 大湾区地点与城际交通"} onClose={() => {
        setCityTransitOpen(false);
        setCityTransitError(null);
      }} mobileUi={mobileUi} width={480}>

          <div style={{ fontSize: 11, color: "var(--dim)", margin: "0 4px 9px" }}>本城目的地可导航。前往其他城市需购买游戏车票。</div>
          {cityTransitError && <p role="alert" style={{ color: "#a33b23", margin: "4px 4px 9px" }}>{cityTransitError}</p>}
          <div style={{ display: "grid", gap: 7 }}>
            {mapMatches.map((place) => <button type="button" key={`${place.name}:${place.x}:${place.z}`} className="menu-item" onClick={() => {
              locateMapPlace(place);
              setCityTransitOpen(false);
            }}>{place.kind === "road" ? "🛣️" : place.kind === "building" ? "🏢" : place.kind === "station" ? "🚇" : "📍"} {place.name}</button>)}
            {INTERCITY_DESTINATIONS.filter((destination) => !searchQuery.trim() || `${destination.name} ${destination.mode}`.toLowerCase().includes(searchQuery.trim().toLowerCase())).map((destination) => (
              <button key={destination.id} type="button" onClick={() => { setSearchQuery(""); onIntercityTravel(destination); }} className="menu-item" style={{ display: "flex", justifyContent: "space-between", gap: 8, background: "var(--surface)", color: "var(--text)", border: "1px solid var(--line)", cursor: "pointer" }}>
                <span>{destination.name}<small style={{ display: "block", color: "var(--dim)", textAlign: "left" }}>{destination.mode}</small></span>
                <b>{destination.id === regionId ? "导航" : `¥${destination.fare}`}</b>
              </button>
            ))}
            {!mapMatches.length && !INTERCITY_DESTINATIONS.some((destination) => !searchQuery.trim() || `${destination.name} ${destination.mode}`.toLowerCase().includes(searchQuery.trim().toLowerCase())) && <div style={{ padding: 10, color: "var(--dim)" }}>{cityNamesFailed ? "全城地名索引暂不可用" : cityNames ? `未找到匹配项 · 当前地点范围为${GBA_REGION_NAMES[regionId]}` : "正在查询全城地名…"}</div>}
          </div>
      </World2Popup>}

      {vehicleMenuOpen && gameRef.current?.vehicle && <World2Popup title="🚘 选择交通工具" onClose={() => setVehicleMenuOpen(false)} mobileUi={mobileUi} width={480}>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 7 }}>
            {gameRef.current.vehicle.availableTypes().map((name) => (
              <button key={name} type="button" onClick={() => onSelectVehicle(name)} className="menu-item" style={{ background: name === hud.vehicleName ? "var(--text)" : "var(--surface)", color: name === hud.vehicleName ? "var(--bg)" : "var(--text)", border: "1px solid var(--line)", cursor: "pointer" }}>
                {name}
              </button>
            ))}
          </div>
          <div style={{ margin: "10px 4px 2px", fontSize: 11, color: "var(--dim)" }}>车辆会停在玩家附近最近的可驾驶道路边；按 E 上车，WASD 驾驶，E 下车。</div>
      </World2Popup>}

      {hud.card && !placeSpot && !citySpot && (
        <div className="pointer-events-auto absolute z-30" style={{ left: 148, right: 16, bottom: 16, maxWidth: 440, marginLeft: "auto", background: "color-mix(in srgb, var(--surface) 94%, transparent)", border: "1px solid var(--line)", borderRadius: 20, boxShadow: "0 10px 30px rgba(0,0,0,.22)", padding: "10px 12px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ width: 40, height: 40, display: "grid", placeItems: "center", borderRadius: 12, background: "var(--surface2)", fontSize: 22, flexShrink: 0 }}>{hud.card.emoji}</span>
            <span style={{ minWidth: 0, flex: 1 }}>
              <span style={{ display: "block", fontWeight: 900, fontSize: 15, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{hud.card.title}</span>
              <span style={{ display: "block", fontSize: 11, fontWeight: 700, color: "var(--dim)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{hud.card.sub}</span>
            </span>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
            {hud.card.actions.map((action) => (
              <button key={`${action.id}-${action.name ?? action.label}`} type="button" className={action.primary ? "pc-btn pc-primary" : "pc-btn"} style={{ flex: "1 1 108px" }} onClick={() => onCardAction(action)}>
                {action.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {cityTransit && (
        <div role="status" aria-live="polite" style={{ position: "absolute", inset: 0, zIndex: 80, display: "grid", placeItems: "center", background: "rgba(7,12,19,.88)", color: "white", textAlign: "center" }}>
          <div><div style={{ fontSize: 42 }}>🚄</div><strong style={{ fontSize: 20 }}>正在前往{cityTransit}</strong><div style={{ opacity: .75, marginTop: 6 }}>湾区城际交通 · 行程中</div></div>
        </div>
      )}

      {hud.toast && (
        <div style={{ position: "absolute", top: fullscreen ? 12 : 118, left: "50%", transform: "translateX(-50%)", zIndex: 32, maxWidth: "min(420px, calc(100vw - 180px))", background: "var(--surface)", color: "var(--text)", border: "2px solid var(--border)", borderRadius: 14, boxShadow: "3px 3px 0 var(--border)", padding: "8px 14px", fontSize: 13, fontWeight: 800 }}>
          {hud.toast}
        </div>
      )}



      {placeSpot && (
        <Panel title={placeSpot.name} onClose={() => setPlaceSpot(null)}>
          <div style={{ fontSize: 13, lineHeight: 1.6, marginBottom: 10 }}>{placeSpot.blurb}</div>
          <button type="button" onClick={() => onVisitPlace(placeSpot)} style={btnStyle}>
            {placeSpot.action}{placeSpot.cost > 0 ? ` · ¥${placeSpot.cost}` : ""}
          </button>
          <MetroHops name={placeSpot.name} x={placeSpot.x} z={placeSpot.z} onHop={onMetroHop} />
        </Panel>
      )}

      {citySpot && (
        <Panel title={citySpot.name} onClose={() => setCitySpot(null)}>
          <div style={{ fontSize: 13, lineHeight: 1.6, marginBottom: 10 }}>{citySpot.blurb}</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <button type="button" onClick={() => onCityAction(citySpot, "visit")} style={btnStyle}>
              {citySpot.action}{citySpot.cost > 0 ? ` · ¥${citySpot.cost}` : ""}
            </button>
            {citySpot.gig && (
              <button type="button" onClick={() => onCityAction(citySpot, "gig")} style={btnStyle}>
                做兼职 · {citySpot.gig} · ¥{GIG_PAY}
              </button>
            )}
            {citySpot.workPay > 0 && (
              <button type="button" onClick={() => onCityAction(citySpot, "shift")} style={btnStyle}>
                上一班 · {citySpot.workName} · ¥{citySpot.workPay}
              </button>
            )}
            {citySpot.eat > 0 && (
              <button type="button" onClick={() => onCityAction(citySpot, "meal")} style={btnStyle}>
                吃一顿 · ¥{MEAL_COST}
              </button>
            )}
            <MetroHops name={citySpot.name} x={citySpot.x} z={citySpot.z} onHop={onMetroHop} />
          </div>
        </Panel>
      )}

      {homeOpen && gameRef.current && (
        <Panel title="🛋 装修这套住宅" onClose={() => setHomeOpen(false)}>
          {(() => {
            const plan = gameRef.current?.interiors?.homeFloorPlan();
            if (!plan) return null;
            return <div style={{ marginBottom: 12 }}>
              <div style={{ fontWeight: 750, fontSize: 13, marginBottom: 5 }}>户型平面图 · {plan.width.toFixed(1)} × {plan.depth.toFixed(1)} 米</div>
              <div role="img" aria-label="住宅尺寸与已摆放家具" style={{ position: "relative", aspectRatio: `${plan.width} / ${plan.depth}`,
                border: "3px solid #475354", background: "#e9dfcc", overflow: "hidden" }}>
                <div style={{ position: "absolute", inset: `${100 * (0.5 + 1.45 / plan.depth)}% 0 0 ${100 * (0.5 + 4.6 / plan.width)}%`,
                  borderTop: "2px solid #6c827e", borderLeft: "2px solid #6c827e", background: "#cbdad6", color: "#304b49", textAlign: "center", fontSize: 10 }}>卫浴</div>
                <span style={{ position: "absolute", top: 2, right: "9%", fontSize: 10, color: "#5c5448" }}>厨房</span>
                {plan.furniture.map((item) => <div key={item.id} title={FURNITURE.find((furniture) => furniture.id === item.id)?.name}
                  style={{ position: "absolute", left: `${100 * item.x / plan.width}%`, top: `${100 * item.z / plan.depth}%`,
                    width: `${100 * item.w / plan.width}%`, height: `${100 * item.d / plan.depth}%`, minWidth: 3, minHeight: 3,
                    background: "#4f7971", border: "1px solid #2b4e47", borderRadius: 3 }} />)}
                <span style={{ position: "absolute", bottom: 0, left: "50%", transform: "translateX(-50%)", padding: "0 4px", fontSize: 11, color: "#384a47", background: "#f7efe1" }}>入户门</span>
              </div>
            </div>;
          })()}
          <div style={{ fontSize: 12, opacity: 0.8, marginBottom: 8 }}>买下的家具会留在房间里，并写进存档。</div>
          <button type="button" onClick={onRest} style={{ ...btnStyle, width: "100%", marginBottom: 8 }}>🪑 坐下休息 · 恢复精力</button>
          <div key={shopTick} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {FURNITURE.map((item) => {
              const owned = gameRef.current?.home.owns(item.id) ?? false;
              return (
                <div key={item.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", fontSize: 13 }}>
                  <span>{item.name}<span style={{ display: "block", opacity: 0.65, fontSize: 11 }}>{item.blurb}</span></span>
                  {owned ? <span>已有</span> : (
                    <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <span>¥{item.price}</span>
                      <button type="button" onClick={() => onBuyFurniture(item.id)} style={btnStyle}>买</button>
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </Panel>
      )}
    </div>
  );
}

const legacyCardStyle = { border: "1px solid #ded4c6", borderRadius: 12, padding: "9px 10px", background: "rgba(255,255,255,.72)", fontSize: 13 };
const topActionStyle = { display: "inline-flex", flexDirection: "column" as const, alignItems: "center", justifyContent: "center", gap: 1, padding: "5px 8px", cursor: "pointer", font: "inherit", lineHeight: 1.1 };
const navModeButtonStyle = (active: boolean): React.CSSProperties => ({ border: `1px solid ${active ? "#e94228" : "#d9cdbb"}`, borderRadius: 20, padding: "8px 12px", color: active ? "white" : "#1b1a18", background: active ? "#e94228" : "#fffdf8", fontWeight: 800, cursor: "pointer" });
function legacyDayNumber(): number {
  try {
    const raw = localStorage.getItem("shhr-pc-save-v1");
    if (!raw) return 1;
    const envelope = JSON.parse(raw) as { day?: unknown; s?: { day?: unknown }; state?: { day?: unknown; s?: { day?: unknown } }; save?: { day?: unknown; s?: { day?: unknown } } };
    const day = envelope.day ?? envelope.s?.day ?? envelope.state?.day ?? envelope.state?.s?.day ?? envelope.save?.day ?? envelope.save?.s?.day;
    return typeof day === "number" && Number.isFinite(day) ? Math.max(1, Math.floor(day)) : 1;
  } catch { return 1; }
}

function legacySignedInToday(): boolean {
  try {
    const raw = JSON.parse(localStorage.getItem("shhr-pc-save-v1") ?? "null") as { gs?: { day?: unknown; signDay?: unknown } } | null;
    const gameDay = typeof raw?.gs?.day === "number" ? raw.gs.day : legacyDayNumber();
    return raw?.gs?.signDay === gameDay;
  } catch { return false; }
}

function beijingDateKey(): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value ?? "00";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function dailyMissionsForToday(value: DailyMissionSave): DailyMissionSave {
  return value.date === beijingDateKey() ? value : { date: beijingDateKey(), done: [], claimed: [] };
}

function loadDailyMissionState(): DailyMissionSave {
  const current = loadWorld2Save().dailyMissions;
  return current ? dailyMissionsForToday(current) : { date: beijingDateKey(), done: [], claimed: [] };
}

function storeDailyMissionState(value: DailyMissionSave): DailyMissionSave {
  const current = loadWorld2Save();
  const { version: _version, savedAt: _savedAt, ...rest } = current;
  const next = dailyMissionsForToday(value);
  saveWorld2Save({ ...rest, dailyMissions: next });
  return next;
}

function markDailyMission(id: DailyMissionId): DailyMissionSave {
  const current = dailyMissionsForToday(loadWorld2Save().dailyMissions ?? loadDailyMissionState());
  return storeDailyMissionState({ ...current, done: [...new Set([...current.done, id])] });
}

function claimDailyMission(id: DailyMissionId): DailyMissionSave {
  const current = dailyMissionsForToday(loadWorld2Save().dailyMissions ?? loadDailyMissionState());
  return storeDailyMissionState({ ...current, claimed: [...new Set([...current.claimed, id])] });
}

function markLegacySignedInToday(): void {
  try {
    const raw = JSON.parse(localStorage.getItem("shhr-pc-save-v1") ?? "null") as Record<string, unknown> | null;
    if (!raw?.gs || typeof raw.gs !== "object" || Array.isArray(raw.gs)) return;
    const gs = raw.gs as Record<string, unknown>;
    const gameDay = typeof gs.day === "number" ? gs.day : legacyDayNumber();
    localStorage.setItem("shhr-pc-save-v1", JSON.stringify({ ...raw, gs: { ...gs, signDay: gameDay } }));
  } catch { /* server reward claim remains authoritative */ }
}

function legacyEmployerId(): string {
  try {
    const raw = JSON.parse(localStorage.getItem("shhr-pc-save-v1") ?? "null") as { gs?: { employer?: unknown } } | null;
    return typeof raw?.gs?.employer === "string" ? raw.gs.employer : "startup";
  } catch { return "startup"; }
}

async function publicPlayerId(playerId: string): Promise<string | null> {
  try {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(playerId));
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("").slice(0, 16);
  } catch { return null; }
}

const legacyInputStyle = { minWidth: 0, border: "1px solid #c9bba8", borderRadius: 10, padding: "8px 9px", background: "white", color: "#1b1a18", font: "inherit" };
const legacyDimStyle = { color: "#786f63", fontSize: 12 };

const btnStyle: React.CSSProperties = {
  background: "var(--surface)",
  color: "var(--text)",
  border: "1.5px solid var(--line)",
  borderRadius: 14,
  padding: "8px 12px",
  fontSize: 13,
  fontWeight: 800,
  cursor: "pointer",
  textAlign: "left",
};

const worldRailButton: React.CSSProperties = {
  width: 54,
  minHeight: 52,
  display: "grid",
  placeItems: "center",
  gap: 1,
  padding: "4px 2px",
  borderRadius: 15,
  border: "1px solid rgba(255,255,255,.18)",
  background: "rgba(12,20,30,.9)",
  boxShadow: "0 2px 7px rgba(0,0,0,.3)",
  color: "white",
  fontWeight: 850,
  cursor: "pointer",
};

const dockButtonStyle: React.CSSProperties = {
  flex: "0 0 auto",
  width: 42,
  height: 42,
  padding: 0,
  borderRadius: 14,
  border: "1px solid rgba(255,255,255,.2)",
  background: "rgba(255,255,255,.96)",
  color: "#18202a",
  fontSize: 20,
  cursor: "pointer",
};

function World2Popup({ title, onClose, children, mobileUi = window.innerWidth < 640, width = 480 }: { title: string; onClose: () => void; children: ReactNode; mobileUi?: boolean; width?: number }) {
  return (
    <div style={{ position: "absolute", inset: 0, zIndex: 60, display: "flex", alignItems: mobileUi ? "flex-end" : "center", justifyContent: "center", padding: mobileUi ? "0 8px env(safe-area-inset-bottom)" : 16 }}>
      <button type="button" aria-label="关闭弹窗" onClick={onClose} style={{ position: "absolute", inset: 0, border: 0, background: "rgba(0,0,0,.56)", cursor: "default" }} />
      <section role="dialog" aria-modal="true" aria-label={title} style={{ position: "relative", display: "flex", flexDirection: "column", width: `min(${width}px, calc(100vw - 24px))`, maxHeight: mobileUi ? "min(82vh, 760px)" : "min(82vh, 820px)", minHeight: 110, padding: mobileUi ? 14 : 18, borderRadius: mobileUi ? "20px 20px 0 0" : 20, background: "rgba(250,247,240,.98)", color: "#1b1a18", border: "2px solid #302820", boxShadow: "0 18px 60px rgba(0,0,0,.42)" }}>
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, paddingBottom: 10, borderBottom: "1px solid #d9cdbb", flex: "0 0 auto" }}>
          <strong style={{ fontSize: 18, lineHeight: 1.25 }}>{title}</strong>
          <button type="button" onClick={onClose} aria-label="关闭" style={{ ...btnStyle, flex: "0 0 auto", width: 34, height: 34, padding: 0, borderRadius: 99 }}>✕</button>
        </header>
        <div style={{ overflowY: "auto", minHeight: 0, paddingTop: 12, overscrollBehavior: "contain" }}>{children}</div>
      </section>
    </div>
  );
}

function Panel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return <World2Popup title={title} onClose={onClose} width={430}>{children}</World2Popup>;
}

/** The E-action label for the current context (same priority as doInteract). */
function MetroHops({ name, x, z, onHop }: { name: string; x: number; z: number; onHop: (hop: MetroHop) => void }) {
  const stop = metroForPlace(name, x, z);
  if (!stop || stop.next.length === 0) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
      {stop.next.map((hop) => (
        <button key={hop.name} type="button" onClick={() => onHop(hop)} style={{ ...btnStyle, background: "var(--text)", color: "var(--bg)", borderColor: "transparent" }}>
          坐到{hop.name} · ¥{METRO_HOP_FARE}
        </button>
      ))}
    </div>
  );
}

function markerEmoji(marker: string): string {
  if (marker === "metro") return "🚇";
  if (marker === "river") return "🌿";
  if (marker === "park") return "🌳";
  if (marker === "hoop" || marker === "pitch") return "🏀";
  return "📍";
}

function kindEmoji(kind: string): string {
  if (kind === "work" || kind === "office") return "🏢";
  if (kind === "food") return "🍜";
  if (kind === "mall") return "🛍️";
  if (kind === "park" || kind === "nature") return "🌳";
  if (kind === "transit") return "🚇";
  if (kind === "attraction" || kind === "fun") return "🎟️";
  return "📍";
}

function metroActions(name: string, x: number, z: number): HudAction[] {
  const stop = metroForPlace(name, x, z);
  if (!stop) return [];
  return stop.next.map((hop) => ({
    id: "hop" as const,
    label: `坐到${hop.name} · ¥${METRO_HOP_FARE}`,
    name: hop.name,
    x: hop.x,
    z: hop.z,
  }));
}

function oneCard(emoji: string, title: string, sub: string, label: string): HudCard {
  return {
    emoji,
    title,
    sub,
    real: null,
    city: null,
    actions: [{ id: "interact", label, primary: true }],
  };
}

/** Bottom place card, same priority as the E prompt. The joystick is not part of this. */
function computeCard(g: GameRef, playerPos: Vec3Like, shopDoor: Vec3Like, officeDoor: Vec3Like, places: RealPlace[], cityPlaces: WidePlace[]): HudCard | null {
  if (!g.character || !g.interiors || !g.vehicle || !g.npcs) return null;
  if (g.vehicle.driving) return oneCard("🚗", "开车中", "Shift 加速 · 空格手刹", "下车");
  if (g.interiors.inside) {
    if (g.interiors.nearExit(playerPos)) {
      const home = g.interiors.current?.role === "home";
      return oneCard(home ? "🏠" : "🏢", g.interiors.current?.name ?? "室内", "你在里面", home ? "走出家门" : "走出大楼");
    }
    if (g.interiors.current?.role === "shop") return oneCard("🍧", g.interiors.current.name, "店里", "打开小店");
    if (g.interiors.current?.role === "home") {
      const fixture = g.interiors.nearFixture(playerPos);
      if (fixture?.id === "kitchen") return oneCard("🍳", "厨房", g.interiors.current.name, "做饭");
      if (fixture?.id === "sofa") return oneCard("🛋", "客厅", g.interiors.current.name, g.home.owns("sofa") ? "在沙发上休息" : "打开装修");
      if (fixture?.id === "bed") return oneCard("🛏️", "卧室", g.interiors.current.name, g.home.owns("bed") ? "上床睡觉" : "打开装修");
    }
    return null;
  }
  const door = g.interiors.nearDoor(playerPos);
  if (door?.layout || door?.transit) return oneCard("🚪", door.name, "门口", "进去");
  if (g.vehicle.nearestDistance(playerPos) <= 4.5) return oneCard("🚘", g.vehicle.vehicleName, "停在旁边", "上车");
  const pet = g.pets?.nearest(playerPos, 2.1);
  if (pet) return oneCard("🐾", pet.name, `好感 ${pet.bond}/100`, "抚摸");
  const stall = g.market?.nearest(playerPos, 2.6);
  if (stall) return oneCard("🏮", stall.name, stall.item, `买${stall.item} · ¥${stall.price}`);
  const near = g.npcs.nearest(playerPos, 2.5);
  if (near) return oneCard(near.emoji, near.name, near.job, "聊天");
  if (g.task.state === "accepted" && nearPoint(playerPos, shopDoor, 3.5)) return oneCard("📦", "糖水铺", "配送取件", "取件");
  if (g.task.state === "pickedUp" && nearPoint(playerPos, officeDoor, 3.5)) return oneCard("📦", "写字楼", "配送送达", "送达");
  const spot = nearestRealPlace(places, playerPos);
  if (spot) {
    return {
      emoji: markerEmoji(spot.marker),
      title: spot.name,
      sub: "你在这里",
      real: spot,
      city: null,
      actions: [
        { id: "visit-real", label: spot.cost > 0 ? `${spot.action} · ¥${spot.cost}` : spot.action, primary: true },
        ...metroActions(spot.name, spot.x, spot.z),
        { id: "detail", label: "详情" },
      ],
    };
  }
  const wide = nearestCityVisit(cityPlaces, playerPos);
  if (wide) {
    const actions: HudAction[] = [
      { id: "visit", label: wide.cost > 0 ? `${wide.action} · ¥${wide.cost}` : wide.action, primary: true },
    ];
    if (wide.gig) actions.push({ id: "gig", label: `兼职 · ${wide.gig} · +¥${GIG_PAY}` });
    if (wide.workPay > 0) actions.push({ id: "shift", label: `上一班 · ¥${wide.workPay}` });
    if (wide.eat > 0) actions.push({ id: "meal", label: `吃一顿 · ¥${MEAL_COST}` });
    actions.push(...metroActions(wide.name, wide.x, wide.z), { id: "detail", label: "详情" });
    return { emoji: kindEmoji(wide.kind), title: wide.name, sub: "你在这里", real: null, city: wide, actions };
  }
  if (door?.role === "home" && !g.home.rented) return oneCard("🏠", door.name, `月租 ¥${HOME_RENT}`, "租下");
  if (door?.role === "home") return oneCard("🏠", door.name, "你家", "回家");
  if (door) return oneCard("🚪", door.name, "门口", "进去");
  return null;
}

function computePrompt(g: GameRef, playerPos: Vec3Like, shopDoor: Vec3Like, officeDoor: Vec3Like, places: RealPlace[], cityPlaces: WidePlace[]): string | null {
  if (!g.character || !g.interiors || !g.vehicle || !g.npcs) return null;
  if (g.vehicle.driving) return "E · 下车";
  if (g.interiors.inside) {
    if (g.interiors.current?.station) {
      if (g.interiors.nearExit(playerPos)) return "E · 出站";
      if (g.interiors.metroLiftAt(playerPos)) return "E · 乘坐直梯";
      const staff = g.interiors.metroStaffAt(playerPos);
      if (staff) return `E · 咨询${METRO_STAFF[staff].name}`;
      if (g.interiors.metroBoardingStatus()) return null;
      const zone = g.interiors.metroZone(playerPos);
      if (zone === "hall" && (g.regionalStationLines?.().length ?? 0) > 1) return "E · 选择换乘线路";
      if (zone === "gate" && !g.interiors.metroGateOpen) return `E · ${railServiceCopy(g.interiors.current?.railService ?? "metro").gateVerb}`;
      if (!zone || (zone === "platform" && g.interiors.metroGateOpen)) return "E · 购票乘车";
    }
    if (g.interiors.nearExit(playerPos)) return g.interiors.current?.role === "home" ? "E · 走出家门" : "E · 走出大楼";
    if (g.interiors.current?.role === "shop") return "E · 打开小店";
    if (g.interiors.current?.role === "home") {
      const fixture = g.interiors.nearFixture(playerPos);
      if (fixture?.id === "kitchen") return "E · 做饭";
      if (fixture?.id === "sofa") return g.home.owns("sofa") ? "E · 在沙发上休息" : "E · 客厅还空着，打开装修";
      if (fixture?.id === "bed") return g.home.owns("bed") ? "E · 上床睡觉" : "E · 卧室还空着，打开装修";
    }
    return null;
  }
  const door = g.interiors.nearDoor(playerPos);
  if (door?.layout || door?.transit) return `E · 进入${door.name}`;
  if (g.vehicle.nearestDistance(playerPos) <= 4.5) return "E · 上车开车";
  const stop = g.nearbyBusStop?.();
  if (stop?.pullIn && Math.hypot(stop.x - playerPos.x, stop.z - playerPos.z) <= 7) return "E · 公交站";
  const pet = g.pets?.nearest(playerPos, 2.1);
  if (pet) return `E · 抚摸${pet.name} · ❤️ ${pet.bond}/100`;
  const stall = g.market?.nearest(playerPos, 2.6);
  if (stall) return `E · ${stall.name}买${stall.item} · ¥${stall.price}`;
  const near = g.npcs.nearest(playerPos, 2.5);
  if (near) return `E · 和${near.name}聊天`;
  if (g.task.state === "accepted" && nearPoint(playerPos, shopDoor, 3.5)) return "E · 取件";
  if (g.task.state === "pickedUp" && nearPoint(playerPos, officeDoor, 3.5)) return "E · 送达";
  const spot = nearestRealPlace(places, playerPos);
  if (spot) return `E · ${spot.name}`;
  const wide = nearestCityVisit(cityPlaces, playerPos);
  if (wide) return `E · ${wide.name}`;
  if (door?.role === "home" && !g.home.rented) return `E · 租下${door.name} · 月租 ¥${HOME_RENT}`;
  if (door?.role === "home") return `E · 回家 · ${door.name}`;
  if (door) return `E · 进入${door.name}`;
  return null;
}
